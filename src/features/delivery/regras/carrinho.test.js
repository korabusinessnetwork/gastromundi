// Rodada do delivery de 18/12/2026. A maior parte das regras deste arquivo
// tem prova em delivery.test.js (pelo reexporte); aqui ficam as que
// nasceram nesta rodada: dinheiro no centavo, crédito ou débito, e o texto
// do combo.
import { describe, it, expect } from "vitest";
import {
  calcularSubtotal,
  calcularTroco,
  faltaParaMinimo,
  itensDoCombo,
  montarLinhaDaSacola,
  podeAumentarItem,
  podeAumentarOpcao,
  precoLinha,
  QTD_MAXIMA_DA_OPCAO,
  QTD_MAXIMA_DO_ITEM,
  revisarSacola,
  textoDoCombo,
  tipoDeCartaoValido,
  TIPOS_DE_CARTAO,
  tituloDosCombos,
  totalDoPedido,
  trocoAbaixoDoTotal,
} from "./carrinho";

const linha = (preco, qtd = 1) => ({ preco, qtd, complementosEscolhidos: [] });

describe("dinheiro da vitrine no centavo", () => {
  it("R$ 1,90 + R$ 14,20 + R$ 3,90 somam R$ 20,00 exatos", () => {
    // Em ponto flutuante dava 19,999999999999996.
    expect(1.9 + 14.2 + 3.9).not.toBe(20);
    expect(calcularSubtotal([linha(1.9), linha(14.2), linha(3.9)])).toBe(20);
  });

  it("pedido que bate exatamente o mínimo não fica faltando nada", () => {
    const subtotal = calcularSubtotal([linha(1.9), linha(14.2), linha(3.9)]);
    expect(faltaParaMinimo(subtotal, 20)).toBe(0);
    // E o resíduo do ponto flutuante cru também não vira "Faltam R$ 0,00".
    expect(faltaParaMinimo(19.999999999999996, 20)).toBe(0);
  });

  it("abaixo do mínimo diz quanto falta, no centavo", () => {
    expect(faltaParaMinimo(19.9, 20)).toBe(0.1);
    expect(faltaParaMinimo(12.3, 25.5)).toBe(13.2);
    expect(faltaParaMinimo(30, 0)).toBe(0);
    expect(faltaParaMinimo(30, null)).toBe(0);
  });

  it("a linha sai no centavo (3 × 4,10 é 12,30, não 12,299999999999999)", () => {
    expect(4.1 * 3).not.toBe(12.3);
    expect(precoLinha(linha(4.1, 3))).toBe(12.3);
  });

  it("o total do pedido não carrega o resíduo da soma", () => {
    // 4,90 + 4,90 + 5,90 em ponto flutuante é 15,700000000000001.
    expect(4.9 + 4.9 + 5.9).not.toBe(15.7);
    expect(totalDoPedido(4.9 + 4.9, 5.9)).toBe(15.7);
    expect(totalDoPedido(25, 0)).toBe(25);
    expect(totalDoPedido(undefined, undefined)).toBe(0);
  });

  it("troco igual ao total é quem paga exato, não é erro", () => {
    const total = 4.9 + 4.9 + 5.9;
    expect(trocoAbaixoDoTotal("15,70", total)).toBe(false);
    expect(calcularTroco("15,70", total)).toBe(0);
  });

  it("troco um centavo abaixo do total é erro", () => {
    expect(trocoAbaixoDoTotal("15,69", 15.7)).toBe(true);
  });

  it("troco vazio ou zero não é erro, o campo é opcional", () => {
    expect(trocoAbaixoDoTotal("", 15.7)).toBe(false);
    expect(trocoAbaixoDoTotal(null, 15.7)).toBe(false);
    expect(trocoAbaixoDoTotal("0", 15.7)).toBe(false);
  });

  it("o troco a levar sai no centavo", () => {
    // 20 - 15,700000000000001 em ponto flutuante é 4,299999999999999.
    expect(calcularTroco("20,00", 4.9 + 4.9 + 5.9)).toBe(4.3);
    expect(calcularTroco("50", 32.5)).toBe(17.5);
  });
});

describe("crédito ou débito", () => {
  it("as duas respostas, na ordem da tela", () => {
    expect(TIPOS_DE_CARTAO.map((t) => t.id)).toEqual(["credito", "debito"]);
    expect(TIPOS_DE_CARTAO.map((t) => t.nome)).toEqual(["Crédito", "Débito"]);
  });

  it("só os dois valores que o banco aceita valem", () => {
    expect(tipoDeCartaoValido("credito")).toBe(true);
    expect(tipoDeCartaoValido("debito")).toBe(true);
    expect(tipoDeCartaoValido("")).toBe(false);
    expect(tipoDeCartaoValido("Crédito")).toBe(false);
    expect(tipoDeCartaoValido(undefined)).toBe(false);
  });
});

