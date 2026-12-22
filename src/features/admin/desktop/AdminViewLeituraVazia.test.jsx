// @vitest-environment jsdom
// Rodada 236: com a sessão vencida e a renovação falhando, o supabase-js segue
// com a chave anônima e o banco esconde as linhas SEM dar erro. A Área Admin
// lia "nenhum cadastro", e o próximo salvar gravava uma lista só com ele por
// cima da lista completa. Aqui o banco falso responde como o de verdade: sem
// sessão, ou com a de outro estabelecimento, nenhuma linha e nenhum erro.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";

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

import { setAppMock, renderWithProviders } from "@/test/mockApp";
import AdminView from "./AdminView";

const PIZZA = { id: 10, name: "Pizza Margherita", category: "Pizzas", unidade_estoque: "un" };
const LASANHA = { id: 11, name: "Lasanha", category: "Massas", unidade_estoque: "un" };
const MISTO = { id: 12, name: "Misto Quente", category: "Lanches", unidade_estoque: "un" };
const ficha = (id, produto, extra = {}) => ({ id, produtoId: produto.id, nome: produto.name, categoria: produto.category, rendimento: "1", ingredientes: [], preparo: "", ...extra });
const FICHAS = [ficha("fp", PIZZA), ficha("fl", LASANHA)];
const FORNECEDOR = { id: "f1", nome: "Distribuidora Sul", cnpj: "", categoria: "", contato: "", telefone: "", email: "", observacoes: "" };

/** Token só no formato: o app lê o estabelecimento, quem confere é o servidor. */
const tokenDe = (tenantId, vez = 1) => `x.${btoa(JSON.stringify({ vez, app_metadata: { tenant_id: tenantId } }))}.x`;
const DESTE = tokenDe("t1"); // o estabelecimento aberto do mockApp

let banco;
let sessao;
let recusarGravacao;
const copia = (v) => JSON.parse(JSON.stringify(v));

beforeEach(() => {
  const sb = mockSupabase.current;
  sb.reset();
  setAppMock({ products: [PIZZA, LASANHA, MISTO] });
  banco = { fichas_tecnicas: copia(FICHAS), fornecedores: [copia(FORNECEDOR)] };
  sessao = DESTE;
  recusarGravacao = null;
  sb.auth.getSession.mockImplementation(() => Promise.resolve({ data: { session: sessao ? { access_token: sessao } : null }, error: null }));
  sb.setTableHandler("config", ({ method, args }) => {
    const enxerga = sessao === DESTE;
    if (method === "upsert") {
      if (recusarGravacao) return recusarGravacao(args[0]);
      if (!enxerga) return { data: null, error: { message: "row-level security" } };
      banco[args[0].key] = copia(args[0].value);
      return { data: null, error: null };
    }
    const chaves = sb.calls.filter((c) => c.table === "config" && c.method === "in").at(-1).args[1];
    return { data: enxerga ? chaves.filter((k) => k in banco).map((key) => ({ key, value: copia(banco[key]) })) : [], error: null };
  });
});

const botao = (name) => screen.getByRole("button", { name });
const clicar = (alvo) => act(async () => { fireEvent.click(alvo); });
const nomes = (chave) => banco[chave].map((i) => i.nome);

async function abrir(secao) {
  renderWithProviders(<AdminView />);
  await clicar(await screen.findByText(secao));
}

/** Preenche a ficha nova até deixar o Salvar pronto para o toque. */
async function preencherFichaNova(produto = MISTO) {
  await clicar(botao("Nova Ficha"));
  fireEvent.focus(screen.getAllByPlaceholderText("Buscar produto...")[0]);
  fireEvent.mouseDown(screen.getAllByRole("button", { name: new RegExp(produto.name) })[0]);
}

/** Abre a janela de editar (0) ou de excluir (-1) do cartão ou da linha. */
const acaoDe = (nome, qual) => {
  const lugar = screen.getByText(nome).closest(".fichas-tab__card, tr");
  return clicar(within(lugar).getAllByRole("button").at(qual));
};
const janela = () => document.querySelector(".admin__modal, .admin__delete-modal");
const avisoDaJanela = () => within(janela()).getByRole("alert");
const topo = () => document.querySelector(".admin-view__erro");

