import { ehLinha, totalItensAtivos } from "@/features/comandas/regras/comandaItens";
import { naoEntrou } from "@/features/comandas/regras/pedidoQueNaoEntrou";

/** Por que a operação está parada na fila: o banco só a aceita de quem é do caixa (rodada 342). */
export const MOTIVO_ESPERA_O_CAIXA = "espera_o_caixa";

/** Parada sem aviso próprio, até um caixa, gerente ou administrador entrar no aparelho. */
export const esperaOCaixa = (op) => op?.retida?.motivo === MOTIVO_ESPERA_O_CAIXA;

/**
 * As comandas como o aparelho as deixou: a lista de partida (a cópia offline)
 * com as operações de comanda que ainda esperam a internet aplicadas por cima,
 * na ordem em que aconteceram.
 *
 * Rodada 196 (C10 da varredura de 2026-12-17): recarregar a tela sem internet
 * mostrava só a cópia, então sumia o que tinha sido feito offline e comanda
 * cobrada voltava aberta. Cada tipo repete o que `ComandasProvider` fez na
 * tela no momento em que a operação foi para a fila:
 *   - `insert`: a comanda entra no topo. Se a lista já tem a comanda, a lista
 *     fica, porque ela foi gravada depois de a comanda nascer e é mais nova;
 *   - `update`: as mudanças vão por cima da comanda;
 *   - `update_itens`: os itens que a tela mostrava, o total (quando guardado)
 *     e o resto da mudança;
 *   - `delete`: a comanda sai.
 * Mudança em comanda que não está na lista não a cria de volta.
 *
 * Só entra operação carimbada com o estabelecimento informado. A de outro
 * estabelecimento, a sem carimbo e qualquer uma quando o estabelecimento não é
 * conhecido ficam de fora (mesma regra do reenvio da fila, ADR-013 seção 3).
 * Não altera a lista nem as comandas recebidas.
 *
 * A que espera o caixa também fica de fora (rodada 342, ajuste 3): ela passa horas na fila, e a cópia é mais nova.
 * Por cima, a exclusão da conta paga esconderia a comanda do cliente seguinte, e a lista velha, os itens dele.
 * Enquanto espera, o aparelho mostra sem internet o mesmo que mostrava com ela. Nem a que ficou guardada porque a
 * comanda já tinha fechado (rodada 348): o pedido não está nela, e quem o mostra é o aviso.
 *
 * @param {object[]} comandas
 * @param {object[]} ops operações da fila offline
 * @param {string|null|undefined} tenantId
 * @returns {object[]}
 */
export function aplicarFilaNasComandas(comandas, ops, tenantId) {
  let lista = Array.isArray(comandas) ? [...comandas] : [];
  if (!tenantId || !Array.isArray(ops)) return lista;

  const mudar = (id, mudanca) => {
    lista = lista.map((c) => (c?.id === id ? { ...c, ...mudanca(c) } : c));
  };

  for (const op of ops) {
    if (!op || op.__tenant !== tenantId || esperaOCaixa(op) || naoEntrou(op)) continue;
    if (op.tipo === "insert") {
      const nova = op.payload;
      if (!nova?.id || lista.some((c) => c?.id === nova.id)) continue;
      lista = [{ ...nova }, ...lista];
    } else if (op.tipo === "update") {
      mudar(op.id, () => op.changes ?? {});
    } else if (op.tipo === "update_itens") {
      mudar(op.id, () => ({
        ...(op.resto ?? {}),
        ...(Array.isArray(op.items) ? { items: op.items } : {}),
        ...(Number.isFinite(op.total) ? { total: op.total } : {}),
      }));
    } else if (op.tipo === "delete") {
      lista = lista.filter((c) => c?.id !== op.id);
    }
  }
  return lista;
}

const DE_ITENS = ["insert", "update_itens"];
const idDaComanda = (op) => (op.tipo === "insert" ? op.payload?.id : op.id);

/**
 * O que este aparelho fez nestas comandas e ainda vai subir, na ordem: a comanda aberta aqui, os itens lançados e a
 * mudança de mesa ou de nome. A exclusão não entra: ela espera a venda, e o banco só tira o que ela conhecia. Nem a
 * operação parada, que não sobe com este login.
 *
 * @param {object[]} ops operações da fila offline
 * @param {string[]} ids
 * @param {string|null|undefined} tenantId
 * @returns {object[]}
 */
export function porSubirDaComanda(ops, ids, tenantId) {
  if (!tenantId || !Array.isArray(ops)) return [];
  return ops.filter((op) => op && op.__tenant === tenantId && !op.retida
    && [...DE_ITENS, "update"].includes(op.tipo) && ids.includes(idDaComanda(op)));
}

/** Se há pedido lançado, ou comanda aberta, por subir: é o que uma transferência apagaria (rodada 342, ajuste 3). */
export const temPedidoPorSubir = (ops, ids, tenantId) => porSubirDaComanda(ops, ids, tenantId).some(({ tipo }) => DE_ITENS.includes(tipo));

/** O que a pessoa muda numa comanda sem mexer nos itens. */
const DA_COMANDA = ["mesa", "apelido", "note", "cliente_id", "cliente_nome"];
const soDaComanda = (mudancas) => Object.fromEntries(Object.entries(mudancas ?? {}).filter(([campo]) => DA_COMANDA.includes(campo)));

/**
 * As comandas que o banco acabou de devolver, com o que este aparelho ainda não mandou por cima: as linhas lançadas
 * aqui, e a mesa e o nome. Sem isto o pedido sumia da tela até a fila subir, e a pessoa lançava de novo. Ao contrário
 * de `aplicarFilaNasComandas`, aqui o banco é o mais novo: a quantidade é a dele, e só entra a linha que ele não tem e
 * que o aparelho pôs naquele lançamento.
 *
 * @param {object[]} comandas
 * @param {object[]} ops operações da fila offline
 * @param {string|null|undefined} tenantId
 * @returns {object[]}
 */
export const comOQueFaltaSubir = (comandas, ops, tenantId) => comandas.map((comanda) => (
  porSubirDaComanda(ops, [comanda.id], tenantId).reduce((atual, op) => {
    const { tipo, items, baseUids = [], changes, resto } = op;
    const mudada = { ...atual, ...soDaComanda(tipo === "update" ? changes : resto) };
    if (tipo !== "update_itens" || !Array.isArray(items)) return mudada;
    const jaLa = Array.isArray(atual.items) ? atual.items : [];
    const lancadas = items.filter((i) => ehLinha(i) && i.uid && !baseUids.includes(i.uid) && !jaLa.some((l) => l?.uid === i.uid));
    if (lancadas.length === 0) return mudada;
    const juntos = [...jaLa, ...lancadas];
    return { ...mudada, items: juntos, total: totalItensAtivos(juntos) };
  }, comanda)
));
