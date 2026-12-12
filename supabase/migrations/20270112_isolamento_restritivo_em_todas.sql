-- ══════════════════════════════════════════════════════════════════
-- 20270112 · Isolamento por estabelecimento em todas as tabelas
--            (Onda 2, rodada 2.2 da revisão de 2026-12, B-14 e X-15)
--
-- A regra do projeto é que toda tabela com tenant_id tenha, além das policies
-- que dão acesso, uma policy RESTRICTIVE que corta qualquer linha de outro
-- estabelecimento. Assim um erro numa policy de acesso (um OR a mais, uma
-- policy nova esquecida) nunca vira vazamento entre estabelecimentos.
--
-- Conferido em produção (2026-12-12): onze tabelas com tenant_id e policies de
-- acesso não tinham a trava. As que não têm policy nenhuma (só o servidor lê)
-- já estão fechadas pela própria RLS e ficam como estão.
--
-- A trava só estreita: ela não dá acesso a ninguém que já não tinha. Por isso
-- ela deixa passar o super-admin (o Console lê assinatura e configuração de
-- todos) e, em users e cadastros_self_service, a própria linha de quem está
-- logado, que é o que o app lê antes de o token trazer o estabelecimento.
--
-- Para conferir de novo em produção:
--   select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
--   join pg_attribute a on a.attrelid = c.oid and a.attname = 'tenant_id'
--   where n.nspname = 'public' and c.relkind = 'r'
--     and exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname)
--     and not exists (select 1 from pg_policies p where p.schemaname = 'public'
--                     and p.tablename = c.relname and p.permissive = 'RESTRICTIVE');
--   (tem de voltar vazio)
--
-- Idempotente.
-- ══════════════════════════════════════════════════════════════════

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'assinaturas',
    'assinaturas_pagamentos',
    'ia_uso',
    'nfce_inutilizacoes',
    'role_permissions',
    'solicitacoes_conta',
    'tenant_addons',
    'tenant_certificado_fiscal',
    'tenant_fiscal_config'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_tenant_isolation', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR ALL '
      'USING (tenant_id = tenant_atual_id() OR is_super_admin()) '
      'WITH CHECK (tenant_id = tenant_atual_id() OR is_super_admin())',
      t || '_tenant_isolation', t
    );
  END LOOP;
END $$;

-- users e cadastros_self_service: também a própria linha de quem está logado.
DROP POLICY IF EXISTS users_tenant_isolation ON public.users;
CREATE POLICY users_tenant_isolation ON public.users AS RESTRICTIVE FOR ALL
  USING (tenant_id = tenant_atual_id() OR auth_id = auth.uid() OR is_super_admin())
  WITH CHECK (tenant_id = tenant_atual_id() OR is_super_admin());

DROP POLICY IF EXISTS cadastros_self_service_tenant_isolation ON public.cadastros_self_service;
CREATE POLICY cadastros_self_service_tenant_isolation ON public.cadastros_self_service AS RESTRICTIVE FOR ALL
  USING (tenant_id = tenant_atual_id() OR auth_id = auth.uid() OR is_super_admin())
  WITH CHECK (tenant_id = tenant_atual_id() OR auth_id = auth.uid() OR is_super_admin());
