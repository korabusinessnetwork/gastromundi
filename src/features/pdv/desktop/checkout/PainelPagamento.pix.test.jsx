// @vitest-environment jsdom
//
// Rodada 230: ao cobrar em Pix, o caixa mostra o QR Code com o valor exato.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { useState } from "react";
import { LuBanknote, LuZap } from "react-icons/lu";

vi.mock("@/lib/qrCodeSvg", () => ({ montarSvgQrCode: vi.fn(async (codigo) => `<svg>${codigo}</svg>`) }));
vi.mock("../ClienteFiadoSelector", () => ({ default: () => <div>seletor do fiado</div> }));

import PainelPagamento from "./PainelPagamento";

const METODOS = [
  { id: "dinheiro", label: "Dinheiro", Icon: LuBanknote },
  { id: "pix", label: "Pix", Icon: LuZap },
];
// Um código falso que diz o valor: basta para saber de qual cobrança é o QR.
const COM_CHAVE = { codigoDe: (v) => (v > 0 ? `PIX-${v.toFixed(2)}` : null), nome: "Cantina A", convidar: false };
const SEM_CHAVE = { codigoDe: () => null, nome: null, convidar: false };

const handleConfirm = vi.fn();
beforeEach(() => vi.clearAllMocks());

function Painel({ partes, pix, total = 30 }) {
  const [pagamentos, setPagamentos] = useState(partes);
  const isSplit = pagamentos.length > 1;
  const tela = {
    pagamentos, showDivisor: false, setShowDivisor: () => {}, nPessoas: 2, setNPessoas: () => {},
    confirmando: false, erroConfirmar: "", clienteFiado: null, setClienteFiado: () => {},
    currentUser: { username: "ana" }, METODOS, itensVisiveis: [{}], total, isSplit,
    singleMetodo: pagamentos[0].metodo, singleRecebido: 0, singleTroco: 0, faltaAlocar: 0,
    usaFiado: false, metodoIndisponivelOffline: () => false, tefOffline: false,
    dinheiroInsuficiente: false, faltaEmDinheiro: 0, podeConfirmar: pagamentos.every((p) => p.metodo), ajusteAplicadoErro: null,
    updatePagamento: (i, parte) => setPagamentos((l) => l.map((p, j) => (j === i ? { ...p, ...parte } : p))),
    removePagamento: () => {}, addPagamento: () => {}, dividirPagamento: () => {}, voltarParaUnico: () => {}, handleConfirm,
  };
  return <PainelPagamento tela={tela} pix={pix} />;
}
const parte = (uid, valor, metodo = null) => ({ uid, valor, metodo, recebido: 0 });
const confirmar = () => document.querySelector(".checkout-view__btn-confirmar");
const codigos = () => screen.queryAllByRole("img", { name: /QR Code/ }).map((i) => decodeURIComponent(i.getAttribute("src")).match(/<svg>(.*)<\/svg>/)[1]);

describe("PainelPagamento, Pix com QR Code no pagamento único", () => {
  it("ao tocar em Pix, aparece o QR Code do total com quem recebe, e o botão vira Recebi o Pix", async () => {
    render(<Painel partes={[parte("a", 0)]} pix={COM_CHAVE} />);
    const botao = confirmar();
    fireEvent.click(screen.getByRole("button", { name: "Pix" }));
    await screen.findByRole("img", { name: "QR Code do Pix de R$ 30,00" });
    expect(codigos()).toEqual(["PIX-30.00"]);
    expect(screen.getByText(/Cantina A/)).toBeInTheDocument();
    // O mesmo botão, no mesmo lugar, e um toque só.
    expect(confirmar()).toBe(botao);
    expect(botao).toHaveTextContent("Recebi o Pix de R$ 30,00");
    fireEvent.click(botao);
    expect(handleConfirm).toHaveBeenCalledTimes(1);
  });

  it("em dinheiro, nada de Pix, e o botão continua Receber", () => {
    render(<Painel partes={[parte("a", 0)]} pix={COM_CHAVE} />);
    fireEvent.click(screen.getByRole("button", { name: "Dinheiro" }));
    expect(codigos()).toEqual([]);
    expect(confirmar()).toHaveTextContent("Receber R$ 30,00 · Dinheiro");
  });

  it("trocando a forma, o QR Code sai da frente da escolha", async () => {
    render(<Painel partes={[parte("a", 0, "pix")]} pix={COM_CHAVE} />);
    await screen.findByRole("img", { name: /QR Code/ });
    fireEvent.click(screen.getByRole("button", { name: /Trocar/ }));
    expect(codigos()).toEqual([]);
  });

  it("conta zerada pelo desconto não tem QR Code e continua Receber", () => {
    render(<Painel partes={[parte("a", 0, "pix")]} pix={COM_CHAVE} total={0} />);
    expect(codigos()).toEqual([]);
    expect(confirmar()).toHaveTextContent("Receber R$ 0,00 · Pix");
  });
});

