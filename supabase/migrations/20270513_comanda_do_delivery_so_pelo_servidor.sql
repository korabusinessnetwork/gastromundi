-- ══════════════════════════════════════════════════════════════════
-- 20270513 · A comanda do delivery só pelo servidor, e o login delivery
--            reservado (rodada 335, TD092). Decisão do dono (2026-12-26):
--            travar no banco e reservar o login.
--
-- O DEFEITO
-- O app trata uma comanda de `pending` como o espelho de um pedido do cardápio
-- online quando ela tem as três marcas juntas: created_by = 'delivery', nenhum
-- garçom e o id começando por dlv_ (ehComandaDeDelivery, em
-- src/features/delivery/dados/deliveryPedidos.js). O espelho não aparece no
-- salão nem no Fechar Caixa: ele é cobrado pelo pedido do delivery. Só as
-- funções do servidor gravam assim (delivery_lancar_comanda, chamada pela
-- criar_pedido_delivery e pela comecar_pedido_agendado). Mas o banco não
-- conferia nenhuma das três marcas:
--   pela API, qualquer login do estabelecimento gravava uma comanda nova com as
--     três (a cozinha prepara, e ela some do salão e do Fechar Caixa, sem pedido
--     do delivery por trás para cobrar);
--   punha garçom num espelho, ou trocava o autor dele (ele aparece no salão
--     para cobrar, e é cobrado duas vezes: na mesa e no pedido);
--   trocava o id de uma comanda do salão para dlv_ (ela some do salão);
--   acrescentava item a um espelho que já existe, pela gravação direta ou pela
--     gravar_itens_comanda (a cozinha prepara, e ninguém cobra: o pedido do
--     delivery é cobrado pelo valor dele; achado B-1 da revisão de segurança),
--     ou mexia no uid das linhas dele sem acrescentar nada (trocar, tirar, dar
--     uid a uma parte): a cozinha lia como item novo e preparava de novo
--     (segundo ajuste da revisão).
-- E o login delivery era livre: um funcionário nascia com ele, ou trocava para
-- ele pela API, e as comandas que ele abre levam created_by = 'delivery'.
-- Provado no cenário de banco 203, blocos 1 e 8.
--
-- A CORREÇÃO, e só ela
-- 1. comanda_do_delivery_so_pelo_servidor, gatilho em pending antes de gravar.
--    Para quem grava pelo app (current_user authenticated ou anon), recusa:
--      no INSERT, o id que começa por dlv_ (vale também para o "gravar ou
--        ignorar" da fila sem internet e para o "gravar ou trocar" da API: o
--        gatilho roda antes da conferência do conflito);
--      no UPDATE de uma comanda dlv_, trocar o id, o garçom ou o autor (pôr
--        garçom, tirar, trocar por outro ou por texto vazio; regravar o mesmo
--        valor passa);
--      no UPDATE de uma comanda dlv_, acrescentar item (ajuste da revisão,
--        B-1), em duas conferências. Pelo conteúdo: cada linha da lista nova
--        tem de estar na que estava, com a mesma quantidade ou menos, comparada
--        sem o uid, que o app dá à linha que não tem ao regravar a lista
--        (garantirUidItens), e em jsonb, que compara número pelo valor (o
--        25.90 que o servidor grava é o 25.9 que o app devolve). Como a
--        cozinha lê (segundo ajuste): nenhum item da cozinha ganha quantidade,
--        com o item conhecido pelo uid, e a linha sem uid pela posição, que
--        passa para a linha nova do mesmo conteúdo, na mesma leitura de
--        cozinha_itens_da_comanda e cozinha_conferir_rodadas (20270311).
--        Recusa a linha nova, a cópia de uma linha, a quantidade a mais, a
--        linha trocada por outra, e o que a cozinha leria como item novo:
--        trocar ou tirar o uid de uma linha, dividir a linha, trocar a
--        quantidade entre duas linhas iguais. Vale também dentro da
--        gravar_itens_comanda, que grava como quem chama. Nenhum caminho do
--        app mexe nos itens de um espelho de propósito: o salão, o caixa, o
--        Fechar Caixa e a transferência só listam as comandas do salão
--        (comandasDoSalao), o painel do delivery não grava em pending, a
--        cozinha só avança a situação e o cancelamento é das funções do
--        banco. Por engano, o pedido do Palm e o lançamento com o nome exato
--        de um espelho ainda o acham pelo nome (resíduo do spec): agora o
--        banco recusa;
--      no UPDATE de uma comanda do salão, dar a ela o id dlv_.
--    O que fica igual: o banco grava a comanda do salão com created_by =
--    'delivery', com e sem garçom (o autor sozinho não é recusado; o QR na
--    mesa, na lista do cliente, comandas_da_mesa, e no lançamento do pedido
--    feito por ele, comandasParaOPedido no app, e o pedir a conta, de outras
--    rodadas, ainda tratam essa comanda como do delivery pelo autor, resíduo
--    do spec); a cozinha, o caixa e a gestão mexendo no espelho pelas colunas
--    de sempre (status, observação, status da cozinha, total); tirar
--    quantidade ou item do espelho pela API, que nenhuma tela faz; apagar o
--    espelho.
-- 2. login_delivery_reservado, gatilho em users antes de gravar o login. Para
--    quem grava pelo app, recusa criar ou trocar o login para delivery, sem
--    diferença de maiúscula e sem contar espaço nenhum. A mesma regra está na
--    função manage-user (supabase/functions/_shared/loginReservado.ts) e na
--    tela de usuários (src/features/sessao/regras/loginDoFuncionario.js), com a
--    mesma frase. Recusa com check_violation (23514) e não com 42501: na tela,
--    42501 é lido como "perdeu a permissão" e faz a sessão reler o cadastro.
--
-- POR QUE current_user, E NÃO O TOKEN
-- Dentro da delivery_lancar_comanda (SECURITY DEFINER), current_user é o dono
-- da função, e o token continua dizendo authenticated: o caixa começa o
-- agendado pelo token dele e a comanda nasce lá dentro. É o mesmo recorte da
-- comanda_cancelamento_so_pela_funcao (20270209). O servidor (service_role:
-- as funções de borda, o Console) e o dono do banco gravam direto.
--
-- O QUE JÁ ESTÁ GRAVADO
-- Nada é conferido nem mudado nas linhas que já existem, e a migration não
-- falha por causa delas. Quem já tem o login delivery continua entrando (o
-- gancho do token lê o cadastro pelo login do Supabase Auth, não pelo nome de
-- usuário), é editado (nome, cargo, ativo, senha) e pode trocar para outro
-- login, mas não volta para delivery. Um espelho que já tenha garçom continua
-- como está; só o servidor tira o garçom dele. A migration avisa, só com a
-- contagem, quantos de cada há; a consulta de leitura para o dono está no spec
-- (specs/comanda-do-delivery-so-pelo-servidor.md, seção 7).
--
-- O QUE FICA DE FORA
-- O servidor (service_role) grava direto, sem estes gatilhos. O primeiro
-- administrador de um estabelecimento novo, criado pelo Console e pelo
-- cadastro pelo site com service_role, não nasce com o login delivery pela
-- regra das próprias funções (_shared/loginReservado.ts, ajuste da revisão).
--
-- QUEM CHAMA: ninguém. São funções de gatilho, sem EXECUTE para o app.
--
-- ORDEM: esta migration ANTES da função manage-user desta rodada. A tela de
-- usuários de antes grava o cadastro em users e só depois chama a função: com a
-- função nova e sem esta migration, o administrador com uma aba aberta de antes
-- que digita delivery grava o cadastro com esse login, e a função recusa a
-- conta de acesso só depois. Com esta migration antes, o banco recusa o
-- cadastro. Com o app, em qualquer ordem: o app de antes nunca grava comanda
-- com id dlv_, nunca manda garçom nem autor ao atualizar uma comanda, nunca
-- mexe nos itens de um espelho de propósito, e o login não muda depois de
-- criado (rodada 297).
--
-- PARA VOLTAR ATRÁS: DROP TRIGGER pending_delivery_so_pelo_servidor ON
-- public.pending; DROP TRIGGER users_login_delivery_reservado ON public.users;
-- e DROP FUNCTION das duas funções.
--
-- Idempotente: as funções são trocadas no lugar e os gatilhos recriados no
-- mesmo comando (CREATE OR REPLACE TRIGGER), sem instante nenhum sem a trava.
-- RODAR MANUALMENTE no SQL Editor do Supabase.
-- ══════════════════════════════════════════════════════════════════

