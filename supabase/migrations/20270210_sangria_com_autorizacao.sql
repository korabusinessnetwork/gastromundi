-- ══════════════════════════════════════════════════════════════════
-- 20270210 · Sangria e suprimento registrados pelo banco, com a senha do
--            gerente conferida ali (TD036, segunda parte), e o acerto da
--            senha de gerência sem apagar as falhas (TD043). Rodada 208.
--
-- O DEFEITO (TD036, segunda parte)
-- A janela Movimentar dinheiro do caixa pedia a senha de um gerente para a
-- sangria acima do limite do estabelecimento, mas só na tela: o app conferia
-- a senha (verificar_senha_admin) e depois fazia o INSERT direto em
-- caixa_movimentos, com `autor` e `autorizado_por` em texto livre vindos do
-- app e `sessao_aberta_em` da memória da aba. O banco (20260916, precisão em
-- 20261203) só conferia o tipo e o valor > 0. Pela API, o caixa gravava
-- qualquer sangria, com qualquer autor e qualquer "autorizado por", sem
-- senha nenhuma, e até com o caixa fechado.
--
-- A CORREÇÃO, no desenho do TD035 e da rodada 207 (20270203 e 20270209)
-- 1. registrar_movimento_caixa(tipo, valor, motivo, senha) registra o
--    movimento como dono, conferindo nesta ordem:
--      cargo: admin, gerente ou caixa, os mesmos da barra lateral
--        (CARGOS_MOVIMENTO_CAIXA) e da regra de INSERT da tabela (42501), e
--        o cadastro do login neste estabelecimento;
--      mensalidade: estabelecimento bloqueado é recusado (42501), com a
--        frase das outras funções;
--      tipo: 'sangria' ou 'suprimento' (22023);
--      valor: vazio, NaN e infinito recusados; arredondado em centavos como
--        o app (round2); maior que zero e dentro de numeric(12,2) (22023);
--      motivo: aparado como o app apara, com pelo menos 3 letras
--        (MOTIVO_MIN) e no máximo 60 (o teto da caixa de texto da janela,
--        que é também o corte que o app sempre fez ao gravar) (22023);
--      caixa: aberto, lido do banco (config 'caixa_aberto' deste
--        estabelecimento); fechado é recusado com o código próprio GMC04; a
--        sessão gravada é a que o banco tem ('sessao_aberta_em'), não a da
--        memória da aba;
--      limite: 'limite_sangria' deste estabelecimento; ausente, zero,
--        negativo ou ilegível cai no padrão do app, R$ 200,00
--        (limiteSangriaValido), e a comparação é a do app (valor > limite);
--      senha: por último, só na sangria acima do limite.
--    Acima do limite, com a senha, quem autorizou é o gerente ou admin ativo
--    do estabelecimento dono dela (autorizador_pela_senha), para qualquer
--    cargo. Sem senha, o caixa é recusado (a resposta "senha_necessaria",
--    com o limite, para a janela abrir o campo da senha); gerente e admin
--    ativos no cadastro passam, com o próprio nome em `autorizado_por`: é o
--    pagamento de entregador do delivery, que só a gerência faz e não pede
--    senha (decisão do integrador da rodada; a exigência de a gerência
--    digitar a senha, decisão do dono, é da janela de Movimentar dinheiro).
--    A SENHA ERRADA DEVOLVE A RECUSA, NÃO LEVANTA ERRO, como no TD035: um
--    RAISE desfaria a falha contada, e o limite de tentativas deixaria de
--    valer por aqui.
--    `autor` é o usuário de login do cadastro (o mesmo formato que o app
--    gravava, currentUser.username); o "autorizado por" que o app mandava
--    deixa de existir no banco. A conta do dinheiro na gaveta continua só na
--    tela (vai para o backlog). Devolve a linha gravada, com as colunas que a
--    tela e o comprovante usam.
--
-- 2. O gatilho caixa_movimento_so_pela_funcao recusa ao usuário comum
--    (current_user 'authenticated' ou 'anon') o INSERT direto em
--    caixa_movimentos. Dentro da função acima current_user é o dono, e ela
--    passa; o servidor e o dono do banco seguem livres. A função do gatilho
--    NÃO é SECURITY DEFINER (molde da 20270203). UPDATE e DELETE continuam
--    negados pela falta de regra (20260916).
--
-- 3. TD043 (decisão do dono, 2026-12-18): acertar a senha de gerência
--    apagava as falhas (DELETE em senha_admin_tentativas), na
--    verificar_senha_admin (vigente na 20270105) e na autorizador_pela_senha
--    (20270209). Quem já sabia uma senha de gerência intercalava acertos e
--    chutes e nunca chegava ao bloqueio. Agora o acerto não apaga nada: as 5
--    falhas por minuto só recomeçam quando a janela de 1 minuto vence. As
--    duas funções são as vigentes linha a linha, fora isso e fora a linha
--    de tentativas criada antes da conferência (sem ela, chamadas ao mesmo
--    tempo na primeira rajada de uma conta passavam do limite). A outra função
--    que mexe na tabela, apagar_dados_estabelecimento (20270111), apaga as
--    linhas das contas de um estabelecimento que sai, e não é um acerto.
--
-- Nenhuma regra nem permissão de tabela nova. O app novo cai no caminho de
-- antes quando a função ainda não existe; o app velho (aberto antes do
-- deploy) deixa de registrar movimento e de pagar entregador depois desta
-- migration, até recarregar, porque o INSERT direto passa a ser recusado.
--
-- Idempotente: CREATE OR REPLACE e DROP TRIGGER IF EXISTS. RODAR
-- MANUALMENTE no SQL Editor, depois do deploy do app.
-- ══════════════════════════════════════════════════════════════════

