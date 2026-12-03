import { LuCircleHelp } from "react-icons/lu";
import { tutorialFiscal } from "@/features/fiscal/regras/tutoriaisFiscais";
import "./TutorialFiscal.css";

/**
 * Passo a passo recolhido embaixo do campo, para quem não sabe onde achar a
 * Inscrição Estadual ou como gerar o CSC. Fechado não ocupa espaço; aberto,
 * lista os passos numerados e uma dica.
 */
export default function TutorialFiscal({ assunto, uf }) {
  const t = tutorialFiscal(assunto, uf);
  return (
    <details className="tutorial-fiscal">
      <summary className="tutorial-fiscal__titulo">
        <LuCircleHelp size={15} aria-hidden="true" /> {t.titulo}
      </summary>
      <ol className="tutorial-fiscal__passos">
        {t.passos.map((p) => <li key={p}>{p}</li>)}
      </ol>
      <p className="tutorial-fiscal__dica">{t.dica}</p>
    </details>
  );
}
