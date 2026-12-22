// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock };
});
const existeAlgumaVenda = vi.fn();
vi.mock("@/features/caixa/dados/vendas", () => ({ existeAlgumaVenda: () => existeAlgumaVenda() }));
const assinaturaAtivaNoBanco = vi.fn();
vi.mock("@/features/assinatura/dados/assinatura", async () => ({
  ...(await vi.importActual("@/features/assinatura/dados/assinatura")),
  assinaturaAtivaNoBanco: () => assinaturaAtivaNoBanco(),
}));
const listarProdutosDoGuia = vi.fn();
const sessaoEhDoEstabelecimento = vi.fn();
vi.mock("@/features/configuracoes/dados/primeirosPassos", () => ({
  listarProdutosDoGuia: () => listarProdutosDoGuia(),
  sessaoEhDoEstabelecimento: (id) => sessaoEhDoEstabelecimento(id),
}));

import { guardarTokenDeTeste, tokenDe } from "@/test/sessaoDeTeste";
import { setAppMock } from "@/test/mockApp";
import { usePrimeirosPassos } from "./usePrimeirosPassos";

const DONA = { id: 1, name: "Ana", role: "admin", permissions: { pdv: true, produtos: true, configuracoes: true } };
const VENDA = { id: "v1", total: 10 };
/** A tela tem o caixa como aberto, e o banco nunca o viu aberto: a leitura das vendas da abertura falhou. */
const NUNCA_ABERTO = { caixaAberto: true, caixaNuncaAberto: true, sessaoAbertaEm: null };

// O gancho lembra, enquanto a página está aberta, do estabelecimento que já
// conferiu. Um estabelecimento por teste deixa cada um começar do zero.
let n = 0;
let tenantId;
function novo(extra = {}) {
  return {
    currentUser: DONA, users: [DONA], loading: false, tenant: { id: tenantId },
    assinatura: { status: "ativo", statusConfirmado: true },
    configLidaDe: tenantId, modoPdvConfirmado: false, equipePulada: false, products: [], sales: [], caixaAberto: false,
    ...extra,
  };
}

/** Monta o gancho e espera as leituras do banco responderem. */
async function abrir(extra) {
  guardarTokenDeTeste(tokenDe({ tenantId, cargo: "admin" }));
  setAppMock(novo(extra));
  const tela = renderHook(() => usePrimeirosPassos());
  await act(async () => {});
  return {
    ...tela,
    mudar: async (outro) => { setAppMock(novo({ ...extra, ...outro })); await act(async () => { tela.rerender(); }); },
  };
}

beforeEach(() => {
  tenantId = `t-${++n}`;
  window.localStorage.clear();
  existeAlgumaVenda.mockReset().mockResolvedValue({ data: false, error: null });
  assinaturaAtivaNoBanco.mockReset().mockResolvedValue({ data: true, error: null });
  listarProdutosDoGuia.mockReset().mockResolvedValue({ data: [], error: null });
  sessaoEhDoEstabelecimento.mockReset().mockImplementation(async (id) => id === tenantId);
});
afterEach(() => { vi.useRealTimers(); });

