-- Cenários da 20270209 (TD036, primeira parte, rodada 207): cancelar a comanda
-- inteira e cancelar item já lançado com a senha do gerente ou admin conferida
-- no banco, no mesmo passo, e o nome do dono da senha gravado como quem
-- autorizou.
--
-- Antes, a tela conferia a senha e o app gravava a comanda direto em
-- `pending`, que a regra pending_all_auth deixa qualquer login fazer: pela API,
-- caixa e garçom marcavam item cancelado, cancelavam a comanda e reescreviam
-- um cancelamento feito, sem senha nenhuma. Agora só cancelar_comanda e
-- cancelar_itens_comanda cancelam, o gatilho recusa o caminho direto ao
-- usuário comum, e lançar, transferir, fechar conta e o delivery continuam
-- funcionando.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como_funcionario98(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa98(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- Executa como quem chama e devolve quantas linhas o comando pegou.
CREATE OR REPLACE FUNCTION teste.linhas98(p_sql text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  v_linhas integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  RETURN v_linhas;
END $$;
-- A recusa veio do gatilho de `pending`, pela mensagem de cada trava. O 42501
-- sozinho não prova nada: é também o da RLS.
CREATE OR REPLACE FUNCTION teste.recusa_do_item98(p_recusa text) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_recusa LIKE '42501 O cancelamento de item só é feito na janela de cancelar item, com a senha de gerente ou admin.%';
$$;
CREATE OR REPLACE FUNCTION teste.recusa_da_comanda98(p_recusa text) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_recusa LIKE '42501 A comanda só é cancelada na janela de cancelar comanda, com a senha de gerente ou admin.%';
$$;
-- As funções como quem está logado: o json, ou 'SQLSTATE mensagem' da recusa.
CREATE OR REPLACE FUNCTION teste.cancelar_comanda98(p_id text, p_motivo text, p_senha text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.cancelar_comanda(p_id, p_motivo, p_senha)::text;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
CREATE OR REPLACE FUNCTION teste.cancelar_itens98(p_id text, p_itens jsonb, p_motivo text, p_senha text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.cancelar_itens_comanda(p_id, p_itens, p_motivo, p_senha)::text;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- Uma linha da comanda pelo uid.
CREATE OR REPLACE FUNCTION teste.item98(p_id text, p_uid text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT e FROM public.pending p, jsonb_array_elements(p.items) e WHERE p.id = p_id AND e ->> 'uid' = p_uid;
$$;
GRANT EXECUTE ON FUNCTION teste.como_funcionario98(text, uuid, uuid), teste.recusa98(text), teste.linhas98(text),
  teste.recusa_do_item98(text), teste.recusa_da_comanda98(text), teste.cancelar_comanda98(text, text, text),
  teste.cancelar_itens98(text, jsonb, text, text), teste.item98(text, text) TO anon, authenticated;

-- Funcionários. Loja A: Carla (caixa), Gil (gerente, 'senha-do-gil'), Gabi
-- (garçom), Ana (admin, 'senha-da-ana'), Guto (gerente cadastrado depois do
-- Gil, com a MESMA senha dele) e Ivo (gerente desligado, 'senha-do-ivo').
-- Loja B: Beto (gerente, 'senha-do-beto') e Bia (caixa).
CREATE OR REPLACE FUNCTION teste.funcionarios98() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email, encrypted_password) VALUES
    ('c9800000-0000-0000-0000-00000000000a', 'caixa98@loja.test', extensions.crypt('senha-da-carla', extensions.gen_salt('bf'))),
    ('c9800000-0000-0000-0000-00000000000b', 'gerente98@loja.test', extensions.crypt('senha-do-gil', extensions.gen_salt('bf'))),
    ('c9800000-0000-0000-0000-00000000000c', 'garcom98@loja.test', extensions.crypt('senha-da-gabi', extensions.gen_salt('bf'))),
    ('c9800000-0000-0000-0000-00000000000d', 'gerenteb98@loja.test', extensions.crypt('senha-do-beto', extensions.gen_salt('bf'))),
    ('c9800000-0000-0000-0000-00000000000e', 'admin98@loja.test', extensions.crypt('senha-da-ana', extensions.gen_salt('bf'))),
    ('c9800000-0000-0000-0000-00000000000f', 'guto98@loja.test', extensions.crypt('senha-do-gil', extensions.gen_salt('bf'))),
    ('c9800000-0000-0000-0000-000000000010', 'ivo98@loja.test', extensions.crypt('senha-do-ivo', extensions.gen_salt('bf'))),
    ('c9800000-0000-0000-0000-000000000011', 'caixab98@loja.test', extensions.crypt('senha-da-bia', extensions.gen_salt('bf')));
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id) VALUES
    (9801, 'Carla do Caixa', 'carla98', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c9800000-0000-0000-0000-00000000000a'),
    (9802, 'Gil Gerente', 'gil98', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c9800000-0000-0000-0000-00000000000b'),
    (9803, 'Gabi Garçom', 'gabi98', 'garcom', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c9800000-0000-0000-0000-00000000000c'),
    (9804, 'Beto Gerente B', 'beto98', 'gerente', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c9800000-0000-0000-0000-00000000000d'),
    (9805, 'Ana Admin', 'ana98', 'admin', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c9800000-0000-0000-0000-00000000000e'),
    (9806, 'Guto Gerente', 'guto98', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c9800000-0000-0000-0000-00000000000f'),
    (9807, 'Ivo Desligado', 'ivo98', 'gerente', false, 'aaaaaaaa-0000-0000-0000-000000000001', 'c9800000-0000-0000-0000-000000000010'),
    (9808, 'Bia do Caixa B', 'bia98', 'caixa', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c9800000-0000-0000-0000-000000000011');
$$;

-- Comandas abertas.
--   p-a1: Cerveja (u1, 3 × 16,10) e Batata (u2, 20), R$ 68,30.
--   p-a2: Suco (u3, 8) ativo e Pizza (u4, 50) já cancelada pelo Gil.
--   p-a3: Água (2 × 5) de comanda antiga, sem uid.
--   p-b1: da loja B.
CREATE OR REPLACE FUNCTION teste.comandas98() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.pending (id, comanda, items, status, total, garcom, tenant_id) VALUES
    ('p-a1', '1', '[{"uid":"u1","name":"Cerveja","price":16.1,"qty":3},{"uid":"u2","name":"Batata","price":20,"qty":1}]',
     'open', 68.3, 'Gabi', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('p-a2', '2', '[{"uid":"u3","name":"Suco","price":8,"qty":1},{"uid":"u4","name":"Pizza","price":50,"qty":1,"cancelado":true,"motivoCancelamento":"antes","canceladoPor":"Gil Gerente","autorizadoPor":"Gil Gerente"}]',
     'open', 8, 'Gabi', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('p-a3', '3', '[{"name":"Água","price":5,"qty":2}]', 'open', 10, 'Gabi', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('p-b1', '1', '[{"uid":"ub1","name":"Hambúrguer B","price":30,"qty":1}]', 'open', 30, 'Beto', 'bbbbbbbb-0000-0000-0000-000000000002');
$$;

-- Nada mudou na comanda p-a1.
CREATE OR REPLACE FUNCTION teste.a1_intacta98() RETURNS boolean LANGUAGE sql AS $$
  SELECT items = '[{"uid":"u1","name":"Cerveja","price":16.1,"qty":3},{"uid":"u2","name":"Batata","price":20,"qty":1}]'::jsonb
     AND status = 'open' AND total = 68.3
    FROM public.pending WHERE id = 'p-a1';
$$;
-- O cancelamento antigo da Pizza continua o mesmo.
CREATE OR REPLACE FUNCTION teste.pizza_intacta98() RETURNS boolean LANGUAGE sql AS $$
  SELECT teste.item98('p-a2', 'u4') = '{"uid":"u4","name":"Pizza","price":50,"qty":1,"cancelado":true,"motivoCancelamento":"antes","canceladoPor":"Gil Gerente","autorizadoPor":"Gil Gerente"}'::jsonb;
$$;
GRANT EXECUTE ON FUNCTION teste.a1_intacta98(), teste.pizza_intacta98() TO anon, authenticated;

-- 1. O defeito: caixa e garçom, direto na tabela, pelo upsert ou pela
-- gravar_itens_comanda, não cancelam item nem a comanda sem a senha.
BEGIN;
SELECT teste.funcionarios98();
SELECT teste.comandas98();

SELECT teste.como_funcionario98('caixa', :A, 'c9800000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_do_item98(teste.recusa98($$UPDATE public.pending
    SET items = jsonb_set(items, '{1}', items -> 1 || '{"cancelado":true,"motivoCancelamento":"sem gerente","canceladoPor":"Gil Gerente"}'),
        total = 48.3
  WHERE id = 'p-a1'$$)),
  '1. o caixa, direto na tabela, não marca item cancelado (o defeito)');
SELECT teste.conferir(teste.recusa_do_item98(teste.recusa98($$UPDATE public.pending
    SET items = jsonb_set(items, '{1,cancelado}', '"sim"') WHERE id = 'p-a1'$$)),
  '1. nem com um valor que o app também lê como cancelado');
SELECT teste.conferir(teste.recusa_da_comanda98(teste.recusa98($$UPDATE public.pending SET status = 'cancelada', note = 'Cancelada: sem gerente' WHERE id = 'p-a1'$$)),
  '1. o caixa não marca a comanda como cancelada direto na tabela');
SELECT teste.conferir(teste.recusa_do_item98(teste.recusa98($$INSERT INTO public.pending (id, comanda, items, status, total, tenant_id)
    VALUES ('p-a1', '1', '[{"uid":"u1","name":"Cerveja","price":16.1,"qty":3},{"uid":"u2","name":"Batata","price":20,"qty":1,"cancelado":true}]', 'open', 48.3, 'aaaaaaaa-0000-0000-0000-000000000001')
    ON CONFLICT (id) DO UPDATE SET items = EXCLUDED.items, total = EXCLUDED.total$$)),
  '1. nem pelo upsert, que leva o item cancelado no lado do INSERT');
SELECT teste.conferir(teste.recusa_do_item98(teste.recusa98($$INSERT INTO public.pending (id, comanda, items, status, total, tenant_id)
    VALUES ('p-a1', '1', '[]', 'open', 0, 'aaaaaaaa-0000-0000-0000-000000000001')
    ON CONFLICT (id) DO UPDATE SET items = jsonb_set(public.pending.items, '{1,cancelado}', 'true')$$)),
  '1. nem pelo lado do UPDATE do upsert');
SELECT teste.conferir(teste.recusa_da_comanda98(teste.recusa98($$INSERT INTO public.pending (id, comanda, items, status, total, tenant_id)
    VALUES ('p-a9', '9', '[]', 'cancelada', 0, 'aaaaaaaa-0000-0000-0000-000000000001')$$)),
  '1. o caixa não insere comanda já cancelada');
SELECT teste.conferir(teste.recusa_do_item98(teste.recusa98($$INSERT INTO public.pending (id, comanda, items, status, total, tenant_id)
    VALUES ('p-a9', '9', '[{"uid":"x","name":"Café","price":5,"qty":1,"cancelado":true}]', 'open', 0, 'aaaaaaaa-0000-0000-0000-000000000001')$$)),
  '1. nem comanda que já nasce com item cancelado');
SELECT teste.conferir(teste.recusa_do_item98(teste.recusa98($$SELECT public.gravar_itens_comanda('p-a1',
    '[{"uid":"u1","name":"Cerveja","price":16.1,"qty":3},{"uid":"u2","name":"Batata","price":20,"qty":1,"cancelado":true,"motivoCancelamento":"sem gerente"}]',
    ARRAY['u1','u2'], 48.3)$$)),
  '1. nem pela gravar_itens_comanda, que grava como quem chama');
RESET ROLE;

SELECT teste.como_funcionario98('garcom', :A, 'c9800000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_do_item98(teste.recusa98($$UPDATE public.pending
    SET items = jsonb_set(items, '{0,cancelado}', 'true') WHERE id = 'p-a1'$$)),
  '1. o garçom, direto na tabela, não marca item cancelado');
SELECT teste.conferir(teste.recusa_da_comanda98(teste.recusa98($$UPDATE public.pending SET status = 'cancelada' WHERE id = 'p-a1'$$)),
  '1. nem cancela a comanda');
RESET ROLE;
SELECT teste.conferir(teste.a1_intacta98(), '1. nenhuma tentativa mudou a comanda');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.pending WHERE id = 'p-a9'), '1. nenhuma comanda cancelada entrou');
ROLLBACK;

-- 2. O cancelamento já feito não é reescrito: nem motivo, nem quem cancelou,
-- nem quem autorizou, nem desfeito, nem tirado da lista.
BEGIN;
SELECT teste.funcionarios98();
SELECT teste.comandas98();
SELECT teste.como_funcionario98('caixa', :A, 'c9800000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_do_item98(teste.recusa98($$UPDATE public.pending SET items = jsonb_set(items, '{1,motivoCancelamento}', '"reescrito"') WHERE id = 'p-a2'$$)),
  '2. o caixa não reescreve o motivo de um item cancelado');
SELECT teste.conferir(teste.recusa_do_item98(teste.recusa98($$UPDATE public.pending SET items = jsonb_set(items, '{1,autorizadoPor}', '"Ana Admin"') WHERE id = 'p-a2'$$)),
  '2. nem quem autorizou');
SELECT teste.conferir(teste.recusa_do_item98(teste.recusa98($$UPDATE public.pending SET items = jsonb_set(items, '{1,cancelado}', 'false'), total = 58 WHERE id = 'p-a2'$$)),
  '2. nem desfaz o cancelamento');
SELECT teste.conferir(teste.recusa_do_item98(teste.recusa98($$UPDATE public.pending SET items = items - 1 WHERE id = 'p-a2'$$)),
  '2. nem tira o item cancelado da lista');
-- Pela gravar_itens_comanda, a versão do banco vence: a reescrita não vale e
-- o lançamento passa.
SELECT teste.conferir((public.gravar_itens_comanda('p-a2',
    '[{"uid":"u3","name":"Suco","price":8,"qty":1},{"uid":"u4","name":"Pizza","price":50,"qty":1,"cancelado":true,"motivoCancelamento":"reescrito","canceladoPor":"Carla do Caixa"}]',
    ARRAY['u3','u4'], 8) ->> 'houve_mescla')::boolean,
  '2. pela gravar_itens_comanda, a reescrita volta como estava no banco');
RESET ROLE;
SELECT teste.conferir(teste.pizza_intacta98(), '2. o cancelamento da Pizza continua o mesmo');
ROLLBACK;

-- 3. Cancelar item com a senha certa: o banco cancela, o dono da senha fica
-- como quem autorizou, a conta é refeita.
BEGIN;
SELECT teste.funcionarios98();
SELECT teste.comandas98();
SELECT teste.como_funcionario98('caixa', :A, 'c9800000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r3 AS SELECT teste.cancelar_itens98('p-a1', '[{"uid":"u2","qty":1}]', '  cliente desistiu  ', 'senha-do-gil')::jsonb AS r;
SELECT teste.conferir((SELECT (r ->> 'cancelado')::boolean AND (r ->> 'total')::numeric = 48.3 AND r ->> 'autorizado_por' = 'Gil Gerente' FROM r3),
  '3. com a senha do gerente o item é cancelado, e a resposta traz o total e quem autorizou');
SELECT teste.conferir((SELECT jsonb_array_length(r -> 'items') = 2 FROM r3), '3. a resposta traz a lista para a tela');
-- Cancelamento parcial com a senha da admin: 1 de 3 cervejas.
SELECT teste.conferir(teste.cancelar_itens98('p-a1', '[{"uid":"u1","qty":1}]', 'caiu no chão', 'senha-da-ana')::jsonb ->> 'autorizado_por' = 'Ana Admin',
  '3. com a senha da admin, quem autorizou é a admin');
RESET ROLE;
SELECT teste.conferir((SELECT e ->> 'motivoCancelamento' = 'cliente desistiu' AND e ->> 'canceladoPor' = 'Carla do Caixa'
                              AND e ->> 'autorizadoPor' = 'Gil Gerente' AND (e ->> 'cancelado')::boolean
                              AND (e ->> 'canceladoEm')::timestamptz > now() - interval '1 minute'
                         FROM (SELECT teste.item98('p-a1', 'u2') AS e) x),
  '3. a Batata fica cancelada com o motivo, quem cancelou (o login), quem autorizou (o dono da senha) e a hora');
SELECT teste.conferir((SELECT (teste.item98('p-a1', 'u1') ->> 'qty')::numeric = 2 AND NOT (teste.item98('p-a1', 'u1') ? 'cancelado')),
  '3. no parcial, a linha da Cerveja continua ativa com o resto');
SELECT teste.conferir((SELECT count(*) = 1 FROM public.pending p, jsonb_array_elements(p.items) e
                        WHERE p.id = 'p-a1' AND e ->> 'canceladoDe' = 'u1' AND e ->> 'uid' <> 'u1'
                          AND (e ->> 'qty')::numeric = 1 AND (e ->> 'cancelado')::boolean AND e ->> 'autorizadoPor' = 'Ana Admin'),
  '3. e o pedaço cancelado vem logo depois, com uid próprio e de onde saiu');
SELECT teste.conferir((SELECT (items -> 1 ->> 'canceladoDe') = 'u1' AND total = 32.2 FROM public.pending WHERE id = 'p-a1'),
  '3. na posição seguinte à linha de origem, e o total é o das duas cervejas que ficaram');

-- O garçom cancela pelo celular com a senha do gerente.
SELECT teste.como_funcionario98('garcom', :A, 'c9800000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.cancelar_itens98('p-a2', '[{"uid":"u3","qty":1}]', 'pedido errado', 'senha-do-gil')::jsonb ->> 'cancelado' = 'true',
  '3. o garçom cancela item com a senha do gerente, como no celular');
-- Comanda antiga, sem uid: pela posição, conferindo nome e preço.
SELECT teste.conferir(teste.cancelar_itens98('p-a3', '[{"indice":0,"name":"Água","price":5,"qty":1}]', 'derramou', 'senha-do-gil')::jsonb ->> 'total' = '5.00',
  '3. linha sem uid é cancelada pela posição');
SELECT teste.conferir(teste.cancelar_itens98('p-a3', '[{"indice":0,"name":"Suco","price":5,"qty":1}]', 'x', 'senha-do-gil') LIKE 'GMC03 %',
  '3. a posição com outro nome é recusada como item que mudou');
RESET ROLE;
SELECT teste.conferir((SELECT e ->> 'canceladoPor' = 'Gabi Garçom' FROM (SELECT teste.item98('p-a2', 'u3') AS e) x),
  '3. quem cancelou é o garçom logado');
SELECT teste.conferir((SELECT items -> 0 ->> 'uid' IS NOT NULL AND items -> 1 ->> 'canceladoDe' = items -> 0 ->> 'uid'
                              AND (items -> 0 ->> 'qty')::numeric = 1 AND (items -> 1 ->> 'cancelado')::boolean
                         FROM public.pending WHERE id = 'p-a3'),
  '3. a linha antiga ganha uid, e o pedaço cancelado aponta para ele');
SELECT teste.conferir(teste.pizza_intacta98(), '3. o cancelamento antigo da Pizza não mudou');
ROLLBACK;

-- 4. Cancelar a comanda inteira com a senha certa: marca, arquiva com quem
-- autorizou e tira das abertas. O arquivo não é reescrito depois.
BEGIN;
SELECT teste.funcionarios98();
SELECT teste.comandas98();
SELECT teste.como_funcionario98('caixa', :A, 'c9800000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.cancelar_comanda98('p-a2', ' cliente foi embora ', 'senha-do-gil')::jsonb
  = '{"cancelada": true, "itens_cancelados": 1, "autorizado_por": "Gil Gerente"}'::jsonb,
  '4. com a senha do gerente a comanda é cancelada, e a resposta diz quantos itens e quem autorizou');
-- O caixa lê o arquivo do dia, que é o que o Saldo do dia mostra.
SELECT teste.conferir((SELECT count(*) = 1 FROM public.comandas_arquivadas
                        WHERE dados ->> 'status' = 'cancelada' AND arquivada_em >= now() - interval '1 minute'),
  '4. o caixa lê a comanda cancelada no arquivo (o Saldo do dia)');
RESET ROLE;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.pending WHERE id = 'p-a2'), '4. a comanda sai das abertas');
SELECT teste.conferir((SELECT dados ->> 'status' = 'cancelada' AND dados ->> 'note' = 'Cancelada: cliente foi embora'
                              AND motivo_cancelamento = 'cliente foi embora' AND cancelada_por = 'Carla do Caixa'
                              AND autorizada_por = 'Gil Gerente' AND cancelada_em > now() - interval '1 minute'
                         FROM public.comandas_arquivadas WHERE id = 'p-a2'),
  '4. o arquivo guarda a comanda cancelada, o motivo, quem cancelou e quem autorizou');
SELECT teste.conferir((SELECT e ->> 'autorizadoPor' = 'Gil Gerente' AND e ->> 'canceladoPor' = 'Carla do Caixa'
                         FROM public.comandas_arquivadas a, jsonb_array_elements(a.dados -> 'items') e
                        WHERE a.id = 'p-a2' AND e ->> 'uid' = 'u3'),
  '4. o Suco, que estava ativo, vai cancelado com quem autorizou');
SELECT teste.conferir((SELECT e ->> 'motivoCancelamento' = 'antes'
                         FROM public.comandas_arquivadas a, jsonb_array_elements(a.dados -> 'items') e
                        WHERE a.id = 'p-a2' AND e ->> 'uid' = 'u4'),
  '4. a Pizza, já cancelada antes, vai como estava');

-- O rastro não é apagado: outra comanda com o mesmo id, que entra e sai, não
-- troca o arquivo da cancelada.
SELECT teste.como_funcionario98('caixa', :A, 'c9800000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa98($$INSERT INTO public.pending (id, comanda, items, status, total, tenant_id)
    VALUES ('p-a2', '2', '[]', 'open', 0, 'aaaaaaaa-0000-0000-0000-000000000001')$$) IS NULL
  AND teste.linhas98($$DELETE FROM public.pending WHERE id = 'p-a2'$$) = 1,
  '4. o caixa insere e apaga outra comanda com o mesmo id');
SELECT teste.conferir(teste.cancelar_comanda98('p-a2', 'de novo', 'senha-do-gil') = 'P0002 Esta comanda não está mais aberta.',
  '4. a comanda cancelada não é cancelada de novo');
RESET ROLE;
SELECT teste.conferir((SELECT dados ->> 'status' = 'cancelada' AND autorizada_por = 'Gil Gerente' AND motivo_cancelamento = 'cliente foi embora'
                         FROM public.comandas_arquivadas WHERE id = 'p-a2'),
  '4. o arquivo da comanda cancelada continua o mesmo');

SELECT teste.como_funcionario98('caixa', :A, 'c9800000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas98($$UPDATE public.comandas_arquivadas SET autorizada_por = 'Carla do Caixa', motivo_cancelamento = 'reescrito' WHERE id = 'p-a2'$$) = 0,
  '4. o caixa não reescreve o arquivo da comanda cancelada');
RESET ROLE;
SELECT teste.conferir((SELECT autorizada_por = 'Gil Gerente' FROM public.comandas_arquivadas WHERE id = 'p-a2'),
  '4. e o arquivo continua com quem autorizou');

-- O garçom não cancela comanda, nem com a senha do gerente.
SELECT teste.como_funcionario98('garcom', :A, 'c9800000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.cancelar_comanda98('p-a1', 'x', 'senha-do-gil') = '42501 Seu usuário não pode cancelar comandas.',
  '4. o garçom não cancela comanda inteira');
RESET ROLE;
-- A caixa da loja B não lê o arquivo da loja A.
SELECT teste.como_funcionario98('caixa', :B, 'c9800000-0000-0000-0000-000000000011'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) = 0 FROM public.comandas_arquivadas WHERE id = 'p-a2'),
  '4. a caixa de outro estabelecimento não lê o arquivo');
RESET ROLE;
SELECT teste.conferir(teste.a1_intacta98(), '4. a outra comanda não mudou');
ROLLBACK;

-- 5. Senha errada: devolve a recusa, nada muda e a tentativa fica contada.
BEGIN;
SELECT teste.funcionarios98();
SELECT teste.comandas98();
SELECT teste.como_funcionario98('caixa', :A, 'c9800000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.cancelar_itens98('p-a1', '[{"uid":"u2","qty":1}]', 'x', 'errada')::jsonb
  = '{"cancelado": false, "recusa": "senha_incorreta", "mensagem": "Senha incorreta. Apenas admin ou gerente pode cancelar itens."}'::jsonb,
  '5. senha errada no item devolve a recusa com a frase da janela');
SELECT teste.conferir(teste.cancelar_comanda98('p-a1', 'x', 'senha-da-carla')::jsonb
  = '{"cancelada": false, "recusa": "senha_incorreta", "mensagem": "Senha incorreta. Só administrador ou gerente pode cancelar."}'::jsonb,
  '5. a senha do próprio caixa não autoriza cancelar a comanda');
SELECT teste.conferir(teste.cancelar_itens98('p-a1', '[{"uid":"u2","qty":1}]', 'x', 'senha-do-beto')::jsonb ->> 'recusa' = 'senha_incorreta',
  '5. a senha do gerente de outra loja não autoriza');
SELECT teste.conferir(teste.cancelar_itens98('p-a1', '[{"uid":"u2","qty":1}]', 'x', 'senha-do-ivo')::jsonb ->> 'recusa' = 'senha_incorreta',
  '5. a senha de um gerente desligado não autoriza');
RESET ROLE;
SELECT teste.conferir(teste.a1_intacta98(), '5. nenhuma senha recusada mudou a comanda');
SELECT teste.conferir((SELECT falhas = 4 FROM public.senha_admin_tentativas WHERE auth_id = 'c9800000-0000-0000-0000-00000000000a'),
  '5. as quatro senhas recusadas ficam contadas no limite de tentativas');
ROLLBACK;

-- 6. O limite de tentativas é o mesmo da verificar_senha_admin, e conta junto:
-- três erros lá e dois aqui, e na sexta nem a senha certa passa.
BEGIN;
SELECT teste.funcionarios98();
SELECT teste.comandas98();
SELECT teste.como_funcionario98('caixa', :A, 'c9800000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) = 3 FROM generate_series(1, 3) AS g(n) WHERE public.verificar_senha_admin('errada-' || n) IS FALSE),
  '6. três senhas erradas pela verificar_senha_admin');
SELECT teste.conferir((SELECT count(*) = 2 FROM generate_series(1, 2) AS g(n)
                        WHERE teste.cancelar_comanda98('p-a1', 'x', 'errada-' || n)::jsonb ->> 'recusa' = 'senha_incorreta'),
  '6. e duas pelo cancelar comanda');
SELECT teste.conferir(teste.cancelar_itens98('p-a1', '[{"uid":"u2","qty":1}]', 'x', 'senha-do-gil')
  = 'P0001 Muitas tentativas de senha. Aguarde um minuto e tente novamente.',
  '6. na sexta no mesmo minuto, nem a senha certa passa, e o aviso sobe como está');
SELECT teste.conferir(teste.cancelar_comanda98('p-a1', 'x', 'senha-do-gil')
  = 'P0001 Muitas tentativas de senha. Aguarde um minuto e tente novamente.',
  '6. nem para cancelar a comanda');
RESET ROLE;
SELECT teste.conferir(teste.a1_intacta98(), '6. a comanda continua como estava');
ROLLBACK;

-- 7. As recusas antes da senha não gastam tentativa: outra loja, comanda que
-- não existe, sem estabelecimento, motivo, mensalidade, item que mudou, lista
-- inválida e visitante.
BEGIN;
SELECT teste.funcionarios98();
SELECT teste.comandas98();
SELECT teste.como_funcionario98('caixa', :A, 'c9800000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.cancelar_comanda98('p-b1', 'x', 'senha-do-gil') = 'P0002 Esta comanda não está mais aberta.'
                  AND teste.cancelar_itens98('p-b1', '[{"uid":"ub1","qty":1}]', 'x', 'senha-do-gil') = 'P0002 Esta comanda não está mais aberta.',
  '7. a comanda da loja B é recusada como não aberta, sem revelar que existe');
SELECT teste.conferir(teste.cancelar_comanda98('nao-existe', 'x', 'senha-do-gil') = 'P0002 Esta comanda não está mais aberta.',
  '7. a que não existe tem a mesma resposta');
SELECT teste.conferir(teste.cancelar_itens98('p-a1', '[{"uid":"u2","qty":1}]', '   ', 'senha-do-gil') = '22023 Informe o motivo do cancelamento.'
                  AND teste.cancelar_itens98('p-a1', '[{"uid":"u2","qty":1}]', repeat('m', 201), 'senha-do-gil') = '22023 O motivo do cancelamento passa de 200 letras.'
                  AND teste.cancelar_comanda98('p-a1', repeat('m', 121), 'senha-do-gil') = '22023 O motivo do cancelamento passa de 120 letras.',
  '7. motivo vazio e maior que o da janela são recusados');
SELECT teste.conferir(teste.cancelar_itens98('p-a2', '[{"uid":"u4","qty":1}]', 'x', 'senha-do-gil') LIKE 'GMC03 %'
                  AND teste.cancelar_itens98('p-a1', '[{"uid":"u1","qty":4}]', 'x', 'senha-do-gil') LIKE 'GMC03 %'
                  AND teste.cancelar_itens98('p-a1', '[{"uid":"sumiu","qty":1}]', 'x', 'senha-do-gil') LIKE 'GMC03 %',
  '7. item já cancelado, quantidade maior e item que sumiu têm o código próprio');
SELECT teste.conferir(teste.cancelar_itens98('p-a1', '[]', 'x', 'senha-do-gil') LIKE '22023 %'
                  AND teste.cancelar_itens98('p-a1', '[{"uid":"u1","qty":0}]', 'x', 'senha-do-gil') LIKE '22023 %'
                  AND teste.cancelar_itens98('p-a1', '[{"uid":"u1","qty":1.5}]', 'x', 'senha-do-gil') LIKE '22023 %'
                  AND teste.cancelar_itens98('p-a1', '[{"uid":"u1","qty":1},{"uid":"u1","qty":1}]', 'x', 'senha-do-gil') LIKE '22023 %',
  '7. lista vazia, quantidade zero, fracionada ou repetida é recusada');
RESET ROLE;
SELECT teste.como_funcionario98('caixa', NULL, 'c9800000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.cancelar_comanda98('p-a1', 'x', 'senha-do-gil') = 'P0002 Esta comanda não está mais aberta.',
  '7. sem estabelecimento no login, nenhuma comanda é encontrada');
RESET ROLE;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.senha_admin_tentativas WHERE auth_id = 'c9800000-0000-0000-0000-00000000000a'),
  '7. as recusas antes da senha não gastam tentativa');

INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
VALUES (:A, 'cancelado', current_date + 30, 3)
ON CONFLICT (tenant_id) DO UPDATE SET status = 'cancelado';
SELECT teste.como_funcionario98('caixa', :A, 'c9800000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.cancelar_comanda98('p-a1', 'x', 'senha-do-gil') = '42501 O estabelecimento está bloqueado pela mensalidade.'
                  AND teste.cancelar_itens98('p-a1', '[{"uid":"u2","qty":1}]', 'x', 'senha-do-gil') = '42501 O estabelecimento está bloqueado pela mensalidade.',
  '7. loja bloqueada pela mensalidade não cancela pelas funções');
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(teste.cancelar_comanda98('p-a1', 'x', 'senha-do-gil') LIKE '42501 permission denied%'
                  AND teste.cancelar_itens98('p-a1', '[{"uid":"u2","qty":1}]', 'x', 'senha-do-gil') LIKE '42501 permission denied%',
  '7. visitante sem login não chama as funções');
RESET ROLE;
SELECT teste.conferir(teste.a1_intacta98(), '7. nenhuma recusa mudou a comanda');
ROLLBACK;

-- 8. O autorizador: regra fixa para senha repetida, e fora do alcance do app.
BEGIN;
SELECT teste.funcionarios98();
SELECT teste.comandas98();
SELECT teste.como_funcionario98('caixa', :A, 'c9800000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
-- Gil e Guto têm a mesma senha: vale quem foi cadastrado primeiro (o Gil).
SELECT teste.conferir(teste.cancelar_itens98('p-a1', '[{"uid":"u2","qty":1}]', 'x', 'senha-do-gil')::jsonb ->> 'autorizado_por' = 'Gil Gerente',
  '8. duas contas com a mesma senha: quem autorizou é a cadastrada primeiro');
SELECT teste.conferir(teste.recusa98($$SELECT public.autorizador_pela_senha('senha-do-gil')$$) LIKE '42501 permission denied%',
  '8. o app não chama o autorizador direto, e não descobre de quem é uma senha');
SELECT teste.conferir(public.verificar_senha_admin('senha-do-gil') IS TRUE,
  '8. a verificar_senha_admin continua respondendo às outras telas');
RESET ROLE;
ROLLBACK;

-- 9. Lançar continua funcionando como usuário comum, e a lista velha (fila,
-- outro aparelho, Ponte) não desfaz o cancelamento nem é recusada por ele.
BEGIN;
SELECT teste.funcionarios98();
SELECT teste.comandas98();
SELECT teste.como_funcionario98('caixa', :A, 'c9800000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.cancelar_itens98('p-a1', '[{"uid":"u1","qty":1}]', 'caiu', 'senha-do-gil');
SELECT teste.cancelar_itens98('p-a1', '[{"uid":"u2","qty":1}]', 'desistiu', 'senha-do-gil');
RESET ROLE;
SELECT teste.como_funcionario98('garcom', :A, 'c9800000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
-- O celular do garçom lança um café com a lista de antes dos cancelamentos:
-- Cerveja com 3 e Batata ativa, sem o pedaço cancelado.
CREATE TEMP TABLE r9 AS SELECT public.gravar_itens_comanda('p-a1',
    '[{"uid":"u1","name":"Cerveja","price":16.1,"qty":3},{"uid":"u2","name":"Batata","price":20,"qty":1},{"uid":"u9","name":"Café","price":5,"qty":1}]',
    ARRAY['u1','u2'], 73.3) AS r;
RESET ROLE;
SELECT teste.conferir((SELECT (r ->> 'houve_mescla')::boolean FROM r9), '9. o lançamento com a lista velha passa, e avisa que o banco mesclou');
SELECT teste.conferir((SELECT (teste.item98('p-a1', 'u1') ->> 'qty')::numeric = 2), '9. a Cerveja continua com 2, o cancelamento parcial não foi desfeito');
SELECT teste.conferir((SELECT (teste.item98('p-a1', 'u2') ->> 'cancelado')::boolean AND teste.item98('p-a1', 'u2') ->> 'motivoCancelamento' = 'desistiu'),
  '9. a Batata continua cancelada');
SELECT teste.conferir((SELECT count(*) = 1 FROM public.pending p, jsonb_array_elements(p.items) e WHERE p.id = 'p-a1' AND e ->> 'canceladoDe' = 'u1'),
  '9. o pedaço cancelado continua na lista');
SELECT teste.conferir((SELECT teste.item98('p-a1', 'u9') IS NOT NULL AND total = 37.2 FROM public.pending WHERE id = 'p-a1'),
  '9. o café entrou e o total é refeito só com os ativos (2 cervejas e o café)');

SELECT teste.como_funcionario98('caixa', :A, 'c9800000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
-- Lista atual, lançando mais um: sem mescla, o total do app vale.
SELECT teste.conferir((public.gravar_itens_comanda('p-a1',
    (SELECT items || '[{"uid":"u10","name":"Pão","price":3,"qty":1}]'::jsonb FROM public.pending WHERE id = 'p-a1'),
    (SELECT array_agg(e ->> 'uid') FROM public.pending p, jsonb_array_elements(p.items) e WHERE p.id = 'p-a1'), 40.2) ->> 'houve_mescla')::boolean IS FALSE,
  '9. com a lista em dia, grava o que o app mandou, sem mescla');
SELECT teste.conferir(teste.recusa98($$UPDATE public.pending SET mesa = '7', apelido = 'Janela' WHERE id = 'p-a1'$$) IS NULL,
  '9. mudar mesa e apelido continua livre');
SELECT teste.conferir(teste.recusa98($$UPDATE public.pending SET editando_por = 'carla98', editando_desde = now() WHERE id = 'p-a1'$$) IS NULL,
  '9. a trava de edição continua livre');
SELECT teste.conferir(teste.recusa98($$INSERT INTO public.pending (id, comanda, items, status, total, tenant_id)
    VALUES ('p-a8', '8', '[{"uid":"n1","name":"Café","price":5,"qty":1}]', 'open', 5, 'aaaaaaaa-0000-0000-0000-000000000001')$$) IS NULL,
  '9. abrir comanda com item lançado continua livre');
RESET ROLE;
ROLLBACK;

-- 10. Transferir itens e fechar conta continuam como usuário comum: a origem
-- perde o item ativo (os cancelados ficam), o destino nasce com ele, a origem
-- vazia sai, e a conta fechada sai depois da venda, arquivada.
BEGIN;
SELECT teste.funcionarios98();
SELECT teste.comandas98();
SELECT teste.como_funcionario98('caixa', :A, 'c9800000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa98($$INSERT INTO public.pending (id, comanda, items, status, total, tenant_id)
    VALUES ('p-a7', '7', '[{"uid":"u3","name":"Suco","price":8,"qty":1}]', 'open', 8, 'aaaaaaaa-0000-0000-0000-000000000001')$$) IS NULL,
  '10. a transferência cria a comanda de destino com o item ativo');
SELECT teste.conferir((public.gravar_itens_comanda('p-a2',
    '[{"uid":"u4","name":"Pizza","price":50,"qty":1,"cancelado":true,"motivoCancelamento":"antes","canceladoPor":"Gil Gerente","autorizadoPor":"Gil Gerente"}]',
    ARRAY['u3','u4'], 0)) IS NOT NULL,
  '10. e tira o item da origem, que fica só com o cancelado');
SELECT teste.conferir(teste.item98('p-a2', 'u3') IS NULL AND teste.pizza_intacta98(), '10. a origem perdeu o Suco e manteve a Pizza cancelada');
SELECT teste.conferir(teste.linhas98($$DELETE FROM public.pending WHERE id = 'p-a2'$$) = 1,
  '10. a origem sem item ativo sai das abertas');
SELECT teste.conferir(public.registrar_venda_completa('{"id": "v-98", "subtotal": 10, "total": 10}'::jsonb) = 'gravada',
  '10. fechar conta grava a venda');
SELECT teste.conferir(teste.linhas98($$DELETE FROM public.pending WHERE id = 'p-a3'$$) = 1,
  '10. e tira a comanda paga das abertas');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 2 FROM public.comandas_arquivadas WHERE id IN ('p-a2', 'p-a3') AND dados ->> 'status' = 'open'),
  '10. as duas comandas que saíram ficam no arquivo, como abertas');
ROLLBACK;

-- 11. O delivery continua: a vitrine cria o pedido com o espelho em `pending`,
-- o painel cancela um pedido (o espelho sai) e fecha outro como venda.
BEGIN;
SELECT teste.funcionarios98();
INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
VALUES (:A, 'ativo', current_date + 20, 3)
ON CONFLICT (tenant_id) DO UPDATE SET status = 'ativo', data_vencimento = current_date + 20, isento_ate = NULL;
INSERT INTO public.config_delivery (tenant_id, aberto, horario, pedido_minimo, faixas_taxa, permite_retirada, endereco_origem)
VALUES (:A, true, '{}'::jsonb, 0, '[{"tipo":"bairro","bairro":"Centro","taxa":4}]'::jsonb, true, 'Rua da Loja A, 1')
ON CONFLICT (tenant_id) DO UPDATE SET aberto = true, horario = '{}'::jsonb, pedido_minimo = 0,
  faixas_taxa = excluded.faixas_taxa, permite_retirada = true, endereco_origem = excluded.endereco_origem;
INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel) VALUES (:A, 101, true) ON CONFLICT DO NOTHING;
SET LOCAL ROLE anon;
SELECT public.criar_pedido_delivery('loja-a', jsonb_build_object(
  'cliente', jsonb_build_object('nome', 'Bia', 'telefone', '51999980001'),
  'entrega', jsonb_build_object('tipo', 'entrega', 'bairro', 'Centro', 'endereco', 'Rua X, 10'),
  'pagamento', jsonb_build_object('forma', 'pix'),
  'itens', '[{"produto_id":101,"qtd":1}]'::jsonb));
SELECT public.criar_pedido_delivery('loja-a', jsonb_build_object(
  'cliente', jsonb_build_object('nome', 'Leo', 'telefone', '51999980002'),
  'entrega', jsonb_build_object('tipo', 'entrega', 'bairro', 'Centro', 'endereco', 'Rua Y, 20'),
  'pagamento', jsonb_build_object('forma', 'pix'),
  'itens', '[{"produto_id":101,"qtd":2}]'::jsonb));
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 2 FROM public.delivery_pedidos p JOIN public.pending pe ON pe.id = p.pending_id
                        WHERE p.cliente_telefone IN ('51999980001', '51999980002')),
  '11. os pedidos da vitrine entram com o espelho em pending');
