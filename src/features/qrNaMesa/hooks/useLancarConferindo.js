import { useRef, useState } from "react";
import { pedidosNoCarrinho } from "@/features/qrNaMesa/regras/pedidoDaMesa";

/**
 * Põe a conferência do pedido da mesa na frente do que grava o carrinho (rodada 320): o
 * Lançar pedido, o Finalizar comanda e o Lançar e sair. O lançamento é o de sempre, sem
 * mudar nada dentro dele. Sem item de pedido da mesa no carrinho, nem isto acontece.
 *
 * `acao(nome)` devolve a ação da tela com a conferência na frente; `conferindo` é verdade
 * até o lançamento terminar, para o botão esperar como no "Salvando".
 *
 * Enquanto o banco responde, a pessoa pode voltar e abrir outra comanda. O toque foi para
 * a de antes: a resposta atrasada não lança o que está na tela de agora.
 *
 * @param {object} tela o que o gancho da tela devolve
 * @param {ReturnType<typeof import("./usePedidoDaMesa").usePedidoDaMesa>} pedido
 * @param {(tela: object) => string|undefined} comandaDaTela para onde o carrinho vai
 */
export function useLancarConferindo(tela, pedido, comandaDaTela) {
  // O lançamento em andamento, com a comanda do toque.
  const [emAndamento, setEmAndamento] = useState(null);
  const ultimo = useRef(null);
  // A tela de quando a resposta chega, e não a de quando a pessoa tocou.
  const agora = useRef(tela);
  agora.current = tela;

  const acao = (nome) => async (...args) => {
    const ids = pedidosNoCarrinho(agora.current.cartItems);
    if (ids.length === 0 && !pedido.naMao?.porEscolher.length) return agora.current[nome](...args);
    const comanda = comandaDaTela(agora.current);
    if (ultimo.current && ultimo.current.comanda === comanda) return undefined;
    const este = { comanda };
    const marcar = (qual) => { ultimo.current = qual; setEmAndamento(qual); };
    marcar(este);
    const aindaAqui = () => {
      const noCarrinho = pedidosNoCarrinho(agora.current.cartItems);
      return ultimo.current === este && comandaDaTela(agora.current) === comanda && ids.every((id) => noCarrinho.includes(id));
    };
    try {
      if (!(await pedido.conferirAntesDeLancar(ids))) return false;
      if (!aindaAqui()) return undefined;
      const resposta = await agora.current[nome](...args);
      pedido.avisarQueLancou(ids);
      return resposta;
    } finally {
      if (ultimo.current === este) marcar(null);
    }
  };
  return { acao, conferindo: emAndamento !== null && emAndamento.comanda === comandaDaTela(tela) };
}
