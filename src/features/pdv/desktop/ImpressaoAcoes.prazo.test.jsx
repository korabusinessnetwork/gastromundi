// @vitest-environment jsdom
//
// Ajuste 1 da revisão da rodada 323: a conta não pode deixar de sair por causa
// do Pix. O navegador só abre a janela de impressão até 5 segundos depois do
// toque (medido no Chrome 159), e a espera da chave se somava à da configuração
// e à da pergunta ao Kora Printer. Aqui só são falsos o banco, a porta do
// programa e a janela, cada um com a demora dele.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, fireEvent, cleanup } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
const mock = vi.hoisted(() => ({ supabase: null }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mock.supabase = createMockSupabase();
  return { supabase: mock.supabase };
});

import { setAppMock } from "@/test/mockApp";
import { TENANT_DE_TESTE, guardarTokenDeTeste, tokenDe } from "@/test/sessaoDeTeste";
import { esquecerProntoKoraPrinter, koraPrinterPronto } from "@/features/ponte/dados/ponte";
import ImpressaoAcoes from "./ImpressaoAcoes";

const CHAVE = { tenant_id: TENANT_DE_TESTE, tipo: "cpf", chave: "52998224725", nome: "Cantina da Praca", cidade: "Sao Paulo" };
const VENDA = { comanda: "7", items: [{ name: "Prato", price: 75.13, qty: 1 }], valorTaxa: 0, ajuste: null, valorAjuste: 0, total: 75.13, pagamentos: [{ metodo: null, valor: 75.13 }] };
const PRAZO_DO_CHROME_MS = 5000;
const PARADO = Infinity;
const FOLGA_MS = 100;

const depoisDe = (ms, valor) => new Promise((resolve) => { if (ms !== PARADO) setTimeout(resolve, ms, valor); });
const leiturasDe = (tabela) => mock.supabase.calls.filter((c) => c.table === tabela && c.method === "select").length;

