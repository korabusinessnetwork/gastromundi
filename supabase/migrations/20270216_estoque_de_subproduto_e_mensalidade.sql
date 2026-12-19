-- ══════════════════════════════════════════════════════════════════
-- 20270216 · O saldo de subproduto só pela função com a senha (TD048, item 1)
--            e a baixa de estoque respeitando o bloqueio da mensalidade.
--            Rodada 214.
--
-- OS DEFEITOS
-- 1. O saldo de subproduto (public.estoque_subprodutos) era gravado direto,
--    sem senha, pelas regras de 20260748: estoque_subprodutos_insert_caixa_gerencia
--    e estoque_subprodutos_update_caixa_gerencia aceitam caixa, gerente e admin,
--    e estoque_subprodutos_delete_gerencia deixa gerente e admin apagarem a
--    linha com saldo. Pela API, qualquer caixa gravava o saldo de um subproduto,
--    sem rastro de quem. A rodada 209 (20270211) fechou isso só para o saldo de
--    produto. E o cadastro de subproduto (salvar_subproduto, 20261126) gravava
--    a quantidade digitada a cada salvar, mesmo sem ninguém ter mexido nela:
--    uma venda feita com a janela aberta voltava o saldo de antes.
-- 2. baixar_estoque, baixar_estoque_subproduto e entrada_estoque rodam como
--    dono, e as regras RESTRICTIVE da mensalidade (*_assinatura_*) não valem
--    para quem roda como dono: com o estabelecimento bloqueado, a baixa e a
--    entrada gravavam, pela API ou pela fila sem internet.
-- 3. (Ajuste da revisão da rodada 214, decisão do integrador.) As duas baixas
--    não conferiam a quantidade, e são abertas ao caixa sem a permissão
--    Estoque, sem senha e sem trilha (TD037). Pela API, a caixa chamava
--    baixar_estoque_subproduto(<Cheddar>, -494, NULL) e o saldo ia de 6 para
--    500; com a quantidade vazia, GREATEST(0, NULL) zerava o saldo. A
--    baixar_estoque tinha o mesmo buraco desde a rodada 209 (8 virava 100).
--
-- A CORREÇÃO, no desenho da rodada 209
-- 1. O gatilho estoque_subprodutos_saldo_so_pela_funcao é o
--    estoque_saldo_so_pela_funcao da 20270211 com subproduto_id no lugar de
--    produto_id: recusa ao usuário comum (current_user 'authenticated' ou
--    'anon') criar a linha com saldo, mudar o saldo, trocar o subproduto da
--    linha e apagar a linha com saldo. O mínimo continua livre e a linha nasce
--    com zero. Passam as funções que rodam como dono (a baixa da venda, a
--    ajustar_estoque_subproduto), o servidor, o dono do banco e a cascata da
--    exclusão do subproduto. Nenhuma regra nova em estoque_subprodutos.
-- 2. ajustar_estoque_subproduto(subproduto, modo, quantidade, op_id) é a
--    ajustar_estoque vigente (20270211) com só estas trocas, conferidas linha a
--    linha pela guarda: o nome e o primeiro parâmetro (p_subproduto_id uuid); o
--    subproduto lido de public.subprodutos no estabelecimento, com a frase
--    "Este subproduto não foi encontrado..."; o saldo lido, criado, travado e
--    gravado em public.estoque_subprodutos por subproduto_id, com a frase
--    "Não foi possível atualizar o estoque deste subproduto."; e a trilha com
--    subproduto_id no lugar de produto_id. Tudo o mais é igual: quem mexe
--    (estoque_quem_ajusta: cargo, cadastro ativo, permissão Estoque,
--    mensalidade), os parâmetros com teto de 1 bilhão, a chave, a liberação do
--    login no prazo (GME01) e quem liberou conferido de novo, e a renovação
--    dos 15 minutos.
--    A LIBERAÇÃO É A MESMA: a liberar_estoque grava uma liberação por login e
--    estabelecimento, e ela vale para o saldo de produto e de subproduto. A
--    senha libera "o estoque", e o subproduto é estoque; duas liberações
--    pediriam a mesma senha duas vezes sem proteger nada a mais.
-- 3. A TRILHA É A MESMA TABELA (estoque_ajustes), com a coluna subproduto_id:
--    produto_id passa a aceitar vazio e a CHECK estoque_ajustes_um_item exige
--    exatamente um dos dois. Por quê: a trilha do estoque é uma só para quem
--    lê (o histórico de ajustes que o TD048 item 3 quer mostrar lê uma tabela,
--    por data), e as regras dela (RLS, a RESTRICTIVE de isolamento, a leitura
--    só da gerência, escrita só pelas funções, a chave única por
--    estabelecimento) já foram revisadas na rodada 209 e valem sem mudar. Uma
--    tabela própria repetiria tudo isso. produto_nome guarda o nome do item,
--    produto ou subproduto; subproduto_id sem chave estrangeira, como
--    produto_id: a trilha fica quando o subproduto sai.
-- 4. salvar_subproduto continua SECURITY INVOKER (as regras de subprodutos
--    valem: só gerente e admin cadastram) e continua tudo ou nada, mas não
--    grava mais a quantidade direto. Mudanças, uma a uma:
--    a. p_quantidade vazio quer dizer "não mexe no saldo" (antes era recusado
--       com o controle de estoque ligado): a tela nova manda vazio quando a
--       quantidade não foi mudada.
--    b. quantidade e mínimo recusam também infinito (antes só NaN e
--       negativo), com as mesmas frases.
--    c. a linha do saldo é criada com zero e o upsert grava só o mínimo.
--    d. quando p_quantidade vem e é diferente do saldo de agora, o saldo vai
--       pela ajustar_estoque_subproduto(v_id, 'saldo', p_quantidade, NULL):
--       sem a liberação no prazo, GME01, e o subproduto não é criado nem
--       alterado (a recusa desfaz a chamada inteira). Igual ao saldo de agora
--       (a aba antiga, que manda sempre a quantidade da janela), não grava
--       nada e não pede senha.
-- 5. baixar_estoque (corpo da 20260919), baixar_estoque_subproduto (corpo da
--    20260830) e entrada_estoque (corpo da 20260901) ganham, logo depois da
--    conferência do cargo e antes de qualquer gravação, só isto:
--      IF public.assinatura_ativa(<estabelecimento do login>) IS NOT TRUE THEN
--        RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
--          USING ERRCODE = 'insufficient_privilege';
--      END IF;
--    A frase e o 42501 são os que o app reconhece
--    (RECUSA_DA_MENSALIDADE_NO_BANCO, avisosDoCancelamento.js): a fila sem
--    internet da rodada 212 para e espera a mensalidade. A venda online com a
--    loja bloqueada já era recusada pela regra da venda, antes da baixa; a
--    venda do delivery pela registrar_venda_delivery (20270212), que confere a
--    mensalidade antes de devolver a lista do estoque e não foi tocada. A
--    entrada_estoque tinha o mesmo buraco (é a devolução do cancelamento e a
--    soma da nota fiscal), e a mudança é a mesma linha. O resto dos três
--    corpos é igual, conferido pela guarda.
-- 6. baixar_estoque e baixar_estoque_subproduto ganham mais dois trechos, e
--    só eles (a guarda confere o corpo vigente mais esta lista exata):
--    a. logo depois da mensalidade, a recusa da quantidade vazia, NaN,
--       infinita ou negativa, com 22023 e a frase "A quantidade da baixa do
--       estoque precisa ser um número igual ou maior que zero.". Depois da
--       mensalidade para a fila sem internet continuar esperando a
--       regularização; antes de qualquer gravação, inclusive da chave e da
--       linha do produto. O app nunca manda essas quantidades: a venda, o
--       combo, as escolhas, a fila e o delivery mandam o que a conta da
--       venda dá (estoqueDaVenda, calcularBaixasSubprodutos), positivo ou
--       zero, e a recusa vira o alerta de baixa que falhou, como qualquer
--       baixa recusada. A entrada_estoque já recusava a vazia, NaN, zero e
--       negativa, e a infinita cai na CHECK do saldo (20270211).
--    b. a baixa zero não muda nada: devolve o saldo de agora, sem gravar o
--       saldo e sem marcar a chave. O app pode mandar zero (a conversão de
--       unidade arredonda para três casas). Na baixar_estoque ela vem depois
--       da linha garantida, que já era do corpo vigente (20260919): sem a
--       linha, a resposta viria vazia e o app acusaria a venda como baixa
--       não aplicada; e a linha de produto de outro estabelecimento continua
--       recusada ali (20270208). Na baixar_estoque_subproduto vem logo depois
--       da recusa da quantidade: o subproduto sem linha continua sem linha,
--       como em qualquer baixa.
--
-- RESÍDUOS: a entrada_estoque e as duas baixas continuam abertas ao caixa sem
-- senha nem trilha (TD037); teto e casas decimais fora da ajustar no TD048
-- item 4.
--
-- Idempotente: ADD COLUMN IF NOT EXISTS, DROP CONSTRAINT IF EXISTS antes do
-- ADD, CREATE OR REPLACE, DROP TRIGGER IF EXISTS. RODAR MANUALMENTE no SQL
-- Editor, DEPOIS do deploy do app e de cada aparelho estar na versão nova
-- (ordem no spec specs/estoque-de-subproduto-e-mensalidade.md).
-- ══════════════════════════════════════════════════════════════════

