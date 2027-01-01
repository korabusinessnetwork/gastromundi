// @vitest-environment jsdom
// Rodada 236: com a sessão vencida e a renovação falhando, o supabase-js segue
// com a chave anônima e o banco esconde as linhas SEM dar erro. A Área Admin
// lia "nenhum cadastro", e o próximo salvar gravava uma lista só com ele por
// cima da lista completa. Aqui o banco falso responde como o de verdade: sem
// sessão, ou com a de outro estabelecimento, nenhuma linha e nenhum erro.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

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

// Rodada 280: as seções da Gestão que gravam nos cadastros pedem a permissão
// Configurações, que o administrador tem. O dublê da sessão vem sem permissão.
const DONO = { id: 1, name: "Operador Teste", username: "teste", role: "admin", permissions: { configuracoes: true } };

const PIZZA = { id: 10, name: "Pizza Margherita", category: "Pizzas", unidade_estoque: "un" };
const LASANHA = { id: 11, name: "Lasanha", category: "Massas", unidade_estoque: "un" };
const MISTO = { id: 12, name: "Misto Quente", category: "Lanches", unidade_estoque: "un" };
const ficha = (id, produto, extra = {}) => ({ id, produtoId: produto.id, nome: produto.name, categoria: produto.category, rendimento: "1", ingredientes: [], preparo: "", ...extra });
const FICHAS = [ficha("fp", PIZZA), ficha("fl", LASANHA)];
const FORNECEDOR = { id: "f1", nome: "Distribuidora Sul", cnpj: "", categoria: "", contato: "", telefone: "", email: "", observacoes: "" };

/** Token só no formato: o app lê o estabelecimento, quem confere é o servidor. */
const tokenDe = (tenantId, cargo = "admin") => `x.${btoa(JSON.stringify({ app_metadata: { tenant_id: tenantId, gastro_role: cargo } }))}.x`;
const DESTE = tokenDe("t1"); // o estabelecimento aberto do mockApp
const DE_OUTRO = tokenDe("t2");

let banco; // o do estabelecimento desta tela, t1
let bancoDeOutro; // o de t2, onde o que se digita aqui nunca pode parar
let sessao;
let recusarGravacao;
const copia = (v) => JSON.parse(JSON.stringify(v));

