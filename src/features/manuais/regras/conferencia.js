import MODULOS from "@/constants/modulos";
import { posicaoDaArea } from "./areas";

/**
 * Conferência do formato dos manuais (contrato com as rodadas 227 e 228):
 *
 *   { id: "kebab-case-unico", area, titulo, resumo,
 *     modulo: null ou um valor de MODULOS,
 *     tela: null ou { rotulo, rota },
 *     secoes: [{ titulo, passos: ["frase", ...], dica?: "frase" }] }
 *
 * `validarManuais` devolve a lista de problemas em português, um por linha,
 * para o teste do conteúdo mostrar o que corrigir. `manuaisValidos` é o que a
 * página usa: deixa de fora o artigo com problema, em vez de derrubar a Gestão
 * por causa de um texto.
 */

const ID_KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
// Rota de tela do próprio sistema: começa com uma barra só e não tem
// protocolo, então o botão "Ir para" nunca leva para fora do sistema.
const ROTA_INTERNA = /^\/(?!\/)[a-z0-9\-/]*$/;
const MODULOS_VALIDOS = new Set(Object.values(MODULOS));

const textoPreenchido = (valor) => typeof valor === "string" && valor.trim() !== "";

function errosDaTela(tela) {
  if (tela === null) return [];
  if (!tela || typeof tela !== "object") return ["tela precisa ser null ou { rotulo, rota }"];
  const erros = [];
  if (!textoPreenchido(tela.rotulo)) erros.push("tela sem rótulo");
  if (typeof tela.rota !== "string" || !ROTA_INTERNA.test(tela.rota)) {
    erros.push(`a rota da tela (${String(tela.rota)}) precisa ser uma rota do sistema, como /app/pdv`);
  }
  // secao (opcional): a seção da Gestão que o botão abre, quando a tela é a
  // própria Gestão, onde o manual já está.
  if (tela.secao !== undefined && !(tela.rota === "/app/admin" && /^[a-z_]+$/.test(String(tela.secao)))) {
    erros.push("secao da tela só vale para a Gestão (/app/admin), com o id de uma seção dela");
  }
  return erros;
}

function errosDaSecao(secao, i) {
  const onde = `seção ${i + 1}`;
  if (!secao || typeof secao !== "object") return [`${onde} não é uma seção`];
  const erros = [];
  if (!textoPreenchido(secao.titulo)) erros.push(`${onde} sem título`);
  if (!Array.isArray(secao.passos) || secao.passos.length === 0) {
    erros.push(`${onde} sem passos`);
  } else if (!secao.passos.every(textoPreenchido)) {
    erros.push(`${onde} com passo vazio`);
  }
  if (secao.dica !== undefined && !textoPreenchido(secao.dica)) erros.push(`${onde} com dica vazia`);
  return erros;
}

/** Problemas de um artigo isolado, sem olhar os outros. */
function errosDoArtigo(artigo) {
  if (!artigo || typeof artigo !== "object") return ["não é um artigo"];
  const erros = [];
  if (typeof artigo.id !== "string" || !ID_KEBAB.test(artigo.id)) {
    erros.push("id precisa ser kebab-case, como abrir-o-caixa");
  }
  if (posicaoDaArea(artigo.area) === -1) erros.push(`área desconhecida (${String(artigo.area)})`);
  if (!textoPreenchido(artigo.titulo)) erros.push("sem título");
  if (!textoPreenchido(artigo.resumo)) erros.push("sem resumo");
  if (artigo.modulo !== null && !MODULOS_VALIDOS.has(artigo.modulo)) {
    erros.push(`módulo precisa ser null ou um de src/constants/modulos.js (veio ${String(artigo.modulo)})`);
  }
  erros.push(...errosDaTela(artigo.tela));
  if (!Array.isArray(artigo.secoes) || artigo.secoes.length === 0) {
    erros.push("sem seções");
  } else {
    artigo.secoes.forEach((secao, i) => erros.push(...errosDaSecao(secao, i)));
  }
  return erros;
}

const nomeDoArtigo = (artigo, i) =>
  typeof artigo?.id === "string" && artigo.id ? artigo.id : `artigo ${i + 1}`;

/**
 * @param {unknown} lista
 * @returns {string[]} um problema por linha; vazio quando está tudo no formato
 */
export function validarManuais(lista) {
  if (!Array.isArray(lista)) return ["a lista de manuais precisa ser uma lista"];
  const problemas = [];
  const vistos = new Set();
  lista.forEach((artigo, i) => {
    const nome = nomeDoArtigo(artigo, i);
    for (const erro of errosDoArtigo(artigo)) problemas.push(`${nome}: ${erro}`);
    if (typeof artigo?.id === "string" && artigo.id) {
      if (vistos.has(artigo.id)) problemas.push(`${nome}: id repetido, cada artigo precisa do seu`);
      vistos.add(artigo.id);
    }
  });
  return problemas;
}

/** Os artigos que a página mostra: sem problema e sem id repetido (fica o primeiro). */
export function manuaisValidos(lista) {
  if (!Array.isArray(lista)) return [];
  const vistos = new Set();
  return lista.filter((artigo) => {
    if (errosDoArtigo(artigo).length > 0 || vistos.has(artigo.id)) return false;
    vistos.add(artigo.id);
    return true;
  });
}
