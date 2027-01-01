import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});

import {
  apagarComanda, excluirComanda, excluirComandaConferida, reenviarItensComanda, aoSobrarComanda, COMANDA_NAO_APAGADA, buscarComandaAbertaPorNumero, gravarItensComanda,
  soltarOQueEsperaOCaixa, MOTIVO_ESPERA_O_CAIXA, enviarOpsDaComanda,
  transferirItensNoBanco, bancoTransfereItens, relerDepoisDaTransferencia,
} from "./comandas";
import { drenarFila } from "@/lib/offline/fila";
import { filaOffline } from "@/lib/offline/filaApp";
import { isErroDeRede } from "@/lib/offline/rede";

beforeEach(() => {
  mockSupabase.current.calls.splice(0);
  mockSupabase.current.setTableHandler("pending", () => undefined);
  mockSupabase.current.setTableError("pending", null);
});

// Rodada 220 (E-3 do raio-x do Jarvas): o DELETE de uma comanda que não está no
// banco (a do quadrado vazio, que só existe na tela, a que outro aparelho já
// tirou, ou a barrada pela regra da mensalidade) volta sem erro e sem linha.
// Sem conferir, quem chamava registrava um cancelamento que não aconteceu.
describe("apagarComanda confere se a comanda saiu do banco", () => {
  it("pede de volta o id da linha apagada", async () => {
    mockSupabase.current.setTableResult("pending", { data: [{ id: "c1" }], error: null });

    await apagarComanda("c1");

    const chamadas = mockSupabase.current.calls.filter((c) => c.table === "pending");
    expect(chamadas.map((c) => c.method)).toEqual(["delete", "eq", "select"]);
    expect(chamadas[1].args).toEqual(["id", "c1"]);
    expect(chamadas[2].args).toEqual(["id"]);
  });

  it("quando a comanda saiu, volta sem erro", async () => {
    mockSupabase.current.setTableResult("pending", { data: [{ id: "c1" }], error: null });

    const { error } = await apagarComanda("c1");

    expect(error).toBeNull();
  });

  it("quando nenhuma linha saiu, volta com erro próprio, e não como se tivesse apagado", async () => {
    mockSupabase.current.setTableResult("pending", { data: [], error: null });

    const { error } = await apagarComanda("nao-existe");

    expect(error).toMatchObject({ code: COMANDA_NAO_APAGADA });
    expect(error.message).toMatch(/não saiu/);
  });

  it("a recusa do banco passa como veio", async () => {
    const recusa = { code: "42501", message: "permission denied for table pending" };
    mockSupabase.current.setTableError("pending", recusa);

    const { error } = await apagarComanda("c1");

    expect(error).toBe(recusa);
  });

  it("a falha de rede passa como veio, para a fila sem internet continuar decidindo", async () => {
    const rede = { message: "TypeError: Failed to fetch" };
    mockSupabase.current.setTableError("pending", rede);

    const { error } = await apagarComanda("c1");

    expect(error).toBe(rede);
  });
});

