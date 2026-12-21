import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";

/**
 * Guard da 20270221 (rodada 221): o assistente do Jarvas com números certos.
 *
 * 1. jarvas_retrato_do_negocio: o retrato do negócio numa leitura só, SECURITY
 *    INVOKER (a RLS de quem chama vale), no fuso do estabelecimento, sem venda
 *    cancelada, agrupado por produto e nome. Corrige a jarvas_resumo_vendas,
 *    que somava venda cancelada e contava o dia em UTC (A-1, A-2, S-2). A
 *    rodada 217 usa a mesma função nas respostas prontas.
 * 2. jarvas_contagem_de_uso: a contagem de uso por estabelecimento e por dia,
 *    sem o texto da pergunta. Lê só a gerência do estabelecimento; grava só o
 *    servidor, pela jarvas_contar_uso; limpa depois de 90 dias, pelo pg_cron.
 *
 * Comportamento real em scripts/cenarios-banco/112-jarvas-retrato-do-negocio.sql.
 */

const RAIZ = process.cwd();
const NOME = "20270221_jarvas_retrato_do_negocio";
const CAMINHO = join(RAIZ, "supabase", "migrations", `${NOME}.sql`);
const semComentario = (sql) => sql.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const CRU = existsSync(CAMINHO) ? readFileSync(CAMINHO, "utf8").replace(/\r/g, "") : "";
const SQL = semComentario(CRU);

const RETRATO = "public.jarvas_retrato_do_negocio(p_agora timestamptz DEFAULT NULL, p_limite_produtos integer DEFAULT 10, p_limite_estoque integer DEFAULT 30)";
const CONTAR = "public.jarvas_contar_uso(p_tenant uuid, p_dia date, p_canal text, p_pergunta text DEFAULT NULL, p_tokens_entrada bigint DEFAULT 0, p_tokens_saida bigint DEFAULT 0, p_tokens_cache_lidos bigint DEFAULT 0, p_tokens_cache_gravados bigint DEFAULT 0)";
const LIMPAR = "public.limpar_jarvas_contagem_de_uso(p_dias integer DEFAULT 90)";

const corpoDe = (cabecalho) => {
  const inicio = SQL.indexOf(`CREATE OR REPLACE FUNCTION ${cabecalho}`);
  if (inicio < 0) return "";
  const fim = SQL.indexOf("$$;", inicio);
  return SQL.slice(inicio, fim < 0 ? undefined : fim);
};
const assinatura = (cabecalho) => cabecalho.replace(/\(([^)]*)\)/, (_, args) =>
  `(${args.split(",").map((a) => a.trim().replace(/\s+DEFAULT\s+.*$/i, "").split(/\s+/).pop()).filter(Boolean).join(", ")})`);
const mensagens = () => [...SQL.matchAll(/RAISE EXCEPTION '((?:[^']|'')*)'/g)].map((m) => m[1].replace(/''/g, "'"));

describe("20270221: a migration existe e avisa o vigia", () => {
  it("existe", () => {
    expect(existsSync(CAMINHO)).toBe(true);
  });

  it("termina aceitando a referência do vigia do banco", () => {
    expect(CRU.trim().split("\n").pop()).toBe(`SELECT public.vigia_aceitar('${NOME}');`);
  });

  it("não apaga a jarvas_resumo_vendas: a função de borda publicada ainda pode chamá-la até o deploy da nova", () => {
    expect(SQL).not.toMatch(/DROP FUNCTION[^;]*jarvas_resumo_vendas/i);
  });
});

