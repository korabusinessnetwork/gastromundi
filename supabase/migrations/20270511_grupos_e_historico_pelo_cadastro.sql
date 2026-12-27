-- ══════════════════════════════════════════════════════════════════
-- 20270511 · O tipo da categoria só com a gestão ativa no cadastro, e o
--            Histórico de ações com o nome e o cargo do login
--            (rodada 332, specs/grupos-e-historico-com-o-cadastro.md;
--            TD091, o que faltava, e TD095)
--
-- O DEFEITO 1 (TD091)
-- categoria_grupo (o tipo de cada categoria no Radar de oportunidades:
-- comida, bebida, sobremesa) e grupos_categoria (a lista dos tipos que a tela
-- oferece) só têm a regra de escrita da 20260732, que olha o cargo do token. O
-- token vale por até uma hora depois de a pessoa ser desligada ou rebaixada, e
-- nesse tempo o gerente que virou caixa, ou foi desligado, continuava mudando o
-- tipo das categorias, e pela API criava, renomeava e apagava tipos. A
-- 20270331 pôs as travas *_so_gestao_ativa no resto do cardápio, e a 20270502
-- em config_delivery; estas duas ficaram de fora.
--
-- O DEFEITO 2 (TD095)
-- O Histórico de ações mostra payload.name e payload.role, que o aparelho
-- manda junto com a ação. O autor (operator_id) já vem do login desde a
-- 20270113, mas o nome e o cargo não: qualquer login do estabelecimento, até o
-- caixa, gravava pela API uma linha com o nome "Dona" e o cargo "admin", e a
-- aba mostrava isso.
--
-- O CONSERTO
-- 1. (seção 1) O gatilho operator_logs_autor_do_login passa a escrever também
--    o nome e o cargo, lidos de users pelo login de quem grava, no
--    estabelecimento da linha. O que veio no payload nesses dois campos é
--    ignorado. E ele marca a linha com payload.autor_conferido: true quando
--    achou o cadastro, false quando não achou (aí o nome e o cargo que vieram
--    saem, e o autor fica o que veio, como na 20270113). A aba confia só na
--    marca true. O resto do payload (a frase, os valores) continua o que veio;
--    o que não for objeto vai inteiro dentro de "dados".
--    Antes de trocar o gatilho, a marca é tirada de toda linha que já a tenha:
--    nenhuma gravação legítima a mandou até aqui (nem o app, nem o gatilho
--    antigo), então só pode ser de quem tentou passar uma linha falsa por
--    conferida, entre o app novo no ar e esta migration. Isso só acontece na
--    primeira vez: aplicada de novo, a função já marca, e as marcas que ela
--    gravou ficam. Nenhum outro campo de linha antiga muda. Só o payload que é
--    objeto tem a marca (ajuste da revisão, S-1): qualquer login de qualquer
--    loja grava hoje o payload "autor_conferido" (texto) ou uma lista com esse
--    texto, que respondem ao "?" como se tivessem a marca; tirar a marca do
--    texto pararia esta migration ("cannot delete from scalar"), e da lista
--    apagaria um item de uma linha antiga. A aba só lê a marca em objeto.
-- 2. (seção 2) Três regras RESTRICTIVE (criar, mudar e excluir) em
--    categoria_grupo e em grupos_categoria, com o mesmo nome e a mesma guarda
--    das *_so_gestao_ativa da 20270331: gestao_ativa_no_cadastro() ou o
--    super-admin. Por cima das que já existem; nenhuma muda, e ninguém passa a
--    poder mais do que podia.
--
-- O QUE CONTINUA IGUAL
-- - A leitura das duas tabelas, para todo cargo: o PDV e o Painel do garçom
--   leem o tipo para o Radar. O cardápio público não lê nenhuma das duas.
-- - O registro nunca é recusado pelo gatilho: o caixa, o garçom e a cozinha
--   gravam como sempre, e só o nome, o cargo e o autor podem sair diferentes
--   do que o aparelho mandou.
-- - O servidor (service_role) grava o que mandar, nas três tabelas.
-- - O provisionamento (provisionar_tenant) e a exclusão em cascata do tipo
--   rodam como dono do banco e não passam pelas regras.
-- - Linha antiga do histórico não é reescrita: o nome e o cargo que ela tem
--   ficam, e a aba diz que não foram conferidos.
--
-- ORDEM DE PUBLICAÇÃO: a recomendada é esta migration antes do app; a outra
-- não piora o que existe hoje. O app antigo com o banco novo mostra o nome que
-- o banco escreveu. O app novo com o banco antigo mostra toda linha como não
-- conferida (com o cadastro pelo login, ou o nome do aparelho); só a linha que
-- alguém gravar com a marca forjada nesse intervalo aparece como conferida, como
-- toda linha aparece hoje, e a marca dela sai quando esta migration entra. Ver
-- o spec, seção 7.
--
-- PARA VOLTAR ATRÁS (spec, seção 7, "A volta do gatilho e das regras"): NÃO
-- reaplicar a função da 20270113 como está. Com ela, o aparelho volta a mandar
-- payload.autor_conferido e o banco grava, e o app novo (ou uma aba aberta
-- dele) mostra essa linha como confirmada. A volta segura é a função da
-- 20270113 com o passo que descarta a marca vinda do aparelho; com ela, o app
-- novo e o antigo ficam no ar sem forja, e esta migration aplica de novo
-- depois. O texto exato está no spec, e o cenário 201 roda esse texto.
--
-- Precisa da 20260743, da 20270113 e da 20270313, já aplicadas: a gestão ativa
-- é a função desta última. Idempotente. Rodar como um arquivo só no SQL
-- Editor, que é uma transação só: as travas pedidas valem até o fim.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. O nome e o cargo do histórico vêm do cadastro ──────────────
-- Gravar no histórico pede a tabela sem novas gravações até o fim (a leitura
-- continua). A espera é de no máximo meio segundo: se vier "canceling statement
-- due to lock timeout", nada mudou, e é só rodar de novo. Quem grava no
-- histórico nesse tempo espera junto, e o registro não trava a operação: o app
-- grava sem esperar a resposta.
DO $marca$
DECLARE
  v_espera text := current_setting('lock_timeout');
