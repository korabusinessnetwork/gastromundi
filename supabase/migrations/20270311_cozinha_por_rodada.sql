-- ══════════════════════════════════════════════════════════════════
-- 20270311 · Cozinha por rodada: o que foi lançado depois volta para a fila
--            (rodada 251, specs/cozinha-por-rodada.md)
--
-- O DEFEITO
-- O avanço do preparo mora na comanda inteira (pending.status_cozinha,
-- 20260711). A mesa que pede mais um prato com a comanda já em Pronto tem o
-- item novo dentro de um cartão que diz Pronto: ele não volta para Aguardando, o
-- tempo não recomeça e a cozinha pode não ver.
--
-- A CORREÇÃO
-- 1. pending.cozinha_rodadas guarda as rodadas da comanda. Cada lançamento é uma
--    rodada, com a hora em que CHEGOU ao banco (o pedido lançado sem internet
--    conta de quando subiu), a situação e quem avançou:
--      [{"n": 2, "situacao": "em_preparo", "chegou_em": "...",
--        "em_preparo_em": "...", "em_preparo_por": "Bea",
--        "itens": {"<uid do item>": 2, "#0": 1}}]
--    "itens" diz quanto de cada item é daquela rodada. O item sem uid (o pedido
--    do delivery e a comanda antiga) entra pela posição na lista, "#0", e troca
--    para o uid quando o app der um a ele. O que o cadastro diz que não vai para a
--    cozinha preparar (produzivel = false) não entra: o chopp lançado depois não é
--    uma rodada da cozinha.
--
--    Por que uma coluna da comanda, e não uma tabela à parte:
--    - o tempo real entrega a rodada junto do item, na mesma linha: a tela nunca
--      vê o item sem a rodada dele nem o contrário, e o lançamento continua sendo
--      uma mensagem só para cada aparelho;
--    - quem lança e quem avança travam a mesma linha, então um espera o outro e
--      não há como travarem um ao outro;
--    - a comanda que sai leva as horas do preparo para comandas_arquivadas, e
--      nada sobra para apagar;
--    - a RLS, o isolamento e a trava da mensalidade são os de pending.
--    Ela não é `items`, que o garçom e o caixa regravam inteiro: nenhuma função
--    que grava comanda conhece esta coluna.
--
-- 2. Dois gatilhos ANTES de gravar em pending, só quando itens, preparo ou
--    rodadas entram na gravação. O primeiro joga fora o que o navegador mandar em
--    cozinha_rodadas. O segundo confere as rodadas com os itens: o que falta vira
--    rodada nova em Aguardando, o que foi cancelado sai. Se ele falhar, a comanda
--    é gravada do mesmo jeito e as rodadas ficam para a próxima gravação: a
--    cozinha nunca impede a venda.
--
-- 3. Item transferido leva a situação dele. O app grava o destino antes da origem,
--    então o que entrou ainda está na outra comanda, e é de lá que vem a situação.
--    O app pode somar numa linha só o que veio de lançamentos diferentes, sem
--    dizer de onde: vêm primeiro as unidades menos adiantadas, para nunca esconder
--    o que falta fazer, e o que nenhuma comanda explica acabou de chegar.
--
-- 4. cozinha_mover_rodada é o único caminho para avançar ou voltar UMA rodada.
--    Exige a permissão Cozinha (cozinha_quem_avisa, 20270302) e a situação que a
--    tela viu: se outra estação avançou antes, responde moveu = false.
--
-- 5. Transição. status_cozinha, em_preparo_em e pronto_em passam a ser o resumo
--    das rodadas (a menos adiantada), e quem os lê continua certo. A aba aberta
--    com a versão antiga avança a comanda gravando status_cozinha direto: o
--    gatilho leva as rodadas que estavam atrás para a mesma situação, com a mesma
--    permissão. O que está em preparo ou pronto agora vira a 1ª rodada, igual.
--
-- items, total e as funções que gravam comanda não são tocados. Nenhuma tabela
-- nem regra de RLS nova: a coluna segue as de pending.
--
-- Idempotente. RODAR DEPOIS do deploy do app (a tela nova funciona sem ela, com
-- um cartão por comanda, como antes).
-- ══════════════════════════════════════════════════════════════════

ALTER TABLE public.pending ADD COLUMN IF NOT EXISTS cozinha_rodadas jsonb;

