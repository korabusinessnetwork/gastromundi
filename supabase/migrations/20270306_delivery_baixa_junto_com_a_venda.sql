-- ══════════════════════════════════════════════════════════════════
-- 20270306 · O estoque do delivery baixa junto com a venda
--
-- O DEFEITO (lacuna conhecida desde a 20270205)
-- A venda do delivery nascia no banco (registrar_venda_delivery), e o estoque
-- era baixado depois, pelo aparelho que confirmou a entrega, a partir da lista
-- que a função devolvia só quando a venda nascia. Se a venda gravava e a
-- resposta se perdia no caminho (internet caindo), ou se a aba fechava antes
-- das baixas, a tentativa seguinte recebia 'ja_existia' e o estoque daquela
-- entrega nunca baixava. Ficava só o rastro "delivery:entregue:venda_ja_existia"
-- para alguém conferir à mão.
--
-- A CORREÇÃO
-- A própria registrar_venda_delivery baixa o estoque, na mesma transação da
-- venda: venda, itens, pagamento, receita e baixa entram juntos ou não entram.
-- Sem resposta a perder, a lacuna some.
--   • A conta é a mesma do aparelho: estoqueDaVenda e calcularBaixasSubprodutos
--     (src/features/pdv/regras/estoqueDaVenda.js e
--     src/features/cardapio/regras/combos.js), espelhadas na função pura nova
--     delivery_baixas_da_venda. Produto do item (no combo, o principal) vezes a
--     quantidade; outros produtos do combo, só quando o item tem produto ou
--     principal (como o app); escolhas e subprodutos que controlam estoque,
--     vezes a quantidade do item.
--   • A conversão é a do cadastro (consumoParaEstoque): quantidade vezes
--     products.fator_consumo_estoque (1 quando vazio), arredondada em 3 casas.
--     O app arredonda em ponto flutuante: quando o valor cai exatamente no
--     meio da terceira casa, o cancelamento (que converte no app) pode devolver
--     0,001 a menos ou a mais do que a venda baixou.
--   • A baixa é a do PDV: baixar_estoque e baixar_estoque_subproduto, com as
--     mesmas travas (cargo, mensalidade, quantidade válida, linha do próprio
--     estabelecimento). A chave de cada baixa é fixa por venda e produto
--     (md5 de "delivery:<venda>:produto:<id>"), então a mesma baixa nunca
--     entra duas vezes.
--   • Baixa recusada não desfaz a venda, como no PDV: cada baixa roda no
--     próprio bloco, e a recusa vai para 'falhas' na resposta. O saldo de antes
--     é lido com a linha travada, dentro do bloco.
--   • Os avisos do Jarvas (venda acima do saldo, estoque no mínimo, baixa
--     recusada e o agrupado de 3 recusas ou mais) nascem aqui, pela
--     jarvas_registrar_alerta_estoque (20270219), na mesma transação: se a
--     resposta se perder, o aviso não se perde junto. O aparelho não gera mais
--     esses avisos para a venda do delivery.
--   • A resposta traz 'estoque_com_a_venda' true, 'baixas' (com o saldo de
--     antes e o de depois e o mínimo, para o aparelho dar o aviso de estoque
--     baixo e de venda acima do saldo) e 'falhas'. A lista 'estoque' de antes
--     não volta mais.
--
-- ORDEM DE DEPLOY (livre)
--   • App novo com o banco antigo: a resposta traz a lista 'estoque' e não
--     traz 'estoque_com_a_venda', e o app baixa como antes.
--   • App antigo (aba aberta de antes) com o banco novo: a resposta não traz a
--     lista, e o app antigo não baixa nada (avisa o diagnóstico "venda do
--     delivery sem a lista do estoque", e no segundo clique deixa o rastro
--     "delivery:entregue:venda_ja_existia"; os dois não indicam estoque sem
--     baixa). O estoque já baixou aqui: não há baixa dobrada.
--   • A resposta da venda que já existe diz 'estoque_com_a_venda' também para
--     venda nascida antes desta migration, que baixava pelo aparelho. Antes de
--     aplicar, conferir que nenhum pedido em 'saiu_entrega' já tem venda (a
--     venda gravada pela função antiga com a resposta perdida): SELECT p.numero
--     FROM delivery_pedidos p JOIN vendas v ON v.delivery_pedido_id = p.id
--     WHERE p.status = 'saiu_entrega';
--   • Deadlock: a venda trava as linhas de estoque em ordem de produto. Uma
--     gravação que trave várias linhas em outra ordem ao mesmo tempo (a
--     importação de nota percorre a nota na ordem dela) pode fazer uma baixa
--     da venda perder a vez: ela vai para 'falhas', com o aviso, e a venda
--     entra.
--
-- O QUE NÃO MUDA
-- Cargo, mensalidade, etapa, FOR UPDATE, 'ja_existia', receita, pagamento,
-- composição do item e o espelho da cozinha continuam iguais à 20270212. As
-- vendas do delivery de antes desta migration ficam como estão (produção não
-- tinha nenhuma venda do delivery quando ela foi escrita).
--
-- SEGURANÇA
-- A baixa chama as mesmas funções que o app chama, com o login de quem
-- confirma a entrega: elas conferem de novo o cargo e a mensalidade e só
-- mexem no estoque do estabelecimento do login. A função pura nova roda como
-- quem chama e fica fechada para PUBLIC, anon e authenticated.
--
-- Depende da 20270212 (a função que esta substitui), da 20270216 (as baixas
-- com a mensalidade e a quantidade conferidas) e da 20270219 (os avisos). A conferência do começo recusa
-- aplicar sem elas.
--
-- Idempotente: CREATE OR REPLACE.
-- ══════════════════════════════════════════════════════════════════

