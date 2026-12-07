-- ══════════════════════════════════════════════════════════════════
-- 20270105 · Trancar o banco (Onda 0, rodada 0.1 da revisão de 2026-12)
--
-- Achados confirmados em produção em 2026-12-07
-- (docs/09_BACKLOG/revisao_2026-12/RELATORIO.md):
--
--   B-01 comandas_arquivadas lida por qualquer logado de qualquer
--        estabelecimento: ganha a RESTRICTIVE de isolamento.
--   B-02 registrar_tentativa_login (só existia em produção, executável por
--        anon) respondia se a senha de qualquer e-mail estava certa: apagada.
--   B-03 verificar_senha_admin em produção perdeu o contador de tentativas
--        da 20260802: a versão com contador volta.
--   B-05 login_tentativas em produção tem a coluna "email", e as funções da
--        20260927 procuram "chave": a coluna é renomeada (linhas descartáveis).
--   B-06 o endereço "pautas" dava acesso às pautas internas da Kora: fica
--        reservado, e eh_socio_pautas passa a exigir conta sem estabelecimento.
--   B-07 proximo_numero_nfce com IF NOT (... OR ...) deixava passar conta sem
--        estabelecimento: guarda IS NOT TRUE.
--   X-04 funcionário desativado continuava com o estabelecimento no token: o
--        hook deixa de entregar papel e estabelecimento para quem não está ativo.
--   B-13 qualquer papel gravava em nfce_emitidas: só caixa, gerente e admin,
--        com a RESTRICTIVE de isolamento.
--   B-09 nada impedia duas NFC-e para a mesma venda: índices únicos.
--
-- Idempotente: pode rodar mais de uma vez.
-- ══════════════════════════════════════════════════════════════════

-- ── B-01 comandas_arquivadas: isolamento por estabelecimento ────────
DO $pol$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'comandas_arquivadas'
       AND policyname = 'comandas_arquivadas_tenant_isolation'
  ) THEN
    CREATE POLICY "comandas_arquivadas_tenant_isolation"
      ON public.comandas_arquivadas AS RESTRICTIVE FOR ALL
      USING (tenant_id = public.tenant_atual_id())
      WITH CHECK (tenant_id = public.tenant_atual_id());
  END IF;
END;
$pol$;

-- ── B-02 função pública que testava senha: fora ─────────────────────
DROP FUNCTION IF EXISTS public.registrar_tentativa_login(text, text);

-- ── B-05 login_tentativas: a coluna que as funções procuram ─────────
DO $col$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'login_tentativas'
       AND column_name = 'email'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'login_tentativas'
       AND column_name = 'chave'
  ) THEN
    DELETE FROM public.login_tentativas;
    ALTER TABLE public.login_tentativas RENAME COLUMN email TO chave;
  END IF;
END;
$col$;

