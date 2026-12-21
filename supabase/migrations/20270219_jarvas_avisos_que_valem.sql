-- ══════════════════════════════════════════════════════════════════
-- 20270219 · Avisos do Jarvas que valem a pena (rodada 219, raio-x do Jarvas
--            de 2026-12-20, frente 1)
--
-- O DEFEITO
-- 1. O sino virou ruído. A chave de repetição dos avisos levava o dia
--    (estoque:ruptura:2026-12-19) e a repetição só olhava os avisos abertos:
--    cada dia em que um gerente entrava nascia uma cópia ao lado da de ontem,
--    e resolver ou descartar não segurava nada. Em produção, "Ruptura de
--    estoque: 273 produto(s) zerado(s)" foi gravado 13 vezes, com 86 avisos
--    abertos e nenhum lido. Dois aparelhos analisando ao mesmo tempo também
--    gravavam o mesmo aviso duas vezes, porque nada no banco impedia.
-- 2. Os alertas imediatos de estoque (venda sem estoque, estoque no mínimo,
--    baixa recusada) rodam no aparelho de quem vende, e a única regra de
--    INSERT em jarvas_insights é a da gerência (jarvas_insights_insert_gerencia).
--    Quando quem vende é o caixa, o banco recusava e o alerta sumia.
--
-- A CORREÇÃO
-- 1. A CHECK de status ganha dois status do próprio Jarvas, que não são de
--    gente e por isso não seguram a próxima vez que a situação aparecer:
--      - 'resolvido': a situação sumiu (repuseram, pagaram, começaram a
--        controlar o estoque), e o motor fechou o aviso aberto dela;
--      - 'substituido': uma cópia repetida, fechada em favor da mais recente.
-- 2. As cópias abertas repetidas que existem hoje se fecham como
--    'substituido', status_por 'Jarvas', ANTES do índice nascer:
--      a. estoque sem saldo, estoque baixo, previsão de ruptura e contas
--         vencidas (as situações que continuam no sino): de cada estabelecimento
--         fica aberta uma cópia só. A que já tem a chave estável (sem o dia) tem
--         preferência, porque é a do motor novo (o app é publicado antes desta
--         migration, e uma aba velha pode ter gravado depois a mesma situação
--         com o dia); sem ela, fica a mais recente, que passa a ter a chave
--         estável, para o motor novo achá-la e atualizá-la ou encerrá-la. Como
--         só se renomeia quando nenhuma aberta tem a chave estável, aplicar de
--         novo com o índice já criado não tropeça nele;
--      b. produto em alta, em queda e previsão de faturamento com o dia na chave
--         (viraram um resumo da semana, com outra chave) e os cancelamentos por
--         operador contados pelo evento do navegador (o motor novo conta pela
--         venda e pela comanda canceladas no banco): todas as abertas;
--      c. qualquer outra chave aberta repetida: fica a mais recente.
--    Contado em produção só por leitura, em 2026-12-20: 87 avisos abertos,
--    83 com o dia na chave e nenhum ainda com a chave estável; o passo (a)
--    fecha 52 e renomeia 4 (2 de ruptura, 1 de estoque baixo e 1 de previsão
--    de ruptura), o (b) fecha 27 (13 previsões de faturamento, 11 de produto
--    em alta e em queda e 3 de cancelamentos) e o (c) não acha nada. Total:
--    79 linhas fechadas, 4 renomeadas, nenhuma apagada. O número cresce cerca
--    de um por dia de uso até a aplicação, porque o motor de antes continua
--    gravando. É escrita em produção e vai junto com a aprovação desta
--    migration.
-- 3. Índice único parcial jarvas_insights_aberto_por_chave em (tenant_id,
--    origem ->> 'chave') para os abertos: dois aparelhos gravando a mesma
--    situação ao mesmo tempo, o segundo é recusado (23505), e o app sabe disso.
-- 4. jarvas_registrar_alerta_estoque(tipo, dados): os alertas imediatos por
--    uma função que roda como dono e:
--      - aceita qualquer cargo do estabelecimento (admin, gerente, caixa e
--        garçom) com cadastro ativo nele e a mensalidade em dia; o visitante
--        não executa;
--      - aceita só os quatro tipos conhecidos ('oversell', 'minimo',
--        'baixa_falhou', 'baixa_sistemica') e só ids e quantidades; o texto é
--        montado aqui, com o nome do produto lido do banco e o nome de quem
--        vendeu tirado do login, nunca do aparelho;
--      - ignora o produto que não controla estoque (nunca teve entrada de
--        nota, contagem, ajuste nem importação, em estoque_entradas e
--        estoque_ajustes; subproduto, pela marca controla_estoque), decisão do
--        dono de 2026-12-20;
--      - confere no saldo do banco o que dá para conferir: a venda sem estoque
--        só com o saldo zerado, o mínimo só com o saldo no mínimo ou abaixo;
--      - não repete o aviso aberto e segura 24 horas o que alguém resolveu
--        (executado ou descartado): é um alerta de evento, por produto, e uma
--        venda nova no dia seguinte já é notícia. Na baixa recusada, que o
--        banco não confere, e na venda sem estoque, de que ele confere só o
--        saldo zerado, as duas coisas valem por pessoa (outra pessoa entra no
--        aviso aberto, com o nome, e o descarte segura só quem tinha
--        relatado); na baixa recusada de um item, o caixa e o garçom gravam no
--        máximo 5 avisos por pessoa e 10 abertos por estabelecimento por hora,
--        e o que passa disso entra no aviso agrupado da loja com o item, a
--        quantidade e o nome de quem relatou; no agrupado, os itens de cada
--        pessoa contam no limite dela pela hora em que entraram, e um relato
--        por vez no estabelecimento passa pela conta do limite;
--      - grava no estabelecimento do login, pelo índice único (ON CONFLICT DO
--        NOTHING).
--    O INSERT livre da tabela continua só da gerência: nenhuma regra de acesso
--    muda.
-- 5. jarvas_estoque_controlado(): o que controla estoque, para o motor do
--    Jarvas (que roda no aparelho do gerente). Roda como quem chama
--    (SECURITY INVOKER): lê só o que a regra de cada tabela já deixa ler, do
--    estabelecimento do login.
--
-- ORDEM SEGURA
-- O app é publicado antes desta migration. O app novo com o banco de antes:
-- as duas funções não existem (PGRST202) e o app cai no caminho de antes (o
-- alerta imediato pelo INSERT da gerência, a trilha de estoque lida direto);
-- encerrar como 'resolvido' é recusado pela CHECK de antes e o aviso fica
-- aberto até a migration. O banco novo com a aba velha: o motor de antes grava
-- as chaves com o dia, que o índice aceita (cada dia é uma chave) e que o motor
-- novo fecha como 'substituido' na análise seguinte; o painel de antes lista só
-- 'novo' e 'lido'.
--
-- Idempotente: DROP CONSTRAINT IF EXISTS, os UPDATE só acham o que falta,
-- CREATE UNIQUE INDEX IF NOT EXISTS e CREATE OR REPLACE. RODAR MANUALMENTE no
-- SQL Editor, depois do deploy do app.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. Os status do próprio Jarvas ─────────────────────────────────
ALTER TABLE public.jarvas_insights DROP CONSTRAINT IF EXISTS jarvas_insights_status_check;
ALTER TABLE public.jarvas_insights ADD CONSTRAINT jarvas_insights_status_check
  CHECK (status IN ('novo', 'lido', 'descartado', 'executado', 'resolvido', 'substituido'));

