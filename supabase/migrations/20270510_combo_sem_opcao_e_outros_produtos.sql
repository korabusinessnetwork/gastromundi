-- ══════════════════════════════════════════════════════════════════
-- 20270510 · Combo de montar sem opção sai do site, e o combo sem
--            principal baixa os outros produtos (rodada 331)
--
-- Duas sobras da rodada 296 (specs/combo-so-de-escolhas.md), TD087 e TD088.
-- Spec: specs/combo-de-montar-sem-opcao-e-estoque-dos-outros.md.
--
-- O DEFEITO
-- 1. (TD087) combo_indisponivel olhava o principal, os outros produtos e os
--    subprodutos. O combo de montar (nada fixo, só escolhas) cuja escolha
--    obrigatória ficou sem nenhuma opção à venda continuava na vitrine, e só
--    a sacola recusava, na hora de pedir. Chega a esse estado: as opções
--    pausadas no dia, a categoria da escolha sem produto no cardápio, o
--    produto que era a única opção excluído do cadastro, e o combo vazio
--    gravado antes da 20270413 (aplicada em produção em 26/12).
-- 2. (TD088) delivery_baixas_da_venda só baixava os outros produtos do combo
--    quando o item tinha produto ou principal (`WHERE l.principal IS NOT
--    NULL`), espelho do PDV, que filtrava os itens pelo id do principal. O
--    combo sem principal vendia a batata fixa sem tirá-la do estoque; as
--    escolhas e os subprodutos dele já baixavam.
--
-- A CORREÇÃO
-- 1. combo_indisponivel: a definição da 20270307 (a última, conferida com
--    git grep) mais uma condição, a regra de recusaDoCombo e
--    comboDeMontarSemOpcao (src/features/cardapio/regras/composicaoDoCombo.js)
--    com o que está à venda agora: o combo sem nada fixo (sem principal, sem
--    combo_produtos, sem combo_subprodutos) só vale se alguma escolha
--    obrigatória (mínimo 1 ou mais) tem ao menos uma opção à venda, pela
--    montar_grupo_escolha_delivery (20270302), a mesma que mostra as opções
--    na vitrine e que o pedido usa. O combo com algo fixo não muda.
--    Quem lê combo_indisponivel passa a valer sozinho, sem mudar:
--    cardapio_publico (20270502) tira o combo da vitrine;
--    criar_pedido_delivery (20270502) recusa com "<combo> acabou, tire da
--    sacola para continuar." antes do laço das escolhas; delivery_em_falta
--    (20270420) lista o combo no pedido agendado.
-- 2. delivery_baixas_da_venda: a definição da 20270306 (a única) sem o
--    `l.principal IS NOT NULL` dos outros produtos. A conta é por produto,
--    somada (GROUP BY id): o produto fixo no combo e também escolhido, ou
--    vendido avulso, sai numa baixa só, com a soma. A chave de cada baixa
--    continua md5('delivery:' || venda || ':produto:' || id), e a devolução
--    do cancelamento (estoque_devolver_da_venda, 20270412) acha a baixa por
--    essa chave em todo produto do estabelecimento e devolve só o que saiu.
--
-- O QUE NÃO MUDA
-- registrar_venda_delivery (já manda 'produtos' em todo combo, com ou sem
-- principal), cardapio_publico, criar_pedido_delivery, delivery_em_falta,
-- montar_grupo_escolha_delivery, as baixas e a devolução. As vendas antigas
-- ficam como estão: o que não saiu não volta (a devolução devolve só o que
-- saiu).
--
-- ORDEM DE PUBLICAÇÃO
-- Qualquer ordem é segura (o spec explica): o app novo com o banco velho
-- deixa o delivery como hoje (o banco baixa, o app não), e o app velho com
-- o banco novo baixa no banco, uma vez, e o app não baixa. Recomendado: o
-- app primeiro, a migration depois.
--
-- SEGURANÇA
-- Nenhuma tabela nova, nenhuma policy nova. combo_indisponivel continua
-- SECURITY DEFINER com search_path fixo, fail-closed e fechada para PUBLIC,
-- anon e authenticated; delivery_baixas_da_venda continua pura, IMMUTABLE,
-- como quem chama e fechada para PUBLIC, anon e authenticated.
--
-- Depende da 20270302 (montar_grupo_escolha_delivery), da 20270306 (a conta
-- da baixa) e da 20270307 (a chave do site). A conferência do começo recusa
-- aplicar sem elas.
--
-- PARA VOLTAR ATRÁS (spec, seção 7, item 4), só com o ok do dono, no SQL
-- Editor: reaplicar só o CREATE OR REPLACE FUNCTION public.combo_indisponivel
-- da 20270307 (a seção 2 dela, com o COMMENT e o REVOKE EXECUTE que vêm logo
-- depois) e só o CREATE OR REPLACE FUNCTION public.delivery_baixas_da_venda da
-- 20270306 (a seção 1 dela, com o COMMENT e o REVOKE ALL), e terminar com
-- SELECT public.vigia_aceitar('volta_20270510'); senão o vigia avisa como
-- mudança feita por fora. NUNCA reaplicar a 20270307 ou a 20270306 inteiras:
-- a 20270307 também troca a cardapio_publico, cuja definição de agora é a da
-- 20270502 (a vitrine perderia o que a 20270420 e a 20270502 puseram nela:
-- o agendamento, os dias fechados e o limite por horário), e o vigia_aceitar
-- do fim dela aceitaria a regressão como referência, sem aviso. A 20270306
-- também recria a registrar_venda_delivery; hoje ela ainda é a da própria
-- 20270306, então nada regrediria, mas a volta toca só o que esta mudou.
--
-- Idempotente: CREATE OR REPLACE.
-- ══════════════════════════════════════════════════════════════════

