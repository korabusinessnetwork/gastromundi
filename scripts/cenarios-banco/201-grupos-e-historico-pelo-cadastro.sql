-- Cenários da 20270511 (rodada 332): o tipo da categoria só com a gestão ativa no
-- cadastro (TD091, o que faltava), e o Histórico de ações com o nome e o cargo do
-- login (TD095).
--
-- OS DEFEITOS: categoria_grupo e grupos_categoria olhavam só o cargo do token, que vale
-- por até uma hora depois do desligamento, e o gerente que virou caixa continuava
-- mudando o tipo das categorias do Radar. E qualquer login do estabelecimento, até o
-- caixa, gravava no histórico uma linha com o nome "Dona" e o cargo "admin".
--
-- O que se confere aqui:
--   1. quem grava o tipo da categoria e a lista dos tipos: a gestão em dia grava tudo o
--      que o app e a API gravam; quem foi desligado, rebaixado ou não tem cadastro não
--      grava nada com o acesso antigo, e o que o app manda volta como erro 42501; quem
--      está em dia tem o mesmo resultado de antes; a outra loja nunca; e são estas
--      regras que seguram;
--   2. a leitura do PDV e do cardápio público continua igual para todo mundo;
--   3. o histórico: cada cargo grava o registro do app como sempre, com o nome e o
--      cargo do cadastro; a sonda do caixa sai com o nome e o cargo dele; o login sem
--      cadastro não sai conferido; o servidor grava o que mandar; a outra loja e o
--      visitante não gravam; e o gatilho nunca recusa;
--   4. linha antiga: aplicar a migration não muda o nome nem o cargo de nenhuma, tira a
--      marca de conferido de quem a pôs antes, e aplicar de novo não tira a marca do
--      que o gatilho gravou; a linha com o payload "autor_conferido" (texto, ou lista
--      com ele) não impede a migration nem é mexida; e a volta do gatilho, como está
--      no spec, não deixa o aparelho mandar a marca.
-- A 20270511 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

-- Executa como a pessoa (papel do banco e token) e desfaz tudo em seguida, o preparo
-- inclusive, que roda como dono do banco. "passou: <linhas>" ou "SQLSTATE mensagem".
CREATE OR REPLACE FUNCTION teste.tentar201(p_papel text, p_token jsonb, p_sql text, p_preparo text DEFAULT NULL) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_linhas integer;
BEGIN
  IF p_preparo IS NOT NULL THEN EXECUTE p_preparo; END IF;
  PERFORM set_config('request.jwt.claims', p_token::text, true);
  EXECUTE format('SET LOCAL ROLE %I', p_papel);
  EXECUTE p_sql;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  RAISE EXCEPTION USING ERRCODE = 'ZZ201', MESSAGE = v_linhas;
EXCEPTION
  WHEN SQLSTATE 'ZZ201' THEN RETURN 'passou: ' || SQLERRM;
  WHEN others THEN RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- O texto que a consulta devolve, lida como a pessoa, sem deixar nada.
