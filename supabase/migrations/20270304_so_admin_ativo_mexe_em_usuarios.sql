-- ══════════════════════════════════════════════════════════════════
-- 20270304 · Só o administrador ativo no cadastro mexe em usuários.
-- Rodada 230 (ajuste da revisão).
--
-- O DEFEITO (anterior à rodada 230)
-- As regras users_insert_admin, users_update_admin e users_delete_admin
-- (20260739) olham só o cargo que está no token. O token vale por até uma hora
-- depois do login ou da última renovação, e rebaixar ou desligar alguém não o
-- invalida. Nesse intervalo, quem deixou de ser administrador fazia:
--   1. UPDATE na própria linha de users (role = 'admin', ou active = true);
--   2. a partir daí o cadastro dizia de novo que ele era administrador ativo, e
--      as funções que conferem o cadastro (a chave Pix, por exemplo) o deixavam
--      passar;
--   3. na renovação, o gancho do token lê o cadastro e devolvia o cargo de
--      administrador. O acesso não acabava nunca.
--
-- O CONSERTO
-- admin_ativo_no_cadastro() diz se quem chama é, agora, administrador ativo
-- deste estabelecimento no cadastro. Três regras RESTRICTIVE em users (criar,
-- mudar e excluir) exigem isso, POR CIMA das que já existem: nenhuma regra
-- antiga muda, e ninguém passa a poder mais do que podia.
--
-- O QUE CONTINUA IGUAL
-- - A leitura de users (o login depende dela) não muda.
-- - O servidor (service_role) ignora RLS: a conta de acesso do funcionário
--   (manage-user), o provisionamento pelo Console e o cadastro pelo site.
-- - O super-admin não é barrado por estas regras.
-- - O administrador ativo muda a própria linha, inclusive para deixar de ser
--   administrador.
-- Provado no cenário de banco 134.
--
-- PODE SER APLICADA SOZINHA, antes ou depois da 20270301 (a chave Pix), e não
-- depende de publicar o app: nenhuma tela muda.
--
-- PARA VOLTAR ATRÁS: DROP POLICY nas três regras e DROP FUNCTION
-- admin_ativo_no_cadastro().
--
-- Idempotente: CREATE OR REPLACE e DROP POLICY IF EXISTS. RODAR MANUALMENTE no
-- SQL Editor.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. Administrador ativo, pelo cadastro ─────────────────────────
-- SECURITY DEFINER: a regra de users consulta users, e com a RLS de quem chama
-- ela dependeria de si mesma. Só responde sobre quem chama.
--
-- VOLATILE de propósito, e não STABLE: a cada chamada ela lê o cadastro como
-- está naquele instante. Com STABLE, quem mandasse a gravação no mesmo momento
-- em que estava sendo rebaixado esperava a linha liberar e gravava por cima,
-- porque a conferência usaria a foto de antes (cenário 134, bloco 7).
CREATE OR REPLACE FUNCTION public.admin_ativo_no_cadastro()
RETURNS boolean
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.users u
     WHERE u.auth_id = auth.uid()
       AND u.tenant_id = public.tenant_atual_id()
       AND u.active IS TRUE
       AND u.role = 'admin'
  );
$$;

COMMENT ON FUNCTION public.admin_ativo_no_cadastro() IS
  'Se quem chama é, agora, administrador ativo deste estabelecimento no cadastro, e não só no token (20270304). Usada nas regras RESTRICTIVE de users.';

-- Quem está logado precisa executar: a regra roda com a permissão de quem chama.
REVOKE ALL ON FUNCTION public.admin_ativo_no_cadastro() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_ativo_no_cadastro() TO authenticated;

-- ── 2. As três travas ─────────────────────────────────────────────
DROP POLICY IF EXISTS users_insert_so_admin_ativo ON public.users;
CREATE POLICY users_insert_so_admin_ativo ON public.users AS RESTRICTIVE FOR INSERT
  WITH CHECK (public.admin_ativo_no_cadastro() OR public.is_super_admin() IS TRUE);

DROP POLICY IF EXISTS users_update_so_admin_ativo ON public.users;
CREATE POLICY users_update_so_admin_ativo ON public.users AS RESTRICTIVE FOR UPDATE
  USING (public.admin_ativo_no_cadastro() OR public.is_super_admin() IS TRUE)
  WITH CHECK (public.admin_ativo_no_cadastro() OR public.is_super_admin() IS TRUE);

DROP POLICY IF EXISTS users_delete_so_admin_ativo ON public.users;
CREATE POLICY users_delete_so_admin_ativo ON public.users AS RESTRICTIVE FOR DELETE
  USING (public.admin_ativo_no_cadastro() OR public.is_super_admin() IS TRUE);

SELECT public.vigia_aceitar('20270304_so_admin_ativo_mexe_em_usuarios');
