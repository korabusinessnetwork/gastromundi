// @vitest-environment jsdom
//
// Rodada 230: a venda rápida do celular mostra o QR Code do Pix com o valor
// exato. Aqui a chave vem do banco falso e o código é montado de verdade.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";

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
const finalizarPagamento = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock("@/features/pdv/hooks/useFinalizarPagamento", () => ({ useFinalizarPagamento: () => ({ finalizarPagamento }) }));
vi.mock("@/features/impressao/regras/drivers", () => ({ imprimirDocumento: vi.fn(() => Promise.resolve({ ok: true })) }));
vi.mock("@/lib/qrCodeSvg", () => ({ montarSvgQrCode: vi.fn(async (codigo) => `<svg>${codigo}</svg>`) }));

import { setAppMock } from "@/test/mockApp";
import { guardarCopiaDaChavePix } from "@/features/caixa/dados/chavePix";
import { guardarTokenDeTeste, TENANT_DE_TESTE } from "@/test/sessaoDeTeste";
import PdvModulo from "./PdvModulo";

const CAFE = { id: 1, name: "Café", price: 6.35, category: "Bebidas" };
const CHAVE = { tenant_id: "t1", tipo: "cnpj", chave: "11222333000181", nome: "Cantina A", cidade: "Sao Paulo" };
/** Entra no estabelecimento do mock de contexto ("t1") com este cargo no token. */
const entrarComo = (cargo) => window.localStorage.setItem("sb-teste-auth-token", JSON.stringify({ access_token: `x.${btoa(JSON.stringify({ app_metadata: { tenant_id: "t1", gastro_role: cargo } }))}.x` }));
const usuario = (role) => ({ id: 1, username: "u1", name: "U", role, permissions: { pdv: true } });

const clicar = async (alvo) => { await act(async () => { fireEvent.click(alvo); }); };

async function cobrarDoisCafes(metodo) {
  render(<PdvModulo onVoltar={vi.fn()} />);
  const cartao = () => document.querySelector(".pdv-modulo__produto");
  await waitFor(() => expect(cartao()).toBeEnabled());
  await clicar(cartao());
  await clicar(cartao());
  await clicar(screen.getByRole("button", { name: /^Cobrar/ }));
  await clicar(screen.getByRole("button", { name: metodo }));
}

beforeEach(() => {
  vi.clearAllMocks();
  mock.supabase.reset();
  window.localStorage.clear();
  entrarComo("caixa");
  setAppMock({ caixaAberto: true, products: [CAFE], estoque: [], currentUser: usuario("caixa"), redeOnline: true });
});

