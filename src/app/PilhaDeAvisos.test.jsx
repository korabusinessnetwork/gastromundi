// @vitest-environment jsdom
// Rodada 348: os avisos do alto ficam um embaixo do outro, e a caixa em volta deles não engole o toque da tela de baixo.
import { describe, it, expect, afterEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, act, cleanup } from "@testing-library/react";
import PilhaDeAvisos from "./PilhaDeAvisos";

const css = readFileSync(join(__dirname, "PilhaDeAvisos.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const regra = (seletor) => css.split("}").find((r) => r.split("{")[0].trim().split(/,\s*/).includes(seletor))?.split("{")[1] ?? "";
const CAIXAS = { "o-aviso": [12, 12, 348, 380], "aviso-por-ler": [16, 10, 344, 149] };

afterEach(() => { cleanup(); document.body.innerHTML = ""; vi.restoreAllMocks(); });

it("a caixa em volta deixa o toque passar, e só os avisos respondem", () => {
  expect(regra(".pilha-de-avisos")).toMatch(/pointer-events:\s*none/);
  expect(regra(".pilha-de-avisos > *")).toMatch(/pointer-events:\s*auto/);
});

it("quem tinha lugar próprio na tela passa a seguir a pilha", () => {
  for (const aviso of [".aviso-falha-carga", ".aviso-internet-voltou", ".aviso-vendas-guardadas", ".aviso-vendas-guardadas-selo"]) {
    expect(regra(`.pilha-de-avisos > ${aviso}`), aviso).toMatch(/position:\s*static/);
  }
});

describe("o que mais estiver no alto", () => {
  const montar = (ativa) => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function () {
      const [left, top, right, bottom] = CAIXAS[this.className] ?? [0, 0, 0, 0];
      return { left, top, right, bottom };
    });
    const { container } = render(<PilhaDeAvisos ativa={ativa}><div className="o-aviso" /></PilhaDeAvisos>);
    return () => container.querySelector(".pilha-de-avisos").style.getPropertyValue("--pilha-desce");
  };
  const mudar = async (fazer) => { await act(async () => { fazer(); await new Promise((r) => setTimeout(r, 60)); }); };

  it("faz a pilha descer quando entra, e voltar quando sai", async () => {
    const desce = montar(true);
    expect(desce()).toBe("");
    const outro = Object.assign(document.createElement("div"), { className: "aviso-por-ler" });
    await mudar(() => document.body.append(outro));
    expect(desce()).toBe("157px");
    await mudar(() => outro.remove());
    expect(desce()).toBe("");
  });

  it("sem nada guardado, não mede nada", async () => {
    const desce = montar(false);
    await mudar(() => document.body.append(Object.assign(document.createElement("div"), { className: "aviso-por-ler" })));
    expect(desce()).toBe("");
  });
});
