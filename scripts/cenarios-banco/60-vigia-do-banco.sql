-- Cenários do vigia do banco (X-16, 20270121_vigia_do_banco.sql): mudança feita
-- direto no banco, fora de migration, aparece no Console; a migration que
-- aceita resolve; e ninguém de fora lê ou mexe no vigia.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''

-- Ponto de partida conhecido, independente dos cenários anteriores.
SELECT public.vigia_aceitar('cenario-inicio');
SELECT teste.conferir(public.vigia_conferir() = 0, '1. logo depois do aceite, nenhuma divergência');

-- 2. Função trocada direto no banco (o caso da senha de gerente de 2026-12).
CREATE OR REPLACE FUNCTION public.vigia_cenario_alvo() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$;
SELECT teste.conferir(public.vigia_conferir() = 1, '2. função nova criada fora de migration vira divergência');
SELECT teste.conferir((SELECT situacao FROM public.vigia_divergencias WHERE resolvida_em IS NULL AND objeto LIKE 'função vigia_cenario_alvo%') = 'novo',
  '2. a divergência diz que a função é nova');

SELECT public.vigia_aceitar('cenario-funcao-nova');
CREATE OR REPLACE FUNCTION public.vigia_cenario_alvo() RETURNS int LANGUAGE sql AS $$ SELECT 2 $$;
SELECT teste.conferir(public.vigia_conferir() = 1, '3. texto da função mudado fora de migration vira divergência');
SELECT teste.conferir(public.vigia_conferir() = 1
  AND (SELECT count(*) FROM public.vigia_divergencias WHERE objeto LIKE 'função vigia_cenario_alvo%') = 2,
  '3. conferir de novo não duplica a divergência aberta');

-- 4. Voltou ao que estava: resolve sozinha.
CREATE OR REPLACE FUNCTION public.vigia_cenario_alvo() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$;
SELECT teste.conferir(public.vigia_conferir() = 0, '4. função que volta ao texto aceito resolve a divergência');
SELECT teste.conferir((SELECT resolvida_por FROM public.vigia_divergencias WHERE objeto LIKE 'função vigia_cenario_alvo%' ORDER BY id DESC LIMIT 1) = 'voltou ao normal',
  '4. e diz que voltou ao normal');

-- 5. Permissão mudada à mão (o caso da função pública que testava senha). Como
-- no Supabase, função nova já nasce executável por anon; tirar e devolver à mão
-- são as duas mudanças possíveis, e as duas aparecem.
SELECT public.vigia_aceitar('cenario-sem-anon');
REVOKE EXECUTE ON FUNCTION public.vigia_cenario_alvo() FROM PUBLIC, anon;
SELECT public.vigia_aceitar('cenario-sem-anon');
GRANT EXECUTE ON FUNCTION public.vigia_cenario_alvo() TO anon;
SELECT teste.conferir(public.vigia_conferir() = 1, '5. permissão dada a anon fora de migration vira divergência');
REVOKE EXECUTE ON FUNCTION public.vigia_cenario_alvo() FROM anon;
SELECT teste.conferir(public.vigia_conferir() = 0, '5. e some quando a permissão é tirada de novo');

-- 6. Regra de acesso apagada e RLS desligada (o caso das comandas arquivadas).
CREATE TABLE public.vigia_cenario_tabela (id int, tenant_id uuid);
ALTER TABLE public.vigia_cenario_tabela ENABLE ROW LEVEL SECURITY;
CREATE POLICY vigia_cenario_regra ON public.vigia_cenario_tabela FOR SELECT USING (tenant_id = public.tenant_atual_id());
SELECT public.vigia_aceitar('cenario-tabela');
DROP POLICY vigia_cenario_regra ON public.vigia_cenario_tabela;
ALTER TABLE public.vigia_cenario_tabela DISABLE ROW LEVEL SECURITY;
SELECT teste.conferir(public.vigia_conferir() = 2, '6. regra apagada e RLS desligada viram duas divergências');
SELECT teste.conferir((SELECT situacao FROM public.vigia_divergencias WHERE resolvida_em IS NULL AND objeto = 'regra public.vigia_cenario_tabela.vigia_cenario_regra') = 'sumiu',
  '6. a regra apagada aparece como sumiu');

