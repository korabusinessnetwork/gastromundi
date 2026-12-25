import { LuMinus, LuPlus } from "react-icons/lu";
import "./QuantidadeDoItem.css";

/**
 * Pôr no pedido, com a quantidade ali mesmo (rodada 310). Sem nenhum, é um botão com a
 * palavra; com um ou mais, os três toques de sempre: menos, quantos, mais.
 *
 * `exemplo`: na prévia do dono, onde tocar não faz nada, é só o desenho.
 */
export default function QuantidadeDoItem({ nome, qtd, max, cheio = false, travado = false, exemplo = false, onMudar }) {
  if (exemplo) return <span className="qtd-item__adicionar" aria-hidden="true"><LuPlus /> Adicionar</span>;
  if (qtd === 0) {
    return (
      <button type="button" className="qtd-item__adicionar" onClick={() => onMudar(1)} disabled={travado || cheio} aria-label={`Adicionar ${nome} ao pedido`}>
        <LuPlus aria-hidden="true" /> {cheio ? "Pedido cheio" : "Adicionar"}
      </button>
    );
  }
  return (
    <span className="qtd-item">
      <button type="button" onClick={() => onMudar(qtd - 1)} disabled={travado} aria-label={`Menos um ${nome}`}><LuMinus aria-hidden="true" /></button>
      <span className="qtd-item__quantos" aria-live="polite">{qtd}</span>
      <button type="button" onClick={() => onMudar(qtd + 1)} disabled={travado || qtd >= max} aria-label={`Mais um ${nome}`}><LuPlus aria-hidden="true" /></button>
    </span>
  );
}
