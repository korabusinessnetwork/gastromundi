-- ══════════════════════════════════════════════════════════════════
-- 20270108 · Uma cobrança pendente por estabelecimento (Onda 1, rodada 1.1)
--
-- S-05 da revisão de 2026-12: dois cliques em "pagar" na Minha assinatura
-- viam "sem pendente" ao mesmo tempo e criavam duas cobranças no gateway, e o
-- cliente podia pagar as duas. A linha da cobrança já é gravada antes de
-- chamar o gateway; com este índice, a segunda gravação é recusada e a tela
-- recebe a cobrança que já existe.
--
-- Idempotente.
-- ══════════════════════════════════════════════════════════════════

CREATE UNIQUE INDEX IF NOT EXISTS assinatura_cobrancas_uma_pendente
  ON public.assinatura_cobrancas (tenant_id)
  WHERE situacao = 'pendente';
