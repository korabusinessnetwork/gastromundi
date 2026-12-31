import { LuCircleX, LuRefreshCw, LuTag, LuTrash2 } from "react-icons/lu";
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
 * Rodada 350: o item que precisa ser montado de novo tem o botão dele, embaixo da frase, que diz também a observação: dois
 * iguais só se distinguem por ela. O de tirar continua um só, para tudo o que não pode ir.
 *
 * Props:
 * - mudancas: o que `conferirPedido` achou
 * - onTirar: () => void, tira o que não pode ir
 * - onMontar: (mudanca) => void, monta de novo aquele item
 * - deQual?: de qual pedido, para o nome do botão ("da Comanda 7")
 * - desligado?: com um envio em andamento
 */
export default function AvisoDoCardapio({ mudancas = [], onTirar, onMontar, deQual, desligado = false }) {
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
            {m.montar && !m.montar.semBotao ? (
              <button
                type="button"
                className="aviso-do-cardapio__montar"
                onClick={() => onMontar(m)}
                disabled={desligado || !m.montar.pode}
                aria-label={`Montar de novo: ${m.nome}${deQual ? ` ${deQual}` : ""}`}
              >
                <LuRefreshCw aria-hidden="true" />
                Montar de novo
              </button>
            ) : null}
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
