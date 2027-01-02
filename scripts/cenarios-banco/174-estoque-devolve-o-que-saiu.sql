-- Cenários da 20270412 (rodada 295, defeito g2 do QA de 24/12/2026): cancelar a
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
--      do erro, sem a mensagem (ajuste 1 da revisão), e a falha no meio dela
--      não leva as marcas da baixa atrasada (revisão da integração);
--  14. a consulta dos cancelamentos de antes, como está no spec, acha o caso
--      do defeito, lista também o que a marca não pega e separa a nota;
--  15. uma loja não mexe no estoque nem no histórico de outra pela chave
--      da tabela, e a caixa sem senha não faz o cancelamento dizer que já
--      devolveu (ajuste 2 da revisão, achados S-1 e B-01 da segurança; a
--      chave é de cada estabelecimento desde a 20270512);
--  16. o cancelamento e a nota fiscal ao mesmo tempo: a nota entra inteira, a
--      devolução devolve, e a baixa atrasada não desconta (revisão da
--      integração; a nota na ordem do produto desde a 20270512, e a nova
--      tentativa da devolução provada no cenário 202, bloco 11).
-- A 20270412 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set CARLA '''c1740000-0000-0000-0000-00000000000a'''
\set GABI '''c1740000-0000-0000-0000-00000000000c'''
\set BIA '''c1740000-0000-0000-0000-00000000000e'''
\set V1 '''c1740000-0000-4000-8000-000000000001'''
\set V2 '''c1740000-0000-4000-8000-000000000002'''
\set V3 '''c1740000-0000-4000-8000-000000000003'''
\set V4 '''c1740000-0000-4000-8000-000000000004'''
\set V5 '''c1740000-0000-4000-8000-000000000005'''
\set V6 '''c1740000-0000-4000-8000-000000000006'''
\set V7 '''c1740000-0000-4000-8000-000000000007'''
\set V8 '''c1740000-0000-4000-8000-000000000008'''
\set V9 '''c1740000-0000-4000-8000-000000000009'''
\set SUB '''5a174000-0000-0000-0000-000000000001'''

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como174(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- A chave da baixa de um produto numa venda, a mesma que o app calcula.
CREATE OR REPLACE FUNCTION teste.chave174(p_venda text, p_produto bigint) RETURNS uuid LANGUAGE sql AS $$
  SELECT md5('venda:' || p_venda || ':produto:' || p_produto)::uuid;
$$;
-- A baixa da venda como o app manda (CatalogoProvider.baixarEstoque com a
-- venda): o saldo que voltou, ou 'SQLSTATE mensagem'.
CREATE OR REPLACE FUNCTION teste.baixa174(p_produto bigint, p_qtd numeric, p_venda text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_saldo numeric;
BEGIN
  SELECT b.quantidade INTO v_saldo FROM public.baixar_estoque(p_produto, p_qtd, teste.chave174(p_venda, p_produto)) b;
  RETURN v_saldo::text;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- O cancelamento como o app novo chama: o json, ou {"erro": "SQLSTATE mensagem"}.
-- Como no PostgREST, o erro desfaz a chamada inteira.
CREATE OR REPLACE FUNCTION teste.cancela174(p_venda text, p_motivo text, p_senha text) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.cancelar_venda_devolvendo_estoque(p_venda, p_motivo, p_senha)::jsonb;
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa174(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
GRANT EXECUTE ON FUNCTION teste.como174(text, uuid, uuid), teste.chave174(text, bigint),
  teste.baixa174(bigint, numeric, text), teste.cancela174(text, text, text), teste.recusa174(text)
  TO anon, authenticated;

-- Lidas pelo dono do banco (o cenário volta a ele com RESET ROLE).
-- A linha da baixa, inteira, em json: sem a coluna nova, 'saiu' vem nulo.
CREATE OR REPLACE FUNCTION teste.baixa_registrada174(p_op uuid) RETURNS jsonb LANGUAGE sql AS $$
  SELECT to_jsonb(b) FROM public.estoque_baixas_aplicadas b WHERE b.op_id = p_op;
$$;
CREATE OR REPLACE FUNCTION teste.saldo174(p_produto bigint) RETURNS numeric LANGUAGE sql AS $$
  SELECT quantidade FROM public.estoque WHERE produto_id = p_produto;
$$;
CREATE OR REPLACE FUNCTION teste.saldo_sub174(p_sub uuid) RETURNS numeric LANGUAGE sql AS $$
  SELECT quantidade FROM public.estoque_subprodutos WHERE subproduto_id = p_sub;
$$;
-- Um produto de uma das listas da parte 'estoque' da resposta.
CREATE OR REPLACE FUNCTION teste.item174(p_resposta jsonb, p_lista text, p_produto bigint) RETURNS jsonb LANGUAGE sql AS $$
  SELECT i FROM jsonb_array_elements(p_resposta -> 'estoque' -> p_lista) i WHERE i ->> 'produto_id' = p_produto::text;
$$;
CREATE OR REPLACE FUNCTION teste.tamanho174(p_resposta jsonb, p_lista text) RETURNS integer LANGUAGE sql AS $$
  SELECT COALESCE(jsonb_array_length(p_resposta -> 'estoque' -> p_lista), -1);
$$;
-- As devoluções gravadas para uma venda.
CREATE OR REPLACE FUNCTION teste.devolucoes174(p_venda text) RETURNS integer LANGUAGE sql AS $$
  SELECT count(*)::integer FROM public.estoque_baixas_aplicadas
   WHERE to_jsonb(estoque_baixas_aplicadas) ->> 'venda_id' = p_venda AND tipo = 'devolucao';
$$;

-- Funcionários. Loja A: Carla (caixa, quem vende e cancela), Gil (gerente,
-- 'senha-do-gil-174'), Gabi (garçom). Loja B: Beto (gerente,
-- 'senha-do-beto-174') e Bia (caixa).
CREATE OR REPLACE FUNCTION teste.funcionarios174() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email, encrypted_password) VALUES
    ('c1740000-0000-0000-0000-00000000000a', 'carla174@loja.test', extensions.crypt('senha-da-carla-174', extensions.gen_salt('bf'))),
    ('c1740000-0000-0000-0000-00000000000b', 'gil174@loja.test', extensions.crypt('senha-do-gil-174', extensions.gen_salt('bf'))),
    ('c1740000-0000-0000-0000-00000000000c', 'gabi174@loja.test', extensions.crypt('senha-da-gabi-174', extensions.gen_salt('bf'))),
    ('c1740000-0000-0000-0000-00000000000d', 'beto174@loja.test', extensions.crypt('senha-do-beto-174', extensions.gen_salt('bf'))),
    ('c1740000-0000-0000-0000-00000000000e', 'bia174@loja.test', extensions.crypt('senha-da-bia-174', extensions.gen_salt('bf')));
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id) VALUES
    (17401, 'Carla do Caixa 174', 'carla174', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1740000-0000-0000-0000-00000000000a'),
    (17402, 'Gil Gerente 174', 'gil174', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1740000-0000-0000-0000-00000000000b'),
    (17403, 'Gabi Garçom 174', 'gabi174', 'garcom', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1740000-0000-0000-0000-00000000000c'),
    (17404, 'Beto Gerente B 174', 'beto174', 'gerente', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1740000-0000-0000-0000-00000000000d'),
    (17405, 'Bia do Caixa B 174', 'bia174', 'caixa', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1740000-0000-0000-0000-00000000000e');
$$;

-- Catálogo. Loja A: 17401 Pastel (saldo zero, como nasce no cadastro), 17402
-- Coca (saldo 5), 17403 Batata (escolha, saldo 1), 17404 Molho (do combo,
-- saldo 5), e o subproduto Guardanapo do combo, que controla estoque (saldo
-- 1). Loja B: 17491 Pastel B (saldo 7).
CREATE OR REPLACE FUNCTION teste.catalogo174() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.products (id, name, price, category, tenant_id) VALUES
    (17401, 'Pastel 174', 10, 'Lanches', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (17402, 'Coca 174', 6, 'Bebidas', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (17403, 'Batata 174', 8, 'Porções', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (17404, 'Molho 174', 2, 'Adicionais', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (17491, 'Pastel B 174', 10, 'Lanches', 'bbbbbbbb-0000-0000-0000-000000000002');
  INSERT INTO public.estoque (produto_id, tenant_id, quantidade, minimo) VALUES
    (17401, 'aaaaaaaa-0000-0000-0000-000000000001', 0, 10),
    (17402, 'aaaaaaaa-0000-0000-0000-000000000001', 5, 1),
    (17403, 'aaaaaaaa-0000-0000-0000-000000000001', 1, 1),
    (17404, 'aaaaaaaa-0000-0000-0000-000000000001', 5, 1),
    (17491, 'bbbbbbbb-0000-0000-0000-000000000002', 7, 1);
  INSERT INTO public.subprodutos (id, nome, controla_estoque, tenant_id) VALUES
    ('5a174000-0000-0000-0000-000000000001', 'Guardanapo 174', true, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.estoque_subprodutos (subproduto_id, tenant_id, quantidade, minimo) VALUES
    ('5a174000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 1, 0);
$$;

-- Uma venda do balcão gravada, como a registrar_venda_completa gravaria: os
-- itens são {"product_id", "nome", "qtd", "composicao"}.
CREATE OR REPLACE FUNCTION teste.venda174(p_id text, p_tenant uuid, p_itens jsonb) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.vendas (id, comanda, total, tenant_id) VALUES (p_id, 'C174', 10, p_tenant);
  INSERT INTO public.venda_itens (venda_id, product_id, nome, preco, qtd, tenant_id, composicao)
  SELECT p_id, (i ->> 'product_id')::bigint, i ->> 'nome', 10, (i ->> 'qtd')::numeric, p_tenant, i -> 'composicao'
    FROM jsonb_array_elements(p_itens) i;
$$;

-- 1. O defeito (QA g2): o Pastel com saldo zero é vendido e a venda é
-- cancelada. A baixa não tira nada (o saldo trava em zero), e o cancelamento
-- punha 1 no estoque, uma unidade que nunca entrou.
BEGIN;
SELECT teste.funcionarios174();
SELECT teste.catalogo174();
SELECT teste.venda174(:V1, :A, '[{"product_id": 17401, "nome": "Pastel 174", "qtd": 1}]');
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.baixa174(17401, 1, :V1) = '0', '1. a venda do Pastel com saldo zero deixa o saldo em zero');
RESET ROLE;
SELECT teste.conferir((teste.baixa_registrada174(teste.chave174(:V1, 17401)) ->> 'qtd')::numeric = 1
                      AND (teste.baixa_registrada174(teste.chave174(:V1, 17401)) ->> 'saiu')::numeric = 0,
  '1. a baixa com saldo zero registra que nada saiu do saldo (o defeito: guardava só a quantidade pedida)');
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r174_1 AS SELECT teste.cancela174(:V1, 'cliente desistiu', 'senha-do-gil-174') AS r;
RESET ROLE;
SELECT teste.conferir((SELECT r ->> 'cancelada' = 'true' AND r ->> 'autorizado_por' = 'Gil Gerente 174' FROM r174_1)
                      AND teste.saldo174(17401) = 0,
  '1. cancelar a venda feita com saldo zero não põe unidade nenhuma no estoque (o defeito: punha 1)');
SELECT teste.conferir((SELECT (teste.item174(r, 'nao_saiu', 17401) ->> 'quantidade')::numeric = 1
                              AND teste.item174(r, 'nao_saiu', 17401) ->> 'nome' = 'Pastel 174'
                              AND teste.tamanho174(r, 'devolvido') = 0 AND teste.tamanho174(r, 'a_conferir') = 0
                              AND (r -> 'estoque' ->> 'baixas_da_venda')::integer = 1 FROM r174_1),
  '1. a resposta diz que o Pastel não voltou porque a venda não tinha tirado do saldo');
SELECT teste.conferir(teste.devolucoes174(:V1) = 0, '1. nenhuma devolução gravada: nada saiu, nada volta');
SELECT teste.conferir((SELECT cancelada AND cancelada_por = 'Carla do Caixa 174' FROM public.vendas WHERE id = :V1),
  '1. a venda fica cancelada como na cancelar_venda_fechada, com quem estava logado');
ROLLBACK;

-- 2. Com saldo: a baixa tira 2 Cocas de 5, e cancelar devolve as 2, com a
-- trilha da devolução ligada à venda.
BEGIN;
SELECT teste.funcionarios174();
SELECT teste.catalogo174();
SELECT teste.venda174(:V2, :A, '[{"product_id": 17402, "nome": "Coca 174", "qtd": 2}]');
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.baixa174(17402, 2, :V2) = '3', '2. a venda de 2 Cocas com saldo 5 deixa 3');
RESET ROLE;
SELECT teste.conferir((teste.baixa_registrada174(teste.chave174(:V2, 17402)) ->> 'saiu')::numeric = 2,
  '2. a baixa registra que saíram 2');
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r174_2 AS SELECT teste.cancela174(:V2, 'cliente desistiu', 'senha-do-gil-174') AS r;
RESET ROLE;
SELECT teste.conferir(teste.saldo174(17402) = 5, '2. cancelar devolve as 2 Cocas: o saldo volta a 5');
SELECT teste.conferir((SELECT (teste.item174(r, 'devolvido', 17402) ->> 'quantidade')::numeric = 2
                              AND (teste.item174(r, 'devolvido', 17402) ->> 'saldo')::numeric = 5
                              AND (teste.item174(r, 'devolvido', 17402) ->> 'minimo')::numeric = 1
                              AND teste.tamanho174(r, 'nao_saiu') = 0 FROM r174_2),
  '2. a resposta traz o que voltou, o saldo e o mínimo de agora, para a tela atualizar na hora');
SELECT teste.conferir((SELECT count(*) = 1 FROM public.estoque_baixas_aplicadas
                        WHERE to_jsonb(estoque_baixas_aplicadas) ->> 'baixa_op_id' = teste.chave174(:V2, 17402)::text
                          AND tipo = 'devolucao' AND qtd = 2 AND produto_id = 17402
                          AND to_jsonb(estoque_baixas_aplicadas) ->> 'venda_id' = :V2 AND tenant_id = :A),
  '2. a devolução fica gravada, com a quantidade, o produto, a venda e a baixa que ela devolveu');
ROLLBACK;

-- 3. A baixa que tirou só parte: o Pastel tinha 0,5 e a venda levou 2. Depois
-- chegou mercadoria (10). Cancelar devolve só o 0,5 que a venda tirou.
BEGIN;
SELECT teste.funcionarios174();
SELECT teste.catalogo174();
UPDATE public.estoque SET quantidade = 0.5 WHERE produto_id = 17401;
SELECT teste.venda174(:V3, :A, '[{"product_id": 17401, "nome": "Pastel 174", "qtd": 2}]');
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.baixa174(17401, 2, :V3) = '0', '3. a venda de 2 com saldo 0,5 deixa o saldo em zero');
-- A mercadoria entra pelo gerente: a entrada sem senha é só da gestão desde a
-- 20270512 (TD037).
SELECT teste.como174('gerente', :A, 'c1740000-0000-0000-0000-00000000000b');
SELECT public.entrada_estoque(17401, 10, NULL);
SELECT teste.como174('caixa', :A, :CARLA);
CREATE TEMP TABLE r174_3 AS SELECT teste.cancela174(:V3, 'erro de lançamento', 'senha-do-gil-174') AS r;
RESET ROLE;
SELECT teste.conferir((teste.baixa_registrada174(teste.chave174(:V3, 17401)) ->> 'saiu')::numeric = 0.5,
  '3. a baixa registra que saiu só 0,5');
SELECT teste.conferir(teste.saldo174(17401) = 10.5
                      AND (SELECT (teste.item174(r, 'devolvido', 17401) ->> 'quantidade')::numeric = 0.5 FROM r174_3),
  '3. cancelar devolve só o 0,5 que saiu, por cima da mercadoria que chegou depois (10 + 0,5)');
ROLLBACK;

-- 4. Combo e escolhas da venda do balcão: o Pastel é o principal (saldo zero),
-- o combo leva 2 Molhos (saldo 5) e a escolha é uma Batata (saldo 1, o id em
-- texto, como o app grava). O Guardanapo do combo é subproduto: baixa, mas não
-- volta no cancelamento (não há entrada de subproduto).
BEGIN;
SELECT teste.funcionarios174();
SELECT teste.catalogo174();
SELECT teste.venda174(:V4, :A, '[{"product_id": 17401, "nome": "Combo Pastel 174", "qtd": 1,
  "composicao": {"produtos": [{"id": 17404, "quantidade": 2, "nome": "Molho 174"}],
                 "escolhas": [{"produtoId": "17403", "qtd": 1, "nome": "Batata 174"}]}}]');
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.baixa174(17401, 1, :V4) = '0' AND teste.baixa174(17404, 2, :V4) = '3'
                      AND teste.baixa174(17403, 1, :V4) = '0',
  '4. a venda do combo baixa o principal, o produto do combo e a escolha, cada um pela chave da venda');
SELECT teste.conferir((SELECT quantidade FROM public.baixar_estoque_subproduto(:SUB, 1, gen_random_uuid())) = 0,
  '4. o Guardanapo do combo baixa de 1 para 0');
CREATE TEMP TABLE r174_4 AS SELECT teste.cancela174(:V4, 'cliente desistiu', 'senha-do-gil-174') AS r;
RESET ROLE;
SELECT teste.conferir(teste.saldo174(17401) = 0 AND teste.saldo174(17404) = 5 AND teste.saldo174(17403) = 1,
  '4. cancelar devolve os 2 Molhos e a Batata que saíram, e o Pastel, que não saiu, não volta');
SELECT teste.conferir((SELECT teste.tamanho174(r, 'devolvido') = 2 AND teste.tamanho174(r, 'nao_saiu') = 1
                              AND teste.item174(r, 'nao_saiu', 17401) IS NOT NULL
                              AND (teste.item174(r, 'devolvido', 17403) ->> 'quantidade')::numeric = 1 FROM r174_4),
  '4. a resposta separa o que voltou do que não tinha saído');
SELECT teste.conferir(teste.saldo_sub174(:SUB) = 0, '4. o subproduto do combo não volta, como a regra diz');
ROLLBACK;

-- 5. Uma vez só.
BEGIN;
SELECT teste.funcionarios174();
SELECT teste.catalogo174();
SELECT teste.venda174(:V2, :A, '[{"product_id": 17402, "nome": "Coca 174", "qtd": 2}]');
SELECT teste.venda174(:V5, :A, '[{"product_id": 17402, "nome": "Coca 174", "qtd": 1}]');
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.baixa174(17402, 2, :V2);
SELECT teste.cancela174(:V2, 'cliente desistiu', 'senha-do-gil-174');
SELECT teste.conferir(teste.cancela174(:V2, 'de novo', 'senha-do-gil-174') ->> 'erro' = 'GMC01 Esta venda já foi cancelada.',
  '5. cancelar de novo (a resposta que se perdeu, a outra aba) é recusado com GMC01');
RESET ROLE;
SELECT teste.conferir(teste.saldo174(17402) = 5 AND teste.devolucoes174(:V2) = 1,
  '5. e não devolve de novo: o saldo continua 5, com uma devolução só');
-- A devolução repetida por dentro (o que a trava da venda já impede) não soma:
-- cada baixa tem uma devolução só em cada estabelecimento (ajuste 2).
SELECT teste.como174('caixa', :A, :CARLA);
SELECT teste.conferir((public.estoque_devolver_da_venda(:V2) -> 'ja_devolvido' -> 0 ->> 'produto_id') = '17402'
                      AND teste.saldo174(17402) = 5,
  '5. a devolução da mesma baixa repetida não soma de novo');
-- A venda cancelada antes de a baixa da fila chegar (outro aparelho cancelou
-- enquanto este estava sem internet): a baixa que chega depois não desconta.
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r174_5 AS SELECT teste.cancela174(:V5, 'cliente desistiu', 'senha-do-gil-174') AS r;
SELECT teste.conferir(teste.baixa174(17402, 1, :V5) = '5',
  '5. a baixa da fila que chega depois do cancelamento não desconta (a venda já foi cancelada)');
RESET ROLE;
SELECT teste.conferir((SELECT (r -> 'estoque' ->> 'baixas_da_venda')::integer = 0 FROM r174_5) AND teste.saldo174(17402) = 5,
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
SELECT teste.funcionarios174();
INSERT INTO public.estoque (produto_id, tenant_id, quantidade, minimo) VALUES (101, :A, 0, 1), (102, :A, 5, 1)
ON CONFLICT (produto_id) DO UPDATE SET quantidade = EXCLUDED.quantidade, minimo = EXCLUDED.minimo;
INSERT INTO public.estoque_subprodutos (subproduto_id, tenant_id, quantidade, minimo)
VALUES ('5a000000-0000-0000-0000-000000000001', :A, 10, 0)
ON CONFLICT (subproduto_id) DO UPDATE SET quantidade = 10;
SELECT teste.pedido_em_rota('d1740000-0000-0000-0000-000000000001', :A, 'E174', 'pix', NULL, 60);
INSERT INTO public.delivery_pedido_itens (tenant_id, pedido_id, produto_id, combo_id, nome, qtd, preco_unit, complementos) VALUES
  (:A, 'd1740000-0000-0000-0000-000000000001', 101, NULL, 'Hambúrguer A', 1, 30, '[]'),
  (:A, 'd1740000-0000-0000-0000-000000000001', NULL, 'c0000000-0000-0000-0000-0000000000c1', 'Combo A', 1, 25, '[]');
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r174_6v AS SELECT public.registrar_venda_delivery('d1740000-0000-0000-0000-000000000001') AS r;
RESET ROLE;
SELECT teste.conferir(teste.saldo174(101) = 0 AND teste.saldo174(102) = 4
                      AND (SELECT quantidade = 8 FROM public.estoque_subprodutos WHERE subproduto_id = '5a000000-0000-0000-0000-000000000001'),
  '6. a venda do delivery baixa o Refrigerante e as Batatas; o Hambúrguer estava em zero');
SELECT teste.conferir((teste.baixa_registrada174(md5('delivery:' || (SELECT r ->> 'venda_id' FROM r174_6v) || ':produto:101')::uuid) ->> 'saiu')::numeric = 0,
  '6. a baixa do delivery também registra o que saiu (nada, no Hambúrguer)');
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r174_6 AS SELECT teste.cancela174((SELECT r ->> 'venda_id' FROM r174_6v), 'cliente não recebeu', 'senha-do-gil-174') AS r;
RESET ROLE;
SELECT teste.conferir((SELECT r ->> 'cancelada' = 'true' FROM r174_6) AND teste.saldo174(101) = 0 AND teste.saldo174(102) = 5,
  '6. cancelar a venda do delivery devolve o Refrigerante do combo e não põe Hambúrguer que não saiu');
SELECT teste.conferir((SELECT quantidade = 8 FROM public.estoque_subprodutos WHERE subproduto_id = '5a000000-0000-0000-0000-000000000001'),
  '6. as Batatas do combo (subproduto) não voltam');
ROLLBACK;

-- 7. A venda sem baixa ligada: feita antes desta versão do app, com a chave
-- aleatória. Ninguém sabe quanto a baixa dela tirou: nada volta sozinho, e a
-- tela pede para conferir. A baixa de antes da migration (ligada, mas sem o
-- que saiu) também vai para conferir, com a quantidade pedida.
BEGIN;
SELECT teste.funcionarios174();
SELECT teste.catalogo174();
SELECT teste.venda174(:V6, :A, '[{"product_id": 17402, "nome": "Coca 174", "qtd": 1}]');
SELECT teste.venda174(:V7, :A, '[{"product_id": 17402, "nome": "Coca 174", "qtd": 1}]');
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT public.baixar_estoque(17402, 1, gen_random_uuid());
RESET ROLE;
INSERT INTO public.estoque_baixas_aplicadas (op_id, tenant_id, produto_id, qtd, tipo)
VALUES (teste.chave174(:V7, 17402), :A, 17402, 1, 'baixa');
UPDATE public.estoque SET quantidade = 3 WHERE produto_id = 17402;
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r174_7a AS SELECT teste.cancela174(:V6, 'cliente desistiu', 'senha-do-gil-174') AS r;
CREATE TEMP TABLE r174_7b AS SELECT teste.cancela174(:V7, 'cliente desistiu', 'senha-do-gil-174') AS r;
RESET ROLE;
SELECT teste.conferir((SELECT r ->> 'cancelada' = 'true' AND (r -> 'estoque' ->> 'baixas_da_venda')::integer = 0
                              AND teste.tamanho174(r, 'devolvido') = 0 FROM r174_7a),
  '7. a venda sem baixa ligada é cancelada, e o banco diz que não achou baixa dela');
SELECT teste.conferir((SELECT (teste.item174(r, 'a_conferir', 17402) ->> 'quantidade')::numeric = 1
                              AND teste.tamanho174(r, 'devolvido') = 0 FROM r174_7b),
  '7. a baixa sem o que saiu vai para conferir, com a quantidade pedida');
SELECT teste.conferir(teste.saldo174(17402) = 3 AND teste.devolucoes174(:V6) = 0 AND teste.devolucoes174(:V7) = 0,
  '7. nenhuma das duas põe nada no estoque sozinha');
ROLLBACK;

-- 8. Outro estabelecimento.
BEGIN;
SELECT teste.funcionarios174();
SELECT teste.catalogo174();
SELECT teste.venda174(:V2, :A, '[{"product_id": 17402, "nome": "Coca 174", "qtd": 2}]');
SELECT teste.venda174(:V8, :A, '[{"product_id": 17402, "nome": "Coca 174", "qtd": 1,
  "composicao": {"produtos": [{"id": 17491, "quantidade": 1, "nome": "Pastel B 174"}], "escolhas": []}}]');
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.baixa174(17402, 2, :V2);
SELECT teste.conferir(teste.baixa174(17491, 1, :V8) = 'P0001 Esse item é de outro estabelecimento e não pode ser usado aqui.',
  '8. a baixa do produto da outra loja, pela venda de A, é recusada');
RESET ROLE;
SELECT teste.conferir(teste.saldo174(17491) = 7 AND teste.baixa_registrada174(teste.chave174(:V8, 17491)) IS NULL,
  '8. o saldo da loja B fica intacto, e nenhuma baixa fica registrada');
-- A loja B não cancela a venda de A, nem com a senha do gerente dela.
SELECT teste.como174('caixa', :B, :BIA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.cancela174(:V2, 'invasão', 'senha-do-beto-174') ->> 'erro' = 'P0002 Venda não encontrada neste estabelecimento.',
  '8. a caixa da loja B não cancela a venda de A');
RESET ROLE;
SELECT teste.conferir(teste.saldo174(17402) = 3 AND (SELECT cancelada IS NOT TRUE FROM public.vendas WHERE id = :V2),
  '8. e nada muda em A');
-- Uma baixa com a chave da venda de A gravada na loja B (dado forjado) não
-- volta em A nem em B.
INSERT INTO public.estoque_baixas_aplicadas (op_id, tenant_id, produto_id, qtd, saiu, tipo)
VALUES (teste.chave174(:V8, 17402), :B, 17402, 3, 3, 'baixa');
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r174_8 AS SELECT teste.cancela174(:V8, 'cliente desistiu', 'senha-do-gil-174') AS r;
RESET ROLE;
SELECT teste.conferir(teste.saldo174(17402) = 3 AND teste.saldo174(17491) = 7
                      AND (SELECT teste.item174(r, 'sem_baixa', 17491) IS NOT NULL AND teste.tamanho174(r, 'devolvido') = 0 FROM r174_8),
  '8. cancelar a venda de A não devolve a baixa gravada em B nem põe nada no produto de B');
ROLLBACK;

-- 9. Quem não pode.
CREATE OR REPLACE FUNCTION teste.mensalidade_bloqueada174(p_tenant uuid, p_bloqueada boolean) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
  VALUES (p_tenant, CASE WHEN p_bloqueada THEN 'cancelado' ELSE 'ativo' END, current_date + 30, 3)
  ON CONFLICT (tenant_id) DO UPDATE SET status = EXCLUDED.status, data_vencimento = EXCLUDED.data_vencimento;
$$;
BEGIN;
SELECT teste.funcionarios174();
SELECT teste.catalogo174();
SELECT teste.venda174(:V2, :A, '[{"product_id": 17402, "nome": "Coca 174", "qtd": 2}]');
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.baixa174(17402, 2, :V2);
SELECT teste.conferir(teste.cancela174(:V2, 'cliente desistiu', 'senha-errada') = '{"cancelada": false, "recusa": "senha_incorreta", "mensagem": "Senha incorreta. Apenas admin ou gerente pode cancelar vendas."}'::jsonb,
  '9. a senha errada devolve a recusa da cancelar_venda_fechada, sem cancelar');
SELECT teste.conferir(teste.recusa174($$SELECT public.estoque_devolver_da_venda('c1740000-0000-4000-8000-000000000002')$$) LIKE '42501 %',
  '9. a função que devolve fica fechada ao app (só o cancelamento a chama)');
SELECT teste.como174('garcom', :A, :GABI);
SELECT teste.conferir(teste.cancela174(:V2, 'cliente desistiu', 'senha-do-gil-174') ->> 'erro' = '42501 Seu usuário não pode cancelar vendas.',
  '9. o garçom não cancela, nem com a senha do gerente');
RESET ROLE;
SELECT teste.conferir(teste.saldo174(17402) = 3 AND (SELECT cancelada IS NOT TRUE FROM public.vendas WHERE id = :V2),
  '9. nada mudou com as recusas');
SELECT teste.mensalidade_bloqueada174(:A, true);
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.cancela174(:V2, 'cliente desistiu', 'senha-do-gil-174') ->> 'erro' = '42501 O estabelecimento está bloqueado pela mensalidade.',
  '9. a loja bloqueada pela mensalidade não cancela nem devolve');
RESET ROLE;
SELECT teste.conferir(teste.saldo174(17402) = 3, '9. o saldo fica como estava');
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
SELECT teste.funcionarios174();
SELECT teste.catalogo174();
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT public.baixar_estoque_subproduto(:SUB, 3, 'b1740000-0000-0000-0000-000000000010');
RESET ROLE;
SELECT teste.conferir((teste.baixa_registrada174('b1740000-0000-0000-0000-000000000010') ->> 'saiu')::numeric = 1
                      AND (teste.baixa_registrada174('b1740000-0000-0000-0000-000000000010') ->> 'qtd')::numeric = 3
                      AND teste.saldo_sub174(:SUB) = 0,
  '10. a baixa de 3 Guardanapos com saldo 1 registra que saiu 1');
ROLLBACK;

-- 12. As bordas da devolução: a venda que não foi cancelada não devolve nada,
-- e o produto que perdeu a linha de estoque depois da venda vai para conferir,
-- sem devolução gravada.
BEGIN;
SELECT teste.funcionarios174();
SELECT teste.catalogo174();
SELECT teste.venda174(:V2, :A, '[{"product_id": 17402, "nome": "Coca 174", "qtd": 2}]');
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.baixa174(17402, 2, :V2);
RESET ROLE;
SELECT teste.conferir(teste.recusa174($$SELECT public.estoque_devolver_da_venda('c1740000-0000-4000-8000-000000000002')$$)
                        = '22023 Só a venda cancelada deste estabelecimento devolve o estoque.'
                      AND teste.saldo174(17402) = 3,
  '12. a venda que não foi cancelada não devolve nada');
DELETE FROM public.estoque WHERE produto_id = 17402;
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r174_12 AS SELECT teste.cancela174(:V2, 'cliente desistiu', 'senha-do-gil-174') AS r;
RESET ROLE;
SELECT teste.conferir((SELECT r ->> 'cancelada' = 'true' AND (teste.item174(r, 'a_conferir', 17402) ->> 'quantidade')::numeric = 2
                              AND teste.tamanho174(r, 'devolvido') = 0 FROM r174_12)
                      AND teste.devolucoes174(:V2) = 0 AND teste.saldo174(17402) IS NULL,
  '12. o produto sem a linha de estoque vai para conferir, sem devolução gravada');
ROLLBACK;

-- 13. A devolução que falha (ajuste 1 da revisão): a venda fica cancelada, nada
-- volta, e a resposta traz o código do erro para o app avisar a equipe, nunca a
-- mensagem. A falha é provocada trocando a devolução por uma que estoura, só
-- dentro desta transação (o ROLLBACK traz a de verdade de volta).
BEGIN;
SELECT teste.funcionarios174();
SELECT teste.catalogo174();
SELECT teste.venda174(:V2, :A, '[{"product_id": 17402, "nome": "Coca 174", "qtd": 2}]');
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.baixa174(17402, 2, :V2);
RESET ROLE;
CREATE OR REPLACE FUNCTION public.estoque_devolver_da_venda(p_venda_id text) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'texto do erro que não sai 174' USING ERRCODE = '22P02';
END $$;
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r174_13 AS SELECT teste.cancela174(:V2, 'cliente desistiu', 'senha-do-gil-174') AS r;
RESET ROLE;
SELECT teste.conferir((SELECT r ->> 'cancelada' = 'true' AND r -> 'estoque' = '{"falhou": true, "codigo": "22P02"}'::jsonb FROM r174_13),
  '13. a devolução que falhou deixa a venda cancelada e responde o código do erro');
SELECT teste.conferir((SELECT position('texto do erro' in r::text) = 0 FROM r174_13),
  '13. a mensagem do erro não vai na resposta');
SELECT teste.conferir(teste.saldo174(17402) = 3 AND teste.devolucoes174(:V2) = 0
                      AND (SELECT cancelada FROM public.vendas WHERE id = :V2),
  '13. nada volta ao estoque, e a venda continua cancelada');
ROLLBACK;

-- 13. (continuação, revisão da integração) A falha no meio da devolução, aqui
-- um gatilho que estoura ao mexer no estoque, desfaz só a devolução: as marcas
-- da baixa que ainda não chegou ficam, e a baixa do Molho que estava na fila
-- sem internet chega depois e não desconta. Antes, a falha levava as marcas
-- junto, e a baixa atrasada descontava de uma venda cancelada.
BEGIN;
SELECT teste.funcionarios174();
SELECT teste.catalogo174();
SELECT teste.venda174(:V2, :A, '[{"product_id": 17402, "nome": "Coca 174", "qtd": 2}, {"product_id": 17404, "nome": "Molho 174", "qtd": 1}]');
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.baixa174(17402, 2, :V2);
RESET ROLE;
CREATE FUNCTION teste.estoura174() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'texto do erro que não sai 174' USING ERRCODE = '22P02';
END $$;
CREATE TRIGGER estoura174 BEFORE UPDATE ON public.estoque FOR EACH ROW EXECUTE FUNCTION teste.estoura174();
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r174_13b AS SELECT teste.cancela174(:V2, 'cliente desistiu', 'senha-do-gil-174') AS r;
RESET ROLE;
DROP TRIGGER estoura174 ON public.estoque;
SELECT teste.conferir((SELECT r ->> 'cancelada' = 'true' AND r -> 'estoque' = '{"falhou": true, "codigo": "22P02"}'::jsonb
                              AND position('texto do erro' in r::text) = 0 FROM r174_13b)
                      AND teste.saldo174(17402) = 3 AND teste.devolucoes174(:V2) = 0,
  '13. a falha no meio da devolução responde só o código, e nada volta');
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.baixa174(17404, 1, :V2);
RESET ROLE;
SELECT teste.conferir(teste.saldo174(17404) = 5,
  '13. e as marcas ficam: a baixa do Molho que chega depois do cancelamento não desconta');
ROLLBACK;

-- 14. A consulta dos cancelamentos de antes (ajuste 1 da revisão), rodada
-- exatamente como está no spec. A trilha do caminho de antes é gravada direto
-- (com as datas no passado, sem os gatilhos): o cancelamento pela
-- cancelar_venda_fechada e, logo depois, a entrada da quantidade vendida pela
-- entrada_estoque, com chave.
\set residuos `sh :'raiz'/scripts/cenarios-banco/consulta-do-doc.sh :'raiz'/specs/cancelar-venda-devolve-o-que-saiu.md '### A consulta dos cancelamentos de antes'`
CREATE OR REPLACE FUNCTION teste.residuos174(p_sql text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE 'CREATE TEMP TABLE res174 ON COMMIT DROP AS ' || regexp_replace(p_sql, ';\s*$', '');
END $$;
BEGIN;
SELECT teste.catalogo174();
SET LOCAL session_replication_role = replica;
-- V1: o Pastel do defeito (nada entrou antes da venda, o cancelamento pôs 1).
-- V2: a Coca, que teve entrada antes e foi vendida; ninguém sabe se o saldo
--     estava zerado na hora (o caso que a marca não pega).
-- V3: a Batata, com uma nota importada no mesmo minuto da entrada que caiu na
--     janela do cancelamento.
-- V4: o Molho, cancelado pelo caminho novo (a devolução é 'devolucao').
-- V5: a venda que não foi cancelada, com uma entrada no mesmo horário.
INSERT INTO public.vendas (id, comanda, total, tenant_id, at, cancelada, cancelada_em)
SELECT v.id, 'C174', 10, :A, now() - interval '3 hours', v.cancelada, CASE WHEN v.cancelada THEN now() - interval '2 hours' END
  FROM (VALUES (:V1, true), (:V2, true), (:V3, true), (:V4, true), (:V5, false)) v(id, cancelada);
INSERT INTO public.venda_itens (venda_id, product_id, nome, preco, qtd, tenant_id) VALUES
  (:V1, 17401, 'Pastel 174', 10, 1, :A), (:V2, 17402, 'Coca 174', 6, 1, :A), (:V3, 17403, 'Batata 174', 8, 1, :A),
  (:V4, 17404, 'Molho 174', 2, 1, :A), (:V5, 17402, 'Coca 174', 6, 1, :A);
INSERT INTO public.estoque_baixas_aplicadas (op_id, tenant_id, produto_id, qtd, tipo, aplicada_em) VALUES
  ('e1740000-0000-0000-0000-000000000001', :A, 17402, 5, 'entrada', now() - interval '5 hours'),
  ('e1740000-0000-0000-0000-000000000002', :A, 17401, 1, 'entrada', now() - interval '2 hours' + interval '5 seconds'),
  ('e1740000-0000-0000-0000-000000000003', :A, 17402, 1, 'entrada', now() - interval '2 hours' + interval '5 seconds'),
  ('e1740000-0000-0000-0000-000000000004', :A, 17403, 4, 'entrada', now() - interval '2 hours' + interval '3 minutes'),
  ('e1740000-0000-0000-0000-000000000005', :A, 17404, 1, 'devolucao', now() - interval '2 hours' + interval '5 seconds');
INSERT INTO public.estoque_entradas (product_id, quantidade, tenant_id, created_at)
VALUES (17403, 4, :A, now() - interval '2 hours' + interval '3 minutes');
SET LOCAL session_replication_role = origin;
SELECT teste.residuos174(:'residuos');
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(nada_entrou_antes_da_venda AND NOT nota_no_mesmo_minuto AND entrou_perto_do_cancelamento = 1)
                         FROM res174 WHERE venda_id = :V1),
  '14. a consulta acha o Pastel do defeito e marca que nada tinha entrado antes da venda');
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(NOT nada_entrou_antes_da_venda AND NOT nota_no_mesmo_minuto)
                         FROM res174 WHERE venda_id = :V2),
  '14. a Coca, que já tinha tido entrada, também aparece, com a marca falsa (falso não quer dizer certo: é contada)');
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(nota_no_mesmo_minuto) FROM res174 WHERE venda_id = :V3),
  '14. a entrada com uma nota do mesmo produto no mesmo minuto vem marcada na coluna da nota');
SELECT teste.conferir((SELECT count(*) = 0 FROM res174 WHERE venda_id IN (:V4, :V5)),
  '14. a devolução do caminho novo e a venda que não foi cancelada não aparecem');
ROLLBACK;

-- 15. A chave é de cada estabelecimento (ajuste 2 da revisão; achados S-1 e
-- B-01 da revisão de segurança). A chave de estoque_baixas_aplicadas (op_id)
-- era uma só para todos os estabelecimentos (20260830) até a 20270512, que a
-- fez (tenant_id, op_id) (TD085, cenário 202), e a baixar_estoque e a
-- entrada_estoque gravam a chave que receberem.
-- Antes do ajuste 2, a devolução gravava a chave md5('devolucao:<chave da
-- baixa>'), que qualquer um refazia sabendo o id da venda e o do produto: a
-- linha plantada antes fazia o cancelamento responder 'já tinha voltado',
-- sem devolver nada e sem pedir conferência. E a baixa de A, chegando com a
-- chave que B ocupou antes, passava calada, sem descontar.
BEGIN;
SELECT teste.funcionarios174();
SELECT teste.catalogo174();
SELECT teste.venda174(:V2, :A, '[{"product_id": 17402, "nome": "Coca 174", "qtd": 2}]');
SELECT teste.venda174(:V3, :A, '[{"product_id": 17402, "nome": "Coca 174", "qtd": 1}]');
SELECT teste.venda174(:V4, :A, '[{"product_id": 17402, "nome": "Coca 174", "qtd": 1}]');
SELECT teste.venda174(:V9, :A, '[{"product_id": 17402, "nome": "Coca 174", "qtd": 1}]');
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.baixa174(17402, 2, :V2);
SELECT teste.baixa174(17402, 1, :V3);
SELECT teste.baixa174(17402, 1, :V4);
RESET ROLE;
SELECT teste.conferir(teste.saldo174(17402) = 1, '15. as três vendas de Coca da loja A baixam 4 de 5');
-- A caixa da loja B, sabendo o id de V2, planta a chave da devolução dela com
-- o Pastel da própria loja B.
SELECT teste.como174('caixa', :B, :BIA); SET LOCAL ROLE authenticated;
SELECT public.baixar_estoque(17491, 1, md5('devolucao:' || teste.chave174(:V2, 17402))::uuid);
-- A caixa da loja A, sem senha, planta a de V3 pela baixa (com o Molho), e o
-- gerente a de V4 pela entrada (a entrada sem senha é só da gestão desde a
-- 20270512, TD037).
SELECT teste.como174('caixa', :A, :CARLA);
SELECT public.baixar_estoque(17404, 1, md5('devolucao:' || teste.chave174(:V3, 17402))::uuid);
SELECT teste.como174('gerente', :A, 'c1740000-0000-0000-0000-00000000000b');
SELECT public.entrada_estoque(17404, 1, md5('devolucao:' || teste.chave174(:V4, 17402))::uuid);
SELECT teste.como174('caixa', :A, :CARLA);
CREATE TEMP TABLE r174_15 AS
  SELECT v.id, teste.cancela174(v.id, 'cliente desistiu', 'senha-do-gil-174') AS r
    FROM (VALUES (:V2), (:V3), (:V4)) v(id);
RESET ROLE;
SELECT teste.conferir((SELECT bool_and(r ->> 'cancelada' = 'true'
                                       AND teste.tamanho174(r, 'ja_devolvido') = 0
                                       AND teste.tamanho174(r, 'a_conferir') = 0) FROM r174_15),
  '15. a chave plantada antes, pela loja B, pela caixa ou pelo gerente de A, não faz o cancelamento dizer que já tinha voltado');
SELECT teste.conferir((SELECT (teste.item174(r, 'devolvido', 17402) ->> 'quantidade')::numeric = 2 FROM r174_15 WHERE id = :V2)
                      AND (SELECT bool_and((teste.item174(r, 'devolvido', 17402) ->> 'quantidade')::numeric = 1) FROM r174_15 WHERE id <> :V2)
                      AND teste.saldo174(17402) = 5,
  '15. as três vendas devolvem o que saiu: a Coca de A volta a 5');
SELECT teste.conferir(teste.devolucoes174(:V2) = 1 AND teste.devolucoes174(:V3) = 1 AND teste.devolucoes174(:V4) = 1
                      AND NOT EXISTS (SELECT 1 FROM public.estoque_baixas_aplicadas
                                       WHERE tipo = 'devolucao' AND tenant_id IS DISTINCT FROM :A),
  '15. cada devolução fica gravada uma vez, na loja A');
SELECT teste.conferir(teste.saldo174(17491) = 6 AND teste.saldo174(17404) = 5,
  '15. o que cada um plantou mexeu só na própria loja: o Pastel de B foi de 7 para 6, o Molho de A foi e voltou');
-- A chave da baixa: a loja B ocupa antes a chave da baixa de V9 (A), com o
-- produto dela. Até a 20270512 a baixa de A que chegava com essa chave era
-- recusada e avisava (a chave era uma só para todas as lojas). Desde ela
-- (TD085) a chave é de cada estabelecimento: a baixa de A desconta em A, e a
-- recusa deixou de existir porque o caso ficou impossível.
SELECT teste.como174('caixa', :B, :BIA); SET LOCAL ROLE authenticated;
SELECT public.baixar_estoque(17491, 1, teste.chave174(:V9, 17402));
SELECT teste.como174('caixa', :A, :CARLA);
SELECT teste.conferir(teste.baixa174(17402, 1, :V9) = '4',
  '15. a baixa de A com a chave que a loja B usou antes desconta em A (20270512: a chave é de cada estabelecimento)');
-- E a loja B, com a chave de uma baixa de A (a de V2), baixa só o que é dela.
SELECT teste.como174('caixa', :B, :BIA);
SELECT teste.conferir(teste.recusa174(format('SELECT public.baixar_estoque(17491, 1, %L::uuid)', teste.chave174(:V2, 17402))) IS NULL,
  '15. a baixa da loja B com a chave de uma baixa de A baixa o Pastel de B');
-- O mesmo na baixa do subproduto.
SELECT public.baixar_estoque(17491, 1, 'b1740000-0000-0000-0000-000000000015');
SELECT teste.como174('caixa', :A, :CARLA);
SELECT teste.conferir(teste.recusa174(format('SELECT public.baixar_estoque_subproduto(%L, 1, %L)', :SUB, 'b1740000-0000-0000-0000-000000000015')) IS NULL,
  '15. a baixa do subproduto de A com a chave que a loja B usou também desconta em A');
CREATE TEMP TABLE r174_15b AS SELECT teste.cancela174(:V9, 'cliente desistiu', 'senha-do-gil-174') AS r;
RESET ROLE;
SELECT teste.conferir((SELECT r ->> 'cancelada' = 'true' AND (teste.item174(r, 'devolvido', 17402) ->> 'quantidade')::numeric = 1
                              AND teste.tamanho174(r, 'sem_baixa') = 0 AND teste.tamanho174(r, 'ja_devolvido') = 0 FROM r174_15b),
  '15. o cancelamento de V9 acha a baixa de A, e só ela: a Coca volta');
SELECT teste.conferir(teste.saldo174(17402) = 5 AND teste.saldo174(17491) = 3 AND teste.saldo_sub174(:SUB) = 0,
  '15. a Coca de A volta a 5, o Guardanapo de A desceu a baixa dele, e o Pastel de B só perdeu as unidades que a própria loja B baixou');
ROLLBACK;

-- 15. (continuação) Só conta como já devolvida a devolução deste
-- estabelecimento, desta venda e deste produto. Uma linha de devolução da
-- mesma baixa com outro produto (gravada direto na tabela, o que nenhuma
-- função faz) não vale: nada volta, e o produto vai para conferir.
BEGIN;
SELECT teste.funcionarios174();
SELECT teste.catalogo174();
SELECT teste.venda174(:V2, :A, '[{"product_id": 17402, "nome": "Coca 174", "qtd": 2}]');
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.baixa174(17402, 2, :V2);
RESET ROLE;
INSERT INTO public.estoque_baixas_aplicadas (op_id, tenant_id, produto_id, qtd, tipo, venda_id, baixa_op_id)
VALUES (gen_random_uuid(), :A, 17404, 2, 'devolucao', :V2, teste.chave174(:V2, 17402));
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r174_15c AS SELECT teste.cancela174(:V2, 'cliente desistiu', 'senha-do-gil-174') AS r;
RESET ROLE;
SELECT teste.conferir((SELECT r ->> 'cancelada' = 'true' AND teste.tamanho174(r, 'ja_devolvido') = 0
                              AND (teste.item174(r, 'a_conferir', 17402) ->> 'quantidade')::numeric = 2 FROM r174_15c)
                      AND teste.saldo174(17402) = 3,
  '15. a devolução de outro produto com a mesma baixa não vale como já devolvida: a Coca vai para conferir');
ROLLBACK;

-- 16. O cancelamento e a nota fiscal ao mesmo tempo (revisão da integração).
-- A devolução trava as linhas do estoque na ordem do produto. Até a 20270512
-- a nota travava na ordem dos itens dela: a nota [Molho, Pastel, Coca]
-- travava o Molho e esperava o Pastel, que outra sessão segura por 1,2 s; o
-- cancelamento da venda de Coca, Batata e Molho travava a Coca e esperava o
-- Molho, e o banco derrubava a devolução por impasse (que tentava de novo).
-- Desde a 20270512 (TD090) a nota trava na ordem do produto: espera o Pastel
-- sem segurar nada, e as duas entram sem impasse (a nova tentativa da
-- devolução é provada no cenário 202, bloco 11). Antes da revisão da
-- integração, a venda ficava cancelada sem devolver nada, e as marcas da
-- baixa que ainda não tinha chegado (a Batata, na fila sem internet) se
-- perdiam junto: a baixa atrasada descontava de uma venda cancelada. Os
-- dados precisam estar gravados para as outras conexões verem, e saem no fim
-- do bloco.
CREATE OR REPLACE FUNCTION teste.contagens174() RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  v_tabela text;
  v_n bigint;
  v jsonb := '{}';
BEGIN
  FOR v_tabela IN SELECT format('%I.%I', schemaname, tablename) FROM pg_tables
                   WHERE schemaname IN ('public', 'auth') ORDER BY 1 LOOP
    EXECUTE 'SELECT count(*) FROM ' || v_tabela INTO v_n;
    v := v || jsonb_build_object(v_tabela, v_n);
  END LOOP;
  RETURN v;
END $$;
CREATE OR REPLACE FUNCTION teste.terminar174(p_conexao text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_linhas integer;
  v_erro text;
BEGIN
  LOOP
    SELECT count(*) INTO v_linhas FROM teste.dblink_get_result(p_conexao, false) AS t(x text);
    v_erro := teste.dblink_error_message(p_conexao);
    IF v_erro <> 'OK' THEN
      PERFORM * FROM teste.dblink_get_result(p_conexao, false) AS t(x text);
      RETURN v_erro;
    END IF;
    IF v_linhas = 0 THEN RETURN 'OK'; END IF;
  END LOOP;
END $$;
CREATE EXTENSION IF NOT EXISTS dblink WITH SCHEMA teste;
SELECT teste.contagens174() AS contagens_de_antes174 \gset
DROP TABLE IF EXISTS teste.r174_16;
CREATE TABLE teste.r174_16 (r jsonb);
GRANT INSERT ON teste.r174_16 TO authenticated;
SELECT teste.funcionarios174();
SELECT teste.catalogo174();
SELECT teste.venda174(:V5, :A, '[{"product_id": 17402, "nome": "Coca 174", "qtd": 1}, {"product_id": 17403, "nome": "Batata 174", "qtd": 1}, {"product_id": 17404, "nome": "Molho 174", "qtd": 1}]');
BEGIN;
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.baixa174(17402, 1, :V5);
SELECT teste.baixa174(17404, 1, :V5);
COMMIT;
SELECT teste.dblink_connect(c, format('host=%s port=%s dbname=%s user=%s',
         split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port'), current_database(), current_user))
  FROM unnest(ARRAY['trava174', 'nota174', 'caixa174']) AS c;
SELECT teste.dblink_send_query('trava174', $q$ BEGIN; SELECT quantidade::text FROM public.estoque WHERE produto_id = 17401 FOR UPDATE; SELECT pg_sleep(1.2)::text; COMMIT $q$);
SELECT pg_sleep(0.1);
SELECT teste.dblink_send_query('nota174', format($q$ BEGIN; SELECT teste.como174('gerente', %L, 'c1740000-0000-0000-0000-00000000000b')::text; SET LOCAL ROLE authenticated;
  SELECT count(*)::text FROM public.importar_nota_fiscal('{"numero": "N174", "fornecedor_nome": "Fornecedor 174"}'::jsonb,
    '[{"product_id": "17404", "quantidade_estoque": "5", "descricao_xml": "MOLHO"},
      {"product_id": "17401", "quantidade_estoque": "5", "descricao_xml": "PASTEL"},
      {"product_id": "17402", "quantidade_estoque": "5", "descricao_xml": "COCA"}]'::jsonb); COMMIT $q$, :A));
SELECT pg_sleep(0.3);
SELECT teste.dblink_send_query('caixa174', format($q$ BEGIN; SELECT teste.como174('caixa', %L, %L)::text; SET LOCAL ROLE authenticated;
  INSERT INTO teste.r174_16 SELECT teste.cancela174(%L, 'cliente desistiu', 'senha-do-gil-174'); COMMIT $q$, :A, :CARLA, :V5));
SELECT teste.terminar174('trava174') AS trava174 \gset
SELECT teste.terminar174('nota174') AS nota174 \gset
SELECT teste.terminar174('caixa174') AS caixa174 \gset
SELECT teste.dblink_disconnect(c) FROM unnest(ARRAY['trava174', 'nota174', 'caixa174']) AS c;
SELECT teste.conferir(:'trava174' = 'OK' AND :'caixa174' = 'OK' AND (SELECT r ->> 'cancelada' = 'true' FROM teste.r174_16),
  '16. a venda é cancelada com a nota fiscal entrando ao mesmo tempo');
SELECT teste.conferir((SELECT r -> 'estoque' -> 'falhou' IS NULL
                              AND (teste.item174(r, 'devolvido', 17402) ->> 'quantidade')::numeric = 1
                              AND (teste.item174(r, 'devolvido', 17404) ->> 'quantidade')::numeric = 1 FROM teste.r174_16),
  '16. a devolução com a nota entrando ao mesmo tempo devolve a Coca e o Molho');
SELECT teste.conferir(:'nota174' = 'OK' AND teste.saldo174(17401) = 5 AND teste.saldo174(17402) = 10 AND teste.saldo174(17404) = 10,
  '16. e a nota entra inteira: Pastel 0 + 5, Coca e Molho 5 - 1 da venda + 5 da nota + 1 de volta');
BEGIN;
SELECT teste.como174('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.baixa174(17403, 1, :V5);
COMMIT;
SELECT teste.conferir(teste.saldo174(17403) = 1,
  '16. a baixa da Batata que estava na fila sem internet chega depois do cancelamento e não desconta');
-- Tudo o que o bloco gravou sai, para os outros cenários acharem o banco como estava.
BEGIN;
SET LOCAL session_replication_role = replica;
DELETE FROM public.estoque_entradas WHERE nota_fiscal_id IN (SELECT id FROM public.notas_fiscais WHERE tenant_id = :A AND numero = 'N174');
DELETE FROM public.notas_fiscais_itens WHERE nota_fiscal_id IN (SELECT id FROM public.notas_fiscais WHERE tenant_id = :A AND numero = 'N174');
DELETE FROM public.notas_fiscais WHERE tenant_id = :A AND numero = 'N174';
DELETE FROM public.senha_admin_tentativas WHERE auth_id::text LIKE 'c1740000-0000-0000-0000-00000000000_';
DELETE FROM public.estoque_baixas_aplicadas WHERE tenant_id = :A AND produto_id IN (17401, 17402, 17403, 17404);
DELETE FROM public.estoque WHERE produto_id IN (17401, 17402, 17403, 17404, 17491);
DELETE FROM public.estoque_subprodutos WHERE subproduto_id = :SUB;
DELETE FROM public.subprodutos WHERE id = :SUB;
DELETE FROM public.venda_itens WHERE venda_id = :V5;
DELETE FROM public.vendas WHERE id = :V5;
DELETE FROM public.products WHERE id IN (17401, 17402, 17403, 17404, 17491);
DELETE FROM public.users WHERE id BETWEEN 17401 AND 17405;
DELETE FROM auth.users WHERE id::text LIKE 'c1740000-0000-0000-0000-00000000000_';
COMMIT;
DROP TABLE teste.r174_16;
SELECT teste.contagens174() AS contagens_de_depois174 \gset
SELECT teste.conferir(:'contagens_de_antes174'::jsonb = :'contagens_de_depois174'::jsonb,
  '16. e o bloco não deixa nada gravado no banco');

-- 11. A chave que o app calcula (src/features/estoque/regras/chaveDaBaixa.test.js)
-- é a que o banco refaz.
SELECT teste.conferir(teste.chave174('c1730000-0000-4000-8000-000000000001', 17301) = '9973633d-99a1-8fd1-716c-4df8796b6ee8',
  '11. md5 da venda e do produto dá a mesma chave no app e no banco');
