// Rodada 350 (decisão do dono de 2026-12-30): no celular, o item que trava porque a escolha acabou é montado de novo no
// mesmo lugar, com a mesma quantidade e as mesmas observações. Antes ele só saía, e a pessoa escrevia a alergia outra vez.
import { describe, it, expect } from "vitest";
import { conferirPedido, fraseDaMudanca, fraseNaLinha, resumoDasMudancas } from "./pedidoConferido";
import { comMontarDeNovo, itemDaGrade, textoDaTroca, trocarNaEspera, trocarNoCarrinho } from "./montarDeNovo";

const ACABOU = { acabou_por: "Bea", acabou_em: "2026-12-30T12:00:00Z" };
const REFRI = { id: 3, name: "Refri", price: 8, category: "Bebidas", active: true };
const COCA = { id: 4, name: "Coca", price: 0, category: "Marcas", active: true, acabou: ACABOU };
const FANTA = { id: 5, name: "Fanta", price: 0, category: "Marcas", active: true };
const PAO = { id: 6, name: "Pão", price: 9, category: "Padaria", active: true };
const QUAL = { id: "g-1", nome: "Qual refri?", minimo: 1, maximo: 1, origem: "lista", regraPreco: "soma", itens: [{ produtoId: 4, preco: 0, ativo: true }, { produtoId: 5, preco: 2, ativo: true }] };
const escolha = (produtoId, nome, preco = 0) => ({ produtoId, nome, qtd: 1, preco, grupoId: "g-1", regra: "soma" });
const refri = (extra = {}) => ({ id: 3, name: "Refri", price: 8, qty: 1, category: "Bebidas", combo: { escolhas: [escolha(4, "Coca")] }, _key: "k-coca", ...extra });
const comFanta = itemDaGrade(REFRI, [QUAL], [escolha(5, "Fanta", 2)]);
const PRODUTOS = [REFRI, COCA, FANTA, PAO];
const cardapio = (extra = {}) => ({ products: PRODUTOS, gruposPorProduto: { 3: [QUAL] }, cargaOpcoes: "ok", ...extra });
/** O que a tela diz de cada item, com o cardápio que ela tem. */
const mudancasDe = (itens, daGrade = cardapio()) => comMontarDeNovo(
  conferirPedido(itens, { products: daGrade.products, combos: null, gruposPorProduto: null }).mudancas, itens, daGrade,
);

