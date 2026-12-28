-- Cenários da 20270320 (rodada 258, TD054): o número (id) de cada gravação do
-- app vem do banco.
--
-- O DEFEITO: operator_logs (o registro de atividades), products e users têm a
-- chave numérica de uma sequência que todos os estabelecimentos dividem, e o
-- banco aceitava o id que o navegador manda. Um login da loja B gravava ids
-- logo à frente da contagem, sem recusa, e a gravação seguinte da loja A falhava
-- com 23505 (chave repetida), nas três tabelas: some do registro quem cancelou
-- ou fez sangria (logAction é fire-and-forget), o cadastro de produto e de
-- funcionário falha, e a criação do primeiro usuário de um estabelecimento novo
-- também. Em products e users o mesmo se fazia trocando o id de uma linha
-- própria por UPDATE.
--
-- O que se confere aqui:
--   1. operator_logs: a loja B manda ids à frente da contagem e grava; o número
--      gravado é o da contagem; a gravação seguinte da loja A, do jeito do app,
--      não falha;
--   2. products: o mesmo, e o id de um produto que já existe (de outro
--      estabelecimento) não conta nada nem mexe no produto dele;
--   3. users: o mesmo, com a admin;
--   4. trocar o número de uma linha própria por UPDATE não muda o número, em
--      products e em users; a edição de sempre continua;
--   5. o servidor (service role e o dono do banco) grava o número que mandar,
--      como antes, e grava sem número também; a função do banco chamada pelo
--      app (como jarvas_importar_cardapio) recebe o número da contagem;
--   6. as tabelas que não estavam expostas continuam fechadas: fechamentos,
--      grupos_categoria, o UPDATE de operator_logs e de jarvas_eventos;
--   7. nenhuma tabela de public com número de sequência fica com o número na mão
--      do app, fora das que têm outra trava (o levantamento, conferido no
--      catálogo);
--   8. o gatilho roda com o login de quem grava, com o search_path fixo, e fica
--      fora do alcance de quem não precisa;
--   9. a migration aplica, aplica de novo, e para alto antes de criar os
--      gatilhos quando a sequência não pertence à coluna ou o app não pode
--      usá-la;
--  10. ids plantados antes da migration: a conferência da seção 7 do spec acha,
--      só lendo, e a correção da pendência do dono devolve a gravação.
-- A 20270320 aplicar duas vezes é conferido também no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como_funcionario150(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- Sem JWT: quem grava é o dono do banco (o SQL Editor, o pg_cron).
CREATE OR REPLACE FUNCTION teste.como_servidor150() RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', '', true);
$$;
-- O servidor das funções de borda (chave service role).
CREATE OR REPLACE FUNCTION teste.como_service_role150() RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
$$;
-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa150(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- Executa como quem chama e devolve quantas linhas o comando pegou.
CREATE OR REPLACE FUNCTION teste.linhas150(p_sql text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  v_linhas integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  RETURN v_linhas;
END $$;
GRANT EXECUTE ON FUNCTION teste.como_funcionario150(text, uuid, uuid), teste.como_servidor150(), teste.como_service_role150(),
  teste.recusa150(text), teste.linhas150(text) TO anon, authenticated, service_role;

-- Funcionários. Loja A: Caio (caixa), Gina (gerente) e Alice (admin). Loja B:
-- Bia (caixa), Beto (gerente) e Bruna (admin). Gravados pelo dono do banco,
-- com o número escolhido, como o servidor sempre pôde.
CREATE OR REPLACE FUNCTION teste.funcionarios150() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email, encrypted_password) VALUES
    ('c1500000-0000-0000-0000-00000000000a', 'caixa150@loja.test', extensions.crypt('senha-do-caio-150', extensions.gen_salt('bf'))),
    ('c1500000-0000-0000-0000-00000000000b', 'gerente150@loja.test', extensions.crypt('senha-da-gina-150', extensions.gen_salt('bf'))),
    ('c1500000-0000-0000-0000-00000000000c', 'admin150@loja.test', extensions.crypt('senha-da-alice-150', extensions.gen_salt('bf'))),
    ('c1500000-0000-0000-0000-00000000000d', 'caixab150@loja.test', extensions.crypt('senha-da-bia-150', extensions.gen_salt('bf'))),
    ('c1500000-0000-0000-0000-00000000000e', 'gerenteb150@loja.test', extensions.crypt('senha-do-beto-150', extensions.gen_salt('bf'))),
    ('c1500000-0000-0000-0000-00000000000f', 'adminb150@loja.test', extensions.crypt('senha-da-bruna-150', extensions.gen_salt('bf')));
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id) VALUES
    (15001, 'Caio do Caixa 150', 'caio150', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1500000-0000-0000-0000-00000000000a'),
    (15002, 'Gina Gerente 150', 'gina150', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1500000-0000-0000-0000-00000000000b'),
    (15003, 'Alice Admin 150', 'alice150', 'admin', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1500000-0000-0000-0000-00000000000c'),
    (15004, 'Bia do Caixa B 150', 'bia150', 'caixa', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1500000-0000-0000-0000-00000000000d'),
    (15005, 'Beto Gerente B 150', 'beto150', 'gerente', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1500000-0000-0000-0000-00000000000e'),
    (15006, 'Bruna Admin B 150', 'bruna150', 'admin', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1500000-0000-0000-0000-00000000000f');
$$;
GRANT EXECUTE ON FUNCTION teste.funcionarios150() TO anon, authenticated;

-- 1. operator_logs, o registro de atividades. O caixa da loja B manda três ids
-- logo à frente da contagem e um bem à frente; o caixa da loja A grava em
-- seguida como o app grava (logAction: operator_id, action_type e payload, sem
-- id).
BEGIN;
SELECT teste.funcionarios150();
SELECT nextval(pg_get_serial_sequence('public.operator_logs', 'id')) AS contagem150 \gset
SELECT teste.como_funcionario150('caixa', :B, 'c1500000-0000-0000-0000-00000000000d'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa150(format($$INSERT INTO public.operator_logs (id, operator_id, action_type, payload)
                                                SELECT %1$s + g, 'bia150', 'teste:plantar', '{"marca": "o1a-150"}'::jsonb FROM generate_series(1, 3) g
                                                UNION ALL SELECT %1$s + 1000, 'bia150', 'teste:plantar', '{"marca": "o1a-150"}'::jsonb$$,
                                              :contagem150)) IS NULL,
  '1. o caixa da loja B manda ids à frente da contagem e grava (o gatilho nunca recusa)');
RESET ROLE;
SELECT teste.como_funcionario150('caixa', :A, 'c1500000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa150($$INSERT INTO public.operator_logs (operator_id, action_type, payload)
                                         SELECT 'caio150', 'caixa:sangria', '{"marca": "o1b-150"}' FROM generate_series(1, 5)$$) IS NULL,
  '1. a gravação seguinte da loja A no registro de atividades, do jeito do app, não falha (o defeito)');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 5 AND bool_and(tenant_id = :A) FROM public.operator_logs WHERE payload ->> 'marca' = 'o1b-150'),
  '1. e os 5 registros da loja A entram, na loja A');
SELECT teste.conferir((SELECT count(*) = 4 AND bool_and(tenant_id = :B) AND max(id) <= (SELECT last_value FROM public.operator_logs_id_seq)
                         FROM public.operator_logs WHERE payload ->> 'marca' = 'o1a-150'),
  '1. os registros da loja B entram com o número da contagem, nenhum à frente dela');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.operator_logs WHERE id = :contagem150 + 1000),
  '1. e o id bem à frente que o navegador mandou não existe');
ROLLBACK;

-- 2. products. O gerente da loja B manda ids logo à frente da contagem e o id
-- de um produto da loja A; a gerente da loja A cadastra em seguida como o app
-- (criarProduto: insert sem id, devolvendo a linha).
BEGIN;
SELECT teste.funcionarios150();
SELECT nextval(pg_get_serial_sequence('public.products', 'id')) AS contagem150 \gset
SELECT teste.como_funcionario150('gerente', :B, 'c1500000-0000-0000-0000-00000000000e'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa150(format($$INSERT INTO public.products (id, name, price, category)
                                                SELECT %1$s + g, 'Plantado ' || g || ' 150', 1, 'Teste150' FROM generate_series(1, 3) g$$,
                                              :contagem150)) IS NULL,
  '2. o gerente da loja B manda ids à frente da contagem e grava (o gatilho nunca recusa)');
RESET ROLE;
SELECT teste.como_funcionario150('gerente', :A, 'c1500000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa150($$INSERT INTO public.products (name, price, category)
                                         VALUES ('X-Salada da loja A 150', 25, 'Lanches') RETURNING *$$) IS NULL,
  '2. o cadastro seguinte de produto na loja A, do jeito do app, não falha (o defeito)');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(tenant_id = :A) FROM public.products WHERE name = 'X-Salada da loja A 150'),
  '2. e o produto da loja A entra, na loja A');
