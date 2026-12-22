import { LuCircleOff } from "react-icons/lu";
import { acabouNoItem } from "@/features/cardapio/regras/acabou";
import "./RotuloAcabou.css";

/**
 * A ponta do item do pedido na cozinha: a pergunta "Acabou?", que diz que dá
 * para tocar, ou, quando o item já tem algo fora da venda, a resposta em
 * destaque. É o que muda à vista de quem acabou de avisar no meio da lista.
 */
export default function RotuloAcabou({ item, foraDaVenda }) {
  const acabou = acabouNoItem(item, foraDaVenda);
  if (!acabou) return <span className="rotulo-acabou">Acabou?</span>;
  return (
    <span className="rotulo-acabou rotulo-acabou--fora">
      <LuCircleOff aria-hidden="true" /> <span>{acabou}</span>
    </span>
  );
}