DO $dep$
BEGIN
  IF to_regprocedure('public.delivery_composicao_do_item(jsonb)') IS NULL
     OR to_regprocedure('public.jarvas_registrar_alerta_estoque(text, jsonb)') IS NULL
     OR to_regprocedure('public.baixar_estoque(bigint, numeric, uuid)') IS NULL
     OR to_regprocedure('public.baixar_estoque_subproduto(uuid, numeric, uuid)') IS NULL
     OR position('assinatura_ativa' in pg_get_functiondef('public.baixar_estoque(bigint, numeric, uuid)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Baixa do delivery junto com a venda: aplique a 20270212, a 20270216 e a 20270219 antes desta.';
  END IF;
END
$dep$;

-- ── 1. A conta do que sai do estoque, a partir da lista da venda ───
-- Espelho de estoqueDaVenda e calcularBaixasSubprodutos do app, sobre a lista
-- que a registrar_venda_delivery monta (um elemento por item do pedido, com
-- qtd, produto_id, principal_id, produtos, subprodutos e escolhas). Devolve a
-- quantidade de consumo de cada produto e a de cada subproduto que controla
-- estoque: {"produtos": [{"id", "qtd"}], "subprodutos": [{"id", "nome", "qtd"}]}.
-- Pura.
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
    -- O produto do item; no combo, o principal. Combo sem principal não baixa
    -- por aqui.
    SELECT principal AS id, qtd FROM l WHERE principal IS NOT NULL
    UNION ALL
    -- Os outros produtos do combo: como no app, só no item que tem produto
    -- ou principal (estoqueDaVenda passa a calcularBaixasProdutosCombo só os
    -- itens com id).
    SELECT (c ->> 'produto_id')::bigint, COALESCE((c ->> 'quantidade')::numeric, 1) * l.qtd
      FROM l, jsonb_array_elements(CASE WHEN jsonb_typeof(l.linha -> 'produtos') = 'array'
                                        THEN l.linha -> 'produtos' ELSE '[]'::jsonb END) c
     WHERE l.principal IS NOT NULL
       AND jsonb_typeof(c -> 'produto_id') = 'number'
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
  'Quanto cada produto e cada subproduto que controla estoque sai numa venda do delivery, a partir da lista da registrar_venda_delivery, pela mesma conta do app (estoqueDaVenda e calcularBaixasSubprodutos). Em unidade de consumo. Pura. 20270306.';

REVOKE ALL ON FUNCTION public.delivery_baixas_da_venda(jsonb) FROM PUBLIC, anon, authenticated;

-- ── 2. A venda do delivery baixa o estoque junto ───────────────────
CREATE OR REPLACE FUNCTION public.registrar_venda_delivery(p_pedido_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant   uuid := public.tenant_atual_id();
  v_pedido   public.delivery_pedidos;
  v_venda    text;
  v_existe   text;
  v_metodo   text;
  v_fuso     text;
  v_quem     text;
  v_linhas   jsonb;
  v_baixas   jsonb := '[]'::jsonb;
  v_falhas   jsonb := '[]'::jsonb;
  v_conta    jsonb;
  v_item     record;
  v_nome     text;
  v_fator    numeric;
  v_qtd      numeric;
  v_antes    numeric;
  v_depois   numeric;
  v_minimo   numeric;
BEGIN
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'Sessão sem estabelecimento.';
  END IF;

  -- Cargo: o mesmo recorte de lancamentos e da escrita em delivery_pedidos.
  -- A função grava venda e receita como dono, então quem confere é ela.
  IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') NOT IN ('caixa', 'gerente', 'admin') THEN
    RAISE EXCEPTION 'Seu usuário não pode confirmar a entrega de um pedido de delivery.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- FOR UPDATE: dois operadores clicando ao mesmo tempo em telas
  -- diferentes esperam um pelo outro em vez de gravarem duas vendas.
  SELECT * INTO v_pedido
    FROM public.delivery_pedidos
   WHERE id = p_pedido_id AND tenant_id = v_tenant
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido de delivery não encontrado.';
  END IF;

  IF v_pedido.status = 'cancelado' THEN
    RAISE EXCEPTION 'Pedido cancelado não vira venda.';
  END IF;

  -- Já fechado: devolve a venda que existe, sem a lista do estoque. Não é
  -- erro, é o segundo clique, o eco do tempo real ou o outro aparelho, e
  -- nenhum deles pode baixar o estoque de novo. Vem antes da mensalidade e
  -- da etapa porque não grava nada: o segundo clique nunca vira erro.
  SELECT id INTO v_existe
    FROM public.vendas
   WHERE delivery_pedido_id = p_pedido_id AND tenant_id = v_tenant;
  IF v_existe IS NOT NULL THEN
    -- O estoque baixou junto com a venda, na mesma transação (20270306):
    -- não há nada a baixar daqui, nem a conferir.
    RETURN jsonb_build_object('ok', true, 'venda_id', v_existe, 'ja_existia', true,
                              'estoque_com_a_venda', true);
  END IF;

  -- A venda e a receita são gravadas como dono, por cima das regras
  -- RESTRICTIVE de mensalidade de vendas e lancamentos (20260720). Esta
  -- linha refaz o que elas fariam, como a 20270202.
  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Etapa: a venda nasce na entrega. O painel chama esta função no passo de
  -- 'saiu_entrega' para 'entregue'; 'entregue' sem venda é pedido entregue
  -- antes de a venda do delivery existir (20261210).
  IF v_pedido.status NOT IN ('saiu_entrega', 'entregue') THEN
    RAISE EXCEPTION 'Este pedido ainda não saiu para entrega, e só vira venda quando é entregue.'
      USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;

  v_venda := 'dlv_' || replace(gen_random_uuid()::text, '-', '');

  INSERT INTO public.vendas (
    id, comanda, mesa, subtotal, taxa_servico, valor_taxa, valor_ajuste,
    total, cashier, at, tenant_id, origem, delivery_pedido_id
  ) VALUES (
    v_venda,
    -- O número do delivery é a comanda desta venda: é por ele que o dono
    -- reencontra o pedido quando o cliente liga reclamando.
    v_pedido.numero,
    NULL,
    v_pedido.subtotal,
    false,
    -- A taxa de ENTREGA ocupa o lugar da taxa de serviço no total. O
    -- comprovante escreve "Taxa de entrega" quando a origem é delivery.
    COALESCE(v_pedido.taxa_entrega, 0),
    0,
    v_pedido.total,
    'delivery',
    now(),
    v_tenant,
    'delivery',
    v_pedido.id
  );

  -- O que sai do estoque, item a item, lido UMA vez (TD039, 20270212). A
  -- mesma lista serve a duas pontas: a baixa do estoque, feita aqui mesmo
  -- (20270306), e a composição de cada item da venda, que o cancelamento no
  -- caixa usa para devolver. Uma leitura só, para a devolução nunca discordar
  -- da baixa.
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'nome',         i.nome,
           'qtd',          i.qtd,
           'produto_id',   i.produto_id,
           'combo_id',     i.combo_id,
           'principal_id', cb.item_principal_id,
           'produtos',     COALESCE(cp.lista, '[]'::jsonb),
           'subprodutos',  COALESCE(cs.lista, '[]'::jsonb),
           'escolhas',     COALESCE(es.lista, '[]'::jsonb),
           -- Combo grava o produto principal, como o PDV: é por ele que o
           -- cancelamento devolve ao estoque o que saiu. Combo sem principal
           -- fica nulo.
           'venda_produto_id', COALESCE(i.produto_id, cb.item_principal_id),
           'preco',            i.preco_unit
         ) ORDER BY i.id), '[]'::jsonb)
    INTO v_linhas
    FROM public.delivery_pedido_itens i
    LEFT JOIN public.combos cb
      ON cb.id = i.combo_id AND cb.tenant_id = v_tenant
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object(
               'produto_id', x.produto_id,
               'nome',       p.name,
               'quantidade', x.quantidade)) AS lista
        FROM public.combo_produtos x
        LEFT JOIN public.products p
          ON p.id = x.produto_id AND p.tenant_id = v_tenant
       WHERE i.combo_id IS NOT NULL
         AND x.combo_id = i.combo_id
         AND x.tenant_id = v_tenant
    ) cp ON true
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object(
               'subproduto_id',    s.id,
               'nome',             s.nome,
               'quantidade',       x.quantidade,
               'controla_estoque', s.controla_estoque)) AS lista
        FROM public.combo_subprodutos x
        JOIN public.subprodutos s
          ON s.id = x.subproduto_id AND s.tenant_id = v_tenant
       WHERE i.combo_id IS NOT NULL
         AND x.combo_id = i.combo_id
         AND x.tenant_id = v_tenant
    ) cs ON true
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object(
               'produto_id', o.produto_id,
               'nome',       p.name,
               'qtd',        o.qtd) ORDER BY o.produto_id) AS lista
        FROM (
          SELECT op.produto_id, sum(op.qtd)::int AS qtd
            FROM (
              SELECT CASE
                       -- Grupo por categoria: o produto tem de ser da
                       -- categoria de um grupo deste produto ou combo.
                       WHEN e.id ~ '^cat:[0-9]{1,18}$' THEN (
                         SELECT pr.id
                           FROM public.products pr
                          WHERE pr.id = substring(e.id from 5)::bigint
                            AND pr.tenant_id = v_tenant
                            AND EXISTS (
                              SELECT 1 FROM public.grupos_escolha ge
                               WHERE ge.tenant_id = v_tenant
                                 AND ge.origem = 'categoria'
                                 AND ge.categoria = pr.category
                                 AND (ge.produto_id = i.produto_id OR ge.combo_id = i.combo_id)))
                       WHEN e.id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN COALESCE(
                         -- Opção de um grupo de escolha deste produto ou combo.
                         (SELECT gei.produto_id
                            FROM public.grupo_escolha_itens gei
                            JOIN public.grupos_escolha ge
                              ON ge.id = gei.grupo_id AND ge.tenant_id = v_tenant
                           WHERE gei.id = e.id::uuid
                             AND gei.tenant_id = v_tenant
                             AND (ge.produto_id = i.produto_id OR ge.combo_id = i.combo_id)),
                         -- Complemento ligado a um produto, de um grupo deste produto.
                         (SELECT c.produto_id
                            FROM public.complementos c
                           WHERE c.id = e.id::uuid
                             AND c.tenant_id = v_tenant
                             AND i.produto_id IS NOT NULL
                             AND c.grupo_id IN (
                               SELECT g.grupo_id FROM public.grupos_do_produto(i.produto_id, v_tenant) g)))
                     END AS produto_id,
                     e.qtd
                FROM (
                  -- Mesma leitura do pedido: id solto ou { id, qtd }, e a
                  -- quantidade com piso 1, teto 1.000.000 e fração cortada,
                  -- como criar_pedido_delivery a contou no preço. O que não
                  -- é número conta 1 (o pedido não teria entrado com ele).
                  SELECT CASE WHEN jsonb_typeof(x) = 'object' THEN x ->> 'id'
                              ELSE x #>> '{}' END AS id,
                         CASE
                           WHEN jsonb_typeof(x) <> 'object' THEN 1
                           WHEN jsonb_typeof(x -> 'qtd') = 'number'
                             THEN GREATEST(1, LEAST(trunc((x ->> 'qtd')::numeric), 1000000))::int
                           WHEN jsonb_typeof(x -> 'qtd') = 'string'
                                AND btrim(x ->> 'qtd') ~ '^-?[0-9]{1,18}$'
                             THEN GREATEST(1, LEAST(btrim(x ->> 'qtd')::numeric, 1000000))::int
                           ELSE 1
                         END AS qtd
                    FROM jsonb_array_elements(
                           CASE WHEN jsonb_typeof(i.complementos) = 'array'
                                THEN i.complementos ELSE '[]'::jsonb END) x
                ) e
               WHERE e.id IS NOT NULL
            ) op
           WHERE op.produto_id IS NOT NULL
           GROUP BY op.produto_id
        ) o
        LEFT JOIN public.products p
          ON p.id = o.produto_id AND p.tenant_id = v_tenant
    ) es ON true
   WHERE i.pedido_id = p_pedido_id AND i.tenant_id = v_tenant;

  -- Cada item da venda leva a composição (os outros produtos do combo e as
  -- escolhas), no mesmo formato que a venda do balcão grava desde a 20270206.
  INSERT INTO public.venda_itens (venda_id, product_id, nome, preco, qtd, tenant_id, composicao)
  SELECT v_venda,
         (l ->> 'venda_produto_id')::bigint,
         l ->> 'nome',
         (l ->> 'preco')::numeric,
         (l ->> 'qtd')::numeric,
         v_tenant,
         public.delivery_composicao_do_item(l)
    FROM jsonb_array_elements(v_linhas) AS t(l);

  -- O caixa só conhece crédito e débito. Pedido de antes da vitrine
  -- perguntar (cartao_tipo nulo) entra como crédito: escolha documentada
  -- no cabeçalho desta migration.
  v_metodo := CASE
                WHEN v_pedido.forma_pagamento = 'cartao'
                  THEN COALESCE(v_pedido.cartao_tipo, 'credito')
                ELSE v_pedido.forma_pagamento
              END;

  INSERT INTO public.venda_pagamentos (venda_id, metodo, valor, tenant_id)
  VALUES (v_venda, v_metodo, v_pedido.total, v_tenant);

  -- Receita no Financeiro, no mesmo formato da venda do PDV.
  IF COALESCE(v_pedido.total, 0) > 0 THEN
    v_fuso := public.fuso_valido(
      (SELECT c.fuso FROM public.config_delivery c WHERE c.tenant_id = v_tenant)
    );

    SELECT COALESCE(NULLIF(u.username, ''), NULLIF(u.name, '')) INTO v_quem
      FROM public.users u
     WHERE u.auth_id = auth.uid() AND u.tenant_id = v_tenant
     LIMIT 1;

    INSERT INTO public.lancamentos (
      tipo, categoria, descricao, valor, competencia, status,
      origem, venda_id, criado_por, tenant_id
    ) VALUES (
      'receita',
      'vendas',
      'Venda do delivery, pedido ' || v_pedido.numero,
      v_pedido.total,
      (timezone(v_fuso, now()))::date,
      'recebido',
      'venda',
      v_venda,
      v_quem,
      v_tenant
    );
  END IF;

  -- O estoque baixa AQUI, na mesma transação da venda (20270306): a venda e a
  -- baixa entram juntas ou não entram, e uma resposta perdida no caminho não
  -- deixa mais a entrega sem baixa. A conta é a do aparelho (estoqueDaVenda e
  -- calcularBaixasSubprodutos, espelhadas em delivery_baixas_da_venda) e a
  -- baixa é a do PDV (baixar_estoque e baixar_estoque_subproduto), com a
  -- conversão do cadastro (consumoParaEstoque: quantidade vezes o fator,
  -- arredondada em 3 casas). A chave de cada baixa é fixa por venda e
  -- produto: a mesma baixa nunca entra duas vezes.
  -- Baixa recusada não desfaz a venda (como no PDV): vai para 'falhas', e o
  -- aparelho avisa. Cada baixa roda no próprio bloco para isso.
  v_conta := public.delivery_baixas_da_venda(v_linhas);

  FOR v_item IN
    SELECT (b ->> 'id')::bigint AS id, (b ->> 'qtd')::numeric AS qtd
      FROM jsonb_array_elements(v_conta -> 'produtos') b
  LOOP
    SELECT p.name, p.fator_consumo_estoque INTO v_nome, v_fator
      FROM public.products p
     WHERE p.id = v_item.id AND p.tenant_id = v_tenant;
    v_qtd := round(v_item.qtd * COALESCE(v_fator, 1), 3);
    v_antes := NULL;
    BEGIN
      -- O saldo de antes com a linha já travada: duas entregas do mesmo
      -- produto ao mesmo tempo não leem o mesmo saldo (o aviso de venda acima
      -- do saldo depende dele). Dentro do bloco: um erro de trava aqui vira
      -- falha da baixa, e não desfaz a venda.
      SELECT e.quantidade INTO v_antes
        FROM public.estoque e
       WHERE e.produto_id = v_item.id AND e.tenant_id = v_tenant
         FOR UPDATE;
      SELECT b.quantidade, b.minimo INTO v_depois, v_minimo
        FROM public.baixar_estoque(v_item.id, v_qtd,
               md5('delivery:' || v_venda || ':produto:' || v_item.id)::uuid) b;
      IF FOUND THEN
        v_baixas := v_baixas || jsonb_build_object(
          'produto_id', v_item.id, 'nome', v_nome, 'qtd', v_qtd,
          'anterior', COALESCE(v_antes, 0), 'quantidade', v_depois, 'minimo', v_minimo);
      ELSE
        -- O UPDATE não achou a linha deste estabelecimento: nada foi descontado.
        v_falhas := v_falhas || jsonb_build_object(
          'produto_id', v_item.id, 'nome', v_nome, 'qtd', v_qtd, 'erro', 'estoque_sem_linha');
      END IF;
    EXCEPTION WHEN others THEN
      v_falhas := v_falhas || jsonb_build_object(
        'produto_id', v_item.id, 'nome', v_nome, 'qtd', v_qtd, 'erro', SQLERRM);
    END;
  END LOOP;

  FOR v_item IN
    SELECT (b ->> 'id')::uuid AS id, b ->> 'nome' AS nome, (b ->> 'qtd')::numeric AS qtd
      FROM jsonb_array_elements(v_conta -> 'subprodutos') b
  LOOP
    v_antes := NULL;
    BEGIN
      SELECT e.quantidade INTO v_antes
        FROM public.estoque_subprodutos e
       WHERE e.subproduto_id = v_item.id AND e.tenant_id = v_tenant
         FOR UPDATE;
      SELECT b.quantidade, b.minimo INTO v_depois, v_minimo
        FROM public.baixar_estoque_subproduto(v_item.id, v_item.qtd,
               md5('delivery:' || v_venda || ':subproduto:' || v_item.id)::uuid) b;
      IF FOUND THEN
        v_baixas := v_baixas || jsonb_build_object(
          'subproduto_id', v_item.id, 'nome', v_item.nome, 'qtd', v_item.qtd,
          'anterior', COALESCE(v_antes, 0), 'quantidade', v_depois, 'minimo', v_minimo);
      ELSE
        v_falhas := v_falhas || jsonb_build_object(
          'subproduto_id', v_item.id, 'nome', v_item.nome, 'qtd', v_item.qtd, 'erro', 'estoque_sem_linha');
      END IF;
    EXCEPTION WHEN others THEN
      v_falhas := v_falhas || jsonb_build_object(
        'subproduto_id', v_item.id, 'nome', v_item.nome, 'qtd', v_item.qtd, 'erro', SQLERRM);
    END;
  END LOOP;

  -- Os avisos do Jarvas nascem aqui, na mesma transação da venda: se a
  -- resposta se perder no caminho, o aviso não se perde junto. A decisão é a
  -- do aparelho (processarBaixaEstoque e fecharLoteDeBaixas): a venda acima do
  -- saldo tem precedência sobre o estoque no mínimo, e de 3 baixas recusadas
  -- para cima vai um aviso agrupado só. A função dos avisos (20270219) confere
  -- o produto, se ele controla estoque, o saldo e a repetição. Aviso nunca
  -- desfaz a venda: cada um no próprio bloco.
  FOR v_item IN
    SELECT b AS baixa FROM jsonb_array_elements(v_baixas) b WHERE b ? 'produto_id'
  LOOP
    BEGIN
      IF (v_item.baixa ->> 'qtd')::numeric > GREATEST(0, COALESCE((v_item.baixa ->> 'anterior')::numeric, 0)) THEN
        PERFORM public.jarvas_registrar_alerta_estoque('oversell', jsonb_build_object(
          'produto_id', (v_item.baixa ->> 'produto_id')::bigint,
          'vendido', (v_item.baixa ->> 'qtd')::numeric,
          'disponivel', GREATEST(0, COALESCE((v_item.baixa ->> 'anterior')::numeric, 0))));
      ELSIF COALESCE((v_item.baixa ->> 'anterior')::numeric, 0) > COALESCE((v_item.baixa ->> 'minimo')::numeric, 10)
        AND (v_item.baixa ->> 'quantidade')::numeric <= COALESCE((v_item.baixa ->> 'minimo')::numeric, 10) THEN
        PERFORM public.jarvas_registrar_alerta_estoque('minimo', jsonb_build_object(
          'produto_id', (v_item.baixa ->> 'produto_id')::bigint));
      END IF;
    EXCEPTION WHEN others THEN
      NULL;
    END;
  END LOOP;

  IF jsonb_array_length(v_falhas) >= 3 THEN
    BEGIN
      PERFORM public.jarvas_registrar_alerta_estoque('baixa_sistemica', jsonb_build_object('itens', (
        SELECT jsonb_agg(CASE WHEN f ? 'produto_id'
                              THEN jsonb_build_object('produto_id', f -> 'produto_id', 'quantidade', f -> 'qtd')
                              ELSE jsonb_build_object('subproduto_id', f -> 'subproduto_id', 'quantidade', f -> 'qtd') END)
          FROM (SELECT f FROM jsonb_array_elements(v_falhas) f LIMIT 200) x)));
    EXCEPTION WHEN others THEN
      NULL;
    END;
  ELSE
    FOR v_item IN
      SELECT f AS falha FROM jsonb_array_elements(v_falhas) f
    LOOP
      BEGIN
        PERFORM public.jarvas_registrar_alerta_estoque('baixa_falhou',
          CASE WHEN v_item.falha ? 'produto_id'
               THEN jsonb_build_object('produto_id', v_item.falha -> 'produto_id')
               ELSE jsonb_build_object('subproduto_id', v_item.falha -> 'subproduto_id') END
          || jsonb_build_object('quantidade', v_item.falha -> 'qtd', 'erro', left(v_item.falha ->> 'erro', 200)));
      EXCEPTION WHEN others THEN
        NULL;
      END;
    END LOOP;
  END IF;

  -- O espelho em `pending` cumpriu o papel dele (a cozinha já produziu) e
  -- não é mais peça financeira: quem fecha a venda do delivery é esta
  -- função. Deixá-lo aberto faria o pedido entregue continuar contado
  -- como comanda em aberto para sempre.
  IF v_pedido.pending_id IS NOT NULL THEN
    DELETE FROM public.pending
     WHERE id = v_pedido.pending_id AND tenant_id = v_tenant;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'venda_id', v_venda,
    'ja_existia', false,
    -- A lista do estoque não volta mais: quem baixou foi esta função. O
    -- aparelho de antes desta migration, sem a lista, não baixa nada (e avisa
    -- o diagnóstico), em vez de baixar uma segunda vez.
    'estoque_com_a_venda', true,
    'baixas', v_baixas,
    'falhas', v_falhas
  );
