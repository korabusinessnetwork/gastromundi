-- Cenários da 20270203 (revisão do delivery de 2026-12-18, frente A): o pedido
-- da vitrine tem teto de quantidade, as recusas dizem qual item, o combo de
-- montar chega à vitrine e ao pedido, o grupo obrigatório sem opção aparece
-- como indisponível dos dois lados, a opção pausada no delivery não é oferecida
-- nem aceita, o bairro casa sem acento, e o pedido grava o tipo do cartão e o
-- texto das escolhas. Depois da revisão da rodada: o grupo que pede muitas
-- porções (o cento de salgados) passa, o preço do grupo sai da conta com a
-- quantidade, o nome do item só aparece na recusa de item que esteve na
-- vitrine, e a retirada não leva maquininha.
--
-- As chamadas rodam como o visitante da vitrine (papel anon), como o PostgREST
-- faz. O cadastro é gravado como superusuário, dentro de cada transação, e
-- desfeito no fim (ROLLBACK).
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa_do_pedido(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
GRANT EXECUTE ON FUNCTION teste.recusa_do_pedido(text) TO anon, authenticated;

-- Quanto tempo a chamada levou até responder (aceitando ou recusando).
CREATE OR REPLACE FUNCTION teste.segundos_para_responder(p_sql text) RETURNS numeric LANGUAGE plpgsql AS $$
DECLARE
  v_inicio timestamptz := clock_timestamp();
BEGIN
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN others THEN
    NULL;
  END;
  RETURN extract(epoch FROM clock_timestamp() - v_inicio);
END $$;
GRANT EXECUTE ON FUNCTION teste.segundos_para_responder(text) TO anon, authenticated;

-- O pedido que a vitrine manda, com entrega no Centro e Pix; `p_extra` troca
-- partes inteiras (entrega, pagamento).
CREATE OR REPLACE FUNCTION teste.pedido_revisao(p_itens jsonb, p_telefone text, p_extra jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object(
    'cliente',   jsonb_build_object('nome', 'Bia', 'telefone', p_telefone),
    'entrega',   jsonb_build_object('tipo', 'entrega', 'bairro', 'Centro', 'endereco', 'Rua X, 10'),
    'pagamento', jsonb_build_object('forma', 'pix'),
    'itens',     p_itens
  ) || p_extra;
$$;
GRANT EXECUTE ON FUNCTION teste.pedido_revisao(jsonb, text, jsonb) TO anon, authenticated;

-- A loja A com vitrine, faixas por bairro, pedido mínimo e um cardápio que
-- tem de tudo: produto com complemento, pizza com sabores por categoria e
-- borda, açaí com base obrigatória, combo de montar (sem principal) e combo
-- com principal, produto e subproduto.
CREATE OR REPLACE FUNCTION teste.cardapio_revisao() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'ativo', current_date + 20, 3),
         ('bbbbbbbb-0000-0000-0000-000000000002', 'ativo', current_date + 20, 3)
  ON CONFLICT (tenant_id) DO UPDATE SET status = 'ativo', data_vencimento = current_date + 20, isento_ate = NULL;
  INSERT INTO public.config_delivery (tenant_id, aberto, horario, pedido_minimo, faixas_taxa, permite_retirada, endereco_origem)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', true, '{}'::jsonb, 25.50,
          '[{"tipo":"bairro","bairro":"Sao  Joao","taxa":5},{"tipo":"bairro","bairro":"Centro","taxa":4}]'::jsonb, true, 'Rua da Loja A, 1'),
         ('bbbbbbbb-0000-0000-0000-000000000002', true, '{}'::jsonb, 0,
          '[{"tipo":"bairro","bairro":"Centro","taxa":4}]'::jsonb, true, 'Rua da Loja B, 2')
  ON CONFLICT (tenant_id) DO UPDATE SET aberto = true, horario = '{}'::jsonb, pedido_minimo = excluded.pedido_minimo,
    faixas_taxa = excluded.faixas_taxa, permite_retirada = true, endereco_origem = excluded.endereco_origem;
  INSERT INTO public.products (id, name, price, category, tenant_id) VALUES
    (9401, 'Pizza A',      40, 'Pizzas',    'aaaaaaaa-0000-0000-0000-000000000001'),
    (9402, 'Calabresa A',  40, 'Sabores A', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (9403, 'Portuguesa A', 50, 'Sabores A', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (9404, 'Catupiry A',    0, 'Bordas A',  'aaaaaaaa-0000-0000-0000-000000000001'),
    (9405, 'Suco A',        9, 'Bebidas',   'aaaaaaaa-0000-0000-0000-000000000001'),
    (9406, 'Açaí A',       18, 'Açaí',      'aaaaaaaa-0000-0000-0000-000000000001'),
    (9407, 'Morango A',     0, 'Bases A',   'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000001', 101, true),
    ('aaaaaaaa-0000-0000-0000-000000000001', 102, true),
    ('aaaaaaaa-0000-0000-0000-000000000001', 9401, true),
    ('aaaaaaaa-0000-0000-0000-000000000001', 9405, true),
    ('aaaaaaaa-0000-0000-0000-000000000001', 9406, true),
    ('bbbbbbbb-0000-0000-0000-000000000002', 201, true);
  -- Hambúrguer A com Adicionais (sem limite).
  INSERT INTO public.grupos_complemento (id, tenant_id, produto_id, nome, min_escolhas, max_escolhas) VALUES
    ('a9400000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 101, 'Adicionais', 0, 0);
  INSERT INTO public.complementos (id, tenant_id, grupo_id, nome, preco) VALUES
    ('a9410000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'a9400000-0000-0000-0000-000000000001', 'Bacon', 4),
    ('a9410000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'a9400000-0000-0000-0000-000000000001', 'Cheddar', 3);
  INSERT INTO public.produto_grupos (tenant_id, produto_id, grupo_id) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000001', 101, 'a9400000-0000-0000-0000-000000000001');
  -- Pizza A: Sabores pela categoria (a mais cara, até 2) e Borda por lista.
  -- Açaí A: Base obrigatória, com a única opção desligada.
  INSERT INTO public.grupos_escolha (id, produto_id, nome, minimo, maximo, origem, categoria, regra_preco, ordem, tenant_id) VALUES
    ('a9420000-0000-0000-0000-000000000001', 9401, 'Sabores', 1, 2, 'categoria', 'Sabores A', 'maior', 1, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('a9420000-0000-0000-0000-000000000002', 9401, 'Borda',   0, 1, 'lista',     NULL,        'soma',  2, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('a9420000-0000-0000-0000-000000000003', 9406, 'Base',    1, 1, 'lista',     NULL,        'soma',  1, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.grupo_escolha_itens (id, grupo_id, produto_id, preco_customizado, ativo, tenant_id) VALUES
    ('a9430000-0000-0000-0000-000000000001', 'a9420000-0000-0000-0000-000000000002', 9404, 8,    true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    ('a9430000-0000-0000-0000-000000000002', 'a9420000-0000-0000-0000-000000000003', 9407, NULL, false, 'aaaaaaaa-0000-0000-0000-000000000001');
  -- Combo de montar: sem principal, escolha 1 lanche e 1 bebida (suco +3).
  -- Combo com principal: Hambúrguer A, Refrigerante A e 2 Batata A.
  INSERT INTO public.combos (id, nome, item_principal_id, preco_total, ativo, tenant_id) VALUES
    ('a9440000-0000-0000-0000-000000000001', 'Lanche + Bebida', NULL, 30, true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('a9440000-0000-0000-0000-000000000002', 'Combo Completo',  101,  36, true, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.combo_produtos (combo_id, produto_id, quantidade, tenant_id) VALUES
    ('a9440000-0000-0000-0000-000000000002', 102, 1, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.combo_subprodutos (combo_id, subproduto_id, quantidade, tenant_id) VALUES
    ('a9440000-0000-0000-0000-000000000002', '5a000000-0000-0000-0000-000000000001', 2, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.grupos_escolha (id, combo_id, nome, minimo, maximo, origem, regra_preco, ordem, tenant_id) VALUES
    ('a9450000-0000-0000-0000-000000000001', 'a9440000-0000-0000-0000-000000000001', 'Lanche', 1, 1, 'lista', 'soma', 1, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('a9450000-0000-0000-0000-000000000002', 'a9440000-0000-0000-0000-000000000001', 'Bebida', 1, 1, 'lista', 'soma', 2, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.grupo_escolha_itens (id, grupo_id, produto_id, preco_customizado, tenant_id) VALUES
    ('a9460000-0000-0000-0000-000000000001', 'a9450000-0000-0000-0000-000000000001', 101,  NULL, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('a9460000-0000-0000-0000-000000000002', 'a9450000-0000-0000-0000-000000000002', 102,  NULL, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('a9460000-0000-0000-0000-000000000003', 'a9450000-0000-0000-0000-000000000002', 9405, 3,    'aaaaaaaa-0000-0000-0000-000000000001');
$$;

-- O combo do cardápio pelo nome.
CREATE OR REPLACE FUNCTION teste.combo_do_cardapio(p_slug text, p_nome text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT c FROM jsonb_array_elements(public.cardapio_publico(p_slug) -> 'combos') c WHERE c ->> 'nome' = p_nome;
$$;
-- Um grupo de um produto do cardápio, pelos dois nomes.
CREATE OR REPLACE FUNCTION teste.grupo_do_cardapio(p_slug text, p_produto text, p_grupo text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT g FROM jsonb_array_elements(public.cardapio_publico(p_slug) -> 'produtos') p,
                jsonb_array_elements(p -> 'grupos') g
  WHERE p ->> 'nome' = p_produto AND g ->> 'nome' = p_grupo;
$$;
GRANT EXECUTE ON FUNCTION teste.combo_do_cardapio(text, text), teste.grupo_do_cardapio(text, text, text) TO anon, authenticated;

-- 1. Quantidade gigante numa opção: recusa com recado, rápido, nada gravado.
BEGIN;
SELECT teste.cardapio_revisao();
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"produto_id":9401,"qtd":1,"complementos":[{"id":"cat:9402","qtd":1000000}]}]', '51999940001'))$$)
  = 'P0001 Em Pizza A, cada opção pode ir no máximo 500 vezes.',
  '1. opção com 1000000 porções é recusada com recado, antes de qualquer conta');
SELECT teste.conferir(teste.segundos_para_responder($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"produto_id":9401,"qtd":1,"complementos":[{"id":"cat:9402","qtd":2000000000}]}]', '51999940001'))$$) < 0.5,
  '1. a recusa de 2000000000 porções responde em menos de meio segundo');
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"produto_id":101,"qtd":501}]', '51999940001'))$$)
  = 'P0001 Quantidade de Hambúrguer A acima do permitido (máximo 500).',
  '1. item com 501 unidades é recusado com o nome do item');
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"produto_id":9401,"qtd":1,"complementos":[{"id":"cat:9402","qtd":3}]}]', '51999940001'))$$)
  = 'P0001 No máximo 2 opção(ões) em "Sabores".',
  '1. opção acima do máximo do grupo é recusada pelo máximo do grupo');
RESET ROLE;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.delivery_pedidos WHERE cliente_telefone = '51999940001'),
  '1. nenhuma recusa deixou pedido gravado');
ROLLBACK;

-- 2. As recusas dizem qual item, e o mínimo sai em reais.
BEGIN;
SELECT teste.cardapio_revisao();
UPDATE public.produto_delivery SET disponivel = false WHERE produto_id = 102;
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"produto_id":102,"qtd":5}]', '51999940002'))$$)
  = 'P0001 Refrigerante A acabou, tire da sacola para continuar.',
  '2. o item pausado no delivery é recusado pelo nome');
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"produto_id":201,"qtd":1}]', '51999940002'))$$)
  = 'P0001 Um item da sacola não está mais no cardápio. Tire da sacola para continuar.',
  '2. o produto de outro estabelecimento é recusado sem dizer o nome dele');
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"produto_id":"abc","qtd":1}]', '51999940002'))$$)
  = 'P0001 Um item da sacola não está mais no cardápio. Tire da sacola para continuar.',
  '2. id que não é número vira o mesmo recado, não erro de conversão');
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"produto_id":9405,"qtd":1}]', '51999940002'))$$)
  = 'P0001 Pedido abaixo do mínimo de R$ 25,50.',
  '2. o pedido mínimo sai no formato brasileiro');
