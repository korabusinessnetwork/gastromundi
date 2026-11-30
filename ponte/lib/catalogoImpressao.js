// O que a janela do Kora Printer precisa do cardápio para o dono escolher a
// área de cada categoria e de cada produto. Vem do catálogo que o caixa já
// manda para a Ponte (POST /snapshot), sem preço nem estoque.

function texto(v) {
  return typeof v === "string" ? v.trim() : "";
}

/**
 * @param {{products?: Array<{id?: unknown, name?: string, category?: string, active?: boolean}>} | null} snapshot
 * @returns {{categorias: string[], produtos: Array<{id: string, nome: string, categoria: string}>}}
 */
export function catalogoParaEditor(snapshot) {
  const lista = Array.isArray(snapshot?.products) ? snapshot.products : [];
  const categorias = new Map();
  const produtos = [];
  for (const p of lista) {
    if (!p || p.id === null || p.id === undefined || p.active === false) continue;
    const nome = texto(p.name);
    if (!nome) continue;
    const categoria = texto(p.category);
    if (categoria && !categorias.has(categoria.toLowerCase())) categorias.set(categoria.toLowerCase(), categoria);
    produtos.push({ id: String(p.id), nome, categoria });
  }
  const ordem = (a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" });
  return {
    categorias: [...categorias.values()].sort(ordem),
    produtos: produtos.sort((a, b) => ordem(a.nome, b.nome)),
  };
}

/** Os tipos de bloco do layout, só com o que a janela mostra. */
export function blocosParaEditor(tiposBloco) {
  const saida = {};
  for (const [tipo, def] of Object.entries(tiposBloco ?? {})) {
    saida[tipo] = {
      rotulo: String(def?.rotulo ?? tipo),
      ajuda: String(def?.ajuda ?? ""),
      temTexto: Array.isArray(def?.props) && def.props.includes("texto"),
      placeholder: String(def?.placeholder ?? ""),
    };
  }
  return saida;
}
