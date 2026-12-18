-- ══════════════════════════════════════════════════════════════════
-- 20270204 · Composição do item da venda (TD038, rodada 206)
--
-- O DEFEITO
-- Cancelar uma venda com combo de vários produtos ou com grupo de escolha
-- devolvia ao estoque só o produto principal, sem aviso. A baixa da venda é
-- feita pelo app com a composição do combo (os outros produtos do combo e as
-- escolhas), mas essa composição existia só no carrinho: `venda_itens`
-- guardava o produto de cada linha. A venda relida do banco chegava sem ela,
-- e a relida é quase sempre a que está na tela, porque o tempo real troca a
-- cópia local pela relida segundos depois de gravar. A devolução do
-- cancelamento e a lista de produtos a conferir saíam só com o principal.
--
-- A CORREÇÃO
-- 1. Coluna nova venda_itens.composicao (jsonb), com só o que a conta do
--    estoque usa: {"produtos": [{"id", "quantidade", "nome"}],
--    "escolhas": [{"produtoId", "qtd", "nome"}]}. Nula quando o item não tem
--    combo, e em toda venda gravada antes desta migration (não há de onde
--    recuperar a composição delas: no cancelamento, volta só o principal).
--    O CHECK aceita só objeto e até 16384 bytes no texto do jsonb; o app corta
--    em 8192 bytes do JSON dele, de modo que o que ele manda sempre cabe e a
--    venda nunca é recusada por causa da composição. A validação é em duas
--    etapas (NOT VALID e VALIDATE), no mesmo padrão da 20270118. Aqui não muda a
--    trava: o ADD COLUMN da mesma transação já segura a tabela até o fim, e a
--    coluna nasce toda nula, então o VALIDATE é rápido.
--
-- 2. registrar_venda_completa grava a composição de cada item. É a versão da
--    20270110 inteira, com a coluna a mais no INSERT de venda_itens; mesma
--    assinatura, SECURITY INVOKER, search_path, marca da venda em gravação
--    (que trava item e pagamento novo em venda fechada) e permissões.
--
-- ORDEM SEGURA
-- O app funciona antes e depois desta migration. Antes, a função da 20270110
-- ignora a chave "composicao" que o app manda: jsonb_to_recordset lê só as
-- colunas declaradas (provado no cenário 95). E a leitura do app, quando o
-- banco recusa a coluna nova (42703 ou PGRST204), relê com as colunas de antes.
--
-- SEGURANÇA
-- A coluna nova não abre nada: as regras de venda_itens são por linha (caixa,
-- gerente e admin do próprio estabelecimento, com a RESTRICTIVE de isolamento),
-- e a RESTRICTIVE venda_itens_sem_update (20270109) recusa qualquer UPDATE de
-- usuário comum, nesta coluna como nas outras: a composição gravada não muda.
-- Uma composição forjada pelo caixa não dá a ele nada que já não tenha: quem
-- devolve o estoque é o app, pela entrada_estoque, que o caixa já chama.
--
-- O DELIVERY NÃO GRAVA COMPOSIÇÃO
-- registrar_venda_delivery (20261210) também insere em venda_itens, a partir
-- de delivery_pedido_itens, e fica como está: a venda do delivery não baixa
-- estoque (nem o app nem o banco descontam o pedido entregue), então não há
-- composição a devolver.
--
-- Idempotente.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. A coluna ───────────────────────────────────────────────────
ALTER TABLE public.venda_itens ADD COLUMN IF NOT EXISTS composicao jsonb;

ALTER TABLE public.venda_itens DROP CONSTRAINT IF EXISTS venda_itens_composicao_valida;
ALTER TABLE public.venda_itens ADD CONSTRAINT venda_itens_composicao_valida CHECK (
  composicao IS NULL
  OR (jsonb_typeof(composicao) = 'object' AND octet_length(composicao::text) <= 16384)
) NOT VALID;
ALTER TABLE public.venda_itens VALIDATE CONSTRAINT venda_itens_composicao_valida;

COMMENT ON COLUMN public.venda_itens.composicao IS
  'Combo do item como a baixa de estoque o usou: {"produtos": [{"id", "quantidade", "nome"}], "escolhas": [{"produtoId", "qtd", "nome"}]}. Nula sem combo e nas vendas anteriores à 20270204. TD038.';

-- ── 2. A gravação da venda leva a composição ──────────────────────
-- Cópia da 20270110 com a coluna a mais (o guarda
-- src/lib/composicaoDoItemDaVendaSqlGuard.test.js confere que nada mais mudou).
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
  INSERT INTO public.venda_itens
    (venda_id, product_id, nome, preco, qtd, cancelado, motivo_cancelamento, cancelado_por, composicao)
  SELECT v_id, x.product_id, coalesce(x.nome, ''), x.preco, coalesce(x.qtd, 1),
         coalesce(x.cancelado, false), x.motivo_cancelamento, x.cancelado_por, x.composicao
    FROM jsonb_to_recordset(coalesce(p_itens, '[]'::jsonb)) AS x(
      product_id bigint, nome text, preco numeric, qtd numeric,
      cancelado boolean, motivo_cancelamento text, cancelado_por text, composicao jsonb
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
SELECT public.vigia_aceitar('20270204_composicao_do_item_da_venda');
