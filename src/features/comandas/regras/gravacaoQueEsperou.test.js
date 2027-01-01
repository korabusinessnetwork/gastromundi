import { describe, it, expect } from "vitest";
import { comASoltaJaFeita, refazerGravacaoQueEsperou } from "./gravacaoQueEsperou";
import { linhasConhecidas, oQueATelaConhecia } from "./comandaItens";

// Rodada 342, ajuste 3 (R-1). O caixa transfere sem internet e sai, e um garçom entra no aparelho: a gravação da
// origem para na fila até ele voltar, e as que vinham atrás sobem antes. A lista que ela guardou é a de horas
// atrás, e inteira por cima da comanda tirava dela o que entrou depois.
const CERVEJA = { uid: "u1", id: 1, name: "Cerveja", price: 16.1, qty: 3 };
const BATATA = { uid: "u2", id: 2, name: "Batata", price: 20, qty: 1 };
const PICANHA = { uid: "p1", id: 8, name: "Picanha", price: 120, qty: 1 };

/** Como o provedor guarda a gravação na fila. */
const gravacao = (antes, depois, mais = {}) => ({
  tipo: "update_itens", id: "c5", items: depois, baseUids: oQueATelaConhecia(antes), base: linhasConhecidas(antes), total: 0, resto: {}, ...mais,
});
const refeita = (op, banco) => refazerGravacaoQueEsperou(op, banco);
const resumo = (r) => r.items.map((i) => `${i.name}×${i.qty}`).join(" | ");

describe("a gravação que esperou o caixa, refeita sobre a comanda de agora", () => {
  it("tira só o que ela tirou: a quantidade que subiu depois fica", () => {
    const r = refeita(gravacao([CERVEJA, BATATA], [CERVEJA]), [{ ...CERVEJA, qty: 4 }, BATATA]);
    expect(resumo(r)).toBe("Cerveja×4");
    expect(r.total).toBe(64.4);
    // O que ela diz ao banco que conhecia passa a ser a comanda de agora.
    expect(r.baseUids).toEqual(["u1", "u2"]);
  });

  it("e o que foi lançado enquanto ela esperava também", () => {
    expect(resumo(refeita(gravacao([CERVEJA, BATATA], [CERVEJA]), [CERVEJA, BATATA, PICANHA]))).toBe("Cerveja×3 | Picanha×1");
  });

  it("a parte que saiu de uma linha sai também, e não a linha: senão ela ficaria nas duas comandas", () => {
    expect(resumo(refeita(gravacao([CERVEJA, BATATA], [{ ...CERVEJA, qty: 2 }]), [{ ...CERVEJA, qty: 5 }, BATATA]))).toBe("Cerveja×4");
  });

  it("da linha que saiu inteira fica o que chegou nela depois", () => {
    expect(resumo(refeita(gravacao([CERVEJA, BATATA], [BATATA]), [{ ...CERVEJA, qty: 4, transferencias: ["k"] }, BATATA]))).toBe("Cerveja×1 | Batata×1");
  });

  it("nunca fica menos do que zero, nem volta o que outro já tirou", () => {
    expect(resumo(refeita(gravacao([CERVEJA, BATATA], [{ ...CERVEJA, qty: 1 }]), [{ ...CERVEJA, qty: 1 }]))).toBe("");
    expect(resumo(refeita(gravacao([CERVEJA, BATATA], [CERVEJA]), [PICANHA]))).toBe("Picanha×1");
  });

  it("a linha que ela punha entra uma vez só, também se já tinha chegado", () => {
    const op = gravacao([CERVEJA, BATATA], [CERVEJA, PICANHA]);
    expect(resumo(refeita(op, [CERVEJA, BATATA]))).toBe("Cerveja×3 | Picanha×1");
    expect(resumo(refeita(op, [CERVEJA, BATATA, PICANHA]))).toBe("Cerveja×3 | Picanha×1");
  });

  it("o item cancelado enquanto isso continua como está", () => {
    const cancelada = { ...BATATA, cancelado: true, autorizadoPor: "Gil" };
    expect(refeita(gravacao([CERVEJA, BATATA], [CERVEJA]), [CERVEJA, cancelada]).items).toEqual([CERVEJA, cancelada]);
  });

  it("a guardada por uma versão antiga do app, sem as quantidades, tira as linhas inteiras e não mexe nas outras", () => {
    const { base: _base, ...antiga } = gravacao([CERVEJA, BATATA], [{ ...CERVEJA, qty: 2 }]);
    expect(resumo(refeita(antiga, [{ ...CERVEJA, qty: 4 }, BATATA]))).toBe("Cerveja×4");
  });

  it("a linha com a quantidade que não dá para ler fica como está: na dúvida, não sai", () => {
    const torta = { ...CERVEJA, qty: "abc" };
    expect(refeita(gravacao([torta, BATATA], [torta]), [torta, BATATA]).items).toEqual([torta]);
    expect(refeita(gravacao([CERVEJA, BATATA], [{ ...CERVEJA, qty: 2 }]), [torta]).items).toEqual([torta]);
  });

  it("sem total, continua sem", () => {
    expect(refeita(gravacao([CERVEJA], [], { total: null }), [CERVEJA]).total).toBeNull();
  });

  // Sem uid não dá para saber qual linha é qual: segue como subia.
  it("na comanda antiga, com linha sem uid, não refaz", () => {
    const { uid: _uid, ...semUid } = BATATA;
    expect(refeita(gravacao([CERVEJA, semUid], [CERVEJA]), [CERVEJA])).toBeNull();
    expect(refeita(gravacao([CERVEJA, BATATA], [CERVEJA]), [CERVEJA, semUid])).toBeNull();
    expect(refeita(gravacao([CERVEJA], []), undefined)).toBeNull();
  });
});

