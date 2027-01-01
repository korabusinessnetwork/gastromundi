import { describe, it, expect } from "vitest";
import {
  LETRAS_DA_MESA, limparMesa, mesaEApelido, mudancaDaMesa, mesaDepoisDaOperacao, mesaNovaNaFila, mesaDaEspera, mesaDoLancamento, registroDaMesa, textoDaMesaMudada, textoDaMesaQueJaTinha,
} from "./mesaDaComanda";

// Rodada 347: o garçom muda a mesa e o apelido da comanda pelo celular, sem senha.
const DOZE = { id: "c12", comanda: "12", mesa: "5", apelido: "João", items: [{ uid: "u1", name: "Chope", price: 10, qty: 2 }], total: 20 };

describe("o que se escreve na mesa e no apelido", () => {
  it("vai sem espaço sobrando, sem código de impressora e sem o que não se vê, com até 40 letras", () => {
    expect(LETRAS_DA_MESA).toBe(40);
    expect(limparMesa("  Salão   2 ")).toBe("Salão 2");
    expect(limparMesa("8\u001b@\u001dV\u0000")).toBe("8 @ V");
    expect(limparMesa("Varanda\u202e\u200b\n1")).toBe("Varanda 1");
    expect(limparMesa("a".repeat(60))).toHaveLength(40);
    for (const vazio of [null, undefined, "", "   ", "\u200b\u202e"]) expect(limparMesa(vazio), JSON.stringify(vazio)).toBe("");
  });

  // Quem mostra é a tela (React) e o papel (`esc`): aqui o texto não é mexido, para a mesa continuar com o nome dela.
  it("o que parece marcação continua sendo texto", () => {
    expect(limparMesa("<b>5</b>")).toBe("<b>5</b>");
  });
});

describe("o que muda na comanda", () => {
  it("só o que a pessoa mudou, e nada além da mesa e do apelido", () => {
    expect(mudancaDaMesa(DOZE, { mesa: "8", apelido: "João" })).toEqual({ mesa: "8" });
    expect(mudancaDaMesa(DOZE, { mesa: "5", apelido: "Família Silva" })).toEqual({ apelido: "Família Silva" });
    expect(mudancaDaMesa(DOZE, { mesa: " Varanda ", apelido: "" })).toEqual({ mesa: "Varanda", apelido: "" });
  });

  it("nada mudou: não há o que salvar, também com espaço sobrando e com a comanda sem apelido", () => {
    expect(mudancaDaMesa(DOZE, { mesa: " 5 ", apelido: "João " })).toBeNull();
    expect(mudancaDaMesa({ ...DOZE, apelido: null }, { mesa: "5", apelido: "" })).toBeNull();
  });

  it("a mesa é obrigatória: sem ela não há o que salvar", () => {
    expect(mudancaDaMesa(DOZE, { mesa: "  ", apelido: "Ana" })).toBeNull();
  });

  it("a comanda sem mesa ganha uma", () => {
    expect(mudancaDaMesa({ ...DOZE, mesa: "", apelido: null }, { mesa: "3", apelido: "" })).toEqual({ mesa: "3" });
  });
});

