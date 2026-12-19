import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";
import { AJUSTE_PERCENTUAL_MAX } from "@/features/caixa/regras/vendas";
import {
  CODIGO_DESCONTO_SEM_AUTORIZACAO,
  CODIGO_CONTA_NAO_FECHA,
  SENHA_RECUSADA_NO_DESCONTO,
  SENHA_NECESSARIA_NO_DESCONTO,
  VENDA_JA_REGISTRADA_NO_DESCONTO,
  FOLGA_DA_CONTA,
} from "@/features/caixa/regras/descontoNoBanco";
import { RECUSA_DA_MENSALIDADE_NO_BANCO } from "@/features/caixa/regras/avisosDoCancelamento";

/**
 * Guard da 20270213 (TD036, quarta parte, rodada 210): o desconto no
 * fechamento da comanda passa a ter a autorização do gerente ou admin
 * registrada no banco (autorizar_desconto, com a senha conferida ali, ligada
 * ao id da venda), e o gatilho da venda recusa ao usuário comum a venda com
 * desconto sem autorização (GMD01) e a venda cujo total não fecha com o
 * subtotal, a taxa e o ajuste (GMD02). Antes, a tela conferia a senha e só
 * ligava um estado dela, e a registrar_venda_completa gravava valor_ajuste e
 * total como vinham do aparelho.
 *
 * Comportamento real em scripts/cenarios-banco/104-desconto-com-autorizacao.sql.
 */

const RAIZ = process.cwd();
const NOME = "20270213_desconto_com_autorizacao";
const CAMINHO = join(RAIZ, "supabase", "migrations", `${NOME}.sql`);
const semComentario = (sql) => sql.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const CRU = existsSync(CAMINHO) ? readFileSync(CAMINHO, "utf8").replace(/\r/g, "") : "";
const SQL = semComentario(CRU);
const lerFonte = (...partes) => readFileSync(join(RAIZ, ...partes), "utf8").replace(/\r/g, "");

const TABELA = "public.autorizacoes_desconto";
const FUNCAO = "public.autorizar_desconto(p_venda_id text, p_modo text, p_valor numeric, p_base numeric, p_senha text)";
const PERGUNTA = "public.desconto_autorizado_da_venda(p_venda_id text, p_desconto numeric, p_base numeric)";
const GATILHO = "public.venda_desconto_com_autorizacao()";

const corpoDe = (sql, cabecalho) => {
  const inicio = sql.indexOf(cabecalho);
  if (inicio < 0) return "";
  const fim = sql.indexOf("$$;", inicio);
  return sql.slice(inicio, fim < 0 ? undefined : fim);
};
const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NAO_NUMERO = "'NaN'::numeric";

