// @vitest-environment jsdom
// Rodada 254: as categorias criadas pelo estabelecimento são uma lista inteira
// numa linha de `config`. Com o login vencido o banco esconde a linha SEM dar
// erro, a tela lia "ainda não criou nenhuma", e a próxima categoria criada era
// gravada sozinha por cima de todas as outras.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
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
  const trocar = (lista, id, mudancas) => lista.map((p) => (p.id === id ? { ...p, ...mudancas } : p));
  app = setAppMock({
    products: [SUCO],
    updateProduct: vi.fn(async (id, mudancas) => {
      banco.produtos = trocar(banco.produtos, id, mudancas);
      app.products = trocar(app.products, id, mudancas);
      return { error: null };
    }),
    setCategoriaGrupo: vi.fn(async () => ({ error: null })),
    recarregarProdutos: vi.fn(async () => { app.products = banco.produtos; return { error: null }; }),
  });
  banco = instalarBancoDaConfig(mockSupabase.current);
  banco.t1.categorias_extra = ["Bebidas", "Massas"];
  banco.produtos = [SUCO];
});

const clicar = (alvo) => act(async () => { fireEvent.click(alvo); });
const botao = (nome) => screen.getByRole("button", { name: nome });
const janela = () => document.querySelector(".produtos-view__cat-modal");
const linha = (nome) => within(janela()).getByText(nome).closest(".produtos-view__cat-item");
const aviso = () => screen.getByRole("alert");
/** O outro aparelho deixou estas categorias e pôs o Suco nesta. */
const mudouLa = (lista, doSuco) => {
  banco.t1.categorias_extra = lista;
  banco.produtos = [{ ...SUCO, category: doSuco }, ...banco.produtos.filter((p) => p.id !== SUCO.id)];
};
/** A mudança foi recusada: a tela diz por quê, nada mudou no banco e o que ela mostra está em dia. */
function recusouEPosEmDia(oQue, { lista, doSuco }) {
  expect(app.updateProduct).not.toHaveBeenCalled();
  expect(aviso()).toHaveTextContent(`Não deu para ${oQue}. Ela já mudou de nome ou foi excluída, e esta tela ainda mostrava como era antes. Nada foi alterado, e a lista abaixo já está em dia.`);
  expect(app.setCategoriaGrupo).not.toHaveBeenCalledWith("Bebidas", null);
  expect(categorias()).toEqual(lista);
  expect(app.recarregarProdutos).toHaveBeenCalledTimes(1);
  expect(within(janela()).queryByText("Bebidas")).toBeNull();
  expect(linha(doSuco)).toHaveTextContent("1 produto");
}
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
      expect(aviso()).toHaveTextContent(/Ela já mudou de nome ou foi excluída, e esta tela ainda mostrava como era antes. Nada foi alterado, e a lista abaixo já está em dia/);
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

  describe("e o outro aparelho já terminou de trocar os produtos", () => {
    it.each([
      ["para um nome que ainda não existia", ["Bebidas", "Massas"], "Sucos"],
      ["para uma que já existia, juntando as duas", ["Bebidas", "Massas", "Sucos"], "Sucos"],
    ])("%s: já está como a pessoa pediu, sem aviso de falha, e a tela fica em dia", async (_, antes, novo) => {
      banco.t1.categorias_extra = antes;
      await abrir();
      mudouLa([novo, "Massas"], novo);
      await renomear("Bebidas", novo);
      expect(screen.queryByRole("alert")).toBeNull();
      expect(categorias()).toEqual([novo, "Massas"]);
      expect(app.updateProduct).not.toHaveBeenCalled();
      expect(linha(novo)).toHaveTextContent("1 produto");
      expect(within(janela()).queryByText("Bebidas")).toBeNull();
    });

    it("se só uma parte dos produtos está no nome novo, a categoria virou outra: recusa e fica em dia", async () => {
      const agua = { id: 2, name: "Água", price: 5, category: "Bebidas" };
      app.products = [SUCO, agua];
      await abrir();
      mudouLa(["Refrigerantes", "Massas", "Sucos"], "Refrigerantes");
      banco.produtos.push({ ...agua, category: "Sucos" });
      await renomear("Bebidas", "Sucos");
      recusouEPosEmDia('renomear "Bebidas"', { lista: ["Refrigerantes", "Massas", "Sucos"], doSuco: "Refrigerantes" });
    });

    it("sem conseguir ver os do nome novo, nada muda, e a tela diz que não deu para conferir", async () => {
      await abrir();
      mudouLa(["Sucos", "Massas"], "Sucos");
      let vez = 0;
      mockSupabase.current.setTableHandler("products", ({ method }) => {
        if (method !== "select") return undefined;
        vez += 1;
        return vez === 1 ? { data: [], error: null } : { data: null, error: { message: "sem rede" } };
      });
      await renomear("Bebidas", "Sucos");
      expect(aviso()).toHaveTextContent(/Nada foi alterado: não deu para conferir quais produtos estão nela/);
      expect(app.updateProduct).not.toHaveBeenCalled();
    });
  });

  it("nem o mesmo nome novo numa categoria sem produtos", async () => {
    await abrir();
    banco.t1.categorias_extra = ["Bebidas", "Pizzas"];
    await renomear("Massas", "Pizzas");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(linha("Pizzas")).toBeInTheDocument();
    expect(within(janela()).queryByText("Massas")).toBeNull();
  });
});

