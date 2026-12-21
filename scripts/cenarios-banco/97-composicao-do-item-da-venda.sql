-- Cenários da 20270206 (TD038, rodada 206): a composição do item da venda.
--
-- Cancelar uma venda com combo de vários produtos ou com escolha devolvia ao
-- estoque só o produto principal: a composição do combo existia só no
-- carrinho, e a venda relida do banco chegava sem ela. Agora cada item guarda
-- em venda_itens.composicao o que a conta do estoque usa, gravado pela mesma
-- função da venda (registrar_venda_completa).
--
-- O que se confere aqui:
--   1. a venda gravada com composição guarda e devolve a composição; sem ela,
--      a coluna fica nula;
--   2. composição que não é objeto, ou grande demais, é recusada, e a venda
--      inteira não entra; a do tamanho que o app manda entra;
--   3. antes da 20270206 (sem a coluna e com a função da 20270110), a chave a
--      mais que o app manda é ignorada e a venda grava como sempre;
--   4. ninguém do app altera a composição gravada por UPDATE direto, como as
--      outras colunas do item;
--   5. outro estabelecimento não lê a composição.
-- A 20270206 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
-- O erro desfaz o que o comando fez, como desfaz a chamada inteira no PostgREST.
CREATE OR REPLACE FUNCTION teste.recusa_da_composicao(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- Executa como quem chama e devolve quantas linhas o comando pegou.
CREATE OR REPLACE FUNCTION teste.linhas_da_composicao(p_sql text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  v_linhas integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  RETURN v_linhas;
END $$;
-- A composição do combo como o app manda (composicaoDoItem).
CREATE OR REPLACE FUNCTION teste.composicao_do_combo() RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT '{"produtos": [{"id": 102, "quantidade": 2, "nome": "Refrigerante A"}],
           "escolhas": [{"produtoId": 101, "qtd": 1, "nome": "Hambúrguer A"}]}'::jsonb;
$$;
-- Os itens de uma venda com combo: o combo com a composição, um item com ela
-- nula e um item sem a chave.
CREATE OR REPLACE FUNCTION teste.itens_com_combo() RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_build_array(
    jsonb_build_object('product_id', 101, 'nome', 'Combo Casal', 'preco', 54, 'qtd', 1, 'composicao', teste.composicao_do_combo()),
    jsonb_build_object('product_id', 102, 'nome', 'Refrigerante A', 'preco', 8, 'qtd', 1, 'composicao', NULL),
    jsonb_build_object('product_id', 101, 'nome', 'Hambúrguer A', 'preco', 30, 'qtd', 1)
  );
$$;
GRANT EXECUTE ON FUNCTION teste.recusa_da_composicao(text), teste.linhas_da_composicao(text),
  teste.composicao_do_combo(), teste.itens_com_combo() TO anon, authenticated;

-- 1. A venda gravada com composição guarda e devolve a composição.
BEGIN;
SELECT teste.como('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(public.registrar_venda_completa('{"id": "v95-1", "subtotal": 92, "total": 92}'::jsonb, teste.itens_com_combo(),
                                                      '[{"metodo": "dinheiro", "valor": 92}]'::jsonb) = 'gravada',
  '1. a venda com combo é gravada pela função do app');
SELECT teste.conferir((SELECT composicao = teste.composicao_do_combo() FROM public.venda_itens WHERE venda_id = 'v95-1' AND nome = 'Combo Casal'),
  '1. o item do combo guarda a composição como o app mandou, e o caixa lê de volta');
SELECT teste.conferir((SELECT count(*) = 2 AND bool_and(composicao IS NULL) FROM public.venda_itens
                        WHERE venda_id = 'v95-1' AND nome IN ('Refrigerante A', 'Hambúrguer A')),
  '1. o item com a composição nula e o item sem a chave ficam com ela nula');
RESET ROLE;
SELECT teste.conferir((SELECT tenant_id = :A FROM public.venda_itens WHERE venda_id = 'v95-1' AND nome = 'Combo Casal'),
  '1. o item com composição é do estabelecimento de quem gravou');
