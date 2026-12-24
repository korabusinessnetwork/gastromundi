import { useCallback, useEffect, useRef, useState } from "react";
import { adicionarEspera } from "@/features/comandas/regras/pedidosEmEspera";
import {
  chaveDasEsperas, deixarSoAsIguais, donoDasEsperas, guardarEsperas, lerEsperasGuardadas,
} from "@/features/comandas/dados/esperasGuardadas";

const SEM_DONO = { de: null, dono: null, esperas: [], volta: null };

/**
 * Lê as esperas guardadas do dono e junta as que já estavam na tela sem dono
 * conhecido (feitas antes de dar para saber de quem eram). As de outro dono,
 * se houver, não passam para este.
 */
function carregar(anterior, dono, chave) {
  const { esperas, vencidas } = lerEsperasGuardadas(dono);
  const daTela = anterior.de === null ? anterior.esperas : [];
  return {
    de: chave,
    dono,
    esperas: daTela.reduce((lista, e) => adicionarEspera(lista, e), esperas),
    volta: { voltaram: esperas.length, vencidas },
  };
}

/**
 * Os pedidos em espera do celular, guardados no aparelho (rodada 281, TD069).
 *
 * Antes eles viviam só num `useState` e sumiam ao recarregar, sair, fechar o
 * navegador, no "Verificar de novo" e no botão de sem internet. Agora:
 * - quando se sabe de quem é a tela (`donoDasEsperas`), as esperas guardadas
 *   dessa pessoa neste estabelecimento voltam, e `volta` diz quantas voltaram e
 *   quantas venceram (uma vez, para o aviso);
 * - cada mudança é gravada na hora, sem esperar a página fechar (o
 *   `window.location` do botão de sem internet e o fechar do navegador não
 *   avisam ninguém com certeza);
 * - nada é gravado antes de ler, senão a lista vazia do começo apagaria a
 *   guardada; e a gravação confere o dono de novo, porque o token do navegador
 *   é um só para todas as abas e pode ter passado a ser de outra conta;
 * - o dono que some no meio (token ilegível, ou de outra conta) não apaga a
 *   lista da tela: ela só deixa de ser gravada até ele voltar, e quando ele
 *   volta ela é gravada de novo, mesmo sem mudança (ajuste 1 da revisão);
 * - se a lista muda enquanto o dono está fora, a cópia do aparelho fica só com
 *   as esperas que continuam iguais na tela: a que saiu (enviada) não volta, e
 *   a que não mudou continua guardada (ajuste 2 da revisão; no ajuste 1 a cópia
 *   inteira saía, e levava junto as não enviadas). O dono de fora é o da lista
 *   (`dono`), o único em cuja chave a tela grava.
 *
 * `guardadas` diz se a lista da tela inteira está no aparelho: falso com o
 * aparelho sem espaço, com o storage bloqueado, sem dono, ou com o login de
 * outra conta e uma espera que não deu para guardar. A tela não promete o que
 * não fez.
 *
 * `dono` é o dono da lista (de quem é a chave onde ela é guardada), para o
 * envio tirar do aparelho a espera enviada sem depender da tela.
 *
 * @param {object|null} currentUser
 * @returns {{ esperas: object[], setEsperas: Function, volta: {voltaram: number, vencidas: number}|null, guardadas: boolean, dono: {tenant: string, conta: string}|null }}
 */
export function useEsperasGuardadas(currentUser) {
  const dono = donoDasEsperas(currentUser);
  const chave = dono ? chaveDasEsperas(dono) : null;
  const [estado, setEstado] = useState(() => (chave ? carregar(SEM_DONO, dono, chave) : SEM_DONO));

  // O dono apareceu, ou mudou: as esperas dele entram no lugar (estado derivado,
  // ajustado no próprio desenho para a tela não piscar vazia).
  let atual = estado;
  if (chave && estado.de !== chave) {
    atual = carregar(estado, dono, chave);
    setEstado(atual);
  }

  const usuarioRef = useRef(currentUser);
  usuarioRef.current = currentUser;
  // Começa verdadeiro: até a primeira gravação não há falha a avisar, e a lista
  // que acabou de voltar do aparelho estava guardada.
  const [gravou, setGravou] = useState(true);

  // A lista que está no aparelho (a última gravada), para saber se a de lá
  // ficou velha enquanto o dono estava fora.
  const noAparelho = useRef(null);

  // `chave` nas dependências: quando o dono volta, a lista é gravada de novo.
  useEffect(() => {
    if (!atual.de) return;
    const donoAgora = donoDasEsperas(usuarioRef.current);
    if (donoAgora && chaveDasEsperas(donoAgora) === atual.de) {
      const ok = guardarEsperas(donoAgora, atual.esperas);
      noAparelho.current = ok ? atual.esperas : null;
      setGravou(ok);
      return;
    }
    // Sem o dono não grava. Se a lista não mudou, a do aparelho continua certa.
    if (noAparelho.current === atual.esperas) return;
    // A lista mudou: no aparelho fica só o que continua igual na tela.
    const tudo = deixarSoAsIguais(atual.dono, atual.esperas);
    noAparelho.current = tudo ? atual.esperas : null;
    setGravou(tudo);
  }, [atual.de, atual.dono, atual.esperas, chave]);

  const setEsperas = useCallback((valor) => {
    setEstado((s) => ({ ...s, esperas: typeof valor === "function" ? valor(s.esperas) : valor }));
  }, []);

  return {
    esperas: atual.esperas, setEsperas, volta: atual.volta, guardadas: Boolean(atual.de) && gravou, dono: atual.dono,
  };
}
