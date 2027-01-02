// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});

import SubprodutosView from "./SubprodutosView";
import {
  SENHA_NECESSARIA_NO_ESTOQUE, SENHA_RECUSADA_NO_ESTOQUE, LIBERACAO_VENCIDA,
} from "@/features/estoque/regras/liberacaoEstoque";

const SZ = { pad: 16, padSm: 10 };

const BATATA = {
  id: 1,
  nome: "Batata média",
  categoria: "Acompanhamentos",
  preco: 8,
  unidade_medida: "Porção",
  controla_estoque: false,
  ativo: true,
  estoque_subprodutos: null,
};

function respostas({ subprodutos, erroSubprodutos, usos, erroUsos }) {
  mockSupabase.current.setTableHandler("subprodutos", ({ method }) =>
    method === "select"
      ? { data: erroSubprodutos ? null : subprodutos, error: erroSubprodutos ?? null }
      : undefined,
  );
  mockSupabase.current.setTableHandler("combo_subprodutos", ({ method }) =>
    method === "select"
      ? { data: erroUsos ? null : usos, error: erroUsos ?? null }
      : undefined,
  );
}

beforeEach(() => {
  mockSupabase.current.reset();
  respostas({ subprodutos: [BATATA], usos: [] });
});

describe("SubprodutosView, carga", () => {
  it("falha ao ler subprodutos avisa e não diz que a lista está vazia", async () => {
    respostas({ subprodutos: null, erroSubprodutos: { message: "permission denied" }, usos: [] });
    render(<SubprodutosView sz={SZ} />);

    expect(await screen.findByRole("alert")).toHaveTextContent(/não deu para carregar os subprodutos/i);
    expect(screen.queryByText(/nenhum subproduto cadastrado/i)).not.toBeInTheDocument();
  });

  it("falha ao ler o uso em combos avisa", async () => {
    respostas({ subprodutos: [BATATA], usos: null, erroUsos: { message: "permission denied" } });
    render(<SubprodutosView sz={SZ} />);

    expect(await screen.findByRole("alert")).toHaveTextContent(/não deu para verificar quais subprodutos estão em combos/i);
  });

  it("carga boa não mostra aviso nenhum", async () => {
    render(<SubprodutosView sz={SZ} />);

    expect(await screen.findByText("Batata média")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("SubprodutosView, ativar/desativar", () => {
  it("falha na gravação volta o status e avisa", async () => {
    const user = userEvent.setup();
    render(<SubprodutosView sz={SZ} />);
    await screen.findByText("Batata média");

    mockSupabase.current.setTableHandler("subprodutos", ({ method }) =>
      method === "update" ? { data: null, error: { message: "rls" } } : undefined,
    );
    mockSupabase.current.setTableResult("subprodutos", { data: [BATATA], error: null });

    await user.click(screen.getByRole("button", { name: "Ativo" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/não deu para desativar "batata média"/i);
    expect(screen.getByRole("button", { name: "Ativo" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Inativo" })).not.toBeInTheDocument();
  });

  // Rodada 290: a regra do banco recusa o UPDATE sem dar erro, só não pega linha
  // nenhuma. É o caso de quem perdeu o cargo com a tela aberta.
  it("banco que não muda linha nenhuma volta o status e diz o que fazer", async () => {
    const user = userEvent.setup();
    render(<SubprodutosView sz={SZ} />);
    await screen.findByText("Batata média");
    mockSupabase.current.setTableHandler("subprodutos", ({ method }) => (method === "update" ? { data: [], error: null } : undefined));

    await user.click(screen.getByRole("button", { name: "Ativo" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo.");
    expect(screen.getByRole("button", { name: "Ativo" })).toBeInTheDocument();
  });

  it("gravação boa deixa Inativo e não avisa", async () => {
    const user = userEvent.setup();
    render(<SubprodutosView sz={SZ} />);
    await screen.findByText("Batata média");
    mockSupabase.current.setTableHandler("subprodutos", ({ method }) => (method === "update" ? { data: [{ id: 1 }], error: null } : undefined));

    await user.click(screen.getByRole("button", { name: "Ativo" }));

    expect(await screen.findByRole("button", { name: "Inativo" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("SubprodutosView, exclusão", () => {
  it("sem saber o uso em combos, a exclusão fica bloqueada", async () => {
    const user = userEvent.setup();
    respostas({ subprodutos: [BATATA], usos: null, erroUsos: { message: "permission denied" } });
    render(<SubprodutosView sz={SZ} />);
    await screen.findByText("Batata média");

    await user.click(screen.getByTitle("Excluir subproduto"));

    expect(await screen.findByText("Não dá para excluir agora")).toBeInTheDocument();
    expect(screen.getByText(/não conseguimos verificar se este subproduto está em algum combo/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /sim, excluir/i })).not.toBeInTheDocument();
  });

  it("com o uso conhecido e zerado, a exclusão é liberada", async () => {
    const user = userEvent.setup();
    render(<SubprodutosView sz={SZ} />);
    await screen.findByText("Batata média");

    await user.click(screen.getByTitle("Excluir subproduto"));

    expect(await screen.findByText("Excluir subproduto?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /sim, excluir/i })).toBeInTheDocument();
  });

  it("subproduto em combo continua bloqueado pelo motivo certo", async () => {
    const user = userEvent.setup();
    respostas({ subprodutos: [BATATA], usos: [{ subproduto_id: 1 }, { subproduto_id: 1 }] });
    render(<SubprodutosView sz={SZ} />);
    await screen.findByText("Batata média");

    await user.click(screen.getByTitle("Excluir subproduto"));

    expect(await screen.findByText("Não dá para excluir")).toBeInTheDocument();
    expect(screen.getByText(/2 combos/i)).toBeInTheDocument();
  });

  it("delete recusado pelo banco mantém o subproduto na lista", async () => {
    const user = userEvent.setup();
    render(<SubprodutosView sz={SZ} />);
    await screen.findByText("Batata média");

    await user.click(screen.getByTitle("Excluir subproduto"));
    await screen.findByText("Excluir subproduto?");

    mockSupabase.current.setTableHandler("subprodutos", ({ method }) =>
      method === "delete" ? { data: null, error: { message: "FK em uso" } } : undefined,
    );
    mockSupabase.current.setTableResult("subprodutos", { data: [BATATA], error: null });

    await user.click(screen.getByRole("button", { name: /sim, excluir/i }));

    await waitFor(() => expect(screen.getByText(/FK em uso/)).toBeInTheDocument());
    // A linha da tabela continua lá (o nome também aparece no diálogo, por isso
    // a busca é pela célula).
    expect(screen.getByRole("cell", { name: "Batata média" })).toBeInTheDocument();
  });

  it("banco que não apaga linha nenhuma mantém o subproduto na lista e diz o que fazer (rodada 290)", async () => {
    const user = userEvent.setup();
    render(<SubprodutosView sz={SZ} />);
    await screen.findByText("Batata média");
    await user.click(screen.getByTitle("Excluir subproduto"));
    mockSupabase.current.setTableHandler("subprodutos", ({ method }) => (method === "delete" ? { data: [], error: null } : undefined));

    await user.click(await screen.findByRole("button", { name: /sim, excluir/i }));

    expect(await screen.findByText(/nada foi gravado. seu acesso pode ter mudado/i)).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Batata média" })).toBeInTheDocument();
  });

  it("exclusão que pegou tira o subproduto da lista", async () => {
    const user = userEvent.setup();
    render(<SubprodutosView sz={SZ} />);
    await screen.findByText("Batata média");
    await user.click(screen.getByTitle("Excluir subproduto"));
    mockSupabase.current.setTableHandler("subprodutos", ({ method }) => (method === "delete" ? { data: [{ id: 1 }], error: null } : undefined));

    await user.click(await screen.findByRole("button", { name: /sim, excluir/i }));

    await waitFor(() => expect(screen.queryByText("Batata média")).not.toBeInTheDocument());
  });
});

// Tarefa 1.6 do plano de refatoração: subproduto e saldo gravam pela RPC
// atômica `salvar_subproduto`. Antes eram duas chamadas, e uma falha na
// segunda deixava o subproduto criado: o "tentar de novo" duplicava. O "tudo
// ou nada" é do banco (supabase/tests/salvar_subproduto_cenarios.sql, 3b).
describe("SubprodutosView, salvar", () => {
  function escritasDiretas() {
    return mockSupabase.current.calls.filter(
      (c) => ["insert", "update", "delete", "upsert"].includes(c.method)
        && ["subprodutos", "estoque_subprodutos"].includes(c.table),
    );
  }

  async function criarFritas(user) {
    render(<SubprodutosView sz={SZ} />);
    await screen.findByText("Batata média");
    await user.click(screen.getByRole("button", { name: /novo subproduto/i }));
    await user.type(screen.getByPlaceholderText(/ex: fritas p/i), "Fritas P");
    // Campo `type="number"`: o jsdom descarta a vírgula que o navegador aceita.
    await user.type(screen.getByPlaceholderText("0,00"), "7.5");
    await user.click(screen.getByRole("button", { name: /criar subproduto/i }));
  }

  // Rodada 330 (TD096): o preço agora é o campo de dinheiro, com vírgula.
  it("\"7,50\" no preço grava R$ 7,50", async () => {
    mockSupabase.current.setRpcResult("salvar_subproduto", { data: "sp-1", error: null });
    const user = userEvent.setup();
    render(<SubprodutosView sz={SZ} />);
    await screen.findByText("Batata média");
    await user.click(screen.getByRole("button", { name: /novo subproduto/i }));
    await user.type(screen.getByPlaceholderText(/ex: fritas p/i), "Fritas P");
    await user.type(screen.getByPlaceholderText("0,00"), "7,50");
    await user.click(screen.getByRole("button", { name: /criar subproduto/i }));
    await waitFor(() => expect(mockSupabase.current.calls.filter((c) => c.rpc === "salvar_subproduto")).toHaveLength(1));
    expect(mockSupabase.current.calls.find((c) => c.rpc === "salvar_subproduto").args[0]).toMatchObject({ p_preco: 7.5 });
  });

  it("preço que não é valor não grava e diz por quê junto do campo", async () => {
    const user = userEvent.setup();
    render(<SubprodutosView sz={SZ} />);
    await screen.findByText("Batata média");
    await user.click(screen.getByRole("button", { name: /novo subproduto/i }));
    await user.type(screen.getByPlaceholderText(/ex: fritas p/i), "Fritas P");
    await user.type(screen.getByPlaceholderText("0,00"), "7,5o");
    expect(screen.getByRole("alert")).toHaveTextContent("Digite só números, com vírgula nos centavos. Exemplo: 8,50");
    await user.click(screen.getByRole("button", { name: /criar subproduto/i }));
    expect(mockSupabase.current.calls.filter((c) => c.rpc === "salvar_subproduto")).toHaveLength(0);
  });

  it("criar faz uma chamada só, à RPC, e fecha o modal", async () => {
    mockSupabase.current.setRpcResult("salvar_subproduto", { data: "sp-1", error: null });
    const user = userEvent.setup();
    await criarFritas(user);

    await waitFor(() => expect(screen.queryByText("Novo Subproduto", { selector: "div" })).not.toBeInTheDocument());
    const chamadas = mockSupabase.current.calls.filter((c) => c.rpc === "salvar_subproduto");
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0].args[0]).toMatchObject({ p_id: null, p_nome: "Fritas P", p_preco: 7.5, p_quantidade: null, p_minimo: null });
    expect(escritasDiretas()).toHaveLength(0);
  });

  it("recusa do banco mantém o modal aberto, diz o motivo e não grava nada", async () => {
    mockSupabase.current.setRpcError("salvar_subproduto", {
      code: "42501",
      message: 'new row violates row-level security policy for table "subprodutos"',
    });
    const user = userEvent.setup();
    await criarFritas(user);

    expect(await screen.findByText(/peça a um gerente ou ao administrador/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /criar subproduto/i })).toBeInTheDocument();
    expect(escritasDiretas()).toHaveLength(0);
  });
});

// Rodada 214 (TD048 item 1, migration 20270216): o saldo de subproduto só muda
// com a senha de um gerente ou admin, a mesma liberação da tela de Estoque. A
// janela do subproduto pede a senha só quando a quantidade em estoque muda, e
// manda a quantidade vazia quando ela não mudou (salvar o nome não pede senha
// nem volta o saldo que uma venda já baixou).
describe("SubprodutosView, a quantidade em estoque pede a senha", () => {
  const CHEDDAR = {
    id: "sp-cheddar",
    nome: "Cheddar",
    categoria: "Adicionais",
    preco: 3,
    unidade_medida: "Unidade",
    controla_estoque: true,
    ativo: true,
    estoque_subprodutos: { quantidade: 6, minimo: 2 },
  };
  const LIBERADO = { data: { liberado: true, autorizado_por: "Gil Gerente", ate: "2026-12-19T12:15:00Z" }, error: null };
  const chamadas = (nome) => mockSupabase.current.calls.filter((c) => c.rpc === nome);

  beforeEach(() => {
    respostas({ subprodutos: [CHEDDAR], usos: [] });
    mockSupabase.current.setRpcResult("salvar_subproduto", { data: "sp-cheddar", error: null });
  });

  async function abrirCheddar(user) {
    const tela = render(<SubprodutosView sz={SZ} />);
    await screen.findByText("Cheddar");
    await user.click(screen.getByRole("button", { name: /editar/i }));
    return tela;
  }
  const campoQuantidade = () => screen.getByLabelText(/qtd\. em estoque/i);
  const campoSenha = () => screen.queryByLabelText(/senha de um gerente ou admin/i);

  it("editar sem mexer na quantidade salva sem pedir senha e manda a quantidade vazia", async () => {
    const user = userEvent.setup();
    await abrirCheddar(user);
    await user.type(screen.getByDisplayValue("Cheddar"), " cremoso");

    expect(campoSenha()).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /salvar alterações/i }));

    await waitFor(() => expect(chamadas("salvar_subproduto")).toHaveLength(1));
    expect(chamadas("salvar_subproduto")[0].args[0]).toMatchObject({ p_nome: "Cheddar cremoso", p_quantidade: null, p_minimo: 2 });
    expect(chamadas("liberar_estoque")).toHaveLength(0);
  });

  it("mudar a quantidade mostra o campo da senha, com o motivo, antes de salvar", async () => {
    const user = userEvent.setup();
    await abrirCheddar(user);
    await user.clear(campoQuantidade());
    await user.type(campoQuantidade(), "10");

    expect(campoSenha()).toBeInTheDocument();
    expect(screen.getByText(/mudar a quantidade em estoque pede a senha/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Liberar e salvar" })).toBeInTheDocument();
  });

  it("sem a senha, não grava nada e diz o que falta", async () => {
    const user = userEvent.setup();
    await abrirCheddar(user);
    await user.clear(campoQuantidade());
    await user.type(campoQuantidade(), "10");
    await user.click(screen.getByRole("button", { name: "Liberar e salvar" }));

    expect(await screen.findByText(SENHA_NECESSARIA_NO_ESTOQUE)).toBeInTheDocument();
    expect(chamadas("liberar_estoque")).toHaveLength(0);
    expect(chamadas("salvar_subproduto")).toHaveLength(0);
  });

  it("com a senha, libera no banco e grava a quantidade nova", async () => {
    mockSupabase.current.setRpcResult("liberar_estoque", LIBERADO);
    const user = userEvent.setup();
    await abrirCheddar(user);
    await user.clear(campoQuantidade());
    await user.type(campoQuantidade(), "10");
    await user.type(campoSenha(), "senha-do-gil");
    await user.click(screen.getByRole("button", { name: "Liberar e salvar" }));

    await waitFor(() => expect(chamadas("salvar_subproduto")).toHaveLength(1));
    expect(chamadas("liberar_estoque")[0].args[0]).toEqual({ p_senha: "senha-do-gil" });
    expect(chamadas("salvar_subproduto")[0].args[0]).toMatchObject({ p_quantidade: 10, p_minimo: 2 });
    await waitFor(() => expect(screen.queryByText("Editar Subproduto")).not.toBeInTheDocument());
  });

  it("senha errada mostra o recado e não grava", async () => {
    mockSupabase.current.setRpcResult("liberar_estoque", { data: { liberado: false, recusa: "senha_incorreta" }, error: null });
    const user = userEvent.setup();
    await abrirCheddar(user);
    await user.clear(campoQuantidade());
    await user.type(campoQuantidade(), "10");
    await user.type(campoSenha(), "errada");
    await user.click(screen.getByRole("button", { name: "Liberar e salvar" }));

    expect(await screen.findByText(SENHA_RECUSADA_NO_ESTOQUE)).toBeInTheDocument();
    expect(chamadas("salvar_subproduto")).toHaveLength(0);
    expect(screen.getByText("Editar Subproduto")).toBeInTheDocument();
  });

  it("a liberação vencida no banco pede a senha de novo, mantém a janela aberta e apaga a liberação", async () => {
    mockSupabase.current.setRpcResult("liberar_estoque", LIBERADO);
    mockSupabase.current.setRpcError("salvar_subproduto", { code: "GME01", message: LIBERACAO_VENCIDA });
    const user = userEvent.setup();
    await abrirCheddar(user);
    await user.clear(campoQuantidade());
    await user.type(campoQuantidade(), "10");
    await user.type(campoSenha(), "senha-do-gil");
    await user.click(screen.getByRole("button", { name: "Liberar e salvar" }));

    expect(await screen.findByText(LIBERACAO_VENCIDA)).toBeInTheDocument();
    expect(campoSenha()).toBeInTheDocument();
    expect(screen.getByText("Editar Subproduto")).toBeInTheDocument();
    expect(campoQuantidade()).toHaveValue(10);
    await waitFor(() => expect(chamadas("bloquear_estoque")).toHaveLength(1));
  });

  it("liberada, a próxima mudança de quantidade na mesma tela não pede a senha e diz quem liberou", async () => {
    mockSupabase.current.setRpcResult("liberar_estoque", LIBERADO);
    const user = userEvent.setup();
    await abrirCheddar(user);
    await user.clear(campoQuantidade());
    await user.type(campoQuantidade(), "10");
    await user.type(campoSenha(), "senha-do-gil");
    await user.click(screen.getByRole("button", { name: "Liberar e salvar" }));
    await waitFor(() => expect(screen.queryByText("Editar Subproduto")).not.toBeInTheDocument());

    await user.click(await screen.findByRole("button", { name: /editar/i }));
    await user.clear(campoQuantidade());
    await user.type(campoQuantidade(), "12");

    expect(campoSenha()).not.toBeInTheDocument();
    // Na janela (o topo da tela diz o mesmo desde o ajuste da revisão do ajuste).
    const dialogo = screen.getByText("Editar Subproduto").closest(".subprodutos-view__modal");
    expect(within(dialogo).getByText(/estoque liberado por gil gerente/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /salvar alterações/i }));
    await waitFor(() => expect(chamadas("salvar_subproduto")).toHaveLength(2));
    expect(chamadas("salvar_subproduto")[1].args[0]).toMatchObject({ p_quantidade: 12 });
    expect(chamadas("liberar_estoque")).toHaveLength(1);
  });

  it("criar com a quantidade zero não pede senha; com quantidade, pede", async () => {
    const user = userEvent.setup();
    render(<SubprodutosView sz={SZ} />);
    await screen.findByText("Cheddar");
    await user.click(screen.getByRole("button", { name: /novo subproduto/i }));
    await user.type(screen.getByPlaceholderText(/ex: fritas p/i), "Bacon");
    await user.type(screen.getByPlaceholderText("0,00"), "4");
    await user.click(screen.getByRole("button", { name: /controlar estoque/i }));

    expect(campoSenha()).not.toBeInTheDocument();
    await user.type(campoQuantidade(), "5");
    expect(campoSenha()).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Liberar e criar" })).toBeInTheDocument();
  });

  it("enquanto confere a senha, Cancelar e fechar ficam parados", async () => {
    let responder;
    mockSupabase.current.rpc.mockImplementationOnce((nome, params) => {
      mockSupabase.current.calls.push({ rpc: nome, args: [params] });
      return new Promise((r) => { responder = r; });
    });
    const user = userEvent.setup();
    await abrirCheddar(user);
    await user.clear(campoQuantidade());
    await user.type(campoQuantidade(), "10");
    await user.type(campoSenha(), "senha-do-gil");
    await user.click(screen.getByRole("button", { name: "Liberar e salvar" }));

    expect(await screen.findByRole("button", { name: "Cancelar" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Fechar" })).toBeDisabled();
    responder({ data: { liberado: false, recusa: "senha_incorreta" }, error: null });
    await waitFor(() => expect(screen.getByRole("button", { name: "Cancelar" })).not.toBeDisabled());
  });

  it("sair da tela liberada apaga a liberação no banco", async () => {
    mockSupabase.current.setRpcResult("liberar_estoque", LIBERADO);
    const user = userEvent.setup();
    const tela = await abrirCheddar(user);
    await user.clear(campoQuantidade());
    await user.type(campoQuantidade(), "10");
    await user.type(campoSenha(), "senha-do-gil");
    await user.click(screen.getByRole("button", { name: "Liberar e salvar" }));
    await waitFor(() => expect(chamadas("salvar_subproduto")).toHaveLength(1));

    tela.unmount();
    await waitFor(() => expect(chamadas("bloquear_estoque")).toHaveLength(1));
  });
});

// Ajuste da revisão de segurança da rodada 214. A-1: sem internet, a janela
// mostrava o texto cru do navegador. A-2: a tela liberada não dizia que estava
// liberada nem tinha como bloquear (só a janela dizia, e só quando a
// quantidade mudava): a pessoa saía de perto com o estoque aberto sem saber.
describe("SubprodutosView, ajuste da revisão da rodada 214", () => {
  const CHEDDAR = {
    id: "sp-cheddar",
    nome: "Cheddar",
    categoria: "Adicionais",
    preco: 3,
    unidade_medida: "Unidade",
    controla_estoque: true,
    ativo: true,
    estoque_subprodutos: { quantidade: 6, minimo: 2 },
  };
  const LIBERADO = { data: { liberado: true, autorizado_por: "Gil Gerente", ate: "2026-12-19T12:15:00Z" }, error: null };
  const chamadas = (nome) => mockSupabase.current.calls.filter((c) => c.rpc === nome);
  const campoQuantidade = () => screen.getByLabelText(/qtd\. em estoque/i);
  const campoSenha = () => screen.queryByLabelText(/senha de um gerente ou admin/i);

  beforeEach(() => {
    respostas({ subprodutos: [CHEDDAR], usos: [] });
    mockSupabase.current.setRpcResult("salvar_subproduto", { data: "sp-cheddar", error: null });
  });

  async function liberarAjustando(user, quantidade = "10") {
    mockSupabase.current.setRpcResult("liberar_estoque", LIBERADO);
    await user.click(screen.getByRole("button", { name: /editar/i }));
    await user.clear(campoQuantidade());
    await user.type(campoQuantidade(), quantidade);
    await user.type(campoSenha(), "senha-do-gil");
    await user.click(screen.getByRole("button", { name: "Liberar e salvar" }));
    await waitFor(() => expect(screen.queryByText("Editar Subproduto")).not.toBeInTheDocument());
  }

  it("sem internet, a janela diz o que fazer, sem o texto do navegador, e continua aberta", async () => {
    mockSupabase.current.setRpcError("salvar_subproduto", { message: "TypeError: Failed to fetch", details: "", hint: "", code: "" });
    const user = userEvent.setup();
    render(<SubprodutosView sz={SZ} />);
    await screen.findByText("Cheddar");
    await user.click(screen.getByRole("button", { name: /editar/i }));
    await user.type(screen.getByDisplayValue("Cheddar"), " cremoso");
    await user.click(screen.getByRole("button", { name: /salvar alterações/i }));

    expect(await screen.findByText(/sem internet\. confira a rede e tente de novo/i)).toBeInTheDocument();
    expect(screen.queryByText(/TypeError|Failed to fetch/)).not.toBeInTheDocument();
    expect(screen.getByText("Editar Subproduto")).toBeInTheDocument();
  });

  it("bloqueada, a tela não mostra aviso de liberação nem Bloquear", async () => {
    render(<SubprodutosView sz={SZ} />);
    await screen.findByText("Cheddar");

    expect(screen.queryByText(/liberado por/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /bloquear/i })).not.toBeInTheDocument();
  });

  it("liberada, o topo da tela diz quem liberou e tem o Bloquear, como a tela de Estoque", async () => {
    const user = userEvent.setup();
    render(<SubprodutosView sz={SZ} />);
    await screen.findByText("Cheddar");
    await liberarAjustando(user);

    expect(screen.getByRole("button", { name: /liberado por gil gerente.*bloquear/i })).toBeInTheDocument();
  });

  it("Bloquear no topo apaga a liberação no banco, e a próxima mudança de quantidade pede a senha de novo", async () => {
    const user = userEvent.setup();
    render(<SubprodutosView sz={SZ} />);
    await screen.findByText("Cheddar");
    await liberarAjustando(user);

    await user.click(screen.getByRole("button", { name: /bloquear/i }));
    await waitFor(() => expect(chamadas("bloquear_estoque")).toHaveLength(1));
    expect(screen.queryByText(/liberado por/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /editar/i }));
    await user.clear(campoQuantidade());
    await user.type(campoQuantidade(), "12");
    expect(campoSenha()).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Liberar e salvar" })).toBeInTheDocument();
  });

  it("a janela liberada também tem o Bloquear, ao lado de quem liberou", async () => {
    const user = userEvent.setup();
    render(<SubprodutosView sz={SZ} />);
    await screen.findByText("Cheddar");
    await liberarAjustando(user);

    await user.click(screen.getByRole("button", { name: /editar/i }));
    await user.clear(campoQuantidade());
    await user.type(campoQuantidade(), "12");
    const dialogo = screen.getByText("Editar Subproduto").closest(".subprodutos-view__modal");
    expect(within(dialogo).getByText(/estoque liberado por gil gerente/i)).toBeInTheDocument();
    await user.click(within(dialogo).getByRole("button", { name: "Bloquear" }));

    await waitFor(() => expect(chamadas("bloquear_estoque")).toHaveLength(1));
    expect(campoSenha()).toBeInTheDocument();
    expect(screen.getByText("Editar Subproduto")).toBeInTheDocument();
  });
});

// Ajuste da revisão do ajuste da rodada 214. Ponto 1: depois de uma gravação
// sem internet, a janela manda conferir a lista antes de criar de novo, mas a
// lista não recarregava (a tela não tem tempo real): se o pedido chegou ao
// banco antes de a conexão cair, a pessoa não via o item e criava de novo.
// Ponto 5: o topo dizia "Liberado por X", que no Cardápio não diz o que foi
// liberado.
describe("SubprodutosView, ajuste da revisão do ajuste da rodada 214", () => {
  const FRITAS = {
    id: "sp-fritas",
    nome: "Fritas P",
    categoria: "Acompanhamentos",
    preco: 7.5,
    unidade_medida: "Unidade",
    controla_estoque: false,
    ativo: true,
    estoque_subprodutos: null,
  };
  const SEM_INTERNET = { message: "TypeError: Failed to fetch", details: "", hint: "", code: "" };

  async function criarFritasSemInternet(user) {
    mockSupabase.current.setRpcError("salvar_subproduto", SEM_INTERNET);
    render(<SubprodutosView sz={SZ} />);
    await screen.findByText("Batata média");
    await user.click(screen.getByRole("button", { name: /novo subproduto/i }));
    await user.type(screen.getByPlaceholderText(/ex: fritas p/i), "Fritas P");
    await user.type(screen.getByPlaceholderText("0,00"), "7.5");
    await user.click(screen.getByRole("button", { name: /criar subproduto/i }));
    expect(await screen.findByText(/sem internet\. confira a rede e tente de novo/i)).toBeInTheDocument();
  }

  it("depois de gravar sem internet, fechar a janela recarrega a lista, e o item que chegou ao banco aparece", async () => {
    const user = userEvent.setup();
    await criarFritasSemInternet(user);
    // O pedido chegou ao banco antes de a conexão cair.
    respostas({ subprodutos: [BATATA, FRITAS], usos: [] });

    await user.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(await screen.findByText("Fritas P")).toBeInTheDocument();
  });

  it("fechada ainda sem internet, a lista recarrega quando a rede volta", async () => {
    const user = userEvent.setup();
    await criarFritasSemInternet(user);
    respostas({ subprodutos: null, erroSubprodutos: { message: "TypeError: Failed to fetch" }, usos: [] });
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(await screen.findByText(/não deu para carregar os subprodutos/i)).toBeInTheDocument();

    respostas({ subprodutos: [BATATA, FRITAS], usos: [] });
    window.dispatchEvent(new Event("online"));

    expect(await screen.findByText("Fritas P")).toBeInTheDocument();
    expect(screen.queryByText(/não deu para carregar os subprodutos/i)).not.toBeInTheDocument();
  });

  it("sem falha de rede, fechar a janela não lê a lista de novo", async () => {
    const user = userEvent.setup();
    render(<SubprodutosView sz={SZ} />);
    await screen.findByText("Batata média");
    const leituras = () => mockSupabase.current.calls.filter((c) => c.table === "subprodutos" && c.method === "select").length;
    const antes = leituras();
    await user.click(screen.getByRole("button", { name: /novo subproduto/i }));
    await user.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(leituras()).toBe(antes);
  });

  it("liberada, o topo da tela diz que é o estoque que está liberado", async () => {
    const CHEDDAR = {
      id: "sp-cheddar", nome: "Cheddar", categoria: "Adicionais", preco: 3, unidade_medida: "Unidade",
      controla_estoque: true, ativo: true, estoque_subprodutos: { quantidade: 6, minimo: 2 },
    };
    respostas({ subprodutos: [CHEDDAR], usos: [] });
    mockSupabase.current.setRpcResult("salvar_subproduto", { data: "sp-cheddar", error: null });
    mockSupabase.current.setRpcResult("liberar_estoque", {
      data: { liberado: true, autorizado_por: "Gil Gerente", ate: "2026-12-19T12:15:00Z" }, error: null,
    });
    const user = userEvent.setup();
    render(<SubprodutosView sz={SZ} />);
    await screen.findByText("Cheddar");
    await user.click(screen.getByRole("button", { name: /editar/i }));
    await user.clear(screen.getByLabelText(/qtd\. em estoque/i));
    await user.type(screen.getByLabelText(/qtd\. em estoque/i), "10");
    await user.type(screen.getByLabelText(/senha de um gerente ou admin/i), "senha-do-gil");
    await user.click(screen.getByRole("button", { name: "Liberar e salvar" }));
    await waitFor(() => expect(screen.queryByText("Editar Subproduto")).not.toBeInTheDocument());

    expect(screen.getByRole("button", { name: "Estoque liberado por Gil Gerente · Bloquear" })).toBeInTheDocument();
  });
});

// Rodada 300, item 1: a recusa de acesso nos subprodutos pede a releitura do
// cadastro, como no Cadastro de Produtos.
describe("SubprodutosView, recusa de acesso pede a releitura do cadastro (rodada 300)", () => {
  it("o liga e desliga que não pega linha nenhuma pede a releitura", async () => {
    const user = userEvent.setup();
    const aoRecusarAcesso = vi.fn();
    render(<SubprodutosView sz={SZ} aoRecusarAcesso={aoRecusarAcesso} />);
    await screen.findByText("Batata média");
    mockSupabase.current.setTableHandler("subprodutos", ({ method }) => (method === "update" ? { data: [], error: null } : undefined));

    await user.click(screen.getByRole("button", { name: "Ativo" }));

    await waitFor(() => expect(aoRecusarAcesso).toHaveBeenCalledTimes(1));
  });

  it("a exclusão que não apaga linha nenhuma pede a releitura", async () => {
    const user = userEvent.setup();
    const aoRecusarAcesso = vi.fn();
    render(<SubprodutosView sz={SZ} aoRecusarAcesso={aoRecusarAcesso} />);
    await screen.findByText("Batata média");
    mockSupabase.current.setTableHandler("subprodutos", ({ method }) => (method === "delete" ? { data: [], error: null } : undefined));

    await user.click(screen.getByTitle(/excluir/i));
    await user.click(screen.getByRole("button", { name: /sim, excluir/i }));

    await waitFor(() => expect(aoRecusarAcesso).toHaveBeenCalledTimes(1));
  });

  it("o salvar recusado pela regra do banco pede a releitura e mantém a janela aberta", async () => {
    const user = userEvent.setup();
    const aoRecusarAcesso = vi.fn();
    mockSupabase.current.setRpcError("salvar_subproduto", {
      code: "42501",
      message: 'new row violates row-level security policy for table "subprodutos"',
    });
    render(<SubprodutosView sz={SZ} aoRecusarAcesso={aoRecusarAcesso} />);
    await screen.findByText("Batata média");
    await user.click(screen.getByRole("button", { name: /novo subproduto/i }));
    await user.type(screen.getByPlaceholderText(/ex: fritas p/i), "Fritas P");
    await user.type(screen.getByPlaceholderText("0,00"), "7.5");
    await user.click(screen.getByRole("button", { name: /criar subproduto/i }));

    await screen.findByText(/peça a um gerente ou ao administrador/i);
    expect(aoRecusarAcesso).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: /criar subproduto/i })).toBeInTheDocument();
  });
});

// Ajuste da revisão da rodada 300, ponto 10: o caixa com o Cadastro de Produtos
// liberado pela matriz vê a aba, mas o banco só deixa a gerência mudar
// subprodutos (20270331). Cada toque era uma recusa que relia o cadastro.
describe("SubprodutosView, quem não é da gerência só vê (ajuste da revisão da rodada 300)", () => {
  it("sem Novo Subproduto, Editar nem Excluir, e a situação não muda no toque", async () => {
    render(<SubprodutosView sz={SZ} podeMudar={false} />);
    await screen.findByText("Batata média");

    expect(screen.queryByRole("button", { name: /Novo Subproduto/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Editar/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Excluir subproduto" })).toBeNull();
    expect(screen.getByRole("button", { name: "Ativo" })).toBeDisabled();
  });

  it("a janela do subproduto aberta fecha quando a pessoa deixa de ser da gerência", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<SubprodutosView sz={SZ} />);
    await screen.findByText("Batata média");
    await user.click(screen.getByRole("button", { name: /Novo Subproduto/ }));
    expect(await screen.findByText("Novo Subproduto", { selector: ".subprodutos-view__modal-titulo" })).toBeInTheDocument();

    rerender(<SubprodutosView sz={SZ} podeMudar={false} />);

    await waitFor(() => expect(screen.queryByText("Novo Subproduto", { selector: ".subprodutos-view__modal-titulo" })).toBeNull());
  });
});