ROLLBACK;

-- 2. Composição que não é objeto, ou grande demais, é recusada pelo banco, e a
-- venda inteira não entra. A do tamanho que o app manda entra.
BEGIN;
SELECT teste.como('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_da_composicao($$SELECT public.registrar_venda_completa('{"id": "v95-2"}'::jsonb,
                        '[{"product_id": 101, "nome": "Combo", "preco": 10, "composicao": [{"id": 102}]}]'::jsonb)$$)
                      LIKE '23514 %venda_itens_composicao_valida%',
  '2. composição que é lista é recusada');
SELECT teste.conferir(teste.recusa_da_composicao($$SELECT public.registrar_venda_completa('{"id": "v95-2"}'::jsonb,
                        '[{"product_id": 101, "nome": "Combo", "preco": 10, "composicao": "texto"}]'::jsonb)$$)
                      LIKE '23514 %venda_itens_composicao_valida%',
  '2. composição que é texto é recusada');
SELECT teste.conferir(teste.recusa_da_composicao($$SELECT public.registrar_venda_completa('{"id": "v95-2"}'::jsonb,
                        jsonb_build_array(jsonb_build_object('product_id', 101, 'nome', 'Combo', 'preco', 10,
                          'composicao', jsonb_build_object('produtos', '[]'::jsonb, 'escolhas', '[]'::jsonb, 'sobra', repeat('a', 16400)))))$$)
                      LIKE '23514 %venda_itens_composicao_valida%',
  '2. composição maior que 16384 bytes é recusada');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.vendas WHERE id = 'v95-2'),
  '2. a venda da composição recusada não entrou, nem o cabeçalho');
-- 105 escolhas de 40 letras: perto do teto do app (uns 7900 bytes no JSON
-- dele, abaixo dos 8192).
SELECT teste.conferir(public.registrar_venda_completa('{"id": "v95-3"}'::jsonb,
                        jsonb_build_array(jsonb_build_object('product_id', 101, 'nome', 'Pizza montada', 'preco', 10,
                          'composicao', jsonb_build_object('produtos', '[]'::jsonb, 'escolhas',
                            (SELECT jsonb_agg(jsonb_build_object('produtoId', n, 'qtd', 1, 'nome', repeat('x', 40)))
                               FROM generate_series(1, 105) AS g(n))))))
                      = 'gravada',
  '2. a composição do tamanho que o app manda entra');
SELECT teste.conferir((SELECT octet_length(composicao::text) BETWEEN 8192 AND 16384
                         FROM public.venda_itens WHERE venda_id = 'v95-3'),
  '2. no texto do jsonb ela passa do teto do app e cabe no do banco');
RESET ROLE;
ROLLBACK;

-- 3. Antes da 20270206: sem a coluna e com a função da 20270110, a chave a
-- mais que o app novo manda é ignorada (jsonb_to_recordset lê só as colunas
-- declaradas) e a venda grava como sempre. É o que deixa o app subir antes
-- da migration.
BEGIN;
ALTER TABLE public.venda_itens DROP COLUMN composicao;
\ir ../../supabase/migrations/20270110_venda_fechada_sem_filha_nova.sql
SELECT teste.como('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(public.registrar_venda_completa('{"id": "v95-4", "subtotal": 92, "total": 92}'::jsonb, teste.itens_com_combo(),
                                                      '[{"metodo": "dinheiro", "valor": 92}]'::jsonb) = 'gravada',
  '3. no banco sem a 20270206, a venda com a composição a mais é gravada');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 3 FROM public.venda_itens WHERE venda_id = 'v95-4')
                  AND (SELECT count(*) = 1 FROM public.venda_pagamentos WHERE venda_id = 'v95-4'),
  '3. com todos os itens e o pagamento');
