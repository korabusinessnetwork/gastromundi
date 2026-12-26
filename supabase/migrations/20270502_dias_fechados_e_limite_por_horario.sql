-- ══════════════════════════════════════════════════════════════════
-- 20270502 · Dias em que a loja não abre e limite de pedidos agendados por
--            horário (rodada 321, specs/dias-fechados-e-limite-por-horario.md)
--
-- O QUE FALTAVA
-- Com o horário automático e o agendamento ligados (20270420), o cliente marcava
-- na noite de 24/12 um pedido para as 11:30 de 25/12: a loja não tinha como dizer
-- que não abre no feriado. E trinta clientes podiam marcar o mesmo horário.
--
-- O QUE MUDA
-- 1. config_delivery.dias_fechados: os períodos em que a loja não abre,
--    [{"de": "2027-12-25", "ate": "2027-12-25"}], no calendário da loja.
--    POR QUE UMA COLUNA, e não um campo dentro de horario: as telas gravam o
--    horario inteiro e o limpam antes (normalizarHorario), então uma aba na
--    versão anterior que salvasse o horário apagaria os dias fechados.
-- 2. config_delivery.agendar_limite: quantos pedidos agendados cabem no mesmo
--    horário. Nulo é sem limite, e é como nasce.
-- 3. delivery_aberto_agora (a da 20260903), delivery_janelas e delivery_abertura
--    (as da 20270420) passam a saber do dia fechado. As assinaturas não mudam: os
--    dias vão junto do horário, na chave 'fechados', que a
--    delivery_horario_com_fechados põe. Só a cardapio_publico e a
--    criar_pedido_delivery chamam essas três, e as duas juntam antes de tudo.
-- 4. A próxima abertura é procurada em pouco mais de um ano, e não em sete dias:
--    com férias marcadas ela fica longe.
-- 5. cardapio_publico (a da 20270420): com limite, o horário cheio sai de
--    'janelas', que continua sendo só o que dá para marcar, e vai em 'lotados'.
--    A vitrine na versão anterior não conhece a chave e não oferece o cheio.
-- 6. criar_pedido_delivery (a da 20270420): conta o horário dentro da fila da loja,
--    que já existia, e recusa o que passaria do limite.
-- 7. Gravar em config_delivery passa a exigir a gestão ativa agora no cadastro (seção
--    9): quem foi desligado marcava meses de dias fechados com o acesso antigo, e o que
--    ele gravou ficava.
--
-- O QUE É O DIA FECHADO
-- É a abertura daquele dia que não acontece. A faixa que começou na véspera e
-- virou a noite continua até fechar, na madrugada do dia fechado; e a madrugada
-- seguinte, que seria da faixa do dia fechado, fica fechada.
-- Só vale com o horário automático governando. Na mão, quem abre e fecha é a
-- pessoa, e config_delivery.aberto manda, como sempre.
--
-- O QUE CONTINUA IGUAL
-- - Loja sem dia marcado e sem limite: o cardápio e o pedido respondem o mesmo.
-- - Marcar um dia não cancela nem muda pedido nenhum.
-- - A aba do painel na versão anterior, que não sabe do dia fechado, grava
--   aberto = true nesse dia. Com o horário automático ligado esse campo não decide
--   nada, e o cardápio continua fechado.
--
-- RLS: nenhuma tabela nova. As duas colunas entram em config_delivery, que já tem a
-- RESTRICTIVE de isolamento e ganha as três travas da gestão ativa (seção 9). As
-- funções de dentro ficam fechadas para a API.
--
-- ORDEM DE PUBLICAÇÃO: o app antes, a migration depois. Ver o spec, seção 7.
--
-- Precisa da 20260903, da 20270420 e da 20270313, já aplicadas: a gestão ativa é a
-- função desta última. Idempotente.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. As colunas ──────────────────────────────────────────────────
-- Mudar a tabela pede ela só para si, e quem abre o cardápio espera junto. A
-- espera é de no máximo meio segundo: se vier "canceling statement due to lock
-- timeout", nada mudou, e é só rodar de novo.
-- A forma dos períodos é conferida aqui porque é o cardápio público que os lê, e
-- comparando texto: com as datas escritas sempre do mesmo jeito, a ordem do texto é
-- a do calendário, e nenhuma leitura converte nada. A regra é a mesma do app
-- (normalizarDiasFechados): todo item da lista é um período de duas datas em ordem, e
-- as duas existem. O .datetime recusa o 31 de fevereiro, e a forma recusa o dia e o
-- mês 00, que ele leria como 01, e o ano antes do 1000: no 0000 ele aceita até o 31 de
-- fevereiro, e o período fecharia o cardápio sem aparecer em nenhuma tela da loja.
DO $colunas$
DECLARE
  v_espera text := current_setting('lock_timeout');
BEGIN
  PERFORM set_config('lock_timeout', '500ms', true);

  ALTER TABLE public.config_delivery
    ADD COLUMN IF NOT EXISTS dias_fechados  jsonb NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS agendar_limite smallint;
  ALTER TABLE public.config_delivery
    DROP CONSTRAINT IF EXISTS config_delivery_dias_fechados_valido,
    DROP CONSTRAINT IF EXISTS config_delivery_agendar_limite_valido;
  ALTER TABLE public.config_delivery
    ADD CONSTRAINT config_delivery_dias_fechados_valido
    CHECK (CASE WHEN jsonb_typeof(dias_fechados) = 'array'
             THEN jsonb_array_length(dias_fechados) <= 60
                  AND jsonb_array_length(dias_fechados) = jsonb_array_length(jsonb_path_query_array(dias_fechados, 'strict $[*] ? (
                        @.de like_regex "^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$"
                        && @.ate like_regex "^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$"
                        && @.de.datetime("YYYY-MM-DD") <= @.ate.datetime("YYYY-MM-DD"))'))
             ELSE false END),
    ADD CONSTRAINT config_delivery_agendar_limite_valido
    CHECK (agendar_limite IS NULL OR agendar_limite IN (1, 2, 3, 5, 10, 15, 20));

  -- Só os agendados entram: é por aqui que se conta quantos há em cada horário, a
  -- cada leitura do cardápio da loja que tem limite.
  CREATE INDEX IF NOT EXISTS delivery_pedidos_agendado_para_idx
    ON public.delivery_pedidos (tenant_id, agendado_para)
    WHERE agendado_para IS NOT NULL;

  PERFORM set_config('lock_timeout', v_espera, true);
END
$colunas$;

COMMENT ON COLUMN public.config_delivery.dias_fechados IS
  'Os dias em que a loja não abre, em períodos {"de", "ate"} (AAAA-MM-DD, os dois inclusive), no calendário da loja. Só valem com o horário automático ligado. Marcar não cancela pedido agendado.';
COMMENT ON COLUMN public.config_delivery.agendar_limite IS
  'Quantos pedidos agendados cabem no mesmo horário, contando os que não foram cancelados. Nulo é sem limite.';

-- ── 2. O dia fechado ───────────────────────────────────────────────
-- Os períodos vão dentro do horário, na chave 'fechados', para quem decide com ele
-- decidir com os dois. A coluna sempre manda: o que alguém tivesse gravado com esse
-- nome dentro de horario é trocado por ela.
CREATE OR REPLACE FUNCTION public.delivery_horario_com_fechados(p_horario jsonb, p_fechados jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE WHEN jsonb_typeof(p_horario) = 'object'
              THEN p_horario || jsonb_build_object('fechados', p_fechados)
              ELSE p_horario END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_dia_fechado(p_horario jsonb, p_dia date)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_horario -> 'fechados') = 'array'
                                     THEN p_horario -> 'fechados' ELSE '[]'::jsonb END) f
     WHERE to_char(p_dia::timestamp, 'YYYY-MM-DD') COLLATE "C" BETWEEN f ->> 'de' AND f ->> 'ate');
$$;

COMMENT ON FUNCTION public.delivery_dia_fechado(jsonb, date) IS
  'A loja marcou que não abre neste dia? Lê a chave fechados, que delivery_horario_com_fechados põe no horário. O que fecha é a abertura do dia: a faixa da véspera que virou a noite continua valendo.';

