-- Cenários da 20270312 (rodada 252): o garçom avisa o caixa, pelo celular, de
-- que a mesa pediu a conta.
--
-- O DEFEITO: o garçom andava até o caixa para avisar, e nenhuma tela dizia quais
-- mesas estavam esperando.
--
-- O que se confere aqui:
--   1. garçom, caixa, gerente e admin pedem; fica quem pediu, a hora e o que
--      estava na comanda; a comanda não muda;
--   2. a permissão é a efetiva (Palm ou Frente de Caixa), a do funcionário por
--      cima da do cargo; desligado, sem cadastro, de outra loja, cargo
--      desconhecido, loja bloqueada e visitante são recusados;
--   3. ninguém grava, reescreve nem apaga direto na tabela;
--   4. um pedido aberto por comanda; cancelar, pedir de novo e Conta entregue; o
--      aparelho com a tela atrasada não encerra o pedido novo;
--   5. pagar, cancelar e juntar tiram a comanda de pending sem passar por nada
--      daqui, o pedido deixa de aparecer, e o próximo pedido fecha o que sobrou;
--   6. comanda vazia, só com item cancelado, do delivery, fechada e inexistente;
--      item antigo sem uid e lista com lixo;
--   7. um estabelecimento não pede, não encerra nem lê o do outro;
--   8. o tempo real: a tabela está no gatilho e na publicação, e visitante de
--      fora lê sem erro e não vê nada.
-- A 20270312 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como_funcionario142(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa142(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- O que a tela mostra: os pedidos abertos cuja comanda ainda está aberta.
CREATE OR REPLACE FUNCTION teste.na_tela142() RETURNS text[] LANGUAGE sql AS $$
  SELECT coalesce(array_agg(p.comanda_id ORDER BY p.comanda_id), '{}')
    FROM public.pedidos_de_conta p
    JOIN public.pending c ON c.id = p.comanda_id
   WHERE p.encerrado_em IS NULL;
$$;
GRANT EXECUTE ON FUNCTION teste.como_funcionario142(text, uuid, uuid), teste.recusa142(text), teste.na_tela142() TO anon, authenticated;

-- Loja A: Gabi (garçom), Caio (caixa), Gil (gerente, senha gil142), Ana (admin),
-- Zeca (garçom desligado). Loja B: Beto (gerente). O login c142...0f não tem
-- cadastro. Comandas da A: 7 (dois itens e um cancelado), 8 e 9 (um item), V
-- (vazia), X (só item cancelado), F (fechada), D (do delivery), L (item sem uid
-- e lixo na lista). Da B: c142-b.
CREATE OR REPLACE FUNCTION teste.loja142() RETURNS void LANGUAGE sql AS $$
  -- Todas as senhas em hash de verdade: conforme o plano da consulta, a conferência
  -- da senha passa por linhas que não são da gerência, e texto solto dá "invalid salt".
  INSERT INTO auth.users (id, email, encrypted_password) VALUES
    ('c1420000-0000-0000-0000-000000000001', 'gabi142@teste.local', extensions.crypt('gabi142', extensions.gen_salt('bf', 4))),
    ('c1420000-0000-0000-0000-000000000002', 'caio142@teste.local', extensions.crypt('caio142', extensions.gen_salt('bf', 4))),
    ('c1420000-0000-0000-0000-000000000003', 'gil142@teste.local', extensions.crypt('gil142', extensions.gen_salt('bf', 4))),
    ('c1420000-0000-0000-0000-000000000004', 'ana142@teste.local', extensions.crypt('ana142', extensions.gen_salt('bf', 4))),
    ('c1420000-0000-0000-0000-000000000005', 'zeca142@teste.local', extensions.crypt('zeca142', extensions.gen_salt('bf', 4))),
    ('c1420000-0000-0000-0000-000000000006', 'beto142@teste.local', extensions.crypt('beto142', extensions.gen_salt('bf', 4)));
  INSERT INTO public.users (id, auth_id, name, username, role, active, tenant_id) VALUES
    (14201, 'c1420000-0000-0000-0000-000000000001', 'Gabi', 'gabi142', 'garcom',  true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (14202, 'c1420000-0000-0000-0000-000000000002', 'Caio', 'caio142', 'caixa',   true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (14203, 'c1420000-0000-0000-0000-000000000003', 'Gil',  'gil142',  'gerente', true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (14204, 'c1420000-0000-0000-0000-000000000004', '',     'ana142',  'admin',   true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (14205, 'c1420000-0000-0000-0000-000000000005', 'Zeca', 'zeca142', 'garcom',  false, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (14206, 'c1420000-0000-0000-0000-000000000006', 'Beto', 'beto142', 'gerente', true,  'bbbbbbbb-0000-0000-0000-000000000002');
  INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'ativo', current_date + 20, 3),
         ('bbbbbbbb-0000-0000-0000-000000000002', 'ativo', current_date + 20, 3)
  ON CONFLICT (tenant_id) DO UPDATE SET status = 'ativo', data_vencimento = current_date + 20, isento_ate = NULL;
  DELETE FROM public.role_permissions WHERE tenant_id IN ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002');
  DELETE FROM public.pending WHERE tenant_id IN ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002');
  INSERT INTO public.pending (id, comanda, mesa, items, status, total, garcom, created_by, tenant_id) VALUES
    ('c142-7', '7', '7', '[{"uid":"u1","name":"Chope","price":12,"qty":2},{"uid":"u2","name":"Porção","price":40,"qty":1},
                          {"uid":"u3","name":"Suco","price":9,"qty":1,"cancelado":true}]', 'open', 64, 'Gabi', 'gabi142', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('c142-8', '8', '8', '[{"uid":"u8","name":"Chope","price":12,"qty":1}]', 'open', 12, 'Gabi', 'gabi142', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('c142-9', '9', '9', '[{"uid":"u9","name":"Chope","price":12,"qty":1}]', 'open', 12, 'Gabi', 'gabi142', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('c142-v', '10', '', '[]', 'open', 0, 'Gabi', 'gabi142', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('c142-x', '11', '', '[{"uid":"ux","name":"Chope","price":12,"qty":1,"cancelado":true}]', 'open', 0, 'Gabi', 'gabi142', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('c142-f', '12', '', '[{"uid":"uf","name":"Chope","price":12,"qty":1}]', 'closed', 12, 'Gabi', 'gabi142', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('c142-d', 'Bia', '', '[{"uid":"ud","name":"Pizza","price":50,"qty":1}]', 'open', 50, NULL, 'delivery', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('c142-l', '13', '', '[{"name":"Antigo","price":10,"qty":1},"lixo",7,null,{"uid":"ul","name":"Novo","price":10,"qty":"dois"},{"uid":"um","name":"Sem quantidade","price":5}]',
       'open', 25, 'Gabi', 'gabi142', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('c142-b', '7', '7', '[{"uid":"ub","name":"Chope","price":12,"qty":1}]', 'open', 12, 'Beto', 'beto142', 'bbbbbbbb-0000-0000-0000-000000000002');
$$;

-- ── 1. Os quatro cargos pedem, e a comanda não muda ────────────────
BEGIN;
SELECT teste.loja142();
CREATE TEMP TABLE antes142 AS SELECT jsonb_agg(to_jsonb(c) ORDER BY c.id) AS comandas FROM public.pending c WHERE c.id LIKE 'c142-%';
CREATE TEMP TABLE r142 (etapa text, v jsonb);
GRANT ALL ON r142 TO authenticated;
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario142('garcom', :A, 'c1420000-0000-0000-0000-000000000001');
INSERT INTO r142 SELECT 'garcom', public.pedir_conta('c142-7');
SELECT teste.conferir((SELECT v ->> 'pedido_por' = 'Gabi' AND v ->> 'comanda_id' = 'c142-7' AND (v ->> 'pedido_em')::timestamptz = now()
                              AND v ->> 'encerrado_em' IS NULL AND (v ->> 'id') IS NOT NULL
                         FROM r142 WHERE etapa = 'garcom'),
  '1. a garçom pede a conta da mesa 7, e o pedido tem quem foi e a hora');
SELECT teste.conferir((SELECT v -> 'itens_no_pedido' = '{"u1": 2, "u2": 1}'::jsonb FROM r142 WHERE etapa = 'garcom'),
  '1. o pedido guarda o que estava ativo na comanda, sem o item cancelado');
SELECT teste.como_funcionario142('caixa', :A, 'c1420000-0000-0000-0000-000000000002');
SELECT teste.conferir(public.pedir_conta('c142-8') ->> 'pedido_por' = 'Caio', '1. o caixa pede');
SELECT teste.como_funcionario142('gerente', :A, 'c1420000-0000-0000-0000-000000000003');
SELECT teste.conferir(public.pedir_conta('c142-9') ->> 'pedido_por' = 'Gil', '1. o gerente pede');
SELECT teste.como_funcionario142('admin', :A, 'c1420000-0000-0000-0000-000000000004');
SELECT teste.conferir(public.pedir_conta('c142-l') ->> 'pedido_por' = 'ana142', '1. a admin pede; sem nome no cadastro, fica o usuário');
SELECT teste.como_funcionario142('garcom', :A, 'c1420000-0000-0000-0000-000000000001');
SELECT teste.conferir(teste.na_tela142() = ARRAY['c142-7', 'c142-8', 'c142-9', 'c142-l'], '1. os quatro pedidos estão na lista que as telas leem, em qualquer cargo');
RESET ROLE;
SELECT teste.conferir((SELECT comandas FROM antes142) = (SELECT jsonb_agg(to_jsonb(c) ORDER BY c.id) FROM public.pending c WHERE c.id LIKE 'c142-%'),
  '1. nenhuma comanda mudou, nem a hora da última mudança');
SELECT teste.conferir((SELECT bool_and(origem = 'equipe' AND pedido_por_id BETWEEN 14201 AND 14204) FROM public.pedidos_de_conta),
  '1. o pedido é da equipe e guarda o cadastro de quem pediu');
ROLLBACK;

-- ── 2. A permissão efetiva ─────────────────────────────────────────
BEGIN;
SELECT teste.loja142();
UPDATE public.users SET permissions = '{"palm": false}' WHERE id = 14201;
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario142('garcom', :A, 'c1420000-0000-0000-0000-000000000001');
SELECT teste.conferir(teste.recusa142('SELECT public.pedir_conta(''c142-7'')')
  = '42501 Seu usuário não tem permissão para tirar pedidos. O dono pode liberar em Configurações, Usuários.',
  '2. a garçom sem o Palm, e sem a Frente de Caixa, não pede');
RESET ROLE;
UPDATE public.users SET permissions = '{"palm": false, "pdv": true}' WHERE id = 14201;
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa142('SELECT public.pedir_conta(''c142-7'')') IS NULL, '2. a Frente de Caixa liberada para ela já basta');
RESET ROLE;
INSERT INTO public.role_permissions (tenant_id, role, permissions) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001', 'garcom', '{"palm": false}'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'caixa',  '{"palm": false, "pdv": false}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'gerente', '{"palm": false, "pdv": false}');
UPDATE public.users SET permissions = '{"palm": true}' WHERE id = 14201;
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa142('SELECT public.pedir_conta(''c142-8'')') IS NULL, '2. a permissão da funcionária vale por cima da do cargo');
SELECT teste.como_funcionario142('caixa', :A, 'c1420000-0000-0000-0000-000000000002');
SELECT teste.conferir(teste.recusa142('SELECT public.pedir_conta(''c142-9'')') LIKE '42501 Seu usuário não tem permissão para tirar pedidos.%',
  '2. o cargo caixa sem as duas permissões no estabelecimento não pede');
SELECT teste.como_funcionario142('gerente', :A, 'c1420000-0000-0000-0000-000000000003');
SELECT teste.conferir(teste.recusa142('SELECT public.pedir_conta(''c142-9'')') IS NULL, '2. o cargo gerente sem permissão em outra loja não pesa aqui');
SELECT teste.como_funcionario142('garcom', :A, 'c1420000-0000-0000-0000-000000000005');
SELECT teste.conferir(teste.recusa142('SELECT public.pedir_conta(''c142-7'')') = '42501 Seu usuário não pode pedir a conta.',
  '2. o funcionário desligado, com o token ainda valendo, não pede');
SELECT teste.como_funcionario142('gerente', :A, 'c1420000-0000-0000-0000-00000000000f');
SELECT teste.conferir(teste.recusa142('SELECT public.pedir_conta(''c142-7'')') LIKE '42501 Seu usuário não pode%', '2. login sem cadastro no estabelecimento não pede');
SELECT teste.como_funcionario142('gerente', :A, 'c1420000-0000-0000-0000-000000000006');
SELECT teste.conferir(teste.recusa142('SELECT public.pedir_conta(''c142-7'')') LIKE '42501 Seu usuário não pode%', '2. nem o gerente da B com o token dizendo loja A');
SELECT teste.como_funcionario142('plataforma', :A, 'c1420000-0000-0000-0000-000000000004');
SELECT teste.conferir(teste.recusa142('SELECT public.pedir_conta(''c142-7'')') LIKE '42501 Seu usuário não pode%', '2. cargo que não é do estabelecimento não pede');
SELECT set_config('request.jwt.claims', '{"role": "authenticated"}', true);
SELECT teste.conferir(teste.recusa142('SELECT public.pedir_conta(''c142-7'')') LIKE '42501 Seu usuário não pode%', '2. token sem estabelecimento não pede');
RESET ROLE;
-- A mensalidade: ninguém pede, e a lista some junto com as comandas.
UPDATE public.assinaturas SET status = 'bloqueado', data_vencimento = current_date - 60 WHERE tenant_id = :A;
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario142('admin', :A, 'c1420000-0000-0000-0000-000000000004');
SELECT teste.conferir(teste.recusa142('SELECT public.pedir_conta(''c142-7'')') = '42501 O estabelecimento está bloqueado pela mensalidade.',
  '2. com a mensalidade bloqueada ninguém pede, com a frase que o app reconhece');
SELECT teste.conferir((SELECT count(*) FROM public.pedidos_de_conta) = 0, '2. e a lista não aparece, como a das comandas');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa142('SELECT public.pedir_conta(''c142-7'')') LIKE '42501%'
  AND teste.recusa142('SELECT public.encerrar_pedido_de_conta(gen_random_uuid(), ''cancelado'')') LIKE '42501%'
  AND teste.recusa142('SELECT * FROM public.conta_quem_pede()') LIKE '42501%'
  AND teste.recusa142('SELECT * FROM public.pedidos_de_conta') LIKE '42501%',
  '2. visitante sem login não chama as funções nem lê a tabela');
RESET ROLE;
ROLLBACK;

-- ── 3. Ninguém grava direto, e os parâmetros ───────────────────────
BEGIN;
SELECT teste.loja142();
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario142('admin', :A, 'c1420000-0000-0000-0000-000000000004');
SELECT public.pedir_conta('c142-7');
SELECT teste.conferir(teste.recusa142($$INSERT INTO public.pedidos_de_conta (comanda_id, pedido_por) VALUES ('c142-8', 'Outra pessoa')$$) LIKE '42501%',
  '3. nem a admin escreve um pedido direto, com o nome de outra pessoa');
SELECT teste.conferir(teste.recusa142($$UPDATE public.pedidos_de_conta SET pedido_por = 'Outra pessoa'$$) LIKE '42501%'
  AND teste.recusa142('DELETE FROM public.pedidos_de_conta') LIKE '42501%',
  '3. nem reescreve ou apaga quem pediu');
SELECT teste.conferir(teste.recusa142('SELECT * FROM public.conta_quem_pede()') LIKE '42501%', '3. a conferência de quem pede não é chamada pelo app');
SELECT teste.conferir((SELECT bool_and(teste.recusa142(format('SELECT public.encerrar_pedido_de_conta(%L, %L)', p.id, d))
                                       = '22023 Escolha se a conta foi entregue ou se o pedido foi cancelado.')
                         FROM public.pedidos_de_conta p, unnest(ARRAY['comanda_fechada', 'pago', '', NULL]) d),
  '3. o app não escolhe outro desfecho, nem o de comanda fechada');
SELECT teste.conferir(teste.recusa142('SELECT public.encerrar_pedido_de_conta(NULL, ''cancelado'')') LIKE 'P0002 Este pedido de conta não foi encontrado.%'
  AND teste.recusa142('SELECT public.encerrar_pedido_de_conta(gen_random_uuid(), ''entregue'')') LIKE 'P0002 Este pedido de conta não foi encontrado.%',
  '3. pedido que não existe é recusado');
RESET ROLE;
ROLLBACK;

-- ── 4. Um aberto por comanda, cancelar, de novo e Conta entregue ───
-- A chamada e a conferência ficam em comandos separados: dentro do mesmo
-- comando a leitura não vê o que a função acabou de gravar.
BEGIN;
SELECT teste.loja142();
CREATE TEMP TABLE r142 (etapa text, v jsonb);
GRANT ALL ON r142 TO authenticated;
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario142('garcom', :A, 'c1420000-0000-0000-0000-000000000001');
INSERT INTO r142 SELECT 'gabi', public.pedir_conta('c142-7');
SELECT teste.como_funcionario142('gerente', :A, 'c1420000-0000-0000-0000-000000000003');
INSERT INTO r142 SELECT 'gil', public.pedir_conta('c142-7');
SELECT teste.conferir((SELECT v FROM r142 WHERE etapa = 'gil') = (SELECT v FROM r142 WHERE etapa = 'gabi')
  AND (SELECT count(*) FROM public.pedidos_de_conta WHERE comanda_id = 'c142-7') = 1,
  '4. o segundo celular recebe o pedido do primeiro, com quem pediu primeiro, e não nasce outro');
SELECT teste.como_funcionario142('garcom', :A, 'c1420000-0000-0000-0000-000000000001');
SELECT teste.conferir(teste.recusa142(format('SELECT public.encerrar_pedido_de_conta(%L, ''entregue'')', (SELECT v ->> 'id' FROM r142 WHERE etapa = 'gabi')))
  = '42501 Só quem tem a Frente de Caixa marca a conta como entregue.', '4. a garçom não marca a conta como entregue');
INSERT INTO r142 SELECT 'cancelou', public.encerrar_pedido_de_conta((SELECT (v ->> 'id')::uuid FROM r142 WHERE etapa = 'gabi'), 'cancelado');
SELECT teste.conferir((SELECT (v ->> 'encerrado_em')::timestamptz = now() FROM r142 WHERE etapa = 'cancelou')
  AND (SELECT desfecho = 'cancelado' AND encerrado_por = 'Gabi' AND encerrado_por_id = 14201 FROM public.pedidos_de_conta WHERE comanda_id = 'c142-7')
  AND teste.na_tela142() = '{}',
  '4. mas cancela o pedido, e fica quem cancelou');
INSERT INTO r142 SELECT 'de novo', public.pedir_conta('c142-7');
SELECT teste.conferir((SELECT v ->> 'id' FROM r142 WHERE etapa = 'de novo') <> (SELECT v ->> 'id' FROM r142 WHERE etapa = 'gabi')
  AND teste.na_tela142() = ARRAY['c142-7'], '4. pedir de novo abre um pedido novo');
SELECT teste.como_funcionario142('caixa', :A, 'c1420000-0000-0000-0000-000000000002');
INSERT INTO r142 SELECT 'atrasado', public.encerrar_pedido_de_conta((SELECT (v ->> 'id')::uuid FROM r142 WHERE etapa = 'gabi'), 'entregue');
SELECT teste.conferir((SELECT (v ->> 'encerrado_em') IS NOT NULL FROM r142 WHERE etapa = 'atrasado')
  AND teste.na_tela142() = ARRAY['c142-7']
  AND (SELECT count(*) FROM public.pedidos_de_conta WHERE desfecho = 'cancelado' AND encerrado_por = 'Gabi') = 1,
  '4. o caixa com a tela atrasada, tocando no pedido que já foi cancelado, não encerra o novo nem troca o histórico');
INSERT INTO r142 SELECT 'entregou', public.encerrar_pedido_de_conta((SELECT (v ->> 'id')::uuid FROM r142 WHERE etapa = 'de novo'), 'entregue');
SELECT teste.conferir(teste.na_tela142() = '{}'
  AND (SELECT count(*) FROM public.pedidos_de_conta WHERE comanda_id = 'c142-7' AND desfecho = 'entregue' AND encerrado_por = 'Caio') = 1
  AND EXISTS (SELECT 1 FROM public.pending WHERE id = 'c142-7'),
  '4. o caixa marca a conta como entregue, o destaque sai e a comanda continua aberta');
SELECT teste.conferir((SELECT jsonb_object_agg(etapa, v -> 'desfecho') FROM r142 WHERE etapa IN ('cancelou', 'de novo', 'atrasado', 'entregou'))
  = '{"cancelou": "cancelado", "de novo": null, "atrasado": "cancelado", "entregou": "entregue"}'::jsonb,
  '4. a resposta diz como o pedido terminou de verdade: o caixa atrasado lê que foi cancelado, e não entregue');
RESET ROLE;
-- Quem só tem o Palm, mesmo sendo caixa, não entrega; o garçom com a Frente de
-- Caixa liberada entrega.
UPDATE public.users SET permissions = '{"pdv": false}' WHERE id = 14202;
UPDATE public.users SET permissions = '{"pdv": true}' WHERE id = 14201;
SET LOCAL ROLE authenticated;
INSERT INTO r142 SELECT 'terceiro', public.pedir_conta('c142-7');
SELECT teste.conferir(teste.recusa142(format('SELECT public.encerrar_pedido_de_conta(%L, ''entregue'')', (SELECT v ->> 'id' FROM r142 WHERE etapa = 'terceiro')))
  LIKE '42501 Só quem tem a Frente de Caixa%', '4. o caixa sem a permissão Frente de Caixa pede, mas não entrega');
SELECT teste.como_funcionario142('garcom', :A, 'c1420000-0000-0000-0000-000000000001');
SELECT teste.conferir(teste.recusa142(format('SELECT public.encerrar_pedido_de_conta(%L, ''entregue'')', (SELECT v ->> 'id' FROM r142 WHERE etapa = 'terceiro'))) IS NULL,
  '4. e a garçom com ela liberada entrega');
RESET ROLE;
ROLLBACK;

-- ── 5. Fechar a comanda encerra o pedido, sem passar por aqui ──────
BEGIN;
SELECT teste.loja142();
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario142('garcom', :A, 'c1420000-0000-0000-0000-000000000001');
SELECT public.pedir_conta('c142-7');
SELECT public.pedir_conta('c142-8');
SELECT public.pedir_conta('c142-9');
RESET ROLE;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM pg_constraint WHERE contype = 'f' AND confrelid = 'public.pending'::regclass AND conrelid = 'public.pedidos_de_conta'::regclass)
  AND NOT EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_proc f ON f.oid = t.tgfoid
                   WHERE t.tgrelid = 'public.pending'::regclass AND NOT t.tgisinternal AND pg_get_functiondef(f.oid) ILIKE '%pedidos_de_conta%'),
  '5. nem chave estrangeira nem gatilho liga a saída da comanda ao pedido de conta');
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario142('caixa', :A, 'c1420000-0000-0000-0000-000000000002');
DELETE FROM public.pending WHERE id = 'c142-8'; -- paga: o app apaga a comanda depois da venda
SELECT teste.conferir(teste.na_tela142() = ARRAY['c142-7', 'c142-9'], '5. a comanda paga sai do destaque sozinha');
SELECT teste.conferir((public.cancelar_comanda('c142-9', 'Cliente desistiu', 'gil142') ->> 'cancelada')::boolean, '5. a comanda com pedido de conta é cancelada como sempre');
SELECT teste.conferir(teste.na_tela142() = ARRAY['c142-7'], '5. a comanda cancelada sai do destaque sozinha');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) FROM public.pedidos_de_conta WHERE encerrado_em IS NULL) = 3, '5. e nenhuma das duas saídas gravou nada nos pedidos');
-- A comanda que volta (a venda não saiu e o app refez a comanda) volta com o
-- pedido; o próximo pedido do estabelecimento fecha o que sobrou.
INSERT INTO public.pending (id, comanda, items, status, tenant_id) VALUES ('c142-8', '8', '[{"uid":"u8","name":"Chope","price":12,"qty":1}]', 'open', :A);
SELECT teste.conferir('c142-8' = ANY (teste.na_tela142()), '5. a comanda que volta com o mesmo id volta no destaque');
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario142('garcom', :A, 'c1420000-0000-0000-0000-000000000001');
SELECT public.pedir_conta('c142-l');
RESET ROLE;
SELECT teste.conferir((SELECT array_agg(comanda_id ORDER BY comanda_id) FROM public.pedidos_de_conta WHERE encerrado_em IS NULL) = ARRAY['c142-7', 'c142-8', 'c142-l']
  AND (SELECT desfecho = 'comanda_fechada' AND encerrado_por IS NULL FROM public.pedidos_de_conta WHERE comanda_id = 'c142-9'),
  '5. o próximo pedido fecha só o que ficou sem comanda, sem nome de ninguém');
