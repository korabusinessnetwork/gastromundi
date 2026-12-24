import { describe, it, expect, vi, beforeEach } from "vitest";
import { criarPostgrestDeTeste } from "@/test/postgrestDeTeste";

// Segundo ajuste da rodada 291. O id da venda é texto livre no banco, e vai no endereço
// do pedido que lê os itens e os pagamentos. Um id com aspa e parêntese encerrava a
// lista antes da hora, e as outras vendas do lote voltavam sem item e sem pagamento, sem
// erro. Um id enorme fazia o servidor recusar o pedido, e o Fechar Caixa não abria. O
// cliente é o de verdade; de mentira, só o servidor.
const atual = vi.hoisted(() => ({ cliente: null }));
vi.mock("@/lib/supabase", () => ({ get supabase() { return atual.cliente; } }));

import { listarItensDasVendas, listarPagamentosDasVendas } from "./vendas";

const DA_VENDA = "0b6f0b58-7f5e-4f0b-9d83-6f1f0a5f7c11";
const DO_DELIVERY = "dlv_7d0f6a1c2b3e4f5061728394a5b6c7d8";
const NORMAIS = [DA_VENDA, DO_DELIVERY];

let tabelas;
let pedidos;

beforeEach(() => {
  tabelas = { venda_itens: [], venda_pagamentos: [] };
  const rest = criarPostgrestDeTeste(tabelas);
  atual.cliente = rest.cliente;
  pedidos = rest.pedidos;
});

const LEITURAS = [
  ["itens", listarItensDasVendas, "venda_itens"],
  ["pagamentos", listarPagamentosDasVendas, "venda_pagamentos"],
];
const gravar = (ids) => { for (const t of Object.values(tabelas)) t.push(...ids.map((venda_id) => ({ venda_id }))); };
const idsLidos = (resposta) => resposta.data.map((l) => l.venda_id).sort();

describe.each(LEITURAS)("%s das vendas", (_nome, ler, tabela) => {
  it.each([
    ["aspa e parêntese", 'x")'],
    ["o id de outra venda, entre aspas", `"${DA_VENDA}"`],
    ["aspa no meio", 'a"b'],
    ["só uma aspa", '"'],
    ["barra invertida no fim", "x\\"],
    ["barra, aspa e parêntese", 'x\\")'],
    ["vírgula com o id de outra venda", `x,${DA_VENDA}`],
    ["parênteses", "(x)"],
    ["espaços nas pontas", " x "],
    ["quebra de linha", "x\ny"],
    ["por cento e e-comercial", "x%22&y"],
    ["acento", "balcão 1"],
  ])("id com %s: cada linha vem uma vez só, a dela e as das outras", async (_caso, estranho) => {
    // O estranho vem primeiro: com data em 2099, é o primeiro do lote mais recente.
    const ids = [estranho, ...NORMAIS];
    gravar(ids);
    const resposta = await ler(ids);
    expect(resposta.error).toBeNull();
    expect(idsLidos(resposta)).toEqual([...ids].sort());
  });

  it("o id de outra venda entre aspas, em outro lote, não traz a linha dela duas vezes", async () => {
    const muitas = Array.from({ length: 150 }, (_, i) => `v-${i}`);
    const ids = [`"${muitas[149]}"`, ...muitas];
    gravar(ids);
    expect(idsLidos(await ler(ids))).toEqual([...ids].sort());
  });

  it("o id de 200 mil letras fica fora do pedido, e as outras vendas vêm inteiras", async () => {
    const ids = ["x".repeat(200_000), ...NORMAIS];
    gravar(ids);
    const resposta = await ler(ids);
    expect(resposta.error).toBeNull();
    expect(idsLidos(resposta)).toEqual([...NORMAIS].sort());
  });

  it.each([
    ["letra de outro alfabeto, que ocupa nove", "\u6F22".repeat(61)],
    ["aspa, que ocupa seis", '"'.repeat(13)],
  ])("cem ids curtos que crescem no endereço (%s) não passam do limite", async (_caso, comeco) => {
    const ids = [...Array.from({ length: 100 }, (_, i) => comeco + String(i).padStart(3, "0")), ...NORMAIS];
    gravar(ids);
    const resposta = await ler(ids);
    expect(resposta.error).toBeNull();
    expect(idsLidos(resposta)).toEqual([...NORMAIS].sort());
  });

  it("cem ids estranhos do maior tamanho aceito cabem num pedido", async () => {
    const ids = [...Array.from({ length: 100 }, (_, i) => '"'.repeat(10) + String(i).padStart(3, "0")), ...NORMAIS];
    gravar(ids);
    expect(idsLidos(await ler(ids))).toEqual([...ids].sort());
    expect(pedidos).toHaveLength(2);
  });

  it("só com vendas do app, o pedido é um por lote, igual ao de sempre", async () => {
    const ids = [...NORMAIS, ...Array.from({ length: 100 }, (_, i) => `v_${i}`)];
    gravar(ids);
    expect(idsLidos(await ler(ids))).toEqual([...ids].sort());
    expect(pedidos.map((u) => u.pathname.split("/").at(-1))).toEqual([tabela, tabela]);
    expect(pedidos.map((u) => u.searchParams.get("venda_id"))).toEqual([
      `in.(${ids.slice(0, 100).join(",")})`, `in.(${ids.slice(100).join(",")})`,
    ]);
  });

  it("sem venda nenhuma, não pede nada", async () => {
    expect(await ler([])).toEqual({ data: [], error: null });
    expect(pedidos).toEqual([]);
  });
});
