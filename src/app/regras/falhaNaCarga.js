// O que não carregou na abertura do sistema (rodada 1.3 da revisão de
// 2026-12, D-13). Falta de internet fica de fora: ela já tem o modo sem
// internet e o aviso da rede. O resto vira um aviso na tela, em vez de só
// um erro no console e uma lista vazia que parece "não tem nada".

const NOMES = {
  usuarios: "a equipe",
  produtos: "o cardápio",
  comandas: "as comandas",
  vendas: "as vendas",
  fechamentos: "os fechamentos de caixa",
  configuracao: "as configurações",
  estoque: "o estoque",
  estabelecimento: "os dados do estabelecimento",
  grupos: "os grupos do cardápio",
  movimentos: "as sangrias e os suprimentos",
};

/**
 * @param {Record<string, unknown>} erros chave da parte para o erro (ou nulo)
 * @param {(erro: unknown) => boolean} ehErroDeRede
 * @returns {string[]}
 */
export function partesQueNaoCarregaram(erros, ehErroDeRede) {
  const nomes = [];
  for (const [parte, erro] of Object.entries(erros ?? {})) {
    if (!erro || ehErroDeRede(erro)) continue;
    const nome = NOMES[parte] ?? "parte dos dados";
    if (!nomes.includes(nome)) nomes.push(nome);
  }
  return nomes;
}
