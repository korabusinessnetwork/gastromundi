import { describe, it, expect, vi, beforeEach } from "vitest";
import { versaoNovaPronta, atualizarAgora, aoHaverVersaoNova, _zerar } from "./atualizacaoDoApp";

beforeEach(() => _zerar());

describe("atualização do app", () => {
  it("com a aba na frente, só avisa: nada recarrega no meio do trabalho", () => {
    const aplicar = vi.fn();
    const ouvinte = vi.fn();
    aoHaverVersaoNova(ouvinte);
    expect(versaoNovaPronta(aplicar, { doc: { visibilityState: "visible" } })).toBe("avisada");
    expect(aplicar).not.toHaveBeenCalled();
    expect(ouvinte).toHaveBeenCalledWith(true);
    atualizarAgora();
    expect(aplicar).toHaveBeenCalledWith(true);
  });

  it("com a aba escondida, aplica sozinha", () => {
    const aplicar = vi.fn();
    expect(versaoNovaPronta(aplicar, { doc: { visibilityState: "hidden" } })).toBe("aplicada");
    expect(aplicar).toHaveBeenCalledWith(true);
  });

  it("quem começa a escutar depois do aviso também fica sabendo", () => {
    versaoNovaPronta(vi.fn(), { doc: { visibilityState: "visible" } });
    const ouvinte = vi.fn();
    aoHaverVersaoNova(ouvinte);
    expect(ouvinte).toHaveBeenCalledWith(true);
  });
});
