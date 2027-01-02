// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/supabase", async () => ({ supabase: (await import("@/test/bancoDasComandas")).supabase }));

import { lerRastroDaComanda, porQueNaoGravou, semAComanda } from "./comandaQueSaiu";
import { atualizarComanda, buscarComandaAbertaPorNumero, enviarOpsDaComanda, excluirComanda, reenviarItensComanda, reenviarMudancaDaComanda } from "./comandas";
import { marcasDaTransferencia } from "@/features/comandas/regras/transferenciaNaFila";
import { drenarFila } from "@/lib/offline/fila";
import { isErroDeRede } from "@/lib/offline/rede";
import { filaOffline } from "@/lib/offline/filaApp";
import { guardarTokenDeTeste, TENANT_DE_TESTE } from "@/test/sessaoDeTeste";
import { banco, fecharEmOutroAparelho, reiniciarBanco, SEM_REDE, supabase } from "@/test/bancoDasComandas";

const PICANHA = { uid: "p1", id: 8, name: "Picanha", price: 120, qty: 1 };
const C5 = { id: "c5", comanda: "5", mesa: "3", apelido: "Ana", status: "open", items: [], total: 0 };
const lancar = (id, mais = {}) => {
  filaOffline.enfileirar({ tipo: "update_itens", id, items: [PICANHA], baseUids: [], base: [], total: 120, resto: {}, __tenant: TENANT_DE_TESTE, ...mais });
  return filaOffline.listar().at(-1);
};
const DA_REDE = { code: "XX000", message: "algo quebrou" };

beforeEach(() => {
  window.localStorage.clear();
  filaOffline.limpar();
  reiniciarBanco({ comandas: [structuredClone(C5)] });
  guardarTokenDeTeste();
});

describe("por que a gravação de agora não achou a comanda", () => {
  it("com ela aberta e a mensalidade em dia, não afirma que fechou", async () => {
    expect(await porQueNaoGravou("c5", { comanda: "5" })).toEqual({ code: "nao_gravou", message: "O sistema não gravou na comanda agora. Tente de novo." });
  });

  it("a leitura que falha volta como falhou, e a rede que cai, como rede", async () => {
    const from = vi.spyOn(supabase, "from").mockReturnValue({ select: () => ({ eq: () => Promise.resolve({ data: null, error: DA_REDE }) }) });
    expect(await porQueNaoGravou("c5")).toBe(DA_REDE);
    from.mockRestore();
    banco.online = false;
    expect(await porQueNaoGravou("c5")).toBe(SEM_REDE);
  });

  it("a mensalidade diz o que não foi gravado: o pedido, ou a mudança na comanda", async () => {
    banco.emDia = false;
    expect((await porQueNaoGravou("c5", { deItens: true })).message).toContain("o pedido não foi lançado");
    expect((await porQueNaoGravou("c5", { deItens: false })).message).toContain("nada foi gravado");
  });
});

it("no banco sem as colunas da trava, a busca pelo número acha a comanda sem elas", async () => {
  banco.falhas["ler:pending"] = { code: "42703", message: "column pending.editando_por does not exist" };
  const { data, error } = await buscarComandaAbertaPorNumero("5");
  expect([data.id, "editando_por" in data, error]).toEqual(["c5", false, null]);
  // E qualquer outra falha volta como veio.
  banco.falhas["ler:pending"] = DA_REDE;
  expect(await buscarComandaAbertaPorNumero("5")).toEqual({ data: null, error: DA_REDE });
});

describe("o rastro da comanda", () => {
  it("traz a aberta e todas as cópias dela, e nenhuma de outra com o id parecido", async () => {
    banco.arquivo = ["c5", "c5:conta", "c50"].map((id) => ({ id, comanda: "5", arquivada_em: "x", dados: { items: [] } }));
    const { aberta, copias, error } = await lerRastroDaComanda("c5");
    expect([aberta?.id, copias.map((c) => c.id), error]).toEqual(["c5", ["c5", "c5:conta"], null]);
  });
});

