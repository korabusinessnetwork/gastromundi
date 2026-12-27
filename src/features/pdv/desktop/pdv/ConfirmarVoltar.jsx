import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { LuShoppingCart } from "react-icons/lu";
import { createPortal } from "react-dom";
import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";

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
export default function ConfirmarVoltar({ tela }) {
  const { selected, cartItems, continuarNoPedido, sairSemLancar, lancarESair, salvando, soConferindo } = tela;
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
          Se você sair agora sem lançar, eles somem do pedido.
        </div>

        <div className="pdv__confirm-acoes pdv__confirm-acoes--empilhadas">
          <button
            type="button"
            autoFocus
            onClick={lancarESair}
            disabled={salvando}
            className="pdv__modal-btn pdv__modal-btn--primario pdv__confirm-btn pdv__confirm-btn-lancar"
          >
            Lançar e sair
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
