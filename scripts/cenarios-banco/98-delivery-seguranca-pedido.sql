-- Cenários da 20270207 (teste de intrusão defensivo de 2026-12-18, frente
-- BANCO, passo 1): os ataques ao pedido anônimo e ao painel, refeitos contra o
-- banco montado com todas as migrations. Cada ataque tem de ser recusado ou
-- limitado, e o pedido honesto tem de continuar passando.
--
-- O visitante da vitrine é o papel anon; o funcionário é o papel
-- authenticated com o JWT do cargo (teste.como), como o PostgREST faz.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa_97(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;

-- Quantas linhas o comando mexeu (0 quando a RLS esconde a linha).
CREATE OR REPLACE FUNCTION teste.linhas_97(p_sql text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  n integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

-- O pedido como a vitrine manda: entrega no Centro e Pix. `p_extra` troca
-- partes inteiras (entrega, pagamento) ou acrescenta o aparelho.
CREATE OR REPLACE FUNCTION teste.pedido_97(p_itens jsonb, p_telefone text, p_extra jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object(
    'cliente',   jsonb_build_object('nome', 'Bia', 'telefone', p_telefone),
    'entrega',   jsonb_build_object('tipo', 'entrega', 'bairro', 'Centro', 'endereco', 'Rua X, 10', 'cidade', 'Porto Alegre'),
    'pagamento', jsonb_build_object('forma', 'pix'),
    'itens',     p_itens
  ) || p_extra;
$$;

-- Um pedido de um Hambúrguer A chegando com estes cabeçalhos de rede, como o
-- PostgREST repassa. Devolve 'ACEITO' ou o recado da recusa.
CREATE OR REPLACE FUNCTION teste.pedido_de_97(p_cabecalho text, p_telefone text, p_dispositivo text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.headers', p_cabecalho, true);
  PERFORM public.criar_pedido_delivery('loja-a', teste.pedido_97('[{"produto_id": 101, "qtd": 1}]', p_telefone,
    CASE WHEN p_dispositivo IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('dispositivo_id', p_dispositivo) END));
  RETURN 'ACEITO';
EXCEPTION WHEN others THEN
  RETURN SQLERRM;
END $$;

GRANT EXECUTE ON FUNCTION teste.recusa_97(text), teste.linhas_97(text), teste.pedido_97(jsonb, text, jsonb),
  teste.pedido_de_97(text, text, text) TO anon, authenticated;

-- Se esta conexão segura a fila do freio da vitrine deste estabelecimento
-- (a trava por estabelecimento de delivery_rate_limit_check), ou a fila de
-- outro nome (p_nome 'delivery_avaliacao' é a da avaliação pública).
CREATE OR REPLACE FUNCTION teste.fila_do_freio_97(p_tenant uuid, p_nome text DEFAULT 'delivery_freio') RETURNS boolean LANGUAGE sql AS $$
  SELECT EXISTS (
    SELECT 1
      FROM pg_locks l, (SELECT hashtextextended(p_nome || ':' || p_tenant::text, 0) AS k) c
     WHERE l.locktype = 'advisory' AND l.pid = pg_backend_pid() AND l.granted AND l.mode = 'ExclusiveLock'
       AND l.database = (SELECT oid FROM pg_database WHERE datname = current_database())
       AND l.classid::bigint = (c.k >> 32) & 4294967295
       AND l.objid::bigint = c.k & 4294967295
       AND l.objsubid = 1);
$$;

-- As lojas A e B recebendo pedidos, com entrega no Centro e retirada. O
-- cardápio da A: Hambúrguer A (101) com Adicionais (Bacon 4, Cheddar 3),
-- Refrigerante A (102) e Pizza A (9701) com Sabores pela categoria (a mais
-- cara, de 1 a 2) e Borda por lista (Catupiry por 8, no máximo 1). A loja B
-- vende o Hambúrguer B (201).
CREATE OR REPLACE FUNCTION teste.loja_97() RETURNS void LANGUAGE sql AS $$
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
    (9701, 'Pizza A',      40, 'Pizzas',     'aaaaaaaa-0000-0000-0000-000000000001'),
    (9702, 'Calabresa A',  40, 'Sabores 97', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (9703, 'Portuguesa A', 50, 'Sabores 97', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (9704, 'Catupiry A',    0, 'Bordas 97',  'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000001', 101, true),
    ('aaaaaaaa-0000-0000-0000-000000000001', 102, true),
    ('aaaaaaaa-0000-0000-0000-000000000001', 9701, true),
    ('bbbbbbbb-0000-0000-0000-000000000002', 201, true);
  INSERT INTO public.grupos_complemento (id, tenant_id, produto_id, nome, min_escolhas, max_escolhas) VALUES
    ('a9700000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 101, 'Adicionais', 0, 0);
  INSERT INTO public.complementos (id, tenant_id, grupo_id, nome, preco) VALUES
    ('a9710000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'a9700000-0000-0000-0000-000000000001', 'Bacon', 4),
    ('a9710000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'a9700000-0000-0000-0000-000000000001', 'Cheddar', 3);
  INSERT INTO public.produto_grupos (tenant_id, produto_id, grupo_id) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000001', 101, 'a9700000-0000-0000-0000-000000000001');
  INSERT INTO public.grupos_escolha (id, produto_id, nome, minimo, maximo, origem, categoria, regra_preco, ordem, tenant_id) VALUES
    ('a9720000-0000-0000-0000-000000000001', 9701, 'Sabores', 1, 2, 'categoria', 'Sabores 97', 'maior', 1, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('a9720000-0000-0000-0000-000000000002', 9701, 'Borda',   0, 1, 'lista',     NULL,         'soma',  2, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.grupo_escolha_itens (id, grupo_id, produto_id, preco_customizado, ativo, tenant_id) VALUES
    ('a9730000-0000-0000-0000-000000000001', 'a9720000-0000-0000-0000-000000000002', 9704, 8, true, 'aaaaaaaa-0000-0000-0000-000000000001');
$$;

-- ── 1. Texto sem teto no pedido anônimo ────────────────────────────
-- Ataque do teste: cidade de megabytes e escolhas como texto, objeto ou
-- lista com chave extra eram gravados crus.
BEGIN;
SELECT teste.loja_97();
CREATE TEMP TABLE r_97 (etapa text, v jsonb);
GRANT ALL ON r_97 TO anon, authenticated;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa_97($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_97(
    '[{"produto_id": 101, "qtd": 1}]', '51999970001',
    jsonb_build_object('entrega', jsonb_build_object('tipo', 'entrega', 'bairro', 'Centro', 'endereco', 'Rua X, 10',
                                                     'cidade', repeat('Z', 1000000)))))$$)
  = '23514 A cidade está muito longa. Use até 120 caracteres.',
  '1. cidade de 1 MB é recusada, como o bairro');
SELECT teste.conferir(teste.recusa_97($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_97(
    jsonb_build_array(jsonb_build_object('produto_id', 101, 'qtd', 1, 'complementos', repeat('K', 1000000))), '51999970002'))$$)
  = 'P0001 Uma das escolhas de Hambúrguer A não está mais disponível. Revise o item na sacola.',
  '1. escolhas como texto de 1 MB são recusadas antes de gravar');
SELECT teste.conferir(teste.recusa_97($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_97(
    jsonb_build_array(jsonb_build_object('produto_id', 101, 'qtd', 1, 'complementos', jsonb_build_object('x', repeat('K', 1000000)))), '51999970003'))$$)
  = 'P0001 Uma das escolhas de Hambúrguer A não está mais disponível. Revise o item na sacola.',
  '1. escolhas como objeto são recusadas antes de gravar');
SELECT teste.conferir(teste.recusa_97($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_97(
    jsonb_build_array(jsonb_build_object('produto_id', 101, 'qtd', 1, 'complementos',
      (SELECT jsonb_agg(jsonb_build_object('id', 'a9710000-0000-0000-0000-000000000001', 'qtd', 1, 'lixo', repeat('L', 10000)))
         FROM generate_series(1, 100)))), '51999970004'))$$)
  = 'P0001 Uma das escolhas de Hambúrguer A não está mais disponível. Revise o item na sacola.',
  '1. escolha válida com uma chave extra de 10 KB é recusada');
SELECT teste.conferir(teste.recusa_97($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_97(
    '[{"produto_id": 101, "qtd": 1, "complementos": [null]}]', '51999970005'))$$) LIKE 'P0001 Uma das escolhas de Hambúrguer A%'
  AND teste.recusa_97($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_97(
    '[{"produto_id": 101, "qtd": 1, "complementos": [7]}]', '51999970006'))$$) LIKE 'P0001 Uma das escolhas de Hambúrguer A%',
  '1. entrada nula ou número solto na lista de escolhas é recusada');
-- O honesto: escolhas no formato antigo (id solto) e no novo ({id, qtd}), e a
-- cidade normal.
INSERT INTO r_97 SELECT 'honesto', public.criar_pedido_delivery('loja-a', teste.pedido_97(
  '[{"produto_id": 101, "qtd": 1, "complementos": [{"id": "a9710000-0000-0000-0000-000000000001", "qtd": 2}, "A9710000-0000-0000-0000-000000000002"]}]',
  '51999970007'));
RESET ROLE;
SELECT teste.conferir((SELECT (v ->> 'ok')::boolean AND (v ->> 'total')::numeric = 45 FROM r_97 WHERE etapa = 'honesto'),
  '1. o pedido honesto passa e é cobrado como antes (30 + 2 Bacon + Cheddar + taxa 4)');
SELECT teste.conferir((SELECT i.complementos = '[{"id": "a9710000-0000-0000-0000-000000000001", "qtd": 2}, {"id": "a9710000-0000-0000-0000-000000000002", "qtd": 1}]'::jsonb
                          AND i.escolhas_texto = '2x Bacon, Cheddar' AND p.cidade = 'Porto Alegre'
                         FROM public.delivery_pedido_itens i JOIN public.delivery_pedidos p ON p.id = i.pedido_id
                        WHERE p.cliente_telefone = '51999970007'),
  '1. o item grava a lista que o servidor cobrou, normalizada, e não o que o cliente mandou');
-- Qualquer caminho de gravação, não só a função: o gatilho do item recusa a
-- forma errada e a lista com mais de 100 entradas.
SELECT teste.conferir(teste.recusa_97($$INSERT INTO public.delivery_pedido_itens (tenant_id, pedido_id, nome, qtd, preco_unit, complementos)
    SELECT p.tenant_id, p.id, 'X', 1, 1, '"texto qualquer"'::jsonb FROM public.delivery_pedidos p WHERE p.cliente_telefone = '51999970007'$$)
  = '23514 As escolhas do item vieram num formato que não dá para gravar. Revise o item na sacola.'
  AND teste.recusa_97($$INSERT INTO public.delivery_pedido_itens (tenant_id, pedido_id, nome, qtd, preco_unit, complementos)
    SELECT p.tenant_id, p.id, 'X', 1, 1, (SELECT jsonb_agg('cat:1'::text) FROM generate_series(1, 101))
      FROM public.delivery_pedidos p WHERE p.cliente_telefone = '51999970007'$$)
  = '23514 As escolhas do item vieram num formato que não dá para gravar. Revise o item na sacola.',
  '1. o gatilho do item recusa a forma errada e mais de 100 escolhas em qualquer caminho de gravação');
ROLLBACK;

-- ── 2. A mesma opção escrita de outro jeito ────────────────────────
-- Ataque do teste: "cat:09702", "cat:009702" e o uuid em maiúsculas passavam
-- como 1 porção na cobrança e somavam milhares na lista do estoque.
BEGIN;
SELECT teste.loja_97();
CREATE TEMP TABLE r_97 (etapa text, v jsonb);
GRANT ALL ON r_97 TO anon, authenticated;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa_97($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_97(
    jsonb_build_array(jsonb_build_object('produto_id', 9701, 'qtd', 1, 'complementos',
      jsonb_build_array('cat:9702')
      || (SELECT jsonb_agg(jsonb_build_object('id', 'cat:' || repeat('0', k) || '9702', 'qtd', 500)) FROM generate_series(1, 13) k)
      || jsonb_build_array(jsonb_build_object('id', 'A9730000-0000-0000-0000-000000000001', 'qtd', 500)))), '51999960001'))$$)
  = 'P0001 Em Pizza A, cada opção pode ir no máximo 500 vezes.',
  '2. as variantes do mesmo sabor se somam antes do teto de porções (o ataque do teste)');
SELECT teste.conferir(teste.recusa_97($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_97(
    '[{"produto_id": 9701, "qtd": 1, "complementos": ["cat:9702", {"id": "cat:09702", "qtd": 2}]}]', '51999960002'))$$)
  = 'P0001 No máximo 2 opção(ões) em "Sabores".',
  '2. as variantes do mesmo sabor contam no máximo do grupo');
SELECT teste.conferir(teste.recusa_97($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_97(
    '[{"produto_id": 9701, "qtd": 1, "complementos": ["cat:9702", {"id": "A9730000-0000-0000-0000-000000000001", "qtd": 2}]}]', '51999960003'))$$)
  = 'P0001 No máximo 1 opção(ões) em "Borda".',
  '2. o uuid em maiúsculas conta como a mesma opção no máximo do grupo');
