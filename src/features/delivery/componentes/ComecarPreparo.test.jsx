// @vitest-environment jsdom
//
// Rodada 300: o botão que manda o pedido agendado para a cozinha. Na hora, um
// toque. Muito antes, ou com algo que acabou, a tela pergunta antes: começar cria
// a comanda e imprime, e não tem volta.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";

const comecarPedidoAgendado = vi.hoisted(() => vi.fn());
vi.mock("@/features/delivery/dados/deliveryPedidos", () => ({
  comecarPedidoAgendado,
  mensagemFalhaAoComecar: () => "Não deu para começar.",
}));

import ComecarPreparo from "./ComecarPreparo";

const AGORA = new Date("2027-04-21T13:00:00Z");
const pedidoPara = (minutos) => ({
  id: "p1", numero: "270421-001", status: "agendado",
  comecar_em: new Date(AGORA.getTime() + minutos * 60000).toISOString(),
  agendado_para: new Date(AGORA.getTime() + (minutos + 30) * 60000).toISOString(),
});
const COMECOU = { emFalta: [], jaComecou: false, error: null };
// Quem toca vai inteiro para o registro: login, nome e cargo (reteste 3 pela tela, rodada 298).
const CAIO = { id: 7, username: "caio", name: "Caio Caixa", role: "caixa" };

function abrir(pedido) {
  const acoes = { onComecou: vi.fn(), onErro: vi.fn() };
  render(<ComecarPreparo pedido={pedido} operador={CAIO} {...acoes} />);
  return acoes;
}
const tocar = (nome) => act(async () => { fireEvent.click(screen.getByRole("button", { name: nome })); });

beforeEach(() => {
  comecarPedidoAgendado.mockReset().mockResolvedValue(COMECOU);
  vi.useFakeTimers({ now: AGORA });
});
afterEach(() => vi.useRealTimers());

describe("começar o preparo", () => {
  it.each([["na hora", 0], ["atrasado", -40], ["quinze minutos antes", 15]])("%s, um toque começa", async (_n, minutos) => {
    const { onComecou } = abrir(pedidoPara(minutos));
    await tocar("Começar o preparo");
    expect(comecarPedidoAgendado).toHaveBeenCalledWith(expect.objectContaining({ id: "p1" }), { mesmoAssim: false, operador: CAIO });
    expect(onComecou).toHaveBeenCalledWith({ jaComecou: false });
  });

  it("muito antes, pergunta: o toque sem querer mandaria para a cozinha o pedido de amanhã", async () => {
    const { onComecou } = abrir(pedidoPara(24 * 60));
    await tocar("Começar o preparo");
    expect(comecarPedidoAgendado).not.toHaveBeenCalled();
    expect(screen.getByText(/Este pedido é para amanhã, 10:30\. Quer começar agora\?/)).toBeInTheDocument();
    await tocar("Voltar");
    expect(screen.getByRole("button", { name: "Começar o preparo" })).toBeInTheDocument();
    await tocar("Começar o preparo");
    await tocar("Começar agora");
    expect(onComecou).toHaveBeenCalledTimes(1);
  });

  it("o que acabou é dito pelo nome, e só começa se a pessoa mandar", async () => {
    comecarPedidoAgendado.mockResolvedValueOnce({ emFalta: ["Bolo", "Molho verde, em Marmita"], jaComecou: false, error: null });
    const { onComecou, onErro } = abrir(pedidoPara(0));
    await tocar("Começar o preparo");
    const aviso = screen.getByRole("alert");
    expect(aviso).toHaveTextContent("Acabou ou saiu do cardápio depois do pedido:");
    expect(screen.getAllByRole("listitem").map((i) => i.textContent)).toEqual(["Bolo", "Molho verde, em Marmita"]);
    expect(onComecou).not.toHaveBeenCalled();
    expect(onErro).not.toHaveBeenCalled();

    await tocar("Começar mesmo assim");
    expect(comecarPedidoAgendado).toHaveBeenLastCalledWith(expect.anything(), { mesmoAssim: true, operador: CAIO });
    expect(onComecou).toHaveBeenCalledTimes(1);
  });

  it("dois toques seguidos mandam uma vez, com o botão travado enquanto espera", async () => {
    let responder;
    comecarPedidoAgendado.mockReturnValueOnce(new Promise((r) => { responder = r; }));
    abrir(pedidoPara(0));
    await tocar("Começar o preparo");
    const botao = screen.getByRole("button", { name: "Começando…" });
    expect(botao).toBeDisabled();
    fireEvent.click(botao);
    await act(async () => responder(COMECOU));
    expect(comecarPedidoAgendado).toHaveBeenCalledTimes(1);
  });

  it("quem não pode cancelar lê o que fazer se o cliente desistir, e só quando algo acabou", async () => {
    comecarPedidoAgendado.mockResolvedValue({ emFalta: ["Bolo"], jaComecou: false, error: null });
    const semCancelar = "Se o cliente desistir, peça para a gerência cancelar em Delivery, Pedidos.";
    const { unmount } = render(<ComecarPreparo pedido={pedidoPara(24 * 60)} onComecou={vi.fn()} onErro={vi.fn()} />);
    await tocar("Começar o preparo");
    expect(screen.queryByText(/Se o cliente desistir/)).toBeNull();
    await tocar("Começar agora");
    expect(screen.getByRole("alert")).toHaveTextContent(semCancelar);
    unmount();
    render(<ComecarPreparo pedido={pedidoPara(0)} podeCancelar onComecou={vi.fn()} onErro={vi.fn()} />);
    await tocar("Começar o preparo");
    expect(screen.getByRole("alert")).toHaveTextContent("Bolo");
    expect(screen.queryByText(/Se o cliente desistir/)).toBeNull();
  });

  it("falhou: diz por quê e deixa tentar de novo", async () => {
    comecarPedidoAgendado.mockResolvedValueOnce({ emFalta: [], jaComecou: false, error: { message: "x" } });
    const { onErro, onComecou } = abrir(pedidoPara(0));
    await tocar("Começar o preparo");
    expect(onErro).toHaveBeenCalledWith("Não deu para começar.", { message: "x" });
    expect(onComecou).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Começar o preparo" })).toBeEnabled();
  });
});
