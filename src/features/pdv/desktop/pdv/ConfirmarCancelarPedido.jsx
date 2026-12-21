import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { LuTrash2 } from "react-icons/lu";
import { createPortal } from "react-dom";
import { logAction } from "@/features/auditoria/dados/logger";
import { emitirEvento } from "@/features/jarvas/dados/jarvas";
import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";
import { COMANDA_NAO_APAGADA } from "@/features/comandas/dados/comandas";

// Confirmação antes de cancelar o pedido em andamento.
//
// Rodada 220 (E-3 do raio-x do Jarvas): a comanda aberta no quadrado vazio só
// existe na tela até alguém lançar item (`_virtual`). Cancelar essa comanda só
// fecha a tela: não há o que apagar no banco, nem motivo a guardar, nem
// cancelamento a registrar. Antes ela virava "comanda:cancelar" e
// "pedido.cancelado", e o Jarvas contava como cancelamento do operador.
//
// Ajuste da revisão de segurança (A-1): essa comanda pode ter itens no carrinho
// que ainda não foram lançados, e sair dela descarta o carrinho. A janela diz
// quantos itens somem e põe "Continuar no pedido" em primeiro lugar, como o
// Voltar faz no mesmo caso; sem isso, a frase "Ela só sai da tela" dava a
// entender que nada se perdia, e o carrinho sumia num toque.
export default function ConfirmarCancelarPedido({ tela }) {
  const {
    selected, cartItems, currentUser, removePending, setConfirmCancelar, confirmCancelarMotivo,
    setConfirmCancelarMotivo, cancelandoComanda, setCancelandoComanda, handleBack, notify,
  } = tela;
  const soNaTela = selected?._virtual === true;
  const qtdNoCarrinho = (Array.isArray(cartItems) ? cartItems : [])
    .reduce((soma, item) => soma + (Number(item.qty) || 1), 0);
  const descartaCarrinho = soNaTela && qtdNoCarrinho > 0;
  const avisoSoNaTela = !descartaCarrinho
    ? "Esta comanda ainda não foi salva e nada foi lançado nela. Ela só sai da tela."
    : qtdNoCarrinho === 1
      ? "Esta comanda ainda não foi salva. O item que ainda não foi lançado vai sumir."
      : `Esta comanda ainda não foi salva. Os ${qtdNoCarrinho} itens que ainda não foram lançados vão sumir.`;
  return createPortal(
        <div
          {...fecharAoClicarFora(() => setConfirmCancelar(false))}
          className="pdv__confirm-overlay"
        >
          <div className="pdv__confirm-card">
            <div className="pdv__confirm-header">
              <div className="pdv__modal-emoji-circulo pdv__confirm-emoji">
                <LuTrash2 size={22} aria-hidden="true" />
              </div>
              <div>
                <div className="pdv__modal-titulo pdv__confirm-titulo">Cancelar comanda?</div>
                <div className="pdv__modal-subtitulo pdv__confirm-subtitulo">
                  {fmtComanda(selected?.comanda)}
                </div>
              </div>
            </div>

            <div className="pdv__modal-aviso pdv__confirm-aviso">
              {soNaTela
                ? avisoSoNaTela
                : "Nada foi lançado ainda, então não precisa de senha. A comanda some da lista e isso não pode ser desfeito."}
            </div>

            {!soNaTela && (
              <div className="pdv__confirm-campo">
                <label className="pdv__modal-label" htmlFor="pdv-cancelar-pedido-motivo">
                  Motivo do cancelamento <span className="pdv__modal-vermelho">*</span>
                </label>
                <input
                  id="pdv-cancelar-pedido-motivo"
                  autoFocus
                  type="text"
                  value={confirmCancelarMotivo}
                  onChange={e => setConfirmCancelarMotivo(e.target.value)}
                  placeholder="Ex: cliente desistiu, erro no pedido..."
                  maxLength={120}
                  className={`pdv__modal-input pdv__confirm-input${confirmCancelarMotivo.trim() ? " pdv__confirm-input--preenchido" : ""}`}
                />
              </div>
            )}

            <div className="pdv__confirm-acoes">
              <button
                type="button"
                autoFocus={descartaCarrinho}
                onClick={() => setConfirmCancelar(false)}
                className="pdv__modal-btn pdv__modal-btn--secundario pdv__confirm-btn"
              >
                {descartaCarrinho ? "Continuar no pedido" : "Voltar"}
              </button>
              <button
                onClick={async () => {
                  if (cancelandoComanda) return;
                  setConfirmCancelar(false);
                  if (soNaTela) {
                    handleBack();
                    return;
                  }
                  setCancelandoComanda(true);
                  try {
                    const itensComanda = Array.isArray(selected?.items) ? selected.items : [];
                    // Remove primeiro: log e evento só depois do banco confirmar,
                    // senão a trilha registra um cancelamento que não aconteceu.
                    const { error } = await removePending(selected.id);
                    // Nenhuma linha saiu do banco: a comanda já não estava
                    // aberta (outro aparelho fechou ou cancelou). Não é
                    // cancelamento deste operador; volta para a lista, como na
                    // janela com senha.
                    if (error?.code === COMANDA_NAO_APAGADA) {
                      notify?.("Nada foi cancelado, esta comanda já não está aberta. Ela pode ter sido fechada ou cancelada em outro aparelho.", "err");
                      handleBack();
                      return;
                    }
                    if (error) {
                      notify?.("Não foi possível cancelar a comanda. Tente novamente.", "err");
                      return;
                    }
                    logAction(currentUser?.username, "comanda:cancelar", { msg: `Comanda cancelada: ${fmtComanda(selected.comanda)}`, name: currentUser?.name, role: currentUser?.role, comanda: selected.comanda, motivo: confirmCancelarMotivo.trim(), items: itensComanda });
                    emitirEvento("pedido.cancelado", "pedidos", { pedido_id: selected.id, comanda: selected.comanda, motivo: confirmCancelarMotivo.trim(), itens: itensComanda.length }, currentUser?.username);
                    handleBack();
                  } finally {
                    setCancelandoComanda(false);
                  }
                }}
                disabled={!soNaTela && !confirmCancelarMotivo.trim()}
                className="pdv__modal-btn pdv__modal-btn--primario pdv__confirm-btn pdv__confirm-btn-sim"
              >
                Sim, cancelar
              </button>
            </div>
          </div>
        </div>,
        document.body
  );
}
