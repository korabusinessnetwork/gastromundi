-- Cenários da 20270126 (vigia do banco avisa pelo Sentry). O banco local não tem
-- pg_net; aqui uma imitação de net.http_post anota cada chamada, para conferir
-- quando o aviso sai, quantas vezes e o que leva. Sem rede de verdade.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set DSN '''https://abc123def456@o99.ingest.sentry.io/4507'''

-- A contagem de chamadas fica sempre num comando separado da conferência: no
-- mesmo comando ela leria o banco de antes da conferência rodar.

-- 1. O evento a partir do DSN.
CREATE TEMP TABLE ev AS SELECT public.vigia_evento_sentry(:DSN, 2, ARRAY['função x()', 'regra public.t.p']) AS e;
SELECT teste.conferir((SELECT e->>'url' FROM ev) = 'https://o99.ingest.sentry.io/api/4507/store/',
  '1. o endereço de envio sai do DSN');
SELECT teste.conferir((SELECT e->'headers'->>'X-Sentry-Auth' FROM ev) LIKE '%sentry_key=abc123def456%',
  '1. a chave pública do DSN vai no cabeçalho do Sentry');
SELECT teste.conferir((SELECT e->'body'->'message'->>'formatted' FROM ev) = 'Vigia do banco: 2 mudanças no banco fora das atualizações registradas',
  '1. a mensagem diz quantas mudanças, em português');
SELECT teste.conferir((SELECT e->'body'->'extra'->'objetos' FROM ev) = '["função x()", "regra public.t.p"]'::jsonb
  AND (SELECT e->'body'->'fingerprint'->>0 FROM ev) = 'vigia-do-banco',
  '1. leva só os nomes dos objetos, e o conjunto vira a impressão digital do problema');
SELECT teste.conferir(public.vigia_evento_sentry('não é dsn', 1, NULL) IS NULL
  AND public.vigia_evento_sentry(NULL, 1, NULL) IS NULL,
  '2. DSN fora do formato não monta evento');

-- Imitação do pg_net.
CREATE SCHEMA IF NOT EXISTS net;
CREATE TABLE IF NOT EXISTS net.chamadas (url text, body jsonb, headers jsonb);
CREATE OR REPLACE FUNCTION net.http_post(url text, body jsonb DEFAULT '{}', params jsonb DEFAULT '{}',
  headers jsonb DEFAULT '{}', timeout_milliseconds int DEFAULT 5000) RETURNS bigint LANGUAGE plpgsql AS $$
BEGIN
  IF url LIKE '%falha%' THEN RAISE EXCEPTION 'rede fora'; END IF;
  INSERT INTO net.chamadas VALUES (url, body, headers);
  RETURN 1;
END $$;

-- 3. Sem DSN guardado: a conferência acha a mudança e não chama ninguém.
SELECT public.vigia_aceitar('cenario-sentry-inicio');
CREATE OR REPLACE FUNCTION public.vigia_sentry_alvo() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$;
SELECT teste.conferir(public.vigia_conferir() = 1, '3. sem DSN no Vault, acha a divergência e não manda nada (conferência)');
SELECT teste.conferir((SELECT count(*) FROM net.chamadas) = 0,
  '3. sem DSN no Vault, acha a divergência e não manda nada');

-- 4. Com DSN: divergência nova manda um aviso; a mesma divergência no dia seguinte, não.
SELECT public.vigia_aceitar('cenario-sentry-com-dsn');
SELECT vault.create_secret(:DSN, 'vigia_sentry_dsn');
CREATE OR REPLACE FUNCTION public.vigia_sentry_alvo() RETURNS int LANGUAGE sql AS $$ SELECT 2 $$;
SELECT teste.conferir(public.vigia_conferir() = 1, '4. divergência nova manda um aviso ao Sentry (conferência)');
SELECT teste.conferir((SELECT count(*) FROM net.chamadas) = 1,
  '4. divergência nova manda um aviso ao Sentry');
SELECT teste.conferir((SELECT body->'extra'->'objetos'->>0 FROM net.chamadas) = 'função vigia_sentry_alvo()',
  '4. o aviso diz qual objeto mudou');
