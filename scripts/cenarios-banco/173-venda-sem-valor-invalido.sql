-- Cenários da 20270411 (ajuste da rodada 291): valor e quantidade de venda são
-- números de verdade, e o id da venda nova é o que o app gera.
--
-- O DEFEITO: em numeric, o Postgres trata NaN como maior que qualquer número, então
-- as travas "valor >= 0", "preco >= 0" e "qtd > 0" da 20270118 o deixavam passar.
-- Um login de caixa, pela API, gravava uma venda com pagamento "NaN" e a soma daquela
-- forma virava NaN em todo período que a incluísse. A quantidade, que não tem tamanho
-- na coluna, aceitava também infinito e um número de 131 mil algarismos, que derruba
-- o relatorio_vendas inteiro (22003): Painel e Desempenho não abriam.
--
-- O que se confere aqui:
--   1. o defeito, com as três travas tiradas: a soma vira NaN, e a quantidade enorme
--      derruba o relatório;
--   2. o caixa é recusado em cada coluna, e a venda inteira não entra;
--   3. as colunas de dinheiro de vendas já recusavam o caixa antes desta migration, e
--      por isso ficam sem trava nova;
--   4. a venda normal, e os extremos do que o app consegue mandar, continuam entrando;
--   5. a venda antiga com valor inválido não impede a migration, continua podendo ser
--      cancelada, e o reenvio dela volta "ja_existia";
--   6. o delivery fecha venda como sempre;
--   7. a consulta do dono (a do spec, lida do próprio documento) conta as linhas
--      inválidas, e só elas;
--   8. o id da venda (segundo ajuste). Sem o gatilho entrava qualquer texto, e o id vai
--      no endereço da leitura das vendas: um de 200 mil letras ou com aspa e parêntese
--      atrapalhava o caixa de todos. Agora só entram os que o app e o delivery geram, e a
--      venda antiga com id estranho continua podendo ser reenviada e cancelada.
-- A 20270411 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''

