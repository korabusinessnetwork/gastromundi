-- Cenários da 20270220 (rodada 220, frente 4 do raio-x do Jarvas de
-- 2026-12-20): a trilha de eventos do Jarvas honesta.
--
-- OS DEFEITOS: qualquer pessoa logada gravava evento com qualquer autor (o
-- operator_id era o texto do navegador); a gerência podia reescrever tipo,
-- payload e autor de qualquer evento, inclusive o registro de quem viu o CPF de
-- um cliente; o payload não tinha limite; o nome do cliente ficava nos eventos
-- para sempre, e anonimizar o cliente não alcançava; a tabela crescia sem
-- limite e carregava a coluna processado e o índice dela, sem uso.
--
-- O que se confere aqui:
--   1. o autor e a hora vêm do login de quem grava pelo app; quem não tem
--      cadastro grava sem autor; o servidor grava o que mandar; o gatilho
--      nunca recusa a gravação da aba velha;
--   2. ninguém do app reescreve nem apaga evento (gerente e admin), e são as
--      RESTRICTIVE que recusam; o isolamento por estabelecimento continua;
--   3. o payload tem limite de 8192 bytes;
--   4. cliente.criado entra sem o nome, e anonimizar o cliente tira o nome dos
--      eventos dele, só no estabelecimento dele;
--   5. a limpeza apaga o que passou de 90 dias, menos o registro de quem viu o
--      documento, que fica 1 ano; recusa prazos curtos; só o servidor chama;
--   6. a limpeza anda em lotes, do mais antigo para o mais novo, todo dia;
--   7. a coluna processado e o índice dela saíram;
--   8. o gatilho do autor roda com o login de quem grava, e a limpeza do nome
--      roda como dono, as duas com o search_path fixo;
--   9. o número do evento (id) também é do banco para quem grava pelo app: um
--      estabelecimento não trava a trilha dos outros mandando ids à frente da
--      contagem, e a recusa de chave repetida não conta nada (ajuste 1 da
--      revisão);
--  10. a migration para, alto, antes de criar o gatilho, quando a sequência
--      do número do evento não pertence à coluna ou o app não pode usá-la
--      (ajuste 2 da revisão);
--  11. ids plantados antes da migration: a conferência da seção 7 do spec acha,
--      só lendo, e a correção da pendência do dono devolve a gravação (ajuste 2
--      da revisão);
--  12. o evento guarda o login de quem grava (operator_auth_id), que a admin não
--      troca na tela de Usuários: trocar ou reaproveitar o usuário de acesso não
--      muda quem viu o CPF nem quem cancelou (ajuste da revisão de segurança);
--  13. tipo e modulo têm limite de tamanho, como o payload (ajuste da revisão
--      de segurança).
-- A 20270220 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como_funcionario111(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- Sem JWT: quem grava é o dono do banco (o servidor, o pg_cron, o SQL Editor).
CREATE OR REPLACE FUNCTION teste.como_servidor111() RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', '', true);
$$;
-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa111(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- Executa como quem chama e devolve quantas linhas o comando pegou.
CREATE OR REPLACE FUNCTION teste.linhas111(p_sql text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  v_linhas integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  RETURN v_linhas;
END $$;
GRANT EXECUTE ON FUNCTION teste.como_funcionario111(text, uuid, uuid), teste.como_servidor111(),
  teste.recusa111(text), teste.linhas111(text) TO anon, authenticated;

-- Funcionários. Loja A: Carla (caixa), Gil (gerente) e Ana (admin). Loja B:
-- Beto (gerente). O login c111...0f não tem cadastro em users.
CREATE OR REPLACE FUNCTION teste.funcionarios111() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email, encrypted_password) VALUES
    ('c1110000-0000-0000-0000-00000000000a', 'caixa111@loja.test', extensions.crypt('senha-da-carla-111', extensions.gen_salt('bf'))),
    ('c1110000-0000-0000-0000-00000000000b', 'gerente111@loja.test', extensions.crypt('senha-do-gil-111', extensions.gen_salt('bf'))),
    ('c1110000-0000-0000-0000-00000000000c', 'admin111@loja.test', extensions.crypt('senha-da-ana-111', extensions.gen_salt('bf'))),
    ('c1110000-0000-0000-0000-00000000000d', 'gerenteb111@loja.test', extensions.crypt('senha-do-beto-111', extensions.gen_salt('bf')));
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id) VALUES
    (11101, 'Carla do Caixa 111', 'carla111', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1110000-0000-0000-0000-00000000000a'),
    (11102, 'Gil Gerente 111', 'gil111', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1110000-0000-0000-0000-00000000000b'),
    (11103, 'Ana Admin 111', 'ana111', 'admin', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1110000-0000-0000-0000-00000000000c'),
    (11104, 'Beto Gerente B 111', 'beto111', 'gerente', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1110000-0000-0000-0000-00000000000d');
$$;
GRANT EXECUTE ON FUNCTION teste.funcionarios111() TO anon, authenticated;

-- 1. O defeito: o caixa grava um cancelamento em nome do gerente. O autor
-- gravado é o do login, e a hora é a do banco. Gravações com as mesmas colunas
-- que o app manda hoje (tipo, modulo, payload, operator_id), como a aba velha.
BEGIN;
SELECT teste.funcionarios111();
SELECT teste.como_funcionario111('caixa', :A, 'c1110000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
INSERT INTO public.jarvas_eventos (tipo, modulo, payload, operator_id)
  VALUES ('pedido.cancelado', 'pedidos', '{"marca": "e1a-111", "itens": 2}', 'gil111');
INSERT INTO public.jarvas_eventos (tipo, modulo, payload, operator_id, created_at)
  VALUES ('pedido.cancelado', 'pedidos', '{"marca": "e1b-111", "itens": 1}', NULL, now() + interval '10 years');
RESET ROLE;
SELECT teste.conferir((SELECT operator_id FROM public.jarvas_eventos WHERE payload ->> 'marca' = 'e1a-111') = 'carla111',
  '1. o autor gravado é o do login, não o que o navegador mandou (o defeito)');
SELECT teste.conferir((SELECT operator_id FROM public.jarvas_eventos WHERE payload ->> 'marca' = 'e1b-111') = 'carla111',
  '1. sem autor mandado, o banco preenche pelo login');
SELECT teste.conferir((SELECT created_at = now() FROM public.jarvas_eventos WHERE payload ->> 'marca' = 'e1b-111'),
  '1. a hora é a do banco: a data mandada pelo navegador não vale, e a limpeza não é driblada');
-- Login sem cadastro em users: grava (o gatilho não recusa), sem o autor que mandou.
SELECT teste.como_funcionario111('caixa', :A, 'c1110000-0000-0000-0000-00000000000f'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa111($$INSERT INTO public.jarvas_eventos (tipo, modulo, payload, operator_id)
                                         VALUES ('venda.finalizada', 'pdv', '{"marca": "e1c-111"}', 'gil111')$$) IS NULL,
  '1. quem não tem cadastro grava, o gatilho nunca recusa');
RESET ROLE;
SELECT teste.conferir((SELECT operator_id IS NULL FROM public.jarvas_eventos WHERE payload ->> 'marca' = 'e1c-111'),
  '1. e o autor fica vazio, não o que o navegador mandou');
-- O servidor (sem o papel do app) grava o autor e a hora que mandar, como antes.
SELECT teste.como_servidor111();
INSERT INTO public.jarvas_eventos (tipo, modulo, payload, operator_id, tenant_id, created_at)
  VALUES ('financeiro.conta.vencida', 'financeiro', '{"marca": "e1d-111"}', 'motor-111', :A, now() - interval '3 days');
SELECT teste.conferir((SELECT operator_id = 'motor-111' AND created_at = now() - interval '3 days'
                         FROM public.jarvas_eventos WHERE payload ->> 'marca' = 'e1d-111'),
  '1. o servidor grava o autor e a hora que mandar, como antes');
ROLLBACK;

-- 2. Ninguém do app reescreve nem apaga evento. A regra de UPDATE da gerência
-- saiu, e as RESTRICTIVE jarvas_eventos_sem_update e jarvas_eventos_sem_delete
-- recusam mesmo com uma regra permissiva nova para tudo.
BEGIN;
SELECT teste.funcionarios111();
INSERT INTO public.jarvas_eventos (tipo, modulo, payload, operator_id, tenant_id) VALUES
  ('cliente.documento_visualizado', 'clientes', '{"cliente_id": "c1110000-0000-0000-0000-0000000000c1", "marca": "e2a-111"}', 'carla111', :A),
  ('pedido.cancelado', 'pedidos', '{"marca": "e2b-111", "itens": 3}', 'carla111', :A);
SELECT teste.como_funcionario111('gerente', :A, 'c1110000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) FROM public.jarvas_eventos WHERE payload ->> 'marca' LIKE 'e2_-111') = 2,
  '2. o gerente lê os eventos do estabelecimento, como antes');
SELECT teste.conferir(teste.linhas111($$UPDATE public.jarvas_eventos SET operator_id = 'gil111' WHERE payload ->> 'marca' = 'e2a-111'$$) = 0,
  '2. o gerente não troca quem viu o CPF de um cliente (o defeito)');
SELECT teste.conferir(teste.linhas111($$UPDATE public.jarvas_eventos SET tipo = 'cliente.atualizado', payload = '{}' WHERE payload ->> 'marca' LIKE 'e2_-111'$$) = 0,
  '2. nem o tipo nem o payload de evento nenhum');
SELECT teste.conferir(teste.linhas111($$DELETE FROM public.jarvas_eventos WHERE payload ->> 'marca' LIKE 'e2_-111'$$) = 0,
  '2. nem apaga evento');
RESET ROLE;
SELECT teste.como_funcionario111('admin', :A, 'c1110000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas111($$UPDATE public.jarvas_eventos SET operator_id = 'ana111', payload = payload - 'itens' WHERE payload ->> 'marca' LIKE 'e2_-111'$$) = 0
                  AND teste.linhas111($$DELETE FROM public.jarvas_eventos WHERE payload ->> 'marca' LIKE 'e2_-111'$$) = 0,
  '2. a admin também não reescreve nem apaga');
RESET ROLE;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'jarvas_eventos' AND policyname = 'jarvas_eventos_update_gerencia'),
  '2. a regra de UPDATE da gerência saiu');
SELECT teste.conferir((SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'jarvas_eventos'
                        AND permissive = 'RESTRICTIVE' AND qual = 'false'
                        AND policyname IN ('jarvas_eventos_sem_update', 'jarvas_eventos_sem_delete')) = 2,
  '2. as travas de UPDATE e DELETE são RESTRICTIVE');
-- Prova de que são as RESTRICTIVE que recusam: com uma permissiva para tudo, nada muda.
CREATE POLICY teste_tudo111 ON public.jarvas_eventos FOR ALL USING (true) WITH CHECK (true);
SELECT teste.como_funcionario111('gerente', :A, 'c1110000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas111($$UPDATE public.jarvas_eventos SET operator_id = 'gil111' WHERE payload ->> 'marca' LIKE 'e2_-111'$$) = 0
                  AND teste.linhas111($$DELETE FROM public.jarvas_eventos WHERE payload ->> 'marca' LIKE 'e2_-111'$$) = 0,
  '2. mesmo com uma regra permissiva nova para tudo, as RESTRICTIVE recusam UPDATE e DELETE');
RESET ROLE;
DROP POLICY teste_tudo111 ON public.jarvas_eventos;
SELECT teste.conferir((SELECT bool_and(operator_id = 'carla111') AND count(*) = 2
                         FROM public.jarvas_eventos WHERE payload ->> 'marca' LIKE 'e2_-111'),
  '2. e os eventos continuam como foram gravados');
-- O isolamento por estabelecimento continua.
SELECT teste.como_funcionario111('gerente', :B, 'c1110000-0000-0000-0000-00000000000d'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) FROM public.jarvas_eventos WHERE payload ->> 'marca' LIKE 'e2_-111') = 0,
  '2. o gerente da loja B não lê os eventos da loja A');
SELECT teste.conferir(teste.recusa111($$INSERT INTO public.jarvas_eventos (tipo, modulo, payload, tenant_id)
                                         VALUES ('venda.finalizada', 'pdv', '{"marca": "e2c-111"}', 'aaaaaaaa-0000-0000-0000-000000000001')$$) LIKE '42501%',
  '2. nem grava evento na loja A');
RESET ROLE;
SELECT teste.como_funcionario111('caixa', :A, 'c1110000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) FROM public.jarvas_eventos WHERE payload ->> 'marca' LIKE 'e2_-111') = 0,
  '2. o caixa continua sem ler a trilha');
RESET ROLE;
ROLLBACK;

-- 3. O payload tem limite: '{"x": "' + n letras + '"}' tem n + 9 bytes.
BEGIN;
SELECT teste.funcionarios111();
SELECT teste.como_funcionario111('caixa', :A, 'c1110000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa111($$INSERT INTO public.jarvas_eventos (tipo, modulo, payload)
                                         VALUES ('venda.finalizada', 'pdv', jsonb_build_object('x', repeat('a', 8184)))$$) LIKE '23514%',
  '3. o payload com 8193 bytes é recusado (o defeito)');
SELECT teste.conferir(teste.recusa111($$INSERT INTO public.jarvas_eventos (tipo, modulo, payload)
                                         VALUES ('venda.finalizada', 'pdv', jsonb_build_object('x', repeat('a', 8183)))$$) IS NULL,
  '3. o de 8192 bytes entra');
SELECT teste.conferir(teste.recusa111($$INSERT INTO public.jarvas_eventos (tipo, modulo, payload, operator_id)
                                         VALUES ('venda.gravacao.incompleta', 'pdv',
                                                 jsonb_build_object('venda_id', 'v-111', 'etapa', 'vendas', 'erro', repeat('erro longo ', 200)), 'carla111')$$) IS NULL,
  '3. o maior evento de verdade (um erro longo do banco) entra com folga');
RESET ROLE;
ROLLBACK;

-- 4. O nome do cliente. cliente.criado entra sem o nome, mesmo da aba velha.
-- Anonimizar o cliente tira o nome dos eventos dele, só no estabelecimento dele.
BEGIN;
SELECT teste.funcionarios111();
INSERT INTO public.clientes (id, nome, telefone, tenant_id) VALUES
  ('c1110000-0000-0000-0000-0000000000c1', 'Cliente Um 111', '11911110001', :A),
  ('c1110000-0000-0000-0000-0000000000c2', 'Cliente Dois 111', '11911110002', :A);
SELECT teste.como_funcionario111('caixa', :A, 'c1110000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
INSERT INTO public.jarvas_eventos (tipo, modulo, payload, operator_id)
  VALUES ('cliente.criado', 'clientes', '{"cliente_id": "c1110000-0000-0000-0000-0000000000c1", "nome": "Cliente Um 111", "marca": "e4n-111"}', 'carla111');
RESET ROLE;
SELECT teste.conferir((SELECT NOT (payload ? 'nome') AND payload ->> 'cliente_id' = 'c1110000-0000-0000-0000-0000000000c1'
                         FROM public.jarvas_eventos WHERE payload ->> 'marca' = 'e4n-111'),
  '4. cliente.criado entra sem o nome, mesmo vindo da aba velha, e com o cliente_id (o defeito)');
-- Eventos de antes da migration, com o nome (como os 3 de produção), e um da
-- loja B com o mesmo cliente_id, forjado: o dono do banco põe o nome por fora.
SELECT teste.como_servidor111();
INSERT INTO public.jarvas_eventos (tipo, modulo, payload, operator_id, tenant_id) VALUES
  ('cliente.criado', 'clientes', '{"cliente_id": "c1110000-0000-0000-0000-0000000000c1", "marca": "e4a-111"}', 'carla111', :A),
  ('cliente.criado', 'clientes', '{"cliente_id": "c1110000-0000-0000-0000-0000000000c2", "marca": "e4b-111"}', 'carla111', :A),
  ('cliente.atualizado', 'clientes', '{"cliente_id": "c1110000-0000-0000-0000-0000000000c1", "marca": "e4c-111"}', 'carla111', :A),
  ('cliente.criado', 'clientes', '{"cliente_id": "c1110000-0000-0000-0000-0000000000c1", "marca": "e4d-111"}', 'beto111', :B);
UPDATE public.jarvas_eventos SET payload = payload || '{"nome": "Nome Antigo 111"}' WHERE payload ->> 'marca' IN ('e4a-111', 'e4b-111', 'e4c-111', 'e4d-111');
-- Editar outro cliente (sem anonimizar) não mexe nos eventos.
SELECT teste.como_funcionario111('caixa', :A, 'c1110000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas111($$UPDATE public.clientes SET telefone = '11911119999', updated_at = now() WHERE id = 'c1110000-0000-0000-0000-0000000000c2'$$) = 1,
  '4. o caixa edita outro cliente, como o app faz');
RESET ROLE;
-- O gerente anonimiza o Cliente Um exatamente como o app (anonimizarCliente).
SELECT teste.como_funcionario111('gerente', :A, 'c1110000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas111($$UPDATE public.clientes SET anonimizado = true, nome = 'Cliente removido', telefone = NULL, documento = NULL,
                                          documento_tipo = NULL, endereco = NULL, observacoes = NULL, updated_at = now()
                                        WHERE id = 'c1110000-0000-0000-0000-0000000000c1'$$) = 1,
  '4. a gerência anonimiza o cliente, como o app faz');
RESET ROLE;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.jarvas_eventos
                                   WHERE tenant_id = :A AND payload ->> 'cliente_id' = 'c1110000-0000-0000-0000-0000000000c1' AND payload ? 'nome'),
  '4. o nome do cliente anonimizado sai dos eventos dele (o defeito)');