-- Criar o gatilho pede um bloqueio forte e curto em pending e users. Com uma
-- consulta longa aberta, a migration falha em 5 segundos e pode ser repetida,
-- em vez de deixar o salão na fila atrás dela.
SET lock_timeout = '5s';

-- ── 1. A comanda do delivery ──────────────────────────────────────
CREATE OR REPLACE FUNCTION public.comanda_do_delivery_so_pelo_servidor()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF left(NEW.id, 4) = 'dlv_' THEN
      RAISE EXCEPTION 'A comanda do delivery só nasce do pedido feito no cardápio online.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;

  IF left(OLD.id, 4) = 'dlv_' THEN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'A comanda do delivery não troca de identificação.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.garcom IS DISTINCT FROM OLD.garcom OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
      RAISE EXCEPTION 'A comanda do delivery não ganha garçom nem troca de autor: ela é do pedido feito no cardápio online.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    -- O espelho não ganha item (ajuste da revisão, B-1), em duas conferências.
    -- 1. Pelo conteúdo: cada linha da lista nova tem de estar na que estava,
    --    com a mesma quantidade ou menos. A linha é comparada sem o uid (o app
    --    dá uid à linha que não tem ao regravar a lista) e, quando a quantidade
    --    é um número, sem ela, para somar as quantidades da mesma linha; a
    --    quantidade que não é número entra na comparação e a linha conta uma
    --    vez. A comparação é em jsonb, que compara número pelo valor: o preço
    --    que o servidor grava 25.90 e o app devolve 25.9 é o mesmo (segundo
    --    ajuste).
    IF NEW.items IS DISTINCT FROM OLD.items AND EXISTS (
      SELECT 1
        FROM (SELECT t.depois,
                     CASE WHEN jsonb_typeof(t.e) <> 'object' THEN t.e
                          WHEN q.n IS NULL THEN t.e - 'uid'
                          ELSE t.e - 'uid' - 'qty' END AS linha,
                     coalesce(q.n, 1) AS qtd
                FROM (SELECT true AS depois, d.e
                        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(NEW.items) = 'array' THEN NEW.items ELSE '[]'::jsonb END) AS d(e)
                      UNION ALL
                      SELECT false, a.e
                        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(OLD.items) = 'array' THEN OLD.items ELSE '[]'::jsonb END) AS a(e)) AS t,
                     LATERAL (SELECT CASE WHEN jsonb_typeof(t.e) <> 'object' THEN NULL
                                          WHEN coalesce(jsonb_typeof(t.e -> 'qty'), 'null') = 'null' THEN 1
                                          WHEN t.e ->> 'qty' ~ '^[0-9]{1,9}(\.[0-9]{1,6})?$' THEN (t.e ->> 'qty')::numeric
                                     END AS n) AS q) AS x
       GROUP BY x.linha
      HAVING coalesce(sum(x.qtd) FILTER (WHERE NOT x.depois), -1) < sum(x.qtd) FILTER (WHERE x.depois)
    ) THEN
      RAISE EXCEPTION 'A comanda do delivery não ganha item: ela leva só o que o cliente pediu no cardápio online.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    -- 2. Como a cozinha lê (segundo ajuste): nenhum item da cozinha ganha
    --    quantidade. A cozinha conhece o item pelo uid, e a linha sem uid pela
    --    posição, "#n", que passa para a linha nova do mesmo conteúdo (sem uid,
    --    quantidade e produzivel) quando o app dá uid a ela ou a lista anda
    --    (cozinha_itens_da_comanda e a troca de cozinha_conferir_rodadas,
    --    20270311, aqui na mesma leitura, linha a linha; o cancelado é o de
    --    item_da_comanda_cancelado, 20270209). O que ganha quantidade nessa
    --    leitura vira rodada nova em Aguardando: trocar o uid, tirar o uid,
    --    dividir a linha ou trocar a quantidade entre duas linhas iguais não
    --    acrescentam nada ao conteúdo, mas a cozinha prepara de novo. A conta
    --    fica dentro do gatilho porque as duas funções da cozinha são fechadas
    --    para quem grava pelo app.
    IF NEW.items IS DISTINCT FROM OLD.items AND EXISTS (
      WITH itens AS (
        SELECT y.depois, y.ord, y.chave, y.corpo, y.qtd
          FROM (SELECT l.depois, (l.o - 1)::integer AS ord,
                       COALESCE(NULLIF(l.e ->> 'uid', ''), '#' || (l.o - 1)) AS chave,
                       l.e - 'uid' - 'qty' - 'produzivel' AS corpo,
                       CASE WHEN l.e ->> 'qty' ~ '^[0-9]{1,9}(\.[0-9]+)?$'
                            THEN trim_scale(round(substring(l.e ->> 'qty' FROM '^[0-9]+(?:\.[0-9]{1,6})?')::numeric, 3))
                            ELSE 1 END AS qtd
                  FROM (SELECT true AS depois, d.e, d.o
                          FROM jsonb_array_elements(CASE WHEN jsonb_typeof(NEW.items) = 'array' THEN NEW.items ELSE '[]'::jsonb END) WITH ORDINALITY AS d(e, o)
                        UNION ALL
                        SELECT false, a.e, a.o
                          FROM jsonb_array_elements(CASE WHEN jsonb_typeof(OLD.items) = 'array' THEN OLD.items ELSE '[]'::jsonb END) WITH ORDINALITY AS a(e, o)) AS l
                 WHERE jsonb_typeof(l.e) = 'object'
                   AND COALESCE(l.e -> 'cancelado', 'null'::jsonb) IN ('false'::jsonb, '0'::jsonb, '""'::jsonb, 'null'::jsonb)) AS y
         WHERE y.qtd > 0
      ), troca AS (
        SELECT a.chave AS de, d.chave AS para
          FROM (SELECT i.chave, i.corpo, row_number() OVER (PARTITION BY i.corpo ORDER BY i.ord) AS vez
                  FROM itens i
                 WHERE NOT i.depois AND i.chave LIKE '#%') AS a
          JOIN (SELECT i.chave, i.corpo, row_number() OVER (PARTITION BY i.corpo ORDER BY i.ord) AS vez
                  FROM itens i
                 WHERE i.depois
                   AND (i.chave LIKE '#%' OR i.chave NOT IN (SELECT o.chave FROM itens o WHERE NOT o.depois))) AS d
            ON d.corpo = a.corpo AND d.vez = a.vez
      )
      SELECT 1
        FROM (SELECT CASE WHEN i.depois OR i.chave NOT LIKE '#%' THEN i.chave ELSE t.para END AS chave, i.depois, i.qtd
                FROM itens i
                LEFT JOIN troca t ON NOT i.depois AND t.de = i.chave) AS k
       GROUP BY k.chave
      HAVING coalesce(sum(k.qtd) FILTER (WHERE NOT k.depois), 0) < sum(k.qtd) FILTER (WHERE k.depois)
    ) THEN
      RAISE EXCEPTION 'A comanda do delivery não ganha item: ela leva só o que o cliente pediu no cardápio online.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  ELSIF left(NEW.id, 4) = 'dlv_' THEN
    RAISE EXCEPTION 'A comanda do delivery só nasce do pedido feito no cardápio online.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.comanda_do_delivery_so_pelo_servidor() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER pending_delivery_so_pelo_servidor
  BEFORE INSERT OR UPDATE ON public.pending
  FOR EACH ROW EXECUTE FUNCTION public.comanda_do_delivery_so_pelo_servidor();

