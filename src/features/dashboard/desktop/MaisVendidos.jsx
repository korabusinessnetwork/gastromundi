import { formatarReais } from "@/lib/dinheiro";
import "./MaisVendidos.css";

// Os cinco produtos que mais faturaram no período.
export default function MaisVendidos({ produtos }) {
  const lista = (produtos ?? []).slice(0, 5);
  if (lista.length === 0) return <p className="mais-vendidos__vazio">Nenhum produto vendido no período.</p>;
  return (
    <ol className="mais-vendidos">
      {lista.map((p, i) => (
        <li key={`${p.produto_id}-${p.nome}`} className="mais-vendidos__item">
          <span className="mais-vendidos__pos">{i + 1}</span>
          <span className="mais-vendidos__nome" title={p.nome}>{p.nome}</span>
          <span className="mais-vendidos__qtd">{Number(p.unidades) || 0} un</span>
          <span className="mais-vendidos__valor">{formatarReais(p.receita)}</span>
        </li>
      ))}
    </ol>
  );
}
