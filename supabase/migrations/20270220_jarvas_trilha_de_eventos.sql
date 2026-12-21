-- ══════════════════════════════════════════════════════════════════
-- 20270220 · Trilha de eventos do Jarvas honesta (rodada 220, frente 4 do
--            raio-x do Jarvas de 2026-12-20: E-1, E-5 e E-7)
--
-- jarvas_eventos é prova em dois lugares: o alerta "N cancelamentos em 7 dias
-- por X" e o registro de quem viu o CPF ou documento de um cliente
-- (cliente.documento_visualizado, LGPD). Até aqui:
--   - o autor (operator_id) era o texto que o navegador mandava, e qualquer
--     pessoa logada gravava evento em nome de outra;
--   - a regra jarvas_eventos_update_gerencia, que existia por causa da coluna
--     processado, deixava gerente e admin reescreverem tipo, payload e autor de
--     qualquer evento do estabelecimento;
--   - o payload não tinha limite de tamanho;
--   - cliente.criado guardava o nome do cliente, e anonimizar o cliente
--     (pedido de remoção) não alcançava os eventos;
--   - a tabela crescia sem limite, e carregava a coluna processado (false em
--     254 de 254 linhas na produção) e o índice dela (0 leituras), que cada
--     gravação ainda pagava.
--
-- O que muda:
--   1. Gatilho jarvas_eventos_autor_do_login (BEFORE INSERT), no molde do
--      operator_logs_autor_do_login (20270113): para quem grava pelo app
--      (papel authenticated), o autor é o usuário do login, a hora é a do
--      banco e o número do evento (id) é o próximo da sequência. Sem usuário
--      para o login, o autor fica vazio: o que o navegador mandou nunca vale.
--      O servidor (service role, pg_cron, SQL Editor) grava o que mandar. O
--      gatilho nunca recusa a gravação: a aba aberta antes do deploy manda as
--      mesmas colunas de sempre e continua gravando. Também tira o nome do
--      payload de cliente.criado, para a aba velha também.
--      O id (ajuste 1 da revisão): a sequência é uma só para todos os
--      estabelecimentos. Aceitando o id do navegador, um login gravava eventos
--      com ids logo à frente da contagem, e os próximos eventos de todos os
--      outros estabelecimentos falhavam com chave repetida, calados (emitir
--      evento é fire-and-forget), inclusive quem viu o CPF de um cliente; e a
--      recusa contava a qualquer login, até ao caixa, em que ponto estava a
--      contagem. O app nunca manda id. Quando ele não manda, o padrão da coluna
--      já tirou um número e o gatilho tira outro: a sequência pula de dois em
--      dois para quem grava pelo app, sem efeito nenhum (bigint). O papel
--      authenticated já usa a sequência no padrão da coluna (conferido na
--      produção em 2026-12-20: USAGE e UPDATE em jarvas_eventos_id_seq).
--      Antes de criar o gatilho, a migration confere que a sequência pertence
--      à coluna e que o app pode usá-la, e para alto se não (ajuste 2 da
--      revisão): sem isso, o gatilho derrubaria toda gravação do app, calado.
--      O login (ajuste da revisão de segurança): o autor é o usuário de acesso,
--      um texto que a admin troca na tela de Usuários e que fica livre para
--      outro funcionário quando alguém sai. Trocando o usuário, a admin
--      gravava em nome do gerente, inclusive quem viu o CPF e os cancelamentos;
--      reaproveitando, o funcionário novo herdava a trilha de quem saiu. A
--      coluna nova operator_auth_id guarda o login de quem grava (auth.uid()),
--      que o app não troca (gatilho users_auth_id_so_servidor, 20270118). Quem
--      lê a trilha cruza pelo login, com o nome de hoje; operator_id continua,
--      como o usuário de acesso na hora, para o motor e para a tela de hoje. Sem
--      chave estrangeira: o registro de quem viu o CPF fica 1 ano, mesmo depois
--      que a pessoa sai, e uma chave apagaria o login junto.
--   2. Só inserção: a regra de UPDATE da gerência sai, e duas regras
--      RESTRICTIVE (jarvas_eventos_sem_update e jarvas_eventos_sem_delete)
--      fecham UPDATE e DELETE para quem não é dono do banco, mesmo que uma
--      regra permissiva apareça depois. A leitura (só gerência) e o isolamento
--      por estabelecimento (jarvas_eventos_tenant_isolation, RESTRICTIVE) não
--      mudam.
--   3. CHECK jarvas_eventos_payload_tamanho: até 8192 bytes. O maior payload
--      da produção tem 145; um erro longo do banco cabe com folga.
--      CHECK jarvas_eventos_tipo_modulo_tamanho (ajuste da revisão de
--      segurança): tipo até 100 bytes e modulo até 50. Só o payload tinha
--      limite, e qualquer login, até o caixa, punha megabytes em modulo ou em
--      tipo, num banco que é um só para todos os estabelecimentos. O maior tipo
--      do app tem 29 bytes e o maior modulo, 10; na produção, lido em
--      2026-12-21, 28 e 10.
--   4. A coluna processado e o índice jarvas_eventos_processado_idx saem.
--      Conferido na produção, só lendo, em 2026-12-20: nenhuma função, visão
--      ou regra usa a coluna, e o app nunca a escreveu nem leu.
--   5. Anonimizar o cliente tira o nome dos eventos dele: gatilho
--      clientes_anonimizado_limpa_eventos (AFTER UPDATE OF anonimizado, quando
--      fica true), que chama jarvas_eventos_sem_nome_do_cliente. A função roda
--      como dono porque ninguém mais tem UPDATE na trilha; ela só tira a chave
--      nome, só dos eventos com aquele cliente_id e só no estabelecimento do
--      cliente. Vale também para a aba velha, que anonimiza pelo mesmo UPDATE.
--   6. limpar_jarvas_eventos(p_dias, p_dias_documento, p_lote), no molde do
--      arquivar_operator_logs (20270101), mas apagando (decisão do dono de
--      2026-12-20): sai o que passou de 90 dias, menos o registro de quem viu
--      o documento de um cliente, que fica 1 ano para dar tempo de apurar uma
--      reclamação. Recusa menos de 30 dias e menos de 1 ano para o documento.
--      Só o servidor chama. O pg_cron roda todo dia às 4h30 de Brasília (7h30
--      UTC; aos domingos, meia hora depois do arquivamento do registro de
--      atividades); cada vez apaga até 100 mil eventos, do mais antigo para o
--      mais novo, e o que sobrar sai no dia seguinte. Diário, e não semanal
--      (ajuste 1 da revisão): 100 mil por semana somando todos os
--      estabelecimentos ficava para trás a partir de uns 12 estabelecimentos
--      com 200 vendas por dia; por dia, dá para uns 80. Sem o pg_cron (grátis no Supabase:
--      Database, Extensions, pg_cron), a migration aplica do mesmo jeito e só
--      avisa; ligue e reaplique. Na produção ele está ligado (1.6.4).
--
-- Fora daqui, e com o dono: limpar as linhas antigas que já existem (os
-- eventos cliente.criado com nome e as atividades do celular gravadas com os
-- argumentos trocados) é escrita em produção. As consultas prontas estão em
-- specs/jarvas-trilha-de-eventos.md.
--
-- Idempotente.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. O autor e a hora vêm do login ──────────────────────────────

