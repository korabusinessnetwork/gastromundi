import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { formatarReais } from "@/lib/dinheiro";
import { origemDaVenda, ROTULO_ORIGEM } from "@/features/relatorios/regras/relatorioDelivery";
import { formatarFormaPagamento } from "@/features/delivery/dados/deliveryPedidos";
import { normalizarPagamentos, totalPorMetodo, somarPorMetodo, rotuloMetodo } from "@/utils/pagamentos";
import { agruparVendasPorDia, rotuloDiaBR, intervaloPeriodo, intervaloPeriodoAteAgora, agruparVendasPorOperador } from "@/utils/datas";
import {
  calcularVariacaoPercentual,
  listarComandasCanceladasNoPeriodo,
} from "@/features/relatorios/dados/relatorios";
import { linhasDeCancelamento, janelaDasComandasCanceladas } from "@/features/relatorios/regras/cancelamentos";
import { ticketMedio } from "@/features/caixa/regras/vendas";
import { esperadoEmCaixa, diferencaCaixa } from "@/features/caixa/regras/caixa";
import { useSessao, useConfig, useComandas, useCaixa } from "@/context/AppContext";
import { listarLogsOperador } from "@/features/auditoria/dados/logsOperador";
import { exportToPDF as exportToPDFBase, exportToXLSX as exportToXLSXBase } from "@/features/relatorios/regras/exportReport";
import { emReais, emPercentual } from "@/features/relatorios/regras/celulasExportadas";
import { COLUNAS_DO_DETALHADO, linhasDoDetalhado } from "@/features/relatorios/regras/vendasDetalhadas";
import { useResponsive } from "@/utils/hooks";
import { getSizes } from "@/constants/sizes";
import { nomeExibicaoTenant, marcaComAssinatura } from "@/lib/tema";
import { ABAS_BASE, SALE_PREFIXES, filtrarPorPeriodo, fmtData, totalOutrasFormas, quantidadeVendida } from "@/features/relatorios/regras/relatorio";
import { ehGerencia } from "@/constants/roles";
import { autorDoRegistro, autorParaExportar, cadastroPorLogin } from "@/features/relatorios/regras/autorDoRegistro";

// A aba Cancelamentos antes de ler o arquivo das comandas no período.
const SEM_LEITURA_DE_CANCELADAS = { feita: false, erro: false, lista: [] };

