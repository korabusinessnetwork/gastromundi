import { supabase } from "@/lib/supabase";
import { recusaDaGerencia } from "@/features/admin/dados/configDaGerencia";
import { fusoDoEstabelecimento } from "@/utils/datas";
import { lerEmPaginas } from "@/lib/dados/paginacao";

/**
 * Relatórios — F011 (docs/03_REGRAS_DE_NEGOCIO/RELATORIOS.md).
 *
 * Somente leitura: agrega vendas/venda_itens/venda_pagamentos (TD009)
 * via RPC no Postgres (public.relatorio_vendas,
 * supabase/migrations/20260714_relatorio_vendas.sql) — nunca baixa o
 * blob `sales` nem agrega no cliente. Margem cruza o retorno da RPC
 * com a ficha técnica (public.config, key 'fichas_tecnicas'); onde não
 * há ficha cadastrada, sinaliza "sem custo" em vez de inventar número.
 */

const DIA_MS = 24 * 60 * 60 * 1000;

/**
 * Calcula o intervalo [inicio, fim) de um período nomeado, a partir de
 * uma data de referência (default: agora).
 *
 * @param {"dia"|"semana"|"mes"} tipo
 * @param {Date} [referencia]
 * @returns {{ inicio: Date, fim: Date }}
 */
export function calcularPeriodo(tipo, referencia = new Date()) {
  const fimDoDia = new Date(referencia);
  fimDoDia.setHours(23, 59, 59, 999);
  const fim = new Date(fimDoDia.getTime() + 1); // exclusivo

  const inicioDoDia = new Date(referencia);
  inicioDoDia.setHours(0, 0, 0, 0);

  if (tipo === "dia") return { inicio: inicioDoDia, fim };
  if (tipo === "semana") return { inicio: new Date(inicioDoDia.getTime() - 6 * DIA_MS), fim };
  if (tipo === "mes") return { inicio: new Date(inicioDoDia.getTime() - 29 * DIA_MS), fim };
  throw new Error(`Período desconhecido: ${tipo}`);
}

/**
 * Dado um intervalo [inicio, fim), retorna o intervalo imediatamente
 * anterior de mesma duração — usado para a visão comparativa simples
 * ("essa semana" vs "semana passada").
 *
 * @param {Date|string} inicio
 * @param {Date|string} fim
 * @returns {{ inicio: Date, fim: Date }}
 */
export function calcularPeriodoAnterior(inicio, fim) {
  const i = new Date(inicio).getTime();
  const f = new Date(fim).getTime();
  const duracao = f - i;
  return { inicio: new Date(i - duracao), fim: new Date(i) };
}

/**
 * Janela de comparação ESCOLHIDA pelo usuário (F011 — comparar com
 * período anterior). Diferente de calcularPeriodoAnterior (que sempre
 * assume mesma duração), aqui o dono decide contra o quê comparar:
 * "ontem", "7 dias" ou "30 dias" anteriores, ou um "período" custom no
 * calendário. As janelas nomeadas são ancoradas no INÍCIO do período
 * atual e vão para trás — nunca se sobrepõem ao período em análise
 * (ex.: período atual "7 dias" comparado com "7 dias" pega os 7 dias
 * ANTES, não os mesmos).
 *
 * @param {"ontem"|"7dias"|"30dias"|"intervalo"} tipo
 * @param {Date|string} inicioPeriodoAtual — âncora (início do período em análise)
 * @param {{inicio?: string, fim?: string}} [custom] — datas (YYYY-MM-DD) quando tipo="intervalo"
 * @returns {{inicio: Date, fim: Date}|null} null quando o intervalo custom está incompleto
 */
export function calcularPeriodoComparacao(tipo, inicioPeriodoAtual, custom = {}) {
  if (tipo === "intervalo") {
    if (!custom.inicio || !custom.fim) return null;
    const inicio = new Date(custom.inicio + "T00:00:00");
    // fim exclusivo: dia final inteiro (mesma convenção do período custom da tela)
    const fim = new Date(new Date(custom.fim + "T00:00:00").getTime() + DIA_MS);
    return { inicio, fim };
  }

  const ancora = new Date(inicioPeriodoAtual).getTime();
  const dias = tipo === "ontem" ? 1 : tipo === "7dias" ? 7 : tipo === "30dias" ? 30 : null;
  if (dias == null) throw new Error(`Comparação desconhecida: ${tipo}`);
  return { inicio: new Date(ancora - dias * DIA_MS), fim: new Date(ancora) };
}

