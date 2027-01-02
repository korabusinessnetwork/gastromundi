-- Cenários da 20270514 (rodada 336, TD093): o produto cadastrado sem resposta do
-- banco é achado pela chave da tentativa (products.chave_do_cadastro), e não pelo
-- nome.
--
-- O DEFEITO: depois da falta de resposta, o app tomava como o gravado um produto
-- novo com o mesmo nome, a mesma categoria e o mesmo preço, e o igual cadastrado
-- por outro aparelho no mesmo intervalo passava pelo critério.
--
-- O que se confere aqui, gravando pela API como o PostgREST grava (papel
-- authenticated com o token de quem age, e a RLS valendo como em produção):
--   1. a coluna e o índice estão como o app espera, e a RLS de products não
--      ganhou nem perdeu regra;
--   2. o gerente e o administrador em dia cadastram com a chave; a mesma chave
--      de novo, na mesma loja, é recusada com 23505 e o nome do índice na
--      mensagem (é por ele que o app sabe que a tentativa já estava gravada), e
--      a recusa não grava nada;
--   3. o cadastro sem a chave (a aba na versão anterior, o servidor) grava como
--      antes, quantas vezes vier;
--   4. a mesma chave em outra loja grava: o índice é por estabelecimento, e a
--      chave de uma loja não recusa nem revela nada da outra; cada loja acha
--      pela chave só o seu produto;
--   5. o caixa, o garçom e o gerente desligado continuam recusados, com chave ou
--      sem; o visitante não lê products, e o cardápio público não mostra a chave;
--   6. editar o produto não mexe na chave, e o id continua vindo da sequência
--      (o gatilho da 20270320).
-- A 20270514 aplicar duas vezes é conferido também no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set K1 '''20400000-0000-4000-8000-000000000001'''
\set K2 '''20400000-0000-4000-8000-000000000002'''
\set K3 '''20400000-0000-4000-8000-000000000003'''

-- O bloco 3 grava como o servidor (service_role). Como nos cenários 112 e 113, o
-- próprio cenário dá o acesso ao esquema teste: rodado sozinho, sem os cenários
-- de antes, parava no bloco 3 com "permission denied for schema teste" (ajuste da
-- revisão da rodada 336).
GRANT USAGE ON SCHEMA teste TO service_role;