ROLLBACK;

-- 3. O combo de montar chega à vitrine, com o que vem nele e os grupos.
BEGIN;
SELECT teste.cardapio_revisao();
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.combo_do_cardapio('loja-a', 'Lanche + Bebida') IS NOT NULL,
  '3. o combo sem item principal aparece na vitrine');
SELECT teste.conferir(jsonb_path_query_array(teste.combo_do_cardapio('loja-a', 'Lanche + Bebida'), '$.grupos[*].nome')
  = '["Lanche", "Bebida"]'::jsonb,
  '3. o combo traz os grupos de escolha dele, na ordem do cadastro');
SELECT teste.conferir(jsonb_path_query_array(teste.combo_do_cardapio('loja-a', 'Lanche + Bebida'), '$.grupos[1].itens[*].preco')
  = '[0, 3.00]'::jsonb,
  '3. a opção com acréscimo vem com o preço dela, a outra com zero');
SELECT teste.conferir(teste.combo_do_cardapio('loja-a', 'Combo Completo') -> 'inclui'
  = '[{"nome":"Hambúrguer A","qtd":1},{"nome":"Refrigerante A","qtd":1},{"nome":"Batata A","qtd":2}]'::jsonb,
  '3. o combo com principal diz o que vem nele: principal, produto e subproduto');
