-- ══════════════════════════════════════════════════════════════════
-- excluir_unidade_medida: limpa só o campo do tipo da unidade (TD022)
--
-- O DEFEITO
-- A função de 20261125 procurava a unidade nos produtos só pela
-- abreviação, nos três campos. A mesma abreviação pode existir em mais de
-- um tipo ("un" de estoque e "un" de compra), então excluir a unidade de
-- compra "un" também apagava a unidade de estoque "un" de todos os
-- produtos que a usavam.
--
-- A CORREÇÃO (decisão do dono, 2026-12-16)
-- Cada tipo limpa só o próprio campo do produto:
--   estoque  ->  products.unidade_estoque
--   consumo  ->  products.unidade_consumo
--   compra   ->  a entrada da lista products.unidades_compra
-- A contagem "N produtos ficarão sem essa unidade" das telas segue a mesma
-- regra (contarProdutosComUnidade).
--
-- Fica igual à versão anterior: a assinatura, SECURITY INVOKER (cada passo
-- roda com as policies de quem chama, e a RESTRICTIVE de tenant de products
-- recorta todos os UPDATE), o search_path, a transação única com o DELETE
-- conferido por último, as duas recusas com as mesmas frases e SQLSTATE, e
-- as permissões (anon não executa, authenticated executa).
--
-- Recusas:
--   P0002  a unidade não existe mais (ou é de outro estabelecimento)
--   42501  o usuário não pode excluir unidades (o DELETE não apagou nada)
--
-- Idempotente: CREATE OR REPLACE. RODAR MANUALMENTE no SQL Editor.
-- ══════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.excluir_unidade_medida(p_unidade_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_abbr    text;
  v_tipo    text;
  v_apagada uuid;
BEGIN
  SELECT u.abreviacao, u.tipo INTO v_abbr, v_tipo FROM public.unidades_medida u WHERE u.id = p_unidade_id;
  IF v_abbr IS NULL THEN
    RAISE EXCEPTION 'Esta unidade não existe mais. Recarregue a lista.' USING ERRCODE = 'P0002';
  END IF;

  IF v_tipo = 'estoque' THEN
    UPDATE public.products SET unidade_estoque = '' WHERE unidade_estoque = v_abbr;
  ELSIF v_tipo = 'consumo' THEN
    UPDATE public.products SET unidade_consumo = NULL WHERE unidade_consumo = v_abbr;
  ELSIF v_tipo = 'compra' THEN
    UPDATE public.products p
       SET unidades_compra = (
             SELECT COALESCE(jsonb_agg(c), '[]'::jsonb)
               FROM jsonb_array_elements(p.unidades_compra) AS c
              WHERE c->>'unidade' IS DISTINCT FROM v_abbr
           )
     WHERE p.unidades_compra @> jsonb_build_array(jsonb_build_object('unidade', v_abbr));
  END IF;

  -- O DELETE por último, e conferido: zero linhas aqui é a RLS recusando
  -- em silêncio, e o RAISE desfaz o UPDATE acima.
  DELETE FROM public.unidades_medida WHERE id = p_unidade_id RETURNING id INTO v_apagada;
  IF v_apagada IS NULL THEN
    RAISE EXCEPTION 'Seu usuário não pode excluir unidades de medida. Peça ao administrador.' USING ERRCODE = '42501';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.excluir_unidade_medida(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.excluir_unidade_medida(uuid) TO authenticated;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270129_excluir_unidade_por_tipo');
