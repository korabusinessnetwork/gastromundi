-- Cenários da 20270311 (rodada 251): a cozinha por rodada.
--
-- O DEFEITO: o avanço do preparo morava na comanda inteira. A mesa que pedia
-- mais um prato com a comanda em Pronto tinha o item novo dentro de um cartão
-- que dizia Pronto, e a cozinha podia não ver.
--
-- O que se confere aqui:
--   1. o que foi lançado depois vira rodada própria em Aguardando, com a hora em
--      que chegou, e a que estava pronta continua pronta;
--   2. avançar e voltar mexem numa rodada só; a segunda estação é avisada, também
--      com as duas ao mesmo tempo;
--   3. só quem tem a permissão Cozinha, no próprio estabelecimento, e só pela
--      função: o que o navegador grava direto não vale;
--   4. a aba com a versão antiga avança a comanda como sempre, e as rodadas
--      acompanham;
--   5. cancelar uma parte, o item inteiro e a rodada inteira;
--   6. transferir leva a situação do item, para comanda nova e para a que já
--      tinha o produto, sem esconder o que falta fazer, também quando o app soma
--      numa linha só o que veio de lançamentos diferentes, e sem assinar em nome de
--      quem mexeu na outra comanda;
--   7. item sem uid: o pedido do delivery e a comanda antiga;
--   8. o pedido lançado sem internet conta da hora em que chegou;
--   9. a falha da cozinha não impede lançar nem fechar;
--  10. a transição: o que estava em preparo ou pronto continua como estava;
--  11. a comanda que sai guarda as horas do preparo no arquivo;
--  12. a bebida que não vai para a cozinha preparar não vira rodada, e regravar o
--      item com essa resposta não tira da fila o que a cozinha já recebeu;
--  13. quem provoca a falha da conferência não faz a comanda nascer pronta;
--  14. uma transferência enorme não leva a gravação ao limite de tempo do banco.
-- A 20270311 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

CREATE OR REPLACE FUNCTION teste.como_funcionario141(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa141(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- As rodadas de uma comanda numa linha: "1 pronto a=1 | 2 aguardando b=2".
CREATE OR REPLACE FUNCTION teste.rodadas141(p_id text) RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(string_agg(concat_ws(' ', r ->> 'n', r ->> 'situacao',
           (SELECT string_agg(k.key || '=' || k.value, ' ' ORDER BY k.key) FROM jsonb_each_text(r -> 'itens') k)), ' | ' ORDER BY (r ->> 'n')::int), '(nenhuma)')
    FROM public.pending p, jsonb_array_elements(p.cozinha_rodadas) r
   WHERE p.id = p_id;
$$;
-- Uma rodada inteira.
CREATE OR REPLACE FUNCTION teste.rodada141(p_id text, p_n int) RETURNS jsonb LANGUAGE sql AS $$
  SELECT r FROM public.pending p, jsonb_array_elements(p.cozinha_rodadas) r WHERE p.id = p_id AND (r ->> 'n')::int = p_n;
$$;
CREATE OR REPLACE FUNCTION teste.situacao141(p_id text) RETURNS text LANGUAGE sql AS $$
  SELECT status_cozinha FROM public.pending WHERE id = p_id;
$$;
-- O lançamento do app: a lista inteira, com os uids que a tela conhecia.
CREATE OR REPLACE FUNCTION teste.lancar141(p_id text, p_base text[], p_itens jsonb) RETURNS void LANGUAGE sql AS $$
  SELECT public.gravar_itens_comanda(p_id, p_itens, p_base, 10);
$$;
CREATE OR REPLACE FUNCTION teste.mover141(p_id text, p_n int, p_de text, p_para text) RETURNS boolean LANGUAGE sql AS $$
  SELECT (public.cozinha_mover_rodada(p_id, p_n, p_de, p_para) ->> 'moveu')::boolean;
$$;
-- A aba com a versão antiga (iniciarPreparo e marcarPronto de antes da rodada):
-- grava a situação direto na comanda, se ela ainda está na anterior.
CREATE OR REPLACE FUNCTION teste.aba_antiga141(p_id text, p_de text, p_para text) RETURNS text LANGUAGE sql AS $$
  UPDATE public.pending
     SET status_cozinha = p_para,
         em_preparo_em = CASE WHEN p_para = 'em_preparo' THEN now() ELSE em_preparo_em END,
         pronto_em = CASE WHEN p_para = 'pronto' THEN now() ELSE pronto_em END
   WHERE id = p_id AND status_cozinha = p_de
  RETURNING status_cozinha;
$$;
-- Faz de conta que a rodada chegou, começou e ficou pronta há alguns minutos.
CREATE OR REPLACE FUNCTION teste.envelhecer141(p_id text, p_minutos int) RETURNS void LANGUAGE sql AS $$
  UPDATE public.pending p SET cozinha_rodadas = (
    SELECT jsonb_agg(r || jsonb_strip_nulls(jsonb_build_object(
             'chegou_em',     (r ->> 'chegou_em')::timestamptz     - make_interval(mins => p_minutos),
             'em_preparo_em', (r ->> 'em_preparo_em')::timestamptz - make_interval(mins => p_minutos),
             'pronto_em',     (r ->> 'pronto_em')::timestamptz     - make_interval(mins => p_minutos))) ORDER BY o)
      FROM jsonb_array_elements(p.cozinha_rodadas) WITH ORDINALITY AS t(r, o))
   WHERE p.id = p_id;
$$;
-- Uma comanda com as rodadas prontas para o teste: os itens e, por rodada, a
-- situação e quanto de cada item é dela. Cada uma chegou 10 minutos depois da outra.
CREATE OR REPLACE FUNCTION teste.mesa141(p_id text, p_itens jsonb, VARIADIC p_rodadas text[]) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.pending (id, comanda, items, tenant_id) VALUES (p_id, p_id, p_itens, 'aaaaaaaa-0000-0000-0000-000000000001');
  UPDATE public.pending SET cozinha_rodadas = (
    SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('n', o, 'situacao', split_part(t, ' ', 1),
             'chegou_em',     now() - make_interval(mins => (60 - 10 * o)::int),
             'em_preparo_em', CASE WHEN t NOT LIKE 'aguardando %' THEN now() - make_interval(mins => (59 - 10 * o)::int) END,
             'pronto_em',     CASE WHEN t LIKE 'pronto %' THEN now() - make_interval(mins => (55 - 10 * o)::int) END,
             'itens', substr(t, strpos(t, ' ') + 1)::jsonb)) ORDER BY o)
      FROM unnest(p_rodadas) WITH ORDINALITY AS r(t, o)) WHERE id = p_id;
$$;
-- O Total a fazer da tela para um produto: o que não está pronto, em todas as comandas.
CREATE OR REPLACE FUNCTION teste.a_fazer141(p_produto int) RETURNS numeric LANGUAGE sql AS $$
  SELECT coalesce(sum((r -> 'itens' ->> (i ->> 'uid'))::numeric), 0)
    FROM public.pending p, jsonb_array_elements(p.items) i, jsonb_array_elements(p.cozinha_rodadas) r
   WHERE (i ->> 'id')::int = p_produto AND r ->> 'situacao' <> 'pronto';
$$;
-- Um hambúrguer (101) do lançamento das 20h, ou do que disser.
CREATE OR REPLACE FUNCTION teste.burguer141(p_uid text, p_qtd int, p_lancado text DEFAULT '20:00') RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('uid', p_uid, 'id', 101, 'name', 'Hambúrguer', 'price', 30, 'qty', p_qtd, 'launched_at', '2026-12-22T' || p_lancado || ':00.000Z');
$$;
GRANT EXECUTE ON FUNCTION teste.a_fazer141(int), teste.burguer141(text, int, text) TO authenticated;
GRANT EXECUTE ON FUNCTION teste.como_funcionario141(text, uuid, uuid), teste.recusa141(text), teste.rodadas141(text),
  teste.rodada141(text, int), teste.situacao141(text), teste.lancar141(text, text[], jsonb), teste.mover141(text, int, text, text),
  teste.aba_antiga141(text, text, text) TO anon, authenticated;

