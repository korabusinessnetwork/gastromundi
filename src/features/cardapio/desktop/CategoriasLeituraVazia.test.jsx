// @vitest-environment jsdom
// Rodada 254: as categorias criadas pelo estabelecimento são uma lista inteira
// numa linha de `config`. Com o login vencido o banco esconde a linha SEM dar
// erro, a tela lia "ainda não criou nenhuma", e a próxima categoria criada era
// gravada sozinha por cima de todas as outras.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";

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

const SUCO = { id: 1, name: "Suco", price: 8, category: "Bebidas" };

let banco;
let app;
const categorias = () => banco.t1.categorias_extra;

beforeEach(() => {
  localStorage.clear();
  mockSupabase.current.reset();
  app = setAppMock({
    products: [SUCO],
    updateProduct: vi.fn(async () => ({ error: null })),
    setCategoriaGrupo: vi.fn(async () => ({ error: null })),
    recarregarProdutos: vi.fn(async () => ({ error: null })),
  });
  banco = instalarBancoDaConfig(mockSupabase.current);
  banco.t1.categorias_extra = ["Bebidas", "Massas"];
});

const clicar = (alvo) => act(async () => { fireEvent.click(alvo); });
const botao = (nome) => screen.getByRole("button", { name: nome });
const janela = () => document.querySelector(".produtos-view__cat-modal");
const linha = (nome) => within(janela()).getByText(nome).closest(".produtos-view__cat-item");
const aviso = () => screen.getByRole("alert");
async function abrir() {
  await act(async () => { render(<ProdutosView />); });
  await clicar(botao(/categorias/i));
}
async function criar(nome) {
  fireEvent.change(screen.getByLabelText("Nome da nova categoria"), { target: { value: nome } });
  await clicar(screen.getByRole("radio", { name: "Outro" }));
  await clicar(botao("Adicionar"));
}
async function renomear(de, para) {
  await clicar(within(linha(de)).getByRole("button", { name: "Editar" }));
  fireEvent.change(within(janela()).getByDisplayValue(de), { target: { value: para } });
  await clicar(botao("Confirmar"));
}
async function excluir(nome) {
  await clicar(within(linha(nome)).getByRole("button", { name: "Excluir" }));
  await clicar(botao(/^(Mover e|Sim,) excluir$/));
}

describe("leitura vazia sem erro, com o login vencido", () => {
  it("criar uma categoria depois que o login volta não apaga as que já existiam", async () => {
    banco.vencerLogin();
    await abrir();
    banco.entrar("t1");
    const deNovo = screen.queryByRole("button", { name: "Tentar de novo" });
    if (deNovo) await clicar(deNovo);
    await criar("Sobremesas");
    expect(categorias()).toEqual(["Bebidas", "Massas", "Sobremesas"]);
  });

  it.each([
    ["login vencido", () => banco.vencerLogin()],
    ["outra aba em outro estabelecimento", () => banco.entrar("t2")],
    ["mensalidade bloqueada", () => {
      delete banco.t1.categorias_extra;
      mockSupabase.current.setRpcResult("assinatura_atual_ativa", { data: false, error: null });
    }],
    ["valor que não é uma lista", () => { banco.t1.categorias_extra = { a: 1 }; }],
  ])("%s é falha: a edição trava, o aviso diz o que fazer, e Tentar de novo resolve sem recarregar a página", async (_, preparar) => {
    preparar();
    await abrir();
    expect(aviso()).toHaveTextContent(/Não deu para carregar as categorias personalizadas.*espere um minuto e tente de novo/);
    await criar("Sobremesas");
    expect(botao("Adicionar")).toBeDisabled();
    expect(within(linha("Bebidas")).getByRole("button", { name: "Excluir" })).toBeDisabled();
    expect(banco.gravacoes).toBe(0);

    banco.entrar("t1");
    banco.t1.categorias_extra = ["Bebidas", "Massas"];
    await clicar(botao("Tentar de novo"));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(linha("Massas")).toBeInTheDocument();
    await clicar(botao("Adicionar"));
    expect(categorias()).toEqual(["Bebidas", "Massas", "Sobremesas"]);
  });

  it("o login que vence com a janela aberta não grava nada nem mexe nos produtos, e o nome digitado continua lá", async () => {
    await abrir();
    banco.vencerLogin();
    await criar("Sobremesas");
    expect(aviso()).toHaveTextContent(/^Não deu para criar a categoria "Sobremesas". Nada foi alterado: a lista que já está gravada não pôde ser lida/);
    expect(screen.getByLabelText("Nome da nova categoria")).toHaveValue("Sobremesas");
    await excluir("Bebidas");
    expect(categorias()).toEqual(["Bebidas", "Massas"]);
    expect(app.updateProduct).not.toHaveBeenCalled();
  });

  it("a lista que volta vazia, com categorias na tela, não grava: lê outra vez antes", async () => {
    await abrir();
    banco.t1 = {};
    await criar("Sobremesas");
    expect(aviso()).toHaveTextContent(/veio vazia, e aqui na tela havia categorias/);
    expect(banco.t1).toEqual({});
    await clicar(botao("Tentar de novo"));
    await clicar(botao("Adicionar"));
    expect(categorias()).toEqual(["Sobremesas"]);
  });
});