INSERT INTO r_97 SELECT 'honesto', public.criar_pedido_delivery('loja-a', teste.pedido_97(
  '[{"produto_id": 9701, "qtd": 1, "complementos": ["cat:9702", "a9730000-0000-0000-0000-000000000001"]}]', '51999960004'));
INSERT INTO r_97 SELECT 'escrito de outro jeito', public.criar_pedido_delivery('loja-a', teste.pedido_97(
  '[{"produto_id": 9701, "qtd": 1, "complementos": ["cat:009702", "A9730000-0000-0000-0000-000000000001"]}]', '51999960005'));
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 2 AND bool_and((v ->> 'total')::numeric = 92) FROM r_97),
  '2. o pedido honesto e o escrito de outro jeito saem pelo mesmo preço (40 + sabor 40 + borda 8 + taxa 4)');
SELECT teste.conferir((SELECT count(*) = 2
                          AND bool_and(i.complementos = '[{"id": "a9730000-0000-0000-0000-000000000001", "qtd": 1}, {"id": "cat:9702", "qtd": 1}]'::jsonb)
                          AND bool_and(i.escolhas_texto = 'Sabores: Calabresa A, Borda: Catupiry A')
                         FROM public.delivery_pedido_itens i WHERE i.tenant_id = :A AND i.produto_id = 9701),
  '2. os dois gravam a mesma lista, na forma canônica, e a mesma via da cozinha');