describe("o que vem no combo", () => {
  it("um item por linha, com a quantidade quando passa de um", () => {
    expect(
      itensDoCombo([
        { nome: "X-Burguer", qtd: 1 },
        { nome: " Coca ", qtd: 1 },
        { nome: "Batata P", qtd: 2 },
      ])
    ).toEqual(["X-Burguer", "Coca", "2x Batata P"]);
  });

  it("numa linha só para o card", () => {
    expect(textoDoCombo([{ nome: "X-Burguer", qtd: 1 }, { nome: "Batata P", qtd: 2 }])).toBe(
      "X-Burguer, 2x Batata P"
    );
  });

  it("sem inclui, ou com item sem nome, não inventa linha", () => {
    expect(itensDoCombo([])).toEqual([]);
    expect(itensDoCombo(null)).toEqual([]);
    expect(itensDoCombo(undefined)).toEqual([]);
    expect(itensDoCombo([{ nome: "", qtd: 1 }, { qtd: 2 }])).toEqual([]);
    expect(textoDoCombo(undefined)).toBe("");
  });

  it("quantidade ausente ou estranha conta como uma", () => {
    expect(itensDoCombo([{ nome: "Coca" }, { nome: "Suco", qtd: "x" }])).toEqual(["Coca", "Suco"]);
  });
});

describe("título da seção de combos", () => {
  const comGrupo = { combo_id: "a", grupos: [{ id: "g", itens: [] }] };
  const semGrupo = { combo_id: "b", grupos: [] };

  it("'Monte seu combo' só quando todo combo tem escolha", () => {
    expect(tituloDosCombos([comGrupo])).toBe("Monte seu combo");
    expect(tituloDosCombos([comGrupo, comGrupo])).toBe("Monte seu combo");
  });

  it("com algum combo fechado, ou sem grupo nenhum, é só 'Combos'", () => {
    expect(tituloDosCombos([comGrupo, semGrupo])).toBe("Combos");
    expect(tituloDosCombos([semGrupo])).toBe("Combos");
    expect(tituloDosCombos([{ combo_id: "c" }])).toBe("Combos");
    expect(tituloDosCombos([])).toBe("Combos");
  });
});

// O servidor recusa a linha acima de 500 unidades e a opção acima de 500
// porções (c_teto_item e c_teto_porcoes da 20270204). A tela para o "+" no
// mesmo número, para o cliente não montar o que vai ser recusado no fim.
describe("tetos de quantidade, os mesmos do servidor", () => {
  it("a linha da sacola e o item do modal param em 500", () => {
    expect(QTD_MAXIMA_DO_ITEM).toBe(500);
    expect(podeAumentarItem(1)).toBe(true);
    expect(podeAumentarItem(499)).toBe(true);
    expect(podeAumentarItem(500)).toBe(false);
    expect(podeAumentarItem(501)).toBe(false);
    // Linha antiga sem quantidade conta como vazia, e pode subir.
    expect(podeAumentarItem(undefined)).toBe(true);
    expect(podeAumentarItem("3")).toBe(true);
  });

  it("no grupo sem máximo, a opção para no teto de porções", () => {
    const semMaximo = { max: 0 };
    expect(QTD_MAXIMA_DA_OPCAO).toBe(500);
    expect(podeAumentarOpcao(semMaximo, { cal: 21 }, "cal")).toBe(true);
    expect(podeAumentarOpcao(semMaximo, { cal: 499 }, "cal")).toBe(true);
    expect(podeAumentarOpcao(semMaximo, { cal: 500 }, "cal")).toBe(false);
    // O teto é por opção: outra opção do mesmo grupo continua livre.
    expect(podeAumentarOpcao(semMaximo, { cal: 500 }, "por")).toBe(true);
    expect(podeAumentarOpcao({}, {}, "cal")).toBe(true);
  });

  it("o cento de salgados vai até 100 porções, contadas no grupo", () => {
    const cento = { min: 100, max: 100 };
    // 50 de um e 49 de outro: cabe mais um, de qualquer sabor.
    expect(podeAumentarOpcao(cento, { cox: 50, kib: 49 }, "kib")).toBe(true);
    expect(podeAumentarOpcao(cento, { cox: 50, kib: 49 }, "cox")).toBe(true);
    // Cento fechado: nenhum sabor sobe mais.
    expect(podeAumentarOpcao(cento, { cox: 50, kib: 50 }, "cox")).toBe(false);
    expect(podeAumentarOpcao(cento, { cox: 50, kib: 50 }, "esf")).toBe(false);
  });
});