SELECT teste.conferir(teste.combo_do_cardapio('loja-a', 'Combo Completo') -> 'grupos' = '[]'::jsonb
  AND teste.combo_do_cardapio('loja-a', 'Lanche + Bebida') -> 'inclui' = '[]'::jsonb,
  '3. combo sem grupo e combo sem composição vêm com listas vazias, não sem a chave');
ROLLBACK;

-- 4. O combo de montar no pedido: valida, cobra o acréscimo e escreve.
BEGIN;
SELECT teste.cardapio_revisao();
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"combo_id":"a9440000-0000-0000-0000-000000000001","produto_id":null,"qtd":1}]', '51999940004'))$$)
  = 'P0001 Escolha ao menos 1 opção(ões) em "Lanche".',
  '4. combo sem a escolha obrigatória é recusado');
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"combo_id":"a9440000-0000-0000-0000-000000000001","qtd":1,"complementos":["a9460000-0000-0000-0000-000000000001","a9460000-0000-0000-0000-000000000002","a9460000-0000-0000-0000-000000000003"]}]', '51999940004'))$$)
  = 'P0001 No máximo 1 opção(ões) em "Bebida".',
  '4. combo com duas bebidas num grupo de uma é recusado');
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"combo_id":"a9440000-0000-0000-0000-000000000001","qtd":1,"complementos":["a9460000-0000-0000-0000-000000000001","a9410000-0000-0000-0000-000000000001"]}]', '51999940004'))$$)
  = 'P0001 Uma das escolhas de Lanche + Bebida não está mais disponível. Revise o item na sacola.',
  '4. combo com complemento de outro produto é recusado');
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"combo_id":"a9440000-0000-0000-0000-000000000001","produto_id":null,"qtd":2,"obs":"sem gelo","complementos":["a9460000-0000-0000-0000-000000000001","a9460000-0000-0000-0000-000000000003"]},
      {"produto_id":9401,"qtd":1,"complementos":["cat:9402","cat:9403","a9430000-0000-0000-0000-000000000001"]},
      {"produto_id":101,"qtd":1,"complementos":[{"id":"a9410000-0000-0000-0000-000000000001","qtd":2},{"id":"a9410000-0000-0000-0000-000000000002","qtd":1}]}]',
    '51999940004'))$$) IS NULL,
  '4. o pedido com combo montado, pizza meio a meio e hambúrguer com adicionais entra');
