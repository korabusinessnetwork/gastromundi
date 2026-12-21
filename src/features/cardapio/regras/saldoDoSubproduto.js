// A quantidade em estoque do subproduto na janela de cadastro (rodada 214,
// TD048 item 1, migration 20270216). Mudar o saldo pede a senha de um gerente
// ou admin; por isso a quantidade só vai ao banco quando muda. Vazia quer dizer
// "não mexe no saldo": salvar o nome não pede senha e não volta o saldo que
// uma venda baixou com a janela aberta.

/** O número digitado no campo, com vírgula ou ponto. Vazio é zero, como a janela sempre leu. */
export function lerQuantidade(texto) {
  return parseFloat(String(texto || "0").replace(",", "."));
}

/**
 * A quantidade a mandar ao banco: null quando não controla estoque ou quando o
 * número digitado é o de antes; senão o número digitado (NaN incluso, para a
 * validação da janela recusar antes de chamar o banco).
 *
 * @param {{ controlaEstoque: boolean, texto: string|undefined, deAntes: number }} dados
 * @returns {number|null}
 */
export function quantidadeParaGravar({ controlaEstoque, texto, deAntes }) {
  if (!controlaEstoque) return null;
  const digitada = lerQuantidade(texto);
  return digitada === Number(deAntes) ? null : digitada;
}
