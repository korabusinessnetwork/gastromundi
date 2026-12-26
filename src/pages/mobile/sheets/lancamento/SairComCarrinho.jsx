import { LuShoppingCart } from "react-icons/lu";
import "./SairComCarrinho.css";

/**
 * SairComCarrinho, a pergunta que aparece quando o garçom toca em Sair com
 * itens no carrinho que ainda não foram lançados (rodada 293, g18).
 *
 * É a mesma pergunta do Voltar da Frente de Caixa no computador, com as
 * mesmas três escolhas: "Lançar e sair" (a mais visível, porque é a segura),
 * "Sair sem lançar" e "Continuar no pedido". Tocar fora é o mesmo que
 * continuar no pedido.
 *
 * Props:
 * - aberto: boolean
 * - qtd: quantos itens estão no carrinho
 * - onLancar, onSairSemLancar, onContinuar: () => void
 */
export default function SairComCarrinho({ aberto, qtd, onLancar, onSairSemLancar, onContinuar }) {
  if (!aberto) return null;
  const titulo = qtd === 1 ? "1 item ainda não foi lançado" : `${qtd} itens ainda não foram lançados`;
  return (
    <div className="sair-com-carrinho">
      <button
        type="button"
        className="sair-com-carrinho__fundo"
        onClick={onContinuar}
        aria-label="Fechar a pergunta e continuar no pedido"
        tabIndex={-1}
      />
      <div
        className="sair-com-carrinho__painel"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="sair-com-carrinho-titulo"
        aria-describedby="sair-com-carrinho-texto"
      >
        <div className="sair-com-carrinho__icone" aria-hidden="true">
          <LuShoppingCart />
        </div>
        <h2 id="sair-com-carrinho-titulo" className="sair-com-carrinho__titulo">{titulo}</h2>
        <p id="sair-com-carrinho-texto" className="sair-com-carrinho__texto">
          Se você sair agora sem lançar, eles somem do pedido.
        </p>
        <div className="sair-com-carrinho__acoes">
          <button type="button" autoFocus className="sair-com-carrinho__btn sair-com-carrinho__btn--lancar" onClick={onLancar}>
            Lançar e sair
          </button>
          <button type="button" className="sair-com-carrinho__btn sair-com-carrinho__btn--descartar" onClick={onSairSemLancar}>
            Sair sem lançar
          </button>
          <button type="button" className="sair-com-carrinho__btn" onClick={onContinuar}>
            Continuar no pedido
          </button>
        </div>
      </div>
    </div>
  );
}
