-- ══════════════════════════════════════════════════════════════════
-- 20270122 · Regras de acesso que nunca chegaram à produção
--
-- A comparação da produção com o repositório de 2026-12-16 (só leitura,
-- antes de ligar o vigia do banco, 20270121) achou duas regras de acesso
-- que estão no repositório e não em produção. As duas vieram de
-- migrations marcadas "rodar manualmente no SQL Editor" e ficaram para
-- trás; o resto dessas migrations está em produção.
--
--   1. fiscal_config_select (20260922): em produção continua a regra de
--      20260731, que deixa QUALQUER conta do estabelecimento, inclusive o
--      garçom, ler a identidade fiscal (CNPJ, inscrições, razão social,
--      endereço do emitente, regime, série, ambiente e csc_id). A regra
--      certa limita a caixa, gerente e admin, que são quem emite e quem
--      consulta. O certificado e o valor do CSC continuam no Vault.
--   2. config_write_caixa_sessao (20260920, parte 2): em produção o caixa
--      não grava `ponte_endereco`. Quando o IP do computador do caixa
--      muda, o endereço fica congelado e o celular do garçom perde a Ponte.
--
-- As duas regras são copiadas sem mudança das migrations de origem.
--
-- Fica de fora por decisão do dono (decisão 050, um plano só por
-- enquanto): as nove regras de plano de 20260717 (estoque, lancamentos e
-- clientes por módulo), que também não estão em produção.
--
-- Aplicada em produção em 2026-12-16, depois da 20270121.
--
-- Idempotente.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. Configuração fiscal: leitura por papel (igual a 20260922) ────
DROP POLICY IF EXISTS "fiscal_config_select" ON public.tenant_fiscal_config;
CREATE POLICY "fiscal_config_select" ON public.tenant_fiscal_config
  FOR SELECT
  USING (
    (
      (auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin')
      AND tenant_id = public.tenant_atual_id()
    )
    OR public.is_super_admin()
  );

-- ── 2. Caixa grava o endereço da Ponte (igual a 20260920) ───────────
DROP POLICY IF EXISTS "config_write_caixa_sessao" ON public.config;
CREATE POLICY "config_write_caixa_sessao" ON public.config FOR ALL
  USING  (
    (auth.jwt() -> 'app_metadata' ->> 'gastro_role') = 'caixa'
    AND key IN ('fundo_atual', 'caixa_aberto', 'sessao_aberta_em', 'ponte_endereco')
  )
  WITH CHECK (
    (auth.jwt() -> 'app_metadata' ->> 'gastro_role') = 'caixa'
    AND key IN ('fundo_atual', 'caixa_aberto', 'sessao_aberta_em', 'ponte_endereco')
  );

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270122_regras_que_nao_chegaram');