// Integração das rodadas 330 a 336 (27/12/2026, resíduo 6 da rodada 335): o PDV e
// o celular conferem, antes de gravar a comanda nova, se outro aparelho já abriu
// o mesmo número, e mandam os itens para ela. O espelho do pedido do delivery
// (id `dlv_`, autor `delivery`, sem garçom) se chama "Delivery <n>" ou "Retirada
// <n>", e a comanda digitada no salão com esse nome era achada nele: o banco
// recusa mudar os itens do espelho (20270513), e o pedido ficava preso.
describe("buscarComandaAbertaPorNumero pula o espelho do delivery", () => {
  const espelho = { id: "dlv_7f1c", comanda: "Delivery 12", status: "open", created_by: "delivery", garcom: null };
  const doSalao = { id: "c-uuid", comanda: "Delivery 12", status: "open", created_by: "ana", garcom: "Ana" };

  it("com o espelho e a comanda do salão de mesmo nome, devolve a do salão", async () => {
    mockSupabase.current.setTableResult("pending", { data: [espelho, doSalao], error: null });

    const { data, error } = await buscarComandaAbertaPorNumero("Delivery 12");

    expect(error).toBeNull();
    expect(data).toEqual(doSalao);
    const chamadas = mockSupabase.current.calls.filter((c) => c.table === "pending");
    expect(chamadas.find((c) => c.method === "eq").args).toEqual(["comanda", "Delivery 12"]);
    expect(chamadas.find((c) => c.method === "neq").args).toEqual(["status", "closed"]);
  });

  it("só com o espelho, não acha nada: a comanda nova é do salão", async () => {
    mockSupabase.current.setTableResult("pending", { data: [espelho], error: null });

    const { data, error } = await buscarComandaAbertaPorNumero("Delivery 12");

    expect(data).toBeNull();
    expect(error).toBeNull();
  });

  it("a comanda do salão aberta pelo login delivery, com id comum, continua achada; o erro passa como veio", async () => {
    const doLoginDelivery = { ...doSalao, created_by: "delivery", garcom: "Beto" };
    mockSupabase.current.setTableResult("pending", { data: [doLoginDelivery], error: null });
    expect((await buscarComandaAbertaPorNumero("Delivery 12")).data).toEqual(doLoginDelivery);

    const falha = { code: "PGRST000", message: "falhou" };
    mockSupabase.current.setTableError("pending", falha);
    const r = await buscarComandaAbertaPorNumero("5");
    expect(r.error).toBe(falha);
    expect(r.data).toBeNull();
  });
});

