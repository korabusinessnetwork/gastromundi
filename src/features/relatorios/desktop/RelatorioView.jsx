import DesempenhoReport from "./DesempenhoReport";
import {
  LuLock, LuX
} from "react-icons/lu";
import Empty from "./Empty";
import FechamentoDetalheModal from "./FechamentoDetalheModal";
import { PERIODOS } from "./apoio";

// T-10: o nome da aba na tela, em português do balcão. A chave interna fica.
const ROTULO_ABA = { Logs: "Histórico de ações", Credenciais: "Acessos", Admin: "Gestão" };
import { DIAS_HISTORICO_LOCAL } from "@/features/relatorios/regras/relatorio";
import { useRelatorios } from "@/features/relatorios/hooks/useRelatorios";
import AbaVendas from "./AbaVendas";
import AbaCancelamentos from "./AbaCancelamentos";
import AbaFechamentos from "./AbaFechamentos";
import AbaLogs from "./AbaLogs";
import AbaCredenciais from "./AbaCredenciais";
import AbaAdmin from "./AbaAdmin";
import DeliveryReport from "./DeliveryReport";
import ExportBar from "./ExportBar";
import "./RelatorioView.css";

export default function RelatorioView() {
  const tela = useRelatorios();
  const {
    aba, setAba, periodo, setPeriodo, customInicio, setCustomInicio, customFim, setCustomFim, fechDetalhe, setFechDetalhe, customLabels, sz, isAdmin, isSuperAdmin, ABAS, sales, guardarDadosDelivery, exportDelivery,
    podeExportarDelivery, dicaExportarDelivery,
  } = tela;

  return (
    <div className="relatorio-view" style={{ "--rel-pad": `${sz.pad}px`, "--rel-pad-sm": `${sz.padSm}px`, "--rel-gap": `${sz.gap}px` }}>

      {/* ── Header ── */}
      <div className="relatorio-view__topo">
        <div>
          <div className="relatorio-view__titulo">Relatórios</div>
          <div className="relatorio-view__subtitulo">
            Visão geral do movimento do estabelecimento
          </div>
        </div>

        <div className="relatorio-view__periodos-area">
          <div className="relatorio-view__periodos">
            {PERIODOS.map(p => (
              <button
                key={p.id}
                onClick={() => setPeriodo(p.id)}
                className={`relatorio-view__periodo-btn${periodo === p.id ? " relatorio-view__periodo-btn--ativo" : ""}`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {(periodo === "tudo" || periodo === "custom") && (
            <div className="relatorio-view__aviso-historico">
              Mostra as vendas dos últimos {DIAS_HISTORICO_LOCAL} dias.
            </div>
          )}

          {periodo === "custom" && (
            <div className="relatorio-view__datas">
              <input
                type="date"
                className={`relatorio-date-input${customInicio ? " relatorio-date-input--preenchida" : ""}`}
                value={customInicio}
                onChange={e => setCustomInicio(e.target.value)}
              />
              <span className="relatorio-view__date-sep">até</span>
              <input
                type="date"
                className={`relatorio-date-input${customFim ? " relatorio-date-input--preenchida" : ""}`}
                value={customFim}
                min={customInicio || undefined}
                onChange={e => setCustomFim(e.target.value)}
              />
              {(customInicio || customFim) && (
                <button aria-label="Limpar datas"
                  onClick={() => { setCustomInicio(""); setCustomFim(""); }}
                  className="relatorio-view__limpar-datas"
                  title="Limpar datas"
                >
                  <LuX size={14} />
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ── Abas ── */}
      <div className="relatorio-view__abas">
        {ABAS.map(a => (
          <button
            key={a}
            onClick={() => setAba(a)}
            className={`relatorio-view__aba${aba === a ? " relatorio-view__aba--ativa" : ""}`}
          >
            {ROTULO_ABA[a] ?? a}
          </button>
        ))}
      </div>

      {/* ── Conteúdo ── */}
      <div className="relatorio-view__conteudo">

        {/* ══ VENDAS ══ */}
        {aba === "Vendas" && <AbaVendas tela={tela} />}

        {/* ══ DELIVERY (comparação com a frente de caixa) ══ */}
        {aba === "Delivery" && (
          <div className="relatorio-view__delivery">
            {/* Sem os números do delivery (lendo, ou a leitura falhou), o
                arquivo não sai: os botões ficam desligados e a dica diz por quê
                (ajuste da integração da rodada 298). */}
            <div className="relatorio-view__delivery-barra">
              <ExportBar
                onPDF={() => exportDelivery("pdf")}
                onXLSX={() => exportDelivery("xlsx")}
                desabilitado={!podeExportarDelivery}
                dica={dicaExportarDelivery}
              />
            </div>
            <div className="relatorio-view__delivery-conteudo">
              <DeliveryReport
                vendas={sales}
                periodo={periodo}
                customInicio={customInicio}
                customFim={customFim}
                onExportar={guardarDadosDelivery}
              />
            </div>
          </div>
        )}

        {/* ══ DESEMPENHO (vendas, margem — F011) ══ */}
        {aba === "Desempenho" && !isAdmin && (
          <Empty icon={LuLock} msg="Acesso restrito a administradores e gerentes" sz={sz} />
        )}
        {aba === "Desempenho" && isAdmin && <DesempenhoReport />}

        {/* ══ CANCELAMENTOS ══ */}
        {aba === "Cancelamentos" && <AbaCancelamentos tela={tela} />}

        {/* ══ FECHAMENTOS ══ */}
        {aba === "Fechamentos" && <AbaFechamentos tela={tela} />}

        {/* ══ LOGS ══ */}
        {aba === "Logs" && !isAdmin && (
          <Empty icon={LuLock} msg="Acesso restrito a administradores e gerentes" sz={sz} />
        )}

        {aba === "Logs" && isAdmin && <AbaLogs tela={tela} />}

        {/* ══ CREDENCIAIS ══ */}
        {/* Rodada 280 (TD068): a lista vem de users, que o banco só entrega
            inteira ao administrador (users_select_admin); o gerente lê só a
            própria linha. A aba abria para ele com uma equipe de uma pessoa. */}
        {aba === "Credenciais" && !isSuperAdmin && (
          <Empty icon={LuLock} msg="Acesso restrito a administradores" sz={sz} />
        )}

        {aba === "Credenciais" && isSuperAdmin && <AbaCredenciais tela={tela} />}

        {/* ══ ADMIN (visão consolidada — só role admin) — B3 ══ */}
        {aba === "Admin" && !isSuperAdmin && (
          <Empty icon={LuLock} msg="Acesso restrito a administradores" sz={sz} />
        )}
        {aba === "Admin" && isSuperAdmin && <AbaAdmin tela={tela} />}
      </div>

      {fechDetalhe && (
        <FechamentoDetalheModal f={fechDetalhe} customLabels={customLabels} onClose={() => setFechDetalhe(null)} />
      )}
    </div>
  );
}
