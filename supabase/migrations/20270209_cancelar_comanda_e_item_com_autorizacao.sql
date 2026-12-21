-- ══════════════════════════════════════════════════════════════════
-- 20270209 · Cancelar comanda e cancelar item com a senha do gerente
--            conferida no banco (TD036, primeira parte, rodada 207)
--
-- O DEFEITO
-- Cancelar a comanda inteira e cancelar item já lançado pediam a senha de
-- gerente ou admin só na tela. O app conferia a senha (verificar_senha_admin)
-- e depois gravava a comanda direto em `pending`, que a regra pending_all_auth
-- deixa qualquer login do estabelecimento fazer, o garçom incluído. Pela API,
-- sem senha nenhuma, dava para marcar item como cancelado (e baixar a conta),
-- marcar a comanda como cancelada, e reescrever o motivo e o nome de um
-- cancelamento já feito. E o registro guardava só quem estava logado, nunca
-- qual gerente autorizou.
--
-- A CORREÇÃO, no desenho do TD035 (20270203)
-- 1. autorizador_pela_senha(senha) devolve o nome do gerente ou admin ativo do
--    estabelecimento dono da senha, ou NULL. Usa a mesma tabela e o mesmo
--    limite de tentativas de verificar_senha_admin (5 falhas por minuto por
--    login, a mesma recusa, as tentativas das duas somadas), então não abre
--    caminho novo para testar senhas. Herda também o ponto fraco dela: a senha
--    certa zera as falhas, e quem já sabe uma senha de gerência intercala
--    acertos e chutes sem chegar ao bloqueio (TD043, anterior a esta rodada). Se
--    duas contas de gerência têm a mesma senha, vale a cadastrada primeiro
--    (menor users.id): regra fixa, e o cenário 100 prova. Só as funções abaixo
--    a chamam: nenhum login a executa direto, então ela não serve para
--    descobrir de quem é uma senha. verificar_senha_admin continua como está
--    para as outras telas.
--
-- 2. cancelar_comanda(comanda, motivo, senha) e cancelar_itens_comanda(
--    comanda, itens, motivo, senha) rodam como dono e refazem cada recorte que
--    as regras de `pending` faziam, nesta ordem:
--      cargo: comanda só caixa, gerente ou admin (como a janela do PDV); item
--        também o garçom, que cancela pelo celular (42501);
--      mensalidade: estabelecimento bloqueado é recusado (42501);
--      motivo: não vazio, com o teto da janela: 120 letras na comanda, 200 no
--        item (o celular aceita 80, que cabe) (22023);
--      comanda: do estabelecimento do login, com a linha travada; a de outro
--        estabelecimento, a que não existe e a que outro aparelho já fechou ou
--        cancelou são "não está mais aberta" (P0002), sem dizer se existe;
--      item: cada um ainda ativo e com a quantidade pedida, senão o código
--        próprio GMC03 (já cancelado ou mudou em outro aparelho);
--      senha: por último, para as recusas acima não gastarem tentativa.
--    A SENHA ERRADA DEVOLVE A RECUSA, NÃO LEVANTA ERRO, como no TD035: um RAISE
--    desfaria a falha contada, e o limite deixaria de valer por aqui.
--    Passando, a ação acontece no mesmo passo. Cada item cancelado guarda
--    motivo, quem cancelou (o cadastro do login), quem autorizou (o dono da
--    senha) e a hora do banco. O cancelamento parcial deixa a linha ativa com
--    o resto e põe logo depois um pedaço cancelado com uid próprio e
--    `canceladoDe` (o uid da linha de onde saiu); linha antiga sem uid é
--    aceita pela posição, conferindo nome e preço, e ganha uid. O uid é
--    procurado só entre as linhas ativas (ajuste 2 da revisão: a transferência
--    do app de antes deixava a linha cancelada e, depois dela, a ativa com o
--    mesmo uid, e achar a cancelada recusava a ativa a cada tentativa). O total é
--    recalculado com a conta da gravar_itens_comanda. A comanda cancelada é
--    marcada, sai das abertas (o gatilho de arquivo copia a versão marcada) e
--    o arquivo dela guarda motivo, quem cancelou, quem autorizou e a hora.
--
-- 3. O gatilho pending_cancelamento_so_pela_funcao recusa ao usuário comum
--    (current_user 'authenticated' ou 'anon'; dentro das funções acima é o
--    dono, e elas passam), direto na tabela, pelo upsert ou pela
--    gravar_itens_comanda: marcar item como cancelado, mudar o que um item
--    cancelado guarda (motivo, quem cancelou, quem autorizou), tirar um item
--    cancelado da lista, inserir comanda já cancelada ou com item cancelado, e
--    mudar a comanda de ou para 'cancelada', e trocar o id da comanda (ajuste
--    1 da revisão: a comanda renomeada sumia sem DELETE, e a que tomava o id
--    de uma cancelada saía depois sem cópia). A função do gatilho NÃO é
--    SECURITY DEFINER (molde da 20270203). O servidor e as funções do delivery
--    rodam como dono e não passam por esta trava.
--
-- 4. gravar_itens_comanda passa a manter o cancelamento do banco quando a
--    lista que chega é velha (fila sem internet, outro aparelho, Ponte): a
--    linha cancelada no banco vence a versão ativa que chega com o mesmo uid,
--    a linha ativa de onde saiu um cancelamento parcial que o chamador não
--    viu fica com a quantidade do banco, e a linha cancelada que não veio na
--    lista volta para ela. Sem isto o gatilho recusaria o lançamento. Com o
--    uid repetido (o cancelamento parcial do app de antes dava ao pedaço
--    cancelado o uid da linha ativa), cada linha que chega é comparada com a
--    do banco de mesmo uid e mesma vez entre as de mesmo uid (ajuste 1).
--
-- 5. arquivar_comanda deixa de reescrever o arquivo de uma comanda cancelada
--    (inserir outra comanda com o mesmo id e apagar trocava o arquivo e
--    apagava o rastro) e o de outro estabelecimento. A comanda que sai com um
--    desses ids ganha cópia própria, com o id seguido de um sufixo: sair de
--    `pending` continua sempre deixando cópia (20261217, ajuste 1 da
--    revisão), e cancelar_comanda grava o motivo na cópia da comanda que
--    acabou de sair, não no arquivo de outra com o mesmo id. Também não é
--    reescrito o arquivo que tem item cancelado (ajuste 2 da revisão): fechada
--    a comanda, quem autorizou o item cancelado só fica ali, porque a venda não
--    tem a coluna, e qualquer login apagava esse nome inserindo e apagando
--    outra comanda com o mesmo id.
--
-- 6. cancelar_venda_fechada (20270203, TD035) passa a conferir a senha pela
--    autorizador_pela_senha e grava o dono dela em
--    vendas.cancelamento_autorizado_por, coluna nova que as duas travas da
--    venda protegem junto com as do cancelamento. Pedido do dono, 2026-12-18.
--
-- FICA DE FORA (vai para o backlog): apagar a linha de item ativo, baixar
-- quantidade ou preço de item ativo direto pela API, e apagar comanda com item
-- ativo direto. Dependem de a transferência de itens e o fechamento de conta
-- virarem funções do banco.
--
-- Nenhuma regra nem permissão de tabela nova. As colunas novas do arquivo só
-- as funções gravam (a tabela não tem regra de INSERT nem de UPDATE). O app
-- novo cai no caminho de antes quando estas funções ainda não existem; o app
-- velho (aberto antes do deploy) deixa de cancelar item depois desta
-- migration, até recarregar.
--
-- Idempotente: CREATE OR REPLACE, ADD COLUMN IF NOT EXISTS e DROP TRIGGER IF
-- EXISTS. RODAR MANUALMENTE no SQL Editor, depois do deploy do app.
-- ══════════════════════════════════════════════════════════════════