CREATE TEMP TABLE espelhos98 AS SELECT pending_id, cliente_telefone FROM public.delivery_pedidos WHERE cliente_telefone IN ('51999980001', '51999980002');
GRANT SELECT ON espelhos98 TO authenticated;

SELECT teste.como_funcionario98('gerente', :A, 'c9800000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas98($$UPDATE public.delivery_pedidos SET status = 'cancelado' WHERE cliente_telefone = '51999980001'$$) = 1,
  '11. o painel cancela um pedido');
RESET ROLE;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.pending WHERE id = (SELECT pending_id FROM espelhos98 WHERE cliente_telefone = '51999980001')),
  '11. e o espelho do pedido cancelado sai de pending');
SELECT teste.como_funcionario98('gerente', :A, 'c9800000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas98($$UPDATE public.delivery_pedidos SET status = 'em_preparo' WHERE cliente_telefone = '51999980002'$$) = 1
                  AND teste.linhas98($$UPDATE public.delivery_pedidos SET status = 'saiu_entrega' WHERE cliente_telefone = '51999980002'$$) = 1,
  '11. o painel avança o outro pedido até sair para entrega');
SELECT teste.conferir(EXISTS (SELECT 1 FROM public.pending WHERE id = (SELECT pending_id FROM espelhos98 WHERE cliente_telefone = '51999980002')),
  '11. e o espelho dele continua em pending enquanto o pedido anda');