/** A tabela: isolada por estabelecimento, uma por venda, lida só pela gerência, escrita só pela função. */
function problemasDaTabela(sql) {
  const problemas = [];
  const criar = sql.match(/CREATE TABLE IF NOT EXISTS public\.autorizacoes_desconto \(([\s\S]*?)\n\);/)?.[1] ?? "";
  if (!criar) return ["sem a tabela"];
  if (!/tenant_id\s+uuid\s+NOT NULL REFERENCES public\.tenants\(id\) ON DELETE CASCADE/.test(criar)) problemas.push("a autorização não é de um estabelecimento");
  if (!/venda_id\s+text\s+NOT NULL,/.test(criar)) problemas.push("a autorização não é de uma venda");
  if (/REFERENCES public\.vendas/.test(criar)) problemas.push("a autorização depende da venda existir, e ela nasce antes");
  if (!/modo\s+text\s+NOT NULL CHECK \(modo IN \('percentual', 'fixo'\)\)/.test(criar)) problemas.push("o modo aceita o que a janela não tem");
  if (!new RegExp(`valor\\s+numeric\\(14,4\\)\\s+NOT NULL CHECK \\(valor > 0 AND valor NOT IN \\(${escapar(NAO_NUMERO)}, 'Infinity'::numeric\\)\\)`).test(criar)) {
    problemas.push("o valor aceita zero, NaN ou infinito");
  }
  if (!/solicitado_por\s+text\s+NOT NULL/.test(criar) || !/autorizado_por\s+text\s+NOT NULL/.test(criar)) problemas.push("a trilha não guarda quem pediu e quem autorizou");
  if (!/CONSTRAINT autorizacoes_desconto_uma_por_venda UNIQUE \(tenant_id, venda_id\)/.test(criar)) problemas.push("cabe mais de uma autorização por venda, ou a chave não é do estabelecimento");
  if (!sql.includes(`ALTER TABLE ${TABELA} ENABLE ROW LEVEL SECURITY;`)) problemas.push("a RLS não está ligada");
  if (!sql.includes(`REVOKE ALL ON ${TABELA} FROM PUBLIC, anon, authenticated, service_role;`)) problemas.push("a tabela não começa fechada");
  const concessoes = [...sql.matchAll(/GRANT\s+([\w, ]+)\s+ON\s+(?:TABLE\s+)?public\.(\w+)\s+TO\s+([\w, ]+);/g)].map((m) => `${m[1]} ${m[2]} ${m[3]}`);
  if (concessoes.join("|") !== "SELECT autorizacoes_desconto authenticated") problemas.push(`a tabela não é só de leitura para o app (${concessoes.join("|")})`);
  const leitura = sql.match(/CREATE POLICY autorizacoes_desconto_select_gerencia ON public\.autorizacoes_desconto FOR SELECT\s+USING \(([^;]*)\);/)?.[1] ?? "";
  if (leitura.trim() !== "(auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('gerente', 'admin')") problemas.push("a trilha é lida por quem não é gerente ou admin");
  if (!/CREATE POLICY autorizacoes_desconto_tenant_isolation ON public\.autorizacoes_desconto AS RESTRICTIVE FOR ALL\s+USING \(tenant_id = public\.tenant_atual_id\(\)\)\s+WITH CHECK \(tenant_id = public\.tenant_atual_id\(\)\);/.test(sql)) {
    problemas.push("sem a trava RESTRICTIVE de isolamento por estabelecimento");
  }
  const regras = [...sql.matchAll(/CREATE POLICY (\w+)/g)].map((m) => m[1]).sort().join();
  if (regras !== "autorizacoes_desconto_select_gerencia,autorizacoes_desconto_tenant_isolation") problemas.push(`regras de acesso a mais: ${regras}`);
  return problemas;
}

