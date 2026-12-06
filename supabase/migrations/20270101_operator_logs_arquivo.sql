-- Arquivamento do registro de ações (operator_logs) e índice para a leitura
-- da tela (plano de capacidade, docs/01_ARQUITETURA/capacidade-e-custos.md).
--
-- Por quê: operator_logs recebe uma linha a cada ação de cada operador de cada
-- estabelecimento, e é a tabela que mais cresce. A tela de Logs lê só as 2000
-- ações mais recentes do estabelecimento, e o saldo do PDV lê as do dia.
--
-- 1. Índice (tenant_id, created_at DESC): é exatamente a leitura da tela
--    ("as mais recentes do meu estabelecimento"), que hoje cruza dois índices
--    separados.
-- 2. operator_logs_arquivo: mesma forma, mais a data em que foi arquivada.
--    Nada se perde: a linha muda de tabela, não é apagada. Tabela só do
--    servidor (RLS ligada, nenhuma policy): para consultar, SQL Editor.
-- 3. arquivar_operator_logs(p_dias, p_lote): move o que tem mais de p_dias
--    (180 por padrão), em lotes, para não travar a tabela num horário de
--    movimento. Só o service role e o dono do banco chamam. O agendamento
--    semanal está em supabase/ops/OPERATOR_LOGS_AGENDAR_ARQUIVO.sql.

CREATE INDEX IF NOT EXISTS operator_logs_tenant_created_idx
  ON public.operator_logs (tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.operator_logs_arquivo (
  id           bigint      PRIMARY KEY,
  operator_id  text        NOT NULL,
  action_type  text        NOT NULL,
  payload      jsonb,
  created_at   timestamptz NOT NULL,
  tenant_id    uuid        NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  arquivado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS operator_logs_arquivo_tenant_created_idx
  ON public.operator_logs_arquivo (tenant_id, created_at DESC);

ALTER TABLE public.operator_logs_arquivo ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.arquivar_operator_logs(p_dias integer DEFAULT 180, p_lote integer DEFAULT 50000)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_movidas integer;
BEGIN
  IF p_dias IS NULL OR p_dias < 30 THEN
    RAISE EXCEPTION 'Arquivar exige pelo menos 30 dias de registro na tabela principal.';
  END IF;

  WITH saindo AS (
    DELETE FROM public.operator_logs
     WHERE id IN (
       SELECT id FROM public.operator_logs
        WHERE created_at < now() - make_interval(days => p_dias)
        ORDER BY created_at
        LIMIT GREATEST(p_lote, 1)
     )
    RETURNING id, operator_id, action_type, payload, created_at, tenant_id
  )
  INSERT INTO public.operator_logs_arquivo (id, operator_id, action_type, payload, created_at, tenant_id)
  SELECT id, operator_id, action_type, payload, created_at, tenant_id FROM saindo
  ON CONFLICT (id) DO NOTHING;

  GET DIAGNOSTICS v_movidas = ROW_COUNT;
  RETURN v_movidas;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.arquivar_operator_logs(integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.arquivar_operator_logs(integer, integer) TO service_role;
