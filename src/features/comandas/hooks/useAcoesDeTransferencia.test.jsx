// @vitest-environment jsdom
//
// Rodada 342 (TD116): transferir itens pelo celular. Quem transfere é o banco (transferir_itens_comanda,
// migration 20270521), num passo só. Estes testes prendem o lado do app, no provedor de verdade: a chamada
// sai com o que o banco espera, a tela mostra o que ele devolveu sem esperar o tempo real, nada vai para a
// fila sem internet, e a resposta que se perdeu é conferida nas comandas antes de qualquer nova tentativa.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, act } from "@testing-library/react";
import { CHAVE_FILA_PENDING } from "@/lib/offline/fila";
import { storageFilaOffline } from "@/lib/offline/filaApp";

const { banco } = vi.hoisted(() => ({ banco: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  banco.current = createMockSupabase();
  return { supabase: banco.current };
});
vi.mock("@/features/jarvas/dados/jarvas", () => ({
  emitirEvento: vi.fn(),
  registrarInsight: vi.fn(() => Promise.resolve({ error: null })),
  buscarInsights: vi.fn(() => Promise.resolve({ data: [], error: null })),
}));
vi.mock("@/features/jarvas/dados/jarvasEngine", () => ({ executarAnaliseJarvas: vi.fn() }));
vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/lib/observabilidade", () => ({ reportarFalha: vi.fn(), reportarInconsistencia: vi.fn(), setTenantObservabilidade: vi.fn() }));
vi.mock("@/components/shared/IndicadorRede", () => ({ default: () => null }));
vi.mock("@/components/shared/PonteLocalBridge", () => ({ default: () => null }));
vi.mock("@/components/shared/ImpressaoLancamentosBridge", () => ({ default: () => null }));
vi.mock("@/features/tenant/dados/tenant", () => ({
  buscarBootstrapTenant: vi.fn(() => Promise.resolve({ data: null, error: null })), moduloHabilitado: () => true, addonHabilitado: () => false,
}));

import { AppProvider } from "@/context/AppContext";
import { useContextoCompleto } from "@/test/contextoCompleto";
import { reportarFalha } from "@/lib/observabilidade";
import { emitirEvento } from "@/features/jarvas/dados/jarvas";
import { FALTA_A_SENHA_PARA_TRANSFERIR, SENHA_RECUSADA_AO_TRANSFERIR, TRANSFERENCIA_NAO_ACONTECEU, TRANSFERENCIA_SEM_CONFIRMACAO } from "@/features/comandas/regras/transferirItens";

const CERVEJA = { uid: "u1", id: 1, name: "Cerveja", price: 16.1, qty: 3 };
const BATATA = { uid: "u2", id: 2, name: "Batata", price: 20, qty: 1 };
const linha = (id, comanda, items, total) => ({ id, comanda, mesa: "", apelido: "", status: "open", garcom: "Gabi", created_by: "gabi", items, total });
const SEM_REDE = { message: "TypeError: Failed to fetch" };
const PEDIDO = { itens: [{ uid: "u1", qty: 1 }], destino: { id: "b" }, senha: "1234", chave: "k1" };

let app;
const naTela = (id) => app.current.pending.find((p) => p.id === id);
const resposta = (valor) => banco.current.setRpcResult("transferir_itens_comanda", { data: valor, error: null });
const recusa = (error) => banco.current.setRpcError("transferir_itens_comanda", error);
/** O que a releitura encontra: as comandas pedidas, e `marcadas`, as que têm a marca desta tentativa. */
const releitura = (comandas, marcadas = []) => {
  let leitura = 0;
  banco.current.setTableHandler("pending", ({ method }) => (method === "select" ? { data: leitura++ % 2 === 0 ? comandas : marcadas, error: null } : undefined));
};
const transferir = async (pedido = PEDIDO) => {
  let resultado;
  await act(async () => { resultado = await app.current.transferirItens(naTela("a"), pedido); });
  return resultado;
};

beforeEach(async () => {
  vi.clearAllMocks();
  window.localStorage.clear();
  storageFilaOffline.removeItem?.(CHAVE_FILA_PENDING);
  banco.current.reset();
  app = { current: null };
  function Sonda() { app.current = useContextoCompleto(); return null; }
  render(<AppProvider><Sonda /></AppProvider>);
  await act(async () => {
    await app.current.addPending(linha("a", "5", [CERVEJA, BATATA], 68.3));
    await app.current.addPending(linha("b", "6", [], 0));
  });
  banco.current.calls.length = 0;
  vi.mocked(emitirEvento).mockClear();
});

describe("transferir pela função do banco", () => {
  it("manda os itens, o destino, a senha, a chave e quem segura a comanda neste aparelho", async () => {
    resposta({ transferido: true, ja_feita: false, autorizado_por: "Gil", origem: linha("a", "5", [], 0), destino: linha("b", "6", [], 0) });
    await transferir();
    const [{ args }] = banco.current.calls.filter((c) => c.rpc === "transferir_itens_comanda");
    expect(args[0]).toMatchObject({ p_origem_id: "a", p_itens: [{ uid: "u1", qty: 1 }], p_destino_id: "b", p_destino_nome: null, p_senha: "1234", p_transferencia: "k1" });
    expect(args[0].p_aparelho).toMatch(/\.ap-/);
  });

  it("a tela mostra as duas comandas como o banco as deixou, sem esperar o tempo real nem gravar mais nada", async () => {
    resposta({ transferido: true, ja_feita: false, autorizado_por: "Gil", origem: linha("a", "5", [{ ...CERVEJA, qty: 2 }, BATATA], 52.2), destino: linha("b", "6", [{ ...CERVEJA, uid: "n", qty: 1 }], 16.1) });
    const { error, autorizadoPor, destino } = await transferir();
    expect(error).toBeNull();
    expect(autorizadoPor).toBe("Gil");
    expect(destino.comanda).toBe("6");
    expect(naTela("a")).toMatchObject({ total: 52.2, items: [{ uid: "u1", qty: 2 }, { uid: "u2" }] });
    expect(naTela("b")).toMatchObject({ total: 16.1, items: [{ uid: "n" }] });
    expect(banco.current.calls.filter((c) => c.table === "pending")).toEqual([]);
  });

  it("a origem que ficou sem item sai da tela, e a comanda nova entra, com o registro de comanda aberta", async () => {
    resposta({ transferido: true, ja_feita: false, autorizado_por: "Gil", origem: null, destino: linha("nova", "99", [CERVEJA, BATATA], 68.3) });
    const { origemSaiu } = await transferir({ ...PEDIDO, destino: { nome: "99" } });
    expect(origemSaiu).toBe(true);
    expect(naTela("a")).toBeUndefined();
    expect(naTela("nova")).toMatchObject({ comanda: "99", total: 68.3 });
    expect(emitirEvento).toHaveBeenCalledWith("pedido.aberto", "pedidos", expect.objectContaining({ pedido_id: "nova", comanda: "99" }), expect.anything());
  });

  it("a senha errada volta no código da senha, e nada muda", async () => {
    resposta({ transferido: false, recusa: "senha_incorreta" });
    expect(await transferir()).toEqual({ error: { code: "senha_incorreta", message: SENHA_RECUSADA_AO_TRANSFERIR } });
    resposta({ transferido: false, recusa: "senha_necessaria" });
    expect(await transferir()).toEqual({ error: { code: "senha_necessaria", message: FALTA_A_SENHA_PARA_TRANSFERIR } });
    expect(naTela("a").total).toBe(68.3);
  });

  it("o item que mudou em outro aparelho: a comanda é relida, para a folha mostrar como ela está", async () => {
    recusa({ code: "GMC03", message: "Um dos itens já saiu ou mudou em outro aparelho." });
    releitura([linha("a", "5", [BATATA], 20), linha("b", "6", [], 0)]);
    const { error } = await transferir();
    expect(error.code).toBe("item_mudou");
    expect(naTela("a").items).toEqual([BATATA]);
  });

  it("a comanda de destino que fechou sai da tela", async () => {
    recusa({ code: "P0002", message: "A comanda de destino não está mais aberta." });
    releitura([linha("a", "5", [CERVEJA, BATATA], 68.3)]);
    expect((await transferir()).error.code).toBe("destino_fechado");
    expect(naTela("b")).toBeUndefined();
    expect(naTela("a")).toBeDefined();
  });

  // A primeira resposta demorou, a pessoa tentou de novo, e a comanda de destino já fechou nesse meio tempo.
  it("a recusa de uma tentativa que já tinha acontecido vira o que ela é: aconteceu", async () => {
    recusa({ code: "GMC03", message: "Um dos itens já saiu ou mudou em outro aparelho." });
    const depois = linha("b", "6", [{ ...CERVEJA, uid: "n", transferencias: ["k1"] }], 48.3);
    releitura([linha("a", "5", [BATATA], 20), depois], [depois]);
    expect((await transferir()).error).toBeNull();
  });

  it("a mesma tentativa que o banco já tinha feito volta marcada, para a tela não contar os itens de agora", async () => {
    resposta({ transferido: true, ja_feita: true, autorizado_por: null, origem: linha("a", "5", [BATATA], 20), destino: linha("b", "6", [CERVEJA], 48.3) });
    expect((await transferir()).jaFeita).toBe(true);
    expect(emitirEvento).not.toHaveBeenCalled();
  });

  // O destino era uma comanda nova e já foi paga: quem diz que aconteceu é a origem.
  it("com o destino já pago, a mesma tentativa volta como feita, sem reler nem transferir de novo", async () => {
    resposta({ transferido: true, ja_feita: true, autorizado_por: null, origem: linha("a", "5", [BATATA], 20), destino: null });
    expect(await transferir({ ...PEDIDO, destino: { nome: "77" } })).toEqual({ error: null, destino: null, origemSaiu: false, autorizadoPor: null, jaFeita: true });
    expect(naTela("a").items).toEqual([BATATA]);
    expect(emitirEvento).not.toHaveBeenCalled();
    expect(banco.current.calls.filter((c) => c.table === "pending")).toEqual([]);
  });

  it("a falha que ninguém explica é registrada, e a frase diz que nada mudou", async () => {
    recusa({ code: "XX000", message: "deu ruim" });
    const { error } = await transferir();
    expect(error).toEqual({ code: "falha", message: "Não foi possível transferir. Nada mudou, tente de novo." });
    expect(reportarFalha).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ acao: "transferirItens" }));
  });

  it("o banco sem a função diz que ainda não está disponível, e não tenta de outro jeito", async () => {
    recusa({ code: "PGRST202", message: "Could not find the function" });
    expect((await transferir()).error.code).toBe("indisponivel");
    expect(banco.current.calls.filter((c) => c.table === "pending")).toEqual([]);
  });
});

