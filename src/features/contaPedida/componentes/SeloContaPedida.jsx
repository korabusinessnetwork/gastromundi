import { useEffect, useState } from "react";
import { LuReceipt } from "react-icons/lu";
import { itensDepoisDoPedido, quemPediu, tempoDaConta, textoItensDepois } from "@/features/contaPedida/regras/contaPedida";
import "./SeloContaPedida.css";

const ATUALIZAR_MS = 20_000;

/**
 * "Pediu a conta há 3 min", quem avisou e o que entrou depois, dentro do cartão
 * da comanda (computador e celular). O tempo anda sozinho, sem redesenhar a
 * grade inteira.
 */
export default function SeloContaPedida({ pedido, items }) {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const relogio = setInterval(() => setAgora(Date.now()), ATUALIZAR_MS);
    return () => clearInterval(relogio);
  }, []);
  const depois = itensDepoisDoPedido(items, pedido);

  return (
    <span className="selo-conta">
      <span className="selo-conta__tempo">
        <LuReceipt aria-hidden="true" />
        <span>{tempoDaConta(pedido, agora)}</span>
      </span>
      <span className="selo-conta__quem">{quemPediu(pedido, "avisou")}</span>
      {depois > 0 && <span className="selo-conta__depois">{textoItensDepois(depois)}</span>}
    </span>
  );
}
