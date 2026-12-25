// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const lerConfigImpressaoPonte = vi.fn();
const importarConfigImpressaoPonte = vi.fn();
const programaImprimeQrCode = vi.fn();
vi.mock("@/features/ponte/dados/ponte", () => ({
  lerConfigImpressaoPonte: (...a) => lerConfigImpressaoPonte(...a),
  importarConfigImpressaoPonte: (...a) => importarConfigImpressaoPonte(...a),
  programaImprimeQrCode: (...a) => programaImprimeQrCode(...a),
  esquecerProntoKoraPrinter: vi.fn(),
}));
const buscarConfigImpressao = vi.fn();
vi.mock("@/features/impressao/dados/impressao", () => ({ buscarConfigImpressao: (...a) => buscarConfigImpressao(...a) }));
vi.mock("@/features/ponte/regras/ponteDownload", () => ({ ENDERECO_DOWNLOAD_PONTE: "https://drive.exemplo.invalid/kora" }));

vi.mock("@/context/AppContext", async () => (await import("@/test/mockApp")).ganchosDoMock);

import { setAppMock } from "@/test/mockApp";
import ImpressaoNoKoraPrinter from "./ImpressaoNoKoraPrinter";

beforeEach(() => { vi.clearAllMocks(); setAppMock(); programaImprimeQrCode.mockResolvedValue(true); });

