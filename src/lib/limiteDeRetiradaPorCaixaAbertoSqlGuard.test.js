import { existsSync, readFileSync, readdirSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";

/**
 * Guard da 20270214 (TD047, rodada 211): o limite de retirada do caixa passa a
 * valer para a SOMA das retiradas sem senha do caixa aberto, e não para cada
 * retirada. Antes (20270210), a registrar_movimento_caixa só pedia a senha do
 * gerente ou admin quando a retirada sozinha passava do limite, e o caixa fazia
 * quantas retiradas abaixo do limite quisesse, sem senha, pela janela ou pela
 * API.
 *
 * A função nova é a da 20270210 linha a linha, com só estas mudanças:
 *   (a) as retiradas do estabelecimento passam uma de cada vez (trava da
 *       transação pelo estabelecimento), para duas ao mesmo tempo não passarem
 *       as duas sem senha;
 *   (b) a soma das retiradas sem quem autorizou da sessão do caixa aberto, ou
 *       das últimas 24 horas quando a config não tem sessão válida;
 *   (c) a senha é pedida quando a retirada, somada a elas, passa do limite;
 *   (d) a recusa senha_necessaria diz também quanto já saiu sem senha.
 *
 * Ajuste 1 da revisão:
 *   (e) a sessão da config só vale como data com fuso, a que o app grava
 *       (toISOString). "now" passava no ::timestamptz e virava o now() de cada
 *       transação: cada retirada numa sessão própria, e a soma sempre zero;
 *   (f) na recusa senha_necessaria, 'limite' é o que ainda cabe sem senha
 *       (nunca abaixo de um centavo), para a aba velha abrir o campo da senha,
 *       e o limite inteiro vai em 'limite_total';
 *   (g) a gerência ativa sem senha grava sempre o próprio nome em
 *       autorizado_por, abaixo ou acima do limite, e por isso nunca entra na
 *       soma (o pagamento de entregador não gasta o limite da caixa).
 *
 * Decisões do dono: só as retiradas sem senha entram na soma, e a soma vale
 * por caixa aberto. O reforço de troco não desconta.
 *
 * Comportamento real em scripts/cenarios-banco/105-limite-de-retirada-por-caixa-aberto.sql.
 */

const RAIZ = process.cwd();
const NOME = "20270214_limite_de_retirada_por_caixa_aberto";
const DIR = join(RAIZ, "supabase", "migrations");
const CAMINHO = join(DIR, `${NOME}.sql`);
const semComentario = (sql) => sql.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const lerMigration = (arquivo) => readFileSync(join(DIR, arquivo), "utf8").replace(/\r/g, "");
const CRU = existsSync(CAMINHO) ? readFileSync(CAMINHO, "utf8").replace(/\r/g, "") : "";
const SQL = semComentario(CRU);
const VIGENTE = semComentario(lerMigration("20270210_sangria_com_autorizacao.sql"));
const lerFonte = (...partes) => readFileSync(join(RAIZ, ...partes), "utf8").replace(/\r/g, "");

const CABECALHO = "CREATE OR REPLACE FUNCTION public.registrar_movimento_caixa(p_tipo text, p_valor numeric, p_motivo text, p_senha text DEFAULT NULL)";
const ASSINATURA = "public.registrar_movimento_caixa(text, numeric, text, text)";

const corpoDe = (sql, cabecalho) => {
  const inicio = sql.indexOf(cabecalho);
  if (inicio < 0) return "";
  const fim = sql.indexOf("$$;", inicio);
  return sql.slice(inicio, fim < 0 ? undefined : fim);
};
const normalizar = (sql) => sql.replace(/\s+/g, " ").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")").trim();
/** Troca `de` por `para` exatamente uma vez, ou devolve null. A troca é por função: `para` tem `$` da expressão da sessão. */
const trocarUmaVez = (texto, de, para) => (texto === null || texto.split(de).length !== 2 ? null : texto.replace(de, () => para));

