// Regras puras da aba Feedbacks do Console: em que pé está cada relato, em que
// ordem aparecem e em qual filtro cada um cai. Pedido do dono (2026-12-06): o
// mais recente primeiro, e filtro de não aprovados, aprovados e em produção.

export const SITUACOES_RELATO = {
  aguardando_aprovacao: { texto: "Plano esperando sua aprovação", tom: "atencao", grupo: "esperando" },
  precisa_dono: { texto: "Precisa de você", tom: "atencao", grupo: "esperando" },
  novo: { texto: "Ainda não analisado", tom: "neutro", grupo: "andamento" },
  aprovado: { texto: "Aprovado, o Claude faz na próxima rodada", tom: "andamento", grupo: "andamento" },
  ajustar: { texto: "Ajuste pedido, o Claude reescreve o plano", tom: "andamento", grupo: "andamento" },
  corrigindo: { texto: "Sendo feito", tom: "andamento", grupo: "andamento" },
  corrigido: { texto: "Feito e no ar", tom: "ok", grupo: "concluido" },
  nao_e_bug: { texto: "Não é defeito", tom: "neutro", grupo: "concluido" },
  recusado: { texto: "Plano recusado", tom: "neutro", grupo: "concluido" },
};

/** A situação do relato no Console (relato sem triagem é "novo"). */
export function situacaoDoRelato(relato) {
  const chave = relato?.triagem ?? "novo";
  return { chave, ...(SITUACOES_RELATO[chave] ?? SITUACOES_RELATO.novo) };
}

/** O mais recente primeiro. */
export function ordenarRelatos(lista) {
  const todos = Array.isArray(lista) ? [...lista] : [];
  return todos.sort((a, b) => (Date.parse(b?.created_at) || 0) - (Date.parse(a?.created_at) || 0));
}

/**
 * Filtros da aba, na ordem dos botões. Aprovado é o que o dono liberou e ainda
 * não está no ar; em produção é o que já foi feito e publicado; não aprovado
 * é todo o resto (em análise, esperando o dono, ajuste pedido, recusado e
 * "não é defeito").
 */
export const FILTROS_RELATO = [
  { chave: "todos", rotulo: "Todos" },
  { chave: "nao_aprovado", rotulo: "Não aprovados" },
  { chave: "aprovado", rotulo: "Aprovados" },
  { chave: "producao", rotulo: "Em produção" },
];

const FILTRO_DA_SITUACAO = { aprovado: "aprovado", corrigindo: "aprovado", corrigido: "producao" };

/** Em qual filtro o relato cai (fora "todos"). */
export function filtroDoRelato(relato) {
  return FILTRO_DA_SITUACAO[situacaoDoRelato(relato).chave] ?? "nao_aprovado";
}

/** Os relatos que aparecem no filtro escolhido, na ordem recebida. */
export function filtrarRelatos(lista, filtro) {
  const todos = Array.isArray(lista) ? lista : [];
  return filtro === "todos" ? todos : todos.filter((r) => filtroDoRelato(r) === filtro);
}

/** Quantos relatos há em cada filtro, para o número no botão. */
export function contarPorFiltro(lista) {
  const todos = Array.isArray(lista) ? lista : [];
  const contagem = { todos: todos.length, nao_aprovado: 0, aprovado: 0, producao: 0 };
  for (const r of todos) contagem[filtroDoRelato(r)] += 1;
  return contagem;
}

/** Quantos relatos esperam o dono (aprovar plano ou responder). */
export function contarEsperandoDono(lista) {
  return (Array.isArray(lista) ? lista : []).filter((r) => situacaoDoRelato(r).grupo === "esperando").length;
}

/** Só o relato com plano escrito e esperando pode ser aprovado ou recusado. */
export function podeDecidir(relato) {
  return relato?.triagem === "aguardando_aprovacao" && Boolean(String(relato?.plano ?? "").trim());
}
