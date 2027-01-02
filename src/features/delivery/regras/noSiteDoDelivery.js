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
import { categoriasQueSumiram, grupoGaranteEscolha, motivoDoComboDeMontar } from "@/features/cardapio/regras/composicaoDoCombo";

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

// A categoria existe para o site: a de uso interno (Insumo, Produção) existe
// sempre, mesmo sem produto; as outras, com algum produto nela. A renomeada,
// ou a que nunca foi do cardápio, não existe. A de uso interno existe, mas não
// vai para o site: tem frase própria (integração das rodadas 330 a 336).
function categoriaExisteNoSite(categoria, produtosPorId) {
  if (ehCategoriaFixa(categoria)) return true;
  for (const p of produtosPorId?.values?.() ?? []) {
    if (p?.category === categoria) return true;
  }
  return false;
}

// Por que a opção não está à venda no site, na ordem em que a vitrine confere
// (montar_grupo_escolha_delivery): a opção desligada na escolha, o produto
// desabilitado no PDV, o que acabou na cozinha e o que está com a chave do
// delivery desligada. null quando ela serviria.
function porQueAOpcaoNaoServe(p, desligadaNoCombo, linhasPorProduto) {
  if (desligadaNoCombo) return "desligada";
  if (p.active === false) return "desabilitado";
  if (p.acabou) return "acabou";
  const linha = linhasPorProduto?.get(String(p.id));
  if (linha && !linha.disponivel) return "pausado";
  return null;
}

// As opções que as escolhas oferecem pelo cadastro, cada produto uma vez, com
// o porquê de não estarem à venda: na lista, as opções que ainda existem no
// catálogo (a desligada também, para religar); na categoria, os produtos dela.
function opcoesForaDeVenda(obrigatorias, produtosPorId, linhasPorProduto) {
  const vistos = new Set();
  const porMotivo = { desligada: [], desabilitado: [], acabou: [], pausado: [] };
  const anotar = (p, desligada) => {
    if (!p || vistos.has(String(p.id))) return;
    vistos.add(String(p.id));
    const motivo = porQueAOpcaoNaoServe(p, desligada, linhasPorProduto);
    if (motivo && p.name) porMotivo[motivo].push(p.name);
  };
  for (const g of obrigatorias) {
    if (g.origem === "categoria") {
      for (const p of produtosPorId?.values?.() ?? []) {
        if (p?.category === g.categoria && !ehCategoriaFixa(p.category)) anotar(p, false);
      }
    } else {
      for (const op of g.itens) anotar(produtosPorId?.get(String(op?.produto_id)), op?.ativo === false);
    }
  }
  return porMotivo;
}

// A ação certa para cada motivo, no singular e no plural.
const O_QUE_FAZER = {
  desligada: (nomes, varios) => (varios
    ? `As opções ${nomes} estão desligadas no combo: religue uma delas ${NO_CADASTRO}.`
    : `A opção ${nomes} está desligada no combo: religue ${NO_CADASTRO}.`),
  desabilitado: (nomes, varios) => (varios
    ? `${nomes} estão desabilitados no PDV: habilite um deles de novo em Cadastro Produtos.`
    : `${nomes} está desabilitado no PDV: habilite de novo em Cadastro Produtos.`),
  acabou: (nomes, varios) => (varios
    ? `${nomes} acabaram na cozinha: voltam quando alguém tocar em Voltou.`
    : `${nomes} acabou na cozinha: volta quando alguém tocar em Voltou.`),
  pausado: (nomes, varios) => (varios
    ? `${nomes} estão fora do cardápio online: ligue a chave de um deles de volta nesta aba.`
    : `${nomes} está fora do cardápio online: ligue a chave dele de volta nesta aba.`),
};

/**
 * Por que o combo de montar, que o cadastro garante, está sem opção no site
 * agora, e o que fazer (ajuste da revisão da rodada 331, A-2 e o menor da
 * categoria; integração das rodadas 330 a 336). `obrigatorias`: as escolhas
 * que garantem pelo cadastro, nenhuma com opção à venda agora.
 * 1. A categoria que não existe mais no cardápio (renomeada, por exemplo) não
 *    volta sozinha: diz isso primeiro, e que é escolher a categoria de novo
 *    (vem de `motivoDoComboDeMontar`, como no PDV e no pedido da mesa).
 * 2. A categoria de uso interno existe, mas não vai para o site: é escolher
 *    outra.
 * 3. Com as opções à mão, cita até três por motivo e diz a ação de cada um: a
 *    desligada no combo é religar no combo; a desabilitada no PDV, habilitar;
 *    a que acabou na cozinha volta com o Voltou; a da chave desligada no
 *    delivery, ligar a chave nesta aba.
 * 4. Sem nenhuma opção no catálogo, todas saíram do cadastro.
 */
function motivoComboSemOpcaoAgora(obrigatorias, sumidas, produtosPorId, linhasPorProduto) {
  if (sumidas.length === 1) {
    return `Fora do site: a categoria ${sumidas[0]}, da escolha obrigatória, não existe mais no cardápio. Escolha a categoria de novo no combo, ${NO_CADASTRO}.`;
  }
  if (sumidas.length > 1) {
    return `Fora do site: as categorias ${juntarNomes(sumidas)}, das escolhas obrigatórias, não existem mais no cardápio. Escolha as categorias de novo no combo, ${NO_CADASTRO}.`;
  }
  const internas = [...new Set(obrigatorias
    .filter((g) => g.origem === "categoria" && ehCategoriaFixa(g.categoria))
    .map((g) => g.categoria))];
  if (internas.length === 1) {
    return `Fora do site: a categoria ${internas[0]}, da escolha obrigatória, é de uso interno e não aparece no site. Escolha outra categoria no combo, ${NO_CADASTRO}.`;
  }
  if (internas.length > 1) {
    return `Fora do site: as categorias ${juntarNomes(internas)}, das escolhas obrigatórias, são de uso interno e não aparecem no site. Escolha outras categorias no combo, ${NO_CADASTRO}.`;
  }
  const porMotivo = opcoesForaDeVenda(obrigatorias, produtosPorId, linhasPorProduto);
  const frases = Object.entries(O_QUE_FAZER)
    .filter(([motivo]) => porMotivo[motivo].length > 0)
    .map(([motivo, frase]) => frase(juntarNomes(porMotivo[motivo]), porMotivo[motivo].length > 1));
  if (frases.length === 0) {
    return `Fora do site: as opções das escolhas obrigatórias saíram do cadastro. Escolha outras opções no combo, ${NO_CADASTRO}.`;
  }
  return `Fora do site: nenhuma opção das escolhas obrigatórias está à venda agora. ${frases.join(" ")}`;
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
  const categoriaExiste = (categoria) => categoriaExisteNoSite(categoria, produtosPorId);
  const motivo = motivoDoComboDeMontar(combo, grupos, (g) => escolhaTemOpcaoNoSite(g, produtosPorId, linhasPorProduto), categoriaExiste);
  if (motivo === "cadastro") return MOTIVO_COMBO_VAZIO;
  if (motivo === "categoria" || motivo === "agora") {
    const sumidas = motivo === "categoria" ? categoriasQueSumiram(grupos, categoriaExiste) : [];
    return motivoComboSemOpcaoAgora(grupos.filter(grupoGaranteEscolha), sumidas, produtosPorId, linhasPorProduto);
  }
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
