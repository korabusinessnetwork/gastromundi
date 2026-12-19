import { existsSync, readFileSync, readdirSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";
import { CAIXA_JA_ABERTO, CAIXA_JA_FECHADO, CODIGO_CAIXA_JA_ABERTO, CODIGO_CAIXA_JA_FECHADO } from "@/features/caixa/regras/caixaNoBanco";
import { CODIGO_GAVETA_NO_BANCO, CAIXA_FECHADO } from "@/features/caixa/regras/movimentoNoBanco";
import { validarMovimento } from "@/features/caixa/regras/caixaMovimentos";
import { TOLERANCIA_RELOGIO_MS } from "@/features/caixa/regras/sessao";
import { CARGOS_MOVIMENTO_CAIXA } from "@/components/desktop/sidebar/apoio";

/**
 * Guard da 20270215 (TD046 e TD044, rodada 213).
 *
 * TD046: abrir e fechar o caixa gravavam chaves da config direto pelo app
 * (fundo_atual, sessao_aberta_em com a hora do aparelho, caixa_aberto; no
 * fechamento, o INSERT em fechamentos e depois caixa_aberto false), pela regra
 * config_write_caixa_sessao. Pela API, a caixa reabria o caixa e zerava a soma
 * das retiradas sem senha (TD047) gravando uma data de abertura nova, e nada
 * travava fechamento e retirada no mesmo instante. Agora:
 *   - abrir_caixa(p_fundo) grava fundo, sessão (hora do servidor, a data com
 *     fuso que a 20270214 aceita) e caixa aberto numa transação só, e recusa o
 *     caixa já aberto (GMC05);
 *   - fechar_caixa(p_fechamento) grava o fechamento e fecha o caixa numa
 *     transação só, e recusa o caixa já fechado (GMC04);
 *   - as duas, e a registrar_movimento_caixa, passam uma de cada vez no
 *     estabelecimento (a mesma trava da 20270214), e a retirada e o reforço
 *     leem o caixa aberto depois da trava;
 *   - a regra config_write_caixa_sessao fica só com ponte_endereco, e o
 *     fechamento só nasce pela função (gatilho fechamento_so_pela_funcao).
 *
 * TD044: a registrar_movimento_caixa recusa a retirada maior que o dinheiro na
 * gaveta da sessão (GMC06), com a mesma conta do app (dinheiroNaGaveta):
 * fundo + vendas em dinheiro da sessão, sem as canceladas + reforços −
 * retiradas, desde a abertura do caixa. Ajuste da revisão de segurança (B-01):
 * de cada venda, no máximo o total dela, e só a venda com a hora até agora mais
 * 10 minutos (o relógio do aparelho adiantado); a venda de total 0 datada em
 * 2099 com um milhão em dinheiro contava em toda sessão dali em diante.
 *
 * Comportamento real em scripts/cenarios-banco/106-abrir-fechar-caixa-e-gaveta-no-banco.sql.
 */

const RAIZ = process.cwd();
const NOME = "20270215_abrir_fechar_caixa_e_gaveta_no_banco";
const DIR = join(RAIZ, "supabase", "migrations");
const CAMINHO = join(DIR, `${NOME}.sql`);
const semComentario = (sql) => sql.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const lerMigration = (arquivo) => readFileSync(join(DIR, arquivo), "utf8").replace(/\r/g, "");
const CRU = existsSync(CAMINHO) ? readFileSync(CAMINHO, "utf8").replace(/\r/g, "") : "";
const SQL = semComentario(CRU);
const VIGENTE = semComentario(lerMigration("20270214_limite_de_retirada_por_caixa_aberto.sql"));
const lerFonte = (...partes) => readFileSync(join(RAIZ, ...partes), "utf8").replace(/\r/g, "");

const corpoDe = (sql, cabecalho) => {
  const inicio = sql.indexOf(cabecalho);
  if (inicio < 0) return "";
  const fim = sql.indexOf("$$;", inicio);
  return sql.slice(inicio, fim < 0 ? undefined : fim);
};
const normalizar = (sql) => sql.replace(/\s+/g, " ").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")").trim();
/** Troca `de` por `para` exatamente uma vez, ou devolve null. */
const trocarUmaVez = (texto, de, para) => (texto === null || texto.split(de).length !== 2 ? null : texto.replace(de, () => para));
/** Troca `de` por `para` uma vez só no texto, para os mutantes. */
const mutar = (texto, de, para) => {
  expect(texto.split(de).length, `o mutante não achou: ${de}`).toBe(2);
  return texto.replace(de, () => para);
};

