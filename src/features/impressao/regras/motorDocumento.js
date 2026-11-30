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
import { formatarViaProducaoEscpos } from "./escposFormatador";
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
