-- Cenários da 20270218 (rodada 218): o Jarvas cadastra o cardápio a partir de
-- um PDF. O banco grava a importação inteira numa chamada só
-- (jarvas_importar_cardapio), guarda o registro do que entrou e do que mudou,
-- e desfaz pelo registro (jarvas_desfazer_importacao_cardapio) dentro do
-- prazo: desliga os produtos criados (nunca apaga: decisão do dono no ajuste
-- 3 da revisão) e volta os atualizados ao que eram, se ninguém mexeu neles
-- depois.
-- O jeito de cadastrar do estabelecimento fica em jarvas_metodo_cardapio.
--
-- Só admin ou gerente ativo, com a permissão Jarvas (a da pessoa, senão a do
-- cargo no estabelecimento, senão o padrão do cargo), no plano com o Jarvas e
-- com a mensalidade em dia. Um estabelecimento nunca vê nem desfaz o do outro.
--
-- O defeito, visto com a migration fora: não havia registro da importação,
-- então não havia o que desfazer (o bloco 1 cai na primeira chamada).
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como109(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa109(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- Executa como quem chama e devolve o json, ou {"erro": "SQLSTATE mensagem"}.
CREATE OR REPLACE FUNCTION teste.json109(p_sql text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  v jsonb;
BEGIN
  EXECUTE p_sql INTO v;
  RETURN v;
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
-- Quantas linhas o comando pegou, como quem chama.
CREATE OR REPLACE FUNCTION teste.linhas109(p_sql text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  v integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS v = ROW_COUNT;
  RETURN v;
EXCEPTION WHEN others THEN
  RETURN -1;
END $$;
-- A importação de exemplo, como quem está logado: dois produtos novos e o
-- Hambúrguer A (101) de R$ 30,00 para R$ 32,00.
CREATE OR REPLACE FUNCTION teste.importar109() RETURNS jsonb LANGUAGE sql AS $$
  SELECT teste.json109($q$SELECT public.jarvas_importar_cardapio('cardapio-109.pdf',
    '[{"nome": "X-Bacon 109", "preco": 28, "categoria": "Lanches"},
      {"nome": "Suco 109", "preco": 9.5, "categoria": "Bebidas"}]'::jsonb,
    '[{"id": 101, "preco": 32, "categoria": "Lanches"}]'::jsonb,
    '[]'::jsonb)$q$);
$$;
CREATE OR REPLACE FUNCTION teste.desfazer109(p_id text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT teste.json109(format('SELECT public.jarvas_desfazer_importacao_cardapio(%L::uuid)', p_id));
$$;
-- Recusas de acesso, pela frase.
CREATE OR REPLACE FUNCTION teste.so_gerencia109(p text) RETURNS boolean LANGUAGE sql AS $$
  SELECT p = '42501 Só o administrador ou o gerente cadastram o cardápio pelo Jarvas.';
$$;
CREATE OR REPLACE FUNCTION teste.sem_permissao109(p text) RETURNS boolean LANGUAGE sql AS $$
  SELECT p = '42501 Seu usuário não tem a permissão Jarvas. O administrador libera em Configurações, Usuários.';
$$;
GRANT EXECUTE ON FUNCTION teste.como109(text, uuid, uuid), teste.recusa109(text), teste.json109(text), teste.linhas109(text),
  teste.importar109(), teste.desfazer109(text), teste.so_gerencia109(text), teste.sem_permissao109(text)
  TO anon, authenticated;

-- Funcionários. Loja A: Ana (admin), Gil (gerente), Gabi (gerente com a
-- permissão Jarvas tirada só para ela), Carla (caixa), Ivo (gerente
-- desligado), Lia (gerente com a permissão dada só para ela). Loja B: Beto
-- (gerente).
CREATE OR REPLACE FUNCTION teste.funcionarios109() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email) VALUES
    ('c1090000-0000-0000-0000-00000000000a', 'ana109@loja.test'),
    ('c1090000-0000-0000-0000-00000000000b', 'gil109@loja.test'),
    ('c1090000-0000-0000-0000-00000000000c', 'gabi109@loja.test'),
    ('c1090000-0000-0000-0000-00000000000d', 'carla109@loja.test'),
    ('c1090000-0000-0000-0000-00000000000e', 'ivo109@loja.test'),
    ('c1090000-0000-0000-0000-00000000000f', 'beto109@loja.test'),
    ('c1090000-0000-0000-0000-000000000010', 'lia109@loja.test');
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id, permissions) VALUES
    (10901, 'Ana Admin', 'ana109', 'admin', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1090000-0000-0000-0000-00000000000a', NULL),
    (10902, 'Gil Gerente', 'gil109', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1090000-0000-0000-0000-00000000000b', NULL),
    (10903, 'Gabi Gerente', 'gabi109', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1090000-0000-0000-0000-00000000000c', '{"jarvas": false}'),
    (10904, 'Carla do Caixa', 'carla109', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1090000-0000-0000-0000-00000000000d', '{"jarvas": true}'),
    (10905, 'Ivo Desligado', 'ivo109', 'gerente', false, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1090000-0000-0000-0000-00000000000e', NULL),
    (10906, 'Beto Gerente B', 'beto109', 'gerente', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1090000-0000-0000-0000-00000000000f', NULL),
    (10907, 'Lia Gerente', 'lia109', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1090000-0000-0000-0000-000000000010', '{"jarvas": true}');
$$;
-- Lidos como dono do banco.
CREATE OR REPLACE FUNCTION teste.produto109(p_nome text) RETURNS public.products LANGUAGE sql AS $$
  SELECT * FROM public.products WHERE name = p_nome ORDER BY id LIMIT 1;
$$;
-- O registro da importação em json. Dinâmico para o cenário rodar (e cair
-- na conferência certa) também com a migration fora.
CREATE OR REPLACE FUNCTION teste.importacao109(p_id text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  v jsonb;
BEGIN
  IF to_regclass('public.jarvas_importacoes_cardapio') IS NULL THEN
    RETURN NULL;
  END IF;
  EXECUTE 'SELECT to_jsonb(i) FROM public.jarvas_importacoes_cardapio i WHERE i.id = $1' INTO v USING p_id::uuid;
  RETURN v;
END $$;

-- 1. A importação grava os novos e as atualizações numa chamada só e guarda o
-- registro para desfazer (o defeito: antes não havia registro nenhum).
BEGIN;
SELECT teste.funcionarios109();
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.importar109() AS r109 \gset
SELECT (:'r109'::jsonb ->> 'id') AS imp109 \gset
RESET ROLE;
SELECT teste.conferir(:'r109'::jsonb ? 'id' AND (:'r109'::jsonb ->> 'criados')::int = 2 AND (:'r109'::jsonb ->> 'atualizados')::int = 1,
  '1. o gerente com a permissão Jarvas importa: dois produtos novos e uma atualização (o defeito: antes não havia registro para desfazer)');
SELECT teste.conferir((teste.produto109('X-Bacon 109')).price = 28 AND (teste.produto109('X-Bacon 109')).category = 'Lanches'
                      AND (teste.produto109('X-Bacon 109')).tenant_id = :A AND (teste.produto109('X-Bacon 109')).active,
  '1. o produto novo nasce no estabelecimento de quem importou, ligado, com o preço e a categoria do PDF');
SELECT teste.conferir((teste.produto109('Hambúrguer A')).price = 32, '1. o produto atualizado tem o preço novo');
SELECT teste.conferir(
  (SELECT i.tenant_id = :A AND i.feita_por = 'gil109' AND i.arquivo = 'cardapio-109.pdf'
          AND cardinality(i.criados) = 2 AND jsonb_array_length(i.atualizados) = 1
          AND i.atualizados -> 0 -> 'antes' = '{"price": 30, "category": "Lanches", "active": true}'::jsonb
          AND i.atualizados -> 0 -> 'depois' = '{"price": 32, "category": "Lanches", "active": true}'::jsonb
          AND i.desfazer_ate = now() + interval '24 hours' AND i.desfeita_em IS NULL
     FROM public.jarvas_importacoes_cardapio i WHERE i.id = :'imp109'::uuid),
  '1. o registro guarda quem importou, o arquivo, os criados, o antes e o depois dos atualizados e o prazo de 24 horas');
SELECT teste.conferir((:'r109'::jsonb -> 'ids') = teste.importacao109(:'imp109') -> 'criados',
  '1. a resposta devolve os ids criados, na ordem da lista');
ROLLBACK;

-- 2. Desfazer desliga os criados e volta o atualizado; desfazer de novo é
-- recusado, com o código que diz à tela que tentar de novo não adianta.
BEGIN;
SELECT teste.funcionarios109();
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT (teste.importar109() ->> 'id') AS imp109 \gset
SELECT teste.desfazer109(:'imp109') AS d109 \gset
SELECT teste.desfazer109(:'imp109') ->> 'erro' AS d109b \gset
RESET ROLE;
SELECT teste.conferir(:'d109'::jsonb = '{"desligados": 2, "restaurados": 1, "desligados_de_novo": 0, "mudados_depois": 0, "ja_removidos": 0}'::jsonb,
  '2. desfazer desliga os dois criados e volta o atualizado');
SELECT teste.conferir((teste.produto109('X-Bacon 109')).active IS FALSE AND (teste.produto109('Suco 109')).active IS FALSE,
  '2. os criados continuam no cadastro, desligados (fora do caixa e do delivery)');
SELECT teste.conferir((teste.produto109('Hambúrguer A')).price = 30, '2. o Hambúrguer A voltou para R$ 30,00');
SELECT teste.conferir((teste.importacao109(:'imp109') ->> 'desfeita_em')::timestamptz = now() AND teste.importacao109(:'imp109') ->> 'desfeita_por' = 'gil109'
                      AND (teste.importacao109(:'imp109') -> 'resultado_desfazer') - 'ficaram' = :'d109'::jsonb
                      AND teste.importacao109(:'imp109') -> 'resultado_desfazer' -> 'ficaram' = '[]'::jsonb,
  '2. o registro guarda quando, quem e o que o desfazer fez (e, desde o ajuste 5, os atualizados que ficaram como estavam: nenhum)');
SELECT teste.conferir(:'d109b' = 'GMJ01 Esta importação já foi desfeita.',
  '2. desfazer de novo é recusado, com o código próprio (ajuste 3: a tela não oferece tentar de novo)');
ROLLBACK;

-- 3. Todo produto criado fica, desligado: o vendido, o da comanda aberta e o
-- que ninguém usou (ajuste 3: o Desfazer nunca apaga). O atualizado que alguém
-- mudou depois fica como está; o criado que alguém já apagou é contado.
BEGIN;
SELECT teste.funcionarios109();
SELECT teste.como109('admin', :A, 'c1090000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT (teste.json109($q$SELECT public.jarvas_importar_cardapio('c.pdf',
  '[{"nome": "Vendido 109", "preco": 10, "categoria": "Lanches"},
    {"nome": "Na comanda 109", "preco": 11, "categoria": "Lanches"},
    {"nome": "Apagado 109", "preco": 12, "categoria": "Lanches"},
    {"nome": "Livre 109", "preco": 13, "categoria": "Lanches"}]'::jsonb,
  '[{"id": 101, "preco": 32, "categoria": "Lanches"}, {"id": 102, "preco": 9, "categoria": "Bebidas"}]'::jsonb,
  '[]'::jsonb)$q$) ->> 'id') AS imp109 \gset
RESET ROLE;
INSERT INTO public.vendas (id, subtotal, total, tenant_id) VALUES ('v109-1', 10, 10, :A);
INSERT INTO public.venda_itens (venda_id, product_id, nome, preco, qtd, tenant_id)
  VALUES ('v109-1', (teste.produto109('Vendido 109')).id, 'Vendido 109', 10, 1, :A);
INSERT INTO public.pending (id, items, status, tenant_id)
  VALUES ('c109-1', jsonb_build_array(jsonb_build_object('id', (teste.produto109('Na comanda 109')).id, 'name', 'Na comanda 109', 'qty', 1)), 'open', :A);
DELETE FROM public.products WHERE name = 'Apagado 109';
UPDATE public.products SET price = 99 WHERE id = 102;
SELECT teste.como109('admin', :A, 'c1090000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.desfazer109(:'imp109') AS d109 \gset
RESET ROLE;
SELECT teste.conferir(:'d109'::jsonb = '{"desligados": 3, "restaurados": 1, "desligados_de_novo": 0, "mudados_depois": 1, "ja_removidos": 1}'::jsonb,
  '3. desfazer conta o que desligou, voltou, deixou e o que já não existia');
SELECT teste.conferir((teste.produto109('Vendido 109')).active IS FALSE AND (teste.produto109('Na comanda 109')).active IS FALSE,
  '3. o vendido e o da comanda aberta ficam cadastrados, desligados');
SELECT teste.conferir((SELECT product_id FROM public.venda_itens WHERE venda_id = 'v109-1') = (teste.produto109('Vendido 109')).id,
  '3. a venda continua apontando para o produto');
SELECT teste.conferir((teste.produto109('Livre 109')).active IS FALSE, '3. o que ninguém usou também fica, desligado');
SELECT teste.conferir((teste.produto109('Hambúrguer A')).price = 30 AND (SELECT price FROM public.products WHERE id = 102) = 99,
  '3. o atualizado volta; o que alguém mudou depois da importação fica como está');
ROLLBACK;

-- 4. Fora do prazo, desfazer é recusado e nada muda.
BEGIN;
SELECT teste.funcionarios109();
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT (teste.importar109() ->> 'id') AS imp109 \gset
RESET ROLE;
UPDATE public.jarvas_importacoes_cardapio SET desfazer_ate = now() - interval '1 minute' WHERE id = :'imp109'::uuid;
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.desfazer109(:'imp109') ->> 'erro' AS d109 \gset
RESET ROLE;
SELECT teste.conferir(:'d109' = 'GMJ02 O prazo para desfazer esta importação acabou. Ajuste os produtos na tela de Produtos.',
  '4. depois do prazo, desfazer é recusado com o caminho do que fazer, e o código próprio (ajuste 3)');
SELECT teste.conferir((teste.produto109('X-Bacon 109')).id IS NOT NULL AND (teste.produto109('Hambúrguer A')).price = 32
                      AND teste.importacao109(:'imp109') ->> 'desfeita_em' IS NULL,
  '4. e nada muda');
ROLLBACK;

-- 5. Quem pode: só admin ou gerente ativo, com a permissão Jarvas.
BEGIN;
SELECT teste.funcionarios109();
SELECT teste.como109('caixa', :A, 'c1090000-0000-0000-0000-00000000000d'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.so_gerencia109(teste.importar109() ->> 'erro'), '5. a caixa não importa, mesmo com a permissão Jarvas dada a ela');
SELECT teste.conferir((public.jarvas_acesso_cardapio() ->> 'permitido')::boolean IS FALSE, '5. e o acesso diz que não');
RESET ROLE;
SELECT teste.como109('garcom', :A, gen_random_uuid()); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.so_gerencia109(teste.importar109() ->> 'erro'), '5. o garçom não importa');
RESET ROLE;
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000d'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.so_gerencia109(teste.importar109() ->> 'erro'), '5. o token que diz gerente com o cadastro de caixa não importa');
RESET ROLE;
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000e'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.so_gerencia109(teste.importar109() ->> 'erro'), '5. o gerente desligado, com o token ainda valendo, não importa');
RESET ROLE;
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.sem_permissao109(teste.importar109() ->> 'erro'), '5. a gerente com a permissão Jarvas tirada só para ela não importa');
SELECT teste.conferir(public.jarvas_acesso_cardapio() = jsonb_build_object('permitido', false,
    'mensagem', 'Seu usuário não tem a permissão Jarvas. O administrador libera em Configurações, Usuários.'),
  '5. e o acesso diz o motivo');
SELECT teste.conferir(teste.sem_permissao109(teste.json109($q$SELECT public.jarvas_salvar_metodo_cardapio('{"categorias": "secoes"}'::jsonb)$q$) ->> 'erro'),
  '5. nem guarda o jeito de cadastrar');
RESET ROLE;
SELECT teste.como109('admin', :A, 'c1090000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(public.jarvas_acesso_cardapio() = '{"permitido": true}'::jsonb, '5. a admin sem nada marcado pode (padrão do cargo)');
RESET ROLE;
SELECT teste.conferir(NOT has_function_privilege('anon', 'public.jarvas_importar_cardapio(text, jsonb, jsonb, jsonb, uuid)', 'EXECUTE')
                      AND NOT has_function_privilege('anon', 'public.jarvas_desfazer_importacao_cardapio(uuid)', 'EXECUTE')
                      AND NOT has_function_privilege('anon', 'public.jarvas_salvar_metodo_cardapio(jsonb)', 'EXECUTE')
                      AND NOT has_function_privilege('anon', 'public.jarvas_acesso_cardapio()', 'EXECUTE')
                      AND NOT has_function_privilege('authenticated', 'public.jarvas_quem_cadastra_cardapio()', 'EXECUTE'),
  '5. visitante sem login não chama nenhuma, e a conferência de quem cadastra só as funções usam');
ROLLBACK;

-- 5b. A permissão do cargo no estabelecimento vale quando a pessoa não tem a
-- dela, e a da pessoa ganha da do cargo.
BEGIN;
SELECT teste.funcionarios109();
INSERT INTO public.role_permissions (tenant_id, role, permissions) VALUES (:A, 'gerente', '{"jarvas": false, "pdv": true}');
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.sem_permissao109(teste.importar109() ->> 'erro'), '5b. com a permissão tirada do cargo gerente, o Gil não importa');
RESET ROLE;
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-000000000010'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.importar109() ? 'id', '5b. a Lia, com a permissão dada a ela, importa');
RESET ROLE;
SELECT teste.como109('gerente', :B, 'c1090000-0000-0000-0000-00000000000f'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(public.jarvas_acesso_cardapio() = '{"permitido": true}'::jsonb, '5b. a matriz da loja A não vale na loja B');
RESET ROLE;
ROLLBACK;

-- 6. Plano sem o Jarvas e mensalidade bloqueada recusam.
BEGIN;
SELECT teste.funcionarios109();
-- O Alto: desde a 20270222 o Completo tem o Jarvas (simples, 10 por dia).
UPDATE public.tenants SET plano_codigo = 'alto' WHERE id = :A;
SELECT teste.como109('admin', :A, 'c1090000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.importar109() ->> 'erro' = '42501 O plano do estabelecimento não inclui o Jarvas.', '6. no plano sem o Jarvas, ninguém importa');
RESET ROLE;
UPDATE public.tenants SET plano_codigo = 'avancado' WHERE id = :A;
INSERT INTO public.assinaturas (tenant_id, status, data_vencimento) VALUES (:A, 'cancelado', current_date + 30);
SELECT teste.como109('admin', :A, 'c1090000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.importar109() ->> 'erro' = '42501 O estabelecimento está bloqueado pela mensalidade.', '6. com a mensalidade bloqueada, ninguém importa');
RESET ROLE;
SELECT teste.conferir((teste.produto109('X-Bacon 109')).id IS NULL, '6. nada entrou');
ROLLBACK;

-- 7. Um estabelecimento não vê, não desfaz nem atualiza o do outro, e
-- ninguém escreve no registro sem a função.
BEGIN;
SELECT teste.funcionarios109();
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT (teste.importar109() ->> 'id') AS imp109 \gset
SELECT teste.conferir((SELECT count(*) FROM public.jarvas_importacoes_cardapio) = 1, '7. o gerente da loja A lê a importação dela');
SELECT teste.conferir(teste.linhas109(format('UPDATE public.jarvas_importacoes_cardapio SET desfazer_ate = now() + interval ''1 year'' WHERE id = %L', :'imp109')) = -1,
  '7. nem o gerente muda o prazo direto na tabela');
SELECT teste.conferir(teste.linhas109($q$INSERT INTO public.jarvas_importacoes_cardapio (tenant_id, feita_por, feita_por_auth, desfazer_ate)
                                        VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'x', gen_random_uuid(), now())$q$) = -1,
  '7. nem cria registro direto na tabela');
RESET ROLE;
SELECT teste.como109('gerente', :B, 'c1090000-0000-0000-0000-00000000000f'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) FROM public.jarvas_importacoes_cardapio) = 0, '7. o gerente da loja B não vê a importação da loja A');
SELECT teste.conferir(teste.desfazer109(:'imp109') ->> 'erro' = 'P0002 Importação não encontrada.', '7. nem desfaz');
SELECT teste.json109($q$SELECT public.jarvas_importar_cardapio('b.pdf', '[]'::jsonb,
    '[{"id": 101, "preco": 1, "categoria": "Lanches"}]'::jsonb, '[]'::jsonb)$q$) ->> 'erro' AS outra109 \gset
SELECT teste.conferir(:'outra109' = 'P0002 Um dos produtos que eu ia atualizar foi apagado enquanto conversávamos. Mande o PDF de novo.',
  '7. nem atualiza um produto da loja A pela importação');
SELECT teste.conferir(:'outra109' = teste.json109($q$SELECT public.jarvas_importar_cardapio('b.pdf', '[]'::jsonb,
    '[{"id": 987654321, "preco": 1, "categoria": "Lanches"}]'::jsonb, '[]'::jsonb)$q$) ->> 'erro',
  '7. e a recusa é a mesma de um produto que não existe: não diz que o id existe em outra loja (ajuste 5)');
RESET ROLE;
SELECT teste.conferir((teste.produto109('Hambúrguer A')).price = 32 AND teste.importacao109(:'imp109') ->> 'desfeita_em' IS NULL,
  '7. a loja A continua como estava');
SELECT teste.como109('caixa', :A, 'c1090000-0000-0000-0000-00000000000d'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) FROM public.jarvas_importacoes_cardapio) = 0, '7. a caixa da loja A não lê o registro');
SELECT teste.conferir(teste.so_gerencia109(teste.desfazer109(:'imp109') ->> 'erro'), '7. nem a caixa desfaz');
RESET ROLE;
ROLLBACK;

-- 8. A lista vem conferida: nada entra se uma linha está errada.
BEGIN;
SELECT teste.funcionarios109();
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.json109($q$SELECT public.jarvas_importar_cardapio('x', '[{"nome": "Bom 109", "preco": 10, "categoria": "L"}, {"nome": "  ", "preco": 10, "categoria": "L"}]', '[]', '[]')$q$) ->> 'erro'
    = '22023 Um produto veio sem nome ou com nome maior que 80 letras.', '8. nome vazio');
SELECT teste.conferir(teste.json109(format($q$SELECT public.jarvas_importar_cardapio('x', '[{"nome": "%s", "preco": 10, "categoria": "L"}]', '[]', '[]')$q$, repeat('x', 81))) ->> 'erro'
    = '22023 Um produto veio sem nome ou com nome maior que 80 letras.', '8. nome com mais de 80 letras');
SELECT teste.conferir(teste.json109($q$SELECT public.jarvas_importar_cardapio('x', '[{"nome": "A 109", "preco": 0, "categoria": "L"}]', '[]', '[]')$q$) ->> 'erro'
    = '22023 Um produto veio com preço inválido.', '8. preço zero');
SELECT teste.conferir(teste.json109($q$SELECT public.jarvas_importar_cardapio('x', '[{"nome": "A 109", "preco": "10", "categoria": "L"}]', '[]', '[]')$q$) ->> 'erro'
    = '22023 Um produto veio com preço inválido.', '8. preço em texto');
SELECT teste.conferir(teste.json109($q$SELECT public.jarvas_importar_cardapio('x', '[{"nome": "A 109", "preco": 1000001, "categoria": "L"}]', '[]', '[]')$q$) ->> 'erro'
    = '22023 Um produto veio com preço inválido.', '8. preço acima de um milhão');
SELECT teste.conferir(teste.json109($q$SELECT public.jarvas_importar_cardapio('x', '[{"nome": "A 109", "preco": 10, "categoria": ""}]', '[]', '[]')$q$) ->> 'erro'
    = '22023 Um produto veio sem categoria ou com categoria maior que 40 letras.', '8. categoria vazia');
SELECT teste.conferir(teste.json109($q$SELECT public.jarvas_importar_cardapio('x', '{"nome": "A"}', '[]', '[]')$q$) ->> 'erro'
    = '22023 A lista de produtos veio num formato que o sistema não entende.', '8. lista que não é lista');
SELECT teste.conferir(teste.json109($q$SELECT public.jarvas_importar_cardapio('x', '[]', '[]', '[]')$q$) ->> 'erro'
    = '22023 Nada para cadastrar nem atualizar.', '8. lista vazia');
SELECT teste.conferir(teste.json109($q$SELECT public.jarvas_importar_cardapio('x', '[]', '[{"id": 101, "preco": 31, "categoria": "L"}, {"id": 101, "preco": 33, "categoria": "L"}]', '[]')$q$) ->> 'erro'
    = '22023 O mesmo produto veio duas vezes para atualizar.', '8. o mesmo produto duas vezes para atualizar');
SELECT teste.conferir(teste.json109($q$SELECT public.jarvas_importar_cardapio('x', '[]', '[{"id": "101", "preco": 31, "categoria": "L"}]', '[]')$q$) ->> 'erro'
    = '22023 Um dos produtos para atualizar não é deste estabelecimento.', '8. id que não é número');
SELECT teste.conferir(teste.json109($q$SELECT public.jarvas_importar_cardapio('x', '[{"nome": "A 109", "preco": 10, "categoria": "L"}]', '[]',
    '[{"produto_indice": 5, "nome": "Tamanho", "opcoes": [{"indice": 0, "acrescimo": 0}, {"id": 102, "acrescimo": 1}]}]')$q$) ->> 'erro'
    = '22023 Um grupo de tamanhos veio num formato que o sistema não entende.', '8. grupo apontando para um produto que não está na lista');
SELECT teste.conferir(teste.json109($q$SELECT public.jarvas_importar_cardapio('x', '[{"nome": "A 109", "preco": 10, "categoria": "L"}, {"nome": "B 109", "preco": 12, "categoria": "L"}]', '[]',
    '[{"produto_indice": 0, "nome": "Tamanho", "opcoes": [{"indice": 1, "acrescimo": 2}, {"id": 201, "acrescimo": 1}]}]')$q$) ->> 'erro'
    = '22023 Um grupo de tamanhos veio num formato que o sistema não entende.', '8. opção de tamanho de outro estabelecimento');
RESET ROLE;
SELECT teste.conferir((teste.produto109('Bom 109')).id IS NULL AND (teste.produto109('A 109')).id IS NULL AND (teste.produto109('Hambúrguer A')).price = 30,
  '8. nenhuma das recusadas gravou nada');
ROLLBACK;

-- 9. Tamanhos com a escolha: nasce o produto principal com o grupo Tamanho,
-- cada opção com o acréscimo; desfazer desliga o principal e os tamanhos, e o
-- grupo fica guardado com o principal, inteiro (ajuste 3).
BEGIN;
SELECT teste.funcionarios109();
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT (teste.json109($q$SELECT public.jarvas_importar_cardapio('p.pdf',
  '[{"nome": "Pizza 109", "preco": 40, "categoria": "Pizzas"},
    {"nome": "Pizza 109 P", "preco": 40, "categoria": "Pizzas"},
    {"nome": "Pizza 109 G", "preco": 60, "categoria": "Pizzas"}]'::jsonb,
  '[]'::jsonb,
  '[{"produto_indice": 0, "nome": "Tamanho", "opcoes": [{"indice": 1, "acrescimo": 0}, {"indice": 2, "acrescimo": 20}, {"id": 102, "acrescimo": 5}]}]'::jsonb)$q$)) AS r109 \gset
RESET ROLE;
SELECT teste.conferir((:'r109'::jsonb ->> 'grupos')::int = 1, '9. a resposta conta o grupo');
SELECT teste.conferir(
  (SELECT g.nome = 'Tamanho' AND g.minimo = 1 AND g.maximo = 1 AND g.origem = 'lista' AND g.regra_preco = 'soma' AND g.tenant_id = :A
     FROM public.grupos_escolha g WHERE g.produto_id = (teste.produto109('Pizza 109')).id),
  '9. o grupo Tamanho do produto principal: escolher um, somando o acréscimo');
SELECT teste.conferir(
  (SELECT array_agg(i.preco_customizado ORDER BY i.ordem) = ARRAY[0, 20, 5]::numeric[] AND bool_and(i.tenant_id = :A AND i.ativo)
     FROM public.grupo_escolha_itens i JOIN public.grupos_escolha g ON g.id = i.grupo_id
    WHERE g.produto_id = (teste.produto109('Pizza 109')).id),
  '9. as opções, na ordem, com o acréscimo de cada uma (nova ou já cadastrada)');
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.desfazer109(:'r109'::jsonb ->> 'id') AS d109 \gset
RESET ROLE;
SELECT teste.conferir((:'d109'::jsonb ->> 'desligados')::int = 3
                      AND NOT EXISTS (SELECT 1 FROM public.products p WHERE p.name LIKE 'Pizza 109%' AND p.active),
  '9. desfazer desliga o principal e os tamanhos');
SELECT teste.conferir((SELECT count(*) FROM public.grupo_escolha_itens i JOIN public.grupos_escolha g ON g.id = i.grupo_id
                        WHERE g.produto_id = (teste.produto109('Pizza 109')).id) = 3,
  '9. o grupo Tamanho fica guardado com o principal desligado, com as três opções');
SELECT teste.conferir((SELECT active FROM public.products WHERE id = 102), '9. a opção que já existia continua cadastrada e ligada');
ROLLBACK;

-- 10. O jeito de cadastrar fica guardado por estabelecimento.
BEGIN;
SELECT teste.funcionarios109();
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.json109($q$SELECT public.jarvas_salvar_metodo_cardapio('{"categorias": "existentes", "tamanhos": "com_opcoes", "secoes": {"hamburguer": "Lanches"}}'::jsonb)$q$)
    = '{"categorias": "existentes", "tamanhos": "com_opcoes", "secoes": {"hamburguer": "Lanches"}}'::jsonb,
  '10. o gerente guarda o jeito de cadastrar');
SELECT teste.conferir((SELECT metodo ->> 'tamanhos' FROM public.jarvas_metodo_cardapio) = 'com_opcoes', '10. e lê o que guardou');
SELECT teste.conferir(teste.json109($q$SELECT public.jarvas_salvar_metodo_cardapio('{"categorias": "secoes", "secoes": {}}'::jsonb)$q$)
    = '{"categorias": "secoes", "secoes": {}}'::jsonb
  AND (SELECT count(*) FROM public.jarvas_metodo_cardapio) = 1,
  '10. guardar de novo troca o anterior (mudar o jeito)');
SELECT teste.conferir(teste.json109($q$SELECT public.jarvas_salvar_metodo_cardapio('{"categorias": "qualquer"}'::jsonb)$q$) ->> 'erro'
    = '22023 O jeito de cadastrar veio num formato que o sistema não entende.', '10. valor desconhecido é recusado');
SELECT teste.conferir(teste.json109(format($q$SELECT public.jarvas_salvar_metodo_cardapio('{"secoes": {"a": "%s"}}'::jsonb)$q$, repeat('x', 41))) ->> 'erro'
    = '22023 O jeito de cadastrar veio num formato que o sistema não entende.', '10. categoria lembrada longa demais é recusada');
SELECT teste.conferir(teste.linhas109($q$UPDATE public.jarvas_metodo_cardapio SET metodo = '{}'$q$) = -1, '10. ninguém muda direto na tabela');
RESET ROLE;
SELECT teste.como109('gerente', :B, 'c1090000-0000-0000-0000-00000000000f'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) FROM public.jarvas_metodo_cardapio) = 0, '10. a loja B não vê o jeito da loja A');
RESET ROLE;
ROLLBACK;