SELECT teste.conferir((SELECT count(*) FROM public.jarvas_eventos WHERE payload ->> 'marca' IN ('e4a-111', 'e4c-111', 'e4n-111')
                         AND payload ->> 'cliente_id' = 'c1110000-0000-0000-0000-0000000000c1') = 3,
  '4. os eventos continuam, com o cliente_id, só sem o nome');
SELECT teste.conferir((SELECT payload ->> 'nome' = 'Nome Antigo 111' FROM public.jarvas_eventos WHERE payload ->> 'marca' = 'e4b-111'),
  '4. o nome de outro cliente, editado sem anonimizar, fica');
SELECT teste.conferir((SELECT payload ->> 'nome' = 'Nome Antigo 111' FROM public.jarvas_eventos WHERE payload ->> 'marca' = 'e4d-111'),
  '4. o evento de outro estabelecimento não é tocado, nem com o mesmo cliente_id');
SELECT teste.conferir((SELECT operator_id = 'carla111' FROM public.jarvas_eventos WHERE payload ->> 'marca' = 'e4a-111'),
  '4. tirar o nome não troca o autor do evento');
ROLLBACK;

-- 5. A limpeza: 90 dias, e 1 ano para o registro de quem viu o documento.
BEGIN;
SELECT teste.funcionarios111();
INSERT INTO public.jarvas_eventos (tipo, modulo, payload, operator_id, tenant_id, created_at) VALUES
  ('venda.finalizada', 'pdv', '{"marca": "e5a-111"}', 'carla111', :A, now() - interval '91 days'),
  ('venda.finalizada', 'pdv', '{"marca": "e5b-111"}', 'carla111', :A, now() - interval '89 days'),
  ('cliente.documento_visualizado', 'clientes', '{"marca": "e5c-111"}', 'carla111', :A, now() - interval '200 days'),
  ('cliente.documento_visualizado', 'clientes', '{"marca": "e5d-111"}', 'carla111', :A, now() - interval '366 days'),
  ('venda.finalizada', 'pdv', '{"marca": "e5e-111"}', 'beto111', :B, now() - interval '120 days');
