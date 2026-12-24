-- Cenários da 20270344 (rodada 295, defeito g2 do QA de 24/12/2026): cancelar a
-- venda devolve ao estoque só o que a venda de fato tirou do saldo.
--
-- O DEFEITO: a baixa da venda trava o saldo em zero (GREATEST(0, ...)), mas
-- guardava em estoque_baixas_aplicadas só a quantidade pedida; no cancelamento,
-- o app devolvia a quantidade vendida pela entrada_estoque. Com o saldo zero, a
-- venda não tirava nada e o cancelamento punha 1: estoque sem origem.
--
-- O que se confere aqui:
--   1. o defeito: a baixa com saldo zero registra que nada saiu, e cancelar a
--      venda não põe unidade nenhuma no estoque;
--   2. com saldo, a baixa registra o que saiu e o cancelamento devolve isso,
--      com a trilha da devolução ligada à venda;
--   3. a baixa que tirou só parte (saldo menor que a venda) devolve só essa
--      parte, mesmo com entrada de mercadoria depois;
--   4. combo e escolhas da venda do balcão: cada produto volta pelo que a baixa
--      dele tirou, e o subproduto do combo não volta (a regra);
--   5. uma vez só: cancelar de novo é recusado e não devolve; a devolução
--      repetida por dentro não soma de novo; a baixa da fila que chega depois
--      do cancelamento não desconta;
--   6. a venda do delivery (a baixa dentro da registrar_venda_delivery) volta
--      pelo mesmo caminho, com combo, e o subproduto não volta;
--   7. a venda sem baixa ligada (de antes desta versão) e a baixa de antes da
--      migration (sem o que saiu) não devolvem nada sozinhas: vão para conferir;
--   8. outro estabelecimento não cancela nem recebe nada, e a baixa de produto
--      de outra loja não tira nem devolve nada lá;
--   9. senha errada, cargo sem permissão, visitante e mensalidade bloqueada não
--      cancelam nem devolvem; a função da devolução fica fechada ao app;
--  10. a baixa do subproduto também registra o que saiu;
--  11. a chave que o app calcula (chaveDaBaixa.js) é a que o banco refaz;
--  12. a venda não cancelada não devolve, e o produto sem linha vai conferir;
--  13. a devolução que falha deixa a venda cancelada e responde só o código
--      do erro, sem a mensagem (ajuste 1 da revisão);
--  14. a consulta dos cancelamentos de antes, como está no spec, acha o caso
--      do defeito, lista também o que a marca não pega e separa a nota.
-- A 20270344 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set CARLA '''c1700000-0000-0000-0000-00000000000a'''
\set GABI '''c1700000-0000-0000-0000-00000000000c'''
\set BIA '''c1700000-0000-0000-0000-00000000000e'''
\set V1 '''c1700000-0000-4000-8000-000000000001'''
\set V2 '''c1700000-0000-4000-8000-000000000002'''
\set V3 '''c1700000-0000-4000-8000-000000000003'''
\set V4 '''c1700000-0000-4000-8000-000000000004'''
\set V5 '''c1700000-0000-4000-8000-000000000005'''
\set V6 '''c1700000-0000-4000-8000-000000000006'''
\set V7 '''c1700000-0000-4000-8000-000000000007'''
\set V8 '''c1700000-0000-4000-8000-000000000008'''
\set SUB '''5a170000-0000-0000-0000-000000000001'''

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como170(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- A chave da baixa de um produto numa venda, a mesma que o app calcula.
CREATE OR REPLACE FUNCTION teste.chave170(p_venda text, p_produto bigint) RETURNS uuid LANGUAGE sql AS $$
  SELECT md5('venda:' || p_venda || ':produto:' || p_produto)::uuid;
$$;
-- A baixa da venda como o app manda (CatalogoProvider.baixarEstoque com a
-- venda): o saldo que voltou, ou 'SQLSTATE mensagem'.
CREATE OR REPLACE FUNCTION teste.baixa170(p_produto bigint, p_qtd numeric, p_venda text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_saldo numeric;
BEGIN
  SELECT b.quantidade INTO v_saldo FROM public.baixar_estoque(p_produto, p_qtd, teste.chave170(p_venda, p_produto)) b;
  RETURN v_saldo::text;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- O cancelamento como o app novo chama: o json, ou {"erro": "SQLSTATE mensagem"}.
-- Como no PostgREST, o erro desfaz a chamada inteira.
CREATE OR REPLACE FUNCTION teste.cancela170(p_venda text, p_motivo text, p_senha text) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.cancelar_venda_devolvendo_estoque(p_venda, p_motivo, p_senha)::jsonb;
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa170(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
GRANT EXECUTE ON FUNCTION teste.como170(text, uuid, uuid), teste.chave170(text, bigint),
  teste.baixa170(bigint, numeric, text), teste.cancela170(text, text, text), teste.recusa170(text)
  TO anon, authenticated;

-- Lidas pelo dono do banco (o cenário volta a ele com RESET ROLE).
-- A linha da baixa, inteira, em json: sem a coluna nova, 'saiu' vem nulo.
CREATE OR REPLACE FUNCTION teste.baixa_registrada170(p_op uuid) RETURNS jsonb LANGUAGE sql AS $$
  SELECT to_jsonb(b) FROM public.estoque_baixas_aplicadas b WHERE b.op_id = p_op;
$$;
CREATE OR REPLACE FUNCTION teste.saldo170(p_produto bigint) RETURNS numeric LANGUAGE sql AS $$
  SELECT quantidade FROM public.estoque WHERE produto_id = p_produto;
$$;
CREATE OR REPLACE FUNCTION teste.saldo_sub170(p_sub uuid) RETURNS numeric LANGUAGE sql AS $$
  SELECT quantidade FROM public.estoque_subprodutos WHERE subproduto_id = p_sub;
$$;
-- Um produto de uma das listas da parte 'estoque' da resposta.
CREATE OR REPLACE FUNCTION teste.item170(p_resposta jsonb, p_lista text, p_produto bigint) RETURNS jsonb LANGUAGE sql AS $$
  SELECT i FROM jsonb_array_elements(p_resposta -> 'estoque' -> p_lista) i WHERE i ->> 'produto_id' = p_produto::text;
$$;
CREATE OR REPLACE FUNCTION teste.tamanho170(p_resposta jsonb, p_lista text) RETURNS integer LANGUAGE sql AS $$
  SELECT COALESCE(jsonb_array_length(p_resposta -> 'estoque' -> p_lista), -1);
$$;
-- As devoluções gravadas para uma venda.
CREATE OR REPLACE FUNCTION teste.devolucoes170(p_venda text) RETURNS integer LANGUAGE sql AS $$
  SELECT count(*)::integer FROM public.estoque_baixas_aplicadas
   WHERE to_jsonb(estoque_baixas_aplicadas) ->> 'venda_id' = p_venda AND tipo = 'devolucao';
$$;

-- Funcionários. Loja A: Carla (caixa, quem vende e cancela), Gil (gerente,
-- 'senha-do-gil-170'), Gabi (garçom). Loja B: Beto (gerente,
-- 'senha-do-beto-170') e Bia (caixa).
CREATE OR REPLACE FUNCTION teste.funcionarios170() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email, encrypted_password) VALUES
    ('c1700000-0000-0000-0000-00000000000a', 'carla170@loja.test', extensions.crypt('senha-da-carla-170', extensions.gen_salt('bf'))),
    ('c1700000-0000-0000-0000-00000000000b', 'gil170@loja.test', extensions.crypt('senha-do-gil-170', extensions.gen_salt('bf'))),
    ('c1700000-0000-0000-0000-00000000000c', 'gabi170@loja.test', extensions.crypt('senha-da-gabi-170', extensions.gen_salt('bf'))),
    ('c1700000-0000-0000-0000-00000000000d', 'beto170@loja.test', extensions.crypt('senha-do-beto-170', extensions.gen_salt('bf'))),
    ('c1700000-0000-0000-0000-00000000000e', 'bia170@loja.test', extensions.crypt('senha-da-bia-170', extensions.gen_salt('bf')));
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id) VALUES
    (17001, 'Carla do Caixa 170', 'carla170', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1700000-0000-0000-0000-00000000000a'),
    (17002, 'Gil Gerente 170', 'gil170', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1700000-0000-0000-0000-00000000000b'),
    (17003, 'Gabi Garçom 170', 'gabi170', 'garcom', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1700000-0000-0000-0000-00000000000c'),
    (17004, 'Beto Gerente B 170', 'beto170', 'gerente', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1700000-0000-0000-0000-00000000000d'),
    (17005, 'Bia do Caixa B 170', 'bia170', 'caixa', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1700000-0000-0000-0000-00000000000e');
$$;

-- Catálogo. Loja A: 17001 Pastel (saldo zero, como nasce no cadastro), 17002
-- Coca (saldo 5), 17003 Batata (escolha, saldo 1), 17004 Molho (do combo,
-- saldo 5), e o subproduto Guardanapo do combo, que controla estoque (saldo
-- 1). Loja B: 17091 Pastel B (saldo 7).
CREATE OR REPLACE FUNCTION teste.catalogo170() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.products (id, name, price, category, tenant_id) VALUES
    (17001, 'Pastel 170', 10, 'Lanches', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (17002, 'Coca 170', 6, 'Bebidas', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (17003, 'Batata 170', 8, 'Porções', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (17004, 'Molho 170', 2, 'Adicionais', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (17091, 'Pastel B 170', 10, 'Lanches', 'bbbbbbbb-0000-0000-0000-000000000002');
  INSERT INTO public.estoque (produto_id, tenant_id, quantidade, minimo) VALUES
    (17001, 'aaaaaaaa-0000-0000-0000-000000000001', 0, 10),
    (17002, 'aaaaaaaa-0000-0000-0000-000000000001', 5, 1),
    (17003, 'aaaaaaaa-0000-0000-0000-000000000001', 1, 1),
    (17004, 'aaaaaaaa-0000-0000-0000-000000000001', 5, 1),
    (17091, 'bbbbbbbb-0000-0000-0000-000000000002', 7, 1);
  INSERT INTO public.subprodutos (id, nome, controla_estoque, tenant_id) VALUES
    ('5a170000-0000-0000-0000-000000000001', 'Guardanapo 170', true, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.estoque_subprodutos (subproduto_id, tenant_id, quantidade, minimo) VALUES
    ('5a170000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 1, 0);
$$;

-- Uma venda do balcão gravada, como a registrar_venda_completa gravaria: os
-- itens são {"product_id", "nome", "qtd", "composicao"}.
CREATE OR REPLACE FUNCTION teste.venda170(p_id text, p_tenant uuid, p_itens jsonb) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.vendas (id, comanda, total, tenant_id) VALUES (p_id, 'C170', 10, p_tenant);
  INSERT INTO public.venda_itens (venda_id, product_id, nome, preco, qtd, tenant_id, composicao)
  SELECT p_id, (i ->> 'product_id')::bigint, i ->> 'nome', 10, (i ->> 'qtd')::numeric, p_tenant, i -> 'composicao'
    FROM jsonb_array_elements(p_itens) i;
$$;

-- 1. O defeito (QA g2): o Pastel com saldo zero é vendido e a venda é
-- cancelada. A baixa não tira nada (o saldo trava em zero), e o cancelamento
-- punha 1 no estoque, uma unidade que nunca entrou.
BEGIN;
SELECT teste.funcionarios170();
SELECT teste.catalogo170();
SELECT teste.venda170(:V1, :A, '[{"product_id": 17001, "nome": "Pastel 170", "qtd": 1}]');
SELECT teste.como170('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.baixa170(17001, 1, :V1) = '0', '1. a venda do Pastel com saldo zero deixa o saldo em zero');
RESET ROLE;
SELECT teste.conferir((teste.baixa_registrada170(teste.chave170(:V1, 17001)) ->> 'qtd')::numeric = 1
                      AND (teste.baixa_registrada170(teste.chave170(:V1, 17001)) ->> 'saiu')::numeric = 0,
  '1. a baixa com saldo zero registra que nada saiu do saldo (o defeito: guardava só a quantidade pedida)');
SELECT teste.como170('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r170_1 AS SELECT teste.cancela170(:V1, 'cliente desistiu', 'senha-do-gil-170') AS r;
RESET ROLE;
SELECT teste.conferir((SELECT r ->> 'cancelada' = 'true' AND r ->> 'autorizado_por' = 'Gil Gerente 170' FROM r170_1)
                      AND teste.saldo170(17001) = 0,
  '1. cancelar a venda feita com saldo zero não põe unidade nenhuma no estoque (o defeito: punha 1)');
SELECT teste.conferir((SELECT (teste.item170(r, 'nao_saiu', 17001) ->> 'quantidade')::numeric = 1
                              AND teste.item170(r, 'nao_saiu', 17001) ->> 'nome' = 'Pastel 170'
                              AND teste.tamanho170(r, 'devolvido') = 0 AND teste.tamanho170(r, 'a_conferir') = 0
                              AND (r -> 'estoque' ->> 'baixas_da_venda')::integer = 1 FROM r170_1),
  '1. a resposta diz que o Pastel não voltou porque a venda não tinha tirado do saldo');
SELECT teste.conferir(teste.devolucoes170(:V1) = 0, '1. nenhuma devolução gravada: nada saiu, nada volta');
SELECT teste.conferir((SELECT cancelada AND cancelada_por = 'Carla do Caixa 170' FROM public.vendas WHERE id = :V1),
  '1. a venda fica cancelada como na cancelar_venda_fechada, com quem estava logado');
ROLLBACK;

-- 2. Com saldo: a baixa tira 2 Cocas de 5, e cancelar devolve as 2, com a
-- trilha da devolução ligada à venda.
BEGIN;
SELECT teste.funcionarios170();
SELECT teste.catalogo170();
SELECT teste.venda170(:V2, :A, '[{"product_id": 17002, "nome": "Coca 170", "qtd": 2}]');
SELECT teste.como170('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.baixa170(17002, 2, :V2) = '3', '2. a venda de 2 Cocas com saldo 5 deixa 3');
RESET ROLE;
SELECT teste.conferir((teste.baixa_registrada170(teste.chave170(:V2, 17002)) ->> 'saiu')::numeric = 2,
  '2. a baixa registra que saíram 2');
SELECT teste.como170('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r170_2 AS SELECT teste.cancela170(:V2, 'cliente desistiu', 'senha-do-gil-170') AS r;
RESET ROLE;
SELECT teste.conferir(teste.saldo170(17002) = 5, '2. cancelar devolve as 2 Cocas: o saldo volta a 5');
SELECT teste.conferir((SELECT (teste.item170(r, 'devolvido', 17002) ->> 'quantidade')::numeric = 2
                              AND (teste.item170(r, 'devolvido', 17002) ->> 'saldo')::numeric = 5
                              AND (teste.item170(r, 'devolvido', 17002) ->> 'minimo')::numeric = 1
                              AND teste.tamanho170(r, 'nao_saiu') = 0 FROM r170_2),
  '2. a resposta traz o que voltou, o saldo e o mínimo de agora, para a tela atualizar na hora');
SELECT teste.conferir((SELECT count(*) = 1 FROM public.estoque_baixas_aplicadas
                        WHERE op_id = md5('devolucao:' || teste.chave170(:V2, 17002))::uuid
                          AND tipo = 'devolucao' AND qtd = 2 AND produto_id = 17002
                          AND to_jsonb(estoque_baixas_aplicadas) ->> 'venda_id' = :V2 AND tenant_id = :A),
  '2. a devolução fica gravada, com a quantidade, o produto e a venda');
ROLLBACK;

-- 3. A baixa que tirou só parte: o Pastel tinha 0,5 e a venda levou 2. Depois
-- chegou mercadoria (10). Cancelar devolve só o 0,5 que a venda tirou.
BEGIN;
SELECT teste.funcionarios170();
SELECT teste.catalogo170();
UPDATE public.estoque SET quantidade = 0.5 WHERE produto_id = 17001;
SELECT teste.venda170(:V3, :A, '[{"product_id": 17001, "nome": "Pastel 170", "qtd": 2}]');
SELECT teste.como170('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.baixa170(17001, 2, :V3) = '0', '3. a venda de 2 com saldo 0,5 deixa o saldo em zero');
SELECT public.entrada_estoque(17001, 10, NULL);
CREATE TEMP TABLE r170_3 AS SELECT teste.cancela170(:V3, 'erro de lançamento', 'senha-do-gil-170') AS r;
RESET ROLE;
SELECT teste.conferir((teste.baixa_registrada170(teste.chave170(:V3, 17001)) ->> 'saiu')::numeric = 0.5,
  '3. a baixa registra que saiu só 0,5');
SELECT teste.conferir(teste.saldo170(17001) = 10.5
                      AND (SELECT (teste.item170(r, 'devolvido', 17001) ->> 'quantidade')::numeric = 0.5 FROM r170_3),
  '3. cancelar devolve só o 0,5 que saiu, por cima da mercadoria que chegou depois (10 + 0,5)');
ROLLBACK;

-- 4. Combo e escolhas da venda do balcão: o Pastel é o principal (saldo zero),
-- o combo leva 2 Molhos (saldo 5) e a escolha é uma Batata (saldo 1, o id em
-- texto, como o app grava). O Guardanapo do combo é subproduto: baixa, mas não
-- volta no cancelamento (não há entrada de subproduto).
BEGIN;
SELECT teste.funcionarios170();
SELECT teste.catalogo170();
SELECT teste.venda170(:V4, :A, '[{"product_id": 17001, "nome": "Combo Pastel 170", "qtd": 1,
  "composicao": {"produtos": [{"id": 17004, "quantidade": 2, "nome": "Molho 170"}],
                 "escolhas": [{"produtoId": "17003", "qtd": 1, "nome": "Batata 170"}]}}]');
SELECT teste.como170('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.baixa170(17001, 1, :V4) = '0' AND teste.baixa170(17004, 2, :V4) = '3'
                      AND teste.baixa170(17003, 1, :V4) = '0',
  '4. a venda do combo baixa o principal, o produto do combo e a escolha, cada um pela chave da venda');
SELECT teste.conferir((SELECT quantidade FROM public.baixar_estoque_subproduto(:SUB, 1, gen_random_uuid())) = 0,
  '4. o Guardanapo do combo baixa de 1 para 0');
CREATE TEMP TABLE r170_4 AS SELECT teste.cancela170(:V4, 'cliente desistiu', 'senha-do-gil-170') AS r;
RESET ROLE;
SELECT teste.conferir(teste.saldo170(17001) = 0 AND teste.saldo170(17004) = 5 AND teste.saldo170(17003) = 1,
  '4. cancelar devolve os 2 Molhos e a Batata que saíram, e o Pastel, que não saiu, não volta');
SELECT teste.conferir((SELECT teste.tamanho170(r, 'devolvido') = 2 AND teste.tamanho170(r, 'nao_saiu') = 1
                              AND teste.item170(r, 'nao_saiu', 17001) IS NOT NULL
                              AND (teste.item170(r, 'devolvido', 17003) ->> 'quantidade')::numeric = 1 FROM r170_4),
  '4. a resposta separa o que voltou do que não tinha saído');
SELECT teste.conferir(teste.saldo_sub170(:SUB) = 0, '4. o subproduto do combo não volta, como a regra diz');
ROLLBACK;

-- 5. Uma vez só.
BEGIN;
SELECT teste.funcionarios170();
SELECT teste.catalogo170();
SELECT teste.venda170(:V2, :A, '[{"product_id": 17002, "nome": "Coca 170", "qtd": 2}]');
SELECT teste.venda170(:V5, :A, '[{"product_id": 17002, "nome": "Coca 170", "qtd": 1}]');
SELECT teste.como170('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.baixa170(17002, 2, :V2);
SELECT teste.cancela170(:V2, 'cliente desistiu', 'senha-do-gil-170');
SELECT teste.conferir(teste.cancela170(:V2, 'de novo', 'senha-do-gil-170') ->> 'erro' = 'GMC01 Esta venda já foi cancelada.',
  '5. cancelar de novo (a resposta que se perdeu, a outra aba) é recusado com GMC01');
RESET ROLE;
SELECT teste.conferir(teste.saldo170(17002) = 5 AND teste.devolucoes170(:V2) = 1,
  '5. e não devolve de novo: o saldo continua 5, com uma devolução só');
-- A devolução repetida por dentro (o que a trava da venda já impede) não soma:
-- a chave de cada devolução é fixa pela baixa.
SELECT teste.como170('caixa', :A, :CARLA);
SELECT teste.conferir((public.estoque_devolver_da_venda(:V2) -> 'ja_devolvido' -> 0 ->> 'produto_id') = '17002'
                      AND teste.saldo170(17002) = 5,
  '5. a devolução da mesma baixa repetida não soma de novo');
-- A venda cancelada antes de a baixa da fila chegar (outro aparelho cancelou
-- enquanto este estava sem internet): a baixa que chega depois não desconta.
SELECT teste.como170('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r170_5 AS SELECT teste.cancela170(:V5, 'cliente desistiu', 'senha-do-gil-170') AS r;
SELECT teste.conferir(teste.baixa170(17002, 1, :V5) = '5',
  '5. a baixa da fila que chega depois do cancelamento não desconta (a venda já foi cancelada)');
RESET ROLE;
SELECT teste.conferir((SELECT (r -> 'estoque' ->> 'baixas_da_venda')::integer = 0 FROM r170_5) AND teste.saldo170(17002) = 5,
  '5. o cancelamento dela não achou baixa e não devolveu nada');
ROLLBACK;

-- 6. A venda do delivery: a registrar_venda_delivery baixa dentro dela, com a
-- chave "delivery:<venda>:produto:<id>". O pedido leva o Hambúrguer A (saldo
-- zero) e o Combo A (principal Hambúrguer A, 1 Refrigerante A e 2 Batatas A,
-- subproduto). Usa as ajudas do cenário 96.
BEGIN;
SELECT teste.conferir(to_regprocedure('teste.catalogo_da_venda()') IS NOT NULL
                      AND to_regprocedure('teste.pedido_em_rota(uuid, uuid, text, text, text, numeric, text)') IS NOT NULL,
  '6. as ajudas do cenário 96 existem');
SELECT teste.catalogo_da_venda();
SELECT teste.funcionarios170();
INSERT INTO public.estoque (produto_id, tenant_id, quantidade, minimo) VALUES (101, :A, 0, 1), (102, :A, 5, 1)
ON CONFLICT (produto_id) DO UPDATE SET quantidade = EXCLUDED.quantidade, minimo = EXCLUDED.minimo;
INSERT INTO public.estoque_subprodutos (subproduto_id, tenant_id, quantidade, minimo)
VALUES ('5a000000-0000-0000-0000-000000000001', :A, 10, 0)
ON CONFLICT (subproduto_id) DO UPDATE SET quantidade = 10;
SELECT teste.pedido_em_rota('d1700000-0000-0000-0000-000000000001', :A, 'E170', 'pix', NULL, 60);
INSERT INTO public.delivery_pedido_itens (tenant_id, pedido_id, produto_id, combo_id, nome, qtd, preco_unit, complementos) VALUES
  (:A, 'd1700000-0000-0000-0000-000000000001', 101, NULL, 'Hambúrguer A', 1, 30, '[]'),
  (:A, 'd1700000-0000-0000-0000-000000000001', NULL, 'c0000000-0000-0000-0000-0000000000c1', 'Combo A', 1, 25, '[]');
SELECT teste.como170('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r170_6v AS SELECT public.registrar_venda_delivery('d1700000-0000-0000-0000-000000000001') AS r;
RESET ROLE;
SELECT teste.conferir(teste.saldo170(101) = 0 AND teste.saldo170(102) = 4
                      AND (SELECT quantidade = 8 FROM public.estoque_subprodutos WHERE subproduto_id = '5a000000-0000-0000-0000-000000000001'),
  '6. a venda do delivery baixa o Refrigerante e as Batatas; o Hambúrguer estava em zero');
SELECT teste.conferir((teste.baixa_registrada170(md5('delivery:' || (SELECT r ->> 'venda_id' FROM r170_6v) || ':produto:101')::uuid) ->> 'saiu')::numeric = 0,
  '6. a baixa do delivery também registra o que saiu (nada, no Hambúrguer)');
SELECT teste.como170('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r170_6 AS SELECT teste.cancela170((SELECT r ->> 'venda_id' FROM r170_6v), 'cliente não recebeu', 'senha-do-gil-170') AS r;
RESET ROLE;
SELECT teste.conferir((SELECT r ->> 'cancelada' = 'true' FROM r170_6) AND teste.saldo170(101) = 0 AND teste.saldo170(102) = 5,
  '6. cancelar a venda do delivery devolve o Refrigerante do combo e não põe Hambúrguer que não saiu');
SELECT teste.conferir((SELECT quantidade = 8 FROM public.estoque_subprodutos WHERE subproduto_id = '5a000000-0000-0000-0000-000000000001'),
  '6. as Batatas do combo (subproduto) não voltam');
ROLLBACK;

-- 7. A venda sem baixa ligada: feita antes desta versão do app, com a chave
-- aleatória. Ninguém sabe quanto a baixa dela tirou: nada volta sozinho, e a
-- tela pede para conferir. A baixa de antes da migration (ligada, mas sem o
-- que saiu) também vai para conferir, com a quantidade pedida.
BEGIN;
SELECT teste.funcionarios170();
SELECT teste.catalogo170();
SELECT teste.venda170(:V6, :A, '[{"product_id": 17002, "nome": "Coca 170", "qtd": 1}]');
SELECT teste.venda170(:V7, :A, '[{"product_id": 17002, "nome": "Coca 170", "qtd": 1}]');
SELECT teste.como170('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT public.baixar_estoque(17002, 1, gen_random_uuid());
RESET ROLE;
INSERT INTO public.estoque_baixas_aplicadas (op_id, tenant_id, produto_id, qtd, tipo)
VALUES (teste.chave170(:V7, 17002), :A, 17002, 1, 'baixa');
UPDATE public.estoque SET quantidade = 3 WHERE produto_id = 17002;
SELECT teste.como170('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r170_7a AS SELECT teste.cancela170(:V6, 'cliente desistiu', 'senha-do-gil-170') AS r;
CREATE TEMP TABLE r170_7b AS SELECT teste.cancela170(:V7, 'cliente desistiu', 'senha-do-gil-170') AS r;
RESET ROLE;
SELECT teste.conferir((SELECT r ->> 'cancelada' = 'true' AND (r -> 'estoque' ->> 'baixas_da_venda')::integer = 0
                              AND teste.tamanho170(r, 'devolvido') = 0 FROM r170_7a),
  '7. a venda sem baixa ligada é cancelada, e o banco diz que não achou baixa dela');
SELECT teste.conferir((SELECT (teste.item170(r, 'a_conferir', 17002) ->> 'quantidade')::numeric = 1
                              AND teste.tamanho170(r, 'devolvido') = 0 FROM r170_7b),
  '7. a baixa sem o que saiu vai para conferir, com a quantidade pedida');
SELECT teste.conferir(teste.saldo170(17002) = 3 AND teste.devolucoes170(:V6) = 0 AND teste.devolucoes170(:V7) = 0,
  '7. nenhuma das duas põe nada no estoque sozinha');
ROLLBACK;

-- 8. Outro estabelecimento.
BEGIN;
SELECT teste.funcionarios170();
SELECT teste.catalogo170();
SELECT teste.venda170(:V2, :A, '[{"product_id": 17002, "nome": "Coca 170", "qtd": 2}]');
SELECT teste.venda170(:V8, :A, '[{"product_id": 17002, "nome": "Coca 170", "qtd": 1,
  "composicao": {"produtos": [{"id": 17091, "quantidade": 1, "nome": "Pastel B 170"}], "escolhas": []}}]');
SELECT teste.como170('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.baixa170(17002, 2, :V2);
SELECT teste.conferir(teste.baixa170(17091, 1, :V8) = 'P0001 Esse item é de outro estabelecimento e não pode ser usado aqui.',
  '8. a baixa do produto da outra loja, pela venda de A, é recusada');
RESET ROLE;
SELECT teste.conferir(teste.saldo170(17091) = 7 AND teste.baixa_registrada170(teste.chave170(:V8, 17091)) IS NULL,
  '8. o saldo da loja B fica intacto, e nenhuma baixa fica registrada');
-- A loja B não cancela a venda de A, nem com a senha do gerente dela.
SELECT teste.como170('caixa', :B, :BIA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.cancela170(:V2, 'invasão', 'senha-do-beto-170') ->> 'erro' = 'P0002 Venda não encontrada neste estabelecimento.',
  '8. a caixa da loja B não cancela a venda de A');
RESET ROLE;
SELECT teste.conferir(teste.saldo170(17002) = 3 AND (SELECT cancelada IS NOT TRUE FROM public.vendas WHERE id = :V2),
  '8. e nada muda em A');
-- Uma baixa com a chave da venda de A gravada na loja B (dado forjado) não
-- volta em A nem em B.
INSERT INTO public.estoque_baixas_aplicadas (op_id, tenant_id, produto_id, qtd, saiu, tipo)
VALUES (teste.chave170(:V8, 17002), :B, 17002, 3, 3, 'baixa');
SELECT teste.como170('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r170_8 AS SELECT teste.cancela170(:V8, 'cliente desistiu', 'senha-do-gil-170') AS r;
RESET ROLE;
SELECT teste.conferir(teste.saldo170(17002) = 3 AND teste.saldo170(17091) = 7
                      AND (SELECT teste.item170(r, 'sem_baixa', 17091) IS NOT NULL AND teste.tamanho170(r, 'devolvido') = 0 FROM r170_8),
  '8. cancelar a venda de A não devolve a baixa gravada em B nem põe nada no produto de B');
ROLLBACK;

-- 9. Quem não pode.
CREATE OR REPLACE FUNCTION teste.mensalidade_bloqueada170(p_tenant uuid, p_bloqueada boolean) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
  VALUES (p_tenant, CASE WHEN p_bloqueada THEN 'cancelado' ELSE 'ativo' END, current_date + 30, 3)
  ON CONFLICT (tenant_id) DO UPDATE SET status = EXCLUDED.status, data_vencimento = EXCLUDED.data_vencimento;
$$;
BEGIN;
SELECT teste.funcionarios170();
SELECT teste.catalogo170();
SELECT teste.venda170(:V2, :A, '[{"product_id": 17002, "nome": "Coca 170", "qtd": 2}]');
SELECT teste.como170('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.baixa170(17002, 2, :V2);
SELECT teste.conferir(teste.cancela170(:V2, 'cliente desistiu', 'senha-errada') = '{"cancelada": false, "recusa": "senha_incorreta", "mensagem": "Senha incorreta. Apenas admin ou gerente pode cancelar vendas."}'::jsonb,
  '9. a senha errada devolve a recusa da cancelar_venda_fechada, sem cancelar');
SELECT teste.conferir(teste.recusa170($$SELECT public.estoque_devolver_da_venda('c1700000-0000-4000-8000-000000000002')$$) LIKE '42501 %',
  '9. a função que devolve fica fechada ao app (só o cancelamento a chama)');
SELECT teste.como170('garcom', :A, :GABI);
SELECT teste.conferir(teste.cancela170(:V2, 'cliente desistiu', 'senha-do-gil-170') ->> 'erro' = '42501 Seu usuário não pode cancelar vendas.',
  '9. o garçom não cancela, nem com a senha do gerente');
RESET ROLE;
SELECT teste.conferir(teste.saldo170(17002) = 3 AND (SELECT cancelada IS NOT TRUE FROM public.vendas WHERE id = :V2),
  '9. nada mudou com as recusas');
SELECT teste.mensalidade_bloqueada170(:A, true);
SELECT teste.como170('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.cancela170(:V2, 'cliente desistiu', 'senha-do-gil-170') ->> 'erro' = '42501 O estabelecimento está bloqueado pela mensalidade.',
  '9. a loja bloqueada pela mensalidade não cancela nem devolve');
RESET ROLE;
SELECT teste.conferir(teste.saldo170(17002) = 3, '9. o saldo fica como estava');
ROLLBACK;
SELECT teste.conferir(NOT has_function_privilege('anon', 'public.cancelar_venda_devolvendo_estoque(text, text, text)', 'EXECUTE')
                      AND NOT has_function_privilege('public', 'public.cancelar_venda_devolvendo_estoque(text, text, text)', 'EXECUTE')
                      AND has_function_privilege('authenticated', 'public.cancelar_venda_devolvendo_estoque(text, text, text)', 'EXECUTE'),
  '9. o visitante não chama o cancelamento; quem está logado chama');
SELECT teste.conferir(NOT has_function_privilege('authenticated', 'public.estoque_devolver_da_venda(text)', 'EXECUTE')
                      AND NOT has_function_privilege('anon', 'public.estoque_devolver_da_venda(text)', 'EXECUTE'),
  '9. ninguém do app chama a devolução sozinha');

-- 10. A baixa do subproduto também registra o que saiu.
BEGIN;
SELECT teste.funcionarios170();
SELECT teste.catalogo170();
SELECT teste.como170('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT public.baixar_estoque_subproduto(:SUB, 3, 'b1700000-0000-0000-0000-000000000010');
RESET ROLE;
SELECT teste.conferir((teste.baixa_registrada170('b1700000-0000-0000-0000-000000000010') ->> 'saiu')::numeric = 1
                      AND (teste.baixa_registrada170('b1700000-0000-0000-0000-000000000010') ->> 'qtd')::numeric = 3
                      AND teste.saldo_sub170(:SUB) = 0,
  '10. a baixa de 3 Guardanapos com saldo 1 registra que saiu 1');
ROLLBACK;

-- 12. As bordas da devolução: a venda que não foi cancelada não devolve nada,
-- e o produto que perdeu a linha de estoque depois da venda vai para conferir,
-- sem devolução gravada.
BEGIN;
SELECT teste.funcionarios170();
SELECT teste.catalogo170();
SELECT teste.venda170(:V2, :A, '[{"product_id": 17002, "nome": "Coca 170", "qtd": 2}]');
SELECT teste.como170('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.baixa170(17002, 2, :V2);
RESET ROLE;
SELECT teste.conferir(teste.recusa170($$SELECT public.estoque_devolver_da_venda('c1700000-0000-4000-8000-000000000002')$$)
                        = '22023 Só a venda cancelada deste estabelecimento devolve o estoque.'
                      AND teste.saldo170(17002) = 3,
  '12. a venda que não foi cancelada não devolve nada');
DELETE FROM public.estoque WHERE produto_id = 17002;
SELECT teste.como170('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r170_12 AS SELECT teste.cancela170(:V2, 'cliente desistiu', 'senha-do-gil-170') AS r;
RESET ROLE;
SELECT teste.conferir((SELECT r ->> 'cancelada' = 'true' AND (teste.item170(r, 'a_conferir', 17002) ->> 'quantidade')::numeric = 2
                              AND teste.tamanho170(r, 'devolvido') = 0 FROM r170_12)
                      AND teste.devolucoes170(:V2) = 0 AND teste.saldo170(17002) IS NULL,
  '12. o produto sem a linha de estoque vai para conferir, sem devolução gravada');
ROLLBACK;

-- 13. A devolução que falha (ajuste 1 da revisão): a venda fica cancelada, nada
-- volta, e a resposta traz o código do erro para o app avisar a equipe, nunca a
-- mensagem. A falha é provocada trocando a devolução por uma que estoura, só
-- dentro desta transação (o ROLLBACK traz a de verdade de volta).
BEGIN;
SELECT teste.funcionarios170();
SELECT teste.catalogo170();
SELECT teste.venda170(:V2, :A, '[{"product_id": 17002, "nome": "Coca 170", "qtd": 2}]');
SELECT teste.como170('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.baixa170(17002, 2, :V2);
RESET ROLE;
CREATE OR REPLACE FUNCTION public.estoque_devolver_da_venda(p_venda_id text) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'texto do erro que não sai 170' USING ERRCODE = '22P02';
END $$;
SELECT teste.como170('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r170_13 AS SELECT teste.cancela170(:V2, 'cliente desistiu', 'senha-do-gil-170') AS r;
RESET ROLE;
SELECT teste.conferir((SELECT r ->> 'cancelada' = 'true' AND r -> 'estoque' = '{"falhou": true, "codigo": "22P02"}'::jsonb FROM r170_13),
  '13. a devolução que falhou deixa a venda cancelada e responde o código do erro');
SELECT teste.conferir((SELECT position('texto do erro' in r::text) = 0 FROM r170_13),
  '13. a mensagem do erro não vai na resposta');
SELECT teste.conferir(teste.saldo170(17002) = 3 AND teste.devolucoes170(:V2) = 0
                      AND (SELECT cancelada FROM public.vendas WHERE id = :V2),
  '13. nada volta ao estoque, e a venda continua cancelada');
ROLLBACK;

-- 14. A consulta dos cancelamentos de antes (ajuste 1 da revisão), rodada
-- exatamente como está no spec. A trilha do caminho de antes é gravada direto
-- (com as datas no passado, sem os gatilhos): o cancelamento pela
-- cancelar_venda_fechada e, logo depois, a entrada da quantidade vendida pela
-- entrada_estoque, com chave.
\set residuos `sh :'raiz'/scripts/cenarios-banco/consulta-do-doc.sh :'raiz'/specs/cancelar-venda-devolve-o-que-saiu.md '### A consulta dos cancelamentos de antes'`
CREATE OR REPLACE FUNCTION teste.residuos170(p_sql text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE 'CREATE TEMP TABLE res170 ON COMMIT DROP AS ' || regexp_replace(p_sql, ';\s*$', '');
END $$;
BEGIN;
SELECT teste.catalogo170();
SET LOCAL session_replication_role = replica;
-- V1: o Pastel do defeito (nada entrou antes da venda, o cancelamento pôs 1).
-- V2: a Coca, que teve entrada antes e foi vendida; ninguém sabe se o saldo
--     estava zerado na hora (o caso que a marca não pega).
-- V3: a Batata, com uma nota importada no mesmo minuto da entrada que caiu na
--     janela do cancelamento.
-- V4: o Molho, cancelado pelo caminho novo (a devolução é 'devolucao').
-- V5: a venda que não foi cancelada, com uma entrada no mesmo horário.
INSERT INTO public.vendas (id, comanda, total, tenant_id, at, cancelada, cancelada_em)
SELECT v.id, 'C170', 10, :A, now() - interval '3 hours', v.cancelada, CASE WHEN v.cancelada THEN now() - interval '2 hours' END
  FROM (VALUES (:V1, true), (:V2, true), (:V3, true), (:V4, true), (:V5, false)) v(id, cancelada);
INSERT INTO public.venda_itens (venda_id, product_id, nome, preco, qtd, tenant_id) VALUES
  (:V1, 17001, 'Pastel 170', 10, 1, :A), (:V2, 17002, 'Coca 170', 6, 1, :A), (:V3, 17003, 'Batata 170', 8, 1, :A),
  (:V4, 17004, 'Molho 170', 2, 1, :A), (:V5, 17002, 'Coca 170', 6, 1, :A);
INSERT INTO public.estoque_baixas_aplicadas (op_id, tenant_id, produto_id, qtd, tipo, aplicada_em) VALUES
  ('e1700000-0000-0000-0000-000000000001', :A, 17002, 5, 'entrada', now() - interval '5 hours'),
  ('e1700000-0000-0000-0000-000000000002', :A, 17001, 1, 'entrada', now() - interval '2 hours' + interval '5 seconds'),
  ('e1700000-0000-0000-0000-000000000003', :A, 17002, 1, 'entrada', now() - interval '2 hours' + interval '5 seconds'),
  ('e1700000-0000-0000-0000-000000000004', :A, 17003, 4, 'entrada', now() - interval '2 hours' + interval '3 minutes'),
  ('e1700000-0000-0000-0000-000000000005', :A, 17004, 1, 'devolucao', now() - interval '2 hours' + interval '5 seconds');
INSERT INTO public.estoque_entradas (product_id, quantidade, tenant_id, created_at)
VALUES (17003, 4, :A, now() - interval '2 hours' + interval '3 minutes');
SET LOCAL session_replication_role = origin;
SELECT teste.residuos170(:'residuos');
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(nada_entrou_antes_da_venda AND NOT nota_no_mesmo_minuto AND entrou_perto_do_cancelamento = 1)
                         FROM res170 WHERE venda_id = :V1),
  '14. a consulta acha o Pastel do defeito e marca que nada tinha entrado antes da venda');
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(NOT nada_entrou_antes_da_venda AND NOT nota_no_mesmo_minuto)
                         FROM res170 WHERE venda_id = :V2),
  '14. a Coca, que já tinha tido entrada, também aparece, com a marca falsa (falso não quer dizer certo: é contada)');
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(nota_no_mesmo_minuto) FROM res170 WHERE venda_id = :V3),
  '14. a entrada com uma nota do mesmo produto no mesmo minuto vem marcada na coluna da nota');
SELECT teste.conferir((SELECT count(*) = 0 FROM res170 WHERE venda_id IN (:V4, :V5)),
  '14. a devolução do caminho novo e a venda que não foi cancelada não aparecem');
ROLLBACK;

-- 11. A chave que o app calcula (src/features/estoque/regras/chaveDaBaixa.test.js)
-- é a que o banco refaz.
SELECT teste.conferir(teste.chave170('c1700000-0000-4000-8000-000000000001', 17001) = '2832a24c-2f80-cf81-7747-2188b584de94',
  '11. md5 da venda e do produto dá a mesma chave no app e no banco');