BEGIN
  PERFORM set_config('lock_timeout', '500ms', true);
  LOCK TABLE public.operator_logs IN SHARE ROW EXCLUSIVE MODE;
  PERFORM set_config('lock_timeout', v_espera, true);

  -- Só na primeira vez: o gatilho de antes nunca escreveu a marca.
  -- Só no objeto: o texto e a lista com "autor_conferido" não são a marca.
  IF position('autor_conferido' IN pg_get_functiondef('public.operator_logs_autor_do_login()'::regprocedure)) = 0 THEN
    UPDATE public.operator_logs
       SET payload = payload - 'autor_conferido'
     WHERE jsonb_typeof(payload) = 'object' AND payload ? 'autor_conferido';
  END IF;
END
$marca$;

CREATE OR REPLACE FUNCTION public.operator_logs_autor_do_login()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_login   text;
  v_nome    text;
  v_cargo   text;
  v_payload jsonb;
BEGIN
  IF coalesce(auth.role(), '') <> 'authenticated' THEN
    RETURN NEW;
  END IF;
  -- O cadastro do login no estabelecimento da linha (a regra de isolamento
  -- recusa a linha de outro). Desligado também: quem fez foi ele.
  SELECT u.username, u.name, u.role INTO v_login, v_nome, v_cargo
    FROM public.users u
   WHERE u.auth_id = auth.uid()
     AND u.tenant_id = NEW.tenant_id
   LIMIT 1;

  IF NEW.payload IS NULL OR jsonb_typeof(NEW.payload) = 'null' THEN
    v_payload := '{}'::jsonb;
  ELSIF jsonb_typeof(NEW.payload) = 'object' THEN
    v_payload := NEW.payload;
  ELSE
    v_payload := jsonb_build_object('dados', NEW.payload);
  END IF;
  -- O que o aparelho mandou nestes três nunca vale.
  v_payload := v_payload - 'name' - 'role' - 'autor_conferido';

  IF v_login IS NOT NULL THEN
    NEW.operator_id := v_login;
    NEW.payload := v_payload || jsonb_build_object('name', v_nome, 'role', v_cargo, 'autor_conferido', true);
  ELSE
    NEW.payload := v_payload || jsonb_build_object('autor_conferido', false);
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.operator_logs_autor_do_login() FROM PUBLIC, anon;

CREATE OR REPLACE TRIGGER operator_logs_autor_do_login
  BEFORE INSERT ON public.operator_logs
  FOR EACH ROW EXECUTE FUNCTION public.operator_logs_autor_do_login();

-- ── 2. O tipo da categoria e a lista dos tipos: só a gestão ativa ─
-- Criar regra pede a tabela só para si, e a espera é de no máximo meio segundo
-- por ela: quem abre o PDV espera junto. Se vier "canceling statement due to
-- lock timeout", é só rodar de novo. categoria_grupo vem antes porque é nessa
-- ordem que o app pega as duas: gravar o tipo confere o grupo em
-- grupos_categoria.
DO $travas$
DECLARE
  v_espera text := current_setting('lock_timeout');
