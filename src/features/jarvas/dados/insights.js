// Tempo real dos insights do Jarvas (ADR-015, tarefa 1.4). O postgres_changes
// respeita a RLS: cada operador só recebe os insights que já poderia ver.
// Requer Realtime habilitado na tabela `jarvas_insights`.

import { assinarMudancas } from "@/lib/dados/tempoReal";

/**
 * Assina inserções e atualizações de insights. Devolve a função que cancela
 * a assinatura, para o `useEffect` chamar na desmontagem.
 */
export function assinarInsightsJarvas({ aoInserir, aoAtualizar }) {
  return assinarMudancas("jarvas-insights-realtime", { table: "jarvas_insights" }, (payload) => {
    if (payload.eventType === "INSERT") aoInserir(payload.new);
    else if (payload.eventType === "UPDATE") aoAtualizar(payload.new);
  });
}
