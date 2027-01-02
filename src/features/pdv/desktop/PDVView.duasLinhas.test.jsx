// @vitest-environment jsdom
// Ajuste 2 da revisão da rodada 340: depois de lançar, a linha do cliente e a do que a equipe pôs a mais são
// do mesmo produto. Em toda tela da Frente de Caixa em que se escolhe uma delas, dá para ver qual é qual.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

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
vi.mock("@/features/impressao/regras/drivers", async (original) => ({ ...(await original()), imprimirDocumento: vi.fn(() => Promise.resolve({ error: null })) }));

import { setAppMock } from "@/test/mockApp";
import { imprimirDocumento } from "@/features/impressao/regras/drivers";
import { formatarComprovanteEscpos } from "@/features/impressao/regras/escposFormatador";
import { colunasEscpos } from "@/features/impressao/regras/largura";
import PDVView from "./index";

const ALERGIA = "sem amendoim, alergia";
const DO_CLIENTE = { uid: "m1", id: 1, name: "Chope", price: 13.1, qty: 1, obs: [ALERGIA], pedidoDaMesa: "ped1" };
const DA_PESSOA = { uid: "p1", id: 1, name: "Chope", price: 13.1, qty: 1 };
const REFRI = (uid, sabor) => ({ uid, id: 2, name: "Refri", price: 8, qty: 1, combo: { escolhas: [{ produtoId: sabor, nome: sabor, qtd: 1 }] } });
let app;
let cancelarItensComSenha;
let addSale;

async function abrir(items = [DO_CLIENTE, DA_PESSOA]) {
  cancelarItensComSenha = vi.fn(async (comanda, pedidos) => {
    const ficam = comanda.items.map((i) => (pedidos.some((p) => p.uid === i.uid) ? { ...i, cancelado: true } : i));
    app.pending = [{ ...comanda, items: ficam }];
    return { error: null, items: ficam, total: 13.1, autorizadoPor: "Gil" };
  });
  addSale = vi.fn(async (venda) => ({ sale: venda, error: null }));
  app = setAppMock({
    caixaAberto: true, cancelarItensComSenha, addSale,
    pending: [{ id: "O7", comanda: "7", mesa: "5", garcom: "Bruno", status: "open", items, total: 26.2, created_at: new Date().toISOString() }],
  });
  render(<MemoryRouter><PDVView notify={vi.fn()} /></MemoryRouter>);
  fireEvent.change(screen.getByPlaceholderText("Número da comanda"), { target: { value: "7" } });
  await clicar(/Comanda 7/);
}
const clicar = (nome, dentro = screen) => act(async () => { fireEvent.click(dentro.getByRole("button", { name: nome })); });
const todas = (classe) => [...document.querySelectorAll(classe)];
const naConta = async () => { await clicar(/Finalizar comanda/); await clicar("Sim, finalizar"); };
const linhasDaConta = () => todas(".checkout-view__item").map((l) => within(l));
const janela = (classe) => within(document.querySelector(classe));

beforeEach(() => { vi.clearAllMocks(); });