describe("se o item travado pela escolha se monta de novo aqui", () => {
  it("dá, com as opções que a grade usa agora, e a frase continua mandando montar", () => {
    const [m] = mudancasDe([refri()]);
    expect(m.montar).toEqual({ pode: true, produto: REFRI, grupos: [QUAL] });
    expect(fraseNaLinha(m)).toMatch(/^Coca acabou\. Bea avisou .*\. Monte de novo com outra escolha\.$/);
  });

  it("vale também com a cópia das opções guardada no aparelho, como na grade", () => {
    expect(mudancasDe([refri()], cardapio({ cargaOpcoes: "copia" }))[0].montar.pode).toBe(true);
  });

  it("o produto inteiro fora da venda não tem o que montar", () => {
    const [m] = mudancasDe([refri()], cardapio({ products: [{ ...REFRI, active: false }, COCA, FANTA] }));
    expect(m.situacao).toBe("fora");
    expect(m).not.toHaveProperty("montar");
  });

  it.each([
    ["nenhuma opção à venda numa escolha obrigatória", { products: [REFRI, COCA, { ...FANTA, active: false }], gruposPorProduto: { 3: [{ ...QUAL, itens: [QUAL.itens[0], { ...QUAL.itens[1], ativo: false }] }] } }, "Nenhuma opção de “Qual refri?” está à venda agora."],
    ["as opções ainda a caminho", { cargaOpcoes: "carregando", gruposPorProduto: {} }, "As opções dos produtos ainda estão carregando."],
    ["as opções que não carregaram, sem cópia", { cargaOpcoes: "erro", gruposPorProduto: {} }, "As opções dos produtos não carregaram: toque em “Tentar de novo”, na aba Pedido."],
  ])("%s: não dá agora, e a frase diz por quê no lugar de mandar montar", (_qual, extra, porque) => {
    const [m] = mudancasDe([refri()], cardapio(extra));
    expect(m.montar).toEqual({ pode: false, porque });
    expect(fraseNaLinha(m)).toMatch(/^Coca acabou\. Bea avisou /);
    expect(fraseNaLinha(m).endsWith(` ${porque}`)).toBe(true);
    expect(fraseNaLinha(m)).not.toMatch(/monte de novo/i);
  });

  it("a escolha opcional sem nada à venda não impede", () => {
    const EXTRA = { ...QUAL, id: "g-2", nome: "Extras", minimo: 0, itens: [{ produtoId: 4, preco: 0, ativo: true }] };
    expect(mudancasDe([refri()], cardapio({ gruposPorProduto: { 3: [QUAL, EXTRA] } }))[0].montar.pode).toBe(true);
  });

  it("o do pedido da mesa nunca: ele é refeito pelo Ver pedido, que traz a marca", () => {
    const [m] = mudancasDe([refri({ pedidoDaMesa: "ped1" })]);
    expect(m).not.toHaveProperty("montar");
    expect(fraseNaLinha(m)).toMatch(/Avise a mesa\. Para trocar, tire do pedido e toque em Ver pedido/);
  });

  it("o que a pessoa pôs a mais dele segue a regra das linhas dela", () => {
    expect(mudancasDe([refri({ escolhasDeAgora: true })])[0].montar.pode).toBe(true);
  });

  // A folha abriria sem pergunta nenhuma, e o Refri iria para a cozinha sem o sabor. Acontece com a linha dela, que nasce com as
  // escolhas lidas quando o pedido entrou, numa tela que abriu antes, e com a cópia do aparelho mais velha que o cadastro.
  it.each([
    ["a linha da pessoa no pedido da mesa", { escolhasDeAgora: true }, "ok"],
    ["a cópia guardada no aparelho", {}, "copia"],
  ])("%s, com escolhas que o celular ainda não conhece: não monta sem perguntar", (_qual, extra, cargaOpcoes) => {
    const [m] = mudancasDe([refri(extra)], cardapio({ gruposPorProduto: {}, cargaOpcoes }));
    expect(m.montar).toEqual({ pode: false, porque: "Este celular ainda não tem as opções deste item: recarregue a página com internet." });
  });

  // Integração da rodada 350 (revisão e revisão de segurança): a tela conhecia um dos grupos e faltava o outro. A folha perguntava
  // só o sabor, e o Refri Grande ia para a cozinha sem o tamanho e mais barato, sem nada dizer.
  describe("com só parte das escolhas do item conhecida pelo celular", () => {
    const GRANDE = { id: 7, name: "Grande", price: 0, category: "Tamanhos", active: true };
    const comTamanho = { combo: { escolhas: [escolha(4, "Coca"), { ...escolha(7, "Grande", 5), grupoId: "g-2" }] } };
    const TAMANHO = { ...QUAL, id: "g-2", nome: "Tamanho", itens: [{ produtoId: 7, preco: 5, ativo: true }] };
    const products = [...PRODUTOS, GRANDE];

    it.each([
      ["a linha da pessoa no pedido da mesa", { escolhasDeAgora: true }, "ok"],
      ["a cópia guardada no aparelho", {}, "copia"],
    ])("%s: não monta sem perguntar o que falta", (_qual, extra, cargaOpcoes) => {
      const [m] = mudancasDe([refri({ ...comTamanho, ...extra })], cardapio({ products, cargaOpcoes }));
      expect(m.montar).toEqual({ pode: false, porque: "Este celular ainda não tem as opções deste item: recarregue a página com internet." });
    });

    it("conhecendo os dois, monta, também com os grupos salvos de novo no cadastro, com outro id", () => {
      const grupos = [{ ...QUAL, id: "n-1" }, { ...TAMANHO, id: "n-2" }];
      const [m] = mudancasDe([refri({ ...comTamanho, escolhasDeAgora: true })], cardapio({ products, gruposPorProduto: { 3: grupos } }));
      expect(m.montar).toEqual({ pode: true, produto: REFRI, grupos });
    });

    it("a escolha que sai de uma categoria também conta como conhecida, e a pausada no grupo também", () => {
      const grupos = [{ ...QUAL, itens: [{ ...QUAL.itens[0], ativo: false }, QUAL.itens[1]] }, { ...TAMANHO, origem: "categoria", categoria: "Tamanhos", itens: [] }];
      expect(mudancasDe([refri({ ...comTamanho, escolhasDeAgora: true })], cardapio({ products, gruposPorProduto: { 3: grupos } }))[0].montar.pode).toBe(true);
    });

    it("com a carga boa, o item da grade se monta com os grupos de agora: o cadastro é que mudou", () => {
      expect(mudancasDe([refri(comTamanho)], cardapio({ products }))[0].montar.pode).toBe(true);
    });
  });

  it("com a carga boa, o produto que não tem mais escolha no cadastro se monta sem nenhuma", () => {
    expect(mudancasDe([refri()], cardapio({ gruposPorProduto: {} }))[0].montar).toEqual({ pode: true, produto: REFRI, grupos: [] });
  });

  it("o combo, que a grade do celular não monta, só diz onde se monta, sem botão", () => {
    const casal = { id: 3, name: "Casal", price: 70, qty: 1, combo: { comboId: "k1", escolhas: [escolha(4, "Coca")] }, escolhasDeAgora: true };
    const [m] = mudancasDe([casal]);
    expect(m.montar).toEqual({ pode: false, semBotao: true, porque: "Combo só se monta no caixa: tire do pedido e peça por lá." });
    expect(fraseNaLinha(m)).toMatch(/^Coca acabou\. .*\. Combo só se monta no caixa: tire do pedido e peça por lá\.$/);
  });

  it("o preço que mudou não ganha nada", () => {
    const [m] = mudancasDe([{ id: 6, name: "Pão", price: 8, qty: 1 }]);
    expect(m.situacao).toBe("mudou");
    expect(m).not.toHaveProperty("montar");
  });
});

