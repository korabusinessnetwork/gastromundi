// Assinatura de mudanças ao vivo (Supabase Realtime), na camada de dados.
// Os ganchos que mantêm uma lista sincronizada entre aparelhos (mesas, cozinha,
// delivery, caixa, comandas, estoque, Jarvas) assinam por aqui, para nenhum
// código fora de `dados/` falar com o Supabase (meta da fase F do plano de
// refatoração, cobrada pelo lint).
//
// Filtro por estabelecimento (plano de capacidade, 2026-12-05): sem filtro, o
// Supabase confere cada mudança de qualquer cliente contra todos os aparelhos
// conectados de todos os clientes, e isso trava com volume. Aqui cada
// assinatura leva `tenant_id=eq.<id>` em INSERT e UPDATE. A RLS continua sendo
// quem garante o isolamento; o filtro só poupa o banco de trabalho inútil.

import { supabase } from "@/lib/supabase";

const EVENTOS = ["INSERT", "UPDATE", "DELETE"];

/**
 * O estabelecimento gravado no token de acesso (`app_metadata.tenant_id`), o
 * mesmo valor que `public.tenant_atual_id()` lê na RLS. O `session.user` não
 * serve: o `custom_access_token_hook` injeta o `tenant_id` só no token.
 * Não confere assinatura do token; quem confere é o servidor.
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
 * As ligações `postgres_changes` de um canal. Com estabelecimento, INSERT e
 * UPDATE saem filtrados por `tenant_id`; DELETE sai sem filtro, porque o
 * Supabase não filtra DELETE. Sem estabelecimento (super-admin), sai como
 * sempre foi: uma ligação só, sem filtro.
 *
 * @param {{ event?: string, table: string }} alvo
 * @param {string | null} tenantId
 * @returns {Array<{ event: string, schema: "public", table: string, filter?: string }>}
 */
export function ligacoesDoCanal({ event = "*", table }, tenantId) {
  if (!tenantId) return [{ event, schema: "public", table }];
  const eventos = event === "*" ? EVENTOS : [event];
  return eventos.map((e) =>
    e === "DELETE"
      ? { event: e, schema: "public", table }
      : { event: e, schema: "public", table, filter: `tenant_id=eq.${tenantId}` },
  );
}

/**
 * Verdadeiro quando o evento traz um `tenant_id` de outro estabelecimento.
 * Acontece com DELETE, que chega sem filtro; para os outros é só defesa.
 */
export function eventoDeOutroEstabelecimento(payload, tenantId) {
  if (!tenantId) return false;
  const registro = payload?.eventType === "DELETE" ? payload?.old : payload?.new;
  const dele = registro?.tenant_id;
  return typeof dele === "string" && dele !== tenantId;
}

/**
 * Assina as mudanças de uma tabela do estabelecimento logado e devolve a
 * função que cancela a assinatura (para o retorno de um `useEffect`).
 *
 * O canal só abre quando a sessão é lida, e é refeito sozinho se o
 * estabelecimento do token mudar (outro login sem recarregar a página), para
 * nenhum provider precisar remontar.
 *
 * @param {string} canal - nome único do canal
 * @param {{ event?: string, table: string }} alvo - o que ouvir (schema public)
 * @param {(payload: object) => void} aoMudar - recebe o evento do Realtime
 * @returns {() => void} cancela a assinatura
 */
export function assinarMudancas(canal, { event = "*", table }, aoMudar) {
  let ativo = true;
  let channel = null;
  let tenantDoCanal = null;

  const montar = (tenantId) => {
    if (!ativo || (channel && tenantId === tenantDoCanal)) return;
    if (channel) supabase.removeChannel(channel);
    tenantDoCanal = tenantId;
    // Nome diferente por estabelecimento: o canal antigo pode ainda estar
    // saindo quando o novo é criado.
    let novo = supabase.channel(tenantId ? `${canal}:${tenantId}` : canal);
    for (const ligacao of ligacoesDoCanal({ event, table }, tenantId)) {
      novo = novo.on("postgres_changes", ligacao, (payload) => {
        if (!eventoDeOutroEstabelecimento(payload, tenantId)) aoMudar(payload);
      });
    }
    channel = novo.subscribe();
  };

  const escuta = supabase.auth.onAuthStateChange?.((_evento, session) => {
    montar(estabelecimentoDoToken(session?.access_token));
  });
  Promise.resolve(supabase.auth.getSession?.())
    .then((r) => montar(estabelecimentoDoToken(r?.data?.session?.access_token)))
    .catch(() => montar(null));

  return () => {
    ativo = false;
    escuta?.data?.subscription?.unsubscribe?.();
    if (channel) supabase.removeChannel(channel);
  };
}
