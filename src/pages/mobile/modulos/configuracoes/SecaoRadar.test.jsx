// @vitest-environment jsdom
// Integração das rodadas 330 a 336 (27/12/2026, resíduo 2 da rodada 332): o Radar
// do celular ignorava o retorno de setCategoriaGrupo. Na recusa, o tipo voltava
// ao que era sem frase nenhuma.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock };
});

import { setAppMock } from "@/test/mockApp";
import SecaoRadar from "./SecaoRadar";

const COMO_SAIR = "Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo.";

async function montar(setCategoriaGrupo) {
  setAppMock({
    products: [{ id: 1, name: "Picanha", category: "Pratos" }],
    gruposCategoria: [{ id: 1, nome: "Comida" }],
    categoriaGrupos: [{ category: "Pratos", grupo_id: 1 }],
    setCategoriaGrupo,
  });
  await act(async () => { render(<SecaoRadar />); });
}

beforeEach(() => { vi.clearAllMocks(); });

describe("SecaoRadar, a recusa diz o que aconteceu", () => {
  it("o Sem tipo recusado mostra a frase de quem teve o acesso mudado, com a categoria", async () => {
    const setCategoriaGrupo = vi.fn(async () => ({ error: { code: "no_rows_deleted", message: COMO_SAIR } }));
    await montar(setCategoriaGrupo);

    await act(async () => { fireEvent.change(screen.getByRole("combobox", { name: "Grupo da categoria Pratos" }), { target: { value: "" } }); });

    expect(setCategoriaGrupo).toHaveBeenCalledWith("Pratos", null);
    expect(screen.getByRole("alert")).toHaveTextContent(`Não deu para salvar o tipo de "Pratos". ${COMO_SAIR}`);
  });

  it("gravou: nenhuma frase de erro", async () => {
    const setCategoriaGrupo = vi.fn(async () => ({ error: null }));
    await montar(setCategoriaGrupo);

    await act(async () => { fireEvent.change(screen.getByRole("combobox", { name: "Grupo da categoria Pratos" }), { target: { value: "" } }); });

    expect(setCategoriaGrupo).toHaveBeenCalledWith("Pratos", null);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
