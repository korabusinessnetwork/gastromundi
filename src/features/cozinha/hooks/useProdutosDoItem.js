import { useEffect, useMemo, useState } from "react";
import { buscarComposicaoDoCombo } from "@/features/cardapio/dados/combos";
import { carregarGruposDoCombo, carregarGruposDoProduto } from "@/features/cardapio/dados/gruposEscolha";
import { produtosDoCombo, produtosDoItem } from "@/features/cardapio/regras/acabou";

const ID_DE_COMBO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Os produtos que um item do pedido leva, para a cozinha dizer qual acabou
 * (rodada 231). No item lançado pela casa a resposta já está nele; no combo que
 * veio do delivery só há o id do combo, e a composição é lida na hora.
 *
 * O delivery também não guarda no item o que o cliente escolheu, só o texto.
 * `faltamEscolhas` diz isso à janela, para ela não oferecer o prato inteiro
 * calada a quem ficou só sem um sabor.
 *
 * @returns {{ produtos: object[], carregando: boolean, faltamEscolhas: boolean }}
 */
export function useProdutosDoItem(item, products) {
  const doItem = useMemo(() => produtosDoItem(item, products), [item, products]);
  const comboId = doItem.length === 0 && ID_DE_COMBO.test(String(item?.id ?? "")) ? String(item.id) : null;
  // Todo item da casa com escolha leva `combo`; sem ele, só perguntando ao
  // cadastro se este produto tem escolha.
  const produtoId = doItem.length > 0 && !item.combo ? doItem[0].id : null;
  const [lido, setLido] = useState({ comboId: null, combo: null });
  const [donoComEscolhas, setDonoComEscolhas] = useState(null);

  useEffect(() => {
    if (!comboId) return undefined;
    let ativo = true;
    const guardar = (combo) => { if (ativo) setLido({ comboId, combo }); };
    // Falha vira "sem produto": a janela diz por onde ir.
    buscarComposicaoDoCombo(comboId).then(({ data }) => guardar(data), () => guardar(null));
    return () => { ativo = false; };
  }, [comboId]);

  useEffect(() => {
    if (comboId === null && produtoId === null) return undefined;
    let ativo = true;
    const busca = comboId ? carregarGruposDoCombo(comboId) : carregarGruposDoProduto(produtoId);
    // Sem resposta a janela fica como está: o aviso é ajuda, não trava.
    busca.then(({ data }) => { if (ativo && data.length > 0) setDonoComEscolhas(comboId ?? produtoId); }, () => {});
    return () => { ativo = false; };
  }, [comboId, produtoId]);

  const faltamEscolhas = donoComEscolhas !== null && donoComEscolhas === (comboId ?? produtoId);
  if (!comboId) return { produtos: doItem, carregando: false, faltamEscolhas };
  if (lido.comboId !== comboId) return { produtos: [], carregando: true, faltamEscolhas };
  return { produtos: produtosDoCombo(lido.combo, products), carregando: false, faltamEscolhas };
}
