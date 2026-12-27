import { useCallback, useLayoutEffect, useRef, useState } from "react";

/**
 * Relê a lista de produtos e devolve a lista relida (ajuste 3 da integração das
 * rodadas 298, 299 e 300). O `recarregarProdutos` do catálogo só diz se a leitura
 * deu certo; a lista nova chega a quem a usa no desenho seguinte. Este gancho
 * espera esse desenho e devolve a lista que a tela passou a ter, para quem
 * precisa conferir nela o produto gravado sem resposta do banco
 * (`conferirCadastrosSemResposta`) antes de cadastrar de novo.
 *
 * @param {Array<object>} products - a lista que a tela recebe (do catálogo ou por prop)
 * @param {() => Promise<{ error?: unknown }>} recarregarProdutos
 * @returns {{
 *   reler: () => Promise<{ error: unknown|null, produtos: Array<object>|null }>,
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

  const reler = useCallback(async () => {
    if (!recarregarProdutos) return { error: { message: "sem releitura" }, produtos: null };
    let resposta;
    try {
      resposta = await recarregarProdutos();
    } catch (erro) {
      resposta = { error: erro ?? { message: "a releitura falhou" } };
    }
    if (resposta?.error) return { error: resposta.error, produtos: null };
    return { error: null, produtos: await esperarDesenho() };
  }, [recarregarProdutos, esperarDesenho]);

  return { reler, esperarDesenho };
}
