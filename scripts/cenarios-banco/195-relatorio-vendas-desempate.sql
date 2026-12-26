-- Cenários da 20270428 (rodada 310, TD078): o Relatório e o retrato do Jarvas
-- desempatam os produtos mais vendidos que têm a mesma receita.
--
-- O DEFEITO: a relatorio_vendas ordenava os mais vendidos só pela receita. Com
-- receitas iguais, a ordem entre os produtos seguia o plano da consulta: mudava de
-- uma leitura para outra, e a lista cortada (os 5 do Painel) podia mostrar um
-- produto numa leitura e outro na seguinte. As formas de pagamento de mesmo total
-- tinham o mesmo problema, e a lista por origem não tinha ordem nenhuma. O retrato
-- do Jarvas já desempatava pelo nome, mas não pela quantidade, e ficaria diferente
-- do Painel.
--
-- A prova é de equivalência, na mesma execução: as funções antigas são recriadas,
-- com o texto das migrations que as criaram (20261223 e 20270221), ao lado das
-- novas, e as duas leem os mesmos dados com o token de cada um e com planos de
-- consulta diferentes.
--
-- O que se confere aqui:
--   1. os planos: a consulta dos mais vendidos tem planos diferentes nas leituras
--      (agregação por hash, por ordenação, pelo índice, e com as linhas gravadas em
--      outra ordem);
--   2. a função nova dá sempre a mesma resposta, em todas as leituras, e a ordem é
--      a do desempate: receita, quantidade, nome e código do produto; as formas de
--      pagamento pelo total e pelo id; a origem pelo total e pelo nome;
--   3. a lista cortada é o começo da lista inteira;
--   4. a função antiga, nas mesmas leituras, não dá a ordem do desempate (o defeito);
--   5. o resto é igual ao da antiga: os mesmos números, os mesmos produtos, para
--      cada token, em cada plano;
--   6. quem vê e quem é recusado não muda: a outra loja não aparece, o garçom e a
--      loja com a mensalidade vencida não leem nada, o visitante não chama, e o
--      retrato recusa sem loja e com a mensalidade vencida;
--   7. o retrato do Jarvas, com o mesmo desempate do Painel;
--   8. o catálogo: a 20270428 por cima das funções antigas (como vai ser em
--      produção) muda só o corpo; a assinatura, o tipo de retorno, SECURITY
--      INVOKER, o search_path, a volatilidade, o dono e a permissão ficam; e o
--      vigia aceita.
-- A 20270428 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set X '''d1950000-0000-0000-0000-000000000195'''
\set relatorio_antigo `cat :raiz/supabase/migrations/20261223_relatorio_vendas_sem_canceladas_e_por_hora.sql`
\set retrato_antigo `cat :raiz/supabase/migrations/20270221_jarvas_retrato_do_negocio.sql`

-- O CREATE de uma função tirado do texto de uma migration, do cabeçalho ao $$;.
CREATE OR REPLACE FUNCTION teste.definicao195(p_texto text, p_nome text) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $fn$
DECLARE
  v_resto text := substr(p_texto, strpos(p_texto, 'CREATE OR REPLACE FUNCTION public.' || p_nome || '('));
BEGIN
  IF strpos(p_texto, 'CREATE OR REPLACE FUNCTION public.' || p_nome || '(') = 0 OR strpos(v_resto, E'\n$$;') = 0 THEN
    RAISE EXCEPTION 'FALHOU: a definição de % não foi achada no texto', p_nome;
  END IF;
  RETURN substr(v_resto, 1, strpos(v_resto, E'\n$$;') + 3);
END $fn$;

