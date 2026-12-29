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
//
// Rodada 315: a espera levada à página do Wi-Fi do caixa é marcada no toque
// (`marcarEsperasLevadasAoCaixa`), como o carrinho, e volta pedindo para conferir a
// comanda antes de enviar.
//
// Rodada 314: o carrinho do celular também fica guardado no aparelho
// (`carrinhoGuardado.js`, ao lado), com o mesmo dono, o mesmo carimbo, a mesma
// limpeza das vencidas e a mesma regravação quando a cota estoura. Essas peças
// saem daqui genéricas (`lerDoDono`, `gravarDoDono`, `regravarSo`,
// `limparSemNadaValido`), e cada um tem a sua chave.

import { estabelecimentoDoToken } from "@/lib/tokenSessao";
import { lerContaDoTokenLocal, lerTokenAuthLocal } from "@/utils/session";
import { esperasDoGuardado, esperasParaGuardar } from "@/features/comandas/regras/esperasGuardadas";

export const PREFIXO_DAS_ESPERAS = "kora.esperas.v1:";

/** O armazenamento do aparelho, ou null fora do navegador. */
export const storagePadrao = () => (typeof window !== "undefined" ? window.localStorage : null);

/**
 * De quem são as esperas deste aparelho agora: o estabelecimento e a conta do
 * token da sessão, quando a conta é a de quem está na tela. Senão, null. É
 * também o dono do carrinho guardado (rodada 314).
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
 * O que está guardado na chave, quando o carimbo de dentro é deste dono; senão
 * null (não há, está estragado, ou a cópia foi movida da chave de outro). Nunca
 * lança.
 *
 * @param {Storage} storage
 * @param {string} chave
 * @param {{ tenant: string, conta: string }} dono
 * @returns {object|null}
 */
export function lerDoDono(storage, chave, dono) {
  const guardado = lerJson(storage, chave);
  if (!guardado || typeof guardado !== "object") return null;
  return guardado.__tenant === dono.tenant && guardado.__conta === dono.conta ? guardado : null;
}

/**
 * Grava na chave o conteúdo carimbado com o dono. Lança quando o aparelho
 * recusa (cota cheia, armazenamento bloqueado): quem chama decide o que fica.
 *
 * @param {Storage} storage
 * @param {string} chave
 * @param {{ tenant: string, conta: string }} dono
 * @param {number} agora ms
 * @param {object} conteudo
 */
export function gravarDoDono(storage, chave, dono, agora, conteudo) {
  storage.setItem(chave, JSON.stringify({ __tenant: dono.tenant, __conta: dono.conta, salvoEm: agora, ...conteudo }));
}

/**
 * Apaga do aparelho as chaves com o prefixo que não têm mais nada válido (tudo
 * vencido, ou estragado), de qualquer pessoa. As válidas de outras pessoas
 * ficam. Nunca lança.
 *
 * @param {Storage} storage
 * @param {string} prefixo
 * @param {(guardado: object|null) => boolean} temAlgoValido
 */
