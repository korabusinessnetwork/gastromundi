import { useEffect, useMemo, useState } from "react";
import { buscarComposicaoDoCombo } from "@/features/cardapio/dados/combos";
import { escolhaSoNoTexto, produtosDoCombo, produtosDoItem } from "@/features/cardapio/regras/acabou";
import { comboDoDelivery } from "@/features/cozinha/regras/receita";

const NADA_LIDO = { comboId: null, combo: null, falhou: false };

/**
 * Os produtos que um item do pedido leva, para a cozinha dizer qual acabou
 * (rodada 231) e ler a receita de cada um (rodada 346). No item lançado pela casa a resposta já está nele; no combo que
 * veio do delivery só há o id do combo, e a composição é lida na hora.
 *
 * `falhou` é a leitura que não respondeu, que não é a mesma coisa que o item
 * sem produto no cadastro: a primeira se resolve tentando de novo.
 *
 * O delivery também não guarda no item o que o cliente escolheu, só o texto.
 * `faltamEscolhas` diz isso à janela, para ela não oferecer o prato inteiro
 * calada a quem ficou só sem um sabor. Sai do próprio item, sem consulta: a
 * frase que chegava depois empurrava os botões na hora do toque.
 *
 * @returns {{ produtos: object[], carregando: boolean, falhou: boolean, tentarDeNovo: Function, faltamEscolhas: boolean }}
 */
export function useProdutosDoItem(item, products) {
  const doItem = useMemo(() => produtosDoItem(item, products), [item, products]);
  const comboId = doItem.length === 0 && comboDoDelivery(item) ? String(item.id) : null;
  const [lido, setLido] = useState(NADA_LIDO);
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    if (!comboId) return undefined;
    let ativo = true;
    const guardar = (combo, falhou) => { if (ativo) setLido({ comboId, combo, falhou }); };
    buscarComposicaoDoCombo(comboId).then(({ data, error }) => guardar(data, Boolean(error)), () => guardar(null, true));
    return () => { ativo = false; };
  }, [comboId, tentativa]);

  const tentarDeNovo = () => {
    setLido(NADA_LIDO);
    setTentativa((t) => t + 1);
  };

  const respondeu = comboId === null || lido.comboId === comboId;
  return {
    produtos: comboId === null ? doItem : respondeu ? produtosDoCombo(lido.combo, products) : [],
    carregando: !respondeu,
    falhou: comboId !== null && respondeu && lido.falhou,
    tentarDeNovo,
    faltamEscolhas: escolhaSoNoTexto(item),
  };
}
