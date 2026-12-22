import { useOffline } from "./OfflineContext";
import { emitirEvento } from "@/features/jarvas/dados/jarvas";
import { logAction } from "@/features/auditoria/dados/logger";
import { reportarFalha as relatarFalha, reportarInconsistencia as relatarInconsistencia } from "@/lib/observabilidade";

/**
 * Os registros dos provedores que esperam o banco responder (rodada 235).
 *
 * Quando a resposta chega, outro estabelecimento já pode ter entrado nesta aba:
 * o evento do Jarvas e a atividade iriam com o login dele, e a falha subiria com
 * a etiqueta dele no registro de erros. Com outro estabelecimento aqui, o evento
 * e a atividade não são gravados, e a falha sobe com a etiqueta de quem é.
 */
export function useRegistrosDaqui() {
  const { aindaNesteEstabelecimento, estabelecimentoDaqui } = useOffline();
  const comAEtiquetaDeQuemE = (relatar) => (oQue, contexto) => (aindaNesteEstabelecimento()
    ? relatar(oQue, contexto)
    : relatar(oQue, contexto, estabelecimentoDaqui()));
  return {
    registrarEvento: (...dados) => { if (aindaNesteEstabelecimento()) emitirEvento(...dados); },
    registrarAtividade: (...dados) => { if (aindaNesteEstabelecimento()) logAction(...dados); },
    reportarFalha: comAEtiquetaDeQuemE(relatarFalha),
    reportarInconsistencia: comAEtiquetaDeQuemE(relatarInconsistencia),
  };
}
