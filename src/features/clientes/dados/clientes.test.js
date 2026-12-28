// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));

const { baixarConta } = vi.hoisted(() => ({ baixarConta: vi.fn() }));
// Só a gravação é dublê; a regra de "conta em aberto" (contaEmAberto) é a real.
vi.mock("@/features/financeiro/dados/financeiro", async (importOriginal) => ({ ...(await importOriginal()), baixarConta }));

const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});

import { emitirEvento } from "@/features/jarvas/dados/jarvas";
import {
  validarCadastroCliente,
  cadastrarCliente,
  listarClientes,
  buscarClientePorId,
  registrarPagamentoFiado,
  calcularSaldoDevedor,
  contasDeFiadoEmAberto,
  sanitizarTermoBusca,
  anonimizarCliente,
  mensagemDaExclusaoRecusada,
} from "./clientes";

beforeEach(() => {
  vi.clearAllMocks();
  mockSupabase.current?.calls?.splice(0);
  mockSupabase.current?.setTableHandler("clientes", () => undefined);
});

describe("validarCadastroCliente", () => {
  it("exige nome", () => {
    expect(validarCadastroCliente({ nome: "", telefone: "11999999999" })).toEqual({ valido: false, erro: "Nome é obrigatório." });
  });

  it("exige telefone (contato mínimo)", () => {
    expect(validarCadastroCliente({ nome: "Maria", telefone: "" })).toEqual({
      valido: false,
      erro: "Telefone é obrigatório (contato mínimo para fiado/delivery).",
    });
  });

  it("válido com nome e telefone preenchidos", () => {
    expect(validarCadastroCliente({ nome: "Maria", telefone: "11999999999" })).toEqual({ valido: true, erro: null });
  });

  it("trata espaços em branco como vazio", () => {
    expect(validarCadastroCliente({ nome: "   ", telefone: "11999999999" }).valido).toBe(false);
  });

  // Ajuste da revisão da rodada 313: o banco recusa, para quem não é da gerência,
  // o nome sem nenhuma letra nem algarismo. O trim não tira o espaço do braile, os
  // controles nem os preenchimentos do coreano, e a tela deixava salvar.
  it("o nome sem nenhuma letra nem algarismo não vale, com o mesmo critério do banco", () => {
    const semLetra = { valido: false, erro: "O nome precisa ter pelo menos uma letra ou um número." };
    expect(validarCadastroCliente({ nome: "\u2800", telefone: "11999999999" })).toEqual(semLetra);
    expect(validarCadastroCliente({ nome: "\u200b\u17b4\u180b\ufff0\u0001\u009f", telefone: "11999999999" })).toEqual(semLetra);
    expect(validarCadastroCliente({ nome: "\u3164\u115f", telefone: "11999999999" })).toEqual(semLetra);
    expect(validarCadastroCliente({ nome: "...", telefone: "11999999999" })).toEqual(semLetra);
    expect(validarCadastroCliente({ nome: "Ó", telefone: "11999999999" }).valido).toBe(true);
    expect(validarCadastroCliente({ nome: "123", telefone: "11999999999" }).valido).toBe(true);
  });
});

