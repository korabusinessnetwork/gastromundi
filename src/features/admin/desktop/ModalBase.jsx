import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { createPortal } from "react-dom";
import {
  LuX, LuCheck
} from "react-icons/lu";

// Enquanto grava, a janela não fecha: a resposta chegaria com outra janela
// aberta, e a fecharia com o que já estava digitado nela (rodada 236, ajuste 1).
export default function ModalBase({ title, onClose, onSave, onCadastrarComoNovo, saveLabel = "Salvar", saving, width = 540, recusa, children }) {
  // Outro aparelho excluiu o que está aberto aqui: Salvar só recusaria de novo.
  const foiExcluido = recusa?.motivo === "excluido";
  return createPortal(
    <div
      {...fecharAoClicarFora(onClose, !saving)}
      className="admin__modal-overlay"
    >
      <div className="admin__modal" style={{ "--admin-modal-w": `${width}px` }}>
        <div className="admin__modal-topo">
          <div className="admin__modal-titulo">{title}</div>
          <button aria-label="Fechar"
            onClick={onClose}
            disabled={saving}
            className="admin__modal-fechar"
          >
            <LuX size={16} />
          </button>
        </div>
        {children}
        {recusa && <div role="alert" className="admin__modal-erro">{recusa.mensagem}</div>}
        {foiExcluido && (
          <button onClick={onCadastrarComoNovo} className="admin__modal-recadastrar">
            Cadastrar como novo
          </button>
        )}
        <div className="admin__modal-botoes">
          <button onClick={onClose} disabled={saving} className="admin__modal-cancelar">
            Cancelar
          </button>
          <button
            onClick={onSave}
            disabled={saving || foiExcluido}
            className="admin__modal-salvar"
          >
            {saving ? "Salvando..." : <><LuCheck size={14} />{saveLabel}</>}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
