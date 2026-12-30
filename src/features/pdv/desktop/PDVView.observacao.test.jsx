// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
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

const comanda = (numero) => ({ id: `ORDEM${numero}`, comanda: numero, mesa: "3", garcom: "Bruno", status: "open", items: [], total: 0, created_at: new Date().toISOString() });

let app, updatePending, user, redesenhar;
const tocar = (nome) => user.click(screen.getByRole("button", { name: nome }));
const campo = () => screen.getByPlaceholderText("Observação do item...");
const semCampo = () => expect(screen.queryByPlaceholderText("Observação do item...")).not.toBeInTheDocument();
const gravados = () => updatePending.mock.calls.map(([, { items }]) => items.map((i) => [i.name, i.qty, i.obs]));
const abrirComanda = async (numero) => {
  fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: numero } });
  await tocar(new RegExp(`Comanda ${numero}`));
};
/** O que outro aparelho mudou (o caixa, as comandas), como o tempo real traz. */
const mudarApp = (extra) => { setAppMock(app = { ...app, ...extra }); redesenhar(); };

beforeEach(async () => {
  vi.clearAllMocks();
  user = userEvent.setup();
  updatePending = vi.fn(() => Promise.resolve({ error: null }));
  setAppMock(app = {
    caixaAberto: true, pending: [comanda("7"), comanda("8")],
    products: [CHOPE, PAO], updatePending, addPending: vi.fn(() => Promise.resolve({ error: null })), removePending: vi.fn(() => Promise.resolve({ error: null })),
  });
  const { rerender } = render(<MemoryRouter><PDVView notify={vi.fn()} /></MemoryRouter>);
  redesenhar = () => rerender(<MemoryRouter><PDVView notify={vi.fn()} /></MemoryRouter>);
  await abrirComanda("7");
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

// Ajuste 1 da revisão: o carrinho também sai da tela sem ninguém tocar em nada, e aí o campo não perde o foco: ele some.
describe("o carrinho sai da tela com o campo aberto", () => {
  const LARGURA = window.innerWidth;
  const virarPara = async (largura) => {
    window.innerWidth = largura;
    fireEvent(window, new Event("resize"));
    if (largura < 1024) await screen.findByRole("button", { name: /^Carrinho/ });
    else await waitFor(() => expect(screen.queryByRole("button", { name: /^Carrinho/ })).not.toBeInTheDocument());
  };
  afterEach(() => { window.innerWidth = LARGURA; });
  const etiqueta = (texto) => screen.queryByRole("button", { name: `Tirar observação ${texto}` });

  it("o caixa fecha em outro aparelho e abre de novo: o texto volta como etiqueta, e vai para a comanda", async () => {
    await user.type(campo(), "alergia a limão");
    mudarApp({ caixaAberto: false });
    expect(screen.getByText("Caixa fechado")).toBeInTheDocument();
    mudarApp({ caixaAberto: true });
    semCampo();
    expect(etiqueta("alergia a limão")).toBeInTheDocument();
    await tocar("Lançar pedido");
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 1, ["alergia a limão"]], ["Pão", 1, undefined]]]));
  });

  it("o tablet vira para em pé, e a tela troca o carrinho pelos produtos: o texto está na aba Carrinho", async () => {
    await virarPara(1180);
    await user.type(campo(), "alergia a limão");
    await virarPara(744);
    semCampo();
    await tocar(/^Carrinho/);
    expect(etiqueta("alergia a limão")).toBeInTheDocument();
    await tocar("Lançar pedido");
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 1, ["alergia a limão"]], ["Pão", 1, undefined]]]));
  });

  it("junta com a que já estava confirmada, e a que a pessoa desistiu de escrever não volta", async () => {
    await user.type(campo(), "sem gelo{Enter}");
    await tocar("Adicionar observação em Chope");
    await user.type(campo(), "alergia a limão");
    await virarPara(744);
    await tocar(/^Carrinho/);
    await tocar("Adicionar observação em Pão");
    await user.type(campo(), "engano{Escape}");
    mudarApp({ caixaAberto: false });
    mudarApp({ caixaAberto: true });
    await tocar("Lançar pedido");
    await waitFor(() => expect(gravados()).toEqual([[["Chope", 1, ["sem gelo", "alergia a limão"]], ["Pão", 1, undefined]]]));
  });

  it("a comanda encerrada em outro aparelho leva o texto com ela: ele não aparece na próxima", async () => {
    await user.type(campo(), "alergia a limão");
    mudarApp({ pending: [comanda("8")] });
    await abrirComanda("8");
    await tocar(/^Pão/);
    semCampo();
    expect(etiqueta("alergia a limão")).not.toBeInTheDocument();
    await tocar("Lançar pedido");
    await waitFor(() => expect(gravados()).toEqual([[["Pão", 1, undefined]]]));
  });
});
