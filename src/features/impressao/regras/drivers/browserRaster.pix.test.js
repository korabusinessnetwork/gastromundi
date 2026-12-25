import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const montarSvgQrCode = vi.fn(async (codigo) => `<svg><path d="${codigo}"/></svg>`);
vi.mock("@/lib/qrCodeSvg", () => ({ montarSvgQrCode: (...a) => montarSvgQrCode(...a) }));

import { imprimir } from "./browserRaster";

// Rodada 323: a conta com o QR Code do Pix, pela janela do navegador.
const CONTA = {
  tipo: "cupom_pre_nota", identidade: { nome: "Cantina" }, comanda: "7", itens: [], subtotal: 5, valorTaxa: 0, valorAjuste: 0, total: 5,
  pagamentos: [], trocoTotal: 0, naoFiscal: true, avisoNaoFiscal: "Sem valor fiscal", pix: { codigo: "0002PIX", valor: 5, nome: "Cantina" },
};
let escrito;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  escrito = "";
  vi.stubGlobal("window", { open: vi.fn(() => ({ document: { write: (html) => { escrito = html; }, close: () => {} }, focus: () => {}, print: () => {} })) });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("browser-raster, QR Code do Pix na conta", () => {
  it("desenha com a margem clara de quatro quadrinhos e imprime o papel com ele", async () => {
    expect(await imprimir(CONTA, {})).toEqual({ error: null, qrCode: "vai_sair" });
    expect(montarSvgQrCode).toHaveBeenCalledWith("0002PIX", { margin: 4 });
    expect(escrito).toContain(encodeURIComponent('<svg><path d="0002PIX"/></svg>'));
    expect(escrito).toContain("Pague com Pix");
  });

  it("não deu para desenhar: a conta sai assim mesmo, sem nada de Pix, e quem chamou fica sabendo", async () => {
    montarSvgQrCode.mockRejectedValueOnce(new Error("falhou"));
    expect(await imprimir(CONTA, {})).toEqual({ error: null, qrCode: "nao_sai" });
    expect(escrito).toContain("TOTAL");
    expect(escrito).not.toMatch(/pix/i);
  });

  it("papel sem Pix não chama o desenho", async () => {
    expect(await imprimir({ ...CONTA, pix: undefined }, {})).toEqual({ error: null });
    expect(montarSvgQrCode).not.toHaveBeenCalled();
  });

  it("janela bloqueada pelo navegador: só o erro, sem falar de QR Code", async () => {
    window.open.mockReturnValueOnce(null);
    const r = await imprimir(CONTA, {});
    expect(r.error.message).toMatch(/pop-up/);
    expect(r.qrCode).toBeUndefined();
  });
});
