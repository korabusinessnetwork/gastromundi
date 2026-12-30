import { describe, it, expect } from "vitest";
import { acrescentadoPelaPessoa, acrescentar, mesmaLinha, mudarQuantidade } from "./linhaDoCarrinho";
import { dependeDasEscolhas, semMarcasDaTela } from "./pedidoConferido";

// Rodada 340 (decisão do dono de 2026-12-30): "o item que o garçom acrescenta vai sem a observação
// do cliente". Uma regra só, para o celular e a Frente de Caixa.
const CHOPE = { id: 1, name: "Chope", price: 13, category: "Bebidas" };
const COCA = { escolhas: [{ produtoId: 9, nome: "Coca", qtd: 1 }] };
const FANTA = { escolhas: [{ produtoId: 10, nome: "Fanta", qtd: 1 }] };
const refri = (combo) => ({ id: 2, name: "Refri", price: 8, combo });
const daMesa = (item, extra = {}) => ({ ...item, qty: 2, obs: ["sem gelo"], pedidoDaMesa: "ped1", _key: "mesa", ...extra });
const resumo = (itens) => itens.map((i) => [i.name, i.qty, i.obs, i.pedidoDaMesa]);

describe("acrescentar, o toque no cardápio", () => {
  it("nunca soma na linha do pedido da mesa: cria a da pessoa logo abaixo, sem a marca nem a observação", () => {
    const pedido = daMesa(CHOPE);
    const carrinho = [pedido, daMesa({ id: 3, name: "Batata", price: 20 }, { _key: "b" })];
    const depois = acrescentar(carrinho, CHOPE);
    expect(resumo(depois)).toEqual([["Chope", 2, ["sem gelo"], "ped1"], ["Chope", 1, undefined, undefined], ["Batata", 2, ["sem gelo"], "ped1"]]);
    expect(depois[0]).toBe(pedido);
    expect(depois[1]).toEqual({ ...CHOPE, qty: 1, _key: expect.any(String) });
    // O toque seguinte soma na da pessoa.
    expect(resumo(acrescentar(depois, CHOPE))[1]).toEqual(["Chope", 2, undefined, undefined]);
  });

  it("também quando o pedido veio sem observação, e quando a linha da pessoa já existia antes da dele", () => {
    const semObs = [daMesa(CHOPE, { obs: undefined })];
    expect(resumo(acrescentar(semObs, CHOPE))).toEqual([["Chope", 2, undefined, "ped1"], ["Chope", 1, undefined, undefined]]);
    const antes = [{ ...CHOPE, qty: 3, _key: "minha" }, ...semObs];
    expect(resumo(acrescentar(antes, CHOPE))).toEqual([["Chope", 4, undefined, undefined], ["Chope", 2, undefined, "ped1"]]);
  });

  it("sem pedido da mesa é o de sempre: soma na linha do mesmo item, com o preço dela, ou entra no fim", () => {
    const carrinho = [{ ...CHOPE, price: 12, qty: 1, _key: "a" }, { ...refri(COCA), qty: 1, _key: "b" }];
    expect(acrescentar(carrinho, CHOPE)[0]).toEqual({ ...CHOPE, price: 12, qty: 2, _key: "a" });
    expect(acrescentar(carrinho, refri(COCA))).toHaveLength(2);
    // Outro sabor é outra linha, e o combo nunca se junta ao produto dele.
    expect(resumo(acrescentar(carrinho, refri(FANTA))).at(-1)).toEqual(["Refri", 1, undefined, undefined]);
    expect(acrescentar(carrinho, { ...CHOPE, name: "Casal", combo: { comboId: "k1" } })).toHaveLength(3);
  });

  it("o que a pessoa montou com outro sabor não vai para baixo do que o cliente pediu", () => {
    const carrinho = [daMesa(refri(COCA)), daMesa(CHOPE, { _key: "c" })];
    expect(acrescentar(carrinho, refri(FANTA)).map((i) => i.combo?.escolhas[0].nome)).toEqual(["Coca", undefined, "Fanta"]);
    expect(acrescentar(carrinho, refri(COCA)).map((i) => i.combo?.escolhas[0].nome)).toEqual(["Coca", "Coca", undefined]);
  });

  // Rodada 343: na linha da pessoa a observação é dela, e o toque soma ali, como sempre foi no computador. O carrinho
  // do celular que volta do aparelho pode ter as duas, com e sem: aí o que entra sem observação vai na que não tem.
  it("com a observação da própria pessoa soma na linha dela; havendo outra sem observação, soma nessa", () => {
    const comObs = { ...CHOPE, qty: 1, obs: ["sem gelo"], _key: "a" };
    expect(resumo(acrescentar([comObs], CHOPE))).toEqual([["Chope", 2, ["sem gelo"], undefined]]);
    const semObs = { ...CHOPE, qty: 1, _key: "b" };
    expect(resumo(acrescentar([comObs, semObs], CHOPE))).toEqual([["Chope", 1, ["sem gelo"], undefined], ["Chope", 2, undefined, undefined]]);
    expect(resumo(acrescentar([comObs, { ...semObs, obs: [] }], CHOPE)).map(([, qtd]) => qtd)).toEqual([1, 2]);
    // A que está sendo escrita já é uma observação.
    expect(acrescentar([{ ...semObs, escrevendo: "sem gelo" }, { ...semObs, _key: "c" }], CHOPE).map((i) => i.qty)).toEqual([1, 2]);
  });

  it("não soma na linha que não pode mais ir: entra outra", () => {
    const carrinho = [{ ...CHOPE, qty: 1, _key: "travada" }];
    expect(acrescentar(carrinho, CHOPE, { podeSomarEm: (i) => i._key !== "travada" })).toHaveLength(2);
  });

  it("cada linha nova tem a sua chave, e o carrinho de antes não muda", () => {
    const carrinho = Object.freeze([Object.freeze(daMesa(CHOPE))]);
    const [, a] = acrescentar(carrinho, CHOPE);
    const [, b] = acrescentar(carrinho, CHOPE);
    expect(a._key).not.toBe(b._key);
    expect(a._key).not.toBe("mesa");
    expect(carrinho).toHaveLength(1);
  });
});