-- 11. Ajuste 1 da revisão: o tamanho vendido como escolha fica, desligado. Com
-- "um produto com a escolha do tamanho", a venda grava o principal em
-- venda_itens.product_id e o tamanho só na composição (escolhas[].produtoId);
-- a comanda aberta guarda o mesmo em items[].combo. O defeito: o desfazer
-- olhava só o product_id e isentava a opção do grupo cujo principal era desta
-- importação, então apagava o tamanho vendido (e o saldo de estoque dele).
BEGIN;
SELECT teste.funcionarios109();
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT (teste.json109($q$SELECT public.jarvas_importar_cardapio('tamanhos-109.pdf',
  '[{"nome": "Pizza Probe 109", "preco": 40, "categoria": "Pizzas"},
    {"nome": "Pizza Probe 109 P", "preco": 40, "categoria": "Pizzas"},
    {"nome": "Pizza Probe 109 G", "preco": 60, "categoria": "Pizzas"},
    {"nome": "Escolha venda 109", "preco": 5, "categoria": "Extras"},
    {"nome": "Combo venda 109", "preco": 6, "categoria": "Extras"},
    {"nome": "Escolha comanda 109", "preco": 7, "categoria": "Extras"},
    {"nome": "Combo comanda 109", "preco": 8, "categoria": "Extras"},
    {"nome": "Solto 109", "preco": 9, "categoria": "Extras"}]'::jsonb,
  '[]'::jsonb,
  '[{"produto_indice": 0, "nome": "Tamanho", "opcoes": [{"indice": 1, "acrescimo": 0}, {"indice": 2, "acrescimo": 20}]}]'::jsonb)$q$) ->> 'id') AS imp109 \gset