SELECT teste.conferir(public.vigia_conferir() = 1, '4. a mesma divergência na conferência seguinte não avisa de novo (conferência)');
SELECT teste.conferir((SELECT count(*) FROM net.chamadas) = 1,
  '4. a mesma divergência na conferência seguinte não avisa de novo');

-- 5. Mais uma mudança: avisa de novo, com a lista nova.
CREATE OR REPLACE FUNCTION public.vigia_sentry_outra() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$;
SELECT teste.conferir(public.vigia_conferir() = 2, '5. divergência nova a mais avisa de novo (conferência)');
SELECT teste.conferir((SELECT count(*) FROM net.chamadas) = 2,
  '5. divergência nova a mais avisa de novo');
SELECT teste.conferir((SELECT jsonb_array_length(body->'extra'->'objetos') FROM net.chamadas ORDER BY ctid DESC LIMIT 1) = 2,
  '5. o segundo aviso traz as duas divergências abertas');

-- 6. Rede fora: a conferência continua e só avisa no log.
UPDATE vault.secrets SET secret = 'https://abc123@falha.sentry.io/1' WHERE name = 'vigia_sentry_dsn';
CREATE OR REPLACE FUNCTION public.vigia_sentry_mais_uma() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$;
SELECT teste.conferir(public.vigia_conferir() = 3, '6. falha ao avisar não derruba a conferência');

-- 6b. A 20270128 fecha o pg_net para quem é de fora. Aqui a imitação nasce com o
-- padrão do Supabase (anon e authenticated com acesso) e a migration tira.
GRANT USAGE ON SCHEMA net TO anon, authenticated;
GRANT EXECUTE ON FUNCTION net.http_post(text, jsonb, jsonb, jsonb, int) TO anon, authenticated;
GRANT SELECT ON net.chamadas TO anon, authenticated;
\ir ../../supabase/migrations/20270128_pg_net_so_do_servidor.sql
SELECT teste.conferir(NOT has_function_privilege('anon', 'net.http_post(text, jsonb, jsonb, jsonb, int)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'net.http_post(text, jsonb, jsonb, jsonb, int)', 'EXECUTE')
  AND NOT has_schema_privilege('anon', 'net', 'USAGE')
  AND NOT has_table_privilege('authenticated', 'net.chamadas', 'SELECT'),
  '6b. visitante e usuário logado perdem o acesso às funções e tabelas do pg_net');
CREATE OR REPLACE FUNCTION public.vigia_sentry_depois_de_fechar() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$;
UPDATE vault.secrets SET secret = 'https://abc123def456@o99.ingest.sentry.io/4507' WHERE name = 'vigia_sentry_dsn';
SELECT public.vigia_conferir();
SELECT teste.conferir((SELECT count(*) FROM net.chamadas) = 3,
  '6b. o aviso do vigia, que roda como dono do banco, continua saindo');

-- 7. Ninguém de fora chama o aviso nem monta o evento.
BEGIN;
SELECT teste.como('admin', :A); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM public.vigia_avisar_sentry(1, ARRAY['x']);
  RAISE EXCEPTION 'FALHOU: 7. authenticated chamou o aviso';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok: 7. authenticated não chama o aviso do Sentry';
END $$;
DO $$ BEGIN
  PERFORM public.vigia_evento_sentry('x', 1, NULL);
  RAISE EXCEPTION 'FALHOU: 7. authenticated montou o evento';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok: 7. authenticated não monta o evento';
END $$;
ROLLBACK;

-- Limpeza: a imitação some, e o vigia volta sem divergência.
DROP FUNCTION public.vigia_sentry_alvo(), public.vigia_sentry_outra(), public.vigia_sentry_mais_uma(), public.vigia_sentry_depois_de_fechar();
DROP SCHEMA net CASCADE;
DELETE FROM vault.secrets WHERE name = 'vigia_sentry_dsn';
SELECT public.vigia_aceitar('cenario-sentry-limpeza');
