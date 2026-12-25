import { useEffect, useRef, useState } from "react";
import { trazerParaATela } from "./trazerParaATela";

/** O tempo em que um segundo toque ainda é do toque dobrado. */
const TOQUE_DOBRADO_MS = 450;

/**
 * Marcar hoje fecha o delivery na hora, para todo mundo que está com o cardápio na mão.
 * Quem tocou sem querer no feriado em que a loja abre lê isso antes, e não depois.
 *
 * O toque dobrado não decide nada. A pergunta abre embaixo do botão tocado, e enquanto o
 * segundo toque pode estar a caminho a tela não anda: o foco vai para a resposta que não
 * muda nada, sem rolar. Só depois a tela leva até a pergunta, se ela ficou de fora, e o
 * Sim demora o mesmo tanto para responder, porque foi ele que pode ter vindo parar
 * debaixo do dedo.
 *
 * @param {object} props
 * @param {boolean} props.salvando
 * @param {() => void} props.onSim
 * @param {() => void} props.onNao
 */
export default function PerguntaFechaAgora({ salvando, onSim, onNao }) {
  const caixa = useRef(null);
  const nao = useRef(null);
  const [simResponde, setSimResponde] = useState(false);
  useEffect(() => {
    nao.current?.focus({ preventScroll: true });
    const levar = setTimeout(() => trazerParaATela(caixa.current), TOQUE_DOBRADO_MS);
    const responder = setTimeout(() => setSimResponde(true), 2 * TOQUE_DOBRADO_MS);
    return () => {
      clearTimeout(levar);
      clearTimeout(responder);
    };
  }, []);

  return (
    <div className="dias-fechados__pergunta dias-fechados__pergunta--agora" role="alert" ref={caixa}>
      <span>O delivery está aberto agora e vai fechar na hora. Marcar assim mesmo?</span>
      <div className="dias-fechados__acoes">
        <button type="button" className="dias-fechados__botao dias-fechados__botao--tirar" onClick={onSim} disabled={salvando || !simResponde}>
          Sim, marcar e fechar
        </button>
        <button type="button" className="dias-fechados__botao" onClick={onNao} disabled={salvando} ref={nao}>
          Não marcar
        </button>
      </div>
    </div>
  );
}