/** A função que autoriza: cada recorte, na ordem, e a senha por último. */
function problemasDaFuncao(sql) {
  const corpo = corpoDe(sql, `CREATE OR REPLACE FUNCTION ${FUNCAO}`);
  if (!corpo) return ["sem a função"];
  const problemas = [];
  if (!/RETURNS json\s+LANGUAGE plpgsql\s+VOLATILE\s+SECURITY DEFINER\s+SET search_path = public, auth, extensions\s+AS \$\$/.test(corpo)) {
    problemas.push("não devolve json, não roda como dono ou não fixa o search_path");
  }
  const cargos = corpo.match(/IF COALESCE\(auth\.jwt\(\) -> 'app_metadata' ->> 'gastro_role', ''\) NOT IN \(([^)]*)\) THEN\s+RAISE EXCEPTION '[^']+'\s+USING ERRCODE = 'insufficient_privilege';/)?.[1] ?? "";
  if (cargos !== "'admin', 'gerente', 'caixa'") problemas.push("os cargos aceitos não são os do checkout");
  if (!/v_tenant\s+uuid\s*:=\s*public\.tenant_atual_id\(\);/.test(corpo)) problemas.push("o estabelecimento não vem do login");
  const quem = corpo.match(/FROM public\.users u\s+WHERE ([^;]*);/)?.[1] ?? "";
  if (!/u\.auth_id = auth\.uid\(\)/.test(quem) || !/u\.tenant_id = v_tenant/.test(quem)) problemas.push("quem pede não vem do login deste estabelecimento");
  if (!/u\.active IS TRUE/.test(quem)) problemas.push("o funcionário desligado continua pedindo desconto");
  if (!/u\.role IN \('admin', 'gerente', 'caixa'\)/.test(quem)) problemas.push("o funcionário rebaixado continua pedindo desconto até o token renovar");
  if (!/SELECT u\.username INTO v_pedido_por/.test(corpo)) problemas.push("quem pediu não é o usuário de login");
  if (!new RegExp(`IF public\\.assinatura_ativa\\(v_tenant\\) IS NOT TRUE THEN\\s+RAISE EXCEPTION '${escapar(RECUSA_DA_MENSALIDADE_NO_BANCO)}'\\s+USING ERRCODE = 'insufficient_privilege';`).test(corpo)) {
    problemas.push("passa por cima do bloqueio da mensalidade, ou com outra frase");
  }

  // Os parâmetros, como o validarAjuste do app.
  if (!/IF v_venda = '' OR char_length\(v_venda\) > 100 THEN\s+RAISE EXCEPTION/.test(corpo)) problemas.push("aceita venda sem id");
  if (!/IF p_modo IS NULL OR p_modo NOT IN \('percentual', 'fixo'\) THEN\s+RAISE EXCEPTION/.test(corpo)) problemas.push("aceita modo que a janela não tem");
  if (!/IF p_valor IS NULL OR p_valor = 'NaN'::numeric OR p_valor IN \('Infinity'::numeric, '-Infinity'::numeric\) OR p_valor <= 0 THEN\s+RAISE EXCEPTION/.test(corpo)) {
    problemas.push("aceita valor vazio, NaN, infinito, zero ou negativo");
  }
  if (Number(corpo.match(/IF p_modo = 'percentual' AND p_valor > (\d+) THEN\s+RAISE EXCEPTION/)?.[1]) !== AJUSTE_PERCENTUAL_MAX) problemas.push("o teto do percentual não é o da janela");
  if (!/IF p_modo = 'fixo' AND v_base IS NULL THEN\s+RAISE EXCEPTION/.test(corpo)) problemas.push("o desconto em reais passa sem a conta");
  if (!/IF p_modo = 'fixo' AND round\(p_valor, 2\) > v_base THEN\s+RAISE EXCEPTION/.test(corpo)) problemas.push("o desconto em reais passa da conta, ao contrário da janela");
  if (!/IF EXISTS \(SELECT 1 FROM public\.vendas v WHERE v\.id = v_venda AND v\.tenant_id = v_tenant\) THEN\s+RAISE EXCEPTION/.test(corpo)) {
    problemas.push("autoriza venda já gravada, ou olha vendas de outro estabelecimento");
  }

  // A senha: por último, pela autorizador_pela_senha, e a errada devolve.
  const semSenha = corpo.match(/IF NULLIF\(btrim\(coalesce\(p_senha, ''\)\), ''\) IS NULL THEN([\s\S]*?)END IF;/)?.[1] ?? "";
  if (!/RETURN json_build_object\(\s*'autorizado', false,\s*'recusa', 'senha_necessaria',/.test(semSenha) || !semSenha.includes(`'${SENHA_NECESSARIA_NO_DESCONTO}'`)) {
    problemas.push("sem senha não devolve o pedido da senha com a frase do app");
  }
  const senha = corpo.match(/v_autorizador := public\.autorizador_pela_senha\(p_senha\);\s+IF v_autorizador IS NULL THEN([\s\S]*?)END IF;/);
  if (!senha) {
    problemas.push("não confere a senha pela autorizador_pela_senha");
  } else {
    if (/RAISE/.test(senha[1])) problemas.push("a senha errada levanta erro e desfaz a tentativa contada");
    if (!/RETURN json_build_object\(/.test(senha[1]) || !senha[1].includes("'senha_incorreta'") || !senha[1].includes(`'${SENHA_RECUSADA_NO_DESCONTO}'`)) {
      problemas.push("a senha errada não devolve a recusa com a frase da janela");
    }
  }
  const posSenha = corpo.indexOf("public.autorizador_pela_senha(p_senha)");
  const posInsert = corpo.indexOf(`INSERT INTO ${TABELA}`);
  if (posInsert < 0) return [...problemas, "sem a gravação da autorização"];
  if (posSenha < 0 || posInsert < posSenha) problemas.push("grava antes de conferir a senha");
  for (const recorte of ["public.assinatura_ativa(v_tenant)", "IF p_modo = 'fixo' AND round(p_valor, 2) > v_base", "FROM public.vendas v", "IF p_valor IS NULL"]) {
    if (posSenha >= 0 && corpo.indexOf(recorte) > posSenha) problemas.push(`confere ${recorte} depois da senha, e a recusa gasta tentativa`);
  }
  if (posSenha >= 0 && corpo.indexOf("IF NULLIF(btrim(coalesce(p_senha, '')), '') IS NULL") > posSenha) problemas.push("a senha em branco gasta tentativa");

  const insert = corpo.slice(posInsert).match(/INSERT INTO public\.autorizacoes_desconto AS a \(([^)]*)\)\s+VALUES \(([^)]*\))\)\s+ON CONFLICT \(tenant_id, venda_id\) DO UPDATE([\s\S]*?);/);
  if (!insert) {
    problemas.push("a gravação não diz as colunas, ou a última autorização da venda não vale");
  } else {
    const colunas = insert[1].split(",").map((s) => s.trim());
    const valores = insert[2].split(/,(?![^(]*\))/).map((s) => s.trim());
    const par = Object.fromEntries(colunas.map((c, i) => [c, valores[i]]));
    const esperado = { tenant_id: "v_tenant", venda_id: "v_venda", modo: "p_modo", valor: "p_valor", base: "v_base", solicitado_por: "v_pedido_por", autorizado_por: "v_autorizador", autorizado_em: "now()" };
    for (const [coluna, valor] of Object.entries(esperado)) {
      if (par[coluna] !== valor) problemas.push(`grava ${coluna} com ${par[coluna] ?? "nada"} e não com ${valor}`);
    }
    for (const coluna of ["modo", "valor", "base", "solicitado_por", "autorizado_por", "autorizado_em"]) {
      if (!new RegExp(`\\b${coluna}\\s+= EXCLUDED\\.${coluna}\\b`).test(insert[3])) problemas.push(`a autorização nova não troca ${coluna}`);
    }
  }
  if (!/RETURN json_build_object\(\s*'autorizado', true,\s*'autorizado_por', v_autorizador\s*\);/.test(corpo)) problemas.push("não devolve quem autorizou");
  return problemas;
}

