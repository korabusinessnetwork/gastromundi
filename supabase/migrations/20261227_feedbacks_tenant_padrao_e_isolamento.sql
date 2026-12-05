-- ══════════════════════════════════════════════════════════════════
-- feedbacks: o relato da equipe volta a ser gravado, e o isolamento entre
-- estabelecimentos deixa de ter brecha.
--
-- 1. tenant_id sem valor padrão: o botão "Reportar algo" não manda o
--    estabelecimento (como em vendas, produtos e as outras tabelas, ele vem do
--    login), então TODO relato era recusado pela RLS e a tela dizia "Não deu
--    para enviar agora". Nenhum relato da equipe chegou a ser gravado. Agora o
--    padrão é tenant_atual_id(), igual às outras tabelas.
-- 2. A policy RESTRICTIVE liberava tudo quando tenant_atual_id() IS NULL: uma
--    conta sem estabelecimento no login (por exemplo, a recém-criada no
--    cadastro do site, antes de pagar) lia os relatos de todos. Sai o "OR".
--    O Console lê pela RPC relatos_bug_plataforma (SECURITY DEFINER, super
--    admin), e a avaliação do cliente da vitrine grava pela RPC
--    registrar_feedback_cliente: nenhum dos dois depende dessa brecha.
--
-- Idempotente. RODAR MANUALMENTE no SQL Editor do Supabase.
-- ══════════════════════════════════════════════════════════════════

ALTER TABLE public.feedbacks ALTER COLUMN tenant_id SET DEFAULT public.tenant_atual_id();

DROP POLICY IF EXISTS feedbacks_tenant_isolation ON public.feedbacks;
CREATE POLICY feedbacks_tenant_isolation
  ON public.feedbacks
  AS RESTRICTIVE
  FOR ALL
  USING (tenant_id = public.tenant_atual_id())
  WITH CHECK (tenant_id = public.tenant_atual_id());
