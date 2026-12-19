import { formatarReais } from "@/lib/dinheiro";
import "./ImportarCardapioLado.css";

/**
 * Um lado da comparação do cadastro de cardápio pelo Jarvas: o produto do PDF
 * (em destaque) ou o já cadastrado, com nome, preço e categoria (rodada 218),
 * e o aviso de desligado quando o cadastrado está fora do caixa e do delivery
 * (ajuste 1 da revisão).
 * @param {{ titulo: string, nome: string, preco: number, categoria: string, destaque?: boolean, desligado?: boolean }} props
 */
export default function ImportarCardapioLado({ titulo, nome, preco, categoria, destaque = false, desligado = false }) {
  return (
    <section className={`cardapio-lado${destaque ? " cardapio-lado--pdf" : ""}`} aria-label={titulo}>
      <div className="cardapio-lado__titulo">{titulo}</div>
      <div className="cardapio-lado__nome">{nome}</div>
      {desligado && <span className="cardapio-lado__desligado">Desligado</span>}
      <dl className="cardapio-lado__dados">
        <dt>Preço</dt>
        <dd>{formatarReais(preco)}</dd>
        <dt>Categoria</dt>
        <dd>{categoria || "Sem categoria"}</dd>
      </dl>
    </section>
  );
}
