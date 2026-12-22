-- ══════════════════════════════════════════════════════════════════
-- 20270240 · Emissor de notas por provedor (Brasil NFe), lado do banco
--            (rodada 240, decisão 055)
--
-- O caminho direto na Sefaz continua existindo e é o padrão. Um
-- estabelecimento pode emitir pela Brasil NFe, quando a plataforma escolhe:
-- a Kora tem UMA conta no provedor (UserToken, segredo das funções) e cada
-- estabelecimento é cadastrado nela pela API, recebendo um Token de empresa
-- próprio, que fica no Vault.
--
-- 1. tenant_fiscal_config.provedor ('sefaz' ou 'brasilnfe'). Só a
--    plataforma muda: pela fiscal_definir_provedor (super-admin) ou pelo
--    service_role. O gatilho recusa o usuário comum, no INSERT e no UPDATE,
--    porque a Kora paga o provedor e o dono não escolhe sozinho.
-- 2. tenant_provedor_fiscal: a situação do cadastro no emissor
--    ('cadastrada' ou 'recusada'), a mensagem legível, o ambiente do
--    cadastro e o id do segredo do Token no Vault. Só o servidor usa: RLS
--    ligada, sem policy e sem grant para anon e authenticated.
-- 3. fiscal_gravar_provedor_empresa e fiscal_ler_token_provedor, só do
--    service_role, no padrão da 20261222 (fiscal_gravar_certificado e
--    fiscal_ler_credenciais).
-- 4. fiscal_situacao_provedor (admin e gerente do próprio estabelecimento)
--    e fiscal_situacao_provedores_plataforma (super-admin), sem segredo nem
--    id de segredo. A rodada 241 (telas) consome as duas.
-- 5. nfce_emitidas ganha provedor e envio_provedor: a nota que saiu pelo
--    provedor e ficou pendente guarda o envio, para a consulta pelo
--    IdentificadorInterno decidir antes de mandar de novo (sem contingência
--    offline no provedor, decisão 054). O envio é o mesmo dado do XML (itens,
--    valores, CPF na nota), sem segredo.
-- 6. apagar_dados_estabelecimento passa a apagar também o segredo do Token
--    (cópia da última definição, a da 20270111, mais o segredo).
--
-- Idempotente. RODAR MANUALMENTE no SQL Editor do Supabase, ANTES de
-- publicar as funções emitir-nfce, cancelar-nfce, inutilizar-nfce,
-- reenviar-nfce e provedor-fiscal (elas aguentam o banco sem a coluna, que
-- vale como Sefaz direta, mas o cadastro no emissor precisa das funções
-- daqui).
-- ══════════════════════════════════════════════════════════════════

-- ── 1. O provedor da configuração fiscal ───────────────────────────
ALTER TABLE public.tenant_fiscal_config
  ADD COLUMN IF NOT EXISTS provedor text NOT NULL DEFAULT 'sefaz';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'tenant_fiscal_provedor_valido'
       AND conrelid = 'public.tenant_fiscal_config'::regclass
  ) THEN
    ALTER TABLE public.tenant_fiscal_config
      ADD CONSTRAINT tenant_fiscal_provedor_valido CHECK (provedor IN ('sefaz', 'brasilnfe'));
  END IF;
END $$;

-- O gatilho decide por current_user, e não pelo token: dentro da
-- fiscal_definir_provedor (SECURITY DEFINER) current_user é o dono da função
-- e a troca passa; o service_role também passa. Por isso a função do gatilho
-- NÃO é SECURITY DEFINER (current_user seria sempre o dono e a trava nunca
-- agiria), como a feedbacks_proteger_triagem da 20270130.
CREATE OR REPLACE FUNCTION public.tenant_fiscal_provedor_protegido()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF (TG_OP = 'INSERT' AND NEW.provedor IS DISTINCT FROM 'sefaz')
     OR (TG_OP = 'UPDATE' AND NEW.provedor IS DISTINCT FROM OLD.provedor) THEN
    IF public.is_super_admin() IS NOT TRUE THEN
      RAISE EXCEPTION 'Só a plataforma escolhe o emissor de notas do estabelecimento.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.tenant_fiscal_provedor_protegido() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tenant_fiscal_provedor_protegido ON public.tenant_fiscal_config;
