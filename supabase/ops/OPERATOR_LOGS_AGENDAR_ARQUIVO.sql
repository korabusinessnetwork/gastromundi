-- Agenda o arquivamento semanal do registro de ações. NÃO é migration: roda à
-- mão uma vez, depois de aplicar supabase/migrations/20270101_operator_logs_arquivo.sql.
--
-- Exige a extensão pg_cron (Database, Extensions, pg_cron; grátis no Supabase).
-- Roda domingo às 4h de Brasília (7h UTC), fora do horário de restaurante.
-- Cada execução move até 50 mil linhas com mais de 180 dias; se sobrar, a
-- semana seguinte continua.

SELECT cron.schedule(
  'arquivar-operator-logs',
  '0 7 * * 0',
  $$SELECT public.arquivar_operator_logs(180, 50000);$$
);

-- Conferência: deve listar o agendamento.
SELECT jobname, schedule, command FROM cron.job WHERE jobname = 'arquivar-operator-logs';

-- Para desfazer: SELECT cron.unschedule('arquivar-operator-logs');
