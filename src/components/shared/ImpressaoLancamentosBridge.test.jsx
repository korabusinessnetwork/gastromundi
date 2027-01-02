// @vitest-environment jsdom
//
// O bridge liga o vigia de impressão ao toast do caixa: sem essa ligação, a
// falha do pedido vindo do celular volta a ir só para o console.
import { describe, it, expect, vi } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";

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

  // Rodada 235, ajuste 1: a saída monta a tela do zero.
  const FIXO = "Pedido da Comanda 8 lançado, mas não saiu na produção: Impressora sem papel.";
  const avisarFixo = () => act(() => capturado.props.notify(FIXO, "err", { fixo: true }));

  it("o aviso fixo volta na montagem seguinte do mesmo estabelecimento, até alguém tocar em Entendi", () => {
    render(<ImpressaoLancamentosBridge estabelecimento="loja-1" />).unmount();
    // A impressão terminou depois da saída, com a tela já desmontada.
    avisarFixo();

    const outra = render(<ImpressaoLancamentosBridge estabelecimento="loja-2" />);
    expect(screen.queryByRole("alert")).toBeNull();
    outra.unmount();

    const volta = render(<ImpressaoLancamentosBridge estabelecimento="loja-1" />);
    expect(screen.getByRole("alert").textContent).toContain("Comanda 8");
    fireEvent.click(screen.getByRole("button", { name: "Entendi" }));
    expect(screen.queryByRole("alert")).toBeNull();
    volta.unmount();

    render(<ImpressaoLancamentosBridge estabelecimento="loja-1" />);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("sem estabelecimento conhecido, o aviso vale só para aquela tela", () => {
    const tela = render(<ImpressaoLancamentosBridge />);
    avisarFixo();
    expect(screen.getByRole("alert").textContent).toContain("Comanda 8");
    tela.unmount();
    render(<ImpressaoLancamentosBridge />);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
