import { LuCircleAlert } from "react-icons/lu";
import "./AvisoPorLer.css";

/**
 * Uma frase sobre o pedido da mesa que fica no alto do celular, em qualquer aba, até a
 * pessoa tocar em Entendi. É para o que aconteceu sem ela tocar em nada, o pedido que saiu do
 * carrinho porque outro aparelho o lançou, e para o que o carrinho não mostra: tirado o item do
 * cliente, o que ela pôs a mais parece ele (rodada 340).
 */
export default function AvisoPorLer({ texto, onLi }) {
  return (
    <div className="aviso-por-ler" role="alert">
      <LuCircleAlert aria-hidden="true" />
      <span className="aviso-por-ler__texto">{texto}</span>
      <button type="button" className="aviso-por-ler__botao" onClick={onLi}>Entendi</button>
    </div>
  );
}
