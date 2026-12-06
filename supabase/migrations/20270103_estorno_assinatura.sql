-- ════════════════════════════════════════════════════════════════════
-- Estorno no gateway tira os dias (pedido do dono, 2026-12-06).
--
-- Antes: se um pagamento no cartão era estornado ou contestado depois de
-- creditado, os dias continuavam valendo. Agora, quando o gateway diz que o
-- pagamento foi estornado ou está em contestação, `estornar_credito_assinatura`
-- devolve o vencimento ao que era sem aqueles dias e marca as linhas do
-- histórico como estornadas. Se a contestação for vencida e o pagamento
-- voltar a pago, `creditar_assinatura` devolve os dias.
--
-- Para isso cada crédito passa a guardar quantos DIAS deu (`dias`) e cada linha
-- do histórico, de qual pagamento do gateway veio (`pagamento_gateway`). O
-- primeiro pagamento do cadastro pelo site também passa a ser registrado como
-- crédito, para poder ser estornado do mesmo jeito.
--
-- Tudo só do servidor: as funções são executáveis só pelo service role.
-- ════════════════════════════════════════════════════════════════════

ALTER TABLE public.assinatura_creditos
  ADD COLUMN IF NOT EXISTS dias integer CHECK (dias IS NULL OR dias > 0),
  ADD COLUMN IF NOT EXISTS estornado_em timestamptz;

ALTER TABLE public.assinaturas_pagamentos
  ADD COLUMN IF NOT EXISTS pagamento_gateway text;
CREATE INDEX IF NOT EXISTS assinaturas_pagamentos_gateway_idx
  ON public.assinaturas_pagamentos (pagamento_gateway) WHERE pagamento_gateway IS NOT NULL;

