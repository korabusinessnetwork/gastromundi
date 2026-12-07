// Atalhos do pagamento em dinheiro na Frente de Caixa.

/**
 * Botões de nota para o valor recebido: o valor exato e as próximas notas
 * redondas acima do total (o que o cliente costuma entregar). No máximo
 * quatro, sem repetir, em ordem crescente.
 * @param {number} total
 * @returns {number[]}
 */
export function sugestoesDeNotas(total) {
  const t = Math.round((Number(total) || 0) * 100) / 100;
  if (t <= 0) return [];
  const sugestoes = [t];
  for (const nota of [5, 10, 20, 50, 100, 200]) {
    const redondo = Math.ceil(t / nota) * nota;
    if (redondo > t && !sugestoes.includes(redondo)) sugestoes.push(redondo);
  }
  return sugestoes.sort((a, b) => a - b).slice(0, 4);
}

const LIMITE_CENTAVOS = 99_999_999; // R$ 999.999,99

/**
 * Teclado numérico de caixa: os dígitos entram pela direita, em centavos.
 * Digitar 5, 0, 0, 0 dá R$ 50,00, sem precisar achar a vírgula.
 * @param {number} centavos valor atual, em centavos
 * @param {string} tecla "0".."9", "00", "apagar" ou "limpar"
 * @returns {number} novo valor, em centavos
 */
export function aplicarTecla(centavos, tecla) {
  const atual = Math.max(0, Math.trunc(Number(centavos) || 0));
  if (tecla === "limpar") return 0;
  if (tecla === "apagar") return Math.floor(atual / 10);
  if (tecla === "00") return atual * 100 > LIMITE_CENTAVOS ? atual : atual * 100;
  if (/^\d$/.test(tecla)) {
    const novo = atual * 10 + Number(tecla);
    return novo > LIMITE_CENTAVOS ? atual : novo;
  }
  return atual;
}
