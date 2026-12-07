import { useEffect } from "react";

// Atalhos de teclado da Frente de Caixa, para quem usa teclado físico.
// O elemento marcado com data-atalho="F9" (ou "F2") recebe a tecla: campo
// ganha o foco, botão é tocado. Botão desligado não responde, então o atalho
// segue exatamente as mesmas regras do toque. Fica um elemento por tecla na
// tela de cada vez (o pedido e o pagamento não aparecem juntos).
export const TECLAS_DE_ATALHO = ["F2", "F9"];

export function useAtalhosDeTecla() {
  useEffect(() => {
    const aoApertar = (e) => {
      if (!TECLAS_DE_ATALHO.includes(e.key)) return;
      const alvo = document.querySelector(`[data-atalho="${e.key}"]`);
      if (!alvo) return;
      e.preventDefault();
      if (alvo.tagName === "INPUT" || alvo.tagName === "TEXTAREA") { alvo.focus(); return; }
      if (!alvo.disabled) alvo.click();
    };
    window.addEventListener("keydown", aoApertar);
    return () => window.removeEventListener("keydown", aoApertar);
  }, []);
}
