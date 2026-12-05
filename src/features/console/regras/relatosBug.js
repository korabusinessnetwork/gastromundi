// Regras puras da aba Feedbacks do Console: em que pé está cada relato e em que
// ordem aparecem. O que espera o dono vem primeiro, porque é a única coisa da
// tela que trava sem ele.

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

const ORDEM_GRUPO = { esperando: 0, andamento: 1, concluido: 2 };

/** A situação do relato no Console (relato sem triagem é "novo"). */
export function situacaoDoRelato(relato) {
  const chave = relato?.triagem ?? "novo";
  return { chave, ...(SITUACOES_RELATO[chave] ?? SITUACOES_RELATO.novo) };
}

/** Quem espera o dono primeiro; dentro do grupo, o mais antigo primeiro. */
export function ordenarRelatos(lista) {
  const todos = Array.isArray(lista) ? [...lista] : [];
  return todos.sort((a, b) => {
    const ga = ORDEM_GRUPO[situacaoDoRelato(a).grupo];
    const gb = ORDEM_GRUPO[situacaoDoRelato(b).grupo];
    if (ga !== gb) return ga - gb;
    const ta = Date.parse(a?.created_at) || 0;
    const tb = Date.parse(b?.created_at) || 0;
    return ga === ORDEM_GRUPO.concluido ? tb - ta : ta - tb;
  });
}

/** Quantos relatos esperam o dono (aprovar plano ou responder). */
export function contarEsperandoDono(lista) {
  return (Array.isArray(lista) ? lista : []).filter((r) => situacaoDoRelato(r).grupo === "esperando").length;
}

/** Só o relato com plano escrito e esperando pode ser aprovado ou recusado. */
export function podeDecidir(relato) {
  return relato?.triagem === "aguardando_aprovacao" && Boolean(String(relato?.plano ?? "").trim());
}
