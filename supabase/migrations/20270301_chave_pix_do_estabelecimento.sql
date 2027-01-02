-- ══════════════════════════════════════════════════════════════════
-- 20270301 · A chave Pix do estabelecimento. Rodada 230.
--
-- O PEDIDO DO DONO
-- Ao cobrar em Pix, o caixa e o celular mostram um QR Code com o valor exato,
-- na chave Pix do próprio estabelecimento. O código é montado no aparelho
-- (src/features/caixa/regras/codigoPix.js), sem gateway; do banco vem só a
-- chave, o nome de quem recebe e a cidade.
--
-- O RISCO, E POR QUE NÃO É A CONFIG
-- Quem troca a chave desvia o dinheiro. A tabela config aceita escrita de
-- gerente em qualquer chave (config_write_gerente_admin, 20240108), então a
-- chave Pix não mora lá.
--
-- O QUE ESTA MIGRATION FAZ
--   1. chave_pix_normalizada(tipo, chave): confere a chave pelo tipo e devolve
--      como ela vai para o QR Code, ou NULL. São as mesmas regras da tela
--      (src/features/caixa/regras/chavePix.js), e o cenário 130 confere que as
--      duas aceitam e recusam as mesmas chaves.
--   2. chave_pix: uma linha por estabelecimento. Lê quem registra venda (caixa,
--      gerente e administrador); ninguém grava direto.
--   3. chave_pix_trocas: uma linha por mudança, com a chave de antes e a de
--      depois, quem mudou (pelo login) e quando (hora do servidor). Só o
--      administrador lê; ninguém grava, muda nem apaga direto.
--   4. chave_pix_quem_troca(): quem pode mudar. Administrador pelo token E pelo
--      cadastro ativo do login neste estabelecimento, com a mensalidade em dia.
--   5. salvar_chave_pix(...) e remover_chave_pix(): as únicas que gravam.
--
-- O app novo funciona igual a antes enquanto esta migration não estiver
-- aplicada: a leitura falha, e o caixa cobra em Pix como sempre cobrou. A
-- ordem segura é publicar o app e depois rodar esta migration
-- (specs/pix-no-valor-certo.md).
--
-- Idempotente: CREATE TABLE IF NOT EXISTS, CREATE OR REPLACE, DROP POLICY IF
-- EXISTS. RODAR MANUALMENTE no SQL Editor, depois do deploy do app.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. A chave conferida pelo tipo ────────────────────────────────
CREATE OR REPLACE FUNCTION public.chave_pix_normalizada(p_tipo text, p_chave text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_chave text := btrim(coalesce(p_chave, ''));
  v_base  integer;
  v_soma  integer;
  v_peso  integer;
  v_dv    integer;
BEGIN
  IF p_tipo = 'cpf' OR p_tipo = 'cnpj' THEN
    IF v_chave !~ '^[0-9./ -]+$' THEN RETURN NULL; END IF;
    v_chave := regexp_replace(v_chave, '[^0-9]', '', 'g');
    IF length(v_chave) <> (CASE p_tipo WHEN 'cpf' THEN 11 ELSE 14 END) OR v_chave ~ '^([0-9])\1+$' THEN
      RETURN NULL;
    END IF;
    -- Os dois dígitos verificadores (módulo 11). No CPF o peso cai de 1 em 1
    -- até 2; no CNPJ, depois do 2 volta para o 9.
    FOR v_base IN length(v_chave) - 2 .. length(v_chave) - 1 LOOP
      v_soma := 0;
      v_peso := CASE p_tipo WHEN 'cpf' THEN v_base + 1 ELSE v_base - 7 END;
      FOR i IN 1 .. v_base LOOP
        v_soma := v_soma + substr(v_chave, i, 1)::integer * v_peso;
        v_peso := CASE WHEN v_peso = 2 THEN 9 ELSE v_peso - 1 END;
      END LOOP;
      v_dv := CASE WHEN v_soma % 11 < 2 THEN 0 ELSE 11 - v_soma % 11 END;
      IF v_dv <> substr(v_chave, v_base + 1, 1)::integer THEN RETURN NULL; END IF;
    END LOOP;
    RETURN v_chave;
  END IF;

  IF p_tipo = 'telefone' THEN
    IF v_chave !~ '^[0-9+() -]+$' THEN RETURN NULL; END IF;
    IF left(v_chave, 1) = '+' AND regexp_replace(v_chave, '[^0-9]', '', 'g') !~ '^55[0-9]{11}$' THEN RETURN NULL; END IF;
    v_chave := regexp_replace(v_chave, '[^0-9]', '', 'g');
    -- 13 dígitos começando em 55 já trazem o código do Brasil; com 11, o 55 é DDD.
    IF v_chave ~ '^55[0-9]{11}$' THEN v_chave := substr(v_chave, 3); END IF;
    IF v_chave !~ '^[1-9][1-9]9[0-9]{8}$' THEN RETURN NULL; END IF;
    RETURN '+55' || v_chave;
  END IF;

  v_chave := lower(v_chave);
  IF p_tipo = 'email' THEN
    IF length(v_chave) <= 77
       AND v_chave ~ '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' THEN
      RETURN v_chave;
    END IF;
    RETURN NULL;
  END IF;

  IF p_tipo = 'aleatoria' AND v_chave ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN v_chave;
  END IF;
  RETURN NULL;
END;
$$;

-- Só as funções daqui chamam (elas rodam como dono).
REVOKE ALL ON FUNCTION public.chave_pix_normalizada(text, text) FROM PUBLIC, anon, authenticated, service_role;

-- ── 2. A chave ────────────────────────────────────────────────────
-- O formato também é cobrado na tabela: o que está aqui vira QR Code.
CREATE TABLE IF NOT EXISTS public.chave_pix (
  tenant_id     uuid        PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  tipo          text        NOT NULL,
  chave         text        NOT NULL,
  nome          text        NOT NULL,
  cidade        text        NOT NULL,
  atualizada_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chave_pix_formato CHECK (
    (tipo = 'cpf' AND chave ~ '^[0-9]{11}$')
    OR (tipo = 'cnpj' AND chave ~ '^[0-9]{14}$')
    OR (tipo = 'telefone' AND chave ~ '^\+55[0-9]{11}$')
    OR (tipo = 'email' AND length(chave) <= 77 AND chave ~ '^[^[:space:]@]+@[^[:space:]@]+$')
    OR (tipo = 'aleatoria' AND chave ~ '^[0-9a-f-]{36}$')
  ),
  -- Sem acento (um byte por letra), sem caractere de controle e no tamanho.
  CONSTRAINT chave_pix_nome CHECK (length(nome) BETWEEN 1 AND 25 AND octet_length(nome) = length(nome) AND nome !~ '[[:cntrl:]]' AND nome = btrim(nome)),
  CONSTRAINT chave_pix_cidade CHECK (length(cidade) BETWEEN 1 AND 15 AND octet_length(cidade) = length(cidade) AND cidade !~ '[[:cntrl:]]' AND cidade = btrim(cidade))
);

ALTER TABLE public.chave_pix ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.chave_pix FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.chave_pix TO authenticated;

-- Os cargos que registram venda no banco (vendas_all_caixa_up).
DROP POLICY IF EXISTS chave_pix_select_quem_recebe ON public.chave_pix;
CREATE POLICY chave_pix_select_quem_recebe ON public.chave_pix FOR SELECT
  USING ((auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin'));

DROP POLICY IF EXISTS chave_pix_tenant_isolation ON public.chave_pix;
CREATE POLICY chave_pix_tenant_isolation ON public.chave_pix AS RESTRICTIVE FOR ALL
  USING (tenant_id = public.tenant_atual_id())
  WITH CHECK (tenant_id = public.tenant_atual_id());

COMMENT ON TABLE public.chave_pix IS
  'Chave Pix do estabelecimento, usada no QR Code do caixa e do celular (20270301). Só salvar_chave_pix e remover_chave_pix gravam, e só o administrador; caixa, gerente e administrador leem.';

-- ── 3. O registro das trocas ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.chave_pix_trocas (
  id           bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id    uuid        NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  acao         text        NOT NULL CHECK (acao IN ('cadastrou', 'trocou', 'removeu')),
  tipo         text,
  chave        text,
  nome         text,
  cidade       text,
  tipo_antes   text,
  chave_antes  text,
  nome_antes   text,
  cidade_antes text,
  quem         text        NOT NULL,
  quem_nome    text        NOT NULL,
  quem_auth    uuid,
  quando       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS chave_pix_trocas_tenant_idx ON public.chave_pix_trocas (tenant_id, id DESC);

ALTER TABLE public.chave_pix_trocas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.chave_pix_trocas FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.chave_pix_trocas TO authenticated;

DROP POLICY IF EXISTS chave_pix_trocas_select_admin ON public.chave_pix_trocas;
CREATE POLICY chave_pix_trocas_select_admin ON public.chave_pix_trocas FOR SELECT
  USING ((auth.jwt() -> 'app_metadata' ->> 'gastro_role') = 'admin');

DROP POLICY IF EXISTS chave_pix_trocas_tenant_isolation ON public.chave_pix_trocas;
CREATE POLICY chave_pix_trocas_tenant_isolation ON public.chave_pix_trocas AS RESTRICTIVE FOR ALL
  USING (tenant_id = public.tenant_atual_id())
  WITH CHECK (tenant_id = public.tenant_atual_id());

COMMENT ON TABLE public.chave_pix_trocas IS
  'Registro de cada mudança da chave Pix (20270301): a chave de antes e a de depois, quem mudou e quando. Só salvar_chave_pix e remover_chave_pix gravam; só o administrador lê; ninguém muda nem apaga.';

-- ── 4. Quem pode mudar a chave ────────────────────────────────────
CREATE OR REPLACE FUNCTION public.chave_pix_quem_troca(OUT quem text, OUT quem_nome text)
RETURNS record
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_tenant uuid := public.tenant_atual_id();
BEGIN
  -- O cargo do token e o cadastro do login neste estabelecimento, ativo e
  -- ainda administrador: o desligado ou rebaixado, com o token valendo, não passa.
  IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') = 'admin' THEN
    SELECT u.username, COALESCE(NULLIF(btrim(u.name), ''), u.username) INTO quem, quem_nome
      FROM public.users u
     WHERE u.auth_id = auth.uid()
       AND u.tenant_id = v_tenant
       AND u.active IS TRUE
       AND u.role = 'admin'
     ORDER BY u.id
     LIMIT 1;
  END IF;
  IF quem IS NULL THEN
    RAISE EXCEPTION 'Só o administrador pode cadastrar ou trocar a chave Pix.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.chave_pix_quem_troca() FROM PUBLIC, anon, authenticated, service_role;

-- ── 5. Salvar e remover ───────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.salvar_chave_pix(p_tipo text, p_chave text, p_nome text, p_cidade text)
RETURNS json
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_quem   record;
  v_tenant uuid := public.tenant_atual_id();
  v_chave  text := public.chave_pix_normalizada(p_tipo, p_chave);
  v_nome   text := btrim(coalesce(p_nome, ''));
  v_cidade text := btrim(coalesce(p_cidade, ''));
  v_antes  public.chave_pix%ROWTYPE;
  v_mudou  boolean;
BEGIN
  SELECT * INTO v_quem FROM public.chave_pix_quem_troca();

  IF v_chave IS NULL THEN
    RAISE EXCEPTION 'Esta chave Pix não está certa, confira e tente de novo.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF length(v_nome) NOT BETWEEN 1 AND 25 OR octet_length(v_nome) <> length(v_nome) OR v_nome ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Digite o nome de quem recebe, sem acento e com até 25 letras.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF length(v_cidade) NOT BETWEEN 1 AND 15 OR octet_length(v_cidade) <> length(v_cidade) OR v_cidade ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Digite a cidade, sem acento e com até 15 letras.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- Uma mudança por vez no estabelecimento: o "antes" do registro é sempre o
  -- "depois" da mudança anterior, e nenhuma chave some do histórico.
  PERFORM pg_advisory_xact_lock(hashtextextended('chave_pix:' || v_tenant::text, 0));

  SELECT c.* INTO v_antes FROM public.chave_pix c WHERE c.tenant_id = v_tenant;
  v_mudou := v_antes.tenant_id IS NULL
    OR (v_antes.tipo, v_antes.chave, v_antes.nome, v_antes.cidade) IS DISTINCT FROM (p_tipo, v_chave, v_nome, v_cidade);

  IF v_mudou THEN
    INSERT INTO public.chave_pix (tenant_id, tipo, chave, nome, cidade)
    VALUES (v_tenant, p_tipo, v_chave, v_nome, v_cidade)
    ON CONFLICT (tenant_id) DO UPDATE
      SET tipo = EXCLUDED.tipo, chave = EXCLUDED.chave, nome = EXCLUDED.nome, cidade = EXCLUDED.cidade, atualizada_em = now();

    INSERT INTO public.chave_pix_trocas
      (tenant_id, acao, tipo, chave, nome, cidade, tipo_antes, chave_antes, nome_antes, cidade_antes, quem, quem_nome, quem_auth)
    VALUES
      (v_tenant, CASE WHEN v_antes.tenant_id IS NULL THEN 'cadastrou' ELSE 'trocou' END,
       p_tipo, v_chave, v_nome, v_cidade, v_antes.tipo, v_antes.chave, v_antes.nome, v_antes.cidade,
       v_quem.quem, v_quem.quem_nome, auth.uid());
  END IF;

  RETURN json_build_object('mudou', v_mudou, 'tipo', p_tipo, 'chave', v_chave, 'nome', v_nome, 'cidade', v_cidade);
END;
$$;

REVOKE ALL ON FUNCTION public.salvar_chave_pix(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salvar_chave_pix(text, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.remover_chave_pix()
RETURNS json
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_quem   record;
  v_tenant uuid := public.tenant_atual_id();
  v_antes  public.chave_pix%ROWTYPE;
BEGIN
  SELECT * INTO v_quem FROM public.chave_pix_quem_troca();

  PERFORM pg_advisory_xact_lock(hashtextextended('chave_pix:' || v_tenant::text, 0));

  DELETE FROM public.chave_pix c WHERE c.tenant_id = v_tenant RETURNING c.* INTO v_antes;
  IF v_antes.tenant_id IS NULL THEN
    RETURN json_build_object('removida', false);
  END IF;

  INSERT INTO public.chave_pix_trocas
    (tenant_id, acao, tipo_antes, chave_antes, nome_antes, cidade_antes, quem, quem_nome, quem_auth)
  VALUES
    (v_tenant, 'removeu', v_antes.tipo, v_antes.chave, v_antes.nome, v_antes.cidade,
     v_quem.quem, v_quem.quem_nome, auth.uid());

  RETURN json_build_object('removida', true);
END;
$$;

REVOKE ALL ON FUNCTION public.remover_chave_pix() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remover_chave_pix() TO authenticated;

SELECT public.vigia_aceitar('20270301_chave_pix_do_estabelecimento');
