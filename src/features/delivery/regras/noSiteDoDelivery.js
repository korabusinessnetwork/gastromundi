// ──────────────────────────────────────────────────────────────────
// O que está de fato no cardápio online (rodada 291, QA de 24/12/2026, g9).
//
// O painel dizia "Está no cardápio online" olhando só a chave do site, e o
// cabeçalho contava toda linha de produto_delivery. O cliente via outra
// coisa: a vitrine (cardapio_publico) também tira o produto desabilitado no
// PDV, o que acabou na cozinha, o sem preço e o de uso interno, e tira o
// combo com produto ou subproduto desativado, fora do delivery ou que acabou.
//
// A verdade é a vitrine, lida do banco (dados/vitrineDoDelivery.js). Estas
// regras dizem POR QUE um item está fora, com as mesmas condições do banco:
//   • produto: cardapio_publico (20270307), p.active, NOT produto_acabou,
//     pd.disponivel, NOT categoria_interna, price > 0;
//   • combo: combo_indisponivel (20270307, e 20270510 com o combo de montar
//     sem opção), combo_acabou (20270302) e preco_total > 0.
// Quando a vitrine não pôde ser lida, o motivo calculado aqui decide.
//
// Ajuste da rodada 291:
//   • a loja que nunca salvou o delivery não tem linha em config_delivery, e
//     a cardapio_publico devolve NULL. O cartão dizia "Confira o cadastro e o
//     que acabou na cozinha", que estavam certos; agora diz o que põe o
//     cardápio no ar (segurança A-1);
//   • enquanto a vitrine é relida depois de uma mudança, ela é a de antes da
//     gravação: o item recém ligado não ganha o aviso geral por ela (revisão,
//     ponto 5). O motivo calculado pelo cadastro de agora continua valendo.
//
// Puras: testadas em noSiteDoDelivery.test.js.
// ──────────────────────────────────────────────────────────────────
import { ehCategoriaFixa } from "@/features/cardapio/regras/categoriasProduto";
import { grupoGaranteEscolha, motivoDoComboDeMontar } from "@/features/cardapio/regras/composicaoDoCombo";

const MOTIVO_GENERICO = "Fora do site agora. Confira o cadastro e o que acabou na cozinha.";
const SEM_PRECO = "Sem preço no cadastro, não aparece no site.";

/**
 * O aviso do cartão quando a loja nunca salvou a configuração do delivery. Diz
 * só o que acontece: o que fazer fica no cabeçalho, que sabe se a pessoa tem o
 * botão Abrir delivery ou precisa pedir a um gerente (integração da rodada 291).
 */
export const MOTIVO_SEM_CONFIGURACAO =
  "Fora do site: o cardápio online ainda não está no ar.";

// Onde o combo se edita: o menu diz "Cadastro Produtos", e Combos é uma aba
// dele (useSidebar e useProdutos). Ajuste da revisão da rodada 331 (A-2): as
// frases mandavam para um "Cadastro de Combos" que não existe no menu.
const NO_CADASTRO = "em Cadastro Produtos, aba Combos";

/**
 * O combo de montar que nem no cadastro garante alguma coisa ao cliente: o
 * vazio gravado antes da 20270413, o só com escolhas opcionais, o com a escolha
 * obrigatória sem opção (rodada 331, TD087).
 */
export const MOTIVO_COMBO_VAZIO =
  `Fora do site: o combo não tem produto nem escolha obrigatória com opções. Complete este combo ${NO_CADASTRO}.`;

const OPCOES_NA_FRASE = 3;