-- ── O arquivo da comanda cancelada guarda quem autorizou ──────────
ALTER TABLE public.comandas_arquivadas
  ADD COLUMN IF NOT EXISTS motivo_cancelamento text,
  ADD COLUMN IF NOT EXISTS cancelada_por text,
  ADD COLUMN IF NOT EXISTS autorizada_por text,
  ADD COLUMN IF NOT EXISTS cancelada_em timestamptz;

-- ── Item cancelado: a mesma leitura do app (`!item.cancelado`) ─────
-- O app trata como cancelado qualquer valor verdadeiro em `cancelado`. O banco
-- tem de ler igual, senão um "cancelado": "sim" sairia da conta na tela e
-- passaria por ativo na trava.
CREATE OR REPLACE FUNCTION public.item_da_comanda_cancelado(p_item jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT COALESCE(jsonb_typeof(p_item) = 'object', false)
     AND COALESCE(p_item -> 'cancelado', 'null'::jsonb) NOT IN ('false'::jsonb, '0'::jsonb, '""'::jsonb, 'null'::jsonb);
$$;

REVOKE ALL ON FUNCTION public.item_da_comanda_cancelado(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.item_da_comanda_cancelado(jsonb) TO authenticated;

-- As linhas canceladas da comanda, para comparar antes e depois. Sem o uid
-- (o app dá uid a linha antiga que ainda não tinha) e em ordem fixa (mudar a
-- linha de lugar não é mexer no cancelamento).
CREATE OR REPLACE FUNCTION public.itens_cancelados_da_comanda(p_items jsonb)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT COALESCE(array_agg((e - 'uid')::text ORDER BY (e - 'uid')::text), '{}'::text[])
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_items) = 'array' THEN p_items ELSE '[]'::jsonb END) AS e
   WHERE public.item_da_comanda_cancelado(e);
$$;

