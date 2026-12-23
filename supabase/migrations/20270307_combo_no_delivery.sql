-- ══════════════════════════════════════════════════════════════════
-- 20270307 · Combo no delivery próprio: subproduto, chave do site, foto
--
-- A 20270204 (revisão do delivery) já pôs o combo flexível na vitrine, os
-- grupos de escolha do combo no site e no pedido, e a lista do que vem no
-- combo. Esta migration fecha o que ficou de fora:
--
-- 1. Subproduto desligado não tirava o combo do ar. combo_indisponivel
--    olhava só os produtos do combo; "Hambúrguer + Batata" com a batata
--    desativada continuava à venda no site.
-- 2. O dono não tinha como tirar um combo só do site (o campo ativo tira
--    do PDV também), nem dar foto e descrição a ele.
--
-- A CORREÇÃO
-- 1. combos ganha foto_url, descricao e disponivel_delivery (nasce true:
--    combo cadastrado continua indo para o site, como sempre foi). Colunas
--    em combos, e não tabela nova, porque o combo não tem catálogo à parte
--    como o produto tem; a RLS de combos (gerente e administrador gravam,
--    cada estabelecimento só o seu) já é a regra certa para elas.
-- 2. combo_indisponivel: a definição da 20270204 mais duas condições, o
--    combo fora do site e o subproduto sumido ou desativado.
-- 3. cardapio_publico: a definição da 20270302 (a 20270207, com o OFFSET 0
--    no subselect dos produtos, mais produto_acabou e combo_acabou) mais
--    'foto_url' e 'descricao' em cada combo. A vitrine já lia os dois
--    campos.
--
-- Esta migration nasceu como 20270206, foi renumerada para 20270222 e
-- depois para 20270305 e para 20270307 ao juntar a main, que ganhou outra
-- 20270206, outra 20270222, a 20270305 (emissor de notas), a 20270306
-- (baixa do delivery) e redefiniu cardapio_publico na 20270207 e na 20270302. Partir
-- da 20270302 é o que mantém o OFFSET 0 e o "acabou" da cozinha.
--
-- criar_pedido_delivery não muda: ele já consulta combo_indisponivel, e a
-- recusa passa a valer para as duas condições novas sozinha.
--
-- RLS: nenhuma tabela nova, nenhuma policy nova. As duas funções continuam
-- SECURITY DEFINER com search_path fixo e as mesmas permissões.
--
-- Idempotente.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. O combo no site: foto, descrição e a chave só do site ───────
ALTER TABLE public.combos
  ADD COLUMN IF NOT EXISTS foto_url text,
  ADD COLUMN IF NOT EXISTS descricao text,
  ADD COLUMN IF NOT EXISTS disponivel_delivery boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.combos.foto_url IS
  'Foto do combo no cardápio online (bucket delivery-fotos). Só o delivery usa.';
COMMENT ON COLUMN public.combos.descricao IS
  'Descrição do combo no cardápio online. Em branco, a vitrine mostra o que vem no combo.';
COMMENT ON COLUMN public.combos.disponivel_delivery IS
  'Oferecer no cardápio online. Desligar tira o combo só do site; o PDV segue pelo campo ativo.';

-- ── 2. Quando o combo não pode ser vendido pelo site ───────────────
-- Vem de 20270204 (a última definição). Mudam duas coisas: o combo precisa
-- estar com disponivel_delivery ligado, e um subproduto do combo sumido ou
-- desativado o tira do ar. O resto é o mesmo texto, fail-closed e sem
-- STRICT (argumento nulo responde "indisponível", nunca NULL).
CREATE OR REPLACE FUNCTION public.combo_indisponivel(
  p_combo_id uuid,
  p_tenant   uuid
)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT NOT EXISTS (
           SELECT 1
           FROM public.combos c
           WHERE c.id = p_combo_id
             AND c.tenant_id = p_tenant
             AND c.ativo
             AND c.disponivel_delivery
         )
      OR EXISTS (
           SELECT 1
           FROM (
             SELECT c.item_principal_id AS produto_id
             FROM public.combos c
             WHERE c.id = p_combo_id AND c.tenant_id = p_tenant
               AND c.item_principal_id IS NOT NULL
             UNION
             SELECT cp.produto_id
             FROM public.combo_produtos cp
             WHERE cp.combo_id = p_combo_id
           ) ids
           LEFT JOIN public.products p
             ON p.id = ids.produto_id AND p.tenant_id = p_tenant
           WHERE p.id IS NULL
              OR NOT COALESCE(p.active, false)
              OR EXISTS (
                   SELECT 1
                   FROM public.produto_delivery pd
                   WHERE pd.produto_id = p.id
                     AND pd.tenant_id  = p_tenant
                     AND NOT COALESCE(pd.disponivel, false)
                 )
         )
      -- Os subprodutos que vêm no combo: sumido ou desativado tira o combo
      -- do ar, como o produto desligado já tirava.
      OR EXISTS (
           SELECT 1
           FROM public.combo_subprodutos cs
           LEFT JOIN public.subprodutos s
             ON s.id = cs.subproduto_id AND s.tenant_id = p_tenant
           WHERE cs.combo_id = p_combo_id
             AND (s.id IS NULL OR NOT COALESCE(s.ativo, false))
         );
