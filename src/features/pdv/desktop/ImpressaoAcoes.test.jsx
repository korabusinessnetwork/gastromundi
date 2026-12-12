// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

const buscarConfigImpressaoMock = vi.fn(() => Promise.resolve({ data: {}, error: null }));
vi.mock("@/features/impressao/dados/impressao", () => ({
  montarComprovantePagamento: vi.fn((args) => ({ tipo: "comprovante", ...args })),
  montarCupomPreNota: vi.fn((args) => ({ tipo: "cupom_pre_nota", ...args })),
  buscarConfigImpressao: (...args) => buscarConfigImpressaoMock(...args),
}));

const abrirJanelaImpressaoMock = vi.fn(() => ({ error: null }));
vi.mock("@/features/impressao/regras/renderizar", () => ({
  renderizarRecibo: vi.fn(() => "<html></html>"),
  abrirJanelaImpressao: (...args) => abrirJanelaImpressaoMock(...args),
}));

// Sem isto, cada clique perguntava ao Kora Printer pela rede de verdade
// (porta local fechada no teste) e, com a suíte carregada, a resposta
// passava do tempo do waitFor: o teste falhava de vez em quando.
vi.mock("@/features/ponte/dados/ponte", () => ({
  koraPrinterPronto: vi.fn(() => Promise.resolve(false)),
  enviarDocumentoPonte: vi.fn(),
  enviarImpressaoPonte: vi.fn(),
}));

import { setAppMock } from "@/test/mockApp";
import ImpressaoAcoes from "./ImpressaoAcoes";

beforeEach(() => {
  vi.clearAllMocks();
  setAppMock({ tenant: { id: "t1", tema: {} } });
});

describe("ImpressaoAcoes, F015 (1 clique, estados visíveis)", () => {
  it("antes do pagamento oferece só a conta do cliente, não o comprovante", () => {
    render(<ImpressaoAcoes montarVenda={() => ({})} />);
    expect(screen.queryByRole("button", { name: /comprovante/i })).toBeNull();
    expect(screen.getByRole("button", { name: "Imprimir conta" })).toBeInTheDocument();
  });

  it("Imprimir conta usa o template de cupom, não o comprovante, e mostra sucesso", async () => {
    const user = userEvent.setup();
    const { montarCupomPreNota, montarComprovantePagamento } = await import("@/features/impressao/dados/impressao");

    render(<ImpressaoAcoes montarVenda={() => ({})} />);
    await user.click(screen.getByRole("button", { name: "Imprimir conta" }));

    await waitFor(() => expect(montarCupomPreNota).toHaveBeenCalledTimes(1));
    expect(montarComprovantePagamento).not.toHaveBeenCalled();
    expect(screen.getByText(/enviado para impressão/i)).toBeInTheDocument();
  });

  it("mostra o erro quando a janela de impressão não pode ser aberta (ex.: pop-up bloqueado)", async () => {
    const user = userEvent.setup();
    abrirJanelaImpressaoMock.mockReturnValueOnce({ error: { message: "Pop-up bloqueado pelo navegador." } });

    render(<ImpressaoAcoes montarVenda={() => ({})} />);
    await user.click(screen.getByRole("button", { name: "Imprimir conta" }));

    await waitFor(() => expect(screen.getByText(/pop-up bloqueado/i)).toBeInTheDocument());
  });
});
