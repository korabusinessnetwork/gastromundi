// @vitest-environment jsdom
//
// Rodada 323: "Imprimir conta" com o QR Code do Pix. Do toque até o papel, com
// as regras e o desenho de verdade: só o banco, o programa da impressora e a
// janela do navegador são falsos.
import { StrictMode } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
const banco = vi.hoisted(() => ({ config: {}, chave: null, ler: null }));
vi.mock("@/features/impressao/dados/impressao", async (original) => ({
  ...(await original()),
  buscarConfigImpressao: vi.fn(async () => ({ data: banco.config, error: null })),
}));
vi.mock("@/features/caixa/dados/chavePix", async (original) => ({ ...(await original()), pedirChavePix: vi.fn(() => { const resposta = banco.ler(); return () => resposta; }) }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
const programa = vi.hoisted(() => ({ pronto: false, resposta: null }));
vi.mock("@/features/ponte/dados/ponte", () => ({
  koraPrinterPronto: vi.fn(async () => programa.pronto),
  enviarDocumentoPonte: vi.fn(async () => programa.resposta),
  enviarImpressaoPonte: vi.fn(),
}));
vi.mock("@/lib/qrCodeSvg", () => ({ montarSvgQrCode: vi.fn(async (codigo) => `<svg>${codigo}</svg>`) }));

import { setAppMock } from "@/test/mockApp";
import { pedirChavePix } from "@/features/caixa/dados/chavePix";
import { buscarConfigImpressao } from "@/features/impressao/dados/impressao";
import { enviarDocumentoPonte } from "@/features/ponte/dados/ponte";
import ImpressaoAcoes from "./ImpressaoAcoes";

const CHAVE = { tenant_id: "t1", tipo: "cpf", chave: "52998224725", nome: "Cantina da Praca", cidade: "Sao Paulo" };
const venda = (extra = {}) => ({
  comanda: "7", items: [{ name: "Prato", price: 68.3, qty: 1 }], valorTaxa: 6.83, ajuste: null, valorAjuste: 0, total: 75.13,
  pagamentos: [{ metodo: null, valor: 75.13, recebido: 75.13, troco: 0 }], ...extra,
});

let papeis;
// O que o cliente vê: sem a folha de estilo, e com o desenho do QR Code aberto.
const papel = () => papeis.at(-1).replace(/<style>.*?<\/style>/gs, "").replace(/charset=utf-8,([^"]+)/g, (_, d) => decodeURIComponent(d));
const imprimirConta = async () => { await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Imprimir conta" })); }); };
const montar = (props = {}, app = {}) => {
  setAppMock({ tenant: { id: "t1", nome: "Cantina", tema: {} }, currentUser: { id: 1, username: "ana", role: "caixa" }, redeOnline: true, metodosTef: null, addonHabilitado: () => false, ...app });
  return render(<ImpressaoAcoes montarVenda={() => venda()} {...props} />);
};

beforeEach(() => {
  vi.clearAllMocks();
  banco.config = { pixNaConta: true, perfilImpressora: { driver: "browser-raster", larguraMm: 80 } };
  banco.ler = async () => ({ chave: CHAVE, motivo: null });
  programa.pronto = false;
  programa.resposta = { data: { ok: true, qrCode: true }, error: null };
  papeis = [];
  vi.stubGlobal("open", vi.fn(() => ({ document: { write: (h) => papeis.push(h), close: () => {} }, focus: () => {}, print: () => {} })));
});
afterEach(() => vi.unstubAllGlobals());

describe("Imprimir conta com o QR Code do Pix", () => {
  it("o papel e o QR Code dizem o total que está na tela, com a taxa", async () => {
    montar();
    await imprimirConta();
    expect(papel()).toContain("540575.13");
    expect(papel()).toMatch(/TOTAL<\/span><span[^>]*>R\$ 75,13/);
    expect(papel()).toContain("Recebe: Cantina da Praca");
    expect(screen.getByText("Enviado para impressão")).toBeInTheDocument();
    expect(screen.queryByText(/sem o QR Code/)).toBeNull();
    expect(pedirChavePix.mock.calls[0][0]).toBe("t1");
  });

  it("cada conta lê a chave de novo: a trocada pelo administrador vale já na próxima, com a tela aberta", async () => {
    montar();
    await imprimirConta();
    expect(papel()).toContain("52998224725");
    banco.ler = async () => ({ chave: { ...CHAVE, tipo: "cnpj", chave: "11222333000181" }, motivo: null });
    await imprimirConta();
    expect(papel()).toContain("11222333000181");
    expect(papel()).not.toContain("52998224725");
  });

  it("desligado, que é o padrão: a conta de sempre, sem esperar a chave e sem aviso", async () => {
    banco.config = { perfilImpressora: { driver: "browser-raster" } };
    banco.ler = () => new Promise(() => {});
    montar();
    await imprimirConta();
    expect(papel()).not.toMatch(/pix/i);
    expect(screen.queryByText(/sem o QR Code/)).toBeNull();
  });

  it.each([
    ["conta dividida", { pagamentos: [{ metodo: "pix", valor: 40 }, { metodo: null, valor: 35.13 }] }, {}, /porque está dividida/, 1],
    ["cartão já escolhido", { pagamentos: [{ metodo: "credito", valor: 75.13 }] }, {}, /a forma de pagamento escolhida é outra/, 1],
    ["garçom", {}, { currentUser: { id: 2, role: "garcom" } }, /só sai para caixa, gerente ou administrador/, 0],
    ["sem internet", {}, { redeOnline: false }, /não deu para confirmar a chave/, 0],
  ])("%s: a conta sai na hora, sem QR Code, e a tela diz por quê", async (_nome, daVenda, app, frase, leituras) => {
    banco.ler = () => new Promise(() => {});
    montar({ montarVenda: () => venda(daVenda) }, app);
    await imprimirConta();
    expect(papel()).toContain("TOTAL");
    expect(papel()).not.toContain("Pague com Pix");
    expect(screen.getByText(frase)).toBeInTheDocument();
    // Dividir e trocar a forma podem mudar até o papel: a chave é pedida, e ninguém a espera.
    expect(pedirChavePix).toHaveBeenCalledTimes(leituras);
  });

  it.each([
    ["Pix marcado para a maquininha", { addonHabilitado: (a) => a === "tef", metodosTef: ["pix"] }],
    ["Pix desligado nas formas de pagamento", { meiosPagamento: ["dinheiro", "credito"] }],
  ])("%s: sem QR Code e sem recado repetido em toda conta", async (_nome, app) => {
    montar({}, app);
    await imprimirConta();
    expect(papel()).not.toContain("Pague com Pix");
    expect(screen.queryByText(/sem o QR Code/)).toBeNull();
    expect(pedirChavePix).not.toHaveBeenCalled();
  });

  it.each([
    ["dividida", { pagamentos: [{ metodo: null, valor: 37.57 }, { metodo: null, valor: 37.56 }] }],
    ["com outra forma escolhida", { pagamentos: [{ metodo: "credito", valor: 75.13 }] }],
  ])("a loja já não tem chave Pix, e a conta está %s: sem recado que manda olhar um QR Code que não existe", async (_nome, daVenda) => {
    banco.ler = async () => ({ chave: null, motivo: "sem_chave" });
    montar({ montarVenda: () => venda(daVenda) });
    await imprimirConta();
    expect(papel()).toContain("TOTAL");
    expect(screen.queryByText(/sem o QR Code/)).toBeNull();
  });

  it("não deu para confirmar a chave: a conta sai sem o QR Code e diz o que fazer", async () => {
    banco.ler = async () => ({ chave: null, motivo: "sem_certeza" });
    montar();
    await imprimirConta();
    expect(papel()).not.toContain("Pague com Pix");
    expect(screen.getByText(/Confira a internet e tente de novo/)).toBeInTheDocument();
  });

  it("a conta mudou enquanto a chave vinha: vale a da tela na hora de imprimir, no papel e no QR Code", async () => {
    let responder;
    banco.ler = () => new Promise((r) => { responder = r; });
    const { rerender } = montar();
    await imprimirConta();
    rerender(<ImpressaoAcoes montarVenda={() => venda({ ajuste: { tipo: "desconto" }, valorAjuste: -5.13, total: 70 })} />);
    await act(async () => { responder({ chave: CHAVE, motivo: null }); });
    expect(papel()).toContain("540570.00");
    expect(papel()).toMatch(/TOTAL<\/span><span[^>]*>R\$ 70,00/);
  });

  it("dividiram a conta enquanto a chave vinha: sai sem o QR Code do total", async () => {
    let responder;
    banco.ler = () => new Promise((r) => { responder = r; });
    const { rerender } = montar();
    await imprimirConta();
    rerender(<ImpressaoAcoes montarVenda={() => venda({ pagamentos: [{ metodo: null, valor: 37.57 }, { metodo: null, valor: 37.56 }] })} />);
    await act(async () => { responder({ chave: CHAVE, motivo: null }); });
    expect(papel()).not.toContain("Pague com Pix");
    expect(screen.getByText(/porque está dividida/)).toBeInTheDocument();
  });

  it.each([
    ["estava dividida no toque e juntaram", { pagamentos: [{ metodo: null, valor: 37.57 }, { metodo: null, valor: 37.56 }] }, {}],
    ["era crédito no toque e trocaram para Pix", { pagamentos: [{ metodo: "credito", valor: 75.13 }] }, { pagamentos: [{ metodo: "pix", valor: 75.13 }] }],
  ])("%s antes de imprimir: vale a conta do papel, com o QR Code", async (_nome, noToque, noPapel) => {
    let configurar;
    const { rerender } = montar({ montarVenda: () => venda(noToque) });
    // Depois de montar: abrir o fechamento também lê a configuração, e gastaria esta espera.
    buscarConfigImpressao.mockReturnValueOnce(new Promise((r) => { configurar = r; }));
    await imprimirConta();
    expect(papeis).toHaveLength(0);
    rerender(<ImpressaoAcoes montarVenda={() => venda(noPapel)} />);
    await act(async () => { configurar({ data: banco.config, error: null }); });
    expect(papel()).toContain("540575.13");
    expect(screen.queryByText(/sem o QR Code/)).toBeNull();
  });

  it("a conta foi paga (ou desistiram dela) enquanto a chave vinha: o papel sai sem convite para pagar", async () => {
    let responder;
    banco.ler = () => new Promise((r) => { responder = r; });
    const { unmount } = montar();
    await imprimirConta();
    unmount();
    await act(async () => { responder({ chave: CHAVE, motivo: null }); });
    expect(papeis).toHaveLength(1);
    expect(papel()).toContain("TOTAL");
    expect(papel()).not.toContain("Pague com Pix");
  });

  it("a conta que sai sozinha ao abrir o fechamento segue a mesma regra, uma vez só", async () => {
    banco.config = { ...banco.config, imprimirContaNoCheckout: true };
    setAppMock({ tenant: { id: "t1", tema: {} }, currentUser: { role: "caixa" }, redeOnline: true, addonHabilitado: () => false });
    await act(async () => { render(<ImpressaoAcoes montarVenda={() => venda()} />); });
    expect(papeis).toHaveLength(1);
    expect(papel()).toContain("540575.13");
  });

  it("no modo estrito do React a tela continua valendo como aberta", async () => {
    setAppMock({ tenant: { id: "t1", tema: {} }, currentUser: { role: "caixa" }, redeOnline: true, addonHabilitado: () => false });
    render(<StrictMode><ImpressaoAcoes montarVenda={() => venda()} /></StrictMode>);
    await imprimirConta();
    expect(papel()).toContain("540575.13");
  });
});

describe("pelo Kora Printer", () => {
  beforeEach(() => { programa.pronto = true; });

  it("o documento vai com o código pronto, e o programa novo confirma", async () => {
    montar();
    await imprimirConta();
    const { documento } = enviarDocumentoPonte.mock.calls[0][0];
    expect(documento.pix).toMatchObject({ valor: 75.13, nome: "Cantina da Praca" });
    expect(documento.pix.codigo).toContain("540575.13");
    expect(screen.queryByText(/sem o QR Code/)).toBeNull();
  });

  it("programa antigo: a conta sai certa e a tela diz que falta atualizar", async () => {
    programa.resposta = { data: { ok: true, id: "x", estado: "na_fila" }, error: null };
    montar();
    await imprimirConta();
    // Um recado só: "a conta foi" já diz que ela saiu.
    expect(screen.queryByText("Enviado para impressão")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(/A conta foi sem o QR Code do Pix\. Abra o Kora Printer e toque em Procurar atualização/);
  });

  it("a conta não saiu: só o erro, sem falar de QR Code", async () => {
    programa.resposta = { data: null, error: { message: "O Kora Printer não está aberto neste computador." } };
    montar();
    await imprimirConta();
    expect(screen.getByText(/não está aberto/)).toBeInTheDocument();
    expect(screen.queryByText(/sem o QR Code/)).toBeNull();
  });

  it("o aviso de uma conta some quando a próxima começa", async () => {
    programa.resposta = { data: { ok: true, id: "x" }, error: null };
    montar();
    await imprimirConta();
    expect(screen.getByText(/toque em Procurar atualização/)).toBeInTheDocument();
    // A próxima nem saiu: sobra só o erro dela.
    programa.resposta = { data: null, error: { message: "O Kora Printer não está aberto neste computador." } };
    await imprimirConta();
    expect(screen.queryByText(/toque em Procurar atualização/)).toBeNull();
    expect(screen.getByText(/não está aberto/)).toBeInTheDocument();
  });
});