beforeEach(() => {
  vi.useFakeTimers();
  const token = tokenDe({ tenantId: TENANT_DE_TESTE, cargo: "caixa" });
  window.localStorage.clear();
  guardarTokenDeTeste(token);
  mock.supabase.auth.getSession.mockResolvedValue({ data: { session: { access_token: token } } });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

/**
 * Uma conta, do toque ao papel. Cada demora é em milissegundos: `config` e
 * `chave` são as leituras do banco, e `porta` é o computador respondendo que não
 * há Kora Printer aberto (`PARADO`: o programa travou, e o app desiste em 3 s).
 * `guardadaHa` é há quanto tempo outro papel já tinha feito essa pergunta.
 *
 * @returns {Promise<{ saiuEm: number|null, papel: string|null }>} `saiuEm` null: o navegador bloqueou a janela
 */
async function conta({ ligado, config = 0, chave = 0, porta = 0, automatica = false, guardadaHa = null }) {
  esquecerProntoKoraPrinter();
  mock.supabase.reset();
  const valor = { pixNaConta: ligado, imprimirContaNoCheckout: automatica, perfilImpressora: { driver: "browser-raster", larguraMm: 80 } };
  mock.supabase.setTableHandler("config", () => depoisDe(config, { data: { key: "config_impressao", value: valor }, error: null }));
  mock.supabase.setTableHandler("chave_pix", () => depoisDe(chave, { data: [CHAVE], error: null }));
  vi.stubGlobal("fetch", vi.fn((_url, { signal }) => new Promise((_, recusar) => {
    signal.addEventListener("abort", () => recusar(new DOMException("abortado", "AbortError")));
    if (porta !== PARADO) setTimeout(() => recusar(new TypeError("Failed to fetch")), porta);
  })));
  if (guardadaHa !== null) {
    const pergunta = koraPrinterPronto();
    await vi.advanceTimersByTimeAsync(Math.min(porta, 3000));
    await pergunta;
    await vi.advanceTimersByTimeAsync(guardadaHa);
  }
  const toque = Date.now();
  const saida = { saiuEm: null, papel: null };
  vi.stubGlobal("open", vi.fn(() => {
    if (Date.now() - toque >= PRAZO_DO_CHROME_MS) return null;
    saida.saiuEm = Date.now() - toque;
    return { document: { write: (html) => { saida.papel = html; }, close: () => {} }, focus: () => {}, print: () => {} };
  }));
  setAppMock({ tenant: { id: TENANT_DE_TESTE, nome: "Cantina", tema: {} }, currentUser: { id: 1, username: "ana", role: "caixa" }, redeOnline: true, metodosTef: null, addonHabilitado: () => false });
  render(<ImpressaoAcoes montarVenda={() => VENDA} />);
  if (!automatica) fireEvent.click(screen.getByRole("button", { name: "Imprimir conta" }));
  await act(async () => { await vi.advanceTimersByTimeAsync(12_000); });
  return saida;
}
const comQrCode = (saida) => saida.papel.includes("Pague com Pix");

describe("a conta com o QR Code do Pix sai sempre que sairia sem ele", () => {
  it.each([
    ["configuração em 3,2 s, chave parada", { config: 3200, chave: PARADO }],
    ["configuração em 3,2 s, chave em 1,9 s", { config: 3200, chave: 1900 }],
    ["configuração em 1,2 s, porta do Kora Printer em 2 s, chave parada", { config: 1200, porta: 2000, chave: PARADO }],
    ["tudo rápido, chave parada", { config: 80, chave: PARADO }],
    ["Kora Printer travado, chave parada", { config: 80, porta: PARADO, chave: PARADO }],
    ["resposta do Kora Printer guardada há 8,5 s, que vence na espera da chave parada", { config: 80, porta: PARADO, chave: PARADO, guardadaHa: 8500 }],
    ["resposta guardada há 9,5 s, porta em 2 s, chave parada", { config: 80, porta: 2000, chave: PARADO, guardadaHa: 9500 }],
    ["conta automática, configuração em 1,6 s, chave parada", { config: 1600, chave: PARADO, automatica: true }],
    ["conta automática, configuração em 1,2 s, porta em 2 s, chave parada", { config: 1200, porta: 2000, chave: PARADO, automatica: true }],
  ])("%s", async (_nome, demoras) => {
    const desligado = await conta({ ...demoras, ligado: false });
    expect(desligado.saiuEm).not.toBeNull();
    cleanup();
    const ligado = await conta({ ...demoras, ligado: true });
    expect(screen.queryByText(/bloqueou o pop-up/)).toBeNull();
    // Ou na mesma hora de sempre, ou no fim dos 2 segundos contados do toque.
    expect(ligado.saiuEm).toBeLessThanOrEqual(Math.max(desligado.saiuEm, 2000) + FOLGA_MS);
    expect(ligado.papel).toContain("TOTAL");
  });

  it("a configuração sozinha gastou o prazo: a conta sai na hora, sem o QR Code e com o recado de sempre", async () => {
    const saida = await conta({ ligado: true, config: 3200, chave: PARADO });
    expect(saida.saiuEm).toBeLessThanOrEqual(3200 + FOLGA_MS);
    expect(comQrCode(saida)).toBe(false);
    expect(screen.getByText(/não deu para confirmar a chave\. Confira a internet e tente de novo/)).toBeInTheDocument();
  });

  it("a chave que chegou antes da configuração não é jogada fora: esperar por ela não custou nada", async () => {
    const saida = await conta({ ligado: true, config: 3200, chave: 2600 });
    expect(saida.saiuEm).toBeLessThanOrEqual(3200 + FOLGA_MS);
    expect(comQrCode(saida)).toBe(true);
    expect(screen.queryByText(/sem o QR Code/)).toBeNull();
  });

  it("rede boa: o QR Code sai, e a leitura da chave não segura o papel", async () => {
    const saida = await conta({ ligado: true, config: 120, chave: 150 });
    expect(saida.saiuEm).toBeLessThanOrEqual(150 + FOLGA_MS);
    expect(comQrCode(saida)).toBe(true);
  });

  it("desligada: a resposta da chave é descartada, e ninguém espera por ela", async () => {
    const saida = await conta({ ligado: false, config: 120, chave: PARADO });
    expect(saida.saiuEm).toBeLessThanOrEqual(120 + FOLGA_MS);
    expect(saida.papel).not.toMatch(/pix/i);
    expect(screen.queryByText(/sem o QR Code/)).toBeNull();
  });
});

describe("a conta automática", () => {
  it("usa a configuração que já leu, em vez de ler de novo", async () => {
    const saida = await conta({ ligado: true, config: 120, chave: 150, automatica: true });
    expect(leiturasDe("config")).toBe(1);
    expect(comQrCode(saida)).toBe(true);
    expect(saida.saiuEm).toBeLessThanOrEqual(120 + 150 + FOLGA_MS);
  });

  it("quem não a usa não lê a chave só por abrir o fechamento", async () => {
    esquecerProntoKoraPrinter();
    mock.supabase.reset();
    mock.supabase.setTableResult("config", { data: { key: "config_impressao", value: { pixNaConta: true } }, error: null });
    setAppMock({ tenant: { id: TENANT_DE_TESTE, tema: {} }, currentUser: { role: "caixa" }, redeOnline: true, addonHabilitado: () => false });
    render(<ImpressaoAcoes montarVenda={() => VENDA} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(leiturasDe("config")).toBe(1);
    expect(leiturasDe("chave_pix")).toBe(0);
  });
});
