-- ══════════════════════════════════════════════════════════════════
-- 20270221 · O assistente do Jarvas com números certos: o retrato do
--            negócio numa leitura só, e a contagem de uso do Jarvas sem o
--            texto da pergunta. Rodada 221.
--
-- O DEFEITO (A-1, A-2, A-4, A-6 e S-2 do raio-x do Jarvas de 2026-12-20)
-- A jarvas_resumo_vendas (20260709), que dava ao assistente as vendas de 30
-- dias, agrupava o dia com to_char(at) no fuso da sessão do banco, que é UTC:
-- das 21h à meia-noite de Brasília a venda caía no dia seguinte (20 das 70
-- vendas de produção), e o "hoje" carregava a noite de ontem. Somava a venda
-- cancelada no total, na contagem, no dia a dia e nos mais vendidos (cancelar
-- a venda paga marca só vendas.cancelada). E as perguntas de todo dia (quanto
-- tem na gaveta, quanto entrou no Pix, o que vence esta semana, horário
-- fraco) ficavam sem resposta porque o dado não ia junto; para dar nome a 30
-- linhas de estoque, a função de borda lia todos os produtos ativos.
--
-- A CORREÇÃO
-- 1. jarvas_retrato_do_negocio(p_agora, p_limite_produtos, p_limite_estoque),
--    SECURITY INVOKER: a RLS de quem chama vale, e cada leitura filtra também
--    o estabelecimento do login. Recusa sem estabelecimento e com a
--    mensalidade bloqueada (a RLS esvaziaria tudo e o Jarvas diria que não
--    houve venda). Tudo no fuso do estabelecimento (config_delivery.fuso,
--    conferido na lista de fusos do banco; sem ele, America/Sao_Paulo, como o
--    app) e sem venda cancelada:
--    - as janelas do Painel (janelasDoPeriodo): hoje até agora, comparado com
--      o mesmo dia da semana passada até a mesma hora; ontem, comparado com o
--      mesmo dia da semana anterior; a semana desde segunda, comparada com a
--      passada até o mesmo ponto; o mês, comparado com o mês passado até o
--      mesmo dia e hora; e os últimos 30 dias corridos. Em cada uma:
--      faturamento, número de vendas e ticket médio; nas que não são
--      comparação, também por forma de pagamento, por origem (salão ou
--      delivery, vendas.origem), por hora, descontos, itens cancelados das
--      vendas que ficaram, vendas canceladas na janela e os mais vendidos por
--      produto e nome;
--    - o dia a dia do mês, para o melhor dia e a média;
--    - o caixa atual: aberto ou fechado, desde quando, fundo, dinheiro das
--      vendas, reforços, retiradas e o esperado na gaveta, com a conta da
--      registrar_movimento_caixa (20270215, rodadas 211 e 213): fundo lido
--      como o app lê, vendas em dinheiro da sessão sem as canceladas, até o
--      total de cada venda e até agora mais 10 minutos, reforços menos
--      retiradas, desde a abertura (sem sessão válida, desde o começo do dia
--      local);
--    - as contas a pagar e a receber vencidas e que vencem nos próximos 7
--      dias, com a lista (até 10), só para admin e gerente (a RLS de
--      lancamentos já é dessa gente) com a permissão Financeiro, com a regra
--      do Financeiro (resumirContasEmAberto);
--    - o estoque crítico (no mínimo ou abaixo), só de produto ativo, já com o
--      nome, do zerado à maior falta em relação ao mínimo, cortado em 30, com
--      o total;
--    - as formas de pagamento pelo id inteiro, até 30 por janela com quantas
--      houve, e os nomes que o estabelecimento deu às personalizadas
--      (config.metodos_custom), para o Jarvas usar o mesmo nome da tela
--      (ajuste 1 da revisão; 30 desde o ajuste da revisão de segurança, para
--      a função de borda somar pelo nome antes de cortar em 10);
--    - cada bloco só para quem tem a permissão da tela (ajuste da revisão de
--      segurança, A-1: o gerente com o Financeiro desligado lia as contas
--      pela conversa do Jarvas): vendas e dia a dia com Relatórios, caixa com
--      Frente de Caixa, contas com Financeiro e estoque com Estoque. A
--      permissão é lida no cadastro ativo do login neste estabelecimento, como
--      o app lê (mesclarPermissoes) e como a estoque_quem_ajusta confere
--      (20270211): a do funcionário, senão a do cargo no estabelecimento,
--      senão o padrão do cargo (roles.js). Sem a permissão, o bloco vem como
--      {"sem_permissao": true}, nunca vazio nem zerado; sem cadastro, nenhuma.
--      O retrato devolve as permissões lidas (permissoes).
--    O formato está em specs/jarvas-numeros-certos.md; a rodada 217 usa a
--    mesma função nas respostas prontas. A jarvas_resumo_vendas fica: a função
--    de borda publicada ainda a chama até o deploy da nova, e só sai numa
--    migration depois.
--
-- 2. jarvas_contagem_de_uso: por estabelecimento e por dia, quantas perguntas
--    foram resolvidas pelo menu, pela sugestão, recusadas e pela IA, quais
--    perguntas prontas foram tocadas (o código do catálogo, nunca o texto) e
--    os tokens de entrada, saída e cache. Decisão do dono (2026-12-20,
--    decisão 053). RLS com a RESTRICTIVE de isolamento; lê só a gerência do
--    estabelecimento; ninguém escreve direto.
--
-- 3. jarvas_contar_uso: a gravação, só do servidor (service_role). A função
--    de borda grava os tokens de cada pergunta paga; o menu da 217 vai gravar
--    pelo servidor também.
--
-- 4. limpar_jarvas_contagem_de_uso(p_dias): apaga o que passou de 90 dias.
--    O pg_cron roda todo dia às 4h40 de Brasília (7h40 UTC), dez minutos
--    depois da limpeza dos eventos do Jarvas (20270220). Sem o pg_cron (grátis
--    no Supabase: Database, Extensions, pg_cron), a migration aplica do mesmo
--    jeito e só avisa; ligue e reaplique. Na produção ele está ligado.
--
-- Idempotente: CREATE OR REPLACE, IF NOT EXISTS, DROP POLICY IF EXISTS e
-- cron.schedule com o mesmo nome. RODAR DEPOIS do deploy do app e ANTES de
-- publicar a função jarvas-assistente nova (specs/jarvas-numeros-certos.md).
-- ══════════════════════════════════════════════════════════════════

