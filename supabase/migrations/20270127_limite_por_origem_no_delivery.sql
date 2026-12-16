-- ══════════════════════════════════════════════════════════════════
-- 20270127 · Limite de pedidos por aparelho e por origem na vitrine do
-- delivery (Onda 6, 3.6 do plano do que faltou; X-14 da revisão de 2026-12)
--
-- A vitrine já tinha três freios: 20 pedidos por minuto no estabelecimento,
-- 5 sem telefone em 2 minutos e 3 do mesmo telefone em 2 minutos. Quem
-- trocava de telefone a cada pedido passava pelos dois últimos e podia, sozinho,
-- ocupar o teto do estabelecimento e travar os pedidos de verdade.
--
-- Entram dois freios por quem está pedindo:
--   • aparelho (delivery_pedidos.dispositivo_id): 5 em 10 minutos;
--   • origem de rede: 10 em 10 minutos, folgado para escritório e rede de
--     celular, onde muita gente sai pelo mesmo endereço.
--
-- LGPD: o endereço de rede é dado pessoal. O banco nunca o guarda: guarda a
-- impressão md5(estabelecimento | endereço) numa tabela só do servidor, e
-- apaga o que passa de uma hora a cada pedido. Nada lê essa tabela além do
-- próprio freio.
--
-- A origem vem dos cabeçalhos que o Supabase repassa ao banco
-- (request.headers): cf-connecting-ip, depois o primeiro do
-- x-forwarded-for, depois x-real-ip. Sem nenhum deles, o freio de origem
-- não age (o resto continua). Endereço inválido é ignorado.
--
-- Idempotente.
-- ══════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.delivery_origens (
  id           bigserial   PRIMARY KEY,
  tenant_id    uuid        NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  origem_hash  text        NOT NULL,
  criado_em    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS delivery_origens_contagem_idx
  ON public.delivery_origens (tenant_id, origem_hash, criado_em);
CREATE INDEX IF NOT EXISTS delivery_origens_limpeza_idx
  ON public.delivery_origens (criado_em);

ALTER TABLE public.delivery_origens ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "delivery_origens_tenant_isolation" ON public.delivery_origens;
CREATE POLICY "delivery_origens_tenant_isolation" ON public.delivery_origens
  AS RESTRICTIVE FOR ALL
  USING (tenant_id = public.tenant_atual_id())
  WITH CHECK (tenant_id = public.tenant_atual_id());
REVOKE ALL ON public.delivery_origens FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE public.delivery_origens_id_seq FROM PUBLIC, anon, authenticated, service_role;

CREATE INDEX IF NOT EXISTS delivery_pedidos_dispositivo_idx
  ON public.delivery_pedidos (tenant_id, dispositivo_id, created_at)
  WHERE dispositivo_id IS NOT NULL;

-- ── Origem de rede da requisição ──────────────────────────────────
CREATE OR REPLACE FUNCTION public.delivery_origem_da_requisicao()
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_cab   json;
  v_bruto text;
BEGIN
  BEGIN
    v_cab := nullif(current_setting('request.headers', true), '')::json;
  EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
  END;
  IF v_cab IS NULL THEN
    RETURN NULL;
  END IF;

  v_bruto := coalesce(
    nullif(btrim(v_cab ->> 'cf-connecting-ip'), ''),
    nullif(btrim(split_part(coalesce(v_cab ->> 'x-forwarded-for', ''), ',', 1)), ''),
    nullif(btrim(v_cab ->> 'x-real-ip'), '')
  );
  IF v_bruto IS NULL THEN
    RETURN NULL;
  END IF;

  BEGIN
    RETURN host(v_bruto::inet);
  EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
  END;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.delivery_origem_da_requisicao() FROM PUBLIC, anon, authenticated, service_role;

-- ── Freio da vitrine (igual à 20270118, mais aparelho e origem) ───
CREATE OR REPLACE FUNCTION public.delivery_rate_limit_check()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
DECLARE
  v_tel    text := NULLIF(regexp_replace(COALESCE(NEW.cliente_telefone, ''), '\D', '', 'g'), '');
  v_count  integer;
  v_origem text;
BEGIN
  -- ── X-14: teto geral do estabelecimento, 20 pedidos por minuto ────
  -- Trocar de telefone a cada pedido passava pelos dois freios abaixo.
  SELECT count(*) INTO v_count
  FROM public.delivery_pedidos
  WHERE tenant_id = NEW.tenant_id
    AND created_at > now() - interval '1 minute';

  IF v_count >= 20 THEN
    RAISE EXCEPTION 'Muitos pedidos ao mesmo tempo neste estabelecimento. Aguarde um minuto e tente de novo.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- ── X-14: o mesmo aparelho, 5 pedidos em 10 minutos ───────────────
  -- O identificador vem do navegador e pode ser trocado; segura quem não
  -- se dá ao trabalho, e nenhum cliente de verdade faz mais que isso.
  IF NEW.dispositivo_id IS NOT NULL THEN
    SELECT count(*) INTO v_count
    FROM public.delivery_pedidos
    WHERE tenant_id = NEW.tenant_id
      AND dispositivo_id = NEW.dispositivo_id
      AND created_at > now() - interval '10 minutes';

    IF v_count >= 5 THEN
      RAISE EXCEPTION 'Muitos pedidos feitos daqui em pouco tempo. Aguarde alguns minutos e tente de novo, ou fale com o estabelecimento.'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  -- ── X-14: a mesma origem de rede, 10 pedidos em 10 minutos ────────
  -- Folgado de propósito: escritório e rede de celular põem muita gente
  -- atrás do mesmo endereço. Guarda só a impressão (origem + estabelecimento)
  -- por uma hora, nunca o endereço. Sem cabeçalho de origem, não limita.
  v_origem := public.delivery_origem_da_requisicao();
  IF v_origem IS NOT NULL THEN
    v_origem := md5(NEW.tenant_id::text || '|' || v_origem);
    DELETE FROM public.delivery_origens WHERE criado_em < now() - interval '1 hour';

    SELECT count(*) INTO v_count
    FROM public.delivery_origens
    WHERE tenant_id = NEW.tenant_id
      AND origem_hash = v_origem
      AND criado_em > now() - interval '10 minutes';

    IF v_count >= 10 THEN
      RAISE EXCEPTION 'Muitos pedidos feitos daqui em pouco tempo. Aguarde alguns minutos e tente de novo, ou fale com o estabelecimento.'
        USING ERRCODE = 'check_violation';
    END IF;

    INSERT INTO public.delivery_origens (tenant_id, origem_hash) VALUES (NEW.tenant_id, v_origem);
  END IF;

  -- ── Sem telefone: teto do balde anônimo do estabelecimento ────────
  -- Não dá para separar um cliente do outro aqui, então o limite é do
  -- conjunto. Era exatamente por este caminho que o freio passava
  -- batido: antes, `v_tel IS NULL` devolvia NEW sem contar nada.
  IF v_tel IS NULL THEN
    SELECT count(*) INTO v_count
    FROM public.delivery_pedidos
    WHERE tenant_id = NEW.tenant_id
      AND created_at > now() - interval '2 minutes'
      AND NULLIF(regexp_replace(COALESCE(cliente_telefone, ''), '\D', '', 'g'), '') IS NULL;

    IF v_count >= 5 THEN
      RAISE EXCEPTION 'Muitos pedidos sem telefone neste momento. Informe seu telefone para concluir o pedido agora.'
        USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
  END IF;

  -- ── Com telefone: 3 do mesmo número em 2 minutos ──────────────────
  -- Compara DÍGITOS dos dois lados. Antes o lado esquerdo era a coluna
  -- crua, então bastava mudar a máscara para ganhar um contador novo.
  SELECT count(*) INTO v_count
  FROM public.delivery_pedidos
  WHERE tenant_id = NEW.tenant_id
    AND created_at > now() - interval '2 minutes'
    AND regexp_replace(COALESCE(cliente_telefone, ''), '\D', '', 'g') = v_tel;

  IF v_count >= 3 THEN
    RAISE EXCEPTION 'Muitos pedidos em sequência. Aguarde um instante e tente de novo.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270127_limite_por_origem_no_delivery');