describe("na tela de finalizar", () => {
  it("são duas linhas, e só a do cliente leva a observação e a marca do pedido", async () => {
    await abrir();
    await naConta();
    const [doCliente, daPessoa] = linhasDaConta();
    expect(linhasDaConta()).toHaveLength(2);
    expect(doCliente.getByText(ALERGIA)).toBeInTheDocument();
    expect(doCliente.getByText("Pedido da mesa")).toBeInTheDocument();
    expect(daPessoa.getByText("Chope")).toBeInTheDocument();
    expect(daPessoa.queryByText(ALERGIA)).not.toBeInTheDocument();
    expect(daPessoa.queryByText("Pedido da mesa")).not.toBeInTheDocument();
    expect(screen.getByText(/Comanda 7 · 2 itens/)).toBeInTheDocument();
  });

  it.each([
    ["a da pessoa: a do cliente fica, com a alergia", 1, "p1", [ALERGIA]],
    ["a do cliente: fica a da pessoa", 0, "m1", []],
  ])("tirar %s", async (_qual, posicao, uid, ficaCom) => {
    await abrir();
    await naConta();
    await clicar("Remover item");
    await clicar("Remover Chope", linhasDaConta()[posicao]);
    // A janela repete de qual das duas ela fala.
    expect(janela(".pag-janela").queryAllByText(ALERGIA, { exact: false })).toHaveLength(uid === "m1" ? 1 : 0);
    expect(janela(".pag-janela").queryAllByText("Pedido da mesa")).toHaveLength(uid === "m1" ? 1 : 0);
    fireEvent.change(document.querySelector(".checkout-view__remocao-motivo"), { target: { value: "a mais" } });
    fireEvent.change(screen.getByPlaceholderText("Digite a senha"), { target: { value: "1234" } });
    await clicar("Remover", janela(".pag-janela"));
    expect(cancelarItensComSenha).toHaveBeenCalledWith(expect.objectContaining({ id: "O7" }), [{ uid, qty: 1 }], { motivo: "a mais", senha: "1234" });
    expect(linhasDaConta()).toHaveLength(1);
    expect(todas(".checkout-view__item-obs").map((o) => o.textContent.trim())).toEqual(ficaCom);
  });

  // Segundo ajuste da revisão: a lista dizia "×2 Refri", e a janela, o sabor do primeiro para as duas unidades.
  it("dois sabores são duas linhas, cada uma diz o seu, e tirar a Fanta cancela a Fanta", async () => {
    await abrir([REFRI("r1", "Coca"), REFRI("r2", "Fanta")]);
    await naConta();
    const [coca, fanta] = linhasDaConta();
    expect(linhasDaConta()).toHaveLength(2);
    expect(coca.getByText("↳ Coca")).toBeInTheDocument();
    expect(fanta.getByText("↳ Fanta")).toBeInTheDocument();
    expect(screen.getByText(/Comanda 7 · 2 itens/)).toBeInTheDocument();
    await clicar("Remover item");
    await clicar("Remover Refri", fanta);
    expect(janela(".pag-janela").getByText("↳ Fanta")).toBeInTheDocument();
    expect(janela(".pag-janela").queryByText(/Coca|Quantidade a remover|Todos os itens/)).not.toBeInTheDocument();
    fireEvent.change(document.querySelector(".checkout-view__remocao-motivo"), { target: { value: "veio errado" } });
    fireEvent.change(screen.getByPlaceholderText("Digite a senha"), { target: { value: "1234" } });
    await clicar("Remover", janela(".pag-janela"));
    expect(cancelarItensComSenha).toHaveBeenCalledWith(expect.objectContaining({ id: "O7" }), [{ uid: "r2", qty: 1 }], { motivo: "veio errado", senha: "1234" });
  });

  it("a conta impressa, o total e a venda gravada são os de antes", async () => {
    await abrir();
    await naConta();
    expect(document.querySelector(".checkout-view__total-valor")).toHaveTextContent("R$ 26,20");
    await clicar("Imprimir conta");
    await waitFor(() => expect(imprimirDocumento).toHaveBeenCalledTimes(1));
    expect(vi.mocked(imprimirDocumento).mock.calls[0][0].itens.map((i) => [i.nome, i.qty, i.preco, i.obs])).toEqual([["Chope", 2, 13.1, [ALERGIA]]]);
    await clicar("Pix");
    await clicar(/^✓ Receber/);
    await waitFor(() => expect(addSale).toHaveBeenCalledTimes(1));
    // É desta lista que saem a nota e a baixa do estoque: as linhas da comanda, como foram lançadas.
    expect(addSale.mock.calls[0][0]).toMatchObject({ total: 26.2, items: [DO_CLIENTE, DA_PESSOA] });
  });

  // Rodada 349: o toque no cardápio põe o Chope sem a observação em outra linha, e as duas vão no mesmo lançamento.
  it("com e sem a observação da equipe: a tela separa, e a conta impressa, o comprovante e o total são de três Chopes", async () => {
    const [semGelo, semNada, outroSemGelo] = [{ ...DA_PESSOA, obs: ["sem gelo"] }, { ...DA_PESSOA, uid: "p2" }, { ...DA_PESSOA, uid: "p3", obs: ["sem gelo"] }];
    await abrir([semGelo, semNada, outroSemGelo]);
    await naConta();
    expect(linhasDaConta().map((l) => [l.getByText(/^×/).textContent, Boolean(l.queryByText("sem gelo"))])).toEqual([["×2", true], ["×1", false]]);
    expect(document.querySelector(".checkout-view__total-valor")).toHaveTextContent("R$ 39,30");
    await clicar("Imprimir conta");
    await waitFor(() => expect(imprimirDocumento).toHaveBeenCalledTimes(1));
    await clicar("Pix");
    await clicar(/^✓ Receber/);
    await clicar("Imprimir comprovante");
    await waitFor(() => expect(imprimirDocumento).toHaveBeenCalledTimes(2));
    for (const [papel] of vi.mocked(imprimirDocumento).mock.calls) {
      expect(papel.itens.map((i) => [i.nome, i.qty, i.obs])).toEqual([["Chope", 3, ["sem gelo"]]]);
      expect(papel.total).toBe(39.3);
    }
    expect(addSale.mock.calls[0][0].items).toEqual([semGelo, semNada, outroSemGelo]);
  });

  // Rodada 344: o papel dizia "2 Refri" e "1x Coca", e o cliente que pediu a Fanta lia errado.
  it("a conta e o comprovante dizem cada sabor na sua linha, em 58 e em 80 mm, e a venda gravada não muda", async () => {
    const itens = [REFRI("r1", "Coca"), REFRI("r2", "Fanta"), { ...REFRI("r3", "Coca"), obs: ["sem gelo"] }];
    // As linhas dos itens, como a impressora as escreve, entre a primeira divisória e a segunda.
    const impresso = (vez, larguraMm) => {
      const linhas = formatarComprovanteEscpos(vi.mocked(imprimirDocumento).mock.calls[vez][0], colunasEscpos(larguraMm)).map((l) => l.trim().replace(/\s+/g, " "));
      const divisorias = linhas.flatMap((l, n) => (/^-+$/.test(l) ? [n] : []));
      return linhas.slice(divisorias[0] + 1, divisorias[1]);
    };
    await abrir(itens);
    await naConta();
    expect(document.querySelector(".checkout-view__total-valor")).toHaveTextContent("R$ 24,00");
    await clicar("Imprimir conta");
    await waitFor(() => expect(imprimirDocumento).toHaveBeenCalledTimes(1));
    await clicar("Pix");
    await clicar(/^✓ Receber/);
    await clicar("Imprimir comprovante");
    await waitFor(() => expect(imprimirDocumento).toHaveBeenCalledTimes(2));
    expect(vi.mocked(imprimirDocumento).mock.calls.map(([d]) => [d.tipo, d.subtotal, d.total])).toEqual([["cupom_pre_nota", 24, 24], ["comprovante", 24, 24]]);
    for (const [vez, larguraMm] of [[0, 58], [0, 80], [1, 58], [1, 80]]) {
      expect(impresso(vez, larguraMm)).toEqual(["Refri 2x R$ 8,00 R$ 16,00", "1x Coca", "Obs.: sem gelo", "Refri 1x R$ 8,00 R$ 8,00", "1x Fanta"]);
    }
    expect(addSale).toHaveBeenCalledTimes(1);
    expect(addSale.mock.calls[0][0]).toMatchObject({ total: 24, items: itens });
  });
});

