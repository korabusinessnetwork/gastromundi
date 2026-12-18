-- ══════════════════════════════════════════════════════════════════
-- 20270203 · Revisão do pedido do delivery (revisão de 2026-12-18,
--            frente A da rodada de correção do delivery)
--
-- O QUE ESTAVA ERRADO
-- 1. Quantidade sem teto. A quantidade de cada opção ({"id": ..., "qtd": n})
--    só tinha piso. criar_pedido_delivery repete o preço da opção pela
--    quantidade (generate_series) ANTES de conferir o máximo do grupo, então
--    um visitante sem login mandava qtd 2000000000 e cada chamada ocupava um
--    núcleo e gigabytes de disco temporário até o limite de 5 s do anon. O
--    banco é um só para todos os estabelecimentos.
-- 2. Recusas mudas. "Item indisponível." não dizia qual item, e o pedido
--    mínimo saía com ponto ("R$ 25.5").
-- 3. Combo de montar. cardapio_publico devolvia o combo só com id, nome e
--    preço; os grupos de escolha do combo (grupos_escolha.combo_id) nunca
--    chegavam à vitrine, e criar_pedido_delivery cobrava só o preço do combo,
--    sem conferir mínimo nem gravar o que foi escolhido. O combo sem item
--    principal (o combo flexível) nem aparecia: combo_indisponivel tratava o
--    principal vazio como produto que sumiu.
-- 4. Grupo obrigatório sem opção. montar_grupo_escolha_delivery tirava da
--    vitrine o grupo que ficou sem opção, e o servidor continuava exigindo o
--    mínimo dele: o cliente montava o pedido inteiro e era recusado por um
--    grupo que nunca viu. A opção pausada no delivery (produto_delivery
--    .disponivel) continuava oferecida e aceita dentro do grupo de escolha.
-- 5. Bairro com acento. A faixa "Sao Joao" não casava com o "São João" do
--    ViaCEP, e o cliente lia "fora da área de entrega".
-- 6. O pedido não guardava, em texto legível, o que o cliente escolheu em
--    cada item, nem se o cartão é de crédito ou de débito.
--
-- A CORREÇÃO
-- • Colunas novas (contratos C1 e C2 da rodada):
--     delivery_pedidos.cartao_tipo ('credito' | 'debito' | NULL)
--     delivery_pedido_itens.escolhas_texto ("2x Bacon, Cheddar, Borda: Catupiry")
--   Pedido antigo fica com NULL nas duas. Vitrine antiga em cache que mande
--   cartão sem o tipo grava NULL em vez de ser recusada.
-- • Funções pequenas e puras, reaproveitáveis: texto_comparavel (sem acento,
--   sem diferença de maiúscula, espaços normalizados; translate em vez de
--   unaccent, como em categoria_interna), texto_reais ("R$ 1.250,50") e
--   delivery_qtd_do_payload (a quantidade que veio no pedido, tolerante e
--   com teto, nunca erro de conversão).
-- • criar_pedido_delivery: teto de 100 linhas, 500 unidades por item (os
--   mesmos dos gatilhos de 20260905, agora ANTES de qualquer laço), 100
--   escolhas por item e 500 porções por opção (só contra número absurdo; o
--   máximo de cada grupo continua valendo, e um "cento de salgados" com 50
--   de um e 50 de outro passa); mínimo e máximo do grupo são conferidos
--   antes do preço. O preço do grupo sai da conta com a quantidade (preço
--   vezes porções, a mais cara, média ponderada), sem repetir o preço numa
--   lista, então o custo não cresce com o número de porções. Recusas dizem
--   o nome do item, mas só de item que esteve na vitrine: o id do produto é
--   sequencial, e o nome de qualquer id deixaria listar o cadastro da loja.
--   Combo passa pelo mesmo caminho do produto: grupos de escolha validados,
--   cobrados pela regra do grupo e escritos na via da cozinha. Na retirada,
--   o "levar maquininha" de uma vitrine antiga em cache é ignorado.
-- • montar_grupo_escolha_delivery: devolve o grupo obrigatório vazio com
--   itens [] (a vitrine mostra "Indisponível no momento"), e não oferece
--   opção pausada no delivery. O servidor recusa a mesma opção.
-- • combo_indisponivel: o combo sem item principal deixa de ser dado como
--   indisponível; os produtos dele continuam conferidos.
-- • cardapio_publico: cada combo leva 'grupos' (mesmo formato dos grupos de
--   produto) e 'inclui' (o que já vem no combo).
-- • calcular_taxa_entrega: o bairro é comparado por texto_comparavel. A
--   validação do bairro em criar_pedido_delivery é esta mesma função.
--
-- O que não muda: assinatura ativa (GMV01) antes de tudo, horário no fuso da
-- loja, telefone obrigatório, retirada, cliente do delivery, aceite
-- automático, via que sai sozinha (launched_at), numeração do dia, freios de
-- 20260905, 20260921 e 20270127 (gatilhos no INSERT), nomes, argumentos,
-- SECURITY DEFINER e permissões das funções públicas.
--
-- Idempotente.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. Colunas ─────────────────────────────────────────────────────
ALTER TABLE public.delivery_pedidos
  ADD COLUMN IF NOT EXISTS cartao_tipo text;

