// @vitest-environment jsdom
//
// Rodada 280 (TD068, item 4): o Financeiro e as Notas Emitidas moram na Gestão,
// que pedia Configurações, e o Gerente não tem Configurações de fábrica: as rotas
// abriam para ele (Financeiro e Relatórios), mas o menu não tinha caminho. A
// Gestão passa a abrir também para Financeiro e Relatórios, e as seções sem
// permissão própria passam a pedir Configurações. O Gerente vê só Financeiro,
// Notas Emitidas e Manuais.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { screen } from "@testing-library/react";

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
