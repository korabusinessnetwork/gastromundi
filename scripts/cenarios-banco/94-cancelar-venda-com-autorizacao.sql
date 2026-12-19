-- Cenários da 20270203 (TD035, rodada 205): cancelar uma venda fechada com a
-- senha do gerente conferida no banco.
--
-- Antes, a senha era conferida só na tela: o app chamava verificar_senha_admin
-- e depois fazia um UPDATE direto em `vendas`, que a regra vendas_all_caixa_up
-- e o gatilho venda_so_cancelamento deixavam o caixa fazer. Pela API, o caixa
-- cancelava sem gerente. Agora a função cancelar_venda_fechada confere cargo,
-- estabelecimento, mensalidade, motivo, venda e senha, e só então cancela a
-- venda e os lançamentos dela; o gatilho recusa o cancelamento direto.
--
-- Ajuste da revisão da rodada 205 (blocos 6 e 7): o usuário comum também não
-- reescreve a trilha de uma venda já cancelada, não insere venda já cancelada
-- e não cancela pelo upsert; e o admin cancela pela função com a senha do
-- gerente.
--
-- Terceira revisão: as tentativas de cancelar, reescrever a trilha e inserir
-- venda cancelada conferem a mensagem do gatilho, e não só o 42501, que é
-- também o da RLS.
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
-- O erro desfaz o que o comando fez, como desfaz a chamada inteira no PostgREST.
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
-- A recusa veio do gatilho do UPDATE (venda_so_cancelamento) ou do INSERT
-- (venda_nasce_sem_cancelamento), pelo código e pelo começo da mensagem de cada
-- um. O 42501 sozinho não prova nada: é também o da RLS que recusa a linha, e a
-- conferência passaria sem o gatilho ter recusado coisa alguma (terceira
-- revisão da rodada 205).
CREATE OR REPLACE FUNCTION teste.recusa_do_gatilho_do_update(p_recusa text) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_recusa LIKE '42501 O cancelamento da venda só é feito na janela de cancelar venda, com a senha de gerente ou admin.%';
$$;
CREATE OR REPLACE FUNCTION teste.recusa_do_gatilho_do_insert(p_recusa text) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_recusa LIKE '42501 Venda nova não entra cancelada.%';
$$;
-- Chama a função como quem está logado e devolve o json, ou 'SQLSTATE mensagem'
-- da recusa. Como no PostgREST, o erro desfaz a chamada inteira.
CREATE OR REPLACE FUNCTION teste.cancelar_venda(p_venda text, p_motivo text, p_senha text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.cancelar_venda_fechada(p_venda, p_motivo, p_senha)::text;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
GRANT EXECUTE ON FUNCTION teste.como_usuario(text, uuid, uuid), teste.recusa_do_cancelamento(text),
  teste.linhas_do_comando(text), teste.cancelar_venda(text, text, text),
  teste.recusa_do_gatilho_do_update(text), teste.recusa_do_gatilho_do_insert(text) TO anon, authenticated;

-- Funcionários das duas lojas, com a conta de login de cada um. A senha do
-- gerente da loja A é 'senha-do-gil'; a do gerente da loja B, 'senha-do-beto'.
-- A admin da loja A é a Ana.
CREATE OR REPLACE FUNCTION teste.funcionarios_da_autorizacao() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email, encrypted_password) VALUES
    ('cb000000-0000-0000-0000-00000000000a', 'caixa-a@loja.test', extensions.crypt('senha-da-carla', extensions.gen_salt('bf'))),
    ('cb000000-0000-0000-0000-00000000000b', 'gerente-a@loja.test', extensions.crypt('senha-do-gil', extensions.gen_salt('bf'))),
    ('cb000000-0000-0000-0000-00000000000c', 'garcom-a@loja.test', extensions.crypt('senha-da-gabi', extensions.gen_salt('bf'))),
    ('cb000000-0000-0000-0000-00000000000d', 'gerente-b@loja.test', extensions.crypt('senha-do-beto', extensions.gen_salt('bf'))),
    ('cb000000-0000-0000-0000-00000000000e', 'admin-a@loja.test', extensions.crypt('senha-da-ana', extensions.gen_salt('bf')));
  INSERT INTO public.users (id, name, username, role, tenant_id, auth_id) VALUES
    (9401, 'Carla do Caixa', 'carla94', 'caixa', 'aaaaaaaa-0000-0000-0000-000000000001', 'cb000000-0000-0000-0000-00000000000a'),
    (9402, 'Gil Gerente', 'gil94', 'gerente', 'aaaaaaaa-0000-0000-0000-000000000001', 'cb000000-0000-0000-0000-00000000000b'),
    (9403, 'Gabi Garçom', 'gabi94', 'garcom', 'aaaaaaaa-0000-0000-0000-000000000001', 'cb000000-0000-0000-0000-00000000000c'),
    (9404, 'Beto Gerente B', 'beto94', 'gerente', 'bbbbbbbb-0000-0000-0000-000000000002', 'cb000000-0000-0000-0000-00000000000d'),
    (9405, 'Ana Admin', 'ana94', 'admin', 'aaaaaaaa-0000-0000-0000-000000000001', 'cb000000-0000-0000-0000-00000000000e');