ROLLBACK;
SELECT teste.conferir((SELECT count(*) = 1 FROM information_schema.columns
                        WHERE table_schema = 'public' AND table_name = 'venda_itens' AND column_name = 'composicao')
                  AND (SELECT prosrc LIKE '%x.composicao%' FROM pg_proc WHERE oid = 'public.registrar_venda_completa(jsonb, jsonb, jsonb)'::regprocedure),
  '3. depois do cenário, a coluna e a função nova continuam no banco');

-- 4. A composição gravada não muda. A regra venda_itens_sem_update (20270109)
-- recusa todo UPDATE de usuário comum em venda_itens, nesta coluna como nas
-- outras, e a trava de filha nova recusa item novo na venda fechada.
BEGIN;
SELECT teste.como('caixa', :A); SET LOCAL ROLE authenticated;
SELECT public.registrar_venda_completa('{"id": "v95-1", "subtotal": 92, "total": 92}'::jsonb, teste.itens_com_combo());
SELECT teste.conferir(teste.linhas_da_composicao($$UPDATE public.venda_itens SET composicao = '{"produtos": [{"id": 102, "quantidade": 50}]}'::jsonb WHERE venda_id = 'v95-1'$$) = 0,
  '4. o caixa não altera a composição do item da venda fechada');
SELECT teste.conferir(teste.linhas_da_composicao($$UPDATE public.venda_itens SET qtd = 9 WHERE venda_id = 'v95-1'$$) = 0,
  '4. como não altera as outras colunas do item');
SELECT teste.conferir(teste.recusa_da_composicao($$INSERT INTO public.venda_itens (venda_id, product_id, nome, preco, qtd, composicao)
                                                    VALUES ('v95-1', 101, 'Combo extra', 0, 1, '{"produtos": [{"id": 102, "quantidade": 50}]}'::jsonb)$$)
                      = '42501 Venda fechada não recebe item nem pagamento novo.',
  '4. nem põe na venda fechada um item novo com composição');
RESET ROLE;
SELECT teste.como('admin', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas_da_composicao($$UPDATE public.venda_itens SET composicao = NULL WHERE venda_id = 'v95-1'$$) = 0,
  '4. nem a admin apaga a composição por UPDATE direto');
RESET ROLE;
SELECT teste.conferir((SELECT composicao = teste.composicao_do_combo() FROM public.venda_itens WHERE venda_id = 'v95-1' AND nome = 'Combo Casal'),
  '4. a composição gravada continua a mesma');
ROLLBACK;

-- 5. Outro estabelecimento não lê a composição. O gerente da própria loja lê.
BEGIN;
SELECT teste.como('caixa', :A); SET LOCAL ROLE authenticated;
SELECT public.registrar_venda_completa('{"id": "v95-1", "subtotal": 92, "total": 92}'::jsonb, teste.itens_com_combo());
RESET ROLE;
SELECT teste.como('caixa', :B); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) = 0 FROM public.venda_itens WHERE venda_id = 'v95-1'),
  '5. o caixa da loja B não vê os itens da venda da loja A');
SELECT teste.conferir((SELECT count(*) = 0 FROM public.venda_itens WHERE composicao IS NOT NULL),
  '5. nem acha composição nenhuma da loja A');
RESET ROLE;
SELECT teste.como('admin', :B); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) = 0 FROM public.venda_itens WHERE venda_id = 'v95-1'),
  '5. nem a admin da loja B');
RESET ROLE;
SELECT teste.como('gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT composicao = teste.composicao_do_combo() FROM public.venda_itens WHERE venda_id = 'v95-1' AND nome = 'Combo Casal'),
  '5. o gerente da loja A lê a composição');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
-- A divisão por zero só é calculada se alguma linha aparecer (com uma coluna
-- na conta, para o planejador não calcular antes): sem linha visível não há
-- erro, e sem permissão na tabela a recusa é 42501.
SELECT teste.conferir(coalesce(teste.recusa_da_composicao($$SELECT 1 / (qtd * 0) FROM public.venda_itens$$), '42501') LIKE '42501%',
  '5. o visitante sem login não lê item de venda');
RESET ROLE;
ROLLBACK;