REVOKE ALL ON FUNCTION public.itens_cancelados_da_comanda(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.itens_cancelados_da_comanda(jsonb) TO authenticated;

-- ── De quem é a senha: o gerente ou admin que autorizou ───────────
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

  -- O mesmo limite da verificar_senha_admin (20270105), na mesma tabela: as
  -- tentativas por aqui e por lá somam no mesmo minuto.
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

  IF v_nome IS NOT NULL THEN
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

  RETURN v_nome;
END;
$$;

-- Só as funções de cancelar chamam (elas rodam como dono). Nenhum login a
-- executa direto: ela diria de quem é uma senha.
REVOKE ALL ON FUNCTION public.autorizador_pela_senha(text) FROM PUBLIC, anon, authenticated, service_role;

-- ── Cancelar a comanda inteira ────────────────────────────────────
CREATE OR REPLACE FUNCTION public.cancelar_comanda(p_comanda_id text, p_motivo text, p_senha text)
RETURNS json
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_tenant      uuid := public.tenant_atual_id();
  v_motivo      text := btrim(coalesce(p_motivo, ''));
  v_items       jsonb;
  v_autorizador text;
  v_quem        text;
  v_marca       jsonb;
  v_novos       jsonb;
  v_cancelados  integer;
  v_saiu        jsonb;
BEGIN
  IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') NOT IN ('caixa', 'gerente', 'admin') THEN
    RAISE EXCEPTION 'Seu usuário não pode cancelar comandas.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_motivo = '' THEN
    RAISE EXCEPTION 'Informe o motivo do cancelamento.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF char_length(v_motivo) > 120 THEN
    RAISE EXCEPTION 'O motivo do cancelamento passa de 120 letras.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- Sem estabelecimento no login, v_tenant é nulo e nada casa. A trava da
  -- linha segura dois cancelamentos, ou o fechamento e o cancelamento, ao
  -- mesmo tempo.
  SELECT p.items INTO v_items
    FROM public.pending p
   WHERE p.id = p_comanda_id
     AND p.tenant_id = v_tenant
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Esta comanda não está mais aberta.'
      USING ERRCODE = 'no_data_found';
  END IF;

  -- Por último, para as recusas acima não gastarem tentativa. A errada
  -- devolve em vez de levantar erro: o erro desfaria a falha contada.
  v_autorizador := public.autorizador_pela_senha(p_senha);
  IF v_autorizador IS NULL THEN
    RETURN json_build_object(
      'cancelada', false,
      'recusa', 'senha_incorreta',
      'mensagem', 'Senha incorreta. Só administrador ou gerente pode cancelar.'
    );
  END IF;

  SELECT COALESCE(NULLIF(u.name, ''), u.username) INTO v_quem
    FROM public.users u
   WHERE u.auth_id = auth.uid()
   LIMIT 1;

  v_marca := jsonb_build_object('cancelado', true, 'motivoCancelamento', v_motivo, 'canceladoPor', v_quem,
                                'autorizadoPor', v_autorizador, 'canceladoEm', now());
  v_items := CASE WHEN jsonb_typeof(v_items) = 'array' THEN v_items ELSE '[]'::jsonb END;

  SELECT count(*) INTO v_cancelados
    FROM jsonb_array_elements(v_items) AS e
   WHERE jsonb_typeof(e) = 'object' AND NOT public.item_da_comanda_cancelado(e);

  -- Os itens ainda ativos ganham a marca; os já cancelados ficam como estavam.
  SELECT COALESCE(jsonb_agg(CASE WHEN jsonb_typeof(t.e) = 'object' AND NOT public.item_da_comanda_cancelado(t.e)
                                 THEN t.e || v_marca
                                 ELSE t.e END ORDER BY t.ord), '[]'::jsonb)
    INTO v_novos
    FROM jsonb_array_elements(v_items) WITH ORDINALITY AS t(e, ord);

  UPDATE public.pending p
     SET items      = v_novos,
         status     = 'cancelada',
         note       = 'Cancelada: ' || v_motivo,
         updated_at = now()
   WHERE p.id = p_comanda_id
     AND p.tenant_id = v_tenant;

  -- O gatilho de arquivo copia a versão já marcada, e o tempo real avisa os
  -- outros aparelhos.
  DELETE FROM public.pending p
   WHERE p.id = p_comanda_id
     AND p.tenant_id = v_tenant
  RETURNING to_jsonb(p) INTO v_saiu;

  -- A cópia que o gatilho acabou de gravar é a que guarda esta linha. Pelo id
  -- só, o motivo iria para o arquivo de outra comanda que já saiu com o mesmo
  -- id (ajuste 1 da revisão); a desta pode ter ganhado id com sufixo.
  UPDATE public.comandas_arquivadas c
     SET motivo_cancelamento = v_motivo,
         cancelada_por = v_quem,
         autorizada_por = v_autorizador,
         cancelada_em = now()
   WHERE c.tenant_id = v_tenant
     AND c.arquivada_em = now()
     AND c.cancelada_em IS NULL
     AND c.dados = v_saiu;

  RETURN json_build_object('cancelada', true, 'itens_cancelados', v_cancelados, 'autorizado_por', v_autorizador);
END;
$$;

REVOKE ALL ON FUNCTION public.cancelar_comanda(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancelar_comanda(text, text, text) TO authenticated;

-- ── Cancelar item já lançado ──────────────────────────────────────
-- p_itens: [{"uid": "...", "qty": 1}, ...], ou {"indice": n, "name": ...,
-- "price": ..., "qty": 1} para a linha antiga, sem uid.
CREATE OR REPLACE FUNCTION public.cancelar_itens_comanda(p_comanda_id text, p_itens jsonb, p_motivo text, p_senha text)
RETURNS json
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_tenant      uuid := public.tenant_atual_id();
  v_motivo      text := btrim(coalesce(p_motivo, ''));
  v_items       jsonb;
  v_pedido      jsonb;
  v_qtd         numeric;
  v_indice      numeric;
  v_posicao     integer;
  v_linha       jsonb;
  v_alvos       jsonb := '{}'::jsonb;
  v_autorizador text;
  v_quem        text;
  v_marca       jsonb;
  v_novos       jsonb;
  v_total       numeric;
BEGIN
  IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') NOT IN ('garcom', 'caixa', 'gerente', 'admin') THEN
    RAISE EXCEPTION 'Seu usuário não pode cancelar itens.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_motivo = '' THEN
    RAISE EXCEPTION 'Informe o motivo do cancelamento.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF char_length(v_motivo) > 200 THEN
    RAISE EXCEPTION 'O motivo do cancelamento passa de 200 letras.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF p_itens IS NULL OR jsonb_typeof(p_itens) IS DISTINCT FROM 'array' OR jsonb_array_length(p_itens) = 0 THEN
    RAISE EXCEPTION 'Escolha o item a cancelar.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT p.items INTO v_items
    FROM public.pending p
   WHERE p.id = p_comanda_id
     AND p.tenant_id = v_tenant
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Esta comanda não está mais aberta.'
      USING ERRCODE = 'no_data_found';
  END IF;
  v_items := CASE WHEN jsonb_typeof(v_items) = 'array' THEN v_items ELSE '[]'::jsonb END;

  -- Cada item pedido: onde está, se ainda está ativo e se tem a quantidade.
  FOR v_pedido IN SELECT e FROM jsonb_array_elements(p_itens) AS e LOOP
    IF jsonb_typeof(v_pedido) IS DISTINCT FROM 'object' OR jsonb_typeof(v_pedido -> 'qty') IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'A lista de itens para cancelar não é válida.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_qtd := (v_pedido ->> 'qty')::numeric;
    IF v_qtd < 1 OR v_qtd <> trunc(v_qtd) THEN
      RAISE EXCEPTION 'A lista de itens para cancelar não é válida.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;

    v_posicao := NULL;
    IF jsonb_typeof(v_pedido -> 'uid') = 'string' AND v_pedido ->> 'uid' <> '' THEN
      -- Só entre as linhas ativas: a transferência do app de antes deixava a
      -- linha cancelada e, depois dela, a ativa com o mesmo uid (ajuste 2).
      SELECT (t.ord - 1)::integer INTO v_posicao
        FROM jsonb_array_elements(v_items) WITH ORDINALITY AS t(e, ord)
       WHERE t.e ->> 'uid' = v_pedido ->> 'uid'
         AND NOT public.item_da_comanda_cancelado(t.e)
       ORDER BY t.ord
       LIMIT 1;
    ELSIF jsonb_typeof(v_pedido -> 'indice') = 'number' THEN
      -- Linha antiga, sem uid: pela posição, conferindo nome e preço.
      v_indice := (v_pedido ->> 'indice')::numeric;
      IF v_indice < 0 OR v_indice <> trunc(v_indice) OR v_indice > 100000 THEN
        RAISE EXCEPTION 'A lista de itens para cancelar não é válida.'
          USING ERRCODE = 'invalid_parameter_value';
      END IF;
      v_posicao := v_indice::integer;
      v_linha := v_items -> v_posicao;
      IF v_linha IS NULL
         OR (v_linha ->> 'name') IS DISTINCT FROM (v_pedido ->> 'name')
         OR (v_linha -> 'price') IS DISTINCT FROM (v_pedido -> 'price') THEN
        v_posicao := NULL;
      END IF;
    ELSE
      RAISE EXCEPTION 'A lista de itens para cancelar não é válida.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;

    IF v_posicao IS NULL THEN
      RAISE EXCEPTION 'Este item já foi cancelado ou mudou em outro aparelho.'
        USING ERRCODE = 'GMC03';
    END IF;
    IF v_alvos ? v_posicao::text THEN
      RAISE EXCEPTION 'A lista de itens para cancelar não é válida.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_linha := v_items -> v_posicao;
    IF jsonb_typeof(v_linha) IS DISTINCT FROM 'object'
       OR public.item_da_comanda_cancelado(v_linha)
       OR COALESCE(NULLIF(v_linha ->> 'qty', '')::numeric, 1) < v_qtd THEN
      RAISE EXCEPTION 'Este item já foi cancelado ou mudou em outro aparelho.'
        USING ERRCODE = 'GMC03';
    END IF;
    v_alvos := v_alvos || jsonb_build_object(v_posicao::text, v_qtd);
  END LOOP;

  -- Por último, para as recusas acima não gastarem tentativa. A errada
  -- devolve em vez de levantar erro: o erro desfaria a falha contada.
  v_autorizador := public.autorizador_pela_senha(p_senha);
  IF v_autorizador IS NULL THEN
    RETURN json_build_object(
      'cancelado', false,
      'recusa', 'senha_incorreta',
      'mensagem', 'Senha incorreta. Apenas admin ou gerente pode cancelar itens.'
    );
  END IF;

  SELECT COALESCE(NULLIF(u.name, ''), u.username) INTO v_quem
    FROM public.users u
   WHERE u.auth_id = auth.uid()
   LIMIT 1;

  v_marca := jsonb_build_object('cancelado', true, 'motivoCancelamento', v_motivo, 'canceladoPor', v_quem,
                                'autorizadoPor', v_autorizador, 'canceladoEm', now());

  -- A linha que vai ser cancelada e ainda não tem uid ganha um agora: o
  -- pedaço cancelado de um cancelamento parcial guarda de onde saiu.
  SELECT jsonb_agg(CASE WHEN v_alvos ? (t.ord - 1)::text AND COALESCE(t.e ->> 'uid', '') = ''
                        THEN t.e || jsonb_build_object('uid', gen_random_uuid()::text)
                        ELSE t.e END ORDER BY t.ord)
    INTO v_items
    FROM jsonb_array_elements(v_items) WITH ORDINALITY AS t(e, ord);

  -- A linha inteira fica cancelada; parte dela vira a linha ativa com o resto
  -- e, logo depois, o pedaço cancelado, com uid próprio.
  SELECT jsonb_agg(x.linha ORDER BY x.ord, x.parte)
    INTO v_novos
    FROM (
      SELECT t.ord, 1 AS parte,
             CASE
               WHEN NOT (v_alvos ? (t.ord - 1)::text) THEN t.e
               WHEN (v_alvos ->> (t.ord - 1)::text)::numeric >= COALESCE(NULLIF(t.e ->> 'qty', '')::numeric, 1)
                 THEN t.e || v_marca
               ELSE t.e || jsonb_build_object('qty', COALESCE(NULLIF(t.e ->> 'qty', '')::numeric, 1)
                                                     - (v_alvos ->> (t.ord - 1)::text)::numeric)
             END AS linha
        FROM jsonb_array_elements(v_items) WITH ORDINALITY AS t(e, ord)
      UNION ALL
      SELECT t.ord, 2 AS parte,
             t.e || jsonb_build_object('qty', (v_alvos ->> (t.ord - 1)::text)::numeric,
                                       'uid', gen_random_uuid()::text, 'canceladoDe', t.e ->> 'uid') || v_marca
        FROM jsonb_array_elements(v_items) WITH ORDINALITY AS t(e, ord)
       WHERE v_alvos ? (t.ord - 1)::text
         AND (v_alvos ->> (t.ord - 1)::text)::numeric < COALESCE(NULLIF(t.e ->> 'qty', '')::numeric, 1)
    ) AS x;

  -- A mesma conta da gravar_itens_comanda e do app (totalItensAtivos).
  SELECT round(COALESCE(sum(
           COALESCE(NULLIF(e ->> 'price', '')::numeric, 0)
           * COALESCE(NULLIF(e ->> 'qty', '')::numeric, 1)
         ), 0), 2)
    INTO v_total
    FROM jsonb_array_elements(v_novos) AS e
   WHERE jsonb_typeof(e) = 'object' AND NOT public.item_da_comanda_cancelado(e);

  UPDATE public.pending p
     SET items      = v_novos,
         total      = v_total,
         updated_at = now()
   WHERE p.id = p_comanda_id
     AND p.tenant_id = v_tenant;

  RETURN json_build_object('cancelado', true, 'items', v_novos, 'total', v_total, 'autorizado_por', v_autorizador);
END;
$$;

REVOKE ALL ON FUNCTION public.cancelar_itens_comanda(text, jsonb, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancelar_itens_comanda(text, jsonb, text, text) TO authenticated;

-- ── O gatilho: usuário comum não cancela nem reescreve cancelamento ──
CREATE OR REPLACE FUNCTION public.comanda_cancelamento_so_pela_funcao()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- Dentro das funções de cancelar, do delivery e do servidor, current_user é
  -- o dono (ou service_role), e elas passam. O token não decide: dentro da
  -- função de cancelar ele continua dizendo 'authenticated'.
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'cancelada' THEN
      RAISE EXCEPTION 'A comanda só é cancelada na janela de cancelar comanda, com a senha de gerente ou admin.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF cardinality(public.itens_cancelados_da_comanda(NEW.items)) > 0 THEN
      RAISE EXCEPTION 'O cancelamento de item só é feito na janela de cancelar item, com a senha de gerente ou admin.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;

  -- O id não muda: trocar o id tirava a comanda de `pending` sem DELETE, sem
  -- cópia (ajuste 1 da revisão). Nenhuma tela troca.
  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'A comanda não troca de identificação.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF (OLD.status = 'cancelada') IS DISTINCT FROM (NEW.status = 'cancelada') THEN
    RAISE EXCEPTION 'A comanda só é cancelada na janela de cancelar comanda, com a senha de gerente ou admin.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- O conjunto das linhas canceladas não muda: nada é cancelado, nada
  -- cancelado é reescrito, nada cancelado sai da lista.
  IF public.itens_cancelados_da_comanda(NEW.items) IS DISTINCT FROM public.itens_cancelados_da_comanda(OLD.items) THEN
    RAISE EXCEPTION 'O cancelamento de item só é feito na janela de cancelar item, com a senha de gerente ou admin.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

-- Os gatilhos BEFORE INSERT rodam antes da conferência do ON CONFLICT: o
-- upsert pega a trava pelos dois lados.
DROP TRIGGER IF EXISTS pending_cancelamento_so_pela_funcao ON public.pending;
CREATE TRIGGER pending_cancelamento_so_pela_funcao
  BEFORE INSERT OR UPDATE ON public.pending
  FOR EACH ROW EXECUTE FUNCTION public.comanda_cancelamento_so_pela_funcao();

-- ── Lançar com a lista velha não desfaz nem esbarra no cancelamento ──
-- A versão anterior é a da 20261202 (TD013). Muda só a mescla: o
-- cancelamento do banco vence a lista que chega.
CREATE OR REPLACE FUNCTION public.gravar_itens_comanda(
  p_id        text,
  p_items     jsonb,
  p_base_uids text[]  DEFAULT NULL,
  p_total     numeric DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $fn$
DECLARE
  v_banco      jsonb;
  v_enviados   text[];
  v_conhecidos text[];
  v_items      jsonb;
  v_remotos    jsonb;
  v_mudou      boolean;
  v_total      numeric;
BEGIN
  IF p_id IS NULL OR btrim(p_id) = '' THEN
    RAISE EXCEPTION 'gravar_itens_comanda: id da comanda é obrigatório.'
      USING ERRCODE = '22023';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'gravar_itens_comanda: items precisa ser uma lista JSON.'
      USING ERRCODE = '22023';
  END IF;

  -- A linha travada até o fim da chamada: quem chegar em segundo mescla em
  -- cima do que o primeiro gravou.
  SELECT p.items INTO v_banco
    FROM public.pending p
   WHERE p.id = p_id
     FOR UPDATE;

  -- Comanda que não existe (ou é de outro estabelecimento, pela RLS).
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  v_banco := CASE WHEN jsonb_typeof(v_banco) = 'array' THEN v_banco ELSE '[]'::jsonb END;

  SELECT COALESCE(array_agg(e ->> 'uid') FILTER (WHERE e ->> 'uid' IS NOT NULL), '{}'::text[])
    INTO v_enviados
    FROM jsonb_array_elements(p_items) AS e;
  -- array_remove tira NULL: um NULL dentro do array faria `= ANY(...)`
  -- devolver NULL em vez de false.
  v_conhecidos := COALESCE(array_remove(p_base_uids, NULL), '{}'::text[]) || v_enviados;

  -- A lista que chega, com o cancelamento do banco por cima: a linha
  -- cancelada no banco vence a versão que chega com o mesmo uid, e a linha
  -- ativa de onde saiu um cancelamento parcial que o chamador não viu (o
  -- pedaço cancelado tem uid que ele não conhece) fica como está no banco.
  -- Cada linha que chega é comparada com a do banco de mesmo uid e mesma vez
  -- entre as de mesmo uid: o cancelamento parcial do app de antes deixava o
  -- pedaço cancelado com o uid da linha ativa, logo depois dela, e comparar
  -- tudo com a primeira trocava o pedaço pela linha ativa (ajuste 1).
  SELECT COALESCE(jsonb_agg(
           CASE
             WHEN b.e IS NOT NULL AND public.item_da_comanda_cancelado(b.e) THEN b.e
             WHEN b.e IS NOT NULL AND NOT public.item_da_comanda_cancelado(t.e)
                  AND EXISTS (SELECT 1
                                FROM jsonb_array_elements(v_banco) AS c
                               WHERE public.item_da_comanda_cancelado(c)
                                 AND c ->> 'canceladoDe' = t.e ->> 'uid'
                                 AND NOT (COALESCE(c ->> 'uid', '') = ANY (v_conhecidos)))
               THEN b.e
             ELSE t.e
           END ORDER BY t.ord), '[]'::jsonb)
    INTO v_items
    FROM (SELECT x.e, x.ord,
                 row_number() OVER (PARTITION BY x.e ->> 'uid' ORDER BY x.ord) AS vez
            FROM jsonb_array_elements(p_items) WITH ORDINALITY AS x(e, ord)) AS t
    LEFT JOIN (SELECT d.e,
                      row_number() OVER (PARTITION BY d.e ->> 'uid' ORDER BY d.o) AS vez
                 FROM jsonb_array_elements(v_banco) WITH ORDINALITY AS d(e, o)
                WHERE d.e ->> 'uid' IS NOT NULL) AS b
      ON t.e ->> 'uid' IS NOT NULL
     AND b.e ->> 'uid' = t.e ->> 'uid'
     AND b.vez = t.vez;

  -- Voltam para o fim da lista: o que outro aparelho lançou (uid que o
  -- chamador não conhece, como na 20261202) e a linha cancelada que não veio.
  SELECT COALESCE(jsonb_agg(d.e ORDER BY d.o), '[]'::jsonb)
    INTO v_remotos
    FROM jsonb_array_elements(v_banco) WITH ORDINALITY AS d(e, o)
   WHERE d.e ->> 'uid' IS NOT NULL
     AND NOT (d.e ->> 'uid' = ANY (v_enviados))
     AND ((p_base_uids IS NOT NULL AND NOT (d.e ->> 'uid' = ANY (v_conhecidos)))
          OR public.item_da_comanda_cancelado(d.e));

  v_items := v_items || v_remotos;
  v_mudou := v_items IS DISTINCT FROM p_items;

  -- Total: o do chamador, refeito quando a lista gravada não é a que ele
  -- mandou. Mesma regra de totalItensAtivos: só os itens não cancelados.
  IF p_total IS NULL THEN
    v_total := NULL;
  ELSIF v_mudou THEN
    SELECT round(COALESCE(sum(
             COALESCE(NULLIF(e ->> 'price', '')::numeric, 0)
             * COALESCE(NULLIF(e ->> 'qty', '')::numeric, 1)
           ), 0), 2)
      INTO v_total
      FROM jsonb_array_elements(v_items) AS e
     WHERE jsonb_typeof(e) = 'object' AND NOT public.item_da_comanda_cancelado(e);
  ELSE
    v_total := p_total;
  END IF;

  UPDATE public.pending p
     SET items      = v_items,
         total      = CASE WHEN p_total IS NULL THEN p.total ELSE v_total END,
         updated_at = now()
   WHERE p.id = p_id;

  RETURN jsonb_build_object(
    'items',        v_items,
    'total',        CASE WHEN p_total IS NULL THEN NULL ELSE v_total END,
    'houve_mescla', v_mudou
  );
END
$fn$;

REVOKE EXECUTE ON FUNCTION public.gravar_itens_comanda(text, jsonb, text[], numeric)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gravar_itens_comanda(text, jsonb, text[], numeric)
  TO authenticated;

-- ── O arquivo de comanda cancelada não é reescrito ─────────────────
-- A versão anterior é a da 20261217. Muda o fim do ON CONFLICT: outra comanda
-- que saia com o mesmo id não troca o arquivo de uma cancelada, nem o de uma
-- com item cancelado (ajuste 2 da revisão: é ali que fica quem autorizou), nem
-- o de outro estabelecimento. E essa outra comanda ganha cópia própria, com o
-- id seguido de um sufixo: sair de `pending` sem cópia não acontece (ajuste 1
-- da revisão; antes, ela saía calada, sem número, garçom nem hora). Sem item
-- cancelado, continua valendo o último estado (a reabertura da 20261217); a
-- comanda com item cancelado o usuário comum já não reabre, o gatilho de
-- `pending` recusa inserir.
CREATE OR REPLACE FUNCTION public.arquivar_comanda()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  INSERT INTO public.comandas_arquivadas
    (id, comanda, mesa, total, garcom, criada_em, dados, tenant_id)
  VALUES
    (OLD.id, OLD.comanda, OLD.mesa, OLD.total, OLD.garcom, OLD.created_at,
     to_jsonb(OLD), OLD.tenant_id)
  ON CONFLICT (id) DO UPDATE
     SET comanda      = EXCLUDED.comanda,
         mesa         = EXCLUDED.mesa,
         total        = EXCLUDED.total,
         garcom       = EXCLUDED.garcom,
         dados        = EXCLUDED.dados,
         arquivada_em = now()
   WHERE comandas_arquivadas.dados ->> 'status' IS DISTINCT FROM 'cancelada'
     AND comandas_arquivadas.tenant_id = EXCLUDED.tenant_id
     AND cardinality(public.itens_cancelados_da_comanda(comandas_arquivadas.dados -> 'items')) = 0;

  IF NOT FOUND THEN
    INSERT INTO public.comandas_arquivadas
      (id, comanda, mesa, total, garcom, criada_em, dados, tenant_id)
    VALUES
      (OLD.id || ':' || gen_random_uuid()::text, OLD.comanda, OLD.mesa, OLD.total, OLD.garcom, OLD.created_at,
       to_jsonb(OLD), OLD.tenant_id);
  END IF;
  RETURN OLD;
END;
$fn$;

-- ── 6. A venda cancelada guarda quem autorizou (TD035 completo) ───
-- O cancelamento de venda fechada (20270203) conferia a senha pela
-- verificar_senha_admin e guardava só quem estava logado. Pedido do dono
-- (2026-12-18): registrar também qual gerente autorizou, pela senha. A função
-- passa a conferir pela autorizador_pela_senha (mesma tabela e mesmo limite de
-- tentativas, a senha errada continua devolvida e não levantada) e grava o
-- dono da senha em vendas.cancelamento_autorizado_por. O resto é o da
-- 20270203, linha a linha. As duas travas da venda passam a proteger a coluna
-- nova junto com as quatro do cancelamento: o usuário comum não a escreve
-- direto, nem no INSERT, nem no UPDATE.
ALTER TABLE public.vendas
  ADD COLUMN IF NOT EXISTS cancelamento_autorizado_por text;

CREATE OR REPLACE FUNCTION public.cancelar_venda_fechada(p_venda_id text, p_motivo text, p_senha text)
RETURNS json
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_tenant      uuid := public.tenant_atual_id();
  v_motivo      text := btrim(coalesce(p_motivo, ''));
  v_cancelada   boolean;
  v_quem        text;
  v_autorizador text;
  v_lancamentos integer;
BEGIN
  IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') NOT IN ('caixa', 'gerente', 'admin') THEN
    RAISE EXCEPTION 'Seu usuário não pode cancelar vendas.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_motivo = '' THEN
    RAISE EXCEPTION 'Informe o motivo do cancelamento.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF char_length(v_motivo) > 200 THEN
    RAISE EXCEPTION 'O motivo do cancelamento passa de 200 letras.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- Sem estabelecimento no login, v_tenant é nulo e nada casa: a venda é
  -- "não encontrada", nunca a de outro estabelecimento. A trava da linha
  -- segura dois cancelamentos da mesma venda ao mesmo tempo.
  SELECT v.cancelada INTO v_cancelada
    FROM public.vendas v
   WHERE v.id = p_venda_id
     AND v.tenant_id = v_tenant
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Venda não encontrada neste estabelecimento.'
      USING ERRCODE = 'no_data_found';
  END IF;
  IF v_cancelada IS TRUE THEN
    RAISE EXCEPTION 'Esta venda já foi cancelada.'
      USING ERRCODE = 'GMC01';
  END IF;

  -- Por último, para as recusas acima não gastarem tentativa. A errada
  -- devolve em vez de levantar erro: o erro desfaria a falha contada. O nome
  -- que volta é o do gerente ou admin dono da senha.
  v_autorizador := public.autorizador_pela_senha(p_senha);
  IF v_autorizador IS NULL THEN
    RETURN json_build_object(
      'cancelada', false,
      'recusa', 'senha_incorreta',
      'mensagem', 'Senha incorreta. Apenas admin ou gerente pode cancelar vendas.'
    );
  END IF;

  SELECT COALESCE(NULLIF(u.name, ''), u.username) INTO v_quem
    FROM public.users u
   WHERE u.auth_id = auth.uid()
   LIMIT 1;

  UPDATE public.vendas v
     SET cancelada = true,
         motivo_cancelamento = v_motivo,
         cancelada_por = v_quem,
         cancelamento_autorizado_por = v_autorizador,
         cancelada_em = now()
   WHERE v.id = p_venda_id
     AND v.tenant_id = v_tenant;

  -- A venda já está cancelada nesta transação, que é o que a função dos
  -- lançamentos exige; ela refaz os mesmos recortes e só pega os de origem
  -- venda desta venda que ainda não estavam cancelados.
  v_lancamentos := public.cancelar_lancamentos_da_venda(p_venda_id, v_motivo);

  RETURN json_build_object(
    'cancelada', true,
    'lancamentos_cancelados', v_lancamentos,
    'autorizado_por', v_autorizador
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cancelar_venda_fechada(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancelar_venda_fechada(text, text, text) TO authenticated;

-- O gatilho da 20270203 com a coluna nova entre os campos do cancelamento.
CREATE OR REPLACE FUNCTION public.venda_so_cancelamento()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- O servidor (service role) e o dono do banco seguem livres: correção
  -- administrativa passa por eles, nunca pelo app. O token sozinho não basta:
  -- com claims de service_role e current_user = authenticated, sair aqui
  -- pulava a recusa dos campos abaixo e deixava reescrever a trilha.
  -- O servidor de verdade roda com current_user = service_role.
  IF coalesce(auth.role(), '') NOT IN ('authenticated', 'anon')
     AND current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - ARRAY['cancelada', 'motivo_cancelamento', 'cancelada_por', 'cancelada_em', 'cancelamento_autorizado_por'])
     IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['cancelada', 'motivo_cancelamento', 'cancelada_por', 'cancelada_em', 'cancelamento_autorizado_por']) THEN
    RAISE EXCEPTION 'Venda fechada não pode ser alterada. Para desfazer, cancele a venda.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.cancelada IS TRUE AND NEW.cancelada IS NOT TRUE THEN
    RAISE EXCEPTION 'Venda cancelada não volta a valer.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- TD035: usuário comum não mexe no cancelamento direto na tabela, nem para
  -- cancelar, nem para reescrever o motivo, quem cancelou, quem autorizou ou
  -- a hora. Dentro de cancelar_venda_fechada, current_user é o dono, e ela passa.
  IF current_user IN ('authenticated', 'anon')
     AND (NEW.cancelada, NEW.motivo_cancelamento, NEW.cancelada_por, NEW.cancelada_em, NEW.cancelamento_autorizado_por)
         IS DISTINCT FROM (OLD.cancelada, OLD.motivo_cancelamento, OLD.cancelada_por, OLD.cancelada_em, OLD.cancelamento_autorizado_por) THEN
    RAISE EXCEPTION 'O cancelamento da venda só é feito na janela de cancelar venda, com a senha de gerente ou admin.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS venda_so_cancelamento ON public.vendas;
CREATE TRIGGER venda_so_cancelamento BEFORE UPDATE ON public.vendas
  FOR EACH ROW EXECUTE FUNCTION public.venda_so_cancelamento();

-- A venda nova não nasce cancelada, nem com quem autorizou, pelas mãos do
-- usuário comum (o upsert que traria o cancelamento no lado do INSERT).
CREATE OR REPLACE FUNCTION public.venda_nasce_sem_cancelamento()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon')
     AND (NEW.cancelada IS TRUE
          OR NEW.motivo_cancelamento IS NOT NULL
          OR NEW.cancelada_por IS NOT NULL
          OR NEW.cancelada_em IS NOT NULL
          OR NEW.cancelamento_autorizado_por IS NOT NULL) THEN
    RAISE EXCEPTION 'Venda nova não entra cancelada. Para desfazer uma venda, use a janela de cancelar venda.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS venda_nasce_sem_cancelamento ON public.vendas;
CREATE TRIGGER venda_nasce_sem_cancelamento BEFORE INSERT ON public.vendas
  FOR EACH ROW EXECUTE FUNCTION public.venda_nasce_sem_cancelamento();

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270209_cancelar_comanda_e_item_com_autorizacao');