-- Loja A: Gabi (garçom), Bea (caixa, a que fica na cozinha), Gil (gerente,
-- 'senha-do-gil-141'), Zeca (garçom desligado). Loja B: Beto (gerente).
-- A comanda c141 tem um hambúrguer (uid a).
CREATE OR REPLACE FUNCTION teste.loja141() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email, encrypted_password) VALUES
    ('c1410000-0000-0000-0000-000000000001', 'gabi141@teste.local', extensions.crypt('outra-senha-141', extensions.gen_salt('bf'))),
    ('c1410000-0000-0000-0000-000000000002', 'bea141@teste.local', extensions.crypt('outra-senha-141', extensions.gen_salt('bf'))),
    ('c1410000-0000-0000-0000-000000000003', 'gil141@teste.local', extensions.crypt('senha-do-gil-141', extensions.gen_salt('bf'))),
    ('c1410000-0000-0000-0000-000000000004', 'zeca141@teste.local', extensions.crypt('outra-senha-141', extensions.gen_salt('bf'))),
    ('c1410000-0000-0000-0000-000000000005', 'beto141@teste.local', extensions.crypt('outra-senha-141', extensions.gen_salt('bf')));
  INSERT INTO public.users (id, auth_id, name, username, role, active, tenant_id) VALUES
    (14101, 'c1410000-0000-0000-0000-000000000001', 'Gabi', 'gabi141', 'garcom',  true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (14102, 'c1410000-0000-0000-0000-000000000002', 'Bea',  'bea141',  'caixa',   true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (14103, 'c1410000-0000-0000-0000-000000000003', 'Gil',  'gil141',  'gerente', true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (14104, 'c1410000-0000-0000-0000-000000000004', 'Zeca', 'zeca141', 'garcom',  false, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (14105, 'c1410000-0000-0000-0000-000000000005', 'Beto', 'beto141', 'gerente', true,  'bbbbbbbb-0000-0000-0000-000000000002');
  INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'ativo', current_date + 20, 3),
         ('bbbbbbbb-0000-0000-0000-000000000002', 'ativo', current_date + 20, 3)
  ON CONFLICT (tenant_id) DO UPDATE SET status = 'ativo', data_vencimento = current_date + 20, isento_ate = NULL;
  DELETE FROM public.role_permissions WHERE tenant_id IN ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002');
  INSERT INTO public.pending (id, comanda, mesa, items, status, total, garcom, tenant_id) VALUES
    ('c141', '5', '5', '[{"uid":"a","id":101,"name":"Hambúrguer","price":30,"qty":1,"launched_at":"2026-12-22T20:00:00.000Z"}]',
     'open', 30, 'Gabi', 'aaaaaaaa-0000-0000-0000-000000000001');
$$;

-- ── 1. O defeito: a mesa pede mais depois de a comanda ficar pronta ─
BEGIN;
SELECT teste.loja141();
SELECT teste.conferir(teste.rodadas141('c141') = '1 aguardando a=1' AND teste.situacao141('c141') = 'aguardando',
  '1. a comanda nova nasce com a 1ª rodada em Aguardando');
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario141('caixa', :A, 'c1410000-0000-0000-0000-000000000002');
SELECT teste.conferir(teste.mover141('c141', 1, 'aguardando', 'em_preparo') AND teste.mover141('c141', 1, 'em_preparo', 'pronto'),
  '1. a Bea começa e termina a 1ª rodada');
RESET ROLE;
SELECT teste.envelhecer141('c141', 30);
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario141('garcom', :A, 'c1410000-0000-0000-0000-000000000001');
SELECT teste.lancar141('c141', ARRAY['a'], '[{"uid":"a","id":101,"name":"Hambúrguer","price":30,"qty":1,"launched_at":"2026-12-22T20:00:00.000Z"},
  {"uid":"b","id":7,"name":"Batata","price":12,"qty":2,"obs":["sem sal"],"launched_at":"2026-12-22T20:40:00.000Z"},
  {"uid":"c","id":9,"name":"Suco","price":9,"qty":1,"launched_at":"2026-12-22T20:40:00.000Z"}]');
SELECT teste.conferir(teste.rodadas141('c141') = '1 pronto a=1 | 2 aguardando b=2 c=1',
  '1. o que a garçom lançou depois é a 2ª rodada, em Aguardando, e a 1ª continua pronta');
SELECT teste.conferir((teste.rodada141('c141', 2) ->> 'chegou_em')::timestamptz = now()
  AND (teste.rodada141('c141', 1) ->> 'pronto_em')::timestamptz = now() - interval '30 minutes',
  '1. o tempo da 2ª conta de quando ela chegou, e o da 1ª não recomeça');
SELECT teste.conferir(teste.situacao141('c141') = 'aguardando',
  '1. quem lê a comanda inteira (a aba antiga) também vê que há o que fazer');
-- Mais um lançamento antes de a 2ª começar: é outra rodada, com a hora dela.
SELECT teste.lancar141('c141', ARRAY['a','b','c'], (SELECT items || '[{"uid":"d","id":9,"name":"Suco","price":9,"qty":1}]'::jsonb FROM public.pending WHERE id = 'c141'));
SELECT teste.conferir(teste.rodadas141('c141') = '1 pronto a=1 | 2 aguardando b=2 c=1 | 3 aguardando d=1', '1. cada lançamento é uma rodada');
-- Mudar mesa, observação da comanda ou a trava de edição não cria rodada.
UPDATE public.pending SET mesa = '8', note = 'aniversário', editando_por = 'gabi141' WHERE id = 'c141';
UPDATE public.pending SET items = items WHERE id = 'c141';
SELECT teste.conferir(teste.rodadas141('c141') = '1 pronto a=1 | 2 aguardando b=2 c=1 | 3 aguardando d=1', '1. gravar a comanda sem item novo não mexe nas rodadas');
RESET ROLE;
SELECT teste.conferir((SELECT p.total = 10 AND jsonb_array_length(p.items) = 4 AND p.items -> 1 -> 'obs' = '["sem sal"]'::jsonb FROM public.pending p WHERE id = 'c141'),
  '1. itens, observação e total da comanda ficam como o app gravou');
ROLLBACK;

-- ── 2. Avançar e voltar uma rodada só ──────────────────────────────
BEGIN;
SELECT teste.loja141();
UPDATE public.pending SET items = items || '[{"uid":"b","id":7,"name":"Batata","qty":2}]'::jsonb WHERE id = 'c141';
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario141('caixa', :A, 'c1410000-0000-0000-0000-000000000002');
SELECT teste.conferir(teste.mover141('c141', 2, 'aguardando', 'em_preparo') AND teste.rodadas141('c141') = '1 aguardando a=1 | 2 em_preparo b=2',
  '2. começar a 2ª rodada não mexe na 1ª');
SELECT teste.conferir(teste.rodada141('c141', 2) ->> 'em_preparo_por' = 'Bea' AND (teste.rodada141('c141', 2) ->> 'em_preparo_em')::timestamptz = now(),
  '2. fica quem começou e a hora');
SELECT teste.conferir((SELECT r ->> 'moveu' = 'false' AND r ->> 'situacao' = 'em_preparo' AND jsonb_array_length(r -> 'cozinha_rodadas') = 2
                         FROM public.cozinha_mover_rodada('c141', 2, 'aguardando', 'em_preparo') r),
  '2. a segunda estação que toca em Começar é avisada de que a rodada já está em preparo');
SELECT teste.conferir((SELECT r -> 'items' = p.items AND r -> 'cozinha_rodadas' = p.cozinha_rodadas AND (r ->> 'lido_em')::timestamptz BETWEEN now() AND clock_timestamp()
                         FROM public.pending p, public.cozinha_mover_rodada('c141', 2, 'aguardando', 'em_preparo') r WHERE p.id = 'c141'),
  '2. e a resposta leva os itens e as rodadas do mesmo instante, com a hora');
SELECT teste.conferir(teste.mover141('c141', 2, 'em_preparo', 'aguardando')
  AND teste.rodada141('c141', 2) - 'chegou_em' = '{"n": 2, "situacao": "aguardando", "itens": {"b": 2}}'::jsonb,
  '2. voltar para a fila desfaz o toque errado, sem deixar hora de preparo');
SELECT teste.mover141('c141', 2, 'aguardando', 'em_preparo'), teste.mover141('c141', 2, 'em_preparo', 'pronto');
RESET ROLE;
SELECT teste.envelhecer141('c141', 10);
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mover141('c141', 2, 'pronto', 'em_preparo') AND NOT teste.rodada141('c141', 2) ? 'pronto_em' AND NOT teste.rodada141('c141', 2) ? 'pronto_por'
  AND (teste.rodada141('c141', 2) ->> 'em_preparo_em')::timestamptz = now() - interval '10 minutes',
  '2. voltar de Pronto para Em preparo continua o tempo do preparo de onde estava');
SELECT teste.conferir(NOT teste.mover141('c141', 9, 'aguardando', 'em_preparo'), '2. rodada que não existe não avança');
SELECT teste.conferir(teste.recusa141($q$ SELECT public.cozinha_mover_rodada('c141', 1, 'aguardando', 'pronto') $q$) LIKE '22023 Este passo do preparo não existe.%',
  '2. pular o preparo não é um passo');
SELECT teste.conferir(teste.recusa141($q$ SELECT public.cozinha_mover_rodada('c141', 1, NULL, 'pronto') $q$) LIKE '22023 %'
  AND teste.recusa141($q$ SELECT public.cozinha_mover_rodada('c141', NULL, 'aguardando', 'em_preparo') $q$) LIKE '22023 %', '2. passo pela metade é recusado');
SELECT teste.conferir(teste.recusa141($q$ SELECT public.cozinha_mover_rodada('nao-existe', 1, 'aguardando', 'em_preparo') $q$) = 'P0002 Esta comanda já foi fechada ou cancelada.',
  '2. comanda que já saiu responde em português');
RESET ROLE;
ROLLBACK;

-- As duas ao mesmo tempo, em conexões separadas (dblink): a segunda espera a
-- primeira e vê o que ela deixou. O lançamento que chega no meio também.
CREATE EXTENSION IF NOT EXISTS dblink WITH SCHEMA teste;
SELECT teste.loja141();
SELECT set_config('teste.conexao141', format('dbname=%s host=%s port=%s user=postgres', current_database(),
  split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port')), false);
SELECT teste.dblink_connect('bea141', current_setting('teste.conexao141')), teste.dblink_connect('gil141', current_setting('teste.conexao141')),
       teste.dblink_connect('gabi141', current_setting('teste.conexao141'));
SELECT teste.dblink_exec('bea141', $q$ BEGIN; SET LOCAL statement_timeout = '15s'; DO $d$ BEGIN PERFORM teste.como_funcionario141('caixa', 'aaaaaaaa-0000-0000-0000-000000000001', 'c1410000-0000-0000-0000-000000000002'); END $d$; SET LOCAL ROLE authenticated $q$),
       teste.dblink_exec('gil141', $q$ BEGIN; SET LOCAL statement_timeout = '15s'; DO $d$ BEGIN PERFORM teste.como_funcionario141('gerente', 'aaaaaaaa-0000-0000-0000-000000000001', 'c1410000-0000-0000-0000-000000000003'); END $d$; SET LOCAL ROLE authenticated $q$),
       teste.dblink_exec('gabi141', $q$ BEGIN; SET LOCAL statement_timeout = '15s'; DO $d$ BEGIN PERFORM teste.como_funcionario141('garcom', 'aaaaaaaa-0000-0000-0000-000000000001', 'c1410000-0000-0000-0000-000000000001'); END $d$; SET LOCAL ROLE authenticated $q$);
SELECT teste.conferir((SELECT r FROM teste.dblink('bea141', $q$ SELECT teste.mover141('c141', 1, 'aguardando', 'em_preparo') $q$) AS t(r boolean)),
  '2. ao mesmo tempo: a primeira estação começa a rodada');
SELECT teste.dblink_send_query('gil141', $q$ SELECT teste.mover141('c141', 1, 'aguardando', 'em_preparo') $q$);
SELECT pg_sleep(0.3);
SELECT teste.conferir(teste.dblink_is_busy('gil141') = 1, '2. ao mesmo tempo: a segunda espera a primeira gravar');
SELECT teste.dblink_exec('bea141', 'COMMIT');
SELECT teste.conferir((SELECT NOT r FROM teste.dblink_get_result('gil141') AS t(r boolean)), '2. ao mesmo tempo: a segunda não avança de novo');
SELECT count(*) FROM teste.dblink_get_result('gil141') AS t(r boolean);
SELECT teste.conferir((SELECT r FROM teste.dblink('gil141', $q$ SELECT teste.mover141('c141', 1, 'em_preparo', 'pronto') $q$) AS t(r boolean)), '2. e termina a rodada');
SELECT teste.dblink_send_query('gabi141', $q$ SELECT teste.lancar141('c141', ARRAY['a'], '[{"uid":"a","id":101,"name":"Hambúrguer","price":30,"qty":1,"launched_at":"2026-12-22T20:00:00.000Z"},{"uid":"b","id":7,"name":"Batata","qty":2}]') $q$);
SELECT pg_sleep(0.3);
SELECT teste.dblink_exec('gil141', 'COMMIT');
SELECT count(*) FROM teste.dblink_get_result('gabi141') AS t(r text);
SELECT count(*) FROM teste.dblink_get_result('gabi141') AS t(r text);
SELECT teste.dblink_exec('gabi141', 'COMMIT');
SELECT teste.conferir(teste.rodadas141('c141') = '1 pronto a=1 | 2 aguardando b=2', '2. o lançamento que chega enquanto a cozinha avança não perde nem o avanço nem o item');
SELECT teste.dblink_disconnect('bea141'), teste.dblink_disconnect('gil141'), teste.dblink_disconnect('gabi141');
DELETE FROM public.pending WHERE id = 'c141';
DELETE FROM public.comandas_arquivadas WHERE id = 'c141';
DELETE FROM public.users WHERE id BETWEEN 14101 AND 14105;
DELETE FROM auth.users WHERE id::text LIKE 'c1410000-%';

-- ── 3. Quem pode, e só pela função ─────────────────────────────────
BEGIN;
SELECT teste.loja141();
UPDATE public.users SET permissions = '{"cozinha": false}' WHERE id = 14101;
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario141('garcom', :A, 'c1410000-0000-0000-0000-000000000001');
SELECT teste.conferir(teste.recusa141($q$ SELECT public.cozinha_mover_rodada('c141', 1, 'aguardando', 'em_preparo') $q$) LIKE '42501 Seu usuário não tem a permissão Cozinha.%',
  '3. sem a permissão Cozinha ninguém avança');
SELECT teste.conferir(teste.aba_antiga141('c141', 'aguardando', 'pronto') = 'aguardando' AND teste.rodadas141('c141') = '1 aguardando a=1',
  '3. nem gravando a situação direto na comanda');
UPDATE public.pending SET cozinha_rodadas = '[{"n":1,"situacao":"pronto","itens":{"a":1}}]' WHERE id = 'c141';
SELECT teste.conferir(teste.rodadas141('c141') = '1 aguardando a=1', '3. o que o navegador grava nas rodadas é jogado fora');
UPDATE public.pending SET cozinha_rodadas = '[]', items = items || '[{"uid":"b","name":"Batata","qty":1}]'::jsonb, status_cozinha = 'pronto' WHERE id = 'c141';
SELECT teste.conferir(teste.rodadas141('c141') = '1 aguardando a=1 | 2 aguardando b=1' AND teste.situacao141('c141') = 'aguardando',
  '3. também junto de um lançamento, que é gravado');
INSERT INTO public.pending (id, comanda, items, status_cozinha, cozinha_rodadas)
VALUES ('c141x', '99', '[{"uid":"x","name":"Prato","qty":1}]', 'pronto', '[{"n":1,"situacao":"pronto","itens":{"x":1}}]');
SELECT teste.conferir(teste.rodadas141('c141x') = '1 aguardando x=1' AND teste.situacao141('c141x') = 'aguardando', '3. e na comanda que nasce');
SELECT teste.como_funcionario141('garcom', :A, 'c1410000-0000-0000-0000-000000000004');
SELECT teste.conferir(teste.recusa141($q$ SELECT public.cozinha_mover_rodada('c141', 1, 'aguardando', 'em_preparo') $q$) LIKE '42501 Seu usuário não pode%',
  '3. funcionário desligado, com o token ainda valendo, não avança');
SELECT teste.como_funcionario141('gerente', :B, 'c1410000-0000-0000-0000-000000000005');
SELECT teste.conferir(teste.recusa141($q$ SELECT public.cozinha_mover_rodada('c141', 1, 'aguardando', 'em_preparo') $q$) = 'P0002 Esta comanda já foi fechada ou cancelada.',
  '3. outro estabelecimento não alcança a comanda, nem fica sabendo que ela existe');
SELECT teste.conferir((SELECT count(*) FROM public.pending WHERE id LIKE 'c141%') = 0, '3. nem lê as rodadas dela');
RESET ROLE;
UPDATE public.assinaturas SET status = 'bloqueado', data_vencimento = current_date - 60 WHERE tenant_id = :A;
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario141('gerente', :A, 'c1410000-0000-0000-0000-000000000003');
SELECT teste.conferir(teste.recusa141($q$ SELECT public.cozinha_mover_rodada('c141', 1, 'aguardando', 'em_preparo') $q$) = '42501 O estabelecimento está bloqueado pela mensalidade.',
  '3. com a mensalidade bloqueada ninguém avança');
RESET ROLE;
SELECT teste.conferir(has_function_privilege('authenticated', 'public.cozinha_mover_rodada(text, integer, text, text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.cozinha_mover_rodada(text, integer, text, text)', 'EXECUTE'), '3. só quem está logado chama a função');
SELECT teste.conferir((SELECT count(*) = 7 AND bool_and(NOT has_function_privilege('authenticated', p.oid, 'EXECUTE') AND NOT has_function_privilege('anon', p.oid, 'EXECUTE'))
    FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('cozinha_itens_da_comanda', 'cozinha_assinatura', 'cozinha_rodada_inicial',
      'cozinha_conferir_rodadas', 'cozinha_rodada_em', 'comanda_rodadas_so_pelo_banco', 'comanda_rodadas_da_cozinha')),
  '3. as funções de dentro ninguém chama pela API');
ROLLBACK;

-- ── 4. A aba com a versão antiga ───────────────────────────────────
BEGIN;
SELECT teste.loja141();
UPDATE public.pending SET items = items || '[{"uid":"b","id":7,"name":"Batata","qty":2}]'::jsonb WHERE id = 'c141';
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario141('caixa', :A, 'c1410000-0000-0000-0000-000000000002');
SELECT teste.mover141('c141', 1, 'aguardando', 'em_preparo'), teste.mover141('c141', 1, 'em_preparo', 'pronto');
SELECT teste.conferir(teste.situacao141('c141') = 'aguardando', '4. com uma rodada pronta e outra na fila, a aba antiga vê Aguardando');
SELECT teste.conferir(teste.aba_antiga141('c141', 'aguardando', 'em_preparo') = 'em_preparo' AND teste.rodadas141('c141') = '1 pronto a=1 | 2 em_preparo b=2',
  '4. Iniciar na aba antiga começa a rodada que estava na fila, e só ela');
SELECT teste.conferir(teste.rodada141('c141', 2) ->> 'em_preparo_por' = 'Bea', '4. com quem começou');
SELECT teste.conferir(teste.aba_antiga141('c141', 'aguardando', 'em_preparo') IS NULL, '4. a proteção antiga contra duas estações continua valendo');
SELECT teste.conferir(teste.aba_antiga141('c141', 'em_preparo', 'pronto') = 'pronto' AND teste.rodadas141('c141') = '1 pronto a=1 | 2 pronto b=2',
  '4. e Pronto na aba antiga termina');
SELECT teste.conferir((SELECT p.pronto_em = now() AND p.em_preparo_em = now() FROM public.pending p WHERE id = 'c141'), '4. as horas que a aba antiga lê ficam na comanda');
SELECT teste.mover141('c141', 2, 'pronto', 'em_preparo');
SELECT teste.conferir(teste.situacao141('c141') = 'em_preparo'
  AND (SELECT p.pronto_em IS NULL AND p.em_preparo_em = now() FROM public.pending p WHERE id = 'c141'), '4. voltar um passo na tela nova volta na antiga');
RESET ROLE;
ROLLBACK;

-- ── 5. Cancelar ────────────────────────────────────────────────────
BEGIN;
SELECT teste.loja141();
UPDATE public.pending SET items = '[{"uid":"a","id":101,"name":"Hambúrguer","price":30,"qty":3},{"uid":"b","id":7,"name":"Batata","price":12,"qty":1}]' WHERE id = 'c141';
UPDATE public.pending SET items = items || '[{"uid":"c","id":9,"name":"Suco","price":9,"qty":1}]'::jsonb WHERE id = 'c141';
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario141('gerente', :A, 'c1410000-0000-0000-0000-000000000003');
SELECT teste.conferir(teste.rodadas141('c141') = '1 aguardando a=1 | 2 aguardando a=2 b=1 | 3 aguardando c=1', '5. a quantidade que subiu é da rodada nova');
SELECT teste.mover141('c141', 1, 'aguardando', 'em_preparo');
SELECT teste.conferir((public.cancelar_itens_comanda('c141', '[{"uid":"a","qty":1}]', 'cliente desistiu', 'senha-do-gil-141') ->> 'cancelado')::boolean,
  '5. o gerente cancela um dos três hambúrgueres');
SELECT teste.conferir(teste.rodadas141('c141') = '1 em_preparo a=1 | 2 aguardando a=1 b=1 | 3 aguardando c=1',
  '5. sai o que ainda estava na fila, e não o que já está em preparo');
SELECT teste.conferir((public.cancelar_itens_comanda('c141', '[{"uid":"a","qty":2},{"uid":"c","qty":1}]', 'cliente desistiu', 'senha-do-gil-141') ->> 'cancelado')::boolean, '5. cancela o resto');
SELECT teste.conferir(teste.rodadas141('c141') = '1 em_preparo | 2 aguardando b=1 | 3 aguardando', '5. a rodada sem item fica vazia, e o número das outras não muda');
SELECT teste.conferir(teste.situacao141('c141') = 'aguardando' AND NOT teste.mover141('c141', 1, 'em_preparo', 'pronto'),
  '5. rodada vazia não conta na situação da comanda nem avança');
-- A tela que ainda não soube do cancelamento toca na rodada vazia: com a lista de
-- itens velha, o que acabaram de cancelar apareceria como rodada nova.
SELECT teste.conferir((SELECT r ->> 'moveu' = 'false' AND r -> 'situacao' = 'null'::jsonb AND r -> 'items' = p.items
                         FROM public.pending p, public.cozinha_mover_rodada('c141', 3, 'aguardando', 'em_preparo') r WHERE p.id = 'c141'),
  '5. a resposta diz que não sobrou nada na rodada, e leva a lista de itens já sem os cancelados');
SELECT teste.conferir((SELECT r ->> 'moveu' = 'true' AND r -> 'items' = p.items
                         FROM public.pending p, public.cozinha_mover_rodada('c141', 2, 'aguardando', 'em_preparo') r WHERE p.id = 'c141')
  AND teste.mover141('c141', 2, 'em_preparo', 'aguardando'), '5. também quando a rodada avança com o que sobrou');
SELECT teste.lancar141('c141', ARRAY['a','b','c'], (SELECT items || '[{"uid":"d","id":9,"name":"Suco","price":9,"qty":1}]'::jsonb FROM public.pending WHERE id = 'c141'));
SELECT teste.conferir(teste.rodadas141('c141') = '1 em_preparo | 2 aguardando b=1 | 3 aguardando | 4 aguardando d=1', '5. o próximo lançamento é a 4ª rodada');
SELECT public.cancelar_comanda('c141', 'mesa foi embora', 'senha-do-gil-141');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.pending WHERE id = 'c141'), '5. cancelar a comanda inteira continua funcionando');
RESET ROLE;
ROLLBACK;

-- ── 6. Transferir (acoesTransferencia.js) ──────────────────────────
BEGIN;
SELECT teste.loja141();
UPDATE public.pending SET items = '[{"uid":"a","id":101,"name":"Hambúrguer","price":30,"qty":3,"launched_at":"2026-12-22T20:00:00.000Z"},
  {"uid":"b","id":7,"name":"Batata","price":12,"qty":1,"launched_at":"2026-12-22T20:00:00.000Z"}]' WHERE id = 'c141';
UPDATE public.pending SET cozinha_rodadas = public.cozinha_rodada_inicial(items, 'aguardando', now(), NULL, NULL) WHERE id = 'c141';
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario141('caixa', :A, 'c1410000-0000-0000-0000-000000000002');
SELECT teste.mover141('c141', 1, 'aguardando', 'em_preparo'), teste.mover141('c141', 1, 'em_preparo', 'pronto');
RESET ROLE;
SELECT teste.envelhecer141('c141', 20);
SET LOCAL ROLE authenticated;
SELECT teste.lancar141('c141', ARRAY['a','b'], (SELECT items || '[{"uid":"c","id":9,"name":"Suco","price":9,"qty":1,"launched_at":"2026-12-22T20:30:00.000Z"}]'::jsonb FROM public.pending WHERE id = 'c141'));
-- Comanda nova: nasce com 1 hambúrguer (pronto) e o suco (na fila), com uid novo.
INSERT INTO public.pending (id, comanda, items) VALUES ('d141', '6', '[{"uid":"a2","id":101,"name":"Hambúrguer","price":30,"qty":1,"launched_at":"2026-12-22T20:00:00.000Z"},
  {"uid":"c2","id":9,"name":"Suco","price":9,"qty":1,"launched_at":"2026-12-22T20:30:00.000Z"}]');
SELECT teste.conferir(teste.rodadas141('d141') = '1 pronto a2=1 | 2 aguardando c2=1', '6. na comanda nova o que já estava pronto continua pronto e o que faltava continua na fila');
SELECT teste.conferir((teste.rodada141('d141', 1) ->> 'pronto_em')::timestamptz = now() - interval '20 minutes', '6. com as horas que já tinha');
SELECT teste.conferir(NOT teste.rodada141('d141', 1) ?| ARRAY['em_preparo_por', 'pronto_por'] AND teste.rodada141('c141', 1) ->> 'pronto_por' = 'Bea',
  '6. e sem o nome da Bea, que não mexeu nesta comanda: ele fica na de origem');
SELECT teste.lancar141('c141', ARRAY['a','b','c'], '[{"uid":"a","id":101,"name":"Hambúrguer","price":30,"qty":2,"launched_at":"2026-12-22T20:00:00.000Z"},{"uid":"b","id":7,"name":"Batata","price":12,"qty":1,"launched_at":"2026-12-22T20:00:00.000Z"}]');
SELECT teste.conferir(teste.rodadas141('c141') = '1 pronto a=2 b=1 | 2 aguardando', '6. e a origem fica com o resto');
-- Destino que já tinha o produto: a quantidade da linha sobe, sem uid novo.
INSERT INTO public.pending (id, comanda, items) VALUES ('e141', '7', '[{"uid":"e","id":101,"name":"Hambúrguer","price":30,"qty":1,"launched_at":"2026-12-22T20:50:00.000Z"}]');
SELECT teste.mover141('e141', 1, 'aguardando', 'em_preparo');
SELECT teste.lancar141('e141', ARRAY['e'], '[{"uid":"e","id":101,"name":"Hambúrguer","price":30,"qty":3,"launched_at":"2026-12-22T20:50:00.000Z"}]');
SELECT teste.conferir(teste.rodadas141('e141') = '1 em_preparo e=1 | 2 pronto e=2', '6. os dois prontos que entraram na linha de um em preparo não voltam para a fila');
-- O que veio pronto volta um passo e fica pronto de novo aqui: quem terminou assina
-- o que fez, e não o começo, que foi na outra comanda.
SELECT teste.mover141('e141', 2, 'pronto', 'em_preparo'), teste.mover141('e141', 2, 'em_preparo', 'pronto');
SELECT teste.conferir(teste.rodada141('e141', 2) ->> 'pronto_por' = 'Bea' AND NOT teste.rodada141('e141', 2) ? 'em_preparo_por'
  AND (teste.rodada141('e141', 2) ->> 'em_preparo_em')::timestamptz = now() - interval '20 minutes', '6. quem termina aqui o que começou na outra comanda só assina o fim');
SELECT teste.lancar141('c141', ARRAY['a','b'], '[{"uid":"b","id":7,"name":"Batata","price":12,"qty":1,"launched_at":"2026-12-22T20:00:00.000Z"}]');
-- O contrário: o que falta fazer entra na linha de um que já está pronto.
INSERT INTO public.pending (id, comanda, items) VALUES ('f141', '8', '[{"uid":"f","id":7,"name":"Batata","price":12,"qty":4,"launched_at":"2026-12-22T21:00:00.000Z"}]');
SELECT teste.lancar141('c141', ARRAY['b'], '[{"uid":"b","id":7,"name":"Batata","price":12,"qty":5,"launched_at":"2026-12-22T20:00:00.000Z"}]');
SELECT teste.conferir(teste.rodadas141('c141') = '1 pronto b=1 | 2 aguardando | 3 aguardando b=4', '6. o que falta fazer nunca fica escondido no cartão pronto');
-- Item com escolha diferente não é o mesmo produto.
INSERT INTO public.pending (id, comanda, items) VALUES
  ('h141', '12', '[{"uid":"h","id":55,"name":"Pizza","qty":1,"combo":{"escolhas":[{"produtoId":1,"nome":"Calabresa","qtd":1}]}}]'),
  ('i141', '13', '[{"uid":"i","id":55,"name":"Pizza","qty":1,"combo":{"escolhas":[{"produtoId":2,"nome":"Marguerita","qtd":1}]}}]');
SELECT teste.mover141('h141', 1, 'aguardando', 'em_preparo'), teste.mover141('h141', 1, 'em_preparo', 'pronto');
UPDATE public.pending SET items = jsonb_set(items, '{0,qty}', '2') WHERE id = 'i141';
SELECT teste.conferir(teste.rodadas141('i141') = '1 aguardando i=1 | 2 aguardando i=1', '6. a pizza pronta de outro sabor não faz a deste sabor parecer pronta');
RESET ROLE;
-- A cópia de outro estabelecimento não conta.
UPDATE public.pending SET tenant_id = :B WHERE id = 'd141';
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario141('caixa', :A, 'c1410000-0000-0000-0000-000000000002');
INSERT INTO public.pending (id, comanda, items) VALUES ('g141', '9', '[{"uid":"a9","id":101,"name":"Hambúrguer","price":30,"qty":1,"launched_at":"2026-12-22T20:00:00.000Z"}]');
SELECT teste.conferir(teste.rodadas141('g141') = '1 aguardando a9=1', '6. a origem só é procurada no próprio estabelecimento');
RESET ROLE;
ROLLBACK;

-- O app soma numa linha só do destino o que veio de lançamentos diferentes
-- (acoesTransferencia.js), então a quantidade que entra pode ser maior que a de
-- cada linha da origem, e parte pronta, parte por fazer. A mesa 7 não tem nada
-- com a transferência: os hambúrgueres prontos dela não podem emprestar a situação.
BEGIN;
SELECT teste.loja141();
DELETE FROM public.pending WHERE id = 'c141';
SELECT teste.mesa141('p5141', jsonb_build_array(teste.burguer141('a1', 3), teste.burguer141('a2', 1, '20:30')), 'pronto {"a1":3}', 'aguardando {"a2":1}');
SELECT teste.mesa141('p6141', jsonb_build_array(teste.burguer141('b1', 1, '19:00')), 'pronto {"b1":1}');
SELECT teste.mesa141('p7141', jsonb_build_array(teste.burguer141('g1', 4, '19:30')), 'pronto {"g1":4}');
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario141('caixa', :A, 'c1410000-0000-0000-0000-000000000002');
SELECT teste.lancar141('p6141', ARRAY['b1'], jsonb_build_array(teste.burguer141('b1', 5, '19:00')));
DELETE FROM public.pending WHERE id = 'p5141';
SELECT teste.conferir(teste.rodadas141('p6141') = '1 pronto b1=1 | 2 pronto b1=3 | 3 aguardando b1=1' AND teste.a_fazer141(101) = 1,
  '6. juntar a mesa inteira: o hambúrguer que faltava continua por fazer, e os três prontos continuam prontos');
RESET ROLE;
ROLLBACK;

BEGIN;
SELECT teste.loja141();
DELETE FROM public.pending WHERE id = 'c141';
SELECT teste.mesa141('p5141', jsonb_build_array(teste.burguer141('a1', 1), teste.burguer141('a2', 1, '20:30')), 'aguardando {"a1":1}', 'em_preparo {"a2":1}');
SELECT teste.mesa141('p6141', jsonb_build_array(teste.burguer141('b1', 1, '19:00')), 'pronto {"b1":1}');
SELECT teste.mesa141('p7141', jsonb_build_array(teste.burguer141('g1', 2, '19:30')), 'pronto {"g1":2}');
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario141('caixa', :A, 'c1410000-0000-0000-0000-000000000002');
SELECT teste.lancar141('p6141', ARRAY['b1'], jsonb_build_array(teste.burguer141('b1', 3, '19:00')));
DELETE FROM public.pending WHERE id = 'p5141';
SELECT teste.conferir(teste.rodadas141('p6141') = '1 pronto b1=1 | 2 aguardando b1=1 | 3 em_preparo b1=1' AND teste.a_fazer141(101) = 2,
  '6. dois por fazer, de dois lançamentos, não viram prontos por causa de outra mesa');
SELECT teste.conferir((teste.rodada141('p6141', 2) ->> 'chegou_em')::timestamptz = now() - interval '50 minutes', '6. e a espera continua contando de quando o pedido chegou');
RESET ROLE;
ROLLBACK;

BEGIN;
SELECT teste.loja141();
DELETE FROM public.pending WHERE id = 'c141';
SELECT teste.mesa141('p5141', jsonb_build_array(teste.burguer141('a1', 3), teste.burguer141('a2', 1, '20:30')), 'pronto {"a1":3}', 'aguardando {"a2":1}');
SELECT teste.mesa141('p6141', '[{"uid":"s","id":9,"name":"Suco","qty":1}]', 'pronto {"s":1}');
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario141('caixa', :A, 'c1410000-0000-0000-0000-000000000002');
-- A linha nova leva o launched_at da primeira, e a quantidade das duas.
SELECT teste.lancar141('p6141', ARRAY['s'], (SELECT items || teste.burguer141('n1', 2) FROM public.pending WHERE id = 'p6141'));
SELECT teste.lancar141('p5141', ARRAY['a1', 'a2'], jsonb_build_array(teste.burguer141('a1', 2)));
SELECT teste.conferir(teste.rodadas141('p6141') = '1 pronto s=1 | 2 pronto n1=1 | 3 aguardando n1=1' AND teste.rodadas141('p5141') = '1 pronto a1=2 | 2 aguardando'
  AND teste.a_fazer141(101) = 1, '6. um pronto e um por fazer somados numa linha nova chegam um pronto e um por fazer');
RESET ROLE;
ROLLBACK;

-- Quando dá para saber a linha, o pronto não volta para a fila por causa do que
-- falta do mesmo produto: na comanda nova o app não soma, e uma unidade só é de
-- uma linha só.
BEGIN;
SELECT teste.loja141();
DELETE FROM public.pending WHERE id = 'c141';
SELECT teste.mesa141('p5141', jsonb_build_array(teste.burguer141('a1', 3), teste.burguer141('a2', 1, '20:30')), 'pronto {"a1":3}', 'aguardando {"a2":1}');
SELECT teste.mesa141('p6141', '[{"uid":"s","id":9,"name":"Suco","qty":1}]', 'pronto {"s":1}');
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario141('caixa', :A, 'c1410000-0000-0000-0000-000000000002');
SAVEPOINT antes;
INSERT INTO public.pending (id, comanda, items) VALUES ('p8141', '8', jsonb_build_array(teste.burguer141('m1', 2), teste.burguer141('m2', 1, '20:30')));
SELECT teste.conferir(teste.rodadas141('p8141') = '1 pronto m1=2 | 2 aguardando m2=1', '6. na comanda nova, cada linha chega como estava');
ROLLBACK TO antes;
SELECT teste.lancar141('p6141', ARRAY['s'], (SELECT items || teste.burguer141('n1', 1) FROM public.pending WHERE id = 'p6141'));
SELECT teste.conferir(teste.rodadas141('p6141') = '1 pronto s=1 | 2 pronto n1=1', '6. um hambúrguer pronto que vai sozinho chega pronto');
RESET ROLE;
ROLLBACK;

BEGIN;
SELECT teste.loja141();
DELETE FROM public.pending WHERE id = 'c141';
SELECT teste.mesa141('p5141', jsonb_build_array(teste.burguer141('a1', 1), teste.burguer141('a2', 1, '20:30')), 'pronto {"a1":1}', 'pronto {"a2":1}');
SELECT teste.mesa141('p6141', '[{"uid":"s","id":9,"name":"Suco","qty":1}]', 'pronto {"s":1}');
SELECT teste.mesa141('p7141', jsonb_build_array(teste.burguer141('b1', 1, '19:00')), 'pronto {"b1":1}');
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario141('caixa', :A, 'c1410000-0000-0000-0000-000000000002');
SELECT teste.lancar141('p6141', ARRAY['s'], (SELECT items || teste.burguer141('n1', 2) FROM public.pending WHERE id = 'p6141'));
SELECT teste.conferir(teste.situacao141('p6141') = 'pronto' AND teste.a_fazer141(101) = 0, '6. dois prontos, de dois lançamentos, chegam prontos na comanda que não tinha o produto');
SELECT teste.lancar141('p7141', ARRAY['b1'], jsonb_build_array(teste.burguer141('b1', 3, '19:00')));
SELECT teste.conferir(teste.situacao141('p7141') = 'pronto' AND teste.a_fazer141(101) = 0, '6. e na que já tinha');
RESET ROLE;
ROLLBACK;

-- O mesmo item, do jeito que o app compara (mesmoItemDeVenda): o produto, o combo
-- e as escolhas em qualquer ordem. Nome e preço que mudaram no cadastro não contam.
BEGIN;
SELECT teste.loja141();
DELETE FROM public.pending WHERE id = 'c141';
SELECT teste.mesa141('p5141', '[{"uid":"a1","id":55,"name":"Pizza","qty":3,"launched_at":"2026-12-22T20:00:00.000Z","combo":{"escolhas":[{"produtoId":1,"nome":"Calabresa","qtd":1,"preco":0},{"produtoId":2,"nome":"Marguerita","qtd":1,"preco":0}]}},
  {"uid":"a2","id":55,"name":"Pizza grande","qty":1,"launched_at":"2026-12-22T20:30:00.000Z","combo":{"escolhas":[{"produtoId":2,"nome":"Marguerita","qtd":1,"preco":3},{"produtoId":1,"nome":"Calabresa","qtd":1,"preco":0}]}}]',
  'pronto {"a1":3}', 'aguardando {"a2":1}');
