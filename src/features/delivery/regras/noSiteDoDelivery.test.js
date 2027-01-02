import { describe, it, expect } from "vitest";
import {
  idsDaVitrine,
  motivoProdutoForaDoSite,
  motivoComboForaDoSite,
  situacaoNoSite,
  contarNoSite,
  MOTIVO_SEM_CONFIGURACAO,
  MOTIVO_COMBO_VAZIO,
} from "./noSiteDoDelivery";

// Rodada 291 (QA de 24/12/2026, g9): o painel do delivery dizia "Está no
// cardápio online" para combo com subproduto desativado e para produto
// desabilitado no PDV, e o cabeçalho contava todas as linhas de
// produto_delivery. A verdade é a vitrine (cardapio_publico); estas regras
// explicam o porquê, com as mesmas condições do banco.

const produto = (over = {}) => ({ id: 1, name: "Suco de Laranja", price: 9, category: "Bebidas", active: true, ...over });
const linha = (over = {}) => ({ id: "l1", produto_id: 1, disponivel: true, ...over });
const combo = (over = {}) => ({
  id: "c1", nome: "Combo Salada", preco_total: 45, ativo: true, disponivel_delivery: true,
  item_principal_id: 1, combo_produtos: [{ produto_id: 2 }],
  combo_subprodutos: [{ subproduto_id: "s1", subprodutos: { id: "s1", nome: "Molho QA Verif", ativo: true } }],
  ...over,
});
const PRODUTOS = new Map([
  ["1", produto()],
  ["2", produto({ id: 2, name: "Salada Verde", price: 20, category: "Pratos" })],
]);
const LINHAS = new Map([["1", linha()], ["2", linha({ id: "l2", produto_id: 2 })]]);

describe("idsDaVitrine", () => {
  it("lê os ids de produto e de combo que o cardapio_publico devolve", () => {
    const v = idsDaVitrine({ produtos: [{ produto_id: 1 }, { produto_id: 7 }], combos: [{ combo_id: "c1" }] });
    expect([...v.produtos]).toEqual(["1", "7"]);
    expect([...v.combos]).toEqual(["c1"]);
  });

  it("vitrine sem configuração (NULL) é vitrine vazia, marcada como loja sem configuração", () => {
    const v = idsDaVitrine(null);
    expect(v.produtos.size).toBe(0);
    expect(v.combos.size).toBe(0);
    expect(v.semConfig).toBe(true);
  });

  it("vitrine lida, mesmo vazia, não é loja sem configuração", () => {
    expect(idsDaVitrine({ produtos: [], combos: [] }).semConfig).toBe(false);
    expect(idsDaVitrine({ produtos: [{ produto_id: 1 }] }).semConfig).toBe(false);
  });
});

describe("motivoProdutoForaDoSite", () => {
  it("produto no ar não tem motivo", () => {
    expect(motivoProdutoForaDoSite({ ...linha(), produto: produto() })).toBeNull();
  });

  it("desabilitado no PDV", () => {
    expect(motivoProdutoForaDoSite({ ...linha(), produto: produto({ active: false }) }))
      .toBe("Desabilitado no PDV, fora do cardápio online.");
  });

  it("acabou na cozinha", () => {
    expect(motivoProdutoForaDoSite({ ...linha(), produto: produto({ acabou: { acabou_por: "Bea" } }) }))
      .toBe("Acabou na cozinha, fora do cardápio online até voltar.");
  });

  it("removido do PDV, sem preço e de uso interno", () => {
    expect(motivoProdutoForaDoSite({ ...linha(), produto: null })).toBe("Removido do PDV, fora do cardápio online.");
    expect(motivoProdutoForaDoSite({ ...linha(), produto: produto({ price: 0 }) })).toBe("Sem preço no cadastro, não aparece no site.");
    expect(motivoProdutoForaDoSite({ ...linha(), produto: produto({ category: "Insumo" }) }))
      .toBe("Categoria de uso interno, não aparece no site.");
  });
});