-- ── 1. A trilha: o produto ou o subproduto ────────────────────────
ALTER TABLE public.estoque_ajustes ADD COLUMN IF NOT EXISTS subproduto_id uuid;
ALTER TABLE public.estoque_ajustes ALTER COLUMN produto_id DROP NOT NULL;
ALTER TABLE public.estoque_ajustes DROP CONSTRAINT IF EXISTS estoque_ajustes_um_item;
ALTER TABLE public.estoque_ajustes ADD CONSTRAINT estoque_ajustes_um_item
  CHECK (num_nonnulls(produto_id, subproduto_id) = 1);

COMMENT ON TABLE public.estoque_ajustes IS
  'Trilha das entradas e ajustes do saldo do estoque, de produto (20270211) e de subproduto (20270216): quem ajustou e quem liberou com a senha. Só ajustar_estoque, ajustar_estoque_subproduto e importar_estoque escrevem; gerente e admin leem.';
COMMENT ON COLUMN public.estoque_ajustes.produto_nome IS
  'O nome do item na hora do ajuste: o do produto ou o do subproduto.';
COMMENT ON COLUMN public.estoque_ajustes.subproduto_id IS
  'O subproduto ajustado (20270216). Sem chave estrangeira, como produto_id: a trilha fica quando o subproduto sai.';

