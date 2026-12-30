import { LuCircleX, LuTag, LuTrash2 } from "react-icons/lu";
import { fraseDaMudanca } from "@/features/comandas/regras/pedidoConferido";
import "./AvisoDoCardapio.css";

/**
 * AvisoDoCardapio, o que mudou no cardápio com o pedido no celular, guardado (rodada 315)
 * ou aberto (rodada 316): cada item pelo nome, com o preço de antes e o de agora, ou por que
 * ele não pode ir. Com algo que não pode ir, o botão tira do pedido ali mesmo.
 *
 * Fica onde a decisão de mandar acontece, no lançamento e em cada pedido em espera, até o
 * motivo acabar. No carrinho o mesmo aviso vem na linha de cada item (`CarrinhoSheet`).
 *
 * Props:
 * - mudancas: o que `conferirPedido` achou
 * - onTirar: () => void, tira o que não pode ir
 * - deQual?: de qual pedido, para o nome do botão ("da Comanda 7")
 * - desligado?: com um envio em andamento
 */
export default function AvisoDoCardapio({ mudancas = [], onTirar, deQual, desligado = false }) {
  if (mudancas.length === 0) return null;
  const travam = mudancas.filter((m) => m.trava).length;
  const tirar = travam > 1 ? `Tirar os ${travam} do pedido` : "Tirar do pedido";
  return (
    <div className={`aviso-do-cardapio${travam > 0 ? " aviso-do-cardapio--trava" : ""}`}>
      <ul className="aviso-do-cardapio__lista">
        {mudancas.map((m) => (
          <li key={m.indice} className={`aviso-do-cardapio__item${m.trava ? " aviso-do-cardapio__item--trava" : ""}`}>
            {m.trava ? <LuCircleX aria-hidden="true" /> : <LuTag aria-hidden="true" />}
            <span>{fraseDaMudanca(m)}</span>
          </li>
        ))}
      </ul>
      {travam > 0 ? (
        <button
          type="button"
          className="aviso-do-cardapio__tirar"
          onClick={onTirar}
          disabled={desligado}
          aria-label={deQual ? `${tirar} ${deQual}` : undefined}
        >
          <LuTrash2 aria-hidden="true" />
          {tirar}
        </button>
      ) : null}
    </div>
  );
}
