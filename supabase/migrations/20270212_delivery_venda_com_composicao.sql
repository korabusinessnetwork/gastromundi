-- ══════════════════════════════════════════════════════════════════
-- 20270212 · A venda do delivery grava a composição do item (TD039)
--
-- O DEFEITO
-- Desde a 20270205 a venda do delivery baixa do estoque o produto, os outros
-- produtos do combo e as escolhas, pela lista que registrar_venda_delivery
-- devolve ao aparelho. Mas a função não gravava venda_itens.composicao (a
-- coluna que a 20270206 criou para a venda do balcão), e a venda relida do
-- banco chegava ao caixa só com o produto de cada linha. Cancelar uma venda
-- do delivery com combo ou com escolha devolvia ao estoque só o produto
-- principal, sem aviso: o refrigerante do combo e os sabores escolhidos
-- ficavam baixados para sempre.
--
-- A CORREÇÃO (mesmo nome, argumentos, retorno, SECURITY DEFINER,
-- search_path e permissões da 20270205, a definição anterior)
-- 1. A lista do que sai do estoque é lida UMA vez, antes dos itens da venda,
--    pela mesma consulta da 20270205, com duas chaves a mais para o item da
--    venda (o produto, que no combo é o principal, e o preço).
-- 2. Cada item da venda é gravado a partir dessa lista, com a composição no
--    formato da venda do balcão: {"produtos": [{"id", "quantidade", "nome"}],
--    "escolhas": [{"produtoId", "qtd", "nome"}]}. Quem monta é a função nova
--    delivery_composicao_do_item, pura. Item sem combo e sem escolha fica com
--    a composição nula, como sempre.
-- 3. A lista que volta ao aparelho é a de sempre, sem as duas chaves a mais.
-- Como a baixa (aparelho) e a devolução (cancelamento no caixa) passam pela
-- mesma conta do app (estoqueDaVenda), com o mesmo produto, a mesma
-- quantidade do item e a mesma lista, o cancelamento devolve exatamente o
-- que a entrega baixou. Subproduto do combo fica de fora da composição, como
-- na venda do balcão: não há entrada de subproduto no banco para devolver.
--
-- TETO
-- A coluna aceita até 16384 bytes (CHECK da 20270206). Composição maior fica
-- nula, e a venda entra do mesmo jeito: a venda nunca pode ser recusada por
-- causa da composição (mesma regra do app no balcão). No cancelamento, esse
-- item devolve só o principal. O nome de cada produto vai cortado em 40
-- caracteres; com o teto do pedido (100 escolhas por item), a composição
-- fica abaixo de 14 mil bytes mesmo com nomes acentuados.
--
-- O QUE NÃO MUDA
-- A outra metade do TD039, a venda do delivery entregue antes da 20270205
-- (que não baixou estoque e, cancelada, devolveria o que nunca saiu), não tem
-- caso: conferido em produção em 2026-12-19, nenhuma venda do delivery existe,
-- e desde a 20270205 toda venda do delivery baixa o estoque. As vendas do
-- delivery gravadas entre a 20270205 e esta continuam sem composição (não há
-- nenhuma em produção).
--
-- SEGURANÇA
-- Nada abre: a função continua só para caixa, gerente ou admin do próprio
-- estabelecimento (tenant do login), com o pedido em rota ou entregue, e a
-- composição sai do que o banco já tinha conferido e cobrado no pedido. A
-- função nova é pura (só monta JSON a partir da linha que recebe), roda como
-- quem chama e fica fechada para PUBLIC, anon e authenticated: só a
-- registrar_venda_delivery, que roda como dono, usa.
--
-- Depende da 20270205 (a função que esta substitui), da 20270206 (coluna
-- venda_itens.composicao) e da 20270207 (escolhas gravadas já normalizadas).
-- A conferência do começo recusa aplicar sem elas.
--
-- Idempotente: CREATE OR REPLACE.
-- ══════════════════════════════════════════════════════════════════