SELECT teste.conferir((public.registrar_venda_delivery((SELECT id FROM public.delivery_pedidos WHERE cliente_telefone = '51999980002')) ->> 'ok')::boolean,
  '11. o painel fecha o outro pedido como venda');
RESET ROLE;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.pending WHERE id = (SELECT pending_id FROM espelhos98 WHERE cliente_telefone = '51999980002')),
  '11. e o espelho dele sai de pending');
ROLLBACK;

-- 12. Token de servidor com o usuário do app continua recusado (a trava é por
-- current_user, como na 20270203); o servidor de verdade e o dono do banco
-- corrigem direto na tabela.
BEGIN;
SELECT teste.funcionarios98();
SELECT teste.comandas98();
SELECT set_config('request.jwt.claims', json_build_object(
  'sub', 'c9800000-0000-0000-0000-00000000000a', 'role', 'service_role',
  'app_metadata', json_build_object('gastro_role', 'caixa', 'tenant_id', :A)
)::text, true);
SET LOCAL ROLE authenticated;
-- Aqui a RLS de pending (pending_all_auth olha o token) já não deixa a linha
-- passar; a trava do gatilho, por current_user, recusaria de todo jeito.
SELECT teste.conferir(COALESCE(teste.recusa_do_item98(teste.recusa98($$UPDATE public.pending SET items = jsonb_set(items, '{1,cancelado}', 'true') WHERE id = 'p-a1'$$)), true)
                  AND teste.linhas98($$UPDATE public.pending SET status = 'cancelada' WHERE id = 'p-a1'$$) = 0,
  '12. com token de servidor e o usuário do app, o caixa continua sem cancelar direto');
