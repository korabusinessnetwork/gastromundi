// @vitest-environment jsdom
// Integração das rodadas 330 a 336 (27/12/2026, resíduo 2 da rodada 332): a aba
// Radar de Oportunidades ignorava o retorno de setCategoriaGrupo. Na recusa, o
// tipo voltava ao que era sem frase nenhuma, e a pessoa não sabia que nada foi
// gravado nem o que fazer.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock };
});

import { setAppMock } from "@/test/mockApp";
import CategoriasGrupoTab from "./CategoriasGrupoTab";

const COMO_SAIR = "Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo.";
const sz = { pad: 16, padSm: 8 };

async function montar(setCategoriaGrupo) {
  setAppMock({
    products: [{ id: 1, name: "Picanha", category: "Pratos" }, { id: 2, name: "Chope", category: "Bebidas" }],
    gruposCategoria: [{ id: 1, nome: "Comida" }, { id: 2, nome: "Bebida" }],
    categoriaGrupos: [{ category: "Pratos", grupo_id: 1 }],
    setCategoriaGrupo,
  });
  await act(async () => { render(<CategoriasGrupoTab sz={sz} />); });
}
const escolher = async (indice, valor) => {
  await act(async () => { fireEvent.change(screen.getAllByRole("combobox")[indice], { target: { value: valor } }); });
};

beforeEach(() => { vi.clearAllMocks(); });

describe("CategoriasGrupoTab, a recusa diz o que aconteceu", () => {
  it("o Sem tipo recusado mostra a frase de quem teve o acesso mudado, com a categoria", async () => {
    const setCategoriaGrupo = vi.fn(async () => ({ error: { code: "no_rows_deleted", message: COMO_SAIR } }));
    await montar(setCategoriaGrupo);

    await escolher(1, "");

    expect(setCategoriaGrupo).toHaveBeenCalledWith("Pratos", null);
    expect(screen.getByRole("alert")).toHaveTextContent(`Não deu para salvar o tipo de "Pratos". ${COMO_SAIR}`);
  });

  it("a falha comum pede para tentar de novo, e a escolha seguinte que grava tira a frase", async () => {
    const setCategoriaGrupo = vi.fn()
      .mockResolvedValueOnce({ error: { message: "Failed to fetch" } })
      .mockResolvedValueOnce({ error: null });
    await montar(setCategoriaGrupo);

    await escolher(0, "2");
    expect(screen.getByRole("alert")).toHaveTextContent('Não deu para salvar o tipo de "Bebidas". Tente de novo.');
    expect(screen.getByRole("alert")).not.toHaveTextContent("Failed to fetch");

    await escolher(0, "2");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