// ── Peças comuns ─────────────────────────────────────────────────────
const TRAVA = "PERFORM pg_advisory_xact_lock(hashtextextended('caixa_retirada:' || v_tenant::text, 0));";
const CARGO = "IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') NOT IN ('admin', 'gerente', 'caixa') THEN";
const CADASTRO = "WHERE u.auth_id = auth.uid() AND u.tenant_id = v_tenant AND u.active IS TRUE AND u.role IN ('admin', 'gerente', 'caixa')";
const MENSALIDADE = "IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.' USING ERRCODE = 'insufficient_privilege';";
const LER_ABERTO = "SELECT c.value INTO v_aberto FROM public.config c WHERE c.tenant_id = v_tenant AND c.key = 'caixa_aberto';";
const ABERTO = "v_aberto = 'true'::jsonb OR v_aberto = '\"true\"'::jsonb";
// Fechado é o contrário do aberto, como a registrar_movimento_caixa lê (sem a chave também é fechado).
const FECHADO = "v_aberto IS DISTINCT FROM 'true'::jsonb AND v_aberto IS DISTINCT FROM '\"true\"'::jsonb";
const AGORA_ISO = "to_char(date_trunc('milliseconds', now()) AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"')";
const GRAVAR_CONFIG = "ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value;";

// ── registrar_movimento_caixa: a da 20270214 com só estas mudanças ──────
const CAB_MOV = "CREATE OR REPLACE FUNCTION public.registrar_movimento_caixa(p_tipo text, p_valor numeric, p_motivo text, p_senha text DEFAULT NULL)";
const ASSINATURA_MOV = "public.registrar_movimento_caixa(text, numeric, text, text)";
// (a) a soma do TD047, que fica, sem a trava na frente (ela sobe).
const SOMA_COM_TRAVA = `IF p_tipo = 'sangria' THEN ${TRAVA} SELECT COALESCE(sum(m.valor), 0) INTO v_ja_retirado`;
const SOMA_SEM_TRAVA = "IF p_tipo = 'sangria' THEN SELECT COALESCE(sum(m.valor), 0) INTO v_ja_retirado";
// (b) TD044: o dinheiro na gaveta, a conta do app (dinheiroNaGaveta).
const FUNDO =
  "SELECT c.value INTO v_fundo_cfg FROM public.config c WHERE c.tenant_id = v_tenant AND c.key = 'fundo_atual';"
  + " IF jsonb_typeof(v_fundo_cfg) = 'number' THEN v_fundo := (v_fundo_cfg #>> '{}')::numeric;"
  + " ELSIF jsonb_typeof(v_fundo_cfg) = 'string' THEN"
  + " v_texto := regexp_replace(v_fundo_cfg #>> '{}', '^[[:space:]]+|[[:space:]]+$', '', 'g');"
  + " IF v_texto ~ '^[+-]?([0-9]+[.]?[0-9]*|[.][0-9]+)([eE][+-]?[0-9]+)?$' THEN"
  + " BEGIN v_fundo := v_texto::numeric; EXCEPTION WHEN OTHERS THEN v_fundo := 0; END; END IF; END IF;";
const INICIO =
  "v_inicio := v_sessao; IF v_inicio IS NULL THEN"
  + " v_fuso := public.fuso_valido((SELECT d.fuso FROM public.config_delivery d WHERE d.tenant_id = v_tenant));"
  + " v_inicio := date_trunc('day', now() AT TIME ZONE v_fuso) AT TIME ZONE v_fuso; END IF;";
// Ajuste da revisão de segurança (B-01): por venda, no máximo o total dela, e
// só a venda com a hora até agora mais a tolerância do relógio do aparelho, a
// mesma do app (TOLERANCIA_RELOGIO_MS, dinheiroDasVendasDaSessao).
const TOLERANCIA = `interval '${TOLERANCIA_RELOGIO_MS / 60000} minutes'`;
const VENDAS =
  "(SELECT COALESCE(sum(d.dinheiro), 0) FROM (SELECT least(sum(p.valor), v.total) AS dinheiro"
  + " FROM public.venda_pagamentos p JOIN public.vendas v ON v.id = p.venda_id"
  + " WHERE v.tenant_id = v_tenant AND p.tenant_id = v_tenant AND p.metodo = 'dinheiro'"
  + ` AND v.cancelada IS NOT TRUE AND v.at >= v_inicio AND v.at <= now() + ${TOLERANCIA}`
  + " GROUP BY v.id, v.total) d)";
const MOVIMENTOS =
  "(SELECT COALESCE(sum(CASE WHEN m.tipo = 'suprimento' THEN m.valor ELSE -m.valor END), 0) FROM public.caixa_movimentos m"
  + " WHERE m.tenant_id = v_tenant AND m.tipo IN ('sangria', 'suprimento') AND m.created_at >= v_inicio)";
const GAVETA_SEM_DINHEIRO = "Não há dinheiro na gaveta para retirar.";
const GAVETA_TEM = "A gaveta tem R$ %, não dá para retirar mais que isso.";
const RECUSA_GAVETA =
  "IF v_valor > v_gaveta THEN IF v_gaveta <= 0 THEN"
  + ` RAISE EXCEPTION '${GAVETA_SEM_DINHEIRO}' USING ERRCODE = 'GMC06'; END IF;`
  + ` RAISE EXCEPTION '${GAVETA_TEM}', translate(to_char(v_gaveta, 'FM999,999,999,999,999,990.00'), ',.', '.,') USING ERRCODE = 'GMC06'; END IF;`;
