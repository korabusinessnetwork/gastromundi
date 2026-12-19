// ──────────────────────────────────────────────────────────────────
// Motor do cadastro de cardápio pelo Jarvas (rodada 218). Funções puras.
//
// Caminho: itens lidos do PDF → jeito de cadastrar do estabelecimento
// (aplicarMetodo) → comparação com o cadastro (compararComCadastro) →
// conversa um a um sobre os iguais e parecidos (responder) → o que gravar
// (montarGravacao). Quem grava é o banco (jarvas_importar_cardapio), que
// guarda o registro para o Desfazer.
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
 * tamanhos e tira os repetidos do PDF (vale o primeiro).
 * @returns {{ produtos: Array<{chave:string, nome:string, preco:number, categoria:string, ehBase?:boolean}>, grupos: Array<{base:string, opcoes:Array<{nome:string, acrescimo:number}>}>, repetidos: number }}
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
      baseAntesDe.set(primeiro, {
        nome: nomeBase,
        preco: menor,
        categoria: categoriaDoItem(primeiro.secao, m, categoriasExistentes),
        ehBase: true,
      });
      grupos.push({
        base: nomeBase,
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
    if (chaves.has(chave)) { repetidos += 1; return; }
    chaves.add(chave);
    produtos.push({ chave, ...p, categoria: String(p.categoria).slice(0, LIMITE_CATEGORIA).trim() || CATEGORIA_SEM_SECAO });
  };

  for (const item of lista) {
    const base = baseAntesDe.get(item);
    if (base) adicionar(base);
    adicionar({ nome: limparNome(item.nome), preco: item.preco, categoria: categoriaDoItem(item.secao, m, categoriasExistentes) });
  }
  return { produtos, grupos, repetidos };
}

const mesmaCategoria = (a, b) => normalizarTexto(a) === normalizarTexto(b);

/**
 * Compara cada produto com o cadastro. Idêntico (mesmo nome, preço e
 * categoria) não precisa de nada; igual de nome com outra coisa diferente, ou
 * parecido, vira pergunta; o resto é novo.
 * @returns {{ novos: Array, perguntas: Array<{id:string, tipo:"igual"|"parecido", nota:number, produto:object, existente:object}>, identicos: Array<{produto:object, existente:object}> }}
 */
export function compararComCadastro(produtos, existentes) {
  const novos = [];
  const perguntas = [];
  const identicos = [];
  (Array.isArray(produtos) ? produtos : []).forEach((produto, i) => {
    const achado = acharNoCadastro(produto.nome, existentes);
    if (!achado) { novos.push(produto); return; }
    const { existente, tipo, nota } = achado;
    if (tipo === "igual" && Number(existente.price) === produto.preco && mesmaCategoria(existente.category, produto.categoria)) {
      identicos.push({ produto, existente });
      return;
    }
    perguntas.push({ id: `p${i}`, tipo, nota, produto, existente });
  });
  return { novos, perguntas, identicos };
}

/** As respostas de cada pergunta. O igual de nome não vira um segundo produto com o mesmo nome. */
export function respostasPossiveis(pergunta) {
  return pergunta?.tipo === "igual" ? ["atualizar", "manter"] : ["atualizar", "manter", "novo"];
}

function respostaPara(pergunta, resposta) {
  if (respostasPossiveis(pergunta).includes(resposta)) return resposta;
  return resposta === "novo" ? "manter" : null;
}

/** Começa a conversa sobre os iguais e parecidos. */
export function novaConversa(perguntas) {
  return { perguntas: Array.isArray(perguntas) ? perguntas : [], respostas: {}, atual: 0 };
}

/**
 * Responde a pergunta da vez. Com `fazerIgual`, a mesma resposta vale para
 * todas as que faltam (o igual de nome que recebe "novo" fica como está).
 */
export function responder(conversa, resposta, fazerIgual = false) {
  const atual = conversa.perguntas[conversa.atual];
  if (!atual) return conversa;
  const valida = respostaPara(atual, resposta);
  if (!valida) return conversa;

  const respostas = { ...conversa.respostas, [atual.id]: valida };
  if (!fazerIgual) return { ...conversa, respostas, atual: conversa.atual + 1 };
  for (const p of conversa.perguntas.slice(conversa.atual + 1)) respostas[p.id] = respostaPara(p, resposta);
  return { ...conversa, respostas, atual: conversa.perguntas.length };
}

/**
 * O que gravar a partir da comparação e das respostas: os produtos a criar,
 * as atualizações que mudam alguma coisa (preço ou categoria; o nome do que
 * já existe fica como está) e os grupos de tamanho cujo produto principal é
 * novo. É o formato de jarvas_importar_cardapio.
 */
export function montarGravacao({ novos, perguntas, respostas, identicos, grupos }) {
  const criar = [];
  const indicePorChave = new Map();
  const idPorChave = new Map();
  const criarProduto = (p) => {
    indicePorChave.set(chaveDoNome(p.nome), criar.length);
    criar.push({ nome: p.nome, preco: p.preco, categoria: p.categoria });
  };
  const ehBase = new Set();

  for (const p of novos ?? []) {
    if (p.ehBase) ehBase.add(chaveDoNome(p.nome));
    criarProduto(p);
  }

  const atualizarPorId = new Map();
  let mantidos = 0;
  let iguais = (identicos ?? []).length;
  for (const { produto, existente } of identicos ?? []) idPorChave.set(chaveDoNome(produto.nome), existente.id);

  for (const p of perguntas ?? []) {
    const resposta = respostas?.[p.id] ?? "manter";
    if (resposta === "novo" && p.tipo !== "igual") {
      if (p.produto.ehBase) ehBase.add(chaveDoNome(p.produto.nome));
      criarProduto(p.produto);
      continue;
    }
    idPorChave.set(chaveDoNome(p.produto.nome), p.existente.id);
    if (resposta !== "atualizar") { mantidos += 1; continue; }
    const precoMudou = Number(p.existente.price) !== p.produto.preco;
    const categoriaMudou = !mesmaCategoria(p.existente.category, p.produto.categoria);
    if (!precoMudou && !categoriaMudou) { iguais += 1; continue; }
    // O mesmo cadastrado atualizado duas vezes: vale a última resposta.
    atualizarPorId.set(p.existente.id, {
      id: p.existente.id,
      nome: p.existente.name,
      preco: p.produto.preco,
      categoria: p.produto.categoria,
      antes: { preco: Number(p.existente.price), categoria: p.existente.category },
    });
  }

  const gravarGrupos = [];
  for (const g of grupos ?? []) {
    const chaveBase = chaveDoNome(g.base);
    if (!ehBase.has(chaveBase) || !indicePorChave.has(chaveBase)) continue;
    const opcoes = [];
    for (const o of g.opcoes) {
      const chave = chaveDoNome(o.nome);
      if (indicePorChave.has(chave)) opcoes.push({ indice: indicePorChave.get(chave), acrescimo: o.acrescimo });
      else if (idPorChave.has(chave)) opcoes.push({ id: idPorChave.get(chave), acrescimo: o.acrescimo });
    }
    if (opcoes.length < 2) continue;
    gravarGrupos.push({ produto_indice: indicePorChave.get(chaveBase), nome: NOME_DO_GRUPO_DE_TAMANHO, opcoes });
  }

  return { criar, atualizar: [...atualizarPorId.values()], grupos: gravarGrupos, mantidos, iguais };
}
