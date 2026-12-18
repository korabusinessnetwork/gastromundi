-- ══════════════════════════════════════════════════════════════════
-- 20270205 · A venda do delivery fica completa: receita no Financeiro,
--            cartão como crédito ou débito e a lista do que sai do estoque
--            (revisão do delivery de 2026-12-18, frente B)
--
-- O DEFEITO
-- Desde a 20261210, o pedido marcado como entregue vira venda pela
-- registrar_venda_delivery, que grava vendas, venda_itens e venda_pagamentos
-- e para por aí. A venda do PDV faz mais duas coisas que o delivery nunca fez:
--   1. lança a receita no Financeiro (lancamentos, origem venda, venda_id);
--   2. baixa o estoque de cada item (produto, opções escolhidas que são
--      produtos, e os produtos e subprodutos do combo).
-- Uma noite de entregas não aparecia nas Entradas do Financeiro, o estoque
-- não mexia, e cancelar uma dessas vendas no caixa devolvia ao estoque o que
-- nunca tinha saído e acusava pendência no Financeiro.
-- E o pagamento em cartão entrava como 'cartao', que o caixa não conhece: o
-- fechamento jogava o valor em "métodos não configurados" e a NFC-e saía com a
-- forma de pagamento Outros.
--
-- A CORREÇÃO (mesmo nome, argumentos, retorno, SECURITY DEFINER e
-- search_path da 20261210, a única definição anterior desta função)
--
-- 1. A receita é lançada AQUI, no servidor, na mesma transação da venda, e
--    não pelo navegador como no PDV. Motivo: a venda do delivery já nasce
--    numa função idempotente pelo pedido. Lançada aqui, a receita entra junto
--    com a venda ou não entra, e o segundo clique, o eco do tempo real e o
--    outro aparelho caem no 'ja_existia' antes de chegar nela. Lançada pelo
--    navegador, uma aba fechada entre a venda e a receita perdia a receita
--    para sempre, porque a tentativa seguinte já vê a venda pronta.
--    O lançamento tem o mesmo formato do PDV: receita, categoria vendas,
--    recebido, origem venda, venda_id, competência no dia do estabelecimento
--    (fuso do delivery) e quem marcou a entrega em criado_por. Pedido de
--    total zero não lança nada (o Financeiro recusa valor zero).
--    As regras de lancamentos (20260722) deixam o caixa só inserir receita
--    de venda, e gerente e admin tudo. Esta função grava como dono, então
--    refaz o recorte que importa: o estabelecimento vem do login, e a
--    mensalidade em dia passa a ser exigida, como as regras RESTRICTIVE de
--    20260720 exigem em vendas e lancamentos e como a 20270202 já faz. O
--    valor vem do pedido gravado no banco, nunca de quem chama.
--
-- 2. O cartão vira 'credito' ou 'debito' pela coluna cartao_tipo do pedido
--    (20270204, que a vitrine preenche). Pedido antigo, feito antes da
--    vitrine perguntar, tem cartao_tipo nulo: ESCOLHA DOCUMENTADA, ele entra
--    como 'credito', e o painel não pergunta nada na entrega. É o caso mais
--    comum na maquininha, e o valor passa a cair numa linha que o fechamento
--    confere (se foi débito, a diferença aparece na conferência contra o
--    relatório da maquininha, em vez de sumir em "métodos não configurados").
--    A janela não é só a dos pedidos em andamento quando a 20270204 entrar:
--    ela também grava cartao_tipo nulo para a vitrine antiga que continua
--    aberta no celular do cliente (cache), em vez de recusar o pedido. Dura
--    até essa versão da vitrine sair de cena. Dinheiro e Pix seguem iguais.
--
-- 3. O estoque continua sendo baixado pelo aparelho, pelos mesmos caminhos do
--    PDV (fila sem internet, alerta do Jarvas quando falha). Para isso a
--    função devolve, só quando a venda NASCE nesta chamada, a lista do que
--    sai do estoque, lida no mesmo instante da venda:
--      estoque: [{ nome, qtd, produto_id, combo_id, principal_id,
--                  produtos: [{produto_id, nome, quantidade}],
--                  subprodutos: [{subproduto_id, nome, quantidade, controla_estoque}],
--                  escolhas: [{produto_id, nome, qtd}] }]
--    As escolhas saem de delivery_pedido_itens.complementos, no formato que a
--    vitrine manda (id solto, { id, qtd } ou 'cat:<produto>'): opção de grupo
--    de escolha do próprio produto ou combo, produto da categoria de um grupo
--    por categoria dele, ou complemento ligado a um produto. Opção que não é
--    do item fica de fora, para um pedido montado à mão não baixar estoque de
--    produto qualquer. Com 'ja_existia' a lista não vem, e é isso que impede
--    a segunda baixa.
--
-- 4. O item de combo grava em venda_itens.product_id o produto principal do
--    combo, como o PDV grava. É por ele que o cancelamento no caixa devolve
--    ao estoque o que saiu.
--
-- 5. Quem fecha e quando (a função grava como dono, então ela mesma
--    confere o que as regras das tabelas confeririam):
--      • cargo do login em caixa, gerente ou admin, o mesmo recorte de
--        lancamentos (lancamentos_insert_venda_caixa e
--        lancamentos_all_gerencia) e da escrita em delivery_pedidos. Antes,
--        qualquer login do estabelecimento, um garçom inclusive, fechava a
--        venda; com a receita lançada aqui, o furo chegaria ao Financeiro;
--      • o pedido em 'saiu_entrega' (o passo da entrega) ou já 'entregue'.
--        Antes, um pedido ainda em 'recebido' virava venda e tinha o espelho
--        da cozinha apagado.
--    A saída 'ja_existia' vem ANTES da recusa da mensalidade e da etapa: ela
--    não grava nada, e assim o segundo clique de uma venda que já existe
--    nunca vira erro, nem com a loja bloqueada depois.
--
-- LACUNA CONHECIDA, aceita nesta rodada: o estoque só baixa quando o aparelho
-- recebe a resposta com 'ja_existia' false. Se a venda grava e a resposta se
-- perde (a rede cai depois do commit), ou se a aba fecha entre a resposta e
-- as baixas, a tentativa seguinte recebe 'ja_existia' true e o estoque
-- daquela venda não baixa. O aparelho deixa o rastro
-- "delivery:entregue:venda_ja_existia" em operator_logs quando recebe uma
-- venda pronta que ele mesmo não baixou. Para fechar de vez: uma coluna na
-- venda (estoque baixado em) que a função consulte para devolver a lista
-- enquanto estiver nula, e que o aparelho marque depois de baixar.
--
-- Fica de fora, para o dono decidir: as vendas de delivery entregues antes
-- desta migration continuam sem receita no Financeiro, sem baixa de estoque e
-- com 'cartao' no pagamento. Corrigir o passado é reescrever histórico.
--
-- Depende da 20270204 (coluna cartao_tipo). A conferência do fim recusa
-- aplicar sem ela.
--
-- Idempotente: CREATE OR REPLACE.
-- ══════════════════════════════════════════════════════════════════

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

  -- Combo grava o produto principal, como o PDV: é por ele que o
  -- cancelamento devolve ao estoque o que saiu. Combo sem principal fica nulo.
  INSERT INTO public.venda_itens (venda_id, product_id, nome, preco, qtd, tenant_id)
  SELECT v_venda, COALESCE(i.produto_id, cb.item_principal_id), i.nome, i.preco_unit, i.qtd, v_tenant
    FROM public.delivery_pedido_itens i
    LEFT JOIN public.combos cb
      ON cb.id = i.combo_id AND cb.tenant_id = v_tenant
   WHERE i.pedido_id = p_pedido_id AND i.tenant_id = v_tenant;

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

  -- O que sai do estoque, item a item, para o aparelho baixar pelos mesmos
  -- caminhos do PDV.
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'nome',         i.nome,
           'qtd',          i.qtd,
           'produto_id',   i.produto_id,
           'combo_id',     i.combo_id,
           'principal_id', cb.item_principal_id,
           'produtos',     COALESCE(cp.lista, '[]'::jsonb),
           'subprodutos',  COALESCE(cs.lista, '[]'::jsonb),
           'escolhas',     COALESCE(es.lista, '[]'::jsonb)
         ) ORDER BY i.id), '[]'::jsonb)
    INTO v_estoque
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
  'Fecha um pedido de delivery como venda (origem=delivery), com a receita no Financeiro, em uma transação. Só caixa, gerente ou admin, com o pedido em rota ou entregue. Idempotente: o mesmo pedido devolve sempre a mesma venda, e só a primeira chamada devolve a lista do estoque.';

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
  v_def text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'delivery_pedidos'
       AND column_name = 'cartao_tipo'
  ) THEN
    RAISE EXCEPTION 'Venda do delivery: falta delivery_pedidos.cartao_tipo. Aplique a 20270204_delivery_revisao_pedido antes desta.';
  END IF;

  SELECT regexp_replace(pg_get_functiondef('public.registrar_venda_delivery(uuid)'::regprocedure), '--.*', '', 'gn')
    INTO v_def;

  IF position('INSERT INTO public.lancamentos' in v_def) = 0
     OR position('''venda''' in v_def) = 0 THEN
    RAISE EXCEPTION 'Venda do delivery: a receita no Financeiro não está na função.';
  END IF;
  IF position('COALESCE(v_pedido.cartao_tipo, ''credito'')' in v_def) = 0 THEN
    RAISE EXCEPTION 'Venda do delivery: o cartão não vira crédito ou débito.';
  END IF;
  IF position('public.assinatura_ativa(v_tenant) IS NOT TRUE' in v_def) = 0 THEN
    RAISE EXCEPTION 'Venda do delivery: falta a recusa do estabelecimento bloqueado pela mensalidade.';
  END IF;
  IF position('NOT IN (''caixa'', ''gerente'', ''admin'')' in v_def) = 0 THEN
    RAISE EXCEPTION 'Venda do delivery: falta a recusa de cargo (só caixa, gerente ou admin fecham a venda).';
  END IF;
  IF position('v_pedido.status NOT IN (''saiu_entrega'', ''entregue'')' in v_def) = 0 THEN
    RAISE EXCEPTION 'Venda do delivery: falta a recusa do pedido que ainda não saiu para entrega.';
  END IF;
  IF position('''ja_existia'', true' in v_def) > position('public.assinatura_ativa(v_tenant)' in v_def) THEN
    RAISE EXCEPTION 'Venda do delivery: a venda que já existe tem de voltar antes da recusa da mensalidade.';
  END IF;
  IF position('FOR UPDATE' in v_def) = 0
     OR position('''ja_existia'', true' in v_def) = 0
     OR position('Pedido cancelado não vira venda' in v_def) = 0 THEN
    RAISE EXCEPTION 'Venda do delivery: perdeu a trava de venda dobrada ou de pedido cancelado.';
  END IF;
  IF position('''estoque'', v_estoque' in v_def) = 0 THEN
    RAISE EXCEPTION 'Venda do delivery: a lista do estoque não volta para o aparelho.';
  END IF;

  IF has_function_privilege('public', 'public.registrar_venda_delivery(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.registrar_venda_delivery(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Venda do delivery: a vitrine (anon) não pode fechar venda.';
  END IF;
END
$conf$;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270205_delivery_venda_completa');