SELECT teste.conferir(public.limpar_jarvas_eventos(90, 365, 100000) >= 3,
  '5. a limpeza roda como o agendamento chama (o defeito: não havia limpeza)');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.jarvas_eventos WHERE payload ->> 'marca' = 'e5a-111'),
  '5. o evento com mais de 90 dias sai');
SELECT teste.conferir(EXISTS (SELECT 1 FROM public.jarvas_eventos WHERE payload ->> 'marca' = 'e5b-111'),
  '5. o de 89 dias fica');
SELECT teste.conferir(EXISTS (SELECT 1 FROM public.jarvas_eventos WHERE payload ->> 'marca' = 'e5c-111'),
  '5. quem viu o documento de um cliente há 200 dias continua registrado');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.jarvas_eventos WHERE payload ->> 'marca' = 'e5d-111'),
  '5. e o registro sai depois de 1 ano');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.jarvas_eventos WHERE payload ->> 'marca' = 'e5e-111'),
  '5. a limpeza vale para todos os estabelecimentos');
SELECT teste.conferir(teste.recusa111($$SELECT public.limpar_jarvas_eventos(10, 365, 100)$$) LIKE 'P0001%',
  '5. menos de 30 dias é recusado');
SELECT teste.conferir(teste.recusa111($$SELECT public.limpar_jarvas_eventos(90, 100, 100)$$) LIKE 'P0001%',
  '5. menos de 1 ano para o registro do documento é recusado');
