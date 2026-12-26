-- ══════════════════════════════════════════════════════════════════
-- 20270413 · Combo só de escolhas: a tela e o banco aceitam o mesmo combo,
--            e as escolhas gravam junto com ele. E os add-ons sem jargão.
--            (rodada 296, g11 e g29 do QA de 24/12/2026)
--
-- O DEFEITO (g11)
-- A tela de combos deixava salvar o combo só com o produto principal, ou só
-- com grupos de escolha, e salvar_combo (20261123) recusava: contava só os
-- produtos e subprodutos ("Adicione ao menos um produto ou subproduto ao
-- combo."). O combo "Hambúrguer + escolha a bebida" (principal e uma escolha)
-- e o combo de montar (só escolhas, que a regra do PDV.md chama de combo
-- flexível) não tinham como ser salvos. E as escolhas iam depois, numa
-- segunda chamada do navegador (salvarGrupos): se ela falhasse, o combo
-- ficava gravado sem as escolhas.
--
-- A REGRA (specs/combo-so-de-escolhas.md, docs/03_REGRAS_DE_NEGOCIO/PDV.md)
-- Vale o combo que tem alguma coisa fixa (o principal, outro produto ou um
-- subproduto) ou, sem nada fixo, ao menos uma escolha que garanta que o
-- cliente leva alguma coisa: mínimo 1 ou mais e alguma opção (a lista com
-- produto, ou a categoria escolhida). A tela usa a mesma regra
-- (src/features/cardapio/regras/composicaoDoCombo.js), com as mesmas frases.
--
-- A CORREÇÃO
-- 1. salvar_combo ganha p_grupos (jsonb, padrão nulo) e grava os grupos e as
--    opções na mesma transação do combo e da composição: ou tudo, ou nada.
--    Com p_grupos, os grupos do combo são trocados inteiros, como
--    salvarGrupos fazia.
-- 2. Recusas com a frase da tela, antes de gravar qualquer coisa: nome,
--    substituir sem principal, combo vazio, só escolhas que não garantem
--    nada, preço (zero, vazio ou que não é número), formato dos grupos.
-- 3. A assinatura de sete parâmetros sai (com a de oito e o padrão nulo, uma
--    chamada sem os grupos ficaria ambígua). A aba aberta antes do deploy
--    chama com os sete nomes de antes e continua achando a função: p_grupos
--    nulo quer dizer "os grupos não vêm nesta chamada", e a função não mexe
--    nas escolhas (a aba antiga grava depois, como sempre). Sem nada fixo, a
--    aba antiga recebe uma recusa clara, em vez de gravar o combo vazio à
--    espera da segunda chamada.
-- 4. (ajuste da revisão) A mesma regra vale fora da função: um gatilho de
--    restrição adiado (combo_nao_fica_vazio) confere, no fim de cada
--    transação, o combo que ganhou linha ou perdeu o que tinha por gravação
--    direta nas tabelas (o PostgREST deixa o gerente gravar nelas). O combo
--    vazio pela API, e a corrida em que a aba antiga apaga as escolhas que a
--    tela nova acabou de gravar, são recusados com a frase da tela. A
--    exclusão do combo inteiro e a cascata de excluir um produto ficam
--    livres (pg_trigger_depth() = 0 só olha a gravação direta).
-- 5. (ajuste da revisão) O preço é conferido arredondado ao centavo, como a
--    coluna guarda: 0,004 viraria R$ 0,00 à venda no PDV.
-- 6. (segundo ajuste da revisão) O gatilho trava o estabelecimento antes de
--    conferir: sem isso, duas requisições ao mesmo tempo, cada uma tirando
--    uma parte do combo, passavam as duas e deixavam o combo vazio.
-- 7. (segundo ajuste da revisão) O preço próprio negativo de um item é
--    recusado com a frase da tela, em vez de cair na constraint da tabela.
-- 8. (ajuste da revisão do segundo ajuste) O preço dos itens é conferido
--    antes do preço do combo, na ordem da tela, e a conferência do fim recusa
--    o banco em que quem grava o combo não pode tomar a trava do item 6.
-- 9. (integração com a 20270331 da main) As cinco tabelas dos gatilhos são
--    pedidas de uma vez, na ordem dos combos, sem esperar: se alguma estiver
--    em uso, a migration solta tudo e tenta de novo, por até 3 segundos. Sem
--    isso, ela podia parar ou derrubar o cardápio online enquanto esperava.
--
-- O DEFEITO (g29)
-- A semente da 20260718 gravou "(add-on pago, decisão 019)" nas descrições
-- dos dois add-ons, e o Console mostra o texto como está. A decisão 040 pôs a
-- nota fiscal (NFC-e) no pacote, e o sistema só emite a NFC-e (modelo 65),
-- então "NF-e/NFC-e" e "add-on pago" também estavam errados.
--
-- SEGURANÇA
-- SECURITY INVOKER, como a 20261123: as policies de combos, combo_produtos,
-- combo_subprodutos, grupos_escolha e grupo_escolha_itens (gerente e
-- administrador gravam, cada estabelecimento só o seu) valem sem reescrita, e
-- o gatilho referencia_do_mesmo_estabelecimento (20270208) recusa a opção que
-- aponta para produto de outra loja. O grupo nasce sempre do combo que a
-- própria função gravou ou achou (v_id); nenhum id de grupo, de opção ou de
-- estabelecimento vem de quem chama. Nenhuma tabela, policy ou permissão de
-- tabela nova. A tabela addons só é lida pelo Console (RLS de 20260718).
-- O gatilho combo_nao_fica_vazio também é SECURITY INVOKER: lê o combo com a
-- RLS de quem gravou (que só grava na própria loja) e não devolve dado
-- nenhum, só a recusa.
--
-- ORDEM DE PUBLICAÇÃO
-- Livre. App novo com o banco antigo: a chamada com p_grupos volta PGRST202 e
-- o app cai no caminho de antes (sete parâmetros e as escolhas depois). App
-- antigo com o banco novo: a chamada de sete parâmetros é atendida por esta.
--
-- Idempotente: DROP IF EXISTS da assinatura antiga e dos gatilhos, CREATE OR
-- REPLACE, UPDATE com o mesmo texto. RODAR MANUALMENTE no SQL Editor.
-- ══════════════════════════════════════════════════════════════════

DROP FUNCTION IF EXISTS public.salvar_combo(uuid, text, bigint, text, numeric, jsonb, jsonb);

CREATE OR REPLACE FUNCTION public.salvar_combo(
  p_combo_id          uuid,
  p_nome              text,
  p_item_principal_id bigint,
  p_modo              text,
  p_preco_total       numeric,
  p_subprodutos       jsonb,
  p_produtos          jsonb,
  p_grupos            jsonb DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_id       uuid;
  v_subs     jsonb := COALESCE(p_subprodutos, '[]'::jsonb);
  v_prods    jsonb := COALESCE(p_produtos, '[]'::jsonb);
  v_fixos    int;
  v_grupo    jsonb;
  v_ordem    bigint;
  v_origem   text;
  v_grupo_id uuid;
BEGIN
  -- ── Recusas, todas antes de gravar ───────────────────────────────
  IF p_nome IS NULL OR p_nome !~ '\S' THEN
    RAISE EXCEPTION 'Informe o nome do combo.' USING ERRCODE = 'P0001';
  END IF;
  IF jsonb_typeof(v_subs) <> 'array' OR jsonb_typeof(v_prods) <> 'array'
     OR (p_grupos IS NOT NULL AND jsonb_typeof(p_grupos) <> 'array')
     OR (p_grupos IS NOT NULL AND EXISTS (
           SELECT 1 FROM jsonb_array_elements(p_grupos) AS g
            WHERE jsonb_typeof(g) <> 'object'
               OR jsonb_typeof(g -> 'minimo') IS DISTINCT FROM 'number'
               OR jsonb_typeof(g -> 'maximo') IS DISTINCT FROM 'number'
               OR jsonb_typeof(COALESCE(g -> 'itens', '[]'::jsonb)) <> 'array'
         )) THEN
    RAISE EXCEPTION 'A composição do combo veio em formato inválido.' USING ERRCODE = 'P0001';
  END IF;
  IF p_modo = 'substituir' AND p_item_principal_id IS NULL THEN
    RAISE EXCEPTION 'Para substituir um produto, escolha o produto principal.' USING ERRCODE = 'P0001';
  END IF;

  -- O que o combo tem: algo fixo, ou uma escolha que garanta que o cliente
  -- leva alguma coisa (mínimo 1 ou mais, com opção para escolher).
  v_fixos := (CASE WHEN p_item_principal_id IS NOT NULL THEN 1 ELSE 0 END)
             + jsonb_array_length(v_subs) + jsonb_array_length(v_prods);
  IF v_fixos = 0 THEN
    IF p_grupos IS NULL THEN
      RAISE EXCEPTION 'Para salvar combo só de escolhas, recarregue a página. Se esta frase voltar, espere uns minutos: a atualização do sistema ainda está chegando.' USING ERRCODE = 'P0001';
    END IF;
    IF jsonb_array_length(p_grupos) = 0 THEN
      RAISE EXCEPTION 'O combo está vazio. Escolha o produto principal, adicione outro produto ou subproduto, ou crie uma escolha para o cliente.' USING ERRCODE = 'P0001';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_grupos) AS g
       WHERE (g ->> 'minimo')::numeric >= 1
         AND CASE WHEN g ->> 'origem' = 'categoria'
                  THEN COALESCE(g ->> 'categoria', '') ~ '\S'
                  ELSE jsonb_array_length(COALESCE(g -> 'itens', '[]'::jsonb)) > 0
             END
    ) THEN
      RAISE EXCEPTION 'No combo só de escolhas, ao menos uma escolha precisa ter opções e mínimo 1 ou mais, para o cliente sempre levar alguma coisa.' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- (segundo ajuste da revisão) O preço próprio do item caía na constraint
  -- da tabela (23514), sem dizer qual campo estava errado. (Ajuste da revisão
  -- do segundo ajuste) Conferido antes do preço do combo, na ordem da tela:
  -- o item negativo puxa o total calculado da tela para zero ou menos, e a
  -- frase do preço do combo escondia o item errado.
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_subs || v_prods) AS e
    WHERE NULLIF(e->>'preco_customizado', '')::numeric < 0
  ) THEN
    RAISE EXCEPTION 'Confira os preços dos itens: nenhum pode ser negativo.' USING ERRCODE = 'P0001';
  END IF;
  -- Arredondado como a coluna guarda (numeric(12,2)): 0,004 viraria R$ 0,00.
  IF p_preco_total IS NULL OR p_preco_total = 'NaN'::numeric OR round(p_preco_total, 2) <= 0 THEN
    RAISE EXCEPTION 'Informe o preço do combo.' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_subs || v_prods) AS e
    WHERE COALESCE((e->>'quantidade')::int, 0) < 1
  ) THEN
    RAISE EXCEPTION 'Cada item do combo precisa de quantidade 1 ou mais.' USING ERRCODE = 'P0001';
  END IF;

  -- ── O combo e a composição (o texto da 20261123) ─────────────────
  IF p_combo_id IS NULL THEN
    INSERT INTO public.combos (nome, item_principal_id, modo, preco_total, ativo, updated_at)
    VALUES (btrim(p_nome), p_item_principal_id, p_modo, p_preco_total, true, now())
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.combos
       SET nome = btrim(p_nome),
           item_principal_id = p_item_principal_id,
           modo = p_modo,
           preco_total = p_preco_total,
           updated_at = now()
     WHERE id = p_combo_id
    RETURNING id INTO v_id;

    IF v_id IS NULL THEN
      RAISE EXCEPTION 'Este combo não existe mais, ou seu usuário não pode alterá-lo.' USING ERRCODE = 'P0002';
    END IF;

    DELETE FROM public.combo_subprodutos WHERE combo_id = v_id;
    DELETE FROM public.combo_produtos    WHERE combo_id = v_id;
  END IF;

  INSERT INTO public.combo_subprodutos (combo_id, subproduto_id, quantidade, preco_customizado)
  SELECT v_id,
         (e->>'subproduto_id')::uuid,
         (e->>'quantidade')::int,
         NULLIF(e->>'preco_customizado', '')::numeric
    FROM jsonb_array_elements(v_subs) AS e;

  INSERT INTO public.combo_produtos (combo_id, produto_id, quantidade, preco_customizado)
  SELECT v_id,
         (e->>'produto_id')::bigint,
         (e->>'quantidade')::int,
         NULLIF(e->>'preco_customizado', '')::numeric
    FROM jsonb_array_elements(v_prods) AS e;

  -- ── As escolhas, na mesma transação ──────────────────────────────
  -- Sem p_grupos (a aba de antes do deploy), as escolhas ficam como estão:
  -- quem chamou assim grava as escolhas depois, como sempre fez.
  IF p_grupos IS NOT NULL THEN
    DELETE FROM public.grupos_escolha WHERE combo_id = v_id;

    FOR v_grupo, v_ordem IN
      SELECT g, o - 1 FROM jsonb_array_elements(p_grupos) WITH ORDINALITY AS t(g, o)
    LOOP
      v_origem := CASE WHEN v_grupo ->> 'origem' = 'categoria' THEN 'categoria' ELSE 'lista' END;
      INSERT INTO public.grupos_escolha (combo_id, nome, minimo, maximo, origem, categoria, regra_preco, ordem)
      VALUES (v_id,
              COALESCE(NULLIF(btrim(v_grupo ->> 'nome'), ''), 'Escolha'),
              round((v_grupo ->> 'minimo')::numeric)::int,
              round((v_grupo ->> 'maximo')::numeric)::int,
              v_origem,
              CASE WHEN v_origem = 'categoria' THEN v_grupo ->> 'categoria' END,
              CASE WHEN v_grupo ->> 'regra_preco' IN ('soma', 'maior', 'media')
                   THEN v_grupo ->> 'regra_preco' ELSE 'soma' END,
              v_ordem)
      RETURNING id INTO v_grupo_id;

      IF v_origem = 'lista' THEN
        INSERT INTO public.grupo_escolha_itens (grupo_id, produto_id, preco_customizado, ativo, ordem)
        SELECT v_grupo_id,
               (i ->> 'produto_id')::bigint,
               NULLIF(i ->> 'preco_customizado', '')::numeric,
               COALESCE((i ->> 'ativo')::boolean, true),
               io - 1
          FROM jsonb_array_elements(COALESCE(v_grupo -> 'itens', '[]'::jsonb)) WITH ORDINALITY AS u(i, io);
      END IF;
    END LOOP;
  END IF;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.salvar_combo(uuid, text, bigint, text, numeric, jsonb, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salvar_combo(uuid, text, bigint, text, numeric, jsonb, jsonb, jsonb) TO authenticated;

COMMENT ON FUNCTION public.salvar_combo(uuid, text, bigint, text, numeric, jsonb, jsonb, jsonb) IS
  'Grava o combo, a composição e, quando p_grupos vem, as escolhas, numa transação só. Recusa o combo sem nada fixo e sem escolha que garanta alguma coisa. Roda com as permissões de quem chama. 20270413.';

-- ── O combo não fica vazio por fora da função (ajuste da revisão) ──
-- As policies deixam o gerente gravar direto nas cinco tabelas, e isso é de
-- propósito (o painel do delivery, os grupos do produto, a aba antiga). Sem
-- esta conferência, POST /combos sem nada, DELETE das escolhas, minimo 0 ou
-- item_principal_id nulo deixavam à venda um combo que não entrega nada, e a
-- aba aberta antes do deploy, ao gravar as escolhas numa segunda chamada,
-- apagava as que a tela nova tinha acabado de salvar no combo sem principal.
--
-- O gatilho é de restrição e adiado: confere no fim da transação, depois de
-- tudo o que ela gravou (salvar_combo apaga e regrava a composição e as
-- escolhas, e só o resultado final importa). Dispara só no que pode esvaziar
-- um combo: o combo novo ou que trocou de principal, e a linha que sai (ou
-- muda de combo) das outras quatro tabelas. Só olha a gravação direta
-- (pg_trigger_depth() = 0): a cascata de excluir o combo inteiro, ou de
-- excluir do cadastro o produto que era opção, continua livre.
CREATE OR REPLACE FUNCTION public.combo_nao_fica_vazio()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_combo  uuid;
  v_tenant uuid;
  v_fixo   boolean;
BEGIN
  IF TG_TABLE_NAME = 'combos' THEN
    v_combo := NEW.id;
  ELSIF TG_TABLE_NAME = 'grupo_escolha_itens' THEN
    SELECT ge.combo_id INTO v_combo FROM public.grupos_escolha ge WHERE ge.id = OLD.grupo_id;
  ELSE
    v_combo := OLD.combo_id;
  END IF;
  IF v_combo IS NULL THEN
    RETURN NULL;
  END IF;

  -- (segundo ajuste da revisão) Uma conferência por vez em cada loja. Sem
  -- trava, duas requisições ao mesmo tempo, cada uma tirando uma parte do
  -- combo, conferiam vendo a parte que a outra tirou e ainda não tinha
  -- gravado: as duas passavam e o combo ficava vazio. Com a trava, a segunda
  -- espera a primeira gravar, e as consultas abaixo (cada uma com a foto do
  -- banco de agora) já enxergam o que ela tirou. A trava é de transação e do
  -- estabelecimento, como as outras do sistema: a loja B não espera a loja A, e
  -- quem segura a trava não espera mais nada até gravar. A trava da linha do
  -- combo (FOR NO KEY UPDATE) também fechava a corrida, mas entrava em impasse
  -- com a salvar_combo e com a exclusão do combo, que já travam a linha e
  -- esperam a escolha que a outra requisição apagou (cenário 171, bloco 12).
  SELECT c.tenant_id INTO v_tenant FROM public.combos c WHERE c.id = v_combo;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('combo_nao_fica_vazio:' || v_tenant::text, 0));

  SELECT c.item_principal_id IS NOT NULL
         OR EXISTS (SELECT 1 FROM public.combo_produtos cp WHERE cp.combo_id = c.id)
         OR EXISTS (SELECT 1 FROM public.combo_subprodutos cs WHERE cs.combo_id = c.id)
    INTO v_fixo
    FROM public.combos c
   WHERE c.id = v_combo;
  IF NOT FOUND OR v_fixo THEN
    RETURN NULL;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.grupos_escolha ge WHERE ge.combo_id = v_combo) THEN
    RAISE EXCEPTION 'O combo está vazio. Escolha o produto principal, adicione outro produto ou subproduto, ou crie uma escolha para o cliente.' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.grupos_escolha ge
     WHERE ge.combo_id = v_combo
       AND ge.minimo >= 1
       AND CASE WHEN ge.origem = 'categoria'
                THEN COALESCE(ge.categoria, '') ~ '\S'
                ELSE EXISTS (SELECT 1 FROM public.grupo_escolha_itens gei WHERE gei.grupo_id = ge.id)
           END
  ) THEN
    RAISE EXCEPTION 'No combo só de escolhas, ao menos uma escolha precisa ter opções e mínimo 1 ou mais, para o cliente sempre levar alguma coisa.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.combo_nao_fica_vazio() FROM PUBLIC, anon;