// Rodada 348, ajuste das revisões finais (seção 21 do spec). O garçom lançou sem internet, na comanda como o banco a tem, com a
// transferência do caixa parada. Ela volta a valer e sobe antes: a lista dele traria de volta o que ela tirou.
describe("o que foi lançado enquanto ela esperava, quando ela volta a valer", () => {
  const solta = gravacao([CERVEJA, BATATA], [{ ...CERVEJA, qty: 2 }]);
  const como = (r) => r && [resumo(r), r.baseUids, r.base.map(({ uid, qty }) => `${uid}×${qty}`), r.total];

  it("passa a partir da comanda já sem o que ela tirou", () => {
    expect(como(comASoltaJaFeita(gravacao([CERVEJA, BATATA], [CERVEJA, BATATA, PICANHA]), solta))).toEqual(["Cerveja×2 | Picanha×1", ["u1"], ["u1×2"], 152.2]);
    expect(comASoltaJaFeita(gravacao([CERVEJA, BATATA], [CERVEJA, BATATA, PICANHA], { total: null }), solta).total).toBeNull();
    // O que outro aparelho somou na linha que ela levou inteira continua lá, e continua conhecido.
    const maisUma = { ...BATATA, qty: 2 };
    expect(como(comASoltaJaFeita(gravacao([CERVEJA, maisUma], [CERVEJA, maisUma, PICANHA]), solta))).toEqual(["Cerveja×2 | Batata×1 | Picanha×1", ["u1", "u2"], ["u1×2", "u2×1"], 172.2]);
  });

  it("a que já partiu dela feita não muda, nem a que não diz o que conhecia", () => {
    const semABatata = { ...CERVEJA, qty: 2 };
    expect(comASoltaJaFeita(gravacao([semABatata], [semABatata, PICANHA]), solta)).toBeNull();
    expect(comASoltaJaFeita(gravacao([CERVEJA, BATATA], [CERVEJA, BATATA, PICANHA], { base: undefined }), solta)).toBeNull();
    expect(comASoltaJaFeita(gravacao([], [PICANHA], { baseUids: undefined }), solta)).toBeNull();
  });
});