-- A loja leva os dois até a entrega, e o caixa fecha a venda: a baixa do
-- estoque é a do que foi cobrado (desde a 20270306 a própria venda baixa, e a
-- resposta traz as baixas).
UPDATE public.delivery_pedidos SET status = 'em_preparo' WHERE cliente_telefone IN ('51999960004', '51999960005');
UPDATE public.delivery_pedidos SET status = 'saiu_entrega' WHERE cliente_telefone IN ('51999960004', '51999960005');
SELECT teste.como('caixa', :A);
SET LOCAL ROLE authenticated;
INSERT INTO r_97 SELECT 'venda ' || d.numero, public.registrar_venda_delivery(d.id)
  FROM public.delivery_pedidos d WHERE d.cliente_telefone IN ('51999960004', '51999960005') ORDER BY d.numero;
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 2
                          AND bool_and((SELECT jsonb_object_agg(b ->> 'produto_id', (b ->> 'qtd')::numeric)
                                          FROM jsonb_array_elements(v -> 'baixas') b WHERE b ? 'produto_id')
                                       = jsonb_build_object('9701', q.qtd, '9702', q.qtd, '9704', q.qtd))
                         FROM r_97,
                              LATERAL (SELECT (b ->> 'qtd')::numeric AS qtd FROM jsonb_array_elements(v -> 'baixas') b
                                        WHERE b ->> 'produto_id' = '9701') q
                        WHERE etapa LIKE 'venda %'),
  '2. registrar_venda_delivery baixa pela lista normalizada: 1 sabor e 1 borda por unidade nos dois pedidos, como foi cobrado');
ROLLBACK;

-- ── 3. O id do aparelho não sai do pedido ──────────────────────────
-- Ataque do teste: o caixa de A lia o dispositivo_id no próprio pedido e,
-- com ele, os pedidos do mesmo cliente na loja B.
BEGIN;
SELECT teste.loja_97();
CREATE TEMP TABLE r_97 (etapa text, v jsonb);
GRANT ALL ON r_97 TO anon, authenticated;
-- O tempo real manda a linha inteira; aqui o envio é gravado para conferir.
CREATE TEMP TABLE transmitido_97 (linha jsonb);
GRANT ALL ON transmitido_97 TO anon, authenticated;
CREATE OR REPLACE FUNCTION realtime.broadcast_changes(
  topic_name text, event_name text, operation text, table_name text, table_schema text,
  new record, old record, level text DEFAULT 'ROW'
) RETURNS void LANGUAGE plpgsql AS $$ BEGIN INSERT INTO pg_temp.transmitido_97 VALUES (to_jsonb(new)); END $$;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SET LOCAL ROLE anon;
INSERT INTO r_97 SELECT 'a', public.criar_pedido_delivery('loja-a', teste.pedido_97('[{"produto_id": 101, "qtd": 1}]', '51988887777',
  '{"dispositivo_id": "cccccccc-1111-4111-8111-000000000001"}'));
INSERT INTO r_97 SELECT 'b', public.criar_pedido_delivery('loja-b', teste.pedido_97('[{"produto_id": 201, "qtd": 2}]', '51988887777',
  '{"dispositivo_id": "cccccccc-1111-4111-8111-000000000001"}'));
RESET ROLE;
SELECT teste.como('caixa', :A);
SET LOCAL ROLE authenticated;
INSERT INTO r_97 SELECT 'visto pelo caixa de A', jsonb_build_object('cru', d.dispositivo_id, 'impressao', d.dispositivo_hash)
  FROM public.delivery_pedidos d WHERE d.cliente_telefone = '51988887777';
INSERT INTO r_97 SELECT 'caixa de A pergunta na B', public.meus_pedidos_delivery('loja-b',
  (SELECT (v ->> 'cru')::uuid FROM r_97 WHERE etapa = 'visto pelo caixa de A'));
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(v ->> 'cru' IS NULL)
                          AND bool_and(v ->> 'impressao' = encode(sha256(convert_to('cccccccc-1111-4111-8111-000000000001:aaaaaaaa-0000-0000-0000-000000000001', 'UTF8')), 'hex'))
                         FROM r_97 WHERE etapa = 'visto pelo caixa de A'),
  '3. o caixa de A vê só a impressão do aparelho na loja A, nunca o id');
SELECT teste.conferir((SELECT v = '[]'::jsonb FROM r_97 WHERE etapa = 'caixa de A pergunta na B'),
  '3. com o que o caixa de A enxerga, a loja B devolve lista vazia');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM transmitido_97 WHERE linha::text LIKE '%cccccccc-1111-4111-8111%')
                      AND (SELECT count(*) >= 2 FROM transmitido_97),
  '3. o tempo real transmite o pedido sem o id do aparelho');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.delivery_pedidos WHERE dispositivo_id IS NOT NULL)
                      AND (SELECT count(DISTINCT dispositivo_hash) = 2 FROM public.delivery_pedidos WHERE cliente_telefone = '51988887777'),
  '3. o mesmo aparelho em duas lojas vira duas impressões diferentes');
-- O cliente de verdade continua acompanhando os próprios pedidos, em cada loja.
SET LOCAL ROLE anon;
SELECT teste.conferir(jsonb_array_length(public.meus_pedidos_delivery('loja-a', 'cccccccc-1111-4111-8111-000000000001')) = 1
                      AND jsonb_array_length(public.meus_pedidos_delivery('loja-b', 'cccccccc-1111-4111-8111-000000000001')) = 1
                      -- Contém, e não igual: desde a 20270303 o item traz também o que falta
                      -- para pedir de novo (o formato inteiro está no cenário 132).
                      AND public.meus_pedidos_delivery('loja-b', 'cccccccc-1111-4111-8111-000000000001') -> 0 -> 'itens'
                          @> '[{"qtd": 2, "nome": "Hambúrguer B"}]'::jsonb
                      AND jsonb_array_length(public.meus_pedidos_delivery('loja-b', 'cccccccc-1111-4111-8111-000000000001') -> 0 -> 'itens') = 1
                      AND public.meus_pedidos_delivery('loja-b', gen_random_uuid()) = '[]'::jsonb,
  '3. o próprio aparelho continua vendo os pedidos dele em cada loja, e outro id não vê nada');
RESET ROLE;
-- O id cru que chegar por outro caminho (versão antiga da função, servidor)
-- vira impressão antes de gravar.
INSERT INTO public.delivery_pedidos (tenant_id, numero, cliente_nome, cliente_telefone, endereco, subtotal, total, forma_pagamento, dispositivo_id)
VALUES (:A, 'T97', 'Cliente', '51912340000', 'Rua 1', 10, 10, 'pix', 'cccccccc-2222-4222-8222-000000000002');
UPDATE public.delivery_pedidos SET dispositivo_id = 'cccccccc-3333-4333-8333-000000000003' WHERE numero = 'T97';
SELECT teste.conferir((SELECT dispositivo_id IS NULL
                          AND dispositivo_hash = public.delivery_dispositivo_hash('cccccccc-3333-4333-8333-000000000003', :A)
                         FROM public.delivery_pedidos WHERE numero = 'T97'),
  '3. id cru gravado por outro caminho vira impressão, no INSERT e no UPDATE');