SELECT teste.mesa141('p6141', '[{"uid":"s","id":9,"name":"Suco","qty":1}]', 'pronto {"s":1}');
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario141('caixa', :A, 'c1410000-0000-0000-0000-000000000002');
SELECT teste.lancar141('p6141', ARRAY['s'], (SELECT d.items || (o.items -> 0 || '{"uid":"n1","qty":2}'::jsonb) FROM public.pending d, public.pending o WHERE d.id = 'p6141' AND o.id = 'p5141'));
SELECT teste.conferir(teste.a_fazer141(55) = 2 AND teste.rodadas141('p6141') = '1 pronto s=1 | 2 pronto n1=1 | 3 aguardando n1=1', '6. a pizza com os mesmos sabores em outra ordem, e o nome novo, é o mesmo item que o app somou');
RESET ROLE;
-- A comanda de origem que ficou sem rodada (a parte da cozinha falhou) conta como por fazer.
ALTER TABLE public.pending DISABLE TRIGGER USER;
UPDATE public.pending SET cozinha_rodadas = NULL, items = jsonb_build_array(teste.burguer141('a1', 1)) WHERE id = 'p5141';
ALTER TABLE public.pending ENABLE TRIGGER USER;
SELECT teste.mesa141('p7141', jsonb_build_array(teste.burguer141('g1', 4, '19:30')), 'pronto {"g1":4}');
SELECT teste.mesa141('p9141', jsonb_build_array(teste.burguer141('b1', 1, '19:00')), 'pronto {"b1":1}');
SET LOCAL ROLE authenticated;
SELECT teste.lancar141('p9141', ARRAY['b1'], jsonb_build_array(teste.burguer141('b1', 2, '19:00')));
SELECT teste.conferir(teste.rodadas141('p9141') = '1 pronto b1=1 | 2 aguardando b1=1', '6. o item que está sem rodada na origem conta como por fazer');
RESET ROLE;
ROLLBACK;

