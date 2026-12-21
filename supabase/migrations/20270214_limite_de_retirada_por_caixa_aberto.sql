-- ══════════════════════════════════════════════════════════════════
-- 20270214 · O limite de retirada do caixa vale para a soma das retiradas
--            sem senha do caixa aberto (TD047). Rodada 211.
--
-- O DEFEITO (TD047)
-- A registrar_movimento_caixa (20270210) só pedia a senha do gerente ou admin
-- quando a retirada sozinha passava do limite do estabelecimento (config
-- limite_sangria, padrão R$ 200,00). O caixa fazia quantas retiradas abaixo
-- do limite quisesse, sem senha (150, 150, 150...), pela janela ou pela API.
-- O rastro ficava (autor pelo login, motivo obrigatório), mas o limite não
-- limitava a soma.
--
-- A CORREÇÃO (decisões do dono, 2026-12-19)
-- A função é a da 20270210 linha a linha, com só estas mudanças:
--   (a) uma retirada por vez no estabelecimento: pg_advisory_xact_lock com a
--       chave do estabelecimento, antes de ler a soma. A trava da transação
--       some sozinha no fim (gravação ou erro) e não depende de linha
--       nenhuma existir; é o molde das travas do delivery (20270207) e do
--       login (20270208). FOR UPDATE na linha caixa_aberto da config também
--       serializaria, mas seguraria a gravação da config pelo app (abrir,
--       fechar, fundo) durante a conferência da senha, e misturaria este item
--       com o TD046. A loja B não espera a trava da loja A;
--   (b) a soma das retiradas sem quem autorizou (autorizado_por vazio) do
--       mesmo estabelecimento e da sessão do caixa aberto
--       (caixa_movimentos.sessao_aberta_em igual à config sessao_aberta_em).
--       Abrir o caixa de novo começa do zero. A sessão da config só vale como
--       a data com fuso que o app grava (toISOString, por exemplo
--       "2026-12-19T12:34:56.789Z"), conferida antes de virar data: "now"
--       passava no ::timestamptz e virava o now() de cada transação, cada
--       retirada numa sessão própria e a soma sempre zero (ajuste 1 da
--       revisão). Sem sessão válida na config (sem a chave, outro tipo, fora
--       do formato ou data ilegível), as das últimas 24 horas, de qualquer
--       sessão: mais estrito, e o caixa não zera a soma apagando a chave nem
--       gravando "now". O reforço de troco não entra nem desconta (senão um
--       reforço falso liberaria o limite);
--   (c) a senha é pedida quando a retirada, somada a elas, passa do limite
--       (ou quando a senha vem, como antes). A mesma comparação do app:
--       maior que, então somar exatamente o limite passa;
--   (d) a recusa senha_necessaria devolve em 'limite' o que ainda cabe sem
--       senha (o limite menos o já retirado, nunca abaixo de um centavo), o
--       limite inteiro em 'limite_total' e quanto já saiu sem senha neste
--       caixa em 'ja_retirado'. A janela de antes deste deploy abre o campo
--       da senha quando a retirada passa do 'limite', então ela pede a senha
--       em vez de travar sem aviso (ajuste 1 da revisão);
--   (e) a gerência ativa (gerente ou admin) que retira sem senha grava sempre
--       o próprio nome em autorizado_por, abaixo ou acima do limite: a
--       retirada da gerência é autorizada por ela mesma, e por isso nunca
--       entra na soma, em qualquer ordem. O pagamento de entregador (TD045)
--       nunca gasta o limite da caixa (ajuste 1 da revisão, decisão do
--       integrador). Antes, abaixo da soma ela gravava sem quem autorizou e
--       gastava o limite da caixa.
-- Continua tudo o mais: a ordem das conferências, a senha por último, a
-- errada como resposta e não como erro, e a senha que vem sempre conferida e
-- gravada (a gerência que digita a senha grava o dono da senha).
--
-- Fica para o TD046 (decisão do dono): abrir e fechar o caixa continuam
-- gravando direto na config, e o caixa, pela API, ainda grava uma sessão nova
-- válida (o caixa reaberto) e começa a soma do zero.
--
-- Nenhuma regra, permissão de tabela, gatilho nem índice novo; a assinatura
-- e as permissões da função são as de antes. O app novo funciona com e sem
-- esta migration (sem ela, pede a senha pela soma na janela, e o banco confere
-- e grava a senha que vier). A aba aberta antes do deploy do app novo abre o
-- campo da senha pela recusa do banco ('limite' é o que ainda cabe); só a
-- retirada de exatamente um centavo, com o limite já gasto, ainda volta sem
-- aviso. Mesmo assim: deploy do app, cada caixa na versão nova, e só então
-- esta migration (specs/limite-de-retirada-por-caixa-aberto.md).
--
-- Idempotente: CREATE OR REPLACE. RODAR MANUALMENTE no SQL Editor, depois do
-- deploy do app.
-- ══════════════════════════════════════════════════════════════════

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
  -- transação faz a segunda esperar a primeira terminar e, solta a trava, a
  -- soma lida depois já vê a retirada gravada (cada comando lê o banco de
  -- novo). Sem ela, duas retiradas ao mesmo tempo liam a mesma soma e
  -- passavam as duas sem senha. Só a retirada trava e soma: o reforço de
  -- troco não pede senha nem desconta da soma.
  -- Entram na soma só as retiradas sem quem autorizou (decisão do dono): a
  -- autorizada pela senha não gasta o limite, nem a da gerência sem senha,
  -- que grava sempre o próprio nome (o pagamento de entregador). A soma é da
  -- sessão do caixa aberto, a que cada movimento guarda em sessao_aberta_em;
  -- abrir o caixa de novo começa do zero. Sem sessão válida na config, as das
  -- últimas 24 horas, de qualquer sessão: mais estrito, e apagar a chave não
  -- zera a soma.
  IF p_tipo = 'sangria' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('caixa_retirada:' || v_tenant::text, 0));
    SELECT COALESCE(sum(m.valor), 0) INTO v_ja_retirado
      FROM public.caixa_movimentos m
     WHERE m.tenant_id = v_tenant
       AND m.tipo = 'sangria'
       AND NULLIF(btrim(m.autorizado_por), '') IS NULL
       AND ((v_sessao IS NOT NULL AND m.sessao_aberta_em = v_sessao)
            OR (v_sessao IS NULL AND m.created_at >= now() - interval '24 hours'));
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

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270214_limite_de_retirada_por_caixa_aberto');