describe("os produtos da tela estão atrasados: não chegam ao vivo, como a lista de categorias também não", () => {
  it("renomear para uma que já existia, quando lá ela ganhou outro nome, não mistura os produtos das duas", async () => {
    banco.t1.categorias_extra = ["Bebidas", "Drinks", "Massas"];
    await abrir();
    mudouLa(["Refrigerantes", "Drinks", "Massas"], "Refrigerantes");
    await renomear("Bebidas", "Drinks");
    recusouEPosEmDia('renomear "Bebidas"', { lista: ["Refrigerantes", "Drinks", "Massas"], doSuco: "Refrigerantes" });
  });

  it("e também quando o outro aparelho gravou a lista e ainda está trocando os produtos", async () => {
    banco.t1.categorias_extra = ["Bebidas", "Drinks", "Massas"];
    await abrir();
    banco.t1.categorias_extra = ["Refrigerantes", "Drinks", "Massas"];
    await renomear("Bebidas", "Drinks");
    expect(app.updateProduct).not.toHaveBeenCalled();
    expect(aviso()).toHaveTextContent(/Ela já mudou de nome ou foi excluída/);
  });

  it("renomear para uma que o outro aparelho acabou de criar também não leva os produtos", async () => {
    await abrir();
    mudouLa(["Refrigerantes", "Massas", "Sucos"], "Refrigerantes");
    await renomear("Bebidas", "Sucos");
    recusouEPosEmDia('renomear "Bebidas"', { lista: ["Refrigerantes", "Massas", "Sucos"], doSuco: "Refrigerantes" });
  });

  describe("a que mudou de nome lá antes de esta tela ser aberta", () => {
    beforeEach(async () => {
      mudouLa(["Refrigerantes", "Massas"], "Refrigerantes");
      await abrir();
      // A lista veio nova e os produtos não: a mesma categoria aparece duas vezes.
      expect(linha("Bebidas")).toHaveTextContent("1 produto");
      expect(linha("Refrigerantes")).toHaveTextContent("0 produtos");
    });

    it.each([
      ["excluir", () => excluir("Bebidas")],
      ["renomear", () => renomear("Bebidas", "Sucos")],
    ])("%s a que parece sobrar não mexe nos produtos, e a tela fica em dia", async (oQue, acao) => {
      await acao();
      recusouEPosEmDia(`${oQue} "Bebidas"`, { lista: ["Refrigerantes", "Massas"], doSuco: "Refrigerantes" });
    });

    it("o filtro que estava nela volta para Todos, e a lista de produtos não fica vazia", async () => {
      await clicar(botao("Fechar"));
      await clicar(botao("Bebidas"));
      expect(screen.getByText("Suco")).toBeInTheDocument();
      await clicar(botao(/categorias/i));
      await excluir("Bebidas");
      await clicar(botao("Fechar"));
      expect(screen.getByText("Suco")).toBeInTheDocument();
    });
  });

  it("criar uma categoria põe a lista em dia sem os produtos: excluir a que sobrou na tela também não mexe neles", async () => {
    await abrir();
    mudouLa(["Refrigerantes", "Massas"], "Refrigerantes");
    await criar("Sobremesas");
    await excluir("Bebidas");
    recusouEPosEmDia('excluir "Bebidas"', { lista: ["Refrigerantes", "Massas", "Sobremesas"], doSuco: "Refrigerantes" });
  });

  it("renomear leva os produtos que estão nela no banco: o que entrou lá vai junto, e o que saiu fica onde o puseram", async () => {
    await abrir();
    banco.produtos = [{ ...SUCO, category: "Massas" }, { id: 2, name: "Água", price: 5, category: "Bebidas" }];
    await renomear("Bebidas", "Sucos");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(categorias()).toEqual(["Sucos", "Massas"]);
    expect(banco.produtos.map((p) => [p.name, p.category])).toEqual([["Suco", "Massas"], ["Água", "Sucos"]]);
    expect(linha("Sucos")).toHaveTextContent("1 produto");
    expect(linha("Massas")).toHaveTextContent("1 produto");
  });

  // A janela tinha dito "A categoria está vazia e será removida", e os produtos
  // iriam para Sem Categoria sem a pessoa saber de onde vieram.
  it("excluir a que ganhou produtos lá não os manda para Sem Categoria: mostra os produtos e pede de novo", async () => {
    await abrir();
    banco.produtos.push({ id: 2, name: "Lasanha", price: 30, category: "Massas" });
    categorias().push("Drinks");
    await excluir("Massas");
    expect(aviso()).toHaveTextContent('Não deu para excluir "Massas". Ela tem produtos que esta tela ainda não mostrava. Nada foi alterado, e a lista abaixo já está em dia.');
    expect(categorias()).toEqual(["Bebidas", "Massas", "Drinks"]);
    expect(app.updateProduct).not.toHaveBeenCalled();
    expect(linha("Massas")).toHaveTextContent("1 produto");
    expect(linha("Drinks")).toBeInTheDocument();
    await excluir("Massas");
    expect(categorias()).toEqual(["Bebidas", "Drinks"]);
    expect(app.updateProduct).toHaveBeenCalledWith(2, { category: "Sem Categoria" });
  });

  it("o produto que causou a recusa, apagado aqui, sai da contagem", async () => {
    await abrir();
    banco.produtos.push({ id: 2, name: "Lasanha", price: 30, category: "Massas" });
    await excluir("Massas");
    expect(linha("Massas")).toHaveTextContent("1 produto");
    app.products = app.products.filter((p) => p.id !== 2);
    banco.produtos = banco.produtos.filter((p) => p.id !== 2);
    fireEvent.change(screen.getByLabelText("Nome da nova categoria"), { target: { value: "x" } }); // a tela redesenha
    expect(linha("Massas")).toHaveTextContent("0 produtos");
  });

  // A resposta da gravação se perdeu: a lista do banco já não tem a categoria, e os
  // produtos ficaram nela. A tela dizia que estava tudo em dia, com ela ainda à vista.
  it("excluir de novo depois de uma resposta perdida diz o que falta fazer, e resolve", async () => {
    await abrir();
    banco.aoGravar = (responder) => { responder(); return { data: null, error: { message: "TypeError: Failed to fetch" } }; };
    await excluir("Bebidas");
    expect(categorias()).toEqual(["Massas"]);
    await excluir("Bebidas");
    expect(aviso()).toHaveTextContent('Falta pouco para excluir "Bebidas". Ela já saiu da lista de categorias, mas ainda tem 1 produto. Exclua de novo para mandar para Sem Categoria.');
    expect(app.updateProduct).not.toHaveBeenCalled();
    await excluir("Bebidas");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(banco.produtos[0].category).toBe("Sem Categoria");
  });

  // A API corta a lista de produtos no teto dela, sem avisar: reler nunca mostraria
  // o produto que ficou de fora, e a exclusão era recusada para sempre.
  it("o produto que a tela não consegue mostrar entra na contagem, e excluir de novo vale", async () => {
    app.recarregarProdutos.mockResolvedValue({ error: null });
    banco.produtos.push({ id: 2, name: "Lasanha", price: 30, category: "Massas" });
    await abrir();
    expect(linha("Massas")).toHaveTextContent("0 produtos");
    await excluir("Massas");
    expect(aviso()).toHaveTextContent(/Ela tem produtos que esta tela ainda não mostrava/);
    expect(linha("Massas")).toHaveTextContent("1 produto");
    expect(linha("Bebidas")).toHaveTextContent("1 produto");
    await clicar(within(linha("Massas")).getByRole("button", { name: "Excluir" }));
    expect(screen.getByText(/O produto desta categoria será movido/)).toBeInTheDocument();
    // Um terceiro, que a pessoa ainda não viu, recusa outra vez.
    banco.produtos.push({ id: 3, name: "Nhoque", price: 30, category: "Massas" });
    await clicar(botao("Mover e excluir"));
    expect(app.updateProduct).not.toHaveBeenCalled();
    expect(linha("Massas")).toHaveTextContent("2 produtos");
    await excluir("Massas");
    expect(categorias()).toEqual(["Bebidas"]);
    expect(banco.produtos.map((p) => p.category)).toEqual(["Bebidas", "Sem Categoria", "Sem Categoria"]);
    // Criada de novo com o mesmo nome, ela nasce vazia.
    await criar("Massas");
    expect(linha("Massas")).toHaveTextContent("0 produtos");
  });

  it("se a releitura falhou, a pessoa ainda não viu os produtos: excluir de novo continua recusando", async () => {
    app.recarregarProdutos.mockResolvedValue({ error: { message: "sem rede" } });
    banco.produtos.push({ id: 2, name: "Lasanha", price: 30, category: "Massas" });
    await abrir();
    for (let vez = 0; vez < 2; vez += 1) {
      await excluir("Massas");
      expect(aviso()).toHaveTextContent(/Recarregue a página para ver como ficou/);
    }
    expect(categorias()).toEqual(["Bebidas", "Massas"]);
    expect(app.updateProduct).not.toHaveBeenCalled();
  });

  it("renomear uma categoria com mais de mil produtos leva todos", async () => {
    banco.produtos = Array.from({ length: 1001 }, (_, i) => ({ ...SUCO, id: i + 1 }));
    await abrir();
    await renomear("Bebidas", "Sucos");
    expect(new Set(app.updateProduct.mock.calls.map(([id]) => id)).size).toBe(1001);
  });

  it.each([
    ["renomear", () => renomear("Bebidas", "Sucos")],
    ["excluir", () => excluir("Bebidas")],
  ])("sem conseguir conferir os produtos, %s não muda nada, nem a lista", async (oQue, acao) => {
    await abrir();
    mockSupabase.current.setTableHandler("products", () => ({ data: null, error: { message: "sem rede" } }));
    await acao();
    expect(aviso()).toHaveTextContent(`Não deu para ${oQue} "Bebidas". Nada foi alterado: não deu para conferir quais produtos estão nela.`);
    expect(categorias()).toEqual(["Bebidas", "Massas"]);
    expect(app.updateProduct).not.toHaveBeenCalled();
  });

  it("a que só existe nos produtos continua podendo mudar, e a lista gravada não é tocada", async () => {
    banco.t1.categorias_extra = ["Massas"];
    await abrir();
    await renomear("Bebidas", "Sucos");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(banco.produtos).toEqual([{ ...SUCO, category: "Sucos" }]);
    await excluir("Sucos");
    expect(banco.produtos).toEqual([{ ...SUCO, category: "Sem Categoria" }]);
    expect(categorias()).toEqual(["Massas"]);
    expect(app.recarregarProdutos).not.toHaveBeenCalled();
  });
});

