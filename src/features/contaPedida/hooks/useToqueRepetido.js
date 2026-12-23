import { useLayoutEffect, useRef } from "react";

const TOQUE_REPETIDO_MS = 800;

/**
 * Diz se o que está debaixo do dedo acabou de trocar (rodada 252). O segundo
 * toque de um toque repetido cai no botão que tomou o lugar do primeiro: na
 * folha do celular, "Pedir a conta" vira "Cancelar"; na Frente de Caixa, a mesa
 * que sai da lista dá o lugar à seguinte.
 *
 * Quem usa é a tela que troca de botão, e não o botão: o que tomou o lugar é
 * outro componente, e não saberia da troca.
 *
 * @param {string|null|undefined} oQueEstaNaTela muda quando o botão muda de dono ou de sentido
 * @returns {() => boolean} para chamar no toque
 */
export function useToqueRepetido(oQueEstaNaTela) {
  const naTela = useRef(oQueEstaNaTela);
  const trocouEm = useRef(0);
  useLayoutEffect(() => {
    if (naTela.current === oQueEstaNaTela) return;
    naTela.current = oQueEstaNaTela;
    trocouEm.current = Date.now();
  }, [oQueEstaNaTela]);
  return () => {
    const passou = Date.now() - trocouEm.current;
    // Negativo: o relógio do aparelho foi acertado para trás depois da troca, e o
    // botão ficaria desligado, calado, até a hora passar de novo.
    return passou >= 0 && passou < TOQUE_REPETIDO_MS;
  };
}
