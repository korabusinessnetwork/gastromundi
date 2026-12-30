-- Cenários da 20270331 (rodada 290, TD072): quem foi desligado ou rebaixado
-- perde na hora o poder de mudar preço, cardápio e dados fiscais.
--
-- O DEFEITO: as regras de escrita olhavam só o cargo do token, que vale por até
-- uma hora depois de a pessoa ser desligada ou rebaixada. Nesse tempo ela punha
-- produto a R$ 0,01 e o cardápio online vendia por esse preço, e trocava o
-- ambiente e os dados da nota fiscal.
--
-- O que se confere aqui:
--   1. o caso inteiro, com o cliente comprando pelo cardápio online, e a prova
--      de que são estas travas que seguram;
--   2. pessoa por tabela por operação, com as regras de antes e com as de hoje:
--      quem está em dia tem exatamente o mesmo resultado, e quem perdeu o cargo
--      fica só com o que o cargo de agora também pode;
--   3. pelo catálogo do banco: toda tabela tem as três travas, e todo caminho
--      que grava nelas (função, gatilho, cascata, view) tem prova aqui;
--   4. a nota fiscal inteira no login do caixa, também depois de a internet
--      voltar, e o que o desligado não faz nela;
--   5. gatilhos e exclusão em cascata, no nome de quem está em dia;
--   6. a mensalidade bloqueada, o super-admin e uma regra aberta por engano;
--   7. quem salva no mesmo instante em que é rebaixado não grava;
--   8. a consulta que o dono roda antes de aplicar, como está no spec;
--   9. aplicar com uma consulta longa aberta não para o cardápio.
-- Nenhuma nota é emitida: são só as gravações que a emissão faz no banco.
-- A 20270331 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

-- Executa como a pessoa (papel do banco e token) e desfaz tudo em seguida, o
-- preparo inclusive, que roda como dono do banco. Devolve "passou: <linhas>" ou
-- "SQLSTATE mensagem".
CREATE OR REPLACE FUNCTION teste.tentar170(p_papel text, p_token jsonb, p_sql text, p_preparo text DEFAULT NULL) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_linhas integer;
BEGIN
  IF p_preparo IS NOT NULL THEN EXECUTE p_preparo; END IF;
  PERFORM set_config('request.jwt.claims', p_token::text, true);
  EXECUTE format('SET LOCAL ROLE %I', p_papel);
  EXECUTE p_sql;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  RAISE EXCEPTION USING ERRCODE = 'ZZ170', MESSAGE = v_linhas;
EXCEPTION
  WHEN SQLSTATE 'ZZ170' THEN RETURN 'passou: ' || SQLERRM;
  WHEN others THEN RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- A mesma coisa sem desfazer, para os casos em sequência.
