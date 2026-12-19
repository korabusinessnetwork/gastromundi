// ──────────────────────────────────────────────────────────────────
// Motor do cadastro de cardápio pelo Jarvas (rodada 218). Funções puras.
//
// Caminho: itens lidos do PDF → jeito de cadastrar do estabelecimento
// (aplicarMetodo) → comparação com o cadastro (compararComCadastro) →
// conversa um a um sobre os iguais e parecidos (responder) → o que gravar
// (montarGravacao). Quem grava é o banco (jarvas_importar_cardapio), que
// guarda o registro para o Desfazer.
//
// UM PRODUTO É O NOME E A CATEGORIA (ajuste 1 da revisão). Pizzaria e
// lanchonete repetem o sabor entre seções: a Calabresa da pizza e a Calabresa
// da esfiha são produtos diferentes. O repetido do PDF é o mesmo nome na
// mesma categoria, e o mesmo nome em outra categoria vira a pergunta
// "outra-categoria", com "Cadastrar como novo" em destaque. O de outra
// categoria nunca atualiza o cadastrado que tem o seu par no PDF, na
// categoria dele, nem entra no "Fazer igual" de atualizar (ajuste 2).
//
// O JEITO DE CADASTRAR (método) é do estabelecimento e fica guardado:
//   categorias: "secoes"     as seções do PDF viram as categorias;
//               "existentes" cada seção vai para uma categoria que já existe,
//                            e o destino de cada seção fica lembrado em
//                            `secoes` (chave da seção → categoria).
//   tamanhos:   "um_por_tamanho" "Pizza Calabresa P", "... M", "... G";
//               "com_opcoes"     também nasce "Pizza Calabresa" com o grupo
//                                de escolha "Tamanho". No sistema, cada opção
//                                de um grupo é um produto do cardápio
//                                (grupos de escolha, 20261128), então os
//                                tamanhos continuam cadastrados um a um. O
//                                produto principal leva o menor preço e cada
//                                opção o acréscimo (regra "Somar tudo"): o
//                                caixa cobra o preço do tamanho escolhido. O
//                                preço do principal não pode ser zero: o
//                                cadastro de produtos pede preço maior que
//                                zero e o delivery não publica preço zero.
// ──────────────────────────────────────────────────────────────────

import { chaveDoNome, acharNoCadastro, semelhanca } from "./semelhanca";
import { separarTamanho } from "./leituraDoCardapio";
import { normalizarTexto, LIMITE_NOME, LIMITE_CATEGORIA, LIMITE_VALOR_NUMERICO } from "./planilha";
import { CAT_SEM_CATEGORIA } from "@/features/cardapio/regras/produto";

/** Categoria do item que veio sem seção: o balde que o cardápio já usa. */
export const CATEGORIA_SEM_SECAO = CAT_SEM_CATEGORIA;
export const NOME_DO_GRUPO_DE_TAMANHO = "Tamanho";

/**
 * Por quanto tempo a importação pode ser desfeita. 24 horas cobrem o caso de
 * quem importa num dia e confere na abertura do dia seguinte; depois disso os
 * produtos já estão em operação (estoque, fichas, combos, fotos), e desfazer
 * às cegas apagaria o que a pessoa construiu em cima deles. Passado o prazo,
 * o ajuste é na tela de Produtos. O banco usa o mesmo número
 * (jarvas_importar_cardapio, 20270218).
 */
export const PRAZO_PARA_DESFAZER_HORAS = 24;

const CATEGORIAS = new Set(["secoes", "existentes"]);
const TAMANHOS = new Set(["um_por_tamanho", "com_opcoes"]);
const MAX_SECOES_LEMBRADAS = 200;
const MAX_OPCOES_DE_CATEGORIA = 6;

const objetoSimples = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** A identidade de um produto do cardápio: o nome e a categoria, pela chave. */
const chaveDoProduto = (nome, categoria) => `${chaveDoNome(nome)}|${chaveDoNome(categoria ?? "")}`;