$$;

COMMENT ON FUNCTION public.combo_indisponivel(uuid, uuid) IS
  'O combo não pode ser vendido no delivery: não existe, está inativo, está fora do site, ou um produto ou subproduto dele sumiu, está inativo ou pausado. Combo sem principal é conferido pelos outros itens.';

REVOKE EXECUTE ON FUNCTION public.combo_indisponivel(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- ── 3. O cardápio: o combo com foto e descrição ────────────────────
-- Vem de 20270302 (a última definição: a 20270207 com o OFFSET 0 no
-- subselect dos produtos, mais produto_acabou e combo_acabou). Só entram
-- 'foto_url' e 'descricao' no objeto de cada combo, aparados e nulos quando em branco
-- (a vitrine troca a descrição vazia pelo que vem no combo).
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

  RETURN v_result;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.cardapio_publico(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cardapio_publico(text) TO anon, authenticated;

-- ── Conferência ───────────────────────────────────────────────────
-- Nada aqui escreve em tabela. Comentário fica de fora da busca no texto
-- das funções.
DO $conf$
DECLARE
  v_cardapio text;
  v_combo    text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'combos'
      AND column_name = 'disponivel_delivery'
  ) THEN
    RAISE EXCEPTION 'combos ficou sem a coluna disponivel_delivery.';
  END IF;

  SELECT regexp_replace(pg_get_functiondef('public.cardapio_publico(text)'::regprocedure), '--.*', '', 'gn')
    INTO v_cardapio;
  SELECT regexp_replace(pg_get_functiondef('public.combo_indisponivel(uuid, uuid)'::regprocedure), '--.*', '', 'gn')
    INTO v_combo;

  IF position('c.disponivel_delivery' in v_combo) = 0
     OR position('public.combo_subprodutos' in v_combo) = 0
     OR position('c.item_principal_id IS NOT NULL' in v_combo) = 0 THEN
    RAISE EXCEPTION 'combo_indisponivel não confere a chave do site, o subproduto ou o combo sem principal.';
  END IF;

  IF position('cb.foto_url' in v_cardapio) = 0
     OR position('cb.descricao' in v_cardapio) = 0
     OR position('''inclui''' in v_cardapio) = 0
     OR position('ge.combo_id = cb.id' in v_cardapio) = 0
     OR position('public.combo_indisponivel(cb.id, v_tenant)' in v_cardapio) = 0
     OR position('OFFSET 0' in v_cardapio) = 0
     OR position('public.produto_acabou(p.id, v_tenant)' in v_cardapio) = 0
     OR position('public.combo_acabou(cb.id, v_tenant)' in v_cardapio) = 0 THEN
    RAISE EXCEPTION 'cardapio_publico perdeu a foto, a descrição, o que vem no combo, os grupos, o OFFSET 0 ou o que acabou na cozinha.';
  END IF;

  IF public.combo_indisponivel(gen_random_uuid(), gen_random_uuid()) IS NOT TRUE
     OR public.combo_indisponivel(NULL::uuid, NULL::uuid) IS NOT TRUE THEN
    RAISE EXCEPTION 'combo_indisponivel deixou de ser fail-closed.';
  END IF;

  IF NOT has_function_privilege('anon', 'public.cardapio_publico(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'A vitrine perdeu acesso ao cardápio.';
  END IF;
  IF has_function_privilege('anon', 'public.combo_indisponivel(uuid, uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.combo_indisponivel(uuid, uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'combo_indisponivel ficou aberto fora do servidor.';
  END IF;
END
$conf$;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270307_combo_no_delivery');
