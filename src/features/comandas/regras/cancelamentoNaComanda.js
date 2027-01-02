// Cancelar a comanda inteira e cancelar item já lançado (TD036, rodada 207).
//
// Quem cancela é o banco: cancelar_comanda e cancelar_itens_comanda (migration
// 20270209) conferem a senha do gerente ou admin e fazem a ação no mesmo passo,
// e guardam quem autorizou, o dono da senha. Aqui ficam as frases que as
// janelas mostram, a tradução das recusas do banco e a montagem do que a
// janela manda cancelar. As funções de lista (cancelarItensNaLista e
// cancelarTodosOsItens) servem ao caminho de antes, enquanto o banco ainda não
// tem a função: são a mesma conta que o banco faz.
import { isErroDeRede } from "@/lib/offline/rede";
import { recusaDaMensalidade } from "@/features/caixa/regras/avisosDoCancelamento";
import { mesmoNoResumo } from "@/features/comandas/regras/itensDaConta";
import { ehLinha, numeroDoItem } from "@/features/comandas/regras/comandaItens";
import { quantidadeEmTexto } from "@/features/comandas/regras/deQuemEAComanda";

/**
 * Frases da senha recusada. O banco devolve as mesmas (migration 20270209), e o
 * guard cancelarComandaEItemComAutorizacaoSqlGuard confere que não divergem.
 */
export const SENHA_RECUSADA_AO_CANCELAR_COMANDA = "Senha incorreta. Só administrador ou gerente pode cancelar.";
export const SENHA_RECUSADA_AO_CANCELAR_ITEM = "Senha incorreta. Apenas admin ou gerente pode cancelar itens.";

/** Item que já foi cancelado ou mudou em outro aparelho: o código do banco. */
export const CODIGO_ITEM_MUDOU_NO_BANCO = "GMC03";

/**
 * Recusas que são da senha: a janela mostra no campo da senha. `senha_incorreta`
 * é a senha que não confere; `senha_nao_verificada`, a que não deu para
 * conferir (muitas tentativas no mesmo minuto).
 */
export const RECUSAS_DA_SENHA = ["senha_incorreta", "senha_nao_verificada"];

export const CANCELAR_SEM_INTERNET = "Sem internet. Cancelar precisa de conexão, confira a rede e tente de novo.";
export const COMANDA_JA_SAIU = "Esta comanda não está mais aberta. Ela foi fechada ou cancelada em outro aparelho.";
/** Rodada 348: a transferência feita sem internet, que ainda estava na fila, foi desfeita, ou ainda não se sabe. */
export const ITENS_VOLTARAM_AO_CANCELAR =
  "Uma transferência de antes não aconteceu, e os itens dela voltaram para a comanda. Nada foi cancelado. Confira e cancele de novo.";
/** Do lado de quem ia receber: o banco não aceitou os itens nela, e a janela os mostrava. */
export const ITENS_NAO_VIERAM_AO_CANCELAR =
  "Uma transferência de antes não aconteceu, e os itens dela não vieram para esta comanda. Nada foi cancelado. Confira e cancele de novo.";
export const TRANSFERENCIA_AINDA_NAO_FOI =
  "Uma transferência desta comanda ainda está sendo enviada, e não dá para saber quais itens ficam nela. Nada foi cancelado, tente de novo em instantes.";
export const CONTA_AINDA_NAO_FOI =
  "A conta que já foi paga nesta comanda ainda está sendo enviada, e cancelar agora levaria também o que foi pago. Nada foi cancelado, tente de novo em instantes.";
export const ITEM_MUDOU = "Este item já foi cancelado ou mudou em outro aparelho. A comanda foi atualizada, confira e tente de novo.";
/** No celular a janela cancela a linha inteira: a senha dada para duas não leva a terceira que voltou sem ninguém ver. */
export const textoDaQuantidadeQueMudou = (qtd) =>
  `A quantidade deste item mudou enquanto esta janela estava aberta: agora ${qtd === 1 ? "é" : "são"} ${quantidadeEmTexto(qtd)}. Nada foi cancelado. Confira e toque de novo.`;