COMMENT ON COLUMN public.pending.cozinha_rodadas IS
  'As rodadas da comanda na cozinha: quanto de cada item (uid, ou #posição sem uid) chegou em cada lançamento, a hora, a situação e quem avançou. O que não vai para a cozinha preparar (produzivel = false) não entra. Escrita só pelos gatilhos de pending e por cozinha_mover_rodada (20270311).';

-- ── 1. Os itens que contam para a cozinha ──────────────────────────
-- A mesma leitura do app (chaveDoItem e quantidadeDoItem, em
-- src/features/cozinha/regras/rodadas.js): sem os cancelados e sem o que não vai
-- para a cozinha preparar (vaiParaCozinha), a chave é o uid ou a posição na lista
-- inteira, e a quantidade ausente é 1.
CREATE OR REPLACE FUNCTION public.cozinha_itens_da_comanda(p_items jsonb)
RETURNS TABLE (ord integer, chave text, item jsonb, qtd numeric)
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT x.ord, x.chave, x.item, x.qtd
    FROM (SELECT (t.o - 1)::integer AS ord,
                 COALESCE(NULLIF(t.e ->> 'uid', ''), '#' || (t.o - 1)) AS chave,
                 t.e AS item,
                 CASE WHEN t.e ->> 'qty' ~ '^[0-9]{1,9}(\.[0-9]+)?$' THEN (t.e ->> 'qty')::numeric ELSE 1 END AS qtd
            FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_items) = 'array' THEN p_items ELSE '[]'::jsonb END)
                 WITH ORDINALITY AS t(e, o)
           WHERE jsonb_typeof(t.e) = 'object'
             AND NOT public.item_da_comanda_cancelado(t.e)
             AND t.e -> 'produzivel' IS DISTINCT FROM 'false'::jsonb) AS x
   WHERE x.qtd > 0;
$$;

REVOKE ALL ON FUNCTION public.cozinha_itens_da_comanda(jsonb) FROM PUBLIC, anon, authenticated, service_role;

-- O mesmo item, como o app compara para somar na transferência (mesmoItemDeVenda,
-- em src/features/cardapio/regras/combos.js): o produto, o combo e as escolhas, em
-- qualquer ordem. Nome e preço podem ter mudado no cadastro entre um lançamento e
-- outro, e o app soma do mesmo jeito.
CREATE OR REPLACE FUNCTION public.cozinha_mesmo_item(p_a jsonb, p_b jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT p_a -> 'id' IS NOT DISTINCT FROM p_b -> 'id'
     AND p_a #>> '{combo,comboId}' IS NOT DISTINCT FROM p_b #>> '{combo,comboId}'
     AND ARRAY(SELECT concat_ws(':', e ->> 'produtoId', COALESCE(e ->> 'qtd', '1')) FROM jsonb_path_query(p_a, '$.combo.escolhas[*]') e ORDER BY 1)
       = ARRAY(SELECT concat_ws(':', e ->> 'produtoId', COALESCE(e ->> 'qtd', '1')) FROM jsonb_path_query(p_b, '$.combo.escolhas[*]') e ORDER BY 1);
$$;

REVOKE ALL ON FUNCTION public.cozinha_mesmo_item(jsonb, jsonb) FROM PUBLIC, anon, authenticated, service_role;

-- ── 2. A comanda de antes desta migration ──────────────────────────
-- Uma rodada só, com a situação e as horas que a comanda já tinha.
CREATE OR REPLACE FUNCTION public.cozinha_rodada_inicial(
  p_items jsonb, p_situacao text, p_chegou_em timestamptz, p_em_preparo_em timestamptz, p_pronto_em timestamptz)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT CASE WHEN count(*) = 0 THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
           'n', 1,
           'situacao', COALESCE(p_situacao, 'aguardando'),
           'chegou_em', COALESCE(p_chegou_em, now()),
           'em_preparo_em', CASE WHEN p_situacao IN ('em_preparo', 'pronto') THEN COALESCE(p_em_preparo_em, p_chegou_em) END,
           'pronto_em', CASE WHEN p_situacao = 'pronto' THEN COALESCE(p_pronto_em, p_em_preparo_em, p_chegou_em) END,
           'itens', jsonb_object_agg(x.chave, x.qtd)))) END
    FROM (SELECT i.chave, sum(i.qtd) AS qtd
            FROM public.cozinha_itens_da_comanda(p_items) i
           GROUP BY i.chave) AS x;
$$;