-- ── 3. TD043: o acerto não apaga as falhas ─────────────────────────
-- A verificar_senha_admin da 20270105, linha a linha, sem o ramo do acerto.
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

  -- 5 falhas por janela de 1 minuto por usuário. O acerto não apaga as
  -- falhas (TD043): a janela só recomeça quando vence.
  -- A linha existe antes da conferência (integração da rodada 208): sem ela,
  -- o FOR UPDATE abaixo não travava nada e chamadas ao mesmo tempo, na
  -- primeira rajada de uma conta, conferiam a senha antes de qualquer falha
  -- gravada. Agora elas esperam umas pelas outras aqui.
  INSERT INTO public.senha_admin_tentativas (auth_id, falhas, janela_inicio)
  VALUES (v_caller, 0, now())
  ON CONFLICT (auth_id) DO NOTHING;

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

  IF NOT v_ok THEN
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

-- A autorizador_pela_senha da 20270209, linha a linha, sem o ramo do acerto.
CREATE OR REPLACE FUNCTION public.autorizador_pela_senha(p_senha text)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_falhas integer := 0;
  v_inicio timestamptz;
  v_nome   text;
BEGIN
  IF v_caller IS NULL THEN
    RETURN NULL;
  END IF;

  IF p_senha IS NULL OR length(trim(p_senha)) = 0 THEN
    RETURN NULL;
  END IF;

  -- O mesmo limite da verificar_senha_admin, na mesma tabela: as tentativas
  -- por aqui e por lá somam no mesmo minuto, e o acerto não apaga as falhas
  -- (TD043).
  -- A linha existe antes da conferência (integração da rodada 208): sem ela,
  -- o FOR UPDATE abaixo não travava nada e chamadas ao mesmo tempo, na
  -- primeira rajada de uma conta, conferiam a senha antes de qualquer falha
  -- gravada. Agora elas esperam umas pelas outras aqui.
  INSERT INTO public.senha_admin_tentativas (auth_id, falhas, janela_inicio)
  VALUES (v_caller, 0, now())
  ON CONFLICT (auth_id) DO NOTHING;

  SELECT falhas, janela_inicio INTO v_falhas, v_inicio
  FROM public.senha_admin_tentativas
  WHERE auth_id = v_caller
  FOR UPDATE;

  IF FOUND AND v_inicio > now() - interval '1 minute' AND v_falhas >= 5 THEN
    RAISE EXCEPTION 'Muitas tentativas de senha. Aguarde um minuto e tente novamente.';
  END IF;

  -- Duas contas de gerência com a mesma senha: vale a cadastrada primeiro.
  SELECT COALESCE(NULLIF(btrim(pu.name), ''), pu.username) INTO v_nome
  FROM public.users pu
  JOIN auth.users au ON au.id = pu.auth_id
  WHERE pu.role     IN ('admin', 'gerente')
    AND pu.active    = true
    AND pu.tenant_id = public.tenant_atual_id()
    AND au.encrypted_password = crypt(p_senha, au.encrypted_password)
  ORDER BY pu.id
  LIMIT 1;

  IF v_nome IS NULL THEN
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

  RETURN v_nome;
