// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
const logAction = vi.fn();
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: (...a) => logAction(...a) }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));

import { supabase } from "@/lib/supabase";
import { guardarTokenDeTeste, tokenDe } from "@/test/sessaoDeTeste";
import { setAppMock, renderWithProviders } from "@/test/mockApp";
import PDVView from "./index";

const DONA = { id: 1, name: "Ana", username: "ana", role: "admin", permissions: { pdv: true, produtos: true, configuracoes: true } };
const VENDA = { id: "v1", total: 10, at: new Date().toISOString(), items: [] };

let n = 0;
const tenantDaVez = () => `t-pdv-${n}`;
/** Estabelecimento novo, com o cardápio, o atendimento e a equipe resolvidos. */
function novo(extra = {}) {
  const tenantId = tenantDaVez();
  return {
    currentUser: DONA, users: [DONA], tenant: { id: tenantId }, configLidaDe: tenantId,
    assinatura: { status: "ativo", statusConfirmado: true }, pending: [], sales: [],
    products: [{ id: 1, name: "Café", price: 8, category: "Cafés", active: true, tenant_id: tenantId }],
    modoPdvConfirmado: true, equipePulada: true, ...extra,
  };
}

const notify = vi.fn();
async function abrir(extra) {
  guardarTokenDeTeste(tokenDe({ tenantId: tenantDaVez(), cargo: "admin" }));
  setAppMock(novo(extra));
  const tela = renderWithProviders(<PDVView notify={notify} />);
  await act(async () => {});
  return tela;
}
const tocar = (nome) => act(async () => { fireEvent.click(screen.getByRole("button", { name: nome })); });

beforeEach(() => { n += 1; vi.clearAllMocks(); supabase.reset(); window.localStorage.clear(); });

describe("Frente de Caixa, Primeiros passos com o caixa fechado", () => {
  it("estabelecimento novo vê o guia no lugar do aviso de caixa fechado", async () => {
    await abrir({ caixaAberto: false, products: [], modoPdvConfirmado: false, equipePulada: false });
    expect(screen.getByRole("heading", { name: "Primeiros passos" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cadastrar produtos" })).toBeInTheDocument();
    expect(screen.queryByText("Caixa fechado")).toBeNull();
  });

  it("recolher traz o aviso de caixa fechado de volta, com o guia numa linha", async () => {
    await abrir({ caixaAberto: false });
    await tocar("Recolher");
    expect(screen.getByText("Caixa fechado")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Primeiros passos.*3 de 4/ })).toBeInTheDocument();
  });

  it("no último passo, o caixa abre ali mesmo, com o registro de quem abriu", async () => {
    const abrirCaixa = vi.fn(async () => ({ error: null }));
    await abrir({ caixaAberto: false, abrirCaixa });
    await tocar("Abrir caixa");
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "0" } });
    await tocar("✓ Abrir Caixa");
    expect(abrirCaixa).toHaveBeenCalledWith(0);
    expect(logAction).toHaveBeenCalledWith("ana", "caixa:abrir", expect.objectContaining({ fundo: 0, name: "Ana", role: "admin" }));
    expect(screen.queryByPlaceholderText("0,00")).toBeNull();
  });

  it("se o caixa não abrir, avisa e deixa tentar de novo", async () => {
    const abrirCaixa = vi.fn(async () => ({ error: { code: "falha", message: "Não deu para abrir o caixa." } }));
    await abrir({ caixaAberto: false, abrirCaixa });
    await tocar("Abrir caixa");
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "50" } });
    await tocar("✓ Abrir Caixa");
    expect(notify).toHaveBeenCalledWith("Não deu para abrir o caixa.", "err");
    expect(screen.getByPlaceholderText("0,00")).toBeInTheDocument();
    expect(logAction).not.toHaveBeenCalled();
  });

  it("caixa já aberto em outro aparelho: avisa e a janela sai", async () => {
    const abrirCaixa = vi.fn(async () => ({ error: { code: "caixa_ja_aberto", message: "O caixa já está aberto." } }));
    await abrir({ caixaAberto: false, abrirCaixa });
    await tocar("Abrir caixa");
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "50" } });
    await tocar("✓ Abrir Caixa");
    expect(notify).toHaveBeenCalledWith("O caixa já está aberto.", "err");
    expect(screen.queryByPlaceholderText("0,00")).toBeNull();
  });

  it("restaurante que já vende continua com o aviso de sempre", async () => {
    supabase.setTableResult("vendas", { data: [{ id: "antiga" }], error: null });
    await abrir({ caixaAberto: false });
    expect(screen.getByText("Caixa fechado")).toBeInTheDocument();
    expect(screen.queryByText("Primeiros passos")).toBeNull();
  });

  it("sem conseguir ler as vendas, também fica o aviso de sempre", async () => {
    supabase.setTableError("vendas", { message: "Failed to fetch" });
    await abrir({ caixaAberto: false });
    expect(screen.getByText("Caixa fechado")).toBeInTheDocument();
    expect(screen.queryByText("Primeiros passos")).toBeNull();
  });
});

describe("Frente de Caixa, Primeiros passos com o caixa aberto", () => {
  it("fica num botão do cabeçalho, no lugar das configurações pendentes, sem cobrir a tela", async () => {
    await abrir({ caixaAberto: true });
    expect(screen.getByRole("button", { name: "Primeiros passos, 3 de 4" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Primeiros passos" })).toBeNull();
    // O mock não tem o Radar ligado: sem o guia, o aviso de configuração apareceria.
    expect(screen.queryByText(/configuraç(ão|ões) pendente/)).toBeNull();
  });

  it("o botão do guia abre a nova comanda", async () => {
    await abrir({ caixaAberto: true });
    await tocar("Primeiros passos, 3 de 4");
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: "Nova comanda" }).at(0)); });
    expect(screen.getByText("Informe o nome ou número da mesa")).toBeInTheDocument();
  });

  it("restaurante que já vende vê as configurações pendentes, como antes", async () => {
    await abrir({ caixaAberto: true, sales: [VENDA] });
    expect(screen.getByText(/configuraç(ão|ões) pendente/)).toBeInTheDocument();
    expect(screen.queryByText(/Primeiros passos/)).toBeNull();
  });

  it("a primeira venda troca o guia pelos parabéns, e o fechar encerra o assunto", async () => {
    const { rerender } = await abrir({ caixaAberto: true });
    setAppMock(novo({ caixaAberto: true, sales: [VENDA] }));
    await act(async () => { rerender(<MemoryRouter><PDVView notify={notify} /></MemoryRouter>); });
    expect(screen.getByText("Parabéns pela primeira venda!")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Primeiros passos/ })).toBeNull();
    // O guia saiu: o que falta configurar volta ao lugar dele.
    expect(screen.getByText(/configuraç(ão|ões) pendente/)).toBeInTheDocument();

    await tocar("Fechar");
    expect(screen.queryByText("Parabéns pela primeira venda!")).toBeNull();
  });
});
