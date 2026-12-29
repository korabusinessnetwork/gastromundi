import { describe, it, expect } from "vitest";
import {
  RECUSAS_DO_COMBO,
  comboDeMontarSemOpcao,
  comboTemAlgoFixo,
  grupoGaranteEscolha,
  categoriasQueSumiram,
  motivoDoComboDeMontar,
  recusaDoCombo,
  resumoDoCombo,
} from "./composicaoDoCombo";

// Rodada 296 (g11 do QA de 24/12/2026): a tela deixava salvar o combo só com o
// principal, ou só com grupos de escolha, e o banco recusava. A regra agora é
// uma só, sobre os mesmos argumentos que vão para `salvar_combo`, e o banco
// levanta as mesmas frases (guarda comboSoDeEscolhasSqlGuard.test.js).

const OBRIGATORIA = {
  nome: "Bebida",
  minimo: 1,
  maximo: 1,
  origem: "lista",
  categoria: null,
  regra_preco: "soma",
  itens: [{ produto_id: 5, preco_customizado: null, ativo: true }],
};

/** Argumentos de um combo válido com principal, para variar um campo por vez. */
function args(extra = {}) {
  return {
    p_combo_id: null,
    p_nome: "Combo",
    p_item_principal_id: 7,
    p_modo: "combo",
    p_preco_total: 25,
    p_subprodutos: [],
    p_produtos: [],
    p_grupos: [],
    ...extra,
  };
}

