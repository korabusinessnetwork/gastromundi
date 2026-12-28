import { useState, useEffect, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useSessao } from "@/context/AppContext";
import { listarLancamentos, baixarConta, processarVencidos, calcularFluxoCaixa } from "@/features/financeiro/dados/financeiro";
import { buscarFichasTecnicas, calcularCustoVendas } from "@/features/relatorios/dados/relatorios";
import { round2 } from "@/features/caixa/regras/vendas";
import { useTaxasNoPeriodo } from "@/features/financeiro/hooks/useTaxasNoPeriodo";
import TaxasNoFinanceiro from "@/features/financeiro/taxas/TaxasNoFinanceiro";
import { rotuloDiaBR } from "@/utils/datas";
import { useResponsive } from "@/utils/hooks";
import { getSizes } from "@/constants/sizes";
import { LuPlus } from "react-icons/lu";
import { intervaloDoMes } from "@/lib/periodos";
import ResumoCards from "./ResumoCards";
import LancamentosList from "./LancamentosList";
import PeriodoSelector from "./PeriodoSelector";
import NovoLancamentoModal from "./NovoLancamentoModal";
import "./FinanceiroView.css";

/**
 * Módulo Financeiro — fase 1 (docs/03_REGRAS_DE_NEGOCIO/FINANCEIRO.md).
 * Lançamentos, receita automática por venda, fiado como conta a
 * receber, baixa de contas e fluxo de caixa previsto vs realizado.
 */