RESET ROLE;
-- A venda da Pizza Probe com o tamanho G escolhido, e a de outro produto com
-- uma escolha e um produto do combo desta importação.
INSERT INTO public.vendas (id, subtotal, total, tenant_id) VALUES ('v109-11', 60, 60, :A), ('v109-12', 41, 41, :A);
INSERT INTO public.venda_itens (venda_id, product_id, nome, preco, qtd, tenant_id, composicao) VALUES
  ('v109-11', (teste.produto109('Pizza Probe 109')).id, 'Pizza Probe 109', 60, 1, :A,
   jsonb_build_object('produtos', '[]'::jsonb, 'escolhas', jsonb_build_array(jsonb_build_object(
     'produtoId', (teste.produto109('Pizza Probe 109 G')).id, 'qtd', 1, 'nome', 'Pizza Probe 109 G')))),
  ('v109-12', 101, 'Hambúrguer A', 41, 1, :A,
   jsonb_build_object(
     'produtos', jsonb_build_array(jsonb_build_object('id', (teste.produto109('Combo venda 109')).id, 'quantidade', 1, 'nome', 'Combo venda 109')),
     'escolhas', jsonb_build_array(jsonb_build_object('produtoId', (teste.produto109('Escolha venda 109')).id::text, 'qtd', 1, 'nome', 'Escolha venda 109'))));
