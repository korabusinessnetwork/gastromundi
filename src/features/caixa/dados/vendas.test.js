import { describe, it, expect, vi, beforeEach } from "vitest";

// Leitura das vendas com a composição do item (TD038, rodada 206). O client é
// o mock do projeto, para o teste rodar sem rede.
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

import { buscarVendaCompleta, listarItensDasVendas, existeAlgumaVenda } from "./vendas";
import { supabase } from "@/lib/supabase";

const COMPOSICAO = {
  produtos: [{ id: 102, quantidade: 2, nome: "Refrigerante" }],
  escolhas: [{ produtoId: 103, qtd: 1, nome: "Cheddar" }],
};
const ITEM_COM_COMBO = { venda_id: "v-1", product_id: 101, nome: "Combo Casal", preco: 50, qtd: 1, composicao: COMPOSICAO };
const ITEM_SEM_COLUNA = { venda_id: "v-1", product_id: 101, nome: "Combo Casal", preco: 50, qtd: 1 };

/** Colunas pedidas em cada leitura de `venda_itens`, na ordem. */
const leiturasDeItens = () => supabase.calls
  .filter((c) => c.table === "venda_itens" && c.method === "select")
  .map((c) => c.args[0]);

/**
 * Banco sem a 20270206: pedir a coluna nova é recusado com `erro`; sem ela, a
 * leitura volta como antes.
 */
function semAColunaNova(erro) {
  supabase.setTableHandler("venda_itens", ({ method, args }) => {
    if (method !== "select") return undefined;
    return String(args[0]).includes("composicao")
      ? { data: null, error: erro }
      : { data: [ITEM_SEM_COLUNA], error: null };
  });
}

const ERRO_DO_POSTGRES = { code: "42703", message: "column venda_itens.composicao does not exist" };
const ERRO_DO_POSTGREST = { code: "PGRST204", message: "Could not find the 'composicao' column of 'venda_itens' in the schema cache" };

beforeEach(() => {
  supabase.reset();
  vi.clearAllMocks();
  supabase.setTableResult("vendas", { data: { id: "v-1", total: 50, at: "2026-12-18T12:00:00.000Z" }, error: null });
  supabase.setTableResult("venda_pagamentos", { data: [], error: null });
});

describe("buscarVendaCompleta, a venda que o tempo real relê (TD038)", () => {
  it("pede a composição do item e devolve o combo com os produtos e as escolhas", async () => {
    supabase.setTableResult("venda_itens", { data: [ITEM_COM_COMBO], error: null });

    const { data, error } = await buscarVendaCompleta("v-1");

    expect(error).toBeNull();
    expect(leiturasDeItens()).toEqual([expect.stringMatching(/(^|,)composicao(,|$)/)]);
    expect(data.items[0].combo).toEqual(COMPOSICAO);
  });

  it.each([["42703", ERRO_DO_POSTGRES], ["PGRST204", ERRO_DO_POSTGREST]])(
    "banco sem a 20270206 (%s): relê sem a coluna nova e a venda chega, só com o principal",
    async (_codigo, erro) => {
      semAColunaNova(erro);

      const { data, error } = await buscarVendaCompleta("v-1");

      expect(error).toBeNull();
      // Rodada 215: a primeira leitura pede também quem autorizou (20270217),
      // a segunda só a composição, e a última as colunas de antes.
      expect(leiturasDeItens()).toHaveLength(3);
      expect(leiturasDeItens().at(-1)).not.toContain("composicao");
      expect(data.items).toEqual([expect.objectContaining({ id: 101, name: "Combo Casal" })]);
      expect(data.items[0]).not.toHaveProperty("combo");
    },
  );

  it("outro erro não é confundido com a coluna faltando: volta o erro, sem segunda leitura", async () => {
    supabase.setTableError("venda_itens", { code: "42501", message: "permission denied" });

    const { data, error } = await buscarVendaCompleta("v-1");

    expect(data).toBeNull();
    expect(error).toMatchObject({ code: "42501" });
    expect(leiturasDeItens()).toHaveLength(1);
  });
});

describe("listarItensDasVendas, a carga do caixa (TD038)", () => {
  it("pede a composição do item", async () => {
    supabase.setTableResult("venda_itens", { data: [ITEM_COM_COMBO], error: null });

    const { data, error } = await listarItensDasVendas(["v-1"]);

    expect(error).toBeNull();
    expect(data).toEqual([ITEM_COM_COMBO]);
    expect(leiturasDeItens()).toEqual([expect.stringMatching(/(^|,)composicao(,|$)/)]);
  });

  it.each([["42703", ERRO_DO_POSTGRES], ["PGRST204", ERRO_DO_POSTGREST]])(
    "banco sem a 20270206 (%s): relê sem a coluna nova, e a carga não quebra",
    async (_codigo, erro) => {
      semAColunaNova(erro);

      const { data, error } = await listarItensDasVendas(["v-1"]);

      expect(error).toBeNull();
      expect(data).toEqual([ITEM_SEM_COLUNA]);
      expect(leiturasDeItens().at(-1)).not.toContain("composicao");
    },
  );
});