-- ── 2. O gatilho: usuário comum não muda o saldo de subproduto direto ─
CREATE OR REPLACE FUNCTION public.estoque_subprodutos_saldo_so_pela_funcao()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- O estoque_saldo_so_pela_funcao da 20270211 com subproduto_id no lugar de
  -- produto_id. Dentro das funções do banco, do servidor, do dono do banco e
  -- da cascata da exclusão de subproduto, current_user não é o do app, e eles
  -- passam. O token não decide: dentro da função ele continua dizendo
  -- 'authenticated'. Trocar o subproduto da linha também muda saldo: leva o
  -- saldo de um subproduto para outro sem tocar na coluna.
  IF current_user IN ('authenticated', 'anon') THEN
    IF (TG_OP = 'INSERT' AND NEW.quantidade IS DISTINCT FROM 0)
       OR (TG_OP = 'UPDATE' AND (NEW.quantidade IS DISTINCT FROM OLD.quantidade
                                 OR NEW.subproduto_id IS DISTINCT FROM OLD.subproduto_id))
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

DROP TRIGGER IF EXISTS estoque_subprodutos_saldo_so_pela_funcao ON public.estoque_subprodutos;
CREATE TRIGGER estoque_subprodutos_saldo_so_pela_funcao
  BEFORE INSERT OR UPDATE OR DELETE ON public.estoque_subprodutos
  FOR EACH ROW EXECUTE FUNCTION public.estoque_subprodutos_saldo_so_pela_funcao();

