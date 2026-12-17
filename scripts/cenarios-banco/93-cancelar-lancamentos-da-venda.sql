-- Cenários da 20270202 (TD029, rodada 201): venda cancelada com o login do
-- caixa cancela também o lançamento dela no Financeiro.
--
-- O caixa só tem a regra de INSERT em `lancamentos` (lancamentos_insert_venda_caixa):
-- o UPDATE direto que o app fazia pegava zero linhas, sem erro, e a venda
-- cancelada continuava somando no Financeiro. A função
-- cancelar_lancamentos_da_venda faz o cancelamento como dono, e por isso ela
-- mesma confere o cargo, o estabelecimento, a mensalidade e que a venda já foi
-- cancelada, e só mexe no lançamento de origem venda daquela venda.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como_usuario(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;

-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa_do_cancelamento(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- Executa como quem chama e devolve quantas linhas o comando pegou.
CREATE OR REPLACE FUNCTION teste.linhas_do_comando(p_sql text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  v_linhas integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  RETURN v_linhas;
END $$;
GRANT EXECUTE ON FUNCTION teste.como_usuario(text, uuid, uuid), teste.recusa_do_cancelamento(text),
  teste.linhas_do_comando(text) TO anon, authenticated;

-- Funcionários das duas lojas, com a conta de login de cada um.
CREATE OR REPLACE FUNCTION teste.funcionarios_do_cancelamento() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email) VALUES
    ('ca000000-0000-0000-0000-00000000000a', 'caixa-a@loja.test'),
    ('ca000000-0000-0000-0000-00000000000b', 'gerente-a@loja.test'),
    ('ca000000-0000-0000-0000-00000000000c', 'garcom-a@loja.test'),
    ('ca000000-0000-0000-0000-00000000000d', 'caixa-b@loja.test');
  INSERT INTO public.users (id, name, username, role, tenant_id, auth_id) VALUES
    (9301, 'Carla do Caixa', 'carla', 'caixa', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000a'),
    (9302, 'Gil Gerente', 'gil', 'gerente', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000b'),
    (9303, 'Gabi Garçom', 'gabi', 'garcom', 'aaaaaaaa-0000-0000-0000-000000000001', 'ca000000-0000-0000-0000-00000000000c'),
    (9304, 'Bia do Caixa B', 'bia', 'caixa', 'bbbbbbbb-0000-0000-0000-000000000002', 'ca000000-0000-0000-0000-00000000000d');
$$;

-- Vendas e lançamentos das duas lojas, gravados como o banco tem hoje.
--   v-a1: venda da loja A já cancelada, com dois lançamentos de venda (o pago
--         e o fiado), um manual que cita a venda e um de venda já cancelado antes.
--   v-a2: venda da loja A que continua valendo.
--   v-b1: venda da loja B já cancelada.
CREATE OR REPLACE FUNCTION teste.vendas_do_cancelamento() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.vendas (id, total, tenant_id, cancelada, motivo_cancelamento, cancelada_por, cancelada_em) VALUES
    ('v-a1', 30, 'aaaaaaaa-0000-0000-0000-000000000001', true, 'cliente desistiu', 'Carla do Caixa', now()),
    ('v-a2', 25, 'aaaaaaaa-0000-0000-0000-000000000001', false, NULL, NULL, NULL),
    ('v-b1', 40, 'bbbbbbbb-0000-0000-0000-000000000002', true, 'erro', 'Bia do Caixa B', now());
  INSERT INTO public.lancamentos (id, tipo, categoria, valor, competencia, status, origem, venda_id, tenant_id,
                                  cancelado_por, cancelado_em, motivo_cancelamento) VALUES
    ('c1000000-0000-0000-0000-000000000001', 'receita', 'vendas', 20, current_date, 'recebido', 'venda', 'v-a1',
     'aaaaaaaa-0000-0000-0000-000000000001', NULL, NULL, NULL),
    ('c1000000-0000-0000-0000-000000000002', 'receita', 'vendas', 10, current_date, 'previsto', 'venda', 'v-a1',
     'aaaaaaaa-0000-0000-0000-000000000001', NULL, NULL, NULL),
    ('c1000000-0000-0000-0000-000000000003', 'receita', 'outros', 5, current_date, 'previsto', 'manual', 'v-a1',
     'aaaaaaaa-0000-0000-0000-000000000001', NULL, NULL, NULL),
    ('c1000000-0000-0000-0000-000000000004', 'receita', 'vendas', 7, current_date, 'cancelado', 'venda', 'v-a1',
     'aaaaaaaa-0000-0000-0000-000000000001', 'Gerente de antes', now() - interval '1 day', 'acerto antigo'),
    ('c1000000-0000-0000-0000-000000000005', 'receita', 'vendas', 25, current_date, 'recebido', 'venda', 'v-a2',
     'aaaaaaaa-0000-0000-0000-000000000001', NULL, NULL, NULL),
    ('c1000000-0000-0000-0000-000000000006', 'receita', 'vendas', 40, current_date, 'recebido', 'venda', 'v-b1',
     'bbbbbbbb-0000-0000-0000-000000000002', NULL, NULL, NULL);
$$;

-- 1. O defeito: o caixa, direto na tabela, não cancela nada (e continua sem
-- poder, a correção não abre a tabela para ele). A função cancela os dois
-- lançamentos de venda da venda cancelada, com quem, quando e o motivo.
BEGIN;
SELECT teste.funcionarios_do_cancelamento();
SELECT teste.vendas_do_cancelamento();

SELECT teste.como_usuario('caixa', :A, 'ca000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas_do_comando($$UPDATE public.lancamentos SET status = 'cancelado' WHERE venda_id = 'v-a1'$$) = 0,
  '1. o caixa, direto na tabela, não cancela o lançamento da venda (o defeito, e a tabela continua fechada para ele)');
SELECT teste.conferir(public.cancelar_lancamentos_da_venda('v-a1', 'cliente desistiu') = 2,
  '1. a função cancela os dois lançamentos de venda e devolve quantos cancelou');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 2 FROM public.lancamentos
                        WHERE id IN ('c1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002')
                          AND status = 'cancelado' AND cancelado_por = 'Carla do Caixa'
                          AND cancelado_em IS NOT NULL AND cancelado_em > now() - interval '1 minute'
                          AND motivo_cancelamento = 'cliente desistiu'),
  '1. o pago e o fiado ficam cancelados, com o nome de quem está logado, a hora e o motivo');
SELECT teste.conferir((SELECT status = 'previsto' AND cancelado_por IS NULL
                         FROM public.lancamentos WHERE id = 'c1000000-0000-0000-0000-000000000003'),
  '1. o lançamento manual que cita a venda não é tocado');
SELECT teste.conferir((SELECT cancelado_por = 'Gerente de antes' AND motivo_cancelamento = 'acerto antigo'
                         FROM public.lancamentos WHERE id = 'c1000000-0000-0000-0000-000000000004'),
  '1. o lançamento já cancelado antes guarda quem cancelou e por quê');
SELECT teste.conferir((SELECT count(*) = 2 FROM public.lancamentos
                        WHERE id IN ('c1000000-0000-0000-0000-000000000005', 'c1000000-0000-0000-0000-000000000006')
                          AND status = 'recebido' AND cancelado_por IS NULL),
  '1. o lançamento da outra venda da loja e o da loja B não mudam');
ROLLBACK;

-- 2. O gerente também cancela; chamar de novo não cancela nada a mais.
BEGIN;
SELECT teste.funcionarios_do_cancelamento();
SELECT teste.vendas_do_cancelamento();
SELECT teste.como_usuario('gerente', :A, 'ca000000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(public.cancelar_lancamentos_da_venda('v-a1', 'conferência do gerente') = 2,
  '2. o gerente cancela os lançamentos da venda cancelada');
SELECT teste.conferir(public.cancelar_lancamentos_da_venda('v-a1', 'de novo') = 0,
  '2. a segunda chamada não pega nada');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 2 FROM public.lancamentos
                        WHERE venda_id = 'v-a1' AND origem = 'venda' AND cancelado_por = 'Gil Gerente'
                          AND motivo_cancelamento = 'conferência do gerente'),
  '2. a segunda chamada não regrava quem cancelou nem o motivo');
