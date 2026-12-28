-- ══════════════════════════════════════════════════════════════════
-- 20270314 · O super-admin desligado perde na hora o acesso ao Console da Kora.
-- Rodada 260 (TD071).
--
-- O DEFEITO
-- is_super_admin() (20260730) olha só o cargo 'plataforma' que está no token. O
-- token vale por até uma hora depois do login ou da última renovação, e desligar
-- ou rebaixar alguém não o invalida. Nesse intervalo, quem deixou de ser da
-- equipe da Kora ainda exportava todos os dados de um restaurante, apagava um
-- estabelecimento, mudava plano, mensalidade e isenção, e lia a lista inteira:
-- todas as funções do Console e o ramo de leitura das tabelas da plataforma
-- usam essa função como guarda.
--
-- O CONSERTO
-- is_super_admin() passa a exigir as duas coisas: o cargo no token E o cadastro
-- ativo de plataforma ligado ao login (users.auth_id), conferido na hora de cada
-- chamada. A guarda de cada função e as regras das tabelas não mudam uma linha.
--
-- POR QUE DUAS FUNÇÕES, E NÃO UMA
-- is_super_admin() está em regras de acesso de 15 tabelas, e regra roda por
-- linha. Do jeito que ela é escrita (uma expressão só, sem SECURITY DEFINER e sem
-- SET), o banco copia o texto dela para dentro da consulta, e para quem não é da
-- plataforma a conta para na comparação do cargo. Com SECURITY DEFINER viraria
-- uma chamada de função por linha para TODO funcionário de estabelecimento.
-- Então ela continua simples, e só quem tem o cargo no token chega à
-- super_admin_ativo_no_cadastro(), que é quem lê o cadastro. Medido em
-- specs/super-admin-ativo-no-cadastro.md, seção 4.
-- Não troque STABLE por VOLATILE em nenhuma das duas: o banco deixaria de copiar
-- o texto (cenário 144, bloco 7).
--
-- O CADASTRO PAGO PELO SITE
-- criar_estabelecimento_do_cadastro (20261224) roda com a chave do servidor
-- (service_role) e põe o cargo 'plataforma' no token só enquanto chama a
-- provisionar_tenant. Não tem pessoa nem cadastro. Por isso o servidor com o
-- cargo passa. Não é porta nova: o papel service_role vem assinado no token, só a
-- chave do servidor o tem, e com ela já se faz tudo. Sem o cargo no token, a
-- service_role continua não sendo super-admin, como hoje.
--
-- O QUE CONTINUA IGUAL
-- - O super-admin ativo faz tudo o que fazia. O gancho do token
--   (custom_access_token_hook, 20270118) copia o cargo do mesmo cadastro ativo.
-- - Estabelecimentos, visitante do cardápio e cadastro pelo site.
-- - is_super_admin() nunca devolve NULL.
-- Provado no cenário de banco 144.
--
-- ELA SE RECUSA A APLICAR se existir super-admin e nenhum continuasse valendo:
-- trancaria a Kora inteira para fora do Console. Rode antes a consulta só de
-- leitura de specs/super-admin-ativo-no-cadastro.md, seção 8.
--
-- PODE SER APLICADA SOZINHA, antes ou depois do app desta rodada. O melhor é com o
-- app já no ar: é ele que diz "Seu acesso ao Console foi desligado" em vez de
-- mostrar a lista vazia.
--
-- PARA VOLTAR ATRÁS: recriar is_super_admin() como na 20260730 (o texto está na
-- seção 8 do spec). A função nova pode ficar.
--
-- Idempotente: CREATE OR REPLACE. RODAR MANUALMENTE no SQL Editor, o arquivo
-- inteiro de uma vez.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. Não trancar a Kora para fora ───────────────────────────────
-- Num banco novo, sem super-admin nenhum, passa: não há quem trancar.
DO $$
BEGIN
  IF NOT EXISTS (
       SELECT 1
         FROM public.users u
         JOIN auth.users a ON a.id = u.auth_id
        WHERE u.role = 'plataforma' AND u.active IS TRUE)
     AND (EXISTS (SELECT 1 FROM public.users WHERE role = 'plataforma')
          OR EXISTS (SELECT 1 FROM auth.users WHERE raw_app_meta_data ->> 'gastro_role' = 'plataforma')) THEN
    RAISE EXCEPTION 'Nada foi mudado: existe super-admin, mas nenhum com o cadastro ativo e ligado a uma conta de acesso, e esta migration trancaria todo mundo para fora do Console.'
      USING HINT = 'Rode a consulta da seção 8 de specs/super-admin-ativo-no-cadastro.md, acerte o cadastro do super-admin (active = true e auth_id igual ao id dele em auth.users) e aplique de novo.';
  END IF;
END $$;

-- ── 2. Quem chama, pelo cadastro ──────────────────────────────────
-- SECURITY DEFINER: as regras de users chamam is_super_admin(), e com a RLS de
-- quem chama a leitura daqui dependeria de si mesma. Só responde sobre quem
-- chama, sem receber nada.
CREATE OR REPLACE FUNCTION public.super_admin_ativo_no_cadastro()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.users u
     WHERE u.auth_id = auth.uid()
       AND u.active IS TRUE
       AND u.role = 'plataforma'
  );
$$;

COMMENT ON FUNCTION public.super_admin_ativo_no_cadastro() IS
  'Se quem chama é, agora, super-admin da plataforma com cadastro ativo, e não só no token (20270314). Parte de is_super_admin(), que é a guarda a usar.';

-- O visitante (anon) também precisa executar: as regras de tenants e de outras
-- tabelas são avaliadas com a permissão de quem consulta, e o banco confere a
-- permissão no começo da consulta, mesmo que a conta nunca chegue aqui. Para
-- quem não é da plataforma a resposta é sempre "não".
REVOKE ALL ON FUNCTION public.super_admin_ativo_no_cadastro() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.super_admin_ativo_no_cadastro() TO anon, authenticated, service_role;

-- ── 3. A guarda ───────────────────────────────────────────────────
-- Cada parte tem COALESCE ou EXISTS: nunca NULL (20260730). As permissões dela
-- não mudam.
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE((auth.jwt() -> 'app_metadata' ->> 'gastro_role') = 'plataforma', false)
     AND (COALESCE(auth.role() = 'service_role', false) OR public.super_admin_ativo_no_cadastro());
$$;

COMMENT ON FUNCTION public.is_super_admin() IS
  'Super-admin da plataforma: cargo plataforma no token e cadastro ativo em users (20270314). O servidor (service_role) com o cargo passa: é o cadastro pago pelo site. Nunca NULL; guarda de função é IS NOT TRUE.';

SELECT public.vigia_aceitar('20270314_super_admin_ativo_no_cadastro');
