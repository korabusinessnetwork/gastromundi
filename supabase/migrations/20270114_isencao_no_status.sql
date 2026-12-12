-- ══════════════════════════════════════════════════════════════════
-- 20270114 · A cortesia vale também para o status que a tela usa
--            (pedido do dono, 2026-12-12)
--
-- `assinatura_ativa` (a trava da RLS) já deixava passar quem está em
-- cortesia (`isento_ate`), mas `sincronizar_status_assinatura`, que dá o
-- status que o app confirma antes de mostrar a tela de bloqueio, olhava só o
-- vencimento. Resultado: o estabelecimento em cortesia operava no banco e via
-- na tela "Sua mensalidade está atrasada".
--
-- Agora as duas seguem a mesma regra: cancelado ganha de tudo; cortesia
-- valendo (até o dia, inclusive) é 'ativo'; fora disso, a régua normal.
-- O status gravado continua dentro dos quatro valores aceitos pela coluna.
--
-- Idempotente.
-- ══════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.sincronizar_status_assinatura(p_tenant_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'extensions'
AS $function$
DECLARE
  v_data_vencimento  date;
  v_carencia_dias    integer;
  v_status_atual     text;
  v_isento_ate       date;
  v_status_calculado text;
BEGIN
  IF public.is_super_admin() IS NOT TRUE
     AND p_tenant_id IS DISTINCT FROM public.tenant_atual_id() THEN
    RAISE EXCEPTION 'Sem permissão para sincronizar a assinatura de outro estabelecimento.';
  END IF;

  SELECT data_vencimento, carencia_dias, status, isento_ate
    INTO v_data_vencimento, v_carencia_dias, v_status_atual, v_isento_ate
  FROM public.assinaturas
  WHERE tenant_id = p_tenant_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- 'cancelado' é manual, nunca recalculado, e ganha da cortesia.
  IF v_status_atual = 'cancelado' THEN
    RETURN v_status_atual;
  END IF;

  IF v_isento_ate IS NOT NULL AND current_date <= v_isento_ate THEN
    v_status_calculado := 'ativo';
  ELSE
    v_status_calculado := public.calcular_status_assinatura(v_data_vencimento, v_carencia_dias);
  END IF;

  IF v_status_calculado IS DISTINCT FROM v_status_atual THEN
    UPDATE public.assinaturas SET status = v_status_calculado WHERE tenant_id = p_tenant_id;
  END IF;

  RETURN v_status_calculado;
END;
$function$;
