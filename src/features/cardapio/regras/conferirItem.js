// O item que ficou guardado, conferido com o cardápio de agora (rodada 315, TD102).
//
// O carrinho e o pedido em espera do celular ficam guardados no aparelho por até 2
// horas (rodadas 281 e 314). Nesse meio tempo o produto pode ter sido pausado,
// excluído, a cozinha pode ter avisado que acabou, e o preço pode ter mudado. Esta
// regra refaz o item com o catálogo que a tela tem agora, pelas mesmas contas de
// quando ele é montado (`montarItemProdutoEscolhas`, `montarItemCombo`) e pelas
// mesmas regras de venda (`produtoVendavel`, `produtoAcabadoNoCombo`,
// `resolverOpcoes`), e diz o que aconteceu com ele. Sem certeza, não inventa preço:
// diz que o item precisa ser montado de novo.
//
// Função pura. Quem decide se o catálogo é confiável é quem chama.

import { resolverOpcoes, regraValida } from "@/features/cardapio/dados/gruposEscolha";
import { produtoVendavel } from "@/features/cardapio/regras/categoriasProduto";
import { porQueSaiuDaVenda, produtoAcabadoNoCombo } from "@/features/cardapio/regras/acabou";
import { montarItemCombo, montarItemProdutoEscolhas } from "@/features/cardapio/regras/combos";

const mesmoId = (a, b) => String(a) === String(b);
const centavos = (reais) => Math.round((Number(reais) || 0) * 100);
const quantas = (escolhas) => escolhas.reduce((t, e) => t + (Number(e.qtd ?? 1) || 1), 0);

/** O grupo tem esta opção no cadastro, à venda ou não. */
function temAOpcao(grupo, produtoId, products) {
  if (grupo.origem === "categoria") return products.some((p) => mesmoId(p.id, produtoId) && p.category === grupo.categoria);
  return (grupo.itens ?? []).some((it) => mesmoId(it.produtoId, produtoId));
}

/** A opção como a janela de escolhas a oferece agora, ou undefined. */
const opcaoDeAgora = (grupo, produtoId, products) => resolverOpcoes(grupo, products).find((o) => mesmoId(o.produtoId, produtoId));

/** Os dois grupos cobram o mesmo por estas escolhas. */
const mesmaConta = (a, b, escolhas, products) => regraValida(a.regraPreco) === regraValida(b.regraPreco)
  && escolhas.every((e) => opcaoDeAgora(a, e.produtoId, products)?.preco === opcaoDeAgora(b, e.produtoId, products)?.preco);

/**
 * De qual grupo de agora são as escolhas feitas num grupo de antes, ou null sem
 * certeza. O id é a resposta quando ele ainda existe. Salvar o produto ou o combo no
 * cadastro apaga e cria os grupos de novo, com outro id, mesmo quando só o preço
 * mudou: aí vale o único grupo livre que tem todas estas opções. Havendo mais de um,
 * só serve se todos cobram o mesmo, porque então a conta não depende de qual é.
 */
function grupoDeAgora(grupoId, escolhas, livres, products) {
  const pelaId = livres.find((g) => mesmoId(g.id, grupoId));
  if (pelaId) return pelaId;
  const [primeiro, ...outros] = livres.filter((g) => escolhas.every((e) => temAOpcao(g, e.produtoId, products)));
  return primeiro && outros.every((g) => mesmaConta(primeiro, g, escolhas, products)) ? primeiro : null;
}

/** A quantidade escolhida cabe no que o grupo pede agora (teto zero é sem limite). */
function cabeNoGrupo(grupo, n) {
  const teto = Number(grupo.maximo ?? 1) || 0;
  return n >= (Number(grupo.minimo ?? 0) || 0) && (teto === 0 || n <= teto);
}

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
  const saiu = (e) => porQueSaiuDaVenda({ ...products.find((p) => mesmoId(p.id, e.produtoId)), name: e.nome });
  // O produto da escolha não existe mais: é isso que a pessoa precisa saber, com ou sem o grupo.
  const excluidas = antes.filter((e) => !products.some((p) => mesmoId(p.id, e.produtoId)));
  if (excluidas.length > 0) return { sairam: excluidas.map(saiu).join(" ") };
  const livres = [...grupos];
  const escolhas = [];
  const sairam = [];
  for (const [grupoId, doGrupo] of porGrupo) {
    const grupo = grupoDeAgora(grupoId, doGrupo, livres, products);
    if (!grupo || !doGrupo.every((e) => temAOpcao(grupo, e.produtoId, products))) return {};
    livres.splice(livres.indexOf(grupo), 1);
    for (const e of doGrupo) {
      const opcao = opcaoDeAgora(grupo, e.produtoId, products);
      if (opcao) escolhas.push({ ...e, nome: opcao.nome, preco: opcao.preco, grupoId: grupo.id, regra: regraValida(grupo.regraPreco) });
      else sairam.push(saiu(e));
    }
    if (!cabeNoGrupo(grupo, quantas(doGrupo))) return {};
  }
  if (sairam.length > 0) return { sairam: sairam.join(" ") };
  // O grupo em que nada foi escolhido não pode ter passado a ser obrigatório.
  return livres.every((g) => cabeNoGrupo(g, 0)) ? { escolhas } : {};
}