-- O login de quem grava, que o app não troca (ajuste da revisão de segurança).
-- Antes do gatilho, que preenche a coluna.
ALTER TABLE public.jarvas_eventos ADD COLUMN IF NOT EXISTS operator_auth_id uuid;
COMMENT ON COLUMN public.jarvas_eventos.operator_auth_id IS
  'Login (auth.uid()) de quem gravou pelo app, preenchido pelo gatilho jarvas_eventos_autor_do_login. Diz quem foi mesmo que o usuário de acesso (operator_id) seja trocado ou reaproveitado. Vazio para o que o servidor grava e para os eventos de antes da 20270220.';

-- Antes do gatilho, a sequência (ajuste 2 da revisão): o gatilho tira o número
-- do evento da sequência da coluna id. Se ela não pertencer à coluna
-- (pg_get_serial_sequence devolve NULL) ou se quem grava pelo app não puder
-- usá-la, toda gravação do app falharia, calada (emitir evento é
-- fire-and-forget), inclusive o registro de quem viu o CPF de um cliente. A
-- migration para aqui, alto, e nada é aplicado. Na produção, lido em
-- 2026-12-20: a sequência é public.jarvas_eventos_id_seq, pertence à coluna, e
-- authenticated tem USAGE nela.
DO $$
DECLARE
  v_seq text := pg_get_serial_sequence('public.jarvas_eventos', 'id');