-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa204(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- Executa como quem chama e devolve quantas linhas o comando pegou, ou -1 na recusa.
CREATE OR REPLACE FUNCTION teste.linhas204(p_sql text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  v_linhas integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  RETURN v_linhas;
EXCEPTION WHEN others THEN
  RETURN -1;
END $$;
CREATE OR REPLACE FUNCTION teste.login204(p_n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('c2049000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid;
$$;
-- O token de quem age, como o gancho do token entrega (cargo e loja no app_metadata).
CREATE OR REPLACE FUNCTION teste.como204(p_n integer, p_cargo text, p_tenant uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', teste.login204(p_n), 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_cargo, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- Quem age, no cadastro. Loja A: 1 gerente, 2 administradora, 3 caixa, 4 garçom,
-- 5 gerente desligado. Loja B: 6 gerente.
CREATE OR REPLACE FUNCTION teste.pessoas204() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email)
  SELECT teste.login204(n), 'pessoa204-' || n || '@cenarios.test' FROM generate_series(1, 6) n;
  INSERT INTO public.users (name, username, role, active, tenant_id, auth_id) VALUES
    ('Gerente 204', 'gerente204', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', teste.login204(1)),
    ('Admin 204', 'admin204', 'admin', true, 'aaaaaaaa-0000-0000-0000-000000000001', teste.login204(2)),
    ('Caixa 204', 'caixa204', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', teste.login204(3)),
    ('Garçom 204', 'garcom204', 'garcom', true, 'aaaaaaaa-0000-0000-0000-000000000001', teste.login204(4)),
    ('Gerente desligado 204', 'desligado204', 'gerente', false, 'aaaaaaaa-0000-0000-0000-000000000001', teste.login204(5)),
    ('Gerente B 204', 'gerenteb204', 'gerente', true, 'bbbbbbbb-0000-0000-0000-000000000002', teste.login204(6));
$$;
-- O cadastro como a tela manda (addProduct), com a chave ou sem ela.
CREATE OR REPLACE FUNCTION teste.cadastro204(p_nome text, p_chave uuid) RETURNS text LANGUAGE sql AS $$
  SELECT CASE WHEN p_chave IS NULL
    THEN format($q$INSERT INTO public.products (id, name, price, category, active) VALUES (999204, %L, 12.5, 'Lanches 204', true)$q$, p_nome)
    ELSE format($q$INSERT INTO public.products (id, name, price, category, active, chave_do_cadastro) VALUES (999204, %L, 12.5, 'Lanches 204', true, %L)$q$, p_nome, p_chave)
  END;
$$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA teste TO anon, authenticated, service_role;

-- ── 1. A coluna, o índice e a RLS ────────────────────────────────
SELECT teste.conferir(
  (SELECT format_type(atttypid, atttypmod) = 'uuid' AND NOT attnotnull AND NOT atthasdef
     FROM pg_attribute WHERE attrelid = 'public.products'::regclass AND attname = 'chave_do_cadastro' AND NOT attisdropped),
  '1. products.chave_do_cadastro é uuid, pode ser nula e não tem valor padrão');
SELECT teste.conferir(
  (SELECT i.indisunique AND i.indisvalid
          AND pg_get_indexdef(i.indexrelid) LIKE '%USING btree (tenant_id, chave_do_cadastro) WHERE (chave_do_cadastro IS NOT NULL)'
     FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
    WHERE i.indrelid = 'public.products'::regclass AND c.relname = 'products_chave_do_cadastro_unica'),
  '1. o índice products_chave_do_cadastro_unica é único por estabelecimento, só onde há chave');
SELECT teste.conferir(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.products'::regclass)
  AND (SELECT string_agg(policyname || ':' || permissive || ':' || cmd, ' ' ORDER BY policyname) FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'products')
      = 'products_assinatura_delete:RESTRICTIVE:DELETE products_assinatura_insert:RESTRICTIVE:INSERT '
        'products_assinatura_select:RESTRICTIVE:SELECT products_assinatura_update:RESTRICTIVE:UPDATE '
        'products_delete_so_gestao_ativa:RESTRICTIVE:DELETE products_insert_so_gestao_ativa:RESTRICTIVE:INSERT '
        'products_select_auth:PERMISSIVE:SELECT products_tenant_isolation:RESTRICTIVE:ALL '
        'products_update_so_gestao_ativa:RESTRICTIVE:UPDATE products_write_gerente_admin:PERMISSIVE:ALL'
  AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'products'
                   AND (coalesce(qual, '') || coalesce(with_check, '')) LIKE '%chave_do_cadastro%'),
  '1. a RLS de products continua ligada, com as mesmas regras, e nenhuma fala da chave');
SELECT teste.conferir(
  has_column_privilege('authenticated', 'public.products', 'chave_do_cadastro', 'INSERT')
  AND has_column_privilege('authenticated', 'public.products', 'chave_do_cadastro', 'SELECT'),
  '1. quem está logado grava e lê a coluna pela API, como as outras de products');

-- ── 2 e 3. O gerente e o administrador em dia, com a chave e sem ela ──
BEGIN;
SELECT teste.pessoas204();
SELECT teste.como204(1, 'gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa204(teste.cadastro204('X-Bacon 204', :K1)) IS NULL,
  '2. o gerente em dia cadastra com a chave da tentativa');
SELECT teste.conferir((SELECT count(*) FROM public.products WHERE chave_do_cadastro = :K1) = 1
                      AND (SELECT id <> 999204 FROM public.products WHERE chave_do_cadastro = :K1),
  '2. e acha pela chave o produto que gravou, com o número da sequência');
SELECT teste.recusa204(teste.cadastro204('X-Bacon 204', :K1)) AS repetida204 \gset
SELECT teste.conferir(:'repetida204' LIKE '23505 %products_chave_do_cadastro_unica%',
  '2. a mesma tentativa mandada de novo é recusada (23505), com o nome do índice na mensagem');
RESET ROLE;
SELECT teste.como204(2, 'admin', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa204(teste.cadastro204('Outro nome 204', :K1)) LIKE '23505 %chave_do_cadastro%',
  '2. a chave repetida é recusada também para a administradora, com outro nome');
SELECT teste.conferir(teste.recusa204(teste.cadastro204('X-Bacon 204', :K2)) IS NULL,
  '2. a administradora em dia cadastra o mesmo nome com outra chave (o produto igual de outro aparelho)');
SELECT teste.conferir((SELECT count(*) FROM public.products WHERE name = 'X-Bacon 204') = 2
                      AND (SELECT count(*) FROM public.products WHERE chave_do_cadastro = :K1) = 1
                      AND (SELECT count(*) FROM public.products WHERE chave_do_cadastro = :K2) = 1
                      AND NOT EXISTS (SELECT 1 FROM public.products WHERE name = 'Outro nome 204'),
  '2. a recusa não gravou nada, e cada tentativa acha só o seu produto, mesmo com o nome igual');
SELECT teste.conferir(teste.recusa204(teste.cadastro204('Sem chave 204', NULL)) IS NULL
                      AND teste.recusa204(teste.cadastro204('Sem chave 204', NULL)) IS NULL,
  '3. o cadastro sem a chave (a aba na versão anterior) grava como antes, quantas vezes vier');
SELECT teste.conferir((SELECT count(*) FROM public.products WHERE name = 'Sem chave 204' AND chave_do_cadastro IS NULL) = 2,
  '3. e os dois ficam gravados, sem chave');
RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
SET LOCAL ROLE service_role;
SELECT teste.conferir(teste.recusa204(format($q$INSERT INTO public.products (name, price, category, tenant_id) VALUES ('Do servidor 204', 3, 'Lanches 204', %L)$q$, :A)) IS NULL,
  '3. o servidor (importação de planilha) cadastra sem a chave, como antes');
RESET ROLE;
ROLLBACK;

-- ── 4. A mesma chave em duas lojas ───────────────────────────────
BEGIN;
SELECT teste.pessoas204();
SELECT teste.como204(1, 'gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa204(teste.cadastro204('X-Bacon 204', :K1)) IS NULL, '4. a loja A cadastra com a chave');
RESET ROLE;
SELECT teste.como204(6, 'gerente', :B); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa204(teste.cadastro204('X-Bacon 204', :K1)) IS NULL,
  '4. a loja B cadastra com a mesma chave: o índice é por estabelecimento, e a recusa não revela a chave da outra loja');
SELECT teste.conferir((SELECT count(*) FROM public.products WHERE chave_do_cadastro = :K1) = 1
                      AND (SELECT tenant_id FROM public.products WHERE chave_do_cadastro = :K1) = :B::uuid,
  '4. a loja B acha pela chave só o seu produto');
SELECT teste.conferir(teste.linhas204(format('UPDATE public.products SET chave_do_cadastro = NULL WHERE chave_do_cadastro = %L AND tenant_id = %L', :K1, :A)) = 0,
  '4. e não mexe no produto da loja A pela chave');
RESET ROLE;
SELECT teste.como204(1, 'gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) FROM public.products WHERE chave_do_cadastro = :K1) = 1
                      AND (SELECT tenant_id FROM public.products WHERE chave_do_cadastro = :K1) = :A::uuid,
  '4. a loja A acha pela chave só o seu produto, que continua com a chave');
RESET ROLE;
ROLLBACK;

-- ── 5. Quem não cadastra, o visitante e o cardápio público ────────
BEGIN;
SELECT teste.pessoas204();
SELECT teste.como204(3, 'caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa204(teste.cadastro204('Do caixa 204', :K3)) LIKE '42501 %'
                      AND teste.recusa204(teste.cadastro204('Do caixa 204', NULL)) LIKE '42501 %',
  '5. o caixa continua sem cadastrar produto, com a chave ou sem ela');
RESET ROLE;
SELECT teste.como204(4, 'garcom', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa204(teste.cadastro204('Do garçom 204', :K3)) LIKE '42501 %',
  '5. o garçom continua sem cadastrar produto');
RESET ROLE;
SELECT teste.como204(5, 'gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa204(teste.cadastro204('Do desligado 204', :K3)) LIKE '42501 %',
  '5. o gerente desligado, com o token antigo, continua sem cadastrar');
RESET ROLE;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.products WHERE chave_do_cadastro = :K3 OR name LIKE 'Do % 204'),
  '5. nenhuma das recusas gravou');

-- O produto com a chave, no cardápio online da loja A.
INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
VALUES (:A, 'ativo', current_date + 20, 3)
ON CONFLICT (tenant_id) DO UPDATE SET status = 'ativo', data_vencimento = current_date + 20, isento_ate = NULL;
INSERT INTO public.config_delivery (tenant_id, aberto, horario, pedido_minimo, permite_retirada, endereco_origem)
VALUES (:A, true, '{}'::jsonb, 0, true, 'Rua da Loja A, 204')
ON CONFLICT (tenant_id) DO UPDATE SET aberto = true, horario = '{}'::jsonb, pedido_minimo = 0, permite_retirada = true;
SELECT teste.como204(1, 'gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa204(teste.cadastro204('Vitrine 204', :K2)) IS NULL, '5. o gerente cadastra o produto do cardápio online com a chave');
RESET ROLE;
INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel)
SELECT :A, id, true FROM public.products WHERE chave_do_cadastro = :K2
ON CONFLICT (tenant_id, produto_id) DO UPDATE SET disponivel = true;
SELECT set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
SET LOCAL ROLE anon;
SELECT coalesce(public.cardapio_publico('loja-a')::text, 'sem cardápio') AS cardapio204 \gset
SELECT teste.conferir(teste.linhas204('SELECT 1 FROM public.products') <= 0,
  '5. o visitante não lê products');
RESET ROLE;
SELECT teste.conferir(:'cardapio204' LIKE '%Vitrine 204%',
  '5. o cardápio online da loja A mostra o produto cadastrado com a chave');
SELECT teste.conferir(:'cardapio204' NOT LIKE '%chave_do_cadastro%' AND :'cardapio204' NOT LIKE '%' || :K2 || '%',
  '5. e não mostra a chave do cadastro ao visitante');
ROLLBACK;

-- ── 6. A edição não mexe na chave ────────────────────────────────
BEGIN;
SELECT teste.pessoas204();
SELECT teste.como204(1, 'gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa204(teste.cadastro204('Editado 204', :K1)) IS NULL, '6. o gerente cadastra com a chave');
SELECT teste.conferir(teste.linhas204(format($q$UPDATE public.products SET name = 'Editado de novo 204', price = 13 WHERE chave_do_cadastro = %L$q$, :K1)) = 1,
  '6. e edita o nome e o preço, como a tela edita');
SELECT teste.conferir((SELECT name = 'Editado de novo 204' AND price = 13 FROM public.products WHERE chave_do_cadastro = :K1),
  '6. a edição não mexe na chave: o produto continua achado por ela');
RESET ROLE;
ROLLBACK;
