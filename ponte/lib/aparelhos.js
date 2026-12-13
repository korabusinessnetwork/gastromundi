// Um token por celular (P-02 da revisão de 2026-12). Antes, o pareamento
// entregava a chave da casa a todo celular, e não havia como cortar um
// celular perdido ou de quem saiu sem desligar todos. Agora cada celular
// recebe a própria chave, a janela do Kora Printer lista os celulares e
// desliga um por um. A chave da casa continua valendo para o link do Palm
// que o caixa mostra e para os celulares pareados antes desta versão.
// Puro: o servidor guarda o resultado no config.

import crypto from "node:crypto";
import { tokenValido } from "./http.js";
import { nomeDoAparelho } from "./pareamento.js";

export const MAX_APARELHOS = 50;

/** Celular novo, com id público e chave própria. */
export function novoAparelho({ nome, agora = new Date() } = {}) {
  return {
    id: `ap-${crypto.randomBytes(4).toString("hex")}`,
    nome: nomeDoAparelho(nome),
    token: crypto.randomBytes(16).toString("hex"),
    criadoEm: agora.toISOString(),
  };
}

const lista = (config) => (Array.isArray(config?.aparelhos) ? config.aparelhos : []);

/** Config novo com o celular guardado; passando de 50, sai o mais antigo. */
export function registrarAparelho(config, aparelho) {
  const todos = [...lista(config), aparelho];
  return { ...config, aparelhos: todos.slice(-MAX_APARELHOS) };
}

/** De quem é a chave recebida: da casa, de um celular, ou de ninguém. */
export function acessoDoToken(config, recebido) {
  if (typeof recebido !== "string" || !recebido) return null;
  if (tokenValido(recebido, config?.token)) return { tipo: "casa" };
  const dono = lista(config).find((a) => tokenValido(recebido, a?.token));
  return dono ? { tipo: "aparelho", id: dono.id } : null;
}

/** Chave da prova do desafio: a do celular que pediu, ou a da casa. */
export function tokenDaProva(config, idAparelho) {
  const dono = idAparelho ? lista(config).find((a) => a?.id === idAparelho) : null;
  return dono?.token ?? config?.token;
}

/** Config novo sem o celular. */
export function desligarAparelho(config, id) {
  return { ...config, aparelhos: lista(config).filter((a) => a?.id !== id) };
}

/** O que a janela mostra: nome e quando foi ligado, nunca a chave. */
export function listaDeAparelhos(config) {
  return lista(config).map((a) => ({ id: a.id, nome: a.nome, criadoEm: a.criadoEm }));
}