DO $dep$
BEGIN
  IF to_regprocedure('public.montar_grupo_escolha_delivery(uuid, uuid)') IS NULL
     OR to_regprocedure('public.delivery_baixas_da_venda(jsonb)') IS NULL
     OR to_regprocedure('public.combo_indisponivel(uuid, uuid)') IS NULL
     OR NOT EXISTS (
          SELECT 1 FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = 'combos'
             AND column_name = 'disponivel_delivery'
        ) THEN
    RAISE EXCEPTION 'Combo sem opção: aplique a 20270302, a 20270306 e a 20270307 antes desta.';
  END IF;
END
$dep$;

-- ── 1. Quando o combo não pode ser vendido pelo site ───────────────
-- Vem de 20270307 (a última definição). Muda uma coisa: o combo de montar
-- sem nenhuma escolha obrigatória com opção à venda agora sai do ar. O resto
-- é o mesmo texto, fail-closed e sem STRICT.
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
         )
      -- O combo de montar sem opção (rodada 331, TD087): nada fixo, e
      -- nenhuma escolha obrigatória com alguma opção à venda agora. As opções
      -- são as que a vitrine mostra (montar_grupo_escolha_delivery): a pausada
      -- no site, a que acabou, a desligada e a de categoria sem produto não
      -- contam. A regra do cadastro é a mesma (composicaoDoCombo.js).
      OR EXISTS (
           SELECT 1
           FROM public.combos c
           WHERE c.id = p_combo_id
             AND c.tenant_id = p_tenant
             AND c.item_principal_id IS NULL
             AND NOT EXISTS (SELECT 1 FROM public.combo_produtos cp WHERE cp.combo_id = c.id)
             AND NOT EXISTS (SELECT 1 FROM public.combo_subprodutos cs WHERE cs.combo_id = c.id)
             AND NOT EXISTS (
                   SELECT 1
                   FROM public.grupos_escolha ge
                   WHERE ge.combo_id = c.id
                     AND ge.tenant_id = p_tenant
                     AND COALESCE(ge.minimo, 0) >= 1
                     AND jsonb_array_length(COALESCE(
                           public.montar_grupo_escolha_delivery(ge.id, p_tenant) -> 'itens',
                           '[]'::jsonb)) > 0
                 )
         );
