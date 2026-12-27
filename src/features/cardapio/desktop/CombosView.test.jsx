// @vitest-environment jsdom
//
// B2 da auditoria: ao editar um combo, a composição era recriada em chamadas
// soltas, e uma falha no meio deixava o combo com itens a mais ou a menos. A
// tarefa 1.1 do plano de refatoração moveu o salvamento para a RPC atômica
// `salvar_combo`. Junto vão os dois outros defeitos da mesma tela: falha de carga virava
// "Nenhum combo criado", e o toggle Ativo/Inativo mudava a tela sem mudar o
// banco.
import { describe, it, expect, vi, beforeEach, onTestFinished } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";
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

import { MemoryRouter } from "react-router-dom";
import { setAppMock, renderWithProviders } from "@/test/mockApp";
import CombosView from "./CombosView";
import { RECUSAS_DO_COMBO } from "@/features/cardapio/regras/composicaoDoCombo";

const sz = { pad: 16, padSm: 8, fontSm: 12, fontBase: 14, fontLg: 18 };

const PRODUTO = { id: 7, name: "X-Burguer", price: 20, emoji: "🍔", category: "Lanches" };
const SUB = { id: 3, nome: "Batata média", preco: 8, categoria: "Acompanhamento", ativo: true };
const COMBO = {
  id: 1,
  nome: "Combo X",
  item_principal_id: 7,
  modo: "combo",
  preco_total: 28,
  ativo: true,
  combo_subprodutos: [{ quantidade: 1, subprodutos: { nome: SUB.nome, preco: SUB.preco } }],
  combo_produtos: [],
};

/** Deixa a lista carregada com um combo. */
async function montarComCombo() {
  mockSupabase.current.setTableResult("combos", { data: [COMBO], error: null });
  mockSupabase.current.setTableResult("subprodutos", { data: [SUB], error: null });
  renderWithProviders(<CombosView sz={sz} />);
  await waitFor(() => expect(screen.getByText("Combo X")).toBeInTheDocument());
}

beforeEach(() => {
  vi.clearAllMocks();
  mockSupabase.current?.reset?.();
  setAppMock({ products: [PRODUTO] });
});