describe("motivoComboForaDoSite", () => {
  it("combo no ar não tem motivo", () => {
    expect(motivoComboForaDoSite(combo(), PRODUTOS, LINHAS)).toBeNull();
  });

  it("subproduto desativado diz qual", () => {
    const c = combo({ combo_subprodutos: [{ subproduto_id: "s1", subprodutos: { id: "s1", nome: "Molho QA Verif", ativo: false } }] });
    expect(motivoComboForaDoSite(c, PRODUTOS, LINHAS)).toBe("Fora do site: Molho QA Verif está desativado.");
  });

  it("subproduto excluído", () => {
    const c = combo({ combo_subprodutos: [{ subproduto_id: "s9", subprodutos: null }] });
    expect(motivoComboForaDoSite(c, PRODUTOS, LINHAS)).toBe("Fora do site: um subproduto do combo foi excluído.");
  });

  it("produto do combo desativado no PDV, fora do delivery ou que acabou", () => {
    const desativado = new Map(PRODUTOS).set("2", produto({ id: 2, name: "Salada Verde", active: false }));
    expect(motivoComboForaDoSite(combo(), desativado, LINHAS)).toBe("Fora do site: Salada Verde está desabilitado no PDV.");

    const foraDoDelivery = new Map(LINHAS).set("1", linha({ disponivel: false }));
    expect(motivoComboForaDoSite(combo(), PRODUTOS, foraDoDelivery)).toBe("Fora do site: Suco de Laranja está fora do cardápio online.");

    const acabou = new Map(PRODUTOS).set("1", produto({ acabou: { acabou_por: "Bea" } }));
    expect(motivoComboForaDoSite(combo(), acabou, LINHAS)).toBe("Fora do site: Suco de Laranja acabou na cozinha.");
  });

  it("produto do combo sem linha no delivery não tira o combo (o banco só olha a linha que existe)", () => {
    expect(motivoComboForaDoSite(combo(), PRODUTOS, new Map([["1", linha()]]))).toBeNull();
  });

  it("produto do combo removido do PDV", () => {
    expect(motivoComboForaDoSite(combo({ combo_produtos: [{ produto_id: 99 }] }), PRODUTOS, LINHAS))
      .toBe("Fora do site: um produto do combo foi removido do PDV.");
  });

  it("sem preço continua com o aviso de sempre", () => {
    expect(motivoComboForaDoSite(combo({ preco_total: 0 }), PRODUTOS, LINHAS)).toBe("Sem preço no cadastro, não aparece no site.");
  });
});

