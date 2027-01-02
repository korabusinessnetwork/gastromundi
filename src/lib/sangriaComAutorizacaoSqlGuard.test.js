import { existsSync, readFileSync, readdirSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";
import { CARGOS_MOVIMENTO_CAIXA } from "@/components/desktop/sidebar/apoio";
import { LIMITE_SANGRIA_PADRAO, MOTIVO_MIN, MOTIVO_MAX, ROTULO_TIPO } from "@/features/caixa/regras/caixaMovimentos";
import {
  SENHA_RECUSADA_NA_RETIRADA,
  CODIGO_CAIXA_FECHADO_NO_BANCO,
  CAIXA_FECHADO,
} from "@/features/caixa/regras/movimentoNoBanco";
import { RECUSA_DA_MENSALIDADE_NO_BANCO } from "@/features/caixa/regras/avisosDoCancelamento";

/**
 * Guard da 20270210 (TD036, segunda parte, e TD043, rodada 208): a sangria e o
 * suprimento passam a ser registrados pela função registrar_movimento_caixa,
 * que confere cargo, mensalidade, tipo, valor, motivo, caixa aberto e limite no
 * banco, e a senha do gerente ou admin por último quando a sangria passa do
 * limite. Antes, o app fazia o INSERT direto em caixa_movimentos com autor e
 * "autorizado por" em texto livre, e o banco só conferia tipo e valor > 0: pela
 * API, o caixa gravava qualquer sangria, com qualquer nome, sem senha.
 *
 * Junto, o TD043: acertar a senha de gerência deixa de apagar as falhas, em
 * verificar_senha_admin e em autorizador_pela_senha, que ficam iguais às
 * vigentes linha a linha fora isso.
 *
 * Comportamento real em scripts/cenarios-banco/101-sangria-com-autorizacao.sql.
 */

const RAIZ = process.cwd();
const NOME = "20270210_sangria_com_autorizacao";
const DIR = join(RAIZ, "supabase", "migrations");
const CAMINHO = join(DIR, `${NOME}.sql`);
const semComentario = (sql) => sql.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const lerMigration = (arquivo) => readFileSync(join(DIR, arquivo), "utf8").replace(/\r/g, "");
const CRU = existsSync(CAMINHO) ? readFileSync(CAMINHO, "utf8").replace(/\r/g, "") : "";
const SQL = semComentario(CRU);
const lerFonte = (...partes) => readFileSync(join(RAIZ, ...partes), "utf8").replace(/\r/g, "");

const FUNCAO = "public.registrar_movimento_caixa(p_tipo text, p_valor numeric, p_motivo text, p_senha text DEFAULT NULL)";
const GATILHO = "public.caixa_movimento_so_pela_funcao()";
const COLUNAS_DA_TELA = "id,tipo,valor,motivo,autor,autorizado_por,created_at";

const corpoDe = (sql, cabecalho) => {
  const inicio = sql.indexOf(cabecalho);
  if (inicio < 0) return "";
  const fim = sql.indexOf("$$;", inicio);
  return sql.slice(inicio, fim < 0 ? undefined : fim);
};
const normalizar = (sql) => sql.replace(/\s+/g, " ").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")").trim();
/** Troca `de` por `para` exatamente uma vez, ou devolve null. */
const trocarUmaVez = (texto, de, para) => (texto === null || texto.split(de).length !== 2 ? null : texto.replace(de, para));
const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Os cargos de `IF COALESCE(... gastro_role ...) NOT IN (...)`, em ordem alfabética. */
const cargosDe = (corpo) => {
  const m = corpo.match(
    /IF COALESCE\(auth\.jwt\(\) -> 'app_metadata' ->> 'gastro_role', ''\) NOT IN \(([^)]*)\) THEN\s+RAISE EXCEPTION '[^']+'\s+USING ERRCODE = 'insufficient_privilege';/,
  );
  return m ? [...m[1].matchAll(/'(\w+)'/g)].map((c) => c[1]).sort().join() : "";
};

// O teto do valor sai da precisão da coluna (20261203): numeric(12,2).
const PRECISAO = lerMigration("20261203_dinheiro_precisao.sql").match(/\('caixa_movimentos',\s*'valor',\s*(\d+),\s*(\d+)\)/);
const TETO_VALOR = PRECISAO ? (10 ** (Number(PRECISAO[1]) - Number(PRECISAO[2])) - 10 ** -Number(PRECISAO[2])).toFixed(Number(PRECISAO[2])) : "";