$$;

COMMENT ON FUNCTION public.combo_indisponivel(uuid, uuid) IS
  'O combo não pode ser vendido no delivery: não existe, está inativo, está fora do site, um produto ou subproduto dele sumiu, está inativo ou pausado, ou é um combo de montar (nada fixo) sem nenhuma escolha obrigatória com opção à venda agora (20270510). Combo sem principal é conferido pelos outros itens.';

REVOKE EXECUTE ON FUNCTION public.combo_indisponivel(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- ── 2. A conta do que sai do estoque, a partir da lista da venda ───
-- Vem de 20270306 (a única definição). Muda uma coisa: os outros produtos do
-- combo baixam em todo item, com ou sem principal, como no app desde a
-- rodada 331 (estoqueDaVenda). Pura.
CREATE OR REPLACE FUNCTION public.delivery_baixas_da_venda(p_linhas jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  WITH l AS (
    SELECT x AS linha,
           (x ->> 'qtd')::numeric AS qtd,
           COALESCE(
             CASE WHEN jsonb_typeof(x -> 'produto_id') = 'number' THEN (x ->> 'produto_id')::bigint END,
             CASE WHEN jsonb_typeof(x -> 'principal_id') = 'number' THEN (x ->> 'principal_id')::bigint END
           ) AS principal
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_linhas) = 'array' THEN p_linhas ELSE '[]'::jsonb END) x
     WHERE jsonb_typeof(x -> 'qtd') = 'number' AND (x ->> 'qtd')::numeric > 0
  ),
  p AS (
    -- O produto do item; no combo, o principal. Combo sem principal não tem
    -- produto aqui: baixa pelos outros produtos e pelas escolhas.
    SELECT principal AS id, qtd FROM l WHERE principal IS NOT NULL
    UNION ALL
    -- Os outros produtos do combo, em todo item, com ou sem principal
    -- (rodada 331, TD088: era só no item com produto ou principal).
    SELECT (c ->> 'produto_id')::bigint, COALESCE((c ->> 'quantidade')::numeric, 1) * l.qtd
      FROM l, jsonb_array_elements(CASE WHEN jsonb_typeof(l.linha -> 'produtos') = 'array'
                                        THEN l.linha -> 'produtos' ELSE '[]'::jsonb END) c
     WHERE jsonb_typeof(c -> 'produto_id') = 'number'
       AND COALESCE((c ->> 'quantidade')::numeric, 1) > 0
    UNION ALL
    -- As escolhas: cada opção é um produto, em todo item.
    SELECT (e ->> 'produto_id')::bigint, COALESCE((e ->> 'qtd')::numeric, 1) * l.qtd
      FROM l, jsonb_array_elements(CASE WHEN jsonb_typeof(l.linha -> 'escolhas') = 'array'
                                        THEN l.linha -> 'escolhas' ELSE '[]'::jsonb END) e
     WHERE jsonb_typeof(e -> 'produto_id') = 'number'
       AND COALESCE((e ->> 'qtd')::numeric, 1) > 0
  ),
  s AS (
    -- Os subprodutos do combo que controlam estoque, em todo item.
    SELECT u ->> 'subproduto_id' AS id, u ->> 'nome' AS nome,
           COALESCE((u ->> 'quantidade')::numeric, 1) * l.qtd AS qtd
      FROM l, jsonb_array_elements(CASE WHEN jsonb_typeof(l.linha -> 'subprodutos') = 'array'
                                        THEN l.linha -> 'subprodutos' ELSE '[]'::jsonb END) u
     WHERE NULLIF(u ->> 'subproduto_id', '') IS NOT NULL
       AND (u ->> 'controla_estoque') = 'true'
       AND COALESCE((u ->> 'quantidade')::numeric, 1) > 0
  )
  -- Um total por produto: o mesmo produto fixo, escolhido e avulso sai numa
  -- baixa só, com a soma, e a chave da baixa é uma por venda e produto.
  SELECT jsonb_build_object(
    'produtos', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', id, 'qtd', qtd) ORDER BY id)
        FROM (SELECT id, sum(qtd) AS qtd FROM p GROUP BY id) a), '[]'::jsonb),
    'subprodutos', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'qtd', qtd) ORDER BY id)
        FROM (SELECT id, min(nome) AS nome, sum(qtd) AS qtd FROM s GROUP BY id) b), '[]'::jsonb)
  );
