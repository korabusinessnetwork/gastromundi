-- ══════════════════════════════════════════════════════════════════
-- 20270304 · Só o administrador ativo no cadastro mexe em usuários e na
--            matriz de permissões por cargo (role_permissions).
-- Rodada 230 (ajustes da revisão).
--
-- O DEFEITO (anterior à rodada 230)
-- As regras users_insert_admin, users_update_admin e users_delete_admin
-- (20260739) e as três role_permissions_*_admin (20260828) olham só o cargo que
-- está no token. O token vale por até uma hora depois do login ou da última
-- renovação, e rebaixar ou desligar alguém não o invalida. Nesse intervalo,
-- quem deixou de ser administrador fazia:
--   1. UPDATE na própria linha de users (role = 'admin', ou active = true);
--   2. a partir daí o cadastro dizia de novo que ele era administrador ativo, e
--      as funções que conferem o cadastro (a chave Pix, por exemplo) o deixavam
--      passar;
--   3. na renovação, o gancho do token lê o cadastro e devolvia o cargo de
--      administrador. O acesso não acabava nunca.
-- E na matriz de permissões, que o banco lê, entre outras, em pode_ver_clientes (20270117),
-- estoque_quem_ajusta (20270211) e jarvas_quem_cadastra_cardapio (20270218):
--   4. liberava para o próprio cargo novo o que o dono tirou, ou gravava
--      Configurações desligada no cargo de administrador, o que deixa todos os
--      administradores sem a tela. A linha fica depois de o token expirar.
--
-- O CONSERTO
-- admin_ativo_no_cadastro() diz se quem chama é, agora, administrador ativo
-- deste estabelecimento no cadastro. Três regras RESTRICTIVE em users e três em
-- role_permissions (criar, mudar e excluir) exigem isso, POR CIMA das que já
-- existem: nenhuma regra antiga muda, e ninguém passa a poder mais do que podia.
--
-- O QUE CONTINUA IGUAL
-- - A leitura das duas tabelas não muda: o login depende de users, e o app de
--   todos os cargos lê a matriz para abrir.
-- - O servidor (service_role) ignora RLS: a conta de acesso do funcionário
--   (manage-user), o provisionamento pelo Console e o cadastro pelo site.
-- - O super-admin não é barrado por estas regras.
-- - O administrador ativo muda a própria linha, inclusive para deixar de ser
--   administrador.
-- Provado no cenário de banco 134.
--
-- PODE SER APLICADA SOZINHA, antes ou depois da 20270301 (a chave Pix), e
-- nenhuma tela precisa dela. O melhor é aplicar com o app desta rodada já no ar:
-- é ele que avisa o único administrador antes de mudar o próprio cargo, e depois
-- desta migration quem deixa de ser administrador não volta sozinho.
--
-- ANTES DE APLICAR: rode a consulta só de leitura que lista estabelecimento sem
-- administrador ativo com conta de acesso (specs/pix-no-valor-certo.md, seção 8).
-- Nele, ninguém da loja mexe em usuários nem na matriz depois desta migration.
--
-- PARA VOLTAR ATRÁS: DROP POLICY nas seis regras e DROP FUNCTION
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
  'Se quem chama é, agora, administrador ativo deste estabelecimento no cadastro, e não só no token (20270304). Usada nas regras RESTRICTIVE de users e de role_permissions.';

-- Quem está logado precisa executar: a regra roda com a permissão de quem chama.
REVOKE ALL ON FUNCTION public.admin_ativo_no_cadastro() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_ativo_no_cadastro() TO authenticated;

-- ── 2. As três travas de users ────────────────────────────────────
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

-- ── 3. As três travas da matriz de permissões por cargo ───────────
-- A tela grava com um upsert, que passa pela regra de criar e pela de mudar.
DROP POLICY IF EXISTS role_permissions_insert_so_admin_ativo ON public.role_permissions;
CREATE POLICY role_permissions_insert_so_admin_ativo ON public.role_permissions AS RESTRICTIVE FOR INSERT
  WITH CHECK (public.admin_ativo_no_cadastro() OR public.is_super_admin() IS TRUE);

DROP POLICY IF EXISTS role_permissions_update_so_admin_ativo ON public.role_permissions;
CREATE POLICY role_permissions_update_so_admin_ativo ON public.role_permissions AS RESTRICTIVE FOR UPDATE
  USING (public.admin_ativo_no_cadastro() OR public.is_super_admin() IS TRUE)
  WITH CHECK (public.admin_ativo_no_cadastro() OR public.is_super_admin() IS TRUE);

DROP POLICY IF EXISTS role_permissions_delete_so_admin_ativo ON public.role_permissions;
CREATE POLICY role_permissions_delete_so_admin_ativo ON public.role_permissions AS RESTRICTIVE FOR DELETE
  USING (public.admin_ativo_no_cadastro() OR public.is_super_admin() IS TRUE);

SELECT public.vigia_aceitar('20270304_so_admin_ativo_mexe_em_usuarios');
