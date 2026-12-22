import { describe, it, expect } from "vitest";
import { tipoLog } from "./apoio";

// Ajuste da revisão da rodada 230: em Relatórios, Logs, a mudança da chave Pix
// aparecia com o código cru "config:chave_pix".
describe("tipoLog", () => {
  it("a mudança da chave Pix aparece como Configurações, e não com o código", () => {
    expect(tipoLog("config:chave_pix").label).toBe("Configurações");
  });

  it("os tipos de sempre continuam com o rótulo deles, e o desconhecido mostra o que veio", () => {
    expect(tipoLog("venda:cancelar").label).toBe("Venda");
    expect(tipoLog("outro:algo").label).toBe("outro:algo");
    expect(tipoLog(null).label).toBe("—");
  });
});
