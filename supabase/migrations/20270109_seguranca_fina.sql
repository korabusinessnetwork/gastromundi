-- ══════════════════════════════════════════════════════════════════
-- 20270109 · Segurança fina (Onda 1, rodada 1.2 da revisão de 2026-12)
--
-- B-08 / X-08: o caixa podia mudar, pela API, o total ou a forma de pagamento
--   de uma venda já fechada, e o fechamento passava a bater com o dinheiro
--   desviado. Agora a venda só muda nos campos de cancelamento (e cancelada
--   não volta a valer), e itens, pagamentos e fechamentos não mudam mais.
--   O app só faz isso mesmo: marca cancelamento e insere.
-- B-21 / X-12: qualquer papel, inclusive o garçom, editava ou apagava
--   avaliação de cliente. Ler e enviar continua para todos; marcar resolvido
--   e apagar, só gerente e admin.
-- B-12: a avaliação pública não tinha limite. Agora um pedido recebe uma
--   avaliação só, e cada estabelecimento aceita até 30 avaliações públicas
--   por hora.
--
-- As funções do servidor (service role) não passam pela RLS e seguem iguais.
-- Idempotente.
-- ══════════════════════════════════════════════════════════════════

-- ── B-08 venda fechada: só cancelamento ────────────────────────────
CREATE OR REPLACE FUNCTION public.venda_so_cancelamento()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- O servidor (service role) e o dono do banco seguem livres: correção
  -- administrativa passa por eles, nunca pelo app.
  IF coalesce(auth.role(), '') NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - ARRAY['cancelada', 'motivo_cancelamento', 'cancelada_por', 'cancelada_em'])
     IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['cancelada', 'motivo_cancelamento', 'cancelada_por', 'cancelada_em']) THEN
    RAISE EXCEPTION 'Venda fechada não pode ser alterada. Para desfazer, cancele a venda.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.cancelada IS TRUE AND NEW.cancelada IS NOT TRUE THEN
    RAISE EXCEPTION 'Venda cancelada não volta a valer.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS venda_so_cancelamento ON public.vendas;
CREATE TRIGGER venda_so_cancelamento BEFORE UPDATE ON public.vendas
  FOR EACH ROW EXECUTE FUNCTION public.venda_so_cancelamento();

DO $pol$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['venda_itens', 'venda_pagamentos', 'fechamentos'] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
       WHERE schemaname = 'public' AND tablename = t AND policyname = t || '_sem_update'
    ) THEN
      EXECUTE format('CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR UPDATE USING (false)', t || '_sem_update', t);
    END IF;
  END LOOP;
END;
$pol$;

-- ── B-21 avaliações: resolver e apagar, só a gerência ──────────────
DROP POLICY IF EXISTS "feedbacks_equipe" ON public.feedbacks;
DROP POLICY IF EXISTS "feedbacks_ler" ON public.feedbacks;
DROP POLICY IF EXISTS "feedbacks_enviar" ON public.feedbacks;
DROP POLICY IF EXISTS "feedbacks_resolver_gerencia" ON public.feedbacks;
DROP POLICY IF EXISTS "feedbacks_apagar_gerencia" ON public.feedbacks;

CREATE POLICY "feedbacks_ler" ON public.feedbacks
  FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "feedbacks_enviar" ON public.feedbacks
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "feedbacks_resolver_gerencia" ON public.feedbacks
  FOR UPDATE
  USING ((auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('gerente', 'admin'))
  WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('gerente', 'admin'));
CREATE POLICY "feedbacks_apagar_gerencia" ON public.feedbacks
  FOR DELETE
  USING ((auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('gerente', 'admin'));

-- ── B-12 avaliação pública com limite ──────────────────────────────
CREATE OR REPLACE FUNCTION public.registrar_feedback_cliente(
  p_slug text, p_nota integer, p_texto text, p_pedido_id uuid DEFAULT NULL::uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant uuid;
  v_texto  text;
  v_pedido uuid;
  v_id     uuid;
BEGIN
  SELECT id INTO v_tenant FROM public.tenants WHERE slug = p_slug;
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'Estabelecimento não encontrado.';
  END IF;

  IF p_nota IS NULL OR p_nota < 1 OR p_nota > 5 THEN
    RAISE EXCEPTION 'A nota precisa ser de 1 a 5.';
  END IF;

  v_texto := btrim(coalesce(p_texto, ''));
  IF v_texto = '' THEN
    v_texto := p_nota || ' de 5';
  END IF;
  v_texto := left(v_texto, 2000);

  -- Pedido de OUTRO estabelecimento não se cola aqui: seria um jeito de
  -- descobrir que um id existe.
  SELECT id INTO v_pedido FROM public.delivery_pedidos
   WHERE id = p_pedido_id AND tenant_id = v_tenant;

  -- B-12: um pedido, uma avaliação.
  IF v_pedido IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.feedbacks WHERE tenant_id = v_tenant AND pedido_id = v_pedido
  ) THEN
    RAISE EXCEPTION 'Este pedido já foi avaliado. Obrigado!';
  END IF;

  -- B-12: até 30 avaliações públicas por hora em cada estabelecimento.
  IF (SELECT count(*) FROM public.feedbacks
       WHERE tenant_id = v_tenant AND origem = 'cliente'
         AND created_at > now() - interval '1 hour') >= 30 THEN
    RAISE EXCEPTION 'Recebemos muitas avaliações agora. Tente de novo mais tarde.';
  END IF;

  INSERT INTO public.feedbacks (tenant_id, origem, nota, texto, pedido_id)
       VALUES (v_tenant, 'cliente', p_nota, v_texto, v_pedido)
    RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.registrar_feedback_cliente(text, integer, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_feedback_cliente(text, integer, text, uuid) TO anon, authenticated;
