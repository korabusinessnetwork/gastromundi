import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { createPortal } from "react-dom";
import { LuShieldAlert } from "react-icons/lu";
import { ehGerencia } from "@/constants/roles";

// Janela que pede a senha para o caixa abrir o relatório. Rodada 280: com a
// senha certa, o Relatório abre de verdade, só até a pessoa sair dele. Rodada
// 312: a senha é de quem tem a permissão Relatórios, e a janela diz isso antes.
export default function ModalSenhaRelatorio({ tela }) {
  const {
    fecharAuthRel, authUser, setAuthUser, authPass, setAuthPass, authError, setAuthError, authLoading, handleAuthRelatorio,
    currentUser,
  } = tela;
  // Ajuste 2 da revisão da rodada 280: o Gerente com Relatórios desligado também
  // vê o cadeado, e a própria senha não vale. A janela diz isso antes de ele digitar.
  const quemDigita = ehGerencia(currentUser)
    ? "Outro gerente ou o administrador, com a permissão Relatórios, digita o usuário e a senha dele. O Relatório fica liberado até você sair dele."
    : "Um gerente ou administrador com a permissão Relatórios digita o usuário e a senha dele. O Relatório fica liberado até você sair dele.";
  return createPortal(
        <div
          {...fecharAoClicarFora(fecharAuthRel)}
          className="sidebar-janela__overlay sidebar-janela__overlay--escuro"
        >
          <div className="sidebar-janela sidebar-janela--senha">
            {/* Header */}
            <div className="sidebar-janela__topo">
              <div className="sidebar-janela__icone">
                <LuShieldAlert size={22} />
              </div>
              <div>
                <div className="sidebar__modal-titulo sidebar-janela__titulo">Acesso Restrito</div>
                <div className="sidebar__modal-subtitulo sidebar-janela__subtitulo">
                  {quemDigita}
                </div>
              </div>
            </div>

            {/* Campos */}
            <div className="sidebar-janela__campos">
              <div>
                <div className="sidebar__form-label sidebar-janela__label">Usuário</div>
                <input
                  id="auth-rel-user"
                  autoFocus
                  value={authUser}
                  onChange={e => { setAuthUser(e.target.value); setAuthError(""); }}
                  onKeyDown={e => e.key === "Enter" && document.getElementById("auth-rel-pass")?.focus()}
                  placeholder="nome de usuário"
                  // Autorização de gerente, nunca o login de quem está no
                  // terminal: um nome próprio, para o navegador não ligar este
                  // par ao da tela de entrada nem oferecer salvar a senha
                  // (ajuste 2 da revisão da rodada 280, segurança B-1 e A-01).
                  name="autorizacao-gerente-usuario"
                  autoComplete="off"
                  data-1p-ignore
                  data-lpignore="true"
                  aria-invalid={!!authError}
                  className="sidebar__input sidebar-janela__input"
                />
              </div>
              <div>
                <div className="sidebar__form-label sidebar-janela__label">Senha</div>
                <input
                  id="auth-rel-pass"
                  type="password"
                  value={authPass}
                  onChange={e => { setAuthPass(e.target.value); setAuthError(""); }}
                  onKeyDown={e => e.key === "Enter" && handleAuthRelatorio()}
                  placeholder="••••••••"
                  // O mesmo padrão das outras janelas de senha de gerente: sem
                  // isto o navegador do terminal compartilhado preenchia a senha
                  // salva e o Caixa abria o Relatório sozinho.
                  name="autorizacao-gerente"
                  autoComplete="new-password"
                  data-1p-ignore
                  data-lpignore="true"
                  aria-invalid={!!authError}
                  className="sidebar__input sidebar-janela__input"
                />
              </div>
              {authError && (
                <div role="alert" className="sidebar__alerta sidebar-janela__alerta">
                  {authError}
                </div>
              )}
            </div>

            {/* Botões */}
            <div className="sidebar-janela__botoes">
              <button
                onClick={fecharAuthRel}
                className="sidebar__modal-btn sidebar-janela__btn sidebar-janela__btn--cancelar"
              >
                Cancelar
              </button>
              <button
                onClick={handleAuthRelatorio}
                disabled={!authUser.trim() || !authPass || authLoading}
                className="sidebar__modal-btn sidebar-janela__btn sidebar-janela__btn--confirmar"
              >
                {authLoading ? "Verificando..." : "Acessar Relatório"}
              </button>
            </div>
          </div>
        </div>,
        document.body
  );
}
