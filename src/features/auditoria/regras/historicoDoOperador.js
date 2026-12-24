// Quem vai para o histórico de operadores (operator_logs), rodada 297.
//
// O histórico é de um estabelecimento: a coluna tenant_id é obrigatória, nasce
// do token (tenant_atual_id()) e a regra de isolamento do banco recusa a linha
// sem estabelecimento (ADR-008). A conta da plataforma (Console) não tem
// estabelecimento, então o login e a saída dela mandavam uma linha que o banco
// recusava com 403. A trilha da plataforma, se um dia existir, é gravada pelo
// servidor, em lugar próprio.

/**
 * @param {{ role?: string|null, estabelecimento?: string|null }} quem
 * @returns {boolean}
 */
export const vaiParaOHistorico = ({ role, estabelecimento } = {}) =>
  role !== "plataforma" && Boolean(estabelecimento);
