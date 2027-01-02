import { vi } from "vitest";

/**
 * Sessão do Supabase para os testes do contexto que precisam de alguém logado.
 *
 * Rodada 193 (C9): a fila offline só é reenviada com usuário logado, com o
 * estabelecimento da sessão conhecido e com o token guardado no navegador.
 * Os testes do dreno abriam o app sem sessão nenhuma e passavam porque o
 * dreno não conferia isso; agora eles entram como no salão de verdade.
 */

export const TENANT_DE_TESTE = "55555555-5555-5555-5555-555555555555";

const b64url = (o) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** Token de acesso com o estabelecimento em `app_metadata`, como o hook do Auth grava. */
export const TOKEN_DE_TESTE =
  `${b64url({ alg: "HS256" })}.${b64url({ sub: "auth-teste", app_metadata: { tenant_id: TENANT_DE_TESTE } })}.x`;

export const PERFIL_DE_TESTE = {
  id: 1, name: "Ana", username: "ana", role: "admin", auth_id: "auth-teste", permissions: null,
};

/** Guarda o token onde o supabase-js guarda, no localStorage. */
export function guardarTokenDeTeste(token = TOKEN_DE_TESTE) {
  window.localStorage.setItem("sb-teste-auth-token", JSON.stringify({ access_token: token }));
}

/** Um token de acesso de outro estabelecimento ou cargo. Sem `cargo`, o token não traz nenhum. */
export const tokenDe = ({ tenantId, cargo, authId = "auth-teste" }) =>
  `${b64url({ alg: "HS256" })}.${b64url({ sub: authId, app_metadata: { tenant_id: tenantId, gastro_role: cargo } })}.x`;

/**
 * Abre a próxima montagem do app já logada: token guardado, `getSession` com a
 * sessão e a busca do perfil em `users` achando o usuário. `mockSupabase.from`
 * e `mockSupabase.auth.getSession` precisam ser `vi.fn()`; quem chama devolve o
 * `getSession` para "sem sessão" no `beforeEach`, porque `vi.clearAllMocks` não
 * desfaz a resposta trocada aqui.
 */
export function abrirSessaoDeTeste(mockSupabase) {
  guardarTokenDeTeste();
  mockSupabase.auth.getSession.mockResolvedValue({
    data: { session: { access_token: TOKEN_DE_TESTE, user: { id: PERFIL_DE_TESTE.auth_id } } },
  });
  const padrao = mockSupabase.from.getMockImplementation();
  mockSupabase.from.mockImplementation((tabela) => {
    const api = padrao(tabela);
    if (tabela !== "users") return api;
    const selectOriginal = api.select;
    api.select = vi.fn((...args) => {
      const builder = selectOriginal(...args);
      builder.single = vi.fn(() => Promise.resolve({ data: PERFIL_DE_TESTE, error: null }));
      builder.maybeSingle = builder.single;
      return builder;
    });
    return api;
  });
}