DO $cartao$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'delivery_pedidos_cartao_tipo_check'
      AND conrelid = 'public.delivery_pedidos'::regclass
  ) THEN
    ALTER TABLE public.delivery_pedidos
      ADD CONSTRAINT delivery_pedidos_cartao_tipo_check
      CHECK (cartao_tipo IN ('credito', 'debito'));
  END IF;
END;
$cartao$;

COMMENT ON COLUMN public.delivery_pedidos.cartao_tipo IS
  'Com forma_pagamento cartao: credito ou debito, como o cliente escolheu na vitrine. NULL em pedido antigo, em outra forma de pagamento e na vitrine antiga que ainda não perguntava.';

ALTER TABLE public.delivery_pedido_itens
  ADD COLUMN IF NOT EXISTS escolhas_texto text;

COMMENT ON COLUMN public.delivery_pedido_itens.escolhas_texto IS
  'O que o cliente escolheu no item, escrito pelo servidor com os nomes do cadastro: complementos com quantidade e "Grupo: opção" dos grupos de escolha, separados por vírgula. NULL em pedido antigo e em item sem escolha.';

-- ── 2. Funções pequenas ────────────────────────────────────────────

-- Texto para comparar nomes digitados por pessoas diferentes: sem acento,
-- sem diferença de maiúscula e com os espaços normalizados. translate em
-- vez de unaccent porque a extensão não é garantida em todo projeto
-- Supabase (mesma escolha de categoria_interna, 20260918). As maiúsculas
-- acentuadas estão na lista porque lower() não as converte em todo locale.
CREATE OR REPLACE FUNCTION public.texto_comparavel(p_texto text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT btrim(regexp_replace(
           translate(
             lower(COALESCE(p_texto, '')),
             'áàâãäåéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÅÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ',
             'aaaaaaeeeeiiiiooooouuuucnaaaaaaeeeeiiiiooooouuuucn'
           ),
           '\s+', ' ', 'g'
         ));
$$;

COMMENT ON FUNCTION public.texto_comparavel(text) IS
  'Texto sem acento, minúsculo e com espaços normalizados, para comparar nomes digitados (bairro da faixa de entrega).';

REVOKE EXECUTE ON FUNCTION public.texto_comparavel(text) FROM PUBLIC, anon, authenticated;

-- Valor em reais no formato brasileiro, para recado ao cliente. O padrão
-- usa ',' e '.' literais (não G e D, que dependem do locale do servidor) e
-- depois troca um pelo outro.
CREATE OR REPLACE FUNCTION public.texto_reais(p_valor numeric)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT 'R$ ' || translate(
           to_char(round(COALESCE(p_valor, 0), 2), 'FM999,999,999,990.00'),
           ',.', '.,'
         );
$$;

COMMENT ON FUNCTION public.texto_reais(numeric) IS
  'Valor em reais no formato brasileiro (R$ 1.250,50), para as recusas que o cliente lê.';

REVOKE EXECUTE ON FUNCTION public.texto_reais(numeric) FROM PUBLIC, anon, authenticated;

-- A quantidade que veio no pedido (do item ou de uma opção), lida sem
-- nunca derrubar a função com erro de conversão:
--   ausente, null ou texto vazio  → 1 (o pedido de sempre);
--   número ou texto de número     → truncado, com piso 1 e teto 1000000;
--   qualquer outra coisa          → NULL (quem chama recusa com recado).
-- O teto de 1000000 só existe para a conta seguinte não estourar o inteiro:
-- o teto de verdade (500 por item, 500 porções por opção) é cobrado por quem chama,
-- com a mensagem certa. SET search_path impede que o planejador embuta a
-- função e tente converter um texto constante em número antes do CASE.
CREATE OR REPLACE FUNCTION public.delivery_qtd_do_payload(p_valor jsonb)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_valor IS NULL OR jsonb_typeof(p_valor) = 'null' THEN 1
    WHEN jsonb_typeof(p_valor) = 'number'
      THEN GREATEST(1, LEAST(trunc((p_valor #>> '{}')::numeric), 1000000))::integer
    WHEN jsonb_typeof(p_valor) = 'string' AND btrim(p_valor #>> '{}') = '' THEN 1
    WHEN jsonb_typeof(p_valor) = 'string' AND btrim(p_valor #>> '{}') ~ '^-?[0-9]{1,18}$'
      THEN GREATEST(1, LEAST(btrim(p_valor #>> '{}')::numeric, 1000000))::integer
    ELSE NULL
  END;
$$;

COMMENT ON FUNCTION public.delivery_qtd_do_payload(jsonb) IS
  'Quantidade vinda do pedido da vitrine: 1 quando ausente, piso 1 e teto 1000000, NULL quando não é número.';

REVOKE EXECUTE ON FUNCTION public.delivery_qtd_do_payload(jsonb) FROM PUBLIC, anon, authenticated;

-- ── 3. O grupo de escolha no formato da vitrine ────────────────────
-- Vem de 20261219 (a única definição), com duas mudanças:
--   • a opção cujo produto está pausado no delivery (produto_delivery
--     .disponivel falso) não é oferecida. Mesma polaridade de
--     combo_indisponivel: produto SEM linha em produto_delivery continua
--     valendo, porque a opção pode ser um produto vendido só dentro de outro;
--   • o grupo obrigatório que ficou sem opção volta com itens [] em vez de
--     sumir. A vitrine já mostra "Indisponível no momento" para isso
--     (grupoImpossivel), e o servidor recusa o mesmo produto: os dois lados
--     concordam. Grupo opcional vazio continua de fora, ele só ocuparia
--     espaço.
-- Serve igual para grupo de produto e de combo: o grupo é lido pelo id.
CREATE OR REPLACE FUNCTION public.montar_grupo_escolha_delivery(
  p_grupo_id uuid,
  p_tenant   uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_grupo  public.grupos_escolha;
  v_regra  text;
  v_itens  jsonb;
BEGIN
  SELECT * INTO v_grupo
  FROM public.grupos_escolha
  WHERE id = p_grupo_id AND tenant_id = p_tenant;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_regra := COALESCE(NULLIF(v_grupo.regra_preco, ''), 'soma');
  IF v_regra NOT IN ('soma', 'maior', 'media') THEN
    v_regra := 'soma';
  END IF;

  IF v_grupo.origem = 'categoria' THEN
    SELECT COALESCE(jsonb_agg(
             jsonb_build_object(
               'id',    'cat:' || pr.id::text,
               'nome',  pr.name,
               'preco', CASE WHEN v_regra = 'soma' THEN 0
                             ELSE COALESCE(pr.price, 0) END
             ) ORDER BY pr.name
           ), '[]'::jsonb)
    INTO v_itens
    FROM public.products pr
    WHERE pr.tenant_id = p_tenant
      AND pr.active
      AND pr.category = v_grupo.categoria
      AND NOT public.categoria_interna(pr.category)
      AND NOT EXISTS (
            SELECT 1 FROM public.produto_delivery pd
            WHERE pd.produto_id = pr.id
              AND pd.tenant_id  = p_tenant
              AND NOT COALESCE(pd.disponivel, false)
          );
  ELSE
    SELECT COALESCE(jsonb_agg(
             jsonb_build_object(
               'id',    gei.id,
               'nome',  pr.name,
               'preco', CASE
                          WHEN COALESCE(gei.preco_customizado, 0) > 0
                            THEN gei.preco_customizado
                          WHEN v_regra = 'soma' THEN 0
                          ELSE COALESCE(pr.price, 0)
                        END
             ) ORDER BY gei.ordem, pr.name
           ), '[]'::jsonb)
    INTO v_itens
    FROM public.grupo_escolha_itens gei
    JOIN public.products pr
      ON pr.id = gei.produto_id AND pr.tenant_id = p_tenant
    WHERE gei.grupo_id = v_grupo.id
      AND gei.tenant_id = p_tenant
      AND COALESCE(gei.ativo, true)
      AND pr.active
      AND NOT EXISTS (
            SELECT 1 FROM public.produto_delivery pd
            WHERE pd.produto_id = pr.id
              AND pd.tenant_id  = p_tenant
              AND NOT COALESCE(pd.disponivel, false)
          );
  END IF;

  v_itens := COALESCE(v_itens, '[]'::jsonb);

  IF jsonb_array_length(v_itens) = 0 AND COALESCE(v_grupo.minimo, 0) = 0 THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'id',    v_grupo.id,
    'nome',  v_grupo.nome,
    'min',   v_grupo.minimo,
    'max',   v_grupo.maximo,
    'regra', v_regra,
    'itens', v_itens,
    'subgrupos', '[]'::jsonb
  );
END;
$$;

COMMENT ON FUNCTION public.montar_grupo_escolha_delivery(uuid, uuid) IS
  'Um grupos_escolha (de produto ou de combo) no formato jsonb da vitrine, com a regra de cobrança. Obrigatório sem opção volta com itens vazio.';

REVOKE EXECUTE ON FUNCTION public.montar_grupo_escolha_delivery(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- ── 4. Combo flexível deixa de ser dado como indisponível ──────────
-- Vem de 20260907 (a única definição). A diferença é o
-- `AND c.item_principal_id IS NOT NULL`: o combo flexível (sem principal,
-- 20261128) virava uma linha de produto NULL, caía em `p.id IS NULL` e
-- sumia da vitrine sem aviso. O resto é o mesmo texto, fail-closed.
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
         );
$$;

COMMENT ON FUNCTION public.combo_indisponivel(uuid, uuid) IS
  'O combo não pode ser vendido no delivery: não existe, está inativo, ou um produto dele sumiu, está inativo ou pausado. Combo sem principal é conferido pelos outros produtos.';

REVOKE EXECUTE ON FUNCTION public.combo_indisponivel(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- ── 5. Taxa de entrega: bairro sem acento ──────────────────────────
-- Vem de 20261206 (a última definição). Só mudam as duas linhas do bairro,
-- que passam por texto_comparavel dos dois lados. É esta função que
-- criar_pedido_delivery chama para validar o bairro do pedido.
CREATE OR REPLACE FUNCTION public.calcular_taxa_entrega(
  p_slug   text,
  p_cep    text,
  p_bairro text DEFAULT NULL,
  p_lat    numeric DEFAULT NULL,
  p_lng    numeric DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
  v_tenant   uuid := public.delivery_tenant_por_slug(p_slug);
  v_cep      text := regexp_replace(coalesce(p_cep, ''), '\D', '', 'g');
  v_bairro   text := public.texto_comparavel(p_bairro);
  v_cfg      public.config_delivery;
  v_faixas   jsonb;
  v_faixa    jsonb;
  v_taxa     numeric;
  v_tem_km   boolean := false;
  v_dist     numeric;
  v_melhor_km numeric;
BEGIN
  IF v_tenant IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'tenant_invalido');
  END IF;

  SELECT * INTO v_cfg FROM public.config_delivery WHERE tenant_id = v_tenant;
  v_faixas := v_cfg.faixas_taxa;

  IF v_faixas IS NULL
     OR jsonb_typeof(v_faixas) <> 'array'
     OR jsonb_array_length(v_faixas) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'sem_area');
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_faixas) f
    WHERE f->>'tipo' = 'km'
  ) INTO v_tem_km;

  IF v_tem_km THEN
    IF v_cfg.origem_lat IS NULL OR v_cfg.origem_lng IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'origem_indefinida');
    END IF;
    IF p_lat IS NULL OR p_lng IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'sem_coordenada');
    END IF;

    v_dist := public.delivery_distancia_km(
      v_cfg.origem_lat, v_cfg.origem_lng, p_lat, p_lng
    );
    IF v_dist IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'sem_coordenada');
    END IF;

    SELECT (f->>'taxa')::numeric, (f->>'km_ate')::numeric
      INTO v_taxa, v_melhor_km
    FROM jsonb_array_elements(v_faixas) f
    WHERE f->>'tipo' = 'km'
      AND (f->>'km_ate')::numeric >= v_dist
    ORDER BY (f->>'km_ate')::numeric ASC
    LIMIT 1;

    IF v_taxa IS NULL THEN
      RETURN jsonb_build_object(
        'ok', false, 'motivo', 'fora_area',
        'km', round(v_dist, 2)
      );
    END IF;

    RETURN jsonb_build_object(
      'ok', true, 'taxa', v_taxa,
      'km', round(v_dist, 2), 'km_ate', v_melhor_km
    );
  END IF;

  FOR v_faixa IN SELECT * FROM jsonb_array_elements(v_faixas)
  LOOP
    IF v_faixa->>'tipo' = 'cep'
       AND length(v_cep) = 8
       AND v_cep >= regexp_replace(coalesce(v_faixa->>'cep_ini',''), '\D', '', 'g')
       AND v_cep <= regexp_replace(coalesce(v_faixa->>'cep_fim',''), '\D', '', 'g') THEN
      v_taxa := (v_faixa->>'taxa')::numeric;
      EXIT;
    ELSIF v_faixa->>'tipo' = 'bairro'
       AND v_bairro <> ''
       AND public.texto_comparavel(v_faixa->>'bairro') = v_bairro THEN
      v_taxa := (v_faixa->>'taxa')::numeric;
      EXIT;
    END IF;
  END LOOP;

  IF v_taxa IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'fora_area');
  END IF;

  RETURN jsonb_build_object('ok', true, 'taxa', v_taxa);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.calcular_taxa_entrega(text, text, text, numeric, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.calcular_taxa_entrega(text, text, text, numeric, numeric) TO anon, authenticated;

-- ── 6. O cardápio: combo com grupos e com o que vem nele ───────────
-- Vem de 20270201 (a última definição). Só o bloco dos combos muda: cada
-- combo leva 'grupos', montados pela mesma montar_grupo_escolha_delivery
-- dos produtos, e 'inclui', a lista do que já vem no combo (principal,
-- produtos e subprodutos, com a quantidade), para a vitrine dizer o que o
-- cliente está comprando.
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
          AND pd.disponivel
          AND NOT public.categoria_interna(p.category)
          AND COALESCE(p.price, 0) > 0
      ) sub
    ), '[]'::jsonb),
    'combos', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'combo_id', cb.id,
        'nome',     cb.nome,
        'preco',    cb.preco_total,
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
        AND COALESCE(cb.preco_total, 0) > 0
    ), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.cardapio_publico(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cardapio_publico(text) TO anon, authenticated;

-- ── 7. O pedido ────────────────────────────────────────────────────
-- Vem de 20270201 (a última definição). Mudanças, na ordem em que aparecem:
--   • cartao_tipo lido do pagamento (C1);
--   • tetos de linhas, unidades, escolhas e porções, antes de qualquer laço;
--   • produto e combo passam pelo mesmo caminho das escolhas: o combo valida,
--     cobra e escreve os grupos de escolha dele como o produto já fazia;
--   • a opção pausada no delivery é recusada, como a vitrine deixa de
--     oferecer, e a opção de categoria é conferida contra o grupo;
--   • mínimo e máximo do grupo vêm antes do preço, e o preço do grupo sai
--     da conta com a quantidade, sem repetir o preço numa lista;
--   • recusas com o nome do item (só de item que esteve na vitrine) e o
--     mínimo em reais;
--   • escolhas_texto gravado em cada item (C2), o mesmo texto da via da
--     cozinha; produto_id e combo_id do item vêm do que o servidor
--     conferiu, não do que o cliente mandou;
--   • na retirada, levar_maquininha fica falso e some da comanda.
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
  v_motivo     text;
  v_forma      text;
  v_cartao_tipo text;
  v_endereco   text;
  v_retirada   boolean;
  v_dispositivo uuid;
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

  IF NOT COALESCE(public.delivery_aberto_agora(v_cfg.horario, v_cfg.aberto, v_fuso), false) THEN
    RAISE EXCEPTION 'Estabelecimento fechado para pedidos no momento.';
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

    -- ── As escolhas, normalizadas e limitadas ──────────────────────
    -- Duas formas no mesmo array: o id solto (uma porção) e
    -- { "id": ..., "qtd": n }. Id repetido SOMA. Todo id tem de ser uuid
    -- ou 'cat:<produto_id>'; o resto é recusado com recado, não com erro
    -- de conversão. Os tetos vêm aqui, antes de qualquer laço.
    IF jsonb_typeof(v_item -> 'complementos') = 'array' THEN
      IF jsonb_array_length(v_item -> 'complementos') > c_teto_opcoes THEN
        RAISE EXCEPTION 'Escolhas demais em %. Revise o item na sacola.', v_nome;
      END IF;

      WITH entradas AS (
        SELECT CASE WHEN jsonb_typeof(e) = 'object' THEN e->>'id'
                    ELSE e #>> '{}' END AS id,
               CASE WHEN jsonb_typeof(e) = 'object'
                      THEN public.delivery_qtd_do_payload(e -> 'qtd')
                    ELSE 1 END AS q
        FROM jsonb_array_elements(v_item -> 'complementos') e
      ), por_id AS (
        SELECT id, sum(q)::int AS qtd, bool_or(q IS NULL) AS ruim
        FROM entradas
        WHERE id IS NOT NULL
        GROUP BY id
      )
      SELECT COALESCE(jsonb_object_agg(id, qtd), '{}'::jsonb),
             COALESCE(bool_or(ruim OR NOT (id ~ c_uuid OR id ~ '^cat:[0-9]{1,18}$')), false),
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
      'escolhas',   v_escolhas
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

  FOR v_try IN 1..8 LOOP
    SELECT COALESCE(max(split_part(numero, '-', 2)::int), 0) + v_try
      INTO v_seq
    FROM public.delivery_pedidos
    WHERE tenant_id = v_tenant
      AND numero ~ ('^' || v_dia || '-[0-9]+$');

    v_numero := v_dia || '-' ||
                lpad(v_seq::text, greatest(3, length(v_seq::text)), '0');

    BEGIN
      INSERT INTO public.delivery_pedidos (
        tenant_id, numero, cliente_nome, cliente_telefone,
        cep, bairro, cidade, endereco, complemento_endereco,
        subtotal, taxa_entrega, total,
        forma_pagamento, troco_para, levar_maquininha, status, pending_id,
        tipo_entrega, dispositivo_id, cartao_tipo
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
        -- na mesma transação, sem janela em que esteja 'recebido'.
        CASE WHEN COALESCE(v_cfg.aceite_automatico, false)
               THEN 'em_preparo' ELSE 'recebido' END,
        v_pending_id,
        CASE WHEN v_retirada THEN 'retirada' ELSE 'entrega' END,
        v_dispositivo,
        v_cartao_tipo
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

  -- Os três arrays andam juntos pela posição: o que o cliente mandou (obs e
  -- a lista crua de complementos), o espelho (nome, preço, quantidade) e o
  -- que o servidor conferiu (produto ou combo, e o texto das escolhas).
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
    COALESCE(orig->'complementos', '[]'::jsonb),
    NULLIF(btrim(orig->>'obs'), ''),
    ln->>'escolhas'
  FROM jsonb_array_elements(p_payload -> 'itens') WITH ORDINALITY AS a(orig, o1)
  JOIN jsonb_array_elements(v_pending_items)      WITH ORDINALITY AS b(pi,   o2)
    ON o1 = o2
  JOIN jsonb_array_elements(v_linhas)             WITH ORDINALITY AS c(ln,   o3)
    ON o1 = o3;

  INSERT INTO public.pending (
    id, tenant_id, comanda, items, status, note, total, created_by, apelido
  ) VALUES (
    v_pending_id,
    v_tenant,
    CASE WHEN v_retirada THEN 'Retirada ' ELSE 'Delivery ' END || v_numero,
    v_pending_items,
    'open',
    concat_ws(' · ',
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
    v_subtotal + v_taxa,
    'delivery',
    COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente')
  );

  RETURN jsonb_build_object(
    'ok',     true,
    'numero', v_numero,
    'status', 'recebido',
    'total',  v_subtotal + v_taxa,
    'tipo',   CASE WHEN v_retirada THEN 'retirada' ELSE 'entrega' END,
    'endereco_retirada', CASE WHEN v_retirada THEN v_endereco ELSE NULL END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.criar_pedido_delivery(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.criar_pedido_delivery(text, jsonb) TO anon, authenticated, service_role;

-- ── 8. Conferência ao vivo ─────────────────────────────────────────
-- O teste do CI lê o texto desta migration; só o banco sabe se ela pegou.
-- Nada aqui escreve em tabela: as funções puras são executadas com casos
-- fixos, e o resto é conferido no catálogo. Comentário fica de fora da
-- busca no texto das funções.
DO $conf$
DECLARE
  v_pedido   text;
  v_cardapio text;
  v_taxa     text;
  v_grupo    text;
  v_combo    text;
BEGIN
  SELECT regexp_replace(pg_get_functiondef('public.criar_pedido_delivery(text, jsonb)'::regprocedure), '--.*', '', 'gn')
    INTO v_pedido;
  SELECT regexp_replace(pg_get_functiondef('public.cardapio_publico(text)'::regprocedure), '--.*', '', 'gn')
    INTO v_cardapio;
  SELECT regexp_replace(pg_get_functiondef('public.calcular_taxa_entrega(text, text, text, numeric, numeric)'::regprocedure), '--.*', '', 'gn')
    INTO v_taxa;
  SELECT regexp_replace(pg_get_functiondef('public.montar_grupo_escolha_delivery(uuid, uuid)'::regprocedure), '--.*', '', 'gn')
    INTO v_grupo;
  SELECT regexp_replace(pg_get_functiondef('public.combo_indisponivel(uuid, uuid)'::regprocedure), '--.*', '', 'gn')
    INTO v_combo;

  -- As colunas dos contratos C1 e C2.
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'delivery_pedidos'
                   AND column_name = 'cartao_tipo' AND data_type = 'text')
     OR NOT EXISTS (SELECT 1 FROM pg_constraint
                    WHERE conname = 'delivery_pedidos_cartao_tipo_check'
                      AND conrelid = 'public.delivery_pedidos'::regclass) THEN
    RAISE EXCEPTION 'delivery_pedidos.cartao_tipo ausente ou sem a trava de valores.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'delivery_pedido_itens'
                   AND column_name = 'escolhas_texto' AND data_type = 'text') THEN
    RAISE EXCEPTION 'delivery_pedido_itens.escolhas_texto ausente.';
  END IF;

  -- As funções puras, executadas.
  IF public.texto_comparavel('  São   JOÃO ') <> 'sao joao'
     OR public.texto_comparavel('Sao Joao') <> public.texto_comparavel('São João')
     OR public.texto_comparavel(NULL) <> '' THEN
    RAISE EXCEPTION 'texto_comparavel não iguala acento, maiúscula e espaço.';
  END IF;
  IF public.texto_reais(25.5) <> 'R$ 25,50'
     OR public.texto_reais(1250.5) <> 'R$ 1.250,50'
     OR public.texto_reais(0) <> 'R$ 0,00' THEN
    RAISE EXCEPTION 'texto_reais fora do formato brasileiro.';
  END IF;
  IF public.delivery_qtd_do_payload(NULL) <> 1
     OR public.delivery_qtd_do_payload('null'::jsonb) <> 1
     OR public.delivery_qtd_do_payload('3'::jsonb) <> 3
     OR public.delivery_qtd_do_payload('"4"'::jsonb) <> 4
     OR public.delivery_qtd_do_payload('0'::jsonb) <> 1
     OR public.delivery_qtd_do_payload('-7'::jsonb) <> 1
     OR public.delivery_qtd_do_payload('2000000000000'::jsonb) <> 1000000
     OR public.delivery_qtd_do_payload('"abc"'::jsonb) IS NOT NULL
     OR public.delivery_qtd_do_payload('{"a":1}'::jsonb) IS NOT NULL THEN
    RAISE EXCEPTION 'delivery_qtd_do_payload não lê a quantidade como deveria.';
  END IF;

  -- O pedido: tetos antes dos laços, recusa com nome, mínimo em reais,
  -- combo pelo caminho das escolhas, as colunas novas gravadas.
  IF position('c_teto_porcoes' in v_pedido) = 0
     OR position('c_teto_item' in v_pedido) = 0
     OR position('public.delivery_qtd_do_payload(' in v_pedido) = 0
     OR position('public.texto_reais(v_cfg.pedido_minimo)' in v_pedido) = 0
     OR position('ge.combo_id = v_dono_combo' in v_pedido) = 0
     OR position('escolhas_texto' in v_pedido) = 0
     OR position('cartao_tipo' in v_pedido) = 0
     OR position('generate_series' in v_pedido) > 0
     OR position('AND NOT v_retirada' in v_pedido) = 0 THEN
    RAISE EXCEPTION 'criar_pedido_delivery sem as correções desta migration.';
  END IF;
  -- E o que veio de antes continua lá.
  IF position('public.assinatura_ativa(v_tenant) IS NOT TRUE' in v_pedido) = 0
     OR position('GMV01' in v_pedido) = 0
     OR position('public.combo_indisponivel(' in v_pedido) = 0
     OR position('telefone_br_valido' in v_pedido) = 0
     OR position('launched_at' in v_pedido) = 0
     OR position('aceite_automatico' in v_pedido) = 0 THEN
    RAISE EXCEPTION 'criar_pedido_delivery perdeu uma guarda das migrations anteriores.';
  END IF;

  IF position('''inclui''' in v_cardapio) = 0
     OR position('ge.combo_id = cb.id' in v_cardapio) = 0
     OR position('public.assinatura_ativa(v_tenant) IS TRUE' in v_cardapio) = 0
     OR position('public.combo_indisponivel(cb.id, v_tenant)' in v_cardapio) = 0 THEN
    RAISE EXCEPTION 'cardapio_publico sem os grupos do combo ou sem as guardas de antes.';
  END IF;

  IF position('public.texto_comparavel(v_faixa->>''bairro'') = v_bairro' in v_taxa) = 0 THEN
    RAISE EXCEPTION 'calcular_taxa_entrega ainda compara o bairro com acento.';
  END IF;

  IF position('NOT COALESCE(pd.disponivel, false)' in v_grupo) = 0
     OR position('COALESCE(v_grupo.minimo, 0) = 0' in v_grupo) = 0 THEN
    RAISE EXCEPTION 'montar_grupo_escolha_delivery ainda oferece opção pausada ou esconde grupo obrigatório.';
  END IF;

  IF position('c.item_principal_id IS NOT NULL' in v_combo) = 0 THEN
    RAISE EXCEPTION 'combo_indisponivel ainda derruba o combo sem item principal.';
  END IF;

  -- Fail-closed do predicado do combo continua: combo inexistente e
  -- argumento nulo leem como indisponível.
  IF public.combo_indisponivel(gen_random_uuid(), gen_random_uuid()) IS NOT TRUE
     OR public.combo_indisponivel(NULL::uuid, NULL::uuid) IS NOT TRUE THEN
    RAISE EXCEPTION 'combo_indisponivel deixou de ser fail-closed.';
  END IF;

  -- Permissões: as portas públicas abertas ao anon, os ajudantes fechados.
  IF NOT has_function_privilege('anon', 'public.criar_pedido_delivery(text, jsonb)', 'EXECUTE')
     OR NOT has_function_privilege('anon', 'public.cardapio_publico(text)', 'EXECUTE')
     OR NOT has_function_privilege('anon', 'public.calcular_taxa_entrega(text, text, text, numeric, numeric)', 'EXECUTE') THEN
    RAISE EXCEPTION 'A vitrine perdeu acesso a uma função pública do delivery.';
  END IF;
  IF has_function_privilege('anon', 'public.montar_grupo_escolha_delivery(uuid, uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.combo_indisponivel(uuid, uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.texto_comparavel(text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.texto_reais(numeric)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.delivery_qtd_do_payload(jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Um ajudante interno do delivery ficou aberto ao anon.';
  END IF;
END
$conf$;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270203_delivery_revisao_pedido');
