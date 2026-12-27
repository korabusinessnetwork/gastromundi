import { useEffect, useRef, useState } from "react";

/** O tempo em que um segundo toque ainda é do toque dobrado. */
export const TOQUE_DOBRADO_MS = 450;

/**
 * O segundo toque do mesmo gesto cai no que o primeiro pôs debaixo do dedo. Onde um toque
 * já grava, sem pergunta, ele gravaria o que ninguém pediu.
 *
 * São duas esperas do mesmo tamanho:
 * - `assentando`: enquanto salva, e mais um pouco depois que a resposta mudou os botões de
 *   lugar. É para apagar os botões, e conta da mudança, porque a rede pode demorar mais
 *   que o gesto inteiro.
 * - `dobrado`: depois de qualquer outro toque do cartão, que também muda a tela de lugar
 *   (uma pergunta que fecha, a rolagem até a lista). Aqui nada se apaga, porque nada está
 *   sendo salvo: o segundo toque só não vale.
 *
 * O toque que não valeu não recomeça a conta, para quem insiste ser atendido.
 *
 * @param {boolean} salvando
 * @returns {{assentando: boolean, anotar: (e: object) => void, dobrado: (e: object) => boolean}}
 *   `anotar` vai no onClick do cartão inteiro; `dobrado`, no do botão que grava num toque
 */
export function useToqueDobrado(salvando) {
  const [assentando, setAssentando] = useState(false);
  if (salvando && !assentando) setAssentando(true);
  useEffect(() => {
    if (salvando || !assentando) return undefined;
    const responder = setTimeout(() => setAssentando(false), TOQUE_DOBRADO_MS);
    return () => clearTimeout(responder);
  }, [salvando, assentando]);

  const ultimo = useRef(-Infinity);
  return {
    assentando,
    anotar: (e) => {
      if (!e.defaultPrevented) ultimo.current = e.timeStamp;
    },
    dobrado: (e) => {
      const mesmoGesto = e.timeStamp - ultimo.current < TOQUE_DOBRADO_MS;
      if (mesmoGesto) e.preventDefault();
      return mesmoGesto;
    },
  };
}
