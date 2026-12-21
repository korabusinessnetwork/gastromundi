// ──────────────────────────────────────────────────────────────────
// Leitura do cardápio para o Jarvas (rodada 218). Funções puras.
//
// Reaproveita as regras do importador de PDF (pdfCardapio.js: o preço no
// fim da linha e a seção em caixa alta) sem mudar a função que a aba
// Importar e Exportar usa. O que entra de novo:
//   - TAMANHOS: "Pizza Calabresa P" vira { base, tamanho }, e a linha com
//     o preço de cada tamanho ("Pizza Calabresa P 40,00 M 50,00 G 60,00")
//     vira um item por tamanho. Só tamanho por letra ou palavra (P, M, G,
//     GG, Broto, Pequena, Média, Grande, Família, Gigante): volume (350ml,
//     600ml) é produto diferente, não tamanho.
//   - A NOTA DA LEITURA: "boa", "confusa" ou "vazia". É ela que decide se
//     a leitura grátis bastou ou se o Jarvas oferece uma leitura mais forte.
// ──────────────────────────────────────────────────────────────────

import { parsearPrecoBR, LIMITE_LINHAS } from "./planilha";
import { separarNomePreco, pareceCategoria, limparCategoria, CATEGORIA_PADRAO } from "./pdfCardapio";

// Nome do tamanho como ele aparece no produto cadastrado.
const TAMANHOS = {
  p: "P", m: "M", g: "G", gg: "GG",
  broto: "Broto",
  pequena: "Pequena", pequeno: "Pequeno",
  media: "Média", medio: "Médio",
  grande: "Grande",
  familia: "Família",
  gigante: "Gigante",
};

const semAcento = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** O tamanho escrito como o sistema grava, ou null quando a palavra não é tamanho. */
function tamanhoDe(palavra) {
  return TAMANHOS[semAcento(palavra).trim()] ?? null;
}

// Tamanho no fim do nome, separado por espaço, traço ou parêntese: "Pizza P",
// "Pizza (GG)", "Pizza - Grande". O teto de 120 letras limita a volta do
// `.*?` (o nome de produto do cadastro tem 80).
const RE_TAMANHO_NO_FIM = /^(.*?)[\s\-–([]+([A-Za-zÀ-ÿ]{1,8})\s*[)\]]?$/;

/**
 * Separa o tamanho do fim do nome.
 * @param {string} nome
 * @returns {{ base: string, tamanho: string }|null}
 */
