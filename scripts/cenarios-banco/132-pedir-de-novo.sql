-- Cenários da 20270303 (rodada 232): pedir de novo, em Meus pedidos.
--
-- meus_pedidos_delivery passa a devolver, por item, o que falta para refazer a
-- sacola (produto_id, combo_id, complementos, escolhas e obs), só para o mesmo
-- aparelho que já via o pedido. Aqui se prova o formato novo, que o formato
-- antigo continua dentro dele, que nada mais sai, que os pedidos de antes da
-- 20270207 (escolhas em formato antigo) voltam normalizados ou marcados como
-- ilegíveis, e o ciclo inteiro: o que a função devolve, mandado de volta,
-- vira o mesmo pedido no preço de hoje, inclusive depois de o dono salvar o
-- produto e o combo, o que dá outro id às opções de lista. Por fim, o teto de
-- escolhas detalhadas por pedido, com o pior caso que cabe no banco.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

-- O pedido como a vitrine manda, com o aparelho.
CREATE OR REPLACE FUNCTION teste.pedido_132(p_itens jsonb, p_telefone text, p_aparelho text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object(
    'dispositivo_id', p_aparelho,
    'cliente',   jsonb_build_object('nome', 'Bia 132', 'telefone', p_telefone),
    'entrega',   jsonb_build_object('tipo', 'entrega', 'bairro', 'Centro', 'endereco', 'Rua X, 10',
                                    'cidade', 'Porto Alegre', 'complemento', 'Apto 132'),
    'pagamento', jsonb_build_object('forma', 'pix'),
    'itens',     p_itens
  );
$$;

-- O item como a vitrine o monta de volta a partir de Meus pedidos.
CREATE OR REPLACE FUNCTION teste.itens_de_volta_132(p_pedido jsonb) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_agg(jsonb_build_object('produto_id', i -> 'produto_id', 'combo_id', i -> 'combo_id', 'qtd', i -> 'qtd',
                                      'complementos', i -> 'complementos', 'obs', i -> 'obs'))
    FROM jsonb_array_elements(p_pedido -> 'itens') i;
$$;

-- As chaves de um objeto, em ordem alfabética.
CREATE OR REPLACE FUNCTION teste.chaves_132(p_objeto jsonb) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(k, ',' ORDER BY k) FROM jsonb_object_keys(p_objeto) k;
$$;

-- As opções do cardápio de hoje, cada uma com o produto ou combo dela.
CREATE OR REPLACE FUNCTION teste.opcoes_132(p_cardapio jsonb)
RETURNS TABLE (dono text, grupo text, id text, nome text) LANGUAGE sql AS $$
  SELECT COALESCE(p ->> 'produto_id', p ->> 'combo_id'), g ->> 'nome', o ->> 'id', o ->> 'nome'
    FROM jsonb_array_elements((p_cardapio -> 'produtos') || (p_cardapio -> 'combos')) p,
         jsonb_array_elements(p -> 'grupos') g, jsonb_array_elements(g -> 'itens') o;
$$;

-- O item como a vitrine o monta quando o id não existe mais: a opção de hoje cuja
-- pergunta e cujo nome estão no texto das escolhas do pedido (escolhasPeloNome.js).
CREATE OR REPLACE FUNCTION teste.itens_pelo_nome_132(p_pedido jsonb, p_cardapio jsonb) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_agg(i || jsonb_build_object('complementos', (
           SELECT jsonb_agg(jsonb_build_object('id', o.id, 'qtd', COALESCE((
                    SELECT e -> 'qtd' FROM jsonb_array_elements(i -> 'complementos') e WHERE e ->> 'id' = o.id), '1'::jsonb)))
             FROM teste.opcoes_132(p_cardapio) o
            WHERE o.dono = COALESCE(i ->> 'produto_id', i ->> 'combo_id')
              AND (EXISTS (SELECT 1 FROM jsonb_array_elements(i -> 'complementos') e WHERE e ->> 'id' = o.id)
                   OR position(o.grupo || ': ' || o.nome in i ->> 'escolhas') > 0))))
    FROM jsonb_array_elements(p_pedido -> 'itens') i;
$$;

-- As lojas A e B recebendo pedidos. Na A: Hambúrguer A (101) com Adicionais
-- (Bacon 4, Cheddar 3), Pizza 132 (13201) com Sabores pela categoria, e o
-- Combo 132, que pede uma bebida da lista.
CREATE OR REPLACE FUNCTION teste.loja_132() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'ativo', current_date + 20, 3),
         ('bbbbbbbb-0000-0000-0000-000000000002', 'ativo', current_date + 20, 3)
  ON CONFLICT (tenant_id) DO UPDATE SET status = 'ativo', data_vencimento = current_date + 20, isento_ate = NULL;
  INSERT INTO public.config_delivery (tenant_id, aberto, horario, pedido_minimo, faixas_taxa, permite_retirada, endereco_origem)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', true, '{}'::jsonb, 0,
          '[{"tipo":"bairro","bairro":"Centro","taxa":4}]'::jsonb, true, 'Rua da Loja A, 1'),
         ('bbbbbbbb-0000-0000-0000-000000000002', true, '{}'::jsonb, 0,
          '[{"tipo":"bairro","bairro":"Centro","taxa":4}]'::jsonb, true, 'Rua da Loja B, 2')
  ON CONFLICT (tenant_id) DO UPDATE SET aberto = true, horario = '{}'::jsonb, pedido_minimo = 0,
    faixas_taxa = excluded.faixas_taxa, permite_retirada = true, endereco_origem = excluded.endereco_origem,
    origem_lat = NULL, origem_lng = NULL;
  INSERT INTO public.products (id, name, price, category, tenant_id) VALUES
    (13201, 'Pizza 132',      40, 'Pizzas',      'aaaaaaaa-0000-0000-0000-000000000001'),
    (13202, 'Calabresa 132',  40, 'Sabores 132', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (13203, 'Portuguesa 132', 50, 'Sabores 132', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (13204, 'Suco 132',        9, 'Bebidas 132', 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000001', 101, true),
    ('aaaaaaaa-0000-0000-0000-000000000001', 102, true),
    ('aaaaaaaa-0000-0000-0000-000000000001', 13201, true),
    ('aaaaaaaa-0000-0000-0000-000000000001', 13204, true),
    ('bbbbbbbb-0000-0000-0000-000000000002', 201, true);
  INSERT INTO public.grupos_complemento (id, tenant_id, produto_id, nome, min_escolhas, max_escolhas) VALUES
    ('a1320000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 101, 'Adicionais', 0, 0);
  INSERT INTO public.complementos (id, tenant_id, grupo_id, nome, preco) VALUES
    ('a1321000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1320000-0000-0000-0000-000000000001', 'Bacon', 4),
    ('a1321000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1320000-0000-0000-0000-000000000001', 'Cheddar', 3);
  INSERT INTO public.produto_grupos (tenant_id, produto_id, grupo_id) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000001', 101, 'a1320000-0000-0000-0000-000000000001');
  INSERT INTO public.combos (id, nome, item_principal_id, preco_total, ativo, tenant_id) VALUES
    ('a1322000-0000-0000-0000-000000000001', 'Combo 132', 101, 36, true, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.grupos_escolha (id, produto_id, combo_id, nome, minimo, maximo, origem, categoria, regra_preco, ordem, tenant_id) VALUES
    ('a1323000-0000-0000-0000-000000000001', 13201, NULL, 'Sabores', 1, 2, 'categoria', 'Sabores 132', 'maior', 1, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('a1323000-0000-0000-0000-000000000002', NULL, 'a1322000-0000-0000-0000-000000000001', 'Bebida', 1, 1, 'lista', NULL, 'soma', 1, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.grupo_escolha_itens (id, grupo_id, produto_id, preco_customizado, ativo, tenant_id) VALUES
    ('a1324000-0000-0000-0000-000000000001', 'a1323000-0000-0000-0000-000000000002', 102, 0, true, 'aaaaaaaa-0000-0000-0000-000000000001');
$$;

-- ── 1. O pedido de hoje volta com o que falta para refazer a sacola ─
BEGIN;
SELECT teste.loja_132();
CREATE TEMP TABLE r_132 (etapa text, v jsonb);
GRANT ALL ON r_132 TO anon, authenticated;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SET LOCAL ROLE anon;
INSERT INTO r_132 SELECT 'criado', public.criar_pedido_delivery('loja-a', teste.pedido_132(
  '[{"produto_id": 101, "qtd": 2, "obs": "  sem cebola ", "complementos": [{"id": "a1321000-0000-0000-0000-000000000001", "qtd": 2}, "A1321000-0000-0000-0000-000000000002"]},
    {"combo_id": "a1322000-0000-0000-0000-000000000001", "produto_id": null, "qtd": 1, "complementos": ["a1324000-0000-0000-0000-000000000001"]},
    {"produto_id": 13201, "qtd": 1, "complementos": ["cat:13202", "cat:013203"]}]',
  '51999320001', 'cccccccc-0132-4132-8132-000000000001'));
INSERT INTO r_132 SELECT 'meus', public.meus_pedidos_delivery('loja-a', 'cccccccc-0132-4132-8132-000000000001');
SELECT teste.conferir((SELECT v #> '{0,itens,1}' = '{"nome": "Hambúrguer A", "qtd": 2, "produto_id": 101, "combo_id": null, "obs": "sem cebola",
    "escolhas": "2x Bacon, Cheddar",
    "complementos": [{"id": "a1321000-0000-0000-0000-000000000001", "qtd": 2}, {"id": "a1321000-0000-0000-0000-000000000002", "qtd": 1}]}'::jsonb
    FROM r_132 WHERE etapa = 'meus'),
  '1. o produto volta com o id, as escolhas com quantidade, o texto delas e a observação do cliente');
SELECT teste.conferir((SELECT v #> '{0,itens,0}' = '{"nome": "Combo 132", "qtd": 1, "produto_id": null, "combo_id": "a1322000-0000-0000-0000-000000000001", "obs": null,
    "escolhas": "Bebida: Refrigerante A", "complementos": [{"id": "a1324000-0000-0000-0000-000000000001", "qtd": 1}]}'::jsonb
    FROM r_132 WHERE etapa = 'meus'),
  '1. o combo volta com o id do combo e a escolha dele');
SELECT teste.conferir((SELECT v #> '{0,itens,2,complementos}' = '[{"id": "cat:13202", "qtd": 1}, {"id": "cat:13203", "qtd": 1}]'::jsonb
    FROM r_132 WHERE etapa = 'meus'),
  '1. a opção de categoria volta na forma única, a mesma que o cardápio oferece');
SELECT teste.conferir((SELECT teste.chaves_132(v -> 0) = 'created_at,endereco,itens,numero,status,taxa_entrega,tipo_entrega,total'
                          AND (SELECT bool_and(teste.chaves_132(i) = 'combo_id,complementos,escolhas,nome,obs,produto_id,qtd')
                                 FROM jsonb_array_elements(v #> '{0,itens}') i)
                         FROM r_132 WHERE etapa = 'meus'),
  '1. as chaves de antes continuam (a página aberta antes da mudança lê igual) e no pedido não entra nenhuma nova');
RESET ROLE;
SELECT teste.conferir((SELECT v::text NOT LIKE '%51999320001%' AND v::text NOT LIKE '%Bia 132%' AND v::text NOT LIKE '%Apto 132%'
                          AND v::text NOT LIKE '%cccccccc-0132%'
                          AND NOT EXISTS (SELECT 1 FROM public.delivery_pedidos d
                                           WHERE d.cliente_telefone = '51999320001'
                                             AND (v::text LIKE '%' || d.id::text || '%' OR v::text LIKE '%' || d.dispositivo_hash || '%'))
                          AND NOT EXISTS (SELECT 1 FROM public.delivery_pedido_itens i JOIN public.delivery_pedidos d ON d.id = i.pedido_id
                                           WHERE d.cliente_telefone = '51999320001' AND v::text LIKE '%' || i.id::text || '%')
                         FROM r_132 WHERE etapa = 'meus'),
  '1. não saem telefone, nome, complemento do endereço, aparelho, id do pedido nem id do item');
ROLLBACK;

-- ── 2. Só o mesmo aparelho, na mesma loja ──────────────────────────
BEGIN;
SELECT teste.loja_132();
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SET LOCAL ROLE anon;
SELECT public.criar_pedido_delivery('loja-a', teste.pedido_132('[{"produto_id": 101, "qtd": 1, "obs": "segredo da Bia"}]',
  '51999320002', 'cccccccc-0132-4132-8132-000000000002')) IS NOT NULL;
SELECT public.criar_pedido_delivery('loja-b', teste.pedido_132('[{"produto_id": 201, "qtd": 1, "obs": "na loja B"}]',
  '51999320002', 'cccccccc-0132-4132-8132-000000000002')) IS NOT NULL;
SELECT teste.conferir(public.meus_pedidos_delivery('loja-a', 'cccccccc-0132-4132-8132-000000000003') = '[]'::jsonb
                      AND public.meus_pedidos_delivery('loja-a', NULL) = '[]'::jsonb
                      AND public.meus_pedidos_delivery('loja-que-nao-existe', 'cccccccc-0132-4132-8132-000000000002') = '[]'::jsonb,
  '2. outro aparelho, aparelho vazio e loja que não existe recebem a lista vazia');
SELECT teste.conferir(jsonb_array_length(public.meus_pedidos_delivery('loja-a', 'cccccccc-0132-4132-8132-000000000002')) = 1
                      AND public.meus_pedidos_delivery('loja-a', 'cccccccc-0132-4132-8132-000000000002') #>> '{0,itens,0,obs}' = 'segredo da Bia'
                      AND jsonb_array_length(public.meus_pedidos_delivery('loja-b', 'cccccccc-0132-4132-8132-000000000002')) = 1
                      AND public.meus_pedidos_delivery('loja-b', 'cccccccc-0132-4132-8132-000000000002') #>> '{0,itens,0,obs}' = 'na loja B',
  '2. o mesmo aparelho vê em cada loja só o pedido daquela loja');
RESET ROLE;
SELECT teste.conferir(has_function_privilege('anon', 'public.meus_pedidos_delivery(text, uuid)', 'EXECUTE')
                      AND has_function_privilege('authenticated', 'public.meus_pedidos_delivery(text, uuid)', 'EXECUTE')
                      AND NOT EXISTS (SELECT 1 FROM pg_proc p, aclexplode(p.proacl) a
                                       WHERE p.oid = 'public.meus_pedidos_delivery(text, uuid)'::regprocedure AND a.grantee = 0)
                      AND (SELECT count(*) = 1 FROM pg_proc WHERE proname = 'meus_pedidos_delivery' AND pronamespace = 'public'::regnamespace)
                      AND (SELECT prosecdef AND provolatile = 's' AND proconfig = ARRAY['search_path=public']
                             FROM pg_proc WHERE oid = 'public.meus_pedidos_delivery(text, uuid)'::regprocedure),
  '2. a assinatura, as permissões e o modo da função continuam os mesmos, sem PUBLIC');
ROLLBACK;

-- ── 3. Pedidos de antes da 20270207, escolhas em formato antigo ────
-- As linhas são gravadas sem os gatilhos, como estavam antes deles.
BEGIN;
SELECT teste.loja_132();
SET LOCAL session_replication_role = replica;
INSERT INTO public.delivery_pedidos (id, tenant_id, numero, cliente_nome, cliente_telefone, endereco, subtotal, total, forma_pagamento, dispositivo_hash)
VALUES ('a1325000-0000-0000-0000-000000000001', :A, 'T132', 'Cliente', '51999320003', 'Rua 1', 10, 10, 'pix',
        public.delivery_dispositivo_hash('cccccccc-0132-4132-8132-000000000004', :A));
INSERT INTO public.delivery_pedido_itens (tenant_id, pedido_id, produto_id, nome, qtd, preco_unit, complementos, obs) VALUES
  (:A, 'a1325000-0000-0000-0000-000000000001', 101, '01 ids soltos', 1, 10,
   '["A1321000-0000-0000-0000-000000000001", "a1321000-0000-0000-0000-000000000001", "cat:0013202", {"id": "cat:13202", "qtd": "2"}]', NULL),
  (:A, 'a1325000-0000-0000-0000-000000000001', 101, '02 sem escolhas', 1, 10, 'null', NULL),
  (:A, 'a1325000-0000-0000-0000-000000000001', 101, '03 lista vazia', 1, 10, '[]', NULL),
  (:A, 'a1325000-0000-0000-0000-000000000001', 101, '04 texto', 1, 10, '"bacon"', NULL),
  (:A, 'a1325000-0000-0000-0000-000000000001', 101, '05 objeto', 1, 10, '{"id": "a1321000-0000-0000-0000-000000000001"}', NULL),
  (:A, 'a1325000-0000-0000-0000-000000000001', 101, '06 chave extra', 1, 10,
   jsonb_build_array(jsonb_build_object('id', 'a1321000-0000-0000-0000-000000000001', 'nome', repeat('L', 100000))), NULL),
  (:A, 'a1325000-0000-0000-0000-000000000001', 101, '07 lista gigante', 1, 10,
   (SELECT jsonb_agg('cat:13202'::text) FROM generate_series(1, 101)), NULL),
  (:A, 'a1325000-0000-0000-0000-000000000001', 101, '08 id que não é id', 1, 10, '["a1321000-0000-0000-0000-000000000001", 7]', NULL),
  (:A, 'a1325000-0000-0000-0000-000000000001', NULL, '09 produto apagado', 3, 10, '[]', NULL),
  (:A, 'a1325000-0000-0000-0000-000000000001', 101, '10 observação enorme', 1, 10, '[]', repeat('Z', 100000)),
  (:A, 'a1325000-0000-0000-0000-000000000001', 101, '11 quantidade que não é número', 1, 10,
   '["cat:13202", {"id": "cat:13203", "qtd": "dois"}]', NULL),
  (:A, 'a1325000-0000-0000-0000-000000000001', 101, '12 entrada nula', 1, 10, '["cat:13202", null]', NULL),
  (:A, 'a1325000-0000-0000-0000-000000000001', 101, '13 lista dentro da lista', 1, 10, '[["cat:13202"]]', NULL),
  (:A, 'a1325000-0000-0000-0000-000000000001', 101, '14 objeto sem id', 1, 10, '[{"qtd": 1}]', NULL),
  (:A, 'a1325000-0000-0000-0000-000000000001', 101, '15 chave extra em id repetido', 1, 10,
   '["cat:13202", {"id": "cat:13202", "qtd": 1, "nome": "x"}]', NULL),
  (:A, 'a1325000-0000-0000-0000-000000000001', 101, '16 quantidade zero e ausente', 1, 10,
   '[{"id": "cat:13202", "qtd": 0}, {"id": "cat:13203"}]', NULL);
SET LOCAL session_replication_role = origin;
CREATE TEMP TABLE r_132 (v jsonb);
GRANT ALL ON r_132 TO anon;
SET LOCAL ROLE anon;
INSERT INTO r_132 SELECT public.meus_pedidos_delivery('loja-a', 'cccccccc-0132-4132-8132-000000000004');
RESET ROLE;
SELECT teste.conferir((SELECT v #> '{0,itens,0,complementos}' = '[{"id": "a1321000-0000-0000-0000-000000000001", "qtd": 2}, {"id": "cat:13202", "qtd": 3}]'::jsonb FROM r_132),
  '3. id solto, id em maiúsculas, zero à esquerda e id repetido viram uma entrada por opção, com a quantidade somada');
SELECT teste.conferir((SELECT v #> '{0,itens,1,complementos}' = '[]'::jsonb AND v #> '{0,itens,2,complementos}' = '[]'::jsonb FROM r_132),
  '3. item antigo sem escolhas volta com a lista vazia');
SELECT teste.conferir((SELECT bool_and(v #> ARRAY['0', 'itens', n::text, 'complementos'] = 'null'::jsonb) FROM r_132, generate_series(3, 7) n),
  '3. escolha que não dá para ler (texto, objeto, chave extra, lista gigante, número) volta nula, e não meio lida');
SELECT teste.conferir((SELECT bool_and(v #> ARRAY['0', 'itens', n::text, 'complementos'] = 'null'::jsonb) FROM r_132, generate_series(10, 14) n),
  '3. uma entrada ruim (quantidade que não é número, nula, lista, objeto sem id, chave extra em id repetido) anula a lista inteira');
SELECT teste.conferir((SELECT v #> '{0,itens,15,complementos}' = '[{"id": "cat:13202", "qtd": 1}, {"id": "cat:13203", "qtd": 1}]'::jsonb FROM r_132),
  '3. quantidade zero ou ausente vale uma porção, como na hora de cobrar');
SELECT teste.conferir((SELECT v #> '{0,itens,8,produto_id}' = 'null'::jsonb AND v #>> '{0,itens,8,nome}' = '09 produto apagado'
                          AND (v #>> '{0,itens,8,qtd}')::int = 3 FROM r_132),
  '3. produto apagado volta sem id e com o nome, para o aviso dizer qual é');
SELECT teste.conferir((SELECT char_length(v #>> '{0,itens,9,obs}') = 400 AND length(v::text) < 6000 FROM r_132),
  '3. texto antigo sem teto não volta inteiro: a observação vai até os 400 que o pedido aceita');
ROLLBACK;

-- ── 4. O ciclo inteiro: o que volta, mandado de novo, é o mesmo pedido ─
BEGIN;
SELECT teste.loja_132();
CREATE TEMP TABLE r_132 (etapa text, v jsonb);
GRANT ALL ON r_132 TO anon, authenticated;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SET LOCAL ROLE anon;
INSERT INTO r_132 SELECT 'primeiro', public.criar_pedido_delivery('loja-a', teste.pedido_132(
  '[{"produto_id": 101, "qtd": 2, "obs": "sem cebola", "complementos": [{"id": "a1321000-0000-0000-0000-000000000001", "qtd": 2}]},
    {"combo_id": "a1322000-0000-0000-0000-000000000001", "qtd": 1, "complementos": ["a1324000-0000-0000-0000-000000000001"]},
    {"produto_id": 13201, "qtd": 1, "complementos": ["cat:13202", "cat:13203"]}]',
  '51999320005', 'cccccccc-0132-4132-8132-000000000005'));
RESET ROLE;
-- O dono muda o preço do hambúrguer e do bacon depois do primeiro pedido.
UPDATE public.products SET price = 35 WHERE id = 101;
UPDATE public.complementos SET preco = 5 WHERE id = 'a1321000-0000-0000-0000-000000000001';
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SET LOCAL ROLE anon;
INSERT INTO r_132 SELECT 'de novo', public.criar_pedido_delivery('loja-a', teste.pedido_132(
  teste.itens_de_volta_132(public.meus_pedidos_delivery('loja-a', 'cccccccc-0132-4132-8132-000000000005') -> 0),
  '51999320006', 'cccccccc-0132-4132-8132-000000000005'));
RESET ROLE;
SELECT teste.conferir((SELECT (v ->> 'total')::numeric = 206 FROM r_132 WHERE etapa = 'primeiro')
                      AND (SELECT (v ->> 'total')::numeric = 220 FROM r_132 WHERE etapa = 'de novo'),
  '4. o pedido refeito é cobrado no preço de hoje (76 + 36 + 90 + 4 vira 90 + 36 + 90 + 4)');
SELECT teste.conferir((SELECT count(*) = 3 FROM (
    SELECT i.produto_id, i.combo_id, i.nome, i.qtd, i.complementos, i.escolhas_texto, i.obs
      FROM public.delivery_pedido_itens i JOIN public.delivery_pedidos d ON d.id = i.pedido_id WHERE d.cliente_telefone = '51999320005'
    INTERSECT
    SELECT i.produto_id, i.combo_id, i.nome, i.qtd, i.complementos, i.escolhas_texto, i.obs
      FROM public.delivery_pedido_itens i JOIN public.delivery_pedidos d ON d.id = i.pedido_id WHERE d.cliente_telefone = '51999320006') x),
  '4. os três itens refeitos são os mesmos: produto ou combo, quantidade, escolhas e observação');
ROLLBACK;

-- ── 5. O dono salvou de novo: as opções de lista ganham outro id ───
-- O app apaga os grupos do produto e do combo e grava de novo a cada salvar
-- (salvarGrupos), mesmo quando só o preço mudou. O pedido guarda o id velho; o
-- que liga os dois é o nome da pergunta e o da opção, no texto das escolhas.
BEGIN;
SELECT teste.loja_132();
INSERT INTO public.products (id, name, price, category, tenant_id) VALUES
  (13205, 'Ao ponto',    0, 'Pontos 132', :A),
  (13206, 'Bem passada', 0, 'Pontos 132', :A);
INSERT INTO public.grupos_escolha (id, produto_id, combo_id, nome, minimo, maximo, origem, categoria, regra_preco, ordem, tenant_id) VALUES
  ('a1323000-0000-0000-0000-000000000003', 101, NULL, 'Ponto da carne', 1, 1, 'lista', NULL, 'soma', 0, :A);
INSERT INTO public.grupo_escolha_itens (id, grupo_id, produto_id, preco_customizado, ativo, ordem, tenant_id) VALUES
  ('a1324000-0000-0000-0000-000000000002', 'a1323000-0000-0000-0000-000000000003', 13205, NULL, true, 0, :A),
  ('a1324000-0000-0000-0000-000000000003', 'a1323000-0000-0000-0000-000000000003', 13206, NULL, true, 1, :A);
CREATE TEMP TABLE r_132 (etapa text, v jsonb);
GRANT ALL ON r_132 TO anon, authenticated;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SET LOCAL ROLE anon;
INSERT INTO r_132 SELECT 'primeiro', public.criar_pedido_delivery('loja-a', teste.pedido_132(
  '[{"produto_id": 101, "qtd": 1, "complementos": ["a1321000-0000-0000-0000-000000000001", "a1324000-0000-0000-0000-000000000002"]},
    {"combo_id": "a1322000-0000-0000-0000-000000000001", "qtd": 1, "complementos": ["a1324000-0000-0000-0000-000000000001"]}]',
  '51999320007', 'cccccccc-0132-4132-8132-000000000007'));
RESET ROLE;
-- O dono salva o hambúrguer e o combo com o preço novo, e a bebida passa a somar 2.
UPDATE public.products SET price = 35 WHERE id = 101;
UPDATE public.combos SET preco_total = 40 WHERE id = 'a1322000-0000-0000-0000-000000000001';
DELETE FROM public.grupos_escolha WHERE produto_id = 101;
DELETE FROM public.grupos_escolha WHERE combo_id = 'a1322000-0000-0000-0000-000000000001';
WITH g AS (
  INSERT INTO public.grupos_escolha (produto_id, combo_id, nome, minimo, maximo, origem, regra_preco, ordem, tenant_id) VALUES
    (101, NULL, 'Ponto da carne', 1, 1, 'lista', 'soma', 0, :A),
    (NULL, 'a1322000-0000-0000-0000-000000000001', 'Bebida', 1, 1, 'lista', 'soma', 0, :A)
  RETURNING id, nome)
INSERT INTO public.grupo_escolha_itens (grupo_id, produto_id, preco_customizado, ativo, ordem, tenant_id)
SELECT g.id, o.produto_id, o.preco, true, o.ordem, :A
  FROM g JOIN (VALUES ('Ponto da carne', 13205, NULL::numeric, 0), ('Ponto da carne', 13206, NULL, 1), ('Bebida', 102, 2, 0)) o(grupo, produto_id, preco, ordem)
    ON o.grupo = g.nome;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SET LOCAL ROLE anon;
INSERT INTO r_132 SELECT 'meus', public.meus_pedidos_delivery('loja-a', 'cccccccc-0132-4132-8132-000000000007') -> 0;
INSERT INTO r_132 SELECT 'cardapio', public.cardapio_publico('loja-a');
SELECT teste.conferir((SELECT count(*) = 2 AND bool_and(NOT EXISTS (
      SELECT 1 FROM r_132 c, teste.opcoes_132(c.v) o WHERE c.etapa = 'cardapio' AND o.id = e ->> 'id'))
    FROM r_132 r, jsonb_array_elements(r.v -> 'itens') i, jsonb_array_elements(i -> 'complementos') e
    WHERE r.etapa = 'meus' AND e ->> 'id' LIKE 'a1324000-%'),
  '5. salvar de novo troca o id das opções de lista: o que o pedido guardou não está mais no cardápio');
SELECT teste.conferir((SELECT v #>> '{itens,0,escolhas}' = 'Bebida: Refrigerante A' AND v #>> '{itens,1,escolhas}' = 'Bacon, Ponto da carne: Ao ponto'
    FROM r_132 WHERE etapa = 'meus')
  AND (SELECT count(*) = 2 FROM r_132 c, teste.opcoes_132(c.v) o
        WHERE c.etapa = 'cardapio' AND (o.grupo, o.nome) IN (('Bebida', 'Refrigerante A'), ('Ponto da carne', 'Ao ponto'))),
  '5. o texto das escolhas traz a pergunta e a opção com o mesmo nome que o cardápio de hoje, uma vez cada');
INSERT INTO r_132 SELECT 'de novo', public.criar_pedido_delivery('loja-a', teste.pedido_132(
  (SELECT teste.itens_pelo_nome_132(m.v, c.v) FROM r_132 m, r_132 c WHERE m.etapa = 'meus' AND c.etapa = 'cardapio'),
  '51999320008', 'cccccccc-0132-4132-8132-000000000007'));
RESET ROLE;
SELECT teste.conferir((SELECT (v ->> 'total')::numeric = 74 FROM r_132 WHERE etapa = 'primeiro')
                      AND (SELECT (v ->> 'total')::numeric = 85 FROM r_132 WHERE etapa = 'de novo'),
  '5. achadas pelo nome, as mesmas escolhas viram o mesmo pedido no preço de hoje (34 + 36 + 4 vira 39 + 42 + 4)');
SELECT teste.conferir((SELECT count(*) = 2 FROM (
    SELECT i.produto_id, i.combo_id, i.nome, i.qtd, i.escolhas_texto
      FROM public.delivery_pedido_itens i JOIN public.delivery_pedidos d ON d.id = i.pedido_id WHERE d.cliente_telefone = '51999320007'
    INTERSECT
    SELECT i.produto_id, i.combo_id, i.nome, i.qtd, i.escolhas_texto
      FROM public.delivery_pedido_itens i JOIN public.delivery_pedidos d ON d.id = i.pedido_id WHERE d.cliente_telefone = '51999320008') x),
  '5. o que a cozinha lê é igual nos dois pedidos');
ROLLBACK;

-- ── 6. O teto de escolhas detalhadas por pedido ────────────────────
-- A função é pública e não tem freio. Cada pedido devolve até 200 escolhas,
-- começando pelos itens que têm menos; o item que passa do teto volta sem a
-- lista E sem o texto dela, inteiro ou nada, e a página pede para conferir.
BEGIN;
SELECT teste.loja_132();
SET LOCAL session_replication_role = replica;
-- n escolhas diferentes, na forma que a criar_pedido_delivery grava.
CREATE FUNCTION pg_temp.escolhas_132(n integer) RETURNS jsonb LANGUAGE sql AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', 'cat:' || e, 'qtd', 1)), '[]'::jsonb) FROM generate_series(1, n) e;
$$;
INSERT INTO public.delivery_pedidos (id, tenant_id, numero, cliente_nome, cliente_telefone, endereco, subtotal, total, forma_pagamento, dispositivo_hash, created_at)
SELECT ('a1326000-0000-0000-0000-00000000000' || n)::uuid, :A, 'T132-' || n, 'Cliente', '51999320010', 'Rua 1', 10, 10, 'pix',
       public.delivery_dispositivo_hash('cccccccc-0132-4132-8132-000000000010', :A), now() - make_interval(mins => n)
  FROM generate_series(1, 2) n;
-- O primeiro pedido passa do teto (90 + 90 + 20 + 1); o segundo fecha nele.
INSERT INTO public.delivery_pedido_itens (id, tenant_id, pedido_id, produto_id, nome, qtd, preco_unit, complementos, escolhas_texto, obs)
SELECT ('a1326100-0000-0000-0000-0000000000' || left(i.nome, 2))::uuid, :A, i.pedido::uuid, 101, i.nome, 1, 10,
       pg_temp.escolhas_132(i.n), CASE WHEN i.n > 0 THEN 'texto ' || i.nome END, 'obs ' || i.nome
  FROM (VALUES
    ('a1326000-0000-0000-0000-000000000001', '01 grande', 90),
    ('a1326000-0000-0000-0000-000000000001', '02 grande também', 90),
    ('a1326000-0000-0000-0000-000000000001', '03 sem escolhas', 0),
    ('a1326000-0000-0000-0000-000000000001', '04 média', 20),
    ('a1326000-0000-0000-0000-000000000001', '05 lista acima de 100', 101),
    ('a1326000-0000-0000-0000-000000000001', '06 pequena', 1),
    ('a1326000-0000-0000-0000-000000000002', '07 cem', 100),
    ('a1326000-0000-0000-0000-000000000002', '08 mais cem', 100)) i(pedido, nome, n);
SET LOCAL session_replication_role = origin;
CREATE TEMP TABLE r_132 (etapa text, v jsonb);
GRANT ALL ON r_132 TO anon;
SET LOCAL ROLE anon;
INSERT INTO r_132 SELECT 'teto', public.meus_pedidos_delivery('loja-a', 'cccccccc-0132-4132-8132-000000000010');
SELECT teste.conferir((SELECT string_agg(left(i ->> 'nome', 2) || '=' || COALESCE(jsonb_array_length(NULLIF(i -> 'complementos', 'null'::jsonb))::text, 'nulo'), ' ' ORDER BY i ->> 'nome')
                                = '01=90 02=nulo 03=0 04=20 05=nulo 06=1'
                         FROM r_132, jsonb_array_elements(v #> '{0,itens}') i WHERE etapa = 'teto'),
  '6. do pedido com 201 escolhas só o último item grande volta sem a lista, inteiro; a lista acima de 100, que nem é aberta, não gasta o teto');
SELECT teste.conferir((SELECT v #> '{0,itens,1}' = '{"nome": "02 grande também", "qtd": 1, "produto_id": 101, "combo_id": null, "complementos": null, "escolhas": null, "obs": "obs 02 grande também"}'::jsonb
                          AND v #>> '{0,itens,0,escolhas}' = 'texto 01 grande' AND v #>> '{0,itens,2,obs}' = 'obs 03 sem escolhas'
                         FROM r_132 WHERE etapa = 'teto'),
  '6. o item que passa do teto perde a lista e o texto, e continua com o produto, a quantidade e a observação');
SELECT teste.conferir((SELECT jsonb_array_length(v #> '{1,itens,0,complementos}') = 100 AND jsonb_array_length(v #> '{1,itens,1,complementos}') = 100
                         FROM r_132 WHERE etapa = 'teto'),
  '6. o teto é de cada pedido, e 200 escolhas exatas cabem nele');
RESET ROLE;

-- O pior caso que cabe no banco: 20 pedidos de 100 linhas, cada uma com 100
-- escolhas e 400 caracteres de observação. Medido em 2026-12-22, mediana de 7
-- leituras com a máquina ocupada: sem o teto por pedido, 4,4 s e 17 MB; com ele,
-- 0,2 s e 1,4 MB. Com 30 escolhas por linha e sem observação: 1,3 s e 4,9 MB
-- viram 0,09 s e 0,5 MB. Aqui se cobra o tamanho, que não depende da máquina.
SET LOCAL session_replication_role = replica;
INSERT INTO public.delivery_pedidos (id, tenant_id, numero, cliente_nome, cliente_telefone, endereco, subtotal, total, forma_pagamento, dispositivo_hash)
SELECT ('a1327000-0000-0000-0000-' || lpad(p::text, 12, '0'))::uuid, :A, 'P132-' || p, 'Cliente', '51999320011', 'Rua 1', 10, 10, 'pix',
       public.delivery_dispositivo_hash('cccccccc-0132-4132-8132-000000000011', :A)
  FROM generate_series(1, 20) p;
INSERT INTO public.delivery_pedido_itens (tenant_id, pedido_id, produto_id, nome, qtd, preco_unit, complementos, escolhas_texto, obs)
SELECT :A, ('a1327000-0000-0000-0000-' || lpad(p::text, 12, '0'))::uuid, 101, 'Item ' || i, 1, 10, c.lista, c.texto, repeat('o', 400)
  FROM generate_series(1, 20) p, generate_series(1, 100) i,
       (SELECT jsonb_agg(jsonb_build_object('id', 'a1321000-0000-0000-0000-' || lpad(e::text, 12, '0'), 'qtd', 1)) AS lista,
               string_agg('Maionese da casa ' || e, ', ') AS texto
          FROM generate_series(1, 100) e) c;
SET LOCAL session_replication_role = origin;
SET LOCAL ROLE anon;
INSERT INTO r_132 SELECT 'pior', public.meus_pedidos_delivery('loja-a', 'cccccccc-0132-4132-8132-000000000011');
SELECT teste.conferir((SELECT count(*) = 2000 AND count(*) FILTER (WHERE i -> 'complementos' <> 'null'::jsonb) = 40
                              AND sum(jsonb_array_length(COALESCE(NULLIF(i -> 'complementos', 'null'::jsonb), '[]'::jsonb))) = 4000
                              AND bool_and((i -> 'complementos' = 'null'::jsonb) = (i -> 'escolhas' = 'null'::jsonb))
                         FROM r_132, jsonb_array_elements(v) p, jsonb_array_elements(p -> 'itens') i WHERE etapa = 'pior'),
  '6. no pior caso saem 4.000 escolhas em vez de 200.000, e os 2.000 itens continuam na resposta');
SELECT teste.conferir((SELECT length(v::text) < 1500000 FROM r_132 WHERE etapa = 'pior'),
  '6. no pior caso a resposta fica abaixo de 1,5 MB');
RESET ROLE;
ROLLBACK;

DROP FUNCTION teste.itens_pelo_nome_132(jsonb, jsonb);
DROP FUNCTION teste.opcoes_132(jsonb);
DROP FUNCTION teste.pedido_132(jsonb, text, text);
DROP FUNCTION teste.itens_de_volta_132(jsonb);
DROP FUNCTION teste.chaves_132(jsonb);
DROP FUNCTION teste.loja_132();
