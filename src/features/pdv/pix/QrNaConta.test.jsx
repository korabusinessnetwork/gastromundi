// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
/** Banco falso da configuração de impressão. */
const banco = vi.hoisted(() => ({ gravada: {}, erroLeitura: null, erroGravacao: null }));
const mudar = vi.hoisted(() => vi.fn());
vi.mock("@/features/impressao/dados/impressao", async (original) => ({
  ...(await original()),
  lerConfigImpressaoGravada: vi.fn(async () => (banco.erroLeitura ? { data: null, error: banco.erroLeitura } : { data: { ...banco.gravada }, existe: true, error: null, estabelecimento: "t1" })),
  mudarConfigImpressao: mudar,
}));
const { programaImprimeQrCode, koraPrinterPronto } = vi.hoisted(() => ({ programaImprimeQrCode: vi.fn(), koraPrinterPronto: vi.fn() }));
vi.mock("@/features/ponte/dados/ponte", () => ({ programaImprimeQrCode, koraPrinterPronto }));
vi.mock("@/features/ponte/regras/ponteDownload", () => ({ ENDERECO_DOWNLOAD_PONTE: "https://exemplo.invalid/kora" }));
vi.mock("@/lib/qrCodeSvg", () => ({ montarSvgQrCode: vi.fn(async (t) => `<svg>${t}</svg>`) }));

import { setAppMock } from "@/test/mockApp";
import QrNaConta from "./QrNaConta";

const montar = ({ gravada = {}, role = "admin", props = {}, app = {} } = {}) => {
  banco.gravada = { pixNaConta: false, perfilImpressora: { larguraMm: 58 }, ...gravada };
  setAppMock({ tenant: { id: "t1", nome: "Cantina da Praça", tema: {} }, currentUser: { id: 1, username: "ana", role }, isMobile: false, ...app });
  render(<QrNaConta nome="Cantina da Praca" {...props} />);
};
const chave = () => screen.findByRole("switch", { name: "Imprimir o QR Code do Pix na conta" });

beforeEach(() => {
  vi.clearAllMocks();
  banco.erroLeitura = null;
  banco.erroGravacao = null;
  programaImprimeQrCode.mockResolvedValue(null);
  koraPrinterPronto.mockResolvedValue(false);
  mudar.mockImplementation(async ({ depois }) => {
    if (banco.erroGravacao) return { data: null, error: banco.erroGravacao, etapa: "gravacao" };
    banco.gravada = { ...banco.gravada, ...depois };
    return { data: { config: banco.gravada, conflitos: [] }, error: null };
  });
});

describe("QrNaConta, a chave do dono", () => {
  it("nasce desligada, com o convite à vista, e liga num toque só", async () => {
    const user = userEvent.setup();
    montar();
    expect(await chave()).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText(/Ligue para o cliente pagar com Pix da mesa/)).toBeInTheDocument();

    await user.click(await chave());
    await waitFor(async () => expect(await chave()).toHaveAttribute("aria-checked", "true"));
    // Só esta parte vai para o banco: o resto da impressão não é tocado.
    expect(mudar.mock.calls[0][0]).toMatchObject({ tenantId: "t1", depois: { pixNaConta: true } });
    expect(Object.keys(mudar.mock.calls[0][0].depois)).toEqual(["pixNaConta"]);
    // O papel na mesa não muda sozinho: nem com a chave nova, nem com mais um item.
    expect(screen.getByText(/recolha o papel que já está na mesa/)).toHaveTextContent(/Se a conta mudar.*trocar a chave Pix.*o valor e a chave de antes/);
  });

  it("ligada, desliga", async () => {
    const user = userEvent.setup();
    montar({ gravada: { pixNaConta: true } });
    await user.click(await chave());
    await waitFor(async () => expect(await chave()).toHaveAttribute("aria-checked", "false"));
    expect(mudar.mock.calls[0][0].depois).toEqual({ pixNaConta: false });
  });

  it("não gravou: a chave continua como estava, e a tela diz", async () => {
    const user = userEvent.setup();
    banco.erroGravacao = { message: "rls" };
    montar();
    await user.click(await chave());
    expect(await screen.findByRole("alert")).toHaveTextContent(/nada mudou/);
    expect(await chave()).toHaveAttribute("aria-checked", "false");
  });

  it("sem conseguir ler, não afirma ligada nem desligada, e tenta de novo", async () => {
    const user = userEvent.setup();
    banco.erroLeitura = { message: "rede" };
    montar();
    expect(await screen.findByRole("alert")).toHaveTextContent(/Não deu para ler/);
    expect(screen.queryByRole("switch")).toBeNull();
    banco.erroLeitura = null;
    await user.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await chave()).toBeEnabled();
  });

  it.each([["gerente", true], ["caixa", false]])("%s: pode mudar? %s, como o banco decide", async (role, pode) => {
    montar({ role });
    if (pode) expect(await chave()).toBeEnabled();
    else {
      expect(await chave()).toBeDisabled();
      expect(screen.getByText(/Só o gerente e o administrador/)).toBeInTheDocument();
    }
  });

  it.each([
    ["desligado nas formas de pagamento", { meiosPagamento: ["dinheiro"] }, /O Pix está desligado nas formas de pagamento/],
    ["marcado para a maquininha", { addonHabilitado: (a) => a === "tef", metodosTef: ["pix"] }, /O Pix está marcado para passar na maquininha/],
  ])("com o Pix %s, diz que a conta sai sem ele, e não promete o contrário em nenhuma posição", async (_nome, app, frase) => {
    const user = userEvent.setup();
    programaImprimeQrCode.mockResolvedValue(false);
    koraPrinterPronto.mockResolvedValue(true);
    montar({ app });
    await chave();
    expect(screen.getByText(frase)).toBeInTheDocument();
    expect(screen.queryByText(/Ligue para o cliente pagar/)).toBeNull();
    await user.click(await chave());
    await waitFor(async () => expect(await chave()).toHaveAttribute("aria-checked", "true"));
    expect(screen.getByText(frase)).toBeInTheDocument();
    expect(screen.queryByText(/A conta sai com o QR Code/)).toBeNull();
    expect(screen.queryByText(/vale na próxima conta/)).toBeNull();
    // As dicas e o programa antigo falam de um QR Code que não vai sair de jeito nenhum.
    expect(screen.queryByText(/Conta dividida sai sem ele/)).toBeNull();
    expect(screen.queryByText(/Procurar atualização/)).toBeNull();
  });
});