SELECT teste.conferir((SELECT count(*) = 3 AND bool_and(tenant_id = :B) AND max(id) <= (SELECT last_value FROM public.products_id_seq)
                         FROM public.products WHERE name LIKE 'Plantado _ 150'),
  '2. os produtos da loja B entram com o número da contagem, nenhum à frente dela');
-- O id de um produto que existe, de outro estabelecimento: grava com outro número,
-- sem chave repetida que conte alguma coisa, e o produto da loja A não muda.
SELECT teste.como_funcionario150('gerente', :B, 'c1500000-0000-0000-0000-00000000000e'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa150($$INSERT INTO public.products (id, name, price, category) VALUES (101, 'Com o id da loja A 150', 1, 'Teste150')$$) IS NULL,
  '2. o gerente da loja B manda o id de um produto da loja A e grava: a chave repetida não conta nada');
RESET ROLE;
SELECT teste.conferir((SELECT id <> 101 AND tenant_id = :B FROM public.products WHERE name = 'Com o id da loja A 150')
                  AND (SELECT name = 'Hambúrguer A' AND tenant_id = :A FROM public.products WHERE id = 101),
  '2. o produto da loja B entra com outro número, e o produto 101 continua o da loja A');
ROLLBACK;

-- 3. users. A admin da loja B manda ids à frente da contagem; a admin da loja
-- A cadastra em seguida como o app (criarUsuario: insert sem id, só com as
-- colunas da lista permitida).
BEGIN;
SELECT teste.funcionarios150();
SELECT nextval(pg_get_serial_sequence('public.users', 'id')) AS contagem150 \gset
SELECT teste.como_funcionario150('admin', :B, 'c1500000-0000-0000-0000-00000000000f'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa150(format($$INSERT INTO public.users (id, name, username, role)
                                                SELECT %1$s + g, 'Plantada ' || g || ' 150', 'plantada150_' || g, 'caixa' FROM generate_series(1, 3) g$$,
                                              :contagem150)) IS NULL,
  '3. a admin da loja B manda ids à frente da contagem e grava (o gatilho nunca recusa)');
