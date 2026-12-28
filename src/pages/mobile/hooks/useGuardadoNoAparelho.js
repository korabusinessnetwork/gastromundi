import { useCallback, useEffect, useRef, useState } from "react";
import { donoDasEsperas } from "@/features/comandas/dados/esperasGuardadas";

const semDono = (tipo) => ({ de: null, dono: null, valor: tipo.vazio, volta: null });

/**
 * Lê o que está guardado para o dono e junta o que já estava na tela sem dono
 * conhecido (feito antes de dar para saber de quem era). O de outro dono, se
 * houver, não passa para este.
 */
function carregar(anterior, dono, chave, tipo) {
  const { valor, volta } = tipo.ler(dono);
  const daTela = anterior.de === null ? anterior.valor : tipo.vazio;
  return { de: chave, dono, valor: tipo.juntar(daTela, valor), volta };
}

/**
 * O que o celular guarda no aparelho para quem está na tela, no
 * estabelecimento do token: os pedidos em espera (rodada 281, TD069) e o pedido
 * sendo montado, o carrinho (rodada 314). O caminho é o mesmo para os dois, e
 * nasceu nas esperas:
 * - quando se sabe de quem é a tela (`donoDasEsperas`), o que está guardado
 *   para essa pessoa neste estabelecimento volta, e `volta` diz o que voltou e
 *   o que venceu (uma vez, para o aviso);
 * - cada mudança é gravada na hora, sem esperar a página fechar (o
 *   `window.location` do botão de sem internet e o fechar do navegador não
 *   avisam ninguém com certeza);
 * - nada é gravado antes de ler, senão o vazio do começo apagaria o guardado; e
 *   a gravação confere o dono de novo, porque o token do navegador é um só para
 *   todas as abas e pode ter passado a ser de outra conta;
 * - o dono que some no meio (token ilegível, ou de outra conta) não apaga a
 *   tela: ela só deixa de ser gravada até ele voltar, e quando ele volta ela é
 *   gravada de novo, mesmo sem mudança (ajuste 1 da revisão da rodada 281);
 * - se a tela muda enquanto o dono está fora, o aparelho fica só com o que
 *   continua igual na tela (ajuste 2 da revisão da rodada 281). O dono de fora é
 *   o do valor (`dono`), o único em cuja chave a tela grava.
 *
 * `tipo` diz o que é guardado, e tem de ser o mesmo objeto a cada desenho (uma
 * constante do módulo):
 * - `vazio`: o valor sem nada;
 * - `chave(dono)`: a chave do aparelho do dono;
 * - `ler(dono)`: `{ valor, volta }`, o que voltou do aparelho e o que o aviso diz;
 * - `juntar(daTela, lido)`: o que a tela fez antes de saber de quem era, junto do que voltou;
 * - `guardar(dono, valor)`: grava e diz se gravou;
 * - `deixarSoOQueContinua(dono, valor)`: com o login de outra conta, deixa no
 *   aparelho só o que continua igual na tela, e diz se a tela inteira está lá.
 *
 * `guardado` diz se a tela inteira está no aparelho: falso com o aparelho sem
 * espaço, com o storage bloqueado, sem dono, ou com o login de outra conta e
 * algo que não deu para guardar. A tela não promete o que não fez.
 *
 * @param {object|null} currentUser
 * @param {object} tipo
 * @returns {{ valor: unknown, setValor: Function, volta: object|null, guardado: boolean, dono: {tenant: string, conta: string}|null }}
 */
export function useGuardadoNoAparelho(currentUser, tipo) {
  const dono = donoDasEsperas(currentUser);
  const chave = dono ? tipo.chave(dono) : null;
  const [estado, setEstado] = useState(() => (chave ? carregar(semDono(tipo), dono, chave, tipo) : semDono(tipo)));

  // O dono apareceu, ou mudou: o dele entra no lugar (estado derivado, ajustado
  // no próprio desenho para a tela não piscar vazia).
  let atual = estado;
  if (chave && estado.de !== chave) {
    atual = carregar(estado, dono, chave, tipo);
    setEstado(atual);
  }

  const usuarioRef = useRef(currentUser);
  usuarioRef.current = currentUser;
  // Começa verdadeiro: até a primeira gravação não há falha a avisar, e o que
  // acabou de voltar do aparelho estava guardado.
  const [gravou, setGravou] = useState(true);

  // O que está no aparelho (o último gravado), para saber se o de lá ficou
  // velho enquanto o dono estava fora.
  const noAparelho = useRef(null);

  // `chave` nas dependências: quando o dono volta, a tela é gravada de novo.
  useEffect(() => {
    if (!atual.de) return;
    const donoAgora = donoDasEsperas(usuarioRef.current);
    if (donoAgora && tipo.chave(donoAgora) === atual.de) {
      const ok = tipo.guardar(donoAgora, atual.valor);
      noAparelho.current = ok ? atual.valor : null;
      setGravou(ok);
      return;
    }
    // Sem o dono não grava. Se a tela não mudou, o aparelho continua certo.
    if (noAparelho.current === atual.valor) return;
    // A tela mudou: no aparelho fica só o que continua igual nela.
    const tudo = tipo.deixarSoOQueContinua(atual.dono, atual.valor);
    noAparelho.current = tudo ? atual.valor : null;
    setGravou(tudo);
  }, [atual.de, atual.dono, atual.valor, chave, tipo]);

  const setValor = useCallback((novo) => {
    setEstado((s) => {
      const valor = typeof novo === "function" ? novo(s.valor) : novo;
      return valor === s.valor ? s : { ...s, valor };
    });
  }, []);

  return { valor: atual.valor, setValor, volta: atual.volta, guardado: Boolean(atual.de) && gravou, dono: atual.dono };
}
