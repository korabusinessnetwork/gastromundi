// ──────────────────────────────────────────────────────────────────
// Texto da pergunta do Jarvas, normalizado para o reconhecimento sem IA
// (protótipo da rodada 217). Função pura.
//
// O que faz, nesta ordem:
//   1. Forma do modelo (NFKC), sem caracteres invisíveis, sem acento, minúsculas.
//   2. Letra repetida três vezes ou mais vira uma ("oiii", "vendaaas").
//   3. Pontuação vira espaço; a barra e os dois-pontos entre números ficam
//      (15/11, 12:30), o "%" fica colado no número.
//   4. Abreviação de conversa vira a palavra inteira (hj, qto, vc, cx, fds).
// ──────────────────────────────────────────────────────────────────

const ABREVIACOES = {
  hj: "hoje", hje: "hoje", hoj: "hoje",
  ont: "ontem", onte: "ontem", onti: "ontem",
  qto: "quanto", qnto: "quanto", qnt: "quanto", qt: "quanto", qtd: "quantidade", qtde: "quantidade",
  qtos: "quantos", qntos: "quantos", qnts: "quantos", qts: "quantos",
  qtas: "quantas", qntas: "quantas",
  q: "que", oq: "o que", oque: "o que", ql: "qual", qdo: "quando",
  vc: "voce", vcs: "voces", ce: "voce",
  tb: "tambem", tbm: "tambem", pq: "por que", pk: "por que", porque: "por que",
  p: "para", pra: "para", pro: "para o", pros: "para os", pras: "para as",
  td: "tudo", tds: "todos", mt: "muito", mto: "muito", mta: "muita",
  cx: "caixa", prod: "produto", prods: "produtos",
  fds: "fim de semana", msm: "mesmo", agr: "agora", dps: "depois",
  ta: "esta", tah: "esta", to: "estou", tao: "estao",
  cade: "onde esta", cmo: "como", cm: "como",
  obg: "obrigado", obgd: "obrigado", obgda: "obrigada", brigado: "obrigado", vlw: "valeu",
  blz: "beleza", eai: "e ai", ola: "oi", oie: "oi",
  ult: "ultimo", ultm: "ultimo", n: "nao", nd: "nada",
};

/**
 * @param {string} texto
 * @returns {string} a pergunta normalizada, palavras separadas por um espaço
 */
export function normalizarPergunta(texto) {
  const base = String(texto ?? "")
    .normalize("NFKC")
    .replace(/\p{Cf}/gu, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/([a-z])\1{2,}/g, "$1")
    .replace(/(\d)[/:](?=\d)/g, "$1§") // guarda a barra e os dois-pontos entre números
    .replace(/(\d)\s*%/g, "$1%")
    .replace(/[^a-z0-9§%]+/g, " ")
    .replace(/§/g, "/")
    .trim();
  if (!base) return "";
  return base
    .split(/\s+/)
    .map((p) => ABREVIACOES[p] ?? p)
    .join(" ");
}

/**
 * Distância de edição com troca de letras vizinhas (Damerau, versão simples).
 * Para no teto: devolve teto + 1 quando passa dele, que é o que interessa.
 */
export function distanciaDeEdicao(a, b, teto = 2) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > teto) return teto + 1;
  const linhas = a.length + 1;
  const colunas = b.length + 1;
  const d = Array.from({ length: linhas }, (_, i) => {
    const linha = new Array(colunas).fill(0);
    linha[0] = i;
    return linha;
  });
  for (let j = 0; j < colunas; j++) d[0][j] = j;
  for (let i = 1; i < linhas; i++) {
    let menorDaLinha = Infinity;
    for (let j = 1; j < colunas; j++) {
      const custo = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + custo);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
      menorDaLinha = Math.min(menorDaLinha, d[i][j]);
    }
    if (menorDaLinha > teto) return teto + 1;
  }
  return d[a.length][b.length];
}

/** Quantos erros de digitação uma palavra deste tamanho aguenta. */
export function errosAceitos(palavra) {
  if (palavra.length >= 8) return 2;
  if (palavra.length >= 4) return 1;
  return 0;
}