ROLLBACK;

-- O freio por aparelho continua valendo, agora pela impressão.
BEGIN;
SELECT teste.loja_97();
SET LOCAL ROLE anon;
SELECT teste.conferir((SELECT bool_and(teste.pedido_de_97('', '5197' || lpad(n::text, 7, '0'), 'cccccccc-4444-4444-8444-000000000004') = 'ACEITO')
                         FROM generate_series(1, 5) n),
  '3. o mesmo aparelho faz 5 pedidos');
SELECT teste.conferir(teste.pedido_de_97('', '51970000006', 'cccccccc-4444-4444-8444-000000000004')
                        = 'Muitos pedidos feitos daqui em pouco tempo. Aguarde alguns minutos e tente de novo, ou fale com o estabelecimento.'
                      AND teste.pedido_de_97('', '51970000007', 'cccccccc-5555-4555-8555-000000000005') = 'ACEITO',
  '3. o sexto pedido do mesmo aparelho em 10 minutos é recusado; outro aparelho continua pedindo');
RESET ROLE;
ROLLBACK;

-- ── 4. O caixa não reescreve o pedido ──────────────────────────────
-- Ataque do teste: pela API, o caixa mudava total, forma de pagamento e preço
-- do item, criava pedido falso em rota e levava pedido a entregue sem venda.
BEGIN;
SELECT teste.loja_97();
INSERT INTO public.delivery_entregadores (id, tenant_id, nome, valor_por_entrega)
VALUES ('e9700000-0000-0000-0000-000000000001', :B, 'Edu', 7);
CREATE TEMP TABLE r_97 (etapa text, v jsonb);
GRANT ALL ON r_97 TO anon, authenticated;
SET LOCAL ROLE anon;
INSERT INTO r_97 SELECT 'pedido', public.criar_pedido_delivery('loja-b', teste.pedido_97('[{"produto_id": 201, "qtd": 2}]', '51977776666',
  '{"pagamento": {"forma": "dinheiro", "troco_para": 100}}'));
INSERT INTO r_97 SELECT 'pedido 2', public.criar_pedido_delivery('loja-b', teste.pedido_97('[{"produto_id": 201, "qtd": 1}]', '51977775555'));
RESET ROLE;
SELECT teste.como('caixa', :B);
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_97($$UPDATE public.delivery_pedidos
    SET subtotal = 1, taxa_entrega = 0, total = 1, forma_pagamento = 'cartao', cartao_tipo = 'debito', troco_para = NULL
  WHERE cliente_telefone = '51977776666'$$)
  = '42501 No pedido do delivery, o painel só muda a etapa e o entregador. Valores, pagamento e dados do cliente ficam como o cliente pediu.',
  '4. o caixa não reescreve total, taxa e forma de pagamento do pedido');
SELECT teste.conferir(teste.recusa_97($$UPDATE public.delivery_pedidos SET cliente_nome = 'Outro', endereco = 'Outra rua' WHERE cliente_telefone = '51977776666'$$)
  LIKE '42501 No pedido do delivery, o painel só muda%',
  '4. o caixa não reescreve os dados do cliente');
SELECT teste.conferir(teste.linhas_97($$UPDATE public.delivery_pedido_itens SET preco_unit = 0.5, nome = 'Agua'$$) = 0,
  '4. o caixa não altera o item do pedido');
SELECT teste.conferir(teste.recusa_97($$INSERT INTO public.delivery_pedidos (tenant_id, numero, cliente_nome, endereco, subtotal, taxa_entrega, total, forma_pagamento, status)
    VALUES ('bbbbbbbb-0000-0000-0000-000000000002', 'VFALSO-1', 'Ninguem', 'x', 999, 0, 999, 'dinheiro', 'saiu_entrega')$$)
  LIKE '42501 new row violates row-level security policy%',
  '4. o caixa não cria pedido falso já em rota');
SELECT teste.conferir(teste.recusa_97($$INSERT INTO public.delivery_pedido_itens (tenant_id, pedido_id, nome, qtd, preco_unit)
    SELECT tenant_id, id, 'Agua', 1, 0.5 FROM public.delivery_pedidos WHERE cliente_telefone = '51977776666'$$)
  LIKE '42501 new row violates row-level security policy%',
  '4. o caixa não acrescenta item ao pedido');
SELECT teste.conferir(teste.linhas_97($$DELETE FROM public.delivery_pedidos WHERE cliente_telefone = '51977776666'$$) = 0
                      AND teste.linhas_97($$DELETE FROM public.delivery_pedido_itens$$) = 0,
  '4. o caixa não apaga pedido nem item');
-- O que o painel faz continua passando: etapa, entregador e pagamento do
-- entregador, com updated_at.
SELECT teste.conferir(teste.linhas_97($$UPDATE public.delivery_pedidos SET status = 'em_preparo', updated_at = now() WHERE cliente_telefone = '51977776666'$$) = 1
                      AND teste.linhas_97($$UPDATE public.delivery_pedidos SET entregador_id = 'e9700000-0000-0000-0000-000000000001', valor_entregador = 7, updated_at = now() WHERE cliente_telefone = '51977776666'$$) = 1
                      AND teste.linhas_97($$UPDATE public.delivery_pedidos SET status = 'saiu_entrega', updated_at = now() WHERE cliente_telefone = '51977776666'$$) = 1,
  '4. o caixa avança a etapa e atribui o entregador, como o painel faz');
SELECT teste.conferir(teste.recusa_97($$UPDATE public.delivery_pedidos SET status = 'entregue', updated_at = now() WHERE cliente_telefone = '51977776666'$$)
  = '23514 O pedido só fica entregue depois que a venda dele é registrada. Confirme a entrega pelo painel do delivery.',
  '4. o pedido não vira entregue sem a venda');
-- Achado da revisão de segurança: a policy de vendas (FOR ALL) deixava o
-- caixa gravar pela API uma venda de R$ 1,00 com o id do pedido; a trava de
-- 'entregue' passava, e a registrar_venda_delivery devolvia a venda falsa
-- como já existente, sem nunca gravar a de verdade.
SELECT teste.conferir(teste.recusa_97($$INSERT INTO public.vendas (id, total, subtotal, cashier, origem, delivery_pedido_id)
    SELECT 'falsa-97', 1, 1, 'Cx B', 'delivery', id FROM public.delivery_pedidos WHERE cliente_telefone = '51977776666'$$)
  = '42501 A venda do delivery nasce só pelo painel do delivery, quando a entrega é confirmada.',
  '4. o caixa não grava pela API a venda do pedido com o valor que quiser');
