import "./AvisoInternetVoltou.css";

/**
 * O PDV abriu com o que estava guardado neste aparelho, porque a internet do provedor
 * tinha caído, e agora ela voltou (rodada 235). A tela não é relida sozinha: a pessoa
 * pode estar cobrando, e a lista que chegasse apagaria o que ela acabou de lançar.
 */
export default function AvisoInternetVoltou({ aoRecarregar, aoDispensar }) {
  return (
    <div className="aviso-internet-voltou" role="status">
      <span className="aviso-internet-voltou__texto">
        A internet voltou. Recarregue para ver as vendas de hoje e o que mudou nos outros aparelhos.
      </span>
      <span className="aviso-internet-voltou__botoes">
        <button type="button" className="aviso-internet-voltou__botao" onClick={aoRecarregar}>
          Recarregar
        </button>
        <button type="button" className="aviso-internet-voltou__botao aviso-internet-voltou__botao--discreto" onClick={aoDispensar}>
          Agora não
        </button>
      </span>
    </div>
  );
}
