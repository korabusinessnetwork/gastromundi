// @vitest-environment jsdom
// Rodada 342, ajuste 2 da revisão. A exclusão da comanda paga que o banco recusou ao garçom fica parada na
// fila, e alguém tem de soltá-la. O caminho inteiro está em exclusaoQueEsperou.test.jsx; aqui, quem solta e
// quando, com a fila de verdade.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";

const hidratacao = vi.hoisted(() => ({ ouvintes: new Set() }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/lib/offline/filaApp", async () => {
  const { criarFila } = await import("@/lib/offline/fila");
  const guardado = new Map();
  return {
    filaOffline: criarFila({ storage: { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, v) } }),
    assinarFilaOffline: (fn) => { hidratacao.ouvintes.add(fn); return () => hidratacao.ouvintes.delete(fn); },
  };
});

import { filaOffline } from "@/lib/offline/filaApp";
import { MOTIVO_ESPERA_O_CAIXA } from "@/features/comandas/dados/comandas";
import { guardarTokenDeTeste, tokenDe, TENANT_DE_TESTE } from "@/test/sessaoDeTeste";
import { useSoltaOQueEsperaOCaixa } from "./useSoltaOQueEsperaOCaixa";

const CAIXA = { id: 2, role: "caixa" };
const GARCOM = { id: 3, role: "garcom" };
const estabelecimentoDaqui = () => TENANT_DE_TESTE;
const parar = () => filaOffline.enfileirar({ tipo: "delete", id: "c5", __tenant: TENANT_DE_TESTE, retida: { motivo: MOTIVO_ESPERA_O_CAIXA } });
const paradas = () => filaOffline.listar().filter((op) => op.retida).length;
const entrar = (currentUser, cargo = currentUser?.role) => {
  guardarTokenDeTeste(tokenDe({ tenantId: TENANT_DE_TESTE, cargo }));
  return renderHook((p) => useSoltaOQueEsperaOCaixa({ ...p, estabelecimentoDaqui }), { initialProps: { currentUser } });
};

beforeEach(() => {
  window.localStorage.clear();
  filaOffline.limpar();
  hidratacao.ouvintes.clear();
});

describe("quem solta o que esperava o caixa", () => {
  it("o garçom não solta, e quem entra depois dele, sim", () => {
    parar();
    const { rerender } = entrar(GARCOM);
    expect(paradas()).toBe(1);
    rerender({ currentUser: null });
    expect(paradas()).toBe(1);
    guardarTokenDeTeste(tokenDe({ tenantId: TENANT_DE_TESTE, cargo: "caixa" }));
    rerender({ currentUser: CAIXA });
    expect(paradas()).toBe(0);
    expect(filaOffline.tamanho()).toBe(1);
  });

  // O login do navegador é um só para todas as abas, e o banco lê o cargo dele.
  it("a aba do caixa não solta com o login do garçom, que entrou em outra aba", () => {
    parar();
    entrar(CAIXA, "garcom");
    expect(paradas()).toBe(1);
  });

  it("ao recarregar a página, a fila guardada no aparelho chega depois do login: é solta quando chega", () => {
    const { unmount } = entrar(CAIXA);
    parar();
    for (const avisar of hidratacao.ouvintes) avisar();
    expect(paradas()).toBe(0);
    unmount();
    expect(hidratacao.ouvintes.size).toBe(0);
  });
});