ROLLBACK;

-- ── 6. As comandas que não têm conta a pedir ───────────────────────
BEGIN;
SELECT teste.loja142();
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario142('garcom', :A, 'c1420000-0000-0000-0000-000000000001');
SELECT teste.conferir(teste.recusa142('SELECT public.pedir_conta(''c142-v'')') = '22023 Esta comanda ainda não tem itens. Lance o pedido antes de pedir a conta.'
  AND teste.recusa142('SELECT public.pedir_conta(''c142-x'')') LIKE '22023 Esta comanda ainda não tem itens.%',
  '6. comanda vazia, ou só com item cancelado, é recusada');
SELECT teste.conferir(teste.recusa142('SELECT public.pedir_conta(''c142-d'')') = '22023 Pedido do delivery não tem conta para pedir.', '6. a comanda do delivery é recusada');
SELECT teste.conferir(teste.recusa142('SELECT public.pedir_conta(''c142-f'')') = 'P0002 Esta comanda não está mais aberta no caixa.'
  AND teste.recusa142('SELECT public.pedir_conta(''nao-existe-142'')') LIKE 'P0002 Esta comanda não está mais aberta%'
  AND teste.recusa142('SELECT public.pedir_conta(NULL)') LIKE 'P0002 Esta comanda não está mais aberta%',
  '6. a fechada, a que não existe e a vazia de nome respondem igual');