RESET ROLE;
SELECT teste.conferir((SELECT subtotal FROM public.delivery_pedidos WHERE cliente_telefone = '51999940004') = 66 + 98 + 41,
  '4. o subtotal cobra o acréscimo do suco no combo, a pizza pela mais cara com borda e os dois bacons');
SELECT teste.conferir((SELECT array_agg(i.escolhas_texto ORDER BY i.nome)
                         FROM public.delivery_pedido_itens i JOIN public.delivery_pedidos p ON p.id = i.pedido_id
                        WHERE p.cliente_telefone = '51999940004')
  = ARRAY['2x Bacon, Cheddar', 'Lanche: Hambúrguer A, Bebida: Suco A', 'Sabores: Calabresa A, Portuguesa A, Borda: Catupiry A'],
  '4. cada item grava o texto legível das escolhas, sem id');
SELECT teste.conferir((SELECT i.combo_id IS NOT NULL AND i.produto_id IS NULL AND i.preco_unit = 33
                         FROM public.delivery_pedido_itens i JOIN public.delivery_pedidos p ON p.id = i.pedido_id
                        WHERE p.cliente_telefone = '51999940004' AND i.nome = 'Lanche + Bebida'),
  '4. o item do combo grava o combo conferido e o preço com o acréscimo');
SELECT teste.conferir((SELECT items -> 0 -> 'obs' FROM public.pending pe JOIN public.delivery_pedidos p ON p.pending_id = pe.id
                        WHERE p.cliente_telefone = '51999940004')
  = '["Lanche: Hambúrguer A, Bebida: Suco A · sem gelo"]'::jsonb,
  '4. a via da cozinha leva as escolhas do combo e a observação');
ROLLBACK;

-- 5. Grupo obrigatório sem opção: a vitrine vê o grupo vazio, o servidor
--    recusa o item pelo nome.
BEGIN;
SELECT teste.cardapio_revisao();
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.grupo_do_cardapio('loja-a', 'Açaí A', 'Base') -> 'itens' = '[]'::jsonb
  AND (teste.grupo_do_cardapio('loja-a', 'Açaí A', 'Base') ->> 'min')::int = 1,
  '5. o grupo obrigatório sem opção chega à vitrine com a lista vazia');
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"produto_id":9406,"qtd":2}]', '51999940005'))$$)
  = 'P0001 Açaí A acabou, tire da sacola para continuar.',
  '5. o servidor recusa o item pelo nome, como a vitrine mostra');
