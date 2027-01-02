// Reconhecer a pergunta digitada no catálogo de perguntas prontas, SEM IA
// (rodada 217, vindo do protótipo tools/prototipos/jarvas-economico). Função
// pura, roda no aparelho, em menos de um milissegundo por pergunta.
//
// Caminho: normaliza o texto, tira o período ("ontem", "de segunda a sexta"),
// acha o produto do cadastro (semelhança da rodada 218), troca cada palavra
// pelo conceito do dia a dia (faturei, vendi, entrou viram VENDER), dá uma
// nota a cada pergunta do catálogo e decide a FAIXA:
//
//   responder     reconhecimento seguro: nota alta, folga sobre a segunda,
//                 nenhuma palavra que muda o sentido, nenhuma palavra
//                 corrigida por digitação e produto sem dúvida. Enquanto a
//                 resposta direta está desligada (saidaDaPergunta.js), vira a
//                 primeira opção do "Você quis dizer".
//   sugerir       "Você quis dizer" com até 3 perguntas do catálogo.
//   recusar       só palavras de outro assunto, todas conhecidas: a frase de
//                 fora do assunto, sem gastar.
//   conversa      cumprimento ou agradecimento: frase fixa no aparelho.
//   oferecer_ia   o resto: pergunta à IA, com confirmação.
//   vazia         nada para ler.
//
// Correções da seção "Reconhecimento" de specs/jarvas-economico.md: (a)
// palavras que mudam o sentido levam a "Você quis dizer"; (b) palavra corrigida
// por digitação nunca dá resposta direta, e palavra que já existe em português
// não é corrigida; (c) recusa local só com todas as palavras conhecidas; (d)
// continuação curta ("e ontem?") reaplica a última pergunta respondida
// (lerContinuacao); (e) lê do catálogo único, o que a pessoa pode ver; (f) e
// (g) estão nos testes de regressão e no spec.

import { normalizarPergunta, distanciaDeEdicao, errosAceitos } from "./textoDaPergunta";
import { extrairPeriodos } from "./periodoDaPergunta";
import { CATALOGO, rotuloDaPergunta } from "./catalogoPerguntas";
import { EXPRESSOES, NEUTRAS, CONCEITOS_LEVES, CONCEITOS_CONVERSA, conceitoDaPalavra, corrigirPalavra } from "./vocabularioDaPergunta";
import { CHAVE_DO_TIPO, periodoDoMenu } from "./periodosDoMenu";
import { palavrasDoNome, semelhanca } from "@/features/importacao/regras/semelhanca";

export const LIMIAR_RESPONDER = 0.85;
export const FOLGA_RESPONDER = 0.2;
export const LIMIAR_SUGERIR = 0.3;
export const MAX_SUGESTOES = 3;