describe("estabelecimento que ainda não criou categoria", () => {
  beforeEach(() => { banco.t1 = {}; });

  it("abre sem aviso e cria a primeira", async () => {
    await abrir();
    expect(screen.queryByRole("alert")).toBeNull();
    await criar("Sobremesas");
    expect(categorias()).toEqual(["Sobremesas"]);
    expect(linha("Sobremesas")).toBeInTheDocument();
  });

  it("recarregar a página espera o estabelecimento chegar, sem aviso de falha que não houve", async () => {
    setAppMock({ products: [SUCO], loading: true, tenant: null });
    const { rerender } = render(<ProdutosView />);
    await clicar(botao(/categorias/i));
    expect(screen.queryByRole("alert")).toBeNull();
    setAppMock({ products: [SUCO] });
    await act(async () => { rerender(<ProdutosView />); });
    expect(screen.queryByRole("alert")).toBeNull();
    await criar("Sobremesas");
    expect(categorias()).toEqual(["Sobremesas"]);
  });
});

it("sem saber qual estabelecimento está aberto, a categoria não vai para o de outra aba", async () => {
  setAppMock({ products: [SUCO], tenant: null });
  await abrir();
  banco.entrar("t2");
  await criar("Sobremesas");
  expect(aviso()).toHaveTextContent(/Nada foi alterado/);
  expect(banco.t2).toEqual({});
  banco.entrar("t1");
  await clicar(botao("Adicionar"));
  expect(categorias()).toEqual(["Bebidas", "Massas", "Sobremesas"]);
});

describe("dois aparelhos com a tela aberta", () => {
  it("criar uma categoria não apaga a que outro aparelho criou nesse meio", async () => {
    await abrir();
    categorias().push("Drinks");
    await criar("Sobremesas");
    expect(categorias()).toEqual(["Bebidas", "Massas", "Drinks", "Sobremesas"]);
    expect(linha("Drinks")).toBeInTheDocument();
  });

  it("renomear e excluir mexem só na tocada", async () => {
    await abrir();
    categorias().push("Drinks");
    await renomear("Bebidas", "Sucos");
    expect(categorias()).toEqual(["Sucos", "Massas", "Drinks"]);
    expect(app.updateProduct).toHaveBeenCalledWith(1, { category: "Sucos" });
    await excluir("Massas");
    expect(categorias()).toEqual(["Sucos", "Drinks"]);
  });

  describe("a que mudou de nome lá", () => {
    beforeEach(async () => {
      await abrir();
      banco.t1.categorias_extra = ["Drinks", "Massas"];
    });

    it.each([
      ["renomear", () => renomear("Bebidas", "Sucos")],
      ["excluir", () => excluir("Bebidas")],
    ])("%s aqui não desfaz: nada muda, os produtos são relidos e a tela diz o que houve", async (_, acao) => {
      await acao();
      expect(aviso()).toHaveTextContent(/Ela mudou de nome ou foi excluída enquanto esta tela estava aberta. Nada foi alterado, e a lista abaixo já está em dia/);
      expect(categorias()).toEqual(["Drinks", "Massas"]);
      expect(app.updateProduct).not.toHaveBeenCalled();
      expect(app.recarregarProdutos).toHaveBeenCalledTimes(1);
      expect(linha("Drinks")).toBeInTheDocument();
    });

    it("se os produtos não puderem ser relidos, tentar de novo continua recusando", async () => {
      app.recarregarProdutos.mockResolvedValue({ error: { message: "sem rede" } });
      for (let vez = 0; vez < 2; vez += 1) {
        await excluir("Bebidas");
        expect(aviso()).toHaveTextContent(/Recarregue a página para ver como ficou/);
      }
      expect(app.updateProduct).not.toHaveBeenCalled();
    });
  });

  it("o mesmo nome novo nos dois aparelhos não é conflito: os produtos daqui vão atrás", async () => {
    await abrir();
    banco.t1.categorias_extra = ["Sucos", "Massas"];
    await renomear("Bebidas", "Sucos");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(app.updateProduct).toHaveBeenCalledWith(1, { category: "Sucos" });
  });
});

it("quem saiu do sistema enquanto a lista era gravada não mexe nos produtos nem no tipo com o login do próximo", async () => {
  await abrir();
  app.aindaComQuemPediu.mockReturnValue(false);
  await excluir("Bebidas");
  expect(categorias()).toEqual(["Massas"]);
  expect(app.updateProduct).not.toHaveBeenCalled();
  expect(app.setCategoriaGrupo).not.toHaveBeenCalled();
});