describe("a frase na lista de itens, onde há dois iguais com observações diferentes", () => {
  it("diz a observação de cada um, também a que está no campo", () => {
    const frases = mudancasDe([refri({ obs: ["sem gelo"], qty: 2 }), refri({ _key: "k-2" }), refri({ _key: "k-3", escrevendo: "alergia a limão" })]).map(fraseDaMudanca);
    expect(frases.map((f) => f.split(": ")[0])).toEqual(["2× Refri (Coca) “sem gelo”", "Refri (Coca)", "Refri (Coca) “alergia a limão”"]);
  });
});

describe("o rodapé do carrinho", () => {
  const resumo = (itens, daGrade) => resumoDasMudancas(mudancasDe(itens, daGrade));
  const pao = { id: 6, name: "Pão", price: 9, qty: 1 };
  const semPao = cardapio({ products: [REFRI, COCA, FANTA] });

  it("diz as duas saídas quando há o que montar de novo, também junto do que só sai", () => {
    expect(resumo([refri()])).toBe("Para lançar, monte de novo ou tire do pedido o item que não pode ir.");
    expect(resumo([refri(), pao], semPao)).toBe("Para lançar, monte de novo ou tire do pedido os 2 itens que não podem ir.");
  });

  it("com o que só sai, ou que não dá para montar agora, continua só a de tirar", () => {
    expect(resumo([pao], semPao)).toBe("Para lançar, tire do pedido o item que não pode ir.");
    expect(resumo([refri()], cardapio({ cargaOpcoes: "erro" }))).toBe("Para lançar, tire do pedido o item que não pode ir.");
    expect(resumo([refri({ pedidoDaMesa: "ped1" })])).toBe("Para lançar, tire do pedido o item que não pode ir.");
  });
});