export default function FinanceiroView() {
  const { currentUser } = useSessao();
  const navigate = useNavigate();
  const { width } = useResponsive();
  const sz = getSizes(width);

  const [periodo, setPeriodo]   = useState(() => intervaloDoMes(new Date()));
  // Rodada 250: as vendas do período e a taxa que as maquininhas descontam delas.
  const contas = useTaxasNoPeriodo(periodo);
  const [lancamentos, setLancamentos] = useState([]);
  const [loading, setLoading]   = useState(true);
  const [filtroTipo, setFiltroTipo]     = useState("todos");
  const [filtroStatus, setFiltroStatus] = useState("todos");
  const [showNovo, setShowNovo] = useState(false);
  const [fichas, setFichas] = useState([]);
  const [erroCarregar, setErroCarregar] = useState(false);
  const [aviso, setAviso] = useState("");

  // Leva 15.6 — fichas técnicas para o custo dos produtos vendidos (lucro).
  // Sem elas o custo vira zero e o lucro sai quase igual à receita: a tela
  // não pode mostrar esse número como se fosse real (varredura de 2026-12-16,
  // item 9). `tentativaFichas` refaz a carga.
  const [erroFichas, setErroFichas] = useState(false);
  const [tentativaFichas, setTentativaFichas] = useState(0);
  useEffect(() => {
    let ativo = true;
    buscarFichasTecnicas().then(({ data, error }) => {
      if (!ativo) return;
      if (error) { console.error("[financeiro] erro ao buscar fichas técnicas:", error); setErroFichas(true); return; }
      setErroFichas(false);
      setFichas(data ?? []);
    });
    return () => { ativo = false; };
  }, [tentativaFichas]);

  const carregar = useCallback(async () => {
    setLoading(true);
    setAviso("");
    const { data, error } = await listarLancamentos({});
    if (error) {
      // Falha de leitura NÃO é "não tem lançamento": antes a tela caía no
      // estado vazio e o dono lia "Nenhum lançamento no período" com R$ 0,00
      // em todos os cards, justamente quando o financeiro não foi lido.
      console.error("[financeiro] erro ao listar lançamentos:", error);
      setErroCarregar(true);
      setLoading(false);
      return;
    }
    setErroCarregar(false);
    const comVencidosProcessados = await processarVencidos(data ?? []);
    setLancamentos(comVencidosProcessados);
    setLoading(false);
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  const fluxo = useMemo(
    () => calcularFluxoCaixa(lancamentos, periodo.de, periodo.ate),
    [lancamentos, periodo],
  );

  // Leva 15.6 — lucro do período: vendas do período − custo dos produtos
  // vendidos (fichas técnicas) − taxas das maquininhas (estimativa, rodada 250)
  // − saídas realizadas (notas já pagas).
  // Vendas canceladas ficam fora; itens sem ficha entram como cobertura
  // parcial (o card avisa) em vez de custo inventado.
  //
  // Run 2 — dois acertos aqui:
  //   1. o dia da venda é o dia LOCAL do estabelecimento. Com `at.slice(0,10)`
  //      (dia UTC), a venda das 21h30 do dia 31 caía no mês seguinte: o custo
  //      dela ia para agosto e a receita ficava em julho;
  //   2. receita e custo vêm das MESMAS vendas. Antes o custo era de todas as
  //      vendas e a receita só a já recebida, então uma noite de fiado
  //      subtraía o custo sem somar a venda — e o card mostrava prejuízo.
  const { vendas, taxas, semLucro } = contas;
  const lucro = useMemo(() => {
    const custoVendas = calcularCustoVendas(vendas, fichas);
    const receitaVendas = vendas.reduce((s, v) => s + (Number(v.total) || 0), 0);
    return {
      valor: round2(receitaVendas - custoVendas.custo - taxas.desconto - fluxo.realizado.saidas),
      unidadesSemFicha: custoVendas.unidadesSemFicha,
      comTaxas: taxas.linhas.length > 0,
      semLucro: semLucro || (erroFichas ? "o custo dos produtos não carregou" : ""),
    };
  }, [vendas, fichas, taxas, fluxo, erroFichas, semLucro]);

  const lancamentosFiltrados = useMemo(() => {
    return lancamentos
      .filter((l) => l.competencia >= periodo.de && l.competencia <= periodo.ate)
      .filter((l) => filtroTipo === "todos" || l.tipo === filtroTipo)
      .filter((l) => filtroStatus === "todos" || l.status === filtroStatus)
      .sort((a, b) => (b.competencia ?? "").localeCompare(a.competencia ?? ""));
  }, [lancamentos, periodo, filtroTipo, filtroStatus]);

  const handleBaixar = async (id) => {
    setAviso("");
    const { data, error } = await baixarConta(id, currentUser?.username);
    // Duas coisas aqui: (1) a falha era só um console.error — o operador
    // clicava em "Baixar" e a tela não mudava nada, sem dizer por quê;
    // (2) sem o `!data`, um retorno vazio sem erro trocava a linha por `null`
    // e o próximo render da tabela quebrava ao ler `l.id` de nulo.
    if (error || !data) {
      console.error("[financeiro] erro ao baixar conta:", error);
      setAviso("Não foi possível baixar a conta. Tente de novo.");
      return;
    }
    setLancamentos((prev) => prev.map((l) => (l.id === id ? data : l)));
  };

  const handleCriado = (novoLancamento) => {
    setLancamentos((prev) => [novoLancamento, ...prev]);
    setShowNovo(false);
    // Salvou com competência fora do período que está na tela: a linha é
    // filtrada e o lançamento simplesmente não aparece. Sem este aviso o
    // dono acha que não salvou e lança de novo — dinheiro duplicado.
    const dia = novoLancamento?.competencia;
    if (dia && (dia < periodo.de || dia > periodo.ate)) {
      setAviso(`Lançamento salvo para ${rotuloDiaBR(dia)}, fora do período que está na tela.`);
    } else {
      setAviso("");
    }
  };

  const naoLido = erroCarregar && !loading;

  return (
    <div
      className="financeiro-view"
      style={{ "--fin-pad": `${sz.pad}px`, "--fin-pad-sm": `${sz.padSm}px`, "--fin-gap": `${sz.gap}px` }}
    >
      {/* Header */}
      <div className="financeiro-view__header">
        <div>
          <div className="financeiro-view__titulo">Financeiro</div>
          <div className="financeiro-view__subtitulo">Lançamentos, contas e fluxo de caixa</div>
        </div>
        <div className="financeiro-view__acoes">
          <button
            onClick={() => setShowNovo(true)}
            className="financeiro-view__btn-novo"
          >
            <LuPlus size={16} /> Novo lançamento
          </button>
        </div>
      </div>

      <div className="financeiro-view__toolbar">
        <PeriodoSelector periodo={periodo} onChange={setPeriodo} />
      </div>

      {aviso && (
        <div className="financeiro-view__aviso" role="status">
          {aviso}
        </div>
      )}

      {/* Leitura falhou: mostrar os cards zerados seria mentir sobre o
          caixa. No lugar deles, o motivo e o botão de tentar de novo. */}
      {naoLido ? (
        <div className="financeiro-view__erro" role="alert">
          <div className="financeiro-view__erro-texto">
            Não foi possível carregar o financeiro. Os valores desta tela não estão disponíveis agora.
          </div>
          <button onClick={carregar} className="financeiro-view__btn-tentar">Tentar de novo</button>
        </div>
      ) : (
        <>
          {erroFichas && (
            <div className="financeiro-view__erro" role="alert">
              <div className="financeiro-view__erro-texto">
                O custo dos produtos não carregou, então o lucro não pode ser calculado agora.
              </div>
              <button onClick={() => setTentativaFichas((t) => t + 1)} className="financeiro-view__btn-tentar">Tentar de novo</button>
            </div>
          )}
          <ResumoCards fluxo={fluxo} lucro={lucro} width={width} sz={sz} />
          <div className="financeiro-view__taxas">
            <TaxasNoFinanceiro
              contas={contas}
              mostraLucro
              onCadastrar={contas.podeCadastrar ? () => navigate("/app/configuracoes?aba=meios_pagamento&ir=taxas") : undefined}
              comoCadastrar="Peça a quem mexe nas Configurações para cadastrar em Meios de Pagamento."
            />
          </div>
        </>
      )}

      <LancamentosList
        lancamentos={lancamentosFiltrados}
        loading={loading}
        erro={naoLido}
        filtroTipo={filtroTipo} setFiltroTipo={setFiltroTipo}
        filtroStatus={filtroStatus} setFiltroStatus={setFiltroStatus}
        onBaixar={handleBaixar}
      />

      {showNovo && (
        <NovoLancamentoModal
          usuario={currentUser?.username}
          onCreated={handleCriado}
          onClose={() => setShowNovo(false)}
        />
      )}
    </div>
  );
}