describe("cadastrarCliente", () => {
  // Rodada 235: a conta do token guardado neste navegador é a que grava.
  const b64 = (o) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const entrarComo = (conta) => localStorage.setItem("sb-teste-auth-token", JSON.stringify({ access_token: `x.${b64({ sub: conta })}.x` }));
  const inseridos = () => mockSupabase.current.calls.filter((c) => c.table === "clientes" && c.method === "insert");

  it.each([
    ["outra pessoa entrou", () => entrarComo("auth-admin-b")],
    ["a pessoa saiu e ninguém entrou", () => localStorage.clear()],
  ])("%s enquanto o telefone era conferido: não grava o cliente e diz por quê", async (_nome, trocar) => {
    entrarComo("auth-gerente-a");
    let soltar;
    mockSupabase.current.setTableHandler("clientes", () => new Promise((r) => { soltar = () => r({ data: [], error: null }); }));
    const pedido = cadastrarCliente({ nome: "Fulano do A", telefone: "11999999999" }, "gerente");
    await vi.waitFor(() => expect(soltar).toBeTypeOf("function"));
    trocar();
    soltar();

    const { data, error } = await pedido;

    expect(data).toBeNull();
    expect(error).toEqual({ code: "sessao_mudou", message: "O cliente não foi cadastrado, porque a sessão mudou. Entre de novo e tente outra vez." });
    expect(inseridos()).toEqual([]);
    expect(emitirEvento).not.toHaveBeenCalled();
    localStorage.clear();
  });

  it("a renovação do token da mesma pessoa não atrapalha o cadastro", async () => {
    entrarComo("auth-gerente-a");
    mockSupabase.current.setTableHandler("clientes", () => { entrarComo("auth-gerente-a"); return { data: [], error: null }; });
    await cadastrarCliente({ nome: "Fulano do A", telefone: "11999999999" }, "gerente");
    expect(inseridos()).toHaveLength(1);
    localStorage.clear();
  });

  it("retorna erro de validação sem chamar o Supabase", async () => {
    const { data, error } = await cadastrarCliente({ nome: "", telefone: "" }, "maria");
    expect(data).toBeNull();
    expect(error.message).toMatch(/nome/i);
    expect(mockSupabase.current.calls).toHaveLength(0);
  });

  it("insere quando não há duplicidade de telefone", async () => {
    mockSupabase.current.setTableResult("clientes", { data: [], error: null });

    await cadastrarCliente({ nome: "João", telefone: "11988887777" }, "maria");

    const select = mockSupabase.current.calls.find((c) => c.table === "clientes" && c.method === "select");
    expect(select).toBeDefined();
  });

  // Rodada 220 (E-5 do raio-x do Jarvas): o nome do cliente ficava no evento
  // para sempre, e anonimizar não alcançava. O cliente_id basta.
  it("o evento cliente.criado leva só o cliente_id, sem o nome", async () => {
    mockSupabase.current.setTableHandler("clientes", ({ method }) => (
      method === "insert" ? { data: { id: "c9", nome: "João" }, error: null } : { data: [], error: null }
    ));

    await cadastrarCliente({ nome: "João", telefone: "11988887777" }, "maria");

    expect(emitirEvento).toHaveBeenCalledWith("cliente.criado", "clientes", { cliente_id: "c9" }, "maria");
    expect(JSON.stringify(emitirEvento.mock.calls)).not.toMatch(/João/);
  });

  it("recusa e sugere o existente quando o telefone já está cadastrado", async () => {
    mockSupabase.current.setTableResult("clientes", { data: [{ id: "c1", nome: "João Antigo", telefone: "11988887777" }], error: null });

    const { data, error } = await cadastrarCliente({ nome: "João Novo", telefone: "11988887777" }, "maria");

    expect(data).toBeNull();
    expect(error.clienteExistente.nome).toBe("João Antigo");
    const insert = mockSupabase.current.calls.find((c) => c.table === "clientes" && c.method === "insert");
    expect(insert).toBeUndefined();
  });
});

describe("listarClientes", () => {
  it("busca sem filtro retorna todos os clientes ativos", async () => {
    mockSupabase.current.setTableResult("clientes", { data: [{ id: "1", nome: "Ana" }], error: null });

    const { data } = await listarClientes();

    expect(data).toEqual([{ id: "1", nome: "Ana" }]);
  });

  it("aplica o filtro de busca por nome/telefone quando informado", async () => {
    mockSupabase.current.setTableResult("clientes", { data: [], error: null });

    await listarClientes({ busca: "ana" });

    const chamadasOr = mockSupabase.current.calls.filter((c) => c.method === "or");
    expect(chamadasOr.length).toBeGreaterThan(0);
    expect(chamadasOr[0].args[0]).toContain("ana");
  });

  it("sanitiza o termo antes de montar o filtro .or() (não injeta no PostgREST)", async () => {
    mockSupabase.current.setTableResult("clientes", { data: [], error: null });

    // Termo malicioso: tenta fechar o ilike e injetar outro filtro.
    await listarClientes({ busca: 'ana,id.eq.00000000-0000-0000-0000-000000000000)' });

    const chamadasOr = mockSupabase.current.calls.filter((c) => c.method === "or");
    expect(chamadasOr.length).toBeGreaterThan(0);
    const filtro = chamadasOr[0].args[0];
    // A injeção depende da vírgula (separa filtros no PostgREST) e do parêntese.
    // Sanitizado, o `.or()` tem EXATAMENTE 2 segmentos, ambos ilike — o
    // `id.eq...` vira texto literal dentro do ilike, não um filtro extra.
    const segmentos = filtro.split(",");
    expect(segmentos).toHaveLength(2);
    expect(segmentos.every((s) => s.includes(".ilike."))).toBe(true);
    expect(filtro).not.toContain("(");
    expect(filtro).not.toContain(")");
  });
});

