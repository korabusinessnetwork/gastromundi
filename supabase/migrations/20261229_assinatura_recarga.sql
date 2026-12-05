-- ════════════════════════════════════════════════════════════════════
-- Recarga da assinatura pelo próprio estabelecimento (pedido do dono,
-- 2026-12-05): em Configurações, Minha assinatura, a pessoa compra mais
-- dias de uso (1 mês, 3 meses com 10%, 6 com 20%, 1 ano com 40%) no Pix,
-- no cartão ou no débito pela página do Asaas. Um mês no cartão é
-- assinatura recorrente, cobrada todo mês até cancelar.
--
-- Quem dá os dias é o SERVIDOR, quando o gateway confirma o pagamento:
-- a Edge Function lê a situação no Asaas e chama `creditar_assinatura`,
-- que só o service role executa. O navegador nunca diz que pagou.
--
-- As três tabelas são só do servidor: RLS ligada e nenhuma policy. A tela
-- lê tudo pela Edge Function `assinatura-recarga`, que confere o papel.
-- ════════════════════════════════════════════════════════════════════

-- Cliente do gateway de cada estabelecimento (o Asaas exige CPF ou CNPJ;
-- o documento fica no Asaas, aqui só o id do cliente).
CREATE TABLE IF NOT EXISTS public.assinatura_clientes (
  tenant_id  uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  provedor   text NOT NULL,
  cliente_id text NOT NULL,
  criado_em  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.assinatura_clientes ENABLE ROW LEVEL SECURITY;

-- Cada pedido de recarga: o que foi pedido, como, e em que pé está.
CREATE TABLE IF NOT EXISTS public.assinatura_cobrancas (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  provedor       text NOT NULL,
  cobranca_id    text,           -- a cobrança avulsa, ou a primeira da assinatura
  assinatura_id  text,           -- a assinatura recorrente no gateway, quando há
  meses          integer NOT NULL CHECK (meses IN (1, 3, 6, 12)),
  forma          text NOT NULL CHECK (forma IN ('pix', 'cartao', 'debito')),
  recorrente     boolean NOT NULL DEFAULT false,
  valor          numeric(10,2) NOT NULL CHECK (valor > 0),
  situacao       text NOT NULL DEFAULT 'pendente' CHECK (situacao IN ('pendente', 'paga', 'cancelada')),
  url_pagamento  text,
  criado_por     uuid,
  criado_em      timestamptz NOT NULL DEFAULT now(),
  atualizado_em  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.assinatura_cobrancas ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS assinatura_cobrancas_tenant_idx ON public.assinatura_cobrancas (tenant_id, criado_em DESC);
CREATE UNIQUE INDEX IF NOT EXISTS assinatura_cobrancas_cobranca_uidx ON public.assinatura_cobrancas (provedor, cobranca_id) WHERE cobranca_id IS NOT NULL;

-- Pagamento já creditado: é o que impede o mesmo aviso do gateway, que
-- chega mais de uma vez, de dar os dias duas vezes.
CREATE TABLE IF NOT EXISTS public.assinatura_creditos (
  provedor      text NOT NULL,
  pagamento_id  text NOT NULL,
  tenant_id     uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  meses         integer NOT NULL CHECK (meses > 0),
  valor         numeric(10,2) NOT NULL CHECK (valor > 0),
  creditado_em  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provedor, pagamento_id)
);
ALTER TABLE public.assinatura_creditos ENABLE ROW LEVEL SECURITY;

-- ── Dar os dias de um pagamento confirmado ──────────────────────────
-- Soma `p_meses` meses a partir do vencimento atual, ou de hoje se já
-- venceu. Registra no histórico (assinaturas_pagamentos) uma linha por
-- mês, com o valor dividido em centavos e o resto no último mês; mês que
-- já tem pagamento registrado fica como está. Devolve false quando esse
-- pagamento já tinha sido creditado (aviso repetido), sem mexer em nada.
CREATE OR REPLACE FUNCTION public.creditar_assinatura(
  p_tenant_id    uuid,
  p_provedor     text,
  p_pagamento_id text,
  p_meses        integer,
  p_valor        numeric,
  p_metodo       text
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_assinatura public.assinaturas;
  v_base       date;
  v_novo       date;
  v_total      bigint;
  v_parte      bigint;
  v_i          integer;
BEGIN
  IF p_tenant_id IS NULL OR coalesce(btrim(p_pagamento_id), '') = '' OR coalesce(btrim(p_provedor), '') = '' THEN
    RAISE EXCEPTION 'Pagamento sem estabelecimento ou sem identificação.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_meses IS NULL OR p_meses NOT IN (1, 3, 6, 12) THEN
    RAISE EXCEPTION 'Período de assinatura inválido.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_valor IS NULL OR p_valor <= 0 THEN
    RAISE EXCEPTION 'O valor do pagamento tem de ser maior que zero.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_assinatura FROM public.assinaturas WHERE tenant_id = p_tenant_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assinatura não encontrada para o estabelecimento.' USING ERRCODE = 'no_data_found';
  END IF;

  INSERT INTO public.assinatura_creditos (provedor, pagamento_id, tenant_id, meses, valor)
  VALUES (p_provedor, p_pagamento_id, p_tenant_id, p_meses, p_valor)
  ON CONFLICT (provedor, pagamento_id) DO NOTHING;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  v_base := greatest(coalesce(v_assinatura.data_vencimento, current_date), current_date);
  v_novo := (v_base + make_interval(months => p_meses))::date;

  UPDATE public.assinaturas
     SET data_vencimento  = v_novo,
         status           = public.calcular_status_assinatura(v_novo, carencia_dias),
         ultima_renovacao = current_date
   WHERE tenant_id = p_tenant_id;

  v_total := round(p_valor * 100);
  v_parte := v_total / p_meses;
  FOR v_i IN 0 .. p_meses - 1 LOOP
    INSERT INTO public.assinaturas_pagamentos (tenant_id, competencia, valor, metodo, confirmado_por)
    VALUES (
      p_tenant_id,
      date_trunc('month', v_base + make_interval(months => v_i))::date,
      (CASE WHEN v_i = p_meses - 1 THEN v_total - v_parte * (p_meses - 1) ELSE v_parte END) / 100.0,
      left(coalesce(p_metodo, 'online'), 40),
      'assinatura-recarga'
    )
    ON CONFLICT (tenant_id, competencia) WHERE estornado_em IS NULL DO NOTHING;
  END LOOP;

  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.creditar_assinatura(uuid, text, text, integer, numeric, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.creditar_assinatura(uuid, text, text, integer, numeric, text) TO service_role;