$$;

-- Vendas e lançamentos das duas lojas.
--   v-a1: venda da loja A que vale, com dois lançamentos de venda (o pago e o
--         fiado) e um manual que cita a venda.
--   v-a2: venda da loja A já cancelada.
--   v-b1: venda da loja B que vale.
CREATE OR REPLACE FUNCTION teste.vendas_da_autorizacao() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.vendas (id, total, tenant_id, cancelada, motivo_cancelamento, cancelada_por, cancelada_em) VALUES
    ('v-a1', 30, 'aaaaaaaa-0000-0000-0000-000000000001', false, NULL, NULL, NULL),
    ('v-a2', 25, 'aaaaaaaa-0000-0000-0000-000000000001', true, 'erro antigo', 'Gil Gerente', now() - interval '1 day'),
    ('v-b1', 40, 'bbbbbbbb-0000-0000-0000-000000000002', false, NULL, NULL, NULL);
  INSERT INTO public.lancamentos (id, tipo, categoria, valor, competencia, status, origem, venda_id, tenant_id) VALUES
    ('c2000000-0000-0000-0000-000000000001', 'receita', 'vendas', 20, current_date, 'recebido', 'venda', 'v-a1', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('c2000000-0000-0000-0000-000000000002', 'receita', 'vendas', 10, current_date, 'previsto', 'venda', 'v-a1', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('c2000000-0000-0000-0000-000000000003', 'receita', 'outros', 5, current_date, 'previsto', 'manual', 'v-a1', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('c2000000-0000-0000-0000-000000000004', 'receita', 'vendas', 40, current_date, 'recebido', 'venda', 'v-b1', 'bbbbbbbb-0000-0000-0000-000000000002');
$$;

-- Nada mudou na venda v-a1 nem nos lançamentos dela.
CREATE OR REPLACE FUNCTION teste.venda_a1_intacta() RETURNS boolean LANGUAGE sql AS $$
  SELECT (SELECT cancelada IS NOT TRUE AND motivo_cancelamento IS NULL AND cancelada_por IS NULL
            FROM public.vendas WHERE id = 'v-a1')
     AND (SELECT count(*) = 0 FROM public.lancamentos WHERE venda_id = 'v-a1' AND status = 'cancelado');
$$;

-- 1. O defeito: o caixa, direto na tabela, cancelava a venda sem senha
-- nenhuma. Agora o gatilho recusa, e a função, com a senha do gerente,
-- cancela a venda e os lançamentos dela.
BEGIN;
SELECT teste.funcionarios_da_autorizacao();
SELECT teste.vendas_da_autorizacao();

SELECT teste.como_usuario('caixa', :A, 'cb000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_do_gatilho_do_update(teste.recusa_do_cancelamento($$UPDATE public.vendas SET cancelada = true, motivo_cancelamento = 'sem gerente' WHERE id = 'v-a1'$$)),
  '1. o caixa, direto na tabela, não cancela a venda sem a senha do gerente (o defeito)');
SELECT teste.conferir(teste.venda_a1_intacta(), '1. a tentativa direta não mudou nada');
-- Desde a 20270209 (TD035 completo) a resposta traz também quem autorizou.
SELECT teste.conferir(teste.cancelar_venda('v-a1', '  cliente desistiu  ', 'senha-do-gil')::jsonb
  = '{"cancelada": true, "lancamentos_cancelados": 2, "autorizado_por": "Gil Gerente"}'::jsonb,
  '1. com a senha do gerente, a função cancela a venda e devolve quantos lançamentos cancelou');
RESET ROLE;
SELECT teste.conferir((SELECT cancelada AND motivo_cancelamento = 'cliente desistiu' AND cancelada_por = 'Carla do Caixa'
                              AND cancelada_em > now() - interval '1 minute'
                         FROM public.vendas WHERE id = 'v-a1'),
  '1. a venda fica cancelada com o motivo, o nome de quem está logado e a hora do banco');
SELECT teste.conferir((SELECT count(*) = 2 FROM public.lancamentos
                        WHERE id IN ('c2000000-0000-0000-0000-000000000001', 'c2000000-0000-0000-0000-000000000002')
                          AND status = 'cancelado' AND cancelado_por = 'Carla do Caixa'
                          AND motivo_cancelamento = 'cliente desistiu'),
  '1. o pago e o fiado da venda ficam cancelados no Financeiro, no mesmo passo');
SELECT teste.conferir((SELECT status = 'previsto' FROM public.lancamentos WHERE id = 'c2000000-0000-0000-0000-000000000003')
                  AND (SELECT status = 'recebido' FROM public.lancamentos WHERE id = 'c2000000-0000-0000-0000-000000000004')
                  AND (SELECT cancelada IS NOT TRUE FROM public.vendas WHERE id = 'v-b1'),
  '1. o lançamento manual, a venda da loja B e o lançamento dela não mudam');
ROLLBACK;

-- 2. Senha errada recusa sem mudar nada, e a tentativa fica contada.
BEGIN;
SELECT teste.funcionarios_da_autorizacao();
SELECT teste.vendas_da_autorizacao();
SELECT teste.como_usuario('caixa', :A, 'cb000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.cancelar_venda('v-a1', 'cliente desistiu', 'errada')::jsonb
  = '{"cancelada": false, "recusa": "senha_incorreta", "mensagem": "Senha incorreta. Apenas admin ou gerente pode cancelar vendas."}'::jsonb,
  '2. senha errada devolve a recusa com a frase da janela');
SELECT teste.conferir(teste.cancelar_venda('v-a1', 'cliente desistiu', 'senha-da-carla')::jsonb ->> 'recusa' = 'senha_incorreta',
  '2. a senha do próprio caixa não autoriza');
SELECT teste.conferir(teste.cancelar_venda('v-a1', 'cliente desistiu', 'senha-do-beto')::jsonb ->> 'recusa' = 'senha_incorreta',
  '2. a senha do gerente de outra loja não autoriza');
RESET ROLE;
SELECT teste.conferir(teste.venda_a1_intacta(), '2. nenhuma senha recusada mudou a venda nem os lançamentos');
SELECT teste.conferir((SELECT falhas = 3 FROM public.senha_admin_tentativas WHERE auth_id = 'cb000000-0000-0000-0000-00000000000a'),
  '2. as três senhas recusadas ficam contadas no limite de tentativas');
ROLLBACK;

-- 3. As recusas antes da senha: cargo, outra loja, venda que não existe, venda
-- já cancelada, motivo vazio ou longo demais, loja bloqueada e visitante.
BEGIN;
SELECT teste.funcionarios_da_autorizacao();
SELECT teste.vendas_da_autorizacao();

SELECT teste.como_usuario('garcom', :A, 'cb000000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.cancelar_venda('v-a1', 'x', 'senha-do-gil') = '42501 Seu usuário não pode cancelar vendas.',
  '3. o garçom é recusado, mesmo com a senha do gerente');
RESET ROLE;

SELECT teste.como_usuario('caixa', :A, 'cb000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.cancelar_venda('v-b1', 'x', 'senha-do-gil') = 'P0002 Venda não encontrada neste estabelecimento.',
  '3. o caixa da loja A não cancela uma venda da loja B, e não fica sabendo que ela existe');
SELECT teste.conferir(teste.cancelar_venda('nao-existe', 'x', 'senha-do-gil') = 'P0002 Venda não encontrada neste estabelecimento.',
  '3. venda que não existe é recusada');
SELECT teste.conferir(teste.cancelar_venda('v-a2', 'x', 'senha-do-gil') = 'GMC01 Esta venda já foi cancelada.',
  '3. venda já cancelada é recusada com o código próprio');
SELECT teste.conferir(teste.cancelar_venda('v-a1', '   ', 'senha-do-gil') = '22023 Informe o motivo do cancelamento.',
  '3. motivo vazio é recusado');
SELECT teste.conferir(teste.cancelar_venda('v-a1', repeat('m', 201), 'senha-do-gil') = '22023 O motivo do cancelamento passa de 200 letras.',
  '3. motivo maior que o da tela é recusado');
SELECT teste.conferir(teste.recusa_do_gatilho_do_update(teste.recusa_do_cancelamento($$UPDATE public.vendas SET cancelada = true WHERE id = 'v-a1'$$)),
  '3. o caixa continua sem cancelar direto na tabela');
RESET ROLE;

SELECT teste.como_usuario('caixa', NULL, 'cb000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.cancelar_venda('v-a1', 'x', 'senha-do-gil') = 'P0002 Venda não encontrada neste estabelecimento.',
  '3. sem estabelecimento no login, nenhuma venda é encontrada');
RESET ROLE;

SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.senha_admin_tentativas
                                   WHERE auth_id IN ('cb000000-0000-0000-0000-00000000000a', 'cb000000-0000-0000-0000-00000000000c')),
  '3. as recusas antes da senha não gastam tentativa');

INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
VALUES (:A, 'cancelado', current_date + 30, 3)
ON CONFLICT (tenant_id) DO UPDATE SET status = 'cancelado';
SELECT teste.como_usuario('caixa', :A, 'cb000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.cancelar_venda('v-a1', 'x', 'senha-do-gil') = '42501 O estabelecimento está bloqueado pela mensalidade.',
  '3. loja bloqueada pela mensalidade não cancela pela função');
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(teste.cancelar_venda('v-a1', 'x', 'senha-do-gil') LIKE '42501 permission denied%',
  '3. visitante sem login não chama a função');
RESET ROLE;

SELECT teste.conferir(teste.venda_a1_intacta(), '3. nenhuma recusa mudou a venda nem os lançamentos');
ROLLBACK;

-- 4. O limite de tentativas vale pela função: na sexta tentativa no mesmo
-- minuto nem a senha certa passa. Cada senha errada volta sem erro, e por isso
-- a falha contada não é desfeita (com erro, o PostgREST desfaria a chamada
-- inteira, e o limite nunca chegaria).
BEGIN;
SELECT teste.funcionarios_da_autorizacao();
SELECT teste.vendas_da_autorizacao();
SELECT teste.como_usuario('caixa', :A, 'cb000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) = 5 FROM generate_series(1, 5) AS g(n)
                        WHERE teste.cancelar_venda('v-a1', 'x', 'errada-' || n)::jsonb ->> 'recusa' = 'senha_incorreta'),
  '4. cinco senhas erradas seguidas são recusadas');
