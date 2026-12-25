// @vitest-environment jsdom
//
// Rodada 300, item 2: o Cadastro de Produtos de quem perdeu o cargo de gestão
// com a tela aberta. O banco recusa (a 20270331), e a tela dizia em texto
// técnico, em inglês no produto novo, ou mandava tentar de novo, o que nunca
// resolve. Agora diz a única coisa que resolve, e a recusa de acesso também
// pede a releitura do cadastro onde a gravação não passa pelo catálogo (as
// categorias e as opções de escolha).
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});

vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));

import { setAppMock } from "@/test/mockApp";
import { instalarBancoDaConfig } from "@/test/bancoDaConfig";
import ProdutosView from "./ProdutosView";

const COMO_SAIR = "Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo.";
const RLS_DO_INSERT = {
  code: "42501",
  message: 'new row violates row-level security policy "products_insert_so_gestao_ativa" for table "products"',
};
const SEM_LINHA = { code: "no_rows_updated", message: "Nenhuma linha atualizada, sem permissão ou produto inexistente." };

const SUCO = { id: 7, name: "Suco de Laranja", price: 9, category: "Bebidas", unidade_estoque: "un", active: true };

let updateProduct, addProduct, removeProduct, conferirMeuCadastro;

beforeEach(() => {
  mockSupabase.current.reset();
  const banco = instalarBancoDaConfig(mockSupabase.current);
  banco.produtos = [SUCO];
  banco.t1.categorias_extra = ["Bebidas"];
  mockSupabase.current.setTableResult("unidades_medida", {
    data: [{ id: 1, abreviacao: "un", nome: "Unidade", tipo: "estoque" }], error: null,
  });
  updateProduct = vi.fn(() => Promise.resolve({ error: null }));
  addProduct = vi.fn(() => Promise.resolve({ data: { id: 99 }, error: null }));
  removeProduct = vi.fn(() => Promise.resolve({ error: null }));
  conferirMeuCadastro = vi.fn();
  setAppMock({ products: [SUCO], updateProduct, addProduct, removeProduct, conferirMeuCadastro });
});

/** A caixa de erro da janela do produto. */
const erroDaJanela = () => screen.getByRole("alert");

