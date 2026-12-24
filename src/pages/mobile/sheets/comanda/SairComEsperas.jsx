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
 * Props:
 * - aberto: boolean
 * - qtd: número de pedidos em espera
 * - guardadas: se o celular guardou as esperas
 * - onSair, onCancelar: () => void
 * - onRevisar?: () => void (abre a lista de esperas)
 */
export default function SairComEsperas({ aberto, qtd, guardadas, onSair, onCancelar, onRevisar }) {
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
          {perguntaDeSair(qtd)}
        </h2>
        <p
          id="sair-com-esperas-texto"
          className={`sair-com-esperas__texto${guardadas ? "" : " sair-com-esperas__texto--perde"}`}
        >
          {explicacaoDeSair(qtd, guardadas)}
        </p>

        {onRevisar ? (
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
