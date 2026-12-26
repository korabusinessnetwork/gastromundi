-- ══════════════════════════════════════════════════════════════════
-- 20270412 · Cancelar a venda devolve ao estoque só o que de fato saiu.
-- Rodada 295 (defeito g2 do QA de 24/12/2026; TD037 e TD039, item 1).
--
-- O DEFEITO
-- A baixa da venda trava o saldo em zero (GREATEST(0, ...)), mas guardava em
-- estoque_baixas_aplicadas só a quantidade pedida. No cancelamento, o app
-- devolvia a quantidade vendida pela entrada_estoque, sem saber quanto a baixa
-- tinha tirado. Com o saldo zero, a venda não tirava nada e o cancelamento
-- punha 1: uma unidade sem origem no estoque (ESTOQUE.md, "toda entrada tem
-- origem"). E a devolução morava no app, fora da transação do cancelamento:
-- a resposta perdida, a outra aba e o reenvio podiam devolver de novo.
-- Provado no cenário de banco 174 (era o 173 antes da junção com a main de 24/12/2026).
--
-- O CONSERTO
-- 1. estoque_baixas_aplicadas ganha `saiu` (o que a baixa de fato tirou do
--    saldo; nulo nas linhas de antes desta migration), `venda_id` (a venda
--    da devolução e da marca da baixa atrasada) e `baixa_op_id` (na
--    devolução, a chave da baixa que ela devolveu), com o índice único
--    (estabelecimento, baixa) só das devoluções.
-- 2. baixar_estoque e baixar_estoque_subproduto: o corpo vigente (20270216)
--    mais o saldo de antes, com a linha travada, e o que saiu gravado na
--    linha da chave. A ordem das recusas, a chave antes do desconto, a baixa
--    zero e a resposta são as mesmas. Ajuste 2 da revisão (achado S-1 da
--    segurança): a chave (op_id) é uma só para todos os estabelecimentos, e a
--    chave da baixa da venda é previsível (md5 da venda e do produto). A
--    chave que já é de outro estabelecimento é recusada (23505), em vez de
--    passar como baixa já aplicada sem descontar nada e sem aviso.
-- 3. estoque_devolver_da_venda(venda): lê as baixas da própria venda pelas
--    chaves fixas (md5 de "delivery:...", da registrar_venda_delivery desde a
--    20270306, e de "venda:<venda>:produto:<produto>", a do balcão e do
--    celular, que o PDV passa para a baixa desde a integração da rodada) e
--    devolve, de cada uma, só o que saiu. Uma vez só:
--    cada baixa tem no máximo uma devolução em cada estabelecimento (o índice
--    único do item 1); a linha da devolução tem chave sorteada. Ajuste 2 da
--    revisão (achados S-1 e B-01 da segurança): até ele, a devolução gravava
--    a chave md5 de "devolucao:<chave da baixa>", que qualquer caixa, desta
--    ou de outra loja, refazia e ocupava antes pela baixar_estoque ou pela
--    entrada_estoque; o cancelamento respondia "já tinha voltado" sem
--    devolver nada. Agora só conta como já devolvida a devolução gravada por
--    esta função, deste estabelecimento, desta venda e deste produto.
--    Fechada ao app: só o cancelamento a chama.
--    A baixa da venda que ainda não chegou (a fila sem internet de outro
--    aparelho) ganha uma marca com a chave dela: quando chegar com essa
--    chave, não desconta, porque a venda já foi cancelada. Vale para toda
--    baixa que leva a chave da venda, a do balcão e do celular incluída. A do
--    delivery nunca chega depois (é da mesma transação da venda).
--    A baixa de antes desta migration (sem `saiu`) e a venda sem baixa ligada
--    (feita antes desta versão do app, com chave aleatória) não devolvem nada
--    sozinhas: a resposta manda conferir.
--    O subproduto do combo não volta (a regra: não há entrada de subproduto).
-- 4. cancelar_venda_devolvendo_estoque(venda, motivo, senha): o caminho novo
--    da tela. Chama a cancelar_venda_fechada (20270209) sem mudar nada nela e,
--    se a venda foi cancelada, devolve o estoque na mesma transação. A segunda
--    chamada é recusada pela própria cancelar_venda_fechada (GMC01), e nada
--    volta duas vezes. A senha errada volta como antes, sem cancelar.
-- 5. (revisão da integração) A devolução trava o estoque na ordem do
--    produto, e a nota fiscal na ordem dos itens dela: com as duas ao mesmo
--    tempo, o banco pode derrubar a devolução por impasse. Ela tenta de novo,
--    até três vezes, e as marcas da baixa atrasada ficam fora do trecho que
--    pode falhar: com qualquer falha da devolução, a baixa da fila sem
--    internet que chega depois não desconta (cenário 174, blocos 13 e 16).
--
-- O QUE CONTINUA IGUAL
-- - A cancelar_venda_fechada, para a aba aberta antes da publicação.
-- - A entrada_estoque e as outras entradas (nota fiscal, ajuste).
-- - Quem lê estoque_baixas_aplicadas: só os cenários de banco (96, 102 e 107)
--   e os tipos do app; nenhum relatório soma a tabela.
--
-- ORDEM DE PUBLICAÇÃO: o app desta rodada primeiro, esta migration logo depois.
-- Entre os dois, o app novo não acha a função nova (PGRST202), cancela pela
-- cancelar_venda_fechada e não devolve nada sozinho: a janela pede para
-- conferir o estoque dos produtos da venda. Nunca cria unidade.
--
-- PARA VOLTAR ATRÁS: DROP FUNCTION cancelar_venda_devolvendo_estoque(text,
-- text, text) e estoque_devolver_da_venda(text); reaplicar o bloco 5 da
-- 20270216 (as duas baixas). As colunas novas e o índice podem ficar.
--
-- Idempotente: ADD COLUMN IF NOT EXISTS, CREATE UNIQUE INDEX IF NOT EXISTS e
-- CREATE OR REPLACE.
-- ══════════════════════════════════════════════════════════════════

DO $dep$
BEGIN
  IF to_regprocedure('public.cancelar_venda_fechada(text, text, text)') IS NULL
     OR to_regprocedure('public.baixar_estoque(bigint, numeric, uuid)') IS NULL
     OR to_regprocedure('public.baixar_estoque_subproduto(uuid, numeric, uuid)') IS NULL
     OR position('assinatura_ativa' in pg_get_functiondef('public.baixar_estoque(bigint, numeric, uuid)'::regprocedure)) = 0
     OR to_regprocedure('public.registrar_venda_delivery(uuid)') IS NULL
     OR position('md5(''delivery:''' in pg_get_functiondef('public.registrar_venda_delivery(uuid)'::regprocedure)) = 0
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = 'public' AND table_name = 'venda_itens' AND column_name = 'composicao') THEN
    RAISE EXCEPTION 'Estoque devolve o que saiu: aplique a 20270206, a 20270209, a 20270216 e a 20270306 antes desta.';
  END IF;
