-- Cenários da 20270304 (rodada 230): só o administrador ativo no cadastro mexe
-- em usuários e na matriz de permissões por cargo (role_permissions).
--
-- O DEFEITO: as regras de acesso de users olhavam só o cargo do token. O
-- administrador rebaixado ou desligado, com o token ainda valendo, voltava a
-- própria linha para administrador, trocava a chave Pix, e na renovação o token
-- vinha de novo com cargo de administrador. O acesso não acabava nunca.
-- Na matriz de permissões era o mesmo: ele liberava para o próprio cargo novo o
-- que o dono tirou, ou tirava Configurações dos administradores, e isso ficava
-- valendo depois de o token expirar.
--
-- O que se confere aqui:
--   1. o administrador ativo continua cadastrando, editando, desligando e
--      excluindo, e muda a própria linha, inclusive para deixar de ser
--      administrador;
--   2. o rebaixado e o desligado, com o token antigo, não criam, não mudam nem
--      excluem ninguém, nem eles mesmos;
--   3. o caso inteiro: o rebaixado tenta se promover e trocar a chave Pix, e o
--      token seguinte vem sem o cargo; a prova de que é a trava que segura;
--   4. gerente, caixa, garçom, visitante, login sem cadastro e administrador de
--      outro estabelecimento;
--   5. o servidor (service_role) continua: a conta de acesso do funcionário
--      (manage-user), o provisionamento pelo Console e o cadastro pelo site;
--   6. a trava não vale para o super-admin;
--   7. o rebaixado que grava no mesmo instante em que é rebaixado não desfaz o
--      rebaixamento;
--   8. o mesmo na matriz de permissões por cargo: criar, mudar, apagar e o
--      upsert que a tela usa, com cada pessoa dos blocos de cima.
-- A 20270304 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set ANA '''c1340000-0000-0000-0000-00000000000a'''
\set GIL '''c1340000-0000-0000-0000-00000000000b'''
\set CARLA '''c1340000-0000-0000-0000-00000000000c'''
\set GABI '''c1340000-0000-0000-0000-00000000000d'''
\set IVO '''c1340000-0000-0000-0000-00000000000e'''
\set RUI '''c1340000-0000-0000-0000-00000000000f'''
\set BETO '''c1340000-0000-0000-0000-000000000010'''
\set NINGUEM '''c1340000-0000-0000-0000-000000000011'''
\set NOVA '''c1340000-0000-0000-0000-000000000012'''
\set DONA '''c1340000-0000-0000-0000-000000000013'''
\set KORA '''c1340000-0000-0000-0000-000000000014'''

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como_funcionario134(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
CREATE OR REPLACE FUNCTION teste.como_servidor134() RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', '{"role": "service_role"}', true);
$$;
-- Executa como quem chama: quantas linhas pegou, ou "SQLSTATE mensagem".
CREATE OR REPLACE FUNCTION teste.tenta134(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_linhas integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  RETURN v_linhas::text;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- true se o banco recusou: erro de permissão, ou nenhuma linha.
CREATE OR REPLACE FUNCTION teste.recusado134(p_sql text) RETURNS boolean LANGUAGE sql AS $$
  SELECT r = '0' OR r LIKE '42501 %' FROM teste.tenta134(p_sql) AS r;
$$;
-- O cargo que o próximo token deste login traz.
CREATE OR REPLACE FUNCTION teste.proximo_token134(p_sub uuid) RETURNS text LANGUAGE sql SECURITY DEFINER AS $$
  SELECT public.custom_access_token_hook(jsonb_build_object('user_id', p_sub, 'claims', '{"app_metadata": {}}'::jsonb))
           -> 'claims' -> 'app_metadata' ->> 'gastro_role';
$$;
GRANT EXECUTE ON FUNCTION teste.como_funcionario134(text, uuid, uuid), teste.como_servidor134(), teste.tenta134(text),
  teste.recusado134(text), teste.proximo_token134(uuid) TO anon, authenticated, service_role;
GRANT USAGE ON SCHEMA teste TO service_role;
GRANT EXECUTE ON FUNCTION teste.conferir(boolean, text) TO service_role;

-- Loja A: Ana (admin), Gil (gerente), Carla (caixa), Gabi (garçom), Ivo (admin
-- desligado) e Rui (era admin, virou caixa). Loja B: Beto (admin).
CREATE OR REPLACE FUNCTION teste.funcionarios134() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email) VALUES
    ('c1340000-0000-0000-0000-00000000000a', 'ana134@loja.test'),
    ('c1340000-0000-0000-0000-00000000000b', 'gil134@loja.test'),
    ('c1340000-0000-0000-0000-00000000000c', 'carla134@loja.test'),
    ('c1340000-0000-0000-0000-00000000000d', 'gabi134@loja.test'),
    ('c1340000-0000-0000-0000-00000000000e', 'ivo134@loja.test'),
    ('c1340000-0000-0000-0000-00000000000f', 'rui134@loja.test'),
    ('c1340000-0000-0000-0000-000000000010', 'beto134@loja.test');
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id) VALUES
    (13401, 'Ana Administradora', 'ana134', 'admin', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1340000-0000-0000-0000-00000000000a'),
    (13402, 'Gil Gerente', 'gil134', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1340000-0000-0000-0000-00000000000b'),
    (13403, 'Carla do Caixa', 'carla134', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1340000-0000-0000-0000-00000000000c'),
    (13404, 'Gabi Garçom', 'gabi134', 'garcom', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1340000-0000-0000-0000-00000000000d'),
    (13405, 'Ivo Desligado', 'ivo134', 'admin', false, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1340000-0000-0000-0000-00000000000e'),
    (13406, 'Rui Rebaixado', 'rui134', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1340000-0000-0000-0000-00000000000f'),
    (13407, 'Beto da Loja B', 'beto134', 'admin', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1340000-0000-0000-0000-000000000010');
$$;

-- 1. O administrador ativo, como a tela de Usuários faz.
BEGIN;
SELECT teste.funcionarios134();
SELECT teste.como_funcionario134('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta134($q$ INSERT INTO public.users (name, username, role, active, permissions) VALUES ('Lia Nova', 'lia134', 'caixa', true, '{"estoque": true}') RETURNING id $q$) = '1',
  '1. o administrador cadastra um funcionário');
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(tenant_id = :A) FROM public.users WHERE username = 'lia134'), '1. que nasce no estabelecimento dele');
SELECT teste.conferir(teste.tenta134($q$ UPDATE public.users SET name = 'Lia Souza', role = 'gerente', permissions = NULL WHERE username = 'lia134' RETURNING id $q$) = '1',
  '1. edita o nome, o cargo e as permissões');
SELECT teste.conferir(teste.tenta134($q$ UPDATE public.users SET role = 'admin' WHERE username = 'gil134' $q$) = '1',
  '1. promove o gerente a administrador');
SELECT teste.conferir(teste.tenta134($q$ UPDATE public.users SET active = false WHERE username = 'carla134' $q$) = '1'
                  AND teste.tenta134($q$ UPDATE public.users SET active = true WHERE username = 'carla134' $q$) = '1',
  '1. desliga e religa um funcionário');
SELECT teste.conferir(teste.tenta134($q$ DELETE FROM public.users WHERE username = 'lia134' RETURNING id $q$) = '1',
  '1. exclui um funcionário');
SELECT teste.conferir(teste.tenta134($q$ UPDATE public.users SET name = 'Ana Lima', username = 'analima134' WHERE id = 13401 RETURNING id $q$) = '1',
  '1. muda o próprio nome e o próprio usuário de acesso');
SELECT teste.conferir(teste.tenta134($q$ UPDATE public.users SET role = 'gerente' WHERE id = 13401 RETURNING id $q$) = '1',
  '1. e pode deixar de ser administrador, na própria linha');
SELECT teste.conferir(teste.recusado134($q$ UPDATE public.users SET role = 'admin' WHERE id = 13401 $q$),
  '1. mas não volta atrás sozinho: quem devolve o cargo é outro administrador');
RESET ROLE;
ROLLBACK;

-- 2. O rebaixado e o desligado, com o token de administrador ainda valendo.
BEGIN;
SELECT teste.funcionarios134();
SELECT teste.como_funcionario134('admin', :A, :RUI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusado134($q$ UPDATE public.users SET role = 'admin' WHERE id = 13406 $q$), '2. o rebaixado não volta a própria linha para administrador (o defeito)');
SELECT teste.conferir(teste.recusado134($q$ INSERT INTO public.users (name, username, role) VALUES ('Outro', 'outro134', 'admin') $q$), '2. o rebaixado não cadastra outro administrador');
SELECT teste.conferir(teste.recusado134($q$ UPDATE public.users SET role = 'admin' WHERE id = 13402 $q$), '2. o rebaixado não promove um cúmplice');
SELECT teste.conferir(teste.recusado134($q$ UPDATE public.users SET active = false WHERE id = 13401 $q$), '2. o rebaixado não desliga a administradora');
SELECT teste.conferir(teste.recusado134($q$ DELETE FROM public.users WHERE id = 13401 $q$) AND teste.recusado134($q$ DELETE FROM public.users WHERE id = 13406 $q$),
  '2. o rebaixado não exclui a administradora nem a si mesmo');
SELECT teste.conferir(teste.recusado134($q$ INSERT INTO public.users (id, name, username, role) VALUES (13406, 'Rui', 'rui134', 'admin') ON CONFLICT (id) DO UPDATE SET role = 'admin' $q$),
  '2. nem pelo cadastro que atualiza quem já existe (upsert)');
RESET ROLE;
SELECT teste.como_funcionario134('admin', :A, :IVO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusado134($q$ UPDATE public.users SET active = true WHERE id = 13405 $q$), '2. o desligado não se religa (o defeito)');
SELECT teste.conferir(teste.recusado134($q$ INSERT INTO public.users (name, username, role) VALUES ('Outro', 'outro134', 'admin') $q$), '2. o desligado não cadastra ninguém');
SELECT teste.conferir(teste.recusado134($q$ UPDATE public.users SET role = 'admin' WHERE id = 13402 $q$), '2. o desligado não muda ninguém');
SELECT teste.conferir(teste.recusado134($q$ DELETE FROM public.users WHERE id = 13402 $q$), '2. o desligado não exclui ninguém');
RESET ROLE;
SELECT teste.conferir((SELECT string_agg(id || ' ' || role || ' ' || active, ', ' ORDER BY id) FROM public.users WHERE id BETWEEN 13401 AND 13407 OR username = 'outro134')
  = '13401 admin true, 13402 gerente true, 13403 caixa true, 13404 garcom true, 13405 admin false, 13406 caixa true, 13407 admin true',
  '2. depois de tudo isso, o cadastro está como a administradora deixou');
ROLLBACK;

-- 3. O caso inteiro, do rebaixamento à chave Pix.
BEGIN;
SELECT teste.funcionarios134();
SELECT teste.como_funcionario134('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT public.salvar_chave_pix('cnpj', '11222333000181', 'Cantina A', 'Sao Paulo') ->> 'mudou') = 'true', '3. a loja A recebe na chave que a administradora cadastrou');
RESET ROLE;
SELECT teste.como_funcionario134('admin', :A, :RUI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusado134($q$ UPDATE public.users SET role = 'admin' WHERE id = 13406 $q$), '3. o rebaixado tenta se promover');
SELECT teste.conferir(teste.tenta134($q$ SELECT public.salvar_chave_pix('cpf', '52998224725', 'Rui', 'Sao Paulo') $q$) LIKE '42501 Só o administrador%', '3. e tenta trocar a chave Pix para a dele');
RESET ROLE;
SELECT teste.conferir((SELECT chave = '11222333000181' FROM public.chave_pix WHERE tenant_id = :A), '3. a chave Pix da loja continua a mesma');
SELECT teste.conferir(teste.proximo_token134(:RUI) = 'caixa' AND teste.proximo_token134(:IVO) IS NULL AND teste.proximo_token134(:ANA) = 'admin',
  '3. o próximo token do rebaixado vem como caixa, o do desligado vem sem cargo, e o acesso acaba');
-- Sem as três travas o mesmo caminho passa: são elas que seguram, e não outra regra.
DROP POLICY IF EXISTS users_insert_so_admin_ativo ON public.users;
DROP POLICY IF EXISTS users_update_so_admin_ativo ON public.users;
DROP POLICY IF EXISTS users_delete_so_admin_ativo ON public.users;
SELECT teste.como_funcionario134('admin', :A, :RUI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta134($q$ UPDATE public.users SET role = 'admin' WHERE id = 13406 $q$) = '1'
                  AND teste.tenta134($q$ SELECT public.salvar_chave_pix('cpf', '52998224725', 'Rui', 'Sao Paulo') $q$) = '1',
  '3. (sem as travas, ele se promovia e trocava a chave Pix: são elas que seguram)');
RESET ROLE;
SELECT teste.conferir(teste.proximo_token134(:RUI) = 'admin', '3. (e o token seguinte voltava a trazer o cargo de administrador)');
ROLLBACK;

-- 4. Os outros cargos, o visitante e quem é de outro estabelecimento.
BEGIN;
SELECT teste.funcionarios134();
CREATE OR REPLACE FUNCTION teste.nada134() RETURNS boolean LANGUAGE sql AS $$
  SELECT teste.recusado134($q$ INSERT INTO public.users (name, username, role, tenant_id) VALUES ('Outro', 'outro134', 'admin', 'aaaaaaaa-0000-0000-0000-000000000001') $q$)
     AND teste.recusado134($q$ UPDATE public.users SET role = 'admin' WHERE id BETWEEN 13401 AND 13406 $q$)
     AND teste.recusado134($q$ DELETE FROM public.users WHERE id BETWEEN 13401 AND 13406 $q$);
$$;
GRANT EXECUTE ON FUNCTION teste.nada134() TO anon, authenticated;
SELECT teste.como_funcionario134('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.nada134(), '4. o gerente não cria, não muda nem exclui usuário');
RESET ROLE;
SELECT teste.como_funcionario134('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.nada134(), '4. a caixa também não');
RESET ROLE;
SELECT teste.como_funcionario134('garcom', :A, :GABI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.nada134(), '4. nem a garçom');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(teste.nada134(), '4. nem o visitante');
RESET ROLE;
SELECT teste.como_funcionario134('admin', :A, :NINGUEM); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.nada134(), '4. nem um login com cargo de administrador no token e sem cadastro');
RESET ROLE;
SELECT teste.como_funcionario134('admin', :B, :BETO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.nada134(), '4. o administrador da loja B não mexe nos usuários da A');
SELECT teste.conferir(teste.tenta134($q$ UPDATE public.users SET tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001' WHERE id = 13407 $q$) LIKE '42501 %',
  '4. nem se muda para a loja A');
SELECT teste.conferir(teste.tenta134($q$ INSERT INTO public.users (name, username, role) VALUES ('Bia da B', 'bia134', 'caixa') $q$) = '1', '4. e continua cadastrando na loja dele');
RESET ROLE;
SELECT teste.como_funcionario134('admin', :A, :BETO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.nada134(), '4. administrador só da loja B, com um token que diz loja A, não mexe em nada: o cadastro tem de ser da mesma loja');
RESET ROLE;
ROLLBACK;

-- 5. O servidor: as funções de borda gravam com a service_role.
BEGIN;
SELECT teste.funcionarios134();
-- manage-user: a tela cadastra o funcionário, e a função cria o login e o vincula.
SELECT teste.como_funcionario134('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta134($q$ INSERT INTO public.users (name, username, role) VALUES ('Nova Funcionária', 'nova134', 'admin') $q$) = '1', '5. a administradora cadastra a funcionária nova');
RESET ROLE;
INSERT INTO auth.users (id, email) VALUES (:NOVA, 'nova134@loja.test'), (:DONA, 'dona134@site.test'), (:KORA, 'kora134@kora.test');
SELECT teste.como_servidor134(); SET LOCAL ROLE service_role;
SELECT teste.conferir(teste.tenta134($q$ UPDATE public.users SET auth_id = 'c1340000-0000-0000-0000-000000000012' WHERE username = 'nova134' AND tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001' $q$) = '1',
  '5. a função manage-user vincula a conta de acesso dela');
RESET ROLE;
SELECT teste.como_funcionario134('admin', :A, :NOVA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta134($q$ UPDATE public.users SET name = 'Gil G.' WHERE id = 13402 $q$) = '1', '5. e ela, administradora ativa, já mexe em usuários');
RESET ROLE;
-- manage-user, excluir: a conta sai, e o vínculo do cadastro fica vazio.
SELECT set_config('request.jwt.claims', '', true);
DELETE FROM auth.users WHERE id = :NOVA;
SELECT teste.conferir((SELECT auth_id IS NULL FROM public.users WHERE username = 'nova134'), '5. excluir a conta de acesso continua soltando o vínculo do cadastro');
-- provisionar-estabelecimento: o Console cria a loja, e a função o administrador.
INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id) VALUES (13410, 'Kora', 'kora134', 'plataforma', true, NULL, :KORA);
SELECT teste.como_funcionario134('plataforma', NULL, :KORA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta134($q$ SELECT public.provisionar_tenant('Loja 134', 'loja134') $q$) = '1', '5. o super-admin provisiona um estabelecimento pelo Console');
RESET ROLE;
SELECT teste.como_servidor134(); SET LOCAL ROLE service_role;
SELECT teste.conferir(teste.tenta134($q$ INSERT INTO public.users (name, username, role, active, auth_id, tenant_id)
                                         SELECT 'Dona da Loja', 'dona134', 'admin', true, 'c1340000-0000-0000-0000-000000000013', id FROM public.tenants WHERE slug = 'loja134' $q$) = '1',
  '5. e o servidor cria o primeiro administrador, no provisionamento e no cadastro pelo site');
SELECT teste.conferir(teste.tenta134($q$ UPDATE public.users SET active = false WHERE username = 'nova134' $q$) = '1' AND teste.tenta134($q$ DELETE FROM public.users WHERE username = 'nova134' $q$) = '1',
  '5. o servidor também muda e exclui');
RESET ROLE;
SELECT teste.como_funcionario134('admin', (SELECT tenant_id FROM public.users WHERE username = 'dona134'), :DONA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta134($q$ INSERT INTO public.users (name, username, role) VALUES ('Primeiro Caixa', 'caixa134', 'caixa') $q$) = '1', '5. a dona da loja nova já cadastra o primeiro funcionário');
RESET ROLE;
ROLLBACK;

-- 6. O super-admin. Hoje nenhuma regra o deixa escrever direto em users (ele
-- grava pelas funções); se um dia deixar, a trava não o recusa.
BEGIN;
SELECT teste.funcionarios134();
INSERT INTO auth.users (id, email) VALUES (:KORA, 'kora134@kora.test');
INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id) VALUES (13410, 'Kora', 'kora134', 'plataforma', true, NULL, :KORA);
SELECT teste.como_funcionario134('plataforma', NULL, :KORA); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) = 1 FROM public.users WHERE auth_id = :KORA), '6. o super-admin continua lendo a própria linha, para entrar no Console');
RESET ROLE;
CREATE POLICY teste_aberta134 ON public.users FOR ALL USING (true) WITH CHECK (true);
SELECT teste.como_funcionario134('plataforma', NULL, :KORA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta134($q$ UPDATE public.users SET name = 'Carla C.' WHERE id = 13403 $q$) = '1'
                  AND teste.tenta134($q$ INSERT INTO public.users (name, username, role, tenant_id) VALUES ('Zé', 'ze134', 'caixa', 'aaaaaaaa-0000-0000-0000-000000000001') $q$) = '1'
                  AND teste.tenta134($q$ DELETE FROM public.users WHERE username = 'ze134' $q$) = '1',
  '6. com uma regra que o deixe escrever, a trava não o recusa');
RESET ROLE;
SELECT teste.como_funcionario134('admin', :A, :RUI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusado134($q$ UPDATE public.users SET role = 'admin' WHERE id = 13406 $q$), '6. e nem com uma regra aberta por engano o rebaixado se promove');
RESET ROLE;
ROLLBACK;

-- 7. O rebaixamento e a tentativa de desfazer no mesmo instante, em conexões
-- separadas (dblink). A segunda espera a primeira gravar, e aí o banco confere
-- o cadastro de novo.
CREATE EXTENSION IF NOT EXISTS dblink WITH SCHEMA teste;
SELECT teste.funcionarios134();
UPDATE public.users SET role = 'admin' WHERE id = 13406;
SELECT set_config('teste.conexao134', format('dbname=%s host=%s port=%s user=postgres', current_database(),
  split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port')), false);
SELECT teste.dblink_connect('ana134', current_setting('teste.conexao134')), teste.dblink_connect('rui134', current_setting('teste.conexao134'));
SELECT teste.dblink_exec('ana134', $q$ BEGIN; SET LOCAL statement_timeout = '15s'; DO $d$ BEGIN PERFORM teste.como_funcionario134('admin', 'aaaaaaaa-0000-0000-0000-000000000001', 'c1340000-0000-0000-0000-00000000000a'); END $d$; SET LOCAL ROLE authenticated $q$),
       teste.dblink_exec('rui134', $q$ BEGIN; SET LOCAL statement_timeout = '15s'; DO $d$ BEGIN PERFORM teste.como_funcionario134('admin', 'aaaaaaaa-0000-0000-0000-000000000001', 'c1340000-0000-0000-0000-00000000000f'); END $d$; SET LOCAL ROLE authenticated $q$);
SELECT teste.conferir((SELECT r = '1' FROM teste.dblink('ana134', $q$ SELECT teste.tenta134('UPDATE public.users SET role = ''caixa'' WHERE id = 13406') $q$) AS t(r text)), '7. a administradora rebaixa o Rui, e a gravação ainda não terminou');
SELECT teste.dblink_send_query('rui134', $q$ SELECT teste.tenta134('UPDATE public.users SET role = ''admin'' WHERE id = 13406') $q$);
SELECT pg_sleep(0.5);
SELECT teste.conferir(teste.dblink_is_busy('rui134') = 1, '7. o Rui, ainda administrador, grava o cargo de volta e espera');
SELECT teste.dblink_exec('ana134', 'COMMIT');
SELECT teste.conferir((SELECT r = '0' FROM teste.dblink_get_result('rui134') AS t(r text)), '7. a gravação dele não pega nenhuma linha');
SELECT count(*) FROM teste.dblink_get_result('rui134') AS t(r text);
SELECT teste.dblink_exec('rui134', 'COMMIT');
SELECT teste.conferir((SELECT role = 'caixa' FROM public.users WHERE id = 13406), '7. o rebaixamento fica');
SELECT teste.dblink_disconnect('ana134'), teste.dblink_disconnect('rui134');

-- Limpeza: o bloco 7 gravou de verdade.
DELETE FROM public.users WHERE id BETWEEN 13401 AND 13407;
DELETE FROM auth.users WHERE id::text LIKE 'c1340000-%';

-- 8. A matriz de permissões por cargo. O banco lê a matriz para decidir quem vê
-- clientes, quem ajusta estoque e quem cadastra o cardápio com o Jarvas.
-- A gravação da tela de Usuários é um upsert (salvarPermissoesDoCargo).
CREATE OR REPLACE FUNCTION teste.upsert134(p_cargo text, p_mapa jsonb) RETURNS text LANGUAGE sql AS $$
  SELECT teste.tenta134(format($q$ INSERT INTO public.role_permissions (tenant_id, role, permissions, updated_at) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', %L, %L, now())
                                   ON CONFLICT (tenant_id, role) DO UPDATE SET permissions = EXCLUDED.permissions, updated_at = EXCLUDED.updated_at RETURNING role, permissions $q$, p_cargo, p_mapa));
$$;
-- Quem não pode é recusado nos três comandos, e no upsert da linha que existe e da que não existe.
CREATE OR REPLACE FUNCTION teste.matriz_fechada134() RETURNS boolean LANGUAGE sql AS $$
  SELECT teste.recusado134($q$ INSERT INTO public.role_permissions (tenant_id, role, permissions) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'admin', '{"configuracoes": false}') $q$)
     AND teste.recusado134($q$ UPDATE public.role_permissions SET permissions = '{"estoque": true}' WHERE role = 'caixa' AND tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001' $q$)
     AND teste.recusado134($q$ DELETE FROM public.role_permissions WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001' $q$)
     AND teste.upsert134('caixa', '{"estoque": true}') LIKE '42501 %'
     AND teste.upsert134('admin', '{"configuracoes": false}') LIKE '42501 %';
$$;
CREATE OR REPLACE FUNCTION teste.matriz134() RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(role || ' ' || permissions, ', ' ORDER BY role) FROM public.role_permissions WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001';
$$;
GRANT EXECUTE ON FUNCTION teste.upsert134(text, jsonb), teste.matriz_fechada134(), teste.matriz134() TO anon, authenticated, service_role;

BEGIN;
SELECT teste.funcionarios134();
DELETE FROM public.role_permissions WHERE tenant_id IN (:A, :B);
-- O administrador ativo, como a tela faz.
SELECT teste.como_funcionario134('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.upsert134('caixa', '{"estoque": true}') = '1' AND teste.upsert134('gerente', '{"estoque": true}') = '1', '8. a administradora ativa grava a matriz de um cargo pela primeira vez');
SELECT teste.conferir(teste.upsert134('caixa', '{"estoque": false}') = '1', '8. e muda a que já existe: tira Estoque do caixa');
SELECT teste.conferir(teste.tenta134($q$ UPDATE public.role_permissions SET permissions = '{"estoque": true, "jarvas": false}' WHERE role = 'gerente' $q$) = '1'
                  AND teste.tenta134($q$ DELETE FROM public.role_permissions WHERE role = 'gerente' $q$) = '1', '8. muda e apaga a linha de um cargo');
RESET ROLE;
SELECT teste.conferir(teste.matriz134() = 'caixa {"estoque": false}', '8. a matriz fica como ela deixou');

-- O rebaixado e o desligado, com o token de administrador ainda valendo.
SELECT teste.como_funcionario134('admin', :A, :RUI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusado134($q$ UPDATE public.role_permissions SET permissions = '{"estoque": true}' WHERE role = 'caixa' $q$), '8. o rebaixado não libera para o próprio cargo novo o que o dono tirou (o defeito)');
SELECT teste.conferir(teste.recusado134($q$ INSERT INTO public.role_permissions (role, permissions) VALUES ('admin', '{"configuracoes": false}') $q$), '8. nem tira Configurações dos administradores (o defeito)');
SELECT teste.conferir(teste.recusado134($q$ DELETE FROM public.role_permissions WHERE role = 'caixa' $q$), '8. nem apaga a linha do cargo, que voltaria ao padrão');
SELECT teste.conferir(teste.matriz_fechada134(), '8. nem pelo upsert, na linha que existe e na que não existe');
SELECT teste.conferir(teste.matriz134() = 'caixa {"estoque": false}', '8. e continua lendo a matriz, que a tela precisa para abrir');
RESET ROLE;
SELECT teste.como_funcionario134('admin', :A, :IVO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.matriz_fechada134(), '8. o desligado não cria, não muda nem apaga, nem pelo upsert');
RESET ROLE;
-- O token seguinte do Rui é de caixa, e o banco decide pela matriz que a dona deixou.
SELECT teste.como_funcionario134(teste.proximo_token134(:RUI), :A, :RUI);
SELECT teste.conferir(teste.tenta134($q$ SELECT public.estoque_quem_ajusta() $q$) LIKE '42501 Seu usuário não tem a permissão Estoque%', '8. com o token novo, de caixa, ele continua sem Estoque');

-- Os outros.
SELECT teste.como_funcionario134('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.matriz_fechada134(), '8. o gerente não mexe na matriz');
RESET ROLE;
SELECT teste.como_funcionario134('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.matriz_fechada134(), '8. a caixa também não');
RESET ROLE;
SELECT teste.como_funcionario134('garcom', :A, :GABI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.matriz_fechada134(), '8. nem a garçom');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(teste.matriz_fechada134(), '8. nem o visitante');
RESET ROLE;
SELECT teste.como_funcionario134('admin', :A, :NINGUEM); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.matriz_fechada134(), '8. nem um login com cargo de administrador no token e sem cadastro');
RESET ROLE;
SELECT teste.como_funcionario134('admin', :B, :BETO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.matriz_fechada134() AND teste.matriz134() IS NULL, '8. o administrador da loja B não lê nem mexe na matriz da A');
SELECT teste.conferir(teste.tenta134($q$ INSERT INTO public.role_permissions (role, permissions) VALUES ('caixa', '{"estoque": true}') $q$) = '1'
                  AND teste.tenta134($q$ UPDATE public.role_permissions SET tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001', role = 'garcom' WHERE role = 'caixa' $q$) LIKE '42501 %',
  '8. grava a da loja dele, e não leva a linha para a loja A');
RESET ROLE;
SELECT teste.como_funcionario134('admin', :A, :BETO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.matriz_fechada134(), '8. nem com um token que diz loja A: o cadastro tem de ser da mesma loja');
RESET ROLE;
SELECT teste.conferir(teste.matriz134() = 'caixa {"estoque": false}', '8. depois de tudo isso, a matriz da loja A é a mesma');

-- O servidor e o super-admin.
SELECT teste.como_servidor134(); SET LOCAL ROLE service_role;
SELECT teste.conferir(teste.upsert134('garcom', '{"clientes": true}') = '1'
                  AND teste.tenta134($q$ UPDATE public.role_permissions SET permissions = '{"clientes": false}' WHERE role = 'garcom' $q$) = '1'
                  AND teste.tenta134($q$ DELETE FROM public.role_permissions WHERE role = 'garcom' $q$) = '1', '8. o servidor cria, muda e apaga');
RESET ROLE;
INSERT INTO auth.users (id, email) VALUES (:KORA, 'kora134@kora.test');
INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id) VALUES (13410, 'Kora', 'kora134', 'plataforma', true, NULL, :KORA);
CREATE POLICY teste_aberta134 ON public.role_permissions FOR ALL USING (true) WITH CHECK (true);
SELECT teste.como_funcionario134('plataforma', NULL, :KORA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.upsert134('garcom', '{"clientes": true}') = '1' AND teste.upsert134('garcom', '{"clientes": false}') = '1'
                  AND teste.tenta134($q$ DELETE FROM public.role_permissions WHERE role = 'garcom' $q$) = '1',
  '8. com uma regra que o deixe escrever, a trava não recusa o super-admin');
RESET ROLE;
SELECT teste.como_funcionario134('admin', :A, :RUI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.matriz_fechada134(), '8. e nem com uma regra aberta por engano o rebaixado mexe na matriz');
RESET ROLE;
DROP POLICY teste_aberta134 ON public.role_permissions;
-- Sem as três travas o mesmo caminho passa: são elas que seguram, e não outra regra.
DROP POLICY IF EXISTS role_permissions_insert_so_admin_ativo ON public.role_permissions;
DROP POLICY IF EXISTS role_permissions_update_so_admin_ativo ON public.role_permissions;
DROP POLICY IF EXISTS role_permissions_delete_so_admin_ativo ON public.role_permissions;
SELECT teste.como_funcionario134('admin', :A, :RUI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.upsert134('caixa', '{"estoque": true}') = '1' AND teste.upsert134('admin', '{"configuracoes": false}') = '1', '8. (sem as travas, ele gravava as duas linhas: são elas que seguram)');
RESET ROLE;
SELECT teste.como_funcionario134(teste.proximo_token134(:RUI), :A, :RUI);
SELECT teste.conferir(teste.tenta134($q$ SELECT public.estoque_quem_ajusta() $q$) = '1', '8. (e com o token novo, de caixa, ele passava a ajustar o estoque)');
ROLLBACK;
