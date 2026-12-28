import { LuLogOut, LuSend } from "react-icons/lu";
import { explicacaoDeSair, perguntaDeSair } from "@/features/comandas/regras/esperasGuardadas";
import "./SairComEsperas.css";

/**
 * SairComEsperas, a pergunta que aparece quando o garçom toca em Sair com
 * pedidos em espera (rodada 281, TD069).
 *
 * Diz quantos são, que ainda não foram para a cozinha e, conforme o celular
 * conseguiu guardar ou não, se eles ficam guardados para a mesma pessoa ou se
 * perdem. A ação mais visível é a segura, "Revisar e enviar"; sair continua a
 * um toque, em "Sair mesmo assim". Sem a lista de esperas à mão (aviso de caixa
 * fechado), "Revisar e enviar" não aparece. Tocar fora é o mesmo que Cancelar.
 *
 * Rodada 314: o pedido sendo montado (o carrinho) também fica guardado no
 * aparelho, e a pergunta diz que há um ("Sair com 2 pedidos em espera e um
 * sendo montado?"), contando ele junto na explicação. Só com ele, sem espera
 * (no aviso de caixa fechado, onde a pergunta do carrinho não vem), ela é
 * "Sair com um pedido sendo montado?", e "Revisar e enviar" não aparece.
 *
 * Ajuste da revisão da rodada 314: os itens do pedido da mesa no carrinho não
 * ficam guardados, e a explicação diz que eles continuam na aba Comandas.
 *
 * Props:
 * - aberto: boolean
 * - qtd: número de pedidos em espera
 * - carrinho?: se há um pedido sendo montado que fica guardado (com item que não
 *   é do pedido da mesa)
 * - pedidoDaMesa?: se há itens do pedido da mesa no carrinho
 * - guardadas: se o celular guardou tudo (as esperas e o carrinho)
 * - onSair, onCancelar: () => void
 * - onRevisar?: () => void (abre a lista de esperas)
 */
export default function SairComEsperas({ aberto, qtd, carrinho = false, pedidoDaMesa = false, guardadas, onSair, onCancelar, onRevisar }) {
  if (!aberto) return null;
  return (
    <div className="sair-com-esperas">
      <button
        type="button"
        className="sair-com-esperas__fundo"
        onClick={onCancelar}
        aria-label="Fechar a pergunta e continuar no sistema"
        tabIndex={-1}
      />
      <div
        className="sair-com-esperas__painel"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="sair-com-esperas-titulo"
        aria-describedby="sair-com-esperas-texto"
      >
        <div className="sair-com-esperas__icone" aria-hidden="true">
          <LuLogOut />
        </div>
        <h2 id="sair-com-esperas-titulo" className="sair-com-esperas__titulo">
          {perguntaDeSair(qtd, carrinho || pedidoDaMesa)}
        </h2>
        <p
          id="sair-com-esperas-texto"
          className={`sair-com-esperas__texto${guardadas ? "" : " sair-com-esperas__texto--perde"}`}
        >
          {explicacaoDeSair(qtd, guardadas, carrinho, pedidoDaMesa)}
        </p>

        {onRevisar && qtd > 0 ? (
          <button type="button" className="sair-com-esperas__revisar" onClick={onRevisar}>
            <LuSend aria-hidden="true" />
            Revisar e enviar
          </button>
        ) : null}
        <div className="sair-com-esperas__acoes">
          <button type="button" className="sair-com-esperas__cancelar" onClick={onCancelar}>
            Cancelar
          </button>
          <button
            type="button"
            className={`sair-com-esperas__sair${guardadas ? "" : " sair-com-esperas__sair--perde"}`}
            onClick={onSair}
          >
            <LuLogOut aria-hidden="true" />
            Sair mesmo assim
          </button>
        </div>
      </div>
    </div>
  );
}
