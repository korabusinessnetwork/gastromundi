-- ════════════════════════════════════════════════════════════════════
-- Período no primeiro cadastro (pedido do dono, 2026-12-06): no kora.codes,
-- a pessoa escolhe 1 mês, 3 meses (10% de desconto), 6 meses (20%) ou
-- 1 ano (40%). Um mês segue como hoje, mensalidade que renova sozinha; os
-- outros são uma cobrança só, e o estabelecimento nasce com esses meses.
--
-- `meses` e `valor_cobrado` são gravados pela Edge Function
-- cadastro-self-service (service role) junto com a cobrança; a conclusão
-- usa os dois. Cadastro antigo, sem os campos, continua valendo 30 dias.
-- ════════════════════════════════════════════════════════════════════

ALTER TABLE public.cadastros_self_service
  ADD COLUMN IF NOT EXISTS meses integer NOT NULL DEFAULT 1 CHECK (meses IN (1, 3, 6, 12)),
  ADD COLUMN IF NOT EXISTS valor_cobrado numeric(10,2) CHECK (valor_cobrado IS NULL OR valor_cobrado > 0);

CREATE OR REPLACE FUNCTION public.concluir_cadastro_self_service(p_cadastro_id uuid, p_username text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cadastro public.cadastros_self_service;
  v_total    bigint;
  v_parte    bigint;
  v_i        integer;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Somente o servidor pode concluir um cadastro.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_cadastro
    FROM public.cadastros_self_service
   WHERE id = p_cadastro_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cadastro não encontrado.' USING ERRCODE = 'no_data_found';
  END IF;

  -- Idempotência: concluir de novo não registra outro pagamento.
  IF v_cadastro.situacao = 'pronto' THEN
    RETURN;
  END IF;

  IF v_cadastro.tenant_id IS NULL THEN
    RAISE EXCEPTION 'O estabelecimento deste cadastro ainda não foi criado.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF coalesce(v_cadastro.meses, 1) = 1 THEN
    -- Um mês: a mensalidade paga vale 30 dias a partir de hoje (decisão 022).
    UPDATE public.assinaturas
       SET valor_mensal = v_cadastro.valor_mensal,
           data_inicio = current_date,
           data_vencimento = current_date + 30
     WHERE tenant_id = v_cadastro.tenant_id;

    INSERT INTO public.assinaturas_pagamentos (tenant_id, competencia, valor, metodo, confirmado_por)
    VALUES (v_cadastro.tenant_id, current_date, coalesce(v_cadastro.valor_cobrado, v_cadastro.valor_mensal),
            'online:' || coalesce(v_cadastro.provedor, 'desconhecido'), 'cadastro-self-service');
  ELSE
    -- Período pago adiantado: os meses contam a partir de hoje, e o histórico
    -- ganha uma linha por mês, com o valor dividido em centavos.
    UPDATE public.assinaturas
       SET valor_mensal = v_cadastro.valor_mensal,
           data_inicio = current_date,
           data_vencimento = (current_date + make_interval(months => v_cadastro.meses))::date
     WHERE tenant_id = v_cadastro.tenant_id;

    v_total := round(coalesce(v_cadastro.valor_cobrado, v_cadastro.valor_mensal * v_cadastro.meses) * 100);
    v_parte := v_total / v_cadastro.meses;
    FOR v_i IN 0 .. v_cadastro.meses - 1 LOOP
      INSERT INTO public.assinaturas_pagamentos (tenant_id, competencia, valor, metodo, confirmado_por)
      VALUES (
        v_cadastro.tenant_id,
        date_trunc('month', current_date + make_interval(months => v_i))::date,
        (CASE WHEN v_i = v_cadastro.meses - 1 THEN v_total - v_parte * (v_cadastro.meses - 1) ELSE v_parte END) / 100.0,
        'online:' || coalesce(v_cadastro.provedor, 'desconhecido'),
        'cadastro-self-service'
      )
      ON CONFLICT (tenant_id, competencia) WHERE estornado_em IS NULL DO NOTHING;
    END LOOP;
  END IF;

  UPDATE public.cadastros_self_service
     SET situacao = 'pronto',
         admin_username = left(btrim(coalesce(p_username, '')), 30),
         concluido_em = now(),
         updated_at = now()
   WHERE id = p_cadastro_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.concluir_cadastro_self_service(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.concluir_cadastro_self_service(uuid, text) TO service_role;
