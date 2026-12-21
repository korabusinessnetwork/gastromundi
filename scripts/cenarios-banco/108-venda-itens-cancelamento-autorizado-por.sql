-- Cenários da 20270217 (TD041 e TD042, rodada 215): a venda guarda quem
-- autorizou cada item cancelado, e o relatório de cancelamentos lê as
-- comandas canceladas inteiras no arquivo.
--
-- O DEFEITO (TD041): o item cancelado de uma comanda levava para a venda
-- fechada o motivo e quem cancelou, mas não quem autorizou. venda_itens não
-- tinha a coluna, e o nome do gerente dono da senha ficava só no arquivo da
-- comanda. Agora a coluna venda_itens.cancelamento_autorizado_por existe, e a
-- registrar_venda_completa grava nela o autorizadoPor de cada item cancelado.
--
-- O que se confere aqui:
--   1. o item cancelado com a senha do gerente leva quem autorizou para a
--      venda fechada (o defeito), junto do motivo e de quem cancelou;
--   2. só o item cancelado guarda quem autorizou; o item sem a chave fica
--      nulo; a venda reenviada não troca o nome gravado;
--   3. fora da gravação da venda, ninguém do app escreve nem troca quem
--      autorizou: nem UPDATE, nem item novo, nem upsert, nem DELETE (do caixa,
--      do gerente e da admin), e quem recusa o DELETE é a RESTRICTIVE;
--   4. antes da 20270217 (sem a coluna e com a função da 20270206), a chave a
--      mais que o app manda é ignorada e a venda grava como sempre;
--   5. outro estabelecimento e o visitante não leem quem autorizou;
--   6. (TD042) a leitura do relatório: a gerência lê no arquivo as comandas
--      canceladas inteiras do período, com motivo, quem cancelou, quem
--      autorizou e os itens; a comanda fechada como venda não vem junto (não
--      conta duas vezes), a de fora do período não vem, e a de outra loja não
--      aparece.
-- A 20270217 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como_funcionario108(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa108(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- Executa como quem chama e devolve quantas linhas o comando pegou.
CREATE OR REPLACE FUNCTION teste.linhas108(p_sql text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  v_linhas integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  RETURN v_linhas;
END $$;
-- As funções de cancelar como quem está logado: o json, ou a recusa.
CREATE OR REPLACE FUNCTION teste.cancelar_itens108(p_id text, p_itens jsonb, p_motivo text, p_senha text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.cancelar_itens_comanda(p_id, p_itens, p_motivo, p_senha)::text;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
CREATE OR REPLACE FUNCTION teste.cancelar_comanda108(p_id text, p_motivo text, p_senha text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.cancelar_comanda(p_id, p_motivo, p_senha)::text;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- Os itens da comanda como o app manda na venda (mapearVendaParaLinhas): o
-- item cancelado leva quem autorizou; o ativo não leva a chave.
CREATE OR REPLACE FUNCTION teste.itens_da_venda108(p_comanda text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT coalesce(jsonb_agg(
           jsonb_build_object(
             'product_id', NULL, 'nome', e ->> 'name', 'preco', (e ->> 'price')::numeric, 'qtd', (e ->> 'qty')::numeric,
             'cancelado', coalesce((e ->> 'cancelado')::boolean, false),
             'motivo_cancelamento', e ->> 'motivoCancelamento', 'cancelado_por', e ->> 'canceladoPor'
           ) || CASE WHEN (e ->> 'cancelado')::boolean
                     THEN jsonb_build_object('cancelamento_autorizado_por', e ->> 'autorizadoPor')
                     ELSE '{}'::jsonb END
           ORDER BY o), '[]'::jsonb)
    FROM public.pending p, jsonb_array_elements(p.items) WITH ORDINALITY AS x(e, o)
   WHERE p.id = p_comanda;
$$;
-- Quem autorizou o item cancelado da venda. Por to_jsonb, para o banco sem a
-- coluna responder nulo (e a conferência dizer o defeito) em vez de erro.
CREATE OR REPLACE FUNCTION teste.autorizado108(p_venda text, p_nome text) RETURNS text LANGUAGE sql AS $$
  SELECT to_jsonb(vi) ->> 'cancelamento_autorizado_por'
    FROM public.venda_itens vi WHERE vi.venda_id = p_venda AND vi.nome = p_nome;
$$;
GRANT EXECUTE ON FUNCTION teste.como_funcionario108(text, uuid, uuid), teste.recusa108(text), teste.linhas108(text),
  teste.cancelar_itens108(text, jsonb, text, text), teste.cancelar_comanda108(text, text, text),
  teste.itens_da_venda108(text), teste.autorizado108(text, text) TO anon, authenticated;

-- Funcionários. Loja A: Carla (caixa), Gil (gerente, 'senha-do-gil-108') e
-- Ana (admin). Loja B: Beto (gerente) e Bia (caixa).
CREATE OR REPLACE FUNCTION teste.funcionarios108() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email, encrypted_password) VALUES
    ('c1080000-0000-0000-0000-00000000000a', 'caixa108@loja.test', extensions.crypt('senha-da-carla-108', extensions.gen_salt('bf'))),
    ('c1080000-0000-0000-0000-00000000000b', 'gerente108@loja.test', extensions.crypt('senha-do-gil-108', extensions.gen_salt('bf'))),
    ('c1080000-0000-0000-0000-00000000000c', 'admin108@loja.test', extensions.crypt('senha-da-ana-108', extensions.gen_salt('bf'))),
    ('c1080000-0000-0000-0000-00000000000d', 'gerenteb108@loja.test', extensions.crypt('senha-do-beto-108', extensions.gen_salt('bf'))),
    ('c1080000-0000-0000-0000-00000000000e', 'caixab108@loja.test', extensions.crypt('senha-da-bia-108', extensions.gen_salt('bf')));
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id) VALUES
    (10801, 'Carla do Caixa 108', 'carla108', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1080000-0000-0000-0000-00000000000a'),
    (10802, 'Gil Gerente 108', 'gil108', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1080000-0000-0000-0000-00000000000b'),
    (10803, 'Ana Admin 108', 'ana108', 'admin', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1080000-0000-0000-0000-00000000000c'),
    (10804, 'Beto Gerente B 108', 'beto108', 'gerente', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1080000-0000-0000-0000-00000000000d'),
    (10805, 'Bia do Caixa B 108', 'bia108', 'caixa', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1080000-0000-0000-0000-00000000000e');
$$;

-- Comandas abertas.
--   p108-a1 (81): Cerveja (u1, 3 × 10) e Batata (u2, 20), R$ 50.
--   p108-a2 (82): Suco (u3, 8) e Pizza (u4, 50), R$ 58.
--   p108-a3 (83): Água (u5, 5), R$ 5.
--   p108-b1 (81): da loja B.
CREATE OR REPLACE FUNCTION teste.comandas108() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.pending (id, comanda, items, status, total, garcom, tenant_id) VALUES
    ('p108-a1', '81', '[{"uid":"u1","name":"Cerveja","price":10,"qty":3},{"uid":"u2","name":"Batata","price":20,"qty":1}]',
     'open', 50, 'Gabi', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('p108-a2', '82', '[{"uid":"u3","name":"Suco","price":8,"qty":1},{"uid":"u4","name":"Pizza","price":50,"qty":1}]',
     'open', 58, 'Gabi', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('p108-a3', '83', '[{"uid":"u5","name":"Água","price":5,"qty":1}]',
     'open', 5, 'Gabi', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('p108-b1', '81', '[{"uid":"ub1","name":"Hambúrguer B","price":30,"qty":1}]',
     'open', 30, 'Beto', 'bbbbbbbb-0000-0000-0000-000000000002');
$$;
GRANT EXECUTE ON FUNCTION teste.funcionarios108(), teste.comandas108() TO anon, authenticated;

-- 1. O defeito: o caixa cancela a Batata com a senha do Gil, fecha a conta, e
-- a venda guarda quem autorizou.
BEGIN;
SELECT teste.funcionarios108();
SELECT teste.comandas108();
SELECT teste.como_funcionario108('caixa', :A, 'c1080000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.cancelar_itens108('p108-a1', '[{"uid":"u2","qty":1}]', 'cliente desistiu', 'senha-do-gil-108')::jsonb ->> 'autorizado_por'
                      = 'Gil Gerente 108',
  '1. o caixa cancela a Batata com a senha do gerente, como na rodada 207');
SELECT teste.conferir(public.registrar_venda_completa('{"id": "v108-1", "comanda": "81", "subtotal": 30, "total": 30}'::jsonb,
                        teste.itens_da_venda108('p108-a1'), '[{"metodo": "dinheiro", "valor": 30}]'::jsonb) = 'gravada',
  '1. fechar a conta grava a venda com os itens da comanda, como o app manda');
SELECT teste.conferir(teste.linhas108($$DELETE FROM public.pending WHERE id = 'p108-a1'$$) = 1,
  '1. e a comanda paga sai das abertas');
SELECT teste.conferir(teste.autorizado108('v108-1', 'Batata') = 'Gil Gerente 108',
  '1. o item cancelado da venda fechada guarda quem autorizou (o defeito)');
SELECT teste.conferir((SELECT cancelado AND motivo_cancelamento = 'cliente desistiu' AND cancelado_por = 'Carla do Caixa 108'
                         FROM public.venda_itens WHERE venda_id = 'v108-1' AND nome = 'Batata'),
  '1. junto do motivo e de quem cancelou, como antes');
SELECT teste.conferir(teste.autorizado108('v108-1', 'Cerveja') IS NULL,
  '1. o item que não foi cancelado fica sem quem autorizou');
-- A leitura do app (listarItensDasVendas) pede a coluna pelo nome.
SELECT teste.conferir((SELECT cancelamento_autorizado_por = 'Gil Gerente 108'
                         FROM public.venda_itens WHERE venda_id = 'v108-1' AND nome = 'Batata'),
  '1. o caixa lê de volta quem autorizou, pela coluna que o app pede');
RESET ROLE;
SELECT teste.conferir((SELECT e ->> 'autorizadoPor' = 'Gil Gerente 108'
                         FROM public.comandas_arquivadas a, jsonb_array_elements(a.dados -> 'items') e
                        WHERE a.id = 'p108-a1' AND e ->> 'uid' = 'u2'),
  '1. e o arquivo da comanda continua com o mesmo nome');
ROLLBACK;

-- 2. Só o item cancelado guarda quem autorizou. O item sem a chave (app de
-- antes) fica nulo. A venda reenviada (fila, clique duplo) não troca o nome.
BEGIN;
SELECT teste.como_funcionario108('caixa', :A, 'c1080000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(public.registrar_venda_completa('{"id": "v108-2", "subtotal": 5, "total": 5}'::jsonb,
  '[{"nome": "Café", "preco": 5, "qtd": 1, "cancelado": false, "cancelamento_autorizado_por": "Gil Gerente 108"},
    {"nome": "Bolo", "preco": 7, "qtd": 1, "cancelado": true, "motivo_cancelamento": "caiu", "cancelado_por": "Carla do Caixa 108"},
    {"nome": "Pão", "preco": 3, "qtd": 1, "cancelado": true, "motivo_cancelamento": "frio", "cancelado_por": "Carla do Caixa 108", "cancelamento_autorizado_por": "Gil Gerente 108"}]'::jsonb,
  '[{"metodo": "pix", "valor": 5}]'::jsonb) = 'gravada',
  '2. a venda com item ativo, cancelado sem a chave e cancelado com quem autorizou é gravada');
SELECT teste.conferir(teste.autorizado108('v108-2', 'Café') IS NULL,
  '2. o item ativo não guarda quem autorizou, mesmo que o pedido traga');
SELECT teste.conferir(teste.autorizado108('v108-2', 'Bolo') IS NULL,
  '2. o item cancelado sem a chave (app de antes) fica sem quem autorizou');
SELECT teste.conferir(teste.autorizado108('v108-2', 'Pão') = 'Gil Gerente 108',
  '2. o item cancelado com a chave guarda quem autorizou');
SELECT teste.conferir(public.registrar_venda_completa('{"id": "v108-2", "subtotal": 5, "total": 5}'::jsonb,
  '[{"nome": "Pão", "preco": 3, "qtd": 1, "cancelado": true, "cancelamento_autorizado_por": "Carla do Caixa 108"}]'::jsonb) = 'ja_existia',
  '2. a venda reenviada com outro nome volta como já existente');
SELECT teste.conferir(teste.autorizado108('v108-2', 'Pão') = 'Gil Gerente 108'
                  AND (SELECT count(*) = 3 FROM public.venda_itens WHERE venda_id = 'v108-2'),
  '2. e o nome gravado continua o mesmo, sem item a mais');
RESET ROLE;
ROLLBACK;

-- 3. Fora da gravação da venda, ninguém do app escreve, troca nem apaga quem
-- autorizou. A regra venda_itens_sem_update (20270109) recusa todo UPDATE, a
-- trava filha_so_na_gravacao (20270110) recusa item novo e o upsert, e a regra
-- RESTRICTIVE venda_itens_sem_delete (20261217) recusa todo DELETE: a regra
-- permissiva venda_itens_all_caixa_up é FOR ALL e, sozinha, deixaria apagar
-- (ajuste da revisão da rodada 215).
BEGIN;
SELECT teste.funcionarios108();
SELECT teste.comandas108();
SELECT teste.como_funcionario108('caixa', :A, 'c1080000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.cancelar_itens108('p108-a1', '[{"uid":"u2","qty":1}]', 'cliente desistiu', 'senha-do-gil-108');
SELECT public.registrar_venda_completa('{"id": "v108-1", "comanda": "81", "subtotal": 30, "total": 30}'::jsonb,
  teste.itens_da_venda108('p108-a1'), '[{"metodo": "dinheiro", "valor": 30}]'::jsonb);
SELECT teste.conferir(teste.linhas108($$UPDATE public.venda_itens SET cancelamento_autorizado_por = 'Carla do Caixa 108' WHERE venda_id = 'v108-1'$$) = 0,
  '3. o caixa não troca quem autorizou por UPDATE direto');
SELECT teste.conferir(teste.linhas108($$UPDATE public.venda_itens SET cancelamento_autorizado_por = 'Gil Gerente 108' WHERE venda_id = 'v108-1' AND nome = 'Cerveja'$$) = 0,
  '3. nem põe quem autorizou num item que não foi cancelado');
SELECT teste.conferir(teste.recusa108($$INSERT INTO public.venda_itens (venda_id, nome, preco, qtd, cancelado, cancelamento_autorizado_por)
                                       VALUES ('v108-1', 'Batata', 20, 1, true, 'Carla do Caixa 108')$$)
                      = '42501 Venda fechada não recebe item nem pagamento novo.',
  '3. nem põe na venda fechada um item cancelado novo com outro nome');
SELECT teste.conferir(teste.recusa108($$INSERT INTO public.venda_itens (id, venda_id, nome, preco, qtd, cancelado, cancelamento_autorizado_por)
                                       SELECT id, venda_id, nome, preco, qtd, cancelado, 'Carla do Caixa 108'
                                         FROM public.venda_itens WHERE venda_id = 'v108-1' AND nome = 'Batata'
                                       ON CONFLICT (id) DO UPDATE SET cancelamento_autorizado_por = EXCLUDED.cancelamento_autorizado_por$$)
                      = '42501 Venda fechada não recebe item nem pagamento novo.',
  '3. nem troca o nome pelo upsert');
SELECT teste.conferir(teste.linhas108($$DELETE FROM public.venda_itens WHERE venda_id = 'v108-1' AND nome = 'Batata'$$) = 0,
  '3. nem apaga o item cancelado');
RESET ROLE;
SELECT teste.como_funcionario108('gerente', :A, 'c1080000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas108($$UPDATE public.venda_itens SET cancelamento_autorizado_por = NULL WHERE venda_id = 'v108-1'$$) = 0,
  '3. nem o gerente apaga quem autorizou por UPDATE direto');
SELECT teste.conferir(teste.linhas108($$DELETE FROM public.venda_itens WHERE venda_id = 'v108-1'$$) = 0,
  '3. nem o gerente apaga o item da venda');
RESET ROLE;
SELECT teste.como_funcionario108('admin', :A, 'c1080000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas108($$UPDATE public.venda_itens SET cancelamento_autorizado_por = 'Ana Admin 108' WHERE venda_id = 'v108-1'$$) = 0,
  '3. nem a admin');
SELECT teste.conferir(teste.linhas108($$DELETE FROM public.venda_itens WHERE venda_id = 'v108-1'$$) = 0,
  '3. nem a admin apaga o item da venda');
RESET ROLE;
SELECT teste.conferir(teste.autorizado108('v108-1', 'Batata') = 'Gil Gerente 108'
                  AND teste.autorizado108('v108-1', 'Cerveja') IS NULL
                  AND (SELECT count(*) = 2 FROM public.venda_itens WHERE venda_id = 'v108-1'),
  '3. a venda continua com o nome gravado na hora de fechar, e com os mesmos itens');
-- Quem recusa o DELETE é a RESTRICTIVE, e não a falta de regra: sem ela, a
-- permissiva FOR ALL deixa o caixa apagar o item cancelado. A transação volta
-- atrás no fim do bloco, com a regra de volta.
SELECT teste.conferir((SELECT count(*) = 1 FROM pg_policies
                        WHERE schemaname = 'public' AND tablename = 'venda_itens' AND policyname = 'venda_itens_sem_delete'
                          AND permissive = 'RESTRICTIVE' AND cmd = 'DELETE')
                  AND (SELECT count(*) = 1 FROM pg_policies
                        WHERE schemaname = 'public' AND tablename = 'venda_itens' AND policyname = 'venda_itens_all_caixa_up'
                          AND permissive = 'PERMISSIVE' AND cmd = 'ALL'),
  '3. a trava do DELETE é a regra RESTRICTIVE venda_itens_sem_delete, somada à permissiva FOR ALL');
DROP POLICY venda_itens_sem_delete ON public.venda_itens;
SELECT teste.como_funcionario108('caixa', :A, 'c1080000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas108($$DELETE FROM public.venda_itens WHERE venda_id = 'v108-1' AND nome = 'Batata'$$) = 1,
  '3. sem a RESTRICTIVE, o caixa apagaria o item cancelado (prova de que é ela quem recusa)');
RESET ROLE;
ROLLBACK;
SELECT teste.conferir((SELECT count(*) = 1 FROM pg_policies
                        WHERE schemaname = 'public' AND tablename = 'venda_itens' AND policyname = 'venda_itens_sem_delete'),
  '3. depois do bloco, a trava de DELETE continua no banco');

-- 4. Antes da 20270217: sem a coluna e com a função da 20270206, a chave a
-- mais que o app novo manda é ignorada (jsonb_to_recordset lê só as colunas
-- declaradas) e a venda grava como sempre. É o que deixa o app subir antes da
-- migration.
BEGIN;
ALTER TABLE public.venda_itens DROP COLUMN cancelamento_autorizado_por;
\ir ../../supabase/migrations/20270206_composicao_do_item_da_venda.sql
SELECT teste.como_funcionario108('caixa', :A, 'c1080000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(public.registrar_venda_completa('{"id": "v108-4", "subtotal": 5, "total": 5}'::jsonb,
  '[{"nome": "Café", "preco": 5, "qtd": 1, "cancelado": false},
    {"nome": "Pão", "preco": 3, "qtd": 1, "cancelado": true, "motivo_cancelamento": "frio", "cancelado_por": "Carla do Caixa 108", "cancelamento_autorizado_por": "Gil Gerente 108"}]'::jsonb,
  '[{"metodo": "pix", "valor": 5}]'::jsonb) = 'gravada',
  '4. no banco sem a 20270217, a venda com quem autorizou a mais é gravada');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 2 FROM public.venda_itens WHERE venda_id = 'v108-4')
                  AND (SELECT motivo_cancelamento = 'frio' FROM public.venda_itens WHERE venda_id = 'v108-4' AND nome = 'Pão'),
  '4. com os itens, o motivo e o pagamento, como sempre');
ROLLBACK;
SELECT teste.conferir((SELECT count(*) = 1 FROM information_schema.columns
                        WHERE table_schema = 'public' AND table_name = 'venda_itens' AND column_name = 'cancelamento_autorizado_por')
                  AND (SELECT prosrc LIKE '%x.cancelamento_autorizado_por%' FROM pg_proc
                        WHERE oid = 'public.registrar_venda_completa(jsonb, jsonb, jsonb)'::regprocedure),
  '4. depois do cenário, a coluna e a função nova continuam no banco');

-- 5. Outro estabelecimento e o visitante não leem quem autorizou.
BEGIN;
SELECT teste.como_funcionario108('caixa', :A, 'c1080000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT public.registrar_venda_completa('{"id": "v108-5", "subtotal": 0, "total": 0}'::jsonb,
  '[{"nome": "Pão", "preco": 3, "qtd": 1, "cancelado": true, "cancelamento_autorizado_por": "Gil Gerente 108"}]'::jsonb);
RESET ROLE;
SELECT teste.como_funcionario108('caixa', :B, 'c1080000-0000-0000-0000-00000000000e'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) = 0 FROM public.venda_itens WHERE cancelamento_autorizado_por IS NOT NULL),
  '5. a caixa da loja B não acha quem autorizou nenhum item da loja A');
RESET ROLE;
SELECT teste.como_funcionario108('gerente', :B, 'c1080000-0000-0000-0000-00000000000d'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) = 0 FROM public.venda_itens WHERE venda_id = 'v108-5'),
  '5. nem o gerente da loja B');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(coalesce(teste.recusa108($$SELECT 1 / (qtd * 0), cancelamento_autorizado_por FROM public.venda_itens$$), '42501') LIKE '42501%',
  '5. o visitante sem login não lê item de venda');
RESET ROLE;
ROLLBACK;

-- 6. (TD042) A leitura do relatório de cancelamentos: a gerência lê no arquivo
-- as comandas canceladas inteiras do período, com o motivo, quem cancelou,
-- quem autorizou e os itens. É a consulta de
-- src/features/relatorios/dados/relatorios.js (listarComandasCanceladasNoPeriodo).
BEGIN;
SELECT teste.funcionarios108();
SELECT teste.comandas108();
SELECT teste.como_funcionario108('caixa', :A, 'c1080000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
-- A 81 fecha como venda (com a Batata cancelada); a 82 e a 83 são canceladas inteiras.
SELECT teste.cancelar_itens108('p108-a1', '[{"uid":"u2","qty":1}]', 'cliente desistiu', 'senha-do-gil-108');
SELECT public.registrar_venda_completa('{"id": "v108-6", "comanda": "81", "subtotal": 30, "total": 30}'::jsonb,
  teste.itens_da_venda108('p108-a1'), '[{"metodo": "dinheiro", "valor": 30}]'::jsonb);
SELECT teste.linhas108($$DELETE FROM public.pending WHERE id = 'p108-a1'$$);
SELECT teste.conferir(teste.cancelar_comanda108('p108-a2', 'cliente foi embora', 'senha-do-gil-108')::jsonb ->> 'cancelada' = 'true'
                  AND teste.cancelar_comanda108('p108-a3', 'pedido errado', 'senha-do-gil-108')::jsonb ->> 'cancelada' = 'true',
  '6. o caixa cancela a 82 e a 83 inteiras com a senha do gerente');
RESET ROLE;
-- A 83 foi cancelada há três dias (o dono do banco mexe na hora, o app não).
UPDATE public.comandas_arquivadas SET arquivada_em = now() - interval '3 days', cancelada_em = now() - interval '3 days'
 WHERE id = 'p108-a3';

SELECT teste.como_funcionario108('gerente', :A, 'c1080000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r108_hoje AS
  SELECT id, comanda, garcom, arquivada_em, motivo_cancelamento, cancelada_por, autorizada_por, cancelada_em, dados -> 'items' AS itens
    FROM public.comandas_arquivadas
   WHERE dados ->> 'status' = 'cancelada'
     AND arquivada_em >= now() - interval '1 day' AND arquivada_em <= now() + interval '1 minute';
SELECT teste.conferir((SELECT count(*) = 1 FROM r108_hoje WHERE id LIKE 'p108-%'),
  '6. a gerência lê no arquivo a comanda cancelada inteira do período');
SELECT teste.conferir((SELECT comanda = '82' AND garcom = 'Gabi' AND motivo_cancelamento = 'cliente foi embora'
                              AND cancelada_por = 'Carla do Caixa 108' AND autorizada_por = 'Gil Gerente 108'
                         FROM r108_hoje WHERE id = 'p108-a2'),
  '6. com o número, o garçom, o motivo, quem cancelou e quem autorizou');
SELECT teste.conferir((SELECT jsonb_array_length(itens) = 2
                              AND bool_and((e ->> 'cancelado')::boolean AND e ->> 'autorizadoPor' = 'Gil Gerente 108')
                         FROM r108_hoje, jsonb_array_elements(itens) e WHERE id = 'p108-a2' GROUP BY itens),
  '6. e os itens, cada um cancelado e com quem autorizou');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM r108_hoje WHERE id = 'p108-a1'),
  '6. a comanda fechada como venda não vem junto: a Batata dela aparece pela venda, uma vez só');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM r108_hoje WHERE id = 'p108-a3')
                  AND EXISTS (SELECT 1 FROM public.comandas_arquivadas WHERE id = 'p108-a3' AND dados ->> 'status' = 'cancelada'),
  '6. a cancelada fora do período não vem, e continua no arquivo para o período dela');
RESET ROLE;
SELECT teste.como_funcionario108('admin', :A, 'c1080000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) = 2 FROM public.comandas_arquivadas WHERE dados ->> 'status' = 'cancelada' AND id LIKE 'p108-%'),
  '6. a admin lê as duas canceladas, cada uma no seu dia');
RESET ROLE;
SELECT teste.como_funcionario108('gerente', :B, 'c1080000-0000-0000-0000-00000000000d'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) = 0 FROM public.comandas_arquivadas WHERE id LIKE 'p108-a%'),
  '6. o gerente da loja B não lê as comandas canceladas da loja A');
RESET ROLE;
ROLLBACK;
