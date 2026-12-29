-- ══════════════════════════════════════════════════════════════════
-- 20270512 · Estoque: a chave das baixas é de cada estabelecimento, as
--            importações travam o estoque na ordem do produto, e a entrada
--            sem senha é só do gerente e do administrador ativos.
-- Rodada 333 (TD085, TD090 e TD037; decisões do dono de 26/12/2026).
--
-- OS DEFEITOS
-- 1. TD085. A chave de estoque_baixas_aplicadas era uma só para todos os
--    estabelecimentos (op_id, chave primária desde a 20260830), e a caixa
--    grava a chave que quiser pela baixar_estoque e pela entrada_estoque.
--    Quem soubesse o id de uma venda de outra loja ocupava antes a chave da
--    baixa dela: a baixa daquela loja era recusada (a recusa com aviso da
--    20270412), o Jarvas avisava e o cancelamento mandava conferir.
-- 2. TD090. A importar_nota_fiscal (20261124) e a importar_estoque (20270211)
--    travavam as linhas do estoque na ordem dos itens da nota e da planilha;
--    a devolução do cancelamento (20270412) trava na ordem do produto. Com as
--    duas ao mesmo tempo, o banco derrubava uma por impasse: a nota ou a
--    planilha inteira era desfeita, com o erro na tela.
-- 3. TD037. A entrada_estoque somava no saldo para o caixa, sem senha e sem
--    trilha. O motivo era a devolução do cancelamento, que desde a 20270412
--    é do banco; o app não a chama mais.
-- Provado no cenário de banco 202 (visto falhando antes desta migration).
--
-- O CONSERTO
-- 1. estoque_baixas_aplicadas: tenant_id passa a NOT NULL e a chave primária
--    passa a ser (tenant_id, op_id). Antes de mudar, a migration confere a
--    tabela e desiste sem mudar nada, com a frase do problema, se houver
--    linha sem estabelecimento ou chave repetida no mesmo estabelecimento.
--    baixar_estoque, baixar_estoque_subproduto, entrada_estoque e
--    estoque_devolver_da_venda (as funções que gravam na tabela) passam a
--    usar a chave nova em todo ON CONFLICT e em toda procura pela chave. A
--    recusa da baixa com a chave de outro estabelecimento (20270412) sai: a
--    chave de outra loja não conflita mais, e o caso ficou impossível. A
--    mesma operação repetida no mesmo estabelecimento continua idempotente.
-- 2. importar_nota_fiscal e importar_estoque percorrem os itens na ordem do
--    produto (e, no mesmo produto, na ordem da nota ou da planilha), a mesma
--    ordem da devolução e da baixa do delivery (produto, depois subproduto,
--    cada um pelo id). A planilha confere todas as linhas antes de gravar a
--    primeira, com as mesmas recusas e frases de antes.
-- 3. entrada_estoque: só gerente e administrador ativos neste
--    estabelecimento pelo cadastro de agora (gestao_ativa_no_cadastro, da
--    20270313), como as outras funções da gestão. A pessoa com a permissão
--    Estoque continua dando entrada pela tela de Estoque, com a senha e a
--    trilha (ajustar_estoque, 20270211). A nota fiscal, da gerência, continua
--    somando por aqui.
-- 4. (ajuste da revisão, S-1) importar_nota_fiscal confere o cadastro no
--    primeiro IF, como a entrada_estoque: o gerente desligado, com o token
--    ainda valendo, gravava a nota sem item vinculado, porque só a soma do
--    saldo conferia o cadastro. E notas_fiscais, notas_fiscais_itens e
--    estoque_entradas ganham as travas RESTRICTIVE de criar, mudar e apagar só
--    para a gestão ativa no cadastro (gestao_ativa_no_cadastro), por cima das
--    regras do cargo do token, como a 20270331 fez no cardápio: a gravação
--    direta pela API também fecha. A leitura não muda. O app não grava nelas
--    direto (a nota é a importar_nota_fiscal); o servidor e as funções do
--    dono do banco não passam pela RLS.
-- 5. (ajuste da revisão, B-02) baixar_estoque, baixar_estoque_subproduto e
--    entrada_estoque recusam o token sem estabelecimento no primeiro IF, com
--    a frase. Antes passava pela mensalidade (assinatura_ativa(NULL) é
--    verdade, a 20270111 devolve verdade sem linha de assinatura) e quem
--    recusava era a linha sem estabelecimento (23502), o gatilho do estoque
--    ou a conferência do cadastro, cada um com uma frase que não dizia isso.
--
-- O QUE CONTINUA IGUAL
-- - cancelar_venda_devolvendo_estoque e cancelar_venda_fechada.
-- - A ordem das recusas, a baixa zero, o que saiu e a resposta das baixas.
-- - O zerar pela baixar_estoque (a caixa ainda zera um saldo com uma baixa
--   positiva enorme, sem trilha): continua aberto no TD037, por decisão do
--   dono.
--
-- ORDEM DE PUBLICAÇÃO: o app desta rodada primeiro (ele não chama mais a
-- entrada_estoque), esta migration depois. Na ordem inversa nada da tela
-- quebra: o app de antes só chamava a entrada_estoque quando o banco não
-- tinha a ajustar_estoque, e produção tem as duas. A função de servidor
-- importar-dados (a planilha de estoque em lotes na ordem do produto) vai
-- para produção quando o dono der o ok, antes ou depois desta migration.
--
-- QUANDO APLICAR: fora do horário de movimento, como a 20270412 (em
-- produção, a última baixa é de 10/08/2026). Do começo da migration até o
-- COMMIT, estoque_baixas_aplicadas e as três tabelas da nota ficam só para
-- ela (ACCESS EXCLUSIVE). A baixar_estoque que começa nesse intervalo já leva
-- o corpo de antes, com ON CONFLICT (op_id), espera a tabela e, depois do
-- COMMIT, falha, porque a chave (op_id) não existe mais: a baixa daquela
-- venda se perde. Não volta sozinha: o app desfaz o desconto da tela e abre
-- o alerta do Jarvas "Estoque não descontado: <produto>", com o produto e a
-- quantidade, e o gestor confere a contagem. O cancelamento de venda que
-- começa nesse intervalo também quebra: a cancelar_venda_devolvendo_estoque
-- cancela a venda, e a estoque_devolver_da_venda de antes grava as marcas
-- baixa_cancelada com ON CONFLICT (op_id), espera a tabela e falha do mesmo
-- jeito (42P10). A venda fica cancelada, nada volta ao estoque, a marca não
-- fica (a baixa da fila que chegar depois com a chave da venda desconta), e a
-- janela "Venda cancelada" manda conferir os produtos; não há alerta do
-- Jarvas. A consulta só lendo que lista esses cancelamentos (venda cancelada
-- no intervalo sem devolução nem marca) e a conferência depois de aplicar
-- estão em specs/estoque-chave-por-loja-e-importacoes-em-ordem.md,
-- seção 7. Manter um índice único só em op_id durante a troca evitaria a
-- falha, mas é a unicidade comum a todos os estabelecimentos, o defeito do
-- TD085: não fica.
--
-- PARA VOLTAR ATRÁS: supabase/ops/VOLTAR_20270512_estoque_chave_por_loja.sql,
-- inteiro no SQL Editor, numa execução só (BEGIN e COMMIT dele), também fora
-- do horário de movimento. Na ordem: confere que nenhuma chave está em dois
-- estabelecimentos (se estiver, desiste sem mudar nada e diz quantas); cria
-- um índice único só em op_id ao lado da chave nova, para os dois tipos de
-- corpo funcionarem durante a troca; reaplica os corpos de antes (as duas
-- baixas e a devolução da 20270412, a entrada_estoque da 20270216, a
-- importar_estoque da 20270211 e a importar_nota_fiscal da 20261124) e tira
-- as travas das tabelas da nota; e só então troca a chave de volta para
-- (op_id), usando aquele índice. tenant_id NOT NULL fica. Reaplicar só a
-- 20270412 com a chave nova, como dizia a versão anterior deste cabeçalho,
-- parava a baixa de todas as lojas no meio do caminho (o ON CONFLICT (op_id)
-- sem índice que case), e o cenário 202, bloco 15, mostra isso.
--
-- Idempotente: confere antes, troca a chave só quando ela ainda não é a
-- nova, CREATE OR REPLACE. RODAR MANUALMENTE no SQL Editor, inteira.
-- ══════════════════════════════════════════════════════════════════

