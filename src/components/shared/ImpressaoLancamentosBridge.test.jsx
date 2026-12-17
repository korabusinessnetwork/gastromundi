// @vitest-environment jsdom
//
// O bridge liga o vigia de impressão ao toast do caixa: sem essa ligação, a
// falha do pedido vindo do celular volta a ir só para o console.
import { describe, it, expect, vi } from "vitest";
import { render, screen, act } from "@testing-library/react";

const capturado = vi.hoisted(() => ({ props: null }));

vi.mock("@/context/AppContext", () => ({
  useSessao: () => ({ isMobile: false, currentUser: { username: "caixa" }, loading: false }),
  useComandas: () => ({ pending: [] }),
}));
vi.mock("@/hooks/useImpressaoLancamentos", () => ({
  useAparelhoImprime: () => true,
  useImpressaoLancamentos: (props) => { capturado.props = props; },
}));

import ImpressaoLancamentosBridge from "./ImpressaoLancamentosBridge";

describe("ImpressaoLancamentosBridge", () => {
  it("passa o canal de aviso ao vigia e mostra o aviso na tela do caixa", () => {
    render(<ImpressaoLancamentosBridge />);
    expect(capturado.props.ativo).toBe(true);
    expect(typeof capturado.props.notify).toBe("function");

    act(() => capturado.props.notify("Pedido da Comanda 12 lançado, mas não saiu na produção. Confira a impressora.", "err"));
    expect(screen.getByRole("status").textContent).toContain("Pedido da Comanda 12 lançado, mas não saiu na produção");
  });
});
