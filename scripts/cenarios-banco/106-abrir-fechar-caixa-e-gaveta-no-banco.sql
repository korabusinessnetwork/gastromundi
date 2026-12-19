-- Cenários da 20270215 (TD046 e TD044, rodada 213): abrir e fechar o caixa pelo
-- banco, e o dinheiro na gaveta conferido no banco na retirada.
--
-- TD046: abrir e fechar o caixa gravavam chaves da config direto pelo app
-- (fundo_atual, sessao_aberta_em com a hora do aparelho e caixa_aberto; no
-- fechamento, o INSERT em fechamentos e depois caixa_aberto false), pela regra
-- config_write_caixa_sessao. Pela API, a caixa gravava uma data de abertura
-- nova e zerava a soma das retiradas sem senha (TD047), e nada travava
-- fechamento e retirada no mesmo instante. Agora abrir_caixa e fechar_caixa
-- gravam tudo numa transação só, com a hora do servidor, recusam o caixa já
-- aberto ou já fechado, e passam uma de cada vez com a retirada; a caixa só
-- grava ponte_endereco na config, e o fechamento só nasce pela função.
--
-- TD044: a retirada maior que o dinheiro na gaveta da sessão era recusada só
-- na janela. Agora a registrar_movimento_caixa recusa (GMC06), com a mesma
-- conta da janela: fundo + vendas em dinheiro da sessão, sem as canceladas +
-- reforços − retiradas, desde a abertura do caixa.
--
-- O cenário 105 reaplica a 20270214 no fim (a corrida do bloco 9), então este
-- começa reaplicando a 20270215.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set CARLA '''c1060000-0000-0000-0000-00000000000a'''
\set GIL '''c1060000-0000-0000-0000-00000000000b'''
\set GABI '''c1060000-0000-0000-0000-00000000000c'''
\set IVO '''c1060000-0000-0000-0000-00000000000f'''
\set BIA '''c1060000-0000-0000-0000-000000000010'''

