import { describe, it, expect } from "vitest";
import {
  avisoDoCardapioMudado, comoDoAparelho, conferirPedido, dependeDasEscolhas, fraseDaMudanca, fraseNaLinha,
  itemTravado, pedidoDaMesaDepoisDeTirar, resumoDasMudancas, semMarcasDaTela, textoDoQueSaiuDoPedido,
} from "./pedidoConferido";

/** Rodadas 315 (TD102) e 316: o pedido do celular, item a item, e o que a tela diz. */

const SUCO = { id: 1, name: "Suco", price: 12, category: "Bebidas", active: true };
const PAO = { id: 2, name: "Pão", price: 8, category: "Padaria", active: false };
const CALABRESA = { id: 21, name: "Calabresa", price: 0, category: "Sabor", active: false };
const PIZZA = { id: 3, name: "Pizza", price: 40, category: "Pizzas", active: true };
const SABOR = { id: "g", nome: "Sabor", minimo: 1, maximo: 1, origem: "categoria", categoria: "Sabor", regraPreco: "soma", itens: [] };
const CATALOGO = { products: [SUCO, PAO, CALABRESA, PIZZA], combos: [], gruposPorProduto: { 3: [SABOR] } };

const suco = comoDoAparelho({ id: 1, name: "Suco", price: 10, qty: 2 });
const pao = comoDoAparelho({ id: 2, name: "Pão", price: 8, qty: 1 });
const pizza = comoDoAparelho({
  id: 3, name: "Pizza", price: 40, qty: 1, combo: { escolhas: [{ produtoId: 21, nome: "Calabresa", qtd: 1, preco: 0, grupoId: "g", regra: "soma" }] },
});

describe("conferirPedido", () => {
  it("o preço de agora entra no pedido, e a mudança diz o item, o valor de antes e o de agora", () => {
    const r = conferirPedido([suco], CATALOGO);
    expect(r.itens).toEqual([{ ...suco, price: 12 }]);
    expect(r.mudancas).toEqual([expect.objectContaining({ indice: 0, situacao: "mudou", nome: "Suco", de: 10, para: 12, trava: false })]);
  });

  it("o que saiu da venda fica no pedido, marcado, e trava", () => {
    const r = conferirPedido([suco, pao, pizza], CATALOGO);
    expect(r.itens.map((i) => i.name)).toEqual(["Suco", "Pão", "Pizza"]);
    expect(r.mudancas.map((m) => [m.indice, m.situacao, m.trava])).toEqual([[0, "mudou", false], [1, "fora", true], [2, "remontar", true]]);
  });

  // Rodada 316 (decisão do dono): antes só o que tinha voltado do aparelho era conferido.
  it("confere todo item do pedido, o que voltou do aparelho e o posto agora, e a marca de quem voltou não muda", () => {
    const daTela = { id: 2, name: "Pão", price: 8, qty: 1 };
    const sucoDaTela = { id: 1, name: "Suco", price: 10, qty: 1 };
    const r = conferirPedido([daTela, sucoDaTela, suco], CATALOGO);
    expect(r.mudancas.map((m) => [m.indice, m.situacao, m.trava])).toEqual([[0, "fora", true], [1, "mudou", false], [2, "mudou", false]]);
    expect(r.itens).toEqual([daTela, { ...sucoDaTela, price: 12 }, { ...suco, price: 12 }]);
    expect(r.itens.map((i) => i.doAparelho)).toEqual([undefined, undefined, true]);
    expect([daTela, sucoDaTela, pao, suco].map((i) => itemTravado(i, CATALOGO))).toEqual([true, false, true, false]);
  });

  it("sem catálogo confiável não confere nada, e nada do pedido se perde", () => {
    const itens = [suco, pao];
    const r = conferirPedido(itens, null);
    expect(r.itens).toBe(itens);
    expect(r.mudancas).toEqual([]);
    expect(itemTravado(pao, null)).toBe(false);
  });

  it("entrada estranha não lança", () => {
    expect(conferirPedido(undefined, CATALOGO)).toEqual({ itens: [], mudancas: [] });
    expect(conferirPedido(null, null)).toEqual({ itens: [], mudancas: [] });
  });

  // Rodada 343: trocar o preço, avisar que acabou ou pedir outra escolha não mexe no que a pessoa escreveu.
  it("a observação escrita pela pessoa continua no item, mude ele de preço ou não possa mais ir", () => {
    const comObs = [suco, pao, pizza].map((i, n) => ({ ...i, obs: [`alergia ${n}`], escrevendo: "copo alto" }));
    const r = conferirPedido(comObs, CATALOGO);
    expect(r.mudancas).toHaveLength(3);
    expect(r.itens.map((i) => [i.obs, i.escrevendo])).toEqual([0, 1, 2].map((n) => [[`alergia ${n}`], "copo alto"]));
    // Com as escolhas refeitas também: o item é montado de novo, e o que é da pessoa vem junto.
    const disponivel = { ...CATALOGO, products: CATALOGO.products.map((p) => ({ ...p, active: true, price: p.price + 1 })) };
    expect(conferirPedido([comObs[2]], disponivel)).toMatchObject({ itens: [{ price: 41, obs: ["alergia 2"] }], mudancas: [{ situacao: "mudou" }] });
  });

  // O que está no campo vale (rodada 343): para a comanda vai a observação, e nunca a marca do campo.
  it("o que ainda está sendo escrito vai para a comanda como observação", () => {
    expect(semMarcasDaTela({ ...suco, _key: 1.5, escrevendo: " sem gelo " })).toEqual({ id: 1, name: "Suco", price: 10, qty: 2, obs: ["sem gelo"] });
    expect(Object.keys(semMarcasDaTela({ ...suco, escrevendo: "" }))).toEqual(["id", "name", "price", "qty"]);
  });

  it("as marcas da tela não vão para a comanda", () => {
    expect(semMarcasDaTela({ ...suco, _key: 1.5, levadoAoCaixa: true })).toEqual({ id: 1, name: "Suco", price: 10, qty: 2 });
  });
});

