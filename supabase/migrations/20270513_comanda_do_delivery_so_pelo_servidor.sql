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
--   trocava o id de uma comanda do salão para dlv_ (ela some do salão).
-- E o login delivery era livre: um funcionário nascia com ele, ou trocava para
-- ele pela API, e as comandas que ele abre levam created_by = 'delivery'.
-- Provado no cenário de banco 203, bloco 1.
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
--      no UPDATE de uma comanda do salão, dar a ela o id dlv_.
--    O que fica igual: a comanda do salão com created_by = 'delivery' (quem já
--    tem esse login abre comanda normal, com e sem garçom); a cozinha, o caixa
--    e a gestão mexendo no espelho pelas colunas de sempre (itens, total,
--    status, observação, status da cozinha); apagar o espelho.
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
-- O servidor ainda grava o login delivery: o primeiro administrador de um
-- estabelecimento novo nasce pelo Console e pelo cadastro pelo site, com
-- service_role (resíduo 1 do spec).
--
-- QUEM CHAMA: ninguém. São funções de gatilho, sem EXECUTE para o app.
--
-- ORDEM: em qualquer ordem com o app e a função manage-user desta rodada. O app
-- de antes nunca grava comanda com id dlv_, nunca manda garçom nem autor ao
-- atualizar uma comanda, e o login não muda depois de criado (rodada 297).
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