-- Executa como quem chama: o que o comando devolve, ou "SQLSTATE mensagem".
CREATE OR REPLACE FUNCTION teste.tenta173(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_resposta text;
BEGIN
  EXECUTE p_sql INTO v_resposta;
  RETURN v_resposta;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- Uma venda de R$ 10,00 pela função do app, com um campo trocado. O campo diz a
-- parte: preco e qtd são do item, valor é do pagamento, os outros são da venda.
CREATE OR REPLACE FUNCTION teste.vende173(p_id text, p_campo text DEFAULT NULL, p_valor jsonb DEFAULT NULL) RETURNS text LANGUAGE sql AS $$
  SELECT teste.tenta173(format('SELECT public.registrar_venda_completa(%L::jsonb, %L::jsonb, %L::jsonb)',
    jsonb_build_object('id', p_id, 'subtotal', 10, 'valor_taxa', 0, 'valor_ajuste', 0, 'total', 10)
      || CASE WHEN p_campo IN ('subtotal', 'valor_taxa', 'valor_ajuste', 'total') THEN jsonb_build_object(p_campo, p_valor) ELSE '{}' END,
    jsonb_build_array(jsonb_build_object('product_id', 101, 'nome', 'Prato 173', 'preco', 10, 'qtd', 1)
      || CASE WHEN p_campo IN ('preco', 'qtd') THEN jsonb_build_object(p_campo, p_valor) ELSE '{}' END),
    jsonb_build_array(jsonb_build_object('metodo', 'dinheiro', 'valor', 10)
      || CASE WHEN p_campo = 'valor' THEN jsonb_build_object(p_campo, p_valor) ELSE '{}' END)));
$$;
-- O relatório do Painel e do Desempenho, só do dia 24/12/2098, onde nenhum outro
-- cenário grava: as vendas deste cenário nascem com essa data.
CREATE OR REPLACE FUNCTION teste.relatorio173() RETURNS text LANGUAGE sql AS $$
  SELECT teste.tenta173($q$ SELECT public.relatorio_vendas('2098-12-24', '2098-12-25') $q$);
$$;
-- A venda com a data do relatório acima.
CREATE OR REPLACE FUNCTION teste.vende_no_dia173(p_id text, p_campo text DEFAULT NULL, p_valor jsonb DEFAULT NULL) RETURNS text LANGUAGE sql AS $$
  SELECT teste.tenta173(format('SELECT public.registrar_venda_completa(%L::jsonb, %L::jsonb, %L::jsonb)',
    jsonb_build_object('id', p_id, 'subtotal', 10, 'total', 10, 'at', '2098-12-24T12:00:00Z'),
    jsonb_build_array(jsonb_build_object('nome', 'Prato ' || left(p_id, 40), 'preco', 10, 'qtd', 1)
      || CASE WHEN p_campo IN ('preco', 'qtd') THEN jsonb_build_object(p_campo, p_valor) ELSE '{}' END),
    jsonb_build_array(jsonb_build_object('metodo', 'dinheiro', 'valor', 10)
      || CASE WHEN p_campo = 'valor' THEN jsonb_build_object(p_campo, p_valor) ELSE '{}' END)));
$$;
CREATE OR REPLACE FUNCTION teste.sem_as_travas173() RETURNS void LANGUAGE sql AS $$
  DROP TRIGGER venda_id_no_formato ON public.vendas;
  ALTER TABLE public.venda_itens DROP CONSTRAINT venda_itens_preco_e_numero, DROP CONSTRAINT venda_itens_qtd_e_numero;
  ALTER TABLE public.venda_pagamentos DROP CONSTRAINT venda_pagamentos_valor_e_numero;
$$;
GRANT EXECUTE ON FUNCTION teste.tenta173(text), teste.vende173(text, text, jsonb), teste.vende_no_dia173(text, text, jsonb),
  teste.relatorio173() TO anon, authenticated;

-- 1. O defeito, com as três travas e o gatilho tirados.
BEGIN;
SELECT teste.sem_as_travas173();
SELECT teste.como('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.vende_no_dia173('v173-boa') = 'gravada' AND teste.vende_no_dia173('v173-nan', 'valor', '"NaN"') = 'gravada',
  '173.1 sem a trava, o caixa grava pagamento NaN ao lado de uma venda normal');
SELECT teste.como('admin', :A);
SELECT teste.conferir(teste.relatorio173()::jsonb -> 'por_metodo' = '[{"total": "NaN", "metodo": "dinheiro"}]',
  '173.1 e a soma do dinheiro do período inteiro vira NaN');
SAVEPOINT enorme;
SELECT teste.conferir(teste.vende_no_dia173('v173-enorme', 'qtd', '"9e131071"') = 'gravada'
                      AND teste.relatorio173() = '22003 value overflows numeric format',
  '173.1 e uma quantidade enorme derruba o relatório inteiro do período');
ROLLBACK TO SAVEPOINT enorme;
SELECT teste.conferir(teste.vende_no_dia173('v173-inf', 'qtd', '"Infinity"') = 'gravada'
                      AND teste.relatorio173()::jsonb -> 'top_produtos' @> '[{"nome": "Prato v173-inf", "receita": "Infinity"}]',
  '173.1 e a quantidade infinita vira receita infinita');
ROLLBACK;

-- 2. Com a trava, o caixa é recusado em cada coluna, e a venda inteira não entra.
BEGIN;
SELECT teste.como('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.vende_no_dia173('v173-x', r.campo, to_jsonb(r.valor)) LIKE '23514 %' || r.trava || '%',
  '173.2 ' || r.campo || ' ' || r.valor || ' é recusado')
  FROM (VALUES
    ('valor', 'NaN', 'venda_pagamentos_valor_e_numero'),
    ('preco', 'NaN', 'venda_itens_preco_e_numero'),
    ('qtd', 'NaN', 'venda_itens_qtd_e_numero'),
    ('qtd', 'Infinity', 'venda_itens_qtd_e_numero'),
    ('qtd', '9e131071', 'venda_itens_qtd_e_numero'),
    ('qtd', '1e309', 'venda_itens_qtd_e_numero')) AS r(campo, valor, trava);
SELECT teste.conferir(teste.vende_no_dia173('v173-x', r.campo, to_jsonb('Infinity'::text)) LIKE '22003 %',
  '173.2 ' || r.campo || ' infinito já não cabia na coluna') FROM (VALUES ('valor'), ('preco')) AS r(campo);
RESET ROLE;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.vendas WHERE id = 'v173-x')
                      AND NOT EXISTS (SELECT 1 FROM public.venda_itens WHERE venda_id = 'v173-x')
                      AND NOT EXISTS (SELECT 1 FROM public.venda_pagamentos WHERE venda_id = 'v173-x'),
  '173.2 e nada da venda recusada fica no banco');
