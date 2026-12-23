import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";

/**
 * Guard da 20270310 (rodada 250): a taxa da maquininha por forma de pagamento.
 *
 * O que não pode se perder numa migration futura nem numa edição desta:
 * - as taxas moram em tabela própria, com RLS, a trava RESTRICTIVE por
 *   estabelecimento e a da mensalidade, e só gerente e administrador leem;
 * - o app não lê o login de quem mudou, e ninguém tem permissão de escrita;
 * - só a função grava, e antes de tudo confere o gerente ou administrador ativo
 *   (token e cadastro), a mensalidade com IS NOT TRUE e o estabelecimento da tela;
 * - cada mudança é linha nova: nada reescreve nem apaga a taxa que valia antes, que
 *   é o que mantém o lucro dos meses passados;
 * - "a partir de hoje" é o hoje do fuso do estabelecimento, pela hora do servidor;
 * - quando nada muda, a resposta diz o dia que vale, e não o que foi pedido: é por ela
 *   que a tela não afirma que salvou. Adiar o que está marcado é uma mudança.
 *
 * Comportamento real em scripts/cenarios-banco/140-taxas-dos-meios-de-pagamento.sql.
 */

const RAIZ = process.cwd();
const PASTA = join(RAIZ, "supabase", "migrations");
const NOME = "20270310_taxas_dos_meios_de_pagamento";
const semComentario = (sql) => sql.replace(/\r/g, "").split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const SQL = semComentario(readFileSync(join(PASTA, `${NOME}.sql`), "utf8")).replace(/\s+/g, " ").trim();
const SALVAR = "salvar_taxa_pagamento(uuid, text, numeric, integer, date, boolean)";

