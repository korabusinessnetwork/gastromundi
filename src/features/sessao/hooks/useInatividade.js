import { useCallback, useEffect, useState } from "react";
import { useIdleTimer } from "@/utils/hooks";
import { anotarAtividade, msDesdeOUltimoUso, IDLE_MS, AVISO_INATIVIDADE_MS } from "@/utils/session";

const EVENTOS = ["mousemove", "keydown", "click", "touchstart", "wheel", "scroll"];
// O mouse passa por aqui a cada movimento, e o localStorage não precisa saber de todos.
const ANOTAR_A_CADA_MS = 15_000;

/**
 * Os 30 minutos sem ninguém usar o sistema, contados por conta e não por aba (segundo
 * ajuste da revisão da rodada 235).
 *
 * O cronômetro desta aba (`useIdleTimer`) continua o mesmo, e virou só o despertador:
 * quando toca, quem decide é a hora do último uso em qualquer aba. Se outra foi usada
 * há 10 minutos, ele é armado de novo para daqui a 20, e o aviso não aparece aqui.
 *
 * @param {string|number|null} quem - o usuário desta aba, ou null sem ninguém logado
 * @param {() => void} aoVencer - identidade estável, senão a contagem recomeça
 * @param {(visivel: boolean) => void} aoAvisar - idem
 */
export function useInatividade(quem, aoVencer, aoAvisar) {
  const ativo = quem !== null && quem !== undefined;
  // Objeto novo a cada vez: armar de novo com o mesmo prazo também tem de armar.
  const [prazo, setPrazo] = useState({ ms: IDLE_MS });

  useEffect(() => {
    if (!ativo) return undefined;
    let anotadoEm = Date.now();
    anotarAtividade();
    const anotar = () => {
      if (Date.now() - anotadoEm < ANOTAR_A_CADA_MS) return;
      anotadoEm = Date.now();
      anotarAtividade();
    };
    EVENTOS.forEach((e) => window.addEventListener(e, anotar, true));
    return () => EVENTOS.forEach((e) => window.removeEventListener(e, anotar, true));
  }, [ativo, quem]);

  const vencer = useCallback(() => {
    const falta = IDLE_MS - msDesdeOUltimoUso();
    if (falta <= 0) { aoVencer(); return; }
    aoAvisar(false);
    setPrazo({ ms: falta });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `prazo` entra para a função mudar, e o cronômetro ser armado de novo
  }, [prazo, aoVencer, aoAvisar]);

  const avisar = useCallback((visivel) => {
    if (visivel && msDesdeOUltimoUso() < IDLE_MS - AVISO_INATIVIDADE_MS) return;
    aoAvisar(visivel);
  }, [aoAvisar]);

  useIdleTimer(vencer, prazo.ms, ativo, avisar, AVISO_INATIVIDADE_MS);
}