describe("20270221: o retrato do negócio", () => {
  const corpo = () => corpoDe(RETRATO);

  it("existe, é SECURITY INVOKER, STABLE e com search_path fixo", () => {
    expect(corpo()).not.toBe("");
    expect(corpo()).toMatch(/RETURNS jsonb\s+LANGUAGE plpgsql\s+STABLE\s+SECURITY INVOKER\s+SET search_path = public\s+AS \$\$/);
    expect(corpo()).not.toContain("SECURITY DEFINER");
  });

  it("visitante sem login não chama; quem está logado chama, e a RLS dele vale", () => {
    expect(SQL).toContain(`REVOKE ALL ON FUNCTION ${assinatura(RETRATO)} FROM PUBLIC, anon;`);
    expect(SQL).toContain(`GRANT EXECUTE ON FUNCTION ${assinatura(RETRATO)} TO authenticated;`);
  });

  it("só dentro de um estabelecimento, e nunca zero calado com a mensalidade bloqueada (IS NOT TRUE)", () => {
    expect(corpo()).toContain("v_tenant uuid := public.tenant_atual_id();");
    expect(corpo()).toMatch(/IF v_tenant IS NULL THEN\s+RAISE EXCEPTION/);
    expect(corpo()).toMatch(/IF public\.assinatura_atual_ativa\(\) IS NOT TRUE THEN\s+RAISE EXCEPTION/);
    expect(corpo()).not.toMatch(/IF NOT public\.assinatura_atual_ativa/);
  });

  it("o fuso é o do estabelecimento (config_delivery.fuso), conferido na lista do banco, com o padrão do sistema", () => {
    expect(corpo()).toMatch(/FROM pg_timezone_names z WHERE z\.name = btrim\(d\.fuso\)/);
    expect(corpo()).toContain("FROM public.config_delivery d");
    expect(corpo()).toContain("'America/Sao_Paulo'");
    expect(corpo()).toContain("v_local   := v_agora AT TIME ZONE v_fuso;");
    expect(corpo()).toContain("v_hoje    := date_trunc('day', v_local);");
  });

  it("nenhum dia nem hora contado em UTC: todo agrupamento passa pelo fuso (A-2)", () => {
    expect(corpo()).not.toMatch(/to_char\(\w+\.at,/);
    expect(corpo()).not.toMatch(/extract\(hour FROM \w+\.at\)/);
    expect(corpo()).toMatch(/to_char\(x\.at AT TIME ZONE v_fuso, 'YYYY-MM-DD'\)/);
    expect(corpo()).toMatch(/extract\(hour FROM v\.at AT TIME ZONE v_fuso\)::int/);
  });

  it("as janelas do Painel: hoje, ontem, semana desde segunda e mês, com a comparação no mesmo tempo corrido", () => {
    for (const nome of ["hoje", "hoje_comparacao", "ontem", "ontem_comparacao", "semana", "semana_comparacao", "mes", "mes_comparacao", "ultimos_30_dias"]) {
      expect(corpo()).toContain(`('${nome}',`);
    }
    expect(corpo()).toMatch(/extract\(isodow FROM v_hoje\)::int - 1/);
    expect(corpo()).toContain("v_dia_ant := least(extract(day FROM v_local)::int, extract(day FROM (v_mes - interval '1 day'))::int);");
  });

  it("venda cancelada fica fora do faturamento, da contagem, do dia a dia, dos pagamentos e dos mais vendidos (A-1, S-2)", () => {
    // Toda leitura de vendas para somar passa pelo filtro; as canceladas só
    // entram na contagem própria delas.
    const leituras = [...corpo().matchAll(/FROM public\.vendas (\w+)\s+WHERE ([^;]*?)(?=\)|\n\s*(?:GROUP|ORDER|$))/g)];
    expect(leituras.length).toBeGreaterThanOrEqual(4);
    for (const [, alias, onde] of leituras) {
      expect(onde, onde).toMatch(new RegExp(`${alias}\\.cancelada IS (NOT )?TRUE`));
    }
    expect(corpo()).toMatch(/x\.cancelada IS NOT TRUE/);
    expect(corpo()).toMatch(/c\.cancelada IS TRUE/);
    expect(corpo()).toMatch(/i\.cancelado IS NOT TRUE/);
  });

  it("os mais vendidos agrupam por produto e nome, e a lista tem teto", () => {
    expect(corpo()).toMatch(/GROUP BY i\.product_id, i\.nome/);
    expect(corpo()).toContain("v_produtos integer := least(greatest(COALESCE(p_limite_produtos, 10), 1), 50);");
    expect(corpo()).toMatch(/LIMIT v_produtos/);
  });

  it("toda leitura filtra o estabelecimento além da RLS", () => {
    for (const tabela of ["vendas", "venda_pagamentos", "venda_itens", "config", "caixa_movimentos", "lancamentos", "estoque", "products", "config_delivery"]) {
      const usos = [...corpo().matchAll(new RegExp(`(?:FROM|JOIN) public\\.${tabela} (\\w+)`, "g"))];
      expect(usos.length, tabela).toBeGreaterThan(0);
      for (const [, alias] of usos) expect(corpo(), `${tabela} ${alias}`).toContain(`${alias}.tenant_id = v_tenant`);
    }
  });

  it("o caixa usa a conta da gaveta do banco (rodadas 211 e 213): sessão, fundo, dinheiro sem cancelada e até o total, reforços menos retiradas", () => {
    expect(corpo()).toContain("'^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2}([.][0-9]+)?)?(Z|[+-][0-9]{2}:?[0-9]{2})$'");
    expect(corpo()).toMatch(/SELECT least\(sum\(p\.valor\), v\.total\) AS dinheiro/);
    expect(corpo()).toMatch(/p\.metodo = 'dinheiro'/);
    expect(corpo()).toMatch(/v\.at <= v_agora \+ interval '10 minutes'/);
    expect(corpo()).toMatch(/CASE WHEN m\.tipo = 'suprimento'/);
    expect(corpo()).toContain("date_trunc('day', v_local) AT TIME ZONE v_fuso");
  });

  it("contas só para a gerência; para o resto vão vazias, nunca zeradas", () => {
    expect(corpo()).toMatch(/IF v_papel IN \('admin', 'gerente'\) THEN/);
    expect(corpo()).toContain("l.status IN ('previsto', 'vencido')");
    expect(corpo()).toContain("l.status = 'vencido' OR (l.status = 'previsto' AND l.vencimento < v_dia)");
  });

  it("o estoque crítico já com o nome, só de produto ativo, do mais crítico ao menos, com teto e o total", () => {
    expect(corpo()).toMatch(/JOIN public\.products p ON p\.id = e\.produto_id/);
    expect(corpo()).toContain("p.active IS TRUE");
    expect(corpo()).toContain("e.quantidade <= e.minimo");
    expect(corpo()).toMatch(/ORDER BY \(e\.quantidade <= 0\) DESC, e\.quantidade \/ NULLIF\(e\.minimo, 0\)/);
    expect(corpo()).toContain("v_limite_estoque integer := least(greatest(COALESCE(p_limite_estoque, 30), 1), 100);");
  });

  it("textos de terceiros saem cortados do banco", () => {
    expect(corpo()).toContain("left(p.name, 60)");
    expect(corpo()).toContain("left(i.nome, 60)");
    expect(corpo()).toContain("left(l.descricao, 80)");
  });

  it("devolve a versão do formato, para a rodada 217", () => {
    expect(corpo()).toContain("'versao', 1");
  });

  // Ajuste 1 da revisão: o id cortado em 60 não achava o nome em
  // metodos_custom, e a 11ª forma de pagamento sumia sem aviso.
  it("as formas de pagamento vão pelo id inteiro, com quantas houve na janela", () => {
    expect(corpo()).not.toMatch(/left\(p\.metodo/);
    expect(corpo()).toMatch(/GROUP BY p\.metodo\b/);
    expect(corpo()).toContain("'formas_de_pagamento', (SELECT count(*) FROM pm)");
    expect(corpo()).toMatch(/FROM pm ORDER BY pm\.total DESC, pm\.metodo LIMIT 10/);
  });

  it("os nomes que o estabelecimento deu às formas de pagamento vêm junto, só os dele, cortados e com teto", () => {
    expect(corpo()).toContain("c.key = 'metodos_custom'");
    expect(corpo()).toContain("left(btrim(f.m ->> 'label'), 60)");
    expect(corpo()).toMatch(/jsonb_typeof\(c\.value\) = 'array'/);
    expect(corpo()).toMatch(/LIMIT 100\) g/);
    expect(corpo()).toContain("'rotulos_de_pagamento', v_rotulos");
  });
});