describe("CombosView, carga da lista", () => {
  it("falha ao carregar avisa, em vez de dizer que não há combos", async () => {
    mockSupabase.current.setTableError("combos", { message: "network error" });

    renderWithProviders(<CombosView sz={sz} />);

    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent(/não deu para carregar os combos/i);
    expect(screen.queryByText("Nenhum combo criado")).not.toBeInTheDocument();
  });

  it("falha só na carga dos subprodutos também avisa", async () => {
    mockSupabase.current.setTableResult("combos", { data: [COMBO], error: null });
    mockSupabase.current.setTableError("subprodutos", { message: "network error" });

    renderWithProviders(<CombosView sz={sz} />);

    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent(/não deu para carregar os combos/i);
  });

  it("carga com sucesso lista o combo sem aviso", async () => {
    await montarComCombo();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("CombosView, ligar/desligar combo", () => {
  it("erro no banco desfaz a mudança e avisa", async () => {
    await montarComCombo();
    mockSupabase.current.setTableHandler("combos", ({ method }) =>
      method === "update" ? { data: null, error: { message: "permission denied" } } : undefined);
    const user = userEvent.setup();

    await user.click(screen.getByText("Ativo"));

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/não deu para mudar a situação do combo/i));
    // O combo continua ativo no banco — a tela precisa voltar a dizer "Ativo".
    expect(screen.getByText("Ativo")).toBeInTheDocument();
    expect(screen.queryByText("Inativo")).not.toBeInTheDocument();
  });

  // Rodada 290: a regra do banco recusa o UPDATE sem dar erro, só não pega linha
  // nenhuma. É o caso de quem perdeu o cargo com a tela aberta.
  it("banco que não muda linha nenhuma desfaz a mudança e diz o que fazer", async () => {
    await montarComCombo();
    mockSupabase.current.setTableHandler("combos", ({ method }) => (method === "update" ? { data: [], error: null } : undefined));

    await userEvent.setup().click(screen.getByText("Ativo"));

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo."));
    expect(screen.getByText("Ativo")).toBeInTheDocument();
  });

  it("sucesso mantém a mudança e não avisa nada", async () => {
    await montarComCombo();
    const user = userEvent.setup();

    await user.click(screen.getByText("Ativo"));

    await waitFor(() => expect(screen.getByText("Inativo")).toBeInTheDocument());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("CombosView, excluir combo", () => {
  it("banco que não apaga linha nenhuma mantém o combo na lista e diz o que fazer (rodada 290)", async () => {
    await montarComCombo();
    mockSupabase.current.setTableHandler("combos", ({ method }) => (method === "delete" ? { data: [], error: null } : undefined));
    const user = userEvent.setup();

    await user.click(screen.getByTitle("Excluir combo"));
    await user.click(screen.getByText("Sim, excluir"));

    expect(await screen.findByText(/nada foi gravado. seu acesso pode ter mudado/i)).toBeInTheDocument();
    await user.click(screen.getByText("Cancelar"));
    expect(screen.getByText("Combo X")).toBeInTheDocument();
  });

  it("exclusão que pegou tira o combo da lista", async () => {
    await montarComCombo();
    const user = userEvent.setup();

    await user.click(screen.getByTitle("Excluir combo"));
    await user.click(screen.getByText("Sim, excluir"));

    await waitFor(() => expect(screen.queryByText("Combo X")).not.toBeInTheDocument());
  });
});

describe("CombosView, editar combo (B2)", () => {
  /** Abre o modal de edição já com a composição carregada. */
  async function abrirEdicao(user) {
    await user.click(screen.getByTitle("Editar combo"));
    await screen.findByText("Editar Combo");
    // A composição vem de combo_subprodutos; espera ela aparecer no modal.
    await screen.findByText(SUB.nome);
  }

  function composicaoCarregada() {
    mockSupabase.current.setTableHandler("combo_subprodutos", ({ method }) =>
      method === "select"
        ? { data: [{ id: 11, quantidade: 1, preco_customizado: null, subprodutos: SUB }], error: null }
        : undefined);
    mockSupabase.current.setTableHandler("combo_produtos", ({ method }) =>
      method === "select" ? { data: [], error: null } : undefined);
  }

  // Tarefa 1.1 do plano de refatoração: o salvamento virou uma chamada só à
  // RPC `salvar_combo`, que grava combo e composição na mesma transação. O
  // cenário B2 (delete falha e os inserts seguem) deixou de existir no
  // navegador: quem garante "tudo ou nada" é o banco, coberto pelo guard
  // salvarComboSqlGuard.test.js. Aqui fica o contrato da tela.

  /** Nenhuma escrita direta nas tabelas do combo nem nas escolhas: tudo passa pela RPC. */
  function escritasDiretas() {
    return mockSupabase.current.calls.filter(
      (c) => ["insert", "update", "delete", "upsert"].includes(c.method)
        && ["combos", "combo_subprodutos", "combo_produtos", "grupos_escolha", "grupo_escolha_itens"].includes(c.table),
    );
  }

  it("edição bem-sucedida grava tudo numa chamada só e fecha o modal", async () => {
    await montarComCombo();
    composicaoCarregada();
    mockSupabase.current.setRpcResult("salvar_combo", { data: COMBO.id, error: null });
    const user = userEvent.setup();
    await abrirEdicao(user);

    await user.click(screen.getByRole("button", { name: /salvar alterações/i }));

    await waitFor(() => expect(screen.queryByText("Editar Combo")).not.toBeInTheDocument());
    const chamadas = mockSupabase.current.calls.filter((c) => c.rpc === "salvar_combo");
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0].args[0]).toMatchObject({
      p_combo_id: COMBO.id,
      p_nome: "Combo X",
      p_item_principal_id: 7,
      p_subprodutos: [{ subproduto_id: SUB.id, quantidade: 1, preco_customizado: null }],
      p_produtos: [],
      p_grupos: [],
    });
    expect(escritasDiretas()).toHaveLength(0);
  });

  it("recusa do banco aparece na tela e o modal continua aberto", async () => {
    await montarComCombo();
    composicaoCarregada();
    mockSupabase.current.setRpcError("salvar_combo", {
      code: "P0002",
      message: "Este combo não existe mais, ou seu usuário não pode alterá-lo.",
    });
    const user = userEvent.setup();
    await abrirEdicao(user);

    await user.click(screen.getByRole("button", { name: /salvar alterações/i }));

    await waitFor(() => expect(screen.getByText(/este combo não existe mais/i)).toBeInTheDocument());
    expect(screen.getByText("Editar Combo")).toBeInTheDocument();
    expect(escritasDiretas()).toHaveLength(0);
  });

  it("recusa da RLS vira frase que diz o que fazer", async () => {
    await montarComCombo();
    composicaoCarregada();
    mockSupabase.current.setRpcError("salvar_combo", {
      code: "42501",
      message: 'new row violates row-level security policy for table "combos"',
    });
    const user = userEvent.setup();
    await abrirEdicao(user);

    await user.click(screen.getByRole("button", { name: /salvar alterações/i }));

    await waitFor(() => expect(screen.getByText(/peça a um gerente/i)).toBeInTheDocument());
    expect(screen.queryByText(/row-level security/i)).not.toBeInTheDocument();
  });
});

describe("CombosView, editar combo não apaga composição nem escolhas", () => {
  const MSG = /não deu para carregar a composição e as escolhas deste combo\. feche e abra de novo para editar/i;

  function rpcDoCombo() {
    return mockSupabase.current.calls.filter((c) => c.rpc === "salvar_combo");
  }
  function apagouGrupos() {
    return mockSupabase.current.calls.some((c) => c.table === "grupos_escolha" && c.method === "delete");
  }

  for (const tabela of ["combo_subprodutos", "combo_produtos", "grupos_escolha"]) {
    it(`falha ao carregar ${tabela} avisa e não deixa salvar`, async () => {
      await montarComCombo();
      mockSupabase.current.setTableError(tabela, { message: "network error" });
      const user = userEvent.setup();

      await user.click(screen.getByTitle("Editar combo"));

      expect(await screen.findByText(MSG)).toBeInTheDocument();
      const salvar = screen.getByRole("button", { name: /salvar alterações/i });
      expect(salvar).toBeDisabled();
      await user.click(salvar);
      expect(rpcDoCombo()).toHaveLength(0);
      expect(apagouGrupos()).toBe(false);
    });
  }

  it("enquanto carrega, o botão diz isso e fica travado", async () => {
    await montarComCombo();
    let liberar;
    const espera = new Promise((r) => { liberar = r; });
    mockSupabase.current.setTableHandler("grupos_escolha", ({ method }) =>
      method === "select" ? espera.then(() => ({ data: [], error: null })) : undefined);
    const user = userEvent.setup();

    await user.click(screen.getByTitle("Editar combo"));

    expect(await screen.findByRole("button", { name: /carregando o combo/i })).toBeDisabled();
    liberar();
    expect(await screen.findByRole("button", { name: /salvar alterações/i })).toBeEnabled();
  });

  it("criar combo novo salva sem esperar carga nenhuma", async () => {
    await montarComCombo();
    mockSupabase.current.setRpcResult("salvar_combo", { data: 99, error: null });
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /criar combo/i }));
    await user.type(await screen.findByPlaceholderText(/combo x-burguer clássico/i), "Combo novo");
    await user.type(screen.getByLabelText(/preço fixo do combo/i), "25");
    await user.type(screen.getByPlaceholderText(/buscar e adicionar produto/i), "X-B");
    await user.click(await screen.findByRole("button", { name: /x-burguer/i }));

    const criar = screen.getAllByRole("button", { name: /criar combo/i }).at(-1);
    expect(criar).toBeEnabled();
    await user.click(criar);
    await waitFor(() => expect(rpcDoCombo()).toHaveLength(1));
  });
});

// Rodada 296 (g11 do QA de 24/12/2026): a tela deixava salvar o combo só com o
// principal, ou só com grupos de escolha, e o banco recusava; e as escolhas
// iam numa segunda chamada, depois do combo já gravado. Agora tela e banco
// aceitam o mesmo (regras/composicaoDoCombo.js) e as escolhas vão junto.
describe("CombosView, combo só de escolhas e combo só com o principal (rodada 296)", () => {
  const COMBO_ESCOLHAS = {
    id: 2,
    nome: "Monte seu lanche",
    item_principal_id: null,
    modo: "combo",
    preco_total: 30,
    ativo: true,
    combo_subprodutos: [],
    combo_produtos: [],
    grupos_escolha: [{ id: "g1" }],
  };
  const grupoLanche = (minimo) => ({
    id: "g1", produto_id: null, combo_id: 2, nome: "Lanche", minimo, maximo: 1, origem: "lista",
    categoria: null, regra_preco: "soma", ordem: 0,
    grupo_escolha_itens: [{ id: "i1", produto_id: 7, preco_customizado: null, ordem: 0, ativo: true }],
  });

  function rpcDoCombo() {
    return mockSupabase.current.calls.filter((c) => c.rpc === "salvar_combo");
  }
  function escritasNasEscolhas() {
    return mockSupabase.current.calls.filter(
      (c) => ["insert", "update", "delete", "upsert"].includes(c.method)
        && ["grupos_escolha", "grupo_escolha_itens"].includes(c.table),
    );
  }

  async function editarComboDeEscolhas(minimo) {
    mockSupabase.current.setTableResult("combos", { data: [COMBO_ESCOLHAS], error: null });
    mockSupabase.current.setTableResult("subprodutos", { data: [SUB], error: null });
    mockSupabase.current.setTableHandler("grupos_escolha", ({ method }) =>
      method === "select" ? { data: [grupoLanche(minimo)], error: null } : undefined);
    renderWithProviders(<CombosView sz={sz} />);
    await screen.findByText("Monte seu lanche");
    const user = userEvent.setup();
    await user.click(screen.getByTitle("Editar combo"));
    await screen.findByText("Editar Combo");
    await screen.findByDisplayValue("Lanche");
    return user;
  }

  async function abrirNovo(user) {
    await montarComCombo();
    await user.click(screen.getByRole("button", { name: /criar combo/i }));
    await user.type(await screen.findByPlaceholderText(/combo x-burguer clássico/i), "Combo novo");
  }

  it("a lista diz o que o combo só de escolhas tem, em vez de 'Produto removido · só o principal'", async () => {
    mockSupabase.current.setTableResult("combos", { data: [COMBO_ESCOLHAS], error: null });
    mockSupabase.current.setTableResult("subprodutos", { data: [SUB], error: null });
    renderWithProviders(<CombosView sz={sz} />);
    expect(await screen.findByText("Sem produto principal · 1 escolha")).toBeInTheDocument();
    expect(screen.queryByText(/produto removido/i)).not.toBeInTheDocument();
  });

  it("combo só de escolhas grava o combo e as escolhas numa chamada só, sem escrever nas escolhas por fora", async () => {
    mockSupabase.current.setRpcResult("salvar_combo", { data: COMBO_ESCOLHAS.id, error: null });
    const user = await editarComboDeEscolhas(1);

    await user.click(screen.getByRole("button", { name: /salvar alterações/i }));

    await waitFor(() => expect(screen.queryByText("Editar Combo")).not.toBeInTheDocument());
    expect(rpcDoCombo()).toHaveLength(1);
    expect(rpcDoCombo()[0].args[0]).toMatchObject({
      p_combo_id: 2,
      p_item_principal_id: null,
      p_subprodutos: [],
      p_produtos: [],
      p_preco_total: 30,
      p_grupos: [{ nome: "Lanche", minimo: 1, maximo: 1, origem: "lista", itens: [{ produto_id: 7, preco_customizado: null, ativo: true }] }],
    });
    expect(escritasNasEscolhas()).toHaveLength(0);
  });

  it("combo só com escolhas opcionais é recusado na tela, com a frase do banco, sem chamar o banco", async () => {
    const user = await editarComboDeEscolhas(0);

    await user.click(screen.getByRole("button", { name: /salvar alterações/i }));

    expect(await screen.findByText(RECUSAS_DO_COMBO.escolhaObrigatoria)).toBeInTheDocument();
    expect(rpcDoCombo()).toHaveLength(0);
    expect(screen.getByText("Editar Combo")).toBeInTheDocument();
  });

  it("combo novo só com o produto principal vai para o banco, com as escolhas vazias", async () => {
    mockSupabase.current.setRpcResult("salvar_combo", { data: "c-novo", error: null });
    const user = userEvent.setup();
    await abrirNovo(user);
    await user.type(screen.getByPlaceholderText("Buscar produto..."), "X-B");
    await user.click(await screen.findByRole("button", { name: /x-burguer/i }));

    await user.click(screen.getAllByRole("button", { name: /criar combo/i }).at(-1));

    await waitFor(() => expect(rpcDoCombo()).toHaveLength(1));
    expect(rpcDoCombo()[0].args[0]).toMatchObject({
      p_item_principal_id: 7, p_subprodutos: [], p_produtos: [], p_grupos: [], p_preco_total: 20,
    });
  });

  // Ajuste da revisão do segundo ajuste: o item a -25 puxava o total
  // calculado (principal de R$ 20) para -5, e a tela dizia "Informe o preço
  // do combo.", escondendo o item errado até alguém digitar um preço fixo.
  it("item negativo que deixa o total calculado negativo pede para conferir os preços dos itens", async () => {
    const user = userEvent.setup();
    await abrirNovo(user);
    await user.type(screen.getByPlaceholderText("Buscar produto..."), "X-B");
    await user.click(await screen.findByRole("button", { name: /x-burguer/i }));
    await user.type(screen.getByPlaceholderText("Buscar e adicionar subproduto..."), "Batata");
    await user.click(await screen.findByRole("button", { name: /batata média/i }));
    const cartao = screen.getByText("Batata média").closest(".combos-view__item-card");
    await user.click(cartao.querySelector(".combos-view__toggle"));
    fireEvent.change(screen.getByPlaceholderText("Preço para este combo (R$)"), { target: { value: "-25" } });
    // Rodada 330: o campo de dinheiro já recusa o negativo na digitação, junto
    // do campo; a frase do banco para o negativo (RECUSAS_DO_COMBO.precoItem)
    // continua coberta em combos.test.js e composicaoDoCombo.test.js.
    expect(screen.getByRole("alert")).toHaveTextContent("O valor não pode ser negativo.");

    await user.click(screen.getAllByRole("button", { name: /criar combo/i }).at(-1));

    expect(await screen.findByText(/Confira os preços dos itens: um deles não está escrito como valor\./)).toBeInTheDocument();
    expect(screen.queryByText(RECUSAS_DO_COMBO.preco)).not.toBeInTheDocument();
    expect(rpcDoCombo()).toHaveLength(0);
  });

  // Rodada 330 (TD096 e TD089): o preço para este combo era o campo de número
  // do navegador (a vírgula se perdia), e o zero digitado ia como "sem preço
  // próprio" enquanto o total calculado contava R$ 0.
  async function itemComPrecoProprio(user, texto) {
    await abrirNovo(user);
    await user.type(screen.getByPlaceholderText("Buscar produto..."), "X-B");
    await user.click(await screen.findByRole("button", { name: /x-burguer/i }));
    await user.type(screen.getByPlaceholderText("Buscar e adicionar subproduto..."), "Batata");
    await user.click(await screen.findByRole("button", { name: /batata média/i }));
    const cartao = screen.getByText("Batata média").closest(".combos-view__item-card");
    await user.click(cartao.querySelector(".combos-view__toggle"));
    const campo = screen.getByPlaceholderText("Preço para este combo (R$)");
    await user.clear(campo);
    await user.type(campo, texto);
  }
  const totalCalculado = () => document.querySelector(".combos-view__preco-total-valor");

  it("\"5,50\" no preço para este combo grava R$ 5,50 e o total conta R$ 5,50", async () => {
    mockSupabase.current.setRpcResult("salvar_combo", { data: 9, error: null });
    const user = userEvent.setup();
    await itemComPrecoProprio(user, "5,50");
    expect(totalCalculado()).toHaveTextContent("25,50");
    await user.click(screen.getAllByRole("button", { name: /criar combo/i }).at(-1));
    await waitFor(() => expect(rpcDoCombo()).toHaveLength(1));
    expect(rpcDoCombo()[0].args[0]).toMatchObject({
      p_preco_total: 25.5,
      p_subprodutos: [{ subproduto_id: SUB.id, quantidade: 1, preco_customizado: 5.5 }],
    });
  });

  it("zero no preço para este combo grava o item a R$ 0, como o total mostra", async () => {
    mockSupabase.current.setRpcResult("salvar_combo", { data: 9, error: null });
    const user = userEvent.setup();
    await itemComPrecoProprio(user, "0");
    expect(totalCalculado()).toHaveTextContent("20,00");
    await user.click(screen.getAllByRole("button", { name: /criar combo/i }).at(-1));
    await waitFor(() => expect(rpcDoCombo()).toHaveLength(1));
    expect(rpcDoCombo()[0].args[0]).toMatchObject({
      p_preco_total: 20,
      p_subprodutos: [{ subproduto_id: SUB.id, quantidade: 1, preco_customizado: 0 }],
    });
  });

  it("vazio no preço para este combo conta e grava o preço de catálogo", async () => {
    mockSupabase.current.setRpcResult("salvar_combo", { data: 9, error: null });
    const user = userEvent.setup();
    await itemComPrecoProprio(user, "5");
    await user.clear(screen.getByPlaceholderText("Preço para este combo (R$)"));
    expect(totalCalculado()).toHaveTextContent("28,00");
    await user.click(screen.getAllByRole("button", { name: /criar combo/i }).at(-1));
    await waitFor(() => expect(rpcDoCombo()).toHaveLength(1));
    expect(rpcDoCombo()[0].args[0]).toMatchObject({
      p_preco_total: 28,
      p_subprodutos: [{ subproduto_id: SUB.id, quantidade: 1, preco_customizado: null }],
    });
  });

  it("preço para este combo que não é valor não salva e diz por quê", async () => {
    const user = userEvent.setup();
    await itemComPrecoProprio(user, "5,5o");
    expect(screen.getByRole("alert")).toHaveTextContent("Digite só números, com vírgula nos centavos. Exemplo: 8,50");
    await user.click(screen.getAllByRole("button", { name: /criar combo/i }).at(-1));
    expect(await screen.findByText(/Confira os preços dos itens: um deles não está escrito como valor\./)).toBeInTheDocument();
    expect(rpcDoCombo()).toHaveLength(0);
  });

  it("\"1.234,56\" no preço fixo vale R$ 1.234,56, não R$ 1,23", async () => {
    mockSupabase.current.setRpcResult("salvar_combo", { data: 9, error: null });
    const user = userEvent.setup();
    await abrirNovo(user);
    await user.type(screen.getByPlaceholderText("Buscar produto..."), "X-B");
    await user.click(await screen.findByRole("button", { name: /x-burguer/i }));
    await user.type(screen.getByLabelText(/preço fixo do combo/i), "1.234,56");
    await user.click(screen.getAllByRole("button", { name: /criar combo/i }).at(-1));
    await waitFor(() => expect(rpcDoCombo()).toHaveLength(1));
    expect(rpcDoCombo()[0].args[0]).toMatchObject({ p_preco_total: 1234.56 });
  });

  it("combo vazio é recusado na tela com a mesma frase do banco", async () => {
    const user = userEvent.setup();
    await abrirNovo(user);
    await user.type(screen.getByLabelText(/preço fixo do combo/i), "25");

    await user.click(screen.getAllByRole("button", { name: /criar combo/i }).at(-1));

    expect(await screen.findByText(RECUSAS_DO_COMBO.vazio)).toBeInTheDocument();
    expect(rpcDoCombo()).toHaveLength(0);
  });

  it("banco ainda sem a migration e as escolhas falham: avisa, e salvar de novo atualiza o mesmo combo", async () => {
    const user = userEvent.setup();
    await abrirNovo(user);
    await user.type(screen.getByPlaceholderText("Buscar produto..."), "X-B");
    await user.click(await screen.findByRole("button", { name: /x-burguer/i }));
    // A primeira chamada de cada salvar é a nova (com p_grupos), que o banco antigo não conhece.
    const original = mockSupabase.current.rpc.getMockImplementation();
    onTestFinished(() => mockSupabase.current.rpc.mockImplementation(original));
    mockSupabase.current.rpc.mockImplementation((name, params) => {
      mockSupabase.current.calls.push({ rpc: name, args: [params] });
      return Promise.resolve("p_grupos" in params
        ? { data: null, error: { code: "PGRST202", message: "Could not find the function" } }
        : { data: "c-antigo", error: null });
    });
    mockSupabase.current.setTableError("grupos_escolha", { message: "network error" });

    await user.click(screen.getAllByRole("button", { name: /criar combo/i }).at(-1));
    expect(await screen.findByText(/o combo foi salvo, mas não deu para salvar as escolhas/i)).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: /criar combo/i }).at(-1));
    await waitFor(() => expect(rpcDoCombo()).toHaveLength(4));
    expect(rpcDoCombo()[3].args[0].p_combo_id).toBe("c-antigo");
  });
});

