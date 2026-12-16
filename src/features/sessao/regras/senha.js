// Senha mínima do sistema inteiro (Onda 6, 3.2 do plano do que faltou da
// revisão de 2026-12). Vale ao criar ou trocar senha, em qualquer porta:
// cadastro pelo site, funcionário, Console. Senha antiga mais curta continua
// entrando, porque o login confere a senha guardada.
//
// O servidor tem a própria constante (supabase/functions/_shared/
// validacaoProvisionamento.ts); src/lib/senhaMinimaGuard.test.js reprova se
// as duas divergirem.

export const MIN_SENHA = 8;

export const MENSAGEM_SENHA_CURTA = `Use pelo menos ${MIN_SENHA} caracteres.`;

/** @param {string|null|undefined} senha */
export function senhaCurta(senha) {
  return String(senha ?? "").length < MIN_SENHA;
}