describe("a operação que não achou a comanda", () => {
  it("guarda de qual comanda era pelo que a própria operação sabe, e senão pelo arquivo, a cópia mais nova", async () => {
    banco.comandas = [];
    banco.arquivo = [["c5", "5", "1", "2026-12-30T10:00"], ["c5:b", "5", "9", "2026-12-30T12:00"]]
      .map(([id, comanda, mesa, arquivada_em]) => ({ id, comanda, mesa, arquivada_em, apelido: "Ana", dados: { items: [] } }));
    await semAComanda(lancar("c5"));
    await semAComanda(lancar("c5", { comanda: "5", mesa: "7", apelido: "Rui" }));
    expect(filaOffline.listar().map((o) => o.naoEntrou)).toMatchObject([
      { comanda: "5", mesa: "9", apelido: "Ana", fechadaEm: "2026-12-30T12:00", linhas: [PICANHA], naoSabe: false },
      { comanda: "5", mesa: "7", apelido: "Rui", fechadaEm: "2026-12-30T12:00" },
    ]);
  });

  it("com a comanda aberta, ou sem conseguir ler, não conclui nada e tenta de novo na próxima passada", async () => {
    expect((await semAComanda(lancar("c5"))).error).toMatchObject({ manterNaFila: true });
    const de = supabase.from;
    const from = vi.spyOn(supabase, "from").mockImplementation((tabela) => (tabela === "comandas_arquivadas"
      ? { select: () => ({ like: () => Promise.resolve({ data: null, error: DA_REDE }) }) } : de(tabela)));
    banco.comandas = [];
    expect((await semAComanda(lancar("c5"))).error).toMatchObject({ manterNaFila: true });
    from.mockRestore();
    expect(filaOffline.listar().some((o) => o.retida || o.naoEntrou)).toBe(false);
  });

  it("mandada na hora, com a comanda na tela, ela fica guardada e as seguintes vão", async () => {
    const fechada = lancar("sumida");
    const outra = lancar("c5");
    expect(await enviarOpsDaComanda([fechada, outra])).toBe(true);
    expect(filaOffline.listar().map((o) => [o.id, o.retida?.motivo])).toEqual([["sumida", "comanda_fechada"]]);
    expect(banco.comandas[0].items).toEqual([PICANHA]);
  });

  it("a mudança de mesa pede ao banco quantas linhas mudou, e a que muda alguma está cumprida", async () => {
    expect((await atualizarComanda("c5", { mesa: "9" })).count).toBe(1);
    expect(await reenviarMudancaDaComanda({ tipo: "update", id: "c5", changes: { mesa: "8", tenant_id: "outra" }, __tenant: TENANT_DE_TESTE })).toEqual({ error: null });
    expect(banco.comandas[0]).toMatchObject({ mesa: "8" });
    expect(banco.comandas[0].tenant_id).toBeUndefined();
    // Nada foi conferido a mais: a gravação deu certo.
    expect(banco.funcoes).toEqual([]);
  });
});

