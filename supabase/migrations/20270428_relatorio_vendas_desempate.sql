-- ══════════════════════════════════════════════════════════════════
-- 20270428 · O Relatório e o retrato do Jarvas desempatam os produtos mais
--            vendidos que têm a mesma receita (rodada 310, TD078)
--
-- O DEFEITO
-- A relatorio_vendas (20261223) ordenava os mais vendidos só pela receita
-- (ORDER BY receita DESC). Com dois produtos de receita igual, a ordem entre
-- eles seguia o plano da consulta, e o plano muda com o volume, com os índices
-- e com a ordem em que as linhas estão gravadas: o ranking do Painel e do
-- Desempenho pulava de uma leitura para outra com os mesmos números, e a lista
-- cortada (os 5 do Painel, os 10 do celular) mostrava um produto numa leitura e
-- outro na seguinte. Visto na rodada 290 (specs/rls-vendas-sem-custo-por-linha.md)
-- e provado no cenário de banco 195: com os mesmos dados, a função antiga dá
-- ordens diferentes conforme o plano, e a lista cortada nem sempre é o começo da
-- lista inteira.
-- O mesmo nas formas de pagamento de mesmo total (ORDER BY total DESC, sem mais
-- nada) e na lista por origem, que não tinha ordem nenhuma. O retrato do Jarvas
-- (20270221) já desempatava pelo nome, mas não pela quantidade nem pelo código:
-- dois produtos de mesmo nome e mesma receita trocavam de lugar, e com a mesma
-- receita o Jarvas e o Painel podiam listar em ordens diferentes.
--
-- O QUE MUDA, E SÓ ISTO
-- relatorio_vendas:
--   top_produtos: a receita, depois a quantidade (unidades, a maior primeiro),
--     depois o nome e, no fim, o código do produto (o item sem produto por
--     último), no corte (a ORDER BY antes do LIMIT) e na lista (a ordem do
--     jsonb_agg), as duas iguais;
--   por_metodo: o total e, empatado, o id da forma de pagamento;
--   por_origem: o total e, empatado, o nome da origem (como o retrato já fazia).
-- jarvas_retrato_do_negocio: os mais vendidos com o mesmo desempate do Painel.
-- O resto é cópia letra por letra das definições anteriores (20261223 e
-- 20270221): assinatura, retorno, SECURITY INVOKER, search_path, a recusa sem
-- estabelecimento e com a mensalidade bloqueada, as permissões por tela do
-- retrato, os filtros e os números. O guarda
-- src/lib/relatorioVendasDesempateSqlGuard.test.js confere a cópia.
-- Quem chama não muda: o REVOKE de PUBLIC e anon e o GRANT a authenticated
-- repetem o que já vale (CREATE OR REPLACE mantém a permissão que a função tem).
--
-- O NOME: a ordem dos nomes é a do banco (a collation padrão). Ela só decide
-- entre produtos de mesma receita e mesma quantidade.
--
-- ORDEM: tanto faz antes ou depois do deploy do app; o app desta rodada só
-- ganhou testes. Entre os dois, nada muda para ninguém além da ordem dos
-- empatados.
--
-- PARA VOLTAR ATRÁS: reaplicar só o CREATE OR REPLACE de cada função, como está
-- na 20261223 e na 20270221.
--
-- Idempotente: só CREATE OR REPLACE, REVOKE e GRANT. RODAR MANUALMENTE no SQL
-- Editor do Supabase.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. O Relatório (Painel, Desempenho, celular) ────────────────────