/** A função que registra: cada recorte, na ordem, e a senha por último. */
function problemasDaFuncao(sql) {
  const corpo = corpoDe(sql, `CREATE OR REPLACE FUNCTION ${FUNCAO}`);
  if (!corpo) return ["sem a função"];
  const problemas = [];
  if (!/RETURNS json\s+LANGUAGE plpgsql\s+VOLATILE\s+SECURITY DEFINER\s+SET search_path = public, auth, extensions\s+AS \$\$/.test(corpo)) {
    problemas.push("não devolve json, não roda como dono ou não fixa o search_path");
  }
  if (cargosDe(corpo) !== [...CARGOS_MOVIMENTO_CAIXA].sort().join()) problemas.push("os cargos aceitos não são os da barra lateral");
  if (!/v_tenant\s+uuid\s*:=\s*public\.tenant_atual_id\(\);/.test(corpo)) problemas.push("o estabelecimento não vem do login");
  if (!new RegExp(`IF public\\.assinatura_ativa\\(v_tenant\\) IS NOT TRUE THEN\\s+RAISE EXCEPTION '${escapar(RECUSA_DA_MENSALIDADE_NO_BANCO)}'\\s+USING ERRCODE = 'insufficient_privilege';`).test(corpo)) {
    problemas.push("passa por cima do bloqueio da mensalidade, ou com outra frase");
  }

  // Quem registra: o cadastro do login, neste estabelecimento. Nunca o app.
  const quem = corpo.match(/FROM public\.users u\s+WHERE ([^;]*);/)?.[1] ?? "";
  if (!/u\.auth_id = auth\.uid\(\)/.test(quem) || !/u\.tenant_id = v_tenant/.test(quem)) {
    problemas.push("quem registra não vem do login deste estabelecimento");
  }
  if (!/u\.active IS TRUE/.test(quem)) problemas.push("o funcionário desligado continua registrando movimento");
  if (!/u\.role IN \('admin', 'gerente', 'caixa'\)/.test(quem)) problemas.push("o funcionário rebaixado continua registrando movimento até o token renovar");
  if (!/SELECT u\.username,/.test(corpo)) problemas.push("o autor não é o usuário de login, como o app gravava");

  // Tipo, valor e motivo, como a validação da janela.
  const tipos = Object.keys(ROTULO_TIPO).map((t) => `'${t}'`).join(", ");
  if (!corpo.includes(`IF p_tipo IS NULL OR p_tipo NOT IN (${tipos}) THEN`)) problemas.push("aceita tipo que a janela não tem");
  if (!/IF p_valor IS NULL OR p_valor = 'NaN'::numeric OR p_valor IN \('Infinity'::numeric, '-Infinity'::numeric\) THEN\s+RAISE EXCEPTION/.test(corpo)) {
    problemas.push("aceita valor vazio, NaN ou infinito");
  }
  if (!/v_valor := round\(p_valor, 2\);/.test(corpo)) problemas.push("não arredonda o valor como o app (round2)");
  if (!/IF v_valor <= 0 THEN\s+RAISE EXCEPTION/.test(corpo)) problemas.push("aceita valor zero ou negativo");
  if (!new RegExp(`IF v_valor > ${escapar(TETO_VALOR)} THEN\\s+RAISE EXCEPTION`).test(corpo)) problemas.push("o teto do valor não é o da coluna");
  if (!/v_motivo\s+text\s*:=\s*regexp_replace\(coalesce\(p_motivo, ''\), '\^\[\[:space:\]\]\+\|\[\[:space:\]\]\+\$', '', 'g'\);/.test(corpo)) {
    problemas.push("o motivo não é aparado como o app apara");
  }
  if (Number(corpo.match(/IF char_length\(v_motivo\) < (\d+) THEN\s+RAISE EXCEPTION/)?.[1]) !== MOTIVO_MIN) problemas.push("o mínimo do motivo não é o da janela");
  if (Number(corpo.match(/IF char_length\(v_motivo\) > (\d+) THEN\s+RAISE EXCEPTION/)?.[1]) !== MOTIVO_MAX) problemas.push("o teto do motivo não é o da janela");

  // O caixa aberto e a sessão, lidos do banco no estabelecimento do login.
  const lerChave = (chave) => new RegExp(`FROM public\\.config c\\s+WHERE c\\.tenant_id = v_tenant\\s+AND c\\.key = '${chave}';`).test(corpo);
  if (!lerChave("caixa_aberto")) problemas.push("o caixa aberto não é lido do banco deste estabelecimento");
  if (!new RegExp(`IF v_aberto IS DISTINCT FROM 'true'::jsonb AND v_aberto IS DISTINCT FROM '"true"'::jsonb THEN\\s+RAISE EXCEPTION '${escapar(CAIXA_FECHADO)}'\\s+USING ERRCODE = '${CODIGO_CAIXA_FECHADO_NO_BANCO}';`).test(corpo)) {
    problemas.push("aceita movimento com o caixa fechado, ou sem o código e a frase que o app reconhece");
  }
  if (!lerChave("sessao_aberta_em")) problemas.push("a sessão não é lida do banco deste estabelecimento");
  if (!lerChave("limite_sangria")) problemas.push("o limite não é lido do banco deste estabelecimento");
  if (!new RegExp(`v_limite := ${LIMITE_SANGRIA_PADRAO};`).test(corpo)) problemas.push("o limite torto não cai no padrão do app");
  if (!/IF p_tipo = 'sangria'\s+AND \(v_valor > v_limite OR NULLIF\(btrim\(coalesce\(p_senha, ''\)\), ''\) IS NOT NULL\) THEN/.test(corpo)) {
    problemas.push("a comparação com o limite não é a do app, ou a senha que vem abaixo do limite não é conferida");
  }

  // A senha: por último, pela autorizador_pela_senha, e a errada devolve a recusa.
  const senha = corpo.match(/v_autorizador := public\.autorizador_pela_senha\(p_senha\);\s+IF v_autorizador IS NULL THEN([\s\S]*?)END IF;/);
  if (!senha) {
    problemas.push("não confere a senha pela autorizador_pela_senha");
  } else {
    if (/RAISE/.test(senha[1])) problemas.push("a senha errada levanta erro e desfaz a tentativa contada");
    if (!/RETURN json_build_object\(/.test(senha[1]) || !senha[1].includes("'senha_incorreta'")
        || !senha[1].includes(`'${SENHA_RECUSADA_NA_RETIRADA}'`)) {
      problemas.push("a senha errada não devolve a recusa com a frase da janela");
    }
  }
  const posSenha = corpo.indexOf("public.autorizador_pela_senha(p_senha)");
  const posInsert = corpo.indexOf("INSERT INTO public.caixa_movimentos");
  if (posInsert < 0) return [...problemas, "sem o INSERT do movimento"];
  if (posSenha < 0 || posInsert < posSenha) problemas.push("grava antes de conferir a senha");
  for (const recorte of ["'limite_sangria'", "'caixa_aberto'", "IF char_length(v_motivo) >", "IF v_valor <= 0", "public.assinatura_ativa(v_tenant)"]) {
    if (posSenha >= 0 && corpo.indexOf(recorte) > posSenha) problemas.push(`confere ${recorte} depois da senha, e a recusa gasta tentativa`);
  }

  // Sem senha acima do limite: o caixa é recusado; gerente e admin ativos ficam
  // com o próprio nome (o pagamento de entregador, que não pede senha).
  const semSenha = corpo.match(/IF NULLIF\(btrim\(coalesce\(p_senha, ''\)\), ''\) IS NULL THEN([\s\S]*?)ELSE\s+v_autorizador := public\.autorizador_pela_senha/)?.[1] ?? "";
  if (!/IF v_gerencia THEN\s+v_autorizador := v_quem;\s+ELSE\s+RETURN json_build_object\(\s*'registrado', false,\s*'recusa', 'senha_necessaria'/.test(semSenha)) {
    problemas.push("sem senha acima do limite, o caixa grava ou a gerência não fica com o próprio nome");
  }
  if (!/u\.role IN \('gerente', 'admin'\) AND u\.active IS TRUE/.test(corpo)) problemas.push("a gerência sem senha não é a do cadastro ativo");

  const insert = corpo.slice(posInsert).match(/INSERT INTO public\.caixa_movimentos \(([^)]*)\)\s+VALUES \(([^)]*)\)/);
  if (!insert) {
    problemas.push("o INSERT não diz as colunas");
  } else {
    const colunas = insert[1].split(",").map((s) => s.trim());
    const valores = insert[2].split(",").map((s) => s.trim());
    const par = Object.fromEntries(colunas.map((c, i) => [c, valores[i]]));
    const esperado = { tenant_id: "v_tenant", tipo: "p_tipo", valor: "v_valor", motivo: "v_motivo", autor: "v_autor", autorizado_por: "v_autorizador", sessao_aberta_em: "v_sessao" };
    for (const [coluna, valor] of Object.entries(esperado)) {
      if (par[coluna] !== valor) problemas.push(`grava ${coluna} com ${par[coluna] ?? "nada"} e não com ${valor}`);
    }
  }
  const linha = corpo.match(/'movimento', json_build_object\(([\s\S]*?)\)\s*\);/)?.[1] ?? "";
  const devolvidas = [...linha.matchAll(/'(\w+)', v_linha\.(\w+)/g)].filter((m) => m[1] === m[2]).map((m) => m[1]).join(",");
  if (!/RETURN json_build_object\(\s*'registrado', true,/.test(corpo) || devolvidas !== COLUNAS_DA_TELA) {
    problemas.push("não devolve a linha com as colunas que a tela e o comprovante usam");
  }
  return problemas;
}