// Ajuste das revisões finais (seção 22 do spec). A exclusão leva do banco o cliente de quem pagou.
describe("o cliente vinculado a uma comanda com a conta paga na fila", () => {
  const SUCO = { uid: "s1", id: 9, name: "Suco", price: 9, qty: 1 };
  const naFila = (op) => { filaOffline.enfileirar({ id: "c5", __tenant: TENANT_DE_TESTE, ...op }); return filaOffline.listar().at(-1); };
  const vincular = (nome) => naFila({ tipo: "update", changes: { cliente_id: nome.toLowerCase(), cliente_nome: nome } });
  const pagar = (mais = {}) => naFila({ tipo: "delete", linhas: [{ uid: "p1", name: "Picanha", price: 120, qty: 1 }], ...mais });
  beforeEach(() => { Object.assign(banco.comandas[0], { items: [PICANHA, SUCO], total: 129 }); });

  it("o do cliente seguinte espera a conta subir, e o de quem pagou vai na frente e sai com ela", async () => {
    const [daAna, conta, doRui] = [vincular("Ana"), pagar(), vincular("Rui")];
    expect((await reenviarMudancaDaComanda(doRui)).error).toMatchObject({ manterNaFila: true });
    expect(banco.comandas[0].cliente_nome).toBeUndefined();
    expect(await reenviarMudancaDaComanda(daAna)).toEqual({ error: null });
    expect(banco.comandas[0].cliente_nome).toBe("Ana");
    await excluirComanda(conta);
    expect(banco.comandas[0]).toMatchObject({ items: [{ uid: "s1" }], cliente_nome: null });
    expect(await reenviarMudancaDaComanda(doRui)).toEqual({ error: null });
    expect(banco.comandas[0].cliente_nome).toBe("Rui");
  });

  // Parada, ela pode ficar horas ali. O que espera na fila sem estar parado impede o aparelho de reler as comandas.
  it("a conta parada à espera do caixa não o segura, nem a de outro estabelecimento", async () => {
    pagar({ retida: { motivo: "espera_o_caixa" } });
    pagar({ __tenant: "outro" });
    expect(await reenviarMudancaDaComanda(vincular("Rui"))).toEqual({ error: null });
    expect(banco.comandas[0].cliente_nome).toBe("Rui");
  });
});