RESET ROLE;
SELECT teste.conferir(teste.a1_intacta98(), '12. a comanda continua como estava');
SELECT set_config('request.jwt.claims', '{"role": "service_role"}', true);
SET LOCAL ROLE service_role;
UPDATE public.pending SET items = jsonb_set(items, '{1,motivoCancelamento}', '"corrigido pelo servidor"') WHERE id = 'p-a2';
RESET ROLE;
SELECT teste.conferir(teste.item98('p-a2', 'u4') ->> 'motivoCancelamento' = 'corrigido pelo servidor',
  '12. o servidor de verdade corrige direto na tabela');
SELECT set_config('request.jwt.claims', '', true);
SELECT teste.conferir(teste.linhas98($$UPDATE public.pending SET status = 'cancelada' WHERE id = 'p-a1'$$) = 1,
  '12. e o dono do banco também');
ROLLBACK;

-- 13. Ajuste 1 da revisão. Nenhuma comanda sai de `pending` sem cópia (a regra
-- da 20261217), nem quando o id dela já está no arquivo de uma comanda
-- cancelada ou de outro estabelecimento; e o usuário comum não troca o id de
-- uma comanda. Antes do ajuste, a p-a1 renomeada para o id da p-a3 cancelada
-- e apagada não deixava rastro nenhum.
BEGIN;
SELECT teste.funcionarios98();
SELECT teste.comandas98();
SELECT teste.como_funcionario98('caixa', :A, 'c9800000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((teste.cancelar_comanda98('p-a3', 'mesa desistiu', 'senha-do-gil')::jsonb ->> 'cancelada')::boolean,
  '13. a p-a3 é cancelada pela função, e o arquivo dela fica como cancelada');
