-- ══════════════════════════════════════════════════════════════════
-- 20270211 · Entrada e ajuste do saldo do estoque com a senha do gerente
--            conferida no banco (TD036, terceira parte). Rodada 209.
--
-- O DEFEITO
-- A tela Estoque do computador pedia a senha de um gerente ou admin para
-- liberar a entrada de mercadoria e o ajuste do saldo, mas só na tela: o app
-- conferia a senha (verificar_senha_admin) e ligava um estado dele. Depois, a
-- entrada ia pela entrada_estoque e o ajuste do saldo por upsert direto em
-- public.estoque, que as regras estoque_insert_caixa_gerencia e
-- estoque_update_caixa_gerencia aceitam de caixa, gerente e admin sem senha
-- nenhuma. A contagem pelo celular gravava o saldo absoluto sem senha. Pela
-- API, qualquer caixa gravava o saldo que quisesse, sem rastro de quem.
--
-- A CORREÇÃO, no desenho do TD035 e das rodadas 207 e 208
-- 1. estoque_liberacoes guarda, por login e estabelecimento, quem liberou (o
--    gerente ou admin dono da senha) e até quando. RLS ligada, com a
--    RESTRICTIVE de isolamento e nenhuma regra de acesso: só as funções abaixo
--    leem e escrevem (como senha_admin_tentativas).
-- 2. estoque_ajustes é a trilha: cada entrada e cada ajuste do saldo, com o
--    produto, o quanto, o saldo antes e depois, quem ajustou (o login) e quem
--    liberou (o dono da senha). Só as funções escrevem; lê quem já lê o
--    histórico do estoque (gerente e admin), no próprio estabelecimento.
-- 3. estoque_quem_ajusta() confere, nesta ordem, o cargo do token (admin,
--    gerente ou caixa), o cadastro ativo do login neste estabelecimento com um
--    desses cargos (como a registrar_movimento_caixa), a permissão Estoque
--    lida do cadastro como o app lê (a do funcionário em users.permissions, se
--    a chave existe; senão a do cargo em role_permissions; senão o padrão:
--    gerente e admin sim, caixa não; molde da pode_ver_clientes, 20270117) e a
--    mensalidade. Devolve o usuário de login. Não é chamável pela API.
-- 4. liberar_estoque(senha): as conferências acima e, por último, a senha pela
--    estoque_autorizador_pela_senha: a autorizador_pela_senha vigente (20270210:
--    o gerente ou admin ativo do estabelecimento dono dela, com o limite de
--    tentativas, e o acerto sem apagar as falhas) com um filtro a mais, só
--    conta quem tem a permissão Estoque (decisão do dono, integração da
--    rodada 209). A senha de gerência sem a permissão recebe a mesma resposta
--    da errada e conta no mesmo limite. A errada DEVOLVE a recusa, não levanta
--    erro: um RAISE desfaria a falha contada. A certa grava a liberação por 15
--    minutos, com o nome e o login de quem deu a senha, e devolve quem liberou
--    e até quando. Gerente e admin logados também digitam a senha (decisão do
--    dono).
-- 5. bloquear_estoque() apaga a liberação do próprio login.
-- 6. ajustar_estoque(produto, modo, quantidade, op_id): as mesmas
--    conferências; modo 'entrada' (soma) ou 'saldo' (grava o absoluto);
--    quantidade sem vazio, NaN nem infinito, até 1 bilhão, entrada maior que
--    zero e saldo não negativo (a 20260901 recusava NaN e o que não passa de
--    zero);
--    produto deste estabelecimento; a mesma chave (op_id) já gravada devolve o
--    saldo de agora sem gravar de novo; por último, a liberação deste login
--    neste estabelecimento ainda no prazo (senão o código próprio GME01, com a
--    frase que leva a digitar a senha de novo), e quem liberou ainda ativo,
--    gerente ou admin, neste estabelecimento e com a permissão Estoque (senão
--    o mesmo GME01; integração da rodada 209). Grava com a linha travada,
--    deixa a trilha e renova o prazo.
-- 7. importar_estoque(itens): a planilha de estoque de Configurações, Importar
--    (aba só da admin) gravava saldo e mínimo por upsert direto com o login da
--    admin. Passa a ser uma função própria, só para a admin ativa no cadastro,
--    com a mensalidade em dia, sem senha (a admin é quem cadastra as senhas, e
--    a aba já é só dela), e com a trilha: quem importou é também quem
--    autorizou. Lotes de 1 a 500 linhas; uma linha ruim derruba o lote.
-- 8. O gatilho estoque_saldo_so_pela_funcao recusa ao usuário comum
--    (current_user 'authenticated' ou 'anon') mudar o saldo pelo caminho
--    direto: INSERT com saldo diferente de zero, UPDATE da coluna do saldo ou
--    do produto da linha (a troca leva o saldo de um produto para outro) e
--    DELETE de linha com saldo. O mínimo continua livre (não muda o saldo,
--    decisão do integrador) e a linha nasce com zero (o cadastro de produto).
--    Dentro das funções SECURITY DEFINER (ajustar_estoque, importar_estoque,
--    baixar_estoque da venda, da fila e do delivery, entrada_estoque da
--    devolução e da nota fiscal), do servidor, do dono do banco e da cascata
--    da exclusão de produto, current_user não é o do app, e elas passam. A
--    função do gatilho NÃO é SECURITY DEFINER (molde da 20270203).
-- 9. Saldo e mínimo só com número de verdade (revisão de segurança da rodada,
--    B-01): o numeric do Postgres aceita NaN e infinito, e em numeric o NaN é
--    maior que qualquer número, então a CHECK quantidade >= 0 deixava os dois
--    passarem. A baixar_estoque (aberta ao caixa até o TD037) não confere a
--    quantidade e gravava NaN ou infinito no saldo; o mínimo direto aceitava
--    NaN; a entrada somava sobre o saldo NaN. Uma CHECK por coluna, em
--    public.estoque e em public.estoque_subprodutos, recusa os dois. Validada:
--    produção, lida antes, tinha 291 linhas de estoque e nenhuma com NaN ou
--    infinito, e nenhuma de subproduto.
--
-- RESÍDUOS (TD037): a entrada_estoque continua aberta ao caixa, porque a
-- devolução do cancelamento de venda a usa (decisão 6 do dono), e a
-- baixar_estoque também; pela API, o caixa ainda soma e baixa o saldo por
-- elas, sem senha e sem trilha.
--
-- Nenhuma regra nova em public.estoque. O app novo cai no caminho de antes
-- quando estas funções ainda não existem; o app velho (aberto antes do
-- deploy) deixa de ajustar o saldo e de importar a planilha de estoque depois
-- desta migration, até recarregar, porque o upsert direto passa a ser
-- recusado (a entrada pela entrada_estoque continua).
--
-- Idempotente: CREATE TABLE IF NOT EXISTS, CREATE OR REPLACE, DROP ... IF
-- EXISTS (as CHECKs saem e entram de novo). RODAR MANUALMENTE no SQL Editor,
-- depois do deploy do app.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. As liberações ──────────────────────────────────────────────
-- autorizador_auth_id é o login de quem deu a senha: cada ajuste confere de
-- novo que ele ainda pode liberar (integração da rodada 209).
CREATE TABLE IF NOT EXISTS public.estoque_liberacoes (
  tenant_id           uuid        NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  auth_id             uuid        NOT NULL,
  autorizado_por      text        NOT NULL,
  autorizador_auth_id uuid        NOT NULL,
  liberado_em         timestamptz NOT NULL DEFAULT now(),
  liberado_ate        timestamptz NOT NULL,
  PRIMARY KEY (tenant_id, auth_id)
);

