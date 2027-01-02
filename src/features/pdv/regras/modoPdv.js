// Como o estabelecimento usa a Frente de Caixa (decisão 017: vem do tenant,
// nunca cravado no código).
//
// "salao": restaurante com mesa e garçom. A comanda pede a mesa e o botão
//          em destaque é Lançar pedido (vai para a cozinha).
// "balcao": padaria, lanchonete, loja. A mesa é opcional e o botão em
//          destaque é Finalizar comanda (cobra na hora).

export const MODO_PDV_PADRAO = "salao";
export const MODOS_PDV = ["salao", "balcao"];

/** Valor do banco para um modo conhecido; qualquer outra coisa vira o padrão. */
export function modoPdvValido(valor) {
  return MODOS_PDV.includes(valor) ? valor : MODO_PDV_PADRAO;
}

/**
 * O estabelecimento já respondeu como atende? Só a escolha gravada conta: o
 * padrão vale para operar, mas não é resposta (Primeiros passos, rodada 234).
 */
export function modoPdvFoiEscolhido(valor) {
  return MODOS_PDV.includes(valor);
}

/** Os modos como a tela os mostra, em Configurações e nos Primeiros passos. */
export const ATENDIMENTOS = [
  { id: "salao",  nome: "Salão, com mesa",  ajuda: "Pede a mesa ao abrir a comanda. Em destaque: Lançar pedido, que manda para a cozinha." },
  { id: "balcao", nome: "Balcão, sem mesa", ajuda: "A mesa é opcional. Em destaque: Finalizar comanda, que cobra na hora." },
];

export const PERCENTUAL_TAXA_PADRAO = 10;
export const PERCENTUAL_TAXA_MAXIMO = 30;

/**
 * Percentual da taxa de serviço do estabelecimento. Valor torto, negativo ou
 * acima do teto cai no padrão de 10%: cobrar errado do cliente é pior que
 * cobrar o costume.
 */
export function percentualTaxaValido(valor) {
  const n = Number(valor);
  if (!Number.isFinite(n) || n <= 0 || n > PERCENTUAL_TAXA_MAXIMO) return PERCENTUAL_TAXA_PADRAO;
  return Math.round(n * 100) / 100;
}

/** "10%", "12,5%": como o percentual aparece na tela. */
export function rotuloPercentual(valor) {
  return `${String(percentualTaxaValido(valor)).replace(".", ",")}%`;
}
