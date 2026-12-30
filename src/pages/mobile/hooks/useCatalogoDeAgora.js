import { useMemo } from "react";

/**
 * O cardápio de agora, para conferir o pedido do celular (rodada 315, o que voltou do
 * aparelho; rodada 316, também o que está aberto na tela), ou null enquanto ele não é confiável: conferir com o cardápio errado trocaria o preço
 * pelo errado, ou travaria o pedido sem motivo.
 *
 * Confiável quer dizer: a carga do app terminou, os produtos vieram (lista vazia é carga
 * que falhou ou login vencido, e não cardápio vazio), e vieram do banco. A CÓPIA OFFLINE é
 * da última carga com internet e pode ser mais velha que o próprio pedido: conferir com ela
 * devolveria um preço antigo. Quem diz de onde os produtos vieram é o catálogo
 * (`produtosDaCopia`, no `CatalogoProvider`), e não esta tela, que pode abrir muito depois
 * da carga: adivinhada aqui, a origem errava nos dois sentidos (ajuste da revisão).
 *
 * As escolhas e os combos são outra leitura (`cargaOpcoes`). Se ela falha, ou se vale a
 * cópia dela, os produtos continuam valendo: o cardápio vem com `combos` e
 * `gruposPorProduto` null, e a conferência fica no que depende só dos produtos
 * (`conferirItem`).
 *
 * `conferindo` é a espera curta de quando os produtos já vieram e as escolhas ainda
 * estão a caminho: dura uma leitura (com limite de tempo) e acaba em carga boa ou em
 * falha. Sem internet não há o que esperar. Nesse meio tempo o cardápio vem marcado
 * (`escolhasACaminho`): já dá para conferir o item do pedido da mesa, que só depende dos
 * produtos, e o resto do pedido espera (ajuste 1 da revisão da rodada 316).
 *
 * Sem internet, os produtos que vieram do banco continuam valendo, e o cardápio diz que ela
 * caiu (`semInternet`): a troca de um item do pedido da mesa precisa dela (integração da 316).
 *
 * @param {{ products: object[], produtosDaCopia: boolean, combos: object[], gruposPorProduto: object, cargaOpcoes: string, carregandoOApp: boolean, redeOnline: boolean }} p
 * @returns {{ catalogo: { products: object[], combos: object[]|null, gruposPorProduto: object|null, escolhasACaminho?: true, semInternet?: true } | null, conferindo: boolean }}
 */
export function useCatalogoDeAgora({ products, produtosDaCopia, combos, gruposPorProduto, cargaOpcoes, carregandoOApp, redeOnline }) {
  const doBanco = !carregandoOApp && !produtosDaCopia && products.length > 0;
  const conferindo = doBanco && cargaOpcoes === "carregando" && redeOnline !== false;
  const comEscolhas = cargaOpcoes === "ok";
  const semInternet = redeOnline === false;
  const catalogo = useMemo(() => {
    if (!doBanco) return null;
    return {
      products, combos: comEscolhas ? combos : null, gruposPorProduto: comEscolhas ? gruposPorProduto : null,
      ...(conferindo ? { escolhasACaminho: true } : {}),
      ...(semInternet ? { semInternet: true } : {}),
    };
  }, [doBanco, conferindo, comEscolhas, semInternet, products, combos, gruposPorProduto]);
  return { catalogo, conferindo };
}
