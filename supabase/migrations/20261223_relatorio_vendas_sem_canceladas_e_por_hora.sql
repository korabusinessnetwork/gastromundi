-- ══════════════════════════════════════════════════════════════════
-- relatorio_vendas: tira as vendas canceladas e ganha por_hora e por_origem.
--
-- 1. Venda cancelada (20261217, cancelar é MARCAR) seguia somando no
--    faturamento, no número de vendas, no gráfico por dia, nas formas de
--    pagamento e nos mais vendidos do relatório de Desempenho. Agora fica de
--    fora em tudo, igual à aba de vendas do Relatório, que já filtrava.
-- 2. por_hora: faturamento e quantidade por hora do dia (0 a 23, no fuso do
--    estabelecimento), para o gráfico "Vendas por hora" do Dashboard.
-- 3. por_origem: quantidade e faturamento por origem ('pdv' ou 'delivery'),
--    para o "salão e delivery" do Dashboard.
--
-- Mesma assinatura e mesmas chaves de antes (só chaves novas): quem já lê o
-- relatório continua funcionando. Idempotente. RODAR MANUALMENTE no SQL
-- Editor do Supabase. RLS: a função é SECURITY INVOKER (padrão), então as
-- policies de vendas, venda_itens e venda_pagamentos continuam valendo.
-- ══════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.relatorio_vendas(p_inicio timestamptz, p_fim timestamptz, p_limite_produtos integer DEFAULT 20, p_tz text DEFAULT 'UTC')
RETURNS jsonb
LANGUAGE sql
STABLE
AS $$
  WITH v AS (
    SELECT id, total, at, origem
      FROM public.vendas
     WHERE at >= p_inicio AND at < p_fim AND NOT cancelada
  )
  SELECT jsonb_build_object(
    'faturamento', COALESCE((SELECT sum(total) FROM v), 0),
    'numero_vendas', (SELECT count(*) FROM v),
    'por_dia', COALESCE((
      SELECT jsonb_agg(d ORDER BY d.dia) FROM (
        SELECT to_char(at AT TIME ZONE p_tz, 'YYYY-MM-DD') AS dia, sum(total) AS total
          FROM v GROUP BY 1
      ) d
    ), '[]'::jsonb),
    'por_hora', COALESCE((
      SELECT jsonb_agg(h ORDER BY h.hora) FROM (
        SELECT extract(hour FROM at AT TIME ZONE p_tz)::int AS hora, sum(total) AS total, count(*) AS quantidade
          FROM v GROUP BY 1
      ) h
    ), '[]'::jsonb),
    'por_origem', COALESCE((
      SELECT jsonb_agg(o) FROM (
        SELECT origem, count(*) AS quantidade, sum(total) AS total
          FROM v GROUP BY origem
      ) o
    ), '[]'::jsonb),
    'por_metodo', COALESCE((
      SELECT jsonb_agg(m) FROM (
        SELECT vp.metodo AS metodo, sum(vp.valor) AS total
          FROM public.venda_pagamentos vp
          JOIN v ON v.id = vp.venda_id
         GROUP BY vp.metodo
         ORDER BY total DESC
      ) m
    ), '[]'::jsonb),
    'top_produtos', COALESCE((
      SELECT jsonb_agg(t) FROM (
        SELECT vi.product_id AS produto_id, vi.nome AS nome,
               sum(vi.qtd) AS unidades, round(sum(vi.preco * vi.qtd), 2) AS receita
          FROM public.venda_itens vi
          JOIN v ON v.id = vi.venda_id
         WHERE vi.cancelado = false
         GROUP BY vi.product_id, vi.nome
         ORDER BY receita DESC
         LIMIT p_limite_produtos
      ) t
    ), '[]'::jsonb)
  );
$$;

GRANT EXECUTE ON FUNCTION public.relatorio_vendas(timestamptz, timestamptz, integer, text) TO authenticated;
