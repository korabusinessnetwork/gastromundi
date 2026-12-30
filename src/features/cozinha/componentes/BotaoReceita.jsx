import { LuClipboardList } from "react-icons/lu";
import "./BotaoReceita.css";

/**
 * O botão da receita, ao lado do item do pedido (rodada 346). Fica fora do botão do
 * item de propósito: quem consulta a receita faz isso muitas vezes por dia, e não
 * pode passar perto do "Acabou, só hoje", que tira o prato da venda.
 */
export default function BotaoReceita({ item, onAbrir }) {
  return (
    <button type="button" className="botao-receita" onClick={() => onAbrir(item)} aria-label={`Receita de ${item.name}`}>
      <LuClipboardList aria-hidden="true" />
      <span>Receita</span>
    </button>
  );
}