describe("QrNaConta, o programa da impressora", () => {
  it("versão antiga neste computador: diz que a conta sai sem ele e como atualizar", async () => {
    programaImprimeQrCode.mockResolvedValue(false);
    koraPrinterPronto.mockResolvedValue(true);
    montar({ gravada: { pixNaConta: true } });
    expect(await screen.findByText(/ainda não imprime o QR Code/)).toHaveTextContent(/Procurar atualização/);
    // A frase de cima não diz o contrário da de baixo.
    expect(screen.queryByText(/^A conta sai com o QR Code/)).toBeNull();
    expect(screen.getByText("Ligado, mas a conta impressa por este computador ainda sai sem ele.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Baixar o Kora Printer/ })).toHaveAttribute("href", "https://exemplo.invalid/kora");
  });

  // Ajuste 1 da revisão: a tela dizia "a conta sai sem ele", e o papel saía com ele.
  it("versão antiga aberta, mas sem impressora: a conta sai pelo navegador, com o QR Code, e não há o que avisar", async () => {
    programaImprimeQrCode.mockResolvedValue(false);
    montar({ gravada: { pixNaConta: true, perfilImpressora: { driver: "browser-raster", larguraMm: 58 } } });
    await chave();
    await waitFor(() => expect(koraPrinterPronto).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByText(/ainda não imprime/)).toBeNull();
  });

  it("versão antiga sem impressora própria, mas a conta vai para a térmica pelo perfil gravado aqui: avisa", async () => {
    programaImprimeQrCode.mockResolvedValue(false);
    montar({ gravada: { pixNaConta: true, perfilImpressora: { driver: "escpos-ponte", impressora: { tipo: "windows", nome: "Bematech" } } } });
    expect(await screen.findByText(/ainda não imprime o QR Code/)).toBeInTheDocument();
  });

  it.each([["versão nova", true, true], ["sem programa: sai pelo navegador", null, false]])("%s: nenhum aviso", async (_n, resposta, pronto) => {
    programaImprimeQrCode.mockResolvedValue(resposta);
    koraPrinterPronto.mockResolvedValue(pronto);
    montar({ gravada: { pixNaConta: true } });
    await chave();
    await waitFor(() => expect(programaImprimeQrCode).toHaveBeenCalled());
    expect(screen.queryByText(/ainda não imprime/)).toBeNull();
  });

  it("desligada, ou no celular, não procura programa nenhum", async () => {
    montar();
    await chave();
    expect(programaImprimeQrCode).not.toHaveBeenCalled();
  });
  it("no celular o programa é o do computador do caixa: quem avisa é a tela de lá", async () => {
    montar({ gravada: { pixNaConta: true }, app: { isMobile: true } });
    await chave();
    expect(programaImprimeQrCode).not.toHaveBeenCalled();
  });
});

describe("QrNaConta, ver como fica", () => {
  it("mostra o papel de verdade, com um QR Code que não cobra nada", async () => {
    const user = userEvent.setup();
    montar();
    await chave();
    await user.click(screen.getByRole("button", { name: "Ver como fica" }));
    const papel = (await screen.findByTitle("Exemplo da conta com o QR Code do Pix")).getAttribute("srcdoc");
    expect(papel).toContain("Cantina da Praça");
    expect(papel).toContain("Pague com Pix");
    expect(papel).toContain("Recebe: Cantina da Praca");
    const desenho = decodeURIComponent(papel.match(/charset=utf-8,([^"]+)/)[1]);
    expect(desenho).toMatch(/exemplo/i);
    expect(desenho).not.toContain("br.gov.bcb.pix");
    expect(screen.getByText(/não cobra nada/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Fechar o exemplo" }));
    expect(screen.queryByTitle("Exemplo da conta com o QR Code do Pix")).toBeNull();
  });
});
