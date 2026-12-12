import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

// X-09 (opção b, LGPD): o garçom só lê, cadastra ou edita cliente se o
// estabelecimento liberou "Clientes" para ele; o endereço da entrega sai da
// observação da comanda.
const SQL = readFileSync(join(__dirname, "../../supabase/migrations/20270117_cliente_so_para_quem_pode.sql"), "utf8")
  .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

describe("Cadastro de cliente só para quem pode (20270117)", () => {
  it("pode_ver_clientes: outros papéis seguem, garçom depende da permissão, padrão é não", () => {
    expect(SQL).toMatch(/IF v_papel IS DISTINCT FROM 'garcom' THEN\s+RETURN true;/);
    expect(SQL).toMatch(/FROM public\.users u\s+WHERE u\.auth_id = auth\.uid\(\) AND u\.tenant_id = public\.tenant_atual_id\(\)/);
    expect(SQL).toMatch(/FROM public\.role_permissions r\s+WHERE r\.tenant_id = public\.tenant_atual_id\(\) AND r\.role = 'garcom'/);
    expect(SQL).toMatch(/RETURN coalesce\(v_cargo = 'true', false\);/);
    expect(SQL).toMatch(/STABLE\s+SECURITY DEFINER\s+SET search_path = public/);
    expect(SQL).toMatch(/REVOKE ALL ON FUNCTION public\.pode_ver_clientes\(\) FROM PUBLIC, anon;/);
  });

  it("ler, cadastrar e editar cliente passam pela permissão", () => {
    expect(SQL).toMatch(/CREATE POLICY clientes_select_auth ON public\.clientes FOR SELECT\s+USING \(auth\.role\(\) = 'authenticated' AND public\.pode_ver_clientes\(\)\);/);
    const insert = SQL.slice(SQL.indexOf("CREATE POLICY clientes_insert_update_operacional"), SQL.indexOf("DROP POLICY IF EXISTS clientes_update_operacional"));
    expect(insert).toMatch(/AND public\.pode_ver_clientes\(\)/);
    const update = SQL.slice(SQL.indexOf("CREATE POLICY clientes_update_operacional"), SQL.indexOf("CREATE OR REPLACE FUNCTION public.criar_pedido_delivery"));
    expect((update.match(/AND public\.pode_ver_clientes\(\)/g) ?? []).length).toBe(2);
  });

  it("o endereço da entrega não vai mais para a observação da comanda", () => {
    const insertPending = SQL.slice(SQL.indexOf("INSERT INTO public.pending ("), SQL.indexOf("RETURN jsonb_build_object("));
    expect(insertPending).toMatch(/concat_ws\(' · ',/);
    expect(insertPending).not.toMatch(/'entrega' ->> 'endereco'/);
  });

  it("o pedido do delivery continua aberto ao cardápio público", () => {
    expect(SQL).toMatch(/GRANT EXECUTE ON FUNCTION public\.criar_pedido_delivery\(text, jsonb\) TO anon, authenticated, service_role;/);
  });
});