ALTER TABLE public.estoque_liberacoes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.estoque_liberacoes FROM PUBLIC, anon, authenticated, service_role;

DROP POLICY IF EXISTS estoque_liberacoes_tenant_isolation ON public.estoque_liberacoes;
CREATE POLICY estoque_liberacoes_tenant_isolation ON public.estoque_liberacoes AS RESTRICTIVE FOR ALL
  USING (tenant_id = public.tenant_atual_id())
  WITH CHECK (tenant_id = public.tenant_atual_id());

COMMENT ON TABLE public.estoque_liberacoes IS
  'Liberação do estoque por login e estabelecimento (20270211): quem liberou com a senha e até quando. Só liberar_estoque, ajustar_estoque e bloquear_estoque leem e escrevem.';

-- ── 2. A trilha ───────────────────────────────────────────────────
-- produto_id sem chave estrangeira de propósito: a trilha fica quando o
-- produto é excluído, com o nome que ele tinha.
CREATE TABLE IF NOT EXISTS public.estoque_ajustes (
  id             bigserial   PRIMARY KEY,
  tenant_id      uuid        NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  produto_id     bigint      NOT NULL,
  produto_nome   text        NOT NULL,
  modo           text        NOT NULL CHECK (modo IN ('entrada', 'saldo', 'importacao')),
  quantidade     numeric     NOT NULL,
  saldo_antes    numeric     NOT NULL,
  saldo_depois   numeric     NOT NULL,
  ajustado_por   text        NOT NULL,
  autorizado_por text        NOT NULL,
  op_id          uuid,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS estoque_ajustes_op_idx ON public.estoque_ajustes (tenant_id, op_id);
CREATE INDEX IF NOT EXISTS estoque_ajustes_tenant_data_idx ON public.estoque_ajustes (tenant_id, created_at DESC);

ALTER TABLE public.estoque_ajustes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.estoque_ajustes FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.estoque_ajustes TO authenticated;

DROP POLICY IF EXISTS estoque_ajustes_select_gerencia ON public.estoque_ajustes;
CREATE POLICY estoque_ajustes_select_gerencia ON public.estoque_ajustes FOR SELECT
  USING ((auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('gerente', 'admin'));

DROP POLICY IF EXISTS estoque_ajustes_tenant_isolation ON public.estoque_ajustes;
CREATE POLICY estoque_ajustes_tenant_isolation ON public.estoque_ajustes AS RESTRICTIVE FOR ALL
  USING (tenant_id = public.tenant_atual_id())
  WITH CHECK (tenant_id = public.tenant_atual_id());

COMMENT ON TABLE public.estoque_ajustes IS
  'Trilha das entradas e ajustes do saldo do estoque (20270211): quem ajustou e quem liberou com a senha. Só ajustar_estoque e importar_estoque escrevem; gerente e admin leem.';

-- ── 3. Quem mexe no estoque ──────────────────────────────────────
CREATE OR REPLACE FUNCTION public.estoque_quem_ajusta()
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_tenant  uuid := public.tenant_atual_id();
  v_usuario text;
  v_cargo   text;
  v_pessoa  jsonb;
  v_matriz  jsonb;
  v_pode    boolean;
BEGIN
  IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') NOT IN ('admin', 'gerente', 'caixa') THEN
    RAISE EXCEPTION 'Seu usuário não pode mexer no estoque.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- O cadastro do login neste estabelecimento, ativo e com um desses cargos:
  -- o funcionário desligado ou rebaixado, com o token ainda valendo, não passa.
  SELECT u.username, u.role, u.permissions
    INTO v_usuario, v_cargo, v_pessoa
    FROM public.users u
   WHERE u.auth_id = auth.uid()
     AND u.tenant_id = v_tenant
     AND u.active IS TRUE
     AND u.role IN ('admin', 'gerente', 'caixa')
   ORDER BY u.id
   LIMIT 1;
  IF v_usuario IS NULL THEN
    RAISE EXCEPTION 'Seu usuário não pode mexer no estoque.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- A permissão Estoque, como o app lê (mesclarPermissoes): a do funcionário,
  -- quando a chave existe; senão a do cargo neste estabelecimento; senão o
  -- padrão do cargo (roles.js).
  SELECT r.permissions INTO v_matriz
    FROM public.role_permissions r
   WHERE r.tenant_id = v_tenant
     AND r.role = v_cargo;
  IF jsonb_typeof(v_pessoa) = 'object' AND v_pessoa ? 'estoque' THEN
    v_pode := v_pessoa ->> 'estoque' = 'true';
  ELSIF jsonb_typeof(v_matriz) = 'object' AND v_matriz ? 'estoque' THEN
    v_pode := v_matriz ->> 'estoque' = 'true';
  ELSE
    v_pode := v_cargo IN ('admin', 'gerente');
  END IF;
  IF v_pode IS NOT TRUE THEN
    RAISE EXCEPTION 'Seu usuário não tem a permissão Estoque. O dono pode liberar em Configurações, Usuários.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN v_usuario;
END;
$$;

-- Só as funções do estoque chamam (elas rodam como dono).
REVOKE ALL ON FUNCTION public.estoque_quem_ajusta() FROM PUBLIC, anon, authenticated, service_role;

-- ── 3b. Quem pode dar a senha do estoque ──────────────────────────
-- Decisão do dono (integração da rodada 209): a permissão Estoque vale também
-- para quem DÁ a senha. É a autorizador_pela_senha vigente (20270210) linha a
-- linha: a mesma tabela de tentativas, a linha criada antes da conferência, o
-- acerto que não apaga as falhas, a mesma recusa de muitas tentativas e a
-- regra fixa pelo menor users.id. A diferença é um filtro: só contam como
-- candidatos os gerentes e admins com a permissão Estoque, lida como a
-- estoque_quem_ajusta lê (a do funcionário, senão a do cargo neste
-- estabelecimento, senão o padrão). A senha que só bate com quem não tem a
-- permissão cai no ramo da falha: a mesma resposta da errada, contando no
-- mesmo limite. Sem isso, a janela do estoque diria quais senhas são de
-- gerência, e elas servem no cancelamento e na sangria.
-- Devolve o users.id do dono da senha: a liberar_estoque lê dele o nome e o
-- login.
CREATE OR REPLACE FUNCTION public.estoque_autorizador_pela_senha(p_senha text)
RETURNS bigint
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_falhas integer := 0;
  v_inicio timestamptz;
  v_id     bigint;
BEGIN
  IF v_caller IS NULL THEN
    RETURN NULL;
  END IF;

  IF p_senha IS NULL OR length(trim(p_senha)) = 0 THEN
    RETURN NULL;
  END IF;

  -- O mesmo limite da verificar_senha_admin e da autorizador_pela_senha, na
  -- mesma tabela: as tentativas por aqui e por lá somam no mesmo minuto, e o
  -- acerto não apaga as falhas (TD043). A linha existe antes da conferência,
  -- para chamadas ao mesmo tempo esperarem umas pelas outras no FOR UPDATE.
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

  -- Duas contas de gerência com a mesma senha: vale a cadastrada primeiro,
  -- entre as que têm a permissão Estoque.
  SELECT pu.id INTO v_id
  FROM public.users pu
  JOIN auth.users au ON au.id = pu.auth_id
  LEFT JOIN public.role_permissions rp ON rp.tenant_id = pu.tenant_id AND rp.role = pu.role
  WHERE pu.role     IN ('admin', 'gerente')
    AND pu.active    = true
    AND pu.tenant_id = public.tenant_atual_id()
    AND CASE
          WHEN jsonb_typeof(pu.permissions) = 'object' AND pu.permissions ? 'estoque' THEN pu.permissions ->> 'estoque' = 'true'
          WHEN jsonb_typeof(rp.permissions) = 'object' AND rp.permissions ? 'estoque' THEN rp.permissions ->> 'estoque' = 'true'
          ELSE pu.role IN ('admin', 'gerente')
        END IS TRUE
    AND au.encrypted_password = crypt(p_senha, au.encrypted_password)
  ORDER BY pu.id
  LIMIT 1;

  IF v_id IS NULL THEN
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

  RETURN v_id;
END;
$$;

-- Só a liberar_estoque chama (roda como dono). Nenhum login a executa direto:
-- ela diria de quem é uma senha.
REVOKE ALL ON FUNCTION public.estoque_autorizador_pela_senha(text) FROM PUBLIC, anon, authenticated, service_role;

-- ── 4. Liberar com a senha ───────────────────────────────────────
CREATE OR REPLACE FUNCTION public.liberar_estoque(p_senha text)
RETURNS json
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_tenant           uuid := public.tenant_atual_id();
  v_autorizador_id   bigint;
  v_autorizador      text;
  v_autorizador_auth uuid;
  v_ate              timestamptz;
BEGIN
  PERFORM public.estoque_quem_ajusta();

  -- Sem senha não gasta tentativa: a janela não deixa mandar em branco.
  IF NULLIF(btrim(coalesce(p_senha, '')), '') IS NULL THEN
    RETURN json_build_object(
      'liberado', false,
      'recusa', 'senha_necessaria',
      'mensagem', 'Digite a senha de um gerente ou admin para liberar o estoque.'
    );
  END IF;

  -- Por último, para as recusas acima não gastarem tentativa. A errada
  -- devolve em vez de levantar erro: o erro desfaria a falha contada. A senha
  -- de gerente ou admin sem a permissão Estoque volta igual à errada.
  v_autorizador_id := public.estoque_autorizador_pela_senha(p_senha);
  IF v_autorizador_id IS NULL THEN
    RETURN json_build_object(
      'liberado', false,
      'recusa', 'senha_incorreta',
      'mensagem', 'Senha incorreta. Apenas administrador ou gerente pode liberar.'
    );
  END IF;

  -- O nome vai para a trilha; o login é conferido de novo a cada ajuste.
  SELECT COALESCE(NULLIF(btrim(u.name), ''), u.username), u.auth_id
    INTO v_autorizador, v_autorizador_auth
    FROM public.users u
   WHERE u.id = v_autorizador_id;

  v_ate := now() + interval '15 minutes';
  INSERT INTO public.estoque_liberacoes AS l (tenant_id, auth_id, autorizado_por, autorizador_auth_id, liberado_em, liberado_ate)
  VALUES (v_tenant, auth.uid(), v_autorizador, v_autorizador_auth, now(), v_ate)
  ON CONFLICT (tenant_id, auth_id) DO UPDATE
     SET autorizado_por      = EXCLUDED.autorizado_por,
         autorizador_auth_id = EXCLUDED.autorizador_auth_id,
         liberado_em         = EXCLUDED.liberado_em,
         liberado_ate        = EXCLUDED.liberado_ate;

  RETURN json_build_object(
    'liberado', true,
    'autorizado_por', v_autorizador,
    'ate', v_ate
  );
END;
$$;

REVOKE ALL ON FUNCTION public.liberar_estoque(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.liberar_estoque(text) TO authenticated;

-- ── 5. Bloquear ──────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.bloquear_estoque()
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
BEGIN
  DELETE FROM public.estoque_liberacoes l
   WHERE l.tenant_id = public.tenant_atual_id()
     AND l.auth_id = auth.uid();
END;
$$;

REVOKE ALL ON FUNCTION public.bloquear_estoque() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bloquear_estoque() TO authenticated;

-- ── 6. Dar entrada e ajustar o saldo ──────────────────────────────
CREATE OR REPLACE FUNCTION public.ajustar_estoque(p_produto_id bigint, p_modo text, p_quantidade numeric, p_op_id uuid DEFAULT NULL)
RETURNS json
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_tenant           uuid := public.tenant_atual_id();
  v_usuario          text;
  v_produto          text;
  v_autorizador      text;
  v_autorizador_auth uuid;
  v_antes            numeric;
  v_depois           numeric;
  v_minimo           numeric;
  v_ate              timestamptz;
BEGIN
  v_usuario := public.estoque_quem_ajusta();

  IF p_modo IS NULL OR p_modo NOT IN ('entrada', 'saldo') THEN
    RAISE EXCEPTION 'Escolha se é uma entrada de mercadoria ou um ajuste do saldo.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- O numeric do Postgres aceita NaN e infinito; a tela não. E em numeric o
  -- NaN é maior que qualquer número: passaria por um "> 0" sozinho.
  IF p_quantidade IS NULL OR p_quantidade = 'NaN'::numeric
     OR p_quantidade IN ('Infinity'::numeric, '-Infinity'::numeric) THEN
    RAISE EXCEPTION 'Digite a quantidade.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- A coluna do saldo é numeric sem teto, e o app lê o saldo como número do
  -- JavaScript, que vira infinito depois de 1e308 (ajuste 1 da revisão). Um
  -- bilhão fica muito acima de qualquer estoque e muito abaixo disso. A frase
  -- fala do número digitado: a entrada pode somar o saldo além de 1 bilhão.
  IF p_quantidade > 1000000000 THEN
    RAISE EXCEPTION 'A quantidade passa de 1 bilhão, confira o número digitado.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_modo = 'entrada' AND NOT (p_quantidade > 0) THEN
    RAISE EXCEPTION 'A entrada precisa ser maior que zero.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_modo = 'saldo' AND p_quantidade < 0 THEN
    RAISE EXCEPTION 'O saldo não pode ser negativo.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- A função roda como dono: a RLS de products não vale aqui, o recorte do
  -- estabelecimento tem de ser explícito.
  SELECT p.name INTO v_produto
    FROM public.products p
   WHERE p.id = p_produto_id
     AND p.tenant_id = v_tenant;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Este produto não foi encontrado no estabelecimento. Atualize a tela e tente de novo.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- A mesma gravação reenviada (a resposta se perdeu na queda de conexão)
  -- devolve o saldo de agora sem gravar de novo, mesmo que a liberação já
  -- tenha vencido: ela valia quando gravou.
  IF p_op_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.estoque_ajustes a
     WHERE a.tenant_id = v_tenant
       AND a.op_id = p_op_id
  ) THEN
    SELECT e.quantidade, e.minimo INTO v_depois, v_minimo
      FROM public.estoque e
     WHERE e.produto_id = p_produto_id
       AND e.tenant_id = v_tenant;
    RETURN json_build_object(
      'ajustado', true,
      'repetido', true,
      'quantidade', v_depois,
      'minimo', v_minimo
    );
  END IF;

  -- Por último, a liberação deste login neste estabelecimento, no prazo.
  -- Travada: o bloquear de outra aba espera esta gravação terminar.
  SELECT l.autorizado_por, l.autorizador_auth_id INTO v_autorizador, v_autorizador_auth
    FROM public.estoque_liberacoes l
   WHERE l.tenant_id = v_tenant
     AND l.auth_id = auth.uid()
     AND l.liberado_ate > now()
   FOR UPDATE;
  IF v_autorizador IS NULL THEN
    RAISE EXCEPTION 'A liberação do estoque venceu. Digite a senha de um gerente ou admin de novo.'
      USING ERRCODE = 'GME01';
  END IF;

  -- Quem deu a senha ainda pode liberar, antes de gravar e de renovar
  -- (integração da rodada 209): sem isso, o gerente desligado, rebaixado ou
  -- sem a permissão Estoque depois de liberar seguia renovando a liberação a
  -- cada ajuste e ficando na trilha como quem liberou, sem fim. A mesma
  -- leitura da permissão da estoque_autorizador_pela_senha. A recusa desfaz a
  -- chamada inteira, então a liberação não é apagada aqui: ela para de valer
  -- agora, não renova mais, e a tela que recebe o GME01 a apaga (bloquear).
  IF NOT EXISTS (
    SELECT 1
      FROM public.users pu
      LEFT JOIN public.role_permissions rp ON rp.tenant_id = pu.tenant_id AND rp.role = pu.role
     WHERE pu.auth_id   = v_autorizador_auth
       AND pu.role      IN ('admin', 'gerente')
       AND pu.active    = true
       AND pu.tenant_id = v_tenant
       AND CASE
             WHEN jsonb_typeof(pu.permissions) = 'object' AND pu.permissions ? 'estoque' THEN pu.permissions ->> 'estoque' = 'true'
             WHEN jsonb_typeof(rp.permissions) = 'object' AND rp.permissions ? 'estoque' THEN rp.permissions ->> 'estoque' = 'true'
             ELSE pu.role IN ('admin', 'gerente')
           END IS TRUE
  ) THEN
    RAISE EXCEPTION 'A liberação do estoque venceu. Digite a senha de um gerente ou admin de novo.'
      USING ERRCODE = 'GME01';
  END IF;

  -- A linha do saldo: nasce com zero na primeira vez, e fica travada até o
  -- fim, para duas gravações ao mesmo tempo não se perderem.
  INSERT INTO public.estoque (produto_id, tenant_id)
  VALUES (p_produto_id, v_tenant)
  ON CONFLICT (produto_id) DO NOTHING;

  SELECT e.quantidade INTO v_antes
    FROM public.estoque e
   WHERE e.produto_id = p_produto_id
     AND e.tenant_id = v_tenant
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Não foi possível atualizar o estoque deste produto.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF p_modo = 'entrada' THEN
    v_depois := v_antes + p_quantidade;
  ELSE
    v_depois := p_quantidade;
  END IF;

  UPDATE public.estoque e
     SET quantidade = v_depois,
         updated_at = now()
   WHERE e.produto_id = p_produto_id
     AND e.tenant_id = v_tenant
  RETURNING e.quantidade, e.minimo INTO v_depois, v_minimo;

  INSERT INTO public.estoque_ajustes (tenant_id, produto_id, produto_nome, modo, quantidade, saldo_antes, saldo_depois, ajustado_por, autorizado_por, op_id)
  VALUES (v_tenant, p_produto_id, v_produto, p_modo, p_quantidade, v_antes, v_depois, v_usuario, v_autorizador, p_op_id);

  -- Cada gravação renova o prazo.
  v_ate := now() + interval '15 minutes';
  UPDATE public.estoque_liberacoes l
     SET liberado_ate = v_ate
   WHERE l.tenant_id = v_tenant
     AND l.auth_id = auth.uid();

  RETURN json_build_object(
    'ajustado', true,
    'quantidade', v_depois,
    'minimo', v_minimo,
    'saldo_antes', v_antes,
    'autorizado_por', v_autorizador,
    'ate', v_ate
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ajustar_estoque(bigint, text, numeric, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ajustar_estoque(bigint, text, numeric, uuid) TO authenticated;

-- ── 7. Importar a planilha de estoque (só a admin) ────────────────
CREATE OR REPLACE FUNCTION public.importar_estoque(p_itens jsonb)
RETURNS json
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_tenant     uuid := public.tenant_atual_id();
  v_usuario    text;
  v_nome       text;
  v_item       jsonb;
  v_produto_id bigint;
  v_produto    text;
  v_qtd        numeric;
  v_minimo     numeric;
  v_antes      numeric;
  v_n          integer := 0;
BEGIN
  IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') <> 'admin' THEN
    RAISE EXCEPTION 'Só o administrador importa a planilha de estoque.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT u.username, COALESCE(NULLIF(btrim(u.name), ''), u.username)
    INTO v_usuario, v_nome
    FROM public.users u
   WHERE u.auth_id = auth.uid()
     AND u.tenant_id = v_tenant
     AND u.active IS TRUE
     AND u.role = 'admin'
   ORDER BY u.id
   LIMIT 1;
  IF v_usuario IS NULL THEN
    RAISE EXCEPTION 'Só o administrador importa a planilha de estoque.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- O app manda lotes de 200 (TAMANHO_LOTE).
  IF jsonb_typeof(p_itens) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_itens) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'A planilha chegou vazia ou grande demais para uma vez. Tente de novo.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  FOR v_item IN SELECT x.value FROM jsonb_array_elements(p_itens) AS x(value) LOOP
    BEGIN
      v_produto_id := (v_item ->> 'produto_id')::bigint;
      v_qtd        := (v_item ->> 'quantidade')::numeric;
      v_minimo     := (v_item ->> 'minimo')::numeric;
    EXCEPTION WHEN others THEN
      v_qtd := NULL;
    END;
    IF v_qtd IS NULL OR v_minimo IS NULL
       OR v_qtd = 'NaN'::numeric OR v_minimo = 'NaN'::numeric
       OR v_qtd IN ('Infinity'::numeric, '-Infinity'::numeric)
       OR v_minimo IN ('Infinity'::numeric, '-Infinity'::numeric)
       OR v_qtd < 0 OR v_minimo < 0 THEN
      RAISE EXCEPTION 'Uma linha da planilha tem quantidade ou mínimo que não dá para gravar. Confira e importe de novo.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;

    v_produto := NULL;
    SELECT p.name INTO v_produto
      FROM public.products p
     WHERE p.id = v_produto_id
       AND p.tenant_id = v_tenant;
    IF v_produto IS NULL THEN
      RAISE EXCEPTION 'Um produto da planilha não é deste estabelecimento. Atualize a tela e importe de novo.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;

    v_antes := NULL;
    SELECT e.quantidade INTO v_antes
      FROM public.estoque e
     WHERE e.produto_id = v_produto_id
       AND e.tenant_id = v_tenant
     FOR UPDATE;

    INSERT INTO public.estoque AS e (produto_id, tenant_id, quantidade, minimo, updated_at)
    VALUES (v_produto_id, v_tenant, v_qtd, v_minimo, now())
    ON CONFLICT (produto_id) DO UPDATE
       SET quantidade = EXCLUDED.quantidade,
           minimo     = EXCLUDED.minimo,
           updated_at = now()
     WHERE e.tenant_id = v_tenant;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Não foi possível atualizar o estoque de um produto da planilha.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;

    INSERT INTO public.estoque_ajustes (tenant_id, produto_id, produto_nome, modo, quantidade, saldo_antes, saldo_depois, ajustado_por, autorizado_por)
    VALUES (v_tenant, v_produto_id, v_produto, 'importacao', v_qtd, COALESCE(v_antes, 0), v_qtd, v_usuario, v_nome);

    v_n := v_n + 1;
  END LOOP;

  RETURN json_build_object('importados', v_n);
END;
$$;

REVOKE ALL ON FUNCTION public.importar_estoque(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.importar_estoque(jsonb) TO authenticated;

-- ── 8. O gatilho: usuário comum não muda o saldo direto ───────────
CREATE OR REPLACE FUNCTION public.estoque_saldo_so_pela_funcao()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- Dentro das funções do banco, do servidor, do dono do banco e da cascata
  -- da exclusão de produto, current_user não é o do app, e eles passam. O
  -- token não decide: dentro da função ele continua dizendo 'authenticated'.
  -- Trocar o produto da linha também muda saldo: leva o saldo de um produto
  -- para outro sem tocar na coluna (ajuste 1 da revisão). O upsert do mínimo
  -- manda o mesmo produto, que não é troca.
  IF current_user IN ('authenticated', 'anon') THEN
    IF (TG_OP = 'INSERT' AND NEW.quantidade IS DISTINCT FROM 0)
       OR (TG_OP = 'UPDATE' AND (NEW.quantidade IS DISTINCT FROM OLD.quantidade
                                 OR NEW.produto_id IS DISTINCT FROM OLD.produto_id))
       OR (TG_OP = 'DELETE' AND OLD.quantidade IS DISTINCT FROM 0) THEN
      RAISE EXCEPTION 'Este aparelho está com uma versão antiga do sistema. Recarregue a página e tente de novo.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS estoque_saldo_so_pela_funcao ON public.estoque;
CREATE TRIGGER estoque_saldo_so_pela_funcao
  BEFORE INSERT OR UPDATE OR DELETE ON public.estoque
  FOR EACH ROW EXECUTE FUNCTION public.estoque_saldo_so_pela_funcao();

-- ── 9. Saldo e mínimo só com número de verdade ────────────────────
-- Revisão de segurança da rodada (B-01). A CHECK de antes (>= 0) continua: esta
-- recusa o que ela deixava passar. Vale para todos os caminhos de uma vez: a
-- baixa da venda (GREATEST(0, saldo - 'NaN') era NaN), a devolução e a nota
-- fiscal com infinito (a entrada_estoque recusa NaN, não infinito), o mínimo
-- gravado direto e os subprodutos. A recusa desfaz a chamada inteira, até a
-- chave da baixa. Sem NOT VALID: as linhas de antes são conferidas aqui.
ALTER TABLE public.estoque DROP CONSTRAINT IF EXISTS estoque_quantidade_finita;
ALTER TABLE public.estoque ADD CONSTRAINT estoque_quantidade_finita
  CHECK (quantidade NOT IN ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric));
ALTER TABLE public.estoque DROP CONSTRAINT IF EXISTS estoque_minimo_finito;
ALTER TABLE public.estoque ADD CONSTRAINT estoque_minimo_finito
  CHECK (minimo NOT IN ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric));
ALTER TABLE public.estoque_subprodutos DROP CONSTRAINT IF EXISTS estoque_subprodutos_quantidade_finita;
ALTER TABLE public.estoque_subprodutos ADD CONSTRAINT estoque_subprodutos_quantidade_finita
  CHECK (quantidade NOT IN ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric));
ALTER TABLE public.estoque_subprodutos DROP CONSTRAINT IF EXISTS estoque_subprodutos_minimo_finito;
ALTER TABLE public.estoque_subprodutos ADD CONSTRAINT estoque_subprodutos_minimo_finito
  CHECK (minimo NOT IN ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric));

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270211_estoque_com_autorizacao');
