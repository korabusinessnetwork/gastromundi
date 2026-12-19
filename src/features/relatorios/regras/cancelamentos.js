// Linhas da aba Cancelamentos do Relatório (rodada 215, TD041 e TD042).
//
// Três origens, cada item cancelado uma vez só:
//   - a venda fechada, com os itens cancelados antes de fechar a conta;
//   - a comanda aberta, com os itens já cancelados;
//   - a comanda cancelada inteira, que sai das abertas e fica no arquivo das
//     comandas (comandas_arquivadas). Antes da rodada 215 ela não aparecia aqui,
//     embora a janela de cancelar comanda dissesse que os itens iam para o
//     relatório.
// Funções puras: quem lê o banco é src/features/relatorios/dados/relatorios.js.

import { intervaloPeriodo } from "@/utils/datas";
import { DIAS_HISTORICO_LOCAL } from "./relatorio";

export const ORIGEM_CANCELAMENTO = {
  finalizada: "Finalizada",
  aberta: "Em aberto",
  comandaCancelada: "Comanda cancelada",
};

const DIA_MS = 24 * 60 * 60 * 1000;
const VAZIO = "—";

const itensDe = (lista) => (Array.isArray(lista) ? lista : []);

/**
 * Os itens cancelados das vendas fechadas, das comandas abertas e das comandas
 * canceladas inteiras, da mais recente para a mais antiga.
 *
 * Quando o id de uma comanda cancelada do arquivo também está entre as
 * abertas, vale o arquivo, e as linhas daquela comanda nas abertas ficam de
 * fora: é a cópia velha que o tempo real de outro aparelho ainda não tirou, ou
 * uma linha posta pela API com o id da cancelada. Só a cancelar_comanda, com a
 * senha conferida no banco, grava o arquivo como cancelada; as abertas qualquer
 * login escreve (ajuste da revisão da rodada 215, B-01: com a regra ao
 * contrário, o garçom escondia para sempre uma comanda cancelada inserindo nas
 * abertas uma linha vazia com o id dela).
 * A comanda fechada como venda não está no arquivo como cancelada: os itens
 * cancelados dela aparecem pela venda.
 *
 * @param {{ vendas?: object[], comandasAbertas?: object[], comandasCanceladas?: object[] }} fontes
 *   `comandasCanceladas` no formato da leitura do arquivo: `{ id, comanda,
 *   garcom, arquivada_em, cancelada_em, motivo_cancelamento, cancelada_por,
 *   autorizada_por, itens }`.
 * @returns {object[]} uma linha por item cancelado
 */
export function linhasDeCancelamento({ vendas = [], comandasAbertas = [], comandasCanceladas = [] } = {}) {
  const linhas = [];
  const linha = (chave, it, resto) => ({
    chave,
    uid: it.uid,
    nome: it.name ?? VAZIO,
    qty: it.qty ?? 1,
    price: it.price ?? 0,
    ...resto,
  });

  for (const v of vendas ?? []) {
    itensDe(v?.items).forEach((it, i) => {
      if (!it?.cancelado) return;
      linhas.push(linha(`venda:${v.id}:${it.uid ?? i}`, it, {
        comanda: v.comanda ?? VAZIO,
        cashier: v.cashier ?? VAZIO,
        canceladoPor: it.canceladoPor || VAZIO,
        // TD041: a venda guarda quem autorizou desde a 20270217.
        autorizadoPor: it.autorizadoPor || null,
        at: v.at,
        motivo: it.motivoCancelamento || VAZIO,
        origem: ORIGEM_CANCELAMENTO.finalizada,
      }));
    });
  }

  const canceladas = new Set((comandasCanceladas ?? []).map((c) => c?.id).filter((id) => id != null));
  for (const p of comandasAbertas ?? []) {
    if (!p || canceladas.has(p.id)) continue;
    itensDe(p.items).forEach((it, i) => {
      if (!it?.cancelado) return;
      linhas.push(linha(`aberta:${p.id}:${it.uid ?? i}`, it, {
        comanda: p.comanda ?? VAZIO,
        cashier: p.garcom ?? VAZIO,
        canceladoPor: it.canceladoPor || VAZIO,
        // TD036: o gerente ou admin dono da senha que autorizou.
        autorizadoPor: it.autorizadoPor || null,
        at: p.updated_at ?? p.created_at,
        motivo: it.motivoCancelamento || VAZIO,
        origem: ORIGEM_CANCELAMENTO.aberta,
      }));
    });
  }

  // TD042: a comanda cancelada inteira perde todos os itens. O item que já
  // tinha sido cancelado sozinho mantém o motivo e quem autorizou dele; o resto
  // usa os da comanda.
  for (const c of comandasCanceladas ?? []) {
    if (!c) continue;
    itensDe(c.itens).forEach((it, i) => {
      if (!it) return;
      const proprio = !!it.cancelado;
      linhas.push(linha(`cancelada:${c.id}:${it.uid ?? i}`, it, {
        comanda: c.comanda ?? VAZIO,
        cashier: c.garcom ?? VAZIO,
        canceladoPor: (proprio && it.canceladoPor) || c.cancelada_por || VAZIO,
        autorizadoPor: (proprio && it.autorizadoPor) || c.autorizada_por || null,
        at: c.cancelada_em ?? c.arquivada_em,
        motivo: (proprio && it.motivoCancelamento) || c.motivo_cancelamento || VAZIO,
        origem: ORIGEM_CANCELAMENTO.comandaCancelada,
      }));
    });
  }

  return linhas.sort((a, b) => new Date(b.at) - new Date(a.at));
}

/**
 * O trecho do arquivo de comandas que a aba lê para o período escolhido. É o
 * recorte das vendas (intervaloPeriodo, no fuso do estabelecimento), começando
 * no máximo nos últimos DIAS_HISTORICO_LOCAL dias, que é o que o aparelho guarda
 * de vendas: "Tudo" e o período escolhido à mão mostram a mesma janela nas três
 * origens. Sem data final, sem teto (`ateIso` nulo).
 *
 * @returns {{ desdeIso: string, ateIso: string|null }}
 */
export function janelaDasComandasCanceladas(periodo, customInicio, customFim, agora = Date.now()) {
  const { ini, fim } = intervaloPeriodo(periodo, customInicio, customFim, agora);
  const limite = agora - DIAS_HISTORICO_LOCAL * DIA_MS;
  return {
    desdeIso: new Date(Math.max(ini ?? limite, limite)).toISOString(),
    ateIso: fim == null ? null : new Date(fim).toISOString(),
  };
}
