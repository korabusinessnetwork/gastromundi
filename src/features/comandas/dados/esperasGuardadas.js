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
//
// O que sai do aparelho sem a tela (ajuste 2 da revisão): a espera enviada sai
// pela camada de dados na hora em que chega ao banco ou à fila
// (`tirarEsperaDoAparelho`), e não só pelo estado da tela, que morre quando a
// tela sai no meio do envio. Quando não dá para gravar a lista da tela, a que
// estava no aparelho é regravada só com as esperas que continuam iguais na tela
// (`deixarSoAsIguais`): a enviada não volta, e a antiga que nunca foi enviada
// não se perde.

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

/** As esperas cruas da chave do dono, quando o carimbo é dele; senão null. */
function guardadoDoDono(storage, dono) {
  const guardado = lerJson(storage, chaveDasEsperas(dono));
  if (!guardado || guardado.__tenant !== dono.tenant || guardado.__conta !== dono.conta) return null;
  return Array.isArray(guardado.esperas) ? guardado : null;
}

/** A mesma espera na mesma versão: mesma comanda e mesma hora da última mudança. */
const mesmaEspera = (a, b) => a?.comanda === b?.comanda && a?.guardadaEm === b?.guardadaEm;

/**
 * Regrava na chave do dono só as esperas da lista que já está lá e que passam
 * em `fica`. A lista que fica é sempre menor ou igual à que estava, então cabe
 * onde ela cabia. Sem nada que fique, com o carimbo de outro, ou se nem ela
 * couber (armazenamento bloqueado), a chave sai do aparelho: deixar a lista
 * velha traria de volta a espera já enviada. Nunca lança.
 *
 * @returns {object[]} as esperas que ficaram no aparelho ([] quando a chave saiu)
 */
function regravarSo(storage, dono, fica) {
  const chave = chaveDasEsperas(dono);
  const guardado = guardadoDoDono(storage, dono);
  const esperas = guardado ? guardado.esperas.filter(fica) : [];
  if (esperas.length === 0) {
    apagar(storage, chave);
    return [];
  }
  // Nada saiu: o que está no aparelho já é o certo, e não há o que gravar.
  if (esperas.length === guardado.esperas.length) return esperas;
  try {
    storage.setItem(chave, JSON.stringify({ ...guardado, esperas }));
    return esperas;
  } catch {
    apagar(storage, chave);
    return [];
  }
}

/**
 * Grava as esperas deste dono no aparelho, trocando as que estavam. Lista
 * vazia apaga a chave. Devolve se gravou: falso sem dono, com o aparelho sem
 * espaço (cota cheia) ou com o storage bloqueado. Nunca lança.
 *
 * Sem conseguir gravar, a lista que estava no aparelho fica só com as esperas
 * que continuam iguais na tela (ajuste 2 da revisão). A que saiu da tela (foi
 * enviada) não pode ficar, senão voltaria depois de recarregar e o garçom
 * mandaria de novo para a cozinha; a que não mudou fica, para não se perder
 * justo sem internet, quando a fila offline enche o localStorage (que divide a
 * cota com ela). A que mudou fica de fora na versão velha. Se nem a lista menor
 * couber, a chave sai do aparelho.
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
    regravarSo(storage, dono, (e) => paraGuardar.some((t) => mesmaEspera(t, e)));
    return false;
  }
}

/**
 * Deixa na chave do dono só as esperas que continuam iguais na tela (mesma
 * comanda e mesma hora da última mudança). É para quando a tela não pode
 * gravar nela (o login do navegador passou a ser de outra conta) e a lista
 * mudou: a espera que saiu da tela sai do aparelho, e a que não mudou fica
 * para a pessoa encontrar quando entrar de novo (ajuste 2 da revisão). A
 * leitura confere o carimbo, então quem está com o login não vê nada dela.
 * Nunca lança.
 *
 * @param {{ tenant: string, conta: string } | null} dono
 * @param {object[]} esperasDaTela
 * @param {{ storage?: Storage | null }} [opcoes]
 * @returns {boolean} se todas as esperas da tela estão no aparelho
 */
export function deixarSoAsIguais(dono, esperasDaTela, { storage = storagePadrao() } = {}) {
  if (!dono || !storage) return false;
  const tela = Array.isArray(esperasDaTela) ? esperasDaTela : [];
  const ficaram = regravarSo(storage, dono, (e) => tela.some((t) => mesmaEspera(t, e)));
  return tela.every((t) => ficaram.some((e) => mesmaEspera(t, e)));
}

/**
 * Tira do aparelho a espera que chegou ao banco ou à fila, direto na chave do
 * dono, sem depender da tela (ajuste 2 da revisão): a tela pode sair no meio
 * do envio, e o envio continua. Só sai a mesma versão (mesma comanda e mesma
 * hora); a última leva a chave junto. Nunca lança.
 *
 * @param {{ tenant: string, conta: string } | null} dono o dono da lista, pego no início do envio
 * @param {object} espera a espera enviada
 * @param {{ storage?: Storage | null }} [opcoes]
 */
export function tirarEsperaDoAparelho(dono, espera, { storage = storagePadrao() } = {}) {
  if (!dono || !storage || !espera) return;
  regravarSo(storage, dono, (e) => !mesmaEspera(espera, e));
}