// ── As mudanças, uma por uma, no corpo normalizado ───────────────────
const TRAVA = "PERFORM pg_advisory_xact_lock(hashtextextended('caixa_retirada:' || v_tenant::text, 0));";
const SOMA =
  "SELECT COALESCE(sum(m.valor), 0) INTO v_ja_retirado FROM public.caixa_movimentos m"
  + " WHERE m.tenant_id = v_tenant AND m.tipo = 'sangria' AND NULLIF(btrim(m.autorizado_por), '') IS NULL"
  + " AND ((v_sessao IS NOT NULL AND m.sessao_aberta_em = v_sessao)"
  + " OR (v_sessao IS NULL AND m.created_at >= now() - interval '24 hours'));";
const CONDICAO_ANTES = "IF p_tipo = 'sangria' AND (v_valor > v_limite OR";
const CONDICAO = "IF p_tipo = 'sangria' AND (v_gerencia OR v_ja_retirado + v_valor > v_limite OR";
// (e) Só a data ISO 8601 com fuso, a do toISOString do app; o resto é sessão nula.
const DATA_COM_FUSO = "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2}([.][0-9]+)?)?(Z|[+-][0-9]{2}:?[0-9]{2})$";
const SESSAO_ANTES = "IF jsonb_typeof(v_sessao_cfg) = 'string' THEN";
const SESSAO = `IF jsonb_typeof(v_sessao_cfg) = 'string' AND (v_sessao_cfg #>> '{}') ~ '${DATA_COM_FUSO}' THEN`;
// (d) e (f) A recusa: o que ainda cabe, o limite inteiro e o já retirado.
const RECUSA = "'limite', greatest(v_limite - v_ja_retirado, 0.01), 'limite_total', v_limite, 'ja_retirado', v_ja_retirado);";
const MUDANCAS = [
  // (e) A sessão só com data e fuso.
  [SESSAO_ANTES, SESSAO],
  // A soma, começando em zero (o suprimento não lê nada).
  ["v_autorizador text; v_linha public.caixa_movimentos%ROWTYPE;",
    "v_autorizador text; v_ja_retirado numeric := 0; v_linha public.caixa_movimentos%ROWTYPE;"],
  // (a) e (b) antes da decisão da senha, (c) a decisão pela soma e (g) a
  // gerência sem senha sempre com o próprio nome.
  [CONDICAO_ANTES, `IF p_tipo = 'sangria' THEN ${TRAVA} ${SOMA} END IF; ${CONDICAO}`],
  // (d) e (f) a recusa.
  ["'limite', v_limite);", RECUSA],
];

/** A função nova é a vigente (20270210) linha a linha, com só as mudanças acima. */
function problemasDaDiferenca(sql) {
  const corpo = corpoDe(sql, CABECALHO);
  if (!corpo) return ["sem a função com a mesma assinatura"];
  const esperado = MUDANCAS.reduce((texto, [de, para]) => trocarUmaVez(texto, de, para), normalizar(corpoDe(VIGENTE, CABECALHO)));
  if (esperado === null) return ["a função vigente mudou e a conferência linha a linha precisa ser revista"];
  return normalizar(corpo) === esperado ? [] : ["a função não é a da 20270210 com só a soma do caixa aberto"];
}