BEGIN
  -- Com a tabela presa, o upsert do tipo espera meio segundo e não fica na fila
  -- atrás de uma leitura longa do Radar; sem conseguir, a migration para inteira.
  PERFORM set_config('lock_timeout', '500ms', true);
  LOCK TABLE public.categoria_grupo, public.grupos_categoria IN ACCESS EXCLUSIVE MODE;
  -- Ligadas desde a 20260732: sem isso regra nenhuma vale.
  ALTER TABLE public.categoria_grupo ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.grupos_categoria ENABLE ROW LEVEL SECURITY;

  DROP POLICY IF EXISTS categoria_grupo_insert_so_gestao_ativa ON public.categoria_grupo;
  CREATE POLICY categoria_grupo_insert_so_gestao_ativa ON public.categoria_grupo AS RESTRICTIVE FOR INSERT
    WITH CHECK (public.gestao_ativa_no_cadastro() OR public.is_super_admin() IS TRUE);
  DROP POLICY IF EXISTS categoria_grupo_update_so_gestao_ativa ON public.categoria_grupo;
  CREATE POLICY categoria_grupo_update_so_gestao_ativa ON public.categoria_grupo AS RESTRICTIVE FOR UPDATE
    USING (public.gestao_ativa_no_cadastro() OR public.is_super_admin() IS TRUE)
    WITH CHECK (public.gestao_ativa_no_cadastro() OR public.is_super_admin() IS TRUE);
  DROP POLICY IF EXISTS categoria_grupo_delete_so_gestao_ativa ON public.categoria_grupo;
  CREATE POLICY categoria_grupo_delete_so_gestao_ativa ON public.categoria_grupo AS RESTRICTIVE FOR DELETE
    USING (public.gestao_ativa_no_cadastro() OR public.is_super_admin() IS TRUE);

  DROP POLICY IF EXISTS grupos_categoria_insert_so_gestao_ativa ON public.grupos_categoria;
  CREATE POLICY grupos_categoria_insert_so_gestao_ativa ON public.grupos_categoria AS RESTRICTIVE FOR INSERT
    WITH CHECK (public.gestao_ativa_no_cadastro() OR public.is_super_admin() IS TRUE);
  DROP POLICY IF EXISTS grupos_categoria_update_so_gestao_ativa ON public.grupos_categoria;
  CREATE POLICY grupos_categoria_update_so_gestao_ativa ON public.grupos_categoria AS RESTRICTIVE FOR UPDATE
    USING (public.gestao_ativa_no_cadastro() OR public.is_super_admin() IS TRUE)
    WITH CHECK (public.gestao_ativa_no_cadastro() OR public.is_super_admin() IS TRUE);
  DROP POLICY IF EXISTS grupos_categoria_delete_so_gestao_ativa ON public.grupos_categoria;
  CREATE POLICY grupos_categoria_delete_so_gestao_ativa ON public.grupos_categoria AS RESTRICTIVE FOR DELETE
    USING (public.gestao_ativa_no_cadastro() OR public.is_super_admin() IS TRUE);
  PERFORM set_config('lock_timeout', v_espera, true);
END;
$travas$;

-- ── Conferência ───────────────────────────────────────────────────
-- Nada aqui escreve em tabela.
DO $conf$
DECLARE
  v_gatilho text := regexp_replace(pg_get_functiondef('public.operator_logs_autor_do_login()'::regprocedure), '--.*', '', 'gn');
BEGIN
  IF (SELECT count(*) FROM pg_policies
       WHERE schemaname = 'public' AND tablename IN ('categoria_grupo', 'grupos_categoria')
         AND policyname = tablename || '_' || lower(cmd) || '_so_gestao_ativa'
         AND permissive = 'RESTRICTIVE'
         AND COALESCE(qual, with_check) = '(gestao_ativa_no_cadastro() OR (is_super_admin() IS TRUE))'
         AND COALESCE(with_check, qual) = COALESCE(qual, with_check)) <> 6 THEN
    RAISE EXCEPTION 'Grupos e histórico: falta uma das seis travas do tipo da categoria.';
  END IF;
  IF position('v_payload - ''name'' - ''role'' - ''autor_conferido''' IN v_gatilho) = 0
     OR position('AND u.tenant_id = NEW.tenant_id' IN v_gatilho) = 0
     OR position('RAISE' IN v_gatilho) > 0
     OR (SELECT prosecdef FROM pg_proc WHERE oid = 'public.operator_logs_autor_do_login()'::regprocedure)
     OR has_function_privilege('anon', 'public.operator_logs_autor_do_login()', 'EXECUTE')
     OR NOT EXISTS (SELECT 1 FROM pg_trigger
                     WHERE tgrelid = 'public.operator_logs'::regclass AND tgname = 'operator_logs_autor_do_login'
                       AND tgfoid = 'public.operator_logs_autor_do_login()'::regprocedure AND tgenabled = 'O') THEN
    RAISE EXCEPTION 'Grupos e histórico: o gatilho do histórico não é o desta migration.';
  END IF;
END
$conf$;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270511_grupos_e_historico_pelo_cadastro');