// Ajuste 3 da revisão. De ponta a ponta em transferenciaQueNaoAconteceu.test.jsx.
describe("a transferência feita sem internet, no reenvio", () => {
  const passada = () => drenarFila({
    fila: filaOffline, isErroDeRede, tenantAtual: TENANT_DE_TESTE,
    executar: (op) => ({ delete: excluirComanda, update: reenviarMudancaDaComanda, update_itens: reenviarItensComanda })[op.tipo](op),
  });
  beforeEach(() => {
    banco.comandas = [{ ...C5, items: [PICANHA] }, { ...C5, id: "c6", comanda: "6", items: [] }].map((c) => structuredClone(c));
    const m = marcasDaTransferencia({ chave: "t1", de: C5, para: { id: "c6", comanda: "6" }, itens: [{ linha: PICANHA, qty: 1, naDestino: "la" }] });
    const comum = { tipo: "update_itens", total: 0, resto: {}, __tenant: TENANT_DE_TESTE };
    filaOffline.enfileirar({ ...comum, id: "c6", items: [{ ...PICANHA, uid: "la" }], baseUids: [], base: [], transferencia: m.destino });
    filaOffline.enfileirar({ ...comum, id: "c5", items: [], baseUids: ["p1"], base: [PICANHA], transferencia: m.origem });
    filaOffline.enfileirar({ tipo: "delete", id: "c5", linhas: [], __tenant: TENANT_DE_TESTE, transferencia: m.vazia });
  });

  it("os três passos sobem numa passada só, na ordem", async () => {
    await passada();
    expect(filaOffline.listar()).toEqual([]);
    expect(banco.comandas.map((c) => [c.id, c.items.map((i) => i.uid)])).toEqual([["c6", ["la"]]]);
  });

  // Ela só sai da fila no fim da passada. Se a página fecha antes disso, a seguinte não a manda outra vez por cima do que
  // outro aparelho fez depois.
  it("o que já subiu fica anotado, não vai de novo, e sai da fila na passada seguinte", async () => {
    const [poe] = filaOffline.listar();
    filaOffline.enfileirar({ tipo: "update", id: "c6", changes: { mesa: "8" }, __tenant: TENANT_DE_TESTE });
    const daMesa = () => filaOffline.listar().at(-1);
    expect([await reenviarItensComanda(poe), await reenviarMudancaDaComanda(daMesa())]).toEqual([{ error: null }, { error: null }]);
    expect(filaOffline.listar().map((op) => op.subiu ?? false)).toEqual([true, false, false, true]);
    Object.assign(banco.comandas[1], { items: [], mesa: "9" });
    expect([await reenviarItensComanda(poe), await reenviarMudancaDaComanda(daMesa())]).toEqual([{ error: null }, { error: null }]);
    expect(banco.comandas[1]).toMatchObject({ items: [], mesa: "9" });
    // A que o banco não aceitou não é dada como feita.
    banco.falhas.gravar_itens_comanda = DA_REDE;
    expect((await reenviarItensComanda(filaOffline.listar()[1])).error).toBe(DA_REDE);
    expect(filaOffline.listar()[1].subiu).toBeUndefined();
    await passada();
    expect(filaOffline.listar().map((op) => op.tipo)).toEqual([]);
  });

  // Terceiro ajuste: "Pôr de volta" e "Lançar de novo" abrem a comanda, e ela tem de nascer na mesa de agora.
  it("as duas comandas ficam no cartão com a mesa e o nome que a pessoa pôs depois, ainda na fila", async () => {
    for (const [id, changes] of [["c5", { mesa: "8", apelido: "Leo" }], ["c6", { mesa: "9" }]]) filaOffline.enfileirar({ tipo: "update", id, changes, __tenant: TENANT_DE_TESTE });
    fecharEmOutroAparelho("c6");
    await reenviarItensComanda(filaOffline.listar()[0]);
    expect(filaOffline.listar()[0].transferencia).toMatchObject({ papel: "destino", de: { id: "c5", mesa: "8", apelido: "Leo" }, para: { id: "c6", mesa: "9" } });
  });

  // Segundo ajuste: a Picanha foi paga na origem, e o Suco nunca chegou lá. Oferecer os dois cobraria a Picanha outra vez.
  it("recusada com a origem já paga: o cartão só oferece o que não está em conta nenhuma", async () => {
    const SUCO = { uid: "s1", id: 9, name: "Suco", price: 9, qty: 1 };
    const [poe, tira] = filaOffline.listar();
    filaOffline.atualizarPorUid(poe.uid, {
      items: [...poe.items, { ...SUCO, uid: "la2" }], transferencia: { ...poe.transferencia, itens: [...poe.transferencia.itens, { linha: SUCO, qty: 1, naDestino: "la2" }] },
    });
    filaOffline.atualizarPorUid(tira.uid, { base: [PICANHA, SUCO], baseUids: ["p1", "s1"] });
    fecharEmOutroAparelho("c5");
    banco.respostas.gravar_itens_comanda = ({ p_id }) => (p_id === "c6" ? { data: null, error: { code: "23514", message: "recusado" } } : undefined);
    await passada();
    expect(filaOffline.listar()).toMatchObject([{ id: "c6", naoEntrou: { ondeEstao: "nenhuma", recusada: true, linhas: [{ name: "Suco", qty: 1 }] } }]);
    expect(filaOffline.listar()[0].naoEntrou.linhas).toHaveLength(1);
  });

  it.each([
    ["o destino já tinha fechado", () => { banco.comandas = banco.comandas.filter((c) => c.id !== "c6"); }],
    // Segundo ajuste: a leitura que falhou passava por origem fechada sem os itens.
    ["o banco recusou o destino", () => { banco.respostas.gravar_itens_comanda = ({ p_id }) => (p_id === "c6" ? { data: null, error: { code: "23514", message: "recusado" } } : undefined); }],
  ])("sem conseguir ler a origem, nada é desfeito nem tirado: a próxima passada decide (%s)", async (_como, preparar) => {
    preparar();
    const from = supabase.from;
    const leu = vi.spyOn(supabase, "from").mockImplementation((tabela) => {
      const t = from(tabela);
      return { ...t, select: (colunas) => { const q = t.select(colunas); if (String(colunas).includes("created_by")) q.then = (ok, f) => Promise.resolve({ data: null, error: DA_REDE }).then(ok, f); return q; } };
    });
    await passada();
    leu.mockRestore();
    expect(filaOffline.listar().map((op) => op.retida ?? null)).toEqual([null, null, null]);
    expect(banco.comandas[0].items).toEqual([PICANHA]);
    await passada();
    expect(filaOffline.listar()).toMatchObject([{ id: "c6", naoEntrou: { ondeEstao: "aberta" } }]);
    expect(banco.comandas[0].items).toEqual([PICANHA]);
  });
});
