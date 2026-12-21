-- Cenários da 20270221 (rodada 221): o assistente do Jarvas com números certos.
--
-- O DEFEITO (A-1, A-2 e S-2 do raio-x do Jarvas de 2026-12-20)
-- A jarvas_resumo_vendas, que dava ao Jarvas as vendas de 30 dias, agrupava o
-- dia com to_char(at) no fuso da sessão do banco, que é UTC: das 21h à
-- meia-noite de Brasília a venda caía no dia seguinte (20 das 70 vendas de
-- produção), e o "hoje" carregava a noite de ontem. E somava a venda
-- cancelada no total, na contagem, no dia a dia e nos mais vendidos.
--
-- A CORREÇÃO
-- jarvas_retrato_do_negocio, SECURITY INVOKER: hoje, ontem, a semana e o mês
-- com as comparações do Painel, no fuso do estabelecimento, sem venda
-- cancelada; por forma de pagamento, origem e hora; o caixa com o esperado na
-- gaveta (a mesma conta da retirada); as contas vencidas e da semana; e o
-- estoque crítico já com o nome. E a contagem de uso do Jarvas, sem o texto da
-- pergunta, que só o servidor grava e que o pg_cron limpa depois de 90 dias.
--
-- Sábado, 19/12/2026, 23h04 em Brasília (20/12, 02h04 UTC) é o "agora" dos
-- blocos que fixam a hora.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set CARLA '''c1120000-0000-0000-0000-00000000000a'''
\set GIL '''c1120000-0000-0000-0000-00000000000b'''
\set AGORA '''2026-12-19 23:04:00-03'''