ROLLBACK;

-- 6. Opção pausada no delivery não é oferecida nem aceita.
BEGIN;
SELECT teste.cardapio_revisao();
UPDATE public.produto_delivery SET disponivel = false WHERE produto_id = 9405;
INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel)
VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 9402, false);
SET LOCAL ROLE anon;
SELECT teste.conferir(jsonb_path_query_array(teste.combo_do_cardapio('loja-a', 'Lanche + Bebida'), '$.grupos[1].itens[*].nome')
  = '["Refrigerante A"]'::jsonb,
  '6. o suco pausado sai do grupo de bebida do combo');
SELECT teste.conferir(jsonb_path_query_array(teste.grupo_do_cardapio('loja-a', 'Pizza A', 'Sabores'), '$.itens[*].nome')
  = '["Portuguesa A"]'::jsonb,
  '6. o sabor pausado sai do grupo por categoria');
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"combo_id":"a9440000-0000-0000-0000-000000000001","qtd":1,"complementos":["a9460000-0000-0000-0000-000000000001","a9460000-0000-0000-0000-000000000003"]}]', '51999940006'))$$)
  = 'P0001 Uma das escolhas de Lanche + Bebida não está mais disponível. Revise o item na sacola.',
  '6. o pedido com o suco pausado é recusado');
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"produto_id":9401,"qtd":1,"complementos":["cat:9402"]}]', '51999940006'))$$)
  = 'P0001 Uma das escolhas de Pizza A não está mais disponível. Revise o item na sacola.',
  '6. o pedido com o sabor pausado é recusado, em vez de o sabor sumir calado');
ROLLBACK;

-- 7. O bairro casa sem acento, sem diferença de maiúscula e de espaço.
BEGIN;
SELECT teste.cardapio_revisao();
SET LOCAL ROLE anon;
SELECT teste.conferir(public.calcular_taxa_entrega('loja-a', '', '  SÃO   joão ', NULL, NULL) = '{"ok": true, "taxa": 5}'::jsonb,
  '7. "SÃO   joão" casa com a faixa "Sao  Joao"');
SELECT teste.conferir(public.calcular_taxa_entrega('loja-a', '', 'São José', NULL, NULL) ->> 'motivo' = 'fora_area',
  '7. bairro sem faixa continua fora da área');
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"produto_id":101,"qtd":1}]', '51999940007',
    '{"entrega":{"tipo":"entrega","bairro":"São João","endereco":"Rua Y, 5"}}'))$$) IS NULL,
  '7. o pedido para "São João" entra com a faixa "Sao  Joao"');
RESET ROLE;
SELECT teste.conferir((SELECT taxa_entrega = 5 AND bairro = 'São João' FROM public.delivery_pedidos WHERE cliente_telefone = '51999940007'),
  '7. a taxa é a da faixa, e o bairro fica gravado como o cliente escreveu');
ROLLBACK;

-- 8. Crédito ou débito (C1).
BEGIN;
SELECT teste.cardapio_revisao();
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"produto_id":101,"qtd":1}]', '51999940008', '{"pagamento":{"forma":"cartao","cartao_tipo":"debito"}}'))$$) IS NULL
  AND teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"produto_id":101,"qtd":1}]', '51999940009', '{"pagamento":{"forma":"cartao"}}'))$$) IS NULL
  AND teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"produto_id":101,"qtd":1}]', '51999940010', '{"pagamento":{"forma":"pix","cartao_tipo":"credito"}}'))$$) IS NULL,
  '8. cartão de débito, cartão sem o tipo (vitrine antiga) e Pix com o campo entram');
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"produto_id":101,"qtd":1}]', '51999940011', '{"pagamento":{"forma":"cartao","cartao_tipo":"vale"}}'))$$)
  = 'P0001 Escolha se o cartão é de crédito ou de débito.',
  '8. tipo de cartão desconhecido é recusado');
RESET ROLE;
SELECT teste.conferir((SELECT array_agg(cartao_tipo ORDER BY cliente_telefone) FROM public.delivery_pedidos
                        WHERE cliente_telefone IN ('51999940008', '51999940009', '51999940010'))
  = ARRAY['debito', NULL, NULL],
  '8. grava debito, NULL sem o tipo e NULL fora do cartão');
SELECT teste.conferir((SELECT pe.note FROM public.pending pe JOIN public.delivery_pedidos p ON p.pending_id = pe.id
                        WHERE p.cliente_telefone = '51999940008') = 'DELIVERY · Cartão de débito',
  '8. a comanda diz cartão de débito');