/** A função respondeu sem dizer que cancelou: nada de "banco" na tela, que no balcão é o de dinheiro. */
export const CANCELAMENTO_SEM_CONFIRMACAO = "O sistema não confirmou o cancelamento. Confira a comanda e tente de novo.";
export const MENSALIDADE_NO_CANCELAMENTO_DA_COMANDA =
  "O sistema está bloqueado pela mensalidade, e só dá para cancelar depois do pagamento. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.";

// Texto técnico do Postgres que nunca vai para a tela.
const TECNICO = /permission denied|violates|policy|does not exist|syntax|null value/i;

/**
 * A recusa do banco como a janela mostra: `{ code, message }`, ou null quando
 * não é uma recusa conhecida (quem chama mostra o recado genérico e registra a
 * falha). Sem internet vem primeiro: nada mais vale sem conexão.
 *
 * @param {{ code?: string, message?: string }|null|undefined} error
 * @returns {{ code: string, message: string }|null}
 */
export function recusaDoCancelamento(error) {
  if (!error) return null;
  if (isErroDeRede(error)) return { code: "sem_conexao", message: CANCELAR_SEM_INTERNET };
  const mensagem = String(error.message ?? "");
  if (/muitas tentativas/i.test(mensagem)) return { code: "senha_nao_verificada", message: mensagem };
  if (error.code === "P0002") return { code: "comanda_fechada", message: COMANDA_JA_SAIU };
  if (error.code === CODIGO_ITEM_MUDOU_NO_BANCO) return { code: "item_mudou", message: ITEM_MUDOU };
  if (recusaDaMensalidade(error)) return { code: "mensalidade_atrasada", message: MENSALIDADE_NO_CANCELAMENTO_DA_COMANDA };
  // Cargo sem permissão e motivo fora do limite: frases nossas, da migration.
  if ((error.code === "42501" || error.code === "22023") && mensagem && !TECNICO.test(mensagem)) {
    return { code: "recusado", message: mensagem };
  }
  return null;
}

/**
 * A linha que uma janela de cancelar mostra, como está na comanda agora (rodada 348). A lista muda com a janela aberta: os
 * itens de uma transferência que não aconteceu voltam, o tempo real traz o que outro aparelho fez. Pela posição, a senha
 * dada para a Batata cancelava a Cerveja que tomou o lugar dela. A posição só vale para a linha antiga, sem uid, e se o que
 * está nela a tela mostraria igual; fora dali, só serve a única antiga igual.
 *
 * @param {object[]|null|undefined} items a comanda agora
 * @param {{ item: object, indice: number }} janela a linha e o lugar dela quando a janela abriu
 * @returns {{ linha: object, indice: number }|null} null: ela não está mais na comanda, ou não dá para dizer qual é
 */
export function linhaDaJanela(items, { item, indice }) {
  const ativas = (Array.isArray(items) ? items : []).map((linha, n) => ({ linha, indice: n })).filter(({ linha }) => ehLinha(linha) && !linha.cancelado);
  if (item.uid) return ativas.find(({ linha }) => linha.uid === item.uid) ?? null;
  const iguais = ativas.filter(({ linha }) => mesmoNoResumo(linha, item));
  const antigas = iguais.filter(({ linha }) => !linha.uid);
  return iguais.find((l) => l.indice === indice) ?? (antigas.length === 1 ? antigas[0] : null);
}

/**
 * O item da posição `indice` como a janela manda cancelar: pelo uid, ou pela
 * posição com nome e preço quando a linha é de uma comanda antiga, sem uid (o
 * banco confere os dois antes de cancelar). Sem `qty`, a linha inteira.
 *
 * @returns {{ uid: string, qty: number }|{ indice: number, name: string, price: number, qty: number }|null}
 */
