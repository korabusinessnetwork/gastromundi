import { describe, it, expect, vi } from "vitest";

let pronto = false;
vi.mock("@/features/ponte/dados/ponte", () => ({
  enviarImpressaoPonte: vi.fn(async () => ({ data: { id: "abc", estado: "na_fila" }, error: null })),
  koraPrinterPronto: vi.fn(async () => pronto),
  enviarDocumentoPonte: vi.fn(async () => ({ data: { ok: true }, error: null })),
}));

const { selecionarDriver, imprimirDocumento, passaPeloPrograma, DRIVER_PADRAO, OPCOES_DRIVER } = await import("./index");
const browserRaster = await import("./browserRaster");
const escposPonte = await import("./escposPonte");

describe("selecionarDriver", () => {
  it("resolve browser-raster explicitamente", () => {
    expect(selecionarDriver({ driver: "browser-raster" })).toBe(browserRaster);
  });

  it("resolve escpos-ponte explicitamente", () => {
    expect(selecionarDriver({ driver: "escpos-ponte" })).toBe(escposPonte);
  });

  it("cai no default (browser-raster) sem perfil", () => {
    expect(selecionarDriver(undefined)).toBe(browserRaster);
    expect(DRIVER_PADRAO).toBe("browser-raster");
  });

  it("cai no default pra um nome de driver desconhecido (não quebra por config antiga de QZ Tray)", () => {
    expect(selecionarDriver({ driver: "escpos-qztray" })).toBe(browserRaster);
    expect(selecionarDriver({ driver: "impressora-magica-inexistente" })).toBe(browserRaster);
  });
});

describe("OPCOES_DRIVER", () => {
  it("lista exatamente os drivers registrados, na ordem do default primeiro", () => {
    expect(OPCOES_DRIVER.map((o) => o.id)).toEqual(["browser-raster", "escpos-ponte"]);
    expect(OPCOES_DRIVER[0].id).toBe(DRIVER_PADRAO);
  });

  it("todo driver tem rótulo e ajuda em português, sem jargão de protocolo", () => {
    for (const opcao of OPCOES_DRIVER) {
      expect(opcao.label?.length).toBeGreaterThan(0);
      expect(opcao.ajuda?.length).toBeGreaterThan(0);
      expect(opcao.label).not.toMatch(/esc\/pos|raster|driver/i);
    }
  });
});

describe("passaPeloPrograma, a mesma escolha de imprimirDocumento", () => {
  it.each([
    ["Kora Printer com impressora", true, { driver: "browser-raster" }, true],
    ["Kora Printer sem impressora, janela do navegador", false, { driver: "browser-raster" }, false],
    ["Kora Printer sem impressora, térmica pelo perfil do sistema", false, { driver: "escpos-ponte" }, true],
    ["nada escolhido", false, undefined, false],
  ])("%s", (_nome, koraPronto, perfil, passa) => {
    expect(passaPeloPrograma(koraPronto, perfil)).toBe(passa);
  });
});

describe("imprimirDocumento", () => {
  it("delega pro driver resolvido a partir do perfil", async () => {
    const spy = vi.spyOn(escposPonte, "imprimir").mockResolvedValue({ error: null });
    const documento = { tipo: "via_producao" };
    const perfil = { driver: "escpos-ponte", impressora: { tipo: "windows", nome: "EPSON-58" } };

    const resultado = await imprimirDocumento(documento, perfil);

    expect(spy).toHaveBeenCalledWith(documento, perfil);
    expect(resultado).toEqual({ error: null });
    spy.mockRestore();
  });

  it("com o Kora Printer pronto, todo papel vai para ele montar, na área padrão", async () => {
    pronto = true;
    const { enviarDocumentoPonte } = await import("@/features/ponte/dados/ponte");
    const documento = { tipo: "comprovante" };
    const r = await imprimirDocumento(documento, { driver: "browser-raster" });
    expect(enviarDocumentoPonte).toHaveBeenCalledWith({ tipo: "papel", documento, area: "padrao", id: undefined });
    expect(r).toEqual({ error: null });
    pronto = false;
  });

  it("no Kora Printer, a resposta dele diz se o QR Code do Pix vai sair", async () => {
    pronto = true;
    const { enviarDocumentoPonte } = await import("@/features/ponte/dados/ponte");
    const conta = { tipo: "cupom_pre_nota", pix: { codigo: "0002PIX", valor: 5, nome: "Cantina" } };
    enviarDocumentoPonte.mockResolvedValueOnce({ data: { ok: true, qrCode: true }, error: null });
    expect(await imprimirDocumento(conta, {})).toEqual({ error: null, qrCode: "vai_sair" });
    // A versão antiga imprime a conta e não fala de QR Code.
    enviarDocumentoPonte.mockResolvedValueOnce({ data: { ok: true, id: "x" }, error: null });
    expect(await imprimirDocumento(conta, {})).toEqual({ error: null, qrCode: "programa_antigo" });
    enviarDocumentoPonte.mockResolvedValueOnce({ data: null, error: { message: "fechado" } });
    expect(await imprimirDocumento(conta, {})).toEqual({ error: { message: "fechado" } });
    pronto = false;
  });
});