ROLLBACK;

-- 9. Isolamento e permissões.
BEGIN;
SELECT teste.cardapio_revisao();
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-b', teste.pedido_revisao(
    '[{"combo_id":"a9440000-0000-0000-0000-000000000001","qtd":1}]', '51999940012'))$$)
  = 'P0001 Um item da sacola não está mais no cardápio. Tire da sacola para continuar.',
  '9. a loja B não vende o combo da loja A');
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-b', teste.pedido_revisao(
    '[{"produto_id":201,"qtd":1,"complementos":["a9460000-0000-0000-0000-000000000003"]}]', '51999940012'))$$)
  = 'P0001 Uma das escolhas de Hambúrguer B não está mais disponível. Revise o item na sacola.',
  '9. a loja B não aceita opção da loja A');
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.montar_grupo_escolha_delivery('a9420000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001')$$) LIKE '42501%'
  AND teste.recusa_do_pedido($$SELECT public.combo_indisponivel('a9440000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001')$$) LIKE '42501%',
  '9. os ajudantes internos não são chamáveis pelo visitante');
ROLLBACK;

-- 10. O cento de salgados: grupo de 100 porções com 50 de um sabor e 50 de
--     outro. Antes um teto fixo de 20 porções por opção recusava o pedido
--     que a vitrine deixava montar.
CREATE OR REPLACE FUNCTION teste.cento_revisao() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.products (id, name, price, category, tenant_id) VALUES
    (9408, 'Cento de salgados A', 60,   'Salgados',   'aaaaaaaa-0000-0000-0000-000000000001'),
    (9409, 'Coxinha A',           0.80, 'Salgados A', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (9410, 'Kibe A',              0.90, 'Salgados A', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (9411, 'Pizza Média A',       5,    'Pizzas',     'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000001', 9408, true),
    ('aaaaaaaa-0000-0000-0000-000000000001', 9411, true);
  -- Cento: Sabores por lista, exatamente 100, o kibe com acréscimo de 0,20.
  -- Pizza Média: sabores pela categoria, pela média, sem limite.
  INSERT INTO public.grupos_escolha (id, produto_id, nome, minimo, maximo, origem, categoria, regra_preco, ordem, tenant_id) VALUES
    ('a9420000-0000-0000-0000-000000000004', 9408, 'Sabores', 100, 100, 'lista',     NULL,        'soma',  1, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('a9420000-0000-0000-0000-000000000005', 9411, 'Sabores', 1,   0,   'categoria', 'Sabores A', 'media', 1, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.grupo_escolha_itens (id, grupo_id, produto_id, preco_customizado, tenant_id) VALUES
    ('a9430000-0000-0000-0000-000000000003', 'a9420000-0000-0000-0000-000000000004', 9409, NULL, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('a9430000-0000-0000-0000-000000000004', 'a9420000-0000-0000-0000-000000000004', 9410, 0.20, 'aaaaaaaa-0000-0000-0000-000000000001');
$$;

BEGIN;
SELECT teste.cardapio_revisao();
SELECT teste.cento_revisao();
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"produto_id":9408,"qtd":1,"complementos":[{"id":"a9430000-0000-0000-0000-000000000003","qtd":50},{"id":"a9430000-0000-0000-0000-000000000004","qtd":50}]}]',
    '51999940013'))$$) IS NULL,
  '10. o cento com 50 coxinhas e 50 kibes entra');
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"produto_id":9408,"qtd":1,"complementos":[{"id":"a9430000-0000-0000-0000-000000000003","qtd":50},{"id":"a9430000-0000-0000-0000-000000000004","qtd":51}]}]',
    '51999940014'))$$)
  = 'P0001 No máximo 100 opção(ões) em "Sabores".',
  '10. o cento com 101 salgados é recusado pelo máximo do grupo');
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"produto_id":9408,"qtd":1,"complementos":[{"id":"a9430000-0000-0000-0000-000000000003","qtd":49},{"id":"a9430000-0000-0000-0000-000000000004","qtd":50}]}]',
    '51999940014'))$$)
  = 'P0001 Escolha ao menos 100 opção(ões) em "Sabores".',
  '10. o cento com 99 salgados é recusado pelo mínimo do grupo');
RESET ROLE;
SELECT teste.conferir((SELECT i.preco_unit = 70 AND i.escolhas_texto = 'Sabores: 50x Coxinha A, 50x Kibe A'
                         FROM public.delivery_pedido_itens i JOIN public.delivery_pedidos p ON p.id = i.pedido_id
                        WHERE p.cliente_telefone = '51999940013'),
  '10. o cento cobra 50 acréscimos do kibe e escreve as duas quantidades');