SELECT teste.conferir(teste.cancelar_venda('v-a1', 'x', 'senha-do-gil') = 'P0001 Muitas tentativas de senha. Aguarde um minuto e tente novamente.',
  '4. na sexta tentativa no mesmo minuto, nem a senha certa passa, e o aviso sobe como está');
RESET ROLE;
SELECT teste.conferir(teste.venda_a1_intacta(), '4. a venda continua valendo');
ROLLBACK;

-- 5. O gerente também cancela pela função (com a própria senha), e o servidor
-- e o dono do banco continuam corrigindo direto na tabela.
BEGIN;
SELECT teste.funcionarios_da_autorizacao();
SELECT teste.vendas_da_autorizacao();
SELECT teste.como_usuario('gerente', :A, 'cb000000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.cancelar_venda('v-a1', 'pedido do cliente', 'senha-do-gil')::jsonb ->> 'cancelada' = 'true',
  '5. o gerente cancela pela função com a própria senha');
RESET ROLE;
SELECT teste.conferir((SELECT cancelada_por = 'Gil Gerente' FROM public.vendas WHERE id = 'v-a1'),
  '5. quem cancelou é o gerente logado');
SELECT set_config('request.jwt.claims', '', true);
SELECT teste.conferir(teste.linhas_do_comando($$UPDATE public.vendas SET cancelada = true WHERE id = 'v-b1'$$) = 1,
  '5. o dono do banco continua corrigindo direto na tabela');
