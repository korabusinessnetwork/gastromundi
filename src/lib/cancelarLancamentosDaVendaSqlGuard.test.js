import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";

/**
 * Guard da 20270202 (TD029, rodada 201).
 *
 * Venda cancelada com o login do caixa não cancelava o lançamento dela no
 * Financeiro: o caixa só tem a regra de INSERT em `lancamentos`
 * (`lancamentos_insert_venda_caixa`), e o UPDATE direto do app pegava zero
 * linhas sem erro. A correção é uma função do banco que roda como dono, e por
 * isso passa por cima das regras da tabela: ela mesma tem de refazer cada
 * recorte que as regras faziam (cargo, estabelecimento, mensalidade) e só pode
 * mexer no lançamento de origem venda de uma venda já cancelada.
 *
 * Comportamento real em scripts/cenarios-banco/93-cancelar-lancamentos-da-venda.sql.
 */

const RAIZ = process.cwd();
const NOME = "20270202_cancelar_lancamentos_da_venda";
const CAMINHO = join(RAIZ, "supabase", "migrations", `${NOME}.sql`);
const semComentario = (sql) => sql.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const SQL = existsSync(CAMINHO) ? semComentario(readFileSync(CAMINHO, "utf8").replace(/\r/g, "")) : "";

const ASSINATURA = "public.cancelar_lancamentos_da_venda(p_venda_id text, p_motivo text)";

const corpoDaFuncao = (sql) => {
  const inicio = sql.indexOf(`CREATE OR REPLACE FUNCTION ${ASSINATURA}`);
  if (inicio < 0) return "";
  return sql.slice(inicio, sql.indexOf("$$;", inicio));
};

/** Proíbe as formas do defeito. Devolve a lista de problemas; vazia é correta. */
function problemasDaFuncao(sql) {
  const corpo = corpoDaFuncao(sql);
  if (!corpo) return ["sem a função"];
  const problemas = [];

  if (!/RETURNS integer\s+LANGUAGE plpgsql\s+SECURITY DEFINER\s+SET search_path = public\s+AS \$\$/.test(corpo)) {
    problemas.push("não devolve a contagem, não roda como dono ou não fixa o search_path");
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

  const venda = corpo.match(/FROM public\.vendas v\s+WHERE ([^;]*?)(?:;|\))/)?.[1] ?? "";
  if (!/v\.id = p_venda_id/.test(venda) || !/v\.tenant_id = v_tenant/.test(venda)) {
    problemas.push("não confere que a venda é deste estabelecimento");
  }
  if (!/IF v_cancelada IS NOT TRUE THEN\s+RAISE EXCEPTION/.test(corpo)) {
    problemas.push("cancela o lançamento de venda que não foi cancelada");
  }

  const update = corpo.match(/UPDATE public\.lancamentos l\s+SET([\s\S]*?)WHERE([\s\S]*?);/);
  if (!update) return [...problemas, "sem o UPDATE dos lançamentos"];
  const [, campos, filtro] = update;
  for (const campo of ["status = 'cancelado'", "cancelado_por = v_quem", "cancelado_em = now()", "motivo_cancelamento = p_motivo"]) {
    if (!campos.includes(campo)) problemas.push(`não grava ${campo.split(" ")[0]}`);
  }
  if (!/l\.venda_id = p_venda_id/.test(filtro)) problemas.push("não se limita à venda pedida");
  if (!/l\.origem = 'venda'/.test(filtro)) problemas.push("cancela lançamento que não é de venda");
  if (!/l\.tenant_id = v_tenant/.test(filtro)) problemas.push("cancela lançamento de outro estabelecimento");
  if (!/l\.status <> 'cancelado'/.test(filtro)) problemas.push("regrava quem cancelou o lançamento já cancelado");

  if (corpo.indexOf("UPDATE public.lancamentos") < corpo.indexOf("NOT IN (")) {
    problemas.push("altera antes de conferir o cargo");
  }
  if (!/GET DIAGNOSTICS v_total = ROW_COUNT;\s+RETURN v_total;/.test(corpo)) problemas.push("não devolve quantos cancelou");
  return problemas;
}

describe(`cancelar os lançamentos da venda pelo banco (${NOME})`, () => {
  it("a migration existe", () => {
    expect(SQL).not.toBe("");
  });

  it("a função confere cargo, estabelecimento, mensalidade e venda cancelada, e só cancela o lançamento de venda", () => {
    expect(problemasDaFuncao(SQL)).toEqual([]);
  });

  it("a conferência pega o garçom na lista de cargos (prova da regex)", () => {
    const comGarcom = SQL.replace("NOT IN ('caixa', 'gerente', 'admin')", "NOT IN ('garcom', 'caixa', 'gerente', 'admin')");
    expect(comGarcom).not.toBe(SQL);
    expect(problemasDaFuncao(comGarcom)).toEqual(["não recusa quem não é caixa, gerente ou admin"]);
  });

  it("a conferência pega o UPDATE sem o recorte de origem e de estabelecimento (prova da regex)", () => {
    const solto = SQL.replace(/\s+AND l\.origem = 'venda'/, "").replace(/\s+AND l\.tenant_id = v_tenant/, "");
    expect(solto).not.toBe(SQL);
    expect(problemasDaFuncao(solto)).toEqual([
      "cancela lançamento que não é de venda",
      "cancela lançamento de outro estabelecimento",
    ]);
  });

  it("a conferência pega a função que não exige a venda cancelada (prova da regex)", () => {
    const semVendaCancelada = SQL.replace(/IF v_cancelada IS NOT TRUE THEN\s+RAISE EXCEPTION '[^']+'\s+USING ERRCODE = '\w+';\s+END IF;/, "");
    expect(semVendaCancelada).not.toBe(SQL);
    expect(problemasDaFuncao(semVendaCancelada)).toEqual(["cancela o lançamento de venda que não foi cancelada"]);
  });

  it("a conferência pega a função sem a guarda da mensalidade (prova da regex)", () => {
    const semMensalidade = SQL.replace(/IF public\.assinatura_ativa\(v_tenant\) IS NOT TRUE THEN/, "IF false THEN");
    expect(semMensalidade).not.toBe(SQL);
    expect(problemasDaFuncao(semMensalidade)).toEqual(["passa por cima do bloqueio da mensalidade"]);
  });

  it("não abre a tabela para o caixa: nenhuma regra nem permissão de tabela nova", () => {
    expect(SQL).not.toMatch(/CREATE POLICY/i);
    expect(SQL).not.toMatch(/GRANT\s+[\w, ]+\s+ON\s+(TABLE\s+)?public\.lancamentos/i);
  });

  it("só quem está logado chama a função", () => {
    expect(SQL).toContain("REVOKE ALL ON FUNCTION public.cancelar_lancamentos_da_venda(text, text) FROM PUBLIC, anon;");
    expect(SQL).toContain("GRANT EXECUTE ON FUNCTION public.cancelar_lancamentos_da_venda(text, text) TO authenticated;");
  });

  it("avisa o vigia do banco", () => {
    expect(SQL.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
  });
});
