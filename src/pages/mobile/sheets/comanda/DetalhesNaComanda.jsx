import MarcaDoPedidoDaMesa from "@/features/qrNaMesa/componentes/MarcaDoPedidoDaMesa";
import { fmtEscolhas } from "@/pages/mobile/fmt";
import "./DetalhesNaComanda.css";

/**
 * O que distingue duas linhas do mesmo produto na folha da comanda e na janela de excluir: a escolha, a
 * observação e a marca do pedido da mesa, como o carrinho as escreve. A comanda pode ter a linha do
 * cliente, com a alergia dele, e a do que a equipe pôs a mais (rodada 340).
 */
export default function DetalhesNaComanda({ item }) {
  const escolhas = fmtEscolhas(item);
  const obs = [item.obs ?? []].flat().filter(Boolean).join(", ");
  return (
    <>
      {escolhas && <span className="detalhes-na-comanda">{escolhas}</span>}
      {obs && <span className="detalhes-na-comanda">“{obs}”</span>}
      <MarcaDoPedidoDaMesa item={item} />
    </>
  );
}
