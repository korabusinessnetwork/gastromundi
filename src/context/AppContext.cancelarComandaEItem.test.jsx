// @vitest-environment jsdom
//
// TD036 (rodada 207): cancelar a comanda inteira e cancelar item já lançado
// passam pela função do banco que confere a senha do gerente e faz a ação no
// mesmo passo (cancelar_comanda e cancelar_itens_comanda, migration 20270209).
// Antes, a tela conferia a senha e o app gravava a comanda direto em `pending`,
// o que qualquer login fazia pela API sem senha nenhuma.
//
// Estes testes prendem o lado do app: a chamada sai com o que o banco espera,
// o retorno vai para a tela sem esperar o tempo real, as recusas viram a frase
// certa, cancelar sem internet não vai para a fila, e o banco que ainda não
// tem a função cai no caminho de antes.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, act } from "@testing-library/react";
import { CHAVE_FILA_PENDING } from "@/lib/offline/fila";
import { storageFilaOffline } from "@/lib/offline/filaApp";

const mockSupabase = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  channel: vi.fn(() => {
    const ch = { on: vi.fn(() => ch), subscribe: vi.fn(() => ch) };
    return ch;
  }),
  removeChannel: vi.fn(),
  auth: {
    getSession: vi.fn(() => Promise.resolve({ data: { session: null } })),
    signOut: vi.fn(() => Promise.resolve({ error: null })),
    onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
  },
}));

vi.mock("@/lib/supabase", () => ({ supabase: mockSupabase }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({
  emitirEvento: vi.fn(),
  registrarInsight: vi.fn(() => Promise.resolve({ error: null })),
  buscarInsights: vi.fn(() => Promise.resolve({ data: [], error: null })),
}));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/lib/observabilidade", async (original) => ({
  ...(await original()),
  reportarFalha: vi.fn(),
  reportarInconsistencia: vi.fn(),
  setTenantObservabilidade: vi.fn(),
}));
vi.mock("@/components/shared/IndicadorRede", () => ({ default: () => null }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));
vi.mock("@/features/tenant/dados/tenant", () => ({
  buscarBootstrapTenant: vi.fn(() => Promise.resolve({ data: null, error: null })),
  moduloHabilitado: () => true,
  addonHabilitado: () => false,
}));

import { AppProvider } from "./AppContext";
import { useContextoCompleto } from "@/test/contextoCompleto";
import {
  SENHA_RECUSADA_AO_CANCELAR_COMANDA,
  SENHA_RECUSADA_AO_CANCELAR_ITEM,
  CANCELAR_SEM_INTERNET,
  COMANDA_JA_SAIU,
  ITEM_MUDOU,
} from "@/features/comandas/regras/cancelamentoNaComanda";

let chamadasTabela = [];
let itensNoBanco = null;
let resultadoEscrita = { data: null, error: null };
/** O que a escrita devolve por método (update, delete...), quando difere de `resultadoEscrita`. */
let escritaPorMetodo = {};
/** O que cada RPC devolve, pelo nome. */
let respostas = {};

function comTabelas() {
  mockSupabase.from.mockImplementation((tabela) => {
    const builder = { escrita: false };
    for (const m of ["select", "eq", "neq", "order", "limit", "in", "gte", "lte", "not", "or"]) {
      builder[m] = vi.fn(() => builder);
    }
    builder.maybeSingle = vi.fn(() =>
      Promise.resolve({ data: itensNoBanco === null ? null : { items: itensNoBanco }, error: null }),
    );
    builder.single = builder.maybeSingle;
    builder.then = (ok, falha) =>
      Promise.resolve(builder.escrita ? (escritaPorMetodo[builder.metodo] ?? resultadoEscrita) : { data: [], error: null }).then(ok, falha);
    const api = {};
    for (const m of ["select", "insert", "update", "delete", "upsert"]) {
      api[m] = vi.fn((...args) => {
        chamadasTabela.push({ tabela, metodo: m, args });
        builder.escrita = m !== "select";
        builder.metodo = m;
        return builder;
      });
    }
    return api;
  });
}

