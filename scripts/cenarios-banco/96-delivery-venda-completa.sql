-- Cenários da 20270205 (revisão do delivery de 2026-12-18, frente B): o pedido
-- entregue vira venda com a receita no Financeiro, o cartão entra como crédito
-- ou débito, e a primeira chamada devolve a lista do que sai do estoque.
--
-- Os pedidos são gravados como superusuário, já em rota, como se a vitrine os
-- tivesse criado. A venda é fechada com o login de quem está no painel
-- (papel authenticated), como o PostgREST faz.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

-- JWT de um funcionário com conta de login (sub).
CREATE OR REPLACE FUNCTION teste.como_funcionario(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa_da_venda(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- O item da lista do estoque pelo nome (a lista não tem ordem garantida). Sem
-- uso desde a 20270306, quando a lista deixou de voltar ao aparelho.
CREATE OR REPLACE FUNCTION teste.item_do_estoque(p_resposta jsonb, p_nome text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT e FROM jsonb_array_elements(p_resposta -> 'estoque') e WHERE e ->> 'nome' = p_nome;
$$;
GRANT EXECUTE ON FUNCTION teste.como_funcionario(text, uuid, uuid), teste.recusa_da_venda(text),
  teste.item_do_estoque(jsonb, text) TO anon, authenticated;

-- Catálogo da loja A:
--   101 Hambúrguer A (casca com grupos), 102 Refrigerante A, 103 Bacon A,
--   104 Calabresa A (categoria Sabores), 105 Coca A, 106 Ovo A (de outro produto)
--   combo C1 com principal 101, mais 1 refrigerante e 2 batatas (subproduto)
--   combo C2 flexível, sem principal, com um grupo de escolha (Coca)
--   grupo de escolha do 101 (lista, opção Bacon) e por categoria (Sabores)
--   grupo de escolha do 102 (opção Ovo), que NÃO é do 101
--   complemento "Bacon extra" ligado ao produto 103, num grupo do 101
CREATE OR REPLACE FUNCTION teste.catalogo_da_venda() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.products (id, name, price, category, tenant_id) VALUES
    (103, 'Bacon A', 4, 'Adicionais', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (104, 'Calabresa A', 40, 'Sabores', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (105, 'Coca A', 6, 'Bebidas', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (106, 'Ovo A', 2, 'Adicionais', 'aaaaaaaa-0000-0000-0000-000000000001')
  ON CONFLICT DO NOTHING;
  UPDATE public.subprodutos SET controla_estoque = true WHERE id = '5a000000-0000-0000-0000-000000000001';

  INSERT INTO public.combos (id, nome, item_principal_id, preco_total, tenant_id) VALUES
    ('c0000000-0000-0000-0000-0000000000c1', 'Combo A', 101, 40, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('c0000000-0000-0000-0000-0000000000c2', 'Monte A', NULL, 30, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.combo_produtos (combo_id, produto_id, quantidade, tenant_id) VALUES
    ('c0000000-0000-0000-0000-0000000000c1', 102, 1, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.combo_subprodutos (combo_id, subproduto_id, quantidade, tenant_id) VALUES
    ('c0000000-0000-0000-0000-0000000000c1', '5a000000-0000-0000-0000-000000000001', 2, 'aaaaaaaa-0000-0000-0000-000000000001');

  INSERT INTO public.grupos_escolha (id, produto_id, combo_id, nome, minimo, maximo, origem, categoria, tenant_id) VALUES
    ('9e000000-0000-0000-0000-000000000001', 101, NULL, 'Extras', 0, 0, 'lista', NULL, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('9e000000-0000-0000-0000-000000000002', 101, NULL, 'Sabor', 0, 0, 'categoria', 'Sabores', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('9e000000-0000-0000-0000-000000000003', 102, NULL, 'Do refri', 0, 0, 'lista', NULL, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('9e000000-0000-0000-0000-000000000004', NULL, 'c0000000-0000-0000-0000-0000000000c2', 'Bebida', 1, 1, 'lista', NULL, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.grupo_escolha_itens (id, grupo_id, produto_id, tenant_id) VALUES
    ('9a000000-0000-0000-0000-000000000001', '9e000000-0000-0000-0000-000000000001', 103, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('9a000000-0000-0000-0000-000000000003', '9e000000-0000-0000-0000-000000000003', 106, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('9a000000-0000-0000-0000-000000000004', '9e000000-0000-0000-0000-000000000004', 105, 'aaaaaaaa-0000-0000-0000-000000000001');

  INSERT INTO public.grupos_complemento (id, tenant_id, produto_id, nome, min_escolhas, max_escolhas) VALUES
    ('9c000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 101, 'Adicionais', 0, 0);
  INSERT INTO public.produto_grupos (tenant_id, produto_id, grupo_id) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000001', 101, '9c000000-0000-0000-0000-000000000001');
  INSERT INTO public.complementos (id, tenant_id, grupo_id, nome, preco, produto_id) VALUES
    ('9b000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '9c000000-0000-0000-0000-000000000001', 'Bacon extra', 3, 103);

  INSERT INTO auth.users (id, email) VALUES
    ('da000000-0000-0000-0000-00000000000a', 'gerente-a@loja.test'),
    ('da000000-0000-0000-0000-00000000000b', 'gerente-b@loja.test');
  INSERT INTO public.users (id, name, username, role, tenant_id, auth_id) VALUES
    (9501, 'Gil Gerente', 'gil', 'gerente', 'aaaaaaaa-0000-0000-0000-000000000001', 'da000000-0000-0000-0000-00000000000a'),
    (9502, 'Bia Gerente', 'bia', 'gerente', 'bbbbbbbb-0000-0000-0000-000000000002', 'da000000-0000-0000-0000-00000000000b');
$$;

-- Um pedido em rota, gravado como a vitrine gravaria.
CREATE OR REPLACE FUNCTION teste.pedido_em_rota(p_id uuid, p_tenant uuid, p_numero text, p_forma text,
                                                p_cartao text, p_total numeric, p_status text DEFAULT 'saiu_entrega')
RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.delivery_pedidos (id, tenant_id, numero, cliente_nome, endereco, subtotal, taxa_entrega,
                                       total, forma_pagamento, cartao_tipo, status)
  VALUES (p_id, p_tenant, p_numero, 'Ana', 'Rua 1', greatest(p_total - 5, 0), least(p_total, 5),
          p_total, p_forma, p_cartao, p_status);
$$;

-- 1. A primeira chamada: venda, receita, cartão de débito e a lista do estoque.
BEGIN;
SELECT teste.catalogo_da_venda();
SELECT teste.pedido_em_rota('d1000000-0000-0000-0000-000000000001', :A, 'A1', 'cartao', 'debito', 50);
INSERT INTO public.estoque (produto_id, tenant_id, quantidade, minimo)
SELECT p, :A, 50, 5 FROM unnest(ARRAY[101, 102, 103, 104, 105, 106]::bigint[]) AS p
ON CONFLICT (produto_id) DO UPDATE SET quantidade = 50, minimo = 5;
INSERT INTO public.estoque_subprodutos (subproduto_id, tenant_id, quantidade, minimo)
VALUES ('5a000000-0000-0000-0000-000000000001', :A, 50, 2)
ON CONFLICT (subproduto_id) DO UPDATE SET quantidade = 50, minimo = 2;
INSERT INTO public.delivery_pedido_itens (tenant_id, pedido_id, produto_id, combo_id, nome, qtd, preco_unit, complementos) VALUES
  -- Hambúrguer com Bacon da lista, 2 Bacon extra (complemento, com a fração
  -- cortada como o pedido cortou), Calabresa da categoria (quantidade em
  -- texto) e o Ovo de outro produto, que não pode baixar nada.
  (:A, 'd1000000-0000-0000-0000-000000000001', 101, NULL, 'Hambúrguer A', 2, 10,
   '["9a000000-0000-0000-0000-000000000001", {"id": "9b000000-0000-0000-0000-000000000001", "qtd": 2.9}, {"id": "cat:104", "qtd": "1"}, "9a000000-0000-0000-0000-000000000003"]'),
  (:A, 'd1000000-0000-0000-0000-000000000001', NULL, 'c0000000-0000-0000-0000-0000000000c1', 'Combo A', 1, 20, '[]'),
  (:A, 'd1000000-0000-0000-0000-000000000001', NULL, 'c0000000-0000-0000-0000-0000000000c2', 'Monte A', 1, 0,
   '["9a000000-0000-0000-0000-000000000004"]');

SELECT teste.como_funcionario('gerente', :A, 'da000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r1 AS SELECT public.registrar_venda_delivery('d1000000-0000-0000-0000-000000000001') AS r;
RESET ROLE;

SELECT teste.conferir((SELECT (r ->> 'ok')::boolean AND (r ->> 'ja_existia')::boolean = false FROM r1),
  '1. a primeira chamada cria a venda');
SELECT teste.conferir((SELECT metodo = 'debito' AND valor = 50 FROM public.venda_pagamentos
                        WHERE venda_id = (SELECT r ->> 'venda_id' FROM r1)),
  '1. o cartão de débito entra como debito, que o caixa e a NFC-e conhecem');
SELECT teste.conferir((SELECT count(*) = 1 FROM public.lancamentos l
                        WHERE l.venda_id = (SELECT r ->> 'venda_id' FROM r1)
                          AND l.tipo = 'receita' AND l.categoria = 'vendas' AND l.status = 'recebido'
                          AND l.origem = 'venda' AND l.valor = 50 AND l.tenant_id = :A
                          AND l.criado_por = 'gil' AND l.descricao = 'Venda do delivery, pedido A1'
                          AND l.competencia = (timezone('America/Sao_Paulo', now()))::date),
  '1. a receita entra no Financeiro, no formato da venda do PDV, com quem marcou a entrega');
SELECT teste.conferir((SELECT array_agg(product_id ORDER BY nome) = ARRAY[101, 101, NULL]::bigint[]
                         FROM public.venda_itens WHERE venda_id = (SELECT r ->> 'venda_id' FROM r1)),
  '1. o combo grava o produto principal no item da venda (como o PDV); o combo sem principal fica sem');
-- Desde a 20270306 o estoque baixa dentro da própria venda: a resposta traz as
-- baixas feitas, e a lista do estoque não volta mais ao aparelho.
SELECT teste.conferir((SELECT (r ->> 'estoque_com_a_venda')::boolean AND NOT (r ? 'estoque')
                              AND jsonb_array_length(r -> 'falhas') = 0 FROM r1),
  '1. o estoque baixa junto com a venda, e a lista não volta ao aparelho');
SELECT teste.conferir((SELECT jsonb_object_agg(b ->> 'produto_id', (b ->> 'qtd')::numeric ORDER BY b ->> 'produto_id')
                              = '{"101": 3, "102": 1, "103": 6, "104": 2, "105": 1}'::jsonb
                         FROM r1, jsonb_array_elements(r -> 'baixas') b WHERE b ? 'produto_id'),
  '1. as baixas somam o principal (2 hambúrgueres e o do combo), o refrigerante do combo, o Bacon da lista e os 2 do complemento vezes 2, a Calabresa da categoria vezes 2 e a Coca do combo sem principal, e deixam o Ovo de outro produto de fora');
SELECT teste.conferir((SELECT jsonb_agg(b ORDER BY b ->> 'subproduto_id')
                              = '[{"qtd": 2, "nome": "Batata A", "minimo": 2, "anterior": 50, "quantidade": 48, "subproduto_id": "5a000000-0000-0000-0000-000000000001"}]'::jsonb
                         FROM r1, jsonb_array_elements(r -> 'baixas') b WHERE b ? 'subproduto_id'),
  '1. o subproduto do combo que controla estoque baixa 2, com o saldo de antes e o de depois');
SELECT teste.conferir((SELECT jsonb_object_agg(produto_id::text, quantidade ORDER BY produto_id)
                              = '{"101": 47, "102": 49, "103": 44, "104": 48, "105": 49, "106": 50}'::jsonb
                         FROM public.estoque WHERE tenant_id = :A AND produto_id BETWEEN 101 AND 106),
  '1. o saldo de cada produto caiu o que a venda baixou, e o Ovo ficou intacto');
SELECT teste.conferir((SELECT bool_and((b ->> 'anterior')::numeric = 50 AND (b ->> 'quantidade')::numeric = 50 - (b ->> 'qtd')::numeric
                                       AND (b ->> 'minimo')::numeric = 5)
                         FROM r1, jsonb_array_elements(r -> 'baixas') b WHERE b ? 'produto_id'),
  '1. cada baixa traz o saldo de antes, o de depois e o mínimo, para o aviso de estoque baixo');
SELECT teste.conferir((SELECT count(*) = 6 FROM public.estoque_baixas_aplicadas
                        WHERE op_id IN (SELECT md5('delivery:' || (r ->> 'venda_id') || ':produto:' || p)::uuid
                                          FROM r1, unnest(ARRAY[101, 102, 103, 104, 105]) p
                                        UNION ALL
                                        SELECT md5('delivery:' || (r ->> 'venda_id') || ':subproduto:5a000000-0000-0000-0000-000000000001')::uuid FROM r1)),
  '1. cada baixa entra com a chave fixa da venda e do produto');

-- 2. Segundo clique, eco do tempo real ou outro aparelho: mesma venda, sem
-- segunda baixa e sem segunda receita.
SELECT teste.como_funcionario('gerente', :A, 'da000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r2 AS SELECT public.registrar_venda_delivery('d1000000-0000-0000-0000-000000000001') AS r;
RESET ROLE;
SELECT teste.conferir((SELECT (r2.r ->> 'ja_existia')::boolean AND r2.r ->> 'venda_id' = r1.r ->> 'venda_id'
                          AND (r2.r ->> 'estoque_com_a_venda')::boolean
                          AND NOT (r2.r ? 'estoque') AND NOT (r2.r ? 'baixas') FROM r1, r2),
  '2. a segunda chamada devolve a mesma venda e não manda baixar o estoque de novo');
SELECT teste.conferir((SELECT quantidade = 47 FROM public.estoque WHERE produto_id = 101),
  '2. e o estoque não baixa uma segunda vez');
SELECT teste.conferir((SELECT count(*) = 1 FROM public.lancamentos WHERE venda_id = (SELECT r ->> 'venda_id' FROM r1)),
  '2. a segunda chamada não lança uma segunda receita');
ROLLBACK;

-- 3. Cartão sem o tipo (pedido de antes da vitrine perguntar), Pix e total zero.
BEGIN;
SELECT teste.catalogo_da_venda();
SELECT teste.pedido_em_rota('d1000000-0000-0000-0000-000000000002', :A, 'A2', 'cartao', NULL, 30);
SELECT teste.pedido_em_rota('d1000000-0000-0000-0000-000000000003', :A, 'A3', 'pix', NULL, 30);
SELECT teste.pedido_em_rota('d1000000-0000-0000-0000-000000000004', :A, 'A4', 'dinheiro', NULL, 0);
INSERT INTO public.config_delivery (tenant_id, fuso) VALUES (:A, 'Asia/Tokyo')
  ON CONFLICT (tenant_id) DO UPDATE SET fuso = 'Asia/Tokyo';
SELECT teste.como_funcionario('gerente', :A, 'da000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r3 AS SELECT
  public.registrar_venda_delivery('d1000000-0000-0000-0000-000000000002') AS cartao,
  public.registrar_venda_delivery('d1000000-0000-0000-0000-000000000003') AS pix,
  public.registrar_venda_delivery('d1000000-0000-0000-0000-000000000004') AS zero;
RESET ROLE;
SELECT teste.conferir((SELECT metodo = 'credito' FROM public.venda_pagamentos WHERE venda_id = (SELECT cartao ->> 'venda_id' FROM r3)),
  '3. pedido antigo no cartão, sem o tipo, entra como crédito (escolha documentada)');
SELECT teste.conferir((SELECT metodo = 'pix' FROM public.venda_pagamentos WHERE venda_id = (SELECT pix ->> 'venda_id' FROM r3)),
  '3. Pix segue como pix');
SELECT teste.conferir((SELECT competencia = (timezone('Asia/Tokyo', now()))::date FROM public.lancamentos
                        WHERE venda_id = (SELECT pix ->> 'venda_id' FROM r3)),
  '3. a competência é o dia no fuso do delivery do estabelecimento');
SELECT teste.conferir((SELECT count(*) = 0 FROM public.lancamentos WHERE venda_id = (SELECT zero ->> 'venda_id' FROM r3))
                      AND (SELECT (zero ->> 'ja_existia')::boolean = false FROM r3),
  '3. pedido de total zero vira venda sem lançar receita de zero');
ROLLBACK;

-- 4. As recusas: pedido cancelado, pedido de outra loja, garçom, pedido que
-- ainda não saiu para entrega, loja bloqueada pela mensalidade e visitante
-- sem login. Nenhuma deixa venda nem receita.
BEGIN;
SELECT teste.catalogo_da_venda();
SELECT teste.pedido_em_rota('d1000000-0000-0000-0000-000000000005', :A, 'A5', 'pix', NULL, 30, 'cancelado');
SELECT teste.pedido_em_rota('d1000000-0000-0000-0000-000000000006', :B, 'B1', 'pix', NULL, 30);
SELECT teste.pedido_em_rota('d1000000-0000-0000-0000-000000000007', :A, 'A7', 'pix', NULL, 30);
SELECT teste.pedido_em_rota('d1000000-0000-0000-0000-000000000008', :A, 'A8', 'cartao', NULL, 40, 'recebido');

SELECT teste.como_funcionario('garcom', :A, 'da000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_da_venda($$SELECT public.registrar_venda_delivery('d1000000-0000-0000-0000-000000000007')$$)
  = '42501 Seu usuário não pode confirmar a entrega de um pedido de delivery.',
  '4. garçom não fecha venda do delivery (nem lança receita no Financeiro por ela)');
RESET ROLE;

SELECT teste.como_funcionario('gerente', :A, 'da000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_da_venda($$SELECT public.registrar_venda_delivery('d1000000-0000-0000-0000-000000000005')$$)
  = 'P0001 Pedido cancelado não vira venda.',
  '4. pedido cancelado não vira venda');
SELECT teste.conferir(teste.recusa_da_venda($$SELECT public.registrar_venda_delivery('d1000000-0000-0000-0000-000000000006')$$)
  = 'P0001 Pedido de delivery não encontrado.',
  '4. a loja A não fecha venda de pedido da loja B');
SELECT teste.conferir(teste.recusa_da_venda($$SELECT public.registrar_venda_delivery('d1000000-0000-0000-0000-000000000008')$$)
  = '55000 Este pedido ainda não saiu para entrega, e só vira venda quando é entregue.',
  '4. pedido ainda em Novo pedido não vira venda, e o espelho da cozinha fica');
RESET ROLE;

INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
VALUES (:A, 'cancelado', current_date + 30, 3)
ON CONFLICT (tenant_id) DO UPDATE SET status = 'cancelado';
SELECT teste.como_funcionario('gerente', :A, 'da000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_da_venda($$SELECT public.registrar_venda_delivery('d1000000-0000-0000-0000-000000000007')$$)
  = '42501 O estabelecimento está bloqueado pela mensalidade.',
  '4. loja bloqueada pela mensalidade não fecha venda nem lança receita pela função, como já não faz pelas tabelas');
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa_da_venda($$SELECT public.registrar_venda_delivery('d1000000-0000-0000-0000-000000000007')$$)
  LIKE '42501 permission denied%',
  '4. visitante sem login não chama a função');
RESET ROLE;

SELECT teste.conferir((SELECT count(*) = 0 FROM public.vendas
                        WHERE delivery_pedido_id IN ('d1000000-0000-0000-0000-000000000005',
                                                     'd1000000-0000-0000-0000-000000000006',
                                                     'd1000000-0000-0000-0000-000000000007',
                                                     'd1000000-0000-0000-0000-000000000008')),
  '4. nenhuma recusa deixou venda (nem receita, que só nasce com ela)');
ROLLBACK;

-- 5. O caixa fecha a venda. Com a loja bloqueada depois, o segundo clique
-- devolve a venda que já existe em vez de virar erro; o garçom continua sem
-- chegar nem a ela.
BEGIN;
SELECT teste.catalogo_da_venda();
SELECT teste.pedido_em_rota('d1000000-0000-0000-0000-000000000009', :A, 'A9', 'dinheiro', NULL, 25);
SELECT teste.como_funcionario('caixa', :A, 'da000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r5 AS SELECT public.registrar_venda_delivery('d1000000-0000-0000-0000-000000000009') AS r;
RESET ROLE;
SELECT teste.conferir((SELECT (r ->> 'ok')::boolean AND (r ->> 'ja_existia')::boolean = false FROM r5)
                      AND (SELECT count(*) = 1 FROM public.lancamentos WHERE venda_id = (SELECT r ->> 'venda_id' FROM r5)),
  '5. o caixa fecha a venda do delivery, com a receita');

INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
VALUES (:A, 'cancelado', current_date + 30, 3)
ON CONFLICT (tenant_id) DO UPDATE SET status = 'cancelado';
SELECT teste.como_funcionario('gerente', :A, 'da000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r5b AS SELECT public.registrar_venda_delivery('d1000000-0000-0000-0000-000000000009') AS r;
RESET ROLE;
SELECT teste.conferir((SELECT (b.r ->> 'ja_existia')::boolean AND b.r ->> 'venda_id' = a.r ->> 'venda_id'
                         FROM r5 a, r5b b),
  '5. loja bloqueada depois: o segundo clique devolve a venda que já existe, sem erro');

SELECT teste.como_funcionario('garcom', :A, 'da000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_da_venda($$SELECT public.registrar_venda_delivery('d1000000-0000-0000-0000-000000000009')$$)
  LIKE '42501 Seu usuário não pode%',
  '5. o garçom não recebe nem a venda que já existe');
RESET ROLE;
ROLLBACK;
