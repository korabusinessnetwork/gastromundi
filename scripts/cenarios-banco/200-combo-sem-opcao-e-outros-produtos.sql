-- Cenários da 20270510 (rodada 331): o combo de montar sem opção sai do site,
-- e o combo sem principal baixa os outros produtos dele.
--
-- TD087: combo_indisponivel não olhava as escolhas. O combo de montar (nada
-- fixo) com a escolha obrigatória sem nenhuma opção à venda continuava na
-- vitrine, e só o pedido recusava. TD088: delivery_baixas_da_venda só baixava
-- os outros produtos do combo no item com produto ou principal; o combo sem
-- principal vendia a batata fixa sem tirá-la do estoque.
--
-- Os combos são gravados pela função, como o gerente da tela grava
-- (teste.como_em_dia); a vitrine e o pedido rodam como o visitante (anon); a
-- venda do delivery e o cancelamento como o caixa, como o PostgREST faz.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa200(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;

-- A loja A recebendo pedidos, com seis produtos no site e estoque 10, e um
-- produto da loja B:
--   20001 Lanche 200 (R$ 20), 20002 Refri 200 (R$ 6), 20003 Suco 200 (R$ 7),
--   20004 Batata 200 (R$ 9), 20005 Pão 200 (Insumo), 20091 Produto B 200.
-- Funcionários: Carla (caixa) e Gil (gerente, 'senha-do-gil-200').
CREATE OR REPLACE FUNCTION teste.loja200() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'ativo', current_date + 20, 3)
  ON CONFLICT (tenant_id) DO UPDATE SET status = 'ativo', data_vencimento = current_date + 20, isento_ate = NULL;
  INSERT INTO public.config_delivery (tenant_id, aberto, horario, pedido_minimo, permite_retirada, endereco_origem)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', true, '{}'::jsonb, 0, true, 'Rua da Loja A, 200')
  ON CONFLICT (tenant_id) DO UPDATE SET aberto = true, horario = '{}'::jsonb, pedido_minimo = 0,
    permite_retirada = true, endereco_origem = excluded.endereco_origem;
  INSERT INTO public.products (id, name, price, category, active, tenant_id) VALUES
    (20001, 'Lanche 200', 20, 'Lanches 200', true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (20002, 'Refri 200',   6, 'Bebidas 200', true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (20003, 'Suco 200',    7, 'Bebidas 200', true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (20004, 'Batata 200',  9, 'Porções 200', true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (20005, 'Pão 200',     1, 'Insumo',      true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (20091, 'Produto B 200', 5, 'Bebidas 200', true, 'bbbbbbbb-0000-0000-0000-000000000002');
  INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel)
  SELECT 'aaaaaaaa-0000-0000-0000-000000000001', p, true FROM unnest(ARRAY[20001, 20002, 20003, 20004]::bigint[]) AS p;
  INSERT INTO public.estoque (produto_id, tenant_id, quantidade, minimo)
  SELECT p, 'aaaaaaaa-0000-0000-0000-000000000001', 10, 0 FROM unnest(ARRAY[20001, 20002, 20003, 20004]::bigint[]) AS p
  ON CONFLICT (produto_id) DO UPDATE SET quantidade = 10, minimo = 0;
  INSERT INTO auth.users (id, email, encrypted_password) VALUES
    ('c2000000-0000-0000-0000-00000000000b', 'gil200@loja.test', extensions.crypt('senha-do-gil-200', extensions.gen_salt('bf')));
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id) VALUES
    (20011, 'Gil Gerente 200', 'gil200', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c2000000-0000-0000-0000-00000000000b');
$$;

-- Os grupos como a tela manda (gruposParaGravar).
CREATE OR REPLACE FUNCTION teste.grupo200(p_nome text, p_minimo int, p_maximo int, p_produtos bigint[],
                                          p_origem text DEFAULT 'lista', p_categoria text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object(
    'nome', p_nome, 'minimo', p_minimo, 'maximo', p_maximo, 'origem', p_origem,
    'categoria', p_categoria, 'regra_preco', 'soma',
    'itens', COALESCE((SELECT jsonb_agg(jsonb_build_object('produto_id', x, 'preco_customizado', NULL, 'ativo', true) ORDER BY o)
                         FROM unnest(p_produtos) WITH ORDINALITY AS u(x, o)), '[]'::jsonb));
$$;

-- O combo pelo nome, na loja A.
CREATE OR REPLACE FUNCTION teste.combo200(p_nome text) RETURNS uuid LANGUAGE sql AS $$
  SELECT id FROM public.combos WHERE nome = p_nome AND tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001';
$$;

-- O pedido de retirada que a vitrine manda.
CREATE OR REPLACE FUNCTION teste.pedido200(p_itens jsonb, p_telefone text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object(
    'cliente',   jsonb_build_object('nome', 'Bia', 'telefone', p_telefone),
    'entrega',   jsonb_build_object('tipo', 'retirada'),
    'pagamento', jsonb_build_object('forma', 'pix'),
    'itens',     p_itens);
$$;

-- O combo como o cardápio público devolve, ou NULL quando ele não está lá.
CREATE OR REPLACE FUNCTION teste.vitrine200(p_nome text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT c FROM jsonb_array_elements(public.cardapio_publico('loja-a') -> 'combos') c WHERE c ->> 'nome' = p_nome;
$$;

-- A opção de um combo, pelo produto: o id que a vitrine manda no pedido.
CREATE OR REPLACE FUNCTION teste.opcao200(p_combo uuid, p_produto bigint) RETURNS uuid LANGUAGE sql AS $$
  SELECT gei.id FROM public.grupo_escolha_itens gei JOIN public.grupos_escolha ge ON ge.id = gei.grupo_id
   WHERE ge.combo_id = p_combo AND gei.produto_id = p_produto;
$$;

-- Onde o combo fica depois de uma mudança, sem guardar a mudança: 'fora' ou
-- 'no ar' pela combo_indisponivel, e 'fora da vitrine' ou 'na vitrine' pelo
-- cardápio público. Roda como o dono do banco, como a vitrine roda.
CREATE OR REPLACE FUNCTION teste.situacao200(p_sql text, p_nome text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v text;
BEGIN
  BEGIN
    IF p_sql IS NOT NULL THEN EXECUTE p_sql; END IF;
    v := CASE WHEN public.combo_indisponivel(teste.combo200(p_nome), 'aaaaaaaa-0000-0000-0000-000000000001') THEN 'fora' ELSE 'no ar' END
      || CASE WHEN teste.vitrine200(p_nome) IS NULL THEN ', fora da vitrine' ELSE ', na vitrine' END;
    RAISE EXCEPTION USING ERRCODE = 'ZZ200', MESSAGE = v;
  EXCEPTION WHEN SQLSTATE 'ZZ200' THEN RETURN SQLERRM;
  END;
END $$;

-- O cancelamento como o app chama: o json, ou {"erro": "SQLSTATE mensagem"}.
CREATE OR REPLACE FUNCTION teste.cancela200(p_venda text, p_motivo text, p_senha text) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.cancelar_venda_devolvendo_estoque(p_venda, p_motivo, p_senha)::jsonb;
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;

-- Lidas pelo dono do banco.
CREATE OR REPLACE FUNCTION teste.saldo200(p_produto bigint) RETURNS numeric LANGUAGE sql AS $$
  SELECT quantidade FROM public.estoque WHERE produto_id = p_produto;
$$;
-- As linhas de baixa da venda do delivery (pela chave de cada produto) e as
-- de devolução (gravadas com a venda).
CREATE OR REPLACE FUNCTION teste.linhas200(p_venda text, p_tipo text) RETURNS bigint LANGUAGE sql AS $$
  SELECT CASE WHEN p_tipo = 'baixa' THEN
           (SELECT count(*) FROM public.estoque_baixas_aplicadas b JOIN public.products p
               ON b.op_id = md5('delivery:' || p_venda || ':produto:' || p.id)::uuid
             WHERE b.tipo = 'baixa')
         ELSE
           (SELECT count(*) FROM public.estoque_baixas_aplicadas b
             WHERE b.venda_id = p_venda AND b.tipo = p_tipo)
         END;
$$;

GRANT EXECUTE ON FUNCTION teste.recusa200(text), teste.grupo200(text, int, int, bigint[], text, text),
  teste.combo200(text), teste.pedido200(jsonb, text), teste.vitrine200(text), teste.opcao200(uuid, bigint),
  teste.cancela200(text, text, text) TO anon, authenticated;

-- ── 1. O defeito: as bebidas pausadas no dia e o combo continuava no site ──
BEGIN;
SELECT teste.loja200();
SELECT teste.como_em_dia('gerente', :A); SET LOCAL ROLE authenticated;
SELECT public.salvar_combo(NULL, 'Monte 200', NULL, 'combo', 25, '[]', '[]',
  jsonb_build_array(teste.grupo200('Bebida', 1, 1, ARRAY[20002, 20003])));
RESET ROLE;
SELECT teste.combo200('Monte 200') AS monte200 \gset
SELECT teste.conferir(NOT public.combo_indisponivel(:'monte200', :A),
  '1. o combo de montar com as duas bebidas à venda está no ar');
SET LOCAL ROLE anon;
SELECT teste.conferir(jsonb_array_length(teste.vitrine200('Monte 200') -> 'grupos' -> 0 -> 'itens') = 2,
  '1. e a vitrine mostra o combo com as duas bebidas');
RESET ROLE;
UPDATE public.produto_delivery SET disponivel = false WHERE produto_id IN (20002, 20003);
SELECT teste.conferir(public.combo_indisponivel(:'monte200', :A),
  '1. as duas bebidas pausadas no site: o combo sai do ar (o defeito: continuava no ar)');
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.vitrine200('Monte 200') IS NULL,
  '1. e sai da vitrine, em vez de aparecer com a escolha vazia');
SELECT teste.conferir(teste.recusa200(format($$SELECT public.criar_pedido_delivery('loja-a', %L::jsonb)$$, teste.pedido200(
    jsonb_build_array(jsonb_build_object('combo_id', :'monte200', 'qtd', 1)), '51999200001')))
    = 'P0001 Monte 200 acabou, tire da sacola para continuar.',
  '1. a sacola aberta antes recebe a recusa pelo nome do combo');
RESET ROLE;
UPDATE public.produto_delivery SET disponivel = true WHERE produto_id = 20003;
SET LOCAL ROLE anon;
SELECT teste.conferir(jsonb_path_query_array(teste.vitrine200('Monte 200'), '$.grupos[0].itens[*].nome') = '["Suco 200"]'::jsonb,
  '1. o suco volta ao site: o combo volta à vitrine, só com o suco');
RESET ROLE;
ROLLBACK;

-- ── 2. Todos os jeitos de a escolha obrigatória ficar sem opção ──────
-- Cada linha muda o cadastro e volta atrás (teste.situacao200).
BEGIN;
SELECT teste.loja200();
SELECT teste.como_em_dia('gerente', :A); SET LOCAL ROLE authenticated;
SELECT public.salvar_combo(NULL, 'Monte 200', NULL, 'combo', 25, '[]', '[]',
  jsonb_build_array(teste.grupo200('Bebida', 1, 1, ARRAY[20002, 20003]), teste.grupo200('Extra', 0, 1, ARRAY[20004])));
RESET ROLE;
SELECT teste.conferir(teste.situacao200(NULL, 'Monte 200') = 'no ar, na vitrine', '2. com as bebidas à venda, no ar');
SELECT teste.conferir(teste.situacao200(x.q, 'Monte 200') = x.esperado, '2. ' || x.nome || ': ' || teste.situacao200(x.q, 'Monte 200'))
  FROM (VALUES
    ('as duas acabaram na cozinha',
     'INSERT INTO public.produtos_em_falta (tenant_id, produto_id, acabou_por) VALUES (''aaaaaaaa-0000-0000-0000-000000000001'', 20002, ''Gil''), (''aaaaaaaa-0000-0000-0000-000000000001'', 20003, ''Gil'')',
     'fora, fora da vitrine'),
    ('as duas desligadas na escolha',
     'UPDATE public.grupo_escolha_itens SET ativo = false WHERE produto_id IN (20002, 20003)',
     'fora, fora da vitrine'),
    ('as duas desativadas no cadastro do PDV',
     'UPDATE public.products SET active = false WHERE id IN (20002, 20003)',
     'fora, fora da vitrine'),
    ('as duas excluídas do cadastro (a escolha fica sem opção)',
     'DELETE FROM public.products WHERE id IN (20002, 20003)',
     'fora, fora da vitrine'),
    ('uma pausada no site e a outra acabou',
     'UPDATE public.produto_delivery SET disponivel = false WHERE produto_id = 20002; INSERT INTO public.produtos_em_falta (tenant_id, produto_id, acabou_por) VALUES (''aaaaaaaa-0000-0000-0000-000000000001'', 20003, ''Gil'')',
     'fora, fora da vitrine'),
    ('só o refri pausado (o suco segue à venda)',
     'UPDATE public.produto_delivery SET disponivel = false WHERE produto_id = 20002',
     'no ar, na vitrine'),
    ('a escolha opcional sem opção não pesa',
     'UPDATE public.produto_delivery SET disponivel = false WHERE produto_id = 20004',
     'no ar, na vitrine'),
    ('a escolha obrigatória virou opcional: o cliente poderia levar o combo vazio',
     'UPDATE public.grupos_escolha SET minimo = 0 WHERE nome = ''Bebida'' AND tenant_id = ''aaaaaaaa-0000-0000-0000-000000000001''',
     'fora, fora da vitrine')
  ) AS x(nome, q, esperado);
ROLLBACK;

-- ── 3. A escolha pela categoria ──────────────────────────────────────
BEGIN;
SELECT teste.loja200();
SELECT teste.como_em_dia('gerente', :A); SET LOCAL ROLE authenticated;
SELECT public.salvar_combo(NULL, 'Sobremesa 200', NULL, 'combo', 12, '[]', '[]',
  jsonb_build_array(teste.grupo200('Doce', 1, 1, ARRAY[]::bigint[], 'categoria', 'Sobremesas 200')));
SELECT public.salvar_combo(NULL, 'Do pão 200', NULL, 'combo', 5, '[]', '[]',
  jsonb_build_array(teste.grupo200('Pão', 1, 1, ARRAY[]::bigint[], 'categoria', 'Insumo')));
SELECT public.salvar_combo(NULL, 'Bebida da casa 200', NULL, 'combo', 8, '[]', '[]',
  jsonb_build_array(teste.grupo200('Bebida', 1, 1, ARRAY[]::bigint[], 'categoria', 'Bebidas 200')));
RESET ROLE;
SELECT teste.conferir(teste.situacao200(NULL, 'Sobremesa 200') = 'fora, fora da vitrine',
  '3. a categoria que não existe no cardápio não dá opção: o combo fica fora');
SELECT teste.conferir(teste.situacao200(NULL, 'Do pão 200') = 'fora, fora da vitrine',
  '3. a categoria de uso interno (Insumo) também não dá opção');
SELECT teste.conferir(teste.situacao200(NULL, 'Bebida da casa 200') = 'no ar, na vitrine',
  '3. a categoria com produto à venda deixa o combo no ar');
SELECT teste.conferir(teste.situacao200($$INSERT INTO public.products (id, name, price, category, active, tenant_id)
    VALUES (20006, 'Pudim 200', 8, 'Sobremesas 200', true, 'aaaaaaaa-0000-0000-0000-000000000001')$$, 'Sobremesa 200') = 'no ar, na vitrine',
  '3. um produto novo na categoria põe o combo de volta no ar');
SELECT teste.conferir(teste.situacao200($$INSERT INTO public.produtos_em_falta (tenant_id, produto_id, acabou_por)
    VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 20002, 'Gil'), ('aaaaaaaa-0000-0000-0000-000000000001', 20003, 'Gil')$$, 'Bebida da casa 200')
    = 'fora, fora da vitrine',
  '3. a categoria com tudo acabado na cozinha tira o combo');
-- O produto da loja B na categoria não vale como opção para a loja A.
SELECT teste.conferir(teste.situacao200($$INSERT INTO public.products (id, name, price, category, active, tenant_id)
    VALUES (20092, 'Pudim B 200', 8, 'Sobremesas 200', true, 'bbbbbbbb-0000-0000-0000-000000000002')$$, 'Sobremesa 200') = 'fora, fora da vitrine',
  '3. o produto da loja B na mesma categoria não põe o combo da loja A no ar');
ROLLBACK;

-- ── 4. O combo vazio de antes da 20270413 e o só com escolha opcional ──
-- Gravados sem passar pela conferência (como os de antes dela).
BEGIN;
SELECT teste.loja200();
SET LOCAL session_replication_role = replica;
INSERT INTO public.combos (id, nome, preco_total, tenant_id) VALUES
  ('c2000000-0000-0000-0000-000000000001', 'Antigo vazio 200', 9, :A),
  ('c2000000-0000-0000-0000-000000000002', 'Só opcional 200', 9, :A),
  ('c2000000-0000-0000-0000-000000000003', 'Opção da B 200', 9, :A);
INSERT INTO public.grupos_escolha (id, combo_id, nome, minimo, maximo, origem, regra_preco, ordem, tenant_id) VALUES
  ('c2001000-0000-0000-0000-000000000002', 'c2000000-0000-0000-0000-000000000002', 'Extra', 0, 1, 'lista', 'soma', 0, :A),
  ('c2001000-0000-0000-0000-000000000003', 'c2000000-0000-0000-0000-000000000003', 'Bebida', 1, 1, 'lista', 'soma', 0, :A);
INSERT INTO public.grupo_escolha_itens (id, grupo_id, produto_id, ativo, ordem, tenant_id) VALUES
  ('c2002000-0000-0000-0000-000000000002', 'c2001000-0000-0000-0000-000000000002', 20004, true, 0, :A),
  ('c2002000-0000-0000-0000-000000000003', 'c2001000-0000-0000-0000-000000000003', 20091, true, 0, :A);
SET LOCAL session_replication_role = origin;
SELECT teste.conferir(teste.situacao200(NULL, 'Antigo vazio 200') = 'fora, fora da vitrine',
  '4. o combo vazio gravado antes da 20270413 sai do site (antes era vendido pelo preço cheio, sem nada)');
SELECT teste.conferir(teste.situacao200(NULL, 'Só opcional 200') = 'fora, fora da vitrine',
  '4. o combo só com escolha opcional também (o cliente poderia levar nada)');
SELECT teste.conferir(teste.situacao200(NULL, 'Opção da B 200') = 'fora, fora da vitrine',
  '4. a opção que aponta para o produto da loja B não conta para a loja A');
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa200(format($$SELECT public.criar_pedido_delivery('loja-a', %L::jsonb)$$, teste.pedido200(
    jsonb_build_array(jsonb_build_object('combo_id', 'c2000000-0000-0000-0000-000000000001', 'qtd', 1)), '51999200002')))
    = 'P0001 Antigo vazio 200 acabou, tire da sacola para continuar.',
  '4. e o pedido dele é recusado pelo nome');
RESET ROLE;
ROLLBACK;

-- ── 5. O combo com algo fixo não muda ────────────────────────────────
BEGIN;
SELECT teste.loja200();
SELECT teste.como_em_dia('gerente', :A); SET LOCAL ROLE authenticated;
SELECT public.salvar_combo(NULL, 'Lanche e Bebida 200', 20001, 'combo', 25, '[]', '[]',
  jsonb_build_array(teste.grupo200('Bebida', 1, 1, ARRAY[20002, 20003])));
SELECT public.salvar_combo(NULL, 'Batata e Bebida 200', NULL, 'combo', 15, '[]', '[{"produto_id": 20004, "quantidade": 1}]',
  jsonb_build_array(teste.grupo200('Bebida', 1, 1, ARRAY[20002, 20003])));
RESET ROLE;
SELECT teste.conferir(teste.situacao200('UPDATE public.produto_delivery SET disponivel = false WHERE produto_id IN (20002, 20003)', 'Lanche e Bebida 200')
                      = 'no ar, na vitrine'
                      AND teste.situacao200('UPDATE public.produto_delivery SET disponivel = false WHERE produto_id IN (20002, 20003)', 'Batata e Bebida 200')
                      = 'no ar, na vitrine',
  '5. o combo com principal, ou com outro produto fixo, não entra na regra nova (o pedido segue recusando a escolha vazia, como antes)');
SELECT teste.conferir(teste.situacao200('UPDATE public.produto_delivery SET disponivel = false WHERE produto_id = 20004', 'Batata e Bebida 200')
                      = 'fora, fora da vitrine'
                      AND teste.situacao200('UPDATE public.products SET active = false WHERE id = 20001', 'Lanche e Bebida 200')
                      = 'fora, fora da vitrine',
  '5. o produto fixo pausado ou desativado continua tirando o combo, como na 20270307');
SELECT teste.conferir(public.combo_indisponivel(teste.combo200('Lanche e Bebida 200'), :B)
                      AND public.combo_indisponivel(gen_random_uuid(), :A)
                      AND public.combo_indisponivel(NULL, NULL),
  '5. o combo da loja A visto pela loja B, o combo que não existe e o nulo continuam fora (fail-closed)');
ROLLBACK;

-- ── 6. O pedido agendado com o combo que ficou sem opção ─────────────
BEGIN;
SELECT teste.loja200();
SELECT teste.como_em_dia('gerente', :A); SET LOCAL ROLE authenticated;
SELECT public.salvar_combo(NULL, 'Monte 200', NULL, 'combo', 25, '[]', '[]',
  jsonb_build_array(teste.grupo200('Bebida', 1, 1, ARRAY[20002, 20003])));
RESET ROLE;
SELECT teste.combo200('Monte 200') AS monte200, teste.opcao200(teste.combo200('Monte 200'), 20002) AS refri200 \gset
SET LOCAL ROLE anon;
SELECT public.criar_pedido_delivery('loja-a', teste.pedido200(
  jsonb_build_array(jsonb_build_object('combo_id', :'monte200', 'qtd', 1, 'complementos', jsonb_build_array(:'refri200'))), '51999200003'));
RESET ROLE;
SELECT id AS pedido200 FROM public.delivery_pedidos WHERE cliente_telefone = '51999200003' \gset
SELECT teste.conferir(public.delivery_em_falta(:'pedido200', :A) = '[]'::jsonb, '6. com as bebidas à venda, nada em falta');
UPDATE public.produto_delivery SET disponivel = false WHERE produto_id = 20002;
SELECT teste.conferir(public.delivery_em_falta(:'pedido200', :A) = '["Refri 200, em Monte 200"]'::jsonb,
  '6. o refri escolhido pausado: falta só ele (o suco segue à venda, o combo está no ar)');
UPDATE public.produto_delivery SET disponivel = false WHERE produto_id = 20003;
SELECT teste.conferir(public.delivery_em_falta(:'pedido200', :A) = '["Monte 200", "Refri 200, em Monte 200"]'::jsonb,
  '6. as duas pausadas: o combo também entra na lista do que falta');
ROLLBACK;

-- ── 7. TD088: o combo sem principal baixa os outros produtos ─────────
-- O 'Monte com Batata 200' vem com uma Batata fixa e uma escolha (Lanche ou
-- Batata). O pedido leva 2 desses, escolhendo a Batata, e mais 1 Batata
-- avulsa: 2 fixas, 2 escolhidas e 1 avulsa saem numa baixa só, de 5.
BEGIN;
SELECT teste.loja200();
SELECT teste.como_em_dia('gerente', :A); SET LOCAL ROLE authenticated;
SELECT public.salvar_combo(NULL, 'Monte com Batata 200', NULL, 'combo', 30, '[]', '[{"produto_id": 20004, "quantidade": 1}]',
  jsonb_build_array(teste.grupo200('Extra', 1, 1, ARRAY[20001, 20004])));
RESET ROLE;
SELECT teste.combo200('Monte com Batata 200') AS combo200, teste.opcao200(teste.combo200('Monte com Batata 200'), 20004) AS batata200 \gset
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa200(format($$SELECT public.criar_pedido_delivery('loja-a', %L::jsonb)$$, teste.pedido200(jsonb_build_array(
      jsonb_build_object('combo_id', :'combo200', 'qtd', 2, 'complementos', jsonb_build_array(:'batata200')),
      jsonb_build_object('produto_id', 20004, 'qtd', 1)), '51999200004'))) IS NULL,
  '7. o pedido com 2 combos sem principal e 1 batata avulsa entra');
RESET ROLE;
UPDATE public.delivery_pedidos SET status = 'em_preparo' WHERE cliente_telefone = '51999200004';
UPDATE public.delivery_pedidos SET status = 'saiu_entrega' WHERE cliente_telefone = '51999200004';
CREATE TEMP TABLE venda200 (r jsonb);
GRANT ALL ON venda200 TO authenticated;
SELECT teste.como_em_dia('caixa', :A); SET LOCAL ROLE authenticated;
INSERT INTO venda200 SELECT public.registrar_venda_delivery(id) FROM public.delivery_pedidos WHERE cliente_telefone = '51999200004';
RESET ROLE;
SELECT r ->> 'venda_id' AS venda200 FROM venda200 \gset
SELECT teste.conferir((SELECT jsonb_agg(jsonb_build_object('produto_id', b ->> 'produto_id', 'qtd', (b ->> 'qtd')::numeric))
                         FROM venda200, jsonb_array_elements(r -> 'baixas') b WHERE b ? 'produto_id')
                      = '[{"produto_id": "20004", "qtd": 5}]'::jsonb
                      AND (SELECT jsonb_array_length(r -> 'falhas') = 0 FROM venda200),
  '7. a entrega baixa a batata numa baixa só: 2 fixas no combo, 2 escolhidas e 1 avulsa (o defeito: as fixas ficavam de fora)');
SELECT teste.conferir(teste.saldo200(20004) = 5 AND teste.saldo200(20001) = 10,
  '7. o estoque da batata cai 5, e o do lanche, que não foi escolhido, fica como estava');
SELECT teste.conferir(teste.linhas200(:'venda200', 'baixa') = 1
                      AND (SELECT qtd = 5 AND saiu = 5 FROM public.estoque_baixas_aplicadas
                            WHERE op_id = md5('delivery:' || :'venda200' || ':produto:20004')::uuid),
  '7. uma linha de baixa, com a chave da venda e do produto, que tirou 5');

-- O cancelamento devolve exatamente o que saiu, uma vez.
SELECT teste.como_em_dia('caixa', :A); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE cancela200 AS SELECT teste.cancela200(:'venda200', 'cliente desistiu', 'senha-do-gil-200') AS r;
RESET ROLE;
SELECT teste.conferir((SELECT r ->> 'cancelada' = 'true' AND r ->> 'autorizado_por' = 'Gil Gerente 200' FROM cancela200),
  '7. o gerente autoriza e a venda do delivery é cancelada');
SELECT teste.conferir((SELECT (i ->> 'quantidade')::numeric = 5
                         FROM cancela200, jsonb_array_elements(r -> 'estoque' -> 'devolvido') i WHERE i ->> 'produto_id' = '20004')
                      AND (SELECT jsonb_array_length(r -> 'estoque' -> 'a_conferir') = 0 FROM cancela200),
  '7. a resposta diz que voltaram as 5 batatas, e nada fica para conferir');
SELECT teste.conferir(teste.saldo200(20004) = 10 AND teste.linhas200(:'venda200', 'devolucao') = 1,
  '7. o estoque da batata volta a 10, numa devolução só');
SELECT teste.como_em_dia('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.cancela200(:'venda200', 'de novo', 'senha-do-gil-200') ->> 'erro' = 'GMC01 Esta venda já foi cancelada.',
  '7. cancelar de novo é recusado');
RESET ROLE;
SELECT teste.conferir(teste.saldo200(20004) = 10, '7. e nada volta duas vezes');
ROLLBACK;

-- ── 8. A conta continua pura e fechada ao app ────────────────────────
SELECT teste.conferir(public.delivery_baixas_da_venda(jsonb_build_array(
    jsonb_build_object('nome', 'Monte', 'qtd', 2, 'produto_id', NULL, 'combo_id', 'c', 'principal_id', NULL,
      'produtos', jsonb_build_array(jsonb_build_object('produto_id', 20004, 'nome', 'Batata 200', 'quantidade', 1)),
      'subprodutos', jsonb_build_array(jsonb_build_object('subproduto_id', '5a200000-0000-0000-0000-000000000001', 'nome', 'Molho 200', 'quantidade', 1, 'controla_estoque', true)),
      'escolhas', jsonb_build_array(jsonb_build_object('produto_id', 20003, 'nome', 'Suco 200', 'qtd', 1)))))
    = '{"produtos": [{"id": 20003, "qtd": 2}, {"id": 20004, "qtd": 2}],
        "subprodutos": [{"id": "5a200000-0000-0000-0000-000000000001", "nome": "Molho 200", "qtd": 2}]}'::jsonb,
  '8. a conta do combo sem principal leva os outros produtos, as escolhas e os subprodutos');
SELECT teste.conferir(NOT has_function_privilege('anon', 'public.delivery_baixas_da_venda(jsonb)', 'EXECUTE')
                      AND NOT has_function_privilege('authenticated', 'public.delivery_baixas_da_venda(jsonb)', 'EXECUTE')
                      AND NOT has_function_privilege('anon', 'public.combo_indisponivel(uuid, uuid)', 'EXECUTE')
                      AND NOT has_function_privilege('authenticated', 'public.combo_indisponivel(uuid, uuid)', 'EXECUTE'),
  '8. as duas funções continuam fechadas ao visitante e ao login do app');
SELECT teste.conferir((SELECT provolatile = 'i' AND NOT prosecdef FROM pg_proc WHERE oid = 'public.delivery_baixas_da_venda(jsonb)'::regprocedure)
                      AND (SELECT provolatile = 's' AND prosecdef FROM pg_proc WHERE oid = 'public.combo_indisponivel(uuid, uuid)'::regprocedure),
  '8. a conta segue pura (IMMUTABLE, como quem chama) e a combo_indisponivel segue STABLE, como dono');
