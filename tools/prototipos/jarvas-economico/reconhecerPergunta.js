// ──────────────────────────────────────────────────────────────────
// Reconhecer a pergunta digitada no catálogo de perguntas padrão, SEM IA
// (protótipo da rodada 217). Função pura, roda no aparelho.
//
// Caminho: normaliza o texto, tira o período ("ontem", "de segunda a
// sexta"), acha o produto do cadastro (semelhança da rodada 218), troca cada
// palavra pelo conceito do dia a dia (faturei, vendi, entrou viram VENDER),
// dá uma nota a cada pergunta do catálogo e decide a FAIXA:
//
//   responder     nota alta, folga sobre a segunda e produto sem dúvida:
//                 responde na hora com o dado, sem IA, mostrando o que
//                 entendeu ("Entendi: Quanto vendi ontem?").
//   sugerir       nota média, ou duas perguntas perto, ou produto ambíguo:
//                 "Você quis dizer" com até 3 perguntas do catálogo e a saída
//                 "Nenhuma destas, perguntar ao Jarvas".
//   recusar       só palavras de outro assunto (poema, futebol, remédio) e
//                 nada do negócio: a frase de fora do assunto, sem gastar.
//   oferecer_ia   o resto: pergunta à IA, com confirmação de que gasta 1 das
//                 perguntas do dia.
//
// Resposta errada é pior que não responder: a faixa "responder" é estreita
// de propósito (ver LIMIAR_RESPONDER).
// ──────────────────────────────────────────────────────────────────

import { normalizarPergunta, distanciaDeEdicao, errosAceitos } from "./textoDaPergunta.js";
import { extrairPeriodos } from "./periodoDaPergunta.js";
import {
  CATALOGO, EXPRESSOES, NEUTRAS, CONCEITOS_LEVES, CONCEITOS_CONVERSA, PALAVRAS_CONHECIDAS, conceitoDaPalavra,
} from "./catalogoPerguntas.js";
import { palavrasDoNome, semelhanca } from "./semelhanca.js";

export const LIMIAR_RESPONDER = 0.85;
export const FOLGA_RESPONDER = 0.2;
export const LIMIAR_SUGERIR = 0.3;
export const MAX_SUGESTOES = 3;

const PENALIDADE_CONCEITO_ESTRANHO = 0.5;
const PENALIDADE_PALAVRA_DESCONHECIDA = 0.8;
const PENALIDADE_PALAVRA_CORRIGIDA = 0.95;

const ehNumero = (p) => /^\d+(\.\d+)?$/.test(p);

// ── Produto ───────────────────────────────────────────────────────
function palavrasCasam(q, p) {
  if (q === p) return "exato";
  if (ehNumero(q) || ehNumero(p)) return null;
  if (q.length < 5 || p.length < 5) return null;
  if (semelhanca(q, p) === 1) return "parecido"; // pares de letras da rodada 218
  return distanciaDeEdicao(q, p, errosAceitos(p)) <= errosAceitos(p) ? "parecido" : null;
}

/**
 * Acha o produto citado. Devolve um produto, uma lista de candidatos
 * (ambíguo: "coca" com duas Cocas cadastradas) ou null, e as posições das
 * palavras usadas.
 */
export function extrairProduto(tokens, produtos) {
  const consulta = tokens.map((t, i) => {
    if (t.conceitoFixo || NEUTRAS.has(t.texto)) return null;
    const forma = palavrasDoNome(t.texto)[0];
    return forma ? { i, forma, doVocabulario: Boolean(conceitoDaPalavra(t.texto)), numero: ehNumero(forma) } : null;
  }).filter(Boolean);
  if (!consulta.length || !produtos?.length) return null;

  const achados = [];
  for (const prod of produtos) {
    const pp = palavrasDoNome(prod?.name);
    if (!pp.length) continue;
    const usadas = new Set();
    let corrigida = false;
    for (const palavra of pp) {
      const q = consulta.find((c) => !usadas.has(c.i) && palavrasCasam(c.forma, palavra));
      if (!q) continue;
      if (palavrasCasam(q.forma, palavra) === "parecido") corrigida = true;
      usadas.add(q.i);
    }
    if (!usadas.size) continue;
    const usadasLista = consulta.filter((c) => usadas.has(c.i));
    // Precisa de uma palavra que não seja do vocabulário das perguntas: "dia"
    // sozinho não cita o "Prato do Dia". Número sozinho também não.
    if (!usadasLista.some((c) => !c.doVocabulario && !c.numero)) continue;
    // Número dito colado ao produto e diferente do cadastrado: é outro produto.
    const numerosDoProduto = new Set(pp.filter(ehNumero));
    const vizinhos = consulta.filter((c) => c.numero && !usadas.has(c.i) && [...usadas].some((u) => Math.abs(u - c.i) === 1));
    if (vizinhos.length && numerosDoProduto.size) continue;
    achados.push({ produto: prod, usadas, chave: [...usadas].sort().join(","), corrigida });
  }
  if (!achados.length) return null;

  // O grupo que explica mais palavras da pergunta ganha; empate de grupo é ambiguidade.
  achados.sort((a, b) => b.usadas.size - a.usadas.size);
  const melhor = achados[0];
  const mesmos = achados.filter((a) => a.chave === melhor.chave);
  const usadas = melhor.usadas;
  if (mesmos.length === 1) {
    return { produto: { id: melhor.produto.id, nome: melhor.produto.name }, candidatos: null, usadas, corrigida: melhor.corrigida };
  }
  return {
    produto: null,
    candidatos: mesmos.map((a) => ({ id: a.produto.id, nome: a.produto.name })),
    usadas,
    corrigida: mesmos.some((a) => a.corrigida),
  };
}

