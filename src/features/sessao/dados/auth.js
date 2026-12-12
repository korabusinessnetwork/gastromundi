// Supabase Auth, a única porta do app para entrar, sair e ler a sessão
// (ADR-015, tarefas 1.5 e 2.2 do plano de refatoração). As funções devolvem o
// mesmo resultado do supabase-js, sem interpretar.

import { supabase } from "@/lib/supabase";

export function obterSessaoAuth() {
  return supabase.auth.getSession();
}

/** `captchaToken` só existe com o captcha ligado (I-10, src/lib/captcha.js). */
export function entrarComSenha(email, password, captchaToken = null) {
  return supabase.auth.signInWithPassword(
    captchaToken ? { email, password, options: { captchaToken } } : { email, password },
  );
}

export function sairDoAuth() {
  return supabase.auth.signOut();
}

/** Devolve `{ data: { subscription } }`, como o supabase-js. */
export function aoMudarSessaoAuth(callback) {
  return supabase.auth.onAuthStateChange(callback);
}