BEGIN
  IF v_seq IS NULL THEN
    RAISE EXCEPTION 'A coluna id de jarvas_eventos não tem sequência própria, e o gatilho do autor não teria de onde tirar o número do evento: toda gravação do app falharia. Confira a coluna id antes de aplicar esta migration.';
  END IF;
  IF NOT has_sequence_privilege('authenticated', v_seq, 'USAGE, UPDATE') THEN
    RAISE EXCEPTION 'Quem grava pelo app (authenticated) não pode usar a sequência do número do evento de jarvas_eventos: toda gravação do app falharia. Devolva o uso da sequência antes de aplicar esta migration.';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.jarvas_eventos_autor_do_login()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_login text;
BEGIN
  IF NEW.tipo = 'cliente.criado' AND jsonb_typeof(NEW.payload) = 'object' THEN
    NEW.payload := NEW.payload - 'nome';
  END IF;
  IF coalesce(auth.role(), '') <> 'authenticated' THEN
    RETURN NEW;
  END IF;
  NEW.id := nextval(pg_get_serial_sequence('public.jarvas_eventos', 'id'));
  SELECT u.username INTO v_login
    FROM public.users u
   WHERE u.auth_id = auth.uid()
   LIMIT 1;
  NEW.operator_id := v_login;
  NEW.operator_auth_id := auth.uid();
  NEW.created_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.jarvas_eventos_autor_do_login() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS jarvas_eventos_autor_do_login ON public.jarvas_eventos;
CREATE TRIGGER jarvas_eventos_autor_do_login
  BEFORE INSERT ON public.jarvas_eventos
  FOR EACH ROW EXECUTE FUNCTION public.jarvas_eventos_autor_do_login();

-- ── 2. Só inserção: ninguém do app reescreve nem apaga ────────────

DROP POLICY IF EXISTS "jarvas_eventos_update_gerencia" ON public.jarvas_eventos;

DROP POLICY IF EXISTS jarvas_eventos_sem_update ON public.jarvas_eventos;
CREATE POLICY jarvas_eventos_sem_update ON public.jarvas_eventos AS RESTRICTIVE FOR UPDATE USING (false);

DROP POLICY IF EXISTS jarvas_eventos_sem_delete ON public.jarvas_eventos;
CREATE POLICY jarvas_eventos_sem_delete ON public.jarvas_eventos AS RESTRICTIVE FOR DELETE USING (false);

-- ── 3. Limite de tamanho do payload, do tipo e do modulo ──────────

ALTER TABLE public.jarvas_eventos DROP CONSTRAINT IF EXISTS jarvas_eventos_payload_tamanho;
ALTER TABLE public.jarvas_eventos ADD CONSTRAINT jarvas_eventos_payload_tamanho CHECK (octet_length(payload::text) <= 8192);

