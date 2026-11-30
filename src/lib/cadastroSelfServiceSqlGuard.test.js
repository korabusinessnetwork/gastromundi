import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

/**
 * Guard da 20261224 (cadastro sozinho). Não há Postgres no CI: o que se
 * confere é o TEXTO da migration, nos pontos em que um descuido entrega um
 * estabelecimento de graça ou cria dois para o mesmo pagamento.
 */
const SQL = readFileSync(join(__dirname, "../../supabase/migrations/20261224_cadastro_self_service.sql"), "utf8")
  .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

function corpo(funcao) {
  const inicio = SQL.indexOf(`CREATE OR REPLACE FUNCTION public.${funcao}(`);
  expect(inicio, `função ${funcao} não encontrada`).toBeGreaterThan(-1);
  const fim = SQL.indexOf("$$;", inicio);
  return SQL.slice(inicio, fim);
}

describe("20261224_cadastro_self_service", () => {
  it("liga a RLS da tabela e só deixa ler a própria linha", () => {
    expect(SQL).toContain("ALTER TABLE public.cadastros_self_service ENABLE ROW LEVEL SECURITY");
    expect(SQL).toMatch(/FOR SELECT TO authenticated\s+USING \(auth_id = auth\.uid\(\) OR public\.is_super_admin\(\)\)/);
    expect(SQL).not.toMatch(/ON public\.cadastros_self_service\s+FOR (INSERT|UPDATE|DELETE|ALL)/);
    expect(SQL).toContain("REVOKE ALL ON public.cadastros_self_service FROM anon");
  });

  it("uma conta, uma cobrança e um estabelecimento por cadastro", () => {
    expect(SQL).toMatch(/auth_id\s+uuid\s+NOT NULL UNIQUE/);
    expect(SQL).toMatch(/tenant_id\s+uuid\s+UNIQUE REFERENCES public\.tenants/);
    expect(SQL).toContain("UNIQUE (provedor, cobranca_id)");
  });

  for (const funcao of ["criar_estabelecimento_do_cadastro", "concluir_cadastro_self_service"]) {
    it(`${funcao} é só do service role, nas duas trancas`, () => {
      const c = corpo(funcao);
      expect(c).toContain("SECURITY DEFINER");
      expect(c).toMatch(/SET search_path = public/);
      expect(c).toContain("coalesce(auth.role(), '') <> 'service_role'");
      expect(SQL).toMatch(new RegExp(`REVOKE EXECUTE ON FUNCTION public\\.${funcao}\\([^)]*\\) FROM PUBLIC, anon, authenticated;`));
      expect(SQL).toMatch(new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${funcao}\\([^)]*\\) TO service_role;`));
    });

    it(`${funcao} trava a linha do cadastro antes de decidir`, () => {
      const c = corpo(funcao);
      const trava = c.indexOf("FOR UPDATE");
      expect(trava).toBeGreaterThan(-1);
      expect(trava).toBeLessThan(c.search(/\bRETURN\b/));
    });
  }

  it("criar o estabelecimento é idempotente e exige pagamento confirmado", () => {
    const c = corpo("criar_estabelecimento_do_cadastro");
    const jaTem = c.indexOf("IF v_cadastro.tenant_id IS NOT NULL THEN");
    const exigePago = c.indexOf("IF v_cadastro.situacao <> 'pago' THEN");
    const cria = c.indexOf("public.provisionar_tenant(");
    expect(jaTem).toBeGreaterThan(-1);
    expect(exigePago).toBeGreaterThan(jaTem);
    expect(cria).toBeGreaterThan(exigePago);
    // O tenant_id é gravado na mesma função (mesma transação) que cria.
    expect(c.indexOf("SET tenant_id = v_tenant.id")).toBeGreaterThan(cria);
  });

  it("a elevação para plataforma vale só na transação e é desfeita logo depois", () => {
    const c = corpo("criar_estabelecimento_do_cadastro");
    const chamadas = c.match(/set_config\(\s*'request\.jwt\.claims',[\s\S]*?true\)/g) ?? [];
    expect(chamadas).toHaveLength(2);
    expect(c.indexOf("PERFORM set_config('request.jwt.claims', v_claims::text, true)")).toBeGreaterThan(c.indexOf("public.provisionar_tenant("));
  });

  it("concluir de novo não registra outro pagamento", () => {
    const c = corpo("concluir_cadastro_self_service");
    expect(c.indexOf("IF v_cadastro.situacao = 'pronto' THEN")).toBeLessThan(c.indexOf("INSERT INTO public.assinaturas_pagamentos"));
  });

  it("endereco_disponivel é público mas não escreve nada", () => {
    const c = corpo("endereco_disponivel");
    expect(c).toContain("STABLE");
    expect(c).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/);
    expect(SQL).toContain("GRANT EXECUTE ON FUNCTION public.endereco_disponivel(text) TO anon, authenticated, service_role;");
  });
});
