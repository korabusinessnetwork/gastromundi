-- Cenários da 20270306: o estoque do delivery baixa dentro da própria
-- registrar_venda_delivery, na mesma transação da venda, pelas mesmas
-- baixar_estoque e baixar_estoque_subproduto do PDV, com a chave fixa por
-- venda e produto. Baixa recusada não desfaz a venda: vai para 'falhas'.
--
-- Usa as ajudas do cenário 96 (teste.catalogo_da_venda, teste.pedido_em_rota
-- e teste.como_funcionario), que roda antes deste.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

SELECT teste.conferir(to_regprocedure('teste.catalogo_da_venda()') IS NOT NULL
                      AND to_regprocedure('teste.pedido_em_rota(uuid, uuid, text, text, text, numeric, text)') IS NOT NULL
                      AND to_regprocedure('teste.como_funcionario(text, uuid, uuid)') IS NOT NULL,
  '136. as ajudas do cenário 96 existem');

-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa_136(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
GRANT EXECUTE ON FUNCTION teste.recusa_136(text) TO anon, authenticated;

-- A baixa de um produto na resposta da venda.
CREATE OR REPLACE FUNCTION teste.baixa_136(p_resposta jsonb, p_produto bigint) RETURNS jsonb LANGUAGE sql AS $$
  SELECT b FROM jsonb_array_elements(p_resposta -> 'baixas') b WHERE b ->> 'produto_id' = p_produto::text;
$$;
GRANT EXECUTE ON FUNCTION teste.baixa_136(jsonb, bigint) TO authenticated;

-- 1. Conversão do cadastro, venda acima do saldo e subproduto sem linha.
--    Refrigerante A em pacote de 2 (fator 0,5): 3 avulsos e 1 do combo tiram 2.
--    Bacon A com fator 0,3333: 1 vendido tira 0,333 (3 casas, como o app; no
--    meio exato da terceira casa o app, em ponto flutuante, pode diferir em 0,001).
--    Calabresa A com saldo 1 e 2 vendidas: o saldo vai a 0, e a baixa traz o
--    saldo de antes para o aparelho avisar a venda acima do saldo.
--    A Batata do combo controla estoque e não tem linha: vira falha, e a venda
--    entra assim mesmo.
BEGIN;
SELECT teste.catalogo_da_venda();
UPDATE public.products SET fator_consumo_estoque = 0.5 WHERE id = 102;
UPDATE public.products SET fator_consumo_estoque = 0.3333 WHERE id = 103;
-- O Bacon e a Calabresa controlam estoque (já tiveram entrada de nota): é o
-- que a função dos avisos do Jarvas exige para avisar.
INSERT INTO public.estoque_entradas (product_id, quantidade, tenant_id) VALUES (103, 10, :A), (104, 1, :A);
INSERT INTO public.estoque (produto_id, tenant_id, quantidade, minimo) VALUES
  (101, :A, 20, 5), (102, :A, 10, 2), (103, :A, 10, 9.9), (104, :A, 1, 0)
ON CONFLICT (produto_id) DO UPDATE SET quantidade = EXCLUDED.quantidade, minimo = EXCLUDED.minimo;
DELETE FROM public.estoque_subprodutos WHERE subproduto_id = '5a000000-0000-0000-0000-000000000001';
SELECT teste.pedido_em_rota('d1360000-0000-0000-0000-000000000001', :A, 'E1', 'pix', NULL, 90);
INSERT INTO public.delivery_pedido_itens (tenant_id, pedido_id, produto_id, combo_id, nome, qtd, preco_unit, complementos) VALUES
  (:A, 'd1360000-0000-0000-0000-000000000001', 102, NULL, 'Refrigerante A', 3, 8, '[]'),
  (:A, 'd1360000-0000-0000-0000-000000000001', 103, NULL, 'Bacon A', 1, 4, '[]'),
  (:A, 'd1360000-0000-0000-0000-000000000001', 104, NULL, 'Calabresa A', 2, 40, '[]'),
  (:A, 'd1360000-0000-0000-0000-000000000001', NULL, 'c0000000-0000-0000-0000-0000000000c1', 'Combo A', 1, 20, '[]');

SELECT teste.como_funcionario('caixa', :A, 'da000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r136 AS SELECT public.registrar_venda_delivery('d1360000-0000-0000-0000-000000000001') AS r;
RESET ROLE;

SELECT teste.conferir((SELECT (r ->> 'ok')::boolean AND NOT (r ->> 'ja_existia')::boolean
                              AND (r ->> 'estoque_com_a_venda')::boolean AND NOT (r ? 'estoque') FROM r136),
  '1. a venda nasce com o estoque baixado junto, e a lista não volta ao aparelho');
SELECT teste.conferir((SELECT (teste.baixa_136(r, 102) ->> 'qtd')::numeric = 2
                              AND (SELECT quantidade = 8 FROM public.estoque WHERE produto_id = 102) FROM r136),
  '1. o refrigerante em pacote de 2 tira 2 por 4 vendidos, 3 avulsos e 1 do combo (fator do cadastro)');
SELECT teste.conferir((SELECT (teste.baixa_136(r, 103) ->> 'qtd')::numeric = 0.333
                              AND (teste.baixa_136(r, 103) ->> 'quantidade')::numeric = 9.667
                              AND (teste.baixa_136(r, 103) ->> 'minimo')::numeric = 9.9 FROM r136),
  '1. fator de 4 casas arredonda a baixa em 3 casas, e a baixa traz o mínimo para o aviso de estoque baixo');
SELECT teste.conferir((SELECT (teste.baixa_136(r, 104) ->> 'anterior')::numeric = 1
                              AND (teste.baixa_136(r, 104) ->> 'qtd')::numeric = 2
                              AND (teste.baixa_136(r, 104) ->> 'quantidade')::numeric = 0 FROM r136),
  '1. venda acima do saldo: o saldo vai a zero, e a baixa traz o saldo de antes para o aviso');
SELECT teste.conferir((SELECT (teste.baixa_136(r, 101) ->> 'qtd')::numeric = 1
                              AND (SELECT quantidade = 19 FROM public.estoque WHERE produto_id = 101) FROM r136),
  '1. o principal do combo baixa 1');
SELECT teste.conferir((SELECT r -> 'falhas' = '[{"qtd": 2, "erro": "estoque_sem_linha", "nome": "Batata A", "subproduto_id": "5a000000-0000-0000-0000-000000000001"}]'::jsonb FROM r136),
  '1. o subproduto sem linha de estoque vira falha na resposta, para o aparelho avisar');
SELECT teste.conferir((SELECT count(*) = 1 FROM public.vendas WHERE delivery_pedido_id = 'd1360000-0000-0000-0000-000000000001')
                      AND (SELECT count(*) = 4 FROM public.venda_itens WHERE venda_id = (SELECT r ->> 'venda_id' FROM r136)),
  '1. a falha de uma baixa não desfaz a venda');

-- Os avisos do Jarvas nasceram na mesma transação da venda.
SELECT teste.conferir((SELECT count(*) = 1 FROM public.jarvas_insights
                        WHERE tenant_id = :A AND origem ->> 'chave' = 'estoque:oversell:produto:104'),
  '1. a venda acima do saldo da Calabresa gera o aviso no banco, junto com a venda');
SELECT teste.conferir((SELECT count(*) = 1 FROM public.jarvas_insights
                        WHERE tenant_id = :A AND origem ->> 'chave' = 'estoque:minimo:produto:103'),
  '1. o Bacon que chegou ao mínimo gera o aviso no banco');
SELECT teste.conferir((SELECT count(*) = 1 FROM public.jarvas_insights
                        WHERE tenant_id = :A AND origem ->> 'chave' = 'estoque:baixa-falhou:subproduto:5a000000-0000-0000-0000-000000000001'),
  '1. a baixa recusada da Batata gera o aviso no banco');
SELECT teste.conferir((SELECT count(*) = 0 FROM public.jarvas_insights
                        WHERE tenant_id = :A AND origem ->> 'chave' IN ('estoque:minimo:produto:104', 'estoque:oversell:produto:102',
                                                                       'estoque:minimo:produto:102', 'estoque:oversell:produto:101')),
  '1. sem aviso a mais: a venda acima do saldo não gera também o de mínimo, e o produto que não controla estoque não avisa');

-- A chave de cada baixa é fixa: a mesma baixa repetida não desconta de novo.
SELECT teste.como_funcionario('caixa', :A, 'da000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT public.baixar_estoque(102, 2, md5('delivery:' || (SELECT r ->> 'venda_id' FROM r136) || ':produto:102')::uuid);
RESET ROLE;
SELECT teste.conferir((SELECT quantidade = 8 FROM public.estoque WHERE produto_id = 102),
  '1. a mesma baixa com a mesma chave não desconta uma segunda vez');
ROLLBACK;

-- 2. Linha de estoque de outro estabelecimento num produto (dado antigo, de
-- antes da 20270208): a baixa de A não acha a linha dela, vira falha, e o
-- saldo de B não mexe.
BEGIN;
SELECT teste.catalogo_da_venda();
SET LOCAL session_replication_role = replica;
INSERT INTO public.estoque (produto_id, tenant_id, quantidade, minimo) VALUES (105, :B, 30, 1)
ON CONFLICT (produto_id) DO UPDATE SET tenant_id = :B, quantidade = 30;
SET LOCAL session_replication_role = origin;
SELECT teste.pedido_em_rota('d1360000-0000-0000-0000-000000000002', :A, 'E2', 'pix', NULL, 12);
INSERT INTO public.delivery_pedido_itens (tenant_id, pedido_id, produto_id, combo_id, nome, qtd, preco_unit, complementos) VALUES
  (:A, 'd1360000-0000-0000-0000-000000000002', 105, NULL, 'Coca A', 2, 6, '[]');
SELECT teste.como_funcionario('caixa', :A, 'da000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r136b AS SELECT public.registrar_venda_delivery('d1360000-0000-0000-0000-000000000002') AS r;
RESET ROLE;
SELECT teste.conferir((SELECT (r ->> 'ok')::boolean
                              AND jsonb_array_length(r -> 'baixas') = 0
                              AND r -> 'falhas' -> 0 ->> 'produto_id' = '105' FROM r136b),
  '2. a linha de outro estabelecimento não é baixada: vira falha, e a venda entra');
SELECT teste.conferir((SELECT quantidade = 30 AND tenant_id = :B FROM public.estoque WHERE produto_id = 105),
  '2. o saldo do outro estabelecimento fica intacto');
ROLLBACK;

-- 2b. Três baixas recusadas ou mais na mesma venda: um aviso agrupado só.
BEGIN;
SELECT teste.catalogo_da_venda();
SET LOCAL session_replication_role = replica;
INSERT INTO public.estoque (produto_id, tenant_id, quantidade, minimo) VALUES
  (103, :B, 30, 1), (104, :B, 30, 1), (105, :B, 30, 1)
ON CONFLICT (produto_id) DO UPDATE SET tenant_id = :B, quantidade = 30;
SET LOCAL session_replication_role = origin;
SELECT teste.pedido_em_rota('d1360000-0000-0000-0000-000000000004', :A, 'E4', 'pix', NULL, 50);
INSERT INTO public.delivery_pedido_itens (tenant_id, pedido_id, produto_id, combo_id, nome, qtd, preco_unit, complementos) VALUES
  (:A, 'd1360000-0000-0000-0000-000000000004', 103, NULL, 'Bacon A', 1, 4, '[]'),
  (:A, 'd1360000-0000-0000-0000-000000000004', 104, NULL, 'Calabresa A', 1, 40, '[]'),
  (:A, 'd1360000-0000-0000-0000-000000000004', 105, NULL, 'Coca A', 1, 6, '[]');
SELECT teste.como_funcionario('caixa', :A, 'da000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r136c AS SELECT public.registrar_venda_delivery('d1360000-0000-0000-0000-000000000004') AS r;
RESET ROLE;
SELECT teste.conferir((SELECT (r ->> 'ok')::boolean AND jsonb_array_length(r -> 'falhas') = 3 FROM r136c),
  '2b. a venda entra com as três baixas recusadas na resposta');
SELECT teste.conferir((SELECT count(*) = 1 FROM public.jarvas_insights
                        WHERE tenant_id = :A AND origem ->> 'chave' = 'estoque:baixa-falhou:sistemica')
                      AND (SELECT count(*) = 0 FROM public.jarvas_insights
                            WHERE tenant_id = :A AND origem ->> 'chave' LIKE 'estoque:baixa-falhou:produto:%'),
  '2b. um aviso agrupado só, e não um por produto');
ROLLBACK;

-- 3. Loja bloqueada pela mensalidade: não nasce venda e o estoque não mexe.
BEGIN;
SELECT teste.catalogo_da_venda();
INSERT INTO public.estoque (produto_id, tenant_id, quantidade, minimo) VALUES (101, :A, 20, 5)
ON CONFLICT (produto_id) DO UPDATE SET quantidade = 20;
SELECT teste.pedido_em_rota('d1360000-0000-0000-0000-000000000003', :A, 'E3', 'pix', NULL, 30);
INSERT INTO public.delivery_pedido_itens (tenant_id, pedido_id, produto_id, combo_id, nome, qtd, preco_unit, complementos) VALUES
  (:A, 'd1360000-0000-0000-0000-000000000003', 101, NULL, 'Hambúrguer A', 1, 30, '[]');
INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
VALUES (:A, 'cancelado', current_date + 30, 3)
ON CONFLICT (tenant_id) DO UPDATE SET status = 'cancelado';
SELECT teste.como_funcionario('caixa', :A, 'da000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_136($$SELECT public.registrar_venda_delivery('d1360000-0000-0000-0000-000000000003')$$)
  = '42501 O estabelecimento está bloqueado pela mensalidade.',
  '3. loja bloqueada não fecha a venda');
RESET ROLE;
SELECT teste.conferir((SELECT quantidade = 20 FROM public.estoque WHERE produto_id = 101)
                      AND NOT EXISTS (SELECT 1 FROM public.vendas WHERE delivery_pedido_id = 'd1360000-0000-0000-0000-000000000003'),
  '3. e o estoque não mexe');
ROLLBACK;

-- 4. A conta fica fechada ao app.
BEGIN;
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa_136($$SELECT public.delivery_baixas_da_venda('[]')$$) LIKE '42501%',
  '4. a vitrine (anon) não chama a conta da baixa');
RESET ROLE;
SELECT teste.como_funcionario('gerente', :A, 'da000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_136($$SELECT public.delivery_baixas_da_venda('[]')$$) LIKE '42501%',
  '4. o login do estabelecimento também não');
RESET ROLE;
ROLLBACK;
