-- ══════════════════════════════════════════════════════════════════
-- 20270320 · O número (id) de cada gravação do app vem do banco
--            (rodada 258, TD054; resíduo 9 de specs/jarvas-trilha-de-eventos.md)
--
-- operator_logs (o registro de atividades), products e users têm a chave
-- numérica de uma sequência que todos os estabelecimentos dividem (bigserial
-- em produção), e o banco aceitava o id que o navegador manda: o papel
-- authenticated tem INSERT e UPDATE na coluna id. Um login de um
-- estabelecimento gravava ids logo à frente da contagem, sem recusa, ou trocava
-- por UPDATE o id de um produto ou funcionário dele para lá; a gravação
-- seguinte de todos os outros estabelecimentos falhava com 23505 (chave
-- repetida). Some do registro quem cancelou, quem fez sangria, quem deu
-- desconto (logAction é fire-and-forget, a falha é calada); falha o cadastro de
-- produto e de funcionário; e, pelo servidor, a importação de produtos e a
-- criação do primeiro usuário de um estabelecimento novo, que tiram o número da
-- mesma sequência. Provado no banco dos cenários na rodada 220 e de novo no
-- cenário 150.
--
-- O levantamento (lido na produção em 2026-12-23, só catálogo, e no banco dos
-- cenários): das 14 tabelas de public com número de sequência, só estas três
-- deixam o app escolher o número. jarvas_eventos tem o gatilho do autor
-- (20270220), fechamentos só nasce pela fechar_caixa (gatilho
-- fechamento_so_pela_funcao) e não tem UPDATE para o app (fechamentos_sem_update),
-- grupos_categoria é GENERATED ALWAYS, e as outras dez não têm INSERT nem
-- UPDATE na coluna para o app. A lista inteira está em specs/ids-pelo-banco.md.
--
-- O que muda: um gatilho id_pelo_banco (BEFORE INSERT OR UPDATE OF id) nas três
-- tabelas, no molde do jarvas_eventos_autor_do_login (20270220). Para quem grava
-- pelo app (o papel authenticated ou anon, ou o token do app dentro de uma
-- função do banco que ele chama, como jarvas_importar_cardapio):
--   - na gravação, o número é o próximo da sequência da coluna, sempre: o id que
--     o navegador manda nunca vale;
--   - no UPDATE, o número da linha não muda: o id que o navegador manda é
--     trocado pelo de antes.
-- O gatilho nunca recusa. O app nunca manda id (conferido em todas as
-- gravações: logAction, criarProduto, a importação por planilha, o cadastro de
-- funcionário e as funções do banco usam o id que o banco devolve), então
-- nada muda para quem usa, nem para a aba aberta antes do deploy. Quando o app
-- não manda id, o padrão da coluna já tirou um número e o gatilho tira outro:
-- a contagem pula de dois em dois para quem grava pelo app, sem efeito nenhum
-- (bigint; a contagem já tinha buracos, porque é dividida entre todos).
-- O servidor (service role das funções de borda, o pg_cron, o SQL Editor)
-- grava o número que mandar, como antes, para importação ou cópia entre
-- ambientes; hoje nenhum caminho do servidor manda id.
--
-- Por que gatilho, e não tirar do authenticated o INSERT e o UPDATE da coluna
-- id (GRANT coluna por coluna): as duas fecham o defeito, mas com a permissão
-- por coluna cada coluna nova de products ou users precisaria do próprio
-- GRANT, senão o cadastro do app falharia (42501) no dia em que a coluna nova
-- fosse usada; um GRANT ALL na tabela, comum em migrations e no painel,
-- reabriria o buraco calado; e a recusa voltaria a contar a qualquer login em
-- que ponto está a contagem. O gatilho vale também dentro das funções do banco
-- que o app chama, que rodam como dono e passariam por cima da permissão.
--
-- Antes dos gatilhos, a migration confere que cada sequência pertence à coluna
-- e que o app pode usá-la, e para alto se não (como a 20270220): sem isso, o
-- gatilho derrubaria toda gravação do app na tabela, calado no registro de
-- atividades. Na produção, lido em 2026-12-23: as três sequências pertencem às
-- colunas e authenticated tem USAGE e UPDATE nelas.
--
-- Ids plantados antes desta migration continuam travando a contagem quando ela
-- chegar neles: a conferência só de leitura e a correção do dono estão em
-- specs/ids-pelo-banco.md (seção 7 e pendências). A migration não leva a
-- contagem sozinha até o maior id: um id plantado perto do fim do bigint
-- acabaria com a sequência de todos.
--
-- Idempotente.
-- ══════════════════════════════════════════════════════════════════

