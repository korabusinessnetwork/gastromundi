import { describe, it, expect, vi, beforeEach } from "vitest";

// O front sobe para produção a cada push na main, e a 20270204 (que cria
// cartao_tipo e escolhas_texto) é aplicada no Supabase depois, à mão. Neste
// intervalo o painel não pode ficar sem pedido nenhum.
const pedidas = [];
let recusaColunaNova = true;
// A 20270420 (o pedido agendado) é aplicada depois da 20270204: o banco de hoje,
// com o app novo, tem cartao_tipo e ainda não tem agendado_para.
let recusaAgendado = false;

function consulta(tabela) {
  let campos = "";
  const resposta = () => {
    pedidas.push({ tabela, campos });
    if ((recusaColunaNova && /cartao_tipo|escolhas_texto/.test(campos)) || (recusaAgendado && /agendado_para|comecar_em/.test(campos))) {
      return { data: null, error: { code: "42703", message: "column does not exist" } };
    }
    return { data: [{ id: "p1", numero: 7 }], error: null };
  };
  const q = {
    select(c) { campos = c; return q; },
    eq() { return q; },
    or() { return q; },
    neq() { return q; },
    // A resposta só sai quando alguém espera por ela, como no supabase-js: o
    // cabeçalho com o token entra depois do order().
    order() { return q; },
    setHeader() { return q; },
    then(ok, falhou) { return Promise.resolve(resposta()).then(ok, falhou); },
  };
  return q;
}

// A leitura do aviso do Caixa vai com a sessão conferida (rodada 300, ajuste 2).
vi.mock("@/lib/supabase", async () => {
  const { TOKEN_DE_TESTE } = await import("@/test/sessaoDeTeste");
  return { supabase: { from: (t) => consulta(t), auth: { getSession: async () => ({ data: { session: { access_token: TOKEN_DE_TESTE } } }) } } };
});

import { TENANT_DE_TESTE } from "@/test/sessaoDeTeste";
import { listarPedidosAgendados, listarPedidosDelivery, carregarItensPedido, semColunasNovas } from "./deliveryPedidos";

beforeEach(() => { pedidas.length = 0; recusaColunaNova = true; recusaAgendado = true; });

describe("leitura do painel antes da migration 20270204", () => {
  it("lista os pedidos sem as colunas novas quando o banco ainda não as tem", async () => {
    const { data, error } = await listarPedidosDelivery();
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
    expect(pedidas).toHaveLength(3);
    expect(pedidas[2].campos).not.toMatch(/cartao_tipo|agendado_para|comecar_em/);
    expect(pedidas[2].campos).toMatch(/forma_pagamento/);
  });

  it("carrega os itens sem escolhas_texto quando a coluna ainda não existe", async () => {
    const { data, error } = await carregarItensPedido("p1");
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
    expect(pedidas[1].campos).not.toMatch(/escolhas_texto/);
  });

  it("antes da 20270420, perde só as colunas do agendado: o crédito ou débito continua no cartão", async () => {
    recusaColunaNova = false;
    const { data, error } = await listarPedidosDelivery();
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
    expect(pedidas).toHaveLength(2);
    expect(pedidas[1].campos).not.toMatch(/agendado_para|comecar_em/);
    expect(pedidas[1].campos).toMatch(/cartao_tipo/);
  });

  it("antes da 20270420 o aviso do Caixa não tem o que mostrar: uma leitura, nenhum pedido e nenhum erro", async () => {
    await expect(listarPedidosAgendados(TENANT_DE_TESTE)).resolves.toEqual({ data: [], error: null });
    expect(pedidas).toHaveLength(1);
  });

  it("com as migrations aplicadas, lê uma vez só, com as colunas novas", async () => {
    recusaColunaNova = false;
    recusaAgendado = false;
    await listarPedidosDelivery();
    expect(pedidas).toHaveLength(1);
    expect(pedidas[0].campos).toMatch(/cartao_tipo/);
    expect(pedidas[0].campos).toMatch(/agendado_para,comecar_em/);
  });

  it("semColunasNovas tira só as colunas pedidas", () => {
    expect(semColunasNovas("id,cartao_tipo,total,escolhas_texto", ["cartao_tipo", "escolhas_texto"])).toBe("id,total");
  });
});