describe("usePrimeirosPassos, quando o guia aparece", () => {
  it("estabelecimento novo: só mostra depois que o banco responde", async () => {
    let responder;
    existeAlgumaVenda.mockReturnValue(new Promise((ok) => { responder = ok; }));
    const { result } = await abrir();
    expect(result.current).toMatchObject({ mostra: false, verificando: true });

    await act(async () => { responder({ data: false, error: null }); });
    expect(result.current).toMatchObject({ mostra: true, verificando: false, feitos: 0, total: 4 });
    expect(result.current.proximo.chave).toBe("cardapio");
  });

  it("restaurante com venda na tela: não mostra e nem pergunta ao banco", async () => {
    const { result } = await abrir({ sales: [VENDA] });
    expect(result.current).toMatchObject({ mostra: false, verificando: false, parabens: false });
    expect(existeAlgumaVenda).not.toHaveBeenCalled();
    expect(assinaturaAtivaNoBanco).not.toHaveBeenCalled();
    expect(listarProdutosDoGuia).not.toHaveBeenCalled();
  });

  it("última venda há mais de 90 dias: o app não a carregou, mas o banco conta", async () => {
    existeAlgumaVenda.mockResolvedValue({ data: true, error: null });
    const { result } = await abrir({ sales: [] });
    expect(result.current).toMatchObject({ mostra: false, verificando: false, parabens: false });
    expect(assinaturaAtivaNoBanco).not.toHaveBeenCalled();
    expect(listarProdutosDoGuia).not.toHaveBeenCalled();
  });

  it.each([
    ["a leitura das vendas voltou com erro", () => existeAlgumaVenda.mockResolvedValue({ data: null, error: { message: "Failed to fetch" } })],
    ["a leitura das vendas estourou", () => existeAlgumaVenda.mockRejectedValue(new Error("rede"))],
    ["a resposta das vendas veio torta", () => existeAlgumaVenda.mockResolvedValue({ data: null, error: null })],
    // Ajuste 1 da revisão: com a mensalidade bloqueada, o banco esconde as vendas sem dar erro.
    ["o banco diz que a mensalidade está bloqueada", () => assinaturaAtivaNoBanco.mockResolvedValue({ data: false, error: null })],
    ["o banco não respondeu sobre a mensalidade", () => assinaturaAtivaNoBanco.mockResolvedValue({ data: null, error: { message: "Failed to fetch" } })],
    // Ajuste da revisão: sem sessão valendo, o banco responde como a um visitante, com tudo vazio.
    ["a sessão em uso não é mais deste estabelecimento", () => sessaoEhDoEstabelecimento.mockResolvedValue(false)],
    ["não deu para conferir a sessão", () => sessaoEhDoEstabelecimento.mockRejectedValue(new Error("rede"))],
    ["a leitura do cardápio voltou com erro", () => listarProdutosDoGuia.mockResolvedValue({ data: null, error: { message: "Failed to fetch" } })],
  ])("%s: não mostra, e o Falta configurar volta ao lugar", async (_nome, preparar) => {
    preparar();
    const { result } = await abrir();
    expect(result.current).toMatchObject({ mostra: false, verificando: false });
  });

  it("caixa e garçom não veem nem disparam leitura", async () => {
    const { result } = await abrir({ currentUser: { ...DONA, role: "caixa" } });
    expect(result.current).toMatchObject({ mostra: false, verificando: false });
    expect(existeAlgumaVenda).not.toHaveBeenCalled();
  });

  it("enquanto o sistema carrega, só verifica; a pergunta espera a carga", async () => {
    const tela = await abrir({ loading: true, users: [], configLidaDe: null, tenant: null });
    expect(tela.result.current).toMatchObject({ mostra: false, verificando: true });
    expect(existeAlgumaVenda).not.toHaveBeenCalled();
    await tela.mudar({ loading: false, users: [DONA], configLidaDe: tenantId, tenant: { id: tenantId } });
    expect(tela.result.current.mostra).toBe(true);
  });

  it("produto que o banco tem e a abertura não trouxe conta como cardápio feito", async () => {
    listarProdutosDoGuia.mockResolvedValue({ data: [{ id: 5, category: "Cafés", active: true, tenant_id: tenantId }], error: null });
    const { result } = await abrir({ products: [] });
    expect(result.current.proximo.chave).toBe("atendimento");
  });

  // Ajuste 1 da revisão: o app nasce com o caixa "aberto", e no estabelecimento
  // novo ninguém abriu o caixa ainda. O guia não pode afirmar o contrário.
  it("caixa que nunca foi aberto está por abrir, mesmo com a tela dizendo aberto", async () => {
    const tela = await abrir(NUNCA_ABERTO);
    const venda = () => tela.result.current.passos.find((p) => p.chave === "venda");
    expect(tela.result.current).toMatchObject({ mostra: true, caixaAberto: false, caixaPorAbrir: true });
    expect(venda()).toMatchObject({ titulo: "Abrir o caixa e fazer a primeira venda", acao: "abrir-caixa" });

    await tela.mudar({ sessaoAbertaEm: "2026-12-22T12:00:00.000Z" });
    expect(tela.result.current).toMatchObject({ caixaAberto: true, caixaPorAbrir: false });
    expect(venda()).toMatchObject({ titulo: "Fazer a primeira venda", acao: "nova-comanda" });
  });

  // Ajuste da revisão: a tela tem o caixa como aberto e o banco como fechado. Até
  // saber se é um estabelecimento novo, o guia não afirma nem um nem outro.
  it("enquanto confere, o caixa que nunca foi aberto está em dúvida, e não fechado", async () => {
    let responder;
    existeAlgumaVenda.mockReturnValue(new Promise((ok) => { responder = ok; }));
    const { result } = await abrir(NUNCA_ABERTO);
    expect(result.current).toMatchObject({ mostra: false, verificando: true, conferindoCaixa: true, caixaPorAbrir: false });
    await act(async () => { responder({ data: true, error: null }); });
    expect(result.current).toMatchObject({ mostra: false, conferindoCaixa: false, caixaPorAbrir: false });
  });

  it("a dúvida tem prazo: o banco que não responde não segura a tela de vender", async () => {
    vi.useFakeTimers();
    existeAlgumaVenda.mockReturnValue(new Promise(() => {}));
    const { result } = await abrir(NUNCA_ABERTO);
    expect(result.current.conferindoCaixa).toBe(true);
    act(() => { vi.advanceTimersByTime(5000); });
    expect(result.current).toMatchObject({ mostra: false, verificando: true, conferindoCaixa: false });
  });

  it("caixa fechado de verdade não é dúvida: não espera a conferência para dizer", async () => {
    existeAlgumaVenda.mockReturnValue(new Promise(() => {}));
    const { result } = await abrir({ caixaAberto: false });
    expect(result.current).toMatchObject({ verificando: true, conferindoCaixa: false });
  });

  it("restaurante que já vende sem nunca ter aberto o caixa continua como antes", async () => {
    const { result } = await abrir({ ...NUNCA_ABERTO, sales: [VENDA] });
    expect(result.current).toMatchObject({ mostra: false, caixaPorAbrir: false });
  });

  it("ao voltar de outra tela, já abre com o guia, sem piscar", async () => {
    const primeira = await abrir();
    primeira.unmount();
    existeAlgumaVenda.mockReturnValue(new Promise(() => {}));
    setAppMock(novo());
    const { result } = renderHook(() => usePrimeirosPassos());
    expect(result.current).toMatchObject({ mostra: true, verificando: false });
  });

  it("o que foi conferido num estabelecimento não vale para outro", async () => {
    const primeira = await abrir();
    primeira.unmount();
    tenantId = `t-${++n}`;
    guardarTokenDeTeste(tokenDe({ tenantId, cargo: "admin" }));
    existeAlgumaVenda.mockReturnValue(new Promise(() => {}));
    setAppMock(novo());
    const { result } = renderHook(() => usePrimeirosPassos());
    expect(result.current).toMatchObject({ mostra: false, verificando: true });
  });
});

