import { useState } from "react";
import { LuChevronDown, LuChevronUp, LuListChecks } from "react-icons/lu";
import "./TotalAFazer.css";

const numero = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });

/**
 * "Total a fazer" (rodada 251): quanto há de cada produto na fila e em preparo,
 * somando todas as comandas, o maior primeiro. É o que a cozinha pergunta em voz
 * alta, e nenhum cartão responde sozinho. Sem nada para fazer, não ocupa espaço.
 *
 * Fechado é uma linha por produto, no máximo `limite` deles: a lista não pode
 * empurrar a fila para fora da tela, por mais sabores que haja. Aberto mostra
 * todos os produtos e, embaixo de cada um, quantos de cada escolha.
 */
export default function TotalAFazer({ total, limite }) {
  const [aberto, setAberto] = useState(false);
  if (total.length === 0) return null;
  const faltaProduto = total.length > limite;
  const temEscolha = total.some(({ detalhes }) => detalhes.length > 0);

  return (
    <section className={`total-a-fazer${aberto ? " total-a-fazer--aberto" : ""}`} aria-label="Total a fazer">
      <div className="total-a-fazer__topo">
        <LuListChecks aria-hidden="true" className="total-a-fazer__icone" />
        <h2 className="total-a-fazer__titulo">Total a fazer</h2>
        <span className="total-a-fazer__explica">Na fila e em preparo, de todas as comandas</span>
        {(faltaProduto || temEscolha) && (
          <button type="button" className="total-a-fazer__mais" aria-expanded={aberto} onClick={() => setAberto((a) => !a)}>
            {aberto ? <LuChevronUp aria-hidden="true" /> : <LuChevronDown aria-hidden="true" />}
            {aberto ? "Ver menos" : faltaProduto ? `Ver todos (${total.length})` : "Ver escolhas"}
          </button>
        )}
      </div>
      <ul className="total-a-fazer__lista">
        {(aberto ? total : total.slice(0, limite)).map(({ chave, nome, qtd, detalhes }) => (
          <li key={chave} className="total-a-fazer__item">
            <span className="total-a-fazer__qtd">{numero.format(qtd)}</span>
            <span className="total-a-fazer__textos">
              <span className="total-a-fazer__nome">{nome}</span>
              {aberto && detalhes.map((d) => (
                <span key={d.texto} className="total-a-fazer__detalhe">
                  <b className="total-a-fazer__detalhe-qtd">{numero.format(d.qtd)}</b> {d.texto}
                </span>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
