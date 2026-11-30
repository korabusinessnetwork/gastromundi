-- ══════════════════════════════════════════════════════════════════
-- Certificado digital A1 e senha do CSC POR ESTABELECIMENTO.
--
-- Antes, as funções de nota liam um certificado único do servidor (variável
-- NFCE_CERT_A1_BASE64): com dois estabelecimentos emitindo, os dois sairiam
-- com o mesmo CNPJ. Agora cada estabelecimento tem o seu:
--
-- - o ARQUIVO, a SENHA e o CSC ficam no Vault (criptografados), e só o
--   service_role (as Edge Functions) consegue gravar ou ler;
-- - esta tabela guarda a ficha PÚBLICA do certificado (titular, CNPJ,
--   validade) para a tela mostrar, e os ids dos segredos, que nenhum usuário
--   enxerga (permissão por coluna);
-- - um CNPJ só pode estar em UM estabelecimento (índice único): o mesmo
--   certificado nunca serve a dois.
--
-- A conferência "CNPJ do certificado = CNPJ do emitente" roda na Edge Function
-- ao guardar e de novo antes de cada assinatura (regra em
-- src/features/fiscal/regras/certificadoA1.js).
--
-- Idempotente. RODAR MANUALMENTE no SQL Editor do Supabase.
-- RLS: ligada nesta migration (leitura só da gerência do próprio tenant).
-- ══════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.tenant_certificado_fiscal (
  tenant_id        uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  titular          text        NOT NULL,
  cnpj             text        NOT NULL CHECK (cnpj ~ '^[0-9]{14}$'),
  valido_de        timestamptz NOT NULL,
  valido_ate       timestamptz NOT NULL,
  cert_secret_id   uuid        NOT NULL,
  senha_secret_id  uuid        NOT NULL,
  csc_secret_id    uuid,
  tem_csc          boolean     GENERATED ALWAYS AS (csc_secret_id IS NOT NULL) STORED,
  atualizado_em    timestamptz NOT NULL DEFAULT now(),
  atualizado_por   uuid
);

CREATE UNIQUE INDEX IF NOT EXISTS tenant_certificado_fiscal_cnpj_unico
  ON public.tenant_certificado_fiscal (cnpj);

ALTER TABLE public.tenant_certificado_fiscal ENABLE ROW LEVEL SECURITY;

-- Ninguém do app grava aqui direto, nem lê os ids dos segredos.
REVOKE ALL ON public.tenant_certificado_fiscal FROM anon, authenticated;
GRANT SELECT (tenant_id, titular, cnpj, valido_de, valido_ate, tem_csc, atualizado_em)
  ON public.tenant_certificado_fiscal TO authenticated;