-- ── 7. Item sem uid ────────────────────────────────────────────────
BEGIN;
SELECT teste.loja141();
-- O pedido do delivery de verdade, pela função pública do cardápio.
INSERT INTO public.config_delivery (tenant_id, aberto, horario, pedido_minimo, faixas_taxa, fuso)
VALUES (:A, true, '{}'::jsonb, 0, '[{"tipo":"bairro","bairro":"Centro","taxa":4}]'::jsonb, 'America/Sao_Paulo')
ON CONFLICT (tenant_id) DO UPDATE SET aberto = true, horario = '{}'::jsonb, pedido_minimo = 0, faixas_taxa = excluded.faixas_taxa, espelhar_desabilitado = false;
INSERT INTO public.products (id, name, price, category, tenant_id) VALUES (14101, 'Prato 141', 30, 'Pratos 141', :A), (14102, 'Batata 141', 12, 'Pratos 141', :A);
INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel) VALUES (:A, 14101, true), (:A, 14102, true)
ON CONFLICT DO NOTHING;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SELECT public.criar_pedido_delivery('loja-a', '{"cliente":{"nome":"Bia","telefone":"51999990141"},"entrega":{"tipo":"entrega","bairro":"Centro","endereco":"Rua X, 10","cidade":"Porto Alegre"},
  "pagamento":{"forma":"pix"},"itens":[{"produto_id":14101,"qtd":2,"obs":"sem sal"},{"produto_id":14102,"qtd":1}]}'::jsonb) IS NOT NULL AS pediu;
