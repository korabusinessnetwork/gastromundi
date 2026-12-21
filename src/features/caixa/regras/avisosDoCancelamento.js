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
 * produto aparece como "produto <código>". Produto com quantidade zero não
 * tem nada a voltar e fica de fora.
 *
 * @param {Array<{ nome?: string|null, produto_id?: string|number, quantidade?: number, unidade?: string|null }>|undefined} produtos
 * @returns {{ textos: string[], todosComQuantidade: boolean }}
 */
function produtosComQuantidade(produtos) {
  let todosComQuantidade = true;
  const textos = (Array.isArray(produtos) ? produtos : [])
    .map((p) => {
      const nome = p?.nome || (p?.produto_id != null ? `produto ${p.produto_id}` : null);
      if (!nome) return null;
      const quantidade = Number(p?.quantidade);
      if (p?.quantidade == null || !Number.isFinite(quantidade)) {
        todosComQuantidade = false;
        return nome;
      }
      if (quantidade <= 0) return null;
      return `${fmtQtd(quantidade).replace(".", ",")} ${p?.unidade || "un"} de ${nome}`;
    })
    .filter(Boolean);
  return { textos, todosComQuantidade };
}

/**
 * A lista de uma pendência de estoque como o aviso mostra ("2 un de Coxinha,
 * 0,45 kg de Queijo"), para a atividade levar a mesma lista na frase: a aba
 * Logs mostra só a frase, e depois do "Entendi" é lá que o gerente procura.
 * Vazia sem produto.
 *
 * @param {Array<{ nome?: string|null, produto_id?: string|number, quantidade?: number, unidade?: string|null }>|undefined} produtos
 * @returns {string}
 */
export function listaDoEstoque(produtos) {
  return produtosComQuantidade(produtos).textos.join(", ");
}

/**
 * O fim da frase quando todos os produtos têm quantidade. A unidade vai junto
 * porque a entrada do Estoque abre na unidade de compra (fardo, caixa) quando
 * o produto tem uma, e digitar "2" ali seria 2 fardos.
 */
function naQuantidade(um, todosComQuantidade) {
  if (!todosComQuantidade) return "";
  return um ? " nessa quantidade e na mesma unidade" : " nessas quantidades e nas mesmas unidades";
}

/**
 * Como conferir um produto que pode não ter voltado. Produto a peso ou em dose
 * quase nunca bate certinho com o saldo, então a frase compara a diferença com
 * a quantidade ("em cerca dessa quantidade"), em vez de mandar dar entrada a
 * qualquer diferença, o que dobraria a entrada quando o estoque já voltou. Sem
 * quantidade, manda dar entrada da diferença.
 */
function comoConferir(um, todosComQuantidade, podeAbrirEstoque) {
  const conta = um ? "o que tem na prateleira" : "cada um na prateleira";
  const medida = todosComQuantidade ? (um ? " em cerca dessa quantidade" : " em cerca da quantidade da lista") : "";
  if (podeAbrirEstoque) {
    const entrada = medida ? `${medida}, dê entrada dela, na mesma unidade` : ", dê entrada da diferença";
    return `Conte ${conta} e compare com o saldo no Estoque: se a contagem passar do saldo${entrada}.`;
  }
  const entrada = medida ? `${medida}, dá entrada dela, na mesma unidade` : ", dá entrada da diferença";
  return `Anote e mostre ao gerente: ele conta ${conta} e, se a contagem passar do saldo no Estoque${entrada}.`;
}