export function pedidoDoItem(items, indice, qty) {
  const linha = Array.isArray(items) ? items[indice] : null;
  if (!ehLinha(linha ?? null)) return null;
  const quantidade = qty ?? numeroDoItem(linha.qty, 1);
  if (linha.uid) return { uid: linha.uid, qty: quantidade };
  return { indice, name: linha.name, price: linha.price, qty: quantidade };
}

/**
 * O item da tela de finalizar (`itensDoResumo`) como pedidos de cancelamento: a
 * quantidade sai das linhas ativas do grupo dele, na ordem, e a última pode ser
 * parcial. O que é do grupo é a mesma regra que o montou (`mesmoNoResumo`).
 */
export function pedidosDoGrupo(items, item, qty) {
  const lista = Array.isArray(items) ? items : [];
  const pedidos = [];
  let restante = qty;
  lista.forEach((linha, indice) => {
    if (restante <= 0 || !ehLinha(linha) || linha.cancelado || !mesmoNoResumo(linha, item)) return;
    const daLinha = Math.min(numeroDoItem(linha.qty, 1), restante);
    restante -= daLinha;
    pedidos.push(pedidoDoItem(lista, indice, daLinha));
  });
  return pedidos;
}

const marcar = (linha, { motivo, por }) => ({
  ...linha, cancelado: true, motivoCancelamento: String(motivo ?? "").trim(), canceladoPor: por ?? "",
});

/**
 * A posição da linha que o pedido aponta, ou -1. Pelo uid, só entre as linhas
 * ativas: a transferência de antes deixava a linha cancelada e, depois dela, a
 * ativa com o mesmo uid (ajuste 2 da revisão da rodada 207), como o banco busca.
 */
function posicaoDoPedido(lista, pedido) {
  if (pedido?.uid) return lista.findIndex((linha) => linha?.uid === pedido.uid && !linha.cancelado);
  const linha = lista[pedido?.indice];
  return linha && linha.name === pedido.name && linha.price === pedido.price ? pedido.indice : -1;
}

/**
 * A lista com os itens pedidos cancelados, como o banco faz: a linha inteira
 * fica cancelada com motivo e quem cancelou, sem sair da lista; parte da
 * quantidade divide a linha em ativa com o resto e cancelada com uid próprio e
 * `canceladoDe` (o uid da linha de onde saiu). Devolve null, sem mexer em
 * nada, quando algum item já foi cancelado, sumiu ou tem quantidade menor.
 */
export function cancelarItensNaLista(items, pedidos, { motivo, por } = {}) {
  const lista = Array.isArray(items) ? items : [];
  const quanto = new Map();
  for (const pedido of Array.isArray(pedidos) ? pedidos : []) {
    const posicao = posicaoDoPedido(lista, pedido);
    const linha = lista[posicao];
    if (posicao < 0 || quanto.has(posicao) || !linha || linha.cancelado || (linha.qty ?? 1) < pedido.qty) return null;
    quanto.set(posicao, pedido.qty);
  }
  if (quanto.size === 0) return null;
  return lista.flatMap((linha, posicao) => {
    if (!quanto.has(posicao)) return [linha];
    const qtd = quanto.get(posicao);
    const resto = (linha.qty ?? 1) - qtd;
    if (resto <= 0) return [marcar(linha, { motivo, por })];
    const uid = linha.uid ?? crypto.randomUUID();
    return [
      { ...linha, uid, qty: resto },
      { ...marcar(linha, { motivo, por }), qty: qtd, uid: crypto.randomUUID(), canceladoDe: uid },
    ];
  });
}

/** A comanda inteira: os itens ativos marcados, os já cancelados como estavam. */
export function cancelarTodosOsItens(items, { motivo, por } = {}) {
  return (Array.isArray(items) ? items : []).map((linha) => (linha?.cancelado ? linha : marcar(linha, { motivo, por })));
}
