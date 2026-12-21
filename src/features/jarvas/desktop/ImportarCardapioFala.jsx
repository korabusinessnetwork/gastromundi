import { LuSparkles } from "react-icons/lu";
import "./ImportarCardapioFala.css";

/**
 * Uma fala do Jarvas na conversa do cadastro de cardápio (rodada 218): o
 * ícone do Jarvas e o texto, no mesmo lugar em todas as etapas.
 * @param {{ children: import("react").ReactNode }} props
 */
export default function ImportarCardapioFala({ children }) {
  return (
    <div className="cardapio-fala">
      <span className="cardapio-fala__icone" aria-hidden="true"><LuSparkles size={16} /></span>
      <p className="cardapio-fala__texto">{children}</p>
    </div>
  );
}
