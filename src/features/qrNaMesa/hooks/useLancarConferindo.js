import { useRef, useState } from "react";
import { pedidosNoCarrinho } from "@/features/qrNaMesa/regras/pedidoDaMesa";

/**
 * Põe a conferência do pedido da mesa na frente do que grava o carrinho (rodada 310): o
 * Lançar pedido, o Finalizar comanda e o Lançar e sair. O lançamento é o de sempre, sem
 * mudar nada dentro dele. Sem item de pedido da mesa no carrinho, nem isto acontece.
 *
 * `acao(nome)` devolve a ação da tela com a conferência na frente; `conferindo` é verdade
 * enquanto o banco responde, para o botão esperar como no "Salvando".
 *
 * @param {object} tela o que o gancho da tela devolve
 * @param {ReturnType<typeof import("./usePedidoDaMesa").usePedidoDaMesa>} pedido
 */
export function useLancarConferindo(tela, pedido) {
  const [conferindo, setConferindo] = useState(false);
  const ocupado = useRef(false);
  // A tela de quando a resposta chega, e não a de quando a pessoa tocou.
  const agora = useRef(tela);
  agora.current = tela;

  const acao = (nome) => async (...args) => {
    const ids = pedidosNoCarrinho(agora.current.cartItems);
    if (ids.length === 0 && !pedido.naMao?.porEscolher.length) return agora.current[nome](...args);
    if (ocupado.current) return undefined;
    ocupado.current = true;
    setConferindo(true);
    let pode = false;
    try {
      pode = await pedido.conferirAntesDeLancar(ids);
    } finally {
      ocupado.current = false;
      setConferindo(false);
    }
    if (!pode) return false;
    const resposta = await agora.current[nome](...args);
    pedido.avisarQueLancou(ids);
    return resposta;
  };
  return { acao, conferindo };
}
