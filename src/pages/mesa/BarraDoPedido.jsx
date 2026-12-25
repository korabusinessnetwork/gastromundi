import { LuChevronRight, LuClipboardCheck, LuClock, LuMessageCircle, LuShoppingBag, LuTriangleAlert } from "react-icons/lu";
import { formatarReais } from "@/lib/dinheiro";
import { textoDoPedido } from "@/features/qrNaMesa/regras/sacolaDaMesa";
import "./BarraDoPedido.css";

const ICONES = { enviado: LuClock, anotado: LuClipboardCheck, recusado: LuMessageCircle, venceu: LuTriangleAlert };

/**
 * A barra que leva ao pedido (rodada 310): quantos itens ele está montando e quanto dá, ou,
 * sem nada na mão, em que pé está o que ele já mandou. Sem um nem outro, não ocupa lugar.
 */
export default function BarraDoPedido({ pedido, onVer }) {
  const { quantos, total, pedidos } = pedido;
  const ultimo = pedidos[0];
  if (quantos === 0 && !ultimo) return null;
  const situacao = ultimo ? textoDoPedido(ultimo).titulo : "";
  const Icone = quantos > 0 ? LuShoppingBag : ICONES[ultimo.estado] ?? LuClock;
  return (
    <button type="button" className={`barra-pedido${quantos > 0 ? " barra-pedido--cheia" : ""}`} onClick={onVer}>
      <Icone aria-hidden="true" />
      <span className="barra-pedido__textos">
        <span className="barra-pedido__titulo">{quantos > 0 ? `Ver pedido (${quantos})` : situacao}</span>
        {quantos > 0 && situacao && <span className="barra-pedido__situacao">{situacao}</span>}
      </span>
      {quantos > 0 ? <span className="barra-pedido__total">{formatarReais(total)}</span> : <LuChevronRight aria-hidden="true" />}
    </button>
  );
}