DO $dep$
BEGIN
  IF to_regprocedure('public.estoque_devolver_da_venda(text)') IS NULL
     OR to_regprocedure('public.cancelar_venda_devolvendo_estoque(text, text, text)') IS NULL
     OR to_regprocedure('public.gestao_ativa_no_cadastro()') IS NULL
     OR to_regprocedure('public.importar_estoque(jsonb)') IS NULL
     OR to_regprocedure('public.importar_nota_fiscal(jsonb, jsonb)') IS NULL
     OR to_regprocedure('public.entrada_estoque(bigint, numeric, uuid)') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = 'public' AND table_name = 'estoque_baixas_aplicadas' AND column_name = 'saiu') THEN
    RAISE EXCEPTION 'Estoque com a chave por estabelecimento: aplique a 20270211, a 20270216, a 20270313 e a 20270412 antes desta.';
  END IF;
END
$dep$;

-- ── 1. A tabela, conferida antes de mudar ─────────────────────────
-- A tabela fica só para a migration até o fim da transação do SQL Editor:
-- uma baixa gravada entre a conferência e a troca da chave não escapa dela.
-- O pedido não espera (NOWAIT), como na 20270413: com a tabela em uso, tenta
-- de novo a cada 50 ms por até 3 segundos, e desiste sem mudar nada. Quem
-- grava nela são só as funções de baixa, entrada e devolução, que terminam
-- em milissegundos. As três tabelas da nota vêm no mesmo pedido (ajuste da
-- revisão, S-1): as travas novas delas (seção 6b) pedem cada uma só para si, e
-- pedir tudo de uma vez, no começo, evita esperar uma delas com a tabela das
-- baixas já parada.
DO $confere$
DECLARE
  v_prazo     timestamptz := clock_timestamp() + interval '3 seconds';
  v_nulas     bigint;
  v_repetidas bigint;
BEGIN
  LOOP
    BEGIN
      LOCK TABLE public.estoque_baixas_aplicadas, public.notas_fiscais, public.notas_fiscais_itens, public.estoque_entradas
        IN ACCESS EXCLUSIVE MODE NOWAIT;
      EXIT;
    EXCEPTION WHEN lock_not_available THEN
      IF clock_timestamp() >= v_prazo THEN
        RAISE EXCEPTION 'As baixas do estoque ou as notas fiscais estão em uso agora. Nada mudou: rode a migration de novo em alguns instantes.'
          USING ERRCODE = 'lock_not_available';
      END IF;
      PERFORM pg_sleep(0.05);
    END;
  END LOOP;

  SELECT count(*) INTO v_nulas
    FROM public.estoque_baixas_aplicadas
   WHERE tenant_id IS NULL;
  IF v_nulas > 0 THEN
    RAISE EXCEPTION 'Nada mudou: % linha(s) de estoque_baixas_aplicadas não têm estabelecimento (tenant_id vazio), e a chave nova é por estabelecimento. Descubra de qual estabelecimento é cada uma (pelo produto ou pelo subproduto) antes de aplicar de novo.', v_nulas
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT count(*) INTO v_repetidas
    FROM (SELECT 1
            FROM public.estoque_baixas_aplicadas
           GROUP BY tenant_id, op_id
          HAVING count(*) > 1) r;
  IF v_repetidas > 0 THEN
    RAISE EXCEPTION 'Nada mudou: % chave(s) de estoque_baixas_aplicadas aparecem mais de uma vez no mesmo estabelecimento, e a chave nova não aceita repetição. Confira essas linhas antes de aplicar de novo.', v_repetidas
      USING ERRCODE = 'unique_violation';
  END IF;
END
$confere$;

-- ── 2. A chave é de cada estabelecimento ──────────────────────────
ALTER TABLE public.estoque_baixas_aplicadas ALTER COLUMN tenant_id SET NOT NULL;

DO $chave$
DECLARE
  v_nome text;
  v_def  text;
BEGIN
  SELECT c.conname, pg_get_constraintdef(c.oid) INTO v_nome, v_def
    FROM pg_constraint c
   WHERE c.conrelid = 'public.estoque_baixas_aplicadas'::regclass
     AND c.contype = 'p';
  IF v_def IS DISTINCT FROM 'PRIMARY KEY (tenant_id, op_id)' THEN
    IF v_nome IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.estoque_baixas_aplicadas DROP CONSTRAINT %I', v_nome);
    END IF;
    ALTER TABLE public.estoque_baixas_aplicadas
      ADD CONSTRAINT estoque_baixas_aplicadas_pkey PRIMARY KEY (tenant_id, op_id);
  END IF;
END
$chave$;

COMMENT ON TABLE public.estoque_baixas_aplicadas IS
  'Chaves de idempotência das baixas e entradas de estoque já aplicadas, e as devoluções do cancelamento. A chave é (tenant_id, op_id) desde a 20270512: cada estabelecimento tem as suas, e a chave que outro gravou não conflita. Impede que o reenvio de uma RPC offline desconte o mesmo item duas vezes. Só as funções do banco escrevem aqui.';

