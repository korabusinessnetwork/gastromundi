-- ══════════════════════════════════════════════════════════════════
-- 20270119 · Trava de emissão de NFC-e por venda
--            (Onda 4, rodada 4.4 da revisão de 2026-12, S-04)
--
-- Dois pedidos de nota da mesma venda ao mesmo tempo (duplo clique, fila
-- sem internet e caixa juntos) passavam os dois pela SEFAZ antes de o banco
-- recusar a segunda linha autorizada: duas notas para uma venda. A função
-- emitir-nfce passa a pegar esta trava antes de numerar e solta no fim.
-- Trava com mais de 2 minutos é de um pedido que morreu e pode ser tomada.
--
-- Isolada por estabelecimento (RESTRICTIVE), mexida só por quem emite
-- (caixa, gerente, admin). Idempotente.
-- ══════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.nfce_emissao_trava (
  tenant_id uuid NOT NULL DEFAULT public.tenant_atual_id(),
  venda_id  uuid NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, venda_id)
);

ALTER TABLE public.nfce_emissao_trava ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS nfce_emissao_trava_tenant_isolation ON public.nfce_emissao_trava;
CREATE POLICY nfce_emissao_trava_tenant_isolation ON public.nfce_emissao_trava AS RESTRICTIVE FOR ALL
  USING (tenant_id = public.tenant_atual_id())
  WITH CHECK (tenant_id = public.tenant_atual_id());

DROP POLICY IF EXISTS nfce_emissao_trava_quem_emite ON public.nfce_emissao_trava;
CREATE POLICY nfce_emissao_trava_quem_emite ON public.nfce_emissao_trava FOR ALL
  USING (COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') IN ('caixa', 'gerente', 'admin'))
  WITH CHECK (COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') IN ('caixa', 'gerente', 'admin'));

REVOKE ALL ON public.nfce_emissao_trava FROM anon;
GRANT SELECT, INSERT, DELETE ON public.nfce_emissao_trava TO authenticated;