SELECT teste.conferir(teste.recusa_97($$INSERT INTO public.vendas (id, total, subtotal, cashier, origem, delivery_pedido_id)
    SELECT 'falsa-97-2', 1, 1, 'Cx B', 'pdv', id FROM public.delivery_pedidos WHERE cliente_telefone = '51977776666'
    ON CONFLICT DO NOTHING$$)
    LIKE '42501 A venda do delivery nasce só pelo painel do delivery%'
  AND teste.recusa_97($$INSERT INTO public.vendas (id, total, subtotal, cashier, origem) VALUES ('falsa-97-3', 1, 1, 'Cx B', 'delivery')$$)
    LIKE '42501 A venda do delivery nasce só pelo painel do delivery%',
  '4. nem com upsert e outra origem, nem só com a origem do delivery');
SELECT teste.conferir(public.registrar_venda_completa('{"id": "pdv-97", "subtotal": 10, "total": 10, "cashier": "Cx B"}'::jsonb) = 'gravada'
                      AND teste.linhas_97($$INSERT INTO public.vendas (id, total, subtotal, cashier) VALUES ('pdv-97-2', 10, 10, 'Cx B')$$) = 1,
  '4. a venda comum do caixa continua entrando, pela função e direto');
SELECT teste.conferir(teste.recusa_97($$UPDATE public.vendas SET origem = 'delivery', delivery_pedido_id = (SELECT id FROM public.delivery_pedidos WHERE cliente_telefone = '51977776666') WHERE id = 'pdv-97'$$)
    LIKE '42501 %'
  AND teste.recusa_97($$UPDATE public.delivery_pedidos SET status = 'entregue', updated_at = now() WHERE cliente_telefone = '51977776666'$$)
    LIKE '23514 O pedido só fica entregue depois que a venda dele é registrada.%',
  '4. religar uma venda do caixa ao pedido também é recusado, e o pedido continua sem virar entregue');
INSERT INTO r_97 SELECT 'venda', public.registrar_venda_delivery(id) FROM public.delivery_pedidos WHERE cliente_telefone = '51977776666';
SELECT teste.conferir((SELECT (v ->> 'ok')::boolean AND (v ->> 'ja_existia')::boolean IS FALSE AND v ->> 'venda_id' LIKE 'dlv\_%'
                         FROM r_97 WHERE etapa = 'venda'),
  '4. a venda do pedido nasce nova pela registrar_venda_delivery');
SELECT teste.conferir(teste.linhas_97($$UPDATE public.delivery_pedidos SET status = 'entregue', updated_at = now() WHERE cliente_telefone = '51977776666'$$) = 1
                      AND teste.linhas_97($$UPDATE public.delivery_pedidos SET entregador_pago_em = now(), updated_at = now() WHERE cliente_telefone = '51977776666'$$) = 1,
  '4. com a venda registrada antes (a ordem do avancarPedido), o pedido fica entregue e o entregador é pago');
RESET ROLE;
SELECT teste.conferir((SELECT v.total = 64 AND (SELECT string_agg(metodo || ':' || valor, ',') FROM public.venda_pagamentos p WHERE p.venda_id = v.id) = 'dinheiro:64.00'
                          AND (SELECT string_agg(nome || ':' || preco || 'x' || qtd, ',') FROM public.venda_itens i WHERE i.venda_id = v.id) = 'Hambúrguer B:30.00x2'
                          AND (SELECT valor = 64 FROM public.lancamentos l WHERE l.venda_id = v.id)
                         FROM public.vendas v JOIN public.delivery_pedidos d ON d.id = v.delivery_pedido_id
                        WHERE d.cliente_telefone = '51977776666'),
  '4. a venda e a receita nascem com o valor que o servidor calculou');
SELECT teste.conferir((SELECT total = 64 AND forma_pagamento = 'dinheiro' AND troco_para = 100 AND status = 'entregue'
                         FROM public.delivery_pedidos WHERE cliente_telefone = '51977776666'),
  '4. o pedido continua com o valor e a forma de pagamento do cliente');
-- Gerente e admin também não reescrevem; o garçom não muda nada.
SELECT teste.como('gerente', :B);
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_97($$UPDATE public.delivery_pedidos SET total = 1 WHERE cliente_telefone = '51977775555'$$)
  LIKE '42501 No pedido do delivery, o painel só muda%',
  '4. o gerente também não reescreve o total');
RESET ROLE;
SELECT teste.como('garcom', :B);
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas_97($$UPDATE public.delivery_pedidos SET status = 'em_preparo' WHERE cliente_telefone = '51977775555'$$) = 0,
  '4. o garçom não muda o pedido');
RESET ROLE;
-- As transições de 20260815 continuam: nada de pular etapa, e o pedido
-- entregue é final.
SELECT teste.como('caixa', :B);
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_97($$UPDATE public.delivery_pedidos SET status = 'entregue' WHERE cliente_telefone = '51977775555'$$)
  = '23514 Transição de status inválida: recebido → entregue.'
  AND teste.recusa_97($$UPDATE public.delivery_pedidos SET status = 'cancelado' WHERE cliente_telefone = '51977776666'$$)
  LIKE '23514 Pedido % não pode mudar de status (já está entregue).',
  '4. o gatilho de status continua: não pula etapa, e o pedido entregue é final');
RESET ROLE;
-- Pedido que já virou venda não é cancelado; com a venda cancelada no caixa,
-- o pedido pode ser cancelado.
UPDATE public.delivery_pedidos SET status = 'em_preparo' WHERE cliente_telefone = '51977775555';
UPDATE public.delivery_pedidos SET status = 'saiu_entrega' WHERE cliente_telefone = '51977775555';
SELECT teste.como('caixa', :B);
SET LOCAL ROLE authenticated;
INSERT INTO r_97 SELECT 'venda 2', public.registrar_venda_delivery(id) FROM public.delivery_pedidos WHERE cliente_telefone = '51977775555';
SELECT teste.conferir(teste.recusa_97($$UPDATE public.delivery_pedidos SET status = 'cancelado' WHERE cliente_telefone = '51977775555'$$)
  = '23514 Este pedido já virou venda e não pode ser cancelado aqui. Para desfazer, cancele a venda no caixa.',
  '4. pedido que já virou venda não é cancelado');
RESET ROLE;
UPDATE public.vendas SET cancelada = true, motivo_cancelamento = 'Cliente desistiu', cancelada_por = 'Gil', cancelada_em = now()
 WHERE delivery_pedido_id = (SELECT id FROM public.delivery_pedidos WHERE cliente_telefone = '51977775555');
SELECT teste.como('caixa', :B);
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas_97($$UPDATE public.delivery_pedidos SET status = 'cancelado' WHERE cliente_telefone = '51977775555'$$) = 1,
  '4. com a venda cancelada no caixa, o pedido pode ser cancelado');
RESET ROLE;
ROLLBACK;

-- O cancelamento comum continua: pedido sem venda é cancelado pelo caixa.
BEGIN;
SELECT teste.loja_97();
SET LOCAL ROLE anon;
SELECT public.criar_pedido_delivery('loja-b', teste.pedido_97('[{"produto_id": 201, "qtd": 1}]', '51977774444'));
RESET ROLE;
SELECT teste.como('caixa', :B);
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas_97($$UPDATE public.delivery_pedidos SET status = 'cancelado', updated_at = now() WHERE cliente_telefone = '51977774444'$$) = 1,
  '4. pedido sem venda continua sendo cancelado pelo caixa');