-- Uma comanda aberta com um combo flexível (sem produto principal) que leva
-- uma escolha e um produto desta importação.
INSERT INTO public.pending (id, items, status, tenant_id) VALUES ('c109-11', jsonb_build_array(jsonb_build_object(
  'id', NULL, 'name', 'Combo 109', 'qty', 1,
  'combo', jsonb_build_object(
    'produtos', jsonb_build_array(jsonb_build_object('id', (teste.produto109('Combo comanda 109')).id, 'quantidade', 1)),
    'escolhas', jsonb_build_array(jsonb_build_object('produtoId', (teste.produto109('Escolha comanda 109')).id, 'qtd', 1))))), 'open', :A);
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.desfazer109(:'imp109') AS d109 \gset
RESET ROLE;
SELECT teste.conferir((teste.produto109('Pizza Probe 109 G')).id IS NOT NULL AND (teste.produto109('Pizza Probe 109 G')).active IS FALSE,
  '11. o tamanho G vendido como escolha fica cadastrado, desligado (o defeito: o desfazer o apagava)');
SELECT teste.conferir((teste.produto109('Pizza Probe 109')).active IS FALSE AND (teste.produto109('Pizza Probe 109 P')).active IS FALSE,
  '11. o principal vendido fica desligado, e o tamanho P, opção do grupo dele, fica junto, desligado');