export function separarTamanho(nome) {
  const texto = String(nome ?? "").replace(/\s+/g, " ").trim();
  if (!texto || texto.length > 120) return null;
  const m = texto.match(RE_TAMANHO_NO_FIM);
  if (!m) return null;
  const tamanho = tamanhoDe(m[2]);
  if (!tamanho) return null;
  const base = m[1].replace(/[\s\-–([]+$/, "").trim();
  if (!/[A-Za-zÀ-ÿ]{2,}/.test(base)) return null;
  return { base, tamanho };
}

// Um par "tamanho preço": "P 40,00", "Grande: R$ 18,50". Os grupos são
// limitados como no leitor de preço (pdfCardapio.js), para uma linha enorme
// de dígitos não custar tempo quadrático.
const RE_PAR_TAMANHO_PRECO = /(^|[\s|/;:])([A-Za-zÀ-ÿ]{1,8})\s*:?\s*(?:r\$\s*)?(\d{1,6}(?:\.\d{3})?,\d{2})(?=$|[\s|/;])/gi;

/**
 * Uma linha com o preço de cada tamanho vira um preço por tamanho. Precisa de
 * pelo menos dois tamanhos e de um nome antes do primeiro.
 * @param {string} linha
 * @returns {{ nome: string, precos: Array<{tamanho: string, preco: number}> }|null}
 */
export function separarTamanhosNaLinha(linha) {
  const texto = String(linha ?? "").replace(/\s+/g, " ").trim();
  if (!texto || texto.length > 300) return null;

  const pares = [];
  let primeiro = -1;
  for (const m of texto.matchAll(RE_PAR_TAMANHO_PRECO)) {
    const tamanho = tamanhoDe(m[2]);
    if (!tamanho) continue;
    const preco = parsearPrecoBR(m[3]);
    if (preco === null || preco <= 0) continue;
    if (primeiro < 0) primeiro = m.index + m[1].length;
    pares.push({ tamanho, preco });
  }
  if (pares.length < 2) return null;

  const nome = texto.slice(0, primeiro).replace(/[\s.·•–,:|/-]+$/, "").trim();
  if (!nome || !/[A-Za-zÀ-ÿ]{2,}/.test(nome)) return null;
  return { nome, precos: pares };
}

/**
 * Organiza as linhas do PDF em itens: { nome, preco, secao, linha }. A seção
 * é a última linha em caixa alta antes do item (null se não houver), e
 * `linha` é a posição da linha de onde o item saiu (a nota da leitura usa).
 * @param {string[]} linhas
 * @returns {{ itens: Array<{nome:string, preco:number, secao:string|null, linha:number}>, avisos: string[] }}
 */
export function extrairItensDoCardapio(linhas) {
  const lista = Array.isArray(linhas) ? linhas : [];
  const itens = [];
  const avisos = [];
  let secao = null;

  for (let i = 0; i < lista.length; i++) {
    if (itens.length >= LIMITE_LINHAS) {
      avisos.push(`O PDF é muito grande, li os primeiros ${LIMITE_LINHAS} itens.`);
      break;
    }
    const tamanhos = separarTamanhosNaLinha(lista[i]);
    if (tamanhos) {
      for (const { tamanho, preco } of tamanhos.precos) {
        itens.push({ nome: `${tamanhos.nome} ${tamanho}`, preco, secao, linha: i });
      }
      continue;
    }
    const np = separarNomePreco(lista[i]);
    if (np) {
      itens.push({ nome: np.nome, preco: np.preco, secao, linha: i });
      continue;
    }
    if (pareceCategoria(lista[i])) secao = limparCategoria(lista[i]);
  }

  if (itens.length === 0) avisos.push("Não encontrei itens com preço nesse PDF.");
  return { itens, avisos };
}

/**
 * Passa os produtos de uma leitura por IA (normalizarItensIA, no formato
 * { name, price, category }) para o formato dos itens.
 * @param {Array<{name:string, price:number, category:string}>} produtos
 */
export function itensDaLeituraIA(produtos) {
  return (Array.isArray(produtos) ? produtos : []).map((p, i) => ({
    nome: p.name,
    preco: p.price,
    secao: p.category && p.category !== CATEGORIA_PADRAO ? p.category : null,
    linha: i,
  }));
}

// Proporções da nota da leitura.
const MINIMO_DE_LINHAS_ENTENDIDAS = 0.6; // das linhas que têm preço
const MAXIMO_DE_NOMES_ESTRANHOS = 0.2; // dos itens

const RE_PRECO_EM_QUALQUER_LUGAR = /\d,\d{2}/;

function nomeEstranho(nome) {
  const texto = String(nome ?? "").trim();
  const letras = (texto.match(/[A-Za-zÀ-ÿ]/g) || []).length;
  if (letras < 2) return true;
  return letras / texto.replace(/\s/g, "").length < 0.5;
}

/**
 * A nota da leitura: "vazia" sem itens; "confusa" quando muita linha com
 * preço ficou sem virar item (layout em colunas, por exemplo) ou quando muitos
 * nomes não parecem nome (OCR que errou); "boa" no resto.
 * @param {Array<{nome:string, linha?:number}>} itens
 * @param {string[]} [linhas] as linhas lidas, quando a leitura foi do texto do PDF
 * @returns {"vazia"|"confusa"|"boa"}
 */
export function avaliarLeitura(itens, linhas) {
  const lista = Array.isArray(itens) ? itens : [];
  if (lista.length === 0) return "vazia";

  const estranhos = lista.filter((i) => nomeEstranho(i.nome)).length;
  if (estranhos / lista.length > MAXIMO_DE_NOMES_ESTRANHOS) return "confusa";

  if (Array.isArray(linhas)) {
    const comPreco = linhas.filter((l) => RE_PRECO_EM_QUALQUER_LUGAR.test(String(l ?? ""))).length;
    const entendidas = new Set(lista.map((i) => i.linha)).size;
    if (comPreco > 0 && entendidas / comPreco < MINIMO_DE_LINHAS_ENTENDIDAS) return "confusa";
  }
  return "boa";
}
