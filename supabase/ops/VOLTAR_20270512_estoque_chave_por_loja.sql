-- ══════════════════════════════════════════════════════════════════
-- VOLTAR ATRÁS da 20270512 (rodada 333, ajuste da revisão, A-1).
-- A chave de estoque_baixas_aplicadas volta a ser uma só para todos os
-- estabelecimentos (op_id), as seis funções que a 20270512 trocou voltam ao
-- corpo de antes, e as travas das tabelas da nota saem.
--
-- COMO USAR
--   1. Só com o ok do dono, e só se a 20270512 precisar ser desfeita.
--   2. Fora do horário de movimento, como a própria migration: do começo
--      até o COMMIT, a tabela das baixas e as três tabelas da nota ficam só
--      para este roteiro, e a baixa que começar nesse intervalo leva o corpo
--      da 20270512, espera e falha depois do COMMIT (vira o alerta "Estoque
--      não descontado" do Jarvas, e o gestor confere a contagem). O
--      cancelamento de venda que começar nesse intervalo também quebra: a
--      estoque_devolver_da_venda da 20270512 grava as marcas baixa_cancelada
--      com ON CONFLICT (tenant_id, op_id), e a chave (tenant_id, op_id) sai
--      na troca do fim (passo 5 de NA ORDEM, abaixo): falha com 42P10. A venda fica cancelada, nada volta ao estoque, a
--      marca não fica, e a janela "Venda cancelada" manda conferir os
--      produtos, sem alerta do Jarvas. A consulta só lendo que lista esses
--      cancelamentos está no spec da rodada 333, seção 7.
--   3. SQL Editor, colar este arquivo INTEIRO e executar uma vez.
--
-- TUDO OU NADA: BEGIN no começo e COMMIT no fim. Se qualquer parte falhar,
-- nada muda; leia a frase do erro.
--
-- NA ORDEM
--   1. Trava as quatro tabelas, sem esperar, com novas tentativas por até 3
--      segundos (como a 20270512).
--   2. Confere que nenhuma chave (op_id) está em dois estabelecimentos. Com a
--      chave por estabelecimento isso pode existir de verdade, e a chave de
--      antes é uma só para todos: se houver, desiste sem mudar nada e diz
--      quantas são. A consulta que as lista está no spec da rodada 333
--      (specs/estoque-chave-por-loja-e-importacoes-em-ordem.md, seção 7).
--   3. Cria um índice único só em op_id, ao lado da chave (tenant_id, op_id):
--      com os dois, o corpo de antes (ON CONFLICT (op_id)) e o da 20270512
--      (ON CONFLICT (tenant_id, op_id)) funcionam durante a troca.
--   4. Reaplica os corpos de antes, letra por letra: baixar_estoque,
--      baixar_estoque_subproduto e estoque_devolver_da_venda da 20270412,
--      entrada_estoque da 20270216, importar_estoque da 20270211 e
--      importar_nota_fiscal da 20261124 (a guarda
--      estoqueChavePorLojaSqlGuard confere a cópia). Os comentários da tabela
--      e da entrada_estoque voltam aos de antes, e as travas das tabelas da
--      nota saem.
--   5. Só então troca a chave de volta para (op_id), usando o índice do
--      passo 3, e confere.
--
-- O QUE FICA: tenant_id obrigatório (as funções de antes sempre gravam o
-- estabelecimento) e as linhas gravadas com a chave por estabelecimento, que
-- continuam valendo uma vez só.
--
-- Reaplicar só a 20270412 com a chave nova, como dizia a primeira versão do
-- cabeçalho da 20270512, parava a baixa de todas as lojas no meio do caminho
-- ("there is no unique or exclusion constraint matching the ON CONFLICT
-- specification"). Este roteiro é provado no cenário de banco 202, bloco 15:
-- desiste com a mesma chave em dois estabelecimentos e, sem ela, a baixa
-- funciona depois dele.
--
-- Se outra migration redefinir alguma destas seis funções depois da
-- 20270512, este roteiro precisa ser refeito com o corpo dela.
-- ══════════════════════════════════════════════════════════════════

BEGIN;

-- ── 1 e 2. As tabelas, travadas e conferidas ──────────────────────
DO $voltar$
DECLARE
  v_prazo  timestamptz := clock_timestamp() + interval '3 seconds';
  v_em_dois bigint;
BEGIN
  LOOP
    BEGIN
      LOCK TABLE public.estoque_baixas_aplicadas, public.notas_fiscais, public.notas_fiscais_itens, public.estoque_entradas
        IN ACCESS EXCLUSIVE MODE NOWAIT;
      EXIT;
    EXCEPTION WHEN lock_not_available THEN
      IF clock_timestamp() >= v_prazo THEN
        RAISE EXCEPTION 'As baixas do estoque ou as notas fiscais estão em uso agora. Nada mudou: rode o voltar atrás de novo em alguns instantes.'
          USING ERRCODE = 'lock_not_available';
      END IF;
      PERFORM pg_sleep(0.05);
    END;
  END LOOP;

  SELECT count(*) INTO v_em_dois
    FROM (SELECT 1
            FROM public.estoque_baixas_aplicadas b
           GROUP BY b.op_id
          HAVING count(DISTINCT b.tenant_id) > 1) r;
  IF v_em_dois > 0 THEN
    RAISE EXCEPTION 'Nada mudou: % chave(s) de estoque_baixas_aplicadas estão em mais de um estabelecimento, e a chave de antes (op_id) é uma só para todos. Decida o que fazer com essas linhas antes de voltar atrás (a consulta que as lista está no spec da rodada 333, seção 7).', v_em_dois
      USING ERRCODE = 'unique_violation';
  END IF;
END
$voltar$;

-- ── 3. O índice da chave sozinha, ao lado da chave nova ───────────
CREATE UNIQUE INDEX IF NOT EXISTS estoque_baixas_aplicadas_op_id_voltar
  ON public.estoque_baixas_aplicadas (op_id);

-- ── 4. Os corpos de antes ─────────────────────────────────────────
-- baixar_estoque e baixar_estoque_subproduto, da 20270412.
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
    INSERT INTO public.estoque_baixas_aplicadas (op_id, tenant_id, produto_id, qtd)
    VALUES (p_op_id, public.tenant_atual_id(), p_produto_id, p_qtd)
    ON CONFLICT (op_id) DO NOTHING;

    -- Nada inserido = esta baixa já foi aplicada antes, ou a venda dela já
    -- foi cancelada (20270412, a marca baixa_cancelada). Devolve o saldo de
    -- agora sem repetir o desconto.
    IF NOT FOUND THEN
      -- Ajuste 2 da revisão (S-1): a chave é uma só para todos os
      -- estabelecimentos. Se ela já é de outro, esta baixa nunca foi aplicada
      -- aqui: recusa, para o app avisar, em vez de responder como aplicada.
      IF EXISTS (SELECT 1 FROM public.estoque_baixas_aplicadas b
                  WHERE b.op_id = p_op_id
                    AND b.tenant_id IS DISTINCT FROM public.tenant_atual_id()) THEN
        RAISE EXCEPTION 'A baixa do estoque foi recusada porque a identificação dela já é usada por outro estabelecimento.'
          USING ERRCODE = 'unique_violation';
      END IF;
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

  -- 20270412: o que saiu fica na linha da chave. Sem a linha do produto neste
  -- estabelecimento, nada saiu.
  IF p_op_id IS NOT NULL THEN
    UPDATE public.estoque_baixas_aplicadas b
       SET saiu = CASE WHEN v_achou THEN GREATEST(0, v_antes - v_depois) ELSE 0 END
     WHERE b.op_id = p_op_id;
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
    INSERT INTO public.estoque_baixas_aplicadas (op_id, tenant_id, subproduto_id, qtd)
    VALUES (p_op_id, public.tenant_atual_id(), p_subproduto_id, p_qtd)
    ON CONFLICT (op_id) DO NOTHING;

    IF NOT FOUND THEN
      -- Ajuste 2 da revisão (S-1): a chave que já é de outro estabelecimento
      -- é recusada, como na baixar_estoque.
      IF EXISTS (SELECT 1 FROM public.estoque_baixas_aplicadas b
                  WHERE b.op_id = p_op_id
                    AND b.tenant_id IS DISTINCT FROM public.tenant_atual_id()) THEN
        RAISE EXCEPTION 'A baixa do estoque foi recusada porque a identificação dela já é usada por outro estabelecimento.'
          USING ERRCODE = 'unique_violation';
      END IF;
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

  -- 20270412: o que saiu fica na linha da chave.
  IF p_op_id IS NOT NULL THEN
    UPDATE public.estoque_baixas_aplicadas b
       SET saiu = CASE WHEN v_achou THEN GREATEST(0, v_antes - v_depois) ELSE 0 END
     WHERE b.op_id = p_op_id;
  END IF;

  IF v_achou THEN
    RETURN QUERY SELECT v_depois, v_minimo;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.baixar_estoque_subproduto(uuid, numeric, uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.baixar_estoque_subproduto(uuid, numeric, uuid) FROM anon;
GRANT  EXECUTE ON FUNCTION public.baixar_estoque_subproduto(uuid, numeric, uuid) TO authenticated;

-- estoque_devolver_da_venda, da 20270412.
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
  -- (a fila sem internet) não desconta. Onde a baixa já existe, o conflito
  -- deixa a baixa como está; a que está sendo gravada agora é esperada e
  -- entra na leitura abaixo. Onde a chave já é de outro estabelecimento, a
  -- marca não entra, e a baixa que chegar com ela é recusada pela
  -- baixar_estoque (ajuste 2).
  INSERT INTO public.estoque_baixas_aplicadas (op_id, tenant_id, produto_id, qtd, saiu, tipo, venda_id)
  SELECT md5('venda:' || p_venda_id || ':produto:' || p)::uuid, v_tenant, p, 0, 0, 'baixa_cancelada', p_venda_id
    FROM unnest(v_da_venda) AS p
  ON CONFLICT (op_id) DO NOTHING;

  -- A devolução trava as linhas do estoque na ordem do produto, e a nota
  -- fiscal e a planilha de estoque travam na ordem delas: com as duas ao
  -- mesmo tempo, o banco pode derrubar uma por impasse (revisão da integração,
  -- cenário 174, bloco 16). As marcas acima ficam fora deste trecho e não se
  -- perdem com ele. Se a devolução cair por impasse, o que ela gravou volta
  -- atrás, a outra gravação segue, e ela tenta de novo, até três vezes. Outra
  -- falha, ou o terceiro impasse, responde só o código do erro, como a
  -- cancelar_venda_devolvendo_estoque: a venda fica cancelada, nada volta, e a
  -- tela manda conferir.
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
      -- Uma vez só, por estabelecimento (ajuste 2 da revisão, S-1 e B-01): a
      -- devolução tem chave sorteada, e o conflito é no índice único
      -- (estabelecimento, baixa) das devoluções, que só esta função preenche.
      -- Uma linha plantada com qualquer chave, nesta ou em outra loja, não
      -- impede a devolução nem faz o cancelamento dizer que já voltou.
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
          DELETE FROM public.estoque_baixas_aplicadas WHERE op_id = v_chave;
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
  'Devolve ao estoque o que as baixas da venda cancelada de fato tiraram (20270412), achadas pelas chaves fixas da venda; uma devolução por baixa em cada estabelecimento. Fechada ao app: só a cancelar_venda_devolvendo_estoque a chama.';

-- entrada_estoque, da 20270216, e o comentário de antes (20260901).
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

COMMENT ON FUNCTION public.entrada_estoque(bigint, numeric, uuid) IS
  'Soma p_delta ao saldo do produto de forma atômica (entrada de mercadoria). Idempotente quando p_op_id é informado.';

-- importar_estoque, da 20270211.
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

-- importar_nota_fiscal, da 20261124.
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
  FOR v_item IN
    SELECT NULLIF(e->>'product_id', '')::bigint AS pid,
           NULLIF(e->>'quantidade_estoque', '')::numeric AS qtd
      FROM jsonb_array_elements(p_itens) AS e
     WHERE NULLIF(e->>'product_id', '') IS NOT NULL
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

-- O comentário da tabela, o de antes (20260830).
COMMENT ON TABLE public.estoque_baixas_aplicadas IS
  'Chaves de idempotência das baixas de estoque já aplicadas. Impede que o reenvio de uma RPC offline desconte o mesmo item duas vezes.';

-- As travas das tabelas da nota (20270512, seção 6b) saem; as regras de antes
-- (só o cargo do token) continuam.
DROP POLICY IF EXISTS notas_fiscais_insert_so_gestao_ativa ON public.notas_fiscais;
DROP POLICY IF EXISTS notas_fiscais_update_so_gestao_ativa ON public.notas_fiscais;
DROP POLICY IF EXISTS notas_fiscais_delete_so_gestao_ativa ON public.notas_fiscais;
DROP POLICY IF EXISTS notas_fiscais_itens_insert_so_gestao_ativa ON public.notas_fiscais_itens;
DROP POLICY IF EXISTS notas_fiscais_itens_update_so_gestao_ativa ON public.notas_fiscais_itens;
DROP POLICY IF EXISTS notas_fiscais_itens_delete_so_gestao_ativa ON public.notas_fiscais_itens;
DROP POLICY IF EXISTS estoque_entradas_insert_so_gestao_ativa ON public.estoque_entradas;
DROP POLICY IF EXISTS estoque_entradas_update_so_gestao_ativa ON public.estoque_entradas;
DROP POLICY IF EXISTS estoque_entradas_delete_so_gestao_ativa ON public.estoque_entradas;

-- ── 5. A chave de volta, e a conferência ──────────────────────────
-- O índice do passo 3 vira a chave primária, com o nome de sempre.
ALTER TABLE public.estoque_baixas_aplicadas DROP CONSTRAINT estoque_baixas_aplicadas_pkey;
ALTER TABLE public.estoque_baixas_aplicadas
  ADD CONSTRAINT estoque_baixas_aplicadas_pkey PRIMARY KEY USING INDEX estoque_baixas_aplicadas_op_id_voltar;

DO $conf$
DECLARE
  v_funcao text;
BEGIN
  IF (SELECT pg_get_constraintdef(c.oid)
        FROM pg_constraint c
       WHERE c.conrelid = 'public.estoque_baixas_aplicadas'::regclass AND c.contype = 'p')
     IS DISTINCT FROM 'PRIMARY KEY (op_id)' THEN
    RAISE EXCEPTION 'Voltar atrás da 20270512: a chave de estoque_baixas_aplicadas não voltou a ser (op_id). Nada mudou.';
  END IF;
  FOREACH v_funcao IN ARRAY ARRAY['public.baixar_estoque(bigint, numeric, uuid)',
                                  'public.baixar_estoque_subproduto(uuid, numeric, uuid)',
                                  'public.entrada_estoque(bigint, numeric, uuid)',
                                  'public.estoque_devolver_da_venda(text)'] LOOP
    IF position('ON CONFLICT (tenant_id, op_id)' in pg_get_functiondef(v_funcao::regprocedure)) > 0
       OR position('ON CONFLICT (op_id)' in pg_get_functiondef(v_funcao::regprocedure)) = 0 THEN
      RAISE EXCEPTION 'Voltar atrás da 20270512: % não voltou ao corpo de antes. Nada mudou.', v_funcao;
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_policies p
              WHERE p.schemaname = 'public'
                AND p.tablename IN ('notas_fiscais', 'notas_fiscais_itens', 'estoque_entradas')
                AND p.policyname LIKE '%\_so\_gestao\_ativa') THEN
    RAISE EXCEPTION 'Voltar atrás da 20270512: as travas das tabelas da nota não saíram. Nada mudou.';
  END IF;
END
$conf$;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('voltar_20270512_estoque_chave_por_loja');

COMMIT;
