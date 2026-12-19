-- Cenários da 20270212 (TD036, quarta parte, rodada 210): o desconto no
-- fechamento da comanda passa a ter a autorização do gerente ou admin
-- registrada no banco (autorizar_desconto, com a senha conferida ali), e o
-- banco recusa a venda com desconto sem autorização, e a venda cujo total não
-- fecha com o subtotal, a taxa e o ajuste.
--
-- Antes, a tela conferia a senha e só ligava um estado dela; depois a venda
-- ia pela registrar_venda_completa com valor_ajuste e total vindos do
-- aparelho, sem conferência nenhuma. Agora o gatilho da venda confere a conta
-- e a autorização, e o acréscimo, a venda sem ajuste, a venda do delivery, o
-- servidor e o dono do banco continuam como estavam.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como_funcionario103(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa103(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- Executa como quem chama e devolve quantas linhas o comando pegou.
CREATE OR REPLACE FUNCTION teste.linhas103(p_sql text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  v_linhas integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  RETURN v_linhas;
END $$;
-- A gravação do app (registrar_venda_completa), como quem está logado: o que
-- ela devolve ('gravada' ou 'ja_existia'), ou 'SQLSTATE mensagem' da recusa.
CREATE OR REPLACE FUNCTION teste.venda103(p_venda jsonb) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.registrar_venda_completa(p_venda, '[]'::jsonb, '[]'::jsonb);
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- A autorização, como quem está logado: o json, ou {"erro": "SQLSTATE mensagem"}.
-- Como no PostgREST, o erro desfaz a chamada inteira.
CREATE OR REPLACE FUNCTION teste.autorizar103(p_venda text, p_modo text, p_valor numeric, p_base numeric, p_senha text) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.autorizar_desconto(p_venda, p_modo, p_valor, p_base, p_senha)::jsonb;
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
-- As recusas do gatilho, pelo código e pela frase.
CREATE OR REPLACE FUNCTION teste.sem_autorizacao103(p_recusa text) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_recusa = 'GMD01 Desconto sem a autorização de um gerente ou admin. Aplique o desconto de novo, com a senha.';
$$;
CREATE OR REPLACE FUNCTION teste.nao_fecha103(p_recusa text) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_recusa = 'GMD02 O total da venda não fecha com o subtotal, a taxa e o desconto ou acréscimo.';
$$;
CREATE OR REPLACE FUNCTION teste.taxa_negativa103(p_recusa text) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_recusa = 'GMD02 A taxa de serviço da venda não pode ser negativa.';
$$;
CREATE OR REPLACE FUNCTION teste.autorizou103(p_resposta jsonb, p_quem text) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_resposta = jsonb_build_object('autorizado', true, 'autorizado_por', p_quem);
$$;
CREATE OR REPLACE FUNCTION teste.senha_errada103(p_resposta jsonb) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_resposta = '{"autorizado": false, "recusa": "senha_incorreta", "mensagem": "Senha incorreta. Apenas admin ou gerente pode dar desconto."}'::jsonb;
$$;
GRANT EXECUTE ON FUNCTION teste.como_funcionario103(text, uuid, uuid), teste.recusa103(text), teste.linhas103(text),
  teste.venda103(jsonb), teste.autorizar103(text, text, numeric, numeric, text), teste.sem_autorizacao103(text),
  teste.nao_fecha103(text), teste.taxa_negativa103(text), teste.autorizou103(jsonb, text), teste.senha_errada103(jsonb)
  TO anon, authenticated;

-- Funcionários. Loja A: Carla (caixa), Gil (gerente, 'senha-do-gil'), Ana
-- (admin, 'senha-da-ana'), Gabi (garçom) e Ivo (gerente desligado,
-- 'senha-do-ivo'). Loja B: Beto (gerente, 'senha-do-beto') e Bia (caixa).
CREATE OR REPLACE FUNCTION teste.funcionarios103() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email, encrypted_password) VALUES
    ('c1030000-0000-0000-0000-00000000000a', 'carla103@loja.test', extensions.crypt('senha-da-carla', extensions.gen_salt('bf'))),
    ('c1030000-0000-0000-0000-00000000000b', 'gil103@loja.test', extensions.crypt('senha-do-gil', extensions.gen_salt('bf'))),
    ('c1030000-0000-0000-0000-00000000000c', 'gabi103@loja.test', extensions.crypt('senha-da-gabi', extensions.gen_salt('bf'))),
    ('c1030000-0000-0000-0000-00000000000d', 'beto103@loja.test', extensions.crypt('senha-do-beto', extensions.gen_salt('bf'))),
    ('c1030000-0000-0000-0000-00000000000e', 'ana103@loja.test', extensions.crypt('senha-da-ana', extensions.gen_salt('bf'))),
    ('c1030000-0000-0000-0000-00000000000f', 'ivo103@loja.test', extensions.crypt('senha-do-ivo', extensions.gen_salt('bf'))),
    ('c1030000-0000-0000-0000-000000000010', 'bia103@loja.test', extensions.crypt('senha-da-bia', extensions.gen_salt('bf')));
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id) VALUES
    (10301, 'Carla do Caixa', 'carla103', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1030000-0000-0000-0000-00000000000a'),
    (10302, 'Gil Gerente', 'gil103', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1030000-0000-0000-0000-00000000000b'),
    (10303, 'Gabi Garçom', 'gabi103', 'garcom', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1030000-0000-0000-0000-00000000000c'),
    (10304, 'Beto Gerente B', 'beto103', 'gerente', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1030000-0000-0000-0000-00000000000d'),
    (10305, 'Ana Admin', 'ana103', 'admin', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1030000-0000-0000-0000-00000000000e'),
    (10306, 'Ivo Desligado', 'ivo103', 'gerente', false, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1030000-0000-0000-0000-00000000000f'),
    (10307, 'Bia do Caixa B', 'bia103', 'caixa', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1030000-0000-0000-0000-000000000010');
$$;
-- Lidos como dono do banco.
CREATE OR REPLACE FUNCTION teste.gravada103(p_id text) RETURNS boolean LANGUAGE sql AS $$
  SELECT EXISTS (SELECT 1 FROM public.vendas WHERE id = p_id);
$$;
CREATE OR REPLACE FUNCTION teste.falhas103(p_sub uuid) RETURNS integer LANGUAGE sql AS $$
  SELECT COALESCE((SELECT falhas FROM public.senha_admin_tentativas WHERE auth_id = p_sub), 0);
$$;
CREATE OR REPLACE FUNCTION teste.autorizacoes103() RETURNS integer LANGUAGE plpgsql AS $$
BEGIN
  IF to_regclass('public.autorizacoes_desconto') IS NULL THEN
    RETURN 0;
  END IF;
  RETURN (SELECT count(*) FROM public.autorizacoes_desconto);
END $$;

-- 1. O defeito: a caixa gravava venda com desconto sem senha nenhuma, pela
-- gravação do app e direto na tabela. Agora o gatilho recusa.
BEGIN;
SELECT teste.funcionarios103();
SELECT teste.como_funcionario103('caixa', :A, 'c1030000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.sem_autorizacao103(teste.venda103('{"id": "v103-1", "subtotal": 100, "valor_ajuste": -100, "total": 0}'::jsonb)),
  '1. a caixa não grava pela gravação do app a venda com desconto sem autorização (o defeito)');
SELECT teste.conferir(teste.sem_autorizacao103(teste.recusa103($$INSERT INTO public.vendas (id, subtotal, valor_ajuste, total)
                                                            VALUES ('v103-2', 80, -30, 50)$$)),
  '1. nem direto na tabela');
SELECT teste.conferir(teste.sem_autorizacao103(teste.recusa103($$INSERT INTO public.vendas (id, subtotal, valor_ajuste, total)
                                                            VALUES ('v103-2', 80, -30, 50) ON CONFLICT (id) DO NOTHING$$)),
  '1. nem com upsert');
RESET ROLE;
SELECT teste.como_funcionario103('gerente', :A, 'c1030000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.sem_autorizacao103(teste.venda103('{"id": "v103-3", "subtotal": 50, "valor_ajuste": -5, "total": 45}'::jsonb)),
  '1. o gerente logado também não grava desconto sem a autorização registrada');
RESET ROLE;
SELECT teste.conferir(NOT teste.gravada103('v103-1') AND NOT teste.gravada103('v103-2') AND NOT teste.gravada103('v103-3'),
  '1. nenhuma das três entrou');
ROLLBACK;

-- 2. O mesmo desconto sem declarar: valor_ajuste 0 e um total menor. A conta
-- é conferida nos dois sentidos, com 1 centavo de folga, e NaN não passa.
BEGIN;
SELECT teste.funcionarios103();
SELECT teste.como_funcionario103('caixa', :A, 'c1030000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.nao_fecha103(teste.venda103('{"id": "v103-21", "subtotal": 100, "total": 10}'::jsonb)),
  '2. a caixa não grava pela gravação do app um total menor que o subtotal sem desconto');
SELECT teste.conferir(teste.nao_fecha103(teste.recusa103($$INSERT INTO public.vendas (id, subtotal, valor_taxa, total)
                                                       VALUES ('v103-22', 100, 10, 100)$$)),
  '2. nem direto na tabela, nem tirando só a taxa do total');
SELECT teste.conferir(teste.nao_fecha103(teste.venda103('{"id": "v103-23", "subtotal": 100, "total": 150}'::jsonb)),
  '2. o total maior que a conta sem acréscimo também é recusado');
SELECT teste.conferir(teste.nao_fecha103(teste.venda103('{"id": "v103-24", "total": 30}'::jsonb)),
  '2. sem subtotal, a conta é zero, e o total de 30 não fecha');
SELECT teste.conferir(teste.nao_fecha103(teste.venda103('{"id": "v103-25", "subtotal": 30, "total": "NaN"}'::jsonb))
                  AND teste.nao_fecha103(teste.venda103('{"id": "v103-26", "subtotal": "NaN", "total": "NaN"}'::jsonb))
                  AND teste.nao_fecha103(teste.venda103('{"id": "v103-27", "subtotal": 30, "valor_ajuste": "NaN", "total": 30}'::jsonb)),
  '2. total, subtotal ou ajuste NaN não passam');
SELECT teste.conferir(teste.venda103('{"id": "v103-28", "subtotal": 100, "total": 99.99}'::jsonb) = 'gravada'
                  AND teste.venda103('{"id": "v103-29", "subtotal": 100, "total": 100.01}'::jsonb) = 'gravada',
  '2. 1 centavo de diferença passa, para os dois lados (o arredondamento do app)');
SELECT teste.conferir(teste.nao_fecha103(teste.venda103('{"id": "v103-30", "subtotal": 100, "total": 99.98}'::jsonb)),
  '2. 2 centavos não passam');
RESET ROLE;
SELECT teste.conferir(NOT teste.gravada103('v103-21') AND NOT teste.gravada103('v103-22') AND NOT teste.gravada103('v103-24')
                  AND teste.gravada103('v103-28') AND teste.gravada103('v103-29'),
  '2. só as duas dentro da folga entraram');
ROLLBACK;

-- 3. Com a autorização registrada, a venda com desconto passa, mesmo depois
-- (a fila sobe a venda horas mais tarde). Quem pediu é o login; quem
-- autorizou é o dono da senha.
BEGIN;
SELECT teste.funcionarios103();
SELECT teste.como_funcionario103('caixa', :A, 'c1030000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.autorizou103(teste.autorizar103('v103-31', 'percentual', 10, 110, 'senha-do-gil'), 'Gil Gerente'),
  '3. a caixa autoriza 10% com a senha do Gil, e a resposta diz quem autorizou');
SELECT teste.conferir(teste.venda103('{"id": "v103-31", "subtotal": 100, "valor_taxa": 10, "valor_ajuste": -11, "total": 99}'::jsonb) = 'gravada',
  '3. e a venda com 10% sobre a conta com a taxa é gravada');
SELECT teste.conferir(teste.autorizou103(teste.autorizar103('v103-32', 'fixo', 15, 60, 'senha-da-ana'), 'Ana Admin'),
  '3. com a senha da admin, quem autorizou é a Ana');
SELECT teste.conferir(teste.linhas103($$INSERT INTO public.vendas (id, subtotal, valor_ajuste, total) VALUES ('v103-32', 60, -15, 45)$$) = 1,
  '3. a venda autorizada também entra direto na tabela');
SELECT teste.conferir(teste.venda103('{"id": "v103-32", "subtotal": 60, "valor_ajuste": -15, "total": 45}'::jsonb) = 'ja_existia',
  '3. o reenvio da fila da venda já gravada cai no ja_existia, como antes');
SELECT teste.conferir(teste.autorizar103('v103-32', 'fixo', 20, 60, 'senha-do-gil') ->> 'erro'
                      = '22023 Esta venda já foi registrada, e o desconto dela não muda mais.',
  '3. a venda já gravada não recebe autorização nova');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 2 FROM public.autorizacoes_desconto WHERE tenant_id = :A)
                  AND (SELECT modo = 'percentual' AND valor = 10 AND base = 110 AND solicitado_por = 'carla103' AND autorizado_por = 'Gil Gerente'
                         FROM public.autorizacoes_desconto WHERE venda_id = 'v103-31')
                  AND (SELECT modo = 'fixo' AND valor = 15 AND autorizado_por = 'Ana Admin' FROM public.autorizacoes_desconto WHERE venda_id = 'v103-32'),
  '3. a trilha guarda a venda, o modo, o valor, a conta, quem pediu e quem autorizou');
SELECT teste.conferir((SELECT valor_ajuste = -11 AND total = 99 FROM public.vendas WHERE id = 'v103-31'),
  '3. a venda ficou com o desconto e o total do aparelho');
SELECT teste.conferir(teste.falhas103('c1030000-0000-0000-0000-00000000000a') = 0,
  '3. as senhas certas não contaram falha');
-- O gerente logado também digita a senha (decisão do dono).
SELECT teste.como_funcionario103('gerente', :A, 'c1030000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.autorizar103('v103-33', 'fixo', 5, 50, NULL)
                      = '{"autorizado": false, "recusa": "senha_necessaria", "mensagem": "Digite a senha de um gerente ou admin para dar o desconto."}'::jsonb
                  AND teste.autorizar103('v103-33', 'fixo', 5, 50, '   ') ->> 'recusa' = 'senha_necessaria',
  '3. o gerente logado sem senha (ou em branco) recebe o pedido da senha');
SELECT teste.conferir(teste.autorizou103(teste.autorizar103('v103-33', 'fixo', 5, 50, 'senha-do-gil'), 'Gil Gerente')
                  AND teste.venda103('{"id": "v103-33", "subtotal": 50, "valor_ajuste": -5, "total": 45}'::jsonb) = 'gravada',
  '3. com a própria senha, o gerente autoriza e grava');
RESET ROLE;
SELECT teste.conferir(teste.falhas103('c1030000-0000-0000-0000-00000000000b') = 0,
  '3. pedir a senha não gastou tentativa');
ROLLBACK;

-- 4. A senha errada devolve a recusa (não levanta erro), conta no limite e não
-- grava nada. A senha de quem não pode autorizar é igual à errada.
BEGIN;
SELECT teste.funcionarios103();
SELECT teste.como_funcionario103('caixa', :A, 'c1030000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.senha_errada103(teste.autorizar103('v103-41', 'fixo', 10, 50, 'errada')),
  '4. senha errada devolve a recusa com a frase da janela');
SELECT teste.conferir(teste.senha_errada103(teste.autorizar103('v103-41', 'fixo', 10, 50, 'senha-do-ivo')),
  '4. a senha do gerente desligado é igual à errada');
SELECT teste.conferir(teste.senha_errada103(teste.autorizar103('v103-41', 'fixo', 10, 50, 'senha-do-beto')),
  '4. a do gerente de outro estabelecimento também');
SELECT teste.conferir(teste.senha_errada103(teste.autorizar103('v103-41', 'fixo', 10, 50, 'senha-da-carla')),
  '4. e a da própria caixa também');
SELECT teste.conferir(teste.sem_autorizacao103(teste.venda103('{"id": "v103-41", "subtotal": 50, "valor_ajuste": -10, "total": 40}'::jsonb)),
  '4. sem autorização gravada, a venda com desconto continua recusada');
RESET ROLE;
SELECT teste.conferir(teste.falhas103('c1030000-0000-0000-0000-00000000000a') = 4 AND teste.autorizacoes103() = 0,
  '4. as quatro ficaram contadas e nenhuma autorização foi gravada');
SELECT teste.como_funcionario103('caixa', :A, 'c1030000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.autorizar103('v103-41', 'fixo', 10, 50, 'errada-5');
SELECT teste.conferir(teste.autorizar103('v103-41', 'fixo', 10, 50, 'senha-do-gil') ->> 'erro'
                      = 'P0001 Muitas tentativas de senha. Aguarde um minuto e tente novamente.',
  '4. na sexta tentativa do minuto, nem a senha certa passa');
RESET ROLE;
SELECT teste.conferir(teste.falhas103('c1030000-0000-0000-0000-00000000000a') = 5 AND teste.autorizacoes103() = 0,
  '4. o bloqueio não gravou autorização');
UPDATE public.senha_admin_tentativas SET janela_inicio = now() - interval '61 seconds'
 WHERE auth_id = 'c1030000-0000-0000-0000-00000000000a';
SELECT teste.como_funcionario103('caixa', :A, 'c1030000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.autorizou103(teste.autorizar103('v103-41', 'fixo', 10, 50, 'senha-do-gil'), 'Gil Gerente')
                  AND teste.venda103('{"id": "v103-41", "subtotal": 50, "valor_ajuste": -10, "total": 40}'::jsonb) = 'gravada',
  '4. passado o minuto, a senha certa autoriza e a venda entra');
RESET ROLE;
ROLLBACK;

-- 5. A autorização vale só para a venda e o estabelecimento dela.
BEGIN;
SELECT teste.funcionarios103();
SELECT teste.como_funcionario103('caixa', :B, 'c1030000-0000-0000-0000-000000000010'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.autorizou103(teste.autorizar103('v103-51', 'fixo', 50, 100, 'senha-do-beto'), 'Beto Gerente B'),
  '5. a caixa da loja B autoriza a venda v103-51 com a senha do gerente dela');
RESET ROLE;
SELECT teste.como_funcionario103('caixa', :A, 'c1030000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.sem_autorizacao103(teste.venda103('{"id": "v103-51", "subtotal": 100, "valor_ajuste": -50, "total": 50}'::jsonb)),
  '5. a autorização da loja B não serve para a mesma venda na loja A');
SELECT teste.conferir(teste.autorizou103(teste.autorizar103('v103-52', 'fixo', 50, 100, 'senha-do-gil'), 'Gil Gerente'),
  '5. a caixa da loja A autoriza a venda v103-52');
SELECT teste.conferir(teste.sem_autorizacao103(teste.venda103('{"id": "v103-53", "subtotal": 100, "valor_ajuste": -50, "total": 50}'::jsonb)),
  '5. e a autorização da v103-52 não serve para a v103-53');
SELECT teste.conferir((SELECT count(*) = 0 FROM public.autorizacoes_desconto WHERE venda_id = 'v103-51'),
  '5. a loja A não vê a autorização da loja B');
RESET ROLE;
SELECT teste.como_funcionario103('caixa', :B, 'c1030000-0000-0000-0000-000000000010'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.venda103('{"id": "v103-51", "subtotal": 100, "valor_ajuste": -50, "total": 50}'::jsonb) = 'gravada',
  '5. na loja B, a venda autorizada entra');
RESET ROLE;
ROLLBACK;

-- 6. Percentual e fixo, com 1 centavo de folga. O percentual vale sobre a
-- conta da própria venda (subtotal mais taxa), a mesma base do app; a última
-- autorização da venda é a que vale.
BEGIN;
SELECT teste.funcionarios103();
SELECT teste.como_funcionario103('caixa', :A, 'c1030000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.autorizar103('v103-61', 'fixo', 10, 100, 'senha-do-gil');
SELECT teste.conferir(teste.sem_autorizacao103(teste.venda103('{"id": "v103-61", "subtotal": 100, "valor_ajuste": -10.02, "total": 89.98}'::jsonb)),
  '6. fixo de R$ 10: R$ 10,02 é recusado');
SELECT teste.conferir(teste.venda103('{"id": "v103-61", "subtotal": 100, "valor_ajuste": -10.01, "total": 89.99}'::jsonb) = 'gravada',
  '6. R$ 10,01 passa (1 centavo de folga)');
SELECT teste.autorizar103('v103-62', 'percentual', 10, 33.33, 'senha-do-gil');
SELECT teste.conferir(teste.sem_autorizacao103(teste.venda103('{"id": "v103-62", "subtotal": 33.33, "valor_ajuste": -3.35, "total": 29.98}'::jsonb)),
  '6. 10% de R$ 33,33 é R$ 3,33: R$ 3,35 é recusado');
SELECT teste.conferir(teste.venda103('{"id": "v103-62", "subtotal": 33.33, "valor_ajuste": -3.34, "total": 29.99}'::jsonb) = 'gravada',
  '6. R$ 3,34 passa (1 centavo de folga)');
SELECT teste.autorizar103('v103-67', 'percentual', 33.333, 1000, 'senha-do-gil');
SELECT teste.conferir(teste.venda103('{"id": "v103-67", "subtotal": 1000, "valor_ajuste": -333.33, "total": 666.67}'::jsonb) = 'gravada'
                  AND teste.sem_autorizacao103(teste.venda103('{"id": "v103-68", "subtotal": 1000, "valor_ajuste": -333.35, "total": 666.65}'::jsonb)),
  '6. o percentual quebrado que a janela aceita (33,333%) vale sem perder centavo');
SELECT teste.autorizar103('v103-63', 'percentual', 10, 100, 'senha-do-gil');
SELECT teste.conferir(teste.venda103('{"id": "v103-63", "subtotal": 200, "valor_taxa": 20, "valor_ajuste": -22, "total": 198}'::jsonb) = 'gravada',
  '6. o percentual vale sobre a conta da venda (a conta cresceu depois de autorizar, como no app)');
SELECT teste.autorizar103('v103-64', 'percentual', 5, 100, 'senha-do-gil');
SELECT teste.autorizar103('v103-64', 'percentual', 20, 100, 'senha-da-ana');
SELECT teste.conferir(teste.venda103('{"id": "v103-64", "subtotal": 100, "valor_ajuste": -20, "total": 80}'::jsonb) = 'gravada',
  '6. a última autorização da venda vale');
SELECT teste.autorizar103('v103-65', 'percentual', 100, 40, 'senha-do-gil');
SELECT teste.conferir(teste.venda103('{"id": "v103-65", "subtotal": 40, "valor_ajuste": -40, "total": 0}'::jsonb) = 'gravada',
  '6. 100% autorizado zera a conta');
SELECT teste.autorizar103('v103-66', 'fixo', 50, 50, 'senha-do-gil');
SELECT teste.conferir(teste.venda103('{"id": "v103-66", "subtotal": 30, "valor_ajuste": -50, "total": 0}'::jsonb) = 'gravada',
  '6. desconto maior que a conta de agora dá total zero, que fecha (o app já não deixa, a conta é a mesma)');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(valor = 20 AND autorizado_por = 'Ana Admin')
                         FROM public.autorizacoes_desconto WHERE venda_id = 'v103-64'),
  '6. uma linha por venda, com a última autorização');
ROLLBACK;

-- 7. O acréscimo não pede senha nem autorização; a conta dele é conferida
-- como a de qualquer venda.
BEGIN;
SELECT teste.funcionarios103();
SELECT teste.como_funcionario103('caixa', :A, 'c1030000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.venda103('{"id": "v103-71", "subtotal": 100, "valor_ajuste": 15, "total": 115}'::jsonb) = 'gravada'
                  AND teste.linhas103($$INSERT INTO public.vendas (id, subtotal, valor_taxa, valor_ajuste, total) VALUES ('v103-72', 40, 4, 6, 50)$$) = 1,
  '7. acréscimo sem autorização passa, pela gravação do app e direto');
SELECT teste.conferir(teste.nao_fecha103(teste.venda103('{"id": "v103-73", "subtotal": 100, "valor_ajuste": 15, "total": 100}'::jsonb)),
  '7. o acréscimo com o total que não fecha é recusado');
RESET ROLE;
SELECT teste.conferir(teste.autorizacoes103() = 0, '7. nenhuma autorização foi pedida');
ROLLBACK;

-- 8. A venda sem ajuste continua como estava: com e sem taxa, zerada, sem
-- subtotal e zerada, e a do PDV rápido do celular (só itens).
BEGIN;
SELECT teste.funcionarios103();
SELECT teste.como_funcionario103('caixa', :A, 'c1030000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.venda103('{"id": "v103-81", "comanda": "7", "subtotal": 68.3, "taxa_servico": false, "valor_taxa": 0, "valor_ajuste": 0, "total": 68.3, "cashier": "Carla"}'::jsonb) = 'gravada',
  '8. a venda do checkout sem ajuste nem taxa entra');
SELECT teste.conferir(teste.venda103('{"id": "v103-82", "subtotal": 100, "taxa_servico": true, "valor_taxa": 10, "valor_ajuste": 0, "total": 110}'::jsonb) = 'gravada',
  '8. com a taxa de serviço também');
SELECT teste.conferir(teste.venda103('{"id": "v103-83", "subtotal": 0, "total": 0}'::jsonb) = 'gravada'
                  AND teste.venda103('{"id": "v103-84"}'::jsonb) = 'gravada',
  '8. a venda zerada e a que só tem o id (o resto cai nos padrões) entram');
SELECT teste.conferir(public.registrar_venda_completa('{"id": "v103-85", "comanda": "Balcão", "subtotal": 24.5, "taxa_servico": false, "valor_taxa": 0, "valor_ajuste": 0, "total": 24.5}'::jsonb,
                        '[{"product_id": 101, "nome": "Hambúrguer A", "preco": 12.25, "qtd": 2}]'::jsonb,
                        '[{"metodo": "pix", "valor": 24.5}]'::jsonb) = 'gravada',
  '8. a venda do PDV rápido do celular, com itens e pagamento, entra');
SELECT teste.conferir(teste.linhas103($$INSERT INTO public.vendas (id, subtotal, total) VALUES ('v103-86', 10, 10)$$) = 1,
  '8. e direto na tabela, sem ajuste, também');
RESET ROLE;
SELECT teste.conferir(teste.autorizacoes103() = 0, '8. nenhuma autorização foi pedida');
ROLLBACK;

-- 9. A venda do delivery nasce pela registrar_venda_delivery, que roda como
-- dono: o gatilho não a toca, nem com o total do pedido diferente do subtotal
-- mais a entrega.
BEGIN;
SELECT teste.funcionarios103();
INSERT INTO public.delivery_pedidos (id, tenant_id, numero, cliente_nome, endereco, subtotal, taxa_entrega, total, forma_pagamento, status)
VALUES ('d1030000-0000-0000-0000-000000000001', :A, 'D103', 'Ana', 'Rua 1', 45, 5, 40, 'dinheiro', 'saiu_entrega');
INSERT INTO public.delivery_pedido_itens (tenant_id, pedido_id, produto_id, nome, qtd, preco_unit, complementos)
VALUES (:A, 'd1030000-0000-0000-0000-000000000001', 102, 'Refrigerante A', 1, 45, '[]');
SELECT teste.como_funcionario103('gerente', :A, 'c1030000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r103 AS SELECT public.registrar_venda_delivery('d1030000-0000-0000-0000-000000000001') AS r;
RESET ROLE;
SELECT teste.conferir((SELECT (r ->> 'ok')::boolean AND (r ->> 'ja_existia')::boolean = false FROM r103)
                  AND (SELECT total = 40 AND origem = 'delivery' FROM public.vendas WHERE delivery_pedido_id = 'd1030000-0000-0000-0000-000000000001'),
  '9. a venda do delivery continua nascendo pela função do painel, com o total do pedido');
ROLLBACK;

-- 10. O servidor e o dono do banco continuam livres.
BEGIN;
SELECT teste.funcionarios103();
SELECT set_config('request.jwt.claims', '{"role": "service_role"}', true);
SET LOCAL ROLE service_role;
INSERT INTO public.vendas (id, subtotal, valor_ajuste, total, tenant_id) VALUES ('v103-101', 100, -30, 70, 'aaaaaaaa-0000-0000-0000-000000000001');
INSERT INTO public.vendas (id, subtotal, total, tenant_id) VALUES ('v103-102', 100, 10, 'aaaaaaaa-0000-0000-0000-000000000001');
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT teste.conferir(teste.linhas103($$INSERT INTO public.vendas (id, subtotal, valor_ajuste, total, tenant_id)
                                        VALUES ('v103-103', 100, -50, 50, 'aaaaaaaa-0000-0000-0000-000000000001')$$) = 1,
  '10. o dono do banco grava a venda com desconto direto');
SELECT teste.conferir(teste.gravada103('v103-101') AND teste.gravada103('v103-102'),
  '10. o servidor também, com desconto e com o total que não fecha');
-- Com token de servidor, mas como usuário do app, não passa.
SELECT set_config('request.jwt.claims', json_build_object(
  'sub', 'c1030000-0000-0000-0000-00000000000a', 'role', 'service_role',
  'app_metadata', json_build_object('gastro_role', 'caixa', 'tenant_id', :A)
)::text, true);
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.sem_autorizacao103(teste.venda103('{"id": "v103-104", "subtotal": 100, "valor_ajuste": -30, "total": 70}'::jsonb)),
  '10. com token de servidor e o usuário do app, a caixa não grava desconto sem autorização');
RESET ROLE;
ROLLBACK;

-- 11. Quem pode pedir, os parâmetros como a janela, e a mensalidade. Tudo
-- antes da senha: nenhuma destas recusas gasta tentativa.
BEGIN;
SELECT teste.funcionarios103();
SELECT teste.como_funcionario103('garcom', :A, 'c1030000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.autorizar103('v103-111', 'fixo', 5, 50, 'senha-do-gil') ->> 'erro' = '42501 Seu usuário não pode dar desconto.',
  '11. o garçom não pede desconto');
RESET ROLE;
-- Token de caixa num login que é garçom no cadastro (rebaixado, token ainda vale).
SELECT teste.como_funcionario103('caixa', :A, 'c1030000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.autorizar103('v103-111', 'fixo', 5, 50, 'senha-do-gil') ->> 'erro' = '42501 Seu usuário não pode dar desconto.',
  '11. nem com token de caixa, se o cadastro diz garçom');
RESET ROLE;
SELECT teste.como_funcionario103('caixa', :B, 'c1030000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.autorizar103('v103-111', 'fixo', 5, 50, 'senha-do-beto') ->> 'erro' = '42501 Seu usuário não pode dar desconto.',
  '11. nem o login de uma loja com o token de outra');
RESET ROLE;
SELECT teste.como_funcionario103('caixa', :A, 'c1030000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.autorizar103('', 'fixo', 5, 50, 'senha-do-gil') ->> 'erro' = '22023 Venda sem identificador.'
                  AND teste.autorizar103(NULL, 'fixo', 5, 50, 'senha-do-gil') ->> 'erro' = '22023 Venda sem identificador.'
                  AND teste.autorizar103(repeat('v', 101), 'fixo', 5, 50, 'senha-do-gil') ->> 'erro' = '22023 Venda sem identificador.',
  '11. venda sem id (ou com id longo demais) é recusada');
SELECT teste.conferir(teste.autorizar103('v103-111', 'reais', 5, 50, 'senha-do-gil') ->> 'erro' = '22023 Escolha se o desconto é em percentual ou em reais.'
                  AND teste.autorizar103('v103-111', NULL, 5, 50, 'senha-do-gil') ->> 'erro' LIKE '22023 Escolha%',
  '11. modo que a janela não tem é recusado');
SELECT teste.conferir(teste.autorizar103('v103-111', 'fixo', 0, 50, 'senha-do-gil') ->> 'erro' = '22023 Informe um valor maior que zero.'
                  AND teste.autorizar103('v103-111', 'fixo', -5, 50, 'senha-do-gil') ->> 'erro' LIKE '22023 Informe%'
                  AND teste.autorizar103('v103-111', 'fixo', NULL, 50, 'senha-do-gil') ->> 'erro' LIKE '22023 Informe%'
                  AND teste.autorizar103('v103-111', 'fixo', 'NaN', 50, 'senha-do-gil') ->> 'erro' LIKE '22023 Informe%'
                  AND teste.autorizar103('v103-111', 'percentual', 'Infinity', 50, 'senha-do-gil') ->> 'erro' LIKE '22023 Informe%'
                  AND teste.autorizar103('v103-111', 'percentual', '-Infinity', 50, 'senha-do-gil') ->> 'erro' LIKE '22023 Informe%',
  '11. valor zero, negativo, vazio, NaN e infinito são recusados');
SELECT teste.conferir(teste.autorizar103('v103-111', 'percentual', 100.01, 50, 'senha-do-gil') ->> 'erro' = '22023 O desconto em percentual vai até 100.',
  '11. percentual acima de 100 é recusado');
SELECT teste.conferir(teste.autorizar103('v103-111', 'fixo', 50.01, 50, 'senha-do-gil') ->> 'erro' = '22023 O desconto não pode ser maior que a conta.'
                  AND teste.autorizar103('v103-111', 'fixo', 5, NULL, 'senha-do-gil') ->> 'erro' = '22023 Informe o valor da conta para o desconto em reais.'
                  AND teste.autorizar103('v103-111', 'fixo', 5, 'NaN', 'senha-do-gil') ->> 'erro' LIKE '22023 Informe o valor da conta%'
                  AND teste.autorizar103('v103-111', 'fixo', 5, -1, 'senha-do-gil') ->> 'erro' LIKE '22023 Informe o valor da conta%'
                  AND teste.autorizar103('v103-111', 'fixo', 5, 10000000000, 'senha-do-gil') ->> 'erro' LIKE '22023 Informe o valor da conta%',
  '11. fixo maior que a conta, ou sem a conta, é recusado');
SELECT teste.conferir(teste.autorizou103(teste.autorizar103('v103-112', 'percentual', 10, NULL, 'senha-do-gil'), 'Gil Gerente')
                  AND teste.autorizou103(teste.autorizar103('v103-113', 'fixo', 50, 50, 'senha-do-gil'), 'Gil Gerente'),
  '11. o percentual sem a conta passa, e o fixo igual à conta também (como o app)');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(teste.autorizar103('v103-111', 'fixo', 5, 50, 'senha-do-gil') ->> 'erro' LIKE '42501 permission denied%',
  '11. visitante sem login não chama a função');
RESET ROLE;
SELECT teste.conferir(teste.falhas103('c1030000-0000-0000-0000-00000000000a') = 0
                  AND teste.falhas103('c1030000-0000-0000-0000-00000000000c') = 0,
  '11. as recusas antes da senha não gastam tentativa');
INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
VALUES (:A, 'cancelado', current_date + 30, 3)
ON CONFLICT (tenant_id) DO UPDATE SET status = 'cancelado';
SELECT teste.como_funcionario103('caixa', :A, 'c1030000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.autorizar103('v103-114', 'fixo', 5, 50, 'senha-do-gil') ->> 'erro' = '42501 O estabelecimento está bloqueado pela mensalidade.',
  '11. loja bloqueada pela mensalidade não autoriza desconto');
RESET ROLE;
DELETE FROM public.assinaturas WHERE tenant_id = :A;
UPDATE public.users SET active = false WHERE id = 10301;
SELECT teste.como_funcionario103('caixa', :A, 'c1030000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.autorizar103('v103-114', 'fixo', 5, 50, 'senha-do-gil') ->> 'erro' = '42501 Seu usuário não pode dar desconto.',
  '11. a caixa desligada, com o token ainda valendo, não pede desconto');
RESET ROLE;
SELECT teste.conferir(teste.falhas103('c1030000-0000-0000-0000-00000000000a') = 0,
  '11. nem a mensalidade nem o cadastro gastaram tentativa');
ROLLBACK;

-- 12. Quem lê a trilha, e ninguém escreve direto. A pergunta do gatilho não
-- responde fora dele.
BEGIN;
SELECT teste.funcionarios103();
SELECT teste.como_funcionario103('caixa', :A, 'c1030000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.autorizar103('v103-121', 'fixo', 10, 50, 'senha-do-gil');
SELECT teste.conferir((SELECT count(*) = 0 FROM public.autorizacoes_desconto),
  '12. a caixa não lê a trilha');
SELECT teste.conferir(teste.recusa103($$INSERT INTO public.autorizacoes_desconto (tenant_id, venda_id, modo, valor, solicitado_por, autorizado_por)
                                       VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'v103-122', 'fixo', 99, 'carla103', 'Gil Gerente')$$)
                      LIKE '42501 permission denied%',
  '12. nem grava autorização direto');
SELECT teste.conferir(teste.recusa103($$UPDATE public.autorizacoes_desconto SET valor = 99$$) LIKE '42501 permission denied%'
                  AND teste.recusa103($$DELETE FROM public.autorizacoes_desconto$$) LIKE '42501 permission denied%',
  '12. nem muda nem apaga');
SELECT teste.conferir(public.desconto_autorizado_da_venda('v103-121', 10, 50) IS FALSE,
  '12. a pergunta do gatilho, chamada direto, não diz se há autorização');
SELECT teste.conferir(teste.recusa103($$SELECT public.venda_desconto_com_autorizacao()$$) IS NOT NULL,
  '12. a função do gatilho não é chamada direto');
RESET ROLE;
SELECT teste.como_funcionario103('gerente', :A, 'c1030000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(venda_id = 'v103-121' AND autorizado_por = 'Gil Gerente') FROM public.autorizacoes_desconto),
  '12. o gerente lê a trilha do estabelecimento dele');
SELECT teste.conferir(teste.recusa103($$UPDATE public.autorizacoes_desconto SET valor = 99$$) LIKE '42501 permission denied%',
  '12. e também não muda a autorização');
RESET ROLE;
SELECT teste.como_funcionario103('gerente', :B, 'c1030000-0000-0000-0000-00000000000d'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) = 0 FROM public.autorizacoes_desconto),
  '12. o gerente da loja B não lê a trilha da loja A');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa103($$SELECT count(*) FROM public.autorizacoes_desconto$$) LIKE '42501 permission denied%'
                  AND teste.recusa103($$SELECT public.desconto_autorizado_da_venda('v103-121', 10, 50)$$) LIKE '42501 permission denied%',
  '12. o visitante não lê a trilha nem chama a pergunta');
RESET ROLE;
SELECT teste.conferir((SELECT valor = 10 FROM public.autorizacoes_desconto WHERE venda_id = 'v103-121')
                  AND (SELECT count(*) = 1 FROM public.autorizacoes_desconto),
  '12. a autorização ficou como a função gravou');
ROLLBACK;

-- 13. Ajuste 1 da revisão. A venda com desconto já gravada sem autorização
-- (antes da migration, ou pelo recuo) e reenviada pela fila, porque a resposta
-- se perdeu na queda de rede, cai no ja_existia sem recusa: a fila a tira, nada
-- muda, e ela não fica guardada para sempre no aparelho. A taxa de serviço
-- negativa é recusada: era 50% de desconto sem senha nem ajuste declarado.
BEGIN;
SELECT teste.funcionarios103();
-- Gravada antes da migration (como dono do banco, que o gatilho não confere).
INSERT INTO public.vendas (id, subtotal, valor_ajuste, total, tenant_id) VALUES ('v103-131', 100, -20, 80, :A);
-- Uma venda da loja B com um id que a loja A vai usar.
INSERT INTO public.vendas (id, subtotal, total, tenant_id) VALUES ('v103-133', 100, 100, :B);
SELECT teste.como_funcionario103('caixa', :A, 'c1030000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.venda103('{"id": "v103-131", "subtotal": 100, "valor_ajuste": -20, "total": 80}'::jsonb) = 'ja_existia',
  '13. o reenvio da venda com desconto já gravada sem autorização cai no ja_existia, sem recusa');
SELECT teste.conferir(teste.linhas103($$INSERT INTO public.vendas (id, subtotal, valor_ajuste, total) VALUES ('v103-131', 100, -20, 80)
                                        ON CONFLICT (id) DO NOTHING$$) = 0,
  '13. direto na tabela, o upsert que não faz nada também passa sem gravar');
SELECT teste.conferir(teste.recusa103($$INSERT INTO public.vendas (id, subtotal, valor_ajuste, total) VALUES ('v103-131', 100, -100, 0)
                                       ON CONFLICT (id) DO UPDATE SET valor_ajuste = EXCLUDED.valor_ajuste, total = EXCLUDED.total$$)
                      LIKE '42501 Venda fechada não pode ser alterada%',
  '13. e o upsert que tenta trocar o desconto da venda já gravada é recusado pela trava da venda fechada');
SELECT teste.conferir(teste.venda103('{"id": "v103-132", "subtotal": 50, "total": 50}'::jsonb) = 'gravada'
                  AND teste.venda103('{"id": "v103-132", "subtotal": 50, "valor_ajuste": -50, "total": 0}'::jsonb) = 'ja_existia',
  '13. a venda sem desconto reenviada com desconto cai no ja_existia, sem ganhar o desconto');
SELECT teste.conferir(teste.sem_autorizacao103(teste.venda103('{"id": "v103-133", "subtotal": 100, "valor_ajuste": -50, "total": 50}'::jsonb)),
  '13. o id de uma venda de outra loja não abre o atalho: o desconto sem autorização continua recusado');
SELECT teste.conferir(teste.taxa_negativa103(teste.venda103('{"id": "v103-134", "subtotal": 100, "valor_taxa": -50, "valor_ajuste": 0, "total": 50}'::jsonb)),
  '13. a caixa não grava pela gravação do app uma taxa de serviço negativa');
SELECT teste.conferir(teste.taxa_negativa103(teste.recusa103($$INSERT INTO public.vendas (id, subtotal, valor_taxa, total)
                                                            VALUES ('v103-135', 200, -150, 50)$$)),
  '13. nem direto na tabela');
SELECT teste.conferir(teste.taxa_negativa103(teste.venda103('{"id": "v103-136", "subtotal": 100, "valor_taxa": -0.01, "total": 99.99}'::jsonb)),
  '13. nem de 1 centavo, que caberia na folga da conta');
RESET ROLE;
SELECT teste.conferir((SELECT valor_ajuste = -20 AND total = 80 FROM public.vendas WHERE id = 'v103-131')
                  AND (SELECT valor_ajuste = 0 AND total = 50 FROM public.vendas WHERE id = 'v103-132')
                  AND (SELECT count(*) = 1 FROM public.vendas WHERE id = 'v103-133')
                  AND NOT teste.gravada103('v103-134') AND NOT teste.gravada103('v103-135') AND NOT teste.gravada103('v103-136'),
  '13. as vendas já gravadas ficaram como estavam, e as de taxa negativa não entraram');
SELECT teste.conferir(teste.autorizacoes103() = 0, '13. nenhuma autorização foi pedida');
ROLLBACK;

-- 14. Ajuste 2 da revisão. Com o estabelecimento bloqueado pela mensalidade, a
-- regra vendas_assinatura_select esconde as vendas da consulta do gatilho: o
-- reenvio da venda com desconto já gravada não abre o atalho do bloco 13,
-- recebe GMD01 e fica guardada no aparelho. Regularizada a mensalidade, a
-- autorizar_desconto recusa a venda já gravada com a frase que o aviso usa
-- para liberá-la (vendaJaRegistradaNoBanco), sem gastar tentativa, e o
-- reenvio seguinte cai no ja_existia, que a tira da fila sem gravar nada.
BEGIN;
SELECT teste.funcionarios103();
-- Gravada antes da migration (como dono do banco, que o gatilho não confere).
INSERT INTO public.vendas (id, subtotal, valor_ajuste, total, tenant_id) VALUES ('v103-141', 100, -20, 80, :A);
INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
VALUES (:A, 'cancelado', current_date + 30, 3)
ON CONFLICT (tenant_id) DO UPDATE SET status = 'cancelado';
SELECT teste.como_funcionario103('caixa', :A, 'c1030000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.sem_autorizacao103(teste.venda103('{"id": "v103-141", "subtotal": 100, "valor_ajuste": -20, "total": 80}'::jsonb)),
  '14. com a mensalidade bloqueada, o reenvio da venda já gravada não enxerga a venda e recebe GMD01 (a venda fica guardada)');
RESET ROLE;
DELETE FROM public.assinaturas WHERE tenant_id = :A;
SELECT teste.como_funcionario103('caixa', :A, 'c1030000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.autorizar103('v103-141', 'fixo', 20, 100, 'senha-do-gil') ->> 'erro'
                      = '22023 Esta venda já foi registrada, e o desconto dela não muda mais.',
  '14. regularizada a mensalidade, a autorização da venda já gravada é recusada com a frase que o aviso usa para liberá-la');
SELECT teste.conferir(teste.autorizar103('v103-141', 'fixo', 20, 100, 'senha-errada') ->> 'erro'
                      = '22023 Esta venda já foi registrada, e o desconto dela não muda mais.',
  '14. a mesma recusa com qualquer senha, antes de conferir a senha');
SELECT teste.conferir(teste.venda103('{"id": "v103-141", "subtotal": 100, "valor_ajuste": -20, "total": 80}'::jsonb) = 'ja_existia',
  '14. liberada, o reenvio cai no ja_existia e sai da fila');
RESET ROLE;
SELECT teste.conferir(teste.falhas103('c1030000-0000-0000-0000-00000000000a') = 0,
  '14. a recusa da venda já gravada não gastou tentativa');
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(valor_ajuste = -20 AND total = 80) FROM public.vendas WHERE id = 'v103-141')
                  AND teste.autorizacoes103() = 0,
  '14. a venda ficou como estava, e nenhuma autorização foi gravada');
ROLLBACK;