END
$dep$;

-- ── 1. O que a baixa de fato tirou do saldo ───────────────────────
ALTER TABLE public.estoque_baixas_aplicadas ADD COLUMN IF NOT EXISTS saiu numeric;
ALTER TABLE public.estoque_baixas_aplicadas ADD COLUMN IF NOT EXISTS venda_id text;
ALTER TABLE public.estoque_baixas_aplicadas ADD COLUMN IF NOT EXISTS baixa_op_id uuid;

ALTER TABLE public.estoque_baixas_aplicadas DROP CONSTRAINT IF EXISTS estoque_baixas_aplicadas_saiu_valido;
ALTER TABLE public.estoque_baixas_aplicadas ADD CONSTRAINT estoque_baixas_aplicadas_saiu_valido
  CHECK (saiu IS NULL OR (saiu >= 0 AND saiu <> 'NaN'::numeric AND saiu <> 'Infinity'::numeric));

COMMENT ON COLUMN public.estoque_baixas_aplicadas.saiu IS
  'O que a baixa de fato tirou do saldo (20270412): a quantidade pedida, ou menos quando o saldo travou em zero. Nulo nas baixas de antes da 20270412 e nas entradas. É o que o cancelamento da venda devolve.';
COMMENT ON COLUMN public.estoque_baixas_aplicadas.venda_id IS
  'A venda cancelada (20270412): nas linhas de devolução e nas marcas da baixa que chegar depois do cancelamento. Nulo nas baixas e entradas comuns.';
COMMENT ON COLUMN public.estoque_baixas_aplicadas.baixa_op_id IS
  'Na devolução (20270412): a chave da baixa que ela devolveu. Com o estabelecimento, é o que faz a devolução ser uma só (índice estoque_baixas_aplicadas_uma_devolucao_por_baixa). Nulo nas outras linhas.';

-- Ajuste 2 da revisão (S-1 e B-01): a devolução é uma só por baixa dentro de
-- cada estabelecimento. A chave da tabela (op_id) é uma só para todos, e a
-- caixa grava a chave que quiser pela baixar_estoque e pela entrada_estoque;
-- por isso a devolução não usa chave previsível: o op_id dela é sorteado, e a
-- unicidade vem deste índice, que nenhuma loja alcança na linha de outra
-- (tenant_id é sempre o de quem grava) e que só a estoque_devolver_da_venda
-- preenche (tipo 'devolucao').
CREATE UNIQUE INDEX IF NOT EXISTS estoque_baixas_aplicadas_uma_devolucao_por_baixa
  ON public.estoque_baixas_aplicadas (tenant_id, baixa_op_id)
  WHERE tipo = 'devolucao';

COMMENT ON COLUMN public.estoque_baixas_aplicadas.tipo IS
  'baixa (venda/consumo), entrada (compra/reposição), devolucao (o que o cancelamento da venda devolveu, 20270412) ou baixa_cancelada (a chave da baixa da venda já cancelada: a baixa que chegar com ela não desconta, 20270412). Só as funções do banco escrevem aqui.';

