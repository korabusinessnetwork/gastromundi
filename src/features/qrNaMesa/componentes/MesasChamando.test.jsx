// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import MesasChamando from "./MesasChamando";

const AGORA = Date.parse("2026-12-24T23:14:00Z");
const chamado = (campos = {}) => ({ id: "a", mesa: "5", motivo: "garcom", vez: 1, chamado_em: "2026-12-24T23:11:00Z", atendido_em: null, ...campos });
let agora;
beforeEach(() => { agora = AGORA; vi.spyOn(Date, "now").mockImplementation(() => agora); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("a faixa das mesas que chamaram", () => {
  it("sem chamado não ocupa lugar nenhum", () => {
    const { container } = render(<MesasChamando chamados={[]} onAtender={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("diz a mesa, o que ela quer e há quanto tempo; na conta com mais de uma comanda, diz por que veio para cá", () => {
    render(<MesasChamando chamados={[chamado(), chamado({ id: "b", mesa: "7", motivo: "conta" })]} onAtender={vi.fn()} />);
    const [cinco, sete] = screen.getAllByRole("listitem");
    expect(cinco).toHaveTextContent("Mesa 5Chama o garçom há 3 min");
    expect(cinco).not.toHaveTextContent("Confira");
    expect(sete).toHaveTextContent("Mesa 7Pede a conta há 3 min");
    expect(sete).toHaveTextContent("Confira na mesa de qual comanda é");
  });

  it("o tempo anda sozinho com a tela parada", () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    render(<MesasChamando chamados={[chamado()]} onAtender={vi.fn()} />);
    agora += 2 * 60_000;
    act(() => { vi.advanceTimersByTime(20_000); });
    expect(screen.getByText("Chama o garçom há 5 min")).toBeInTheDocument();
  });

  it("um toque atende aquela mesa, e o botão espera a resposta", async () => {
    let responder;
    const onAtender = vi.fn(() => new Promise((r) => { responder = r; }));
    render(<MesasChamando chamados={[chamado(), chamado({ id: "b", mesa: "7" })]} onAtender={onAtender} />);
    const botao = screen.getByRole("button", { name: "Já vou, Mesa 7" });
    fireEvent.click(botao);
    fireEvent.click(botao);
    expect(onAtender).toHaveBeenCalledTimes(1);
    expect(onAtender.mock.calls[0][0].id).toBe("b");
    expect(botao).toBeDisabled();
    await act(async () => { responder(); });
    expect(botao).toBeEnabled();
  });

  it("o segundo toque de um toque repetido não atende a mesa seguinte, que subiu para o lugar", () => {
    const onAtender = vi.fn();
    const { rerender } = render(<MesasChamando chamados={[chamado(), chamado({ id: "b", mesa: "7" })]} onAtender={onAtender} />);
    agora += 5_000;
    rerender(<MesasChamando chamados={[chamado({ id: "b", mesa: "7" })]} onAtender={onAtender} />);
    agora += 300;
    fireEvent.click(screen.getByRole("button", { name: "Já vou, Mesa 7" }));
    expect(onAtender).not.toHaveBeenCalled();
    agora += 1_000;
    fireEvent.click(screen.getByRole("button", { name: "Já vou, Mesa 7" }));
    expect(onAtender).toHaveBeenCalledTimes(1);
  });
});