// ── Palavras em conceitos ─────────────────────────────────────────
const EXPRESSOES_ORDENADAS = [...EXPRESSOES].sort((a, b) => b[0].split(" ").length - a[0].split(" ").length);

function separarEmTokens(texto) {
  let t = ` ${texto} `;
  for (const [frase, conceito] of EXPRESSOES_ORDENADAS) {
    t = t.split(` ${frase} `).join(` §${conceito} `);
  }
  return t.trim().split(/\s+/).filter(Boolean).map((texto) =>
    texto.startsWith("§") ? { texto, conceitoFixo: texto.slice(1) } : { texto },
  );
}

function corrigirPalavra(palavra) {
  if (palavra.length < 5) return null;
  let melhor = null;
  let empate = false;
  for (const conhecida of PALAVRAS_CONHECIDAS) {
    const teto = Math.min(errosAceitos(palavra), errosAceitos(conhecida));
    if (!teto) continue;
    const d = distanciaDeEdicao(palavra, conhecida, teto);
    if (d > teto) continue;
    const conceito = conceitoDaPalavra(conhecida);
    if (!melhor || d < melhor.d) { melhor = { d, conceito }; empate = false; }
    else if (d === melhor.d && conceito !== melhor.conceito) empate = true;
  }
  return melhor && !empate ? melhor.conceito : null;
}

/**
 * Lê a pergunta: texto normalizado, períodos, produto, conceitos.
 * @param {string} pergunta
 * @param {{ produtos?: Array<{id:any, name:string}>, agora?: Date }} [contexto]
 */
export function lerPergunta(pergunta, { produtos = [], agora = new Date() } = {}) {
  const texto = normalizarPergunta(pergunta);
  const { periodos, futuro, resto } = extrairPeriodos(texto, agora);
  const tokens = separarEmTokens(resto);
  const achado = extrairProduto(tokens, produtos);

  const conceitos = new Map();
  const desconhecidas = [];
  let corrigidas = 0;
  const marcar = (c, extra = {}) => conceitos.set(c, { ...(conceitos.get(c) ?? {}), ...extra });

  tokens.forEach((t, i) => {
    if (achado?.usadas.has(i)) return;
    if (t.conceitoFixo) return marcar(t.conceitoFixo);
    const c = conceitoDaPalavra(t.texto);
    if (c) return marcar(c);
    if (NEUTRAS.has(t.texto)) return;
    if (ehNumero(t.texto) && tokens[i - 1]?.texto === "top") return; // "top 5"
    const semPlural = t.texto.endsWith("s") ? conceitoDaPalavra(t.texto.slice(0, -1)) : null;
    if (semPlural) return marcar(semPlural);
    const corrigido = corrigirPalavra(t.texto);
    if (corrigido) { corrigidas += 1; return marcar(corrigido, { corrigida: true }); }
    desconhecidas.push(t.texto);
  });

  // "não está saindo", "ninguém pede": negação com venda é o que vende menos.
  if (conceitos.has("NAO") && ["SAIR", "VENDER", "PEDIR"].some((c) => conceitos.has(c))) {
    marcar("MENOS");
    conceitos.delete("NAO");
  }
  if (achado) marcar("PRODUTO_CITADO");
  if (achado?.corrigida) corrigidas += 1;

  return { texto, periodos, futuro, conceitos, desconhecidas, corrigidas, produto: achado?.produto ?? null, candidatos: achado?.candidatos ?? null };
}

// ── Nota de cada pergunta do catálogo ─────────────────────────────
const nomeDoConceito = (alt) => alt.split(":")[0];
const forcaDoConceito = (alt) => Number(alt.split(":")[1] ?? 1);