describe("ImpressaoNoKoraPrinter", () => {
  it("Kora Printer configurado: diz que está imprimindo", async () => {
    lerConfigImpressaoPonte.mockResolvedValue({ data: { pronto: true }, error: null });
    render(<ImpressaoNoKoraPrinter />);
    expect(await screen.findByText(/está configurado e imprimindo/)).toBeTruthy();
  });

  // Rodada 323: a conta com o QR Code do Pix precisa do programa novo.
  it("versão antiga: diz que ainda não imprime o QR Code do Pix, e como atualizar", async () => {
    lerConfigImpressaoPonte.mockResolvedValue({ data: { pronto: true }, error: null });
    programaImprimeQrCode.mockResolvedValue(false);
    buscarConfigImpressao.mockResolvedValue({ data: { pixNaConta: true }, error: null });
    render(<ImpressaoNoKoraPrinter />);
    expect(await screen.findByText(/ainda não imprime o QR Code do Pix/)).toHaveTextContent(/Procurar atualização/);
    expect(screen.getByRole("link", { name: /Baixar o Kora Printer/ })).toBeTruthy();
  });

  // Ajuste 1 da revisão: sem impressora no programa, a conta sai pela janela do
  // navegador, que imprime o QR Code. Só avisa quando ela passa mesmo por ele.
  it.each([
    ["a conta sai pelo navegador, com o QR Code", false, { driver: "browser-raster" }],
    ["a conta vai para a térmica pelo perfil do sistema", true, { driver: "escpos-ponte", impressora: { tipo: "windows", nome: "Bematech" } }],
  ])("versão antiga aberta e sem impressoras, %s: avisa? %s", async (_nome, avisa, perfilImpressora) => {
    lerConfigImpressaoPonte.mockResolvedValue({ data: { pronto: false }, error: null });
    programaImprimeQrCode.mockResolvedValue(false);
    buscarConfigImpressao.mockResolvedValue({ data: { pixNaConta: true, perfilImpressora }, error: null });
    render(<ImpressaoNoKoraPrinter />);
    await screen.findByText(/ainda sem impressoras/);
    expect(screen.queryAllByText(/ainda não imprime o QR Code do Pix/)).toHaveLength(avisa ? 1 : 0);
  });

  it.each([
    ["na maquininha", { addonHabilitado: (a) => a === "tef", metodosTef: ["pix"] }],
    ["fora das formas de pagamento", { meiosPagamento: ["dinheiro"] }],
  ])("versão antiga, mas o Pix está %s: atualizar não faria o QR Code sair", async (_nome, app) => {
    setAppMock(app);
    lerConfigImpressaoPonte.mockResolvedValue({ data: { pronto: true }, error: null });
    programaImprimeQrCode.mockResolvedValue(false);
    buscarConfigImpressao.mockResolvedValue({ data: { pixNaConta: true }, error: null });
    render(<ImpressaoNoKoraPrinter />);
    await screen.findByText(/está configurado e imprimindo/);
    expect(screen.queryByText(/ainda não imprime/)).toBeNull();
  });

  it("versão antiga, mas o QR Code na conta está desligado: nada a avisar", async () => {
    lerConfigImpressaoPonte.mockResolvedValue({ data: { pronto: true }, error: null });
    programaImprimeQrCode.mockResolvedValue(false);
    buscarConfigImpressao.mockResolvedValue({ data: { pixNaConta: false }, error: null });
    render(<ImpressaoNoKoraPrinter />);
    await screen.findByText(/está configurado e imprimindo/);
    expect(screen.queryByText(/ainda não imprime/)).toBeNull();
  });

  it("versão nova: sem aviso, só onde ligar o QR Code na conta", async () => {
    lerConfigImpressaoPonte.mockResolvedValue({ data: { pronto: true }, error: null });
    render(<ImpressaoNoKoraPrinter />);
    await screen.findByText(/está configurado e imprimindo/);
    expect(screen.getByText(/QR Code do Pix na conta.*Meios de Pagamento/)).toBeTruthy();
    expect(screen.queryByText(/ainda não imprime/)).toBeNull();
  });

  it("sem Kora Printer: oferece baixar e procurar de novo", async () => {
    lerConfigImpressaoPonte.mockResolvedValue({ data: null, error: new Error("fora") });
    render(<ImpressaoNoKoraPrinter />);
    expect(await screen.findByText(/não está aberto neste computador/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /Baixar o Kora Printer/ }).getAttribute("href")).toBe("https://drive.exemplo.invalid/kora");
    fireEvent.click(screen.getByRole("button", { name: "Procurar de novo" }));
    expect(lerConfigImpressaoPonte).toHaveBeenCalledTimes(2);
  });

  it("aberto sem configuração: leva a do sistema e confere de novo", async () => {
    lerConfigImpressaoPonte.mockResolvedValueOnce({ data: { pronto: false }, error: null }).mockResolvedValue({ data: { pronto: true }, error: null });
    buscarConfigImpressao.mockResolvedValue({ data: { perfilImpressora: { larguraMm: 80, impressora: { tipo: "windows", nome: "Bematech" } } } });
    importarConfigImpressaoPonte.mockResolvedValue({ data: { ok: true, pronto: true }, error: null });
    render(<ImpressaoNoKoraPrinter />);
    fireEvent.click(await screen.findByRole("button", { name: "Levar a configuração para o Kora Printer" }));
    await waitFor(() => expect(importarConfigImpressaoPonte).toHaveBeenCalled());
    expect(importarConfigImpressaoPonte.mock.calls[0][0].perfilImpressora.impressora.nome).toBe("Bematech");
    expect(await screen.findByText(/está configurado e imprimindo/)).toBeTruthy();
  });

  it("sistema sem impressora configurada: explica que é para escolher no Kora Printer", async () => {
    lerConfigImpressaoPonte.mockResolvedValue({ data: { pronto: false }, error: null });
    buscarConfigImpressao.mockResolvedValue({ data: { perfilImpressora: {} } });
    render(<ImpressaoNoKoraPrinter />);
    fireEvent.click(await screen.findByRole("button", { name: "Levar a configuração para o Kora Printer" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Escolha as impressoras direto no Kora Printer");
    expect(importarConfigImpressaoPonte).not.toHaveBeenCalled();
  });

  // Rodada 254: com o login vencido o banco responde vazio sem erro, e a tela dizia
  // que o sistema não tinha impressora para quem tinha todas configuradas.
  it("sem conseguir ler a configuração, não diz que ela não existe: diz o que fazer", async () => {
    lerConfigImpressaoPonte.mockResolvedValue({ data: { pronto: false }, error: null });
    buscarConfigImpressao.mockResolvedValue({ data: { perfilImpressora: {} }, error: { code: "leitura_sem_certeza" } });
    render(<ImpressaoNoKoraPrinter />);
    fireEvent.click(await screen.findByRole("button", { name: "Levar a configuração para o Kora Printer" }));
    const aviso = await screen.findByRole("alert");
    expect(aviso).toHaveTextContent(/não deu para ler a configuração/i);
    expect(aviso).toHaveTextContent(/saia do sistema e entre outra vez/i);
    expect(aviso).not.toHaveTextContent(/não tinha impressora/i);
    expect(buscarConfigImpressao).toHaveBeenCalledWith({ comProva: true });
    expect(importarConfigImpressaoPonte).not.toHaveBeenCalled();
  });
});