// Ajuste da rodada 296 (A-1 da revisão de segurança): na edição, o campo do
// preço fixo só vinha preenchido no combo sem principal. No combo com
// principal ele abria vazio, e salvar só o nome gravava o preço calculado por
// cima do preço de venda: a promoção voltava ao preço cheio, e o combo com
// escolha caía para o preço só do principal.
describe("CombosView, editar não muda o preço do combo sem a pessoa mudar", () => {
  const REFRI = { id: 8, name: "Refri", price: 6, category: "Bebidas" };
  const PROMO = {
    id: 3, nome: "Promo X", item_principal_id: 7, modo: "substituir", preco_total: 15, ativo: true,
    combo_subprodutos: [], combo_produtos: [], grupos_escolha: [],
  };
  const COM_BEBIDA = {
    id: 4, nome: "X e bebida", item_principal_id: 7, modo: "combo", preco_total: 25, ativo: true,
    combo_subprodutos: [], combo_produtos: [], grupos_escolha: [{ id: "g9" }],
  };
  const GRUPO_BEBIDA = {
    id: "g9", produto_id: null, combo_id: 4, nome: "Bebida", minimo: 1, maximo: 1, origem: "lista",
    categoria: null, regra_preco: "soma", ordem: 0,
    grupo_escolha_itens: [{ id: "i9", produto_id: 8, preco_customizado: null, ordem: 0, ativo: true }],
  };

  async function editarSoONome(combo, grupos) {
    setAppMock({ products: [PRODUTO, REFRI] });
    mockSupabase.current.setTableResult("combos", { data: [combo], error: null });
    mockSupabase.current.setTableResult("subprodutos", { data: [SUB], error: null });
    mockSupabase.current.setTableHandler("grupos_escolha", ({ method }) =>
      method === "select" ? { data: grupos, error: null } : undefined);
    mockSupabase.current.setRpcResult("salvar_combo", { data: combo.id, error: null });
    renderWithProviders(<CombosView sz={sz} />);
    await screen.findByText(combo.nome);
    const user = userEvent.setup();
    await user.click(screen.getByTitle("Editar combo"));
    const salvar = await screen.findByRole("button", { name: /salvar alterações/i });
    const nome = screen.getByPlaceholderText(/combo x-burguer clássico/i);
    await user.clear(nome);
    await user.type(nome, `${combo.nome} novo`);
    await user.click(salvar);
    await waitFor(() => expect(mockSupabase.current.calls.filter((c) => c.rpc === "salvar_combo")).toHaveLength(1));
    return mockSupabase.current.calls.find((c) => c.rpc === "salvar_combo").args[0];
  }

  it("a promoção só com o principal abre com o preço dela e continua com ele ao salvar o nome", async () => {
    const args = await editarSoONome(PROMO, []);
    expect(args).toMatchObject({ p_nome: "Promo X novo", p_item_principal_id: 7, p_modo: "substituir", p_preco_total: 15 });
  });

  it("o combo com principal e escolha de bebida continua com o preço dele, não cai para o preço só do principal", async () => {
    const args = await editarSoONome(COM_BEBIDA, [GRUPO_BEBIDA]);
    expect(args).toMatchObject({ p_nome: "X e bebida novo", p_item_principal_id: 7, p_preco_total: 25 });
    expect(args.p_grupos).toHaveLength(1);
  });

  it("o campo do preço fixo mostra o preço que está valendo", async () => {
    setAppMock({ products: [PRODUTO, REFRI] });
    mockSupabase.current.setTableResult("combos", { data: [PROMO], error: null });
    mockSupabase.current.setTableResult("subprodutos", { data: [SUB], error: null });
    renderWithProviders(<CombosView sz={sz} />);
    await screen.findByText(PROMO.nome);
    const user = userEvent.setup();
    await user.click(screen.getByTitle("Editar combo"));
    await screen.findByRole("button", { name: /salvar alterações/i });
    // Com vírgula, como o campo de dinheiro escreve (rodada 330).
    expect(screen.getByLabelText(/preço fixo do combo/i)).toHaveValue("15,00");
  });
});

