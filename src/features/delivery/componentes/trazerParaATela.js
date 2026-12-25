/**
 * Leva a tela até a peça, só o necessário: o que já está à vista não sai do lugar. A
 * folga que desconta o Salvar do rodapé do celular é o scroll-margin da própria peça,
 * em DiasFechados.css.
 * @param {HTMLElement|null} peca
 */
export function trazerParaATela(peca) {
  peca?.scrollIntoView?.({ block: "nearest" });
}

/** Algum pedaço da peça está na janela? */
export function estaNaTela(peca) {
  const r = peca?.getBoundingClientRect();
  return Boolean(r) && r.bottom > 0 && r.top < window.innerHeight;
}
