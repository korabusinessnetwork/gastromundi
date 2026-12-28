// Motor de documentos de impressão, puro (sem rede, sem Supabase).
//
// O sistema usa estas funções no navegador e o Kora Printer usa as MESMAS,
// empacotadas pelo esbuild dentro da Ponte (scripts/gerar-motor-impressao.mjs):
// a comanda sai igual, com os mesmos ids, pelos dois caminhos. Desde
// 2026-11-30 a configuração de impressão (impressoras, pontos, o que vai para
// cada ponto, largura) mora no Kora Printer, no MESMO formato do
// config_impressao do banco, por isso as funções recebem esse objeto.

import { montarViaProducao } from "./viaProducao";
import { normalizarPontos, agruparItensPorPonto, pontoDoItem } from "./pontos";
import { formatarViaProducaoEscpos, formatarComprovanteCaixaEscpos, montarPapelEscpos } from "./escposFormatador";
import { layoutComandaDeConfig, normalizarLayoutComanda, LAYOUT_COMANDA_PADRAO, TIPOS_BLOCO } from "./layoutComanda";

// O Kora Printer usa estes para a tela de layout.
export { normalizarLayoutComanda, LAYOUT_COMANDA_PADRAO, TIPOS_BLOCO };
import { colunasEscpos } from "./largura";

// Id de cada impressão: a ação (o lançamento) somada ao ponto de destino.
// O mesmo id duas vezes a Ponte reconhece como repetido e não gasta papel.
function resumirChave(chave) {
  let fnv = 0x811c9dc5;
  let djb = 5381;
  for (let i = 0; i < chave.length; i += 1) {
    const c = chave.charCodeAt(i);
    fnv = Math.imul(fnv ^ c, 0x01000193) >>> 0;
    djb = (Math.imul(djb, 33) + c) >>> 0;
  }
  return fnv.toString(36).padStart(7, "0") + djb.toString(36).padStart(7, "0");
}

// "imp-" + 14 caracteres = 18: acima do mínimo que a Ponte honra
// (ID_MINIMO_CARACTERES = 8, em src/features/ponte/dados/ponte.js) e longe do corte de 64.
export function idDaImpressao(chaveDaAcao, pontoId) {
  return `imp-${resumirChave(`${chaveDaAcao}|${pontoId}`)}`;
}

/**
 * Os papéis de produção de uma comanda, um por ponto de impressão.
 *
 * @param {object} pedido - o pedido como o sistema monta hoje (items, comanda, mesa...)
 * @param {object} config - config de impressão (perfilImpressora, pontosImpressao, roteamento)
 * @param {string} [chaveDaAcao] - identifica o lançamento; sem ela, os papéis vêm sem id
 * @returns {Array<{pontoId: string, pontoNome: string, impressora: object|null, linhas: string[], cortaPapel: boolean, copias: number, id: string|null}>}
 */
export function papeisDaComanda(pedido, config, chaveDaAcao) {
  const documento = montarViaProducao({ pedido });
  const pontos = normalizarPontos(config?.pontosImpressao, config?.perfilImpressora);
  const contexto = { pontos, roteamento: config?.roteamento };
  let grupos = agruparItensPorPonto(documento.itens, contexto);
  if (grupos.length === 0) grupos = [{ ponto: pontoDoItem({}, contexto), itens: documento.itens }];
  const varios = pontos.length > 1;
  const perfil = config?.perfilImpressora ?? {};
  const colunas = colunasEscpos(perfil.larguraMm);
  return grupos.map(({ ponto, itens }) => {
    const doc = { ...documento, itens };
    if (varios) doc.pontoNome = ponto.nome;
    return {
      pontoId: ponto.id,
      pontoNome: ponto.nome,
      impressora: ponto.impressora ?? null,
      linhas: formatarViaProducaoEscpos(doc, colunas),
      cortaPapel: perfil.cortaPapel !== false,
      copias: Number(perfil.copias) > 0 ? Number(perfil.copias) : 1,
      id: chaveDaAcao ? idDaImpressao(chaveDaAcao, ponto.id) : null,
    };
  });
}

/**
 * A impressora de uma área do Kora Printer, pelo id ou pelo nome do ponto
 * (sem diferença de maiúscula). "padrao" é o ponto padrão.
 */
export function impressoraDaArea(config, area) {
  const pontos = normalizarPontos(config?.pontosImpressao, config?.perfilImpressora);
  const alvo = String(area ?? "").trim().toLowerCase();
  const ponto = alvo === "padrao" || !alvo
    ? pontos.find((p) => p.padrao) ?? pontos[0]
    : pontos.find((p) => p.id.toLowerCase() === alvo || String(p.nome ?? "").trim().toLowerCase() === alvo);
  return ponto?.impressora ?? null;
}

/**
 * A configuração do banco no formato que o Kora Printer aceita (a mesma, só
 * com o que ele usa e a largura em 58 ou 80 mm). Sem impressora nenhuma, null:
 * não há o que entregar.
 */
export function configParaKoraPrinter(config) {
  if (!config) return null;
  const perfil = config.perfilImpressora ?? {};
  const pontos = Array.isArray(config.pontosImpressao) ? config.pontosImpressao : [];
  const temImpressora = pontos.some((p) => p?.impressora) || Boolean(perfil.impressora);
  if (!temImpressora) return null;
  const largura = Number(perfil.larguraMm) >= 80 ? 80 : 58;
  const copias = Math.min(5, Math.max(1, Number(perfil.copias) || 1));
  return {
    perfilImpressora: { larguraMm: largura, copias, cortaPapel: perfil.cortaPapel !== false, impressora: perfil.impressora ?? null },
    pontosImpressao: normalizarPontos(pontos, perfil).map(({ id, nome, impressora, padrao }) => ({ id, nome, impressora: impressora ?? null, padrao: Boolean(padrao) })),
    roteamento: config.roteamento ?? {},
    layoutComanda: layoutComandaDeConfig(config),
  };
}

/**
 * Um papel que não é de produção (cupom, pré-nota, comprovante de pagamento,
 * comprovante de caixa), com o layout da configuração do Kora Printer. O
 * `documento` é o que o sistema já monta (montarComprovantePagamento,
 * montarCupomPreNota...); o layout que vier nele é trocado pelo do Kora Printer.
 *
 * @returns {{linhas: string[], qrCode: object|null}} `qrCode` só na conta com
 *   Pix (ver montarPapelEscpos)
 */
export function papelDoDocumento(documento, config) {
  const colunas = colunasEscpos(config?.perfilImpressora?.larguraMm);
  if (documento?.tipo === "via_producao") return { linhas: formatarViaProducaoEscpos(documento, colunas), qrCode: null };
  if (documento?.tipo === "comprovante_caixa") return { linhas: formatarComprovanteCaixaEscpos(documento, colunas), qrCode: null };
  return montarPapelEscpos({ ...documento, layout: layoutComandaDeConfig(config) }, colunas);
}

/** Só as linhas do papel (ver papelDoDocumento). */
export const linhasDoPapel = (documento, config) => papelDoDocumento(documento, config).linhas;