CREATE TRIGGER tenant_fiscal_provedor_protegido
  BEFORE INSERT OR UPDATE ON public.tenant_fiscal_config
  FOR EACH ROW EXECUTE FUNCTION public.tenant_fiscal_provedor_protegido();

-- ── 2. A nota que saiu pelo provedor ───────────────────────────────
ALTER TABLE public.nfce_emitidas
  ADD COLUMN IF NOT EXISTS provedor text CHECK (provedor IS NULL OR provedor IN ('brasilnfe'));
ALTER TABLE public.nfce_emitidas
  ADD COLUMN IF NOT EXISTS envio_provedor jsonb;

-- ── 3. O cadastro no emissor (só o servidor) ───────────────────────
CREATE TABLE IF NOT EXISTS public.tenant_provedor_fiscal (
  tenant_id        uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  provedor         text NOT NULL CHECK (provedor IN ('brasilnfe')),
  situacao         text NOT NULL CHECK (situacao IN ('cadastrada', 'recusada')),
  mensagem         text CHECK (mensagem IS NULL OR char_length(mensagem) <= 500),
  token_secret_id  uuid,
  ambiente         smallint CHECK (ambiente IS NULL OR ambiente IN (1, 2)),
  atualizado_em    timestamptz NOT NULL DEFAULT now(),
  atualizado_por   uuid,
  CONSTRAINT tenant_provedor_cadastrada_tem_token CHECK (situacao <> 'cadastrada' OR token_secret_id IS NOT NULL)
);

ALTER TABLE public.tenant_provedor_fiscal ENABLE ROW LEVEL SECURITY;
-- Sem policy: nenhum usuário do app lê nem grava. O servidor usa as funções abaixo.
REVOKE ALL ON public.tenant_provedor_fiscal FROM PUBLIC, anon, authenticated;

