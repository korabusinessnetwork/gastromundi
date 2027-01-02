-- Cenários da 20270522 (rodada 346, TD116): quem cozinha lê a Ficha Técnica pela
-- função fichas_da_cozinha, sem os custos, e as chaves de config com preço de
-- compra ou dado de fornecedor só aparecem para a gerência ativa no cadastro.
--
-- O DEFEITO: a tela da Ficha Técnica é da gerência, mas a regra config_select_auth
-- entregava a chave fichas_tecnicas inteira, com o custo de cada ingrediente, a
-- qualquer login da loja que pedisse pela API.
--
-- O que se confere aqui, como o PostgREST faz (papel do token e a RLS valendo):
--   1. pela tabela, o custo só aparece para o gerente e o administrador ativos: a
--      garçom, o caixa (com e sem Relatórios), a rebaixada e o desligado com o token
--      antigo, o login sem cadastro, a outra loja e o visitante não leem, nem com um
--      filtro que force um erro;
--   2. as chaves que o app usa continuam legíveis para todos, uma a uma, e fora as
--      cinco fechadas ninguém ganhou nem perdeu leitura (comparado com e sem a regra);
--   3. o retorno da escrita não mostra o custo, e quem não lê não grava por cima, nem
--      com uma regra de escrita aberta por engano;
--   4. a função devolve só os campos permitidos, no formato exato, igual para os quatro
--      cargos, com o nome atual do ingrediente ligado ao cadastro e, na ficha sem a
--      unidade, a unidade de consumo dele;
--   5. quem pode chamar: a permissão Cozinha da pessoa, do cargo ou o padrão; o
--      desligado, o login sem cadastro, a plataforma, o visitante e a loja bloqueada
--      pela mensalidade não recebem nada, e cada loja recebe só a dela;
--   6. ficha fora do formato não quebra as outras nem deixa o custo sair;
--   7. a regra de leitura roda a função do cadastro uma vez por consulta, e nenhuma vez
--      na leitura da abertura do sistema;
--   8. o catálogo: a regra, a função, quem a executa e o tempo real.
-- A 20270522 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