$$;

COMMENT ON FUNCTION public.delivery_baixas_da_venda(jsonb) IS
  'Quanto cada produto e cada subproduto que controla estoque sai numa venda do delivery, a partir da lista da registrar_venda_delivery, pela mesma conta do app (estoqueDaVenda e subprodutosDaVenda). Os outros produtos do combo baixam com ou sem principal (20270510). Em unidade de consumo, um total por produto. Pura. 20270306.';

REVOKE ALL ON FUNCTION public.delivery_baixas_da_venda(jsonb) FROM PUBLIC, anon, authenticated;

-- ── Conferência ────────────────────────────────────────────────────
DO $conf$
DECLARE
  v_combo text;
  v_conta text;
  v_resultado jsonb;
BEGIN
  SELECT regexp_replace(pg_get_functiondef('public.combo_indisponivel(uuid, uuid)'::regprocedure), '--.*', '', 'gn')
    INTO v_combo;
  SELECT regexp_replace(pg_get_functiondef('public.delivery_baixas_da_venda(jsonb)'::regprocedure), '--.*', '', 'gn')
    INTO v_conta;

  IF position('c.disponivel_delivery' in v_combo) = 0
     OR position('public.combo_subprodutos' in v_combo) = 0
     OR position('c.item_principal_id IS NOT NULL' in v_combo) = 0
     OR position('c.item_principal_id IS NULL' in v_combo) = 0
     OR position('public.montar_grupo_escolha_delivery(ge.id, p_tenant)' in v_combo) = 0
     OR position('COALESCE(ge.minimo, 0) >= 1' in v_combo) = 0 THEN
    RAISE EXCEPTION 'combo_indisponivel não confere a chave do site, o subproduto, o combo sem principal ou o combo de montar sem opção.';
  END IF;

  IF public.combo_indisponivel(gen_random_uuid(), gen_random_uuid()) IS NOT TRUE
     OR public.combo_indisponivel(NULL::uuid, NULL::uuid) IS NOT TRUE THEN
    RAISE EXCEPTION 'combo_indisponivel deixou de ser fail-closed.';
  END IF;

  IF has_function_privilege('anon', 'public.combo_indisponivel(uuid, uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.combo_indisponivel(uuid, uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'combo_indisponivel ficou aberto fora do servidor.';
  END IF;

  IF position('l.principal IS NOT NULL' in v_conta) > 0
     OR position('IMMUTABLE' in v_conta) = 0
     OR position('SECURITY DEFINER' in v_conta) > 0 THEN
    RAISE EXCEPTION 'delivery_baixas_da_venda ainda pula os outros produtos do combo sem principal, ou deixou de ser pura.';
  END IF;

  -- A conta pura, com o caso do app (estoqueDoDelivery.test.js): o caso da
  -- 20270306, agora com o copo do combo sem principal baixando; e um combo
  -- sem principal em que o refrigerante vem fixo e também é escolhido, mais
  -- um refrigerante avulso: uma linha só para ele, com a soma.
  v_resultado := public.delivery_baixas_da_venda(jsonb_build_array(
    jsonb_build_object('nome', 'Hambúrguer', 'qtd', 2, 'produto_id', 101, 'combo_id', NULL, 'principal_id', NULL,
      'produtos', '[]'::jsonb, 'subprodutos', '[]'::jsonb,
      'escolhas', jsonb_build_array(jsonb_build_object('produto_id', 103, 'nome', 'Bacon', 'qtd', 3))),
    jsonb_build_object('nome', 'Combo', 'qtd', 1, 'produto_id', NULL, 'combo_id', 'c1', 'principal_id', 101,
      'produtos', jsonb_build_array(jsonb_build_object('produto_id', 102, 'nome', 'Refri', 'quantidade', 1)),
      'subprodutos', jsonb_build_array(
        jsonb_build_object('subproduto_id', '5a000000-0000-0000-0000-000000000001', 'nome', 'Batata', 'quantidade', 2, 'controla_estoque', true),
        jsonb_build_object('subproduto_id', '5a000000-0000-0000-0000-000000000002', 'nome', 'Guardanapo', 'quantidade', 1, 'controla_estoque', false)),
      'escolhas', '[]'::jsonb),
    jsonb_build_object('nome', 'Monte', 'qtd', 3, 'produto_id', NULL, 'combo_id', 'c2', 'principal_id', NULL,
      'produtos', jsonb_build_array(jsonb_build_object('produto_id', 107, 'nome', 'Copo', 'quantidade', 1)),
      'subprodutos', '[]'::jsonb,
      'escolhas', jsonb_build_array(jsonb_build_object('produto_id', 105, 'nome', 'Coca', 'qtd', 1)))));
  IF v_resultado IS DISTINCT FROM
     '{"produtos": [{"id": 101, "qtd": 3}, {"id": 102, "qtd": 1}, {"id": 103, "qtd": 6}, {"id": 105, "qtd": 3}, {"id": 107, "qtd": 3}],
       "subprodutos": [{"id": "5a000000-0000-0000-0000-000000000001", "nome": "Batata", "qtd": 2}]}'::jsonb THEN
    RAISE EXCEPTION 'Combo sem principal: a conta saiu diferente da do app (%).', v_resultado;
  END IF;

  v_resultado := public.delivery_baixas_da_venda(jsonb_build_array(
    jsonb_build_object('nome', 'Monte', 'qtd', 2, 'produto_id', NULL, 'combo_id', 'c3', 'principal_id', NULL,
      'produtos', jsonb_build_array(jsonb_build_object('produto_id', 102, 'nome', 'Refri', 'quantidade', 1)),
      'subprodutos', '[]'::jsonb,
      'escolhas', jsonb_build_array(jsonb_build_object('produto_id', 102, 'nome', 'Refri', 'qtd', 1))),
    jsonb_build_object('nome', 'Refri', 'qtd', 1, 'produto_id', 102, 'combo_id', NULL, 'principal_id', NULL,
      'produtos', '[]'::jsonb, 'subprodutos', '[]'::jsonb, 'escolhas', '[]'::jsonb)));
  IF v_resultado IS DISTINCT FROM '{"produtos": [{"id": 102, "qtd": 5}], "subprodutos": []}'::jsonb THEN
    RAISE EXCEPTION 'Combo sem principal: o mesmo produto tem de sair numa baixa só, com a soma (%).', v_resultado;
  END IF;

  IF public.delivery_baixas_da_venda('"lixo"') IS DISTINCT FROM '{"produtos": [], "subprodutos": []}'::jsonb THEN
    RAISE EXCEPTION 'delivery_baixas_da_venda: lista fora da forma tem de dar conta vazia.';
  END IF;

  IF has_function_privilege('public', 'public.delivery_baixas_da_venda(jsonb)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.delivery_baixas_da_venda(jsonb)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.delivery_baixas_da_venda(jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'delivery_baixas_da_venda: a conta tem de ficar fechada ao app.';
  END IF;
END
$conf$;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270510_combo_sem_opcao_e_outros_produtos');