// Rodada 300, item 1: a recusa de acesso nos combos pede a releitura do
// cadastro, como no Cadastro de Produtos. Quem perdeu o cargo em outro aparelho
// sai da tela com o aviso do cargo novo, em vez de seguir tentando.
describe("CombosView, recusa de acesso pede a releitura do cadastro (rodada 300)", () => {
  it("o liga e desliga que não pega linha nenhuma pede a releitura", async () => {
    mockSupabase.current.setTableResult("combos", { data: [COMBO], error: null });
    mockSupabase.current.setTableResult("subprodutos", { data: [SUB], error: null });
    const aoRecusarAcesso = vi.fn();
    renderWithProviders(<CombosView sz={sz} aoRecusarAcesso={aoRecusarAcesso} />);
    await screen.findByText("Combo X");
    mockSupabase.current.setTableHandler("combos", ({ method }) => (method === "update" ? { data: [], error: null } : undefined));

    await userEvent.setup().click(screen.getByText("Ativo"));

    await waitFor(() => expect(aoRecusarAcesso).toHaveBeenCalledTimes(1));
  });

  it("a exclusão que não apaga linha nenhuma pede a releitura", async () => {
    mockSupabase.current.setTableResult("combos", { data: [COMBO], error: null });
    mockSupabase.current.setTableResult("subprodutos", { data: [SUB], error: null });
    const aoRecusarAcesso = vi.fn();
    renderWithProviders(<CombosView sz={sz} aoRecusarAcesso={aoRecusarAcesso} />);
    await screen.findByText("Combo X");
    mockSupabase.current.setTableHandler("combos", ({ method }) => (method === "delete" ? { data: [], error: null } : undefined));
    const user = userEvent.setup();

    await user.click(screen.getByTitle("Excluir combo"));
    await user.click(screen.getByText("Sim, excluir"));

    await waitFor(() => expect(aoRecusarAcesso).toHaveBeenCalledTimes(1));
  });

  it("o salvar recusado pela regra do banco pede a releitura; a falha de rede, não", async () => {
    mockSupabase.current.setTableResult("combos", { data: [COMBO], error: null });
    mockSupabase.current.setTableResult("subprodutos", { data: [SUB], error: null });
    mockSupabase.current.setTableHandler("combo_subprodutos", ({ method }) =>
      method === "select" ? { data: [{ id: 11, quantidade: 1, preco_customizado: null, subprodutos: SUB }], error: null } : undefined);
    mockSupabase.current.setTableHandler("combo_produtos", ({ method }) =>
      method === "select" ? { data: [], error: null } : undefined);
    const aoRecusarAcesso = vi.fn();
    renderWithProviders(<CombosView sz={sz} aoRecusarAcesso={aoRecusarAcesso} />);
    await screen.findByText("Combo X");
    const user = userEvent.setup();
    await user.click(screen.getByTitle("Editar combo"));
    await screen.findByText(SUB.nome);

    mockSupabase.current.setRpcError("salvar_combo", { message: "TypeError: Failed to fetch" });
    await user.click(screen.getByRole("button", { name: /salvar alterações/i }));
    await screen.findByText(/não deu para salvar o combo/i);
    expect(aoRecusarAcesso).not.toHaveBeenCalled();

    mockSupabase.current.setRpcError("salvar_combo", {
      code: "P0002",
      message: "Este combo não existe mais, ou seu usuário não pode alterá-lo.",
    });
    await user.click(screen.getByRole("button", { name: /salvar alterações/i }));
    await screen.findByText(/este combo não existe mais/i);
    expect(aoRecusarAcesso).toHaveBeenCalledTimes(1);
  });
});