function funcao(sql, nome) {
  const inicio = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${nome}(`);
  return inicio < 0 ? "" : sql.slice(inicio, sql.indexOf("$$;", inicio));
}

/** O que está errado numa versão do SQL; vazio é correto. */
function problemas(sql) {
  const p = [];
  const exige = (texto, problema) => { if (!sql.includes(texto)) p.push(problema); };
  exige("ALTER TABLE public.taxas_pagamento ENABLE ROW LEVEL SECURITY;", "sem RLS");
  exige("REVOKE ALL ON public.taxas_pagamento FROM PUBLIC, anon, authenticated, service_role;", "permissão de sobra");
  exige("CREATE POLICY taxas_pagamento_tenant_isolation ON public.taxas_pagamento AS RESTRICTIVE FOR ALL USING (tenant_id = public.tenant_atual_id()) WITH CHECK (tenant_id = public.tenant_atual_id());", "sem a trava por estabelecimento");
  exige("CREATE POLICY taxas_pagamento_select_gerencia ON public.taxas_pagamento FOR SELECT USING ((auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('gerente', 'admin'));", "quem lê mudou");
  for (const acao of ["select", "insert", "update", "delete"]) {
    exige(`CREATE POLICY taxas_pagamento_assinatura_${acao} ON public.taxas_pagamento AS RESTRICTIVE FOR ${acao.toUpperCase()}`, `sem a mensalidade no ${acao}`);
  }
  if ((sql.match(/CREATE POLICY/g) ?? []).length !== 6) p.push("regra de acesso a mais ou a menos");
  const grants = sql.match(/GRANT [^;]* ON public\.taxas_pagamento TO [^;]*;/g) ?? [];
  if (grants.join() !== "GRANT SELECT (id, tenant_id, metodo, taxa, dias, vale_desde, quem_nome, quando) ON public.taxas_pagamento TO authenticated;") p.push("permissão além da leitura");

  const quem = funcao(sql, "taxa_pagamento_quem_muda");
  if (!/->> 'gastro_role', ''\) IN \('gerente', 'admin'\) THEN/.test(quem)) p.push("não confere o cargo do token");
  if (!/u\.auth_id = auth\.uid\(\) AND u\.tenant_id = v_tenant AND u\.active IS TRUE AND u\.role IN \('gerente', 'admin'\)/.test(quem)) p.push("não confere o cadastro ativo da gerência");
  if (!/IF quem IS NULL THEN RAISE EXCEPTION/.test(quem)) p.push("não recusa quem não é da gerência");
  if (!/IF public\.assinatura_ativa\(v_tenant\) IS NOT TRUE THEN RAISE EXCEPTION/.test(quem)) p.push("não confere a mensalidade");
  exige("REVOKE ALL ON FUNCTION public.taxa_pagamento_quem_muda() FROM PUBLIC, anon, authenticated, service_role;", "a conferência pode ser chamada de fora");

  const salvar = funcao(sql, "salvar_taxa_pagamento");
  for (const corpo of [quem, salvar]) if (!/SECURITY DEFINER SET search_path = public, auth, extensions/.test(corpo)) p.push("sem search_path fixo");
  // As duas conferências são os primeiros comandos: nada é lido nem gravado antes.
  if (!/BEGIN SELECT \* INTO v_quem FROM public\.taxa_pagamento_quem_muda\(\); IF p_estabelecimento IS DISTINCT FROM v_tenant THEN RAISE EXCEPTION/.test(salvar)) p.push("não confere quem é e de qual loja é a tela antes de tudo");
  if (!/v_hoje := timezone\(public\.fuso_valido\(v_fuso\), now\(\)\)::date;/.test(salvar)) p.push("hoje não é o do estabelecimento");
  const trava = salvar.indexOf("PERFORM pg_advisory_xact_lock(hashtextextended('taxas_pagamento:' || v_tenant::text, 0));");
  if (trava < 0 || salvar.search(/(FROM|INTO) public\.taxas_pagamento\b/) < trava) p.push("compara com a última sem a trava");
  if (/(UPDATE|DELETE FROM|TRUNCATE|ON CONFLICT)/.test(salvar)) p.push("reescreve a taxa que valia antes");
  if (!/IF NOT v_mudou AND v_ultima\.vale_desde > v_hoje AND v_desde > v_ultima\.vale_desde THEN INSERT INTO/.test(salvar)) p.push("não adia o que está marcado");
  if (!/ELSE v_desde := v_ultima\.vale_desde; END IF; RETURN json_build_object\('mudou', v_mudou,/.test(salvar)) p.push("sem mudar nada, responde o dia pedido como se valesse");
  exige(`REVOKE ALL ON FUNCTION public.${SALVAR} FROM PUBLIC, anon;`, "o visitante executa");
  return p;
}

describe(`as taxas das formas de pagamento (${NOME})`, () => {
  it("só a gerência ativa muda, só pela função, e cada mudança é uma linha nova", () => {
    expect(problemas(SQL)).toEqual([]);
  });

  it("o guarda pega cada trava tirada (prova por mutação)", () => {
    const mutantes = [
      ["AND u.active IS TRUE ", "", "não confere o cadastro ativo da gerência"],
      ["AND u.tenant_id = v_tenant ", "", "não confere o cadastro ativo da gerência"],
      ["'gastro_role', '') IN ('gerente', 'admin') THEN", "'gastro_role', '') <> '' THEN", "não confere o cargo do token"],
      ["assinatura_ativa(v_tenant) IS NOT TRUE", "assinatura_ativa(v_tenant) IS FALSE", "não confere a mensalidade"],
      ["ALTER TABLE public.taxas_pagamento ENABLE ROW LEVEL SECURITY;", "", "sem RLS"],
      ["taxas_pagamento_tenant_isolation ON public.taxas_pagamento AS RESTRICTIVE", "taxas_pagamento_tenant_isolation ON public.taxas_pagamento AS PERMISSIVE", "sem a trava por estabelecimento"],
      ["taxas_pagamento_assinatura_select ON public.taxas_pagamento AS RESTRICTIVE", "taxas_pagamento_assinatura_select ON public.taxas_pagamento AS PERMISSIVE", "sem a mensalidade no select"],
      ["quem_nome, quando) ON", "quem_nome, quem, quando) ON", "permissão além da leitura"],
      ["IF p_estabelecimento IS DISTINCT FROM v_tenant", "IF p_estabelecimento <> v_tenant", "não confere quem é e de qual loja é a tela antes de tudo"],
      ["timezone(public.fuso_valido(v_fuso), now())::date", "current_date", "hoje não é o do estabelecimento"],
      ["AND v_ultima.vale_desde > v_hoje AND v_desde > v_ultima.vale_desde THEN", "AND false THEN", "não adia o que está marcado"],
      ["ELSE v_desde := v_ultima.vale_desde; END IF;", "END IF;", "sem mudar nada, responde o dia pedido como se valesse"],
      [`REVOKE ALL ON FUNCTION public.${SALVAR} FROM PUBLIC, anon;`, "", "o visitante executa"],
    ];
    for (const [de, para, problema] of mutantes) {
      // A última ocorrência: a primeira pode ser o DROP POLICY.
      const i = SQL.lastIndexOf(de);
      expect(i, de).toBeGreaterThan(-1);
      expect(problemas(SQL.slice(0, i) + para + SQL.slice(i + de.length))).toContain(problema);
    }
  });

  it("nenhuma outra migration mexe nas taxas sem este guarda saber", () => {
    const outras = readdirSync(PASTA).filter((f) => f.endsWith(".sql") && !f.startsWith(NOME))
      .filter((f) => /taxas_pagamento|taxa_pagamento/.test(semComentario(readFileSync(join(PASTA, f), "utf8"))));
    expect(outras).toEqual([]);
  });

  it("o app grava só pela função, e a taxa nunca mora na config", () => {
    const dados = readFileSync(join(RAIZ, "src/features/financeiro/dados/taxas.js"), "utf8");
    expect(dados).not.toMatch(/from\("config"\)|\.(insert|update|upsert|delete)\(/);
    expect(readFileSync(join(RAIZ, "src/features/configuracoes/dados/config.js"), "utf8")).not.toMatch(/taxas?_pagamento/);
  });

  it("avisa o vigia e entra na reaplicação dos cenários", () => {
    expect(SQL.endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
    expect(readFileSync(join(RAIZ, "scripts/cenarios-banco/rodar.sh"), "utf8")).toContain(NOME);
  });
});
