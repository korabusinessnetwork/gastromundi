// O item do pedido do celular, conferido com o cardápio de agora (rodada 315, TD102).
//
// O carrinho e o pedido em espera do celular ficam guardados no aparelho por até 2
// horas (rodadas 281 e 314), e desde a rodada 316 os que estão abertos na tela são
// conferidos também. Do toque até o lançamento o produto pode ter sido pausado,
// excluído, a cozinha pode ter avisado que acabou, e o preço pode ter mudado. Esta
// regra refaz o item com o catálogo que a tela tem agora, pelas mesmas contas de
// quando ele é montado (`montarItemProdutoEscolhas`, `montarItemCombo`) e pelas
// mesmas regras de venda (`produtoVendavel`, `produtoAcabadoNoCombo`,
// `resolverOpcoes`), e diz o que aconteceu com ele. Sem certeza, não inventa preço:
// diz que o item precisa ser montado de novo.
//
// Função pura. Quem decide se o catálogo é confiável é quem chama.

import { resolverOpcoes, regraValida } from "@/features/cardapio/dados/gruposEscolha";
import { produtoAcabou, produtoVendavel } from "@/features/cardapio/regras/categoriasProduto";
import { porQueSaiuDaVenda, produtoAcabadoNoCombo } from "@/features/cardapio/regras/acabou";
import { montarItemCombo, montarItemProdutoEscolhas } from "@/features/cardapio/regras/combos";

const mesmoId = (a, b) => String(a) === String(b);
const centavos = (reais) => Math.round((Number(reais) || 0) * 100);
const quantas = (escolhas) => escolhas.reduce((t, e) => t + (Number(e.qtd ?? 1) || 1), 0);

/** O grupo tem esta opção no cadastro, à venda ou não. */
export function temAOpcao(grupo, produtoId, products) {
  if (grupo.origem === "categoria") return products.some((p) => mesmoId(p.id, produtoId) && p.category === grupo.categoria);
  return (grupo.itens ?? []).some((it) => mesmoId(it.produtoId, produtoId));
}

/** A opção como a janela de escolhas a oferece agora, ou undefined. */
const opcaoDeAgora = (grupo, produtoId, products) => resolverOpcoes(grupo, products).find((o) => mesmoId(o.produtoId, produtoId));

/** Os dois grupos cobram o mesmo por estas escolhas. */
const mesmaConta = (a, b, escolhas, products) => regraValida(a.regraPreco) === regraValida(b.regraPreco)
  && escolhas.every((e) => opcaoDeAgora(a, e.produtoId, products)?.preco === opcaoDeAgora(b, e.produtoId, products)?.preco);

/** A quantidade escolhida cabe no que o grupo pede agora (teto zero é sem limite). */
function cabeNoGrupo(grupo, n) {
  const teto = Number(grupo.maximo ?? 1) || 0;
  return n >= (Number(grupo.minimo ?? 0) || 0) && (teto === 0 || n <= teto);
}

/** Dois grupos iguais nisto dão a mesma conta e o mesmo encaixe para qualquer escolha. */
const assinaturaDoGrupo = ({ origem, categoria, regraPreco, minimo, maximo, itens }) => JSON.stringify(
  [origem, categoria, regraPreco, minimo, maximo, (itens ?? []).map((i) => [i.produtoId, i.preco, i.ativo])],
);

/**
 * Os jeitos de casar as escolhas de cada grupo de antes com um grupo de agora: `pares`,
 * na ordem das partes, e `livres`, os grupos em que nada foi escolhido. O id é a resposta
 * quando ele ainda existe. Salvar o produto ou o combo no cadastro apaga e cria os grupos
 * de novo, com outro id, mesmo quando só o preço mudou: aí serve qualquer grupo livre que
 * tenha todas as opções e em que a quantidade caiba. São todos os jeitos, e não o primeiro,
 * porque dois grupos com as mesmas opções podem ter limites diferentes: o primeiro que
 * serve pode deixar outro sem lugar, ou um obrigatório vazio (ajuste da revisão).
 */