CREATE OR REPLACE FUNCTION public.relatorio_vendas(p_inicio timestamptz, p_fim timestamptz, p_limite_produtos integer DEFAULT 20, p_tz text DEFAULT 'UTC')
RETURNS jsonb
LANGUAGE sql
STABLE
AS $$
  WITH v AS (
    SELECT id, total, at, origem
      FROM public.vendas
     WHERE at >= p_inicio AND at < p_fim AND NOT cancelada
  )
  SELECT jsonb_build_object(
    'faturamento', COALESCE((SELECT sum(total) FROM v), 0),
    'numero_vendas', (SELECT count(*) FROM v),
    'por_dia', COALESCE((
      SELECT jsonb_agg(d ORDER BY d.dia) FROM (
        SELECT to_char(at AT TIME ZONE p_tz, 'YYYY-MM-DD') AS dia, sum(total) AS total
          FROM v GROUP BY 1
      ) d
    ), '[]'::jsonb),
    'por_hora', COALESCE((
      SELECT jsonb_agg(h ORDER BY h.hora) FROM (
        SELECT extract(hour FROM at AT TIME ZONE p_tz)::int AS hora, sum(total) AS total, count(*) AS quantidade
          FROM v GROUP BY 1
      ) h
    ), '[]'::jsonb),
    'por_origem', COALESCE((
      SELECT jsonb_agg(o ORDER BY o.total DESC, o.origem) FROM (
        SELECT origem, count(*) AS quantidade, sum(total) AS total
          FROM v GROUP BY origem
      ) o
    ), '[]'::jsonb),
    'por_metodo', COALESCE((
      SELECT jsonb_agg(m ORDER BY m.total DESC, m.metodo) FROM (
        SELECT vp.metodo AS metodo, sum(vp.valor) AS total
          FROM public.venda_pagamentos vp
          JOIN v ON v.id = vp.venda_id
         GROUP BY vp.metodo
         ORDER BY total DESC, metodo
      ) m
    ), '[]'::jsonb),
    'top_produtos', COALESCE((
      SELECT jsonb_agg(t ORDER BY t.receita DESC, t.unidades DESC, t.nome, t.produto_id) FROM (
        SELECT vi.product_id AS produto_id, vi.nome AS nome,
               sum(vi.qtd) AS unidades, round(sum(vi.preco * vi.qtd), 2) AS receita
          FROM public.venda_itens vi
          JOIN v ON v.id = vi.venda_id
         WHERE vi.cancelado = false
         GROUP BY vi.product_id, vi.nome
         ORDER BY receita DESC, unidades DESC, nome, produto_id
         LIMIT p_limite_produtos
      ) t
    ), '[]'::jsonb)
  );
$$;

REVOKE ALL ON FUNCTION public.relatorio_vendas(timestamptz, timestamptz, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.relatorio_vendas(timestamptz, timestamptz, integer, text) TO authenticated;

-- ── 2. O retrato do negócio do Jarvas ───────────────────────────────
-- Cópia da 20270221; mudam só as duas linhas de ORDER BY dos mais vendidos.

CREATE OR REPLACE FUNCTION public.jarvas_retrato_do_negocio(p_agora timestamptz DEFAULT NULL, p_limite_produtos integer DEFAULT 10, p_limite_estoque integer DEFAULT 30)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_tenant uuid := public.tenant_atual_id();
  v_papel  text := COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '');
  v_agora  timestamptz := COALESCE(p_agora, now());
  v_produtos integer := least(greatest(COALESCE(p_limite_produtos, 10), 1), 50);
  v_limite_estoque integer := least(greatest(COALESCE(p_limite_estoque, 30), 1), 100);
  v_fuso     text;
  v_local    timestamp;
  v_hoje     timestamp;
  v_corrido  interval;
  v_semana   timestamp;
  v_mes      timestamp;
  v_mes_ant  timestamp;
  v_dia_ant  integer;
  v_dia      date;
  r          record;
  v_periodo  jsonb;
  v_periodos jsonb := '{}'::jsonb;
  v_por_dia  jsonb;
  v_caixa    jsonb;
  v_contas   jsonb;
  v_estoque  jsonb;
  v_rotulos  jsonb;
  v_cargo    text;
  v_pessoa   jsonb;
  v_matriz   jsonb;
  v_permissoes jsonb;
  v_pode_relatorio  boolean;
  v_pode_financeiro boolean;
  v_pode_estoque    boolean;
  v_pode_pdv        boolean;
  v_aberto_cfg jsonb;
  v_sessao_cfg jsonb;
  v_fundo_cfg  jsonb;
  v_sessao   timestamptz;
  v_inicio   timestamptz;
  v_fundo    numeric := 0;
  v_texto    text;
  v_dinheiro numeric;
  v_reforcos numeric;
  v_retiradas numeric;