RESET ROLE;
-- Achado da revisão de segurança, que ficou para o dono (cabeçalho da
-- 20270207): cancelar o pedido que já saiu para entrega, sem venda, não pede
-- autorização. Este caso só fixa o comportamento de hoje; se o dono decidir
-- exigir a senha de gerente, ele muda junto.
SET LOCAL ROLE anon;
SELECT public.criar_pedido_delivery('loja-b', teste.pedido_97('[{"produto_id": 201, "qtd": 1}]', '51977773333'));
RESET ROLE;
SELECT teste.como('caixa', :B);
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas_97($$UPDATE public.delivery_pedidos SET status = 'em_preparo', updated_at = now() WHERE cliente_telefone = '51977773333'$$) = 1
                      AND teste.linhas_97($$UPDATE public.delivery_pedidos SET status = 'saiu_entrega', updated_at = now() WHERE cliente_telefone = '51977773333'$$) = 1
                      AND teste.linhas_97($$UPDATE public.delivery_pedidos SET status = 'cancelado', updated_at = now() WHERE cliente_telefone = '51977773333'$$) = 1,
  '4. pedido em rota sem venda ainda é cancelado pelo caixa sem autorização (decisão do dono, cabeçalho da 20270207)');
RESET ROLE;
ROLLBACK;

-- ── 5. Freios de origem e de aparelho ──────────────────────────────
-- Ataque do teste: trocando o endereço dentro de um bloco IPv6 /64, com
-- telefone e aparelho novos a cada pedido, passavam 20 pedidos por minuto.
BEGIN;
SELECT teste.loja_97();
SET LOCAL ROLE anon;
SELECT teste.conferir((SELECT bool_and(teste.pedido_de_97(json_build_object('cf-connecting-ip', '2001:db8:aa:bb::' || to_hex(n))::text,
                                                          '5196' || lpad(n::text, 7, '0'), gen_random_uuid()::text) = 'ACEITO')
                         FROM generate_series(1, 10) n),
  '5. dez pedidos de endereços do mesmo /64 passam');
SELECT teste.conferir(teste.pedido_de_97('{"cf-connecting-ip": "2001:db8:aa:bb:ffff:ffff:ffff:ffff"}', '51960000011', gen_random_uuid()::text)
                        = 'Muitos pedidos feitos daqui em pouco tempo. Aguarde alguns minutos e tente de novo, ou fale com o estabelecimento.',
  '5. o 11º pedido do mesmo /64 é recusado, com endereço, telefone e aparelho novos');
SELECT teste.conferir(teste.pedido_de_97('{"cf-connecting-ip": "2001:db8:aa:cc::1"}', '51960000012', gen_random_uuid()::text) = 'ACEITO',
  '5. outro /64 continua pedindo');
RESET ROLE;
ROLLBACK;

-- Achado da revisão de segurança: pedidos simultâneos contavam todos antes
-- de qualquer um gravar, e o teste de intrusão mediu 25 aceitos numa rajada
-- de 60 contra o teto de 20 por minuto. O freio agora segura a fila do
-- estabelecimento até o fim da transação do pedido, então o pedido seguinte
-- da mesma loja só conta depois deste gravado. A rajada em si precisa de
-- várias conexões e foi medida fora daqui (20 aceitos de 60).
BEGIN;
SELECT teste.loja_97();
SELECT teste.conferir(NOT teste.fila_do_freio_97(:A) AND NOT teste.fila_do_freio_97(:B),
  '5. antes do pedido, nenhuma fila do freio está presa');
SET LOCAL ROLE anon;
SELECT teste.conferir((public.criar_pedido_delivery('loja-b', teste.pedido_97('[{"produto_id": 201, "qtd": 1}]', '51910000001')) ->> 'ok')::boolean,
  '5. o pedido da loja B passa');
RESET ROLE;
SELECT teste.conferir(teste.fila_do_freio_97(:B) AND NOT teste.fila_do_freio_97(:A),
  '5. e segura a fila do freio da loja B até o fim da transação, sem prender a da loja A');
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.pedido_de_97('{"cf-connecting-ip": "198.18.7.1"}', '51910000002', gen_random_uuid()::text) = 'ACEITO',
  '5. a loja A continua recebendo pedido na mesma transação');
RESET ROLE;
SELECT teste.conferir(teste.fila_do_freio_97(:A), '5. e o pedido da A segura a fila da A');
ROLLBACK;

-- Achado da segunda revisão de segurança: com a fila só no gatilho do
-- INSERT, o número do pedido era calculado antes dela; quem esperava trazia
-- um número velho, colidia e voltava para a fila, e de 18 pedidos honestos
-- simultâneos numa loja de 1 a 4 recebiam "Não foi possível gerar o número
-- do pedido". Agora a criar_pedido_delivery pega a fila antes de calcular o
-- número. A rajada precisa de várias conexões e foi medida fora daqui (18 de
-- 18 aceitos em seis rodadas, e a de ataque continua em 20 de 60); aqui, um
-- gatilho de teste que roda antes do gatilho do freio anota se a fila já
-- está presa quando o pedido, com o número pronto, chega ao INSERT.
CREATE OR REPLACE FUNCTION teste.anota_fila_97() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('teste.fila_no_numero_97', teste.fila_do_freio_97(NEW.tenant_id)::text, true);
  RETURN NEW;
END $$;
BEGIN;
SELECT teste.loja_97();
CREATE TRIGGER delivery_pedidos_a0_teste_97 BEFORE INSERT ON public.delivery_pedidos
  FOR EACH ROW EXECUTE FUNCTION teste.anota_fila_97();
SELECT teste.conferir('delivery_pedidos_a0_teste_97' < 'delivery_pedidos_aparelho_em_hash'
                      AND 'delivery_pedidos_aparelho_em_hash' < 'delivery_pedidos_rate_limit'
                      AND NOT teste.fila_do_freio_97(:A),
  '5. o gatilho de teste roda antes do freio, e nenhuma fila está presa ainda');
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.pedido_de_97('{"cf-connecting-ip": "198.18.9.1"}', '51920000001', gen_random_uuid()::text) = 'ACEITO',
  '5. o pedido honesto passa');
RESET ROLE;
SELECT teste.conferir(current_setting('teste.fila_no_numero_97', true) = 'true',
  '5. o número do pedido já sai de dentro da fila da loja: ela está presa antes do gatilho do freio');
-- O gatilho do freio continua pegando a fila sozinho nos outros caminhos de
-- INSERT (aqui, direto na tabela, como o dono do banco).
SELECT set_config('teste.fila_no_numero_97', '', true);
INSERT INTO public.delivery_pedidos (tenant_id, numero, cliente_nome, endereco, subtotal, taxa_entrega, total, forma_pagamento, status)
VALUES (:B, '000000-901', 'Teste', 'Rua X, 10', 10, 0, 10, 'pix', 'recebido');
SELECT teste.conferir(current_setting('teste.fila_no_numero_97', true) = 'false' AND teste.fila_do_freio_97(:B),
  '5. fora da criar_pedido_delivery, o gatilho do freio pega a fila da loja');
