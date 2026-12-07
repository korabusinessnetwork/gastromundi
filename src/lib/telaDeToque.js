// A tela principal é de toque (dedo, não mouse)? Usado para não abrir o
// teclado do aparelho por cima do caixa e oferecer o teclado próprio.
// Fora do navegador, ou sem suporte, responde que não.
export function ehTelaDeToque() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(pointer: coarse)").matches === true;
}