/** O gatilho: usuário comum não grava direto, por current_user, sem rodar como dono. */
function problemasDoGatilho(sql) {
  const corpo = corpoDe(sql, `CREATE OR REPLACE FUNCTION ${GATILHO}`);
  if (!corpo) return ["sem o gatilho"];
  const problemas = [];
  const cabecalho = corpo.slice(0, corpo.indexOf("AS $$"));
  if (!/RETURNS trigger\s+LANGUAGE plpgsql/.test(cabecalho)) problemas.push("a função não é de gatilho");
  if (/SECURITY DEFINER/.test(cabecalho)) problemas.push("o gatilho roda como dono, e current_user nunca seria o do app");
  if (!/SET search_path = public/.test(cabecalho)) problemas.push("o gatilho não fixa o search_path");
  if (/auth\.role\(\)|auth\.jwt\(\)/.test(corpo)) problemas.push("decide pelo token, que dentro da função continua authenticated");
  if (!/IF current_user IN \('authenticated', 'anon'\) THEN\s+RAISE EXCEPTION '[^']+'\s+USING ERRCODE = 'insufficient_privilege';\s+END IF;\s+RETURN NEW;/.test(corpo)) {
    problemas.push("não recusa o usuário comum");
  }
  if (!/DROP TRIGGER IF EXISTS caixa_movimento_so_pela_funcao ON public\.caixa_movimentos;\s+CREATE TRIGGER caixa_movimento_so_pela_funcao\s+BEFORE INSERT ON public\.caixa_movimentos\s+FOR EACH ROW EXECUTE FUNCTION public\.caixa_movimento_so_pela_funcao\(\);/.test(sql)) {
    problemas.push("o gatilho não está ligado antes do INSERT");
  }
  return problemas;
}