describe("sanitizarTermoBusca", () => {
  it("remove metacaracteres do PostgREST (, ( ) \" \\ * %)", () => {
    expect(sanitizarTermoBusca('a,b(c)d"e\\f*g%h')).toBe("a b c d e f g h");
  });

  it("preserva letras, números, espaço e acentos", () => {
    expect(sanitizarTermoBusca("João 123 São")).toBe("João 123 São");
  });

  it("faz trim e trata vazio/nullish", () => {
    expect(sanitizarTermoBusca("  ana  ")).toBe("ana");
    expect(sanitizarTermoBusca("")).toBe("");
    expect(sanitizarTermoBusca(undefined)).toBe("");
    expect(sanitizarTermoBusca(null)).toBe("");
  });
});

describe("buscarClientePorId", () => {
  it("não chama o Supabase quando o id é vazio", async () => {
    const { data, error } = await buscarClientePorId("");
    expect(data).toBeNull();
    expect(error).toBeNull();
    expect(mockSupabase.current.calls).toHaveLength(0);
  });

  it("busca o cliente pelo id com os campos do checkout (inclui documento)", async () => {
    mockSupabase.current.setTableResult("clientes", {
      data: { id: "c1", nome: "Ana", documento: "12345678909", documento_tipo: "cpf" },
      error: null,
    });

    const { data } = await buscarClientePorId("c1");

    expect(data.documento).toBe("12345678909");
    const select = mockSupabase.current.calls.find((c) => c.table === "clientes" && c.method === "select");
    expect(select.args[0]).toContain("documento");
    const eqId = mockSupabase.current.calls.find((c) => c.method === "eq" && c.args[0] === "id");
    expect(eqId.args[1]).toBe("c1");
  });
});

describe("anonimizarCliente", () => {
  it("não chama o Supabase sem id", async () => {
    const { data, error } = await anonimizarCliente("", "maria");
    expect(data).toBeNull();
    expect(error.message).toMatch(/inválido/i);
    expect(mockSupabase.current.calls).toHaveLength(0);
  });

  // Rodada 280 (TD068, item 5): a exclusão era um UPDATE direto, que a RLS
  // aceitava do Caixa e do Garçom com Clientes, sem conferir o fiado. Agora é a
  // função do banco excluir_cliente, que confere a gerência e o fiado no banco
  // e apaga os dados pessoais. A tela não grava mais na tabela.
  it("vai pela função do banco, que confere quem exclui e o fiado, e não grava direto na tabela", async () => {
    mockSupabase.current.setRpcResult("excluir_cliente", { data: { excluido: true, ja_excluido: false }, error: null });

    const { error } = await anonimizarCliente("c1", "maria");

    expect(error).toBeNull();
    const chamada = mockSupabase.current.calls.find((c) => c.rpc === "excluir_cliente");
    expect(chamada.args[0]).toEqual({ p_cliente_id: "c1" });
    expect(mockSupabase.current.calls.find((c) => c.table === "clientes")).toBeUndefined();
  });

  it("registra o evento de auditoria com o autor", async () => {
    mockSupabase.current.setRpcResult("excluir_cliente", { data: { excluido: true, ja_excluido: false }, error: null });

    await anonimizarCliente("c1", "maria");

    expect(emitirEvento).toHaveBeenCalledWith("cliente.anonimizado", "clientes", { cliente_id: "c1" }, "maria");
  });

  it("não registra evento quando o banco recusa", async () => {
    mockSupabase.current.setRpcResult("excluir_cliente", { data: null, error: { code: "GMK01", message: "Este cliente ainda tem fiado em aberto." } });

    const { error } = await anonimizarCliente("c1", "maria");

    expect(error).not.toBeNull();
    expect(emitirEvento).not.toHaveBeenCalled();
  });
});