SELECT teste.conferir(EXISTS (SELECT 1 FROM public.grupo_escolha_itens gi JOIN public.grupos_escolha g ON g.id = gi.grupo_id
                               WHERE g.produto_id = (teste.produto109('Pizza Probe 109')).id
                                 AND gi.produto_id = (teste.produto109('Pizza Probe 109 G')).id),
  '11. o grupo Tamanho do principal continua com as opções');
SELECT teste.conferir((teste.produto109('Escolha venda 109')).active IS FALSE AND (teste.produto109('Combo venda 109')).active IS FALSE,
  '11. a escolha e o produto do combo de uma venda ficam, desligados');
SELECT teste.conferir((teste.produto109('Escolha comanda 109')).active IS FALSE AND (teste.produto109('Combo comanda 109')).active IS FALSE,
  '11. a escolha e o produto do combo de uma comanda aberta ficam, desligados');
SELECT teste.conferir((teste.produto109('Solto 109')).active IS FALSE, '11. o que ninguém usou também fica, desligado (ajuste 3)');
SELECT teste.conferir(:'d109'::jsonb = '{"desligados": 8, "restaurados": 0, "desligados_de_novo": 0, "mudados_depois": 0, "ja_removidos": 0}'::jsonb,
  '11. desfazer conta oito desligados');
ROLLBACK;

-- 12. Ajuste 1 da revisão: cadastrar pelo Jarvas pede também a permissão
-- Cadastro de produtos e o plano com o cardápio, como a tela de Produtos. O
-- defeito: o gerente sem Cadastro de produtos criava e mudava preço pelo Jarvas.
BEGIN;
SELECT teste.funcionarios109();
UPDATE public.users SET permissions = '{"produtos": false}' WHERE id = 10902;
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.importar109() ->> 'erro'
    = '42501 Seu usuário não tem a permissão Cadastro de produtos. O administrador libera em Configurações, Usuários.',
  '12. o gerente sem a permissão Cadastro de produtos não importa (o defeito: importava)');
SELECT teste.conferir(public.jarvas_acesso_cardapio() ->> 'mensagem'
    = 'Seu usuário não tem a permissão Cadastro de produtos. O administrador libera em Configurações, Usuários.',
  '12. e o acesso diz o motivo');
RESET ROLE;
UPDATE public.users SET permissions = NULL WHERE id = 10902;
INSERT INTO public.role_permissions (tenant_id, role, permissions) VALUES (:A, 'gerente', '{"produtos": false}');
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.importar109() ->> 'erro' LIKE '42501 Seu usuário não tem a permissão Cadastro de produtos.%',
  '12. com Cadastro de produtos tirado do cargo gerente, o Gil não importa');
RESET ROLE;
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-000000000010'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.json109($q$SELECT public.jarvas_salvar_metodo_cardapio('{"categorias": "secoes"}'::jsonb)$q$) ->> 'erro'
    LIKE '42501 Seu usuário não tem a permissão Cadastro de produtos.%',
  '12. nem guarda o jeito de cadastrar');
RESET ROLE;
DELETE FROM public.planos_modulos WHERE plano_codigo = 'avancado' AND modulo_codigo = 'cardapio';
SELECT teste.como109('admin', :A, 'c1090000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.importar109() ->> 'erro' = '42501 O plano do estabelecimento não inclui o cadastro de produtos.',
  '12. no plano sem o cardápio, ninguém importa');