/** "A e B", "A, B e C", "A, B, C e mais 2". */
function juntarNomes(nomes) {
  if (nomes.length > OPCOES_NA_FRASE) return `${nomes.slice(0, OPCOES_NA_FRASE).join(", ")} e mais ${nomes.length - OPCOES_NA_FRASE}`;
  if (nomes.length === 1) return nomes[0];
  return `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;
}

/**
 * Os ids que a vitrine mostra, a partir da resposta de cardapio_publico.
 * NULL (loja sem configuração do delivery) é vitrine vazia com `semConfig`:
 * nada está no site, e o motivo é a falta da configuração.
 *
 * @param {{produtos?: Array<{produto_id: any}>, combos?: Array<{combo_id: any}>}|null} json
 * @returns {{ produtos: Set<string>, combos: Set<string>, semConfig: boolean }}
 */
export function idsDaVitrine(json) {
  const produtos = new Set();
  const combos = new Set();
  for (const p of Array.isArray(json?.produtos) ? json.produtos : []) {
    if (p?.produto_id != null) produtos.add(String(p.produto_id));
  }
  for (const c of Array.isArray(json?.combos) ? json.combos : []) {
    if (c?.combo_id != null) combos.add(String(c.combo_id));
  }
  return { produtos, combos, semConfig: json == null };
}

/**
 * Por que o produto do delivery não está no site, fora a chave dele. null
 * quando, pelo cadastro, ele está no ar.
 *
 * @param {{ produto?: {active?: boolean, acabou?: any, price?: number, category?: string}|null }} item
 *   linha de produto_delivery com o produto do catálogo
 * @returns {string|null}
 */
export function motivoProdutoForaDoSite(item) {
  const p = item?.produto;
  if (!p) return "Removido do PDV, fora do cardápio online.";
  if (p.active === false) return "Desabilitado no PDV, fora do cardápio online.";
  if (p.acabou) return "Acabou na cozinha, fora do cardápio online até voltar.";
  if (ehCategoriaFixa(p.category)) return "Categoria de uso interno, não aparece no site.";
  if (!(Number(p.price) > 0)) return SEM_PRECO;
  return null;
}

// A opção que a vitrine oferece numa escolha (montar_grupo_escolha_delivery,
// 20270302): o produto existe, está ligado no PDV, não acabou na cozinha e não
// tem a linha do delivery desligada (sem linha, serve).
function produtoServeDeOpcao(p, linhasPorProduto) {
  if (!p || p.active === false || p.acabou) return false;
  const linha = linhasPorProduto?.get(String(p.id));
  return !(linha && !linha.disponivel);
}

// A escolha tem alguma opção à venda no site agora. Na lista, a opção ligada
// na escolha; na categoria, um produto dela que não é de uso interno.
function escolhaTemOpcaoNoSite(grupo, produtosPorId, linhasPorProduto) {
  if (grupo?.origem === "categoria") {
    for (const p of produtosPorId?.values?.() ?? []) {
      if (p?.category === grupo.categoria && !ehCategoriaFixa(p.category) && produtoServeDeOpcao(p, linhasPorProduto)) return true;
    }
    return false;
  }
  const opcoes = Array.isArray(grupo?.grupo_escolha_itens) ? grupo.grupo_escolha_itens : [];
  return opcoes.some((op) => op?.ativo !== false && produtoServeDeOpcao(produtosPorId?.get(String(op?.produto_id)), linhasPorProduto));
}

// A categoria tem algum produto no cardápio (de uso interno não conta): a
// renomeada, ou a que nunca foi do cardápio, não tem.
function categoriaNoCardapio(categoria, produtosPorId) {
  for (const p of produtosPorId?.values?.() ?? []) {
    if (p?.category === categoria && !ehCategoriaFixa(p.category)) return true;
  }
  return false;
}

// Os nomes das opções que a escolha oferece pelo cadastro: na lista, as
// opções que ainda existem no catálogo (a desligada também, para religar); na
// categoria, os produtos dela no cardápio.
function nomesDasOpcoes(grupo, produtosPorId) {
  if (grupo.origem === "categoria") {
    return [...(produtosPorId?.values?.() ?? [])]
      .filter((p) => p?.category === grupo.categoria && !ehCategoriaFixa(p.category))
      .map((p) => p.name);
  }
  return grupo.itens.map((op) => produtosPorId?.get(String(op?.produto_id))?.name);
}

/**
 * Por que o combo de montar, que o cadastro garante, está sem opção no site
 * agora, e o que fazer (ajuste da revisão da rodada 331, A-2 e o menor da
 * categoria). `obrigatorias`: as escolhas que garantem pelo cadastro, nenhuma
 * com opção à venda agora.
 * 1. A categoria que não existe mais no cardápio (renomeada, por exemplo) não
 *    volta sozinha: diz isso primeiro, e que é escolher a categoria de novo.
 * 2. Com as opções à mão, cita até três e diz como voltar uma delas.
 * 3. Sem nenhuma opção no catálogo, todas saíram do cadastro.
 */
function motivoComboSemOpcaoAgora(obrigatorias, produtosPorId) {
  const sumidas = [...new Set(obrigatorias
    .filter((g) => g.origem === "categoria" && !categoriaNoCardapio(g.categoria, produtosPorId))
    .map((g) => g.categoria))];
  if (sumidas.length === 1) {
    return `Fora do site: a categoria ${sumidas[0]}, da escolha obrigatória, não existe mais no cardápio. Escolha a categoria de novo no combo, ${NO_CADASTRO}.`;
  }
  if (sumidas.length > 1) {
    return `Fora do site: as categorias ${juntarNomes(sumidas)}, das escolhas obrigatórias, não existem mais no cardápio. Escolha as categorias de novo no combo, ${NO_CADASTRO}.`;
  }
  const nomes = [...new Set(obrigatorias.flatMap((g) => nomesDasOpcoes(g, produtosPorId)).filter(Boolean))];
  if (nomes.length === 0) {
    return `Fora do site: as opções das escolhas obrigatórias saíram do cadastro. Escolha outras opções no combo, ${NO_CADASTRO}.`;
  }
  return `Fora do site: nenhuma opção das escolhas obrigatórias está à venda agora (${juntarNomes(nomes)}). `
    + `Coloque uma opção de volta no cardápio online, ou religue uma opção no combo, ${NO_CADASTRO}.`;
}

/**
 * Por que o combo não está no site, fora a chave dele. null quando, pela
 * composição, ele está no ar.
 *
 * @param {object} combo - linha de combos com item_principal_id,
 *   combo_produtos(produto_id), combo_subprodutos(subproduto_id, subprodutos(id, nome, ativo))
 *   e grupos_escolha(minimo, origem, categoria, grupo_escolha_itens(produto_id, ativo))
 * @param {Map<string, object>} produtosPorId - catálogo do PDV, pelo id em texto
 * @param {Map<string, {disponivel?: boolean}>} linhasPorProduto - produto_delivery, pelo produto_id em texto
 * @returns {string|null}
 */
export function motivoComboForaDoSite(combo, produtosPorId, linhasPorProduto) {
  if (!combo) return null;
  if (!(Number(combo.preco_total) > 0)) return SEM_PRECO;

  const ids = [];
  if (combo.item_principal_id != null) ids.push(String(combo.item_principal_id));
  for (const cp of Array.isArray(combo.combo_produtos) ? combo.combo_produtos : []) {
    if (cp?.produto_id != null && !ids.includes(String(cp.produto_id))) ids.push(String(cp.produto_id));
  }
  for (const id of ids) {
    const p = produtosPorId?.get(id);
    if (!p) return "Fora do site: um produto do combo foi removido do PDV.";
    const nome = p.name || "um produto do combo";
    if (p.active === false) return `Fora do site: ${nome} está desabilitado no PDV.`;
    // Como no banco: só a linha do delivery que existe e está desligada tira
    // o combo; produto sem linha no delivery não.
    const linha = linhasPorProduto?.get(id);
    if (linha && !linha.disponivel) return `Fora do site: ${nome} está fora do cardápio online.`;
    if (p.acabou) return `Fora do site: ${nome} acabou na cozinha.`;
  }

  for (const cs of Array.isArray(combo.combo_subprodutos) ? combo.combo_subprodutos : []) {
    const s = cs?.subprodutos;
    if (!s) return "Fora do site: um subproduto do combo foi excluído.";
    if (s.ativo === false) return `Fora do site: ${s.nome || "um subproduto do combo"} está desativado.`;
  }

  // O combo de montar sem opção (rodada 331): a regra de composicaoDoCombo,
  // primeiro pelo cadastro, depois pelo que está à venda agora. Sem as
  // escolhas na leitura, não há como saber, e nada é dito. As opções vão no
  // formato do app (`itens`), que a regra do salvar lê.
  if (!Array.isArray(combo.grupos_escolha)) return null;
  const grupos = combo.grupos_escolha.map((g) => ({ ...g, itens: Array.isArray(g?.grupo_escolha_itens) ? g.grupo_escolha_itens : [] }));
  const motivo = motivoDoComboDeMontar(combo, grupos, (g) => escolhaTemOpcaoNoSite(g, produtosPorId, linhasPorProduto));
  if (motivo === "cadastro") return MOTIVO_COMBO_VAZIO;
  if (motivo === "agora") return motivoComboSemOpcaoAgora(grupos.filter(grupoGaranteEscolha), produtosPorId);
  return null;
}

/**
 * O que o card mostra: se o item está no site e, quando a chave está ligada
 * mas ele não está, o aviso do porquê.
 *
 * A vitrine manda quando foi lida: na vitrine é no ar (o motivo daqui não
 * desmente o banco); fora dela é fora, com o motivo daqui ou um aviso geral.
 * Loja sem configuração: fora, com o aviso do que põe o cardápio no ar.
 * Vitrine sendo relida (`relendo`): o item fora dela e sem motivo pelo
 * cadastro fica sem o aviso geral até a resposta. Sem a vitrine, decide o
 * motivo daqui.
 *
 * @param {{ chave: boolean, motivo: string|null,
 *   vitrine: {produtos: Set<string>, combos: Set<string>, semConfig?: boolean, relendo?: boolean}|null,
 *   tipo: "produtos"|"combos", id: any }} args
 * @returns {{ noSite: boolean, aviso: string|null }}
 */
export function situacaoNoSite({ chave, motivo, vitrine, tipo, id }) {
  if (!chave) return { noSite: false, aviso: null };
  if (vitrine) {
    if (vitrine.semConfig) return { noSite: false, aviso: MOTIVO_SEM_CONFIGURACAO };
    if (vitrine[tipo]?.has(String(id))) return { noSite: true, aviso: null };
    if (motivo) return { noSite: false, aviso: motivo };
    if (vitrine.relendo) return { noSite: true, aviso: null };
    return { noSite: false, aviso: MOTIVO_GENERICO };
  }
  return motivo ? { noSite: false, aviso: motivo } : { noSite: true, aviso: null };
}

/**
 * Quantos itens o cliente vê no cardápio online: o que a vitrine mostra,
 * produtos e combos. Sem a vitrine, os produtos com a chave ligada e sem
 * motivo para estar fora (os combos ficam de fora dessa conta de reserva).
 *
 * @param {{ vitrine: {produtos: Set<string>, combos: Set<string>}|null, itens: Array<object> }} args
 * @returns {number}
 */
export function contarNoSite({ vitrine, itens }) {
  if (vitrine) return vitrine.produtos.size + vitrine.combos.size;
  return (Array.isArray(itens) ? itens : []).filter((it) => it?.disponivel && !motivoProdutoForaDoSite(it)).length;
}
