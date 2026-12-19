-- ══════════════════════════════════════════════════════════════════
-- 20270217 · A venda guarda quem autorizou cada item cancelado (TD041, rodada 215)
--
-- O DEFEITO
-- Desde a 20270209 (rodada 207), o item de comanda cancelado com a senha do
-- gerente guarda o motivo, quem cancelou e quem autorizou (o dono da senha,
-- descoberto pelo banco). Quando a conta fecha, a venda leva o item cancelado
-- com o motivo e quem cancelou, mas não quem autorizou: venda_itens não tinha a
-- coluna. O nome do gerente ficava só no arquivo da comanda
-- (comandas_arquivadas), e o relatório de cancelamentos e o Saldo do dia, que
-- leem a venda, não diziam quem autorizou o item da conta já fechada.
--
-- A CORREÇÃO
-- 1. Coluna nova venda_itens.cancelamento_autorizado_por (text), nula por
--    padrão: na venda gravada antes desta migration, no item ativo e no item
--    cancelado pelo caminho de antes da rodada 207 (sem senha no banco).
--
-- 2. registrar_venda_completa grava o nome que o app manda em cada item
--    cancelado (o autorizadoPor que a cancelar_itens_comanda pôs no item). É a
--    versão da 20270206 inteira, com três mudanças e nada mais:
--      a. a coluna nova na lista do INSERT de venda_itens;
--      b. o valor dela, só quando o item é cancelado
--         (CASE WHEN x.cancelado IS TRUE ... END): no item ativo o banco grava
--         nulo, mesmo que o pedido traga um nome;
--      c. a chave nova entre as colunas que o jsonb_to_recordset lê.
--    Mesma assinatura, mesmo retorno ('gravada' ou 'ja_existia'), SECURITY
--    INVOKER, search_path, a marca da venda em gravação e as permissões. A
--    venda reenviada (fila sem internet, clique duplo) continua voltando
--    'ja_existia' sem tocar em nada, então o nome gravado não muda.
--
-- AS TRAVAS
-- As travas que listam as colunas do cancelamento são as de `vendas`
-- (venda_so_cancelamento e venda_nasce_sem_cancelamento, 20270209), e já têm
-- vendas.cancelamento_autorizado_por. As de venda_itens valem para a linha
-- inteira, sem lista de colunas, e protegem a coluna nova sem mudança:
--   - a regra RESTRICTIVE venda_itens_sem_update (20270109) recusa todo UPDATE
--     de usuário comum;
--   - o gatilho filha_so_na_gravacao (20270110) recusa item novo, e o upsert,
--     em venda que não está sendo gravada agora;
--   - a regra RESTRICTIVE venda_itens_sem_delete (20261217) recusa todo
--     DELETE de usuário comum. A regra permissiva venda_itens_all_caixa_up
--     (20260722) é FOR ALL e deixaria o caixa, o gerente e a admin apagarem o
--     item; é a RESTRICTIVE, somada a ela, que recusa (ajuste da revisão da
--     rodada 215: o cabeçalho dizia que o DELETE não tinha regra).
-- Fora da gravação da venda, ninguém do app escreve nem troca quem autorizou.
-- Dentro dela, o nome é o que o app manda, como o motivo e quem cancelou
-- sempre foram (a venda não guarda o id da comanda, então o banco não tem com
-- o que conferir; o registro conferido é o do arquivo da comanda).
--
-- ORDEM SEGURA
-- O app funciona antes e depois desta migration. Antes, a função da 20270206
-- ignora a chave "cancelamento_autorizado_por" que o app manda
-- (jsonb_to_recordset lê só as colunas declaradas, provado no cenário 108), e a
-- leitura do app, quando o banco recusa a coluna nova (42703 ou PGRST204),
-- relê com as colunas de antes. O app de antes, depois desta migration, não
-- manda a chave, e o item fica com a coluna nula.
--
-- O DELIVERY NÃO MUDA
-- registrar_venda_delivery (20270212) também insere em venda_itens, com a
-- lista de colunas dela, e fica como está: o pedido do delivery não tem
-- cancelamento de item com senha, e a coluna nova fica nula.
--
-- Nenhuma regra nem permissão de tabela nova. Idempotente: ADD COLUMN IF NOT
-- EXISTS e CREATE OR REPLACE. RODAR MANUALMENTE no SQL Editor (antes ou depois
-- do deploy do app, os dois caminhos funcionam).
-- ══════════════════════════════════════════════════════════════════

-- ── 1. A coluna ───────────────────────────────────────────────────
ALTER TABLE public.venda_itens ADD COLUMN IF NOT EXISTS cancelamento_autorizado_por text;

COMMENT ON COLUMN public.venda_itens.cancelamento_autorizado_por IS
  'O gerente ou admin dono da senha que autorizou o cancelamento do item, como a cancelar_itens_comanda gravou no item da comanda. Só no item cancelado; nula no item ativo e nas vendas anteriores à 20270217. TD041.';

-- ── 2. A gravação da venda leva quem autorizou ────────────────────
-- Cópia da 20270206 com a coluna a mais (o guarda
-- src/lib/vendaItensCancelamentoAutorizadoPorSqlGuard.test.js confere que nada
-- mais mudou).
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

  -- TD038: a composição do item vai junto (nula sem combo).
  -- TD041: quem autorizou vai junto, só no item cancelado.
  INSERT INTO public.venda_itens
    (venda_id, product_id, nome, preco, qtd, cancelado, motivo_cancelamento, cancelado_por, composicao, cancelamento_autorizado_por)
  SELECT v_id, x.product_id, coalesce(x.nome, ''), x.preco, coalesce(x.qtd, 1),
         coalesce(x.cancelado, false), x.motivo_cancelamento, x.cancelado_por, x.composicao,
         CASE WHEN x.cancelado IS TRUE THEN x.cancelamento_autorizado_por END
    FROM jsonb_to_recordset(coalesce(p_itens, '[]'::jsonb)) AS x(
      product_id bigint, nome text, preco numeric, qtd numeric,
      cancelado boolean, motivo_cancelamento text, cancelado_por text, composicao jsonb, cancelamento_autorizado_por text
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

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270217_venda_itens_cancelamento_autorizado_por');