const GAVETA = `${FUNDO} ${INICIO} v_gaveta := round(v_fundo, 2) + ${VENDAS} + ${MOVIMENTOS}; ${RECUSA_GAVETA}`;
const MUDANCAS_MOV = [
  // As variáveis da gaveta.
  ["v_ja_retirado numeric := 0; v_linha public.caixa_movimentos%ROWTYPE;",
    "v_ja_retirado numeric := 0; v_fundo_cfg jsonb; v_fundo numeric := 0; v_fuso text; v_inicio timestamptz; v_gaveta numeric; v_linha public.caixa_movimentos%ROWTYPE;"],
  // A trava sobe para antes de ler o caixa aberto, para a retirada e o reforço.
  [SOMA_COM_TRAVA, SOMA_SEM_TRAVA],
  ["SELECT c.value INTO v_aberto", `${TRAVA} SELECT c.value INTO v_aberto`],
  // A gaveta, depois da soma do TD047 e antes da senha.
  ["interval '24 hours')); END IF;", `interval '24 hours')); ${GAVETA} END IF;`],
];

/** A função nova é a vigente (20270214) linha a linha, com só as mudanças acima. */
function problemasDaDiferenca(sql) {
  const corpo = corpoDe(sql, CAB_MOV);
  if (!corpo) return ["sem a registrar_movimento_caixa com a mesma assinatura"];
  const esperado = MUDANCAS_MOV.reduce((texto, [de, para]) => trocarUmaVez(texto, de, para), normalizar(corpoDe(VIGENTE, CAB_MOV)));
  if (esperado === null) return ["a função vigente mudou e a conferência linha a linha precisa ser revista"];
  return normalizar(corpo) === esperado ? [] : ["a registrar_movimento_caixa não é a da 20270214 com só a trava no lugar novo e a gaveta"];
}

/** A trava antes do caixa aberto, para a retirada e o reforço; uma só. */
function problemasDaTrava(sql) {
  const corpo = normalizar(corpoDe(sql, CAB_MOV));
  if (!corpo) return ["sem a função"];
  const problemas = [];
  if (corpo.split("pg_advisory_xact_lock(").length !== 2) problemas.push("a trava não é uma só");
  if (!corpo.includes(`${TRAVA} ${LER_ABERTO}`)) problemas.push("o caixa aberto é lido sem a trava, e o fechamento no mesmo instante não espera a retirada");
  if (corpo.includes(SOMA_COM_TRAVA)) problemas.push("a trava continua só na retirada");
  const posTrava = corpo.indexOf(TRAVA);
  for (const antes of ["IF char_length(v_motivo) > 60 THEN", "IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN"]) {
    if (corpo.indexOf(antes) < 0 || corpo.indexOf(antes) > posTrava) problemas.push(`a trava vem antes de ${antes}`);
  }
  return problemas;
}

/** TD044: a gaveta com a conta do app, recusada antes da senha. */
function problemasDaGaveta(sql) {
  const corpo = normalizar(corpoDe(sql, CAB_MOV));
  if (!corpo) return ["sem a função"];
  const problemas = [];
  if (!corpo.includes(FUNDO)) problemas.push("o fundo não é o da config deste estabelecimento, lido como o app lê");
  if (!corpo.includes(INICIO)) problemas.push("a sessão não começa na abertura do caixa, ou sem ela no começo do dia do estabelecimento");
  if (!corpo.includes(VENDAS)) problemas.push("as vendas em dinheiro não são as da sessão, sem as canceladas, deste estabelecimento");
  if (!corpo.includes(MOVIMENTOS)) problemas.push("os reforços e as retiradas não são os da sessão deste estabelecimento");
  if (!corpo.includes(`v_gaveta := round(v_fundo, 2) + ${VENDAS} + ${MOVIMENTOS};`)) problemas.push("a gaveta não soma fundo, vendas em dinheiro e movimentos");
  if (!corpo.includes(RECUSA_GAVETA)) problemas.push("a retirada maior que a gaveta não é recusada com o código e a frase do app");
  if (!corpo.includes(`interval '24 hours')); ${GAVETA} END IF;`)) problemas.push("a gaveta não é só da retirada, depois da soma");
  const posGaveta = corpo.indexOf("IF v_valor > v_gaveta");
  const posTrava = corpo.indexOf(TRAVA);
  const posSenha = corpo.indexOf("public.autorizador_pela_senha(p_senha)");
  if (posGaveta < 0 || posTrava < 0 || posTrava > posGaveta) problemas.push("a gaveta é lida antes da trava, e duas retiradas ao mesmo tempo leem a mesma gaveta");
  if (posSenha < 0 || posGaveta > posSenha) problemas.push("a gaveta é conferida depois da senha, e a recusa gasta tentativa");
  return problemas;
}

// ── abrir_caixa ───────────────────────────────────────────────────────
const CAB_ABRIR = "CREATE OR REPLACE FUNCTION public.abrir_caixa(p_fundo numeric)";
const ASSINATURA_ABRIR = "public.abrir_caixa(numeric)";
const GRAVAR_ABERTURA =
  "INSERT INTO public.config (tenant_id, key, value) VALUES (v_tenant, 'fundo_atual', to_jsonb(v_fundo)),"
  + " (v_tenant, 'sessao_aberta_em', to_jsonb(v_sessao)), (v_tenant, 'caixa_aberto', 'true'::jsonb) "
  + GRAVAR_CONFIG;

