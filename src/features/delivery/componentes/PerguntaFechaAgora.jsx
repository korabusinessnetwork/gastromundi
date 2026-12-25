/**
 * Marcar hoje fecha o delivery na hora, para todo mundo que está com o cardápio na mão.
 * Quem tocou sem querer no feriado em que a loja abre lê isso antes, e não depois.
 *
 * Aparece embaixo do botão tocado, que não sai do lugar: o toque dobrado não cai no sim.
 * O foco vai para a resposta que não muda nada, e leva a tela até ela.
 *
 * @param {object} props
 * @param {boolean} props.salvando
 * @param {() => void} props.onSim
 * @param {() => void} props.onNao
 */
export default function PerguntaFechaAgora({ salvando, onSim, onNao }) {
  return (
    <div className="dias-fechados__pergunta dias-fechados__pergunta--agora" role="alert">
      <span>O delivery está aberto agora e vai fechar na hora. Marcar assim mesmo?</span>
      <div className="dias-fechados__acoes">
        <button type="button" className="dias-fechados__botao dias-fechados__botao--tirar" onClick={onSim} disabled={salvando}>
          Sim, marcar e fechar
        </button>
        <button type="button" className="dias-fechados__botao" onClick={onNao} disabled={salvando} autoFocus>
          Não marcar
        </button>
      </div>
    </div>
  );
}
