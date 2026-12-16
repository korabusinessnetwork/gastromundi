import { useState, useEffect, useMemo, useCallback } from "react";
import {
  LuTriangleAlert, LuLoaderCircle, LuBanknote, LuChartColumn, LuWallet, LuBuilding2,
  LuCircleCheck, LuChevronRight, LuCalendarCheck, LuClock, LuBan, LuReceipt,
} from "react-icons/lu";
import {
  resumirPlataforma, listarAnalitico, resumirUso, listarSaude, resumirSaude,
  listarRecebimentos, resumirRecebimentos, montarPendencias, PERIODOS_ANALYTICS,
} from "@/features/console/console";
import { listarRelatosBug } from "@/features/console/dados/relatosBug";
import { contarEsperandoDono } from "@/features/console/regras/relatosBug";
import { formatarReais } from "@/features/delivery/dados/deliveryPedidos";
import InfraestruturaConsole from "./InfraestruturaConsole";
import VigiaDoBanco from "./VigiaDoBanco";
import "./DashboardConsole.css";

/**
 * Aba Dashboard do Console (pedido do dono, 2026-12-05): o faturamento e o
 * estado da base numa tela só.
 *
 * Por que é intuitivo (Princípio nº 1): de cima para baixo, a tela responde
 * "o que precisa de mim?", "quanto a Kora recebe?", "como estão os clientes?"
 * e "quanto os clientes vendem?". Cada pendência é um botão que leva à aba
 * que resolve. Cada bloco carrega sozinho: se uma leitura falha, só aquele
 * bloco diz que não sabe, e o resto continua de pé.
 *
 * Nada de dado de venda bruto: o faturamento dos clientes vem agregado da
 * RPC `analytics_plataforma`, igual à aba Uso e faturamento.
 */
