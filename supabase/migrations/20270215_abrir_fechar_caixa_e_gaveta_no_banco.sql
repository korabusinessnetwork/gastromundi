-- ══════════════════════════════════════════════════════════════════
-- 20270215 · Abrir e fechar o caixa pelo banco (TD046) e o dinheiro na
--            gaveta conferido no banco na retirada (TD044). Rodada 213.
--
-- O DEFEITO (TD046)
-- Abrir e fechar o caixa gravavam chaves da config direto pelo app: abrir
-- gravava fundo_atual, sessao_aberta_em (com a hora do aparelho) e
-- caixa_aberto, em três gravações; fechar gravava o fechamento em
-- fechamentos e depois caixa_aberto false, em duas. A regra
-- config_write_caixa_sessao deixava a caixa gravar essas chaves pela API:
-- ela gravava uma data de abertura nova e zerava a soma das retiradas sem
-- senha (TD047, 20270214) sem fechar o caixa, mudava o fundo, e nada travava
-- fechamento e retirada no mesmo instante: a retirada lia o caixa aberto,
-- esperava a trava e gravava no caixa já fechado, fora de qualquer
-- conferência.
--
-- O DEFEITO (TD044)
-- O banco não conferia o dinheiro na gaveta: pela API, a caixa registrava
-- uma retirada maior que o fundo mais as vendas em dinheiro e os movimentos
-- da sessão; só a janela recusava. A regra do CAIXA.md: a sangria não pode
-- exceder o numerário disponível.
--
-- A CORREÇÃO
-- 1. abrir_caixa(p_fundo) grava o fundo, a sessão e o caixa aberto numa
--    transação só, conferindo nesta ordem: cargo (admin, gerente ou caixa) e
--    o cadastro ativo do login neste estabelecimento (42501), a mensalidade
--    (IS NOT TRUE, 42501), o fundo (vazio, NaN, infinito, negativo ou acima
--    do que o caixa registra, 22023), e, depois da trava do estabelecimento,
--    o caixa já aberto, recusado com o código próprio GMC05. A sessão é a
--    hora do servidor no formato do toISOString do app
--    ("2026-12-19T12:34:56.789Z"), a data com fuso que a 20270214 aceita.
--
-- 2. fechar_caixa(p_fechamento) grava o fechamento (a mesma tabela e os
--    mesmos campos do app) e fecha o caixa numa transação só, conferindo o
--    cargo, o cadastro, a mensalidade, o fechamento (um objeto, até 16 KB,
--    22023) e, depois da trava, o caixa já fechado, recusado com GMC04 (o
--    código do caixa fechado da retirada). A contagem fica como a janela
--    mandou; quem fechou ('user' e 'role') vem do cadastro do login, e a hora
--    ('at') é a do servidor.
--
-- 3. registrar_movimento_caixa é a da 20270214 linha a linha, com só estas
--    mudanças:
--    (a) a trava do estabelecimento (a mesma chave da 20270214) sobe para
--        antes de ler o caixa aberto, para a retirada e o reforço: abrir,
--        fechar, retirar e reforçar passam uma de cada vez, e a retirada que
--        esperava um fechamento vê o caixa fechado;
--    (b) TD044: depois da soma das retiradas sem senha e antes da senha, a
--        retirada maior que o dinheiro na gaveta da sessão é recusada com o
--        código próprio GMC06 e a frase da janela, com o valor que o banco
--        contou. A conta é a da janela (dinheiroNaGaveta): fundo (lido como o
--        app lê) + vendas em dinheiro da sessão, sem as canceladas, pelo valor
--        de cada pagamento (o troco já descontado), as do delivery inclusive,
--        pela hora da venda + reforços - retiradas, pela hora em que entraram,
--        desde a abertura do caixa (sem sessão válida, desde o começo do dia
--        no fuso do estabelecimento). Da venda, só a com a hora até agora
--        mais 10 minutos, e no máximo o total dela (ajuste da revisão de
--        segurança: a venda de 2099 com um milhão em dinheiro e total 0).
--
-- 4. A regra config_write_caixa_sessao fica só com ponte_endereco: a caixa
--    não grava mais fundo_atual, sessao_aberta_em nem caixa_aberto. Gerente e
--    admin continuam gravando a config pela regra deles (config_write_
--    gerente_admin), como as chaves de gestão (limite_sangria inclusive).
--
-- 5. O gatilho fechamento_so_pela_funcao recusa ao usuário comum (current_user
--    'authenticated' ou 'anon') o INSERT direto em fechamentos, no molde do
--    caixa_movimento_so_pela_funcao (20270210): o fechamento só nasce junto
--    com o caixa fechado. Dentro da fechar_caixa current_user é o dono, e
--    ela passa; o servidor e o dono do banco seguem livres. A função do
--    gatilho NÃO é SECURITY DEFINER.
--
-- Nenhuma tabela, coluna, índice nem permissão de tabela nova. O app novo cai
-- no caminho de antes quando as funções ainda não existem. A aba aberta antes
-- do deploy do app novo deixa de abrir e de fechar o caixa (na caixa) depois
-- desta migration, até recarregar; a gerência na aba velha ainda abre (pela
-- regra dela) e não fecha (o gatilho). Por isso: deploy do app, cada caixa na
-- versão nova, e só então esta migration
-- (specs/abrir-e-fechar-caixa-pelo-banco.md).
--
-- Idempotente: CREATE OR REPLACE, DROP POLICY IF EXISTS e DROP TRIGGER IF
-- EXISTS. RODAR MANUALMENTE no SQL Editor, depois do deploy do app.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. abrir_caixa ──────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.abrir_caixa(p_fundo numeric)
RETURNS json
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_tenant uuid := public.tenant_atual_id();
  v_autor  text;
  v_fundo  numeric;
  v_aberto jsonb;
  v_sessao text;