RESET ROLE;
UPDATE public.pending SET id = 'dlv141' WHERE id LIKE 'dlv\_%' AND created_at = now();
SELECT teste.conferir(teste.rodadas141('dlv141') = '1 aguardando #0=2 #1=1', '7. o pedido do delivery entra na cozinha, com os itens pela posição');
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario141('caixa', :A, 'c1410000-0000-0000-0000-000000000002');
SELECT teste.mover141('dlv141', 1, 'aguardando', 'em_preparo');
-- O caixa acrescenta um item: o app dá uid a todos e regrava a lista.
SELECT teste.lancar141('dlv141', ARRAY[]::text[], (SELECT jsonb_set(jsonb_set(items, '{0,uid}', '"u0"'), '{1,uid}', '"u1"') || '[{"uid":"u2","id":9,"name":"Suco","price":9,"qty":1}]'::jsonb
  FROM public.pending WHERE id = 'dlv141'));
SELECT teste.conferir(teste.rodadas141('dlv141') = '1 em_preparo u0=2 u1=1 | 2 aguardando u2=1', '7. o item que ganhou uid continua em preparo, e só o acréscimo entra na fila');
-- Comanda antiga: dois itens iguais sem uid, e o primeiro sai da lista.
INSERT INTO public.pending (id, comanda, items) VALUES ('v141', '10', '[{"name":"Água","price":5,"qty":1},{"name":"Café","price":6,"qty":1},{"name":"Café","price":6,"qty":2}]');
SELECT teste.mover141('v141', 1, 'aguardando', 'em_preparo');
UPDATE public.pending SET items = '[{"name":"Café","price":6,"qty":1},{"name":"Café","price":6,"qty":2}]' WHERE id = 'v141';
SELECT teste.conferir(teste.rodadas141('v141') = '1 em_preparo #0=1 #1=2', '7. sem uid, o item é reconhecido pelo conteúdo quando a posição muda');
SELECT teste.como_funcionario141('gerente', :A, 'c1410000-0000-0000-0000-000000000003');
SELECT public.cancelar_itens_comanda('v141', '[{"indice":1,"name":"Café","price":6,"qty":1}]', 'veio frio', 'senha-do-gil-141');
SELECT teste.conferir((SELECT teste.rodadas141('v141') = format('1 em_preparo #0=1 %s=1', items -> 1 ->> 'uid') FROM public.pending WHERE id = 'v141'),
  '7. cancelar uma parte de um item sem uid deixa o resto em preparo');
