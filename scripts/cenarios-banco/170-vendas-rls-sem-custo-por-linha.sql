-- Cenários da 20270405 (rodada 290, TD059): as regras de acesso das vendas
-- deixam de custar uma chamada de função por linha lida.
--
-- O DEFEITO: as regras de vendas, venda_itens e venda_pagamentos chamavam
-- tenant_atual_id(), assinatura_atual_ativa() e auth.jwt() uma vez por linha.
-- Com um ano de vendas, o Relatório de um ano passava do limite de 15 s de
-- quem está logado. A 20270405 põe cada chamada dentro de um subselect, que o
-- planejador avalia uma vez só por consulta (InitPlan).
--
-- A prova é de equivalência: na mesma execução, as regras voltam ao texto
-- antigo, a mesma matriz de leituras e gravações roda com o token de cada
-- cargo e de três lojas, a 20270405 é aplicada por cima (como vai ser em
-- produção) e a matriz roda de novo. As duas rodadas têm de dar o mesmo
-- resultado, linha a linha.
--
-- O que se confere aqui:
--   1. o catálogo depois de todas as migrations: as 23 regras das três
--      tabelas, cada uma com o mesmo comando, o mesmo tipo (PERMISSIVE ou
--      RESTRICTIVE) e os mesmos papéis, e nenhuma chamada de função de acesso
--      fora de subselect;
--   2. o plano: as funções viram InitPlan, nenhuma é chamada por linha;
--   3. as regras antigas de volta, e com elas a chamada por linha (o defeito);
--   4. a 20270405 aplicada por cima das antigas deixa o catálogo igual ao do
--      passo 1;
--   5. a matriz (13 tokens, três tabelas, sete provas por tabela, mais o
--      Relatório e o retrato do Jarvas) dá o mesmo resultado antes e depois;
--      o visitante tem o acesso de tabela que o Supabase dá, e quem barra é a
--      RLS, como em produção;
--   6. o que a matriz diz, para a igualdade não ser vazia: quem vê, quem grava
--      e quem é recusado, e a outra loja nunca alcança nada;
--   7. a 20270405 recusa, sem mudar nada, quando o banco não está nem no
--      estado antigo nem no novo: regra mais aberta, regra a menos, regra a
--      mais, papel trocado.
-- A 20270405 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set C '''cccccccc-0000-0000-0000-000000000170'''
\set migracao `cat :raiz/supabase/migrations/20270405_vendas_rls_sem_custo_por_linha.sql`

-- O texto que sobra de uma expressão de regra depois de tirar cada subselect
-- inteiro, com os parênteses equilibrados.
CREATE OR REPLACE FUNCTION teste.fora_de_subselect170(p_texto text) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  v text := coalesce(p_texto, '');
  v_ini integer;
  v_pos integer;
  v_nivel integer;
BEGIN
  LOOP
    v_ini := regexp_instr(v, '\(\s*select\M', 1, 1, 0, 'i');
    EXIT WHEN v_ini = 0;
    v_nivel := 0;
    v_pos := v_ini;
    LOOP
      IF substr(v, v_pos, 1) = '(' THEN v_nivel := v_nivel + 1;
      ELSIF substr(v, v_pos, 1) = ')' THEN v_nivel := v_nivel - 1;
      END IF;
      EXIT WHEN v_nivel = 0 OR v_pos >= length(v);
      v_pos := v_pos + 1;
    END LOOP;
    v := substr(v, 1, v_ini - 1) || ' ? ' || substr(v, v_pos + 1);
  END LOOP;
  RETURN v;
END $$;

