-- ══════════════════════════════════════════════════════════════════
-- 20270115 · Boleto liberado na recarga da assinatura
--            (pedido do dono, 2026-12-12)
--
-- O cadastro já aceitava boleto e a recarga em Minha assinatura não (M-10 da
-- revisão de 2026-12). A cobrança da recarga passa a aceitar 'boleto'. O
-- boleto nunca é recorrente: a renovação automática continua só no cartão.
--
-- Idempotente.
-- ══════════════════════════════════════════════════════════════════

ALTER TABLE public.assinatura_cobrancas DROP CONSTRAINT IF EXISTS assinatura_cobrancas_forma_check;
ALTER TABLE public.assinatura_cobrancas
  ADD CONSTRAINT assinatura_cobrancas_forma_check CHECK (forma IN ('pix', 'cartao', 'debito', 'boleto'));
