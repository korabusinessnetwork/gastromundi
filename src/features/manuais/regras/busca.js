/**
 * Busca dos manuais: sem acento, sem diferenciar maiúscula, em título, resumo,
 * título das seções, passos e dicas. Com mais de uma palavra, o artigo precisa
 * ter todas, em qualquer ordem: "caixa abrir" acha "Como abrir o caixa".
 */

/** Texto pronto para comparar: sem acento, minúsculo e com um espaço só entre as palavras. */
export function normalizarBusca(texto) {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function textoDoArtigo(artigo) {
  const partes = [artigo.titulo, artigo.resumo];
  for (const secao of artigo.secoes ?? []) {
    partes.push(secao.titulo, ...(secao.passos ?? []), secao.dica ?? "");
  }
  return normalizarBusca(partes.join(" "));
}

export function buscarManuais(lista, termo) {
  const palavras = normalizarBusca(termo).split(" ").filter(Boolean);
  if (palavras.length === 0) return lista;
  return lista.filter((artigo) => {
    const texto = textoDoArtigo(artigo);
    return palavras.every((palavra) => texto.includes(palavra));
  });
}
