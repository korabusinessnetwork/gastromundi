// @vitest-environment jsdom
//
// Rodada 330 (TD096): o preço do item do grupo de complementos e o das opções
// do grupo de extras novo eram o campo de número do navegador, que com a
// interface em inglês descartava a vírgula ("2,50" virava 250).
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));

const dados = vi.hoisted(() => ({
  salvarGrupoComplemento: vi.fn(),
  salvarComplemento: vi.fn(),
}));
vi.mock("@/features/delivery/deliveryAdmin", async (original) => ({
  ...(await original()),
  salvarGrupoComplemento: dados.salvarGrupoComplemento,
  salvarComplemento: dados.salvarComplemento,
}));

import NovoGrupoExtrasInline from "./NovoGrupoExtrasInline";
import GrupoEditor from "./GrupoEditor";

beforeEach(() => {
  vi.clearAllMocks();
  dados.salvarGrupoComplemento.mockResolvedValue({ data: { id: "g1", nome: "Extras" }, error: null });
  dados.salvarComplemento.mockResolvedValue({ data: { id: "c1" }, error: null });
});

describe("NovoGrupoExtrasInline, preço da opção com vírgula (rodada 330)", () => {
  function montar() {
    const onCriado = vi.fn();
    render(<NovoGrupoExtrasInline nomeInicial="Extras" onCriado={onCriado} onCancelar={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Nome da opção 1"), { target: { value: "Bacon" } });
    return onCriado;
  }

  it("\"2,50\" grava a opção a R$ 2,50", async () => {
    const onCriado = montar();
    fireEvent.change(screen.getByLabelText("Preço da opção 1"), { target: { value: "2,50" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Criar grupo" })); });
    expect(dados.salvarComplemento).toHaveBeenCalledWith(expect.objectContaining({ nome: "Bacon", preco: 2.5 }));
    expect(onCriado).toHaveBeenCalledTimes(1);
  });

  it("preço que não é valor não deixa criar e diz por quê junto do campo", async () => {
    montar();
    fireEvent.change(screen.getByLabelText("Preço da opção 1"), { target: { value: "2,5o" } });
    expect(screen.getByRole("alert")).toHaveTextContent("Digite só números, com vírgula nos centavos. Exemplo: 8,50");
    expect(screen.getByRole("button", { name: "Criar grupo" })).toBeDisabled();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Criar grupo" })); });
    expect(dados.salvarGrupoComplemento).not.toHaveBeenCalled();
  });
});

describe("GrupoEditor, preço do item com vírgula (rodada 330)", () => {
  const BACON = { id: 31, name: "Bacon extra", price: 4, category: "Adicionais" };
  const GRUPO = { id: "g1", nome: "Extras", min_escolhas: 0, max_escolhas: 3, itens: [], produtoIds: [], subgrupoIds: [] };

  function montarEEscolher() {
    render(
      <GrupoEditor
        isAdmin grupo={GRUPO} biblioteca={[GRUPO]} products={[BACON]} itensCardapio={[]}
        aviso={vi.fn()} recarregar={vi.fn()} onVoltar={vi.fn()} onRemovido={vi.fn()}
      />,
    );
    const busca = screen.getByPlaceholderText("Buscar item já criado…");
    fireEvent.focus(busca);
    fireEvent.change(busca, { target: { value: "Bacon" } });
    fireEvent.mouseDown(screen.getByRole("button", { name: /Bacon extra/ }));
    return screen.getByPlaceholderText("R$ 0,00");
  }

  it("\"2,50\" põe o item a R$ 2,50 no grupo", () => {
    const campo = montarEEscolher();
    fireEvent.change(campo, { target: { value: "2,50" } });
    fireEvent.click(screen.getByRole("button", { name: /^Adicionar$/ }));
    expect(document.querySelector(".delivery-view__item-preco")).toHaveTextContent("+ R$ 2,50");
  });

  it("preço que não é valor não põe o item e diz por quê junto do campo", () => {
    const campo = montarEEscolher();
    fireEvent.change(campo, { target: { value: "2,5o" } });
    expect(screen.getByRole("alert")).toHaveTextContent("Digite só números, com vírgula nos centavos. Exemplo: 8,50");
    expect(screen.getByRole("button", { name: /^Adicionar$/ })).toBeDisabled();
    expect(document.querySelector(".delivery-view__item-preco")).toBeNull();
  });
});