ROLLBACK;

-- 6. A trilha do cancelamento. O gatilho recusava só a passagem de `cancelada`
-- para verdadeiro: o caixa ainda reescrevia o motivo, quem cancelou e a hora de
-- uma venda já cancelada, e inseria uma venda que já nascia cancelada. Agora
-- qualquer mudança direta nos quatro campos é recusada, no UPDATE, no INSERT e
-- nos dois lados do upsert; a venda nova continua entrando pela gravação do app.
BEGIN;
SELECT teste.funcionarios_da_autorizacao();
SELECT teste.vendas_da_autorizacao();
SELECT teste.como_usuario('caixa', :A, 'cb000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_do_gatilho_do_insert(teste.recusa_do_cancelamento($$INSERT INTO public.vendas (id, subtotal, total, tenant_id, cancelada)
                                                       VALUES ('v-a1', 30, 30, 'aaaaaaaa-0000-0000-0000-000000000001', true)
                                                       ON CONFLICT (id) DO UPDATE SET cancelada = EXCLUDED.cancelada$$)),
  '6. o upsert do caixa não cancela a venda');
SELECT teste.conferir(teste.recusa_do_gatilho_do_update(teste.recusa_do_cancelamento($$INSERT INTO public.vendas (id, subtotal, total, tenant_id)
                                                       VALUES ('v-a1', 30, 30, 'aaaaaaaa-0000-0000-0000-000000000001')
                                                       ON CONFLICT (id) DO UPDATE SET cancelada = true, motivo_cancelamento = 'sem gerente'$$)),
  '6. nem pelo lado do UPDATE do upsert');
