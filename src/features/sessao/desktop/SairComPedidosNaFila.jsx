import { createPortal } from "react-dom";
import { LuInbox, LuLogOut } from "react-icons/lu";
import { useFecharModal } from "@/hooks/useFecharModal";
import { EXPLICACAO_DA_FILA, PERGUNTA_DA_FILA } from "@/features/sessao/regras/guardaDeEnvio";
import "./SairComPedidosNaFila.css";

/**
 * A pergunta do Sair do computador com pedido guardado neste computador que
 * ainda não foi lançado (rodada 334, TD086): sem internet, ou com o link de
 * volta depois de um lançamento daqui que foi para a fila, até a fila subir.
 * O ícone é o dos pedidos guardados, e não o de sem internet: com o link de
 * volta, a nuvem cortada dizia uma coisa falsa (integração das rodadas 330 a 336).
 *
 * Por que é intuitiva (princípio nº 1): o título é a pergunta, a frase diz o que
 * acontece com os pedidos e o que fazer, e a ação mais visível é a segura,
 * "Continuar no sistema", o caminho da regra da rodada 281 (a fila só sobe com
 * alguém no sistema). Sair continua a um toque, em "Sair mesmo assim", como na
 * pergunta de sair com esperas do celular. Esc e o toque fora são o mesmo que
 * continuar.
 */
export default function SairComPedidosNaFila({ onContinuar, onSair }) {
  const fundo = useFecharModal(onContinuar);
  return createPortal(
    <div className="sair-com-fila__fundo" {...fundo}>
      <div
        className="sair-com-fila"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="sair-com-fila-titulo"
        aria-describedby="sair-com-fila-texto"
      >
        <div className="sair-com-fila__icone" aria-hidden="true">
          <LuInbox />
        </div>
        <h2 id="sair-com-fila-titulo" className="sair-com-fila__titulo">{PERGUNTA_DA_FILA}</h2>
        <p id="sair-com-fila-texto" className="sair-com-fila__texto">{EXPLICACAO_DA_FILA}</p>
        <div className="sair-com-fila__acoes">
          <button type="button" autoFocus className="sair-com-fila__continuar" onClick={onContinuar}>
            Continuar no sistema
          </button>
          <button type="button" className="sair-com-fila__sair" onClick={onSair}>
            <LuLogOut aria-hidden="true" />
            Sair mesmo assim
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