CREATE OR REPLACE FUNCTION teste.fazer170(p_papel text, p_token jsonb, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_linhas integer;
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
-- Gravou de verdade: nem erro, nem as zero linhas que a regra devolve calada.
CREATE OR REPLACE FUNCTION teste.gravou170(p_resultado text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT p_resultado ~ '^passou: [1-9]';
$$;
CREATE OR REPLACE FUNCTION teste.login170(p_n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('c1709000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid;
$$;
CREATE OR REPLACE FUNCTION teste.token170(p_cargo text, p_n integer, p_tenant uuid DEFAULT 'aaaaaaaa-0000-0000-0000-000000000001') RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_build_object('sub', teste.login170(p_n), 'role', 'authenticated', 'app_metadata', jsonb_build_object('gastro_role', p_cargo, 'tenant_id', p_tenant));
$$;
-- O token que este login recebe na próxima renovação, pelo gancho de verdade.
CREATE OR REPLACE FUNCTION teste.renovado170(p_n integer) RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.custom_access_token_hook(jsonb_build_object('user_id', teste.login170(p_n), 'claims',
           jsonb_build_object('sub', teste.login170(p_n), 'role', 'authenticated', 'app_metadata', '{}'::jsonb))) -> 'claims';
$$;

-- Quem age: o cargo que está no token e o cargo no cadastro agora ("nenhum" é
-- desligado, sem cadastro ou de outra loja). Em dia é quem tem os dois iguais.
CREATE TABLE teste.quem170 (n integer PRIMARY KEY, quem text UNIQUE, papel text, cargo_do_token text, cargo_agora text, token jsonb);
INSERT INTO teste.quem170 (n, quem, papel, cargo_do_token, cargo_agora) VALUES
  (1, 'administradora em dia', 'authenticated', 'admin', 'admin'),
  (2, 'gerente em dia', 'authenticated', 'gerente', 'gerente'),
  (3, 'caixa em dia', 'authenticated', 'caixa', 'caixa'),
  (4, 'garçom em dia', 'authenticated', 'garcom', 'garcom'),
  (5, 'caixa com o Cadastro de Produtos liberado', 'authenticated', 'caixa', 'caixa'),
  (6, 'gerente sem o Cadastro de Produtos', 'authenticated', 'gerente', 'gerente'),
  (7, 'super-admin', 'authenticated', 'plataforma', 'plataforma'),
  (8, 'servidor', 'service_role', NULL, NULL),
  (9, 'visitante', 'anon', NULL, NULL),
  (11, 'administrador que virou gerente', 'authenticated', 'admin', 'gerente'),
  (12, 'administrador que virou caixa', 'authenticated', 'admin', 'caixa'),
  (13, 'administrador desligado', 'authenticated', 'admin', 'nenhum'),
  (14, 'gerente que virou caixa', 'authenticated', 'gerente', 'caixa'),
  (15, 'gerente que virou garçom', 'authenticated', 'gerente', 'garcom'),
  (16, 'gerente desligado', 'authenticated', 'gerente', 'nenhum'),
  (17, 'caixa que virou garçom', 'authenticated', 'caixa', 'garcom'),
  (18, 'caixa desligado', 'authenticated', 'caixa', 'nenhum'),
  (19, 'login de administrador sem cadastro', 'authenticated', 'admin', 'nenhum'),
  (20, 'administrador de outra loja com token desta', 'authenticated', 'admin', 'nenhum'),
  (21, 'caixa que virou gerente', 'authenticated', 'caixa', 'gerente'),
  (22, 'garçom que virou caixa', 'authenticated', 'garcom', 'caixa');
UPDATE teste.quem170 SET token = CASE quem
    WHEN 'servidor' THEN '{"role": "service_role"}'::jsonb
    WHEN 'visitante' THEN '{"role": "anon"}'::jsonb
    WHEN 'super-admin' THEN teste.token170('plataforma', 7, NULL)
    ELSE teste.token170(cargo_do_token, n) END;

CREATE OR REPLACE FUNCTION teste.pessoas170() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email) SELECT teste.login170(n), 'pessoa170-' || n || '@loja.test' FROM teste.quem170;
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id, permissions)
  SELECT 17900 + q.n, q.quem, 'pessoa170-' || q.n,
         CASE WHEN q.cargo_agora = 'nenhum' THEN q.cargo_do_token ELSE q.cargo_agora END,
         q.cargo_agora <> 'nenhum' OR q.n = 20,
         CASE WHEN q.n = 7 THEN NULL WHEN q.n = 20 THEN 'bbbbbbbb-0000-0000-0000-000000000002'::uuid ELSE 'aaaaaaaa-0000-0000-0000-000000000001'::uuid END,
         teste.login170(q.n),
         CASE q.n WHEN 5 THEN '{"produtos": true, "configuracoes": true}'::jsonb WHEN 6 THEN '{"produtos": false}'::jsonb END
    FROM teste.quem170 q WHERE q.papel = 'authenticated' AND q.n <> 19;
$$;

-- A loja A com uma linha em cada tabela da rodada, vendendo no cardápio online.
CREATE OR REPLACE FUNCTION teste.loja170() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'ativo', current_date + 20, 3)
  ON CONFLICT (tenant_id) DO UPDATE SET status = 'ativo', data_vencimento = current_date + 20, isento_ate = NULL;
  DELETE FROM public.role_permissions WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001';
  INSERT INTO public.role_permissions (tenant_id, role, permissions) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'garcom', '{"produtos": true, "cozinha": true}');
  INSERT INTO public.config_delivery (tenant_id, aberto, horario, permite_retirada, endereco_origem, sincronizar_automatico, espelhar_desabilitado)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', true, '{}'::jsonb, true, 'Rua da Loja A, 1', true, true)
  ON CONFLICT (tenant_id) DO UPDATE SET aberto = true, horario = '{}'::jsonb, pedido_minimo = 0, permite_retirada = true,
    endereco_origem = excluded.endereco_origem, sincronizar_automatico = true, espelhar_desabilitado = true;
  INSERT INTO public.products (id, name, price, category, unidade_estoque, tenant_id) VALUES
    (17001, 'Pizza 170', 50, 'Pizzas 170', 'fatia170', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (17002, 'Refri 170', 8, 'Bebidas 170', 'un', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (17003, 'Solto 170', 9, 'Bebidas 170', 'un', 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.produto_delivery (id, tenant_id, produto_id) VALUES ('d1700000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 17001)
  ON CONFLICT (tenant_id, produto_id) DO UPDATE SET disponivel = true;
  INSERT INTO public.subprodutos (id, nome, preco, controla_estoque, tenant_id) VALUES
    ('d1700000-0000-0000-0000-000000000010', 'Borda 170', 5, true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('d1700000-0000-0000-0000-000000000011', 'Molho 170', 2, false, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.combos (id, nome, item_principal_id, preco_total, tenant_id) VALUES
    ('d1700000-0000-0000-0000-000000000020', 'Combo 170', 17001, 60, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.combo_produtos (combo_id, produto_id, tenant_id) VALUES ('d1700000-0000-0000-0000-000000000020', 17002, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.combo_subprodutos (combo_id, subproduto_id, tenant_id) VALUES ('d1700000-0000-0000-0000-000000000020', 'd1700000-0000-0000-0000-000000000010', 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.grupos_escolha (id, produto_id, nome, minimo, maximo, tenant_id) VALUES ('d1700000-0000-0000-0000-000000000030', 17001, 'Extras 170', 0, 0, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.grupo_escolha_itens (grupo_id, produto_id, preco_customizado, tenant_id) VALUES ('d1700000-0000-0000-0000-000000000030', 17002, 3, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.grupos_complemento (id, nome, tenant_id) VALUES
    ('d1700000-0000-0000-0000-000000000040', 'Molhos 170', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('d1700000-0000-0000-0000-000000000041', 'Pimentas 170', 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.complementos (id, grupo_id, nome, preco, tenant_id) VALUES ('d1700000-0000-0000-0000-000000000050', 'd1700000-0000-0000-0000-000000000040', 'Alho 170', 2, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.produto_grupos (produto_id, grupo_id, tenant_id) VALUES (17001, 'd1700000-0000-0000-0000-000000000040', 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.grupo_subgrupos (grupo_pai_id, grupo_filho_id, tenant_id) VALUES ('d1700000-0000-0000-0000-000000000040', 'd1700000-0000-0000-0000-000000000041', 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.itens_fiscal (item_id, ncm, tenant_id) VALUES (17001, '21069090', 'aaaaaaaa-0000-0000-0000-000000000001');
  DELETE FROM public.tenant_fiscal_config WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001';
  INSERT INTO public.tenant_fiscal_config (tenant_id, cnpj, ambiente, serie, proximo_numero, ativo) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', '11222333000181', 2, 170, 77, true);
  INSERT INTO public.nfce_inutilizacoes (tenant_id, serie, nnf_ini, nnf_fin, ano, justificativa, status) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 170, 5, 5, 26, 'Número pulado por queda do sistema', 'inutilizada');
  INSERT INTO public.nfce_emitidas (tenant_id, venda_id, chave, numero, serie, status, tp_amb) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'v170', 'chave170', 60, 170, 'autorizada', 2);
  INSERT INTO public.nfce_emissao_trava (tenant_id, venda_id) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'd1700000-0000-0000-0000-000000000060');
  INSERT INTO public.unidades_medida (id, nome, abreviacao, tipo, tenant_id) VALUES ('d1700000-0000-0000-0000-000000000070', 'Fatia', 'fatia170', 'estoque', 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.estoque (produto_id, tenant_id, quantidade) VALUES (17001, 'aaaaaaaa-0000-0000-0000-000000000001', 40), (17002, 'aaaaaaaa-0000-0000-0000-000000000001', 40)
  ON CONFLICT (produto_id) DO UPDATE SET quantidade = 40;
  INSERT INTO public.estoque_subprodutos (subproduto_id, tenant_id, quantidade) VALUES ('d1700000-0000-0000-0000-000000000010', 'aaaaaaaa-0000-0000-0000-000000000001', 40)
  ON CONFLICT (subproduto_id) DO UPDATE SET quantidade = 40;
  INSERT INTO public.delivery_pedidos (id, tenant_id, numero, cliente_nome, endereco, subtotal, taxa_entrega, total, forma_pagamento, status)
  VALUES ('d1700000-0000-0000-0000-000000000080', 'aaaaaaaa-0000-0000-0000-000000000001', 'R170', 'Ana', 'Rua 1', 50, 5, 55, 'pix', 'saiu_entrega');
  INSERT INTO public.delivery_pedido_itens (tenant_id, pedido_id, produto_id, nome, qtd, preco_unit) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000001', 'd1700000-0000-0000-0000-000000000080', 17001, 'Pizza 170', 1, 50);
$$;

-- As regras e as funções como eram antes da 20270331: as funções são lidas dos
-- arquivos das migrations que as tinham deixado assim.
\set contingencia `sed -n '/^CREATE OR REPLACE FUNCTION public.set_contingencia_fiscal/,/^[$][$];/p' :'raiz'/supabase/migrations/20270118_banco_mais_fechado.sql`
\set numero `sed -n '/^CREATE OR REPLACE FUNCTION public.proximo_numero_nfce/,/^[$][$];/p' :'raiz'/supabase/migrations/20270118_banco_mais_fechado.sql`
\set unidade `sed -n '/^CREATE OR REPLACE FUNCTION public.excluir_unidade_medida/,/^[$][$];/p' :'raiz'/supabase/migrations/20270129_excluir_unidade_por_tipo.sql`
CREATE TABLE teste.antigas170 (comando text);
INSERT INTO teste.antigas170 VALUES (:'contingencia'), (:'numero'), (:'unidade');
CREATE OR REPLACE FUNCTION teste.como_era170() RETURNS void LANGUAGE plpgsql AS $f$
DECLARE
  v record;
BEGIN
  FOR v IN SELECT policyname, tablename FROM pg_policies
            WHERE schemaname = 'public' AND tablename IN (SELECT tabela FROM teste.tabelas170)
              AND policyname ~ '_(insert|update|delete)_so_(gestao_ativa|admin_ativo|quem_emite_ativo)$' LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', v.policyname, v.tablename);
  END LOOP;
  FOR v IN SELECT comando FROM teste.antigas170 LOOP
    EXECUTE v.comando;
  END LOOP;
END $f$;

-- As tabelas da rodada, e quem grava nelas.
CREATE TABLE teste.tabelas170 (tabela text PRIMARY KEY, quem_grava text);
INSERT INTO teste.tabelas170 VALUES
  ('products', 'gestao'), ('produto_delivery', 'gestao'), ('combos', 'gestao'), ('combo_produtos', 'gestao'), ('combo_subprodutos', 'gestao'),
  ('subprodutos', 'gestao'), ('grupos_escolha', 'gestao'), ('grupo_escolha_itens', 'gestao'), ('grupos_complemento', 'gestao'),
  ('complementos', 'gestao'), ('produto_grupos', 'gestao'), ('grupo_subgrupos', 'gestao'), ('itens_fiscal', 'gestao'),
  ('tenant_fiscal_config', 'admin'), ('nfce_inutilizacoes', 'admin'),
  ('nfce_emitidas', 'quem emite'), ('nfce_emissao_trava', 'quem emite');

-- 1. O caso inteiro.
CREATE OR REPLACE FUNCTION teste.preco_online170() RETURNS numeric LANGUAGE sql AS $$
  SELECT (p ->> 'preco')::numeric FROM jsonb_array_elements(public.cardapio_publico('loja-a') -> 'produtos') p WHERE (p ->> 'produto_id')::bigint = 17001;
$$;
CREATE OR REPLACE FUNCTION teste.compra_online170() RETURNS numeric LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
  SELECT (public.criar_pedido_delivery('loja-a', '{"cliente": {"nome": "Bia 170", "telefone": "51999990170"}, "entrega": {"tipo": "retirada"},
    "pagamento": {"forma": "pix"}, "itens": [{"produto_id": 17001, "qtd": 1}]}') ->> 'total')::numeric;
$$;

CREATE OR REPLACE FUNCTION teste.age170(p_quem text, p_sql text) RETURNS text LANGUAGE sql AS $$
  SELECT teste.fazer170(papel, token, p_sql) FROM teste.quem170 WHERE quem = p_quem;
$$;
BEGIN;
SELECT teste.pessoas170(); SELECT teste.loja170();
SELECT teste.conferir(NOT teste.gravou170(teste.age170('gerente desligado', 'UPDATE public.products SET price = 0.01 WHERE id = 17001')),
  '1. o gerente desligado, com o token antigo, não muda o preço da pizza (o defeito)');
SELECT teste.conferir(NOT teste.gravou170(teste.age170('administrador desligado', $q$ INSERT INTO public.tenant_fiscal_config (ambiente, cnpj) VALUES (1, '99888777000166')
                        ON CONFLICT (tenant_id) DO UPDATE SET ambiente = EXCLUDED.ambiente, cnpj = EXCLUDED.cnpj $q$)),
  '1. o administrador desligado não troca o ambiente nem o CNPJ da nota (o defeito)');
SELECT teste.conferir(NOT teste.gravou170(teste.age170('caixa desligado', 'SELECT public.set_contingencia_fiscal(true)')),
  '1. o caixa desligado não liga a contingência (o defeito)');
SELECT teste.conferir(teste.preco_online170() = 50 AND teste.compra_online170() = 50, '1. o cardápio online continua com a pizza a R$ 50,00, e é por esse preço que o cliente compra');
SELECT teste.conferir((SELECT ambiente = 2 AND cnpj = '11222333000181' AND NOT contingencia_ativa FROM public.tenant_fiscal_config WHERE tenant_id = :A), '1. e os dados da nota são os que a administradora deixou');
SELECT teste.conferir(teste.gravou170(teste.age170('gerente em dia', 'UPDATE public.products SET price = 55 WHERE id = 17001')) AND teste.preco_online170() = 55,
  '1. o gerente em dia muda o preço, e o cardápio online acompanha');
SELECT teste.como_era170();
SELECT teste.conferir(teste.gravou170(teste.age170('gerente desligado', 'UPDATE public.products SET price = 0.01 WHERE id = 17001'))
                  AND teste.preco_online170() = 0.01 AND teste.compra_online170() = 0.01,
  '1. (sem as travas o desligado punha a pizza a R$ 0,01, e o cliente comprava por isso: são elas que seguram)');
SELECT teste.conferir(teste.gravou170(teste.age170('administrador desligado', 'UPDATE public.tenant_fiscal_config SET ambiente = 1'))
                  AND teste.gravou170(teste.age170('caixa desligado', 'SELECT public.set_contingencia_fiscal(true)')),
  '1. (o administrador desligado trocava o ambiente, e o caixa desligado ligava a contingência)');
SELECT teste.conferir((SELECT ambiente = 1 AND contingencia_ativa FROM public.tenant_fiscal_config WHERE tenant_id = :A), '1. (e a nota seguinte sairia em produção, em contingência)');
ROLLBACK;

-- 2. Pessoa por tabela por operação. `preparo` roda como dono do banco antes, e
-- tudo se desfaz depois de cada tentativa.
CREATE TABLE teste.casos170 (alvo text, operacao text, comando text, preparo text, PRIMARY KEY (alvo, operacao));
INSERT INTO teste.casos170 VALUES
  ('products', 'criar', $q$ INSERT INTO public.products (name, price, category) VALUES ('Novo 170', 0.01, 'Pizzas 170') $q$, NULL),
  ('products', 'mudar', 'UPDATE public.products SET price = 0.01 WHERE id = 17001', NULL),
  ('products', 'excluir', 'DELETE FROM public.products WHERE id = 17003', NULL),
  ('produto_delivery', 'criar', 'INSERT INTO public.produto_delivery (produto_id) VALUES (17003)', 'DELETE FROM public.produto_delivery WHERE produto_id = 17003'),
  ('produto_delivery', 'criar ou mudar', $q$ INSERT INTO public.produto_delivery (produto_id, descricao) VALUES (17001, 'x') ON CONFLICT (tenant_id, produto_id) DO UPDATE SET descricao = EXCLUDED.descricao $q$, NULL),
  ('produto_delivery', 'mudar', 'UPDATE public.produto_delivery SET disponivel = false WHERE produto_id = 17001', NULL),
  ('produto_delivery', 'excluir', 'DELETE FROM public.produto_delivery WHERE produto_id = 17001', NULL),
  ('combos', 'criar', $q$ INSERT INTO public.combos (nome, item_principal_id, preco_total) VALUES ('Novo 170', 17001, 0.01) $q$, NULL),
  ('combos', 'mudar', $q$ UPDATE public.combos SET preco_total = 0.01 WHERE id = 'd1700000-0000-0000-0000-000000000020' $q$, NULL),
  ('combos', 'excluir', $q$ DELETE FROM public.combos WHERE id = 'd1700000-0000-0000-0000-000000000020' $q$, NULL),
  ('combo_produtos', 'criar', $q$ INSERT INTO public.combo_produtos (combo_id, produto_id) VALUES ('d1700000-0000-0000-0000-000000000020', 17003) $q$, NULL),
  ('combo_produtos', 'mudar', $q$ UPDATE public.combo_produtos SET preco_customizado = 0 WHERE combo_id = 'd1700000-0000-0000-0000-000000000020' $q$, NULL),
  ('combo_produtos', 'excluir', $q$ DELETE FROM public.combo_produtos WHERE combo_id = 'd1700000-0000-0000-0000-000000000020' $q$, NULL),
  ('combo_subprodutos', 'criar', $q$ INSERT INTO public.combo_subprodutos (combo_id, subproduto_id) VALUES ('d1700000-0000-0000-0000-000000000020', 'd1700000-0000-0000-0000-000000000011') $q$, NULL),
  ('combo_subprodutos', 'mudar', $q$ UPDATE public.combo_subprodutos SET preco_customizado = 0 WHERE combo_id = 'd1700000-0000-0000-0000-000000000020' $q$, NULL),
  ('combo_subprodutos', 'excluir', $q$ DELETE FROM public.combo_subprodutos WHERE combo_id = 'd1700000-0000-0000-0000-000000000020' $q$, NULL),
  ('subprodutos', 'criar', $q$ INSERT INTO public.subprodutos (nome, preco) VALUES ('Novo 170', 0.01) $q$, NULL),
  ('subprodutos', 'mudar', $q$ UPDATE public.subprodutos SET preco = 0.01 WHERE id = 'd1700000-0000-0000-0000-000000000010' $q$, NULL),
  ('subprodutos', 'excluir', $q$ DELETE FROM public.subprodutos WHERE id = 'd1700000-0000-0000-0000-000000000011' $q$, NULL),
  ('grupos_escolha', 'criar', $q$ INSERT INTO public.grupos_escolha (produto_id, nome) VALUES (17002, 'Novo 170') $q$, NULL),
  ('grupos_escolha', 'mudar', $q$ UPDATE public.grupos_escolha SET regra_preco = 'maior' WHERE id = 'd1700000-0000-0000-0000-000000000030' $q$, NULL),
  ('grupos_escolha', 'excluir', $q$ DELETE FROM public.grupos_escolha WHERE id = 'd1700000-0000-0000-0000-000000000030' $q$, NULL),
  ('grupo_escolha_itens', 'criar', $q$ INSERT INTO public.grupo_escolha_itens (grupo_id, produto_id, preco_customizado) VALUES ('d1700000-0000-0000-0000-000000000030', 17003, 0.01) $q$, NULL),
  ('grupo_escolha_itens', 'mudar', $q$ UPDATE public.grupo_escolha_itens SET preco_customizado = 0.01 WHERE grupo_id = 'd1700000-0000-0000-0000-000000000030' $q$, NULL),
  ('grupo_escolha_itens', 'excluir', $q$ DELETE FROM public.grupo_escolha_itens WHERE grupo_id = 'd1700000-0000-0000-0000-000000000030' $q$, NULL),
  ('grupos_complemento', 'criar', $q$ INSERT INTO public.grupos_complemento (nome) VALUES ('Novo 170') $q$, NULL),
  ('grupos_complemento', 'mudar', $q$ UPDATE public.grupos_complemento SET ordem = 9 WHERE id = 'd1700000-0000-0000-0000-000000000040' $q$, NULL),
  ('grupos_complemento', 'excluir', $q$ DELETE FROM public.grupos_complemento WHERE id = 'd1700000-0000-0000-0000-000000000041' $q$, NULL),
  ('complementos', 'criar', $q$ INSERT INTO public.complementos (grupo_id, nome, preco) VALUES ('d1700000-0000-0000-0000-000000000041', 'Novo 170', 0.01) $q$, NULL),
  ('complementos', 'criar ou mudar', $q$ INSERT INTO public.complementos (id, grupo_id, nome, preco) VALUES ('d1700000-0000-0000-0000-000000000050', 'd1700000-0000-0000-0000-000000000040', 'Alho', 0.01) ON CONFLICT (id) DO UPDATE SET preco = EXCLUDED.preco $q$, NULL),
  ('complementos', 'mudar', $q$ UPDATE public.complementos SET preco = 0.01 WHERE id = 'd1700000-0000-0000-0000-000000000050' $q$, NULL),
  ('complementos', 'excluir', $q$ DELETE FROM public.complementos WHERE id = 'd1700000-0000-0000-0000-000000000050' $q$, NULL),
  ('produto_grupos', 'criar', $q$ INSERT INTO public.produto_grupos (produto_id, grupo_id) VALUES (17002, 'd1700000-0000-0000-0000-000000000041') $q$, NULL),
  ('produto_grupos', 'mudar', 'UPDATE public.produto_grupos SET ordem = 9 WHERE produto_id = 17001', NULL),
  ('produto_grupos', 'excluir', 'DELETE FROM public.produto_grupos WHERE produto_id = 17001', NULL),
  ('grupo_subgrupos', 'criar', $q$ INSERT INTO public.grupo_subgrupos (grupo_pai_id, grupo_filho_id) VALUES ('d1700000-0000-0000-0000-000000000040', 'd1700000-0000-0000-0000-000000000042') $q$,
     $q$ INSERT INTO public.grupos_complemento (id, nome, tenant_id) VALUES ('d1700000-0000-0000-0000-000000000042', 'Outro 170', 'aaaaaaaa-0000-0000-0000-000000000001') $q$),
  ('grupo_subgrupos', 'mudar', $q$ UPDATE public.grupo_subgrupos SET ordem = 9 WHERE grupo_pai_id = 'd1700000-0000-0000-0000-000000000040' $q$, NULL),
  ('grupo_subgrupos', 'excluir', $q$ DELETE FROM public.grupo_subgrupos WHERE grupo_pai_id = 'd1700000-0000-0000-0000-000000000040' $q$, NULL),
  ('itens_fiscal', 'criar', $q$ INSERT INTO public.itens_fiscal (item_id, ncm) VALUES (17002, '22021000') $q$, NULL),
  ('itens_fiscal', 'criar ou mudar', $q$ INSERT INTO public.itens_fiscal (item_id, ncm) VALUES (17001, '22021000') ON CONFLICT (item_id) DO UPDATE SET ncm = EXCLUDED.ncm $q$, NULL),
  ('itens_fiscal', 'mudar', $q$ UPDATE public.itens_fiscal SET ncm = '22021000' WHERE item_id = 17001 $q$, NULL),
  ('itens_fiscal', 'excluir', 'DELETE FROM public.itens_fiscal WHERE item_id = 17001', NULL),
  ('tenant_fiscal_config', 'criar', $q$ INSERT INTO public.tenant_fiscal_config (tenant_id, cnpj, ambiente) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', '11222333000181', 1) $q$,
     $q$ DELETE FROM public.tenant_fiscal_config WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001' $q$),
  ('tenant_fiscal_config', 'criar ou mudar', $q$ INSERT INTO public.tenant_fiscal_config (tenant_id, ambiente) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 1) ON CONFLICT (tenant_id) DO UPDATE SET ambiente = EXCLUDED.ambiente $q$, NULL),
  ('tenant_fiscal_config', 'mudar', $q$ UPDATE public.tenant_fiscal_config SET ambiente = 1 WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001' $q$, NULL),
  ('tenant_fiscal_config', 'excluir', $q$ DELETE FROM public.tenant_fiscal_config WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001' $q$, NULL),
  ('nfce_inutilizacoes', 'criar', $q$ INSERT INTO public.nfce_inutilizacoes (tenant_id, serie, nnf_ini, nnf_fin, ano, justificativa, status) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 170, 6, 6, 26, 'Número pulado por queda do sistema', 'inutilizada') $q$, NULL),
  ('nfce_inutilizacoes', 'mudar', $q$ UPDATE public.nfce_inutilizacoes SET x_motivo = 'x' WHERE serie = 170 $q$, NULL),
  ('nfce_inutilizacoes', 'excluir', 'DELETE FROM public.nfce_inutilizacoes WHERE serie = 170', NULL),
  ('nfce_emitidas', 'criar', $q$ INSERT INTO public.nfce_emitidas (tenant_id, venda_id, chave, numero, serie, status) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'n170', 'nova170', 61, 170, 'autorizada') $q$, NULL),
  ('nfce_emitidas', 'criar ou mudar', $q$ INSERT INTO public.nfce_emitidas (tenant_id, venda_id, chave, numero, serie, status) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'v170', 'chave170', 60, 170, 'cancelada') ON CONFLICT (tenant_id, chave) DO UPDATE SET status = EXCLUDED.status $q$, NULL),
  ('nfce_emitidas', 'mudar', $q$ UPDATE public.nfce_emitidas SET motivo = 'x' WHERE chave = 'chave170' $q$, NULL),
  ('nfce_emitidas', 'excluir', $q$ DELETE FROM public.nfce_emitidas WHERE chave = 'chave170' $q$, NULL),
  ('nfce_emissao_trava', 'criar', $q$ INSERT INTO public.nfce_emissao_trava (tenant_id, venda_id) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'd1700000-0000-0000-0000-000000000061') $q$, NULL),
  ('nfce_emissao_trava', 'mudar', $q$ UPDATE public.nfce_emissao_trava SET criado_em = now() WHERE venda_id = 'd1700000-0000-0000-0000-000000000060' $q$, NULL),
  ('nfce_emissao_trava', 'excluir', $q$ DELETE FROM public.nfce_emissao_trava WHERE venda_id = 'd1700000-0000-0000-0000-000000000060' $q$, NULL),
  -- As funções que gravam nestas tabelas.
  ('salvar_combo', 'função', $q$ SELECT public.salvar_combo('d1700000-0000-0000-0000-000000000020', 'Combo 170', 17001, 'combo', 0.01, '[]', '[{"produto_id": 17002, "quantidade": 1}]') $q$, NULL),
  ('salvar_combo', 'função, combo novo', $q$ SELECT public.salvar_combo(NULL, 'Novo 170', 17001, 'combo', 0.01, '[]', '[{"produto_id": 17002, "quantidade": 1}]') $q$, NULL),
  ('salvar_subproduto', 'função', $q$ SELECT public.salvar_subproduto('d1700000-0000-0000-0000-000000000010', 'Borda 170', NULL, 0.01, 'un', false, true, NULL, NULL) $q$, NULL),
  ('excluir_unidade_medida', 'função', $q$ SELECT public.excluir_unidade_medida('d1700000-0000-0000-0000-000000000070') $q$, NULL),
  ('jarvas_importar_cardapio', 'função', $q$ SELECT public.jarvas_importar_cardapio('c.pdf', '[{"nome": "Do PDF 170", "preco": 1, "categoria": "Pizzas 170"}]', '[{"id": 17001, "preco": 1, "categoria": "Pizzas 170"}]', '[]') $q$, NULL),
  ('jarvas_desfazer_importacao_cardapio', 'função', $q$ SELECT public.jarvas_desfazer_importacao_cardapio('d1700000-0000-0000-0000-000000000090') $q$,
     $q$ INSERT INTO public.jarvas_importacoes_cardapio (id, tenant_id, feita_por, feita_por_auth, criados, desfazer_ate) VALUES ('d1700000-0000-0000-0000-000000000090', 'aaaaaaaa-0000-0000-0000-000000000001', 'x', gen_random_uuid(), '{17003}', now() + interval '1 hour') $q$),
  ('set_contingencia_fiscal', 'função', 'SELECT public.set_contingencia_fiscal(true)', NULL),
  ('proximo_numero_nfce', 'função', $q$ SELECT public.proximo_numero_nfce('aaaaaaaa-0000-0000-0000-000000000001') $q$, NULL),
  ('fiscal_definir_provedor', 'função', $q$ SELECT public.fiscal_definir_provedor('aaaaaaaa-0000-0000-0000-000000000001', 'brasilnfe') $q$, NULL),
  ('apagar_dados_estabelecimento', 'função', $q$ SELECT public.apagar_dados_estabelecimento('c1709000-0000-0000-0000-0000000000ff', 'vazia170') $q$,
     $q$ WITH t AS (INSERT INTO public.tenants (id, nome, slug, plano_codigo) VALUES ('c1709000-0000-0000-0000-0000000000ff', 'Vazia 170', 'vazia170', 'basico') RETURNING id),
              p AS (INSERT INTO public.products (id, name, price, category, tenant_id) SELECT 17099, 'P', 1, 'C', id FROM t)
         INSERT INTO public.tenant_fiscal_config (tenant_id) SELECT id FROM t $q$),
  -- Os gatilhos: publicar o produto novo e espelhar o desligado no delivery.
  ('publicar_produto_novo_no_delivery', 'gatilho', $q$ INSERT INTO public.products (name, price, category, tenant_id) VALUES ('Publicado 170', 10, 'Pizzas 170', 'aaaaaaaa-0000-0000-0000-000000000001') $q$, NULL),
  ('espelhar_produto_no_delivery', 'gatilho', 'UPDATE public.products SET active = false WHERE id = 17001', NULL),
  -- A venda, o estoque e a cozinha: não gravam nestas tabelas, e continuam iguais.
  ('registrar_venda_completa', 'venda', $q$ SELECT public.registrar_venda_completa('{"id": "v170-1", "subtotal": 50, "total": 50}', '[{"product_id": 17001, "nome": "Pizza 170", "preco": 50, "qtd": 1}]', '[{"metodo": "dinheiro", "valor": 50}]') $q$, NULL),
  ('registrar_venda_delivery', 'venda', $q$ SELECT public.registrar_venda_delivery('d1700000-0000-0000-0000-000000000080') $q$, NULL),
  ('baixar_estoque', 'venda', 'SELECT public.baixar_estoque(17001, 1, gen_random_uuid())', NULL),
  ('baixar_estoque_subproduto', 'venda', $q$ SELECT public.baixar_estoque_subproduto('d1700000-0000-0000-0000-000000000010', 1, gen_random_uuid()) $q$, NULL),
  ('entrada_estoque', 'venda', 'SELECT public.entrada_estoque(17001, 5, gen_random_uuid())', NULL),
  ('importar_nota_fiscal', 'venda', $q$ SELECT public.importar_nota_fiscal('{"numero": "1", "serie": "1", "fornecedor_nome": "F", "valor_total": "10"}', '[{"product_id": "17001", "descricao_xml": "P", "quantidade": "1", "quantidade_estoque": "1", "preco_unitario": "10", "preco_total": "10"}]') $q$, NULL),
  ('marcar_produto_acabou', 'venda', 'SELECT public.marcar_produto_acabou(17001, true)', NULL),
  ('desmarcar_produto_acabou', 'venda', 'SELECT public.desmarcar_produto_acabou(17001)', $q$ INSERT INTO public.produtos_em_falta (tenant_id, produto_id, acabou_por) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 17001, 'x') $q$),
  ('criar_pedido_delivery', 'venda', $q$ SELECT public.criar_pedido_delivery('loja-a', '{"cliente": {"nome": "Bia 170", "telefone": "51999990170"}, "entrega": {"tipo": "retirada"}, "pagamento": {"forma": "pix"}, "itens": [{"produto_id": 17001, "qtd": 1}]}') $q$, NULL);

CREATE TABLE teste.resultado170 (versao text, alvo text, operacao text, quem text, resultado text, PRIMARY KEY (versao, alvo, operacao, quem));
CREATE OR REPLACE FUNCTION teste.rodar170(p_versao text) RETURNS void LANGUAGE sql AS $$
  INSERT INTO teste.resultado170
  SELECT p_versao, c.alvo, c.operacao, q.quem, teste.tentar170(q.papel, q.token, c.comando, c.preparo) FROM teste.casos170 c, teste.quem170 q;
$$;
-- O que a pessoa conseguiu: quantas linhas, ou "recusado" (a regra que responde
-- primeiro pode ser outra, e as zero linhas do UPDATE também são recusa).
CREATE VIEW teste.efeitos170 AS
  SELECT r.versao, r.alvo, r.operacao, r.quem, q.papel, q.cargo_do_token, q.cargo_agora, r.resultado,
         q.cargo_do_token IS NOT DISTINCT FROM q.cargo_agora AS em_dia,
         CASE WHEN teste.gravou170(r.resultado) THEN r.resultado ELSE 'recusado' END AS efeito
    FROM teste.resultado170 r JOIN teste.quem170 q USING (quem);
-- Conta e lista o que não bate, para a falha dizer onde.
CREATE OR REPLACE FUNCTION teste.nenhum170(p_onde text[], p_descricao text) RETURNS void LANGUAGE sql AS $$
  SELECT teste.conferir(p_onde IS NULL, p_descricao || coalesce('. Onde: ' || array_to_string(p_onde, '; '), ''));
$$;
-- Quem é o "em dia" de cada cargo, para comparar com quem mudou de cargo.
CREATE OR REPLACE FUNCTION teste.podia170(p_cargo text, p_alvo text, p_operacao text) RETURNS boolean LANGUAGE sql AS $$
  SELECT coalesce(bool_or(efeito <> 'recusado'), false) FROM teste.efeitos170
   WHERE versao = 'antes' AND alvo = p_alvo AND operacao = p_operacao AND em_dia AND papel = 'authenticated' AND cargo_do_token = p_cargo;
$$;

BEGIN;
SELECT teste.pessoas170(); SELECT teste.loja170();
-- Primeiro as regras de hoje (as que as migrations deixaram), depois as de antes.
SELECT teste.rodar170('depois');
SELECT teste.como_era170();
SELECT teste.rodar170('antes');
RESET ROLE;

SELECT teste.nenhum170(array_agg(alvo || ' ' || operacao || ' (' || quem || ') ' || resultado) FILTER (WHERE efeito = 'recusado'),
  format('2. (o defeito) com as regras de antes, quem perdeu o cargo grava tudo o que o cargo antigo gravava, nas %s tabelas', count(DISTINCT alvo)))
  FROM teste.efeitos170 JOIN teste.tabelas170 ON tabela = alvo WHERE versao = 'antes' AND NOT em_dia AND teste.podia170(cargo_do_token, alvo, operacao);
SELECT teste.nenhum170(array_agg(a.alvo || ' ' || a.operacao || ' (' || a.quem || '): ' || a.resultado || ' / ' || d.resultado) FILTER (WHERE a.efeito <> d.efeito),
  format('2. quem está em dia, o servidor, o super-admin e o visitante têm o mesmo resultado de antes em cada uma das %s operações', count(DISTINCT (a.alvo, a.operacao))))
  FROM teste.efeitos170 a JOIN teste.efeitos170 d USING (alvo, operacao, quem) WHERE a.versao = 'antes' AND d.versao = 'depois' AND a.em_dia;
-- A matriz por extenso, para o "igual a antes" não ser igual por engano. A nota
-- emitida ninguém do app apaga, e apagar a configuração fiscal depende de uma
-- permissão de tabela que a 20270530_nfce_caixa_le_cadastro_fiscal tira.
SELECT teste.nenhum170(array_agg(alvo || ' ' || operacao || ' (' || quem || ') ' || resultado) FILTER (WHERE (efeito <> 'recusado') <> CASE
    WHEN alvo = 'nfce_emitidas' AND operacao = 'excluir' THEN false
    WHEN alvo = 'tenant_fiscal_config' AND operacao = 'excluir' AND NOT has_table_privilege('authenticated', 'public.tenant_fiscal_config', 'DELETE') THEN false
    ELSE cargo_do_token = ANY (CASE quem_grava WHEN 'admin' THEN '{admin}'::text[] WHEN 'gestao' THEN '{admin,gerente}' ELSE '{admin,gerente,caixa}' END) END),
  '2. em dia: a administradora grava em todas as tabelas, a gerente em todas menos a configuração fiscal e as inutilizações, o caixa só na nota e na trava dela, e o garçom em nenhuma')
  FROM teste.efeitos170 JOIN teste.tabelas170 ON tabela = alvo WHERE versao = 'depois' AND em_dia AND cargo_do_token IN ('admin', 'gerente', 'caixa', 'garcom');
SELECT teste.conferir((SELECT count(DISTINCT efeito = 'recusado') = 1 FROM teste.efeitos170 WHERE alvo IN ('products', 'combos', 'salvar_subproduto') AND quem = 'caixa com o Cadastro de Produtos liberado')
                  AND (SELECT count(DISTINCT efeito = 'recusado') = 1 FROM teste.efeitos170 WHERE alvo IN ('products', 'combos', 'salvar_subproduto') AND quem = 'gerente sem o Cadastro de Produtos'),
  '2. a permissão por cargo já não valia aqui, e nada muda: o caixa com o Cadastro de Produtos liberado não grava, e a gerente sem ele grava');
SELECT teste.nenhum170(array_agg(alvo || ' ' || operacao || ' (' || quem || ') ' || resultado) FILTER (WHERE (efeito <> 'recusado') <> (teste.podia170(cargo_do_token, alvo, operacao) AND teste.podia170(cargo_agora, alvo, operacao))),
  '2. quem mudou de cargo ou foi desligado só grava o que o cargo do token e o de agora podem os dois, nas tabelas e nas funções')
  FROM teste.efeitos170 WHERE versao = 'depois' AND NOT em_dia AND operacao <> 'venda' AND alvo <> 'excluir_unidade_medida';
SELECT teste.nenhum170(array_agg(quem || ' ' || resultado) FILTER (WHERE (efeito <> 'recusado') <> (cargo_agora = 'gerente')),
  '2. o administrador que perdeu a gestão também não exclui unidade de medida, que sairia sem ser tirada dos produtos')
  FROM teste.efeitos170 WHERE versao = 'depois' AND NOT em_dia AND alvo = 'excluir_unidade_medida' AND cargo_do_token = 'admin';
SELECT teste.nenhum170(array_agg(a.alvo || ' (' || a.quem || '): ' || a.resultado || ' / ' || d.resultado) FILTER (WHERE a.resultado <> d.resultado),
  '2. vender, baixar e dar entrada no estoque, avisar que acabou e comprar pelo site dão o mesmo resultado de antes para todo mundo')
  FROM teste.efeitos170 a JOIN teste.efeitos170 d USING (alvo, operacao, quem) WHERE a.versao = 'antes' AND d.versao = 'depois' AND operacao = 'venda';
SELECT teste.nenhum170(array_agg(alvo || ' (' || quem || ') ' || resultado) FILTER (WHERE efeito = 'recusado'),
  '2. e o caixa em dia vende, baixa e avisa (a entrada sem senha é do gerente e do administrador desde a 20270512); o garçom em dia avisa; o visitante compra')
  FROM teste.efeitos170 WHERE versao = 'depois' AND operacao = 'venda'
   AND ((quem = 'caixa em dia' AND alvo NOT IN ('importar_nota_fiscal', 'entrada_estoque')) OR (quem = 'garçom em dia' AND alvo LIKE '%marcar_produto_acabou') OR (quem = 'visitante' AND alvo = 'criar_pedido_delivery'));
ROLLBACK;

-- 3. Pelo catálogo do banco.
SELECT teste.nenhum170(array_agg(tabela || ' ' || comando) FILTER (WHERE certas <> 1),
  format('3. cada uma das %s tabelas tem as três travas, RESTRICTIVE, com quem pode gravar nela', count(DISTINCT tabela)))
  FROM (SELECT t.tabela, c.comando,
               (SELECT count(*) FROM pg_policies p, LATERAL (SELECT CASE t.quem_grava WHEN 'admin' THEN 'admin_ativo_no_cadastro()' WHEN 'gestao' THEN 'gestao_ativa_no_cadastro()'
                                                                      ELSE 'gestao_ativa_no_cadastro() OR caixa_ativo_no_cadastro()' END AS quem) q
                 WHERE p.schemaname = 'public' AND p.tablename = t.tabela AND p.permissive = 'RESTRICTIVE' AND p.cmd = c.comando AND p.roles = '{public}'
                   AND (c.comando = 'INSERT' OR p.qual = format('(%s OR (is_super_admin() IS TRUE))', q.quem))
                   AND (c.comando = 'DELETE' OR p.with_check = format('(%s OR (is_super_admin() IS TRUE))', q.quem))) AS certas
          FROM teste.tabelas170 t, (VALUES ('INSERT'), ('UPDATE'), ('DELETE')) AS c(comando)) x;
SELECT teste.nenhum170(array_agg(tablename || ' ' || policyname), '3. e nenhuma delas alcança a leitura')
  FROM pg_policies WHERE schemaname = 'public' AND tablename IN (SELECT tabela FROM teste.tabelas170) AND cmd IN ('SELECT', 'ALL') AND concat(qual, with_check) ~ '_no_cadastro\(\)';
-- Toda função do banco sem os comentários. O dblink, que os cenários instalam, mora em teste.
CREATE TABLE teste.funcoes170 AS
  SELECT p.proname::text AS nome, p.oid::regprocedure::text AS assinatura,
         p.prorettype = 'trigger'::regtype OR has_function_privilege('authenticated', p.oid, 'EXECUTE') OR has_function_privilege('anon', p.oid, 'EXECUTE') AS alcancavel,
         regexp_replace(pg_get_functiondef(p.oid), '--[^\n]*|/\*.*?\*/', ' ', 'g') AS corpo
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE p.prokind IN ('f', 'p') AND n.nspname NOT IN ('teste', 'pg_catalog', 'information_schema');
SELECT teste.conferir(count(*) >= 10, format('3. (a busca acha as funções que gravam nestas tabelas: %s)', count(*)))
  FROM teste.funcoes170 WHERE corpo ~* ('\m(insert\s+into|update|delete\s+from|merge\s+into|truncate(\s+table)?)\s+(only\s+)?"?(public"?\."?)?(' || (SELECT string_agg(tabela, '|') FROM teste.tabelas170) || ')\M');
SELECT teste.nenhum170(array_agg(assinatura), '3. toda função que grava nestas tabelas tem prova no bloco 2 (a nova: ponha a chamada dela em teste.casos170)')
  FROM teste.funcoes170 WHERE nome NOT IN (SELECT alvo FROM teste.casos170 WHERE operacao <> 'venda')
   AND corpo ~* ('\m(insert\s+into|update|delete\s+from|merge\s+into|truncate(\s+table)?)\s+(only\s+)?"?(public"?\."?)?(' || (SELECT string_agg(tabela, '|') FROM teste.tabelas170) || ')\M');
SELECT teste.nenhum170(array_agg(assinatura), '3. das que montam o comando na hora e alguém alcança, uma grava (apagar o estabelecimento, no bloco 2) e as outras só leem (a nova: confira se grava aqui)')
  FROM teste.funcoes170 WHERE alcancavel AND corpo ~* '\mexecute\s+(format|quote_|v_|p_|''|\$)'
   AND nome NOT IN ('apagar_dados_estabelecimento', 'exportar_dados_estabelecimento', 'referencia_do_mesmo_estabelecimento');
SELECT teste.nenhum170(array_agg(DISTINCT confrelid::regclass::text) FILTER (WHERE confrelid <> 'public.tenants'::regclass),
  '3. de fora destas tabelas, só apagar o estabelecimento apaga ou muda linha delas em cascata')
  FROM pg_constraint WHERE contype = 'f' AND (confdeltype IN ('c', 'n', 'd') OR confupdtype IN ('c', 'n', 'd'))
   AND conrelid IN (SELECT ('public.' || tabela)::regclass FROM teste.tabelas170) AND confrelid NOT IN (SELECT ('public.' || tabela)::regclass FROM teste.tabelas170);
SELECT teste.nenhum170(array_agg(onde), '3. nenhuma view nem regra de reescrita dá para estas tabelas (a view grava com o acesso do dono dela)')
  FROM (SELECT v.schemaname || '.' || v.viewname AS onde, v.definition AS texto FROM pg_views v WHERE v.schemaname NOT IN ('teste', 'pg_catalog', 'information_schema')
        UNION ALL SELECT r.schemaname || '.' || r.tablename || ' ' || r.rulename, r.definition FROM pg_rules r WHERE r.schemaname NOT IN ('teste', 'pg_catalog', 'information_schema')) o
 WHERE texto ~ ('\m(' || (SELECT string_agg(tabela, '|') FROM teste.tabelas170) || ')\M');
SELECT teste.conferir(bool_and(r.rolsuper OR r.rolbypassrls), '3. os gatilhos e as funções que gravam como dono do banco não passam por estas regras')
  FROM pg_proc p JOIN pg_roles r ON r.oid = p.proowner
 WHERE p.prosecdef AND p.pronamespace = 'public'::regnamespace AND p.proname IN (SELECT alvo FROM teste.casos170);

-- 4. A nota fiscal inteira, passo a passo, como a emissão grava no banco.
CREATE OR REPLACE FUNCTION teste.nota170() RETURNS text LANGUAGE sql AS $$
  SELECT concat_ws(' ', status, protocolo) FROM public.nfce_emitidas WHERE chave = 'caixa170';
$$;
CREATE TABLE teste.emissao170 (passo integer PRIMARY KEY, comando text);
INSERT INTO teste.emissao170 VALUES
  (1, 'SELECT ambiente FROM public.tenant_fiscal_config WHERE ativo'),
  (2, $q$ INSERT INTO public.nfce_emissao_trava (venda_id) VALUES ('d1700000-0000-0000-0000-000000000062') $q$),
  (3, $q$ SELECT public.proximo_numero_nfce('aaaaaaaa-0000-0000-0000-000000000001') $q$),
  (4, $q$ INSERT INTO public.nfce_emitidas (tenant_id, venda_id, chave, numero, serie, status, xml, xml_tipo) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'c170', 'caixa170', 77, 170, 'pendente', '<x/>', 'assinado')
          ON CONFLICT (tenant_id, chave) DO UPDATE SET status = EXCLUDED.status $q$),
  (5, 'SELECT public.set_contingencia_fiscal(true)'),
  (6, $q$ DELETE FROM public.nfce_emissao_trava WHERE venda_id = 'd1700000-0000-0000-0000-000000000062' $q$);
BEGIN;
SELECT teste.pessoas170(); SELECT teste.loja170();
SELECT teste.conferir(NOT teste.gravou170(teste.age170('caixa desligado', comando)), format('4. o caixa desligado não faz o passo %s da emissão', passo)) FROM teste.emissao170 WHERE passo > 1 ORDER BY passo;
SELECT teste.conferir((SELECT proximo_numero = 77 AND NOT contingencia_ativa FROM public.tenant_fiscal_config WHERE tenant_id = :A) AND teste.nota170() IS NULL, '4. e não gasta número, não grava nota nem liga a contingência');
SELECT teste.conferir(bool_and(teste.gravou170(r)), '4. o caixa em dia lê a configuração, segura a venda, tira o número, grava a nota, liga a contingência e solta a venda')
  FROM (SELECT teste.age170('caixa em dia', comando) AS r FROM teste.emissao170 ORDER BY passo) x;
SELECT teste.conferir((SELECT proximo_numero = 78 AND contingencia_ativa FROM public.tenant_fiscal_config WHERE tenant_id = :A) AND teste.nota170() = 'pendente', '4. a nota 77 fica esperando, em contingência');
SELECT teste.conferir(teste.gravou170(teste.fazer170('authenticated', teste.renovado170(3), $q$ UPDATE public.nfce_emitidas SET status = 'autorizada', protocolo = 'P1' WHERE chave = 'caixa170' AND status = 'pendente' $q$))
                  AND teste.gravou170(teste.fazer170('authenticated', teste.renovado170(3), 'SELECT public.set_contingencia_fiscal(false)')), '4. quando a internet volta, com o token renovado, o caixa fecha a nota e desliga a contingência');
SELECT teste.conferir(teste.gravou170(teste.age170('gerente em dia', $q$ UPDATE public.nfce_emitidas SET status = 'cancelada' WHERE chave = 'caixa170' $q$)) AND teste.nota170() = 'cancelada P1', '4. a gerente cancela a nota');
SELECT teste.conferir(teste.gravou170(teste.age170('administradora em dia', $q$ INSERT INTO public.nfce_inutilizacoes (serie, nnf_ini, nnf_fin, ano, justificativa, status) VALUES (170, 7, 7, 26, 'Número pulado por queda do sistema', 'inutilizada') $q$)), '4. a administradora inutiliza um número');
SELECT teste.conferir(teste.gravou170(teste.age170('servidor', $q$ UPDATE public.tenant_fiscal_config SET razao_social = 'Loja A Ltda' WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001' $q$)), '4. e o servidor preenche a configuração ao guardar o certificado');
DELETE FROM public.nfce_emitidas WHERE chave = 'caixa170';
SELECT teste.conferir(bool_and(teste.gravou170(r)), '4. o caixa que acabou de virar gerente emite já com o token antigo')
  FROM (SELECT teste.age170('caixa que virou gerente', comando) AS r FROM teste.emissao170 ORDER BY passo) x;
ROLLBACK;

-- 5. Gatilhos e exclusão em cascata.
BEGIN;
SELECT teste.pessoas170(); SELECT teste.loja170();
UPDATE public.complementos SET produto_id = 17003 WHERE id = 'd1700000-0000-0000-0000-000000000050';
CREATE OR REPLACE FUNCTION teste.no_site170(p_nome text) RETURNS boolean LANGUAGE sql AS $$
  SELECT d.disponivel FROM public.produto_delivery d JOIN public.products p ON p.id = d.produto_id WHERE p.name = p_nome;
$$;
SELECT teste.conferir(teste.gravou170(teste.age170('gerente em dia', $q$ INSERT INTO public.products (name, price, category) VALUES ('Da gerente 170', 10, 'Pizzas 170') $q$)) AND teste.no_site170('Da gerente 170'),
  '5. o produto que a gerente cria entra sozinho no cardápio online');
SELECT teste.conferir(teste.gravou170(teste.age170('servidor', $q$ INSERT INTO public.products (name, price, category, tenant_id) VALUES ('Da planilha 170', 10, 'Pizzas 170', 'aaaaaaaa-0000-0000-0000-000000000001') $q$)) AND teste.no_site170('Da planilha 170'),
  '5. o que o servidor importa da planilha também');
SELECT teste.conferir(teste.gravou170(teste.age170('gerente em dia', 'UPDATE public.products SET active = false WHERE id = 17001')) AND teste.no_site170('Pizza 170') IS FALSE,
  '5. e o que ela desliga sai do ar');
SELECT teste.conferir(teste.gravou170(teste.age170('gerente em dia', 'DELETE FROM public.products WHERE id IN (17001, 17003)')), '5. a gerente exclui dois produtos');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.itens_fiscal WHERE item_id = 17001) AND NOT EXISTS (SELECT 1 FROM public.produto_delivery WHERE produto_id = 17001)
                  AND NOT EXISTS (SELECT 1 FROM public.produto_grupos WHERE produto_id = 17001) AND NOT EXISTS (SELECT 1 FROM public.grupos_escolha WHERE produto_id = 17001)
                  AND NOT EXISTS (SELECT 1 FROM public.grupo_escolha_itens WHERE grupo_id = 'd1700000-0000-0000-0000-000000000030') AND NOT EXISTS (SELECT 1 FROM public.combos WHERE item_principal_id = 17001)
                  AND NOT EXISTS (SELECT 1 FROM public.combo_produtos WHERE combo_id = 'd1700000-0000-0000-0000-000000000020') AND NOT EXISTS (SELECT 1 FROM public.combo_subprodutos WHERE combo_id = 'd1700000-0000-0000-0000-000000000020')
                  AND EXISTS (SELECT 1 FROM public.complementos WHERE id = 'd1700000-0000-0000-0000-000000000050' AND produto_id IS NULL),
  '5. e tudo o que era deles sai junto, em cascata, com o complemento que só apontava para um deles no lugar');
ROLLBACK;

-- 6. A mensalidade bloqueada, o super-admin e uma regra aberta por engano.
BEGIN;
SELECT teste.pessoas170(); SELECT teste.loja170();
UPDATE public.assinaturas SET status = 'cancelado' WHERE tenant_id = :A;
SELECT teste.conferir(NOT teste.gravou170(teste.age170('gerente em dia', 'UPDATE public.products SET price = 51 WHERE id = 17001')), '6. com a mensalidade bloqueada, a gerente em dia continua sem mudar o preço');
SELECT teste.conferir(teste.gravou170(teste.age170('servidor', 'UPDATE public.products SET price = 51 WHERE id = 17001')), '6. e o servidor continua gravando');
ROLLBACK;
BEGIN;
SELECT teste.pessoas170(); SELECT teste.loja170();
CREATE POLICY teste_aberta170 ON public.nfce_inutilizacoes FOR ALL USING (true) WITH CHECK (true);
SELECT teste.conferir(teste.gravou170(teste.age170('super-admin', $q$ UPDATE public.nfce_inutilizacoes SET x_motivo = 'x' WHERE serie = 170 $q$)), '6. com uma regra que o deixe gravar, a trava não recusa o super-admin');
SELECT teste.conferir(NOT teste.gravou170(teste.age170('administrador desligado', $q$ UPDATE public.nfce_inutilizacoes SET x_motivo = 'x' WHERE serie = 170 $q$)), '6. e nem com uma regra aberta por engano o desligado grava');
ROLLBACK;

-- 7. No mesmo instante, em conexões separadas (dblink): a gerente em dia muda o
-- preço e ainda não terminou; outra gerente muda por cima e espera a vez; nesse
-- meio tempo é rebaixada. Quando chega a vez dela, o banco confere o cadastro
-- como está agora (é o que o VOLATILE das funções garante).
CREATE EXTENSION IF NOT EXISTS dblink WITH SCHEMA teste;
SELECT teste.pessoas170();
UPDATE public.users SET role = 'gerente' WHERE auth_id = teste.login170(14);
INSERT INTO public.products (id, name, price, category, tenant_id) VALUES (17001, 'Pizza 170', 50, 'Pizzas 170', :A);
SELECT set_config('teste.conexao170', format('dbname=%s host=%s port=%s user=postgres', current_database(),
  split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port')), false);
SELECT teste.dblink_connect(c, current_setting('teste.conexao170')), teste.dblink_exec(c, format($q$ BEGIN; SET LOCAL statement_timeout = '15s'; SET LOCAL request.jwt.claims = %L; SET LOCAL ROLE authenticated $q$, teste.token170('gerente', n)::text))
  FROM (VALUES ('gil170', 2), ('rita170', 14)) AS x(c, n);
SELECT teste.conferir(teste.dblink_exec('gil170', 'UPDATE public.products SET price = 60 WHERE id = 17001') = 'UPDATE 1', '7. a gerente em dia muda o preço, e a gravação ainda não terminou');
SELECT teste.dblink_send_query('rita170', 'UPDATE public.products SET price = 0.01 WHERE id = 17001 RETURNING price');
SELECT pg_sleep(0.5);
SELECT teste.conferir(teste.dblink_is_busy('rita170') = 1, '7. a outra, ainda gerente, muda por cima e espera a vez');
UPDATE public.users SET role = 'caixa' WHERE auth_id = teste.login170(14);
SELECT teste.dblink_exec('gil170', 'COMMIT');
SELECT teste.conferir((SELECT count(*) = 0 FROM teste.dblink_get_result('rita170') AS t(preco numeric)), '7. rebaixada enquanto esperava, a mudança dela não pega linha nenhuma');
SELECT count(*) FROM teste.dblink_get_result('rita170') AS t(preco numeric);
SELECT teste.dblink_exec('rita170', 'COMMIT');
SELECT teste.conferir((SELECT price = 60 FROM public.products WHERE id = 17001), '7. e fica o preço que a gerente em dia salvou');
SELECT teste.dblink_disconnect('gil170'), teste.dblink_disconnect('rita170');

-- 8. A consulta de antes, lida do spec, com as pessoas que o bloco 7 gravou, um
-- cargo escrito de outro jeito e uma gerente sem conta.
\set consulta `sh :'raiz'/scripts/cenarios-banco/consulta-do-doc.sh :'raiz'/specs/so-gestao-ativa-muda-cardapio-e-fiscal.md '### A consulta de antes'`
CREATE OR REPLACE FUNCTION teste.consulta170(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v text;
BEGIN
  EXECUTE format($q$ SELECT string_agg(left(situacao, 1) || ' ' || pessoa, ', ' ORDER BY situacao, pessoa) FROM (%s) c WHERE usuario LIKE 'pessoa170-%%' $q$, rtrim(btrim(p_sql, E' \n'), ';')) INTO v;
  RETURN v;
END $$;
BEGIN;
-- A coluna existe no Supabase; o esqueleto de auth.users do banco de teste não a tem.
ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS last_sign_in_at timestamptz;
UPDATE public.users SET role = 'Gerente' WHERE auth_id = teste.login170(6);
UPDATE public.users SET auth_id = NULL WHERE auth_id = teste.login170(2);
UPDATE auth.users SET raw_app_meta_data = '{"gastro_role": "admin"}' WHERE id = teste.login170(11);
SELECT teste.conferir(teste.consulta170(:'consulta') = '1 gerente sem o Cadastro de Produtos, 2 administrador que virou gerente, 3 administrador desligado, 3 caixa desligado, 3 gerente desligado, 4 gerente em dia',
  '8. a consulta do spec aponta quem ficaria sem gravar, e só eles: ' || teste.consulta170(:'consulta'));
ROLLBACK;

-- 9. Aplicar com o restaurante aberto, em conexões separadas. Um relatório de
-- notas demora, e a migration precisa das 17 tabelas só para ela. O cliente que
-- abre o cardápio nessa hora tem de ser atendido antes dos 5 segundos em que o
-- banco desiste do visitante, e a migration larga tudo sem mudar nada.
\set migracao `cat :'raiz'/supabase/migrations/20270331_so_gestao_ativa_muda_cardapio_e_fiscal.sql`
-- Espera o que foi mandado para a outra conexão e devolve o erro, ou "OK".
CREATE OR REPLACE FUNCTION teste.terminar170(p_conexao text) RETURNS text LANGUAGE plpgsql AS $$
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
CREATE OR REPLACE FUNCTION teste.travas170() RETURNS text LANGUAGE sql AS $$
  SELECT count(*) || ' ' || md5(string_agg(oid::text, ',' ORDER BY oid)) FROM pg_policy
   WHERE polname ~ '_so_(gestao_ativa|admin_ativo|quem_emite_ativo)$' AND polrelid IN (SELECT ('public.' || tabela)::regclass FROM teste.tabelas170);
$$;
SELECT teste.travas170() AS travas_de_antes \gset
INSERT INTO public.config_delivery (tenant_id, aberto, horario) VALUES (:A, true, '{}'::jsonb);
INSERT INTO public.produto_delivery (tenant_id, produto_id) VALUES (:A, 17001) ON CONFLICT DO NOTHING;
SELECT teste.dblink_connect(c, current_setting('teste.conexao170')) FROM unnest(ARRAY['relatorio170', 'aplica170', 'cliente170']) AS c;
SELECT teste.dblink_exec('cliente170', $q$ SET statement_timeout = '5s'; SET ROLE anon $q$);
SELECT teste.dblink_exec('relatorio170', 'BEGIN');
SELECT * FROM teste.dblink('relatorio170', 'SELECT count(*)::text FROM public.nfce_emitidas') AS t(notas text);
SELECT teste.dblink_send_query('aplica170', :'migracao');
SELECT pg_sleep(0.2);
SELECT teste.conferir(teste.dblink_is_busy('aplica170') = 1, '9. com um relatório de notas aberto, a migration espera');
SELECT teste.conferir(EXISTS (SELECT 1 FROM teste.dblink('cliente170', $q$ SELECT public.cardapio_publico('loja-a')::text $q$, false) AS t(cardapio text) WHERE cardapio LIKE '%Pizza 170%'),
  '9. e o cliente que abre o cardápio online nessa hora é atendido antes de o banco desistir dele');
SELECT teste.conferir(teste.dblink_is_busy('aplica170') = 0, '9. porque a migration já desistiu, com o relatório ainda aberto');
SELECT teste.dblink_exec('relatorio170', 'COMMIT');
SELECT teste.terminar170('aplica170') AS desfecho \gset
SELECT teste.conferir(:'desfecho' LIKE '%lock timeout%' AND teste.travas170() = :'travas_de_antes', '9. por causa do tempo de espera, e sem mudar nenhuma trava');
SELECT teste.dblink_exec('aplica170', $q$ BEGIN; SET LOCAL lock_timeout = '7s' $q$);
SELECT teste.dblink_send_query('aplica170', :'migracao');
SELECT teste.conferir(teste.terminar170('aplica170') = 'OK' AND (SELECT espera = '7s' FROM teste.dblink('aplica170', $q$ SELECT current_setting('lock_timeout') $q$) AS t(espera text)),
  '9. repetida sem ninguém no caminho, ela passa, e devolve o tempo de espera de antes');
SELECT teste.dblink_exec('aplica170', 'COMMIT');
SELECT teste.conferir(teste.travas170() LIKE '51 %' AND teste.travas170() <> :'travas_de_antes', '9. com as 51 travas criadas de novo');
SELECT teste.dblink_disconnect(c) FROM unnest(ARRAY['relatorio170', 'aplica170', 'cliente170']) AS c;

-- 10. As três funções que conferem por dentro, na mesma corrida do bloco 7: a
-- chamada espera a linha que outra pessoa está gravando, e quem chamou é
-- desligado nesse meio tempo. Sem desligar ninguém, a mesma corrida passa.
CREATE OR REPLACE PROCEDURE teste.corrida170(p_cargo text, p_n integer, p_desliga boolean, p_trava text, p_sql text, INOUT p_desfecho text) LANGUAGE plpgsql AS $$
BEGIN
  PERFORM teste.dblink_exec('dona170', 'BEGIN');
  PERFORM teste.dblink_exec('dona170', p_trava);
  PERFORM teste.dblink_exec('espera170', format('BEGIN; SET LOCAL statement_timeout = %L; SET LOCAL request.jwt.claims = %L; SET LOCAL ROLE authenticated', '15s', teste.token170(p_cargo, p_n)::text));
  PERFORM teste.dblink_send_query('espera170', p_sql);
  PERFORM pg_sleep(0.5);
  p_desfecho := CASE teste.dblink_is_busy('espera170') WHEN 1 THEN 'esperou, ' ELSE 'não esperou, ' END;
  UPDATE public.users SET active = NOT p_desliga WHERE auth_id = teste.login170(p_n);
  COMMIT;
  PERFORM teste.dblink_exec('dona170', 'COMMIT');
  p_desfecho := p_desfecho || teste.terminar170('espera170');
  PERFORM teste.dblink_exec('espera170', 'COMMIT');
  UPDATE public.users SET active = true WHERE auth_id = teste.login170(p_n);
  COMMIT;
END $$;
CREATE TABLE teste.fiscal_de_antes170 AS SELECT * FROM public.tenant_fiscal_config WHERE tenant_id = :A;
DELETE FROM public.tenant_fiscal_config WHERE tenant_id = :A;
INSERT INTO public.tenant_fiscal_config (tenant_id, cnpj, ambiente, serie, proximo_numero, ativo) VALUES (:A, '11222333000181', 2, 170, 77, true);
INSERT INTO public.unidades_medida (id, nome, abreviacao, tipo, tenant_id) VALUES ('d1700000-0000-0000-0000-000000000070', 'Fatia', 'fatia170', 'estoque', :A);
UPDATE public.products SET unidade_estoque = 'fatia170' WHERE id = 17001;
CREATE OR REPLACE FUNCTION teste.depois170() RETURNS text LANGUAGE sql AS $$
  SELECT format('contingência %s, próxima nota %s, unidade %s, no produto %s', f.contingencia_ativa, f.proximo_numero,
           (SELECT count(*) FROM public.unidades_medida WHERE id = 'd1700000-0000-0000-0000-000000000070'),
           (SELECT count(*) FROM public.products WHERE id = 17001 AND unidade_estoque = 'fatia170'))
    FROM public.tenant_fiscal_config f WHERE f.tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001';
$$;
SELECT teste.dblink_connect(c, current_setting('teste.conexao170')) FROM unnest(ARRAY['dona170', 'espera170']) AS c;
\set prende_nota 'UPDATE public.tenant_fiscal_config SET updated_at = updated_at WHERE serie = 170'
\set prende_produto 'UPDATE public.products SET price = price WHERE id = 17001'
\set apaga_unidade 'SELECT public.excluir_unidade_medida(\'d1700000-0000-0000-0000-000000000070\')'
CALL teste.corrida170('caixa', 3, true, :'prende_nota', 'SELECT public.set_contingencia_fiscal(true)', NULL) \gset
SELECT teste.conferir(:'p_desfecho' LIKE 'esperou, %Sem permissão para mudar a contingência fiscal.%', '10. desligada enquanto esperava, a caixa não liga a contingência: ' || replace(:'p_desfecho', 'ERROR', 'recusa'));
CALL teste.corrida170('caixa', 3, true, :'prende_nota', format('SELECT public.proximo_numero_nfce(%L)', :A), NULL) \gset
SELECT teste.conferir(:'p_desfecho' LIKE 'esperou, %Sem permissão para numerar NFC-e.%', '10. nem gasta um número de nota: ' || replace(:'p_desfecho', 'ERROR', 'recusa'));
CALL teste.corrida170('admin', 11, true, :'prende_produto', :'apaga_unidade', NULL) \gset
SELECT teste.conferir(:'p_desfecho' LIKE 'esperou, %não pode excluir unidades de medida%', '10. e quem era da gestão não exclui a unidade: ' || replace(:'p_desfecho', 'ERROR', 'recusa'));
SELECT teste.conferir(teste.depois170() = 'contingência f, próxima nota 77, unidade 1, no produto 1', '10. nada mudou, e a unidade não ficou solta no produto: ' || teste.depois170());
CALL teste.corrida170('caixa', 3, false, :'prende_nota', 'SELECT public.set_contingencia_fiscal(true)', NULL) \gset
SELECT teste.conferir(:'p_desfecho' = 'esperou, OK', '10. a mesma espera, em dia: a contingência liga');
CALL teste.corrida170('caixa', 3, false, :'prende_nota', format('SELECT public.proximo_numero_nfce(%L)', :A), NULL) \gset
SELECT teste.conferir(:'p_desfecho' = 'esperou, OK', '10. o número da nota sai');
CALL teste.corrida170('admin', 11, false, :'prende_produto', :'apaga_unidade', NULL) \gset
SELECT teste.conferir(:'p_desfecho' = 'esperou, OK' AND teste.depois170() = 'contingência t, próxima nota 78, unidade 0, no produto 0', '10. e a unidade sai do cadastro e do produto: ' || teste.depois170());
SELECT teste.dblink_disconnect(c) FROM unnest(ARRAY['dona170', 'espera170']) AS c;
DELETE FROM public.tenant_fiscal_config WHERE tenant_id = :A;
INSERT INTO public.tenant_fiscal_config SELECT * FROM teste.fiscal_de_antes170;
DROP TABLE teste.fiscal_de_antes170;
DROP FUNCTION teste.depois170();
DROP PROCEDURE teste.corrida170(text, integer, boolean, text, text, text);

-- Limpeza: os blocos 7, 9 e 10 gravaram de verdade.
DELETE FROM public.config_delivery WHERE tenant_id = :A;
DELETE FROM public.products WHERE id = 17001;
DELETE FROM public.users WHERE id BETWEEN 17901 AND 17930;
DELETE FROM auth.users WHERE id::text LIKE 'c1709000-%';
DROP FUNCTION teste.terminar170(text), teste.travas170(), teste.consulta170(text), teste.nota170(), teste.podia170(text, text, text), teste.nenhum170(text[], text), teste.rodar170(text), teste.age170(text, text),
  teste.compra_online170(), teste.preco_online170(), teste.como_era170(), teste.loja170(), teste.pessoas170(), teste.renovado170(integer);
DROP VIEW teste.efeitos170;
DROP TABLE teste.antigas170, teste.emissao170, teste.funcoes170, teste.resultado170, teste.casos170, teste.tabelas170, teste.quem170;
DROP FUNCTION teste.token170(text, integer, uuid), teste.login170(integer), teste.gravou170(text), teste.fazer170(text, jsonb, text), teste.tentar170(text, jsonb, text, text);