-- tipo e modulo também (ajuste da revisão de segurança). Valida as linhas que
-- já existem, como a do payload: são poucas, e a migration roda numa transação
-- só, então separar em NOT VALID e VALIDATE não encurtaria o bloqueio.
ALTER TABLE public.jarvas_eventos DROP CONSTRAINT IF EXISTS jarvas_eventos_tipo_modulo_tamanho;
ALTER TABLE public.jarvas_eventos ADD CONSTRAINT jarvas_eventos_tipo_modulo_tamanho CHECK (octet_length(tipo) <= 100 AND octet_length(modulo) <= 50);

-- ── 4. A coluna processado e o índice dela, sem uso ───────────────

DROP INDEX IF EXISTS public.jarvas_eventos_processado_idx;
ALTER TABLE public.jarvas_eventos DROP COLUMN IF EXISTS processado;

-- ── 5. Anonimizar o cliente tira o nome dele dos eventos ──────────

CREATE OR REPLACE FUNCTION public.jarvas_eventos_sem_nome_do_cliente()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.jarvas_eventos e
     SET payload = e.payload - 'nome'
   WHERE e.tenant_id = NEW.tenant_id
     AND jsonb_typeof(e.payload) = 'object'
     AND e.payload ->> 'cliente_id' = NEW.id::text
     AND e.payload ? 'nome';
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.jarvas_eventos_sem_nome_do_cliente() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS clientes_anonimizado_limpa_eventos ON public.clientes;
CREATE TRIGGER clientes_anonimizado_limpa_eventos
  AFTER UPDATE OF anonimizado ON public.clientes
  FOR EACH ROW WHEN (NEW.anonimizado IS TRUE)
  EXECUTE FUNCTION public.jarvas_eventos_sem_nome_do_cliente();

-- ── 6. Limpeza: 90 dias, e 1 ano para quem viu o documento ────────

CREATE OR REPLACE FUNCTION public.limpar_jarvas_eventos(p_dias integer DEFAULT 90, p_dias_documento integer DEFAULT 365, p_lote integer DEFAULT 100000)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_apagados integer;
BEGIN
  IF p_dias IS NULL OR p_dias < 30 THEN
    RAISE EXCEPTION 'Limpar exige pelo menos 30 dias de eventos na tabela.';
  END IF;
  IF p_dias_documento IS NULL OR p_dias_documento < 365 THEN
    RAISE EXCEPTION 'O registro de quem viu o documento de um cliente fica pelo menos 1 ano.';
  END IF;

  DELETE FROM public.jarvas_eventos
   WHERE id IN (
     SELECT e.id FROM public.jarvas_eventos e
      WHERE (e.tipo <> 'cliente.documento_visualizado' AND e.created_at < now() - make_interval(days => p_dias))
         OR (e.tipo = 'cliente.documento_visualizado' AND e.created_at < now() - make_interval(days => p_dias_documento))
      ORDER BY e.created_at
      LIMIT GREATEST(coalesce(p_lote, 1), 1)
   );

  GET DIAGNOSTICS v_apagados = ROW_COUNT;
  RETURN v_apagados;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.limpar_jarvas_eventos(integer, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.limpar_jarvas_eventos(integer, integer, integer) TO service_role;

-- Agendamento diário. Com o mesmo nome, reaplicar só atualiza o agendamento
-- (inclusive o semanal de quem aplicou a versão anterior desta migration).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('limpar-jarvas-eventos', '30 7 * * *', 'SELECT public.limpar_jarvas_eventos(90, 365, 100000)');
  ELSE
    RAISE NOTICE 'pg_cron não está ligado: a limpeza dos eventos do Jarvas não vai rodar sozinha. Ligue em Database, Extensions, pg_cron (grátis) e reaplique esta migration.';
  END IF;
END $$;

SELECT public.vigia_aceitar('20270220_jarvas_trilha_de_eventos');
