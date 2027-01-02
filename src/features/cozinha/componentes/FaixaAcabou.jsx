import { LuCircleOff, LuUndo2 } from "react-icons/lu";
import { prazoDoAviso, quemAvisou } from "@/features/cardapio/regras/acabou";
import "./FaixaAcabou.css";

/**
 * Faixa "Acabou hoje": tudo o que está fora da venda por aviso da cozinha, com
 * quem avisou, a hora, até quando, e o Voltou num toque só. Sem nada fora, não
 * ocupa espaço nenhum.
 */
export default function FaixaAcabou({ produtos, salvandoId, onVoltou }) {
  if (produtos.length === 0) return null;
  return (
    <section className="faixa-acabou" aria-label="Acabou hoje">
      <div className="faixa-acabou__topo">
        <LuCircleOff aria-hidden="true" className="faixa-acabou__icone" />
        <h2 className="faixa-acabou__titulo">Acabou hoje</h2>
        <span className="faixa-acabou__contador">{produtos.length}</span>
        <span className="faixa-acabou__explica">Fora do caixa, do celular e do cardápio online</span>
      </div>
      <ul className="faixa-acabou__lista">
        {produtos.map((p) => (
          <li key={p.id} className="faixa-acabou__item">
            <div className="faixa-acabou__textos">
              <span className="faixa-acabou__nome">{p.name}</span>
              <span className="faixa-acabou__detalhe">{quemAvisou(p.acabou)}</span>
              <span className="faixa-acabou__detalhe">{prazoDoAviso(p.acabou)}</span>
            </div>
            <button
              type="button"
              className="faixa-acabou__voltou"
              aria-label={`Voltou, ${p.name}`}
              disabled={salvandoId !== null}
              onClick={() => onVoltou(p)}
            >
              <LuUndo2 aria-hidden="true" />
              {salvandoId === p.id ? "Salvando…" : "Voltou"}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