/**
 * Rótulo humano da janela de comparação, exibido no selo do KPI
 * ("+12% vs. ontem") e no botão. Deixa sempre explícito CONTRA O QUÊ a
 * variação é medida — sem isso "período anterior" é ambíguo.
 *
 * @param {"ontem"|"7dias"|"30dias"|"intervalo"} tipo
 * @param {{inicio?: string, fim?: string}} [custom]
 * @returns {string}
 */
export function rotuloComparacao(tipo, custom = {}) {
  if (tipo === "ontem") return "ontem";
  if (tipo === "7dias") return "7 dias anteriores";
  if (tipo === "30dias") return "30 dias anteriores";
  if (tipo === "intervalo") {
    if (!custom.inicio || !custom.fim) return "período";
    const f = (s) => new Date(s + "T00:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
    return `${f(custom.inicio)}–${f(custom.fim)}`;
  }
  return "período anterior";
}

/**
 * Variação percentual entre dois valores, para a comparação de
 * período. Retorna null quando não há base de comparação (anterior
 * zerado) para o chamador exibir "—" em vez de um percentual
 * arbitrário — "+100%" quando o anterior é 0 seria um número
 * inventado, não uma variação real.
 *
 * @param {number} atual
 * @param {number} anterior
 * @returns {number|null}
 */
export function calcularVariacaoPercentual(atual, anterior) {
  const a = Number(atual) || 0;
  const b = Number(anterior) || 0;
  if (b === 0) return null;
  return ((a - b) / b) * 100;
}

/**
 * Cruza o top de produtos (retorno da RPC) com a ficha técnica
 * cadastrada (custo por porção). Produtos sem ficha vêm marcados com
 * `semCusto: true` em vez de um número inventado — regra do Jarvas
 * (nunca fabricar dado que não existe).
 *
 * @param {Array<{produto_id:number|null, nome:string, unidades:number, receita:number}>} topProdutos
 * @param {Array<{produtoId:number, rendimento:string|number, ingredientes:Array<{qtd:string|number, custoUnit:string|number}>}>} fichasTecnicas
 * @returns {Array<object>}
 */
export function calcularMargemProdutos(topProdutos, fichasTecnicas) {
  const fichasPorProduto = new Map((fichasTecnicas ?? []).map((f) => [f.produtoId, f]));

  return (topProdutos ?? []).map((p) => {
    const ficha = p.produto_id != null ? fichasPorProduto.get(p.produto_id) : null;
    if (!ficha) return { ...p, semCusto: true };

    const rendimento = parseFloat(ficha.rendimento) || 1;
    const custoTotalFicha = (ficha.ingredientes ?? []).reduce(
      (s, ing) => s + (parseFloat(ing.qtd) || 0) * (parseFloat(ing.custoUnit) || 0),
      0,
    );
    const custoUnitario = custoTotalFicha / rendimento;
    const custoTotal = custoUnitario * (Number(p.unidades) || 0);
    const margemValor = (Number(p.receita) || 0) - custoTotal;
    const margemPercentual = p.receita > 0 ? (margemValor / p.receita) * 100 : 0;

    return { ...p, semCusto: false, custoUnitario, custoTotal, margemValor, margemPercentual };
  });
}

/**
 * Leva 15.6 — custo dos produtos vendidos num conjunto de vendas,
 * calculado pelas fichas técnicas (mesma fórmula de custo por porção
 * de calcularMargemProdutos). Função pura — recebe as vendas no shape
 * legado de sales.data e a lista de fichas.
 *
 * Vendas canceladas e itens cancelados ficam de fora. Itens sem ficha
 * técnica NÃO entram no custo — em vez de inventar número (regra do
 * Jarvas), o retorno informa quantas unidades ficaram sem ficha para
 * o chamador exibir o dado como parcial.
 *
 * @param {Array<object>} vendas - shape de sales.data ({items:[{id,qty,cancelado}], cancelada})
 * @param {Array<{produtoId:number, rendimento:string|number, ingredientes:Array<{qtd:string|number, custoUnit:string|number}>}>} fichasTecnicas
 * @returns {{ custo: number, unidadesComFicha: number, unidadesSemFicha: number }}
 */
export function calcularCustoVendas(vendas, fichasTecnicas) {
  const fichasPorProduto = new Map((fichasTecnicas ?? []).map((f) => [f.produtoId, f]));

  let custo = 0;
  let unidadesComFicha = 0;
  let unidadesSemFicha = 0;

  for (const venda of vendas ?? []) {
    if (!venda || venda.cancelada) continue;
    const itens = Array.isArray(venda.items) ? venda.items : [];
    for (const item of itens) {
      if (!item || item.cancelado) continue;
      const qtd = Number(item.qty ?? 1) || 0;
      if (qtd <= 0) continue;

      const ficha = item.id != null ? fichasPorProduto.get(item.id) : null;
      if (!ficha) {
        unidadesSemFicha += qtd;
        continue;
      }

      const rendimento = parseFloat(ficha.rendimento) || 1;
      const custoTotalFicha = (ficha.ingredientes ?? []).reduce(
        (s, ing) => s + (parseFloat(ing.qtd) || 0) * (parseFloat(ing.custoUnit) || 0),
        0,
      );
      custo += (custoTotalFicha / rendimento) * qtd;
      unidadesComFicha += qtd;
    }
  }

  return { custo, unidadesComFicha, unidadesSemFicha };
}

/**
 * Busca o relatório de vendas de um período via RPC (agregação no
 * Postgres). Sempre valida o intervalo antes de chamar o Supabase.
 *
 * @param {{inicio: Date|string, fim: Date|string, limiteProdutos?: number, timezone?: string}} params
 * @returns {Promise<{data: object|null, error: object|null}>}
 */
export async function buscarRelatorioVendas({ inicio, fim, limiteProdutos = 20, timezone } = {}) {
  if (!inicio || !fim) return { data: null, error: { message: "Período inválido." } };
  const inicioISO = new Date(inicio).toISOString();
  const fimISO = new Date(fim).toISOString();
  if (new Date(inicioISO) >= new Date(fimISO)) {
    return { data: null, error: { message: "A data de início deve ser anterior à data de fim." } };
  }

  // Fuso do estabelecimento para a série diária: sem ele a RPC agrupa
  // em UTC e vendas da noite (após 21h no Brasil) caem no dia seguinte.
  // R-08: o fuso é o do estabelecimento, não o do aparelho.
  const tz = timezone || fusoDoEstabelecimento();

  try {
    const { data, error } = await supabase.rpc("relatorio_vendas", {
      p_inicio: inicioISO,
      p_fim: fimISO,
      p_limite_produtos: limiteProdutos,
      p_tz: tz,
    });
    if (error) return { data: null, error };
    return { data, error: null };
  } catch (err) {
    return { data: null, error: { message: err?.message ?? "Falha ao buscar o relatório de vendas." } };
  }
}

/**
 * Busca as fichas técnicas cadastradas (custo por porção), usadas para
 * a margem. Ficam em public.config (key 'fichas_tecnicas') — não é
 * uma tabela normalizada ainda, mas é um único registro pequeno, sem
 * relação com o volume de vendas. O banco só a mostra à gerência ativa: quem
 * não lê recebe erro, nunca "nenhuma ficha".
 *
 * @returns {Promise<{data: Array<object>, error: object|null}>}
 */
export async function buscarFichasTecnicas() {
  try {
    const { data, error } = await supabase
      .from("config")
      .select("key, value")
      .eq("key", "fichas_tecnicas")
      .single();
    if (error) {
      // Sem linha não é erro para a gerência: nenhuma ficha cadastrada ainda. Para
      // quem não é da gerência ativa, a chave existe e o banco a esconde (rodada 346).
      if (error.code === "PGRST116") return { data: [], error: await recusaDaGerencia() };
      return { data: [], error };
    }
    return { data: Array.isArray(data?.value) ? data.value : [], error: null };
  } catch (err) {
    return { data: [], error: { message: err?.message ?? "Falha ao buscar fichas técnicas." } };
  }
}

/**
 * Rodada 215 (TD042): as comandas canceladas inteiras de um período, para a aba
 * Cancelamentos. Vêm do arquivo das comandas (comandas_arquivadas), que todo
 * login do estabelecimento lê, só o do próprio (regra de leitura mais o
 * isolamento RESTRICTIVE). Só as canceladas: o arquivo também guarda as
 * comandas fechadas como venda, cujos itens cancelados a aba já lê pela venda.
 * Cada linha traz o motivo, quem cancelou e quem autorizou (20270209) e os
 * itens, que guardam os mesmos campos do cancelamento de cada um. Lida em
 * páginas, para o teto de linhas do banco não cortar a lista calado.
 *
 * @param {{ desdeIso: string, ateIso?: string|null }} janela
 * @returns {Promise<{data: object[]|null, error: any}>}
 */
export function listarComandasCanceladasNoPeriodo({ desdeIso, ateIso = null }) {
  return lerEmPaginas((de, ate) => {
    let consulta = supabase.from("comandas_arquivadas")
      .select("id,comanda,garcom,arquivada_em,cancelada_em,motivo_cancelamento,cancelada_por,autorizada_por,itens:dados->items")
      .eq("dados->>status", "cancelada")
      .gte("arquivada_em", desdeIso);
    if (ateIso) consulta = consulta.lte("arquivada_em", ateIso);
    return consulta.order("arquivada_em", { ascending: false }).order("id", { ascending: true }).range(de, ate);
  });
}