-- ── 3. As baixas com a chave por estabelecimento ──────────────────
-- Corpo vigente de cada uma (20270412) com a chave nova no ON CONFLICT e na
-- gravação do que saiu, e sem a recusa da chave de outro estabelecimento,
-- que não tem mais como acontecer.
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
DECLARE
  v_antes  numeric;
  v_depois numeric;
  v_minimo numeric;
  v_achou  boolean;
BEGIN
  -- 20270512 (ajuste da revisão, B-02): o token sem estabelecimento é recusado
  -- aqui, com a frase. A mensalidade não o recusa (sem estabelecimento não há
  -- assinatura, e assinatura_ativa(NULL) é verdade), e a chave nem teria dono.
  IF public.tenant_atual_id() IS NULL THEN
    RAISE EXCEPTION 'Este acesso não tem estabelecimento. Saia e entre de novo para mexer no estoque.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Fail-closed: claim ausente/NULL (anon, token adulterado) → RAISE.
  IF NOT COALESCE(
       (auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin'),
       false) THEN
    RAISE EXCEPTION 'Sem permissão para baixar estoque.';
  END IF;

  -- 20270216 (rodada 214): a loja bloqueada pela mensalidade não mexe no
  -- estoque. Vem antes de qualquer gravação, inclusive da chave da baixa.
  IF public.assinatura_ativa(public.tenant_atual_id()) IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- 20270216: a quantidade que a venda nunca manda (nula, NaN, infinita,
  -- negativa).
  IF p_qtd IS NULL OR p_qtd = 'NaN'::numeric OR p_qtd IN ('Infinity'::numeric, '-Infinity'::numeric) OR p_qtd < 0 THEN
    RAISE EXCEPTION 'A quantidade da baixa do estoque precisa ser um número igual ou maior que zero.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- Garante a linha do produto no tenant de quem está vendendo (20260919).
  -- Se ela existir em OUTRO tenant, o conflito não a rouba: o UPDATE abaixo
  -- não a acha e o app acusa a baixa não aplicada.
  INSERT INTO public.estoque (produto_id, tenant_id)
  VALUES (p_produto_id, public.tenant_atual_id())
  ON CONFLICT (produto_id) DO NOTHING;

  -- 20270216: a baixa zero não muda nada, nem marca a chave.
  IF p_qtd = 0 THEN
    RETURN QUERY
    SELECT e.quantidade, e.minimo
      FROM public.estoque e
     WHERE e.produto_id = p_produto_id
       AND e.tenant_id  = public.tenant_atual_id();
    RETURN;
  END IF;

  IF p_op_id IS NOT NULL THEN
    -- 20270512 (TD085): a chave é deste estabelecimento. A mesma chave
    -- gravada por outro estabelecimento não conflita aqui.
    INSERT INTO public.estoque_baixas_aplicadas (op_id, tenant_id, produto_id, qtd)
    VALUES (p_op_id, public.tenant_atual_id(), p_produto_id, p_qtd)
    ON CONFLICT (tenant_id, op_id) DO NOTHING;

    -- Nada inserido = esta baixa já foi aplicada antes neste
    -- estabelecimento, ou a venda dela já foi cancelada (20270412, a marca
    -- baixa_cancelada). Devolve o saldo de agora sem repetir o desconto.
    IF NOT FOUND THEN
      RETURN QUERY
      SELECT e.quantidade, e.minimo
        FROM public.estoque e
       WHERE e.produto_id = p_produto_id
         AND e.tenant_id  = public.tenant_atual_id();
      RETURN;
    END IF;
  END IF;

  -- 20270412: o saldo de antes, com a linha travada, para saber o que a baixa
  -- de fato tirou. Com o saldo menor que a venda, ele trava em zero e sai só
  -- o que havia.
  SELECT e.quantidade INTO v_antes
    FROM public.estoque e
   WHERE e.produto_id = p_produto_id
     AND e.tenant_id  = public.tenant_atual_id()
     FOR UPDATE;

  UPDATE public.estoque e
     SET quantidade = GREATEST(0, e.quantidade - p_qtd),
         updated_at = now()
   WHERE e.produto_id = p_produto_id
     AND e.tenant_id  = public.tenant_atual_id()
  RETURNING e.quantidade, e.minimo INTO v_depois, v_minimo;
  v_achou := FOUND;

  -- 20270412: o que saiu fica na linha da chave, a deste estabelecimento
  -- (20270512). Sem a linha do produto neste estabelecimento, nada saiu.
  IF p_op_id IS NOT NULL THEN
    UPDATE public.estoque_baixas_aplicadas b
       SET saiu = CASE WHEN v_achou THEN GREATEST(0, v_antes - v_depois) ELSE 0 END
     WHERE b.tenant_id = public.tenant_atual_id()
       AND b.op_id = p_op_id;
  END IF;

  IF v_achou THEN
    RETURN QUERY SELECT v_depois, v_minimo;
  END IF;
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
DECLARE
  v_antes  numeric;
  v_depois numeric;
  v_minimo numeric;
  v_achou  boolean;
BEGIN
  -- 20270512 (ajuste da revisão, B-02): o token sem estabelecimento, como na
  -- baixar_estoque.
  IF public.tenant_atual_id() IS NULL THEN
    RAISE EXCEPTION 'Este acesso não tem estabelecimento. Saia e entre de novo para mexer no estoque.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NOT COALESCE(
       (auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin'),
       false) THEN
    RAISE EXCEPTION 'Sem permissão para baixar estoque.';
  END IF;

  -- 20270216 (rodada 214): a loja bloqueada pela mensalidade não mexe no
  -- estoque. Vem antes de qualquer gravação, inclusive da chave da baixa.
  IF public.assinatura_ativa(public.tenant_atual_id()) IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- 20270216: a quantidade que a venda nunca manda.
  IF p_qtd IS NULL OR p_qtd = 'NaN'::numeric OR p_qtd IN ('Infinity'::numeric, '-Infinity'::numeric) OR p_qtd < 0 THEN
    RAISE EXCEPTION 'A quantidade da baixa do estoque precisa ser um número igual ou maior que zero.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- 20270216: a baixa zero não muda nada, nem marca a chave.
  IF p_qtd = 0 THEN
    RETURN QUERY
    SELECT e.quantidade, e.minimo
      FROM public.estoque_subprodutos e
     WHERE e.subproduto_id = p_subproduto_id
       AND e.tenant_id     = public.tenant_atual_id();
    RETURN;
  END IF;

  IF p_op_id IS NOT NULL THEN
    -- 20270512 (TD085): a chave é deste estabelecimento, como na
    -- baixar_estoque.
    INSERT INTO public.estoque_baixas_aplicadas (op_id, tenant_id, subproduto_id, qtd)
    VALUES (p_op_id, public.tenant_atual_id(), p_subproduto_id, p_qtd)
    ON CONFLICT (tenant_id, op_id) DO NOTHING;

    IF NOT FOUND THEN
      RETURN QUERY
      SELECT e.quantidade, e.minimo
        FROM public.estoque_subprodutos e
       WHERE e.subproduto_id = p_subproduto_id
         AND e.tenant_id     = public.tenant_atual_id();
      RETURN;
    END IF;
  END IF;

  -- 20270412: o saldo de antes, com a linha travada.
  SELECT e.quantidade INTO v_antes
    FROM public.estoque_subprodutos e
   WHERE e.subproduto_id = p_subproduto_id
     AND e.tenant_id     = public.tenant_atual_id()
     FOR UPDATE;

  UPDATE public.estoque_subprodutos e
     SET quantidade = GREATEST(0, e.quantidade - p_qtd),
         updated_at = now()
   WHERE e.subproduto_id = p_subproduto_id
     AND e.tenant_id     = public.tenant_atual_id()
  RETURNING e.quantidade, e.minimo INTO v_depois, v_minimo;
  v_achou := FOUND;

  -- 20270412: o que saiu fica na linha da chave, a deste estabelecimento
  -- (20270512).
  IF p_op_id IS NOT NULL THEN
    UPDATE public.estoque_baixas_aplicadas b
       SET saiu = CASE WHEN v_achou THEN GREATEST(0, v_antes - v_depois) ELSE 0 END
     WHERE b.tenant_id = public.tenant_atual_id()
       AND b.op_id = p_op_id;
  END IF;

  IF v_achou THEN
    RETURN QUERY SELECT v_depois, v_minimo;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.baixar_estoque_subproduto(uuid, numeric, uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.baixar_estoque_subproduto(uuid, numeric, uuid) FROM anon;
GRANT  EXECUTE ON FUNCTION public.baixar_estoque_subproduto(uuid, numeric, uuid) TO authenticated;

-- ── 4. A entrada sem senha só para a gestão ativa ─────────────────
-- Corpo vigente (20270216) com a conferência do cadastro no lugar do cargo do
-- token e a chave nova no ON CONFLICT.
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
  -- 20270512 (ajuste da revisão, B-02): o token sem estabelecimento, como nas
  -- baixas. Vem antes do cadastro, que sem estabelecimento nem tem onde ser
  -- conferido.
  IF public.tenant_atual_id() IS NULL THEN
    RAISE EXCEPTION 'Este acesso não tem estabelecimento. Saia e entre de novo para mexer no estoque.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- 20270512 (rodada 333, TD037, decisão do dono de 26/12/2026): só o
  -- gerente e o administrador ativos neste estabelecimento, pelo cadastro de
  -- agora e não pelo cargo do token (o rebaixado e o desligado, com o token
  -- antigo, não passam). Até aqui o caixa somava no saldo por esta função,
  -- sem senha e sem trilha, porque ela era a devolução do cancelamento; desde
  -- a 20270412 a devolução é do banco. A pessoa com a permissão Estoque dá
  -- entrada pela tela de Estoque, com a senha e a trilha (ajustar_estoque).
  IF public.gestao_ativa_no_cadastro() IS NOT TRUE THEN
    RAISE EXCEPTION 'Só o gerente ou o administrador dá esta entrada no estoque. Para dar entrada com a senha, use a tela de Estoque.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- 20270216 (rodada 214): a loja bloqueada pela mensalidade não mexe no
  -- estoque. A função roda como dono, e as regras RESTRICTIVE da mensalidade
  -- (*_assinatura_*) não valem para ela. A frase e o código são os que o app
  -- reconhece (RECUSA_DA_MENSALIDADE_NO_BANCO). Vem antes de qualquer
  -- gravação, inclusive da chave.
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
    -- 20270512 (TD085): a chave é deste estabelecimento.
    INSERT INTO public.estoque_baixas_aplicadas (op_id, tenant_id, produto_id, qtd, tipo)
    VALUES (p_op_id, v_tenant, p_produto_id, p_delta, 'entrada')
    ON CONFLICT (tenant_id, op_id) DO NOTHING;

    -- Nada inserido = esta entrada já foi aplicada antes neste
    -- estabelecimento. Devolve o saldo de agora sem somar de novo.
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
  -- nada e devolveria zero linhas em silêncio: melhor estourar.
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Não foi possível atualizar o estoque do produto %.', p_produto_id;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.entrada_estoque(bigint, numeric, uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.entrada_estoque(bigint, numeric, uuid) FROM anon;
GRANT  EXECUTE ON FUNCTION public.entrada_estoque(bigint, numeric, uuid) TO authenticated;

COMMENT ON FUNCTION public.entrada_estoque(bigint, numeric, uuid) IS
  'Soma no saldo do produto, sem senha: só gerente e administrador ativos neste estabelecimento no cadastro (20270512, TD037). É a soma da nota fiscal (importar_nota_fiscal). A entrada da tela de Estoque é a ajustar_estoque, com a senha e a trilha. Idempotente pela chave (tenant_id, op_id).';

-- ── 5. A devolução com a chave por estabelecimento ────────────────
-- Corpo vigente (20270412) com a chave nova na marca da baixa atrasada e na
-- devolução desfeita do produto sem linha.
CREATE OR REPLACE FUNCTION public.estoque_devolver_da_venda(p_venda_id text)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_tenant     uuid := public.tenant_atual_id();
  v_cancelada  boolean;
  v_da_venda   bigint[];
  v_achados    bigint[] := '{}';
  v_b          record;
  v_nome       text;
  v_chave      uuid;
  v_saldo      numeric;
  v_minimo     numeric;
  v_baixas     integer := 0;
  v_devolvido  jsonb := '[]'::jsonb;
  v_nao_saiu   jsonb := '[]'::jsonb;
  v_a_conferir jsonb := '[]'::jsonb;
  v_ja         jsonb := '[]'::jsonb;
  v_sem        jsonb := '[]'::jsonb;
  v_tentativa  integer;
BEGIN
  SELECT v.cancelada INTO v_cancelada
    FROM public.vendas v
   WHERE v.id = p_venda_id
     AND v.tenant_id = v_tenant;
  IF NOT FOUND OR v_cancelada IS NOT TRUE THEN
    RAISE EXCEPTION 'Só a venda cancelada deste estabelecimento devolve o estoque.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- Os produtos da venda: o de cada item, os do combo e as escolhas, como a
  -- composição gravada (20270206 no balcão, 20270212 no delivery). O id do
  -- produto vem em número ou em texto; o que não é id inteiro fica de fora.
  SELECT COALESCE(array_agg(DISTINCT x.id) FILTER (WHERE x.id IS NOT NULL), '{}')
    INTO v_da_venda
    FROM (
      SELECT i.product_id AS id
        FROM public.venda_itens i
       WHERE i.venda_id = p_venda_id AND i.tenant_id = v_tenant
      UNION ALL
      SELECT CASE WHEN (p ->> 'id') ~ '^[0-9]{1,18}$' THEN (p ->> 'id')::bigint END
        FROM public.venda_itens i,
             jsonb_array_elements(CASE WHEN jsonb_typeof(i.composicao -> 'produtos') = 'array'
                                       THEN i.composicao -> 'produtos' ELSE '[]'::jsonb END) p
       WHERE i.venda_id = p_venda_id AND i.tenant_id = v_tenant
      UNION ALL
      SELECT CASE WHEN (e ->> 'produtoId') ~ '^[0-9]{1,18}$' THEN (e ->> 'produtoId')::bigint END
        FROM public.venda_itens i,
             jsonb_array_elements(CASE WHEN jsonb_typeof(i.composicao -> 'escolhas') = 'array'
                                       THEN i.composicao -> 'escolhas' ELSE '[]'::jsonb END) e
       WHERE i.venda_id = p_venda_id AND i.tenant_id = v_tenant
    ) x;

  -- A marca da baixa que ainda não chegou: a chave da baixa do balcão de cada
  -- produto da venda, sem desconto nenhum. A baixa que chegar depois com ela
  -- (a fila sem internet) não desconta. Onde a baixa já existe neste
  -- estabelecimento, o conflito deixa a baixa como está; a que está sendo
  -- gravada agora é esperada e entra na leitura abaixo. Desde a 20270512 a
  -- chave é de cada estabelecimento: a mesma chave gravada por outro não
  -- impede a marca daqui.
  INSERT INTO public.estoque_baixas_aplicadas (op_id, tenant_id, produto_id, qtd, saiu, tipo, venda_id)
  SELECT md5('venda:' || p_venda_id || ':produto:' || p)::uuid, v_tenant, p, 0, 0, 'baixa_cancelada', p_venda_id
    FROM unnest(v_da_venda) AS p
  ON CONFLICT (tenant_id, op_id) DO NOTHING;

  -- A devolução trava as linhas do estoque na ordem do produto. Desde a
  -- 20270512 a nota fiscal e a planilha de estoque travam na mesma ordem e
  -- não caem mais em impasse com ela (TD090, cenário 202); a nova tentativa
  -- fica para qualquer outro gravador de várias linhas (cenário 202, bloco
  -- 11). As marcas acima ficam fora deste trecho e não se perdem com ele. Se
  -- a devolução cair por impasse, o que ela gravou volta atrás, a outra
  -- gravação segue, e ela tenta de novo depois de uma pausa curta, até três
  -- vezes. Outra falha, ou o
  -- terceiro impasse, responde só o código do erro, como a
  -- cancelar_venda_devolvendo_estoque: a venda fica cancelada, nada volta, e
  -- a tela manda conferir.
  <<tentativas>>
  FOR v_tentativa IN 1..3 LOOP
  v_baixas := 0;
  v_achados := '{}';
  v_devolvido := '[]'::jsonb;
  v_nao_saiu := '[]'::jsonb;
  v_a_conferir := '[]'::jsonb;
  v_ja := '[]'::jsonb;
  BEGIN
  -- As baixas da venda, pelas chaves fixas: as dos produtos da venda e as de
  -- todo produto do estabelecimento (a venda cuja composição não foi gravada
  -- ainda acha as baixas do combo). Só as deste estabelecimento, do mesmo
  -- produto da chave.
  FOR v_b IN
    SELECT b.op_id, b.produto_id, b.qtd, b.saiu
      FROM (SELECT p.id FROM public.products p WHERE p.tenant_id = v_tenant
            UNION
            SELECT unnest(v_da_venda)) c
      CROSS JOIN (VALUES ('venda:'), ('delivery:')) AS k(prefixo)
      JOIN public.estoque_baixas_aplicadas b
        ON b.op_id = md5(k.prefixo || p_venda_id || ':produto:' || c.id)::uuid
       AND b.produto_id = c.id
     WHERE b.tenant_id = v_tenant
       AND b.tipo = 'baixa'
     ORDER BY b.produto_id, b.op_id
  LOOP
    v_baixas := v_baixas + 1;
    v_achados := v_achados || v_b.produto_id;
    v_nome := COALESCE(
      (SELECT p.name FROM public.products p WHERE p.id = v_b.produto_id AND p.tenant_id = v_tenant),
      (SELECT i.nome FROM public.venda_itens i
        WHERE i.venda_id = p_venda_id AND i.tenant_id = v_tenant AND i.product_id = v_b.produto_id LIMIT 1));

    IF v_b.saiu IS NULL THEN
      v_a_conferir := v_a_conferir || jsonb_build_object('produto_id', v_b.produto_id, 'nome', v_nome, 'quantidade', v_b.qtd);
    ELSIF v_b.saiu <= 0 THEN
      v_nao_saiu := v_nao_saiu || jsonb_build_object('produto_id', v_b.produto_id, 'nome', v_nome, 'quantidade', v_b.qtd);
    ELSE
      -- Uma vez só, por estabelecimento (ajuste 2 da revisão da 20270412): a
      -- devolução tem chave sorteada, e o conflito é no índice único
      -- (estabelecimento, baixa) das devoluções, que só esta função preenche.
      INSERT INTO public.estoque_baixas_aplicadas (op_id, tenant_id, produto_id, qtd, tipo, venda_id, baixa_op_id)
      VALUES (gen_random_uuid(), v_tenant, v_b.produto_id, v_b.saiu, 'devolucao', p_venda_id, v_b.op_id)
      ON CONFLICT (tenant_id, baixa_op_id) WHERE tipo = 'devolucao' DO NOTHING
      RETURNING op_id INTO v_chave;
      IF NOT FOUND THEN
        -- Só conta como já devolvida a devolução deste estabelecimento, desta
        -- venda e deste produto. Qualquer outra linha com a mesma baixa não
        -- devolve nada e vai para conferir.
        IF EXISTS (SELECT 1 FROM public.estoque_baixas_aplicadas d
                    WHERE d.tenant_id = v_tenant
                      AND d.tipo = 'devolucao'
                      AND d.baixa_op_id = v_b.op_id
                      AND d.produto_id = v_b.produto_id
                      AND d.venda_id = p_venda_id) THEN
          v_ja := v_ja || jsonb_build_object('produto_id', v_b.produto_id, 'nome', v_nome, 'quantidade', v_b.saiu);
        ELSE
          RAISE LOG 'estoque_devolver_da_venda: a baixa % da venda % já tem uma devolução que não é desta venda e deste produto; nada volta, o produto vai para conferir',
            v_b.op_id, p_venda_id;
          v_a_conferir := v_a_conferir || jsonb_build_object('produto_id', v_b.produto_id, 'nome', v_nome, 'quantidade', v_b.saiu);
        END IF;
      ELSE
        UPDATE public.estoque e
           SET quantidade = e.quantidade + v_b.saiu,
               updated_at = now()
         WHERE e.produto_id = v_b.produto_id
           AND e.tenant_id  = v_tenant
        RETURNING e.quantidade, e.minimo INTO v_saldo, v_minimo;
        IF FOUND THEN
          v_devolvido := v_devolvido || jsonb_build_object('produto_id', v_b.produto_id, 'nome', v_nome,
                                                           'quantidade', v_b.saiu, 'saldo', v_saldo, 'minimo', v_minimo);
        ELSE
          -- O produto perdeu a linha de estoque depois da venda: não há onde
          -- devolver. A devolução não fica gravada, e a tela manda conferir.
          DELETE FROM public.estoque_baixas_aplicadas
           WHERE tenant_id = v_tenant
             AND op_id = v_chave;
          v_a_conferir := v_a_conferir || jsonb_build_object('produto_id', v_b.produto_id, 'nome', v_nome, 'quantidade', v_b.saiu);
        END IF;
      END IF;
    END IF;
  END LOOP;
  EXIT tentativas;
  EXCEPTION
    WHEN deadlock_detected THEN
      IF v_tentativa = 3 THEN
        RAISE LOG 'estoque_devolver_da_venda: a devolução do estoque da venda % caiu em impasse três vezes (SQLSTATE %): %',
          p_venda_id, SQLSTATE, SQLERRM;
        RETURN jsonb_build_object('falhou', true, 'codigo', SQLSTATE);
      END IF;
      -- 20270512: uma pausa curta antes de tentar de novo. Sem ela, a nova
      -- tentativa travava de novo a linha que acabou de soltar antes que a
      -- outra gravação, acordada pela soltura, a pegasse, e as duas voltavam
      -- ao mesmo impasse (cenário 202, bloco 11: duas quedas na mesma
      -- devolução, ou a outra gravação derrubada no lugar dela).
      PERFORM pg_sleep(0.05 * v_tentativa);
    WHEN others THEN
      RAISE LOG 'estoque_devolver_da_venda: a devolução do estoque da venda % falhou (SQLSTATE %): %',
        p_venda_id, SQLSTATE, SQLERRM;
      RETURN jsonb_build_object('falhou', true, 'codigo', SQLSTATE);
  END;
  END LOOP;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'produto_id', p,
           'nome', (SELECT pr.name FROM public.products pr WHERE pr.id = p AND pr.tenant_id = v_tenant))
           ORDER BY p), '[]'::jsonb)
    INTO v_sem
    FROM unnest(v_da_venda) AS p
   WHERE NOT (p = ANY (v_achados));

  RETURN jsonb_build_object(
    'baixas_da_venda', v_baixas,
    'devolvido', v_devolvido,
    'nao_saiu', v_nao_saiu,
    'a_conferir', v_a_conferir,
    'ja_devolvido', v_ja,
    'sem_baixa', v_sem
  );
