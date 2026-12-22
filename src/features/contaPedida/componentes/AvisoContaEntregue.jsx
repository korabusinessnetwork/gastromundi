import { useEffect, useState } from "react";
import { LuCheck, LuUndo2 } from "react-icons/lu";
import { fmtComanda } from "@/features/comandas/regras/rotuloComanda";
import { useFuncaoEstavel } from "@/hooks/useFuncaoEstavel";
import { useToqueRepetido } from "@/features/contaPedida/hooks/useToqueRepetido";
import "./AvisoContaEntregue.css";

const TEMPO_PARA_DESFAZER_MS = 8_000;

/**
 * "Conta entregue, Comanda 7." com Desfazer (ajuste 1 da revisão da rodada 252).
 * No computador não há outro jeito de trazer de volta a mesa que saiu da lista
 * por engano, e ela ficaria esperando sem ninguém saber.
 *
 * Fica montado o tempo todo. Sem `comanda`, não há o que desfazer: nada aparece
 * e `onSumir` esquece a anterior.
 */
export default function AvisoContaEntregue({ comanda, onDesfazer, onSumir }) {
  const [ocupado, setOcupado] = useState(false);
  const id = comanda?.id ?? null;
  const acabouDeAparecer = useToqueRepetido(id);
  const sumir = useFuncaoEstavel(onSumir);
  useEffect(() => {
    if (ocupado) return undefined;
    if (!id) { sumir(); return undefined; }
    const relogio = setTimeout(sumir, TEMPO_PARA_DESFAZER_MS);
    return () => clearTimeout(relogio);
  }, [id, ocupado, sumir]);

  if (!comanda) return null;

  const desfazer = async () => {
    if (acabouDeAparecer()) return;
    setOcupado(true);
    try {
      await onDesfazer(comanda);
    } finally {
      setOcupado(false);
    }
  };
  const nome = fmtComanda(comanda.comanda);
  return (
    <div className="aviso-conta-entregue" role="status">
      <LuCheck aria-hidden="true" />
      <span className="aviso-conta-entregue__texto">Conta entregue, {nome}.</span>
      <button
        type="button"
        className="aviso-conta-entregue__desfazer"
        onClick={desfazer}
        disabled={ocupado}
        aria-label={`Desfazer a entrega da conta, ${nome}`}
      >
        <LuUndo2 aria-hidden="true" /> Desfazer
      </button>
    </div>
  );
}
