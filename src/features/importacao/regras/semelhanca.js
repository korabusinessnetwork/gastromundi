// ──────────────────────────────────────────────────────────────────
// Semelhança entre nomes de produto (rodada 218, Jarvas cadastra o
// cardápio). Função pura, sem IA: o Jarvas compara cada item do PDF com o
// que já está cadastrado e decide se é igual, parecido ou novo.
//
// Como compara:
//   1. Normaliza o nome em PALAVRAS: sem acento, minúsculas, pontuação vira
//      espaço, número separado da unidade ("350ml" vira "350"), a unidade
//      logo depois de um número (ml, l, g, kg, un) e as palavras de ligação
//      (de, da, com) saem, e o
//      plural vira singular ("porções" vira "porcao").
//   2. IGUAL é a mesma sequência de palavras, grudadas (a CHAVE). Assim
//      "X-Bacon", "X Bacon" e "XBacon" são o mesmo nome.
//   3. PARECIDO é a nota por palavras: cada palavra de um nome casa com
//      uma do outro quando é a mesma ou, nas palavras de 5 letras ou mais,
//      quando as letras são quase as mesmas (pares de letras, coeficiente de
//      Dice >= 0,75: "calabresa" e "calabreza"). A nota é a média de duas
//      contas: quanto do nome MENOR está no outro (cobre "Coca 350" dentro
//      de "Coca-Cola lata 350ml") e quanto os dois têm em comum no total
//      (impede que um nome curto pareça com tudo).
//   4. Duas travas: só uma letra em comum (o "X" de "X-Bacon" e "X-Salada")
//      não conta, e números diferentes são produtos diferentes ("Coca 350"
//      e "Coca 600").
//
// O LIMIAR (0,65) foi medido nos pares do dono e nos que não podem juntar:
// o menor par parecido é "Coca 350" com "Coca-Cola lata 350ml" (0,75) e o
// maior par diferente é "Hambúrguer Artesanal Bacon" com "Hambúrguer
// Artesanal Salada" (0,58). O limiar fica entre os dois, mais perto do
// diferente: perguntar à toa custa um toque da pessoa, e não perguntar cria
// um produto duplicado no cardápio.
// ──────────────────────────────────────────────────────────────────

export const LIMIAR_PARECIDO = 0.65;

// Pares de letras quase iguais numa palavra longa (erro de digitação ou do OCR).
const LIMIAR_LETRAS = 0.75;
const MIN_LETRAS_PARA_APROXIMAR = 5;

const PALAVRAS_DE_LIGACAO = new Set([
  "a", "o", "as", "os", "e", "de", "da", "do", "das", "dos", "com", "c", "no", "na", "nos", "nas", "em", "ao", "aos",
]);
const UNIDADES = new Set([
  "ml", "l", "lt", "lts", "litro", "litros", "g", "gr", "grs", "grama", "gramas", "kg", "un", "und", "unid", "unidade", "unidades",
]);

const ehNumero = (palavra) => /^\d+(\.\d+)?$/.test(palavra);

/** Plural simples do português para o singular. Os dois lados passam pela mesma regra. */
function singular(palavra) {
  if (palavra.length <= 3 || ehNumero(palavra)) return palavra;
  if (palavra.endsWith("oes") || palavra.endsWith("aes")) return palavra.slice(0, -3) + "ao";
  if (palavra.length > 4 && palavra.endsWith("ais")) return palavra.slice(0, -3) + "al";
  if (palavra.length > 4 && palavra.endsWith("eis")) return palavra.slice(0, -3) + "el";
  if (palavra.length > 4 && (palavra.endsWith("res") || palavra.endsWith("zes"))) return palavra.slice(0, -2);
  if (palavra.endsWith("s") && !palavra.endsWith("ss")) return palavra.slice(0, -1);
  return palavra;
}

/**
 * O nome em palavras normalizadas (ver o topo do arquivo).
 * @param {string} nome
 * @returns {string[]}
 */