COMMENT ON FUNCTION public.combo_nao_fica_vazio() IS
  'Gatilho de restrição adiado: no fim da transação, recusa o combo que ficou sem nada fixo e sem escolha que garanta alguma coisa por gravação direta nas tabelas. A mesma regra e as mesmas frases de salvar_combo. 20270413.';

-- (integração com a 20270331 da main) Trocar o gatilho (DROP TRIGGER) pede
-- a tabela só para si, e quem chega depois espera na fila atrás da
-- migration, inclusive o cliente que abre o cardápio online. As cinco são
-- pedidas de uma vez, antes de trocar o primeiro gatilho, na ordem da
-- 20270331 (combos primeiro, que é a ordem do pedido do site e do salvar
-- combo: ao contrário, um espera o outro para sempre e o banco derruba o
-- pedido do cliente).
-- O pedido não espera (NOWAIT): se uma consulta estiver usando alguma delas,
-- a tentativa desfaz o que pegou e a migration tenta de novo a cada 50 ms,
-- por até 3 segundos. Esperar com as primeiras já na mão, como na 20270331,
-- deixava o cliente que já tinha aberto grupos_escolha esperando combos atrás
-- da migration; com duas esperas seguidas, ele passava de 1 s esperando e o
-- banco o derrubava por impasse (revisão da integração, cenário 171, bloco
-- 14). Se o prazo acabar, nada mudou, e a mensagem diz para rodar de novo.
-- As tabelas ficam travadas até o fim da transação do SQL Editor, que é logo
-- depois dos gatilhos.
DO $travas$
DECLARE
  v_prazo timestamptz := clock_timestamp() + interval '3 seconds';