RESET ROLE;
SELECT teste.como_funcionario150('admin', :A, 'c1500000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa150($$INSERT INTO public.users (name, username, role, active, permissions)
                                         VALUES ('Davi Garçom 150', 'davi150', 'garcom', true, NULL) RETURNING id, name, username, role, active$$) IS NULL,
  '3. o cadastro seguinte de funcionário na loja A, do jeito do app, não falha (o defeito)');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(tenant_id = :A) FROM public.users WHERE username = 'davi150'),
  '3. e o funcionário da loja A entra, na loja A');
SELECT teste.conferir((SELECT count(*) = 3 AND bool_and(tenant_id = :B) AND max(id) <= (SELECT last_value FROM public.users_id_seq)
                         FROM public.users WHERE username LIKE 'plantada150\__'),
  '3. os funcionários da loja B entram com o número da contagem, nenhum à frente dela');
ROLLBACK;

-- 4. O mesmo por UPDATE. Gerente e admin editam produtos e funcionários do
-- próprio estabelecimento; trocando o id de uma linha própria para logo à
-- frente da contagem, travavam o próximo cadastro dos outros.
BEGIN;
SELECT teste.funcionarios150();
SELECT teste.como_funcionario150('gerente', :B, 'c1500000-0000-0000-0000-00000000000e'); SET LOCAL ROLE authenticated;
INSERT INTO public.products (name, price, category) VALUES ('Mudar o número 150', 1, 'Teste150');
RESET ROLE;
SELECT id AS mudar150, (SELECT last_value FROM public.products_id_seq) AS contagem150 FROM public.products WHERE name = 'Mudar o número 150' \gset
SELECT teste.como_funcionario150('gerente', :B, 'c1500000-0000-0000-0000-00000000000e'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa150(format($$UPDATE public.products SET id = %s WHERE id = %s$$, :contagem150 + 1, :mudar150)) IS NULL,
  '4. o gerente da loja B troca o número de um produto dele para logo à frente da contagem, sem recusa');
