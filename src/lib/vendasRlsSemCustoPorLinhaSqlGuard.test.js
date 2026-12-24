import { existsSync, readdirSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";

/**
 * Guard da 20270405 (rodada 290, TD059): as regras de acesso de vendas,
 * venda_itens e venda_pagamentos não chamam função de acesso por linha.
 *
 * As regras chamavam tenant_atual_id(), assinatura_atual_ativa() e auth.jwt()
 * uma vez por linha lida; com um ano de vendas, o Relatório de um ano passava do
 * limite de 15 s de quem está logado. Dentro de um subselect, o planejador avalia
 * a chamada uma vez por consulta (InitPlan). O que não pode se perder:
 * - nenhuma regra das três tabelas, na 20270405 ou em migration posterior, chama
 *   função de acesso fora de subselect (a regressão não volta escondida num laço
 *   de DO com format);
 * - a 20270405 troca só o USING e o WITH CHECK, com ALTER POLICY: o comando, os
 *   papéis e o tipo (PERMISSIVE ou RESTRICTIVE) ficam como estavam por construção;
 * - ela confere o estado de partida e recusa, sem mudar nada, o banco que não está
 *   nem no estado antigo nem no novo;
 * - termina aceitando o vigia e é reaplicada no rodar.sh.
 *
 * Equivalência antes e depois, token a token, em
 * scripts/cenarios-banco/170-vendas-rls-sem-custo-por-linha.sql.
 */

const RAIZ = process.cwd();
const PASTA = join(RAIZ, "supabase", "migrations");
const NOME = "20270405_vendas_rls_sem_custo_por_linha";
const CAMINHO = join(PASTA, `${NOME}.sql`);
const TABELAS = ["vendas", "venda_itens", "venda_pagamentos"];

const semComentario = (sql) => sql.replace(/\r/g, "").split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const normalizar = (texto) => texto.replace(/\s+/g, " ").trim();
const ler = (arquivo) => semComentario(readFileSync(join(PASTA, arquivo), "utf8"));
const SQL = existsSync(CAMINHO) ? normalizar(ler(`${NOME}.sql`)) : "";

/** O texto que sobra depois de tirar cada subselect inteiro, parênteses equilibrados. */
function foraDeSubselect(texto) {
  let resto = texto;
  for (;;) {
    const m = /\(\s*select\b/i.exec(resto);
    if (!m) return resto;
    let nivel = 0;
    let fim = m.index;
    for (; fim < resto.length; fim += 1) {
      if (resto[fim] === "(") nivel += 1;
      else if (resto[fim] === ")") nivel -= 1;
      if (nivel === 0) break;
    }
    resto = `${resto.slice(0, m.index)} ? ${resto.slice(fim + 1)}`;
  }
}

// Função sem argumento (não depende da linha) ou uma das funções de acesso.
const CHAMADA =
  /([a-z_][a-z0-9_.]*\s*\(\s*\))|\b(tenant_atual_id|tenant_do_usuario_atual|assinatura_atual_ativa|assinatura_ativa|is_super_admin|jwt|uid|current_setting|[a-z_]+_no_cadastro|pode_[a-z_]+)\s*\(/i;

/** Se a expressão chama alguma função de acesso fora de subselect (por linha). */
function chamaPorLinha(texto) {
  return CHAMADA.test(foraDeSubselect(texto));
}

// O esquema e a tabela podem vir entre aspas (formato do pg_dump), e o laço
// pode ter o esquema também em %I (integração da rodada 290).
const ALVO_LITERAL = new RegExp(`\\bON\\s+(?:"?public"?\\.)?"?(?:${TABELAS.join("|")})"?(?![\\w])`, "i");
const ALVO_DINAMICO = /\bON\s+(?:(?:"?public"?|%I)\.)?%I\b/i;
const NOME_LITERAL = new RegExp(`'(?:${TABELAS.join("|")})'`);

/**
 * As regras das três tabelas que um arquivo cria ou altera: o trecho de cada
 * CREATE POLICY ou ALTER POLICY até o fim do comando. Conta a regra literal
 * (ON public.vendas) e a de laço (ON public.%I num arquivo que cita uma das três
 * tabelas entre aspas), que foi como as regras antigas nasceram.
 */
function regrasDasVendas(sql) {
  const cita = NOME_LITERAL.test(sql);
  const trechos = [];
  const inicio = /\b(?:CREATE|ALTER)\s+POLICY\b/gi;
  let m;
  while ((m = inicio.exec(sql))) {
    const resto = sql.slice(m.index);
    const fim = resto.search(/;|\bEXECUTE\b|\bEND\s+LOOP\b/i);
    const trecho = fim < 0 ? resto : resto.slice(0, fim);
    if (ALVO_LITERAL.test(trecho) || (cita && ALVO_DINAMICO.test(trecho))) trechos.push(normalizar(trecho));
  }
  return trechos;
}

const ARQUIVOS = readdirSync(PASTA).filter((n) => n.endsWith(".sql")).sort();

// O texto novo de cada regra, como a 20270405 escreve.
const SUBSELECT_LOJA = "(SELECT public.tenant_atual_id())";
const SUBSELECT_CARGO = "(SELECT auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin')";
const SUBSELECT_MENSALIDADE = "(SELECT public.assinatura_atual_ativa())";
const esperadas = (t) => [
  `ALTER POLICY ${t}_tenant_isolation ON public.${t} USING (tenant_id = ${SUBSELECT_LOJA}) WITH CHECK (tenant_id = ${SUBSELECT_LOJA});`,
  `ALTER POLICY ${t}_all_caixa_up ON public.${t} USING (${SUBSELECT_CARGO}) WITH CHECK (${SUBSELECT_CARGO});`,
  `ALTER POLICY ${t}_assinatura_select ON public.${t} USING (${SUBSELECT_MENSALIDADE});`,
  `ALTER POLICY ${t}_assinatura_insert ON public.${t} WITH CHECK (${SUBSELECT_MENSALIDADE});`,
  `ALTER POLICY ${t}_assinatura_update ON public.${t} USING (${SUBSELECT_MENSALIDADE}) WITH CHECK (${SUBSELECT_MENSALIDADE});`,
  `ALTER POLICY ${t}_assinatura_delete ON public.${t} USING (${SUBSELECT_MENSALIDADE});`,
];

describe("Regras das vendas sem custo por linha (20270405, rodada 290)", () => {
  it("a conferência acusa a chamada por linha e aceita o subselect", () => {
    expect(chamaPorLinha("(tenant_id = tenant_atual_id())")).toBe(true);
    expect(chamaPorLinha("public.assinatura_atual_ativa()")).toBe(true);
    expect(chamaPorLinha("((auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin'))")).toBe(true);
    expect(chamaPorLinha("public.assinatura_ativa(tenant_id) AND tenant_id = (SELECT public.tenant_atual_id())")).toBe(true);
    expect(chamaPorLinha("gestao_ativa_no_cadastro() OR (SELECT public.is_super_admin())")).toBe(true);
    expect(chamaPorLinha(`tenant_id = ${SUBSELECT_LOJA}`)).toBe(false);
    expect(chamaPorLinha(SUBSELECT_CARGO)).toBe(false);
    expect(chamaPorLinha(`(${SUBSELECT_MENSALIDADE})`)).toBe(false);
    expect(chamaPorLinha("( SELECT tenant_atual_id() AS tenant_atual_id)")).toBe(false);
    expect(chamaPorLinha("false")).toBe(false);
  });

  it("a conferência acha as regras antigas das três tabelas, as de laço e as literais", () => {
    const assinatura = regrasDasVendas(ler("20260720_assinatura_enforcement.sql"));
    const isolamento = regrasDasVendas(ler("20260724_multitenant_fase2_isolamento.sql"));
    const cargo = regrasDasVendas(ler("20260722_fix_jwt_role_claim_v2.sql"));
    expect(assinatura.length).toBe(4);
    expect(assinatura.every(chamaPorLinha)).toBe(true);
    expect(isolamento.some(chamaPorLinha)).toBe(true);
    expect(cargo.length).toBe(3);
    expect(cargo.every(chamaPorLinha)).toBe(true);
  });

  // Integração da rodada 290 (menor da revisão): o formato do pg_dump, com
  // esquema e tabela entre aspas, e o laço com o esquema também em %I.
  it("a conferência acha também a regra entre aspas e a de laço com esquema dinâmico", () => {
    const aspas = regrasDasVendas(`CREATE POLICY x ON "public"."venda_itens" USING (tenant_id = tenant_atual_id());`);
    const laco = regrasDasVendas(`FOREACH t IN ARRAY ARRAY['vendas'] LOOP EXECUTE format('CREATE POLICY %I ON %I.%I USING (assinatura_atual_ativa())', t || '_x', 'public', t); END LOOP;`);
    expect(aspas.length).toBe(1);
    expect(aspas.every(chamaPorLinha)).toBe(true);
    expect(laco.length).toBe(1);
    expect(laco.every(chamaPorLinha)).toBe(true);
  });

  it("a 20270405 existe e é a primeira migration da regra", () => {
    expect(existsSync(CAMINHO)).toBe(true);
    expect(ARQUIVOS).toContain(`${NOME}.sql`);
  });

  it("a 20270405 e toda migration depois dela: nenhuma regra das três tabelas chama função de acesso por linha", () => {
    const depois = ARQUIVOS.filter((n) => n >= `${NOME}.sql`);
    expect(depois.length).toBeGreaterThan(0);
    const porLinha = depois.flatMap((arquivo) => regrasDasVendas(ler(arquivo)).filter(chamaPorLinha).map((r) => `${arquivo}: ${r}`));
    expect(porLinha).toEqual([]);
  });

  it("troca as 18 regras que leem o token, com o texto novo, e só por ALTER POLICY", () => {
    for (const t of TABELAS) for (const alter of esperadas(t)) expect(SQL).toContain(alter);
    const alteradas = regrasDasVendas(SQL);
    expect(alteradas.length).toBe(18);
    expect(SQL).not.toMatch(/\b(?:CREATE|DROP)\s+POLICY\b/i);
    // ALTER POLICY sem TO e sem RENAME: os papéis e o nome ficam como estavam.
    for (const r of alteradas) expect(r).not.toMatch(/\bTO\b|\bRENAME\b/i);
    // As regras sempre falsas não são tocadas.
    expect(SQL).not.toMatch(/ALTER POLICY \w+_sem_(?:update|delete)\b/);
  });

  it("confere o estado de partida e o de chegada, e recusa o banco que não está em nenhum dos dois", () => {
    expect(SQL).toContain("(tenant_id = tenant_atual_id())");
    expect(SQL).toContain("assinatura_atual_ativa()");
    expect(SQL).toContain("(((auth.jwt() -> 'app_metadata'::text) ->> 'gastro_role'::text) = ANY (ARRAY['caixa'::text, 'gerente'::text, 'admin'::text]))");
    expect(SQL).toContain("(tenant_id = ( SELECT tenant_atual_id() AS tenant_atual_id))");
    expect(SQL).toContain("( SELECT assinatura_atual_ativa() AS assinatura_atual_ativa)");
    expect(SQL).toContain("(( SELECT ((auth.jwt() -> 'app_metadata'::text) ->> 'gastro_role'::text)) = ANY (ARRAY['caixa'::text, 'gerente'::text, 'admin'::text]))");
    expect(SQL).toMatch(/FROM pg_policy\b/);
    expect((SQL.match(/RAISE EXCEPTION/g) || []).length).toBeGreaterThanOrEqual(2);
  });

  it("as frases de recusa não têm travessão nem emoji", () => {
    const frases = [...SQL.matchAll(/RAISE EXCEPTION '([^']*)'/g)].map((m) => m[1]);
    expect(frases.length).toBeGreaterThan(0);
    for (const f of frases) {
      expect(f).not.toContain("—");
      expect(f).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });

  it("aceita o vigia no fim e é reaplicada nos cenários", () => {
    expect(SQL.trim().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
    const rodar = readFileSync(join(RAIZ, "scripts", "cenarios-banco", "rodar.sh"), "utf8");
    expect(rodar).toMatch(new RegExp(`\\b${NOME}\\b`));
    expect(existsSync(join(RAIZ, "scripts", "cenarios-banco", "170-vendas-rls-sem-custo-por-linha.sql"))).toBe(true);
  });

  it("o schema.sql registra a troca nas três tabelas", () => {
    const schema = readFileSync(join(RAIZ, "supabase", "schema.sql"), "utf8");
    for (const t of TABELAS) {
      const linha = schema.split("\n").find((l) => l.startsWith(`-- ${t} `) && l.includes("_all_caixa_up"));
      expect(linha).toBeDefined();
      expect(linha).toContain("20270405");
    }
  });
});