export default function DashboardConsole({ tenants, planos, assinaturas, pendentesDeConta, dias, aoTrocarPeriodo, aoIrPara }) {
  const [uso, setUso] = useState({ carregando: true, erro: false, dados: [] });
  const [saude, setSaude] = useState({ carregando: true, erro: false, dados: [] });
  const [recebido, setRecebido] = useState({ carregando: true, erro: false, dados: [] });
  const [relatos, setRelatos] = useState({ carregando: true, erro: false, dados: [] });

  const ler = useCallback((leitura, guardar, valendo) => {
    guardar({ carregando: true, erro: false, dados: [] });
    leitura().then(({ data, error }) => {
      if (!valendo()) return;
      guardar({ carregando: false, erro: !!error, dados: error ? [] : data });
    });
  }, []);

  useEffect(() => {
    let atual = true;
    const valendo = () => atual;
    ler(() => listarAnalitico(dias), setUso, valendo);
    ler(() => listarSaude(dias), setSaude, valendo);
    return () => { atual = false; };
  }, [dias, ler]);

  useEffect(() => {
    let atual = true;
    const valendo = () => atual;
    ler(() => listarRecebimentos(), setRecebido, valendo);
    ler(() => listarRelatosBug(), setRelatos, valendo);
    return () => { atual = false; };
  }, [ler]);

  const plataforma = useMemo(
    () => resumirPlataforma(tenants ?? [], planos ?? [], assinaturas ?? []),
    [tenants, planos, assinaturas]
  );
  const resumoUso = useMemo(() => resumirUso(tenants ?? [], assinaturas ?? [], uso.dados), [tenants, assinaturas, uso.dados]);
  const resumoSaude = useMemo(() => resumirSaude(tenants ?? [], saude.dados), [tenants, saude.dados]);
  const resumoRecebido = useMemo(() => resumirRecebimentos(recebido.dados), [recebido.dados]);

  const pendencias = montarPendencias({
    cobranca: plataforma.precisamAtencao.length,
    parados: saude.erro ? 0 : resumoSaude.quebrados.length,
    semVender: uso.erro ? 0 : resumoUso.pagandoSemUso.length,
    pedidosDeConta: pendentesDeConta,
    feedbacks: relatos.erro ? 0 : contarEsperandoDono(relatos.dados),
  });
  const aindaLendo = uso.carregando || saude.carregando || relatos.carregando;
  const leituraFalhou = uso.erro || saude.erro || relatos.erro;
  const { kpis } = plataforma;
  const maiorMes = Math.max(1, ...resumoRecebido.porMes.map((m) => m.centavos));
  const ano = new Date().getFullYear();

  return (
    <div className="cdash">
      {/* ── O que precisa de você ─────────────────────────────────────── */}
      <section className="cdash__bloco" aria-labelledby="cdash-pendencias">
        <h2 id="cdash-pendencias" className="cdash__titulo">O que precisa de você</h2>
        {pendencias.length > 0 ? (
          <ul className="cdash__pendencias">
            {pendencias.map((p) => (
              <li key={p.chave}>
                <button type="button" className="cdash__pendencia" onClick={() => aoIrPara(p.aba)}>
                  <LuTriangleAlert size={18} aria-hidden />
                  <span>{p.texto}</span>
                  <LuChevronRight size={18} aria-hidden className="cdash__seta" />
                </button>
              </li>
            ))}
          </ul>
        ) : aindaLendo ? (
          <p className="cdash__estado" role="status">
            <LuLoaderCircle size={18} className="cdash__spin" aria-hidden /> Conferindo a base…
          </p>
        ) : (
          <p className="cdash__tudo-certo" role="status">
            <LuCircleCheck size={18} aria-hidden />
            {leituraFalhou
              ? "Nada pendente no que deu para conferir. Alguma leitura falhou, veja as outras abas."
              : "Tudo em dia. Nenhum cliente precisa de você agora."}
          </p>
        )}
      </section>

      {/* ── Receita da Kora ───────────────────────────────────────────── */}
      <section className="cdash__bloco" aria-labelledby="cdash-receita">
        <h2 id="cdash-receita" className="cdash__titulo">Receita da Kora</h2>
        <div className="cdash__kpis">
          <Kpi destaque icone={<LuWallet size={18} />} rotulo="Receita mensal" valor={formatarReais(kpis.mrr)}
               ajuda="Soma das mensalidades de quem está em dia ou no prazo de carência." />
          <Kpi icone={<LuCalendarCheck size={18} />} rotulo="Previsão no ano" valor={formatarReais(kpis.mrr * 12)}
               ajuda="Receita mensal de hoje vezes 12." />
          <Kpi icone={<LuBanknote size={18} />} rotulo="Recebido este mês"
               valor={recebido.carregando ? "…" : recebido.erro ? "Não carregou" : emReais(resumoRecebido.mesAtualCentavos)} />
          <Kpi icone={<LuReceipt size={18} />} rotulo="Recebido no mês passado"
               valor={recebido.carregando ? "…" : recebido.erro ? "Não carregou" : emReais(resumoRecebido.mesPassadoCentavos)} />
        </div>
        {!recebido.carregando && !recebido.erro && (
          <div className="cdash__grafico" role="img"
               aria-label={`Recebido por mês: ${resumoRecebido.porMes.map((m) => `${m.rotulo} ${emReais(m.centavos)}`).join(", ")}`}>
            <p className="cdash__grafico-titulo">
              Recebido por mês, {emReais(resumoRecebido.anoCentavos)} em {ano}
            </p>
            <div className="cdash__barras">
              {resumoRecebido.porMes.map((m) => (
                <div key={m.mes} className="cdash__barra-coluna">
                  <span className="cdash__barra-valor">{m.centavos > 0 ? emReaisCurto(m.centavos) : ""}</span>
                  <div className="cdash__barra-trilho">
                    <div className="cdash__barra" style={{ "--altura": `${Math.round((m.centavos / maiorMes) * 100)}%` }} />
                  </div>
                  <span className="cdash__barra-mes">{m.rotulo}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* ── Clientes ──────────────────────────────────────────────────── */}
      <section className="cdash__bloco" aria-labelledby="cdash-clientes">
        <h2 id="cdash-clientes" className="cdash__titulo">Clientes</h2>
        <div className="cdash__kpis">
          <Kpi icone={<LuBuilding2 size={18} />} rotulo="Estabelecimentos" valor={String(kpis.totalTenants)} />
          <Kpi icone={<LuCircleCheck size={18} />} rotulo="Em dia" valor={String(kpis.ativos)} />
          <Kpi icone={<LuClock size={18} />} rotulo="Em atraso" valor={String(kpis.emCarencia)} />
          <Kpi icone={<LuBan size={18} />} rotulo="Bloqueados" valor={String(kpis.bloqueados)} />
        </div>
      </section>

      {/* ── Vendas dos clientes ───────────────────────────────────────── */}
      <section className="cdash__bloco" aria-labelledby="cdash-vendas">
        <h2 id="cdash-vendas" className="cdash__titulo">Vendas dos clientes</h2>
        <div className="cdash__periodo" role="group" aria-label="Período das vendas">
          <span className="cdash__periodo-rotulo">Últimos</span>
          {PERIODOS_ANALYTICS.map((d) => (
            <button key={d} type="button"
                    className={`cdash__periodo-btn${d === dias ? " cdash__periodo-btn--ativo" : ""}`}
                    aria-pressed={d === dias} onClick={() => aoTrocarPeriodo(d)}>
              {d} dias
            </button>
          ))}
        </div>
        {uso.carregando ? (
          <p className="cdash__estado" role="status">
            <LuLoaderCircle size={18} className="cdash__spin" aria-hidden /> Carregando as vendas…
          </p>
        ) : uso.erro ? (
          <p className="cdash__estado cdash__estado--erro" role="status">
            <LuTriangleAlert size={18} aria-hidden /> Não foi possível carregar as vendas dos clientes agora.
          </p>
        ) : (
          <div className="cdash__kpis">
            <Kpi icone={<LuBanknote size={18} />} rotulo="Faturamento dos clientes" valor={emReais(resumoUso.kpis.faturamentoCentavos)} />
            <Kpi icone={<LuChartColumn size={18} />} rotulo="Pedidos" valor={String(resumoUso.kpis.pedidos)} />
            <Kpi icone={<LuWallet size={18} />} rotulo="Ticket médio"
                 valor={resumoUso.kpis.ticketMedioCentavos == null ? "—" : emReais(resumoUso.kpis.ticketMedioCentavos)} />
            <Kpi icone={<LuBuilding2 size={18} />} rotulo="Vendendo no período"
                 valor={`${resumoUso.kpis.operando} de ${resumoUso.linhas.length}`} />
          </div>
        )}
        <button type="button" className="cdash__ver-mais" onClick={() => aoIrPara("uso")}>
          Ver por estabelecimento <LuChevronRight size={16} aria-hidden />
        </button>
      </section>

      {/* ── Vigia do banco: mudança feita por fora das atualizações ────── */}
      <VigiaDoBanco />

      {/* ── Infraestrutura: fase do plano de capacidade e sinais ───────── */}
      <InfraestruturaConsole kpis={kpis} urlSupabase={import.meta.env.VITE_SUPABASE_URL} />
    </div>
  );
}

function Kpi({ icone, rotulo, valor, ajuda, destaque = false }) {
  return (
    <div className={`cdash__kpi${destaque ? " cdash__kpi--destaque" : ""}`}>
      <span className="cdash__kpi-icone" aria-hidden>{icone}</span>
      <span className="cdash__kpi-rotulo">{rotulo}</span>
      <strong className="cdash__kpi-valor">{valor}</strong>
      {ajuda && <span className="cdash__kpi-ajuda">{ajuda}</span>}
    </div>
  );
}

function emReais(centavos) {
  return formatarReais((Number(centavos) || 0) / 100);
}

/** Valor curto em cima da barra: "R$ 180" em vez de "R$ 179,80". */
function emReaisCurto(centavos) {
  const reais = Math.round((Number(centavos) || 0) / 100);
  return reais >= 1000 ? `R$ ${(reais / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : `R$ ${reais}`;
}
