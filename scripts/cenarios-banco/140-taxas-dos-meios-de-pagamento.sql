-- Cenários da 20270310 (rodada 250): a taxa da maquininha e o prazo para o
-- dinheiro cair, por forma de pagamento.
--
-- O que se confere aqui:
--   1. gerente e administrador salvam; cada mudança é uma linha nova, com quem e
--      quando, e a de antes fica como estava; salvar a mesma de novo não cria linha;
--   2. caixa, garçom, visitante, gerente desligado, rebaixado, de outra loja e sem
--      cadastro não mudam nada, e o login de outra loja nesta aba também não;
--   3. taxa, prazo, dia e forma de pagamento fora do aceito são recusados, na
--      função e na tabela;
--   4. "a partir de hoje" é o hoje do estabelecimento, pela hora do servidor;
--   5. ninguém grava, muda nem apaga direto, nem o administrador nem o servidor;
--   6. só gerente e administrador leem, cada loja só a dela, nem com uma regra de
--      acesso aberta por engano (a RESTRICTIVE segura), e o login de quem mudou
--      não sai do banco;
--   7. com a mensalidade vencida, não lê nem muda;
--   8. a mesma taxa salva duas vezes ao mesmo tempo vira uma linha só;
--   9. a mesma taxa com um dia mais para a frente adia a que está marcada, e até lá
--      vale a de antes; outra taxa não cancela a marcada; e, quando nada muda, a
--      resposta diz desde quando a taxa já vale (ajuste 1 da revisão).
-- Qual taxa vale em cada dia é conta do app (regras/taxas.test.js).
-- A 20270310 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set ANA '''c1400000-0000-0000-0000-00000000000a'''
\set GIL '''c1400000-0000-0000-0000-00000000000b'''
\set CARLA '''c1400000-0000-0000-0000-00000000000c'''
\set GABI '''c1400000-0000-0000-0000-00000000000d'''
\set IVO '''c1400000-0000-0000-0000-00000000000e'''
\set BETO '''c1400000-0000-0000-0000-00000000000f'''
\set RUI '''c1400000-0000-0000-0000-000000000010'''

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como_funcionario140(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- A função como quem está logado na loja A: o json, ou {"erro": "SQLSTATE mensagem"}.
CREATE OR REPLACE FUNCTION teste.salvar140(p_metodo text, p_taxa numeric, p_dias integer, p_desde date DEFAULT NULL, p_anteriores boolean DEFAULT false,
  p_loja uuid DEFAULT 'aaaaaaaa-0000-0000-0000-000000000001') RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.salvar_taxa_pagamento(p_loja, p_metodo, p_taxa, p_dias, p_desde, p_anteriores)::jsonb;
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
-- Executa como quem chama: quantas linhas pegou, ou "SQLSTATE mensagem".
CREATE OR REPLACE FUNCTION teste.tenta140(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_linhas integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  RETURN v_linhas::text;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
CREATE OR REPLACE FUNCTION teste.barrado140(p_resposta jsonb) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_resposta ->> 'erro' = '42501 Só o gerente ou o administrador pode mudar as taxas.';
$$;
-- A taxa e o prazo que valem num dia da loja A: a última salva que já começou.
CREATE OR REPLACE FUNCTION teste.no_dia140(p_metodo text, p_dia date) RETURNS text LANGUAGE sql AS $$
  SELECT taxa || ' ' || dias FROM public.taxas_pagamento
   WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001' AND metodo = p_metodo AND COALESCE(vale_desde, '-infinity') <= p_dia
   ORDER BY id DESC LIMIT 1;
$$;
GRANT EXECUTE ON FUNCTION teste.no_dia140(text, date), teste.como_funcionario140(text, uuid, uuid), teste.salvar140(text, numeric, integer, date, boolean, uuid),
  teste.tenta140(text), teste.barrado140(jsonb) TO anon, authenticated;

-- Loja A: Ana (admin), Gil (gerente), Carla (caixa), Gabi (garçom), Ivo (gerente
-- desligado) e Rui (era gerente, virou caixa, com o token antigo ainda valendo).
-- Loja B: Beto (admin). A loja A criou o Vale refeição.
CREATE OR REPLACE FUNCTION teste.funcionarios140() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email) VALUES
    ('c1400000-0000-0000-0000-00000000000a', 'ana140@loja.test'),
    ('c1400000-0000-0000-0000-00000000000b', 'gil140@loja.test'),
    ('c1400000-0000-0000-0000-00000000000c', 'carla140@loja.test'),
    ('c1400000-0000-0000-0000-00000000000d', 'gabi140@loja.test'),
    ('c1400000-0000-0000-0000-00000000000e', 'ivo140@loja.test'),
    ('c1400000-0000-0000-0000-00000000000f', 'beto140@loja.test'),
    ('c1400000-0000-0000-0000-000000000010', 'rui140@loja.test');
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id) VALUES
    (14001, 'Ana Administradora', 'ana140', 'admin', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1400000-0000-0000-0000-00000000000a'),
    (14002, 'Gil Gerente', 'gil140', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1400000-0000-0000-0000-00000000000b'),
    (14003, 'Carla do Caixa', 'carla140', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1400000-0000-0000-0000-00000000000c'),
    (14004, 'Gabi Garçom', 'gabi140', 'garcom', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1400000-0000-0000-0000-00000000000d'),
    (14005, 'Ivo Desligado', 'ivo140', 'gerente', false, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1400000-0000-0000-0000-00000000000e'),
    (14006, 'Beto da Loja B', 'beto140', 'admin', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1400000-0000-0000-0000-00000000000f'),
    (14007, 'Rui Rebaixado', 'rui140', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1400000-0000-0000-0000-000000000010');
$$;
CREATE OR REPLACE FUNCTION teste.vale140() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.config (tenant_id, key, value) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000001', 'metodos_custom', '[{"id": "custom_vale_140", "label": "Vale refeição"}]')
    ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value;
$$;

-- 1. Salvar, mudar e salvar igual.
BEGIN;
SELECT teste.funcionarios140(), teste.vale140();
SELECT teste.como_funcionario140('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.salvar140('credito', 3.5, 30, NULL, true) @> '{"mudou": true, "taxa": 3.5, "dias": 30, "vale_desde": null}',
  '1. o administrador cadastra a primeira taxa, valendo também para as vendas anteriores');
SELECT teste.conferir(teste.salvar140('credito', 3.50, 30, NULL, true) ->> 'mudou' = 'false', '1. salvar de novo a mesma taxa não é mudança');
SELECT teste.conferir(teste.salvar140('credito', 3.5, 30) ->> 'mudou' = 'false', '1. nem dizer que ela vale de hoje em diante, porque já vale');
RESET ROLE;
SELECT teste.como_funcionario140('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.salvar140('credito', 2.99, 30) ->> 'mudou' = 'true', '1. o gerente muda a taxa, de hoje em diante');
SELECT teste.conferir(teste.salvar140('credito', 2.99, 1) ->> 'mudou' = 'true', '1. mudar só o prazo também é mudança');
SELECT teste.conferir(teste.salvar140('credito', 2.99, 1, '2026-01-10') ->> 'mudou' = 'true', '1. e fazer a mesma taxa valer de antes também');
SELECT teste.conferir(teste.salvar140('custom_vale_140', 6, 30) ->> 'mudou' = 'true', '1. a forma criada pelo restaurante também tem taxa');
SELECT teste.conferir(teste.salvar140('pix', 0, 0) ->> 'mudou' = 'true', '1. taxa zero é uma resposta, e fica cadastrada');
SELECT teste.conferir((SELECT array_agg(taxa || ' ' || dias || ' ' || coalesce(vale_desde::text, 'sempre') ORDER BY id)
    = ARRAY['3.50 30 sempre', '2.99 30 ' || timezone('America/Sao_Paulo', now())::date, '2.99 1 ' || timezone('America/Sao_Paulo', now())::date, '2.99 1 2026-01-10']
    FROM public.taxas_pagamento WHERE metodo = 'credito'),
  '1. cada mudança é uma linha nova, e as de antes ficam como estavam');
SELECT teste.conferir((SELECT array_agg(quem_nome ORDER BY id) = ARRAY['Ana Administradora', 'Gil Gerente', 'Gil Gerente', 'Gil Gerente']
                              AND bool_and(quando = now() AND tenant_id = :A) FROM public.taxas_pagamento WHERE metodo = 'credito'),
  '1. com o nome de quem mudou, pelo login, e a hora do servidor');
RESET ROLE;
SELECT teste.conferir((SELECT array_agg(quem || ' ' || quem_auth ORDER BY id) = ARRAY['ana140 ' || :ANA, 'gil140 ' || :GIL, 'gil140 ' || :GIL, 'gil140 ' || :GIL]
                         FROM public.taxas_pagamento WHERE metodo = 'credito'), '1. e o login fica guardado no banco');
ROLLBACK;

-- 2. Quem não pode.
BEGIN;
SELECT teste.funcionarios140();
SELECT teste.como_funcionario140('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.barrado140(teste.salvar140('credito', 1, 1)), '2. a caixa não muda a taxa');
RESET ROLE;
SELECT teste.como_funcionario140('garcom', :A, :GABI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.barrado140(teste.salvar140('credito', 1, 1)), '2. a garçom não muda');
RESET ROLE;
SELECT teste.como_funcionario140('gerente', :A, :IVO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.barrado140(teste.salvar140('credito', 1, 1)), '2. o gerente desligado, com o token ainda valendo, não muda');
RESET ROLE;
SELECT teste.como_funcionario140('gerente', :A, :RUI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.barrado140(teste.salvar140('credito', 1, 1)), '2. o gerente que virou caixa, com o token antigo, não muda');
RESET ROLE;
SELECT teste.como_funcionario140('caixa', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.barrado140(teste.salvar140('credito', 1, 1)), '2. o cargo do token também conta: só o cadastro de administrador não basta');
RESET ROLE;
SELECT teste.como_funcionario140('admin', :A, :BETO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.barrado140(teste.salvar140('credito', 1, 1)), '2. o administrador da loja B não muda a taxa da loja A');
RESET ROLE;
SELECT teste.como_funcionario140('admin', :B, :BETO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.salvar140('credito', 1, 1) ->> 'erro' LIKE '42501 Outra aba deste navegador entrou em outro estabelecimento.%',
  '2. a tela da loja A com o login da loja B neste navegador não grava em nenhuma das duas');
SELECT teste.conferir(teste.salvar140('credito', 1, 1, NULL, false, NULL) ->> 'erro' LIKE '42501 Outra aba%', '2. nem a tela que não sabe de qual loja é');
RESET ROLE;
SELECT teste.como_funcionario140('admin', :A, gen_random_uuid()); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.barrado140(teste.salvar140('credito', 1, 1)), '2. o login sem cadastro no estabelecimento não muda');
RESET ROLE;
SELECT teste.como_funcionario140('admin', NULL, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.barrado140(teste.salvar140('credito', 1, 1)) AND teste.barrado140(teste.salvar140('credito', 1, 1, NULL, false, NULL)),
  '2. o login sem estabelecimento no token não muda');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(teste.salvar140('credito', 1, 1) ->> 'erro' LIKE '42501 permission denied%', '2. o visitante nem executa a função');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 0 FROM public.taxas_pagamento), '2. depois de todas as recusas, nada foi gravado');
ROLLBACK;

-- 3. O que não se aceita.
BEGIN;
SELECT teste.funcionarios140(), teste.vale140();
SELECT teste.como_funcionario140('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.salvar140(t.metodo, t.taxa, t.dias, t.desde) ->> 'erro' LIKE '22023 ' || t.frase, '3. recusa ' || t.caso)
  FROM (VALUES
    ('taxa negativa', 'credito', -0.01, 30, NULL::date, 'A taxa vai%'), ('taxa acima de 100', 'credito', 100.01, 30, NULL, 'A taxa vai%'),
    ('taxa com três casas', 'credito', 3.555, 30, NULL, 'A taxa vai%'), ('taxa vazia', 'credito', NULL, 30, NULL, 'A taxa vai%'),
    ('taxa que não é número', 'credito', 'NaN', 30, NULL, 'A taxa vai%'), ('taxa infinita', 'credito', 'Infinity', 30, NULL, 'A taxa vai%'),
    ('prazo negativo', 'credito', 3, -1, NULL, 'O prazo vai%'), ('prazo acima de 60', 'credito', 3, 61, NULL, 'O prazo vai%'), ('prazo vazio', 'credito', 3, NULL, NULL, 'O prazo vai%'),
    ('dia antigo demais', 'credito', 3, 30, '0206-12-22', 'Escolha um dia%'), ('dia longe demais', 'credito', 3, 30, current_date + 400, 'Escolha um dia%'),
    ('dia infinito', 'credito', 3, 30, 'infinity', 'Escolha um dia%'),
    ('taxa no dinheiro', 'dinheiro', 3, 0, NULL, 'Esta forma de pagamento%'), ('taxa no fiado', 'fiado', 3, 0, NULL, 'Esta forma de pagamento%'),
    ('forma que não existe', 'custom_outra_1', 3, 0, NULL, 'Esta forma de pagamento%'), ('forma vazia', NULL, 3, 0, NULL, 'Esta forma de pagamento%')
  ) AS t(caso, metodo, taxa, dias, desde, frase);
SELECT teste.conferir(teste.salvar140('credito', 0, 0) ->> 'mudou' = 'true' AND teste.salvar140('debito', 100, 60) ->> 'mudou' = 'true'
                  AND teste.salvar140('pix', 0.99, 1, current_date + 300) ->> 'mudou' = 'true', '3. aceita os limites e o dia que ainda vai chegar');
RESET ROLE;
SELECT teste.conferir(teste.tenta140(format('INSERT INTO public.taxas_pagamento (tenant_id, metodo, taxa, dias, vale_desde, quem, quem_nome) VALUES (%L, %s, ''x'', ''x'')', :A, t.valores)) LIKE '23514 %',
                      '3. a tabela também recusa ' || t.valores)
  FROM (VALUES ($v$'credito', 101, 1, NULL$v$), ($v$'credito', 'NaN', 1, NULL$v$), ($v$'credito', 1, 61, NULL$v$), ($v$'dinheiro', 1, 1, NULL$v$), ($v$'fiado', 1, 1, NULL$v$), ($v$'credito', 1, 1, '-infinity'$v$)) AS t(valores);
-- A forma criada por outra loja não vale nesta.
SELECT teste.como_funcionario140('admin', :B, :BETO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.salvar140('custom_vale_140', 3, 30, NULL, false, :B) ->> 'erro' LIKE '22023 Esta forma de pagamento%', '3. a loja B não usa a forma criada pela loja A');
RESET ROLE;
-- A forma apagada do cadastro não aceita taxa nova, e o histórico dela fica.
SELECT teste.como_funcionario140('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.salvar140('custom_vale_140', 6, 30) ->> 'mudou' = 'true', '3. o vale tem taxa');
UPDATE public.config SET value = '[]' WHERE key = 'metodos_custom';
SELECT teste.conferir(teste.salvar140('custom_vale_140', 7, 30) ->> 'erro' LIKE '22023 Esta forma de pagamento%'
                  AND (SELECT count(*) = 1 AND min(taxa) = 6 FROM public.taxas_pagamento WHERE metodo = 'custom_vale_140'),
  '3. apagado do cadastro, não muda mais, e a taxa das vendas antigas continua lá');
RESET ROLE;
ROLLBACK;

-- 4. O dia de hoje é o do estabelecimento, pela hora do servidor. Entre estes dois
-- fusos há 25 horas: em qualquer momento do teste, os dias são diferentes.
BEGIN;
SELECT teste.funcionarios140();
INSERT INTO public.config_delivery (tenant_id, fuso) VALUES (:A, 'Pacific/Kiritimati'), (:B, 'Pacific/Pago_Pago')
  ON CONFLICT (tenant_id) DO UPDATE SET fuso = EXCLUDED.fuso;
SELECT teste.como_funcionario140('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir((teste.salvar140('credito', 3, 30) ->> 'vale_desde')::date = timezone('Pacific/Kiritimati', now())::date, '4. hoje é o dia da loja A');
RESET ROLE;
SELECT teste.como_funcionario140('admin', :B, :BETO); SET LOCAL ROLE authenticated;
SELECT teste.conferir((teste.salvar140('credito', 3, 30, NULL, false, :B) ->> 'vale_desde')::date = timezone('Pacific/Pago_Pago', now())::date, '4. e, na loja B, o dia da loja B');
RESET ROLE;
SELECT teste.conferir((SELECT count(DISTINCT vale_desde) = 2 FROM public.taxas_pagamento), '4. no mesmo instante, são dias diferentes');
ROLLBACK;

-- 5. Ninguém grava direto.
BEGIN;
SELECT teste.funcionarios140();
SELECT teste.como_funcionario140('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.salvar140('credito', 3, 30) ->> 'mudou' = 'true', '5. a loja A tem uma taxa');
SELECT teste.conferir(teste.tenta140(t.comando) LIKE '42501 permission denied%', '5. o administrador não grava direto: ' || t.caso)
  FROM (VALUES
    ('mudar', $q$ UPDATE public.taxas_pagamento SET taxa = 0 $q$),
    ('apagar', $q$ DELETE FROM public.taxas_pagamento $q$),
    ('inventar', $q$ INSERT INTO public.taxas_pagamento (tenant_id, metodo, taxa, dias, quem, quem_nome) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'credito', 0, 0, 'x', 'x') $q$),
    ('esvaziar', $q$ TRUNCATE public.taxas_pagamento $q$),
    ('chamar a conferência de fora', $q$ SELECT public.taxa_pagamento_quem_muda() $q$)
  ) AS t(caso, comando);
RESET ROLE;
SELECT teste.conferir(NOT has_table_privilege('service_role', 'public.taxas_pagamento', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE'), '5. nem o servidor');
ROLLBACK;

-- 6. Quem lê.
BEGIN;
SELECT teste.funcionarios140();
SELECT teste.como_funcionario140('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.salvar140('credito', 3, 30) ->> 'mudou' = 'true', '6. a loja A tem a taxa dela');
RESET ROLE;
SELECT teste.como_funcionario140('admin', :B, :BETO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.salvar140('credito', 9, 9, NULL, false, :B) ->> 'mudou' = 'true', '6. a loja B tem a dela');
SELECT teste.conferir((SELECT count(*) = 1 AND min(taxa) = 9 FROM (SELECT taxa FROM public.taxas_pagamento) t), '6. a loja B lê só a dela');
RESET ROLE;
SELECT teste.como_funcionario140('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) = 1 AND min(taxa) = 3 FROM (SELECT taxa FROM public.taxas_pagamento) t), '6. o gerente lê a da loja dele');
SELECT teste.conferir(teste.tenta140('SELECT quem FROM public.taxas_pagamento') LIKE '42501 permission denied%'
                  AND teste.tenta140('SELECT quem_auth FROM public.taxas_pagamento') LIKE '42501 permission denied%', '6. sem ler o login de quem mudou');
RESET ROLE;
SELECT teste.como_funcionario140('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(id) = 0 FROM public.taxas_pagamento), '6. a caixa não lê as taxas');
RESET ROLE;
SELECT teste.como_funcionario140('garcom', :A, :GABI); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(id) = 0 FROM public.taxas_pagamento), '6. a garçom também não');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(teste.tenta140('SELECT id FROM public.taxas_pagamento') LIKE '42501 %', '6. o visitante não lê');
RESET ROLE;
-- Uma regra de acesso aberta por engano no futuro não vira vazamento.
CREATE POLICY teste_aberta140 ON public.taxas_pagamento FOR SELECT USING (true);
SELECT teste.como_funcionario140('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(id) = 1 AND bool_and(tenant_id = :A) FROM public.taxas_pagamento), '6. nem com uma regra aberta por engano a loja A lê a da B');
RESET ROLE;
ROLLBACK;

-- 7. Mensalidade vencida.
BEGIN;
SELECT teste.funcionarios140();
SELECT teste.como_funcionario140('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.salvar140('credito', 3, 30) ->> 'mudou' = 'true', '7. a loja A tem uma taxa');
RESET ROLE;
INSERT INTO public.assinaturas (tenant_id, status, data_vencimento) VALUES (:A, 'cancelado', current_date - 90)
  ON CONFLICT (tenant_id) DO UPDATE SET status = 'cancelado', data_vencimento = current_date - 90;
SELECT teste.como_funcionario140('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.salvar140('credito', 4, 30) ->> 'erro' = '42501 O estabelecimento está bloqueado pela mensalidade.'
                  AND (SELECT count(id) = 0 FROM public.taxas_pagamento), '7. com a mensalidade vencida, não muda nem lê as taxas');
RESET ROLE;
ROLLBACK;

-- 8. A mesma taxa salva duas vezes ao mesmo tempo, em conexões separadas (dblink).
CREATE EXTENSION IF NOT EXISTS dblink WITH SCHEMA teste;
SELECT teste.funcionarios140();
SELECT set_config('teste.conexao140', format('dbname=%s host=%s port=%s user=postgres', current_database(),
  split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port')), false);
SELECT teste.dblink_connect('um140', current_setting('teste.conexao140')), teste.dblink_connect('dois140', current_setting('teste.conexao140'));
SELECT teste.dblink_exec(c, $q$ BEGIN; SET LOCAL statement_timeout = '15s'; DO $d$ BEGIN PERFORM teste.como_funcionario140('admin', 'aaaaaaaa-0000-0000-0000-000000000001', 'c1400000-0000-0000-0000-00000000000a'); END $d$; SET LOCAL ROLE authenticated $q$)
  FROM (VALUES ('um140'), ('dois140')) AS t(c);
SELECT teste.conferir((SELECT r ->> 'mudou' = 'true' FROM teste.dblink('um140', $q$ SELECT teste.salvar140('credito', 3, 30) $q$) AS t(r jsonb)), '8. o primeiro toque grava e ainda não terminou');
SELECT teste.dblink_send_query('dois140', $q$ SELECT teste.salvar140('credito', 3, 30) $q$);
SELECT pg_sleep(0.5);
SELECT teste.conferir(teste.dblink_is_busy('dois140') = 1, '8. o segundo espera o primeiro');
SELECT teste.dblink_exec('um140', 'COMMIT');
SELECT teste.conferir((SELECT r ->> 'mudou' = 'false' FROM teste.dblink_get_result('dois140') AS t(r jsonb)), '8. e acha a taxa já salva');
SELECT count(*) FROM teste.dblink_get_result('dois140') AS t(r jsonb);
SELECT teste.dblink_exec('dois140', 'COMMIT');
SELECT teste.conferir((SELECT count(*) = 1 FROM public.taxas_pagamento), '8. uma linha só');
SELECT teste.dblink_disconnect('um140'), teste.dblink_disconnect('dois140');

-- Limpeza: o bloco 8 gravou de verdade.
DELETE FROM public.taxas_pagamento;
DELETE FROM public.users WHERE id BETWEEN 14001 AND 14007;
DELETE FROM auth.users WHERE id::text LIKE 'c1400000-%';

-- 9. Adiar o que está marcado, e salvar o que já vale.
SELECT timezone('America/Sao_Paulo', now())::date AS hoje140 \gset
BEGIN;
SELECT teste.funcionarios140(), teste.vale140();
SELECT teste.como_funcionario140('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.salvar140('credito', 3.5, 30, NULL, true) ->> 'mudou' = 'true'
                  AND teste.salvar140('credito', 4, 30, :'hoje140'::date + 10) ->> 'mudou' = 'true', '9. 3,50% agora e 4,00% marcada para daqui a 10 dias');
SELECT teste.conferir(teste.salvar140('credito', 4, 30, :'hoje140'::date + 40) @> jsonb_build_object('mudou', true, 'vale_desde', :'hoje140'::date + 40),
  '9. a mesma taxa para daqui a 40 dias é uma mudança');
SELECT teste.conferir(teste.no_dia140('credito', :'hoje140'::date + 10) = '3.50 30' AND teste.no_dia140('credito', :'hoje140'::date + 39) = '3.50 30'
                  AND teste.no_dia140('credito', :'hoje140'::date + 40) = '4.00 30' AND teste.no_dia140('credito', '2020-01-01') = '3.50 30',
  '9. ela fica adiada: até a véspera vale a taxa de antes');
SELECT teste.conferir((SELECT count(*) = 4 AND bool_and(quem_nome = 'Ana Administradora') FROM (SELECT quem_nome FROM public.taxas_pagamento) t),
  '9. sem apagar nada: são linhas novas, com quem adiou');
SELECT teste.conferir(teste.salvar140('credito', 4, 30, :'hoje140'::date + 40) @> jsonb_build_object('mudou', false, 'vale_desde', :'hoje140'::date + 40)
                  AND (SELECT count(id) = 4 FROM public.taxas_pagamento), '9. salvar de novo, sem saber se entrou, não muda nada');
-- Taxa diferente num dia depois da marcada: a marcada continua valendo no meio.
SELECT teste.conferir(teste.salvar140('credito', 5, 30, :'hoje140'::date + 60) ->> 'mudou' = 'true'
                  AND teste.no_dia140('credito', :'hoje140'::date + 39) = '3.50 30' AND teste.no_dia140('credito', :'hoje140'::date + 40) = '4.00 30'
                  AND teste.no_dia140('credito', :'hoje140'::date + 59) = '4.00 30' AND teste.no_dia140('credito', :'hoje140'::date + 60) = '5.00 30',
  '9. outra taxa num dia mais para a frente não cancela a que já está marcada');
SELECT teste.conferir(teste.salvar140('credito', 5, 30, :'hoje140'::date + 80) ->> 'mudou' = 'true'
                  AND teste.no_dia140('credito', :'hoje140'::date + 39) = '3.50 30' AND teste.no_dia140('credito', :'hoje140'::date + 79) = '4.00 30'
                  AND teste.no_dia140('credito', :'hoje140'::date + 80) = '5.00 30', '9. e adiar a segunda não mexe na primeira');
SELECT teste.conferir(teste.salvar140('credito', 3.5, 30) @> '{"mudou": true, "vale_desde": null}' AND teste.no_dia140('credito', :'hoje140'::date + 300) = '3.50 30',
  '9. salvar a taxa de agora a partir de hoje cancela tudo o que estava marcado, e ela segue valendo desde sempre');
-- A marcada volta a ser a mesma por outro caminho, e adiar continua valendo desde o começo dela.
SELECT teste.conferir(teste.salvar140('pix', 1, 0, NULL, true) ->> 'mudou' = 'true' AND teste.salvar140('pix', 2, 0, :'hoje140'::date + 10) ->> 'mudou' = 'true'
                  AND teste.salvar140('pix', 3, 0, :'hoje140'::date + 20) ->> 'mudou' = 'true'
                  AND teste.salvar140('pix', 2, 0, :'hoje140'::date + 20) @> jsonb_build_object('mudou', true, 'vale_desde', :'hoje140'::date + 10),
  '9. trocar a segunda marcada pela taxa da primeira é a primeira que continua, e a resposta diz o dia dela');
SELECT teste.conferir(teste.salvar140('pix', 2, 0, :'hoje140'::date + 30) ->> 'mudou' = 'true' AND teste.no_dia140('pix', :'hoje140'::date + 10) = '1.00 0'
                  AND teste.no_dia140('pix', :'hoje140'::date + 29) = '1.00 0' AND teste.no_dia140('pix', :'hoje140'::date + 30) = '2.00 0',
  '9. e adiar essa vale desde o começo dela');
-- O que já vale não é adiado: nada muda, e a resposta diz desde quando.
SELECT teste.conferir(teste.salvar140('debito', 1, 1, NULL, true) ->> 'mudou' = 'true' AND teste.salvar140('debito', 1, 1, :'hoje140'::date + 5) @> '{"mudou": false, "vale_desde": null}',
  '9. a taxa que vale para todas as vendas não muda com um dia mais para a frente, e a resposta diz que vale para todas');
-- O jeito que a tela ensina de desfazer o "também as vendas anteriores" respondido por engano.
SELECT teste.conferir(teste.salvar140('debito', 0, 1, '2020-01-01') ->> 'mudou' = 'true' AND teste.salvar140('debito', 1, 1) ->> 'mudou' = 'true'
                  AND teste.no_dia140('debito', :'hoje140'::date - 1) = '0.00 1' AND teste.no_dia140('debito', :'hoje140') = '1.00 1',
  '9. salvar 0 desde 2020 e depois a taxa a partir de hoje tira o desconto das vendas de antes');
SELECT teste.conferir(teste.salvar140('debito', 2, 1, :'hoje140'::date - 10) ->> 'mudou' = 'true'
                  AND teste.salvar140('debito', 2, 1) @> jsonb_build_object('mudou', false, 'vale_desde', :'hoje140'::date - 10)
                  AND teste.salvar140('debito', 2, 1, :'hoje140'::date + 5) @> jsonb_build_object('mudou', false, 'vale_desde', :'hoje140'::date - 10),
  '9. nem a que já começou: a resposta diz o dia em que ela começou, e não o que foi pedido');
SELECT teste.conferir(teste.salvar140('debito', 4, 1, :'hoje140') ->> 'mudou' = 'true'
                  AND teste.salvar140('debito', 4, 1, :'hoje140'::date + 5) @> jsonb_build_object('mudou', false, 'vale_desde', :'hoje140'::date), '9. nem a que começa hoje');
SELECT teste.conferir(teste.salvar140('custom_vale_140', 6, 30, :'hoje140'::date + 10) ->> 'mudou' = 'true'
                  AND teste.salvar140('custom_vale_140', 6, 30, :'hoje140'::date + 20) @> jsonb_build_object('mudou', false, 'vale_desde', :'hoje140'::date + 10),
  '9. sem taxa de antes para voltar a valer, a marcada fica como está, e a resposta diz o dia dela');
RESET ROLE;
ROLLBACK;