END;
$$;

REVOKE ALL ON FUNCTION public.estoque_devolver_da_venda(text) FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.estoque_devolver_da_venda(text) IS
  'Devolve ao estoque o que as baixas da venda cancelada de fato tiraram (20270412), achadas pelas chaves fixas da venda neste estabelecimento (chave por estabelecimento desde a 20270512); uma devolução por baixa em cada estabelecimento. Fechada ao app: só a cancelar_venda_devolvendo_estoque a chama.';

-- ── 6. A nota fiscal na ordem do produto ──────────────────────────
-- Corpo vigente (20261124) com o laço do saldo na ordem do produto e, no
-- mesmo produto, na ordem dos itens da nota. As gravações de antes do laço
-- (a nota, os itens e o histórico) não travam o estoque. E (ajuste da
-- revisão, S-1) o cadastro conferido no primeiro IF.
CREATE OR REPLACE FUNCTION public.importar_nota_fiscal(
  p_nota  jsonb,
  p_itens jsonb
)
RETURNS TABLE (nota_id uuid, produto_id bigint, quantidade numeric, minimo numeric)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_nota    uuid;
  v_entrada date;
  v_item    record;
  v_alguma  boolean := false;
BEGIN
  -- 20270512 (ajuste da revisão, S-1): só o gerente e o administrador ativos
  -- neste estabelecimento, pelo cadastro de agora, como a entrada_estoque. Até
  -- aqui só a soma do saldo conferia o cadastro: o gerente desligado, com o
  -- token ainda valendo, gravava a nota sem item vinculado. A recusa vem antes
  -- de tudo e desfaz a nota inteira; o código é o que a tela traduz ("seu
  -- usuário não pode importar notas").
  IF public.gestao_ativa_no_cadastro() IS NOT TRUE THEN
    RAISE EXCEPTION 'Só o gerente ou o administrador lança a nota fiscal de entrada.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_nota IS NULL OR jsonb_typeof(p_nota) <> 'object'
     OR p_itens IS NULL OR jsonb_typeof(p_itens) <> 'array' THEN
    RAISE EXCEPTION 'A nota veio em formato inválido. Recarregue a página e tente de novo.' USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_itens) AS e
     WHERE NULLIF(e->>'product_id', '') IS NOT NULL
       AND COALESCE(NULLIF(e->>'quantidade_estoque', '')::numeric, 0) <= 0
  ) THEN
    RAISE EXCEPTION 'Há produto vinculado com quantidade 0 para o estoque. Confira o fator de conversão.' USING ERRCODE = 'P0001';
  END IF;

  -- A data do histórico vem do navegador: é o "hoje" do restaurante, no fuso
  -- de quem opera, quando a nota não traz data de emissão.
  v_entrada := COALESCE(
    NULLIF(p_nota->>'data_emissao', '')::date,
    NULLIF(p_nota->>'data_entrada', '')::date,
    current_date
  );

  INSERT INTO public.notas_fiscais (
    chave_acesso, numero, serie, data_emissao, fornecedor_nome,
    fornecedor_cnpj, valor_total, xml_raw
  ) VALUES (
    NULLIF(p_nota->>'chave_acesso', ''),
    p_nota->>'numero',
    p_nota->>'serie',
    NULLIF(p_nota->>'data_emissao', '')::date,
    p_nota->>'fornecedor_nome',
    p_nota->>'fornecedor_cnpj',
    NULLIF(p_nota->>'valor_total', '')::numeric,
    p_nota->>'xml_raw'
  )
  RETURNING id INTO v_nota;

  INSERT INTO public.notas_fiscais_itens (
    nota_fiscal_id, product_id, descricao_xml, codigo_xml, unidade_xml,
    quantidade, preco_unitario, preco_total, fator_conversao, quantidade_estoque
  )
  SELECT v_nota,
         NULLIF(e->>'product_id', '')::bigint,
         e->>'descricao_xml',
         e->>'codigo_xml',
         e->>'unidade_xml',
         NULLIF(e->>'quantidade', '')::numeric,
         NULLIF(e->>'preco_unitario', '')::numeric,
         NULLIF(e->>'preco_total', '')::numeric,
         NULLIF(e->>'fator_conversao', '')::numeric,
         NULLIF(e->>'quantidade_estoque', '')::numeric
    FROM jsonb_array_elements(p_itens) AS e;

  -- Histórico de entradas: um registro por item vinculado, com o custo
  -- unitário já na unidade do estoque (preço da nota dividido pelo fator).
  INSERT INTO public.estoque_entradas (product_id, nota_fiscal_id, quantidade, preco_unitario, data_entrada)
  SELECT NULLIF(e->>'product_id', '')::bigint,
         v_nota,
         NULLIF(e->>'quantidade_estoque', '')::numeric,
         CASE WHEN COALESCE(NULLIF(e->>'fator_conversao', '')::numeric, 0) > 0
              THEN NULLIF(e->>'preco_unitario', '')::numeric / NULLIF(e->>'fator_conversao', '')::numeric
              ELSE NULLIF(e->>'preco_unitario', '')::numeric
         END,
         v_entrada
    FROM jsonb_array_elements(p_itens) AS e
   WHERE NULLIF(e->>'product_id', '') IS NOT NULL;

  -- Saldo: a mesma função atômica que a tela chamava, item por item. Se uma
  -- delas recusar, a exceção desfaz tudo o que veio antes.
  -- 20270512 (TD090): na ordem do produto, a mesma da devolução do
  -- cancelamento e da baixa do delivery. Na ordem dos itens da nota, a nota e
  -- a devolução ao mesmo tempo travavam o estoque em ordens contrárias, e o
  -- banco derrubava uma das duas por impasse. O mesmo produto em dois itens
  -- soma na ordem da nota.
  FOR v_item IN
    SELECT NULLIF(x.e->>'product_id', '')::bigint AS pid,
           NULLIF(x.e->>'quantidade_estoque', '')::numeric AS qtd
      FROM jsonb_array_elements(p_itens) WITH ORDINALITY AS x(e, n)
     WHERE NULLIF(x.e->>'product_id', '') IS NOT NULL
     ORDER BY 1, x.n
  LOOP
    v_alguma := true;
    RETURN QUERY
    SELECT v_nota, v_item.pid, s.quantidade, s.minimo
      FROM public.entrada_estoque(v_item.pid, v_item.qtd, NULL) AS s;
  END LOOP;

  IF NOT v_alguma THEN
    RETURN QUERY SELECT v_nota, NULL::bigint, NULL::numeric, NULL::numeric;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.importar_nota_fiscal(jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.importar_nota_fiscal(jsonb, jsonb) TO authenticated;

-- ── 6b. As tabelas da nota, só para a gestão ativa (S-1) ───────────
-- As regras de antes (nf_all_gerente_admin, nf_itens_all_gerente_admin e
-- estoque_all_gerente_admin, 20240108) olham só o cargo do token: o gerente
-- desligado, com o token ainda valendo, gravava, mudava e apagava nota, item e
-- histórico de compras direto pela API. Três travas RESTRICTIVE em cada
-- tabela, por cima delas, como a 20270331 fez no cardápio: nenhuma regra
-- antiga muda e ninguém passa a poder mais do que podia. A leitura não muda.
-- Quem grava nelas: a importar_nota_fiscal, que roda com o acesso de quem
-- chama e já confere o cadastro no primeiro IF. O app só lê. O servidor
-- (service_role), as funções do dono do banco (apagar_dados_estabelecimento)
-- e a exclusão em cascata não passam pela RLS. O super-admin não grava nelas
-- (as regras de antes são só do token de gerente ou administrador), e não há
-- exceção para ele. As tabelas já estão travadas desde a seção 1.
DROP POLICY IF EXISTS notas_fiscais_insert_so_gestao_ativa ON public.notas_fiscais;
CREATE POLICY notas_fiscais_insert_so_gestao_ativa ON public.notas_fiscais AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.gestao_ativa_no_cadastro());
DROP POLICY IF EXISTS notas_fiscais_update_so_gestao_ativa ON public.notas_fiscais;
CREATE POLICY notas_fiscais_update_so_gestao_ativa ON public.notas_fiscais AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.gestao_ativa_no_cadastro()) WITH CHECK (public.gestao_ativa_no_cadastro());
DROP POLICY IF EXISTS notas_fiscais_delete_so_gestao_ativa ON public.notas_fiscais;
CREATE POLICY notas_fiscais_delete_so_gestao_ativa ON public.notas_fiscais AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.gestao_ativa_no_cadastro());

