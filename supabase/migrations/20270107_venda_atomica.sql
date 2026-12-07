-- ══════════════════════════════════════════════════════════════════
-- 20270107 · Venda inteira ou nada (Onda 0, rodada 0.3 da revisão de 2026-12)
--
-- D-01 / B-11: a venda era gravada em três inserts soltos (vendas,
-- venda_itens, venda_pagamentos). Com a internet caindo no meio, sobrava
-- venda sem itens ou sem pagamento, e o reenvio via a venda "já existente" e
-- não regravava as filhas. Agora uma função grava as três numa transação só:
-- ou entra tudo, ou nada. Repetir é seguro: venda que já existe devolve
-- 'ja_existia' sem tocar em nada.
--
-- A função é SECURITY INVOKER: roda com o login de quem chama, então a RLS
-- de sempre (isolamento por estabelecimento, papel de caixa para cima,
-- assinatura em dia) continua decidindo. O estabelecimento vem do default
-- das colunas (tenant_atual_id()), nunca do corpo. Itens e pagamentos são
-- sempre amarrados ao id do cabeçalho, nunca a um venda_id do corpo.
--
-- D-02 / B-10: o tempo real escutava `sales`, que não recebe mais venda.
-- `vendas` entra na publicação do Realtime e ganha o gatilho de transmissão,
-- no canal de caixa, como a `sales` tinha.
--
-- Idempotente.
-- ══════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.registrar_venda_completa(
  p_venda      jsonb,
  p_itens      jsonb DEFAULT '[]'::jsonb,
  p_pagamentos jsonb DEFAULT '[]'::jsonb
)
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_id text := nullif(btrim(coalesce(p_venda ->> 'id', '')), '');
BEGIN
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'Venda sem identificador.' USING ERRCODE = 'check_violation';
  END IF;

  BEGIN
    INSERT INTO public.vendas
      (id, comanda, mesa, subtotal, taxa_servico, valor_taxa, valor_ajuste, total, cashier, cliente_id, at)
    VALUES (
      v_id,
      p_venda ->> 'comanda',
      p_venda ->> 'mesa',
      (p_venda ->> 'subtotal')::numeric,
      coalesce((p_venda ->> 'taxa_servico')::boolean, false),
      coalesce((p_venda ->> 'valor_taxa')::numeric, 0),
      coalesce((p_venda ->> 'valor_ajuste')::numeric, 0),
      coalesce((p_venda ->> 'total')::numeric, 0),
      p_venda ->> 'cashier',
      (p_venda ->> 'cliente_id')::uuid,
      coalesce((p_venda ->> 'at')::timestamptz, now())
    );
  EXCEPTION WHEN unique_violation THEN
    -- Reenvio da fila, clique duplo, resposta perdida: a venda já está lá.
    RETURN 'ja_existia';
  END;

  INSERT INTO public.venda_itens
    (venda_id, product_id, nome, preco, qtd, cancelado, motivo_cancelamento, cancelado_por)
  SELECT v_id, x.product_id, coalesce(x.nome, ''), x.preco, coalesce(x.qtd, 1),
         coalesce(x.cancelado, false), x.motivo_cancelamento, x.cancelado_por
    FROM jsonb_to_recordset(coalesce(p_itens, '[]'::jsonb)) AS x(
      product_id bigint, nome text, preco numeric, qtd numeric,
      cancelado boolean, motivo_cancelamento text, cancelado_por text
    );

  INSERT INTO public.venda_pagamentos (venda_id, metodo, valor)
  SELECT v_id, x.metodo, x.valor
    FROM jsonb_to_recordset(coalesce(p_pagamentos, '[]'::jsonb)) AS x(metodo text, valor numeric)
   WHERE x.metodo IS NOT NULL;

  RETURN 'gravada';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.registrar_venda_completa(jsonb, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_venda_completa(jsonb, jsonb, jsonb) TO authenticated;

-- ── Tempo real em `vendas` ─────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.gm_transmitir_mudanca()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tenant uuid := COALESCE(NEW.tenant_id, OLD.tenant_id);
  v_nivel  text := '';
BEGIN
  IF TG_TABLE_NAME IN ('sales', 'vendas', 'delivery_pedidos') THEN
    v_nivel := ':caixa';
  ELSIF TG_TABLE_NAME = 'jarvas_insights' THEN
    -- Estratégico antes ou depois da mudança vai para a gestão: um insight que
    -- deixa de ser estratégico não vaza o conteúdo antigo no canal geral.
    IF COALESCE(NEW.visibilidade, '') = 'estrategico' OR COALESCE(OLD.visibilidade, '') = 'estrategico' THEN
      v_nivel := ':gestao';
    END IF;
  END IF;

  IF v_tenant IS NOT NULL THEN
    PERFORM realtime.broadcast_changes(
      'gm:' || v_tenant::text || v_nivel,
      TG_TABLE_NAME || '.' || TG_OP,
      TG_OP,
      TG_TABLE_NAME,
      TG_TABLE_SCHEMA,
      NEW,
      OLD
    );
  END IF;
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.gm_transmitir_mudanca() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS gm_transmitir ON public.vendas;
CREATE TRIGGER gm_transmitir AFTER INSERT OR UPDATE OR DELETE ON public.vendas
  FOR EACH ROW EXECUTE FUNCTION public.gm_transmitir_mudanca();

DO $pub$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
     WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'vendas'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.vendas;
  END IF;
END;
$pub$;
