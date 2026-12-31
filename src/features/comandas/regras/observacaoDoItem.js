// ── A observação que a pessoa escreve no item do carrinho (rodada 343) ──
// Uma regra só, para a Frente de Caixa e o celular do garçom: o que entra, com que tamanho, e o que vale quando
// ninguém confirma. Decisão do dono de 2026-12-30: o celular ganha um campo igual ao Obs. do computador.
//
// O que está escrito vale, mesmo sem confirmar: pode ser alergia, e sumir calado é o pior que pode acontecer com
// ela. No celular o texto do campo aberto mora no próprio item (`escrevendo`), e não ao lado da lista. Ele vai para
// onde o item for (a comanda, a espera, o aparelho) e nunca passa para outro. É só da tela: quem leva o item embora
// o transforma em observação (`comOQueEstaEscrito`).

/** O mesmo do cliente no pedido da mesa (`MAX_OBS`). O banco não limita, e o papel quebra em linhas. */
export const MAIOR_OBSERVACAO = 120;

/** As observações do item, em lista: a de um item antigo pode estar em texto. */
export const observacoesDoItem = ({ obs }) => [obs ?? []].flat().filter(Boolean);

// O que se cola de outro aplicativo pode trazer código de controle, que na impressora vira comando, e o invisível
// que embaralha a ordem das letras na tela da cozinha.
const NAO_E_TEXTO = /[\s\p{Cc}\u00AD\u200B-\u200F\u2028-\u202F\u2060-\u206F\uFEFF]+/gu;

/** O item com mais uma observação. Sem nada escrito, ele mesmo. */
export function comObservacao(item, texto) {
  const nova = String(texto ?? "").replace(NAO_E_TEXTO, " ").trim();
  return nova ? { ...item, obs: [...observacoesDoItem(item), nova] } : item;
}

/** O item sem uma das observações, pela posição dela. */
export const semObservacao = (item, qual) => ({ ...item, obs: observacoesDoItem(item).filter((_, n) => n !== qual) });

/**
 * O lugar de uma observação no item de agora, ou -1 (rodada 349). `eraA` é o lugar dela quando a pessoa a tocou: a lista
 * pode ter mudado até ela responder, e tirar pelo lugar antigo levaria a vizinha. Com duas iguais, vale a tocada.
 */
export function lugarDaObservacao(item, obs, eraA) {
  const todas = observacoesDoItem(item);
  return todas[eraA] === obs ? eraA : todas.indexOf(obs);
}

/** O item com o campo fechado e o que estava escrito nele valendo. */
export const comOQueEstaEscrito = ({ escrevendo, ...item }) => comObservacao(item, escrevendo);

const temCampoAberto = ({ escrevendo }) => escrevendo !== undefined;

/** O carrinho com todo campo fechado e o que estava escrito valendo. Sem campo aberto, a mesma lista. */
export const comOsCamposFechados = (itens) => (itens.some(temCampoAberto)
  ? itens.map((i) => (temCampoAberto(i) ? comOQueEstaEscrito(i) : i))
  : itens);

/** O carrinho com o campo de um item aberto, vazio. É um de cada vez: o que estava escrito em outro, ou nele, vale. */
export const abrirCampo = (itens, chave) => comOsCamposFechados(itens).map((i) => (i._key === chave ? { ...i, escrevendo: "" } : i));
