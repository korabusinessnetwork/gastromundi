/**
 * A gravação que não foi feita porque quem a pediu já saiu, e outra pessoa pode
 * estar nesta aba (rodada 235). Com o login dela, iria para o estabelecimento
 * dela. Vale para o que não tem operação na fila: quem pediu refaz ao voltar.
 *
 * @param {string} oQueNaoFoi começo da frase, sem ponto: "O produto não foi cadastrado"
 */
export const sessaoMudou = (oQueNaoFoi) => ({
  code: "sessao_mudou",
  message: `${oQueNaoFoi}, porque a sessão mudou. Entre de novo e tente outra vez.`,
});
