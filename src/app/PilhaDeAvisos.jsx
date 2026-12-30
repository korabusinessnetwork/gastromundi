import { useLayoutEffect, useRef, useState } from "react";
import { quantoAPilhaDesce } from "./regras/topoDaPilha";
import "./PilhaDeAvisos.css";

// Os avisos do alto que não são daqui: o pedido novo do delivery, e no celular o "Sem internet, lançar pelo Wi-Fi do
// caixa" e a frase do pedido da mesa que espera a pessoa ler.
const OUTROS_NO_ALTO = [".aviso-delivery > *", ".mobile-page__offline-pill", ".aviso-por-ler"].join(", ");
const caixas = (elementos) => [...elementos].map((el) => el.getBoundingClientRect());

/** Mede de novo quando um aviso entra ou sai e quando a janela muda de tamanho, no máximo uma vez por quadro. */
function useDescida(ativa, ref) {
  const [desce, setDesce] = useState(0);
  useLayoutEffect(() => {
    if (!ativa) { setDesce(0); return undefined; }
    let pedido = null;
    const medir = () => {
      pedido = null;
      if (ref.current) setDesce(quantoAPilhaDesce(caixas(ref.current.children), caixas(document.querySelectorAll(OUTROS_NO_ALTO))));
    };
    const medirDepois = () => { pedido ??= window.requestAnimationFrame(medir); };
    medir();
    const observador = typeof MutationObserver === "function" ? new MutationObserver(medirDepois) : null;
    observador?.observe(document.body, { childList: true, subtree: true, characterData: true });
    window.addEventListener("resize", medirDepois);
    return () => {
      observador?.disconnect();
      window.removeEventListener("resize", medirDepois);
      if (pedido !== null) window.cancelAnimationFrame(pedido);
    };
  }, [ativa, ref]);
  return desce;
}

/**
 * Os avisos do app inteiro que ficam no alto, um embaixo do outro (rodada 348). Cada um tinha o próprio lugar fixo, e no
 * celular os dois que guardam trabalho (a venda que não entrou no caixa e o pedido que não entrou na comanda) cairiam um
 * em cima do outro, e em cima da carga que falhou.
 *
 * @param {{ ativa: boolean, children: React.ReactNode }} props `ativa`: há algo guardado neste aparelho, e a pilha precisa
 *   fugir dos outros avisos do alto
 */
export default function PilhaDeAvisos({ ativa, children }) {
  const ref = useRef(null);
  const desce = useDescida(ativa, ref);
  return <div ref={ref} className="pilha-de-avisos" style={{ "--pilha-desce": desce > 0 ? `${desce}px` : undefined }}>{children}</div>;
}
