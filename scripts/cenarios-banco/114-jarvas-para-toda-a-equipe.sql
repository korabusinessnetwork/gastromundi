-- Cenários da 20270227: o Jarvas para toda a equipe, ou só para a gerência.
--
-- O PEDIDO (dono, 2026-12-22)
-- Uma opção em Configurações para o estabelecimento deixar o Jarvas para
-- toda a equipe (caixa e garçom também) ou só para a gerência. Começa
-- liberado para toda a equipe.
--
-- A REGRA (jarvas_portas_do_login, 20270227)
-- A chave 'jarvas_para' da config do estabelecimento do login: "todos" (o
-- padrão, também com a chave ausente ou torta) ou "gerencia". Administrador e
-- gerente seguem a regra da 20270222. Caixa e garçom: com "gerencia", recusa
-- pelo cargo, com a frase nova; com "todos", a exceção da própria pessoa
-- decide quando existe, e sem ela libera (a matriz por cargo não entra).
-- Cargo desconhecido não pergunta. A escolha de um estabelecimento não vale
-- no outro, e o caixa não muda a escolha.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set GIL '''c1140000-0000-0000-0000-000000000001'''
\set CARLA '''c1140000-0000-0000-0000-000000000002'''
\set CIDA '''c1140000-0000-0000-0000-000000000003'''
\set GUI '''c1140000-0000-0000-0000-000000000004'''
\set LUCA '''c1140000-0000-0000-0000-000000000005'''
\set SAMU '''c1140000-0000-0000-0000-000000000006'''
\set BIA '''c1140000-0000-0000-0000-000000000007'''
\set BETO '''c1140000-0000-0000-0000-000000000008'''
\set CARGO '''O Jarvas está liberado só para a gerência neste estabelecimento. O administrador muda isso em Configurações.'''
\set PERMISSAO '''Seu usuário não tem a permissão Jarvas. O administrador libera em Configurações, Usuários.'''

