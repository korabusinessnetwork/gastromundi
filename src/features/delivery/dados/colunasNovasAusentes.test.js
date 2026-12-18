import { describe, it, expect, vi, beforeEach } from "vitest";

// O front sobe para produção a cada push na main, e a 20270203 (que cria
// cartao_tipo e escolhas_texto) é aplicada no Supabase depois, à mão. Neste
// intervalo o painel não pode ficar sem pedido nenhum.
const pedidas = [];
let recusaColunaNova = true;

function consulta(tabela) {
  let campos = "";
  const resposta = () => {
    pedidas.push({ tabela, campos });
    if (recusaColunaNova && /cartao_tipo|escolhas_texto/.test(campos)) {
      return { data: null, error: { code: "42703", message: "column does not exist" } };
    }
    return { data: [{ id: "p1", numero: 7 }], error: null };
  };
  const q = {
    select(c) { campos = c; return q; },
    eq() { return q; },
    or() { return q; },
    order() { return Promise.resolve(resposta()); },
  };
  return q;
}

vi.mock("@/lib/supabase", () => ({ supabase: { from: (t) => consulta(t) } }));

import { listarPedidosDelivery, carregarItensPedido, semColunasNovas } from "./deliveryPedidos";

beforeEach(() => { pedidas.length = 0; recusaColunaNova = true; });

describe("leitura do painel antes da migration 20270203", () => {
  it("lista os pedidos sem as colunas novas quando o banco ainda não as tem", async () => {
    const { data, error } = await listarPedidosDelivery();
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
    expect(pedidas).toHaveLength(2);
    expect(pedidas[1].campos).not.toMatch(/cartao_tipo/);
    expect(pedidas[1].campos).toMatch(/forma_pagamento/);
  });

  it("carrega os itens sem escolhas_texto quando a coluna ainda não existe", async () => {
    const { data, error } = await carregarItensPedido("p1");
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
    expect(pedidas[1].campos).not.toMatch(/escolhas_texto/);
  });

  it("com a migration aplicada, lê uma vez só, com as colunas novas", async () => {
    recusaColunaNova = false;
    await listarPedidosDelivery();
    expect(pedidas).toHaveLength(1);
    expect(pedidas[0].campos).toMatch(/cartao_tipo/);
  });

  it("semColunasNovas tira só as duas colunas novas", () => {
    expect(semColunasNovas("id,cartao_tipo,total,escolhas_texto")).toBe("id,total");
  });
});