// Rodada 342: a operação que o caixa fez sem internet e outro login está mandando. O banco recusa ao garçom
// apagar comanda e tirar item (GMC09, migration 20270521), e a fila descarta de vez o que não é falha de
// rede. Marcada, ela fica parada na fila até entrar quem possa gravar, e as de trás seguem.
describe("o que só o caixa pode fazer espera na fila, em vez de ser descartado", () => {
  const RECUSA = { code: "GMC09", message: "O garçom não apaga comanda com item lançado.", details: null, hint: null };
  const PARADA = { ...RECUSA, guardarNaFila: true, motivoGuardada: MOTIVO_ESPERA_O_CAIXA };
  beforeEach(() => { filaOffline.limpar(); });

  it("apagar a comanda e gravar os itens voltam marcados para continuar na fila", async () => {
    mockSupabase.current.setTableError("pending", RECUSA);
    expect((await apagarComanda("c1")).error).toEqual(PARADA);

    mockSupabase.current.rpc.mockResolvedValueOnce({ data: null, error: RECUSA });
    expect((await gravarItensComanda({ id: "c1", items: [], baseUids: ["u1"], total: 0 })).error).toEqual(PARADA);
  });

  // O caixa cobrou sem internet, saiu, e um garçom entrou no mesmo aparelho: a comanda paga não pode voltar
  // a ficar aberta para sempre. A exclusão espera o caixa, e o que está atrás dela na fila sobe.
  it("no reenvio da fila, a exclusão fica guardada até o caixa entrar, e o resto sobe", async () => {
    filaOffline.enfileirar({ tipo: "delete", id: "paga", __tenant: "loja-a" });
    filaOffline.enfileirar({ tipo: "delete", id: "vazia", __tenant: "loja-a" });
    let quem = "garcom";
    const foramAoBanco = [];
    mockSupabase.current.setTableHandler("pending", () => {
      const id = mockSupabase.current.calls.findLast((c) => c.method === "eq").args[1];
      foramAoBanco.push(id);
      return quem === "garcom" && id === "paga" ? { data: null, error: RECUSA } : { data: [{ id }], error: null };
    });
    const passada = () => drenarFila({ fila: filaOffline, executar: excluirComanda, isErroDeRede, tenantAtual: "loja-a" });
    expect(await passada()).toMatchObject({ enviadas: 1, falhas: [], restantes: 1 });
    expect(filaOffline.listar().map((op) => op.id)).toEqual(["paga"]);

    // Parada: não vai ao banco de novo a cada minuto enquanto o garçom está no aparelho.
    foramAoBanco.splice(0);
    expect(await passada()).toMatchObject({ enviadas: 0, falhas: [], restantes: 1 });
    expect(foramAoBanco).toEqual([]);

    quem = "caixa";
    soltarOQueEsperaOCaixa("loja-a");
    expect(await passada()).toMatchObject({ enviadas: 1, falhas: [], restantes: 0 });
  });

  it("quem entra só solta o que é do estabelecimento dele, e só o que esperava o caixa", () => {
    filaOffline.enfileirar({ tipo: "delete", id: "minha", __tenant: "loja-a", retida: { motivo: MOTIVO_ESPERA_O_CAIXA } });
    filaOffline.enfileirar({ tipo: "delete", id: "de-outra-loja", __tenant: "loja-b", retida: { motivo: MOTIVO_ESPERA_O_CAIXA } });
    filaOffline.enfileirar({ tipo: "insert_venda", id: "com-desconto", __tenant: "loja-a", retida: { motivo: "desconto_sem_autorizacao" } });
    const paradas = () => filaOffline.listar().filter((op) => op.retida).map((op) => op.id);
    soltarOQueEsperaOCaixa(null);
    expect(paradas()).toEqual(["minha", "de-outra-loja", "com-desconto"]);
    soltarOQueEsperaOCaixa("loja-a");
    expect(paradas()).toEqual(["de-outra-loja", "com-desconto"]);
  });

  // Rodada 348: a que volta a valer sobe antes, e a lista do que foi lançado depois dela parte da comanda com ela já feita.
  it("a solta muda o que foi lançado depois dela na mesma comanda, e não na outra", () => {
    const [CERVEJA, BATATA, SUCO] = [["u1", 3], ["u2", 1], ["s1", 1]].map(([uid, qty]) => ({ uid, name: uid, price: 1, qty }));
    const gravacao = (id, items, mais) => filaOffline.enfileirar({ tipo: "update_itens", id, __tenant: "loja-a", items, baseUids: ["u1", "u2"], base: [CERVEJA, BATATA], total: null, ...mais });
    gravacao("c5", [{ ...CERVEJA, qty: 2 }], { retida: { motivo: MOTIVO_ESPERA_O_CAIXA } });
    gravacao("c5", [CERVEJA, BATATA, SUCO]);
    gravacao("c6", [CERVEJA, BATATA, SUCO]);
    soltarOQueEsperaOCaixa("loja-a");
    expect(filaOffline.listar().map(({ items, baseUids }) => [items.map(({ uid, qty }) => `${uid}×${qty}`).join(" "), baseUids.join(" ")]))
      .toEqual([["u1×2", "u1 u2"], ["u1×2 s1×1", "u1"], ["u1×3 u2×1 s1×1", "u1 u2"]]);
  });

  it("e qualquer outra recusa segue como veio", async () => {
    const outra = { code: "42501", message: "permission denied" };
    mockSupabase.current.rpc.mockResolvedValueOnce({ data: null, error: outra });
    expect((await gravarItensComanda({ id: "c1", items: [], baseUids: [], total: 0 })).error).toBe(outra);
  });
});

