// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";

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

// Rodada 233: aqui só interessa o que a aba da nota devolve para a Área Admin.
// O quadro inteiro tem o teste dele (PrecosDaNota.test.jsx).
const { fichasDaNota, fornecedorDaNota, respostasDaNota } = vi.hoisted(() => ({ fichasDaNota: { current: [] }, fornecedorDaNota: { current: null }, respostasDaNota: [] }));
vi.mock("@/features/estoque/desktop/NotasFiscaisTab", () => ({
  default: ({ onFichasAtualizadas, onAbrirFichas, onAddFornecedor }) => (
    <>
      <button onClick={() => { onFichasAtualizadas(fichasDaNota.current); onAbrirFichas(); }}>nota atualizou o custo</button>
      <button onClick={async () => { respostasDaNota.push(await onAddFornecedor(fornecedorDaNota.current)); }}>nota cadastrou o fornecedor</button>
    </>
  ),
}));

import { setAppMock, renderWithProviders } from "@/test/mockApp";
import AdminView from "./AdminView";

// Rodada 280: as seções da Gestão que gravam nos cadastros pedem a permissão
// Configurações, que o administrador tem. O dublê da sessão vem sem permissão.
const DONO = { id: 1, name: "Operador Teste", username: "teste", role: "admin", permissions: { configuracoes: true } };

const FORNECEDOR = { id: "f1", nome: "Distribuidora Sul", categoria: "Bebidas", contato: "", telefone: "", email: "", cnpj: "", observacoes: "" };

function config({ erroLeitura = null, erroGravacao = null, fornecedores = [FORNECEDOR] } = {}) {
  mockSupabase.current.setTableHandler("config", ({ method }) => {
    if (method === "select") {
      return erroLeitura
        ? { data: null, error: erroLeitura }
        : { data: [{ key: "fornecedores", value: fornecedores }], error: null };
    }
    if (method === "upsert") return { data: null, error: erroGravacao };
    return undefined;
  });
}

async function abrirFornecedores(user) {
  await user.click(await screen.findByText("Fornecedores"));
  return screen.findByRole("button", { name: /novo fornecedor/i });
}

/** A sessão do estabelecimento aberto no mockApp: sem ela, nada é lido nem gravado (rodada 236). */
const TOKEN = `x.${btoa(JSON.stringify({ app_metadata: { tenant_id: "t1" } }))}.x`;

beforeEach(() => {
  mockSupabase.current.reset();
  mockSupabase.current.setRpcResult("gestao_ativa_no_cadastro", { data: true, error: null });
  mockSupabase.current.auth.getSession.mockResolvedValue({ data: { session: { access_token: TOKEN } }, error: null });
  setAppMock({ currentUser: DONO });
  config();
});

