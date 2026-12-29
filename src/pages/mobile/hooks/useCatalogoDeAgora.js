import { useMemo, useState } from "react";

/**
 * O cardápio de agora, para conferir o pedido que voltou do aparelho (rodada 315), ou
 * null enquanto ele não é confiável: conferir com o cardápio errado trocaria o preço
 * pelo errado, ou travaria o pedido sem motivo.
 *
 * Confiável quer dizer: a carga do app terminou, os produtos vieram (lista vazia é carga
 * que falhou ou login vencido, e não cardápio vazio), as escolhas e os combos vieram do
 * banco (`cargaOpcoes` "ok", e não a cópia delas), e os produtos não são os da cópia
 * offline.
 *
 * A CÓPIA OFFLINE é da última carga com internet e pode ser mais velha que o próprio
 * pedido: conferir com ela devolveria um preço antigo. `abriuSemInternet` não basta para
 * reconhecê-la, porque ele se apaga quando a rede volta e o cardápio da tela continua o
 * da cópia. Por isso o gancho guarda os produtos que estavam na tela quando a abertura
 * sem internet terminou: enquanto algum deles, o mesmo objeto, ainda estiver no
 * catálogo, ele é o da cópia; a releitura do banco troca todos.
 *
 * `conferindo` é a espera curta de quando os produtos já vieram e as escolhas ainda
 * estão a caminho: dura uma leitura (com limite de tempo) e acaba em carga boa ou em
 * falha. Sem internet não há o que esperar.
 *
 * @param {{ products: object[], combos: object[], gruposPorProduto: object, cargaOpcoes: string, carregandoOApp: boolean, abriuSemInternet: boolean, redeOnline: boolean }} p
 * @returns {{ catalogo: { products: object[], combos: object[], gruposPorProduto: object } | null, conferindo: boolean }}
 */
export function useCatalogoDeAgora({ products, combos, gruposPorProduto, cargaOpcoes, carregandoOApp, abriuSemInternet, redeOnline }) {
  // A abertura: se está em andamento, se em algum momento ela ficou sem internet, e os
  // produtos da cópia quando terminou. Estado derivado, ajustado no próprio desenho.
  const [abertura, setAbertura] = useState({ emAndamento: true, semInternet: false, copia: null });
  let atual = abertura;
  // Uma carga nova começa do zero.
  if (carregandoOApp && !atual.emAndamento) atual = { emAndamento: true, semInternet: false, copia: null };
  if (abriuSemInternet && !atual.semInternet) atual = { ...atual, semInternet: true };
  if (!carregandoOApp && atual.emAndamento) atual = { ...atual, emAndamento: false, copia: atual.semInternet ? new Set(products) : null };
  if (atual !== abertura) setAbertura(atual);

  const { copia } = atual;
  const veioDoBanco = !carregandoOApp && products.length > 0 && !(copia && products.some((p) => copia.has(p)));
  const confiavel = veioDoBanco && cargaOpcoes === "ok";
  const catalogo = useMemo(
    () => (confiavel ? { products, combos, gruposPorProduto } : null),
    [confiavel, products, combos, gruposPorProduto],
  );
  return { catalogo, conferindo: veioDoBanco && cargaOpcoes === "carregando" && redeOnline !== false };
}