-- ── 2. As cópias abertas repetidas de hoje ─────────────────────────
-- a. As situações que continuam no sino: fica uma de cada estabelecimento,
--    a que já tem a chave estável ou, sem ela, a mais recente, renomeada.
WITH antigos AS (
  SELECT i.id,
         regexp_replace(i.origem ->> 'chave', ':[0-9]{4}-[0-9]{2}-[0-9]{2}$', '') AS familia,
         row_number() OVER (PARTITION BY i.tenant_id, regexp_replace(i.origem ->> 'chave', ':[0-9]{4}-[0-9]{2}-[0-9]{2}$', '')
                            ORDER BY (i.origem ->> 'chave' !~ ':[0-9]{4}-[0-9]{2}-[0-9]{2}$') DESC, i.created_at DESC, i.id DESC) AS n
    FROM public.jarvas_insights i
   WHERE i.status IN ('novo', 'lido')
     AND (i.origem ->> 'chave') ~ '^(estoque:ruptura|estoque:baixo|estoque:previsao_ruptura|financeiro:vencidas)(:[0-9]{4}-[0-9]{2}-[0-9]{2})?$'
)
UPDATE public.jarvas_insights i
   SET status = CASE WHEN o.n = 1 THEN i.status ELSE 'substituido' END,
       status_por = CASE WHEN o.n = 1 THEN i.status_por ELSE 'Jarvas' END,
       status_em = CASE WHEN o.n = 1 THEN i.status_em ELSE now() END,
       origem = CASE WHEN o.n = 1 THEN jsonb_set(i.origem, '{chave}', to_jsonb(o.familia)) ELSE i.origem END
  FROM antigos o
 WHERE i.id = o.id
   AND (o.n > 1 OR (i.origem ->> 'chave') IS DISTINCT FROM o.familia);