// Rodada 331 (TD087): o combo de montar (sem nada fixo) que fica sem opção
// sai da vitrine (combo_indisponivel, 20270510). O card dizia o aviso geral
// "Confira o cadastro e o que acabou na cozinha"; agora diz o porquê.
describe("motivoComboForaDoSite, combo de montar sem opção (rodada 331)", () => {
  const catalogo = new Map([
    ["1", produto()],
    ["3", produto({ id: 3, name: "X-Salada", price: 20, category: "Lanches" })],
    ["4", produto({ id: 4, name: "X-Bacon", price: 24, category: "Lanches" })],
    ["9", produto({ id: 9, name: "Pão", price: 1, category: "Insumo" })],
  ]);
  const linhas = new Map([["3", linha({ id: "l3", produto_id: 3 })], ["4", linha({ id: "l4", produto_id: 4 })]]);
  const pausadas = new Map([["3", linha({ produto_id: 3, disponivel: false })], ["4", linha({ produto_id: 4, disponivel: false })]]);
  const lanche = (over = {}) => ({
    minimo: 1, origem: "lista", categoria: null,
    grupo_escolha_itens: [{ produto_id: 3, ativo: true }, { produto_id: 4, ativo: true }],
    ...over,
  });
  const porCategoria = (categoria) => lanche({ origem: "categoria", categoria, grupo_escolha_itens: [] });
  const monte = (grupos) => combo({ item_principal_id: null, combo_produtos: [], combo_subprodutos: [], grupos_escolha: grupos });
  // Ajuste da revisão (A-2): o caminho é o do menu, Cadastro Produtos, e Combos é uma aba dele.
  // Integração das rodadas 330 a 336 (27/12/2026): a frase dizia sempre "Coloque uma opção
  // de volta no cardápio online, ou religue uma opção no combo", que não serve para o que
  // acabou na cozinha (a ação é o Voltou) nem para o desabilitado no PDV (é habilitar).
  // Agora diz, para cada motivo que a regra já distingue, a ação certa.
  const SEM_OPCAO = "Fora do site: nenhuma opção das escolhas obrigatórias está à venda agora.";
  const pausadas1 = (nome) => `${nome} está fora do cardápio online: ligue a chave dele de volta nesta aba.`;
  const pausadasN = (nomes) => `${nomes} estão fora do cardápio online: ligue a chave de um deles de volta nesta aba.`;
  const categoriaSumiu = (categoria) => `Fora do site: a categoria ${categoria}, da escolha obrigatória, não existe mais no cardápio. `
    + "Escolha a categoria de novo no combo, em Cadastro Produtos, aba Combos.";

  it("com uma opção à venda, o combo de montar está no ar", () => {
    expect(motivoComboForaDoSite(monte([lanche()]), catalogo, linhas)).toBeNull();
  });

  it("as opções pausadas no site, que acabaram ou desabilitadas no PDV tiram o combo, com o porquê, as opções e o que fazer em cada uma", () => {
    expect(motivoComboForaDoSite(monte([lanche()]), catalogo, pausadas)).toBe(`${SEM_OPCAO} ${pausadasN("X-Salada e X-Bacon")}`);

    const acabouEDesligado = new Map(catalogo)
      .set("3", produto({ id: 3, name: "X-Salada", category: "Lanches", acabou: { acabou_por: "Bea" } }))
      .set("4", produto({ id: 4, name: "X-Bacon", category: "Lanches", active: false }));
    expect(motivoComboForaDoSite(monte([lanche()]), acabouEDesligado, linhas)).toBe(`${SEM_OPCAO} `
      + "X-Bacon está desabilitado no PDV: habilite de novo em Cadastro Produtos. "
      + "X-Salada acabou na cozinha: volta quando alguém tocar em Voltou.");
  });

  it("opção desligada na escolha, ou cujo produto saiu do cadastro, não conta; a desligada é citada para religar no combo", () => {
    const grupo = lanche({ grupo_escolha_itens: [{ produto_id: 3, ativo: false }, { produto_id: 99, ativo: true }] });
    expect(motivoComboForaDoSite(monte([grupo]), catalogo, linhas))
      .toBe(`${SEM_OPCAO} A opção X-Salada está desligada no combo: religue em Cadastro Produtos, aba Combos.`);
  });

  it("cada motivo no plural, na ordem: desligada no combo, desabilitado, acabou e fora do cardápio online; um produto só uma vez", () => {
    const muitos = new Map(catalogo)
      .set("3", produto({ id: 3, name: "X-Salada", category: "Lanches", active: false }))
      .set("4", produto({ id: 4, name: "X-Bacon", category: "Lanches", active: false }))
      .set("5", produto({ id: 5, name: "X-Egg", category: "Lanches", acabou: { acabou_por: "Bea" } }))
      .set("6", produto({ id: 6, name: "X-Tudo", category: "Lanches", acabou: { acabou_por: "Bea" } }))
      .set("7", produto({ id: 7, name: "Suco", category: "Bebidas" }))
      .set("8", produto({ id: 8, name: "Chá", category: "Bebidas" }))
      .set("10", produto({ id: 10, name: "Água", category: "Bebidas" }))
      .set("11", produto({ id: 11, name: "Refri", category: "Bebidas" }));
    const fora = new Map([["7", linha({ produto_id: 7, disponivel: false })], ["8", linha({ produto_id: 8, disponivel: false })]]);
    const grupo = lanche({ grupo_escolha_itens: [
      { produto_id: 10, ativo: false }, { produto_id: 11, ativo: false },
      { produto_id: 3, ativo: true }, { produto_id: 4, ativo: true }, { produto_id: 5, ativo: true },
      { produto_id: 6, ativo: true }, { produto_id: 7, ativo: true }, { produto_id: 8, ativo: true },
    ] });
    // O X-Salada também na segunda escolha: aparece uma vez, pelo motivo da primeira.
    const outra = lanche({ grupo_escolha_itens: [{ produto_id: 3, ativo: false }] });
    expect(motivoComboForaDoSite(monte([grupo, outra]), muitos, fora)).toBe(`${SEM_OPCAO} `
      + "As opções Água e Refri estão desligadas no combo: religue uma delas em Cadastro Produtos, aba Combos. "
      + "X-Salada e X-Bacon estão desabilitados no PDV: habilite um deles de novo em Cadastro Produtos. "
      + "X-Egg e X-Tudo acabaram na cozinha: voltam quando alguém tocar em Voltou. "
      + pausadasN("Suco e Chá"));
  });

  it("com todas as opções fora do cadastro, diz para escolher outras", () => {
    const grupo = lanche({ grupo_escolha_itens: [{ produto_id: 98, ativo: true }, { produto_id: 99, ativo: true }] });
    expect(motivoComboForaDoSite(monte([grupo]), catalogo, linhas))
      .toBe("Fora do site: as opções das escolhas obrigatórias saíram do cadastro. Escolha outras opções no combo, em Cadastro Produtos, aba Combos.");
  });

  it("cita só as escolhas obrigatórias, sem repetir, e até três opções", () => {
    const muitos = new Map(catalogo)
      .set("5", produto({ id: 5, name: "X-Egg", category: "Lanches" }))
      .set("6", produto({ id: 6, name: "X-Tudo", category: "Lanches" }))
      .set("7", produto({ id: 7, name: "Batata", category: "Porções" }));
    const grupo = lanche({ grupo_escolha_itens: [3, 4, 3, 5, 6].map((id) => ({ produto_id: id, ativo: true })) });
    const opcional = lanche({ minimo: 0, grupo_escolha_itens: [{ produto_id: 7, ativo: true }] });
    const todasPausadas = new Map([3, 4, 5, 6].map((id) => [String(id), linha({ produto_id: id, disponivel: false })]));
    expect(motivoComboForaDoSite(monte([grupo, opcional]), muitos, todasPausadas)).toBe(`${SEM_OPCAO} ${pausadasN("X-Salada, X-Bacon, X-Egg e mais 1")}`);
  });

  it("escolha pela categoria: vale com um produto dela à venda; com todos pausados, cita os produtos dela", () => {
    expect(motivoComboForaDoSite(monte([porCategoria("Lanches")]), catalogo, linhas)).toBeNull();
    expect(motivoComboForaDoSite(monte([porCategoria("Lanches")]), catalogo, pausadas)).toBe(`${SEM_OPCAO} ${pausadasN("X-Salada e X-Bacon")}`);
    const soUm = new Map([["3", linha({ produto_id: 3, disponivel: false })]]);
    const soOXSalada = new Map(catalogo).set("4", produto({ id: 4, name: "X-Bacon", category: "Outros" }));
    expect(motivoComboForaDoSite(monte([porCategoria("Lanches")]), soOXSalada, soUm)).toBe(`${SEM_OPCAO} ${pausadas1("X-Salada")}`);
  });

  // Ajuste da revisão (menor): a categoria renomeada passava no cadastro e caía
  // em "nenhuma opção está à venda agora", como se algo estivesse pausado hoje.
  it("a categoria da escolha que não existe mais no cardápio diz isso e o que fazer; a de uso interno diz que não vai para o site", () => {
    expect(motivoComboForaDoSite(monte([porCategoria("Sobremesas")]), catalogo, linhas)).toBe(categoriaSumiu("Sobremesas"));
    // Integração das rodadas 330 a 336: o Insumo existe (o Pão é dele); dizer que não existe mais era falso.
    expect(motivoComboForaDoSite(monte([porCategoria("Insumo")]), catalogo, linhas))
      .toBe("Fora do site: a categoria Insumo, da escolha obrigatória, é de uso interno e não aparece no site. Escolha outra categoria no combo, em Cadastro Produtos, aba Combos.");
    expect(motivoComboForaDoSite(monte([porCategoria("Insumo"), porCategoria("Produção")]), catalogo, linhas))
      .toBe("Fora do site: as categorias Insumo e Produção, das escolhas obrigatórias, são de uso interno e não aparecem no site. Escolha outras categorias no combo, em Cadastro Produtos, aba Combos.");
    // A que não existe vem antes da de uso interno, e as duas antes das opções.
    expect(motivoComboForaDoSite(monte([porCategoria("Insumo"), porCategoria("Sobremesas")]), catalogo, linhas)).toBe(categoriaSumiu("Sobremesas"));
    expect(motivoComboForaDoSite(monte([lanche(), porCategoria("Insumo")]), catalogo, pausadas))
      .toBe("Fora do site: a categoria Insumo, da escolha obrigatória, é de uso interno e não aparece no site. Escolha outra categoria no combo, em Cadastro Produtos, aba Combos.");
    // Com outra escolha obrigatória sem opção, a categoria vem primeiro: ela não volta sozinha.
    expect(motivoComboForaDoSite(monte([lanche(), porCategoria("Sobremesas")]), catalogo, pausadas)).toBe(categoriaSumiu("Sobremesas"));
    expect(motivoComboForaDoSite(monte([porCategoria("Sobremesas"), porCategoria("Doces")]), catalogo, linhas))
      .toBe("Fora do site: as categorias Sobremesas e Doces, das escolhas obrigatórias, não existem mais no cardápio. Escolha as categorias de novo no combo, em Cadastro Produtos, aba Combos.");
  });

  it("o combo vazio de antes da 20270413, ou só com escolhas opcionais, pede para completar o cadastro", () => {
    expect(MOTIVO_COMBO_VAZIO).toBe("Fora do site: o combo não tem produto nem escolha obrigatória com opções. Complete este combo em Cadastro Produtos, aba Combos.");
    expect(motivoComboForaDoSite(monte([]), catalogo, linhas)).toBe(MOTIVO_COMBO_VAZIO);
    expect(motivoComboForaDoSite(monte([lanche({ minimo: 0 })]), catalogo, linhas)).toBe(MOTIVO_COMBO_VAZIO);
    expect(motivoComboForaDoSite(monte([lanche({ grupo_escolha_itens: [] })]), catalogo, linhas)).toBe(MOTIVO_COMBO_VAZIO);
  });

  it("sem as escolhas na leitura, não inventa motivo", () => {
    expect(motivoComboForaDoSite(monte(undefined), catalogo, linhas)).toBeNull();
  });

  it("combo com algo fixo fica fora desta regra, como no banco", () => {
    expect(motivoComboForaDoSite(combo({ grupos_escolha: [lanche()] }), new Map([...PRODUTOS, ...catalogo]), new Map([...LINHAS, ...pausadas])))
      .toBeNull();
  });

  it("as frases são do dia a dia, sem travessão, e as que mandam mexer no combo apontam o caminho do menu", () => {
    const noCombo = [
      motivoComboForaDoSite(monte([lanche({ grupo_escolha_itens: [{ produto_id: 3, ativo: false }] })]), catalogo, linhas),
      motivoComboForaDoSite(monte([porCategoria("Sobremesas")]), catalogo, linhas),
      motivoComboForaDoSite(monte([porCategoria("Insumo")]), catalogo, linhas),
      motivoComboForaDoSite(monte([lanche({ grupo_escolha_itens: [{ produto_id: 99, ativo: true }] })]), catalogo, linhas),
      MOTIVO_COMBO_VAZIO,
    ];
    const foraDoCombo = [motivoComboForaDoSite(monte([lanche()]), catalogo, pausadas)];
    for (const frase of [...noCombo, ...foraDoCombo]) {
      expect(frase.startsWith("Fora do site: ")).toBe(true);
      expect(frase).not.toContain("—");
      expect(frase).not.toContain("Cadastro de Combos");
    }
    for (const frase of noCombo) expect(frase).toContain("em Cadastro Produtos, aba Combos.");
    // A opção só pausada no site não manda mexer no combo.
    expect(foraDoCombo[0]).not.toContain("aba Combos");
  });
});