function problemasDoAbrir(sql) {
  const corpo = normalizar(corpoDe(sql, CAB_ABRIR));
  if (!corpo) return ["sem a abrir_caixa"];
  const problemas = [];
  if (!corpo.includes("RETURNS json LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, auth, extensions AS $$")) {
    problemas.push("a abrir_caixa não roda como dono com o caminho de busca fixo");
  }
  if (!corpo.includes(`${CARGO} RAISE EXCEPTION 'Seu usuário não pode abrir nem fechar o caixa.' USING ERRCODE = 'insufficient_privilege';`)) {
    problemas.push("o cargo não é conferido pelo token");
  }
  if (!corpo.includes(CADASTRO)) problemas.push("o cadastro ativo do login neste estabelecimento não é conferido");
  if (!corpo.includes(MENSALIDADE)) problemas.push("a mensalidade não é conferida com IS NOT TRUE");
  if (!corpo.includes("IF p_fundo IS NULL OR p_fundo = 'NaN'::numeric OR p_fundo IN ('Infinity'::numeric, '-Infinity'::numeric) THEN")) {
    problemas.push("fundo vazio, NaN ou infinito passa");
  }
  if (!corpo.includes("v_fundo := round(p_fundo, 2);")) problemas.push("o fundo não vai a centavos");
  if (!corpo.includes("IF v_fundo < 0 THEN")) problemas.push("fundo negativo passa");
  if (!corpo.includes("IF v_fundo > 9999999999.99 THEN")) problemas.push("fundo acima do que o caixa registra passa");
  if (!corpo.includes(`${TRAVA} ${LER_ABERTO} IF ${ABERTO} THEN RAISE EXCEPTION '${CAIXA_JA_ABERTO}' USING ERRCODE = 'GMC05'; END IF;`)) {
    problemas.push("o caixa já aberto não é recusado depois da trava");
  }
  if (!corpo.includes(`v_sessao := ${AGORA_ISO};`)) problemas.push("a sessão não é a hora do servidor na data com fuso que o app grava");
  if (!corpo.includes(GRAVAR_ABERTURA)) problemas.push("fundo, sessão e caixa aberto não são gravados juntos");
  const posTrava = corpo.indexOf(TRAVA);
  const posGrava = corpo.indexOf("INSERT INTO public.config");
  for (const antes of ["IF v_fundo > 9999999999.99 THEN", MENSALIDADE]) {
    if (corpo.indexOf(antes) < 0 || corpo.indexOf(antes) > posTrava) problemas.push(`a trava vem antes de ${antes}`);
  }
  if (posTrava < 0 || posGrava < posTrava) problemas.push("grava antes da trava");
  if (!corpo.includes("RETURN json_build_object('aberto', true, 'fundo', v_fundo, 'sessao_aberta_em', v_sessao);")) {
    problemas.push("não devolve o que gravou");
  }
  return problemas;
}

// ── fechar_caixa ──────────────────────────────────────────────────────
const CAB_FECHAR = "CREATE OR REPLACE FUNCTION public.fechar_caixa(p_fechamento jsonb)";
const ASSINATURA_FECHAR = "public.fechar_caixa(jsonb)";
const GRAVAR_FECHAMENTO =
  `v_data := p_fechamento || jsonb_build_object('user', v_quem, 'role', v_papel, 'at', ${AGORA_ISO});`
  + " INSERT INTO public.fechamentos (tenant_id, data) VALUES (v_tenant, v_data) RETURNING id, created_at, data INTO v_id, v_criado, v_data;"
  + ` INSERT INTO public.config (tenant_id, key, value) VALUES (v_tenant, 'caixa_aberto', 'false'::jsonb) ${GRAVAR_CONFIG}`;