describe("mudarQuantidade, os botões da linha", () => {
  it("o mais da linha do pedido põe na linha da pessoa, com a escolha e sem o que é do pedido nem da tela", () => {
    const linha = daMesa(refri(COCA), { doAparelho: true, levadoAoCaixa: true });
    const depois = mudarQuantidade([linha], 0, 3, { pediu: 2 });
    expect(depois).toEqual([linha, { ...refri(COCA), qty: 1, _key: expect.any(String), escolhasDeAgora: true }]);
    expect(semMarcasDaTela(depois[1])).toEqual({ ...refri(COCA), qty: 1 });
    expect(depois[1]._key).not.toBe("mesa");
    expect(resumo(mudarQuantidade(depois, 0, 3, { pediu: 2 }))).toEqual([["Refri", 2, ["sem gelo"], "ped1"], ["Refri", 2, undefined, undefined]]);
  });

  // Ajuste 2 da revisão: só o item com escolha levava a marca. O produto simples cujo grupo obrigatório saiu do
  // cadastro durante o turno era conferido com as escolhas velhas da tela, e travava o pedido inteiro.
  it("o que nasce do mais é conferido como a linha do pedido, também sem escolha nenhuma; o da grade, não", () => {
    const [, doMais] = mudarQuantidade([daMesa(CHOPE)], 0, 3, { pediu: 2 });
    expect(dependeDasEscolhas(doMais)).toBe(false);
    expect(semMarcasDaTela(doMais)).toEqual({ ...CHOPE, qty: 1 });
    expect(dependeDasEscolhas(acrescentar([daMesa(CHOPE)], CHOPE)[1])).toBe(true);
  });

  // Rodada 343: o que a pessoa está escrevendo na linha do cliente é dela, e não passa para a outra com o mais.
  it("o que está sendo escrito na linha do pedido fica nela", () => {
    const linha = daMesa(CHOPE, { escrevendo: "alergia a limão" });
    const [doCliente, daPessoa] = mudarQuantidade([linha], 0, 3, { pediu: 2 });
    expect(doCliente).toEqual(linha);
    expect(daPessoa).toEqual({ ...CHOPE, qty: 1, _key: expect.any(String), escolhasDeAgora: true });
  });

  it("tirado um por engano, o mais devolve ao pedido até o que o cliente pediu, e só depois passa para a pessoa", () => {
    const pedido = [daMesa(CHOPE, { qty: 3 })];
    const menos = mudarQuantidade(pedido, 0, 2, { pediu: 3 });
    expect(resumo(menos)).toEqual([["Chope", 2, ["sem gelo"], "ped1"]]);
    expect(resumo(mudarQuantidade(menos, 0, 3, { pediu: 3 }))).toEqual([["Chope", 3, ["sem gelo"], "ped1"]]);
    expect(resumo(mudarQuantidade(menos, 0, 5, { pediu: 3 }))).toEqual([["Chope", 3, ["sem gelo"], "ped1"], ["Chope", 2, undefined, undefined]]);
  });

  it("sem saber quanto o cliente pediu, a linha dele não cresce", () => {
    expect(resumo(mudarQuantidade([daMesa(CHOPE)], 0, 3))).toEqual([["Chope", 2, ["sem gelo"], "ped1"], ["Chope", 1, undefined, undefined]]);
  });

  it("menos e lixeira tiram do pedido como sempre, sem mexer na linha da pessoa", () => {
    const carrinho = [daMesa(CHOPE), { ...CHOPE, qty: 1, _key: "minha" }];
    expect(resumo(mudarQuantidade(carrinho, 0, 1, { pediu: 2 }))).toEqual([["Chope", 1, ["sem gelo"], "ped1"], ["Chope", 1, undefined, undefined]]);
    expect(resumo(mudarQuantidade(carrinho, 0, 0, { pediu: 2 }))).toEqual([["Chope", 1, undefined, undefined]]);
  });

  it("na linha da pessoa é o de sempre, com a observação que ela escreveu", () => {
    const carrinho = [daMesa(CHOPE), { ...CHOPE, qty: 1, obs: ["copo alto"], _key: "minha" }];
    expect(resumo(mudarQuantidade(carrinho, 1, 4))).toEqual([["Chope", 2, ["sem gelo"], "ped1"], ["Chope", 4, ["copo alto"], undefined]]);
    expect(mudarQuantidade(carrinho, 1, 0)).toEqual([carrinho[0]]);
    expect(mudarQuantidade(carrinho, 7, 2)).toBe(carrinho);
  });

  it("o mais não soma na linha da pessoa que não pode mais ir", () => {
    const carrinho = [daMesa(CHOPE), { ...CHOPE, qty: 1, _key: "travada" }];
    expect(resumo(mudarQuantidade(carrinho, 0, 3, { pediu: 2, podeSomarEm: (i) => i._key !== "travada" })).map(([, qtd]) => qtd)).toEqual([2, 1, 1]);
  });
});

