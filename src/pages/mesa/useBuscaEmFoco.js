import { useCallback, useEffect, useRef, useState } from "react";

// Ao tocar num botão, o campo perde o foco no começo do toque e o clique só vem no fim. Se
// a página voltasse ao tamanho normal entre os dois, o botão sairia de debaixo do dedo e o
// clique se perderia calado: o cliente acharia que chamou o garçom.
const ATE_O_TOQUE_TERMINAR_MS = 300;

/**
 * A pessoa está escrevendo na busca? `[buscando, avisarFoco]`: a página se aperta com o
 * foco, na hora, e só volta depois que o toque que o tirou terminou. Quem já recebeu o
 * clique diz `jaTerminou` e a página volta na hora: a categoria tocada rola até o começo
 * dela, e a conta tem de ser feita com os produtos no tamanho em que vão ficar.
 */
export function useBuscaEmFoco() {
  const [buscando, setBuscando] = useState(false);
  const relogio = useRef(null);
  const avisarFoco = useCallback((emFoco, { jaTerminou = false } = {}) => {
    clearTimeout(relogio.current);
    if (emFoco || jaTerminou) setBuscando(emFoco);
    else relogio.current = setTimeout(() => setBuscando(false), ATE_O_TOQUE_TERMINAR_MS);
  }, []);
  useEffect(() => () => clearTimeout(relogio.current), []);
  return [buscando, avisarFoco];
}