SELECT teste.conferir(has_function_privilege('service_role', 'public.limpar_jarvas_eventos(integer, integer, integer)', 'EXECUTE'),
  '5. o servidor limpa');
SELECT teste.como_funcionario111('gerente', :A, 'c1110000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa111($$SELECT public.limpar_jarvas_eventos(90, 365, 100)$$) LIKE '42501%',
  '5. quem está logado no app não limpa, nem a gerência');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa111($$SELECT public.limpar_jarvas_eventos(90, 365, 100)$$) LIKE '42501%',
  '5. nem o visitante');
RESET ROLE;
ROLLBACK;

-- 6. A limpeza anda em lotes, do mais antigo para o mais novo. O agendamento
-- é diário (ajuste 1 da revisão): o que sobra de um lote sai no dia seguinte.
BEGIN;
INSERT INTO public.jarvas_eventos (tipo, modulo, payload, operator_id, tenant_id, created_at) VALUES
  ('venda.finalizada', 'pdv', '{"marca": "e6a-111"}', 'carla111', :A, now() - interval '300 days'),
  ('venda.finalizada', 'pdv', '{"marca": "e6b-111"}', 'carla111', :A, now() - interval '200 days'),
  ('venda.finalizada', 'pdv', '{"marca": "e6c-111"}', 'carla111', :A, now() - interval '100 days');
DELETE FROM public.jarvas_eventos WHERE created_at < now() - interval '90 days' AND payload ->> 'marca' NOT LIKE 'e6_-111';
SELECT teste.conferir(public.limpar_jarvas_eventos(90, 365, 1) = 1,
  '6. com lote de 1, apaga um evento só');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.jarvas_eventos WHERE payload ->> 'marca' = 'e6a-111')
                  AND (SELECT count(*) FROM public.jarvas_eventos WHERE payload ->> 'marca' IN ('e6b-111', 'e6c-111')) = 2,
  '6. o mais antigo primeiro; o resto fica para o dia seguinte');
ROLLBACK;

-- 7. A coluna processado e o índice dela saíram; os índices que o motor usa ficam.
BEGIN;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM information_schema.columns
                                   WHERE table_schema = 'public' AND table_name = 'jarvas_eventos' AND column_name = 'processado'),
  '7. a coluna processado saiu');
SELECT teste.conferir(to_regclass('public.jarvas_eventos_processado_idx') IS NULL,
  '7. e o índice dela também');
SELECT teste.conferir(to_regclass('public.jarvas_eventos_created_at_idx') IS NOT NULL AND to_regclass('public.jarvas_eventos_tipo_idx') IS NOT NULL,
  '7. os índices que o motor usa continuam');
ROLLBACK;

-- 8. Como as funções rodam.
BEGIN;
SELECT teste.conferir((SELECT NOT p.prosecdef AND p.proconfig = ARRAY['search_path=public']
                         FROM pg_proc p WHERE p.oid = 'public.jarvas_eventos_autor_do_login()'::regprocedure),
  '8. o gatilho do autor roda com o login de quem grava, com o search_path fixo');
SELECT teste.conferir((SELECT p.prosecdef AND p.proconfig = ARRAY['search_path=public']
                         FROM pg_proc p WHERE p.oid = 'public.jarvas_eventos_sem_nome_do_cliente()'::regprocedure),
  '8. tirar o nome roda como dono, porque ninguém mais tem UPDATE, com o search_path fixo');
SELECT teste.conferir((SELECT p.prosecdef AND p.proconfig = ARRAY['search_path=public']
                         FROM pg_proc p WHERE p.oid = 'public.limpar_jarvas_eventos(integer, integer, integer)'::regprocedure),
  '8. a limpeza roda como dono, com o search_path fixo');
