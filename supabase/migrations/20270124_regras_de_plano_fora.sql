-- ══════════════════════════════════════════════════════════════════
-- 20270124 · Regras de plano por módulo fora, como em produção (decisão 050)
--
-- As nove regras RESTRICTIVE de 20260717 (escrita em estoque, lancamentos e
-- clientes só com o módulo no plano) não existem em produção, e o dono
-- decidiu em 2026-12-16 que fica um plano só por enquanto (decisão 050).
-- Com elas no repositório, um banco montado das migrations saía diferente
-- da produção, que é o que o vigia do banco (X-16) existe para evitar.
--
-- Em produção não muda nada (DROP IF EXISTS). Quando houver mais de um
-- plano à venda: reaplicar a parte "Camada 2" de 20260717 numa migration
-- nova, junto com o cadastro de módulos de cada plano.
-- ══════════════════════════════════════════════════════════════════

DROP POLICY IF EXISTS "estoque_modulo_insert" ON public.estoque;
DROP POLICY IF EXISTS "estoque_modulo_update" ON public.estoque;
DROP POLICY IF EXISTS "estoque_modulo_delete" ON public.estoque;
DROP POLICY IF EXISTS "lancamentos_modulo_insert" ON public.lancamentos;
DROP POLICY IF EXISTS "lancamentos_modulo_update" ON public.lancamentos;
DROP POLICY IF EXISTS "lancamentos_modulo_delete" ON public.lancamentos;
DROP POLICY IF EXISTS "clientes_modulo_insert" ON public.clientes;
DROP POLICY IF EXISTS "clientes_modulo_update" ON public.clientes;
DROP POLICY IF EXISTS "clientes_modulo_delete" ON public.clientes;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270124_regras_de_plano_fora');
