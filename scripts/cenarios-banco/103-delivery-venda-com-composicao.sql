-- Cenários da 20270212 (TD039): a venda do delivery grava em cada item a
-- composição (os outros produtos do combo e as escolhas), tirada da mesma
-- lista do estoque que volta ao aparelho. O cancelamento no caixa devolve o
-- que a entrega baixou.
--
-- Usa as ajudas do cenário 96 (teste.catalogo_da_venda, teste.pedido_em_rota
-- e teste.como_funcionario), que roda antes deste.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''

SELECT teste.conferir(to_regprocedure('teste.catalogo_da_venda()') IS NOT NULL
                      AND to_regprocedure('teste.pedido_em_rota(uuid, uuid, text, text, text, numeric, text)') IS NOT NULL,
  '103. as ajudas do cenário 96 existem');

-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa_103(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
GRANT EXECUTE ON FUNCTION teste.recusa_103(text) TO anon, authenticated;

-- O que cada produto sai do estoque, numa aproximação da conta do app
-- (estoqueDaVenda): o produto do item vezes a quantidade, mais os produtos do
-- combo e as escolhas, cada um vezes a quantidade do item. Diferença
-- conhecida: o app ignora os produtos de um combo sem principal, e estas
-- ajudas os contam; como as duas contam igual, a comparação entre baixa e
-- devolução continua valendo. A conta real do app sobre estes dados está em
-- src/features/delivery/regras/vendaDoDeliveryCancelamento.test.js.
-- Pela lista que volta ao aparelho (a baixa):
CREATE OR REPLACE FUNCTION teste.baixa_103(p_resposta jsonb) RETURNS jsonb LANGUAGE sql AS $$
  SELECT COALESCE(jsonb_object_agg(pid, s ORDER BY pid), '{}'::jsonb) FROM (
    SELECT pid, sum(q) s FROM (
      SELECT COALESCE((x ->> 'produto_id')::bigint, (x ->> 'principal_id')::bigint) pid, (x ->> 'qtd')::numeric q
        FROM jsonb_array_elements(p_resposta -> 'estoque') x
      UNION ALL
      SELECT (p ->> 'produto_id')::bigint, (p ->> 'quantidade')::numeric * (x ->> 'qtd')::numeric
        FROM jsonb_array_elements(p_resposta -> 'estoque') x, jsonb_array_elements(x -> 'produtos') p
      UNION ALL
      SELECT (e ->> 'produto_id')::bigint, (e ->> 'qtd')::numeric * (x ->> 'qtd')::numeric
        FROM jsonb_array_elements(p_resposta -> 'estoque') x, jsonb_array_elements(x -> 'escolhas') e
    ) t WHERE pid IS NOT NULL GROUP BY pid
  ) a;
$$;
-- Pela venda relida do banco (a devolução do cancelamento):
CREATE OR REPLACE FUNCTION teste.devolucao_103(p_venda text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT COALESCE(jsonb_object_agg(pid, s ORDER BY pid), '{}'::jsonb) FROM (
    SELECT pid, sum(q) s FROM (
      SELECT vi.product_id pid, vi.qtd q FROM public.venda_itens vi WHERE vi.venda_id = p_venda
      UNION ALL
      SELECT (p ->> 'id')::bigint, (p ->> 'quantidade')::numeric * vi.qtd
        FROM public.venda_itens vi, jsonb_array_elements(COALESCE(vi.composicao -> 'produtos', '[]')) p
       WHERE vi.venda_id = p_venda
      UNION ALL
      SELECT (e ->> 'produtoId')::bigint, (e ->> 'qtd')::numeric * vi.qtd
        FROM public.venda_itens vi, jsonb_array_elements(COALESCE(vi.composicao -> 'escolhas', '[]')) e
       WHERE vi.venda_id = p_venda
    ) t WHERE pid IS NOT NULL GROUP BY pid
  ) a;
$$;

-- 1. Hambúrguer com escolhas, combo com principal e outro produto, combo
-- sem principal com escolha, e um produto simples.
BEGIN;
SELECT teste.catalogo_da_venda();
SELECT teste.pedido_em_rota('d1030000-0000-0000-0000-000000000001', :A, 'C1', 'pix', NULL, 80);
INSERT INTO public.delivery_pedido_itens (tenant_id, pedido_id, produto_id, combo_id, nome, qtd, preco_unit, complementos) VALUES
  (:A, 'd1030000-0000-0000-0000-000000000001', 101, NULL, 'Hambúrguer A', 2, 10,
   '[{"id": "9a000000-0000-0000-0000-000000000001", "qtd": 1}, {"id": "9b000000-0000-0000-0000-000000000001", "qtd": 2}, {"id": "cat:104", "qtd": 1}]'),
  (:A, 'd1030000-0000-0000-0000-000000000001', NULL, 'c0000000-0000-0000-0000-0000000000c1', 'Combo A', 1, 20, '[]'),
  (:A, 'd1030000-0000-0000-0000-000000000001', NULL, 'c0000000-0000-0000-0000-0000000000c2', 'Monte A', 1, 0,
   '[{"id": "9a000000-0000-0000-0000-000000000004", "qtd": 1}]'),
  (:A, 'd1030000-0000-0000-0000-000000000001', 102, NULL, 'Refrigerante A', 3, 6, '[]');

SELECT teste.como_funcionario('caixa', :A, 'da000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r103 AS SELECT public.registrar_venda_delivery('d1030000-0000-0000-0000-000000000001') AS r;
RESET ROLE;

SELECT teste.conferir((SELECT (r ->> 'ok')::boolean AND NOT (r ->> 'ja_existia')::boolean FROM r103),
  '1. a venda do delivery nasce');
SELECT teste.conferir((SELECT composicao = '{"produtos": [], "escolhas": [{"produtoId": 103, "qtd": 3, "nome": "Bacon A"}, {"produtoId": 104, "qtd": 1, "nome": "Calabresa A"}]}'::jsonb
                         FROM public.venda_itens WHERE venda_id = (SELECT r ->> 'venda_id' FROM r103) AND nome = 'Hambúrguer A'),
  '1. o produto com escolhas grava as escolhas na composição, no formato da venda do balcão');
SELECT teste.conferir((SELECT composicao = '{"produtos": [{"id": 102, "quantidade": 1, "nome": "Refrigerante A"}], "escolhas": []}'::jsonb
                              AND product_id = 101
                         FROM public.venda_itens WHERE venda_id = (SELECT r ->> 'venda_id' FROM r103) AND nome = 'Combo A'),
  '1. o combo grava o principal no item e o outro produto na composição (o subproduto fica de fora, como no balcão)');
SELECT teste.conferir((SELECT composicao = '{"produtos": [], "escolhas": [{"produtoId": 105, "qtd": 1, "nome": "Coca A"}]}'::jsonb
                              AND product_id IS NULL
                         FROM public.venda_itens WHERE venda_id = (SELECT r ->> 'venda_id' FROM r103) AND nome = 'Monte A'),
  '1. o combo sem principal grava a escolha na composição');
SELECT teste.conferir((SELECT composicao IS NULL AND product_id = 102 AND qtd = 3 AND preco = 6
                         FROM public.venda_itens WHERE venda_id = (SELECT r ->> 'venda_id' FROM r103) AND nome = 'Refrigerante A'),
  '1. o produto simples fica com a composição nula, como sempre');
SELECT teste.conferir((SELECT array_agg(product_id::text || ':' || qtd::text || ':' || preco::text ORDER BY nome)
                              = ARRAY['101:1:20.00', '101:2:10.00', NULL, '102:3:6.00']
                         FROM public.venda_itens WHERE venda_id = (SELECT r ->> 'venda_id' FROM r103)),
  '1. produto, quantidade e preço de cada item da venda continuam os mesmos');
SELECT teste.conferir((SELECT bool_and(NOT (x ? 'venda_produto_id') AND NOT (x ? 'preco'))
                         FROM r103, jsonb_array_elements(r -> 'estoque') x)
                      AND (SELECT jsonb_array_length(r -> 'estoque') = 4 FROM r103),
  '1. a lista que volta ao aparelho é a de sempre, sem as chaves do item da venda');
SELECT teste.conferir((SELECT teste.baixa_103(r) = '{"101": 3, "102": 4, "103": 6, "104": 2, "105": 1}'::jsonb FROM r103),
  '1. a baixa da entrega: principal 3, refrigerante 4, bacon 6, calabresa 2, coca 1');
SELECT teste.conferir((SELECT teste.devolucao_103(r ->> 'venda_id') = teste.baixa_103(r) FROM r103),
  '1. a devolução pela venda relida é igual à baixa da entrega, produto a produto');

-- 2. O segundo clique não grava itens de novo.
SELECT teste.como_funcionario('caixa', :A, 'da000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT public.registrar_venda_delivery('d1030000-0000-0000-0000-000000000001');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 4 FROM public.venda_itens WHERE venda_id = (SELECT r ->> 'venda_id' FROM r103)),
  '2. o segundo clique não grava itens de novo');
ROLLBACK;

-- 3. Nomes compridos (o nome do produto não tem limite no banco): 100
-- escolhas com nome de 200 caracteres cabem, com o nome cortado em 40, e a
-- devolução continua igual à baixa. Acima do teto, a composição fica nula e a
-- venda entra do mesmo jeito (conferido direto na função).
BEGIN;
SELECT teste.catalogo_da_venda();
INSERT INTO public.products (id, name, price, category, tenant_id)
SELECT 10300 + g, repeat('Sabor muito comprido ', 10) || g, 1, 'Longos', :A FROM generate_series(1, 100) g;
INSERT INTO public.grupos_escolha (id, produto_id, combo_id, nome, minimo, maximo, origem, categoria, tenant_id) VALUES
  ('9e000000-0000-0000-0000-000000000103', 101, NULL, 'Longos', 0, 0, 'categoria', 'Longos', :A);
SELECT teste.pedido_em_rota('d1030000-0000-0000-0000-000000000002', :A, 'C2', 'pix', NULL, 40);
INSERT INTO public.delivery_pedido_itens (tenant_id, pedido_id, produto_id, combo_id, nome, qtd, preco_unit, complementos)
SELECT :A::uuid, 'd1030000-0000-0000-0000-000000000002'::uuid, 101, NULL::uuid, 'Hambúrguer A', 2, 10,
       (SELECT jsonb_agg(jsonb_build_object('id', 'cat:' || (10300 + g), 'qtd', 1)) FROM generate_series(1, 100) g)
UNION ALL
SELECT :A::uuid, 'd1030000-0000-0000-0000-000000000002'::uuid, NULL, 'c0000000-0000-0000-0000-0000000000c1'::uuid, 'Combo A', 1, 20, '[]'::jsonb;

SELECT teste.como_funcionario('caixa', :A, 'da000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r103b AS SELECT public.registrar_venda_delivery('d1030000-0000-0000-0000-000000000002') AS r;
RESET ROLE;
SELECT teste.conferir((SELECT (r ->> 'ok')::boolean FROM r103b),
  '3. a venda com 100 escolhas de nome comprido entra');
SELECT teste.conferir((SELECT jsonb_array_length(composicao -> 'escolhas') = 100
                              AND (SELECT max(char_length(e ->> 'nome')) FROM jsonb_array_elements(composicao -> 'escolhas') e) = 40
                         FROM public.venda_itens
                        WHERE venda_id = (SELECT r ->> 'venda_id' FROM r103b) AND nome = 'Hambúrguer A'),
  '3. a composição guarda as 100 escolhas, com o nome cortado em 40 caracteres');
SELECT teste.conferir((SELECT teste.devolucao_103(r ->> 'venda_id') = teste.baixa_103(r) FROM r103b),
  '3. a devolução continua igual à baixa, produto a produto');
SELECT teste.conferir(public.delivery_composicao_do_item(jsonb_build_object('escolhas',
                        (SELECT jsonb_agg(jsonb_build_object('produto_id', g, 'nome', repeat('x', 300), 'qtd', 1)) FROM generate_series(1, 400) g))) IS NULL,
  '3. acima do teto da coluna, a composição fica nula em vez de recusar a venda');
ROLLBACK;

-- 4. A função da composição fica fechada ao app.
BEGIN;
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa_103($$SELECT public.delivery_composicao_do_item('{}')$$) LIKE '42501%',
  '4. a vitrine (anon) não chama a função da composição');
RESET ROLE;
SELECT teste.como_funcionario('gerente', :A, 'da000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_103($$SELECT public.delivery_composicao_do_item('{}')$$) LIKE '42501%',
  '4. o login do estabelecimento também não');
RESET ROLE;
ROLLBACK;
