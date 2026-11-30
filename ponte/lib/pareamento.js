// Pareamento do celular do garçom (contrato em .full-auto/CONTRATOS.md, seção 2).
// O Kora Printer mostra um código de 6 dígitos, válido por 5 minutos; o celular
// manda o código e recebe o token. Cinco erros seguidos anulam o código: com
// 6 dígitos, adivinhar levaria em média 500 mil tentativas, e o limite corta
// isso em 5. Puro: o servidor guarda o estado em memória.

import crypto from "node:crypto";

export const VALIDADE_CODIGO_MS = 5 * 60 * 1000;
export const MAX_ERROS = 5;

const sortearCodigo = () => String(crypto.randomInt(0, 1000000)).padStart(6, "0");

/** Novo código (anula o anterior). */
export function gerarCodigo(agora = Date.now(), sortear = sortearCodigo) {
  return { codigo: sortear(), expiraEm: agora + VALIDADE_CODIGO_MS, erros: 0 };
}

/**
 * Confere o código digitado no celular.
 * @returns {{ status: 200|401|429, estado: object|null, erro?: string }}
 */
export function conferirCodigo(estado, digitado, agora = Date.now()) {
  const codigo = String(digitado ?? "").replace(/\D/g, "");
  if (!estado || agora > estado.expiraEm) {
    return { status: 401, estado: null, erro: "Código errado ou vencido. Gere um novo no Kora Printer." };
  }
  const igual = codigo.length === 6
    && crypto.timingSafeEqual(Buffer.from(codigo), Buffer.from(estado.codigo));
  if (igual) return { status: 200, estado: null }; // usado uma vez só
  const erros = estado.erros + 1;
  if (erros >= MAX_ERROS) {
    return { status: 429, estado: null, erro: "Muitas tentativas erradas. Gere um novo código no Kora Printer." };
  }
  return { status: 401, estado: { ...estado, erros }, erro: "Código errado ou vencido. Gere um novo no Kora Printer." };
}

/** Nome do aparelho, limpo, para o log. */
export function nomeDoAparelho(texto) {
  return String(texto ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 60) || "celular sem nome";
}
