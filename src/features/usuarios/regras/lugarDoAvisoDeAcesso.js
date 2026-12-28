// Onde fica o aviso de cargo mudado (rodada 300) quando há outros avisos na
// tela. Função pura: quem mede a tela e os avisos é AvisoAcessoMudado.jsx.
//
// O aviso de acesso só sai com Entendi e fica por cima de tudo (z-index 9001).
// Os outros avisos (o pedido novo do delivery, a internet que voltou, a carga
// que falhou, o aviso curto, as vendas guardadas e o selo delas, o toast do PDV,
// e no pé a versão nova, os avisos fixos, o indicador de rede e a impressora)
// entram e saem. A regra, em ordem:
//   1. O lugar livre mais perto do de sempre (no alto, no meio): desce para
//      baixo dos avisos do alto, ou desliza para o lado de um aviso de canto
//      (as vendas guardadas), sem cobrir nenhum outro aviso e inteiro na tela.
//   2. Sem lugar livre (o celular pequeno com o pedido e os avisos do pé, as
//      vendas guardadas da altura da tela): o lugar mais perto do de sempre que
//      cobre só texto dos outros avisos, nenhum botão nem campo.
//   3. Sem isso: o que cobre menos botões, e entre eles o mais perto do alto.
// Em todos, o aviso fica inteiro na tela, com 8 px de folga embaixo, e nunca
// embaixo de um aviso que mora por cima dele (a impressora e o indicador de
// rede, com z-index maior): ali o Entendi ficaria escondido, e o aviso não sairia.
// Só na tela em que não há lugar fora deles fica embaixo, o mínimo possível.

/** A distância entre o aviso de acesso e o aviso de que ele foge. */
export const FOLGA = 8;
/** A margem dos lados da tela, a mesma do CSS (100vw menos 32 px). */
const MARGEM = 16;

/**
 * @typedef {{ top: number, bottom: number, left: number, right: number }} Caixa
 */

const sobra = (a, b) =>
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)) * Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
const cruza = (a, b) => sobra(a, b) > 0;

/** Compara as notas de dois lugares, na ordem da regra; a menor ganha. */
function melhorQue(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}

/**
 * @param {object} p
 * @param {number} p.largura - do aviso de acesso
 * @param {number} p.altura - do aviso de acesso
 * @param {number} p.telaLargura
 * @param {number} p.telaAltura
 * @param {number} p.topoPadrao - onde o aviso fica sem nenhum outro (16 px mais a área segura)
 * @param {{ caixa: Caixa, acoes: Caixa[], porCima?: boolean }[]} p.avisos - os outros avisos à vista, os
 *   botões e campos de cada um, e se ele mora por cima do aviso de acesso
 * @returns {{ topo: number|null, esquerda: number|null }} `null` é o lugar de sempre, que mora no CSS
 */
export function lugarDoAvisoDeAcesso({ largura, altura, telaLargura, telaAltura, topoPadrao, avisos }) {
  const centro = (telaLargura - largura) / 2;
  // As colunas: o meio, e ao lado de cada aviso de canto, quando o aviso de
  // acesso cabe inteiro ali (mesma largura, então mesma altura).
  const colunas = [centro];
  for (const { caixa } of avisos) {
    const meio = (caixa.left + caixa.right) / 2;
    if (meio > telaLargura / 2) {
      const esquerda = Math.floor(caixa.left - FOLGA - largura);
      if (esquerda >= MARGEM) colunas.push(esquerda);
    } else if (meio < telaLargura / 2) {
      const esquerda = Math.ceil(caixa.right + FOLGA);
      if (esquerda + largura <= telaLargura - MARGEM) colunas.push(esquerda);
    }
  }

  // As alturas: a de sempre, a mais baixa que ainda fica inteira na tela, e
  // logo abaixo ou logo acima de cada aviso e de cada botão.
  const acoes = avisos.flatMap((a) => a.acoes);
  const maisBaixo = Math.max(topoPadrao, Math.floor(telaAltura - FOLGA - altura));
  const alturas = new Set([topoPadrao, maisBaixo]);
  for (const o of [...avisos.map((a) => a.caixa), ...acoes]) {
    alturas.add(Math.ceil(o.bottom + FOLGA));
    alturas.add(Math.floor(o.top - FOLGA - altura));
  }

  let melhor = null;
  for (const esquerda of colunas) {
    for (const topo of alturas) {
      if (topo < topoPadrao || topo > maisBaixo) continue;
      const eu = { top: topo, bottom: topo + altura, left: esquerda, right: esquerda + largura };
      const nota = [
        // Embaixo de um aviso de cima, quanto menos, melhor (na tela pequena
        // demais para os dois, ao menos parte deste fica à vista).
        Math.round(avisos.reduce((soma, a) => soma + (a.porCima ? sobra(eu, a.caixa) : 0), 0)),
        avisos.some((a) => cruza(eu, a.caixa)) ? 1 : 0,
        acoes.filter((b) => cruza(eu, b)).length,
        Math.abs(esquerda - centro) + (topo - topoPadrao),
      ];
      if (!melhor || melhorQue(nota, melhor.nota)) melhor = { nota, topo, esquerda };
    }
  }
  return {
    topo: melhor.topo === topoPadrao ? null : melhor.topo,
    esquerda: melhor.esquerda === centro ? null : melhor.esquerda,
  };
}