DROP POLICY IF EXISTS notas_fiscais_itens_insert_so_gestao_ativa ON public.notas_fiscais_itens;
CREATE POLICY notas_fiscais_itens_insert_so_gestao_ativa ON public.notas_fiscais_itens AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.gestao_ativa_no_cadastro());
DROP POLICY IF EXISTS notas_fiscais_itens_update_so_gestao_ativa ON public.notas_fiscais_itens;
CREATE POLICY notas_fiscais_itens_update_so_gestao_ativa ON public.notas_fiscais_itens AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.gestao_ativa_no_cadastro()) WITH CHECK (public.gestao_ativa_no_cadastro());
DROP POLICY IF EXISTS notas_fiscais_itens_delete_so_gestao_ativa ON public.notas_fiscais_itens;
CREATE POLICY notas_fiscais_itens_delete_so_gestao_ativa ON public.notas_fiscais_itens AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.gestao_ativa_no_cadastro());

DROP POLICY IF EXISTS estoque_entradas_insert_so_gestao_ativa ON public.estoque_entradas;
CREATE POLICY estoque_entradas_insert_so_gestao_ativa ON public.estoque_entradas AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.gestao_ativa_no_cadastro());
DROP POLICY IF EXISTS estoque_entradas_update_so_gestao_ativa ON public.estoque_entradas;
CREATE POLICY estoque_entradas_update_so_gestao_ativa ON public.estoque_entradas AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.gestao_ativa_no_cadastro()) WITH CHECK (public.gestao_ativa_no_cadastro());
DROP POLICY IF EXISTS estoque_entradas_delete_so_gestao_ativa ON public.estoque_entradas;
CREATE POLICY estoque_entradas_delete_so_gestao_ativa ON public.estoque_entradas AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.gestao_ativa_no_cadastro());