describe("leitura vazia sem erro, com a sessão vencida", () => {
  it("salvar uma ficha depois que a sessão volta não apaga as que já existiam", async () => {
    sessao = null;
    await abrir("Ficha Técnica");
    sessao = DESTE;
    await preencherFichaNova();
    await clicar(botao("Salvar"));
    expect(nomes("fichas_tecnicas")).toEqual(["Pizza Margherita", "Lasanha", "Misto Quente"]);
    // A leitura feita antes de gravar também pôs a tela em dia.
    expect(screen.getByText("3 fichas cadastradas")).toBeInTheDocument();
    expect(topo()).toBeNull();
  });

  it("é falha, com o aviso no topo, e nada é gravado enquanto não der para ler", async () => {
    sessao = null;
    await abrir("Fornecedores");
    expect(topo()).toHaveTextContent(/não deu para carregar os dados do administrativo/i);
    await clicar(botao("Novo Fornecedor"));
    fireEvent.change(screen.getByPlaceholderText("Nome do fornecedor"), { target: { value: "Atacadão Norte" } });
    // Mesmo que o banco aceitasse a gravação, ela não pode nem ser tentada.
    recusarGravacao = () => { throw new Error("não podia gravar"); };
    await clicar(botao("Salvar"));
    expect(avisoDaJanela()).toHaveTextContent(/nada foi salvo.*tente de novo/i);
    expect(screen.getByPlaceholderText("Nome do fornecedor")).toHaveValue("Atacadão Norte");
    expect(mockSupabase.current.calls.some((c) => c.method === "upsert")).toBe(false);
  });

  it("Tentar de novo traz as listas sem recarregar a página", async () => {
    sessao = null;
    await abrir("Fornecedores");
    await clicar(botao("Tentar de novo"));
    expect(topo()).toBeInTheDocument();
    sessao = DESTE;
    await clicar(botao("Tentar de novo"));
    expect(topo()).toBeNull();
    expect(screen.getByText("Distribuidora Sul")).toBeInTheDocument();
  });

  it("com a sessão de outro estabelecimento neste navegador também é falha", async () => {
    sessao = tokenDe("t2");
    renderWithProviders(<AdminView />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/não deu para carregar/i);
    // Nem os cartões dizem que não há nada cadastrado.
    expect(screen.queryByText("0 registros")).not.toBeInTheDocument();
  });

  it("nos impostos, não mostra tudo como pendente, para ninguém gravar por cima do que já foi configurado", async () => {
    const sb = mockSupabase.current;
    sb.setTableHandler("itens_fiscal", () => ({ data: sessao === DESTE ? [{ item_id: PIZZA.id, ncm: "21069090" }] : [], error: null }));
    sessao = null;
    await abrir("Impostos");
    expect(screen.getByText("Não foi possível carregar as configurações fiscais.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Configurar" })).not.toBeInTheDocument();
    sessao = DESTE;
    await clicar(screen.getAllByRole("button", { name: "Tentar de novo" }).at(-1));
    expect(screen.getByText("NCM 21069090")).toBeInTheDocument();
  });
});

describe("estabelecimento novo e lista que fica vazia", () => {
  it("sem nenhum cadastro, abre sem aviso e a primeira ficha entra", async () => {
    banco = {};
    await abrir("Ficha Técnica");
    expect(topo()).toBeNull();
    await preencherFichaNova();
    await clicar(botao("Salvar"));
    expect(nomes("fichas_tecnicas")).toEqual(["Misto Quente"]);
    expect(janela()).toBeNull();
  });

  it("sem nenhum cadastro, a primeira compra entra", async () => {
    banco = {};
    await abrir("Compras");
    await clicar(botao("Registrar Compra"));
    fireEvent.change(screen.getByPlaceholderText("Nome do fornecedor"), { target: { value: "Feira" } });
    await clicar(botao("Salvar"));
    expect(banco.compras).toMatchObject([{ fornecedor: "Feira", total: 0, itens: [] }]);
  });

  it("nos impostos, sem nenhum item configurado, mostra tudo como pendente", async () => {
    await abrir("Impostos");
    expect(screen.getAllByRole("button", { name: "Configurar" })).toHaveLength(3);
  });

  it("excluir o último da lista funciona, e dá para cadastrar outro em seguida", async () => {
    await abrir("Fornecedores");
    await acaoDe("Distribuidora Sul", -1);
    await clicar(botao("Excluir"));
    expect(banco.fornecedores).toEqual([]);
    expect(janela()).toBeNull();

    await clicar(botao("Novo Fornecedor"));
    fireEvent.change(screen.getByPlaceholderText("Nome do fornecedor"), { target: { value: "Atacadão Norte" } });
    await clicar(botao("Salvar"));
    expect(nomes("fornecedores")).toEqual(["Atacadão Norte"]);
  });
});