describe("o que a tela diz", () => {
  it("a mesa e o apelido da comanda, juntos, e a comanda sem mesa", () => {
    expect(mesaEApelido(DOZE)).toBe("Mesa 5 · João");
    expect(mesaEApelido({ mesa: "Mesa 5", apelido: "" })).toBe("Mesa 5");
    expect(mesaEApelido({ mesa: "", apelido: "Ana" })).toBe("Ana");
    expect(mesaEApelido({ mesa: null, apelido: null })).toBe("");
  });

  it("a mesa nova, e o papel que já saiu na cozinha, sem alarmar", () => {
    expect(textoDaMesaMudada(DOZE, { mesa: "8" })).toBe("A Comanda 12 agora está na Mesa 8. Se já saiu papel na cozinha, ele continua com a Mesa 5.");
    // Sem item não saiu papel nenhum, e a comanda que não tinha mesa não deixou outra escrita nele.
    expect(textoDaMesaMudada({ ...DOZE, items: [] }, { mesa: "8" })).toBe("A Comanda 12 agora está na Mesa 8.");
    expect(textoDaMesaMudada({ ...DOZE, items: [{ ...DOZE.items[0], cancelado: true }] }, { mesa: "8" })).toBe("A Comanda 12 agora está na Mesa 8.");
    expect(textoDaMesaMudada({ ...DOZE, mesa: "" }, { mesa: "8" })).toBe("A Comanda 12 agora está na Mesa 8.");
    expect(textoDaMesaMudada({ ...DOZE, comanda: "Balcão", items: [] }, { mesa: "Varanda" })).toBe("A comanda Balcão agora está na Mesa Varanda.");
  });

  it("só o apelido", () => {
    expect(textoDaMesaMudada(DOZE, { apelido: "Ana" })).toBe("O apelido da Comanda 12 agora é “Ana”.");
    expect(textoDaMesaMudada(DOZE, { apelido: "" })).toBe("A Comanda 12 ficou sem apelido.");
  });

  it("sem internet, que os outros aparelhos ainda não sabem", () => {
    expect(textoDaMesaMudada({ ...DOZE, items: [] }, { mesa: "8" }, { semInternet: true }))
      .toBe("A Comanda 12 agora está na Mesa 8. Sem internet, os outros aparelhos só veem quando ela voltar.");
    expect(textoDaMesaMudada(DOZE, { apelido: "Ana" }, { semInternet: true }))
      .toBe("O apelido da Comanda 12 agora é “Ana”. Sem internet, os outros aparelhos só veem quando ela voltar.");
  });

  it("o registro leva a comanda e as duas mesas, e nunca o apelido", () => {
    expect(registroDaMesa(DOZE, { mesa: "8", apelido: "Maria" })).toEqual({
      msg: "Comanda 12 mudou da Mesa 5 para a Mesa 8", comanda: "12", mesa_antes: "5", mesa: "8",
    });
    expect(registroDaMesa({ ...DOZE, mesa: null }, { mesa: "8" })).toEqual({ msg: "Comanda 12 foi para a Mesa 8", comanda: "12", mesa_antes: null, mesa: "8" });
    // Só o apelido, que é nome de cliente: nada a registrar.
    expect(registroDaMesa(DOZE, { apelido: "Maria" })).toBeNull();
  });

  it("outra pessoa já tinha posto a mesma mesa: não há mudança a registrar, nem papel com outra", () => {
    expect(registroDaMesa(DOZE, { mesa: "5" })).toBeNull();
    expect(textoDaMesaMudada(DOZE, { mesa: "5" })).toBe("A Comanda 12 agora está na Mesa 5.");
  });
});

describe("a mesa no lançamento", () => {
  it("a comanda que já tem mesa vai com a dela, e não com a digitada", () => {
    expect(mesaDoLancamento(DOZE, { mesa: "9", apelido: "Rui" })).toEqual({ mesa: "5", apelido: "João" });
  });

  it("o que falta nela vai como foi escrito, e a comanda nova também", () => {
    expect(mesaDoLancamento({ ...DOZE, mesa: "" }, { mesa: " 9 ", apelido: "Rui" })).toEqual({ mesa: "9", apelido: "João" });
    expect(mesaDoLancamento({ ...DOZE, apelido: null }, { mesa: "9", apelido: " Rui " })).toEqual({ mesa: "5", apelido: "Rui" });
    expect(mesaDoLancamento(undefined, { mesa: "9", apelido: "" })).toEqual({ mesa: "9", apelido: "" });
  });

  it("a espera separa o que a pessoa escreveu do que é da comanda, que só serve para abrir uma nova", () => {
    expect(mesaDaEspera(DOZE, { mesa: "9", apelido: "Rui" })).toEqual({ mesa: "", apelido: "", daComanda: { id: "c12", mesa: "5", apelido: "João" } });
    expect(mesaDaEspera({ ...DOZE, apelido: null }, { mesa: "9", apelido: " Rui " })).toEqual({ mesa: "", apelido: "Rui", daComanda: { id: "c12", mesa: "5", apelido: "" } });
    for (const semNada of [undefined, null]) expect(mesaDaEspera(semNada, { mesa: " 9 ", apelido: "" })).toEqual({ mesa: "9", apelido: "" });
  });

  // Ajuste das revisões finais da rodada 348: é pelo id que a espera sabe se a comanda com o número ainda é a mesma.
  it("e guarda qual é a comanda, também quando ela não tem mesa nem nome", () => {
    const semNada = { ...DOZE, mesa: "", apelido: null };
    expect(mesaDaEspera(semNada, { mesa: "3", apelido: "Rui" })).toEqual({ mesa: "3", apelido: "Rui", daComanda: { id: "c12", mesa: "", apelido: "" } });
  });

  it("a comanda que o celular ainda não conhecia já tinha outra mesa: a tela diz qual ficou", () => {
    expect(textoDaMesaQueJaTinha(DOZE, "9")).toBe("A Comanda 12 já estava na Mesa 5, e a Mesa 9 não valeu.");
    for (const igual of ["5", " 5 ", "05", "Mesa 5", ""]) expect(textoDaMesaQueJaTinha(DOZE, igual), igual).toBe("");
    expect(textoDaMesaQueJaTinha({ ...DOZE, mesa: "" }, "9")).toBe("");
  });
});