SELECT teste.conferir(teste.recusa98($$UPDATE public.pending SET id = 'p-a3' WHERE id = 'p-a1'$$)
                        LIKE '42501 A comanda não troca de identificação.%',
  '13. o caixa não renomeia a p-a1 com o id da comanda cancelada (o caminho da revisão)');
SELECT teste.conferir(teste.recusa98($$UPDATE public.pending SET id = 'p-a1-nova' WHERE id = 'p-a1'$$)
                        LIKE '42501 A comanda não troca de identificação.%',
  '13. nem com um id livre');
SELECT teste.conferir(teste.a1_intacta98(), '13. a p-a1 continua aberta, como estava');

-- Comanda nova com o id da cancelada: entra e sai, e deixa cópia própria.
SELECT teste.conferir(teste.recusa98($$INSERT INTO public.pending (id, comanda, items, status, total, tenant_id)
    VALUES ('p-a3', '30', '[{"uid":"n1","name":"Café","price":5,"qty":1}]', 'open', 5, 'aaaaaaaa-0000-0000-0000-000000000001')$$) IS NULL
  AND teste.linhas98($$DELETE FROM public.pending WHERE id = 'p-a3'$$) = 1,
  '13. o caixa insere e apaga uma comanda com o id da cancelada');
SELECT teste.conferir((SELECT count(*) = 2 FROM public.comandas_arquivadas WHERE dados ->> 'id' = 'p-a3'),
  '13. o caixa lê as duas cópias: a da cancelada e a da comanda que saiu depois');