// Ajuste 1 da revisão: a Frente de Caixa com a lista atrasada. O banco corrige a quantidade pelo que ela não
// viu, e para isso a tela diz quais transferências cada linha já mostrava.
describe("lançar depois de uma transferência", () => {
  const MARCADA = { ...CERVEJA, qty: 2, transferencias: ["k1"] };

  it("a lista vai com as transferências que a tela já mostrava, com internet e na fila", async () => {
    banco.current.setRpcResult("gravar_itens_comanda", { data: { items: [], total: 0, houve_mescla: false }, error: null });
    await act(async () => { await app.current.updatePending("a", { items: [BATATA], total: 20 }, { baseItems: [MARCADA, BATATA] }); });
    const chamada = banco.current.calls.find((c) => c.rpc === "gravar_itens_comanda");
    expect(chamada.args[0].p_base_uids).toEqual(["u1", "u2", "u1#k1"]);

    banco.current.setRpcError("gravar_itens_comanda", SEM_REDE);
    await act(async () => { await app.current.updatePending("a", { items: [BATATA], total: 20 }, { baseItems: [MARCADA, BATATA] }); });
    const [op] = JSON.parse(storageFilaOffline.getItem(CHAVE_FILA_PENDING));
    expect(op).toMatchObject({ tipo: "update_itens", baseUids: ["u1", "u2", "u1#k1"] });
  });

  // A origem que a Frente de Caixa esvaziou com a lista atrasada recebeu um item no meio tempo.
  it("tirar a comanda dizendo o que se conhecia dela deixa na tela o que sobrou", async () => {
    banco.current.setRpcResult("excluir_comanda_conferida", { data: { saiu: false, comanda: linha("a", "5", [BATATA], 20) }, error: null });
    let r;
    await act(async () => { r = await app.current.removePending("a", { linhas: [CERVEJA] }); });
    expect(r).toEqual({ error: null });
    expect(naTela("a")).toMatchObject({ items: [BATATA], total: 20 });
    const { args } = banco.current.calls.find((c) => c.rpc === "excluir_comanda_conferida");
    expect(args[0]).toMatchObject({ p_id: "a", p_linhas: [{ uid: "u1", name: "Cerveja", price: 16.1, qty: 3 }] });
    expect(banco.current.calls.some((c) => c.table === "pending" && c.method === "delete")).toBe(false);
  });
});

