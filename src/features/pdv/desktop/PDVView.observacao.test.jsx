// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

/**
 * Rodada 343: na Frente de Caixa, a observação escrita e ainda não confirmada sumia calada em toda saída do pedido.
 * Agora ela vale, como no celular do garçom, que ganhou o mesmo campo. Os testes tocam de verdade (user-event), porque
 * é o campo perder o foco que a guarda.
 */
vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));
vi.mock("@/hooks/useTravaComanda", () => ({ useTravaComanda: () => ({ bloqueio: null }) }));
vi.mock("@/features/impressao/regras/despacho", () => ({ imprimirLancamento: vi.fn(() => Promise.resolve({ ok: true })) }));

import { setAppMock } from "@/test/mockApp";
import PDVView from "./index";

const CHOPE = { id: 1, name: "Chope", price: 13, category: "Bebidas", active: true };
const PAO = { id: 2, name: "Pão", price: 8, category: "Bebidas", active: true };

let updatePending, user;
const tocar = (nome) => user.click(screen.getByRole("button", { name: nome }));
const campo = () => screen.getByPlaceholderText("Observação do item...");
const semCampo = () => expect(screen.queryByPlaceholderText("Observação do item...")).not.toBeInTheDocument();
const gravados = () => updatePending.mock.calls.map(([, { items }]) => items.map((i) => [i.name, i.qty, i.obs]));

beforeEach(async () => {
  vi.clearAllMocks();
  user = userEvent.setup();
  updatePending = vi.fn(() => Promise.resolve({ error: null }));
  setAppMock({
    caixaAberto: true,
    pending: [{ id: "ORDEM7", comanda: "7", mesa: "3", garcom: "Bruno", status: "open", items: [], total: 0, created_at: new Date().toISOString() }],
    products: [CHOPE, PAO], updatePending, addPending: vi.fn(() => Promise.resolve({ error: null })), removePending: vi.fn(() => Promise.resolve({ error: null })),
  });
  render(<MemoryRouter><PDVView notify={vi.fn()} /></MemoryRouter>);
  fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: "7" } });
  await tocar(/Comanda 7/);
  await tocar(/^Chope/);
  await tocar(/^Pão/);
  await tocar("Adicionar observação em Chope");
});

describe("a observação escrita e não confirmada na Frente de Caixa", () => {
  it.each([
    ["no Lançar pedido", () => tocar("Lançar pedido")],
    ["no Finalizar comanda", async () => { await tocar(/^Finalizar comanda/); await tocar("Sim, finalizar"); }],
    ["no Finalizar pela tecla F9", async () => { await user.keyboard("{F9}"); await tocar("Sim, finalizar"); }],
    ["no Voltar, pelo Lançar e sair", async () => { await tocar(/^Voltar/); await tocar("Lançar e sair"); }],
  ])("vale e vai para a comanda, só no item dela: %s", async (_como, sair) => {
    await user.type(campo(), "alergia a limão");
    await sair();
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 1, ["alergia a limão"]], ["Pão", 1, undefined]]]));
  });

  it("o botão de confirmar e a tecla Enter continuam como eram, e a guardada não entra duas vezes", async () => {
    await user.type(campo(), "sem gelo");
    await tocar("Confirmar");
    semCampo();
    await tocar("Adicionar observação em Chope");
    await user.type(campo(), "copo alto{Enter}");
    semCampo();
    await tocar("Lançar pedido");
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 1, ["sem gelo", "copo alto"]], ["Pão", 1, undefined]]]));
  });

  it("aberto noutro item, o que estava escrito fica no primeiro", async () => {
    await user.type(campo(), "sem gelo");
    await tocar("Adicionar observação em Pão");
    await user.type(campo(), "sem glúten");
    await tocar("Lançar pedido");
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 1, ["sem gelo"]], ["Pão", 1, ["sem glúten"]]]]));
  });

  it("a tecla Esc desiste, e o campo vazio não vira observação nem fecha sozinho", async () => {
    await user.type(campo(), "engano{Escape}");
    semCampo();
    await tocar("Adicionar observação em Chope");
    // Tocar noutro lugar com o campo vazio não o tira do lugar: a lista não anda embaixo do dedo.
    await tocar(/^Pão/);
    expect(campo()).toBeInTheDocument();
    await tocar("Lançar pedido");
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 1, undefined], ["Pão", 2, undefined]]]));
  });

  // Trocar de janela no computador também tira o foco: metade da frase não pode virar observação.
  it("ir a outra janela no meio da escrita não confirma pela metade", async () => {
    await user.type(campo(), "sem ge");
    fireEvent.blur(campo());
    expect(campo()).toHaveValue("sem ge");
    await user.type(campo(), "lo{Enter}");
    expect(screen.getByRole("button", { name: "Tirar observação sem gelo" })).toBeInTheDocument();
  });

  it("o texto colado vai sem código para a impressora, e o tamanho é o do celular", async () => {
    expect(campo()).toHaveAttribute("maxlength", "120");
    await user.click(campo());
    await user.paste("sem\u001B@ gelo");
    await tocar("Lançar pedido");
    await waitFor(() => expect(gravados()[0][0]).toEqual(["Chope", 1, ["sem @ gelo"]]));
  });
});