/** O que a soma tem de fazer, cada parte com o seu recado. */
function problemasDaSoma(sql) {
  const corpo = normalizar(corpoDe(sql, CABECALHO));
  if (!corpo) return ["sem a função"];
  const problemas = [];
  if (!corpo.includes("v_ja_retirado numeric := 0;")) problemas.push("a soma não começa em zero");

  // (a) A trava: uma retirada por vez no estabelecimento, esperando a outra.
  const posTrava = corpo.indexOf("pg_advisory_xact_lock(");
  if (!corpo.includes(TRAVA)) problemas.push("as retiradas do estabelecimento não passam uma de cada vez, esperando a anterior terminar");
  const posSoma = corpo.indexOf("INTO v_ja_retirado");
  if (posSoma < 0) return [...problemas, "sem a soma das retiradas sem senha"];
  if (posTrava < 0 || posTrava > posSoma) problemas.push("a soma é lida antes da trava, e duas retiradas ao mesmo tempo leem a mesma soma");
  if (!corpo.includes(`IF p_tipo = 'sangria' THEN ${TRAVA} ${SOMA} END IF;`)) problemas.push("a trava e a soma não são só da retirada");

  // (b) A soma: deste estabelecimento, só retirada, só sem quem autorizou, da
  // sessão do caixa aberto ou, sem sessão válida, das últimas 24 horas.
  const soma = corpo.slice(corpo.lastIndexOf("SELECT", posSoma), corpo.indexOf(";", posSoma) + 1);
  if (!soma.startsWith("SELECT COALESCE(sum(m.valor), 0) INTO v_ja_retirado FROM public.caixa_movimentos m WHERE")) {
    problemas.push("a soma não é a do valor gravado, ou vira vazia sem retirada nenhuma");
  }
  if (!soma.includes("m.tenant_id = v_tenant")) problemas.push("a soma pega retirada de outro estabelecimento");
  if (!soma.includes("AND m.tipo = 'sangria'")) problemas.push("o reforço de troco entra na soma");
  if (!soma.includes("AND NULLIF(btrim(m.autorizado_por), '') IS NULL")) problemas.push("a retirada autorizada pela senha gasta o limite");
  if (!soma.includes("(v_sessao IS NOT NULL AND m.sessao_aberta_em = v_sessao)")) problemas.push("a soma não é a do caixa aberto agora");
  if (!soma.includes("OR (v_sessao IS NULL AND m.created_at >= now() - interval '24 hours'))")) {
    problemas.push("sem sessão válida, a soma não é a das últimas 24 horas");
  }
  if (soma !== SOMA) problemas.push("a soma tem filtro a mais ou a menos");

  // (c) A decisão pela soma, com a senha por último.
  if (!corpo.includes(`${CONDICAO} NULLIF(btrim(coalesce(p_senha, '')), '') IS NOT NULL) THEN`)) {
    problemas.push("a senha não é pedida quando a soma com esta passa do limite");
  }
  const posSenha = corpo.indexOf("public.autorizador_pela_senha(p_senha)");
  if (posSenha < 0 || posSoma > posSenha) problemas.push("a soma é feita depois da senha");
  for (const antes of ["c.key = 'sessao_aberta_em'", "c.key = 'limite_sangria'"]) {
    if (corpo.indexOf(antes) > posSoma) problemas.push(`a soma é feita antes de ler ${antes}`);
  }

  // (d) e (f) A recusa diz o que ainda cabe, o limite inteiro e quanto já saiu.
  if (!corpo.includes(`'recusa', 'senha_necessaria', 'mensagem', 'Retirada acima do limite precisa da senha de um gerente ou admin.', ${RECUSA}`)) {
    problemas.push("a recusa não diz o que ainda cabe sem senha, o limite inteiro e quanto já saiu sem senha");
  }
  return problemas;
}

/** (e) A sessão da config só vale como data com fuso, antes do cast. */
function problemasDaSessao(sql) {
  const corpo = normalizar(corpoDe(sql, CABECALHO));
  if (!corpo) return ["sem a função"];
  const problemas = [];
  const posFiltro = corpo.indexOf(SESSAO);
  const posCast = corpo.indexOf("v_sessao := (v_sessao_cfg #>> '{}')::timestamptz;");
  if (posFiltro < 0) problemas.push("a sessão da config não é conferida como data com fuso antes de virar data");
  if (posCast < 0 || posFiltro > posCast) problemas.push("a sessão vira data antes de ser conferida");
  if (corpo.split("::timestamptz").length !== 2) problemas.push("a sessão vira data por outro caminho");
  return problemas;
}

/** (g) A gerência ativa sem senha grava sempre o próprio nome, e por isso fica fora da soma. */
function problemasDaGerencia(sql) {
  const corpo = normalizar(corpoDe(sql, CABECALHO));
  if (!corpo) return ["sem a função"];
  const problemas = [];
  if (!corpo.includes(`${CONDICAO} NULLIF(btrim(coalesce(p_senha, '')), '') IS NOT NULL) THEN IF NULLIF(btrim(coalesce(p_senha, '')), '') IS NULL THEN IF v_gerencia THEN v_autorizador := v_quem; ELSE RETURN`)) {
    problemas.push("a gerência sem senha abaixo do limite não grava o próprio nome, e gasta o limite da caixa");
  }
  return problemas;
}