describe("PDV do celular, Pix com QR Code", () => {
  it("mostra o QR Code com o total exato, e o mesmo botão passa a dizer Recebi o Pix e registra a venda", async () => {
    mock.supabase.setTableResult("chave_pix", { data: [CHAVE], error: null });
    await cobrarDoisCafes(/Pix/);
    const qr = await screen.findByRole("img", { name: "QR Code do Pix de R$ 12,70" });
    const codigo = decodeURIComponent(qr.getAttribute("src"));
    expect(codigo).toContain("011411222333000181");
    expect(codigo).toContain("540512.70");
    expect(screen.getByText(/Cantina A/)).toBeInTheDocument();

    const botao = document.querySelector(".mod-rodape .mod-botao--primario");
    expect(botao).toHaveTextContent("Recebi o Pix de R$ 12,70");
    await clicar(botao);
    expect(finalizarPagamento).toHaveBeenCalledTimes(1);
    expect(finalizarPagamento.mock.calls[0][2]).toMatchObject({ total: 12.7, pagamentos: [{ metodo: "pix", valor: 12.7, recebido: 12.7, troco: 0 }] });
    expect(screen.getByText("Pagamento registrado")).toBeInTheDocument();
  });

  it("em dinheiro não há QR Code e o botão é o de sempre", async () => {
    mock.supabase.setTableResult("chave_pix", { data: [CHAVE], error: null });
    await cobrarDoisCafes(/Dinheiro/);
    expect(screen.queryByRole("img", { name: /QR Code/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Confirmar pagamento" })).toBeEnabled();
  });

  it("sem chave cadastrada, a caixa cobra em Pix como antes, sem aviso nenhum", async () => {
    await cobrarDoisCafes(/Pix/);
    expect(screen.queryByRole("img", { name: /QR Code/ })).toBeNull();
    expect(screen.queryByText(/chave Pix/)).toBeNull();
    await clicar(screen.getByRole("button", { name: "Confirmar pagamento" }));
    expect(finalizarPagamento).toHaveBeenCalledTimes(1);
  });

  it("sem chave cadastrada, o administrador vê o convite discreto", async () => {
    entrarComo("admin");
    setAppMock({ caixaAberto: true, products: [CAFE], estoque: [], currentUser: usuario("admin"), redeOnline: true });
    await cobrarDoisCafes(/Pix/);
    expect(await screen.findByText(/Configurações, Meios de pagamento/)).toHaveTextContent(/chave Pix/);
    expect(screen.getByRole("button", { name: "Confirmar pagamento" })).toBeEnabled();
  });

  it("leitura da chave com falha: cobra como antes, sem convite", async () => {
    setAppMock({ caixaAberto: true, products: [CAFE], estoque: [], currentUser: usuario("admin"), redeOnline: true });
    mock.supabase.setTableError("chave_pix", { code: "42P01", message: "relation does not exist" });
    await cobrarDoisCafes(/Pix/);
    expect(screen.queryByText(/chave Pix/)).toBeNull();
    expect(screen.queryByRole("img", { name: /QR Code/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Confirmar pagamento" })).toBeEnabled();
  });

  it("a chave é lida ao entrar na cobrança, e não quando o módulo abre no começo do turno", async () => {
    const leituras = () => mock.supabase.calls.filter((c) => c.table === "chave_pix" && c.method === "select").length;
    mock.supabase.setTableResult("chave_pix", { data: [CHAVE], error: null });
    render(<PdvModulo onVoltar={vi.fn()} />);
    const cartao = () => document.querySelector(".pdv-modulo__produto");
    await waitFor(() => expect(cartao()).toBeEnabled());
    expect(leituras()).toBe(0);
    await clicar(cartao());
    await clicar(screen.getByRole("button", { name: /^Cobrar/ }));
    expect(leituras()).toBe(1);
    await clicar(screen.getByRole("button", { name: "Voltar" }));
    await clicar(screen.getByRole("button", { name: /^Cobrar/ }));
    expect(leituras()).toBe(2);
  });

  // Ajuste 1 da revisão da rodada 230.
  it("com a rede lenta e uma chave guardada, diz que o QR Code está carregando, sem travar o botão", async () => {
    guardarCopiaDaChavePix(CHAVE);
    let responder;
    mock.supabase.setTableHandler("chave_pix", () => new Promise((r) => { responder = r; }));
    await cobrarDoisCafes(/Pix/);
    expect(screen.getByRole("status")).toHaveTextContent("Carregando o QR Code do Pix...");
    expect(screen.getByRole("button", { name: "Confirmar pagamento" })).toBeEnabled();
    await clicar(screen.getByRole("button", { name: /Dinheiro/ }));
    expect(screen.queryByRole("status")).toBeNull();
    await clicar(screen.getByRole("button", { name: /Pix/ }));
    await act(async () => { responder({ data: [CHAVE], error: null }); });
    expect(await screen.findByRole("img", { name: /12,70/ })).toBeInTheDocument();
    expect(screen.queryByRole("status")).toBeNull();
  });

  // Ajuste da revisão: quem não tem chave via o aviso em toda cobrança em Pix.
  it("com a rede lenta e sem chave guardada, cobra como sempre, sem recado", async () => {
    mock.supabase.setTableHandler("chave_pix", () => new Promise(() => {}));
    await cobrarDoisCafes(/Pix/);
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByText(/QR Code/)).toBeNull();
    expect(screen.getByRole("button", { name: "Confirmar pagamento" })).toBeEnabled();
  });

  it("sem internet usa a chave guardada e avisa, e quando a rede volta o QR Code não some", async () => {
    const tenant = { id: TENANT_DE_TESTE, nome: "Cantina", slug: "cantina", tema: {} };
    const app = (redeOnline) => ({ caixaAberto: true, products: [CAFE], estoque: [], currentUser: usuario("caixa"), tenant, redeOnline });
    const chave = { ...CHAVE, tenant_id: TENANT_DE_TESTE };
    guardarTokenDeTeste();
    guardarCopiaDaChavePix(chave);
    setAppMock(app(false));
    const { rerender } = render(<PdvModulo onVoltar={vi.fn()} />);
    const cartao = () => document.querySelector(".pdv-modulo__produto");
    await waitFor(() => expect(cartao()).toBeInTheDocument());
    // A trava das opções dos produtos sem internet é de outra rodada.
    if (cartao().disabled) { setAppMock(app(true)); rerender(<PdvModulo onVoltar={vi.fn()} />); await waitFor(() => expect(cartao()).toBeEnabled()); setAppMock(app(false)); rerender(<PdvModulo onVoltar={vi.fn()} />); }
    await clicar(cartao());
    await clicar(screen.getByRole("button", { name: /^Cobrar/ }));
    await clicar(screen.getByRole("button", { name: /Pix/ }));
    const qr = await screen.findByRole("img", { name: /6,35/ });
    expect(screen.getByText(/guardada neste aparelho/)).toBeInTheDocument();

    let responder;
    mock.supabase.setTableHandler("chave_pix", () => new Promise((r) => { responder = r; }));
    setAppMock(app(true));
    await act(async () => { rerender(<PdvModulo onVoltar={vi.fn()} />); });
    // O mesmo desenho, sem piscar, com o botão que o caixa já estava olhando.
    expect(screen.getByRole("img", { name: /6,35/ })).toBe(qr);
    expect(screen.getByRole("button", { name: /Recebi o Pix de R\$ 6,35/ })).toBeEnabled();
    await act(async () => { responder({ data: [chave], error: null }); });
    expect(screen.getByRole("img", { name: /6,35/ })).toBe(qr);
    expect(screen.queryByText(/guardada neste aparelho/)).toBeNull();
  });
});