describe("o que é da pessoa e o que é do cliente", () => {
  it("a linha da pessoa e a do pedido nunca são a mesma, nem as de dois pedidos", () => {
    expect(mesmaLinha(daMesa(CHOPE), CHOPE)).toBe(false);
    expect(mesmaLinha(CHOPE, daMesa(CHOPE))).toBe(false);
    expect(mesmaLinha(daMesa(CHOPE), daMesa(CHOPE, { pedidoDaMesa: "ped2" }))).toBe(false);
    expect(mesmaLinha(daMesa(CHOPE), daMesa(CHOPE, { qty: 1 }))).toBe(true);
    expect(mesmaLinha(CHOPE, { ...CHOPE, price: 1 })).toBe(true);
    expect(mesmaLinha(refri(COCA), refri(FANTA))).toBe(false);
  });

  it("conta o que ela pôs a mais do mesmo item, e diz se foi sem a observação do cliente", () => {
    const pedido = daMesa(refri(COCA));
    const minha = (extra) => ({ ...refri(COCA), qty: 2, _key: "m", ...extra });
    expect(acrescentadoPelaPessoa([pedido, minha(), { ...refri(FANTA), qty: 5 }], pedido)).toEqual({ qtd: 2, semAObservacao: true });
    // No computador ela pode escrever a mesma observação na linha dela.
    expect(acrescentadoPelaPessoa([pedido, minha({ obs: ["sem gelo", "com limão"] })], pedido)).toEqual({ qtd: 2, semAObservacao: false });
    // Segundo ajuste da revisão: o teclado do tablet começa com maiúscula, e o aviso não saía.
    expect(acrescentadoPelaPessoa([pedido, minha({ obs: [" Sem GELO ", "COM limão"] })], pedido)).toEqual({ qtd: 2, semAObservacao: false });
    expect(acrescentadoPelaPessoa([pedido, minha({ obs: ["gelo"] })], pedido)).toEqual({ qtd: 2, semAObservacao: true });
    expect(acrescentadoPelaPessoa([daMesa(refri(COCA), { obs: undefined }), minha()], daMesa(refri(COCA), { obs: undefined }))).toEqual({ qtd: 2, semAObservacao: false });
    expect(acrescentadoPelaPessoa([pedido], pedido)).toEqual({ qtd: 0, semAObservacao: false });
  });
});