// Ajuste 1 da revisão da rodada 342: a exclusão que esperou na fila pode levar horas para subir, e até lá a
// comanda paga aparece aberta. Só sai o que o aparelho conhecia dela quando a tirou da tela.
describe("a exclusão que esperou na fila não leva o que entrou depois", () => {
  const LINHAS = [{ uid: "u1", name: "Cerveja", price: 16.1, qty: 3 }];
  const responder = (data, error = null) => mockSupabase.current.rpc.mockResolvedValueOnce({ data, error });
  const naFila = (mais = {}) => {
    filaOffline.limpar();
    filaOffline.enfileirar({ tipo: "delete", id: "c1", __tenant: "loja-a", linhas: LINHAS, ...mais });
    return filaOffline.listar()[0];
  };
  const apagouDireto = () => mockSupabase.current.calls.some((c) => c.table === "pending" && c.method === "delete");
  beforeEach(() => { filaOffline.limpar(); mockSupabase.current.rpc.mockClear(); });

  it("o reenvio manda as linhas guardadas na operação e a chave dela", async () => {
    const op = naFila();
    responder({ saiu: true, comanda: null });
    expect((await excluirComanda(op)).error).toBeNull();
    expect(mockSupabase.current.rpc).toHaveBeenCalledWith("excluir_comanda_conferida", { p_id: "c1", p_linhas: LINHAS, p_chave: op.uid });
    expect(apagouDireto()).toBe(false);
  });

  it("o que sobrou na comanda é avisado, com o estabelecimento da operação, e a operação sai da fila", async () => {
    const op = naFila();
    const sobra = { id: "c1", comanda: "5", items: [{ uid: "p1", name: "Picanha", price: 120, qty: 1 }], total: 120 };
    const avisos = [];
    const parar = aoSobrarComanda((aviso) => avisos.push(aviso));
    responder({ saiu: false, comanda: sobra });
    expect(await excluirComanda(op)).toEqual({ data: [], error: null, sobrou: sobra });
    expect(avisos).toEqual([{ comanda: sobra, tenant: "loja-a" }]);
    parar();
    responder({ saiu: false, comanda: sobra });
    await excluirComanda(op);
    expect(avisos).toHaveLength(1);
  });

  it("a que já não estava aberta volta com o erro de sempre, e a recusa ao garçom espera na fila", async () => {
    const op = naFila();
    responder({ saiu: false, comanda: null });
    expect((await excluirComanda(op)).error).toMatchObject({ code: COMANDA_NAO_APAGADA });
    responder(null, { code: "GMC09", message: "O garçom não apaga comanda com item lançado." });
    expect((await excluirComanda(op)).error).toMatchObject({ code: "GMC09", guardarNaFila: true });
    const rede = { message: "TypeError: Failed to fetch" };
    responder(null, rede);
    expect((await excluirComanda(op)).error).toBe(rede);
    expect(apagouDireto()).toBe(false);
  });

  // Ajuste 2 da revisão. O reenvio só tira da fila no fim da passada, e a segunda exclusão da mesma comanda
  // subia com as linhas e a chave da primeira: o banco dizia que já tinha acontecido, e nada saía.
  it("com duas exclusões da mesma comanda na fila, cada uma sobe com as linhas e a chave dela", async () => {
    filaOffline.limpar();
    const PICANHA = { uid: "p1", name: "Picanha", price: 120, qty: 1 };
    filaOffline.enfileirar({ tipo: "delete", id: "c1", __tenant: "loja-a", linhas: LINHAS });
    filaOffline.enfileirar({ tipo: "delete", id: "c1", __tenant: "loja-a", linhas: [...LINHAS, PICANHA] });
    const [primeira, segunda] = filaOffline.listar();
    const avisos = [];
    const parar = aoSobrarComanda((aviso) => avisos.push(aviso));
    // A internet cai na primeira passada, antes da resposta: nada foi respondido, e a primeira vai de novo.
    responder(null, { message: "TypeError: Failed to fetch" });
    const passada = () => drenarFila({ fila: filaOffline, executar: excluirComanda, isErroDeRede, tenantAtual: "loja-a" });
    expect(await passada()).toMatchObject({ enviadas: 0, restantes: 2 });
    responder({ saiu: false, comanda: { id: "c1", items: [PICANHA], total: 120 } });
    responder({ saiu: true, comanda: null });
    expect(await passada()).toMatchObject({ enviadas: 2, falhas: [], restantes: 0 });
    expect(mockSupabase.current.rpc.mock.calls.map(([, args]) => [args.p_chave, args.p_linhas.length]))
      .toEqual([[primeira.uid, 1], [primeira.uid, 1], [segunda.uid, 2]]);
    // O que sobrou da primeira a segunda já cobrou: a comanda não volta para a tela.
    expect(avisos).toEqual([]);
    parar();
  });

  it("o banco sem a função apaga como antes, e a operação guardada por uma versão antiga também", async () => {
    mockSupabase.current.setTableResult("pending", { data: [{ id: "c1" }], error: null });
    responder(null, { code: "PGRST202", message: "Could not find the function" });
    expect((await excluirComanda(naFila())).error).toBeNull();
    expect(apagouDireto()).toBe(true);

    mockSupabase.current.rpc.mockClear();
    expect((await excluirComanda(naFila({ linhas: undefined }))).error).toBeNull();
    expect(mockSupabase.current.rpc).not.toHaveBeenCalled();
  });

  // Ajuste 3 (R-3). Sem a trava entre abas do navegador, duas abas drenam a mesma fila. A passada desta leu a
  // exclusão solta, e a outra aba a marcou como parada no meio: a busca pulava a parada, não achava nenhuma, e o
  // DELETE direto levava a comanda inteira, com o que tinha sido lançado depois da conta.
  it("a que outra aba marcou como parada no meio da passada continua levando só o que ela conhecia", async () => {
    const op = naFila();
    filaOffline.atualizarPorUid(op.uid, { retida: { motivo: MOTIVO_ESPERA_O_CAIXA } });
    responder({ saiu: true, comanda: null });
    expect((await excluirComanda(op)).error).toBeNull();
    expect(mockSupabase.current.rpc).toHaveBeenCalledWith("excluir_comanda_conferida", { p_id: "c1", p_linhas: LINHAS, p_chave: op.uid });
    expect(apagouDireto()).toBe(false);
  });

  it.each([["com as linhas", {}], ["de uma versão antiga, sem elas", { linhas: undefined }]])("a que outra aba já mandou e tirou da fila não apaga nada: %s", async (_caso, mais) => {
    const op = naFila(mais);
    filaOffline.limpar();
    // Outra exclusão da mesma comanda, que ainda está na fila, não é ela.
    filaOffline.enfileirar({ tipo: "delete", id: "c1", __tenant: "loja-a" });
    expect(await excluirComanda(op)).toEqual({ data: [], error: null });
    expect(mockSupabase.current.rpc).not.toHaveBeenCalled();
    expect(apagouDireto()).toBe(false);
  });

  it("com internet, quem sabe o que conhecia da comanda também só leva isso", async () => {
    responder({ saiu: true, comanda: null });
    expect((await excluirComandaConferida("c9", { linhas: [], chave: "k" })).error).toBeNull();
    expect(mockSupabase.current.rpc).toHaveBeenCalledWith("excluir_comanda_conferida", { p_id: "c9", p_linhas: [], p_chave: "k" });
  });
});

