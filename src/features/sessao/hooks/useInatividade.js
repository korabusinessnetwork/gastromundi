import { useCallback, useEffect, useRef, useState } from "react";
import { useIdleTimer } from "@/utils/hooks";
import { anotarAtividade, esquecerAtividade, msDesdeOUltimoUso, IDLE_MS, AVISO_INATIVIDADE_MS } from "@/utils/session";

const EVENTOS = ["mousemove", "keydown", "click", "touchstart", "wheel", "scroll"];
// O mouse passa por aqui a cada movimento, e o localStorage não precisa saber de todos.
const ANOTAR_A_CADA_MS = 15_000;
// A hora do último uso é do relógio, que o aparelho acerta sozinho, e o cronômetro não
// o segue. Sem folga, uns milissegundos de diferença engoliam o aviso.
const FOLGA_MS = 2 * ANOTAR_A_CADA_MS;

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
  // O aviso está na tela? O cronômetro só o tira se foi ele que o pôs, e armado de
  // novo nos últimos segundos ele não sabe mais disso.
  const avisoDePe = useRef(false);
  const mostrarAviso = useCallback((visivel) => { avisoDePe.current = visivel; aoAvisar(visivel); }, [aoAvisar]);

  useEffect(() => {
    if (!ativo) return undefined;
    let anotadoEm = Date.now();
    anotarAtividade();
    const anotar = () => {
      if (avisoDePe.current) mostrarAviso(false);
      // `abs`: com o relógio acertado para trás, a conta ficaria negativa até alcançar.
      if (Math.abs(Date.now() - anotadoEm) < ANOTAR_A_CADA_MS) return;
      anotadoEm = Date.now();
      anotarAtividade();
    };
    EVENTOS.forEach((e) => window.addEventListener(e, anotar, true));
    // A aba fechada não está em uso. O F5 anota de novo ao abrir, e a página que volta
    // pelo histórico do navegador, sem abrir de novo, avisa pelo `pageshow`.
    window.addEventListener("pagehide", esquecerAtividade);
    window.addEventListener("pageshow", anotarAtividade);
    return () => {
      EVENTOS.forEach((e) => window.removeEventListener(e, anotar, true));
      window.removeEventListener("pagehide", esquecerAtividade);
      window.removeEventListener("pageshow", anotarAtividade);
    };
  }, [ativo, quem, mostrarAviso]);

  const vencer = useCallback(() => {
    const falta = IDLE_MS - msDesdeOUltimoUso();
    if (falta <= 0) { aoVencer(); return; }
    if (falta > FOLGA_MS) mostrarAviso(false);
    setPrazo({ ms: falta });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `prazo` entra para a função mudar, e o cronômetro ser armado de novo
  }, [prazo, aoVencer, mostrarAviso]);

  const avisar = useCallback((visivel) => {
    if (visivel && msDesdeOUltimoUso() < IDLE_MS - AVISO_INATIVIDADE_MS - FOLGA_MS) return;
    mostrarAviso(visivel);
  }, [mostrarAviso]);

  useIdleTimer(vencer, prazo.ms, ativo, avisar, AVISO_INATIVIDADE_MS);
}