-- ── 7. A planilha de estoque na ordem do produto ──────────────────
-- Corpo vigente (20270211) em dois passos: confere todas as linhas na ordem
-- da planilha (as mesmas recusas, com as mesmas frases), e só então grava, na
-- ordem do produto e, no mesmo produto, na ordem da planilha.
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
  v_ids        bigint[] := '{}';
  v_qtds       numeric[] := '{}';
  v_minimos    numeric[] := '{}';
  v_nomes      text[] := '{}';
  v_i          integer;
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

  -- 1. Confere cada linha, na ordem da planilha, sem travar nada.
  FOR v_item IN SELECT x.value FROM jsonb_array_elements(p_itens) WITH ORDINALITY AS x(value, n) ORDER BY x.n LOOP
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

    v_ids     := v_ids || v_produto_id;
    v_qtds    := v_qtds || v_qtd;
    v_minimos := v_minimos || v_minimo;
    v_nomes   := v_nomes || v_produto;
  END LOOP;

  -- 2. Grava na ordem do produto (20270512, TD090): a mesma da devolução do
  -- cancelamento e da baixa do delivery. Na ordem da planilha, a planilha e a
  -- devolução ao mesmo tempo travavam o estoque em ordens contrárias, e o
  -- banco derrubava uma das duas por impasse. O mesmo produto em duas linhas
  -- grava na ordem da planilha: vale a última, como antes.
  FOR v_i IN SELECT s.i FROM generate_subscripts(v_ids, 1) AS s(i) ORDER BY v_ids[s.i], s.i LOOP
    v_produto_id := v_ids[v_i];
    v_qtd        := v_qtds[v_i];
    v_minimo     := v_minimos[v_i];
    v_produto    := v_nomes[v_i];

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