/** A categoria como o cadastro aceita: até o limite, e nunca vazia. */
const categoriaGravavel = (categoria) => String(categoria ?? "").slice(0, LIMITE_CATEGORIA).trim() || CATEGORIA_SEM_SECAO;

/**
 * O método guardado, só com o que o motor conhece. É o mesmo formato que o
 * banco aceita em jarvas_salvar_metodo_cardapio.
 * @param {any} metodo
 * @returns {{ categorias?: "secoes"|"existentes", tamanhos?: "um_por_tamanho"|"com_opcoes", secoes: Record<string,string> }}
 */
export function metodoValido(metodo) {
  const m = objetoSimples(metodo) ? metodo : {};
  const saida = {};
  if (CATEGORIAS.has(m.categorias)) saida.categorias = m.categorias;
  if (TAMANHOS.has(m.tamanhos)) saida.tamanhos = m.tamanhos;
  const secoes = {};
  if (objetoSimples(m.secoes)) {
    for (const [chave, categoria] of Object.entries(m.secoes)) {
      if (Object.keys(secoes).length >= MAX_SECOES_LEMBRADAS) break;
      if (typeof categoria !== "string") continue;
      const c = categoria.trim();
      if (!chave || chave.length > LIMITE_CATEGORIA * 2 || !c || c.length > LIMITE_CATEGORIA) continue;
      secoes[chave] = c;
    }
  }
  saida.secoes = secoes;
  return saida;
}