describe("na comanda aberta e na janela de cancelar item", () => {
  const lancadas = () => todas(".cart-panel__item--lancado").map((l) => within(l));

  it("a linha do cliente tem a marca do pedido, e a janela diz a observação de quem sai", async () => {
    await abrir();
    expect(lancadas()[0].getByText("Pedido da mesa")).toBeInTheDocument();
    expect(lancadas()[1].queryByText("Pedido da mesa")).not.toBeInTheDocument();
    await clicar("Cancelar Chope", lancadas()[0]);
    expect(janela(".cart-panel__modal").getByText(ALERGIA, { exact: false })).toBeInTheDocument();
    expect(janela(".cart-panel__modal").getByText("Pedido da mesa")).toBeInTheDocument();
    await clicar("Cancelar", janela(".cart-panel__modal"));
    await clicar("Cancelar Chope", lancadas()[1]);
    expect(janela(".cart-panel__modal").getByText("Chope")).toBeInTheDocument();
    expect(janela(".cart-panel__modal").queryByText(ALERGIA, { exact: false })).not.toBeInTheDocument();
    expect(janela(".cart-panel__modal").queryByText("Pedido da mesa")).not.toBeInTheDocument();
  });

  it("e a escolha, quando é o que distingue uma da outra", async () => {
    await abrir([REFRI("r1", "Coca"), REFRI("r2", "Fanta")]);
    await clicar("Cancelar Refri", lancadas()[1]);
    expect(janela(".cart-panel__modal").getByText("Fanta", { exact: false })).toBeInTheDocument();
  });
});

describe("na janela Transferir itens", () => {
  const deTransferir = () => todas(".pdv__transfer-item").map((l) => within(l));

  it("cada linha diz a observação, a escolha e se veio do pedido da mesa", async () => {
    await abrir([DO_CLIENTE, DA_PESSOA, REFRI("r1", "Coca"), REFRI("r2", "Fanta")]);
    await clicar("Transferir");
    const [doCliente, daPessoa, coca, fanta] = deTransferir();
    expect(doCliente.getByText(ALERGIA, { exact: false })).toBeInTheDocument();
    expect(doCliente.getByText("Pedido da mesa")).toBeInTheDocument();
    expect(daPessoa.queryByText(ALERGIA, { exact: false })).not.toBeInTheDocument();
    expect(daPessoa.queryByText("Pedido da mesa")).not.toBeInTheDocument();
    expect(coca.getByText("Coca", { exact: false })).toBeInTheDocument();
    expect(fanta.getByText("Fanta", { exact: false })).toBeInTheDocument();
  });
});