-- ── B-03 senha de gerente com limite de tentativas (versão da 20260802) ──
CREATE TABLE IF NOT EXISTS public.senha_admin_tentativas (
  auth_id       uuid        PRIMARY KEY,
  falhas        integer     NOT NULL DEFAULT 0,
  janela_inicio timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.senha_admin_tentativas ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.verificar_senha_admin(
  p_password text,
  p_username text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_ok      boolean := false;
  v_caller  uuid    := auth.uid();
  v_falhas  integer := 0;
  v_inicio  timestamptz;
BEGIN
  IF v_caller IS NULL THEN
    RETURN false;
  END IF;

  IF p_password IS NULL OR length(trim(p_password)) = 0 THEN
    RETURN false;
  END IF;

  -- 5 falhas por janela de 1 minuto por usuário; sucesso zera.
  SELECT falhas, janela_inicio INTO v_falhas, v_inicio
  FROM public.senha_admin_tentativas
  WHERE auth_id = v_caller
  FOR UPDATE;

  IF FOUND AND v_inicio > now() - interval '1 minute' AND v_falhas >= 5 THEN
    RAISE EXCEPTION 'Muitas tentativas de senha. Aguarde um minuto e tente novamente.';
  END IF;

  IF p_username IS NOT NULL THEN
    SELECT (au.encrypted_password = crypt(p_password, au.encrypted_password))
    INTO v_ok
    FROM public.users pu
    JOIN auth.users au ON au.id = pu.auth_id
    WHERE pu.username  = lower(trim(p_username))
      AND pu.active    = true
      AND pu.role     IN ('admin', 'gerente')
      AND pu.tenant_id = public.tenant_atual_id()
    LIMIT 1;
  ELSE
    SELECT true INTO v_ok
    FROM public.users pu
    JOIN auth.users au ON au.id = pu.auth_id
    WHERE pu.role     IN ('admin', 'gerente')
      AND pu.active    = true
      AND pu.tenant_id = public.tenant_atual_id()
      AND au.encrypted_password = crypt(p_password, au.encrypted_password)
    LIMIT 1;
  END IF;

  v_ok := COALESCE(v_ok, false);

  IF v_ok THEN
    DELETE FROM public.senha_admin_tentativas WHERE auth_id = v_caller;
  ELSE
    INSERT INTO public.senha_admin_tentativas (auth_id, falhas, janela_inicio)
    VALUES (v_caller, 1, now())
    ON CONFLICT (auth_id) DO UPDATE
      SET falhas        = CASE WHEN public.senha_admin_tentativas.janela_inicio > now() - interval '1 minute'
                               THEN public.senha_admin_tentativas.falhas + 1
                               ELSE 1 END,
          janela_inicio = CASE WHEN public.senha_admin_tentativas.janela_inicio > now() - interval '1 minute'
                               THEN public.senha_admin_tentativas.janela_inicio
                               ELSE now() END;
  END IF;

  RETURN v_ok;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.verificar_senha_admin(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verificar_senha_admin(text, text) TO authenticated;

-- ── B-06 "pautas" reservado, e pautas só para conta sem estabelecimento ──
CREATE OR REPLACE FUNCTION public.slug_reservado(p_slug text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT lower(btrim(coalesce(p_slug, ''))) IN (
    'console', 'pautas',
    'www', 'app', 'api',
    'admin', 'painel', 'plataforma', 'sistema', 'kora',
    'auth', 'login', 'static', 'assets', 'cdn', 'mail', 'smtp',
    'ftp', 'ns', 'ns1', 'ns2', 'root', 'suporte', 'status'
  );
$$;

-- Os sócios entram com contas @pautas.local sem estabelecimento. Exigir o
-- estabelecimento nulo fecha o caminho mesmo se um slug "pautas" um dia existir.
CREATE OR REPLACE FUNCTION public.eh_socio_pautas()
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT auth.role() = 'authenticated'
     AND coalesce(auth.jwt() ->> 'email', '') LIKE '%@pautas.local'
     AND public.tenant_atual_id() IS NULL;
$$;

-- ── B-07 numeração de NFC-e: guarda que não deixa NULL passar ───────
CREATE OR REPLACE FUNCTION public.proximo_numero_nfce(p_tenant_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_numero integer;
BEGIN
  IF (p_tenant_id = public.tenant_atual_id()) IS NOT TRUE
     AND public.is_super_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Sem permissão para numerar NFC-e deste estabelecimento.'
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

REVOKE EXECUTE ON FUNCTION public.proximo_numero_nfce(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.proximo_numero_nfce(uuid) TO authenticated;

-- ── X-04 funcionário desativado sai do token ───────────────────────
CREATE OR REPLACE FUNCTION public.custom_access_token_hook(event jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, extensions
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
    to_jsonb(COALESCE(user_role, 'garcom'))
  );

  claims := jsonb_set(
    claims,
    '{app_metadata, tenant_id}',
    COALESCE(to_jsonb(user_tenant_id::text), 'null'::jsonb)
  );

  RETURN jsonb_set(event, '{claims}', claims);
END;
$$;

GRANT EXECUTE ON FUNCTION public.custom_access_token_hook(jsonb) TO supabase_auth_admin;
REVOKE EXECUTE ON FUNCTION public.custom_access_token_hook(jsonb) FROM PUBLIC, anon, authenticated;

-- ── B-13 nfce_emitidas: só caixa para cima grava, e isolamento ─────
DROP POLICY IF EXISTS "nfce_emitidas_insert" ON public.nfce_emitidas;
CREATE POLICY "nfce_emitidas_insert" ON public.nfce_emitidas
  FOR INSERT
  WITH CHECK (
    tenant_id = public.tenant_atual_id()
    AND (auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin')
  );

DROP POLICY IF EXISTS "nfce_emitidas_update" ON public.nfce_emitidas;
CREATE POLICY "nfce_emitidas_update" ON public.nfce_emitidas
  FOR UPDATE
  USING (
    tenant_id = public.tenant_atual_id()
    AND (auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin')
  )
  WITH CHECK (
    tenant_id = public.tenant_atual_id()
    AND (auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin')
  );

DO $pol$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'nfce_emitidas'
       AND policyname = 'nfce_emitidas_tenant_isolation'
  ) THEN
    CREATE POLICY "nfce_emitidas_tenant_isolation"
      ON public.nfce_emitidas AS RESTRICTIVE FOR ALL
      USING (tenant_id = public.tenant_atual_id())
      WITH CHECK (tenant_id = public.tenant_atual_id());
  END IF;
END;
$pol$;

-- ── B-09 uma nota viva por venda, e um número por série ────────────
CREATE UNIQUE INDEX IF NOT EXISTS nfce_emitidas_venda_unica
  ON public.nfce_emitidas (tenant_id, venda_id)
  WHERE status IN ('pendente', 'autorizada');

CREATE UNIQUE INDEX IF NOT EXISTS nfce_emitidas_numero_unico
  ON public.nfce_emitidas (tenant_id, tp_amb, serie, numero);
