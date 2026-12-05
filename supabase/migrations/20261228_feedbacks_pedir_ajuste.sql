-- ══════════════════════════════════════════════════════════════════
-- feedbacks: o dono pode pedir ajuste no plano, além de aprovar ou recusar.
--
-- Pedido do dono (2026-12-05): no Console, uma aba Feedbacks para aprovar a
-- produção ou a edição dos itens. "Pedir ajuste" devolve o plano ao Claude
-- com o que o dono escreveu; a próxima rodada reescreve o plano e ele volta
-- para "aguardando_aprovacao" (docs/05_FLUXOS/CORRECAO_DE_BUGS.md).
--
-- Nova situação 'ajustar' e RPC pedir_ajuste_plano_relato (só super-admin,
-- só para relato esperando aprovação, observação obrigatória).
-- Idempotente. RODAR MANUALMENTE no SQL Editor do Supabase.
-- ══════════════════════════════════════════════════════════════════

ALTER TABLE public.feedbacks DROP CONSTRAINT IF EXISTS feedbacks_triagem_valida;
ALTER TABLE public.feedbacks ADD CONSTRAINT feedbacks_triagem_valida CHECK (
  (triagem IS NULL OR (origem = 'equipe' AND triagem IN (
    'aguardando_aprovacao', 'aprovado', 'recusado', 'ajustar', 'corrigindo', 'corrigido', 'nao_e_bug', 'precisa_dono')))
  AND (triagem_nota IS NULL OR char_length(triagem_nota) <= 600)
  AND (plano IS NULL OR char_length(plano) <= 4000)
  AND (decisao_obs IS NULL OR char_length(decisao_obs) <= 600)
);

CREATE OR REPLACE FUNCTION public.pedir_ajuste_plano_relato(p_id uuid, p_obs text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_atual text;
  v_obs   text := NULLIF(left(btrim(COALESCE(p_obs, '')), 600), '');
BEGIN
  IF public.is_super_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Só a plataforma pede ajuste no plano de um feedback.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_obs IS NULL THEN
    RAISE EXCEPTION 'Escreva o que mudar no plano.' USING ERRCODE = 'check_violation';
  END IF;
  SELECT triagem INTO v_atual FROM public.feedbacks WHERE id = p_id AND origem = 'equipe' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Feedback não encontrado.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_atual IS DISTINCT FROM 'aguardando_aprovacao' THEN
    RAISE EXCEPTION 'Este feedback não está esperando aprovação.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE public.feedbacks
     SET triagem = 'ajustar',
         decisao_obs = v_obs,
         decidido_em = now(),
         decidido_por = COALESCE(auth.jwt() ->> 'email', auth.uid()::text),
         triagem_em = now()
   WHERE id = p_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.pedir_ajuste_plano_relato(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pedir_ajuste_plano_relato(uuid, text) TO authenticated;