/** A expressão da sessão como o banco a usa, para conferir o que ela aceita. */
const expressaoDaSessao = (sql) => {
  const m = normalizar(corpoDe(sql, CABECALHO)).match(/AND \(v_sessao_cfg #>> '\{\}'\) ~ '([^']+)' THEN/);
  return m ? new RegExp(m[1]) : null;
};

/** A última migration que define cada função. */
function definicoesVigentes() {
  const vigentes = new Map();
  for (const arquivo of readdirSync(DIR).filter((n) => n.endsWith(".sql")).sort()) {
    for (const m of semComentario(lerMigration(arquivo)).matchAll(/CREATE OR REPLACE FUNCTION public\.(\w+)\s*\(/g)) vigentes.set(m[1], arquivo);
  }
  return vigentes;
}

describe(`limite de retirada pela soma do caixa aberto (${NOME})`, () => {
  it("a migration existe", () => {
    expect(SQL).not.toBe("");
  });

  it("a função é a da 20270210 linha a linha, com só a sessão com fuso, a trava, a soma, a decisão pela soma, a gerência com o próprio nome e a recusa nova", () => {
    expect(problemasDaDiferenca(SQL)).toEqual([]);
  });

  it("a sessão da config só vale como data com fuso, conferida antes de virar data", () => {
    expect(problemasDaSessao(SQL)).toEqual([]);
  });

  it("a sessão aceita só a data que o app grava: \"now\", \"today\", \"infinity\" e a data sem fuso viram sessão nula", () => {
    const aceita = expressaoDaSessao(SQL);
    expect(aceita).not.toBeNull();
    // As duas sessões gravadas hoje em produção têm este formato (toISOString).
    for (const valida of [new Date("2026-12-19T12:34:58.962Z").toISOString(), "2026-12-19T08:00:00+00:00", "2026-12-18T10:30:00-03:00", "2026-12-19T08:00Z", "2026-12-19T08:00:00-0300"]) {
      expect(aceita.test(valida), valida).toBe(true);
    }
    for (const torta of ["now", "today", "tomorrow", "yesterday", "epoch", "infinity", "-infinity", "allballs",
      "2026-12-19T08:00:00", "2026-12-19 08:00:00+00", "2026-12-19", "ontem de manhã", " 2026-12-19T08:00:00Z", "2026-12-19T08:00:00Z now"]) {
      expect(aceita.test(torta), torta).toBe(false);
    }
  });

  it("a gerência ativa sem senha grava sempre o próprio nome, e por isso nunca entra na soma", () => {
    expect(problemasDaGerencia(SQL)).toEqual([]);
  });

  it("a soma é das retiradas sem senha deste estabelecimento e deste caixa aberto, uma retirada por vez", () => {
    expect(problemasDaSoma(SQL)).toEqual([]);
  });

  it("só esta função muda: nenhuma outra, nenhum gatilho, nenhuma regra nem permissão de tabela", () => {
    expect([...SQL.matchAll(/CREATE OR REPLACE FUNCTION public\.(\w+)/g)].map((m) => m[1])).toEqual(["registrar_movimento_caixa"]);
    expect(SQL).not.toMatch(/CREATE TRIGGER|DROP TRIGGER|DROP FUNCTION/i);
    expect(SQL).not.toMatch(/CREATE POLICY|ALTER TABLE|CREATE TABLE/i);
    expect(SQL).not.toMatch(/GRANT\s+[\w, ]+\s+ON\s+(TABLE\s+)?public\.\w+/i);
    // A 20270215 (TD046 e TD044, rodada 213) redefine a função a partir desta,
    // linha a linha, e a guarda dela confere a diferença.
    expect([`${NOME}.sql`, "20270215_abrir_fechar_caixa_e_gaveta_no_banco.sql"]).toContain(definicoesVigentes().get("registrar_movimento_caixa"));
  });

  it("as permissões são as de antes: só quem está logado chama", () => {
    expect(SQL).toContain(`REVOKE ALL ON FUNCTION ${ASSINATURA} FROM PUBLIC, anon;`);
    expect(SQL).toContain(`GRANT EXECUTE ON FUNCTION ${ASSINATURA} TO authenticated;`);
    expect([...SQL.matchAll(/^\s*(GRANT|REVOKE)\b/gm)]).toHaveLength(2);
  });

  it("os recados do banco não têm travessão nem emoji", () => {
    const recados = [...SQL.matchAll(/RAISE EXCEPTION '([^']*)'|'mensagem', '([^']*)'/g)].map((m) => m[1] ?? m[2]);
    expect(recados.length).toBeGreaterThan(8);
    for (const r of recados) {
      expect(r).not.toMatch(/—/);
      expect(r).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });

  it("o app compara como o banco: esta somada às que já saíram sem senha, maior que o limite", () => {
    const regras = lerFonte("src", "features", "caixa", "regras", "caixaMovimentos.js");
    expect(regras).toMatch(/const v = round2\(esta \+ valorPositivo\(jaRetirado\)\);\s+return v > limiteSangriaValido\(limite\);/);
  });

  it("o app lê o limite inteiro e o já retirado que o banco devolve na recusa, com os nomes que o banco usa", () => {
    const caixa = lerFonte("src", "context", "CaixaProvider.jsx");
    expect(caixa).toMatch(/data\.ja_retirado/);
    expect(caixa).toMatch(/data\.limite_total \?\? data\.limite/);
    expect(CRU).toContain("'ja_retirado', v_ja_retirado");
    expect(CRU).toContain("'limite_total', v_limite");
  });

  it("a janela recebe a soma do caixa aberto que o app tem", () => {
    const layout = lerFonte("src", "pages", "desktop", "DesktopLayout.jsx");
    expect(layout).toMatch(/totalRetiradoSemSenha\(/);
    expect(layout).toMatch(/retiradoSemSenha=\{/);
  });

  it("os cenários reaplicam a migration depois da 20270213", () => {
    const rodar = lerFonte("scripts", "cenarios-banco", "rodar.sh");
    const lista = rodar.slice(rodar.indexOf("for m in "), rodar.indexOf("; do", rodar.indexOf("for m in ")));
    expect(lista).toContain(NOME);
    expect(lista.indexOf(NOME)).toBeGreaterThan(lista.indexOf("20270213_desconto_com_autorizacao"));
    expect(existsSync(join(RAIZ, "scripts", "cenarios-banco", "105-limite-de-retirada-por-caixa-aberto.sql"))).toBe(true);
  });

  it("avisa o vigia do banco", () => {
    expect(SQL.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
  });

  it("a conferência da soma pega cada desvio (prova da regex)", () => {
    const mutantes = [
      // (a) a trava
      [`  ${TRAVA}\n`, "\n"],
      ["pg_advisory_xact_lock(", "pg_try_advisory_xact_lock("],
      ["'caixa_retirada:' || v_tenant::text", "'caixa_retirada:'"],
      // (b) a soma
      ["COALESCE(sum(m.valor), 0)", "sum(m.valor)"],
      ["WHERE m.tenant_id = v_tenant\n", "WHERE true\n"],
      ["       AND m.tipo = 'sangria'\n", "\n"],
      ["       AND NULLIF(btrim(m.autorizado_por), '') IS NULL\n", "\n"],
      ["m.sessao_aberta_em = v_sessao", "m.sessao_aberta_em <= v_sessao"],
      ["(v_sessao IS NULL AND m.created_at", "(m.created_at"],
      ["interval '24 hours'", "interval '1 hour'"],
      ["v_ja_retirado numeric := 0;", "v_ja_retirado numeric;"],
      // (c) a decisão
      ["v_gerencia OR v_ja_retirado + v_valor > v_limite OR", "v_gerencia OR v_valor > v_limite OR"],
      ["v_gerencia OR v_ja_retirado + v_valor > v_limite OR", "v_gerencia OR v_ja_retirado + v_valor >= v_limite OR"],
      // (d) e (f) a recusa
      ["'ja_retirado', v_ja_retirado\n", "\n"],
      ["'limite', greatest(v_limite - v_ja_retirado, 0.01)", "'limite', v_limite"],
      ["greatest(v_limite - v_ja_retirado, 0.01)", "greatest(v_limite - v_ja_retirado, 0)"],
      ["greatest(v_limite - v_ja_retirado, 0.01)", "v_limite - v_ja_retirado"],
      ["'limite_total', v_limite,", ""],
    ];
    for (const [de, para] of mutantes) {
      expect(SQL.split(de).length, `o mutante não achou: ${de}`).toBe(2);
      const mutado = SQL.replace(de, () => para);
      expect(problemasDaSoma(mutado), de).not.toEqual([]);
      expect(problemasDaDiferenca(mutado), de).not.toEqual([]);
    }
  });

  it("a conferência pega a soma lida antes da trava, e a soma feita depois da senha (prova da regex)", () => {
    const corpo = corpoDe(SQL, CABECALHO);
    const trava = corpo.match(/\n\s+PERFORM pg_advisory_xact_lock\([^;]*\);/)?.[0];
    const soma = corpo.match(/\n\s+SELECT COALESCE\(sum\(m\.valor\), 0\) INTO v_ja_retirado[\s\S]*?;/)?.[0];
    expect(trava && soma).toBeTruthy();
    const somaAntes = SQL.replace(`${trava}${soma}`, `${soma}${trava}`);
    expect(somaAntes).not.toBe(SQL);
    expect(problemasDaSoma(somaAntes)).toContain("a soma é lida antes da trava, e duas retiradas ao mesmo tempo leem a mesma soma");
    const depoisDaSenha = SQL.replace(soma, "").replace("  INSERT INTO public.caixa_movimentos", `${soma}\n  INSERT INTO public.caixa_movimentos`);
    expect(problemasDaSoma(depoisDaSenha)).toContain("a soma é feita depois da senha");
  });

  it("a conferência da sessão e da gerência pega cada desvio (prova da regex)", () => {
    const mutantes = [
      // (e) a sessão
      [["(v_sessao_cfg #>> '{}') ~ '", "(v_sessao_cfg #>> '{}') ~* '"], problemasDaSessao],
      [["(Z|[+-][0-9]{2}:?[0-9]{2})$'", "(Z|[+-][0-9]{2}:?[0-9]{2})?$'"], problemasDaSessao],
      [["T[0-9]{2}:[0-9]{2}", "[T ][0-9]{2}:[0-9]{2}"], problemasDaSessao],
      [["\n     AND (v_sessao_cfg #>> '{}') ~ '" + DATA_COM_FUSO + "' THEN", " THEN"], problemasDaSessao],
      // (g) a gerência
      [["(v_gerencia OR v_ja_retirado", "(v_ja_retirado"], problemasDaGerencia],
      [["v_autorizador := v_quem;", "v_autorizador := NULL;"], problemasDaGerencia],
    ];
    for (const [[de, para], conferencia] of mutantes) {
      expect(SQL.split(de).length, `o mutante não achou: ${de}`).toBe(2);
      const mutado = SQL.replace(de, () => para);
      expect(conferencia(mutado), de).not.toEqual([]);
      expect(problemasDaDiferenca(mutado), de).not.toEqual([]);
    }
    // A sessão que vira data antes da conferência (o cast sem o filtro na frente).
    const castAntes = SQL.replace("  SELECT c.value INTO v_limite_cfg", "  v_sessao := (v_sessao_cfg #>> '{}')::timestamptz;\n  SELECT c.value INTO v_limite_cfg");
    expect(problemasDaSessao(castAntes)).toContain("a sessão vira data por outro caminho");
  });

  it("a conferência linha a linha pega mudança fora da lista (prova da regex)", () => {
    const mutantes = [
      ["IF char_length(v_motivo) > 60 THEN", "IF char_length(v_motivo) > 200 THEN"],
      ["IF v_gerencia THEN", "IF true THEN"],
      ["v_autorizador, v_sessao)", "v_autorizador, NULL)"],
      ["USING ERRCODE = 'GMC04'", "USING ERRCODE = 'P0001'"],
      ["v_limite := 200;", "v_limite := 1000000;"],
    ];
    for (const [de, para] of mutantes) {
      expect(SQL.split(de).length, `o mutante não achou: ${de}`).toBe(2);
      expect(problemasDaDiferenca(SQL.replace(de, () => para)), de).not.toEqual([]);
    }
  });
});