describe("recusaDoCombo, o que o combo precisa ter", () => {
  it("combo só com o produto principal vale (promoção do produto, modo substituir)", () => {
    expect(recusaDoCombo(args())).toBeNull();
    expect(recusaDoCombo(args({ p_modo: "substituir" }))).toBeNull();
  });

  it("combo com principal e só uma escolha, sem outros itens, vale", () => {
    expect(recusaDoCombo(args({ p_grupos: [OBRIGATORIA] }))).toBeNull();
  });

  it("combo só de escolhas, sem principal nem composição, vale com uma escolha obrigatória com opções", () => {
    expect(recusaDoCombo(args({ p_item_principal_id: null, p_grupos: [OBRIGATORIA] }))).toBeNull();
  });

  it("escolha pela categoria inteira conta quando a categoria está escolhida", () => {
    const porCategoria = { ...OBRIGATORIA, origem: "categoria", categoria: "Bebidas", itens: [] };
    expect(recusaDoCombo(args({ p_item_principal_id: null, p_grupos: [porCategoria] }))).toBeNull();
  });

  it("combo com outro produto ou subproduto e sem principal continua valendo", () => {
    expect(recusaDoCombo(args({ p_item_principal_id: null, p_produtos: [{ produto_id: 9, quantidade: 1 }] }))).toBeNull();
    expect(recusaDoCombo(args({ p_item_principal_id: null, p_subprodutos: [{ subproduto_id: "s", quantidade: 1 }] }))).toBeNull();
  });

  it("combo vazio, sem nada fixo e sem escolha, é recusado", () => {
    expect(recusaDoCombo(args({ p_item_principal_id: null }))).toBe(RECUSAS_DO_COMBO.vazio);
    expect(recusaDoCombo(args({ p_item_principal_id: null, p_grupos: undefined }))).toBe(RECUSAS_DO_COMBO.vazio);
  });

  it("só escolhas opcionais não bastam: o cliente levaria o combo sem nada", () => {
    const opcional = { ...OBRIGATORIA, minimo: 0 };
    expect(recusaDoCombo(args({ p_item_principal_id: null, p_grupos: [opcional] })))
      .toBe(RECUSAS_DO_COMBO.escolhaObrigatoria);
  });

  it("escolha obrigatória sem opção também não basta", () => {
    const semOpcao = { ...OBRIGATORIA, itens: [] };
    const semCategoria = { ...OBRIGATORIA, origem: "categoria", categoria: "  ", itens: [] };
    expect(recusaDoCombo(args({ p_item_principal_id: null, p_grupos: [semOpcao, semCategoria] })))
      .toBe(RECUSAS_DO_COMBO.escolhaObrigatoria);
  });

  it("uma escolha que garante basta, mesmo com outras opcionais junto", () => {
    const opcional = { ...OBRIGATORIA, minimo: 0 };
    expect(recusaDoCombo(args({ p_item_principal_id: null, p_grupos: [opcional, OBRIGATORIA] }))).toBeNull();
  });

  it("nome vazio, substituir sem principal e preço zerado têm a frase de sempre, na ordem do banco", () => {
    expect(recusaDoCombo(args({ p_nome: "   " }))).toBe("Informe o nome do combo.");
    expect(recusaDoCombo(args({ p_modo: "substituir", p_item_principal_id: null, p_grupos: [OBRIGATORIA] })))
      .toBe("Para substituir um produto, escolha o produto principal.");
    expect(recusaDoCombo(args({ p_preco_total: 0 }))).toBe("Informe o preço do combo.");
    expect(recusaDoCombo(args({ p_preco_total: null }))).toBe("Informe o preço do combo.");
    // O vazio vem antes do preço: quem não pôs nada ouve primeiro o que falta no combo.
    expect(recusaDoCombo(args({ p_item_principal_id: null, p_preco_total: 0 }))).toBe(RECUSAS_DO_COMBO.vazio);
  });

  it("preço que arredonda para zero centavo é recusado, como o banco grava (ajuste da rodada 296)", () => {
    // A coluna guarda dois decimais: 0,004 viraria R$ 0,00 à venda no PDV.
    expect(recusaDoCombo(args({ p_preco_total: 0.004 }))).toBe(RECUSAS_DO_COMBO.preco);
    expect(recusaDoCombo(args({ p_preco_total: 0.001 }))).toBe(RECUSAS_DO_COMBO.preco);
    expect(recusaDoCombo(args({ p_preco_total: Number.NaN }))).toBe(RECUSAS_DO_COMBO.preco);
    // Meio centavo arredonda para R$ 0,01, como o round do banco.
    expect(recusaDoCombo(args({ p_preco_total: 0.005 }))).toBeNull();
    expect(recusaDoCombo(args({ p_preco_total: 0.01 }))).toBeNull();
  });

  it("preço negativo de um item do combo é recusado com a frase que diz o que conferir (segundo ajuste da rodada 296)", () => {
    // O campo "preço para este combo" aceita "-5" digitado, e o banco recusava
    // pela constraint, com a tela dizendo só "tente de novo" a cada clique.
    const frase = "Confira os preços dos itens: nenhum pode ser negativo.";
    expect(RECUSAS_DO_COMBO.precoItem).toBe(frase);
    expect(recusaDoCombo(args({ p_produtos: [{ produto_id: 9, quantidade: 1, preco_customizado: -5 }] }))).toBe(frase);
    expect(recusaDoCombo(args({ p_subprodutos: [{ subproduto_id: "s", quantidade: 1, preco_customizado: -0.01 }] }))).toBe(frase);
    // Sem preço próprio (nulo) e preço zero continuam valendo, como o banco aceita.
    expect(recusaDoCombo(args({ p_produtos: [{ produto_id: 9, quantidade: 1, preco_customizado: null }] }))).toBeNull();
    expect(recusaDoCombo(args({ p_produtos: [{ produto_id: 9, quantidade: 1, preco_customizado: 0 }] }))).toBeNull();
  });

  it("o preço dos itens é conferido antes do preço do combo, na ordem do banco (ajuste da revisão do segundo ajuste)", () => {
    // O item negativo puxa o total calculado para zero ou menos: principal de
    // R$ 20 e um produto a -25 dão -5. Conferindo o preço do combo primeiro, a
    // pessoa ouvia "Informe o preço do combo." e não via o item errado.
    const itemNegativo = { p_produtos: [{ produto_id: 9, quantidade: 1, preco_customizado: -25 }] };
    expect(recusaDoCombo(args({ ...itemNegativo, p_preco_total: -5 }))).toBe(RECUSAS_DO_COMBO.precoItem);
    expect(recusaDoCombo(args({ ...itemNegativo, p_preco_total: 0 }))).toBe(RECUSAS_DO_COMBO.precoItem);
    // Sem item negativo, o preço do combo zerado continua com a frase dele.
    expect(recusaDoCombo(args({ p_preco_total: -5 }))).toBe(RECUSAS_DO_COMBO.preco);
  });

  it("as frases não têm travessão", () => {
    for (const frase of Object.values(RECUSAS_DO_COMBO)) expect(frase).not.toContain("—");
  });
});

describe("grupoGaranteEscolha", () => {
  it("pede mínimo 1 ou mais e alguma opção", () => {
    expect(grupoGaranteEscolha(OBRIGATORIA)).toBe(true);
    expect(grupoGaranteEscolha({ ...OBRIGATORIA, minimo: 0 })).toBe(false);
    expect(grupoGaranteEscolha({ ...OBRIGATORIA, itens: [] })).toBe(false);
    expect(grupoGaranteEscolha({ ...OBRIGATORIA, origem: "categoria", categoria: null, itens: [] })).toBe(false);
    expect(grupoGaranteEscolha(null)).toBe(false);
  });
});

