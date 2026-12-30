// @vitest-environment jsdom
// Rodada 341: o item Manuais no pé do menu, para toda a equipe.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Routes, Route } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));

import { setAppMock, renderWithProviders } from "@/test/mockApp";
import { getPermissions } from "@/constants/roles";
import Sidebar from "./Sidebar";

function abrirMenu(role, { permissions = getPermissions(role), props = {}, onde = "/app/cozinha" } = {}) {
  setAppMock({ currentUser: { id: 1, name: "Bia", username: "bia", role, permissions } });
  const menu = <Sidebar caixaAberto onFechamento={vi.fn()} onAbertura={vi.fn()} onLogout={vi.fn()} {...props} />;
  return renderWithProviders(
    <Routes>
      <Route path="/app/manuais" element={<>{menu}<p>Página dos Manuais</p></>} />
      <Route path="*" element={menu} />
    </Routes>,
    { route: onde },
  );
}
const item = () => screen.queryByRole("link", { name: "Manuais" });

beforeEach(() => vi.clearAllMocks());

describe("Sidebar, o item Manuais", () => {
  it.each(["garcom", "caixa", "gerente", "admin"])("o %s vê um só, no pé, ao lado do Reportar algo", (role) => {
    abrirMenu(role);
    expect(screen.getAllByRole("link", { name: "Manuais" })).toHaveLength(1);
    const pe = item().closest(".sidebar__rodape-feedback");
    expect(within(pe).getByRole("button", { name: "Reportar algo" })).toBeInTheDocument();
    expect(within(screen.getByRole("navigation")).queryByText("Manuais")).toBeNull();
  });

  it("abre a página, fecha a gaveta e fica marcado enquanto a página está aberta", async () => {
    const onClose = vi.fn();
    abrirMenu("caixa", { props: { onClose } });
    expect(item()).not.toHaveClass("sidebar__manuais--ativo");
    await userEvent.click(item());
    expect(screen.getByText("Página dos Manuais")).toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(item()).toHaveClass("sidebar__manuais--ativo");
  });

  // A mesma guarda dos outros itens (rodada 334): com pedido não lançado na Frente de
  // Caixa, quem decide a troca de tela é a pergunta de lá.
  it("passa pela pergunta de quem tem pedido não lançado", async () => {
    let continuar;
    const antesDeTrocarDeTela = vi.fn((ir) => { continuar = ir; return true; });
    abrirMenu("caixa", { props: { antesDeTrocarDeTela } });
    await userEvent.click(item());
    expect(antesDeTrocarDeTela).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Página dos Manuais")).toBeNull();
    continuar();
    expect(await screen.findByText("Página dos Manuais")).toBeInTheDocument();
  });

  it("não aparece para quem não tem nenhuma tela nem para cargo desconhecido, e o Reportar algo continua", () => {
    for (const [role, permissions] of [["garcom", {}], ["plataforma", getPermissions("plataforma")]]) {
      const { unmount } = abrirMenu(role, { permissions });
      expect(item(), role).toBeNull();
      expect(screen.getByRole("button", { name: "Reportar algo" })).toBeInTheDocument();
      unmount();
    }
  });
});
