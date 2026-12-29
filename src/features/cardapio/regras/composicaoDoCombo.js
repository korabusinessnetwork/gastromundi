// O que um combo precisa ter para ser salvo (rodada 296, g11 do QA de
// 24/12/2026). A tela e o banco (`salvar_combo`, migration 20270413) aceitam
// exatamente o mesmo: a regra roda sobre os mesmos argumentos que vão para o
// banco, e o banco levanta as mesmas frases (comboSoDeEscolhasSqlGuard cobra).
//
// Decisão da rodada (specs/combo-so-de-escolhas.md):
// - vale o combo que tem alguma coisa fixa: o produto principal, outro produto
//   ou um subproduto. Só o principal vale: é a promoção do produto ("Substituir
//   produto" com preço próprio), e o PDV, a vitrine, a baixa e a Cozinha já
//   tratam o combo pelo principal;
// - sem nada fixo, vale o combo só de escolhas (o cliente monta), desde que ao
//   menos uma escolha garanta que o cliente leva alguma coisa: mínimo 1 ou
//   mais, com opção para escolher. Só escolhas opcionais, ou escolha sem
//   opção, deixariam vender o combo vazio.

export const RECUSAS_DO_COMBO = Object.freeze({
  nome: "Informe o nome do combo.",
  substituirSemPrincipal: "Para substituir um produto, escolha o produto principal.",
  vazio: "O combo está vazio. Escolha o produto principal, adicione outro produto ou subproduto, ou crie uma escolha para o cliente.",
  escolhaObrigatoria: "No combo só de escolhas, ao menos uma escolha precisa ter opções e mínimo 1 ou mais, para o cliente sempre levar alguma coisa.",
  preco: "Informe o preço do combo.",
  // Segundo ajuste da rodada 296: o campo "preço para este combo" aceita "-5"
  // digitado, e o banco recusava pela constraint, sem dizer qual campo.
  precoItem: "Confira os preços dos itens: nenhum pode ser negativo.",
});

/**
 * Só o banco levanta: a aba aberta antes do deploy chama `salvar_combo` sem
 * os grupos e grava as escolhas depois, numa segunda chamada. Sem nada fixo
 * no combo, isso deixaria o combo salvo vazio até a segunda chamada chegar.
 */
export const RECUSA_ABA_ANTIGA =
  "Para salvar combo só de escolhas, recarregue a página. Se esta frase voltar, espere uns minutos: a atualização do sistema ainda está chegando.";

const TEM_LETRA = /\S/;

/**
 * O grupo garante que o cliente leva alguma coisa: pede ao menos uma escolha
 * e tem o que escolher (a lista com opção, ou a categoria escolhida).
 *
 * @param {object} grupo - no formato que vai para o banco (gruposParaGravar)
 */
export function grupoGaranteEscolha(grupo) {
  if (!grupo || !(Number(grupo.minimo) >= 1)) return false;
  if (grupo.origem === "categoria") return typeof grupo.categoria === "string" && TEM_LETRA.test(grupo.categoria);
  return Array.isArray(grupo.itens) && grupo.itens.length > 0;
}

/**
 * A frase da recusa, ou null quando o combo pode ser salvo. A ordem é a do
 * banco: nome, substituir sem principal, o que o combo tem, preço dos itens,
 * preço do combo. O preço dos itens vem antes porque o item negativo puxa o
 * total calculado para zero ou menos, e aí a frase do preço do combo
 * esconderia o item errado (guarda do SQL cobra a mesma ordem no banco).
 *
 * @param {object} args - os argumentos de `salvar_combo` (argumentosSalvarCombo)
 * @returns {string|null}
 */
export function recusaDoCombo(args) {
  if (!TEM_LETRA.test(String(args?.p_nome ?? ""))) return RECUSAS_DO_COMBO.nome;
  if (args.p_modo === "substituir" && args.p_item_principal_id == null) return RECUSAS_DO_COMBO.substituirSemPrincipal;
  const fixos = (args.p_item_principal_id != null ? 1 : 0)
    + (args.p_subprodutos?.length ?? 0)
    + (args.p_produtos?.length ?? 0);
  if (fixos === 0) {
    const grupos = Array.isArray(args.p_grupos) ? args.p_grupos : [];
    if (grupos.length === 0) return RECUSAS_DO_COMBO.vazio;
    if (!grupos.some(grupoGaranteEscolha)) return RECUSAS_DO_COMBO.escolhaObrigatoria;
  }
  const itens = [...(args.p_subprodutos ?? []), ...(args.p_produtos ?? [])];
  if (itens.some((it) => it?.preco_customizado != null && Number(it.preco_customizado) < 0)) return RECUSAS_DO_COMBO.precoItem;
  // Em centavos, como a coluna guarda (numeric(12,2)) e o banco confere
  // (round(p_preco_total, 2)): 0,004 viraria R$ 0,00 à venda.
  if (!(Math.round(Number(args.p_preco_total) * 100) > 0)) return RECUSAS_DO_COMBO.preco;
  return null;
}

/**
 * O combo tem alguma coisa fixa: o produto principal, outro produto ou um
 * subproduto (as linhas de `combo_produtos` e `combo_subprodutos` contam, como
 * no banco).
 *
 * @param {{item_principal_id?: any, combo_produtos?: any[], combo_subprodutos?: any[]}|null} combo
 */
export function comboTemAlgoFixo(combo) {
  return combo?.item_principal_id != null
    || (combo?.combo_produtos?.length ?? 0) > 0
    || (combo?.combo_subprodutos?.length ?? 0) > 0;
}