-- As duas funções antigas, ao lado das novas, no esquema de teste.
CREATE OR REPLACE FUNCTION teste.antigas195(p_relatorio text, p_retrato text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE replace(teste.definicao195(p_relatorio, 'relatorio_vendas'),
                  'CREATE OR REPLACE FUNCTION public.relatorio_vendas(', 'CREATE OR REPLACE FUNCTION teste.relatorio_vendas_antiga195(');
  EXECUTE replace(teste.definicao195(p_retrato, 'jarvas_retrato_do_negocio'),
                  'CREATE OR REPLACE FUNCTION public.jarvas_retrato_do_negocio(', 'CREATE OR REPLACE FUNCTION teste.jarvas_retrato_antigo195(');
  GRANT EXECUTE ON FUNCTION teste.relatorio_vendas_antiga195(timestamptz, timestamptz, integer, text),
                            teste.jarvas_retrato_antigo195(timestamptz, integer, integer) TO authenticated;
END $$;

-- As duas funções antigas de volta no lugar das novas, como estão no banco de
-- produção antes da 20270428.
CREATE OR REPLACE FUNCTION teste.repoe_antigas195(p_relatorio text, p_retrato text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE teste.definicao195(p_relatorio, 'relatorio_vendas');
  EXECUTE teste.definicao195(p_retrato, 'jarvas_retrato_do_negocio');
END $$;

-- O que o catálogo diz das duas funções: tudo menos o corpo, e o corpo à parte.
CREATE OR REPLACE FUNCTION teste.catalogo195()
RETURNS TABLE (funcao text, atributos text, corpo text) LANGUAGE sql STABLE AS $$
  SELECT p.oid::regprocedure::text,
         concat_ws(' | ', pg_get_function_arguments(p.oid), pg_get_function_result(p.oid), l.lanname,
                   CASE WHEN p.prosecdef THEN 'SECURITY DEFINER' ELSE 'SECURITY INVOKER' END,
                   p.provolatile, p.proparallel, p.proisstrict, p.proleakproof, p.procost, p.prorows,
                   coalesce(p.proconfig::text, 'sem SET'), coalesce(p.proacl::text, 'acl padrão'), pg_get_userbyid(p.proowner)),
         p.prosrc
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    JOIN pg_language l ON l.oid = p.prolang
   WHERE n.nspname = 'public' AND p.proname IN ('relatorio_vendas', 'jarvas_retrato_do_negocio');
$$;

-- As configurações de cada plano, só nesta transação.
CREATE OR REPLACE FUNCTION teste.plano195(p_plano text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  g text;
BEGIN
  FOREACH g IN ARRAY ARRAY['enable_hashagg', 'enable_hashjoin', 'enable_mergejoin', 'enable_nestloop', 'enable_seqscan',
                           'enable_bitmapscan', 'enable_indexscan', 'enable_sort'] LOOP
    PERFORM set_config(g, 'on', true);
  END LOOP;
  IF p_plano LIKE '%por hash%' THEN
    PERFORM set_config('enable_sort', 'off', true);
  ELSIF p_plano LIKE '%por ordenação%' THEN
    PERFORM set_config('enable_hashagg', 'off', true);
    PERFORM set_config('enable_hashjoin', 'off', true);
    PERFORM set_config('enable_indexscan', 'off', true);
    PERFORM set_config('enable_bitmapscan', 'off', true);
  ELSIF p_plano LIKE '%pelo índice%' THEN
    PERFORM set_config('enable_seqscan', 'off', true);
    PERFORM set_config('enable_bitmapscan', 'off', true);
    PERFORM set_config('enable_hashagg', 'off', true);
    PERFORM set_config('enable_hashjoin', 'off', true);
    PERFORM set_config('enable_mergejoin', 'off', true);
  END IF;
END $$;

-- Uma leitura com o token de quem está no cenário: o resultado, ou "recusada
-- SQLSTATE mensagem". 1 a 3: gerente, caixa e garçom da loja X; 4: admin da loja Y;
-- 5: gerente da loja Z, com a mensalidade vencida; 6: gerente sem loja no token;
-- 7: visitante.
CREATE OR REPLACE FUNCTION teste.le195(p_n integer, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_valor text;
  p record;
BEGIN
  SELECT * INTO p FROM (VALUES
    (1, 'gerente', 'd1950000-0000-0000-0000-000000000195', 'authenticated'),
    (2, 'caixa',   'd1950000-0000-0000-0000-000000000195', 'authenticated'),
    (3, 'garcom',  'd1950000-0000-0000-0000-000000000195', 'authenticated'),
    (4, 'admin',   'e1950000-0000-0000-0000-000000000195', 'authenticated'),
    (5, 'gerente', 'f1950000-0000-0000-0000-000000000195', 'authenticated'),
    (6, 'gerente', NULL,                                   'authenticated'),
    (7, NULL,      NULL,                                   'anon')) AS x(n, papel, loja, banco)
   WHERE x.n = p_n;
  IF p.banco = 'anon' THEN
    PERFORM set_config('request.jwt.claims', '{"role": "anon"}', true);
  ELSE
    PERFORM set_config('request.jwt.claims', json_build_object(
      'sub', 'c1950000-0000-0000-0000-' || lpad(p_n::text, 12, '0'), 'role', 'authenticated',
      'app_metadata', json_build_object('gastro_role', p.papel, 'tenant_id', p.loja))::text, true);
  END IF;
  EXECUTE format('SET LOCAL ROLE %I', p.banco);
  BEGIN
    EXECUTE p_sql INTO v_valor;
  EXCEPTION WHEN others THEN
    v_valor := 'recusada ' || SQLSTATE || ' ' || SQLERRM;
  END;
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN v_valor;
END $$;

-- O plano da consulta dos mais vendidos (a mesma da função), como o gerente da loja X.
CREATE OR REPLACE FUNCTION teste.plano_dos_mais_vendidos195() RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_linha text;
  v_plano text := '';
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', 'c1950000-0000-0000-0000-000000000001', 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', 'gerente', 'tenant_id', 'd1950000-0000-0000-0000-000000000195'))::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  FOR v_linha IN EXECUTE $q$
    EXPLAIN (COSTS OFF)
    WITH v AS (SELECT id, total, at, origem FROM public.vendas
                WHERE at >= '2097-03-15 00:00-03' AND at < '2097-03-16 00:00-03' AND NOT cancelada)
    SELECT vi.product_id AS produto_id, vi.nome AS nome, sum(vi.qtd) AS unidades, round(sum(vi.preco * vi.qtd), 2) AS receita
      FROM public.venda_itens vi JOIN v ON v.id = vi.venda_id
     WHERE vi.cancelado = false
     GROUP BY vi.product_id, vi.nome
     ORDER BY receita DESC
     LIMIT 20 $q$ LOOP
    v_plano := v_plano || v_linha || E'\n';
  END LOOP;
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN v_plano;
END $$;

-- A resposta sem a ordem das listas, para comparar o conteúdo.
CREATE OR REPLACE FUNCTION teste.sem_ordem195(p jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF jsonb_typeof(p) = 'object' THEN
    RETURN (SELECT coalesce(jsonb_object_agg(k, teste.sem_ordem195(v)), '{}'::jsonb) FROM jsonb_each(p) AS x(k, v));
  ELSIF jsonb_typeof(p) = 'array' THEN
    RETURN (SELECT coalesce(jsonb_agg(e ORDER BY e::text), '[]'::jsonb) FROM (SELECT teste.sem_ordem195(x) AS e FROM jsonb_array_elements(p) AS x) AS y);
  END IF;
  RETURN p;
END $$;

-- Uma lista da resposta, em texto, na ordem em que veio: os produtos por código e
-- nome, as formas de pagamento e as origens pelo nome.
CREATE OR REPLACE FUNCTION teste.ordem195(p jsonb) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(string_agg(CASE WHEN e ? 'nome' THEN coalesce(e ->> 'produto_id', 'sem código') || ' ' || (e ->> 'nome')
                                  WHEN e ? 'metodo' THEN e ->> 'metodo'
                                  ELSE e ->> 'origem' END, ', ' ORDER BY i), '')
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p) = 'array' THEN p ELSE '[]'::jsonb END) WITH ORDINALITY AS x(e, i);
$$;

-- As receitas de uma lista de produtos, em ordem, para comparar o corte sem a ordem dos empatados.
CREATE OR REPLACE FUNCTION teste.receitas195(p jsonb) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(string_agg(r, ', ' ORDER BY r::numeric DESC), '')
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p) = 'array' THEN p ELSE '[]'::jsonb END) AS x(e), LATERAL (SELECT e ->> 'receita') AS y(r);
$$;
GRANT EXECUTE ON FUNCTION teste.sem_ordem195(jsonb), teste.ordem195(jsonb), teste.receitas195(jsonb) TO anon, authenticated;