BEGIN
  IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') NOT IN ('admin', 'gerente', 'caixa') THEN
    RAISE EXCEPTION 'Seu usuário não pode abrir nem fechar o caixa.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- O cadastro do login neste estabelecimento, ativo e com um dos três cargos.
  SELECT u.username INTO v_autor
    FROM public.users u
   WHERE u.auth_id = auth.uid()
     AND u.tenant_id = v_tenant
     AND u.active IS TRUE
     AND u.role IN ('admin', 'gerente', 'caixa')
   ORDER BY u.id
   LIMIT 1;
  IF v_autor IS NULL THEN
    RAISE EXCEPTION 'Seu usuário não pode abrir nem fechar o caixa.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- O numeric do Postgres aceita NaN e infinito; a janela não.
  IF p_fundo IS NULL OR p_fundo = 'NaN'::numeric OR p_fundo IN ('Infinity'::numeric, '-Infinity'::numeric) THEN
    RAISE EXCEPTION 'Digite o fundo de caixa, ou 0 se não houver troco.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- Em centavos, como o resto do caixa, e dentro de numeric(12,2).
  v_fundo := round(p_fundo, 2);
  IF v_fundo < 0 THEN
    RAISE EXCEPTION 'O fundo de caixa não pode ser negativo.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_fundo > 9999999999.99 THEN
    RAISE EXCEPTION 'O fundo passa do máximo que o caixa registra.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- A mesma trava da registrar_movimento_caixa e da fechar_caixa: duas
  -- aberturas ao mesmo tempo, ou uma abertura e um fechamento, passam uma de
  -- cada vez, e a segunda vê o que a primeira gravou.
  PERFORM pg_advisory_xact_lock(hashtextextended('caixa_retirada:' || v_tenant::text, 0));

  -- O app lê aberto como true ou "true" (estadoDoCaixaDaConfig). Abrir o
  -- caixa aberto daria uma sessão nova e zeraria a soma das retiradas sem
  -- senha sem fechar o caixa.
  SELECT c.value INTO v_aberto
    FROM public.config c
   WHERE c.tenant_id = v_tenant
     AND c.key = 'caixa_aberto';
  IF v_aberto = 'true'::jsonb OR v_aberto = '"true"'::jsonb THEN
    RAISE EXCEPTION 'O caixa já está aberto.'
      USING ERRCODE = 'GMC05';
  END IF;

  -- A hora do servidor, e não a do aparelho, no formato do toISOString do app
  -- (a data com fuso que a 20270214 aceita como sessão), em milissegundos.
  v_sessao := to_char(date_trunc('milliseconds', now()) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');

  INSERT INTO public.config (tenant_id, key, value)
  VALUES (v_tenant, 'fundo_atual', to_jsonb(v_fundo)),
         (v_tenant, 'sessao_aberta_em', to_jsonb(v_sessao)),
         (v_tenant, 'caixa_aberto', 'true'::jsonb)
  ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value;

  RETURN json_build_object('aberto', true, 'fundo', v_fundo, 'sessao_aberta_em', v_sessao);
END;
$$;

REVOKE ALL ON FUNCTION public.abrir_caixa(numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.abrir_caixa(numeric) TO authenticated;

-- ── 2. fechar_caixa ─────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fechar_caixa(p_fechamento jsonb)
RETURNS json
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_tenant uuid := public.tenant_atual_id();
  v_quem   text;
  v_papel  text;
  v_aberto jsonb;
  v_data   jsonb;
  v_id     bigint;
  v_criado timestamptz;
BEGIN
  IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') NOT IN ('admin', 'gerente', 'caixa') THEN
    RAISE EXCEPTION 'Seu usuário não pode abrir nem fechar o caixa.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Quem fecha é o cadastro do login neste estabelecimento: o nome (ou o
  -- usuário, sem nome) e o cargo vão para o fechamento no lugar dos que o app
  -- mandou, como o autor da retirada (20270210).
  SELECT COALESCE(NULLIF(btrim(u.name), ''), u.username), u.role INTO v_quem, v_papel
    FROM public.users u
   WHERE u.auth_id = auth.uid()
     AND u.tenant_id = v_tenant
     AND u.active IS TRUE
     AND u.role IN ('admin', 'gerente', 'caixa')
   ORDER BY u.id
   LIMIT 1;
  IF v_quem IS NULL THEN
    RAISE EXCEPTION 'Seu usuário não pode abrir nem fechar o caixa.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- A contagem da janela é um objeto (FechamentoModal). O teto cabe com folga
  -- a contagem de muitos meios de pagamento e a justificativa de 400 letras.
  IF p_fechamento IS NULL OR jsonb_typeof(p_fechamento) <> 'object' THEN
    RAISE EXCEPTION 'O fechamento chegou incompleto, confira a contagem e tente de novo.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF octet_length(p_fechamento::text) > 16384 THEN
    RAISE EXCEPTION 'O fechamento passa do tamanho que o caixa registra.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- A mesma trava da registrar_movimento_caixa e da abrir_caixa: a retirada
  -- que chega no mesmo instante espera o fechamento e vê o caixa fechado.
  PERFORM pg_advisory_xact_lock(hashtextextended('caixa_retirada:' || v_tenant::text, 0));

  -- Fechado é o contrário do aberto, como a registrar_movimento_caixa lê:
  -- sem a chave, ou com outro valor, o caixa está fechado.
  SELECT c.value INTO v_aberto
    FROM public.config c
   WHERE c.tenant_id = v_tenant
     AND c.key = 'caixa_aberto';
  IF v_aberto IS DISTINCT FROM 'true'::jsonb AND v_aberto IS DISTINCT FROM '"true"'::jsonb THEN
    RAISE EXCEPTION 'O caixa já está fechado, este fechamento não foi registrado.'
      USING ERRCODE = 'GMC04';
  END IF;

  -- O fechamento e o caixa fechado, juntos. As colunas do relatório
  -- (20261204) saem do próprio registro.
  v_data := p_fechamento || jsonb_build_object('user', v_quem, 'role', v_papel, 'at', to_char(date_trunc('milliseconds', now()) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
  INSERT INTO public.fechamentos (tenant_id, data)
  VALUES (v_tenant, v_data)
  RETURNING id, created_at, data INTO v_id, v_criado, v_data;
  INSERT INTO public.config (tenant_id, key, value)
  VALUES (v_tenant, 'caixa_aberto', 'false'::jsonb)
  ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value;

  RETURN json_build_object('fechado', true, 'fechamento', json_build_object('id', v_id, 'created_at', v_criado, 'data', v_data));
END;
$$;

REVOKE ALL ON FUNCTION public.fechar_caixa(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fechar_caixa(jsonb) TO authenticated;

-- ── 3. registrar_movimento_caixa: a trava antes do caixa e a gaveta ─────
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
  v_ja_retirado numeric := 0;
  v_fundo_cfg   jsonb;
  v_fundo       numeric := 0;
  v_fuso        text;
  v_inicio      timestamptz;
  v_gaveta      numeric;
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

  -- TD046 (rodada 213): uma coisa por vez no caixa do estabelecimento. A trava
  -- da 20270214 sobe para cá, para a retirada e o reforço, e é a mesma da
  -- abrir_caixa e da fechar_caixa: o caixa aberto, a sessão, a soma e a gaveta
  -- são lidos depois dela. Antes, a retirada lia o caixa aberto, esperava a
  -- trava de um fechamento no mesmo instante e gravava no caixa já fechado.
  -- As recusas de antes (cargo, cadastro, mensalidade, tipo, valor e motivo)
  -- não seguram a trava.
  PERFORM pg_advisory_xact_lock(hashtextextended('caixa_retirada:' || v_tenant::text, 0));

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
  -- Só a data com fuso que o app grava (toISOString) é sessão (ajuste 1 da
  -- revisão). "now" passava no ::timestamptz e virava o now() de cada
  -- transação: cada retirada numa sessão própria, e a soma sempre zero.
  -- "today", "epoch", "infinity" e a data sem fuso também não são o que o
  -- app grava. Fora do formato, a sessão é nula e vale a soma das últimas 24
  -- horas. Não se exige a data no passado: o relógio do aparelho que abre o
  -- caixa pode estar adiantado, e uma data futura fixa não zera a soma.
  IF jsonb_typeof(v_sessao_cfg) = 'string'
     AND (v_sessao_cfg #>> '{}') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2}([.][0-9]+)?)?(Z|[+-][0-9]{2}:?[0-9]{2})$' THEN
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

  -- TD047 (rodada 211): o limite vale para a soma das retiradas sem senha do
  -- caixa aberto. Uma retirada por vez no estabelecimento: a trava da
  -- transação (lá em cima, desde a 20270215) faz a segunda esperar a primeira
  -- terminar e, solta a trava, a soma lida depois já vê a retirada gravada
  -- (cada comando lê o banco de novo). Sem ela, duas retiradas ao mesmo tempo
  -- liam a mesma soma e passavam as duas sem senha. Só a retirada soma: o
  -- reforço de troco não pede senha nem desconta da soma.
  -- Entram na soma só as retiradas sem quem autorizou (decisão do dono): a
  -- autorizada pela senha não gasta o limite, nem a da gerência sem senha,
  -- que grava sempre o próprio nome (o pagamento de entregador). A soma é da
  -- sessão do caixa aberto, a que cada movimento guarda em sessao_aberta_em;
  -- abrir o caixa de novo começa do zero. Sem sessão válida na config, as das
  -- últimas 24 horas, de qualquer sessão: mais estrito, e apagar a chave não
  -- zera a soma.
  IF p_tipo = 'sangria' THEN
    SELECT COALESCE(sum(m.valor), 0) INTO v_ja_retirado
      FROM public.caixa_movimentos m
     WHERE m.tenant_id = v_tenant
       AND m.tipo = 'sangria'
       AND NULLIF(btrim(m.autorizado_por), '') IS NULL
       AND ((v_sessao IS NOT NULL AND m.sessao_aberta_em = v_sessao)
            OR (v_sessao IS NULL AND m.created_at >= now() - interval '24 hours'));

    -- TD044 (rodada 213): a retirada não passa do dinheiro na gaveta da
    -- sessão, com a mesma conta da janela (dinheiroNaGaveta, no app):
    -- fundo + vendas em dinheiro da sessão, sem as canceladas + reforços -
    -- retiradas, desde a abertura do caixa. O fundo é lido como o app lê
    -- (Number): número, ou texto de número; o resto vale zero.
    SELECT c.value INTO v_fundo_cfg
      FROM public.config c
     WHERE c.tenant_id = v_tenant
       AND c.key = 'fundo_atual';
    IF jsonb_typeof(v_fundo_cfg) = 'number' THEN
      v_fundo := (v_fundo_cfg #>> '{}')::numeric;
    ELSIF jsonb_typeof(v_fundo_cfg) = 'string' THEN
      v_texto := regexp_replace(v_fundo_cfg #>> '{}', '^[[:space:]]+|[[:space:]]+$', '', 'g');
      IF v_texto ~ '^[+-]?([0-9]+[.]?[0-9]*|[.][0-9]+)([eE][+-]?[0-9]+)?$' THEN
        BEGIN
          v_fundo := v_texto::numeric;
        EXCEPTION WHEN OTHERS THEN
          v_fundo := 0;
        END;
      END IF;
    END IF;
    -- A sessão começa na abertura do caixa (inicioSessao, no app). Sem sessão
    -- válida na config, no começo do dia no fuso do estabelecimento, como a
    -- janela (R-08: config_delivery.fuso, padrão America/Sao_Paulo).
    v_inicio := v_sessao;
    IF v_inicio IS NULL THEN
      v_fuso := public.fuso_valido((SELECT d.fuso FROM public.config_delivery d WHERE d.tenant_id = v_tenant));
      v_inicio := date_trunc('day', now() AT TIME ZONE v_fuso) AT TIME ZONE v_fuso;
    END IF;
    -- As vendas pelo valor de cada pagamento em dinheiro, que é o que ficou na
    -- venda (o troco já saiu do recebido), as do delivery inclusive, pela hora
    -- da venda, como a janela (dinheiroDasVendasDaSessao). Os movimentos pela
    -- hora em que entraram (movimentosDaSessao); a retirada da gerência sem
    -- senha (o pagamento de entregador) desconta como qualquer retirada.
    -- Ajuste da revisão de segurança (B-01): a registrar_venda_completa aceita
    -- a hora que o aparelho manda e pagamentos que não batem com o total, e uma
    -- venda de total 0 datada em 2099 com um milhão em dinheiro contava na
    -- gaveta de toda sessão dali em diante. Por isso, só a venda com a hora até
    -- agora mais 10 minutos (o relógio do aparelho que vendeu pode estar
    -- alguns minutos adiantado; sem a folga, a venda que acabou de entrar não
    -- contaria, e a retirada logo depois seria recusada), e de cada venda no
    -- máximo o total dela (least ignora o total nulo, que a coluna não aceita).
    v_gaveta := round(v_fundo, 2)
      + (SELECT COALESCE(sum(d.dinheiro), 0)
           FROM (SELECT least(sum(p.valor), v.total) AS dinheiro
                   FROM public.venda_pagamentos p
                   JOIN public.vendas v ON v.id = p.venda_id
                  WHERE v.tenant_id = v_tenant
                    AND p.tenant_id = v_tenant
                    AND p.metodo = 'dinheiro'
                    AND v.cancelada IS NOT TRUE
                    AND v.at >= v_inicio
                    AND v.at <= now() + interval '10 minutes'
                  GROUP BY v.id, v.total) d)
      + (SELECT COALESCE(sum(CASE WHEN m.tipo = 'suprimento' THEN m.valor ELSE -m.valor END), 0)
           FROM public.caixa_movimentos m
          WHERE m.tenant_id = v_tenant
            AND m.tipo IN ('sangria', 'suprimento')
            AND m.created_at >= v_inicio);
    -- A mesma comparação e as mesmas frases da janela (validarMovimento), com
    -- o valor que o banco contou. Antes da senha: a senha não cria dinheiro, e
    -- a recusa não gasta tentativa.
    IF v_valor > v_gaveta THEN
      IF v_gaveta <= 0 THEN
        RAISE EXCEPTION 'Não há dinheiro na gaveta para retirar.'
          USING ERRCODE = 'GMC06';
      END IF;
      RAISE EXCEPTION 'A gaveta tem R$ %, não dá para retirar mais que isso.',
        translate(to_char(v_gaveta, 'FM999,999,999,999,999,990.00'), ',.', '.,')
        USING ERRCODE = 'GMC06';
    END IF;
  END IF;

  -- Por último, na sangria da gerência, na que, somada às sem senha deste
  -- caixa, passa do limite, ou quando a senha vem (a aba com um limite menor
  -- que o do banco pede a senha, e a senha pedida é sempre conferida e
  -- gravada; revisão de segurança da rodada 208), para as recusas acima não
  -- gastarem tentativa. A errada devolve em vez de levantar erro: o erro
  -- desfaria a falha contada.
  IF p_tipo = 'sangria'
     AND (v_gerencia OR v_ja_retirado + v_valor > v_limite OR NULLIF(btrim(coalesce(p_senha, '')), '') IS NOT NULL) THEN
    IF NULLIF(btrim(coalesce(p_senha, '')), '') IS NULL THEN
      -- Sem senha: a gerência ativa passa sempre com o próprio nome, abaixo
      -- ou acima do limite (o pagamento de entregador; a retirada da gerência
      -- é autorizada por ela mesma), e por isso nunca entra na soma, em
      -- qualquer ordem (ajuste 1 da revisão). O caixa recebe em 'limite' o
      -- que ainda cabe sem senha, nunca abaixo de um centavo: a janela de
      -- antes deste deploy abre o campo da senha quando a retirada passa
      -- desse número. O limite inteiro vai em 'limite_total' e quanto já saiu
      -- sem senha em 'ja_retirado', para a janela nova explicar.
      IF v_gerencia THEN
        v_autorizador := v_quem;
      ELSE
        RETURN json_build_object(
          'registrado', false,
          'recusa', 'senha_necessaria',
          'mensagem', 'Retirada acima do limite precisa da senha de um gerente ou admin.',
          'limite', greatest(v_limite - v_ja_retirado, 0.01),
          'limite_total', v_limite,
          'ja_retirado', v_ja_retirado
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

-- ── 4. A caixa grava na config só o endereço da Ponte ───────────────
-- Fundo, sessão e caixa aberto passam a ser gravados só pela abrir_caixa e
-- pela fechar_caixa. As chaves de gestão seguem só com gerente e admin.
DROP POLICY IF EXISTS "config_write_caixa_sessao" ON public.config;
CREATE POLICY "config_write_caixa_sessao" ON public.config FOR ALL
  USING (
    (auth.jwt() -> 'app_metadata' ->> 'gastro_role') = 'caixa'
    AND key IN ('ponte_endereco')
  )
  WITH CHECK (
    (auth.jwt() -> 'app_metadata' ->> 'gastro_role') = 'caixa'
    AND key IN ('ponte_endereco')
  );

-- ── 5. O fechamento só nasce pela fechar_caixa ──────────────────────
CREATE OR REPLACE FUNCTION public.fechamento_so_pela_funcao()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- Dentro da fechar_caixa, do servidor e do dono do banco, current_user não
  -- é o do app, e eles passam. O token não decide: dentro da função ele
  -- continua dizendo 'authenticated'.
  IF current_user IN ('authenticated', 'anon') THEN
    RAISE EXCEPTION 'Este aparelho está com uma versão antiga do sistema. Recarregue a página e tente de novo.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS fechamento_so_pela_funcao ON public.fechamentos;
CREATE TRIGGER fechamento_so_pela_funcao
  BEFORE INSERT ON public.fechamentos
  FOR EACH ROW EXECUTE FUNCTION public.fechamento_so_pela_funcao();

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270215_abrir_fechar_caixa_e_gaveta_no_banco');