/** A pergunta do gatilho: só sim ou não, só no estabelecimento do login, só dentro de gatilho. */
function problemasDaPergunta(sql) {
  const corpo = corpoDe(sql, `CREATE OR REPLACE FUNCTION ${PERGUNTA}`);
  if (!corpo) return ["sem a pergunta"];
  const problemas = [];
  if (!/RETURNS boolean\s+LANGUAGE plpgsql\s+STABLE\s+SECURITY DEFINER\s+SET search_path = public\s+AS \$\$/.test(corpo)) {
    problemas.push("não devolve só sim ou não, não roda como dono ou não fixa o search_path");
  }
  if (!/IF pg_trigger_depth\(\) < 1 THEN\s+RETURN false;\s+END IF;/.test(corpo)) problemas.push("responde fora do gatilho, e o caixa leria a autorização pela API");
  if (!/WHERE a\.tenant_id = public\.tenant_atual_id\(\)\s+AND a\.venda_id = p_venda_id/.test(corpo)) problemas.push("a autorização de outro estabelecimento ou de outra venda serve");
  const folga = escapar(String(FOLGA_DA_CONTA));
  if (!new RegExp(`AND p_desconto <= CASE WHEN a\\.modo = 'fixo' THEN a\\.valor\\s+ELSE round\\(greatest\\(coalesce\\(p_base, 0\\), 0\\) \\* a\\.valor / 100, 2\\)\\s+END \\+ ${folga}`).test(corpo)) {
    problemas.push("o desconto não é comparado com o fixo ou com o percentual sobre a conta, com 1 centavo de folga");
  }
  if (!sql.includes("REVOKE ALL ON FUNCTION public.desconto_autorizado_da_venda(text, numeric, numeric) FROM PUBLIC, anon, authenticated, service_role;")
      || !sql.includes("GRANT EXECUTE ON FUNCTION public.desconto_autorizado_da_venda(text, numeric, numeric) TO authenticated;")
      || /GRANT EXECUTE ON FUNCTION public\.desconto_autorizado_da_venda\(text, numeric, numeric\) TO [^;]*(anon|service_role|PUBLIC)/.test(sql)) {
    problemas.push("a pergunta é chamável por quem não grava venda");
  }
  return problemas;
}