-- ── 4. Gravar a situação e o Token (só as Edge Functions) ──────────
-- p_token vazio mantém o token guardado (a recusa do certificado, por
-- exemplo, não apaga o cadastro já feito). A mensagem é cortada em 500 e o
-- token, se vier dentro dela, sai trocado por ***.
CREATE OR REPLACE FUNCTION public.fiscal_gravar_provedor_empresa(
  p_tenant uuid, p_provedor text, p_situacao text, p_mensagem text, p_token text, p_ambiente smallint, p_usuario uuid
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_atual  uuid;
  v_existe boolean;
  v_token  uuid;
  v_msg    text;
  v_nome   text;
BEGIN
  IF p_tenant IS NULL THEN RAISE EXCEPTION 'estabelecimento obrigatório'; END IF;
  IF p_provedor IS DISTINCT FROM 'brasilnfe' THEN RAISE EXCEPTION 'provedor desconhecido'; END IF;
  IF p_situacao IS NULL OR p_situacao NOT IN ('cadastrada', 'recusada') THEN RAISE EXCEPTION 'situação desconhecida'; END IF;
  IF p_ambiente IS NOT NULL AND p_ambiente NOT IN (1, 2) THEN RAISE EXCEPTION 'ambiente desconhecido'; END IF;

  v_msg := nullif(btrim(coalesce(p_mensagem, '')), '');
  IF v_msg IS NOT NULL AND coalesce(p_token, '') <> '' THEN
    v_msg := replace(v_msg, p_token, '***');
  END IF;
  v_msg := left(v_msg, 500);

  SELECT token_secret_id INTO v_atual
    FROM public.tenant_provedor_fiscal WHERE tenant_id = p_tenant FOR UPDATE;
  v_existe := FOUND;

  IF coalesce(p_token, '') <> '' THEN
    IF v_atual IS NOT NULL THEN
      PERFORM vault.update_secret(v_atual, p_token);
      v_token := v_atual;
    ELSE
      -- Um segredo com o mesmo nome só existe se ficou órfão (a linha saiu
      -- sem passar por aqui): sai antes de criar o novo.
      v_nome := 'brasilnfe_token_' || p_tenant::text;
      DELETE FROM vault.secrets WHERE name = v_nome;
      v_token := vault.create_secret(p_token, v_nome, 'Token do estabelecimento no emissor de notas');
    END IF;
  ELSE
    v_token := v_atual;
  END IF;

  IF p_situacao = 'cadastrada' AND v_token IS NULL THEN
    RAISE EXCEPTION 'cadastro sem token';
  END IF;

  IF v_existe THEN
    UPDATE public.tenant_provedor_fiscal
       SET provedor = p_provedor, situacao = p_situacao, mensagem = v_msg, token_secret_id = v_token,
           ambiente = coalesce(p_ambiente, ambiente), atualizado_em = now(), atualizado_por = p_usuario
     WHERE tenant_id = p_tenant;
  ELSE
    INSERT INTO public.tenant_provedor_fiscal
      (tenant_id, provedor, situacao, mensagem, token_secret_id, ambiente, atualizado_por)
    VALUES (p_tenant, p_provedor, p_situacao, v_msg, v_token, p_ambiente, p_usuario);
  END IF;
END;
$$;

-- ── 5. Ler o Token (só as Edge Functions) ──────────────────────────
CREATE OR REPLACE FUNCTION public.fiscal_ler_token_provedor(p_tenant uuid)
RETURNS TABLE (provedor text, situacao text, ambiente smallint, token text)
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  SELECT p.provedor, p.situacao, p.ambiente, s.decrypted_secret
    FROM public.tenant_provedor_fiscal p
    LEFT JOIN vault.decrypted_secrets s ON s.id = p.token_secret_id
   WHERE p.tenant_id = p_tenant;
$$;

REVOKE ALL ON FUNCTION public.fiscal_gravar_provedor_empresa(uuid, text, text, text, text, smallint, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fiscal_ler_token_provedor(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fiscal_gravar_provedor_empresa(uuid, text, text, text, text, smallint, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fiscal_ler_token_provedor(uuid) TO service_role;

-- ── 6. A plataforma escolhe o emissor ──────────────────────────────
-- Não troca com nota esperando envio: a pendente da Sefaz (XML assinado)
-- só sai pela Sefaz, e a pendente do provedor só se resolve consultando o
-- provedor. A reserva de número que falhou antes de assinar (pendente sem
-- XML e sem provedor) não segura a troca: ela espera a inutilização.
CREATE OR REPLACE FUNCTION public.fiscal_definir_provedor(p_tenant uuid, p_provedor text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_atual text;
BEGIN
  IF public.is_super_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Só a plataforma escolhe o emissor de notas do estabelecimento.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_provedor IS NULL OR p_provedor NOT IN ('sefaz', 'brasilnfe') THEN
    RAISE EXCEPTION 'Emissor de notas desconhecido. Escolha entre a Sefaz direta e a Brasil NFe.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT c.provedor INTO v_atual
    FROM public.tenant_fiscal_config c WHERE c.tenant_id = p_tenant FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Este estabelecimento ainda não tem configuração fiscal.'
      USING ERRCODE = 'no_data_found';
  END IF;

  IF v_atual IS DISTINCT FROM p_provedor AND EXISTS (
    SELECT 1 FROM public.nfce_emitidas n
     WHERE n.tenant_id = p_tenant
       AND n.status = 'pendente' AND (n.xml_tipo = 'assinado' OR n.provedor IS NOT NULL)
  ) THEN
    RAISE EXCEPTION 'Este estabelecimento tem nota esperando envio. Troque o emissor depois que ela sair.'
      USING ERRCODE = 'object_in_use';
  END IF;

  UPDATE public.tenant_fiscal_config
     SET provedor = p_provedor, updated_at = now()
   WHERE tenant_id = p_tenant;

  RETURN jsonb_build_object('tenant_id', p_tenant, 'provedor', p_provedor);
END;
$$;
REVOKE ALL ON FUNCTION public.fiscal_definir_provedor(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fiscal_definir_provedor(uuid, text) TO authenticated, service_role;

-- ── 7. A situação do emissor, para o dono e o gerente ──────────────
-- O cargo do token e o cadastro ativo no estabelecimento: quem foi
-- desligado, com o token ainda valendo, não lê. Nada de segredo nem de id
-- de segredo; o ambiente é o do cadastro no emissor.
CREATE OR REPLACE FUNCTION public.fiscal_situacao_provedor()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tenant uuid := public.tenant_atual_id();
  v_provedor text;
  v_situacao text;
  v_mensagem text;
  v_em       timestamptz;
  v_ambiente smallint;
BEGIN
  IF v_tenant IS NULL
     OR coalesce(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') NOT IN ('admin', 'gerente')
     OR NOT EXISTS (
       SELECT 1 FROM public.users u
        WHERE u.auth_id = auth.uid() AND u.tenant_id = v_tenant
          AND u.active IS TRUE AND u.role IN ('admin', 'gerente')
     ) THEN
    RAISE EXCEPTION 'Só o dono ou o gerente veem a situação do emissor de notas.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT c.provedor INTO v_provedor FROM public.tenant_fiscal_config c WHERE c.tenant_id = v_tenant;
  SELECT p.situacao, p.mensagem, p.atualizado_em, p.ambiente
    INTO v_situacao, v_mensagem, v_em, v_ambiente
    FROM public.tenant_provedor_fiscal p WHERE p.tenant_id = v_tenant;

  RETURN jsonb_build_object(
    'provedor',      coalesce(v_provedor, 'sefaz'),
    'situacao',      coalesce(v_situacao, 'nao_cadastrada'),
    'mensagem',      v_mensagem,
    'atualizado_em', v_em,
    'ambiente',      v_ambiente
  );
END;
$$;
REVOKE ALL ON FUNCTION public.fiscal_situacao_provedor() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fiscal_situacao_provedor() TO authenticated;

-- ── 8. A situação de todos, para a plataforma ──────────────────────
CREATE OR REPLACE FUNCTION public.fiscal_situacao_provedores_plataforma()
RETURNS TABLE (tenant_id uuid, nome text, provedor text, situacao text, mensagem text, atualizado_em timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
BEGIN
  IF public.is_super_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Só a plataforma vê o emissor de notas de todos os estabelecimentos.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
    SELECT c.tenant_id, t.nome::text, c.provedor, coalesce(p.situacao, 'nao_cadastrada'), p.mensagem, p.atualizado_em
      FROM public.tenant_fiscal_config c
      JOIN public.tenants t ON t.id = c.tenant_id
      LEFT JOIN public.tenant_provedor_fiscal p ON p.tenant_id = c.tenant_id
     ORDER BY t.nome, c.tenant_id;
END;
$$;
REVOKE ALL ON FUNCTION public.fiscal_situacao_provedores_plataforma() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fiscal_situacao_provedores_plataforma() TO authenticated;

-- ── 9. Apagar o estabelecimento apaga o segredo do Token ───────────
-- Cópia da última definição (20270111), mais o segredo do emissor.
CREATE OR REPLACE FUNCTION public.apagar_dados_estabelecimento(p_tenant_id uuid, p_confirmacao text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant     public.tenants;
  v_esperado   text;
  v_auth_ids   uuid[];
  v_emails     text[];
  v_pendentes  text[];
  v_proximas   text[];
  v_tabela     text;
  v_contagem   jsonb := '{}'::jsonb;
  v_total      integer := 0;
  v_n          integer;
  v_segredos   uuid[];
BEGIN
  -- ── Autorização: só a plataforma apaga ───────────────────────────
  IF public.is_super_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Apenas a plataforma pode apagar os dados de um estabelecimento.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_tenant_id IS NULL THEN
    RAISE EXCEPTION 'O estabelecimento é obrigatório.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Trava a linha antes de conferir a confirmação: entre ler e apagar, um
  -- segundo operador não muda o slug nem apaga o mesmo tenant por outra aba.
  SELECT * INTO v_tenant FROM public.tenants WHERE id = p_tenant_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Estabelecimento não encontrado: %', p_tenant_id
      USING ERRCODE = 'no_data_found';
  END IF;

  -- ── Segunda prova humana ─────────────────────────────────────────
  -- O endereço (slug) é o que identifica o estabelecimento sem ambiguidade;
  -- se ele não existir, cai no nome. Comparação sem diferenciar maiúsculas
  -- e sem espaço nas pontas — o operador está digitando, não colando hash.
  v_esperado := lower(btrim(coalesce(nullif(btrim(coalesce(v_tenant.slug, '')), ''), v_tenant.nome)));

  IF lower(btrim(coalesce(p_confirmacao, ''))) IS DISTINCT FROM v_esperado THEN
    RAISE EXCEPTION 'Confirmação não confere. Para apagar, digite exatamente: %', v_esperado
      USING ERRCODE = 'check_violation';
  END IF;

  -- ── Quem são as pessoas deste estabelecimento ────────────────────
  -- Coletado ANTES de qualquer DELETE: depois de apagar `public.users` não
  -- há mais como ligar o login ao estabelecimento, e as contas de acesso
  -- sobreviveriam à eliminação.
  SELECT array_agg(u.auth_id)
    INTO v_auth_ids
    FROM public.users u
   WHERE u.tenant_id = p_tenant_id
     AND u.auth_id IS NOT NULL;

  v_auth_ids := coalesce(v_auth_ids, ARRAY[]::uuid[]);

  SELECT array_agg(lower(au.email))
    INTO v_emails
    FROM auth.users au
   WHERE au.id = ANY (v_auth_ids)
     AND au.email IS NOT NULL;

  v_emails := coalesce(v_emails, ARRAY[]::text[]);

  -- ── O segredo do emissor de notas (20270240) ─────────────────────
  -- O Token da empresa no emissor fica no Vault, fora do alcance da
  -- varredura: guarda o id ANTES de a linha de tenant_provedor_fiscal sair,
  -- para apagar o segredo depois dela.
  SELECT array_agg(p.token_secret_id)
    INTO v_segredos
    FROM public.tenant_provedor_fiscal p
   WHERE p.tenant_id = p_tenant_id
     AND p.token_secret_id IS NOT NULL;

  -- ── Varredura de apagamento ──────────────────────────────────────
  -- As tabelas se referenciam entre si e não há ordem topológica escrita em
  -- lugar nenhum. Em vez de manter essa ordem à mão — que quebra calada no
  -- primeiro relacionamento novo — apaga-se na ordem que der: o que bater em
  -- chave estrangeira volta para a próxima passada, quando o filho dele já
  -- terá saído. Repete até a fila esvaziar. Se uma passada inteira não
  -- resolver nada, é ciclo real de dependência e a função para, sem apagar
  -- pela metade.
  v_pendentes := ARRAY(
    SELECT c.table_name::text
      FROM information_schema.columns c
      JOIN information_schema.tables t
        ON t.table_schema = c.table_schema
       AND t.table_name   = c.table_name
     WHERE c.table_schema = 'public'
       AND c.column_name  = 'tenant_id'
       AND t.table_type   = 'BASE TABLE'
     ORDER BY c.table_name
  );

  WHILE array_length(v_pendentes, 1) IS NOT NULL LOOP
    v_proximas := ARRAY[]::text[];

    FOREACH v_tabela IN ARRAY v_pendentes LOOP
      BEGIN
        EXECUTE format('DELETE FROM public.%I WHERE tenant_id = $1', v_tabela)
          USING p_tenant_id;
        GET DIAGNOSTICS v_n = ROW_COUNT;
        v_total    := v_total + v_n;
        v_contagem := v_contagem || jsonb_build_object(v_tabela, v_n);
      EXCEPTION WHEN foreign_key_violation THEN
        -- Ainda tem filho pendurado. Volta para a fila.
        v_proximas := v_proximas || v_tabela;
      END;
    END LOOP;

    IF array_length(v_proximas, 1) = array_length(v_pendentes, 1) THEN
      RAISE EXCEPTION 'Não foi possível apagar: as tabelas % dependem umas das outras em ciclo.',
        array_to_string(v_proximas, ', ')
        USING ERRCODE = 'foreign_key_violation';
    END IF;

    v_pendentes := v_proximas;
  END LOOP;

  -- ── O segredo do Token do emissor, já sem a linha que o apontava ──
  IF array_length(v_segredos, 1) IS NOT NULL THEN
    DELETE FROM vault.secrets WHERE id = ANY (v_segredos);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_total    := v_total + v_n;
    v_contagem := v_contagem || jsonb_build_object('segredos_do_emissor', v_n);
  END IF;

  -- ── As tabelas sem `tenant_id` que guardam identificador ─────────
  -- Nenhuma das duas é dado de negócio: são o controle de tentativas de
  -- senha. Mas guardam o e-mail de login e o id da conta das pessoas deste
  -- estabelecimento, então ficariam como rastro depois da eliminação.
  -- `planos`, `planos_modulos` e `addons` são catálogo da plataforma, iguais
  -- para todo mundo, e por isso não entram.
  IF array_length(v_emails, 1) IS NOT NULL THEN
    DELETE FROM public.login_tentativas WHERE email = ANY (v_emails);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_total    := v_total + v_n;
    v_contagem := v_contagem || jsonb_build_object('login_tentativas', v_n);
  END IF;

  IF array_length(v_auth_ids, 1) IS NOT NULL THEN
    DELETE FROM public.senha_admin_tentativas WHERE auth_id = ANY (v_auth_ids);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_total    := v_total + v_n;
    v_contagem := v_contagem || jsonb_build_object('senha_admin_tentativas', v_n);

    -- ── As contas de acesso ────────────────────────────────────────
    -- Por último entre os dados das pessoas: enquanto `public.users`
    -- existia, o `ON DELETE SET NULL` do `auth_id` teria apagado o vínculo
    -- e deixado a conta órfã em `auth.users`, viva e capaz de logar.
    -- Apagar a linha de `auth.users` leva junto identidades, sessões e
    -- refresh tokens, que são cascata dela.
    DELETE FROM auth.users WHERE id = ANY (v_auth_ids);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_total    := v_total + v_n;
    v_contagem := v_contagem || jsonb_build_object('auth.users', v_n);
  END IF;

  -- ── O cadastro do estabelecimento, por fim ───────────────────────
  DELETE FROM public.tenants WHERE id = p_tenant_id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_total    := v_total + v_n;
  v_contagem := v_contagem || jsonb_build_object('tenants', v_n);

  RETURN jsonb_build_object(
    'ok',              true,
    'tenant_id',       p_tenant_id,
    'nome',            v_tenant.nome,
    'slug',            v_tenant.slug,
    'apagado_em',      now(),
    'total_de_linhas', v_total,
    'linhas',          v_contagem
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.apagar_dados_estabelecimento(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apagar_dados_estabelecimento(uuid, text) TO authenticated, service_role;

-- ══════════════════════════════════════════════════════════════════
-- Conferência ao vivo: aborta se faltar ponta. Não escreve dado.
-- ══════════════════════════════════════════════════════════════════
DO $conf$
DECLARE
  v_fn  text;
  v_def text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'tenant_fiscal_config' AND column_name = 'provedor'
       AND is_nullable = 'NO' AND column_default LIKE '''sefaz''%'
  ) THEN
    RAISE EXCEPTION 'Provedor fiscal: a coluna tenant_fiscal_config.provedor não ficou NOT NULL com padrão sefaz.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'tenant_fiscal_provedor_protegido'
                    AND tgrelid = 'public.tenant_fiscal_config'::regclass AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'Provedor fiscal: falta o gatilho que protege o provedor.';
  END IF;

  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.tenant_provedor_fiscal'::regclass) THEN
    RAISE EXCEPTION 'Provedor fiscal: tenant_provedor_fiscal está sem RLS.';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'tenant_provedor_fiscal') THEN
    RAISE EXCEPTION 'Provedor fiscal: tenant_provedor_fiscal não pode ter policy (só o servidor usa).';
  END IF;
  IF has_table_privilege('anon', 'public.tenant_provedor_fiscal', 'SELECT, INSERT, UPDATE, DELETE')
     OR has_table_privilege('authenticated', 'public.tenant_provedor_fiscal', 'SELECT, INSERT, UPDATE, DELETE') THEN
    RAISE EXCEPTION 'Provedor fiscal: anon ou authenticated têm permissão em tenant_provedor_fiscal.';
  END IF;

  FOREACH v_fn IN ARRAY ARRAY[
    'public.fiscal_gravar_provedor_empresa(uuid, text, text, text, text, smallint, uuid)',
    'public.fiscal_ler_token_provedor(uuid)'
  ] LOOP
    IF has_function_privilege('authenticated', v_fn, 'EXECUTE') OR has_function_privilege('anon', v_fn, 'EXECUTE')
       OR NOT has_function_privilege('service_role', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'Provedor fiscal: % tem de ser só do service_role.', v_fn;
    END IF;
  END LOOP;

  FOREACH v_fn IN ARRAY ARRAY[
    'public.fiscal_gravar_provedor_empresa(uuid, text, text, text, text, smallint, uuid)',
    'public.fiscal_ler_token_provedor(uuid)',
    'public.fiscal_definir_provedor(uuid, text)',
    'public.fiscal_situacao_provedor()',
    'public.fiscal_situacao_provedores_plataforma()'
  ] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid = v_fn::regprocedure AND prosecdef
                      AND proconfig @> ARRAY['search_path=""']) THEN
      RAISE EXCEPTION 'Provedor fiscal: % tem de ser SECURITY DEFINER com search_path vazio.', v_fn;
    END IF;
    IF has_function_privilege('anon', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'Provedor fiscal: visitante sem login executa %.', v_fn;
    END IF;
  END LOOP;

  FOREACH v_fn IN ARRAY ARRAY[
    'public.fiscal_definir_provedor(uuid, text)',
    'public.fiscal_situacao_provedor()',
    'public.fiscal_situacao_provedores_plataforma()'
  ] LOOP
    IF NOT has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'Provedor fiscal: % tem de ser chamável por quem está logado (a guarda fica dentro).', v_fn;
    END IF;
  END LOOP;

  SELECT regexp_replace(pg_get_functiondef('public.apagar_dados_estabelecimento(uuid, text)'::regprocedure), '--.*', '', 'gn')
    INTO v_def;
  IF position('FROM public.tenant_provedor_fiscal' in v_def) = 0
     OR position('DELETE FROM vault.secrets WHERE id = ANY (v_segredos)' in v_def) = 0
     OR position('public.is_super_admin() IS NOT TRUE' in v_def) = 0
     OR position('DELETE FROM public.senha_admin_tentativas' in v_def) = 0 THEN
    RAISE EXCEPTION 'Provedor fiscal: apagar_dados_estabelecimento perdeu uma ponta (segredo do emissor ou trava antiga).';
  END IF;
END
$conf$;

SELECT public.vigia_aceitar('20270240_provedor_fiscal');
