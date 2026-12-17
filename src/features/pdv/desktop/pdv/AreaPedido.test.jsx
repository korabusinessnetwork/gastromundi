// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

vi.mock("../ProductGrid", () => ({ default: () => <div>grade</div> }));
vi.mock("../CartPanel", () => ({ default: () => <div>carrinho</div> }));

import AreaPedido from "./AreaPedido";

const telaBase = (extra) => ({
  selected: { id: "p1", comanda: "5", items: [] }, setSelected: vi.fn(), cartItems: [], salvando: false,
  abaAtiva: "produtos", setAbaAtiva: vi.fn(), combos: [], gruposPorProduto: {}, currentUser: {},
  products: [], updatePending: vi.fn(), isMob: false, handleAddProduct: vi.fn(), handleChangeQty: vi.fn(),
  handleChangeObs: vi.fn(), handleLancar: vi.fn(), handleFinalizar: vi.fn(), notify: vi.fn(), modoPdv: "salao",
  cargaOpcoes: "ok", tentarCarregarOpcoes: vi.fn(),
  ...extra,
});

// Item 7 da varredura de 2026-12-16: a falha na carga dos combos e escolhas
// aparece em cima da grade, com tentar de novo.
describe("AreaPedido, combos e escolhas que não carregaram", () => {
  it("avisa e oferece tentar de novo", () => {
    const tentarCarregarOpcoes = vi.fn();
    render(<AreaPedido tela={telaBase({ cargaOpcoes: "erro", tentarCarregarOpcoes })} />);

    expect(screen.getByRole("alert")).toHaveTextContent("Combos e opções de escolha não carregaram.");
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(tentarCarregarOpcoes).toHaveBeenCalledTimes(1);
  });

  it("carga boa não mostra aviso", () => {
    render(<AreaPedido tela={telaBase()} />);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
