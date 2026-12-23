/**
 * Ritmo de leitura em português de quem lê com atenção, para aprender: 200
 * palavras por minuto. O "N min de leitura" do cartão sai daqui.
 */
export const PALAVRAS_POR_MINUTO = 200;

const contarPalavras = (texto) => String(texto ?? "").split(/\s+/).filter(Boolean).length;

/** Minutos de leitura do artigo inteiro, arredondado para cima e nunca zero. */
export function minutosDeLeitura(artigo) {
  let palavras = contarPalavras(artigo.titulo) + contarPalavras(artigo.resumo);
  for (const secao of artigo.secoes ?? []) {
    palavras += contarPalavras(secao.titulo) + contarPalavras(secao.dica);
    for (const passo of secao.passos ?? []) palavras += contarPalavras(passo);
  }
  return Math.max(1, Math.ceil(palavras / PALAVRAS_POR_MINUTO));
}

/**
 * Separa os rótulos de tela (o nome do botão, da aba ou do campo, escrito
 * entre aspas curvas “assim”) do resto do texto, para a tela destacá-los.
 * Aspas sem fechar ou vazias ficam como texto comum.
 * @returns {{ tipo: "texto" | "rotulo", valor: string }[]}
 */
export function partesComRotulos(texto) {
  const partes = [];
  const rotulo = /“([^“”]+)”/g;
  let desde = 0;
  for (const achado of texto.matchAll(rotulo)) {
    if (achado.index > desde) partes.push({ tipo: "texto", valor: texto.slice(desde, achado.index) });
    partes.push({ tipo: "rotulo", valor: achado[1] });
    desde = achado.index + achado[0].length;
  }
  if (desde < texto.length) partes.push({ tipo: "texto", valor: texto.slice(desde) });
  return partes;
}