// Ajuste 3 (R-1): a gravação que esperou o caixa é refeita sobre a comanda de agora. A regra está em
// gravacaoQueEsperou.test.js; aqui, quando ela vale, e a resposta que se perde no caminho.
describe("a gravação de itens no reenvio da fila", () => {
  const CERVEJA = { uid: "u1", name: "Cerveja", price: 16, qty: 3 };
  const BATATA = { uid: "u2", name: "Batata", price: 20, qty: 1 };
  const SEM_REDE = { message: "TypeError: Failed to fetch" };
  const linha = ({ uid, name, price, qty }) => ({ uid, name, price, qty });
  /** O caixa levou a Batata inteira e uma Cerveja. */
  const naFila = (mais = {}) => {
    filaOffline.enfileirar({
      tipo: "update_itens", id: "c5", items: [{ ...CERVEJA, qty: 2 }], baseUids: ["u1", "u2"], base: [CERVEJA, BATATA].map(linha), total: 32, resto: {}, __tenant: "loja-a", ...mais,
    });
    return filaOffline.listar()[0];
  };
  const noBanco = (items) => mockSupabase.current.setTableResult("pending", { data: { items }, error: null });
  const mandou = () => mockSupabase.current.rpc.mock.calls.map(([, { p_items, p_base_uids, p_total }]) => [p_items.map((i) => `${i.name}×${i.qty}`).join(" | "), p_base_uids, p_total]);
  const leu = () => mockSupabase.current.calls.filter((c) => c.table === "pending" && c.method === "select").length;
  const reenviar = () => reenviarItensComanda(filaOffline.listar()[0]);
  const esperou = (vezes = 1) => ({ guardadaPorMotivo: { [MOTIVO_ESPERA_O_CAIXA]: vezes } });
  beforeEach(() => {
    filaOffline.limpar(); mockSupabase.current.rpc.mockClear(); noBanco([{ ...CERVEJA, qty: 5 }, BATATA]);
    // A comanda está aberta: o banco devolve a lista gravada. O nulo é a que já fechou (rodada 348).
    mockSupabase.current.setRpcResult("gravar_itens_comanda", { data: { items: [], total: null, houve_mescla: false }, error: null });
  });

  it("a que nunca esperou vai como foi guardada, sem ler nada antes", async () => {
    naFila();
    expect((await reenviar()).error).toBeNull();
    expect(mandou()).toEqual([["Cerveja×2", ["u1", "u2"], 32]]);
    expect(leu()).toBe(0);
  });

  it("a que esperou tira só o que ela tirou da comanda de agora", async () => {
    naFila(esperou());
    expect((await reenviar()).error).toBeNull();
    expect(mandou()).toEqual([["Cerveja×4", ["u1", "u2"], 64]]);
  });

  it("a resposta que se perde não tira de novo: a segunda vez manda a mesma lista", async () => {
    naFila(esperou());
    mockSupabase.current.rpc.mockResolvedValueOnce({ data: null, error: SEM_REDE });
    expect((await reenviar()).error).toBe(SEM_REDE);
    // O banco gravou, e a resposta é que não chegou.
    noBanco([{ ...CERVEJA, qty: 4 }]);
    expect((await reenviar()).error).toBeNull();
    expect(mandou()).toEqual([["Cerveja×4", ["u1", "u2"], 64], ["Cerveja×4", ["u1", "u2"], 64]]);
    expect(leu()).toBe(1);
  });

  it("recusada outra vez, espera de novo, e é refeita sobre a comanda de quando subir", async () => {
    const { uid } = naFila(esperou());
    mockSupabase.current.rpc.mockResolvedValueOnce({ data: null, error: { code: "GMC09", message: "O garçom não tira" } });
    expect((await reenviar()).error).toMatchObject({ guardarNaFila: true });
    filaOffline.atualizarPorUid(uid, esperou(2));
    noBanco([{ ...CERVEJA, qty: 7 }, BATATA]);
    expect((await reenviar()).error).toBeNull();
    expect(mandou()[1]).toEqual(["Cerveja×6", ["u1", "u2"], 96]);
  });

  it("sem conseguir ler a comanda, espera a próxima passada, sem mandar a lista velha", async () => {
    naFila(esperou());
    mockSupabase.current.setTableResult("pending", { data: null, error: SEM_REDE });
    expect((await reenviar()).error).toBe(SEM_REDE);
    expect(mandou()).toEqual([]);
  });

  it("a mesa mudada junto vai depois dos itens, como sempre foi", async () => {
    naFila({ ...esperou(), resto: { mesa: "4", tenant_id: "outra" } });
    await reenviar();
    const { args } = mockSupabase.current.calls.find((c) => c.table === "pending" && c.method === "update");
    expect(args[0]).toEqual({ mesa: "4", updated_at: expect.any(String) });
  });
});