-- ── 2. As baixas registram o que saiu ─────────────────────────────
-- Corpo vigente de cada uma (20270216, bloco 5) mais o saldo de antes, com a
-- linha travada, e `saiu` gravado na linha da chave depois do desconto.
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

-- ── 3. A devolução das baixas da própria venda ────────────────────
-- Só para a venda já cancelada deste estabelecimento. Não é SECURITY DEFINER e
-- ninguém do app a chama: roda dentro da cancelar_venda_devolvendo_estoque,
-- como o dono. Responde:
--   baixas_da_venda  quantas baixas da venda achou
--   devolvido        [{produto_id, nome, quantidade, saldo, minimo}] o que voltou
--   nao_saiu         [{produto_id, nome, quantidade}] a baixa não tirou nada
--                    (o saldo já estava em zero): nada volta
--   a_conferir       [{produto_id, nome, quantidade}] a baixa de antes da
--                    20270412, sem o que saiu, ou o produto sem a linha de
--                    estoque: nada volta sozinho
--   ja_devolvido     [{produto_id, nome, quantidade}] a devolução já tinha
--                    sido feita por esta função, neste estabelecimento, para
--                    esta venda e este produto
--   sem_baixa        [{produto_id, nome}] produto da venda sem baixa ligada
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

-- ── 4. O cancelamento que devolve o estoque ───────────────────────
CREATE OR REPLACE FUNCTION public.cancelar_venda_devolvendo_estoque(p_venda_id text, p_motivo text, p_senha text)
RETURNS json
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_resposta jsonb;
  v_estoque  jsonb;
BEGIN
  -- As recusas (cargo, mensalidade, motivo, venda de outra loja, venda já
  -- cancelada com GMC01, muitas tentativas) sobem como erro, e a senha errada
  -- volta como resposta sem cancelar: tudo como na cancelar_venda_fechada.
  v_resposta := public.cancelar_venda_fechada(p_venda_id, p_motivo, p_senha)::jsonb;
  IF (v_resposta ->> 'cancelada') IS DISTINCT FROM 'true' THEN
    RETURN v_resposta::json;
  END IF;

  -- A devolução que falhar não desfaz o cancelamento: a venda fica cancelada,
  -- nada volta ao estoque, e a tela manda conferir os produtos da venda.
  -- Ajuste 1 da revisão: a falha não fica escondida. A resposta leva o código
  -- do erro (SQLSTATE), que o app manda para o registro de erros da equipe, e
  -- nunca a mensagem, que pode citar dado da linha. A mensagem vai só para o
  -- log do banco (RAISE LOG não é enviado a quem chamou).
  BEGIN
    v_estoque := public.estoque_devolver_da_venda(p_venda_id);
  EXCEPTION WHEN others THEN
    RAISE LOG 'cancelar_venda_devolvendo_estoque: a devolução do estoque da venda % falhou (SQLSTATE %): %',
      p_venda_id, SQLSTATE, SQLERRM;
    v_estoque := jsonb_build_object('falhou', true, 'codigo', SQLSTATE);
  END;

  RETURN (v_resposta || jsonb_build_object('estoque', v_estoque))::json;
END;
$$;

REVOKE ALL ON FUNCTION public.cancelar_venda_devolvendo_estoque(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancelar_venda_devolvendo_estoque(text, text, text) TO authenticated;

COMMENT ON FUNCTION public.cancelar_venda_devolvendo_estoque(text, text, text) IS
  'Cancela a venda fechada como a cancelar_venda_fechada e, na mesma transação, devolve ao estoque só o que as baixas da venda de fato tiraram (20270412). A resposta é a da cancelar_venda_fechada mais "estoque".';

-- ── 5. Conferência ────────────────────────────────────────────────
DO $conf$
BEGIN
  IF position('saiu' in pg_get_functiondef('public.baixar_estoque(bigint, numeric, uuid)'::regprocedure)) = 0
     OR position('saiu' in pg_get_functiondef('public.baixar_estoque_subproduto(uuid, numeric, uuid)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Estoque devolve o que saiu: as baixas não registram o que saiu.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_indexes
                  WHERE schemaname = 'public' AND tablename = 'estoque_baixas_aplicadas'
                    AND indexname = 'estoque_baixas_aplicadas_uma_devolucao_por_baixa'
                    AND indexdef LIKE 'CREATE UNIQUE INDEX%(tenant_id, baixa_op_id)%devolucao%') THEN
    RAISE EXCEPTION 'Estoque devolve o que saiu: falta o índice único da devolução por estabelecimento.';
  END IF;
  IF has_function_privilege('authenticated', 'public.estoque_devolver_da_venda(text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.estoque_devolver_da_venda(text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.cancelar_venda_devolvendo_estoque(text, text, text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.cancelar_venda_devolvendo_estoque(text, text, text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Estoque devolve o que saiu: as permissões das funções novas não estão como deviam.';
  END IF;
END
$conf$;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270412_estoque_devolve_o_que_saiu');