const naTabela = (tabela, metodo) => chamadasTabela.filter((c) => c.tabela === tabela && c.metodo === metodo);
const argsRpc = (nome) => mockSupabase.rpc.mock.calls.filter(([fn]) => fn === nome).map(([, args]) => args);
const filaGravada = () => JSON.parse(storageFilaOffline.getItem(CHAVE_FILA_PENDING) ?? "[]");

const SEM_MIGRATION = { data: null, error: { code: "PGRST202", message: "Could not find the function" } };
const SEM_REDE = { data: null, error: { message: "TypeError: Failed to fetch" } };

function montar() {
  const app = { current: null };
  function Sonda() {
    app.current = useContextoCompleto();
    return null;
  }
  render(<AppProvider><Sonda /></AppProvider>);
  return app;
}

const CERVEJA = { uid: "u1", name: "Cerveja", price: 16.1, qty: 3 };
const BATATA = { uid: "u2", name: "Batata", price: 20, qty: 1 };

async function comComanda(app, items = [CERVEJA, BATATA]) {
  await act(async () => {
    await app.current.addPending({ id: "c1", comanda: "7", items, status: "open", total: 68.3 });
  });
  chamadasTabela = [];
  mockSupabase.rpc.mockClear();
}
const comandaNaTela = (app) => app.current.pending.find((p) => p.id === "c1");

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  storageFilaOffline.removeItem?.(CHAVE_FILA_PENDING);
  chamadasTabela = [];
  itensNoBanco = null;
  resultadoEscrita = { data: null, error: null };
  escritaPorMetodo = {};
  respostas = {};
  comTabelas();
  mockSupabase.rpc.mockImplementation((nome) => Promise.resolve(respostas[nome] ?? { data: null, error: null }));
});