RESET ROLE;
ROLLBACK;

-- ── 8. Lançado sem internet ────────────────────────────────────────
BEGIN;
SELECT teste.loja141();
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario141('garcom', :A, 'c1410000-0000-0000-0000-000000000001');
-- A fila sobe com upsert que não regrava a comanda que já chegou (regravarComanda).
INSERT INTO public.pending (id, comanda, items) VALUES ('o141', '11', format('[{"uid":"o","name":"Prato","qty":1,"launched_at":"%s"}]', to_char(now() - interval '50 minutes', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))::jsonb)
ON CONFLICT (id) DO NOTHING;
SELECT teste.conferir((teste.rodada141('o141', 1) ->> 'chegou_em')::timestamptz = now(), '8. para a cozinha conta a hora em que o pedido chegou, e não a do celular');
SELECT teste.como_funcionario141('caixa', :A, 'c1410000-0000-0000-0000-000000000002');
SELECT teste.mover141('o141', 1, 'aguardando', 'em_preparo');
INSERT INTO public.pending (id, comanda, items) VALUES ('o141', '11', '[{"uid":"o","name":"Prato","qty":1}]') ON CONFLICT (id) DO NOTHING;
SELECT teste.conferir(teste.rodadas141('o141') = '1 em_preparo o=1', '8. reenviar a mesma comanda não mexe na rodada que a cozinha já começou');
RESET ROLE;
ROLLBACK;