SELECT teste.conferir(teste.recusa_do_gatilho_do_insert(teste.recusa_do_cancelamento($$INSERT INTO public.vendas (id, subtotal, total, tenant_id, cancelada, motivo_cancelamento, cancelada_por, cancelada_em)
                                                       VALUES ('v-a9', 10, 10, 'aaaaaaaa-0000-0000-0000-000000000001', true, 'sem gerente', 'Carla do Caixa', now())$$)),
  '6. o caixa não insere uma venda já cancelada');
SELECT teste.conferir(teste.recusa_do_gatilho_do_insert(teste.recusa_do_cancelamento($$INSERT INTO public.vendas (id, subtotal, total, tenant_id, cancelada_por)
                                                       VALUES ('v-a9', 10, 10, 'aaaaaaaa-0000-0000-0000-000000000001', 'Gil Gerente')$$)),
  '6. nem uma venda que vale com a trilha do cancelamento preenchida');
SELECT teste.conferir(teste.recusa_do_gatilho_do_update(teste.recusa_do_cancelamento($$UPDATE public.vendas SET motivo_cancelamento = 'reescrito' WHERE id = 'v-a2'$$)),
  '6. o caixa não reescreve o motivo de uma venda já cancelada');
SELECT teste.conferir(teste.recusa_do_gatilho_do_update(teste.recusa_do_cancelamento($$UPDATE public.vendas SET cancelada_por = 'Carla do Caixa', cancelada_em = now() WHERE id = 'v-a2'$$)),
  '6. nem quem cancelou e a hora');
SELECT teste.conferir(public.registrar_venda_completa('{"id": "v-a8", "subtotal": 12, "total": 12}'::jsonb) = 'gravada',
  '6. a venda nova continua entrando pela gravação do app');
