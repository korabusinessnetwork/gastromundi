// @vitest-environment jsdom
// Ajuste 2 da revisão da rodada 340: a frase nasce no alto da página, e tudo desce. O segundo toque do mesmo gesto
// caía no Entendi, e a frase sumia sem ninguém ler, ou no produto que desceu para baixo do dedo.
import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { render, screen, fireEvent, act } from "@testing-library/react";
import AvisoPorLer from "./AvisoPorLer";

const segura = () => document.querySelector(".aviso-por-ler__segura");
const passam = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
afterEach(() => { vi.useRealTimers(); });

describe("a frase que espera a pessoa ler", () => {
  it("logo que aparece, a página segura o toque; depois o solta", async () => {
    vi.useFakeTimers();
    render(<AvisoPorLer texto="O pedido saiu." onLi={vi.fn()} />);
    expect(segura()).toBeInTheDocument();
    await passam(590);
    expect(segura()).toBeInTheDocument();
    await passam(20);
    expect(segura()).not.toBeInTheDocument();
  });

  it("o que segura cobre a página inteira, com o Entendi", () => {
    const css = readFileSync(join(__dirname, "AvisoPorLer.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const regra = css.match(/\.aviso-por-ler__segura \{([^}]*)\}/)[1];
    expect(regra).toMatch(/position: fixed;\s*inset: 0;/);
    expect(regra).not.toMatch(/pointer-events: none|display: none/);
  });

  it("não é barreira para o teclado nem para o leitor de tela: o Entendi atende na hora", () => {
    const onLi = vi.fn();
    render(<AvisoPorLer texto="O pedido saiu." onLi={onLi} />);
    expect(segura()).toHaveAttribute("aria-hidden", "true");
    const botao = screen.getByRole("button", { name: "Entendi" });
    expect(botao).toBeEnabled();
    // Enter e a ação do leitor de tela chegam direto no botão, sem passar pelo ponto da tela.
    botao.focus();
    fireEvent.click(botao);
    expect(onLi).toHaveBeenCalledTimes(1);
  });

  it("a frase que muda segura de novo", async () => {
    vi.useFakeTimers();
    const tela = render(<AvisoPorLer texto="Uma." onLi={vi.fn()} />);
    await passam(700);
    tela.rerender(<AvisoPorLer texto="Outra." onLi={vi.fn()} />);
    expect(segura()).toBeInTheDocument();
    await passam(610);
    expect(segura()).not.toBeInTheDocument();
  });
});