/** O gatilho: decide por current_user, sem rodar como dono; a conta e o desconto. */
function problemasDoGatilho(sql) {
  const corpo = corpoDe(sql, `CREATE OR REPLACE FUNCTION ${GATILHO}`);
  if (!corpo) return ["sem o gatilho"];
  const problemas = [];
  const cabecalho = corpo.slice(0, corpo.indexOf("AS $$"));
  if (!/RETURNS trigger\s+LANGUAGE plpgsql/.test(cabecalho)) problemas.push("a função não é de gatilho");
  if (/SECURITY DEFINER/.test(cabecalho)) problemas.push("o gatilho roda como dono, e current_user nunca seria o do app");
  if (!/SET search_path = public/.test(cabecalho)) problemas.push("o gatilho não fixa o search_path");
  if (/auth\.role\(\)|auth\.jwt\(\)/.test(corpo)) problemas.push("decide pelo token, que dentro da função continua authenticated");
  if (!/BEGIN\s+IF current_user NOT IN \('authenticated', 'anon'\) THEN\s+RETURN NEW;\s+END IF;/.test(corpo)) problemas.push("não deixa passar o servidor, o dono e a venda do delivery, ou confere algo antes");
  // Ajuste 1 da revisão: a venda já gravada (antes da migration, ou pelo
  // recuo) e reenviada pela fila cai na chave única e no 'ja_existia', sem
  // recusa. Senão ela ficava guardada para sempre no aparelho.
  const posConta = corpo.indexOf("IF abs(NEW.total");
  const jaGravada = corpo.match(/IF EXISTS \(SELECT 1 FROM public\.vendas v WHERE v\.id = NEW\.id AND v\.tenant_id = NEW\.tenant_id\) THEN\s+RETURN NEW;\s+END IF;/);
  if (!jaGravada) problemas.push("o reenvio da venda já gravada recebe a recusa em vez de cair no ja_existia, ou olha vendas de outro estabelecimento");
  else if (posConta >= 0 && corpo.indexOf(jaGravada[0]) > posConta) problemas.push("a venda já gravada é conferida antes de passar");
  // Ajuste 1 da revisão: a taxa negativa é desconto sem senha nem ajuste declarado.
  const taxa = corpo.match(/IF NEW\.valor_taxa < 0 THEN\s+RAISE EXCEPTION '[^']+'\s+USING ERRCODE = '(\w+)';/);
  if (!taxa) problemas.push("a taxa de serviço negativa passa, e é desconto sem senha");
  else {
    if (taxa[1] !== CODIGO_CONTA_NAO_FECHA) problemas.push("a taxa negativa não tem o código que o app reconhece");
    if (posConta >= 0 && corpo.indexOf(taxa[0]) > posConta) problemas.push("a taxa negativa é conferida depois da conta");
  }
  if (!/v_base := coalesce\(NEW\.subtotal, 0\) \+ NEW\.valor_taxa;/.test(corpo)) problemas.push("a conta não é subtotal mais taxa, ou a venda sem subtotal escapa");
  const conta = corpo.match(/IF abs\(NEW\.total - greatest\(0, round\(v_base \+ NEW\.valor_ajuste, 2\)\)\) > ([\d.]+) THEN\s+RAISE EXCEPTION '[^']+'\s+USING ERRCODE = '(\w+)';/);
  if (!conta) problemas.push("não confere o total com a conta do checkout");
  else {
    if (Number(conta[1]) !== FOLGA_DA_CONTA) problemas.push("a folga da conta não é 1 centavo");
    if (conta[2] !== CODIGO_CONTA_NAO_FECHA) problemas.push("a conta que não fecha não tem o código que o app reconhece");
  }
  const desconto = corpo.match(/IF NEW\.valor_ajuste < 0\s+AND public\.desconto_autorizado_da_venda\(NEW\.id, -NEW\.valor_ajuste, v_base\) IS NOT TRUE THEN\s+RAISE EXCEPTION '[^']+'\s+USING ERRCODE = '(\w+)';/);
  if (!desconto) problemas.push("não exige a autorização da venda para o desconto");
  else if (desconto[1] !== CODIGO_DESCONTO_SEM_AUTORIZACAO) problemas.push("o desconto sem autorização não tem o código que o app reconhece");
  if (!/DROP TRIGGER IF EXISTS venda_desconto_com_autorizacao ON public\.vendas;\s+CREATE TRIGGER venda_desconto_com_autorizacao\s+BEFORE INSERT ON public\.vendas\s+FOR EACH ROW EXECUTE FUNCTION public\.venda_desconto_com_autorizacao\(\);/.test(sql)) {
    problemas.push("o gatilho não está ligado antes do INSERT da venda");
  }
  return problemas;
}

