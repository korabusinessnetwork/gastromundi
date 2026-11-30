import "./CartaoNumero.css";

// Um número grande com o que ele quer dizer embaixo. `variacao` vem de
// regras/painel.js (pct e sentido); `rotuloComparacao` diz contra o quê.
export default function CartaoNumero({ rotulo, valor, apoio, variacao, rotuloComparacao, children }) {
  return (
    <div className="cartao-numero">
      <div className="cartao-numero__rotulo">{rotulo}</div>
      <div className="cartao-numero__valor">{valor}</div>
      {variacao ? (
        <div className="cartao-numero__apoio">
          {variacao.sentido === "igual"
            ? <>Igual {rotuloComparacao.replace(/^que /, "a ")}</>
            : <><span className={`cartao-numero__var cartao-numero__var--${variacao.sentido}`}>{variacao.pct}% a {variacao.sentido}</span> {rotuloComparacao}</>}
        </div>
      ) : apoio ? <div className="cartao-numero__apoio">{apoio}</div> : null}
      {children}
    </div>
  );
}