function casamentos([parte, ...outras], livres, products) {
  if (!parte) return [{ pares: [], livres }];
  const [grupoId, escolhas] = parte;
  const pelaId = livres.find((g) => mesmoId(g.id, grupoId));
  const servem = (pelaId ? [pelaId] : livres)
    .filter((g) => cabeNoGrupo(g, quantas(escolhas)) && escolhas.every((e) => temAOpcao(g, e.produtoId, products)));
  // De grupos iguais em tudo (as metades de uma pizza) basta tentar um.
  const assinaturas = servem.map(assinaturaDoGrupo);
  return servem.filter((_, n) => assinaturas.indexOf(assinaturas[n]) === n).flatMap((grupo) => (
    casamentos(outras, livres.filter((g) => g !== grupo), products)
      .map((resto) => ({ ...resto, pares: [{ escolhas, grupo }, ...resto.pares] }))
  ));
}

/** Por que a escolha não se oferece mais, com o nome que está no pedido. */
const porQueSaiu = (e, products) => porQueSaiuDaVenda({ ...products.find((p) => mesmoId(p.id, e.produtoId)), name: e.nome });

/**
 * A frase das escolhas que nenhum grupo oferece, qualquer que ele seja: a que a cozinha avisou
 * que acabou e a excluída do cadastro. Só com os produtos já se sabe. Vazia sem nenhuma.
 */
const escolhasSemVolta = (antes, products) => antes.filter((e) => {
  const produto = products.find((p) => mesmoId(p.id, e.produtoId));
  return !produto || produtoAcabou(produto);
}).map((e) => porQueSaiu(e, products)).join(" ");

/** O que já vem no combo do item, como `produtoAcabadoNoCombo` o lê no cadastro. */
const comoCombo = ({ id, combo }) => ({ item_principal_id: id, combo_produtos: (combo.produtos ?? []).map((p) => ({ produto_id: p.id })) });

/**
 * As escolhas do item refeitas com os grupos de agora: `{ escolhas }`, com o preço, o
 * nome, o grupo e a regra de agora; `{ sairam }`, a frase das que não se oferecem
 * mais; ou `{}` quando as escolhas mudaram no cadastro e não dá para refazer.
 */
function escolhasDeAgora(antes, grupos, products) {
  const porGrupo = new Map();
  for (const e of antes) {
    const chave = String(e.grupoId ?? "");
    porGrupo.set(chave, [...(porGrupo.get(chave) ?? []), e]);
  }
  // O produto da escolha não existe mais: é isso que a pessoa precisa saber, com ou sem o grupo.
  const excluidas = antes.filter((e) => !products.some((p) => mesmoId(p.id, e.produtoId)));
  if (excluidas.length > 0) return { sairam: excluidas.map((e) => porQueSaiu(e, products)).join(" ") };
  const todos = casamentos([...porGrupo], grupos, products);
  // O grupo em que nada foi escolhido não pode ser obrigatório.
  const inteiro = todos.find(({ livres }) => livres.every((g) => cabeNoGrupo(g, 0)));
  const casado = inteiro ?? todos[0];
  // Havendo mais de um jeito, só serve se todos cobram o mesmo: aí a conta não depende de qual é.
  const cobraOMesmo = ({ pares }) => pares.every(({ grupo, escolhas }, n) => mesmaConta(casado.pares[n].grupo, grupo, escolhas, products));
  if (!casado || !todos.every(cobraOMesmo)) return {};
  const escolhas = [];
  const sairam = [];
  for (const { escolhas: doGrupo, grupo } of casado.pares) {
    for (const e of doGrupo) {
      const opcao = opcaoDeAgora(grupo, e.produtoId, products);
      if (opcao) escolhas.push({ ...e, nome: opcao.nome, preco: opcao.preco, grupoId: grupo.id, regra: regraValida(grupo.regraPreco) });
      else sairam.push(porQueSaiu(e, products));
    }
  }
  if (sairam.length > 0) return { sairam: sairam.join(" ") };
  return inteiro ? { escolhas } : {};
}

/** O que vem no combo sem ninguém escolher: o principal, os produtos e os subprodutos. */
const oQueVem = ({ id, combo }) => JSON.stringify(
  [id, ...[combo?.produtos, combo?.subprodutos].map((lista) => (lista ?? []).map((x) => `${x.id}:${x.quantidade}`).sort())],
);

