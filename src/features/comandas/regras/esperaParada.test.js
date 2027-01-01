import { describe, it, expect } from "vitest";
import { fraseDaParada, marcaDaFalha, mudarParada, noBotaoDaParada, situacaoDaTroca, textoDePorNaComanda, trocarAComanda, vaiNoLote } from "./esperaParada";
import { esperasDoGuardado, esperasParaGuardar } from "./esperasGuardadas";

// A espera de uma comanda que fechou em outro aparelho (rodada 348, ajuste 3 da revisão). De ponta a ponta em
// src/pages/MobilePage.esperaDeComandaFechada.test.jsx.
const CERVEJA = { id: 1, name: "Cerveja", price: 16, qty: 1, obs: ["sem gelo"], combo: { escolhas: [{ produtoId: 7, nome: "Limão" }] } };
const ANA = { id: "c5b", quem: "mesa 8, Ana, 2 itens", curto: "mesa 8, Ana" };
const parada = (mais = {}) => ({ comanda: "5", mesa: "3", apelido: "Bia", items: [CERVEJA], guardadaEm: 1000, comandaFechada: true, ...mais });
const normal = (comanda, mais = {}) => ({ comanda, mesa: "", apelido: "", items: [{ ...CERVEJA }], guardadaEm: 500, ...mais });

it("só a recusa da comanda fechada para a espera", () => {
  expect(marcaDaFalha({ code: "comanda_fechada", aberta: ANA })).toEqual({ comandaFechada: true, aberta: ANA });
  expect(marcaDaFalha({ code: "comanda_fechada" })).toEqual({ comandaFechada: true, aberta: null });
  for (const outro of [{ code: "mensalidade_atrasada" }, new Error("x"), null]) expect(marcaDaFalha(outro)).toEqual({});
  expect([vaiNoLote(normal("6")), vaiNoLote(parada())]).toEqual([true, false]);
});

it("o botão diz em qual conta põe, e sem saber de quem ela é, só confere", () => {
  expect(textoDePorNaComanda(parada({ aberta: ANA }))).toBe("Pôr na Comanda 5, mesa 8, Ana");
  expect(textoDePorNaComanda(parada({ aberta: { ...ANA, curto: "" } }))).toBe("Pôr na Comanda 5");
  expect(textoDePorNaComanda(parada({ aberta: null }))).toBe("Abrir a Comanda 5 de novo");
  expect(textoDePorNaComanda(parada())).toBe("Ver a Comanda 5 agora");
  expect(fraseDaParada(parada())).toContain("foi fechada em outro aparelho, e este pedido não foi lançado");
  expect(fraseDaParada(parada({ erro: "a do envio" }))).toBe("a do envio");
});

// Ajuste das revisões finais (seção 21 do spec): com a frase do envio fora da linha, ela mandava "abrir a comanda de novo", com o
// botão embaixo dizendo "Pôr na Comanda 5, mesa 8, Ana".
it("a frase da linha fala da mesma comanda que o botão", () => {
  expect(fraseDaParada(parada({ aberta: ANA }))).toBe("A Comanda 5 foi fechada em outro aparelho e já está aberta de novo: mesa 8, Ana, 2 itens. Este pedido não foi lançado. Se é dela, lance de novo. Se não, escolha outra comanda.");
  expect(fraseDaParada(parada({ aberta: null }))).toContain("Abra a comanda de novo ou escolha outra.");
});

it("a parada não tem botão de enviar, e a frase que manda enviar manda tocar no que existe", () => {
  expect(noBotaoDaParada("Tire do pedido o que não pode ir e envie de novo.", parada({ aberta: ANA }))).toBe("Tire do pedido o que não pode ir e toque em “Pôr na Comanda 5, mesa 8, Ana”.");
  expect(noBotaoDaParada("Em uso por Carla. Aguarde liberar e envie de novo.", parada({ aberta: null }))).toBe("Em uso por Carla. Aguarde liberar e toque em “Abrir a Comanda 5 de novo”.");
  expect(noBotaoDaParada("Tire do pedido o que não pode ir e envie de novo.", normal("6"))).toBe("Tire do pedido o que não pode ir e envie de novo.");
});

it("trocada para uma comanda aberta, a espera passa a saber qual ela é", () => {
  const leo = { id: "c12", mesa: "2", apelido: "Leo", items: [] };
  expect(trocarAComanda([parada({ mesa: "", apelido: "" })], "5", "12", 9000, { aberta: leo })[0].daComanda).toEqual({ id: "c12", mesa: "2", apelido: "Leo" });
  expect(trocarAComanda([parada()], "5", "12", 9000)[0]).not.toHaveProperty("daComanda");
});

it("a marca vai para o aparelho e volta; de quem a comanda é agora, e a frase, não", () => {
  const guardada = esperasParaGuardar([parada({ aberta: ANA, erro: "mesa 8, Ana" }), normal("6")], 2000);
  expect(JSON.stringify(guardada)).not.toContain("Ana");
  const { esperas } = esperasDoGuardado(JSON.parse(JSON.stringify(guardada)), 2000);
  expect(esperas.map((e) => [e.comanda, e.comandaFechada])).toEqual([["5", true], ["6", undefined]]);
  // Só o que a tela gravou vale como marca.
  expect(esperasDoGuardado([{ ...guardada[1], comandaFechada: "sim" }], 2000).esperas[0]).not.toHaveProperty("comandaFechada");
});

