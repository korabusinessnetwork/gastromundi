-- ══════════════════════════════════════════════════════════════════
-- 20270125 · Vendas antigas que ficaram fora da tabela nova (Onda 6, 3.3
-- do plano do que faltou da revisão de 2026-12)
--
-- A conferência dos dados das migrations "rodar manualmente" (2026-12-16,
-- produção só em leitura) achou 16 vendas da tabela antiga `sales` que não
-- estão em `vendas`: todas do mesmo estabelecimento, de 2026-07-05 a
-- 2026-08-04, com total. Nenhuma tela lê mais `sales`, então essas vendas
-- não aparecem em relatório nem no histórico.
--
-- É a cópia da 20260708 (mesmos campos e mesmas regras), com uma diferença:
-- hoje `vendas`, `venda_itens` e `venda_pagamentos` exigem o estabelecimento
-- (tenant_id, 20260724), e a 20260708 não o informava; rodada como está, ela
-- falharia. Aqui cada linha leva o estabelecimento da venda antiga.
--
-- A trava de venda fechada (20270110) vale só para os usuários do aplicativo;
-- a migration roda como dono do banco. Idempotente: venda que já existe é
-- pulada, e item e pagamento só entram em venda que ainda não tem nenhum.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. Cabeçalho da venda ────────────────────────────────────────────
INSERT INTO public.vendas (id, comanda, mesa, subtotal, taxa_servico, valor_taxa, valor_ajuste, total, cashier, at, tenant_id)
SELECT
  s.id,
  s.data->>'comanda',
  s.data->>'mesa',
  (s.data->>'subtotal')::numeric,
  COALESCE((s.data->>'taxaServico')::boolean, false),
  COALESCE((s.data->>'valorTaxa')::numeric, 0),
  COALESCE((s.data->>'valorAjuste')::numeric, 0),
  (s.data->>'total')::numeric,
  s.data->>'cashier',
  s.at,
  s.tenant_id
FROM public.sales s
WHERE (s.data->>'total') IS NOT NULL
  AND s.tenant_id IS NOT NULL
ON CONFLICT (id) DO NOTHING;

-- ── 2. Itens ─────────────────────────────────────────────────────────
-- product_id só quando o valor é numérico e o produto é do mesmo
-- estabelecimento (senão NULL; o nome guardado preserva a informação).
INSERT INTO public.venda_itens (venda_id, product_id, nome, preco, qtd, cancelado, motivo_cancelamento, cancelado_por, tenant_id)
SELECT
  s.id,
  CASE
    WHEN (item->>'id') ~ '^[0-9]+$'
     AND EXISTS (SELECT 1 FROM public.products p WHERE p.id = (item->>'id')::bigint AND p.tenant_id = s.tenant_id)
      THEN (item->>'id')::bigint
    ELSE NULL
  END,
  COALESCE(item->>'name', ''),
  COALESCE((item->>'price')::numeric, 0),
  COALESCE((item->>'qty')::numeric, 1),
  COALESCE((item->>'cancelado')::boolean, false),
  item->>'motivoCancelamento',
  item->>'canceladoPor',
  s.tenant_id
FROM public.sales s
JOIN public.vendas v ON v.id = s.id
CROSS JOIN LATERAL jsonb_array_elements(
  CASE WHEN jsonb_typeof(s.data->'items') = 'array' THEN s.data->'items' ELSE '[]'::jsonb END
) AS item
WHERE s.tenant_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.venda_itens vi WHERE vi.venda_id = s.id);

-- ── 3. Pagamentos ────────────────────────────────────────────────────
-- Venda antiga sem a lista `pagamentos` usa o método e o total do topo
-- como um pagamento único (mesma regra da 20260708).
INSERT INTO public.venda_pagamentos (venda_id, metodo, valor, tenant_id)
SELECT s.id, pag.metodo, pag.valor, s.tenant_id
FROM public.sales s
JOIN public.vendas v ON v.id = s.id
CROSS JOIN LATERAL (
  SELECT
    COALESCE(elem->>'metodo', s.data->>'metodo')                        AS metodo,
    COALESCE((elem->>'valor')::numeric, (s.data->>'total')::numeric, 0) AS valor
  FROM jsonb_array_elements(
    CASE
      WHEN jsonb_typeof(s.data->'pagamentos') = 'array' AND jsonb_array_length(s.data->'pagamentos') > 0
        THEN s.data->'pagamentos'
      ELSE jsonb_build_array(jsonb_build_object())
    END
  ) AS elem
) AS pag
WHERE s.tenant_id IS NOT NULL
  AND pag.metodo IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.venda_pagamentos vp WHERE vp.venda_id = s.id);

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270125_vendas_antigas_que_faltaram');