describe("a releitura antes de gravar", () => {
  it("enquanto exclui, o botão diz isso e não aceita outro toque", async () => {
    await abrir("Fornecedores");
    await acaoDe("Distribuidora Sul", -1);
    let soltar;
    recusarGravacao = () => new Promise((r) => { soltar = () => r({ data: null, error: null }); });
    await clicar(botao("Excluir"));
    expect(botao("Excluindo...")).toBeDisabled();
    await act(async () => { soltar(); });
    expect(janela()).toBeNull();
  });

  const digitarFornecedor = async (nome = "Atacadão Norte") => {
    await abrir("Fornecedores");
    await clicar(botao("Novo Fornecedor"));
    fireEvent.change(screen.getByPlaceholderText("Nome do fornecedor"), { target: { value: nome } });
  };

  it("a sessão que se perdeu com a janela aberta não grava nada, e tentar de novo aproveita o que foi digitado", async () => {
    await digitarFornecedor();
    sessao = null;
    await clicar(botao("Salvar"));
    expect(avisoDaJanela()).toHaveTextContent(/nada foi salvo: não deu para ler a lista/i);
    sessao = DESTE;
    expect(nomes("fornecedores")).toEqual(["Distribuidora Sul"]);
    await clicar(botao("Salvar"));
    expect(nomes("fornecedores")).toEqual(["Distribuidora Sul", "Atacadão Norte"]);
    expect(janela()).toBeNull();
  });

  it("a lista que volta vazia, com itens na tela, não grava, avisa e lê tudo antes da próxima tentativa", async () => {
    await digitarFornecedor();
    const guardado = banco.fornecedores;
    banco.fornecedores = [];
    await clicar(botao("Salvar"));
    expect(avisoDaJanela()).toHaveTextContent(/nada foi salvo: a lista gravada veio vazia/i);
    expect(banco.fornecedores).toEqual([]);

    banco.fornecedores = guardado;
    await clicar(botao("Salvar"));
    expect(nomes("fornecedores")).toEqual(["Distribuidora Sul", "Atacadão Norte"]);
    expect(topo()).toBeNull();
  });

  it("todos excluídos de verdade em outro aparelho: a segunda tentativa entra", async () => {
    await digitarFornecedor();
    banco.fornecedores = [];
    await clicar(botao("Salvar"));
    await clicar(botao("Salvar"));
    expect(nomes("fornecedores")).toEqual(["Atacadão Norte"]);
  });

  it("a gravação que chegou com a resposta perdida não duplica nem culpa outro aparelho", async () => {
    await digitarFornecedor();
    recusarGravacao = ({ key, value }) => { banco[key] = copia(value); return { data: null, error: { message: "tempo esgotado" } }; };
    await clicar(botao("Salvar"));
    expect(avisoDaJanela()).toHaveTextContent(/não deu para salvar/i);
    recusarGravacao = null;
    fireEvent.change(screen.getByPlaceholderText("Nome do fornecedor"), { target: { value: "Atacadão do Norte" } });
    await clicar(botao("Salvar"));
    expect(nomes("fornecedores")).toEqual(["Distribuidora Sul", "Atacadão do Norte"]);
  });
});

