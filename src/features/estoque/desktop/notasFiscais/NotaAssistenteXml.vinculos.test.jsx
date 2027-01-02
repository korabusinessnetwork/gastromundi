// @vitest-environment jsdom
//
// Reteste 3 pela tela (rodada 299), a mesma concordância do "1 item consumidos"
// do Finalizar comanda: no passo Vínculos da nota pelo XML, a nota de um item só
// dizia "0 de 1 itens vinculados" e "1 sem vínculo serão ignorados". A contagem
// concorda com o número, no singular e no plural.
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("./VinculaRow", () => ({ default: () => <tr /> }));
vi.mock("./PrecosDaNota", () => ({ default: () => null }));

import NotaAssistenteXml from "./NotaAssistenteXml";

const linha = (uid, produto = null) => ({ uid, descricaoXml: `Item ${uid}`, quantidade: 1, unidadeXml: "UN", produto });
const QUEIJO = { id: 1, name: "Queijo", unidade_estoque: "kg" };

function passoVinculos(itensVinc) {
  const vinculados = itensVinc.filter((i) => i.produto);
  const naoVinculados = itensVinc.filter((i) => !i.produto);
  render(
    <NotaAssistenteXml
      nf={{
        step: 3, setStep: vi.fn(), setView: vi.fn(), products: [QUEIJO], parsed: null,
        itensVinc, vinculados, naoVinculados, semQuantidade: [], fromManual: false, updateItem: vi.fn(),
      }}
    />,
  );
  return {
    resumo: screen.getByText(/ de \d+ ite/).textContent,
    ignorados: screen.queryByText(/sem vínculo/)?.textContent ?? null,
  };
}

describe("Nota pelo XML, o resumo dos vínculos conta no singular e no plural", () => {
  it("a nota de um item sem vínculo diz 0 de 1 item vinculado e 1 sem vínculo será ignorado", () => {
    const { resumo, ignorados } = passoVinculos([linha("a")]);
    expect(resumo).toMatch(/^0 de 1 item vinculado·/);
    expect(ignorados).toBe("· 1 sem vínculo será ignorado");
  });

  it("a nota de um item vinculado diz 1 de 1 item vinculado, sem a parte dos ignorados", () => {
    const { resumo, ignorados } = passoVinculos([linha("a", QUEIJO)]);
    expect(resumo).toBe("1 de 1 item vinculado");
    expect(ignorados).toBeNull();
  });

  it("com mais de um item, diz itens vinculados, e 1 sem vínculo continua no singular", () => {
    const { resumo, ignorados } = passoVinculos([linha("a", QUEIJO), linha("b", QUEIJO), linha("c")]);
    expect(resumo).toMatch(/^2 de 3 itens vinculados·/);
    expect(ignorados).toBe("· 1 sem vínculo será ignorado");
  });

  it("com dois sem vínculo, diz serão ignorados, no plural", () => {
    const { resumo, ignorados } = passoVinculos([linha("a", QUEIJO), linha("b"), linha("c")]);
    expect(resumo).toMatch(/^1 de 3 itens vinculados·/);
    expect(ignorados).toBe("· 2 sem vínculo serão ignorados");
  });
});
