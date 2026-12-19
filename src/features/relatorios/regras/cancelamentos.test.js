import { describe, it, expect } from "vitest";
import { ORIGEM_CANCELAMENTO, linhasDeCancelamento, janelaDasComandasCanceladas } from "./cancelamentos";
import { inicioDoDiaNoFuso, intervaloPeriodo } from "@/utils/datas";

// Rodada 215 (TD041 e TD042): a aba Cancelamentos lia só as vendas fechadas e
// as comandas abertas. A comanda cancelada inteira, que sai das abertas e vai
// para o arquivo, não aparecia, embora a janela de cancelar dissesse que os
// itens iam para o relatório. E o item cancelado da venda fechada não dizia
// quem autorizou.

const VENDA = {
  id: "v1", comanda: "81", cashier: "Carla", at: "2026-12-19T15:00:00.000Z",
  items: [
    { uid: "u1", name: "Cerveja", price: 10, qty: 3 },
    { uid: "u2", name: "Batata", price: 20, qty: 1, cancelado: true, motivoCancelamento: "cliente desistiu", canceladoPor: "Carla", autorizadoPor: "Gil Gerente" },
  ],
};
const ABERTA = {
  id: "p-a1", comanda: "7", garcom: "Gabi", created_at: "2026-12-19T13:00:00.000Z", updated_at: "2026-12-19T14:00:00.000Z",
  items: [
    { uid: "u5", name: "Suco", price: 8, qty: 1, cancelado: true, motivoCancelamento: "derramou", canceladoPor: "Gabi", autorizadoPor: "Ana Admin" },
    { uid: "u6", name: "Café", price: 5, qty: 1 },
  ],
};
const CANCELADA = {
  id: "p-a2", comanda: "82", garcom: "Gabi", arquivada_em: "2026-12-19T16:00:00.000Z", cancelada_em: "2026-12-19T16:00:00.000Z",
  motivo_cancelamento: "cliente foi embora", cancelada_por: "Carla", autorizada_por: "Gil Gerente",
  itens: [
    { uid: "u3", name: "Suco", price: 8, qty: 1, cancelado: true, motivoCancelamento: "cliente foi embora", canceladoPor: "Carla", autorizadoPor: "Gil Gerente" },
    // Cancelado antes, sozinho, por outro motivo e com outra senha.
    { uid: "u4", name: "Pizza", price: 50, qty: 1, cancelado: true, motivoCancelamento: "veio fria", canceladoPor: "Gabi", autorizadoPor: "Ana Admin" },
  ],
};