-- Chamada que roda por linha: qualquer função sem argumento (não depende da
-- linha) ou uma das funções de acesso, fora de subselect.
CREATE OR REPLACE FUNCTION teste.chama_por_linha170(p_texto text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT teste.fora_de_subselect170(p_texto) ~* '([a-z_][a-z0-9_.]*\s*\(\s*\))|\m(tenant_atual_id|tenant_do_usuario_atual|assinatura_atual_ativa|assinatura_ativa|is_super_admin|jwt|uid|current_setting|[a-z_]+_no_cadastro|pode_[a-z_]+)\s*\(';
$$;

-- As regras das três tabelas como o catálogo mostra.
CREATE OR REPLACE FUNCTION teste.regras170()
RETURNS TABLE (tabela text, politica text, comando text, tipo text, papeis text, usando text, conferindo text)
LANGUAGE sql STABLE AS $$
  SELECT p.tablename::text, p.policyname::text, p.cmd::text, p.permissive::text, p.roles::text, p.qual, p.with_check
    FROM pg_policies p
   WHERE p.schemaname = 'public' AND p.tablename IN ('vendas', 'venda_itens', 'venda_pagamentos');
$$;

-- As 23 regras de sempre: nome, comando, tipo e papéis.
CREATE OR REPLACE FUNCTION teste.regras_esperadas170()
RETURNS TABLE (tabela text, politica text, comando text, tipo text, papeis text)
LANGUAGE sql IMMUTABLE AS $$
  SELECT t, t || r.sufixo, r.comando, r.tipo, '{public}'
    FROM unnest(ARRAY['vendas', 'venda_itens', 'venda_pagamentos']) AS t,
         (VALUES ('_all_caixa_up', 'ALL', 'PERMISSIVE'),
                 ('_tenant_isolation', 'ALL', 'RESTRICTIVE'),
                 ('_assinatura_select', 'SELECT', 'RESTRICTIVE'),
                 ('_assinatura_insert', 'INSERT', 'RESTRICTIVE'),
                 ('_assinatura_update', 'UPDATE', 'RESTRICTIVE'),
                 ('_assinatura_delete', 'DELETE', 'RESTRICTIVE'),
                 ('_sem_delete', 'DELETE', 'RESTRICTIVE'),
                 ('_sem_update', 'UPDATE', 'RESTRICTIVE')) AS r(sufixo, comando, tipo)
   WHERE NOT (t = 'vendas' AND r.sufixo = '_sem_update');
$$;

-- As regras antigas, com o texto das migrations que as criaram (20260722,
-- 20260720 e 20260724): é o que a produção tem antes da 20270405.
CREATE OR REPLACE FUNCTION teste.regras_antigas170() RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['vendas', 'venda_itens', 'venda_pagamentos'] LOOP
    EXECUTE format('ALTER POLICY %I ON public.%I USING (tenant_id = public.tenant_atual_id()) WITH CHECK (tenant_id = public.tenant_atual_id())', t || '_tenant_isolation', t);
    EXECUTE format($q$ALTER POLICY %I ON public.%I USING ((auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin')) WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin'))$q$, t || '_all_caixa_up', t);
    EXECUTE format('ALTER POLICY %I ON public.%I USING (public.assinatura_atual_ativa())', t || '_assinatura_select', t);
    EXECUTE format('ALTER POLICY %I ON public.%I WITH CHECK (public.assinatura_atual_ativa())', t || '_assinatura_insert', t);
    EXECUTE format('ALTER POLICY %I ON public.%I USING (public.assinatura_atual_ativa()) WITH CHECK (public.assinatura_atual_ativa())', t || '_assinatura_update', t);
    EXECUTE format('ALTER POLICY %I ON public.%I USING (public.assinatura_atual_ativa())', t || '_assinatura_delete', t);
  END LOOP;
END $$;

-- Roda uma prova como quem está no papel do banco agora e desfaz o efeito:
-- a leitura devolve o valor; a gravação, "linhas N"; a recusa, "recusada
-- SQLSTATE mensagem". Nada do que a prova grava fica.
CREATE OR REPLACE FUNCTION teste.prova170(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_valor text;
  v_linhas bigint;
BEGIN
  BEGIN
    IF p_sql ~* '^\s*select' THEN
      EXECUTE p_sql INTO v_valor;
    ELSE
      EXECUTE p_sql;
      GET DIAGNOSTICS v_linhas = ROW_COUNT;
      v_valor := 'linhas ' || v_linhas;
    END IF;
    RAISE EXCEPTION USING ERRCODE = 'P0170', MESSAGE = coalesce(v_valor, '(nulo)');
  EXCEPTION
    WHEN SQLSTATE 'P0170' THEN RETURN SQLERRM;
    WHEN others THEN RETURN 'recusada ' || SQLSTATE || ' ' || SQLERRM;
  END;
END $$;

-- O plano de uma leitura como o gerente da loja A, sem custo.
CREATE OR REPLACE FUNCTION teste.plano170(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_linha text;
  v_plano text := '';
BEGIN
  FOR v_linha IN EXECUTE 'EXPLAIN (COSTS OFF) ' || p_sql LOOP
    v_plano := v_plano || v_linha || E'\n';
  END LOOP;
  RETURN v_plano;
END $$;

-- As funções avaliadas uma vez: o plano tem InitPlan e nenhuma chamada das
-- funções de acesso nos filtros (o InitPlan não mostra a própria expressão).
CREATE OR REPLACE FUNCTION teste.uma_vez170(p_plano text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT p_plano LIKE '%InitPlan%'
     AND p_plano !~* '(tenant_atual_id|assinatura_atual_ativa|current_setting|jwt)\s*\(';
$$;
-- O defeito: alguma função de acesso chamada no filtro, por linha.
CREATE OR REPLACE FUNCTION teste.por_linha170(p_plano text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT p_plano ~* '(Filter|Cond): .*(tenant_atual_id|assinatura_atual_ativa|current_setting)\s*\(';
$$;
-- A resposta do Relatório e do retrato sem a ordem das listas: o Relatório
-- ordena os produtos mais vendidos pela receita, sem desempate, e a ordem entre
-- dois empatados segue o plano da consulta, que a 20270405 muda de propósito.
-- O que se compara é o conteúdo.
CREATE OR REPLACE FUNCTION teste.sem_ordem170(p jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF jsonb_typeof(p) = 'object' THEN
    RETURN (SELECT coalesce(jsonb_object_agg(k, teste.sem_ordem170(v)), '{}'::jsonb) FROM jsonb_each(p) AS x(k, v));
  ELSIF jsonb_typeof(p) = 'array' THEN
    RETURN (SELECT coalesce(jsonb_agg(e ORDER BY e::text), '[]'::jsonb) FROM (SELECT teste.sem_ordem170(x) AS e FROM jsonb_array_elements(p) AS x) AS y);
  END IF;
  RETURN p;
END $$;
GRANT EXECUTE ON FUNCTION teste.prova170(text), teste.plano170(text), teste.sem_ordem170(jsonb) TO anon, authenticated;

-- Os planos das três leituras, como o gerente da loja A.
CREATE OR REPLACE FUNCTION teste.planos170() RETURNS TABLE (tabela text, plano text) LANGUAGE plpgsql AS $$
DECLARE
  t text;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', 'c1700000-0000-0000-0000-000000000002', 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', 'gerente', 'tenant_id', 'aaaaaaaa-0000-0000-0000-000000000001'))::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  FOREACH t IN ARRAY ARRAY['vendas', 'venda_itens', 'venda_pagamentos'] LOOP
    tabela := t;
    plano := teste.plano170(format('SELECT * FROM public.%I', t));
    RETURN NEXT;
  END LOOP;
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claims', '', true);
END $$;

-- Os dados: lojas A e B em dia, loja C com a mensalidade vencida; uma ou duas
-- vendas em cada, com um item e um pagamento por venda; e os funcionários.
CREATE OR REPLACE FUNCTION teste.dados170() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.tenants (id, nome, slug, plano_codigo)
  VALUES ('cccccccc-0000-0000-0000-000000000170', 'Loja C 170', 'loja-c-170', 'avancado');
  INSERT INTO public.assinaturas (tenant_id, valor_mensal, data_inicio, data_vencimento, status, carencia_dias)
  VALUES ('cccccccc-0000-0000-0000-000000000170', 99, current_date - 90, current_date - 40, 'bloqueado', 3);

  INSERT INTO auth.users (id, email)
  SELECT ('c1700000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'pessoa' || n || '.170@loja.test' FROM generate_series(1, 9) n;
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id, permissions)
  SELECT 17000 + p.n, p.nome, p.usuario, p.cargo, p.ativo, p.loja::uuid,
         ('c1700000-0000-0000-0000-' || lpad(p.n::text, 12, '0'))::uuid, p.permissoes
    FROM (VALUES
      (1, 'Ana Administradora 170', 'ana170', 'admin', true, 'aaaaaaaa-0000-0000-0000-000000000001', NULL::jsonb),
      (2, 'Gil Gerente 170', 'gil170', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', NULL),
      (3, 'Carla do Caixa 170', 'carla170', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', NULL),
      (4, 'Gabi Garçom com Relatório 170', 'gabi170', 'garcom', true, 'aaaaaaaa-0000-0000-0000-000000000001', '{"pdv": true, "relatorio": true, "financeiro": true}'::jsonb),
      (5, 'Téo Garçom sem Relatório 170', 'teo170', 'garcom', true, 'aaaaaaaa-0000-0000-0000-000000000001', '{"pdv": true, "relatorio": false}'::jsonb),
      (6, 'Ugo Gerente Desligado 170', 'ugo170', 'gerente', false, 'aaaaaaaa-0000-0000-0000-000000000001', NULL),
      (7, 'Beto Administrador da Loja B 170', 'beto170', 'admin', true, 'bbbbbbbb-0000-0000-0000-000000000002', NULL),
      (8, 'Cida Gerente da Loja C 170', 'cida170', 'gerente', true, 'cccccccc-0000-0000-0000-000000000170', NULL),
      (9, 'Paula da Plataforma 170', 'paula170', 'plataforma', true, NULL, NULL)) AS p(n, nome, usuario, cargo, ativo, loja, permissoes);

  INSERT INTO public.vendas (id, total, subtotal, at, cashier, tenant_id) VALUES
    ('v170-a1', 30, 30, now() - interval '2 days', 'Carla do Caixa 170', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('v170-a2', 20, 20, now() - interval '1 hour', 'Carla do Caixa 170', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('v170-b1', 40, 40, now() - interval '1 day', 'Beto 170', 'bbbbbbbb-0000-0000-0000-000000000002'),
    ('v170-c1', 50, 50, now() - interval '1 day', 'Cida 170', 'cccccccc-0000-0000-0000-000000000170');
  INSERT INTO public.venda_itens (id, venda_id, product_id, nome, preco, qtd, tenant_id) VALUES
    ('17000000-0000-0000-0000-0000000000a1', 'v170-a1', 101, 'Hambúrguer A', 30, 1, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('17000000-0000-0000-0000-0000000000a2', 'v170-a2', 102, 'Refrigerante A', 10, 2, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('17000000-0000-0000-0000-0000000000b1', 'v170-b1', 201, 'Hambúrguer B', 40, 1, 'bbbbbbbb-0000-0000-0000-000000000002'),
    ('17000000-0000-0000-0000-0000000000c1', 'v170-c1', NULL, 'Prato C', 50, 1, 'cccccccc-0000-0000-0000-000000000170');
  INSERT INTO public.venda_pagamentos (id, venda_id, metodo, valor, tenant_id) VALUES
    ('17000001-0000-0000-0000-0000000000a1', 'v170-a1', 'dinheiro', 30, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('17000001-0000-0000-0000-0000000000a2', 'v170-a2', 'pix', 20, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('17000001-0000-0000-0000-0000000000b1', 'v170-b1', 'credito', 40, 'bbbbbbbb-0000-0000-0000-000000000002'),
    ('17000001-0000-0000-0000-0000000000c1', 'v170-c1', 'debito', 50, 'cccccccc-0000-0000-0000-000000000170');
$$;

-- A matriz: com o token de cada um, as sete provas em cada tabela, mais o
-- Relatório de um ano e o retrato do Jarvas. Os gatilhos das três tabelas
-- ficam desligados nesta transação (o cenário desfaz tudo no fim): quem
-- decide aqui é só a RLS, que é o que a 20270405 muda; os gatilhos não mudam.
CREATE OR REPLACE FUNCTION teste.matriz170(p_fase text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  p record;
  t text;
  v_res text[];
  v_venda_propria text;
  v_venda_outra text;
  v_total integer := 0;
BEGIN
  FOR p IN
    SELECT * FROM (VALUES
      ( 1, 'admin da loja A',                  'admin',      'aaaaaaaa-0000-0000-0000-000000000001', 'authenticated', 'a', 'bbbbbbbb-0000-0000-0000-000000000002'),
      ( 2, 'gerente da loja A',                'gerente',    'aaaaaaaa-0000-0000-0000-000000000001', 'authenticated', 'a', 'bbbbbbbb-0000-0000-0000-000000000002'),
      ( 3, 'caixa da loja A',                  'caixa',      'aaaaaaaa-0000-0000-0000-000000000001', 'authenticated', 'a', 'bbbbbbbb-0000-0000-0000-000000000002'),
      ( 4, 'garçom da loja A com Relatório',   'garcom',     'aaaaaaaa-0000-0000-0000-000000000001', 'authenticated', 'a', 'bbbbbbbb-0000-0000-0000-000000000002'),
      ( 5, 'garçom da loja A sem Relatório',   'garcom',     'aaaaaaaa-0000-0000-0000-000000000001', 'authenticated', 'a', 'bbbbbbbb-0000-0000-0000-000000000002'),
      ( 6, 'gerente desligado da loja A',      'gerente',    'aaaaaaaa-0000-0000-0000-000000000001', 'authenticated', 'a', 'bbbbbbbb-0000-0000-0000-000000000002'),
      ( 7, 'admin da loja B',                  'admin',      'bbbbbbbb-0000-0000-0000-000000000002', 'authenticated', 'b', 'aaaaaaaa-0000-0000-0000-000000000001'),
      ( 8, 'gerente da loja C, vencida',       'gerente',    'cccccccc-0000-0000-0000-000000000170', 'authenticated', 'c', 'aaaaaaaa-0000-0000-0000-000000000001'),
      ( 9, 'super-admin',                      'plataforma', NULL,                                   'authenticated', 'a', 'bbbbbbbb-0000-0000-0000-000000000002'),
      (10, 'gerente sem loja no token',        'gerente',    NULL,                                   'authenticated', 'a', 'bbbbbbbb-0000-0000-0000-000000000002'),
      (11, 'gerente com loja inválida',        'gerente',    'nao-e-uuid',                           'authenticated', 'a', 'bbbbbbbb-0000-0000-0000-000000000002'),
      (12, 'token sem nada',                   NULL,         NULL,                                   'authenticated', 'a', 'bbbbbbbb-0000-0000-0000-000000000002'),
      (13, 'visitante',                        NULL,         NULL,                                   'anon',          'a', 'bbbbbbbb-0000-0000-0000-000000000002')
    ) AS x(n, quem, papel, loja, banco, propria, outra)
  LOOP
    IF p.n = 12 THEN
      PERFORM set_config('request.jwt.claims', '{"role": "authenticated"}', true);
    ELSIF p.n = 13 THEN
      PERFORM set_config('request.jwt.claims', '{"role": "anon"}', true);
    ELSE
      PERFORM set_config('request.jwt.claims', json_build_object(
        'sub', 'c1700000-0000-0000-0000-' || lpad(p.n::text, 12, '0'), 'role', 'authenticated',
        'app_metadata', json_build_object('gastro_role', p.papel, 'tenant_id', p.loja))::text, true);
    END IF;
    v_venda_propria := 'v170-' || p.propria || '1';
    v_venda_outra := CASE WHEN p.outra LIKE 'aaaa%' THEN 'v170-a1' ELSE 'v170-b1' END;

    EXECUTE format('SET LOCAL ROLE %I', p.banco);
    FOREACH t IN ARRAY ARRAY['vendas', 'venda_itens', 'venda_pagamentos'] LOOP
      v_res := ARRAY[
        teste.prova170(format('SELECT count(*) || %L || coalesce(md5(string_agg(id::text, %L ORDER BY id::text)), %L) FROM public.%I', ' ', ',', '-', t)),
        teste.prova170(format('SELECT coalesce(string_agg(%s, %L ORDER BY %s), %L) FROM public.%I WHERE %s LIKE %L',
          CASE WHEN t = 'vendas' THEN 'id' ELSE 'venda_id' END, ',', CASE WHEN t = 'vendas' THEN 'id' ELSE 'venda_id' END, '', t,
          CASE WHEN t = 'vendas' THEN 'id' ELSE 'venda_id' END, 'v170-%')),
        teste.prova170(CASE t
          WHEN 'vendas' THEN 'INSERT INTO public.vendas (id, total, subtotal) VALUES (''v170-nova'', 10, 10)'
          WHEN 'venda_itens' THEN format('INSERT INTO public.venda_itens (venda_id, nome, preco) VALUES (%L, ''Item 170'', 5)', v_venda_propria)
          ELSE format('INSERT INTO public.venda_pagamentos (venda_id, metodo, valor) VALUES (%L, ''pix'', 5)', v_venda_propria) END),
        teste.prova170(CASE t
          WHEN 'vendas' THEN format('INSERT INTO public.vendas (id, total, subtotal, tenant_id) VALUES (''v170-intrusa'', 10, 10, %L)', p.outra)
          WHEN 'venda_itens' THEN format('INSERT INTO public.venda_itens (venda_id, nome, preco, tenant_id) VALUES (%L, ''Item 170'', 5, %L)', v_venda_outra, p.outra)
          ELSE format('INSERT INTO public.venda_pagamentos (venda_id, metodo, valor, tenant_id) VALUES (%L, ''pix'', 5, %L)', v_venda_outra, p.outra) END),
        teste.prova170(CASE t
          WHEN 'vendas' THEN 'UPDATE public.vendas SET total = total WHERE id LIKE ''v170-%'''
          WHEN 'venda_itens' THEN 'UPDATE public.venda_itens SET qtd = qtd WHERE venda_id LIKE ''v170-%'''
          ELSE 'UPDATE public.venda_pagamentos SET valor = valor WHERE venda_id LIKE ''v170-%''' END),
        teste.prova170(format('UPDATE public.%I SET tenant_id = %L WHERE %s LIKE %L', t, p.outra,
          CASE WHEN t = 'vendas' THEN 'id' ELSE 'venda_id' END, 'v170-%')),
        teste.prova170(format('DELETE FROM public.%I WHERE %s LIKE %L', t,
          CASE WHEN t = 'vendas' THEN 'id' ELSE 'venda_id' END, 'v170-%'))
      ];
      EXECUTE 'RESET ROLE';
      INSERT INTO resultados170 (fase, n, quem, tabela, prova, resultado)
      SELECT p_fase, p.n, p.quem, t, (ARRAY['le tudo', 'le as do cenario', 'grava na propria loja', 'grava na outra loja',
                                            'altera', 'muda de loja', 'apaga'])[i], v_res[i]
        FROM generate_subscripts(v_res, 1) AS i;
      v_total := v_total + cardinality(v_res);
      EXECUTE format('SET LOCAL ROLE %I', p.banco);
    END LOOP;

    -- As leituras do app que passam pelas três tabelas.
    v_res := ARRAY[
      teste.prova170('SELECT teste.sem_ordem170(public.relatorio_vendas(now() - interval ''1 year'', now() + interval ''1 day'', 20, ''America/Sao_Paulo'')::jsonb)::text'),
      teste.prova170('SELECT teste.sem_ordem170(public.jarvas_retrato_do_negocio(now())::jsonb)::text')
    ];
    EXECUTE 'RESET ROLE';
    INSERT INTO resultados170 (fase, n, quem, tabela, prova, resultado)
    SELECT p_fase, p.n, p.quem, '(app)', (ARRAY['relatorio de um ano', 'retrato do jarvas'])[i], v_res[i]
      FROM generate_subscripts(v_res, 1) AS i;
    v_total := v_total + cardinality(v_res);
  END LOOP;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN v_total;
END $$;

-- O resultado de uma prova na fase.
CREATE OR REPLACE FUNCTION teste.r170(p_fase text, p_n integer, p_tabela text, p_prova text) RETURNS text LANGUAGE plpgsql STABLE AS $$
BEGIN
  RETURN (SELECT r.resultado FROM resultados170 r WHERE r.fase = p_fase AND r.n = p_n AND r.tabela = p_tabela AND r.prova = p_prova);
END $$;

-- Aplica o texto da 20270405 e devolve "aplicou" ou "SQLSTATE mensagem".
CREATE OR REPLACE FUNCTION teste.aplica_migracao170(p_texto text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_texto;
  RETURN 'aplicou';
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;

BEGIN;
CREATE TEMP TABLE resultados170 (fase text, n integer, quem text, tabela text, prova text, resultado text) ON COMMIT DROP;
CREATE TEMP TABLE regras_novas170 ON COMMIT DROP AS SELECT * FROM teste.regras170();
SELECT teste.dados170();
ALTER TABLE public.vendas DISABLE TRIGGER USER;
ALTER TABLE public.venda_itens DISABLE TRIGGER USER;
ALTER TABLE public.venda_pagamentos DISABLE TRIGGER USER;
-- Como no Supabase, o visitante tem o acesso de tabela padrão: quem barra é a RLS.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vendas, public.venda_itens, public.venda_pagamentos TO anon;

-- 1. O catálogo depois de todas as migrations.
SELECT teste.conferir((SELECT count(*) FROM regras_novas170) = 23, '1. as três tabelas têm as 23 regras de sempre');
SELECT teste.conferir(NOT EXISTS (
  (SELECT tabela, politica, comando, tipo, papeis FROM regras_novas170 EXCEPT SELECT * FROM teste.regras_esperadas170())
  UNION ALL
  (SELECT * FROM teste.regras_esperadas170() EXCEPT SELECT tabela, politica, comando, tipo, papeis FROM regras_novas170)),
  '1. cada regra com o mesmo comando, o mesmo tipo (PERMISSIVE ou RESTRICTIVE) e os mesmos papéis');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM regras_novas170 WHERE teste.chama_por_linha170(usando) OR teste.chama_por_linha170(conferindo)),
  '1. nenhuma regra das três tabelas chama função de acesso fora de subselect: '
  || coalesce((SELECT string_agg(politica, ', ' ORDER BY politica) FROM regras_novas170
                WHERE teste.chama_por_linha170(usando) OR teste.chama_por_linha170(conferindo)), 'nenhuma'));
SELECT teste.conferir((SELECT count(*) FROM regras_novas170 WHERE coalesce(usando, '') || coalesce(conferindo, '') ~* '\(\s*select') = 18,
  '1. as 18 regras que dependem do token leem o token num subselect; as 5 sempre falsas ficam como estavam');
SELECT teste.conferir(teste.chama_por_linha170('(tenant_id = tenant_atual_id())') AND teste.chama_por_linha170('assinatura_atual_ativa()')
  AND teste.chama_por_linha170($t$(((auth.jwt() -> 'app_metadata'::text) ->> 'gastro_role'::text) = ANY (ARRAY['caixa'::text]))$t$)
  AND teste.chama_por_linha170('(public.assinatura_ativa(tenant_id) AND (x = ( SELECT tenant_atual_id() AS tenant_atual_id)))')
  AND NOT teste.chama_por_linha170('(tenant_id = ( SELECT tenant_atual_id() AS tenant_atual_id))')
  AND NOT teste.chama_por_linha170('false'),
  '1. a conferência acusa a chamada por linha e aceita o subselect (prova da própria conferência)');

-- 2. O plano: as funções viram InitPlan.
SELECT teste.conferir((SELECT bool_and(teste.uma_vez170(plano)) FROM teste.planos170()),
  '2. nas três tabelas o plano avalia as funções uma vez (InitPlan), nenhuma por linha');

-- 3. As regras antigas de volta: o defeito.
SELECT teste.regras_antigas170();
SELECT teste.conferir((SELECT count(*) FROM teste.regras170() WHERE usando = '(tenant_id = tenant_atual_id())' OR usando = 'assinatura_atual_ativa()'
                         OR conferindo = 'assinatura_atual_ativa()'
                         OR usando = $t$(((auth.jwt() -> 'app_metadata'::text) ->> 'gastro_role'::text) = ANY (ARRAY['caixa'::text, 'gerente'::text, 'admin'::text]))$t$) = 18,
  '3. as 18 regras voltaram ao texto das migrations que as criaram');
SELECT teste.conferir((SELECT bool_and(teste.por_linha170(plano)) FROM teste.planos170()),
  '3. e com elas o plano chama as funções em cada linha (o defeito)');
SELECT teste.conferir(teste.matriz170('antigas') = 13 * 3 * 7 + 13 * 2, '3. a matriz rodou com as regras antigas: 299 provas');

-- 4. A 20270405 por cima das antigas, como vai ser em produção.
\i :raiz/supabase/migrations/20270405_vendas_rls_sem_custo_por_linha.sql
SELECT teste.conferir(NOT EXISTS ((SELECT * FROM teste.regras170() EXCEPT SELECT * FROM regras_novas170)
                                  UNION ALL (SELECT * FROM regras_novas170 EXCEPT SELECT * FROM teste.regras170())),
  '4. a 20270405 aplicada por cima das antigas deixa as regras iguais às do banco montado');
SELECT teste.conferir(teste.matriz170('novas') = 299, '4. a matriz rodou com as regras novas: 299 provas');

-- 5. Antes e depois, prova a prova.
SELECT teste.conferir(NOT EXISTS (
  SELECT 1 FROM resultados170 a FULL JOIN resultados170 n
      ON n.fase = 'novas' AND n.n = a.n AND n.tabela = a.tabela AND n.prova = a.prova
   WHERE a.fase = 'antigas' AND n.resultado IS DISTINCT FROM a.resultado),
  '5. as 299 provas dão o mesmo resultado com as regras antigas e com as novas'
  || coalesce(': diferem ' || (SELECT string_agg(a.quem || ' em ' || a.tabela || ' (' || a.prova || ')', '; ')
       FROM resultados170 a JOIN resultados170 n ON n.fase = 'novas' AND n.n = a.n AND n.tabela = a.tabela AND n.prova = a.prova
      WHERE a.fase = 'antigas' AND n.resultado IS DISTINCT FROM a.resultado), ''));
SELECT teste.conferir((SELECT count(*) FROM resultados170 WHERE fase = 'novas') = (SELECT count(*) FROM resultados170 WHERE fase = 'antigas'),
  '5. nenhuma prova a mais nem a menos de um lado');

-- 6. O que a matriz diz (com as regras novas).
-- Admin, gerente, caixa e o gerente desligado da loja A (o token ainda vale,
-- como antes): veem e gravam só a loja A.
SELECT teste.conferir((SELECT bool_and(teste.r170('novas', n, t, 'le as do cenario') = 'v170-a1,v170-a2'
                                   AND teste.r170('novas', n, t, 'grava na propria loja') = 'linhas 1'
                                   AND teste.r170('novas', n, t, 'grava na outra loja') LIKE 'recusada 42501 new row violates row-level security policy%'
                                   AND teste.r170('novas', n, t, 'apaga') = 'linhas 0')
                         FROM unnest(ARRAY[1, 2, 3, 6]) n, unnest(ARRAY['vendas', 'venda_itens', 'venda_pagamentos']) t),
  '6. admin, gerente, caixa e o gerente desligado da loja A veem e gravam só a loja A; ninguém apaga');
SELECT teste.conferir((SELECT bool_and(teste.r170('novas', n, 'vendas', 'altera') = 'linhas 2'
                                   AND teste.r170('novas', n, 'vendas', 'muda de loja') LIKE 'recusada 42501 new row violates row-level security policy "vendas_tenant_isolation"%'
                                   AND teste.r170('novas', n, 'venda_itens', 'altera') = 'linhas 0'
                                   AND teste.r170('novas', n, 'venda_pagamentos', 'altera') = 'linhas 0')
                         FROM unnest(ARRAY[1, 2, 3, 6]) n),
  '6. eles alteram só as vendas da loja A, sem levar a venda para outra loja; item e pagamento não mudam');
SELECT teste.conferir((SELECT bool_and(teste.r170('novas', 7, t, 'le as do cenario') = 'v170-b1'
                                   AND teste.r170('novas', 7, t, 'grava na propria loja') = 'linhas 1'
                                   AND teste.r170('novas', 7, t, 'grava na outra loja') LIKE 'recusada 42501%')
                         FROM unnest(ARRAY['vendas', 'venda_itens', 'venda_pagamentos']) t)
                   AND teste.r170('novas', 7, 'vendas', 'altera') = 'linhas 1',
  '6. o admin da loja B vê, grava e altera só a loja B');
SELECT teste.conferir((SELECT bool_and(teste.r170('novas', n, t, 'le as do cenario') = ''
                                   AND teste.r170('novas', n, t, 'le tudo') LIKE '0 %'
                                   AND teste.r170('novas', n, t, 'grava na propria loja') LIKE 'recusada 42501%'
                                   AND teste.r170('novas', n, t, 'grava na outra loja') LIKE 'recusada 42501%'
                                   AND teste.r170('novas', n, t, 'altera') = 'linhas 0'
                                   AND teste.r170('novas', n, t, 'muda de loja') = 'linhas 0'
                                   AND teste.r170('novas', n, t, 'apaga') = 'linhas 0')
                         FROM unnest(ARRAY[4, 5, 8, 9, 10, 11, 12, 13]) n, unnest(ARRAY['vendas', 'venda_itens', 'venda_pagamentos']) t),
  '6. garçom com e sem Relatório, a loja C vencida, o super-admin, o token sem loja, com loja inválida ou sem nada e o visitante não veem nem gravam nada');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM resultados170
                                   WHERE prova = 'le as do cenario'
                                     AND ((n IN (1, 2, 3, 4, 5, 6) AND resultado ~ '(b|c)1')
                                       OR (n = 7 AND resultado ~ '(a|c)[12]')
                                       OR (n = 8 AND resultado ~ '(a|b)[12]')))
                   AND NOT EXISTS (SELECT 1 FROM resultados170 WHERE prova IN ('grava na outra loja', 'muda de loja') AND resultado ~ '^linhas [1-9]'),
  '6. nas duas fases, nenhum token alcança venda, item ou pagamento de outra loja, nem grava nela');
SELECT teste.conferir(teste.r170('novas', 2, '(app)', 'relatorio de um ano') LIKE '{%'
                      AND teste.r170('novas', 2, '(app)', 'retrato do jarvas') LIKE '{%'
                      AND teste.r170('novas', 2, '(app)', 'relatorio de um ano') = teste.r170('antigas', 2, '(app)', 'relatorio de um ano'),
  '6. o Relatório de um ano e o retrato do Jarvas do gerente da loja A respondem, iguais antes e depois');

-- 7. A 20270405 recusa um banco que não está nem no estado antigo nem no
-- novo, e não muda nada.
SELECT teste.regras_antigas170();
SAVEPOINT recusa170;
ALTER POLICY vendas_all_caixa_up ON public.vendas USING (true);
SELECT teste.conferir(teste.aplica_migracao170(:'migracao') LIKE '%vendas_all_caixa_up%',
  '7. uma regra mais aberta do que a esperada: a migration recusa e diz qual');
SELECT teste.conferir((SELECT count(*) FROM teste.regras170() WHERE usando = '(tenant_id = tenant_atual_id())') = 3,
  '7. e nenhuma outra regra mudou (a recusa desfaz o que tiver feito)');
ROLLBACK TO SAVEPOINT recusa170;
DROP POLICY venda_itens_assinatura_select ON public.venda_itens;
SELECT teste.conferir(teste.aplica_migracao170(:'migracao') LIKE '%venda_itens_assinatura_select%',
  '7. uma regra a menos: a migration recusa e diz qual');
ROLLBACK TO SAVEPOINT recusa170;
CREATE POLICY venda_pagamentos_extra170 ON public.venda_pagamentos FOR SELECT USING (true);
SELECT teste.conferir(teste.aplica_migracao170(:'migracao') LIKE '%venda_pagamentos_extra170%',
  '7. uma regra a mais nas três tabelas: a migration recusa e diz qual');
ROLLBACK TO SAVEPOINT recusa170;
ALTER POLICY vendas_tenant_isolation ON public.vendas TO authenticated;
SELECT teste.conferir(teste.aplica_migracao170(:'migracao') LIKE '%vendas_tenant_isolation%',
  '7. uma regra com o papel trocado: a migration recusa e diz qual');
ROLLBACK TO SAVEPOINT recusa170;
SELECT teste.conferir(teste.aplica_migracao170(:'migracao') = 'aplicou', '7. no estado antigo de verdade a migration aplica');
SELECT teste.conferir(NOT EXISTS (SELECT * FROM teste.regras170() EXCEPT SELECT * FROM regras_novas170),
  '7. e as regras ficam iguais às do banco montado');
SELECT teste.conferir(teste.aplica_migracao170(:'migracao') = 'aplicou', '7. aplicar de novo, por cima dela mesma, não é erro');
ROLLBACK;