SELECT teste.conferir(NOT has_function_privilege('authenticated', 'public.jarvas_eventos_sem_nome_do_cliente()', 'EXECUTE')
                  AND NOT has_function_privilege('anon', 'public.jarvas_eventos_autor_do_login()', 'EXECUTE'),
  '8. as funções dos gatilhos ficam fora do alcance de quem não precisa');
ROLLBACK;

-- 9. O número do evento também é do banco (ajuste 1 da revisão). A chave vem de
-- uma sequência que todos os estabelecimentos dividem. O DEFEITO: o gatilho
-- aceitava o id que o navegador manda; um login da loja B gravava eventos com
-- ids logo à frente da contagem, e os próximos eventos de todos os outros
-- estabelecimentos falhavam com chave repetida, calados (emitir evento é
-- fire-and-forget), inclusive o registro de quem viu o CPF de um cliente. E a
-- recusa servia de oráculo: até o caixa, que não lê a trilha, descobria em que
-- ponto estava a contagem de eventos de todo mundo.
BEGIN;
SELECT teste.funcionarios111();
SELECT nextval(pg_get_serial_sequence('public.jarvas_eventos', 'id')) AS contagem111 \gset
SELECT teste.como_funcionario111('gerente', :B, 'c1110000-0000-0000-0000-00000000000d'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa111(format($$INSERT INTO public.jarvas_eventos (id, tipo, modulo, payload)
                                                SELECT %s + g, 'venda.finalizada', 'pdv', '{"marca": "e9a-111"}' FROM generate_series(1, 3) g$$,
                                              :contagem111)) IS NULL,
  '9. o gerente da loja B manda ids logo à frente da contagem e grava (o gatilho nunca recusa)');
RESET ROLE;
SELECT teste.como_funcionario111('gerente', :A, 'c1110000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa111($$INSERT INTO public.jarvas_eventos (tipo, modulo, payload, operator_id)
                                         VALUES ('cliente.documento_visualizado', 'clientes',
                                                 '{"cliente_id": "c1110000-0000-0000-0000-0000000000c1", "marca": "e9b-111"}', 'gil111')$$) IS NULL,
  '9. o gerente da loja B grava com id explícito e o evento da loja A entra (o defeito)');
RESET ROLE;
SELECT teste.conferir((SELECT operator_id = 'gil111' AND tenant_id = :A FROM public.jarvas_eventos WHERE payload ->> 'marca' = 'e9b-111'),
  '9. e o registro de quem viu o CPF fica na loja A, com o autor do login');
-- O caixa da loja A não lê a trilha. Manda o id de um evento que existe (da loja B).
SELECT teste.como_funcionario111('caixa', :A, 'c1110000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa111(format($$INSERT INTO public.jarvas_eventos (id, tipo, modulo, payload)
                                                VALUES (%s + 1, 'venda.finalizada', 'pdv', '{"marca": "e9c-111"}')$$, :contagem111)) IS NULL,
  '9. o caixa manda o id de um evento que já existe e grava: a chave repetida não conta nada a quem não lê a trilha');
SELECT teste.conferir(teste.recusa111($$INSERT INTO public.jarvas_eventos (id, tipo, modulo, payload)
                                         VALUES (-111, 'venda.finalizada', 'pdv', '{"marca": "e9d-111"}')$$) IS NULL,
  '9. com um id inventado também grava');
RESET ROLE;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.jarvas_eventos WHERE id = -111)
                  AND (SELECT bool_and(id > :contagem111 + 3) AND count(*) = 2
                         FROM public.jarvas_eventos WHERE payload ->> 'marca' IN ('e9c-111', 'e9d-111')),
  '9. o id que o navegador manda não vale: o evento entra com o número da contagem');
SELECT teste.conferir((SELECT count(*) FROM public.jarvas_eventos WHERE payload ->> 'marca' = 'e9a-111' AND tenant_id = :B) = 3,
  '9. e os eventos da loja B também entraram, cada um com um número só dele');
ROLLBACK;

-- 10. A migration confere a sequência antes de criar o gatilho (ajuste 2 da
-- revisão). O gatilho tira o número do evento da sequência da coluna id. Se a
-- sequência não pertencer à coluna (pg_get_serial_sequence devolve NULL) ou se
-- o app não puder usá-la, cada gravação do app falha, inclusive o registro de
-- quem viu o CPF, e calada, porque emitir evento é fire-and-forget. O DEFEITO:
-- a migration aplicava do mesmo jeito. Agora ela para, alto, na hora de aplicar.
-- A migration é lida do arquivo e aplicada inteira, numa transação desfeita.
BEGIN;
SELECT teste.conferir(teste.recusa111(pg_read_file(:'raiz' || '/supabase/migrations/20270220_jarvas_trilha_de_eventos.sql')) IS NULL,
  '10. com a sequência da coluna e o app podendo usá-la, a migration aplica');
ROLLBACK;
BEGIN;
SELECT teste.funcionarios111();
ALTER SEQUENCE public.jarvas_eventos_id_seq OWNED BY NONE;
SELECT teste.como_funcionario111('gerente', :A, 'c1110000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa111($$INSERT INTO public.jarvas_eventos (tipo, modulo, payload)
                                         VALUES ('cliente.documento_visualizado', 'clientes', '{"marca": "e10a-111"}')$$) LIKE '23502%',
  '10. sem a sequência da coluna, o gatilho derrubaria toda gravação do app, até o registro de quem viu o CPF');
RESET ROLE;
SELECT teste.conferir(teste.recusa111(pg_read_file(:'raiz' || '/supabase/migrations/20270220_jarvas_trilha_de_eventos.sql')) LIKE 'P0001%sequência%',
  '10. a migration para, alto, quando a sequência não pertence à coluna (o defeito)');
ROLLBACK;
BEGIN;
REVOKE ALL ON SEQUENCE public.jarvas_eventos_id_seq FROM authenticated;
SELECT teste.conferir(teste.recusa111(pg_read_file(:'raiz' || '/supabase/migrations/20270220_jarvas_trilha_de_eventos.sql')) LIKE 'P0001%sequência%',
  '10. e também quando o app não pode usar a sequência');