export function limparSemNadaValido(storage, prefixo, temAlgoValido) {
  const chaves = [];
  try {
    for (let i = 0; i < storage.length; i++) {
      const chave = storage.key(i);
      if (typeof chave === "string" && chave.startsWith(prefixo)) chaves.push(chave);
    }
  } catch {
    return;
  }
  for (const chave of chaves) {
    if (!temAlgoValido(lerJson(storage, chave))) apagar(storage, chave);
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
  const guardado = lerDoDono(storage, chaveDasEsperas(dono), dono);
  const lidas = guardado ? esperasDoGuardado(guardado.esperas, agora) : nada;
  limparSemNadaValido(storage, PREFIXO_DAS_ESPERAS, (g) => esperasDoGuardado(g?.esperas, agora).esperas.length > 0);
  return lidas;
}

/** A mesma espera na mesma versão: mesma comanda e mesma hora da última mudança. */
const mesmaEspera = (a, b) => a?.comanda === b?.comanda && a?.guardadaEm === b?.guardadaEm;

/**
 * Regrava na chave do dono só a parte do que já está lá que ainda vale:
 * `ficar` recebe o guardado e devolve o mesmo (nada sai), uma cópia menor, ou
 * null (nada fica). A cópia menor cabe onde a maior cabia. Sem nada que fique,
 * com o carimbo de outro, ou se nem ela couber (armazenamento bloqueado), a
 * chave sai do aparelho: deixar a versão velha traria de volta o que já foi
 * enviado. Nunca lança. Vale para as esperas e para o carrinho (rodada 314).
 *
 * @param {Storage} storage
 * @param {string} chave
 * @param {{ tenant: string, conta: string }} dono
 * @param {(guardado: object) => object|null} ficar
 * @returns {object|null} o que ficou no aparelho (null quando a chave saiu)
 */
export function regravarSo(storage, chave, dono, ficar) {
  const guardado = lerDoDono(storage, chave, dono);
  const fica = guardado ? ficar(guardado) : null;
  if (!fica) {
    apagar(storage, chave);
    return null;
  }
  // Nada saiu: o que está no aparelho já é o certo, e não há o que gravar.
  if (fica === guardado) return guardado;
  try {
    storage.setItem(chave, JSON.stringify(fica));
    return fica;
  } catch {
    apagar(storage, chave);
    return null;
  }
}

/** Regrava só as esperas que passam em `fica`; devolve as que ficaram ([] quando a chave saiu). */
function regravarAsEsperas(storage, dono, fica) {
  const ficou = regravarSo(storage, chaveDasEsperas(dono), dono, (guardado) => {
    const lista = Array.isArray(guardado.esperas) ? guardado.esperas : [];
    const esperas = lista.filter(fica);
    if (esperas.length === 0) return null;
    return esperas.length === lista.length ? guardado : { ...guardado, esperas };
  });
  return ficou ? ficou.esperas : [];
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
    gravarDoDono(storage, chave, dono, agora, { esperas: paraGuardar });
    return true;
  } catch {
    regravarAsEsperas(storage, dono, (e) => paraGuardar.some((t) => mesmaEspera(t, e)));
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
  const ficaram = regravarAsEsperas(storage, dono, (e) => tela.some((t) => mesmaEspera(t, e)));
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
  regravarAsEsperas(storage, dono, (e) => !mesmaEspera(espera, e));
}

/**
 * Marca no aparelho que as esperas da tela foram levadas para a página do Wi-Fi do
 * caixa (rodada 315, como o carrinho na 314). O botão "Sem internet, lançar pelo Wi-Fi
 * do caixa" sai para outra origem, onde o garçom monta e lança de novo o que precisa
 * sair agora; as esperas continuam guardadas aqui e, na volta, a tela pede para conferir
 * a comanda antes de enviar. Gravado na hora do toque, pela camada de dados, porque a
 * página sai antes de a tela gravar qualquer coisa. Só marca a mesma versão (mesma
 * comanda e mesma hora); sem espaço, ou com o storage bloqueado, deixa como estava.
 * Nunca lança.
 *
 * @param {{ tenant: string, conta: string } | null} dono
 * @param {object[]} esperasDaTela
 * @param {{ storage?: Storage | null }} [opcoes]
 */
export function marcarEsperasLevadasAoCaixa(dono, esperasDaTela, { storage = storagePadrao() } = {}) {
  if (!dono || !storage) return;
  const chave = chaveDasEsperas(dono);
  const guardado = lerDoDono(storage, chave, dono);
  if (!Array.isArray(guardado?.esperas)) return;
  const esperas = guardado.esperas.map((e) => (esperasDaTela.some((t) => mesmaEspera(t, e)) ? { ...e, levadaAoCaixa: true } : e));
  try {
    storage.setItem(chave, JSON.stringify({ ...guardado, esperas }));
  } catch { /* fica como estava */ }
}
