// Guarda da 20270312 (rodada 252): pedir a conta pelo celular do garçom.
//
// Não há Postgres no CI: aqui se confere o TEXTO. O comportamento está provado
// em scripts/cenarios-banco/142-pedir-a-conta.sql.
//
// Rodada 301 (20270421): a leitura da comanda e a gravação do pedido saíram da
// pedir_conta para a registrar_pedido_de_conta, que o cliente na mesa também usa. As
// cobranças abaixo acompanham o corpo para onde ele foi.
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { MIGRATIONS_DIR, migracoes } from "@/test/migracoes";
import { ROLES } from "@/constants/roles";
import { RECUSA_DA_MENSALIDADE_NO_BANCO } from "@/features/caixa/regras/avisosDoCancelamento";

const NOME = "20270312_pedir_a_conta";
const ler = (arquivo) => readFileSync(join(MIGRATIONS_DIR, arquivo), "utf8").replace(/\r/g, "").replace(/--.*$/gm, "");
const SQL_INTEIRO = readFileSync(join(MIGRATIONS_DIR, `${NOME}.sql`), "utf8");
const SQL = ler(`${NOME}.sql`);
const DAQUI_EM_DIANTE = migracoes().filter((f) => f >= `${NOME}.sql`);

/** O corpo da função na ÚLTIMA migration que a define. */
function corpoVigente(nome) {
  const marca = `CREATE OR REPLACE FUNCTION public.${nome}(`;
  const sql = ler(migracoes().filter((f) => ler(f).includes(marca)).at(-1));
  const inicio = sql.lastIndexOf(marca);
  return sql.slice(inicio, sql.indexOf("\n$$;", inicio) + 4);
}

describe("a tabela dos pedidos de conta", () => {
  it("a migration existe e termina avisando o vigia", () => {
    expect(migracoes()).toContain(`${NOME}.sql`);
    expect(SQL_INTEIRO.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
  });

  it("nasce com RLS, leitura para quem está logado, a RESTRICTIVE do estabelecimento e a da mensalidade", () => {
    expect(SQL).toMatch(/ALTER TABLE public\.pedidos_de_conta ENABLE ROW LEVEL SECURITY;/);
    expect(SQL).toMatch(/pedidos_de_conta_tenant_isolation ON public\.pedidos_de_conta AS RESTRICTIVE FOR ALL\s+USING \(tenant_id = public\.tenant_atual_id\(\)\)\s+WITH CHECK \(tenant_id = public\.tenant_atual_id\(\)\);/);
    expect(SQL).toMatch(/pedidos_de_conta_assinatura ON public\.pedidos_de_conta AS RESTRICTIVE FOR ALL\s+USING \(public\.assinatura_atual_ativa\(\)\)\s+WITH CHECK \(public\.assinatura_atual_ativa\(\)\);/);
    expect(SQL).toMatch(/pedidos_de_conta_select_auth ON public\.pedidos_de_conta FOR SELECT/);
    expect(SQL.match(/CREATE POLICY/g)).toHaveLength(3);
  });

  it("o app só lê: nenhuma permissão nem regra de escrita", () => {
    expect(SQL).toMatch(/REVOKE ALL ON public\.pedidos_de_conta FROM PUBLIC, anon, authenticated, service_role;/);
    expect(SQL.match(/GRANT [A-Z, ]+ ON public\.pedidos_de_conta[^;]*;/g)).toEqual(["GRANT SELECT ON public.pedidos_de_conta TO authenticated;"]);
  });

  it("chega aos outros aparelhos nos dois modos do tempo real, com um pedido aberto por comanda", () => {
    expect(SQL).toMatch(/CREATE TRIGGER gm_transmitir AFTER INSERT OR UPDATE OR DELETE ON public\.pedidos_de_conta/);
    expect(SQL).toMatch(/ALTER PUBLICATION supabase_realtime ADD TABLE public\.pedidos_de_conta;/);
    expect(SQL).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS pedidos_de_conta_um_aberto_idx\s+ON public\.pedidos_de_conta \(tenant_id, comanda_id\) WHERE encerrado_em IS NULL;/);
  });
});