ROLLBACK;

-- 11. O preço do grupo pela quantidade é o mesmo da lista repetida, e o
--     grupo sem máximo aceita mais de 20 porções de uma opção, até 500.
BEGIN;
SELECT teste.cardapio_revisao();
SELECT teste.cento_revisao();
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"produto_id":9411,"qtd":1,"complementos":[{"id":"cat:9402","qtd":1},{"id":"cat:9403","qtd":2}]},
      {"produto_id":9401,"qtd":1,"complementos":[{"id":"cat:9402","qtd":1},{"id":"cat:9403","qtd":1}]}]',
    '51999940015'))$$) IS NULL,
  '11. a pizza pela média com um sabor repetido entra');
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"produto_id":9411,"qtd":1,"complementos":[{"id":"cat:9402","qtd":21}]}]', '51999940016'))$$) IS NULL,
  '11. no grupo sem máximo, 21 porções de uma opção entram');
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"produto_id":9411,"qtd":1,"complementos":[{"id":"cat:9402","qtd":300},{"id":"cat:9402","qtd":201}]}]', '51999940017'))$$)
  = 'P0001 Em Pizza Média A, cada opção pode ir no máximo 500 vezes.',
  '11. no grupo sem máximo, a opção para em 500 porções, somando o id repetido');
RESET ROLE;
-- O espelho da cozinha guarda o preço sem arredondar (a coluna do item tem
-- duas casas): é ali que a conta aparece inteira, até a escala. A lista
-- repetida usa duas casas porque é assim que o preço está no cadastro.
SELECT teste.conferir((SELECT array_agg(it ->> 'price' ORDER BY o)
                         FROM public.pending pe JOIN public.delivery_pedidos p ON p.pending_id = pe.id,
                              jsonb_array_elements(pe.items) WITH ORDINALITY AS x(it, o)
                        WHERE p.cliente_telefone = '51999940015')
  = ARRAY[(5 + public.preco_grupo_escolha_delivery(ARRAY[40.00, 50.00, 50.00], 'media'))::text,
          (40 + public.preco_grupo_escolha_delivery(ARRAY[40.00, 50.00], 'maior'))::text],
  '11. a média ponderada e a mais cara dão o mesmo valor da lista repetida');
SELECT teste.conferir((SELECT i.preco_unit = 45 AND i.escolhas_texto = 'Sabores: 21x Calabresa A'
                         FROM public.delivery_pedido_itens i JOIN public.delivery_pedidos p ON p.id = i.pedido_id
                        WHERE p.cliente_telefone = '51999940016'),
  '11. 21 porções do mesmo sabor pela média cobram o preço do sabor');
ROLLBACK;

-- 12. O pior caso que o pedido permite: 100 linhas, cada uma com 100 opções
--     de 500 porções num grupo sem máximo, recusado depois do laço (bairro
--     fora da área). O custo não depende mais das porções.
BEGIN;
SELECT teste.cardapio_revisao();
INSERT INTO public.grupos_escolha (id, produto_id, nome, minimo, maximo, origem, regra_preco, ordem, tenant_id) VALUES
  ('a9470000-0000-0000-0000-000000000001', 101, 'Extras', 0, 0, 'lista', 'media', 9, 'aaaaaaaa-0000-0000-0000-000000000001');
INSERT INTO public.products (id, name, price, category, tenant_id)
SELECT 94100 + g, 'Extra ' || g, 1 + g / 10.0, 'Extras A', 'aaaaaaaa-0000-0000-0000-000000000001' FROM generate_series(1, 100) g;
INSERT INTO public.grupo_escolha_itens (id, grupo_id, produto_id, preco_customizado, tenant_id)
SELECT ('a9480000-0000-0000-0000-' || lpad(g::text, 12, '0'))::uuid, 'a9470000-0000-0000-0000-000000000001',
       94100 + g, NULL, 'aaaaaaaa-0000-0000-0000-000000000001'
FROM generate_series(1, 100) g;
CREATE TEMP TABLE pior_caso ON COMMIT DROP AS
SELECT format($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(%L::jsonb, '51999940018',
         '{"entrega":{"tipo":"entrega","bairro":"Lugar Nenhum","endereco":"Rua Z, 1"}}'))$$,
         (SELECT jsonb_agg(jsonb_build_object('produto_id', 101, 'qtd', 500, 'complementos',
                   (SELECT jsonb_agg(jsonb_build_object('id', 'a9480000-0000-0000-0000-' || lpad(g::text, 12, '0'), 'qtd', 500))
                    FROM generate_series(1, 100) g)))
          FROM generate_series(1, 100))::text) AS chamada;