/** O que vem no combo sem ninguém escolher: o principal, os produtos e os subprodutos. */
const oQueVem = ({ id, combo }) => JSON.stringify(
  [id, ...[combo?.produtos, combo?.subprodutos].map((lista) => (lista ?? []).map((x) => `${x.id}:${x.quantidade}`).sort())],
);

/**
 * O item guardado com o cardápio de agora:
 * - `igual`: pode ir como está;
 * - `mudou`: mudou de preço, de `de` para `para`;
 * - `fora`: não está mais à venda (`porque`; `parte` quando o que acabou é algo que
 *   já vem no combo, e não o próprio item);
 * - `remontar`: precisa ser montado de novo (`porque`): uma escolha saiu da venda
 *   (`parte`), ou o cadastro mudou de um jeito que não deixa refazer a conta com certeza.
 *
 * `item` é o que vale agora: em `igual` e `mudou`, com o preço e as escolhas de agora;
 * em `fora` e `remontar`, o guardado, sem mudança. Os nomes que as frases dizem são os
 * que estão no pedido. Não mexe nas entradas.
 *
 * @param {object} item o item guardado (`{ id, name, price, qty, combo? }`)
 * @param {{ products: object[], combos?: object[], gruposPorProduto?: Record<string, object[]> }} catalogo
 *   o catálogo da tela (com o aviso `acabou` nos produtos), os combos à venda com os `grupos` deles, e os grupos de escolha dos produtos
 * @returns {{ situacao: "igual"|"mudou"|"fora"|"remontar", item: object, de?: number, para?: number, porque?: string, parte?: true }}
 */
export function conferirItem(item, { products, combos = [], gruposPorProduto = {} }) {
  const comboId = item.combo?.comboId ?? null;
  const naoVai = (situacao, porque, parte) => ({ situacao, porque, item, ...(parte ? { parte: true } : {}) });

  let grupos;
  let montar;
  if (comboId === null) {
    const produto = products.find((p) => mesmoId(p.id, item.id));
    if (!produtoVendavel(produto)) return naoVai("fora", porQueSaiuDaVenda({ ...produto, name: item.name }));
    grupos = gruposPorProduto[produto.id] ?? [];
    montar = (escolhas) => montarItemProdutoEscolhas(produto, escolhas);
  } else {
    const combo = combos.find((c) => mesmoId(c.id, comboId));
    if (!combo) return naoVai("fora", porQueSaiuDaVenda({ name: item.name }));
    const acabado = produtoAcabadoNoCombo(combo, products);
    if (acabado) return naoVai("fora", porQueSaiuDaVenda(acabado), true);
    grupos = combo.grupos ?? [];
    montar = (escolhas) => montarItemCombo(combo, escolhas);
  }

  const { escolhas, sairam } = escolhasDeAgora(item.combo?.escolhas ?? [], grupos, products);
  if (sairam) return naoVai("remontar", sairam, true);
  if (!escolhas) return naoVai("remontar", `As escolhas de ${item.name} mudaram no cardápio.`);
  const montado = montar(escolhas);
  if (comboId !== null && oQueVem(montado) !== oQueVem(item)) return naoVai("remontar", `O que vem em ${item.name} mudou no cardápio.`);

  const deAgora = item.combo ? { ...item, combo: montado.combo } : item;
  if (centavos(montado.price) === centavos(item.price)) return { situacao: "igual", item: deAgora };
  return { situacao: "mudou", de: item.price, para: montado.price, item: { ...deAgora, price: montado.price } };
}