-- ── 2. O login delivery ───────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.login_delivery_reservado()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF lower(regexp_replace(NEW.username, '[[:space:]]', '', 'g')) = 'delivery'
     AND (TG_OP = 'INSERT' OR NEW.username IS DISTINCT FROM OLD.username) THEN
    RAISE EXCEPTION 'O usuário delivery é reservado para os pedidos do delivery. Escolha outro nome de usuário.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.login_delivery_reservado() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER users_login_delivery_reservado
  BEFORE INSERT OR UPDATE OF username ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.login_delivery_reservado();

RESET lock_timeout;

-- ── 3. O que já está gravado: só a contagem, sem nome nem loja ────
DO $$
DECLARE
  v_logins   integer;
  v_espelhos integer;
BEGIN
  SELECT count(*) INTO v_logins
    FROM public.users
   WHERE lower(regexp_replace(username, '[[:space:]]', '', 'g')) = 'delivery';
  SELECT count(*) INTO v_espelhos
    FROM public.pending
   WHERE left(id, 4) = 'dlv_' AND (garcom IS NOT NULL OR created_by IS DISTINCT FROM 'delivery');
  RAISE NOTICE 'Cadastros com o login delivery, que continuam entrando: %. Comandas do delivery com garçom ou outro autor, que ficam como estão: %.',
    v_logins, v_espelhos;
END $$;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270513_comanda_do_delivery_so_pelo_servidor');