export function notaDaPergunta(item, leitura) {
  let soma = 0;
  let completos = 0;
  for (const grupo of item.exige) {
    let melhor = 0;
    for (const alt of grupo) if (leitura.conceitos.has(nomeDoConceito(alt))) melhor = Math.max(melhor, forcaDoConceito(alt));
    soma += melhor;
    if (melhor > 0) completos += 1;
  }
  if (!completos) return 0;
  let nota = soma / item.exige.length;
  if (completos < item.exige.length) nota *= 0.5;

  const explicados = new Set([...item.exige.flat(), ...(item.aceita ?? [])].map(nomeDoConceito));
  for (const c of leitura.conceitos.keys()) {
    if (explicados.has(c) || CONCEITOS_LEVES.has(c) || c === "FORA") continue;
    nota *= PENALIDADE_CONCEITO_ESTRANHO;
  }
  nota *= PENALIDADE_PALAVRA_DESCONHECIDA ** leitura.desconhecidas.length;
  nota *= PENALIDADE_PALAVRA_CORRIGIDA ** leitura.corrigidas;

  const periodoQueConta = leitura.periodos.filter((p) => p.tipo !== "hoje" && p.tipo !== "agora");
  if (item.periodo !== "usa" && periodoQueConta.length) nota *= 0.5; // "o que estava acabando semana passada": não há histórico
  if (item.periodo === "usa" && leitura.periodos.length > 1 && item.id !== "comparar_periodo") nota *= 0.6;
  if (leitura.futuro && item.grupo === "numeros") nota *= 0.2; // previsão não está no catálogo
  if (item.periodo === "usa" && leitura.periodos.some((p) => p.parteDoDia)) nota *= 0.5; // "ontem de manhã" não é o dia inteiro
  return Math.round(nota * 1000) / 1000;
}

// ── Faixa ─────────────────────────────────────────────────────────
function montarSugestao(item, leitura, nota, produto = leitura.produto) {
  const periodo = item.periodo === "usa" ? leitura.periodos[0] ?? null : null;
  return { intencao: item.id, rotulo: item.rotulo(periodo, produto), nota, periodo, produto: item.produto === "exige" ? produto : null };
}

/**
 * @param {string} pergunta
 * @param {{ produtos?: Array<{id:any, name:string}>, agora?: Date }} [contexto]
 */
export function reconhecerPergunta(pergunta, contexto = {}) {
  const { limiarResponder = LIMIAR_RESPONDER, folgaResponder = FOLGA_RESPONDER } = contexto;
  const leitura = lerPergunta(pergunta, contexto);
  if (!leitura.texto) return { faixa: "vazia", leitura, sugestoes: [] };

  const ranking = CATALOGO
    .map((item) => ({ item, nota: notaDaPergunta(item, leitura) }))
    .filter((r) => r.nota > 0)
    .sort((a, b) => b.nota - a.nota);

  const temForaDoAssunto = leitura.conceitos.has("FORA");
  const temNegocio = [...leitura.conceitos.keys()].some(
    (c) => c !== "FORA" && !CONCEITOS_LEVES.has(c) && !CONCEITOS_CONVERSA.has(c),
  );
  if (temForaDoAssunto && !temNegocio) return { faixa: "recusar", leitura, sugestoes: [], ranking };

  const [primeiro, segundo] = ranking;
  const ambiguo = Boolean(leitura.candidatos) && primeiro?.item.produto === "exige";

  if (
    primeiro && primeiro.nota >= limiarResponder &&
    (segundo?.nota ?? 0) <= primeiro.nota - folgaResponder &&
    !ambiguo && !temForaDoAssunto
  ) {
    return { faixa: "responder", leitura, resposta: montarSugestao(primeiro.item, leitura, primeiro.nota), sugestoes: [], ranking };
  }

  const sugestoes = [];
  for (const r of ranking) {
    if (r.nota < LIMIAR_SUGERIR || sugestoes.length >= MAX_SUGESTOES) break;
    if (r.item.grupo === "conversa") continue;
    if (r.item.produto === "exige" && leitura.candidatos) {
      for (const cand of leitura.candidatos) {
        if (sugestoes.length < MAX_SUGESTOES) sugestoes.push(montarSugestao(r.item, leitura, r.nota, cand));
      }
    } else {
      sugestoes.push(montarSugestao(r.item, leitura, r.nota));
    }
  }
  if (sugestoes.length) return { faixa: "sugerir", leitura, sugestoes, ranking };
  return { faixa: "oferecer_ia", leitura, sugestoes: [], ranking };
}
