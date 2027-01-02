// @vitest-environment jsdom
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

const PRODUTO = { id: 1, name: "X-Burguer", price: 20, category: "Lanches", emoji: "🍔" };

/** Responde a leitura de `config` (categorias extras; `null` é quem não criou nenhuma) e trava/libera o upsert. */
function configuracao({ extras = ["Lanches"], erroLeitura = null, erroGravacao = null } = {}) {
  const banco = instalarBancoDaConfig(mockSupabase.current);
  banco.produtos = [PRODUTO];
  if (extras) banco.t1.categorias_extra = extras;
  if (erroLeitura) banco.aoLer = () => ({ data: null, error: erroLeitura });
  if (erroGravacao) banco.aoGravar = () => ({ data: null, error: erroGravacao });
}

async function abrirCategorias(user) {
  await user.click(screen.getByRole("button", { name: /categorias/i }));
  return screen.findByText("Nova Categoria");
}

let updateProduct;

beforeEach(() => {
  mockSupabase.current.reset();
  updateProduct = vi.fn(() => Promise.resolve({ error: null }));
  setAppMock({ products: [PRODUTO], updateProduct });
  configuracao();
});

describe("ProdutosView, categorias com leitura falha", () => {
  it("avisa e trava a edição quando não deu para ler as categorias", async () => {
    const user = userEvent.setup();
    configuracao({ erroLeitura: { message: "permission denied", code: "42501" } });
    render(<ProdutosView />);
    await abrirCategorias(user);

    expect(screen.getByRole("alert")).toHaveTextContent(/não deu para carregar as categorias personalizadas/i);
    await user.type(screen.getByPlaceholderText(/ex: bebidas/i), "Sobremesas");
    expect(screen.getByRole("button", { name: "Adicionar" })).toBeDisabled();
  });

  it("linha sem resultado, com o login valendo, é lista vazia, não falha", async () => {
    const user = userEvent.setup();
    configuracao({ extras: null });
    render(<ProdutosView />);
    await abrirCategorias(user);

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await user.type(screen.getByPlaceholderText(/ex: bebidas/i), "Sobremesas");
    // o tipo é obrigatório: sem ele, Adicionar segue travado
    expect(screen.getByRole("button", { name: "Adicionar" })).toBeDisabled();
    await user.click(screen.getByRole("radio", { name: "Outro" }));
    expect(screen.getByRole("button", { name: "Adicionar" })).toBeEnabled();
  });
});