-- ── 1. O retrato do negócio ─────────────────────────────────────────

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
            SELECT jsonb_agg(jsonb_build_object('produto_id', t.produto_id, 'nome', t.nome, 'unidades', t.unidades, 'receita', t.receita) ORDER BY t.receita DESC, t.nome)
              FROM (SELECT i.product_id AS produto_id, left(i.nome, 60) AS nome,
                           sum(i.qtd) AS unidades, round(sum(i.preco * i.qtd), 2) AS receita
                      FROM public.venda_itens i
                      JOIN v ON v.id = i.venda_id
                     WHERE i.tenant_id = v_tenant
                       AND i.cancelado IS NOT TRUE
                     GROUP BY i.product_id, i.nome
                     ORDER BY receita DESC, nome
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

-- ── 2. A contagem de uso, sem o texto da pergunta ───────────────────

CREATE TABLE IF NOT EXISTS public.jarvas_contagem_de_uso (
  tenant_id             uuid    NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  dia                   date    NOT NULL,
  pelo_menu             integer NOT NULL DEFAULT 0 CHECK (pelo_menu >= 0),
  pela_sugestao         integer NOT NULL DEFAULT 0 CHECK (pela_sugestao >= 0),
  recusadas             integer NOT NULL DEFAULT 0 CHECK (recusadas >= 0),
  pela_ia               integer NOT NULL DEFAULT 0 CHECK (pela_ia >= 0),
  perguntas_prontas     jsonb   NOT NULL DEFAULT '{}'::jsonb
                        CHECK (jsonb_typeof(perguntas_prontas) = 'object' AND octet_length(perguntas_prontas::text) <= 16384),
  tokens_entrada        bigint  NOT NULL DEFAULT 0 CHECK (tokens_entrada >= 0),
  tokens_saida          bigint  NOT NULL DEFAULT 0 CHECK (tokens_saida >= 0),
  tokens_cache_lidos    bigint  NOT NULL DEFAULT 0 CHECK (tokens_cache_lidos >= 0),
  tokens_cache_gravados bigint  NOT NULL DEFAULT 0 CHECK (tokens_cache_gravados >= 0),
  atualizado_em         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, dia)
);

