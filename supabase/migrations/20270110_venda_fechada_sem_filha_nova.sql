-- ══════════════════════════════════════════════════════════════════
-- 20270110 · Venda fechada não ganha item nem pagamento novo
--            (Onda 1, rodada 1.2 da revisão de 2026-12, ajuste da 20270109)
--
-- A revisão de segurança da 20270109 mostrou que, com a alteração travada, o
-- caixa ainda podia INSERIR um pagamento ou item a mais numa venda já fechada
-- (por exemplo um pagamento negativo em dinheiro e um positivo em Pix) e
-- mudar a conta do fechamento. Agora item e pagamento só entram durante a
-- gravação da própria venda (registrar_venda_completa marca a venda que está
-- gravando). As funções do servidor e as SECURITY DEFINER, como a venda do
-- delivery, rodam com outro usuário do banco e seguem livres.
--
-- E fechamentos ganha a trava de exclusão que vendas, itens e pagamentos já
-- tinham.
--
-- Idempotente.
-- ══════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.filha_so_na_gravacao_da_venda()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon')
     AND coalesce(current_setting('gm.venda_em_gravacao', true), '') IS DISTINCT FROM NEW.venda_id THEN
    RAISE EXCEPTION 'Venda fechada não recebe item nem pagamento novo.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS filha_so_na_gravacao ON public.venda_itens;
CREATE TRIGGER filha_so_na_gravacao BEFORE INSERT ON public.venda_itens
  FOR EACH ROW EXECUTE FUNCTION public.filha_so_na_gravacao_da_venda();

DROP TRIGGER IF EXISTS filha_so_na_gravacao ON public.venda_pagamentos;
CREATE TRIGGER filha_so_na_gravacao BEFORE INSERT ON public.venda_pagamentos
  FOR EACH ROW EXECUTE FUNCTION public.filha_so_na_gravacao_da_venda();

-- A gravação da venda marca, só nesta transação, qual venda está gravando.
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

  PERFORM set_config('gm.venda_em_gravacao', v_id, true);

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

  PERFORM set_config('gm.venda_em_gravacao', '', true);
  RETURN 'gravada';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.registrar_venda_completa(jsonb, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_venda_completa(jsonb, jsonb, jsonb) TO authenticated;

DO $pol$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'fechamentos' AND policyname = 'fechamentos_sem_delete'
  ) THEN
    CREATE POLICY "fechamentos_sem_delete" ON public.fechamentos AS RESTRICTIVE FOR DELETE USING (false);
  END IF;
END;
$pol$;
