-- ══════════════════════════════════════════════════════════════════
-- 20270420 · Agendar pedido no cardápio online com a loja fechada
--            (rodada 300, specs/agendar-pedido-com-a-loja-fechada.md)
--
-- O QUE FALTAVA
-- O cliente que abre o cardápio à noite lia "está fechado agora" e ia embora:
-- nada dizia quando a loja abre, e a criar_pedido_delivery recusava qualquer
-- pedido com a loja fechada.
--
-- O QUE MUDA
-- 1. config_delivery.agendar_dias: até quantos dias à frente a loja aceita
--    pedido agendado (1, 3 ou 7). Nulo é desligado, e é como nasce.
-- 2. delivery_pedidos ganha agendado_para (para quando é), comecar_em (a hora
--    de começar: o horário marcado menos o tempo de preparo), agendado_em
--    (quando o cliente pediu) e comanda_agendada (a comanda pronta, que ainda
--    não foi para a cozinha), e um status novo, 'agendado'.
--    POR QUE UM STATUS NOVO, e não 'recebido' com a hora do lado: tudo que
--    procura pedido novo ou em andamento pelo status (o aviso sonoro, o botão
--    Aceitar, a venda, o fechamento) deixa o agendado de fora sozinho, também
--    na aba do caixa que ficou aberta na versão antiga. Com 'recebido', aquela
--    aba tocaria "novo pedido" à noite, sem dizer que é para amanhã, e
--    ofereceria o botão Aceitar.
-- 3. delivery_faixas_do_horario, delivery_janelas e delivery_abertura: os
--    horários que dá para marcar e a próxima abertura, calculados do mesmo
--    config_delivery.horario que a delivery_aberto_agora lê. A lista sai daqui
--    para o cardápio, e é nesta mesma lista que o pedido é conferido: uma fonte
--    só, e a tela não calcula horário.
-- 4. cardapio_publico (a da 20270307): com a loja fechada, a chave 'abertura'.
-- 5. criar_pedido_delivery (a da 20270302): 'agendar_para' {"dia", "hora"}
--    faz o pedido nascer agendado, sem comanda. A comanda é montada uma vez, e
--    quem grava é a delivery_lancar_comanda, também quando o agendado começa.
-- 6. delivery_freio_do_agendado: três agendados em aberto por aparelho, e vinte em
--    doze horas por endereço de rede. Os freios de sempre contam minutos, e à
--    noite uma pessoa só juntava centenas (780, medido).
-- 7. comecar_pedido_agendado: cria a comanda e põe o pedido em preparo, numa
--    transação. O que acabou ou saiu do cardápio nesse meio tempo é avisado
--    antes, e a pessoa decide. O id da comanda (pending_id) é sorteado aqui: o
--    agendado o guarda nulo.
-- 8. delivery_status_transicao_check e delivery_pedido_so_operacao (as da
--    20270207): 'agendado' vai para 'em_preparo' só com a comanda criada, e só
--    pela função, ou para 'cancelado'.
-- 9. meus_pedidos_delivery (a da 20270303): para quando o pedido é.
--
-- created_at DO AGENDADO: ao começar, passa a ser a hora em que o pedido entrou
-- em preparo, e a hora em que o cliente pediu fica em agendado_em. É por
-- created_at que o quadro, o Fechamento, o relatório e o tempo de entrega
-- contam; com a hora do cliente, o pedido feito na quinta para o sábado sairia
-- do fechamento do sábado e a entrega "demoraria" dois dias.
--
-- O QUE CONTINUA IGUAL
-- - Loja sem horário automático, ou que não ligou a chave: nada muda.
-- - A mensalidade, o pedido mínimo, o que acabou, a taxa de entrega e os freios
--   de pedido por origem (delivery_rate_limit_check, no INSERT) valem para o
--   agendado, porque ele passa pela mesma função e pela mesma tabela.
-- - Nada de tarefa agendada no servidor: quem avisa a hora é o app aberto.
--
-- RLS: nenhuma tabela nova. As colunas entram em tabelas que já têm a
-- RESTRICTIVE de isolamento. agendar_dias só a gerência grava (a policy de
-- config_delivery); as do pedido, só o servidor (delivery_pedido_so_operacao
-- recusa qualquer coluna fora da lista do painel). As funções de dentro ficam
-- fechadas; comecar_pedido_agendado confere o cargo do token, o cadastro ativo
-- e a mensalidade, e só age no estabelecimento de quem chama.
--
-- ORDEM DE PUBLICAÇÃO: o app antes, a migration depois. Ver o spec, seção 7.
--
-- Precisa da 20270207, 20270302, 20270303, 20270307 e 20270313. Idempotente.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. As colunas ──────────────────────────────────────────────────
-- Mudar a tabela pede ela só para si, e quem abre o cardápio espera junto. A
-- espera é de no máximo meio segundo: se vier "canceling statement due to lock
-- timeout", nada mudou, e é só rodar de novo.
DO $colunas$
DECLARE
  v_espera text := current_setting('lock_timeout');