GRANT SELECT ON pior_caso TO anon;
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa_do_pedido((SELECT chamada FROM pior_caso)) = 'P0001 Endereço fora da área de entrega.',
  '12. o pior caso passa por todo o laço e é recusado pelo bairro');
SELECT teste.conferir(teste.segundos_para_responder((SELECT chamada FROM pior_caso)) < 2,
  '12. e responde bem abaixo do limite de 5 s do visitante');
ROLLBACK;

-- 13. O nome do item só aparece na recusa de item que esteve na vitrine. O id
--     do produto é sequencial: dizer o nome de qualquer id deixaria listar o
--     cadastro da loja pelo slug.
BEGIN;
SELECT teste.cardapio_revisao();
INSERT INTO public.products (id, name, price, category, tenant_id, active) VALUES
  (9412, 'Farinha A',     5, 'Insumo',  'aaaaaaaa-0000-0000-0000-000000000001', true),
  (9413, 'Prato antigo A', 20, 'Pratos', 'aaaaaaaa-0000-0000-0000-000000000001', false);
-- O insumo com linha no delivery (sobra de antes da limpeza de 20260918):
-- mesmo publicado um dia, é cadastro interno.
INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel)
VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 9412, true);
UPDATE public.products SET active = false WHERE id = 101;
UPDATE public.combos SET ativo = false WHERE id = 'a9440000-0000-0000-0000-000000000002';
UPDATE public.combos SET preco_total = 0 WHERE id = 'a9440000-0000-0000-0000-000000000001';
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"produto_id":9402,"qtd":1}]', '51999940019'))$$)
  = 'P0001 Um item da sacola não está mais no cardápio. Tire da sacola para continuar.'
  AND teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"produto_id":9412,"qtd":1}]', '51999940019'))$$)
  = 'P0001 Um item da sacola não está mais no cardápio. Tire da sacola para continuar.'
  AND teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"produto_id":9413,"qtd":1}]', '51999940019'))$$)
  = 'P0001 Um item da sacola não está mais no cardápio. Tire da sacola para continuar.',
  '13. produto que nunca foi ao delivery, insumo e inativo sem vitrine não dizem o nome');
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"produto_id":101,"qtd":1}]', '51999940019'))$$)
  = 'P0001 Hambúrguer A acabou, tire da sacola para continuar.',
  '13. o produto publicado que saiu do ar continua dito pelo nome');
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"combo_id":"a9440000-0000-0000-0000-000000000002","qtd":1}]', '51999940019'))$$)
  = 'P0001 Um item da sacola não está mais no cardápio. Tire da sacola para continuar.',
  '13. o combo desativado não diz o nome');
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"combo_id":"a9440000-0000-0000-0000-000000000001","qtd":1}]', '51999940019'))$$)
  = 'P0001 Lanche + Bebida acabou, tire da sacola para continuar.',
  '13. o combo ativo que saiu da vitrine continua dito pelo nome');
ROLLBACK;

-- 14. Na retirada não há maquininha a levar, mesmo que uma vitrine antiga em
--     cache mande o pedido.
BEGIN;
SELECT teste.cardapio_revisao();
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"produto_id":101,"qtd":1}]', '51999940020',
    '{"entrega":{"tipo":"retirada"},"pagamento":{"forma":"cartao","cartao_tipo":"credito","levar_maquininha":true}}'))$$) IS NULL
  AND teste.recusa_do_pedido($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_revisao(
    '[{"produto_id":101,"qtd":1}]', '51999940021',
    '{"pagamento":{"forma":"cartao","cartao_tipo":"debito","levar_maquininha":true}}'))$$) IS NULL,
  '14. retirada e entrega no cartão com levar maquininha entram');
RESET ROLE;
SELECT teste.conferir((SELECT NOT p.levar_maquininha AND pe.note = 'RETIRADA NO LOCAL · Cartão de crédito'
                         FROM public.delivery_pedidos p JOIN public.pending pe ON pe.id = p.pending_id
                        WHERE p.cliente_telefone = '51999940020'),
  '14. na retirada a maquininha fica de fora do pedido e da comanda');
SELECT teste.conferir((SELECT p.levar_maquininha AND pe.note = 'DELIVERY · Cartão de débito (levar maquininha)'
                         FROM public.delivery_pedidos p JOIN public.pending pe ON pe.id = p.pending_id
                        WHERE p.cliente_telefone = '51999940021'),
  '14. na entrega a maquininha continua indo na comanda');
ROLLBACK;
