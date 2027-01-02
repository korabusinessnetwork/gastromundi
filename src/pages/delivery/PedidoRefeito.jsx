// ──────────────────────────────────────────────────────────────────
// PedidoRefeito: o que a sacola conta sobre o "Pedir de novo" que acabou de
// acontecer (rodada 232). Fica no alto da sacola, antes dos itens:
//
//  · o que entrou veio com o preço de hoje, não com o do pedido antigo;
//  · o que não está disponível hoje é dito pelo nome e não trava o resto;
//  · o item que mudou espera aqui, com o motivo escrito e o botão que abre o
//    produto já preenchido. Ele não está na sacola ainda, e a pessoa pode
//    deixá-lo de fora.
// ──────────────────────────────────────────────────────────────────
import "./PedidoRefeito.css";

/**
 * @param {object} props
 * @param {{entrou: boolean, fora: string[], revisar: Array}} props.refeito
 * @param {(item: object) => void} props.onConferir
 * @param {(item: object) => void} props.onDeixarDeFora
 */
export default function PedidoRefeito({ refeito, onConferir, onDeixarDeFora }) {
  const { entrou, fora, revisar } = refeito;
  return (
    <div className="pedido-refeito">
      {entrou && (
        <p className="pedido-refeito__linha">Pedido refeito com os preços de hoje. Confira antes de seguir.</p>
      )}

      {fora.length > 0 && (
        <p className="pedido-refeito__linha pedido-refeito__linha--fora">
          {fora.length === 1 ? "Não está disponível hoje e ficou de fora: " : "Não estão disponíveis hoje e ficaram de fora: "}
          <strong>{fora.join(", ")}</strong>
        </p>
      )}

      {revisar.length > 0 && (
        <div className="pedido-refeito__pendentes">
          <p className="pedido-refeito__titulo">Falta conferir, ainda não está na sacola</p>
          {revisar.map((item) => (
            <div className="pedido-refeito__item" key={item.chave}>
              <p className="pedido-refeito__nome">{item.qtd > 1 ? `${item.qtd}x ${item.nome}` : item.nome}</p>
              <p className="pedido-refeito__recado">{item.recado}</p>
              <div className="pedido-refeito__acoes">
                <button
                  type="button"
                  className="pedido-refeito__conferir"
                  onClick={() => onConferir(item)}
                  aria-label={`Conferir ${item.nome}`}
                >
                  Conferir
                </button>
                <button
                  type="button"
                  className="pedido-refeito__deixar"
                  onClick={() => onDeixarDeFora(item)}
                  aria-label={`Deixar ${item.nome} de fora`}
                >
                  Deixar de fora
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
