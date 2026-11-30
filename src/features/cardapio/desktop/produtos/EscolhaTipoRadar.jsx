import { useId } from "react";
import "./EscolhaTipoRadar.css";

// Escolha do tipo da categoria (Comida, Bebida, Café, Sobremesa, Outro). É o
// que faz o Radar de oportunidades reconhecer os produtos dela.
export default function EscolhaTipoRadar({ opcoes, valor, onEscolher, desabilitado = false, titulo = "Tipo da categoria" }) {
  const idTitulo = useId();
  return (
    <div className="escolha-tipo-radar">
      <div className="escolha-tipo-radar__titulo" id={idTitulo}>{titulo}</div>
      <div className="escolha-tipo-radar__opcoes" role="radiogroup" aria-labelledby={idTitulo}>
        {opcoes.map((o) => {
          const ativo = valor === o.valor;
          return (
            <button
              key={o.valor}
              type="button"
              role="radio"
              aria-checked={ativo}
              disabled={desabilitado}
              onClick={() => onEscolher(o.valor)}
              className={`escolha-tipo-radar__opcao${ativo ? " escolha-tipo-radar__opcao--ativa" : ""}`}
            >
              {o.rotulo}
            </button>
          );
        })}
      </div>
      <div className="escolha-tipo-radar__ajuda">Usado pelo Radar de oportunidades para sugerir bebida, café ou sobremesa ao garçom.</div>
    </div>
  );
}