// TD041 (rodada 215): o item cancelado da venda volta com quem autorizou
// (venda_itens.cancelamento_autorizado_por, migration 20270217).
describe("quem autorizou o item cancelado, na leitura (TD041)", () => {
  const CANCELADO = {
    venda_id: "v-1", product_id: 2, nome: "Batata", preco: 20, qtd: 1, cancelado: true,
    motivo_cancelamento: "cliente desistiu", cancelado_por: "Carla", composicao: null, cancelamento_autorizado_por: "Gil Gerente",
  };
  const { cancelamento_autorizado_por: _semColuna, ...CANCELADO_ANTES } = CANCELADO;

  /** Banco sem a 20270217: pedir a coluna nova é recusado; sem ela, a composição continua vindo. */
  function semQuemAutorizou(erro) {
    supabase.setTableHandler("venda_itens", ({ method, args }) => {
      if (method !== "select") return undefined;
      return String(args[0]).includes("cancelamento_autorizado_por")
        ? { data: null, error: erro }
        : { data: [CANCELADO_ANTES], error: null };
    });
  }

  it("a carga pede quem autorizou junto com a composição", async () => {
    supabase.setTableResult("venda_itens", { data: [CANCELADO], error: null });

    const { error } = await listarItensDasVendas(["v-1"]);

    expect(error).toBeNull();
    expect(leiturasDeItens()).toEqual([expect.stringMatching(/(^|,)cancelamento_autorizado_por(,|$)/)]);
    expect(leiturasDeItens()[0]).toMatch(/(^|,)composicao(,|$)/);
  });

  it("a venda relida mostra quem autorizou o item cancelado", async () => {
    supabase.setTableResult("venda_itens", { data: [CANCELADO], error: null });

    const { data } = await buscarVendaCompleta("v-1");

    expect(data.items[0]).toMatchObject({ name: "Batata", cancelado: true, canceladoPor: "Carla", autorizadoPor: "Gil Gerente" });
  });

  it.each([["42703", { code: "42703", message: "column venda_itens.cancelamento_autorizado_por does not exist" }],
    ["PGRST204", { code: "PGRST204", message: "Could not find the 'cancelamento_autorizado_por' column of 'venda_itens' in the schema cache" }]])(
    "banco sem a 20270217 (%s): relê sem quem autorizou, mantém a composição e a carga não quebra",
    async (_codigo, erro) => {
      semQuemAutorizou(erro);

      const { data, error } = await listarItensDasVendas(["v-1"]);

      expect(error).toBeNull();
      expect(data).toEqual([CANCELADO_ANTES]);
      expect(leiturasDeItens()).toHaveLength(2);
      expect(leiturasDeItens()[1]).not.toContain("cancelamento_autorizado_por");
      expect(leiturasDeItens()[1]).toMatch(/(^|,)composicao(,|$)/);
    },
  );
});

// Rodada 234: os Primeiros passos perguntam se o estabelecimento já vendeu
// alguma vez, e não só nos 90 dias que o app carrega.
describe("existeAlgumaVenda, a pergunta leve", () => {
  const chamadas = () => supabase.calls.filter((c) => c.table === "vendas");

  it("lê no máximo uma linha, só o id, sem recorte de data", async () => {
    supabase.setTableResult("vendas", { data: [{ id: "v-antiga" }], error: null });

    expect(await existeAlgumaVenda()).toEqual({ data: true, error: null });

    expect(chamadas().map((c) => [c.method, ...c.args])).toEqual([["select", "id"], ["limit", 1]]);
  });

  it("nenhuma venda: falso, com certeza", async () => {
    supabase.setTableResult("vendas", { data: [], error: null });
    expect(await existeAlgumaVenda()).toEqual({ data: false, error: null });
  });

  it("leitura que falhou não vira nenhuma venda", async () => {
    supabase.setTableError("vendas", { message: "Failed to fetch" });
    expect(await existeAlgumaVenda()).toEqual({ data: null, error: { message: "Failed to fetch" } });
  });

  it("resposta sem a lista também não é certeza", async () => {
    supabase.setTableResult("vendas", { data: null, error: null });
    expect((await existeAlgumaVenda()).data).toBeNull();
  });
});
