-- Cenários da 20270222 (rodada 222): as portas do Jarvas pelo plano.
--
-- O DEFEITO (S-1 do raio-x do Jarvas de 2026-12-20)
-- O módulo jarvas do plano não era conferido em lugar nenhum. Os 6 planos
-- tinham 30 perguntas por dia, inclusive os quatro sem o módulo, e a
-- jarvas_consumir_pergunta contava a pergunta de qualquer pessoa logada do
-- estabelecimento, com ou sem a permissão Jarvas; só a função de borda olhava
-- o cargo.
--
-- A CORREÇÃO
-- O Avançado com 50 perguntas livres por dia e o Completo, o pacote do
-- kora.codes, com 10 (decisão do dono de 2026-12-22), os dois com o módulo
-- jarvas; os outros com 0; um CHECK de 0 a 200. Uma conferência única das portas
-- (módulo, mensalidade, cadastro ativo de administrador ou gerente e a
-- permissão Jarvas efetiva) usada pelo consumo, que recusa sem gastar, pelas
-- perguntas que restam, que só leem, e pela contagem do painel, que conta no
-- estabelecimento do login, com um teto por dia.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set ANA '''c1130000-0000-0000-0000-000000000001'''
\set GIL '''c1130000-0000-0000-0000-000000000002'''
\set GABI '''c1130000-0000-0000-0000-000000000003'''
\set LIA '''c1130000-0000-0000-0000-000000000004'''
\set CARLA '''c1130000-0000-0000-0000-000000000005'''
\set CAIO '''c1130000-0000-0000-0000-000000000006'''
\set IVO '''c1130000-0000-0000-0000-000000000007'''
\set BETO '''c1130000-0000-0000-0000-000000000008'''
\set SEM_LOJA '''O assistente só responde dentro de um estabelecimento.'''
\set PLANO '''O plano do estabelecimento não inclui o Jarvas.'''
\set MENSALIDADE '''O estabelecimento está bloqueado pela mensalidade. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.'''
-- Desde a 20270227 o cargo depende da escolha do estabelecimento (config
-- 'jarvas_para'): a loja A destes cenários escolhe "gerencia", para as
-- recusas de caixa continuarem valendo; a frase é a da 20270227. O "todos"
-- tem os cenários próprios em 114-jarvas-para-toda-a-equipe.sql.
\set CARGO '''O Jarvas está liberado só para a gerência neste estabelecimento. O administrador muda isso em Configurações.'''
\set PERMISSAO '''Seu usuário não tem a permissão Jarvas. O administrador libera em Configurações, Usuários.'''

GRANT USAGE ON SCHEMA teste TO service_role;

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como113(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- JWT sem o estabelecimento (o app_metadata sem tenant_id).
CREATE OR REPLACE FUNCTION teste.sem_loja113(p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated', 'app_metadata', json_build_object('gastro_role', 'gerente')
  )::text, true);