BEGIN
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'O retrato do negócio só sai dentro de um estabelecimento.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- Com a mensalidade bloqueada, a RLS esvazia vendas, caixa e estoque sem dar
  -- erro, e o Jarvas diria que não houve venda (A-3).
  IF public.assinatura_atual_ativa() IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade, os números não podem ser lidos agora.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- O fuso do estabelecimento (R-08), como o app e a retirada leem.
  SELECT COALESCE((SELECT z.name FROM pg_timezone_names z WHERE z.name = btrim(d.fuso)), 'America/Sao_Paulo')
    INTO v_fuso
    FROM public.config_delivery d
   WHERE d.tenant_id = v_tenant;
  v_fuso := COALESCE(v_fuso, 'America/Sao_Paulo');

  -- As janelas em hora local, como janelasDoPeriodo do Painel, e só no fim
  -- convertidas para o instante (AT TIME ZONE).
  v_local   := v_agora AT TIME ZONE v_fuso;
  v_hoje    := date_trunc('day', v_local);
  v_corrido := v_local - v_hoje;
  v_semana  := v_hoje - make_interval(days => extract(isodow FROM v_hoje)::int - 1);
  v_mes     := date_trunc('month', v_local);
  v_mes_ant := v_mes - interval '1 month';
  v_dia_ant := least(extract(day FROM v_local)::int, extract(day FROM (v_mes - interval '1 day'))::int);
  v_dia     := v_local::date;

  -- A permissão de cada tela, como o app lê (mesclarPermissoes) e como a
  -- estoque_quem_ajusta confere (20270211): a do funcionário, quando a chave
  -- existe; senão a do cargo neste estabelecimento; senão o padrão do cargo
  -- (roles.js). Só true vale sim. Do cadastro ativo do login neste
  -- estabelecimento: o funcionário desligado ou rebaixado, com o token ainda
  -- valendo, não leva o que o cadastro não dá; sem cadastro, nenhuma (ajuste
  -- da revisão de segurança, A-1).
  SELECT u.role, u.permissions
    INTO v_cargo, v_pessoa
    FROM public.users u
   WHERE u.auth_id = auth.uid()
     AND u.tenant_id = v_tenant
     AND u.active IS TRUE
   ORDER BY u.id
   LIMIT 1;
  SELECT rp.permissions INTO v_matriz
    FROM public.role_permissions rp
   WHERE rp.tenant_id = v_tenant
     AND rp.role = v_cargo;
  SELECT jsonb_object_agg(t.chave, CASE
           WHEN v_cargo IS NULL THEN false
           WHEN jsonb_typeof(v_pessoa) = 'object' AND v_pessoa ? t.chave THEN COALESCE(v_pessoa ->> t.chave = 'true', false)
           WHEN jsonb_typeof(v_matriz) = 'object' AND v_matriz ? t.chave THEN COALESCE(v_matriz ->> t.chave = 'true', false)
           ELSE v_cargo = ANY (t.padrao)
         END)
    INTO v_permissoes
    FROM (VALUES ('relatorio', ARRAY['admin', 'gerente']),
                 ('financeiro', ARRAY['admin', 'gerente']),
                 ('estoque', ARRAY['admin', 'gerente']),
                 ('pdv', ARRAY['admin', 'gerente', 'caixa'])) AS t(chave, padrao);
  v_pode_relatorio := (v_permissoes ->> 'relatorio')::boolean;
  v_pode_financeiro := (v_permissoes ->> 'financeiro')::boolean;
  v_pode_estoque := (v_permissoes ->> 'estoque')::boolean;
  v_pode_pdv := (v_permissoes ->> 'pdv')::boolean;

  -- As vendas e o dia a dia são das telas Painel e Relatório (Relatórios).
  IF v_pode_relatorio IS TRUE THEN
    FOR r IN
      SELECT j.nome, j.inicio, j.fim, j.completo
        FROM (VALUES
          ('hoje',              v_hoje AT TIME ZONE v_fuso,                         v_agora,                                                              true),
          ('hoje_comparacao',  (v_hoje - interval '7 days') AT TIME ZONE v_fuso,  (v_local - interval '7 days') AT TIME ZONE v_fuso,                  false),
          ('ontem',            (v_hoje - interval '1 day') AT TIME ZONE v_fuso,    v_hoje AT TIME ZONE v_fuso,                                          true),
          ('ontem_comparacao', (v_hoje - interval '8 days') AT TIME ZONE v_fuso,  (v_hoje - interval '7 days') AT TIME ZONE v_fuso,                    false),
          ('semana',            v_semana AT TIME ZONE v_fuso,                       v_agora,                                                              true),
          ('semana_comparacao',(v_semana - interval '7 days') AT TIME ZONE v_fuso,(v_local - interval '7 days') AT TIME ZONE v_fuso,                  false),
          ('mes',               v_mes AT TIME ZONE v_fuso,                          v_agora,                                                              true),
          ('mes_comparacao',    v_mes_ant AT TIME ZONE v_fuso,                     (v_mes_ant + make_interval(days => v_dia_ant - 1) + v_corrido) AT TIME ZONE v_fuso, false),
          ('ultimos_30_dias',   v_agora - interval '30 days',                       v_agora,                                                              true)
        ) AS j(nome, inicio, fim, completo)
    LOOP
      IF r.completo THEN
        WITH v AS (
          SELECT x.id, x.total, x.at, x.origem, x.valor_ajuste
            FROM public.vendas x
           WHERE x.tenant_id = v_tenant
             AND x.at >= r.inicio AND x.at < r.fim
             AND x.cancelada IS NOT TRUE
        ), pm AS (
          -- Por forma de pagamento, pelo id inteiro (ajuste 1 da revisão: o id
          -- cortado em 60 não achava o nome em metodos_custom). O corte do que
          -- vai para a IA é feito na função de borda.
          SELECT p.metodo, sum(p.valor) AS total
            FROM public.venda_pagamentos p
            JOIN v ON v.id = p.venda_id
           WHERE p.tenant_id = v_tenant
           GROUP BY p.metodo
        )
        SELECT jsonb_build_object(
          'inicio', r.inicio,
          'fim', r.fim,
          'faturamento', COALESCE((SELECT sum(v.total) FROM v), 0),
          'numero_vendas', (SELECT count(*) FROM v),
          'ticket_medio', COALESCE((SELECT round(sum(v.total) / NULLIF(count(*), 0), 2) FROM v), 0),
          'por_metodo', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('metodo', m.metodo, 'total', m.total) ORDER BY m.total DESC, m.metodo)
              FROM (SELECT pm.metodo, pm.total FROM pm ORDER BY pm.total DESC, pm.metodo LIMIT 30) m), '[]'::jsonb),
          -- Quantas formas houve na janela: a lista vai até 30, e a 31ª não
          -- some sem aviso. A função de borda soma os ids pelo nome da tela e
          -- leva à IA os 10 nomes que mais entraram (ajuste da revisão de
          -- segurança, ponto 4).
          'formas_de_pagamento', (SELECT count(*) FROM pm),
          'por_origem', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('origem', o.origem, 'quantidade', o.quantidade, 'total', o.total) ORDER BY o.total DESC, o.origem)
              FROM (SELECT left(v.origem, 20) AS origem, count(*) AS quantidade, sum(v.total) AS total
                      FROM v GROUP BY left(v.origem, 20)) o), '[]'::jsonb),
          'por_hora', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('hora', h.hora, 'quantidade', h.quantidade, 'total', h.total) ORDER BY h.hora)
              FROM (SELECT extract(hour FROM v.at AT TIME ZONE v_fuso)::int AS hora, count(*) AS quantidade, sum(v.total) AS total
                      FROM v GROUP BY 1) h), '[]'::jsonb),
          'descontos', (SELECT jsonb_build_object('quantidade', count(*), 'total', COALESCE(sum(-v.valor_ajuste), 0))
                          FROM v WHERE v.valor_ajuste < 0),
          'itens_cancelados', (SELECT jsonb_build_object('quantidade', COALESCE(sum(i.qtd), 0), 'valor', COALESCE(round(sum(i.preco * i.qtd), 2), 0))
                                 FROM public.venda_itens i
                                 JOIN v ON v.id = i.venda_id
                                WHERE i.tenant_id = v_tenant
                                  AND i.cancelado IS TRUE),
          'vendas_canceladas', (SELECT jsonb_build_object('quantidade', count(*), 'total', COALESCE(sum(c.total), 0))
                                  FROM public.vendas c
                                 WHERE c.tenant_id = v_tenant
                                   AND c.cancelada IS TRUE
                                   AND COALESCE(c.cancelada_em, c.at) >= r.inicio
                                   AND COALESCE(c.cancelada_em, c.at) < r.fim),
          'top_produtos', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('produto_id', t.produto_id, 'nome', t.nome, 'unidades', t.unidades, 'receita', t.receita) ORDER BY t.receita DESC, t.unidades DESC, t.nome, t.produto_id)
              FROM (SELECT i.product_id AS produto_id, left(i.nome, 60) AS nome,
                           sum(i.qtd) AS unidades, round(sum(i.preco * i.qtd), 2) AS receita
                      FROM public.venda_itens i
                      JOIN v ON v.id = i.venda_id
                     WHERE i.tenant_id = v_tenant
                       AND i.cancelado IS NOT TRUE
                     GROUP BY i.product_id, i.nome
                     ORDER BY receita DESC, unidades DESC, nome, produto_id
                     LIMIT v_produtos) t), '[]'::jsonb)
        ) INTO v_periodo;
      ELSE
        SELECT jsonb_build_object(
          'inicio', r.inicio,
          'fim', r.fim,
          'faturamento', COALESCE(sum(x.total), 0),
          'numero_vendas', count(*),
          'ticket_medio', COALESCE(round(sum(x.total) / NULLIF(count(*), 0), 2), 0)
        ) INTO v_periodo
          FROM public.vendas x
         WHERE x.tenant_id = v_tenant
           AND x.at >= r.inicio AND x.at < r.fim
           AND x.cancelada IS NOT TRUE;
      END IF;
      v_periodos := v_periodos || jsonb_build_object(r.nome, v_periodo);
    END LOOP;

    -- O dia a dia do mês, no fuso do estabelecimento.
    SELECT COALESCE(jsonb_agg(jsonb_build_object('dia', d.dia, 'total', d.total, 'quantidade', d.quantidade) ORDER BY d.dia), '[]'::jsonb)
      INTO v_por_dia
      FROM (SELECT to_char(x.at AT TIME ZONE v_fuso, 'YYYY-MM-DD') AS dia, sum(x.total) AS total, count(*) AS quantidade
              FROM public.vendas x
             WHERE x.tenant_id = v_tenant
               AND x.at >= v_mes AT TIME ZONE v_fuso AND x.at < v_agora
               AND x.cancelada IS NOT TRUE
             GROUP BY 1) d;
  ELSE
    v_periodos := '{"sem_permissao": true}'::jsonb;
    v_por_dia := '{"sem_permissao": true}'::jsonb;
  END IF;

  -- O caixa, com a conta da registrar_movimento_caixa (20270215). É da
  -- Frente de Caixa, onde fica o fechamento com o esperado na gaveta.
  IF v_pode_pdv IS NOT TRUE THEN
    v_caixa := '{"sem_permissao": true}'::jsonb;
  ELSE
    SELECT c.value INTO v_aberto_cfg
      FROM public.config c
     WHERE c.tenant_id = v_tenant
       AND c.key = 'caixa_aberto';
    IF v_aberto_cfg IS NOT DISTINCT FROM 'true'::jsonb OR v_aberto_cfg IS NOT DISTINCT FROM '"true"'::jsonb THEN
      SELECT c.value INTO v_sessao_cfg
        FROM public.config c
       WHERE c.tenant_id = v_tenant
         AND c.key = 'sessao_aberta_em';
      IF jsonb_typeof(v_sessao_cfg) = 'string'
         AND (v_sessao_cfg #>> '{}') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2}([.][0-9]+)?)?(Z|[+-][0-9]{2}:?[0-9]{2})$' THEN
        BEGIN
          v_sessao := (v_sessao_cfg #>> '{}')::timestamptz;
        EXCEPTION WHEN OTHERS THEN
          v_sessao := NULL;
        END;
      END IF;
      SELECT c.value INTO v_fundo_cfg
        FROM public.config c
       WHERE c.tenant_id = v_tenant
         AND c.key = 'fundo_atual';
      IF jsonb_typeof(v_fundo_cfg) = 'number' THEN
        v_fundo := (v_fundo_cfg #>> '{}')::numeric;
      ELSIF jsonb_typeof(v_fundo_cfg) = 'string' THEN
        v_texto := regexp_replace(v_fundo_cfg #>> '{}', '^[[:space:]]+|[[:space:]]+$', '', 'g');
        IF v_texto ~ '^[+-]?([0-9]+[.]?[0-9]*|[.][0-9]+)([eE][+-]?[0-9]+)?$' THEN
          BEGIN
            v_fundo := v_texto::numeric;
          EXCEPTION WHEN OTHERS THEN
            v_fundo := 0;
          END;
        END IF;
      END IF;
      v_inicio := COALESCE(v_sessao, date_trunc('day', v_local) AT TIME ZONE v_fuso);

      SELECT COALESCE(sum(d.dinheiro), 0) INTO v_dinheiro
        FROM (SELECT least(sum(p.valor), v.total) AS dinheiro
                FROM public.venda_pagamentos p
                JOIN public.vendas v ON v.id = p.venda_id
               WHERE v.tenant_id = v_tenant
                 AND p.tenant_id = v_tenant
                 AND p.metodo = 'dinheiro'
                 AND v.cancelada IS NOT TRUE
                 AND v.at >= v_inicio
                 AND v.at <= v_agora + interval '10 minutes'
               GROUP BY v.id, v.total) d;
      SELECT COALESCE(sum(CASE WHEN m.tipo = 'suprimento' THEN m.valor END), 0),
             COALESCE(sum(CASE WHEN m.tipo = 'sangria' THEN m.valor END), 0)
        INTO v_reforcos, v_retiradas
        FROM public.caixa_movimentos m
       WHERE m.tenant_id = v_tenant
         AND m.tipo IN ('sangria', 'suprimento')
         AND m.created_at >= v_inicio;

      v_caixa := jsonb_build_object(
        'aberto', true,
        'aberto_desde', v_sessao,
        'contado_desde', v_inicio,
        'fundo', round(v_fundo, 2),
        'vendas_em_dinheiro', v_dinheiro,
        'reforcos', v_reforcos,
        'retiradas', v_retiradas,
        'esperado_na_gaveta', round(v_fundo, 2) + v_dinheiro + v_reforcos - v_retiradas,
        'vendas_desde_a_abertura', (
          SELECT jsonb_build_object('quantidade', count(*), 'total', COALESCE(sum(s.total), 0))
            FROM public.vendas s
           WHERE s.tenant_id = v_tenant
             AND s.cancelada IS NOT TRUE
             AND s.at >= v_inicio
             AND s.at <= v_agora + interval '10 minutes'));
    ELSE
      v_caixa := jsonb_build_object('aberto', false);
    END IF;
  END IF;

  -- Contas em aberto, com a regra do Financeiro: vencida é a marcada
  -- 'vencido' ou a 'previsto' com a data passada; da semana, a que vence de
  -- hoje até daqui a 6 dias. Só a gerência (a RLS de lancamentos também) com
  -- a permissão Financeiro (A-1); para o resto, marcadas, nunca zeradas.
  IF v_papel IN ('admin', 'gerente') AND v_pode_financeiro IS TRUE THEN
    WITH a AS (
      SELECT l.tipo, left(l.categoria, 60) AS categoria, left(l.descricao, 80) AS descricao, l.valor, l.vencimento,
             (l.status = 'vencido' OR (l.status = 'previsto' AND l.vencimento < v_dia)) AS vencida
        FROM public.lancamentos l
       WHERE l.tenant_id = v_tenant
         AND l.status IN ('previsto', 'vencido')
    ), semana AS (
      SELECT * FROM a WHERE NOT a.vencida AND a.vencimento >= v_dia AND a.vencimento < v_dia + 7
    )
    SELECT jsonb_build_object(
      'a_pagar', jsonb_build_object(
        'vencidas', (SELECT jsonb_build_object('quantidade', count(*), 'total', COALESCE(sum(a.valor), 0)) FROM a WHERE a.tipo = 'despesa' AND a.vencida),
        'vencem_em_7_dias', (SELECT jsonb_build_object('quantidade', count(*), 'total', COALESCE(sum(s.valor), 0)) FROM semana s WHERE s.tipo = 'despesa')),
      'a_receber', jsonb_build_object(
        'vencidas', (SELECT jsonb_build_object('quantidade', count(*), 'total', COALESCE(sum(a.valor), 0)) FROM a WHERE a.tipo = 'receita' AND a.vencida),
        'vencem_em_7_dias', (SELECT jsonb_build_object('quantidade', count(*), 'total', COALESCE(sum(s.valor), 0)) FROM semana s WHERE s.tipo = 'receita')),
      'lista', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('tipo', q.tipo, 'categoria', q.categoria, 'descricao', q.descricao,
                                            'valor', q.valor, 'vencimento', q.vencimento, 'vencida', q.vencida)
                         ORDER BY q.vencida DESC, q.vencimento NULLS LAST, q.tipo, q.valor DESC)
          FROM (SELECT * FROM a
                 WHERE a.vencida OR (a.vencimento >= v_dia AND a.vencimento < v_dia + 7)
                 ORDER BY a.vencida DESC, a.vencimento NULLS LAST, a.tipo, a.valor DESC
                 LIMIT 10) q), '[]'::jsonb)
    ) INTO v_contas;
  ELSE
    v_contas := '{"sem_permissao": true}'::jsonb;
  END IF;

  -- O estoque crítico: no mínimo ou abaixo, só de produto ativo, já com o
  -- nome, do zerado à maior falta em relação ao mínimo (A-4). Da tela Estoque.
  IF v_pode_estoque IS TRUE THEN
    SELECT jsonb_build_object(
      'total', (SELECT count(*)
                  FROM public.estoque e
                  JOIN public.products p ON p.id = e.produto_id
                 WHERE e.tenant_id = v_tenant
                   AND p.tenant_id = v_tenant
                   AND p.active IS TRUE
                   AND e.quantidade <= e.minimo),
      'itens', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('produto_id', s.produto_id, 'nome', s.nome, 'quantidade', s.quantidade, 'minimo', s.minimo) ORDER BY s.ordem)
          FROM (SELECT e.produto_id, left(p.name, 60) AS nome, e.quantidade, e.minimo,
                       row_number() OVER (ORDER BY (e.quantidade <= 0) DESC, e.quantidade / NULLIF(e.minimo, 0) NULLS FIRST, p.name, e.produto_id) AS ordem
                  FROM public.estoque e
                  JOIN public.products p ON p.id = e.produto_id
                 WHERE e.tenant_id = v_tenant
                   AND p.tenant_id = v_tenant
                   AND p.active IS TRUE
                   AND e.quantidade <= e.minimo
                 ORDER BY (e.quantidade <= 0) DESC, e.quantidade / NULLIF(e.minimo, 0) NULLS FIRST, p.name, e.produto_id
                 LIMIT v_limite_estoque) s), '[]'::jsonb)
    ) INTO v_estoque;
  ELSE
    v_estoque := '{"sem_permissao": true}'::jsonb;
  END IF;

  -- Os nomes que o estabelecimento deu às formas de pagamento personalizadas
  -- (config.metodos_custom, a mesma lista que a tela lê), para o Jarvas dizer o
  -- mesmo nome da tela; o renomear mantém o id (ajuste 1 da revisão). Até 100,
  -- o nome cortado em 60; o que estiver fora do formato fica de fora.
  SELECT COALESCE(jsonb_object_agg(g.id, g.rotulo), '{}'::jsonb)
    INTO v_rotulos
    FROM (SELECT f.m ->> 'id' AS id, left(btrim(f.m ->> 'label'), 60) AS rotulo
            FROM public.config c
            CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(c.value) = 'array' THEN c.value ELSE '[]'::jsonb END) AS f(m)
           WHERE c.tenant_id = v_tenant
             AND c.key = 'metodos_custom'
             AND jsonb_typeof(f.m -> 'id') = 'string'
             AND jsonb_typeof(f.m -> 'label') = 'string'
             AND char_length(f.m ->> 'id') BETWEEN 1 AND 200
             AND btrim(f.m ->> 'label') <> ''
           LIMIT 100) g;

  RETURN jsonb_build_object(
    'versao', 1,
    'fuso', v_fuso,
    'agora', v_agora,
    'agora_local', to_char(v_local, 'YYYY-MM-DD"T"HH24:MI:SS'),
    'hoje', to_char(v_hoje, 'YYYY-MM-DD'),
    'ontem', to_char(v_hoje - interval '1 day', 'YYYY-MM-DD'),
    'dia_da_semana', extract(dow FROM v_hoje)::int,
    'periodos', v_periodos,
    'por_dia_do_mes', v_por_dia,
    'caixa', v_caixa,
    'contas', v_contas,
    'estoque_critico', v_estoque,
    'rotulos_de_pagamento', v_rotulos,
    'permissoes', v_permissoes
  );
END;
$$;

REVOKE ALL ON FUNCTION public.jarvas_retrato_do_negocio(timestamptz, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.jarvas_retrato_do_negocio(timestamptz, integer, integer) TO authenticated;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270428_relatorio_vendas_desempate');