-- Os dados: lojas X e Y em dia, loja Z com a mensalidade vencida. Na loja X, no
-- dia 15/03/2097: cinco produtos empatados em R$ 60,00, quatro deles também em 6
-- unidades, três com o mesmo nome (dois códigos e um item sem produto), com os
-- códigos na ordem contrária à do desempate; Pix, crédito e débito empatados em
-- R$ 100,00; salão e delivery empatados em R$ 220,00; uma venda cancelada e um
-- item cancelado, que ficam de fora.
CREATE OR REPLACE FUNCTION teste.dados195() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.tenants (id, nome, slug, plano_codigo) VALUES
    ('d1950000-0000-0000-0000-000000000195', 'Loja X 195', 'loja-x-195', 'avancado'),
    ('e1950000-0000-0000-0000-000000000195', 'Loja Y 195', 'loja-y-195', 'avancado'),
    ('f1950000-0000-0000-0000-000000000195', 'Loja Z 195', 'loja-z-195', 'avancado');
  INSERT INTO public.assinaturas (tenant_id, valor_mensal, data_inicio, data_vencimento, status, carencia_dias)
  VALUES ('f1950000-0000-0000-0000-000000000195', 99, current_date - 90, current_date - 40, 'bloqueado', 3);

  INSERT INTO auth.users (id, email)
  SELECT ('c1950000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'pessoa' || n || '.195@loja.test' FROM generate_series(1, 6) n;
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id)
  SELECT 19500 + p.n, p.nome, p.usuario, p.cargo, true, p.loja::uuid, ('c1950000-0000-0000-0000-' || lpad(p.n::text, 12, '0'))::uuid
    FROM (VALUES
      (1, 'Gil Gerente 195', 'gil195', 'gerente', 'd1950000-0000-0000-0000-000000000195'),
      (2, 'Carla do Caixa 195', 'carla195', 'caixa', 'd1950000-0000-0000-0000-000000000195'),
      (3, 'Téo Garçom 195', 'teo195', 'garcom', 'd1950000-0000-0000-0000-000000000195'),
      (4, 'Beto Administrador 195', 'beto195', 'admin', 'e1950000-0000-0000-0000-000000000195'),
      (5, 'Cida Gerente 195', 'cida195', 'gerente', 'f1950000-0000-0000-0000-000000000195')) AS p(n, nome, usuario, cargo, loja);

  INSERT INTO public.products (id, name, price, category, tenant_id) VALUES
    (19501, 'Abacaxi 195', 20, 'Teste 195', 'd1950000-0000-0000-0000-000000000195'),
    (19502, 'Coxinha 195', 10, 'Teste 195', 'd1950000-0000-0000-0000-000000000195'),
    (19503, 'Coxinha 195', 10, 'Teste 195', 'd1950000-0000-0000-0000-000000000195'),
    (19504, 'Batata 195', 10, 'Teste 195', 'd1950000-0000-0000-0000-000000000195'),
    (19505, 'Suco 195', 10, 'Teste 195', 'd1950000-0000-0000-0000-000000000195'),
    (19506, 'Pastel 195', 5, 'Teste 195', 'd1950000-0000-0000-0000-000000000195'),
    (19511, 'Batata 195', 10, 'Teste 195', 'e1950000-0000-0000-0000-000000000195'),
    (19521, 'Batata 195', 10, 'Teste 195', 'f1950000-0000-0000-0000-000000000195');

  INSERT INTO public.vendas (id, total, subtotal, at, origem, cancelada, tenant_id) VALUES
    ('v195-x1', 100, 100, '2097-03-15 12:00-03', 'pdv', false, 'd1950000-0000-0000-0000-000000000195'),
    ('v195-x2', 120, 120, '2097-03-15 12:10-03', 'pdv', false, 'd1950000-0000-0000-0000-000000000195'),
    ('v195-x3', 120, 120, '2097-03-15 12:20-03', 'delivery', false, 'd1950000-0000-0000-0000-000000000195'),
    ('v195-x4', 100, 100, '2097-03-15 12:30-03', 'delivery', false, 'd1950000-0000-0000-0000-000000000195'),
    ('v195-x5', 200, 200, '2097-03-15 12:40-03', 'pdv', true, 'd1950000-0000-0000-0000-000000000195'),
    ('v195-y1', 999, 999, '2097-03-15 12:00-03', 'pdv', false, 'e1950000-0000-0000-0000-000000000195'),
    ('v195-z1', 50, 50, '2097-03-15 12:00-03', 'pdv', false, 'f1950000-0000-0000-0000-000000000195');
  INSERT INTO public.venda_itens (id, venda_id, product_id, nome, preco, qtd, cancelado, tenant_id) VALUES
    ('19500000-0000-0000-0000-000000000001', 'v195-x1', 19505, 'Suco 195', 10, 10, false, 'd1950000-0000-0000-0000-000000000195'),
    ('19500000-0000-0000-0000-000000000002', 'v195-x2', 19501, 'Abacaxi 195', 20, 3, false, 'd1950000-0000-0000-0000-000000000195'),
    ('19500000-0000-0000-0000-000000000003', 'v195-x2', 19504, 'Batata 195', 10, 6, false, 'd1950000-0000-0000-0000-000000000195'),
    ('19500000-0000-0000-0000-000000000004', 'v195-x2', 19504, 'Batata 195', 10, 2, true, 'd1950000-0000-0000-0000-000000000195'),
    ('19500000-0000-0000-0000-000000000005', 'v195-x3', 19502, 'Coxinha 195', 10, 6, false, 'd1950000-0000-0000-0000-000000000195'),
    ('19500000-0000-0000-0000-000000000006', 'v195-x3', 19503, 'Coxinha 195', 10, 6, false, 'd1950000-0000-0000-0000-000000000195'),
    ('19500000-0000-0000-0000-000000000007', 'v195-x4', NULL, 'Coxinha 195', 10, 6, false, 'd1950000-0000-0000-0000-000000000195'),
    ('19500000-0000-0000-0000-000000000008', 'v195-x4', 19506, 'Pastel 195', 5, 8, false, 'd1950000-0000-0000-0000-000000000195'),
    ('19500000-0000-0000-0000-000000000009', 'v195-x5', 19501, 'Abacaxi 195', 20, 10, false, 'd1950000-0000-0000-0000-000000000195'),
    ('19500000-0000-0000-0000-000000000011', 'v195-y1', 19511, 'Batata 195', 10, 99.9, false, 'e1950000-0000-0000-0000-000000000195'),
    ('19500000-0000-0000-0000-000000000021', 'v195-z1', 19521, 'Batata 195', 10, 5, false, 'f1950000-0000-0000-0000-000000000195');
  INSERT INTO public.venda_pagamentos (id, venda_id, metodo, valor, tenant_id) VALUES
    ('19500001-0000-0000-0000-000000000001', 'v195-x1', 'dinheiro', 100, 'd1950000-0000-0000-0000-000000000195'),
    ('19500001-0000-0000-0000-000000000002', 'v195-x2', 'pix', 100, 'd1950000-0000-0000-0000-000000000195'),
    ('19500001-0000-0000-0000-000000000003', 'v195-x2', 'credito', 20, 'd1950000-0000-0000-0000-000000000195'),
    ('19500001-0000-0000-0000-000000000004', 'v195-x3', 'credito', 80, 'd1950000-0000-0000-0000-000000000195'),
    ('19500001-0000-0000-0000-000000000005', 'v195-x3', 'debito', 40, 'd1950000-0000-0000-0000-000000000195'),
    ('19500001-0000-0000-0000-000000000006', 'v195-x4', 'debito', 60, 'd1950000-0000-0000-0000-000000000195'),
    ('19500001-0000-0000-0000-000000000007', 'v195-x4', 'dinheiro', 40, 'd1950000-0000-0000-0000-000000000195'),
    ('19500001-0000-0000-0000-000000000008', 'v195-x5', 'pix', 200, 'd1950000-0000-0000-0000-000000000195'),
    ('19500001-0000-0000-0000-000000000011', 'v195-y1', 'pix', 999, 'e1950000-0000-0000-0000-000000000195'),
    ('19500001-0000-0000-0000-000000000021', 'v195-z1', 'pix', 50, 'f1950000-0000-0000-0000-000000000195');