const PENALIDADE_CONCEITO_ESTRANHO = 0.5;
const PENALIDADE_PALAVRA_DESCONHECIDA = 0.8;
const PENALIDADE_PALAVRA_CORRIGIDA = 0.95;
/** A continuação é curta: "e ontem?", "e o mês?", "e de coca?". */
const MAX_PALAVRAS_DA_CONTINUACAO = 5;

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
function extrairProduto(tokens, produtos) {
  const consulta = tokens.map((t, i) => {
    if (t.conceitoFixo || NEUTRAS.has(t.texto)) return null;
    const forma = palavrasDoNome(t.texto)[0];
    return forma ? { i, forma, doVocabulario: Boolean(conceitoDaPalavra(t.texto)), numero: ehNumero(forma) } : null;
  }).filter(Boolean);
  if (!consulta.length || !Array.isArray(produtos) || !produtos.length) return null;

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
  if (mesmos.length === 1) {
    return { produto: { id: melhor.produto.id, nome: melhor.produto.name }, candidatos: null, usadas: melhor.usadas, corrigida: melhor.corrigida };
  }
  return {
    produto: null,
    candidatos: mesmos.map((a) => ({ id: a.produto.id, nome: a.produto.name })),
    usadas: melhor.usadas,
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
  return t.trim().split(/\s+/).filter(Boolean).map((palavra) =>
    palavra.startsWith("§") ? { texto: palavra, conceitoFixo: palavra.slice(1) } : { texto: palavra },
  );
}

/** "receita do bolo" é prato, não faturamento (correção a). */
function falaDeReceitaDePrato(resto) {
  const m = /\breceitas? (?:de|do|da|dos|das) (\S+)/.exec(resto);
  return Boolean(m && !NEUTRAS.has(m[1]));
}

/**
 * Lê a pergunta: texto normalizado, períodos, produto, conceitos.
 * @param {string} pergunta
 * @param {{ produtos?: Array<{id:any, name:string}>, hoje?: string|null }} [contexto] hoje é o dia do estabelecimento
 */
export function lerPergunta(pergunta, { produtos = [], hoje = null } = {}) {
  const texto = normalizarPergunta(pergunta);
  const { periodos, futuro, resto } = extrairPeriodos(texto, hoje);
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

  return {
    texto,
    hoje,
    periodos,
    futuro,
    conceitos,
    desconhecidas,
    corrigidas,
    mudaSentido: conceitos.has("MUDA_SENTIDO") || falaDeReceitaDePrato(resto),
    produto: achado?.produto ?? null,
    candidatos: achado?.candidatos ?? null,
  };
}

// ── Nota de cada pergunta do catálogo ─────────────────────────────
const nomeDoConceito = (alt) => alt.split(":")[0];
const forcaDoConceito = (alt) => Number(alt.split(":")[1] ?? 1);
const PERIODOS_DE_AGORA = new Set(["hoje", "agora"]);

export function notaDaPergunta(item, leitura) {
  // Pergunta com período só responde os períodos que o retrato tem: "semana
  // passada" ou "novembro" nunca viram "Quanto vendi hoje?".
  // Parte do dia ("ontem de manhã") também não: o retrato tem o dia inteiro.
  if (item.periodo === "usa" && leitura.periodos.length) {
    const chave = CHAVE_DO_TIPO[leitura.periodos[0].tipo];
    if (!chave || !item.periodos.includes(chave)) return 0;
    if (leitura.periodos.some((p) => p.parteDoDia)) return 0;
  }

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

  if (item.periodo !== "usa") {
    const aceitos = new Set(item.periodosAceitos ?? []);
    const outro = leitura.periodos.some((p) => !PERIODOS_DE_AGORA.has(p.tipo) && !aceitos.has(p.tipo));
    if (outro) nota *= 0.5; // "o que estava acabando semana passada": não há histórico
  }
  if (item.periodo === "usa" && leitura.periodos.length > 1) nota *= 0.6; // "hoje contra ontem" não é a comparação fixa
  if (leitura.futuro && item.classe === "A") nota *= 0.2; // previsão não está no catálogo
  return Math.round(nota * 1000) / 1000;
}

// ── Opção (o que a tela mostra) ───────────────────────────────────
function montarOpcao(item, leitura, nota, produto = leitura.produto) {
  // A pergunta sem período ("o melhor dia do mês") guarda o período dito quando
  // é um dos que ela aceita, para a tela e a regressão verem o que foi lido.
  const dito = leitura.periodos[0] ?? null;
  const periodoLido = item.periodo === "usa" || item.periodosAceitos?.includes(dito?.tipo) ? dito : null;
  const chavePeriodo = item.periodo === "usa" ? (periodoLido ? CHAVE_DO_TIPO[periodoLido.tipo] : item.periodos[0]) : null;
  const p = chavePeriodo ? periodoDoMenu(chavePeriodo, { hoje: leitura.hoje }, { comData: true }) : null;
  const produtoDaOpcao = item.produto === "exige" ? produto : null;
  return {
    id: item.id,
    rotulo: rotuloDaPergunta(item, p, produtoDaOpcao),
    nota,
    chavePeriodo,
    periodo: periodoLido,
    produto: produtoDaOpcao,
  };
}

/**
 * @param {string} pergunta
 * @param {{ catalogo?: object[], produtos?: Array<{id:any, name:string}>, hoje?: string|null }} [contexto]
 *   catalogo: as perguntas que a pessoa pode ver (acessoAoJarvas.perguntasVisiveis)
 */
export function reconhecerPergunta(pergunta, contexto = {}) {
  const { catalogo = CATALOGO } = contexto;
  const leitura = lerPergunta(pergunta, contexto);
  if (!leitura.texto) return { faixa: "vazia", leitura, sugestoes: [] };

  const ranking = catalogo
    .map((item) => ({ item, nota: notaDaPergunta(item, leitura) }))
    .filter((r) => r.nota > 0)
    .sort((a, b) => b.nota - a.nota);

  const temForaDoAssunto = leitura.conceitos.has("FORA");
  const temNegocio = [...leitura.conceitos.keys()].some(
    (c) => c !== "FORA" && !CONCEITOS_LEVES.has(c) && !CONCEITOS_CONVERSA.has(c),
  );
  // Correção (c): recusa sem gastar só quando o reconhecedor conhece toda
  // palavra; uma palavra desconhecida pode ser o negócio que ele não sabe ler.
  if (temForaDoAssunto && !temNegocio && !leitura.desconhecidas.length && !leitura.corrigidas) {
    return { faixa: "recusar", leitura, sugestoes: [], ranking };
  }

  const [primeiro, segundo] = ranking;
  const ambiguo = Boolean(leitura.candidatos) && primeiro?.item.produto === "exige";
  const seguro = Boolean(primeiro) &&
    primeiro.nota >= LIMIAR_RESPONDER &&
    (segundo?.nota ?? 0) <= primeiro.nota - FOLGA_RESPONDER &&
    !ambiguo && !temForaDoAssunto && !leitura.mudaSentido && !leitura.corrigidas;

  if (seguro && primeiro.item.id === "cumprimento") {
    const agradeceu = leitura.conceitos.has("AGRADECIMENTO") && !leitura.conceitos.has("SAUDACAO");
    return { faixa: "conversa", variante: agradeceu ? "agradecimento" : "saudacao", leitura, sugestoes: [], ranking };
  }

  const sugestoes = [];
  for (const r of ranking) {
    if (r.nota < LIMIAR_SUGERIR || sugestoes.length >= MAX_SUGESTOES) break;
    if (r.item.id === "cumprimento") continue;
    if (r.item.produto === "exige" && leitura.candidatos) {
      for (const cand of leitura.candidatos) {
        if (sugestoes.length < MAX_SUGESTOES) sugestoes.push(montarOpcao(r.item, leitura, r.nota, cand));
      }
    } else {
      sugestoes.push(montarOpcao(r.item, leitura, r.nota));
    }
  }

  if (seguro) return { faixa: "responder", leitura, resposta: sugestoes[0], sugestoes, ranking };
  if (sugestoes.length) return { faixa: "sugerir", leitura, sugestoes, ranking };
  return { faixa: "oferecer_ia", leitura, sugestoes: [], ranking };
}

/**
 * Correção (d): "e ontem?", "e o mês?", "e de coca?" reaplicam a última
 * pergunta respondida com o período ou o produto novo, em vez de ir à IA.
 * Só vale quando a frase começa com "e", é curta e não traz nada além do
 * período, do produto e de palavras neutras. Devolve a opção ou null.
 * @param {string} pergunta
 * @param {{ id: string, chavePeriodo?: string|null, produto?: object|null }|null} ultima
 * @param {{ hoje?: string|null, produtos?: object[], catalogo?: object[] }} [contexto]
 */
export function lerContinuacao(pergunta, ultima, { hoje = null, produtos = [], catalogo = CATALOGO } = {}) {
  if (!ultima?.id) return null;
  const item = catalogo.find((c) => c.id === ultima.id);
  if (!item) return null;
  const texto = normalizarPergunta(pergunta);
  if (!/^e(\s|$)/.test(texto)) return null;
  const semE = texto.replace(/^e\s*/, "");
  if (!semE || semE.split(" ").length > MAX_PALAVRAS_DA_CONTINUACAO) return null;

  const { periodos, futuro, resto } = extrairPeriodos(semE, hoje);
  if (futuro || periodos.length > 1) return null;
  const tokens = separarEmTokens(resto);
  const achado = item.produto === "exige" ? extrairProduto(tokens, produtos) : null;
  const sobra = tokens.filter((t, i) => !achado?.usadas.has(i) && !NEUTRAS.has(t.texto) && t.conceitoFixo !== "LEVE");
  if (sobra.length) return null;

  let chavePeriodo = ultima.chavePeriodo ?? null;
  let produto = ultima.produto ?? null;
  let mudou = false;
  if (periodos.length === 1) {
    const chave = CHAVE_DO_TIPO[periodos[0].tipo];
    if (item.periodo !== "usa" || !chave || !item.periodos.includes(chave) || periodos[0].parteDoDia) return null;
    chavePeriodo = chave;
    mudou = true;
  }
  if (achado) {
    if (!achado.produto) return null; // dois produtos parecidos: melhor perguntar
    produto = achado.produto;
    mudou = true;
  }
  if (!mudou) return null;
  const p = chavePeriodo ? periodoDoMenu(chavePeriodo, { hoje }, { comData: true }) : null;
  return {
    id: item.id,
    rotulo: rotuloDaPergunta(item, p, item.produto === "exige" ? produto : null),
    nota: 1,
    chavePeriodo,
    periodo: periodos[0] ?? null,
    produto: item.produto === "exige" ? produto : null,
  };
}