-- b. Os avisos diários que viraram o resumo da semana, e os cancelamentos
--    contados pelo evento do navegador: todos os abertos.
UPDATE public.jarvas_insights i SET status = 'substituido', status_por = 'Jarvas', status_em = now()
 WHERE i.status IN ('novo', 'lido')
   AND ((i.origem ->> 'chave') ~ '^(vendas:alta|vendas:queda|financeiro:previsao_semana):[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        OR (i.origem ->> 'chave') ~ '^pedidos:cancelamentos:.+:[0-9]{4}-[0-9]{2}-[0-9]{2}$');

-- c. Qualquer outra chave aberta repetida: fica a mais recente.
WITH ordem AS (
  SELECT i.id,
         row_number() OVER (PARTITION BY i.tenant_id, i.origem ->> 'chave' ORDER BY i.created_at DESC, i.id DESC) AS n
    FROM public.jarvas_insights i
   WHERE i.status IN ('novo', 'lido')
     AND (i.origem ->> 'chave') IS NOT NULL
)
UPDATE public.jarvas_insights i SET status = 'substituido', status_por = 'Jarvas', status_em = now()
  FROM ordem o
 WHERE i.id = o.id
   AND o.n > 1;

-- ── 3. Um aviso aberto por situação, garantido pelo banco ──────────
CREATE UNIQUE INDEX IF NOT EXISTS jarvas_insights_aberto_por_chave
  ON public.jarvas_insights (tenant_id, (origem ->> 'chave'))
  WHERE status IN ('novo', 'lido') AND (origem ->> 'chave') IS NOT NULL;

-- ── 4. Os alertas imediatos de estoque, de qualquer cargo ──────────
-- p_dados, por tipo (só ids e quantidades; nenhum texto vai para a tela):
--   oversell        {"produto_id", "vendido", "disponivel"}
--   minimo          {"produto_id"} (o saldo e o mínimo são lidos aqui)
--   baixa_falhou    {"produto_id" ou "subproduto_id", "quantidade", "erro"}
--                   (o erro técnico, até 200 letras, fica só em origem.dados)
--   baixa_sistemica {"itens": [{"produto_id" ou "subproduto_id", "quantidade"}, ...]}
--                   (de 3 a 200 itens; só os deste estabelecimento entram na
--                   conta e no texto, e sem pelo menos 3 deles não há aviso)
-- Devolve o que fez: 'gravado', 'agrupado' (abriu o aviso agrupado da loja,
-- da baixa recusada que passou do limite da hora), 'ja_aberto', 'somado'
-- (outra pessoa entrou no aviso aberto), 'segurado', 'nao_controlado',
-- 'item_desconhecido', 'sem_falta' ou 'fora_do_minimo'.
-- O que o banco não tem como conferir: que a baixa foi mesmo recusada no
-- aparelho (baixa_falhou e baixa_sistemica), e que houve a venda sem estoque
-- com aqueles números (oversell: o banco confere só que o saldo está zerado).
-- Qualquer cargo pode gravar esses três para um item real do estabelecimento;
-- o aviso leva o nome de quem gravou, tirado do login, e fica um aberto por
-- chave (risco aceito na rodada 219, ajuste 1). Ajuste da revisão de
-- segurança (B-1) e segundo e terceiro ajustes da revisão: o inventado não
-- ocupa a chave do verdadeiro (aberto, a outra pessoa entra nele; descartado,
-- segura só quem relatou), e a baixa recusada de um item tem limite por hora
-- para o caixa e o garçom, para não empurrar os outros avisos para fora da
-- lista do sino; o que passa do limite entra num aviso agrupado da loja, com o
-- item, a quantidade e o nome de cada relato, em vez de sumir. No agrupado, o
-- descarte segura só quem passou do próprio limite, e os itens de cada pessoa
-- nele contam no limite dela pela hora em que cada um entrou (quarto ajuste da
-- revisão).
CREATE OR REPLACE FUNCTION public.jarvas_registrar_alerta_estoque(p_tipo text, p_dados jsonb DEFAULT '{}'::jsonb)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant     uuid := public.tenant_atual_id();
  v_cargo      text := auth.jwt() -> 'app_metadata' ->> 'gastro_role';
  v_dados      jsonb := CASE WHEN jsonb_typeof(p_dados) = 'object' THEN p_dados ELSE '{}'::jsonb END;
  v_quem       text;
  v_quem_id    bigint;
  v_frase      text;
  v_alvo       text;
  v_produto    bigint;
  v_sub        uuid;
  v_nome       text;
  v_controlado boolean;
  v_qtd        numeric;
  v_min        numeric;
  v_vendido    numeric;
  v_disponivel numeric;
  v_itens      jsonb;
  v_total      integer;
  v_nomes      text[];
  v_lista      text := '';
  v_detalhe    jsonb;
  v_chave      text;
  v_titulo     text;
  v_descricao  text;
  v_severidade text := 'danger';
  v_acao       jsonb;
  v_origem     jsonb;
  v_gravados   integer;
  -- O mínimo o banco confere inteiro (o saldo e o mínimo são lidos aqui). A
  -- venda sem estoque ele confere só pelo saldo zerado, não a venda nem os
  -- números; a baixa recusada (de um item ou sistêmica) não tem como ser
  -- conferida aqui (segundo ajuste da revisão da rodada 219).
  v_confere_no_banco boolean := p_tipo = 'minimo';
  v_aberto     uuid;
  v_relatores  jsonb;
  v_da_pessoa  integer;
  v_da_loja    integer;
  v_agrupado   boolean := false;
  v_itens_ag   jsonb;
  v_entrada    jsonb;
BEGIN
  -- Quem: um login de cargo conhecido, com cadastro ativo no estabelecimento.
  IF (v_cargo IN ('admin', 'gerente', 'caixa', 'garcom')) IS NOT TRUE OR v_tenant IS NULL THEN
    RAISE EXCEPTION 'Seu usuário não pode registrar avisos de estoque.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT COALESCE(NULLIF(btrim(u.name), ''), u.username), u.id INTO v_quem, v_quem_id
    FROM public.users u
   WHERE u.auth_id = auth.uid() AND u.tenant_id = v_tenant AND u.active IS TRUE
   ORDER BY u.id
   LIMIT 1;
  IF v_quem IS NULL THEN
    RAISE EXCEPTION 'Seu usuário não pode registrar avisos de estoque.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  v_frase := ' Venda registrada por ' || v_quem || '.';

  -- A loja bloqueada pela mensalidade não lê produto, saldo nem aviso por
  -- aqui (ajuste da revisão de segurança, S-1): a função roda como dono, e as
  -- regras RESTRICTIVE da mensalidade não valem para ela. A frase e o código
  -- são os da baixar_estoque (20270216), que o app já reconhece.
  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_tipo IS NULL OR p_tipo NOT IN ('oversell', 'minimo', 'baixa_falhou', 'baixa_sistemica') THEN
    RAISE EXCEPTION 'Tipo de aviso de estoque desconhecido.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- O item do aviso (todos menos o sistêmico): um produto, ou um subproduto
  -- na baixa recusada, deste estabelecimento. O de outro responde igual ao
  -- que não existe.
  IF p_tipo <> 'baixa_sistemica' THEN
    v_produto := CASE WHEN (v_dados ->> 'produto_id') ~ '^[0-9]{1,18}$' THEN (v_dados ->> 'produto_id')::bigint END;
    v_sub := CASE WHEN p_tipo = 'baixa_falhou'
                   AND (v_dados ->> 'subproduto_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                  THEN (v_dados ->> 'subproduto_id')::uuid END;
    IF (v_produto IS NULL) = (v_sub IS NULL) THEN
      RAISE EXCEPTION 'Informe o produto do aviso de estoque.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;

    IF v_produto IS NOT NULL THEN
      v_alvo := 'produto';
      SELECT p.name INTO v_nome FROM public.products p WHERE p.id = v_produto AND p.tenant_id = v_tenant;
      IF NOT FOUND THEN
        RETURN 'item_desconhecido';
      END IF;
      -- Controla estoque quem já teve entrada de nota, contagem, ajuste ou
      -- importação (decisão do dono, 2026-12-20).
      v_controlado := EXISTS (SELECT 1 FROM public.estoque_ajustes a WHERE a.tenant_id = v_tenant AND a.produto_id = v_produto)
                   OR EXISTS (SELECT 1 FROM public.estoque_entradas en WHERE en.tenant_id = v_tenant AND en.product_id = v_produto);
    ELSE
      v_alvo := 'subproduto';
      SELECT s.nome, s.controla_estoque INTO v_nome, v_controlado FROM public.subprodutos s WHERE s.id = v_sub AND s.tenant_id = v_tenant;
      IF NOT FOUND THEN
        RETURN 'item_desconhecido';
      END IF;
    END IF;

    IF v_controlado IS NOT TRUE THEN
      RETURN 'nao_controlado';
    END IF;
    v_acao := jsonb_build_object('label', 'Ver estoque', 'tipo', 'abrir_estoque',
                'params', jsonb_build_object(v_alvo || '_ids', jsonb_build_array(coalesce(to_jsonb(v_produto), to_jsonb(v_sub)))));
  END IF;

  IF p_tipo = 'oversell' THEN
    v_vendido := CASE WHEN jsonb_typeof(v_dados -> 'vendido') = 'number' THEN (v_dados ->> 'vendido')::numeric END;
    v_disponivel := CASE WHEN jsonb_typeof(v_dados -> 'disponivel') = 'number' THEN (v_dados ->> 'disponivel')::numeric END;
    IF v_vendido IS NULL OR v_disponivel IS NULL OR v_vendido < 0 OR v_disponivel < 0
       OR v_vendido > 1000000 OR v_disponivel > 1000000 THEN
      RAISE EXCEPTION 'Quantidade inválida no aviso de estoque.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF v_vendido <= v_disponivel THEN
      RETURN 'sem_falta';
    END IF;
    -- O saldo do banco confirma: a baixa zerou o estoque.
    SELECT e.quantidade INTO v_qtd FROM public.estoque e WHERE e.produto_id = v_produto AND e.tenant_id = v_tenant;
    IF NOT FOUND OR v_qtd > 0 THEN
      RETURN 'sem_falta';
    END IF;
    v_chave := 'estoque:oversell:produto:' || v_produto;
    v_titulo := 'Venda sem estoque: ' || v_nome;
    v_descricao := 'Uma venda baixou ' || replace(trim_scale(round(v_vendido, 3))::text, '.', ',') || ' de ' || v_nome
      || ', mas o estoque tinha só ' || replace(trim_scale(round(v_disponivel, 3))::text, '.', ',')
      || '. O saldo foi zerado e a diferença não existe no sistema, confira a contagem e a reposição.' || v_frase;
    v_origem := jsonb_build_object('chave', v_chave, 'dados', jsonb_build_object(
      'produto_id', v_produto, 'nome', v_nome, 'vendido', v_vendido, 'disponivel', v_disponivel, 'operador', v_quem,
      'relatado_por', jsonb_build_array(v_quem_id)));

  ELSIF p_tipo = 'minimo' THEN
    SELECT e.quantidade, e.minimo INTO v_qtd, v_min FROM public.estoque e WHERE e.produto_id = v_produto AND e.tenant_id = v_tenant;
    IF NOT FOUND OR v_qtd > v_min THEN
      RETURN 'fora_do_minimo';
    END IF;
    v_chave := 'estoque:minimo:produto:' || v_produto;
    IF v_qtd <= 0 THEN
      v_titulo := 'Sem estoque: ' || v_nome;
      v_descricao := v_nome || ' zerou o estoque depois de uma venda. Reponha para não perder as próximas vendas deste item.' || v_frase;
    ELSE
      v_severidade := 'warning';
      v_titulo := 'Estoque baixo: ' || v_nome || ' (' || replace(trim_scale(round(v_qtd, 3))::text, '.', ',')
        || ' de ' || replace(trim_scale(round(v_min, 3))::text, '.', ',') || ')';
      v_descricao := v_nome || ' caiu para ' || replace(trim_scale(round(v_qtd, 3))::text, '.', ',')
        || ' depois de uma venda, abaixo do mínimo de ' || replace(trim_scale(round(v_min, 3))::text, '.', ',')
        || '. Planeje a reposição.' || v_frase;
    END IF;
    v_origem := jsonb_build_object('chave', v_chave, 'dados', jsonb_build_object(
      'produto_id', v_produto, 'nome', v_nome, 'quantidade', v_qtd, 'minimo', v_min, 'operador', v_quem));

  ELSIF p_tipo = 'baixa_falhou' THEN
    v_qtd := CASE WHEN jsonb_typeof(v_dados -> 'quantidade') = 'number' THEN (v_dados ->> 'quantidade')::numeric END;
    IF v_qtd IS NULL OR v_qtd < 0 OR v_qtd > 1000000 THEN
      RAISE EXCEPTION 'Quantidade inválida no aviso de estoque.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_chave := 'estoque:baixa-falhou:' || v_alvo || ':' || coalesce(v_produto::text, v_sub::text);
    v_titulo := 'Estoque não descontado: ' || v_nome;
    v_descricao := 'Uma venda saiu com ' || replace(trim_scale(round(v_qtd, 3))::text, '.', ',') || ' de ' || v_nome
      || ', mas o sistema não conseguiu descontar do estoque. O saldo que aparece na tela está maior do que o que existe de verdade, confira a contagem deste item.'
      || v_frase;
    -- O erro técnico fica só no diagnóstico, nunca no texto que o gestor lê.
    v_origem := jsonb_build_object('chave', v_chave, 'dados', jsonb_build_object(
      v_alvo || '_id', coalesce(to_jsonb(v_produto), to_jsonb(v_sub)), 'nome', v_nome, 'quantidade', v_qtd,
      'erro', left(v_dados ->> 'erro', 200), 'operador', v_quem, 'relatado_por', jsonb_build_array(v_quem_id)));

  ELSE
    -- baixa_sistemica: vários itens recusados na mesma venda. Vale com ou sem
    -- controle de estoque: é o sistema que está impedido de mexer no estoque.
    v_itens := v_dados -> 'itens';
    IF jsonb_typeof(v_itens) IS DISTINCT FROM 'array' OR jsonb_array_length(v_itens) < 3 OR jsonb_array_length(v_itens) > 200 THEN
      RAISE EXCEPTION 'Lista de itens inválida no aviso de estoque.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    -- Os itens com o nome do banco, só os deste estabelecimento: o item que
    -- não existe aqui (de outra loja ou inventado) não entra no nome, no
    -- detalhe nem na conta do título. O CASE vem antes do cast: texto que não
    -- é id não chega a ser convertido.
    SELECT count(*)::integer,
           array_agg(d.nome ORDER BY d.ord),
           coalesce(jsonb_agg(jsonb_build_object('produto_id', d.produto_id, 'subproduto_id', d.subproduto_id,
                                                 'nome', d.nome, 'quantidade', d.quantidade) ORDER BY d.ord)
                      FILTER (WHERE d.n <= 50), '[]'::jsonb)
      INTO v_total, v_nomes, v_detalhe
      FROM (
        SELECT x.ord, row_number() OVER (ORDER BY x.ord) AS n,
               p.id AS produto_id, s.id AS subproduto_id, coalesce(p.name, s.nome) AS nome,
               CASE WHEN jsonb_typeof(x.e -> 'quantidade') = 'number' THEN (x.e ->> 'quantidade')::numeric END AS quantidade
          FROM jsonb_array_elements(v_itens) WITH ORDINALITY AS x(e, ord)
          LEFT JOIN public.products p
            ON p.tenant_id = v_tenant
           AND p.id = CASE WHEN (x.e ->> 'produto_id') ~ '^[0-9]{1,18}$' THEN (x.e ->> 'produto_id')::bigint END
          LEFT JOIN public.subprodutos s
            ON s.tenant_id = v_tenant
           AND s.id = CASE WHEN (x.e ->> 'subproduto_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                           THEN (x.e ->> 'subproduto_id')::uuid END
         WHERE p.id IS NOT NULL OR s.id IS NOT NULL
      ) d;

    -- Sem três itens deste estabelecimento não é a falha "de vários itens de
    -- uma vez" que o alerta descreve.
    IF v_total < 3 THEN
      RETURN 'item_desconhecido';
    END IF;

    v_lista := ' Itens afetados: ' || array_to_string(v_nomes[1:5], ', ')
      || CASE WHEN v_total > 5 THEN ' e mais ' || (v_total - 5) ELSE '' END || '.';
    v_chave := 'estoque:baixa-falhou:sistemica';
    v_titulo := 'Estoque não está sendo descontado (' || v_total || ' itens)';
    v_descricao := 'A venda foi registrada, mas o sistema não conseguiu descontar ' || v_total
      || ' itens do estoque de uma vez só. Falhar em vários itens ao mesmo tempo quase nunca é problema de um produto: é o sistema que está impedido de mexer no estoque. Enquanto isso não for resolvido, todos os saldos na tela ficam maiores do que o real.'
      || v_lista || ' Chame o suporte.' || v_frase;
    v_acao := jsonb_build_object('label', 'Ver estoque', 'tipo', 'abrir_estoque', 'params', jsonb_build_object(
      'produto_ids', coalesce((SELECT jsonb_agg(d.e -> 'produto_id') FROM jsonb_array_elements(v_detalhe) AS d(e) WHERE d.e -> 'produto_id' <> 'null'::jsonb), '[]'::jsonb),
      'subproduto_ids', coalesce((SELECT jsonb_agg(d.e -> 'subproduto_id') FROM jsonb_array_elements(v_detalhe) AS d(e) WHERE d.e -> 'subproduto_id' <> 'null'::jsonb), '[]'::jsonb)));
    v_origem := jsonb_build_object('chave', v_chave, 'dados', jsonb_build_object(
      'total', v_total, 'operador', v_quem, 'relatado_por', jsonb_build_array(v_quem_id),
      'erro', left(v_dados ->> 'erro', 200), 'itens', v_detalhe));
  END IF;

  -- Um aviso aberto por situação, e o que alguém resolveu segura 24 horas.
  -- Na baixa recusada e na venda sem estoque, que o banco não confere
  -- inteiras, os dois valem por pessoa (ajuste da revisão de segurança, B-1,
  -- e segundo ajuste da revisão): um aviso inventado, aberto ou descartado,
  -- não pode ocupar a chave da situação de verdade de outra pessoa. Quem
  -- relatou cada aviso fica em origem.dados.relatado_por (ids de users). A
  -- mesma conferência vale, numa segunda volta, para o aviso agrupado da loja.
  -- A leitura trava o aviso aberto (FOR UPDATE): dois relatos ao mesmo tempo
  -- entram um depois do outro, sem um apagar o item ou o nome do outro.
  --
  -- Na baixa recusada do caixa e do garçom, um relato por vez no
  -- estabelecimento, da leitura do aviso aberto até gravar (quarto ajuste da
  -- revisão, e a trava antes do LOOP na integração da rodada 219). Sem a trava,
  -- duas chamadas ao mesmo tempo contavam antes de a outra confirmar: a mesma
  -- pessoa passava do limite de 5, e o relato de outra pessoa batia no índice,
  -- respondia ja_aberto e o item ou o nome dela sumia. Com a trava antes da
  -- leitura, quem chega depois já vê o aviso que a outra gravou e entra nele.
  -- Solta no fim da transação.
  IF p_tipo = 'baixa_falhou' AND v_cargo IN ('caixa', 'garcom') THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('jarvas_baixa_recusada:' || v_tenant::text, 0));
  END IF;
  LOOP
    SELECT i.id, CASE WHEN jsonb_typeof(i.origem -> 'dados' -> 'relatado_por') = 'array'
                      THEN i.origem -> 'dados' -> 'relatado_por' ELSE '[]'::jsonb END,
           CASE WHEN jsonb_typeof(i.origem -> 'dados' -> 'itens') = 'array'
                THEN i.origem -> 'dados' -> 'itens' ELSE '[]'::jsonb END
      INTO v_aberto, v_relatores, v_itens_ag
      FROM public.jarvas_insights i
     WHERE i.tenant_id = v_tenant AND i.origem ->> 'chave' = v_chave AND i.status IN ('novo', 'lido')
     LIMIT 1
     FOR UPDATE;
    IF v_aberto IS NOT NULL AND NOT v_agrupado AND (v_confere_no_banco OR v_relatores @> jsonb_build_array(v_quem_id)) THEN
      RETURN 'ja_aberto';
    END IF;
    -- No aviso agrupado, o descarte segura só quem passou do próprio limite
    -- (terceiro ajuste da revisão): quem chegou ali porque o limite da loja
    -- estava cheio, com os avisos dos outros, não fica calado pelo descarte de
    -- um agrupado que outra pessoa abriu.
    IF (NOT v_agrupado OR v_da_pessoa >= 5)
       AND EXISTS (SELECT 1 FROM public.jarvas_insights i WHERE i.tenant_id = v_tenant AND i.origem ->> 'chave' = v_chave
                 AND i.status IN ('executado', 'descartado') AND i.status_em > now() - interval '24 hours'
                 AND (v_confere_no_banco OR coalesce(i.origem -> 'dados' -> 'relatado_por', '[]'::jsonb) @> jsonb_build_array(v_quem_id))) THEN
      RETURN 'segurado';
    END IF;

    -- No aviso agrupado, cada relato entra com o item e a quantidade, para o
    -- gerente saber o que conferir: o aviso inventado não esconde o item de
    -- outra pessoa (terceiro ajuste da revisão). O primeiro item de cada
    -- pessoa entra sempre; os seguintes, enquanto ela está abaixo do limite de
    -- 5 da hora (que conta os itens dela nos agrupados); o mesmo item da mesma
    -- pessoa entra uma vez; e a lista para em 50 itens. Cada item guarda quando
    -- entrou ("em", em segundos), que é o que a conta do limite olha.
    IF v_aberto IS NOT NULL AND v_agrupado THEN
      v_entrada := jsonb_build_object(v_alvo || '_id', coalesce(to_jsonb(v_produto), to_jsonb(v_sub)), 'relatado_por', v_quem_id);
      IF NOT (v_itens_ag @> jsonb_build_array(v_entrada))
         AND (NOT (v_relatores @> jsonb_build_array(v_quem_id)) OR v_da_pessoa < 5)
         AND jsonb_array_length(v_itens_ag) < 50 THEN
        v_itens_ag := v_itens_ag || jsonb_build_array(v_entrada || jsonb_build_object('nome', v_nome, 'quantidade', v_qtd, 'em', extract(epoch FROM now())));
        -- Quem já está no agrupado entra com "Mais uma venda de", e não com
        -- "Também relatado por" o próprio nome (quarto ajuste da revisão).
        UPDATE public.jarvas_insights i
           SET descricao = i.descricao
                 || CASE WHEN v_relatores @> jsonb_build_array(v_quem_id) THEN ' Mais uma venda de ' ELSE ' Também relatado por ' END
                 || v_quem || ': ' || replace(trim_scale(round(v_qtd, 3))::text, '.', ',') || ' de ' || v_nome || '.',
               acao = jsonb_build_object('label', 'Ver estoque', 'tipo', 'abrir_estoque', 'params', jsonb_build_object(
                 'produto_ids', coalesce((SELECT jsonb_agg(DISTINCT x.e -> 'produto_id') FROM jsonb_array_elements(v_itens_ag) AS x(e) WHERE x.e ? 'produto_id'), '[]'::jsonb),
                 'subproduto_ids', coalesce((SELECT jsonb_agg(DISTINCT x.e -> 'subproduto_id') FROM jsonb_array_elements(v_itens_ag) AS x(e) WHERE x.e ? 'subproduto_id'), '[]'::jsonb))),
               origem = jsonb_set(i.origem, '{dados}', coalesce(i.origem -> 'dados', '{}'::jsonb)
                          || jsonb_build_object('relatado_por', CASE WHEN v_relatores @> jsonb_build_array(v_quem_id) THEN v_relatores
                                                                     ELSE v_relatores || jsonb_build_array(v_quem_id) END,
                                                'itens', v_itens_ag)),
               status = 'novo'
         WHERE i.id = v_aberto AND i.tenant_id = v_tenant AND i.status IN ('novo', 'lido');
        GET DIAGNOSTICS v_gravados = ROW_COUNT;
        RETURN CASE WHEN v_gravados = 1 THEN 'somado' ELSE 'ja_aberto' END;
      END IF;
      RETURN 'ja_aberto';
    END IF;

    -- Aberto por outra pessoa: quem relata a mesma situação entra no aviso,
    -- com o nome no texto, em vez de sumir dentro dele. O gerente lê as
    -- pessoas antes de decidir descartar. Cada pessoa entra uma vez.
    IF v_aberto IS NOT NULL THEN
      IF NOT v_confere_no_banco AND NOT (v_relatores @> jsonb_build_array(v_quem_id)) THEN
        UPDATE public.jarvas_insights i
           SET descricao = i.descricao || ' Também relatado por ' || v_quem || '.',
               origem = jsonb_set(i.origem, '{dados}', coalesce(i.origem -> 'dados', '{}'::jsonb)
                          || jsonb_build_object('relatado_por', v_relatores || jsonb_build_array(v_quem_id))),
               status = 'novo'
         WHERE i.id = v_aberto AND i.tenant_id = v_tenant AND i.status IN ('novo', 'lido');
        GET DIAGNOSTICS v_gravados = ROW_COUNT;
        RETURN CASE WHEN v_gravados = 1 THEN 'somado' ELSE 'ja_aberto' END;
      END IF;
      RETURN 'ja_aberto';
    END IF;

    -- A baixa recusada de um item vinda do caixa e do garçom, que o banco não
    -- confere: no máximo 5 avisos novos por pessoa, contando os já
    -- descartados, e 10 abertos no estabelecimento, nascidos na última hora
    -- (B-1: antes, um login gravava um aviso por item controlado e empurrava
    -- os outros avisos para fora da lista do sino). A falha sistêmica é uma
    -- chave só; a venda sem estoque e o mínimo pedem o saldo zerado ou no
    -- mínimo. A gerência já grava direto na tabela.
    EXIT WHEN v_agrupado OR p_tipo <> 'baixa_falhou' OR v_cargo NOT IN ('caixa', 'garcom');
    -- A trava de um relato por vez já foi tomada antes do LOOP (integração).
    SELECT count(*) FILTER (WHERE i.origem -> 'dados' -> 'relatado_por' -> 0 = to_jsonb(v_quem_id)),
           count(*) FILTER (WHERE i.status IN ('novo', 'lido'))
      INTO v_da_pessoa, v_da_loja
      FROM public.jarvas_insights i
     WHERE i.tenant_id = v_tenant AND i.created_at > now() - interval '1 hour' AND i.origem ->> 'chave' ~ '^estoque:baixa-falhou:(produto|subproduto):';
    -- Os itens que a pessoa pôs nos agrupados na última hora, abertos ou já
    -- descartados, contam no limite dela, como os avisos de item (terceiro
    -- ajuste da revisão): o agrupado não vira um caminho sem limite. A hora é
    -- a de entrada de cada item, e não a de nascimento do agrupado (quarto
    -- ajuste da revisão): aberto há mais de uma hora, ele deixava de contar, e
    -- um login sem aviso dele punha item atrás de item até o teto de 50. O CASE
    -- vem antes do cast: o que não é número não chega a ser convertido.
    v_da_pessoa := v_da_pessoa + (
      SELECT count(*)
        FROM public.jarvas_insights i
       CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(i.origem -> 'dados' -> 'itens') = 'array'
                                                    THEN i.origem -> 'dados' -> 'itens' ELSE '[]'::jsonb END) AS x(e)
       WHERE i.tenant_id = v_tenant AND i.origem ->> 'chave' = 'estoque:baixa-falhou:varias'
         AND x.e -> 'relatado_por' = to_jsonb(v_quem_id)
         AND CASE WHEN jsonb_typeof(x.e -> 'em') = 'number' THEN (x.e ->> 'em')::numeric END > extract(epoch FROM now() - interval '1 hour'));
    EXIT WHEN v_da_pessoa < 5 AND v_da_loja < 10;

    -- Passou do limite: o relato não vira silêncio (segundo ajuste da
    -- revisão). Entra no aviso agrupado da loja, um aberto só, com o item, a
    -- quantidade e o nome de quem relatou, e o mesmo por pessoa de cima. Antes
    -- respondia 'limite' e o aviso inventado de outra pessoa calava a falha de
    -- verdade.
    v_agrupado := true;
    v_chave := 'estoque:baixa-falhou:varias';
    v_titulo := 'Estoque não descontado em mais itens';
    v_descricao := 'Mais vendas desta última hora saíram sem descontar do estoque, além dos avisos de cada item. A primeira delas foi de '
      || replace(trim_scale(round(v_qtd, 3))::text, '.', ',') || ' de ' || v_nome
      || '. Quando a falha se repete em vários itens, costuma ser o sistema, e não o produto. Confira a contagem e, se continuar, chame o suporte.'
      || v_frase;
    v_origem := jsonb_build_object('chave', v_chave, 'dados', (v_origem -> 'dados') || jsonb_build_object('itens', jsonb_build_array(
                  jsonb_build_object(v_alvo || '_id', coalesce(to_jsonb(v_produto), to_jsonb(v_sub)), 'relatado_por', v_quem_id,
                                     'nome', v_nome, 'quantidade', v_qtd, 'em', extract(epoch FROM now())))));
  END LOOP;

  INSERT INTO public.jarvas_insights (tipo, severidade, visibilidade, modulo, titulo, descricao, acao, origem, tenant_id)
  VALUES ('alerta', v_severidade, 'operacional', 'estoque', v_titulo, v_descricao, v_acao, v_origem, v_tenant)
  ON CONFLICT (tenant_id, (origem ->> 'chave')) WHERE status IN ('novo', 'lido') AND (origem ->> 'chave') IS NOT NULL
  DO NOTHING;
  GET DIAGNOSTICS v_gravados = ROW_COUNT;
  RETURN CASE WHEN v_gravados = 0 THEN 'ja_aberto' WHEN v_agrupado THEN 'agrupado' ELSE 'gravado' END;
END;
$$;

REVOKE ALL ON FUNCTION public.jarvas_registrar_alerta_estoque(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.jarvas_registrar_alerta_estoque(text, jsonb) TO authenticated;

COMMENT ON FUNCTION public.jarvas_registrar_alerta_estoque(text, jsonb) IS
  'Alertas imediatos de estoque do Jarvas para qualquer cargo do estabelecimento com a mensalidade em dia (rodada 219): só os tipos conhecidos, texto montado no banco, sem produto que não controla estoque, um aberto por chave e 24 horas de espera depois de resolvido; na baixa recusada e na venda sem estoque, por pessoa; na baixa recusada de um item, limite por hora para o caixa e o garçom, e o que passa dele entra no aviso agrupado da loja com o item e a quantidade de cada relato, contando no limite de cada pessoa pela hora em que cada item entrou.';

-- ── 5. O que controla estoque, para o motor do Jarvas ──────────────
-- {"produtos": [ids com entrada de nota, contagem, ajuste ou importação],
--  "subprodutos": [{"id", "nome", "quantidade", "minimo"} dos marcados]}
CREATE OR REPLACE FUNCTION public.jarvas_estoque_controlado()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'produtos', coalesce((
      SELECT jsonb_agg(t.id ORDER BY t.id)
        FROM (
          SELECT a.produto_id AS id FROM public.estoque_ajustes a WHERE a.tenant_id = public.tenant_atual_id() AND a.produto_id IS NOT NULL
          UNION
          SELECT e.product_id FROM public.estoque_entradas e WHERE e.tenant_id = public.tenant_atual_id() AND e.product_id IS NOT NULL
        ) t
    ), '[]'::jsonb),
    'subprodutos', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', s.id, 'nome', s.nome, 'quantidade', coalesce(es.quantidade, 0),
                                          'minimo', coalesce(es.minimo, 10)) ORDER BY s.nome, s.id)
        FROM public.subprodutos s
        LEFT JOIN public.estoque_subprodutos es ON es.subproduto_id = s.id AND es.tenant_id = s.tenant_id
       WHERE s.tenant_id = public.tenant_atual_id() AND s.controla_estoque IS TRUE AND s.ativo IS TRUE
    ), '[]'::jsonb)
  );
$$;

REVOKE ALL ON FUNCTION public.jarvas_estoque_controlado() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.jarvas_estoque_controlado() TO authenticated;

COMMENT ON FUNCTION public.jarvas_estoque_controlado() IS
  'O que controla estoque no estabelecimento do login, para o motor do Jarvas (rodada 219). Roda como quem chama: a gerência lê a trilha; os outros cargos recebem a lista que a regra de cada tabela deixa ler.';

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270219_jarvas_avisos_que_valem');
