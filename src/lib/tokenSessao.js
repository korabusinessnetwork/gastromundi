// Leitura do token de acesso da sessão (Supabase Auth), sem conferir a
// assinatura: quem confere é o servidor. Serve para a tela saber o que a RLS
// vai considerar, nunca para conceder acesso.

/**
 * O estabelecimento gravado no token de acesso (`app_metadata.tenant_id`), o
 * mesmo valor que `public.tenant_atual_id()` lê na RLS. O `session.user` não
 * serve: o `custom_access_token_hook` injeta o `tenant_id` só no token, e o
 * cadastro do usuário no Auth não o guarda.
 *
 * @param {string | null | undefined} accessToken
 * @returns {string | null} id do estabelecimento, ou null (super-admin, sem sessão, token ilegível)
 */
export function estabelecimentoDoToken(accessToken) {
  if (typeof accessToken !== "string") return null;
  const carga = accessToken.split(".")[1];
  if (!carga) return null;
  try {
    const claims = JSON.parse(atob(carga.replace(/-/g, "+").replace(/_/g, "/")));
    const id = claims?.app_metadata?.tenant_id;
    return typeof id === "string" && id ? id : null;
  } catch {
    return null;
  }
}

/**
 * O papel no estabelecimento gravado no token (`app_metadata.gastro_role`), o
 * mesmo que a RLS lê. Serve para a tela não pedir o que a RLS vai negar.
 *
 * @param {string | null | undefined} accessToken
 * @returns {string | null} "admin", "gerente", "caixa", "garcom", "plataforma" ou null
 */
export function papelDoToken(accessToken) {
  if (typeof accessToken !== "string") return null;
  const carga = accessToken.split(".")[1];
  if (!carga) return null;
  try {
    const papel = JSON.parse(atob(carga.replace(/-/g, "+").replace(/_/g, "/")))?.app_metadata?.gastro_role;
    return typeof papel === "string" && papel ? papel : null;
  } catch {
    return null;
  }
}
