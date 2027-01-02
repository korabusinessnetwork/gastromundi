// Mudar o próprio cargo de administrador (ajuste da revisão da rodada 230).
// Quem deixa de ser administrador não volta sozinho: desde a migration 20270304
// o banco confere o cadastro de quem grava, e recusa. Se não sobra ninguém que
// devolva o cargo, o estabelecimento fica sem quem mexa em usuários.

export const UNICO_ADMINISTRADOR =
  "Você é o único administrador. Torne outra pessoa administradora antes de mudar o seu cargo.";

// Cadastro sem conta de acesso (a criação da conta falhou, ou ela ainda não
// chegou à lista desta tela): a pessoa não entra, e não devolve cargo nenhum.
export const OUTRO_ADMIN_SEM_CONTA =
  "Nenhum outro administrador consegue entrar no sistema ainda. Se você acabou de cadastrar um, recarregue a tela. Se não, exclua esse cadastro e faça de novo.";

const LIVRE = { trava: null, pedeConfirmacao: false };

/**
 * O que acontece se o cadastro aberto deixar de ser de administrador.
 *
 * @param {object} p
 * @param {number|null} p.editadoId quem está com o cadastro aberto; null ao cadastrar alguém novo
 * @param {number|undefined} p.usuarioId quem está logado
 * @param {Array<{ id: number, role: string, active?: boolean, auth_id?: string|null }>} p.usuarios a lista da tela
 * @returns {{ trava: string|null, pedeConfirmacao: boolean }} `trava` é o motivo de não poder
 */
export function mudancaDoProprioCargo({ editadoId, usuarioId, usuarios }) {
  const euSouAdmin = usuarios.some((u) => u.id === usuarioId && u.role === "admin");
  if (editadoId !== usuarioId || !euSouAdmin) return LIVRE;
  const outros = usuarios.filter((u) => u.id !== usuarioId && u.role === "admin" && u.active !== false);
  if (outros.length === 0) return { trava: UNICO_ADMINISTRADOR, pedeConfirmacao: false };
  if (!outros.some((u) => u.auth_id)) return { trava: OUTRO_ADMIN_SEM_CONTA, pedeConfirmacao: false };
  return { trava: null, pedeConfirmacao: true };
}