// Ajuste da revisão: a folha do celular diz como terminou o último pedido.
describe("como terminou o último pedido", () => {
  it("a leitura da folha tem índice: a tabela não tem limpeza, e a folha abre centenas de vezes por turno", () => {
    expect(SQL).toMatch(/CREATE INDEX IF NOT EXISTS pedidos_de_conta_encerrados_idx\s+ON public\.pedidos_de_conta \(tenant_id, comanda_id, encerrado_em DESC\) WHERE encerrado_em IS NOT NULL;/);
  });

  it("a resposta das funções traz o desfecho gravado, e não o que o aparelho pediu", () => {
    expect(corpoVigente("pedido_de_conta_json")).toMatch(/'desfecho',\s+p\.desfecho/);
    expect(corpoVigente("encerrar_pedido_de_conta")).toMatch(/RETURN public\.pedido_de_conta_json\(v_pedido\);/);
  });
});

describe("o pagamento não depende do pedido de conta", () => {
  it("a comanda não é gravada, travada nem ligada por chave estrangeira ou gatilho", () => {
    expect(SQL).not.toMatch(/(UPDATE|INSERT INTO|DELETE FROM|ALTER TABLE)\s+(ONLY\s+)?public\.(pending|sales|vendas|venda_itens|venda_pagamentos)\b/);
    expect(SQL).not.toMatch(/REFERENCES public\.pending/);
    expect(SQL).not.toMatch(/CREATE TRIGGER \w+[^;]*ON public\.pending/);
    const pedir = corpoVigente("registrar_pedido_de_conta");
    const leitura = pedir.slice(pedir.indexOf("INTO v_items, v_autor"), pedir.indexOf("IF NOT FOUND"));
    expect(leitura).toContain("FROM public.pending c");
    expect(leitura).not.toMatch(/FOR (NO KEY )?(UPDATE|SHARE)|FOR KEY SHARE/);
  });

  it("nenhuma migration daqui em diante pendura o pedido de conta na saída da comanda", () => {
    for (const f of DAQUI_EM_DIANTE) {
      const sql = ler(f);
      const gatilhos = [...sql.matchAll(/CREATE TRIGGER \w+[^;]*ON public\.pending\b[^;]*EXECUTE FUNCTION public\.(\w+)/g)].map((m) => m[1]);
      for (const nome of gatilhos) expect(corpoVigente(nome)).not.toMatch(/pedidos_de_conta/);
    }
  });

  it("as funções só gravam nos pedidos de conta", () => {
    expect(corpoVigente("pedir_conta")).not.toMatch(/(?:UPDATE|INSERT INTO|DELETE FROM)\s/);
    for (const nome of ["registrar_pedido_de_conta", "encerrar_pedido_de_conta"]) {
      const gravacoes = [...corpoVigente(nome).matchAll(/(?:UPDATE|INSERT INTO|DELETE FROM)\s+public\.(\w+)/g)].map((m) => m[1]);
      expect(new Set(gravacoes)).toEqual(new Set(["pedidos_de_conta"]));
    }
  });
});