SELECT teste.como('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.vende_no_dia173('v173-x') = 'gravada', '173.2 a mesma venda, com os valores certos, entra depois');
SELECT teste.como('admin', :A);
SELECT teste.conferir(teste.relatorio173()::jsonb -> 'por_metodo' = '[{"total": 10.00, "metodo": "dinheiro"}]', '173.2 e a soma é a dela');
ROLLBACK;

-- 3. As colunas de vendas: a conta do total (20270213) já recusa o caixa, e o tamanho
-- da coluna recusa o infinito. Sem trava nova nelas, que impediria cancelar a venda
-- antiga com valor inválido.
BEGIN;
SELECT teste.como('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.vende173('v173-y', c, '"NaN"') LIKE 'GMD02 %', '173.3 ' || c || ' NaN já era recusado')
  FROM unnest(ARRAY['subtotal', 'valor_taxa', 'valor_ajuste', 'total']) AS c;
SELECT teste.conferir(teste.vende173('v173-y', c, '"Infinity"') LIKE '22003 %', '173.3 ' || c || ' infinito já não cabia na coluna')
  FROM unnest(ARRAY['subtotal', 'valor_taxa', 'valor_ajuste', 'total']) AS c;
SELECT teste.conferir(teste.tenta173($q$ INSERT INTO public.vendas (id, subtotal, valor_taxa, valor_ajuste, total)
                                        VALUES ('v173-y', 'NaN', 'NaN', 'NaN', 'NaN') RETURNING id $q$) LIKE 'GMD02 %',
  '173.3 nem com as quatro NaN, gravando direto na tabela');
RESET ROLE;
SELECT teste.conferir((SELECT array_agg(conrelid::regclass || '.' || conname || ' ' || convalidated ORDER BY conname)
                         FROM pg_constraint WHERE conname LIKE '%\_e\_numero')
                      = ARRAY['venda_itens.venda_itens_preco_e_numero false', 'venda_itens.venda_itens_qtd_e_numero false',
                              'venda_pagamentos.venda_pagamentos_valor_e_numero false'],
  '173.3 as travas novas são três, só nos itens e nos pagamentos, e não conferem o que já está gravado');
ROLLBACK;

-- 4. O que o app manda continua entrando, até o extremo.
BEGIN;
SELECT teste.como('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.vende173('v173-ok-' || r.n, r.campo, r.valor::jsonb) = 'gravada', '173.4 ' || r.texto || ' entra')
  FROM (VALUES
    (1, NULL, NULL, 'a venda normal'),
    (2, 'valor', '0', 'pagamento zero'),
    (3, 'preco', '0', 'item de cortesia'),
    (4, 'preco', '9999999999.99', 'o maior preço que cabe na coluna'),
    (5, 'valor', '9999999999.99', 'o maior pagamento que cabe na coluna'),
    (6, 'qtd', '0.001', 'um grama'),
    (7, 'qtd', '"2"', 'quantidade em texto'),
    (8, 'qtd', 'null', 'quantidade nula, que o banco grava como 1'),
    (9, 'qtd', '1.7976931348623157e308', 'o maior número que o JavaScript sabe escrever')) AS r(n, campo, valor, texto);
SELECT teste.conferir(public.registrar_venda_completa('{"id": "v173-vazia", "total": 0}', '[]', '[]') = 'gravada',
  '173.4 venda sem item e sem pagamento entra');
SELECT teste.conferir(teste.vende173('v173-ok-1') = 'ja_existia', '173.4 e o reenvio da fila volta "ja_existia"');
ROLLBACK;

-- 5. A venda antiga com valor inválido.
BEGIN;
SELECT teste.sem_as_travas173();
SELECT teste.como('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.vende_no_dia173('v173-antiga', 'valor', '"NaN"') = 'gravada' AND teste.vende_no_dia173('v173-antiga-2', 'qtd', '"NaN"') = 'gravada',
  '173.5 duas vendas antigas com valor inválido');
SELECT teste.conferir(teste.vende_no_dia173('x")') = 'gravada' AND teste.vende_no_dia173(repeat('x', 200000)) = 'gravada',
  '173.5 e duas com id fora do formato');
SELECT teste.conferir(teste.vende_no_dia173('v173-normal') = 'gravada', '173.5 ao lado de uma normal');
RESET ROLE;
\i :raiz/supabase/migrations/20270411_venda_sem_valor_invalido.sql
SELECT teste.conferir((SELECT count(*) = 3 FROM pg_constraint WHERE conname LIKE '%\_e\_numero')
                      AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'venda_id_no_formato' AND tgrelid = 'public.vendas'::regclass AND tgenabled = 'O'),
  '173.5 a migration aplica com elas no banco');
SELECT teste.conferir(current_setting('lock_timeout') = '0', '173.5 e devolve a espera por bloqueio ao que era');
SELECT teste.como('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.vende_no_dia173('v173-antiga', 'valor', '"NaN"') = 'ja_existia', '173.5 o reenvio da venda antiga volta "ja_existia"');
SELECT teste.conferir(teste.vende_no_dia173('x")') = 'ja_existia' AND teste.vende_no_dia173(repeat('x', 200000)) = 'ja_existia',
  '173.5 o das antigas com id fora do formato também');
SELECT teste.conferir(teste.vende173('v173-nova', 'valor', '"NaN"') LIKE '23514 %', '173.5 e uma nova igual é recusada');
RESET ROLE;
UPDATE public.vendas SET cancelada = true, motivo_cancelamento = 'Valor inválido'
 WHERE id IN ('v173-antiga', 'v173-antiga-2', 'x")', repeat('x', 200000));
SELECT teste.conferir((SELECT count(*) = 4 FROM public.vendas WHERE at = '2098-12-24T12:00:00Z' AND cancelada), '173.5 as quatro ainda podem ser canceladas');
SELECT teste.como('admin', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.relatorio173()::jsonb -> 'por_metodo' = '[{"total": 10.00, "metodo": "dinheiro"}]'
                      AND teste.relatorio173()::jsonb -> 'top_produtos' = '[{"nome": "Prato v173-normal", "receita": 10.00, "unidades": 1, "produto_id": null}]',
  '173.5 e, cancelada, o relatório do período volta a somar certo');
RESET ROLE;

-- 7. A consulta do dono, como está no documento, com as cinco vendas no banco.
\set consulta `sh :'raiz'/scripts/cenarios-banco/consulta-do-doc.sh :'raiz'/specs/forma-de-pagamento-estranha.md '### A consulta de antes da 20270411'`
SELECT teste.conferir(length(:'consulta') > 0, '173.7 a consulta está no documento');
SELECT string_agg(coluna || '=' || linhas, ',' ORDER BY coluna) AS contadas FROM (:consulta) c \gset
SELECT teste.conferir(:'contadas' = 'venda_itens.preco=0,venda_itens.qtd=1,venda_pagamentos.valor=1,vendas=0,vendas.id=2',
  '173.7 a consulta do dono conta as duas linhas inválidas e as duas vendas com id fora do formato, e só elas');
ROLLBACK;

-- 6. O delivery fecha venda como sempre.
BEGIN;
INSERT INTO public.delivery_pedidos (id, tenant_id, numero, cliente_nome, endereco, subtotal, taxa_entrega, total, forma_pagamento, status)
VALUES ('d1730000-0000-0000-0000-000000000001', :A, 'D173', 'Cliente 173', 'Rua 173', 10, 5, 15, 'dinheiro', 'saiu_entrega');
INSERT INTO public.delivery_pedido_itens (tenant_id, pedido_id, produto_id, nome, qtd, preco_unit)
VALUES (:A, 'd1730000-0000-0000-0000-000000000001', 101, 'Hambúrguer A', 1, 10);
SELECT teste.como('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta173($q$ SELECT public.registrar_venda_delivery('d1730000-0000-0000-0000-000000000001') ->> 'ok' $q$) = 'true',
  '173.6 o pedido entregue vira venda');
SELECT teste.conferir((SELECT v.total = 15 AND i.preco = 10 AND i.qtd = 1 AND p.valor = 15
                         FROM public.vendas v JOIN public.venda_itens i ON i.venda_id = v.id JOIN public.venda_pagamentos p ON p.venda_id = v.id
                        WHERE v.delivery_pedido_id = 'd1730000-0000-0000-0000-000000000001'
                          AND v.id ~ '^dlv_[0-9a-f]{32}$'),
  '173.6 com o id, o item e o pagamento de sempre');
SELECT teste.conferir(teste.tenta173($q$ UPDATE public.delivery_pedidos SET total = 'NaN' WHERE id = 'd1730000-0000-0000-0000-000000000001' RETURNING 'mudou' $q$) LIKE '42501 %',
  '173.6 e o caixa não troca o valor do pedido por NaN');
ROLLBACK;

-- 8. O id da venda nova é o que o app e o delivery geram.
BEGIN;
SELECT teste.como('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.vende173(r.id) = '23514 Venda com identificador inválido.', '173.8 id ' || r.texto || ' é recusado')
  FROM (VALUES
    (repeat('x', 200000), 'de 200 mil letras'),
    (repeat('x', 65), 'de 65 letras'),
    ('x")', 'com aspa e parêntese'),
    ('"v173-ok"', 'entre aspas'),
    ('a,b', 'com vírgula'),
    ('a b', 'com espaço'),
    (E'v173\n', 'com quebra de linha no fim'),
    (E'a\\', 'com barra invertida'),
    ('a.b', 'com ponto'),
    ('ação', 'com acento')) AS r(id, texto);
SELECT teste.conferir(teste.tenta173($q$ INSERT INTO public.vendas (id, total) VALUES ('x")', 0) RETURNING id $q$) = '23514 Venda com identificador inválido.',
  '173.8 nem gravando direto na tabela');
SELECT teste.conferir(teste.tenta173($q$ INSERT INTO public.vendas (id, total) VALUES ('x")', 0) ON CONFLICT (id) DO UPDATE SET total = 0 RETURNING id $q$)
                      = '23514 Venda com identificador inválido.', '173.8 nem com o "gravar ou trocar" da API');
SELECT teste.conferir(teste.vende173(r.id) = 'gravada', '173.8 id ' || r.texto || ' entra')
  FROM (VALUES
    (gen_random_uuid()::text, 'do app'),
    (upper(gen_random_uuid()::text), 'do app, em maiúsculas'),
    ('dlv_' || replace(gen_random_uuid()::text, '-', ''), 'do delivery'),
    ('1782572233000', 'só de algarismos'),
    (repeat('x', 64), 'de 64 letras')) AS r(id, texto);
SELECT teste.conferir(teste.tenta173(format($q$ UPDATE public.vendas SET id = 'x")' WHERE id = %L RETURNING id $q$, repeat('x', 64))) LIKE '42501 %',
  '173.8 e o caixa não troca o id de uma venda gravada');
RESET ROLE;
SELECT teste.conferir(teste.tenta173($q$ INSERT INTO public.vendas (id, total, tenant_id) VALUES ('x")', 0, 'aaaaaaaa-0000-0000-0000-000000000001') RETURNING id $q$)
                      = '23514 Venda com identificador inválido.', '173.8 o gatilho vale também para o servidor');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.vendas WHERE id !~ '^[A-Za-z0-9_-]{1,64}$'), '173.8 e nenhum id fora do formato fica no banco');
SELECT teste.conferir(NOT has_function_privilege('authenticated', 'public.venda_id_no_formato()', 'EXECUTE')
                      AND NOT has_function_privilege('anon', 'public.venda_id_no_formato()', 'EXECUTE'), '173.8 a função do gatilho não é chamada pela API');
ROLLBACK;