RESET ROLE;
SELECT teste.conferir((teste.produto109('X-Bacon 109')).id IS NULL AND (teste.produto109('Hambúrguer A')).price = 30, '12. nada entrou');
ROLLBACK;

-- 13. Ajuste 1 da revisão: a mesma gravação mandada de novo (o "Tentar de
-- novo" depois de a conexão cair com a importação já feita) não cadastra
-- tudo outra vez. O aparelho manda uma chave por importação; a mesma chave
-- devolve a importação que já existe.
BEGIN;
SELECT teste.funcionarios109();
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.json109($q$SELECT public.jarvas_importar_cardapio('k.pdf', '[{"nome": "Chave 109", "preco": 10, "categoria": "Lanches"}]'::jsonb,
  '[]'::jsonb, '[]'::jsonb, 'c1090000-0000-0000-0000-0000000000ff'::uuid)$q$) AS k109a \gset
SELECT teste.json109($q$SELECT public.jarvas_importar_cardapio('k.pdf', '[{"nome": "Chave 109", "preco": 10, "categoria": "Lanches"}]'::jsonb,
  '[]'::jsonb, '[]'::jsonb, 'c1090000-0000-0000-0000-0000000000ff'::uuid)$q$) AS k109b \gset
RESET ROLE;
SELECT teste.conferir(:'k109a'::jsonb ? 'id' AND (:'k109a'::jsonb ->> 'repetida')::boolean IS FALSE,
  '13. a primeira gravação com a chave cadastra (o defeito: não havia chave)');
SELECT teste.conferir((:'k109b'::jsonb ->> 'id') = (:'k109a'::jsonb ->> 'id') AND (:'k109b'::jsonb ->> 'repetida')::boolean
                      AND (:'k109b'::jsonb -> 'ids') = (:'k109a'::jsonb -> 'ids') AND (:'k109b'::jsonb ->> 'criados')::int = 1,
  '13. a mesma chave de novo devolve a importação que já existe');
SELECT teste.conferir((SELECT count(*) FROM public.products WHERE name = 'Chave 109') = 1
                      AND (SELECT count(*) FROM public.jarvas_importacoes_cardapio WHERE tenant_id = :A) = 1,
  '13. e nada foi cadastrado duas vezes');
SELECT teste.como109('gerente', :B, 'c1090000-0000-0000-0000-00000000000f'); SET LOCAL ROLE authenticated;
SELECT teste.json109($q$SELECT public.jarvas_importar_cardapio('k.pdf', '[{"nome": "Chave B 109", "preco": 10, "categoria": "Lanches"}]'::jsonb,
  '[]'::jsonb, '[]'::jsonb, 'c1090000-0000-0000-0000-0000000000ff'::uuid)$q$) AS k109c \gset
RESET ROLE;
SELECT teste.conferir((:'k109c'::jsonb ->> 'id') IS DISTINCT FROM (:'k109a'::jsonb ->> 'id') AND (:'k109c'::jsonb ->> 'repetida')::boolean IS FALSE
                      AND (teste.produto109('Chave B 109')).tenant_id = :B,
  '13. a mesma chave na loja B é outra importação: nunca devolve a da loja A');
ROLLBACK;

-- 14. Ajuste 1 da revisão: o produto desligado do cadastro pode ser religado
-- ao atualizar pelo Jarvas, e o Desfazer o desliga de novo. Ajuste 4: a
-- resposta do Desfazer conta à parte, entre os que voltaram ao que eram, o que
-- a importação tinha ligado (sai de novo do caixa e do delivery), e o
-- Hambúrguer A (101), que só mudou de preço, não entra nessa conta.
BEGIN;
SELECT teste.funcionarios109();
INSERT INTO public.products (id, name, price, category, active, tenant_id) VALUES (10991, 'Desligado 109', 12, 'Lanches', false, :A);
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT (teste.json109($q$SELECT public.jarvas_importar_cardapio('r.pdf', '[]'::jsonb,
  '[{"id": 10991, "preco": 12, "categoria": "Lanches", "religar": true}, {"id": 101, "preco": 33, "categoria": "Lanches"}]'::jsonb, '[]'::jsonb)$q$) ->> 'id') AS imp109 \gset
RESET ROLE;
SELECT teste.conferir((SELECT active FROM public.products WHERE id = 10991) IS TRUE,
  '14. religar volta o produto para o caixa e o delivery (o defeito: ficava desligado)');
SELECT teste.conferir(teste.importacao109(:'imp109') -> 'atualizados' -> 0 -> 'antes' ->> 'active' = 'false'
                      AND teste.importacao109(:'imp109') -> 'atualizados' -> 0 -> 'depois' ->> 'active' = 'true',
  '14. o registro guarda que ele estava desligado');
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.desfazer109(:'imp109') AS d109 \gset
RESET ROLE;
SELECT teste.conferir((:'d109'::jsonb ->> 'restaurados')::int = 2 AND (SELECT active FROM public.products WHERE id = 10991) IS FALSE
                      AND (SELECT price FROM public.products WHERE id = 101) = 30,
  '14. desfazer desliga de novo, e volta o preço do outro');
SELECT teste.conferir((:'d109'::jsonb ->> 'desligados_de_novo')::int = 1,
  '14. a resposta conta à parte o que saiu de novo do caixa e do delivery (ajuste 4; o defeito: entrava em "os que mudaram voltam ao que eram")');
ROLLBACK;

-- 15. Ajuste 2 da revisão: o produto importado que recebeu entrada ou
-- contagem pela tela de Estoque fica cadastrado, desligado, com o saldo. A
-- tela de Estoque e a contagem do celular gravam pela ajustar_estoque
-- (20270211): o saldo em public.estoque e a trilha em estoque_ajustes, nunca
-- em estoque_entradas (só a nota fiscal grava lá). Aqui o que a ajustar_estoque
-- grava é escrito como dono do banco. O defeito: o desfazer olhava só
-- estoque_entradas, apagava o produto, o saldo ia junto pela cascata e a
-- trilha ficava apontando para um produto que não existe.
BEGIN;
SELECT teste.funcionarios109();
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT (teste.json109($q$SELECT public.jarvas_importar_cardapio('estoque-109.pdf',
  '[{"nome": "Estoque Sonda 109", "preco": 10, "categoria": "Lanches"},
    {"nome": "Contado Zero 109", "preco": 11, "categoria": "Lanches"},
    {"nome": "Só o mínimo 109", "preco": 12, "categoria": "Lanches"},
    {"nome": "Sem estoque 109", "preco": 13, "categoria": "Lanches"}]'::jsonb,
  '[]'::jsonb, '[]'::jsonb)$q$) ->> 'id') AS imp109 \gset
RESET ROLE;
-- A entrada de 50 unidades pela tela de Estoque: o saldo e a trilha.
INSERT INTO public.estoque (produto_id, quantidade, minimo, tenant_id) VALUES ((teste.produto109('Estoque Sonda 109')).id, 50, 5, :A);
INSERT INTO public.estoque_ajustes (tenant_id, produto_id, produto_nome, modo, quantidade, saldo_antes, saldo_depois, ajustado_por, autorizado_por)
  VALUES (:A, (teste.produto109('Estoque Sonda 109')).id, 'Estoque Sonda 109', 'entrada', 50, 0, 50, 'gil109', 'Gil Gerente');
-- A contagem que deu zero: o saldo é zero, e só a trilha diz que alguém contou.
INSERT INTO public.estoque (produto_id, quantidade, minimo, tenant_id) VALUES ((teste.produto109('Contado Zero 109')).id, 0, 5, :A);
INSERT INTO public.estoque_ajustes (tenant_id, produto_id, produto_nome, modo, quantidade, saldo_antes, saldo_depois, ajustado_por, autorizado_por)
  VALUES (:A, (teste.produto109('Contado Zero 109')).id, 'Contado Zero 109', 'saldo', 0, 0, 0, 'gil109', 'Gil Gerente');