describe("cancelar a comanda inteira pela função do banco", () => {
  it("chama a função com o motivo e a senha, tira a comanda da tela e diz quem autorizou", async () => {
    respostas.cancelar_comanda = { data: { cancelada: true, itens_cancelados: 2, autorizado_por: "Gil Gerente" }, error: null };
    const app = montar();
    await comComanda(app);

    let r;
    await act(async () => { r = await app.current.cancelarComandaComSenha(comandaNaTela(app), { motivo: "cliente desistiu", senha: "1234" }); });

    expect(argsRpc("cancelar_comanda")).toEqual([{ p_comanda_id: "c1", p_motivo: "cliente desistiu", p_senha: "1234" }]);
    expect(r).toMatchObject({ error: null, autorizadoPor: "Gil Gerente", itensCancelados: 2 });
    expect(comandaNaTela(app)).toBeUndefined();
    // Nada direto na tabela: a marca e a saída da comanda são do banco.
    expect(naTabela("pending", "update")).toEqual([]);
    expect(naTabela("pending", "delete")).toEqual([]);
    expect(argsRpc("verificar_senha_admin")).toEqual([]);
  });

  it("senha errada volta para o campo da senha e a comanda fica", async () => {
    respostas.cancelar_comanda = { data: { cancelada: false, recusa: "senha_incorreta", mensagem: "x" }, error: null };
    const app = montar();
    await comComanda(app);

    let r;
    await act(async () => { r = await app.current.cancelarComandaComSenha(comandaNaTela(app), { motivo: "m", senha: "0" }); });

    expect(r.error).toEqual({ code: "senha_incorreta", message: SENHA_RECUSADA_AO_CANCELAR_COMANDA });
    expect(comandaNaTela(app)).toBeDefined();
  });

  it("muitas tentativas vai para o campo da senha com o aviso do banco", async () => {
    respostas.cancelar_comanda = { data: null, error: { code: "P0001", message: "Muitas tentativas de senha. Aguarde um minuto e tente novamente." } };
    const app = montar();
    await comComanda(app);

    let r;
    await act(async () => { r = await app.current.cancelarComandaComSenha(comandaNaTela(app), { motivo: "m", senha: "0" }); });
    expect(r.error.code).toBe("senha_nao_verificada");
  });

  it("comanda que outro aparelho já fechou ou cancelou sai da tela com frase própria", async () => {
    respostas.cancelar_comanda = { data: null, error: { code: "P0002", message: "Esta comanda não está mais aberta." } };
    const app = montar();
    await comComanda(app);

    let r;
    await act(async () => { r = await app.current.cancelarComandaComSenha(comandaNaTela(app), { motivo: "m", senha: "1" }); });
    expect(r.error).toEqual({ code: "comanda_fechada", message: COMANDA_JA_SAIU });
    expect(comandaNaTela(app)).toBeUndefined();
  });

  it("resposta sem a confirmação: a janela diz que o sistema não confirmou, sem falar em banco, e a comanda fica", async () => {
    respostas.cancelar_comanda = { data: {}, error: null };
    const app = montar();
    await comComanda(app);

    let r;
    await act(async () => { r = await app.current.cancelarComandaComSenha(comandaNaTela(app), { motivo: "m", senha: "1" }); });
    expect(r.error).toEqual({ code: "resposta_inesperada", message: "O sistema não confirmou o cancelamento. Confira a comanda e tente de novo." });
    expect(r.error.message).not.toMatch(/banco/i);
    expect(comandaNaTela(app)).toBeDefined();
  });

  it("sem internet diz que precisa de conexão e não guarda nada na fila", async () => {
    respostas.cancelar_comanda = SEM_REDE;
    const app = montar();
    await comComanda(app);

    let r;
    await act(async () => { r = await app.current.cancelarComandaComSenha(comandaNaTela(app), { motivo: "m", senha: "1" }); });
    expect(r.error).toEqual({ code: "sem_conexao", message: CANCELAR_SEM_INTERNET });
    expect(comandaNaTela(app)).toBeDefined();
    expect(filaGravada()).toEqual([]);
  });

  it("banco sem a função: confere a senha à parte, marca e tira a comanda, como antes", async () => {
    respostas.cancelar_comanda = SEM_MIGRATION;
    respostas.verificar_senha_admin = { data: true, error: null };
    // Rodada 220: a exclusão pede de volta a linha apagada, e o banco devolve.
    escritaPorMetodo.delete = { data: [{ id: "c1" }], error: null };
    const app = montar();
    await comComanda(app);

    let r;
    await act(async () => { r = await app.current.cancelarComandaComSenha(comandaNaTela(app), { motivo: "cliente desistiu", senha: "1234" }); });

    expect(r.error).toBeNull();
    expect(argsRpc("verificar_senha_admin")).toEqual([{ p_password: "1234" }]);
    const [marca] = naTabela("pending", "update");
    expect(marca.args[0]).toMatchObject({ status: "cancelada", note: "Cancelada: cliente desistiu" });
    expect(marca.args[0].items.every((i) => i.cancelado)).toBe(true);
    expect(naTabela("pending", "delete")).toHaveLength(1);
    expect(comandaNaTela(app)).toBeUndefined();
  });

  it("banco sem a função e senha errada: nada é gravado", async () => {
    respostas.cancelar_comanda = SEM_MIGRATION;
    respostas.verificar_senha_admin = { data: false, error: null };
    const app = montar();
    await comComanda(app);

    let r;
    await act(async () => { r = await app.current.cancelarComandaComSenha(comandaNaTela(app), { motivo: "m", senha: "0" }); });
    expect(r.error).toEqual({ code: "senha_incorreta", message: SENHA_RECUSADA_AO_CANCELAR_COMANDA });
    expect(naTabela("pending", "update")).toEqual([]);
    expect(naTabela("pending", "delete")).toEqual([]);
  });

  // Revisão de segurança da rodada 207: logo depois da migration, o app pode
  // ainda não enxergar a função (PGRST202) com o gatilho já valendo. A marca
  // de cancelada é recusada, e a comanda não pode sair sem ela no arquivo.
  it("banco sem a função e a marca recusada: a comanda não é apagada e a janela pede para tentar de novo", async () => {
    respostas.cancelar_comanda = SEM_MIGRATION;
    respostas.verificar_senha_admin = { data: true, error: null };
    const app = montar();
    await comComanda(app);
    escritaPorMetodo = {
      update: { data: null, error: { code: "42501", message: "A comanda só é cancelada na janela de cancelar comanda, com a senha de gerente ou admin." } },
    };

    let r;
    await act(async () => { r = await app.current.cancelarComandaComSenha(comandaNaTela(app), { motivo: "m", senha: "1" }); });
    expect(r.error).toEqual({ code: "falha", message: "Não foi possível cancelar a comanda. Tente novamente." });
    expect(naTabela("pending", "update")).toHaveLength(1);
    expect(naTabela("pending", "delete")).toEqual([]);
    expect(comandaNaTela(app)).toMatchObject({ status: "open" });
  });

  it("banco sem a função e a rede cai no meio: não vai para a fila", async () => {
    respostas.cancelar_comanda = SEM_MIGRATION;
    respostas.verificar_senha_admin = { data: true, error: null };
    const app = montar();
    await comComanda(app);
    resultadoEscrita = SEM_REDE;

    let r;
    await act(async () => { r = await app.current.cancelarComandaComSenha(comandaNaTela(app), { motivo: "m", senha: "1" }); });
    expect(r.error.code).toBe("sem_conexao");
    expect(filaGravada()).toEqual([]);
    expect(comandaNaTela(app)).toBeDefined();
  });
});

