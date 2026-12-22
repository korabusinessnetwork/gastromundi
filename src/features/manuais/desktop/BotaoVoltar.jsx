import { LuArrowLeft } from "react-icons/lu";
import "./BotaoVoltar.css";

/**
 * O voltar dos manuais: no canto de cima, à esquerda, como o "Voltar" da
 * Gestão, e com o destino escrito ("Voltar à Gestão", "Voltar aos manuais"),
 * para ninguém precisar adivinhar para onde ele leva.
 * @param {{ rotulo: string, onClick: () => void }} props
 */
export default function BotaoVoltar({ rotulo, onClick }) {
  return (
    <button type="button" className="manuais-voltar" onClick={onClick}>
      <LuArrowLeft size={16} aria-hidden="true" />
      {rotulo}
    </button>
  );
}
