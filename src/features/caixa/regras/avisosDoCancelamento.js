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
 * A venda que o banco já tinha cancelado: a resposta da função se perdeu
 * depois de gravar (Wi-Fi instável) ou outro aparelho cancelou antes. O banco
 * recusa com o código próprio GMC01 (migration 20270203), e o app devolve
 * `ja_cancelada`, que não é falha: a janela "Venda cancelada" diz isso e pede
 * para conferir o estoque. O guard cancelarVendaComAutorizacaoSqlGuard confere
 * que o código do banco é este.
 */
export const CODIGO_VENDA_JA_CANCELADA_NO_BANCO = "GMC01";
export const CODIGO_VENDA_JA_CANCELADA = "ja_cancelada";
export const VENDA_JA_CANCELADA = "Esta venda já foi cancelada.";

/**
 * A recusa da mensalidade, como o banco levanta (42501, migration 20270203),
 * e a frase que a janela mostra no lugar dela. O guard confere que o texto do
 * banco é este, porque o app reconhece a recusa por ele (o 42501 é também o do
 * cargo sem permissão).
 */
export const RECUSA_DA_MENSALIDADE_NO_BANCO = "O estabelecimento está bloqueado pela mensalidade.";
export const CODIGO_MENSALIDADE_ATRASADA = "mensalidade_atrasada";
export const MENSALIDADE_ATRASADA_NO_CANCELAMENTO =
  "A mensalidade do sistema está atrasada, e a venda só pode ser cancelada depois do pagamento. Peça ao dono ou ao gerente para pagar.";

/** @param {{ code?: string, message?: string }|null|undefined} error */
export function recusaDaMensalidade(error) {
  return error?.code === "42501" && error?.message === RECUSA_DA_MENSALIDADE_NO_BANCO;
}

/**
 * Com `error.code` igual a `ja_cancelada`, a venda já estava cancelada, e o
 * primeiro aviso diz isso; `pendencias.estoqueAConferir` pede para conferir o
 * estoque que o app não devolveu de novo. Qualquer outra recusa não vira aviso
 * desta janela.
 *
 * @param {{ error?: { code?: string }|null, notaAutorizada?: boolean|null, pendencias?: { financeiroNaoCancelado?: boolean, estoqueNaoDevolvido?: Array<{ nome?: string|null, produto_id?: string|number }>, estoqueAConferir?: boolean } }} retorno
 * @returns {string[]}
 */
export function avisosDoCancelamento({ error, notaAutorizada, pendencias } = {}) {
  const jaCancelada = error?.code === CODIGO_VENDA_JA_CANCELADA;
  if (error && !jaCancelada) return [];
  const avisos = [];
  if (jaCancelada) avisos.push(VENDA_JA_CANCELADA);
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
  if (pendencias?.estoqueAConferir) {
    avisos.push("Confira o estoque dos produtos desta venda: o sistema não sabe se ele já voltou. Se não voltou, dê entrada deles em Estoque.");
  }
  return avisos;
}