// ── TD043: o acerto não apaga as falhas ──────────────────────────────
// As duas funções são as vigentes (verificar_senha_admin da 20270105 e
// autorizador_pela_senha da 20270209) linha a linha, com só o ramo do acerto a
// menos: as falhas só recomeçam quando a janela de 1 minuto vence.
const VERIFICAR_VIGENTE = semComentario(lerMigration("20270105_trancar_banco.sql"));
const AUTORIZADOR_VIGENTE = semComentario(lerMigration("20270209_cancelar_comanda_e_item_com_autorizacao.sql"));
const CAB_VERIFICAR = "CREATE OR REPLACE FUNCTION public.verificar_senha_admin(";
const CAB_AUTORIZADOR = "CREATE OR REPLACE FUNCTION public.autorizador_pela_senha(p_senha text)";
// A linha de tentativas criada antes da conferência (integração da rodada
// 208): sem ela, chamadas ao mesmo tempo na primeira rajada de uma conta
// conferiam a senha antes de qualquer falha gravada.
const LINHA_ANTES = [
  "SELECT falhas, janela_inicio INTO v_falhas, v_inicio FROM public.senha_admin_tentativas WHERE auth_id = v_caller FOR UPDATE;",
  "INSERT INTO public.senha_admin_tentativas (auth_id, falhas, janela_inicio) VALUES (v_caller, 0, now()) ON CONFLICT (auth_id) DO NOTHING; SELECT falhas, janela_inicio INTO v_falhas, v_inicio FROM public.senha_admin_tentativas WHERE auth_id = v_caller FOR UPDATE;",
];
const TD043 = [
  [CAB_VERIFICAR, VERIFICAR_VIGENTE, [
    ["IF v_ok THEN DELETE FROM public.senha_admin_tentativas WHERE auth_id = v_caller; ELSE INSERT", "IF NOT v_ok THEN INSERT"], LINHA_ANTES]],
  [CAB_AUTORIZADOR, AUTORIZADOR_VIGENTE, [
    ["IF v_nome IS NOT NULL THEN DELETE FROM public.senha_admin_tentativas WHERE auth_id = v_caller; ELSE INSERT", "IF v_nome IS NULL THEN INSERT"], LINHA_ANTES]],
];

