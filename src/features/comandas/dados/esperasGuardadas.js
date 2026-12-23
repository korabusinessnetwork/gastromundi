// Pedidos em espera do celular guardados no aparelho (rodada 281, TD069).
//
// A espera vivia só na memória da tela e sumia ao recarregar, sair, fechar o
// navegador, no "Verificar de novo" do aviso de caixa fechado e no botão de sem
// internet. Agora ela é gravada no localStorage a cada mudança.
//
// ISOLAMENTO: a chave é a da cópia offline (o estabelecimento do token da
// sessão, `src/lib/offline/snapshot.js`) mais a pessoa (a conta do token, que
// tem de ser a de quem está na tela). Cada pessoa de cada estabelecimento tem a
// sua chave, e o conteúdo é carimbado com os dois: a cópia movida para a chave
// de outro não é lida. Sem estabelecimento ou com o token de outra conta no
// navegador (outra aba entrou), não há dono, e nada é lido nem gravado.
//
// O que vai: comanda, mesa, nome e os itens com o que a comanda usa
// (`esperasParaGuardar`). Nada de senha, token ou documento de cliente. O sair
// não apaga as esperas (elas são para a mesma pessoa encontrar ao voltar); a
// validade de duas horas e a limpeza das vencidas de todo mundo a cada leitura
// impedem que fiquem no aparelho.

import { estabelecimentoDoToken } from "@/lib/tokenSessao";
import { lerContaDoTokenLocal, lerTokenAuthLocal } from "@/utils/session";
import { esperasDoGuardado, esperasParaGuardar } from "@/features/comandas/regras/esperasGuardadas";

export const PREFIXO_DAS_ESPERAS = "kora.esperas.v1:";

const storagePadrao = () => (typeof window !== "undefined" ? window.localStorage : null);

/**
 * De quem são as esperas deste aparelho agora: o estabelecimento e a conta do
 * token da sessão, quando a conta é a de quem está na tela. Senão, null.
 *
 * @param {{ auth_id?: string } | null | undefined} currentUser
 * @returns {{ tenant: string, conta: string } | null}
 */
export function donoDasEsperas(currentUser) {
  const conta = currentUser?.auth_id;
  if (typeof conta !== "string" || !conta) return null;
  if (lerContaDoTokenLocal() !== conta) return null;
  const tenant = estabelecimentoDoToken(lerTokenAuthLocal());
  return tenant ? { tenant, conta } : null;
}

/** A chave do aparelho das esperas de um dono. */
export const chaveDasEsperas = (dono) => `${PREFIXO_DAS_ESPERAS}${dono.tenant}:${dono.conta}`;

function lerJson(storage, chave) {
  try {
    const bruto = storage.getItem(chave);
    return bruto ? JSON.parse(bruto) : null;
  } catch {
    return null;
  }
}

function apagar(storage, chave) {
  try { storage.removeItem(chave); } catch { /* sem storage: nada a apagar */ }
}

/**
 * Apaga do aparelho as esperas de qualquer pessoa que não têm mais nada válido
 * (todas vencidas, ou estragadas). As válidas de outras pessoas ficam.
 */
function limparVencidas(storage, agora) {
  const chaves = [];
  try {
    for (let i = 0; i < storage.length; i++) {
      const chave = storage.key(i);
      if (typeof chave === "string" && chave.startsWith(PREFIXO_DAS_ESPERAS)) chaves.push(chave);
    }
  } catch {
    return;
  }
  for (const chave of chaves) {
    if (esperasDoGuardado(lerJson(storage, chave)?.esperas, agora).esperas.length === 0) apagar(storage, chave);
  }
}

/**
 * As esperas guardadas deste dono, só as válidas e dentro da validade, e
 * quantas venceram. Nunca lança: dado estragado ou storage bloqueado voltam
 * como lista vazia. Aproveita para tirar do aparelho as vencidas de todos.
 *
 * @param {{ tenant: string, conta: string } | null} dono
 * @param {{ agora?: number, storage?: Storage | null }} [opcoes]
 * @returns {{ esperas: object[], vencidas: number }}
 */
export function lerEsperasGuardadas(dono, { agora = Date.now(), storage = storagePadrao() } = {}) {
  const nada = { esperas: [], vencidas: 0 };
  if (!dono || !storage) return nada;
  const chave = chaveDasEsperas(dono);
  const guardado = lerJson(storage, chave);
  const doDono = guardado && guardado.__tenant === dono.tenant && guardado.__conta === dono.conta;
  const lidas = doDono ? esperasDoGuardado(guardado.esperas, agora) : nada;
  limparVencidas(storage, agora);
  return lidas;
}

/**
 * Grava as esperas deste dono no aparelho, trocando as que estavam. Lista
 * vazia apaga a chave. Devolve se gravou: falso sem dono, com o aparelho sem
 * espaço (cota cheia) ou com o storage bloqueado. Nunca lança.
 *
 * Sem conseguir gravar, a lista que estava sai do aparelho (ajuste 1 da
 * revisão): ela traria de volta, depois de recarregar, a espera que já chegou
 * ao banco, e o garçom mandaria de novo para a cozinha. O localStorage divide a
 * cota com a cópia offline, então a falha no meio do trabalho acontece. Com a
 * chave apagada, a frase da pergunta de sair ("se você sair, ele se perde")
 * passa a ser verdade.
 *
 * @param {{ tenant: string, conta: string } | null} dono
 * @param {object[]} esperas as esperas da tela
 * @param {{ agora?: number, storage?: Storage | null }} [opcoes]
 * @returns {boolean}
 */
export function guardarEsperas(dono, esperas, { agora = Date.now(), storage = storagePadrao() } = {}) {
  if (!dono || !storage) return false;
  const chave = chaveDasEsperas(dono);
  const paraGuardar = esperasParaGuardar(esperas, agora);
  try {
    if (paraGuardar.length === 0) {
      storage.removeItem(chave);
      return true;
    }
    storage.setItem(chave, JSON.stringify({
      __tenant: dono.tenant, __conta: dono.conta, salvoEm: agora, esperas: paraGuardar,
    }));
    return true;
  } catch {
    apagar(storage, chave);
    return false;
  }
}

/**
 * Tira do aparelho as esperas guardadas numa chave. É para quando a tela não
 * pode mais gravar nela (o login do navegador passou a ser de outra conta) e a
 * lista mudou: a cópia velha traria de volta, quando a pessoa entrar de novo, a
 * espera já enviada. Só apaga chave de espera, nunca lê. Nunca lança.
 *
 * @param {string} chave a chave de `chaveDasEsperas`
 * @param {{ storage?: Storage | null }} [opcoes]
 */
export function esquecerEsperasGuardadas(chave, { storage = storagePadrao() } = {}) {
  if (!storage || typeof chave !== "string" || !chave.startsWith(PREFIXO_DAS_ESPERAS)) return;
  apagar(storage, chave);
}