describe("trocar a comanda", () => {
  it("leva a mesa, o nome e os itens inteiros, e ela volta para o lote com a hora da troca", () => {
    const [trocada] = trocarAComanda([parada({ aberta: ANA, erro: "x" })], "5", "12", 9000);
    expect(trocada).toEqual({ comanda: "12", mesa: "3", apelido: "Bia", items: [CERVEJA], guardadaEm: 9000 });
    // A versão muda mesmo com o relógio do aparelho atrasado: é por ela que o aparelho a reconhece.
    expect(trocarAComanda([parada()], "5", "12", 10)[0].guardadaEm).toBe(1001);
  });

  // Terceiro ajuste da revisão: o número estava errado, e o que era da comanda errada é de outro cliente.
  it("a mesa e o nome que eram da comanda ficam com ela, e os da outra não são trocados pelos dela", () => {
    const doJoao = parada({ mesa: "", apelido: "", daComanda: { mesa: "3", apelido: "João" } });
    expect(trocarAComanda([doJoao], "5", "12", 9000)[0]).toEqual({ comanda: "12", mesa: "", apelido: "", items: [CERVEJA], guardadaEm: 9000 });
    const daBia = normal("8", { daComanda: { mesa: "2", apelido: "Bia" } });
    expect(trocarAComanda([daBia, doJoao], "5", "8", 9000)[0].daComanda).toEqual({ mesa: "2", apelido: "Bia" });
  });

  it("se a outra já tem espera, as duas viram uma, com a marca de levada ao caixa de qualquer uma", () => {
    const juntas = trocarAComanda([normal("12"), parada({ levadaAoCaixa: true })], "5", "12", 9000);
    expect(juntas).toHaveLength(1);
    expect(juntas[0]).toMatchObject({ comanda: "12", levadaAoCaixa: true, items: [{ ...CERVEJA, qty: 2 }] });
    expect(vaiNoLote(juntas[0])).toBe(true);
    // O item que não pode mais ir não recebe o que chega.
    expect(trocarAComanda([normal("12"), parada()], "5", "12", 9000, { podeSomarEm: () => false })[0].items).toHaveLength(2);
  });

  it("sem a espera, ou para a mesma comanda, nada muda", () => {
    const lista = [parada()];
    expect(trocarAComanda(lista, "9", "12", 9000)).toBe(lista);
    expect(trocarAComanda(lista, "5", "5", 9000)).toBe(lista);
  });

  it("diz antes o que vai acontecer com o número digitado", () => {
    const esperas = [parada(), parada({ comanda: "7" })];
    const aberta = { mesa: "2", apelido: "Leo", items: [CERVEJA], created_at: null };
    expect(situacaoDaTroca("5", "12", esperas, undefined)).toEqual({ pode: true, texto: "A Comanda 12 vai ser aberta, na mesa 3." });
    expect(situacaoDaTroca("5", "12", [parada({ mesa: "" })], undefined)).toEqual({ pode: true, texto: "A Comanda 12 vai ser aberta, sem mesa. Para pôr a mesa, abra a comanda depois e toque em “Informar mesa”." });
    expect(situacaoDaTroca("5", "8", esperas, aberta)).toEqual({ pode: true, texto: "A Comanda 8 está aberta: mesa 2, Leo, 1 item, aberta." });
    for (const para of ["", "5"]) expect(situacaoDaTroca("5", para, esperas)).toEqual({ pode: false, texto: "Digite o número de outra comanda." });
    expect(situacaoDaTroca("5", "7", esperas).pode).toBe(false);
  });

  // Segundo ajuste da junção: as duas viram uma, com a mesa da que já estava lá, e a tela dizia a mesa da outra, ou nenhuma.
  it("com um pedido em espera para ela, diz que os dois vão juntos, e na mesa em que ela vai abrir", () => {
    const daBia = normal("12", { mesa: "4", apelido: "Bia" });
    const semMesa = normal("12");
    const daMesaDois = normal("12", { daComanda: { mesa: "2", apelido: "" } });
    const JUNTOS = "Já há um pedido em espera para a Comanda 12, e os dois vão juntos. Ela vai ser aberta";
    for (const [de, para, texto] of [
      [parada({ mesa: "" }), daBia, `${JUNTOS}, na mesa 4.`],
      [parada(), daBia, `${JUNTOS}, na mesa 4.`],
      [parada(), semMesa, `${JUNTOS}, na mesa 3.`],
      [parada(), daMesaDois, `${JUNTOS}, na mesa 3.`],
      [parada({ mesa: "" }), daMesaDois, `${JUNTOS}, na mesa 2.`],
      [parada({ mesa: "", daComanda: { mesa: "3", apelido: "João" } }), semMesa, `${JUNTOS}, sem mesa. Para pôr a mesa, abra a comanda depois e toque em “Informar mesa”.`],
    ]) {
      expect(situacaoDaTroca("5", "12", [de, para], undefined)).toEqual({ pode: true, texto });
      // O que a frase diz é o que a troca faz.
      const [junta] = trocarAComanda([de, para], "5", "12", 9000);
      expect(texto.match(/na mesa (\d+)/)?.[1] ?? "").toBe(junta.mesa || junta.daComanda?.mesa || "");
    }
    const aberta = { mesa: "2", apelido: "Leo", items: [CERVEJA], created_at: null };
    expect(situacaoDaTroca("5", "12", [parada(), daBia], aberta)).toEqual({
      pode: true, texto: "A Comanda 12 está aberta: mesa 2, Leo, 1 item, aberta. Já há um pedido em espera para ela, e os dois vão juntos.",
    });
  });
});

it("mudar só mexe na espera parada desta comanda", () => {
  const lista = [parada(), normal("6")];
  expect(mudarParada(lista, "5", { aberta: ANA }).map((e) => e.aberta)).toEqual([ANA, undefined]);
  expect(mudarParada(lista, "6", { aberta: ANA })[1]).toBe(lista[1]);
});