/**
 * O item do pedido com o cardápio de agora:
 * - `igual`: pode ir como está;
 * - `mudou`: mudou de preço, de `de` para `para`;
 * - `fora`: não está mais à venda (`porque`; `parte` quando o que acabou é algo que
 *   já vem no combo, e não o próprio item);
 * - `remontar`: precisa ser montado de novo (`porque`): uma escolha saiu da venda
 *   (`parte`), ou o cadastro mudou de um jeito que não deixa refazer a conta com certeza.
 *
 * `item` é o que vale agora: em `igual` e `mudou`, com o preço e as escolhas de agora;
 * em `fora` e `remontar`, o que veio, sem mudança. Os nomes que as frases dizem são os
 * que estão no pedido. Não mexe nas entradas.
 *
 * `combos` e `gruposPorProduto` null: os produtos são os de agora, mas as escolhas e os
 * combos não vieram do banco (ajuste da revisão). Confere só o que depende dos produtos: se
 * o próprio está à venda, o preço do item sem escolhas e, desde a rodada 316, se a escolha
 * ou algo que já vem no combo acabou. O preço do item que tem escolhas, a escolha pausada e
 * o combo fora da lista ficam como estão (`igual`).
 *
 * @param {object} item o item do pedido (`{ id, name, price, qty, combo? }`)
 * @param {{ products: object[], combos?: object[]|null, gruposPorProduto?: Record<string, object[]>|null }} catalogo
 *   o catálogo da tela (com o aviso `acabou` nos produtos), os combos à venda com os `grupos` deles, e os grupos de escolha dos produtos
 * @returns {{ situacao: "igual"|"mudou"|"fora"|"remontar", item: object, de?: number, para?: number, porque?: string, parte?: true }}
 */
export function conferirItem(item, { products, combos = [], gruposPorProduto = {} }) {
  const comboId = item.combo?.comboId ?? null;
  const naoVai = (situacao, porque, parte) => ({ situacao, porque, item, ...(parte ? { parte: true } : {}) });
  const antes = item.combo?.escolhas ?? [];
  const semAsEscolhas = combos === null || gruposPorProduto === null;
  const soPelosProdutos = () => {
    const semVolta = escolhasSemVolta(antes, products);
    return semVolta ? naoVai("remontar", semVolta, true) : { situacao: "igual", item };
  };

  let grupos;
  let montar;
  if (comboId === null) {
    const produto = products.find((p) => mesmoId(p.id, item.id));
    if (!produtoVendavel(produto)) return naoVai("fora", porQueSaiuDaVenda({ ...produto, name: item.name }));
    if (semAsEscolhas && antes.length > 0) return soPelosProdutos();
    grupos = semAsEscolhas ? [] : gruposPorProduto[produto.id] ?? [];
    montar = (escolhas) => montarItemProdutoEscolhas(produto, escolhas);
  } else {
    const combo = semAsEscolhas ? comoCombo(item) : combos.find((c) => mesmoId(c.id, comboId));
    if (!combo) return naoVai("fora", porQueSaiuDaVenda({ name: item.name }));
    const acabado = produtoAcabadoNoCombo(combo, products);
    if (acabado) return naoVai("fora", porQueSaiuDaVenda(acabado), true);
    if (semAsEscolhas) return soPelosProdutos();
    grupos = combo.grupos ?? [];
    montar = (escolhas) => montarItemCombo(combo, escolhas);
  }

  const { escolhas, sairam } = escolhasDeAgora(antes, grupos, products);
  if (sairam) return naoVai("remontar", sairam, true);
  if (!escolhas) return naoVai("remontar", `As escolhas de ${item.name} mudaram no cardápio.`);
  const montado = montar(escolhas);
  if (comboId !== null && oQueVem(montado) !== oQueVem(item)) return naoVai("remontar", `O que vem em ${item.name} mudou no cardápio.`);

  const deAgora = item.combo ? { ...item, combo: montado.combo } : item;
  if (centavos(montado.price) === centavos(item.price)) return { situacao: "igual", item: deAgora };
  return { situacao: "mudou", de: item.price, para: montado.price, item: { ...deAgora, price: montado.price } };
}
