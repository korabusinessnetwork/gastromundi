// @vitest-environment jsdom
//
// Pedido do dono (2026-12-12): no bloqueio, a tela de pagamento fica aberta.
// Quem paga (admin e gerente) compra os dias ali mesmo; os outros papéis sabem
// quem pode pagar.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

const recarga = vi.hoisted(() => ({ props: null }));
vi.mock("@/features/configuracoes/desktop/RecargaAssinatura", () => ({
  default: (props) => { recarga.props = props; return <section aria-label="Comprar dias">compra</section>; },
}));

import { setAppMock } from "@/test/mockApp";
import AssinaturaBloqueada from "./AssinaturaBloqueada";

beforeEach(() => { recarga.props = null; });

describe("AssinaturaBloqueada com a compra de dias aberta", () => {
  it("admin vê a compra de dias na própria tela de bloqueio", () => {
    setAppMock({ currentUser: { name: "Ana", role: "admin" } });
    render(<AssinaturaBloqueada />);
    expect(screen.getByRole("region", { name: "Comprar dias" })).toBeInTheDocument();
    expect(screen.getByText(/Compre mais dias abaixo/)).toBeInTheDocument();
  });

  it("gerente também paga", () => {
    setAppMock({ currentUser: { name: "Gil", role: "gerente" } });
    render(<AssinaturaBloqueada />);
    expect(screen.getByRole("region", { name: "Comprar dias" })).toBeInTheDocument();
  });

  it("caixa e garçom não veem a compra, e sabem quem pode pagar", () => {
    setAppMock({ currentUser: { name: "Caio", role: "caixa" } });
    render(<AssinaturaBloqueada />);
    expect(screen.queryByRole("region", { name: "Comprar dias" })).toBeNull();
    expect(screen.getByText(/Peça ao dono ou ao gerente/)).toBeInTheDocument();
  });

  it("quando o pagamento confirma, a tela recarrega para liberar o sistema", async () => {
    setAppMock({ currentUser: { name: "Ana", role: "admin" } });
    const reload = vi.fn();
    const original = window.location;
    Object.defineProperty(window, "location", { configurable: true, value: { ...original, reload } });
    render(<AssinaturaBloqueada />);
    await act(async () => { recarga.props.aoFicarEmDia(); });
    expect(reload).toHaveBeenCalled();
    Object.defineProperty(window, "location", { configurable: true, value: original });
  });
});