ROLLBACK;

-- 11. Ids plantados antes da migration (ajuste 2 da revisão). Até a migration,
-- o banco aceita o id do navegador. Se alguém plantou ids à frente da contagem
-- nesse meio tempo, o gatilho novo tira esses números e a gravação falha com
-- chave repetida. A conferência da seção 7 do spec acha isso, só lendo, e a
-- correção da pendência do dono (levar a contagem até o maior id, só para a
-- frente) devolve a gravação.
BEGIN;
SELECT teste.funcionarios111();
SELECT nextval(pg_get_serial_sequence('public.jarvas_eventos', 'id')) AS contagem111b \gset
-- Antes da migration: sem o gatilho, a loja B planta ids logo à frente da contagem.
ALTER TABLE public.jarvas_eventos DISABLE TRIGGER jarvas_eventos_autor_do_login;
SELECT teste.como_funcionario111('gerente', :B, 'c1110000-0000-0000-0000-00000000000d'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa111(format($$INSERT INTO public.jarvas_eventos (id, tipo, modulo, payload)
                                                SELECT %s + g, 'venda.finalizada', 'pdv', '{"marca": "e11a-111"}' FROM generate_series(1, 6) g$$,
                                              :contagem111b)) IS NULL,
  '11. antes da migration, a loja B planta ids à frente da contagem');
RESET ROLE;
ALTER TABLE public.jarvas_eventos ENABLE TRIGGER jarvas_eventos_autor_do_login;
-- A conferência da seção 7 do spec, só lendo.
SELECT teste.conferir((SELECT (SELECT max(id) FROM public.jarvas_eventos) > last_value FROM public.jarvas_eventos_id_seq),
  '11. a conferência da seção 7 acha os ids plantados (o maior id passa da contagem)');
-- A correção da pendência do dono, como está no spec.
SELECT setval(pg_get_serial_sequence('public.jarvas_eventos', 'id'), max(id))
  FROM public.jarvas_eventos
HAVING max(id) > (SELECT last_value FROM public.jarvas_eventos_id_seq);
SELECT teste.conferir((SELECT (SELECT max(id) FROM public.jarvas_eventos) <= last_value FROM public.jarvas_eventos_id_seq),
  '11. depois da correção, a conferência fica limpa');
SELECT teste.como_funcionario111('caixa', :A, 'c1110000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa111($$INSERT INTO public.jarvas_eventos (tipo, modulo, payload)
                                         SELECT 'cliente.documento_visualizado', 'clientes', '{"marca": "e11b-111"}' FROM generate_series(1, 6)$$) IS NULL,
  '11. e a loja A grava de novo, sem chave repetida, inclusive quem viu o CPF');
RESET ROLE;
-- Rodar a correção de novo, com a contagem à frente do maior id, não a puxa para trás.
SELECT nextval(pg_get_serial_sequence('public.jarvas_eventos', 'id')) AS contagem111c \gset
SELECT setval(pg_get_serial_sequence('public.jarvas_eventos', 'id'), max(id))
  FROM public.jarvas_eventos
HAVING max(id) > (SELECT last_value FROM public.jarvas_eventos_id_seq);
SELECT teste.conferir((SELECT last_value = :contagem111c FROM public.jarvas_eventos_id_seq),
  '11. e a correção não mexe na contagem quando ela já está à frente');
ROLLBACK;

-- 11. O caso perigoso da pendência 4 (ajuste da revisão de segurança): um id
-- plantado perto do fim do bigint. Levar a contagem até ele acabaria com a
-- sequência, e toda gravação de todos os estabelecimentos falharia. A pendência
-- manda listar, só lendo, as linhas acima da contagem e apagá-las como dono do
-- banco (SQL Editor), sem o setval. São as consultas do spec, como estão lá.
BEGIN;
SELECT teste.funcionarios111();
SELECT nextval(pg_get_serial_sequence('public.jarvas_eventos', 'id')) AS contagem111d \gset
ALTER TABLE public.jarvas_eventos DISABLE TRIGGER jarvas_eventos_autor_do_login;
SELECT teste.como_funcionario111('gerente', :B, 'c1110000-0000-0000-0000-00000000000d'); SET LOCAL ROLE authenticated;
INSERT INTO public.jarvas_eventos (id, tipo, modulo, payload) VALUES
  (9223372036854775000, 'venda.finalizada', 'pdv', '{"marca": "e11c-111"}'),
  (:contagem111d + 1, 'venda.finalizada', 'pdv', '{"marca": "e11c-111"}'),
  (:contagem111d + 2, 'venda.finalizada', 'pdv', '{"marca": "e11c-111"}');
RESET ROLE;
ALTER TABLE public.jarvas_eventos ENABLE TRIGGER jarvas_eventos_autor_do_login;
-- Conferir antes, só lendo.
SELECT teste.conferir((SELECT count(*) = 3 AND max(id) = 9223372036854775000
                         FROM (SELECT id, tipo, tenant_id, created_at FROM public.jarvas_eventos
                                WHERE id > (SELECT last_value FROM public.jarvas_eventos_id_seq) ORDER BY id) plantadas),
  '11. a consulta da pendência 4 lista as linhas plantadas, inclusive a perto do fim do bigint');
-- Pelo app, o DELETE não apaga nada: as regras RESTRICTIVE barram.
SELECT teste.como_funcionario111('gerente', :B, 'c1110000-0000-0000-0000-00000000000d'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas111($$DELETE FROM public.jarvas_eventos WHERE id > (SELECT last_value FROM public.jarvas_eventos_id_seq)$$) = 0,
  '11. pelo app, o DELETE da pendência não apaga nada (por isso, no SQL Editor)');
RESET ROLE;
-- Como dono do banco, o DELETE da pendência.
SELECT teste.como_servidor111();
DELETE FROM public.jarvas_eventos WHERE id > (SELECT last_value FROM public.jarvas_eventos_id_seq);
-- (Aqui a tabela fica vazia, porque cada bloco desfaz o que grava: sem linha,
-- não há maior id, e a conferência está limpa.)
SELECT teste.conferir((SELECT coalesce((SELECT max(id) FROM public.jarvas_eventos), 0) <= last_value AND last_value = :contagem111d
                         FROM public.jarvas_eventos_id_seq)
                  AND NOT EXISTS (SELECT 1 FROM public.jarvas_eventos WHERE payload ->> 'marca' = 'e11c-111'),
  '11. depois do DELETE, a conferência da seção 7 fica limpa sem o setval, e a contagem não anda');
