// Tipo da categoria no Radar de oportunidades (comida, bebida, café,
// sobremesa). O tipo é escolhido quando a categoria nasce, para o Radar
// reconhecer os produtos dela sem depender de uma configuração à parte.

import { ehCategoriaFixa } from "./categoriasProduto";
import { CAT_SEM_CATEGORIA } from "./produto";

/** Valor da opção "Outro": a categoria não entra em nenhum grupo do Radar. */
export const TIPO_OUTRO = "outro";

const ROTULOS = { comida: "Comida", bebida: "Bebida", cafe: "Café", sobremesa: "Sobremesa" };
const ORDEM = Object.keys(ROTULOS);

function rotulo(nome) {
  const n = String(nome ?? "").trim();
  return ROTULOS[n] ?? (n.charAt(0).toUpperCase() + n.slice(1));
}

/**
 * Opções para escolher o tipo, a partir dos grupos do estabelecimento.
 * @param {Array<{id:number, nome:string}>} grupos
 * @returns {Array<{valor:string, rotulo:string}>}
 */
export function opcoesTipoRadar(grupos) {
  const lista = (Array.isArray(grupos) ? grupos : []).filter((g) => g && g.nome);
  const posicao = (g) => { const i = ORDEM.indexOf(g.nome); return i === -1 ? ORDEM.length : i; };
  const ordenados = [...lista].sort((a, b) => posicao(a) - posicao(b));
  return [...ordenados.map((g) => ({ valor: String(g.id), rotulo: rotulo(g.nome) })), { valor: TIPO_OUTRO, rotulo: "Outro" }];
}

/** Categorias de sistema e "Sem Categoria" não entram no Radar. */
export function precisaTipoRadar(categoria) {
  const c = String(categoria ?? "").trim();
  if (!c) return false;
  return !ehCategoriaFixa(c) && c !== CAT_SEM_CATEGORIA;
}
