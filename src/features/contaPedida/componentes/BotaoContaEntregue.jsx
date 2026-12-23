import { useState } from "react";
import { LuCheck } from "react-icons/lu";
import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";
import "./BotaoContaEntregue.css";

/**
 * "Conta entregue", colado no cartão da comanda que pediu a conta: tira o
 * destaque sem abrir nem fechar a comanda. Travado enquanto o banco responde.
 */
export default function BotaoContaEntregue({ comanda, onEntregar }) {
  const [ocupado, setOcupado] = useState(false);
  const entregar = async () => {
    setOcupado(true);
    try {
      await onEntregar(comanda);
    } finally {
      setOcupado(false);
    }
  };
  return (
    <button
      type="button"
      className="botao-conta-entregue"
      onClick={entregar}
      disabled={ocupado}
      aria-label={`Conta entregue, ${fmtComanda(comanda.comanda)}`}
    >
      <LuCheck aria-hidden="true" /> Conta entregue
    </button>
  );
}