$$;

-- As leituras de um plano: Relatório e retrato, novos e antigos, lista inteira e
-- cortada, com o token de cada um.
CREATE OR REPLACE FUNCTION teste.leituras195(p_plano text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  n integer;
  r record;
  v_total integer := 0;
BEGIN
  PERFORM teste.plano195(p_plano);
  INSERT INTO planos195 (plano, texto) VALUES (p_plano, teste.plano_dos_mais_vendidos195());
  FOR n IN 1..7 LOOP
    FOR r IN SELECT * FROM (VALUES
      ('relatorio', 'nova',    20, 'SELECT public.relatorio_vendas(''2097-03-15 00:00-03'', ''2097-03-16 00:00-03'', 20, ''America/Sao_Paulo'')::text'),
      ('relatorio', 'nova',     3, 'SELECT public.relatorio_vendas(''2097-03-15 00:00-03'', ''2097-03-16 00:00-03'', 3, ''America/Sao_Paulo'')::text'),
      ('relatorio', 'antiga',  20, 'SELECT teste.relatorio_vendas_antiga195(''2097-03-15 00:00-03'', ''2097-03-16 00:00-03'', 20, ''America/Sao_Paulo'')::text'),
      ('relatorio', 'antiga',   3, 'SELECT teste.relatorio_vendas_antiga195(''2097-03-15 00:00-03'', ''2097-03-16 00:00-03'', 3, ''America/Sao_Paulo'')::text'),
      ('retrato',   'nova',    50, 'SELECT public.jarvas_retrato_do_negocio(''2097-03-15 18:00-03'', 50)::text'),
      ('retrato',   'nova',     3, 'SELECT public.jarvas_retrato_do_negocio(''2097-03-15 18:00-03'', 3)::text'),
      ('retrato',   'antiga',  50, 'SELECT teste.jarvas_retrato_antigo195(''2097-03-15 18:00-03'', 50)::text'),
      ('retrato',   'antiga',   3, 'SELECT teste.jarvas_retrato_antigo195(''2097-03-15 18:00-03'', 3)::text')
    ) AS x(funcao, versao, limite, consulta) LOOP
      INSERT INTO leituras195 (plano, n, funcao, versao, limite, resultado)
      VALUES (p_plano, n, r.funcao, r.versao, r.limite, teste.le195(n, r.consulta));
      v_total := v_total + 1;
    END LOOP;
  END LOOP;
  RETURN v_total;
END $$;

-- Uma leitura guardada, como jsonb (a recusa vira uma string).
CREATE OR REPLACE FUNCTION teste.l195(p_plano text, p_n integer, p_funcao text, p_versao text, p_limite integer) RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
BEGIN
  RETURN (SELECT CASE WHEN l.resultado LIKE '{%' THEN l.resultado::jsonb ELSE to_jsonb(l.resultado) END
            FROM leituras195 l
           WHERE l.plano = p_plano AND l.n = p_n AND l.funcao = p_funcao AND l.versao = p_versao AND l.limite = p_limite);
END $$;
-- Uma lista da leitura: a do Relatório, ou a de hoje no retrato.
CREATE OR REPLACE FUNCTION teste.lista195(p jsonb, p_funcao text, p_lista text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_funcao = 'relatorio' THEN p -> p_lista ELSE p -> 'periodos' -> 'hoje' -> p_lista END;
$$;

BEGIN;
-- Cada leitura planeja de novo com as configurações do momento (o retrato é
-- plpgsql e guardaria o plano da primeira).
SET LOCAL plan_cache_mode = force_custom_plan;
-- Os planos forçados ganham custo enorme de propósito, e acima de um custo o
-- Postgres compila a consulta (JIT), o que só deixaria o cenário lento.
SET LOCAL jit = off;
CREATE TEMP TABLE planos195 (plano text, texto text) ON COMMIT DROP;
CREATE TEMP TABLE leituras195 (plano text, n integer, funcao text, versao text, limite integer, resultado text) ON COMMIT DROP;
CREATE TEMP TABLE catalogo_montado195 ON COMMIT DROP AS SELECT * FROM teste.catalogo195();
SELECT teste.dados195();
SELECT teste.antigas195(:'relatorio_antigo', :'retrato_antigo');

-- As leituras: três planos, e os mesmos dois de novo com as linhas regravadas em
-- outra ordem (cada UPDATE põe a linha nova no fim da tabela).
SELECT teste.conferir(teste.leituras195('padrão') = 56, '195.0 leituras com o plano padrão');
SELECT teste.conferir(teste.leituras195('por hash') = 56, '195.0 leituras com agregação por hash');
SELECT teste.conferir(teste.leituras195('por ordenação') = 56, '195.0 leituras com agregação por ordenação, sem hash');
CREATE INDEX itens_produto_nome195 ON public.venda_itens (product_id, nome);
SELECT teste.conferir(teste.leituras195('pelo índice') = 56, '195.0 leituras com um índice novo e sem leitura sequencial');
DROP INDEX public.itens_produto_nome195;
UPDATE public.venda_itens SET qtd = qtd WHERE id = '19500000-0000-0000-0000-000000000008';
UPDATE public.venda_itens SET qtd = qtd WHERE id = '19500000-0000-0000-0000-000000000007';
UPDATE public.venda_itens SET qtd = qtd WHERE id = '19500000-0000-0000-0000-000000000006';
UPDATE public.venda_itens SET qtd = qtd WHERE id = '19500000-0000-0000-0000-000000000005';
UPDATE public.venda_itens SET qtd = qtd WHERE id = '19500000-0000-0000-0000-000000000003';
UPDATE public.venda_itens SET qtd = qtd WHERE id = '19500000-0000-0000-0000-000000000002';
UPDATE public.venda_itens SET qtd = qtd WHERE id = '19500000-0000-0000-0000-000000000001';
UPDATE public.venda_pagamentos SET valor = valor WHERE venda_id IN ('v195-x4', 'v195-x3');
SELECT teste.conferir(teste.leituras195('regravadas por hash') = 56, '195.0 leituras com as linhas regravadas em outra ordem, por hash');
SELECT teste.conferir(teste.leituras195('regravadas por ordenação') = 56, '195.0 leituras com as linhas regravadas em outra ordem, por ordenação');
SELECT teste.plano195('padrão');

-- 1. Os planos são diferentes de verdade.
SELECT teste.conferir((SELECT texto FROM planos195 WHERE plano = 'por hash') ~ 'HashAggregate'
                      AND (SELECT texto FROM planos195 WHERE plano = 'por ordenação') ~ 'GroupAggregate'
                      AND (SELECT texto FROM planos195 WHERE plano = 'por ordenação') !~ '(Hash|Index)'
                      AND (SELECT texto FROM planos195 WHERE plano = 'pelo índice') ~ 'GroupAggregate'
                      AND (SELECT texto FROM planos195 WHERE plano = 'pelo índice') ~ 'Index (Only )?Scan using \w+ on venda_itens',
  '195.1 a consulta dos mais vendidos tem três planos diferentes: agregação por hash, por ordenação e pelo índice');

-- 2. A função nova: sempre a mesma resposta, na ordem do desempate.
SELECT teste.conferir((SELECT bool_and(c = 1) FROM (SELECT count(DISTINCT resultado) AS c FROM leituras195
                                                     WHERE versao = 'nova' GROUP BY n, funcao, limite) x),
  '195.2 a função nova dá a mesma resposta, letra por letra, nas seis leituras, para cada token e cada corte');
SELECT teste.conferir((SELECT bool_and(teste.ordem195(teste.lista195(teste.l195(plano, n, funcao, 'nova', limite), funcao, 'top_produtos'))
                                       = '19505 Suco 195, 19504 Batata 195, 19502 Coxinha 195, 19503 Coxinha 195, sem código Coxinha 195, 19501 Abacaxi 195, 19506 Pastel 195')
                         FROM leituras195 WHERE versao = 'nova' AND n IN (1, 2) AND limite IN (20, 50)
                           AND NOT (funcao = 'retrato' AND n = 2)),
  '195.2 os mais vendidos: receita, depois quantidade (Batata, 6, antes de Abacaxi, 3), depois o nome e, no fim, o código, com o item sem produto por último');
SELECT teste.conferir((SELECT bool_and(teste.ordem195(teste.lista195(teste.l195(plano, n, funcao, 'nova', limite), funcao, 'por_metodo')) = 'dinheiro, credito, debito, pix'
                                       AND teste.ordem195(teste.lista195(teste.l195(plano, n, funcao, 'nova', limite), funcao, 'por_origem')) = 'delivery, pdv')
                         FROM leituras195 WHERE versao = 'nova' AND n = 1),
  '195.2 as formas de pagamento empatadas em R$ 100,00 pelo id, e o salão e o delivery empatados pelo nome');

-- 3. O corte é o começo da lista inteira.
SELECT teste.conferir((SELECT bool_and(teste.ordem195(teste.lista195(teste.l195(plano, n, funcao, 'nova', limite), funcao, 'top_produtos'))
                                       = '19505 Suco 195, 19504 Batata 195, 19502 Coxinha 195')
                         FROM leituras195 WHERE versao = 'nova' AND n = 1 AND limite = 3),
  '195.3 a lista cortada em três é o começo da lista inteira, no Relatório e no retrato, em todas as leituras');

-- 4. A função antiga, nas mesmas leituras: o defeito.
SELECT teste.conferir(EXISTS (SELECT 1 FROM leituras195 WHERE versao = 'antiga' AND funcao = 'relatorio' AND n = 1 AND limite = 20
                                 AND teste.ordem195(teste.l195(plano, n, funcao, versao, limite) -> 'top_produtos')
                                     <> '19505 Suco 195, 19504 Batata 195, 19502 Coxinha 195, 19503 Coxinha 195, sem código Coxinha 195, 19501 Abacaxi 195, 19506 Pastel 195'),
  '195.4 o Relatório antigo põe os empatados em outra ordem em alguma das leituras (o defeito)');
SELECT teste.conferir(EXISTS (SELECT 1 FROM leituras195 a
                                 JOIN leituras195 c ON c.plano = a.plano AND c.n = a.n AND c.funcao = a.funcao AND c.versao = a.versao AND c.limite = 3
                                WHERE a.versao = 'antiga' AND a.funcao = 'relatorio' AND a.n = 1 AND a.limite = 20
                                  AND teste.ordem195(teste.l195(a.plano, 1, 'relatorio', 'antiga', 3) -> 'top_produtos')
                                      <> (SELECT string_agg(s, ', ' ORDER BY i) FROM unnest(string_to_array(teste.ordem195(teste.l195(a.plano, 1, 'relatorio', 'antiga', 20) -> 'top_produtos'), ', ')) WITH ORDINALITY AS u(s, i) WHERE i <= 3))
                        OR (SELECT count(DISTINCT teste.ordem195(teste.l195(plano, 1, 'relatorio', 'antiga', 20) -> 'top_produtos')
                                              || ' | ' || teste.ordem195(teste.l195(plano, 1, 'relatorio', 'antiga', 20) -> 'por_origem'))
                              FROM leituras195 WHERE versao = 'antiga') > 1,
  '195.4 e a resposta antiga muda de uma leitura para outra, ou a lista cortada não é o começo da inteira');
SELECT teste.conferir((SELECT count(DISTINCT teste.ordem195(teste.l195(plano, 1, 'relatorio', 'antiga', 20) -> 'por_origem')) FROM leituras195 WHERE versao = 'antiga') > 1,
  '195.4 a origem, sem ordem nenhuma no Relatório antigo, muda de ordem com o plano');

-- 5. O resto é igual ao da antiga, token a token, plano a plano. O visitante fica
-- de fora: a cópia antiga não tem a permissão de verdade, que o 195.6 e o 195.8
-- conferem nas funções do banco.
SELECT teste.conferir(NOT EXISTS (
  SELECT 1 FROM leituras195 n JOIN leituras195 a USING (plano, n, funcao, limite)
   WHERE n.versao = 'nova' AND a.versao = 'antiga' AND n.n <> 7 AND (n.limite IN (20, 50) OR n.resultado NOT LIKE '{%')
     AND teste.sem_ordem195(teste.l195(plano, n, funcao, 'nova', limite)) IS DISTINCT FROM teste.sem_ordem195(teste.l195(plano, n, funcao, 'antiga', limite))),
  '195.5 com a lista inteira, a resposta nova tem o mesmo conteúdo da antiga, em cada leitura e para cada token, e as recusas são as mesmas');
SELECT teste.conferir(NOT EXISTS (
  SELECT 1 FROM leituras195 n JOIN leituras195 a USING (plano, n, funcao, limite)
   WHERE n.versao = 'nova' AND a.versao = 'antiga' AND n.limite = 3 AND n.resultado LIKE '{%'
     AND (CASE WHEN funcao = 'relatorio'
               THEN teste.sem_ordem195(teste.l195(plano, n, funcao, 'nova', 3) - 'top_produtos') IS DISTINCT FROM teste.sem_ordem195(teste.l195(plano, n, funcao, 'antiga', 3) - 'top_produtos')
               ELSE teste.sem_ordem195(teste.l195(plano, n, funcao, 'nova', 3) #- '{periodos}') IS DISTINCT FROM teste.sem_ordem195(teste.l195(plano, n, funcao, 'antiga', 3) #- '{periodos}')
          END
          OR teste.receitas195(teste.lista195(teste.l195(plano, n, funcao, 'nova', 3), funcao, 'top_produtos'))
             IS DISTINCT FROM teste.receitas195(teste.lista195(teste.l195(plano, n, funcao, 'antiga', 3), funcao, 'top_produtos')))),
  '195.5 com a lista cortada, só muda quais empatados entram no corte: o resto da resposta e as receitas da lista são os mesmos');
SELECT teste.conferir((SELECT (r ->> 'faturamento')::numeric = 440 AND (r ->> 'numero_vendas')::int = 4
                              AND teste.receitas195(r -> 'top_produtos') = '100.00, 60.00, 60.00, 60.00, 60.00, 60.00, 40.00'
                         FROM teste.l195('padrão', 1, 'relatorio', 'nova', 20) r),
  '195.5 os números de sempre: R$ 440,00 em 4 vendas, sem a venda cancelada nem o item cancelado');

-- 6. Quem vê e quem é recusado.
SELECT teste.conferir((SELECT bool_and(teste.l195(plano, 2, 'relatorio', 'nova', limite) = teste.l195(plano, 1, 'relatorio', 'nova', limite))
                         FROM leituras195 WHERE n = 2 AND funcao = 'relatorio' AND versao = 'nova'),
  '195.6 o caixa da loja X lê o mesmo Relatório do gerente, como antes');
SELECT teste.conferir((SELECT bool_and(teste.ordem195(teste.l195(plano, 4, 'relatorio', 'nova', limite) -> 'top_produtos') = '19511 Batata 195'
                                       AND (teste.l195(plano, 4, 'relatorio', 'nova', limite) ->> 'faturamento')::numeric = 999)
                         FROM leituras195 WHERE n = 4 AND funcao = 'relatorio' AND versao = 'nova'),
  '195.6 o admin da loja Y lê só a loja Y; nada da loja X aparece');
SELECT teste.conferir((SELECT bool_and((teste.l195(plano, n, 'relatorio', 'nova', limite) ->> 'faturamento')::numeric = 0
                                       AND teste.l195(plano, n, 'relatorio', 'nova', limite) -> 'top_produtos' = '[]'
                                       AND teste.l195(plano, n, 'relatorio', 'nova', limite) -> 'por_metodo' = '[]')
                         FROM leituras195 WHERE n IN (3, 5, 6) AND funcao = 'relatorio' AND versao = 'nova'),
  '195.6 o garçom, a loja com a mensalidade vencida e o token sem loja não leem nenhuma venda no Relatório');
SELECT teste.conferir((SELECT bool_and(resultado LIKE 'recusada 42501 permission denied for function relatorio_vendas%')
                         FROM leituras195 WHERE n = 7 AND funcao = 'relatorio' AND versao = 'nova')
                      AND (SELECT bool_and(resultado LIKE 'recusada 42501 permission denied for function jarvas_retrato_do_negocio%')
                             FROM leituras195 WHERE n = 7 AND funcao = 'retrato' AND versao = 'nova'),
  '195.6 o visitante não chama nenhuma das duas');
SELECT teste.conferir((SELECT bool_and(resultado LIKE 'recusada 42501 O estabelecimento está bloqueado pela mensalidade%')
                         FROM leituras195 WHERE n = 5 AND funcao = 'retrato')
                      AND (SELECT bool_and(resultado LIKE 'recusada 42501 O retrato do negócio só sai dentro de um estabelecimento%')
                             FROM leituras195 WHERE n = 6 AND funcao = 'retrato'),
  '195.6 o retrato, novo e antigo, recusa a loja com a mensalidade vencida e o token sem loja');
SELECT teste.conferir((SELECT bool_and(teste.l195(plano, n, 'retrato', 'nova', limite) -> 'periodos' = '{"sem_permissao": true}')
                         FROM leituras195 WHERE n IN (2, 3) AND funcao = 'retrato' AND versao = 'nova'),
  '195.6 no retrato, o caixa e o garçom, sem a permissão de Relatórios, recebem as vendas marcadas sem permissão');

-- 7. O retrato do Jarvas, com o mesmo desempate do Painel (o 195.2 e o 195.3 já
-- cobrem a lista de hoje): o mesmo vale nas outras janelas que contêm o dia.
SELECT teste.conferir((SELECT bool_and(teste.ordem195(teste.l195(plano, 1, 'retrato', 'nova', 50) -> 'periodos' -> j -> 'top_produtos')
                                       = teste.ordem195(teste.l195(plano, 1, 'relatorio', 'nova', 20) -> 'top_produtos'))
                         FROM leituras195, unnest(ARRAY['hoje', 'semana', 'mes', 'ultimos_30_dias']) j
                        WHERE n = 1 AND funcao = 'retrato' AND versao = 'nova'),
  '195.7 o retrato lista os mais vendidos de hoje, da semana, do mês e dos 30 dias na mesma ordem do Relatório');
SELECT teste.conferir(EXISTS (SELECT 1 FROM leituras195 WHERE versao = 'antiga' AND funcao = 'retrato' AND n = 1 AND limite = 50
                                 AND teste.ordem195(teste.lista195(teste.l195(plano, n, funcao, versao, limite), funcao, 'top_produtos'))
                                     <> teste.ordem195(teste.l195(plano, 1, 'relatorio', 'nova', 20) -> 'top_produtos')),
  '195.7 o retrato antigo, que desempatava só pelo nome, punha Abacaxi antes de Batata e ficava diferente do Painel');

-- 8. O catálogo: a 20270428 por cima das funções antigas, como vai ser em produção.
SELECT teste.conferir((SELECT count(*) FROM catalogo_montado195) = 2
                      AND (SELECT count(*) FROM pg_proc WHERE proname IN ('relatorio_vendas', 'jarvas_retrato_do_negocio')) = 2,
  '195.8 uma função de cada, sem outra versão ao lado');
SELECT teste.conferir((SELECT atributos FROM catalogo_montado195 WHERE funcao LIKE 'relatorio_vendas%')
                        = 'p_inicio timestamp with time zone, p_fim timestamp with time zone, p_limite_produtos integer DEFAULT 20, p_tz text DEFAULT ''UTC''::text'
                          || ' | jsonb | sql | SECURITY INVOKER | s | u | f | f | 100 | 0 | sem SET | {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres} | postgres'
                      AND (SELECT atributos FROM catalogo_montado195 WHERE funcao LIKE 'jarvas_retrato_do_negocio%')
                        = 'p_agora timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limite_produtos integer DEFAULT 10, p_limite_estoque integer DEFAULT 30'
                          || ' | jsonb | plpgsql | SECURITY INVOKER | s | u | f | f | 100 | 0 | {search_path=public} | {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres} | postgres',
  '195.8 as duas: a mesma assinatura e o mesmo retorno, SECURITY INVOKER, estáveis, o mesmo search_path, e só quem está logado (e o servidor) chama');
SELECT teste.repoe_antigas195(:'relatorio_antigo', :'retrato_antigo');
SELECT teste.conferir(NOT EXISTS ((SELECT funcao, atributos FROM teste.catalogo195() EXCEPT SELECT funcao, atributos FROM catalogo_montado195)
                                  UNION ALL (SELECT funcao, atributos FROM catalogo_montado195 EXCEPT SELECT funcao, atributos FROM teste.catalogo195()))
                      AND (SELECT bool_and(c.corpo = p.prosrc) FROM teste.catalogo195() c
                             JOIN pg_proc p ON p.oid = CASE WHEN c.funcao LIKE 'relatorio%' THEN 'teste.relatorio_vendas_antiga195(timestamptz, timestamptz, integer, text)'::regprocedure
                                                             ELSE 'teste.jarvas_retrato_antigo195(timestamptz, integer, integer)'::regprocedure END),
  '195.8 com as funções antigas de volta (o banco de produção de hoje), tudo é igual ao banco montado menos o corpo');
\i :raiz/supabase/migrations/20270428_relatorio_vendas_desempate.sql
SELECT teste.conferir(NOT EXISTS ((SELECT * FROM teste.catalogo195() EXCEPT SELECT * FROM catalogo_montado195)
                                  UNION ALL (SELECT * FROM catalogo_montado195 EXCEPT SELECT * FROM teste.catalogo195())),
  '195.8 a 20270428 por cima das antigas deixa as duas funções iguais às do banco montado, corpo, assinatura, permissão e tudo');
SELECT teste.conferir(public.vigia_conferir() = 0, '195.8 e o vigia do banco aceita, sem divergência');
SELECT teste.conferir(teste.le195(1, 'SELECT public.relatorio_vendas(''2097-03-15 00:00-03'', ''2097-03-16 00:00-03'', 20, ''America/Sao_Paulo'')::text')
                        = (SELECT resultado FROM leituras195 WHERE plano = 'padrão' AND n = 1 AND funcao = 'relatorio' AND versao = 'nova' AND limite = 20),
  '195.8 e responde o mesmo que antes, letra por letra');
ROLLBACK;
