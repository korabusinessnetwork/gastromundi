-- O que a cópia do Supabase CLI deixa de fora e este banco usa (docs/05_FLUXOS/backup-do-banco.md).
-- Só lê: escreve na saída os comandos que refazem cada coisa. Roda no banco de produção, pelo
-- roteiro de backup:  psql "$SUPABASE_DB_URL" -X -At -f scripts/backup/complemento.sql
--
-- Vem do banco, e não das migrations, para a cópia ter as regras como estão no dia dela.
\set ON_ERROR_STOP on
\set QUIET on
SET default_transaction_read_only = on;

SELECT '-- Regras de acesso das fotos (storage) e do tempo real (realtime)';
SELECT format('DROP POLICY IF EXISTS %1$I ON %2$I.%3$I;', policyname, schemaname, tablename)
    || format(' CREATE POLICY %I ON %I.%I AS %s FOR %s TO %s', policyname, schemaname, tablename, permissive, cmd,
              (SELECT string_agg(quote_ident(r), ', ') FROM unnest(roles) AS r))
    || coalesce(' USING (' || qual || ')', '') || coalesce(' WITH CHECK (' || with_check || ')', '') || ';'
  FROM pg_policies WHERE schemaname IN ('storage', 'realtime', 'auth') ORDER BY schemaname, tablename, policyname;

SELECT '-- Tarefas agendadas: ligar a extensão pg_cron no painel antes';
SELECT to_regclass('cron.job') IS NOT NULL AS tem_cron \gset
\if :tem_cron
SELECT format('SELECT cron.schedule(%L, %L, %L);', jobname, schedule, command) FROM cron.job WHERE active AND jobname IS NOT NULL ORDER BY jobname;
\endif