-- ── 3. Dar entrada e ajustar o saldo de subproduto ────────────────
CREATE OR REPLACE FUNCTION public.ajustar_estoque_subproduto(p_subproduto_id uuid, p_modo text, p_quantidade numeric, p_op_id uuid DEFAULT NULL)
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

  -- A função roda como dono: a RLS de subprodutos não vale aqui, o recorte do
  -- estabelecimento tem de ser explícito. v_produto guarda o nome do
  -- subproduto (o nome da variável é o da ajustar_estoque, de propósito).
  SELECT s.nome INTO v_produto
    FROM public.subprodutos s
   WHERE s.id = p_subproduto_id
     AND s.tenant_id = v_tenant;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Este subproduto não foi encontrado no estabelecimento. Atualize a tela e tente de novo.'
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
      FROM public.estoque_subprodutos e
     WHERE e.subproduto_id = p_subproduto_id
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

  -- A linha do saldo: nasce com zero na primeira vez (o subproduto que passou
  -- a controlar estoque), e fica travada até o fim, para duas gravações ao
  -- mesmo tempo, ou a baixa de uma venda, não se perderem.
  INSERT INTO public.estoque_subprodutos (subproduto_id, tenant_id)
  VALUES (p_subproduto_id, v_tenant)
  ON CONFLICT (subproduto_id) DO NOTHING;

  SELECT e.quantidade INTO v_antes
    FROM public.estoque_subprodutos e
   WHERE e.subproduto_id = p_subproduto_id
     AND e.tenant_id = v_tenant
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Não foi possível atualizar o estoque deste subproduto.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF p_modo = 'entrada' THEN
    v_depois := v_antes + p_quantidade;
  ELSE
    v_depois := p_quantidade;
  END IF;

  UPDATE public.estoque_subprodutos e
     SET quantidade = v_depois,
         updated_at = now()
   WHERE e.subproduto_id = p_subproduto_id
     AND e.tenant_id = v_tenant
  RETURNING e.quantidade, e.minimo INTO v_depois, v_minimo;

  INSERT INTO public.estoque_ajustes (tenant_id, subproduto_id, produto_nome, modo, quantidade, saldo_antes, saldo_depois, ajustado_por, autorizado_por, op_id)
  VALUES (v_tenant, p_subproduto_id, v_produto, p_modo, p_quantidade, v_antes, v_depois, v_usuario, v_autorizador, p_op_id);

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