/*
 * A mudança feita sem internet espera na fila. Se a internet volta e a pessoa muda de novo antes de a fila subir, a
 * gravação nova chega primeiro, e a que esperava traria a mesa velha de volta minutos depois.
 */
describe("a fila deste aparelho, depois de a mesa mudar", () => {
  const op = (uid, mais) => ({ uid, __tenant: "t1", ...mais });
  const naFila = (ops, mudou = { mesa: "8" }) => [...mesaNovaNaFila(ops, "c12", "t1", mudou)];

  it("a mudança que esperava leva a mesa nova, com a hora e o resto dela", () => {
    expect(naFila([op("a", { tipo: "update", id: "c12", changes: { mesa: "7", apelido: "João", updated_at: "h" } })]))
      .toEqual([["a", { changes: { mesa: "8", apelido: "João", updated_at: "h" } }]]);
  });

  it("a comanda que nasceu sem internet sobe já na mesa nova", () => {
    expect(naFila([op("a", { tipo: "insert", payload: { id: "c12", mesa: "7", apelido: null, items: [] } })], { mesa: "8", apelido: "Ana" }))
      .toEqual([["a", { payload: { id: "c12", mesa: "8", apelido: "Ana", items: [] } }]]);
    // A fila guarda em texto, e o que estava indefinido some dela.
    expect(naFila([op("a", { tipo: "insert", payload: { id: "c12", items: [] } })])).toEqual([["a", { payload: { id: "c12", items: [], mesa: "8" } }]]);
  });

  it("não mexe no pedido lançado, no que não fala da mesa, na outra comanda, nem na de outro estabelecimento", () => {
    expect(naFila([
      op("a", { tipo: "update_itens", id: "c12", items: [], resto: {} }),
      op("b", { tipo: "update", id: "c12", changes: { apelido: "Ana" } }),
      op("c", { tipo: "update", id: "c9", changes: { mesa: "7" } }),
      { ...op("d", { tipo: "update", id: "c12", changes: { mesa: "7" } }), __tenant: "t2" },
      op("e", { tipo: "delete", id: "c12" }),
    ])).toEqual([]);
  });

  // Rodada 348, terceiro ajuste: o pedido que não achou a comanda é lançado de novo na mesa em que o cliente está.
  it("a mesa e o nome depois de uma operação são os que a pessoa pôs em seguida, só desta comanda e deste estabelecimento", () => {
    const pedido = op("p", { tipo: "update_itens", id: "c12" });
    const mudou = (uid, changes, mais) => op(uid, { tipo: "update", id: "c12", changes, ...mais });
    const doze = { id: "c12", mesa: "5", apelido: "João" };
    const depois = (...ops) => mesaDepoisDaOperacao(doze, pedido, ops);
    expect(depois(pedido, mudou("a", { mesa: "7" }), mudou("b", { mesa: "8", apelido: "" }))).toEqual({ mesa: "8", apelido: "" });
    const iguais = { mesa: "5", apelido: "João" };
    expect(depois(mudou("a", { mesa: "7" }), pedido)).toEqual(iguais);
    expect(depois(pedido, mudou("a", { mesa: "7" }, { id: "c9" }), { ...mudou("b", { mesa: "7" }), __tenant: "t2" }, mudou("c", { note: "x" }))).toEqual(iguais);
    expect(mesaDepoisDaOperacao({ id: "c12" }, pedido, [pedido])).toEqual({ mesa: null, apelido: null });
  });
});