BEGIN
  PERFORM set_config('lock_timeout', '500ms', true);

  ALTER TABLE public.config_delivery
    ADD COLUMN IF NOT EXISTS agendar_dias smallint;
  ALTER TABLE public.config_delivery
    DROP CONSTRAINT IF EXISTS config_delivery_agendar_dias_valido;
  ALTER TABLE public.config_delivery
    ADD CONSTRAINT config_delivery_agendar_dias_valido
    CHECK (agendar_dias IS NULL OR agendar_dias IN (1, 3, 7));

  ALTER TABLE public.delivery_pedidos
    ADD COLUMN IF NOT EXISTS agendado_para    timestamptz,
    ADD COLUMN IF NOT EXISTS comecar_em       timestamptz,
    ADD COLUMN IF NOT EXISTS agendado_em      timestamptz,
    ADD COLUMN IF NOT EXISTS comanda_agendada jsonb;
  ALTER TABLE public.delivery_pedidos
    DROP CONSTRAINT IF EXISTS delivery_pedidos_agendado_completo;
  ALTER TABLE public.delivery_pedidos
    ADD CONSTRAINT delivery_pedidos_agendado_completo
    CHECK (status <> 'agendado' OR (agendado_para IS NOT NULL AND comecar_em IS NOT NULL
                                    AND comanda_agendada IS NOT NULL));

  PERFORM set_config('lock_timeout', v_espera, true);
END
$colunas$;

COMMENT ON COLUMN public.config_delivery.agendar_dias IS
  'Com a loja fechada, até quantos dias à frente o cliente pode agendar o pedido: 1 (hoje e amanhã), 3 ou 7. Nulo é desligado. Só vale com o horário automático preenchido.';
COMMENT ON COLUMN public.delivery_pedidos.agendado_para IS
  'Para quando o pedido agendado é. Nulo no pedido que vai para agora.';
COMMENT ON COLUMN public.delivery_pedidos.comecar_em IS
  'Quando começar o preparo do agendado: agendado_para menos o tempo de preparo da hora do pedido.';
COMMENT ON COLUMN public.delivery_pedidos.agendado_em IS
  'Quando o cliente fez o pedido agendado. created_at vira a hora em que ele entrou em preparo.';
COMMENT ON COLUMN public.delivery_pedidos.comanda_agendada IS
  'A comanda pronta do agendado, que vai para pending em comecar_pedido_agendado. Nula fora do status agendado.';

