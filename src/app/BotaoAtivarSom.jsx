import { LuVolumeX } from "react-icons/lu";
import "./AvisoPedidosDelivery.css";

/**
 * O navegador só toca som depois que alguém tocou na página. Em vez de o balcão
 * ficar mudo calado, este botão aparece por cima da tela. Qualquer toque já
 * libera; o botão é o caminho óbvio.
 */
export default function BotaoAtivarSom({ onAtivar }) {
  return (
    <button type="button" className="aviso-delivery__som" onClick={onAtivar}>
      <LuVolumeX className="aviso-delivery__icone" aria-hidden="true" />
      <span className="aviso-delivery__textos">
        <span className="aviso-delivery__titulo">Ativar som dos pedidos</span>
        <span className="aviso-delivery__detalhe">O navegador deixa o som mudo até alguém tocar na tela.</span>
      </span>
    </button>
  );
}
