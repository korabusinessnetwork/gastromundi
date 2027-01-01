// ── Pedidos em espera (Palm) ─────────────────────────────────────
// O garçom monta o pedido de uma comanda, põe "em espera" e segue
// atendendo outras mesas; no fim, envia todos de uma vez. Nada vai ao
// servidor até enviar. Desde a rodada 281 a fila fica guardada no aparelho,
// por estabelecimento e por pessoa (esperasGuardadas.js, regras e dados).
//
// Funções puras — a tela (MobilePage) cuida de estado e persistência.

import { podeJuntarNaTransferencia } from "@/features/comandas/regras/juntarNaTransferencia";

/** Cria uma entrada de espera a partir do carrinho atual. */
export const criarEspera = ({ comanda, mesa = "", apelido = "", items = [] }) => ({
  comanda: String(comanda ?? "").trim(),
  mesa:    String(mesa ?? "").trim(),
  apelido: String(apelido ?? "").trim(),
  items:   (Array.isArray(items) ? items : []).map(i => ({ ...i })),
});

/** Os itens com mais outros: o mesmo item soma a quantidade, e o diferente vira outra linha. */
const juntarItens = (itens, novos, podeSomarEm) => novos.reduce((juntos, item) => {
  const j = juntos.findIndex(i => podeJuntarNaTransferencia(item, i) && podeSomarEm(i));
  if (j < 0) return [...juntos, { ...item }];
  return juntos.map((i, n) => (n === j ? { ...i, qty: (i.qty ?? 1) + (item.qty ?? 1) } : i));
}, itens);

/**
 * Os itens da espera como a lista os mostra. O preço que mudou entre duas esperas da
 * comanda separa as linhas, e a conferência passa as duas para o de agora: "1× Chope,
 * 1× Chope" pareceria pedido repetido, e alguém tiraria um (ajuste 1 da rodada 343).
 * É só para mostrar: o que mudou no cardápio é dito e tirado pela linha de cada item.
 */
export const itensParaMostrar = (itens) => juntarItens([], Array.isArray(itens) ? itens : [], () => true);

/**
 * Adiciona uma espera à fila. Se já existe espera para a MESMA comanda,
 * funde os itens (mesmo item soma quantidade) em vez de duplicar a
 * entrada — o garçom vê uma linha por comanda, como espera ver.
 *
 * "Mesmo item" é o da transferência entre comandas (rodada 343): mesmo produto,
 * escolhas, preço e observações. Ali também são duas listas que se juntam sozinhas,
 * sem ninguém ver as duas linhas. Com a regra do carrinho, que não olha a
 * observação, o Chope da segunda espera virava mais um "sem gelo", ou a
 * observação sumia. Rodada 195: com a escolha no celular, juntar só pelo id
 * fazia a Fanta da segunda espera virar mais uma Coca, pelo preço da Coca.
 *
 * P9: `items` da entrada nova é validado como array antes de iterar —
 * uma entrada malformada (campo ausente/tipo errado, ex.: vindo de um
 * `localStorage` corrompido) não quebra a fusão nem derruba a tela; a
 * comanda entra/atualiza só com os itens que de fato são válidos.
 *
 * Rodada 315: `podeSomarEm` diz em quais itens da espera dá para somar. O item que
 * não pode mais ir (saiu da venda, precisa ser montado de novo) não recebe o que a
 * pessoa montou agora: vira outra linha, e tirar o travado não leva
 * o novo junto. A marca `levadaAoCaixa` fica na comanda, venha ela da espera ou do
 * carrinho: os itens antigos continuam podendo já ter sido lançados.
 */
export const adicionarEspera = (lista, nova, { podeSomarEm = () => true } = {}) => {
  const fila = Array.isArray(lista) ? lista : [];
  const itensNovos = Array.isArray(nova?.items) ? nova.items : [];
  if (!nova?.comanda) return fila;
  const idx = fila.findIndex(e => e.comanda === nova.comanda);
  if (idx < 0) return [...fila, { ...nova, items: itensNovos.map(i => ({ ...i })) }];
  const existente = fila[idx];
  const itens = juntarItens(existente.items, itensNovos, podeSomarEm);
  const fundida = {
    ...existente,
    mesa: existente.mesa || nova.mesa,
    apelido: existente.apelido || nova.apelido,
    items: itens,
    // A de uma comanda não passa a ser da seguinte com o mesmo número: o envio para e pergunta (rodada 348).
    ...(nova.daComanda && [undefined, nova.daComanda.id].includes(existente.daComanda?.id) ? { daComanda: nova.daComanda } : {}),
    ...(nova.levadaAoCaixa ? { levadaAoCaixa: true } : {}),
  };
  return fila.map((e, n) => (n === idx ? fundida : e));
};

/** Remove a espera de uma comanda da fila. */
export const removerEspera = (lista, comanda) =>
  (Array.isArray(lista) ? lista : []).filter(e => e.comanda !== String(comanda ?? "").trim());

/** Total em R$ de uma espera. */
export const totalEspera = (espera) =>
  (espera?.items ?? []).reduce((s, i) => s + (i.price ?? 0) * (i.qty ?? 1), 0);

/** Quantidade de itens (unidades) de uma espera. */
export const qtdItensEspera = (espera) =>
  (espera?.items ?? []).reduce((s, i) => s + (i.qty ?? 1), 0);

/** Resumo da fila inteira: nº de pedidos, unidades e total em R$. */
export const resumoEsperas = (lista) => {
  const fila = Array.isArray(lista) ? lista : [];
  return {
    pedidos: fila.length,
    itens:   fila.reduce((s, e) => s + qtdItensEspera(e), 0),
    total:   fila.reduce((s, e) => s + totalEspera(e), 0),
  };
};
