import { formatarReais } from "@/lib/dinheiro";
import { rotuloMetodo } from "@/utils/pagamentos";
import "./FormasPagamento.css";

// Quanto entrou em cada forma de pagamento, com a fatia de cada uma.
export default function FormasPagamento({ porMetodo, rotulos }) {
  const lista = (porMetodo ?? []).map((m) => ({ id: m.metodo, nome: rotuloMetodo(m.metodo, rotulos), total: Number(m.total) || 0 }))
    .filter((m) => m.total > 0).sort((a, b) => b.total - a.total);
  const soma = lista.reduce((s, m) => s + m.total, 0);
  if (lista.length === 0) return <p className="formas-pagamento__vazio">Nenhum pagamento no período.</p>;
  return (
    <ul className="formas-pagamento">
      {lista.map((m) => {
        const pct = soma > 0 ? (m.total / soma) * 100 : 0;
        return (
          <li key={m.id} className="formas-pagamento__item" title={`${m.nome}: ${formatarReais(m.total)}`}>
            <span className="formas-pagamento__nome">{m.nome}</span>
            <span className="formas-pagamento__trilho"><i style={{ "--fatia": `${pct.toFixed(1)}%` }} /></span>
            <span className="formas-pagamento__valor">{formatarReais(m.total)} <small>{Math.round(pct)}%</small></span>
          </li>
        );
      })}
    </ul>
  );
}
