// Quem usa o Jarvas no estabelecimento (pedido do dono de 2026-12-22,
// migration 20270227). Funções puras.
//
// O estabelecimento escolhe, em Configurações, Geral, se o Jarvas fica para
// toda a equipe (o padrão) ou só para a gerência. A escolha mora na chave
// `jarvas_para` da tabela config. O banco confere a mesma regra
// (jarvas_portas_do_login) e a função de borda também (decidirPortasDoJarvas,
// em supabase/functions/_shared/guardaEntrada.ts); a tela só esconde o que
// seria recusado.

import { ehGerencia } from "@/constants/roles";

export const JARVAS_PARA = Object.freeze({ TODOS: "todos", GERENCIA: "gerencia" });

/** O padrão de quem nunca escolheu (pedido do dono: começa aberto a todos). */
export const JARVAS_PARA_PADRAO = JARVAS_PARA.TODOS;

/** Os cargos da equipe que a escolha libera ou não (fora da gerência). */
export const CARGOS_DA_EQUIPE_NO_JARVAS = Object.freeze(["caixa", "garcom"]);

/**
 * A escolha gravada, como o banco lê: só o texto "gerencia" fecha; ausente,
 * nulo ou torto é "todos". Igual a lerJarvasPara da função de borda.
 * @param {unknown} valor
 * @returns {"todos"|"gerencia"}
 */
export function jarvasParaValido(valor) {
  return valor === JARVAS_PARA.GERENCIA ? JARVAS_PARA.GERENCIA : JARVAS_PARA.TODOS;
}

const temChave = (o, k) => !!o && typeof o === "object" && !Array.isArray(o) && Object.prototype.hasOwnProperty.call(o, k);

/**
 * Se caixa ou garçom usa o Jarvas, pela escolha do estabelecimento e pela
 * exceção da própria pessoa (Configurações, Usuários), como o banco confere:
 * com "gerencia", não; com "todos", a exceção decide quando existe (só "sim"
 * libera, como `->> 'jarvas' = 'true'`), e sem ela, sim. A matriz por cargo
 * não entra: para esses cargos o controle é a própria escolha.
 *
 * `jarvasPara` null quer dizer "ainda não sei" (a config não carregou): não.
 * @param {{ role?: string, permissoesOverride?: Record<string, unknown>|null }|null} usuario
 * @param {"todos"|"gerencia"|null|undefined} jarvasPara
 */
export function equipeUsaOJarvas(usuario, jarvasPara) {
  if (!usuario || !CARGOS_DA_EQUIPE_NO_JARVAS.includes(usuario.role)) return false;
  if (jarvasPara !== JARVAS_PARA.TODOS) return false;
  const pessoa = usuario.permissoesOverride;
  if (temChave(pessoa, "jarvas")) return pessoa.jarvas === true || pessoa.jarvas === "true";
  return true;
}

/**
 * O valor da permissão Jarvas que vale para um cargo da equipe nos editores de
 * Configurações, Usuários: o que a escolha do estabelecimento dá a quem não
 * tem exceção. Para a gerência devolve null (vale a matriz de sempre).
 * @param {string} cargo
 * @param {"todos"|"gerencia"|null|undefined} jarvasPara
 * @returns {boolean|null}
 */
export function jarvasDoCargoDaEquipe(cargo, jarvasPara) {
  if (!CARGOS_DA_EQUIPE_NO_JARVAS.includes(cargo)) return null;
  return jarvasParaValido(jarvasPara) === JARVAS_PARA.TODOS;
}

/** Os avisos do Jarvas são de gestão: só a gerência vê o sino e a aba Avisos. */
export function veAvisosDoJarvas(usuario) {
  return ehGerencia(usuario);
}
