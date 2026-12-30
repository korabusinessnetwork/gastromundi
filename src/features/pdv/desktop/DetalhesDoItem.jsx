import { composicaoDoItem } from "@/features/comandas/regras/composicaoDoItem";
import MarcaDoPedidoDaMesa from "@/features/qrNaMesa/componentes/MarcaDoPedidoDaMesa";
import "./DetalhesDoItem.css";

/**
 * O que distingue duas linhas do mesmo produto já lançado: o que vai nele, a observação e a marca do
 * pedido da mesa. A comanda pode ter o Chope do cliente, "sem gelo", e o que a equipe pôs a mais
 * (rodada 340): em toda tela da Frente de Caixa em que se escolhe um dos dois, dá para ver qual é qual.
 */
export default function DetalhesDoItem({ item }) {
  const composicao = composicaoDoItem(item);
  return (
    <>
      {composicao && <div className="detalhes-do-item detalhes-do-item--composicao">↳ {composicao}</div>}
      {[item.obs ?? []].flat().filter(Boolean).map((obs, n) => (
        <div key={n} className="detalhes-do-item detalhes-do-item--obs">↳ {obs}</div>
      ))}
      <MarcaDoPedidoDaMesa item={item} />
    </>
  );
}