function problemasDoTD043(sql) {
  const problemas = [];
  for (const [cabecalho, vigente, mudancas] of TD043) {
    const nome = cabecalho.match(/public\.(\w+)/)[1];
    const corpo = corpoDe(sql, cabecalho);
    if (!corpo) { problemas.push(`não redefine ${nome}`); continue; }
    const esperado = mudancas.reduce((texto, [de, para]) => trocarUmaVez(texto, de, para), normalizar(corpoDe(vigente, cabecalho)));
    if (esperado === null) problemas.push(`a ${nome} vigente mudou e a conferência linha a linha precisa ser revista`);
    else if (normalizar(corpo) !== esperado) problemas.push(`${nome} não é a vigente com só o acerto sem apagar as falhas`);
    if (/DELETE FROM public\.senha_admin_tentativas/.test(corpo)) problemas.push(`${nome} ainda apaga as falhas no acerto`);
  }
  if (!SQL_REVOKES.every((r) => sql.includes(r))) problemas.push("as permissões das duas funções não são as de antes");
  return problemas;
}
const SQL_REVOKES = [
  "REVOKE EXECUTE ON FUNCTION public.verificar_senha_admin(text, text) FROM PUBLIC, anon;",
  "GRANT EXECUTE ON FUNCTION public.verificar_senha_admin(text, text) TO authenticated;",
  "REVOKE ALL ON FUNCTION public.autorizador_pela_senha(text) FROM PUBLIC, anon, authenticated, service_role;",
];