export function palavrasDoNome(nome) {
  const texto = String(nome ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(/(\d)([a-z])/g, "$1 $2")
    .replace(/([a-z])(\d)/g, "$1 $2")
    .replace(/[^a-z0-9.]+/g, " ");

  const palavras = [];
  let anteriorEraNumero = false;
  for (const crua of texto.split(" ")) {
    const p = crua.replace(/^\.+|\.+$/g, "");
    if (!p) continue;
    // A unidade só sai depois de um número ("350 ml"): o "G" de "Pizza G" é tamanho.
    const ehUnidade = anteriorEraNumero && UNIDADES.has(p);
    anteriorEraNumero = ehNumero(p);
    if (ehUnidade || PALAVRAS_DE_LIGACAO.has(p)) continue;
    palavras.push(ehNumero(p) ? String(Number(p)) : singular(p));
  }
  return palavras;
}

/** A chave do nome: as palavras grudadas. Mesma chave é o mesmo nome. */
export function chaveDoNome(nome) {
  return palavrasDoNome(nome).join("");
}

function paresDeLetras(palavra) {
  const pares = [];
  for (let i = 0; i < palavra.length - 1; i++) pares.push(palavra.slice(i, i + 2));
  return pares;
}

/** Coeficiente de Dice dos pares de letras (0 a 1). */
function letrasEmComum(a, b) {
  const pa = paresDeLetras(a);
  const pb = paresDeLetras(b);
  if (!pa.length || !pb.length) return 0;
  const restantes = [...pb];
  let comuns = 0;
  for (const par of pa) {
    const i = restantes.indexOf(par);
    if (i >= 0) { comuns += 1; restantes.splice(i, 1); }
  }
  return (2 * comuns) / (pa.length + pb.length);
}

function palavrasCasam(a, b) {
  if (a === b) return true;
  if (ehNumero(a) || ehNumero(b)) return false;
  if (a.length < MIN_LETRAS_PARA_APROXIMAR || b.length < MIN_LETRAS_PARA_APROXIMAR) return false;
  return letrasEmComum(a, b) >= LIMIAR_LETRAS;
}

const arredondar = (n) => Math.round(n * 10000) / 10000;

/**
 * Nota de semelhança entre dois nomes, de 0 (nada a ver) a 1 (mesmo nome).
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function semelhanca(a, b) {
  const pa = palavrasDoNome(a);
  const pb = palavrasDoNome(b);
  if (!pa.length || !pb.length) return 0;
  if (pa.join("") === pb.join("")) return 1;

  const numerosA = pa.filter(ehNumero).sort();
  const numerosB = pb.filter(ehNumero).sort();
  if (numerosA.length && numerosB.length && numerosA.join("|") !== numerosB.join("|")) return 0;

  // A lista menor procura na maior, para a nota não depender da ordem.
  const [menor, maior] = pa.length <= pb.length ? [pa, pb] : [pb, pa];
  const livres = [...maior];
  let casadas = 0;
  let significativa = false;
  for (const palavra of menor) {
    const i = livres.findIndex((outra) => palavrasCasam(palavra, outra));
    if (i < 0) continue;
    casadas += 1;
    if (palavra.length >= 3 || ehNumero(palavra)) significativa = true;
    livres.splice(i, 1);
  }
  if (!casadas || !significativa) return 0;

  const doMenor = casadas / menor.length;
  const emComum = casadas / (pa.length + pb.length - casadas);
  return arredondar((doMenor + emComum) / 2);
}

/** Ligado é o que não está marcado como desligado (sem a informação, conta como ligado). */
const ligado = (e) => e?.active !== false;

/**
 * Procura no cadastro o produto igual (mesma chave) ou o mais parecido
 * (nota a partir do limiar). O igual ganha sempre. No empate (o mesmo nome
 * duas vezes no cadastro, ou a mesma nota), fica o ligado: o duplicado antigo
 * e desligado costuma ter o id menor e vir primeiro na lista (ajuste 4 da
 * revisão da rodada 218).
 * @param {string} nome
 * @param {Array<{id:any, name:string, active?:boolean}>} existentes
 * @returns {{ tipo: "igual"|"parecido", existente: object, nota: number }|null}
 */
export function acharNoCadastro(nome, existentes) {
  const lista = Array.isArray(existentes) ? existentes : [];
  const chave = chaveDoNome(nome);
  if (!chave) return null;

  const iguais = lista.filter((e) => chaveDoNome(e?.name) === chave);
  const igual = iguais.find(ligado) ?? iguais[0];
  if (igual) return { tipo: "igual", existente: igual, nota: 1 };

  let melhor = null;
  for (const e of lista) {
    const nota = semelhanca(nome, e?.name);
    if (nota < LIMIAR_PARECIDO) continue;
    const ganha = !melhor || nota > melhor.nota || (nota === melhor.nota && ligado(e) && !ligado(melhor.existente));
    if (ganha) melhor = { tipo: "parecido", existente: e, nota };
  }
  return melhor;
}