-- ── 9. A falha da cozinha nunca impede a venda ─────────────────────
BEGIN;
SELECT teste.loja141();
CREATE OR REPLACE FUNCTION public.cozinha_itens_da_comanda(p_items jsonb) RETURNS TABLE (ord integer, chave text, item jsonb, qtd numeric)
  LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'quebrou de propósito'; END $$;
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario141('garcom', :A, 'c1410000-0000-0000-0000-000000000001');
SELECT teste.conferir(teste.recusa141($q$ SELECT teste.lancar141('c141', ARRAY['a'], '[{"uid":"a","id":101,"name":"Hambúrguer","qty":1},{"uid":"b","name":"Batata","qty":2}]') $q$) IS NULL, '9. com a parte da cozinha quebrada, o lançamento não é recusado');
SELECT teste.conferir((SELECT jsonb_array_length(items) = 2 FROM public.pending WHERE id = 'c141'), '9. e fica gravado');
SELECT teste.conferir(teste.recusa141($q$ INSERT INTO public.pending (id, comanda, items) VALUES ('n141', '12', '[{"uid":"n","name":"Prato","qty":1}]') $q$) IS NULL, '9. a comanda nova não é recusada');
SELECT teste.conferir((SELECT cozinha_rodadas IS NULL FROM public.pending WHERE id = 'n141'), '9. e nasce sem rodada, para a próxima gravação conferir');
RESET ROLE;
SELECT teste.conferir(teste.rodadas141('c141') = '1 aguardando a=1', '9. as rodadas ficam como estavam');
CREATE OR REPLACE FUNCTION public.cozinha_itens_da_comanda(p_items jsonb) RETURNS TABLE (ord integer, chave text, item jsonb, qtd numeric)
  LANGUAGE sql AS $$ SELECT (t.o - 1)::int, t.e ->> 'uid', t.e, (t.e ->> 'qty')::numeric FROM jsonb_array_elements(p_items) WITH ORDINALITY t(e, o) $$;
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario141('caixa', :A, 'c1410000-0000-0000-0000-000000000002');
SELECT teste.conferir(teste.mover141('c141', 2, 'aguardando', 'em_preparo') AND teste.rodadas141('c141') = '1 aguardando a=1 | 2 em_preparo b=2',
  '9. o item que ficou sem rodada, que a tela mostra como a próxima, avança com um toque');
SELECT teste.conferir(teste.mover141('n141', 1, 'aguardando', 'em_preparo') AND teste.rodadas141('n141') = '1 em_preparo n=1', '9. e a comanda que ficou sem nenhuma também');
RESET ROLE;
ROLLBACK;

-- ── 10. A transição ────────────────────────────────────────────────
BEGIN;
SELECT teste.loja141();
ALTER TABLE public.pending DISABLE TRIGGER USER;
INSERT INTO public.pending (id, comanda, items, status_cozinha, created_at, em_preparo_em, pronto_em, tenant_id) VALUES
  ('t1141', '21', '[{"uid":"t1","name":"Prato","qty":2}]', 'aguardando', now() - interval '9 minutes', NULL, NULL, :A),
  ('t2141', '22', '[{"uid":"t2","name":"Prato","qty":1},{"uid":"tc","name":"Suco","qty":1,"cancelado":true},{"uid":"tb","name":"Chopp","qty":1,"produzivel":false}]', 'em_preparo', now() - interval '20 minutes', now() - interval '8 minutes', NULL, :A),
  ('t3141', '23', '[{"name":"Prato","qty":1}]', 'pronto', now() - interval '40 minutes', now() - interval '30 minutes', now() - interval '5 minutes', :A),
  ('t4141', '24', '[]', 'aguardando', now() - interval '1 minute', NULL, NULL, :B);
UPDATE public.pending SET cozinha_rodadas = NULL WHERE id LIKE 't_141';
ALTER TABLE public.pending ENABLE TRIGGER USER;
\o /dev/null
\i :raiz/supabase/migrations/20270311_cozinha_por_rodada.sql
\o
SELECT teste.conferir(teste.rodadas141('t1141') = '1 aguardando t1=2' AND teste.rodadas141('t2141') = '1 em_preparo t2=1'
  AND teste.rodadas141('t3141') = '1 pronto #0=1' AND teste.rodadas141('t4141') = '(nenhuma)', '10. a migration leva a situação da comanda para os itens dela');
SELECT teste.conferir((SELECT string_agg(status_cozinha, ' ' ORDER BY id) = 'aguardando em_preparo pronto' FROM public.pending WHERE id IN ('t1141', 't2141', 't3141')), '10. e a comanda continua na mesma situação');
SELECT teste.conferir((teste.rodada141('t1141', 1) ->> 'chegou_em')::timestamptz = now() - interval '9 minutes'
  AND (teste.rodada141('t2141', 1) ->> 'em_preparo_em')::timestamptz = now() - interval '8 minutes'
  AND (teste.rodada141('t3141', 1) ->> 'pronto_em')::timestamptz = now() - interval '5 minutes', '10. com o tempo que já corria');
SELECT teste.conferir(teste.rodadas141('c141') = '1 aguardando a=1', '10. aplicar de novo não mexe em quem já tem rodada');
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario141('garcom', :A, 'c1410000-0000-0000-0000-000000000001');
SELECT teste.lancar141('t3141', ARRAY[]::text[], '[{"uid":"t3","name":"Prato","qty":1},{"uid":"t5","name":"Pudim","qty":1}]');
SELECT teste.conferir(teste.rodadas141('t3141') = '1 pronto t3=1 | 2 aguardando t5=1', '10. a comanda antiga pronta que pede mais já ganha a 2ª rodada');
RESET ROLE;
ROLLBACK;

-- ── 11. A comanda que sai ──────────────────────────────────────────
BEGIN;
SELECT teste.loja141();
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario141('caixa', :A, 'c1410000-0000-0000-0000-000000000002');
SELECT teste.mover141('c141', 1, 'aguardando', 'em_preparo');
DELETE FROM public.pending WHERE id = 'c141';
SELECT teste.conferir((SELECT dados -> 'cozinha_rodadas' -> 0 ->> 'em_preparo_por' = 'Bea' FROM public.comandas_arquivadas WHERE id = 'c141'),
  '11. a comanda paga com item em preparo sai do painel, e o arquivo guarda quem começou e a hora');
RESET ROLE;
SELECT teste.conferir((SELECT string_agg(tgname, ',' ORDER BY tgname) FROM pg_trigger WHERE tgrelid = 'public.pending'::regclass AND NOT tgisinternal AND tgname LIKE 'pending_c%')
  = 'pending_cancelamento_so_pela_funcao,pending_cozinha_1_so_pelo_banco,pending_cozinha_2_rodadas', '11. os gatilhos rodam nesta ordem');
ROLLBACK;

-- ── 12. O que não vai para a cozinha preparar ──────────────────────
-- O produto com "Vai para a cozinha preparar" desligado leva produzivel = false
-- no item. Cada chopp lançado depois virava um cartão novo na fila da cozinha.
BEGIN;
SELECT teste.loja141();
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario141('caixa', :A, 'c1410000-0000-0000-0000-000000000002');
SELECT teste.mover141('c141', 1, 'aguardando', 'em_preparo'), teste.mover141('c141', 1, 'em_preparo', 'pronto');
SELECT teste.lancar141('c141', NULL, (SELECT items || '[{"uid":"z1","id":90,"name":"Chopp","price":12,"qty":1,"produzivel":false}]'::jsonb FROM public.pending WHERE id = 'c141'));
SELECT teste.lancar141('c141', NULL, (SELECT items || '[{"uid":"z2","id":90,"name":"Chopp","price":12,"qty":2,"produzivel":false}]'::jsonb FROM public.pending WHERE id = 'c141'));
SELECT teste.conferir(teste.rodadas141('c141') = '1 pronto a=1' AND teste.situacao141('c141') = 'pronto', '12. o chopp lançado depois não vira rodada, e a comanda pronta continua pronta');
SELECT teste.lancar141('c141', NULL, (SELECT items || '[{"uid":"b","id":7,"name":"Batata","qty":1,"produzivel":true},{"uid":"z3","id":90,"name":"Chopp","qty":1,"produzivel":false}]'::jsonb FROM public.pending WHERE id = 'c141'));
SELECT teste.conferir(teste.rodadas141('c141') = '1 pronto a=1 | 2 aguardando b=1' AND teste.situacao141('c141') = 'aguardando', '12. o próximo prato é a 2ª rodada, sem contar os lançamentos de bebida');
SELECT teste.conferir((SELECT jsonb_array_length(items) = 5 FROM public.pending WHERE id = 'c141'), '12. e a comanda fica com tudo o que foi lançado');
INSERT INTO public.pending (id, comanda, items) VALUES ('z141', '30', '[{"uid":"z","id":90,"name":"Chopp","qty":2,"produzivel":false}]'), ('y141', '31', '[]');
SELECT teste.conferir(teste.rodadas141('z141') = '(nenhuma)' AND teste.situacao141('z141') = 'pronto', '12. a comanda só de bebida não espera nada da cozinha');
SELECT teste.conferir(teste.situacao141('y141') = 'aguardando', '12. e a comanda aberta sem item continua como sempre nasceu');
RESET ROLE;
-- A que já estava aberta quando a migration entrou: a aba antiga ainda a mostra na fila.
ALTER TABLE public.pending DISABLE TRIGGER USER;
UPDATE public.pending SET status_cozinha = 'aguardando' WHERE id = 'z141';
ALTER TABLE public.pending ENABLE TRIGGER USER;
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.aba_antiga141('z141', 'aguardando', 'em_preparo') = 'pronto', '12. na aba antiga ela sai da fila com um toque, sem ficar presa');
RESET ROLE;
ROLLBACK;

-- Quem lança não tira da cozinha o que ela já recebeu: a Gabi, sem a permissão
-- Cozinha, regrava o item com produzivel = false pela API.
BEGIN;
SELECT teste.loja141();
UPDATE public.users SET permissions = '{"cozinha": false}' WHERE id = 14101;
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario141('garcom', :A, 'c1410000-0000-0000-0000-000000000001');
SELECT teste.lancar141('c141', ARRAY['a'], (SELECT jsonb_set(items, '{0,produzivel}', 'false') FROM public.pending WHERE id = 'c141'));
SELECT teste.conferir(teste.rodadas141('c141') = '1 aguardando a=1' AND teste.situacao141('c141') = 'aguardando',
  '12. o item que já está na fila continua nela quando regravam com produzivel = false');