GRANT USAGE ON SCHEMA teste TO service_role;

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como_funcionario112(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- JWT de um funcionário com cadastro ativo no estabelecimento, criado na
-- transação se ainda não existir (ajuste da revisão de segurança: o retrato
-- confere no cadastro do login a permissão de cada tela, e login sem cadastro
-- não vê bloco nenhum).
CREATE OR REPLACE FUNCTION teste.como112(p_papel text, p_tenant uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  v_sub uuid := md5('cenario 112 ' || p_papel || ' ' || p_tenant)::uuid;
BEGIN
  INSERT INTO auth.users (id, email) VALUES (v_sub, 'c112-' || p_papel || '-' || left(p_tenant::text, 8) || '@loja.test')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.users (name, username, role, active, tenant_id, auth_id)
  VALUES ('Cadastro ' || p_papel, 'c112_' || p_papel || '_' || left(p_tenant::text, 8), p_papel, true, p_tenant, v_sub)
  ON CONFLICT (auth_id) DO NOTHING;
  PERFORM teste.como_funcionario112(p_papel, p_tenant, v_sub);
END $$;
-- O retrato como quem está logado: o json, ou {"erro": "SQLSTATE mensagem"}.
CREATE OR REPLACE FUNCTION teste.retrato112(p_agora timestamptz, p_limite_estoque integer DEFAULT 30) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.jarvas_retrato_do_negocio(p_agora, 10, p_limite_estoque);
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
-- Um período do retrato.
CREATE OR REPLACE FUNCTION teste.periodo112(p_retrato jsonb, p_nome text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT p_retrato -> 'periodos' -> p_nome;
$$;
-- Executa como quem chama e devolve a recusa ("SQLSTATE mensagem"), ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa112(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- Executa como quem chama e devolve quantas linhas o comando pegou.
CREATE OR REPLACE FUNCTION teste.linhas112(p_sql text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  v_linhas integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  RETURN v_linhas;
END $$;
-- Uma venda com um pagamento, gravada pelo dono do banco.
CREATE OR REPLACE FUNCTION teste.venda112(p_id text, p_tenant uuid, p_at timestamptz, p_total numeric, p_metodo text,
                                          p_origem text DEFAULT 'pdv', p_cancelada boolean DEFAULT false,
                                          p_ajuste numeric DEFAULT 0, p_pago numeric DEFAULT NULL) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.vendas (id, total, at, tenant_id, origem, cancelada, cancelada_em, valor_ajuste)
  VALUES (p_id, p_total, p_at, p_tenant, p_origem, p_cancelada, CASE WHEN p_cancelada THEN p_at + interval '30 minutes' END, p_ajuste);
  INSERT INTO public.venda_pagamentos (venda_id, metodo, valor, tenant_id)
  VALUES (p_id, p_metodo, COALESCE(p_pago, p_total), p_tenant);
$$;
CREATE OR REPLACE FUNCTION teste.item112(p_venda text, p_tenant uuid, p_produto bigint, p_nome text, p_preco numeric, p_qtd numeric,
                                         p_cancelado boolean DEFAULT false) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.venda_itens (venda_id, product_id, nome, preco, qtd, cancelado, tenant_id)
  VALUES (p_venda, p_produto, p_nome, p_preco, p_qtd, p_cancelado, p_tenant);
$$;
-- O fuso do estabelecimento, na config do delivery.
CREATE OR REPLACE FUNCTION teste.fuso112(p_tenant uuid, p_fuso text) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.config_delivery (tenant_id, fuso) VALUES (p_tenant, p_fuso)
  ON CONFLICT (tenant_id) DO UPDATE SET fuso = EXCLUDED.fuso;
$$;
-- A gravação da contagem como o servidor: 'ok', ou a recusa.
CREATE OR REPLACE FUNCTION teste.contar112(p_tenant uuid, p_dia date, p_canal text, p_pergunta text DEFAULT NULL,
                                           p_entrada bigint DEFAULT 0, p_saida bigint DEFAULT 0, p_lidos bigint DEFAULT 0, p_gravados bigint DEFAULT 0) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM public.jarvas_contar_uso(p_tenant, p_dia, p_canal, p_pergunta, p_entrada, p_saida, p_lidos, p_gravados);
  RETURN 'ok';
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
CREATE OR REPLACE FUNCTION teste.uso112(p_tenant uuid, p_dia date) RETURNS jsonb LANGUAGE sql AS $$
  SELECT to_jsonb(u) - 'atualizado_em' FROM public.jarvas_contagem_de_uso u WHERE u.tenant_id = p_tenant AND u.dia = p_dia;
$$;
-- Funcionários da loja A com conta de login: Carla (caixa) e Gil (gerente).
CREATE OR REPLACE FUNCTION teste.funcionarios112() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email, encrypted_password) VALUES
    ('c1120000-0000-0000-0000-00000000000a', 'caixa112@loja.test', extensions.crypt('senha-da-carla', extensions.gen_salt('bf'))),
    ('c1120000-0000-0000-0000-00000000000b', 'gerente112@loja.test', extensions.crypt('senha-do-gil', extensions.gen_salt('bf')));
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id) VALUES
    (11201, 'Carla do Caixa', 'carla112', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1120000-0000-0000-0000-00000000000a'),
    (11202, 'Gil Gerente', 'gil112', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1120000-0000-0000-0000-00000000000b');
$$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA teste TO anon, authenticated, service_role;

-- As vendas do bloco 1 e 2, em Brasília: hoje (sábado 19/12) uma às 10h em
-- dinheiro com desconto e um item cancelado, uma às 22h no Pix pelo delivery
-- (01h UTC do dia 20) e uma cancelada às 12h; ontem uma às 21h30 (00h30 UTC
-- do dia 19); no sábado anterior (12/12) uma às 21h e outra às 23h30, depois
-- do mesmo horário; e em 19/11 uma às 23h (02h00 UTC do dia 20, fora dos
-- últimos 30 dias corridos) e uma às 23h30 (02h30 UTC, dentro). Loja B: uma
-- venda de hoje.
CREATE OR REPLACE FUNCTION teste.vendas112() RETURNS void LANGUAGE sql AS $$
  SELECT teste.venda112('v112-a1', 'aaaaaaaa-0000-0000-0000-000000000001', '2026-12-19 22:00-03', 100, 'pix', 'delivery');
  SELECT teste.item112('v112-a1', 'aaaaaaaa-0000-0000-0000-000000000001', 101, 'Hambúrguer A', 50, 2);
  SELECT teste.venda112('v112-a2', 'aaaaaaaa-0000-0000-0000-000000000001', '2026-12-19 10:00-03', 50, 'dinheiro', 'pdv', false, -5);
  SELECT teste.item112('v112-a2', 'aaaaaaaa-0000-0000-0000-000000000001', 102, 'Refrigerante A', 10, 5);
  SELECT teste.item112('v112-a2', 'aaaaaaaa-0000-0000-0000-000000000001', 102, 'Refrigerante A', 8, 1, true);
  SELECT teste.venda112('v112-a4', 'aaaaaaaa-0000-0000-0000-000000000001', '2026-12-19 12:00-03', 999, 'pix', 'pdv', true);
  SELECT teste.item112('v112-a4', 'aaaaaaaa-0000-0000-0000-000000000001', 101, 'Hambúrguer A', 99.9, 10);
  SELECT teste.venda112('v112-a3', 'aaaaaaaa-0000-0000-0000-000000000001', '2026-12-18 21:30-03', 70, 'credito');
  SELECT teste.venda112('v112-a5', 'aaaaaaaa-0000-0000-0000-000000000001', '2026-12-12 21:00-03', 40, 'pix');
  SELECT teste.venda112('v112-a6', 'aaaaaaaa-0000-0000-0000-000000000001', '2026-12-12 23:30-03', 30, 'pix');
  SELECT teste.venda112('v112-a7', 'aaaaaaaa-0000-0000-0000-000000000001', '2026-11-19 23:00-03', 25, 'pix');
  SELECT teste.venda112('v112-a8', 'aaaaaaaa-0000-0000-0000-000000000001', '2026-11-19 23:30-03', 15, 'pix');
  SELECT teste.venda112('v112-b1', 'bbbbbbbb-0000-0000-0000-000000000002', '2026-12-19 11:00-03', 500, 'pix');
$$;

-- 1. O dia no fuso do estabelecimento e sem venda cancelada (A-1, A-2, S-2).
BEGIN;
SELECT teste.vendas112();
SELECT teste.fuso112(:A, 'America/Sao_Paulo');
SELECT teste.como112('gerente', :A); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r112 ON COMMIT DROP AS SELECT teste.retrato112(:AGORA) AS r;
RESET ROLE;
SELECT teste.conferir((SELECT r ->> 'erro' IS NULL AND (r ->> 'versao')::int = 1 FROM r112),
  '1. a gerência lê o retrato do negócio, na versão 1 do formato');
SELECT teste.conferir((SELECT r ->> 'fuso' = 'America/Sao_Paulo' AND r ->> 'hoje' = '2026-12-19' AND r ->> 'ontem' = '2026-12-18'
                              AND r ->> 'agora_local' = '2026-12-19T23:04:00' AND (r ->> 'dia_da_semana')::int = 6 FROM r112),
  '1. às 23h04 de sábado em Brasília, hoje é sábado 19/12, mesmo com o banco em UTC já no dia 20');
SELECT teste.conferir((SELECT (teste.periodo112(r, 'hoje') ->> 'faturamento')::numeric = 150
                              AND (teste.periodo112(r, 'hoje') ->> 'numero_vendas')::int = 2
                              AND (teste.periodo112(r, 'hoje') ->> 'ticket_medio')::numeric = 75 FROM r112),
  '1. hoje soma a venda das 22h (01h UTC do dia seguinte) e deixa a cancelada de fora: R$ 150 em 2 vendas');
SELECT teste.conferir((SELECT (teste.periodo112(r, 'ontem') ->> 'faturamento')::numeric = 70
                              AND (teste.periodo112(r, 'ontem') ->> 'numero_vendas')::int = 1 FROM r112),
  '1. ontem fica com a venda das 21h30, que em UTC já era o dia 19');
SELECT teste.conferir((SELECT r -> 'por_dia_do_mes' = '[{"dia": "2026-12-12", "total": 70, "quantidade": 2},
                                                       {"dia": "2026-12-18", "total": 70, "quantidade": 1},
                                                       {"dia": "2026-12-19", "total": 150, "quantidade": 2}]'::jsonb FROM r112),
  '1. o dia a dia do mês no fuso do estabelecimento: nada no dia 20, e a cancelada fora');
SELECT teste.conferir((SELECT teste.periodo112(r, 'hoje') -> 'por_hora' = '[{"hora": 10, "total": 50, "quantidade": 1}, {"hora": 22, "total": 100, "quantidade": 1}]'::jsonb FROM r112),
  '1. por hora no fuso do estabelecimento: 10h e 22h, nunca 13h e 1h');
SELECT teste.conferir((SELECT teste.periodo112(r, 'hoje') -> 'por_metodo' = '[{"metodo": "pix", "total": 100}, {"metodo": "dinheiro", "total": 50}]'::jsonb
                              AND teste.periodo112(r, 'hoje') -> 'por_origem' = '[{"origem": "delivery", "total": 100, "quantidade": 1}, {"origem": "pdv", "total": 50, "quantidade": 1}]'::jsonb FROM r112),
  '1. por forma de pagamento e por origem, sem o Pix da venda cancelada');
SELECT teste.conferir((SELECT teste.periodo112(r, 'hoje') -> 'descontos' = '{"quantidade": 1, "total": 5}'::jsonb
                              AND teste.periodo112(r, 'hoje') -> 'itens_cancelados' = '{"quantidade": 1, "valor": 8}'::jsonb
                              AND teste.periodo112(r, 'hoje') -> 'vendas_canceladas' = '{"quantidade": 1, "total": 999}'::jsonb FROM r112),
  '1. descontos, itens cancelados e vendas canceladas do dia, cada um no seu lugar');
SELECT teste.conferir((SELECT teste.periodo112(r, 'hoje') -> 'top_produtos' = '[{"produto_id": 101, "nome": "Hambúrguer A", "unidades": 2, "receita": 100},
                                                                              {"produto_id": 102, "nome": "Refrigerante A", "unidades": 5, "receita": 50}]'::jsonb FROM r112),
  '1. os mais vendidos por produto e nome, sem os itens da venda cancelada nem o item cancelado');
SELECT teste.conferir((SELECT (teste.periodo112(r, 'hoje_comparacao') ->> 'faturamento')::numeric = 40
                              AND (teste.periodo112(r, 'ontem_comparacao') ->> 'faturamento')::numeric = 0 FROM r112),
  '1. hoje se compara com o sábado anterior até as 23h04 (a venda das 23h30 fica de fora)');
SELECT teste.conferir((SELECT (teste.periodo112(r, 'semana') ->> 'faturamento')::numeric = 220
                              AND (teste.periodo112(r, 'semana_comparacao') ->> 'faturamento')::numeric = 40 FROM r112),
  '1. a semana começa na segunda, 14/12, e se compara com a anterior até o mesmo ponto');
SELECT teste.conferir((SELECT (teste.periodo112(r, 'mes') ->> 'faturamento')::numeric = 290
                              AND (teste.periodo112(r, 'mes_comparacao') ->> 'faturamento')::numeric = 25 FROM r112),
  '1. o mês se compara com o mês passado até o mesmo dia e hora (19/11 23h04)');
SELECT teste.conferir((SELECT (teste.periodo112(r, 'ultimos_30_dias') ->> 'faturamento')::numeric = 305
                              AND (teste.periodo112(r, 'ultimos_30_dias') ->> 'numero_vendas')::int = 6 FROM r112),
  '1. os últimos 30 dias corridos, sem a cancelada');
SELECT teste.conferir((SELECT (teste.periodo112(r, 'hoje') ->> 'inicio')::timestamptz = '2026-12-19 00:00-03'
                              AND (teste.periodo112(r, 'hoje') ->> 'fim')::timestamptz = :AGORA::timestamptz FROM r112),
  '1. a janela de hoje vai da meia-noite local até agora');
SELECT teste.conferir(NOT (SELECT r::text LIKE '%500%' FROM r112),
  '1. a venda da loja B não entra em nenhum número da loja A');
ROLLBACK;

-- 2. O fuso vem do estabelecimento; inválido cai no padrão do sistema.
BEGIN;
SELECT teste.vendas112();
SELECT teste.venda112('v112-a9', :A, '2026-12-20 00:10-03', 12, 'pix');
SELECT teste.fuso112(:A, 'America/Manaus');
SELECT teste.como112('gerente', :A); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r112 ON COMMIT DROP AS SELECT teste.retrato112('2026-12-20 00:30-03') AS r;
RESET ROLE;
SELECT teste.conferir((SELECT r ->> 'fuso' = 'America/Manaus' AND r ->> 'hoje' = '2026-12-19'
                              AND (teste.periodo112(r, 'hoje') ->> 'faturamento')::numeric = 162 FROM r112),
  '2. em Manaus, 0h30 de Brasília ainda é dia 19, e a venda das 23h10 locais conta em hoje');
UPDATE public.config_delivery SET fuso = 'Lua/Base' WHERE tenant_id = :A;
SELECT teste.como112('gerente', :A); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r112b ON COMMIT DROP AS SELECT teste.retrato112('2026-12-20 00:30-03') AS r;
RESET ROLE;
SELECT teste.conferir((SELECT r ->> 'fuso' = 'America/Sao_Paulo' AND r ->> 'hoje' = '2026-12-20'
                              AND (teste.periodo112(r, 'hoje') ->> 'faturamento')::numeric = 12 FROM r112b),
  '2. fuso que não existe cai em America/Sao_Paulo, sem quebrar');
DELETE FROM public.config_delivery WHERE tenant_id = :A;
SELECT teste.como112('gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.retrato112('2026-12-20 00:30-03') ->> 'fuso' = 'America/Sao_Paulo',
  '2. sem a config do delivery, o fuso padrão');
RESET ROLE;
ROLLBACK;

-- 3. As janelas no fim do mês e na virada da semana, como o Painel.
BEGIN;
SELECT teste.fuso112(:A, 'America/Sao_Paulo');
SELECT teste.como112('gerente', :A); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r112 ON COMMIT DROP AS SELECT teste.retrato112('2027-03-31 15:00-03') AS r;
RESET ROLE;
SELECT teste.conferir((SELECT (teste.periodo112(r, 'mes_comparacao') ->> 'inicio')::timestamptz = '2027-02-01 00:00-03'
                              AND (teste.periodo112(r, 'mes_comparacao') ->> 'fim')::timestamptz = '2027-02-28 15:00-03' FROM r112),
  '3. em 31/03 às 15h, o mês passado vai até 28/02 às 15h (o último dia que existe)');
SELECT teste.conferir((SELECT (teste.periodo112(r, 'semana') ->> 'inicio')::timestamptz = '2027-03-29 00:00-03'
                              AND (teste.periodo112(r, 'semana_comparacao') ->> 'inicio')::timestamptz = '2027-03-22 00:00-03'
                              AND (teste.periodo112(r, 'semana_comparacao') ->> 'fim')::timestamptz = '2027-03-24 15:00-03' FROM r112),
  '3. a semana começa na segunda, e a passada vai até a mesma quarta e hora');
SELECT teste.conferir((SELECT (teste.periodo112(r, 'ontem') ->> 'inicio')::timestamptz = '2027-03-30 00:00-03'
                              AND (teste.periodo112(r, 'ontem_comparacao') ->> 'inicio')::timestamptz = '2027-03-23 00:00-03'
                              AND (teste.periodo112(r, 'hoje_comparacao') ->> 'fim')::timestamptz = '2027-03-24 15:00-03' FROM r112),
  '3. ontem se compara com o mesmo dia da semana anterior, e hoje com o mesmo horário');
SELECT teste.conferir((SELECT (teste.periodo112(r, 'hoje') ->> 'faturamento')::numeric = 0 AND teste.periodo112(r, 'hoje') -> 'top_produtos' = '[]'::jsonb
                              AND r -> 'por_dia_do_mes' = '[]'::jsonb FROM r112),
  '3. sem vendas, zero e listas vazias (nunca nulo)');
ROLLBACK;

-- 4. O caixa com o esperado na gaveta: a mesma conta que a retirada confere.
BEGIN;
SELECT teste.funcionarios112();
SELECT teste.fuso112(:A, 'America/Sao_Paulo');
DELETE FROM public.config WHERE tenant_id = :A AND key IN ('caixa_aberto', 'fundo_atual', 'sessao_aberta_em', 'limite_sangria');
INSERT INTO public.config (tenant_id, key, value) VALUES
  (:A, 'caixa_aberto', 'true'), (:A, 'fundo_atual', '"100"'),
  (:A, 'sessao_aberta_em', to_jsonb(to_char(date_trunc('milliseconds', now() - interval '2 hours') AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')));
-- Dinheiro da sessão: 60 pagos numa venda de 50 (conta 50). Fora: o Pix, a
-- venda cancelada e a venda de antes da abertura.
SELECT teste.venda112('v112-c1', :A, now() - interval '1 hour', 50, 'dinheiro', 'pdv', false, 0, 60);
SELECT teste.venda112('v112-c2', :A, now() - interval '50 minutes', 80, 'pix');
SELECT teste.venda112('v112-c3', :A, now() - interval '40 minutes', 30, 'dinheiro', 'pdv', true);
SELECT teste.venda112('v112-c4', :A, now() - interval '3 hours', 20, 'dinheiro');
INSERT INTO public.caixa_movimentos (tenant_id, tipo, valor, motivo, autor, sessao_aberta_em, created_at) VALUES
  (:A, 'suprimento', 20, 'troco', 'carla112', date_trunc('milliseconds', now() - interval '2 hours'), now() - interval '30 minutes'),
  (:A, 'sangria', 30, 'cofre', 'carla112', date_trunc('milliseconds', now() - interval '2 hours'), now() - interval '20 minutes');
SELECT teste.como_funcionario112('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r112 ON COMMIT DROP AS SELECT teste.retrato112(NULL) AS r;
RESET ROLE;
SELECT teste.conferir((SELECT r -> 'caixa' ->> 'aberto' = 'true' AND (r -> 'caixa' ->> 'fundo')::numeric = 100
                              AND (r -> 'caixa' ->> 'vendas_em_dinheiro')::numeric = 50 AND (r -> 'caixa' ->> 'reforcos')::numeric = 20
                              AND (r -> 'caixa' ->> 'retiradas')::numeric = 30 AND (r -> 'caixa' ->> 'esperado_na_gaveta')::numeric = 140 FROM r112),
  '4. o caixa aberto: fundo 100 + dinheiro 50 + reforço 20 - retirada 30 = 140 na gaveta');
SELECT teste.conferir((SELECT (r -> 'caixa' ->> 'aberto_desde')::timestamptz = date_trunc('milliseconds', now() - interval '2 hours')
                              AND r -> 'caixa' -> 'vendas_desde_a_abertura' = '{"quantidade": 2, "total": 130}'::jsonb FROM r112),
  '4. desde quando está aberto, e as vendas da sessão sem a cancelada');
SELECT teste.como_funcionario112('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa112($$SELECT public.registrar_movimento_caixa('sangria', 140.01, 'conferência do cenário', NULL)$$)
                      = 'GMC06 A gaveta tem R$ 140,00, não dá para retirar mais que isso.',
  '4. a retirada no banco conta a mesma gaveta: R$ 140,00');
RESET ROLE;
UPDATE public.config SET value = '"now"' WHERE tenant_id = :A AND key = 'sessao_aberta_em';
SELECT teste.como_funcionario112('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(((teste.retrato112(NULL) -> 'caixa' ->> 'contado_desde')::timestamptz
                        = date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo')
                      AND teste.retrato112(NULL) -> 'caixa' -> 'aberto_desde' = 'null'::jsonb,
  '4. sessão fora do formato: conta desde o começo do dia local, como a retirada');
RESET ROLE;
UPDATE public.config SET value = 'false' WHERE tenant_id = :A AND key = 'caixa_aberto';
SELECT teste.como_funcionario112('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.retrato112(NULL) -> 'caixa' = '{"aberto": false}'::jsonb,
  '4. caixa fechado: só diz que está fechado, sem esperado na gaveta');
RESET ROLE;
ROLLBACK;

-- 5. Contas vencidas e da semana, só para a gerência com a permissão Financeiro.
BEGIN;
SELECT teste.fuso112(:A, 'America/Sao_Paulo');
INSERT INTO public.lancamentos (tenant_id, tipo, categoria, descricao, valor, competencia, vencimento, status) VALUES
  (:A, 'despesa', 'Energia', 'Conta de luz', 300, '2026-12-01', '2026-12-18', 'previsto'),
  (:A, 'despesa', 'Fornecedor', 'Boleto antigo', 100, '2026-11-01', '2026-12-01', 'vencido'),
  (:A, 'despesa', 'Aluguel', NULL, 80, '2026-12-01', '2026-12-22', 'previsto'),
  (:A, 'despesa', 'Internet', 'Fora da semana', 60, '2026-12-01', '2026-12-26', 'previsto'),
  (:A, 'despesa', 'Energia', 'Paga', 500, '2026-12-01', '2026-12-18', 'pago'),
  (:A, 'despesa', 'Energia', 'Cancelada', 700, '2026-12-01', '2026-12-18', 'cancelado'),
  (:A, 'receita', 'Fiado', 'Cliente do fiado', 45, '2026-12-01', '2026-12-17', 'previsto'),
  (:A, 'despesa', 'Outros', 'Sem vencimento', 90, '2026-12-01', NULL, 'previsto'),
  (:B, 'despesa', 'Energia', 'Da loja B', 900, '2026-12-01', '2026-12-18', 'previsto');
SELECT teste.como112('gerente', :A); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r112 ON COMMIT DROP AS SELECT teste.retrato112(:AGORA) AS r;
RESET ROLE;
SELECT teste.conferir((SELECT r -> 'contas' -> 'a_pagar' = '{"vencidas": {"quantidade": 2, "total": 400}, "vencem_em_7_dias": {"quantidade": 1, "total": 80}}'::jsonb
                              AND r -> 'contas' -> 'a_receber' = '{"vencidas": {"quantidade": 1, "total": 45}, "vencem_em_7_dias": {"quantidade": 0, "total": 0}}'::jsonb FROM r112),
  '5. a pagar: 2 vencidas (R$ 400) e 1 da semana (R$ 80); a receber: 1 vencida; pagas, canceladas, sem data e da loja B fora');
SELECT teste.conferir((SELECT jsonb_path_query_array(r -> 'contas' -> 'lista', '$[*].valor') = '[100, 45, 300, 80]'::jsonb
                              AND (r -> 'contas' -> 'lista' -> 3 ->> 'vencida')::boolean IS FALSE FROM r112),
  '5. a lista começa pelas vencidas, da mais antiga à mais nova, e depois as da semana');
SELECT teste.como112('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.retrato112(:AGORA) -> 'contas' = '{"sem_permissao": true}'::jsonb,
  '5. para o caixa as contas vão marcadas sem permissão, nunca zeradas');
RESET ROLE;
ROLLBACK;

-- 6. O estoque crítico já com o nome, do mais crítico ao menos, com teto. O
-- estoque que a base dos cenários já tem na loja A sai antes, nesta transação.
BEGIN;
DELETE FROM public.estoque WHERE tenant_id = :A;
INSERT INTO public.products (id, name, price, category, active, tenant_id) VALUES
  (112001, 'Leite', 5, 'Insumos', true, :A),
  (112002, 'Pão', 1, 'Insumos', true, :A),
  (112003, 'Café', 30, 'Insumos', true, :A),
  (112004, 'Açúcar', 4, 'Insumos', true, :A),
  (112005, 'Tirado do cardápio', 4, 'Insumos', false, :A),
  (112006, 'Sobrando', 4, 'Insumos', true, :A),
  (112007, repeat('X', 100), 4, 'Insumos', true, :A),
  (112099, 'Da loja B', 4, 'Insumos', true, :B);
INSERT INTO public.products (id, name, price, category, active, tenant_id)
SELECT 112010 + g, 'Item ' || lpad(g::text, 2, '0'), 1, 'Insumos', true, :A FROM generate_series(0, 29) g;
INSERT INTO public.estoque (produto_id, quantidade, minimo, tenant_id) VALUES
  (112001, 0, 10, :A), (112002, 5, 10, :A), (112003, 1, 10, :A), (112004, 10, 10, :A),
  (112005, 0, 10, :A), (112006, 50, 10, :A), (112007, 2, 4, :A), (112099, 0, 10, :B);
INSERT INTO public.estoque (produto_id, quantidade, minimo, tenant_id)
SELECT 112010 + g, 3, 5, :A FROM generate_series(0, 29) g;
SELECT teste.como112('gerente', :A); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r112 ON COMMIT DROP AS SELECT teste.retrato112(:AGORA) AS r, teste.retrato112(:AGORA, 100) AS todos;
RESET ROLE;
SELECT teste.conferir((SELECT (r -> 'estoque_critico' ->> 'total')::int = 35 AND jsonb_array_length(r -> 'estoque_critico' -> 'itens') = 30 FROM r112),
  '6. 35 produtos no mínimo ou abaixo, e a lista corta em 30 com o total junto (A-4)');
SELECT teste.conferir((SELECT jsonb_path_query_array(r -> 'estoque_critico' -> 'itens', '$[0 to 3].nome') = to_jsonb(ARRAY['Leite', 'Café', 'Pão', repeat('X', 60)]) FROM r112),
  '6. o zerado primeiro, depois a maior falta em relação ao mínimo; o nome vem cortado em 60');
SELECT teste.conferir((SELECT todos -> 'estoque_critico' -> 'itens' -> 34 ->> 'nome' = 'Açúcar'
                              AND NOT (todos -> 'estoque_critico')::text LIKE '%Tirado do cardápio%'
                              AND NOT (todos -> 'estoque_critico')::text LIKE '%Sobrando%'
                              AND NOT (todos -> 'estoque_critico')::text LIKE '%loja B%' FROM r112),
  '6. no mínimo exato vai por último; produto fora do cardápio, sobrando e da loja B ficam de fora');
ROLLBACK;

-- 7. Quem lê, e o que não lê.
BEGIN;
SELECT teste.vendas112();
SELECT teste.conferir((SELECT NOT p.prosecdef FROM pg_proc p WHERE p.oid = 'public.jarvas_retrato_do_negocio(timestamptz, integer, integer)'::regprocedure),
  '7. o retrato é SECURITY INVOKER: a RLS de quem chama vale');
SELECT teste.conferir(to_regprocedure('public.jarvas_resumo_vendas(timestamptz, integer)') IS NOT NULL,
  '7. a jarvas_resumo_vendas antiga continua existindo, para a função de borda publicada antes do deploy');
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(teste.retrato112(:AGORA) ->> 'erro' LIKE '42501 permission denied%',
  '7. visitante sem login não chama o retrato');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "authenticated", "sub": "c1120000-0000-0000-0000-0000000000ff"}', true); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.retrato112(:AGORA) ->> 'erro' = '42501 O retrato do negócio só sai dentro de um estabelecimento.',
  '7. sem estabelecimento no login, recusa em vez de devolver zero');
RESET ROLE;
SELECT teste.como112('gerente', :B); SET LOCAL ROLE authenticated;
SELECT teste.conferir((teste.periodo112(teste.retrato112(:AGORA), 'hoje') ->> 'faturamento')::numeric = 500,
  '7. a gerência da loja B vê só a venda da loja B');
RESET ROLE;
INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
VALUES (:A, 'cancelado', current_date + 30, 3)
ON CONFLICT (tenant_id) DO UPDATE SET status = 'cancelado';
SELECT teste.como112('gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.retrato112(:AGORA) ->> 'erro' = '42501 O estabelecimento está bloqueado pela mensalidade, os números não podem ser lidos agora.',
  '7. com a mensalidade bloqueada, recusa em vez de dizer que não houve venda (A-3)');
RESET ROLE;
ROLLBACK;

-- 8. A contagem de uso: só o servidor grava, sem o texto da pergunta.
BEGIN;
SET LOCAL ROLE service_role;
SELECT teste.conferir(teste.contar112(:A, '2026-12-19', 'ia', NULL, 1200, 300, 2600, 0) = 'ok'
                  AND teste.contar112(:A, '2026-12-19', 'ia', NULL, 1200, 300, 2600, 0) = 'ok',
  '8. o servidor grava duas perguntas pagas com os tokens');
SELECT teste.conferir(teste.contar112(:A, '2026-12-19', 'menu', 'quanto_vendi_hoje') = 'ok'
                  AND teste.contar112(:A, '2026-12-19', 'menu', 'quanto_vendi_hoje') = 'ok'
                  AND teste.contar112(:A, '2026-12-19', 'sugestao', 'tem_conta_vencida') = 'ok'
                  AND teste.contar112(:A, '2026-12-19', 'recusa') = 'ok'
                  AND teste.contar112(:A, '2026-12-19', 'ia', NULL, -50, -1, NULL, NULL) = 'ok',
  '8. menu, sugestão e recusa, com o código da pergunta pronta; tokens negativos ou vazios contam zero');
RESET ROLE;
SELECT teste.conferir(teste.uso112(:A, '2026-12-19') = jsonb_build_object(
    'tenant_id', 'aaaaaaaa-0000-0000-0000-000000000001', 'dia', '2026-12-19',
    'pelo_menu', 2, 'pela_sugestao', 1, 'recusadas', 1, 'pela_ia', 3,
    'perguntas_prontas', '{"quanto_vendi_hoje": 2, "tem_conta_vencida": 1}'::jsonb,
    'tokens_entrada', 2400, 'tokens_saida', 600, 'tokens_cache_lidos', 5200, 'tokens_cache_gravados', 0),
  '8. a linha do dia soma tudo, sem nenhum texto de pergunta');
SET LOCAL ROLE service_role;
SELECT teste.conferir(teste.contar112(:A, '2026-12-19', 'outro') = '22023 Canal de uso desconhecido.',
  '8. canal desconhecido é recusado');
SELECT teste.conferir(teste.contar112(:A, '2026-12-19', 'menu', 'Quanto vendi hoje?') = '22023 A contagem guarda só o código da pergunta pronta, nunca o texto da pergunta.'
                  AND teste.contar112(:A, '2026-12-19', 'ia', 'quanto_vendi_hoje') = '22023 A contagem guarda só o código da pergunta pronta, nunca o texto da pergunta.',
  '8. texto no lugar do código, ou código na pergunta paga, é recusado');
SELECT teste.conferir(teste.contar112(NULL, '2026-12-19', 'ia') = '22023 A contagem de uso precisa do estabelecimento e do dia.',
  '8. sem estabelecimento não grava');
RESET ROLE;
SELECT teste.como112('gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.contar112(:A, '2026-12-19', 'ia', NULL, 1, 1) LIKE '42501 permission denied%',
  '8. quem está logado não grava a contagem, nem a gerência');
SELECT teste.conferir((SELECT count(*) FROM public.jarvas_contagem_de_uso) = 1,
  '8. a gerência lê a contagem do próprio estabelecimento');
SELECT teste.conferir(teste.recusa112($$INSERT INTO public.jarvas_contagem_de_uso (tenant_id, dia) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', '2026-12-20')$$) LIKE '42501 permission denied%'
                  AND teste.recusa112($$UPDATE public.jarvas_contagem_de_uso SET pela_ia = 0$$) LIKE '42501 permission denied%'
                  AND teste.recusa112($$DELETE FROM public.jarvas_contagem_de_uso$$) LIKE '42501 permission denied%',
  '8. ninguém logado escreve direto na tabela');
RESET ROLE;
SELECT teste.como112('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) FROM public.jarvas_contagem_de_uso) = 0,
  '8. o caixa não lê a contagem');
RESET ROLE;
SELECT teste.como112('gerente', :B); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) FROM public.jarvas_contagem_de_uso) = 0,
  '8. a gerência da loja B não lê a contagem da loja A');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa112($$SELECT 1 FROM public.jarvas_contagem_de_uso$$) LIKE '42501 permission denied%',
  '8. visitante não lê a contagem');
RESET ROLE;
ROLLBACK;

-- 9. A limpeza dos 90 dias, só pelo servidor.
BEGIN;
INSERT INTO public.jarvas_contagem_de_uso (tenant_id, dia, pela_ia)
SELECT :A, (now() AT TIME ZONE 'America/Sao_Paulo')::date - d, 1 FROM unnest(ARRAY[91, 90, 89, 0]) d;
SET LOCAL ROLE service_role;
SELECT teste.conferir(public.limpar_jarvas_contagem_de_uso(90) = 1,
  '9. apaga só o que passou de 90 dias');
SELECT teste.conferir(teste.recusa112($$SELECT public.limpar_jarvas_contagem_de_uso(29)$$) = '22023 Limpar exige pelo menos 30 dias de contagem na tabela.',
  '9. menos de 30 dias é recusado');
RESET ROLE;
SELECT teste.conferir((SELECT array_agg((now() AT TIME ZONE 'America/Sao_Paulo')::date - dia ORDER BY dia DESC) FROM public.jarvas_contagem_de_uso WHERE tenant_id = :A) = ARRAY[0, 89, 90],
  '9. ficam os últimos 90 dias');
SELECT teste.como112('gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa112($$SELECT public.limpar_jarvas_contagem_de_uso(90)$$) LIKE '42501 permission denied%',
  '9. quem está logado não chama a limpeza');
RESET ROLE;
SELECT teste.conferir(CASE WHEN NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN true
                           ELSE teste.linhas112($$SELECT 1 FROM cron.job WHERE jobname = 'limpar-jarvas-contagem-de-uso'$$) = 1 END,
  '9. com o pg_cron ligado a limpeza fica agendada; sem ele, a migration aplica do mesmo jeito e só avisa');
ROLLBACK;

-- 10. Formas de pagamento pelo id inteiro, com quantas houve e o nome que o
-- estabelecimento deu (ajuste 1 da revisão). Hoje: uma forma personalizada
-- com nome comprido (id de 80 caracteres) e mais 30 formas, 31 ao todo. A
-- lista vai até 30, para a função de borda somar pelo nome antes de cortar
-- em 10 (ajuste da revisão de segurança, ponto 4).
BEGIN;
SELECT teste.fuso112(:A, 'America/Sao_Paulo');
SELECT teste.venda112('v112-f0', :A, '2026-12-19 09:00-03', 100, 'custom_' || repeat('cartao_da_loja_', 4) || '1783529650712');
SELECT teste.venda112('v112-f' || g, :A, '2026-12-19 10:00-03'::timestamptz + make_interval(mins => g), 10 + g, 'forma112_' || lpad(g::text, 2, '0'))
  FROM generate_series(1, 30) g;
DELETE FROM public.config WHERE tenant_id IN (:A, :B) AND key = 'metodos_custom';
INSERT INTO public.config (tenant_id, key, value) VALUES
  (:A, 'metodos_custom', jsonb_build_array(
    jsonb_build_object('id', 'custom_' || repeat('cartao_da_loja_', 4) || '1783529650712', 'label', 'Cartão da Loja'),
    jsonb_build_object('id', 'custom_vale_112', 'label', repeat('V', 100)),
    jsonb_build_object('id', 'custom_sem_nome_112', 'label', '   '),
    jsonb_build_object('id', 42, 'label', 'Id que não é texto'),
    '"lixo"'::jsonb)),
  (:B, 'metodos_custom', '[{"id": "custom_da_loja_b_112", "label": "Da loja B"}]');
SELECT teste.como112('gerente', :A); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r112 ON COMMIT DROP AS SELECT teste.retrato112(:AGORA) AS r;
RESET ROLE;
SELECT teste.conferir((SELECT teste.periodo112(r, 'hoje') -> 'por_metodo' -> 0
                              = jsonb_build_object('metodo', 'custom_' || repeat('cartao_da_loja_', 4) || '1783529650712', 'total', 100) FROM r112),
  '10. o id da forma de pagamento vem inteiro (80 caracteres), para achar o nome que o estabelecimento deu');
SELECT teste.conferir((SELECT jsonb_array_length(teste.periodo112(r, 'hoje') -> 'por_metodo') = 30
                              AND (teste.periodo112(r, 'hoje') ->> 'formas_de_pagamento')::int = 31
                              AND NOT (teste.periodo112(r, 'hoje') -> 'por_metodo')::text LIKE '%forma112_01%'
                              AND (teste.periodo112(r, 'hoje') -> 'por_metodo')::text LIKE '%forma112_02%' FROM r112),
  '10. a lista vai até 30 formas, da que mais entrou, e diz que houve 31 (a função de borda soma pelo nome antes de cortar em 10)');
SELECT teste.conferir((SELECT (teste.periodo112(r, 'ontem') ->> 'formas_de_pagamento')::int = 0
                              AND teste.periodo112(r, 'ontem') -> 'por_metodo' = '[]'::jsonb FROM r112),
  '10. sem venda na janela, zero formas e a lista vazia');
SELECT teste.conferir((SELECT r -> 'rotulos_de_pagamento' = jsonb_build_object(
                                'custom_' || repeat('cartao_da_loja_', 4) || '1783529650712', 'Cartão da Loja',
                                'custom_vale_112', repeat('V', 60)) FROM r112),
  '10. os nomes que o estabelecimento deu às formas, cortados em 60; sem nome, id que não é texto e lixo ficam de fora');
SELECT teste.conferir(NOT (SELECT r::text LIKE '%Da loja B%' FROM r112),
  '10. o nome que a loja B deu às formas dela não vai para a loja A');
UPDATE public.config SET value = '{"id": "custom_x"}' WHERE tenant_id = :A AND key = 'metodos_custom';
SELECT teste.como112('gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.retrato112(:AGORA) -> 'rotulos_de_pagamento' = '{}'::jsonb,
  '10. metodos_custom fora do formato (não é lista) não quebra o retrato: nenhum nome');
RESET ROLE;
ROLLBACK;

-- 11. Cada bloco do retrato só para quem tem a permissão da tela, lida no
-- cadastro do login como o app lê (ajuste da revisão de segurança, A-1): as
-- contas com Financeiro, as vendas e o dia a dia com Relatórios, o caixa com
-- Frente de Caixa e o estoque com Estoque. A exceção do funcionário vale por
-- cima do cargo do estabelecimento, que vale por cima do padrão do cargo.
-- Antes, o gerente com o Financeiro desligado lia as contas pela conversa do
-- Jarvas, com a tela Financeiro escondida para ele.
BEGIN;
SELECT teste.vendas112();
SELECT teste.fuso112(:A, 'America/Sao_Paulo');
SELECT teste.funcionarios112();
DELETE FROM public.role_permissions WHERE tenant_id IN (:A, :B);
INSERT INTO public.lancamentos (tenant_id, tipo, categoria, descricao, valor, competencia, vencimento, status) VALUES
  (:A, 'despesa', 'Aluguel', 'Aluguel do salão', 750, '2026-12-01', '2026-12-22', 'previsto');
-- Gil, gerente, com o Financeiro desligado só para ele.
UPDATE public.users SET permissions = '{"financeiro": false}' WHERE id = 11202;
SELECT teste.como_funcionario112('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r112 ON COMMIT DROP AS SELECT teste.retrato112(:AGORA) AS r;
RESET ROLE;
SELECT teste.conferir((SELECT r -> 'contas' = '{"sem_permissao": true}'::jsonb AND NOT r::text LIKE '%Aluguel do salão%' FROM r112),
  '11. o gerente com o Financeiro desligado não recebe as contas, nem a descrição de nenhuma (A-1)');
SELECT teste.conferir((SELECT r -> 'permissoes' = '{"relatorio": true, "financeiro": false, "estoque": true, "pdv": true}'::jsonb
                              AND (teste.periodo112(r, 'hoje') ->> 'faturamento')::numeric = 150
                              AND r -> 'caixa' ? 'aberto' AND r -> 'estoque_critico' ? 'total' FROM r112),
  '11. o resto do retrato continua, e ele diz o que a pessoa pode ver');
-- O cargo gerente do estabelecimento com as quatro telas desligadas.
UPDATE public.users SET permissions = NULL WHERE id = 11202;
INSERT INTO public.role_permissions (tenant_id, role, permissions)
VALUES (:A, 'gerente', '{"relatorio": false, "financeiro": false, "estoque": false, "pdv": false}');
SELECT teste.como_funcionario112('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r112b ON COMMIT DROP AS SELECT teste.retrato112(:AGORA) AS r;
RESET ROLE;
SELECT teste.conferir((SELECT r -> 'periodos' = '{"sem_permissao": true}'::jsonb AND r -> 'por_dia_do_mes' = '{"sem_permissao": true}'::jsonb
                              AND r -> 'caixa' = '{"sem_permissao": true}'::jsonb AND r -> 'contas' = '{"sem_permissao": true}'::jsonb
                              AND r -> 'estoque_critico' = '{"sem_permissao": true}'::jsonb
                              AND NOT r::text LIKE '%Aluguel%' AND NOT r::text LIKE '%Hambúrguer%' FROM r112b),
  '11. com Relatórios, Frente de Caixa, Financeiro e Estoque desligados no cargo, nenhum bloco sai, e nada vira zero');
-- A exceção do funcionário vale por cima do cargo.
UPDATE public.users SET permissions = '{"financeiro": true}' WHERE id = 11202;
SELECT teste.como_funcionario112('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r112c ON COMMIT DROP AS SELECT teste.retrato112(:AGORA) AS r;
RESET ROLE;
SELECT teste.conferir((SELECT r -> 'contas' -> 'lista' -> 0 ->> 'descricao' = 'Aluguel do salão'
                              AND r -> 'periodos' = '{"sem_permissao": true}'::jsonb FROM r112c),
  '11. com o Financeiro liberado só para ele, as contas voltam, e o resto segue o cargo');
-- O cargo de outro estabelecimento não vale aqui.
DELETE FROM public.role_permissions WHERE tenant_id = :A;
UPDATE public.users SET permissions = NULL WHERE id = 11202;
INSERT INTO public.role_permissions (tenant_id, role, permissions) VALUES (:B, 'gerente', '{"financeiro": false}');
SELECT teste.como_funcionario112('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir((teste.retrato112(:AGORA) -> 'permissoes' ->> 'financeiro')::boolean IS TRUE,
  '11. o cargo gerente da loja B, com o Financeiro desligado, não muda o gerente da loja A');
RESET ROLE;
-- Login sem cadastro neste estabelecimento, cadastro desativado e cargo rebaixado.
SELECT teste.como('gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.retrato112(:AGORA) -> 'permissoes' = '{"relatorio": false, "financeiro": false, "estoque": false, "pdv": false}'::jsonb
                      AND teste.retrato112(:AGORA) -> 'contas' = '{"sem_permissao": true}'::jsonb
                      AND teste.retrato112(:AGORA) -> 'periodos' = '{"sem_permissao": true}'::jsonb,
  '11. login de gerente sem cadastro no estabelecimento não vê bloco nenhum');
RESET ROLE;
UPDATE public.users SET active = false WHERE id = 11202;
SELECT teste.como_funcionario112('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.retrato112(:AGORA) -> 'permissoes' = '{"relatorio": false, "financeiro": false, "estoque": false, "pdv": false}'::jsonb,
  '11. o cadastro desativado, com o token ainda valendo, não vê bloco nenhum');
RESET ROLE;
UPDATE public.users SET active = true, role = 'caixa' WHERE id = 11202;
SELECT teste.como_funcionario112('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.retrato112(:AGORA) -> 'permissoes' = '{"relatorio": false, "financeiro": false, "estoque": false, "pdv": true}'::jsonb,
  '11. rebaixado a caixa com o token de gerente ainda valendo: vale o cargo do cadastro');
RESET ROLE;
-- O caixa com o Financeiro liberado: a regra de lancamentos no banco é só da
-- gerência, então as contas vão marcadas sem permissão, nunca zeradas.
UPDATE public.users SET permissions = '{"financeiro": true}' WHERE id = 11201;
SELECT teste.como_funcionario112('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.retrato112(:AGORA) -> 'contas' = '{"sem_permissao": true}'::jsonb,
  '11. o caixa com o Financeiro liberado não recebe contas zeradas: vão marcadas sem permissão');
RESET ROLE;
ROLLBACK;