REVOKE ALL ON FUNCTION public.cozinha_rodada_inicial(jsonb, text, timestamptz, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated, service_role;

-- ── 3. As rodadas conferidas com os itens ──────────────────────────
-- p_antes é a lista com que p_rodadas foi montada, ou nula quando a comanda está
-- nascendo; p_depois, a que vale agora. p_tenant vazio não procura a origem do item
-- transferido.
CREATE OR REPLACE FUNCTION public.cozinha_conferir_rodadas(
  p_rodadas jsonb, p_antes jsonb, p_depois jsonb, p_comanda text, p_tenant uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rodadas jsonb := CASE WHEN jsonb_typeof(p_rodadas) = 'array' THEN p_rodadas ELSE '[]'::jsonb END;
  v_troca   jsonb := '{}'::jsonb;
  v_buscas  jsonb[];
  v_falta   jsonb;
  v_agora   jsonb := jsonb_build_object('situacao', 'aguardando', 'chegou_em', now());
BEGIN
  -- O item sem uid é conhecido pela posição, e a posição muda: ele ganha uid
  -- quando o app regrava a comanda, ou sobe quando outro sai da lista. É o mesmo
  -- item quando tudo nele é igual, fora o uid e a quantidade.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_rodadas) AS r(v), jsonb_object_keys(r.v -> 'itens') AS k(chave)
              WHERE k.chave LIKE '#%') THEN
    SELECT COALESCE(jsonb_object_agg(a.chave, d.chave), '{}'::jsonb)
      INTO v_troca
      FROM (SELECT i.chave, i.item - 'uid' - 'qty' AS corpo,
                   row_number() OVER (PARTITION BY i.item - 'uid' - 'qty' ORDER BY i.ord) AS vez
              FROM public.cozinha_itens_da_comanda(p_antes) i
             WHERE i.chave LIKE '#%') AS a
      JOIN (SELECT i.chave, i.item - 'uid' - 'qty' AS corpo,
                   row_number() OVER (PARTITION BY i.item - 'uid' - 'qty' ORDER BY i.ord) AS vez
              FROM public.cozinha_itens_da_comanda(p_depois) i
             WHERE i.chave LIKE '#%'
                OR i.chave NOT IN (SELECT o.chave FROM public.cozinha_itens_da_comanda(p_antes) o)) AS d
        ON d.corpo = a.corpo AND d.vez = a.vez;
  END IF;

  -- Cada rodada fica com o que ainda vale. Quando a quantidade caiu (cancelamento
  -- de uma parte, item que foi para outra comanda), quem perde é a rodada menos
  -- adiantada e, entre iguais, a mais nova.
  WITH itens AS (
    SELECT i.chave, sum(i.qtd) AS qtd
      FROM public.cozinha_itens_da_comanda(p_depois) i
     GROUP BY i.chave
  ), rodadas AS (
    SELECT r.v, (r.v ->> 'n')::integer AS n,
           CASE r.v ->> 'situacao' WHEN 'pronto' THEN 3 WHEN 'em_preparo' THEN 2 ELSE 1 END AS posto
      FROM jsonb_array_elements(v_rodadas) AS r(v)
  ), guardado AS (
    SELECT r.n, r.posto, k.value::numeric AS qtd,
           CASE WHEN k.key LIKE '#%' THEN v_troca ->> k.key ELSE k.key END AS chave
      FROM rodadas r CROSS JOIN LATERAL jsonb_each_text(r.v -> 'itens') AS k
  ), cabe AS (
    SELECT g.n, g.chave,
           least(g.qtd, i.qtd - COALESCE(sum(g.qtd) OVER (
             PARTITION BY g.chave ORDER BY g.posto DESC, g.n
             ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0)) AS qtd
      FROM guardado g JOIN itens i ON i.chave = g.chave
  )
  SELECT COALESCE(jsonb_agg(r.v || jsonb_build_object('itens', COALESCE(
           (SELECT jsonb_object_agg(c.chave, c.qtd) FROM cabe c WHERE c.n = r.n AND c.qtd > 0), '{}'::jsonb)) ORDER BY r.n), '[]'::jsonb)
    INTO v_rodadas
    FROM rodadas r;

  -- O que nenhuma rodada tem: item novo, ou quantidade que subiu num item que já
  -- estava aqui (a transferência soma na linha do mesmo produto).
  WITH guardado AS (
    SELECT k.key AS chave, sum(k.value::numeric) AS qtd
      FROM jsonb_array_elements(v_rodadas) AS r(v) CROSS JOIN LATERAL jsonb_each_text(r.v -> 'itens') AS k
     GROUP BY k.key
  ), itens AS (
    SELECT i.chave, sum(i.qtd) AS qtd, min(i.ord) AS ord, (array_agg(i.item ORDER BY i.ord))[1] AS item
      FROM public.cozinha_itens_da_comanda(p_depois) i
     GROUP BY i.chave
  ), falta AS (
    SELECT i.chave, i.ord, i.item, i.qtd - COALESCE(g.qtd, 0) AS qtd, g.chave IS NULL AS novo
      FROM itens i LEFT JOIN guardado g ON g.chave = i.chave
     WHERE i.qtd > COALESCE(g.qtd, 0)
  )
  SELECT jsonb_agg(to_jsonb(f)),
         array_agg(DISTINCT jsonb_build_array(CASE
           WHEN f.novo THEN jsonb_build_object('launched_at', f.item -> 'launched_at')
           WHEN f.item ? 'id' THEN jsonb_build_object('id', f.item -> 'id')
           ELSE '{}'::jsonb END))
           FILTER (WHERE NOT f.novo OR jsonb_typeof(f.item -> 'launched_at') = 'string')
    INTO v_falta, v_buscas
    FROM falta f;

  IF v_falta IS NULL THEN
    RETURN v_rodadas;
  END IF;

  -- De onde veio (acoesTransferencia.js). Só as comandas abertas deste
  -- estabelecimento, e só as unidades do mesmo item:
  --  - a quantidade que subiu pode ter vindo de qualquer uma;
  --  - o item novo veio da comanda que tem a cópia exata dele (o launched_at vai
  --    junto). Na comanda que nasce, e quando entrou uma unidade só, veio daquela
  --    linha. Senão o app pode ter somado mais de um lançamento nela, e valem todas
  --    as linhas do mesmo item na comanda de origem.
  -- As unidades menos adiantadas vêm primeiro, até completar o que entrou: o que
  -- falta fazer nunca fica escondido. O que sobrar sem origem acabou de chegar.
  WITH falta AS (
    SELECT f.*, f.item - 'uid' - 'qty' AS corpo
      FROM jsonb_to_recordset(v_falta) AS f(chave text, ord integer, item jsonb, qtd numeric, novo boolean)
  ), outras AS MATERIALIZED (
    -- O item sem rodada (a conferência falhou naquela comanda) conta como por fazer.
    SELECT p.id, i.item, i.item - 'uid' - 'qty' AS corpo,
           COALESCE((r.v -> 'itens' ->> i.chave)::numeric, i.qtd) AS qtd,
           COALESCE(r.v - 'n' - 'itens', v_agora) AS dados
      FROM public.pending p
      CROSS JOIN LATERAL public.cozinha_itens_da_comanda(p.items) i
      LEFT JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(p.cozinha_rodadas) = 'array' THEN p.cozinha_rodadas ELSE '[]'::jsonb END) AS r(v)
        ON r.v -> 'itens' ? i.chave
     WHERE v_buscas IS NOT NULL
       AND p.tenant_id = p_tenant
       AND p.id <> p_comanda
       AND p.items @> ANY (v_buscas)
  ), origem AS (
    SELECT f.chave, f.ord, f.qtd AS falta, o.qtd, o.dados,
           COALESCE(sum(o.qtd) OVER (
             PARTITION BY f.chave
             ORDER BY CASE o.dados ->> 'situacao' WHEN 'pronto' THEN 3 WHEN 'em_preparo' THEN 2 ELSE 1 END,
                      (o.dados ->> 'chegou_em')::timestamptz, o.id
             ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS antes
      FROM falta f
      JOIN outras o ON o.item -> 'id' IS NOT DISTINCT FROM f.item -> 'id'
                   AND public.cozinha_mesmo_item(o.item, f.item)
     WHERE NOT f.novo
        OR (jsonb_typeof(f.item -> 'launched_at') = 'string'
            AND CASE WHEN p_antes IS NULL OR f.qtd <= 1
                  THEN o.corpo = f.corpo
                  ELSE EXISTS (SELECT 1 FROM outras c WHERE c.id = o.id AND c.corpo = f.corpo) END)
  ), chegada AS (
    SELECT g.chave, g.ord, g.dados, least(g.qtd, g.falta - g.antes) AS qtd
      FROM origem g
     WHERE g.antes < g.falta
    UNION ALL
    SELECT f.chave, f.ord, v_agora, f.qtd - COALESCE(t.qtd, 0)
      FROM falta f
      LEFT JOIN (SELECT g.chave, sum(g.qtd) AS qtd FROM origem g GROUP BY g.chave) AS t ON t.chave = f.chave
     WHERE f.qtd > COALESCE(t.qtd, 0)
  ), novas AS (
    SELECT x.dados, jsonb_object_agg(x.chave, x.qtd) AS itens,
           row_number() OVER (ORDER BY (x.dados ->> 'chegou_em')::timestamptz, min(x.ord), x.dados) AS vez
      FROM (SELECT c.dados, c.chave, min(c.ord) AS ord, sum(c.qtd) AS qtd
              FROM chegada c
             GROUP BY c.dados, c.chave) AS x
     GROUP BY x.dados
  )
  SELECT v_rodadas || jsonb_agg(n.dados || jsonb_build_object(
           'n', n.vez + COALESCE((SELECT max((r.v ->> 'n')::integer) FROM jsonb_array_elements(v_rodadas) AS r(v)), 0),
           'itens', n.itens) ORDER BY n.vez)
    INTO v_rodadas
    FROM novas n;

  RETURN v_rodadas;
END;
$$;

REVOKE ALL ON FUNCTION public.cozinha_conferir_rodadas(jsonb, jsonb, jsonb, text, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- ── 4. Uma rodada em outra situação ────────────────────────────────
-- Voltar desfaz só o último passo: de pronto para em preparo o tempo do preparo
-- continua de onde estava; de volta para a fila, conta de novo da chegada.
CREATE OR REPLACE FUNCTION public.cozinha_rodada_em(p_rodada jsonb, p_situacao text, p_quem text)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT CASE p_situacao
    WHEN 'aguardando' THEN
      (p_rodada - 'em_preparo_em' - 'em_preparo_por' - 'pronto_em' - 'pronto_por')
        || jsonb_build_object('situacao', 'aguardando')
    WHEN 'em_preparo' THEN
      jsonb_build_object('em_preparo_em', now(), 'em_preparo_por', p_quem)
        || (p_rodada - 'pronto_em' - 'pronto_por')
        || jsonb_build_object('situacao', 'em_preparo')
    ELSE
      jsonb_build_object('em_preparo_em', now(), 'em_preparo_por', p_quem)
        || p_rodada
        || jsonb_build_object('situacao', 'pronto', 'pronto_em', now(), 'pronto_por', p_quem)
  END;
$$;

REVOKE ALL ON FUNCTION public.cozinha_rodada_em(jsonb, text, text) FROM PUBLIC, anon, authenticated, service_role;

-- ── 5. O navegador não escreve as rodadas ──────────────────────────
-- pending aceita gravação de qualquer login do estabelecimento. O que vier em
-- cozinha_rodadas é jogado fora, sem recusar: recusar derrubaria o lançamento.
-- Dentro das funções do banco current_user é o dono, e elas passam.
CREATE OR REPLACE FUNCTION public.comanda_rodadas_so_pelo_banco()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.cozinha_rodadas := NULL;
    ELSE
      NEW.cozinha_rodadas := OLD.cozinha_rodadas;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.comanda_rodadas_so_pelo_banco() FROM PUBLIC, anon, authenticated, service_role;

-- ── 6. As rodadas acompanham a comanda ─────────────────────────────
-- jit = off: o Postgres superestima as listas em jsonb e compilaria a consulta a
-- cada lançamento, uns 20 ms à toa. Sem isso, a conferência fica em 2 ms com 50
-- comandas abertas.
CREATE OR REPLACE FUNCTION public.comanda_rodadas_da_cozinha()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET jit = off
AS $$
DECLARE
  v_antes    jsonb;
  v_rodadas  jsonb := '[]'::jsonb;
  v_mudou    boolean := true;
  v_pela_aba boolean := false;
  v_quem     text;
  v_situacao text;
  v_preparo  timestamptz;
  v_pronto   timestamptz;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    v_antes   := OLD.items;
    v_mudou   := NEW.items IS DISTINCT FROM OLD.items;
    v_rodadas := COALESCE(NEW.cozinha_rodadas, public.cozinha_rodada_inicial(
                   OLD.items, OLD.status_cozinha, OLD.created_at, OLD.em_preparo_em, OLD.pronto_em));
    -- A aba com a versão antiga grava a situação direto na comanda.
    v_pela_aba := NEW.status_cozinha IS DISTINCT FROM OLD.status_cozinha
                  AND NEW.cozinha_rodadas IS NOT DISTINCT FROM OLD.cozinha_rodadas;
  END IF;

  IF v_mudou THEN
    v_rodadas := public.cozinha_conferir_rodadas(v_rodadas, v_antes, NEW.items, NEW.id,
                   CASE WHEN NEW.tenant_id = public.tenant_atual_id() THEN NEW.tenant_id END);
  END IF;

  -- Só avança, como a tela antiga faz, e só quem tem a permissão Cozinha: sem
  -- ela, a situação da comanda volta a ser a das rodadas, logo abaixo.
  IF v_pela_aba AND NEW.status_cozinha IN ('em_preparo', 'pronto') THEN
    BEGIN
      SELECT q.nome INTO v_quem FROM public.cozinha_quem_avisa() q;
      SELECT jsonb_agg(CASE
               WHEN r.v ->> 'situacao' = 'aguardando'
                 OR (r.v ->> 'situacao' = 'em_preparo' AND NEW.status_cozinha = 'pronto')
               THEN public.cozinha_rodada_em(r.v, NEW.status_cozinha, v_quem)
               ELSE r.v END ORDER BY r.o)
        INTO v_rodadas
        FROM jsonb_array_elements(v_rodadas) WITH ORDINALITY AS r(v, o);
      v_rodadas := COALESCE(v_rodadas, '[]'::jsonb);
    EXCEPTION WHEN insufficient_privilege THEN
      NULL;
    END;
  END IF;

  -- O resumo para quem lê a comanda inteira: a rodada menos adiantada. A que só
  -- tem o que não vai para a cozinha preparar não espera nada dela.
  SELECT CASE WHEN min(x.posto) = 3 THEN 'pronto'
              WHEN min(x.posto) = 2 THEN 'em_preparo'
              WHEN count(*) = 0 AND EXISTS (
                SELECT 1 FROM jsonb_path_query(NEW.items, '$[*]') e
                 WHERE jsonb_typeof(e) = 'object' AND NOT public.item_da_comanda_cancelado(e)) THEN 'pronto'
              ELSE 'aguardando' END,
         CASE min(x.posto) WHEN 3 THEN max(x.preparo) WHEN 2 THEN min(x.preparo) FILTER (WHERE x.posto = 2) END,
         CASE min(x.posto) WHEN 3 THEN max(x.pronto) END
    INTO v_situacao, v_preparo, v_pronto
    FROM (SELECT CASE r.v ->> 'situacao' WHEN 'pronto' THEN 3 WHEN 'em_preparo' THEN 2 ELSE 1 END AS posto,
                 (r.v ->> 'em_preparo_em')::timestamptz AS preparo,
                 (r.v ->> 'pronto_em')::timestamptz AS pronto
            FROM jsonb_array_elements(v_rodadas) AS r(v)
           WHERE r.v -> 'itens' <> '{}'::jsonb) AS x;

  NEW.cozinha_rodadas := v_rodadas;
  NEW.status_cozinha  := v_situacao;
  NEW.em_preparo_em   := v_preparo;
  NEW.pronto_em       := v_pronto;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- A comanda é gravada do mesmo jeito. A próxima gravação confere de novo, e até
  -- lá a tela mostra em Aguardando o que nenhuma rodada tem.
  RAISE WARNING 'cozinha por rodada: as rodadas não foram conferidas (%)', SQLSTATE;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.comanda_rodadas_da_cozinha() FROM PUBLIC, anon, authenticated, service_role;

-- ── 7. O que já está aberto vira a 1ª rodada, como está ────────────
UPDATE public.pending p
   SET cozinha_rodadas = public.cozinha_rodada_inicial(p.items, p.status_cozinha, p.created_at, p.em_preparo_em, p.pronto_em)
 WHERE p.cozinha_rodadas IS NULL;

-- Os gatilhos do mesmo momento rodam em ordem de nome: primeiro o do
-- cancelamento (20270209), depois estes dois, nesta ordem.
DROP TRIGGER IF EXISTS pending_cozinha_1_so_pelo_banco ON public.pending;
CREATE TRIGGER pending_cozinha_1_so_pelo_banco
  BEFORE INSERT OR UPDATE OF cozinha_rodadas ON public.pending
  FOR EACH ROW EXECUTE FUNCTION public.comanda_rodadas_so_pelo_banco();

DROP TRIGGER IF EXISTS pending_cozinha_2_rodadas ON public.pending;
CREATE TRIGGER pending_cozinha_2_rodadas
  BEFORE INSERT OR UPDATE OF items, status_cozinha, em_preparo_em, pronto_em, cozinha_rodadas ON public.pending
  FOR EACH ROW EXECUTE FUNCTION public.comanda_rodadas_da_cozinha();

-- ── 8. Avançar ou voltar uma rodada ────────────────────────────────
-- Devolve { moveu, situacao, cozinha_rodadas }. moveu = false: a rodada não está
-- mais como a tela mostrava (outra estação mexeu, ou os itens dela saíram), e a
-- tela mostra o que voltou.
CREATE OR REPLACE FUNCTION public.cozinha_mover_rodada(p_comanda_id text, p_rodada integer, p_de text, p_para text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
SET jit = off
AS $$
DECLARE
  v_tenant   uuid := public.tenant_atual_id();
  v_quem     text;
  v_comanda  record;
  v_rodadas  jsonb;
  v_situacao text;
BEGIN
  SELECT q.nome INTO v_quem FROM public.cozinha_quem_avisa() q;

  IF p_rodada IS NULL OR COALESCE(p_de || '>' || p_para, '') NOT IN
     ('aguardando>em_preparo', 'em_preparo>pronto', 'em_preparo>aguardando', 'pronto>em_preparo') THEN
    RAISE EXCEPTION 'Este passo do preparo não existe. Atualize a tela e tente de novo.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- A função roda como dono: o recorte do estabelecimento é explícito. A linha
  -- travada faz a segunda estação esperar a primeira e ver o que ela deixou.
  SELECT p.items, p.cozinha_rodadas, p.status_cozinha, p.created_at, p.em_preparo_em, p.pronto_em
    INTO v_comanda
    FROM public.pending p
   WHERE p.id = p_comanda_id
     AND p.tenant_id = v_tenant
     FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Esta comanda já foi fechada ou cancelada.'
      USING ERRCODE = 'no_data_found';
  END IF;

  -- Conferidas de novo, para o item que ficou sem rodada (o gatilho falhou na
  -- gravação dele) poder avançar também.
  v_rodadas := public.cozinha_conferir_rodadas(
    COALESCE(v_comanda.cozinha_rodadas, public.cozinha_rodada_inicial(v_comanda.items, v_comanda.status_cozinha,
      v_comanda.created_at, v_comanda.em_preparo_em, v_comanda.pronto_em)),
    v_comanda.items, v_comanda.items, p_comanda_id, v_tenant);

  SELECT r.v ->> 'situacao' INTO v_situacao
    FROM jsonb_array_elements(v_rodadas) AS r(v)
   WHERE (r.v ->> 'n')::integer = p_rodada
     AND r.v -> 'itens' <> '{}'::jsonb;

  IF v_situacao IS DISTINCT FROM p_de THEN
    RETURN jsonb_build_object('moveu', false, 'situacao', v_situacao, 'cozinha_rodadas', v_rodadas);
  END IF;

  SELECT jsonb_agg(CASE WHEN (r.v ->> 'n')::integer = p_rodada
                        THEN public.cozinha_rodada_em(r.v, p_para, v_quem) ELSE r.v END ORDER BY r.o)
    INTO v_rodadas
    FROM jsonb_array_elements(v_rodadas) WITH ORDINALITY AS r(v, o);

  UPDATE public.pending p
     SET cozinha_rodadas = v_rodadas
   WHERE p.id = p_comanda_id
     AND p.tenant_id = v_tenant;

  RETURN jsonb_build_object('moveu', true, 'situacao', p_para, 'cozinha_rodadas', v_rodadas);
END;
$$;

COMMENT ON FUNCTION public.cozinha_mover_rodada(text, integer, text, text) IS
  'A cozinha avança (aguardando, em_preparo, pronto) ou volta um passo de uma rodada da comanda. Exige a permissão Cozinha e a situação que a tela viu.';

REVOKE ALL ON FUNCTION public.cozinha_mover_rodada(text, integer, text, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.cozinha_mover_rodada(text, integer, text, text) TO authenticated;

SELECT public.vigia_aceitar('20270311_cozinha_por_rodada');