RESET ROLE;
SELECT teste.como_funcionario150('gerente', :A, 'c1500000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa150($$INSERT INTO public.products (name, price, category) VALUES ('Suco da loja A 150', 9, 'Bebidas') RETURNING *$$) IS NULL,
  '4. o cadastro seguinte de produto na loja A não falha (o defeito, por UPDATE)');
RESET ROLE;
SELECT teste.conferir((SELECT id = :mudar150 FROM public.products WHERE name = 'Mudar o número 150'),
  '4. o número do produto não mudou');
-- A edição de sempre continua, inclusive quando o objeto da tela leva o mesmo id.
SELECT teste.como_funcionario150('gerente', :B, 'c1500000-0000-0000-0000-00000000000e'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas150(format($$UPDATE public.products SET id = %1$s, price = 7, name = 'Mudar o número 150 editado' WHERE id = %1$s$$, :mudar150)) = 1,
  '4. a edição do produto continua, mesmo levando o próprio id');
RESET ROLE;
SELECT teste.conferir((SELECT price = 7 FROM public.products WHERE id = :mudar150 AND name = 'Mudar o número 150 editado'),
  '4. e grava o preço e o nome novos');
ROLLBACK;
-- users: a admin da loja B troca o número de um funcionário dela.
BEGIN;
SELECT teste.funcionarios150();
SELECT teste.como_funcionario150('admin', :B, 'c1500000-0000-0000-0000-00000000000f'); SET LOCAL ROLE authenticated;
INSERT INTO public.users (name, username, role) VALUES ('Mudar o número 150', 'mudar150', 'caixa');
RESET ROLE;
SELECT id AS mudaru150, (SELECT last_value FROM public.users_id_seq) AS contagemu150 FROM public.users WHERE username = 'mudar150' \gset
SELECT teste.como_funcionario150('admin', :B, 'c1500000-0000-0000-0000-00000000000f'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa150(format($$UPDATE public.users SET id = %s WHERE id = %s$$, :contagemu150 + 1, :mudaru150)) IS NULL,
  '4. a admin da loja B troca o número de um funcionário dela para logo à frente da contagem, sem recusa');
RESET ROLE;
SELECT teste.como_funcionario150('admin', :A, 'c1500000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa150($$INSERT INTO public.users (name, username, role, active) VALUES ('Eva Caixa 150', 'eva150', 'caixa', true)$$) IS NULL,
  '4. o cadastro seguinte de funcionário na loja A não falha (o defeito, por UPDATE)');
SELECT teste.conferir(teste.linhas150($$UPDATE public.users SET name = 'Eva do Caixa 150' WHERE username = 'eva150'$$) = 1,
  '4. a edição do funcionário continua');
RESET ROLE;
SELECT teste.conferir((SELECT id = :mudaru150 FROM public.users WHERE username = 'mudar150'),
  '4. o número do funcionário não mudou');