-- ── 8. Conferência ────────────────────────────────────────────────
DO $conf$
DECLARE
  v_funcao text;
  v_def    text;
BEGIN
  IF (SELECT pg_get_constraintdef(c.oid)
        FROM pg_constraint c
       WHERE c.conrelid = 'public.estoque_baixas_aplicadas'::regclass AND c.contype = 'p')
     IS DISTINCT FROM 'PRIMARY KEY (tenant_id, op_id)'
     OR NOT (SELECT a.attnotnull FROM pg_attribute a
              WHERE a.attrelid = 'public.estoque_baixas_aplicadas'::regclass AND a.attname = 'tenant_id') THEN
    RAISE EXCEPTION 'Estoque com a chave por estabelecimento: a chave de estoque_baixas_aplicadas não ficou (tenant_id, op_id) com o estabelecimento obrigatório.';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_index i
              WHERE i.indrelid = 'public.estoque_baixas_aplicadas'::regclass
                AND i.indisunique
                AND i.indpred IS NULL
                AND i.indkey::text = (SELECT a.attnum::text FROM pg_attribute a
                                       WHERE a.attrelid = 'public.estoque_baixas_aplicadas'::regclass AND a.attname = 'op_id')) THEN
    RAISE EXCEPTION 'Estoque com a chave por estabelecimento: ainda há um índice único só na chave, comum a todos os estabelecimentos.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_indexes
                  WHERE schemaname = 'public' AND tablename = 'estoque_baixas_aplicadas'
                    AND indexname = 'estoque_baixas_aplicadas_uma_devolucao_por_baixa') THEN
    RAISE EXCEPTION 'Estoque com a chave por estabelecimento: falta o índice único da devolução por estabelecimento (20270412).';
  END IF;
  FOREACH v_funcao IN ARRAY ARRAY['public.baixar_estoque(bigint, numeric, uuid)',
                                  'public.baixar_estoque_subproduto(uuid, numeric, uuid)',
                                  'public.entrada_estoque(bigint, numeric, uuid)',
                                  'public.estoque_devolver_da_venda(text)'] LOOP
    v_def := pg_get_functiondef(v_funcao::regprocedure);
    IF position('ON CONFLICT (op_id)' in v_def) > 0
       OR position('ON CONFLICT (tenant_id, op_id)' in v_def) = 0 THEN
      RAISE EXCEPTION 'Estoque com a chave por estabelecimento: % não usa a chave nova.', v_funcao;
    END IF;
  END LOOP;
  IF position('gestao_ativa_no_cadastro()' in pg_get_functiondef('public.entrada_estoque(bigint, numeric, uuid)'::regprocedure)) = 0
     OR position('gestao_ativa_no_cadastro()' in pg_get_functiondef('public.importar_nota_fiscal(jsonb, jsonb)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Estoque com a chave por estabelecimento: a entrada sem senha ou a nota fiscal não confere a gestão ativa no cadastro.';
  END IF;
  FOREACH v_funcao IN ARRAY ARRAY['public.baixar_estoque(bigint, numeric, uuid)',
                                  'public.baixar_estoque_subproduto(uuid, numeric, uuid)',
                                  'public.entrada_estoque(bigint, numeric, uuid)'] LOOP
    IF position('IF public.tenant_atual_id() IS NULL THEN' in pg_get_functiondef(v_funcao::regprocedure)) = 0 THEN
      RAISE EXCEPTION 'Estoque com a chave por estabelecimento: % não recusa o token sem estabelecimento.', v_funcao;
    END IF;
  END LOOP;
  IF (SELECT count(*) FROM pg_policies p
       WHERE p.schemaname = 'public'
         AND p.tablename IN ('notas_fiscais', 'notas_fiscais_itens', 'estoque_entradas')
         AND p.policyname = p.tablename || '_' || lower(p.cmd) || '_so_gestao_ativa'
         AND p.permissive = 'RESTRICTIVE') <> 9 THEN
    RAISE EXCEPTION 'Estoque com a chave por estabelecimento: faltam as travas da gestão ativa nas tabelas da nota.';
  END IF;
  IF position('ORDER BY 1, x.n' in pg_get_functiondef('public.importar_nota_fiscal(jsonb, jsonb)'::regprocedure)) = 0
     OR position('ORDER BY v_ids[s.i], s.i' in pg_get_functiondef('public.importar_estoque(jsonb)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Estoque com a chave por estabelecimento: as importações não gravam na ordem do produto.';
  END IF;
  IF has_function_privilege('anon', 'public.entrada_estoque(bigint, numeric, uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.baixar_estoque(bigint, numeric, uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.baixar_estoque_subproduto(uuid, numeric, uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.importar_estoque(jsonb)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.importar_nota_fiscal(jsonb, jsonb)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.estoque_devolver_da_venda(text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.entrada_estoque(bigint, numeric, uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.baixar_estoque(bigint, numeric, uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.baixar_estoque_subproduto(uuid, numeric, uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.importar_estoque(jsonb)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.importar_nota_fiscal(jsonb, jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Estoque com a chave por estabelecimento: as permissões das funções não estão como deviam.';
  END IF;
END
$conf$;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270512_estoque_chave_por_loja_e_importacoes_em_ordem');