BEGIN
  LOOP
    BEGIN
      LOCK TABLE public.combos, public.combo_subprodutos, public.combo_produtos,
        public.grupos_escolha, public.grupo_escolha_itens IN ACCESS EXCLUSIVE MODE NOWAIT;
      EXIT;
    EXCEPTION WHEN lock_not_available THEN
      IF clock_timestamp() >= v_prazo THEN
        RAISE EXCEPTION 'As tabelas dos combos estão em uso agora. Nada mudou: rode a migration de novo em alguns instantes.'
          USING ERRCODE = 'lock_not_available';
      END IF;
      PERFORM pg_sleep(0.05);
    END;
  END LOOP;
END;
$travas$;

DROP TRIGGER IF EXISTS combo_nao_fica_vazio ON public.combos;
CREATE CONSTRAINT TRIGGER combo_nao_fica_vazio
  AFTER INSERT OR UPDATE OF item_principal_id ON public.combos
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (pg_trigger_depth() = 0)
  EXECUTE FUNCTION public.combo_nao_fica_vazio();

DROP TRIGGER IF EXISTS combo_nao_fica_vazio ON public.combo_produtos;
CREATE CONSTRAINT TRIGGER combo_nao_fica_vazio
  AFTER DELETE OR UPDATE OF combo_id ON public.combo_produtos
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (pg_trigger_depth() = 0)
  EXECUTE FUNCTION public.combo_nao_fica_vazio();

