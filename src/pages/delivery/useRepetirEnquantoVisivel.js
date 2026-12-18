// ──────────────────────────────────────────────────────────────────
// useRepetirEnquantoVisivel — roda uma ação de tempos em tempos, só com a
// aba à vista, e de novo assim que a pessoa volta para ela.
//
// É o que deixa a vitrine viva sem custar nada: o cardápio que o dono
// pausou, a loja que abriu e o status do pedido aparecem sozinhos. Com a aba
// escondida (celular no bolso, outra aba na frente) o relógio para, porque
// ninguém está olhando e cada consulta é uma ida ao banco. Quando a aba volta
// a aparecer, a ação roda na hora: quem volta depois de dez minutos não
// espera o próximo tique para ver o que mudou.
//
// A ação mais recente é sempre a que roda (fica numa ref), então quem chama
// pode passar uma função nova a cada render sem reiniciar o relógio.
// ──────────────────────────────────────────────────────────────────
import { useEffect, useRef } from "react";

function abaEscondida() {
  return typeof document !== "undefined" && document.visibilityState === "hidden";
}

/**
 * @param {() => void} acao o que fazer a cada volta do relógio
 * @param {number} intervaloMs de quanto em quanto tempo
 * @param {boolean} [ativo=true] desligado, não há relógio nem escuta
 */
export function useRepetirEnquantoVisivel(acao, intervaloMs, ativo = true) {
  const acaoRef = useRef(acao);
  useEffect(() => {
    acaoRef.current = acao;
  });

  useEffect(() => {
    if (!ativo) return undefined;
    let relogio = null;
    const ligar = () => {
      if (relogio === null) relogio = setInterval(() => acaoRef.current(), intervaloMs);
    };
    const desligar = () => {
      if (relogio !== null) {
        clearInterval(relogio);
        relogio = null;
      }
    };
    const aoMudarVisibilidade = () => {
      if (abaEscondida()) {
        desligar();
        return;
      }
      acaoRef.current();
      desligar();
      ligar();
    };

    if (!abaEscondida()) ligar();
    document.addEventListener("visibilitychange", aoMudarVisibilidade);
    return () => {
      desligar();
      document.removeEventListener("visibilitychange", aoMudarVisibilidade);
    };
  }, [ativo, intervaloMs]);
}

export default useRepetirEnquantoVisivel;
