-- ══════════════════════════════════════════════════════════════════
-- 20270106 · Uma nota AUTORIZADA por venda (ajuste da 20270105)
--
-- A 20270105 criou o índice único (tenant_id, venda_id) para status
-- 'pendente' e 'autorizada'. Mas a emitir-nfce grava uma linha 'pendente' sem
-- XML quando reserva o número e a SEFAZ falha ("reserva com falha"), e a
-- tentativa seguinte da mesma venda, com outra chave, precisa conseguir gravar.
-- O que não pode existir é duas notas VÁLIDAS para a mesma venda: o índice
-- passa a valer só para 'autorizada'.
--
-- Idempotente.
-- ══════════════════════════════════════════════════════════════════

DROP INDEX IF EXISTS public.nfce_emitidas_venda_unica;

CREATE UNIQUE INDEX IF NOT EXISTS nfce_emitidas_venda_autorizada_unica
  ON public.nfce_emitidas (tenant_id, venda_id)
  WHERE status = 'autorizada';
