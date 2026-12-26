// O pedido sendo montado no celular (o carrinho) guardado no aparelho
// (rodada 314).
//
// O carrinho vivia só na memória da tela e sumia ao recarregar, fechar o
// navegador, no "Verificar de novo" do aviso de caixa fechado e no botão de sem
// internet. Agora ele é gravado no localStorage a cada mudança, como o pedido
// em espera da rodada 281, e com as mesmas peças dele (`esperasGuardadas.js`):
//
// ISOLAMENTO: o mesmo dono das esperas (o estabelecimento do token da sessão e a
// conta do token, que tem de ser a de quem está na tela), numa chave própria por
// pessoa e por estabelecimento, e o conteúdo carimbado com os dois. A cópia
// movida para a chave de outro não é lida. Sem dono, nada é lido nem gravado.
//
// O que vai: a hora da última mudança e os itens com o que a comanda usa
// (`carrinhoParaGuardar`). Nada de senha, token ou documento de cliente. O sair
// não apaga o carrinho (ele é para a mesma pessoa encontrar ao voltar); a
// validade de duas horas e a limpeza dos vencidos de todo mundo a cada leitura
// impedem que fique no aparelho.
//
// A COTA: o carrinho e as esperas dividem o espaço do aparelho, e a espera vem
// antes. O carrinho que não cabe nunca tira a espera do lugar: a gravação dele
// que falha só mexe na chave dele, e o carrinho velho sai (a versão velha traria
// de volta só parte do pedido). E o carrinho sai do aparelho antes de virar
// espera (`tirarCarrinhoDoAparelho`), para a espera nova ocupar o lugar dele.
//
// Quando ele vira lançamento (enviado à cozinha ou posto em espera), sai do
// aparelho pela camada de dados, na chave do dono pego no começo, sem depender
// da tela, que pode sair no meio do envio (a lição do ajuste B-1 da rodada 281).

import {
  gravarDoDono, lerDoDono, limparSemNadaValido, regravarSo, storagePadrao,
} from "@/features/comandas/dados/esperasGuardadas";
import { carrinhoDoGuardado, carrinhoParaGuardar } from "@/features/comandas/regras/carrinhoGuardado";

export const PREFIXO_DO_CARRINHO = "kora.carrinho.v1:";

/** A chave do aparelho do carrinho de um dono. */
export const chaveDoCarrinho = (dono) => `${PREFIXO_DO_CARRINHO}${dono.tenant}:${dono.conta}`;

/** O mesmo carrinho na mesma versão: a mesma hora da última mudança. */
const mesmaVersao = (guardado, versao) => Number.isFinite(versao) && guardado?.guardadoEm === versao;

/**
 * O carrinho guardado deste dono, quando é válido e está dentro da validade, e
 * se ele venceu. Nunca lança: dado estragado ou storage bloqueado voltam como
 * nada. Aproveita para tirar do aparelho os carrinhos vencidos de todos.
 *
 * @param {{ tenant: string, conta: string } | null} dono
 * @param {{ agora?: number, storage?: Storage | null }} [opcoes]
 * @returns {{ carrinho: { guardadoEm: number, itens: object[] } | null, vencido: boolean }}
 */
export function lerCarrinhoGuardado(dono, { agora = Date.now(), storage = storagePadrao() } = {}) {
  const nada = { carrinho: null, vencido: false };
  if (!dono || !storage) return nada;
  const guardado = lerDoDono(storage, chaveDoCarrinho(dono), dono);
  const lido = guardado ? carrinhoDoGuardado(guardado.carrinho, agora) : nada;
  limparSemNadaValido(storage, PREFIXO_DO_CARRINHO, (g) => carrinhoDoGuardado(g?.carrinho, agora).carrinho !== null);
  return lido;
}

/**
 * Grava o carrinho deste dono no aparelho, trocando o que estava. Carrinho
 * vazio apaga a chave. Devolve se gravou: falso sem dono, com o aparelho sem
 * espaço ou com o storage bloqueado. Nunca lança.
 *
 * Sem conseguir gravar, o carrinho que estava no aparelho só fica se for o
 * mesmo da tela (a mesma versão, como quando o dono volta e a tela grava de
 * novo); senão ele sai: a versão velha traria de volta só parte do pedido, ou o
 * que já foi tirado dele. As esperas, em outra chave, não são tocadas.
 *
 * @param {{ tenant: string, conta: string } | null} dono
 * @param {{ itens: object[], guardadoEm: number|null }} carrinho o carrinho da tela
 * @param {{ agora?: number, storage?: Storage | null }} [opcoes]
 * @returns {boolean}
 */
export function guardarCarrinho(dono, carrinho, { agora = Date.now(), storage = storagePadrao() } = {}) {
  if (!dono || !storage) return false;
  const chave = chaveDoCarrinho(dono);
  const paraGuardar = carrinhoParaGuardar(carrinho, agora);
  try {
    if (!paraGuardar) {
      storage.removeItem(chave);
      return true;
    }
    gravarDoDono(storage, chave, dono, agora, { carrinho: paraGuardar });
    return true;
  } catch {
    regravarSo(storage, chave, dono, (g) => (paraGuardar && mesmaVersao(g.carrinho, paraGuardar.guardadoEm) ? g : null));
    return false;
  }
}

/**
 * Deixa na chave do dono o carrinho só se ele continua o mesmo da tela. É para
 * quando a tela não pode gravar nela (o login do navegador passou a ser de
 * outra conta) e o carrinho mudou: o velho sai do aparelho, como a espera
 * enviada (ajuste 2 da revisão da rodada 281). A leitura confere o carimbo,
 * então quem está com o login não vê nada dele. Nunca lança.
 *
 * @param {{ tenant: string, conta: string } | null} dono
 * @param {{ itens: object[], guardadoEm: number|null } | null} carrinhoDaTela
 * @param {{ storage?: Storage | null }} [opcoes]
 * @returns {boolean} se o carrinho da tela inteiro está no aparelho
 */
export function deixarCarrinhoSeIgual(dono, carrinhoDaTela, { storage = storagePadrao() } = {}) {
  if (!dono || !storage) return false;
  const vazio = !Array.isArray(carrinhoDaTela?.itens) || carrinhoDaTela.itens.length === 0;
  const versao = carrinhoDaTela?.guardadoEm;
  const ficou = regravarSo(storage, chaveDoCarrinho(dono), dono, (g) => (!vazio && mesmaVersao(g.carrinho, versao) ? g : null));
  return vazio || ficou !== null;
}

/**
 * Tira do aparelho o carrinho que virou lançamento (chegou ao banco, à fila sem
 * internet, ou virou espera), direto na chave do dono, sem depender da tela:
 * ela pode sair no meio do envio, e o envio continua. Só sai a mesma versão (a
 * mesma hora da última mudança). Nunca lança.
 *
 * @param {{ tenant: string, conta: string } | null} dono o dono do carrinho, pego no início do envio
 * @param {number|null} versao a hora da última mudança do carrinho enviado
 * @param {{ storage?: Storage | null }} [opcoes]
 */
export function tirarCarrinhoDoAparelho(dono, versao, { storage = storagePadrao() } = {}) {
  if (!dono || !storage) return;
  regravarSo(storage, chaveDoCarrinho(dono), dono, (g) => (mesmaVersao(g.carrinho, versao) ? null : g));
}
