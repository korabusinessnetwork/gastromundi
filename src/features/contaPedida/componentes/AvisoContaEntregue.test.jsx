// @vitest-environment jsdom
// Ajuste 1 da revisão da rodada 252: o aviso de Conta entregue com Desfazer.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import AvisoContaEntregue from "./AvisoContaEntregue";

const SETE = { id: "c7", comanda: "7" };
let onSumir;
let onDesfazer;
const aviso = (comanda) => <AvisoContaEntregue comanda={comanda} onDesfazer={onDesfazer} onSumir={onSumir} />;
const passar = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => { vi.useFakeTimers(); onSumir = vi.fn(); onDesfazer = vi.fn(() => Promise.resolve()); });
afterEach(() => { vi.useRealTimers(); });

describe("aviso de Conta entregue com Desfazer", () => {
  it("fica o bastante para a pessoa perceber o engano, e some sozinho", async () => {
    render(aviso(SETE));
    expect(screen.getByRole("status")).toHaveTextContent("Conta entregue, Comanda 7.");
    await passar(7_000);
    expect(onSumir).not.toHaveBeenCalled();
    await passar(1_500);
    expect(onSumir).toHaveBeenCalledTimes(1);
  });

  it("não some enquanto o banco responde, e dois toques desfazem uma vez só", async () => {
    let responder;
    onDesfazer = vi.fn(() => new Promise((r) => { responder = r; }));
    const { rerender } = render(aviso(null));
    rerender(aviso(SETE));
    onSumir.mockClear();
    await passar(1_000);
    const botao = screen.getByRole("button", { name: "Desfazer a entrega da conta, Comanda 7" });
    fireEvent.click(botao);
    fireEvent.click(botao);
    expect(botao).toBeDisabled();
    await passar(20_000);
    expect(onSumir).not.toHaveBeenCalled();
    expect(onDesfazer).toHaveBeenCalledTimes(1);
    expect(onDesfazer).toHaveBeenCalledWith(SETE);
    await act(async () => { responder(); });
    expect(botao).toBeEnabled();
  });

  it("sem comanda para desfazer (ela saiu, ou pediu a conta de novo), nada aparece e o aviso é esquecido", () => {
    const { rerender, container } = render(aviso(SETE));
    rerender(aviso(null));
    expect(container).toBeEmptyDOMElement();
    expect(onSumir).toHaveBeenCalled();
  });
});
