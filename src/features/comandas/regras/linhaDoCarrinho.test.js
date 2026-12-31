import { describe, it, expect } from "vitest";
import { acrescentadoPelaPessoa, acrescentar, mesmaLinha, mudarQuantidade, unidadesComAsDele } from "./linhaDoCarrinho";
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

  // Rodada 349 (decisão do dono de 2026-12-30): tocar de novo num Chope que já está sem gelo fazia dois sem gelo. O
  // toque no cardápio nunca leva a observação que a pessoa escreveu: soma na linha dela sem nenhuma, ou cria uma.
  describe("nunca leva a observação que já está escrita", () => {
    const comObs = { ...CHOPE, qty: 1, obs: ["sem gelo"], _key: "a" };
    const semObs = { ...CHOPE, qty: 1, _key: "b" };

    it("só com a linha que tem observação, cria outra sem nenhuma, e a de antes fica como estava", () => {
      const depois = acrescentar([comObs], CHOPE);
      expect(depois[0]).toBe(comObs);
      expect(depois[1]).toEqual({ ...CHOPE, qty: 1, _key: expect.any(String) });
      // O toque seguinte soma na sem observação, e não abre uma terceira.
      expect(resumo(acrescentar(depois, CHOPE))).toEqual([["Chope", 1, ["sem gelo"], undefined], ["Chope", 2, undefined, undefined]]);
    });

    it("havendo as duas, soma na que não tem, em qualquer ordem; a que ficou com a lista vazia não tem", () => {
      expect(resumo(acrescentar([comObs, semObs], CHOPE)).map(([, qtd]) => qtd)).toEqual([1, 2]);
      expect(resumo(acrescentar([semObs, comObs], CHOPE)).map(([, qtd]) => qtd)).toEqual([2, 1]);
      expect(resumo(acrescentar([comObs, { ...semObs, obs: [] }], CHOPE)).map(([, qtd]) => qtd)).toEqual([1, 2]);
    });

    it("a que está sendo escrita, sem confirmar, já é uma observação; o campo aberto e vazio, não", () => {
      const escrevendo = { ...semObs, escrevendo: "sem gelo" };
      const depois = acrescentar([escrevendo], CHOPE);
      expect(depois[0]).toBe(escrevendo);
      expect(depois[1]).toEqual({ ...CHOPE, qty: 1, _key: expect.any(String) });
      expect(acrescentar([escrevendo, { ...semObs, _key: "c" }], CHOPE).map((i) => i.qty)).toEqual([1, 2]);
      expect(acrescentar([{ ...semObs, escrevendo: "" }], CHOPE).map((i) => i.qty)).toEqual([2]);
    });

    it("com o sabor e com o combo é igual, e cada sabor continua na sua linha", () => {
      const casal = { ...CHOPE, name: "Casal", combo: { comboId: "k1", escolhas: [] } };
      const carrinho = [{ ...refri(COCA), qty: 1, obs: ["com limão"], _key: "r" }, { ...casal, qty: 1, obs: ["sem gelo"], _key: "k" }];
      const quem = (itens) => itens.map((i) => [i.combo.escolhas[0]?.nome ?? i.name, i.qty, i.obs]);
      expect(quem(acrescentar(carrinho, refri(COCA)))).toEqual([["Coca", 1, ["com limão"]], ["Coca", 1, undefined], ["Casal", 1, ["sem gelo"]]]);
      expect(quem(acrescentar(carrinho, casal))).toEqual([["Coca", 1, ["com limão"]], ["Casal", 1, ["sem gelo"]], ["Casal", 1, undefined]]);
      expect(quem(acrescentar(carrinho, refri(FANTA))).at(-1)).toEqual(["Fanta", 1, undefined]);
    });

    // Para a pessoa ver para onde foi. Antes só a do pedido da mesa tinha a nova logo abaixo.
    it("a linha nova entra logo abaixo da última do mesmo item, e não no fim do carrinho", () => {
      const batata = { id: 3, name: "Batata", price: 20, qty: 1, _key: "z" };
      const deQuem = (itens) => acrescentar(itens, CHOPE).map((i) => [i.name, i.obs?.[0]]);
      expect(deQuem([comObs, batata])).toEqual([["Chope", "sem gelo"], ["Chope", undefined], ["Batata", undefined]]);
      expect(deQuem([comObs, batata, { ...comObs, obs: ["copo alto"], _key: "c" }, { ...batata, _key: "y" }]))
        .toEqual([["Chope", "sem gelo"], ["Batata", undefined], ["Chope", "copo alto"], ["Chope", undefined], ["Batata", undefined]]);
      // A que não pode mais ir também mostra o lugar: a nova fica ao lado dela.
      expect(acrescentar([semObs, batata], CHOPE, { podeSomarEm: (i) => i._key !== "b" }).map((i) => i.name)).toEqual(["Chope", "Chope", "Batata"]);
    });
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

  // Rodada 349: o caminho de "dois sem gelo" é o mais da linha, e o toque no cardápio é o de "um sem nada".
  it("o mais da linha com observação soma nela, com a observação, também com a outra ao lado", () => {
    const carrinho = [{ ...CHOPE, qty: 1, obs: ["sem gelo"], _key: "a" }, { ...CHOPE, qty: 1, _key: "b" }];
    expect(resumo(mudarQuantidade(carrinho, 0, 2))).toEqual([["Chope", 2, ["sem gelo"], undefined], ["Chope", 1, undefined, undefined]]);
    expect(resumo(mudarQuantidade(carrinho.slice(0, 1), 0, 2))).toEqual([["Chope", 2, ["sem gelo"], undefined]]);
  });

  it("o mais da linha do cliente não soma na da pessoa que tem observação: vai para a sem nenhuma, ou para uma nova", () => {
    const minha = { ...CHOPE, qty: 1, obs: ["copo alto"], _key: "minha" };
    const pedido = daMesa(CHOPE);
    const depois = mudarQuantidade([pedido, minha], 0, 3, { pediu: 2 });
    expect(resumo(depois)).toEqual([["Chope", 2, ["sem gelo"], "ped1"], ["Chope", 1, ["copo alto"], undefined], ["Chope", 1, undefined, undefined]]);
    expect(resumo(mudarQuantidade(depois, 0, 4, { pediu: 2 })).map(([, qtd]) => qtd)).toEqual([2, 1, 3]);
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

  const pedido = daMesa(refri(COCA));
  const minha = (extra) => ({ ...refri(COCA), qty: 2, _key: "m", ...extra });

  it("conta o que ela pôs a mais do mesmo item, e quanto disso foi sem a observação do cliente", () => {
    const conta = (...itens) => { const { qtd, linhas, qtdSemEla } = acrescentadoPelaPessoa([pedido, ...itens], pedido); return [qtd, linhas, qtdSemEla]; };
    expect(conta(minha(), { ...refri(FANTA), qty: 5 })).toEqual([2, 1, 2]);
    // No computador ela pode escrever a mesma observação na linha dela.
    expect(conta(minha({ obs: ["sem gelo", "com limão"] }))).toEqual([2, 1, 0]);
    // Segundo ajuste da revisão: o teclado do tablet começa com maiúscula, e o aviso não saía.
    expect(conta(minha({ obs: [" Sem GELO ", "COM limão"] }))).toEqual([2, 1, 0]);
    expect(conta(minha({ obs: ["gelo"] }))).toEqual([2, 1, 2]);
    expect(conta()).toEqual([0, 0, 0]);
    // Rodada 349: a pessoa passa a ter mais de uma linha do mesmo item, e só parte pode ter ido sem.
    expect(conta(minha({ obs: ["sem gelo"] }), minha({ qty: 1 }))).toEqual([3, 2, 1]);
    const semObs = daMesa(refri(COCA), { obs: undefined });
    expect(acrescentadoPelaPessoa([semObs, minha()], semObs)).toEqual({ qtd: 2, linhas: 1, qtdSemEla: 0, semAObservacao: false });
  });

  // Rodada 349: o aviso de que a observação do cliente ficou para trás (`avisoDoQueFicou`). O toque que põe mais um cria
  // agora a linha sem observação, e ele voltaria a cada Chope a mais, já com a alergia escrita no que a leva.
  it("a observação do cliente ficou para trás enquanto as unidades com ela não chegam às que ele pediu", () => {
    const falta = (pediu, ...itens) => acrescentadoPelaPessoa(itens, { ...pedido, qty: pediu }).semAObservacao;
    const com = (qty) => minha({ obs: ["Sem gelo"], qty });
    const sem = (qty) => minha({ qty });
    expect(falta(1, sem(1))).toBe(true);
    expect(falta(1, com(1), sem(3))).toBe(false);
    // Refazendo os dois que ele pediu: o segundo toque não leva a observação do primeiro.
    expect(falta(2, com(1))).toBe(false);
    expect(falta(2, com(1), sem(1))).toBe(true);
    expect(falta(2, com(1), com(1))).toBe(false);
    expect(falta(1)).toBe(false);
  });

  // Integração da rodada 349: a unidade que já levava a alergia, para outra pessoa da mesa, contava pela do cliente.
  it("a unidade que a pessoa já tinha com a observação não faz as vezes da que o cliente pediu", () => {
    const doCliente = { ...pedido, obs: ["sem gelo", "com limão"], qty: 1 };
    const dele = minha({ obs: ["Sem gelo"], qty: 1 });
    expect(unidadesComAsDele([doCliente, dele, minha()], doCliente)).toEqual([1, 0]);
    const falta = (jaLevavam, ...itens) => acrescentadoPelaPessoa(itens, { ...pedido, qty: 1 }, undefined, jaLevavam).semAObservacao;
    expect(falta([1], dele)).toBe(false);
    expect(falta([1], dele, minha({ qty: 1 }))).toBe(true);
    expect(falta([1], dele, minha({ obs: ["sem gelo"], qty: 1 }), minha({ qty: 1 }))).toBe(false);
  });
});
