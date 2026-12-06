-- Limite diário de perguntas ao Jarvas, por plano (pedido do dono, 2026-12-06).
--
-- Por quê: cada pergunta ao assistente custa uma chamada paga à API de IA.
-- Sem teto, o custo cresce com o uso e pode passar o de toda a
-- infraestrutura (docs/01_ARQUITETURA/capacidade-e-custos.md).
--
-- Como funciona: o plano diz quantas perguntas por dia o estabelecimento tem
-- (`planos.jarvas_perguntas_dia`). A função `jarvas_consumir_pergunta()` é
-- chamada pela função de borda `jarvas-assistente` ANTES de consultar a IA:
-- conta mais uma no dia do estabelecimento e recusa quando o limite chegou.
-- O dia vira à meia-noite de Brasília.
--
-- O estabelecimento vem de `tenant_atual_id()` (token de quem chama), nunca
-- de parâmetro: ninguém consome a cota de outro.
--
-- Valor inicial: 30 por dia em todos os planos. Mude por plano com
--   UPDATE public.planos SET jarvas_perguntas_dia = 50 WHERE codigo = 'avancado';

ALTER TABLE public.planos
  ADD COLUMN IF NOT EXISTS jarvas_perguntas_dia integer NOT NULL DEFAULT 30
  CHECK (jarvas_perguntas_dia >= 0);

CREATE TABLE IF NOT EXISTS public.jarvas_uso_diario (
  tenant_id uuid    NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  dia       date    NOT NULL,
  perguntas integer NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, dia)
);

-- Só a função abaixo lê e escreve: RLS ligada e nenhuma policy.
ALTER TABLE public.jarvas_uso_diario ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.jarvas_consumir_pergunta()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_tenant uuid := public.tenant_atual_id();
  v_dia    date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  v_limite integer;
  v_usadas integer;
BEGIN
  IF v_tenant IS NULL THEN
    RETURN jsonb_build_object('permitido', false, 'motivo', 'sem_estabelecimento', 'limite', 0);
  END IF;

  SELECT p.jarvas_perguntas_dia INTO v_limite
    FROM public.tenants t
    JOIN public.planos p ON p.codigo = t.plano_codigo
   WHERE t.id = v_tenant;
  v_limite := COALESCE(v_limite, 0);

  IF v_limite <= 0 THEN
    RETURN jsonb_build_object('permitido', false, 'motivo', 'limite', 'limite', 0);
  END IF;

  -- Conta e confere numa instrução só: duas perguntas ao mesmo tempo não
  -- passam as duas do limite.
  INSERT INTO public.jarvas_uso_diario AS u (tenant_id, dia, perguntas)
  VALUES (v_tenant, v_dia, 1)
  ON CONFLICT (tenant_id, dia) DO UPDATE
     SET perguntas = u.perguntas + 1
   WHERE u.perguntas < v_limite
  RETURNING u.perguntas INTO v_usadas;

  IF v_usadas IS NULL THEN
    RETURN jsonb_build_object('permitido', false, 'motivo', 'limite', 'limite', v_limite);
  END IF;

  RETURN jsonb_build_object('permitido', true, 'usadas', v_usadas, 'limite', v_limite);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.jarvas_consumir_pergunta() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.jarvas_consumir_pergunta() TO authenticated;