DO $dep$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'venda_itens' AND column_name = 'composicao'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'delivery_pedidos' AND column_name = 'dispositivo_hash'
  ) OR to_regprocedure('public.registrar_venda_delivery(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Venda do delivery com composição: aplique a 20270205, a 20270206 e a 20270207 antes desta.';
  END IF;
END
$dep$;

-- ── 1. A composição de um item, a partir da linha do estoque ───────
-- Recebe um elemento da lista do estoque da registrar_venda_delivery
-- ({produtos: [{produto_id, nome, quantidade}], escolhas: [{produto_id,
-- nome, qtd}], ...}) e devolve a composição no formato da venda do balcão,
-- ou nula quando não há produto do combo nem escolha, ou quando passa do teto
-- da coluna. Os descartes são os mesmos da baixa no app: entrada sem produto
-- fica de fora. O nome vai cortado em 40 caracteres: ele só serve para a
-- lista a conferir quando o produto saiu do cadastro, e o nome do produto não
-- tem limite de tamanho no banco (100 escolhas de nome comprido estouravam o
-- teto e anulavam a composição inteira).
CREATE OR REPLACE FUNCTION public.delivery_composicao_do_item(p_linha jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
           WHEN y.c IS NULL THEN NULL
           WHEN octet_length(y.c::text) > 16384 THEN NULL
           ELSE y.c
         END
    FROM (
      SELECT CASE
               WHEN jsonb_array_length(x.pr) = 0 AND jsonb_array_length(x.es) = 0 THEN NULL
               ELSE jsonb_build_object('produtos', x.pr, 'escolhas', x.es)
             END AS c
        FROM (
          SELECT
            (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                      'id',         a.p -> 'produto_id',
                      'quantidade', a.p -> 'quantidade',
                      'nome',       left(COALESCE(a.p ->> 'nome', ''), 40)) ORDER BY a.n), '[]'::jsonb)
               FROM jsonb_array_elements(
                      CASE WHEN jsonb_typeof(p_linha -> 'produtos') = 'array'
                           THEN p_linha -> 'produtos' ELSE '[]'::jsonb END) WITH ORDINALITY AS a(p, n)
              WHERE jsonb_typeof(a.p -> 'produto_id') = 'number') AS pr,
            (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                      'produtoId',  b.e -> 'produto_id',
                      'qtd',        b.e -> 'qtd',
                      'nome',       left(COALESCE(b.e ->> 'nome', ''), 40)) ORDER BY b.n), '[]'::jsonb)
               FROM jsonb_array_elements(
                      CASE WHEN jsonb_typeof(p_linha -> 'escolhas') = 'array'
                           THEN p_linha -> 'escolhas' ELSE '[]'::jsonb END) WITH ORDINALITY AS b(e, n)
              WHERE jsonb_typeof(b.e -> 'produto_id') = 'number') AS es
        ) x
    ) y;
$$;

COMMENT ON FUNCTION public.delivery_composicao_do_item(jsonb) IS
  'Composição do item da venda do delivery (venda_itens.composicao), no formato da venda do balcão, a partir de um elemento da lista do estoque da registrar_venda_delivery. Nula sem produto do combo nem escolha, ou acima de 16384 bytes. Pura. TD039, 20270212.';

REVOKE ALL ON FUNCTION public.delivery_composicao_do_item(jsonb) FROM PUBLIC, anon, authenticated;

-- ── 2. A venda do delivery grava a composição ──────────────────────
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
  v_estoque  jsonb;
  v_linhas   jsonb;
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
    RETURN jsonb_build_object('ok', true, 'venda_id', v_existe, 'ja_existia', true);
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
  -- mesma lista serve a duas pontas: volta ao aparelho, que baixa o estoque
  -- pelos caminhos do PDV, e vira a composição de cada item da venda, que o
  -- cancelamento no caixa usa para devolver. Uma leitura só, para a devolução
  -- nunca discordar da baixa. As duas chaves a mais (o produto e o preço do
  -- item da venda) saem antes de a lista voltar ao aparelho.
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

  -- A lista que volta ao aparelho é a de sempre (20270205).
  SELECT COALESCE(jsonb_agg(l - 'venda_produto_id' - 'preco' ORDER BY n), '[]'::jsonb)
    INTO v_estoque
    FROM jsonb_array_elements(v_linhas) WITH ORDINALITY AS t(l, n);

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
    'estoque', v_estoque
  );
END;
$$;


COMMENT ON FUNCTION public.registrar_venda_delivery(uuid) IS
  'Fecha um pedido de delivery como venda (origem=delivery), com a receita no Financeiro e a composição de cada item, em uma transação. Só caixa, gerente ou admin, com o pedido em rota ou entregue. Idempotente: o mesmo pedido devolve sempre a mesma venda, e só a primeira chamada devolve a lista do estoque.';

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
  v_def  text;
  v_comp jsonb;
