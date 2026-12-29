// Como a comanda aparece na tela, no log e no cupom: número puro vira
// "Comanda 7"; nome livre ("Mesa VIP", "Balcão") passa intacto.
//
// Estava escrito oito vezes (carrinho, grade, finalização, cancelamento,
// cozinha, impressão e celular). Refatoração 4.2: uma regra, um lugar.
export function fmtComanda(nome) {
  return /^\d+$/.test(String(nome ?? "").trim()) ? `Comanda ${nome}` : nome;
}

/**
 * A comanda no meio de uma frase, depois do artigo ("na ...", "a ..."): o número vira
 * "Comanda 12" e o nome livre, que `fmtComanda` devolve sem mudança, "comanda
 * Balcão". Sem isto a frase saía "lançado na Balcão" (ajuste da rodada 314).
 */
export function rotuloNaFrase(nome) {
  const rotulo = fmtComanda(nome);
  return rotulo === nome ? `comanda ${nome}` : rotulo;
}
