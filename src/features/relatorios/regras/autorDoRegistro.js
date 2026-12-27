// Quem fez cada ação do Histórico de ações (rodada 332, TD095).
//
// O registro (operator_logs) leva o login de quem gravou em operator_id, trocado
// pelo banco desde a 20270113, e o nome e o cargo em payload.name e payload.role.
// Até a 20270511 o nome e o cargo eram os que o aparelho mandava: pela API, o
// caixa gravava uma linha com o nome "Dona" e o cargo "admin". Desde a 20270511 o
// banco escreve os dois a partir do cadastro do login e marca a linha com
// payload.autor_conferido: true (achou o cadastro) ou false (não achou).
//
// Cada caso, na ordem:
// 1. Marcada true: o nome e o cargo que o banco escreveu, na hora da ação. Valem
//    mesmo sem o cadastro na lista da tela (o gerente só lê a própria linha de
//    users, e a lista é só de quem está ativo) e mesmo que o login tenha passado
//    a outra pessoa depois.
// 2. Marcada false: o banco não achou cadastro para o login, então o login que
//    veio pode ser de qualquer um. Mostra o login, não confirmado, e não procura
//    o cadastro por ele.
// 3. Sem marca (linha de antes da 20270511, ou do servidor): nunca confirmada,
//    porque a linha sem marca não tem a prova de quem fez a ação (ajuste da
//    revisão, S-2). Antes da 20270113 o login vinha do aparelho; depois dela o
//    gatilho troca o login pelo de quem grava, quando a pessoa tem linha em users,
//    e deixa o que veio para quem não tem, e o nome e o cargo vinham do aparelho
//    até a 20270511. Pela linha não dá para saber qual foi o caso. Mostra o nome e
//    o cargo do cadastro desse login, para ser legível; sem o login na lista, o
//    que o aparelho mandou. Os dois apagados e com "não confirmado". Linha antiga
//    não é reescrita no banco.
// Só a marca true que o gatilho grava confirma.

import { ROLES } from "@/constants/roles";

const texto = (valor) => (typeof valor === "string" && valor.trim() ? valor : null);

/** O cadastro da equipe indexado pelo login (users.username). */
export function cadastroPorLogin(usuarios) {
  const mapa = new Map();
  for (const u of Array.isArray(usuarios) ? usuarios : []) {
    if (texto(u?.username)) mapa.set(u.username, u);
  }
  return mapa;
}

/**
 * @param {{ operator_id?: string|null, payload?: unknown }} log
 * @param {Map<string, { name?: string, role?: string }>} cadastro - de `cadastroPorLogin`
 * @returns {{ nome: string|null, cargo: string|null, conferido: boolean }}
 */
export function autorDoRegistro(log, cadastro) {
  const payload = log?.payload && typeof log.payload === "object" && !Array.isArray(log.payload) ? log.payload : {};
  const login = texto(log?.operator_id);
  if (payload.autor_conferido === true) {
    return { nome: texto(payload.name) ?? login, cargo: texto(payload.role), conferido: true };
  }
  if (payload.autor_conferido === false) {
    return { nome: login, cargo: null, conferido: false };
  }
  const doCadastro = login ? cadastro?.get(login) : undefined;
  if (doCadastro) {
    return { nome: texto(doCadastro.name) ?? login, cargo: texto(doCadastro.role), conferido: false };
  }
  return { nome: texto(payload.name) ?? login, cargo: texto(payload.role), conferido: false };
}

/** O cargo em português ("Administrador"); o que não conhece vai como veio. */
export function rotuloDoCargo(cargo) {
  if (!cargo) return null;
  return Object.prototype.hasOwnProperty.call(ROLES, cargo) ? ROLES[cargo].label : cargo;
}

export const NAO_CONFIRMADO = "não confirmado";

/** As células Operador e Cargo da planilha e do PDF, com o mesmo autor da tela. */
export function autorParaExportar(autor) {
  const marca = (valor) => (valor == null ? "—" : autor.conferido ? valor : `${valor} (${NAO_CONFIRMADO})`);
  return [marca(autor.nome), marca(rotuloDoCargo(autor.cargo))];
}