SELECT teste.conferir(public.pedir_conta('c142-l') -> 'itens_no_pedido' = '{"ul": "dois", "um": 1}'::jsonb,
  '6. item antigo sem uid, lixo na lista e quantidade que não é número não derrubam o pedido');
RESET ROLE;
UPDATE public.pending SET items = '{"a": 1}'::jsonb WHERE id = 'c142-8';
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa142('SELECT public.pedir_conta(''c142-8'')') LIKE '22023 Esta comanda ainda não tem itens.%', '6. itens que não são uma lista valem como vazia');
RESET ROLE;
ROLLBACK;

-- ── 7. Entre estabelecimentos ──────────────────────────────────────
BEGIN;
SELECT teste.loja142();
CREATE TEMP TABLE r142 (etapa text, v jsonb);
GRANT ALL ON r142 TO authenticated;
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario142('gerente', :B, 'c1420000-0000-0000-0000-000000000006');
SELECT teste.conferir(teste.recusa142('SELECT public.pedir_conta(''c142-7'')') = 'P0002 Esta comanda não está mais aberta no caixa.',
  '7. o gerente da B não pede a conta de uma comanda da A, nem descobre que ela existe');
SELECT teste.como_funcionario142('garcom', :A, 'c1420000-0000-0000-0000-000000000001');
INSERT INTO r142 SELECT 'a', public.pedir_conta('c142-7');
SELECT teste.como_funcionario142('gerente', :B, 'c1420000-0000-0000-0000-000000000006');
SELECT teste.conferir((SELECT count(*) FROM public.pedidos_de_conta) = 0, '7. a B não vê o pedido da A');
SELECT teste.conferir(teste.recusa142(format('SELECT public.encerrar_pedido_de_conta(%L, ''entregue'')', (SELECT v ->> 'id' FROM r142))) LIKE 'P0002 Este pedido de conta não foi encontrado.%',
  '7. nem encerra o pedido da A, sabendo o id');
