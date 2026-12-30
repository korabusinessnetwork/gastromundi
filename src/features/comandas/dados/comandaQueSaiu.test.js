// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/supabase", async () => ({ supabase: (await import("@/test/bancoDasComandas")).supabase }));

import { lerRastroDaComanda, porQueNaoGravou, semAComanda } from "./comandaQueSaiu";
import { atualizarComanda, enviarOpsDaComanda, reenviarMudancaDaComanda } from "./comandas";
import { filaOffline } from "@/lib/offline/filaApp";
import { guardarTokenDeTeste, TENANT_DE_TESTE } from "@/test/sessaoDeTeste";
import { banco, reiniciarBanco, SEM_REDE, supabase } from "@/test/bancoDasComandas";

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