describe("transferir itens pela função do banco (rodada 342)", () => {
  it("manda a origem, os itens, o destino, a senha, o aparelho e a chave da tentativa", async () => {
    mockSupabase.current.rpc.mockResolvedValueOnce({ data: { transferido: true }, error: null });
    await transferirItensNoBanco("a", { itens: [{ uid: "u1", qty: 2 }], destino: { id: "b" }, senha: "1234", aparelho: "ana.ap-1", chave: "k1" });
    expect(mockSupabase.current.rpc).toHaveBeenLastCalledWith("transferir_itens_comanda", {
      p_origem_id: "a", p_itens: [{ uid: "u1", qty: 2 }], p_destino_id: "b", p_destino_nome: null, p_senha: "1234", p_aparelho: "ana.ap-1", p_transferencia: "k1",
    });
    await transferirItensNoBanco("a", { itens: [], destino: { nome: "99" }, aparelho: "ana.ap-1", chave: "k2" });
    expect(mockSupabase.current.rpc.mock.lastCall[1]).toMatchObject({ p_destino_id: null, p_destino_nome: "99", p_senha: null });
  });

  it("o banco sem a migration é reconhecido pela coluna, sem chamar a função", async () => {
    mockSupabase.current.setTableResult("pending", { data: [], error: null });
    expect(await bancoTransfereItens()).toBe(true);
    mockSupabase.current.setTableError("pending", { code: "42703", message: "column pending.itens_transferidos does not exist" });
    expect(await bancoTransfereItens()).toBe(false);
    // Sem resposta não dá para saber.
    mockSupabase.current.setTableError("pending", { message: "TypeError: Failed to fetch" });
    expect(await bancoTransfereItens()).toBeNull();
  });

  it("a releitura busca as comandas pelos ids e a que tem a marca da tentativa", async () => {
    mockSupabase.current.setTableResult("pending", { data: [{ id: "a" }], error: null });
    const { data, error } = await relerDepoisDaTransferencia(["a", "b"], "k1");
    expect(error).toBeNull();
    expect(data).toEqual({ comandas: [{ id: "a" }], marcadas: [{ id: "a" }] });
    const chamadas = mockSupabase.current.calls.filter((c) => c.table === "pending");
    expect(chamadas.find((c) => c.method === "in").args).toEqual(["id", ["a", "b"]]);
    expect(chamadas.find((c) => c.method === "contains").args).toEqual(["itens_transferidos", JSON.stringify([{ chave: "k1" }])]);
  });

  it("e a falha de uma das duas leituras vale para as duas", async () => {
    const rede = { message: "TypeError: Failed to fetch" };
    mockSupabase.current.setTableError("pending", rede);
    expect(await relerDepoisDaTransferencia(["a"], "k1")).toEqual({ data: null, error: rede });
  });
});

// Rodada 347: o envio de uma comanda antes do próximo pedido dela percorre a fila como a passada, e tem o mesmo cuidado.
describe("mandar o que uma comanda tem na fila", () => {
  it("a operação que mudou no caminho vai como está na fila na vez dela", async () => {
    filaOffline.limpar();
    for (const mesa of ["1", "7"]) filaOffline.enfileirar({ tipo: "update", id: "c5", changes: { mesa }, __tenant: "loja-a" });
    const segunda = filaOffline.listar()[1].uid;
    const foram = [];
    mockSupabase.current.setTableHandler("pending", ({ method, args }) => {
      if (method !== "update") return undefined;
      foram.push(args[0].mesa);
      if (foram.length === 1) filaOffline.atualizarPorUid(segunda, { changes: { mesa: "8" } });
      return undefined;
    });
    mockSupabase.current.setTableResult("pending", { data: [{ id: "c5" }], error: null });
    expect(await enviarOpsDaComanda(filaOffline.listar())).toBe(true);
    expect(foram).toEqual(["1", "8"]);
    expect(filaOffline.tamanho()).toBe(0);
  });
});