describe("a resposta que se perdeu no caminho", () => {
  const mandou = () => banco.current.calls.filter((c) => c.rpc === "transferir_itens_comanda").length;

  it("se o banco transferiu, a tela relê as comandas e diz que foi, sem mandar de novo", async () => {
    recusa(SEM_REDE);
    const depois = linha("b", "6", [{ ...CERVEJA, uid: "n", qty: 1, transferencias: ["k1"] }], 16.1);
    const origem = linha("a", "5", [{ ...CERVEJA, qty: 2, transferencias: ["k1"] }, BATATA], 52.2);
    releitura([origem, depois], [origem, depois]);
    const { error, destino, origemSaiu } = await transferir();
    expect(error).toBeNull();
    expect(destino.id).toBe("b");
    expect(origemSaiu).toBe(false);
    expect(naTela("a").total).toBe(52.2);
    expect(naTela("b").total).toBe(16.1);
    expect(mandou()).toBe(1);
  });

  it("se só a origem tem a marca, a transferência aconteceu, e o destino já saiu das abertas", async () => {
    recusa(SEM_REDE);
    const origem = linha("a", "5", [BATATA], 20);
    releitura([origem], [origem]);
    const r = await transferir({ ...PEDIDO, destino: { nome: "77" } });
    expect(r).toMatchObject({ error: null, destino: null, origemSaiu: false });
    expect(naTela("a").items).toEqual([BATATA]);
  });

  it("também quando a origem já saiu e a comanda nova já nasceu", async () => {
    recusa(SEM_REDE);
    const nova = linha("nova", "99", [{ ...CERVEJA, transferencias: ["k1"] }], 48.3);
    releitura([], [nova]);
    const { error, origemSaiu } = await transferir({ ...PEDIDO, destino: { nome: "99" } });
    expect(error).toBeNull();
    expect(origemSaiu).toBe(true);
    expect(naTela("a")).toBeUndefined();
    expect(naTela("nova").comanda).toBe("99");
  });

  it("se não transferiu, diz que nada mudou, e pode tentar de novo", async () => {
    recusa(SEM_REDE);
    releitura([linha("a", "5", [CERVEJA, BATATA], 68.3), linha("b", "6", [], 0)], []);
    expect((await transferir()).error).toEqual({ code: "nao_transferiu", message: TRANSFERENCIA_NAO_ACONTECEU });
    expect(naTela("a").total).toBe(68.3);
  });

  it("sem internet para conferir, não promete nada e não põe na fila; conferir depois resolve", async () => {
    recusa(SEM_REDE);
    banco.current.setTableError("pending", SEM_REDE);
    expect((await transferir()).error).toEqual({ code: "sem_confirmacao", message: TRANSFERENCIA_SEM_CONFIRMACAO });
    expect(JSON.parse(storageFilaOffline.getItem(CHAVE_FILA_PENDING) ?? "[]")).toEqual([]);

    const depois = linha("b", "6", [{ ...CERVEJA, uid: "n", qty: 1, transferencias: ["k1"] }], 16.1);
    releitura([linha("a", "5", [{ ...CERVEJA, qty: 2 }, BATATA], 52.2), depois], [depois]);
    let conferida;
    await act(async () => { conferida = await app.current.conferirTransferencia(naTela("a"), PEDIDO); });
    expect(conferida.error).toBeNull();
    expect(mandou()).toBe(1);
  });

  // Com o login vencido ou a mensalidade bloqueada, o banco devolve vazio sem erro.
  it("a releitura vazia não prova nada: as comandas não somem da tela", async () => {
    recusa(SEM_REDE);
    releitura([], []);
    // `leituraVazia`: o banco respondeu, e quem espera a resposta sabe que não foi a internet.
    expect((await transferir()).error).toEqual({ code: "sem_confirmacao", message: TRANSFERENCIA_SEM_CONFIRMACAO, leituraVazia: true });
    expect(naTela("a")).toBeDefined();
    expect(naTela("b")).toBeDefined();
  });
});