/**
 * O combo de montar que agora não tem o que vender (rodada 331, TD087): nada
 * fixo, e nenhuma escolha obrigatória com alguma opção à venda agora. É a
 * regra de `recusaDoCombo` com a disponibilidade de agora no lugar do
 * cadastro: as opções pausadas no dia, a categoria sem produto no cardápio, o
 * produto que era a única opção excluído e o combo vazio gravado antes da
 * 20270413 chegam aqui. O combo com algo fixo nunca entra nesta regra.
 *
 * Quem chama diz o que é opção à venda no seu canal: o banco usa a mesma regra
 * em `combo_indisponivel` (20270510), com as opções da vitrine; o painel do
 * delivery (`noSiteDoDelivery`) e o PDV (`ProductGrid`, com `resolverOpcoes`),
 * com as deles.
 *
 * @param {object|null} combo - linha de combos com item_principal_id, combo_produtos e combo_subprodutos
 * @param {Array<{minimo?: any}>} grupos - as escolhas do combo
 * @param {(grupo: object) => boolean} temOpcaoAgora - o grupo tem alguma opção à venda agora
 * @returns {boolean}
 */
export function comboDeMontarSemOpcao(combo, grupos, temOpcaoAgora) {
  if (!combo || comboTemAlgoFixo(combo)) return false;
  const lista = Array.isArray(grupos) ? grupos : [];
  return !lista.some((g) => Number(g?.minimo) >= 1 && temOpcaoAgora(g));
}

/**
 * As categorias das escolhas obrigatórias que não existem mais no canal
 * (renomeadas, por exemplo), sem repetir, na ordem das escolhas. Só a escolha
 * que garante pelo cadastro (`grupoGaranteEscolha`) e é pela categoria conta.
 *
 * @param {Array<object>} grupos - no formato do app
 * @param {(categoria: string) => boolean} categoriaExiste - quem chama diz o que é existir no canal dele
 * @returns {string[]}
 */
export function categoriasQueSumiram(grupos, categoriaExiste) {
  const lista = Array.isArray(grupos) ? grupos : [];
  return [...new Set(lista
    .filter((g) => g?.origem === "categoria" && grupoGaranteEscolha(g) && !categoriaExiste(g.categoria))
    .map((g) => g.categoria))];
}

/**
 * Por que o combo de montar não sai (ajuste da revisão da rodada 331):
 * - "cadastro": nem o cadastro garante alguma coisa ao cliente (o combo vazio
 *   gravado antes da 20270413, o só com escolhas opcionais, a escolha
 *   obrigatória sem opção nenhuma). Só quem edita o combo resolve;
 * - "categoria": o cadastro garante, nada está à venda agora, e a categoria de
 *   uma escolha obrigatória não existe mais no canal (renomeada). Ela não volta
 *   sozinha, então vem antes de "agora", como no painel do delivery: é escolher
 *   a categoria de novo no combo (integração das rodadas 330 a 336). Só com
 *   `categoriaExiste`; sem ele, fica "agora", como antes;
 * - "agora": o cadastro garante, mas nenhuma opção das escolhas obrigatórias
 *   está à venda agora;
 * - null: o combo sai (ou tem algo fixo e fica fora desta regra).
 *
 * Os grupos vêm no formato do app (`itens`, como `grupoGaranteEscolha` lê).
 *
 * @param {object|null} combo
 * @param {Array<object>} grupos
 * @param {(grupo: object) => boolean} temOpcaoAgora
 * @param {(categoria: string) => boolean} [categoriaExiste]
 * @returns {"cadastro"|"categoria"|"agora"|null}
 */
export function motivoDoComboDeMontar(combo, grupos, temOpcaoAgora, categoriaExiste) {
  if (comboDeMontarSemOpcao(combo, grupos, grupoGaranteEscolha)) return "cadastro";
  if (!comboDeMontarSemOpcao(combo, grupos, temOpcaoAgora)) return null;
  if (categoriaExiste && categoriasQueSumiram(grupos, categoriaExiste).length > 0) return "categoria";
  return "agora";
}

function contar(qtd, singular, plural) {
  return `${qtd} ${qtd === 1 ? singular : plural}`;
}

/**
 * A linha do combo na lista do Cadastro: o principal (ou que não tem) e o que
 * vem junto, contando as escolhas.
 *
 * @param {object} combo - linha de `combos` com combo_produtos, combo_subprodutos e grupos_escolha
 * @param {Record<string, {name: string}>} produtosPorId
 */
export function resumoDoCombo(combo, produtosPorId = {}) {
  const temPrincipal = combo?.item_principal_id != null;
  const partes = [temPrincipal ? (produtosPorId[combo.item_principal_id]?.name ?? "Produto removido") : "Sem produto principal"];
  const qtdProdutos = combo?.combo_produtos?.length ?? 0;
  const qtdSubprodutos = combo?.combo_subprodutos?.length ?? 0;
  const qtdEscolhas = combo?.grupos_escolha?.length ?? 0;
  if (qtdProdutos) partes.push(contar(qtdProdutos, "produto", "produtos"));
  if (qtdSubprodutos) partes.push(contar(qtdSubprodutos, "subproduto", "subprodutos"));
  if (qtdEscolhas) partes.push(contar(qtdEscolhas, "escolha", "escolhas"));
  if (partes.length === 1 && temPrincipal) partes.push("só o principal");
  return partes.join(" · ");
}