\i :raiz/supabase/migrations/20270215_abrir_fechar_caixa_e_gaveta_no_banco.sql

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como_funcionario106(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- As funções como quem está logado: o json, ou {"erro": "SQLSTATE mensagem"}.
-- Como no PostgREST, o erro desfaz a chamada inteira.
CREATE OR REPLACE FUNCTION teste.abrir106(p_fundo numeric) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.abrir_caixa(p_fundo)::jsonb;
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
CREATE OR REPLACE FUNCTION teste.fechar106(p_fechamento jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.fechar_caixa(p_fechamento)::jsonb;
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
CREATE OR REPLACE FUNCTION teste.mov106(p_tipo text, p_valor numeric, p_motivo text, p_senha text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.registrar_movimento_caixa(p_tipo, p_valor, p_motivo, p_senha)::jsonb;
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
-- Executa como quem chama e devolve quantas linhas o comando pegou.
CREATE OR REPLACE FUNCTION teste.linhas106(p_sql text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  v_linhas integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  RETURN v_linhas;
END $$;
-- Executa como quem chama e devolve a recusa ("SQLSTATE mensagem"), ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa106(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- Gravou a retirada ou o reforço, com quem autorizou (NULL sem senha).
CREATE OR REPLACE FUNCTION teste.gravou106(p_resposta jsonb, p_autorizado text DEFAULT NULL) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_resposta ->> 'registrado' = 'true'
     AND (p_resposta -> 'movimento' ->> 'autorizado_por') IS NOT DISTINCT FROM p_autorizado;
$$;
GRANT EXECUTE ON FUNCTION teste.como_funcionario106(text, uuid, uuid), teste.abrir106(numeric), teste.fechar106(jsonb),
  teste.mov106(text, numeric, text, text), teste.linhas106(text), teste.recusa106(text), teste.gravou106(jsonb, text)
  TO anon, authenticated;

-- Funcionários. Loja A: Carla (caixa), Gil (gerente, 'senha-do-gil'), Gabi
-- (garçom) e Ivo (gerente desligado). Loja B: Bia (caixa).
CREATE OR REPLACE FUNCTION teste.funcionarios106() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email, encrypted_password) VALUES
    ('c1060000-0000-0000-0000-00000000000a', 'caixa106@loja.test', extensions.crypt('senha-da-carla', extensions.gen_salt('bf'))),
    ('c1060000-0000-0000-0000-00000000000b', 'gerente106@loja.test', extensions.crypt('senha-do-gil', extensions.gen_salt('bf'))),
    ('c1060000-0000-0000-0000-00000000000c', 'garcom106@loja.test', extensions.crypt('senha-da-gabi', extensions.gen_salt('bf'))),
    ('c1060000-0000-0000-0000-00000000000f', 'desligado106@loja.test', extensions.crypt('senha-do-ivo', extensions.gen_salt('bf'))),
    ('c1060000-0000-0000-0000-000000000010', 'caixab106@loja.test', extensions.crypt('senha-da-bia', extensions.gen_salt('bf')));
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id) VALUES
    (10601, 'Carla do Caixa', 'carla106', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1060000-0000-0000-0000-00000000000a'),
    (10602, 'Gil Gerente', 'gil106', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1060000-0000-0000-0000-00000000000b'),
    (10603, 'Gabi Garçom', 'gabi106', 'garcom', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1060000-0000-0000-0000-00000000000c'),
    (10604, 'Ivo Desligado', 'ivo106', 'gerente', false, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1060000-0000-0000-0000-00000000000f'),
    (10605, 'Bia do Caixa B', 'bia106', 'caixa', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1060000-0000-0000-0000-000000000010');
$$;

-- O caixa do estabelecimento na config, gravado pelo dono do banco: aberto,
-- fundo, começo da sessão e limite da sangria. NULL não grava a chave.
CREATE OR REPLACE FUNCTION teste.caixa106(p_tenant uuid, p_aberto jsonb, p_fundo jsonb DEFAULT '100000',
                                          p_sessao jsonb DEFAULT '"2026-12-19T08:00:00.000Z"', p_limite jsonb DEFAULT NULL) RETURNS void LANGUAGE sql AS $$
  DELETE FROM public.config WHERE tenant_id = p_tenant AND key IN ('caixa_aberto', 'fundo_atual', 'sessao_aberta_em', 'limite_sangria');
  INSERT INTO public.config (tenant_id, key, value)
  SELECT p_tenant, t.k, t.v
    FROM (VALUES ('caixa_aberto', p_aberto), ('fundo_atual', p_fundo), ('sessao_aberta_em', p_sessao), ('limite_sangria', p_limite)) AS t(k, v)
   WHERE t.v IS NOT NULL;
$$;
-- Uma chave da config do estabelecimento, lida pelo dono do banco.
CREATE OR REPLACE FUNCTION teste.cfg106(p_tenant uuid, p_chave text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT value FROM public.config WHERE tenant_id = p_tenant AND key = p_chave;
$$;
CREATE OR REPLACE FUNCTION teste.fechamentos106(p_tenant uuid) RETURNS bigint LANGUAGE sql AS $$
  SELECT count(*) FROM public.fechamentos WHERE tenant_id = p_tenant;
$$;
CREATE OR REPLACE FUNCTION teste.movimentos106(p_tenant uuid) RETURNS bigint LANGUAGE sql AS $$
  SELECT count(*) FROM public.caixa_movimentos WHERE tenant_id = p_tenant;
$$;
CREATE OR REPLACE FUNCTION teste.falhas106(p_sub uuid) RETURNS integer LANGUAGE sql AS $$
  SELECT COALESCE((SELECT falhas FROM public.senha_admin_tentativas WHERE auth_id = p_sub), 0);
$$;
-- Uma venda fechada com os pagamentos, gravada pelo dono do banco, como o
-- registrar_venda_completa e o painel do delivery gravam: o valor de cada
-- pagamento é o que ficou na venda (o troco já descontado do recebido).
CREATE OR REPLACE FUNCTION teste.venda106(p_id text, p_tenant uuid, p_at timestamptz, p_pagamentos jsonb,
                                          p_cancelada boolean DEFAULT false, p_origem text DEFAULT 'pdv') RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.vendas (id, total, at, tenant_id, origem, cancelada)
  SELECT p_id, COALESCE(sum((p ->> 'valor')::numeric), 0), p_at, p_tenant, p_origem, p_cancelada
    FROM jsonb_array_elements(p_pagamentos) AS t(p);
  INSERT INTO public.venda_pagamentos (venda_id, metodo, valor, tenant_id)
  SELECT p_id, p ->> 'metodo', (p ->> 'valor')::numeric, p_tenant
    FROM jsonb_array_elements(p_pagamentos) AS t(p);
$$;
-- Ajuste da revisão de segurança (B-01): a venda com o total à parte dos
-- pagamentos, como a registrar_venda_completa aceita hoje (a hora do aparelho e
-- pagamentos que não batem com o total), gravada pelo dono do banco.
CREATE OR REPLACE FUNCTION teste.venda_total106(p_id text, p_tenant uuid, p_at timestamptz, p_total numeric, p_pagamentos jsonb) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.vendas (id, total, at, tenant_id, origem, cancelada)
  VALUES (p_id, p_total, p_at, p_tenant, 'pdv', false);
  INSERT INTO public.venda_pagamentos (venda_id, metodo, valor, tenant_id)
  SELECT p_id, p ->> 'metodo', (p ->> 'valor')::numeric, p_tenant
    FROM jsonb_array_elements(p_pagamentos) AS t(p);
$$;
-- Um movimento gravado pelo dono do banco, com a hora em que entrou (o de
-- antes da abertura das 8h fica sem a sessão).
CREATE OR REPLACE FUNCTION teste.movimento106(p_tenant uuid, p_tipo text, p_valor numeric, p_autorizado text, p_quando timestamptz) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.caixa_movimentos (tenant_id, tipo, valor, motivo, autor, autorizado_por, sessao_aberta_em, created_at)
  VALUES (p_tenant, p_tipo, p_valor, 'movimento do cenário', 'carla106', p_autorizado,
          CASE WHEN p_quando >= '2026-12-19T08:00:00.000Z' THEN '2026-12-19T08:00:00.000Z'::timestamptz END, p_quando);
$$;

-- O fechamento como a janela manda (FechamentoModal), com quem fechou e a hora
-- que o app punha: o banco troca os dois pelos dele.
\set CONTAGEM '''{"id": 1766000000000, "at": "2020-01-01T00:00:00.000Z", "user": "Outra Pessoa", "role": "admin", "fundo": 50, "totalVendas": 100, "totalEsperado": 150, "totalConferido": 150, "conferidoPorMetodo": {"dinheiro": 150}, "observacao": null}'''

-- 1. Abrir: fundo, sessão e caixa aberto gravados juntos, com a hora do
-- servidor; o caixa já aberto é recusado sem mudar nada.
BEGIN;
SELECT teste.funcionarios106();
SELECT teste.caixa106(:A, 'false', NULL, NULL);
SELECT teste.como_funcionario106('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE abertura106 ON COMMIT DROP AS SELECT teste.abrir106(150.555) AS r;
RESET ROLE;
SELECT teste.conferir((SELECT r ->> 'aberto' = 'true' AND (r ->> 'fundo')::numeric = 150.56 FROM abertura106),
  '1. a caixa abre o caixa com o fundo, em centavos');
SELECT teste.conferir(teste.cfg106(:A, 'caixa_aberto') = 'true'::jsonb
                  AND jsonb_typeof(teste.cfg106(:A, 'fundo_atual')) = 'number'
                  AND (teste.cfg106(:A, 'fundo_atual') #>> '{}')::numeric = 150.56,
  '1. o caixa aberto e o fundo ficam gravados na config, o fundo como número');
SELECT teste.conferir((teste.cfg106(:A, 'sessao_aberta_em') #>> '{}')::timestamptz = date_trunc('milliseconds', now())
                  AND (SELECT r ->> 'sessao_aberta_em' FROM abertura106) = teste.cfg106(:A, 'sessao_aberta_em') #>> '{}',
  '1. a sessão é a hora do servidor (a desta transação), e não a do aparelho, e volta na resposta');
SELECT teste.conferir((teste.cfg106(:A, 'sessao_aberta_em') #>> '{}')
                    ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2}([.][0-9]+)?)?(Z|[+-][0-9]{2}:?[0-9]{2})$'
                  AND (teste.cfg106(:A, 'sessao_aberta_em') #>> '{}') LIKE '%Z',
  '1. a sessão é a data com fuso que a 20270214 aceita, no formato do toISOString do app');
SELECT teste.como_funcionario106('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou106(teste.mov106('sangria', 100, 'levado ao cofre')),
  '1. com o caixa aberto pela função, a retirada passa');
SELECT teste.conferir(teste.abrir106(80) = '{"erro": "GMC05 O caixa já está aberto."}'::jsonb,
  '1. abrir o caixa já aberto é recusado com o código próprio');
RESET ROLE;
SELECT teste.conferir((SELECT sessao_aberta_em = (teste.cfg106(:A, 'sessao_aberta_em') #>> '{}')::timestamptz
                         FROM public.caixa_movimentos WHERE tenant_id = :A),
  '1. a retirada grava a sessão que a função abriu');
SELECT teste.conferir((teste.cfg106(:A, 'fundo_atual') #>> '{}')::numeric = 150.56
                  AND (teste.cfg106(:A, 'sessao_aberta_em') #>> '{}')::timestamptz = date_trunc('milliseconds', now()),
  '1. a recusa não muda o fundo nem a sessão: a soma das retiradas sem senha não zera');
SELECT teste.caixa106(:A, '"true"');
SELECT teste.como_funcionario106('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.abrir106(80) ->> 'erro' = 'GMC05 O caixa já está aberto.',
  '1. "true" em texto também é caixa aberto, como o app lê');
RESET ROLE;
SELECT teste.caixa106(:A, 'false', NULL, NULL);
SELECT teste.como_funcionario106('admin', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.abrir106(0) ->> 'aberto' = 'true', '1. fundo zero abre o caixa (caixa sem troco)');
RESET ROLE;
SELECT teste.conferir(teste.cfg106(:B, 'caixa_aberto') IS NULL, '1. abrir o caixa da loja A não mexe na loja B');
ROLLBACK;

-- 2. Recusas antes de gravar: cargo, visitante, cadastro, mensalidade, fundo e
-- fechamento fora do lugar. Nada fica gravado.
BEGIN;
SELECT teste.funcionarios106();
SELECT teste.caixa106(:A, 'false', NULL, NULL);
SELECT teste.como_funcionario106('garcom', :A, :GABI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.abrir106(100) ->> 'erro' = '42501 Seu usuário não pode abrir nem fechar o caixa.'
                  AND teste.fechar106(:CONTAGEM) ->> 'erro' = '42501 Seu usuário não pode abrir nem fechar o caixa.',
  '2. o garçom não abre nem fecha o caixa');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(teste.abrir106(100) ->> 'erro' LIKE '42501 permission denied%'
                  AND teste.fechar106(:CONTAGEM) ->> 'erro' LIKE '42501 permission denied%',
  '2. visitante sem login não chama as funções');
RESET ROLE;
SELECT teste.como_funcionario106('gerente', :A, :IVO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.abrir106(100) ->> 'erro' = '42501 Seu usuário não pode abrir nem fechar o caixa.',
  '2. o gerente desligado não abre o caixa, mesmo com o cargo no token');
RESET ROLE;
SELECT teste.como_funcionario106('caixa', :A, :BIA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.abrir106(100) ->> 'erro' = '42501 Seu usuário não pode abrir nem fechar o caixa.',
  '2. quem não tem cadastro nesta loja não abre o caixa dela, mesmo com o token da loja');
RESET ROLE;
SELECT teste.como_funcionario106('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.abrir106(NULL) ->> 'erro' = '22023 Digite o fundo de caixa, ou 0 se não houver troco.'
                  AND teste.abrir106('NaN') ->> 'erro' = '22023 Digite o fundo de caixa, ou 0 se não houver troco.'
                  AND teste.abrir106('Infinity') ->> 'erro' = '22023 Digite o fundo de caixa, ou 0 se não houver troco.',
  '2. fundo vazio, NaN ou infinito é recusado');
SELECT teste.conferir(teste.abrir106(-0.01) ->> 'erro' = '22023 O fundo de caixa não pode ser negativo.',
  '2. fundo negativo é recusado');
SELECT teste.conferir(teste.abrir106(10000000000) ->> 'erro' = '22023 O fundo passa do máximo que o caixa registra.',
  '2. fundo acima do que o caixa registra é recusado');
RESET ROLE;
SELECT teste.caixa106(:A, 'true');
SELECT teste.como_funcionario106('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.fechar106(NULL) ->> 'erro' = '22023 O fechamento chegou incompleto, confira a contagem e tente de novo.'
                  AND teste.fechar106('[1, 2]') ->> 'erro' = '22023 O fechamento chegou incompleto, confira a contagem e tente de novo.'
                  AND teste.fechar106('"fechado"') ->> 'erro' = '22023 O fechamento chegou incompleto, confira a contagem e tente de novo.',
  '2. fechamento que não é a contagem da janela é recusado');
SELECT teste.conferir(teste.fechar106(jsonb_build_object('observacao', repeat('x', 17000))) ->> 'erro' = '22023 O fechamento passa do tamanho que o caixa registra.',
  '2. fechamento maior que o teto é recusado');
RESET ROLE;
INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
VALUES (:A, 'cancelado', current_date + 30, 3)
ON CONFLICT (tenant_id) DO UPDATE SET status = 'cancelado';
SELECT teste.como_funcionario106('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.fechar106(:CONTAGEM) ->> 'erro' = '42501 O estabelecimento está bloqueado pela mensalidade.',
  '2. loja bloqueada pela mensalidade não fecha o caixa pela função');
RESET ROLE;
SELECT teste.caixa106(:A, 'false', NULL, NULL);
SELECT teste.como_funcionario106('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.abrir106(100) ->> 'erro' = '42501 O estabelecimento está bloqueado pela mensalidade.',
  '2. loja bloqueada pela mensalidade não abre o caixa pela função');
RESET ROLE;
SELECT teste.conferir(teste.cfg106(:A, 'caixa_aberto') = 'false'::jsonb AND teste.cfg106(:A, 'fundo_atual') IS NULL
                  AND teste.cfg106(:A, 'sessao_aberta_em') IS NULL AND teste.fechamentos106(:A) = 0,
  '2. nenhuma recusa grava nada');
ROLLBACK;

-- 3. O defeito do TD046: a caixa gravava fundo, sessão e caixa aberto direto na
-- config. Com uma data de abertura nova, a soma das retiradas sem senha zerava
-- sem fechar o caixa. Agora a regra dela fica só com o endereço da Ponte, e o
-- fechamento só nasce pela função.
BEGIN;
SELECT teste.funcionarios106();
SELECT teste.caixa106(:A, 'true');
SELECT teste.como_funcionario106('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou106(teste.mov106('sangria', 150, 'levado ao cofre')), '3. a caixa tira 150 sem senha');
SELECT teste.conferir(teste.linhas106($$UPDATE public.config SET value = '"2026-12-19T12:00:00.000Z"' WHERE key = 'sessao_aberta_em'$$) = 0,
  '3. a caixa não grava mais uma data de abertura nova (o defeito: gravava, e zerava a soma)');
SELECT teste.conferir(teste.mov106('sangria', 60, 'levado ao cofre') ->> 'recusa' = 'senha_necessaria',
  '3. a soma não zerou: a de 60 pede a senha (150 + 60 passa do limite de 200)');
SELECT teste.conferir(teste.recusa106($$INSERT INTO public.config (key, value) VALUES ('sessao_aberta_em', '"2026-12-19T12:00:00.000Z"')
                                       ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value$$) LIKE '42501 new row violates row-level security policy%',
  '3. nem pelo upsert, que é como o app grava');
SELECT teste.conferir(teste.linhas106($$UPDATE public.config SET value = 'true' WHERE key = 'caixa_aberto'$$) = 0
                  AND teste.linhas106($$UPDATE public.config SET value = '999999' WHERE key = 'fundo_atual'$$) = 0
                  AND teste.linhas106($$DELETE FROM public.config WHERE key IN ('caixa_aberto', 'fundo_atual', 'sessao_aberta_em')$$) = 0,
  '3. a caixa não muda nem apaga o caixa aberto, o fundo (que a gaveta soma) ou a sessão');
SELECT teste.conferir(teste.recusa106($$INSERT INTO public.config (key, value) VALUES ('ponte_endereco', '"192.168.0.10:7070"')
                                       ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value$$) IS NULL,
  '3. a caixa continua gravando o endereço da Ponte');
SELECT teste.conferir((SELECT count(*) FROM public.config WHERE key IN ('caixa_aberto', 'fundo_atual', 'sessao_aberta_em')) = 3,
  '3. a caixa continua lendo o caixa');
SELECT teste.conferir(teste.recusa106($$INSERT INTO public.fechamentos (data) VALUES ('{"totalConferido": 0}')$$)
                    = '42501 Este aparelho está com uma versão antiga do sistema. Recarregue a página e tente de novo.',
  '3. a caixa não grava um fechamento sem fechar o caixa');
RESET ROLE;
SELECT teste.como_funcionario106('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa106($$INSERT INTO public.fechamentos (data) VALUES ('{"totalConferido": 0}')$$)
                    LIKE '42501 Este aparelho está com uma versão antiga do sistema.%',
  '3. nem a gerência grava fechamento direto');
SELECT teste.conferir(teste.linhas106($$UPDATE public.config SET value = '"2026-12-19T12:00:00.000Z"' WHERE key = 'sessao_aberta_em'$$) = 1,
  '3. a gerência continua gravando a config direto, como as chaves de gestão (resíduo registrado no spec)');
RESET ROLE;
INSERT INTO public.fechamentos (tenant_id, data) VALUES (:A, '{"totalConferido": 0}');
SELECT teste.conferir(teste.fechamentos106(:A) = 1, '3. o servidor e o dono do banco seguem gravando fechamento');
ROLLBACK;

-- 4. Fechar: o fechamento e o caixa fechado gravados juntos, com quem fechou
-- pelo login e a hora do servidor; o caixa já fechado é recusado.
BEGIN;
SELECT teste.funcionarios106();
SELECT teste.caixa106(:A, 'true', '50');
SELECT teste.caixa106(:B, 'true');
SELECT teste.como_funcionario106('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE fechamento106 ON COMMIT DROP AS SELECT teste.fechar106(:CONTAGEM) AS r;
RESET ROLE;
SELECT teste.conferir((SELECT r ->> 'fechado' = 'true' AND (r -> 'fechamento' ->> 'id') IS NOT NULL FROM fechamento106),
  '4. a caixa fecha o caixa, e a resposta traz o fechamento gravado');
SELECT teste.conferir(teste.cfg106(:A, 'caixa_aberto') = 'false'::jsonb AND teste.fechamentos106(:A) = 1,
  '4. o fechamento e o caixa fechado ficam gravados juntos');
SELECT teste.conferir((SELECT data ->> 'user' = 'Carla do Caixa' AND data ->> 'role' = 'caixa'
                              AND usuario_nome = 'Carla do Caixa' AND usuario_papel = 'caixa'
                         FROM public.fechamentos WHERE tenant_id = :A),
  '4. quem fechou é o cadastro do login, e não o nome que o app mandou');
SELECT teste.conferir((SELECT (data ->> 'at')::timestamptz = date_trunc('milliseconds', now()) FROM public.fechamentos WHERE tenant_id = :A),
  '4. a hora do fechamento é a do servidor');
SELECT teste.conferir((SELECT fundo = 50 AND total_vendas = 100 AND total_esperado = 150 AND total_conferido = 150 AND diferenca = 0
                              AND conferido_por_metodo = '{"dinheiro": 150}'::jsonb AND data ->> 'id' = '1766000000000'
                         FROM public.fechamentos WHERE tenant_id = :A),
  '4. a contagem da janela fica como veio, e as colunas do relatório saem dela');
SELECT teste.conferir((SELECT r -> 'fechamento' -> 'data' FROM fechamento106) = (SELECT data FROM public.fechamentos WHERE tenant_id = :A),
  '4. a resposta traz o que ficou gravado');
SELECT teste.como_funcionario106('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.fechar106(:CONTAGEM) = '{"erro": "GMC04 O caixa já está fechado, este fechamento não foi registrado."}'::jsonb,
  '4. fechar o caixa já fechado é recusado, com o código do caixa fechado');
SELECT teste.conferir(teste.mov106('sangria', 10, 'levado ao cofre') ->> 'erro' = 'GMC04 O caixa está fechado, abra o caixa antes de movimentar dinheiro.',
  '4. com o caixa fechado pela função, a retirada é recusada');
RESET ROLE;
SELECT teste.conferir(teste.fechamentos106(:A) = 1 AND teste.cfg106(:B, 'caixa_aberto') = 'true'::jsonb,
  '4. a recusa não grava outro fechamento, e o caixa da loja B continua aberto');
DELETE FROM public.config WHERE tenant_id = :A AND key = 'caixa_aberto';
SELECT teste.como_funcionario106('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.fechar106(:CONTAGEM) ->> 'erro' LIKE 'GMC04 %', '4. sem a chave do caixa aberto, o caixa está fechado');
SELECT teste.conferir(teste.abrir106(100) ->> 'aberto' = 'true', '4. e abre de novo pela função, com uma sessão nova');
RESET ROLE;
ROLLBACK;

-- 5. TD044: a retirada maior que o dinheiro na gaveta da sessão é recusada no
-- banco, com a conta da janela. Os mesmos dados do teste "a gaveta da janela é
-- a conta do banco" do DesktopLayout.test.jsx, que mostra R$ 118,00. A recusa
-- diz quanto o banco contou, então cada passo confere uma parte da conta.
BEGIN;
SELECT teste.funcionarios106();
SELECT teste.caixa106(:A, 'true', '50', '"2026-12-19T08:00:00.000Z"');
SELECT teste.caixa106(:B, 'true', '0', '"2026-12-19T08:00:00.000Z"');
CREATE OR REPLACE FUNCTION pg_temp.gaveta106() RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM teste.como_funcionario106('caixa', 'aaaaaaaa-0000-0000-0000-000000000001', 'c1060000-0000-0000-0000-00000000000a');
  SET LOCAL ROLE authenticated;
  RETURN teste.mov106('sangria', 99999, 'levado ao cofre') ->> 'erro';
END $$;
SELECT teste.conferir(pg_temp.gaveta106() = 'GMC06 A gaveta tem R$ 50,00, não dá para retirar mais que isso.',
  '5. só com o fundo, a gaveta tem o fundo (o defeito: a retirada maior que a gaveta passava)');
RESET ROLE;
SELECT teste.venda106('v106-troco', :A, '2026-12-19T09:00:00Z', '[{"metodo": "dinheiro", "valor": 30}]');
SELECT teste.conferir(pg_temp.gaveta106() LIKE '% R$ 80,00, %', '5. a venda de 30 paga com 50 e 20 de troco põe 30 na gaveta, e não 50');
RESET ROLE;
SELECT teste.venda106('v106-cancelada', :A, '2026-12-19T09:30:00Z', '[{"metodo": "dinheiro", "valor": 40}]', true);
SELECT teste.conferir(pg_temp.gaveta106() LIKE '% R$ 80,00, %', '5. a venda cancelada não conta');
RESET ROLE;
SELECT teste.venda106('v106-delivery', :A, '2026-12-19T10:00:00Z', '[{"metodo": "dinheiro", "valor": 25}]', false, 'delivery');
SELECT teste.conferir(pg_temp.gaveta106() LIKE '% R$ 105,00, %', '5. a venda do delivery em dinheiro conta, como na janela');
RESET ROLE;
SELECT teste.venda106('v106-pix', :A, '2026-12-19T10:10:00Z', '[{"metodo": "pix", "valor": 60}]');
SELECT teste.venda106('v106-dividida', :A, '2026-12-19T10:20:00Z', '[{"metodo": "dinheiro", "valor": 10}, {"metodo": "credito", "valor": 20}]');
SELECT teste.conferir(pg_temp.gaveta106() LIKE '% R$ 115,00, %', '5. o Pix não conta, e da venda dividida só a parte em dinheiro');
RESET ROLE;
SELECT teste.venda106('v106-antes', :A, '2026-12-19T07:00:00Z', '[{"metodo": "dinheiro", "valor": 70}]');
SELECT teste.venda106('v106-lojab', :B, '2026-12-19T09:00:00Z', '[{"metodo": "dinheiro", "valor": 500}]');
SELECT teste.conferir(pg_temp.gaveta106() LIKE '% R$ 115,00, %', '5. a venda de antes da abertura e a da outra loja não contam');
RESET ROLE;
SELECT teste.movimento106(:A, 'suprimento', 15, NULL, '2026-12-19T11:00:00Z');
SELECT teste.conferir(pg_temp.gaveta106() LIKE '% R$ 130,00, %', '5. o reforço de troco soma');
RESET ROLE;
SELECT teste.movimento106(:A, 'sangria', 12, 'Gil Gerente', '2026-12-19T11:30:00Z');
SELECT teste.movimento106(:A, 'sangria', 5, NULL, '2026-12-19T07:30:00Z');
SELECT teste.movimento106(:B, 'sangria', 7, NULL, '2026-12-19T11:30:00Z');
SELECT teste.conferir(pg_temp.gaveta106() = 'GMC06 A gaveta tem R$ 118,00, não dá para retirar mais que isso.',
  '5. o pagamento de entregador desconta; a retirada de antes da abertura e a da outra loja não: R$ 118,00, o que a janela mostra');
RESET ROLE;
SELECT teste.como_funcionario106('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mov106('sangria', 118.01, 'levado ao cofre') ->> 'erro' = 'GMC06 A gaveta tem R$ 118,00, não dá para retirar mais que isso.',
  '5. um centavo a mais que a gaveta é recusado, como a janela recusa');
SELECT teste.conferir(teste.mov106('sangria', 118.01, 'levado ao cofre', 'errada') ->> 'erro' LIKE 'GMC06 %'
                  AND teste.mov106('sangria', 500, 'levado ao cofre', 'senha-do-gil') ->> 'erro' LIKE 'GMC06 %',
  '5. a senha não cria dinheiro: com a senha, a retirada maior que a gaveta continua recusada');
RESET ROLE;
SELECT teste.conferir(teste.falhas106(:CARLA) = 0 AND teste.movimentos106(:A) = 3,
  '5. a recusa da gaveta vem antes da senha: não grava e não gasta tentativa');
SELECT teste.como_funcionario106('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mov106('sangria', 200, 'Pagamento entregador João, 3 entregas') ->> 'erro' = 'GMC06 A gaveta tem R$ 118,00, não dá para retirar mais que isso.',
  '5. o pagamento de entregador maior que a gaveta é recusado, como a tela do delivery recusa');
SELECT teste.conferir(teste.gravou106(teste.mov106('sangria', 100, 'Pagamento entregador João, 3 entregas'), 'Gil Gerente'),
  '5. o pagamento de entregador que cabe na gaveta passa, com o nome da gerência');
RESET ROLE;
SELECT teste.como_funcionario106('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mov106('sangria', 18.01, 'levado ao cofre') ->> 'erro' = 'GMC06 A gaveta tem R$ 18,00, não dá para retirar mais que isso.',
  '5. a retirada gravada sai da gaveta');
SELECT teste.conferir(teste.gravou106(teste.mov106('sangria', 18, 'levado ao cofre')), '5. a gaveta inteira sai: exatamente o que tem passa');
SELECT teste.conferir(teste.mov106('sangria', 0.01, 'levado ao cofre') ->> 'erro' = 'GMC06 Não há dinheiro na gaveta para retirar.',
  '5. com a gaveta vazia, a frase da janela para a gaveta vazia');
SELECT teste.conferir(teste.gravou106(teste.mov106('suprimento', 20, 'troco do banco')), '5. o reforço de troco não confere a gaveta');
SELECT teste.conferir(teste.gravou106(teste.mov106('sangria', 20, 'levado ao cofre')), '5. e o reforço volta a deixar retirar');
RESET ROLE;
SELECT teste.como_funcionario106('caixa', :B, :BIA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mov106('sangria', 494, 'levado ao cofre', 'qualquer') ->> 'erro' = 'GMC06 A gaveta tem R$ 493,00, não dá para retirar mais que isso.',
  '5. a loja B conta só as vendas e as retiradas dela (500 menos 7)');
RESET ROLE;
ROLLBACK;

-- 5. O mesmo caso de uma vez, como no teste da janela: 118,00 passa, 118,01 não.
-- Com as duas vendas da revisão de segurança (B-01), as mesmas do segundo teste
-- da janela: a de total 0 datada em 2099 com um milhão em dinheiro e a de total
-- 0 com 500 em dinheiro na sessão. As duas não mudam a gaveta.
BEGIN;
SELECT teste.funcionarios106();
SELECT teste.caixa106(:A, 'true', '50', '"2026-12-19T08:00:00.000Z"');
SELECT teste.venda106('v106-troco', :A, '2026-12-19T09:00:00Z', '[{"metodo": "dinheiro", "valor": 30}]');
SELECT teste.venda106('v106-cancelada', :A, '2026-12-19T09:30:00Z', '[{"metodo": "dinheiro", "valor": 40}]', true);
SELECT teste.venda106('v106-delivery', :A, '2026-12-19T10:00:00Z', '[{"metodo": "dinheiro", "valor": 25}]', false, 'delivery');
SELECT teste.venda106('v106-pix', :A, '2026-12-19T10:10:00Z', '[{"metodo": "pix", "valor": 60}]');
SELECT teste.venda106('v106-dividida', :A, '2026-12-19T10:20:00Z', '[{"metodo": "dinheiro", "valor": 10}, {"metodo": "credito", "valor": 20}]');
SELECT teste.venda106('v106-antes', :A, '2026-12-19T07:00:00Z', '[{"metodo": "dinheiro", "valor": 70}]');
SELECT teste.venda_total106('v106-futuro', :A, '2099-01-01T12:00:00Z', 0, '[{"metodo": "dinheiro", "valor": 1000000}]');
SELECT teste.venda_total106('v106-acima', :A, '2026-12-19T10:30:00Z', 0, '[{"metodo": "dinheiro", "valor": 500}]');
SELECT teste.movimento106(:A, 'suprimento', 15, NULL, '2026-12-19T11:00:00Z');
SELECT teste.movimento106(:A, 'sangria', 12, 'Gil Gerente', '2026-12-19T11:30:00Z');
SELECT teste.movimento106(:A, 'sangria', 5, NULL, '2026-12-19T07:30:00Z');
SELECT teste.como_funcionario106('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mov106('sangria', 118.01, 'levado ao cofre') ->> 'erro' LIKE 'GMC06 %'
                  AND teste.gravou106(teste.mov106('sangria', 118, 'levado ao cofre')),
  '5. com os dados do teste da janela, o banco aceita os R$ 118,00 que a janela aceita e recusa o centavo a mais');
RESET ROLE;
ROLLBACK;

-- 5. Ajuste da revisão de segurança (B-01): a registrar_venda_completa aceita a
-- hora que o aparelho manda e pagamentos que não batem com o total. Sem limite,
-- uma venda de total 0 datada em 2099 com R$ 1.000.000,00 em dinheiro contava
-- na gaveta de toda sessão dali em diante. Agora só conta a venda com a hora
-- até agora mais 10 minutos (o relógio do aparelho adiantado), e de cada venda
-- no máximo o total dela.
BEGIN;
SELECT teste.funcionarios106();
SELECT teste.caixa106(:A, 'true', '50', '"2026-12-19T08:00:00.000Z"');
-- A função do primeiro bloco 5 saiu com o ROLLBACK dele.
CREATE OR REPLACE FUNCTION pg_temp.gaveta106() RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM teste.como_funcionario106('caixa', 'aaaaaaaa-0000-0000-0000-000000000001', 'c1060000-0000-0000-0000-00000000000a');
  SET LOCAL ROLE authenticated;
  RETURN teste.mov106('sangria', 99999, 'levado ao cofre') ->> 'erro';
END $$;
SELECT teste.venda_total106('v106-futuro', :A, '2099-01-01T12:00:00Z', 0, '[{"metodo": "dinheiro", "valor": 1000000}]');
SELECT teste.conferir(pg_temp.gaveta106() = 'GMC06 A gaveta tem R$ 50,00, não dá para retirar mais que isso.',
  '5. a venda de total 0 datada em 2099 com R$ 1.000.000,00 em dinheiro não abre espaço na gaveta (o defeito: contava em toda sessão dali em diante)');
RESET ROLE;
SELECT teste.venda_total106('v106-futuro-cheia', :A, '2099-01-01T12:00:00Z', 1000000, '[{"metodo": "dinheiro", "valor": 1000000}]');
SELECT teste.conferir(pg_temp.gaveta106() LIKE '% R$ 50,00, %', '5. a venda datada no futuro não conta, nem com o total cheio');
RESET ROLE;
SELECT teste.venda_total106('v106-acima', :A, '2026-12-19T09:00:00Z', 10, '[{"metodo": "dinheiro", "valor": 50}]');
SELECT teste.conferir(pg_temp.gaveta106() LIKE '% R$ 60,00, %', '5. da venda, conta no máximo o total: R$ 50,00 em dinheiro numa venda de R$ 10,00 põem R$ 10,00 na gaveta');
RESET ROLE;
SELECT teste.venda_total106('v106-dois', :A, '2026-12-19T09:10:00Z', 30, '[{"metodo": "dinheiro", "valor": 20}, {"metodo": "dinheiro", "valor": 20}]');
SELECT teste.conferir(pg_temp.gaveta106() LIKE '% R$ 90,00, %', '5. dois pagamentos em dinheiro de 20 numa venda de 30 põem 30, a soma da venda até o total dela');
RESET ROLE;
SELECT teste.venda106('v106-troco', :A, '2026-12-19T09:20:00Z', '[{"metodo": "dinheiro", "valor": 30}]');
SELECT teste.venda106('v106-cancelada', :A, '2026-12-19T09:30:00Z', '[{"metodo": "dinheiro", "valor": 40}]', true);
SELECT teste.venda106('v106-delivery', :A, '2026-12-19T10:00:00Z', '[{"metodo": "dinheiro", "valor": 25}]', false, 'delivery');
SELECT teste.venda106('v106-dividida', :A, '2026-12-19T10:20:00Z', '[{"metodo": "dinheiro", "valor": 10}, {"metodo": "credito", "valor": 20}]');
SELECT teste.conferir(pg_temp.gaveta106() LIKE '% R$ 155,00, %',
  '5. a venda normal em dinheiro (o troco já descontado), a do delivery e a parte em dinheiro da dividida continuam contando, e a cancelada não');
RESET ROLE;
SELECT teste.venda106('v106-relogio', :A, now() + interval '5 minutes', '[{"metodo": "dinheiro", "valor": 25}]');
SELECT teste.conferir(pg_temp.gaveta106() LIKE '% R$ 180,00, %', '5. a venda do aparelho com o relógio até 10 minutos adiantado conta');
RESET ROLE;
SELECT teste.venda106('v106-adiantada', :A, now() + interval '11 minutes', '[{"metodo": "dinheiro", "valor": 40}]');
SELECT teste.conferir(pg_temp.gaveta106() LIKE '% R$ 180,00, %', '5. a venda mais de 10 minutos à frente do servidor não conta');
RESET ROLE;
SELECT teste.como_funcionario106('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mov106('sangria', 180.01, 'Pagamento entregador João, 3 entregas') ->> 'erro' = 'GMC06 A gaveta tem R$ 180,00, não dá para retirar mais que isso.',
  '5. o pagamento de entregador continua sem passar da gaveta, e a venda de 2099 não aumenta o que ele pode levar');
SELECT teste.conferir(teste.gravou106(teste.mov106('sangria', 180, 'Pagamento entregador João, 3 entregas'), 'Gil Gerente'),
  '5. o pagamento de entregador que cabe na gaveta segue passando, com o nome da gerência');
RESET ROLE;
SELECT teste.como_funcionario106('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mov106('sangria', 0.01, 'levado ao cofre') ->> 'erro' = 'GMC06 Não há dinheiro na gaveta para retirar.',
  '5. paga a gaveta inteira, a caixa não tira o milhão da venda de 2099');
RESET ROLE;
ROLLBACK;

-- 5. Sem sessão válida na config, a gaveta conta desde o começo do dia no fuso
-- do estabelecimento, como a janela (inicioSessao).
BEGIN;
SELECT teste.funcionarios106();
SELECT teste.caixa106(:A, 'true', '0', NULL);
SELECT teste.venda106('v106-hoje', :A, now(), '[{"metodo": "dinheiro", "valor": 40}]');
SELECT teste.venda106('v106-anteontem', :A, now() - interval '2 days', '[{"metodo": "dinheiro", "valor": 300}]');
SELECT teste.como_funcionario106('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mov106('sangria', 40.01, 'levado ao cofre') ->> 'erro' = 'GMC06 A gaveta tem R$ 40,00, não dá para retirar mais que isso.',
  '5. sem sessão, conta a venda de hoje e não a de anteontem');
RESET ROLE;
SELECT teste.caixa106(:A, 'true', '" 25 "', '"ontem de manhã"');
SELECT teste.como_funcionario106('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mov106('sangria', 65.01, 'levado ao cofre') ->> 'erro' = 'GMC06 A gaveta tem R$ 65,00, não dá para retirar mais que isso.',
  '5. a sessão ilegível é o mesmo que sem sessão, e o fundo em texto vale como número, como o app lê');
RESET ROLE;
ROLLBACK;

-- 6. A corrida: abrir, fechar e retirar ao mesmo tempo, em conexões do banco
-- separadas (dblink), cada uma na sua transação. Primeiro, com a retirada da
-- 20270214, que lia o caixa aberto antes da trava: a retirada que esperava o
-- fechamento gravava no caixa já fechado. Depois, com a da 20270215: ela lê o
-- caixa depois da trava, e é recusada.
CREATE EXTENSION IF NOT EXISTS dblink WITH SCHEMA teste;
CREATE OR REPLACE FUNCTION teste.aparelho106(p_conexao text, p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM teste.dblink_connect(p_conexao, format('host=%s port=%s dbname=%s user=%s',
    split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port'), current_database(), current_user));
  PERFORM teste.dblink_exec(p_conexao, 'BEGIN');
  PERFORM teste.dblink_exec(p_conexao, 'SET LOCAL statement_timeout = ''15s''');
  PERFORM teste.dblink_exec(p_conexao, format('SET LOCAL "request.jwt.claims" = %L', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant))::text));
  PERFORM teste.dblink_exec(p_conexao, 'SET LOCAL ROLE authenticated');
END $$;
-- Um comando no aparelho, esperando a resposta.
CREATE OR REPLACE FUNCTION teste.no_aparelho106(p_conexao text, p_sql text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT r::jsonb FROM teste.dblink(p_conexao, format('SELECT (%s)::text', p_sql)) AS t(r text);
$$;
-- Um comando no aparelho, sem esperar; a resposta vem depois.
CREATE OR REPLACE FUNCTION teste.no_aparelho_sem_esperar106(p_conexao text, p_sql text) RETURNS integer LANGUAGE sql AS $$
  SELECT teste.dblink_send_query(p_conexao, format('SELECT (%s)::text', p_sql));
$$;
CREATE OR REPLACE FUNCTION teste.resposta106(p_conexao text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  v jsonb;
BEGIN
  SELECT r::jsonb INTO v FROM teste.dblink_get_result(p_conexao) AS t(r text);
  -- O dblink pede mais uma leitura, vazia, antes de a conexão aceitar outro comando.
  PERFORM 1 FROM teste.dblink_get_result(p_conexao) AS t(r text);
  RETURN v;
END $$;
CREATE OR REPLACE FUNCTION teste.esperando_trava106() RETURNS boolean LANGUAGE sql AS $$
  SELECT EXISTS (SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND NOT granted);
$$;
CREATE OR REPLACE FUNCTION teste.terminar106(VARIADIC p_conexoes text[]) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  c text;
BEGIN
  FOREACH c IN ARRAY p_conexoes LOOP
    PERFORM teste.dblink_exec(c, 'COMMIT');
    PERFORM teste.dblink_disconnect(c);
  END LOOP;
END $$;
\set FECHAR '''teste.fechar106(''''{"totalVendas": 0, "totalEsperado": 0, "totalConferido": 0}'''')'''
\set RETIRAR_10 '''teste.mov106(''''sangria'''', 10, ''''levado ao cofre'''')'''

-- Os funcionários e os caixas ficam gravados, para as outras conexões verem.
SELECT teste.funcionarios106();
SELECT teste.caixa106(:A, 'true', '1000');
SELECT teste.caixa106(:B, 'true', '1000');

-- Com a retirada da 20270214: o aparelho 1 fecha e ainda não terminou; a
-- retirada do aparelho 2 lê o caixa aberto, espera a trava e grava depois do
-- fechamento.
\i :raiz/supabase/migrations/20270214_limite_de_retirada_por_caixa_aberto.sql
SELECT teste.aparelho106('gerente106_1', 'gerente', :A, :GIL);
SELECT teste.aparelho106('caixa106_2', 'caixa', :A, :CARLA);
SELECT teste.conferir(teste.no_aparelho106('gerente106_1', :FECHAR) ->> 'fechado' = 'true',
  '6. o aparelho 1 fecha o caixa e ainda não terminou');
SELECT teste.no_aparelho_sem_esperar106('caixa106_2', :RETIRAR_10);
SELECT pg_sleep(0.5);
SELECT teste.conferir(teste.dblink_is_busy('caixa106_2') = 1 AND teste.esperando_trava106(),
  '6. a retirada do aparelho 2 espera o fechamento');
SELECT teste.dblink_exec('gerente106_1', 'COMMIT');
SELECT teste.conferir(teste.gravou106(teste.resposta106('caixa106_2')),
  '6. com a retirada de antes, ela grava no caixa já fechado (o defeito: lia o caixa aberto antes da trava)');
SELECT teste.dblink_exec('caixa106_2', 'COMMIT');
SELECT teste.dblink_disconnect('gerente106_1');
SELECT teste.dblink_disconnect('caixa106_2');
SELECT teste.conferir((SELECT max(created_at) FROM public.caixa_movimentos WHERE tenant_id = :A)
                    > (SELECT max(created_at) FROM public.fechamentos WHERE tenant_id = :A)
                  AND teste.cfg106(:A, 'caixa_aberto') = 'false'::jsonb,
  '6. a retirada ficou depois do fechamento, fora de qualquer conferência');

-- Com a 20270215: a retirada lê o caixa depois da trava, e é recusada.
\i :raiz/supabase/migrations/20270215_abrir_fechar_caixa_e_gaveta_no_banco.sql
DELETE FROM public.caixa_movimentos WHERE tenant_id IN (:A, :B);
DELETE FROM public.fechamentos WHERE tenant_id IN (:A, :B);
SELECT teste.caixa106(:A, 'true', '1000');
SELECT teste.aparelho106('gerente106_1', 'gerente', :A, :GIL);
SELECT teste.aparelho106('caixa106_2', 'caixa', :A, :CARLA);
SELECT teste.aparelho106('lojab106', 'caixa', :B, :BIA);
SELECT teste.conferir(teste.no_aparelho106('gerente106_1', :FECHAR) ->> 'fechado' = 'true',
  '6. com a 20270215, o aparelho 1 fecha o caixa e ainda não terminou');
SELECT teste.no_aparelho_sem_esperar106('caixa106_2', :RETIRAR_10);
SELECT teste.no_aparelho_sem_esperar106('lojab106', :RETIRAR_10);
SELECT pg_sleep(0.5);
SELECT teste.conferir(teste.dblink_is_busy('caixa106_2') = 1 AND teste.esperando_trava106(),
  '6. a retirada do aparelho 2 espera o fechamento');
SELECT teste.conferir(teste.dblink_is_busy('lojab106') = 0 AND teste.gravou106(teste.resposta106('lojab106')),
  '6. a loja B não espera a trava da loja A');
SELECT teste.dblink_exec('gerente106_1', 'COMMIT');
SELECT teste.conferir(teste.resposta106('caixa106_2') ->> 'erro' = 'GMC04 O caixa está fechado, abra o caixa antes de movimentar dinheiro.',
  '6. terminado o fechamento, a retirada vê o caixa fechado e é recusada');
SELECT teste.terminar106('caixa106_2', 'lojab106');
SELECT teste.dblink_disconnect('gerente106_1');
SELECT teste.conferir(teste.movimentos106(:A) = 0 AND teste.fechamentos106(:A) = 1, '6. nada entrou depois do fechamento');

-- O fechamento espera a retirada que começou antes.
SELECT teste.caixa106(:A, 'true', '1000');
SELECT teste.aparelho106('caixa106_1', 'caixa', :A, :CARLA);
SELECT teste.aparelho106('gerente106_2', 'gerente', :A, :GIL);
SELECT teste.conferir(teste.gravou106(teste.no_aparelho106('caixa106_1', :RETIRAR_10)),
  '6. o aparelho 1 retira e ainda não terminou');
SELECT teste.no_aparelho_sem_esperar106('gerente106_2', :FECHAR);
SELECT pg_sleep(0.5);
SELECT teste.conferir(teste.dblink_is_busy('gerente106_2') = 1 AND teste.esperando_trava106(),
  '6. o fechamento do aparelho 2 espera a retirada');
SELECT teste.dblink_exec('caixa106_1', 'COMMIT');
SELECT teste.conferir(teste.resposta106('gerente106_2') ->> 'fechado' = 'true', '6. terminada a retirada, o caixa fecha');
SELECT teste.dblink_exec('gerente106_2', 'COMMIT');
SELECT teste.dblink_disconnect('caixa106_1');
SELECT teste.dblink_disconnect('gerente106_2');
SELECT teste.conferir((SELECT max(created_at) FROM public.caixa_movimentos WHERE tenant_id = :A)
                    < (SELECT max(created_at) FROM public.fechamentos WHERE tenant_id = :A),
  '6. a retirada ficou antes do fechamento');

-- Duas aberturas ao mesmo tempo: a segunda espera a primeira e é recusada.
SELECT teste.caixa106(:A, 'false', NULL, NULL);
SELECT teste.aparelho106('caixa106_1', 'caixa', :A, :CARLA);
SELECT teste.aparelho106('gerente106_2', 'gerente', :A, :GIL);
SELECT teste.conferir(teste.no_aparelho106('caixa106_1', 'teste.abrir106(100)') ->> 'aberto' = 'true',
  '6. o aparelho 1 abre o caixa com 100 e ainda não terminou');
SELECT teste.no_aparelho_sem_esperar106('gerente106_2', 'teste.abrir106(200)');
SELECT pg_sleep(0.5);
SELECT teste.conferir(teste.dblink_is_busy('gerente106_2') = 1 AND teste.esperando_trava106(),
  '6. a abertura do aparelho 2 espera a primeira');
SELECT teste.dblink_exec('caixa106_1', 'COMMIT');
SELECT teste.conferir(teste.resposta106('gerente106_2') ->> 'erro' = 'GMC05 O caixa já está aberto.',
  '6. terminada a primeira, a segunda abertura é recusada');
SELECT teste.terminar106('gerente106_2');
SELECT teste.dblink_disconnect('caixa106_1');
SELECT teste.conferir((teste.cfg106(:A, 'fundo_atual') #>> '{}')::numeric = 100, '6. vale o fundo da primeira abertura');

-- Limpeza do que o bloco 6 gravou fora de transação.
DELETE FROM public.caixa_movimentos WHERE tenant_id IN (:A, :B);
DELETE FROM public.fechamentos WHERE tenant_id IN (:A, :B);
DELETE FROM public.config WHERE tenant_id IN (:A, :B) AND key IN ('caixa_aberto', 'fundo_atual', 'sessao_aberta_em', 'limite_sangria');
DELETE FROM public.senha_admin_tentativas WHERE auth_id IN (SELECT auth_id FROM public.users WHERE id BETWEEN 10601 AND 10605);
DELETE FROM public.users WHERE id BETWEEN 10601 AND 10605;
DELETE FROM auth.users WHERE id::text LIKE 'c1060000-%';
DROP EXTENSION dblink;