END;
$$;

-- Só as funções que conferem a senha chamam (elas rodam como dono). Nenhum
-- login a executa direto: ela diria de quem é uma senha.
REVOKE ALL ON FUNCTION public.autorizador_pela_senha(text) FROM PUBLIC, anon, authenticated, service_role;

-- ── 1. Registrar sangria e suprimento ─────────────────────────────
CREATE OR REPLACE FUNCTION public.registrar_movimento_caixa(p_tipo text, p_valor numeric, p_motivo text, p_senha text DEFAULT NULL)
RETURNS json
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_tenant      uuid := public.tenant_atual_id();
  v_motivo      text := regexp_replace(coalesce(p_motivo, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g');
  v_valor       numeric;
  v_autor       text;
  v_quem        text;
  v_gerencia    boolean;
  v_aberto      jsonb;
  v_sessao_cfg  jsonb;
  v_sessao      timestamptz;
  v_limite_cfg  jsonb;
  v_texto       text;
  v_limite      numeric;
  v_autorizador text;
  v_linha       public.caixa_movimentos%ROWTYPE;
BEGIN
  IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') NOT IN ('admin', 'gerente', 'caixa') THEN
    RAISE EXCEPTION 'Seu usuário não pode movimentar o dinheiro do caixa.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Quem registra é o cadastro do login neste estabelecimento: o autor é o
  -- usuário (a mesma chave do registro de atividades, como o app gravava), e
  -- o nome vai para "autorizado por" quando a gerência paga sem senha.
  SELECT u.username, COALESCE(NULLIF(btrim(u.name), ''), u.username),
         u.role IN ('gerente', 'admin') AND u.active IS TRUE
    INTO v_autor, v_quem, v_gerencia
    FROM public.users u
   WHERE u.auth_id = auth.uid()
     AND u.tenant_id = v_tenant
     AND u.active IS TRUE
     AND u.role IN ('admin', 'gerente', 'caixa')
   ORDER BY u.id
   LIMIT 1;
  IF v_autor IS NULL THEN
    RAISE EXCEPTION 'Seu usuário não pode movimentar o dinheiro do caixa.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_tipo IS NULL OR p_tipo NOT IN ('sangria', 'suprimento') THEN
    RAISE EXCEPTION 'Escolha se é uma retirada ou um reforço de troco.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- O numeric do Postgres aceita NaN e infinito; a janela não.
  IF p_valor IS NULL OR p_valor = 'NaN'::numeric OR p_valor IN ('Infinity'::numeric, '-Infinity'::numeric) THEN
    RAISE EXCEPTION 'Digite quanto está saindo ou entrando.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- Em centavos, como o round2 do app, e dentro de numeric(12,2) (20261203).
  v_valor := round(p_valor, 2);
  IF v_valor <= 0 THEN
    RAISE EXCEPTION 'O valor precisa ser maior que zero.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_valor > 9999999999.99 THEN
    RAISE EXCEPTION 'O valor passa do máximo que o caixa registra.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF char_length(v_motivo) < 3 THEN
    RAISE EXCEPTION 'Escreva o motivo, é ele que aparece na conferência do caixa.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF char_length(v_motivo) > 60 THEN
    RAISE EXCEPTION 'O motivo passa de 60 letras.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- O caixa aberto e a sessão como o banco tem agora, e não como a aba lembra.
  -- O app lê aberto como true ou "true" (estadoDoCaixaDaConfig).
  SELECT c.value INTO v_aberto
    FROM public.config c
   WHERE c.tenant_id = v_tenant
     AND c.key = 'caixa_aberto';
  IF v_aberto IS DISTINCT FROM 'true'::jsonb AND v_aberto IS DISTINCT FROM '"true"'::jsonb THEN
    RAISE EXCEPTION 'O caixa está fechado, abra o caixa antes de movimentar dinheiro.'
      USING ERRCODE = 'GMC04';
  END IF;

  SELECT c.value INTO v_sessao_cfg
    FROM public.config c
   WHERE c.tenant_id = v_tenant
     AND c.key = 'sessao_aberta_em';
  IF jsonb_typeof(v_sessao_cfg) = 'string' THEN
    BEGIN
      v_sessao := (v_sessao_cfg #>> '{}')::timestamptz;
    EXCEPTION WHEN OTHERS THEN
      v_sessao := NULL;
    END;
  END IF;

  -- O limite do estabelecimento, lido como o app lê (limiteSangriaValido):
  -- número, ou texto de número; o resto, zero, negativo e o que passa do
  -- maior número do navegador caem no padrão.
  SELECT c.value INTO v_limite_cfg
    FROM public.config c
   WHERE c.tenant_id = v_tenant
     AND c.key = 'limite_sangria';
  IF jsonb_typeof(v_limite_cfg) = 'number' THEN
    v_limite := (v_limite_cfg #>> '{}')::numeric;
  ELSIF jsonb_typeof(v_limite_cfg) = 'string' THEN
    v_texto := regexp_replace(v_limite_cfg #>> '{}', '^[[:space:]]+|[[:space:]]+$', '', 'g');
    IF v_texto ~ '^[+-]?([0-9]+[.]?[0-9]*|[.][0-9]+)([eE][+-]?[0-9]+)?$' THEN
      BEGIN
        v_limite := v_texto::numeric;
      EXCEPTION WHEN OTHERS THEN
        v_limite := NULL;
      END;
    END IF;
  END IF;
  IF v_limite IS NULL OR v_limite <= 0 OR v_limite > 1.7976931348623157e308 THEN
    v_limite := 200;
  ELSE
    v_limite := round(v_limite, 2);
  END IF;

  -- Por último, na sangria acima do limite ou quando a senha vem (a aba com
  -- um limite menor que o do banco pede a senha, e a senha pedida é sempre
  -- conferida e gravada; revisão de segurança da rodada 208), para as recusas
  -- acima não gastarem tentativa. A errada devolve em vez de levantar erro: o
  -- erro desfaria a falha contada.
  IF p_tipo = 'sangria'
     AND (v_valor > v_limite OR NULLIF(btrim(coalesce(p_senha, '')), '') IS NOT NULL) THEN
    IF NULLIF(btrim(coalesce(p_senha, '')), '') IS NULL THEN
      -- Sem senha: só a gerência ativa passa, com o próprio nome (o pagamento
      -- de entregador). O caixa recebe o limite, para a janela pedir a senha.
      IF v_gerencia THEN
        v_autorizador := v_quem;
      ELSE
        RETURN json_build_object(
          'registrado', false,
          'recusa', 'senha_necessaria',
          'mensagem', 'Retirada acima do limite precisa da senha de um gerente ou admin.',
          'limite', v_limite
        );
      END IF;
    ELSE
      v_autorizador := public.autorizador_pela_senha(p_senha);
      IF v_autorizador IS NULL THEN
        RETURN json_build_object(
          'registrado', false,
          'recusa', 'senha_incorreta',
          'mensagem', 'Senha incorreta. Só gerente ou admin pode autorizar a retirada.'
        );
      END IF;
    END IF;
  END IF;

  INSERT INTO public.caixa_movimentos (tenant_id, tipo, valor, motivo, autor, autorizado_por, sessao_aberta_em)
  VALUES (v_tenant, p_tipo, v_valor, v_motivo, v_autor, v_autorizador, v_sessao)
  RETURNING * INTO v_linha;

  RETURN json_build_object(
    'registrado', true,
    'movimento', json_build_object(
      'id', v_linha.id,
      'tipo', v_linha.tipo,
      'valor', v_linha.valor,
      'motivo', v_linha.motivo,
      'autor', v_linha.autor,
      'autorizado_por', v_linha.autorizado_por,
      'created_at', v_linha.created_at
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_movimento_caixa(text, numeric, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_movimento_caixa(text, numeric, text, text) TO authenticated;

-- ── 2. O gatilho: usuário comum não grava movimento direto ────────
CREATE OR REPLACE FUNCTION public.caixa_movimento_so_pela_funcao()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- Dentro da registrar_movimento_caixa, do servidor e do dono do banco,
  -- current_user não é o do app, e eles passam. O token não decide: dentro da
  -- função ele continua dizendo 'authenticated'.
  IF current_user IN ('authenticated', 'anon') THEN
    RAISE EXCEPTION 'Este aparelho está com uma versão antiga do sistema. Recarregue a página e tente de novo.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS caixa_movimento_so_pela_funcao ON public.caixa_movimentos;
CREATE TRIGGER caixa_movimento_so_pela_funcao
  BEFORE INSERT ON public.caixa_movimentos
  FOR EACH ROW EXECUTE FUNCTION public.caixa_movimento_so_pela_funcao();

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270210_sangria_com_autorizacao');