describe("o item montado, no lugar do antigo", () => {
  const CHOPE = { id: 1, name: "Chope", price: 13, qty: 1, _key: "k-chope" };

  it("fica no mesmo lugar, com a quantidade e as observações, também a que está no campo, e o preço é o de agora", () => {
    const antes = [CHOPE, refri({ qty: 2, obs: ["sem gelo"], escrevendo: "alergia a limão" }), { ...CHOPE, _key: "k-2" }];
    const depois = trocarNoCarrinho(antes, "k-coca", comFanta);
    expect(depois).toEqual([CHOPE, { ...comFanta, qty: 2, obs: ["sem gelo", "alergia a limão"], _key: "k-coca" }, { ...CHOPE, _key: "k-2" }]);
    expect(depois[1].price).toBe(10);
    // Os outros são os mesmos objetos: nada da lista além da linha mudou.
    expect(depois[0]).toBe(antes[0]);
  });

  it("sem observação nenhuma, não ganha uma", () => {
    expect(trocarNoCarrinho([refri()], "k-coca", comFanta)[0]).not.toHaveProperty("obs");
  });

  it("não junta com outra linha igual: cada uma continua no lugar dela, com a observação dela", () => {
    const outra = { ...comFanta, qty: 1, _key: "k-fanta", obs: ["com limão"] };
    const semObs = { ...comFanta, qty: 3, _key: "k-fanta-2" };
    expect(trocarNoCarrinho([outra, semObs, refri()], "k-coca", comFanta).map((i) => [i._key, i.qty, i.obs])).toEqual([
      ["k-fanta", 1, ["com limão"]], ["k-fanta-2", 3, undefined], ["k-coca", 1, undefined],
    ]);
  });

  it("se ele saiu do carrinho, nada volta: é a mesma lista", () => {
    const itens = [CHOPE];
    expect(trocarNoCarrinho(itens, "k-coca", comFanta)).toBe(itens);
  });

  // O que voltou do aparelho pode já estar numa comanda. Montado de novo, ele continua sendo o mesmo pedido: sem a marca, a
  // linha "confira antes de lançar" sairia, e a mesa receberia o Refri duas vezes.
  it("continua com a marca de que pode já ter ido para uma comanda", () => {
    expect(trocarNoCarrinho([refri({ doAparelho: true, levadoAoCaixa: true })], "k-coca", comFanta)[0]).toMatchObject({ doAparelho: true, levadoAoCaixa: true });
  });

  it("nunca põe a marca do pedido da mesa, nem mexe na linha dele", () => {
    const daMesa = [refri({ pedidoDaMesa: "ped1", obs: ["sem gelo"] })];
    expect(trocarNoCarrinho(daMesa, "k-coca", comFanta)).toBe(daMesa);
    expect(trocarNoCarrinho([refri({ escolhasDeAgora: true })], "k-coca", comFanta)[0]).toEqual({ ...comFanta, qty: 1, _key: "k-coca" });
  });

  it("o produto que não pede mais escolha entra como a grade o põe", () => {
    expect(itemDaGrade(REFRI, [], [])).toBe(REFRI);
  });
});

describe("na espera", () => {
  const espera = (comanda, guardadaEm, items, extra = {}) => ({ comanda, mesa: "5", apelido: "", guardadaEm, items, ...extra });
  const lista = [espera("7", 1000, [refri({ _key: undefined, obs: ["sem gelo"], qty: 2 }), refri({ _key: undefined })], { erro: "x" }), espera("9", 1000, [refri()])];

  it("troca só aquele item, daquela espera, e a hora muda: é ela que não deixa a versão velha voltar do aparelho", () => {
    const depois = trocarNaEspera(lista, { comanda: "7", guardadaEm: 1000, indice: 0 }, comFanta, 5000);
    expect(depois[0]).toEqual({ ...lista[0], guardadaEm: 5000, items: [{ ...comFanta, qty: 2, obs: ["sem gelo"] }, lista[0].items[1]] });
    expect(depois[1]).toBe(lista[1]);
    // O relógio do aparelho acertado para trás não devolve a hora velha.
    expect(trocarNaEspera(lista, { comanda: "7", guardadaEm: 1000, indice: 0 }, comFanta, 10)[0].guardadaEm).toBe(1001);
  });

  it.each([
    ["ela saiu da lista", { comanda: "8", guardadaEm: 1000, indice: 0 }],
    ["ela mudou depois do toque, e o lugar pode ser de outro item", { comanda: "7", guardadaEm: 999, indice: 0 }],
    ["não há item naquele lugar", { comanda: "7", guardadaEm: 1000, indice: 5 }],
  ])("%s: nada muda, e nada volta", (_qual, qual) => {
    expect(trocarNaEspera(lista, qual, comFanta, 5000)).toBe(lista);
  });
});

describe("o que a folha de escolhas diz da troca", () => {
  it("o que sai, com as escolhas de antes, e a observação que vai junto", () => {
    expect(textoDaTroca(refri())).toBe("Entra no lugar de Refri (Coca).");
    expect(textoDaTroca(refri({ qty: 2, obs: ["sem gelo"] }))).toBe("Entra no lugar de 2× Refri (Coca). A observação “sem gelo” vai junto.");
    expect(textoDaTroca(refri({ obs: ["sem gelo"], escrevendo: "alergia a limão" }))).toBe("Entra no lugar de Refri (Coca). As observações “sem gelo” e “alergia a limão” vão junto.");
  });
});