CREATE OR REPLACE FUNCTION teste.ler201(p_papel text, p_token jsonb, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_texto text;
BEGIN
  PERFORM set_config('request.jwt.claims', p_token::text, true);
  EXECUTE format('SET LOCAL ROLE %I', p_papel);
  EXECUTE p_sql INTO v_texto;
  RAISE EXCEPTION USING ERRCODE = 'ZZ201', MESSAGE = COALESCE(v_texto, '(nada)');
EXCEPTION
  WHEN SQLSTATE 'ZZ201' THEN RETURN SQLERRM;
  WHEN others THEN RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- Grava de verdade, como a pessoa: "passou: <linhas>" ou a recusa.
CREATE OR REPLACE FUNCTION teste.gravar201(p_papel text, p_token jsonb, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_linhas integer;
BEGIN
  PERFORM set_config('request.jwt.claims', p_token::text, true);
  EXECUTE format('SET LOCAL ROLE %I', p_papel);
  BEGIN
    EXECUTE p_sql;
    GET DIAGNOSTICS v_linhas = ROW_COUNT;
  EXCEPTION WHEN others THEN
    SET LOCAL ROLE NONE;
    RETURN SQLSTATE || ' ' || SQLERRM;
  END;
  SET LOCAL ROLE NONE;
  RETURN 'passou: ' || v_linhas;
END $$;
CREATE OR REPLACE FUNCTION teste.login201(p_n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('c2010000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid;
$$;
CREATE OR REPLACE FUNCTION teste.token201(p_cargo text, p_n integer, p_tenant uuid DEFAULT 'aaaaaaaa-0000-0000-0000-000000000001') RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_build_object('sub', teste.login201(p_n), 'role', 'authenticated', 'app_metadata', jsonb_build_object('gastro_role', p_cargo, 'tenant_id', p_tenant));
$$;

-- Quem age: o cargo do token, e o cadastro agora. Em dia é quem tem os dois iguais.
CREATE TABLE teste.quem201 (n integer PRIMARY KEY, quem text UNIQUE, papel text, token jsonb, em_dia boolean);
INSERT INTO teste.quem201 VALUES
  (1, 'gerente em dia', 'authenticated', teste.token201('gerente', 1), true),
  (2, 'administradora em dia', 'authenticated', teste.token201('admin', 2), true),
  (3, 'caixa em dia', 'authenticated', teste.token201('caixa', 3), true),
  (4, 'garçom em dia', 'authenticated', teste.token201('garcom', 4), true),
  (5, 'gerente de outra loja', 'authenticated', teste.token201('gerente', 5, 'bbbbbbbb-0000-0000-0000-000000000002'), true),
  (6, 'super-admin', 'authenticated', teste.token201('plataforma', 6, NULL), true),
  (7, 'servidor', 'service_role', '{"role": "service_role"}', true),
  (8, 'visitante', 'anon', '{"role": "anon"}', true),
  (9, 'gerente desligada', 'authenticated', teste.token201('gerente', 9), false),
  (10, 'administradora desligada', 'authenticated', teste.token201('admin', 10), false),
  (11, 'gerente que virou caixa', 'authenticated', teste.token201('gerente', 11), false),
  (12, 'administradora que virou garçom', 'authenticated', teste.token201('admin', 12), false),
  (13, 'login de gerente sem cadastro', 'authenticated', teste.token201('gerente', 13), false);
GRANT EXECUTE ON FUNCTION teste.tentar201(text, jsonb, text, text), teste.ler201(text, jsonb, text), teste.gravar201(text, jsonb, text),
  teste.token201(text, integer, uuid), teste.login201(integer) TO anon, authenticated;

-- As pessoas, com nome, login e cargo no cadastro de agora.
CREATE OR REPLACE FUNCTION teste.pessoas201() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email) SELECT teste.login201(n), 'pessoa201-' || n || '@teste.local' FROM generate_series(1, 13) n;
  INSERT INTO public.users (id, auth_id, name, username, role, active, tenant_id) VALUES
    (20101, teste.login201(1), 'Gina Gerente', 'gina201', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (20102, teste.login201(2), 'Dona Ada', 'ada201', 'admin', true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (20103, teste.login201(3), 'Caio Caixa', 'caio201', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (20104, teste.login201(4), 'Gui Garçom', 'gui201', 'garcom', true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (20105, teste.login201(5), 'Bento da Loja B', 'bento201', 'gerente', true, 'bbbbbbbb-0000-0000-0000-000000000002'),
    (20106, teste.login201(6), 'Kora 201', 'kora201', 'plataforma', true, NULL),
    (20109, teste.login201(9), 'Rita Desligada', 'rita201', 'gerente', false, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (20110, teste.login201(10), 'Lena Desligada', 'lena201', 'admin', false, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (20111, teste.login201(11), 'Teo, agora caixa', 'teo201', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (20112, teste.login201(12), 'Iara, agora garçom', 'iara201', 'garcom', true, 'aaaaaaaa-0000-0000-0000-000000000001');
$$;

-- ── 1. Quem grava o tipo da categoria e a lista dos tipos ──────────
-- A loja A com os tipos comida e bebida, e a categoria "Bebidas 201" como bebida. A
-- loja B não tem nada com estes nomes: o que alguém de B conseguir mudar aqui é da A.
CREATE OR REPLACE FUNCTION teste.loja201() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.grupos_categoria (nome, tenant_id) VALUES
    ('comida 201', 'aaaaaaaa-0000-0000-0000-000000000001'), ('bebida 201', 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.categoria_grupo (category, grupo_id, tenant_id)
  SELECT 'Bebidas 201', id, tenant_id FROM public.grupos_categoria WHERE nome = 'bebida 201';
$$;
CREATE OR REPLACE FUNCTION teste.grupo201(p_nome text) RETURNS bigint LANGUAGE sql AS $$
  SELECT id FROM public.grupos_categoria WHERE nome = p_nome AND tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001';
$$;
-- O upsert do app (definirGrupoDaCategoria): categoria e grupo, e o estabelecimento pelo
-- padrão da coluna, que é o do login. Aqui ele vai escrito, o da loja A, que para quem é
-- da A é o mesmo, e para quem é da B é a tentativa de gravar na outra loja.
CREATE OR REPLACE FUNCTION teste.upsert201(p_categoria text, p_grupo text) RETURNS text LANGUAGE sql AS $$
  SELECT format('INSERT INTO public.categoria_grupo (tenant_id, category, grupo_id, updated_at) VALUES (%L, %L, %s, now())
                 ON CONFLICT (tenant_id, category) DO UPDATE SET grupo_id = excluded.grupo_id, updated_at = excluded.updated_at RETURNING category',
                'aaaaaaaa-0000-0000-0000-000000000001', p_categoria, teste.grupo201(p_grupo));
$$;
-- O que o app manda, e o que se manda pela API. O app nunca grava em grupos_categoria:
-- os tipos nascem com a loja, pelo provisionamento.
CREATE OR REPLACE FUNCTION teste.acoes201() RETURNS TABLE (tabela text, faz text, pelo_app boolean, comando text) LANGUAGE sql AS $$
  VALUES
    ('categoria_grupo', 'dar o tipo a uma categoria', true, teste.upsert201('Sobremesas 201', 'comida 201')),
    ('categoria_grupo', 'trocar o tipo de uma categoria', true, teste.upsert201('Bebidas 201', 'comida 201')),
    ('categoria_grupo', 'tirar o tipo (Outro)', true, $q$DELETE FROM public.categoria_grupo WHERE category = 'Bebidas 201'$q$),
    ('categoria_grupo', 'mudar o tipo direto pela API', false, format('UPDATE public.categoria_grupo SET grupo_id = %s WHERE category = %L', teste.grupo201('comida 201'), 'Bebidas 201')),
    ('grupos_categoria', 'criar um tipo pela API', false, $q$INSERT INTO public.grupos_categoria (tenant_id, nome) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'petisco 201')$q$),
    ('grupos_categoria', 'renomear um tipo pela API', false, $q$UPDATE public.grupos_categoria SET nome = 'sobremesa 201' WHERE nome = 'bebida 201'$q$),
    ('grupos_categoria', 'excluir um tipo pela API', false, $q$DELETE FROM public.grupos_categoria WHERE nome = 'bebida 201'$q$);
$$;
-- O que a loja A tem, para conferir que nada mudou.
CREATE OR REPLACE FUNCTION teste.retrato201() RETURNS text LANGUAGE sql AS $$
  SELECT (SELECT string_agg(nome, ',' ORDER BY nome) FROM public.grupos_categoria WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001' AND nome LIKE '% 201')
      || ' | ' || (SELECT string_agg(c.category || '=' || g.nome, ',' ORDER BY c.category) FROM public.categoria_grupo c JOIN public.grupos_categoria g ON g.id = c.grupo_id
                    WHERE c.tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001' AND c.category LIKE '% 201');
$$;

BEGIN;
SELECT teste.pessoas201();
SELECT teste.loja201();
CREATE TEMP TABLE faz201 AS SELECT * FROM teste.acoes201();
CREATE TEMP TABLE hoje201 AS
  SELECT q.n, q.quem, q.em_dia, f.tabela, f.faz, f.pelo_app, teste.tentar201(q.papel, q.token, f.comando) AS resultado
    FROM teste.quem201 q CROSS JOIN faz201 f;
SELECT teste.conferir((SELECT count(*) = 6 AND bool_and(permissive = 'RESTRICTIVE' AND roles = '{public}')
                          AND bool_and(COALESCE(qual, with_check) = '(gestao_ativa_no_cadastro() OR (is_super_admin() IS TRUE))'
                                       AND COALESCE(with_check, qual) = COALESCE(qual, with_check)
                                       AND policyname = tablename || '_' || lower(cmd) || '_so_gestao_ativa')
                          AND array_agg(tablename || ' ' || cmd ORDER BY tablename, cmd) = ARRAY['categoria_grupo DELETE', 'categoria_grupo INSERT', 'categoria_grupo UPDATE',
                                                                                              'grupos_categoria DELETE', 'grupos_categoria INSERT', 'grupos_categoria UPDATE']
                         FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('categoria_grupo', 'grupos_categoria') AND policyname LIKE '%so_gestao_ativa'),
  '1. categoria_grupo e grupos_categoria têm as três travas da 20270331, com o mesmo nome e a mesma guarda, e nenhuma na leitura');
SELECT teste.conferir((SELECT count(*) = 14 AND bool_and(resultado = 'passou: 1') FROM hoje201 WHERE quem IN ('gerente em dia', 'administradora em dia')),
  '1. a gerente e a administradora em dia dão, trocam e tiram o tipo, e criam, renomeiam e excluem tipos: '
  || COALESCE((SELECT string_agg(quem || ', ' || faz || ': ' || resultado, '; ') FROM hoje201 WHERE quem IN ('gerente em dia', 'administradora em dia') AND resultado <> 'passou: 1'), ''));
SELECT teste.conferir((SELECT count(*) = 35 AND bool_and(resultado !~ '^passou: [1-9]') FROM hoje201 WHERE NOT em_dia),
  '1. quem foi desligado, rebaixado ou não tem cadastro não grava nada com o acesso antigo: '
  || COALESCE((SELECT string_agg(quem || ', ' || faz, '; ') FROM hoje201 WHERE NOT em_dia AND resultado ~ '^passou: [1-9]'), ''));
-- O app grava o tipo por upsert, e a recusa chega como erro, com o código que a tela
-- conhece (recusaDeAcesso). O "Outro" do app apaga a linha, e a regra o recusa calada,
-- com zero linhas: o spec diz o que a pessoa vê.
SELECT teste.conferir((SELECT count(*) = 10 AND bool_and(resultado LIKE '42501 %') FROM hoje201 WHERE NOT em_dia AND pelo_app AND faz <> 'tirar o tipo (Outro)'),
  '1. e o upsert do app recusado é sempre o erro 42501, nunca zero linhas em silêncio');
SELECT teste.conferir((SELECT count(*) = 5 AND bool_and(resultado = 'passou: 0') FROM hoje201 WHERE NOT em_dia AND faz = 'tirar o tipo (Outro)'),
  '1. o "Outro" de quem perdeu o cargo não apaga nada, e volta sem erro (zero linhas)');
SELECT teste.conferir((SELECT count(*) = 7 AND bool_and(resultado !~ '^passou: [1-9]') FROM hoje201 WHERE quem = 'gerente de outra loja'),
  '1. a gerente em dia da outra loja não grava nada na loja A, nem dando o estabelecimento');
SELECT teste.conferir((SELECT count(*) = 14 AND bool_and(resultado !~ '^passou: [1-9]') FROM hoje201 WHERE quem IN ('caixa em dia', 'garçom em dia')),
  '1. o caixa e o garçom em dia continuam sem gravar, pela regra do cargo');
-- O caso inteiro, sem desfazer: o gerente que virou caixa troca o tipo de Bebidas pelo
-- app, com o token de gerente, e o Radar do PDV continua lendo bebida.
SELECT teste.retrato201() AS antes201 \gset
SELECT teste.conferir(teste.gravar201('authenticated', teste.token201('gerente', 11), teste.upsert201('Bebidas 201', 'comida 201')) LIKE '42501 %',
  '1. o gerente que virou caixa troca Bebidas para comida pelo app, e é recusado');
SELECT teste.conferir(teste.retrato201() = :'antes201' AND :'antes201' = 'bebida 201,comida 201 | Bebidas 201=bebida 201',
  '1. nada ficou: a loja A segue com Bebidas como bebida');
SELECT teste.conferir(teste.ler201('authenticated', teste.token201('caixa', 3), $q$SELECT string_agg(category || '=' || grupo_id, ',') FROM public.categoria_grupo WHERE category LIKE '% 201'$q$)
                      = 'Bebidas 201=' || teste.grupo201('bebida 201'), '1. e o caixa lê no PDV o tipo de sempre');
-- A prova de que ninguém em dia perdeu nada, e de que são estas regras que seguram: a
-- mesma rodada sem as seis.
DROP POLICY categoria_grupo_insert_so_gestao_ativa ON public.categoria_grupo;
DROP POLICY categoria_grupo_update_so_gestao_ativa ON public.categoria_grupo;
DROP POLICY categoria_grupo_delete_so_gestao_ativa ON public.categoria_grupo;
DROP POLICY grupos_categoria_insert_so_gestao_ativa ON public.grupos_categoria;
DROP POLICY grupos_categoria_update_so_gestao_ativa ON public.grupos_categoria;
DROP POLICY grupos_categoria_delete_so_gestao_ativa ON public.grupos_categoria;
CREATE TEMP TABLE antes201 AS
  SELECT q.quem, q.em_dia, f.faz, teste.tentar201(q.papel, q.token, f.comando) AS resultado
    FROM teste.quem201 q CROSS JOIN faz201 f;
SELECT teste.conferir((SELECT count(*) = 56 AND bool_and(a.resultado = h.resultado) FROM antes201 a JOIN hoje201 h USING (quem, faz) WHERE a.em_dia),
  '1. quem está em dia tem o mesmo resultado de antes em tudo: gestão, caixa, garçom, outra loja, super-admin, servidor e visitante');
SELECT teste.conferir((SELECT count(*) = 35 AND bool_and(resultado = 'passou: 1') FROM antes201 WHERE NOT em_dia),
  '1. e eram mesmo estas regras que faltavam: sem elas, os cinco de token antigo gravavam tudo');
ROLLBACK;

-- ── 2. A leitura do PDV e do cardápio público continua igual ───────
BEGIN;
SELECT teste.pessoas201();
SELECT teste.loja201();
INSERT INTO public.config_delivery (tenant_id, aberto, horario, permite_retirada, endereco_origem)
VALUES (:A, true, '{}'::jsonb, true, 'Rua 201, 1')
ON CONFLICT (tenant_id) DO UPDATE SET aberto = true, horario = '{}'::jsonb;
CREATE TEMP TABLE leituras201 (quem text, papel text, token jsonb, consulta text);
INSERT INTO leituras201
  SELECT q.quem, q.papel, q.token, c.consulta FROM teste.quem201 q CROSS JOIN (VALUES
    ($q$SELECT string_agg(category || '=' || grupo_id, ',' ORDER BY category) FROM public.categoria_grupo WHERE category LIKE '% 201'$q$),
    ($q$SELECT string_agg(nome, ',' ORDER BY nome) FROM public.grupos_categoria WHERE nome LIKE '% 201'$q$),
    ($q$SELECT public.cardapio_publico('loja-a')::text$q$)) c(consulta);
CREATE TEMP TABLE leu_hoje201 AS SELECT quem, consulta, teste.ler201(papel, token, consulta) AS texto FROM leituras201;
SELECT teste.conferir((SELECT texto FROM leu_hoje201 WHERE quem = 'gerente de outra loja' AND consulta LIKE '%categoria_grupo%') = '(nada)',
  '2. a gerente da outra loja não lê o tipo da loja A');
SELECT teste.conferir((SELECT bool_and(texto LIKE 'Bebidas 201=%') FROM leu_hoje201 WHERE consulta LIKE '%categoria_grupo%'
                        AND quem IN ('caixa em dia', 'garçom em dia', 'gerente que virou caixa', 'administradora que virou garçom', 'gerente desligada')),
  '2. o caixa e o garçom leem o tipo para o Radar, e quem perdeu o cargo também (a leitura não é da trava)');
DROP POLICY categoria_grupo_insert_so_gestao_ativa ON public.categoria_grupo;
DROP POLICY categoria_grupo_update_so_gestao_ativa ON public.categoria_grupo;
DROP POLICY categoria_grupo_delete_so_gestao_ativa ON public.categoria_grupo;
DROP POLICY grupos_categoria_insert_so_gestao_ativa ON public.grupos_categoria;
DROP POLICY grupos_categoria_update_so_gestao_ativa ON public.grupos_categoria;
DROP POLICY grupos_categoria_delete_so_gestao_ativa ON public.grupos_categoria;
CREATE TEMP TABLE leu_antes201 AS SELECT quem, consulta, teste.ler201(papel, token, consulta) AS texto FROM leituras201;
SELECT teste.conferir((SELECT count(*) = 39 AND bool_and(a.texto = h.texto) FROM leu_antes201 a JOIN leu_hoje201 h USING (quem, consulta)),
  '2. cada pessoa lê exatamente o que lia antes: o tipo, a lista dos tipos e o cardápio público: '
  || COALESCE((SELECT string_agg(quem || ', ' || left(consulta, 40), '; ') FROM leu_antes201 a JOIN leu_hoje201 h USING (quem, consulta) WHERE a.texto IS DISTINCT FROM h.texto), ''));
SELECT teste.conferir((SELECT texto FROM leu_hoje201 WHERE quem = 'visitante' AND consulta LIKE '%cardapio_publico%') LIKE '{%',
  '2. e o cardápio público abre para o visitante');
ROLLBACK;

-- O que grava nestas tabelas sem ser tela. Pelo catálogo, só o provisionamento escreve o
-- nome delas, como dono do banco, e a varredura da plataforma apaga por tenant_id.
SELECT teste.conferir(string_agg(p.oid::regprocedure::text, ', ' ORDER BY p.oid::regprocedure::text) = 'provisionar_tenant(text,text,text,jsonb)',
  '1. só o provisionamento grava nos tipos pelo nome; quem passar a gravar precisa de prova aqui: ' || COALESCE(string_agg(p.oid::regprocedure::text, ', '), ''))
  FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prosrc ~* '(insert\s+into|update|delete\s+from|merge\s+into)\s+(only\s+)?(public\.)?(categoria_grupo|grupos_categoria)\y';
SELECT teste.conferir((SELECT prosecdef FROM pg_proc WHERE oid = 'public.provisionar_tenant(text,text,text,jsonb)'::regprocedure),
  '1. e o provisionamento roda como dono do banco, por fora das travas');
BEGIN;
SELECT teste.pessoas201();
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', teste.token201('plataforma', 6, NULL)::text, true);
CREATE TEMP TABLE nova201 AS SELECT id FROM public.provisionar_tenant('Loja nova 201');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) >= 3 FROM public.grupos_categoria WHERE tenant_id = (SELECT id FROM nova201)),
  '1. a loja nova pelo Console nasce com os tipos, como antes');
ROLLBACK;

-- ── 3. O histórico com o nome e o cargo do login ─────────────────
-- O registro como o app grava (logAction): o login, a ação e o payload com a frase, o
-- nome e o cargo de quem está no aparelho, sem pedir a linha de volta (o caixa não lê o
-- histórico, e o RETURNING pediria a leitura). Cada gravação tem a sua ação, para achar
-- a linha depois, como dono do banco.
CREATE OR REPLACE FUNCTION teste.log201(p_chave text, p_operador text, p_payload jsonb, p_tenant uuid DEFAULT NULL) RETURNS text LANGUAGE sql AS $$
  SELECT format('INSERT INTO public.operator_logs (operator_id, action_type, payload%s) VALUES (%L, %L, %L%s)',
                CASE WHEN p_tenant IS NULL THEN '' ELSE ', tenant_id' END, p_operador, 'teste:201:' || p_chave, p_payload,
                CASE WHEN p_tenant IS NULL THEN '' ELSE format(', %L', p_tenant) END);
$$;
CREATE OR REPLACE FUNCTION teste.linha201(p_chave text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('operador', operator_id, 'payload', payload, 'loja', tenant_id) FROM public.operator_logs WHERE action_type = 'teste:201:' || p_chave;
$$;
CREATE OR REPLACE FUNCTION teste.caixa201() RETURNS jsonb LANGUAGE sql AS $$ SELECT teste.token201('caixa', 3) $$;

BEGIN;
SELECT teste.pessoas201();
-- Cada cargo grava o seu registro de sempre, com o nome e o cargo que o aparelho tem.
CREATE TEMP TABLE cargos201 AS
  SELECT q.quem, u.username, u.name, u.role,
         teste.gravar201(q.papel, q.token, teste.log201(u.username, u.username, jsonb_build_object('msg', 'Comanda aberta: 201', 'name', u.name, 'role', u.role, 'comanda', 201))) AS resultado
    FROM teste.quem201 q JOIN public.users u ON u.auth_id = teste.login201(q.n)
   WHERE q.quem IN ('gerente em dia', 'administradora em dia', 'caixa em dia', 'garçom em dia');
SELECT teste.conferir((SELECT count(*) = 4 AND bool_and(resultado = 'passou: 1') FROM cargos201), '3. a gerente, a administradora, o caixa e o garçom gravam o registro como sempre');
SELECT teste.conferir((SELECT bool_and(teste.linha201(username) = jsonb_build_object('operador', username, 'loja', 'aaaaaaaa-0000-0000-0000-000000000001',
                                         'payload', jsonb_build_object('msg', 'Comanda aberta: 201', 'comanda', 201, 'name', name, 'role', role, 'autor_conferido', true)))
                        FROM cargos201),
  '3. e cada linha sai com o login, o nome e o cargo do cadastro, a frase e os valores como vieram, e conferida');

-- A sonda da revisão de segurança: o caixa grava em nome da dona.
SELECT teste.conferir(teste.gravar201('authenticated', teste.caixa201(),
                        teste.log201('sonda', 'ada201', '{"msg": "Caixa aberto · fundo R$ 100,00", "name": "Dona", "role": "admin", "fundo": 100}')) = 'passou: 1'
                      AND teste.linha201('sonda') = jsonb_build_object('operador', 'caio201', 'loja', 'aaaaaaaa-0000-0000-0000-000000000001',
                        'payload', '{"msg": "Caixa aberto · fundo R$ 100,00", "fundo": 100, "name": "Caio Caixa", "role": "caixa", "autor_conferido": true}'::jsonb),
  '3. a sonda: o caixa que grava o nome "Dona" e o cargo "admin" sai como Caio Caixa, caixa, com o login dele');
-- E a sonda que já manda a marca de conferido.
SELECT teste.gravar201('authenticated', teste.caixa201(), teste.log201('sonda-marcada', 'ada201', '{"msg": "x", "name": "Dona", "role": "admin", "autor_conferido": true}'));
SELECT teste.conferir(teste.linha201('sonda-marcada') -> 'payload' = '{"msg": "x", "name": "Caio Caixa", "role": "caixa", "autor_conferido": true}',
  '3. a marca de conferido que o aparelho manda não vale: quem marca é o banco, com o cadastro');

-- O que vem sem nome, sem payload, ou com um payload que não é objeto (a cozinha e o
-- delivery mandam só a frase).
SELECT teste.gravar201('authenticated', teste.token201('garcom', 4), teste.log201('so-a-frase', 'gui201', '{"msg": "Preparo iniciado, comanda 201"}'));
SELECT teste.conferir(teste.linha201('so-a-frase') -> 'payload' = '{"msg": "Preparo iniciado, comanda 201", "name": "Gui Garçom", "role": "garcom", "autor_conferido": true}',
  '3. o registro que vem só com a frase ganha o nome e o cargo do cadastro');
SELECT teste.gravar201('authenticated', teste.token201('garcom', 4), $q$INSERT INTO public.operator_logs (operator_id, action_type) VALUES ('gui201', 'teste:201:sem-payload')$q$);
SELECT teste.conferir(teste.linha201('sem-payload') -> 'payload' = '{"name": "Gui Garçom", "role": "garcom", "autor_conferido": true}',
  '3. o registro sem payload também');
SELECT teste.gravar201('authenticated', teste.token201('garcom', 4), teste.log201('lista', 'gui201', '["Dona", "admin"]'));
SELECT teste.conferir(teste.linha201('lista') -> 'payload' = '{"dados": ["Dona", "admin"], "name": "Gui Garçom", "role": "garcom", "autor_conferido": true}',
  '3. e o payload que não é objeto fica inteiro em "dados", sem fazer as vezes do nome');

-- Quem perdeu o cargo continua identificado, com o cadastro de agora.
SELECT teste.gravar201('authenticated', teste.token201('gerente', 9), teste.log201('desligada', 'ada201', '{"msg": "y", "name": "Dona", "role": "admin"}'));
SELECT teste.conferir(teste.linha201('desligada') = jsonb_build_object('operador', 'rita201', 'loja', 'aaaaaaaa-0000-0000-0000-000000000001',
                                             'payload', '{"msg": "y", "name": "Rita Desligada", "role": "gerente", "autor_conferido": true}'::jsonb),
  '3. a gerente desligada, com o token antigo, grava com o nome dela');
SELECT teste.gravar201('authenticated', teste.token201('gerente', 11), teste.log201('rebaixado', 'ada201', '{"msg": "z", "name": "Dona", "role": "admin"}'));
SELECT teste.conferir(teste.linha201('rebaixado') -> 'payload' = '{"msg": "z", "name": "Teo, agora caixa", "role": "caixa", "autor_conferido": true}',
  '3. e o gerente que virou caixa, com o cargo de agora');
-- Sem cadastro no estabelecimento, o banco não confirma ninguém: o nome e o cargo que
-- vieram saem, e o autor fica o que veio, como na 20270113.
SELECT teste.gravar201('authenticated', teste.token201('gerente', 13), teste.log201('sem-cadastro', 'ada201', '{"msg": "w", "name": "Dona", "role": "admin", "autor_conferido": true}'));
SELECT teste.conferir(teste.linha201('sem-cadastro') = jsonb_build_object('operador', 'ada201', 'loja', 'aaaaaaaa-0000-0000-0000-000000000001', 'payload', '{"msg": "w", "autor_conferido": false}'::jsonb),
  '3. o login sem cadastro grava, mas sai sem nome, sem cargo e marcado como não conferido');

-- A outra loja não grava aqui, o visitante não grava, e o servidor grava o que mandar.
SELECT teste.conferir(teste.gravar201('authenticated', teste.token201('gerente', 5, 'bbbbbbbb-0000-0000-0000-000000000002'),
                        teste.log201('loja-b-na-a', 'bento201', '{"msg": "b"}', 'aaaaaaaa-0000-0000-0000-000000000001')) LIKE '42501 %'
                      AND teste.linha201('loja-b-na-a') IS NULL,
  '3. a gerente da loja B não grava no histórico da loja A');
SELECT teste.gravar201('authenticated', teste.token201('gerente', 5, 'bbbbbbbb-0000-0000-0000-000000000002'), teste.log201('loja-b', 'ada201', '{"name": "Dona"}'));
SELECT teste.conferir(teste.linha201('loja-b') = jsonb_build_object('operador', 'bento201', 'loja', 'bbbbbbbb-0000-0000-0000-000000000002',
                                             'payload', '{"name": "Bento da Loja B", "role": "gerente", "autor_conferido": true}'::jsonb),
  '3. e no da loja dela grava com o nome dela');
SELECT teste.conferir(teste.gravar201('anon', '{"role": "anon"}', teste.log201('visitante', 'ada201', '{"name": "Dona"}', 'aaaaaaaa-0000-0000-0000-000000000001')) ~ '^42501 '
                      AND teste.linha201('visitante') IS NULL,
  '3. o visitante não grava no histórico');
SELECT teste.gravar201('service_role', '{"role": "service_role"}', teste.log201('servidor', 'servidor201', '{"msg": "s", "name": "Servidor", "role": "admin"}', 'aaaaaaaa-0000-0000-0000-000000000001'));
SELECT teste.conferir(teste.linha201('servidor') -> 'payload' = '{"msg": "s", "name": "Servidor", "role": "admin"}' AND teste.linha201('servidor') ->> 'operador' = 'servidor201',
  '3. o servidor grava o que mandar, como antes');

-- Quem lê: a gerência da loja, como antes.
SELECT teste.conferir(teste.ler201('authenticated', teste.token201('gerente', 1), $q$SELECT count(*)::text FROM public.operator_logs WHERE action_type LIKE 'teste:201:%'$q$) = '13'
                      AND teste.ler201('authenticated', teste.caixa201(), $q$SELECT count(*)::text FROM public.operator_logs WHERE action_type LIKE 'teste:201:%'$q$) = '0'
                      AND teste.ler201('authenticated', teste.token201('gerente', 5, 'bbbbbbbb-0000-0000-0000-000000000002'),
                                       $q$SELECT string_agg(action_type, ',') FROM public.operator_logs WHERE action_type LIKE 'teste:201:%'$q$) = 'teste:201:loja-b',
  '3. a gerência lê o histórico da loja; o caixa não lê, e a outra loja não lê o da A');
SELECT teste.conferir(NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.operator_logs_autor_do_login()'::regprocedure)
                      AND NOT has_function_privilege('anon', 'public.operator_logs_autor_do_login()', 'EXECUTE')
                      AND position('RAISE' IN pg_get_functiondef('public.operator_logs_autor_do_login()'::regprocedure)) = 0,
  '3. o gatilho roda com o acesso de quem grava, o visitante não o chama, e ele não recusa nada');
ROLLBACK;

-- ── 4. Linha antiga ──────────────────────────────────────────────
-- O gatilho como era (20270113), e linhas gravadas com ele: uma do caixa com o nome que
-- o aparelho mandou, uma de antes da 20270113 em nome da dona, e uma que alguém pôs
-- com a marca de conferido entre o app novo no ar e a migration. E duas que qualquer
-- login de qualquer loja grava hoje (não há regra no payload), para a migration parar
-- (ajuste da revisão, S-1): o payload é o texto "autor_conferido", ou uma lista com
-- ele. As duas respondem ao "?" como se tivessem a marca; tirar a marca do texto dá
-- "cannot delete from scalar", e da lista apagaria um item de uma linha antiga.
\set antigo `sed -n '/^CREATE OR REPLACE FUNCTION public.operator_logs_autor_do_login/,/^[$][$];/p' :'raiz'/supabase/migrations/20270113_autor_do_registro.sql`
CREATE OR REPLACE FUNCTION teste.executar201(p_sql text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN EXECUTE p_sql; END $$;
CREATE OR REPLACE FUNCTION teste.sem_login201() RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claims', '', true) $$;
BEGIN;
SELECT teste.pessoas201();
SELECT teste.conferir(position('autor_conferido' IN :'antigo') = 0 AND :'antigo' LIKE '%NEW.operator_id := v_login;%', '4. o gatilho de antes, lido da 20270113');
SELECT teste.executar201(:'antigo');
SELECT teste.gravar201('authenticated', teste.caixa201(), teste.log201('antiga', 'ada201', '{"msg": "antiga do caixa", "name": "Dona", "role": "admin"}'));
SELECT teste.gravar201('authenticated', teste.caixa201(), teste.log201('forjada', 'ada201', '{"msg": "forjada", "name": "Dona", "role": "admin", "autor_conferido": true}'));
SELECT teste.conferir(teste.gravar201('authenticated', teste.token201('gerente', 5, 'bbbbbbbb-0000-0000-0000-000000000002'), teste.log201('texto-marca', 'bento201', '"autor_conferido"')) = 'passou: 1'
                      AND teste.gravar201('authenticated', teste.caixa201(), teste.log201('lista-marca', 'ada201', '["autor_conferido", "Dona"]')) = 'passou: 1',
  '4. com o gatilho de antes, o login de qualquer loja grava o payload "autor_conferido", em texto ou numa lista');
SELECT teste.sem_login201();
INSERT INTO public.operator_logs (operator_id, action_type, payload, tenant_id)
VALUES ('ada201', 'teste:201:velha', '{"msg": "de antes da 20270113", "name": "Dona", "role": "admin"}', :A);
CREATE TEMP TABLE antigas201 AS SELECT id, operator_id, payload FROM public.operator_logs
  WHERE action_type IN ('teste:201:antiga', 'teste:201:velha', 'teste:201:texto-marca', 'teste:201:lista-marca');
SELECT teste.conferir((SELECT count(*) = 2 AND bool_and(payload ->> 'name' = 'Dona' AND NOT payload ? 'autor_conferido') FROM antigas201 WHERE jsonb_typeof(payload) = 'object')
                      AND teste.linha201('antiga') ->> 'operador' = 'caio201'
                      AND teste.linha201('forjada') -> 'payload' ->> 'autor_conferido' = 'true'
                      AND teste.linha201('texto-marca') -> 'payload' = '"autor_conferido"'
                      AND teste.linha201('lista-marca') -> 'payload' = '["autor_conferido", "Dona"]'
                      AND (SELECT count(*) = 2 FROM antigas201 WHERE jsonb_typeof(payload) <> 'object' AND payload ? 'autor_conferido'),
  '4. com o gatilho de antes, as linhas saem com o nome que o aparelho mandou, a forjada com a marca, e o texto e a lista respondem ao "?"');

\i :raiz/supabase/migrations/20270511_grupos_e_historico_pelo_cadastro.sql
SELECT teste.conferir((SELECT count(*) = 4 FROM antigas201 a JOIN public.operator_logs l USING (id) WHERE l.operator_id = a.operator_id AND l.payload = a.payload),
  '4. aplicar a migration não muda o autor, o nome nem o cargo de nenhuma linha antiga, e o texto e a lista com "autor_conferido" não a impedem nem mudam');
SELECT teste.conferir(teste.linha201('forjada') = jsonb_build_object('operador', 'caio201', 'loja', 'aaaaaaaa-0000-0000-0000-000000000001',
                        'payload', '{"msg": "forjada", "name": "Dona", "role": "admin"}'::jsonb),
  '4. e tira só a marca de conferido de quem a pôs antes da trava');
SELECT teste.gravar201('authenticated', teste.caixa201(), teste.log201('nova', 'ada201', '{"msg": "nova", "name": "Dona", "role": "admin"}'));
SELECT teste.conferir(teste.linha201('nova') -> 'payload' = '{"msg": "nova", "name": "Caio Caixa", "role": "caixa", "autor_conferido": true}',
  '4. depois dela, o caixa grava com o nome dele');
\i :raiz/supabase/migrations/20270511_grupos_e_historico_pelo_cadastro.sql
SELECT teste.conferir(teste.linha201('nova') -> 'payload' ->> 'autor_conferido' = 'true'
                      AND (SELECT count(*) = 4 FROM antigas201 a JOIN public.operator_logs l USING (id) WHERE l.payload = a.payload),
  '4. e aplicar de novo não tira a marca do que o gatilho gravou, nem muda as antigas');

-- A volta, exatamente como está no spec (seção 7, "A volta do gatilho e das regras"):
-- com o gatilho de antes e o app novo, a aba confia na marca true, então a volta não
-- pode deixar o aparelho mandá-la (ajuste da revisão, ponto 3).
\set volta `sh :'raiz'/scripts/cenarios-banco/consulta-do-doc.sh :'raiz'/specs/grupos-e-historico-com-o-cadastro.md '### A volta do gatilho e das regras'`
SELECT teste.conferir(position('CREATE OR REPLACE FUNCTION public.operator_logs_autor_do_login()' IN :'volta') > 0
                      AND position('DROP POLICY IF EXISTS grupos_categoria_delete_so_gestao_ativa' IN :'volta') > 0,
  '4. a volta do spec tem o gatilho e as regras');
:volta
SELECT teste.conferir((SELECT count(*) = 0 FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('categoria_grupo', 'grupos_categoria') AND policyname LIKE '%_so_gestao_ativa'),
  '4. a volta tira as seis travas');
SELECT teste.gravar201('authenticated', teste.caixa201(), teste.log201('na-volta', 'ada201', '{"msg": "na volta", "name": "Dona", "role": "admin", "autor_conferido": true}'));
SELECT teste.gravar201('authenticated', teste.token201('gerente', 13), teste.log201('na-volta-sem-cadastro', 'ada201', '{"msg": "na volta", "autor_conferido": true}'));
SELECT teste.conferir(teste.linha201('na-volta') = jsonb_build_object('operador', 'caio201', 'loja', 'aaaaaaaa-0000-0000-0000-000000000001',
                        'payload', '{"msg": "na volta", "name": "Dona", "role": "admin"}'::jsonb)
                      AND teste.linha201('na-volta-sem-cadastro') -> 'payload' = '{"msg": "na volta"}',
  '4. com o gatilho da volta, a marca que o aparelho manda sai, e o autor é o do login, como na 20270113');
SELECT teste.conferir(teste.linha201('nova') -> 'payload' ->> 'autor_conferido' = 'true',
  '4. e a volta não mexe na marca que o gatilho desta migration gravou');
\i :raiz/supabase/migrations/20270511_grupos_e_historico_pelo_cadastro.sql
SELECT teste.conferir(teste.linha201('nova') -> 'payload' ->> 'autor_conferido' = 'true'
                      AND teste.linha201('na-volta') -> 'payload' = '{"msg": "na volta", "name": "Dona", "role": "admin"}'
                      AND (SELECT count(*) = 6 FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('categoria_grupo', 'grupos_categoria') AND policyname LIKE '%_so_gestao_ativa'),
  '4. a migration aplica de novo depois da volta, com as travas e o gatilho de volta, sem mexer no que foi gravado');
ROLLBACK;