// Rodada 316: o item do pedido que o cliente mandou pela mesa (rodada 320) também é conferido.
describe("conferirPedido, o pedido da mesa", () => {
  const daMesa = (item) => ({ ...item, pedidoDaMesa: "ped1" });
  const paoDaMesa = daMesa({ id: 2, name: "Pão", price: 8, qty: 1 });
  const sucoDaMesa = daMesa({ id: 1, name: "Suco", price: 12, qty: 1 });
  const sabor = (grupoId, preco) => ({ escolhas: [{ produtoId: 21, nome: "Calabresa", qtd: 1, preco, grupoId, regra: "soma" }] });
  const pizzaDaMesa = daMesa({ id: 3, name: "Pizza", price: 45, qty: 1, combo: sabor("novo", 5) });
  const HOJE = new Date();
  const comAviso = (id) => ({ ...CATALOGO, products: CATALOGO.products.map((p) => (p.id === id ? { ...p, active: true, acabou: { acabou_por: "Bea", acabou_em: HOJE.toISOString() } } : p)) });

  it("o que saiu da venda trava, e o preço mudado vale o de agora", () => {
    const r = conferirPedido([paoDaMesa, { ...sucoDaMesa, price: 10 }], CATALOGO);
    expect(r.mudancas.map((m) => [m.nome, m.situacao, m.trava])).toEqual([["Pão", "fora", true], ["Suco", "mudou", false]]);
    expect(r.itens[1]).toMatchObject({ price: 12, pedidoDaMesa: "ped1" });
    expect(itemTravado(paoDaMesa, CATALOGO)).toBe(true);
  });

  // O pedido da mesa é montado com as escolhas e os combos lidos na hora em que ele entra; os da
  // tela são de quando ela abriu. Conferir com eles devolveria o preço velho, ou diria que o combo
  // cadastrado depois não existe.
  it("não é conferido com as escolhas e os combos da tela, que podem ser mais velhos que ele", () => {
    const combo = daMesa({ id: null, name: "Casal", price: 70, qty: 1, combo: { comboId: "k-novo", escolhas: [] } });
    const velho = { ...CATALOGO, gruposPorProduto: { 1: [{ ...SABOR, id: "x" }], 3: [{ ...SABOR, id: "velho" }] }, products: CATALOGO.products.map((p) => ({ ...p, active: true })) };
    expect(conferirPedido([pizzaDaMesa, combo, sucoDaMesa], velho)).toEqual({ itens: [pizzaDaMesa, combo, sucoDaMesa], mudancas: [] });
  });

  it("o sabor que acabou, e o que já vem no combo, travam pelo aviso da cozinha, que mora no produto", () => {
    const combo = daMesa({ id: null, name: "Casal", price: 70, qty: 1, combo: { comboId: "k1", produtos: [{ id: 1, nome: "Suco", quantidade: 2 }], escolhas: [] } });
    expect(conferirPedido([pizzaDaMesa, combo], comAviso(21)).mudancas).toEqual([expect.objectContaining({ indice: 0, situacao: "remontar", trava: true })]);
    expect(conferirPedido([pizzaDaMesa, combo], comAviso(1)).mudancas).toEqual([expect.objectContaining({ indice: 1, situacao: "fora", trava: true, porque: expect.stringMatching(/^Suco acabou/) })]);
  });

  it("a frase manda avisar a mesa; com outro item do pedido ficando, a escolha é refeita limpando o carrinho e tocando em Ver pedido", () => {
    const [m] = conferirPedido([paoDaMesa, sucoDaMesa], CATALOGO).mudancas;
    expect(fraseNaLinha(m)).toBe("Pão não está mais à venda. Avise a mesa.");
    expect(fraseDaMudanca(m)).toBe("Pão não está mais à venda. Avise a mesa.");
    const [p] = conferirPedido([pizzaDaMesa, sucoDaMesa], comAviso(21)).mudancas;
    expect(fraseNaLinha(p)).toMatch(/^Calabresa acabou\. Bea avisou às .*\. Avise a mesa\. Para trocar, limpe o carrinho, toque em Ver pedido na aba Comandas e ponha de novo o que você tiver acrescentado\.$/);
  });

  // Montado pela grade, o item novo não leva a marca do pedido: com só ele na comanda, o pedido
  // continuaria na lista e iria outra vez.
  it("sem outro item do pedido ficando, a escolha é refeita pelo próprio pedido, e não pela grade", () => {
    const [pizzaTravada, paoTravado] = conferirPedido([pizzaDaMesa, paoDaMesa], comAviso(21)).mudancas;
    expect(fraseNaLinha(pizzaTravada)).toMatch(/\. Avise a mesa\. Para trocar, tire do pedido e toque em Ver pedido na aba Comandas\.$/);
    expect(fraseNaLinha(paoTravado)).toBe("Pão não está mais à venda. Avise a mesa.");
  });

  // Ajuste 1 da revisão: com um item da pessoa no carrinho, o Ver pedido é barrado (rodada 320).
  it("ficando um item da pessoa, o passo é completo: lançar ou limpar o carrinho antes do Ver pedido; o da pessoa que também trava não conta", () => {
    const doGarcom = { id: 1, name: "Suco", price: 12, qty: 1 };
    const frase = (...itens) => fraseNaLinha(conferirPedido([pizzaDaMesa, ...itens], comAviso(21)).mudancas[0]);
    expect(frase(doGarcom)).toMatch(/\. Avise a mesa\. Para trocar, tire do pedido, lance ou limpe o carrinho, e depois toque em Ver pedido na aba Comandas\.$/);
    expect(frase({ ...paoDaMesa, pedidoDaMesa: undefined })).toMatch(/Para trocar, tire do pedido e toque em Ver pedido/);
  });

  // Ajuste da revisão (segurança B-1 e A-1): montado pela grade, o item não leva a marca do pedido. Se
  // o outro também sai, o pedido volta inteiro para a lista e ele vai duas vezes para a cozinha. A
  // grade também não leva o que o cliente escreveu ("alergia a limão").
  it("nenhum item do pedido da mesa é refeito pela grade, qualquer que seja o outro que fica", () => {
    const portuguesa = { escolhas: [{ produtoId: 22, nome: "Portuguesa", qtd: 1, preco: 0, grupoId: "novo", regra: "soma" }] };
    const outraPizza = { ...pizzaDaMesa, combo: portuguesa };
    const PORTUGUESA = { id: 22, name: "Portuguesa", price: 0, category: "Sabor", active: true };
    const catalogo = { ...comAviso(21), products: [...comAviso(21).products, PORTUGUESA] };
    const comObs = { obs: ["alergia a limão"] };
    for (const [travada, outro] of [
      [pizzaDaMesa, sucoDaMesa], [{ ...pizzaDaMesa, ...comObs }, sucoDaMesa], [pizzaDaMesa, { ...sucoDaMesa, ...comObs }],
      [pizzaDaMesa, outraPizza], [pizzaDaMesa, { ...outraPizza, ...comObs }],
    ]) {
      const [m, ...outras] = conferirPedido([travada, outro], catalogo).mudancas;
      expect(outras).toEqual([]);
      expect(fraseNaLinha(m)).toMatch(/\. Avise a mesa\. Para trocar, limpe o carrinho, toque em Ver pedido na aba Comandas e ponha de novo o que você tiver acrescentado\.$/);
      expect(fraseDaMudanca(m)).not.toMatch(/monte de novo/i);
    }
  });

  // O passo completo: limpar tira também o que a pessoa pôs, na linha dela (rodada 340). A frase é
  // uma só (integração da rodada 316).
  it("com outro item do pedido ficando, diz sempre para pôr de novo o que a pessoa tiver acrescentado", () => {
    const doGarcom = { id: 1, name: "Suco", price: 12, qty: 1 };
    const frase = (...itens) => fraseNaLinha(conferirPedido([pizzaDaMesa, ...itens], comAviso(21)).mudancas[0]);
    const COMPLETA = /\. Avise a mesa\. Para trocar, limpe o carrinho, toque em Ver pedido na aba Comandas e ponha de novo o que você tiver acrescentado\.$/;
    for (const itens of [[sucoDaMesa], [sucoDaMesa, doGarcom], [{ ...sucoDaMesa, qty: 2 }]]) expect(frase(...itens)).toMatch(COMPLETA);
  });

  // Integração: o Ver pedido precisa de internet para pôr o pedido na comanda. Limpar o carrinho antes
  // prenderia o resto do pedido, que podia ir pela fila do aparelho.
  it("sem internet, a troca espera ela voltar, por qualquer caminho; o produto que saiu da venda não muda", () => {
    const semRede = { ...comAviso(21), semInternet: true };
    const doGarcom = { id: 1, name: "Suco", price: 12, qty: 1 };
    const frase = (...itens) => fraseNaLinha(conferirPedido(itens, semRede).mudancas[0]);
    expect(frase(pizzaDaMesa, sucoDaMesa)).toMatch(/\. Avise a mesa\. Para trocar, espere a internet voltar e só então limpe o carrinho, toque em Ver pedido na aba Comandas e ponha de novo o que você tiver acrescentado\.$/);
    expect(frase(pizzaDaMesa)).toMatch(/Para trocar, espere a internet voltar e só então tire do pedido e toque em Ver pedido na aba Comandas\.$/);
    expect(frase(pizzaDaMesa, doGarcom)).toMatch(/Para trocar, espere a internet voltar e só então tire do pedido, lance ou limpe o carrinho, e depois toque em Ver pedido na aba Comandas\.$/);
    expect(frase(paoDaMesa, sucoDaMesa)).toBe("Pão não está mais à venda. Avise a mesa.");
    // O item da pessoa se monta de novo pela grade, que funciona sem internet.
    expect(frase({ ...pizzaDaMesa, pedidoDaMesa: undefined })).toMatch(/acabou\. Bea avisou às .*\. Monte de novo com outra escolha\.$/);
  });

  // Ajuste 1 da revisão: o item da mesa só depende dos produtos, e eles já vieram.
  it("com as escolhas da tela a caminho, só o item do pedido da mesa é conferido; o resto espera por elas", () => {
    const aCaminho = { ...CATALOGO, combos: null, gruposPorProduto: null, escolhasACaminho: true };
    const daTela = { id: 2, name: "Pão", price: 8, qty: 1 };
    const itens = [daTela, paoDaMesa, { ...sucoDaMesa, price: 10 }, suco];
    const r = conferirPedido(itens, aCaminho);
    expect(r.mudancas.map((m) => [m.indice, m.situacao])).toEqual([[1, "fora"], [2, "mudou"]]);
    expect(r.itens.map((i) => i.price)).toEqual([8, 8, 12, 10]);
    expect(itens.map((i) => itemTravado(i, aCaminho))).toEqual([false, true, false, false]);
    expect(itens.map(dependeDasEscolhas)).toEqual([true, false, false, true]);
  });

  it("a escolha do combo, que a grade do celular não tem, também é refeita pelo próprio pedido", () => {
    const combo = daMesa({ id: null, name: "Casal", price: 70, qty: 1, combo: { comboId: "k1", ...sabor("g", 0) } });
    const [m] = conferirPedido([combo, sucoDaMesa], comAviso(21)).mudancas;
    expect(fraseNaLinha(m)).toMatch(/\. Avise a mesa\. Para trocar, limpe o carrinho, toque em Ver pedido na aba Comandas e ponha de novo o que você tiver acrescentado\.$/);
  });
});

