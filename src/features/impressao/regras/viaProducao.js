// Via de produção (o papel da cozinha e do bar), montada a partir do pedido.
// Pura: o sistema usa aqui, e o Kora Printer usa a MESMA função empacotada
// (src/features/impressao/regras/motorDocumento.js), para o papel sair igual
// pelos dois caminhos.

export function escolhasDoItem(item) {
  const escolhas = item?.combo?.escolhas;
  if (!Array.isArray(escolhas)) return [];
  return escolhas
    .filter((e) => e?.nome)
    .map((e) => ({ nome: String(e.nome), qtd: Math.max(1, Number(e.qtd) || 1) }));
}

/**
 * Monta a via de produção (ticket de cozinha) — só itens produzíveis
 * (exclui cancelados e os marcados `produzivel: false`), sem preço,
 * sem forma de pagamento: só o que a cozinha precisa saber.
 *
 * @param {{pedido: object}} params
 * @returns {object}
 */
export function montarViaProducao({ pedido } = {}) {
  const itens = (Array.isArray(pedido?.items) ? pedido.items : [])
    .filter((i) => !i?.cancelado && i?.produzivel !== false)
    .map((i) => ({
      // `id` (do produto) e `category` não são impressos — são o que o
      // roteamento por ponto de impressão consulta (src/features/impressao/regras/
      // pontos.js). Sem eles aqui, a via chegaria no despacho sem como
      // saber em qual estação cada item sai e tudo cairia no padrão.
      id: i.id ?? null,
      category: typeof i.category === "string" ? i.category : "",
      nome: i.name ?? "",
      qty: Number(i.qty) || 1,
      obs: Array.isArray(i.obs) ? i.obs : (i.obs ? [i.obs] : []),
      // A cozinha PRECISA da composição: sem ela o ticket diz "1x Combo"
      // e ninguém na bancada sabe qual hambúrguer montar.
      escolhas: escolhasDoItem(i),
    }));

  return {
    tipo: "via_producao",
    comanda: pedido?.comanda ?? null,
    // Complemento opcional da comanda (o "nome" que o garçom digita no
    // /palm, ex.: "Mesa VIP", "João da esquina"). Separado do número da
    // comanda: sai impresso como referência, sem se misturar com ele.
    apelido: pedido?.apelido ?? null,
    mesa: pedido?.mesa ?? null,
    garcom: pedido?.garcom ?? null,
    // Horário de LANÇAMENTO (B1): mais recente launched_at entre os itens
    // (última rodada enviada à produção). Fallback para created_at em
    // comandas antigas cujos itens não têm launched_at.
    horario: horarioLancamentoPedido(pedido),
    itens,
  };
}

/**
 * Resolve o horário de lançamento de um pedido para a via de produção:
 * o launched_at mais recente entre os itens (a última rodada enviada à
 * cozinha). Cai para pedido.launched_at e depois created_at quando os
 * itens não carregam o marco (comandas anteriores ao B1). Pura.
 *
 * @param {object} pedido
 * @returns {string} timestamp ISO8601
 */
export function horarioLancamentoPedido(pedido) {
  const marcos = (Array.isArray(pedido?.items) ? pedido.items : [])
    .map((i) => i?.launched_at)
    .filter(Boolean);
  if (marcos.length > 0) {
    return marcos.reduce((maisRecente, m) => (m > maisRecente ? m : maisRecente));
  }
  return pedido?.launched_at ?? pedido?.created_at ?? new Date().toISOString();
}