SELECT teste.lancar141('c141', ARRAY['a'], (SELECT jsonb_set(items, '{0,qty}', '3') || '[{"uid":"z","id":90,"name":"Chopp","qty":1,"produzivel":false}]'::jsonb FROM public.pending WHERE id = 'c141'));
SELECT teste.conferir(teste.rodadas141('c141') = '1 aguardando a=1 | 2 aguardando a=2', '12. também o que se acrescenta a ele, e só o item novo é filtrado');
INSERT INTO public.pending (id, comanda, items) VALUES ('w141', '32', '[{"id":101,"name":"Hambúrguer","qty":1}]');
UPDATE public.pending SET items = '[{"id":101,"name":"Hambúrguer","qty":1,"produzivel":false}]' WHERE id = 'w141';
SELECT teste.conferir(teste.rodadas141('w141') = '1 aguardando #0=1', '12. também o item do delivery, que não tem uid');
UPDATE public.pending SET items = '[{"uid":"w","id":101,"name":"Hambúrguer","qty":1,"produzivel":false}]' WHERE id = 'w141';
SELECT teste.conferir(teste.rodadas141('w141') = '1 aguardando w=1', '12. e continua quando ganha uid');
SELECT teste.como_funcionario141('caixa', :A, 'c1410000-0000-0000-0000-000000000002');
SELECT teste.conferir(teste.mover141('c141', 1, 'aguardando', 'em_preparo') AND teste.rodadas141('c141') = '1 em_preparo a=1 | 2 aguardando a=2', '12. e a cozinha avança como sempre');
RESET ROLE;
ROLLBACK;

-- ── 13. A falha erra para o lado de aparecer na fila ───────────────
-- A comanda é gravada mesmo com a conferência quebrada (bloco 9). Quem provocasse a
-- falha, com uma quantidade de milhares de casas decimais, gravava a comanda já
-- pronta, sem ninguém preparar, e a cozinha não conseguia mais avançá-la.
BEGIN;
SELECT teste.loja141();
UPDATE public.users SET permissions = '{"cozinha": false}' WHERE id = 14101;
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario141('garcom', :A, 'c1410000-0000-0000-0000-000000000001');
INSERT INTO public.pending (id, comanda, items, status_cozinha, em_preparo_em, pronto_em)
VALUES ('k141', '40', jsonb_build_array(jsonb_build_object('uid', 'k', 'name', 'Prato', 'qty', '2.' || repeat('0', 20000) || '1'), '{"uid":"l","name":"Picanha","qty":0.3504}'::jsonb), 'pronto', now(), now());
SELECT teste.conferir(teste.rodadas141('k141') = '1 aguardando k=2 l=0.35' AND teste.situacao141('k141') = 'aguardando',
  '13. a quantidade com milhares de casas decimais não derruba a conferência');
UPDATE public.pending SET items = items || jsonb_build_array(jsonb_build_object('uid', 'm', 'name', 'Prato', 'qty', '1.' || repeat('9', 20000))), status_cozinha = 'pronto', pronto_em = now() WHERE id = 'c141';
SELECT teste.conferir(teste.rodadas141('c141') = '1 aguardando a=1 | 2 aguardando m=2' AND teste.situacao141('c141') = 'aguardando', '13. nem ao lançar');
SELECT teste.como_funcionario141('caixa', :A, 'c1410000-0000-0000-0000-000000000002');
SELECT teste.conferir(teste.mover141('k141', 1, 'aguardando', 'em_preparo') AND teste.mover141('k141', 1, 'em_preparo', 'pronto'), '13. e a cozinha avança essa comanda');
RESET ROLE;
-- Qualquer outra falha.
CREATE OR REPLACE FUNCTION public.cozinha_itens_da_comanda(p_items jsonb) RETURNS TABLE (ord integer, chave text, item jsonb, qtd numeric)
  LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'quebrou de propósito'; END $$;
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario141('garcom', :A, 'c1410000-0000-0000-0000-000000000001');
INSERT INTO public.pending (id, comanda, items, status_cozinha, em_preparo_em, pronto_em) VALUES ('k2141', '41', '[{"uid":"k","name":"Prato","qty":1}]', 'pronto', now(), now());
SELECT teste.conferir((SELECT p.status_cozinha = 'aguardando' AND p.em_preparo_em IS NULL AND p.pronto_em IS NULL FROM public.pending p WHERE id = 'k2141'),
  '13. com a conferência quebrada, a comanda que diz que está pronta nasce em Aguardando, sem hora de preparo');
-- A outra linha fica: desde a 20270521 o garçom não tira item já lançado.
UPDATE public.pending SET items = jsonb_set(items, '{0,qty}', '2'), status_cozinha = 'pronto', em_preparo_em = now(), pronto_em = now() WHERE id = 'c141';
SELECT teste.conferir((SELECT p.items -> 0 ->> 'qty' = '2' AND p.status_cozinha = 'aguardando' AND p.em_preparo_em IS NULL AND p.pronto_em IS NULL FROM public.pending p WHERE id = 'c141'),
  '13. e a que já existia fica na situação em que estava, com o lançamento gravado');
RESET ROLE;
ROLLBACK;

-- ── 14. O tempo ────────────────────────────────────────────────────
-- O cancelamento por tempo (57014) não é engolido pelo gatilho: a gravação da venda
-- seria recusada. O limite aqui é o de quem está logado no Supabase, 8 segundos.
-- Com 800 linhas iguais a busca da origem sozinha passava dele.
CREATE OR REPLACE FUNCTION teste.linhas141(p_pre text, p_n int, p_qtd int DEFAULT 1) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_agg(teste.burguer141(p_pre || i, p_qtd) ORDER BY i) FROM generate_series(1, p_n) i;
$$;
-- As linhas todas numa rodada pronta.
CREATE OR REPLACE FUNCTION teste.prontas141(p_id text, p_n int) RETURNS void LANGUAGE sql AS $$
  SELECT teste.mesa141(p_id, teste.linhas141(p_id || '_', p_n), 'pronto ' || (SELECT jsonb_object_agg(p_id || '_' || i, 1) FROM generate_series(1, p_n) i)::text);
$$;
-- "1 pronto 100": quantas rodadas, a situação da primeira e quantas linhas ela tem.
CREATE OR REPLACE FUNCTION teste.resumo141(p_id text) RETURNS text LANGUAGE sql AS $$
  SELECT concat_ws(' ', jsonb_array_length(cozinha_rodadas), cozinha_rodadas -> 0 ->> 'situacao', (SELECT count(*) FROM jsonb_object_keys(cozinha_rodadas -> 0 -> 'itens')))
    FROM public.pending WHERE id = p_id;
$$;
GRANT EXECUTE ON FUNCTION teste.linhas141(text, int, int), teste.resumo141(text) TO authenticated;
BEGIN;
SELECT teste.loja141();
DELETE FROM public.pending WHERE id = 'c141';
SELECT teste.prontas141('o1141', 800);
SET LOCAL ROLE authenticated;
SET LOCAL statement_timeout = '8s';
SELECT teste.como_funcionario141('caixa', :A, 'c1410000-0000-0000-0000-000000000002');
SELECT teste.conferir(teste.recusa141($q$ INSERT INTO public.pending (id, comanda, items) VALUES ('r1141', '50', teste.linhas141('r', 800)) $q$) IS NULL,
  '14. transferir 800 linhas iguais não é recusado pelo tempo');
SELECT teste.conferir(teste.resumo141('r1141') = '1 aguardando 800', '14. acima do teto a origem não é procurada, e tudo entra em Aguardando');
RESET ROLE;
DELETE FROM public.pending;
SELECT teste.prontas141('o2141', 101);
SET LOCAL ROLE authenticated;
INSERT INTO public.pending (id, comanda, items) VALUES ('r2141', '51', teste.linhas141('r', 100)), ('r3141', '52', teste.linhas141('r', 101));
SELECT teste.conferir(teste.resumo141('r2141') = '1 pronto 100' AND teste.resumo141('r3141') = '1 aguardando 101', '14. o teto é de 100 linhas de uma vez');
RESET ROLE;
DELETE FROM public.pending;
SELECT teste.prontas141('o3141', 4990), teste.mesa141('o4141', jsonb_build_array(teste.burguer141('b1', 1, '19:00')), 'pronto {"b1":1}'), teste.prontas141('o5141', 10);
SET LOCAL ROLE authenticated;
SELECT teste.lancar141('o4141', ARRAY['b1'], jsonb_build_array(teste.burguer141('b1', 2, '19:00')));
SELECT teste.conferir(teste.rodadas141('o4141') = '1 pronto b1=1 | 2 pronto b1=1', '14. com 5 mil linhas somadas nas outras comandas ainda se procura');
RESET ROLE;
SELECT teste.prontas141('o6141', 1);
SET LOCAL ROLE authenticated;
SELECT teste.lancar141('o4141', ARRAY['b1'], jsonb_build_array(teste.burguer141('b1', 3, '19:00')));
SELECT teste.conferir(teste.rodadas141('o4141') = '1 pronto b1=1 | 2 pronto b1=1 | 3 aguardando b1=1', '14. com mais que isso, o que entrou espera em Aguardando');
RESET ROLE;
ROLLBACK;
