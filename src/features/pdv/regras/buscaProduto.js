// Busca de produto da Frente de Caixa: pelo nome, sem ligar para acento nem
// maiúscula, ou pelo código de barras. Com busca, a categoria escolhida não
// filtra: quem digita "coca" quer a Coca esteja ela onde estiver.

export function normalizarBusca(texto) {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * @param {Array<{name?: string, codigo_barras?: string}>} produtos
 * @param {string} termo
 * @returns {Array} os produtos que casam, na ordem recebida
 */
export function filtrarPorBusca(produtos, termo) {
  const alvo = normalizarBusca(termo);
  if (!alvo) return produtos;
  const partes = alvo.split(/\s+/);
  return produtos.filter((p) => {
    if (p.codigo_barras && String(p.codigo_barras) === alvo) return true;
    const nome = normalizarBusca(p.name);
    return partes.every((parte) => nome.includes(parte));
  });
}

/**
 * O que o Enter da busca adiciona: o produto do código de barras exato (o
 * leitor digita o código e aperta Enter sozinho) ou o único resultado.
 * @returns {object|null}
 */
export function produtoDoEnter(produtos, termo) {
  const alvo = normalizarBusca(termo);
  if (!alvo) return null;
  const porCodigo = produtos.find((p) => p.codigo_barras && String(p.codigo_barras) === alvo);
  if (porCodigo) return porCodigo;
  const achados = filtrarPorBusca(produtos, termo);
  return achados.length === 1 ? achados[0] : null;
}