function problemasDoFechar(sql) {
  const corpo = normalizar(corpoDe(sql, CAB_FECHAR));
  if (!corpo) return ["sem a fechar_caixa"];
  const problemas = [];
  if (!corpo.includes("RETURNS json LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, auth, extensions AS $$")) {
    problemas.push("a fechar_caixa não roda como dono com o caminho de busca fixo");
  }
  if (!corpo.includes(`${CARGO} RAISE EXCEPTION 'Seu usuário não pode abrir nem fechar o caixa.' USING ERRCODE = 'insufficient_privilege';`)) {
    problemas.push("o cargo não é conferido pelo token");
  }
  if (!corpo.includes(CADASTRO)) problemas.push("o cadastro ativo do login neste estabelecimento não é conferido");
  if (!corpo.includes("SELECT COALESCE(NULLIF(btrim(u.name), ''), u.username), u.role INTO v_quem, v_papel")) {
    problemas.push("quem fechou não vem do cadastro do login");
  }
  if (!corpo.includes(MENSALIDADE)) problemas.push("a mensalidade não é conferida com IS NOT TRUE");
  if (!corpo.includes("IF p_fechamento IS NULL OR jsonb_typeof(p_fechamento) <> 'object' THEN")) problemas.push("o fechamento que não é um objeto passa");
  if (!corpo.includes("IF octet_length(p_fechamento::text) > 16384 THEN")) problemas.push("o fechamento sem teto de tamanho passa");
  if (!corpo.includes(`${TRAVA} ${LER_ABERTO} IF ${FECHADO} THEN RAISE EXCEPTION '${CAIXA_JA_FECHADO}' USING ERRCODE = 'GMC04'; END IF;`)) {
    problemas.push("o caixa já fechado não é recusado depois da trava");
  }
  if (!corpo.includes(GRAVAR_FECHAMENTO)) problemas.push("o fechamento e o caixa fechado não são gravados juntos, com quem fechou e a hora do servidor");
  const posTrava = corpo.indexOf(TRAVA);
  const posGrava = corpo.indexOf("INSERT INTO public.fechamentos");
  for (const antes of ["IF octet_length(p_fechamento::text) > 16384 THEN", MENSALIDADE]) {
    if (corpo.indexOf(antes) < 0 || corpo.indexOf(antes) > posTrava) problemas.push(`a trava vem antes de ${antes}`);
  }
  if (posTrava < 0 || posGrava < posTrava) problemas.push("grava antes da trava");
  if (!corpo.includes("RETURN json_build_object('fechado', true, 'fechamento', json_build_object('id', v_id, 'created_at', v_criado, 'data', v_data));")) {
    problemas.push("não devolve o fechamento gravado");
  }
  return problemas;
}

// ── A regra da caixa e o gatilho do fechamento ────────────────────────
const REGRA_CAIXA =
  "CREATE POLICY \"config_write_caixa_sessao\" ON public.config FOR ALL"
  + " USING ((auth.jwt() -> 'app_metadata' ->> 'gastro_role') = 'caixa' AND key IN ('ponte_endereco'))"
  + " WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'gastro_role') = 'caixa' AND key IN ('ponte_endereco'));";

function problemasDaRegra(sql) {
  const n = normalizar(sql);
  const problemas = [];
  if (!n.includes(`DROP POLICY IF EXISTS "config_write_caixa_sessao" ON public.config; ${REGRA_CAIXA}`)) {
    problemas.push("a caixa ainda grava fundo, sessão ou caixa aberto direto na config");
  }
  return problemas;
}

const GATILHO_FUNCAO =
  "CREATE OR REPLACE FUNCTION public.fechamento_so_pela_funcao() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$"
  + " BEGIN IF current_user IN ('authenticated', 'anon') THEN"
  + " RAISE EXCEPTION 'Este aparelho está com uma versão antiga do sistema. Recarregue a página e tente de novo.' USING ERRCODE = 'insufficient_privilege';"
  + " END IF; RETURN NEW; END;";
const GATILHO =
  "DROP TRIGGER IF EXISTS fechamento_so_pela_funcao ON public.fechamentos;"
  + " CREATE TRIGGER fechamento_so_pela_funcao BEFORE INSERT ON public.fechamentos FOR EACH ROW EXECUTE FUNCTION public.fechamento_so_pela_funcao();";

function problemasDoGatilho(sql) {
  const n = normalizar(sql);
  const problemas = [];
  if (!n.includes(GATILHO_FUNCAO)) problemas.push("o INSERT direto em fechamentos não é recusado ao usuário comum");
  if (!n.includes(GATILHO)) problemas.push("o gatilho não está ligado antes do INSERT em fechamentos");
  if (/fechamento_so_pela_funcao\(\)[^$]*SECURITY DEFINER/.test(n)) problemas.push("a função do gatilho roda como dono, e ninguém é recusado");
  return problemas;
}

