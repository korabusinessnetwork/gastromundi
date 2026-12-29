import { normalizarPagamentos } from "@/utils/pagamentos";

import { formatarReais } from "@/lib/dinheiro";
import { composicaoDoItem, comboDaComposicao } from "./composicaoDoItem";
/**
 * Ticket médio: quanto entra, em média, por venda. Sem venda no período, zero
 * (e não "NaN" na tela). Refatoração 4.7: a conta estava escrita seis vezes, nos
 * relatórios do computador, no resumo do celular, na tela do garçom e nos
 * agrupamentos por dia e por operador.
 */
export function ticketMedio(total, quantidade) {
  const n = Number(quantidade) || 0;
  return n > 0 ? (Number(total) || 0) / n : 0;
}

/**
 * P7 — arredonda um valor monetário para 2 casas sem viés de ponto
 * flutuante (0.1 + 0.2 !== 0.3). Sem isso, subtotal/total acumulam
 * erro de centavo ao longo de várias vendas — pouco por venda, mas
 * some do caixa no fechamento do dia. Função pura, local a este
 * módulo (mesma técnica usada em outras camadas de dinheiro do app).
 *
 * @param {any} v
 * @returns {number}
 */
export function round2(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * A quantidade do item como o banco aceita: um número. O item vem da comanda, que
 * aceita qualquer texto pela API, e a quantidade "NaN" ou infinita seria recusada
 * pelo banco (20270411) com a venda já paga. Vale 1, como a quantidade ausente.
 */
function quantidadeGravada(qty) {
  const n = Number(qty ?? 1);
  return Number.isFinite(n) ? n : 1;
}

/** Teto do ajuste percentual — o mesmo `max` que o input do checkout declara. */
export const AJUSTE_PERCENTUAL_MAX = 100;

/**
 * Casas do ajuste percentual: as que a autorização do desconto guarda
 * (`autorizacoes_desconto.valor numeric(14,4)`, migration 20270213, desenhada
 * para "33,333%"). O campo do checkout e o rótulo do resumo usam as mesmas
 * (ajuste 3 da revisão da rodada 330).
 */
export const CASAS_DO_PERCENTUAL = 4;

/**
 * Valida o desconto/acréscimo do checkout ANTES de aplicar.
 *
 * O popup declarava o limite só no HTML (`<input type="number" max="100">`),
 * que não impede digitar: `max` apenas trava as setinhas e marca o campo como
 * inválido para um `checkValidity()` que ninguém chamava. Digitar 150 no modo
 * Percentual — que é o modo PADRÃO, e 150 é um valor de "R$ 150" perfeitamente
 * plausível de quem esqueceu de trocar para Valor Fixo — passava direto: o
 * cálculo dava -150% da conta e o `Math.max(0, ...)` do total transformava
 * isso em R$ 0,00. Venda de graça, sem aviso nenhum. Mesma coisa no modo fixo
 * com desconto maior que a conta.
 *
 * Por que barrar o acréscimo acima de 100% também: cobrar 6× a conta por um
 * dígito a mais é o mesmo erro de digitação, com o prejuízo do outro lado do
 * balcão. O limite já era o anunciado pela tela.
 *
 * Função pura — o checkout usa para desabilitar o botão e dizer o motivo
 * (prevenção antes da mensagem de erro), sem round-trip.
 *
 * @param {{ tipo?: 'desconto'|'acrescimo', mode?: 'percentual'|'fixo', valor?: any }} ajuste
 * @param {number} base - valor da conta já com a taxa de serviço
 * @returns {{ valido: boolean, erro: string|null }}
 */
export function validarAjuste(ajuste, base) {
  const v = Number.parseFloat(ajuste?.valor);
  if (!Number.isFinite(v) || v <= 0) {
    return { valido: false, erro: "Informe um valor maior que zero." };
  }

  if (ajuste?.mode === "percentual") {
    if (v > AJUSTE_PERCENTUAL_MAX) {
      return {
        valido: false,
        erro: `O ${ajuste?.tipo === "desconto" ? "desconto" : "acréscimo"} não pode passar de ${AJUSTE_PERCENTUAL_MAX}%. Para um valor em reais, troque para "Valor Fixo (R$)".`,
      };
    }
    return { valido: true, erro: null };
  }

  const conta = round2(base);
  if (ajuste?.tipo === "desconto" && round2(v) > conta) {
    return {
      valido: false,
      erro: `O desconto não pode ser maior que a conta (${formatarReais(conta)}).`,
    };
  }

  return { valido: true, erro: null };
}

/**
 * Desconto exige senha de gerente/admin — SEMPRE, sem faixa de tolerância.
 *
 * No mesmo checkout, remover UM item da conta já pedia senha de gerente e um
 * motivo; zerar a conta inteira com 100% de desconto não pedia nada. Desconto
 * é a rota clássica de vazamento de caixa no PDV (o valor sai da conta e o
 * dinheiro pode não entrar na gaveta), e a trava não pode ser mais fraca do
 * que a de cancelar um refrigerante.
 *
 * Acréscimo não passa pela senha: ele AUMENTA o total (taxa de entrega,
 * embalagem, adicional combinado com o cliente). Não tira dinheiro do caixa,
 * e o cliente confere o valor no ato do pagamento.
 *
 * Função pura — a tela usa para decidir se mostra o campo de senha e se
 * libera o botão Aplicar.
 *
 * @param {{ tipo?: 'desconto'|'acrescimo' }} ajuste
 * @returns {boolean}
 */
export function ajusteExigeSenha(ajuste) {
  return ajuste?.tipo === "desconto";
}

/**
 * TD009 (etapa 1) — mapeia uma venda no formato antigo (blob de
 * sales.data) para as linhas das tabelas relacionais novas
 * (vendas, venda_itens, venda_pagamentos). Função pura — não faz
 * I/O; quem chama decide como/quando persistir.
 *
 * Não ignora nenhum item: itens cancelados também viram linha em
 * venda_itens (com cancelado=true), para manter o histórico completo.
 *
 * @param {object} sale - mesmo shape gravado em sales.data (ver PDVView.handleConfirmPayment)
 * @returns {{ venda: object, itens: object[], pagamentos: object[] }}
 */
export function mapearVendaParaLinhas(sale) {
  const venda = {
    id: sale.id,
    comanda: sale.comanda ?? null,
    mesa: sale.mesa ?? null,
    // P7: arredonda pra 2 casas antes de persistir — evita erro de
    // centavo acumulado (ponto flutuante) no subtotal/total gravado.
    subtotal: sale.subtotal != null ? round2(sale.subtotal) : null,
    taxa_servico: !!sale.taxaServico,
    valor_taxa: round2(sale.valorTaxa ?? 0),
    valor_ajuste: round2(sale.valorAjuste ?? 0),
    total: round2(sale.total ?? 0),
    cashier: sale.cashier ?? null,
    cliente_id: sale.clienteId ?? null, // F010 — vínculo opcional ao cliente
    ...(sale.at ? { at: sale.at } : {}),
  };

  const itens = (Array.isArray(sale.items) ? sale.items : []).map((item) => ({
    venda_id: sale.id,
    product_id: item.id ?? null,
    nome: item.name ?? "",
    preco: round2(item.price),
    qtd: quantidadeGravada(item.qty),
    cancelado: !!item.cancelado,
    motivo_cancelamento: item.motivoCancelamento ?? null,
    cancelado_por: item.canceladoPor ?? null,
    // TD038 (rodada 206): a parte do combo que a conta do estoque usa, para a
    // venda relida do banco devolver no cancelamento o mesmo que tirou. Banco
    // antes da 20270206 ignora a chave: a função lê só as colunas declaradas.
    composicao: composicaoDoItem(item),
    // TD041 (rodada 215): o gerente ou admin dono da senha que autorizou o
    // cancelamento, como a cancelar_itens_comanda gravou no item. Só o item
    // cancelado leva a chave (o banco também grava nulo no item ativo); banco
    // antes da 20270217 ignora a chave, como a composição acima.
    ...(item.cancelado ? { cancelamento_autorizado_por: item.autorizadoPor ?? null } : {}),
  }));

  const pagamentos = normalizarPagamentos(sale)
    .filter((p) => p?.metodo != null)
    .map((p) => ({
      venda_id: sale.id,
      metodo: p.metodo,
      valor: round2(p.valor),
    }));

  return { venda, itens, pagamentos };
}

/**
 * TD009 (etapa 2) — inversa de mapearVendaParaLinhas: remonta o shape
 * legado (camelCase, mesmo formato de sales.data) a partir das linhas
 * das tabelas relacionais. Função pura — não faz I/O.
 *
 * Só reconstrói os campos que sobrevivem no schema novo: `ajuste`
 * (o descritor bruto de desconto/acréscimo usado só durante o
 * checkout) e `recebido`/`troco` por pagamento não são persistidos
 * nas tabelas novas — nenhum consumidor de `sales` os lê depois de
 * finalizada a venda (confirmado por grep antes de escrever isto).
 *
 * @param {{ venda: object, itens: object[], pagamentos: object[] }} linhas
 * @returns {object} venda no shape legado de sales.data
 */
export function montarVendaLegada({ venda, itens, pagamentos }) {
  return {
    id: venda.id,
    comanda: venda.comanda ?? null,
    mesa: venda.mesa ?? null,
    subtotal: venda.subtotal ?? null,
    taxaServico: !!venda.taxa_servico,
    valorTaxa: venda.valor_taxa ?? 0,
    valorAjuste: venda.valor_ajuste ?? 0,
    total: venda.total ?? 0,
    cashier: venda.cashier ?? null,
    // 20261210 — 'pdv' | 'delivery'. Venda gravada antes da coluna existir
    // é de balcão: era o único jeito de vender.
    origem: venda.origem === "delivery" ? "delivery" : "pdv",
    clienteId: venda.cliente_id ?? null,
    at: venda.at,
    // TD009 (etapa 3): o cancelamento virou coluna em `vendas` — antes ele
    // só existia dentro do blob de sales.data, e a venda cancelada sumia da
    // leitura relacional junto com as linhas apagadas. As telas (Sidebar,
    // Financeiro, PDV, Relatório) já filtram `cancelada`; agora o filtro
    // recebe o dado de volta depois de um F5, e não só na mesma sessão.
    //
    // Só a venda cancelada carrega os campos: a venda normal nunca teve
    // `cancelada` no blob, e enfiar quatro campos nulos em toda venda
    // mudaria o shape legado sem necessidade.
    //
    // Ler a marca aqui é o que impede a venda cancelada de voltar a contar
    // no faturamento depois da 20261217: ela deixou de ser apagada, então a
    // linha existe de novo, e sem isto nada diria que foi desfeita.
    ...(venda.cancelada
      ? {
          cancelada: true,
          motivoCancelamento: venda.motivo_cancelamento ?? null,
          canceladaPor: venda.cancelada_por ?? null,
          canceladaEm: venda.cancelada_em ?? null,
        }
      : {}),
    items: (itens ?? []).map((item) => {
      // TD038 (rodada 206): o combo volta da composição gravada no item. Sem
      // ela (venda antiga, item sem combo, banco antes da 20270206) o item
      // fica sem combo, como sempre foi, e no cancelamento volta só o principal.
      const combo = comboDaComposicao(item.composicao);
      return {
        id: item.product_id ?? null,
        name: item.nome,
        price: item.preco,
        qty: item.qtd,
        cancelado: !!item.cancelado,
        motivoCancelamento: item.motivo_cancelamento ?? null,
        canceladoPor: item.cancelado_por ?? null,
        // TD041 (rodada 215): quem autorizou, no item cancelado que tem o nome.
        // Venda antiga e item ativo ficam sem a chave, como o item da comanda.
        ...(item.cancelado && item.cancelamento_autorizado_por ? { autorizadoPor: item.cancelamento_autorizado_por } : {}),
        ...(combo ? { combo } : {}),
      };
    }),
    pagamentos: (pagamentos ?? []).map((p) => ({
      metodo: p.metodo,
      valor: p.valor,
    })),
  };
}

/**
 * TD009 (etapa 1) — persiste uma venda nas tabelas relacionais
 * (dual-write). Extraído de AppContext.addSale para ser testável sem
 * montar a árvore React, e para corrigir o furo silencioso: o
 * supabase-js NÃO lança em erro de RLS/constraint (resolve com
 * `{ error }`), então o try/catch antigo nunca capturava a falha e as
 * linhas normalizadas ganhavam buracos sem nenhum log — foi o que
 * aconteceu na janela do bug de claim do 20260722.
 *
 * Contrato (TD009 etapa 3 — mudou): continua NUNCA lançando, mas deixou
 * de ser fire-and-forget. `sales` não recebe mais a venda, então estas
 * tabelas são a fonte de verdade da escrita e quem chama precisa esperar
 * o resultado e decidir a partir dele. O retorno passa a distinguir três
 * desfechos, porque `addSale` trata cada um de um jeito:
 *
 *   - `ok: true, jaExistia: false` — gravou agora.
 *   - `ok: true, jaExistia: true`  — já estava gravada (idempotente).
 *   - `ok: false` + `falhas` — nada foi gravado (`cabecalhoGravado` false):
 *     desfazer o otimista ou enfileirar.
 *
 * Rodada 0.3 da revisão de 2026-12: a gravação é uma transação só no banco
 * (`registrar_venda_completa`, migration 20270107). Antes eram três inserts
 * soltos, e a rede caindo no meio deixava venda sem itens ou sem pagamento.
 * Venda que já existe (replay da fila offline, StrictMode, clique duplo)
 * volta `ja_existia` sem tocar em nada; `jaExistia` expõe esse caso para
 * quem chama não reemitir o evento da venda (pendência 6 do ADR-013).
 *
 * @param {object} client - client supabase (injetado p/ testabilidade)
 * @param {object} sale   - venda no shape de sales.data
 * @param {{ onFalha?: (info: {etapa: string, error: any, venda_id: string|null}) => void }} [opts]
 * @returns {Promise<{ ok: boolean, jaExistia: boolean, cabecalhoGravado: boolean, falhas: {etapa: string, error: any}[] }>}
 */
export async function persistirVendaNormalizada(client, sale, { onFalha } = {}) {
  const falhas = [];
  let jaExistia = false;
  let cabecalhoGravado = false;
  const registrar = (etapa, error) => {
    falhas.push({ etapa, error });
    // A trilha nunca pode quebrar a venda — isola qualquer erro do callback.
    try { onFalha?.({ etapa, error, venda_id: sale?.id ?? null }); } catch { /* silencioso */ }
  };

  try {
    const { venda, itens, pagamentos } = mapearVendaParaLinhas(sale);

    // Rodada 0.3 da revisão: as três tabelas numa transação só, no banco
    // (registrar_venda_completa). Ou entra tudo, ou nada: não existe mais
    // venda com cabeçalho e sem itens ou pagamento. Venda que já existe volta
    // "ja_existia" sem tocar em nada, o que torna o reenvio seguro.
    const { data, error } = await client.rpc("registrar_venda_completa", {
      p_venda: venda,
      p_itens: itens,
      p_pagamentos: pagamentos,
    });
    if (error) {
      registrar("vendas", error);
    } else {
      cabecalhoGravado = true;
      jaExistia = data === "ja_existia";
    }
  } catch (err) {
    // client lançou de fato (rede, etc.) — nunca propaga: registra e segue.
    registrar("excecao", err);
  }

  return { ok: falhas.length === 0, jaExistia, cabecalhoGravado, falhas };
}
