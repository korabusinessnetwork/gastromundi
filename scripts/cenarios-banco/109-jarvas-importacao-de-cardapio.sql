-- Cenários da 20270218 (rodada 218): o Jarvas cadastra o cardápio a partir de
-- um PDF. O banco grava a importação inteira numa chamada só
-- (jarvas_importar_cardapio), guarda o registro do que entrou e do que mudou,
-- e desfaz pelo registro (jarvas_desfazer_importacao_cardapio) dentro do
-- prazo: apaga os produtos criados que ninguém usou, desliga os que já foram
-- usados e volta os atualizados ao que eram, se ninguém mexeu neles depois.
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
          AND i.atualizados -> 0 -> 'antes' = '{"price": 30, "category": "Lanches"}'::jsonb
          AND i.atualizados -> 0 -> 'depois' = '{"price": 32, "category": "Lanches"}'::jsonb
          AND i.desfazer_ate = now() + interval '24 hours' AND i.desfeita_em IS NULL
     FROM public.jarvas_importacoes_cardapio i WHERE i.id = :'imp109'::uuid),
  '1. o registro guarda quem importou, o arquivo, os criados, o antes e o depois dos atualizados e o prazo de 24 horas');
SELECT teste.conferir((:'r109'::jsonb -> 'ids') = teste.importacao109(:'imp109') -> 'criados',
  '1. a resposta devolve os ids criados, na ordem da lista');
ROLLBACK;

-- 2. Desfazer apaga os criados que ninguém usou e volta o atualizado; desfazer
-- de novo é recusado.
BEGIN;
SELECT teste.funcionarios109();
SELECT teste.como109('gerente', :A, 'c1090000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT (teste.importar109() ->> 'id') AS imp109 \gset
SELECT teste.desfazer109(:'imp109') AS d109 \gset
SELECT teste.desfazer109(:'imp109') ->> 'erro' AS d109b \gset
RESET ROLE;
SELECT teste.conferir(:'d109'::jsonb = '{"removidos": 2, "desligados": 0, "restaurados": 1, "mudados_depois": 0, "ja_removidos": 0}'::jsonb,
  '2. desfazer apaga os dois criados e volta o atualizado');
SELECT teste.conferir((teste.produto109('X-Bacon 109')).id IS NULL AND (teste.produto109('Suco 109')).id IS NULL, '2. os criados sumiram do cadastro');
SELECT teste.conferir((teste.produto109('Hambúrguer A')).price = 30, '2. o Hambúrguer A voltou para R$ 30,00');
SELECT teste.conferir((teste.importacao109(:'imp109') ->> 'desfeita_em')::timestamptz = now() AND teste.importacao109(:'imp109') ->> 'desfeita_por' = 'gil109'
                      AND teste.importacao109(:'imp109') -> 'resultado_desfazer' = :'d109'::jsonb,
  '2. o registro guarda quando, quem e o que o desfazer fez');
SELECT teste.conferir(:'d109b' = 'P0001 Esta importação já foi desfeita.', '2. desfazer de novo é recusado');
ROLLBACK;

-- 3. Produto criado que já foi usado (vendido, numa comanda aberta) fica,
-- desligado, para não perder o histórico; o atualizado que alguém mudou
-- depois fica como está; o criado que alguém já apagou é contado.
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
SELECT teste.conferir(:'d109'::jsonb = '{"removidos": 1, "desligados": 2, "restaurados": 1, "mudados_depois": 1, "ja_removidos": 1}'::jsonb,
  '3. desfazer conta o que apagou, desligou, voltou, deixou e o que já não existia');
SELECT teste.conferir((teste.produto109('Vendido 109')).active IS FALSE AND (teste.produto109('Na comanda 109')).active IS FALSE,
  '3. o vendido e o da comanda aberta ficam cadastrados, desligados');
SELECT teste.conferir((SELECT product_id FROM public.venda_itens WHERE venda_id = 'v109-1') = (teste.produto109('Vendido 109')).id,
  '3. a venda continua apontando para o produto');
SELECT teste.conferir((teste.produto109('Livre 109')).id IS NULL, '3. o que ninguém usou foi apagado');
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
SELECT teste.conferir(:'d109' = 'P0001 O prazo para desfazer esta importação acabou. Ajuste os produtos na tela de Produtos.',
  '4. depois do prazo, desfazer é recusado com o caminho do que fazer');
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
SELECT teste.conferir(NOT has_function_privilege('anon', 'public.jarvas_importar_cardapio(text, jsonb, jsonb, jsonb)', 'EXECUTE')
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
UPDATE public.tenants SET plano_codigo = 'completo' WHERE id = :A;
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
SELECT teste.conferir(teste.json109($q$SELECT public.jarvas_importar_cardapio('b.pdf', '[]'::jsonb,
    '[{"id": 101, "preco": 1, "categoria": "Lanches"}]'::jsonb, '[]'::jsonb)$q$) ->> 'erro'
    = '22023 Um dos produtos para atualizar não é deste estabelecimento.',
  '7. nem atualiza um produto da loja A pela importação');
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
-- cada opção com o acréscimo; desfazer apaga tudo junto.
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
SELECT teste.conferir((:'d109'::jsonb ->> 'removidos')::int = 3 AND NOT EXISTS (
    SELECT 1 FROM public.grupos_escolha g JOIN public.products p ON p.id = g.produto_id WHERE p.name LIKE 'Pizza 109%'),
  '9. desfazer apaga o principal, os tamanhos e o grupo');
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
