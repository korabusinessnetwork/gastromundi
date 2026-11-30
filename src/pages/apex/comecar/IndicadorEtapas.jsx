import { LuCheck } from "react-icons/lu";
import { ETAPAS, indiceDaEtapa } from "@/features/cadastro/regras/cadastro";

/**
 * Onde a pessoa está no cadastro: cinco passos numerados, os feitos com
 * visto, o atual destacado. No celular só o atual mostra o nome, para caber.
 */
export default function IndicadorEtapas({ etapa }) {
  const atual = indiceDaEtapa(etapa);
  return (
    <ol className="comecar-etapas" aria-label={`Passo ${atual + 1} de ${ETAPAS.length}`}>
      {ETAPAS.map((e, i) => {
        const estado = i < atual ? "feita" : i === atual ? "atual" : "proxima";
        return (
          <li
            key={e.id}
            className={`comecar-etapas__item comecar-etapas__item--${estado}`}
            aria-current={estado === "atual" ? "step" : undefined}
          >
            <span className="comecar-etapas__numero" aria-hidden="true">
              {estado === "feita" ? <LuCheck /> : i + 1}
            </span>
            <span className="comecar-etapas__rotulo">{e.rotulo}</span>
          </li>
        );
      })}
    </ol>
  );
}
