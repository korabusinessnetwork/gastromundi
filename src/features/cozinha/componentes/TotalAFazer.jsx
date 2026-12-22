import { useState } from "react";
import { LuChevronDown, LuChevronUp, LuListChecks } from "react-icons/lu";
import "./TotalAFazer.css";

const numero = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });

/**
 * "Total a fazer" (rodada 251): quanto há de cada produto na fila e em preparo,
 * somando todas as comandas, o maior primeiro. É o que a cozinha pergunta em voz
 * alta, e nenhum cartão responde sozinho. Embaixo do produto com escolha, quantos
 * de cada. Sem nada para fazer, não ocupa espaço.
 *
 * `limite` é quantos produtos cabem antes de "Ver todos": a lista inteira não
 * pode empurrar a fila para fora da tela.
 */
export default function TotalAFazer({ total, limite }) {
  const [aberto, setAberto] = useState(false);
  if (total.length === 0) return null;
  const visiveis = aberto ? total : total.slice(0, limite);

  return (
    <section className="total-a-fazer" aria-label="Total a fazer">
      <div className="total-a-fazer__topo">
        <LuListChecks aria-hidden="true" className="total-a-fazer__icone" />
        <h2 className="total-a-fazer__titulo">Total a fazer</h2>
        <span className="total-a-fazer__explica">Na fila e em preparo, de todas as comandas</span>
        {total.length > limite && (
          <button type="button" className="total-a-fazer__mais" aria-expanded={aberto} onClick={() => setAberto((a) => !a)}>
            {aberto ? <LuChevronUp aria-hidden="true" /> : <LuChevronDown aria-hidden="true" />}
            {aberto ? "Ver menos" : `Ver todos (${total.length})`}
          </button>
        )}
      </div>
      <ul className="total-a-fazer__lista">
        {visiveis.map(({ chave, nome, qtd, detalhes }) => (
          <li key={chave} className="total-a-fazer__item">
            <span className="total-a-fazer__qtd">{numero.format(qtd)}</span>
            <span className="total-a-fazer__textos">
              <span className="total-a-fazer__nome">{nome}</span>
              {detalhes.map((d) => (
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
