import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

// Rodada 1.4 da revisão (T-03): janela aberta por portal no body aparecia em
// fonte serifada, porque o body não tinha fonte.
describe("fonte do documento", () => {
  it("o body usa a fonte do estabelecimento", () => {
    const css = readFileSync(join(__dirname, "../styles/tema.css"), "utf8");
    const body = css.slice(css.indexOf("\nbody {"), css.indexOf("}", css.indexOf("\nbody {")));
    expect(body).toMatch(/font-family: var\(--gm-font-texto\);/);
  });
});
