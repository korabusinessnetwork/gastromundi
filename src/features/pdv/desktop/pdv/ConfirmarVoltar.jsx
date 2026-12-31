import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { LuShoppingCart } from "react-icons/lu";
import { createPortal } from "react-dom";
import { fmtComanda, rotuloNaFrase } from "@/features/comandas/regras/rotuloComanda";

// Pergunta antes de sair da comanda com itens que ainda não foram lançados.
// Na correria um toque no Voltar apagava o carrinho inteiro sem aviso. Desde a
// rodada 293 (g18), o Sair do menu faz a mesma pergunta: as respostas vêm do
// usePdv, que sabe se a saída é só da comanda ou também do sistema. No meio de
// um lançamento ela não aparece: o Voltar e o Sair pedem para esperar, e a que
// estava aberta fecha quando o lançamento começa, porque "eles somem do pedido"
// não seria verdade com o pedido já indo para a cozinha (ajuste da revisão do
// segundo ajuste da rodada 293). As escolhas travadas com "salvando" ficam só
// como garantia. Com pedido da mesa no carrinho (rodada 320), o sistema confere
// antes de gravar: nesse pedaço ("soConferindo") sair sem lançar ainda é verdade.
//
// Rodada 348, ajuste 3 da revisão: com a comanda da tela já de outro cliente, "Lançar e
// sair" poria o pedido na conta dele, e era o botão do foco. Quem fica na frente é levar o
// pedido para outra comanda, e o de pôr nesta diz em qual conta põe.
export default function ConfirmarVoltar({ tela }) {
  const { selected, cartItems, continuarNoPedido, sairSemLancar, lancarESair, lancarEmOutra, salvando, soConferindo } = tela;
  const deOutro = selected?._avisada?.id ? selected._avisada : null;
  const nestaESair = `Pôr na ${rotuloNaFrase(selected?.comanda)}${deOutro?.curto ? `, ${deOutro.curto}` : ""}, e sair`;
  const qtd = cartItems.reduce((soma, item) => soma + (Number(item.qty) || 1), 0);
  const fechar = continuarNoPedido;
  return createPortal(
    <div {...fecharAoClicarFora(fechar)} className="pdv__confirm-overlay">
      <div className="pdv__confirm-card" role="alertdialog" aria-modal="true" aria-labelledby="pdv-confirm-voltar-titulo">
        <div className="pdv__confirm-header">
          <div className="pdv__modal-emoji-circulo pdv__confirm-emoji">
            <LuShoppingCart size={22} aria-hidden="true" />
          </div>
          <div>
            <div id="pdv-confirm-voltar-titulo" className="pdv__modal-titulo pdv__confirm-titulo">
              {qtd === 1 ? "1 item ainda não foi lançado" : `${qtd} itens ainda não foram lançados`}
            </div>
            <div className="pdv__modal-subtitulo pdv__confirm-subtitulo">{fmtComanda(selected?.comanda)}</div>
          </div>
        </div>

        <div className="pdv__modal-aviso pdv__confirm-aviso">
          {deOutro && `A ${rotuloNaFrase(selected.comanda)} agora é outra: ${deOutro.quem}. Se o pedido não é dela, leve-o para outra comanda, sem digitar de novo. `}
          Se você sair agora sem lançar, eles somem do pedido.
        </div>

        <div className="pdv__confirm-acoes pdv__confirm-acoes--empilhadas">
          {deOutro && (
            <button
              type="button"
              autoFocus
              onClick={lancarEmOutra}
              disabled={salvando}
              className="pdv__modal-btn pdv__modal-btn--primario pdv__confirm-btn pdv__confirm-btn-lancar"
            >
              Lançar em outra comanda
            </button>
          )}
          <button
            type="button"
            autoFocus={!deOutro}
            onClick={lancarESair}
            disabled={salvando}
            className={`pdv__modal-btn pdv__confirm-btn ${deOutro ? "pdv__modal-btn--secundario" : "pdv__modal-btn--primario pdv__confirm-btn-lancar"}`}
          >
            {deOutro ? nestaESair : "Lançar e sair"}
          </button>
          <button
            type="button"
            onClick={sairSemLancar}
            disabled={salvando && !soConferindo}
            className="pdv__modal-btn pdv__modal-btn--secundario pdv__confirm-btn pdv__confirm-btn-descartar"
          >
            Sair sem lançar
          </button>
          <button
            type="button"
            onClick={fechar}
            className="pdv__modal-btn pdv__modal-btn--secundario pdv__confirm-btn"
          >
            Continuar no pedido
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
