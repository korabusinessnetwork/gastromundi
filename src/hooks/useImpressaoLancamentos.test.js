// @vitest-environment jsdom
//
// O vigia do caixa imprime o que o garçom lança pelo celular. Quando a via
// de produção não sai (impressora sem papel, desligada, Ponte fora), quem
// está no caixa precisa saber, senão o pedido nunca chega na cozinha e
// ninguém percebe. O PDV já avisa no lançamento feito nele; aqui é o mesmo
// aviso para o lançamento que veio do celular.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";

const { imprimirLancamento } = vi.hoisted(() => ({ imprimirLancamento: vi.fn() }));
vi.mock("@/features/impressao/regras/despacho", () => ({ imprimirLancamento }));

import { useImpressaoLancamentos } from "./useImpressaoLancamentos";

let seq = 0;
function comanda(numero) {
  seq += 1;
  return { id: `ped-${seq}`, comanda: String(numero), items: [] };
}
function comLancamento(pedido) {
  return {
    ...pedido,
    items: [...pedido.items, { name: "X-Burger", qty: 1, launched_at: `2026-12-16T20:00:${String(seq).padStart(2, "0")}.000Z` }],
  };
}

/** Monta o vigia com a comanda vazia e depois faz o garçom lançar nela. */
async function lancarDoCelular(pedido, notify) {
  const { rerender } = renderHook((props) => useImpressaoLancamentos(props), {
    initialProps: { ativo: true, loading: false, pending: [pedido], notify },
  });
  const lancado = comLancamento(pedido);
  rerender({ ativo: true, loading: false, pending: [lancado], notify });
  await waitFor(() => expect(imprimirLancamento).toHaveBeenCalledTimes(1));
  return { rerender, lancado };
}

describe("useImpressaoLancamentos, aviso quando o pedido do celular não sai na produção", () => {
  beforeEach(() => {
    imprimirLancamento.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("impressora devolve erro: avisa no caixa com o número da comanda", async () => {
    imprimirLancamento.mockResolvedValue({ error: { message: "Impressora sem papel." }, impresso: true });
    const notify = vi.fn();
    await lancarDoCelular(comanda(12), notify);
    await waitFor(() => expect(notify).toHaveBeenCalledTimes(1));
    const [texto, tipo, opcoes] = notify.mock.calls[0];
    expect(tipo).toBe("err");
    // Fica na tela até o caixa tocar em "Entendi" (decisão do dono, 2026-12-17).
    expect(opcoes).toEqual({ fixo: true });
    expect(texto).toContain("Comanda 12");
    expect(texto).toContain("lançado, mas não saiu na produção");
    expect(texto).not.toContain("—");
  });

  it("impressão lança exceção: avisa e não quebra", async () => {
    imprimirLancamento.mockRejectedValue(new Error("fetch failed"));
    const notify = vi.fn();
    await lancarDoCelular(comanda(7), notify);
    await waitFor(() => expect(notify).toHaveBeenCalledTimes(1));
    expect(notify.mock.calls[0][0]).toContain("Comanda 7");
    expect(notify.mock.calls[0][0]).toContain("Confira a impressora");
    expect(notify.mock.calls[0][1]).toBe("err");
  });

  it("impressão que sai não avisa", async () => {
    imprimirLancamento.mockResolvedValue({ error: null, impresso: true });
    const notify = vi.fn();
    await lancarDoCelular(comanda(3), notify);
    await new Promise((r) => setTimeout(r, 0));
    expect(notify).not.toHaveBeenCalled();
  });

  it("a mesma falha não avisa duas vezes quando a comanda volta pelo realtime", async () => {
    imprimirLancamento.mockResolvedValue({ error: { message: "Impressora desligada." }, impresso: true });
    const notify = vi.fn();
    const { rerender, lancado } = await lancarDoCelular(comanda(5), notify);
    await waitFor(() => expect(notify).toHaveBeenCalledTimes(1));
    // Eco do realtime: o mesmo lançamento chega de novo, em outro array.
    rerender({ ativo: true, loading: false, pending: [{ ...lancado }], notify });
    rerender({ ativo: true, loading: false, pending: [{ ...lancado, total: 10 }], notify });
    await new Promise((r) => setTimeout(r, 0));
    expect(imprimirLancamento).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledTimes(1);
  });
});

// Rodada 235: sair e entrar monta o vigia do zero.
describe("useImpressaoLancamentos, sair e entrar de novo na mesma aba", () => {
  beforeEach(() => {
    imprimirLancamento.mockReset();
    imprimirLancamento.mockResolvedValue({ error: null, impresso: true });
  });
  const abrir = (estabelecimento, pending) => renderHook((p) => useImpressaoLancamentos(p), {
    initialProps: { ativo: true, loading: false, notify: vi.fn(), estabelecimento, pending },
  });
  const respirar = () => new Promise((r) => setTimeout(r, 0));

  it("o que o Palm lançou na troca de turno do caixa ainda sai na cozinha, e só ele", async () => {
    const antiga = comLancamento(comanda(1));
    abrir("loja-1", [antiga]).unmount();

    const lancada = comLancamento(comanda(2));
    abrir("loja-1", [antiga, lancada]);
    await respirar();

    expect(imprimirLancamento.mock.calls.map(([p]) => p.comanda)).toEqual(["2"]);
  });

  it("a primeira abertura de outro estabelecimento não imprime as comandas que já estavam abertas", async () => {
    abrir("loja-2", [comLancamento(comanda(3))]).unmount();
    abrir("loja-3", [comLancamento(comanda(4)), comLancamento(comanda(5))]);
    await respirar();
    expect(imprimirLancamento).not.toHaveBeenCalled();
  });
});