/**
 * Com `error.code` igual a `ja_cancelada`, a venda já estava cancelada, e o
 * primeiro aviso diz isso; `pendencias.estoqueAConferir` lista os produtos da
 * venda, com a quantidade, para conferir a contagem no Estoque (o app não
 * devolve de novo sozinho). Depois do "Entendi" a venda cancelada sai das
 * telas, por isso o aviso diz quais são e quanto. A frase concorda com o
 * tamanho da lista. Qualquer outra recusa não vira aviso desta janela.
 *
 * `podeAbrirEstoque` diz se quem está na janela abre a tela de Estoque. O
 * cargo Caixa não abre, e é quem mais cancela venda: sem acesso, a frase pede
 * para anotar e levar ao gerente, com a regra de conferir junto. Sem o
 * Estoque no plano (`estoqueNoPlano` falso) ninguém abre a tela, nem o
 * gerente, e os avisos do estoque não aparecem.
 *
 * `notaAutorizada` vem de vendaTemNotaAutorizada: true, false, null (não deu
 * para conferir) ou "pendente", a nota de contingência que ainda vai ser
 * autorizada pela SEFAZ (C-4 do raio-x da nota fiscal).
 *
 * @param {{ error?: { code?: string }|null, notaAutorizada?: boolean|"pendente"|null, pendencias?: { financeiroNaoCancelado?: boolean, estoqueNaoDevolvido?: Array<{ nome?: string|null, produto_id?: string|number, quantidade?: number, unidade?: string|null }>, estoqueAConferir?: Array<{ nome?: string|null, produto_id?: string|number, quantidade?: number, unidade?: string|null }> } }} retorno
 * @param {{ podeAbrirEstoque?: boolean, estoqueNoPlano?: boolean }} [quem]
 * @returns {string[]}
 */
export function avisosDoCancelamento({ error, notaAutorizada, pendencias } = {}, { podeAbrirEstoque = true, estoqueNoPlano = true } = {}) {
  const jaCancelada = error?.code === CODIGO_VENDA_JA_CANCELADA;
  if (error && !jaCancelada) return [];
  const avisos = [];
  if (jaCancelada) avisos.push(VENDA_JA_CANCELADA);
  if (notaAutorizada === true) {
    avisos.push(`Esta venda tem nota fiscal emitida, e a nota continua valendo. Cancele a nota em Gestão, Notas emitidas. ${PRAZO_SEFAZ}`);
  } else if (notaAutorizada === "pendente") {
    avisos.push(`A nota fiscal desta venda está esperando a SEFAZ e vai ser autorizada. Assim que ela aparecer autorizada em Gestão, Notas emitidas, cancele a nota. ${PRAZO_SEFAZ}`);
  } else if (notaAutorizada === null) {
    avisos.push(`Não deu para conferir se esta venda tinha nota fiscal. Confira em Gestão, Notas emitidas e, se tiver, cancele a nota. ${PRAZO_SEFAZ}`);
  }
  if (pendencias?.financeiroNaoCancelado) {
    avisos.push("A venda foi cancelada, mas o Financeiro não registrou o cancelamento. Se ela foi no fiado, a dívida do cliente continua aberta: confira em Financeiro.");
  }
  if (!estoqueNoPlano) return avisos;
  const naoVoltaram = produtosComQuantidade(pendencias?.estoqueNaoDevolvido);
  if (naoVoltaram.textos.length) {
    const um = naoVoltaram.textos.length === 1;
    const lista = naoVoltaram.textos.join(", ");
    const dele = um ? "dele" : "deles";
    const fim = naQuantidade(um, naoVoltaram.todosComQuantidade);
    const comeco = um ? `Este produto não voltou ao estoque: ${lista}.` : `Estes produtos não voltaram ao estoque: ${lista}.`;
    avisos.push(podeAbrirEstoque
      ? `${comeco} Dê entrada ${dele} no Estoque${fim ? `,${fim}` : ""}.`
      : `${comeco} Anote e peça ao gerente para dar entrada ${dele} no Estoque${fim ? `,${fim}` : ""}.`);
  }
  const aConferir = produtosComQuantidade(pendencias?.estoqueAConferir);
  if (aConferir.textos.length) {
    const um = aConferir.textos.length === 1;
    const lista = aConferir.textos.join(", ");
    const comeco = um ? `Este produto pode não ter voltado ao estoque: ${lista}.` : `Estes produtos podem não ter voltado ao estoque: ${lista}.`;
    avisos.push(`${comeco} ${comoConferir(um, aConferir.todosComQuantidade, podeAbrirEstoque)}`);
  }
  return avisos;
}