describe("cancelar item lançado pela função do banco", () => {
  const DEPOIS = [
    { ...CERVEJA, qty: 2 },
    { uid: "novo", name: "Cerveja", price: 16.1, qty: 1, cancelado: true, canceladoDe: "u1", autorizadoPor: "Gil Gerente" },
    BATATA,
  ];

  it("manda o item e a quantidade e aplica na tela a lista e o total que o banco devolveu", async () => {
    respostas.cancelar_itens_comanda = { data: { cancelado: true, items: DEPOIS, total: 52.2, autorizado_por: "Gil Gerente" }, error: null };
    const app = montar();
    await comComanda(app);

    let r;
    await act(async () => {
      r = await app.current.cancelarItensComSenha(comandaNaTela(app), [{ uid: "u1", qty: 1 }], { motivo: "caiu no chão", senha: "1234" });
    });

    expect(argsRpc("cancelar_itens_comanda")).toEqual([
      { p_comanda_id: "c1", p_itens: [{ uid: "u1", qty: 1 }], p_motivo: "caiu no chão", p_senha: "1234" },
    ]);
    expect(r).toMatchObject({ error: null, items: DEPOIS, total: 52.2, autorizadoPor: "Gil Gerente" });
    expect(comandaNaTela(app).items).toEqual(DEPOIS);
    expect(comandaNaTela(app).total).toBe(52.2);
    expect(argsRpc("gravar_itens_comanda")).toEqual([]);
    expect(naTabela("pending", "update")).toEqual([]);
  });

  it("senha errada volta com a frase do item", async () => {
    respostas.cancelar_itens_comanda = { data: { cancelado: false, recusa: "senha_incorreta" }, error: null };
    const app = montar();
    await comComanda(app);

    let r;
    await act(async () => { r = await app.current.cancelarItensComSenha(comandaNaTela(app), [{ uid: "u1", qty: 1 }], { motivo: "m", senha: "0" }); });
    expect(r.error).toEqual({ code: "senha_incorreta", message: SENHA_RECUSADA_AO_CANCELAR_ITEM });
    expect(comandaNaTela(app).items).toEqual([CERVEJA, BATATA]);
  });

  it("item que mudou em outro aparelho: frase própria e a comanda relida do banco", async () => {
    respostas.cancelar_itens_comanda = { data: null, error: { code: "GMC03", message: "Este item já foi cancelado ou mudou." } };
    itensNoBanco = DEPOIS;
    const app = montar();
    await comComanda(app);

    let r;
    await act(async () => { r = await app.current.cancelarItensComSenha(comandaNaTela(app), [{ uid: "u1", qty: 3 }], { motivo: "m", senha: "1" }); });
    expect(r.error).toEqual({ code: "item_mudou", message: ITEM_MUDOU });
    expect(r.items).toEqual(DEPOIS);
    expect(comandaNaTela(app).items).toEqual(DEPOIS);
    expect(comandaNaTela(app).total).toBe(52.2);
  });

  it("resposta sem a confirmação: a janela diz que o sistema não confirmou, sem falar em banco, e o item fica", async () => {
    respostas.cancelar_itens_comanda = { data: { cancelado: true }, error: null };
    const app = montar();
    await comComanda(app);

    let r;
    await act(async () => { r = await app.current.cancelarItensComSenha(comandaNaTela(app), [{ uid: "u1", qty: 1 }], { motivo: "m", senha: "1" }); });
    expect(r.error).toEqual({ code: "resposta_inesperada", message: "O sistema não confirmou o cancelamento. Confira a comanda e tente de novo." });
    expect(r.error.message).not.toMatch(/banco/i);
    expect(comandaNaTela(app).items).toEqual([CERVEJA, BATATA]);
  });

  it("sem internet diz que precisa de conexão e não guarda nada na fila", async () => {
    respostas.cancelar_itens_comanda = SEM_REDE;
    const app = montar();
    await comComanda(app);

    let r;
    await act(async () => { r = await app.current.cancelarItensComSenha(comandaNaTela(app), [{ uid: "u2", qty: 1 }], { motivo: "m", senha: "1" }); });
    expect(r.error).toEqual({ code: "sem_conexao", message: CANCELAR_SEM_INTERNET });
    expect(filaGravada()).toEqual([]);
    expect(comandaNaTela(app).items).toEqual([CERVEJA, BATATA]);
  });

  it("banco sem a função: confere a senha à parte e grava a lista com o item cancelado", async () => {
    respostas.cancelar_itens_comanda = SEM_MIGRATION;
    respostas.verificar_senha_admin = { data: true, error: null };
    respostas.gravar_itens_comanda = { data: { items: [], total: null, houve_mescla: false }, error: null };
    const app = montar();
    await comComanda(app);

    let r;
    await act(async () => { r = await app.current.cancelarItensComSenha(comandaNaTela(app), [{ uid: "u2", qty: 1 }], { motivo: "pedido errado", senha: "1" }); });

    expect(r.error).toBeNull();
    const [gravacao] = argsRpc("gravar_itens_comanda");
    expect(gravacao.p_items[1]).toMatchObject({ uid: "u2", cancelado: true, motivoCancelamento: "pedido errado" });
    expect(gravacao.p_total).toBe(48.3);
    expect(comandaNaTela(app).total).toBe(48.3);
  });

  it("banco sem a função e a rede cai no meio: não vai para a fila", async () => {
    respostas.cancelar_itens_comanda = SEM_MIGRATION;
    respostas.verificar_senha_admin = { data: true, error: null };
    respostas.gravar_itens_comanda = SEM_REDE;
    const app = montar();
    await comComanda(app);

    let r;
    await act(async () => { r = await app.current.cancelarItensComSenha(comandaNaTela(app), [{ uid: "u2", qty: 1 }], { motivo: "m", senha: "1" }); });
    expect(r.error.code).toBe("sem_conexao");
    expect(filaGravada()).toEqual([]);
  });

  it("banco sem a função: com a cerveja cancelada e a ativa de mesmo uid (a transferência de antes), cancela a ativa", async () => {
    // Ajuste 2 da revisão: achar o uid na linha já cancelada devolvia "item
    // mudou" a cada tentativa, e a cerveja ativa nunca era cancelada.
    respostas.cancelar_itens_comanda = SEM_MIGRATION;
    respostas.verificar_senha_admin = { data: true, error: null };
    respostas.gravar_itens_comanda = { data: { items: [], total: null, houve_mescla: false }, error: null };
    const cancelada = { ...CERVEJA, qty: 1, cancelado: true, motivoCancelamento: "quebrou", autorizadoPor: "Gil Gerente" };
    const app = montar();
    await comComanda(app, [cancelada, { ...CERVEJA, qty: 1 }]);

    let r;
    await act(async () => { r = await app.current.cancelarItensComSenha(comandaNaTela(app), [{ uid: "u1", qty: 1 }], { motivo: "derrubou", senha: "1" }); });

    expect(r.error).toBeNull();
    const [gravacao] = argsRpc("gravar_itens_comanda");
    expect(gravacao.p_items[0]).toEqual(cancelada);
    expect(gravacao.p_items[1]).toMatchObject({ uid: "u1", cancelado: true, motivoCancelamento: "derrubou" });
    expect(gravacao.p_total).toBe(0);
  });
});