$$;
-- Funcionários com conta de login. Loja A: Ana (admin), Gil (gerente), Gabi
-- (gerente com a permissão Jarvas desligada só para ela), Lia (gerente com a
-- permissão ligada só para ela), Carla (caixa com a permissão Jarvas ligada),
-- Caio (caixa) e Ivo (gerente desligado). Loja B: Beto (gerente).
CREATE OR REPLACE FUNCTION teste.funcionarios113() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email) VALUES
    ('c1130000-0000-0000-0000-000000000001', 'ana113@loja.test'),
    ('c1130000-0000-0000-0000-000000000002', 'gil113@loja.test'),
    ('c1130000-0000-0000-0000-000000000003', 'gabi113@loja.test'),
    ('c1130000-0000-0000-0000-000000000004', 'lia113@loja.test'),
    ('c1130000-0000-0000-0000-000000000005', 'carla113@loja.test'),
    ('c1130000-0000-0000-0000-000000000006', 'caio113@loja.test'),
    ('c1130000-0000-0000-0000-000000000007', 'ivo113@loja.test'),
    ('c1130000-0000-0000-0000-000000000008', 'beto113@loja.test');
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id, permissions) VALUES
    (11301, 'Ana Admin', 'ana113', 'admin', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1130000-0000-0000-0000-000000000001', NULL),
    (11302, 'Gil Gerente', 'gil113', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1130000-0000-0000-0000-000000000002', NULL),
    (11303, 'Gabi Gerente', 'gabi113', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1130000-0000-0000-0000-000000000003', '{"jarvas": false}'),
    (11304, 'Lia Gerente', 'lia113', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1130000-0000-0000-0000-000000000004', '{"jarvas": true}'),
    (11305, 'Carla do Caixa', 'carla113', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1130000-0000-0000-0000-000000000005', '{"jarvas": true}'),
    (11306, 'Caio do Caixa', 'caio113', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1130000-0000-0000-0000-000000000006', NULL),
    (11307, 'Ivo Desligado', 'ivo113', 'gerente', false, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1130000-0000-0000-0000-000000000007', NULL),
    (11308, 'Beto Gerente B', 'beto113', 'gerente', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1130000-0000-0000-0000-000000000008', NULL);
  -- A loja A deixa o Jarvas só para a gerência (20270227); a B fica no padrão.
  INSERT INTO public.config (tenant_id, key, value) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000001', 'jarvas_para', '"gerencia"')
  ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value;
$$;
-- Executa como quem chama e devolve o json, ou {"erro": "SQLSTATE mensagem"}.
CREATE OR REPLACE FUNCTION teste.json113(p_sql text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  v jsonb;
BEGIN
  EXECUTE p_sql INTO v;
  RETURN v;
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
CREATE OR REPLACE FUNCTION teste.consumir113() RETURNS jsonb LANGUAGE sql AS $$
  SELECT teste.json113('SELECT public.jarvas_consumir_pergunta()');
$$;
CREATE OR REPLACE FUNCTION teste.restantes113() RETURNS jsonb LANGUAGE sql AS $$
  SELECT teste.json113('SELECT public.jarvas_perguntas_restantes()');
$$;
-- A contagem do painel como quem está logado: 'ok', ou a recusa.
CREATE OR REPLACE FUNCTION teste.painel113(p_canal text, p_pergunta text DEFAULT NULL) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM public.jarvas_contar_uso_do_painel(p_canal, p_pergunta);
  RETURN 'ok';
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- Executa como quem chama e devolve a recusa ("SQLSTATE mensagem"), ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa113(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- O dia de Brasília, o mesmo do consumo.
CREATE OR REPLACE FUNCTION teste.hoje113() RETURNS date LANGUAGE sql AS $$
  SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date;
$$;
-- Lidos pelo dono do banco: as perguntas contadas hoje e a contagem de uso.
CREATE OR REPLACE FUNCTION teste.usadas113(p_tenant uuid) RETURNS integer LANGUAGE sql AS $$
  SELECT COALESCE((SELECT u.perguntas FROM public.jarvas_uso_diario u WHERE u.tenant_id = p_tenant AND u.dia = teste.hoje113()), 0);
$$;
CREATE OR REPLACE FUNCTION teste.uso113(p_tenant uuid) RETURNS jsonb LANGUAGE sql AS $$
  SELECT to_jsonb(u) - 'atualizado_em' - 'tenant_id' - 'dia' FROM public.jarvas_contagem_de_uso u WHERE u.tenant_id = p_tenant AND u.dia = teste.hoje113();
$$;
CREATE OR REPLACE FUNCTION teste.recusa_das_portas113(p_motivo text, p_frase text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('permitido', false, 'motivo', p_motivo, 'mensagem', p_frase, 'limite', 0);
$$;
CREATE OR REPLACE FUNCTION teste.fechado113(p_frase text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('liberado', false, 'limite', 0, 'usadas', 0, 'restantes', 0, 'motivo', p_frase);
$$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA teste TO anon, authenticated, service_role;

-- 1. Os planos depois da migration (decisões do dono de 2026-12-20 e de
-- 2026-12-22: o Completo fica com o Jarvas simples).
SELECT teste.conferir((SELECT jsonb_object_agg(p.codigo, p.jarvas_perguntas_dia) FROM public.planos p)
    = '{"basico": 0, "simples": 0, "medio": 0, "alto": 0, "avancado": 50, "completo": 10}'::jsonb,
  '1. Avançado com 50 perguntas livres por dia, Completo com 10, Básico, Simples, Médio e Alto com 0');
SELECT teste.conferir((SELECT array_agg(pm.plano_codigo ORDER BY pm.plano_codigo) FROM public.planos_modulos pm WHERE pm.modulo_codigo = 'jarvas')
    = ARRAY['avancado', 'completo'],
  '1. o módulo jarvas só no Avançado e no Completo, uma vez cada');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.planos_modulos pm WHERE pm.plano_codigo = 'simples' AND pm.modulo_codigo = 'jarvas'),
  '1. o plano de assinatura Simples não é o plano simples de IA: fica sem o Jarvas');

-- 2. O CHECK de 0 a 200 protege contra erro de digitação num plano.
BEGIN;
SELECT teste.conferir(teste.recusa113($q$UPDATE public.planos SET jarvas_perguntas_dia = 201 WHERE codigo = 'avancado'$q$)
    LIKE '23514 %planos_jarvas_perguntas_dia_faixa%',
  '2. 201 perguntas por dia num plano é recusado');
SELECT teste.conferir(teste.recusa113($q$UPDATE public.planos SET jarvas_perguntas_dia = 5000 WHERE codigo = 'medio'$q$) LIKE '23514 %',
  '2. 5000 (um zero a mais por engano) também');
SELECT teste.conferir(teste.recusa113($q$UPDATE public.planos SET jarvas_perguntas_dia = -1 WHERE codigo = 'basico'$q$) LIKE '23514 %',
  '2. número negativo é recusado');
SELECT teste.conferir(teste.recusa113($q$UPDATE public.planos SET jarvas_perguntas_dia = 200 WHERE codigo = 'avancado'$q$) IS NULL
                      AND teste.recusa113($q$UPDATE public.planos SET jarvas_perguntas_dia = 0 WHERE codigo = 'completo'$q$) IS NULL
                      AND teste.recusa113($q$UPDATE public.planos SET jarvas_perguntas_dia = 10 WHERE codigo = 'alto'$q$) IS NULL,
  '2. 0, 10 e 200 passam (10 é o plano simples de IA, o do Completo)');
ROLLBACK;

-- 3. O consumo da pergunta: passa com o módulo e a permissão; recusa sem
-- gastar a pergunta quando uma porta fecha.
BEGIN;
SELECT teste.funcionarios113();
SELECT teste.como113('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.consumir113() AS gil \gset
RESET ROLE;
SELECT teste.conferir(:'gil'::jsonb = jsonb_build_object('permitido', true, 'usadas', 1, 'limite', 50, 'tenant_id', :A::uuid, 'dia', teste.hoje113()),
  '3. o gerente com o módulo e a permissão padrão pergunta: 1 de 50, no estabelecimento do login e no dia de Brasília');
SELECT teste.conferir(teste.usadas113(:A) = 1, '3. e a pergunta foi contada');

SELECT teste.como113('gerente', :A, :GABI); SET LOCAL ROLE authenticated;
SELECT teste.consumir113() AS gabi \gset
RESET ROLE;
SELECT teste.conferir(:'gabi'::jsonb = teste.recusa_das_portas113('sem_permissao', :PERMISSAO),
  '3. a gerente com a permissão Jarvas desligada só para ela é recusada com a frase de tela');
SELECT teste.conferir(teste.usadas113(:A) = 1, '3. e a recusa não gastou a pergunta do dia');

INSERT INTO public.role_permissions (tenant_id, role, permissions) VALUES (:A, 'gerente', '{"jarvas": false, "pdv": true}');
SELECT teste.como113('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.consumir113() AS gil \gset
RESET ROLE;
SELECT teste.conferir(:'gil'::jsonb = teste.recusa_das_portas113('sem_permissao', :PERMISSAO),
  '3. com a permissão Jarvas tirada do cargo gerente, o Gil é recusado');
SELECT teste.como113('gerente', :A, :LIA); SET LOCAL ROLE authenticated;
SELECT teste.consumir113() AS lia \gset
RESET ROLE;
SELECT teste.conferir((:'lia'::jsonb ->> 'permitido')::boolean AND (:'lia'::jsonb ->> 'usadas')::int = 2,
  '3. a Lia, com a permissão dada a ela, pergunta mesmo com o cargo desligado');
SELECT teste.como113('gerente', :B, :BETO); SET LOCAL ROLE authenticated;
SELECT teste.consumir113() AS beto \gset
RESET ROLE;
SELECT teste.conferir((:'beto'::jsonb ->> 'permitido')::boolean AND (:'beto'::jsonb ->> 'usadas')::int = 1
                      AND :'beto'::jsonb ->> 'tenant_id' = 'bbbbbbbb-0000-0000-0000-000000000002',
  '3. o cargo desligado na loja A não vale na loja B, e o Beto conta só na loja B');
SELECT teste.conferir(teste.usadas113(:A) = 2 AND teste.usadas113(:B) = 1,
  '3. cada estabelecimento com a sua contagem: a pergunta da loja B não conta na A');

SELECT teste.como113('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.consumir113() AS carla \gset
RESET ROLE;
SELECT teste.conferir(:'carla'::jsonb = teste.recusa_das_portas113('cargo', :CARGO),
  '3. a caixa com a permissão Jarvas ligada é recusada pelo cargo, como na função de borda');
SELECT teste.como113('caixa', :A, :CAIO); SET LOCAL ROLE authenticated;
SELECT teste.consumir113() AS caio \gset
RESET ROLE;
SELECT teste.conferir(:'caio'::jsonb = teste.recusa_das_portas113('cargo', :CARGO),
  '3. o caixa sem a permissão também (antes contava a pergunta chamando a função direto)');
SELECT teste.como113('gerente', :A, :IVO); SET LOCAL ROLE authenticated;
SELECT teste.consumir113() AS ivo \gset
RESET ROLE;
SELECT teste.conferir(:'ivo'::jsonb = teste.recusa_das_portas113('sem_permissao', :PERMISSAO),
  '3. o gerente desligado, com o token ainda valendo, não pergunta');
SELECT teste.como('gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.consumir113() AS sem_cadastro \gset
RESET ROLE;
SELECT teste.conferir(:'sem_cadastro'::jsonb = teste.recusa_das_portas113('sem_permissao', :PERMISSAO),
  '3. login de gerente sem cadastro no estabelecimento não pergunta');
SELECT teste.conferir(teste.usadas113(:A) = 2, '3. nenhuma das recusas gastou a pergunta do dia');

SELECT teste.como113('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.consumir113() AS ana \gset
RESET ROLE;
SELECT teste.conferir((:'ana'::jsonb ->> 'permitido')::boolean AND (:'ana'::jsonb ->> 'usadas')::int = 3,
  '3. o administrador pergunta com a permissão padrão do cargo');
ROLLBACK;

-- 3b. O plano sem o módulo e a mensalidade bloqueada recusam sem gastar; o
-- Completo ganhou o Jarvas simples, com 10 por dia.
BEGIN;
SELECT teste.funcionarios113();
UPDATE public.tenants SET plano_codigo = 'alto' WHERE id = :A;
SELECT teste.como113('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.consumir113() AS ana \gset
RESET ROLE;
SELECT teste.conferir(:'ana'::jsonb = teste.recusa_das_portas113('sem_modulo', :PLANO),
  '3b. no plano sem o Jarvas, nem o administrador pergunta, com a frase do plano');
UPDATE public.planos SET jarvas_perguntas_dia = 30 WHERE codigo = 'alto';
SELECT teste.como113('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.consumir113() AS ana \gset
RESET ROLE;
SELECT teste.conferir(:'ana'::jsonb = teste.recusa_das_portas113('sem_modulo', :PLANO),
  '3b. o número de perguntas do plano não abre a porta sem o módulo (o defeito: os 6 planos tinham 30)');
UPDATE public.tenants SET plano_codigo = 'completo' WHERE id = :A;
SELECT teste.como113('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.consumir113() AS ana \gset
RESET ROLE;
SELECT teste.conferir((:'ana'::jsonb ->> 'permitido')::boolean AND (:'ana'::jsonb ->> 'limite')::int = 10,
  '3b. no plano Completo o administrador pergunta, com 10 por dia');
UPDATE public.tenants SET plano_codigo = 'avancado' WHERE id = :A;
INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
VALUES (:A, 'cancelado', current_date + 30, 3)
ON CONFLICT (tenant_id) DO UPDATE SET status = 'cancelado';
SELECT teste.como113('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.consumir113() AS ana \gset
RESET ROLE;
SELECT teste.conferir(:'ana'::jsonb = teste.recusa_das_portas113('mensalidade', :MENSALIDADE),
  '3b. com a mensalidade bloqueada, recusa antes de contar');
SELECT teste.conferir(teste.usadas113(:A) = 1, '3b. só a pergunta do plano Completo foi contada');
ROLLBACK;

-- 3c. O limite do plano, sem estabelecimento, e a devolução da 20270120.
BEGIN;
SELECT teste.funcionarios113();
UPDATE public.planos SET jarvas_perguntas_dia = 2 WHERE codigo = 'avancado';
SELECT teste.como113('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.consumir113() AS um \gset
SELECT teste.consumir113() AS dois \gset
SELECT teste.consumir113() AS tres \gset
RESET ROLE;
SELECT teste.conferir((:'um'::jsonb ->> 'usadas')::int = 1 AND (:'dois'::jsonb ->> 'usadas')::int = 2
                      AND :'tres'::jsonb = '{"permitido": false, "motivo": "limite", "limite": 2}'::jsonb,
  '3c. o limite vem de planos.jarvas_perguntas_dia: com 2, a terceira é recusada no formato de antes');
SELECT teste.conferir(teste.usadas113(:A) = 2, '3c. e a terceira não passou do limite');
SELECT teste.sem_loja113(:GIL); SET LOCAL ROLE authenticated;
SELECT teste.consumir113() AS sem_loja \gset
RESET ROLE;
SELECT teste.conferir(:'sem_loja'::jsonb = jsonb_build_object('permitido', false, 'motivo', 'sem_estabelecimento', 'limite', 0, 'mensagem', :SEM_LOJA),
  '3c. login sem estabelecimento é recusado, com o motivo de antes e a frase de tela');
SET LOCAL ROLE service_role;
SELECT public.jarvas_devolver_pergunta(:A, teste.hoje113());
RESET ROLE;
SELECT teste.conferir(teste.usadas113(:A) = 1, '3c. a devolução da pergunta pelo servidor continua igual');
SELECT teste.como113('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa113($q$SELECT public.jarvas_devolver_pergunta('aaaaaaaa-0000-0000-0000-000000000001', current_date)$q$) LIKE '42501 %',
  '3c. e quem está logado continua sem poder devolver');
RESET ROLE;
ROLLBACK;

-- 3d. O Completo, o pacote do kora.codes, com o Jarvas simples (decisão do
-- dono de 2026-12-22): 10 perguntas livres por dia, a décima primeira
-- recusada pelo limite sem contar, e o menu de perguntas prontas, que não usa
-- a IA, continua contando depois delas. O pior caso de IA do Completo é de 10
-- perguntas por dia.
BEGIN;
SELECT teste.funcionarios113();
UPDATE public.tenants SET plano_codigo = 'completo' WHERE id = :A;
SELECT teste.como113('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.restantes113() AS antes \gset
SELECT count(*) FILTER (WHERE (teste.consumir113() ->> 'permitido')::boolean) AS passaram FROM generate_series(1, 10) \gset
SELECT teste.consumir113() AS decima_primeira \gset
SELECT teste.restantes113() AS depois \gset
SELECT teste.painel113('menu', 'quanto_vendi_hoje') AS menu \gset
RESET ROLE;
SELECT teste.conferir(:'antes'::jsonb = '{"liberado": true, "limite": 10, "usadas": 0, "restantes": 10, "motivo": null}'::jsonb,
  '3d. no Completo, as perguntas que restam dizem 10 de 10 antes da primeira');
SELECT teste.conferir(:passaram = 10 AND :'decima_primeira'::jsonb = '{"permitido": false, "motivo": "limite", "limite": 10}'::jsonb,
  '3d. as 10 perguntas livres do Completo passam e a décima primeira é recusada pelo limite do plano');
SELECT teste.conferir(teste.usadas113(:A) = 10
                      AND :'depois'::jsonb = '{"liberado": true, "limite": 10, "usadas": 10, "restantes": 0, "motivo": null}'::jsonb,
  '3d. a recusa não contou: 10 usadas, restam 0, e o Jarvas continua liberado');
SELECT teste.conferir(:'menu' = 'ok' AND (teste.uso113(:A) ->> 'pelo_menu')::int = 1,
  '3d. depois das 10, o menu de perguntas prontas continua contando, sem a IA');
ROLLBACK;

-- 4. As perguntas que restam: só lê, nunca consome, e só do estabelecimento do login.
BEGIN;
SELECT teste.funcionarios113();
SELECT teste.como113('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.restantes113() AS antes \gset
SELECT teste.consumir113() AS c1 \gset
SELECT teste.consumir113() AS c2 \gset
SELECT teste.restantes113() AS r1 \gset
SELECT teste.restantes113() AS r2 \gset
SELECT teste.restantes113() AS r3 \gset
RESET ROLE;
SELECT teste.conferir(:'antes'::jsonb = '{"liberado": true, "limite": 50, "usadas": 0, "restantes": 50, "motivo": null}'::jsonb,
  '4. antes da primeira pergunta: liberado, 50 de 50, sem motivo, no formato combinado com a rodada 217');
SELECT teste.conferir(:'r1'::jsonb = '{"liberado": true, "limite": 50, "usadas": 2, "restantes": 48, "motivo": null}'::jsonb
                      AND :'r3'::jsonb = :'r1'::jsonb,
  '4. depois de 2 perguntas, restam 48, e ler três vezes não muda nada');
SELECT teste.conferir(teste.usadas113(:A) = 2, '4. ler o que resta não gasta pergunta');
SELECT teste.como113('gerente', :B, :BETO); SET LOCAL ROLE authenticated;
SELECT teste.restantes113() AS beto \gset
RESET ROLE;
SELECT teste.conferir(:'beto'::jsonb = '{"liberado": true, "limite": 50, "usadas": 0, "restantes": 50, "motivo": null}'::jsonb,
  '4. a loja B não vê as perguntas da loja A');
SELECT teste.como113('gerente', :A, :GABI); SET LOCAL ROLE authenticated;
SELECT teste.restantes113() AS gabi \gset
RESET ROLE;
SELECT teste.conferir(:'gabi'::jsonb = teste.fechado113(:PERMISSAO), '4. sem a permissão Jarvas: fechado, com a frase de tela');
SELECT teste.como113('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.restantes113() AS carla \gset
RESET ROLE;
SELECT teste.conferir(:'carla'::jsonb = teste.fechado113(:CARGO), '4. caixa com a permissão ligada: fechado pelo cargo');
SELECT teste.sem_loja113(:GIL); SET LOCAL ROLE authenticated;
SELECT teste.restantes113() AS sem_loja \gset
RESET ROLE;
SELECT teste.conferir(:'sem_loja'::jsonb = teste.fechado113(:SEM_LOJA), '4. sem estabelecimento: fechado');
UPDATE public.planos SET jarvas_perguntas_dia = 1 WHERE codigo = 'avancado';
SELECT teste.como113('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.restantes113() AS abaixo \gset
RESET ROLE;
SELECT teste.conferir(:'abaixo'::jsonb = '{"liberado": true, "limite": 1, "usadas": 2, "restantes": 0, "motivo": null}'::jsonb,
  '4. o limite baixado no meio do dia, abaixo do que já foi usado: restam 0, nunca negativo');
UPDATE public.tenants SET plano_codigo = 'medio' WHERE id = :A;
SELECT teste.como113('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.restantes113() AS medio \gset
RESET ROLE;
SELECT teste.conferir(:'medio'::jsonb = teste.fechado113(:PLANO), '4. no plano sem o Jarvas: fechado, com a frase do plano');
UPDATE public.tenants SET plano_codigo = 'avancado' WHERE id = :A;
INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
VALUES (:A, 'cancelado', current_date + 30, 3)
ON CONFLICT (tenant_id) DO UPDATE SET status = 'cancelado';
SELECT teste.como113('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.restantes113() AS bloqueada \gset
RESET ROLE;
SELECT teste.conferir(:'bloqueada'::jsonb = teste.fechado113(:MENSALIDADE), '4. com a mensalidade bloqueada: fechado');
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(teste.restantes113() ->> 'erro' LIKE '42501 %', '4. visitante sem login não lê');
RESET ROLE;
ROLLBACK;

-- 5. A contagem do painel: cada canal, o código da pergunta pronta, o teto e
-- o estabelecimento do login.
BEGIN;
SELECT teste.funcionarios113();
SELECT teste.como113('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.painel113('menu', 'quanto_vendi_hoje') = 'ok'
                      AND teste.painel113('menu', ' quanto_vendi_hoje ') = 'ok'
                      AND teste.painel113('menu', 'o_caixa_esta_aberto') = 'ok'
                      AND teste.painel113('menu') = 'ok'
                      AND teste.painel113('sugestao', 'quanto_vendi_hoje') = 'ok'
                      AND teste.painel113('recusa') = 'ok'
                      AND teste.painel113('recusa', '') = 'ok',
  '5. o gerente conta o menu, a sugestão e a recusa');
RESET ROLE;
SELECT teste.conferir(teste.uso113(:A) = '{"pelo_menu": 4, "pela_sugestao": 1, "recusadas": 2, "pela_ia": 0,
                                           "perguntas_prontas": {"quanto_vendi_hoje": 3, "o_caixa_esta_aberto": 1},
                                           "tokens_entrada": 0, "tokens_saida": 0, "tokens_cache_lidos": 0, "tokens_cache_gravados": 0}'::jsonb,
  '5. na loja do login e no dia de Brasília: 4 pelo menu, 1 pela sugestão, 2 recusadas, só o código das perguntas prontas, nada na IA nem nos tokens');
SELECT teste.como113('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.painel113('ia') LIKE '22023 %' AND teste.painel113('ia', 'quanto_vendi_hoje') LIKE '22023 %',
  '5. o canal da IA é só do servidor');
SELECT teste.conferir(teste.painel113('tokens') LIKE '22023 %' AND teste.painel113('MENU') LIKE '22023 %' AND teste.painel113(NULL) LIKE '22023 %',
  '5. canal desconhecido, em maiúscula ou vazio é recusado');
SELECT teste.conferir(teste.painel113('menu', 'Quanto vendi hoje?') LIKE '22023 %nunca o texto da pergunta%'
                      AND teste.painel113('sugestao', 'quanto vendi hoje') LIKE '22023 %'
                      AND teste.painel113('menu', '1_pergunta') LIKE '22023 %'
                      AND teste.painel113('menu', 'quanto-vendi') LIKE '22023 %'
                      AND teste.painel113('menu', 'a' || repeat('b', 60)) LIKE '22023 %',
  '5. texto no lugar do código, código fora do formato e código com 61 letras são recusados');
SELECT teste.conferir(teste.painel113('recusa', 'quanto_vendi_hoje') LIKE '22023 %',
  '5. a recusa não leva código de pergunta');
SELECT teste.conferir(teste.painel113('menu', 'a' || repeat('b', 59)) = 'ok', '5. o código com 60 letras passa');
RESET ROLE;
SELECT teste.conferir((teste.uso113(:A) ->> 'pelo_menu')::int = 5 AND (teste.uso113(:A) ->> 'recusadas')::int = 2
                      AND NOT (teste.uso113(:A) -> 'perguntas_prontas') ? 'Quanto vendi hoje?',
  '5. as recusas não contaram nada e nenhum texto foi guardado');

-- O teto por dia em cada contador.
UPDATE public.jarvas_contagem_de_uso SET pelo_menu = 5000, recusadas = 4999 WHERE tenant_id = :A AND dia = teste.hoje113();
SELECT teste.como113('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.painel113('menu', 'quanto_vendi_hoje') = 'ok' AND teste.painel113('recusa') = 'ok'
                      AND teste.painel113('recusa') = 'ok' AND teste.painel113('sugestao', 'quanto_vendi_hoje') = 'ok',
  '5. no teto o painel não recebe erro');
RESET ROLE;
SELECT teste.conferir((teste.uso113(:A) ->> 'pelo_menu')::int = 5000 AND (teste.uso113(:A) ->> 'recusadas')::int = 5000
                      AND (teste.uso113(:A) ->> 'pela_sugestao')::int = 2
                      AND (teste.uso113(:A) -> 'perguntas_prontas' ->> 'quanto_vendi_hoje')::int = 4,
  '5. o menu parou em 5000, a recusa subiu até 5000 e parou, e a sugestão, abaixo do teto, continuou contando');

-- As portas.
SELECT teste.como113('gerente', :A, :GABI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.painel113('menu', 'quanto_vendi_hoje') = '42501 ' || :PERMISSAO, '5. sem a permissão Jarvas, recusa');
RESET ROLE;
SELECT teste.como113('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.painel113('menu', 'quanto_vendi_hoje') = '42501 ' || :CARGO, '5. caixa com a permissão ligada, recusa pelo cargo');
RESET ROLE;
SELECT teste.sem_loja113(:GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.painel113('recusa') = '42501 ' || :SEM_LOJA, '5. sem estabelecimento, recusa');
RESET ROLE;
UPDATE public.tenants SET plano_codigo = 'basico' WHERE id = :A;
SELECT teste.como113('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.painel113('menu', 'quanto_vendi_hoje') = '42501 ' || :PLANO, '5. sem o módulo no plano, recusa');
RESET ROLE;
SELECT teste.conferir((teste.uso113(:A) ->> 'pela_sugestao')::int = 2, '5. nenhuma recusa das portas contou');

-- Um estabelecimento nunca conta nem lê no outro.
UPDATE public.tenants SET plano_codigo = 'avancado' WHERE id = :A;
SELECT teste.como113('gerente', :B, :BETO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.painel113('menu', 'quanto_vendi_hoje') = 'ok', '5. o gerente da loja B conta no painel');
SELECT teste.conferir((SELECT count(*) FROM public.jarvas_contagem_de_uso WHERE tenant_id = :A) = 0
                      AND (SELECT count(*) FROM public.jarvas_contagem_de_uso) = 1,
  '5. e lê só a contagem da loja B');
RESET ROLE;
SELECT teste.conferir(teste.uso113(:B) ->> 'pelo_menu' = '1' AND teste.uso113(:B) -> 'perguntas_prontas' = '{"quanto_vendi_hoje": 1}'::jsonb
                      AND (teste.uso113(:A) ->> 'pelo_menu')::int = 5000,
  '5. a contagem da loja B ficou na loja B, e a da loja A não mudou');
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(teste.painel113('menu', 'quanto_vendi_hoje') LIKE '42501 %', '5. visitante sem login não conta');
RESET ROLE;
ROLLBACK;

-- 6. Quem pode chamar cada função.
SELECT teste.conferir(NOT has_function_privilege('anon', 'public.jarvas_portas_do_login()', 'execute')
                      AND NOT has_function_privilege('authenticated', 'public.jarvas_portas_do_login()', 'execute')
                      AND NOT has_function_privilege('service_role', 'public.jarvas_portas_do_login()', 'execute'),
  '6. a conferência das portas é fechada a todos: só as funções do Jarvas chamam');
SELECT teste.conferir(has_function_privilege('authenticated', 'public.jarvas_perguntas_restantes()', 'execute')
                      AND NOT has_function_privilege('anon', 'public.jarvas_perguntas_restantes()', 'execute')
                      AND has_function_privilege('authenticated', 'public.jarvas_contar_uso_do_painel(text, text)', 'execute')
                      AND NOT has_function_privilege('anon', 'public.jarvas_contar_uso_do_painel(text, text)', 'execute')
                      AND has_function_privilege('authenticated', 'public.jarvas_consumir_pergunta()', 'execute')
                      AND NOT has_function_privilege('anon', 'public.jarvas_consumir_pergunta()', 'execute'),
  '6. as perguntas que restam, a contagem do painel e o consumo só para quem está logado');
SELECT teste.conferir(NOT has_function_privilege('service_role', 'public.jarvas_perguntas_restantes()', 'execute')
                      AND NOT has_function_privilege('service_role', 'public.jarvas_contar_uso_do_painel(text, text)', 'execute'),
  '6. as perguntas que restam e a contagem do painel não abrem para o servidor, que não tem estabelecimento');
SELECT teste.conferir(NOT has_function_privilege('authenticated', 'public.jarvas_contar_uso(uuid, date, text, text, bigint, bigint, bigint, bigint)', 'execute'),
  '6. a contagem com estabelecimento por parâmetro continua só do servidor');
SELECT teste.conferir((SELECT bool_and(p.prosecdef AND p.proconfig @> ARRAY['search_path=public'])
                         FROM pg_proc p
                        WHERE p.oid IN ('public.jarvas_portas_do_login()'::regprocedure, 'public.jarvas_perguntas_restantes()'::regprocedure,
                                        'public.jarvas_contar_uso_do_painel(text, text)'::regprocedure, 'public.jarvas_consumir_pergunta()'::regprocedure)),
  '6. as quatro são SECURITY DEFINER com search_path fixo');

-- 7. O voltar atrás da seção 10 do spec (ajuste da revisão, A-2), numa
-- transação desfeita. As portas conferem o módulo antes do limite, então só
-- devolver as 30 perguntas não devolve o Jarvas; o bloco do spec devolve o
-- Jarvas e as 30 perguntas aos quatro planos que perderam, pondo neles o
-- módulo jarvas (eles nunca o tiveram: antes da 20270222 o módulo estava só
-- no Avançado), e a permissão Jarvas e o cargo continuam valendo.
BEGIN;
SELECT teste.funcionarios113();
UPDATE public.tenants SET plano_codigo = 'alto' WHERE id = :A;
UPDATE public.tenants SET plano_codigo = 'basico' WHERE id = :B;
SAVEPOINT voltar_atras_antigo;
UPDATE public.planos SET jarvas_perguntas_dia = 30;
SELECT teste.como113('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.consumir113() AS antigo \gset
RESET ROLE;
ROLLBACK TO SAVEPOINT voltar_atras_antigo;
SELECT teste.conferir(:'antigo'::jsonb = teste.recusa_das_portas113('sem_modulo', :PLANO),
  '7. o voltar atrás antigo, só as 30 perguntas, deixava o plano Alto sem o Jarvas');

-- O bloco da seção 10 do spec, letra por letra (o guard da migration confere).
UPDATE public.planos SET jarvas_perguntas_dia = 30 WHERE codigo IN ('basico', 'simples', 'medio', 'alto');
INSERT INTO public.planos_modulos (plano_codigo, modulo_codigo)
SELECT p.codigo, 'jarvas' FROM public.planos p WHERE p.codigo IN ('basico', 'simples', 'medio', 'alto')
ON CONFLICT (plano_codigo, modulo_codigo) DO NOTHING;

SELECT teste.como113('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.consumir113() AS gil \gset
SELECT teste.restantes113() AS restantes \gset
SELECT public.tenant_atual_tem_modulo('jarvas') AS modulo \gset
RESET ROLE;
SELECT teste.conferir(:'gil'::jsonb = jsonb_build_object('permitido', true, 'usadas', 1, 'limite', 30, 'tenant_id', :A::uuid, 'dia', teste.hoje113()),
  '7. depois do voltar atrás, o gerente do plano Alto pergunta de novo, com 30 por dia');
SELECT teste.conferir(:'restantes'::jsonb = '{"liberado": true, "limite": 30, "usadas": 1, "restantes": 29, "motivo": null}'::jsonb,
  '7. e as perguntas que restam dizem 29 de 30');
SELECT teste.conferir(:'modulo'::boolean,
  '7. a leitura do módulo que a função de borda nova faz também abre: não precisa republicar a função');
SELECT teste.como113('gerente', :A, :GABI); SET LOCAL ROLE authenticated;
SELECT teste.consumir113() AS gabi \gset
RESET ROLE;
SELECT teste.conferir(:'gabi'::jsonb = teste.recusa_das_portas113('sem_permissao', :PERMISSAO) AND teste.usadas113(:A) = 1,
  '7. a permissão Jarvas continua valendo depois do voltar atrás, e a recusa não gasta');
SELECT teste.como113('gerente', :B, :BETO); SET LOCAL ROLE authenticated;
SELECT teste.consumir113() AS beto \gset
RESET ROLE;
SELECT teste.conferir((:'beto'::jsonb ->> 'permitido')::boolean AND (:'beto'::jsonb ->> 'limite')::int = 30,
  '7. o gerente do plano Básico também pergunta de novo, com 30 por dia');
SELECT teste.conferir((SELECT jsonb_object_agg(p.codigo, p.jarvas_perguntas_dia) FROM public.planos p)
                        = '{"basico": 30, "simples": 30, "medio": 30, "alto": 30, "avancado": 50, "completo": 10}'::jsonb
                      AND (SELECT count(*) FROM public.planos_modulos pm WHERE pm.modulo_codigo = 'jarvas') = 6
                      AND (SELECT count(DISTINCT pm.plano_codigo) FROM public.planos_modulos pm WHERE pm.modulo_codigo = 'jarvas') = 6,
  '7. o voltar atrás mexe só nos quatro planos: o Avançado segue com 50 e o Completo com 10, e o módulo fica uma vez em cada plano');
ROLLBACK;
