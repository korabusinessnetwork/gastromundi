import { formatarReais } from "@/lib/dinheiro";
import "./ComandasAntigas.css";

// As comandas abertas há mais tempo. Uma hora ou mais aparece em destaque.
export default function ComandasAntigas({ comandas }) {
  if (comandas.length === 0) return <p className="comandas-antigas__vazio">Nenhuma comanda aberta agora.</p>;
  return (
    <ul className="comandas-antigas">
      {comandas.map((c) => (
        <li key={c.id} className="comandas-antigas__item">
          <span className="comandas-antigas__nome">{c.rotulo}</span>
          <span className="comandas-antigas__valor">{formatarReais(c.total)}</span>
          <span className={`comandas-antigas__tempo comandas-antigas__tempo--${c.tempo.tom}`}>{c.tempo.label}</span>
        </li>
      ))}
    </ul>
  );
}