/** A última migration que define cada função e o corpo dela ali. */
function definicoesVigentes() {
  const arquivos = readdirSync(DIR).filter((n) => n.endsWith(".sql")).sort();
  const vigentes = new Map();
  for (const arquivo of arquivos) {
    const sql = semComentario(lerMigration(arquivo));
    for (const m of sql.matchAll(/CREATE OR REPLACE FUNCTION public\.(\w+)\s*\(/g)) {
      const abre = /AS (\$\w*\$)/.exec(sql.slice(m.index));
      if (!abre) continue;
      const inicioCorpo = m.index + abre.index + abre[0].length;
      const fim = sql.indexOf(`${abre[1]};`, inicioCorpo);
      vigentes.set(m[1], { arquivo, corpo: sql.slice(m.index, fim < 0 ? undefined : fim) });
    }
  }
  return vigentes;
}

describe(`sangria com a senha conferida no banco e o TD043 (${NOME})`, () => {
  it("a migration existe", () => {
    expect(SQL).not.toBe("");
  });

  it("a precisão da coluna do valor foi lida", () => {
    expect(TETO_VALOR).toBe("9999999999.99");
  });

  it("registrar_movimento_caixa confere cargo, mensalidade, tipo, valor, motivo, caixa aberto e limite no banco, e a senha por último", () => {
    expect(problemasDaFuncao(SQL)).toEqual([]);
  });

  it("o gatilho recusa ao usuário comum o INSERT direto em caixa_movimentos", () => {
    expect(problemasDoGatilho(SQL)).toEqual([]);
  });

  it("TD043: verificar_senha_admin e autorizador_pela_senha são as vigentes, só sem apagar as falhas no acerto", () => {
    expect(problemasDoTD043(SQL)).toEqual([]);
  });

  it("TD043: nenhuma função vigente apaga as falhas de quem acertou a senha", () => {
    const vigentes = definicoesVigentes();
    const usamATabela = [...vigentes].filter(([, { corpo }]) => /senha_admin_tentativas/.test(corpo));
    // As de conferir a senha (a do estoque, da 20270211, é a autorizador_pela_senha
    // com o filtro da permissão Estoque; a do cadeado do Relatório, da 20270425, é
    // a verificar_senha_admin com o usuário e a permissão Relatórios); a de apagar
    // os dados de um estabelecimento (20270111) limpa as linhas das contas que
    // saem, não é um acerto.
    expect(usamATabela.map(([nome]) => nome).sort()).toEqual(["apagar_dados_estabelecimento", "autorizador_pela_senha", "estoque_autorizador_pela_senha", "verificar_senha_admin", "verificar_senha_relatorio"]);
    for (const [nome, { arquivo, corpo }] of usamATabela) {
      expect(corpo, `${nome} (${arquivo})`).not.toMatch(/DELETE FROM public\.senha_admin_tentativas WHERE auth_id = v_caller/);
    }
    expect(vigentes.get("verificar_senha_admin").arquivo).toBe(`${NOME}.sql`);
    expect(vigentes.get("autorizador_pela_senha").arquivo).toBe(`${NOME}.sql`);
  });

  it("as frases da janela são as que o banco devolve", () => {
    const corpo = corpoDe(SQL, `CREATE OR REPLACE FUNCTION ${FUNCAO}`);
    expect(corpo).toContain(`'${SENHA_RECUSADA_NA_RETIRADA}'`);
    expect(corpo).toContain(`'${CAIXA_FECHADO}'`);
  });

  it("o teto do motivo é o da janela e o do corte do app", () => {
    const janela = lerFonte("src", "features", "caixa", "desktop", "MovimentoCaixaModal.jsx");
    expect(janela).toMatch(/maxLength=\{MOTIVO_MAX\}/);
    const caixa = lerFonte("src", "context", "CaixaProvider.jsx");
    expect(caixa).toMatch(/sanitizeInput\(String\(motivo\)\.trim\(\), MOTIVO_MAX\)/);
  });

  it("a comparação com o limite é a do app", () => {
    expect(lerFonte("src", "features", "caixa", "regras", "caixaMovimentos.js")).toMatch(/return v > limiteSangriaValido\(limite\);/);
  });

  it("o app chama a função com os nomes e parâmetros que o banco tem, e sem autor nem autorizado", () => {
    const dados = lerFonte("src", "features", "caixa", "dados", "caixa.js");
    expect(dados).toMatch(/supabase\.rpc\("registrar_movimento_caixa", \{\s*p_tipo: tipo,\s*p_valor: valor,\s*p_motivo: motivo,\s*p_senha: senha,\s*\}\)/);
    const chamada = dados.slice(dados.indexOf('rpc("registrar_movimento_caixa"'));
    expect(chamada.slice(0, chamada.indexOf("})"))).not.toMatch(/autor/);
  });

  it("não abre tabela nenhuma: nenhuma regra nem permissão de tabela nova", () => {
    expect(SQL).not.toMatch(/CREATE POLICY/i);
    expect(SQL).not.toMatch(/GRANT\s+[\w, ]+\s+ON\s+(TABLE\s+)?public\.\w+/i);
  });

  it("só quem está logado chama a função", () => {
    expect(SQL).toContain("REVOKE ALL ON FUNCTION public.registrar_movimento_caixa(text, numeric, text, text) FROM PUBLIC, anon;");
    expect(SQL).toContain("GRANT EXECUTE ON FUNCTION public.registrar_movimento_caixa(text, numeric, text, text) TO authenticated;");
    expect(SQL).not.toMatch(/GRANT EXECUTE ON FUNCTION public\.autorizador_pela_senha/);
  });

  it("os recados do banco não têm travessão nem emoji", () => {
    const recados = [...SQL.matchAll(/RAISE EXCEPTION '([^']*)'|'mensagem', '([^']*)'/g)].map((m) => m[1] ?? m[2]);
    expect(recados.length).toBeGreaterThan(8);
    for (const r of recados) {
      expect(r).not.toMatch(/—/);
      expect(r).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });

  it("os cenários reaplicam a migration depois da 20270209", () => {
    const rodar = lerFonte("scripts", "cenarios-banco", "rodar.sh");
    const lista = rodar.slice(rodar.indexOf("for m in "), rodar.indexOf("; do", rodar.indexOf("for m in ")));
    expect(lista).toContain(NOME);
    expect(lista.indexOf(NOME)).toBeGreaterThan(lista.indexOf("20270209_cancelar_comanda_e_item_com_autorizacao"));
    expect(existsSync(join(RAIZ, "scripts", "cenarios-banco", "101-sangria-com-autorizacao.sql"))).toBe(true);
  });

  it("avisa o vigia do banco", () => {
    expect(SQL.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
  });

  it("a conferência pega cada desvio da função e do gatilho (prova da regex)", () => {
    const mutantes = [
      // cargo, mensalidade, autor
      ["NOT IN ('admin', 'gerente', 'caixa')", "NOT IN ('admin', 'gerente', 'caixa', 'garcom')"],
      ["IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN", "IF false THEN"],
      ["     AND u.tenant_id = v_tenant\n", "\n"],
      ["     AND u.active IS TRUE\n", "\n"],
      ["     AND u.role IN ('admin', 'gerente', 'caixa')\n", "\n"],
      ["SELECT u.username,", "SELECT u.name,"],
      // tipo, valor, motivo
      ["NOT IN ('sangria', 'suprimento')", "NOT IN ('sangria', 'suprimento', 'estorno')"],
      [" OR p_valor = 'NaN'::numeric", ""],
      ["v_valor := round(p_valor, 2);", "v_valor := p_valor;"],
      ["IF v_valor <= 0 THEN", "IF v_valor < 0 THEN"],
      ["IF v_valor > 9999999999.99 THEN", "IF v_valor > 99999999999.99 THEN"],
      [`IF char_length(v_motivo) < ${MOTIVO_MIN} THEN`, "IF char_length(v_motivo) < 1 THEN"],
      [`IF char_length(v_motivo) > ${MOTIVO_MAX} THEN`, "IF char_length(v_motivo) > 200 THEN"],
      // caixa aberto, sessão, limite
      ["IF v_aberto IS DISTINCT FROM 'true'::jsonb AND v_aberto IS DISTINCT FROM '\"true\"'::jsonb THEN", "IF false THEN"],
      ["USING ERRCODE = 'GMC04'", "USING ERRCODE = 'P0001'"],
      ["WHERE c.tenant_id = v_tenant\n     AND c.key = 'caixa_aberto'", "WHERE c.key = 'caixa_aberto'"],
      ["WHERE c.tenant_id = v_tenant\n     AND c.key = 'limite_sangria'", "WHERE c.key = 'limite_sangria'"],
      [`v_limite := ${LIMITE_SANGRIA_PADRAO};`, "v_limite := 1000000;"],
      ["AND (v_valor > v_limite OR NULLIF", "AND (v_valor >= v_limite OR NULLIF"],
      [" OR NULLIF(btrim(coalesce(p_senha, '')), '') IS NOT NULL) THEN", ") THEN"],
      ["v_autorizador, v_sessao)", "v_autorizador, NULL)"],
      // senha
      ["IF v_autorizador IS NULL THEN\n        RETURN", "IF v_autorizador IS NULL THEN\n        RAISE EXCEPTION 'senha' USING ERRCODE = 'GMC09';\n        RETURN"],
      [`'${SENHA_RECUSADA_NA_RETIRADA}'`, "'Senha errada.'"],
      ["IF v_gerencia THEN\n        v_autorizador := v_quem;", "IF true THEN\n        v_autorizador := v_quem;"],
      ["u.role IN ('gerente', 'admin') AND u.active IS TRUE", "u.role IN ('gerente', 'admin', 'caixa') AND u.active IS TRUE"],
      // a linha gravada e a devolvida
      ["v_autor, v_autorizador", "p_motivo, v_autorizador"],
      ["'autorizado_por', v_linha.autorizado_por,", ""],
      // o gatilho
      ["IF current_user IN ('authenticated', 'anon') THEN\n    RAISE", "IF auth.role() IN ('authenticated', 'anon') THEN\n    RAISE"],
      ["RETURNS trigger\nLANGUAGE plpgsql\nSET search_path = public", "RETURNS trigger\nLANGUAGE plpgsql\nSECURITY DEFINER\nSET search_path = public"],
      ["BEFORE INSERT ON public.caixa_movimentos", "AFTER INSERT ON public.caixa_movimentos"],
    ];
    for (const [de, para] of mutantes) {
      expect(SQL.split(de).length, `o mutante não achou: ${de}`).toBe(2);
      const mutado = SQL.replace(de, para);
      expect([...problemasDaFuncao(mutado), ...problemasDoGatilho(mutado)], de).not.toEqual([]);
    }
  });

  it("a conferência pega a função que consulta o limite depois da senha (prova da regex)", () => {
    const corpo = corpoDe(SQL, `CREATE OR REPLACE FUNCTION ${FUNCAO}`);
    const leitura = corpo.match(/\s+SELECT c\.value INTO v_limite_cfg[\s\S]*?AND c\.key = 'limite_sangria';/)?.[0];
    expect(leitura).toBeTruthy();
    const semLeitura = SQL.replace(leitura, "");
    const depois = semLeitura.replace("  INSERT INTO public.caixa_movimentos", `${leitura}\n  INSERT INTO public.caixa_movimentos`);
    expect(problemasDaFuncao(depois)).toContain("confere 'limite_sangria' depois da senha, e a recusa gasta tentativa");
  });

  it("a conferência do TD043 pega a função que volta a apagar as falhas ou muda outra linha (prova da regex)", () => {
    const mutantes = [
      ["IF NOT v_ok THEN\n    INSERT", "IF v_ok THEN\n    DELETE FROM public.senha_admin_tentativas WHERE auth_id = v_caller;\n  ELSE\n    INSERT"],
      ["IF v_nome IS NULL THEN\n    INSERT", "IF v_nome IS NOT NULL THEN\n    DELETE FROM public.senha_admin_tentativas WHERE auth_id = v_caller;\n  ELSE\n    INSERT"],
      ["AND v_falhas >= 5 THEN\n    RAISE EXCEPTION 'Muitas tentativas de senha. Aguarde um minuto e tente novamente.';\n  END IF;\n\n  IF p_username",
        "AND v_falhas >= 6 THEN\n    RAISE EXCEPTION 'Muitas tentativas de senha. Aguarde um minuto e tente novamente.';\n  END IF;\n\n  IF p_username"],
      ["  ORDER BY pu.id\n", "\n"],
      ["  VALUES (v_caller, 0, now())\n  ON CONFLICT (auth_id) DO NOTHING;\n\n  SELECT falhas, janela_inicio INTO v_falhas, v_inicio\n  FROM public.senha_admin_tentativas\n  WHERE auth_id = v_caller\n  FOR UPDATE;\n\n  IF FOUND AND v_inicio > now() - interval '1 minute' AND v_falhas >= 5 THEN\n    RAISE EXCEPTION 'Muitas tentativas de senha. Aguarde um minuto e tente novamente.';\n  END IF;\n\n  IF p_username",
        "  VALUES (v_caller, 0, now())\n  ON CONFLICT (auth_id) DO NOTHING;\n\n  IF FOUND AND v_falhas >= 5 THEN\n    RAISE EXCEPTION 'Muitas tentativas de senha. Aguarde um minuto e tente novamente.';\n  END IF;\n\n  IF p_username"],
      ["REVOKE ALL ON FUNCTION public.autorizador_pela_senha(text) FROM PUBLIC, anon, authenticated, service_role;",
        "REVOKE ALL ON FUNCTION public.autorizador_pela_senha(text) FROM PUBLIC, anon;"],
    ];
    for (const [de, para] of mutantes) {
      expect(SQL.split(de).length, `o mutante não achou: ${de}`).toBe(2);
      expect(problemasDoTD043(SQL.replace(de, para)), de).not.toEqual([]);
    }
  });
});
