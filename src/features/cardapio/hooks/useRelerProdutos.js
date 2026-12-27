import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { buscarProdutosPelaChave } from "@/features/cardapio/dados/produtos";
import { chavesForaDaLista, comOsLidosPelaChave } from "@/features/cardapio/regras/cadastroSemResposta";

/**
 * A lista com os produtos das chaves que ela não tem, lidos direto no banco (ajuste da
 * revisão da rodada 336, ponto 3). A lista relida não pagina (o PostgREST corta em
 * 1000 linhas), e numa loja com mais produtos o da tentativa fica fora dela: a chave
 * repetida nunca era achada, e o cadastro ia de novo com a mesma chave, sem fim. Só
 * quando a procura é pela chave (`chavesForaDaLista`); sem nada a ler, não vai ao banco.
 * A leitura que falha volta como a releitura que falha: sem ela, não dá para saber.
 *
 * @param {Array<object>} produtos - a lista relida
 * @param {Array<{ chaveDoCadastro?: string|null, produto?: object|null }>} candidatos
 * @returns {Promise<{ error: unknown|null, produtos: Array<object>|null }>}
 */
export async function completarPelaChave(produtos, candidatos) {
  const chaves = chavesForaDaLista(produtos, candidatos);
  if (chaves.length === 0) return { error: null, produtos };
  let resposta;
  try {
    resposta = await buscarProdutosPelaChave(chaves);
  } catch (erro) {
    resposta = { error: erro ?? { message: "a leitura pela chave falhou" } };
  }
  if (resposta?.error) return { error: resposta.error, produtos: null };
  return { error: null, produtos: comOsLidosPelaChave(produtos, resposta?.data) };
}

/**
 * Relê a lista de produtos e devolve a lista relida (ajuste 3 da integração das
 * rodadas 298, 299 e 300). O `recarregarProdutos` do catálogo só diz se a leitura
 * deu certo; a lista nova chega a quem a usa no desenho seguinte. Este gancho
 * espera esse desenho e devolve a lista que a tela passou a ter, para quem
 * precisa conferir nela o produto gravado sem resposta do banco
 * (`conferirCadastrosSemResposta`) antes de cadastrar de novo.
 *
 * Com os candidatos, a lista devolvida leva também os produtos das chaves deles que
 * ela não tem, lidos direto no banco (`completarPelaChave`, ajuste da revisão da
 * rodada 336).
 *
 * @param {Array<object>} products - a lista que a tela recebe (do catálogo ou por prop)
 * @param {() => Promise<{ error?: unknown }>} recarregarProdutos
 * @returns {{
 *   reler: (candidatos?: Array<object>) => Promise<{ error: unknown|null, produtos: Array<object>|null }>,
 *   esperarDesenho: () => Promise<Array<object>>,
 * }}
 */
export function useRelerProdutos(products, recarregarProdutos) {
  const espera = useRef([]);
  const [, setDesenho] = useState(0);

  // Depois de cada desenho, quem esperava recebe a lista deste desenho. A
  // releitura do catálogo pediu o desenho antes de `esperarDesenho` pedir o dele,
  // e os dois saem no mesmo: a lista daqui já é a relida.
  useLayoutEffect(() => {
    if (espera.current.length === 0) return;
    const fila = espera.current;
    espera.current = [];
    for (const resolver of fila) resolver(products);
  });

  const esperarDesenho = useCallback(
    () => new Promise((resolver) => {
      espera.current.push(resolver);
      setDesenho((n) => n + 1);
    }),
    [],
  );

  const reler = useCallback(async (candidatos = []) => {
    if (!recarregarProdutos) return { error: { message: "sem releitura" }, produtos: null };
    let resposta;
    try {
      resposta = await recarregarProdutos();
    } catch (erro) {
      resposta = { error: erro ?? { message: "a releitura falhou" } };
    }
    if (resposta?.error) return { error: resposta.error, produtos: null };
    return completarPelaChave(await esperarDesenho(), candidatos);
  }, [recarregarProdutos, esperarDesenho]);

  return { reler, esperarDesenho };
}
