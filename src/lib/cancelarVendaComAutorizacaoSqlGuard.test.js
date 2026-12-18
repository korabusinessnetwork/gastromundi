import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";
import {
  SENHA_RECUSADA_NO_CANCELAMENTO,
  RECUSA_DA_MENSALIDADE_NO_BANCO,
  CODIGO_VENDA_JA_CANCELADA_NO_BANCO,
} from "@/features/caixa/regras/avisosDoCancelamento";

/**
 * Guard da 20270203 (TD035, rodada 205).
 *
 * Cancelar uma venda fechada exigia a senha de gerente ou admin só na tela: o
 * app conferia a senha (verificar_senha_admin) e depois fazia um UPDATE direto
 * em `vendas`, que a regra vendas_all_caixa_up e o gatilho venda_so_cancelamento
 * deixam o caixa fazer. Pela API, o caixa cancelava sem gerente nenhum, e desde
 * a rodada 201 isso cancela também o lançamento da venda no Financeiro.
 *
 * A correção é uma função que roda como dono, confere a senha no banco e só
 * então cancela a venda e os lançamentos, e o gatilho passa a recusar o
 * cancelamento direto de quem é usuário comum. Por rodar como dono, a função
 * refaz cada recorte que as regras faziam (cargo, estabelecimento,
 * mensalidade). E a senha errada DEVOLVE a recusa em vez de levantar erro: o
 * erro desfaz a transação inteira, e com ela a falha que verificar_senha_admin
 * acabou de contar, e o limite de 5 tentativas por minuto deixaria de valer
 * para quem chama por aqui.
 *
 * Ajuste da revisão da rodada 205: o gatilho recusava só a passagem de
 * `cancelada` para verdadeiro, e o usuário comum ainda reescrevia o motivo, quem
 * cancelou e a hora de uma venda já cancelada, ou inseria uma venda já
 * cancelada. Agora qualquer diferença nos quatro campos de cancelamento é
 * recusada para usuário comum, e um gatilho no INSERT recusa a venda que já
 * nasce cancelada ou com a trilha do cancelamento preenchida.
 *
 * Comportamento real em scripts/cenarios-banco/94-cancelar-venda-com-autorizacao.sql.
 */

const RAIZ = process.cwd();
const NOME = "20270203_cancelar_venda_com_autorizacao";
const CAMINHO = join(RAIZ, "supabase", "migrations", `${NOME}.sql`);
const semComentario = (sql) => sql.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const SQL = existsSync(CAMINHO) ? semComentario(readFileSync(CAMINHO, "utf8").replace(/\r/g, "")) : "";

// O teto do motivo no banco é o mesmo da caixa de texto da janela.
const JANELA = readFileSync(join(RAIZ, "src", "components", "desktop", "sidebar", "ConfirmarCancelamentoVenda.jsx"), "utf8");
const TETO_DA_TELA = Number(JANELA.match(/maxLength=\{(\d+)\}/)?.[1]);

const ASSINATURA = "public.cancelar_venda_fechada(p_venda_id text, p_motivo text, p_senha text)";
const CAMPOS_DO_CANCELAMENTO = ["cancelada", "cancelada_em", "cancelada_por", "motivo_cancelamento"];

const corpoDe = (sql, cabecalho) => {
  const inicio = sql.indexOf(cabecalho);
  if (inicio < 0) return "";
  return sql.slice(inicio, sql.indexOf("$$;", inicio));
};