CREATE OR REPLACE FUNCTION teste.login211(p_n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('c2110000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid;
$$;
-- O token de quem age: o número do login, o cargo escrito no token e a loja.
CREATE OR REPLACE FUNCTION teste.como211(p_n integer, p_papel text, p_tenant uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', teste.login211(p_n), 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant))::text, true);
$$;
-- Executa como quem chama e devolve o primeiro valor da resposta, ou "SQLSTATE mensagem".
CREATE OR REPLACE FUNCTION teste.pede211(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_resposta text;
BEGIN
  EXECUTE p_sql INTO v_resposta;
  RETURN v_resposta;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- As cinco chaves fechadas e as outras que o app lê ou grava (cenário 143, mais a
-- meta do mês e as de tela).
CREATE OR REPLACE FUNCTION teste.fechadas211() RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY['cmv_maximo', 'compras', 'fichas_tecnicas', 'fornecedores', 'impostos'];
$$;
CREATE OR REPLACE FUNCTION teste.abertas211() RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY['caixa_aberto', 'categorias_extra', 'config_impressao', 'dias_alerta_validade', 'fundo_atual', 'limite_sangria', 'meios_pagamento',
               'meta_faturamento_mensal', 'metodos_custom', 'metodos_tef', 'modo_pdv', 'ponte_endereco', 'ponte_local_ativa',
               'primeiros_passos_equipe_pulada', 'sessao_aberta_em', 'taxa_servico', 'taxa_servico_percentual', 'uma_chave_nova_211'];
$$;
-- O que quem chama lê: as chaves, em ordem.
CREATE OR REPLACE FUNCTION teste.chaves_lidas211() RETURNS text[] LANGUAGE sql AS $$
  SELECT COALESCE(array_agg(key ORDER BY key), '{}') FROM public.config;
$$;
-- Quem chama não chega ao custo (o 987.65 e o "Fornecedor Secreto") por nenhum destes
-- pedidos pela tabela: direto, contando, procurando no texto, abrindo a lista e forçando
-- um erro de conversão, que traria o valor na mensagem.
CREATE OR REPLACE FUNCTION teste.sem_custo211() RETURNS boolean LANGUAGE sql AS $$
  SELECT bool_and(r IS NULL OR r = '0')
    FROM unnest(ARRAY[
      $q$ SELECT value FROM public.config WHERE key = 'fichas_tecnicas' $q$,
      $q$ SELECT count(*) FROM public.config WHERE key = ANY (teste.fechadas211()) $q$,
      $q$ SELECT count(*) FROM public.config WHERE value::text ~ '987.65|Secreto' $q$,
      $q$ SELECT string_agg(key, ',') FROM public.config WHERE key LIKE 'ficha%' OR key LIKE 'compra%' $q$,
      $q$ SELECT i ->> 'custoUnit' FROM public.config c, jsonb_array_elements(c.value) f, jsonb_array_elements(f -> 'ingredientes') i WHERE c.key = 'fichas_tecnicas' $q$,
      $q$ SELECT 1 FROM public.config WHERE key = 'fichas_tecnicas' AND value::text::integer > 0 $q$,
      $q$ SELECT value::text::integer FROM public.config WHERE key = 'compras' $q$
    ]) AS p(sql), LATERAL teste.pede211(p.sql) AS r;
$$;
GRANT USAGE ON SCHEMA teste TO service_role;
GRANT EXECUTE ON FUNCTION teste.login211(integer), teste.como211(integer, text, uuid), teste.pede211(text), teste.fechadas211(), teste.abertas211(),
  teste.chaves_lidas211(), teste.sem_custo211() TO anon, authenticated, service_role;

-- Loja A: 1 Ana (admin), 2 Gil (gerente), 3 Carla (caixa), 4 Gabi (garçom), 5 Rita (era
-- gerente, virou caixa), 6 Ugo (gerente desligado), 7 Caio (garçom desligado), 8 Téo
-- (garçom sem Cozinha no cadastro dele), 9 Nina (caixa com Relatórios). Loja B: 11 Beto
-- (admin) e 12 Bia (garçom). 13 é a Kora, da plataforma. 14 não tem cadastro.
CREATE OR REPLACE FUNCTION teste.loja211() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email) SELECT teste.login211(n), 'pessoa' || n || '.211@loja.test' FROM generate_series(1, 13) n;
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id, permissions)
  SELECT 21100 + p.n, p.nome, lower(p.nome) || '211', p.cargo, p.ativo, p.loja::uuid, teste.login211(p.n), p.permissoes::jsonb
    FROM (VALUES
      (1, 'Ana', 'admin', true, 'aaaaaaaa-0000-0000-0000-000000000001', NULL),
      (2, 'Gil', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', NULL),
      (3, 'Carla', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', NULL),
      (4, 'Gabi', 'garcom', true, 'aaaaaaaa-0000-0000-0000-000000000001', NULL),
      (5, 'Rita', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', NULL),
      (6, 'Ugo', 'gerente', false, 'aaaaaaaa-0000-0000-0000-000000000001', NULL),
      (7, 'Caio', 'garcom', false, 'aaaaaaaa-0000-0000-0000-000000000001', NULL),
      (8, 'Teo', 'garcom', true, 'aaaaaaaa-0000-0000-0000-000000000001', '{"cozinha": false}'),
      (9, 'Nina', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', '{"relatorio": true}'),
      (11, 'Beto', 'admin', true, 'bbbbbbbb-0000-0000-0000-000000000002', NULL),
      (12, 'Bia', 'garcom', true, 'bbbbbbbb-0000-0000-0000-000000000002', NULL),
      (13, 'Kora', 'plataforma', true, NULL, NULL)) AS p(n, nome, cargo, ativo, loja, permissoes);
  INSERT INTO public.products (id, name, price, category, tenant_id, unidade_estoque, unidade_consumo) VALUES
    (21101, 'Pizza 211', 60, 'Pizzas', 'aaaaaaaa-0000-0000-0000-000000000001', 'un', NULL),
    (21102, 'Queijo mussarela 211', 987.65, 'Insumo', 'aaaaaaaa-0000-0000-0000-000000000001', 'kg', 'g'),
    (21103, 'Molho 211', 987.65, 'Insumo', 'aaaaaaaa-0000-0000-0000-000000000001', 'L', NULL),
    (21104, 'Azeite 211', 987.65, 'Insumo', 'aaaaaaaa-0000-0000-0000-000000000001', 'mL', '  '),
    (21201, 'Segredo da loja B 211', 987.65, 'Insumo', 'bbbbbbbb-0000-0000-0000-000000000002', 'segredo', 'segredo');
  DELETE FROM public.role_permissions WHERE tenant_id IN ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002');
  DELETE FROM public.config WHERE tenant_id IN ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002');
  INSERT INTO public.config (tenant_id, key, value)
  SELECT t.id, k.chave, '"valor aberto"'::jsonb
    FROM (VALUES ('aaaaaaaa-0000-0000-0000-000000000001'::uuid), ('bbbbbbbb-0000-0000-0000-000000000002'::uuid)) AS t(id), unnest(teste.abertas211()) AS k(chave);
  INSERT INTO public.config (tenant_id, key, value) VALUES
    -- A ficha de verdade: quantidade e custo em texto, como a tela grava; o primeiro
    -- ingrediente ligado ao cadastro com o nome de antes, o segundo digitado à mão. E um
    -- campo novo em cada nível, que ninguém pôs na lista do que pode sair.
    ('aaaaaaaa-0000-0000-0000-000000000001', 'fichas_tecnicas', '[
      {"id": "f1", "produtoId": 21101, "nome": "Pizza", "categoria": "Pizzas", "rendimento": "4", "preparo": "Abrir a massa.\nAssar 10 minutos.",
       "custoTotal": "987.65", "margem": 987.65, "fornecedor": "Fornecedor Secreto",
       "ingredientes": [{"produtoId": 21102, "nome": "Mussarela", "qtd": "0.8", "unidade": "kg", "custoUnit": "987.65", "fornecedor": "Fornecedor Secreto"},
                        {"produtoId": null, "nome": "Orégano", "qtd": "5", "unidade": "g", "custoUnit": "987.65"}]}]'),
    ('aaaaaaaa-0000-0000-0000-000000000001', 'compras', '[{"id": "c1", "fornecedor": "Fornecedor Secreto", "total": 987.65}]'),
    ('aaaaaaaa-0000-0000-0000-000000000001', 'fornecedores', '[{"id": "n1", "nome": "Fornecedor Secreto"}]'),
    ('aaaaaaaa-0000-0000-0000-000000000001', 'impostos', '[{"id": "i1", "aliquota": "987.65"}]'),
    ('aaaaaaaa-0000-0000-0000-000000000001', 'cmv_maximo', '35'),
    ('bbbbbbbb-0000-0000-0000-000000000002', 'fichas_tecnicas', '[{"id": "b1", "produtoId": 201, "nome": "Da loja B", "categoria": "", "rendimento": "1", "preparo": "",
       "ingredientes": [{"produtoId": null, "nome": "Pão da B", "qtd": "1", "unidade": "un", "custoUnit": "987.65"}]}]');
$$;
-- O que a cozinha da loja A recebe, campo a campo.
CREATE OR REPLACE FUNCTION teste.esperado211() RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT '[{"produtoId": "21101", "nome": "Pizza", "categoria": "Pizzas", "rendimento": "4", "preparo": "Abrir a massa.\nAssar 10 minutos.",
            "ingredientes": [{"nome": "Queijo mussarela 211", "qtd": "0.8", "unidade": "kg"}, {"nome": "Orégano", "qtd": "5", "unidade": "g"}]}]'::jsonb;
$$;
GRANT EXECUTE ON FUNCTION teste.esperado211() TO anon, authenticated;

-- ── 1. Pela tabela, o custo é só da gerência ativa ────────────────
BEGIN;
SELECT teste.loja211();
SELECT teste.como211(4, 'garcom', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.pede211($q$ SELECT value FROM public.config WHERE key = 'fichas_tecnicas' $q$) IS NULL, '211.1 a garçom não lê a ficha com o custo pela tabela (o defeito)');
SELECT teste.conferir(teste.sem_custo211(), '211.1 nem contando, procurando no texto, abrindo a lista ou forçando um erro');
RESET ROLE;
SELECT teste.como211(3, 'caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.sem_custo211(), '211.1 o caixa também não');
RESET ROLE;
SELECT teste.como211(9, 'caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.sem_custo211(), '211.1 nem o caixa com a permissão Relatórios');
RESET ROLE;
SELECT teste.como211(5, 'gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.sem_custo211(), '211.1 a gerente rebaixada, com o token de gerente ainda valendo, não');
RESET ROLE;
SELECT teste.como211(6, 'gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.sem_custo211(), '211.1 o gerente desligado, com o token ainda valendo, não');
RESET ROLE;
SELECT teste.como211(7, 'garcom', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.sem_custo211(), '211.1 a garçom desligada também não');
RESET ROLE;
SELECT teste.como211(14, 'admin', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.sem_custo211(), '211.1 nem um token que diz administrador e não tem cadastro');
RESET ROLE;
SELECT teste.como211(11, 'admin', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.sem_custo211(), '211.1 nem o administrador da loja B com um token que diz loja A');
RESET ROLE;
SELECT teste.como211(13, 'garcom', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.sem_custo211(), '211.1 nem a plataforma com um token sem o cargo dela');
RESET ROLE;
SELECT teste.como211(11, 'admin', :B); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.pede211($q$ SELECT string_agg(value::text, '') FROM public.config WHERE key = 'fichas_tecnicas' $q$) ~ 'Da loja B'
                  AND teste.pede211($q$ SELECT count(*) FROM public.config WHERE value::text ~ 'Secreto' $q$) = '0', '211.1 o administrador da loja B lê a dele, e só a dele');
RESET ROLE;
-- O visitante sem acesso à tabela já para antes; com o acesso que o Supabase dá, para na regra, sem erro.
GRANT SELECT ON public.config TO anon;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(teste.sem_custo211() AND teste.pede211($q$ SELECT count(*) FROM public.config $q$) = '0', '211.1 o visitante continua sem ler nada, e sem erro');
RESET ROLE;
SELECT teste.como211(2, 'gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.pede211($q$ SELECT value -> 0 -> 'ingredientes' -> 0 ->> 'custoUnit' FROM public.config WHERE key = 'fichas_tecnicas' $q$) = '987.65'
                  AND teste.chaves_lidas211() @> teste.fechadas211(), '211.1 o gerente ativo lê a ficha com o custo e as outras quatro');
RESET ROLE;
SELECT teste.como211(1, 'admin', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.pede211($q$ SELECT value -> 0 -> 'ingredientes' -> 0 ->> 'custoUnit' FROM public.config WHERE key = 'fichas_tecnicas' $q$) = '987.65'
                  AND teste.chaves_lidas211() @> teste.fechadas211(), '211.1 e o administrador ativo também');
RESET ROLE;
SELECT teste.como211(13, 'plataforma', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.chaves_lidas211() @> teste.fechadas211(), '211.1 a regra nova não barra o super-admin ativo no caminho que já existia');
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT teste.conferir(teste.pede211($q$ SELECT count(*) FROM public.config WHERE key = ANY (teste.fechadas211()) $q$) = '6', '211.1 e o servidor continua lendo tudo');
RESET ROLE;
ROLLBACK;

-- ── 2. As outras chaves continuam como estavam ────────────────────
-- Todos os logins, com e sem a regra: a diferença é só as cinco fechadas, e só para
-- quem não é da gerência ativa.
CREATE OR REPLACE FUNCTION teste.leituras211() RETURNS TABLE (quem text, chaves text[]) LANGUAGE plpgsql AS $$
DECLARE v record;
BEGIN
  FOR v IN SELECT * FROM (VALUES
      ('admin', 1, 'admin', 'a'), ('gerente', 2, 'gerente', 'a'), ('caixa', 3, 'caixa', 'a'), ('garcom', 4, 'garcom', 'a'), ('rebaixada', 5, 'gerente', 'a'),
      ('gerente desligado', 6, 'gerente', 'a'), ('garcom desligada', 7, 'garcom', 'a'), ('garcom sem cozinha', 8, 'garcom', 'a'), ('caixa com relatorios', 9, 'caixa', 'a'),
      ('admin da B', 11, 'admin', 'b'), ('garcom da B', 12, 'garcom', 'b'), ('sem cadastro', 14, 'admin', 'a')) AS l(nome, n, papel, loja) LOOP
    PERFORM teste.como211(v.n, v.papel, CASE v.loja WHEN 'a' THEN 'aaaaaaaa-0000-0000-0000-000000000001' ELSE 'bbbbbbbb-0000-0000-0000-000000000002' END::uuid);
    PERFORM set_config('role', 'authenticated', true);
    quem := v.nome;
    -- Por EXECUTE: o plano guardado continuaria com a regra que o cenário tira adiante.
    EXECUTE 'SELECT teste.chaves_lidas211()' INTO chaves;
    PERFORM set_config('role', 'none', true);
    RETURN NEXT;
  END LOOP;
END $$;
BEGIN;
SELECT teste.loja211();
CREATE TEMP TABLE com211 ON COMMIT DROP AS SELECT * FROM teste.leituras211();
SELECT teste.conferir((SELECT bool_and(l.chaves @> ARRAY[k]) FROM com211 l), '211.2 todos os logins, inclusive o desligado, continuam lendo ' || k) FROM unnest(teste.abertas211()) AS k;
SELECT teste.conferir((SELECT array_agg(quem ORDER BY quem) FROM com211 WHERE chaves && teste.fechadas211()) = ARRAY['admin', 'admin da B', 'gerente'],
  '211.2 e as cinco fechadas só aparecem para a gerência ativa');
DROP POLICY config_select_custo_so_gerencia ON public.config;
CREATE TEMP TABLE sem211 ON COMMIT DROP AS SELECT * FROM teste.leituras211();
SELECT teste.conferir((SELECT count(*) = 12 AND bool_and(s.chaves @> c.chaves
    AND ARRAY(SELECT unnest(s.chaves) EXCEPT SELECT unnest(c.chaves)) <@ teste.fechadas211()) FROM com211 c JOIN sem211 s USING (quem)),
  '211.2 comparado com o banco sem a regra, ninguém perdeu outra chave nem ganhou nenhuma');
SELECT teste.conferir((SELECT chaves @> teste.fechadas211() FROM sem211 WHERE quem = 'garcom'), '211.2 (sem a regra, a garçom lia as cinco: é ela que segura)');
ROLLBACK;

-- ── 3. O retorno da escrita ───────────────────────────────────────
BEGIN;
SELECT teste.loja211();
CREATE OR REPLACE FUNCTION teste.escritas211() RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(COALESCE(left(r, 5), 'nada'), ' ' ORDER BY o)
    FROM unnest(ARRAY[
      $q$ UPDATE public.config SET value = value WHERE key = 'fichas_tecnicas' RETURNING value $q$,
      $q$ UPDATE public.config SET key = 'ponte_endereco' WHERE key = 'fichas_tecnicas' RETURNING value $q$,
      $q$ DELETE FROM public.config WHERE key = 'fichas_tecnicas' RETURNING value $q$,
      $q$ INSERT INTO public.config (key, value) VALUES ('fichas_tecnicas', '[]') RETURNING value $q$,
      $q$ INSERT INTO public.config (key, value) VALUES ('fichas_tecnicas', '[]') ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value RETURNING value $q$,
      $q$ INSERT INTO public.config (key, value) VALUES ('fichas_tecnicas', '[]') ON CONFLICT (tenant_id, key) DO UPDATE SET value = public.config.value RETURNING value $q$
    ]) WITH ORDINALITY AS p(sql, o), LATERAL teste.pede211(p.sql) AS r;
$$;
GRANT EXECUTE ON FUNCTION teste.escritas211() TO authenticated;
SELECT teste.como211(4, 'garcom', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.escritas211() = 'nada nada nada 42501 42501 42501', '211.3 a garçom não lê o custo pelo retorno de nenhuma escrita');
RESET ROLE;
SELECT teste.como211(3, 'caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.escritas211() = 'nada nada nada 42501 42501 42501', '211.3 o caixa também não');
SELECT teste.conferir(teste.pede211($q$ INSERT INTO public.config (key, value) VALUES ('ponte_endereco', '"http://caixa:7070"')
    ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value RETURNING value $q$) = '"http://caixa:7070"', '211.3 e continua gravando o endereço da Ponte, com o retorno');
RESET ROLE;
SELECT teste.como211(6, 'gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.escritas211() = 'nada nada nada 42501 42501 42501', '211.3 nem o gerente desligado');
RESET ROLE;
SELECT teste.como211(5, 'gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.escritas211() = 'nada nada nada 42501 42501 42501', '211.3 nem a gerente rebaixada');
RESET ROLE;
-- As travas de escrita da 20270313 fora e uma regra aberta por engano: só com a de
-- leitura, quem não lê a lista continua sem ver o retorno e sem gravar por cima dela.
DROP POLICY config_insert_so_gestao_ativa ON public.config;
DROP POLICY config_update_so_gestao_ativa ON public.config;
DROP POLICY config_delete_so_gestao_ativa ON public.config;
CREATE POLICY aberta211 ON public.config FOR ALL USING (true) WITH CHECK (true);
SELECT teste.como211(4, 'garcom', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.escritas211() !~ '\[' AND teste.pede211($q$ UPDATE public.config SET value = '"mudou"' WHERE key = 'modo_pdv' RETURNING value $q$) = '"mudou"',
  '211.3 (com a escrita aberta por engano a garçom grava outra chave) e a ficha segue sem voltar no retorno');
RESET ROLE;
SELECT teste.conferir((SELECT value -> 0 ->> 'id' = 'f1' FROM public.config WHERE tenant_id = :A AND key = 'fichas_tecnicas'),
  '211.3 e a lista gravada continua inteira: quem não lê não grava uma lista vazia por cima');
ROLLBACK;
BEGIN;
SELECT teste.loja211();
SELECT teste.como211(2, 'gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.pede211($q$ INSERT INTO public.config (key, value) VALUES ('fichas_tecnicas', '[{"id": "nova"}]')
    ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value RETURNING value -> 0 ->> 'id' $q$) = 'nova', '211.3 o gerente ativo continua gravando a ficha, com o retorno');
RESET ROLE;
SELECT teste.como211(1, 'admin', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT bool_and(teste.pede211(format($q$ INSERT INTO public.config (key, value) VALUES (%L, '[1]')
    ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value RETURNING value ->> 0 $q$, k)) = '1') FROM unnest(teste.fechadas211()) AS k), '211.3 e o administrador, as cinco');
RESET ROLE;
ROLLBACK;

-- ── 4. O que a função devolve ─────────────────────────────────────
BEGIN;
SELECT teste.loja211();
SELECT teste.como211(4, 'garcom', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.pede211('SELECT public.fichas_da_cozinha()')::jsonb = teste.esperado211(),
  '211.4 a garçom recebe a receita, com o nome atual do ingrediente, e nenhum campo fora da lista');
SELECT teste.conferir(teste.pede211('SELECT public.fichas_da_cozinha()') !~* '987|custo|margem|fornecedor|secreto|"id"', '211.4 nem o custo, nem o fornecedor, nem o que não foi escolhido');
RESET ROLE;
SELECT teste.como211(3, 'caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.pede211('SELECT public.fichas_da_cozinha()')::jsonb = teste.esperado211(), '211.4 o caixa recebe o mesmo');
RESET ROLE;
SELECT teste.como211(2, 'gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.pede211('SELECT public.fichas_da_cozinha()')::jsonb = teste.esperado211(), '211.4 o gerente também, sem o custo');
RESET ROLE;
SELECT teste.como211(1, 'admin', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.pede211('SELECT public.fichas_da_cozinha()')::jsonb = teste.esperado211(), '211.4 e o administrador');
RESET ROLE;
-- O ingrediente ligado a um produto que não existe mais, ou que é de outra loja: fica o
-- nome escrito na ficha, e o da outra loja não aparece.
UPDATE public.config SET value = '[{"produtoId": "21101", "nome": "Pizza", "rendimento": 1, "ingredientes": [
    {"produtoId": 21201, "nome": "Tempero", "qtd": 2, "unidade": "g"}, {"produtoId": 999999, "nome": "Saiu do cadastro", "qtd": 1, "unidade": "un"},
    {"produtoId": "21102", "nome": "Mussarela", "qtd": 3, "unidade": "g"}, {"produtoId": 21102, "nome": "", "qtd": 4, "unidade": "g"}]}]'
 WHERE tenant_id = :A AND key = 'fichas_tecnicas';
SELECT teste.como211(4, 'garcom', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT string_agg(i ->> 'nome', '|' ORDER BY o) = 'Tempero|Saiu do cadastro|Queijo mussarela 211|Queijo mussarela 211'
    FROM jsonb_array_elements(teste.pede211('SELECT public.fichas_da_cozinha()')::jsonb -> 0 -> 'ingredientes') WITH ORDINALITY AS x(i, o)),
  '211.4 o nome vem do cadastro da própria loja, senão o escrito na ficha, na ordem dela');
RESET ROLE;
-- A ficha sem a unidade: a de consumo do produto da própria loja, senão a de estoque
-- dele (a ordem de labelConsumo, do app). O que a ficha diz vale mais, a unidade que não
-- é texto conta como vazia, e nada mais do produto sai, nem o preço.
UPDATE public.config SET value = '[{"produtoId": "21101", "nome": "Pizza", "rendimento": 1, "ingredientes": [
    {"produtoId": 21102, "qtd": "200", "unidade": ""}, {"produtoId": 21102, "qtd": "200", "unidade": "   "}, {"produtoId": "21102", "qtd": "200"},
    {"produtoId": 21102, "qtd": "200", "unidade": null}, {"produtoId": 21102, "qtd": "200", "unidade": {"custoUnit": 987.65}},
    {"produtoId": 21102, "qtd": "0.2", "unidade": "kg"}, {"produtoId": 21103, "qtd": "2", "unidade": ""}, {"produtoId": 21104, "qtd": "5", "unidade": ""},
    {"produtoId": 21201, "nome": "Tempero", "qtd": "3", "unidade": ""}, {"produtoId": 999999, "nome": "Saiu do cadastro", "qtd": "4", "unidade": " "},
    {"produtoId": null, "nome": "Sal", "qtd": "5", "unidade": ""}]}]'
 WHERE tenant_id = :A AND key = 'fichas_tecnicas';
SELECT teste.como211(4, 'garcom', :A); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE unidades211 ON COMMIT DROP AS
  SELECT o, i FROM jsonb_array_elements(teste.pede211('SELECT public.fichas_da_cozinha()')::jsonb -> 0 -> 'ingredientes') WITH ORDINALITY AS x(i, o);
SELECT teste.conferir((SELECT string_agg(i ->> 'unidade', ' ' ORDER BY o) = 'g g g g g' FROM unidades211 WHERE o <= 5),
  '211.4 a ficha sem a unidade recebe a de consumo do produto ligado, em cada forma de estar vazia');
SELECT teste.conferir((SELECT i ->> 'unidade' = 'kg' FROM unidades211 WHERE o = 6), '211.4 a unidade que a ficha diz vale mais que a do produto');
SELECT teste.conferir((SELECT string_agg(i ->> 'unidade', ' ' ORDER BY o) = 'L mL' FROM unidades211 WHERE o IN (7, 8)), '211.4 produto sem unidade de consumo: a de estoque, como no app');
SELECT teste.conferir((SELECT count(*) = 3 AND bool_and(i -> 'unidade' = 'null') FROM unidades211 WHERE o >= 9),
  '211.4 sem produto, com o que saiu do cadastro ou com o de outra loja, a unidade vem vazia, e a da outra loja não aparece');
SELECT teste.conferir((SELECT count(*) = 11 AND bool_and((SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(i) k) = ARRAY['nome', 'qtd', 'unidade']) AND string_agg(i::text, '') !~* '987|segredo|insumo'
    FROM unidades211), '211.4 e do produto não sai mais nada, nem o preço');
RESET ROLE;
DELETE FROM public.config WHERE tenant_id = :A AND key = 'fichas_tecnicas';
SELECT teste.como211(4, 'garcom', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.pede211('SELECT public.fichas_da_cozinha()') = '[]', '211.4 loja sem ficha nenhuma recebe uma lista vazia');
RESET ROLE;
ROLLBACK;

-- ── 5. Quem pode chamar ───────────────────────────────────────────
BEGIN;
SELECT teste.loja211();
CREATE OR REPLACE FUNCTION teste.recebe211(p_n integer, p_papel text, p_tenant uuid) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v text;
BEGIN
  PERFORM teste.como211(p_n, p_papel, p_tenant);
  PERFORM set_config('role', 'authenticated', true);
  v := teste.pede211('SELECT public.fichas_da_cozinha()');
  PERFORM set_config('role', 'none', true);
  RETURN CASE WHEN v LIKE '42501 %' THEN 'recusada' WHEN v::jsonb = teste.esperado211() THEN 'loja A' WHEN v ~ 'Da loja B' AND v !~ 'Pizza' THEN 'loja B' ELSE v END;
END $$;
SELECT teste.conferir(teste.recebe211(8, 'garcom', :A) = 'recusada', '211.5 a garçom sem Cozinha no cadastro dela é recusada');
SELECT teste.conferir(teste.recebe211(7, 'garcom', :A) = 'recusada', '211.5 a garçom desligada, com o token ainda valendo, é recusada');
SELECT teste.conferir(teste.recebe211(6, 'gerente', :A) = 'recusada', '211.5 o gerente desligado também');
SELECT teste.conferir(teste.recebe211(14, 'garcom', :A) = 'recusada', '211.5 e o login sem cadastro');
SELECT teste.conferir(teste.recebe211(13, 'plataforma', :A) = 'recusada', '211.5 e a plataforma, que não é da cozinha de ninguém');
SELECT teste.conferir(teste.recebe211(12, 'garcom', :B) = 'loja B', '211.5 a garçom da loja B recebe a ficha da loja B, e só ela');
SELECT teste.conferir(teste.recebe211(12, 'garcom', :A) = 'recusada', '211.5 e com um token que diz loja A não recebe a da A');
SELECT teste.conferir(teste.recebe211(4, 'garcom', NULL) = 'recusada', '211.5 sem estabelecimento no token, nada');
INSERT INTO public.role_permissions (tenant_id, role, permissions) VALUES (:A, 'garcom', '{"cozinha": false}'), (:A, 'admin', '{"cozinha": false}'), (:B, 'caixa', '{"cozinha": false}');
SELECT teste.conferir(teste.recebe211(4, 'garcom', :A) = 'recusada' AND teste.recebe211(1, 'admin', :A) = 'recusada', '211.5 com a Cozinha desligada no cargo, a garçom e até o administrador são recusados');
SELECT teste.conferir(teste.recebe211(3, 'caixa', :A) = 'loja A' AND teste.recebe211(2, 'gerente', :A) = 'loja A', '211.5 os outros cargos não mudam, nem com a Cozinha do caixa desligada na loja B');
UPDATE public.users SET permissions = '{"cozinha": true}' WHERE id = 21104;
SELECT teste.conferir(teste.recebe211(4, 'garcom', :A) = 'loja A', '211.5 a permissão ligada na pessoa vence a do cargo');
UPDATE public.users SET permissions = '{"cozinha": "sim"}' WHERE id = 21104;
SELECT teste.conferir(teste.recebe211(4, 'garcom', :A) = 'recusada', '211.5 e só o verdadeiro vale como sim');
UPDATE public.users SET permissions = NULL, active = true WHERE id = 21108;
DELETE FROM public.role_permissions WHERE tenant_id = :A;
SELECT teste.conferir(teste.recebe211(8, 'garcom', :A) = 'loja A', '211.5 sem nada gravado vale o padrão do cargo, que tem a Cozinha');
INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias) VALUES (:A, 'cancelado', current_date + 30, 3)
  ON CONFLICT (tenant_id) DO UPDATE SET status = 'cancelado';
SELECT teste.conferir(teste.recebe211(4, 'garcom', :A) = 'recusada' AND teste.recebe211(1, 'admin', :A) = 'recusada', '211.5 com a loja bloqueada pela mensalidade ninguém dela recebe');
SELECT teste.conferir(teste.recebe211(12, 'garcom', :B) = 'loja B', '211.5 e a outra loja não sente');
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(teste.pede211('SELECT public.fichas_da_cozinha()') LIKE '42501 permission denied%', '211.5 o visitante não executa a função');
RESET ROLE;
DROP FUNCTION teste.recebe211(integer, text, uuid);
ROLLBACK;

-- ── 6. Ficha fora do formato ──────────────────────────────────────
BEGIN;
SELECT teste.loja211();
CREATE OR REPLACE FUNCTION teste.com_ficha211(p_valor jsonb) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v text;
BEGIN
  UPDATE public.config SET value = p_valor WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001' AND key = 'fichas_tecnicas';
  PERFORM teste.como211(4, 'garcom', 'aaaaaaaa-0000-0000-0000-000000000001');
  PERFORM set_config('role', 'authenticated', true);
  v := teste.pede211('SELECT public.fichas_da_cozinha()');
  PERFORM set_config('role', 'none', true);
  RETURN v;
END $$;
SELECT teste.conferir(teste.com_ficha211(v) = '[]', '211.6 a chave gravada como ' || left(v::text, 30) || ' vira uma lista vazia, sem erro')
  FROM unnest(ARRAY['{"custoUnit": 987.65}', '"987.65"', 'null', '987.65', '[]']::jsonb[]) AS v;
SELECT teste.conferir(teste.com_ficha211(jsonb_build_array(ruim, teste.esperado211() -> 0)) ~ 'Abrir a massa' AND teste.com_ficha211(jsonb_build_array(ruim, teste.esperado211() -> 0)) !~ '987',
  '211.6 com ' || left(ruim::text, 60) || ' na lista, a outra ficha vem e o custo não')
  FROM unnest(ARRAY[
    'null', '987.65', '"987.65"', '[987.65]', '{}',
    '{"produtoId": 1, "ingredientes": null}', '{"produtoId": 1, "ingredientes": "987.65"}', '{"produtoId": 1, "ingredientes": {"custoUnit": 987.65}}',
    '{"produtoId": 1, "ingredientes": [null, 987.65, "987.65", [987.65], {}]}',
    '{"produtoId": 1, "ingredientes": [{"nome": "Sal", "qtd": null, "unidade": null, "custoUnit": "R$ 987,65"}]}',
    '{"produtoId": 1, "ingredientes": [{"nome": {"custoUnit": 987.65}, "qtd": {"custoUnit": 987.65}, "unidade": ["987.65"], "custoUnit": {"valor": 987.65}}]}',
    '{"produtoId": {"custo": 987.65}, "nome": {"custo": 987.65}, "categoria": [987.65], "rendimento": {"custo": 987.65}, "preparo": {"custo": 987.65}}'
  ]::jsonb[]) AS ruim;
SELECT teste.conferir(teste.com_ficha211('[{"produtoId": 1, "nome": "Sal grosso", "ingredientes": [{"nome": "Sal", "qtd": null, "unidade": "g", "custoUnit": "abc"}]}]')::jsonb
    = '[{"produtoId": "1", "nome": "Sal grosso", "categoria": null, "rendimento": null, "preparo": null, "ingredientes": [{"nome": "Sal", "qtd": null, "unidade": "g"}]}]',
  '211.6 o que falta na ficha volta vazio, e o ingrediente sem quantidade continua na receita');
ROLLBACK;

-- ── 7. O custo da regra ───────────────────────────────────────────
-- A config é lida em toda abertura do sistema. A função do cadastro fica num subselect
-- (InitPlan): uma vez por consulta que pede uma chave fechada, e nenhuma na abertura.
BEGIN;
SELECT teste.loja211();
SET LOCAL track_functions = 'all';
CREATE OR REPLACE FUNCTION teste.plano211(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_linha text; v_plano text := '';
BEGIN
  FOR v_linha IN EXECUTE 'EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF) ' || p_sql LOOP v_plano := v_plano || v_linha || E'\n'; END LOOP;
  RETURN v_plano;
END $$;
GRANT EXECUTE ON FUNCTION teste.plano211(text) TO authenticated;
SELECT teste.como211(4, 'garcom', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) = 2 FROM regexp_matches(teste.plano211($q$ SELECT key, value FROM public.config WHERE key IN ('caixa_aberto', 'taxa_servico', 'modo_pdv') $q$),
    'InitPlan[^\n]*\n[^\n]*\(never executed\)', 'g')), '211.7 na leitura da abertura, nem a conferência do cadastro nem a do super-admin rodam');
