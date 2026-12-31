import { useState } from "react";
import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { LuArmchair } from "react-icons/lu";
import { createPortal } from "react-dom";
import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";
import { LETRAS_DA_MESA } from "@/features/comandas/regras/mesaDaComanda";

// Janela que pede a mesa antes de entrar na comanda.
export default function ModalEscolherMesa({ tela }) {
  const {
    setShowMesa, mesaInput, setMesaInput, apelidoInput, setApelidoInput, mesaPendingOrder, setMesaPendingOrder, salvandoMesa, handleConfirmarMesa,
  } = tela;
  // O aviso de campo obrigatório só aparece depois de uma tentativa de
  // entrar, não em vermelho antes de a pessoa digitar qualquer coisa.
  const [tentou, setTentou] = useState(false);
  const cancelar = () => { setShowMesa(false); setMesaPendingOrder(null); };
  const confirmar = () => {
    if (!mesaInput.trim()) { setTentou(true); return; }
    handleConfirmarMesa();
  };
  return createPortal(
        <div
          {...fecharAoClicarFora(cancelar)}
          className="pdv__mesa-overlay"
        >
          <div className="pdv__mesa-card">
            {/* Header */}
            <div className="pdv__mesa-header">
              <div className="pdv__modal-emoji-circulo pdv__mesa-emoji">
                <LuArmchair size={22} aria-hidden="true" />
              </div>
              <div>
                <div className="pdv__modal-titulo pdv__mesa-titulo">
                  {fmtComanda(mesaPendingOrder.comanda)}
                </div>
                <div className="pdv__transfer-info pdv__mesa-sub">
                  {mesaPendingOrder.mesa ? "Editar mesa e apelido" : "Informe a mesa antes de continuar"}
                </div>
              </div>
            </div>

            {/* Body */}
            <div className="pdv__mesa-body">

              {/* Mesa */}
              <div className="pdv__mesa-campo">
                <label className="pdv__modal-label">
                  Número ou nome da mesa <span className="pdv__modal-vermelho">*</span>
                </label>
                <input
                  autoFocus
                  type="text"
                  value={mesaInput}
                  onChange={e => setMesaInput(e.target.value)}
                  onKeyDown={e => e.key === "Enter" && confirmar()}
                  placeholder="Ex: 5, Varanda, Salão 2..."
                  maxLength={LETRAS_DA_MESA}
                  aria-invalid={tentou && !mesaInput.trim()}
                  className="pdv__modal-input pdv__mesa-input"
                />
                {tentou && !mesaInput.trim() && (
                  <div className="pdv__modal-erro">Informe a mesa para entrar na comanda.</div>
                )}
              </div>

              {/* Apelido */}
              <div className="pdv__mesa-campo">
                <label className="pdv__modal-label">
                  Apelido do cliente <span className="pdv__mesa-label-opcional">(opcional)</span>
                </label>
                <input
                  type="text"
                  value={apelidoInput}
                  onChange={e => setApelidoInput(e.target.value)}
                  onKeyDown={e => e.key === "Enter" && confirmar()}
                  placeholder="Ex: João, Família Silva..."
                  maxLength={LETRAS_DA_MESA}
                  className="pdv__modal-input pdv__mesa-input"
                />
              </div>

              <div className="pdv__mesa-hint">
                Apelido é opcional. Toque em Entrar na comanda ou aperte Enter para continuar.
              </div>

              <div className="pdv__mesa-acoes">
                <button
                  onClick={cancelar}
                  className="pdv__modal-btn pdv__modal-btn--secundario pdv__mesa-btn-cancelar"
                >
                  Cancelar
                </button>
                <button
                  onClick={confirmar}
                  disabled={salvandoMesa}
                  className={`pdv__modal-btn pdv__modal-btn--primario pdv__mesa-btn-entrar${mesaInput.trim() ? " pdv__mesa-btn-entrar--ativo" : ""}${salvandoMesa ? " pdv__mesa-btn-entrar--salvando" : ""}`}
                >
                  {salvandoMesa ? "Entrando..." : "Entrar na comanda →"}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
  );
}
