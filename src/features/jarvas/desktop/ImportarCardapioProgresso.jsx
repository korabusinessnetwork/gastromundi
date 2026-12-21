import "./ImportarCardapioProgresso.css";

/**
 * A barra de progresso da leitura e da gravação do cardápio (rodada 218).
 * Com total, mostra a porcentagem; sem total, a barra corre sem número, para
 * a pessoa ver que o sistema está trabalhando.
 * @param {{ rotulo: string, feito?: number, total?: number }} props
 */
export default function ImportarCardapioProgresso({ rotulo, feito = 0, total = 0 }) {
  const comNumero = total > 0;
  const pct = comNumero ? Math.max(0, Math.min(100, Math.round((feito / total) * 100))) : 0;
  return (
    <div className="cardapio-progresso">
      <div className="cardapio-progresso__texto">
        {rotulo}…{comNumero ? ` ${pct}%` : ""}
      </div>
      <div
        className={`cardapio-progresso__trilho${comNumero ? "" : " cardapio-progresso__trilho--correndo"}`}
        role="progressbar"
        aria-label={rotulo}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={comNumero ? pct : undefined}
      >
        <div className="cardapio-progresso__barra" style={{ "--progresso": `${pct}%` }} />
      </div>
    </div>
  );
}