-- ── 2. O horário da loja, em faixas ────────────────────────────────
-- Lê config_delivery.horario com as mesmas regras de delivery_aberto_agora
-- (20260903) e de normalizarHorario, no app: uma linha por dia e faixa, em
-- minutos desde a meia-noite do dia em que ela começa; fecha passa de 1440
-- quando vira a noite. Nenhuma linha quando o horário automático não governa
-- (desligado ou incompleto). O cenário 180 prova que as duas concordam.
CREATE OR REPLACE FUNCTION public.delivery_faixas_do_horario(p_horario jsonb)
RETURNS TABLE (dia integer, abre integer, fecha integer)
LANGUAGE sql
IMMUTABLE
ROWS 14
SET search_path = public
AS $$
  WITH dias AS (
    SELECT DISTINCT n::int AS dia
      FROM (SELECT (e #>> '{}')::numeric AS n
              FROM jsonb_array_elements(
                     CASE WHEN jsonb_typeof(p_horario -> 'dias') = 'array'
                          THEN p_horario -> 'dias' ELSE '[]'::jsonb END) e
             WHERE jsonb_typeof(e) = 'number') s
     WHERE n = trunc(n) AND n BETWEEN 0 AND 6
  ), faixas AS (
    SELECT public.hhmm_para_minutos(f ->> 'abre') AS a, public.hhmm_para_minutos(f ->> 'fecha') AS b
      FROM jsonb_array_elements(
             CASE
               WHEN jsonb_typeof(p_horario -> 'faixas') = 'array' THEN p_horario -> 'faixas'
               WHEN p_horario ? 'abre' OR p_horario ? 'fecha'
                 THEN jsonb_build_array(jsonb_build_object('abre', p_horario -> 'abre', 'fecha', p_horario -> 'fecha'))
               ELSE '[]'::jsonb
             END) f
     WHERE jsonb_typeof(f) = 'object'
  ), inteiras AS (
    SELECT a, b FROM faixas WHERE a IS NOT NULL OR b IS NOT NULL
  )
  SELECT d.dia, i.a, CASE WHEN i.b > i.a THEN i.b ELSE i.b + 1440 END
    FROM dias d CROSS JOIN inteiras i
   WHERE p_horario -> 'auto' = 'true'::jsonb
     AND NOT EXISTS (SELECT 1 FROM inteiras x WHERE x.a IS NULL OR x.b IS NULL OR x.a = x.b);
$$;

COMMENT ON FUNCTION public.delivery_faixas_do_horario(jsonb) IS
  'As faixas do horário automático do delivery, por dia da semana, em minutos. Vazia quando ele está desligado ou incompleto. Mesma leitura de delivery_aberto_agora.';

-- ── 3. Os horários que dá para marcar ──────────────────────────────
-- De 30 em 30 minutos, em hora cheia ou meia, dentro de cada faixa: o primeiro
-- depois de aberta a loja e feito o preparo, o último antes de fechar. Só o que
-- ainda não passou, e só até p_dias depois de hoje no calendário da loja (a
-- madrugada da faixa que vira a noite é do dia seguinte, por isso a conta começa
-- na faixa de ontem). Com a loja já aberta, só o que ainda dá tempo de preparar,
-- com cinco minutos de folga para quem estava confirmando: é a folga do app
-- (TOLERANCIA_MIN) antes de dizer que o pedido está atrasado, então nenhum nasce
-- atrasado. Fechada, a próxima abertura está à frente, e isso não corta nada.
-- p_agora e o resultado são a hora da loja, sem fuso.
-- As meias horas e os dias são séries de tamanho fixo (dois dias de meias horas,
-- o prazo maior) com o corte no WHERE: com o tamanho vindo do parâmetro, o
-- planejador imagina um milhão de linhas e compila a consulta a cada leitura do
-- cardápio, o que custava mais que a conta inteira.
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
     AND j.em - make_interval(mins => GREATEST(COALESCE(p_preparo, 30), 0)) > p_agora - interval '5 minutes'
     AND j.em::date <= p_agora::date + p_dias;
$$;

COMMENT ON FUNCTION public.delivery_janelas(jsonb, integer, integer, timestamp) IS
  'Os horários que o cliente pode marcar no cardápio online, na hora da loja. É a lista que o cardápio oferece e a que o pedido confere.';

CREATE OR REPLACE FUNCTION public.delivery_dia_e_hora(p_em timestamp)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT jsonb_build_object('dia', to_char(p_em, 'YYYY-MM-DD'), 'hora', to_char(p_em, 'HH24:MI'));
$$;

-- Com a loja fechada: hoje no calendário da loja, a próxima abertura e os
-- horários agrupados por dia ('janelas' nulo quando não há o que marcar). Nula
-- sem horário automático. Quem chama já sabe que a loja está fechada, então a
-- próxima faixa a começar é a próxima abertura.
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
BEGIN
  SELECT min(a.em) INTO v_abre
    FROM public.delivery_faixas_do_horario(p_horario) f
   CROSS JOIN generate_series(0, 7) d
   CROSS JOIN LATERAL (SELECT (v_agora::date + d)::timestamp + make_interval(mins => f.abre) AS em) a
   WHERE EXTRACT(DOW FROM v_agora::date + d)::int = f.dia
     AND a.em > v_agora;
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

COMMENT ON FUNCTION public.delivery_abertura(jsonb, text, integer, integer, timestamptz) IS
  'Cardápio online com a loja fechada: quando abre e que horários dá para agendar, na hora da loja.';

REVOKE ALL ON FUNCTION public.delivery_faixas_do_horario(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delivery_janelas(jsonb, integer, integer, timestamp) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delivery_dia_e_hora(timestamp) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delivery_abertura(jsonb, text, integer, integer, timestamptz) FROM PUBLIC, anon, authenticated;

-- ── 4. A comanda do delivery, gravada num lugar só ─────────────────
-- O INSERT que morava na criar_pedido_delivery. p_comanda traz comanda, items,
-- note, total e apelido; o carimbo do lançamento é sempre p_em, porque é por ele
-- que a via sai sozinha na impressora (20261209): o agendado imprime quando
-- começa, e não com a hora em que o cliente pediu.
CREATE OR REPLACE FUNCTION public.delivery_lancar_comanda(
  p_tenant     uuid,
  p_pending_id text,
  p_comanda    jsonb,
  p_em         timestamptz
)
RETURNS void
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO public.pending (
    id, tenant_id, comanda, items, status, note, total, created_by, apelido
  )
  SELECT p_pending_id, p_tenant, p_comanda ->> 'comanda',
         COALESCE((SELECT jsonb_agg(i || jsonb_build_object('launched_at', p_em) ORDER BY o)
                     FROM jsonb_array_elements(p_comanda -> 'items') WITH ORDINALITY AS x(i, o)), '[]'::jsonb),
         'open', p_comanda ->> 'note', (p_comanda ->> 'total')::numeric, 'delivery', p_comanda ->> 'apelido';
$$;

REVOKE ALL ON FUNCTION public.delivery_lancar_comanda(uuid, text, jsonb, timestamptz) FROM PUBLIC, anon, authenticated, service_role;

-- ── 5. O status 'agendado' ─────────────────────────────────────────
-- Vem de 20270207 (a última definição). Entram a linha do 'agendado' nas
-- transições e o bloco da comanda.
CREATE OR REPLACE FUNCTION public.delivery_status_transicao_check()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- UPDATE que não altera o status: nada a validar.
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  -- Estado terminal não avança nem volta.
  IF OLD.status IN ('entregue', 'cancelado') THEN
    RAISE EXCEPTION 'Pedido % não pode mudar de status (já está %).', NEW.id, OLD.status
      USING ERRCODE = 'check_violation';
  END IF;

  IF NOT ((OLD.status = 'agendado'     AND NEW.status IN ('em_preparo', 'cancelado'))
       OR (OLD.status = 'recebido'     AND NEW.status IN ('em_preparo', 'cancelado'))
       OR (OLD.status = 'em_preparo'   AND NEW.status IN ('saiu_entrega', 'cancelado'))
       OR (OLD.status = 'saiu_entrega' AND NEW.status IN ('entregue', 'cancelado'))) THEN
    RAISE EXCEPTION 'Transição de status inválida: % → %.', OLD.status, NEW.status
      USING ERRCODE = 'check_violation';
  END IF;

  -- O agendado (20270420) só entra em preparo com a comanda já criada, que é o
  -- que a comecar_pedido_agendado faz: a tela antiga, ou quem chama a API
  -- direto, deixaria o pedido em preparo sem a cozinha saber. A comanda
  -- guardada só serve até aqui.
  IF OLD.status = 'agendado' THEN
    IF NEW.status = 'em_preparo' AND NOT EXISTS (
      SELECT 1 FROM public.pending c WHERE c.id = NEW.pending_id AND c.tenant_id = NEW.tenant_id
    ) THEN
      RAISE EXCEPTION 'Este pedido é agendado. Toque em Começar o preparo para mandar para a cozinha.'
        USING ERRCODE = 'check_violation';
    END IF;
    NEW.comanda_agendada := NULL;
  END IF;

  IF NEW.status = 'entregue' AND NOT EXISTS (
    SELECT 1 FROM public.vendas v
     WHERE v.delivery_pedido_id = NEW.id AND v.tenant_id = NEW.tenant_id
  ) THEN
    RAISE EXCEPTION 'O pedido só fica entregue depois que a venda dele é registrada. Confirme a entrega pelo painel do delivery.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.status = 'cancelado' AND EXISTS (
    SELECT 1 FROM public.vendas v
     WHERE v.delivery_pedido_id = NEW.id AND v.tenant_id = NEW.tenant_id
       AND v.cancelada IS NOT TRUE
  ) THEN
    RAISE EXCEPTION 'Este pedido já virou venda e não pode ser cancelado aqui. Para desfazer, cancele a venda no caixa.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.delivery_status_transicao_check() FROM PUBLIC, anon, authenticated;

-- O que o app muda no pedido direto na tabela. Vem de 20270207 (a única
-- definição). Entra o bloco do agendado: a comanda que a regra acima confere, quem
-- tem token de caixa também cria em pending, vazia, e a cozinha receberia essa no
-- lugar da verdadeira. Pela tela ou pela API, começar é só pela função, que roda
-- como dona e sai na primeira linha.
CREATE OR REPLACE FUNCTION public.delivery_pedido_so_operacao()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF OLD.status = 'agendado' AND NEW.status = 'em_preparo' THEN
    RAISE EXCEPTION 'Este pedido é agendado. Toque em Começar o preparo para mandar para a cozinha.'
      USING ERRCODE = 'check_violation';
  END IF;
  IF (to_jsonb(NEW) - ARRAY['status', 'entregador_id', 'valor_entregador', 'entregador_pago_em', 'updated_at'])
     IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status', 'entregador_id', 'valor_entregador', 'entregador_pago_em', 'updated_at']) THEN
    RAISE EXCEPTION 'No pedido do delivery, o painel só muda a etapa e o entregador. Valores, pagamento e dados do cliente ficam como o cliente pediu.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.delivery_pedido_so_operacao() FROM PUBLIC, anon, authenticated;

-- ── O freio do agendado ────────────────────────────────────────────
-- Os freios de todo pedido (delivery_rate_limit_check, no INSERT) contam minutos,
-- feitos para a loja aberta, com alguém vendo. O agendado fica em aberto até o dia
-- seguinte, então aqui conta o que ainda está em aberto: três por aparelho, nesta
-- loja. Começar ou cancelar libera a vaga.
--
-- O aparelho se troca, e por isso também o endereço de rede: vinte agendados em doze
-- horas, começados e cancelados inclusive. É folgado porque escritório e rede de
-- celular põem muita gente no mesmo endereço. A frase é própria: a do pedido comum
-- manda esperar minutos, e aqui a espera pode ser de doze horas.
--
-- Duas contas ficam de fora de propósito. Por loja, uma pessoa fecharia a agenda para
-- os clientes de verdade. Por telefone, quem soubesse o de outra pessoa ocuparia as
-- vagas dela, e a recusa diria que ela tem pedido marcado ali; e quem abusa troca de
-- telefone a cada pedido.
--
-- A delivery_origens (20270127) guarda só a impressão, nunca o endereço, e as duas
-- funções que escrevem nela apagam o que tem mais de uma hora de criado_em. A linha
-- do agendado precisa durar doze, então entra com criado_em onze horas à frente, e a
-- mesma limpeza a leva na hora certa, sem mexer naquelas funções. O '|agendado|' na
-- impressão separa esta conta da do pedido e da avaliação.
--
-- Quem chama já está na fila da loja (a trava 'delivery_freio:'): dois pedidos
-- juntos não contam a mesma vaga.
CREATE OR REPLACE FUNCTION public.delivery_freio_do_agendado(p_tenant uuid, p_aparelho text)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_origem text := public.delivery_origem_do_freio();
BEGIN
  IF (SELECT count(*) FROM public.delivery_pedidos p
       WHERE p.tenant_id = p_tenant AND p.status = 'agendado' AND p.dispositivo_hash = p_aparelho) >= 3 THEN
    RAISE EXCEPTION 'Você já tem 3 pedidos agendados aqui. Para marcar mais, fale com o estabelecimento.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_origem IS NOT NULL THEN
    v_origem := md5(p_tenant::text || '|agendado|' || v_origem);
    IF (SELECT count(*) FROM public.delivery_origens o
         WHERE o.tenant_id = p_tenant AND o.origem_hash = v_origem
           AND o.criado_em > now() - interval '1 hour') >= 20 THEN
      RAISE EXCEPTION 'Já foram agendados muitos pedidos por esta internet. Tente por outra internet, ou peça quando o estabelecimento abrir.'
        USING ERRCODE = 'check_violation';
    END IF;
    INSERT INTO public.delivery_origens (tenant_id, origem_hash, criado_em)
    VALUES (p_tenant, v_origem, now() + interval '11 hours');
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.delivery_freio_do_agendado(uuid, text) FROM PUBLIC, anon, authenticated, service_role;

-- ── 6. O cardápio ──────────────────────────────────────────────────
-- Vem de 20270307 (a última definição). Entra só o bloco da abertura, no fim.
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
  END IF;

  RETURN v_result;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.cardapio_publico(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cardapio_publico(text) TO anon, authenticated;

-- ── 7. O pedido ────────────────────────────────────────────────────
-- Vem de 20270302 (a última definição). Mudam: a conferência do horário
-- marcado, o freio do agendado, o dia do número, o status e as colunas do
-- agendado, e a comanda, que é montada antes do INSERT e gravada pela
-- delivery_lancar_comanda. O resto é o mesmo texto.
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

-- ── 8. Meus pedidos ────────────────────────────────────────────────
-- Vem de 20270303 (a última definição). Entra só a chave 'agendado'.
CREATE OR REPLACE FUNCTION public.meus_pedidos_delivery(
  p_slug        text,
  p_dispositivo uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
  v_tenant uuid := public.delivery_tenant_por_slug(p_slug);
  v_result jsonb;
BEGIN
  -- Sem tenant ou sem identidade: lista vazia, não erro.
  IF v_tenant IS NULL OR p_dispositivo IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT COALESCE(jsonb_agg(p || so_do_agendado ORDER BY p->>'created_at' DESC), '[]'::jsonb)
    INTO v_result
  FROM (
    SELECT jsonb_build_object(
      'numero',       d.numero,
      'status',       d.status,
      'total',        d.total,
      'taxa_entrega', d.taxa_entrega,
      'tipo_entrega', d.tipo_entrega,
      -- Telefone e complemento ficam de fora de propósito.
      'endereco',     d.endereco,
      'created_at',   d.created_at,
      'itens', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 'nome',       i.nome,
                 'qtd',        i.qtd,
                 'produto_id', i.produto_id,
                 'combo_id',   i.combo_id,
                 -- A ordem do CASE importa: a lista só é aberta quando é lista e
                 -- tem até 100 entradas. Aberta uma vez só: cada entrada vira id
                 -- e quantidade, e a que não tem a forma aceita vira nulo e
                 -- anula a lista inteira. O OFFSET 0 segura o planejador, que
                 -- senão chamaria cada função de novo a cada uso do valor.
                 'complementos', CASE
                   WHEN i.passou_do_teto THEN NULL
                   WHEN jsonb_typeof(i.complementos) = 'null' THEN '[]'::jsonb
                   WHEN jsonb_typeof(i.complementos) <> 'array' THEN NULL
                   WHEN jsonb_array_length(i.complementos) > 100 THEN NULL
                   ELSE (
                     SELECT CASE WHEN bool_or(o.id IS NULL OR o.qtd IS NULL) THEN NULL
                                 ELSE COALESCE(jsonb_agg(jsonb_build_object('id', o.id, 'qtd', o.qtd) ORDER BY o.id), '[]'::jsonb) END
                     FROM (
                       SELECT x.id, CASE WHEN count(x.qtd) = count(*) THEN sum(x.qtd)::int END AS qtd
                       FROM (
                         SELECT public.delivery_opcao_canonica(
                                  CASE WHEN jsonb_typeof(e) = 'object' THEN e->>'id'
                                       ELSE e #>> '{}' END) AS id,
                                CASE WHEN jsonb_typeof(e) <> 'object' THEN 1
                                     WHEN e - 'id' - 'qtd' <> '{}'::jsonb THEN NULL
                                     ELSE public.delivery_qtd_do_payload(e -> 'qtd') END AS qtd
                         FROM jsonb_array_elements(i.complementos) e
                         OFFSET 0
                       ) x
                       GROUP BY x.id
                     ) o
                   )
                 END,
                 'escolhas',   CASE WHEN NOT i.passou_do_teto THEN i.escolhas_texto END,
                 'obs',        left(i.obs, 400)
               ) ORDER BY i.nome)
        FROM (
          -- O teto de escolhas detalhadas do pedido, contado do item com menos
          -- escolhas para o com mais. A lista que nem será aberta conta zero.
          SELECT i.nome, i.qtd, i.produto_id, i.combo_id, i.complementos, i.escolhas_texto, i.obs,
                 sum(t.escolhas) OVER (ORDER BY t.escolhas, i.id) > 200 AS passou_do_teto
          FROM public.delivery_pedido_itens i
          CROSS JOIN LATERAL (
            SELECT CASE WHEN jsonb_typeof(i.complementos) <> 'array' THEN 0
                        WHEN jsonb_array_length(i.complementos) > 100 THEN 0
                        ELSE jsonb_array_length(i.complementos) END AS escolhas
          ) t
          WHERE i.pedido_id = d.id AND i.tenant_id = v_tenant
        ) i
      ), '[]'::jsonb)
    ) AS p
    -- Para quando o pedido agendado é (20270420): o dia e a hora da loja, e o
    -- instante. O pedido de sempre volta igual, sem chave nova.
    , CASE WHEN d.agendado_para IS NULL THEN '{}'::jsonb
           ELSE jsonb_build_object('agendado', public.delivery_dia_e_hora(timezone((
                  SELECT public.fuso_valido(c.fuso) FROM public.config_delivery c WHERE c.tenant_id = v_tenant
                ), d.agendado_para)) || jsonb_build_object('em', d.agendado_para))
      END AS so_do_agendado
    FROM public.delivery_pedidos d
    WHERE d.tenant_id = v_tenant
      AND d.dispositivo_hash = public.delivery_dispositivo_hash(p_dispositivo, v_tenant)
    ORDER BY d.created_at DESC
    LIMIT 20
  ) sub;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.meus_pedidos_delivery(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.meus_pedidos_delivery(text, uuid) TO anon, authenticated;

-- ── 9. O que o agendado leva e não dá mais para vender ─────────────
-- Os nomes, para o aviso de quem vai começar. O item pela mesma régua do
-- pedido (combo_indisponivel, produto_acabou, cardápio online); a escolha pelo
-- produto ou adicional dela. Salvar o produto no cadastro troca o id das opções
-- de lista: a que não existe mais é procurada pelo nome, entre as de hoje do
-- mesmo item, no texto que o servidor escreveu. A que não dá para achar não
-- segura ninguém: a comanda leva o texto do que foi escolhido.
CREATE OR REPLACE FUNCTION public.delivery_em_falta(p_pedido_id uuid, p_tenant uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH itens AS (
    SELECT i.id, i.nome, i.produto_id, i.combo_id, i.escolhas_texto,
           CASE WHEN jsonb_typeof(i.complementos) = 'array' THEN i.complementos ELSE '[]'::jsonb END AS escolhas
      FROM public.delivery_pedido_itens i
     WHERE i.pedido_id = p_pedido_id AND i.tenant_id = p_tenant
  ), fora AS (
    -- O produto que não serve nem como escolha: desativado, acabou ou pausado.
    SELECT p.id, p.name
      FROM public.products p
      LEFT JOIN public.produto_delivery pd ON pd.produto_id = p.id AND pd.tenant_id = p_tenant
     WHERE p.tenant_id = p_tenant
       AND (NOT p.active OR public.produto_acabou(p.id, p_tenant) OR NOT COALESCE(pd.disponivel, true))
  ), escolhidas AS (
    SELECT i.id AS item, i.nome, e ->> 'id' AS opcao
      FROM itens i CROSS JOIN LATERAL jsonb_array_elements(i.escolhas) e
     WHERE jsonb_typeof(e) = 'object'
  ), faltas AS (
    SELECT i.nome AS texto
      FROM itens i
     WHERE CASE
             WHEN i.combo_id IS NOT NULL
               THEN public.combo_indisponivel(i.combo_id, p_tenant) OR public.combo_acabou(i.combo_id, p_tenant)
             WHEN i.produto_id IS NOT NULL
               THEN i.produto_id IN (SELECT id FROM fora)
                    OR NOT EXISTS (SELECT 1 FROM public.produto_delivery pd
                                    WHERE pd.produto_id = i.produto_id AND pd.tenant_id = p_tenant)
             ELSE true
           END
    UNION
    SELECT f.name || ', em ' || s.nome
      FROM escolhidas s JOIN fora f ON s.opcao = 'cat:' || f.id
    UNION
    SELECT f.name || ', em ' || s.nome
      FROM escolhidas s
      JOIN public.grupo_escolha_itens gei ON gei.id::text = s.opcao AND gei.tenant_id = p_tenant
      JOIN fora f ON f.id = gei.produto_id
    UNION
    SELECT c.nome || ', em ' || s.nome
      FROM escolhidas s
      JOIN public.complementos c ON c.id::text = s.opcao AND c.tenant_id = p_tenant
     WHERE NOT c.disponivel
    UNION
    SELECT f.name || ', em ' || i.nome
      FROM itens i
      JOIN public.grupos_escolha ge
        ON ge.tenant_id = p_tenant AND (ge.produto_id = i.produto_id OR ge.combo_id = i.combo_id)
      JOIN public.grupo_escolha_itens gei ON gei.grupo_id = ge.id AND gei.tenant_id = p_tenant
      JOIN fora f ON f.id = gei.produto_id
     WHERE position(f.name in COALESCE(i.escolhas_texto, '')) > 0
       AND EXISTS (SELECT 1 FROM escolhidas s
                    WHERE s.item = i.id AND s.opcao NOT LIKE 'cat:%'
                      AND NOT EXISTS (SELECT 1 FROM public.grupo_escolha_itens g WHERE g.id::text = s.opcao)
                      AND NOT EXISTS (SELECT 1 FROM public.complementos c WHERE c.id::text = s.opcao))
  )
  SELECT COALESCE(jsonb_agg(texto ORDER BY texto), '[]'::jsonb) FROM faltas;
$$;

REVOKE ALL ON FUNCTION public.delivery_em_falta(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- ── 10. Começar o preparo ──────────────────────────────────────────
-- Quem aceita pedido hoje: caixa, gerente e administrador (a policy
-- delivery_pedidos_update_caixa_up), e agora também ativo no cadastro
-- (20270313), lido depois da espera pela linha, para quem foi desligado nesse
-- meio tempo não passar. Dois aparelhos juntos: o segundo espera e recebe
-- "ja_comecou". Com algo em falta e sem p_mesmo_assim, devolve os nomes e não
-- grava nada.
CREATE OR REPLACE FUNCTION public.comecar_pedido_agendado(p_pedido_id uuid, p_mesmo_assim boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant uuid := public.tenant_atual_id();
  v_pedido public.delivery_pedidos;
  v_falta  jsonb;
  -- Sorteado agora, e não na hora do pedido: ninguém o conhece antes de a comanda
  -- existir, então não há como criar outra no lugar dela, nem travar o botão com
  -- uma comanda de outra loja (o id de pending é um só para todas).
  v_pending_id text := 'dlv_' || replace(gen_random_uuid()::text, '-', '');
BEGIN
  IF v_tenant IS NULL
     OR COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') NOT IN ('caixa', 'gerente', 'admin') THEN
    RAISE EXCEPTION 'Seu usuário não pode começar um pedido agendado. Peça para alguém do caixa ou da gerência.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_pedido
    FROM public.delivery_pedidos
   WHERE id = p_pedido_id AND tenant_id = v_tenant
   FOR UPDATE;

  IF (public.gestao_ativa_no_cadastro() OR public.caixa_ativo_no_cadastro()) IS NOT TRUE THEN
    RAISE EXCEPTION 'Seu usuário não pode começar um pedido agendado. Peça para alguém do caixa ou da gerência.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_pedido.id IS NULL THEN
    RAISE EXCEPTION 'Pedido de delivery não encontrado.'
      USING ERRCODE = 'no_data_found';
  END IF;
  -- A função grava como dono, por cima da regra de mensalidade de pending.
  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_pedido.status = 'cancelado' THEN
    RAISE EXCEPTION 'Este pedido foi cancelado.'
      USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;
  IF v_pedido.status <> 'agendado' THEN
    RETURN jsonb_build_object('ok', true, 'ja_comecou', true);
  END IF;

  IF p_mesmo_assim IS NOT TRUE THEN
    v_falta := public.delivery_em_falta(v_pedido.id, v_tenant);
    IF v_falta <> '[]'::jsonb THEN
      RETURN jsonb_build_object('ok', false, 'em_falta', v_falta);
    END IF;
  END IF;

  PERFORM public.delivery_lancar_comanda(v_tenant, v_pending_id, v_pedido.comanda_agendada, now());
  UPDATE public.delivery_pedidos
     SET status = 'em_preparo', pending_id = v_pending_id, created_at = now(), updated_at = now()
   WHERE id = v_pedido.id AND tenant_id = v_tenant;

  RETURN jsonb_build_object('ok', true, 'ja_comecou', false);
END;
$$;

COMMENT ON FUNCTION public.comecar_pedido_agendado(uuid, boolean) IS
  'O pedido agendado do delivery vai para a cozinha: cria a comanda e põe em preparo. Devolve os nomes do que acabou ou saiu do cardápio, sem começar, até a pessoa confirmar.';

REVOKE ALL ON FUNCTION public.comecar_pedido_agendado(uuid, boolean) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.comecar_pedido_agendado(uuid, boolean) TO authenticated;

-- ── Conferência ───────────────────────────────────────────────────
-- Nada aqui escreve em tabela. Comentário fica de fora da busca no texto das
-- funções.
DO $conf$
DECLARE
  v_pedido   text := regexp_replace(pg_get_functiondef('public.criar_pedido_delivery(text, jsonb)'::regprocedure), '--.*', '', 'gn');
  v_cardapio text := regexp_replace(pg_get_functiondef('public.cardapio_publico(text)'::regprocedure), '--.*', '', 'gn');
  v_horario  jsonb := '{"auto": true, "dias": [5], "faixas": [{"abre": "22:00", "fecha": "01:00"}]}';
BEGIN
  -- O que as definições anteriores conquistaram continua lá.
  IF position('OR public.produto_acabou(v_prod.id, v_tenant)' in v_pedido) = 0
     OR position('OR public.combo_acabou(v_combo.id, v_tenant)' in v_pedido) = 0
     OR position('public.assinatura_ativa(v_tenant) IS NOT TRUE' in v_pedido) = 0
     OR position('''delivery_freio:''' in v_pedido) = 0
     OR position('Estabelecimento fechado para pedidos no momento.' in v_pedido) = 0
     OR position('NOT public.produto_acabou(p.id, v_tenant)' in v_cardapio) = 0
     OR position('cb.foto_url' in v_cardapio) = 0
     OR position('OFFSET 0' in v_cardapio) = 0 THEN
    RAISE EXCEPTION 'Agendar pedido: o cardápio ou o pedido perdeu uma trava que já tinha.';
  END IF;
  IF position('public.delivery_janelas(v_cfg.horario, v_cfg.tempo_preparo_min, v_cfg.agendar_dias' in v_pedido) = 0
     OR position('IF v_agendado_para IS NULL THEN' in v_pedido) = 0
     OR position('INSERT INTO public.pending' in v_pedido) > 0
     OR position('PERFORM public.delivery_freio_do_agendado(v_tenant, v_dispositivo_hash)' in v_pedido) = 0 THEN
    RAISE EXCEPTION 'Agendar pedido: o pedido não confere o horário marcado, não passa pelo freio do agendado, ou cria a comanda dele.';
  END IF;
  -- Começar é só pela função. O gatilho decide por current_user: como dono, ele
  -- deixaria todos passarem.
  IF NOT EXISTS (SELECT 1 FROM pg_trigger
                  WHERE tgname = 'delivery_pedidos_so_operacao' AND tgrelid = 'public.delivery_pedidos'::regclass
                    AND tgfoid = 'public.delivery_pedido_so_operacao()'::regprocedure AND tgenabled <> 'D')
     OR (SELECT p.prosecdef OR position('OLD.status = ''agendado'' AND NEW.status = ''em_preparo''' in p.prosrc) = 0
           FROM pg_proc p WHERE p.oid = 'public.delivery_pedido_so_operacao()'::regprocedure) THEN
    RAISE EXCEPTION 'Agendar pedido: o app ainda começa o pedido agendado direto na tabela.';
  END IF;

  -- A regra, executada: sexta das 22:00 à 01:00, vista na quinta ao meio-dia.
  IF (SELECT string_agg(to_char(j, 'DD HH24:MI'), ' ' ORDER BY j) FROM public.delivery_janelas(v_horario, 30, 3, '2027-04-22 12:00') j)
       IS DISTINCT FROM '23 22:30 23 23:00 23 23:30 24 00:00 24 00:30'
     OR EXISTS (SELECT 1 FROM public.delivery_janelas(v_horario, 30, NULL, '2027-04-22 12:00'))
     -- Aberta, na madrugada de sábado: às 00:15 não dá mais para preparar para 00:30.
     OR EXISTS (SELECT 1 FROM public.delivery_janelas(v_horario, 30, 1, '2027-04-24 00:15'))
     OR public.delivery_abertura(v_horario, 'America/Sao_Paulo', 30, NULL, '2027-04-22 15:00Z')
       IS DISTINCT FROM '{"dia": "2027-04-23", "hora": "22:00", "hoje": "2027-04-22", "janelas": null}'::jsonb
     OR public.delivery_abertura('{}'::jsonb, 'America/Sao_Paulo', 30, 7) IS NOT NULL THEN
    RAISE EXCEPTION 'Agendar pedido: a conta dos horários ou da próxima abertura está errada.';
  END IF;

  IF NOT has_function_privilege('anon', 'public.cardapio_publico(text)', 'EXECUTE')
     OR NOT has_function_privilege('anon', 'public.criar_pedido_delivery(text, jsonb)', 'EXECUTE')
     OR NOT has_function_privilege('anon', 'public.meus_pedidos_delivery(text, uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.comecar_pedido_agendado(uuid, boolean)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.comecar_pedido_agendado(uuid, boolean)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.delivery_lancar_comanda(uuid, text, jsonb, timestamptz)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.delivery_lancar_comanda(uuid, text, jsonb, timestamptz)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.delivery_em_falta(uuid, uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.delivery_freio_do_agendado(uuid, text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.delivery_freio_do_agendado(uuid, text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.delivery_janelas(jsonb, integer, integer, timestamp)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Agendar pedido: as permissões das funções mudaram.';
  END IF;
END
$conf$;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270420_agendar_pedido_do_delivery');
