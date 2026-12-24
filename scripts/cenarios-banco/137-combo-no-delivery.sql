-- Cenários da 20270305 (combo no delivery próprio): o combo sai do ar quando
-- um subproduto dele é desativado, e o dono decide, só para o site, se o
-- combo aparece, com foto e descrição.
--
-- O combo de montar, os grupos do combo no site e no pedido e a lista do que
-- vem no combo são da 20270204 e estão provados no cenário 95.
--
-- As chamadas da vitrine rodam como o visitante (papel anon), como o
-- PostgREST faz. O cadastro é gravado como superusuário; o caso 4 grava pela
-- RLS, como as telas do dono.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''

-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa_combo137(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
GRANT EXECUTE ON FUNCTION teste.recusa_combo137(text) TO anon, authenticated;

-- A loja A com o delivery aberto e em dia, e dois combos:
--   137c1, "Combo Simples C" de R$ 25: Hambúrguer C + Refri C, sem subproduto
--   137c2, "Combo Fixo C" de R$ 40: Hambúrguer C + 2 Refri C + Batata A (subproduto)
CREATE OR REPLACE FUNCTION teste.combos137_na_vitrine() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.config_delivery (tenant_id, aberto, horario, permite_retirada, endereco_origem)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', true, '{}'::jsonb, true, 'Rua da Loja A, 1')
  ON CONFLICT (tenant_id) DO UPDATE SET aberto = true, horario = '{}'::jsonb,
    permite_retirada = true, endereco_origem = excluded.endereco_origem;
  INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'ativo', current_date + 20, 3)
  ON CONFLICT (tenant_id) DO UPDATE SET status = 'ativo', data_vencimento = current_date + 20, isento_ate = NULL;

  INSERT INTO public.products (id, name, price, category, active, tenant_id) VALUES
    (13702, 'Hambúrguer C', 30, 'Lanches', true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (13703, 'Refri C',       8, 'Bebidas', true, 'aaaaaaaa-0000-0000-0000-000000000001');

  INSERT INTO public.combos (id, nome, item_principal_id, preco_total, ativo, tenant_id) VALUES
    ('c0000000-0000-0000-0000-0000000137c1', 'Combo Simples C', 13702, 25, true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('c0000000-0000-0000-0000-0000000137c2', 'Combo Fixo C',    13702, 40, true, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.combo_produtos (combo_id, produto_id, quantidade, tenant_id) VALUES
    ('c0000000-0000-0000-0000-0000000137c1', 13703, 1, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('c0000000-0000-0000-0000-0000000137c2', 13703, 2, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.combo_subprodutos (combo_id, subproduto_id, quantidade, tenant_id)
  VALUES ('c0000000-0000-0000-0000-0000000137c2', '5a000000-0000-0000-0000-000000000001', 1, 'aaaaaaaa-0000-0000-0000-000000000001');
$$;

-- O pedido de retirada que a vitrine manda, com UM combo.
CREATE OR REPLACE FUNCTION teste.pedido_combo137(p_combo uuid, p_telefone text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object(
    'cliente',   jsonb_build_object('nome', 'Bia', 'telefone', p_telefone),
    'entrega',   jsonb_build_object('tipo', 'retirada'),
    'pagamento', jsonb_build_object('forma', 'pix'),
    'itens',     jsonb_build_array(jsonb_build_object('combo_id', p_combo, 'qtd', 1))
  );
$$;
GRANT EXECUTE ON FUNCTION teste.pedido_combo137(uuid, text) TO anon, authenticated;

-- O combo como o cardápio público devolve, ou NULL quando ele não está lá.
CREATE OR REPLACE FUNCTION teste.combo137_no_cardapio(p_combo uuid) RETURNS jsonb LANGUAGE sql AS $$
  SELECT c FROM jsonb_array_elements(public.cardapio_publico('loja-a') -> 'combos') c
   WHERE c ->> 'combo_id' = p_combo::text;
$$;
GRANT EXECUTE ON FUNCTION teste.combo137_no_cardapio(uuid) TO anon, authenticated;

\set C1 '''c0000000-0000-0000-0000-0000000137c1'''
\set C2 '''c0000000-0000-0000-0000-0000000137c2'''

-- 1. Subproduto desativado tira do ar o combo que o usa, na vitrine e no envio.
BEGIN;
SELECT teste.combos137_na_vitrine();
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.combo137_no_cardapio(:C2) IS NOT NULL,
  '1. com tudo ativo, o combo com a Batata A está na vitrine');
RESET ROLE;
UPDATE public.subprodutos SET ativo = false WHERE id = '5a000000-0000-0000-0000-000000000001';
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.combo137_no_cardapio(:C2) IS NULL,
  '1. com a Batata A desativada, o combo que vem com ela some da vitrine');
SELECT teste.conferir(teste.combo137_no_cardapio(:C1) IS NOT NULL,
  '1. o combo que não usa a Batata A continua na vitrine');
SELECT teste.conferir(teste.recusa_combo137($$SELECT public.criar_pedido_delivery('loja-a',
    teste.pedido_combo137('c0000000-0000-0000-0000-0000000137c2', '51999137001'))$$)
    = 'P0001 Combo Fixo C acabou, tire da sacola para continuar.',
  '1. o pedido do combo com subproduto desativado é recusado pelo nome (sacola guardada no aparelho)');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) FROM public.delivery_pedidos WHERE cliente_telefone = '51999137001') = 0,
  '1. o pedido recusado não ficou gravado');
ROLLBACK;

-- 2. O dono tira o combo só do site: ele some da vitrine e não é aceito, mas
--    continua ativo para o PDV.
BEGIN;
SELECT teste.combos137_na_vitrine();
UPDATE public.combos SET disponivel_delivery = false WHERE id = :C2;
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.combo137_no_cardapio(:C2) IS NULL,
  '2. o combo fora do site some da vitrine');