-- ── Lança no histórico, uma linha por mês, ligada ao pagamento do gateway ──
CREATE OR REPLACE FUNCTION public.lancar_meses_pagos(
  p_tenant_id uuid, p_base date, p_meses integer, p_valor numeric, p_metodo text, p_confirmado_por text, p_pagamento_gateway text
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_total bigint := round(p_valor * 100);
  v_parte bigint := v_total / p_meses;
  v_i     integer;
BEGIN
  FOR v_i IN 0 .. p_meses - 1 LOOP
    INSERT INTO public.assinaturas_pagamentos (tenant_id, competencia, valor, metodo, confirmado_por, pagamento_gateway)
    VALUES (
      p_tenant_id,
      date_trunc('month', p_base + make_interval(months => v_i))::date,
      (CASE WHEN v_i = p_meses - 1 THEN v_total - v_parte * (p_meses - 1) ELSE v_parte END) / 100.0,
      left(coalesce(p_metodo, 'online'), 40),
      p_confirmado_por,
      p_pagamento_gateway
    )
    ON CONFLICT (tenant_id, competencia) WHERE estornado_em IS NULL DO NOTHING;
  END LOOP;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.lancar_meses_pagos(uuid, date, integer, numeric, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lancar_meses_pagos(uuid, date, integer, numeric, text, text, text) TO service_role;

-- ── Crédito: dá os dias; se o mesmo pagamento tinha sido estornado e voltou a
--    ser pago (contestação vencida), devolve os dias. ──────────────────────
CREATE OR REPLACE FUNCTION public.creditar_assinatura(
  p_tenant_id    uuid,
  p_provedor     text,
  p_pagamento_id text,
  p_meses        integer,
  p_valor        numeric,
  p_metodo       text
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_assinatura public.assinaturas;
  v_credito    public.assinatura_creditos;
  v_base       date;
  v_novo       date;
BEGIN
  IF p_tenant_id IS NULL OR coalesce(btrim(p_pagamento_id), '') = '' OR coalesce(btrim(p_provedor), '') = '' THEN
    RAISE EXCEPTION 'Pagamento sem estabelecimento ou sem identificação.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_meses IS NULL OR p_meses NOT IN (1, 3, 6, 12) THEN
    RAISE EXCEPTION 'Período de assinatura inválido.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_valor IS NULL OR p_valor <= 0 THEN
    RAISE EXCEPTION 'O valor do pagamento tem de ser maior que zero.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_assinatura FROM public.assinaturas WHERE tenant_id = p_tenant_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assinatura não encontrada para o estabelecimento.' USING ERRCODE = 'no_data_found';
  END IF;

  SELECT * INTO v_credito FROM public.assinatura_creditos
   WHERE provedor = p_provedor AND pagamento_id = p_pagamento_id FOR UPDATE;

  IF FOUND AND v_credito.estornado_em IS NULL THEN
    RETURN false;  -- aviso repetido: já creditado
  END IF;

  IF FOUND THEN
    -- Estornado e pago de novo: devolve os mesmos dias, a partir do vencimento atual.
    v_base := greatest(coalesce(v_assinatura.data_vencimento, current_date), current_date);
    v_novo := v_base + coalesce(v_credito.dias, 30 * v_credito.meses);
    UPDATE public.assinatura_creditos SET estornado_em = NULL WHERE provedor = p_provedor AND pagamento_id = p_pagamento_id;
    UPDATE public.assinaturas_pagamentos x
       SET estornado_em = NULL, estornado_por = NULL, estorno_motivo = NULL
     WHERE x.pagamento_gateway = p_pagamento_id
       AND x.tenant_id = p_tenant_id
       AND NOT EXISTS (
         SELECT 1 FROM public.assinaturas_pagamentos o
          WHERE o.tenant_id = x.tenant_id AND o.competencia = x.competencia AND o.estornado_em IS NULL);
  ELSE
    v_base := greatest(coalesce(v_assinatura.data_vencimento, current_date), current_date);
    v_novo := (v_base + make_interval(months => p_meses))::date;
    INSERT INTO public.assinatura_creditos (provedor, pagamento_id, tenant_id, meses, valor, dias)
    VALUES (p_provedor, p_pagamento_id, p_tenant_id, p_meses, p_valor, v_novo - v_base);
    PERFORM public.lancar_meses_pagos(p_tenant_id, v_base, p_meses, p_valor, p_metodo, 'assinatura-recarga', p_pagamento_id);
  END IF;

  UPDATE public.assinaturas
     SET data_vencimento  = v_novo,
         status           = public.calcular_status_assinatura(v_novo, carencia_dias),
         ultima_renovacao = current_date
   WHERE tenant_id = p_tenant_id;

  RETURN true;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.creditar_assinatura(uuid, text, text, integer, numeric, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.creditar_assinatura(uuid, text, text, integer, numeric, text) TO service_role;

-- ── Estorno: tira os dias que aquele pagamento deu ─────────────────────
CREATE OR REPLACE FUNCTION public.estornar_credito_assinatura(
  p_provedor     text,
  p_pagamento_id text,
  p_motivo       text
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_credito public.assinatura_creditos;
  v_novo    date;
BEGIN
  SELECT * INTO v_credito FROM public.assinatura_creditos
   WHERE provedor = p_provedor AND pagamento_id = p_pagamento_id FOR UPDATE;
  IF NOT FOUND OR v_credito.estornado_em IS NOT NULL THEN
    RETURN false;  -- nada creditado por esse pagamento, ou já estornado
  END IF;

  PERFORM 1 FROM public.assinaturas WHERE tenant_id = v_credito.tenant_id FOR UPDATE;

  UPDATE public.assinaturas
     SET data_vencimento = CASE
           WHEN v_credito.dias IS NOT NULL THEN data_vencimento - v_credito.dias
           ELSE (data_vencimento - make_interval(months => v_credito.meses))::date
         END
   WHERE tenant_id = v_credito.tenant_id
  RETURNING data_vencimento INTO v_novo;

  UPDATE public.assinaturas
     SET status = public.calcular_status_assinatura(v_novo, carencia_dias)
   WHERE tenant_id = v_credito.tenant_id AND status <> 'cancelado';

  UPDATE public.assinatura_creditos SET estornado_em = now()
   WHERE provedor = p_provedor AND pagamento_id = p_pagamento_id;

  UPDATE public.assinaturas_pagamentos
     SET estornado_em = now(), estornado_por = 'gateway', estorno_motivo = left(coalesce(p_motivo, 'Estorno no gateway'), 200)
   WHERE pagamento_gateway = p_pagamento_id AND tenant_id = v_credito.tenant_id AND estornado_em IS NULL;

  RETURN true;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.estornar_credito_assinatura(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.estornar_credito_assinatura(text, text, text) TO service_role;

-- ── Conclusão do cadastro: registra o primeiro pagamento como crédito ──
CREATE OR REPLACE FUNCTION public.concluir_cadastro_self_service(p_cadastro_id uuid, p_username text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cadastro public.cadastros_self_service;
  v_meses    integer;
  v_valor    numeric;
  v_dias     integer;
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

  v_meses := coalesce(v_cadastro.meses, 1);
  -- Um mês vale 30 dias (decisão 022); período pago adiantado conta em meses.
  v_dias := CASE WHEN v_meses = 1 THEN 30
                 ELSE ((current_date + make_interval(months => v_meses))::date - current_date) END;
  v_valor := coalesce(v_cadastro.valor_cobrado,
                      CASE WHEN v_meses = 1 THEN v_cadastro.valor_mensal ELSE v_cadastro.valor_mensal * v_meses END);

  UPDATE public.assinaturas
     SET valor_mensal = v_cadastro.valor_mensal,
         data_inicio = current_date,
         data_vencimento = current_date + v_dias
   WHERE tenant_id = v_cadastro.tenant_id;

  PERFORM public.lancar_meses_pagos(v_cadastro.tenant_id, current_date, v_meses, v_valor,
    'online:' || coalesce(v_cadastro.provedor, 'desconhecido'), 'cadastro-self-service', v_cadastro.cobranca_id);

  -- O primeiro pagamento vira crédito como os outros: um estorno dele tira os dias.
  IF v_cadastro.provedor IS NOT NULL AND v_cadastro.cobranca_id IS NOT NULL THEN
    INSERT INTO public.assinatura_creditos (provedor, pagamento_id, tenant_id, meses, valor, dias)
    VALUES (v_cadastro.provedor, v_cadastro.cobranca_id, v_cadastro.tenant_id, v_meses, v_valor, v_dias)
    ON CONFLICT (provedor, pagamento_id) DO NOTHING;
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
