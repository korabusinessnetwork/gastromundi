import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { createPortal } from "react-dom";
import { LuX, LuEye, LuEyeOff, LuTriangleAlert } from "react-icons/lu";
import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";
import { itensNaoCancelados } from "@/features/comandas/regras/comandaItens";
import { RECUSAS_DA_SENHA } from "@/features/comandas/regras/cancelamentoNaComanda";
import { mensagemDeFalha } from "@/features/pdv/regras/mensagemDeFalha";

// Janela de cancelar a comanda inteira: motivo e senha de gerente na mesma
// tela, na mesma ordem do cancelamento de item.
//
// TD036 (rodada 207): a senha vai junto com o cancelamento e é conferida no
// banco, no mesmo passo. Recusa da senha fica no campo da senha; sem internet,
// mensalidade e falha aparecem na própria janela, que continua aberta; a
// comanda que outro aparelho já fechou ou cancelou fecha a janela e volta para
// a lista, com o aviso do que houve. Cancelada, o aviso diz quem autorizou.
export default function ModalCancelarComanda({ tela }) {
  const {
    setMode, selected, setSelected, cancelarComanda, setShowCancelarComanda, cancelarSenha,
    setCancelarSenha, cancelarSenhaErro, setCancelarSenhaErro, cancelarSenhaVis,
    setCancelarSenhaVis, cancelarErro, setCancelarErro, cancelarMotivo,
    setCancelarMotivo, cancelandoComanda, setCancelandoComanda, notify,
  } = tela;
  const qtdItens = itensNaoCancelados(selected?.items).length;
  const fechar = () => setShowCancelarComanda(false);
  const podeConfirmar = !cancelandoComanda && !!cancelarMotivo.trim() && !!cancelarSenha;

  const voltarParaALista = () => {
    setShowCancelarComanda(false);
    setSelected(null);
    setMode("grid");
  };

  const confirmar = async () => {
    if (!podeConfirmar) return;
    setCancelandoComanda(true);
    setCancelarErro("");
    try {
      const { error, autorizadoPor } = await cancelarComanda(selected, cancelarMotivo, cancelarSenha);
      if (error) {
        if (RECUSAS_DA_SENHA.includes(error.code)) { setCancelarSenhaErro(error.message); return; }
        if (error.code === "comanda_fechada") { voltarParaALista(); notify?.(error.message, "err"); return; }
        // A frase já vem pronta do contexto (sem internet, mensalidade, recusa).
        setCancelarErro(error.message || "Não foi possível cancelar a comanda. Tente novamente.");
        return;
      }
      voltarParaALista();
      notify?.(`${fmtComanda(selected?.comanda)} cancelada${autorizadoPor ? `, autorizado por ${autorizadoPor}` : ""}.`, "ok");
    } catch (err) {
      setCancelarErro(mensagemDeFalha(err, "Não foi possível cancelar a comanda. Tente novamente."));
    } finally {
      setCancelandoComanda(false);
    }
  };

  return createPortal(
        <div
          {...fecharAoClicarFora(fechar)}
          className="pdv__cancelar-overlay"
        >
          <div className="pdv__cancelar-card">
            {/* Header */}
            <div className="pdv__cancelar-header">
              <div>
                <div className="pdv__modal-titulo pdv__cancelar-titulo">Cancelar comanda?</div>
                <div className="pdv__modal-subtitulo pdv__cancelar-subtitulo">{fmtComanda(selected?.comanda)}</div>
              </div>
              <button type="button" onClick={fechar} aria-label="Fechar" className="pdv__modal-icone-btn pdv__cancelar-close-btn">
                <LuX size={20} />
              </button>
            </div>

            <div className="pdv__cancelar-body">
              {/* Mesmo padrão dos outros cancelamentos: o que sai, o motivo e,
                  por último, a senha de quem autoriza. Um botão só confirma. */}
              <div className="pdv__modal-aviso pdv__cancelar-aviso">
                <LuTriangleAlert size={14} className="gm-icone-texto" aria-hidden="true" /> {qtdItens === 1 ? "1 item será cancelado" : `${qtdItens} itens serão cancelados`} e vai para o relatório de cancelamentos.
              </div>

              <div className="pdv__cancelar-campo">
              <label className="pdv__modal-label" htmlFor="pdv-cancelar-motivo">
                Motivo do cancelamento <span className="pdv__modal-vermelho">*</span>
              </label>
              <input
                id="pdv-cancelar-motivo"
                autoFocus
                type="text"
                value={cancelarMotivo}
                onChange={e => setCancelarMotivo(e.target.value)}
                placeholder="Ex: cliente desistiu, erro no pedido..."
                maxLength={120}
                className={`pdv__modal-input pdv__cancelar-motivo-input${cancelarMotivo.trim() ? " pdv__cancelar-motivo-input--preenchido" : ""}`}
              />
              </div>

              <div className="pdv__cancelar-campo">
              <label className="pdv__modal-label" htmlFor="pdv-cancelar-senha">
                Senha do administrador ou gerente <span className="pdv__modal-vermelho">*</span>
              </label>
              <div className="pdv__cancelar-senha-wrap">
                <input
                  id="pdv-cancelar-senha"
                  type={cancelarSenhaVis ? "text" : "password"}
                  value={cancelarSenha}
                  onChange={e => { setCancelarSenha(e.target.value); setCancelarSenhaErro(""); setCancelarErro(""); }}
                  onKeyDown={e => { if (e.key === "Enter" && podeConfirmar) confirmar(); }}
                  placeholder="Senha de admin ou gerente"
                  aria-invalid={!!cancelarSenhaErro}
                  className="pdv__modal-input pdv__cancelar-input"
                />
                <button
                  type="button"
                  onClick={() => setCancelarSenhaVis(v => !v)}
                  aria-label={cancelarSenhaVis ? "Esconder senha" : "Mostrar senha"}
                  className="pdv__modal-icone-btn pdv__cancelar-olho-btn"
                >
                  {cancelarSenhaVis ? <LuEyeOff size={18} /> : <LuEye size={18} />}
                </button>
              </div>
              {cancelarSenhaErro && <div role="alert" className="pdv__modal-erro">{cancelarSenhaErro}</div>}
              </div>

              {cancelarErro && <div role="alert" className="pdv__modal-erro">{cancelarErro}</div>}

              <div className="pdv__confirm-acoes">
                <button
                  type="button"
                  onClick={fechar}
                  className="pdv__modal-btn pdv__modal-btn--secundario pdv__confirm-btn"
                >
                  Voltar
                </button>
                <button
                  type="button"
                  onClick={confirmar}
                  disabled={!podeConfirmar}
                  className="pdv__modal-btn pdv__modal-btn--primario pdv__confirm-btn pdv__confirm-btn-sim"
                >
                  {cancelandoComanda ? "Cancelando..." : "Sim, cancelar"}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
  );
}