describe("situacaoNoSite", () => {
  const vitrine = { produtos: new Set(["1"]), combos: new Set(["c1"]) };

  it("chave desligada: fora do site, sem aviso a mais (a chave já diz)", () => {
    expect(situacaoNoSite({ chave: false, motivo: null, vitrine, tipo: "combos", id: "c1" })).toEqual({ noSite: false, aviso: null });
  });

  it("chave ligada e na vitrine: no site", () => {
    expect(situacaoNoSite({ chave: true, motivo: null, vitrine, tipo: "combos", id: "c1" })).toEqual({ noSite: true, aviso: null });
  });

  it("a vitrine manda: chave ligada e fora dela é fora do site, com o motivo", () => {
    expect(situacaoNoSite({ chave: true, motivo: "Fora do site: X está desativado.", vitrine, tipo: "combos", id: "c2" }))
      .toEqual({ noSite: false, aviso: "Fora do site: X está desativado." });
  });

  it("fora da vitrine sem motivo conhecido: aviso genérico, nunca 'no ar'", () => {
    const r = situacaoNoSite({ chave: true, motivo: null, vitrine, tipo: "produtos", id: "5" });
    expect(r.noSite).toBe(false);
    expect(r.aviso).toBe("Fora do site agora. Confira o cadastro e o que acabou na cozinha.");
  });

  it("na vitrine, o motivo calculado aqui não desmente o banco", () => {
    expect(situacaoNoSite({ chave: true, motivo: "Fora do site: Y está desativado.", vitrine, tipo: "combos", id: "c1" }))
      .toEqual({ noSite: true, aviso: null });
  });

  // Segurança A-1 da rodada 291: a loja que nunca salvou o delivery recebe
  // NULL da cardapio_publico. Todo cartão ligado dizia "Confira o cadastro e o
  // que acabou na cozinha", e o que tira a loja do site é a falta da
  // configuração.
  it("loja sem configuração: o aviso diz o que põe o cardápio no ar, não o cadastro nem a cozinha", () => {
    const semConfig = idsDaVitrine(null);
    const r = situacaoNoSite({ chave: true, motivo: null, vitrine: semConfig, tipo: "produtos", id: "1" });
    expect(r.noSite).toBe(false);
    expect(r.aviso).toBe(MOTIVO_SEM_CONFIGURACAO);
    expect(r.aviso).not.toMatch(/cadastro e o que acabou/);
    expect(situacaoNoSite({ chave: true, motivo: "Fora do site: X está desativado.", vitrine: semConfig, tipo: "combos", id: "c1" }).aviso)
      .toBe(MOTIVO_SEM_CONFIGURACAO);
    expect(situacaoNoSite({ chave: false, motivo: null, vitrine: semConfig, tipo: "produtos", id: "1" })).toEqual({ noSite: false, aviso: null });
  });

  // Ajuste da rodada 291 (revisão, ponto 5): ligar a chave relê a vitrine,
  // e até a releitura voltar o cartão era desenhado com a vitrine de antes da
  // gravação, com o aviso geral de que o item ligado estava fora.
  it("relendo depois de uma mudança, o item fora da vitrine antiga não ganha o aviso geral", () => {
    const relendo = { ...vitrine, relendo: true };
    expect(situacaoNoSite({ chave: true, motivo: null, vitrine: relendo, tipo: "produtos", id: "5" })).toEqual({ noSite: true, aviso: null });
    // O motivo calculado pelo cadastro de agora continua valendo.
    expect(situacaoNoSite({ chave: true, motivo: "Desabilitado no PDV, fora do cardápio online.", vitrine: relendo, tipo: "produtos", id: "5" }))
      .toEqual({ noSite: false, aviso: "Desabilitado no PDV, fora do cardápio online." });
    // O que estava na vitrine continua no ar até a resposta.
    expect(situacaoNoSite({ chave: true, motivo: "Fora do site: Y está desativado.", vitrine: relendo, tipo: "combos", id: "c1" }))
      .toEqual({ noSite: true, aviso: null });
    // Loja sem configuração continua sem configuração enquanto relê.
    expect(situacaoNoSite({ chave: true, motivo: null, vitrine: { ...idsDaVitrine(null), relendo: true }, tipo: "produtos", id: "1" }).aviso)
      .toBe(MOTIVO_SEM_CONFIGURACAO);
  });

  it("sem a vitrine (falha ao ler), decide pelo motivo", () => {
    expect(situacaoNoSite({ chave: true, motivo: "Desabilitado no PDV, fora do cardápio online.", vitrine: null, tipo: "produtos", id: "1" }))
      .toEqual({ noSite: false, aviso: "Desabilitado no PDV, fora do cardápio online." });
    expect(situacaoNoSite({ chave: true, motivo: null, vitrine: null, tipo: "produtos", id: "1" })).toEqual({ noSite: true, aviso: null });
  });
});

describe("contarNoSite", () => {
  it("com a vitrine, conta o que ela mostra: produtos e combos", () => {
    expect(contarNoSite({ vitrine: { produtos: new Set(["1", "2", "3"]), combos: new Set(["c1"]) }, itens: [] })).toBe(4);
  });

  it("loja sem configuração: nada no site", () => {
    expect(contarNoSite({ vitrine: idsDaVitrine(null), itens: [{ ...linha(), produto: produto() }] })).toBe(0);
  });

  it("sem a vitrine, conta os produtos com a chave ligada e sem motivo", () => {
    const itens = [
      { ...linha(), produto: produto() },
      { ...linha({ id: "l2", produto_id: 2 }), produto: produto({ id: 2, active: false }) },
      { ...linha({ id: "l3", produto_id: 3, disponivel: false }), produto: produto({ id: 3 }) },
    ];
    expect(contarNoSite({ vitrine: null, itens })).toBe(1);
  });
});