ROLLBACK;

-- 5. O servidor. As funções de borda (service role) e o dono do banco gravam o
-- número que mandarem, como antes, e sem número também (o primeiro usuário de
-- um estabelecimento novo, a importação de produtos). A função do banco que o
-- app chama (SECURITY DEFINER, como jarvas_importar_cardapio) roda como dono,
-- mas o token continua do app: o número vem da contagem.
BEGIN;
SELECT teste.funcionarios150();
SELECT nextval(pg_get_serial_sequence('public.products', 'id')) AS contagem150 \gset
SELECT teste.como_service_role150(); SET LOCAL ROLE service_role;
SELECT teste.conferir(teste.recusa150(format($$INSERT INTO public.products (id, name, price, category, tenant_id)
                                                VALUES (%s + 500, 'Do servidor com número 150', 3, 'Teste150', 'aaaaaaaa-0000-0000-0000-000000000001')$$,
                                              :contagem150)) IS NULL
                  AND teste.recusa150($$INSERT INTO public.products (name, price, category, tenant_id)
                                        VALUES ('Do servidor sem número 150', 3, 'Teste150', 'aaaaaaaa-0000-0000-0000-000000000001')$$) IS NULL
                  AND teste.recusa150($$INSERT INTO public.users (name, username, role, active, tenant_id)
                                        VALUES ('Primeira Admin 150', 'primeira150', 'admin', true, 'bbbbbbbb-0000-0000-0000-000000000002')$$) IS NULL
                  AND teste.recusa150($$INSERT INTO public.operator_logs (operator_id, action_type, payload, tenant_id)
                                        VALUES ('servidor150', 'teste:servidor', '{"marca": "o5a-150"}', 'aaaaaaaa-0000-0000-0000-000000000001')$$) IS NULL,
  '5. o servidor das funções de borda grava com e sem número');
RESET ROLE;
SELECT teste.conferir(EXISTS (SELECT 1 FROM public.products WHERE id = :contagem150 + 500 AND name = 'Do servidor com número 150'),
  '5. e o número que o servidor mandou vale, como antes');
SELECT teste.conferir(EXISTS (SELECT 1 FROM public.products WHERE name = 'Do servidor sem número 150')
                  AND EXISTS (SELECT 1 FROM public.users WHERE username = 'primeira150')
                  AND EXISTS (SELECT 1 FROM public.operator_logs WHERE payload ->> 'marca' = 'o5a-150'),
  '5. e sem número o banco tira o próximo, como antes');
SELECT teste.como_servidor150();
INSERT INTO public.operator_logs (id, operator_id, action_type, payload, tenant_id)
  VALUES (-150, 'dono150', 'teste:dono', '{"marca": "o5b-150"}', :A);
SELECT teste.conferir(EXISTS (SELECT 1 FROM public.operator_logs WHERE id = -150),
  '5. o dono do banco (SQL Editor) também grava o número que mandar');
-- A função do banco chamada pelo app: o dono do banco grava, com o token do app.
SELECT teste.como_funcionario150('gerente', :B, 'c1500000-0000-0000-0000-00000000000e');
INSERT INTO public.products (id, name, price, category, tenant_id) VALUES (-150, 'Pela função do banco 150', 4, 'Teste150', :B);
SELECT teste.conferir((SELECT id > 0 AND id <= (SELECT last_value FROM public.products_id_seq) FROM public.products WHERE name = 'Pela função do banco 150'),
  '5. dentro de uma função do banco chamada pelo app, o número vem da contagem');
ROLLBACK;

-- 6. As tabelas que não estavam expostas continuam fechadas.
BEGIN;
SELECT teste.funcionarios150();
SELECT teste.como_servidor150();
INSERT INTO public.fechamentos (tenant_id, data) VALUES (:B, '{"marca": "f6a-150"}');
SELECT id AS fechamento150 FROM public.fechamentos WHERE data ->> 'marca' = 'f6a-150' \gset
-- fechamentos: só a fechar_caixa grava, e ela não recebe número.
SELECT teste.como_funcionario150('caixa', :B, 'c1500000-0000-0000-0000-00000000000d'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa150($$INSERT INTO public.fechamentos (id, data) VALUES (999999150, '{"marca": "f6b-150"}')$$) LIKE '42501%',
  '6. fechamentos: o caixa da loja B não grava fechamento direto, nem com número');