-- 7. A migration que aceita resolve tudo e registra o que mudou.
SELECT teste.conferir(public.vigia_aceitar('cenario-migration') = 2, '7. o aceite conta as duas mudanças');
SELECT teste.conferir((SELECT count(*) FROM public.vigia_divergencias WHERE resolvida_em IS NULL) = 0
  AND (SELECT count(*) FROM public.vigia_divergencias WHERE resolvida_por = 'migration cenario-migration') = 2,
  '7. e fecha as divergências em nome da migration');
SELECT teste.conferir((SELECT mudancas FROM public.vigia_aceites ORDER BY id DESC LIMIT 1) @> '[{"situacao":"sumiu"}]',
  '7. o aceite guarda a lista do que mudou');

DROP TABLE public.vigia_cenario_tabela;
DROP FUNCTION public.vigia_cenario_alvo();
SELECT public.vigia_aceitar('cenario-limpeza');

-- 8. Aceite sem nome é recusado.
DO $$ BEGIN
  PERFORM public.vigia_aceitar('  ');
  RAISE EXCEPTION 'FALHOU: 8. aceite sem nome passou';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok: 8. aceite sem nome é recusado';
END $$;

-- 9. Quem é de estabelecimento não lê o vigia nem mexe nele.
BEGIN;
SELECT teste.como('admin', :A); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM public.console_vigia_do_banco();
  RAISE EXCEPTION 'FALHOU: 9. admin de estabelecimento leu o vigia';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok: 9. admin de estabelecimento não lê o vigia';
END $$;
DO $$ BEGIN
  PERFORM public.vigia_aceitar('invasor');
  RAISE EXCEPTION 'FALHOU: 9. authenticated aceitou a referência';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok: 9. authenticated não aceita a referência';
END $$;
DO $$ BEGIN
  PERFORM 1 FROM public.vigia_referencia;
  RAISE EXCEPTION 'FALHOU: 9. authenticated leu a referência';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok: 9. authenticated não lê as tabelas do vigia';
END $$;
ROLLBACK;

BEGIN;
SET LOCAL ROLE anon;
DO $$ BEGIN
  PERFORM public.vigia_conferir();
  RAISE EXCEPTION 'FALHOU: 9. anon rodou a conferência';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok: 9. visitante sem login não roda a conferência';
END $$;
ROLLBACK;

-- 10. A plataforma lê o resumo, sem nenhum hash. O super-admin tem cadastro ativo
-- com a conta dele, que a guarda confere desde a 20270314.
BEGIN;
INSERT INTO auth.users (id, email) VALUES ('c0600000-0000-0000-0000-000000000001', 'dono60@kora.test');
INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id)
VALUES (6001, 'Dono da plataforma', 'dono60', 'plataforma', true, NULL, 'c0600000-0000-0000-0000-000000000001');
SELECT set_config('request.jwt.claims', '{"sub": "c0600000-0000-0000-0000-000000000001", "role": "authenticated", "app_metadata": {"gastro_role": "plataforma", "tenant_id": null}}', true);
SET LOCAL ROLE authenticated;
CREATE TEMP TABLE vigia_lido ON COMMIT DROP AS SELECT public.console_vigia_do_banco() AS r;
RESET ROLE;
SELECT teste.conferir((SELECT r ? 'ultima_conferencia' AND r ? 'referencia' AND (r->>'total_abertas')::int = 0 FROM vigia_lido),
  '10. a plataforma lê a última conferência, a referência e as divergências');
SELECT teste.conferir((SELECT r->'referencia'->>'migration' FROM vigia_lido) = 'cenario-limpeza',
  '10. a referência é a do último aceite');
SELECT teste.conferir((SELECT r::text NOT LIKE '%hash%' FROM vigia_lido), '10. nenhum hash sai para a tela');
ROLLBACK;