/** Proíbe as formas do defeito na função. Devolve a lista de problemas; vazia é correta. */
function problemasDaFuncao(sql) {
  const corpo = corpoDe(sql, `CREATE OR REPLACE FUNCTION ${ASSINATURA}`);
  if (!corpo) return ["sem a função"];
  const problemas = [];

  if (!/RETURNS json\s+LANGUAGE plpgsql\s+VOLATILE\s+SECURITY DEFINER\s+SET search_path = public, auth, extensions\s+AS \$\$/.test(corpo)) {
    problemas.push("não devolve json, não roda como dono ou não fixa o search_path");
  }

  const cargo = corpo.match(
    /IF COALESCE\(auth\.jwt\(\) -> 'app_metadata' ->> 'gastro_role', ''\) NOT IN \(([^)]*)\) THEN\s+RAISE EXCEPTION '[^']+'\s+USING ERRCODE = 'insufficient_privilege';/,
  );
  const cargos = cargo ? [...cargo[1].matchAll(/'(\w+)'/g)].map((m) => m[1]).sort() : [];
  if (cargos.join() !== "admin,caixa,gerente") problemas.push("não recusa quem não é caixa, gerente ou admin");

  if (!/v_tenant\s+uuid\s*:=\s*public\.tenant_atual_id\(\);/.test(corpo)) {
    problemas.push("o estabelecimento não vem do login");
  }
  if (!/IF public\.assinatura_ativa\(v_tenant\) IS NOT TRUE THEN\s+RAISE EXCEPTION/.test(corpo)) {
    problemas.push("passa por cima do bloqueio da mensalidade");
  }

  if (!/v_motivo\s+text\s*:=\s*btrim\(coalesce\(p_motivo, ''\)\);/.test(corpo)
      || !/IF v_motivo = '' THEN\s+RAISE EXCEPTION/.test(corpo)) {
    problemas.push("aceita motivo vazio");
  }
  const teto = Number(corpo.match(/IF char_length\(v_motivo\) > (\d+) THEN\s+RAISE EXCEPTION/)?.[1]);
  if (teto !== TETO_DA_TELA) problemas.push("o teto do motivo não é o da tela");

  const venda = corpo.match(/FROM public\.vendas v\s+WHERE ([^;]*);/)?.[1] ?? "";
  if (!/v\.id = p_venda_id/.test(venda) || !/v\.tenant_id = v_tenant/.test(venda)) {
    problemas.push("não confere que a venda é deste estabelecimento");
  }
  if (!/FOR UPDATE\s*$/.test(venda.trim())) problemas.push("não trava a venda enquanto cancela");
  if (!/IF NOT FOUND THEN\s+RAISE EXCEPTION '[^']+'\s+USING ERRCODE = 'no_data_found';/.test(corpo)) {
    problemas.push("não diz venda não encontrada");
  }
  if (!/IF v_cancelada IS TRUE THEN\s+RAISE EXCEPTION '[^']+'\s+USING ERRCODE = '\w+';/.test(corpo)) {
    problemas.push("cancela de novo a venda já cancelada");
  }

  // A senha: pela função que conta as tentativas, e a errada devolve a recusa.
  const senha = corpo.match(/IF public\.verificar_senha_admin\(p_senha\) IS NOT TRUE THEN([\s\S]*?)END IF;/);
  if (!senha) {
    problemas.push("não confere a senha pela verificar_senha_admin");
  } else {
    if (/RAISE/.test(senha[1])) problemas.push("a senha errada levanta erro e desfaz a tentativa contada");
    if (!/RETURN json_build_object\(/.test(senha[1]) || !senha[1].includes("'senha_incorreta'")) {
      problemas.push("a senha errada não devolve a recusa");
    }
  }

  const update = corpo.match(/UPDATE public\.vendas v\s+SET([\s\S]*?)WHERE([\s\S]*?);/);
  if (!update) return [...problemas, "sem o UPDATE da venda"];
  const [, campos, filtro] = update;
  for (const campo of ["cancelada = true", "motivo_cancelamento = v_motivo", "cancelada_por = v_quem", "cancelada_em = now()"]) {
    if (!campos.includes(campo)) problemas.push(`não grava ${campo.split(" ")[0]}`);
  }
  if (!/v\.id = p_venda_id/.test(filtro)) problemas.push("não se limita à venda pedida");
  if (!/v\.tenant_id = v_tenant/.test(filtro)) problemas.push("cancela venda de outro estabelecimento");

  const posUpdate = corpo.indexOf("UPDATE public.vendas");
  if (posUpdate < corpo.indexOf("NOT IN (")) problemas.push("altera antes de conferir o cargo");
  if (senha && posUpdate < corpo.indexOf("public.verificar_senha_admin(p_senha)")) {
    problemas.push("altera antes de conferir a senha");
  }

  if (!/u\.auth_id = auth\.uid\(\)/.test(corpo)) problemas.push("quem cancelou não vem do login");
  const lancamentos = corpo.indexOf("public.cancelar_lancamentos_da_venda(p_venda_id, v_motivo)");
  if (lancamentos < 0 || lancamentos < posUpdate) problemas.push("não cancela os lançamentos depois da venda");
  if (!/RETURN json_build_object\('cancelada', true, 'lancamentos_cancelados', v_lancamentos\);/.test(corpo)) {
    problemas.push("não devolve quantos lançamentos cancelou");
  }
  return problemas;
}