// Rodada 331 (TD087): o combo de montar que fica sem opção continuava na
// vitrine e à venda no PDV. A regra é a de recusaDoCombo, com a
// disponibilidade de agora no lugar do cadastro; quem chama diz o que é
// "opção à venda agora" no seu canal.
describe("comboDeMontarSemOpcao, o combo de montar sem nada para vender agora", () => {
  const semNadaFixo = { item_principal_id: null, combo_produtos: [], combo_subprodutos: [] };
  const lanche = { id: "g1", minimo: 1 };
  const bebida = { id: "g2", minimo: 1 };
  const extras = { id: "g3", minimo: 0 };
  const comOpcao = (...ids) => (g) => ids.includes(g.id);

  it("combo com algo fixo nunca entra na regra, mesmo sem opção nas escolhas", () => {
    expect(comboDeMontarSemOpcao({ ...semNadaFixo, item_principal_id: 7 }, [lanche], comOpcao())).toBe(false);
    expect(comboDeMontarSemOpcao({ ...semNadaFixo, combo_produtos: [{ produto_id: 5 }] }, [lanche], comOpcao())).toBe(false);
    expect(comboDeMontarSemOpcao({ ...semNadaFixo, combo_subprodutos: [{ subproduto_id: "s1" }] }, [lanche], comOpcao())).toBe(false);
  });

  it("sem nada fixo, vale se uma escolha obrigatória tem opção à venda agora", () => {
    expect(comboDeMontarSemOpcao(semNadaFixo, [lanche, bebida], comOpcao("g2"))).toBe(false);
  });

  it("sem nada fixo e nenhuma escolha obrigatória com opção agora: sem opção", () => {
    expect(comboDeMontarSemOpcao(semNadaFixo, [lanche, bebida], comOpcao())).toBe(true);
  });

  it("escolha opcional com opção não basta, como no cadastro", () => {
    expect(comboDeMontarSemOpcao(semNadaFixo, [extras], comOpcao("g3"))).toBe(true);
  });

  it("o combo vazio gravado antes da 20270413 (sem nada fixo e sem escolha) está sem opção", () => {
    expect(comboDeMontarSemOpcao(semNadaFixo, [], comOpcao())).toBe(true);
    expect(comboDeMontarSemOpcao({}, undefined, comOpcao())).toBe(true);
  });

  it("sem combo, não há o que dizer", () => {
    expect(comboDeMontarSemOpcao(null, [], comOpcao())).toBe(false);
  });

  it("comboTemAlgoFixo olha o principal, os outros produtos e os subprodutos", () => {
    expect(comboTemAlgoFixo(semNadaFixo)).toBe(false);
    expect(comboTemAlgoFixo({ item_principal_id: 0 })).toBe(true);
    expect(comboTemAlgoFixo({ combo_produtos: [{}] })).toBe(true);
    expect(comboTemAlgoFixo({ combo_subprodutos: [{}] })).toBe(true);
  });
});