COMMENT ON TABLE public.jarvas_contagem_de_uso IS
  'Uso do Jarvas por estabelecimento e por dia (rodada 221, decisão 053): resolvidas pelo menu, pela sugestão, recusadas e pela IA, '
  'o código das perguntas prontas tocadas e os tokens. Nunca o texto da pergunta. Apagada depois de 90 dias.';

ALTER TABLE public.jarvas_contagem_de_uso ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.jarvas_contagem_de_uso FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.jarvas_contagem_de_uso TO authenticated;

DROP POLICY IF EXISTS jarvas_contagem_de_uso_tenant_isolation ON public.jarvas_contagem_de_uso;
CREATE POLICY jarvas_contagem_de_uso_tenant_isolation ON public.jarvas_contagem_de_uso AS RESTRICTIVE FOR ALL
  USING (tenant_id = public.tenant_atual_id())
  WITH CHECK (tenant_id = public.tenant_atual_id());

DROP POLICY IF EXISTS jarvas_contagem_de_uso_select_gerencia ON public.jarvas_contagem_de_uso;
CREATE POLICY jarvas_contagem_de_uso_select_gerencia ON public.jarvas_contagem_de_uso FOR SELECT
  USING ((auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('gerente', 'admin'));

-- ── 3. A gravação, só do servidor ───────────────────────────────────

CREATE OR REPLACE FUNCTION public.jarvas_contar_uso(p_tenant uuid, p_dia date, p_canal text, p_pergunta text DEFAULT NULL, p_tokens_entrada bigint DEFAULT 0, p_tokens_saida bigint DEFAULT 0, p_tokens_cache_lidos bigint DEFAULT 0, p_tokens_cache_gravados bigint DEFAULT 0)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pergunta text := NULLIF(btrim(COALESCE(p_pergunta, '')), '');
BEGIN
  IF p_tenant IS NULL OR p_dia IS NULL THEN
    RAISE EXCEPTION 'A contagem de uso precisa do estabelecimento e do dia.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_canal IS NULL OR p_canal NOT IN ('menu', 'sugestao', 'recusa', 'ia') THEN
    RAISE EXCEPTION 'Canal de uso desconhecido.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- Só o código do catálogo das perguntas prontas, e só no menu e na
  -- sugestão: texto digitado nunca entra (decisão 053).
  IF v_pergunta IS NOT NULL AND (p_canal NOT IN ('menu', 'sugestao') OR v_pergunta !~ '^[a-z][a-z0-9_]{0,59}$') THEN
    RAISE EXCEPTION 'A contagem guarda só o código da pergunta pronta, nunca o texto da pergunta.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  INSERT INTO public.jarvas_contagem_de_uso AS u
         (tenant_id, dia, pelo_menu, pela_sugestao, recusadas, pela_ia, perguntas_prontas,
          tokens_entrada, tokens_saida, tokens_cache_lidos, tokens_cache_gravados)
  VALUES (p_tenant, p_dia,
          (p_canal = 'menu')::int, (p_canal = 'sugestao')::int, (p_canal = 'recusa')::int, (p_canal = 'ia')::int,
          CASE WHEN v_pergunta IS NULL THEN '{}'::jsonb ELSE jsonb_build_object(v_pergunta, 1) END,
          least(greatest(COALESCE(p_tokens_entrada, 0), 0), 10000000),
          least(greatest(COALESCE(p_tokens_saida, 0), 0), 10000000),
          least(greatest(COALESCE(p_tokens_cache_lidos, 0), 0), 10000000),
          least(greatest(COALESCE(p_tokens_cache_gravados, 0), 0), 10000000))
  ON CONFLICT (tenant_id, dia) DO UPDATE SET
    pelo_menu      = u.pelo_menu + EXCLUDED.pelo_menu,
    pela_sugestao  = u.pela_sugestao + EXCLUDED.pela_sugestao,
    recusadas      = u.recusadas + EXCLUDED.recusadas,
    pela_ia        = u.pela_ia + EXCLUDED.pela_ia,
    -- O catálogo tem umas 40 perguntas; o teto de 200 códigos segura a linha
    -- mesmo se o servidor mandar códigos demais.
    perguntas_prontas = CASE
      WHEN v_pergunta IS NULL THEN u.perguntas_prontas
      WHEN u.perguntas_prontas ? v_pergunta OR (SELECT count(*) FROM jsonb_object_keys(u.perguntas_prontas)) < 200
        THEN jsonb_set(u.perguntas_prontas, ARRAY[v_pergunta], to_jsonb(COALESCE((u.perguntas_prontas ->> v_pergunta)::bigint, 0) + 1))
      ELSE u.perguntas_prontas
    END,
    tokens_entrada        = u.tokens_entrada + EXCLUDED.tokens_entrada,
    tokens_saida          = u.tokens_saida + EXCLUDED.tokens_saida,
    tokens_cache_lidos    = u.tokens_cache_lidos + EXCLUDED.tokens_cache_lidos,
    tokens_cache_gravados = u.tokens_cache_gravados + EXCLUDED.tokens_cache_gravados,
    atualizado_em         = now();
END;
$$;

REVOKE ALL ON FUNCTION public.jarvas_contar_uso(uuid, date, text, text, bigint, bigint, bigint, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.jarvas_contar_uso(uuid, date, text, text, bigint, bigint, bigint, bigint) TO service_role;

-- ── 4. A limpeza dos 90 dias ────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.limpar_jarvas_contagem_de_uso(p_dias integer DEFAULT 90)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_apagados integer;
BEGIN
  IF p_dias IS NULL OR p_dias < 30 THEN
    RAISE EXCEPTION 'Limpar exige pelo menos 30 dias de contagem na tabela.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- O dia da contagem é o de Brasília, como o da jarvas_consumir_pergunta.
  DELETE FROM public.jarvas_contagem_de_uso
   WHERE dia < (now() AT TIME ZONE 'America/Sao_Paulo')::date - p_dias;

  GET DIAGNOSTICS v_apagados = ROW_COUNT;
  RETURN v_apagados;
END;
$$;

REVOKE ALL ON FUNCTION public.limpar_jarvas_contagem_de_uso(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.limpar_jarvas_contagem_de_uso(integer) TO service_role;

-- Agendamento diário. Com o mesmo nome, reaplicar só atualiza o agendamento.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('limpar-jarvas-contagem-de-uso', '40 7 * * *', 'SELECT public.limpar_jarvas_contagem_de_uso(90)');
  ELSE
    RAISE NOTICE 'pg_cron não está ligado: a limpeza da contagem de uso do Jarvas não vai rodar sozinha. Ligue em Database, Extensions, pg_cron (grátis) e reaplique esta migration.';
  END IF;
END $$;

SELECT public.vigia_aceitar('20270221_jarvas_retrato_do_negocio');