describe("20270221: a contagem de uso", () => {
  const T = "jarvas_contagem_de_uso";

  it("a tabela nasce fechada: RLS, trava RESTRICTIVE por estabelecimento e só leitura para a gerência", () => {
    expect(SQL).toContain(`CREATE TABLE IF NOT EXISTS public.${T} (`);
    expect(SQL).toContain(`ALTER TABLE public.${T} ENABLE ROW LEVEL SECURITY;`);
    expect(SQL).toContain(`REVOKE ALL ON public.${T} FROM PUBLIC, anon, authenticated, service_role;`);
    expect(SQL).toContain(`GRANT SELECT ON public.${T} TO authenticated;`);
    expect(SQL).toMatch(new RegExp(`CREATE POLICY ${T}_tenant_isolation ON public\\.${T} AS RESTRICTIVE FOR ALL\\s+USING \\(tenant_id = public\\.tenant_atual_id\\(\\)\\)\\s+WITH CHECK \\(tenant_id = public\\.tenant_atual_id\\(\\)\\);`));
    expect(SQL).toMatch(new RegExp(`CREATE POLICY ${T}_select_gerencia ON public\\.${T} FOR SELECT\\s+USING \\(\\(auth\\.jwt\\(\\) -> 'app_metadata' ->> 'gastro_role'\\) IN \\('gerente', 'admin'\\)\\);`));
    expect(SQL).not.toMatch(new RegExp(`GRANT (INSERT|UPDATE|DELETE|ALL)[^;]*ON public\\.${T}`));
    expect(SQL).not.toMatch(new RegExp(`CREATE POLICY \\w+ ON public\\.${T} FOR (INSERT|UPDATE|DELETE|ALL)`));
  });

  it("não tem coluna de texto livre: só contadores, o código das perguntas prontas e os tokens", () => {
    const i = SQL.indexOf(`CREATE TABLE IF NOT EXISTS public.${T} (`);
    const tabela = SQL.slice(i, SQL.indexOf(");", i));
    // Nenhuma coluna do tipo texto (o ::text do CHECK de tamanho não é coluna).
    expect(tabela).not.toMatch(/^\s+\w+\s+(text|varchar|character varying)\b/im);
    for (const c of ["pelo_menu", "pela_sugestao", "recusadas", "pela_ia", "perguntas_prontas", "tokens_entrada", "tokens_saida", "tokens_cache_lidos", "tokens_cache_gravados"]) {
      expect(tabela).toContain(c);
    }
    expect(tabela).toContain("PRIMARY KEY (tenant_id, dia)");
    expect(tabela).toContain("REFERENCES public.tenants(id) ON DELETE CASCADE");
  });

  it("só o servidor grava e limpa: funções SECURITY DEFINER com search_path fixo, fechadas a quem está logado", () => {
    for (const f of [CONTAR, LIMPAR]) {
      expect(corpoDe(f), f).toMatch(/SECURITY DEFINER\s+SET search_path = public\s+AS \$\$/);
      expect(SQL).toContain(`REVOKE ALL ON FUNCTION ${assinatura(f)} FROM PUBLIC, anon, authenticated;`);
      expect(SQL).toContain(`GRANT EXECUTE ON FUNCTION ${assinatura(f)} TO service_role;`);
    }
  });

  it("a gravação recusa canal desconhecido e texto no lugar do código da pergunta pronta", () => {
    const c = corpoDe(CONTAR);
    expect(c).toContain("p_canal NOT IN ('menu', 'sugestao', 'recusa', 'ia')");
    expect(c).toContain("v_pergunta !~ '^[a-z][a-z0-9_]{0,59}$'");
    expect(c).toContain("p_canal NOT IN ('menu', 'sugestao')");
    expect(c).toMatch(/greatest\(COALESCE\(p_tokens_entrada, 0\), 0\)/);
  });

  it("a limpeza guarda 90 dias, recusa menos de 30, e o pg_cron roda todo dia sem derrubar a migration se não estiver ligado", () => {
    const l = corpoDe(LIMPAR);
    expect(l).toMatch(/IF p_dias IS NULL OR p_dias < 30 THEN\s+RAISE EXCEPTION/);
    expect(l).toMatch(/DELETE FROM public\.jarvas_contagem_de_uso\s+WHERE dia < \(now\(\) AT TIME ZONE 'America\/Sao_Paulo'\)::date - p_dias/);
    expect(SQL).toMatch(/IF EXISTS \(SELECT 1 FROM pg_extension WHERE extname = 'pg_cron'\) THEN\s+PERFORM cron\.schedule\('limpar-jarvas-contagem-de-uso', '\d+ \d+ \* \* \*', 'SELECT public\.limpar_jarvas_contagem_de_uso\(90\)'\);\s+ELSE\s+RAISE NOTICE/);
  });
});

describe("20270221: frases", () => {
  it("toda mensagem de erro em português, sem travessão e sem emoji", () => {
    const todas = mensagens();
    expect(todas.length).toBeGreaterThanOrEqual(5);
    for (const m of todas) {
      expect(m).not.toContain("—");
      expect(m).not.toMatch(/(?![©®™])\p{Extended_Pictographic}/u);
    }
  });
});