describe("quem saiu do sistema no meio não mexe em nada com o login do próximo", () => {
  const sair = (responder) => { app.aindaComQuemPediu.mockReturnValue(false); return responder(); };
  const nadaNosProdutos = () => {
    expect(app.updateProduct).not.toHaveBeenCalled();
    expect(app.setCategoriaGrupo).not.toHaveBeenCalled();
    expect(app.recarregarProdutos).not.toHaveBeenCalled();
  };

  it("enquanto a lista era gravada: nem nos produtos nem no tipo", async () => {
    await abrir();
    banco.aoGravar = sair;
    await excluir("Bebidas");
    expect(categorias()).toEqual(["Massas"]);
    nadaNosProdutos();
  });

  it.each([
    ["os que a tela mostrava", [{ id: 1 }]],
    ["com um que entrou lá", [{ id: 1 }, { id: 2 }]],
  ])("enquanto os produtos dela eram conferidos (%s): nem na lista", async (_, data) => {
    await abrir();
    mockSupabase.current.setTableHandler("products", () => sair(() => ({ data, error: null })));
    await excluir("Bebidas");
    expect(categorias()).toEqual(["Bebidas", "Massas"]);
    nadaNosProdutos();
  });
});

// Ajuste 2 da revisão: a conferência dos produtos vinha antes do prazo de
// `mudarConfig`, e a leitura parada é repetida pelo supabase-js. A tela ficava presa
// por 87 segundos, e a exclusão entrava muito depois de a pessoa ter desistido.
describe("com a rede parada", () => {
  const NADA_MUDOU = "Nada foi alterado: o sistema demorou demais para responder. Confira a internet e tente de novo.";
  const adiar = () => { let soltar; const promessa = new Promise((r) => { soltar = r; }); return { promessa, soltar }; };
  const passar = (ms) => act(() => vi.advanceTimersByTimeAsync(ms));
  /** A leitura dos produtos da categoria só responde quando o teste soltar. */
  const prenderProdutos = () => {
    const presa = adiar();
    mockSupabase.current.setTableHandler("products", ({ method }) => (method === "select" ? presa.promessa : undefined));
    return presa;
  };
  const adicionar = () => document.querySelector(".produtos-view__cat-nova-btn");
  const nadaMudou = () => {
    expect(categorias()).toEqual(["Bebidas", "Massas"]);
    expect(banco.gravacoes).toBe(0);
    expect(app.updateProduct).not.toHaveBeenCalled();
    expect(app.setCategoriaGrupo).not.toHaveBeenCalled();
  };

  beforeEach(async () => { await abrir(); vi.useFakeTimers(); });
  afterEach(() => vi.useRealTimers());

  it.each([
    ["renomear", () => renomear("Bebidas", "Sucos")],
    ["excluir", () => excluir("Bebidas")],
  ])("%s solta a tela em 15 segundos, e a resposta que chega depois não grava nada", async (oQue, acao) => {
    const presa = prenderProdutos();
    await acao();
    await passar(14_999);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(adicionar()).toHaveTextContent("...");
    await passar(1);
    expect(aviso()).toHaveTextContent(`Não deu para ${oQue} "Bebidas". ${NADA_MUDOU}`);
    expect(adicionar()).toHaveTextContent("Adicionar");
    expect(within(linha("Massas")).getByRole("button", { name: "Excluir" })).toBeEnabled();

    presa.soltar({ data: [{ id: 1 }], error: null });
    await passar(120_000);
    nadaMudou();
  });

  it("os 15 segundos são um só, para os produtos e para a lista", async () => {
    const presa = prenderProdutos();
    banco.aoLer = () => new Promise(() => {});
    await excluir("Bebidas");
    await passar(10_000);
    presa.soltar({ data: [{ id: 1 }], error: null });
    await passar(4_999);
    expect(screen.queryByRole("alert")).toBeNull();
    await passar(1);
    expect(aviso()).toHaveTextContent(NADA_MUDOU);
    nadaMudou();
  });

  it("enquanto exclui, a janela não fecha como se tivesse cancelado", async () => {
    const presa = prenderProdutos();
    await excluir("Bebidas");
    expect(botao("Excluindo...")).toBeDisabled();
    expect(botao("Cancelar")).toBeDisabled();
    const fundo = botao("Cancelar").closest(".produtos-view__confirm-overlay");
    await act(async () => { fireEvent.mouseDown(fundo); fireEvent.click(fundo); });
    expect(botao("Excluindo...")).toBeInTheDocument();
    presa.soltar({ data: [{ id: 1 }], error: null });
    await passar(0);
    expect(screen.queryByRole("button", { name: "Cancelar" })).toBeNull();
    expect(categorias()).toEqual(["Massas"]);
  });

  it("nem a edição do nome", async () => {
    const presa = prenderProdutos();
    await renomear("Bebidas", "Sucos");
    expect(botao("Cancelar edição")).toBeDisabled();
    fireEvent.keyDown(within(janela()).getByDisplayValue("Sucos"), { key: "Escape" });
    // Nem o X nem o toque fora: o resultado da mudança só aparece dentro da janela.
    expect(botao("Fechar")).toBeDisabled();
    const fundo = janela().closest(".produtos-view__confirm-overlay");
    await act(async () => { fireEvent.mouseDown(fundo); fireEvent.click(fundo); });
    expect(within(janela()).getByDisplayValue("Sucos")).toBeInTheDocument();
    presa.soltar({ data: [{ id: 1 }], error: null });
    await passar(0);
    expect(linha("Sucos")).toHaveTextContent("1 produto");
    expect(botao("Fechar")).toBeEnabled();
  });

  it("reler os produtos depois da recusa também tem limite", async () => {
    banco.t1.categorias_extra = ["Drinks", "Massas"];
    app.recarregarProdutos.mockImplementation(() => new Promise(() => {}));
    await excluir("Bebidas");
    await passar(15_000);
    expect(aviso()).toHaveTextContent(/Nada foi alterado. Recarregue a página para ver como ficou/);
    expect(adicionar()).toHaveTextContent("Adicionar");
  });

  it("e depois da mudança feita: a tela diz que foi feita e como ver", async () => {
    banco.produtos.push({ id: 2, name: "Água", price: 5, category: "Bebidas" });
    app.recarregarProdutos.mockImplementation(() => new Promise(() => {}));
    await renomear("Bebidas", "Sucos");
    await passar(15_000);
    expect(categorias()).toEqual(["Sucos", "Massas"]);
    expect(aviso()).toHaveTextContent("A mudança foi feita, mas esta tela não conseguiu se atualizar. Recarregue a página para ver como ficou.");
    expect(adicionar()).toHaveTextContent("Adicionar");
  });
});