REVOKE ALL ON FUNCTION public.ajustar_estoque_subproduto(uuid, text, numeric, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ajustar_estoque_subproduto(uuid, text, numeric, uuid) TO authenticated;

COMMENT ON FUNCTION public.ajustar_estoque_subproduto(uuid, text, numeric, uuid) IS
  'Entrada (soma) ou ajuste (absoluto) do saldo de um subproduto, com a liberação da senha de um gerente ou admin no prazo (a mesma da ajustar_estoque) e a trilha em estoque_ajustes. 20270216.';

-- ── 4. O cadastro de subproduto só mexe no saldo pela função ──────
CREATE OR REPLACE FUNCTION public.salvar_subproduto(
  p_id               uuid,
  p_nome             text,
  p_categoria        text,
  p_preco            numeric,
  p_unidade_medida   text,
  p_controla_estoque boolean,
  p_ativo            boolean,
  p_quantidade       numeric,
  p_minimo           numeric
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF p_nome IS NULL OR btrim(p_nome) = '' THEN
    RAISE EXCEPTION 'Informe o nome.' USING ERRCODE = 'P0001';
  END IF;
  -- NaN em numeric é ordenado como o MAIOR valor e passaria por ">= 0".
  IF p_preco IS NULL OR p_preco = 'NaN'::numeric OR p_preco < 0 THEN
    RAISE EXCEPTION 'Preço inválido.' USING ERRCODE = 'P0001';
  END IF;
  IF COALESCE(p_controla_estoque, false) THEN
    -- 20270216: a quantidade vazia quer dizer "não mexe no saldo" (a tela
    -- manda vazio quando ela não foi mudada); infinito também é recusado.
    IF p_quantidade = 'NaN'::numeric OR p_quantidade IN ('Infinity'::numeric, '-Infinity'::numeric) OR p_quantidade < 0 THEN
      RAISE EXCEPTION 'Quantidade em estoque inválida.' USING ERRCODE = 'P0001';
    END IF;
    IF p_minimo IS NULL OR p_minimo = 'NaN'::numeric OR p_minimo IN ('Infinity'::numeric, '-Infinity'::numeric) OR p_minimo < 0 THEN
      RAISE EXCEPTION 'Estoque mínimo inválido.' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.subprodutos (nome, categoria, preco, unidade_medida, controla_estoque, ativo, updated_at)
    VALUES (btrim(p_nome), p_categoria, p_preco, p_unidade_medida, COALESCE(p_controla_estoque, false), COALESCE(p_ativo, true), now())
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.subprodutos
       SET nome = btrim(p_nome),
           categoria = p_categoria,
           preco = p_preco,
           unidade_medida = p_unidade_medida,
           controla_estoque = COALESCE(p_controla_estoque, false),
           ativo = COALESCE(p_ativo, true),
           updated_at = now()
     WHERE id = p_id
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'Este subproduto não existe mais, ou seu usuário não pode alterá-lo.' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  IF COALESCE(p_controla_estoque, false) THEN
    -- 20270216: o mínimo grava direto, e a linha nasce com saldo zero. O saldo
    -- só muda pela ajustar_estoque_subproduto, com a liberação da senha, e só
    -- quando a quantidade mandada é diferente da de agora: a aba antiga manda
    -- sempre a quantidade da janela, e salvar só o nome não pede senha. Sem a
    -- liberação, GME01 desfaz a chamada inteira (tudo ou nada).
    INSERT INTO public.estoque_subprodutos AS e (subproduto_id, minimo, updated_at)
    VALUES (v_id, p_minimo, now())
    ON CONFLICT (subproduto_id) DO UPDATE
       SET minimo = EXCLUDED.minimo,
           updated_at = now();

    IF p_quantidade IS NOT NULL AND p_quantidade IS DISTINCT FROM (
      SELECT e.quantidade FROM public.estoque_subprodutos e WHERE e.subproduto_id = v_id
    ) THEN
      PERFORM public.ajustar_estoque_subproduto(v_id, 'saldo', p_quantidade, NULL);
    END IF;
  END IF;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.salvar_subproduto(uuid, text, text, numeric, text, boolean, boolean, numeric, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salvar_subproduto(uuid, text, text, numeric, text, boolean, boolean, numeric, numeric) TO authenticated;

-- ── 5. A baixa da venda e a entrada da devolução com a mensalidade ─
-- Corpo vigente de cada uma (baixar_estoque 20260919, baixar_estoque_subproduto
-- 20260830, entrada_estoque 20260901) mais a recusa da mensalidade; nas duas
-- baixas, também a recusa da quantidade estranha e a baixa zero (ajuste da
-- revisão), e nada mais.
CREATE OR REPLACE FUNCTION public.baixar_estoque(
  p_produto_id bigint,
  p_qtd        numeric,
  p_op_id      uuid DEFAULT NULL
)
RETURNS TABLE (quantidade numeric, minimo numeric)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Fail-closed: claim ausente/NULL (anon, token adulterado) → RAISE.
  IF NOT COALESCE(
       (auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin'),
       false) THEN
    RAISE EXCEPTION 'Sem permissão para baixar estoque.';
  END IF;

  -- 20270216 (rodada 214): a loja bloqueada pela mensalidade não mexe no
  -- estoque. A função roda como dono, e as regras RESTRICTIVE da mensalidade
  -- (*_assinatura_*) não valem para ela. A frase e o código são os que o app
  -- reconhece (RECUSA_DA_MENSALIDADE_NO_BANCO): a fila sem internet para e
  -- espera a mensalidade em vez de descartar a baixa. Vem antes de qualquer
  -- gravação, inclusive da chave da baixa: regularizada a mensalidade, o
  -- reenvio com a mesma chave entra uma vez.
  IF public.assinatura_ativa(public.tenant_atual_id()) IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- 20270216 (ajuste da revisão da rodada 214): a quantidade que a venda
  -- nunca manda. Aberta ao caixa sem senha nem trilha, a baixa negativa
  -- somava no saldo e a vazia zerava (GREATEST(0, NULL) é 0). NaN é maior
  -- que qualquer número em numeric: passaria pelo "< 0" sozinho.
  IF p_qtd IS NULL OR p_qtd = 'NaN'::numeric OR p_qtd IN ('Infinity'::numeric, '-Infinity'::numeric) OR p_qtd < 0 THEN
    RAISE EXCEPTION 'A quantidade da baixa do estoque precisa ser um número igual ou maior que zero.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- Garante a linha do produto no tenant de quem está vendendo. `DO NOTHING`
  -- porque o caso normal é a linha já existir; e se ela existir em OUTRO
  -- tenant, o conflito não a rouba — o UPDATE abaixo não vai achá-la e o app
  -- acusa a baixa não aplicada, que é o certo.
  -- quantidade e minimo ficam com os defaults da tabela (0 e 10).
  INSERT INTO public.estoque (produto_id, tenant_id)
  VALUES (p_produto_id, public.tenant_atual_id())
  ON CONFLICT (produto_id) DO NOTHING;

  -- 20270216 (ajuste da revisão da rodada 214): a baixa zero não muda nada.
  -- Devolve o saldo de agora, sem gravar e sem marcar a chave. Vem depois da
  -- linha garantida: sem ela o app acusaria a venda como baixa não aplicada.
  IF p_qtd = 0 THEN
    RETURN QUERY
    SELECT e.quantidade, e.minimo
      FROM public.estoque e
     WHERE e.produto_id = p_produto_id
       AND e.tenant_id  = public.tenant_atual_id();
    RETURN;
  END IF;

  IF p_op_id IS NOT NULL THEN
    INSERT INTO public.estoque_baixas_aplicadas (op_id, tenant_id, produto_id, qtd)
    VALUES (p_op_id, public.tenant_atual_id(), p_produto_id, p_qtd)
    ON CONFLICT (op_id) DO NOTHING;

    -- Nada inserido = esta baixa já foi aplicada antes. Devolve o saldo
    -- de agora (o app precisa dele para o alerta de mínimo) sem repetir
    -- o desconto.
    IF NOT FOUND THEN
      RETURN QUERY
      SELECT e.quantidade, e.minimo
        FROM public.estoque e
       WHERE e.produto_id = p_produto_id
         AND e.tenant_id  = public.tenant_atual_id();
      RETURN;
    END IF;
  END IF;

  RETURN QUERY
  UPDATE public.estoque e
     SET quantidade = GREATEST(0, e.quantidade - p_qtd),
         updated_at = now()
   WHERE e.produto_id = p_produto_id
     AND e.tenant_id  = public.tenant_atual_id()
  RETURNING e.quantidade, e.minimo;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.baixar_estoque(bigint, numeric, uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.baixar_estoque(bigint, numeric, uuid) FROM anon;
GRANT  EXECUTE ON FUNCTION public.baixar_estoque(bigint, numeric, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.baixar_estoque_subproduto(
  p_subproduto_id uuid,
  p_qtd           numeric,
  p_op_id         uuid DEFAULT NULL
)
RETURNS TABLE (quantidade numeric, minimo numeric)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT COALESCE(
       (auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin'),
       false) THEN
    RAISE EXCEPTION 'Sem permissão para baixar estoque.';
  END IF;

  -- 20270216 (rodada 214): a loja bloqueada pela mensalidade não mexe no
  -- estoque. A função roda como dono, e as regras RESTRICTIVE da mensalidade
  -- (*_assinatura_*) não valem para ela. A frase e o código são os que o app
  -- reconhece (RECUSA_DA_MENSALIDADE_NO_BANCO): a fila sem internet para e
  -- espera a mensalidade em vez de descartar a baixa. Vem antes de qualquer
  -- gravação, inclusive da chave da baixa: regularizada a mensalidade, o
  -- reenvio com a mesma chave entra uma vez.
  IF public.assinatura_ativa(public.tenant_atual_id()) IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- 20270216 (ajuste da revisão da rodada 214): a quantidade que a venda
  -- nunca manda. Aberta ao caixa sem senha nem trilha, a baixa negativa
  -- somava no saldo e a vazia zerava (GREATEST(0, NULL) é 0). NaN é maior
  -- que qualquer número em numeric: passaria pelo "< 0" sozinho.
  IF p_qtd IS NULL OR p_qtd = 'NaN'::numeric OR p_qtd IN ('Infinity'::numeric, '-Infinity'::numeric) OR p_qtd < 0 THEN
    RAISE EXCEPTION 'A quantidade da baixa do estoque precisa ser um número igual ou maior que zero.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- 20270216 (ajuste da revisão da rodada 214): a baixa zero não muda nada.
  -- Devolve o saldo de agora, sem gravar e sem marcar a chave.
  IF p_qtd = 0 THEN
    RETURN QUERY
    SELECT e.quantidade, e.minimo
      FROM public.estoque_subprodutos e
     WHERE e.subproduto_id = p_subproduto_id
       AND e.tenant_id     = public.tenant_atual_id();
    RETURN;
  END IF;

  IF p_op_id IS NOT NULL THEN
    INSERT INTO public.estoque_baixas_aplicadas (op_id, tenant_id, subproduto_id, qtd)
    VALUES (p_op_id, public.tenant_atual_id(), p_subproduto_id, p_qtd)
    ON CONFLICT (op_id) DO NOTHING;

    IF NOT FOUND THEN
      RETURN QUERY
      SELECT e.quantidade, e.minimo
        FROM public.estoque_subprodutos e
       WHERE e.subproduto_id = p_subproduto_id
         AND e.tenant_id     = public.tenant_atual_id();
      RETURN;
    END IF;
  END IF;

  RETURN QUERY
  UPDATE public.estoque_subprodutos e
     SET quantidade = GREATEST(0, e.quantidade - p_qtd),
         updated_at = now()
   WHERE e.subproduto_id = p_subproduto_id
     AND e.tenant_id     = public.tenant_atual_id()
  RETURNING e.quantidade, e.minimo;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.baixar_estoque_subproduto(uuid, numeric, uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.baixar_estoque_subproduto(uuid, numeric, uuid) FROM anon;
GRANT  EXECUTE ON FUNCTION public.baixar_estoque_subproduto(uuid, numeric, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.entrada_estoque(
  p_produto_id bigint,
  p_delta      numeric,
  p_op_id      uuid DEFAULT NULL
)
RETURNS TABLE (quantidade numeric, minimo numeric)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant uuid := public.tenant_atual_id();
BEGIN
  -- Fail-closed: claim ausente/NULL (anon, token adulterado) → RAISE.
  IF NOT COALESCE(
       (auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin'),
       false) THEN
    RAISE EXCEPTION 'Sem permissão para dar entrada em estoque.';
  END IF;

  -- 20270216 (rodada 214): a loja bloqueada pela mensalidade não mexe no
  -- estoque. A função roda como dono, e as regras RESTRICTIVE da mensalidade
  -- (*_assinatura_*) não valem para ela. A frase e o código são os que o app
  -- reconhece (RECUSA_DA_MENSALIDADE_NO_BANCO): a fila sem internet para e
  -- espera a mensalidade em vez de descartar a baixa. Vem antes de qualquer
  -- gravação, inclusive da chave da baixa: regularizada a mensalidade, o
  -- reenvio com a mesma chave entra uma vez.
  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Delta inválido nunca chega ao saldo. O teste de NaN é explícito porque
  -- em numeric o Postgres ordena NaN COMO O MAIOR VALOR: 'NaN' > 0 é TRUE
  -- e passaria pelo `> 0` sozinho.
  IF p_delta IS NULL OR p_delta = 'NaN'::numeric OR NOT (p_delta > 0) THEN
    RAISE EXCEPTION 'Quantidade de entrada inválida: %', p_delta;
  END IF;

  -- A função roda como owner, então a RLS de products NÃO se aplica aqui:
  -- a checagem de tenant tem que ser explícita, senão um token de outro
  -- estabelecimento mexeria no saldo deste.
  IF NOT EXISTS (
    SELECT 1 FROM public.products p
     WHERE p.id = p_produto_id AND p.tenant_id = v_tenant
  ) THEN
    RAISE EXCEPTION 'Produto % não pertence a este estabelecimento.', p_produto_id;
  END IF;

  IF p_op_id IS NOT NULL THEN
    INSERT INTO public.estoque_baixas_aplicadas (op_id, tenant_id, produto_id, qtd, tipo)
    VALUES (p_op_id, v_tenant, p_produto_id, p_delta, 'entrada')
    ON CONFLICT (op_id) DO NOTHING;

    -- Nada inserido = esta entrada já foi aplicada antes. Devolve o saldo
    -- de agora sem somar de novo.
    IF NOT FOUND THEN
      RETURN QUERY
      SELECT e.quantidade, e.minimo
        FROM public.estoque e
       WHERE e.produto_id = p_produto_id
         AND e.tenant_id  = v_tenant;
      RETURN;
    END IF;
  END IF;

  -- Produto que nunca teve linha de estoque passa a ter (é o primeiro
  -- recebimento dele); produto que já tem, soma sobre o saldo do banco.
  -- O `minimo` fica no DEFAULT da tabela na primeira vez e é preservado
  -- nas seguintes.
  RETURN QUERY
  INSERT INTO public.estoque AS e (produto_id, tenant_id, quantidade, updated_at)
  VALUES (p_produto_id, v_tenant, p_delta, now())
  ON CONFLICT (produto_id) DO UPDATE
     SET quantidade = e.quantidade + p_delta,
         updated_at = now()
   WHERE e.tenant_id = v_tenant
  RETURNING e.quantidade, e.minimo;

  -- Linha existe mas é de outro tenant (só acontece com dado corrompido:
  -- o produto passou a checagem acima). O DO UPDATE ... WHERE não fez
  -- nada e devolveria zero linhas em silêncio — melhor estourar.
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Não foi possível atualizar o estoque do produto %.', p_produto_id;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.entrada_estoque(bigint, numeric, uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.entrada_estoque(bigint, numeric, uuid) FROM anon;
GRANT  EXECUTE ON FUNCTION public.entrada_estoque(bigint, numeric, uuid) TO authenticated;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270216_estoque_de_subproduto_e_mensalidade');