ROLLBACK;

-- Lixo no primeiro cabeçalho cai para o próximo, em vez de desligar o freio.
BEGIN;
SELECT teste.loja_97();
SET LOCAL ROLE anon;
SELECT teste.conferir((SELECT bool_and(teste.pedido_de_97(json_build_object('x-forwarded-for', 'lixo-' || n || ', 198.18.0.' || n,
                                                                            'x-real-ip', '203.0.113.5')::text,
                                                          '5195' || lpad(n::text, 7, '0'), gen_random_uuid()::text) = 'ACEITO')
                         FROM generate_series(1, 10) n),
  '5. com lixo no x-forwarded-for, a origem é o x-real-ip: dez pedidos passam');
SELECT teste.conferir(teste.pedido_de_97('{"x-forwarded-for": "outro lixo", "x-real-ip": "203.0.113.5"}', '51950000011', gen_random_uuid()::text)
                        LIKE 'Muitos pedidos feitos daqui%',
  '5. e o 11º da mesma origem é recusado, com outro lixo no cabeçalho');
RESET ROLE;
-- A porta que um proxy acrescente não faz o cliente de verdade cair no balde
-- de origem inválida.
SELECT set_config('request.headers', '{"x-forwarded-for": "198.51.100.7:4321"}', true);
SELECT teste.conferir(public.delivery_origem_da_requisicao() = '198.51.100.7', '5. endereço com porta vale pelo endereço');
SELECT set_config('request.headers', '{"x-forwarded-for": "[2001:db8::7]:443"}', true);
SELECT teste.conferir(public.delivery_origem_do_freio() = '2001:db8::/64', '5. IPv6 entre colchetes, com porta, vale pelo /64');
ROLLBACK;

BEGIN;
SELECT teste.loja_97();
SET LOCAL ROLE anon;
SELECT teste.conferir((SELECT bool_and(teste.pedido_de_97(json_build_object('x-forwarded-for', 'lixo-' || n)::text,
                                                          '5194' || lpad(n::text, 7, '0'), gen_random_uuid()::text) = 'ACEITO')
                         FROM generate_series(1, 10) n),
  '5. só com lixo nos cabeçalhos, dez pedidos passam');
SELECT teste.conferir(teste.pedido_de_97('{"x-forwarded-for": "mais lixo"}', '51940000011', gen_random_uuid()::text)
                        LIKE 'Muitos pedidos feitos daqui%',
  '5. e o 11º cai no balde comum de origem inválida, em vez de o freio desligar');
RESET ROLE;
ROLLBACK;

-- Pedido sem aparelho conta num balde comum por origem: 10 por hora.
BEGIN;
SELECT teste.loja_97();
INSERT INTO public.delivery_origens (tenant_id, origem_hash, criado_em, sem_aparelho)
SELECT :A, md5('aaaaaaaa-0000-0000-0000-000000000001|192.0.2.50'), now() - interval '20 minutes', true
  FROM generate_series(1, 10);
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.pedido_de_97('{"x-real-ip": "192.0.2.50"}', '51930000001', NULL) LIKE 'Muitos pedidos feitos daqui%',
  '5. o 11º pedido sem aparelho da mesma origem na mesma hora é recusado');
SELECT teste.conferir(teste.pedido_de_97('{"x-real-ip": "192.0.2.50"}', '51930000002', gen_random_uuid()::text) = 'ACEITO'
                      AND teste.pedido_de_97('{"x-real-ip": "192.0.2.51"}', '51930000003', NULL) = 'ACEITO',
  '5. a mesma origem com aparelho, e outra origem sem aparelho, continuam pedindo');
RESET ROLE;
ROLLBACK;

-- ── 6. Avaliação pública ───────────────────────────────────────────
-- Ataque do teste: 30 avaliações de nota 1 esgotavam a cota da loja, e a loja
-- sem o módulo de delivery recebia avaliação.
BEGIN;
SELECT teste.loja_97();
INSERT INTO public.tenants (id, nome, slug, plano_codigo)
VALUES ('97000000-0000-0000-0000-000000000006', 'Loja Sem Delivery', 'loja-sem-delivery-97', 'basico');
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa_97($$SELECT public.registrar_feedback_cliente('loja-sem-delivery-97', 1, 'x', NULL)$$)
  = 'P0001 Estabelecimento não encontrado.',
  '6. loja sem o módulo de delivery não recebe avaliação pública');
SELECT set_config('request.headers', '{"cf-connecting-ip": "198.51.100.9"}', true);
SELECT teste.conferir((SELECT bool_and(teste.recusa_97(format('SELECT public.registrar_feedback_cliente(%L, 1, %L, NULL)', 'loja-a', 'ruim ' || n)) IS NULL)
                         FROM generate_series(1, 5) n),
  '6. a mesma origem avalia 5 vezes na hora');
SELECT teste.conferir(teste.recusa_97($$SELECT public.registrar_feedback_cliente('loja-a', 1, 'ruim 6', NULL)$$)
  = 'P0001 Recebemos várias avaliações daqui agora. Tente de novo mais tarde.',
  '6. a sexta avaliação da mesma origem é recusada antes de ocupar a cota da loja');
SELECT set_config('request.headers', '{"cf-connecting-ip": "2001:db8:77:1::5"}', true);
SELECT teste.conferir((SELECT bool_and(teste.recusa_97(format('SELECT public.registrar_feedback_cliente(%L, 1, %L, NULL)', 'loja-a', 'v6 ' || n)) IS NULL)
                         FROM generate_series(1, 5) n),
  '6. um endereço IPv6 avalia 5 vezes na hora');
SELECT set_config('request.headers', '{"cf-connecting-ip": "2001:db8:77:1:ffff::9"}', true);
SELECT teste.conferir(teste.recusa_97($$SELECT public.registrar_feedback_cliente('loja-a', 1, 'v6 6', NULL)$$)
  LIKE 'P0001 Recebemos várias avaliações daqui%',
  '6. outro endereço do mesmo /64 conta junto, também na avaliação');
SELECT set_config('request.headers', '{"cf-connecting-ip": "203.0.113.77"}', true);
SELECT teste.conferir(teste.recusa_97($$SELECT public.registrar_feedback_cliente('loja-a', 5, 'Muito bom', NULL)$$) IS NULL,
  '6. o cliente de verdade, de outra origem, continua avaliando');
RESET ROLE;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.delivery_origens WHERE origem_hash LIKE '%198.51%' OR origem_hash LIKE '%2001:db8%'),
  '6. o banco guarda a impressão da origem da avaliação, nunca o endereço');
-- Achado da terceira revisão de segurança: sem fila, numa rajada simultânea
-- da mesma origem todas as avaliações contavam antes de qualquer uma gravar
-- (21 de 40 passaram contra o limite de 5). A avaliação agora segura a fila
-- da avaliação da loja até o fim da transação, como o freio do pedido.
SELECT teste.conferir(teste.fila_do_freio_97(:A, 'delivery_avaliacao') AND NOT teste.fila_do_freio_97(:A),
  '6. a avaliação segura a fila da avaliação da loja até o fim da transação, separada da fila do pedido');