END;
$$;


COMMENT ON FUNCTION public.registrar_venda_delivery(uuid) IS
  'Fecha um pedido de delivery como venda (origem=delivery), com a receita no Financeiro, a composição de cada item e a baixa do estoque, em uma transação. Só caixa, gerente ou admin, com o pedido em rota ou entregue. Idempotente: o mesmo pedido devolve sempre a mesma venda, e só a primeira chamada baixa o estoque.';

-- Só quem está logado no estabelecimento fecha venda. O anon da vitrine
-- não tem nada que ver com isto.
REVOKE ALL ON FUNCTION public.registrar_venda_delivery(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_venda_delivery(uuid) TO authenticated;

-- ══════════════════════════════════════════════════════════════════
-- Conferência ao vivo: aborta se faltar ponta. Não escreve dado.
-- Comentário fica de fora da busca, para um comentário citando a trava não
-- passar por ela.
-- ══════════════════════════════════════════════════════════════════
DO $conf$
DECLARE
  v_def   text;
  v_conta jsonb;
BEGIN
  SELECT regexp_replace(pg_get_functiondef('public.registrar_venda_delivery(uuid)'::regprocedure), '--.*', '', 'gn')
    INTO v_def;

  -- O que a 20270205 e a 20270212 conferiam continua valendo.
  IF position('INSERT INTO public.lancamentos' in v_def) = 0
     OR position('''venda''' in v_def) = 0
     OR position('COALESCE(v_pedido.cartao_tipo, ''credito'')' in v_def) = 0
     OR position('public.assinatura_ativa(v_tenant) IS NOT TRUE' in v_def) = 0
     OR position('NOT IN (''caixa'', ''gerente'', ''admin'')' in v_def) = 0
     OR position('v_pedido.status NOT IN (''saiu_entrega'', ''entregue'')' in v_def) = 0
     OR position('FOR UPDATE' in v_def) = 0
     OR position('Pedido cancelado não vira venda' in v_def) = 0
     OR position('public.delivery_composicao_do_item(l)' in v_def) = 0 THEN
    RAISE EXCEPTION 'Baixa do delivery junto com a venda: a função perdeu uma trava da 20270205 ou da 20270212.';
  END IF;
  IF position('''ja_existia'', true' in v_def) = 0
     OR position('''ja_existia'', true' in v_def) > position('public.assinatura_ativa(v_tenant)' in v_def) THEN
    RAISE EXCEPTION 'Baixa do delivery junto com a venda: a venda que já existe tem de voltar antes da recusa da mensalidade.';
  END IF;

  -- A baixa mora na função, depois da saída do 'ja_existia', com a chave fixa.
  IF position('public.baixar_estoque(v_item.id' in v_def) = 0
     OR position('public.baixar_estoque_subproduto(v_item.id' in v_def) = 0
     OR position('md5(''delivery:'' || v_venda' in v_def) = 0
     OR position('public.baixar_estoque(' in v_def) < position('''ja_existia'', true' in v_def)
     OR position('''estoque'', v_estoque' in v_def) > 0 THEN
    RAISE EXCEPTION 'Baixa do delivery junto com a venda: a baixa não está na função, ou a lista do estoque ainda volta ao aparelho.';
  END IF;
  IF position('public.jarvas_registrar_alerta_estoque(''oversell''' in v_def) = 0
     OR position('public.jarvas_registrar_alerta_estoque(''minimo''' in v_def) = 0
     OR position('public.jarvas_registrar_alerta_estoque(''baixa_falhou''' in v_def) = 0
     OR position('public.jarvas_registrar_alerta_estoque(''baixa_sistemica''' in v_def) = 0
     OR (length(v_def) - length(replace(v_def, 'EXCEPTION WHEN others THEN', ''))) / length('EXCEPTION WHEN others THEN') <> 5
     OR position('FOR UPDATE;' in v_def) = 0 THEN
    RAISE EXCEPTION 'Baixa do delivery junto com a venda: faltam os avisos na transação, o bloco de cada baixa ou a trava do saldo de antes.';
  END IF;

  -- A conta pura, com o caso do app (useAvancarPedidoDelivery.test.jsx):
  -- hambúrguer 101 com 3 bacons, vezes 2; combo com principal 101, um
  -- refrigerante e 2 batatas (subproduto que controla estoque); combo sem
  -- principal com um produto (não baixa por aqui) e uma escolha.
  v_conta := public.delivery_baixas_da_venda(jsonb_build_array(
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
  IF v_conta IS DISTINCT FROM
     '{"produtos": [{"id": 101, "qtd": 3}, {"id": 102, "qtd": 1}, {"id": 103, "qtd": 6}, {"id": 105, "qtd": 3}],
       "subprodutos": [{"id": "5a000000-0000-0000-0000-000000000001", "nome": "Batata", "qtd": 2}]}'::jsonb THEN
    RAISE EXCEPTION 'Baixa do delivery junto com a venda: a conta saiu diferente da do app (%).', v_conta;
  END IF;
  IF public.delivery_baixas_da_venda('"lixo"') IS DISTINCT FROM '{"produtos": [], "subprodutos": []}'::jsonb THEN
    RAISE EXCEPTION 'Baixa do delivery junto com a venda: lista fora da forma tem de dar conta vazia.';
  END IF;

  IF has_function_privilege('public', 'public.registrar_venda_delivery(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.registrar_venda_delivery(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.registrar_venda_delivery(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Baixa do delivery junto com a venda: só o login do estabelecimento fecha venda.';
  END IF;
  IF has_function_privilege('public', 'public.delivery_baixas_da_venda(jsonb)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.delivery_baixas_da_venda(jsonb)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.delivery_baixas_da_venda(jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Baixa do delivery junto com a venda: a conta tem de ficar fechada ao app.';
  END IF;
END
$conf$;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270306_delivery_baixa_junto_com_a_venda');