// Ajuste da revisão da rodada 300, ponto 10: o caixa com o Cadastro de Produtos
// liberado pela matriz vê a aba, mas o banco só deixa a gerência mudar combos
// (20270331). Cada toque era uma recusa que relia o cadastro.
describe("CombosView, quem não é da gerência só vê (ajuste da revisão da rodada 300)", () => {
  it("sem Criar Combo, Editar nem Excluir, e a situação não muda no toque", async () => {
    mockSupabase.current.setTableResult("combos", { data: [COMBO], error: null });
    mockSupabase.current.setTableResult("subprodutos", { data: [SUB], error: null });
    renderWithProviders(<CombosView sz={sz} podeMudar={false} />);
    await waitFor(() => expect(screen.getByText("Combo X")).toBeInTheDocument());

    expect(screen.queryByRole("button", { name: /Criar Combo/ })).toBeNull();
    expect(screen.queryByTitle("Editar combo")).toBeNull();
    expect(screen.queryByTitle("Excluir combo")).toBeNull();
    expect(screen.getByRole("button", { name: "Ativo" })).toBeDisabled();
  });

  it("a janela do combo aberta fecha quando a pessoa deixa de ser da gerência", async () => {
    const user = userEvent.setup();
    mockSupabase.current.setTableResult("combos", { data: [COMBO], error: null });
    mockSupabase.current.setTableResult("subprodutos", { data: [SUB], error: null });
    const { rerender } = renderWithProviders(<CombosView sz={sz} />);
    await waitFor(() => expect(screen.getByText("Combo X")).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /Criar Combo/ }));
    const tituloDaJanela = () => screen.queryByText("Criar Combo", { selector: ".combos-view__modal-titulo" });
    await waitFor(() => expect(tituloDaJanela()).toBeInTheDocument());

    rerender(<MemoryRouter><CombosView sz={sz} podeMudar={false} /></MemoryRouter>);

    await waitFor(() => expect(tituloDaJanela()).toBeNull());
  });
});