describe("AdminView, carga", () => {
  it("falha de leitura avisa em vez de mostrar tudo zerado em silêncio", async () => {
    config({ erroLeitura: { message: "permission denied" } });
    renderWithProviders(<AdminView />);

    expect(await screen.findByRole("alert")).toHaveTextContent(/não deu para carregar os dados do administrativo/i);
  });

  // Rodada 1.4 da revisão (T-04): com a leitura falhando, a lista ficava
  // vazia e salvar gravava a lista vazia por cima do banco.
  it("com a leitura falhando, salvar fica bloqueado e nada é gravado", async () => {
    const user = userEvent.setup();
    const gravacoes = [];
    mockSupabase.current.setTableHandler("config", ({ method }) => {
      if (method === "select") return { data: null, error: { message: "permission denied" } };
      if (method === "upsert") { gravacoes.push(1); return { data: null, error: null }; }
      return undefined;
    });
    renderWithProviders(<AdminView />);
    await abrirFornecedores(user);

    await user.click(screen.getByRole("button", { name: /novo fornecedor/i }));
    await user.type(screen.getByPlaceholderText("Nome do fornecedor"), "Atacadão Norte");
    await user.click(screen.getByRole("button", { name: /^salvar$/i }));

    expect(gravacoes).toHaveLength(0);
    // Item 6 da varredura de 2026-12-16: a mensagem aparece dentro da janela,
    // não só no topo da página, que fica atrás do fundo escuro.
    const janela = screen.getByPlaceholderText("Nome do fornecedor").closest(".admin__modal");
    expect(within(janela).getByRole("alert")).toHaveTextContent(/nada foi salvo.*não deu para ler a lista que já está gravada.*tente de novo/i);
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
  });

  it("carga boa não mostra aviso", async () => {
    renderWithProviders(<AdminView />);

    await screen.findByText("Fornecedores");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("AdminView, salvar fornecedor", () => {
  it("gravação recusada avisa, mantém o formulário aberto e não altera a lista", async () => {
    const user = userEvent.setup();
    config({ erroGravacao: { message: "rls" } });
    renderWithProviders(<AdminView />);
    await abrirFornecedores(user);

    await user.click(screen.getByRole("button", { name: /novo fornecedor/i }));
    await user.type(screen.getByPlaceholderText("Nome do fornecedor"), "Atacadão Norte");
    await user.click(screen.getByRole("button", { name: /^salvar$/i }));

    // Item 6 da varredura de 2026-12-16: dentro da janela, não atrás dela.
    const janela = screen.getByPlaceholderText("Nome do fornecedor").closest(".admin__modal");
    expect(await within(janela).findByRole("alert")).toHaveTextContent(/não deu para salvar. a alteração não foi gravada/i);
    // O que o usuário digitou continua na tela — fechar o modal aqui jogaria
    // o cadastro fora sem ter gravado nada.
    expect(screen.getByPlaceholderText("Nome do fornecedor")).toHaveValue("Atacadão Norte");
    expect(screen.queryByRole("cell", { name: "Atacadão Norte" })).not.toBeInTheDocument();
  });

  it("gravação boa fecha o formulário e mostra o fornecedor na lista", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminView />);
    await abrirFornecedores(user);

    await user.click(screen.getByRole("button", { name: /novo fornecedor/i }));
    await user.type(screen.getByPlaceholderText("Nome do fornecedor"), "Atacadão Norte");
    await user.click(screen.getByRole("button", { name: /^salvar$/i }));

    await waitFor(() => expect(screen.queryByPlaceholderText("Nome do fornecedor")).not.toBeInTheDocument());
    expect(screen.getByText("Atacadão Norte")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("AdminView, excluir fornecedor", () => {
  async function abrirConfirmacao(user) {
    await abrirFornecedores(user);
    const linha = screen.getByRole("cell", { name: "Distribuidora Sul" }).closest("tr");
    // A última ação da linha é a lixeira (a primeira é "Editar").
    await user.click(within(linha).getAllByRole("button").at(-1));
    return screen.findByText(/será removido permanentemente/i);
  }

  it("exclusão recusada avisa e o fornecedor continua na lista", async () => {
    const user = userEvent.setup();
    config({ erroGravacao: { message: "rls" } });
    renderWithProviders(<AdminView />);
    await abrirConfirmacao(user);

    await user.click(screen.getByRole("button", { name: /excluir/i }));

    // Item 6 da varredura de 2026-12-16: dentro da confirmação, não atrás dela.
    const confirmacao = screen.getByText(/será removido permanentemente/i).closest(".admin__delete-modal");
    expect(await within(confirmacao).findByRole("alert")).toHaveTextContent(/não deu para excluir/i);
    expect(screen.getByRole("cell", { name: "Distribuidora Sul" })).toBeInTheDocument();
    // A confirmação continua aberta: fechá-la aqui daria a entender que a
    // exclusão foi feita, quando o banco recusou.
    expect(screen.getByText(/será removido permanentemente/i)).toBeInTheDocument();
  });

  it("exclusão aceita tira o fornecedor da lista", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminView />);
    await abrirConfirmacao(user);

    await user.click(screen.getByRole("button", { name: /excluir/i }));

    await waitFor(() => expect(screen.queryByRole("cell", { name: "Distribuidora Sul" })).not.toBeInTheDocument());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("AdminView, registrar compra", () => {
  it("compra aberta às 21h30 nasce com a data de hoje, não a de amanhã", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminView />);

    await user.click(await screen.findByText("Compras"));
    const abrir = await screen.findByRole("button", { name: /registrar compra/i });

    // O relógio falso cobre só o clique (síncrono): com timers falsos ligados
    // durante as esperas do userEvent, os awaits nunca resolveriam.
    // 2026-07-16T00:30:00Z = 15/07 às 21h30 em São Paulo.
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-07-16T00:30:00.000Z"));
      fireEvent.click(abrir);
    } finally {
      vi.useRealTimers();
    }

    // O campo "Data" não tem <label for>, então localizamos pelo tipo — o
    // modal de compra é o único lugar da tela com input de data.
    expect(document.querySelector('input[type="date"]')).toHaveValue("2026-07-15");
  });
});

describe("AdminView, custo atualizado pela nota do fornecedor", () => {
  it("a Ficha Técnica abre com o custo novo, e não com o que estava carregado", async () => {
    const user = userEvent.setup();
    const ficha = (custoUnit) => ({ id: "f1", produtoId: null, nome: "Pizza", rendimento: "1", ingredientes: [{ produtoId: 1, nome: "Queijo", qtd: "1", unidade: "kg", custoUnit }] });
    mockSupabase.current.setTableHandler("config", ({ method }) => (method === "select"
      ? { data: [{ key: "fichas_tecnicas", value: [ficha("40")] }], error: null } : undefined));
    fichasDaNota.current = [ficha("42")];
    renderWithProviders(<AdminView />);

    await user.click(await screen.findByText("Notas de Entrada"));
    await user.click(screen.getByRole("button", { name: "nota atualizou o custo" }));
    expect(await screen.findByText("Custo/porção")).toBeInTheDocument();
    expect(screen.getAllByText("R$ 42,00").length).toBeGreaterThan(0);
    expect(screen.queryByText("R$ 40,00")).not.toBeInTheDocument();
  });
});

// Rodada 236: o cadastro de dentro da nota passa pelo mesmo caminho das abas.
describe("AdminView, fornecedor cadastrado de dentro da nota", () => {
  let gravados;
  let respostaPerdida;
  let leituraFalha;
  const nomes = () => gravados.map((f) => f.nome);

  beforeEach(() => {
    gravados = [FORNECEDOR];
    respostaPerdida = false;
    leituraFalha = false;
    respostasDaNota.length = 0;
    mockSupabase.current.setTableHandler("config", ({ method, args }) => {
      if (method === "select") return leituraFalha ? { data: null, error: { message: "sem rede" } } : { data: [{ key: "fornecedores", value: gravados }], error: null };
      gravados = args[0].value;
      return { data: null, error: respostaPerdida ? { message: "tempo esgotado" } : null };
    });
  });

  async function abrirNotas() {
    renderWithProviders(<AdminView />);
    fireEvent.click(await screen.findByText("Notas de Entrada"));
  }
  const cadastrarPelaNota = (nome, cnpj = "") => act(async () => {
    fornecedorDaNota.current = { nome, cnpj };
    fireEvent.click(screen.getByRole("button", { name: "nota cadastrou o fornecedor" }));
  });

  it("entra sobre a lista do banco, e tentar de novo depois de a resposta se perder não o cadastra duas vezes", async () => {
    await abrirNotas();
    gravados = [FORNECEDOR, { ...FORNECEDOR, id: "f2", nome: "De outro aparelho" }];
    respostaPerdida = true;
    await cadastrarPelaNota("Atacadão Norte");
    respostaPerdida = false;
    await cadastrarPelaNota("Atacadão Norte");
    expect(nomes()).toEqual(["Distribuidora Sul", "De outro aparelho", "Atacadão Norte"]);
    await cadastrarPelaNota("Feira do Bairro");
    expect(new Set(gravados.map((f) => f.id)).size).toBe(4);
  });

  // Ajuste 1 da revisão: o próximo fornecedor entrava no lugar do anterior.
  it("com a resposta do primeiro perdida, o seguinte não entra no lugar dele", async () => {
    await abrirNotas();
    respostaPerdida = true;
    await cadastrarPelaNota("Fornecedor A", "11222333000181");
    respostaPerdida = false;
    await cadastrarPelaNota("Fornecedor B", "11222333000262");
    expect(nomes()).toEqual(["Distribuidora Sul", "Fornecedor A", "Fornecedor B"]);
  });

  it("se o primeiro ainda foi editado em outro aparelho, os seguintes entram do mesmo jeito", async () => {
    await abrirNotas();
    respostaPerdida = true;
    await cadastrarPelaNota("Fornecedor A", "11222333000181");
    respostaPerdida = false;
    gravados = gravados.map((f) => (f.nome === "Fornecedor A" ? { ...f, telefone: "11 3333" } : f));
    await cadastrarPelaNota("Fornecedor B", "11222333000262");
    await cadastrarPelaNota("Fornecedor C");
    // E tentar de novo o próprio A não o repete nem desfaz a edição.
    await cadastrarPelaNota("Fornecedor A", "11222333000181");
    expect(nomes()).toEqual(["Distribuidora Sul", "Fornecedor A", "Fornecedor B", "Fornecedor C"]);
    expect(gravados[1].telefone).toBe("11 3333");
  });

  it.each([
    ["o mesmo CNPJ", { cnpj: "11.222.333/0001-81" }, ["DISTRIBUIDORA SUL", "11222333000181"]],
    ["o mesmo nome, sem CNPJ no cadastro", { cnpj: "" }, ["distribuidora sul", "11222333000181"]],
  ])("quem já está no banco com %s, e a tela não sabia, não entra pela segunda vez", async (_, gravado, daNota) => {
    gravados = [{ ...FORNECEDOR, ...gravado }];
    leituraFalha = true;
    await abrirNotas();
    leituraFalha = false;
    await cadastrarPelaNota(...daNota);
    expect(nomes()).toEqual(["Distribuidora Sul"]);
    // A releitura pôs a tela em dia.
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    fireEvent.click(screen.getByText("Fornecedores"));
    expect(screen.getByRole("cell", { name: "Distribuidora Sul" })).toBeInTheDocument();
  });

  // Ajuste da revisão: o campo é livre, e quem não tem CNPJ escreve isso nele.
  it.each(["isento", "não tem", "00.000.000/0000-00"])("dois fornecedores com %s no CNPJ são dois, e não o mesmo", async (cnpj) => {
    gravados = [{ ...FORNECEDOR, cnpj }];
    await abrirNotas();
    await cadastrarPelaNota("Feira do Bairro", cnpj);
    expect(nomes()).toEqual(["Distribuidora Sul", "Feira do Bairro"]);
    expect(respostasDaNota).toEqual([{ error: null, id: gravados[1].id }]);
  });

  it("quem já está no banco sem CNPJ ganha o da nota, e o resto do cadastro fica", async () => {
    gravados = [{ ...FORNECEDOR, telefone: "11 3333" }, { ...FORNECEDOR, id: "f2", nome: "Norte" }];
    await abrirNotas();
    await cadastrarPelaNota("distribuidora sul", "11.222.333/0001-81");
    expect(gravados).toEqual([{ ...FORNECEDOR, telefone: "11 3333", cnpj: "11.222.333/0001-81" }, { ...FORNECEDOR, id: "f2", nome: "Norte" }]);
    expect(respostasDaNota).toEqual([{ error: null, id: "f1" }]);
  });

  it("se o CNPJ que faltava não entra, a nota fica sabendo, e tentar de novo completa", async () => {
    let recusar = true;
    mockSupabase.current.setTableHandler("config", ({ method, args }) => {
      if (method === "select") return { data: [{ key: "fornecedores", value: gravados }], error: null };
      if (recusar) return { data: null, error: { message: "rls" } };
      gravados = args[0].value;
      return { data: null, error: null };
    });
    await abrirNotas();
    await cadastrarPelaNota("Distribuidora Sul", "11222333000181");
    expect(respostasDaNota[0]).toMatchObject({ error: { message: "rls" }, mensagem: expect.stringMatching(/não deu para salvar/i) });
    recusar = false;
    await cadastrarPelaNota("Distribuidora Sul", "11222333000181");
    expect(gravados).toEqual([{ ...FORNECEDOR, cnpj: "11222333000181" }]);
    expect(respostasDaNota[1]).toEqual({ error: null, id: "f1" });
  });

  it("dois cadastros pedidos ao mesmo tempo ficam os dois", async () => {
    await abrirNotas();
    const cadastrar = screen.getByRole("button", { name: "nota cadastrou o fornecedor" });
    await act(async () => {
      fornecedorDaNota.current = { nome: "Fornecedor A", cnpj: "" };
      fireEvent.click(cadastrar);
      fornecedorDaNota.current = { nome: "Fornecedor B", cnpj: "" };
      fireEvent.click(cadastrar);
    });
    expect(nomes()).toEqual(["Distribuidora Sul", "Fornecedor A", "Fornecedor B"]);
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(screen.getByText("3 registros")).toBeInTheDocument();
  });
});

// Rodada 226: os manuais do sistema, em estilo blog. Desde a rodada 341, num endereço próprio.
describe("AdminView, Manuais", () => {
  it("a grade tem o cartão Manuais, com a descrição e sem contagem de registros", async () => {
    renderWithProviders(<AdminView />);

    const cartao = (await screen.findByText("Manuais")).closest("button");
    expect(cartao).toHaveTextContent("Passo a passo de cada tela do sistema");
    expect(cartao).toHaveTextContent("Abrir");
    expect(cartao).not.toHaveTextContent(/registros?/);
  });

  // Rodada 341: os manuais têm endereço próprio, para toda a equipe, e o cartão leva a ele.
  // Uma página só: a Gestão não desenha mais uma segunda cópia dela.
  it("leva à página dos manuais, a mesma do menu", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <Routes>
        <Route path="/app/admin" element={<AdminView />} />
        <Route path="/app/manuais" element={<p>Página dos Manuais</p>} />
      </Routes>,
      { route: "/app/admin" },
    );

    await user.click(await screen.findByText("Manuais"));
    expect(await screen.findByText("Página dos Manuais")).toBeInTheDocument();
  });

  it("aparece para quem abre a Gestão, sem pedir outra permissão", async () => {
    setAppMock({ currentUser: { id: 1, name: "Gerente", username: "gerente", role: "gerente", permissions: { configuracoes: true } } });
    renderWithProviders(<AdminView />);

    expect(await screen.findByText("Manuais")).toBeInTheDocument();
  });

  /** A Gestão aberta pelo "Ir para" de um manual, que diz a seção no estado do endereço. */
  function abrirPeloManual(secao, permissions) {
    setAppMock({ currentUser: { id: 1, name: "Dona", username: "dona", role: "admin", permissions } });
    return render(
      <MemoryRouter initialEntries={[{ pathname: "/app/admin", state: { secao } }]}>
        <AdminView />
      </MemoryRouter>,
    );
  }

  it("aberta pelo botão do fim de um manual, já mostra a seção que ele ensina", async () => {
    const user = userEvent.setup();
    abrirPeloManual("fichas", { configuracoes: true });
    expect(await screen.findByText("Receitas, ingredientes e custo por porção")).toBeInTheDocument();
    expect(screen.queryByText("Selecione uma área para gerenciar")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Voltar" }));
    expect(screen.getByText("Selecione uma área para gerenciar")).toBeInTheDocument();
  });

  it.each([
    ["que a pessoa não vê", "fichas", { relatorio: true }],
    ["que não existe", "nao-existe", { configuracoes: true }],
    ["que tem tela própria", "config_fiscal", { configuracoes: true }],
  ])("com uma seção %s, abre na grade", async (_qual, secao, permissions) => {
    abrirPeloManual(secao, permissions);
    expect(await screen.findByText("Selecione uma área para gerenciar")).toBeInTheDocument();
    expect(await screen.findByText("Manuais")).toBeInTheDocument();
  });

  // Ajuste da revisão: a seção é conferida a cada desenho. A permissão que cai com a Gestão
  // aberta fecha a seção na hora, no cabeçalho e no conteúdo.
  it("a permissão que cai com a seção aberta devolve a grade", async () => {
    const tela = (permissions) => {
      setAppMock({ currentUser: { id: 1, name: "Dona", username: "dona", role: "gerente", permissions } });
      return <MemoryRouter initialEntries={["/app/admin"]}><AdminView /></MemoryRouter>;
    };
    const { rerender } = render(tela({ configuracoes: true, relatorio: true }));
    await abrirFornecedores(userEvent.setup());
    rerender(tela({ configuracoes: false, relatorio: true }));
    expect(screen.queryByRole("button", { name: /novo fornecedor/i })).not.toBeInTheDocument();
    expect(screen.getByText("Selecione uma área para gerenciar")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Voltar" })).not.toBeInTheDocument();
    expect(screen.getByText("Notas Emitidas")).toBeInTheDocument();
  });
});