describe("quem pode", () => {
  const QUEM = corpoVigente("conta_quem_pede");

  it("toda função SECURITY DEFINER tem search_path fixo, e o app só chama as duas portas", () => {
    const blocos = SQL.split("CREATE OR REPLACE FUNCTION").slice(1);
    expect(blocos).toHaveLength(4);
    for (const bloco of blocos) expect(bloco.slice(0, bloco.indexOf("AS $$"))).toMatch(/SET search_path = public/);
    for (const nome of ["conta_quem_pede", "pedir_conta", "encerrar_pedido_de_conta"]) {
      expect(corpoVigente(nome)).toMatch(/SECURITY DEFINER/);
    }
    expect(SQL.match(/GRANT EXECUTE[^;]*;/g)).toEqual([
      "GRANT EXECUTE ON FUNCTION public.pedir_conta(text) TO authenticated;",
      "GRANT EXECUTE ON FUNCTION public.encerrar_pedido_de_conta(uuid, text) TO authenticated;",
    ]);
    expect(SQL).toMatch(/REVOKE ALL ON FUNCTION public\.conta_quem_pede\(\) FROM PUBLIC, anon, authenticated, service_role;/);
    expect(SQL).toMatch(/REVOKE ALL ON FUNCTION public\.pedir_conta\(text\) FROM PUBLIC, anon, service_role;/);
    expect(SQL).toMatch(/REVOKE ALL ON FUNCTION public\.encerrar_pedido_de_conta\(uuid, text\) FROM PUBLIC, anon, service_role;/);
  });

  it("é a permissão efetiva: a do funcionário, senão a do cargo, senão o padrão do app", () => {
    for (const chave of ["palm", "pdv"]) {
      const pessoa = QUEM.indexOf(`v_pessoa ? '${chave}'`);
      expect(pessoa).toBeGreaterThan(0);
      expect(QUEM.indexOf(`v_matriz ? '${chave}'`)).toBeGreaterThan(pessoa);
    }
    // O padrão do banco: Palm nos quatro, Frente de Caixa em todos menos o
    // garçom. Se o app mudar um deles, este teste acusa.
    expect(Object.fromEntries(Object.entries(ROLES).map(([k, r]) => [k, [r.permissions.palm, r.permissions.pdv]])))
      .toEqual({ garcom: [true, false], caixa: [true, true], gerente: [true, true], admin: [true, true] });
    expect(QUEM).toMatch(/ELSE v_cargo <> 'garcom'/);
    expect(QUEM).toMatch(/IF \(v_palm OR no_caixa\) IS NOT TRUE THEN/);
  });

  it("só cadastro ativo deste estabelecimento, com a mensalidade em dia e a frase que o app reconhece", () => {
    expect(QUEM).toMatch(/u\.auth_id = auth\.uid\(\)\s+AND u\.tenant_id = v_tenant\s+AND u\.active IS TRUE/);
    expect(QUEM).toMatch(/IF public\.assinatura_ativa\(v_tenant\) IS NOT TRUE THEN/);
    expect(QUEM).toContain(RECUSA_DA_MENSALIDADE_NO_BANCO);
  });

  it("as duas portas conferem quem é antes de tudo e recortam o estabelecimento em cada leitura e gravação", () => {
    const porta = corpoVigente("pedir_conta");
    const pedir = corpoVigente("registrar_pedido_de_conta");
    const encerrar = corpoVigente("encerrar_pedido_de_conta");
    // A porta da equipe confere quem é, e só então registra, no estabelecimento do login.
    expect(porta.indexOf("public.conta_quem_pede()")).toBeGreaterThan(0);
    expect(porta.indexOf("public.conta_quem_pede()")).toBeLessThan(porta.indexOf("public.registrar_pedido_de_conta("));
    expect(porta).toMatch(/public\.registrar_pedido_de_conta\(public\.tenant_atual_id\(\), p_comanda_id, 'equipe', v_quem\.nome, v_quem\.id\)/);
    expect(encerrar.indexOf("public.conta_quem_pede()")).toBeLessThan(encerrar.indexOf("UPDATE public.pedidos_de_conta"));
    expect(pedir).toMatch(/WHERE c\.id = p_comanda_id\s+AND c\.tenant_id = p_tenant/);
    expect(pedir).toMatch(/WHERE x\.tenant_id = p_tenant/);
    expect(pedir).toMatch(/WHERE p\.tenant_id = p_tenant\s+AND p\.comanda_id = p_comanda_id/);
    expect(encerrar.match(/WHERE p\.id = p_pedido_id\s+AND p\.tenant_id = v_tenant/g)).toHaveLength(2);
    expect(encerrar).toMatch(/IF p_desfecho = 'entregue' AND v_quem\.no_caixa IS NOT TRUE THEN/);
  });
});
