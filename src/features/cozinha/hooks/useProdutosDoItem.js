import { useEffect, useMemo, useState } from "react";
import { buscarComposicaoDoCombo } from "@/features/cardapio/dados/combos";
import { produtosDoCombo, produtosDoItem } from "@/features/cardapio/regras/acabou";

const ID_DE_COMBO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Os produtos que um item do pedido leva, para a cozinha dizer qual acabou
 * (rodada 231). No item lançado pela casa a resposta já está nele; no combo que
 * veio do delivery só há o id do combo, e a composição é lida na hora.
 *
 * @returns {{ produtos: object[], carregando: boolean }}
 */
export function useProdutosDoItem(item, products) {
  const doItem = useMemo(() => produtosDoItem(item, products), [item, products]);
  const comboId = doItem.length === 0 && ID_DE_COMBO.test(String(item?.id ?? "")) ? String(item.id) : null;
  const [lido, setLido] = useState({ comboId: null, combo: null });

  useEffect(() => {
    if (!comboId) return undefined;
    let ativo = true;
    const guardar = (combo) => { if (ativo) setLido({ comboId, combo }); };
    // Falha vira "sem produto": a janela diz por onde ir.
    buscarComposicaoDoCombo(comboId).then(({ data }) => guardar(data), () => guardar(null));
    return () => { ativo = false; };
  }, [comboId]);

  if (!comboId) return { produtos: doItem, carregando: false };
  if (lido.comboId !== comboId) return { produtos: [], carregando: true };
  return { produtos: produtosDoCombo(lido.combo, products), carregando: false };
}