BEGIN
  SELECT regexp_replace(pg_get_functiondef('public.registrar_venda_delivery(uuid)'::regprocedure), '--.*', '', 'gn')
    INTO v_def;

  -- O que a 20270205 conferia continua valendo.
  IF position('INSERT INTO public.lancamentos' in v_def) = 0
     OR position('''venda''' in v_def) = 0
     OR position('COALESCE(v_pedido.cartao_tipo, ''credito'')' in v_def) = 0
     OR position('public.assinatura_ativa(v_tenant) IS NOT TRUE' in v_def) = 0
     OR position('NOT IN (''caixa'', ''gerente'', ''admin'')' in v_def) = 0
     OR position('v_pedido.status NOT IN (''saiu_entrega'', ''entregue'')' in v_def) = 0
     OR position('FOR UPDATE' in v_def) = 0
     OR position('Pedido cancelado não vira venda' in v_def) = 0
     OR position('''estoque'', v_estoque' in v_def) = 0 THEN
    RAISE EXCEPTION 'Venda do delivery com composição: a função perdeu uma trava da 20270205.';
  END IF;
  IF position('''ja_existia'', true' in v_def) = 0
     OR position('''ja_existia'', true' in v_def) > position('public.assinatura_ativa(v_tenant)' in v_def) THEN
    RAISE EXCEPTION 'Venda do delivery com composição: a venda que já existe tem de voltar antes da recusa da mensalidade.';
  END IF;

  -- A composição sai da mesma leitura que a lista do aparelho.
  IF position('public.delivery_composicao_do_item(l)' in v_def) = 0
     OR position('INTO v_linhas' in v_def) = 0
     OR position('INTO v_estoque' in v_def) = 0
     OR position('INTO v_linhas' in v_def) > position('INSERT INTO public.venda_itens' in v_def) THEN
    RAISE EXCEPTION 'Venda do delivery com composição: o item da venda não sai da lista do estoque.';
  END IF;

  -- A função pura, com casos de verdade.
  v_comp := public.delivery_composicao_do_item(jsonb_build_object(
    'nome', 'Combo Casal', 'qtd', 2, 'produto_id', NULL, 'combo_id', gen_random_uuid(), 'principal_id', 1,
    'produtos', jsonb_build_array(jsonb_build_object('produto_id', 2, 'nome', 'Refrigerante', 'quantidade', 2)),
    'subprodutos', jsonb_build_array(jsonb_build_object('subproduto_id', gen_random_uuid(), 'nome', 'Copo', 'quantidade', 1, 'controla_estoque', true)),
    'escolhas', jsonb_build_array(jsonb_build_object('produto_id', 3, 'nome', 'Cheddar', 'qtd', 1)),
    'venda_produto_id', 1, 'preco', 54.00));
  IF v_comp IS DISTINCT FROM '{"produtos": [{"id": 2, "quantidade": 2, "nome": "Refrigerante"}], "escolhas": [{"produtoId": 3, "qtd": 1, "nome": "Cheddar"}]}'::jsonb THEN
    RAISE EXCEPTION 'Venda do delivery com composição: a composição do combo saiu errada (%).', v_comp;
  END IF;
  IF public.delivery_composicao_do_item('{"nome": "Coxinha", "qtd": 1, "produto_id": 5, "produtos": [], "subprodutos": [], "escolhas": []}') IS NOT NULL
     OR public.delivery_composicao_do_item('{"produtos": "x", "escolhas": {"a": 1}}') IS NOT NULL
     OR public.delivery_composicao_do_item('{"escolhas": [{"produto_id": null, "qtd": 1}]}') IS NOT NULL THEN
    RAISE EXCEPTION 'Venda do delivery com composição: item sem combo nem escolha tem de ficar com a composição nula.';
  END IF;
  IF public.delivery_composicao_do_item(jsonb_build_object('escolhas',
       (SELECT jsonb_agg(jsonb_build_object('produto_id', g, 'nome', repeat('x', 300), 'qtd', 1)) FROM generate_series(1, 400) g))) IS NOT NULL THEN
    RAISE EXCEPTION 'Venda do delivery com composição: composição acima do teto da coluna tem de ficar nula.';
  END IF;
  v_comp := public.delivery_composicao_do_item(jsonb_build_object('escolhas',
       (SELECT jsonb_agg(jsonb_build_object('produto_id', g, 'nome', repeat('ã', 300), 'qtd', 1000000)) FROM generate_series(1, 100) g)));
  IF v_comp IS NULL OR jsonb_array_length(v_comp -> 'escolhas') <> 100
     OR (SELECT max(char_length(e ->> 'nome')) FROM jsonb_array_elements(v_comp -> 'escolhas') e) <> 40 THEN
    RAISE EXCEPTION 'Venda do delivery com composição: 100 escolhas de nome comprido têm de caber, com o nome cortado em 40.';
  END IF;

  IF has_function_privilege('public', 'public.registrar_venda_delivery(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.registrar_venda_delivery(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.registrar_venda_delivery(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Venda do delivery com composição: só o login do estabelecimento fecha venda.';
  END IF;
  IF has_function_privilege('public', 'public.delivery_composicao_do_item(jsonb)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.delivery_composicao_do_item(jsonb)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.delivery_composicao_do_item(jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Venda do delivery com composição: a função da composição tem de ficar fechada ao app.';
  END IF;
END
$conf$;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270212_delivery_venda_com_composicao');