describe("linhasDeCancelamento, as três origens da aba", () => {
  it("o item cancelado da venda fechada mostra quem autorizou (TD041)", () => {
    const [linha] = linhasDeCancelamento({ vendas: [VENDA] });
    expect(linha).toMatchObject({
      comanda: "81", nome: "Batata", qty: 1, price: 20, motivo: "cliente desistiu",
      canceladoPor: "Carla", autorizadoPor: "Gil Gerente", cashier: "Carla", origem: ORIGEM_CANCELAMENTO.finalizada,
    });
  });

  it("venda de antes, sem quem autorizou, não inventa ninguém", () => {
    const venda = { ...VENDA, items: [{ ...VENDA.items[1], autorizadoPor: undefined }] };
    expect(linhasDeCancelamento({ vendas: [venda] })[0].autorizadoPor).toBeNull();
  });

  it("o item cancelado da comanda aberta continua com quem autorizou", () => {
    const [linha] = linhasDeCancelamento({ comandasAbertas: [ABERTA] });
    expect(linha).toMatchObject({ comanda: "7", nome: "Suco", autorizadoPor: "Ana Admin", cashier: "Gabi", origem: ORIGEM_CANCELAMENTO.aberta });
  });

  it("a comanda cancelada inteira entra com todos os itens, o motivo, quem cancelou e quem autorizou (TD042)", () => {
    const linhas = linhasDeCancelamento({ comandasCanceladas: [CANCELADA] });
    expect(linhas).toHaveLength(2);
    expect(linhas.map((l) => l.origem)).toEqual([ORIGEM_CANCELAMENTO.comandaCancelada, ORIGEM_CANCELAMENTO.comandaCancelada]);
    expect(linhas.find((l) => l.nome === "Suco")).toMatchObject({
      comanda: "82", qty: 1, price: 8, motivo: "cliente foi embora", canceladoPor: "Carla", autorizadoPor: "Gil Gerente",
      cashier: "Gabi", at: "2026-12-19T16:00:00.000Z",
    });
  });

  it("o item cancelado antes, sozinho, mantém o motivo e quem autorizou dele", () => {
    const pizza = linhasDeCancelamento({ comandasCanceladas: [CANCELADA] }).find((l) => l.nome === "Pizza");
    expect(pizza).toMatchObject({ motivo: "veio fria", canceladoPor: "Gabi", autorizadoPor: "Ana Admin" });
  });

  it("item da comanda cancelada sem a marca dele usa o motivo, quem cancelou e quem autorizou da comanda", () => {
    const comanda = { ...CANCELADA, itens: [{ uid: "u9", name: "Água", price: 5, qty: 2 }] };
    expect(linhasDeCancelamento({ comandasCanceladas: [comanda] })[0]).toMatchObject({
      nome: "Água", qty: 2, motivo: "cliente foi embora", canceladoPor: "Carla", autorizadoPor: "Gil Gerente",
    });
  });

  it("comanda cancelada pelo caminho de antes, sem nada registrado, mostra o marcador de vazio e não inventa nome", () => {
    const antiga = { id: "p-old", comanda: "90", arquivada_em: "2026-12-17T10:00:00.000Z", itens: [{ name: "Pão", price: 3 }] };
    expect(linhasDeCancelamento({ comandasCanceladas: [antiga] })[0]).toMatchObject({
      motivo: "—", canceladoPor: "—", autorizadoPor: null, qty: 1, price: 3, at: "2026-12-17T10:00:00.000Z",
    });
  });

  // Ajuste da revisão da rodada 215 (B-01). A regra de antes deixava a comanda
  // aberta vencer o arquivo, e qualquer login, o garçom incluído, escondia para
  // sempre uma comanda cancelada inserindo pela API, nas abertas, uma linha com
  // o id dela. Agora vale o arquivo: só a cancelar_comanda, com a senha
  // conferida no banco, grava o arquivo como cancelada.
  it("a linha 'closed' vazia com o id da cancelada, posta pela API nas abertas, não a esconde (B-01)", () => {
    const isca = { id: CANCELADA.id, comanda: "82", status: "closed", items: [], created_at: CANCELADA.cancelada_em };
    const linhas = linhasDeCancelamento({ comandasAbertas: [isca], comandasCanceladas: [CANCELADA] });
    expect(linhas.map((l) => l.nome).sort()).toEqual(["Pizza", "Suco"]);
    expect(linhas.every((l) => l.origem === ORIGEM_CANCELAMENTO.comandaCancelada)).toBe(true);
  });

  it("a cópia velha em pending, com um item cancelado, aparece uma vez só, como 'Comanda cancelada'", () => {
    // O tempo real de outro aparelho ainda não tirou a comanda das abertas: a
    // cópia velha tem a Pizza cancelada sozinha antes, e o Suco ainda ativo.
    const copiaVelha = {
      id: CANCELADA.id, comanda: "82", garcom: "Gabi", created_at: "2026-12-19T15:00:00.000Z",
      items: [CANCELADA.itens[1], { uid: "u3", name: "Suco", price: 8, qty: 1 }],
    };
    const linhas = linhasDeCancelamento({ comandasAbertas: [copiaVelha, ABERTA], comandasCanceladas: [CANCELADA] });
    expect(linhas.filter((l) => l.nome === "Pizza")).toEqual([
      expect.objectContaining({ origem: ORIGEM_CANCELAMENTO.comandaCancelada, motivo: "veio fria", autorizadoPor: "Ana Admin" }),
    ]);
    expect(linhas.filter((l) => l.comanda === "82").map((l) => l.origem))
      .toEqual([ORIGEM_CANCELAMENTO.comandaCancelada, ORIGEM_CANCELAMENTO.comandaCancelada]);
    // A outra comanda aberta continua com o item cancelado dela.
    expect(linhas.find((l) => l.comanda === "7")).toMatchObject({ nome: "Suco", origem: ORIGEM_CANCELAMENTO.aberta });
  });

  it("as três origens juntas, da mais recente para a mais antiga", () => {
    const linhas = linhasDeCancelamento({ vendas: [VENDA], comandasAbertas: [ABERTA], comandasCanceladas: [CANCELADA] });
    expect(linhas.map((l) => l.nome)).toEqual(["Suco", "Pizza", "Batata", "Suco"]);
    expect(linhas.map((l) => l.origem)).toEqual([
      ORIGEM_CANCELAMENTO.comandaCancelada, ORIGEM_CANCELAMENTO.comandaCancelada, ORIGEM_CANCELAMENTO.finalizada, ORIGEM_CANCELAMENTO.aberta,
    ]);
  });

  it("cada linha tem chave própria, mesmo com o mesmo item em duas cópias do arquivo", () => {
    const copia = { ...CANCELADA, id: "p-a2:3f0c" };
    const linhas = linhasDeCancelamento({ vendas: [VENDA], comandasAbertas: [ABERTA], comandasCanceladas: [CANCELADA, copia] });
    const chaves = linhas.map((l) => l.chave);
    expect(new Set(chaves).size).toBe(linhas.length);
  });

  it("sem nada, nenhuma linha", () => {
    expect(linhasDeCancelamento({})).toEqual([]);
    expect(linhasDeCancelamento({ comandasCanceladas: [{ id: "x", itens: null }] })).toEqual([]);
  });
});

