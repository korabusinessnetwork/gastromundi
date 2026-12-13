-- ══════════════════════════════════════════════════════════════════
-- 20270118 · Banco mais fechado (Onda 4, rodada 4.3 da revisão de 2026-12)
--
-- B-15 / X-13: assinatura_ativa(uuid) e tenant_tem_modulo(uuid, text)
--   respondiam sobre qualquer estabelecimento para quem chamasse. Só são
--   usadas por dentro de outras funções do dono (assinatura_atual_ativa,
--   tenant_atual_tem_modulo, delivery_tenant_por_slug), então ninguém de
--   fora precisa chamá-las direto.
-- B-16: dinheiro e quantidade de venda não aceitam negativo (dados de
--   produção conferidos em 2026-12-13: nenhuma linha viola).
-- B-18: a chave de acesso da nota de entrada era única no sistema inteiro;
--   passa a ser única por estabelecimento.
-- B-19: índice repetido em users.auth_id sai; entram os índices das chaves
--   de produto em estoque_entradas e notas_fiscais_itens.
-- X-08: a tabela antiga `sales` não aceita mais alteração (já não aceitava
--   apagar). O app não lê nem grava nela.
-- X-10: users.auth_id só muda pelo servidor (service role). Pelo app,
--   trocar o auth_id de um funcionário entregaria a conta dele a outro login.
-- X-11: contingência fiscal e próximo número da NFC-e passam a exigir caixa,
--   gerente ou admin. A contingência também deixa de ser chamável sem login.
-- X-17: conta sem cadastro ativo fica sem papel no token (antes virava
--   garçom); fotos do delivery só gerente e admin enviam, trocam e apagam.
-- X-14: teto geral de 20 pedidos por minuto por estabelecimento na vitrine.
-- I-22: tempo máximo de consulta: 15 s para quem está logado, 5 s sem login.
--
-- Funções vieram de produção (pg_get_functiondef) e só mudam no que está
-- descrito. Idempotente.
-- ══════════════════════════════════════════════════════════════════