/**
 * Os campos comparados em `(NEW.a, NEW.b) IS DISTINCT FROM (OLD.a, OLD.b)`, em
 * ordem alfabética, ou null quando não há a comparação ou os dois lados não
 * comparam os mesmos campos na mesma ordem.
 */
function camposComparados(condicao) {
  const m = condicao.match(/\(([^()]*)\)\s+IS DISTINCT FROM\s+\(([^()]*)\)/);
  if (!m) return null;
  const lado = (texto, prefixo) => texto.split(",").map((c) => c.trim())
    .map((c) => (c.startsWith(`${prefixo}.`) ? c.slice(prefixo.length + 1) : null));
  const novos = lado(m[1], "NEW");
  const antigos = lado(m[2], "OLD");
  if (novos.includes(null) || novos.join() !== antigos.join()) return null;
  return [...novos].sort();
}

/** A condição do último IF antes do RETURN NEW, que recusa com 42501. */
const condicaoDaUltimaRecusa = (corpo) => (corpo.match(
  /IF ([^;]*?) THEN\s+RAISE EXCEPTION '[^']+'\s+USING ERRCODE = 'insufficient_privilege';\s+END IF;\s+RETURN NEW;\s*END;/,
)?.[1] ?? "").trim();

/**
 * O gatilho do UPDATE: tudo o que fazia, mais a recusa de qualquer mudança de
 * usuário comum nos campos de cancelamento (cancelar, e reescrever a trilha).
 */