beforeEach(() => {
  const sb = mockSupabase.current;
  sb.reset();
  sb.setRpcResult("gestao_ativa_no_cadastro", { data: true, error: null });
  setAppMock({ currentUser: DONO, products: [PIZZA, LASANHA, MISTO] });
  banco = { fichas_tecnicas: copia(FICHAS), fornecedores: [copia(FORNECEDOR)] };
  bancoDeOutro = {};
  sessao = DESTE;
  recusarGravacao = null;
  sb.auth.getSession.mockImplementation(() => Promise.resolve({ data: { session: sessao ? { access_token: sessao } : null }, error: null }));
  sb.setTableHandler("config", ({ method, args }) => {
    const deQuem = { [DESTE]: banco, [DE_OUTRO]: bancoDeOutro }[sessao];
    if (method === "upsert") {
      if (recusarGravacao) return recusarGravacao(args[0]);
      if (!deQuem) return { data: null, error: { message: "row-level security" } };
      deQuem[args[0].key] = copia(args[0].value);
      return { data: null, error: null };
    }
    const chaves = sb.calls.filter((c) => c.table === "config" && c.method === "in").at(-1).args[1];
    return { data: chaves.filter((k) => k in (deQuem ?? {})).map((key) => ({ key, value: copia(deQuem[key]) })), error: null };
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
const falhaDosImpostos = () => document.querySelector(".impostos-admin__erro");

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
    await clicar(botao("Voltar"));
    await clicar(screen.getByText("Fornecedores"));
    expect(screen.getByRole("cell", { name: "Distribuidora Sul" })).toBeInTheDocument();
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

  // Ajuste 1 da revisão: "0 fornecedores" e "Nenhum fornecedor cadastrado"
  // diziam que tudo tinha sumido, na tela onde a pessoa cadastraria de novo.
  it.each([
    ["Ficha Técnica", /0 fichas/, "Nenhuma ficha técnica cadastrada"],
    ["Fornecedores", /0 fornecedores/, "Nenhum fornecedor cadastrado"],
    ["Compras", /0 compras/, "Nenhuma compra registrada"],
  ])("na aba %s, não diz que não há nada cadastrado", async (secao, contagem, vazio) => {
    sessao = null;
    await abrir(secao);
    expect(screen.getByText("A lista não carregou. Toque em Tentar de novo.")).toBeInTheDocument();
    expect(screen.queryByText(contagem)).not.toBeInTheDocument();
    expect(screen.queryByText(vazio)).not.toBeInTheDocument();
    banco = {};
    sessao = DESTE;
    await clicar(botao("Tentar de novo"));
    expect(screen.getByText(contagem)).toBeInTheDocument();
    expect(screen.getByText(vazio)).toBeInTheDocument();
  });

  it.each([
    ["Ficha Técnica", "fichas_tecnicas", "Lasanha", "2 fichas cadastradas"],
    ["Fornecedores", "fornecedores", "Distribuidora Sul", "1 fornecedor"],
    ["Compras", "compras", "Feira", "1 compra registrada"],
  ])("em %s, a lista que já estava na tela continua nela quando uma leitura seguinte falha", async (secao, chave, nome, contagem) => {
    banco.compras = [{ id: "c1", fornecedor: "Feira", data: "2026-12-10", itens: [], total: 0, status: "pendente", observacoes: "" }];
    await abrir(secao);
    await acaoDe(nome, -1);
    banco[chave] = [];
    await clicar(botao("Excluir"));
    expect(topo()).toBeInTheDocument();
    expect(screen.getByText(contagem)).toBeInTheDocument();
    expect(screen.getAllByText(nome).length).toBeGreaterThan(0);
  });

  it("com a sessão de outro estabelecimento neste navegador também é falha", async () => {
    sessao = DE_OUTRO;
    bancoDeOutro.fornecedores = [{ ...FORNECEDOR, nome: "Fornecedor de lá" }];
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
    // A mesma orientação do aviso da Gestão: tentar na hora não muda nada.
    expect(falhaDosImpostos()).toHaveTextContent("Não deu para carregar as configurações fiscais. Confira a conexão, espere um minuto e tente de novo. Se continuar, saia do sistema e entre outra vez.");
    expect(topo()).toHaveTextContent(/confira a conexão, espere um minuto e tente de novo.*se continuar, saia do sistema e entre outra vez/i);
    expect(screen.queryByRole("button", { name: "Configurar" })).not.toBeInTheDocument();
    sessao = DESTE;
    await clicar(screen.getAllByRole("button", { name: "Tentar de novo" }).at(-1));
    // Com o NCM já gravado, o produto aparece como incompleto (falta o CFOP),
    // e não como "Sem imposto" (frente 3 do raio-x da nota).
    expect(screen.getByText("Informe o CFOP do produto.")).toBeInTheDocument();
  });

  // Ajuste da revisão: `itens_fiscal` só mostra linha a gerente e administrador, e
  // quem foi promovido fica com o token do cargo antigo até sair e entrar.
  it.each(["caixa", "garcom", null])("nos impostos, com o cargo %s no token, também não mostra tudo como pendente", async (cargo) => {
    mockSupabase.current.setTableHandler("itens_fiscal", () => ({ data: [], error: null }));
    await abrir("Impostos");
    expect(screen.getAllByRole("button", { name: "Configurar" })).toHaveLength(3);
    await clicar(botao("Voltar"));
    sessao = tokenDe("t1", cargo);
    await clicar(screen.getByText("Impostos"));
    expect(falhaDosImpostos()).toHaveTextContent("Só gerente e administrador veem as configurações fiscais. Se o seu cargo mudou, saia do sistema e entre outra vez.");
    expect(screen.queryByRole("button", { name: "Configurar" })).not.toBeInTheDocument();
    // Tentar de novo com o mesmo token não resolveria nunca.
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).not.toBeInTheDocument();
  });

  it("nos impostos, o gerente sem nenhum item configurado vê tudo como pendente", async () => {
    await abrir("Fornecedores");
    await clicar(botao("Voltar"));
    sessao = tokenDe("t1", "gerente");
    await clicar(screen.getByText("Impostos"));
    expect(screen.getAllByRole("button", { name: "Configurar" })).toHaveLength(3);
  });
});

// Ajuste da revisão: ao recarregar a página, a Gestão lia antes de o
// estabelecimento chegar, e o de quem ainda não tem cadastro mostrava um aviso
// vermelho de uma falha que não existia.
describe("enquanto o sistema ainda abre", () => {
  const PRODUTOS = [PIZZA, LASANHA, MISTO];
  const reabrir = (rerender, app) => act(async () => {
    setAppMock({ currentUser: DONO, products: PRODUTOS, ...app });
    rerender(<MemoryRouter><AdminView /></MemoryRouter>);
  });
  const leituras = () => mockSupabase.current.calls.filter((c) => c.table === "config" && c.method === "select");

  it("sem o estabelecimento, mostra Carregando e não lê; quando ele chega, abre sem aviso", async () => {
    banco = {};
    setAppMock({ currentUser: DONO, products: PRODUTOS, tenant: null, loading: true });
    const { rerender } = renderWithProviders(<AdminView />);
    await act(async () => {});
    expect(screen.getByText("Carregando...")).toBeInTheDocument();
    expect(topo()).toBeNull();
    expect(leituras()).toHaveLength(0);

    await reabrir(rerender, { loading: true });
    expect(topo()).toBeNull();
    expect(screen.queryByText("Carregando...")).not.toBeInTheDocument();
    expect(screen.getAllByText("0 registros").length).toBeGreaterThan(0);
    expect(leituras()).toHaveLength(1);
    // A carga do sistema que termina depois não faz ler de novo.
    await reabrir(rerender, { loading: false });
    expect(leituras()).toHaveLength(1);
  });

  it("se o sistema abre sem o estabelecimento, a leitura sai assim mesmo", async () => {
    setAppMock({ currentUser: DONO, products: PRODUTOS, tenant: null, loading: true });
    const { rerender } = renderWithProviders(<AdminView />);
    await reabrir(rerender, { tenant: null, loading: false });
    expect(topo()).toBeNull();
    await clicar(screen.getByText("Fornecedores"));
    expect(screen.getByRole("cell", { name: "Distribuidora Sul" })).toBeInTheDocument();
  });
});

// Ajuste da revisão: uma das leituras da abertura falhou (ou o app abriu sem
// internet) e a tela não sabe qual estabelecimento está aberto.
describe("sem saber qual estabelecimento está aberto", () => {
  beforeEach(() => { setAppMock({ currentUser: DONO, products: [PIZZA, LASANHA, MISTO], tenant: null }); });
  const cadastrar = async (nome) => {
    await clicar(botao("Novo Fornecedor"));
    fireEvent.change(screen.getByPlaceholderText("Nome do fornecedor"), { target: { value: nome } });
    await clicar(botao("Salvar"));
  };

  it("outra aba que entrou em outro estabelecimento não recebe o que se cadastra aqui", async () => {
    bancoDeOutro.fornecedores = [{ ...FORNECEDOR, id: "la", nome: "Fornecedor de lá" }];
    await abrir("Fornecedores");
    sessao = DE_OUTRO;
    await cadastrar("Atacadão Norte");
    expect(avisoDaJanela()).toHaveTextContent(/nada foi salvo/i);
    expect(nomes("fornecedores")).toEqual(["Distribuidora Sul"]);
    expect(bancoDeOutro.fornecedores).toHaveLength(1);
    // Nem tentando de novo pelo aviso: a lista de lá não aparece aqui.
    await clicar(botao("Cancelar"));
    expect(screen.getByRole("cell", { name: "Distribuidora Sul" })).toBeInTheDocument();

    sessao = DESTE;
    await cadastrar("Atacadão Norte");
    expect(nomes("fornecedores")).toEqual(["Distribuidora Sul", "Atacadão Norte"]);
  });

  it("vale também quando a primeira carga falhou, e Tentar de novo não traz a lista de lá", async () => {
    bancoDeOutro.fornecedores = [{ ...FORNECEDOR, id: "la", nome: "Fornecedor de lá" }];
    const daqui = banco;
    banco = {};
    await abrir("Fornecedores");
    expect(topo()).toBeInTheDocument();
    // Nem a tentativa sem sessão no meio faz a tela esquecer de quem ela é.
    sessao = null;
    await clicar(botao("Tentar de novo"));
    sessao = DE_OUTRO;
    await clicar(botao("Tentar de novo"));
    expect(topo()).toBeInTheDocument();
    expect(screen.queryByText("Fornecedor de lá")).not.toBeInTheDocument();
    banco = daqui;
    sessao = DESTE;
    await clicar(botao("Tentar de novo"));
    expect(topo()).toBeNull();
    expect(screen.getByRole("cell", { name: "Distribuidora Sul" })).toBeInTheDocument();
  });

  // Sem internet na abertura e com a sessão vencida, não há token para a carga:
  // o estabelecimento continua escrito no que ficou guardado no navegador.
  it("a carga sem sessão vale para o estabelecimento do token guardado: Salvar volta a gravar aqui, e só aqui", async () => {
    localStorage.setItem("sb-exemplo-auth-token", JSON.stringify({ access_token: DESTE }));
    bancoDeOutro.fornecedores = [{ ...FORNECEDOR, id: "la", nome: "Fornecedor de lá" }];
    try {
      sessao = null;
      await abrir("Fornecedores");
      sessao = DE_OUTRO;
      await cadastrar("Atacadão Norte");
      expect(avisoDaJanela()).toHaveTextContent(/nada foi salvo/i);
      expect(bancoDeOutro.fornecedores).toHaveLength(1);
      sessao = DESTE;
      await clicar(botao("Salvar"));
      expect(janela()).toBeNull();
      expect(nomes("fornecedores")).toEqual(["Distribuidora Sul", "Atacadão Norte"]);
      expect(topo()).toBeNull();
    } finally {
      localStorage.clear();
    }
  });

  it("a primeira compra entra quando já há fichas e fornecedores", async () => {
    await abrir("Compras");
    await clicar(botao("Registrar Compra"));
    fireEvent.change(document.querySelector("select"), { target: { value: "Distribuidora Sul" } });
    await clicar(botao("Salvar"));
    expect(janela()).toBeNull();
    expect(banco.compras).toMatchObject([{ fornecedor: "Distribuidora Sul" }]);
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
  // Ajuste 1 da revisão: cancelar durante a gravação e abrir outra janela fazia
  // a resposta da primeira fechar a segunda, com o que já estava digitado nela.
  const segurarGravacao = () => {
    let soltar;
    recusarGravacao = () => new Promise((r) => { soltar = r; });
    return (resposta) => act(async () => { soltar(resposta); });
  };
  const fecharNoCanto = () => document.querySelector(".admin__modal-fechar");
  const tocarFora = () => {
    const fundo = janela().parentElement;
    fireEvent.mouseDown(fundo);
    fireEvent.click(fundo);
  };

  it("enquanto exclui, o botão diz isso, não aceita outro toque e a janela não fecha", async () => {
    await abrir("Fornecedores");
    await acaoDe("Distribuidora Sul", -1);
    const soltar = segurarGravacao();
    await clicar(botao("Excluir"));
    expect(botao("Excluindo...")).toBeDisabled();
    expect(botao("Cancelar")).toBeDisabled();
    tocarFora();
    expect(janela()).toBeInTheDocument();
    await soltar({ data: null, error: null });
    expect(janela()).toBeNull();
  });

  it.each([
    ["Ficha Técnica", () => preencherFichaNova()],
    ["Fornecedores", async () => { await clicar(botao("Novo Fornecedor")); fireEvent.change(screen.getByPlaceholderText("Nome do fornecedor"), { target: { value: "Norte" } }); }],
    ["Compras", async () => { await clicar(botao("Registrar Compra")); fireEvent.change(document.querySelector("select"), { target: { value: "Distribuidora Sul" } }); }],
  ])("em %s, enquanto salva a janela não fecha, e se falhar volta a dar para cancelar", async (secao, preencher) => {
    await abrir(secao);
    await preencher();
    const soltar = segurarGravacao();
    await clicar(botao("Salvar"));
    expect(botao("Salvando...")).toBeDisabled();
    expect(botao("Cancelar")).toBeDisabled();
    expect(fecharNoCanto()).toBeDisabled();
    tocarFora();
    expect(janela()).toBeInTheDocument();
    await soltar({ data: null, error: { message: "rls" } });
    expect(avisoDaJanela()).toHaveTextContent(/não deu para salvar/i);
    expect(fecharNoCanto()).toBeEnabled();
    tocarFora();
    expect(janela()).toBeNull();
  });

  // Ajuste da revisão: com a rede parada, a janela ficava presa sem dizer nada.
  it("passados 15 segundos sem resposta, a janela diz o que fazer, volta a fechar e nada é gravado", async () => {
    await digitarFornecedor();
    const guardado = mockSupabase.current.auth.getSession.getMockImplementation();
    mockSupabase.current.auth.getSession.mockImplementationOnce(() => new Promise(() => {}));
    vi.useFakeTimers();
    try {
      await clicar(botao("Salvar"));
      expect(botao("Salvando...")).toBeDisabled();
      await act(() => vi.advanceTimersByTimeAsync(15_000));
    } finally {
      vi.useRealTimers();
    }
    expect(avisoDaJanela()).toHaveTextContent("Nada foi salvo: o sistema demorou demais para responder. Confira a internet e tente de novo, o que você digitou continua aqui.");
    expect(botao("Cancelar")).toBeEnabled();
    expect(nomes("fornecedores")).toEqual(["Distribuidora Sul"]);
    mockSupabase.current.auth.getSession.mockImplementation(guardado);
    await clicar(botao("Salvar"));
    expect(nomes("fornecedores")).toEqual(["Distribuidora Sul", "Atacadão Norte"]);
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

  it("a ficha excluída lá não volta calada ao salvar aqui, e dá para cadastrar de novo sem redigitar", async () => {
    await abrir("Ficha Técnica");
    await acaoDe("Lasanha", 0);
    fireEvent.change(screen.getByPlaceholderText("Descreva o preparo..."), { target: { value: "Assar por 1 hora." } });
    banco.fichas_tecnicas.pop();
    await clicar(botao("Salvar"));
    expect(avisoDaJanela()).toHaveTextContent(/nada foi salvo: este cadastro foi excluído em outro aparelho.*toque em Cadastrar como novo/i);
    // A lista de trás se atualizou, e a janela continua sendo a de editar.
    expect(screen.getByText("Editar Ficha Técnica")).toBeInTheDocument();
    expect(nomes("fichas_tecnicas")).toEqual(["Pizza Margherita"]);
    // Salvar só recusaria de novo: quem cadastra é o botão que diz o que faz.
    expect(botao("Salvar")).toBeDisabled();

    await clicar(botao("Cadastrar como novo"));
    expect(banco.fichas_tecnicas).toMatchObject([{ nome: "Pizza Margherita" }, { nome: "Lasanha", preparo: "Assar por 1 hora." }]);
    expect(janela()).toBeNull();
  });

  it.each([
    ["fornecedores", "Fornecedores", "Distribuidora Sul", { ...FORNECEDOR, id: "outro", nome: "Outro" }],
    ["compras", "Compras", "Feira", { id: "outra", fornecedor: "Outra", data: "2026-12-01", itens: [], total: 0, status: "pendente", observacoes: "" }],
  ])("em %s também, e a resposta perdida ao cadastrar como novo não duplica", async (chave, secao, nome, outro) => {
    banco.compras = [{ id: "c1", fornecedor: "Feira", data: "2026-12-10", itens: [], total: 0, status: "pendente", observacoes: "" }];
    banco[chave].push(outro);
    await abrir(secao);
    await acaoDe(nome, 0);
    banco[chave] = [outro];
    await clicar(botao("Salvar"));
    recusarGravacao = ({ key, value }) => { banco[key] = copia(value); return { data: null, error: { message: "tempo esgotado" } }; };
    await clicar(botao("Cadastrar como novo"));
    expect(avisoDaJanela()).toHaveTextContent(/não deu para salvar/i);
    expect(screen.queryByRole("button", { name: "Cadastrar como novo" })).not.toBeInTheDocument();
    recusarGravacao = null;
    await clicar(botao("Salvar"));
    expect(janela()).toBeNull();
    expect(banco[chave]).toHaveLength(2);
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
