-- ══════════════════════════════════════════════════════════════════
-- feedbacks: correção de bugs com plano e aprovação do dono.
--
-- Pedido do dono (2026-11-30): o bug relatado pela equipe é lido por uma
-- sessão do Claude que investiga e escreve um PLANO. O dono aprova ou recusa
-- no Console (console.kora.codes, aba Bugs). Só o que ele aprovou é
-- corrigido, na sessão seguinte. Roteiro: docs/05_FLUXOS/CORRECAO_DE_BUGS.md.
--
--   triagem
--     NULL                   ainda não lido
--     'aguardando_aprovacao' plano escrito, esperando o dono
--     'aprovado'             o dono aprovou, a próxima sessão corrige
--     'recusado'             o dono recusou o plano
--     'corrigindo'           a sessão está corrigindo
--     'corrigido'            a correção está no ar
--     'nao_e_bug'            sugestão, dúvida ou comportamento esperado
--     'precisa_dono'         falta informação ou decisão que não cabe num plano
--   triagem_nota    resumo para quem usa o sistema (até 600 letras)
--   plano           o que a sessão pretende fazer (até 4000 letras)
--   decisao_obs     o que o dono escreveu ao aprovar ou recusar
--   decidido_em / decidido_por
--
-- Leitura e decisão do Console por RPC (SECURITY DEFINER com
-- is_super_admin()): a RLS de feedbacks isola por estabelecimento, e o
-- Console precisa ver todos. A sessão do Claude escreve pela Management API.
-- Idempotente. RODAR MANUALMENTE no SQL Editor do Supabase.
-- ══════════════════════════════════════════════════════════════════

ALTER TABLE public.feedbacks
  ADD COLUMN IF NOT EXISTS triagem      text,
  ADD COLUMN IF NOT EXISTS triagem_nota text,
  ADD COLUMN IF NOT EXISTS triagem_em   timestamptz,
  ADD COLUMN IF NOT EXISTS plano        text,
  ADD COLUMN IF NOT EXISTS decisao_obs  text,
  ADD COLUMN IF NOT EXISTS decidido_em  timestamptz,
  ADD COLUMN IF NOT EXISTS decidido_por text;

ALTER TABLE public.feedbacks DROP CONSTRAINT IF EXISTS feedbacks_triagem_valida;
ALTER TABLE public.feedbacks ADD CONSTRAINT feedbacks_triagem_valida CHECK (
  (triagem IS NULL OR (origem = 'equipe' AND triagem IN (
    'aguardando_aprovacao', 'aprovado', 'recusado', 'corrigindo', 'corrigido', 'nao_e_bug', 'precisa_dono')))
  AND (triagem_nota IS NULL OR char_length(triagem_nota) <= 600)
  AND (plano IS NULL OR char_length(plano) <= 4000)
  AND (decisao_obs IS NULL OR char_length(decisao_obs) <= 600)
);

DROP INDEX IF EXISTS public.feedbacks_bugs_novos_idx;
CREATE INDEX IF NOT EXISTS feedbacks_bugs_idx
  ON public.feedbacks (created_at)
  WHERE origem = 'equipe' AND NOT resolvido;

-- ── Console: lista os relatos de bug de todos os estabelecimentos ──
CREATE OR REPLACE FUNCTION public.relatos_bug_plataforma(p_limite integer DEFAULT 200)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_super_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Só a plataforma vê os relatos de todos os estabelecimentos.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(r ORDER BY r.created_at DESC) FROM (
      SELECT f.id, f.texto, f.tela, f.autor, f.created_at, f.resolvido,
             f.triagem, f.triagem_nota, f.triagem_em, f.plano, f.decisao_obs, f.decidido_em, f.decidido_por,
             t.nome AS estabelecimento
        FROM public.feedbacks f
        JOIN public.tenants t ON t.id = f.tenant_id
       WHERE f.origem = 'equipe'
       ORDER BY f.created_at DESC
       LIMIT LEAST(GREATEST(COALESCE(p_limite, 200), 1), 500)
    ) r
  ), '[]'::jsonb);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.relatos_bug_plataforma(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.relatos_bug_plataforma(integer) TO authenticated;

-- ── Console: o dono aprova ou recusa o plano ───────────────────────
CREATE OR REPLACE FUNCTION public.decidir_plano_relato(p_id uuid, p_aprovar boolean, p_obs text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_atual text;
BEGIN
  IF public.is_super_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Só a plataforma aprova a correção de um relato.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT triagem INTO v_atual FROM public.feedbacks WHERE id = p_id AND origem = 'equipe' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Relato não encontrado.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_atual IS DISTINCT FROM 'aguardando_aprovacao' THEN
    RAISE EXCEPTION 'Este relato não está esperando aprovação.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE public.feedbacks
     SET triagem = CASE WHEN p_aprovar THEN 'aprovado' ELSE 'recusado' END,
         decisao_obs = NULLIF(left(btrim(COALESCE(p_obs, '')), 600), ''),
         decidido_em = now(),
         decidido_por = COALESCE(auth.jwt() ->> 'email', auth.uid()::text),
         triagem_em = now()
   WHERE id = p_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.decidir_plano_relato(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decidir_plano_relato(uuid, boolean, text) TO authenticated;