// Estado, filtros, números e exportações da tela de Relatórios. Cada aba lê daqui.
export function useRelatorios() {
  const { users, currentUser, tenant } = useSessao();
  const { metodosCustom } = useConfig();
  const { pending } = useComandas();
  const { sales: salesBrutas, fechamentos } = useCaixa();
  // Leva 15.3 — vendas canceladas ficam fora de todos os relatórios
  const sales = useMemo(() => (salesBrutas ?? []).filter(s => s && !s.cancelada), [salesBrutas]);
  // Rótulos de método configurados pelo tenant (white-label, decisão 017):
  // garante que o nome amigável ("Cielo") apareça em vez do id cru
  // (custom_cielo_1783…) em toda a tela de relatórios.
  const customLabels = useMemo(
    () => Object.fromEntries((metodosCustom ?? []).map(m => [m.id, m.label])),
    [metodosCustom]
  );
  const { width } = useResponsive();
  const sz = getSizes(width);

  // Cabeçalho dos exports com a identidade do tenant (white-label,
  // decisão 017); "by Kora" é a assinatura da plataforma. Sem tema custom
  // cai no nome CADASTRADO do estabelecimento — antes caía na marca de um
  // cliente específico, que ia impressa no PDF e na planilha de todo mundo.
  const empresaExport = marcaComAssinatura(nomeExibicaoTenant(tenant?.tema, tenant?.nome));
  const exportToPDF  = (titulo, headers, rows, periodo, opts = {}) =>
    exportToPDFBase(titulo, headers, rows, periodo, { empresa: empresaExport, ...opts });
  const exportToXLSX = (titulo, headers, rows, periodo, opts = {}) =>
    exportToXLSXBase(titulo, headers, rows, periodo, { empresa: empresaExport, ...opts });

  const [aba,           setAba]           = useState("Vendas");
  const [periodo,       setPeriodo]       = useState("hoje");
  const [customInicio,  setCustomInicio]  = useState("");
  const [customFim,     setCustomFim]     = useState("");
  const [fechDetalhe,   setFechDetalhe]   = useState(null);
  const [origemFilt,  setOrigemFilt]  = useState("todos");
  const [metodoFilt,  setMetodoFilt]  = useState("todos");
  const [buscaComanda, setBuscaComanda] = useState(""); // Leva 15.5
  const [logTipo,    setLogTipo]    = useState("todos");
  const [subVendas,  setSubVendas]  = useState("resumido");
  const [opLogs,     setOpLogs]     = useState([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  // Leitura que falha não é "nenhum evento" (varredura de 2026-12-16, item 10).
  const [erroLogs, setErroLogs] = useState(false);
  const recarregarLogs = async () => {
    setLoadingLogs(true);
    try {
      const { data, error } = await listarLogsOperador();
      setErroLogs(!!error);
      if (!error) setOpLogs(data ?? []);
    } catch {
      setErroLogs(true);
    } finally {
      setLoadingLogs(false);
    }
  };

  useEffect(() => {
    if (aba !== "Logs") return;
    recarregarLogs();
  }, [aba]);

  const isAdmin = ehGerencia(currentUser);
  // Visão administrativa consolidada (B3): só role admin — gerente/caixa não veem.
  const isSuperAdmin = currentUser?.role === "admin";
  const ABAS = isSuperAdmin ? [...ABAS_BASE, "Admin"] : ABAS_BASE;

  // ── Vendas ────────────────────────────────────────────────────
  const vendasFiltradas = useMemo(() => {
    let l = filtrarPorPeriodo(sales, "at", periodo, customInicio, customFim);
    if (origemFilt !== "todos") l = l.filter(s => origemDaVenda(s) === origemFilt);
    if (metodoFilt !== "todos") l = l.filter(s => Object.keys(totalPorMetodo(s)).includes(metodoFilt));
    // Leva 15.5 — busca por número/nome da comanda
    const busca = buscaComanda.trim().toLowerCase();
    if (busca) l = l.filter(s => String(s.comanda ?? "").toLowerCase().includes(busca));
    return l;
  }, [sales, periodo, origemFilt, metodoFilt, buscaComanda, customInicio, customFim]);

  const kpis = useMemo(() => {
    const total  = vendasFiltradas.reduce((s, v) => s + (v.total ?? 0), 0);
    const count  = vendasFiltradas.length;
    const ticket = ticketMedio(total, count);
    const top = Object.entries(somarPorMetodo(vendasFiltradas)).sort((a, b) => b[1] - a[1])[0];
    return { total, count, ticket, top };
  }, [vendasFiltradas]);

  // ── Vendas por dia (B2) — agrupadas pelo dia LOCAL (America/Sao_Paulo)
  //    para não jogar vendas após ~21h no dia seguinte. Método via
  //    totalPorMetodo (nunca .metodo direto), por compatibilidade com split.
  const vendasPorDia = useMemo(
    () => agruparVendasPorDia(vendasFiltradas, { totalPorMetodo }).map((d) => ({ ...d, outras: totalOutrasFormas(d.metodos) })),
    [vendasFiltradas],
  );
  // A coluna Outras formas só aparece quando algum dia tem valor nela.
  const temOutrasFormas = vendasPorDia.some((d) => d.outras > 0);

  // ── Consolidado administrativo (B3) — independente do filtro de método,
  //    é uma visão gerencial: faturamento do período vs período anterior de
  //    mesma duração, ticket médio e faturamento por operador. Calculado a
  //    partir de `sales` (janela de bootstrap) pelos limites do período.
  const adminConsolidado = useMemo(() => {
    const { ini, fim } = intervaloPeriodo(periodo, customInicio, customFim);
    const atMs = (v) => (v.at ? new Date(v.at).getTime() : 0);
    const atuais = (ini == null && fim == null)
      ? sales
      : sales.filter((v) => { const t = atMs(v); return (ini == null || t >= ini) && (fim == null || t <= fim); });

    const totalAtual = atuais.reduce((s, v) => s + (v.total ?? 0), 0);
    const ticket = ticketMedio(totalAtual, atuais.length);

    let totalAnterior = null, variacao = null;
    // A duração da comparação é o trecho já decorrido ("até agora"); o recorte
    // das vendas atuais vai até o fim do período (TD025).
    const decorrido = intervaloPeriodoAteAgora(periodo, customInicio, customFim);
    if (decorrido.ini != null && decorrido.fim != null) {
      const dur = decorrido.fim - decorrido.ini;
      const prevIni = ini - dur, prevFim = ini;
      const anteriores = sales.filter((v) => { const t = atMs(v); return t >= prevIni && t < prevFim; });
      totalAnterior = anteriores.reduce((s, v) => s + (v.total ?? 0), 0);
      variacao = calcularVariacaoPercentual(totalAtual, totalAnterior);
    }

    return {
      totalAtual, totalAnterior, variacao, ticket, count: atuais.length,
      porOperador: agruparVendasPorOperador(atuais),
      porMetodo: somarPorMetodo(atuais),
    };
  }, [sales, periodo, customInicio, customFim]);

  // ── Fechamentos ───────────────────────────────────────────────
  const fechsFiltrados = useMemo(() =>
    filtrarPorPeriodo(fechamentos, "at", periodo, customInicio, customFim),
  [fechamentos, periodo, customInicio, customFim]);

  // ── Cancelamentos ─────────────────────────────────────────────
  // Rodada 215 (TD042): além das vendas fechadas e das comandas abertas, as
  // comandas canceladas inteiras, que saem das abertas e ficam no arquivo das
  // comandas. Leitura que falha não vira "nenhum cancelamento": a aba avisa e
  // oferece tentar de novo.
  //
  // Ajuste da revisão da rodada 215:
  //   - abrir a aba ou trocar o período lê do zero ("Carregando"); sair de uma
  //     comanda das abertas (fechada ou cancelada, talvez em outro aparelho)
  //     relê por trás, mantendo a lista que já está na tela; abrir uma comanda
  //     nova não relê (antes relia até 90 dias a cada comanda aberta);
  //   - enquanto lê ou depois de falhar, a aba não exporta, e os números do
  //     topo não afirmam um total sem as comandas canceladas.
  const [leituraCanceladas, setLeituraCanceladas] = useState(SEM_LEITURA_DE_CANCELADAS);
  const [lendoCanceladas, setLendoCanceladas] = useState(false);
  const leituraDasCanceladas = useRef(0);

  const recarregarCanceladas = useCallback(async () => {
    // Só a leitura mais recente vale: trocar de período no meio de uma leitura
    // não deixa a resposta antiga por cima da nova.
    const vez = ++leituraDasCanceladas.current;
    setLendoCanceladas(true);
    let resposta;
    try {
      resposta = await listarComandasCanceladasNoPeriodo(
        janelaDasComandasCanceladas(periodo, customInicio, customFim),
      );
    } catch {
      resposta = { data: null, error: true };
    }
    if (vez !== leituraDasCanceladas.current) return;
    const { data, error } = resposta ?? {};
    setLeituraCanceladas({ feita: true, erro: !!error, lista: error ? [] : (data ?? []) });
    setLendoCanceladas(false);
  }, [periodo, customInicio, customFim]);

  // Ao sair da aba ou do período, a leitura em curso deixa de valer e o que
  // foi lido é esquecido, para a próxima não mostrar como completo um arquivo
  // velho.
  const esquecerCanceladas = useCallback(() => {
    leituraDasCanceladas.current++;
    setLeituraCanceladas(SEM_LEITURA_DE_CANCELADAS);
    setLendoCanceladas(false);
  }, []);

  // Abrir a aba ou trocar o período: leitura do zero.
  useEffect(() => {
    if (aba !== "Cancelamentos") return undefined;
    recarregarCanceladas();
    return esquecerCanceladas;
  }, [aba, recarregarCanceladas, esquecerCanceladas]);

  // Uma comanda saiu das abertas: pode ter sido cancelada agora. Relê por trás.
  const idsAbertosAntes = useRef(null);
  useEffect(() => {
    const agora = new Set((pending ?? []).map(p => p?.id).filter(id => id != null));
    const antes = idsAbertosAntes.current;
    idsAbertosAntes.current = agora;
    if (aba !== "Cancelamentos" || !antes) return;
    for (const id of antes) {
      if (!agora.has(id)) { recarregarCanceladas(); return; }
    }
  }, [pending, aba, recarregarCanceladas]);

  const canceladasProntas = leituraCanceladas.feita && !leituraCanceladas.erro;
  const erroCanceladas = leituraCanceladas.feita && leituraCanceladas.erro;
  // A espera que aparece na tela: a primeira leitura do período ou a nova
  // tentativa depois de falhar. A releitura por trás não aparece.
  const carregandoCanceladas = lendoCanceladas && !canceladasProntas;
  // Exportar só com o arquivo lido e nenhuma leitura em curso.
  const podeExportarCancelamentos = canceladasProntas && !lendoCanceladas;

  const cancelamentos = useMemo(() => linhasDeCancelamento({
    vendas: filtrarPorPeriodo(sales, "at", periodo, customInicio, customFim),
    comandasAbertas: filtrarPorPeriodo(pending ?? [], "created_at", periodo, customInicio, customFim),
    comandasCanceladas: filtrarPorPeriodo(leituraCanceladas.lista, "arquivada_em", periodo, customInicio, customFim),
  }), [sales, pending, leituraCanceladas, periodo, customInicio, customFim]);

  const kpisCancelamentos = useMemo(() => {
    const total    = cancelamentos.length;
    const qtd      = cancelamentos.reduce((s, c) => s + c.qty, 0);
    const valor    = cancelamentos.reduce((s, c) => s + c.price * c.qty, 0);
    const motivos  = {};
    cancelamentos.forEach(c => { motivos[c.motivo] = (motivos[c.motivo] ?? 0) + 1; });
    const topMotivo = Object.entries(motivos).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "—";
    return { total, qtd, valor, topMotivo };
  }, [cancelamentos]);

  // ── Logs ──────────────────────────────────────────────────────
  // Rodada 332 (TD095): quem fez vem do que o banco anotou na hora, ou do
  // cadastro pelo login, e não do nome e do cargo que o aparelho mandou. Só a
  // linha que o banco conferiu sai confirmada (regras/autorDoRegistro).
  const cadastro = useMemo(() => cadastroPorLogin(users), [users]);
  const logsFiltrados = useMemo(() => {
    let l = filtrarPorPeriodo(opLogs, "created_at", periodo, customInicio, customFim);
    if (logTipo === "venda")       l = l.filter(x => SALE_PREFIXES.has((x.action_type ?? "").split(":")[0]));
    else if (logTipo !== "todos")  l = l.filter(x => (x.action_type ?? "").startsWith(logTipo + ":"));
    return l.map(x => ({ ...x, autor: autorDoRegistro(x, cadastro) }));
  }, [opLogs, periodo, logTipo, customInicio, customFim, cadastro]);

  // ── Handlers de exportação ────────────────────────────────────
  const totalItens = quantidadeVendida;

  // Rodada 294 (QA de 24/12/2026, g12, g13 e g20): os valores em R$ vão como
  // número (emReais), e a planilha termina com a linha de total que o PDF
  // escreve no rodapé. O Resumido e o Detalhado têm o mesmo total, o Total
  // Arrecadado da tela.
  const exportVendas = (fmt) => {
    if (subVendas === "por-dia") {
      const headers = ["Dia", "Comandas", "Dinheiro (R$)", "Crédito (R$)", "Débito (R$)", "Pix (R$)", ...(temOutrasFormas ? ["Outras formas (R$)"] : []), "Total (R$)", "Ticket Médio (R$)"];
      const METODOS_DO_DIA = ["dinheiro", "credito", "debito", "pix"];
      const rows = vendasPorDia.map(d => [
        rotuloDiaBR(d.dia), d.comandas,
        ...METODOS_DO_DIA.map(m => emReais(d.metodos[m])),
        ...(temOutrasFormas ? [emReais(d.outras)] : []),
        emReais(d.total),
        emReais(d.ticket),
      ]);
      const totalGeral = vendasPorDia.reduce((s, d) => s + d.total, 0);
      const comandasGeral = vendasPorDia.reduce((s, d) => s + d.comandas, 0);
      const totais = `Total: ${formatarReais(totalGeral)} · ${comandasGeral} venda(s) · ${vendasPorDia.length} dia(s)`;
      const linhaDeTotal = [
        `Total de ${vendasPorDia.length} dia(s)`, comandasGeral,
        ...METODOS_DO_DIA.map(m => emReais(vendasPorDia.reduce((s, d) => s + (Number(d.metodos[m]) || 0), 0))),
        ...(temOutrasFormas ? [emReais(vendasPorDia.reduce((s, d) => s + (Number(d.outras) || 0), 0))] : []),
        emReais(totalGeral),
        emReais(ticketMedio(totalGeral, comandasGeral)),
      ];
      if (fmt === "pdf") exportToPDF("Vendas por Dia", headers, rows, periodo, { totais });
      else               exportToXLSX("Vendas por Dia", headers, rows, periodo, { linhaDeTotal });
      return;
    }
    const totais = `Total: ${formatarReais(kpis.total)} · ${kpis.count} venda(s)`;
    const rotuloDoTotal = `Total de ${kpis.count} venda(s)`;
    if (subVendas === "resumido") {
      const headers = ["Comanda", "Origem", "Caixa", "Itens", "Método", "Total (R$)", "Data/Hora"];
      const rows = vendasFiltradas.map(v => [
        v.comanda ?? "—", ROTULO_ORIGEM[origemDaVenda(v)], v.cashier ?? "—", totalItens(v),
        normalizarPagamentos(v).map(p => rotuloMetodo(p.metodo, customLabels)).join(" + "),
        emReais(v.total), fmtData(v.at),
      ]);
      const linhaDeTotal = [rotuloDoTotal, "", "", "", "", emReais(kpis.total), ""];
      if (fmt === "pdf") exportToPDF("Vendas Resumido", headers, rows, periodo, { totais });
      else               exportToXLSX("Vendas Resumido", headers, rows, periodo, { linhaDeTotal });
    } else {
      const headers = COLUNAS_DO_DETALHADO;
      const rows = linhasDoDetalhado(vendasFiltradas, customLabels);
      // O mesmo total nas duas colunas que somam: a do Subtotal de cada linha e
      // a do total de cada venda.
      const linhaDeTotal = headers.map((h, i) =>
        i === 0 ? rotuloDoTotal : (h === "Subtotal (R$)" || h === "Total da venda (R$)") ? emReais(kpis.total) : "");
      if (fmt === "pdf") exportToPDF("Vendas Detalhado", headers, rows, periodo, { totais });
      else               exportToXLSX("Vendas Detalhado", headers, rows, periodo, { linhaDeTotal });
    }
  };

  // A aba Delivery calcula os próprios números (pedidos lidos do banco) e
  // entrega aqui o que a planilha precisa. Fica num estado, e não num useRef,
  // para a barra da aba redesenhar: enquanto os números não chegam, ou com a
  // leitura falhando (`null`), o PDF e o Excel ficam desligados e a dica diz
  // por quê (ajuste da integração da rodada 298). Só o DeliveryReport chama
  // `guardarDadosDelivery`, e ele só existe com a aba Delivery aberta: as
  // outras abas não redesenham por causa deste estado nem o leem.
  const [exportacaoDelivery, setExportacaoDelivery] = useState({ dados: null, falhou: false });
  const guardarDadosDelivery = useCallback((dados, { falhou = false } = {}) => {
    setExportacaoDelivery((antes) => (
      antes.dados === dados && antes.falhou === falhou ? antes : { dados, falhou }
    ));
  }, []);
  const podeExportarDelivery = exportacaoDelivery.dados != null;
  const dicaExportarDelivery = podeExportarDelivery
    ? ""
    : exportacaoDelivery.falhou
      ? "Os números do delivery não carregaram. Use o Tentar de novo antes de exportar."
      : "Os números do delivery ainda não chegaram.";

  const exportDelivery = (fmt) => {
    const d = exportacaoDelivery.dados;
    if (!d) return;
    const headers = ["Recorte", "Faturamento (R$)", "Pedidos/Vendas", "Ticket Médio (R$)", "Participação (%)"];
    const rows = [
      ["Frente de caixa", emReais(d.comparacao.pdv.total), d.comparacao.pdv.vendas, emReais(d.comparacao.pdv.ticket), emPercentual(d.comparacao.pdv.participacao)],
      ["Delivery",        emReais(d.comparacao.delivery.total), d.comparacao.delivery.vendas, emReais(d.comparacao.delivery.ticket), emPercentual(d.comparacao.delivery.participacao)],
      ...d.bairros.map(l => [`Bairro: ${l.nome}`, emReais(l.total), l.pedidos, "", ""]),
      ...d.pagamentos.map(l => [`Pagamento: ${formatarFormaPagamento(l.nome)}`, emReais(l.total), l.pedidos, "", ""]),
    ];
    const totais = `Total: ${formatarReais(d.comparacao.total)} · Delivery: ${d.resumo.pedidos} pedido(s)`
      + `, ${d.resumo.cancelados} cancelado(s) · Taxas: ${formatarReais(d.resumo.taxaEntrega)}`
      + (d.tempoMedio == null ? "" : ` · Tempo médio até entregar: ${Math.round(d.tempoMedio)} min`);
    if (fmt === "pdf") exportToPDF("Delivery x Frente de Caixa", headers, rows, periodo, { totais });
    else               exportToXLSX("Delivery x Frente de Caixa", headers, rows, periodo);
  };

  const exportFechamentos = (fmt) => {
    const headers = ["Data/Hora", "Usuário", "Fundo (R$)", "Total Vendas (R$)", "Esperado em Caixa (R$)", "Conferido (R$)", "Diferença (R$)"];
    const rows = fechsFiltrados.map(f => {
      const dif = diferencaCaixa(f);
      return [
        fmtData(f.at), f.user ?? "—",
        emReais(f.fundo),
        emReais(f.totalVendas),
        emReais(esperadoEmCaixa(f)),
        emReais(f.totalConferido),
        emReais(dif, { comSinal: true }),
      ];
    });
    if (fmt === "pdf") exportToPDF("Fechamentos de Caixa", headers, rows, periodo);
    else               exportToXLSX("Fechamentos de Caixa", headers, rows, periodo);
  };

  const exportCredenciais = () => {
    const headers = ["Usuário", "Login", "Cargo"];
    const rows = users.map(u => [
      u.name ?? "—",
      `@${u.username}`,
      u.role ?? "—",
    ]);
    exportToPDF("Credenciais de Acesso", headers, rows, "");
  };

  const exportCancelamentos = (fmt) => {
    // Sem as comandas canceladas, o arquivo sairia com o total menor e sem
    // aviso (ajuste da revisão da rodada 215, A-1). A aba desliga os botões.
    if (!podeExportarCancelamentos) return;
    const headers = ["Comanda", "Produto", "Qtd", "Unit. (R$)", "Valor (R$)", "Motivo", "Cancelado por", "Autorizado por", "Finalizado por", "Origem", "Data/Hora"];
    const rows = cancelamentos.map(c => [
      c.comanda,
      c.nome,
      c.qty,
      emReais(c.price),
      emReais(c.price * c.qty),
      c.motivo,
      c.canceladoPor || "—",
      c.autorizadoPor || "—",
      c.cashier || "—",
      c.origem,
      fmtData(c.at),
    ]);
    const totais = `Total: ${kpisCancelamentos.qtd} item(ns) cancelado(s) · Valor: ${formatarReais(kpisCancelamentos.valor)}`;
    if (fmt === "pdf") exportToPDF("Relatório de Cancelamentos", headers, rows, periodo, { totais });
    else               exportToXLSX("Cancelamentos", headers, rows, periodo);
  };

  const exportLogs = (fmt) => {
    const headers = ["Data/Hora", "Ação", "Operador", "Cargo", "Descrição"];
    const rows = logsFiltrados.map(l => [
      fmtData(l.created_at), l.action_type ?? "—",
      ...autorParaExportar(l.autor),
      l.payload?.msg ?? "—",
    ]);
    if (fmt === "pdf") exportToPDF("Logs de Operadores", headers, rows, periodo);
    else               exportToXLSX("Logs de Operadores", headers, rows, periodo);
  };

  const exportAdmin = (fmt) => {
    const headers = ["Operador", "Vendas", "Total (R$)", "Ticket Médio (R$)", "Participação (%)"];
    const rows = adminConsolidado.porOperador.map(o => [
      o.operador, o.vendas,
      emReais(o.total),
      emReais(o.ticket),
      emPercentual(o.participacao),
    ]);
    const totais = `Faturamento: ${formatarReais(adminConsolidado.totalAtual)} · ${adminConsolidado.count} venda(s)`
      + (adminConsolidado.variacao != null ? ` · ${adminConsolidado.variacao >= 0 ? "+" : ""}${adminConsolidado.variacao.toFixed(1)}% vs período anterior` : "");
    if (fmt === "pdf") exportToPDF("Relatório Admin, Faturamento por Operador", headers, rows, periodo, { totais });
    else               exportToXLSX("Relatorio Admin", headers, rows, periodo);
  };

  return {
    aba,
    setAba,
    periodo,
    setPeriodo,
    customInicio,
    setCustomInicio,
    customFim,
    setCustomFim,
    fechDetalhe,
    setFechDetalhe,
    metodoFilt,
    setMetodoFilt,
    origemFilt,
    setOrigemFilt,
    guardarDadosDelivery,
    exportDelivery,
    podeExportarDelivery,
    dicaExportarDelivery,
    buscaComanda,
    setBuscaComanda,
    logTipo,
    setLogTipo,
    subVendas,
    setSubVendas,
    opLogs,
    setOpLogs,
    loadingLogs,
    setLoadingLogs,
    erroLogs,
    recarregarLogs,
    users,
    currentUser,
    tenant,
    metodosCustom,
    pending,
    salesBrutas,
    fechamentos,
    width,
    sales,
    customLabels,
    sz,
    empresaExport,
    exportToPDF,
    exportToXLSX,
    isAdmin,
    isSuperAdmin,
    ABAS,
    vendasFiltradas,
    kpis,
    vendasPorDia,
    temOutrasFormas,
    adminConsolidado,
    fechsFiltrados,
    cancelamentos,
    kpisCancelamentos,
    carregandoCanceladas,
    lendoCanceladas,
    erroCanceladas,
    podeExportarCancelamentos,
    recarregarCanceladas,
    logsFiltrados,
    totalItens,
    exportVendas,
    exportFechamentos,
    exportCredenciais,
    exportCancelamentos,
    exportLogs,
    exportAdmin,
  };
}
