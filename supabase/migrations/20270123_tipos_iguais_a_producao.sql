-- ══════════════════════════════════════════════════════════════════
-- 20270123 · Tipos de coluna iguais aos da produção (Onda 6, 3.5 do plano
-- do que faltou da revisão de 2026-12)
--
-- A comparação da produção com o repositório (2026-12-16) achou colunas
-- com precisão diferente. Em produção, products.fator_consumo_estoque e as
-- alíquotas de itens_fiscal nasceram com duas casas, fora das migrations, e
-- a 20261203 alargou para quatro. Num banco montado do repositório elas
-- nascem com precisão livre e a 20261203 pula, de propósito (ela só mexe em
-- coluna com menos de quatro casas).
--
-- Aqui o tipo final passa a ser escrito: numeric(10,4) no fator e
-- numeric(7,4) nas alíquotas e na redução de base. Só muda a coluna que
-- estiver diferente. Em produção não muda nada; num banco novo, deixa o
-- tipo igual ao da produção. Idempotente.
-- ══════════════════════════════════════════════════════════════════

DO $tipos$
DECLARE
  v record;
BEGIN
  FOR v IN
    SELECT c.table_name, c.column_name,
           CASE WHEN c.table_name = 'products' THEN 'numeric(10,4)' ELSE 'numeric(7,4)' END AS alvo
      FROM information_schema.columns c
     WHERE c.table_schema = 'public'
       AND c.data_type = 'numeric'
       AND (
         (c.table_name = 'products' AND c.column_name = 'fator_consumo_estoque'
           AND (c.numeric_precision IS DISTINCT FROM 10 OR c.numeric_scale IS DISTINCT FROM 4))
         OR
         (c.table_name = 'itens_fiscal'
           AND (c.column_name LIKE 'aliquota%' OR c.column_name = 'reducao_base_icms')
           AND (c.numeric_precision IS DISTINCT FROM 7 OR c.numeric_scale IS DISTINCT FROM 4))
       )
  LOOP
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN %I TYPE %s', v.table_name, v.column_name, v.alvo);
  END LOOP;
END $tipos$;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270123_tipos_iguais_a_producao');