// Rodada 232: a linha da sacola passou a ter um lugar só. O ProdutoModal e o
// "Pedir de novo" montam pela mesma função.
describe("montarLinhaDaSacola", () => {
  const PRODUTO = {
    produto_id: 7,
    nome: "Pizza Grande",
    preco: "10",
    grupos: [
      {
        id: "g1", nome: "Sabores", min: 1, max: 2, regra: "maior",
        itens: [{ id: 31, nome: "Calabresa", preco: 40 }, { id: 32, nome: "Portuguesa", preco: 60 }],
        subgrupos: [{ id: "g2", nome: "Borda", min: 0, max: 1, itens: [{ id: "b", nome: "Catupiry", preco: 8 }] }],
      },
    ],
  };

  it("leva o grupo e a regra de cada escolha, inclusive a de subgrupo, e apara a observação", () => {
    expect(montarLinhaDaSacola(PRODUTO, { g1: { 31: 1, 32: 0 }, g2: { b: 1 } }, { qtd: 2, obs: "  sem azeitona " })).toEqual({
      produto_id: 7,
      combo_id: null,
      nome: "Pizza Grande",
      preco: 10,
      qtd: 2,
      complementosEscolhidos: [
        { id: 31, nome: "Calabresa", preco: 40, qtd: 1, grupoId: "g1", regra: "maior" },
        { id: "b", nome: "Catupiry", preco: 8, qtd: 1, grupoId: "g2", regra: "soma" },
      ],
      obs: "sem azeitona",
    });
  });

  it("o subgrupo que aparece em dois lugares conta uma vez, como o servidor conta", () => {
    const borda = PRODUTO.grupos[0].subgrupos[0];
    const repetido = { ...PRODUTO, grupos: [...PRODUTO.grupos, { id: "g3", nome: "Extras", min: 0, max: 0, itens: [], subgrupos: [borda] }] };
    const linha = montarLinhaDaSacola(repetido, { g2: { b: 1 } }, { qtd: 1, obs: "" });
    expect(linha.complementosEscolhidos).toHaveLength(1);
  });
});

// Ajuste da revisão da rodada 232: o combo do dia trocado pelo dono entrava na
// sacola, pelo Pedir de novo, sem dizer o que vem nele hoje.
describe("revisarSacola, o que vem na linha hoje", () => {
  const cardapioCom = (combo, produto = {}) => ({
    produtos: [{ produto_id: 7, nome: "Prato do dia", preco: 25, descricao: "Peixe frito, arroz e salada", grupos: [], ...produto }],
    combos: [{ combo_id: "c1", nome: "Combo do dia", preco: 30, grupos: [], inclui: [{ nome: "Peixe frito", qtd: 1 }, { nome: "Suco", qtd: 2 }], ...combo }],
  });
  const doCombo = (extra) => ({ _linha: "L1", combo_id: "c1", produto_id: null, nome: "Combo do dia", preco: 30, qtd: 1, ...extra });
  const doProduto = (extra) => ({ _linha: "L2", combo_id: null, produto_id: 7, nome: "Prato do dia", preco: 25, qtd: 1, ...extra });
  const primeira = (item, cardapio) => revisarSacola([item], cardapio).linhas[0];

  it("toda linha de combo diz o que vem nele no cardápio de agora", () => {
    expect(primeira(doCombo(), cardapioCom())).toMatchObject({ situacao: "ok", vemNoCombo: "Peixe frito, 2x Suco" });
    // O dono troca o conteúdo com a sacola aberta: a linha acompanha.
    expect(primeira(doCombo(), cardapioCom({ inclui: [{ nome: "Frango", qtd: 1 }] })).vemNoCombo).toBe("Frango");
  });

  it("a descrição do produto só na linha refeita: quem adicionou pelo cardápio acabou de ler", () => {
    expect(primeira(doProduto({ refeita: true }), cardapioCom()).descricaoHoje).toBe("Peixe frito, arroz e salada");
    expect(primeira(doProduto(), cardapioCom()).descricaoHoje).toBe("");
  });

  it("combo refeito com o conteúdo na tela não repete a descrição, e sem o conteúdo mostra ela", () => {
    const descrito = { descricao: "O de hoje é peixe" };
    expect(primeira(doCombo({ refeita: true }), cardapioCom(descrito))).toMatchObject({ vemNoCombo: "Peixe frito, 2x Suco", descricaoHoje: "" });
    expect(primeira(doCombo({ refeita: true }), cardapioCom({ ...descrito, inclui: undefined }))).toMatchObject({ vemNoCombo: "", descricaoHoje: "O de hoje é peixe" });
  });

  it("sem descrição, sem cardápio ou fora do cardápio, a linha não inventa texto", () => {
    expect(primeira(doProduto({ refeita: true }), cardapioCom({}, { descricao: null })).descricaoHoje).toBe("");
    for (const cardapio of [null, { produtos: [], combos: [] }]) {
      const linha = primeira(doCombo({ refeita: true }), cardapio);
      expect(linha.vemNoCombo || linha.descricaoHoje || "").toBe("");
    }
  });
});
