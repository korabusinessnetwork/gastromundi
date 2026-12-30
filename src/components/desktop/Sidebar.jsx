import { NavLink } from "react-router-dom";
import SidebarBranding from "./SidebarBranding";
import {
  LuReceipt, LuChartBar, LuLock, LuLockOpen, LuLogOut, LuChevronLeft, LuCircle, LuHistory, LuSparkles, LuBookMarked
} from "react-icons/lu";
import { NAV_ICONS } from "./sidebar/apoio";
import { useSidebar } from "@/app/hooks/useSidebar";
import ModalSenhaRelatorio from "./sidebar/ModalSenhaRelatorio";
import ModalComandasFechadas from "./sidebar/ModalComandasFechadas";
import ConfirmarCancelamentoVenda from "./sidebar/ConfirmarCancelamentoVenda";
import ModalUpgradePlano from "./sidebar/ModalUpgradePlano";
import BotaoFeedback from "@/components/shared/BotaoFeedback";
import "./Sidebar.css";

// `antesDeTrocarDeTela(ir)` (rodada 334): o layout do computador confere antes de
// trocar de tela pelo menu (o lançamento em curso, os itens não lançados da
// Frente de Caixa). Devolve true quando ficou com a troca, e chama `ir` depois,
// se for o caso; sem ele, o menu troca na hora, como antes.
export default function Sidebar({ caixaAberto, onFechamento, onAbertura, onMovimentoCaixa, onLogout, onBackToChoice, onClose, antesDeTrocarDeTela }) {
  const tela = useSidebar({ caixaAberto, onFechamento, onAbertura, onMovimentoCaixa, onLogout, onBackToChoice, onClose });
  const {
    upgradeInfo, setUpgradeInfo, showFechadas, setShowFechadas, cancelVenda, showAuthRel, currentUser, sz, podeMovimentarCaixa, abertas, fechadas, openAuthRel, temRelatorio, allItems, bottomItems, manuaisVisivel, bloqueadoPorPlano, navigate, location,
  } = tela;

  // Item de navegação: o visual mora em Sidebar.css (sidebar__nav-item e os
  // modificadores --ativo e --bloqueado).
  const classeItem = (isActive) => `sidebar__nav-item${isActive ? " sidebar__nav-item--ativo" : ""}`;


  // O toque num item que troca de tela, no menu e nos Manuais do pé.
  const aoTrocarDeTela = (to) => (e) => {
    e.preventDefault();
    // A gaveta fecha antes, para a pergunta ou o aviso ficarem à vista.
    onClose?.();
    const ir = () => navigate(to, { state: { ts: Date.now() } });
    if (antesDeTrocarDeTela?.(ir)) return;
    ir();
  };

  const NavItem = ({ item }) => {
    const Icon = NAV_ICONS[item.to] ?? LuReceipt;
    const isActive = location.pathname === item.to;
    return (
      <NavLink
        to={item.to}
        className={classeItem(isActive)}
        onClick={aoTrocarDeTela(item.to)}
      >
        <Icon size={sz.fontBase} />
        <span className="sidebar__nav-rotulo">{item.label}</span>
        {item.badge ? (
          <span className="sidebar__badge-contagem sidebar__badge-contagem--alerta">
            {item.badge}
          </span>
        ) : null}
      </NavLink>
    );
  };

  // Item fora do plano atual: visível, mas bloqueado com convite a upgrade
  // (nunca escondido, nunca leva a tela quebrada — princípio nº 1).
  const LockedByPlanoItem = ({ item }) => {
    const Icon = NAV_ICONS[item.to] ?? LuReceipt;
    return (
      <button
        onClick={() => setUpgradeInfo({ label: item.label })}
        className={`${classeItem(false)} sidebar__nav-item--bloqueado`}
      >
        <Icon size={sz.fontBase} />
        <span className="sidebar__nav-rotulo">{item.label}</span>
        <LuSparkles size={13} className="sidebar__nav-plano" />
      </button>
    );
  };

  return (
    <aside className="sidebar">

      {/* Logo/marca — lê tenant.tema (Fase 6, ADR-007); fallback "GastroMundi" */}
      <SidebarBranding />

      {/* Fechar drawer (mobile) */}
      {onClose && (
        <div className="sidebar__fechar-linha">
          <button aria-label="Fechar" onClick={onClose} className="sidebar__btn-fechar">
            ✕
          </button>
        </div>
      )}

      {/* Usuário */}
      <div className="sidebar__usuario">
        <div className="sidebar__usuario-dados">
          <div className="sidebar__usuario-nome">
            {currentUser?.name}
          </div>
          <div className="sidebar__usuario-linha">
            <span className="sidebar__usuario-handle">{currentUser?.username}</span>
            <span className={`sidebar__status-badge sidebar__status-badge--${caixaAberto ? "aberto" : "fechado"}`}>
              <LuCircle size={5} fill="currentColor" /> {caixaAberto ? "Aberto" : "Fechado"}
            </span>
          </div>
        </div>
        <div className="sidebar__usuario-acoes">
          {onBackToChoice && (
            <button aria-label="Voltar à escolha" onClick={onBackToChoice} title="Voltar à escolha" className="sidebar__icone-btn">
              <LuChevronLeft size={14} />
            </button>
          )}
          <button aria-label="Sair" onClick={onLogout} title="Sair" className="sidebar__icone-btn">
            <LuLogOut size={14} />
          </button>
        </div>
      </div>

      {/* Navegação principal */}
      <nav className="sidebar__nav">
        {allItems.map(item => {
          const guardado = item.to === "/app/relatorio" && !temRelatorio;
          const isActive = location.pathname === item.to;
          // O plano vem antes do cadeado (ajuste 2 da revisão da rodada 280,
          // segurança A-02): sem Relatórios no plano, a senha do gerente não
          // abriria nada, e o Histórico de ações anotaria uma abertura falsa.
          return (
          <div key={item.to}>
            {bloqueadoPorPlano(item) ? (
              <LockedByPlanoItem item={item} />
            ) : guardado ? (
              <button
                onClick={() => { if (!antesDeTrocarDeTela?.(openAuthRel)) openAuthRel(); }}
                className={classeItem(isActive)}
              >
                <LuChartBar size={17} />
                <span className="sidebar__nav-rotulo">{item.label}</span>
                <LuLock size={13} className="sidebar__nav-cadeado" />
              </button>
            ) : (
              <NavItem item={item} />
            )}
            {/* Botão Comandas Fechadas — logo abaixo de Frente de Caixa */}
            {item.to === "/app/pdv" && fechadas.length > 0 && (
              <button
                onClick={() => setShowFechadas(true)}
                className="sidebar__subitem"
              >
                <LuHistory size={14} />
                <span className="sidebar__nav-rotulo">Comandas fechadas</span>
                <span className="sidebar__badge-contagem sidebar__badge-contagem--neutra">
                  {fechadas.length}
                </span>
              </button>
            )}
          </div>
          );
        })}
      </nav>

      {/* Modal Auth — Relatório (caixa) */}
      {showAuthRel && <ModalSenhaRelatorio tela={tela} />}

      {/* Modal Comandas Fechadas */}
      {showFechadas && <ModalComandasFechadas tela={tela} />}

      {/* Leva 15.3 — confirmação de cancelamento de venda fechada */}
      {cancelVenda && <ConfirmarCancelamentoVenda tela={tela} />}

      {/* Estoque + Configurações */}
      {bottomItems.length > 0 && (
        <div className="sidebar__rodape-nav">
          {bottomItems.map(item => bloqueadoPorPlano(item)
            ? <LockedByPlanoItem key={item.to} item={item} />
            : <NavItem key={item.to} item={item} />
          )}
        </div>
      )}

      {/* Reportar algo, no pé do menu: longe do caminho de operar, mas
          alcançável de qualquer tela. Quem vê o problema é quem está no
          balcão, e até aqui não havia caminho entre essa pessoa e o dono.
          Na mesma linha, os Manuais, para toda a equipe (rodada 341): o menu não
          cresce, e na tela baixa o Fechar Caixa continua à vista. */}
      <div className="sidebar__rodape-feedback">
        {manuaisVisivel && (
          <NavLink
            to="/app/manuais"
            title="Passo a passo das telas"
            className={`sidebar__manuais${location.pathname === "/app/manuais" ? " sidebar__manuais--ativo" : ""}`}
            onClick={aoTrocarDeTela("/app/manuais")}
          >
            <LuBookMarked size={14} aria-hidden="true" />
            <span>Manuais</span>
          </NavLink>
        )}
        <BotaoFeedback usuario={currentUser?.username} />
      </div>

      {/* Modal — módulo fora do plano atual (convite a upgrade, princípio nº 1) */}
      {upgradeInfo && <ModalUpgradePlano tela={tela} />}

      {/* Fechar/Abrir Caixa: só para os cargos que as funções do banco
          aceitam (abrir_caixa e fechar_caixa, a mesma lista). Os outros, como
          o garçom que chega pela cozinha, veem só o selo Aberto ou Fechado lá
          em cima, em vez de contar a gaveta inteira para ser recusados no fim
          (ajuste A-02 da rodada 213; prevenção de erro, princípio nº 1). */}
      {podeMovimentarCaixa && (
        <div className="sidebar__caixa">
          {caixaAberto ? (
            <div className="sidebar__caixa-acoes">
              {abertas.length > 0 && (
                <div className="sidebar__aviso-comandas-abertas">
                  {abertas.length} comanda{abertas.length !== 1 ? "s" : ""} em aberto
                </div>
              )}
              {/* F005 — sangria/suprimento: só com o caixa aberto e só para
                  quem opera a gaveta (o bloco inteiro já é só para eles). */}
              {onMovimentoCaixa && (
                <button
                  onClick={onMovimentoCaixa}
                  title="Registrar retirada ou reforço de troco"
                  className="sidebar__caixa-btn sidebar__caixa-btn--movimento"
                >
                  Retirar / Colocar Dinheiro
                </button>
              )}
              <button
                onClick={abertas.length === 0 ? onFechamento : undefined}
                disabled={abertas.length > 0}
                title={abertas.length > 0 ? `Feche as ${abertas.length} comanda(s) abertas antes de fechar o caixa` : "Fechar Caixa"}
                className="sidebar__caixa-btn sidebar__caixa-btn--fechar"
              >
                <LuLock size={15} /> Fechar Caixa
              </button>
            </div>
          ) : (
            <button onClick={onAbertura} className="sidebar__caixa-btn sidebar__caixa-btn--abrir">
              <LuLockOpen size={15} /> Abrir Caixa
            </button>
          )}
        </div>
      )}
    </aside>
  );
}