SELECT teste.conferir(teste.linhas150(format($$UPDATE public.fechamentos SET id = 999999150 WHERE id = %s$$, :fechamento150)) = 0,
  '6. fechamentos: nem troca o número de um fechamento');
RESET ROLE;
-- grupos_categoria: GENERATED ALWAYS, a API não manda OVERRIDING SYSTEM VALUE.
SELECT teste.como_funcionario150('gerente', :B, 'c1500000-0000-0000-0000-00000000000e'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa150($$INSERT INTO public.grupos_categoria (id, nome) VALUES (999999150, 'Grupo 150')$$) LIKE '428C9%',
  '6. grupos_categoria: o número escolhido é recusado pelo próprio banco');
SELECT teste.conferir(teste.recusa150($$UPDATE public.grupos_categoria SET id = 999999150$$) LIKE '428C9%',
  '6. grupos_categoria: nem por UPDATE');
RESET ROLE;
-- O registro de atividades e a trilha do Jarvas não têm UPDATE para o app.
SELECT teste.como_servidor150();
INSERT INTO public.operator_logs (operator_id, action_type, payload, tenant_id) VALUES ('bia150', 'teste:update', '{"marca": "o6a-150"}', :B);
SELECT teste.como_funcionario150('admin', :B, 'c1500000-0000-0000-0000-00000000000f'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas150($$UPDATE public.operator_logs SET id = 999999150 WHERE payload ->> 'marca' = 'o6a-150'$$) = 0
                  AND teste.linhas150($$UPDATE public.jarvas_eventos SET id = 999999150$$) = 0,
  '6. operator_logs e jarvas_eventos: ninguém do app troca o número de um registro');
RESET ROLE;
ROLLBACK;

-- 7. O levantamento, no catálogo: toda tabela de public com coluna de número
-- tirado de uma sequência (DEFAULT nextval ou identity BY DEFAULT) em que o app
-- (authenticated ou anon) pode gravar ou trocar o número tem o gatilho
-- id_pelo_banco, menos as duas com outra trava (jarvas_eventos, com o gatilho
-- do autor da 20270220, e fechamentos, com o fechamento_so_pela_funcao e a
-- fechamentos_sem_update). Identity ALWAYS fica de fora: o próprio banco
-- recusa o número escolhido (bloco 6). Uma tabela nova com o mesmo buraco faz
-- esta conferência falhar.
BEGIN;
SELECT teste.conferir((SELECT coalesce(array_agg(DISTINCT c.relname::text ORDER BY c.relname::text), '{}')
                         FROM pg_class c
                         JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
                         JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
                         LEFT JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
                        WHERE c.relkind IN ('r', 'p')
                          AND (a.attidentity = 'd' OR pg_get_expr(d.adbin, d.adrelid) ILIKE '%nextval%')
                          AND (has_column_privilege('authenticated', c.oid, a.attname, 'INSERT')
                               OR has_column_privilege('authenticated', c.oid, a.attname, 'UPDATE')
                               OR has_column_privilege('anon', c.oid, a.attname, 'INSERT')
                               OR has_column_privilege('anon', c.oid, a.attname, 'UPDATE'))
                          AND NOT EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
                                           WHERE t.tgrelid = c.oid AND p.proname = 'id_pelo_banco' AND t.tgenabled <> 'D'))
                        = ARRAY['fechamentos', 'jarvas_eventos'],
  '7. nenhuma tabela com número de sequência fica com o número na mão do app, fora das duas com outra trava');
