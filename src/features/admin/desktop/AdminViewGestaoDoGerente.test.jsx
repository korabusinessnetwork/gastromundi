// @vitest-environment jsdom
//
// Rodada 280 (TD068, item 4): o Financeiro e as Notas Emitidas moram na Gestão,
// que pedia Configurações, e o Gerente não tem Configurações de fábrica: as rotas
// abriam para ele (Financeiro e Relatórios), mas o menu não tinha caminho. A
// Gestão passa a abrir também para Financeiro e Relatórios, e as seções sem
// permissão própria passam a pedir Configurações. O Gerente vê só Financeiro,
// Notas Emitidas e Manuais.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { act, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});

import { setAppMock, renderWithProviders } from "@/test/mockApp";
import { getPermissions } from "@/constants/roles";
import AdminView from "./AdminView";
import { SECOES, PERMISSOES_DA_GESTAO } from "./apoio";

const TOKEN = `x.${btoa(JSON.stringify({ app_metadata: { tenant_id: "t1" } }))}.x`;

/** As seções que gravam nos cadastros do estabelecimento ou na configuração fiscal. */
const GRAVAM_NA_CONFIG = ["fichas", "fornecedores", "compras", "impostos", "notas_fiscais", "config_fiscal", "feedbacks"];

function abrirComo(role, permissions) {
  setAppMock({ currentUser: { id: 1, name: "Pessoa", username: "pessoa", role, permissions } });
  renderWithProviders(<AdminView />);
}

async function cartoes() {
  await screen.findByText("Manuais");
  return [...document.querySelectorAll(".grade-inicial__titulo")].map((el) => el.textContent);
}

beforeEach(() => {
  mockSupabase.current.reset();
  mockSupabase.current.auth.getSession.mockResolvedValue({ data: { session: { access_token: TOKEN } }, error: null });
});

describe("Gestão, cada seção pede a permissão de quem grava nela (rodada 280)", () => {
  it("o Gerente de fábrica vê só Financeiro, Notas Emitidas e Manuais", async () => {
    abrirComo("gerente", getPermissions("gerente"));
    expect(await cartoes()).toEqual(["Financeiro", "Notas Emitidas", "Manuais"]);
  });

  it("o Administrador continua vendo todas as seções", async () => {
    abrirComo("admin", getPermissions("admin"));
    expect(await cartoes()).toEqual(SECOES.map((s) => s.label));
  });

  it("nenhuma seção que grava na configuração aparece sem Configurações", () => {
    for (const s of SECOES.filter((x) => GRAVAM_NA_CONFIG.includes(x.id))) {
      expect(s.perm, `${s.label} pede Configurações`).toBe("configuracoes");
    }
  });

  it("a Gestão abre para quem tem Configurações, Financeiro ou Relatórios, as permissões das seções", () => {
    expect([...PERMISSOES_DA_GESTAO].sort()).toEqual(["configuracoes", "financeiro", "relatorio"]);
  });
});

// Ajuste da rodada 346: os quatro cadastros são só da gerência, também no banco. O
// Caixa com Relatórios abre a Gestão para Notas Emitidas e Manuais, e lia um aviso de
// falha que nenhum "Tentar de novo" resolvia.
describe("Gestão, quem não é da gerência nem pede os cadastros (ajuste da rodada 346)", () => {
  const supa = () => mockSupabase.current;
  const COM_RELATORIOS = { ...getPermissions("caixa"), relatorio: true };
  const CAIXA = { id: 9, name: "Nina", username: "nina", role: "caixa", permissions: COM_RELATORIOS };
  const GIL = { id: 2, name: "Gil", username: "gil", role: "gerente", permissions: { ...getPermissions("gerente"), configuracoes: true } };
  const LIA = { ...GIL, id: 3, name: "Lia", username: "lia" };
  const respirar = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  const leituras = () => supa().calls.filter((c) => c.method === "select" && c.table === "config").length;
  const contagens = () => supa().calls.filter((c) => c.method === "select" && c.table === "notas_fiscais").length;
  const contador = (secao) => screen.getByText(secao).closest("button").querySelector(".grade-inicial__contador").textContent;
  const tela = () => <MemoryRouter><AdminView /></MemoryRouter>;
  const como = (currentUser) => setAppMock({ currentUser });

  beforeEach(() => {
    supa().setTableResult("config", { data: [], error: null });
    supa().setRpcResult("assinatura_atual_ativa", { data: true, error: null });
    supa().setRpcResult("gestao_ativa_no_cadastro", { data: false, error: null });
  });

  it("o Caixa com Relatórios vê Notas Emitidas e Manuais, sem aviso, sem carregar e sem leitura nenhuma", async () => {
    como(CAIXA);
    renderWithProviders(<AdminView />);
    // Na hora, sem passar por "Carregando...".
    expect([...document.querySelectorAll(".grade-inicial__titulo")].map((el) => el.textContent)).toEqual(["Notas Emitidas", "Manuais"]);
    expect(screen.queryByText("Carregando...")).toBeNull();
    await respirar();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(supa().calls).toEqual([]);
  });

  it("o gerente que o banco diz não ser da gerência ativa continua lendo que falhou", async () => {
    como(GIL);
    renderWithProviders(<AdminView />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/não deu para carregar os dados do administrativo/i);
    expect(contador("Fornecedores")).toBe("Abrir");
  });

  it("no mesmo aparelho, o gerente que entra depois do Caixa lê os cadastros, e outro gerente lê de novo", async () => {
    como(CAIXA);
    const { rerender } = renderWithProviders(<AdminView />);
    await respirar();
    expect(leituras()).toBe(0);

    supa().setTableResult("config", { data: [{ key: "fornecedores", value: [{ id: "f1", nome: "Distribuidora Sul" }] }], error: null });
    supa().setTableResult("notas_fiscais", { count: 4, error: null });
    como(GIL);
    rerender(tela());
    expect(screen.getByText("Carregando...")).toBeInTheDocument();
    await waitFor(() => expect(contador("Fornecedores")).toBe("1 registro"));
    expect(contador("Notas de Entrada")).toBe("4 registros");
    expect([leituras(), contagens()]).toEqual([1, 1]);

    // O que a pessoa anterior leu não aparece para a que entra.
    supa().setTableResult("config", { data: [{ key: "fornecedores", value: [] }], error: null });
    como(LIA);
    rerender(tela());
    expect(screen.queryByText("1 registro")).toBeNull();
    await waitFor(() => expect(contador("Fornecedores")).toBe("0 registros"));
    expect(leituras()).toBe(2);
  });

  // O cadastro é relido com a tela aberta, e o cargo muda sem a pessoa sair.
  it("quem deixa de ser da gerência com a Gestão aberta para de ver as contagens, e quem volta lê de novo", async () => {
    supa().setTableResult("config", { data: [{ key: "fornecedores", value: [{ id: "f1", nome: "Distribuidora Sul" }] }], error: null });
    como(GIL);
    const { rerender } = renderWithProviders(<AdminView />);
    await waitFor(() => expect(contador("Fornecedores")).toBe("1 registro"));
    como({ ...CAIXA, id: GIL.id });
    rerender(tela());
    await respirar();
    expect(screen.queryByText("Fornecedores")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    como(GIL);
    rerender(tela());
    await waitFor(() => expect(leituras()).toBe(2));
    expect(contador("Fornecedores")).toBe("1 registro");
  });
});