GRANT USAGE ON SCHEMA teste TO service_role;

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como114(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- Funcionários com conta de login. Loja A: Gil (gerente), Carla (caixa),
-- Cida (caixa com a permissão Jarvas tirada só dela), Gui (garçom), Luca
-- (garçom com a permissão dada a ele), Samu (cargo que o app não conhece).
-- Loja B: Bia (caixa) e Beto (gerente).
CREATE OR REPLACE FUNCTION teste.funcionarios114() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email) VALUES
    ('c1140000-0000-0000-0000-000000000001', 'gil114@loja.test'),
    ('c1140000-0000-0000-0000-000000000002', 'carla114@loja.test'),
    ('c1140000-0000-0000-0000-000000000003', 'cida114@loja.test'),
    ('c1140000-0000-0000-0000-000000000004', 'gui114@loja.test'),
    ('c1140000-0000-0000-0000-000000000005', 'luca114@loja.test'),
    ('c1140000-0000-0000-0000-000000000006', 'samu114@loja.test'),
    ('c1140000-0000-0000-0000-000000000007', 'bia114@loja.test'),
    ('c1140000-0000-0000-0000-000000000008', 'beto114@loja.test');
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id, permissions) VALUES
    (11401, 'Gil Gerente', 'gil114', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1140000-0000-0000-0000-000000000001', NULL),
    (11402, 'Carla do Caixa', 'carla114', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1140000-0000-0000-0000-000000000002', NULL),
    (11403, 'Cida do Caixa', 'cida114', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1140000-0000-0000-0000-000000000003', '{"jarvas": false}'),
    (11404, 'Gui Garçom', 'gui114', 'garcom', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1140000-0000-0000-0000-000000000004', '{"pdv": false}'),
    (11405, 'Luca Garçom', 'luca114', 'garcom', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1140000-0000-0000-0000-000000000005', '{"jarvas": true}'),
    (11406, 'Samu Supervisor', 'samu114', 'supervisor', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1140000-0000-0000-0000-000000000006', '{"jarvas": true}'),
    (11407, 'Bia do Caixa B', 'bia114', 'caixa', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1140000-0000-0000-0000-000000000007', NULL),
    (11408, 'Beto Gerente B', 'beto114', 'gerente', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1140000-0000-0000-0000-000000000008', NULL);
$$;
-- A escolha do estabelecimento, gravada pelo dono do banco.
CREATE OR REPLACE FUNCTION teste.jarvas_para114(p_tenant uuid, p_valor jsonb) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.config (tenant_id, key, value) VALUES (p_tenant, 'jarvas_para', p_valor)
  ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value;
$$;
-- Executa como quem chama e devolve o json, ou {"erro": "SQLSTATE mensagem"}.
CREATE OR REPLACE FUNCTION teste.json114(p_sql text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  v jsonb;
BEGIN
  EXECUTE p_sql INTO v;
  RETURN v;
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
CREATE OR REPLACE FUNCTION teste.consumir114() RETURNS jsonb LANGUAGE sql AS $$
  SELECT teste.json114('SELECT public.jarvas_consumir_pergunta()');
$$;
CREATE OR REPLACE FUNCTION teste.restantes114() RETURNS jsonb LANGUAGE sql AS $$
  SELECT teste.json114('SELECT public.jarvas_perguntas_restantes()');
$$;
-- A contagem do painel como quem está logado: 'ok', ou a recusa.
CREATE OR REPLACE FUNCTION teste.painel114(p_canal text, p_pergunta text DEFAULT NULL) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM public.jarvas_contar_uso_do_painel(p_canal, p_pergunta);
  RETURN 'ok';
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- Executa como quem chama e devolve a recusa ("SQLSTATE mensagem"), ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa114(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
CREATE OR REPLACE FUNCTION teste.usadas114(p_tenant uuid) RETURNS integer LANGUAGE sql AS $$
  SELECT COALESCE((SELECT u.perguntas FROM public.jarvas_uso_diario u
                    WHERE u.tenant_id = p_tenant AND u.dia = (now() AT TIME ZONE 'America/Sao_Paulo')::date), 0);
$$;
CREATE OR REPLACE FUNCTION teste.recusa_das_portas114(p_motivo text, p_frase text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('permitido', false, 'motivo', p_motivo, 'mensagem', p_frase, 'limite', 0);
$$;
CREATE OR REPLACE FUNCTION teste.fechado114(p_frase text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('liberado', false, 'limite', 0, 'usadas', 0, 'restantes', 0, 'motivo', p_frase);
$$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA teste TO anon, authenticated, service_role;

-- 1. Sem escolha gravada, o padrão é toda a equipe.
BEGIN;
SELECT teste.funcionarios114();
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.config c WHERE c.tenant_id = :A AND c.key = 'jarvas_para'),
  '1. a migration não grava escolha nenhuma: quem não escolheu fica no padrão');

SELECT teste.como114('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.consumir114() AS carla \gset
RESET ROLE;
SELECT teste.conferir((:'carla'::jsonb ->> 'permitido')::boolean AND (:'carla'::jsonb ->> 'usadas')::int = 1
                      AND (:'carla'::jsonb ->> 'limite')::int = 50,
  '1. a caixa sem exceção pergunta: 1 de 50, o limite do plano');

SELECT teste.como114('garcom', :A, :GUI); SET LOCAL ROLE authenticated;
SELECT teste.consumir114() AS gui \gset
RESET ROLE;
SELECT teste.conferir((:'gui'::jsonb ->> 'permitido')::boolean AND (:'gui'::jsonb ->> 'usadas')::int = 2,
  '1. o garçom com outras exceções, mas sem a do Jarvas, pergunta também, e conta no mesmo limite do estabelecimento');

SELECT teste.como114('caixa', :A, :CIDA); SET LOCAL ROLE authenticated;
SELECT teste.consumir114() AS cida \gset
RESET ROLE;
SELECT teste.conferir(:'cida'::jsonb = teste.recusa_das_portas114('sem_permissao', :PERMISSAO),
  '1. a caixa com a permissão Jarvas tirada só dela é recusada, com a frase da permissão');
SELECT teste.conferir(teste.usadas114(:A) = 2, '1. e a recusa não gastou a pergunta do dia');

-- A matriz por cargo não decide para caixa e garçom: o controle do cargo é a
-- escolha do estabelecimento.
INSERT INTO public.role_permissions (tenant_id, role, permissions) VALUES
  (:A, 'caixa', '{"jarvas": false, "pdv": true}'),
  (:A, 'garcom', '{"jarvas": false, "palm": true}');
SELECT teste.como114('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.consumir114() AS carla \gset
RESET ROLE;
SELECT teste.conferir((:'carla'::jsonb ->> 'permitido')::boolean,
  '1. com o Jarvas desligado na matriz do cargo caixa, a Carla continua perguntando (a matriz não vale para caixa e garçom)');

SELECT teste.como114('supervisor', :A, :SAMU); SET LOCAL ROLE authenticated;
SELECT teste.consumir114() AS samu \gset
RESET ROLE;
SELECT teste.conferir(:'samu'::jsonb = teste.recusa_das_portas114('sem_permissao', :PERMISSAO),
  '1. cargo que o app não conhece não pergunta, nem com a chave ligada para ele');

SELECT teste.como114('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.restantes114() AS restantes \gset
SELECT teste.painel114('menu', 'quanto_vendi_hoje') AS painel \gset
RESET ROLE;
SELECT teste.conferir(:'restantes'::jsonb ->> 'liberado' = 'true' AND :'painel' = 'ok',
  '1. as perguntas que restam e a contagem do painel abrem para a caixa também');
ROLLBACK;

-- 2. Só a gerência: caixa e garçom recusados pelo cargo, a gerência igual.
BEGIN;
SELECT teste.funcionarios114();
SELECT teste.jarvas_para114(:A, '"gerencia"');

SELECT teste.como114('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.consumir114() AS carla \gset
SELECT teste.restantes114() AS restantes \gset
SELECT teste.painel114('menu', 'quanto_vendi_hoje') AS painel \gset
RESET ROLE;
SELECT teste.conferir(:'carla'::jsonb = teste.recusa_das_portas114('cargo', :CARGO),
  '2. a caixa é recusada pelo cargo, com a frase que diz onde mudar');
SELECT teste.conferir(:'restantes'::jsonb = teste.fechado114(:CARGO),
  '2. as perguntas que restam dizem a mesma coisa');
SELECT teste.conferir(:'painel' = '42501 ' || :CARGO,
  '2. e a contagem do painel recusa com a mesma frase');

SELECT teste.como114('garcom', :A, :LUCA); SET LOCAL ROLE authenticated;
SELECT teste.consumir114() AS luca \gset
RESET ROLE;
SELECT teste.conferir(:'luca'::jsonb = teste.recusa_das_portas114('cargo', :CARGO),
  '2. o garçom com a permissão dada a ele também: a escolha do estabelecimento vem antes da exceção da pessoa');

SELECT teste.como114('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.consumir114() AS gil \gset
RESET ROLE;
SELECT teste.conferir((:'gil'::jsonb ->> 'permitido')::boolean AND (:'gil'::jsonb ->> 'usadas')::int = 1,
  '2. o gerente pergunta como antes');
SELECT teste.conferir(teste.usadas114(:A) = 1, '2. nenhuma recusa gastou a pergunta do dia');

-- A escolha é do estabelecimento: a loja B continua no padrão.
SELECT teste.como114('caixa', :B, :BIA); SET LOCAL ROLE authenticated;
SELECT teste.consumir114() AS bia \gset
RESET ROLE;
SELECT teste.conferir((:'bia'::jsonb ->> 'permitido')::boolean AND :'bia'::jsonb ->> 'tenant_id' = 'bbbbbbbb-0000-0000-0000-000000000002',
  '2. "só a gerência" na loja A não fecha a caixa da loja B');

-- Voltar para toda a equipe abre de novo.
SELECT teste.jarvas_para114(:A, '"todos"');
SELECT teste.como114('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.consumir114() AS carla \gset
RESET ROLE;
SELECT teste.conferir((:'carla'::jsonb ->> 'permitido')::boolean,
  '2. voltar a escolha para toda a equipe libera a caixa de novo');
ROLLBACK;

-- 3. Valor torto na chave fica no padrão: só o texto "gerencia" fecha.
BEGIN;
SELECT teste.funcionarios114();
SELECT teste.jarvas_para114(:A, '"GERENCIA"');
SELECT teste.como114('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.consumir114() AS maiuscula \gset
RESET ROLE;
SELECT teste.jarvas_para114(:A, '{"para": "gerencia"}');
SELECT teste.como114('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.consumir114() AS objeto \gset
RESET ROLE;
SELECT teste.jarvas_para114(:A, 'null');
SELECT teste.como114('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.consumir114() AS nulo \gset
RESET ROLE;
SELECT teste.conferir((:'maiuscula'::jsonb ->> 'permitido')::boolean AND (:'objeto'::jsonb ->> 'permitido')::boolean
                      AND (:'nulo'::jsonb ->> 'permitido')::boolean,
  '3. "GERENCIA", um objeto e o nulo contam como toda a equipe');
ROLLBACK;

-- 4. Quem grava a escolha: a gerência do próprio estabelecimento, nunca o caixa.
BEGIN;
SELECT teste.funcionarios114();
SELECT teste.como114('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT COALESCE(teste.recusa114($q$INSERT INTO public.config (key, value) VALUES ('jarvas_para', '"gerencia"')$q$), 'ok') AS caixa_grava \gset
RESET ROLE;
SELECT teste.conferir(:'caixa_grava' LIKE '42501 %',
  '4. o caixa não grava a escolha');
SELECT teste.como114('gerente', :B, :BETO); SET LOCAL ROLE authenticated;
SELECT COALESCE(teste.recusa114($q$INSERT INTO public.config (tenant_id, key, value) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'jarvas_para', '"gerencia"')$q$), 'ok') AS outra_loja \gset
RESET ROLE;
SELECT teste.conferir(:'outra_loja' LIKE '42501 %',
  '4. o gerente da loja B não grava a escolha da loja A');
SELECT teste.como114('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT COALESCE(teste.recusa114($q$INSERT INTO public.config (key, value) VALUES ('jarvas_para', '"gerencia"')$q$), 'ok') AS gerente_grava \gset
RESET ROLE;
SELECT teste.conferir(:'gerente_grava' = 'ok' AND EXISTS (
    SELECT 1 FROM public.config c WHERE c.tenant_id = :A AND c.key = 'jarvas_para' AND c.value = '"gerencia"'::jsonb),
  '4. o gerente da loja A grava, e a escolha fica na loja A');
ROLLBACK;

-- 5. A função continua fechada a todos, com o dono e o search_path de antes.
SELECT teste.conferir(NOT has_function_privilege('anon', 'public.jarvas_portas_do_login()', 'execute')
                      AND NOT has_function_privilege('authenticated', 'public.jarvas_portas_do_login()', 'execute')
                      AND NOT has_function_privilege('service_role', 'public.jarvas_portas_do_login()', 'execute'),
  '5. jarvas_portas_do_login segue fechada a anon, authenticated e service_role');
SELECT teste.conferir((SELECT p.prosecdef AND p.proconfig @> ARRAY['search_path=public']
                         FROM pg_proc p WHERE p.oid = 'public.jarvas_portas_do_login()'::regprocedure),
  '5. e segue SECURITY DEFINER com o search_path fixo');