-- ── B-15 / X-13 ─────────────────────────────────────────────────────
REVOKE EXECUTE ON FUNCTION public.assinatura_ativa(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.tenant_tem_modulo(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assinatura_ativa(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.tenant_tem_modulo(uuid, text) TO service_role;

-- ── B-16 ────────────────────────────────────────────────────────────
ALTER TABLE public.vendas DROP CONSTRAINT IF EXISTS vendas_total_nao_negativo;
ALTER TABLE public.vendas ADD CONSTRAINT vendas_total_nao_negativo CHECK (total >= 0) NOT VALID;
ALTER TABLE public.vendas VALIDATE CONSTRAINT vendas_total_nao_negativo;
ALTER TABLE public.venda_pagamentos DROP CONSTRAINT IF EXISTS venda_pagamentos_valor_nao_negativo;
ALTER TABLE public.venda_pagamentos ADD CONSTRAINT venda_pagamentos_valor_nao_negativo CHECK (valor >= 0) NOT VALID;
ALTER TABLE public.venda_pagamentos VALIDATE CONSTRAINT venda_pagamentos_valor_nao_negativo;
ALTER TABLE public.venda_itens DROP CONSTRAINT IF EXISTS venda_itens_qtd_positiva;
ALTER TABLE public.venda_itens ADD CONSTRAINT venda_itens_qtd_positiva CHECK (qtd > 0) NOT VALID;
ALTER TABLE public.venda_itens VALIDATE CONSTRAINT venda_itens_qtd_positiva;
ALTER TABLE public.venda_itens DROP CONSTRAINT IF EXISTS venda_itens_preco_nao_negativo;
ALTER TABLE public.venda_itens ADD CONSTRAINT venda_itens_preco_nao_negativo CHECK (preco >= 0) NOT VALID;
ALTER TABLE public.venda_itens VALIDATE CONSTRAINT venda_itens_preco_nao_negativo;

-- ── B-18 ────────────────────────────────────────────────────────────
ALTER TABLE public.notas_fiscais DROP CONSTRAINT IF EXISTS notas_fiscais_chave_acesso_key;
ALTER TABLE public.notas_fiscais DROP CONSTRAINT IF EXISTS notas_fiscais_tenant_chave_key;
ALTER TABLE public.notas_fiscais ADD CONSTRAINT notas_fiscais_tenant_chave_key UNIQUE (tenant_id, chave_acesso);

-- ── B-19 ────────────────────────────────────────────────────────────
DROP INDEX IF EXISTS public.idx_users_auth_id;
CREATE INDEX IF NOT EXISTS estoque_entradas_product_id_idx ON public.estoque_entradas (product_id);
CREATE INDEX IF NOT EXISTS notas_fiscais_itens_product_id_idx ON public.notas_fiscais_itens (product_id);

-- ── X-08 ────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS sales_sem_update ON public.sales;
CREATE POLICY sales_sem_update ON public.sales AS RESTRICTIVE FOR UPDATE USING (false);

-- ── X-10 ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.users_auth_id_so_servidor()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.auth_id IS DISTINCT FROM OLD.auth_id
     AND coalesce(auth.role(), '') IN ('authenticated', 'anon') THEN
    RAISE EXCEPTION 'A conta de acesso de um funcionário só muda pelo cadastro de senha.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.users_auth_id_so_servidor() FROM PUBLIC, anon;
DROP TRIGGER IF EXISTS users_auth_id_so_servidor ON public.users;
CREATE TRIGGER users_auth_id_so_servidor BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.users_auth_id_so_servidor();

-- ── X-11 ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.set_contingencia_fiscal(p_ativa boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') NOT IN ('caixa', 'gerente', 'admin') THEN
    RAISE EXCEPTION 'Sem permissão para mudar a contingência fiscal.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE public.tenant_fiscal_config
     SET contingencia_ativa = p_ativa,
         contingencia_desde = CASE WHEN p_ativa THEN now() ELSE NULL END,
         updated_at         = now()
   WHERE tenant_id = public.tenant_atual_id();
END;
$$;
REVOKE ALL ON FUNCTION public.set_contingencia_fiscal(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_contingencia_fiscal(boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.proximo_numero_nfce(p_tenant_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
DECLARE
  v_numero integer;
BEGIN
  IF (p_tenant_id = public.tenant_atual_id()) IS NOT TRUE
     AND public.is_super_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Sem permissão para numerar NFC-e deste estabelecimento.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- X-11: numerar nota é de quem emite (caixa, gerente, admin) ou da plataforma.
  IF public.is_super_admin() IS NOT TRUE
     AND COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') NOT IN ('caixa', 'gerente', 'admin') THEN
    RAISE EXCEPTION 'Sem permissão para numerar NFC-e.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  UPDATE public.tenant_fiscal_config
     SET proximo_numero = proximo_numero + 1,
         updated_at     = now()
   WHERE tenant_id = p_tenant_id
  RETURNING proximo_numero - 1 INTO v_numero;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Estabelecimento sem configuração fiscal: %', p_tenant_id
      USING ERRCODE = 'no_data_found';
  END IF;

  RETURN v_numero;
END;
$$;
REVOKE ALL ON FUNCTION public.proximo_numero_nfce(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.proximo_numero_nfce(uuid) TO authenticated, service_role;

-- ── X-17 ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.custom_access_token_hook(event jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'extensions'
AS $$
DECLARE
  claims         jsonb;
  user_role      text;
  user_tenant_id uuid;
BEGIN
  -- Só cadastro ativo entrega papel e estabelecimento. Desativado cai no
  -- mesmo caminho de conta sem cadastro: estabelecimento nulo, e a RLS não
  -- mostra nada. Vale na próxima renovação do token (até 1 hora).
  SELECT role, tenant_id
    INTO user_role, user_tenant_id
  FROM public.users
  WHERE auth_id = (event ->> 'user_id')::uuid
    AND active = true
  LIMIT 1;

  claims := event -> 'claims';

  claims := jsonb_set(
    claims,
    '{app_metadata, gastro_role}',
    -- X-17: conta sem cadastro ativo fica sem papel (antes virava garçom).
    COALESCE(to_jsonb(user_role), 'null'::jsonb)
  );

  claims := jsonb_set(
    claims,
    '{app_metadata, tenant_id}',
    COALESCE(to_jsonb(user_tenant_id::text), 'null'::jsonb)
  );

  RETURN jsonb_set(event, '{claims}', claims);
END;
$$;
REVOKE ALL ON FUNCTION public.custom_access_token_hook(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.custom_access_token_hook(jsonb) TO supabase_auth_admin, service_role;

DROP POLICY IF EXISTS delivery_fotos_insert ON storage.objects;
CREATE POLICY delivery_fotos_insert ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'delivery-fotos'
    AND (storage.foldername(name))[1] = (public.tenant_do_usuario_atual())::text
    AND COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') IN ('gerente', 'admin'));
DROP POLICY IF EXISTS delivery_fotos_update ON storage.objects;
CREATE POLICY delivery_fotos_update ON storage.objects FOR UPDATE
  USING (bucket_id = 'delivery-fotos'
    AND (storage.foldername(name))[1] = (public.tenant_do_usuario_atual())::text
    AND COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') IN ('gerente', 'admin'))
  WITH CHECK (bucket_id = 'delivery-fotos'
    AND (storage.foldername(name))[1] = (public.tenant_do_usuario_atual())::text
    AND COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') IN ('gerente', 'admin'));
DROP POLICY IF EXISTS delivery_fotos_delete ON storage.objects;
CREATE POLICY delivery_fotos_delete ON storage.objects FOR DELETE
  USING (bucket_id = 'delivery-fotos'
    AND (storage.foldername(name))[1] = (public.tenant_do_usuario_atual())::text
    AND COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') IN ('gerente', 'admin'));

-- ── X-14 ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.delivery_rate_limit_check()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
DECLARE
  v_tel   text := NULLIF(regexp_replace(COALESCE(NEW.cliente_telefone, ''), '\D', '', 'g'), '');
  v_count integer;
BEGIN
  -- ── X-14: teto geral do estabelecimento, 20 pedidos por minuto ────
  -- Trocar de telefone a cada pedido passava pelos dois freios abaixo.
  SELECT count(*) INTO v_count
  FROM public.delivery_pedidos
  WHERE tenant_id = NEW.tenant_id
    AND created_at > now() - interval '1 minute';

  IF v_count >= 20 THEN
    RAISE EXCEPTION 'Muitos pedidos ao mesmo tempo neste estabelecimento. Aguarde um minuto e tente de novo.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- ── Sem telefone: teto do balde anônimo do estabelecimento ────────
  -- Não dá para separar um cliente do outro aqui, então o limite é do
  -- conjunto. Era exatamente por este caminho que o freio passava
  -- batido: antes, `v_tel IS NULL` devolvia NEW sem contar nada.
  IF v_tel IS NULL THEN
    SELECT count(*) INTO v_count
    FROM public.delivery_pedidos
    WHERE tenant_id = NEW.tenant_id
      AND created_at > now() - interval '2 minutes'
      AND NULLIF(regexp_replace(COALESCE(cliente_telefone, ''), '\D', '', 'g'), '') IS NULL;

    IF v_count >= 5 THEN
      RAISE EXCEPTION 'Muitos pedidos sem telefone neste momento. Informe seu telefone para concluir o pedido agora.'
        USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
  END IF;

  -- ── Com telefone: 3 do mesmo número em 2 minutos ──────────────────
  -- Compara DÍGITOS dos dois lados. Antes o lado esquerdo era a coluna
  -- crua, então bastava mudar a máscara para ganhar um contador novo.
  SELECT count(*) INTO v_count
  FROM public.delivery_pedidos
  WHERE tenant_id = NEW.tenant_id
    AND created_at > now() - interval '2 minutes'
    AND regexp_replace(COALESCE(cliente_telefone, ''), '\D', '', 'g') = v_tel;

  IF v_count >= 3 THEN
    RAISE EXCEPTION 'Muitos pedidos em sequência. Aguarde um instante e tente de novo.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

-- ── I-22 ────────────────────────────────────────────────────────────
ALTER ROLE authenticated SET statement_timeout = '15s';
ALTER ROLE anon SET statement_timeout = '5s';