-- Só o mínimo mudado: a linha com saldo zero e sem trilha não é uso.
INSERT INTO public.estoque (produto_id, quantidade, minimo, tenant_id) VALUES ((teste.produto109('Só o mínimo 109')).id, 0, 3, :A);
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.desfazer109(:'imp109') AS d109 \gset
RESET ROLE;
SELECT teste.conferir((teste.produto109('Estoque Sonda 109')).active IS FALSE
                      AND (SELECT quantidade FROM public.estoque WHERE produto_id = (teste.produto109('Estoque Sonda 109')).id) = 50,
  '15. o produto com entrada de estoque pela tela fica cadastrado, desligado, com o saldo de 50 (o defeito: o desfazer o apagava com o saldo)');
SELECT teste.conferir((teste.produto109('Contado Zero 109')).active IS FALSE,
  '15. o produto contado pela tela, mesmo com saldo zero, fica cadastrado, desligado');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.estoque_ajustes ea
                                   WHERE ea.tenant_id = :A
                                     AND NOT EXISTS (SELECT 1 FROM public.products p WHERE p.id = ea.produto_id)),
  '15. a trilha do estoque continua apontando para produtos que existem');
SELECT teste.conferir((teste.produto109('Só o mínimo 109')).active IS FALSE AND (teste.produto109('Sem estoque 109')).active IS FALSE,
  '15. o que só teve o mínimo mudado, e o que não teve estoque nenhum, também ficam, desligados (ajuste 3)');
SELECT teste.conferir(:'d109'::jsonb = '{"desligados": 4, "restaurados": 0, "desligados_de_novo": 0, "mudados_depois": 0, "ja_removidos": 0}'::jsonb,
  '15. desfazer conta quatro desligados');
ROLLBACK;

-- 16. Ajuste 2 da revisão: a mesma chave de uma importação que já foi
-- desfeita é recusada, com a frase para mandar o PDF de novo, e nada entra.
-- O caso: a resposta da gravação se perde, a importação é desfeita em outro
-- aparelho, e o "Tentar de novo" manda a mesma chave. O defeito: o banco
-- devolvia a importação desfeita como se valesse, e a tela dizia "Pronto"
-- com produtos que não existem.
BEGIN;
SELECT teste.funcionarios109();
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT (teste.json109($q$SELECT public.jarvas_importar_cardapio('k.pdf', '[{"nome": "Chave Desfeita 109", "preco": 10, "categoria": "Lanches"}]'::jsonb,
  '[]'::jsonb, '[]'::jsonb, 'c1090000-0000-0000-0000-0000000000fe'::uuid)$q$) ->> 'id') AS imp109 \gset
SELECT teste.desfazer109(:'imp109') AS d109 \gset
SELECT teste.json109($q$SELECT public.jarvas_importar_cardapio('k.pdf', '[{"nome": "Chave Desfeita 109", "preco": 10, "categoria": "Lanches"}]'::jsonb,
  '[]'::jsonb, '[]'::jsonb, 'c1090000-0000-0000-0000-0000000000fe'::uuid)$q$) AS k109 \gset
RESET ROLE;
SELECT teste.conferir((:'d109'::jsonb ->> 'desligados')::int = 1, '16. a importação foi desfeita');
SELECT teste.conferir(:'k109'::jsonb ->> 'erro' = 'P0002 Esta importação já foi desfeita. Mande o PDF de novo.',
  '16. a mesma chave depois do desfazer é recusada com a frase (o defeito: voltava como se valesse)');
SELECT teste.conferir((SELECT count(*) FROM public.products WHERE name = 'Chave Desfeita 109' AND active) = 0
                      AND (SELECT count(*) FROM public.products WHERE name = 'Chave Desfeita 109') = 1
                      AND (SELECT count(*) FROM public.jarvas_importacoes_cardapio WHERE tenant_id = :A) = 1,
  '16. e nada entrou de novo');
ROLLBACK;

-- 17. Ajuste 3 da revisão: a venda feita sem internet antes do Desfazer chega
-- depois dele e é gravada, com o pagamento. O caso: a caixa vende a esfiha
-- importada sem internet; enquanto a venda espera na fila do aparelho, o
-- gerente desfaz a importação; a venda chega pela registrar_venda_completa,
-- que grava venda_itens.product_id. O defeito: o Desfazer apagava o produto
-- que ninguém tinha usado no banco, a venda caía em 23503 (chave estrangeira)
-- e era recusada para sempre, com o pagamento junto. Agora o Desfazer só
-- desliga: o produto continua existindo e a venda entra.
BEGIN;
SELECT teste.funcionarios109();
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT (teste.json109($q$SELECT public.jarvas_importar_cardapio('offline-109.pdf',
  '[{"nome": "Esfiha Offline 109", "preco": 8, "categoria": "Esfihas"}]'::jsonb, '[]'::jsonb, '[]'::jsonb)$q$) ->> 'id') AS imp109 \gset
RESET ROLE;
SELECT (teste.produto109('Esfiha Offline 109')).id AS esfiha109 \gset
SELECT count(*) AS produtos109 FROM public.products WHERE tenant_id = :A \gset
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.desfazer109(:'imp109') AS d109 \gset
RESET ROLE;
SELECT teste.como109('caixa', :A, 'c1090000-0000-0000-0000-00000000000d'); SET LOCAL ROLE authenticated;
SELECT teste.json109(format($q$SELECT to_jsonb(public.registrar_venda_completa('{"id": "v109-17", "subtotal": 8, "total": 8}'::jsonb,
  jsonb_build_array(jsonb_build_object('product_id', %s, 'nome', 'Esfiha Offline 109', 'preco', 8, 'qtd', 1)),
  '[{"metodo": "dinheiro", "valor": 8}]'::jsonb))$q$, :'esfiha109')) AS v109 \gset
RESET ROLE;
SELECT teste.conferir(:'d109'::jsonb = '{"desligados": 1, "restaurados": 0, "desligados_de_novo": 0, "mudados_depois": 0, "ja_removidos": 0}'::jsonb,
  '17. o Desfazer desliga a esfiha, sem apagar');
SELECT teste.conferir((SELECT count(*) FROM public.products WHERE tenant_id = :A) = :produtos109,
  '17. o Desfazer não apagou nenhum produto');
SELECT teste.conferir(:'v109'::jsonb = '"gravada"'::jsonb,
  '17. a venda feita sem internet antes do Desfazer chega depois e é gravada (o defeito: 23503, recusada para sempre)');
SELECT teste.conferir((SELECT product_id FROM public.venda_itens WHERE venda_id = 'v109-17') = :'esfiha109'::bigint
                      AND (SELECT sum(valor) FROM public.venda_pagamentos WHERE venda_id = 'v109-17') = 8,
  '17. com o item apontando para a esfiha e o pagamento junto');
SELECT teste.conferir((teste.produto109('Esfiha Offline 109')).active IS FALSE,
  '17. e a esfiha continua desligada, fora do caixa e do delivery');
ROLLBACK;

-- 18. Ajuste 3 da revisão: reimportar depois de um Desfazer. O app religa e
-- atualiza direto o produto que o Desfazer desligou e voltou no PDF (manda
-- "religar"), e a nova importação guarda que ele estava desligado, para o
-- novo Desfazer desligar de novo. O defeito: o Desfazer tinha apagado o
-- produto, e a reimportação não tinha o que religar.
BEGIN;
SELECT teste.funcionarios109();
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT (teste.json109($q$SELECT public.jarvas_importar_cardapio('volta-109.pdf',
  '[{"nome": "Volta 109", "preco": 10, "categoria": "Lanches"}]'::jsonb, '[]'::jsonb, '[]'::jsonb)$q$) ->> 'id') AS imp109 \gset
SELECT teste.desfazer109(:'imp109') AS d109 \gset
RESET ROLE;
SELECT COALESCE((teste.produto109('Volta 109')).id, 0) AS volta109 \gset
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.json109(format($q$SELECT public.jarvas_importar_cardapio('volta-109.pdf', '[]'::jsonb,
  jsonb_build_array(jsonb_build_object('id', %s, 'preco', 12, 'categoria', 'Lanches', 'religar', true)), '[]'::jsonb)$q$, :'volta109')) AS r109 \gset