DROP POLICY IF EXISTS "certificado_fiscal_select" ON public.tenant_certificado_fiscal;
CREATE POLICY "certificado_fiscal_select" ON public.tenant_certificado_fiscal
  FOR SELECT TO authenticated
  USING (
    (auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('gerente', 'admin')
    AND tenant_id = public.tenant_atual_id()
  );

-- ── Gravar (ou trocar) o certificado do estabelecimento ────────────
CREATE OR REPLACE FUNCTION public.fiscal_gravar_certificado(
  p_tenant uuid, p_cert text, p_senha text, p_titular text, p_cnpj text,
  p_valido_de timestamptz, p_valido_ate timestamptz, p_usuario uuid
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_atual   record;
  v_cert    uuid;
  v_senha   uuid;
BEGIN
  IF p_tenant IS NULL OR coalesce(p_cert, '') = '' OR coalesce(p_senha, '') = '' THEN
    RAISE EXCEPTION 'certificado incompleto';
  END IF;

  SELECT cert_secret_id, senha_secret_id INTO v_atual
    FROM public.tenant_certificado_fiscal WHERE tenant_id = p_tenant FOR UPDATE;

  IF FOUND THEN
    PERFORM vault.update_secret(v_atual.cert_secret_id, p_cert);
    PERFORM vault.update_secret(v_atual.senha_secret_id, p_senha);
    UPDATE public.tenant_certificado_fiscal
       SET titular = p_titular, cnpj = p_cnpj, valido_de = p_valido_de, valido_ate = p_valido_ate,
           atualizado_em = now(), atualizado_por = p_usuario
     WHERE tenant_id = p_tenant;
  ELSE
    v_cert  := vault.create_secret(p_cert,  'nfce_cert_a1_' || p_tenant::text, 'Certificado A1 do estabelecimento');
    v_senha := vault.create_secret(p_senha, 'nfce_cert_senha_' || p_tenant::text, 'Senha do certificado A1');
    INSERT INTO public.tenant_certificado_fiscal
      (tenant_id, titular, cnpj, valido_de, valido_ate, cert_secret_id, senha_secret_id, atualizado_por)
    VALUES (p_tenant, p_titular, p_cnpj, p_valido_de, p_valido_ate, v_cert, v_senha, p_usuario);
  END IF;
END;
$$;

-- ── Gravar (ou trocar) a senha do CSC ──────────────────────────────
-- Exige o certificado já guardado: o CSC sem certificado não emite nada.
CREATE OR REPLACE FUNCTION public.fiscal_gravar_csc(p_tenant uuid, p_csc text, p_usuario uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF coalesce(p_csc, '') = '' THEN RAISE EXCEPTION 'csc vazio'; END IF;
  SELECT csc_secret_id INTO v_id FROM public.tenant_certificado_fiscal WHERE tenant_id = p_tenant FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'sem certificado'; END IF;
  IF v_id IS NULL THEN
    v_id := vault.create_secret(p_csc, 'nfce_csc_' || p_tenant::text, 'Senha do CSC da NFC-e');
    UPDATE public.tenant_certificado_fiscal SET csc_secret_id = v_id, atualizado_em = now(), atualizado_por = p_usuario WHERE tenant_id = p_tenant;
  ELSE
    PERFORM vault.update_secret(v_id, p_csc);
    UPDATE public.tenant_certificado_fiscal SET atualizado_em = now(), atualizado_por = p_usuario WHERE tenant_id = p_tenant;
  END IF;
END;
$$;

-- ── Ler as credenciais do estabelecimento (só as Edge Functions) ───
CREATE OR REPLACE FUNCTION public.fiscal_ler_credenciais(p_tenant uuid)
RETURNS TABLE (cert text, senha text, csc text, cnpj text, valido_de timestamptz, valido_ate timestamptz)
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  SELECT c.decrypted_secret, s.decrypted_secret, k.decrypted_secret, t.cnpj, t.valido_de, t.valido_ate
    FROM public.tenant_certificado_fiscal t
    JOIN vault.decrypted_secrets c ON c.id = t.cert_secret_id
    JOIN vault.decrypted_secrets s ON s.id = t.senha_secret_id
    LEFT JOIN vault.decrypted_secrets k ON k.id = t.csc_secret_id
   WHERE t.tenant_id = p_tenant;
$$;

-- ── Remover o certificado (e a senha do CSC) do estabelecimento ────
CREATE OR REPLACE FUNCTION public.fiscal_remover_certificado(p_tenant uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v record;
BEGIN
  SELECT cert_secret_id, senha_secret_id, csc_secret_id INTO v
    FROM public.tenant_certificado_fiscal WHERE tenant_id = p_tenant FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  DELETE FROM public.tenant_certificado_fiscal WHERE tenant_id = p_tenant;
  DELETE FROM vault.secrets WHERE id IN (v.cert_secret_id, v.senha_secret_id, v.csc_secret_id);
END;
$$;

-- Só o service_role chama estas funções. Usuário logado, nunca.
REVOKE ALL ON FUNCTION public.fiscal_gravar_certificado(uuid, text, text, text, text, timestamptz, timestamptz, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fiscal_gravar_csc(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fiscal_ler_credenciais(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fiscal_remover_certificado(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fiscal_gravar_certificado(uuid, text, text, text, text, timestamptz, timestamptz, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fiscal_gravar_csc(uuid, text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fiscal_ler_credenciais(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fiscal_remover_certificado(uuid) TO service_role;

-- ── Verificação ────────────────────────────────────────────────────
-- Esperado: authenticated sem EXECUTE nas quatro funções.
SELECT p.proname, has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_executa
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname = 'public' AND p.proname LIKE 'fiscal_%certificado%' OR p.proname IN ('fiscal_gravar_csc', 'fiscal_ler_credenciais');