/** A última migration que define cada função. */
function definicoesVigentes() {
  const vigentes = new Map();
  for (const arquivo of readdirSync(DIR).filter((n) => n.endsWith(".sql")).sort()) {
    for (const m of semComentario(lerMigration(arquivo)).matchAll(/CREATE OR REPLACE FUNCTION public\.(\w+)\s*\(/g)) vigentes.set(m[1], arquivo);
  }
  return vigentes;
}

describe(`abrir e fechar o caixa pelo banco e a gaveta conferida na retirada (${NOME})`, () => {
  it("a migration existe", () => {
    expect(SQL).not.toBe("");
  });

  it("a registrar_movimento_caixa é a da 20270214 linha a linha, com só a trava antes do caixa aberto e a gaveta", () => {
    expect(problemasDaDiferenca(SQL)).toEqual([]);
  });

  it("retirar, reforçar, abrir e fechar passam uma de cada vez no estabelecimento, e o caixa aberto é lido depois da trava", () => {
    expect(problemasDaTrava(SQL)).toEqual([]);
  });

  it("TD044: a retirada maior que o dinheiro na gaveta da sessão é recusada, com a conta do app, antes da senha", () => {
    expect(problemasDaGaveta(SQL)).toEqual([]);
  });

  it("TD046: abrir_caixa grava fundo, sessão do servidor e caixa aberto juntos, e recusa o caixa já aberto", () => {
    expect(problemasDoAbrir(SQL)).toEqual([]);
  });

  it("TD046: fechar_caixa grava o fechamento e fecha o caixa juntos, e recusa o caixa já fechado", () => {
    expect(problemasDoFechar(SQL)).toEqual([]);
  });

  it("TD046: a caixa grava na config só o endereço da Ponte", () => {
    expect(problemasDaRegra(SQL)).toEqual([]);
  });

  it("TD046: o fechamento só nasce pela função", () => {
    expect(problemasDoGatilho(SQL)).toEqual([]);
  });

  it("só estas funções, esta regra e este gatilho: nenhuma tabela, coluna, índice ou permissão de tabela nova", () => {
    expect([...SQL.matchAll(/CREATE OR REPLACE FUNCTION public\.(\w+)/g)].map((m) => m[1]).sort())
      .toEqual(["abrir_caixa", "fechamento_so_pela_funcao", "fechar_caixa", "registrar_movimento_caixa"]);
    expect([...SQL.matchAll(/CREATE POLICY "(\w+)"/g)].map((m) => m[1])).toEqual(["config_write_caixa_sessao"]);
    expect([...SQL.matchAll(/CREATE TRIGGER (\w+)/g)].map((m) => m[1])).toEqual(["fechamento_so_pela_funcao"]);
    expect(SQL).not.toMatch(/DROP FUNCTION|ALTER TABLE|CREATE TABLE|CREATE INDEX/i);
    expect(SQL).not.toMatch(/GRANT\s+[\w, ]+\s+ON\s+(TABLE\s+)?public\.\w+/i);
    const vigentes = definicoesVigentes();
    for (const nome of ["abrir_caixa", "fechar_caixa", "registrar_movimento_caixa", "fechamento_so_pela_funcao"]) {
      expect(vigentes.get(nome), nome).toBe(`${NOME}.sql`);
    }
  });

  it("as permissões: só quem está logado chama as três funções", () => {
    for (const assinatura of [ASSINATURA_MOV, ASSINATURA_ABRIR, ASSINATURA_FECHAR]) {
      expect(SQL).toContain(`REVOKE ALL ON FUNCTION ${assinatura} FROM PUBLIC, anon;`);
      expect(SQL).toContain(`GRANT EXECUTE ON FUNCTION ${assinatura} TO authenticated;`);
    }
    expect([...SQL.matchAll(/^\s*(GRANT|REVOKE)\b/gm)]).toHaveLength(6);
  });

  it("os recados do banco não têm travessão nem emoji", () => {
    const recados = [...SQL.matchAll(/RAISE EXCEPTION '([^']*)'|'mensagem', '([^']*)'/g)].map((m) => m[1] ?? m[2]);
    expect(recados.length).toBeGreaterThan(20);
    for (const r of recados) {
      expect(r).not.toMatch(/—/);
      expect(r).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });

  it("a barra lateral oferece Abrir e Fechar Caixa aos mesmos cargos que as duas funções aceitam (ajuste A-02)", () => {
    const cargosDe = (corpo) => (normalizar(corpo).match(/->> 'gastro_role', ''\) NOT IN \(([^)]*)\)/)?.[1] ?? "")
      .split(",").map((c) => c.trim().replace(/'/g, "")).filter(Boolean).sort();
    for (const cabecalho of [CAB_ABRIR, CAB_FECHAR]) {
      expect(cargosDe(corpoDe(SQL, cabecalho)), cabecalho).toEqual([...CARGOS_MOVIMENTO_CAIXA].sort());
    }
    const barra = lerFonte("src", "components", "desktop", "Sidebar.jsx");
    expect(barra).toMatch(/\{podeMovimentarCaixa && \(\s*<div className="sidebar__caixa">/);
  });

  it("as frases e os códigos do app são os do banco", () => {
    expect(CODIGO_CAIXA_JA_ABERTO).toBe("GMC05");
    expect(CODIGO_CAIXA_JA_FECHADO).toBe("GMC04");
    expect(CODIGO_GAVETA_NO_BANCO).toBe("GMC06");
    expect(normalizar(corpoDe(SQL, CAB_ABRIR))).toContain(`RAISE EXCEPTION '${CAIXA_JA_ABERTO}' USING ERRCODE = 'GMC05';`);
    expect(normalizar(corpoDe(SQL, CAB_FECHAR))).toContain(`RAISE EXCEPTION '${CAIXA_JA_FECHADO}' USING ERRCODE = 'GMC04';`);
    expect(normalizar(corpoDe(SQL, CAB_MOV))).toContain(`'${CAIXA_FECHADO}'`);
    // A frase da gaveta é a da janela (validarMovimento), com o valor no lugar do %.
    expect(validarMovimento({ tipo: "sangria", valor: 81, motivo: "cofre", disponivel: 80 }).erro)
      .toBe(GAVETA_TEM.replace("%", "80,00"));
    expect(validarMovimento({ tipo: "sangria", valor: 1, motivo: "cofre", disponivel: 0 }).erro).toBe(GAVETA_SEM_DINHEIRO);
  });

  it("o app abre e fecha pelas funções, com os nomes de parâmetro do banco, e não grava mais as chaves do caixa pela tela", () => {
    const dados = lerFonte("src", "features", "caixa", "dados", "caixa.js");
    expect(dados).toMatch(/supabase\.rpc\("abrir_caixa", \{ p_fundo: fundo \}\)/);
    expect(dados).toMatch(/supabase\.rpc\("fechar_caixa", \{ p_fechamento: fechamento \}\)/);
    const caixa = lerFonte("src", "context", "CaixaProvider.jsx");
    expect(caixa.match(/funcaoAindaNaoExiste\(error\)/g)?.length).toBeGreaterThanOrEqual(3);
    const layout = lerFonte("src", "pages", "desktop", "DesktopLayout.jsx");
    for (const direto of ["setFundoAtual", "setSessaoAbertaEm", "setCaixaAberto", "addFechamento"]) {
      expect(layout, direto).not.toContain(direto);
    }
    expect(layout).toMatch(/abrirCaixa\(/);
    expect(layout).toMatch(/fecharCaixa\(/);
  });

  it("os cenários reaplicam a migration depois da 20270214", () => {
    const rodar = lerFonte("scripts", "cenarios-banco", "rodar.sh");
    const lista = rodar.slice(rodar.indexOf("for m in "), rodar.indexOf("; do", rodar.indexOf("for m in ")));
    expect(lista).toContain(NOME);
    expect(lista.indexOf(NOME)).toBeGreaterThan(lista.indexOf("20270214_limite_de_retirada_por_caixa_aberto"));
    expect(existsSync(join(RAIZ, "scripts", "cenarios-banco", "106-abrir-fechar-caixa-e-gaveta-no-banco.sql"))).toBe(true);
  });

  it("avisa o vigia do banco", () => {
    expect(SQL.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
  });

  it("a conferência da gaveta pega cada desvio (prova da regex)", () => {
    const mutantes = [
      // o fundo
      ["AND c.key = 'fundo_atual'", "AND c.key = 'fundo_inicial'"],
      ["v_fundo := v_texto::numeric;", "v_fundo := 0;"],
      ["round(v_fundo, 2)\n", "round(v_fundo, 2) * 0\n"],
      // o começo da sessão
      ["v_inicio := v_sessao;", "v_inicio := NULL;"],
      ["date_trunc('day', now() AT TIME ZONE v_fuso)", "date_trunc('day', now())"],
      // as vendas
      ["AND p.metodo = 'dinheiro'", "AND p.metodo IN ('dinheiro', 'pix')"],
      ["AND v.cancelada IS NOT TRUE", "AND true"],
      ["AND v.at >= v_inicio", "AND v.at >= v_inicio - interval '1 day'"],
      // ajuste da revisão de segurança (B-01): a venda datada no futuro e o
      // pagamento maior que o total
      ["AND v.at <= now() + interval '10 minutes'", "AND true"],
      ["interval '10 minutes'", "interval '10 years'"],
      ["least(sum(p.valor), v.total)", "sum(p.valor)"],
      ["GROUP BY v.id, v.total", "GROUP BY v.id, v.total, p.id"],
      ["WHERE v.tenant_id = v_tenant", "WHERE true"],
      ["AND p.tenant_id = v_tenant", "AND true"],
      // os movimentos
      ["THEN m.valor ELSE -m.valor END", "THEN m.valor ELSE m.valor END"],
      ["AND m.created_at >= v_inicio", "AND true"],
      ["WHERE m.tenant_id = v_tenant\n            AND m.tipo IN", "WHERE true\n            AND m.tipo IN"],
      // a recusa
      ["IF v_valor > v_gaveta THEN", "IF v_valor > v_gaveta + 100 THEN"],
      ["IF v_gaveta <= 0 THEN", "IF v_gaveta < 0 THEN"],
      ["USING ERRCODE = 'GMC06';\n      END IF;", "USING ERRCODE = 'P0001';\n      END IF;"],
    ];
    for (const [de, para] of mutantes) {
      const mutado = mutar(SQL, de, para);
      expect(problemasDaGaveta(mutado), de).not.toEqual([]);
      expect(problemasDaDiferenca(mutado), de).not.toEqual([]);
    }
  });

  it("a conferência pega a trava no lugar de antes e a gaveta depois da senha (prova da regex)", () => {
    const corpo = corpoDe(SQL, CAB_MOV);
    const trava = corpo.match(/\n\s+PERFORM pg_advisory_xact_lock\([^;]*\);/)?.[0];
    expect(trava).toBeTruthy();
    // A trava de volta para dentro da retirada (o lugar da 20270214).
    const travaNaRetirada = SQL.replace(trava, "").replace("IF p_tipo = 'sangria' THEN\n    SELECT COALESCE(sum(m.valor), 0)", `IF p_tipo = 'sangria' THEN${trava}\n    SELECT COALESCE(sum(m.valor), 0)`);
    expect(travaNaRetirada).not.toBe(SQL);
    expect(problemasDaTrava(travaNaRetirada)).toContain("o caixa aberto é lido sem a trava, e o fechamento no mesmo instante não espera a retirada");
    expect(problemasDaDiferenca(travaNaRetirada)).not.toEqual([]);
    // A gaveta conferida depois da senha.
    const recusa = corpo.match(/\n\s+IF v_valor > v_gaveta THEN[\s\S]*?\n    END IF;/)?.[0];
    expect(recusa).toBeTruthy();
    const depoisDaSenha = SQL.replace(recusa, "").replace("  INSERT INTO public.caixa_movimentos", `${recusa}\n  INSERT INTO public.caixa_movimentos`);
    expect(problemasDaGaveta(depoisDaSenha)).toContain("a gaveta é conferida depois da senha, e a recusa gasta tentativa");
  });

  it("a conferência da abertura e do fechamento pega cada desvio (prova da regex)", () => {
    const mutantes = [
      [["CREATE OR REPLACE FUNCTION public.abrir_caixa(p_fundo numeric)\nRETURNS json\nLANGUAGE plpgsql\nVOLATILE\nSECURITY DEFINER", "CREATE OR REPLACE FUNCTION public.abrir_caixa(p_fundo numeric)\nRETURNS json\nLANGUAGE plpgsql\nVOLATILE\nSECURITY INVOKER"], problemasDoAbrir],
      [["IF v_fundo < 0 THEN", "IF v_fundo < -1000 THEN"], problemasDoAbrir],
      [["v_fundo := round(p_fundo, 2);", "v_fundo := p_fundo;"], problemasDoAbrir],
      [["RAISE EXCEPTION 'O caixa já está aberto.'", "RAISE NOTICE 'O caixa já está aberto.'"], problemasDoAbrir],
      [["(v_tenant, 'caixa_aberto', 'true'::jsonb)", "(v_tenant, 'caixa_aberto', 'false'::jsonb)"], problemasDoAbrir],
      [["v_sessao := to_char(date_trunc('milliseconds', now())", "v_sessao := to_char(date_trunc('milliseconds', clock_timestamp())"], problemasDoAbrir],
      [["IF p_fechamento IS NULL OR jsonb_typeof(p_fechamento) <> 'object' THEN", "IF p_fechamento IS NULL THEN"], problemasDoFechar],
      [["'user', v_quem, 'role', v_papel", "'role', v_papel"], problemasDoFechar],
      [["(v_tenant, 'caixa_aberto', 'false'::jsonb)", "(v_tenant, 'caixa_aberto', 'true'::jsonb)"], problemasDoFechar],
      [["RAISE EXCEPTION 'O caixa já está fechado", "RAISE NOTICE 'O caixa já está fechado"], problemasDoFechar],
      [["IF v_aberto IS DISTINCT FROM 'true'::jsonb AND v_aberto IS DISTINCT FROM '\"true\"'::jsonb THEN\n    RAISE EXCEPTION 'O caixa já", "IF v_aberto IS DISTINCT FROM 'true'::jsonb THEN\n    RAISE EXCEPTION 'O caixa já"], problemasDoFechar],
      [["AND key IN ('ponte_endereco')\n  )\n  WITH CHECK", "AND key IN ('ponte_endereco', 'sessao_aberta_em')\n  )\n  WITH CHECK"], problemasDaRegra],
      [["BEFORE INSERT ON public.fechamentos", "AFTER INSERT ON public.fechamentos"], problemasDoGatilho],
      [["IF current_user IN ('authenticated', 'anon') THEN\n    RAISE EXCEPTION 'Este aparelho", "IF current_user IN ('anon') THEN\n    RAISE EXCEPTION 'Este aparelho"], problemasDoGatilho],
    ];
    for (const [[de, para], conferencia] of mutantes) {
      expect(conferencia(mutar(SQL, de, para)), de).not.toEqual([]);
    }
    // As duas mensalidades, os dois cargos e as duas travas, uma de cada vez.
    for (const [cabecalho, conferencia] of [[CAB_ABRIR, problemasDoAbrir], [CAB_FECHAR, problemasDoFechar]]) {
      const corpo = corpoDe(SQL, cabecalho);
      for (const [de, para] of [
        ["IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN", "IF NOT public.assinatura_ativa(v_tenant) THEN"],
        ["NOT IN ('admin', 'gerente', 'caixa') THEN", "NOT IN ('admin', 'gerente', 'caixa', 'garcom') THEN"],
        ["AND u.active IS TRUE", "AND true"],
        [`  ${TRAVA}\n`, "\n"],
      ]) {
        expect(corpo.split(de).length, `${cabecalho}: ${de}`).toBe(2);
        expect(conferencia(SQL.replace(corpo, () => corpo.replace(de, () => para))), `${cabecalho}: ${de}`).not.toEqual([]);
      }
    }
  });

  it("a conferência linha a linha da retirada pega mudança fora da lista (prova da regex)", () => {
    const mutantes = [
      ["IF char_length(v_motivo) > 60 THEN", "IF char_length(v_motivo) > 200 THEN"],
      ["v_limite := 200;", "v_limite := 1000000;"],
      ["AND NULLIF(btrim(m.autorizado_por), '') IS NULL", "AND true"],
      ["v_autorizador, v_sessao)", "v_autorizador, NULL)"],
    ];
    for (const [de, para] of mutantes) {
      expect(problemasDaDiferenca(mutar(SQL, de, para)), de).not.toEqual([]);
    }
  });
});