SELECT teste.como_funcionario111('caixa', :A, 'c1110000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa111($$INSERT INTO public.jarvas_eventos (tipo, modulo, payload)
                                         SELECT 'cliente.documento_visualizado', 'clientes', '{"marca": "e11d-111"}' FROM generate_series(1, 4)$$) IS NULL,
  '11. e a loja A grava de novo, sem chave repetida, inclusive quem viu o CPF (caso perigoso)');
RESET ROLE;
ROLLBACK;

-- 12. O login de quem fez fica no evento (ajuste da revisão de segurança, B-1).
-- O autor (operator_id) é o usuário de acesso, um texto que a admin troca na
-- tela de Usuários e que fica livre para outro funcionário quando alguém sai.
-- O DEFEITO: a admin assumia o usuário do gerente, e os eventos dela, inclusive
-- quem viu o CPF e os cancelamentos, saíam em nome dele; depois ela passava o
-- usuário antigo dela para o caixa, e o registro de quando ela viu o CPF passava
-- a apontar o caixa. Sem má-fé, o funcionário novo que recebe o usuário de quem
-- saiu herdava a trilha dele. Agora o evento guarda também o login de quem grava
-- (operator_auth_id, o auth.uid()), que o app não troca; quem lê a trilha cruza
-- pelo login para saber quem foi, com o nome de hoje.
-- As conferências leem a coluna por to_jsonb, para falharem (e não darem erro)
-- num banco sem ela.
BEGIN;
SELECT teste.funcionarios111();
SELECT teste.como_funcionario111('admin', :A, 'c1110000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
INSERT INTO public.jarvas_eventos (tipo, modulo, payload, operator_id)
  VALUES ('cliente.documento_visualizado', 'clientes', '{"cliente_id": "c1110000-0000-0000-0000-0000000000c1", "marca": "e12a-111"}', 'ana111');
-- Ela tira o usuário do gerente e assume o dele, como a tela de Usuários deixa.
SELECT teste.conferir(teste.linhas111($$UPDATE public.users SET username = 'gil111_antigo' WHERE id = 11102$$) = 1
                  AND teste.linhas111($$UPDATE public.users SET username = 'gil111' WHERE id = 11103$$) = 1,
  '12. a admin tira o usuário do gerente e assume o dele, como a tela de Usuários deixa');
INSERT INTO public.jarvas_eventos (tipo, modulo, payload)
  VALUES ('cliente.documento_visualizado', 'clientes', '{"cliente_id": "c1110000-0000-0000-0000-0000000000c1", "marca": "e12b-111"}');
INSERT INTO public.jarvas_eventos (tipo, modulo, payload)
  SELECT 'pedido.cancelado', 'pedidos', jsonb_build_object('marca', 'e12c-111', 'itens', 1) FROM generate_series(1, 5);
-- Desfaz a troca e passa o usuário antigo dela para o caixa.
SELECT teste.conferir(teste.linhas111($$UPDATE public.users SET username = 'ana111_nova' WHERE id = 11103$$) = 1
                  AND teste.linhas111($$UPDATE public.users SET username = 'gil111' WHERE id = 11102$$) = 1
                  AND teste.linhas111($$UPDATE public.users SET username = 'ana111' WHERE id = 11101$$) = 1,
  '12. e depois devolve o usuário do gerente e passa o antigo dela para o caixa');
RESET ROLE;
SELECT teste.conferir((SELECT bool_and(to_jsonb(e) ->> 'operator_auth_id' = 'c1110000-0000-0000-0000-00000000000c') AND count(*) = 7
                         FROM public.jarvas_eventos e WHERE payload ->> 'marca' IN ('e12a-111', 'e12b-111', 'e12c-111')),
  '12. os dois registros de quem viu o CPF e os 5 cancelamentos guardam o login da admin (o defeito)');
SELECT teste.conferir((SELECT u.role FROM public.jarvas_eventos e JOIN public.users u ON u.username = e.operator_id AND u.tenant_id = e.tenant_id
                        WHERE e.payload ->> 'marca' = 'e12a-111') = 'caixa'
                  AND (SELECT count(*) FROM public.jarvas_eventos e JOIN public.users u ON u.username = e.operator_id AND u.tenant_id = e.tenant_id
                        WHERE e.payload ->> 'marca' IN ('e12b-111', 'e12c-111') AND u.role = 'gerente') = 6,
  '12. pelo usuário de acesso, a trilha aponta hoje o caixa e o gerente (por isso o login)');
SELECT teste.conferir((SELECT count(*) = 7 AND bool_and(u.name = 'Ana Admin 111')
                         FROM public.jarvas_eventos e JOIN public.users u ON u.auth_id::text = to_jsonb(e) ->> 'operator_auth_id' AND u.tenant_id = e.tenant_id
                        WHERE e.payload ->> 'marca' IN ('e12a-111', 'e12b-111', 'e12c-111')),
  '12. cruzando pelo login, os 7 eventos são da admin, com o nome de hoje');
-- Reaproveitamento sem má-fé: o gerente vê o CPF, sai, e o servidor cria outro
-- funcionário com o mesmo usuário, como manage-user faz (outro login).
SELECT teste.como_funcionario111('gerente', :A, 'c1110000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
INSERT INTO public.jarvas_eventos (tipo, modulo, payload)
  VALUES ('cliente.documento_visualizado', 'clientes', '{"cliente_id": "c1110000-0000-0000-0000-0000000000c1", "marca": "e12d-111"}');
RESET ROLE;
SELECT teste.como_funcionario111('admin', :A, 'c1110000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas111($$DELETE FROM public.users WHERE id = 11102$$) = 1,
  '12. a admin exclui o gerente que saiu');
RESET ROLE;
SELECT teste.como_servidor111();
INSERT INTO auth.users (id, email, encrypted_password)
  VALUES ('c1110000-0000-0000-0000-00000000000e', 'novo111@loja.test', extensions.crypt('senha-do-novo-111', extensions.gen_salt('bf')));
INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id)
  VALUES (11105, 'Outra Pessoa 111', 'gil111', 'caixa', true, :A, 'c1110000-0000-0000-0000-00000000000e');
SELECT teste.conferir((SELECT u.name FROM public.jarvas_eventos e JOIN public.users u ON u.username = e.operator_id AND u.tenant_id = e.tenant_id
                        WHERE e.payload ->> 'marca' = 'e12d-111') = 'Outra Pessoa 111',
  '12. pelo usuário de acesso, o funcionário novo herdaria a trilha de quem saiu');
SELECT teste.conferir((SELECT to_jsonb(e) ->> 'operator_auth_id' = 'c1110000-0000-0000-0000-00000000000b'
                              AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.auth_id::text = to_jsonb(e) ->> 'operator_auth_id' AND u.name = 'Outra Pessoa 111')
                         FROM public.jarvas_eventos e WHERE e.payload ->> 'marca' = 'e12d-111'),
  '12. pelo login, o registro continua do gerente que saiu, e não passa para o novo');