// Ajuste da revisão da rodada 331 (A-1 e B-01): o PDV e o pedido da mesa
// diziam "nenhuma opção está à venda" também quando o motivo é o cadastro (o
// combo vazio de antes da 20270413, o só com escolhas opcionais), uma frase
// falsa que não diz o que fazer. Primeiro o cadastro, depois o que está à
// venda agora, como o painel do delivery.
describe("motivoDoComboDeMontar, cadastro ou agora", () => {
  const semNadaFixo = { item_principal_id: null, combo_produtos: [], combo_subprodutos: [] };
  const lanche = (itens) => ({ id: "g1", minimo: 1, origem: "lista", itens });
  const nenhumaAgora = () => false;
  const todasAgora = () => true;

  it("o combo vazio e o só com escolhas opcionais são do cadastro, mesmo com opção à venda", () => {
    expect(motivoDoComboDeMontar(semNadaFixo, [], todasAgora)).toBe("cadastro");
    expect(motivoDoComboDeMontar(semNadaFixo, [{ ...lanche([{ produtoId: 1 }]), minimo: 0 }], todasAgora)).toBe("cadastro");
    expect(motivoDoComboDeMontar(semNadaFixo, [lanche([])], todasAgora)).toBe("cadastro");
  });

  it("o cadastro garante alguma coisa, mas nada está à venda agora", () => {
    expect(motivoDoComboDeMontar(semNadaFixo, [lanche([{ produtoId: 1, ativo: false }])], nenhumaAgora)).toBe("agora");
    expect(motivoDoComboDeMontar(semNadaFixo, [{ id: "g2", minimo: 1, origem: "categoria", categoria: "Sobremesas", itens: [] }], nenhumaAgora)).toBe("agora");
  });

  // Integração das rodadas 330 a 336 (27/12/2026): a categoria que não existe
  // mais (renomeada) caía em "agora" no PDV e no pedido da mesa, como se algo
  // estivesse pausado hoje. Ela não volta sozinha: vem antes de "agora", como no
  // painel do delivery, com quem chama dizendo o que é existir no canal dele.
  describe("a categoria que não existe mais", () => {
    const porCategoria = (categoria, extra = {}) => ({ id: `g-${categoria}`, minimo: 1, origem: "categoria", categoria, itens: [], ...extra });
    const existe = (cat) => cat === "Lanches";

    it("vem antes de agora, e só para a escolha obrigatória pela categoria", () => {
      expect(motivoDoComboDeMontar(semNadaFixo, [porCategoria("Sobremesas")], nenhumaAgora, existe)).toBe("categoria");
      expect(motivoDoComboDeMontar(semNadaFixo, [lanche([{ produtoId: 1, ativo: false }]), porCategoria("Sobremesas")], nenhumaAgora, existe)).toBe("categoria");
      expect(motivoDoComboDeMontar(semNadaFixo, [porCategoria("Lanches")], nenhumaAgora, existe)).toBe("agora");
      // A opcional pela categoria sumida não muda o motivo.
      expect(motivoDoComboDeMontar(semNadaFixo, [lanche([{ produtoId: 1 }]), porCategoria("Sobremesas", { minimo: 0 })], nenhumaAgora, existe)).toBe("agora");
    });

    it("não muda o cadastro nem o combo que sai; sem quem diga o que existe, fica como antes", () => {
      expect(motivoDoComboDeMontar(semNadaFixo, [porCategoria("Sobremesas", { minimo: 0 })], nenhumaAgora, existe)).toBe("cadastro");
      expect(motivoDoComboDeMontar(semNadaFixo, [porCategoria("Sobremesas"), lanche([{ produtoId: 1 }])], todasAgora, existe)).toBeNull();
      expect(motivoDoComboDeMontar(semNadaFixo, [porCategoria("Sobremesas")], nenhumaAgora)).toBe("agora");
    });

    it("categoriasQueSumiram diz quais, sem repetir, só das obrigatórias", () => {
      const grupos = [porCategoria("Sobremesas"), porCategoria("Doces"), porCategoria("Sobremesas", { id: "g9" }), porCategoria("Lanches"), porCategoria("Bolos", { minimo: 0 })];
      expect(categoriasQueSumiram(grupos, existe)).toEqual(["Sobremesas", "Doces"]);
      expect(categoriasQueSumiram([], existe)).toEqual([]);
      expect(categoriasQueSumiram(undefined, existe)).toEqual([]);
    });
  });

  it("com uma opção à venda, ou com algo fixo, nada a dizer", () => {
    expect(motivoDoComboDeMontar(semNadaFixo, [lanche([{ produtoId: 1 }])], todasAgora)).toBeNull();
    expect(motivoDoComboDeMontar({ ...semNadaFixo, item_principal_id: 7 }, [], nenhumaAgora)).toBeNull();
    expect(motivoDoComboDeMontar(null, [], nenhumaAgora)).toBeNull();
  });
});

describe("resumoDoCombo, a linha do combo na lista", () => {
  const produtos = { 7: { name: "X-Burguer" } };

  it("combo só de escolhas não diz mais 'Produto removido · só o principal'", () => {
    const combo = { item_principal_id: null, combo_produtos: [], combo_subprodutos: [], grupos_escolha: [{ id: "g1" }, { id: "g2" }] };
    expect(resumoDoCombo(combo, produtos)).toBe("Sem produto principal · 2 escolhas");
  });

  it("combo com principal e uma escolha conta a escolha", () => {
    const combo = { item_principal_id: 7, combo_produtos: [], combo_subprodutos: [], grupos_escolha: [{ id: "g1" }] };
    expect(resumoDoCombo(combo, produtos)).toBe("X-Burguer · 1 escolha");
  });

  it("combo só com o principal continua dizendo isso", () => {
    expect(resumoDoCombo({ item_principal_id: 7 }, produtos)).toBe("X-Burguer · só o principal");
  });

  it("principal apagado do cadastro continua avisado", () => {
    const combo = { item_principal_id: 99, combo_produtos: [{}], combo_subprodutos: [{}, {}] };
    expect(resumoDoCombo(combo, produtos)).toBe("Produto removido · 1 produto · 2 subprodutos");
  });
});