describe("dois aparelhos com a Área Admin aberta", () => {
  it("o que o outro incluiu, editou e excluiu fica, e a tela passa a mostrar", async () => {
    banco.fornecedores = ["Sul", "Leste", "Oeste"].map((nome) => ({ ...FORNECEDOR, id: nome, nome }));
    await abrir("Fornecedores");
    await acaoDe("Sul", 0);
    // Enquanto isso, no outro aparelho.
    banco.fornecedores = [{ ...FORNECEDOR, id: "Sul", nome: "Sul" }, { ...FORNECEDOR, id: "Leste", nome: "Leste", contato: "Ana" }, { ...FORNECEDOR, id: "Norte", nome: "Norte" }];
    fireEvent.change(screen.getByPlaceholderText("(00) 00000-0000"), { target: { value: "11 3333" } });
    await clicar(botao("Salvar"));

    expect(banco.fornecedores).toMatchObject([{ nome: "Sul", telefone: "11 3333" }, { nome: "Leste", contato: "Ana" }, { nome: "Norte" }]);
    expect(screen.getByRole("cell", { name: "Norte" })).toBeInTheDocument();
    expect(screen.queryByRole("cell", { name: "Oeste" })).not.toBeInTheDocument();
  });

  it("a mesma ficha mudada nos dois: não passa por cima, diz o que houve e mantém o que foi digitado", async () => {
    await abrir("Ficha Técnica");
    await acaoDe("Lasanha", 0);
    banco.fichas_tecnicas[1].preparo = "Assar por 40 minutos.";
    fireEvent.change(screen.getByPlaceholderText("Descreva o preparo..."), { target: { value: "Assar por 1 hora." } });
    await clicar(botao("Salvar"));
    expect(avisoDaJanela()).toHaveTextContent(/nada foi salvo: este cadastro foi mudado em outro aparelho.*cancele e abra de novo/i);
    expect(screen.getByPlaceholderText("Descreva o preparo...")).toHaveValue("Assar por 1 hora.");
    expect(banco.fichas_tecnicas[1].preparo).toBe("Assar por 40 minutos.");
    // Tocar de novo não vence pela insistência.
    await clicar(botao("Salvar"));
    expect(banco.fichas_tecnicas[1].preparo).toBe("Assar por 40 minutos.");

    await clicar(botao("Cancelar"));
    await acaoDe("Lasanha", 0);
    expect(screen.getByPlaceholderText("Descreva o preparo...")).toHaveValue("Assar por 40 minutos.");
    fireEvent.change(screen.getByPlaceholderText("Descreva o preparo..."), { target: { value: "Assar por 1 hora." } });
    await clicar(botao("Salvar"));
    expect(banco.fichas_tecnicas[1].preparo).toBe("Assar por 1 hora.");
  });

  it("a ficha excluída lá não volta calada ao salvar aqui", async () => {
    await abrir("Ficha Técnica");
    await acaoDe("Lasanha", 0);
    banco.fichas_tecnicas.pop();
    await clicar(botao("Salvar"));
    expect(avisoDaJanela()).toHaveTextContent(/nada foi salvo: este cadastro foi excluído em outro aparelho/i);
    // A lista de trás se atualizou, e a janela continua sendo a de editar.
    expect(screen.getByText("Editar Ficha Técnica")).toBeInTheDocument();
    expect(nomes("fichas_tecnicas")).toEqual(["Pizza Margherita"]);
  });

  it("excluir o que mudou lá pede para conferir antes", async () => {
    await abrir("Fornecedores");
    await acaoDe("Distribuidora Sul", -1);
    banco.fornecedores[0].observacoes = "Contrato novo";
    await clicar(botao("Excluir"));
    expect(avisoDaJanela()).toHaveTextContent(/nada foi excluído: este cadastro foi mudado em outro aparelho/i);
    await clicar(botao("Excluir"));
    expect(banco.fornecedores).toHaveLength(1);

    await clicar(botao("Cancelar"));
    await acaoDe("Distribuidora Sul", -1);
    await clicar(botao("Excluir"));
    expect(banco.fornecedores).toEqual([]);
  });

  it("nas compras, editar e excluir valem só para a compra tocada, da mais recente para a mais antiga", async () => {
    const compra = (id, data, extra = {}) => ({ id, fornecedor: `Fornecedor ${id}`, data, itens: [], total: 0, status: "pendente", observacoes: "", ...extra });
    banco.compras = [compra("c3", "2026-12-20"), compra("c2", "2026-12-10"), compra("c1", "2026-12-01")];
    banco.fornecedores = [];
    await abrir("Compras");
    await acaoDe("Fornecedor c1", 0);
    // Enquanto isso, no outro aparelho: uma compra paga e uma nova.
    banco.compras = [compra("c3", "2026-12-20", { status: "pago" }), compra("c4", "2026-12-15"), compra("c2", "2026-12-10"), compra("c1", "2026-12-01")];
    fireEvent.change(document.querySelector('input[type="date"]'), { target: { value: "2026-12-12" } });
    await clicar(botao("Salvar"));
    expect(janela()).toBeNull();
    expect(banco.compras.map((c) => [c.id, c.status])).toEqual([["c3", "pago"], ["c4", "pendente"], ["c1", "pendente"], ["c2", "pendente"]]);

    await acaoDe("Fornecedor c1", -1);
    await clicar(botao("Excluir"));
    expect(banco.compras.map((c) => c.id)).toEqual(["c3", "c4", "c2"]);
  });

  it("excluir o que já foi excluído lá só tira da tela", async () => {
    banco.fornecedores.push({ ...FORNECEDOR, id: "f2", nome: "Norte" });
    await abrir("Fornecedores");
    await acaoDe("Norte", -1);
    banco.fornecedores.pop();
    await clicar(botao("Excluir"));
    await waitFor(() => expect(screen.queryByRole("cell", { name: "Norte" })).not.toBeInTheDocument());
    expect(nomes("fornecedores")).toEqual(["Distribuidora Sul"]);
  });
});