-- O navegador não escolhe o login gravado; quem não tem cadastro grava com o
-- login, mesmo sem autor; o servidor grava o que mandar, como faz com o autor.
SELECT teste.como_funcionario111('caixa', :A, 'c1110000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa111($$INSERT INTO public.jarvas_eventos (tipo, modulo, payload, operator_auth_id)
                                         VALUES ('pedido.cancelado', 'pedidos', '{"marca": "e12e-111"}', 'c1110000-0000-0000-0000-00000000000c')$$) IS NULL,
  '12. o caixa manda o login da admin e grava (o gatilho nunca recusa)');
RESET ROLE;
SELECT teste.conferir((SELECT to_jsonb(e) ->> 'operator_auth_id' = 'c1110000-0000-0000-0000-00000000000a'
                         FROM public.jarvas_eventos e WHERE e.payload ->> 'marca' = 'e12e-111'),
  '12. e o login gravado é o dele: o que o navegador manda não vale');
SELECT teste.como_funcionario111('caixa', :A, 'c1110000-0000-0000-0000-00000000000f'); SET LOCAL ROLE authenticated;
INSERT INTO public.jarvas_eventos (tipo, modulo, payload) VALUES ('venda.finalizada', 'pdv', '{"marca": "e12f-111"}');
RESET ROLE;
SELECT teste.conferir((SELECT operator_id IS NULL AND to_jsonb(e) ->> 'operator_auth_id' = 'c1110000-0000-0000-0000-00000000000f'
                         FROM public.jarvas_eventos e WHERE e.payload ->> 'marca' = 'e12f-111'),
  '12. quem não tem cadastro grava sem autor, mas com o login');
SELECT teste.como_servidor111();
INSERT INTO public.jarvas_eventos (tipo, modulo, payload, tenant_id)
  VALUES ('financeiro.conta.vencida', 'financeiro', '{"marca": "e12g-111"}', :A);
SELECT teste.conferir((SELECT to_jsonb(e) ? 'operator_auth_id' AND to_jsonb(e) ->> 'operator_auth_id' IS NULL
                         FROM public.jarvas_eventos e WHERE e.payload ->> 'marca' = 'e12g-111'),
  '12. o servidor grava sem login, como antes');
ROLLBACK;

-- 13. tipo e modulo têm limite de tamanho (ajuste da revisão de segurança, B-3).
-- O DEFEITO: o limite de 8192 bytes só olhava o payload. Qualquer login, até o
-- caixa, punha megabytes em modulo ou em tipo, que ficam 90 dias (1 ano com o
-- tipo de quem viu o CPF), num banco que é um só para todos os estabelecimentos.
-- O maior tipo de verdade tem 29 bytes (cliente.documento_visualizado) e o
-- maior modulo, 10 (financeiro); na produção, lido em 2026-12-21, 28 e 10.
BEGIN;
SELECT teste.funcionarios111();
SELECT teste.como_funcionario111('caixa', :A, 'c1110000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa111($$INSERT INTO public.jarvas_eventos (tipo, modulo, payload)
                                         VALUES ('venda.finalizada', repeat('m', 1024 * 1024), '{"marca": "e13a-111"}')$$) LIKE '23514%',
  '13. o modulo de 1 MB é recusado (o defeito)');
SELECT teste.conferir(teste.recusa111($$INSERT INTO public.jarvas_eventos (tipo, modulo, payload)
                                         VALUES ('venda.finalizada', repeat('m', 51), '{"marca": "e13b-111"}')$$) LIKE '23514%',
  '13. o modulo com 51 bytes é recusado');
SELECT teste.conferir(teste.recusa111($$INSERT INTO public.jarvas_eventos (tipo, modulo, payload)
                                         VALUES (repeat('t', 101), 'pdv', '{"marca": "e13c-111"}')$$) LIKE '23514%',
  '13. o tipo com 101 bytes é recusado');
SELECT teste.conferir(teste.recusa111($$INSERT INTO public.jarvas_eventos (tipo, modulo, payload)
                                         VALUES ('venda.finalizada', repeat('ç', 26), '{"marca": "e13d-111"}')$$) LIKE '23514%',
  '13. o limite conta bytes, não letras (26 letras com acento são 52 bytes)');
SELECT teste.conferir(teste.recusa111($$INSERT INTO public.jarvas_eventos (tipo, modulo, payload)
                                         VALUES (repeat('t', 100), repeat('m', 50), '{"marca": "e13e-111"}')$$) IS NULL,
  '13. o tipo com 100 bytes e o modulo com 50 entram');
SELECT teste.conferir(teste.recusa111($$INSERT INTO public.jarvas_eventos (tipo, modulo, payload)
                                         VALUES ('cliente.documento_visualizado', 'financeiro', '{"marca": "e13f-111"}')$$) IS NULL,
  '13. o maior tipo e o maior modulo de verdade entram com folga');
RESET ROLE;
SELECT teste.como_servidor111();
SELECT teste.conferir(teste.recusa111($$INSERT INTO public.jarvas_eventos (tipo, modulo, payload, tenant_id)
                                         VALUES ('venda.finalizada', repeat('m', 51), '{"marca": "e13g-111"}', 'aaaaaaaa-0000-0000-0000-000000000001')$$) LIKE '23514%',
  '13. o limite é da tabela: vale também para o servidor');
ROLLBACK;