DROP TRIGGER IF EXISTS combo_nao_fica_vazio ON public.combo_subprodutos;
CREATE CONSTRAINT TRIGGER combo_nao_fica_vazio
  AFTER DELETE OR UPDATE OF combo_id ON public.combo_subprodutos
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (pg_trigger_depth() = 0)
  EXECUTE FUNCTION public.combo_nao_fica_vazio();

DROP TRIGGER IF EXISTS combo_nao_fica_vazio ON public.grupos_escolha;
CREATE CONSTRAINT TRIGGER combo_nao_fica_vazio
  AFTER DELETE OR UPDATE OF combo_id, minimo, origem, categoria ON public.grupos_escolha
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (pg_trigger_depth() = 0)
  EXECUTE FUNCTION public.combo_nao_fica_vazio();

DROP TRIGGER IF EXISTS combo_nao_fica_vazio ON public.grupo_escolha_itens;
CREATE CONSTRAINT TRIGGER combo_nao_fica_vazio
  AFTER DELETE OR UPDATE OF grupo_id ON public.grupo_escolha_itens
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (pg_trigger_depth() = 0)
  EXECUTE FUNCTION public.combo_nao_fica_vazio();

-- ── Os add-ons sem jargão (g29) ────────────────────────────────────
UPDATE public.addons
   SET descricao = 'Emite a nota fiscal do consumidor (NFC-e) automaticamente ao finalizar o pagamento. Já vem no pacote, sem custo extra.'
 WHERE codigo = 'nfe';