SELECT teste.conferir((SELECT count(*) = 3
                         FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
                        WHERE p.proname = 'id_pelo_banco' AND NOT t.tgisinternal AND t.tgenabled = 'O'
                          AND t.tgrelid IN ('public.operator_logs'::regclass, 'public.products'::regclass, 'public.users'::regclass)
                          AND t.tgname = (t.tgrelid::regclass::text || '_id_pelo_banco')
                          AND (t.tgtype & 1) <> 0 AND (t.tgtype & 2) <> 0 AND (t.tgtype & 4) <> 0 AND (t.tgtype & 16) <> 0
                          AND t.tgattr::text = (SELECT attnum::text FROM pg_attribute WHERE attrelid = t.tgrelid AND attname = 'id')),
  '7. o gatilho está ligado nas três, antes de cada gravação e de cada troca do número, linha a linha');
SELECT teste.conferir(EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'jarvas_eventos_autor_do_login' AND tgenabled = 'O')
                  AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'fechamento_so_pela_funcao' AND tgenabled = 'O')
                  AND EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'fechamentos' AND policyname = 'fechamentos_sem_update' AND permissive = 'RESTRICTIVE'),
  '7. e as travas das duas de fora continuam no lugar');
ROLLBACK;

-- 8. Como a função roda.
BEGIN;
SELECT teste.conferir((SELECT NOT p.prosecdef AND p.proconfig = ARRAY['search_path=public']
                         FROM pg_proc p WHERE p.oid = 'public.id_pelo_banco()'::regprocedure),
  '8. o gatilho roda com o login de quem grava, com o search_path fixo');
SELECT teste.conferir(NOT has_function_privilege('anon', 'public.id_pelo_banco()', 'EXECUTE')
                  AND NOT has_function_privilege('authenticated', 'public.id_pelo_banco()', 'EXECUTE'),
  '8. e fica fora do alcance de quem não precisa, sem deixar de rodar nas gravações do app');
ROLLBACK;

-- 9. A migration aplica, aplica de novo, e para alto antes de criar os
-- gatilhos quando não haveria de onde tirar o número: sem a sequência da coluna
-- (pg_get_serial_sequence devolve NULL) ou sem o app poder usá-la, cada
-- gravação do app falharia (logAction calado). Lida do arquivo e aplicada
-- inteira, numa transação desfeita.
BEGIN;
SELECT teste.conferir(teste.recusa150(pg_read_file(:'raiz' || '/supabase/migrations/20270320_ids_pelo_banco.sql')) IS NULL
                  AND teste.recusa150(pg_read_file(:'raiz' || '/supabase/migrations/20270320_ids_pelo_banco.sql')) IS NULL,
  '9. com as sequências das colunas e o app podendo usá-las, a migration aplica, e aplica de novo');
ROLLBACK;
BEGIN;
SELECT teste.funcionarios150();
ALTER SEQUENCE public.operator_logs_id_seq OWNED BY NONE;
SELECT teste.como_funcionario150('caixa', :A, 'c1500000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa150($$INSERT INTO public.operator_logs (operator_id, action_type, payload)
                                         VALUES ('caio150', 'caixa:sangria', '{"marca": "o9a-150"}')$$) LIKE '23502%',
  '9. sem a sequência da coluna, o gatilho derrubaria toda gravação do app no registro de atividades');
RESET ROLE;
SELECT teste.conferir(teste.recusa150(pg_read_file(:'raiz' || '/supabase/migrations/20270320_ids_pelo_banco.sql')) LIKE 'P0001%operator_logs%sequência%',
  '9. a migration para, alto, quando a sequência não pertence à coluna');
ROLLBACK;
BEGIN;
REVOKE ALL ON SEQUENCE public.products_id_seq FROM authenticated;
SELECT teste.conferir(teste.recusa150(pg_read_file(:'raiz' || '/supabase/migrations/20270320_ids_pelo_banco.sql')) LIKE 'P0001%products%sequência%',
  '9. e quando o app não pode usar a sequência de products');
