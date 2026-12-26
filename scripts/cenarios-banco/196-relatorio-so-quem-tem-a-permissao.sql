-- Cenários da 20270425 (rodada 312): só quem tem a permissão Relatórios libera
-- o Relatório para o Caixa.
--
-- O DEFEITO: o cadeado do Relatório (rodada 280) conferia a senha pela
-- verificar_senha_admin, que só pergunta se o usuário digitado é gerente ou
-- administrador ativo da loja. O gerente com a permissão Relatórios desligada
-- pelo administrador (no cargo ou só no cadastro dele) continuava liberando o
-- Relatório para o Caixa. Decisão do dono (2026-12-26): quem libera tem de ter
-- a permissão Relatórios.
--
-- A CORREÇÃO: a verificar_senha_relatorio(p_usuario, p_senha), só do cadeado. Ela
-- faz o que a verificar_senha_admin faz com o usuário (mesma loja do login,
-- cadastro ativo, cargo gerente ou admin, a mesma tabela de tentativas, o mesmo
-- bloqueio e a mesma recusa para a senha errada) e ainda lê a permissão
-- Relatórios do cadastro na hora, como o app calcula: a do funcionário quando
-- ela existe, senão a do cargo nesta loja, senão o padrão do cargo. Responde
-- 'liberado', 'sem_permissao' (a senha confere, a permissão não) ou
-- 'senha_incorreta' (todo o resto, igual para usuário que não existe, cadastro
-- inativo, outro cargo, outra loja e senha errada). Só 'liberado' não conta
-- como falha.
--
-- O que se confere aqui:
--   1. o defeito: a verificar_senha_admin aceita o gerente sem Relatórios, e a
--      função nova não;
--   2. quem libera: o gerente com Relatórios pelo padrão do cargo, o
--      administrador, e o usuário com espaços e letras maiúsculas;
--   3. o gerente sem Relatórios pela exceção dele é recusado com
--      'sem_permissao', e conta como falha;
--   4. o cargo sem Relatórios na loja recusa o gerente, e a exceção que liga
--      vence o cargo; o cargo de outra loja não muda nada aqui;
--   5. o administrador com Relatórios desligado no cadastro é recusado, como o
--      app calcula;
--   6. a mesma resposta da senha errada para usuário que não existe, cadastro
--      inativo, caixa (mesmo com Relatórios na exceção), garçom e outra loja,
--      todas contando falha;
--   7. sem login, senha vazia e usuário vazio: recusa sem conferir nada; o
--      visitante não chama;
--   8. o limite de tentativas: 5 falhas no minuto bloqueiam a função nova, o
--      bloqueio é o mesmo da verificar_senha_admin (nos dois sentidos), o
--      acerto não apaga as falhas, a recusa por permissão também gasta o
--      limite, e a janela vencida libera de novo;
--   9. o catálogo: SECURITY DEFINER, o search_path fixo, só authenticated
--      executa;
--  10. a verificar_senha_admin e as conferências do cancelamento, da sangria e
--      do estoque continuam iguais: o corpo é o da 20270210, e as respostas
--      antes e depois de a 20270425 ser aplicada são as mesmas.
-- A 20270425 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set sangria_e_td043 `cat :raiz/supabase/migrations/20270210_sangria_com_autorizacao.sql`

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como_funcionario196(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- A função nova como quem está logado: a resposta, ou 'SQLSTATE mensagem'.
CREATE OR REPLACE FUNCTION teste.relatorio196(p_usuario text, p_senha text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.verificar_senha_relatorio(p_usuario, p_senha);
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- A verificar_senha_admin como quem está logado: 'true', 'false' ou o erro.
CREATE OR REPLACE FUNCTION teste.admin196(p_senha text, p_usuario text DEFAULT NULL) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.verificar_senha_admin(p_senha, p_usuario)::text;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- As falhas contadas para um login, e zerar a conta, lidas e gravadas como dono
-- do banco: a tabela não tem regra para o app.
CREATE OR REPLACE FUNCTION teste.falhas196(p_sub uuid) RETURNS integer LANGUAGE sql SECURITY DEFINER AS $$
  SELECT COALESCE((SELECT falhas FROM public.senha_admin_tentativas WHERE auth_id = p_sub), 0);
$$;
CREATE OR REPLACE FUNCTION teste.zerar196(p_sub uuid) RETURNS void LANGUAGE sql SECURITY DEFINER AS $$
  DELETE FROM public.senha_admin_tentativas WHERE auth_id = p_sub;
$$;
CREATE OR REPLACE FUNCTION teste.vencer_janela196(p_sub uuid) RETURNS void LANGUAGE sql SECURITY DEFINER AS $$
  UPDATE public.senha_admin_tentativas SET janela_inicio = now() - interval '61 seconds' WHERE auth_id = p_sub;
$$;
GRANT EXECUTE ON FUNCTION teste.como_funcionario196(text, uuid, uuid), teste.relatorio196(text, text), teste.admin196(text, text),
  teste.falhas196(uuid), teste.zerar196(uuid), teste.vencer_janela196(uuid)
  TO anon, authenticated;

-- Funcionários. Loja A: Carla (caixa, quem pede o Relatório), Gil (gerente,
-- Relatórios pelo padrão do cargo), Gina (gerente com Relatórios desligado na
-- exceção dela), Hugo (gerente com Relatórios ligado na exceção dele), Ana
-- (admin), Davi (admin com Relatórios desligado na exceção), Caio (caixa com
-- Relatórios ligado na exceção), Gabi (garçom) e Ivo (gerente desligado).
-- Loja B: Beto (gerente) e Bia (caixa).
CREATE OR REPLACE FUNCTION teste.funcionarios196() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email, encrypted_password) VALUES
    ('c1960000-0000-0000-0000-00000000000a', 'carla196@loja.test', extensions.crypt('senha-da-carla196', extensions.gen_salt('bf'))),
    ('c1960000-0000-0000-0000-00000000000b', 'gil196@loja.test',   extensions.crypt('senha-do-gil196', extensions.gen_salt('bf'))),
    ('c1960000-0000-0000-0000-00000000000c', 'gina196@loja.test',  extensions.crypt('senha-da-gina196', extensions.gen_salt('bf'))),
    ('c1960000-0000-0000-0000-00000000000d', 'hugo196@loja.test',  extensions.crypt('senha-do-hugo196', extensions.gen_salt('bf'))),
    ('c1960000-0000-0000-0000-00000000000e', 'ana196@loja.test',   extensions.crypt('senha-da-ana196', extensions.gen_salt('bf'))),
    ('c1960000-0000-0000-0000-00000000000f', 'davi196@loja.test',  extensions.crypt('senha-do-davi196', extensions.gen_salt('bf'))),
    ('c1960000-0000-0000-0000-000000000010', 'caio196@loja.test',  extensions.crypt('senha-do-caio196', extensions.gen_salt('bf'))),
    ('c1960000-0000-0000-0000-000000000011', 'gabi196@loja.test',  extensions.crypt('senha-da-gabi196', extensions.gen_salt('bf'))),
    ('c1960000-0000-0000-0000-000000000012', 'ivo196@loja.test',   extensions.crypt('senha-do-ivo196', extensions.gen_salt('bf'))),
    ('c1960000-0000-0000-0000-000000000013', 'beto196@loja.test',  extensions.crypt('senha-do-beto196', extensions.gen_salt('bf'))),
    ('c1960000-0000-0000-0000-000000000014', 'bia196@loja.test',   extensions.crypt('senha-da-bia196', extensions.gen_salt('bf')));
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id, permissions) VALUES
    (19601, 'Carla do Caixa',   'carla196', 'caixa',   true,  'aaaaaaaa-0000-0000-0000-000000000001', 'c1960000-0000-0000-0000-00000000000a', NULL),
    (19602, 'Gil Gerente',      'gil196',   'gerente', true,  'aaaaaaaa-0000-0000-0000-000000000001', 'c1960000-0000-0000-0000-00000000000b', NULL),
    (19603, 'Gina Gerente',     'gina196',  'gerente', true,  'aaaaaaaa-0000-0000-0000-000000000001', 'c1960000-0000-0000-0000-00000000000c', '{"relatorio": false}'),
    (19604, 'Hugo Gerente',     'hugo196',  'gerente', true,  'aaaaaaaa-0000-0000-0000-000000000001', 'c1960000-0000-0000-0000-00000000000d', '{"relatorio": true}'),
    (19605, 'Ana Admin',        'ana196',   'admin',   true,  'aaaaaaaa-0000-0000-0000-000000000001', 'c1960000-0000-0000-0000-00000000000e', NULL),
    (19606, 'Davi Admin',       'davi196',  'admin',   true,  'aaaaaaaa-0000-0000-0000-000000000001', 'c1960000-0000-0000-0000-00000000000f', '{"relatorio": false}'),
    (19607, 'Caio do Caixa',    'caio196',  'caixa',   true,  'aaaaaaaa-0000-0000-0000-000000000001', 'c1960000-0000-0000-0000-000000000010', '{"relatorio": true}'),
    (19608, 'Gabi Garçom',      'gabi196',  'garcom',  true,  'aaaaaaaa-0000-0000-0000-000000000001', 'c1960000-0000-0000-0000-000000000011', '{"relatorio": true}'),
    (19609, 'Ivo Desligado',    'ivo196',   'gerente', false, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1960000-0000-0000-0000-000000000012', NULL),
    (19610, 'Beto Gerente B',   'beto196',  'gerente', true,  'bbbbbbbb-0000-0000-0000-000000000002', 'c1960000-0000-0000-0000-000000000013', NULL),
    (19611, 'Bia do Caixa B',   'bia196',   'caixa',   true,  'bbbbbbbb-0000-0000-0000-000000000002', 'c1960000-0000-0000-0000-000000000014', NULL);
  -- O cargo de partida segue o padrão do app nas duas lojas: sem linha de
  -- outros cenários na matriz (a transação desfaz isto no fim).
  DELETE FROM public.role_permissions
   WHERE tenant_id IN ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002');
$$;

-- 1. O defeito: a verificar_senha_admin, que o cadeado usava, aceita a senha da
-- Gina, gerente com Relatórios desligado. A função nova, não.
BEGIN;
SELECT teste.funcionarios196();
SELECT teste.como_funcionario196('caixa', :A, 'c1960000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.admin196('senha-da-gina196', 'gina196') = 'true',
  '196.1 a verificar_senha_admin aceita a gerente sem Relatórios (o defeito do cadeado)');
SELECT teste.conferir(teste.relatorio196('gina196', 'senha-da-gina196') = 'sem_permissao',
  '196.1 a verificar_senha_relatorio recusa a gerente sem Relatórios');
ROLLBACK;

-- 2. Quem libera.
BEGIN;
SELECT teste.funcionarios196();
SELECT teste.como_funcionario196('caixa', :A, 'c1960000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.relatorio196('gil196', 'senha-do-gil196') = 'liberado',
  '196.2 o gerente com Relatórios pelo padrão do cargo libera');
SELECT teste.conferir(teste.relatorio196('hugo196', 'senha-do-hugo196') = 'liberado',
  '196.2 o gerente com Relatórios ligado na exceção dele libera');
SELECT teste.conferir(teste.relatorio196('ana196', 'senha-da-ana196') = 'liberado',
  '196.2 o administrador libera');
SELECT teste.conferir(teste.relatorio196('  GIL196 ', 'senha-do-gil196') = 'liberado',
  '196.2 o usuário com espaços e letras maiúsculas é o mesmo, como na verificar_senha_admin');
SELECT teste.conferir(teste.falhas196('c1960000-0000-0000-0000-00000000000a') = 0,
  '196.2 liberar não conta como falha');
ROLLBACK;

-- 3. A gerente sem Relatórios pela exceção dela: a senha confere, a permissão
-- não. A resposta é outra que a da senha errada, porque a senha certa de um
-- gerente já é confirmada hoje pela verificar_senha_admin; e conta como falha.
BEGIN;
SELECT teste.funcionarios196();
SELECT teste.como_funcionario196('caixa', :A, 'c1960000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.relatorio196('gina196', 'senha-da-gina196') = 'sem_permissao',
  '196.3 a gerente com Relatórios desligado na exceção dela é recusada por permissão');
SELECT teste.conferir(teste.falhas196('c1960000-0000-0000-0000-00000000000a') = 1,
  '196.3 a recusa por permissão conta como falha');
SELECT teste.conferir(teste.relatorio196('gina196', 'senha-errada') = 'senha_incorreta',
  '196.3 a senha errada da mesma gerente é só senha incorreta (não diz que falta a permissão)');
ROLLBACK;

-- 4. O cargo Gerente sem Relatórios nesta loja (Permissões por cargo): o Gil,
-- que segue o cargo, é recusado; o Hugo, com a exceção que liga, libera; o
-- administrador não muda. A matriz de outra loja não vale aqui.
BEGIN;
SELECT teste.funcionarios196();
INSERT INTO public.role_permissions (tenant_id, role, permissions) VALUES (:A, 'gerente', '{"relatorio": false, "pdv": true}');
SELECT teste.como_funcionario196('caixa', :A, 'c1960000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.relatorio196('gil196', 'senha-do-gil196') = 'sem_permissao',
  '196.4 com o cargo Gerente sem Relatórios, o gerente que segue o cargo é recusado');
SELECT teste.conferir(teste.relatorio196('hugo196', 'senha-do-hugo196') = 'liberado',
  '196.4 a exceção que liga Relatórios vence o cargo');
SELECT teste.conferir(teste.relatorio196('ana196', 'senha-da-ana196') = 'liberado',
  '196.4 o cargo Gerente não muda o administrador');
RESET ROLE;
DELETE FROM public.role_permissions WHERE tenant_id = :A;
INSERT INTO public.role_permissions (tenant_id, role, permissions) VALUES (:B, 'gerente', '{"relatorio": false}');
SELECT teste.zerar196('c1960000-0000-0000-0000-00000000000a');
SELECT teste.como_funcionario196('caixa', :A, 'c1960000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.relatorio196('gil196', 'senha-do-gil196') = 'liberado',
  '196.4 o cargo sem Relatórios de outra loja não muda o gerente desta');
RESET ROLE;
-- A matriz com a chave em outro formato que não true conta como sem a
-- permissão (só true vale sim), como as outras conferências do banco.
DELETE FROM public.role_permissions WHERE tenant_id IN (:A, :B);
INSERT INTO public.role_permissions (tenant_id, role, permissions) VALUES (:A, 'gerente', '{"relatorio": "sim"}');
SELECT teste.zerar196('c1960000-0000-0000-0000-00000000000a');
SELECT teste.como_funcionario196('caixa', :A, 'c1960000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.relatorio196('gil196', 'senha-do-gil196') = 'sem_permissao',
  '196.4 só true na matriz vale como a permissão');
ROLLBACK;

-- 5. O administrador com Relatórios desligado na exceção dele: o app calcula
-- que ele não tem a permissão (só Configurações é fixa do cargo), e o banco
-- segue o app.
BEGIN;
SELECT teste.funcionarios196();
SELECT teste.como_funcionario196('caixa', :A, 'c1960000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.relatorio196('davi196', 'senha-do-davi196') = 'sem_permissao',
  '196.5 o administrador com Relatórios desligado no cadastro é recusado por permissão');
ROLLBACK;

-- 6. A mesma resposta da senha errada para todo o resto, cada uma contando
-- falha. A conta é zerada entre os grupos para o limite não entrar aqui.
BEGIN;
SELECT teste.funcionarios196();
SELECT teste.como_funcionario196('caixa', :A, 'c1960000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.relatorio196('gil196', 'senha-errada') = 'senha_incorreta', '196.6 a senha errada');
SELECT teste.conferir(teste.relatorio196('ninguem196', 'senha-do-gil196') = 'senha_incorreta', '196.6 o usuário que não existe');
SELECT teste.conferir(teste.relatorio196('ivo196', 'senha-do-ivo196') = 'senha_incorreta', '196.6 o gerente com o cadastro inativo');
SELECT teste.conferir(teste.relatorio196('caio196', 'senha-do-caio196') = 'senha_incorreta',
  '196.6 o caixa, mesmo com Relatórios ligado na exceção dele');
SELECT teste.conferir(teste.falhas196('c1960000-0000-0000-0000-00000000000a') = 4, '196.6 as quatro contaram como falha');
SELECT teste.zerar196('c1960000-0000-0000-0000-00000000000a');
SELECT teste.conferir(teste.relatorio196('gabi196', 'senha-da-gabi196') = 'senha_incorreta',
  '196.6 o garçom, mesmo com Relatórios ligado na exceção dele');
SELECT teste.conferir(teste.relatorio196('beto196', 'senha-do-beto196') = 'senha_incorreta',
  '196.6 o gerente de outra loja, com a senha certa');
SELECT teste.conferir(teste.relatorio196('carla196', 'senha-da-carla196') = 'senha_incorreta',
  '196.6 a própria caixa, com a própria senha');
SELECT teste.conferir(teste.falhas196('c1960000-0000-0000-0000-00000000000a') = 3, '196.6 as três contaram como falha');
SELECT teste.zerar196('c1960000-0000-0000-0000-00000000000a');
-- Do outro lado: a caixa da loja B não libera com a senha do gerente da loja A.
SELECT teste.como_funcionario196('caixa', :B, 'c1960000-0000-0000-0000-000000000014');
SELECT teste.conferir(teste.relatorio196('gil196', 'senha-do-gil196') = 'senha_incorreta',
  '196.6 a caixa de outra loja não libera com a senha do gerente desta');
SELECT teste.conferir(teste.relatorio196('beto196', 'senha-do-beto196') = 'liberado',
  '196.6 e libera com a do gerente da loja dela');
ROLLBACK;

-- 7. Sem login, senha vazia e usuário vazio: recusa sem conferir nada nem
-- contar, como a verificar_senha_admin com a senha vazia. O visitante (anon)
-- não chama.
BEGIN;
SELECT teste.funcionarios196();
SELECT teste.como_funcionario196('caixa', :A, 'c1960000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.relatorio196('gil196', '') = 'senha_incorreta', '196.7 a senha vazia');
SELECT teste.conferir(teste.relatorio196('gil196', NULL) = 'senha_incorreta', '196.7 a senha nula');
SELECT teste.conferir(teste.relatorio196('  ', 'senha-do-gil196') = 'senha_incorreta', '196.7 o usuário vazio');
SELECT teste.conferir(teste.relatorio196(NULL, 'senha-do-gil196') = 'senha_incorreta', '196.7 o usuário nulo');
SELECT teste.conferir(teste.falhas196('c1960000-0000-0000-0000-00000000000a') = 0, '196.7 nada disso conta falha, porque nada foi conferido');
SELECT set_config('request.jwt.claims', json_build_object('role', 'authenticated',
  'app_metadata', json_build_object('gastro_role', 'caixa', 'tenant_id', 'aaaaaaaa-0000-0000-0000-000000000001'))::text, true);
SELECT teste.conferir(teste.relatorio196('gil196', 'senha-do-gil196') = 'senha_incorreta', '196.7 sem login (sem sub), recusa');
ROLLBACK;
-- O visitante numa transação só dele, como o PostgREST faz: dentro da mesma
-- transação, o PL/pgSQL guarda a chamada já conferida com o papel anterior, e a
-- troca de papel no meio não seria a prova.
BEGIN;
SELECT teste.funcionarios196();
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.relatorio196('gil196', 'senha-do-gil196') = '42501 permission denied for function verificar_senha_relatorio',
  '196.7 o visitante não chama a função');
ROLLBACK;

-- 8. O limite de tentativas é o mesmo da verificar_senha_admin, na mesma
-- tabela: 5 falhas por minuto por login, somadas entre as funções.
BEGIN;
SELECT teste.funcionarios196();
SELECT teste.como_funcionario196('caixa', :A, 'c1960000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.relatorio196('gil196', 'errada-1') = 'senha_incorreta'
                  AND teste.relatorio196('gil196', 'errada-2') = 'senha_incorreta'
                  AND teste.relatorio196('gil196', 'errada-3') = 'senha_incorreta'
                  AND teste.relatorio196('gil196', 'errada-4') = 'senha_incorreta'
                  AND teste.relatorio196('gil196', 'errada-5') = 'senha_incorreta',
  '196.8 cinco senhas erradas pela função nova');
SELECT teste.conferir(teste.relatorio196('gil196', 'senha-do-gil196') = 'P0001 Muitas tentativas de senha. Aguarde um minuto e tente novamente.',
  '196.8 na sexta, nem a senha certa libera: o bloqueio vale na função nova');
SELECT teste.conferir(teste.admin196('senha-do-gil196', 'gil196') = 'P0001 Muitas tentativas de senha. Aguarde um minuto e tente novamente.',
  '196.8 e o bloqueio é o mesmo da verificar_senha_admin (cancelamento, sangria e estoque esperam junto)');
SELECT teste.vencer_janela196('c1960000-0000-0000-0000-00000000000a');
SELECT teste.conferir(teste.relatorio196('gil196', 'senha-do-gil196') = 'liberado',
  '196.8 vencida a janela de um minuto, a senha certa volta a liberar');
ROLLBACK;

BEGIN;
SELECT teste.funcionarios196();
SELECT teste.como_funcionario196('caixa', :A, 'c1960000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.admin196('errada-1', 'gil196') = 'false'
                  AND teste.admin196('errada-2') = 'false'
                  AND teste.admin196('errada-3', 'gil196') = 'false'
                  AND teste.relatorio196('gil196', 'errada-4') = 'senha_incorreta',
  '196.8 três erradas pela verificar_senha_admin e uma pela nova');
SELECT teste.conferir(teste.relatorio196('gil196', 'senha-do-gil196') = 'liberado',
  '196.8 a certa libera com quatro falhas no minuto');
SELECT teste.conferir(teste.falhas196('c1960000-0000-0000-0000-00000000000a') = 4,
  '196.8 o acerto não apagou as quatro falhas (TD043)');
SELECT teste.conferir(teste.relatorio196('gina196', 'senha-da-gina196') = 'sem_permissao',
  '196.8 a recusa por permissão é a quinta falha');
SELECT teste.conferir(teste.relatorio196('gil196', 'senha-do-gil196') = 'P0001 Muitas tentativas de senha. Aguarde um minuto e tente novamente.',
  '196.8 e bloqueia: intercalar acerto e senha sem permissão não escapa do limite');
SELECT teste.conferir(teste.admin196('senha-do-gil196', 'gil196') = 'P0001 Muitas tentativas de senha. Aguarde um minuto e tente novamente.',
  '196.8 a falha da função nova bloqueia também a verificar_senha_admin');
ROLLBACK;

-- 9. O catálogo.
SELECT teste.conferir((SELECT p.prosecdef AND p.provolatile = 'v' AND p.prorettype = 'text'::regtype
                              AND p.proconfig = ARRAY['search_path=public, auth, extensions']
                         FROM pg_proc p WHERE p.oid = 'public.verificar_senha_relatorio(text, text)'::regprocedure),
  '196.9 SECURITY DEFINER, VOLATILE, devolve texto, com o search_path fixo da verificar_senha_admin');
SELECT teste.conferir(has_function_privilege('authenticated', 'public.verificar_senha_relatorio(text, text)', 'EXECUTE')
                  AND NOT has_function_privilege('anon', 'public.verificar_senha_relatorio(text, text)', 'EXECUTE')
                  AND NOT has_function_privilege('public', 'public.verificar_senha_relatorio(text, text)', 'EXECUTE'),
  '196.9 só authenticated executa (nem PUBLIC nem anon)');
SELECT teste.conferir((SELECT array_agg(p.proargnames ORDER BY p.oid) FROM pg_proc p
                        WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'verificar_senha_relatorio')
                      = ARRAY[ARRAY['p_usuario', 'p_senha']],
  '196.9 uma assinatura só, (p_usuario, p_senha)');

-- 10. A verificar_senha_admin não muda: o corpo é o da 20270210, linha a linha.
CREATE OR REPLACE FUNCTION teste.corpo196(p_texto text, p_nome text) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $fn$
DECLARE
  v_resto text := substr(p_texto, strpos(p_texto, 'CREATE OR REPLACE FUNCTION public.' || p_nome || '('));
BEGIN
  IF strpos(p_texto, 'CREATE OR REPLACE FUNCTION public.' || p_nome || '(') = 0 THEN
    RAISE EXCEPTION 'FALHOU: a definição de % não foi achada no texto', p_nome;
  END IF;
  v_resto := substr(v_resto, strpos(v_resto, 'AS $$') + 5);
  RETURN substr(v_resto, 1, strpos(v_resto, '$$;') - 1);
END $fn$;
SELECT teste.conferir((SELECT p.prosrc FROM pg_proc p WHERE p.oid = 'public.verificar_senha_admin(text, text)'::regprocedure)
                      = teste.corpo196(:'sangria_e_td043', 'verificar_senha_admin'),
  '196.10 o corpo da verificar_senha_admin é o da 20270210');
SELECT teste.conferir((SELECT p.prosecdef AND p.proconfig = ARRAY['search_path=public, auth, extensions']
                         FROM pg_proc p WHERE p.oid = 'public.verificar_senha_admin(text, text)'::regprocedure)
                  AND has_function_privilege('authenticated', 'public.verificar_senha_admin(text, text)', 'EXECUTE')
                  AND NOT has_function_privilege('anon', 'public.verificar_senha_admin(text, text)', 'EXECUTE'),
  '196.10 e a verificar_senha_admin segue SECURITY DEFINER, com o mesmo search_path e só para authenticated');

-- As respostas das conferências de senha do cancelamento e da sangria
-- (verificar_senha_admin, autorizador_pela_senha) e do estoque
-- (estoque_autorizador_pela_senha), com as falhas contadas, para cada senha.
-- Chamadas como dono do banco, com o JWT da caixa: as duas últimas não são
-- chamáveis pelo app, só pelas funções do cancelamento, da sangria e do estoque.
CREATE OR REPLACE FUNCTION teste.respostas196() RETURNS TABLE (caso text, resposta text, falhas integer) LANGUAGE plpgsql AS $$
DECLARE
  v_caixa constant uuid := 'c1960000-0000-0000-0000-00000000000a';
  v_caso  record;
  v_resp  text;
BEGIN
  FOR v_caso IN
    SELECT * FROM (VALUES
      (1, 'admin', 'senha-do-gil196', 'gil196'), (2, 'admin', 'senha-da-gina196', 'gina196'),
      (3, 'admin', 'senha-da-ana196', 'ana196'), (4, 'admin', 'senha-do-davi196', 'davi196'),
      (5, 'admin', 'errada', 'gil196'), (6, 'admin', 'senha-do-caio196', 'caio196'),
      (7, 'admin', 'senha-do-ivo196', 'ivo196'), (8, 'admin', 'senha-do-beto196', 'beto196'),
      (9, 'admin', 'senha-da-gina196', NULL), (10, 'admin', 'errada', NULL),
      (11, 'autorizador', 'senha-do-gil196', NULL), (12, 'autorizador', 'senha-da-gina196', NULL),
      (13, 'autorizador', 'senha-do-davi196', NULL), (14, 'autorizador', 'errada', NULL),
      (15, 'autorizador', 'senha-do-caio196', NULL),
      (16, 'estoque', 'senha-do-gil196', NULL), (17, 'estoque', 'senha-da-gina196', NULL),
      (18, 'estoque', 'senha-do-davi196', NULL), (19, 'estoque', 'errada', NULL)
    ) AS c(n, funcao, senha, usuario) ORDER BY n
  LOOP
    DELETE FROM public.senha_admin_tentativas WHERE auth_id = v_caixa;
    PERFORM teste.como_funcionario196('caixa', 'aaaaaaaa-0000-0000-0000-000000000001', v_caixa);
    v_resp := CASE v_caso.funcao
      WHEN 'admin'       THEN public.verificar_senha_admin(v_caso.senha, v_caso.usuario)::text
      WHEN 'autorizador' THEN public.autorizador_pela_senha(v_caso.senha)
      ELSE public.estoque_autorizador_pela_senha(v_caso.senha)::text
    END;
    caso := v_caso.n || ' ' || v_caso.funcao || ' ' || v_caso.senha || ' ' || coalesce(v_caso.usuario, '(sem usuário)');
    resposta := coalesce(v_resp, '(nada)');
    falhas := teste.falhas196(v_caixa);
    RETURN NEXT;
  END LOOP;
END $$;

-- Antes: sem a função desta rodada, como o banco está antes da 20270425. Depois:
-- com a 20270425 aplicada por cima. As respostas e as falhas são as mesmas, e o
-- catálogo das funções e das regras de acesso muda só na função nova.
BEGIN;
SELECT teste.funcionarios196();
DROP FUNCTION public.verificar_senha_relatorio(text, text);
CREATE TEMP TABLE antes196 ON COMMIT DROP AS SELECT * FROM teste.respostas196();
CREATE TEMP TABLE catalogo_antes196 ON COMMIT DROP AS
  SELECT p.oid::regprocedure::text AS funcao, md5(pg_get_functiondef(p.oid)) AS definicao, coalesce(p.proacl::text, '') AS acesso
    FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f'
  UNION ALL
  SELECT 'regra ' || schemaname || '.' || tablename || '.' || policyname, md5(coalesce(qual, '') || '|' || coalesce(with_check, '') || '|' || cmd || '|' || permissive), roles::text
    FROM pg_policies;
\i :raiz/supabase/migrations/20270425_relatorio_so_quem_tem_a_permissao.sql
CREATE TEMP TABLE depois196 ON COMMIT DROP AS SELECT * FROM teste.respostas196();
CREATE TEMP TABLE catalogo_depois196 ON COMMIT DROP AS
  SELECT p.oid::regprocedure::text AS funcao, md5(pg_get_functiondef(p.oid)) AS definicao, coalesce(p.proacl::text, '') AS acesso
    FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f'
  UNION ALL
  SELECT 'regra ' || schemaname || '.' || tablename || '.' || policyname, md5(coalesce(qual, '') || '|' || coalesce(with_check, '') || '|' || cmd || '|' || permissive), roles::text
    FROM pg_policies;
SELECT teste.conferir((SELECT count(*) FROM antes196) = 19
                  AND NOT EXISTS (SELECT * FROM antes196 EXCEPT SELECT * FROM depois196)
                  AND NOT EXISTS (SELECT * FROM depois196 EXCEPT SELECT * FROM antes196),
  '196.10 as respostas do cancelamento, da sangria e do estoque são as mesmas antes e depois da 20270425');
SELECT teste.conferir((SELECT resposta FROM antes196 WHERE caso LIKE '2 admin %') = 'true'
                  AND (SELECT resposta FROM antes196 WHERE caso LIKE '12 autorizador %') = 'Gina Gerente'
                  AND (SELECT resposta FROM antes196 WHERE caso LIKE '17 estoque %') = '19603',
  '196.10 a gerente sem Relatórios continua autorizando o cancelamento, a sangria e o estoque');
SELECT teste.conferir(NOT EXISTS (SELECT * FROM catalogo_antes196 EXCEPT SELECT * FROM catalogo_depois196)
                  AND (SELECT array_agg(funcao) FROM (SELECT * FROM catalogo_depois196 EXCEPT SELECT * FROM catalogo_antes196) n)
                      = ARRAY['verificar_senha_relatorio(text,text)'],
  '196.10 a 20270425 só cria a verificar_senha_relatorio: nenhuma outra função nem regra de acesso muda');
ROLLBACK;