UPDATE public.addons
   SET descricao = 'Liga o PDV à maquininha de cartão, para o valor da venda ir direto para ela.'
 WHERE codigo = 'tef';

-- ── Conferência ───────────────────────────────────────────────────
-- Nada aqui escreve em tabela. Comentário fica de fora da busca no texto.
DO $conf$
DECLARE
  v_def text;
BEGIN
  IF to_regprocedure('public.salvar_combo(uuid, text, bigint, text, numeric, jsonb, jsonb)') IS NOT NULL THEN
    RAISE EXCEPTION 'salvar_combo ainda tem a assinatura de sete parâmetros.';
  END IF;
  IF to_regprocedure('public.salvar_combo(uuid, text, bigint, text, numeric, jsonb, jsonb, jsonb)') IS NULL THEN
    RAISE EXCEPTION 'salvar_combo ficou sem a assinatura com os grupos.';
  END IF;
  IF (SELECT prosecdef FROM pg_proc WHERE oid = 'public.salvar_combo(uuid, text, bigint, text, numeric, jsonb, jsonb, jsonb)'::regprocedure) THEN
    RAISE EXCEPTION 'salvar_combo passou a rodar como dono.';
  END IF;

  SELECT regexp_replace(pg_get_functiondef('public.salvar_combo(uuid, text, bigint, text, numeric, jsonb, jsonb, jsonb)'::regprocedure), '--.*', '', 'gn')
    INTO v_def;
  IF position('DELETE FROM public.grupos_escolha WHERE combo_id = v_id' in v_def) = 0
     OR position('INSERT INTO public.grupo_escolha_itens' in v_def) = 0
     OR position('IF p_grupos IS NULL THEN' in v_def) = 0 THEN
    RAISE EXCEPTION 'salvar_combo não grava as escolhas junto, ou não recusa o combo vazio da aba antiga.';
  END IF;

  IF has_function_privilege('anon', 'public.salvar_combo(uuid, text, bigint, text, numeric, jsonb, jsonb, jsonb)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.salvar_combo(uuid, text, bigint, text, numeric, jsonb, jsonb, jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'salvar_combo com a permissão errada: só quem entrou no sistema executa.';
  END IF;

  IF (SELECT count(*) FROM pg_trigger t JOIN pg_constraint k ON k.oid = t.tgconstraint
       WHERE t.tgname = 'combo_nao_fica_vazio' AND k.condeferrable AND k.condeferred
         AND t.tgfoid = 'public.combo_nao_fica_vazio()'::regprocedure
         AND t.tgrelid IN ('public.combos'::regclass, 'public.combo_produtos'::regclass, 'public.combo_subprodutos'::regclass,
                           'public.grupos_escolha'::regclass, 'public.grupo_escolha_itens'::regclass)) <> 5 THEN
    RAISE EXCEPTION 'O combo pode ficar vazio por fora de salvar_combo: falta o gatilho adiado em alguma das cinco tabelas.';
  END IF;
  IF (SELECT prosecdef FROM pg_proc WHERE oid = 'public.combo_nao_fica_vazio()'::regprocedure) THEN
    RAISE EXCEPTION 'combo_nao_fica_vazio passou a rodar como dono.';
  END IF;
  SELECT regexp_replace(pg_get_functiondef('public.combo_nao_fica_vazio()'::regprocedure), '--.*', '', 'gn')
    INTO v_def;
  IF position('PERFORM pg_advisory_xact_lock(hashtextextended(''combo_nao_fica_vazio:'' || v_tenant::text, 0));' in v_def) = 0 THEN
    RAISE EXCEPTION 'combo_nao_fica_vazio confere sem a trava do estabelecimento: duas gravações ao mesmo tempo esvaziam o combo.';
  END IF;
  -- (ajuste da revisão do segundo ajuste) O gatilho roda com as permissões de
  -- quem grava: sem poder tomar a trava, a migration aplicaria e toda gravação
  -- de combo cairia no COMMIT (42501). Aqui ela para antes, e o SQL Editor,
  -- que roda o script numa transação só, desfaz o resto.
  IF NOT has_function_privilege('authenticated', 'pg_catalog.pg_advisory_xact_lock(bigint)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'pg_catalog.hashtextextended(text, bigint)', 'EXECUTE') THEN
    RAISE EXCEPTION 'combo_nao_fica_vazio: quem grava o combo (authenticated) não pode tomar a trava do estabelecimento (pg_advisory_xact_lock ou hashtextextended), e toda gravação de combo seria recusada.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.addons WHERE descricao ~* 'decis[aã]o|add-?on pago') THEN
    RAISE EXCEPTION 'Ainda há add-on com a descrição de antes.';
  END IF;
END
$conf$;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270413_combo_so_de_escolhas');
