// O que a janela "Venda cancelada" precisa dizer depois que a venda foi
// cancelada (R-07 e varredura de 2026-12-16, item 4). Lista vazia: nada ficou
// pendente, e a janela fecha sozinha.
import { fmtQtd } from "@/utils/conversaoUnidades";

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
 *
 * A frase vale para todo bloqueio: `assinatura_ativa` recusa a mensalidade
 * atrasada e também a assinatura cancelada, e quem está na janela pode ser o
 * próprio gerente. Diz onde resolver: Configurações, Minha assinatura, a aba
 * de dono e gerente com a compra de dias (no bloqueio confirmado, a tela cheia
 * de bloqueio mostra a mesma compra).
 */
export const RECUSA_DA_MENSALIDADE_NO_BANCO = "O estabelecimento está bloqueado pela mensalidade.";
export const CODIGO_MENSALIDADE_ATRASADA = "mensalidade_atrasada";
export const MENSALIDADE_ATRASADA_NO_CANCELAMENTO =
  "O sistema está bloqueado pela mensalidade, e a venda só pode ser cancelada depois do pagamento. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.";

/** @param {{ code?: string, message?: string }|null|undefined} error */
export function recusaDaMensalidade(error) {
  return error?.code === "42501" && error?.message === RECUSA_DA_MENSALIDADE_NO_BANCO;
}

/**
 * Cada produto de uma pendência de estoque, com a quantidade e a unidade do
 * estoque na frente do nome ("2 un de Coxinha", "0,45 kg de Queijo"), que é o
 * que se digita na entrada do Estoque. A fração vai com vírgula, pelo mesmo
 * arredondamento que a tela de Estoque mostra (fmtQtd). Sem unidade, conta em
 * unidades, como a tela de Estoque; sem quantidade, só o nome. Sem nome, o
 * produto aparece como "produto <código>".
 *
 * @param {Array<{ nome?: string|null, produto_id?: string|number, quantidade?: number, unidade?: string|null }>|undefined} produtos
 * @returns {string[]}
 */
function produtosComQuantidade(produtos) {
  return (Array.isArray(produtos) ? produtos : [])
    .map((p) => {
      const nome = p?.nome || (p?.produto_id != null ? `produto ${p.produto_id}` : null);
      if (!nome) return null;
      const quantidade = Number(p?.quantidade);
      if (p?.quantidade == null || !Number.isFinite(quantidade) || quantidade <= 0) return nome;
      return `${fmtQtd(quantidade).replace(".", ",")} ${p?.unidade || "un"} de ${nome}`;
    })
    .filter(Boolean);
}

/**
 * Com `error.code` igual a `ja_cancelada`, a venda já estava cancelada, e o
 * primeiro aviso diz isso; `pendencias.estoqueAConferir` lista os produtos da
 * venda, com a quantidade, para conferir a contagem no Estoque (o app não
 * devolve de novo sozinho). Depois do "Entendi" a venda cancelada sai das
 * telas, por isso o aviso diz quais são e quanto. A frase concorda com o
 * tamanho da lista. Qualquer outra recusa não vira aviso desta janela.
 *
 * @param {{ error?: { code?: string }|null, notaAutorizada?: boolean|null, pendencias?: { financeiroNaoCancelado?: boolean, estoqueNaoDevolvido?: Array<{ nome?: string|null, produto_id?: string|number, quantidade?: number, unidade?: string|null }>, estoqueAConferir?: Array<{ nome?: string|null, produto_id?: string|number, quantidade?: number, unidade?: string|null }> } }} retorno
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
  const naoVoltaram = produtosComQuantidade(pendencias?.estoqueNaoDevolvido);
  if (naoVoltaram.length === 1) {
    avisos.push(`Este produto não voltou ao estoque: ${naoVoltaram[0]}. Dê entrada dele no Estoque, nessa quantidade.`);
  } else if (naoVoltaram.length > 1) {
    avisos.push(`Estes produtos não voltaram ao estoque: ${naoVoltaram.join(", ")}. Dê entrada deles no Estoque, nessas quantidades.`);
  }
  const aConferir = produtosComQuantidade(pendencias?.estoqueAConferir);
  if (aConferir.length === 1) {
    avisos.push(`Este produto pode não ter voltado ao estoque: ${aConferir[0]}. Confira a contagem no Estoque e, se faltar, dê entrada dele nessa quantidade.`);
  } else if (aConferir.length > 1) {
    avisos.push(`Estes produtos podem não ter voltado ao estoque: ${aConferir.join(", ")}. Confira a contagem no Estoque e, se faltar, dê entrada deles nessas quantidades.`);
  }
  return avisos;
}
