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
//
// Ajuste 1 da revisão:
// - durante o lançamento, o carrinho guardado leva a comanda para onde está indo
//   (`marcarCarrinhoLancando`); se a página recarrega antes da resposta, ele
//   volta dizendo isso, porque a gravação pode ter chegado ao banco. O
//   lançamento que falha tira a marca (`desmarcarCarrinhoLancando`);
// - o item do pedido da mesa (rodada 320) não vai para o aparelho: a marca dele
//   é o que o tira da lista quando é lançado, e o item que voltasse sem ela iria
//   duas vezes para a cozinha. Vai só o aviso de que ele estava no carrinho.
//
// Ajuste da revisão:
// - o botão "Sem internet, lançar pelo Wi-Fi do caixa" sai para a página do
//   computador do caixa, em outra origem, onde o garçom monta e lança o pedido de
//   novo. No toque, o carrinho guardado fica marcado como levado ao caixa
//   (`marcarCarrinhoLevadoAoCaixa`), e a volta diz isso, em vez de só "voltou";
// - o aviso do pedido da mesa é uma marca do carrinho, como a do lançamento: ele
//   volta dentro do carrinho e é gravado de novo até o carrinho mudar, e o
//   carrinho só com ele fica no aparelho até a tela principal mostrar o aviso.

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
 * O carrinho volta com as marcas que valem (`pedidoDaMesa`, `lancandoNa`,
 * `levadoAoCaixa`); o só com o aviso do pedido da mesa volta sem item.
 *
 * @returns {{ carrinho: { guardadoEm: number, itens: object[], pedidoDaMesa?: true, lancandoNa?: string, levadoAoCaixa?: true } | null, vencido: boolean }}
 */
export function lerCarrinhoGuardado(dono, { agora = Date.now(), storage = storagePadrao() } = {}) {
  const nada = { carrinho: null, vencido: false };
  if (!dono || !storage) return nada;
  const guardado = lerDoDono(storage, chaveDoCarrinho(dono), dono);
  const lido = guardado ? carrinhoDoGuardado(guardado.carrinho, agora) : nada;
  // O guardado só com o aviso do pedido da mesa também vale: é ele que diz, na
  // volta, onde o pedido está (ajuste 1 da revisão).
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

/**
 * Troca o carrinho guardado do dono só se ele é a mesma versão. Sem espaço, ou
 * com o storage bloqueado, deixa como estava: tirar o carrinho do aparelho por
 * causa da marca do lançamento perderia o pedido que não foi lançado. Nunca lança.
 */
function trocarNaMesmaVersao(dono, versao, storage, trocar) {
  if (!dono || !storage) return;
  const chave = chaveDoCarrinho(dono);
  const guardado = lerDoDono(storage, chave, dono);
  if (!guardado || !mesmaVersao(guardado.carrinho, versao)) return;
  try {
    storage.setItem(chave, JSON.stringify({ ...guardado, carrinho: trocar(guardado.carrinho) }));
  } catch { /* fica como estava */ }
}

/**
 * Marca no aparelho para qual comanda o carrinho está sendo lançado (ajuste 1 da
 * revisão). O carrinho fica no aparelho durante o lançamento; se a página
 * recarrega depois de a gravação chegar ao banco e antes da resposta, ele volta
 * com a marca, e a tela diz para conferir a comanda antes de lançar de novo. Só
 * marca a mesma versão. Nunca lança.
 *
 * @param {{ tenant: string, conta: string } | null} dono o dono do carrinho, pego no início do lançamento
 * @param {number|null} versao a hora da última mudança do carrinho lançado
 * @param {string} comanda para onde o carrinho vai
 * @param {{ storage?: Storage | null }} [opcoes]
 */
export function marcarCarrinhoLancando(dono, versao, comanda, { storage = storagePadrao() } = {}) {
  trocarNaMesmaVersao(dono, versao, storage, (carrinho) => ({ ...carrinho, lancandoNa: comanda }));
}

/**
 * Tira a marca do lançamento que falhou: o carrinho continua guardado, e volta
 * só com "voltou". Se o carrinho já tinha voltado marcado de um lançamento
 * interrompido antes (`voltarPara`), a marca de antes volta ao aparelho, para o
 * próximo recarregar ainda lembrar de conferir aquela comanda (integração da
 * rodada 314, menor da revisão). Só mexe na mesma versão. Nunca lança.
 *
 * @param {{ tenant: string, conta: string } | null} dono
 * @param {number|null} versao
 * @param {{ storage?: Storage | null, voltarPara?: string | null }} [opcoes]
 */
export function desmarcarCarrinhoLancando(dono, versao, { storage = storagePadrao(), voltarPara = null } = {}) {
  trocarNaMesmaVersao(dono, versao, storage, ({ lancandoNa: _marca, ...carrinho }) => (
    voltarPara ? { ...carrinho, lancandoNa: voltarPara } : carrinho
  ));
}

/**
 * Marca no aparelho que o carrinho foi levado para a página do Wi-Fi do caixa
 * (ajuste da revisão). O botão "Sem internet, lançar pelo Wi-Fi do caixa" sai
 * para outra origem, onde o garçom monta e lança o pedido de novo; o carrinho
 * continua guardado aqui e, na volta, a tela diz que ele pode já ter sido
 * lançado lá. Gravado na hora do toque, pela camada de dados, porque a página
 * sai antes de a tela gravar qualquer coisa. Só marca a mesma versão. Nunca lança.
 *
 * @param {{ tenant: string, conta: string } | null} dono
 * @param {number|null} versao a hora da última mudança do carrinho da tela
 * @param {{ storage?: Storage | null }} [opcoes]
 */
export function marcarCarrinhoLevadoAoCaixa(dono, versao, { storage = storagePadrao() } = {}) {
  trocarNaMesmaVersao(dono, versao, storage, (carrinho) => ({ ...carrinho, levadoAoCaixa: true }));
}
