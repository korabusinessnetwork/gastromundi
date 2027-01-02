// @vitest-environment jsdom
// Rodada 350: a camada que segura o segundo toque do mesmo gesto quando a folha de escolhas abre ou sai.
import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, act } from "@testing-library/react";
import SeguraOToque from "./SeguraOToque";

afterEach(() => { vi.useRealTimers(); });

describe("SeguraOToque", () => {
  it("fica por 700 ms, o tempo do carrinho que fecha sozinho, e sai", () => {
    vi.useFakeTimers();
    const { container } = render(<SeguraOToque />);
    act(() => { vi.advanceTimersByTime(690); });
    expect(container.firstChild).not.toBeNull();
    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
    act(() => { vi.advanceTimersByTime(20); });
    expect(container.firstChild).toBeNull();
  });

  it("cobre a tela inteira, por cima da folha de escolhas e das outras, sem pintar nada", () => {
    const css = readFileSync(join(__dirname, "EscolhasSheet.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const regra = (seletor) => css.match(new RegExp(`(?:^|\\})\\s*\\${seletor} \\{([^}]*)\\}`))[1];
    const z = (corpo) => Number(corpo.match(/z-index: (\d+);/)[1]);
    const camada = regra(".segura-o-toque");
    expect(camada).toMatch(/position: fixed;\s*inset: 0;/);
    expect(z(camada)).toBeGreaterThan(z(regra(".escolhas-sheet")));
    expect(camada).not.toMatch(/background|pointer-events|opacity/);
  });
});