SELECT teste.conferir((SELECT count(*) = 2 FROM regexp_matches(teste.plano211('SELECT key, value FROM public.config'), 'InitPlan[^\n]*\n[^\n]*\(actual rows=1 loops=1\)', 'g')),
  '211.7 lendo a tabela inteira, cada uma roda uma vez só, e não uma por linha');
RESET ROLE;
ROLLBACK;

-- ── 8. O catálogo ─────────────────────────────────────────────────
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(NOT polpermissive AND polcmd = 'r' AND polroles = ARRAY['authenticated'::regrole::oid])
    FROM pg_policy WHERE polrelid = 'public.config'::regclass AND polname = 'config_select_custo_so_gerencia'), '211.8 a regra é RESTRICTIVE, de leitura, para quem está logado');
SELECT teste.conferir((SELECT count(*) = 12 FROM pg_policy WHERE polrelid = 'public.config'::regclass), '211.8 e nenhuma outra regra de config entrou nem saiu');
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(prosecdef AND provolatile = 's' AND pronargs = 0 AND proconfig = ARRAY['search_path=public'] AND prorettype = 'jsonb'::regtype)
    FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'fichas_da_cozinha'), '211.8 a função é uma só, sem parâmetro, com search_path fixo');
SELECT teste.conferir(has_function_privilege('authenticated', 'public.fichas_da_cozinha()', 'EXECUTE') AND NOT has_function_privilege('anon', 'public.fichas_da_cozinha()', 'EXECUTE')
    AND NOT has_function_privilege('service_role', 'public.fichas_da_cozinha()', 'EXECUTE')
    AND NOT EXISTS (SELECT 1 FROM pg_proc p, aclexplode(p.proacl) a WHERE p.oid = 'public.fichas_da_cozinha()'::regprocedure AND a.grantee = 0),
  '211.8 e só quem está logado a executa');
SELECT teste.conferir((SELECT array_agg(proname::text) = ARRAY['fichas_da_cozinha'] FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND prosrc ~ 'fichas_tecnicas'),
  '211.8 nenhuma outra função do banco lê a chave das fichas');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'config')
    AND NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.config'::regclass AND NOT tgisinternal),
  '211.8 pelas migrations, config não está no tempo real nem tem gatilho que a transmita');

DROP FUNCTION teste.leituras211(), teste.esperado211(), teste.loja211(), teste.sem_custo211(), teste.chaves_lidas211(), teste.abertas211(), teste.fechadas211(),
  teste.pede211(text), teste.como211(integer, text, uuid), teste.login211(integer);