describe(`desconto com a autorização registrada no banco (${NOME})`, () => {
  it("a migration existe", () => {
    expect(SQL).not.toBe("");
  });

  it("a tabela de autorizações é do estabelecimento, uma por venda, lida só pela gerência e escrita só pela função", () => {
    expect(problemasDaTabela(SQL)).toEqual([]);
  });

  it("autorizar_desconto confere cargo, cadastro, mensalidade, parâmetros e venda não gravada, e a senha por último", () => {
    expect(problemasDaFuncao(SQL)).toEqual([]);
  });

  it("a pergunta do gatilho só responde sim ou não, no estabelecimento do login, dentro do gatilho", () => {
    expect(problemasDaPergunta(SQL)).toEqual([]);
  });

  it("o gatilho recusa ao usuário comum a venda com desconto sem autorização, a taxa negativa e a conta que não fecha, e deixa a venda já gravada cair no ja_existia", () => {
    expect(problemasDoGatilho(SQL)).toEqual([]);
  });

  it("a conta que o banco confere é a do checkout", () => {
    const checkout = lerFonte("src", "features", "pdv", "hooks", "useCheckout.js");
    expect(checkout).toMatch(/const baseComTaxa\s+= round2\(subtotal \+ valorTaxa\);/);
    expect(checkout).toMatch(/const total\s+= round2\(Math\.max\(0, baseComTaxa \+ valorAjuste\)\);/);
    expect(checkout).toMatch(/const val = aj\.mode === "percentual" \? base \* \(v \/ 100\) : v;/);
    const mapa = lerFonte("src", "features", "caixa", "regras", "vendas.js");
    for (const campo of ["valor_taxa: round2(sale.valorTaxa ?? 0)", "valor_ajuste: round2(sale.valorAjuste ?? 0)", "total: round2(sale.total ?? 0)"]) {
      expect(mapa).toContain(campo);
    }
  });

  it("o app chama a função com os nomes e parâmetros que o banco tem", () => {
    const dados = lerFonte("src", "features", "caixa", "dados", "vendas.js");
    expect(dados).toMatch(/supabase\.rpc\("autorizar_desconto", \{\s*p_venda_id: vendaId,\s*p_modo: modo,\s*p_valor: valor,\s*p_base: base,\s*p_senha: senha,\s*\}\)/);
    expect(dados).not.toMatch(/desconto_autorizado_da_venda/);
  });

  it("as frases da janela são as que o banco devolve", () => {
    const corpo = corpoDe(SQL, `CREATE OR REPLACE FUNCTION ${FUNCAO}`);
    expect(corpo).toContain(`'${SENHA_RECUSADA_NO_DESCONTO}'`);
    expect(corpo).toContain(`'${SENHA_NECESSARIA_NO_DESCONTO}'`);
    // Ajuste 2 da revisão: o aviso da venda guardada a libera com esta recusa.
    expect(corpo).toMatch(new RegExp(`RAISE EXCEPTION '${escapar(VENDA_JA_REGISTRADA_NO_DESCONTO)}'\\s+USING ERRCODE = 'invalid_parameter_value';`));
  });

  it("não mexe na gravação da venda nem no delivery", () => {
    expect(SQL).not.toMatch(/FUNCTION public\.registrar_venda_completa/);
    expect(SQL).not.toMatch(/registrar_venda_delivery/);
    expect(SQL).not.toMatch(/delivery_/);
  });

  it("só quem está logado chama a função, e a do gatilho não é chamada direto", () => {
    expect(SQL).toContain("REVOKE ALL ON FUNCTION public.autorizar_desconto(text, text, numeric, numeric, text) FROM PUBLIC, anon;");
    expect(SQL).toContain("GRANT EXECUTE ON FUNCTION public.autorizar_desconto(text, text, numeric, numeric, text) TO authenticated;");
    expect(SQL).toContain("REVOKE ALL ON FUNCTION public.venda_desconto_com_autorizacao() FROM PUBLIC, anon, authenticated;");
    expect(SQL).not.toMatch(/GRANT EXECUTE ON FUNCTION public\.venda_desconto_com_autorizacao/);
  });

  it("os recados do banco não têm travessão nem emoji", () => {
    const recados = [...SQL.matchAll(/RAISE EXCEPTION '([^']*)'|'mensagem', '([^']*)'/g)].map((m) => m[1] ?? m[2]);
    expect(recados.length).toBeGreaterThan(10);
    for (const r of recados) {
      expect(r).not.toMatch(/—/);
      expect(r).not.toMatch(/\p{Extended_Pictographic}/u);
      // `%` sem argumento quebra o RAISE do plpgsql.
      expect(r).not.toMatch(/%/);
    }
  });

  it("os cenários reaplicam a migration depois da 20270211", () => {
    const rodar = lerFonte("scripts", "cenarios-banco", "rodar.sh");
    const lista = rodar.slice(rodar.indexOf("for m in "), rodar.indexOf("; do", rodar.indexOf("for m in ")));
    expect(lista).toContain(NOME);
    expect(lista.indexOf(NOME)).toBeGreaterThan(lista.indexOf("20270211_estoque_com_autorizacao"));
    expect(existsSync(join(RAIZ, "scripts", "cenarios-banco", "104-desconto-com-autorizacao.sql"))).toBe(true);
  });

  it("avisa o vigia do banco", () => {
    expect(SQL.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
  });

  it("a conferência pega cada desvio da tabela, da função, da pergunta e do gatilho (prova da regex)", () => {
    const mutantes = [
      // a tabela
      ["tenant_id      uuid        NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,", "tenant_id      uuid,"],
      ["CHECK (modo IN ('percentual', 'fixo'))", "CHECK (modo IN ('percentual', 'fixo', 'livre'))"],
      [" AND valor NOT IN ('NaN'::numeric, 'Infinity'::numeric))", ")"],
      ["UNIQUE (tenant_id, venda_id)", "UNIQUE (venda_id)"],
      ["ALTER TABLE public.autorizacoes_desconto ENABLE ROW LEVEL SECURITY;", ""],
      ["GRANT SELECT ON public.autorizacoes_desconto TO authenticated;", "GRANT SELECT, INSERT ON public.autorizacoes_desconto TO authenticated;"],
      ["IN ('gerente', 'admin'));\n\nDROP POLICY IF EXISTS autorizacoes_desconto_tenant_isolation", "IN ('gerente', 'admin', 'caixa'));\n\nDROP POLICY IF EXISTS autorizacoes_desconto_tenant_isolation"],
      ["AS RESTRICTIVE FOR ALL\n  USING (tenant_id = public.tenant_atual_id())", "FOR ALL\n  USING (tenant_id = public.tenant_atual_id())"],
      // cargo, cadastro, mensalidade
      ["NOT IN ('admin', 'gerente', 'caixa') THEN", "NOT IN ('admin', 'gerente', 'caixa', 'garcom') THEN"],
      ["     AND u.tenant_id = v_tenant\n", "\n"],
      ["     AND u.active IS TRUE\n", "\n"],
      ["     AND u.role IN ('admin', 'gerente', 'caixa')\n", "\n"],
      ["IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN", "IF false THEN"],
      // parâmetros
      ["IF v_venda = '' OR char_length(v_venda) > 100 THEN", "IF false THEN"],
      ["NOT IN ('percentual', 'fixo') THEN", "NOT IN ('percentual', 'fixo', 'livre') THEN"],
      [" OR p_valor = 'NaN'::numeric OR p_valor IN", " OR p_valor IN"],
      [" OR p_valor <= 0 THEN", " THEN"],
      ["IF p_modo = 'percentual' AND p_valor > 100 THEN", "IF p_modo = 'percentual' AND p_valor > 1000 THEN"],
      ["IF p_modo = 'fixo' AND v_base IS NULL THEN", "IF false THEN"],
      ["IF p_modo = 'fixo' AND round(p_valor, 2) > v_base THEN", "IF false THEN"],
      ["WHERE v.id = v_venda AND v.tenant_id = v_tenant", "WHERE v.id = v_venda"],
      // senha
      ["IF v_autorizador IS NULL THEN\n    RETURN", "IF v_autorizador IS NULL THEN\n    RAISE EXCEPTION 'senha' USING ERRCODE = 'GMD09';\n    RETURN"],
      [`'${SENHA_RECUSADA_NO_DESCONTO}'`, "'Senha errada.'"],
      [`'${SENHA_NECESSARIA_NO_DESCONTO}'`, "'Digite.'"],
      ["VALUES (v_tenant, v_venda, p_modo, p_valor, v_base, v_pedido_por, v_autorizador, now())", "VALUES (v_tenant, v_venda, p_modo, p_valor, v_base, v_pedido_por, v_pedido_por, now())"],
      ["         autorizado_por = EXCLUDED.autorizado_por,\n", "\n"],
      ["'autorizado_por', v_autorizador\n  );", "'autorizado_por', NULL\n  );"],
      // a pergunta
      ["IF pg_trigger_depth() < 1 THEN", "IF false THEN"],
      ["WHERE a.tenant_id = public.tenant_atual_id()\n       AND a.venda_id = p_venda_id", "WHERE a.venda_id = p_venda_id"],
      ["THEN a.valor\n", "THEN a.valor * 2\n"],
      ["* a.valor / 100, 2)", "* a.valor / 10, 2)"],
      ["END + 0.01\n", "END + 1\n"],
      ["GRANT EXECUTE ON FUNCTION public.desconto_autorizado_da_venda(text, numeric, numeric) TO authenticated;", "GRANT EXECUTE ON FUNCTION public.desconto_autorizado_da_venda(text, numeric, numeric) TO authenticated, anon;"],
      // o gatilho
      ["IF current_user NOT IN ('authenticated', 'anon') THEN\n    RETURN NEW;", "IF auth.role() NOT IN ('authenticated', 'anon') THEN\n    RETURN NEW;"],
      ["RETURNS trigger\nLANGUAGE plpgsql\nSET search_path = public", "RETURNS trigger\nLANGUAGE plpgsql\nSECURITY DEFINER\nSET search_path = public"],
      ["v_base := coalesce(NEW.subtotal, 0) + NEW.valor_taxa;", "v_base := NEW.subtotal + NEW.valor_taxa;"],
      ["round(v_base + NEW.valor_ajuste, 2))) > 0.01 THEN", "round(v_base + NEW.valor_ajuste, 2))) > 1 THEN"],
      ["acréscimo.'\n      USING ERRCODE = 'GMD02'", "acréscimo.'\n      USING ERRCODE = 'P0001'"],
      // ajuste 1 da revisão: a venda já gravada e a taxa negativa
      ["IF EXISTS (SELECT 1 FROM public.vendas v WHERE v.id = NEW.id AND v.tenant_id = NEW.tenant_id) THEN\n    RETURN NEW;\n  END IF;", ""],
      ["WHERE v.id = NEW.id AND v.tenant_id = NEW.tenant_id", "WHERE v.id = NEW.id"],
      ["IF NEW.valor_taxa < 0 THEN", "IF NEW.valor_taxa < -100 THEN"],
      ["negativa.'\n      USING ERRCODE = 'GMD02'", "negativa.'\n      USING ERRCODE = 'P0001'"],
      ["IF NEW.valor_ajuste < 0\n", "IF NEW.valor_ajuste < -10\n"],
      ["USING ERRCODE = 'GMD01'", "USING ERRCODE = 'P0001'"],
      ["BEFORE INSERT ON public.vendas", "AFTER INSERT ON public.vendas"],
    ];
    for (const [de, para] of mutantes) {
      expect(SQL.split(de).length, `o mutante não achou: ${de}`).toBe(2);
      const mutado = SQL.replace(de, para);
      expect([...problemasDaTabela(mutado), ...problemasDaFuncao(mutado), ...problemasDaPergunta(mutado), ...problemasDoGatilho(mutado)], de).not.toEqual([]);
    }
  });

  it("a conferência pega a função que olha a mensalidade depois da senha (prova da regex)", () => {
    const corpo = corpoDe(SQL, `CREATE OR REPLACE FUNCTION ${FUNCAO}`);
    const mensalidade = corpo.match(/\s+IF public\.assinatura_ativa\(v_tenant\) IS NOT TRUE THEN[\s\S]*?END IF;/)?.[0];
    expect(mensalidade).toBeTruthy();
    const depois = SQL.replace(mensalidade, "").replace("  INSERT INTO public.autorizacoes_desconto AS a", `${mensalidade}\n  INSERT INTO public.autorizacoes_desconto AS a`);
    expect(problemasDaFuncao(depois)).toContain("confere public.assinatura_ativa(v_tenant) depois da senha, e a recusa gasta tentativa");
  });
});