describe("mensagemDaExclusaoRecusada", () => {
  it("a recusa do banco (quem pode, fiado, outro estabelecimento) aparece com a frase dele", () => {
    for (const code of ["42501", "GMK01", "P0002"]) {
      expect(mensagemDaExclusaoRecusada({ code, message: "Frase do banco." })).toBe("Frase do banco.");
    }
  });

  // Ajuste 1 da revisão da rodada 280: o 42501 vem também do próprio Postgres,
  // em inglês, quando a chamada chega sem sessão (a pessoa saiu em outra aba).
  it("o 42501 do próprio Postgres, em inglês, vira a frase geral", () => {
    expect(mensagemDaExclusaoRecusada({ code: "42501", message: "permission denied for function excluir_cliente" }))
      .toBe("Não foi possível excluir o cliente agora. Tente de novo.");
    expect(mensagemDaExclusaoRecusada({ code: "42501", message: "new row violates row-level security policy for table \"clientes\"" }))
      .toBe("Não foi possível excluir o cliente agora. Tente de novo.");
  });

  it("outro erro (rede, banco fora do ar) vira a frase geral, sem detalhe técnico", () => {
    expect(mensagemDaExclusaoRecusada({ code: "PGRST202", message: "Could not find the function" })).toBe("Não foi possível excluir o cliente agora. Tente de novo.");
    expect(mensagemDaExclusaoRecusada({ message: "Failed to fetch" })).toBe("Não foi possível excluir o cliente agora. Tente de novo.");
  });
});

describe("registrarPagamentoFiado", () => {
  it("reaproveita baixarConta do Financeiro (não duplica a lógica de baixa)", async () => {
    baixarConta.mockResolvedValue({ data: { id: "l1", status: "recebido" }, error: null });

    const resultado = await registrarPagamentoFiado("l1", "maria");

    expect(baixarConta).toHaveBeenCalledWith("l1", "maria");
    expect(resultado).toEqual({ data: { id: "l1", status: "recebido" }, error: null });
  });
});

describe("calcularSaldoDevedor", () => {
  it("soma apenas lançamentos previstos/vencidos", () => {
    const lancamentos = [
      { valor: 50, status: "previsto" },
      { valor: 30, status: "vencido" },
      { valor: 100, status: "recebido" }, // já pago, não conta
    ];
    expect(calcularSaldoDevedor(lancamentos)).toBe(80);
  });

  it("retorna 0 para lista vazia/undefined", () => {
    expect(calcularSaldoDevedor([])).toBe(0);
    expect(calcularSaldoDevedor(undefined)).toBe(0);
  });

  it("retorna 0 quando todas as contas já foram quitadas", () => {
    expect(calcularSaldoDevedor([{ valor: 50, status: "recebido" }])).toBe(0);
  });
});

// Refatoração 4.5: a lista de contas que o cliente ainda deve vem daqui para o
// computador e o celular, com a regra de "em aberto" do financeiro.
describe("contasDeFiadoEmAberto", () => {
  it("lista previstas e vencidas, deixa de fora o que já foi recebido", () => {
    const lancamentos = [
      { id: 1, valor: 50, status: "previsto" },
      { id: 2, valor: 30, status: "vencido" },
      { id: 3, valor: 100, status: "recebido" },
    ];
    expect(contasDeFiadoEmAberto(lancamentos).map((l) => l.id)).toEqual([1, 2]);
  });

  it("lista vazia ou ausente volta vazia", () => {
    expect(contasDeFiadoEmAberto(undefined)).toEqual([]);
  });
});