RESET ROLE;
SELECT teste.conferir((SELECT dados ->> 'status' = 'cancelada' AND motivo_cancelamento = 'mesa desistiu' AND autorizada_por = 'Gil Gerente'
                         FROM public.comandas_arquivadas WHERE id = 'p-a3'),
  '13. o arquivo da cancelada continua o mesmo');
SELECT teste.conferir((SELECT count(*) = 1 FROM public.comandas_arquivadas
                        WHERE id LIKE 'p-a3:%' AND dados ->> 'id' = 'p-a3' AND dados ->> 'status' = 'open'
                          AND comanda = '30' AND dados -> 'items' -> 0 ->> 'name' = 'Café'
                          AND tenant_id = :A AND cancelada_em IS NULL),
  '13. a comanda que saiu com o id da cancelada ganha cópia própria, com o id seguido de um sufixo');

-- Outro estabelecimento com o mesmo id: cópia própria, no estabelecimento dele.
SELECT teste.como_funcionario98('caixa', :B, 'c9800000-0000-0000-0000-000000000011'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa98($$INSERT INTO public.pending (id, comanda, items, status, total, tenant_id)
    VALUES ('p-a3', '31', '[{"uid":"nb1","name":"Suco B","price":7,"qty":1}]', 'open', 7, 'bbbbbbbb-0000-0000-0000-000000000002')$$) IS NULL
  AND teste.linhas98($$DELETE FROM public.pending WHERE id = 'p-a3'$$) = 1,
  '13. a caixa da loja B insere e apaga uma comanda com o mesmo id');
SELECT teste.conferir((SELECT count(*) = 1 FROM public.comandas_arquivadas WHERE dados ->> 'id' = 'p-a3'),
  '13. e lê a cópia dela, só ela');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1 FROM public.comandas_arquivadas
                        WHERE id LIKE 'p-a3:%' AND comanda = '31' AND tenant_id = :B),
  '13. a cópia da loja B fica na loja B');
SELECT teste.como_funcionario98('caixa', :A, 'c9800000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) = 2 FROM public.comandas_arquivadas WHERE dados ->> 'id' = 'p-a3'),
  '13. e a caixa da loja A continua lendo só as duas dela');

-- Comanda nova com o id da cancelada, cancelada pela função: o motivo e quem
-- autorizou vão para a cópia dela, e o arquivo da primeira não muda.
SELECT teste.conferir(teste.recusa98($$INSERT INTO public.pending (id, comanda, items, status, total, tenant_id)
    VALUES ('p-a3', '32', '[{"uid":"n2","name":"Água","price":5,"qty":1}]', 'open', 5, 'aaaaaaaa-0000-0000-0000-000000000001')$$) IS NULL
  AND (teste.cancelar_comanda98('p-a3', 'pediu errado', 'senha-da-ana')::jsonb ->> 'autorizado_por') = 'Ana Admin',
  '13. outra comanda com o id da cancelada é cancelada pela função');
RESET ROLE;
SELECT teste.conferir((SELECT motivo_cancelamento = 'mesa desistiu' AND autorizada_por = 'Gil Gerente'
                         FROM public.comandas_arquivadas WHERE id = 'p-a3'),
  '13. o cancelamento novo não reescreve o arquivo da primeira cancelada');
SELECT teste.conferir((SELECT count(*) = 1 FROM public.comandas_arquivadas
                        WHERE id LIKE 'p-a3:%' AND comanda = '32' AND dados ->> 'status' = 'cancelada'
                          AND motivo_cancelamento = 'pediu errado' AND cancelada_por = 'Carla do Caixa'
                          AND autorizada_por = 'Ana Admin' AND cancelada_em IS NOT NULL),
  '13. a cópia da comanda nova guarda o motivo, quem cancelou e quem autorizou');

-- Arquivo de comanda cancelada pelo app de antes (status 'cancelada', sem
-- quem autorizou): o cancelamento de outra comanda com o mesmo id não o
-- preenche com dados que não são dele.
INSERT INTO public.comandas_arquivadas (id, comanda, total, dados, tenant_id)
VALUES ('p-velha', '40', 0, '{"id":"p-velha","comanda":"40","status":"cancelada","items":[]}', :A);
SELECT teste.como_funcionario98('caixa', :A, 'c9800000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa98($$INSERT INTO public.pending (id, comanda, items, status, total, tenant_id)
    VALUES ('p-velha', '41', '[{"uid":"n3","name":"Pão","price":3,"qty":1}]', 'open', 3, 'aaaaaaaa-0000-0000-0000-000000000001')$$) IS NULL
  AND (teste.cancelar_comanda98('p-velha', 'saiu sem pedir', 'senha-do-gil')::jsonb ->> 'cancelada')::boolean,
  '13. a comanda com o id de uma cancelada pelo app de antes é cancelada pela função');
RESET ROLE;
SELECT teste.conferir((SELECT motivo_cancelamento IS NULL AND autorizada_por IS NULL AND comanda = '40'
                         FROM public.comandas_arquivadas WHERE id = 'p-velha'),
  '13. o arquivo de antes continua sem quem autorizou');
SELECT teste.conferir((SELECT count(*) = 1 FROM public.comandas_arquivadas
                        WHERE id LIKE 'p-velha:%' AND comanda = '41'
                          AND motivo_cancelamento = 'saiu sem pedir' AND autorizada_por = 'Gil Gerente'),
  '13. e o cancelamento novo fica na cópia da comanda nova');

-- Outro estabelecimento apagando comanda com o id de um arquivo aberto da loja
-- A: a loja A continua com o arquivo dela, e a loja B com o seu.
SELECT teste.como_funcionario98('caixa', :A, 'c9800000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas98($$DELETE FROM public.pending WHERE id = 'p-a1'$$) = 1,
  '13. a p-a1 sai das abertas, com cópia');
RESET ROLE;
SELECT teste.como_funcionario98('caixa', :B, 'c9800000-0000-0000-0000-000000000011'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa98($$INSERT INTO public.pending (id, comanda, items, status, total, tenant_id)
    VALUES ('p-a1', '33', '[]', 'open', 0, 'bbbbbbbb-0000-0000-0000-000000000002')$$) IS NULL
  AND teste.linhas98($$DELETE FROM public.pending WHERE id = 'p-a1'$$) = 1,
  '13. a caixa da loja B insere e apaga uma comanda com o id da p-a1');
RESET ROLE;
SELECT teste.conferir((SELECT comanda = '1' AND tenant_id = :A AND dados -> 'items' -> 0 ->> 'name' = 'Cerveja'
                         FROM public.comandas_arquivadas WHERE id = 'p-a1'),
  '13. o arquivo da p-a1 continua o da loja A');
SELECT teste.conferir((SELECT count(*) = 1 FROM public.comandas_arquivadas WHERE id LIKE 'p-a1:%' AND comanda = '33' AND tenant_id = :B),
  '13. e a comanda da loja B ganha cópia própria');
ROLLBACK;

