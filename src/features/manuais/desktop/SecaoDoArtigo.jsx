import { LuLightbulb } from "react-icons/lu";
import TextoComRotulos from "./TextoComRotulos";
import "./SecaoDoArtigo.css";

/**
 * Uma seção do artigo: o subtítulo, os passos numerados (lista ordenada, o
 * número é a ordem de fazer) e, quando há, a dica num quadro de destaque.
 * @param {{ secao: { titulo: string, passos: string[], dica?: string } }} props
 */
export default function SecaoDoArtigo({ secao }) {
  return (
    <section className="manual-secao">
      <h2 className="manual-secao__titulo">
        <TextoComRotulos texto={secao.titulo} />
      </h2>
      <ol className="manual-secao__passos">
        {secao.passos.map((passo, i) => (
          <li key={i} className="manual-secao__passo">
            <TextoComRotulos texto={passo} />
          </li>
        ))}
      </ol>
      {secao.dica && (
        <div className="manual-secao__dica" role="note" aria-label="Dica">
          <LuLightbulb size={20} aria-hidden="true" className="manual-secao__dica-icone" />
          <div>
            <p className="manual-secao__dica-rotulo">Dica</p>
            <p className="manual-secao__dica-texto">
              <TextoComRotulos texto={secao.dica} />
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