describe("Cadastro de Produtos, a recusa a quem perdeu o acesso (rodada 300, item 2)", () => {
  it("Salvar Alterações recusado diz o que resolve, sem o texto técnico", async () => {
    const user = userEvent.setup();
    updateProduct.mockResolvedValueOnce({ error: SEM_LINHA });
    render(<ProdutosView />);

    await user.click(screen.getByRole("button", { name: "Editar" }));
    await user.click(await screen.findByRole("button", { name: "Salvar Alterações" }));

    await waitFor(() => expect(erroDaJanela()).toHaveTextContent(COMO_SAIR));
    expect(screen.queryByText(/Nenhuma linha atualizada/)).toBeNull();
  });

  it("o produto novo recusado não mostra o texto do banco em inglês", async () => {
    const user = userEvent.setup();
    addProduct.mockResolvedValueOnce({ data: null, error: RLS_DO_INSERT });
    render(<ProdutosView />);

    await user.click(screen.getByRole("button", { name: "+ Novo Insumo" }));
    await user.type(screen.getByPlaceholderText("Ex: Farinha de trigo"), "Laranja");
    await user.click(await screen.findByRole("button", { name: /^un/ }));
    await user.click(screen.getByRole("button", { name: "Cadastrar Insumo" }));

    await waitFor(() => expect(erroDaJanela()).toHaveTextContent(COMO_SAIR));
    expect(screen.queryByText(/row-level|policy|products_insert/)).toBeNull();
  });

  it("qualquer outro erro do banco no produto novo vira frase em português", async () => {
    const user = userEvent.setup();
    addProduct.mockResolvedValueOnce({ data: null, error: { code: "22P02", message: 'invalid input syntax for type numeric: "abc"' } });
    render(<ProdutosView />);

    await user.click(screen.getByRole("button", { name: "+ Novo Insumo" }));
    await user.type(screen.getByPlaceholderText("Ex: Farinha de trigo"), "Laranja");
    await user.click(await screen.findByRole("button", { name: /^un/ }));
    await user.click(screen.getByRole("button", { name: "Cadastrar Insumo" }));

    await waitFor(() => expect(erroDaJanela()).toHaveTextContent("Não deu para salvar. Nada foi gravado, tente de novo."));
    expect(screen.queryByText(/invalid input/)).toBeNull();
  });

  it("o liga e desliga À venda recusado não manda tentar de novo", async () => {
    const user = userEvent.setup();
    updateProduct.mockResolvedValueOnce({ error: SEM_LINHA });
    render(<ProdutosView />);

    await user.click(screen.getByRole("switch", { name: /Vender Suco de Laranja no PDV/ }));

    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent(`Não deu para desabilitar "Suco de Laranja". ${COMO_SAIR}`);
    expect(alerta).not.toHaveTextContent(/Tente de novo/i);
  });

  it("a falha que não é de acesso no À venda continua pedindo outra tentativa", async () => {
    const user = userEvent.setup();
    updateProduct.mockResolvedValueOnce({ error: { message: "TypeError: Failed to fetch" } });
    render(<ProdutosView />);

    await user.click(screen.getByRole("switch", { name: /Vender Suco de Laranja no PDV/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent('Não deu para desabilitar "Suco de Laranja". Nada foi alterado. Tente de novo.');
  });

  it("a exclusão recusada sem linha diz o que resolve, e não para tentar de novo", async () => {
    const user = userEvent.setup();
    removeProduct.mockResolvedValueOnce({ error: { code: "no_rows_deleted", message: "Nenhuma linha removida" } });
    render(<ProdutosView />);

    await user.click(await screen.findByRole("button", { name: "Excluir" }));
    await user.click(screen.getByRole("button", { name: "Sim, excluir" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent(COMO_SAIR);
    expect(alerta).not.toHaveTextContent(/tente de novo/i);
  });
});

describe("Cadastro de Produtos, as categorias recusadas a quem perdeu o acesso (rodada 300, item 1)", () => {
  it("criar categoria recusado pelo banco diz o que resolve e pede a releitura do cadastro", async () => {
    const user = userEvent.setup();
    const banco = instalarBancoDaConfig(mockSupabase.current);
    banco.produtos = [SUCO];
    banco.t1.categorias_extra = ["Bebidas"];
    banco.aoGravar = () => ({ data: null, error: { code: "42501", message: 'new row violates row-level security policy for table "config"' } });
    render(<ProdutosView />);

    await user.click(screen.getByRole("button", { name: /categorias/i }));
    await screen.findByText("Nova Categoria");
    await user.type(screen.getByPlaceholderText(/ex: bebidas/i), "Sobremesas");
    await user.click(screen.getByRole("radio", { name: "Outro" }));
    await user.click(screen.getByRole("button", { name: "Adicionar" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent(`Não deu para criar a categoria "Sobremesas". ${COMO_SAIR}`);
    expect(conferirMeuCadastro).toHaveBeenCalledTimes(1);
    const lista = document.querySelector(".produtos-view__cat-lista");
    expect(within(lista).queryByText("Sobremesas")).not.toBeInTheDocument();
  });

  it("a falha de gravação que não é de acesso não pede releitura", async () => {
    const user = userEvent.setup();
    const banco = instalarBancoDaConfig(mockSupabase.current);
    banco.produtos = [SUCO];
    banco.t1.categorias_extra = ["Bebidas"];
    banco.aoGravar = () => ({ data: null, error: { message: "TypeError: Failed to fetch" } });
    render(<ProdutosView />);

    await user.click(screen.getByRole("button", { name: /categorias/i }));
    await screen.findByText("Nova Categoria");
    await user.type(screen.getByPlaceholderText(/ex: bebidas/i), "Sobremesas");
    await user.click(screen.getByRole("radio", { name: "Outro" }));
    await user.click(screen.getByRole("button", { name: "Adicionar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent('Não deu para criar a categoria "Sobremesas". Nada foi alterado, tente de novo.');
    expect(conferirMeuCadastro).not.toHaveBeenCalled();
  });

  it("o tipo da categoria recusado por acesso diz o que resolve", async () => {
    const user = userEvent.setup();
    const setCategoriaGrupo = vi.fn(() => Promise.resolve({ error: { code: "42501", message: COMO_SAIR } }));
    setAppMock({
      products: [SUCO], updateProduct, addProduct, removeProduct, conferirMeuCadastro, setCategoriaGrupo,
      gruposCategoria: [{ id: 1, nome: "Bebida" }], categoriaGrupos: [],
    });
    render(<ProdutosView />);

    await user.click(screen.getByRole("button", { name: /categorias/i }));
    await screen.findByText("Nova Categoria");
    await user.type(screen.getByPlaceholderText(/ex: bebidas/i), "Sobremesas");
    await user.click(screen.getByRole("radio", { name: "Bebida" }));
    await user.click(screen.getByRole("button", { name: "Adicionar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(`A categoria "Sobremesas" foi criada, mas o tipo dela não foi salvo. ${COMO_SAIR}`);
  });
});

describe("Cadastro de Produtos, as opções de escolha recusadas a quem perdeu o acesso (rodada 300, item 1)", () => {
  it("o produto salvo com as opções recusadas pede a releitura e diz o que resolve", async () => {
    const user = userEvent.setup();
    mockSupabase.current.setTableHandler("grupos_escolha", ({ method }) => (method === "select"
      ? { data: [], error: null }
      : { data: null, error: { code: "42501", message: 'new row violates row-level security policy for table "grupos_escolha"' } }));
    render(<ProdutosView />);

    await user.click(screen.getByRole("button", { name: "Editar" }));
    await user.click(await screen.findByRole("button", { name: "Salvar Alterações" }));

    await waitFor(() => expect(conferirMeuCadastro).toHaveBeenCalled());
    expect(erroDaJanela()).toHaveTextContent(`O produto foi salvo, mas as opções de escolha não. ${COMO_SAIR}`);
  });
});
