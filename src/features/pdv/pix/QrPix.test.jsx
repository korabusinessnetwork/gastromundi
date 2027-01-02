// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";

const montarSvgQrCode = vi.hoisted(() => vi.fn());
vi.mock("@/lib/qrCodeSvg", () => ({ montarSvgQrCode }));

import QrPix from "./QrPix";

const props = { codigo: "CODIGO-30", valor: 30, nome: "Cantina A" };
const desenho = () => screen.queryByRole("img", { name: /QR Code/ });
const texto = (img) => decodeURIComponent(img.getAttribute("src"));

beforeEach(() => {
  montarSvgQrCode.mockReset().mockImplementation(async (codigo) => `<svg>${codigo}</svg>`);
  Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn(() => Promise.resolve()) }, configurable: true });
});

describe("QrPix", () => {
  it("mostra o QR Code, o valor e quem recebe, e manda conferir no aplicativo do banco", async () => {
    render(<QrPix {...props} />);
    expect(texto(await screen.findByRole("img", { name: "QR Code do Pix de R$ 30,00" }))).toContain("<svg>CODIGO-30</svg>");
    expect(screen.getByText("R$ 30,00")).toBeInTheDocument();
    expect(screen.getByText(/Cantina A/)).toBeInTheDocument();
    expect(screen.getByText(/aplicativo do seu banco/)).toHaveTextContent(/comprovante do cliente/);
    // A borda clara em volta é parte do formato: sem ela a câmera não acha o código.
    expect(montarSvgQrCode).toHaveBeenCalledWith("CODIGO-30", { margin: 4 });
  });

  it("quando o valor muda, o QR Code do valor antigo some na hora, antes de o novo ficar pronto", async () => {
    const { rerender } = render(<QrPix {...props} />);
    await screen.findByRole("img", { name: /30,00/ });
    let terminar;
    montarSvgQrCode.mockReturnValueOnce(new Promise((r) => { terminar = r; }));
    rerender(<QrPix {...props} codigo="CODIGO-45" valor={45} />);
    expect(desenho()).toBeNull();
    await act(async () => { terminar("<svg>CODIGO-45</svg>"); });
    expect(texto(screen.getByRole("img", { name: /45,00/ }))).toContain("CODIGO-45");
  });

  it("o desenho atrasado do valor antigo não entra por cima do novo", async () => {
    let atrasado;
    montarSvgQrCode.mockReturnValueOnce(new Promise((r) => { atrasado = r; }));
    const { rerender } = render(<QrPix {...props} />);
    rerender(<QrPix {...props} codigo="CODIGO-45" valor={45} />);
    await screen.findByRole("img", { name: /45,00/ });
    await act(async () => { atrasado("<svg>CODIGO-30</svg>"); });
    expect(texto(desenho())).toContain("CODIGO-45");
  });

  it("copia o código do Pix e confirma", async () => {
    render(<QrPix {...props} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copiar código" })); });
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith("CODIGO-30");
    expect(screen.getByRole("button", { name: "Código copiado" })).toBeInTheDocument();
  });

  it("se o aparelho não deixa copiar, mostra o código para copiar à mão", async () => {
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    render(<QrPix {...props} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copiar código" })); });
    expect(screen.getByLabelText(/Copie o código/)).toHaveValue("CODIGO-30");
  });

  it("se o desenho falhar, diz a saída em vez de deixar um quadro vazio", async () => {
    montarSvgQrCode.mockRejectedValue(new Error("falhou"));
    render(<QrPix {...props} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/Não deu para desenhar o QR Code/);
    expect(screen.getByRole("button", { name: "Copiar código" })).toBeInTheDocument();
  });

  it("com a chave guardada no aparelho, avisa numa linha discreta", async () => {
    const { rerender } = render(<QrPix {...props} daCopia />);
    await screen.findByRole("img", { name: /30,00/ });
    expect(screen.getByText(/guardada neste aparelho/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    rerender(<QrPix {...props} />);
    expect(screen.queryByText(/guardada neste aparelho/)).toBeNull();
  });

  // Ajuste da revisão: no painel baixo do caixa (perto de 625 px úteis) o aviso
  // ficava acima da dobra. Lá ele vira uma linha só, colada no código. O jsdom
  // não mede tela: a medição no Chromium está no spec.
  it("em tela baixa do caixa, o aviso da chave guardada vira uma frase curta colada no código", async () => {
    render(<QrPix {...props} daCopia />);
    await screen.findByRole("img", { name: /30,00/ });
    const curta = screen.getByText("Usando a chave Pix guardada aqui.");
    expect(curta).toHaveClass("qr-pix__guardada-curta");
    expect(screen.getByText(/guardada neste aparelho/)).toHaveClass("qr-pix__guardada-longa");
    // Uma das duas aparece por vez: a curta só no painel baixo.
    const css = (caminho) => readFileSync(join(__dirname, caminho), "utf8").replace(/\s+/g, " ");
    expect(css("QrPix.css")).toContain(".qr-pix__guardada-curta { display: none; }");
    const painel = css("../desktop/CheckoutView.css");
    // O texto do cabeçalho cede o lugar para todo QR Code, com aviso ou sem: se
    // voltasse quando o aviso some, empurrava o código para baixo do rodapé.
    expect(painel).toContain("@media (max-height: 820px) { .checkout-view__pagamento:has(.qr-pix) .checkout-view__pagamento-subtitulo { display: none; } }");
    const baixa = painel.split("@media (max-height: 720px)")[1];
    expect(baixa).toContain(".checkout-view__pagamento .qr-pix__guardada-longa { display: none; }");
    expect(baixa).toContain(".checkout-view__pagamento .qr-pix__guardada-curta { display: inline; }");
  });

  it("vem para a tela quando aparece, e não rola a página enquanto a pessoa digita o cadastro", async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    try {
      const { unmount } = render(<QrPix {...props} />);
      await screen.findByRole("img", { name: /30,00/ });
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      // O alvo é o quadro do código: em tela baixa o cartão inteiro não cabe, e
      // rolar até o topo dele deixava o código cortado pelo rodapé.
      expect(scrollIntoView.mock.contexts[0]).toHaveClass("qr-pix__quadro");
      unmount();
      render(<QrPix {...props} rolar={false} />);
      await screen.findByRole("img", { name: /30,00/ });
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
    } finally {
      delete Element.prototype.scrollIntoView;
    }
  });

  it("o texto de baixo troca no teste do cadastro", async () => {
    render(<QrPix {...props} titulo="QR Code de teste"><p>Texto do teste</p></QrPix>);
    await screen.findByRole("img", { name: /30,00/ });
    expect(screen.getByText("QR Code de teste")).toBeInTheDocument();
    expect(screen.getByText("Texto do teste")).toBeInTheDocument();
    expect(screen.queryByText(/comprovante do cliente/)).toBeNull();
  });
});
