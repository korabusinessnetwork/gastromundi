import { useState, useEffect, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useSessao, useCatalogo, useComandas, useConfig } from "@/context/AppContext";
import { assinarInsightsJarvas } from "@/features/jarvas/dados/insights";
import { buscarInsights, atualizarStatusInsight } from "@/features/jarvas/dados/jarvas";
import { useConversaDoJarvas } from "@/features/jarvas/hooks/useConversaDoJarvas";
import { estabelecimentoDaSessao } from "@/features/jarvas/dados/painelDoJarvas";
import { podeVerOJarvas, podeCadastrarCardapio, permissoesDaConversa } from "@/features/jarvas/regras/acessoAoJarvas";
import { veAvisosDoJarvas } from "@/features/jarvas/regras/quemUsaOJarvas";
import ConversaDoJarvas from "@/features/jarvas/desktop/ConversaDoJarvas";
import TutoriaisDoJarvas from "@/features/jarvas/desktop/TutoriaisDoJarvas";
import ImportarCardapio from "@/features/jarvas/desktop/ImportarCardapio";
import { LuSparkles, LuX, LuCheck, LuTrash2, LuArrowRight, LuFileUp } from "react-icons/lu";
import "./JarvasPanel.css";

/**
 * Jarvas — central de insights (fase 4 da spec JARVAS.md).
 * Sino flutuante com badge de não lidos + painel lateral.
 * Severidade segue a semântica de cores do Design System:
 * info → azul · warning → âmbar · danger → vermelho.
 *
 * Rodada 217: o sino e o painel só aparecem para a gerência com a permissão
 * Jarvas, no plano com o módulo jarvas (quem não tem não vê, em vez de ver
 * bloqueado). A aba "Perguntar ao Jarvas" abre com o menu de perguntas
 * prontas, de graça e sem limite; o texto digitado procura antes nas perguntas
 * prontas, e só vai à IA depois de a pessoa confirmar. O cadastro do cardápio
 * pelo PDF (rodada 218) abre daqui, para quem pode cadastrar. Enquanto o
 * estabelecimento carrega, o sino não aparece (ajuste 1 da revisão), nem com o
 * estabelecimento de quem saiu quando entra alguém de outro (ajuste 2).
 *
 * 20270227: quando o estabelecimento deixa o Jarvas para toda a equipe
 * (Configurações, Geral), caixa e garçom também veem o botão, que abre direto
 * nas perguntas prontas e na conversa, com a aba Tutoriais ao lado (é de graça
 * e não usa a IA). Os avisos são de gestão: para eles não há aba Avisos,
 * contador nem leitura dos avisos.
 */

// A cor de cada severidade mora em JarvasPanel.css (jarvas-insight--<severidade>).
const SEVERIDADES = ["info", "warning", "danger"];
const LABEL_TIPO = { insight: "Insight", alerta: "Alerta", sugestao: "Sugestão" };
const ROTA_ACAO = {
  abrir_estoque: "/app/estoque",
  abrir_relatorio: "/app/relatorio",
  abrir_fechamentos: "/app/relatorio",
  abrir_logs: "/app/admin",
  abrir_financeiro: "/app/financeiro",
};

// As abas do painel: a gerência vê os avisos; caixa e garçom, com o Jarvas
// liberado para toda a equipe, veem a conversa e os tutoriais (20270227).
const ABAS_DA_GERENCIA = [["insights", "Avisos"], ["chat", "Perguntar ao Jarvas"], ["tutoriais", "Tutoriais"]];
const ABAS_DA_EQUIPE = [["chat", "Perguntar ao Jarvas"], ["tutoriais", "Tutoriais"]];

