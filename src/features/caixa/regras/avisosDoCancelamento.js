// O que a janela "Venda cancelada" precisa dizer depois que a venda foi
// cancelada (R-07 e varredura de 2026-12-16, item 4). Lista vazia: nada ficou
// pendente, e a janela fecha sozinha.

const PRAZO_SEFAZ = "A SEFAZ aceita o cancelamento até 30 minutos depois da emissão.";

/**
 * Frase da senha recusada no cancelamento. O banco devolve a mesma
 * (cancelar_venda_fechada, migration 20270203), e o guard
 * cancelarVendaComAutorizacaoSqlGuard confere que as duas não divergem.
 */
export const SENHA_RECUSADA_NO_CANCELAMENTO = "Senha incorreta. Apenas admin ou gerente pode cancelar vendas.";

/**
 * Recusas do cancelamento que são da senha (TD035): a janela mostra no campo
 * da senha, e não no aviso geral. `senha_incorreta` é a senha que não confere;
 * `senha_nao_verificada`, a que não deu para conferir (muitas tentativas).
 */
export const RECUSAS_DA_SENHA_NO_CANCELAMENTO = ["senha_incorreta", "senha_nao_verificada"];

/**
 * @param {{ notaAutorizada?: boolean|null, pendencias?: { financeiroNaoCancelado?: boolean, estoqueNaoDevolvido?: Array<{ nome?: string|null, produto_id?: string|number }> } }} retorno
 * @returns {string[]}
 */
export function avisosDoCancelamento({ notaAutorizada, pendencias } = {}) {
  const avisos = [];
  if (notaAutorizada === true) {
    avisos.push(`Esta venda tem nota fiscal emitida, e a nota continua valendo. Cancele a nota em Gestão, Notas emitidas. ${PRAZO_SEFAZ}`);
  } else if (notaAutorizada === null) {
    avisos.push(`Não deu para conferir se esta venda tinha nota fiscal. Confira em Gestão, Notas emitidas e, se tiver, cancele a nota. ${PRAZO_SEFAZ}`);
  }
  if (pendencias?.financeiroNaoCancelado) {
    avisos.push("A venda foi cancelada, mas o Financeiro não registrou o cancelamento. Se ela foi no fiado, a dívida do cliente continua aberta: confira em Financeiro.");
  }
  const naoVoltaram = (pendencias?.estoqueNaoDevolvido ?? [])
    .map((p) => p?.nome || (p?.produto_id != null ? `produto ${p.produto_id}` : null))
    .filter(Boolean);
  if (naoVoltaram.length) {
    avisos.push(`Estes produtos não voltaram ao estoque: ${naoVoltaram.join(", ")}. Dê entrada deles em Estoque.`);
  }
  return avisos;
}