describe("PainelPagamento, sem chave Pix cadastrada", () => {
  it.each([["sem o Pix com QR", undefined], ["com a leitura sem chave", SEM_CHAVE]])("%s, tudo como antes", (_, pix) => {
    render(<Painel partes={[parte("a", 0, "pix")]} pix={pix} />);
    expect(codigos()).toEqual([]);
    expect(confirmar()).toHaveTextContent("Receber R$ 30,00 · Pix");
    expect(screen.queryByText(/chave Pix/)).toBeNull();
  });

  it("o administrador vê o convite, só com o Pix escolhido", () => {
    render(<Painel partes={[parte("a", 0)]} pix={{ ...SEM_CHAVE, convidar: true }} />);
    expect(screen.queryByText(/chave Pix/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Pix" }));
    expect(screen.getByText(/Configurações, Meios de Pagamento/)).toHaveTextContent(/chave Pix/);
    expect(confirmar()).toHaveTextContent("Receber R$ 30,00 · Pix");
  });
});

describe("PainelPagamento, Pix com QR Code na conta dividida", () => {
  const itens = () => [...document.querySelectorAll(".checkout-view__split-item")];
  const escolherPix = (i) => fireEvent.click(within(itens()[i]).getByRole("button", { name: "Pix" }));

  it("cada parte tem o QR Code do valor dela, um por vez, dizendo de qual parte é", async () => {
    render(<Painel partes={[parte("a", 33.34), parte("b", 33.33), parte("c", 33.33)]} total={100} pix={COM_CHAVE} />);
    escolherPix(0);
    await within(itens()[0]).findByRole("img", { name: "QR Code do Pix de R$ 33,34" });
    expect(within(itens()[0]).getByText("Pagamento 1 de 3")).toBeInTheDocument();

    escolherPix(1);
    await within(itens()[1]).findByRole("img", { name: "QR Code do Pix de R$ 33,33" });
    expect(codigos()).toEqual(["PIX-33.33"]);
    expect(within(itens()[1]).getByText("Pagamento 2 de 3")).toBeInTheDocument();

    // Voltar ao primeiro fecha o segundo.
    fireEvent.click(within(itens()[0]).getByRole("button", { name: "Mostrar QR Code de R$ 33,34" }));
    await within(itens()[0]).findByRole("img", { name: /33,34/ });
    expect(codigos()).toEqual(["PIX-33.34"]);
    fireEvent.click(within(itens()[0]).getByRole("button", { name: "Esconder QR Code" }));
    expect(codigos()).toEqual([]);
  });

  it("mudar o valor da parte muda o QR Code dela", async () => {
    render(<Painel partes={[parte("a", 50), parte("b", 50)]} total={100} pix={COM_CHAVE} />);
    escolherPix(0);
    await screen.findByRole("img", { name: /50,00/ });
    fireEvent.change(document.querySelector(".checkout-view__split-input"), { target: { value: "42.5" } });
    await screen.findByRole("img", { name: "QR Code do Pix de R$ 42,50" });
    expect(codigos()).toEqual(["PIX-42.50"]);
  });

  it("a parte em dinheiro não tem QR Code, e o botão diz Recebi só quando há Pix com QR", () => {
    render(<Painel partes={[parte("a", 50, "dinheiro"), parte("b", 50, "dinheiro")]} total={100} pix={COM_CHAVE} />);
    expect(screen.queryByRole("button", { name: /QR Code/ })).toBeNull();
    expect(confirmar()).toHaveTextContent("Receber R$ 100,00 em 2 pagamentos");
    escolherPix(1);
    expect(confirmar()).toHaveTextContent("Recebi R$ 100,00 em 2 pagamentos");
  });

  it("sem chave, a conta dividida é a de antes", () => {
    render(<Painel partes={[parte("a", 50, "pix"), parte("b", 50, "pix")]} total={100} pix={SEM_CHAVE} />);
    expect(screen.queryByRole("button", { name: /QR Code/ })).toBeNull();
    expect(confirmar()).toHaveTextContent("Receber R$ 100,00 em 2 pagamentos");
  });
});

// Ajuste 1 da revisão: com a rede lenta, tocar em Pix não mostrava nada.
describe("PainelPagamento, enquanto a chave Pix carrega e com a chave guardada", () => {
  const CARREGANDO = { ...SEM_CHAVE, carregando: true };
  const linha = () => screen.queryByText("Carregando o QR Code do Pix...")?.closest("[role=status]") ?? null;

  it("diz que está carregando só com o Pix escolhido, sem travar o botão de receber", async () => {
    const { rerender } = render(<Painel partes={[parte("a", 0)]} pix={CARREGANDO} />);
    expect(linha()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Pix" }));
    expect(linha()).toBeInTheDocument();
    expect(confirmar()).toBeEnabled();
    expect(confirmar()).toHaveTextContent("Receber R$ 30,00 · Pix");
    rerender(<Painel partes={[parte("a", 0)]} pix={COM_CHAVE} />);
    await screen.findByRole("img", { name: /30,00/ });
    expect(linha()).toBeNull();
  });

  it("conta zerada não espera QR Code nenhum", () => {
    render(<Painel partes={[parte("a", 0, "pix")]} pix={CARREGANDO} total={0} />);
    expect(linha()).toBeNull();
  });

  it("na conta dividida, a linha fica na parte em que o QR Code vai abrir", () => {
    render(<Painel partes={[parte("a", 50, "dinheiro"), parte("b", 50)]} total={100} pix={CARREGANDO} />);
    expect(linha()).toBeNull();
    const item = document.querySelectorAll(".checkout-view__split-item")[1];
    fireEvent.click(within(item).getByRole("button", { name: "Pix" }));
    expect(item).toContainElement(linha());
  });

  it("com a chave guardada no aparelho, avisa no pagamento único e na conta dividida", async () => {
    const { unmount } = render(<Painel partes={[parte("a", 0, "pix")]} pix={{ ...COM_CHAVE, daCopia: true }} />);
    expect(await screen.findByText(/guardada neste aparelho/)).toBeInTheDocument();
    unmount();
    render(<Painel partes={[parte("a", 50), parte("b", 50)]} total={100} pix={{ ...COM_CHAVE, daCopia: true }} />);
    fireEvent.click(within(document.querySelector(".checkout-view__split-item")).getByRole("button", { name: "Pix" }));
    expect(await screen.findByText(/guardada neste aparelho/)).toBeInTheDocument();
  });
});