-- 14. Ajuste 1 da revisão. Comanda aberta antes da publicação com o
-- cancelamento parcial do app de antes, em que o pedaço cancelado ficou com o
-- MESMO uid da linha ativa: depois de um cancelamento pela função nessa linha,
-- o lançamento com a lista velha (fila, outro aparelho, Ponte) passa e não
-- desfaz nada.
BEGIN;
SELECT teste.funcionarios98();
INSERT INTO public.pending (id, comanda, items, status, total, garcom, tenant_id) VALUES
  ('p-a6', '6', '[{"uid":"v6","name":"Cerveja","price":16.1,"qty":2},{"uid":"v6","name":"Cerveja","price":16.1,"qty":1,"cancelado":true,"motivoCancelamento":"antigo","canceladoPor":"Gil Gerente"}]',
   'open', 32.2, 'Gabi', :A),
  ('p-a5', '5', '[{"uid":"v5","name":"Cerveja","price":16.1,"qty":2},{"uid":"v5","name":"Cerveja","price":16.1,"qty":1,"cancelado":true,"motivoCancelamento":"antigo","canceladoPor":"Gil Gerente"}]',
   'open', 32.2, 'Gabi', :A);
SELECT teste.como_funcionario98('caixa', :A, 'c9800000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((teste.cancelar_itens98('p-a6', '[{"uid":"v6","qty":1}]', 'quebrou', 'senha-do-gil')::jsonb ->> 'cancelado')::boolean,
  '14. a função cancela uma das duas cervejas ativas pelo uid repetido');
SELECT teste.conferir((teste.cancelar_itens98('p-a5', '[{"uid":"v5","qty":2}]', 'quebrou', 'senha-do-gil')::jsonb ->> 'cancelado')::boolean,
  '14. e, na outra comanda, as duas');
RESET ROLE;
SELECT teste.como_funcionario98('garcom', :A, 'c9800000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa98($$SELECT public.gravar_itens_comanda('p-a6',
    '[{"uid":"v6","name":"Cerveja","price":16.1,"qty":2},{"uid":"v6","name":"Cerveja","price":16.1,"qty":1,"cancelado":true,"motivoCancelamento":"antigo","canceladoPor":"Gil Gerente"},{"uid":"v9","name":"Café","price":5,"qty":1}]',
    ARRAY['v6'], 37.2)$$) IS NULL,
  '14. o café lançado com a lista velha passa, depois do cancelamento parcial (o caso da revisão)');
SELECT teste.conferir(teste.recusa98($$SELECT public.gravar_itens_comanda('p-a5',
    '[{"uid":"v5","name":"Cerveja","price":16.1,"qty":2},{"uid":"v5","name":"Cerveja","price":16.1,"qty":1,"cancelado":true,"motivoCancelamento":"antigo","canceladoPor":"Gil Gerente"},{"uid":"v8","name":"Café","price":5,"qty":1}]',
    ARRAY['v5'], 37.2)$$) IS NULL,
  '14. e depois do cancelamento da linha inteira');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) FILTER (WHERE NOT public.item_da_comanda_cancelado(e) AND e ->> 'name' = 'Cerveja') = 1
                          AND sum(CASE WHEN NOT public.item_da_comanda_cancelado(e) AND e ->> 'name' = 'Cerveja' THEN (e ->> 'qty')::numeric END) = 1
                          AND count(*) FILTER (WHERE e ->> 'motivoCancelamento' = 'antigo') = 1
                          AND count(*) FILTER (WHERE e ->> 'motivoCancelamento' = 'quebrou' AND e ->> 'canceladoDe' = 'v6') = 1
                          AND count(*) FILTER (WHERE e ->> 'name' = 'Café') = 1
                          AND max(p.total) = 21.1
                         FROM public.pending p, jsonb_array_elements(p.items) e WHERE p.id = 'p-a6'),
  '14. a p-a6 fica com uma cerveja ativa, os dois cancelamentos e o café, e o total é 21,10');
SELECT teste.conferir((SELECT count(*) FILTER (WHERE NOT public.item_da_comanda_cancelado(e) AND e ->> 'name' = 'Cerveja') = 0
                          AND count(*) FILTER (WHERE e ->> 'motivoCancelamento' = 'antigo') = 1
                          AND count(*) FILTER (WHERE e ->> 'motivoCancelamento' = 'quebrou' AND (e ->> 'qty')::numeric = 2) = 1
                          AND count(*) FILTER (WHERE e ->> 'name' = 'Café') = 1
                          AND max(p.total) = 5
                         FROM public.pending p, jsonb_array_elements(p.items) e WHERE p.id = 'p-a5'),
  '14. a p-a5 fica sem cerveja ativa, com os dois cancelamentos e o café, e o total é 5,00');
ROLLBACK;

-- 15. Ajuste 2 da revisão. A transferência do app de antes levava a linha com
-- o uid da origem: uma cerveja transferida, cancelada no destino, e outra
-- transferida depois deixavam no destino a cerveja cancelada e, depois dela, a
-- ativa com o MESMO uid. A função achava o uid na cancelada e devolvia GMC03 a
-- cada tentativa. A busca pelo uid olha só as linhas ativas, e as comandas já
-- gravadas assim voltam a cancelar.
-- A resposta da função cancelou? A recusa ('GMC03 ...') vira falso, sem
-- derrubar o script, para cada conferência cair com o próprio nome.
CREATE OR REPLACE FUNCTION teste.cancelou98(p_resposta text) RETURNS boolean LANGUAGE sql AS $$
  SELECT CASE WHEN p_resposta LIKE '{%' THEN COALESCE((p_resposta::jsonb ->> 'cancelado')::boolean, false) ELSE false END;
$$;
GRANT EXECUTE ON FUNCTION teste.cancelou98(text) TO anon, authenticated;
BEGIN;
SELECT teste.funcionarios98();
SELECT teste.como_funcionario98('caixa', :A, 'c9800000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa98($$INSERT INTO public.pending (id, comanda, items, status, total, tenant_id)
    VALUES ('p-a7', '7', '[{"uid":"w7","name":"Cerveja","price":16.1,"qty":1}]', 'open', 16.1, 'aaaaaaaa-0000-0000-0000-000000000001')$$) IS NULL
  AND teste.cancelou98(teste.cancelar_itens98('p-a7', '[{"uid":"w7","qty":1}]', 'quebrou', 'senha-do-gil')),
  '15. a cerveja que chegou pela transferência é cancelada na comanda de destino');
SELECT teste.conferir(teste.recusa98($$SELECT public.gravar_itens_comanda('p-a7',
    (SELECT items FROM public.pending WHERE id = 'p-a7') || '[{"uid":"w7","name":"Cerveja","price":16.1,"qty":2}]'::jsonb,
    ARRAY['w7'], 32.2)$$) IS NULL,
  '15. a segunda transferência do app de antes, com o mesmo uid, passa');
SELECT teste.conferir((SELECT jsonb_array_length(items) = 2 AND items -> 0 ->> 'uid' = 'w7' AND items -> 1 ->> 'uid' = 'w7'
                          AND public.item_da_comanda_cancelado(items -> 0) AND NOT public.item_da_comanda_cancelado(items -> 1)
                         FROM public.pending WHERE id = 'p-a7'),
  '15. a comanda fica com a cerveja cancelada e, depois dela, a ativa com o mesmo uid (o estado da revisão)');
SELECT teste.conferir(teste.cancelou98(teste.cancelar_itens98('p-a7', '[{"uid":"w7","qty":1}]', 'derrubou', 'senha-do-gil')),
  '15. a função cancela uma das duas cervejas ativas, na linha depois da cancelada (o caso da revisão)');
RESET ROLE;
SELECT teste.como_funcionario98('garcom', :A, 'c9800000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa98($$SELECT public.gravar_itens_comanda('p-a7',
    jsonb_build_array((SELECT items -> 0 FROM public.pending WHERE id = 'p-a7'),
                      '{"uid":"w7","name":"Cerveja","price":16.1,"qty":2}'::jsonb,
                      '{"uid":"w9","name":"Café","price":5,"qty":1}'::jsonb),
    ARRAY['w7'], 37.2)$$) IS NULL,
  '15. o café lançado com a lista velha passa e não desfaz o cancelamento');
SELECT teste.conferir(teste.cancelou98(teste.cancelar_itens98('p-a7', '[{"uid":"w7","qty":1}]', 'acabou', 'senha-do-gil')),
  '15. e o garçom cancela pela função a cerveja que restou, a linha inteira');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) FILTER (WHERE NOT public.item_da_comanda_cancelado(e) AND e ->> 'name' = 'Cerveja') = 0
                          AND count(*) FILTER (WHERE e ->> 'motivoCancelamento' = 'quebrou') = 1
                          AND count(*) FILTER (WHERE e ->> 'motivoCancelamento' = 'derrubou' AND e ->> 'canceladoDe' = 'w7') = 1
                          AND count(*) FILTER (WHERE e ->> 'motivoCancelamento' = 'acabou' AND e ->> 'uid' = 'w7'
                                                 AND e ->> 'autorizadoPor' = 'Gil Gerente' AND e ->> 'canceladoPor' = 'Gabi Garçom') = 1
                          AND count(*) FILTER (WHERE e ->> 'name' = 'Café' AND NOT public.item_da_comanda_cancelado(e)) = 1
                          AND max(p.total) = 5
                         FROM public.pending p, jsonb_array_elements(p.items) e WHERE p.id = 'p-a7'),
  '15. a comanda fica com as três cervejas canceladas, cada uma com o seu motivo, o café ativo e o total de 5,00');
ROLLBACK;

