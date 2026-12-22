import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { createPortal } from "react-dom";

export default function DeleteConfirm({ msg, onCancel, onConfirm, erro, excluindo }) {
  return createPortal(
    <div {...fecharAoClicarFora(onCancel, !excluindo)} className="admin__delete-overlay">
      <div className="admin__delete-modal">
        <div className="admin__delete-titulo">Confirmar exclusão</div>
        <div className="admin__delete-msg">{msg}</div>
        {erro && <div role="alert" className="admin__modal-erro">{erro}</div>}
        <div className="admin__delete-botoes">
          <button onClick={onCancel} disabled={excluindo} className="admin__delete-cancelar">Cancelar</button>
          <button onClick={onConfirm} disabled={excluindo} className="admin__delete-confirmar">{excluindo ? "Excluindo..." : "Excluir"}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}