-- Espera no máximo 5 segundos pelo bloqueio de cada tabela (integração da
-- rodada 258, menor da revisão): criar ou trocar o gatilho pede um bloqueio
-- forte em products, users e operator_logs. Com uma consulta longa aberta, a
-- migration falha e pode ser repetida, em vez de deixar o caixa na fila atrás
-- dela.
SET lock_timeout = '5s';

-- ── 1. Antes dos gatilhos, as sequências ───────────────────────────
DO $$
DECLARE
  v_tabela text;
  v_seq text;
BEGIN
  FOREACH v_tabela IN ARRAY ARRAY['operator_logs', 'products', 'users'] LOOP
    v_seq := pg_get_serial_sequence(format('public.%I', v_tabela), 'id');
    IF v_seq IS NULL THEN
      RAISE EXCEPTION 'Em %, a coluna id não tem sequência própria, e o banco não teria de onde tirar o número de cada gravação: toda gravação do app nessa tabela falharia. Confira a coluna id antes de aplicar esta migration.', v_tabela;
    END IF;
    IF NOT has_sequence_privilege('authenticated', v_seq, 'USAGE, UPDATE') THEN
      RAISE EXCEPTION 'Em %, quem grava pelo app (authenticated) não pode usar a sequência da coluna id: toda gravação do app nessa tabela falharia. Devolva o uso da sequência antes de aplicar esta migration.', v_tabela;
    END IF;
  END LOOP;
END $$;

-- ── 2. O número vem do banco para quem grava pelo app ──────────────
-- current_user separa quem grava direto pela API; auth.role() separa a função
-- do banco que o app chama, que roda como dono com o token do app. O servidor
-- não é nenhum dos dois.
CREATE OR REPLACE FUNCTION public.id_pelo_banco()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon')
     AND coalesce(auth.role(), '') NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.id := nextval(pg_get_serial_sequence(format('%I.%I', TG_TABLE_SCHEMA, TG_TABLE_NAME), 'id'));
  ELSE
    NEW.id := OLD.id;
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.id_pelo_banco() IS
  'Gatilho das tabelas com número de sequência que o app grava (operator_logs, products, users; 20270320, TD054): para quem grava pelo app, o número da gravação é o próximo da sequência e o UPDATE não troca o número. O servidor grava o que mandar. Nunca recusa.';

-- Gatilho não precisa de EXECUTE para rodar: ninguém chama a função direto.
REVOKE ALL ON FUNCTION public.id_pelo_banco() FROM PUBLIC, anon, authenticated;

-- ── 3. Os gatilhos ─────────────────────────────────────────────────
DROP TRIGGER IF EXISTS operator_logs_id_pelo_banco ON public.operator_logs;
CREATE TRIGGER operator_logs_id_pelo_banco
  BEFORE INSERT OR UPDATE OF id ON public.operator_logs
  FOR EACH ROW EXECUTE FUNCTION public.id_pelo_banco();

DROP TRIGGER IF EXISTS products_id_pelo_banco ON public.products;
CREATE TRIGGER products_id_pelo_banco
  BEFORE INSERT OR UPDATE OF id ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.id_pelo_banco();

DROP TRIGGER IF EXISTS users_id_pelo_banco ON public.users;
CREATE TRIGGER users_id_pelo_banco
  BEFORE INSERT OR UPDATE OF id ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.id_pelo_banco();

RESET lock_timeout;

SELECT public.vigia_aceitar('20270320_ids_pelo_banco');