-- 16. Ajuste 2 da revisão. Fechada a comanda, quem autorizou o item cancelado
-- só fica no arquivo dela (a venda não tem a coluna). Outra comanda com o mesmo
-- id, inserida e apagada, não troca esse arquivo pelo dela: ganha cópia
-- própria. A comanda sem item cancelado continua com a regra da 20261217 (vale
-- o último estado).
BEGIN;
SELECT teste.funcionarios98();
SELECT teste.comandas98();
SELECT teste.como_funcionario98('garcom', :A, 'c9800000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.cancelou98(teste.cancelar_itens98('p-a1', '[{"uid":"u2","qty":1}]', 'caiu no chão', 'senha-do-gil'))
  AND teste.recusa98($$DELETE FROM public.pending WHERE id = 'p-a1'$$) LIKE 'GMC09 %',
  '16. o garçom cancela a Batata com a senha do Gil, e não apaga a comanda, que ainda tem a Cerveja (20270521)');
RESET ROLE;
-- Quem fecha a comanda é o caixa.
SELECT teste.como_funcionario98('caixa', :A, 'c9800000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas98($$DELETE FROM public.pending WHERE id = 'p-a1'$$) = 1, '16. fechada pelo caixa, a comanda sai das abertas');
RESET ROLE;
SELECT teste.como_funcionario98('garcom', :A, 'c9800000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa98($$INSERT INTO public.pending (id, comanda, items, status, total, tenant_id)
    VALUES ('p-a1', '1', '[]', 'open', 0, 'aaaaaaaa-0000-0000-0000-000000000001')$$) IS NULL
  AND teste.linhas98($$DELETE FROM public.pending WHERE id = 'p-a1'$$) = 1,
  '16. o garçom insere e apaga uma comanda vazia com o mesmo id (o caminho da revisão)');
RESET ROLE;
SELECT teste.conferir((SELECT dados -> 'items' -> 1 ->> 'name' = 'Batata' AND public.item_da_comanda_cancelado(dados -> 'items' -> 1)
                          AND dados -> 'items' -> 1 ->> 'autorizadoPor' = 'Gil Gerente'
                         FROM public.comandas_arquivadas WHERE id = 'p-a1'),
  '16. o arquivo da comanda continua com a Batata cancelada e quem autorizou');
SELECT teste.conferir((SELECT count(*) = 1 FROM public.comandas_arquivadas
                        WHERE id LIKE 'p-a1:%' AND tenant_id = :A AND dados -> 'items' = '[]'::jsonb),
  '16. a comanda vazia que saiu com o mesmo id ganha cópia própria');
SELECT teste.como_funcionario98('caixa', :A, 'c9800000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas98($$DELETE FROM public.pending WHERE id = 'p-a3'$$) = 1
  AND teste.recusa98($$INSERT INTO public.pending (id, comanda, items, status, total, tenant_id)
    VALUES ('p-a3', '3', '[{"uid":"n4","name":"Café","price":5,"qty":1}]', 'open', 5, 'aaaaaaaa-0000-0000-0000-000000000001')$$) IS NULL
  AND teste.linhas98($$DELETE FROM public.pending WHERE id = 'p-a3'$$) = 1,
  '16. a comanda sem item cancelado sai, volta com o mesmo id e sai de novo');
RESET ROLE;
SELECT teste.conferir((SELECT dados -> 'items' -> 0 ->> 'name' = 'Café' FROM public.comandas_arquivadas WHERE id = 'p-a3')
                      AND NOT EXISTS (SELECT 1 FROM public.comandas_arquivadas WHERE id LIKE 'p-a3:%'),
  '16. e o arquivo dela fica com o último estado, sem cópia própria (a regra da 20261217)');
ROLLBACK;

-- 17. TD035 completo (pedido do dono, 2026-12-18): cancelar venda fechada
-- confere a senha pela autorizador_pela_senha e grava o dono dela em
-- vendas.cancelamento_autorizado_por. Gil e Guto têm a mesma senha: vale o
-- Gil, cadastrado primeiro. O usuário comum não escreve a coluna direto, e as
-- tentativas erradas somam no mesmo limite das janelas da comanda.
CREATE OR REPLACE FUNCTION teste.cancelar_venda98(p_venda text, p_motivo text, p_senha text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.cancelar_venda_fechada(p_venda, p_motivo, p_senha)::text;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
GRANT EXECUTE ON FUNCTION teste.cancelar_venda98(text, text, text) TO anon, authenticated;
BEGIN;
SELECT teste.funcionarios98();
SELECT teste.comandas98();
INSERT INTO public.vendas (id, total, tenant_id) VALUES
  ('v-a17', 20, :A), ('v-a18', 30, :A), ('v-a19', 40, :A);
SELECT teste.como_funcionario98('caixa', :A, 'c9800000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.cancelar_venda98('v-a17', 'cliente desistiu', 'senha-do-gil')::jsonb
  = '{"cancelada": true, "lancamentos_cancelados": 0, "autorizado_por": "Gil Gerente"}'::jsonb,
  '17. a caixa cancela a venda com a senha do Gil, e a função devolve quem autorizou');
SELECT teste.conferir(teste.recusa98($$UPDATE public.vendas SET cancelamento_autorizado_por = 'Guto Gerente' WHERE id = 'v-a17'$$)
    LIKE '42501 O cancelamento da venda só é feito na janela de cancelar venda, com a senha de gerente ou admin.%',
  '17. a caixa, direto na tabela, não troca quem autorizou');
SELECT teste.conferir(teste.recusa98($$UPDATE public.vendas SET cancelamento_autorizado_por = 'Gil Gerente' WHERE id = 'v-a18'$$)
    LIKE '42501 O cancelamento da venda só é feito na janela de cancelar venda, com a senha de gerente ou admin.%',
  '17. nem escreve quem autorizou numa venda que não foi cancelada');
SELECT teste.conferir(teste.recusa98($$INSERT INTO public.vendas (id, subtotal, total, tenant_id, cancelamento_autorizado_por)
    VALUES ('v-a20', 10, 10, 'aaaaaaaa-0000-0000-0000-000000000001', 'Gil Gerente')$$)
    LIKE '42501 Venda nova não entra cancelada.%',
  '17. nem grava venda nova já com quem autorizou');
SELECT teste.conferir(teste.cancelar_venda98('v-a18', 'cliente desistiu', 'senha-do-beto')::jsonb ->> 'recusa' = 'senha_incorreta',
  '17. a senha do gerente de outro estabelecimento não autoriza');
RESET ROLE;
SELECT teste.conferir((SELECT cancelada AND cancelamento_autorizado_por = 'Gil Gerente' AND cancelada_por = 'Carla do Caixa'
                              AND motivo_cancelamento = 'cliente desistiu'
                         FROM public.vendas WHERE id = 'v-a17'),
  '17. a venda guarda quem cancelou (a caixa logada) e quem autorizou (o dono da senha)');
SELECT teste.conferir((SELECT NOT cancelada AND cancelamento_autorizado_por IS NULL FROM public.vendas WHERE id = 'v-a18')
                      AND NOT EXISTS (SELECT 1 FROM public.vendas WHERE id = 'v-a20'),
  '17. nenhuma tentativa direta mudou ou criou venda');
SELECT teste.conferir((SELECT falhas = 1 FROM public.senha_admin_tentativas WHERE auth_id = 'c9800000-0000-0000-0000-00000000000a'),
  '17. a senha recusada ficou contada');
SELECT teste.como_funcionario98('gerente', :A, 'c9800000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.cancelar_venda98('v-a19', 'pedido do dono', 'senha-da-ana')::jsonb ->> 'autorizado_por' = 'Ana Admin',
  '17. o Gil logado cancela com a senha da Ana, e quem autorizou é a Ana');
RESET ROLE;
SELECT teste.conferir((SELECT cancelada_por = 'Gil Gerente' AND cancelamento_autorizado_por = 'Ana Admin' FROM public.vendas WHERE id = 'v-a19'),
  '17. e a venda guarda o Gil como quem cancelou e a Ana como quem autorizou');
SELECT teste.como_funcionario98('caixa', :A, 'c9800000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.cancelar_itens98('p-a1', '[{"uid":"u2","qty":1}]', 'caiu', 'errada-1') LIKE '%senha_incorreta%'
  AND teste.cancelar_itens98('p-a1', '[{"uid":"u2","qty":1}]', 'caiu', 'errada-2') LIKE '%senha_incorreta%'
  AND teste.cancelar_comanda98('p-a1', 'desistiu', 'errada-3') LIKE '%senha_incorreta%'
  AND teste.cancelar_venda98('v-a18', 'desistiu', 'errada-4')::jsonb ->> 'recusa' = 'senha_incorreta',
  '17. mais quatro senhas erradas, entre item, comanda e venda');
SELECT teste.conferir(teste.cancelar_venda98('v-a18', 'desistiu', 'senha-do-gil') = 'P0001 Muitas tentativas de senha. Aguarde um minuto e tente novamente.',
  '17. na sexta, nem a senha certa cancela a venda: o limite é um só para as três janelas');
RESET ROLE;
SELECT teste.conferir((SELECT NOT cancelada FROM public.vendas WHERE id = 'v-a18'), '17. e a venda continua valendo');
ROLLBACK;