SELECT teste.conferir(teste.combo137_no_cardapio(:C1) IS NOT NULL,
  '2. o outro combo continua na vitrine');
SELECT teste.conferir(teste.recusa_combo137($$SELECT public.criar_pedido_delivery('loja-a',
    teste.pedido_combo137('c0000000-0000-0000-0000-0000000137c2', '51999137002'))$$)
    = 'P0001 Combo Fixo C acabou, tire da sacola para continuar.',
  '2. o pedido do combo fora do site é recusado pelo nome');
RESET ROLE;
SELECT teste.conferir((SELECT ativo FROM public.combos WHERE id = :C2),
  '2. o combo continua ativo para o PDV');
ROLLBACK;

-- 3. Combo novo nasce no site (o comportamento de sempre), e a vitrine
--    recebe a foto e a descrição dele, aparadas; em branco chega nulo.
BEGIN;
SELECT teste.combos137_na_vitrine();
UPDATE public.combos SET foto_url = ' https://exemplo/combo.jpg ', descricao = '  O mais pedido da casa '
 WHERE id = :C1;
UPDATE public.combos SET foto_url = '', descricao = '   ' WHERE id = :C2;
SELECT teste.conferir((SELECT disponivel_delivery FROM public.combos WHERE id = :C1),
  '3. combo cadastrado sem mexer no delivery nasce com o site ligado');
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.combo137_no_cardapio(:C1) ->> 'foto_url' = 'https://exemplo/combo.jpg'
  AND teste.combo137_no_cardapio(:C1) ->> 'descricao' = 'O mais pedido da casa',
  '3. a vitrine recebe a foto e a descrição do combo, sem os espaços das pontas');
SELECT teste.conferir(teste.combo137_no_cardapio(:C2) -> 'foto_url' = 'null'::jsonb
  AND teste.combo137_no_cardapio(:C2) -> 'descricao' = 'null'::jsonb,
  '3. foto e descrição em branco chegam nulas, e a vitrine mostra o que vem no combo');
SELECT teste.conferir(jsonb_array_length(teste.combo137_no_cardapio(:C2) -> 'inclui') = 3
  AND teste.combo137_no_cardapio(:C2) ? 'grupos',
  '3. o que a 20270204 manda continua: o que vem no combo e os grupos');
ROLLBACK;

-- 4. Foto, descrição e a chave do site são gravadas pela RLS de sempre do
--    combo: o gerente grava no combo da própria loja, não no da loja B, e o
--    garçom não grava.
BEGIN;
SELECT teste.combos137_na_vitrine();
INSERT INTO public.combos (id, nome, preco_total, ativo, tenant_id)
VALUES ('c0000000-0000-0000-0000-0000000137d2', 'Combo B', 20, true, 'bbbbbbbb-0000-0000-0000-000000000002');
SELECT teste.como_em_dia('gerente', :A);
SET LOCAL ROLE authenticated;
UPDATE public.combos SET disponivel_delivery = false, descricao = 'Novo' WHERE id = :C1;
UPDATE public.combos SET disponivel_delivery = false WHERE id = 'c0000000-0000-0000-0000-0000000137d2';
RESET ROLE;
SELECT teste.conferir((SELECT NOT disponivel_delivery AND descricao = 'Novo' FROM public.combos WHERE id = :C1),
  '4. o gerente grava a descrição e tira o próprio combo do site');
SELECT teste.conferir((SELECT disponivel_delivery FROM public.combos WHERE id = 'c0000000-0000-0000-0000-0000000137d2'),
  '4. o gerente da loja A não mexe no combo da loja B');
SELECT teste.como('garcom', :A);
SET LOCAL ROLE authenticated;
UPDATE public.combos SET foto_url = 'https://exemplo/outra.jpg' WHERE id = :C2;
RESET ROLE;
SELECT teste.conferir((SELECT foto_url IS NULL FROM public.combos WHERE id = :C2),
  '4. o garçom não troca a foto do combo');
ROLLBACK;