describe("o que a tela diz", () => {
  const { mudancas } = conferirPedido([suco, pao, pizza], CATALOGO);

  it("cada mudança pelo nome, com o que aconteceu", () => {
    expect(mudancas.map(fraseDaMudanca)).toEqual([
      "Suco mudou de preço: era R$ 10,00, agora é R$ 12,00.",
      "Pão não está mais à venda.",
      "Pizza (Calabresa): Calabresa não está mais à venda. Monte de novo com outra escolha.",
    ]);
  });

  it("na linha do item, sem repetir o nome dele", () => {
    expect(mudancas.map(fraseNaLinha)).toEqual([
      "Mudou de preço, era R$ 10,00.",
      "Pão não está mais à venda.",
      "Calabresa não está mais à venda. Monte de novo com outra escolha.",
    ]);
  });

  // Ajuste da revisão (segurança A-2): a quantidade some com o item, e a tela pede para montar de novo.
  it("a quantidade do que trava vai com o nome quando passa de 1; com 1, o texto é o de sempre", () => {
    const de = (qty) => conferirPedido([{ ...pao, qty }, { ...pizza, qty }], CATALOGO).mudancas;
    const ANTES = ["Pão não está mais à venda.", "Pizza (Calabresa): Calabresa não está mais à venda. Monte de novo com outra escolha."];
    expect(de(1).map(fraseDaMudanca)).toEqual(ANTES);
    // A espera de uma versão antiga pode vir sem a quantidade.
    expect(de(undefined).map(fraseDaMudanca)).toEqual(ANTES);
    expect(de(3).map(fraseDaMudanca)).toEqual(["3× Pão: Pão não está mais à venda.", `3× ${ANTES[1]}`]);
    expect(textoDoQueSaiuDoPedido(de(1))).toBe("Pão e Pizza (Calabresa) saíram do pedido.");
    expect(textoDoQueSaiuDoPedido(de(3))).toBe("3× Pão e 3× Pizza (Calabresa) saíram do pedido.");
    expect(textoDoQueSaiuDoPedido([de(3)[1]], { comanda: "7" })).toBe("3× Pizza (Calabresa) saiu do pedido da Comanda 7.");
  });

  it("no carrinho, a linha do item já mostra a quantidade, e a frase não a repete", () => {
    expect(conferirPedido([{ ...pao, qty: 3 }], CATALOGO).mudancas.map(fraseNaLinha)).toEqual(["Pão não está mais à venda."]);
  });

  it("as escolhas que mudaram no cardápio pedem para montar de novo", () => {
    const [m] = conferirPedido([pizza], { ...CATALOGO, gruposPorProduto: {} }).mudancas;
    expect(fraseDaMudanca(m)).toBe("As escolhas de Pizza mudaram no cardápio. Monte de novo.");
  });

  it("o resumo diz o que fazer com o que trava, e que o total já é o de agora", () => {
    expect(resumoDasMudancas([])).toBeNull();
    expect(resumoDasMudancas(mudancas)).toBe("Para lançar, tire do pedido os 2 itens que não podem ir. 1 item mudou de preço, e o total já é o de agora.");
    expect(resumoDasMudancas([mudancas[1]])).toBe("Para lançar, tire do pedido o item que não pode ir.");
    expect(resumoDasMudancas([mudancas[0], mudancas[0]])).toBe("2 itens mudaram de preço, e o total já é o de agora.");
  });

  it("a linha da tela principal aponta o carrinho, e a espera pela comanda dela", () => {
    const espera = (comanda, m = mudancas) => ({ comanda, mudancas: m });
    expect(avisoDoCardapioMudado([], [espera("7", [])])).toBeNull();
    expect(avisoDoCardapioMudado(mudancas, [])).toBe("O cardápio mudou: confira o carrinho antes de lançar.");
    expect(avisoDoCardapioMudado([], [espera("7"), espera("9", [])])).toBe("O cardápio mudou: confira a Comanda 7 antes de enviar.");
    expect(avisoDoCardapioMudado([], [espera("7"), espera("Balcão")])).toBe("O cardápio mudou: confira a Comanda 7 e a comanda Balcão antes de enviar.");
    expect(avisoDoCardapioMudado([], [espera("7"), espera("8"), espera("9")])).toBe("O cardápio mudou: confira a Comanda 7, a Comanda 8 e a Comanda 9 antes de enviar.");
    expect(avisoDoCardapioMudado(mudancas, [espera("7")])).toBe("O cardápio mudou: confira o carrinho antes de lançar, e a Comanda 7 antes de enviar.");
  });

  it("ao tirar, diz o que saiu, e de onde quando é da espera", () => {
    expect(textoDoQueSaiuDoPedido([mudancas[1]])).toBe("Pão saiu do pedido.");
    expect(textoDoQueSaiuDoPedido([mudancas[1], mudancas[2]])).toBe("Pão e Pizza (Calabresa) saíram do pedido.");
    expect(textoDoQueSaiuDoPedido([mudancas[1]], { vazio: true })).toBe("Pão saiu do pedido, e não sobrou nada nele.");
    expect(textoDoQueSaiuDoPedido([mudancas[1]], { comanda: "7" })).toBe("Pão saiu do pedido da Comanda 7.");
    expect(textoDoQueSaiuDoPedido([mudancas[1]], { pedidoDaMesa: "ficou" })).toBe("Pão saiu do pedido. Avise a mesa.");
    expect(textoDoQueSaiuDoPedido([mudancas[1]], { vazio: true, pedidoDaMesa: "voltou" })).toBe(
      "Pão saiu do pedido, e não sobrou nada nele. O pedido da mesa continua na aba Comandas: toque em Ver pedido para lançar de novo ou avisar a mesa.",
    );
    expect(textoDoQueSaiuDoPedido([mudancas[1]], { comanda: "Balcão", vazio: true })).toBe("Pão saiu do pedido da comanda Balcão, e não sobrou nada nele.");
  });

  // Rodada 340: o mesmo item tem duas linhas, a do cliente e a da pessoa, e as duas podem travar juntas.
  it("ao tirar as duas linhas do mesmo item, diz o nome uma vez, com a quantidade das duas", () => {
    const { mudancas: doisPaes } = conferirPedido([{ ...PAO, qty: 2, obs: ["bem tostado"], pedidoDaMesa: "ped1" }, { ...PAO, qty: 1 }], CATALOGO);
    expect(doisPaes.map((m) => m.trava)).toEqual([true, true]);
    expect(doisPaes.map(fraseNaLinha)).toEqual([expect.stringMatching(/Avise a mesa\.$/), expect.not.stringMatching(/mesa/)]);
    expect(textoDoQueSaiuDoPedido(doisPaes)).toBe("3× Pão saiu do pedido.");
    expect(textoDoQueSaiuDoPedido([...doisPaes, mudancas[2]])).toBe("3× Pão e Pizza (Calabresa) saíram do pedido.");
  });

  // Ajuste 1 da revisão.
  it("ao tirar do pedido da mesa, com um item da pessoa ficando, diz para lançar ou limpar o carrinho antes do Ver pedido", () => {
    expect(textoDoQueSaiuDoPedido([mudancas[1]], { pedidoDaMesa: "depois" })).toBe(
      "Pão saiu do pedido. O pedido da mesa continua na aba Comandas. Lance ou limpe o carrinho primeiro, e depois toque em Ver pedido para lançar de novo ou avisar a mesa.",
    );
  });

  it("ao tirar a escolha que acabou, o aviso repete por onde trocar, porque a linha do item já saiu", () => {
    const [, , pizzaFora] = mudancas;
    const frase = (pedidoDaMesa) => textoDoQueSaiuDoPedido([pizzaFora], { pedidoDaMesa });
    expect(frase("limpar")).toBe("Pizza (Calabresa) saiu do pedido. Avise a mesa. Para trocar, limpe o carrinho, toque em Ver pedido na aba Comandas e ponha de novo o que você tiver acrescentado.");
    // Ajuste da revisão: com o carrinho vazio e outro por escolher, não há o que limpar.
    expect(frase("antesDeLancar")).toBe("Pizza (Calabresa) saiu do pedido. Avise a mesa. Para trocar, toque em Ver pedido na aba Comandas antes de lançar.");
    // Integração: tirado sem internet, a troca também espera ela voltar.
    expect(textoDoQueSaiuDoPedido([{ ...pizzaFora, semInternet: true }], { pedidoDaMesa: "antesDeLancar" }))
      .toBe("Pizza (Calabresa) saiu do pedido. Avise a mesa. Para trocar, espere a internet voltar e só então toque em Ver pedido na aba Comandas antes de lançar.");
  });

  it("o que dizer do pedido da mesa depois de tirar vem do que saiu, do que ficou e do que falta escolher", () => {
    const daMesa = { pedidoDaMesa: "ped1" };
    const daPessoa = {};
    const escolha = { situacao: "remontar", mesa: "pedido" };
    const produto = { situacao: "fora", mesa: "pedido" };
    const de = (tirado, ficam, falta) => pedidoDaMesaDepoisDeTirar([tirado], ficam, falta);
    // Nada dele saiu.
    expect(de({ situacao: "remontar" }, [daMesa])).toBeUndefined();
    // Ele saiu da mão.
    expect([de(escolha, []), de(escolha, [daPessoa]), de(produto, []), de(produto, [daPessoa])]).toEqual(["voltou", "depois", "voltou", "depois"]);
    // Ele segue na mão, e o produto que saiu da venda não tem o que trocar.
    expect([de(produto, [daMesa]), de(produto, [], true), de(produto, [daPessoa], true)]).toEqual(["ficou", "ficou", "ficou"]);
    // A escolha se troca pelo próprio pedido, enquanto ele não é lançado.
    expect([de(escolha, [daMesa]), de(escolha, [daMesa, daPessoa]), de(escolha, [], true), de(escolha, [daPessoa], true)])
      .toEqual(["limpar", "limpar", "antesDeLancar", "limpar"]);
    // A escolha que saiu era do item da pessoa: a do pedido não tem o que trocar.
    expect(pedidoDaMesaDepoisDeTirar([produto, { situacao: "remontar" }], [daMesa])).toBe("ficou");
  });

  it("diz a comanda que o lançamento parado deixou aberta sem itens, e o que fazer com ela", () => {
    expect(textoDoQueSaiuDoPedido([mudancas[1]], { vazio: true, ficouAberta: "12" })).toBe(
      "Pão saiu do pedido, e não sobrou nada nele. A Comanda 12 ficou aberta, sem itens: use no próximo pedido, ou peça ao caixa para cancelar.",
    );
    expect(textoDoQueSaiuDoPedido([mudancas[1]], { vazio: true, comanda: "Balcão", ficouAberta: "Balcão" })).toMatch(/ A comanda Balcão ficou aberta, sem itens:/);
  });
});