-- ── 3. Aberta agora? ───────────────────────────────────────────────
-- Vem de 20260903 (a única definição). Entra só o bloco do dia fechado.
CREATE OR REPLACE FUNCTION public.delivery_aberto_agora(
  p_horario jsonb,
  p_aberto  boolean,
  p_fuso    text        DEFAULT 'America/Sao_Paulo',
  p_agora   timestamptz DEFAULT now()
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_manual    boolean := COALESCE(p_aberto, false);
  v_dias      int[];
  v_abre      int[];
  v_fecha     int[];
  v_qtd       int;
  v_furadas   int;
  v_local     timestamp;
  v_dia       int;
  v_ontem     int;
  v_minutos   int;
  v_i         int;
BEGIN
  -- auto: no app é `h.auto === true` — estritamente o booleano verdadeiro.
  IF COALESCE(p_horario -> 'auto', 'null'::jsonb) <> 'true'::jsonb THEN
    RETURN v_manual;
  END IF;

  -- dias: só inteiros de 0 (domingo) a 6, sem repetição — como normalizarHorario.
  -- Só aceita número: a coluna é escrita exclusivamente por normalizarHorario,
  -- que sempre grava inteiros. Lixo escrito à mão cai fora, e se cair tudo a
  -- lista fica vazia — o agendamento não governa e o manual continua valendo,
  -- que é o lado seguro.
  SELECT COALESCE(array_agg(DISTINCT n::int), ARRAY[]::int[])
    INTO v_dias
  FROM (
    SELECT (e #>> '{}')::numeric AS n
    FROM jsonb_array_elements(
           CASE WHEN jsonb_typeof(p_horario -> 'dias') = 'array'
                THEN p_horario -> 'dias' ELSE '[]'::jsonb END) e
    WHERE jsonb_typeof(e) = 'number'
  ) s
  WHERE n = trunc(n) AND n BETWEEN 0 AND 6;

  -- faixas: a lista nova, ou a janela única do formato legado (abre/fecha no
  -- topo do objeto). A hora é normalizada ANTES do descarte, como em
  -- normalizarFaixas: faixa cujas duas pontas não viram hora válida é ruído de
  -- edição e sai da lista; faixa com uma ponta só fica e invalida o conjunto.
  SELECT COALESCE(array_agg(a ORDER BY o), ARRAY[]::int[]),
         COALESCE(array_agg(b ORDER BY o), ARRAY[]::int[]),
         count(*)::int,
         count(*) FILTER (WHERE a IS NULL OR b IS NULL OR a = b)::int
    INTO v_abre, v_fecha, v_qtd, v_furadas
  FROM (
    SELECT public.hhmm_para_minutos(f ->> 'abre') AS a,
           public.hhmm_para_minutos(f ->> 'fecha') AS b,
           o
    FROM jsonb_array_elements(
           CASE
             WHEN jsonb_typeof(p_horario -> 'faixas') = 'array'
               THEN p_horario -> 'faixas'
             WHEN p_horario ? 'abre' OR p_horario ? 'fecha'
               THEN jsonb_build_array(jsonb_build_object(
                      'abre',  p_horario -> 'abre',
                      'fecha', p_horario -> 'fecha'))
             ELSE '[]'::jsonb
           END) WITH ORDINALITY AS t(f, o)
    WHERE jsonb_typeof(f) = 'object'
  ) k
  WHERE a IS NOT NULL OR b IS NOT NULL;

  -- Incompleto ⇒ não governa: não fecha a loja por engano.
  IF cardinality(v_dias) = 0 OR v_qtd = 0 OR v_furadas > 0 THEN
    RETURN v_manual;
  END IF;

  v_local   := timezone(public.fuso_valido(p_fuso), p_agora);
  v_dia     := EXTRACT(DOW  FROM v_local)::int;   -- 0=domingo, igual a getDay()
  v_ontem   := (v_dia + 6) % 7;
  v_minutos := EXTRACT(HOUR FROM v_local)::int * 60
             + EXTRACT(MINUTE FROM v_local)::int;

  -- O dia em que a loja não abre (20270502): sem dia da semana, nenhuma faixa
  -- que começaria nele vale. A que começou na véspera e virou a noite é da
  -- véspera, e continua até a hora de fechar.
  IF public.delivery_dia_fechado(p_horario, v_local::date) THEN
    v_dia := NULL;
  END IF;
  IF public.delivery_dia_fechado(p_horario, v_local::date - 1) THEN
    v_ontem := NULL;
  END IF;

  FOR v_i IN 1..v_qtd LOOP
    IF v_fecha[v_i] > v_abre[v_i] THEN
      -- Janela no mesmo dia: [abre, fecha).
      IF v_dia = ANY(v_dias)
         AND v_minutos >= v_abre[v_i]
         AND v_minutos <  v_fecha[v_i] THEN
        RETURN true;
      END IF;
    ELSE
      -- Janela que vira a meia-noite: o trecho de hoje até 00:00, mais a
      -- madrugada de hoje se ONTEM era dia de atendimento.
      IF (v_dia   = ANY(v_dias) AND v_minutos >= v_abre[v_i])
         OR (v_ontem = ANY(v_dias) AND v_minutos < v_fecha[v_i]) THEN
        RETURN true;
      END IF;
    END IF;
  END LOOP;

  RETURN false;
END;
$$;

-- ── 4. Que horários dá para marcar ─────────────────────────────────
-- Vem de 20270420 (a única definição). Entra só a linha do dia fechado, que olha o
-- dia em que a faixa começa.
CREATE OR REPLACE FUNCTION public.delivery_janelas(
  p_horario jsonb,
  p_preparo integer,
  p_dias    integer,
  p_agora   timestamp
)
RETURNS SETOF timestamp
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT DISTINCT j.em
    FROM public.delivery_faixas_do_horario(p_horario) f
   CROSS JOIN generate_series(-1, 7) d
   CROSS JOIN generate_series(0, 95) meia
   CROSS JOIN LATERAL (SELECT (p_agora::date + d)::timestamp + make_interval(mins => meia * 30) AS em) j
   WHERE EXTRACT(DOW FROM p_agora::date + d)::int = f.dia
     AND meia * 30 - f.abre >= GREATEST(COALESCE(p_preparo, 30), 0)
     AND meia * 30 < f.fecha
     AND j.em > p_agora
     AND NOT public.delivery_dia_fechado(p_horario, p_agora::date + d)
     AND j.em - make_interval(mins => GREATEST(COALESCE(p_preparo, 30), 0)) > p_agora - interval '5 minutes'
     AND j.em::date <= p_agora::date + p_dias;
$$;

-- ── 5. Quando abre ─────────────────────────────────────────────────
-- Vem de 20270420 (a única definição). Entra a linha do dia fechado, e a procura vai
-- além de um ano: a tela marca até um ano à frente. Sem nenhuma abertura nesse
-- tempo, a resposta é a de quem não tem horário automático: nula.
CREATE OR REPLACE FUNCTION public.delivery_abertura(
  p_horario jsonb,
  p_fuso    text,
  p_preparo integer,
  p_dias    integer,
  p_agora   timestamptz DEFAULT now()
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_agora timestamp := timezone(public.fuso_valido(p_fuso), p_agora);
  v_abre  timestamp;
  -- Sem dia fechado, a próxima abertura está no máximo a sete dias, e não se procura
  -- além disso.
  v_ate   integer := CASE WHEN COALESCE(p_horario -> 'fechados', '[]'::jsonb) = '[]'::jsonb THEN 7 ELSE 400 END;
BEGIN
  SELECT min(a.em) INTO v_abre
    FROM public.delivery_faixas_do_horario(p_horario) f
   CROSS JOIN generate_series(0, 400) d
   CROSS JOIN LATERAL (SELECT (v_agora::date + d)::timestamp + make_interval(mins => f.abre) AS em) a
   WHERE EXTRACT(DOW FROM v_agora::date + d)::int = f.dia
     AND a.em > v_agora
     AND d <= v_ate
     AND NOT public.delivery_dia_fechado(p_horario, v_agora::date + d);
  IF v_abre IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN public.delivery_dia_e_hora(v_abre) || jsonb_build_object(
    'hoje', to_char(v_agora, 'YYYY-MM-DD'),
    'janelas', (
      SELECT jsonb_agg(jsonb_build_object('dia', x.dia, 'horas', x.horas) ORDER BY x.dia)
        FROM (SELECT to_char(j, 'YYYY-MM-DD') AS dia, jsonb_agg(to_char(j, 'HH24:MI') ORDER BY j) AS horas
                FROM public.delivery_janelas(p_horario, p_preparo, p_dias, v_agora) j
               GROUP BY 1) x)
  );
END;
$$;

-- ── 6. O horário cheio ─────────────────────────────────────────────
-- Tira de 'janelas' os horários que já têm p_limite pedidos e os devolve em
-- 'lotados', no mesmo formato. Não diz quantos pedidos há nem quantos cabem. A
-- conta é a mesma da criar_pedido_delivery: o que não foi cancelado, começado ou
-- não.
CREATE OR REPLACE FUNCTION public.delivery_separar_lotados(p_abertura jsonb, p_tenant uuid, p_limite integer, p_fuso text)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH cheios AS (
    SELECT public.delivery_dia_e_hora(timezone((SELECT public.fuso_valido(p_fuso)), p.agendado_para)) AS marcado
      FROM public.delivery_pedidos p
     WHERE p.tenant_id = p_tenant AND p.agendado_para > now() AND p.status <> 'cancelado'
     GROUP BY p.agendado_para
    HAVING count(*) >= p_limite
  ), horas AS (
    SELECT d ->> 'dia' AS dia, h AS hora,
           jsonb_build_object('dia', d ->> 'dia', 'hora', h) IN (SELECT marcado FROM cheios) AS lotado
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_abertura -> 'janelas') = 'array'
                                     THEN p_abertura -> 'janelas' ELSE '[]'::jsonb END) d
     CROSS JOIN LATERAL jsonb_array_elements_text(d -> 'horas') h
  ), dias AS (
    SELECT dia, lotado, jsonb_agg(hora ORDER BY hora) AS horas FROM horas GROUP BY dia, lotado
  )
  SELECT CASE WHEN EXISTS (SELECT 1 FROM dias WHERE lotado)
    THEN p_abertura || jsonb_build_object(
      'janelas', (SELECT jsonb_agg(jsonb_build_object('dia', dia, 'horas', horas) ORDER BY dia) FROM dias WHERE NOT lotado),
      'lotados', (SELECT jsonb_agg(jsonb_build_object('dia', dia, 'horas', horas) ORDER BY dia) FROM dias WHERE lotado))
    ELSE p_abertura END;
$$;

COMMENT ON FUNCTION public.delivery_separar_lotados(jsonb, uuid, integer, text) IS
  'Cardápio online com limite de pedidos por horário: os horários cheios saem de janelas e vão em lotados.';

-- CREATE OR REPLACE mantém as permissões de quem já existia. As novas nascem abertas,
-- e fecham aqui; as outras são repetidas para não depender disso.
REVOKE ALL ON FUNCTION public.delivery_horario_com_fechados(jsonb, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delivery_dia_fechado(jsonb, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delivery_separar_lotados(jsonb, uuid, integer, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delivery_janelas(jsonb, integer, integer, timestamp) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delivery_abertura(jsonb, text, integer, integer, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.delivery_aberto_agora(jsonb, boolean, text, timestamptz) FROM PUBLIC;

-- ── 7. O cardápio ──────────────────────────────────────────────────
-- Vem de 20270420 (a última definição). Entram os dias fechados junto do horário e o
-- bloco do horário cheio.
CREATE OR REPLACE FUNCTION public.cardapio_publico(p_slug text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
  v_tenant uuid := public.delivery_tenant_por_slug(p_slug);
  v_cfg    public.config_delivery;
  v_recebe boolean;
  v_result jsonb;
BEGIN
  IF v_tenant IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_cfg FROM public.config_delivery WHERE tenant_id = v_tenant;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Os dias em que a loja não abre (20270502) vão junto com o horário: tudo que
  -- decide daqui para baixo lê os dois.
  v_cfg.horario := public.delivery_horario_com_fechados(v_cfg.horario, v_cfg.dias_fechados);

  v_recebe := public.assinatura_ativa(v_tenant) IS TRUE;

  SELECT jsonb_build_object(
    'aberto',            public.delivery_aberto_agora(
                           v_cfg.horario, v_cfg.aberto, v_cfg.fuso),
    'recebe_pedidos',    v_recebe,
    'pedido_minimo',     COALESCE(v_cfg.pedido_minimo, 0),
    'tempo_preparo_min', COALESCE(v_cfg.tempo_preparo_min, 30),
    'permite_retirada',  COALESCE(v_cfg.permite_retirada, false)
                           AND NULLIF(btrim(COALESCE(v_cfg.endereco_origem, '')), '') IS NOT NULL,
    'endereco_retirada', NULLIF(btrim(COALESCE(v_cfg.endereco_origem, '')), ''),
    'produtos', COALESCE((
      SELECT jsonb_agg(prod ORDER BY prod->>'categoria', (prod->>'ordem')::int, prod->>'nome')
      FROM (
        SELECT jsonb_build_object(
          'produto_id', p.id,
          'nome',       p.name,
          'preco',      p.price,
          'categoria',  p.category,
          'emoji',      p.emoji,
          'foto_url',   pd.foto_url,
          'descricao',  pd.descricao,
          'ordem',      pd.ordem,
          'grupos', COALESCE((
            SELECT jsonb_agg(g_json ORDER BY g_ordem)
            FROM (
              SELECT public.montar_grupo_delivery(pg.grupo_id, v_tenant, 0) AS g_json,
                     pg.ordem AS g_ordem
              FROM public.produto_grupos pg
              WHERE pg.produto_id = p.id AND pg.tenant_id = v_tenant
            ) gg
            WHERE g_json IS NOT NULL
          ), '[]'::jsonb)
          || COALESCE((
            SELECT jsonb_agg(g_json ORDER BY g_ordem)
            FROM (
              SELECT public.montar_grupo_escolha_delivery(ge.id, v_tenant) AS g_json,
                     ge.ordem AS g_ordem
              FROM public.grupos_escolha ge
              WHERE ge.produto_id = p.id AND ge.tenant_id = v_tenant
            ) ge2
            WHERE g_json IS NOT NULL
          ), '[]'::jsonb)
        ) AS prod
        FROM public.products p
        JOIN public.produto_delivery pd
          ON pd.produto_id = p.id AND pd.tenant_id = v_tenant
        WHERE p.tenant_id = v_tenant
          AND p.active
          AND NOT public.produto_acabou(p.id, v_tenant)
          AND pd.disponivel
          AND NOT public.categoria_interna(p.category)
          AND COALESCE(p.price, 0) > 0
        OFFSET 0
      ) sub
    ), '[]'::jsonb),
    'combos', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'combo_id', cb.id,
        'nome',     cb.nome,
        'preco',    cb.preco_total,
        'foto_url', NULLIF(btrim(COALESCE(cb.foto_url, '')), ''),
        'descricao', NULLIF(btrim(COALESCE(cb.descricao, '')), ''),
        'inclui',   COALESCE((
          SELECT jsonb_agg(jsonb_build_object('nome', x.nome, 'qtd', x.qtd)
                           ORDER BY x.ordem, x.nome)
          FROM (
            SELECT 0 AS ordem, pp.name AS nome, 1 AS qtd
            FROM public.products pp
            WHERE pp.id = cb.item_principal_id AND pp.tenant_id = v_tenant
            UNION ALL
            SELECT 1, pp.name, cp.quantidade
            FROM public.combo_produtos cp
            JOIN public.products pp
              ON pp.id = cp.produto_id AND pp.tenant_id = v_tenant
            WHERE cp.combo_id = cb.id
            UNION ALL
            SELECT 2, s.nome, cs.quantidade
            FROM public.combo_subprodutos cs
            JOIN public.subprodutos s
              ON s.id = cs.subproduto_id AND s.tenant_id = v_tenant
            WHERE cs.combo_id = cb.id
          ) x
        ), '[]'::jsonb),
        'grupos',   COALESCE((
          SELECT jsonb_agg(g_json ORDER BY g_ordem, g_nome)
          FROM (
            SELECT public.montar_grupo_escolha_delivery(ge.id, v_tenant) AS g_json,
                   ge.ordem AS g_ordem, ge.nome AS g_nome
            FROM public.grupos_escolha ge
            WHERE ge.combo_id = cb.id AND ge.tenant_id = v_tenant
          ) gc
          WHERE g_json IS NOT NULL
        ), '[]'::jsonb)
      ) ORDER BY cb.nome)
      FROM public.combos cb
      WHERE cb.tenant_id = v_tenant AND cb.ativo
        AND NOT public.combo_indisponivel(cb.id, v_tenant)
        AND NOT public.combo_acabou(cb.id, v_tenant)
        AND COALESCE(cb.preco_total, 0) > 0
    ), '[]'::jsonb)
  ) INTO v_result;

  -- Fechada (20270420): quando abre e, com o agendamento ligado, os horários
  -- que o cliente pode marcar. Com a loja aberta a chave nem vem.
  IF v_result -> 'aberto' = 'false'::jsonb THEN
    v_result := v_result || jsonb_build_object('abertura', public.delivery_abertura(
      v_cfg.horario, v_cfg.fuso, v_cfg.tempo_preparo_min, v_cfg.agendar_dias));
    -- Com limite por horário (20270502), o cheio sai do que dá para marcar e vai
    -- à parte, para o cliente ler que lotou.
    IF v_cfg.agendar_limite IS NOT NULL THEN
      v_result := v_result || jsonb_build_object('abertura', public.delivery_separar_lotados(
        v_result -> 'abertura', v_tenant, v_cfg.agendar_limite, v_cfg.fuso));
    END IF;
  END IF;

  RETURN v_result;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.cardapio_publico(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cardapio_publico(text) TO anon, authenticated;

-- ── 8. O pedido ────────────────────────────────────────────────────
-- Vem de 20270420 (a última definição). Entram os dias fechados junto do horário e a
-- conferência do horário cheio, dentro da fila da loja.
CREATE OR REPLACE FUNCTION public.criar_pedido_delivery(p_slug text, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $$
DECLARE
  v_tenant     uuid := public.delivery_tenant_por_slug(p_slug);
  -- Tetos. Linhas e unidades são os mesmos dos gatilhos de 20260905, que
  -- só agem no INSERT, depois dos laços; aqui eles chegam antes.
  c_teto_linhas  CONSTANT integer := 100;
  c_teto_item    CONSTANT integer := 500;
  c_teto_opcoes  CONSTANT integer := 100;
  -- Porções de UMA opção. Não é regra de cardápio (essa é o máximo do
  -- grupo, conferido adiante): é só a trava contra número absurdo, o mesmo
  -- teto do item, e a vitrine para o "+" da opção nele.
  c_teto_porcoes CONSTANT integer := 500;
  c_uuid       CONSTANT text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_cfg        public.config_delivery;
  v_item       jsonb;
  v_prod       public.products;
  v_combo      public.combos;
  -- Dono das escolhas do item: o produto OU o combo (o outro fica NULL).
  v_dono_prod  bigint;
  v_dono_combo uuid;
  v_nome       text;
  v_preco_base numeric;
  v_preco_unit numeric;
  v_qtd        integer;
  v_comp_ids   uuid[];
  -- As opções escolhidas DESTE item, já normalizadas: id (texto) → quantas.
  -- A lista crua aceita as duas formas, o id solto de sempre e
  -- { "id": ..., "qtd": n }, porque o navegador guarda o app em cache.
  v_opcoes     jsonb;
  -- A lista de escolhas como veio (já conferida na forma) e a lista que o
  -- servidor cobrou, normalizada, que é o que fica gravado no item.
  v_compl      jsonb;
  v_lista      jsonb;
  v_opcao_ruim boolean;
  v_maior_qtd  integer;
  v_comp_soma  numeric;
  v_comp_nomes text;
  v_comp_validos integer;
  v_grupo_ids  uuid[];
  v_grp        record;
  v_grp_qtd    integer;
  v_esc_ids    uuid[];
  v_cat_ids    bigint[];
  v_esc_soma   numeric;
  v_esc_nomes  text;
  v_esc_validos integer;
  v_ge         record;
  v_ge_preco   numeric;
  v_ge_qtd     integer;
  v_escolhas   text;
  v_linhas     jsonb := '[]'::jsonb;
  v_subtotal   numeric := 0;
  v_taxa_res   jsonb;
  v_taxa       numeric;
  v_lat        numeric;
  v_lng        numeric;
  v_km         numeric;
  v_motivo     text;
  v_forma      text;
  v_cartao_tipo text;
  v_endereco   text;
  v_retirada   boolean;
  v_dispositivo uuid;
  v_dispositivo_hash text;
  v_telefone   text;
  v_nascimento date;
  v_agora      timestamptz := now();
  v_pending_items jsonb := '[]'::jsonb;
  v_pedido     public.delivery_pedidos;
  v_numero     text;
  v_pending_id text;
  v_obs_txt    text;
  v_try        integer;
  v_fuso       text;
  v_dia        text;
  v_seq        integer;
  -- O agendado (20270420): a hora marcada, na hora da loja e no instante, e a
  -- comanda pronta, que vai para a cozinha agora ou fica guardada no pedido.
  v_marcado    timestamp;
  v_agendado_para timestamptz;
  v_comanda    jsonb;
BEGIN
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'Estabelecimento não encontrado.';
  END IF;

  -- Antes de tudo, e antes da recusa do horário (20270201).
  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RAISE EXCEPTION 'Este estabelecimento não está recebendo pedidos pelo cardápio online agora.'
      USING ERRCODE = 'GMV01';
  END IF;

  SELECT * INTO v_cfg FROM public.config_delivery WHERE tenant_id = v_tenant;
  -- Os dias em que a loja não abre (20270502) vão junto com o horário: tudo que
  -- decide daqui para baixo lê os dois.
  v_cfg.horario := public.delivery_horario_com_fechados(v_cfg.horario, v_cfg.dias_fechados);

  v_fuso := public.fuso_valido(v_cfg.fuso);

  -- Com horário marcado (20270420), vale só o que a loja ofereceu, comparado
  -- como texto com a mesma lista do cardápio: nada do que veio é convertido. Não
  -- importa se a loja abriu nesse meio tempo, o que o cliente marcou para depois
  -- nunca vai para agora. Sem horário marcado, a loja fechada recusa como sempre.
  IF jsonb_typeof(COALESCE(p_payload -> 'agendar_para', 'null'::jsonb)) <> 'null' THEN
    SELECT j INTO v_marcado
      FROM public.delivery_janelas(v_cfg.horario, v_cfg.tempo_preparo_min, v_cfg.agendar_dias, timezone(v_fuso, now())) j
     WHERE public.delivery_dia_e_hora(j) = p_payload -> 'agendar_para';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Esse horário não está mais disponível. Escolha outro horário para agendar.'
        USING ERRCODE = 'GMV02';
    END IF;
    v_agendado_para := timezone(v_fuso, v_marcado);
  ELSE
    IF NOT COALESCE(public.delivery_aberto_agora(v_cfg.horario, v_cfg.aberto, v_fuso), false) THEN
      RAISE EXCEPTION 'Estabelecimento fechado para pedidos no momento.';
    END IF;
  END IF;

  v_forma := p_payload -> 'pagamento' ->> 'forma';
  IF NOT COALESCE(v_forma IN ('dinheiro', 'pix', 'cartao'), false) THEN
    RAISE EXCEPTION 'Forma de pagamento inválida.';
  END IF;

  -- Crédito ou débito (C1). Só vale para cartão; nas outras formas é
  -- ignorado. Sem o campo (vitrine antiga em cache) grava NULL: o painel
  -- lida com o pedido sem o tipo, e recusar derrubaria o pedido de quem só
  -- está com a tela velha aberta.
  IF v_forma = 'cartao' THEN
    v_cartao_tipo := NULLIF(lower(btrim(COALESCE(p_payload -> 'pagamento' ->> 'cartao_tipo', ''))), '');
    IF v_cartao_tipo IS NOT NULL AND v_cartao_tipo NOT IN ('credito', 'debito') THEN
      RAISE EXCEPTION 'Escolha se o cartão é de crédito ou de débito.';
    END IF;
  END IF;

  BEGIN
    v_dispositivo := NULLIF(btrim(COALESCE(p_payload ->> 'dispositivo_id', '')), '')::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    v_dispositivo := NULL;
  END;
  -- Só a impressão por estabelecimento vai para o pedido (20270207): o id
  -- cru não é gravado, e a impressão desta loja não serve em outra.
  v_dispositivo_hash := public.delivery_dispositivo_hash(v_dispositivo, v_tenant);

  v_telefone := regexp_replace(COALESCE(p_payload -> 'cliente' ->> 'telefone', ''), '\D', '', 'g');
  BEGIN
    v_nascimento := NULLIF(btrim(COALESCE(p_payload -> 'cliente' ->> 'data_nascimento', '')), '')::date;
  EXCEPTION WHEN others THEN
    v_nascimento := NULL;
  END;
  IF v_nascimento IS NOT NULL
     AND (v_nascimento > CURRENT_DATE OR v_nascimento < CURRENT_DATE - INTERVAL '120 years') THEN
    v_nascimento := NULL;
  END IF;

  IF NOT public.telefone_br_valido(v_telefone) THEN
    RAISE EXCEPTION 'Informe um telefone válido com DDD para o estabelecimento falar com você.';
  END IF;

  v_retirada := COALESCE(p_payload -> 'entrega' ->> 'tipo', 'entrega') = 'retirada';

  IF v_retirada THEN
    IF NOT COALESCE(v_cfg.permite_retirada, false) THEN
      RAISE EXCEPTION 'Este estabelecimento não aceita retirada no local.';
    END IF;
    v_endereco := COALESCE(
      NULLIF(btrim(COALESCE(v_cfg.endereco_origem, '')), ''),
      'Retirada no local'
    );
    v_taxa := 0;
  ELSE
    v_endereco := NULLIF(btrim(p_payload -> 'entrega' ->> 'endereco'), '');
    IF v_endereco IS NULL THEN
      RAISE EXCEPTION 'Endereço de entrega é obrigatório.';
    END IF;
  END IF;

  -- IS DISTINCT FROM: sem a lista, `<> 'array'` dava NULL e o pedido
  -- seguia vazio.
  IF jsonb_typeof(p_payload -> 'itens') IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_payload -> 'itens') = 0 THEN
    RAISE EXCEPTION 'Pedido sem itens.';
  END IF;
  IF jsonb_array_length(p_payload -> 'itens') > c_teto_linhas THEN
    RAISE EXCEPTION 'Pedido com itens demais (máximo % linhas).', c_teto_linhas;
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_payload -> 'itens')
  LOOP
    v_comp_soma := 0;
    v_comp_nomes := NULL;
    v_comp_ids := NULL;
    v_opcoes := '{}'::jsonb;
    v_lista := '[]'::jsonb;
    v_esc_ids := NULL;
    v_cat_ids := NULL;
    v_esc_soma := 0;
    v_esc_nomes := NULL;
    v_escolhas := NULL;
    v_grupo_ids := NULL;
    v_dono_prod := NULL;
    v_dono_combo := NULL;

    -- ── O item: produto ou combo, sempre deste estabelecimento ─────
    -- O id só é convertido quando tem a forma certa: texto qualquer viraria
    -- erro de conversão, e o cliente leria o recado genérico.
    IF v_item ? 'combo_id' AND NULLIF(v_item->>'combo_id','') IS NOT NULL THEN
      SELECT * INTO v_combo
      FROM public.combos
      WHERE id = CASE WHEN btrim(v_item->>'combo_id') ~ c_uuid
                      THEN btrim(v_item->>'combo_id')::uuid END
        AND tenant_id = v_tenant;
      -- Combo desativado responde como o que não existe: o nome só sai na
      -- recusa de combo que está ativo (e que por isso esteve na vitrine).
      IF NOT FOUND OR NOT v_combo.ativo THEN
        RAISE EXCEPTION 'Um item da sacola não está mais no cardápio. Tire da sacola para continuar.';
      END IF;
      IF public.combo_indisponivel(v_combo.id, v_tenant)
         OR public.combo_acabou(v_combo.id, v_tenant)
         OR COALESCE(v_combo.preco_total, 0) <= 0 THEN
        RAISE EXCEPTION '% acabou, tire da sacola para continuar.', v_combo.nome;
      END IF;
      v_dono_combo := v_combo.id;
      v_nome := v_combo.nome;
      v_preco_base := COALESCE(v_combo.preco_total, 0);
    ELSE
      SELECT * INTO v_prod
      FROM public.products
      WHERE id = CASE WHEN btrim(COALESCE(v_item->>'produto_id', '')) ~ '^[0-9]{1,18}$'
                      THEN btrim(v_item->>'produto_id')::bigint END
        AND tenant_id = v_tenant;
      -- O id do produto é sequencial. Dizer o nome de qualquer id deixaria
      -- um visitante listar pelo slug o cadastro inteiro da loja (insumo,
      -- produto que nunca foi ao delivery). O nome só sai na recusa do
      -- produto publicado no delivery (tem linha em produto_delivery) e que
      -- não é de categoria interna; o resto lê o recado genérico.
      IF NOT FOUND
         OR NOT EXISTS (
              SELECT 1 FROM public.produto_delivery pd
              WHERE pd.produto_id = v_prod.id AND pd.tenant_id = v_tenant
            )
         OR public.categoria_interna(v_prod.category) THEN
        RAISE EXCEPTION 'Um item da sacola não está mais no cardápio. Tire da sacola para continuar.';
      END IF;
      IF NOT v_prod.active
         OR public.produto_acabou(v_prod.id, v_tenant)
         OR NOT EXISTS (
              SELECT 1 FROM public.produto_delivery pd
              WHERE pd.produto_id = v_prod.id AND pd.tenant_id = v_tenant AND pd.disponivel
            )
         OR COALESCE(v_prod.price, 0) <= 0 THEN
        RAISE EXCEPTION '% acabou, tire da sacola para continuar.', v_prod.name;
      END IF;
      v_dono_prod := v_prod.id;
      v_nome := v_prod.name;
      v_preco_base := v_prod.price;

      v_grupo_ids := ARRAY(
        SELECT grupo_id FROM public.grupos_do_produto(v_prod.id, v_tenant)
      );
    END IF;

    -- ── Quantidade do item, com teto antes de qualquer conta ───────
    v_qtd := public.delivery_qtd_do_payload(v_item -> 'qtd');
    IF v_qtd IS NULL THEN
      RAISE EXCEPTION 'A quantidade de % não é um número. Revise o item na sacola.', v_nome;
    END IF;
    IF v_qtd > c_teto_item THEN
      RAISE EXCEPTION 'Quantidade de % acima do permitido (máximo %).', v_nome, c_teto_item;
    END IF;

    -- ── As escolhas, conferidas, canonizadas e limitadas ───────────
    -- Ausente ou null é a lista vazia. Fora isso, a FORMA é conferida antes
    -- de tudo (20270207): uma lista, e cada entrada é o id solto (uma
    -- porção) ou { "id": ..., "qtd": n }, sem nenhuma outra chave. Texto,
    -- objeto ou chave extra eram gravados crus e engordavam o banco.
    v_compl := v_item -> 'complementos';
    IF v_compl IS NULL OR jsonb_typeof(v_compl) = 'null' THEN
      v_compl := '[]'::jsonb;
    END IF;
    IF jsonb_typeof(v_compl) <> 'array' THEN
      RAISE EXCEPTION 'Uma das escolhas de % não está mais disponível. Revise o item na sacola.', v_nome;
    END IF;
    IF jsonb_array_length(v_compl) > c_teto_opcoes THEN
      RAISE EXCEPTION 'Escolhas demais em %. Revise o item na sacola.', v_nome;
    END IF;
    IF NOT public.delivery_complementos_forma_ok(v_compl) THEN
      RAISE EXCEPTION 'Uma das escolhas de % não está mais disponível. Revise o item na sacola.', v_nome;
    END IF;

    IF jsonb_array_length(v_compl) > 0 THEN
      -- O id é canonizado ANTES de agrupar (uuid em minúsculas, cat: sem
      -- zeros à esquerda): "cat:09402" e "cat:9402" são a mesma opção e se
      -- somam aqui, antes do teto de porções, do máximo do grupo e do
      -- preço. Id repetido SOMA.
      WITH entradas AS (
        SELECT public.delivery_opcao_canonica(
                 CASE WHEN jsonb_typeof(e) = 'object' THEN e->>'id'
                      ELSE e #>> '{}' END) AS id,
               CASE WHEN jsonb_typeof(e) = 'object'
                      THEN public.delivery_qtd_do_payload(e -> 'qtd')
                    ELSE 1 END AS q
        FROM jsonb_array_elements(v_compl) e
      ), por_id AS (
        SELECT id, sum(q)::int AS qtd, bool_or(q IS NULL OR id IS NULL) AS ruim
        FROM entradas
        GROUP BY id
      )
      SELECT COALESCE(jsonb_object_agg(id, qtd) FILTER (WHERE id IS NOT NULL), '{}'::jsonb),
             COALESCE(bool_or(ruim), false),
             COALESCE(max(qtd), 0)
      INTO v_opcoes, v_opcao_ruim, v_maior_qtd
      FROM por_id;

      IF v_opcao_ruim THEN
        RAISE EXCEPTION 'Uma das escolhas de % não está mais disponível. Revise o item na sacola.', v_nome;
      END IF;
      IF v_maior_qtd > c_teto_porcoes THEN
        RAISE EXCEPTION 'Em %, cada opção pode ir no máximo % vezes.', v_nome, c_teto_porcoes;
      END IF;

      SELECT array_agg(DISTINCT substring(k from 5)::bigint) INTO v_cat_ids
      FROM jsonb_object_keys(v_opcoes) k
      WHERE k LIKE 'cat:%';

      SELECT array_agg(DISTINCT k::uuid) INTO v_comp_ids
      FROM jsonb_object_keys(v_opcoes) k
      WHERE k NOT LIKE 'cat:%';

      -- O que fica gravado no item: a lista que o servidor cobra, uma
      -- entrada por opção, com a quantidade somada. Toda opção daqui passa
      -- pela validação abaixo, ou o pedido inteiro é recusado.
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', k, 'qtd', v::int) ORDER BY k), '[]'::jsonb)
        INTO v_lista
      FROM jsonb_each_text(v_opcoes) AS o(k, v);
    END IF;

    -- Os uuids que são opção de grupo de escolha DESTE produto ou DESTE
    -- combo saem da lista de complementos: são outro modelo, com outra
    -- validação e outra conta.
    IF v_comp_ids IS NOT NULL THEN
      SELECT array_agg(DISTINCT gei.id) INTO v_esc_ids
      FROM public.grupo_escolha_itens gei
      JOIN public.grupos_escolha ge
        ON ge.id = gei.grupo_id AND ge.tenant_id = v_tenant
      WHERE gei.id = ANY(v_comp_ids)
        AND gei.tenant_id = v_tenant
        AND (ge.produto_id = v_dono_prod OR ge.combo_id = v_dono_combo);

      IF v_esc_ids IS NOT NULL THEN
        SELECT array_agg(c) INTO v_comp_ids
        FROM unnest(v_comp_ids) c
        WHERE NOT (c = ANY(v_esc_ids));
      END IF;
    END IF;

    -- ── Complementos do delivery (só produto tem; no combo, v_grupo_ids
    -- é vazio e qualquer id que sobrou é recusado) ───────────────────
    IF v_comp_ids IS NOT NULL THEN
      SELECT count(DISTINCT c.id) INTO v_comp_validos
      FROM public.complementos c
      WHERE c.id = ANY(v_comp_ids)
        AND c.tenant_id = v_tenant
        AND c.disponivel
        AND c.grupo_id = ANY(v_grupo_ids);
      IF v_comp_validos <> COALESCE(array_length(v_comp_ids, 1), 0) THEN
        RAISE EXCEPTION 'Uma das escolhas de % não está mais disponível. Revise o item na sacola.', v_nome;
      END IF;

      SELECT COALESCE(sum(c.preco * public.qtd_da_opcao(v_opcoes, c.id::text)), 0),
             string_agg(
               CASE WHEN public.qtd_da_opcao(v_opcoes, c.id::text) > 1
                      THEN public.qtd_da_opcao(v_opcoes, c.id::text) || 'x ' || c.nome
                    ELSE c.nome END,
               ', ' ORDER BY c.nome)
      INTO v_comp_soma, v_comp_nomes
      FROM public.complementos c
      WHERE c.id = ANY(v_comp_ids)
        AND c.tenant_id = v_tenant
        AND c.disponivel
        AND c.grupo_id = ANY(v_grupo_ids);
    END IF;

    FOR v_grp IN
      SELECT g.id, g.nome, g.min_escolhas, g.max_escolhas
      FROM public.grupos_complemento g
      WHERE g.tenant_id = v_tenant
        AND g.id = ANY(v_grupo_ids)
    LOOP
      SELECT COALESCE(sum(public.qtd_da_opcao(v_opcoes, c.id::text)), 0) INTO v_grp_qtd
      FROM public.complementos c
      WHERE c.grupo_id = v_grp.id
        AND c.tenant_id = v_tenant
        AND c.disponivel
        AND c.id = ANY(COALESCE(v_comp_ids, ARRAY[]::uuid[]));

      IF v_grp_qtd < COALESCE(v_grp.min_escolhas, 0) THEN
        RAISE EXCEPTION 'Escolha ao menos % opção(ões) em "%".',
          v_grp.min_escolhas, v_grp.nome;
      END IF;
      -- max_escolhas = 0 é "sem limite".
      IF v_grp.max_escolhas IS NOT NULL AND v_grp.max_escolhas > 0
         AND v_grp_qtd > v_grp.max_escolhas THEN
        RAISE EXCEPTION 'No máximo % opção(ões) em "%".',
          v_grp.max_escolhas, v_grp.nome;
      END IF;
    END LOOP;

    -- ── Grupos de escolha (produto ou combo) ───────────────────────
    -- Toda opção tem de ser viva, de um grupo DESTE dono, e não pausada no
    -- delivery: o mesmo filtro de montar_grupo_escolha_delivery, que é o
    -- que a vitrine ofereceu.
    IF v_esc_ids IS NOT NULL THEN
      SELECT count(*) INTO v_esc_validos
      FROM public.grupo_escolha_itens gei
      JOIN public.grupos_escolha ge
        ON ge.id = gei.grupo_id AND ge.tenant_id = v_tenant
      JOIN public.products pr
        ON pr.id = gei.produto_id AND pr.tenant_id = v_tenant
      WHERE gei.id = ANY(v_esc_ids)
        AND gei.tenant_id = v_tenant
        AND (ge.produto_id = v_dono_prod OR ge.combo_id = v_dono_combo)
        AND COALESCE(gei.ativo, true)
        AND pr.active
        AND NOT public.produto_acabou(pr.id, v_tenant)
        AND NOT EXISTS (
              SELECT 1 FROM public.produto_delivery pd
              WHERE pd.produto_id = pr.id
                AND pd.tenant_id  = v_tenant
                AND NOT COALESCE(pd.disponivel, false)
            );
      IF v_esc_validos <> COALESCE(array_length(v_esc_ids, 1), 0) THEN
        RAISE EXCEPTION 'Uma das escolhas de % não está mais disponível. Revise o item na sacola.', v_nome;
      END IF;
    END IF;

    -- A opção de categoria também é conferida: produto ativo, da categoria
    -- de um grupo deste dono, que não é de sistema nem está pausado. Antes
    -- ela era só ignorada quando não casava, e a opção pausada sumia do
    -- pedido sem ninguém saber.
    IF v_cat_ids IS NOT NULL THEN
      SELECT count(DISTINCT pr.id) INTO v_esc_validos
      FROM public.products pr
      WHERE pr.tenant_id = v_tenant
        AND pr.id = ANY(v_cat_ids)
        AND pr.active
        AND NOT public.produto_acabou(pr.id, v_tenant)
        AND NOT public.categoria_interna(pr.category)
        AND EXISTS (
              SELECT 1 FROM public.grupos_escolha ge
              WHERE ge.tenant_id = v_tenant
                AND ge.origem = 'categoria'
                AND ge.categoria = pr.category
                AND (ge.produto_id = v_dono_prod OR ge.combo_id = v_dono_combo)
            )
        AND NOT EXISTS (
              SELECT 1 FROM public.produto_delivery pd
              WHERE pd.produto_id = pr.id
                AND pd.tenant_id  = v_tenant
                AND NOT COALESCE(pd.disponivel, false)
            );
      IF v_esc_validos <> COALESCE(array_length(v_cat_ids, 1), 0) THEN
        RAISE EXCEPTION 'Uma das escolhas de % não está mais disponível. Revise o item na sacola.', v_nome;
      END IF;
    END IF;

    -- Cada grupo cobra pela SUA regra; grupos diferentes se somam. A regra
    -- desconhecida vira 'soma', como montar_grupo_escolha_delivery mostra.
    FOR v_ge IN
      SELECT ge.id, ge.nome, ge.minimo, ge.maximo, ge.origem, ge.categoria,
             CASE WHEN ge.regra_preco IN ('soma', 'maior', 'media')
                    THEN ge.regra_preco ELSE 'soma' END AS regra
      FROM public.grupos_escolha ge
      WHERE ge.tenant_id = v_tenant
        AND (ge.produto_id = v_dono_prod OR ge.combo_id = v_dono_combo)
      ORDER BY ge.ordem, ge.nome
    LOOP
      -- 1. Quantas porções, antes de qualquer conta de preço.
      IF v_ge.origem = 'categoria' THEN
        SELECT COALESCE(sum(public.qtd_da_opcao(v_opcoes, 'cat:' || pr.id)), 0)
          INTO v_ge_qtd
        FROM public.products pr
        WHERE pr.tenant_id = v_tenant
          AND pr.category = v_ge.categoria
          AND pr.id = ANY(COALESCE(v_cat_ids, ARRAY[]::bigint[]));
      ELSE
        SELECT COALESCE(sum(public.qtd_da_opcao(v_opcoes, gei.id::text)), 0)
          INTO v_ge_qtd
        FROM public.grupo_escolha_itens gei
        WHERE gei.grupo_id = v_ge.id
          AND gei.tenant_id = v_tenant
          AND gei.id = ANY(COALESCE(v_esc_ids, ARRAY[]::uuid[]));
      END IF;

      -- 2. Mínimo e máximo. Grupo obrigatório sem nenhuma opção para
      -- escolher é o item indisponível, que é o que a vitrine mostra.
      IF v_ge_qtd < COALESCE(v_ge.minimo, 0) THEN
        IF jsonb_array_length(COALESCE(
             public.montar_grupo_escolha_delivery(v_ge.id, v_tenant) -> 'itens',
             '[]'::jsonb)) = 0 THEN
          RAISE EXCEPTION '% acabou, tire da sacola para continuar.', v_nome;
        END IF;
        RAISE EXCEPTION 'Escolha ao menos % opção(ões) em "%".',
          v_ge.minimo, v_ge.nome;
      END IF;
      -- maximo = 0 é "sem limite", igual ao resto do sistema.
      IF v_ge.maximo IS NOT NULL AND v_ge.maximo > 0 AND v_ge_qtd > v_ge.maximo THEN
        RAISE EXCEPTION 'No máximo % opção(ões) em "%".', v_ge.maximo, v_ge.nome;
      END IF;

      -- 3. Preço e nomes, pela quantidade e sem montar lista: 'soma' é o
      -- preço vezes as porções, 'maior' é o preço da mais cara entre as
      -- escolhidas, 'media' é a média ponderada pelas porções. É o mesmo
      -- valor (e a mesma escala) de preco_grupo_escolha_delivery com o
      -- preço repetido pela quantidade, e o mesmo de precoDoGrupo no JS.
      -- Antes a lista era montada com generate_series, e o custo crescia
      -- com as porções; agora um "cento" com 50 e 50 é uma conta de duas
      -- linhas. A quantidade já passou pelo teto e pelo máximo do grupo.
      IF v_ge_qtd > 0 THEN
        IF v_ge.origem = 'categoria' THEN
          WITH escolhidas AS (
            SELECT pr.name AS nome,
                   CASE WHEN v_ge.regra = 'soma' THEN 0
                        ELSE COALESCE(pr.price, 0) END AS preco,
                   public.qtd_da_opcao(v_opcoes, 'cat:' || pr.id) AS q
            FROM public.products pr
            WHERE pr.tenant_id = v_tenant
              AND pr.category = v_ge.categoria
              AND pr.id = ANY(COALESCE(v_cat_ids, ARRAY[]::bigint[]))
          )
          SELECT CASE v_ge.regra
                   WHEN 'maior' THEN max(e.preco)
                   WHEN 'media' THEN sum(e.preco * e.q) / sum(e.q)
                   ELSE sum(e.preco * e.q)
                 END,
                 string_agg(
                   CASE WHEN e.q > 1 THEN e.q || 'x ' || e.nome ELSE e.nome END,
                   ', ' ORDER BY e.nome)
          INTO v_ge_preco, v_esc_nomes
          FROM escolhidas e;
        ELSE
          -- Mesma regra de preço do PDV (precoDaOpcao): preço próprio
          -- manda; sem ele, 'soma' não cobra e as outras usam o preço do
          -- produto no cadastro.
          WITH escolhidas AS (
            SELECT pr.name AS nome,
                   CASE
                     WHEN COALESCE(gei.preco_customizado, 0) > 0
                       THEN gei.preco_customizado
                     WHEN v_ge.regra = 'soma' THEN 0
                     ELSE COALESCE(pr.price, 0)
                   END AS preco,
                   public.qtd_da_opcao(v_opcoes, gei.id::text) AS q,
                   gei.ordem AS ordem
            FROM public.grupo_escolha_itens gei
            JOIN public.products pr
              ON pr.id = gei.produto_id AND pr.tenant_id = v_tenant
            WHERE gei.grupo_id = v_ge.id
              AND gei.tenant_id = v_tenant
              AND gei.id = ANY(COALESCE(v_esc_ids, ARRAY[]::uuid[]))
          )
          SELECT CASE v_ge.regra
                   WHEN 'maior' THEN max(e.preco)
                   WHEN 'media' THEN sum(e.preco * e.q) / sum(e.q)
                   ELSE sum(e.preco * e.q)
                 END,
                 string_agg(
                   CASE WHEN e.q > 1 THEN e.q || 'x ' || e.nome ELSE e.nome END,
                   ', ' ORDER BY e.ordem, e.nome)
          INTO v_ge_preco, v_esc_nomes
          FROM escolhidas e;
        END IF;

        v_esc_soma := COALESCE(v_esc_soma, 0) + COALESCE(v_ge_preco, 0);
        -- "Borda: Catupiry": o nome do grupo na frente, para a cozinha e o
        -- painel saberem o que cada escolha responde.
        v_escolhas := concat_ws(', ', v_escolhas, v_ge.nome || ': ' || v_esc_nomes);
      END IF;
    END LOOP;

    v_preco_unit := v_preco_base + COALESCE(v_comp_soma, 0) + COALESCE(v_esc_soma, 0);
    v_subtotal := v_subtotal + v_preco_unit * v_qtd;

    -- O texto do que foi escolhido (C2): complementos primeiro, depois os
    -- grupos de escolha. É o mesmo na via da cozinha e no item gravado.
    v_escolhas := NULLIF(concat_ws(', ', v_comp_nomes, v_escolhas), '');
    v_obs_txt := NULLIF(concat_ws(' · ', v_escolhas, NULLIF(btrim(v_item->>'obs'), '')), '');

    v_pending_items := v_pending_items || jsonb_build_object(
      'id',    COALESCE(v_dono_prod::text, v_dono_combo::text),
      'name',  v_nome,
      'price', v_preco_unit,
      'qty',   v_qtd,
      'obs',   CASE WHEN v_obs_txt IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(v_obs_txt) END,
      -- O carimbo que faz a via de produção sair sozinha (20261209). Todos
      -- os itens do pedido levam o MESMO instante: é um lançamento só.
      'launched_at', v_agora
    );

    v_linhas := v_linhas || jsonb_build_object(
      'produto_id', v_dono_prod,
      'combo_id',   v_dono_combo,
      'escolhas',   v_escolhas,
      'complementos', v_lista
    );
  END LOOP;

  IF v_subtotal < COALESCE(v_cfg.pedido_minimo, 0) THEN
    RAISE EXCEPTION 'Pedido abaixo do mínimo de %.', public.texto_reais(v_cfg.pedido_minimo);
  END IF;

  IF NOT v_retirada THEN
    IF jsonb_typeof(p_payload -> 'entrega' -> 'lat') = 'number'
       AND jsonb_typeof(p_payload -> 'entrega' -> 'lng') = 'number' THEN
      v_lat := (p_payload -> 'entrega' ->> 'lat')::numeric;
      v_lng := (p_payload -> 'entrega' ->> 'lng')::numeric;
    END IF;

    IF v_lat = 0 AND v_lng = 0 THEN
      v_lat := NULL;
      v_lng := NULL;
    END IF;

    -- Fora do globo não é coordenada (e um número gigante não vai para a
    -- conta nem para o pedido). Sete casas é cerca de um centímetro.
    IF v_lat IS NOT NULL
       AND (v_lat NOT BETWEEN -90 AND 90 OR v_lng NOT BETWEEN -180 AND 180) THEN
      v_lat := NULL;
      v_lng := NULL;
    END IF;
    IF v_lat IS NOT NULL THEN
      v_lat := round(v_lat, 7);
      v_lng := round(v_lng, 7);
      -- O rastro para o dono conferir a taxa: a distância em linha reta
      -- até a origem do estabelecimento, quando ela está configurada.
      BEGIN
        v_km := round(public.delivery_distancia_km(v_cfg.origem_lat, v_cfg.origem_lng, v_lat, v_lng), 2);
      EXCEPTION WHEN OTHERS THEN
        v_km := NULL;
      END;
    END IF;

    -- O CEP entra como está; vazio, a taxa resolve pelo bairro, que agora
    -- é comparado sem acento (texto_comparavel, dentro da função da taxa).
    v_taxa_res := public.calcular_taxa_entrega(
      p_slug,
      p_payload -> 'entrega' ->> 'cep',
      p_payload -> 'entrega' ->> 'bairro',
      v_lat,
      v_lng
    );
    IF NOT COALESCE((v_taxa_res->>'ok')::boolean, false) THEN
      v_motivo := v_taxa_res->>'motivo';
      IF v_motivo IN ('sem_coordenada', 'origem_indefinida') THEN
        RAISE EXCEPTION 'Não conseguimos calcular a entrega para este endereço agora. Confira a rua e o número, ou fale com o estabelecimento.';
      END IF;
      IF v_motivo = 'sem_area' THEN
        RAISE EXCEPTION 'Este estabelecimento ainda não configurou as áreas de entrega.';
      END IF;
      RAISE EXCEPTION 'Endereço fora da área de entrega.';
    END IF;
    v_taxa := (v_taxa_res->>'taxa')::numeric;
  END IF;

  v_pending_id := 'dlv_' || replace(gen_random_uuid()::text, '-', '');

  v_dia := to_char(timezone(v_fuso, now()), 'YYMMDD');
  -- O número do agendado é do dia para o qual ele é: a cozinha e o entregador
  -- chamam pelo final, e "003" de anteontem confundiria com o "003" de hoje.
  IF v_marcado IS NOT NULL THEN
    v_dia := to_char(v_marcado, 'YYMMDD');
    -- A comanda dele ainda não existe, e o id é sorteado ao começar: guardado no
    -- pedido, que a equipe lê, outra pessoa criaria antes uma comanda com ele.
    v_pending_id := NULL;
  END IF;

  -- A comanda, montada uma vez só. O nome dela leva o número, no laço abaixo.
  v_comanda := jsonb_build_object(
    'items', v_pending_items,
    'note', concat_ws(' · ',
      CASE WHEN v_retirada THEN 'RETIRADA NO LOCAL' ELSE 'DELIVERY' END,
      CASE v_forma WHEN 'dinheiro' THEN 'Dinheiro'
                   WHEN 'pix' THEN 'Pix'
                   ELSE 'Cartão' || CASE v_cartao_tipo
                                      WHEN 'credito' THEN ' de crédito'
                                      WHEN 'debito'  THEN ' de débito'
                                      ELSE '' END
      END
      || CASE WHEN NOT v_retirada
                   AND COALESCE((p_payload -> 'pagamento' ->> 'levar_maquininha')::boolean, false)
              THEN ' (levar maquininha)' ELSE '' END),
    'total', v_subtotal + v_taxa,
    'apelido', COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente')
  );

  -- A fila do freio da loja antes de calcular o número. Achado da revisão de
  -- segurança: com a fila só no gatilho do INSERT, quem esperava nela já
  -- trazia um número velho, colidia, voltava para a fila e, com uns 12
  -- pedidos honestos no mesmo instante numa loja, alguns esgotavam as 8
  -- tentativas. Aqui, fora do bloco de cada tentativa, a trava dura até o
  -- fim da transação e o máximo é lido com os pedidos anteriores já
  -- gravados. O gatilho pega a mesma trava de novo (é reentrante) e continua
  -- valendo para os outros caminhos de INSERT. Nenhuma escrita acontece
  -- antes deste ponto, então a fila não cruza com outra trava.
  PERFORM pg_advisory_xact_lock(hashtextextended('delivery_freio:' || v_tenant::text, 0));

  IF v_marcado IS NOT NULL THEN
    PERFORM public.delivery_freio_do_agendado(v_tenant, v_dispositivo_hash);
  END IF;

  -- O horário cheio (20270502). Contado dentro da fila da loja: de dois clientes
  -- na última vaga, o segundo espera aqui e conta com o pedido do primeiro. O
  -- código é o do horário que não vale mais, para a vitrine que ficou aberta na
  -- versão anterior continuar pedindo outro horário; o detalhe diz à nova que
  -- lotou. Quantos pedidos há, ou quantos cabem, ninguém lê. Sem limite, ou sem
  -- horário marcado, a comparação não é verdadeira e nada muda.
  IF (SELECT count(*) FROM public.delivery_pedidos p
       WHERE p.tenant_id = v_tenant AND p.agendado_para = v_agendado_para AND p.status <> 'cancelado')
     >= v_cfg.agendar_limite THEN
    RAISE EXCEPTION 'Esse horário acabou de lotar. Escolha outro horário para agendar.'
      USING ERRCODE = 'GMV02', DETAIL = 'lotado';
  END IF;

  FOR v_try IN 1..8 LOOP
    SELECT COALESCE(max(split_part(numero, '-', 2)::int), 0) + v_try
      INTO v_seq
    FROM public.delivery_pedidos
    WHERE tenant_id = v_tenant
      AND numero ~ ('^' || v_dia || '-[0-9]+$');

    v_numero := v_dia || '-' ||
                lpad(v_seq::text, greatest(3, length(v_seq::text)), '0');
    v_comanda := v_comanda || jsonb_build_object('comanda',
      CASE WHEN v_retirada THEN 'Retirada ' ELSE 'Delivery ' END || v_numero
      -- A hora do agendado vai no nome, que é o que a via imprime e a Cozinha
      -- mostra: a observação da comanda não sai em nenhuma das duas. O dia já está
      -- no número. Com ela o nome tem 31 letras, e a linha do papel de 58 mm, 32.
      || COALESCE(', para ' || to_char(v_marcado, 'HH24:MI'), ''));

    BEGIN
      INSERT INTO public.delivery_pedidos (
        tenant_id, numero, cliente_nome, cliente_telefone,
        cep, bairro, cidade, endereco, complemento_endereco,
        subtotal, taxa_entrega, total,
        forma_pagamento, troco_para, levar_maquininha, status, pending_id,
        tipo_entrega, dispositivo_hash, cartao_tipo,
        entrega_lat, entrega_lng, entrega_km,
        agendado_para, comecar_em, agendado_em, comanda_agendada
      ) VALUES (
        v_tenant,
        v_numero,
        COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente'),
        v_telefone,
        CASE WHEN v_retirada THEN NULL ELSE NULLIF(btrim(COALESCE(p_payload -> 'entrega' ->> 'cep', '')), '') END,
        CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'bairro' END,
        CASE WHEN v_retirada THEN NULL ELSE NULLIF(btrim(COALESCE(p_payload -> 'entrega' ->> 'cidade', '')), '') END,
        v_endereco,
        CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'complemento' END,
        v_subtotal, v_taxa, v_subtotal + v_taxa,
        v_forma,
        NULLIF(p_payload -> 'pagamento' ->> 'troco_para', '')::numeric,
        -- Na retirada não há maquininha a levar: a vitrine nova nem pergunta,
        -- e a antiga em cache ainda pode mandar true.
        COALESCE((p_payload -> 'pagamento' ->> 'levar_maquininha')::boolean, false) AND NOT v_retirada,
        -- ACEITE AUTOMÁTICO: com a chave ligada o pedido já nasce aceito,
        -- na mesma transação, sem janela em que esteja 'recebido'. O agendado
        -- espera a hora dele, com ou sem a chave.
        CASE WHEN v_agendado_para IS NOT NULL THEN 'agendado' ELSE
        CASE WHEN COALESCE(v_cfg.aceite_automatico, false)
               THEN 'em_preparo' ELSE 'recebido' END END,
        v_pending_id,
        CASE WHEN v_retirada THEN 'retirada' ELSE 'entrega' END,
        v_dispositivo_hash,
        v_cartao_tipo,
        v_lat, v_lng, v_km,
        v_agendado_para,
        v_agendado_para - make_interval(mins => LEAST(GREATEST(COALESCE(v_cfg.tempo_preparo_min, 30), 0), 1440)),
        CASE WHEN v_agendado_para IS NOT NULL THEN v_agora END,
        CASE WHEN v_agendado_para IS NOT NULL THEN v_comanda END
      ) RETURNING * INTO v_pedido;

      -- Cadastro do cliente: nasce aqui (a vitrine é anônima), com o
      -- tenant EXPLÍCITO, casado pelo telefone. Cadastro existente não é
      -- sobrescrito; a data de nascimento só entra quando está vazia.
      IF v_telefone IS NOT NULL AND v_telefone <> '' THEN
        UPDATE public.clientes
           SET data_nascimento = v_nascimento,
               updated_at = now()
         WHERE tenant_id = v_tenant
           AND telefone = v_telefone
           AND data_nascimento IS NULL
           AND v_nascimento IS NOT NULL;

        IF NOT EXISTS (
          SELECT 1 FROM public.clientes
           WHERE tenant_id = v_tenant AND telefone = v_telefone
        ) THEN
          INSERT INTO public.clientes (tenant_id, nome, telefone, data_nascimento, endereco, criado_por)
          VALUES (
            v_tenant,
            COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente'),
            v_telefone,
            v_nascimento,
            CASE WHEN v_retirada THEN NULL ELSE v_endereco END,
            'delivery'
          );
        END IF;
      END IF;

      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_try >= 8 THEN
        RAISE EXCEPTION 'Não foi possível gerar o número do pedido. Tente novamente.';
      END IF;
    END;
  END LOOP;

  -- Os três arrays andam juntos pela posição: o que o cliente mandou (a
  -- observação), o espelho (nome, preço, quantidade) e o que o servidor
  -- conferiu (produto ou combo, o texto das escolhas e a lista cobrada).
  INSERT INTO public.delivery_pedido_itens (
    tenant_id, pedido_id, produto_id, combo_id, nome, qtd, preco_unit, complementos, obs,
    escolhas_texto
  )
  SELECT
    v_tenant, v_pedido.id,
    (ln->>'produto_id')::bigint,
    (ln->>'combo_id')::uuid,
    COALESCE(pi->>'name', 'Item'),
    (pi->>'qty')::int,
    (pi->>'price')::numeric,
    COALESCE(ln->'complementos', '[]'::jsonb),
    NULLIF(btrim(orig->>'obs'), ''),
    ln->>'escolhas'
  FROM jsonb_array_elements(p_payload -> 'itens') WITH ORDINALITY AS a(orig, o1)
  JOIN jsonb_array_elements(v_pending_items)      WITH ORDINALITY AS b(pi,   o2)
    ON o1 = o2
  JOIN jsonb_array_elements(v_linhas)             WITH ORDINALITY AS c(ln,   o3)
    ON o1 = o3;

  -- A comanda vai para a cozinha agora. A do agendado fica guardada no pedido
  -- até alguém tocar em Começar o preparo.
  IF v_agendado_para IS NULL THEN
    PERFORM public.delivery_lancar_comanda(v_tenant, v_pending_id, v_comanda, v_agora);
  END IF;

  RETURN jsonb_build_object(
    'ok',     true,
    'numero', v_numero,
    'status', CASE WHEN v_agendado_para IS NOT NULL THEN 'agendado' ELSE 'recebido' END,
    'agendado', CASE WHEN v_marcado IS NOT NULL THEN public.delivery_dia_e_hora(v_marcado) END,
    'total',  v_subtotal + v_taxa,
    'tipo',   CASE WHEN v_retirada THEN 'retirada' ELSE 'entrega' END,
    'endereco_retirada', CASE WHEN v_retirada THEN v_endereco ELSE NULL END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.criar_pedido_delivery(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.criar_pedido_delivery(text, jsonb) TO anon, authenticated, service_role;

-- ── 9. Quem grava em config_delivery ─────────────────────────────
-- Os dias fechados fecham o cardápio por meses, e a regra de escrita de config_delivery
-- olha só o cargo do token, que vale por até uma hora depois de a pessoa ser desligada ou
-- rebaixada. As três regras RESTRICTIVE são as da 20270331, com o mesmo nome e a mesma
-- guarda, por cima das que já existem: nenhuma muda, e ninguém passa a poder mais.
-- O que continua igual: a leitura; o caixa e o garçom, que já não gravavam; o cardápio e
-- o pedido, que só leem, por funções SECURITY DEFINER; o servidor, que semeia o endereço
-- da loja que nasce pelo Console; e a loja desfeita, que leva a linha em cascata.
-- Nenhuma função do banco grava nesta tabela pelo nome. A apagar_dados_estabelecimento,
-- da plataforma, apaga a linha na varredura por tenant_id, e não é barrada: ela só atende
-- o super-admin, que as três regras deixam passar. Provado no cenário 191, bloco 6.
--
-- Criar regra pede a tabela só para si, e a espera é de no máximo meio segundo, como na
-- seção 1: enquanto a migration espera, quem abre o cardápio espera junto. Se vier
-- "canceling statement due to lock timeout", é só rodar de novo.
DO $travas$
DECLARE
  v_espera text := current_setting('lock_timeout');
BEGIN
  PERFORM set_config('lock_timeout', '500ms', true);
  LOCK TABLE public.config_delivery IN ACCESS EXCLUSIVE MODE;

  -- Ligada desde a 20260804, num laço que não diz o nome da tabela: sem ela, regra
  -- nenhuma vale, e o guarda cobra o nome escrito.
  ALTER TABLE public.config_delivery ENABLE ROW LEVEL SECURITY;

  DROP POLICY IF EXISTS config_delivery_insert_so_gestao_ativa ON public.config_delivery;
  CREATE POLICY config_delivery_insert_so_gestao_ativa ON public.config_delivery AS RESTRICTIVE FOR INSERT
    WITH CHECK (public.gestao_ativa_no_cadastro() OR public.is_super_admin() IS TRUE);
  DROP POLICY IF EXISTS config_delivery_update_so_gestao_ativa ON public.config_delivery;
  CREATE POLICY config_delivery_update_so_gestao_ativa ON public.config_delivery AS RESTRICTIVE FOR UPDATE
    USING (public.gestao_ativa_no_cadastro() OR public.is_super_admin() IS TRUE)
    WITH CHECK (public.gestao_ativa_no_cadastro() OR public.is_super_admin() IS TRUE);
  DROP POLICY IF EXISTS config_delivery_delete_so_gestao_ativa ON public.config_delivery;
  CREATE POLICY config_delivery_delete_so_gestao_ativa ON public.config_delivery AS RESTRICTIVE FOR DELETE
    USING (public.gestao_ativa_no_cadastro() OR public.is_super_admin() IS TRUE);

  PERFORM set_config('lock_timeout', v_espera, true);
END;
$travas$;

-- ── Conferência ───────────────────────────────────────────────────
-- Nada aqui escreve em tabela. Comentário fica de fora da busca no texto das
-- funções.
DO $conf$
DECLARE
  v_pedido   text := regexp_replace(pg_get_functiondef('public.criar_pedido_delivery(text, jsonb)'::regprocedure), '--.*', '', 'gn');
  v_cardapio text := regexp_replace(pg_get_functiondef('public.cardapio_publico(text)'::regprocedure), '--.*', '', 'gn');
  -- Quinta e sexta, das 22:00 à 01:00, com a sexta 23/04/2027 fechada.
  v_horario  jsonb := public.delivery_horario_com_fechados(
    '{"auto": true, "dias": [4, 5], "faixas": [{"abre": "22:00", "fecha": "01:00"}]}', '[{"de": "2027-04-23", "ate": "2027-04-23"}]');
BEGIN
  -- O que as definições anteriores conquistaram continua lá.
  IF position('OR public.produto_acabou(v_prod.id, v_tenant)' in v_pedido) = 0
     OR position('public.assinatura_ativa(v_tenant) IS NOT TRUE' in v_pedido) = 0
     OR position('''delivery_freio:''' in v_pedido) = 0
     OR position('Estabelecimento fechado para pedidos no momento.' in v_pedido) = 0
     OR position('PERFORM public.delivery_freio_do_agendado(v_tenant, v_dispositivo_hash)' in v_pedido) = 0
     OR position('NOT public.produto_acabou(p.id, v_tenant)' in v_cardapio) = 0
     OR position('cb.foto_url' in v_cardapio) = 0
     OR position('OFFSET 0' in v_cardapio) = 0 THEN
    RAISE EXCEPTION 'Dias fechados: o cardápio ou o pedido perdeu uma trava que já tinha.';
  END IF;
  IF position('v_cfg.horario := public.delivery_horario_com_fechados(v_cfg.horario, v_cfg.dias_fechados)' in v_pedido) = 0
     OR position('v_cfg.horario := public.delivery_horario_com_fechados(v_cfg.horario, v_cfg.dias_fechados)' in v_cardapio) = 0
     OR position('>= v_cfg.agendar_limite' in v_pedido) < position('''delivery_freio:''' in v_pedido)
     OR position('>= v_cfg.agendar_limite' in v_pedido) > position('INSERT INTO public.delivery_pedidos' in v_pedido) THEN
    RAISE EXCEPTION 'Dias fechados: o cardápio ou o pedido não lê os dias fechados, ou conta o horário fora da fila da loja.';
  END IF;

  -- A regra, executada. Aberta na quinta à noite e na madrugada de sexta, que é da
  -- quinta; fechada na sexta à noite e na madrugada de sábado; e abre na quinta
  -- seguinte.
  IF public.delivery_aberto_agora(v_horario, false, 'UTC', '2027-04-22 23:00Z') IS NOT TRUE
     OR public.delivery_aberto_agora(v_horario, false, 'UTC', '2027-04-23 00:30Z') IS NOT TRUE
     OR public.delivery_aberto_agora(v_horario, true, 'UTC', '2027-04-23 23:00Z') IS NOT FALSE
     OR public.delivery_aberto_agora(v_horario, true, 'UTC', '2027-04-24 00:30Z') IS NOT FALSE
     -- Na mão, o dia fechado não decide nada.
     OR public.delivery_aberto_agora(jsonb_set(v_horario, '{auto}', 'false'), true, 'UTC', '2027-04-23 23:00Z') IS NOT TRUE
     OR (SELECT string_agg(to_char(j, 'DD HH24:MI'), ' ' ORDER BY j) FROM public.delivery_janelas(v_horario, 30, 3, '2027-04-22 12:00') j)
        IS DISTINCT FROM '22 22:30 22 23:00 22 23:30 23 00:00 23 00:30'
     OR public.delivery_abertura(v_horario, 'UTC', 30, 7, '2027-04-23 12:00Z') - 'janelas'
        IS DISTINCT FROM '{"dia": "2027-04-29", "hora": "22:00", "hoje": "2027-04-23"}'::jsonb
     -- Trinta dias de férias: a próxima abertura está depois deles.
     OR public.delivery_abertura(public.delivery_horario_com_fechados(v_horario, '[{"de": "2027-04-23", "ate": "2027-05-22"}]'), 'UTC', 30, 7, '2027-04-23 12:00Z')
        IS DISTINCT FROM '{"dia": "2027-05-27", "hora": "22:00", "hoje": "2027-04-23", "janelas": null}'::jsonb THEN
    RAISE EXCEPTION 'Dias fechados: a conta da abertura ou dos horários está errada.';
  END IF;

  IF NOT has_function_privilege('anon', 'public.cardapio_publico(text)', 'EXECUTE')
     OR NOT has_function_privilege('anon', 'public.criar_pedido_delivery(text, jsonb)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.delivery_separar_lotados(jsonb, uuid, integer, text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.delivery_separar_lotados(jsonb, uuid, integer, text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.delivery_dia_fechado(jsonb, date)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.delivery_janelas(jsonb, integer, integer, timestamp)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Dias fechados: as permissões das funções mudaram.';
  END IF;
END
$conf$;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270502_dias_fechados_e_limite_por_horario');