ROLLBACK;
BEGIN;
REVOKE ALL ON SEQUENCE public.users_id_seq FROM authenticated;
SELECT teste.conferir(teste.recusa150(pg_read_file(:'raiz' || '/supabase/migrations/20270320_ids_pelo_banco.sql')) LIKE 'P0001%users%sequência%',
  '9. e a de users');
ROLLBACK;

-- 10. Ids plantados antes da migration. Até ela, o banco aceita o id do
-- navegador; se alguém plantou ids à frente da contagem nesse meio tempo, a
-- contagem chega neles e a gravação falha com chave repetida. A conferência da
-- seção 7 do spec acha isso, só lendo, e a correção da pendência do dono (levar
-- a contagem até o maior id, só para a frente) devolve a gravação.
BEGIN;
SELECT teste.funcionarios150();
SELECT nextval(pg_get_serial_sequence('public.products', 'id')) AS contagem150 \gset
-- Antes da migration: sem o gatilho, a loja B planta ids logo à frente da contagem.
ALTER TABLE public.products DISABLE TRIGGER products_id_pelo_banco;
SELECT teste.como_funcionario150('gerente', :B, 'c1500000-0000-0000-0000-00000000000e'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa150(format($$INSERT INTO public.products (id, name, price, category)
                                                SELECT %s + g, 'Plantado antes ' || g || ' 150', 1, 'Teste150' FROM generate_series(1, 4) g$$,
                                              :contagem150)) IS NULL,
  '10. antes da migration, a loja B planta ids à frente da contagem');
RESET ROLE;
ALTER TABLE public.products ENABLE TRIGGER products_id_pelo_banco;
-- A conferência da seção 7 do spec, só lendo.
-- (Em users, os funcionários deste cenário entram com o número escolhido pelo
-- dono do banco, à frente da contagem: por isso só a linha de products conta.)
SELECT teste.conferir((SELECT maior_id > contagem
                         FROM (SELECT 'operator_logs' AS tabela, (SELECT max(id) FROM public.operator_logs) AS maior_id, (SELECT last_value FROM public.operator_logs_id_seq) AS contagem
                               UNION ALL SELECT 'products', (SELECT max(id) FROM public.products), (SELECT last_value FROM public.products_id_seq)
                               UNION ALL SELECT 'users', (SELECT max(id) FROM public.users), (SELECT last_value FROM public.users_id_seq)) conferencia
                        WHERE tabela = 'products'),
  '10. a conferência da seção 7 acha os ids plantados em products');
SELECT teste.como_funcionario150('gerente', :A, 'c1500000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa150($$INSERT INTO public.products (name, price, category) VALUES ('Antes da correção 150', 5, 'Lanches')$$) LIKE '23505%',
  '10. sem a correção, o cadastro da loja A bate num id plantado antes da migration');
RESET ROLE;
-- A correção da pendência do dono, como está no spec.
SELECT setval(pg_get_serial_sequence('public.products', 'id'), max(id))
  FROM public.products
HAVING max(id) > (SELECT last_value FROM public.products_id_seq);
SELECT teste.conferir((SELECT (SELECT max(id) FROM public.products) <= last_value FROM public.products_id_seq),
  '10. depois da correção, a conferência fica limpa');
SELECT teste.como_funcionario150('gerente', :A, 'c1500000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa150($$INSERT INTO public.products (name, price, category)
                                         SELECT 'Depois da correção ' || g || ' 150', 5, 'Lanches' FROM generate_series(1, 4) g$$) IS NULL,
  '10. e a loja A cadastra de novo, sem chave repetida');
RESET ROLE;
-- Rodar a correção de novo, com a contagem à frente do maior id, não a puxa para trás.
SELECT nextval(pg_get_serial_sequence('public.products', 'id')) AS contagem150b \gset
SELECT setval(pg_get_serial_sequence('public.products', 'id'), max(id))
  FROM public.products
HAVING max(id) > (SELECT last_value FROM public.products_id_seq);
SELECT teste.conferir((SELECT last_value = :contagem150b FROM public.products_id_seq),
  '10. e a correção não mexe na contagem quando ela já está à frente');
ROLLBACK;