SELECT teste.conferir(public.pedir_conta('c142-b') ->> 'pedido_por' = 'Beto', '7. e pede a conta da comanda dela');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) FROM public.pedidos_de_conta WHERE encerrado_em IS NULL AND tenant_id = :A) = 1, '7. o pedido da A continua aberto, e a faxina da B não o tocou');
ROLLBACK;

-- ── 8. Tempo real ──────────────────────────────────────────────────
BEGIN;
SELECT teste.loja142();
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario142('garcom', :A, 'c1420000-0000-0000-0000-000000000001');
SELECT public.pedir_conta('c142-7');
RESET ROLE;
SELECT teste.conferir(EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.pedidos_de_conta'::regclass AND tgname = 'gm_transmitir' AND NOT tgisinternal)
  AND EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'pedidos_de_conta'),
  '8. o pedido chega aos outros aparelhos nos dois modos do tempo real');
-- O tempo real confere a regra de leitura de cada aparelho conectado: ela pode
-- negar, nunca dar erro (20270104).
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"role": "authenticated", "app_metadata": {"gastro_role": "plataforma", "tenant_id": "null"}}', true);
SELECT teste.conferir((SELECT count(*) FROM public.pedidos_de_conta) = 0, '8. o Console da plataforma lê sem erro e não vê nada');
SELECT set_config('request.jwt.claims', '{"role": "authenticated", "app_metadata": {"gastro_role": "admin", "tenant_id": "abc"}}', true);
SELECT teste.conferir((SELECT count(*) FROM public.pedidos_de_conta) = 0, '8. token com lixo no estabelecimento lê sem erro e não vê nada');
SELECT set_config('request.jwt.claims', '{"role": "authenticated"}', true);
SELECT teste.conferir((SELECT count(*) FROM public.pedidos_de_conta) = 0, '8. token sem estabelecimento lê sem erro e não vê nada');
SELECT teste.como_funcionario142('caixa', :A, 'c1420000-0000-0000-0000-000000000002');
SELECT teste.conferir((SELECT count(*) FROM public.pedidos_de_conta) = 1, '8. quem é do estabelecimento lê o pedido, em qualquer cargo');
RESET ROLE;
ROLLBACK;