describe("usePrimeirosPassos, recolher", () => {
  it("recolhe neste aparelho e continua recolhido ao voltar, sem perder o guia", async () => {
    const tela = await abrir();
    expect(tela.result.current.recolhido).toBe(false);
    act(() => tela.result.current.alternarRecolhido());
    expect(tela.result.current).toMatchObject({ recolhido: true, mostra: true });
    tela.unmount();
    const outra = await abrir();
    expect(outra.result.current).toMatchObject({ recolhido: true, mostra: true });
    act(() => outra.result.current.alternarRecolhido());
    expect(outra.result.current.recolhido).toBe(false);
  });
});

describe("usePrimeirosPassos, a primeira venda", () => {
  it("o guia sai e os parabéns entram, até fechar", async () => {
    const tela = await abrir({ caixaAberto: true });
    await tela.mudar({ sales: [VENDA] });
    expect(tela.result.current).toMatchObject({ mostra: false, verificando: false, parabens: true });
    act(() => tela.result.current.fecharParabens());
    expect(tela.result.current).toMatchObject({ mostra: false, parabens: false });
  });

  it("depois de aparecer, some sozinho e não volta em outra tela", async () => {
    const tela = await abrir({ caixaAberto: true });
    await tela.mudar({ sales: [VENDA] });
    vi.useFakeTimers();
    act(() => tela.result.current.aoMostrarParabens());
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(tela.result.current.parabens).toBe(false);
    vi.useRealTimers();
    tela.unmount();
    const outra = await abrir({ sales: [VENDA] });
    expect(outra.result.current.parabens).toBe(false);
  });

  it("quem troca de tela antes de ver ainda recebe os parabéns, uma vez", async () => {
    const tela = await abrir({ caixaAberto: true });
    await tela.mudar({ sales: [VENDA] }); // ainda no pagamento, nada apareceu
    tela.unmount();
    const outra = await abrir({ sales: [VENDA] });
    expect(outra.result.current.parabens).toBe(true);
  });

  it("o caixa que entra depois no mesmo aparelho não recebe os parabéns do dono", async () => {
    const tela = await abrir({ caixaAberto: true });
    await tela.mudar({ sales: [VENDA] });
    tela.unmount();
    const outra = await abrir({ sales: [VENDA], currentUser: { ...DONA, id: 9, role: "caixa" } });
    expect(outra.result.current.parabens).toBe(false);
  });

  it("venda que o banco recusou sai da tela e o guia volta", async () => {
    const tela = await abrir({ caixaAberto: true });
    await tela.mudar({ sales: [VENDA] });
    await tela.mudar({ sales: [] });
    expect(tela.result.current).toMatchObject({ mostra: true, parabens: false });
  });
});