RESET ROLE;
SELECT teste.conferir(teste.venda_a1_intacta(), '6. o upsert não mudou a venda nem os lançamentos');
SELECT teste.conferir((SELECT motivo_cancelamento = 'erro antigo' AND cancelada_por = 'Gil Gerente' AND cancelada_em < now() - interval '23 hours'
                         FROM public.vendas WHERE id = 'v-a2'),
  '6. a trilha da venda já cancelada continua a mesma');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.vendas WHERE id = 'v-a9'),
  '6. nenhuma venda já cancelada entrou');
SELECT teste.conferir((SELECT cancelada IS NOT TRUE AND motivo_cancelamento IS NULL FROM public.vendas WHERE id = 'v-a8'),
  '6. a venda gravada pelo app entrou valendo');
SELECT set_config('request.jwt.claims', '', true);
SELECT teste.conferir(teste.linhas_do_comando($$UPDATE public.vendas SET motivo_cancelamento = 'corrigido pelo dono' WHERE id = 'v-a2'$$) = 1,
  '6. o dono do banco continua corrigindo a trilha direto na tabela');
ROLLBACK;

-- 7. O admin também cancela pela função, com a senha do gerente, e fica como
-- quem cancelou.
BEGIN;
SELECT teste.funcionarios_da_autorizacao();
SELECT teste.vendas_da_autorizacao();
SELECT teste.como_usuario('admin', :A, 'cb000000-0000-0000-0000-00000000000e'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.cancelar_venda('v-a1', 'pedido do dono', 'senha-do-gil')::jsonb
  = '{"cancelada": true, "lancamentos_cancelados": 2, "autorizado_por": "Gil Gerente"}'::jsonb,
  '7. a admin cancela pela função com a senha do gerente');
RESET ROLE;
SELECT teste.conferir((SELECT cancelada AND cancelada_por = 'Ana Admin' AND motivo_cancelamento = 'pedido do dono'
                         FROM public.vendas WHERE id = 'v-a1'),
  '7. quem cancelou é a admin logada');
ROLLBACK;

-- 8. Token de servidor com o usuário do app (segunda revisão). O gatilho saía
-- antes de tudo quando o token dizia service_role, sem olhar current_user: com
-- request.jwt.claims de service_role e current_user = authenticated, o
-- cancelamento direto e a reescrita da trilha passavam. Agora o retorno
-- antecipado exige que current_user não seja o do app; o servidor de verdade
-- (current_user = service_role) continua corrigindo direto na tabela.
BEGIN;
SELECT teste.funcionarios_da_autorizacao();
SELECT teste.vendas_da_autorizacao();
SELECT set_config('request.jwt.claims', json_build_object(
  'sub', 'cb000000-0000-0000-0000-00000000000a', 'role', 'service_role',
  'app_metadata', json_build_object('gastro_role', 'caixa', 'tenant_id', :A)
)::text, true);
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_do_gatilho_do_update(teste.recusa_do_cancelamento($$UPDATE public.vendas SET motivo_cancelamento = 'reescrito' WHERE id = 'v-a2'$$)),
  '8. com token de servidor e o usuário do app, o caixa não reescreve a trilha de venda já cancelada');
SELECT teste.conferir(teste.recusa_do_gatilho_do_update(teste.recusa_do_cancelamento($$UPDATE public.vendas SET cancelada = true, motivo_cancelamento = 'sem gerente' WHERE id = 'v-a1'$$)),
  '8. nem cancela a venda direto na tabela');
RESET ROLE;
SELECT teste.conferir((SELECT motivo_cancelamento = 'erro antigo' AND cancelada_por = 'Gil Gerente' FROM public.vendas WHERE id = 'v-a2'),
  '8. a trilha da venda já cancelada continua a mesma');
SELECT teste.conferir(teste.venda_a1_intacta(), '8. a venda que vale continua valendo');
SELECT set_config('request.jwt.claims', '{"role": "service_role"}', true);
SET LOCAL ROLE service_role;
UPDATE public.vendas SET motivo_cancelamento = 'corrigido pelo servidor' WHERE id = 'v-a2';
RESET ROLE;
SELECT teste.conferir((SELECT motivo_cancelamento = 'corrigido pelo servidor' FROM public.vendas WHERE id = 'v-a2'),
  '8. o servidor de verdade continua corrigindo a trilha direto na tabela');
ROLLBACK;
