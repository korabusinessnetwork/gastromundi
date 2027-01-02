-- Cenários da 20270512 (rodada 333): a chave das baixas do estoque é de cada
-- estabelecimento (TD085), a nota fiscal e a planilha travam o estoque na
-- ordem do produto (TD090), e a entrada sem senha é só do gerente e do
-- administrador ativos (TD037).
--
-- OS DEFEITOS: a chave de estoque_baixas_aplicadas era uma só para todos os
-- estabelecimentos, e a caixa de uma loja ocupava antes a chave da baixa da
-- venda de outra (a baixa daquela loja era recusada); a nota e a planilha
-- travavam o estoque na ordem dos itens, a devolução do cancelamento na do
-- produto, e o banco derrubava uma das duas por impasse; o caixa somava no
-- saldo pela entrada_estoque, sem senha e sem trilha.
--
-- O que se confere aqui:
--   1. a baixa de A com a chave que a loja B usou antes desconta em A, cada
--      loja com a sua linha, e o cancelamento de A devolve;
--   2. o mesmo na baixa do subproduto;
--   3. o mesmo com a chave que a loja B usou numa entrada;
--   4. a marca da baixa atrasada entra em A mesmo com a loja B usando a mesma
--      chave, e a baixa que chega depois do cancelamento não desconta;
--   5. a mesma operação repetida no mesmo estabelecimento continua
--      idempotente (baixa, subproduto e entrada);
--   6. a chave da tabela é (estabelecimento, chave) e o estabelecimento é
--      obrigatório;
--   7. a migration confere a tabela antes e desiste sem mudar nada, com a
--      frase do problema, se houver linha sem estabelecimento ou chave
--      repetida no mesmo estabelecimento;
--   8. a entrada sem senha é só do gerente e do administrador ativos neste
--      estabelecimento; a caixa com a permissão Estoque dá entrada pela tela,
--      com a senha e a trilha; a nota do gerente ativo continua somando;
--   9. a nota fiscal e a devolução do cancelamento ao mesmo tempo não caem em
--      impasse (duas conexões);
--  10. a planilha de estoque e a devolução ao mesmo tempo também não;
--  11. a devolução que cai por impasse com outro gravador, numa ordem
--      contrária, ainda tenta de novo e devolve (a prova do cenário 174,
--      bloco 16, que a ordem nova da nota não alcança mais).
-- Ajuste da revisão da rodada 333:
--  12. a planilha de estoque da função de servidor importar-dados, um upsert
--      de várias linhas na ordem do produto, e a devolução ao mesmo tempo não
--      caem em impasse;
--  13. o gerente desligado, com o token ainda valendo, não grava nota fiscal
--      nenhuma: nem a sem item vinculado, nem direto nas tabelas da nota;
--  14. o token sem estabelecimento é recusado com a frase na baixa, na baixa
--      do subproduto e na entrada, antes de qualquer gravação;
--  15. o voltar atrás é uma execução só, que desiste com a mesma chave em dois
--      estabelecimentos e, sem ela, deixa a baixa funcionando (o roteiro de
--      antes parava a baixa no meio do caminho).
-- A 20270512 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set CARLA '''c2020000-0000-0000-0000-00000000000a'''
\set GIL '''c2020000-0000-0000-0000-00000000000b'''
\set GABI '''c2020000-0000-0000-0000-00000000000c'''
\set BETO '''c2020000-0000-0000-0000-00000000000d'''
\set BIA '''c2020000-0000-0000-0000-00000000000e'''
\set IVO '''c2020000-0000-0000-0000-00000000000f'''
\set ANA '''c2020000-0000-0000-0000-000000000010'''
\set GUI '''c2020000-0000-0000-0000-000000000011'''
\set V1 '''c2020000-0000-4000-8000-000000000001'''
\set V3 '''c2020000-0000-4000-8000-000000000003'''
\set V4 '''c2020000-0000-4000-8000-000000000004'''
\set V5 '''c2020000-0000-4000-8000-000000000005'''
\set V9 '''c2020000-0000-4000-8000-000000000009'''
\set V10 '''c2020000-0000-4000-8000-000000000010'''
\set V11 '''c2020000-0000-4000-8000-000000000011'''
\set V12 '''c2020000-0000-4000-8000-000000000012'''
\set SUB '''5a202000-0000-0000-0000-000000000001'''
\set MIGRACAO '/supabase/migrations/20270512_estoque_chave_por_loja_e_importacoes_em_ordem.sql'

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como202(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- A chave da baixa de um produto numa venda do balcão, a mesma que o app calcula.
CREATE OR REPLACE FUNCTION teste.chave202(p_venda text, p_produto bigint) RETURNS uuid LANGUAGE sql AS $$
  SELECT md5('venda:' || p_venda || ':produto:' || p_produto)::uuid;
$$;
-- As funções como quem está logado: o saldo que voltou, ou 'SQLSTATE mensagem'.
CREATE OR REPLACE FUNCTION teste.baixa202(p_produto bigint, p_qtd numeric, p_op uuid) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_saldo numeric;
BEGIN
  SELECT b.quantidade INTO v_saldo FROM public.baixar_estoque(p_produto, p_qtd, p_op) b;
  RETURN v_saldo::text;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
CREATE OR REPLACE FUNCTION teste.baixa_sub202(p_sub uuid, p_qtd numeric, p_op uuid) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_saldo numeric;
BEGIN
  SELECT b.quantidade INTO v_saldo FROM public.baixar_estoque_subproduto(p_sub, p_qtd, p_op) b;
  RETURN v_saldo::text;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
CREATE OR REPLACE FUNCTION teste.entrada202(p_produto bigint, p_delta numeric, p_op uuid) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_saldo numeric;
BEGIN
  SELECT e.quantidade INTO v_saldo FROM public.entrada_estoque(p_produto, p_delta, p_op) e;
  RETURN v_saldo::text;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- O cancelamento como o app chama: o json, ou {"erro": "SQLSTATE mensagem"}.
CREATE OR REPLACE FUNCTION teste.cancela202(p_venda text, p_motivo text, p_senha text) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.cancelar_venda_devolvendo_estoque(p_venda, p_motivo, p_senha)::jsonb;
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
CREATE OR REPLACE FUNCTION teste.liberar202(p_senha text) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.liberar_estoque(p_senha)::jsonb;
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
CREATE OR REPLACE FUNCTION teste.ajustar202(p_produto bigint, p_modo text, p_qtd numeric) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.ajustar_estoque(p_produto, p_modo, p_qtd, gen_random_uuid())::jsonb;
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
-- A nota como a tela manda: 'OK', ou 'SQLSTATE mensagem' (desfeita inteira).
CREATE OR REPLACE FUNCTION teste.nota202(p_numero text, p_itens jsonb) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM public.importar_nota_fiscal(jsonb_build_object('numero', p_numero, 'fornecedor_nome', 'Fornecedor 202'), p_itens);
  RETURN 'OK';
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- Executa e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa202(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
GRANT EXECUTE ON FUNCTION teste.como202(text, uuid, uuid), teste.chave202(text, bigint),
  teste.baixa202(bigint, numeric, uuid), teste.baixa_sub202(uuid, numeric, uuid), teste.entrada202(bigint, numeric, uuid),
  teste.cancela202(text, text, text), teste.liberar202(text), teste.ajustar202(bigint, text, numeric),
  teste.nota202(text, jsonb), teste.recusa202(text)
  TO anon, authenticated;

-- Lidas pelo dono do banco (o cenário volta a ele com RESET ROLE).
-- A linha de uma chave num estabelecimento, inteira, em json.
CREATE OR REPLACE FUNCTION teste.linha202(p_tenant uuid, p_op uuid) RETURNS jsonb LANGUAGE sql AS $$
  SELECT to_jsonb(b) FROM public.estoque_baixas_aplicadas b WHERE b.tenant_id = p_tenant AND b.op_id = p_op;
$$;
CREATE OR REPLACE FUNCTION teste.saldo202(p_produto bigint) RETURNS numeric LANGUAGE sql AS $$
  SELECT quantidade FROM public.estoque WHERE produto_id = p_produto;
$$;
CREATE OR REPLACE FUNCTION teste.saldo_sub202(p_sub uuid) RETURNS numeric LANGUAGE sql AS $$
  SELECT quantidade FROM public.estoque_subprodutos WHERE subproduto_id = p_sub;
$$;
-- Um produto de uma das listas da parte 'estoque' da resposta do cancelamento.
CREATE OR REPLACE FUNCTION teste.item202(p_resposta jsonb, p_lista text, p_produto bigint) RETURNS jsonb LANGUAGE sql AS $$
  SELECT i FROM jsonb_array_elements(p_resposta -> 'estoque' -> p_lista) i WHERE i ->> 'produto_id' = p_produto::text;
$$;
CREATE OR REPLACE FUNCTION teste.tamanho202(p_resposta jsonb, p_lista text) RETURNS integer LANGUAGE sql AS $$
  SELECT COALESCE(jsonb_array_length(p_resposta -> 'estoque' -> p_lista), -1);
$$;
-- A chave primária da tabela e se o estabelecimento é obrigatório.
CREATE OR REPLACE FUNCTION teste.chave_da_tabela202() RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE((SELECT pg_get_constraintdef(c.oid) FROM pg_constraint c
                    WHERE c.conrelid = 'public.estoque_baixas_aplicadas'::regclass AND c.contype = 'p'), 'sem chave')
         || CASE WHEN (SELECT a.attnotnull FROM pg_attribute a
                        WHERE a.attrelid = 'public.estoque_baixas_aplicadas'::regclass AND a.attname = 'tenant_id')
                 THEN ', estabelecimento obrigatório' ELSE ', estabelecimento opcional' END;
$$;

-- Funcionários. Loja A: Carla (caixa, com a permissão Estoque), Gil (gerente,
-- 'senha-do-gil-202'), Gabi (garçom), Ivo (gerente desligado) e Ana (admin,
-- 'senha-da-ana-202'). Loja B: Beto (gerente), Bia (caixa) e Gui (gerente da
-- loja B, que aparece com o token da loja A no bloco 8).
CREATE OR REPLACE FUNCTION teste.funcionarios202() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email, encrypted_password) VALUES
    ('c2020000-0000-0000-0000-00000000000a', 'carla202@loja.test', extensions.crypt('senha-da-carla-202', extensions.gen_salt('bf'))),
    ('c2020000-0000-0000-0000-00000000000b', 'gil202@loja.test', extensions.crypt('senha-do-gil-202', extensions.gen_salt('bf'))),
    ('c2020000-0000-0000-0000-00000000000c', 'gabi202@loja.test', extensions.crypt('senha-da-gabi-202', extensions.gen_salt('bf'))),
    ('c2020000-0000-0000-0000-00000000000d', 'beto202@loja.test', extensions.crypt('senha-do-beto-202', extensions.gen_salt('bf'))),
    ('c2020000-0000-0000-0000-00000000000e', 'bia202@loja.test', extensions.crypt('senha-da-bia-202', extensions.gen_salt('bf'))),
    ('c2020000-0000-0000-0000-00000000000f', 'ivo202@loja.test', extensions.crypt('senha-do-ivo-202', extensions.gen_salt('bf'))),
    ('c2020000-0000-0000-0000-000000000010', 'ana202@loja.test', extensions.crypt('senha-da-ana-202', extensions.gen_salt('bf'))),
    ('c2020000-0000-0000-0000-000000000011', 'gui202@loja.test', extensions.crypt('senha-do-gui-202', extensions.gen_salt('bf')));
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id, permissions) VALUES
    (20201, 'Carla do Caixa 202', 'carla202', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c2020000-0000-0000-0000-00000000000a', '{"estoque": true}'),
    (20202, 'Gil Gerente 202', 'gil202', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c2020000-0000-0000-0000-00000000000b', NULL),
    (20203, 'Gabi Garçom 202', 'gabi202', 'garcom', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c2020000-0000-0000-0000-00000000000c', NULL),
    (20204, 'Beto Gerente B 202', 'beto202', 'gerente', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c2020000-0000-0000-0000-00000000000d', NULL),
    (20205, 'Bia do Caixa B 202', 'bia202', 'caixa', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c2020000-0000-0000-0000-00000000000e', NULL),
    (20206, 'Ivo Desligado 202', 'ivo202', 'gerente', false, 'aaaaaaaa-0000-0000-0000-000000000001', 'c2020000-0000-0000-0000-00000000000f', NULL),
    (20207, 'Ana Admin 202', 'ana202', 'admin', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c2020000-0000-0000-0000-000000000010', NULL),
    (20208, 'Gui Gerente B 202', 'gui202', 'gerente', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c2020000-0000-0000-0000-000000000011', NULL);
$$;

-- Catálogo. Loja A: 20201 Coca (saldo 5), 20202 Molho (saldo 5), 20203
-- Batata (saldo 1) e o subproduto Guardanapo (saldo 2). Loja B: 20291 Pastel B
-- (saldo 7).
CREATE OR REPLACE FUNCTION teste.catalogo202() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.products (id, name, price, category, tenant_id) VALUES
    (20201, 'Coca 202', 6, 'Bebidas', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (20202, 'Molho 202', 2, 'Adicionais', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (20203, 'Batata 202', 8, 'Porções', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (20291, 'Pastel B 202', 10, 'Lanches', 'bbbbbbbb-0000-0000-0000-000000000002');
  INSERT INTO public.estoque (produto_id, tenant_id, quantidade, minimo) VALUES
    (20201, 'aaaaaaaa-0000-0000-0000-000000000001', 5, 1),
    (20202, 'aaaaaaaa-0000-0000-0000-000000000001', 5, 1),
    (20203, 'aaaaaaaa-0000-0000-0000-000000000001', 1, 1),
    (20291, 'bbbbbbbb-0000-0000-0000-000000000002', 7, 1);
  INSERT INTO public.subprodutos (id, nome, controla_estoque, tenant_id) VALUES
    ('5a202000-0000-0000-0000-000000000001', 'Guardanapo 202', true, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.estoque_subprodutos (subproduto_id, tenant_id, quantidade, minimo) VALUES
    ('5a202000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 2, 0);
$$;

-- Uma venda do balcão gravada, como a registrar_venda_completa gravaria.
CREATE OR REPLACE FUNCTION teste.venda202(p_id text, p_tenant uuid, p_itens jsonb) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.vendas (id, comanda, total, tenant_id) VALUES (p_id, 'C202', 10, p_tenant);
  INSERT INTO public.venda_itens (venda_id, product_id, nome, preco, qtd, tenant_id, composicao)
  SELECT p_id, (i ->> 'product_id')::bigint, i ->> 'nome', 10, (i ->> 'qtd')::numeric, p_tenant, i -> 'composicao'
    FROM jsonb_array_elements(p_itens) i;
$$;

-- 1. A chave da baixa é de cada estabelecimento (TD085). A caixa da loja B,
-- sabendo o id de uma venda de A, ocupa antes a chave da baixa da Coca dela,
-- com o Pastel da própria loja B. Antes, a baixa da Coca de A era recusada
-- ("a identificação dela já é usada por outro estabelecimento"), o Jarvas
-- avisava e o cancelamento mandava conferir.
BEGIN;
SELECT teste.funcionarios202();
SELECT teste.catalogo202();
SELECT teste.venda202(:V1, :A, '[{"product_id": 20201, "nome": "Coca 202", "qtd": 2}]');
SELECT teste.como202('caixa', :B, :BIA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.baixa202(20291, 1, teste.chave202(:V1, 20201)) = '6',
  '1. a caixa da loja B baixa o Pastel dela com a chave da baixa de uma venda de A');
SELECT teste.como202('caixa', :A, :CARLA);
SELECT teste.conferir(teste.baixa202(20201, 2, teste.chave202(:V1, 20201)) = '3',
  '1. a baixa da Coca de A, com a mesma chave, desconta em A (antes era recusada por a chave já ser de outro estabelecimento)');
RESET ROLE;
SELECT teste.conferir((teste.linha202(:A, teste.chave202(:V1, 20201)) ->> 'saiu')::numeric = 2
                      AND (teste.linha202(:A, teste.chave202(:V1, 20201)) ->> 'produto_id')::bigint = 20201
                      AND (teste.linha202(:B, teste.chave202(:V1, 20201)) ->> 'saiu')::numeric = 1
                      AND (teste.linha202(:B, teste.chave202(:V1, 20201)) ->> 'produto_id')::bigint = 20291,
  '1. cada estabelecimento tem a sua linha com a mesma chave, e o que saiu em A não mexe na linha de B');
SELECT teste.como202('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r202_1 AS SELECT teste.cancela202(:V1, 'cliente desistiu', 'senha-do-gil-202') AS r;
RESET ROLE;
SELECT teste.conferir((SELECT r ->> 'cancelada' = 'true'
                              AND (teste.item202(r, 'devolvido', 20201) ->> 'quantidade')::numeric = 2
                              AND teste.tamanho202(r, 'a_conferir') = 0 AND teste.tamanho202(r, 'sem_baixa') = 0 FROM r202_1)
                      AND teste.saldo202(20201) = 5 AND teste.saldo202(20291) = 6,
  '1. cancelar a venda de A devolve as 2 Cocas, e o Pastel de B fica como a própria loja B deixou');
ROLLBACK;

-- 2. O mesmo na baixa do subproduto: a chave que a loja B usou numa baixa
-- dela não impede a baixa do Guardanapo de A.
BEGIN;
SELECT teste.funcionarios202();
SELECT teste.catalogo202();
SELECT teste.como202('caixa', :B, :BIA); SET LOCAL ROLE authenticated;
SELECT teste.baixa202(20291, 1, 'b2020000-0000-0000-0000-000000000002');
SELECT teste.como202('caixa', :A, :CARLA);
SELECT teste.conferir(teste.baixa_sub202(:SUB, 1, 'b2020000-0000-0000-0000-000000000002') = '1',
  '2. a baixa do Guardanapo de A, com a chave que a loja B usou, desconta em A');
RESET ROLE;
SELECT teste.conferir((teste.linha202(:A, 'b2020000-0000-0000-0000-000000000002') ->> 'subproduto_id') = :SUB
                      AND (teste.linha202(:A, 'b2020000-0000-0000-0000-000000000002') ->> 'saiu')::numeric = 1
                      AND teste.saldo_sub202(:SUB) = 1 AND teste.saldo202(20291) = 6,
  '2. a linha de A registra o que saiu do Guardanapo, e o Pastel de B não muda');
ROLLBACK;

-- 3. A chave que outra loja usou numa entrada também não impede a baixa.
BEGIN;
SELECT teste.funcionarios202();
SELECT teste.catalogo202();
SELECT teste.venda202(:V3, :A, '[{"product_id": 20201, "nome": "Coca 202", "qtd": 1}]');
SELECT teste.como202('gerente', :B, :BETO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.entrada202(20291, 3, teste.chave202(:V3, 20201)) = '10',
  '3. o gerente da loja B dá entrada no Pastel dela com a chave da baixa de uma venda de A');
SELECT teste.como202('caixa', :A, :CARLA);
SELECT teste.conferir(teste.baixa202(20201, 1, teste.chave202(:V3, 20201)) = '4',
  '3. a baixa de A com essa chave desconta em A');
SELECT teste.como202('gerente', :B, :BETO);
SELECT teste.conferir(teste.entrada202(20291, 3, teste.chave202(:V3, 20201)) = '10',
  '3. a mesma entrada repetida na loja B não soma de novo');
RESET ROLE;
SELECT teste.conferir(teste.saldo202(20201) = 4 AND teste.saldo202(20291) = 10,
  '3. cada loja com o seu saldo: a Coca de A em 4, o Pastel de B em 10');
ROLLBACK;

-- 4. A marca da baixa atrasada também é de cada estabelecimento. A venda de
-- A leva Coca e Batata; a baixa da Coca chegou, a da Batata está na fila sem
-- internet de outro aparelho. A loja B ocupa a chave da baixa da Batata. O
-- cancelamento de A marca a chave mesmo assim, e a baixa que chega depois
-- não desconta. Antes, a marca não entrava (a chave já era da loja B), e a
-- baixa atrasada era recusada com o aviso de baixa que falhou.
BEGIN;
SELECT teste.funcionarios202();
SELECT teste.catalogo202();
SELECT teste.venda202(:V4, :A, '[{"product_id": 20201, "nome": "Coca 202", "qtd": 1}, {"product_id": 20203, "nome": "Batata 202", "qtd": 1}]');
SELECT teste.como202('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.baixa202(20201, 1, teste.chave202(:V4, 20201));
SELECT teste.como202('caixa', :B, :BIA);
SELECT teste.baixa202(20291, 1, teste.chave202(:V4, 20203));
SELECT teste.como202('caixa', :A, :CARLA);
CREATE TEMP TABLE r202_4 AS SELECT teste.cancela202(:V4, 'cliente desistiu', 'senha-do-gil-202') AS r;
RESET ROLE;
SELECT teste.conferir(teste.linha202(:A, teste.chave202(:V4, 20203)) ->> 'tipo' = 'baixa_cancelada'
                      AND teste.linha202(:A, teste.chave202(:V4, 20203)) ->> 'venda_id' = :V4,
  '4. o cancelamento de A marca a baixa da Batata que ainda não chegou, mesmo com a loja B usando a mesma chave');
SELECT teste.como202('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.baixa202(20203, 1, teste.chave202(:V4, 20203)) = '1',
  '4. a baixa da Batata que chega depois do cancelamento não desconta e não é recusada');
RESET ROLE;
SELECT teste.conferir((SELECT (teste.item202(r, 'devolvido', 20201) ->> 'quantidade')::numeric = 1 FROM r202_4)
                      AND teste.saldo202(20201) = 5 AND teste.saldo202(20203) = 1 AND teste.saldo202(20291) = 6,
  '4. a Coca volta, a Batata fica como estava e o Pastel de B só perdeu o que a loja B baixou');
ROLLBACK;

-- 5. A mesma operação repetida no mesmo estabelecimento continua idempotente.
BEGIN;
SELECT teste.funcionarios202();
SELECT teste.catalogo202();
SELECT teste.como202('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.baixa202(20201, 1, teste.chave202(:V5, 20201)) = '4'
                      AND teste.baixa202(20201, 1, teste.chave202(:V5, 20201)) = '4',
  '5. a mesma baixa repetida (a fila que reenvia) desconta uma vez só');
SELECT teste.conferir(teste.baixa_sub202(:SUB, 1, 'b2020000-0000-0000-0000-000000000005') = '1'
                      AND teste.baixa_sub202(:SUB, 1, 'b2020000-0000-0000-0000-000000000005') = '1',
  '5. a do subproduto também');
SELECT teste.como202('gerente', :A, :GIL);
SELECT teste.conferir(teste.entrada202(20202, 3, 'b2020000-0000-0000-0000-000000000006') = '8'
                      AND teste.entrada202(20202, 3, 'b2020000-0000-0000-0000-000000000006') = '8',
  '5. e a entrada repetida soma uma vez só');
SELECT teste.conferir(teste.baixa202(20202, 2, 'b2020000-0000-0000-0000-000000000006') = '8',
  '5. a baixa com a chave de uma entrada já aplicada aqui não desconta, como antes');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 3 FROM public.estoque_baixas_aplicadas
                        WHERE tenant_id = :A
                          AND op_id IN (teste.chave202(:V5, 20201), 'b2020000-0000-0000-0000-000000000005', 'b2020000-0000-0000-0000-000000000006')),
  '5. uma linha por chave no estabelecimento');
ROLLBACK;

-- 6. A tabela: a chave é (estabelecimento, chave da operação), o
-- estabelecimento é obrigatório, e não sobra índice único só na chave.
SELECT teste.conferir(teste.chave_da_tabela202() = 'PRIMARY KEY (tenant_id, op_id), estabelecimento obrigatório',
  '6. a chave da tabela é o estabelecimento com a chave da operação, e o estabelecimento é obrigatório');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM pg_index i
                                   WHERE i.indrelid = 'public.estoque_baixas_aplicadas'::regclass
                                     AND i.indisunique AND i.indpred IS NULL
                                     AND i.indkey::text = (SELECT a.attnum::text FROM pg_attribute a
                                                            WHERE a.attrelid = 'public.estoque_baixas_aplicadas'::regclass AND a.attname = 'op_id')),
  '6. nenhum índice único só na chave, comum a todos os estabelecimentos');
SELECT teste.conferir(teste.recusa202($$INSERT INTO public.estoque_baixas_aplicadas (op_id, tenant_id, produto_id, qtd)
                                        VALUES ('b2020000-0000-0000-0000-000000000061', NULL, 20201, 1)$$) LIKE '23502 %',
  '6. a linha sem estabelecimento é recusada');

-- 7. A migration confere a tabela antes de mudar. A tabela volta ao formato
-- de produção de antes dela (a chave só no op_id, o estabelecimento
-- opcional), numa transação desfeita, e a migration é lida do arquivo e
-- aplicada inteira.
BEGIN;
ALTER TABLE public.estoque_baixas_aplicadas DROP CONSTRAINT estoque_baixas_aplicadas_pkey;
ALTER TABLE public.estoque_baixas_aplicadas ALTER COLUMN tenant_id DROP NOT NULL;
ALTER TABLE public.estoque_baixas_aplicadas ADD CONSTRAINT estoque_baixas_aplicadas_pkey PRIMARY KEY (op_id);
INSERT INTO public.estoque_baixas_aplicadas (op_id, tenant_id, produto_id, qtd)
VALUES ('b2020000-0000-0000-0000-000000000071', NULL, 20201, 1);
SELECT teste.conferir(teste.recusa202(pg_read_file(:'raiz' || :'MIGRACAO'))
                        LIKE '23514 Nada mudou: 1 linha(s) de estoque_baixas_aplicadas não têm estabelecimento (tenant_id vazio)%',
  '7. com uma linha sem estabelecimento, a migration desiste e diz por quê');
SELECT teste.conferir(teste.chave_da_tabela202() = 'PRIMARY KEY (op_id), estabelecimento opcional',
  '7. e a tabela fica como estava');
ROLLBACK;
BEGIN;
ALTER TABLE public.estoque_baixas_aplicadas DROP CONSTRAINT estoque_baixas_aplicadas_pkey;
INSERT INTO public.estoque_baixas_aplicadas (op_id, tenant_id, produto_id, qtd) VALUES
  ('b2020000-0000-0000-0000-000000000072', :A, 20201, 1),
  ('b2020000-0000-0000-0000-000000000072', :A, 20202, 1);
SELECT teste.conferir(teste.recusa202(pg_read_file(:'raiz' || :'MIGRACAO'))
                        LIKE '23505 Nada mudou: 1 chave(s) de estoque_baixas_aplicadas aparecem mais de uma vez no mesmo estabelecimento%',
  '7. com a mesma chave duas vezes no mesmo estabelecimento, a migration desiste e diz por quê');
SELECT teste.conferir(teste.chave_da_tabela202() = 'sem chave, estabelecimento obrigatório',
  '7. e a tabela fica como estava');
ROLLBACK;
BEGIN;
ALTER TABLE public.estoque_baixas_aplicadas DROP CONSTRAINT estoque_baixas_aplicadas_pkey;
ALTER TABLE public.estoque_baixas_aplicadas ALTER COLUMN tenant_id DROP NOT NULL;
ALTER TABLE public.estoque_baixas_aplicadas ADD CONSTRAINT estoque_baixas_aplicadas_pkey PRIMARY KEY (op_id);
INSERT INTO public.estoque_baixas_aplicadas (op_id, tenant_id, produto_id, qtd) VALUES
  ('b2020000-0000-0000-0000-000000000073', :A, 20201, 1),
  ('b2020000-0000-0000-0000-000000000074', :B, 20291, 1);
-- A migration roda sozinha no comando: com a tabela aberta por outra parte
-- do mesmo comando, o ALTER TABLE dela seria recusado.
SELECT COALESCE(teste.recusa202(pg_read_file(:'raiz' || :'MIGRACAO')), 'aplicada') AS migracao202 \gset
SELECT teste.conferir(:'migracao202' = 'aplicada'
                      AND teste.chave_da_tabela202() = 'PRIMARY KEY (tenant_id, op_id), estabelecimento obrigatório'
                      AND (SELECT count(*) = 2 FROM public.estoque_baixas_aplicadas
                            WHERE op_id IN ('b2020000-0000-0000-0000-000000000073', 'b2020000-0000-0000-0000-000000000074')),
  '7. sem linha sem estabelecimento nem chave repetida, a migration troca a chave e as linhas ficam');
ROLLBACK;

-- 8. A entrada sem senha é só do gerente e do administrador ativos neste
-- estabelecimento (TD037). Antes, o caixa somava no saldo por ela, sem senha
-- e sem trilha.
BEGIN;
SELECT teste.funcionarios202();
SELECT teste.catalogo202();
SELECT teste.como202('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.entrada202(20201, 2, 'b2020000-0000-0000-0000-000000000081')
                        = '42501 Só o gerente ou o administrador dá esta entrada no estoque. Para dar entrada com a senha, use a tela de Estoque.',
  '8. a caixa, mesmo com a permissão Estoque, não soma no saldo sem senha (antes somava)');
SELECT teste.como202('garcom', :A, :GABI);
SELECT teste.conferir(teste.entrada202(20201, 2, NULL) LIKE '42501 Só o gerente ou o administrador%',
  '8. nem o garçom');
SELECT teste.como202('gerente', :A, :IVO);
SELECT teste.conferir(teste.entrada202(20201, 2, NULL) LIKE '42501 Só o gerente ou o administrador%',
  '8. nem o gerente desligado, com o token de gerente ainda valendo');
SELECT teste.como('gerente', :A);
SELECT teste.conferir(teste.entrada202(20201, 2, NULL) LIKE '42501 Só o gerente ou o administrador%',
  '8. nem o token de gerente sem cadastro');
SELECT teste.como202('gerente', :A, :GUI);
SELECT teste.conferir(teste.entrada202(20201, 2, NULL) LIKE '42501 Só o gerente ou o administrador%',
  '8. nem o gerente de outro estabelecimento com o token deste');
RESET ROLE;
SELECT teste.conferir(teste.saldo202(20201) = 5
                      AND teste.linha202(:A, 'b2020000-0000-0000-0000-000000000081') IS NULL,
  '8. nada entrou, e a chave da entrada recusada não ficou gravada');
SELECT teste.como202('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.entrada202(20201, 2, 'b2020000-0000-0000-0000-000000000082') = '7',
  '8. o gerente ativo dá a entrada');
SELECT teste.como202('admin', :A, :ANA);
SELECT teste.conferir(teste.entrada202(20201, 1, NULL) = '8',
  '8. e o administrador ativo também');
SELECT teste.como202('caixa', :A, :CARLA);
SELECT teste.conferir(teste.liberar202('senha-do-gil-202') ->> 'liberado' = 'true',
  '8. a caixa com a permissão Estoque libera o estoque com a senha do gerente');
SELECT teste.conferir((SELECT r ->> 'ajustado' = 'true' AND (r ->> 'quantidade')::numeric = 11
                         FROM (SELECT teste.ajustar202(20201, 'entrada', 3) AS r) x),
  '8. e dá a entrada pela tela de Estoque, com a senha');
RESET ROLE;
SELECT teste.conferir(EXISTS (SELECT 1 FROM public.estoque_ajustes
                               WHERE tenant_id = :A AND produto_id = 20201 AND modo = 'entrada' AND quantidade = 3
                                 AND ajustado_por = 'carla202' AND autorizado_por = 'Gil Gerente 202'),
  '8. com a trilha de quem deu a entrada e de quem liberou');
ROLLBACK;

-- 8. (continuação) A nota fiscal soma pela entrada_estoque: a do gerente
-- ativo continua entrando; a do gerente desligado, com o token ainda valendo,
-- é recusada inteira.
BEGIN;
SELECT teste.funcionarios202();
SELECT teste.catalogo202();
SELECT teste.como202('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.nota202('N202-8A', '[{"product_id": "20201", "quantidade_estoque": "4", "descricao_xml": "COCA"}]') = 'OK',
  '8. a nota fiscal do gerente ativo entra');
SELECT teste.como202('gerente', :A, :IVO);
SELECT teste.conferir(teste.nota202('N202-8B', '[{"product_id": "20201", "quantidade_estoque": "4", "descricao_xml": "COCA"}]')
                        LIKE '42501 Só o gerente ou o administrador%',
  '8. a nota do gerente desligado é recusada');
RESET ROLE;
SELECT teste.conferir(teste.saldo202(20201) = 9
                      AND (SELECT count(*) = 1 FROM public.notas_fiscais WHERE tenant_id = :A AND numero LIKE 'N202-8%'),
  '8. só a nota do gerente ativo somou no saldo, e nada da outra ficou gravado');
ROLLBACK;

-- 9 a 11. Gravações ao mesmo tempo, em conexões separadas (dblink). Os dados
-- precisam estar gravados para as outras conexões verem, e saem no fim.
CREATE OR REPLACE FUNCTION teste.contagens202() RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  v_tabela text;
  v_n bigint;
  v jsonb := '{}';
BEGIN
  FOR v_tabela IN SELECT format('%I.%I', schemaname, tablename) FROM pg_tables
                   WHERE schemaname IN ('public', 'auth') ORDER BY 1 LOOP
    EXECUTE 'SELECT count(*) FROM ' || v_tabela INTO v_n;
    v := v || jsonb_build_object(v_tabela, v_n);
  END LOOP;
  RETURN v;
END $$;
-- Espera a conexão terminar o que mandou e devolve 'OK' ou a mensagem do erro.
CREATE OR REPLACE FUNCTION teste.terminar202(p_conexao text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_linhas integer;
  v_erro text;
BEGIN
  LOOP
    SELECT count(*) INTO v_linhas FROM teste.dblink_get_result(p_conexao, false) AS t(x text);
    v_erro := teste.dblink_error_message(p_conexao);
    IF v_erro <> 'OK' THEN
      PERFORM * FROM teste.dblink_get_result(p_conexao, false) AS t(x text);
      RETURN v_erro;
    END IF;
    IF v_linhas = 0 THEN RETURN 'OK'; END IF;
  END LOOP;
END $$;
-- A venda de Coca e Molho de A com as duas baixas feitas, e os saldos de
-- partida (Coca 5 e Molho 5, menos 1 de cada pela venda), gravados.
CREATE OR REPLACE FUNCTION teste.venda_baixada202(p_venda text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  UPDATE public.estoque SET quantidade = 5 WHERE produto_id IN (20201, 20202);
  PERFORM teste.venda202(p_venda, 'aaaaaaaa-0000-0000-0000-000000000001',
    '[{"product_id": 20201, "nome": "Coca 202", "qtd": 1}, {"product_id": 20202, "nome": "Molho 202", "qtd": 1}]');
  PERFORM teste.como202('caixa', 'aaaaaaaa-0000-0000-0000-000000000001', 'c2020000-0000-0000-0000-00000000000a');
  PERFORM teste.baixa202(20201, 1, teste.chave202(p_venda, 20201));
  PERFORM teste.baixa202(20202, 1, teste.chave202(p_venda, 20202));
END $$;
-- Quantos impasses o banco já derrubou, contados pelo próprio Postgres. A
-- conta de cada conexão chega quando ela sai: espera as conexões do bloco
-- saírem (e, quando se espera um impasse, a conta dele chegar), por até 10 s.
CREATE OR REPLACE FUNCTION teste.impasses202(p_desde bigint, p_esperados integer) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE
  v_prazo timestamptz := clock_timestamp() + interval '10 seconds';
  v_agora bigint;
BEGIN
  LOOP
    PERFORM pg_stat_clear_snapshot();
    SELECT d.deadlocks INTO v_agora FROM pg_stat_database d WHERE d.datname = current_database();
    EXIT WHEN clock_timestamp() >= v_prazo
           OR (v_agora - COALESCE(p_desde, 0) >= p_esperados
               AND NOT EXISTS (SELECT 1 FROM pg_stat_activity WHERE application_name = 'cenario202'));
    PERFORM pg_sleep(0.05);
  END LOOP;
  PERFORM pg_sleep(0.3);
  PERFORM pg_stat_clear_snapshot();
  SELECT d.deadlocks - COALESCE(p_desde, 0) INTO v_agora FROM pg_stat_database d WHERE d.datname = current_database();
  RETURN v_agora;
END $$;
CREATE EXTENSION IF NOT EXISTS dblink WITH SCHEMA teste;
SELECT teste.contagens202() AS contagens_de_antes202 \gset
DROP TABLE IF EXISTS teste.r202_corrida;
CREATE TABLE teste.r202_corrida (bloco int, r jsonb);
GRANT INSERT ON teste.r202_corrida TO authenticated;
SELECT teste.funcionarios202();
SELECT teste.catalogo202();
SELECT format('host=%s port=%s dbname=%s user=%s application_name=cenario202',
         split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port'), current_database(), current_user) AS conexao202 \gset

-- 9. A nota fiscal e a devolução do cancelamento ao mesmo tempo (TD090). A
-- devolução trava a Coca e, antes do Molho, espera: outra sessão grava a
-- devolução da mesma baixa do Molho e só a desfaz depois de 1 s (o tempo que
-- uma venda grande leva entre um produto e outro). Nesse meio tempo chega a
-- nota [Molho, Coca]. Na ordem dos itens, a nota travava o Molho e esperava a
-- Coca; a devolução, solta, pedia o Molho, e o banco derrubava a nota por
-- impasse, inteira. Na ordem do produto, a nota espera a Coca sem segurar
-- nada, e as duas entram.
SELECT teste.venda_baixada202(:V9);
SELECT teste.impasses202(NULL, 0) AS impasses_antes202 \gset
SELECT teste.dblink_connect(c, :'conexao202') FROM unnest(ARRAY['trava202', 'caixa202', 'nota202']) AS c;
SELECT teste.dblink_send_query('trava202', format($q$ BEGIN;
  INSERT INTO public.estoque_baixas_aplicadas (op_id, tenant_id, produto_id, qtd, tipo, venda_id, baixa_op_id)
  VALUES ('b2020000-0000-0000-0000-000000000091', %L, 20202, 1, 'devolucao', %L, %L);
  SELECT pg_sleep(1.0)::text; ROLLBACK $q$, :A, :V9, teste.chave202(:V9, 20202)));
SELECT pg_sleep(0.1);
SELECT teste.dblink_send_query('caixa202', format($q$ BEGIN; SET LOCAL deadlock_timeout = '1s';
  SELECT teste.como202('caixa', %L, %L)::text; SET LOCAL ROLE authenticated;
  INSERT INTO teste.r202_corrida SELECT 9, teste.cancela202(%L, 'cliente desistiu', 'senha-do-gil-202'); COMMIT $q$, :A, :CARLA, :V9));
SELECT pg_sleep(0.2);
SELECT teste.dblink_send_query('nota202', format($q$ BEGIN; SET LOCAL deadlock_timeout = '1s';
  SELECT teste.como202('gerente', %L, %L)::text; SET LOCAL ROLE authenticated;
  SELECT count(*)::text FROM public.importar_nota_fiscal('{"numero": "N202-9", "fornecedor_nome": "Fornecedor 202"}'::jsonb,
    '[{"product_id": "20202", "quantidade_estoque": "5", "descricao_xml": "MOLHO"},
      {"product_id": "20201", "quantidade_estoque": "5", "descricao_xml": "COCA"}]'::jsonb); COMMIT $q$, :A, :GIL));
SELECT teste.terminar202('trava202') AS trava202 \gset
SELECT teste.terminar202('caixa202') AS caixa202 \gset
SELECT teste.terminar202('nota202') AS nota202 \gset
SELECT teste.dblink_disconnect(c) FROM unnest(ARRAY['trava202', 'caixa202', 'nota202']) AS c;
SELECT teste.conferir(teste.impasses202(:impasses_antes202, 0) = 0,
  '9. o banco não derruba ninguém por impasse: nem a nota, nem a devolução');
SELECT teste.conferir(:'nota202' = 'OK',
  '9. a nota fiscal entra inteira com o cancelamento devolvendo ao mesmo tempo (antes o banco a derrubava por impasse)');
SELECT teste.conferir(:'trava202' = 'OK' AND :'caixa202' = 'OK'
                      AND (SELECT r ->> 'cancelada' = 'true' AND r -> 'estoque' -> 'falhou' IS NULL
                                  AND (teste.item202(r, 'devolvido', 20201) ->> 'quantidade')::numeric = 1
                                  AND (teste.item202(r, 'devolvido', 20202) ->> 'quantidade')::numeric = 1
                             FROM teste.r202_corrida WHERE bloco = 9),
  '9. e a venda é cancelada, devolvendo a Coca e o Molho');
SELECT teste.conferir(teste.saldo202(20201) = 10 AND teste.saldo202(20202) = 10,
  '9. a Coca e o Molho ficam com 5 - 1 da venda + 1 de volta + 5 da nota');

-- 10. A planilha de estoque e a devolução ao mesmo tempo (TD090), do mesmo
-- jeito: a planilha [Molho, Coca] da admin.
SELECT teste.venda_baixada202(:V10);
SELECT teste.impasses202(NULL, 0) AS impasses_antes202 \gset
SELECT teste.dblink_connect(c, :'conexao202') FROM unnest(ARRAY['trava202', 'caixa202', 'planilha202']) AS c;
SELECT teste.dblink_send_query('trava202', format($q$ BEGIN;
  INSERT INTO public.estoque_baixas_aplicadas (op_id, tenant_id, produto_id, qtd, tipo, venda_id, baixa_op_id)
  VALUES ('b2020000-0000-0000-0000-000000000101', %L, 20202, 1, 'devolucao', %L, %L);
  SELECT pg_sleep(1.0)::text; ROLLBACK $q$, :A, :V10, teste.chave202(:V10, 20202)));
SELECT pg_sleep(0.1);
SELECT teste.dblink_send_query('caixa202', format($q$ BEGIN; SET LOCAL deadlock_timeout = '1s';
  SELECT teste.como202('caixa', %L, %L)::text; SET LOCAL ROLE authenticated;
  INSERT INTO teste.r202_corrida SELECT 10, teste.cancela202(%L, 'cliente desistiu', 'senha-do-gil-202'); COMMIT $q$, :A, :CARLA, :V10));
SELECT pg_sleep(0.2);
SELECT teste.dblink_send_query('planilha202', format($q$ BEGIN; SET LOCAL deadlock_timeout = '1s';
  SELECT teste.como202('admin', %L, %L)::text; SET LOCAL ROLE authenticated;
  SELECT public.importar_estoque('[{"produto_id": 20202, "quantidade": 20, "minimo": 1},
                                   {"produto_id": 20201, "quantidade": 20, "minimo": 1}]'::jsonb)::text; COMMIT $q$, :A, :ANA));
SELECT teste.terminar202('trava202') AS trava202 \gset
SELECT teste.terminar202('caixa202') AS caixa202 \gset
SELECT teste.terminar202('planilha202') AS planilha202 \gset
SELECT teste.dblink_disconnect(c) FROM unnest(ARRAY['trava202', 'caixa202', 'planilha202']) AS c;
SELECT teste.conferir(teste.impasses202(:impasses_antes202, 0) = 0,
  '10. o banco não derruba ninguém por impasse: nem a planilha, nem a devolução');
SELECT teste.conferir(:'planilha202' = 'OK',
  '10. a planilha entra inteira com o cancelamento devolvendo ao mesmo tempo (antes o banco a derrubava por impasse)');
SELECT teste.conferir(:'trava202' = 'OK' AND :'caixa202' = 'OK'
                      AND (SELECT r ->> 'cancelada' = 'true' AND r -> 'estoque' -> 'falhou' IS NULL
                                  AND (teste.item202(r, 'devolvido', 20201) ->> 'quantidade')::numeric = 1
                                  AND (teste.item202(r, 'devolvido', 20202) ->> 'quantidade')::numeric = 1
                             FROM teste.r202_corrida WHERE bloco = 10),
  '10. e a venda é cancelada, devolvendo a Coca e o Molho');
SELECT teste.conferir(teste.saldo202(20201) = 20 AND teste.saldo202(20202) = 20
                      AND (SELECT count(*) = 2 AND bool_and(saldo_antes = 5 AND saldo_depois = 20)
                             FROM public.estoque_ajustes
                            WHERE tenant_id = :A AND produto_id IN (20201, 20202) AND modo = 'importacao'),
  '10. a planilha grava 20 nos dois, com a trilha do saldo de antes já com a devolução');

-- 11. A devolução que cai por impasse com outro gravador ainda tenta de novo.
-- Este gravador muda o Molho e depois a Coca (a ordem contrária à do
-- produto): a devolução trava a Coca e espera o Molho; o gravador pede a
-- Coca, e o banco derruba a devolução, que espera há mais tempo. Ela desfaz
-- só o que gravou, espera um instante, o gravador termina, e ela devolve na
-- segunda tentativa. Sem a pausa, a nova tentativa pegava a Coca de volta
-- antes do gravador, e as duas caíam no mesmo impasse outra vez.
SELECT teste.venda_baixada202(:V11);
SELECT teste.impasses202(NULL, 0) AS impasses_antes202 \gset
SELECT teste.dblink_connect(c, :'conexao202') FROM unnest(ARRAY['gravador202', 'caixa202']) AS c;
SELECT teste.dblink_send_query('gravador202', $q$ BEGIN;
  UPDATE public.estoque SET quantidade = quantidade + 10 WHERE produto_id = 20202;
  SELECT pg_sleep(0.8)::text;
  UPDATE public.estoque SET quantidade = quantidade + 10 WHERE produto_id = 20201; COMMIT $q$);
SELECT pg_sleep(0.1);
SELECT teste.dblink_send_query('caixa202', format($q$ BEGIN; SET LOCAL deadlock_timeout = '1s';
  SELECT teste.como202('caixa', %L, %L)::text; SET LOCAL ROLE authenticated;
  INSERT INTO teste.r202_corrida SELECT 11, teste.cancela202(%L, 'cliente desistiu', 'senha-do-gil-202'); COMMIT $q$, :A, :CARLA, :V11));
SELECT teste.terminar202('gravador202') AS gravador202 \gset
SELECT teste.terminar202('caixa202') AS caixa202 \gset
SELECT teste.dblink_disconnect(c) FROM unnest(ARRAY['gravador202', 'caixa202']) AS c;
SELECT teste.conferir(teste.impasses202(:impasses_antes202, 1) = 1,
  '11. o banco derruba uma vez por impasse a devolução, que espera há mais tempo');
SELECT teste.conferir(:'gravador202' = 'OK' AND :'caixa202' = 'OK'
                      AND (SELECT r ->> 'cancelada' = 'true' AND r -> 'estoque' -> 'falhou' IS NULL
                                  AND (teste.item202(r, 'devolvido', 20201) ->> 'quantidade')::numeric = 1
                                  AND (teste.item202(r, 'devolvido', 20202) ->> 'quantidade')::numeric = 1
                             FROM teste.r202_corrida WHERE bloco = 11),
  '11. a devolução que cai por impasse com um gravador na ordem contrária tenta de novo e devolve a Coca e o Molho');
SELECT teste.conferir(teste.saldo202(20201) = 15 AND teste.saldo202(20202) = 15,
  '11. e os dois entram: 5 - 1 da venda + 10 do gravador + 1 de volta');

-- 12. A planilha de estoque da função de servidor importar-dados (B-01 do
-- ajuste da revisão). Ela não passa pela importar_estoque: grava cada lote com
-- um upsert só, pela chave de servidor, e o upsert de várias linhas trava o
-- estoque na ordem em que elas vêm. A função monta os lotes na ordem do
-- produto (emOrdemDoProduto, src/features/importacao/regras/plano.js, com
-- teste); aqui, o lote dela, como o PostgREST o grava, chega no meio da
-- devolução, do mesmo jeito do bloco 10. Na ordem da planilha [Molho, Coca],
-- o banco derrubava a planilha ou a devolução por impasse.
SELECT teste.venda_baixada202(:V12);
SELECT teste.impasses202(NULL, 0) AS impasses_antes202 \gset
SELECT teste.dblink_connect(c, :'conexao202') FROM unnest(ARRAY['trava202', 'caixa202', 'servidor202']) AS c;
SELECT teste.dblink_send_query('trava202', format($q$ BEGIN;
  INSERT INTO public.estoque_baixas_aplicadas (op_id, tenant_id, produto_id, qtd, tipo, venda_id, baixa_op_id)
  VALUES ('b2020000-0000-0000-0000-000000000121', %L, 20202, 1, 'devolucao', %L, %L);
  SELECT pg_sleep(1.0)::text; ROLLBACK $q$, :A, :V12, teste.chave202(:V12, 20202)));
SELECT pg_sleep(0.1);
SELECT teste.dblink_send_query('caixa202', format($q$ BEGIN; SET LOCAL deadlock_timeout = '1s';
  SELECT teste.como202('caixa', %L, %L)::text; SET LOCAL ROLE authenticated;
  INSERT INTO teste.r202_corrida SELECT 12, teste.cancela202(%L, 'cliente desistiu', 'senha-do-gil-202'); COMMIT $q$, :A, :CARLA, :V12));
SELECT pg_sleep(0.2);
SELECT teste.dblink_send_query('servidor202', format($q$ BEGIN; SET LOCAL deadlock_timeout = '1s'; SET LOCAL ROLE service_role;
  INSERT INTO public.estoque (produto_id, quantidade, minimo, tenant_id, updated_at)
  SELECT x.produto_id, x.quantidade, x.minimo, x.tenant_id, x.updated_at
    FROM json_populate_recordset(NULL::public.estoque, %L) AS x
  ON CONFLICT (produto_id) DO UPDATE
     SET quantidade = EXCLUDED.quantidade, minimo = EXCLUDED.minimo,
         tenant_id = EXCLUDED.tenant_id, updated_at = EXCLUDED.updated_at; COMMIT $q$,
  json_build_array(json_build_object('produto_id', 20201, 'quantidade', 30, 'minimo', 1, 'tenant_id', :A, 'updated_at', now()),
                   json_build_object('produto_id', 20202, 'quantidade', 30, 'minimo', 1, 'tenant_id', :A, 'updated_at', now()))));
SELECT teste.terminar202('trava202') AS trava202 \gset
SELECT teste.terminar202('caixa202') AS caixa202 \gset
SELECT teste.terminar202('servidor202') AS servidor202 \gset
SELECT teste.dblink_disconnect(c) FROM unnest(ARRAY['trava202', 'caixa202', 'servidor202']) AS c;
SELECT teste.conferir(teste.impasses202(:impasses_antes202, 0) = 0,
  '12. o banco não derruba ninguém por impasse: nem o lote da planilha da função de servidor, nem a devolução');
SELECT teste.conferir(:'servidor202' = 'OK' AND :'trava202' = 'OK' AND :'caixa202' = 'OK'
                      AND (SELECT r ->> 'cancelada' = 'true' AND r -> 'estoque' -> 'falhou' IS NULL
                                  AND (teste.item202(r, 'devolvido', 20201) ->> 'quantidade')::numeric = 1
                                  AND (teste.item202(r, 'devolvido', 20202) ->> 'quantidade')::numeric = 1
                             FROM teste.r202_corrida WHERE bloco = 12),
  '12. o lote entra inteiro e a venda é cancelada, devolvendo a Coca e o Molho');
SELECT teste.conferir(teste.saldo202(20201) = 30 AND teste.saldo202(20202) = 30,
  '12. a planilha grava 30 nos dois, depois da devolução');

-- Tudo o que os blocos 9 a 12 gravaram sai, para os outros cenários acharem o
-- banco como estava.
BEGIN;
SET LOCAL session_replication_role = replica;
DELETE FROM public.estoque_entradas WHERE nota_fiscal_id IN (SELECT id FROM public.notas_fiscais WHERE tenant_id = :A AND numero LIKE 'N202%');
DELETE FROM public.notas_fiscais_itens WHERE nota_fiscal_id IN (SELECT id FROM public.notas_fiscais WHERE tenant_id = :A AND numero LIKE 'N202%');
DELETE FROM public.notas_fiscais WHERE tenant_id = :A AND numero LIKE 'N202%';
DELETE FROM public.estoque_ajustes WHERE produto_id IN (20201, 20202, 20203, 20291);
DELETE FROM public.senha_admin_tentativas WHERE auth_id::text LIKE 'c2020000-0000-0000-0000-0000000000__';
DELETE FROM public.estoque_baixas_aplicadas WHERE produto_id IN (20201, 20202, 20203, 20291) OR subproduto_id = :SUB;
DELETE FROM public.estoque WHERE produto_id IN (20201, 20202, 20203, 20291);
DELETE FROM public.estoque_subprodutos WHERE subproduto_id = :SUB;
DELETE FROM public.subprodutos WHERE id = :SUB;
DELETE FROM public.venda_itens WHERE venda_id IN (:V9, :V10, :V11, :V12);
DELETE FROM public.vendas WHERE id IN (:V9, :V10, :V11, :V12);
DELETE FROM public.products WHERE id IN (20201, 20202, 20203, 20291);
DELETE FROM public.users WHERE id BETWEEN 20201 AND 20208;
DELETE FROM auth.users WHERE id::text LIKE 'c2020000-0000-0000-0000-0000000000__';
COMMIT;
DROP TABLE teste.r202_corrida;
SELECT teste.contagens202() AS contagens_de_depois202 \gset
SELECT teste.conferir(:'contagens_de_antes202'::jsonb = :'contagens_de_depois202'::jsonb,
  '12. e os blocos de gravações ao mesmo tempo (9 a 12) não deixam nada gravado no banco');

-- ── Ajuste da revisão da rodada 333 ──────────────────────────────────
\set V15 '''c2020000-0000-4000-8000-000000000015'''
-- Executa e devolve quantas linhas mudaram, ou -1 com a recusa.
CREATE OR REPLACE FUNCTION teste.linhas202(p_sql text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  v integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS v = ROW_COUNT;
  RETURN v;
EXCEPTION WHEN others THEN
  RETURN -1;
END $$;
GRANT EXECUTE ON FUNCTION teste.linhas202(text) TO authenticated;
-- O roteiro de voltar atrás como o dono cola no SQL Editor, sem o BEGIN e o
-- COMMIT dele: aqui a transação é a do próprio bloco, desfeita no fim.
CREATE OR REPLACE FUNCTION teste.voltar202(p_raiz text) RETURNS text LANGUAGE sql AS $$
  SELECT regexp_replace(pg_read_file(p_raiz || '/supabase/ops/VOLTAR_20270512_estoque_chave_por_loja.sql'),
                        '^(BEGIN|COMMIT);$', '', 'gn');
$$;
-- A definição de uma função, para conferir o corpo que vale.
CREATE OR REPLACE FUNCTION teste.def202(p_funcao text) RETURNS text LANGUAGE sql AS $$
  SELECT pg_get_functiondef(p_funcao::regprocedure);
$$;

-- 13. O gerente desligado, com o token ainda valendo, não grava nota fiscal
-- nenhuma (S-1). Antes, a nota sem item vinculado entrava (só a soma do saldo,
-- pela entrada_estoque, conferia o cadastro), e as tabelas da nota aceitavam a
-- gravação direta de quem tinha o cargo no token. A nota do gerente ativo
-- continua entrando, com ou sem item vinculado.
BEGIN;
SELECT teste.funcionarios202();
SELECT teste.catalogo202();
SELECT teste.como202('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.nota202('N202-12A', '[{"descricao_xml": "FRETE", "quantidade": "1", "preco_unitario": "10", "preco_total": "10"}]') = 'OK'
                      AND teste.nota202('N202-12B', '[{"product_id": "20201", "quantidade_estoque": "4", "descricao_xml": "COCA"}]') = 'OK',
  '13. o gerente ativo lança a nota sem item vinculado e a com item');
SELECT teste.como202('gerente', :A, :IVO);
SELECT teste.conferir(teste.nota202('N202-12C', '[{"descricao_xml": "FRETE", "quantidade": "1", "preco_unitario": "10", "preco_total": "10"}]')
                        = '42501 Só o gerente ou o administrador lança a nota fiscal de entrada.',
  '13. a nota sem item vinculado do gerente desligado, com o token ainda valendo, é recusada inteira (antes entrava)');
SELECT teste.conferir(teste.nota202('N202-12D', '[{"product_id": "20201", "quantidade_estoque": "4", "descricao_xml": "COCA"}]')
                        = '42501 Só o gerente ou o administrador lança a nota fiscal de entrada.',
  '13. e a com item vinculado, com a mesma frase');
SELECT teste.conferir(teste.recusa202($$INSERT INTO public.notas_fiscais (numero, fornecedor_nome) VALUES ('N202-12E', 'Fornecedor 202')$$) LIKE '42501 %row-level security%'
                      AND teste.recusa202($$INSERT INTO public.notas_fiscais_itens (nota_fiscal_id, descricao_xml)
                                            SELECT id, 'ITEM' FROM public.notas_fiscais WHERE numero = 'N202-12A'$$) LIKE '42501 %row-level security%'
                      AND teste.recusa202($$INSERT INTO public.estoque_entradas (product_id, quantidade) VALUES (20201, 4)$$) LIKE '42501 %row-level security%',
  '13. o gerente desligado não grava direto a nota, o item nem a entrada do histórico de compras (antes gravava)');
SELECT teste.conferir(teste.linhas202($$UPDATE public.notas_fiscais SET fornecedor_nome = 'Outro' WHERE numero = 'N202-12A'$$) = 0
                      AND teste.linhas202($$DELETE FROM public.estoque_entradas WHERE nota_fiscal_id IN (SELECT id FROM public.notas_fiscais WHERE numero = 'N202-12B')$$) = 0
                      AND teste.linhas202($$DELETE FROM public.notas_fiscais_itens WHERE nota_fiscal_id IN (SELECT id FROM public.notas_fiscais WHERE numero = 'N202-12B')$$) = 0
                      AND teste.linhas202($$DELETE FROM public.notas_fiscais WHERE numero = 'N202-12A'$$) = 0,
  '13. nem muda ou apaga a nota, os itens e o histórico que existem (antes apagava)');
SELECT teste.como202('caixa', :A, :CARLA);
SELECT teste.conferir(teste.nota202('N202-12F', '[{"descricao_xml": "FRETE", "quantidade": "1"}]')
                        = '42501 Só o gerente ou o administrador lança a nota fiscal de entrada.',
  '13. a caixa recebe a mesma frase');
SELECT teste.como202('gerente', :A, :GIL);
SELECT teste.conferir(teste.linhas202($$INSERT INTO public.notas_fiscais (numero, fornecedor_nome) VALUES ('N202-12G', 'Fornecedor 202')$$) = 1,
  '13. o gerente ativo continua passando pelas regras das tabelas da nota, como antes');
RESET ROLE;
SELECT teste.conferir((SELECT array_agg(numero ORDER BY numero) FROM public.notas_fiscais WHERE tenant_id = :A AND numero LIKE 'N202-12%') = '{N202-12A,N202-12B,N202-12G}'
                      AND (SELECT fornecedor_nome FROM public.notas_fiscais WHERE numero = 'N202-12A') = 'Fornecedor 202'
                      AND (SELECT count(*) FROM public.estoque_entradas WHERE tenant_id = :A AND product_id = 20201) = 1
                      AND teste.saldo202(20201) = 9,
  '13. ficaram só as notas do gerente ativo, como ele gravou, e o saldo da Coca soma só a dele');
SELECT teste.conferir((SELECT count(*) FROM pg_policies
                        WHERE schemaname = 'public' AND tablename IN ('notas_fiscais', 'notas_fiscais_itens', 'estoque_entradas')
                          AND policyname = tablename || '_' || lower(cmd) || '_so_gestao_ativa'
                          AND permissive = 'RESTRICTIVE' AND roles = '{authenticated}'
                          AND (cmd = 'INSERT' OR qual = 'gestao_ativa_no_cadastro()')
                          AND (cmd = 'DELETE' OR with_check = 'gestao_ativa_no_cadastro()')) = 9,
  '13. as três tabelas da nota têm as travas de criar, mudar e apagar, RESTRICTIVE, só para a gestão ativa no cadastro');
ROLLBACK;

-- 14. O token sem estabelecimento é recusado com a frase, antes de qualquer
-- gravação (B-02). Antes, a mensalidade deixava passar (sem linha de
-- assinatura, assinatura_ativa(NULL) é verdade), e quem recusava era a linha
-- da chave sem estabelecimento (23502) ou a conferência do cadastro.
BEGIN;
SELECT teste.funcionarios202();
SELECT teste.catalogo202();
SELECT teste.como202('caixa', NULL, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.baixa202(20201, 1, 'b2020000-0000-0000-0000-000000000141')
                        = '42501 Este acesso não tem estabelecimento. Saia e entre de novo para mexer no estoque.',
  '14. a baixa com o token sem estabelecimento é recusada com a frase (antes, pela linha sem estabelecimento)');
SELECT teste.conferir(teste.baixa_sub202(:SUB, 1, 'b2020000-0000-0000-0000-000000000142')
                        = '42501 Este acesso não tem estabelecimento. Saia e entre de novo para mexer no estoque.',
  '14. a do subproduto também');
SELECT teste.como202('gerente', NULL, :GIL);
SELECT teste.conferir(teste.entrada202(20201, 1, 'b2020000-0000-0000-0000-000000000143')
                        = '42501 Este acesso não tem estabelecimento. Saia e entre de novo para mexer no estoque.',
  '14. e a entrada');
SELECT set_config('request.jwt.claims', json_build_object('sub', :CARLA, 'role', 'authenticated',
                    'app_metadata', json_build_object('gastro_role', 'caixa', 'tenant_id', 'null'))::text, true);
SELECT teste.conferir(teste.baixa202(20201, 1, 'b2020000-0000-0000-0000-000000000144')
                        = '42501 Este acesso não tem estabelecimento. Saia e entre de novo para mexer no estoque.',
  '14. e o token com o estabelecimento ilegível, que vale como sem estabelecimento');
RESET ROLE;
SELECT teste.conferir(teste.saldo202(20201) = 5 AND teste.saldo_sub202(:SUB) = 2
                      AND NOT EXISTS (SELECT 1 FROM public.estoque_baixas_aplicadas WHERE op_id::text LIKE 'b2020000-0000-0000-0000-00000000014_'),
  '14. nada mudou no saldo, e nenhuma chave ficou gravada');
ROLLBACK;

-- 15. O voltar atrás (A-1). O roteiro de antes (reaplicar a 20270412 e só
-- depois trocar a chave) parava a baixa de todas as lojas no meio do caminho:
-- com os corpos de antes e a chave nova, o ON CONFLICT (op_id) não tinha
-- índice que casasse.
BEGIN;
SELECT teste.funcionarios202();
SELECT teste.catalogo202();
SELECT COALESCE(teste.recusa202(pg_read_file(:'raiz' || '/supabase/migrations/20270412_estoque_devolve_o_que_saiu.sql')), 'aplicada') AS antiga202 \gset
SELECT teste.como202('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(:'antiga202' = 'aplicada'
                      AND teste.baixa202(20201, 1, 'b2020000-0000-0000-0000-000000000151')
                            LIKE '42P10 there is no unique or exclusion constraint matching the ON CONFLICT specification%',
  '15. (o defeito) o voltar atrás de antes, que reaplicava a 20270412 com a chave nova, parava a baixa no meio do caminho');
RESET ROLE;
ROLLBACK;

-- O roteiro novo desiste sem mudar nada com a mesma chave em dois
-- estabelecimentos: a chave de antes é uma só para todos.
BEGIN;
SELECT teste.funcionarios202();
SELECT teste.catalogo202();
SELECT teste.como202('caixa', :B, :BIA); SET LOCAL ROLE authenticated;
SELECT teste.baixa202(20291, 1, teste.chave202(:V15, 20201));
SELECT teste.como202('caixa', :A, :CARLA);
SELECT teste.baixa202(20201, 1, teste.chave202(:V15, 20201));
RESET ROLE;
SELECT teste.recusa202(teste.voltar202(:'raiz')) AS voltar202 \gset
SELECT teste.conferir(:'voltar202' LIKE '23505 Nada mudou: 1 chave(s) de estoque_baixas_aplicadas estão em mais de um estabelecimento%',
  '15. com a mesma chave em dois estabelecimentos, o voltar atrás desiste e diz por quê');
SELECT teste.conferir(teste.chave_da_tabela202() = 'PRIMARY KEY (tenant_id, op_id), estabelecimento obrigatório'
                      AND position('ON CONFLICT (tenant_id, op_id)' in teste.def202('public.baixar_estoque(bigint, numeric, uuid)')) > 0
                      AND to_regclass('public.estoque_baixas_aplicadas_op_id_voltar') IS NULL,
  '15. e nada muda: a chave, as funções e os índices ficam como estavam');
ROLLBACK;

-- O roteiro novo, numa execução só: confere, cria o índice da chave sozinha,
-- reaplica os corpos de antes e troca a chave. Depois dele a baixa funciona.
BEGIN;
SELECT teste.funcionarios202();
SELECT teste.catalogo202();
SELECT teste.venda202(:V15, :A, '[{"product_id": 20201, "nome": "Coca 202", "qtd": 1}, {"product_id": 20202, "nome": "Molho 202", "qtd": 1}]');
SELECT teste.como202('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.baixa202(20201, 1, teste.chave202(:V15, 20201));
SELECT teste.como202('caixa', :B, :BIA);
SELECT teste.baixa202(20291, 1, 'b2020000-0000-0000-0000-000000000152');
RESET ROLE;
SELECT COALESCE(teste.recusa202(teste.voltar202(:'raiz')), 'voltou') AS voltar202 \gset
SELECT teste.conferir(:'voltar202' = 'voltou'
                      AND teste.chave_da_tabela202() = 'PRIMARY KEY (op_id), estabelecimento obrigatório',
  '15. o voltar atrás roda inteiro, numa execução só, e a chave volta a ser a da operação');
SELECT teste.conferir((SELECT bool_and(position('ON CONFLICT (op_id)' in teste.def202(f)) > 0
                                       AND position('ON CONFLICT (tenant_id, op_id)' in teste.def202(f)) = 0)
                         FROM unnest(ARRAY['public.baixar_estoque(bigint, numeric, uuid)', 'public.baixar_estoque_subproduto(uuid, numeric, uuid)',
                                           'public.entrada_estoque(bigint, numeric, uuid)', 'public.estoque_devolver_da_venda(text)']) AS f)
                      AND position('gestao_ativa_no_cadastro' in teste.def202('public.entrada_estoque(bigint, numeric, uuid)')) = 0
                      AND position('gestao_ativa_no_cadastro' in teste.def202('public.importar_nota_fiscal(jsonb, jsonb)')) = 0
                      AND position('ORDER BY 1, x.n' in teste.def202('public.importar_nota_fiscal(jsonb, jsonb)')) = 0
                      AND position('ORDER BY v_ids' in teste.def202('public.importar_estoque(jsonb)')) = 0
                      AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND policyname LIKE '%\_so\_gestao\_ativa'
                                         AND tablename IN ('notas_fiscais', 'notas_fiscais_itens', 'estoque_entradas'))
                      AND to_regclass('public.estoque_baixas_aplicadas_op_id_voltar') IS NULL
                      AND to_regclass('public.estoque_baixas_aplicadas_uma_devolucao_por_baixa') IS NOT NULL,
  '15. as seis funções voltam ao corpo de antes, as travas das tabelas da nota saem, e o índice da chave sozinha vira a chave');
SELECT teste.como202('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.baixa202(20202, 1, teste.chave202(:V15, 20202)) = '4'
                      AND teste.baixa202(20202, 1, teste.chave202(:V15, 20202)) = '4',
  '15. depois do voltar atrás a baixa funciona, e a repetida não desconta de novo');
SELECT teste.conferir(teste.baixa202(20201, 1, teste.chave202(:V15, 20201)) = '4',
  '15. a baixa gravada antes dele, com a chave por estabelecimento, continua valendo uma vez só');
SELECT teste.conferir(teste.baixa202(20201, 1, 'b2020000-0000-0000-0000-000000000152')
                        = '23505 A baixa do estoque foi recusada porque a identificação dela já é usada por outro estabelecimento.',
  '15. e a recusa da chave de outro estabelecimento volta, como era antes da 20270512');
CREATE TEMP TABLE r202_15 AS SELECT teste.cancela202(:V15, 'cliente desistiu', 'senha-do-gil-202') AS r;
RESET ROLE;
SELECT teste.conferir((SELECT r ->> 'cancelada' = 'true'
                              AND (teste.item202(r, 'devolvido', 20201) ->> 'quantidade')::numeric = 1
                              AND (teste.item202(r, 'devolvido', 20202) ->> 'quantidade')::numeric = 1 FROM r202_15)
                      AND teste.saldo202(20201) = 5 AND teste.saldo202(20202) = 5 AND teste.saldo202(20291) = 6,
  '15. e o cancelamento devolve a Coca e o Molho pelo corpo de antes');
ROLLBACK;