function problemasDoGatilho(sql) {
  const corpo = corpoDe(sql, "CREATE OR REPLACE FUNCTION public.venda_so_cancelamento()");
  if (!corpo) return ["sem o gatilho"];
  const problemas = [];
  const cabecalho = corpo.slice(0, corpo.indexOf("AS $$"));
  if (/SECURITY DEFINER/.test(cabecalho)) problemas.push("o gatilho roda como dono, e current_user nunca seria o do app");
  if (!/SET search_path = public/.test(cabecalho)) problemas.push("o gatilho não fixa o search_path");

  // Segunda revisão: a passagem do servidor decidida só pelo token deixava um
  // token de service_role com o usuário do app (current_user authenticated)
  // sair antes da recusa por current_user e reescrever a trilha. Todo retorno
  // antecipado tem de exigir que current_user não seja o do app, ou vir depois
  // da recusa dos quatro campos.
  const retornos = [...corpo.matchAll(/IF ([^;]*?) THEN\s+RETURN NEW;\s+END IF;/g)]
    .map((m) => ({ condicao: m[1].trim(), posicao: m.index }));
  if (!retornos.some(({ condicao }) => /coalesce\(auth\.role\(\), ''\) NOT IN \('authenticated', 'anon'\)/.test(condicao))) {
    problemas.push("perdeu a passagem do servidor");
  }
  const recusaPorCurrentUser = corpo.search(/IF current_user IN \('authenticated', 'anon'\)\s+AND \(NEW\.cancelada,/);
  const exigeCurrentUserDeFora = (condicao) => !/\bOR\b/i.test(condicao)
    && /(^|\bAND\s+)current_user NOT IN \('authenticated', 'anon'\)/.test(condicao);
  if (retornos.some(({ condicao, posicao }) => (recusaPorCurrentUser < 0 || posicao < recusaPorCurrentUser) && !exigeCurrentUserDeFora(condicao))) {
    problemas.push("o token de servidor com o usuário do app sai antes da recusa por current_user");
  }
  if (!/\(to_jsonb\(NEW\) - ARRAY\['cancelada', 'motivo_cancelamento', 'cancelada_por', 'cancelada_em'\]\)\s+IS DISTINCT FROM \(to_jsonb\(OLD\) - ARRAY\['cancelada', 'motivo_cancelamento', 'cancelada_por', 'cancelada_em'\]\) THEN\s+RAISE EXCEPTION/.test(corpo)) {
    problemas.push("perdeu a trava dos outros campos da venda");
  }
  if (!/IF OLD\.cancelada IS TRUE AND NEW\.cancelada IS NOT TRUE THEN\s+RAISE EXCEPTION/.test(corpo)) {
    problemas.push("perdeu a trava de venda cancelada voltar a valer");
  }
  const condicao = condicaoDaUltimaRecusa(corpo);
  if (!/^current_user IN \('authenticated', 'anon'\)\s+AND\s/.test(condicao)) {
    problemas.push("não recusa o cancelamento direto de usuário comum");
  }
  if (camposComparados(condicao)?.join() !== CAMPOS_DO_CANCELAMENTO.join()) {
    problemas.push("deixa usuário comum reescrever a trilha do cancelamento direto na tabela");
  }
  if (/auth\.role\(\)/.test(condicao)) problemas.push("decide pelo token, que dentro da função continua authenticated");
  return problemas;
}

/** O gatilho do INSERT: usuário comum não insere venda já cancelada nem com a trilha do cancelamento. */
function problemasDoGatilhoDoInsert(sql) {
  const corpo = corpoDe(sql, "CREATE OR REPLACE FUNCTION public.venda_nasce_sem_cancelamento()");
  if (!corpo) return ["sem o gatilho do INSERT"];
  const problemas = [];
  const cabecalho = corpo.slice(0, corpo.indexOf("AS $$"));
  if (!/RETURNS trigger\s+LANGUAGE plpgsql/.test(cabecalho)) problemas.push("a função do INSERT não é de gatilho");
  if (/SECURITY DEFINER/.test(cabecalho)) problemas.push("o gatilho do INSERT roda como dono, e current_user nunca seria o do app");
  if (!/SET search_path = public/.test(cabecalho)) problemas.push("o gatilho do INSERT não fixa o search_path");

  const condicao = condicaoDaUltimaRecusa(corpo);
  const grupo = condicao.match(/^current_user IN \('authenticated', 'anon'\)\s+AND\s+\(([\s\S]*)\)$/)?.[1];
  if (grupo === undefined) problemas.push("não decide o usuário comum por current_user no INSERT");
  const testes = (grupo ?? "").split(/\s+OR\s+/).map((t) => t.trim()).sort();
  const esperados = ["NEW.cancelada IS TRUE", ...CAMPOS_DO_CANCELAMENTO.filter((c) => c !== "cancelada").map((c) => `NEW.${c} IS NOT NULL`)].sort();
  if (testes.join("|") !== esperados.join("|")) {
    problemas.push("deixa usuário comum inserir venda já cancelada ou com a trilha do cancelamento");
  }
  if (/auth\.role\(\)/.test(condicao)) problemas.push("o INSERT decide pelo token");
  return problemas;
}

describe(`cancelar venda com a senha conferida no banco (${NOME})`, () => {
  it("a migration existe", () => {
    expect(SQL).not.toBe("");
  });

  it("o teto do motivo da tela foi lido", () => {
    expect(TETO_DA_TELA).toBeGreaterThan(0);
  });

  it("a função confere cargo, estabelecimento, mensalidade, motivo, venda e senha antes de cancelar venda e lançamentos", () => {
    expect(problemasDaFuncao(SQL)).toEqual([]);
  });

  it("a senha errada diz a mesma frase que a janela mostra", () => {
    expect(SQL).toContain(`'${SENHA_RECUSADA_NO_CANCELAMENTO}'`);
  });

  // O app reconhece a mensalidade atrasada e a venda já cancelada pelo que o
  // banco levanta, para dar a frase própria de cada uma. Os dois lados não podem
  // divergir.
  it("a recusa da mensalidade e a da venda já cancelada são as que o app reconhece", () => {
    expect(SQL).toMatch(new RegExp(
      `IF public\\.assinatura_ativa\\(v_tenant\\) IS NOT TRUE THEN\\s+RAISE EXCEPTION '${RECUSA_DA_MENSALIDADE_NO_BANCO.replace(/\./g, "\\.")}'\\s+USING ERRCODE = 'insufficient_privilege';`,
    ));
    expect(SQL).toMatch(new RegExp(
      `IF v_cancelada IS TRUE THEN\\s+RAISE EXCEPTION '[^']+'\\s+USING ERRCODE = '${CODIGO_VENDA_JA_CANCELADA_NO_BANCO}';`,
    ));
  });

  it("o gatilho continua com as travas de antes e recusa qualquer mudança direta no cancelamento", () => {
    expect(problemasDoGatilho(SQL)).toEqual([]);
    expect(SQL).toMatch(/DROP TRIGGER IF EXISTS venda_so_cancelamento ON public\.vendas;\s+CREATE TRIGGER venda_so_cancelamento BEFORE UPDATE ON public\.vendas\s+FOR EACH ROW EXECUTE FUNCTION public\.venda_so_cancelamento\(\);/);
  });

  it("o gatilho do INSERT recusa a venda que já nasce cancelada ou com a trilha do cancelamento", () => {
    expect(problemasDoGatilhoDoInsert(SQL)).toEqual([]);
    expect(SQL).toMatch(/DROP TRIGGER IF EXISTS venda_nasce_sem_cancelamento ON public\.vendas;\s+CREATE TRIGGER venda_nasce_sem_cancelamento BEFORE INSERT ON public\.vendas\s+FOR EACH ROW EXECUTE FUNCTION public\.venda_nasce_sem_cancelamento\(\);/);
  });

  it("a conferência pega o gatilho que só recusa a passagem de cancelada, ou que esquece um campo (prova da regex)", () => {
    const comparacao = /\(NEW\.cancelada, NEW\.motivo_cancelamento, NEW\.cancelada_por, NEW\.cancelada_em\)\s+IS DISTINCT FROM \(OLD\.cancelada, OLD\.motivo_cancelamento, OLD\.cancelada_por, OLD\.cancelada_em\)/;
    const soAPassagem = SQL.replace(comparacao, "OLD.cancelada IS NOT TRUE AND NEW.cancelada IS TRUE");
    expect(soAPassagem).not.toBe(SQL);
    expect(problemasDoGatilho(soAPassagem)).toEqual(["deixa usuário comum reescrever a trilha do cancelamento direto na tabela"]);
    const semAHora = SQL.replace(comparacao, "(NEW.cancelada, NEW.motivo_cancelamento, NEW.cancelada_por)\n       IS DISTINCT FROM (OLD.cancelada, OLD.motivo_cancelamento, OLD.cancelada_por)");
    expect(semAHora).not.toBe(SQL);
    expect(problemasDoGatilho(semAHora)).toEqual(["deixa usuário comum reescrever a trilha do cancelamento direto na tabela"]);
  });

  it("a conferência pega o INSERT que esquece um campo, decide pelo token ou roda como dono (prova da regex)", () => {
    const semAHora = SQL.replace(/\s+OR NEW\.cancelada_em IS NOT NULL/, "");
    expect(semAHora).not.toBe(SQL);
    expect(problemasDoGatilhoDoInsert(semAHora)).toEqual(["deixa usuário comum inserir venda já cancelada ou com a trilha do cancelamento"]);
    const peloToken = SQL.replace(
      /(FUNCTION public\.venda_nasce_sem_cancelamento\(\)[\s\S]*?)IF current_user IN \('authenticated', 'anon'\)/,
      "$1IF auth.role() IN ('authenticated', 'anon')",
    );
    expect(peloToken).not.toBe(SQL);
    expect(problemasDoGatilhoDoInsert(peloToken)).toEqual([
      "não decide o usuário comum por current_user no INSERT",
      "deixa usuário comum inserir venda já cancelada ou com a trilha do cancelamento",
      "o INSERT decide pelo token",
    ]);
    const comoDono = SQL.replace(
      /(FUNCTION public\.venda_nasce_sem_cancelamento\(\)\s+RETURNS trigger\s+LANGUAGE plpgsql)/,
      "$1\nSECURITY DEFINER",
    );
    expect(comoDono).not.toBe(SQL);
    expect(problemasDoGatilhoDoInsert(comoDono)).toEqual(["o gatilho do INSERT roda como dono, e current_user nunca seria o do app"]);
  });

  it("a conferência pega a senha errada que levanta erro (prova da regex)", () => {
    const comErro = SQL.replace(
      /IF public\.verificar_senha_admin\(p_senha\) IS NOT TRUE THEN\s+RETURN json_build_object\(/,
      "IF public.verificar_senha_admin(p_senha) IS NOT TRUE THEN\n    RAISE EXCEPTION 'senha' USING ERRCODE = 'GMC02';\n    RETURN json_build_object(",
    );
    expect(comErro).not.toBe(SQL);
    expect(problemasDaFuncao(comErro)).toEqual(["a senha errada levanta erro e desfaz a tentativa contada"]);
  });

  it("a conferência pega o garçom na lista de cargos (prova da regex)", () => {
    const comGarcom = SQL.replace("NOT IN ('caixa', 'gerente', 'admin')", "NOT IN ('garcom', 'caixa', 'gerente', 'admin')");
    expect(comGarcom).not.toBe(SQL);
    expect(problemasDaFuncao(comGarcom)).toEqual(["não recusa quem não é caixa, gerente ou admin"]);
  });

  it("a conferência pega a venda sem o recorte do estabelecimento (prova da regex)", () => {
    const solto = SQL.replace(/\s+AND v\.tenant_id = v_tenant\s+FOR UPDATE;/, "\n   FOR UPDATE;").replace(/\s+AND v\.tenant_id = v_tenant;/, ";");
    expect(solto).not.toBe(SQL);
    expect(problemasDaFuncao(solto)).toEqual([
      "não confere que a venda é deste estabelecimento",
      "cancela venda de outro estabelecimento",
    ]);
  });

  it("a conferência pega o teto do motivo diferente do da tela (prova da regex)", () => {
    const outroTeto = SQL.replace(`char_length(v_motivo) > ${TETO_DA_TELA}`, "char_length(v_motivo) > 500");
    expect(outroTeto).not.toBe(SQL);
    expect(problemasDaFuncao(outroTeto)).toEqual(["o teto do motivo não é o da tela"]);
  });

  it("a conferência pega o gatilho que decide pelo token ou que roda como dono (prova da regex)", () => {
    const peloToken = SQL.replace("IF current_user IN ('authenticated', 'anon')", "IF auth.role() IN ('authenticated', 'anon')");
    expect(peloToken).not.toBe(SQL);
    expect(problemasDoGatilho(peloToken)).toEqual([
      "não recusa o cancelamento direto de usuário comum",
      "decide pelo token, que dentro da função continua authenticated",
    ]);
    const comoDono = SQL.replace(
      /(FUNCTION public\.venda_so_cancelamento\(\)\s+RETURNS trigger\s+LANGUAGE plpgsql)/,
      "$1\nSECURITY DEFINER",
    );
    expect(comoDono).not.toBe(SQL);
    expect(problemasDoGatilho(comoDono)).toEqual(["o gatilho roda como dono, e current_user nunca seria o do app"]);
  });

  it("a conferência pega o retorno antecipado do servidor decidido só pelo token (prova da regex)", () => {
    const soPeloToken = SQL.replace(
      /IF coalesce\(auth\.role\(\), ''\) NOT IN \('authenticated', 'anon'\)\s+AND current_user NOT IN \('authenticated', 'anon'\) THEN/,
      "IF coalesce(auth.role(), '') NOT IN ('authenticated', 'anon') THEN",
    );
    expect(soPeloToken).not.toBe(SQL);
    expect(problemasDoGatilho(soPeloToken)).toEqual(["o token de servidor com o usuário do app sai antes da recusa por current_user"]);
    const comOu = SQL.replace(
      /(IF coalesce\(auth\.role\(\), ''\) NOT IN \('authenticated', 'anon'\)\s+)AND( current_user NOT IN)/,
      "$1OR$2",
    );
    expect(comOu).not.toBe(SQL);
    expect(problemasDoGatilho(comOu)).toEqual(["o token de servidor com o usuário do app sai antes da recusa por current_user"]);
  });

  it("não abre tabela nenhuma: nenhuma regra nem permissão de tabela nova", () => {
    expect(SQL).not.toMatch(/CREATE POLICY/i);
    expect(SQL).not.toMatch(/GRANT\s+[\w, ]+\s+ON\s+(TABLE\s+)?public\.\w+/i);
  });

  it("só quem está logado chama a função", () => {
    expect(SQL).toContain("REVOKE ALL ON FUNCTION public.cancelar_venda_fechada(text, text, text) FROM PUBLIC, anon;");
    expect(SQL).toContain("GRANT EXECUTE ON FUNCTION public.cancelar_venda_fechada(text, text, text) TO authenticated;");
  });

  it("avisa o vigia do banco", () => {
    expect(SQL.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
  });
});
