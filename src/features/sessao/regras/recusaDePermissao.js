// A gravação recusada por permissão (rodada 297).
//
// Quando o banco ou a função manage-user recusam uma gravação de quem está
// logado por falta de permissão, o cadastro dessa pessoa pode ter mudado em
// outro aparelho (perdeu o cargo de administrador, foi desligada). A sessão
// relê o próprio cadastro em vez de seguir mostrando telas que o servidor já
// recusa.
//
// Conta como recusa:
// - 42501 do Postgres (a regra de segurança da tabela recusou a linha) e as
//   mensagens "permission denied" e "policy" que o app já traduz para "Sem
//   permissão para realizar esta ação.";
// - a gravação que volta sem linha nenhuma (`no_rows_updated` e
//   `no_rows_deleted`, do SessaoProvider): a regra de segurança esconde a linha;
// - 401 e 403 da função do servidor.

const CODIGOS = new Set(["42501", "no_rows_updated", "no_rows_deleted"]);

/** @param {{ code?: string, message?: string, status?: number }|null|undefined} erro */
export function recusadaPorPermissao(erro) {
  if (!erro) return false;
  if (CODIGOS.has(erro.code)) return true;
  if (erro.status === 401 || erro.status === 403) return true;
  return /permission denied|policy/i.test(String(erro.message ?? ""));
}