ROLLBACK;

-- 3. As recusas: cargo sem permissão, venda de outra loja, venda que continua
-- valendo, loja bloqueada pela mensalidade e visitante sem login.
BEGIN;
SELECT teste.funcionarios_do_cancelamento();
SELECT teste.vendas_do_cancelamento();

SELECT teste.como_usuario('garcom', :A, 'ca000000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_do_cancelamento($$SELECT public.cancelar_lancamentos_da_venda('v-a1', 'x')$$)
  = '42501 Seu usuário não pode cancelar lançamentos do Financeiro.',
  '3. o garçom é recusado');
RESET ROLE;

SELECT teste.como_usuario('caixa', :A, 'ca000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_do_cancelamento($$SELECT public.cancelar_lancamentos_da_venda('v-b1', 'x')$$)
  = 'P0002 Venda não encontrada neste estabelecimento.',
  '3. o caixa da loja A não cancela o lançamento de uma venda da loja B');
SELECT teste.conferir(teste.recusa_do_cancelamento($$SELECT public.cancelar_lancamentos_da_venda('v-a2', 'x')$$)
  = '55000 Esta venda não está cancelada, e o lançamento dela só é cancelado junto com ela.',
  '3. o caixa não cancela o lançamento de uma venda que continua valendo');
SELECT teste.conferir(teste.recusa_do_cancelamento($$SELECT public.cancelar_lancamentos_da_venda('nao-existe', 'x')$$)
  = 'P0002 Venda não encontrada neste estabelecimento.',
  '3. venda que não existe é recusada');
RESET ROLE;

SELECT teste.como_usuario('caixa', NULL, 'ca000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_do_cancelamento($$SELECT public.cancelar_lancamentos_da_venda('v-a1', 'x')$$)
  = 'P0002 Venda não encontrada neste estabelecimento.',
  '3. sem estabelecimento no login, nenhuma venda é encontrada');
RESET ROLE;

INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
VALUES (:A, 'cancelado', current_date + 30, 3)
ON CONFLICT (tenant_id) DO UPDATE SET status = 'cancelado';
SELECT teste.como_usuario('caixa', :A, 'ca000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_do_cancelamento($$SELECT public.cancelar_lancamentos_da_venda('v-a1', 'x')$$)
  = '42501 O estabelecimento está bloqueado pela mensalidade.',
  '3. loja bloqueada pela mensalidade não cancela pela função, como já não cancela pela tabela');
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa_do_cancelamento($$SELECT public.cancelar_lancamentos_da_venda('v-a1', 'x')$$)
  LIKE '42501 permission denied%',
  '3. visitante sem login não chama a função');
RESET ROLE;

SELECT teste.conferir((SELECT count(*) = 0 FROM public.lancamentos
                        WHERE id::text LIKE 'c1000000-%' AND status = 'cancelado'
                          AND id <> 'c1000000-0000-0000-0000-000000000004'),
  '3. nenhuma recusa cancelou lançamento nenhum');
ROLLBACK;