/** As categorias que o cadastro já usa, sem repetir (pela chave) e sem a de sem seção. */
export function categoriasDoCadastro(produtos) {
  const porChave = new Map();
  for (const p of Array.isArray(produtos) ? produtos : []) {
    const c = String(p?.category ?? "").trim();
    const chave = chaveDoNome(c);
    if (!c || !chave || chave === chaveDoNome(CATEGORIA_SEM_SECAO) || porChave.has(chave)) continue;
    porChave.set(chave, c);
  }
  return [...porChave.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/** Os produtos com dois tamanhos ou mais da mesma base, na mesma seção. */
function gruposDeTamanho(itens) {
  const porBase = new Map();
  for (const item of itens) {
    const t = separarTamanho(item.nome);
    if (!t) continue;
    const chave = `${chaveDoNome(item.secao ?? "")}|${chaveDoNome(t.base)}`;
    if (!porBase.has(chave)) porBase.set(chave, { base: t.base, itens: [] });
    porBase.get(chave).itens.push({ item, tamanho: t.tamanho });
  }
  return [...porBase.values()].filter((g) => new Set(g.itens.map((i) => i.tamanho)).size >= 2);
}

/** O nome do primeiro produto em tamanhos do PDF ("Pizza Calabresa"), para a pergunta. */
export function exemploDeTamanho(itens) {
  return gruposDeTamanho(Array.isArray(itens) ? itens : [])[0]?.base ?? "";
}

/**
 * O que o Jarvas precisa perguntar do jeito de cadastrar antes de seguir.
 * Categorias: só se já existem categorias e o PDF tem seções. Tamanhos: só se
 * o PDF tem produto em tamanhos.
 * @returns {Array<"categorias"|"tamanhos">}
 */
export function perguntasDoMetodo({ itens, metodo, categoriasExistentes }) {
  const m = metodoValido(metodo);
  const lista = Array.isArray(itens) ? itens : [];
  const perguntas = [];
  if (!m.categorias && (categoriasExistentes ?? []).length > 0 && lista.some((i) => i.secao)) perguntas.push("categorias");
  if (!m.tamanhos && gruposDeTamanho(lista).length > 0) perguntas.push("tamanhos");
  return perguntas;
}

/** A categoria que já existe com o mesmo nome da seção (pela chave), ou null. */
function categoriaIgual(secao, categoriasExistentes) {
  const chave = chaveDoNome(secao);
  return (categoriasExistentes ?? []).find((c) => chaveDoNome(c) === chave) ?? null;
}

/**
 * Com o método "existentes", as seções do PDF que ainda não têm destino: sem
 * categoria de mesmo nome e sem destino lembrado.
 * @returns {string[]}
 */
export function secoesParaPerguntar({ itens, metodo, categoriasExistentes }) {
  const m = metodoValido(metodo);
  if (m.categorias !== "existentes") return [];
  const vistas = new Set();
  const faltam = [];
  for (const { secao } of Array.isArray(itens) ? itens : []) {
    if (!secao) continue;
    const chave = chaveDoNome(secao);
    if (!chave || vistas.has(chave)) continue;
    vistas.add(chave);
    if (m.secoes[chave] || categoriaIgual(secao, categoriasExistentes)) continue;
    faltam.push(secao);
  }
  return faltam;
}

/** Os botões de categoria para uma seção: as mais parecidas primeiro, no máximo seis. */
export function opcoesDeCategoria(secao, categoriasExistentes) {
  return [...(categoriasExistentes ?? [])]
    .map((c, i) => ({ c, i, nota: semelhanca(secao, c) }))
    .sort((a, b) => b.nota - a.nota || a.i - b.i)
    .slice(0, MAX_OPCOES_DE_CATEGORIA)
    .map((x) => x.c);
}

function categoriaDoItem(secao, m, categoriasExistentes) {
  if (!secao) return CATEGORIA_SEM_SECAO;
  const igual = categoriaIgual(secao, categoriasExistentes);
  if (m.categorias === "existentes") return m.secoes[chaveDoNome(secao)] ?? igual ?? secao;
  return igual ?? secao;
}

const limparNome = (nome) => String(nome ?? "").replace(/\s+/g, " ").trim().slice(0, LIMITE_NOME).trim();

/**
 * Aplica o jeito de cadastrar: decide a categoria de cada item, monta os
 * tamanhos e tira os repetidos do PDF (o mesmo nome na mesma categoria; vale o
 * primeiro). O mesmo nome em outra categoria é outro produto.
 * @returns {{ produtos: Array<{chave:string, nome:string, preco:number, categoria:string, ehBase?:boolean}>, grupos: Array<{base:string, categoria:string, opcoes:Array<{nome:string, acrescimo:number}>}>, repetidos: number }}
 */
export function aplicarMetodo({ itens, metodo, categoriasExistentes }) {
  const m = metodoValido(metodo);
  const lista = (Array.isArray(itens) ? itens : []).filter(
    (i) => limparNome(i?.nome) && Number.isFinite(i?.preco) && i.preco > 0 && i.preco <= LIMITE_VALOR_NUMERICO,
  );

  // Com a escolha do tamanho, o produto principal entra antes do primeiro tamanho dele.
  const baseAntesDe = new Map();
  const grupos = [];
  if (m.tamanhos === "com_opcoes") {
    for (const g of gruposDeTamanho(lista)) {
      const ordenados = g.itens.map((t) => t.item).sort((a, b) => a.preco - b.preco);
      const menor = ordenados[0].preco;
      const nomeBase = limparNome(g.base);
      const primeiro = g.itens[0].item;
      const categoria = categoriaGravavel(categoriaDoItem(primeiro.secao, m, categoriasExistentes));
      baseAntesDe.set(primeiro, { nome: nomeBase, preco: menor, categoria, ehBase: true });
      grupos.push({
        base: nomeBase,
        categoria,
        opcoes: ordenados.map((i) => ({ nome: limparNome(i.nome), acrescimo: Math.round((i.preco - menor) * 100) / 100 })),
      });
    }
  }

  const produtos = [];
  const chaves = new Set();
  let repetidos = 0;
  const adicionar = (p) => {
    const chave = chaveDoNome(p.nome);
    if (!chave) return;
    const categoria = categoriaGravavel(p.categoria);
    const identidade = chaveDoProduto(p.nome, categoria);
    if (chaves.has(identidade)) { repetidos += 1; return; }
    chaves.add(identidade);
    produtos.push({ chave, ...p, categoria });
  };

  for (const item of lista) {
    const base = baseAntesDe.get(item);
    if (base) adicionar(base);
    adicionar({ nome: limparNome(item.nome), preco: item.preco, categoria: categoriaDoItem(item.secao, m, categoriasExistentes) });
  }
  return { produtos, grupos, repetidos };
}

const mesmaCategoria = (a, b) => normalizarTexto(a) === normalizarTexto(b);

const ligado = (e) => e.active !== false;

/**
 * Compara cada produto com o cadastro, pelo nome e pela categoria:
 *   - mesmo nome na mesma categoria, mesmo preço e ligado: idêntico, não
 *     precisa de nada;
 *   - mesmo nome na mesma categoria com o preço diferente, ou desligado:
 *     pergunta "igual" (o desligado não passa calado: a pessoa pode religar);
 *   - mesmo nome só em outra categoria: pergunta "outra-categoria" (a
 *     Calabresa da esfiha contra a da pizza). Quando o cadastrado também veio
 *     no PDF, na categoria dele (idêntico ou "igual"), a pergunta leva
 *     `existenteNoPdf` e não oferece atualizar: o par dele já está no PDF, e
 *     atualizar daria à pizza o preço e a categoria da esfiha (ajuste 2);
 *   - parecido: pergunta "parecido";
 *   - o resto é novo.
 * Com o mesmo nome duas vezes na categoria (o duplicado antigo, desligado),
 * vale o ligado com o mesmo preço, depois o ligado, e só então o desligado
 * (ajuste 2).
 * @returns {{ novos: Array, perguntas: Array<{id:string, tipo:"igual"|"outra-categoria"|"parecido", nota:number, produto:object, existente:object, existenteNoPdf?:true}>, identicos: Array<{produto:object, existente:object}> }}
 */
export function compararComCadastro(produtos, existentes) {
  const lista = Array.isArray(existentes) ? existentes : [];
  const porNome = new Map();
  for (const e of lista) {
    const chave = chaveDoNome(e?.name);
    if (!chave) continue;
    if (!porNome.has(chave)) porNome.set(chave, []);
    porNome.get(chave).push(e);
  }

  const novos = [];
  const perguntas = [];
  const identicos = [];
  (Array.isArray(produtos) ? produtos : []).forEach((produto, i) => {
    const id = `p${i}`;
    const mesmoNome = porNome.get(chaveDoNome(produto.nome)) ?? [];
    if (mesmoNome.length) {
      const naMesma = mesmoNome.filter((e) => mesmaCategoria(e.category, produto.categoria));
      const naCategoria = naMesma.find((e) => ligado(e) && Number(e.price) === produto.preco)
        ?? naMesma.find(ligado)
        ?? naMesma[0];
      if (!naCategoria) {
        const existente = mesmoNome.find(ligado) ?? mesmoNome[0];
        perguntas.push({ id, tipo: "outra-categoria", nota: 1, produto, existente });
        return;
      }
      if (Number(naCategoria.price) === produto.preco && ligado(naCategoria)) {
        identicos.push({ produto, existente: naCategoria });
        return;
      }
      perguntas.push({ id, tipo: "igual", nota: 1, produto, existente: naCategoria });
      return;
    }
    const achado = acharNoCadastro(produto.nome, lista);
    if (!achado) { novos.push(produto); return; }
    perguntas.push({ id, tipo: achado.tipo, nota: achado.nota, produto, existente: achado.existente });
  });

  // Depois de ler o PDF inteiro: a ordem das seções no PDF não muda a resposta.
  const comParNoPdf = idsComParNoPdf(identicos, perguntas);
  for (const p of perguntas) {
    if (p.tipo === "outra-categoria" && comParNoPdf.has(p.existente.id)) p.existenteNoPdf = true;
  }
  return { novos, perguntas, identicos };
}

/** Os cadastrados que o PDF traz na própria categoria: os idênticos e os "igual". */
function idsComParNoPdf(identicos, perguntas) {
  return new Set([
    ...(identicos ?? []).map((i) => i.existente.id),
    ...(perguntas ?? []).filter((p) => p.tipo === "igual").map((p) => p.existente.id),
  ]);
}

/**
 * As respostas de cada pergunta, na ordem dos botões. O igual de nome na mesma
 * categoria não vira um segundo produto igual. O mesmo nome em outra categoria
 * começa por "Cadastrar como novo": é o caso da Calabresa da pizza e da
 * esfiha, e atualizar ali mudaria o preço e a categoria de um produto que já
 * vende. Com o cadastrado também no PDF, na categoria dele, atualizar nem é
 * oferecido (ajuste 2).
 */
export function respostasPossiveis(pergunta) {
  if (pergunta?.tipo === "igual") return ["atualizar", "manter"];
  if (pergunta?.tipo === "outra-categoria") return pergunta.existenteNoPdf ? ["novo", "manter"] : ["novo", "atualizar", "manter"];
  return ["atualizar", "manter", "novo"];
}

/** A resposta que a tela mostra em destaque: a primeira dos botões. */
export function respostaEmDestaque(pergunta) {
  return respostasPossiveis(pergunta)[0];
}

function respostaPara(pergunta, resposta) {
  if (respostasPossiveis(pergunta).includes(resposta)) return resposta;
  return resposta === "novo" ? "manter" : null;
}

/**
 * Começa a conversa sobre os iguais e parecidos. `separadas` são as perguntas
 * que o "Fazer igual" deixou para responder uma a uma.
 */
export function novaConversa(perguntas) {
  return { perguntas: Array.isArray(perguntas) ? perguntas : [], respostas: {}, atual: 0, separadas: [] };
}

const semResposta = (conversa, p) => !Object.hasOwn(conversa.respostas, p.id);

/** A próxima pergunta sem resposta a partir de `desde`, ou o fim da lista. */
function proximaSemResposta(conversa, desde) {
  const i = conversa.perguntas.findIndex((p, j) => j >= desde && semResposta(conversa, p));
  return i < 0 ? conversa.perguntas.length : i;
}

/** Quantas perguntas sem resposta vêm depois da da vez (para o "Fazer igual"). */
export function faltamDepois(conversa) {
  return (conversa?.perguntas ?? []).filter((p, j) => j > conversa.atual && semResposta(conversa, p)).length;
}

/**
 * Responde a pergunta da vez e passa para a próxima sem resposta. Com
 * `fazerIgual`, a mesma resposta vale para as que faltam (o igual de nome que
 * recebe "novo" fica como está), com uma exceção (ajuste 2): "atualizar" não
 * vale para o mesmo nome em outra categoria, que fica para ser perguntado um
 * a um. Atualizar o preço da pizza não quer dizer que a esfiha de mesmo nome
 * é a pizza.
 */
export function responder(conversa, resposta, fazerIgual = false) {
  const atual = conversa.perguntas[conversa.atual];
  if (!atual) return conversa;
  const valida = respostaPara(atual, resposta);
  if (!valida) return conversa;

  const respostas = { ...conversa.respostas, [atual.id]: valida };
  const separadas = [...(conversa.separadas ?? [])];
  if (fazerIgual) {
    for (const p of conversa.perguntas.slice(conversa.atual + 1)) {
      if (!semResposta(conversa, p)) continue;
      const dela = respostaPara(p, resposta);
      if (!dela || (dela === "atualizar" && p.tipo === "outra-categoria")) {
        if (!separadas.includes(p.id)) separadas.push(p.id);
        continue;
      }
      respostas[p.id] = dela;
    }
  }
  const seguinte = { ...conversa, respostas, separadas };
  return { ...seguinte, atual: proximaSemResposta(seguinte, conversa.atual + 1) };
}

/**
 * O que gravar a partir da comparação e das respostas: os produtos a criar,
 * as atualizações que mudam alguma coisa (preço, categoria ou religar o
 * desligado; o nome do que já existe fica como está) e os grupos de tamanho
 * cujo produto principal é novo. É o formato de jarvas_importar_cardapio.
 * Produto e grupo se acham pelo nome e pela categoria.
 */
export function montarGravacao({ novos, perguntas, respostas, identicos, grupos }) {
  const criar = [];
  const indicePorChave = new Map();
  const idPorChave = new Map();
  const criarProduto = (p) => {
    indicePorChave.set(chaveDoProduto(p.nome, p.categoria), criar.length);
    criar.push({ nome: p.nome, preco: p.preco, categoria: p.categoria });
  };
  const ehBase = new Set();

  for (const p of novos ?? []) {
    if (p.ehBase) ehBase.add(chaveDoProduto(p.nome, p.categoria));
    criarProduto(p);
  }

  const atualizarPorId = new Map();
  let mantidos = 0;
  let iguais = (identicos ?? []).length;
  for (const { produto, existente } of identicos ?? []) idPorChave.set(chaveDoProduto(produto.nome, produto.categoria), existente.id);
  // O cadastrado que o PDF traz na própria categoria nunca é atualizado pelo
  // de mesmo nome em outra categoria: esse vira produto novo, em qualquer
  // ordem das perguntas (ajuste 2; a tela nem oferece essa resposta).
  const comParNoPdf = idsComParNoPdf(identicos, perguntas);

  for (const p of perguntas ?? []) {
    let resposta = respostas?.[p.id] ?? "manter";
    if (resposta === "atualizar" && p.tipo === "outra-categoria" && comParNoPdf.has(p.existente.id)) resposta = "novo";
    if (resposta === "novo" && p.tipo !== "igual") {
      if (p.produto.ehBase) ehBase.add(chaveDoProduto(p.produto.nome, p.produto.categoria));
      criarProduto(p.produto);
      continue;
    }
    idPorChave.set(chaveDoProduto(p.produto.nome, p.produto.categoria), p.existente.id);
    if (resposta !== "atualizar") { mantidos += 1; continue; }
    const precoMudou = Number(p.existente.price) !== p.produto.preco;
    const categoriaMudou = !mesmaCategoria(p.existente.category, p.produto.categoria);
    const religar = p.existente.active === false;
    if (!precoMudou && !categoriaMudou && !religar) { iguais += 1; continue; }
    // O mesmo cadastrado atualizado duas vezes: vale a última resposta.
    atualizarPorId.set(p.existente.id, {
      id: p.existente.id,
      nome: p.existente.name,
      preco: p.produto.preco,
      categoria: p.produto.categoria,
      ...(religar ? { religar: true } : {}),
      antes: { preco: Number(p.existente.price), categoria: p.existente.category },
    });
  }

  const gravarGrupos = [];
  for (const g of grupos ?? []) {
    const chaveBase = chaveDoProduto(g.base, g.categoria);
    if (!ehBase.has(chaveBase) || !indicePorChave.has(chaveBase)) continue;
    const opcoes = [];
    for (const o of g.opcoes) {
      const chave = chaveDoProduto(o.nome, g.categoria);
      if (indicePorChave.has(chave)) opcoes.push({ indice: indicePorChave.get(chave), acrescimo: o.acrescimo });
      else if (idPorChave.has(chave)) opcoes.push({ id: idPorChave.get(chave), acrescimo: o.acrescimo });
    }
    if (opcoes.length < 2) continue;
    gravarGrupos.push({ produto_indice: indicePorChave.get(chaveBase), nome: NOME_DO_GRUPO_DE_TAMANHO, opcoes });
  }

  return { criar, atualizar: [...atualizarPorId.values()], grupos: gravarGrupos, mantidos, iguais };
}