const tempoRelativo = (iso) => {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `${min}min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
};

export default function JarvasPanel() {
  const { currentUser, moduloHabilitado, tenant } = useSessao();
  const { jarvasPara } = useConfig();
  const { products } = useCatalogo();
  const { pending } = useComandas();
  const navigate = useNavigate();
  const [aberto, setAberto] = useState(false);
  const [insights, setInsights] = useState([]);
  const [carregando, setCarregando] = useState(false);
  // Quem não é da gerência não tem a aba Avisos: abre direto na conversa.
  const veAvisos = veAvisosDoJarvas(currentUser);
  const abaInicial = veAvisos ? "insights" : "chat";
  const [aba, setAba] = useState(abaInicial);
  const [cadastrandoCardapio, setCadastrandoCardapio] = useState(false);
  // O estabelecimento carregado só vale se for o da pessoa logada (ajuste 2 da
  // revisão): quem entra vindo de outro estabelecimento chega, por um instante,
  // com o plano do anterior. Lido a cada desenho porque o token troca no login
  // antes de a pessoa trocar na sessão.
  const pode = podeVerOJarvas(currentUser, moduloHabilitado, tenant, currentUser && tenant ? estabelecimentoDaSessao() : null, jarvasPara);
  const podeCadastrar = pode && podeCadastrarCardapio(currentUser, moduloHabilitado);

  // O computador do restaurante é compartilhado: quem entra depois não abre o
  // painel de quem saiu, e a conversa é limpa pelo gancho.
  const pessoa = `${tenant?.id ?? ""}:${currentUser?.id ?? ""}`;
  const [donoDoPainel, setDonoDoPainel] = useState(pessoa);
  if (donoDoPainel !== pessoa) {
    setDonoDoPainel(pessoa);
    setAberto(false);
    setAba(abaInicial);
    setCadastrandoCardapio(false);
    setInsights([]);
  }
  // Os avisos só para quem os vê (20270227): a aba e a lista ficam vazias e
  // nada é lido nem assinado para caixa e garçom. A aba Tutoriais é de todos
  // que veem o Jarvas.
  const comAvisos = pode && veAvisos;
  const abas = veAvisos ? ABAS_DA_GERENCIA : ABAS_DA_EQUIPE;
  const abaAtual = abas.some(([id]) => id === aba) ? aba : "chat";
  // A conversa de caixa e garçom filtra as perguntas com a chave jarvas
  // ligada, porque foi a escolha do estabelecimento que liberou o Jarvas.
  const usuarioDaConversa = useMemo(
    () => (currentUser ? { ...currentUser, permissions: permissoesDaConversa(currentUser) } : currentUser),
    [currentUser],
  );

  const conversa = useConversaDoJarvas({
    usuario: usuarioDaConversa,
    tenantId: tenant?.id ?? null,
    moduloHabilitado,
    produtos: products,
    insights,
    comandas: pending,
    ativo: pode && aberto && abaAtual === "chat" && !cadastrandoCardapio,
    veAvisos,
  });

  const carregar = useCallback(async () => {
    setCarregando(true);
    const { data } = await buscarInsights({ status: ["novo", "lido"], limite: 50 });
    setInsights(data ?? []);
    setCarregando(false);
  }, []);

  useEffect(() => {
    if (comAvisos) carregar();
  }, [comAvisos, currentUser, carregar]);

  useEffect(() => {
    if (comAvisos && aberto) carregar();
  }, [comAvisos, aberto, carregar]);

  // ── Realtime: novos insights e mudanças de status entre dispositivos ──
  // O postgres_changes respeita RLS — cada operador só recebe os insights
  // que já poderia ver (ex.: estratégico só chega para gerente/admin).
  // Requer Realtime habilitado na tabela `jarvas_insights` (Database → Replication).
  useEffect(() => {
    if (!comAvisos) return;
    return assinarInsightsJarvas({
      aoInserir: (novo) => {
        setInsights(prev => prev.find(i => i.id === novo.id) ? prev : [novo, ...prev]);
      },
      aoAtualizar: (atualizado) => {
        setInsights(prev =>
          ["descartado", "executado"].includes(atualizado.status)
            ? prev.filter(i => i.id !== atualizado.id)
            : prev.map(i => (i.id === atualizado.id ? atualizado : i)),
        );
      },
    });
  }, [comAvisos, currentUser]);

  if (!currentUser || !pode) return null;

  const naoLidos = veAvisos ? insights.filter((i) => i.status === "novo").length : 0;

  const mudarStatus = async (id, status) => {
    setInsights((prev) =>
      status === "descartado" || status === "executado"
        ? prev.filter((i) => i.id !== id)
        : prev.map((i) => (i.id === id ? { ...i, status } : i)),
    );
    await atualizarStatusInsight(id, status, currentUser.username);
  };

  // O botão da tela de origem de uma resposta pronta: a rota que já existe,
  // ou a aba Avisos do próprio painel.
  const irParaDestino = (destino) => {
    if (destino?.aba) { if (abas.some(([id]) => id === destino.aba)) setAba(destino.aba); return; }
    if (!destino?.rota) return;
    setAberto(false);
    navigate(destino.rota);
  };

  const executarAcao = async (insight) => {
    const rota = ROTA_ACAO[insight?.acao?.tipo];
    await mudarStatus(insight.id, "executado");
    setAberto(false);
    if (rota) navigate(rota, { state: { ts: Date.now(), jarvas: insight.acao?.params ?? {} } });
  };

  return (
    <>
      {/* ── Sino flutuante ─────────────────────────────────────── */}
      <button
        onClick={() => setAberto((v) => !v)}
        title={veAvisos ? "Jarvas, avisos e sugestões" : "Jarvas, perguntar"}
        className={`jarvas-bell${naoLidos > 0 ? " jarvas-bell--novos" : ""}`}
      >
        <LuSparkles size={22} />
        {naoLidos > 0 && (
          <span className="jarvas-bell__badge">
            {naoLidos > 99 ? "99+" : naoLidos}
          </span>
        )}
      </button>

      {/* ── Painel lateral ─────────────────────────────────────── */}
      {aberto && (
        <>
          <div
            onClick={() => setAberto(false)}
            className="jarvas-fundo"
          />
          <div className="jarvas-panel">
            {/* Cabeçalho */}
            <div className="jarvas-header">
              <LuSparkles size={18} className="jarvas-header__icone" />
              <div className="jarvas-header__title">
                Jarvas
                <span className="jarvas-header__subtitle">
                  {veAvisos ? "avisos e sugestões" : "perguntas sobre o sistema e o dia"}
                </span>
              </div>
              <button aria-label="Fechar"
                onClick={() => setAberto(false)}
                className="jarvas-header__fechar"
              >
                <LuX size={18} />
              </button>
            </div>

            {/* Cadastro do cardápio pelo PDF (rodada 218), no lugar do conteúdo */}
            {cadastrandoCardapio && (
              <div className="jarvas-cardapio">
                <ImportarCardapio onFechar={() => setCadastrandoCardapio(false)} />
              </div>
            )}

            {!cadastrandoCardapio && (
              <div className="jarvas-tabs">
                {abas.map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => setAba(id)}
                    className={`jarvas-tabs__button${abaAtual === id ? " jarvas-tabs__button--ativa" : ""}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {!cadastrandoCardapio && podeCadastrar && (
              <button type="button" className="jarvas-cardapio__abrir" onClick={() => setCadastrandoCardapio(true)}>
                <LuFileUp size={16} aria-hidden="true" />
                Cadastrar o cardápio pelo PDF
              </button>
            )}

            {/* ── Aba: tutoriais (pedido do dono, 2026-12-22) ────── */}
            {!cadastrandoCardapio && abaAtual === "tutoriais" && (
              <TutoriaisDoJarvas tutoriais={conversa.tutoriais} onAbrir={conversa.abrirTutorial} />
            )}

            {/* ── Aba: conversa ─────────────────────────────────── */}
            {!cadastrandoCardapio && abaAtual === "chat" && (
              <ConversaDoJarvas conversa={conversa} onDestino={irParaDestino} />
            )}

            {/* Lista */}
            {!cadastrandoCardapio && abaAtual === "insights" && (
            <div className="jarvas-list">
              {carregando && insights.length === 0 && (
                <div className="jarvas-list__loading">Carregando…</div>
              )}
              {!carregando && insights.length === 0 && (
                <div className="jarvas-list__empty">
                  Tudo em ordem por aqui. O Jarvas avisa quando algo merecer atenção.
                </div>
              )}
              {insights.map((i) => {
                const severidade = SEVERIDADES.includes(i.severidade) ? i.severidade : "info";
                return (
                  <div key={i.id} className={`jarvas-insight jarvas-insight--${severidade}${i.status === "lido" ? " jarvas-insight--lido" : ""}`}>
                    <div className="jarvas-insight__topo">
                      <span className="jarvas-insight__badge">
                        {LABEL_TIPO[i.tipo] ?? i.tipo}
                      </span>
                      <span className="jarvas-insight__module">{i.modulo}</span>
                      <span className="jarvas-espaco" />
                      <span className="jarvas-insight__time">{tempoRelativo(i.created_at)}</span>
                    </div>
                    <div className="jarvas-insight__title">{i.titulo}</div>
                    <div className="jarvas-insight__description">{i.descricao}</div>
                    <div className="jarvas-insight__acoes">
                      {i.acao?.label && (
                        <button
                          onClick={() => executarAcao(i)}
                          className="jarvas-insight__action-button"
                        >
                          {i.acao.label} <LuArrowRight size={13} />
                        </button>
                      )}
                      <span className="jarvas-espaco" />
                      {i.status === "novo" && (
                        <button aria-label="Marcar como lido"
                          onClick={() => mudarStatus(i.id, "lido")}
                          title="Marcar como lido"
                          className="jarvas-insight__icone-btn"
                        >
                          <LuCheck size={14} />
                        </button>
                      )}
                      <button aria-label="Descartar"
                        onClick={() => mudarStatus(i.id, "descartado")}
                        title="Descartar"
                        className="jarvas-insight__icone-btn"
                      >
                        <LuTrash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            )}
          </div>
        </>
      )}
    </>
  );
}
