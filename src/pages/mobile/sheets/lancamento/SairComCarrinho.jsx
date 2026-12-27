import { LuShoppingCart } from "react-icons/lu";
import { textoDeSairComCarrinho } from "@/features/comandas/regras/carrinhoGuardado";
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
 * Rodada 314: o carrinho passou a ficar guardado no aparelho. "Sair sem lançar"
 * não apaga mais: a pergunta diz que ele fica guardado para a mesma pessoa, por
 * até 2 horas. Só quando o celular não conseguiu guardar ela diz que ele pode
 * se perder, em vermelho, com o "Sair sem lançar" em vermelho também, como o
 * "Sair mesmo assim" da pergunta das esperas.
 *
 * Ajuste da revisão da rodada 314: os itens do pedido da mesa não ficam
 * guardados. A pergunta fala só dos outros e diz que os da mesa continuam na aba
 * Comandas; só com eles, não promete guardar nada.
 *
 * Props:
 * - aberto: boolean
 * - qtd: quantos itens estão no carrinho
 * - daMesa?: quantos desses itens vieram do pedido da mesa
 * - guardado: se o celular guardou o carrinho
 * - onLancar, onSairSemLancar, onContinuar: () => void
 */
export default function SairComCarrinho({ aberto, qtd, daMesa = 0, guardado, onLancar, onSairSemLancar, onContinuar }) {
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
        <p
          id="sair-com-carrinho-texto"
          className={`sair-com-carrinho__texto${guardado ? "" : " sair-com-carrinho__texto--perde"}`}
        >
          {textoDeSairComCarrinho(qtd, guardado, daMesa)}
        </p>
        <div className="sair-com-carrinho__acoes">
          <button type="button" autoFocus className="sair-com-carrinho__btn sair-com-carrinho__btn--lancar" onClick={onLancar}>
            Lançar e sair
          </button>
          <button
            type="button"
            className={`sair-com-carrinho__btn${guardado ? "" : " sair-com-carrinho__btn--descartar"}`}
            onClick={onSairSemLancar}
          >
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