ROLLBACK;

-- ── 7. A coordenada declarada fica no pedido ───────────────────────
-- Achado do teste: a taxa por km sai da coordenada que o cliente manda, e ela
-- não era gravada. A decisão de confiar continua; agora fica o rastro.
BEGIN;
SELECT teste.loja_97();
UPDATE public.config_delivery SET origem_lat = -30.03, origem_lng = -51.23,
  faixas_taxa = '[{"tipo":"km","km_ate":3,"taxa":5},{"tipo":"km","km_ate":10,"taxa":12}]'::jsonb
 WHERE tenant_id = :A;
CREATE TEMP TABLE r_97 (etapa text, v jsonb);
GRANT ALL ON r_97 TO anon, authenticated;
SET LOCAL ROLE anon;
INSERT INTO r_97 SELECT 'perto', public.criar_pedido_delivery('loja-a', teste.pedido_97('[{"produto_id": 101, "qtd": 1}]', '51920000001',
  '{"entrega": {"tipo": "entrega", "bairro": "Centro", "endereco": "Rua Perto, 1", "lat": -30.0312345678, "lng": -51.2312345678}}'));
INSERT INTO r_97 SELECT 'retirada', public.criar_pedido_delivery('loja-a', teste.pedido_97('[{"produto_id": 101, "qtd": 1}]', '51920000002',
  '{"entrega": {"tipo": "retirada", "lat": -30.1, "lng": -51.2}}'));
SELECT teste.conferir(teste.recusa_97($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_97('[{"produto_id": 101, "qtd": 1}]', '51920000003',
    '{"entrega": {"tipo": "entrega", "bairro": "Centro", "endereco": "Rua Longe, 1", "lat": 999, "lng": 999}}'))$$)
  = 'P0001 Não conseguimos calcular a entrega para este endereço agora. Confira a rua e o número, ou fale com o estabelecimento.',
  '7. coordenada fora do globo não é coordenada');
RESET ROLE;
SELECT teste.conferir((SELECT entrega_lat = -30.0312346 AND entrega_lng = -51.2312346 AND taxa_entrega = 5
                          AND entrega_km = round(public.delivery_distancia_km(-30.03, -51.23, -30.0312346, -51.2312346), 2)
                          AND entrega_km > 0
                         FROM public.delivery_pedidos WHERE cliente_telefone = '51920000001'),
  '7. o pedido grava a coordenada declarada e a distância que deu a taxa');
SELECT teste.conferir((SELECT entrega_lat IS NULL AND entrega_lng IS NULL AND entrega_km IS NULL
                         FROM public.delivery_pedidos WHERE cliente_telefone = '51920000002'),
  '7. a retirada não grava coordenada');
ROLLBACK;

-- ── 8. O cardápio com o objeto montado uma vez ─────────────────────
-- O OFFSET 0 só pode mudar o custo: o resultado tem de ser idêntico ao da
-- mesma função sem ele.
BEGIN;
SELECT teste.loja_97();
DO $copia$
BEGIN
  EXECUTE replace(replace(pg_get_functiondef('public.cardapio_publico(text)'::regprocedure),
                          'FUNCTION public.cardapio_publico(', 'FUNCTION teste.cardapio_sem_offset_97('),
                  'OFFSET 0', '');
END
$copia$;
SELECT teste.conferir(public.cardapio_publico('loja-a') = teste.cardapio_sem_offset_97('loja-a')
                      AND jsonb_array_length(public.cardapio_publico('loja-a') -> 'produtos') = 3
                      AND position('OFFSET 0' in pg_get_functiondef('public.cardapio_publico(text)'::regprocedure)) > 0
                      AND position('OFFSET 0' in pg_get_functiondef('teste.cardapio_sem_offset_97(text)'::regprocedure)) = 0,
  '8. o cardápio com OFFSET 0 é idêntico ao sem ele');
ROLLBACK;

-- ── 9. O que já estava gravado antes da correção ───────────────────
-- Achado da revisão de segurança: a conferência da migration não contava os
-- pedidos que um visitante já tinha enchido antes dela, e o dono não sabia
-- se produção já estava cheia. A contagem é só leitura e não apaga nada.
BEGIN;
SELECT teste.loja_97();
SET LOCAL ROLE anon;
SELECT teste.conferir((public.criar_pedido_delivery('loja-b', teste.pedido_97('[{"produto_id": 201, "qtd": 1}]', '51955550001')) ->> 'ok')::boolean
                      AND (public.criar_pedido_delivery('loja-b', teste.pedido_97('[{"produto_id": 201, "qtd": 1}]', '51955550002')) ->> 'ok')::boolean
                      AND teste.recusa_97('SELECT public.delivery_gravados_fora_do_teto()')
                        = '42501 permission denied for function delivery_gravados_fora_do_teto',
  '9. o anon não chama a contagem');
RESET ROLE;
CREATE TEMP TABLE g_97 AS SELECT public.delivery_gravados_fora_do_teto() AS antes;
-- As linhas como eram gravadas antes da 20270207 (gatilhos desligados só
-- para gravá-las).
SET LOCAL session_replication_role = replica;
UPDATE public.delivery_pedidos SET cidade = repeat('x', 1000000) WHERE cliente_telefone = '51955550001';
UPDATE public.delivery_pedido_itens SET complementos = to_jsonb(repeat('y', 300000))
 WHERE pedido_id = (SELECT id FROM public.delivery_pedidos WHERE cliente_telefone = '51955550001');
UPDATE public.delivery_pedido_itens SET complementos = (SELECT jsonb_agg(to_jsonb('cat:1'::text)) FROM generate_series(1, 150))
 WHERE pedido_id = (SELECT id FROM public.delivery_pedidos WHERE cliente_telefone = '51955550002');
SET LOCAL session_replication_role = origin;
SELECT teste.conferir((SELECT (d ->> 'pedidos_cidade_acima_de_120')::bigint - (antes ->> 'pedidos_cidade_acima_de_120')::bigint = 1
                          AND (d ->> 'itens_escolhas_fora_da_forma')::bigint - (antes ->> 'itens_escolhas_fora_da_forma')::bigint = 2
                          AND (d ->> 'bytes_escolhas_fora_da_forma')::bigint - (antes ->> 'bytes_escolhas_fora_da_forma')::bigint > 1000
                          AND (d ->> 'maior_escolhas_fora_da_forma')::bigint > 1000
                         FROM g_97, public.delivery_gravados_fora_do_teto() d),
  '9. a contagem acha o pedido com cidade gigante e os dois itens fora da forma, com os bytes');
SELECT teste.conferir((SELECT char_length(cidade) = 1000000 FROM public.delivery_pedidos WHERE cliente_telefone = '51955550001')
                      AND (SELECT count(*) = 2 FROM public.delivery_pedido_itens i JOIN public.delivery_pedidos d ON d.id = i.pedido_id
                            WHERE d.cliente_telefone IN ('51955550001', '51955550002')
                              AND (NOT public.delivery_complementos_forma_ok(i.complementos)
                                   OR (jsonb_typeof(i.complementos) = 'array' AND jsonb_array_length(i.complementos) > 100))),
  '9. e não apaga nada');
ROLLBACK;