RESET ROLE;
SELECT teste.conferir(:'r109'::jsonb ? 'id' AND (:'r109'::jsonb ->> 'atualizados')::int = 1 AND (:'r109'::jsonb ->> 'criados')::int = 0,
  '18. a reimportação religa o produto que o Desfazer desligou (o defeito: ele tinha sido apagado)');
SELECT teste.conferir((teste.produto109('Volta 109')).active IS TRUE AND (teste.produto109('Volta 109')).price = 12
                      AND (SELECT count(*) FROM public.products WHERE name = 'Volta 109') = 1,
  '18. o mesmo produto volta ligado, com o preço do PDF, sem nascer outro');
SELECT teste.conferir(teste.importacao109(:'r109'::jsonb ->> 'id') -> 'atualizados' -> 0 -> 'antes' = '{"price": 10, "category": "Lanches", "active": false}'::jsonb,
  '18. o registro da nova importação guarda que ele estava desligado');
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.desfazer109(:'r109'::jsonb ->> 'id') AS d109b \gset
RESET ROLE;
SELECT teste.conferir(:'d109b'::jsonb = '{"desligados": 0, "restaurados": 1, "desligados_de_novo": 1, "mudados_depois": 0, "ja_removidos": 0}'::jsonb
                      AND (teste.produto109('Volta 109')).active IS FALSE AND (teste.produto109('Volta 109')).price = 10,
  '18. o novo Desfazer desliga de novo, com o preço de antes, e conta à parte o que saiu de novo do caixa (ajuste 4)');
ROLLBACK;

-- 19. Ajuste 3 da revisão: o Desfazer nunca apaga produto, nem o grupo, nem o
-- saldo, e não olha venda por venda: desliga todos os criados de uma vez.
-- Um Desfazer com cem produtos e uma trilha de estoque de dez mil linhas
-- termina sem a conferência de uso que a revisão mediu lenta.
BEGIN;
SELECT teste.funcionarios109();
-- Os produtos da base têm id fixo; a sequência anda para depois do maior, para
-- os cem caberem (a sequência não volta no ROLLBACK, e só andar para a frente
-- não atrapalha os outros blocos).
SELECT setval(pg_get_serial_sequence('public.products', 'id'), (SELECT max(id) FROM public.products) + 1) \gset
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT (teste.json109(format($q$SELECT public.jarvas_importar_cardapio('cem-109.pdf', %L::jsonb, '[]'::jsonb, '[]'::jsonb)$q$,
  (SELECT jsonb_agg(jsonb_build_object('nome', 'Cem 109 ' || n, 'preco', 10, 'categoria', 'Lanches')) FROM generate_series(1, 100) AS g(n))))
  ->> 'id') AS imp109 \gset
RESET ROLE;
INSERT INTO public.estoque_ajustes (tenant_id, produto_id, produto_nome, modo, quantidade, saldo_antes, saldo_depois, ajustado_por, autorizado_por)
  SELECT :A, 101, 'Hambúrguer A', 'entrada', 1, 0, 1, 'gil109', 'Gil Gerente' FROM generate_series(1, 10000);
SELECT count(*) AS produtos109 FROM public.products WHERE tenant_id = :A \gset
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SET LOCAL statement_timeout = '8s';
SELECT teste.desfazer109(:'imp109') AS d109 \gset
RESET ROLE;
SELECT teste.conferir((:'d109'::jsonb ->> 'desligados')::int = 100 AND NOT (:'d109'::jsonb ? 'removidos'),
  '19. o Desfazer desliga os cem de uma vez, e a resposta não fala mais em apagar');
SELECT teste.conferir((SELECT count(*) FROM public.products WHERE tenant_id = :A) = :produtos109
                      AND NOT EXISTS (SELECT 1 FROM public.products WHERE name LIKE 'Cem 109 %' AND active),
  '19. nenhum produto foi apagado, e todos ficaram desligados');
ROLLBACK;


-- 20. Ajuste 5 da revisão: o produto apagado enquanto a pessoa conversava
-- com o Jarvas é recusado com frase própria, que não fala em outro
-- estabelecimento, com o código que diz à tela que tentar de novo não adianta,
-- e nada entra.
BEGIN;
SELECT teste.funcionarios109();
INSERT INTO public.products (id, name, price, category, active, tenant_id) VALUES (10995, 'Apagado 109', 12, 'Lanches', true, :A);
DELETE FROM public.products WHERE id = 10995;
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.json109($q$SELECT public.jarvas_importar_cardapio('apagado-109.pdf',
  '[{"nome": "Novo 109", "preco": 10, "categoria": "Lanches"}]'::jsonb,
  '[{"id": 10995, "preco": 13, "categoria": "Lanches"}]'::jsonb, '[]'::jsonb)$q$) ->> 'erro' AS e109 \gset
RESET ROLE;
SELECT teste.conferir(:'e109' = 'P0002 Um dos produtos que eu ia atualizar foi apagado enquanto conversávamos. Mande o PDF de novo.',
  '20. o produto apagado enquanto conversávamos tem frase própria, que não fala em outro estabelecimento (o defeito: "não é deste estabelecimento")');
SELECT teste.conferir((teste.produto109('Novo 109')).id IS NULL AND NOT EXISTS (SELECT 1 FROM public.jarvas_importacoes_cardapio),
  '20. e nada entrou');
ROLLBACK;

-- 21. Ajuste 5 da revisão: o Desfazer guarda no registro os atualizados que
-- ficaram como estavam. A cria a Sopa e é desfeita; B religa a Sopa; o dono
-- muda o preço na tela de Produtos e desfaz B, que deixa a Sopa como está,
-- ligada. Sem a lista, o app achava que a Sopa ainda era "desligada pelo
-- Desfazer" e, desligada à mão pelo dono, ela voltava calada na importação
-- seguinte.
BEGIN;
SELECT teste.funcionarios109();
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT (teste.json109($q$SELECT public.jarvas_importar_cardapio('sopa-109.pdf',
  '[{"nome": "Sopa 109", "preco": 10, "categoria": "Sopas"}]'::jsonb, '[]'::jsonb, '[]'::jsonb)$q$) ->> 'id') AS impa109 \gset
SELECT teste.desfazer109(:'impa109') AS da109 \gset
RESET ROLE;
SELECT COALESCE((teste.produto109('Sopa 109')).id, 0) AS sopa109 \gset
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT (teste.json109(format($q$SELECT public.jarvas_importar_cardapio('sopa-109.pdf', '[]'::jsonb,
  jsonb_build_array(jsonb_build_object('id', %s, 'preco', 12, 'categoria', 'Sopas', 'religar', true)), '[]'::jsonb)$q$, :'sopa109')) ->> 'id') AS impb109 \gset
RESET ROLE;
-- O dono muda o preço da Sopa na tela de Produtos.
UPDATE public.products SET price = 14 WHERE id = :sopa109;
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.desfazer109(:'impb109') AS db109 \gset
RESET ROLE;
SELECT teste.conferir(:'db109'::jsonb = '{"desligados": 0, "restaurados": 0, "desligados_de_novo": 0, "mudados_depois": 1, "ja_removidos": 0}'::jsonb
                      AND (teste.produto109('Sopa 109')).active IS TRUE AND (teste.produto109('Sopa 109')).price = 14,
  '21. o Desfazer da reimportação deixa como está a Sopa que o dono mudou depois, ligada, e a resposta continua a mesma');
SELECT teste.conferir(teste.importacao109(:'impb109') -> 'resultado_desfazer' -> 'ficaram' = to_jsonb(ARRAY[:sopa109::bigint]),
  '21. o registro guarda que a Sopa ficou como estava (o defeito: nada dizia isso, e o app a tratava como desligada pelo Desfazer)');
SELECT teste.conferir(teste.importacao109(:'impa109') -> 'resultado_desfazer' -> 'ficaram' = '[]'::jsonb,
  '21. o Desfazer que desligou tudo guarda a lista vazia');
ROLLBACK;