describe("janelaDasComandasCanceladas, o período que o arquivo é lido", () => {
  const AGORA = Date.parse("2026-12-19T18:00:00.000Z");
  const NOVENTA_DIAS = 90 * 24 * 60 * 60 * 1000;

  // O recorte é o mesmo das vendas e do resto da tela (intervaloPeriodo, no
  // fuso do estabelecimento), para a lista não misturar dias diferentes.
  it("hoje: do começo ao fim do dia no fuso do estabelecimento, o mesmo recorte das vendas", () => {
    const { ini, fim } = intervaloPeriodo("hoje", "", "", AGORA);
    expect(janelaDasComandasCanceladas("hoje", "", "", AGORA)).toEqual({
      desdeIso: new Date(ini).toISOString(),
      ateIso: new Date(fim).toISOString(),
    });
  });

  it("tudo: os últimos 90 dias, como as vendas que o aparelho guarda", () => {
    expect(janelaDasComandasCanceladas("tudo", "", "", AGORA)).toEqual({
      desdeIso: new Date(AGORA - NOVENTA_DIAS).toISOString(),
      ateIso: null,
    });
  });

  it("período escolhido que começa antes dos 90 dias: lê a partir dos 90 dias, como as vendas", () => {
    const { desdeIso, ateIso } = janelaDasComandasCanceladas("custom", "2026-01-01", "2026-12-19", AGORA);
    expect(desdeIso).toBe(new Date(AGORA - NOVENTA_DIAS).toISOString());
    expect(ateIso).toBe(new Date(intervaloPeriodo("custom", "2026-01-01", "2026-12-19", AGORA).fim).toISOString());
  });

  it("período escolhido sem data final: até agora, sem teto", () => {
    expect(janelaDasComandasCanceladas("custom", "2026-12-18", "", AGORA)).toEqual({
      desdeIso: new Date(inicioDoDiaNoFuso("2026-12-18")).toISOString(),
      ateIso: null,
    });
  });
});