describe("ProdutosView, criar categoria", () => {
  it("gravação recusada desfaz a categoria e avisa", async () => {
    const user = userEvent.setup();
    configuracao({ erroGravacao: { message: "rls" } });
    render(<ProdutosView />);
    await abrirCategorias(user);

    await user.type(screen.getByPlaceholderText(/ex: bebidas/i), "Sobremesas");
    await user.click(screen.getByRole("radio", { name: "Outro" }));
    await user.click(screen.getByRole("button", { name: "Adicionar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/não deu para criar a categoria "sobremesas"/i);
    const lista = document.querySelector(".produtos-view__cat-lista");
    expect(within(lista).queryByText("Sobremesas")).not.toBeInTheDocument();
  });

  it("gravação boa cria a categoria e limpa o campo", async () => {
    const user = userEvent.setup();
    render(<ProdutosView />);
    await abrirCategorias(user);

    await user.type(screen.getByPlaceholderText(/ex: bebidas/i), "Sobremesas");
    await user.click(screen.getByRole("radio", { name: "Outro" }));
    await user.click(screen.getByRole("button", { name: "Adicionar" }));

    const lista = document.querySelector(".produtos-view__cat-lista");
    await waitFor(() => expect(within(lista).getByText("Sobremesas")).toBeInTheDocument());
    expect(screen.getByPlaceholderText(/ex: bebidas/i)).toHaveValue("");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("ProdutosView, excluir categoria", () => {
  async function abrirConfirmacaoDeExcluir(user) {
    await abrirCategorias(user);
    const lista = document.querySelector(".produtos-view__cat-lista");
    const linha = within(lista).getByText("Lanches").closest(".produtos-view__cat-item");
    await user.click(within(linha).getAllByRole("button").at(-1)); // lixeira
    return screen.findByText("Excluir categoria?");
  }

  it("gravação recusada não mexe em produto nenhum", async () => {
    const user = userEvent.setup();
    configuracao({ erroGravacao: { message: "rls" } });
    render(<ProdutosView />);
    await abrirConfirmacaoDeExcluir(user);

    await user.click(screen.getByRole("button", { name: /mover e excluir/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/não deu para excluir "lanches". nada foi alterado/i);
    // O produto NÃO pode ter sido jogado em "Sem Categoria" antes de a lista
    // ser gravada: essa era a perda silenciosa da ordem antiga.
    expect(updateProduct).not.toHaveBeenCalled();
    const lista = document.querySelector(".produtos-view__cat-lista");
    expect(within(lista).getByText("Lanches")).toBeInTheDocument();
  });

  it("gravação boa move os produtos para Sem Categoria", async () => {
    const user = userEvent.setup();
    render(<ProdutosView />);
    await abrirConfirmacaoDeExcluir(user);

    await user.click(screen.getByRole("button", { name: /mover e excluir/i }));

    await waitFor(() => expect(updateProduct).toHaveBeenCalledWith(1, { category: "Sem Categoria" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("produto que não aceitou a troca vira aviso", async () => {
    const user = userEvent.setup();
    updateProduct.mockResolvedValue({ error: { message: "rls" } });
    render(<ProdutosView />);
    await abrirConfirmacaoDeExcluir(user);

    await user.click(screen.getByRole("button", { name: /mover e excluir/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/1 produto continuou em "lanches"/i);
  });
});

describe("ProdutosView, renomear categoria", () => {
  async function abrirEdicao(user) {
    await abrirCategorias(user);
    const lista = document.querySelector(".produtos-view__cat-lista");
    const linha = within(lista).getByText("Lanches").closest(".produtos-view__cat-item");
    const botoes = within(linha).getAllByRole("button");
    await user.click(botoes[0]); // lápis
    return within(lista).getByDisplayValue("Lanches");
  }

  it("gravação recusada não renomeia nem mexe nos produtos", async () => {
    const user = userEvent.setup();
    configuracao({ erroGravacao: { message: "rls" } });
    render(<ProdutosView />);
    const input = await abrirEdicao(user);

    await user.clear(input);
    await user.type(input, "Sanduíches{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent(/não deu para renomear "lanches". nada foi alterado/i);
    expect(updateProduct).not.toHaveBeenCalled();
  });

  it("gravação boa renomeia e move os produtos", async () => {
    const user = userEvent.setup();
    render(<ProdutosView />);
    const input = await abrirEdicao(user);

    await user.clear(input);
    await user.type(input, "Sanduíches{Enter}");

    await waitFor(() => expect(updateProduct).toHaveBeenCalledWith(1, { category: "Sanduíches" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("ProdutosView, desabilitar a venda de um produto", () => {
  // Desabilitar não é excluir: o cadastro fica inteiro (preço, estoque,
  // ficha técnica) e o item só deixa de ser oferecido no PDV. É o
  // "acabou hoje" sem ter de recadastrar amanhã.
  const selo = () => screen.getByRole("switch", { name: /Vender X-Burguer no PDV/ });

  it("o selo mostra o estado de agora, em palavra", () => {
    render(<ProdutosView />);
    expect(selo()).toHaveTextContent("À venda");
    expect(selo()).toHaveAttribute("aria-checked", "true");
  });

  it("clicar desabilita, e grava só o campo da venda", async () => {
    const user = userEvent.setup();
    render(<ProdutosView />);
    await user.click(selo());
    expect(updateProduct).toHaveBeenCalledWith(1, { active: false });
  });

  it("produto desabilitado continua na lista, com o selo trocado", () => {
    setAppMock({ products: [{ ...PRODUTO, active: false }], updateProduct });
    render(<ProdutosView />);
    // Sumir da lista seria o pior desfecho: não haveria como religá-lo.
    expect(screen.getByText("X-Burguer")).toBeInTheDocument();
    expect(selo()).toHaveTextContent("Desabilitado");
    expect(selo()).toHaveAttribute("aria-checked", "false");
  });

  it("clicar num desabilitado volta a vender", async () => {
    const user = userEvent.setup();
    setAppMock({ products: [{ ...PRODUTO, active: false }], updateProduct });
    render(<ProdutosView />);
    await user.click(selo());
    expect(updateProduct).toHaveBeenCalledWith(1, { active: true });
  });

  it("falha ao gravar avisa e não some sozinho, porque a lista mentiria", async () => {
    const user = userEvent.setup();
    updateProduct.mockResolvedValueOnce({ error: { message: "sem permissão" } });
    render(<ProdutosView />);
    await user.click(selo());

    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent(/Não deu para desabilitar "X-Burguer"/);
    expect(alerta).toHaveTextContent(/Nada foi alterado/);

    await user.click(within(alerta).getByRole("button", { name: /Fechar aviso/ }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("quem não pode gravar não recebe um botão que vai falhar", () => {
    setAppMock({ products: [PRODUTO], updateProduct, currentUser: { role: "caixa", name: "Ana" } });
    render(<ProdutosView />);
    expect(selo()).toBeDisabled();
  });
});

describe("ProdutosView, insumo e item de produção não vão ao caixa", () => {
  // TD033 (rodada 203): nenhuma tela de venda oferece insumo nem item de
  // produção. O selo deles não pode dizer "À venda" nem falar em PDV; o que o
  // interruptor controla, para eles, é aparecer na ficha técnica e nos avisos
  // de estoque.
  const INSUMO = { id: 2, name: "Farinha de trigo", price: 0, category: "Insumo" };
  const PRODUCAO = { id: 3, name: "Molho da casa", price: 5, category: "Produção" };
  const seloInterno = (nome) =>
    screen.getByRole("switch", { name: new RegExp(`Usar ${nome} na ficha técnica e no estoque`) });

  it("ligados, não dizem que estão sendo vendidos no PDV", () => {
    setAppMock({ products: [PRODUTO, INSUMO, PRODUCAO], updateProduct });
    render(<ProdutosView />);

    for (const nome of ["Farinha de trigo", "Molho da casa"]) {
      expect(screen.queryByRole("switch", { name: new RegExp(`Vender ${nome}`) })).toBeNull();
      const selo = seloInterno(nome);
      expect(selo).toHaveAttribute("aria-checked", "true");
      expect(selo).toHaveTextContent("Uso interno");
      expect(selo).not.toHaveTextContent("À venda");
      expect(selo.getAttribute("title")).not.toMatch(/PDV|sendo vendido/);
      expect(selo.getAttribute("title")).toMatch(/não vai ao caixa/);
    }
    // Só o produto de cardápio continua dizendo que está à venda.
    expect(screen.getAllByTitle(/Está sendo vendido no PDV/)).toHaveLength(1);
    expect(screen.getByRole("switch", { name: /Vender X-Burguer no PDV/ })).toHaveTextContent("À venda");
  });

  it("vale para a categoria escrita de outro jeito", () => {
    setAppMock({ products: [{ ...PRODUCAO, category: " producao " }], updateProduct });
    render(<ProdutosView />);
    expect(seloInterno("Molho da casa")).toHaveTextContent("Uso interno");
    expect(screen.queryByTitle(/Está sendo vendido no PDV/)).toBeNull();
  });

  it("desligado mostra Desabilitado, sem falar em PDV, e o clique volta a usar", async () => {
    const user = userEvent.setup();
    setAppMock({ products: [{ ...INSUMO, active: false }], updateProduct });
    render(<ProdutosView />);
    const selo = seloInterno("Farinha de trigo");
    expect(selo).toHaveTextContent("Desabilitado");
    expect(selo).toHaveAttribute("aria-checked", "false");
    expect(selo.getAttribute("title")).not.toMatch(/PDV|vender/i);
    await user.click(selo);
    expect(updateProduct).toHaveBeenCalledWith(2, { active: true });
  });

  it("a falha ao religar não fala em voltar a vender", async () => {
    const user = userEvent.setup();
    updateProduct.mockResolvedValueOnce({ error: { message: "sem permissão" } });
    setAppMock({ products: [{ ...INSUMO, active: false }], updateProduct });
    render(<ProdutosView />);
    await user.click(seloInterno("Farinha de trigo"));
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent(/Não deu para voltar a usar "Farinha de trigo"/);
    expect(alerta).not.toHaveTextContent(/vender/);
  });

  it("o cadastro do item de produção avisa, junto do preço, que ele não vai ao caixa", async () => {
    const user = userEvent.setup();
    render(<ProdutosView />);
    await user.click(screen.getByRole("button", { name: "+ Item de Produção" }));
    expect(await screen.findByText("Novo Item de Produção")).toBeInTheDocument();
    expect(screen.getByText("Item de produção não aparece no caixa. Para vender, cadastre como produto.")).toBeInTheDocument();
  });

  it("o cadastro do produto comum não mostra esse aviso", async () => {
    const user = userEvent.setup();
    render(<ProdutosView />);
    await user.click(screen.getByRole("button", { name: "+ Novo Produto" }));
    expect(await screen.findByText("Novo Produto")).toBeInTheDocument();
    expect(screen.queryByText(/não aparece no caixa/)).toBeNull();
  });
});

describe("ProdutosView, editar produto com opções de escolha", () => {
  it("falha ao carregar as opções avisa na janela e não deixa salvar", async () => {
    const user = userEvent.setup();
    mockSupabase.current.setTableError("grupos_escolha", { message: "network error" });
    render(<ProdutosView />);

    await user.click(screen.getByRole("button", { name: "Editar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /não deu para carregar as opções de escolha deste produto\. feche e abra de novo para editar/i,
    );
    const salvar = screen.getByRole("button", { name: /salvar alterações/i });
    expect(salvar).toBeDisabled();
    await user.click(salvar);
    expect(updateProduct).not.toHaveBeenCalled();
    expect(mockSupabase.current.calls.some((c) => c.table === "grupos_escolha" && c.method === "delete")).toBe(false);
  });

  it("enquanto as opções carregam, o botão diz isso e fica travado", async () => {
    const user = userEvent.setup();
    let liberar;
    const espera = new Promise((r) => { liberar = r; });
    mockSupabase.current.setTableHandler("grupos_escolha", ({ method }) =>
      method === "select" ? espera.then(() => ({ data: [], error: null })) : undefined);
    render(<ProdutosView />);

    await user.click(screen.getByRole("button", { name: "Editar" }));

    expect(screen.getByRole("button", { name: /carregando opções/i })).toBeDisabled();
    liberar();
    expect(await screen.findByRole("button", { name: /salvar alterações/i })).toBeEnabled();
  });
});

// Item 5 da varredura de 2026-12-16: a exclusão ignorava o retorno. Produto que
// faz parte de um combo (o banco recusa, 23503) fechava a janela como se tivesse
// saído, e o log ainda gravava "Produto removido".
describe("ProdutosView, excluir produto que o banco recusa", () => {
  async function excluir(user, removeProduct) {
    setAppMock({ products: [PRODUTO], updateProduct, removeProduct });
    render(<ProdutosView />);
    await user.click(await screen.findByRole("button", { name: "Excluir" }));
    await user.click(screen.getByRole("button", { name: "Sim, excluir" }));
  }

  it("produto em combo: a janela fica aberta e explica o que fazer", async () => {
    const { logAction } = await import("@/features/auditoria/dados/logger");
    vi.mocked(logAction).mockClear();
    const user = userEvent.setup();
    const removeProduct = vi.fn(() => Promise.resolve({ error: { code: "23503", message: "violates foreign key constraint" } }));
    await excluir(user, removeProduct);

    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent("Este produto faz parte de um combo. Tire ele do combo antes de excluir.");
    expect(screen.getByText("Excluir produto?")).toBeInTheDocument();
    expect(logAction).not.toHaveBeenCalledWith(expect.anything(), "produto:remover", expect.anything());
  });

  // A recusa sem linha (quem perdeu o acesso) tem frase própria desde a rodada 300
  // (ProdutosView.acessoMudado.test.jsx): tentar de novo nunca a resolve.
  it("outra recusa: a janela fica aberta, diz que nada foi apagado", async () => {
    const user = userEvent.setup();
    const removeProduct = vi.fn(() => Promise.resolve({ error: { message: "TypeError: Failed to fetch" } }));
    await excluir(user, removeProduct);

    expect(await screen.findByRole("alert")).toHaveTextContent("Não deu para excluir o produto. Nada foi apagado, tente de novo.");
  });

  it("exclusão que dá certo fecha a janela e registra no log", async () => {
    const { logAction } = await import("@/features/auditoria/dados/logger");
    vi.mocked(logAction).mockClear();
    const user = userEvent.setup();
    const removeProduct = vi.fn(() => Promise.resolve({ error: null }));
    await excluir(user, removeProduct);

    await waitFor(() => expect(screen.queryByText("Excluir produto?")).toBeNull());
    expect(logAction).toHaveBeenCalledWith(expect.anything(), "produto:remover", expect.anything());
  });

  it("cancelar e abrir de novo não mostra o erro da tentativa anterior", async () => {
    const user = userEvent.setup();
    const removeProduct = vi.fn(() => Promise.resolve({ error: { code: "23503" } }));
    await excluir(user, removeProduct);
    await screen.findByRole("alert");

    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await user.click(screen.getByRole("button", { name: "Excluir" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

// Rodada 231: o produto que a cozinha avisou que acabou está "À venda" no
// cadastro e não aparece para vender. O cadastro explica, com o caminho de volta.
describe("ProdutosView, produto que a cozinha avisou que acabou", () => {
  const agora = new Date();
  const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(agora);
  const ACABOU = { ...PRODUTO, active: true, acabou: { id: "a1", produto_id: 1, acabou_por: "Bea", acabou_em: agora.toISOString(), volta_em: "2999-01-01T03:00:00Z" } };
  let marcarVoltou;
  const preparar = (cozinha, produto = ACABOU) => {
    marcarVoltou = vi.fn(() => Promise.resolve({ error: null }));
    setAppMock({
      products: [produto], updateProduct, marcarVoltou,
      currentUser: { id: 1, name: "Ana", username: "ana", role: "admin", permissions: { cozinha } },
    });
    render(<ProdutosView />);
  };

  it("a lista diz que acabou, quem avisou e até quando, e o Voltou devolve", async () => {
    preparar(true);
    const linha = screen.getByRole("row", { name: /X-Burguer/ });
    expect(within(linha).getByRole("switch")).toHaveTextContent("Acabou");
    expect(linha).toHaveTextContent(`Bea avisou às ${hora}`);
    expect(linha).toHaveTextContent("Só hoje, volta sozinho amanhã");
    await userEvent.setup().click(within(linha).getByRole("button", { name: "Voltou, X-Burguer" }));
    expect(marcarVoltou).toHaveBeenCalledWith(ACABOU);
    expect(updateProduct).not.toHaveBeenCalled();
  });

  it("o Voltou que falha avisa na tela", async () => {
    preparar(true);
    marcarVoltou.mockResolvedValue({ error: { message: "Não deu para avisar agora. Toque de novo." } });
    await userEvent.setup().click(screen.getByRole("button", { name: "Voltou, X-Burguer" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Não deu para avisar agora. Toque de novo.");
  });

  it("sem a permissão Cozinha não há botão, e a tela diz quem pode", () => {
    preparar(false);
    expect(screen.queryByRole("button", { name: /Voltou/ })).not.toBeInTheDocument();
    expect(screen.getByRole("row", { name: /X-Burguer/ })).toHaveTextContent(/Quem tem a permissão Cozinha pode avisar que voltou/);
  });

  it("a janela de edição também avisa", async () => {
    preparar(true);
    await userEvent.setup().click(screen.getByRole("button", { name: "Editar" }));
    expect(await screen.findByText("Editar Produto")).toBeInTheDocument();
    expect(screen.getAllByText(`Bea avisou às ${hora}`)).toHaveLength(2);
  });

  it("sem aviso, a situação é a de sempre", () => {
    preparar(true, { ...PRODUTO, active: true });
    expect(screen.getByRole("switch")).toHaveTextContent("À venda");
    expect(screen.queryByText(/avisou/)).not.toBeInTheDocument();
  });
});

// Rodada 330 (TD096): o preço do cadastro era o campo de número do navegador, que
// com a interface em inglês descartava a vírgula ("8,50" virava 850).
describe("ProdutosView, preço digitado com vírgula (rodada 330)", () => {
  async function editarPreco(user, texto) {
    mockSupabase.current.setTableResult("grupos_escolha", { data: [], error: null });
    setAppMock({ products: [{ ...PRODUTO, unidade_estoque: "un" }], updateProduct });
    render(<ProdutosView />);
    await user.click(screen.getByRole("button", { name: "Editar" }));
    await screen.findByRole("button", { name: /salvar alterações/i });
    const campo = document.querySelector(".produtos-view__preco-input");
    await user.clear(campo);
    await user.type(campo, texto);
    return campo;
  }

  it("\"8,50\" grava o produto a R$ 8,50", async () => {
    const user = userEvent.setup();
    await editarPreco(user, "8,50");
    await user.click(await screen.findByRole("button", { name: /salvar alterações/i }));
    await waitFor(() => expect(updateProduct).toHaveBeenCalled());
    expect(updateProduct.mock.calls[0][1]).toMatchObject({ price: 8.5 });
  });

  it("preço que não é valor não grava e diz por quê junto do campo", async () => {
    const user = userEvent.setup();
    await editarPreco(user, "8,5o");
    expect(screen.getByRole("alert")).toHaveTextContent("Digite só números, com vírgula nos centavos. Exemplo: 8,50");
    await user.click(await screen.findByRole("button", { name: /salvar alterações/i }));
    expect(updateProduct).not.toHaveBeenCalled();
  });

  it("a opção de escolha com acréscimo que não é valor não deixa salvar o produto", async () => {
    const user = userEvent.setup();
    mockSupabase.current.setTableResult("grupos_escolha", {
      data: [{ id: "g1", nome: "Extras", minimo: 0, maximo: 0, origem: "lista", categoria: null, regra_preco: "soma", ordem: 0,
        grupo_escolha_itens: [{ id: "i1", produto_id: 1, preco_customizado: 2, ativo: true, ordem: 0 }] }],
      error: null,
    });
    render(<ProdutosView />);
    await user.click(screen.getByRole("button", { name: "Editar" }));
    const acrescimo = await screen.findByLabelText("Acréscimo de X-Burguer");
    await user.clear(acrescimo);
    await user.type(acrescimo, "2,5o");
    await user.click(await screen.findByRole("button", { name: /salvar alterações/i }));
    expect(updateProduct).not.toHaveBeenCalled();
    expect(await screen.findByText(/Confira o valor das opções de escolha/)).toBeInTheDocument();
  });
});
