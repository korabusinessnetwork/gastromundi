-- Cenários da 20270211 (TD036, terceira parte, rodada 209): dar entrada e
-- ajustar o saldo do estoque passam a exigir a senha de um gerente ou admin
-- conferida no banco (liberar_estoque), com o dono da senha registrado em cada
-- entrada e ajuste (ajustar_estoque e a trilha estoque_ajustes).
--
-- Antes, a tela conferia a senha e só ligava um estado dela; depois o app
-- gravava o saldo por upsert direto em public.estoque, que as regras aceitavam
-- de caixa, gerente e admin sem senha nenhuma. Agora o gatilho recusa ao
-- usuário comum mudar o saldo pelo caminho direto, o mínimo continua livre, e
-- venda, devolução do cancelamento, nota fiscal, delivery, criação de produto e
-- importação continuam funcionando.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como_funcionario102(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa102(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- Executa como quem chama e devolve quantas linhas o comando pegou.
CREATE OR REPLACE FUNCTION teste.linhas102(p_sql text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  v_linhas integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  RETURN v_linhas;
END $$;
-- A recusa veio do gatilho do saldo, pela mensagem. O 42501 sozinho não prova
-- nada: é também o da RLS.
CREATE OR REPLACE FUNCTION teste.recusa_do_gatilho102(p_recusa text) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_recusa LIKE '42501 Este aparelho está com uma versão antiga do sistema. Recarregue a página e tente de novo.%';
$$;
-- As funções como quem está logado: o json, ou {"erro": "SQLSTATE mensagem"}.
-- Como no PostgREST, o erro desfaz a chamada inteira.
CREATE OR REPLACE FUNCTION teste.liberar102(p_senha text) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.liberar_estoque(p_senha)::jsonb;
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
CREATE OR REPLACE FUNCTION teste.ajustar102(p_produto bigint, p_modo text, p_qtd numeric, p_op uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.ajustar_estoque(p_produto, p_modo, p_qtd, p_op)::jsonb;
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
CREATE OR REPLACE FUNCTION teste.importar102(p_itens jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.importar_estoque(p_itens)::jsonb;
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
CREATE OR REPLACE FUNCTION teste.bloquear102() RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM public.bloquear_estoque();
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
CREATE OR REPLACE FUNCTION teste.ajustou102(p_resposta jsonb, p_saldo numeric) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_resposta ->> 'ajustado' = 'true' AND (p_resposta ->> 'quantidade')::numeric = p_saldo;
$$;
CREATE OR REPLACE FUNCTION teste.vencida102(p_resposta jsonb) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_resposta ->> 'erro' = 'GME01 A liberação do estoque venceu. Digite a senha de um gerente ou admin de novo.';
$$;
GRANT EXECUTE ON FUNCTION teste.como_funcionario102(text, uuid, uuid), teste.recusa102(text), teste.linhas102(text),
  teste.recusa_do_gatilho102(text), teste.liberar102(text), teste.ajustar102(bigint, text, numeric, uuid),
  teste.importar102(jsonb), teste.bloquear102(), teste.ajustou102(jsonb, numeric), teste.vencida102(jsonb)
  TO anon, authenticated;

-- Funcionários. Loja A: Carla (caixa com a permissão Estoque liberada pelo
-- dono), Caio (caixa sem a permissão), Gil (gerente, 'senha-do-gil'), Ana
-- (admin, 'senha-da-ana'), Gabi (garçom) e Ivo (gerente desligado,
-- 'senha-do-ivo'). Loja B: Beto (gerente, 'senha-do-beto') e Bia (caixa com a
-- permissão).
CREATE OR REPLACE FUNCTION teste.funcionarios102() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email, encrypted_password) VALUES
    ('c1020000-0000-0000-0000-00000000000a', 'carla102@loja.test', extensions.crypt('senha-da-carla', extensions.gen_salt('bf'))),
    ('c1020000-0000-0000-0000-00000000000b', 'gil102@loja.test', extensions.crypt('senha-do-gil', extensions.gen_salt('bf'))),
    ('c1020000-0000-0000-0000-00000000000c', 'gabi102@loja.test', extensions.crypt('senha-da-gabi', extensions.gen_salt('bf'))),
    ('c1020000-0000-0000-0000-00000000000d', 'beto102@loja.test', extensions.crypt('senha-do-beto', extensions.gen_salt('bf'))),
    ('c1020000-0000-0000-0000-00000000000e', 'ana102@loja.test', extensions.crypt('senha-da-ana', extensions.gen_salt('bf'))),
    ('c1020000-0000-0000-0000-00000000000f', 'ivo102@loja.test', extensions.crypt('senha-do-ivo', extensions.gen_salt('bf'))),
    ('c1020000-0000-0000-0000-000000000010', 'bia102@loja.test', extensions.crypt('senha-da-bia', extensions.gen_salt('bf'))),
    ('c1020000-0000-0000-0000-000000000011', 'caio102@loja.test', extensions.crypt('senha-do-caio', extensions.gen_salt('bf')));
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id, permissions) VALUES
    (10201, 'Carla do Caixa', 'carla102', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1020000-0000-0000-0000-00000000000a', '{"estoque": true}'),
    (10202, 'Gil Gerente', 'gil102', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1020000-0000-0000-0000-00000000000b', NULL),
    (10203, 'Gabi Garçom', 'gabi102', 'garcom', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1020000-0000-0000-0000-00000000000c', '{"estoque": true}'),
    (10204, 'Beto Gerente B', 'beto102', 'gerente', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1020000-0000-0000-0000-00000000000d', NULL),
    (10205, 'Ana Admin', 'ana102', 'admin', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1020000-0000-0000-0000-00000000000e', NULL),
    (10206, 'Ivo Desligado', 'ivo102', 'gerente', false, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1020000-0000-0000-0000-00000000000f', NULL),
    (10207, 'Bia do Caixa B', 'bia102', 'caixa', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1020000-0000-0000-0000-000000000010', '{"estoque": true}'),
    (10208, 'Caio do Caixa', 'caio102', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1020000-0000-0000-0000-000000000011', NULL);
$$;

-- O saldo de partida de cada bloco, gravado como dono do banco: Hambúrguer A
-- com 8, Refrigerante A sem linha (não controla estoque), Hambúrguer B com 30.
CREATE OR REPLACE FUNCTION teste.saldos102() RETURNS void LANGUAGE sql AS $$
  DELETE FROM public.estoque WHERE produto_id IN (101, 102, 201);
  INSERT INTO public.estoque (produto_id, tenant_id, quantidade, minimo) VALUES
    (101, 'aaaaaaaa-0000-0000-0000-000000000001', 8, 5),
    (201, 'bbbbbbbb-0000-0000-0000-000000000002', 30, 5);
$$;
-- Lido como dono do banco: NULL quando o produto não tem linha.
CREATE OR REPLACE FUNCTION teste.saldo102(p_produto bigint) RETURNS numeric LANGUAGE sql AS $$
  SELECT quantidade FROM public.estoque WHERE produto_id = p_produto;
$$;
CREATE OR REPLACE FUNCTION teste.falhas102(p_sub uuid) RETURNS integer LANGUAGE sql AS $$
  SELECT COALESCE((SELECT falhas FROM public.senha_admin_tentativas WHERE auth_id = p_sub), 0);
$$;
-- Quem liberou o estoque para um login (NULL sem liberação), lido como dono do
-- banco: a tabela não é lida pelo app.
CREATE OR REPLACE FUNCTION teste.liberado_por102(p_sub uuid) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  RETURN (SELECT autorizado_por FROM public.estoque_liberacoes WHERE auth_id = p_sub);
END $$;

-- 1. O defeito: a caixa, direto na tabela, gravava o saldo que quisesse, sem
-- senha nenhuma, do mesmo jeito que a tela fazia (upsert por produto). Agora o
-- gatilho recusa ao usuário comum mudar o saldo pelo caminho direto.
BEGIN;
SELECT teste.funcionarios102();
SELECT teste.saldos102();
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_do_gatilho102(teste.recusa102($$INSERT INTO public.estoque (produto_id, quantidade, updated_at) VALUES (101, 500, now())
                                                       ON CONFLICT (produto_id) DO UPDATE SET quantidade = EXCLUDED.quantidade, updated_at = EXCLUDED.updated_at$$)),
  '1. a caixa, direto na tabela, não grava o saldo sem senha (o defeito)');
SELECT teste.conferir(teste.recusa_do_gatilho102(teste.recusa102($$UPDATE public.estoque SET quantidade = 999 WHERE produto_id = 101$$)),
  '1. nem pelo UPDATE da coluna do saldo');
SELECT teste.conferir(teste.recusa_do_gatilho102(teste.recusa102($$INSERT INTO public.estoque (produto_id, quantidade) VALUES (102, 40)$$)),
  '1. nem criando a linha já com saldo');
SELECT teste.conferir(teste.recusa_do_gatilho102(teste.recusa102($$INSERT INTO public.estoque (produto_id, quantidade, updated_at) VALUES (101, 0, now())
                                                       ON CONFLICT (produto_id) DO UPDATE SET quantidade = EXCLUDED.quantidade$$)),
  '1. nem zerando o saldo pelo upsert');
RESET ROLE;
SELECT teste.como_funcionario102('gerente', :A, 'c1020000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_do_gatilho102(teste.recusa102($$UPDATE public.estoque SET quantidade = 999 WHERE produto_id = 101$$)),
  '1. nem o gerente grava o saldo direto na tabela');
SELECT teste.conferir(teste.recusa_do_gatilho102(teste.recusa102($$DELETE FROM public.estoque WHERE produto_id = 101$$)),
  '1. nem apaga a linha que tem saldo (seria zerar sem trilha)');
RESET ROLE;
SELECT teste.como_funcionario102('admin', :A, 'c1020000-0000-0000-0000-00000000000e'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_do_gatilho102(teste.recusa102($$UPDATE public.estoque SET quantidade = 999 WHERE produto_id = 101$$)),
  '1. nem a admin');
RESET ROLE;
-- Ajuste 1 da revisão: trocar o produto da linha levava o saldo de um produto
-- para outro sem mexer na coluna do saldo, e o gatilho só olhava a coluna. O
-- Caio é caixa SEM a permissão Estoque e sem liberação nenhuma.
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-000000000011'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_do_gatilho102(teste.recusa102($$UPDATE public.estoque SET produto_id = 102 WHERE produto_id = 101$$)),
  '1. nem trocando o produto da linha (o saldo do Hambúrguer iria para o Refrigerante)');
RESET ROLE;
SELECT teste.conferir(teste.saldo102(101) = 8 AND teste.saldo102(102) IS NULL, '1. nenhuma tentativa direta mudou o saldo');
SELECT teste.conferir((SELECT count(*) FROM public.estoque_ajustes WHERE produto_id IN (101, 102)) = 0,
  '1. e nenhuma deixou trilha, porque nenhuma gravou');
ROLLBACK;

-- 2. O mínimo continua livre e a linha nasce com saldo zero: é o que a tela de
-- Estoque (mínimo) e o cadastro de produto (linha do produto novo) gravam.
BEGIN;
SELECT teste.funcionarios102();
SELECT teste.saldos102();
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas102($$INSERT INTO public.estoque (produto_id, minimo, updated_at) VALUES (101, 3, now())
                                        ON CONFLICT (produto_id) DO UPDATE SET produto_id = EXCLUDED.produto_id, minimo = EXCLUDED.minimo, updated_at = EXCLUDED.updated_at$$) = 1,
  '2. a caixa grava o mínimo pelo upsert da tela, sem senha');
SELECT teste.conferir(teste.linhas102($$UPDATE public.estoque SET minimo = 4 WHERE produto_id = 101$$) = 1,
  '2. e pelo UPDATE só do mínimo');
RESET ROLE;
SELECT teste.como_funcionario102('gerente', :A, 'c1020000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas102($$INSERT INTO public.estoque (produto_id) VALUES (102) ON CONFLICT (produto_id) DO NOTHING$$) = 1,
  '2. o cadastro de produto cria a linha com saldo zero (garantirLinhaDeSaldo)');
SELECT teste.conferir(teste.linhas102($$DELETE FROM public.estoque WHERE produto_id = 102$$) = 1,
  '2. a linha zerada pode ser apagada, não muda saldo nenhum');
RESET ROLE;
SELECT teste.conferir(teste.saldo102(101) = 8 AND (SELECT minimo FROM public.estoque WHERE produto_id = 101) = 4,
  '2. o saldo ficou como estava e o mínimo mudou');
ROLLBACK;

-- 3. Liberar com a senha certa registra o dono da senha, para a caixa e para
-- quem é da gerência e digita a própria senha.
BEGIN;
SELECT teste.funcionarios102();
SELECT teste.saldos102();
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT r ->> 'liberado' = 'true' AND r ->> 'autorizado_por' = 'Gil Gerente'
                              AND (r ->> 'ate')::timestamptz BETWEEN now() + interval '14 minutes' AND now() + interval '16 minutes'
                         FROM (SELECT teste.liberar102('senha-do-gil') AS r) x),
  '3. a caixa libera com a senha do Gil, e a resposta diz quem liberou e até quando');
RESET ROLE;
SELECT teste.conferir(teste.liberado_por102('c1020000-0000-0000-0000-00000000000a') = 'Gil Gerente'
                  AND (SELECT liberado_ate BETWEEN now() + interval '14 minutes' AND now() + interval '16 minutes'
                         FROM public.estoque_liberacoes WHERE auth_id = 'c1020000-0000-0000-0000-00000000000a')
                  AND (SELECT tenant_id = :A FROM public.estoque_liberacoes WHERE auth_id = 'c1020000-0000-0000-0000-00000000000a'),
  '3. o banco guarda a liberação da caixa, com o Gil como dono da senha, por 15 minutos, no estabelecimento dela');
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.liberar102('senha-da-ana') ->> 'autorizado_por' = 'Ana Admin',
  '3. liberar de novo com a senha da admin troca o dono da liberação');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1 FROM public.estoque_liberacoes WHERE auth_id = 'c1020000-0000-0000-0000-00000000000a')
                  AND teste.liberado_por102('c1020000-0000-0000-0000-00000000000a') = 'Ana Admin',
  '3. uma liberação só por login, com o último dono da senha');
SELECT teste.como_funcionario102('gerente', :A, 'c1020000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.liberar102('senha-do-gil') ->> 'autorizado_por' = 'Gil Gerente',
  '3. o gerente logado também digita a senha, e fica registrado como o dono dela');
RESET ROLE;
SELECT teste.como_funcionario102('caixa', :B, 'c1020000-0000-0000-0000-000000000010'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.liberar102('senha-do-gil') ->> 'recusa' = 'senha_incorreta',
  '3. a senha de um gerente da loja A não libera o estoque da loja B');
RESET ROLE;
SELECT teste.conferir(teste.liberado_por102('c1020000-0000-0000-0000-000000000010') IS NULL, '3. e a caixa da loja B não ficou liberada');
ROLLBACK;

-- 4. A senha errada devolve a recusa (não erro), conta no mesmo limite das
-- outras janelas, e na sexta nem a certa libera. Em branco não gasta tentativa.
BEGIN;
SELECT teste.funcionarios102();
SELECT teste.saldos102();
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.liberar102('   ')
  = '{"liberado": false, "recusa": "senha_necessaria", "mensagem": "Digite a senha de um gerente ou admin para liberar o estoque."}'::jsonb,
  '4. senha em branco pede a senha');
RESET ROLE;
SELECT teste.conferir(teste.falhas102('c1020000-0000-0000-0000-00000000000a') = 0, '4. e não gasta tentativa');
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.liberar102('errada')
  = '{"liberado": false, "recusa": "senha_incorreta", "mensagem": "Senha incorreta. Apenas administrador ou gerente pode liberar."}'::jsonb,
  '4. a senha errada devolve a recusa com a frase da janela');
RESET ROLE;
SELECT teste.conferir(teste.falhas102('c1020000-0000-0000-0000-00000000000a') = 1
                  AND teste.liberado_por102('c1020000-0000-0000-0000-00000000000a') IS NULL,
  '4. a senha errada ficou contada e não liberou nada');
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.liberar102('senha-do-ivo') ->> 'recusa' = 'senha_incorreta',
  '4. a senha do gerente desligado não libera');
SELECT teste.conferir((SELECT count(*) = 3 FROM generate_series(1, 3) AS g(n) WHERE teste.liberar102('errada-' || n) ->> 'recusa' = 'senha_incorreta'),
  '4. mais três erradas');
SELECT teste.conferir(teste.liberar102('senha-do-gil') ->> 'erro' = 'P0001 Muitas tentativas de senha. Aguarde um minuto e tente novamente.',
  '4. na sexta tentativa nem a senha certa libera');
RESET ROLE;
SELECT teste.conferir(teste.liberado_por102('c1020000-0000-0000-0000-00000000000a') IS NULL, '4. a caixa continua sem liberação');
ROLLBACK;

-- 5. Sem liberação, com a liberação vencida ou com a liberação de outro login,
-- o ajuste é recusado com o código próprio GME01, e o saldo não muda.
BEGIN;
SELECT teste.funcionarios102();
SELECT teste.saldos102();
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.vencida102(teste.ajustar102(101, 'saldo', 50)), '5. a caixa sem liberação não ajusta o saldo');
SELECT teste.conferir(teste.vencida102(teste.ajustar102(101, 'entrada', 5)), '5. nem dá entrada');
RESET ROLE;
SELECT teste.como_funcionario102('gerente', :A, 'c1020000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.vencida102(teste.ajustar102(101, 'saldo', 50)), '5. nem o gerente, sem digitar a senha');
SELECT teste.liberar102('senha-do-gil');
RESET ROLE;
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.vencida102(teste.ajustar102(101, 'saldo', 50)), '5. a liberação do Gil não vale para o login da caixa');
SELECT teste.liberar102('senha-do-gil');
RESET ROLE;
UPDATE public.estoque_liberacoes SET liberado_ate = now() - interval '1 second'
 WHERE auth_id = 'c1020000-0000-0000-0000-00000000000a';
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.vencida102(teste.ajustar102(101, 'saldo', 50)), '5. com a liberação vencida (15 minutos sem gravar), recusa');
RESET ROLE;
SELECT teste.conferir(teste.saldo102(101) = 8 AND NOT EXISTS (SELECT 1 FROM public.estoque_ajustes),
  '5. o saldo não mudou e nada entrou na trilha');
ROLLBACK;

-- 6. Liberada, a caixa dá entrada (soma) e ajusta o saldo (grava o absoluto)
-- pela função, e cada gravação deixa a trilha com quem ajustou e quem liberou.
BEGIN;
SELECT teste.funcionarios102();
SELECT teste.saldos102();
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.liberar102('senha-do-gil');
SELECT teste.conferir((SELECT teste.ajustou102(r, 13) AND (r ->> 'saldo_antes')::numeric = 8 AND (r ->> 'minimo')::numeric = 5
                              AND r ->> 'autorizado_por' = 'Gil Gerente'
                         FROM (SELECT teste.ajustar102(101, 'entrada', 5, 'e1020000-0000-0000-0000-000000000001') AS r) x),
  '6. a entrada soma no saldo do banco (8 + 5), e a resposta traz o saldo, o mínimo e quem liberou');
SELECT teste.conferir(teste.ajustou102(teste.ajustar102(101, 'entrada', 0.25, 'e1020000-0000-0000-0000-000000000002'), 13.25),
  '6. a entrada fracionada também soma');
SELECT teste.conferir(teste.ajustou102(teste.ajustar102(101, 'saldo', 20, 'e1020000-0000-0000-0000-000000000003'), 20),
  '6. o ajuste grava o saldo contado, absoluto');
SELECT teste.conferir(teste.ajustou102(teste.ajustar102(101, 'saldo', 0, 'e1020000-0000-0000-0000-000000000004'), 0),
  '6. zerar é um ajuste legítimo');
SELECT teste.conferir((SELECT r ->> 'repetido' = 'true' AND teste.ajustou102(r, 0)
                         FROM (SELECT teste.ajustar102(101, 'entrada', 5, 'e1020000-0000-0000-0000-000000000001') AS r) x),
  '6. a mesma entrada reenviada com a mesma chave não soma de novo');
SELECT teste.conferir(teste.ajustou102(teste.ajustar102(102, 'saldo', 12), 12),
  '6. o produto sem linha de estoque passa a controlar, com o saldo contado');
SELECT teste.conferir(teste.ajustou102(teste.ajustar102(102, 'entrada', 3), 15), '6. e sem chave também grava');
RESET ROLE;
SELECT teste.conferir(teste.saldo102(101) = 0 AND teste.saldo102(102) = 15, '6. os saldos ficaram como o banco respondeu');
SELECT teste.conferir((SELECT count(*) = 6 AND bool_and(tenant_id = :A AND ajustado_por = 'carla102' AND autorizado_por = 'Gil Gerente')
                         FROM public.estoque_ajustes),
  '6. seis gravações na trilha, no estabelecimento da caixa, com ela como autora e o Gil como quem liberou');
SELECT teste.conferir((SELECT modo = 'entrada' AND quantidade = 5 AND saldo_antes = 8 AND saldo_depois = 13 AND produto_nome = 'Hambúrguer A'
                         FROM public.estoque_ajustes WHERE op_id = 'e1020000-0000-0000-0000-000000000001')
                  AND (SELECT modo = 'saldo' AND quantidade = 20 AND saldo_antes = 13.25 AND saldo_depois = 20
                         FROM public.estoque_ajustes WHERE op_id = 'e1020000-0000-0000-0000-000000000003')
                  AND (SELECT count(*) = 1 FROM public.estoque_ajustes WHERE op_id = 'e1020000-0000-0000-0000-000000000001'),
  '6. a trilha guarda o modo, o quanto, o saldo antes e depois e o nome do produto, uma vez por chave');
ROLLBACK;

-- 7. Cada gravação renova o prazo da liberação; bloquear apaga a liberação do
-- próprio login, e só a dele.
BEGIN;
SELECT teste.funcionarios102();
SELECT teste.saldos102();
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.liberar102('senha-do-gil');
RESET ROLE;
SELECT teste.como_funcionario102('gerente', :A, 'c1020000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.liberar102('senha-do-gil');
RESET ROLE;
UPDATE public.estoque_liberacoes SET liberado_ate = now() + interval '1 minute'
 WHERE auth_id = 'c1020000-0000-0000-0000-00000000000a';
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT (r ->> 'ate')::timestamptz BETWEEN now() + interval '14 minutes' AND now() + interval '16 minutes'
                         FROM (SELECT teste.ajustar102(101, 'entrada', 1) AS r) x),
  '7. a gravação devolve o prazo novo');
RESET ROLE;
SELECT teste.conferir((SELECT liberado_ate BETWEEN now() + interval '14 minutes' AND now() + interval '16 minutes'
                         FROM public.estoque_liberacoes WHERE auth_id = 'c1020000-0000-0000-0000-00000000000a'),
  '7. a liberação que vencia em 1 minuto voltou a valer 15');
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.bloquear102() IS NULL, '7. a caixa bloqueia');
SELECT teste.conferir(teste.vencida102(teste.ajustar102(101, 'entrada', 1)), '7. e depois de bloquear não grava mais');
RESET ROLE;
SELECT teste.conferir(teste.liberado_por102('c1020000-0000-0000-0000-00000000000a') IS NULL
                  AND teste.liberado_por102('c1020000-0000-0000-0000-00000000000b') = 'Gil Gerente',
  '7. bloquear apagou só a liberação da caixa, a do Gil continua');
SELECT teste.conferir(teste.saldo102(101) = 9, '7. só a gravação liberada entrou');
ROLLBACK;

-- 7, continuação (integração da rodada 209): a renovação confere de novo quem
-- liberou. Antes, a Carla liberava com a senha do Gil, o Gil era desligado, e
-- cada ajuste seguinte renovava por mais 15 minutos e gravava "liberado por
-- Gil" sem fim. Agora cada ajuste confere que o login do Gil segue ativo,
-- gerente ou admin, neste estabelecimento e com a permissão Estoque; se não,
-- GME01 (a tela pede a senha de novo), sem gravar, sem trilha e sem renovar.
BEGIN;
SELECT teste.funcionarios102();
SELECT teste.saldos102();
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.liberar102('senha-do-gil');
SELECT teste.conferir(teste.ajustou102(teste.ajustar102(101, 'entrada', 1), 9), '7. liberada pelo Gil, a Carla grava');
RESET ROLE;
SELECT teste.conferir((SELECT autorizador_auth_id = 'c1020000-0000-0000-0000-00000000000b' AND autorizado_por = 'Gil Gerente'
                         FROM public.estoque_liberacoes WHERE auth_id = 'c1020000-0000-0000-0000-00000000000a'),
  '7. a liberação guarda o login do Gil, além do nome');
UPDATE public.users SET active = false WHERE id = 10202;
UPDATE public.estoque_liberacoes SET liberado_ate = now() + interval '1 minute'
 WHERE auth_id = 'c1020000-0000-0000-0000-00000000000a';
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.vencida102(teste.ajustar102(101, 'entrada', 1)),
  '7. com o Gil desligado depois de liberar, o ajuste seguinte cai em GME01');
SELECT teste.conferir(teste.vencida102(teste.ajustar102(101, 'saldo', 50)),
  '7. e o outro também, no ajuste do saldo');
RESET ROLE;
SELECT teste.conferir(teste.saldo102(101) = 9
                  AND (SELECT count(*) = 1 FROM public.estoque_ajustes)
                  AND (SELECT liberado_ate < now() + interval '2 minutes' FROM public.estoque_liberacoes
                        WHERE auth_id = 'c1020000-0000-0000-0000-00000000000a'),
  '7. sem gravar, sem trilha nova e sem renovar o prazo');
UPDATE public.users SET active = true, permissions = '{"estoque": false}' WHERE id = 10202;
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.vencida102(teste.ajustar102(101, 'entrada', 1)),
  '7. com o Estoque tirado do Gil depois de liberar, também');
RESET ROLE;
UPDATE public.users SET permissions = NULL WHERE id = 10202;
INSERT INTO public.role_permissions (tenant_id, role, permissions) VALUES (:A, 'gerente', '{"estoque": false}')
ON CONFLICT (tenant_id, role) DO UPDATE SET permissions = EXCLUDED.permissions;
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.vencida102(teste.ajustar102(101, 'entrada', 1)),
  '7. com o Estoque tirado do cargo gerente neste estabelecimento, também');
RESET ROLE;
DELETE FROM public.role_permissions WHERE tenant_id = :A AND role = 'gerente';
UPDATE public.users SET role = 'caixa', permissions = '{"estoque": true}' WHERE id = 10202;
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.vencida102(teste.ajustar102(101, 'entrada', 1)),
  '7. com o Gil rebaixado a caixa, mesmo com o Estoque marcado, também (quem dá a senha é gerente ou admin)');
RESET ROLE;
UPDATE public.users SET role = 'gerente', permissions = NULL, tenant_id = :B WHERE id = 10202;
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.vencida102(teste.ajustar102(101, 'entrada', 1)),
  '7. com o cadastro do Gil em outro estabelecimento, também');
SELECT teste.conferir(teste.liberar102('senha-da-ana') ->> 'autorizado_por' = 'Ana Admin'
                  AND teste.ajustou102(teste.ajustar102(101, 'entrada', 1), 10),
  '7. com a senha da Ana, a Carla volta a gravar');
RESET ROLE;
SELECT teste.conferir(teste.saldo102(101) = 10
                  AND (SELECT count(*) = 2 FROM public.estoque_ajustes)
                  AND (SELECT autorizado_por = 'Ana Admin' FROM public.estoque_ajustes ORDER BY id DESC LIMIT 1)
                  AND (SELECT autorizador_auth_id = 'c1020000-0000-0000-0000-00000000000e' FROM public.estoque_liberacoes
                        WHERE auth_id = 'c1020000-0000-0000-0000-00000000000a'),
  '7. e a trilha e a liberação passam a ter a Ana');
ROLLBACK;

-- 8. Os parâmetros são conferidos antes da liberação: modo, quantidade e
-- produto do estabelecimento.
BEGIN;
SELECT teste.funcionarios102();
SELECT teste.saldos102();
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.liberar102('senha-do-gil');
SELECT teste.conferir(teste.ajustar102(101, 'baixa', 5) ->> 'erro' = '22023 Escolha se é uma entrada de mercadoria ou um ajuste do saldo.'
                  AND teste.ajustar102(101, NULL, 5) ->> 'erro' LIKE '22023 Escolha%',
  '8. modo que a tela não tem é recusado (a baixa é da venda)');
SELECT teste.conferir(teste.ajustar102(101, 'saldo', NULL) ->> 'erro' = '22023 Digite a quantidade.'
                  AND teste.ajustar102(101, 'saldo', 'NaN'::numeric) ->> 'erro' LIKE '22023 Digite%'
                  AND teste.ajustar102(101, 'entrada', 'NaN'::numeric) ->> 'erro' LIKE '22023 Digite%'
                  AND teste.ajustar102(101, 'entrada', 'Infinity'::numeric) ->> 'erro' LIKE '22023 Digite%'
                  AND teste.ajustar102(101, 'saldo', '-Infinity'::numeric) ->> 'erro' LIKE '22023 Digite%',
  '8. quantidade vazia, NaN e infinito são recusados');
SELECT teste.conferir(teste.ajustar102(101, 'entrada', 0) ->> 'erro' = '22023 A entrada precisa ser maior que zero.'
                  AND teste.ajustar102(101, 'entrada', -2) ->> 'erro' LIKE '22023 A entrada%',
  '8. entrada zero ou negativa é recusada');
SELECT teste.conferir(teste.ajustar102(101, 'saldo', -1) ->> 'erro' = '22023 O saldo não pode ser negativo.',
  '8. saldo negativo é recusado');
-- Ajuste 1 da revisão: a coluna do saldo é numeric sem teto, e o app lê o
-- saldo como número do JavaScript, que vira infinito depois de 1e308.
-- A frase fala do número digitado, não de um limite do estoque: a entrada soma
-- além de 1 bilhão (integração da rodada 209).
SELECT teste.conferir(teste.ajustar102(101, 'saldo', 1e400) ->> 'erro' = '22023 A quantidade passa de 1 bilhão, confira o número digitado.'
                  AND teste.ajustar102(101, 'entrada', 1000000001) ->> 'erro' LIKE '22023 A quantidade passa de 1 bilhão%'
                  AND teste.ajustar102(101, 'saldo', 1000000000.5) ->> 'erro' LIKE '22023 A quantidade passa de 1 bilhão%',
  '8. quantidade acima de 1 bilhão é recusada');
SELECT teste.conferir(teste.ajustar102(201, 'saldo', 1) ->> 'erro' = '22023 Este produto não foi encontrado no estabelecimento. Atualize a tela e tente de novo.'
                  AND teste.ajustar102(999999, 'entrada', 1) ->> 'erro' LIKE '22023 Este produto%',
  '8. produto da loja B ou que não existe é recusado');
RESET ROLE;
SELECT teste.conferir(teste.saldo102(101) = 8 AND teste.saldo102(201) = 30 AND NOT EXISTS (SELECT 1 FROM public.estoque_ajustes),
  '8. nada mudou nas duas lojas');
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.ajustou102(teste.ajustar102(101, 'saldo', 1000000000), 1000000000),
  '8. o próprio teto de 1 bilhão ainda grava');
RESET ROLE;
ROLLBACK;

-- 9. Quem pode: a permissão Estoque lida como o app lê (a do funcionário, a do
-- cargo no estabelecimento, o padrão do cargo), o cadastro ativo e o cargo. As
-- recusas antes da senha não gastam tentativa.
BEGIN;
SELECT teste.funcionarios102();
SELECT teste.saldos102();
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-000000000011'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.liberar102('senha-do-gil') ->> 'erro' = '42501 Seu usuário não tem a permissão Estoque. O dono pode liberar em Configurações, Usuários.',
  '9. o caixa sem a permissão Estoque não libera, nem com a senha do gerente');
SELECT teste.conferir(teste.ajustar102(101, 'saldo', 1) ->> 'erro' LIKE '42501 Seu usuário não tem a permissão Estoque%',
  '9. nem ajusta');
RESET ROLE;
SELECT teste.conferir(teste.falhas102('c1020000-0000-0000-0000-000000000011') = 0, '9. a recusa pela permissão não gasta tentativa');
INSERT INTO public.role_permissions (tenant_id, role, permissions) VALUES (:A, 'caixa', '{"estoque": true}')
ON CONFLICT (tenant_id, role) DO UPDATE SET permissions = EXCLUDED.permissions;
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-000000000011'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.liberar102('senha-do-gil') ->> 'liberado' = 'true',
  '9. com o Estoque liberado para o cargo caixa neste estabelecimento, o Caio libera');
RESET ROLE;
UPDATE public.users SET permissions = '{"estoque": false}' WHERE id = 10208;
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-000000000011'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.ajustar102(101, 'saldo', 1) ->> 'erro' LIKE '42501 Seu usuário não tem a permissão Estoque%',
  '9. o Estoque tirado do funcionário vale por cima do cargo, mesmo com a liberação já dada');
RESET ROLE;
UPDATE public.users SET permissions = '{"estoque": false}' WHERE id = 10202;
SELECT teste.como_funcionario102('gerente', :A, 'c1020000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.liberar102('senha-do-gil') ->> 'erro' LIKE '42501 Seu usuário não tem a permissão Estoque%',
  '9. o gerente com o Estoque tirado também é recusado');
RESET ROLE;
INSERT INTO public.role_permissions (tenant_id, role, permissions) VALUES (:A, 'admin', '{"estoque": false}')
ON CONFLICT (tenant_id, role) DO UPDATE SET permissions = EXCLUDED.permissions;
SELECT teste.como_funcionario102('admin', :A, 'c1020000-0000-0000-0000-00000000000e'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.liberar102('senha-da-ana') ->> 'erro' LIKE '42501 Seu usuário não tem a permissão Estoque%',
  '9. e o cargo sem o Estoque no estabelecimento vale para a admin');
RESET ROLE;
SELECT teste.como_funcionario102('garcom', :A, 'c1020000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.liberar102('senha-do-gil') ->> 'erro' = '42501 Seu usuário não pode mexer no estoque.'
                  AND teste.ajustar102(101, 'saldo', 1) ->> 'erro' = '42501 Seu usuário não pode mexer no estoque.',
  '9. o garçom é recusado pelo cargo, mesmo com o Estoque marcado no cadastro');
RESET ROLE;
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.liberar102('senha-do-gil') ->> 'erro' = '42501 Seu usuário não pode mexer no estoque.',
  '9. a garçom com o token velho de caixa também (o cadastro manda)');
RESET ROLE;
SELECT teste.como_funcionario102('gerente', :A, 'c1020000-0000-0000-0000-00000000000f'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.liberar102('senha-do-gil') ->> 'erro' = '42501 Seu usuário não pode mexer no estoque.',
  '9. o gerente desligado, com o token ainda valendo, não libera');
RESET ROLE;
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-0000000000ff'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.liberar102('senha-do-gil') ->> 'erro' = '42501 Seu usuário não pode mexer no estoque.',
  '9. login sem cadastro no estabelecimento não libera');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(teste.liberar102('senha-do-gil') ->> 'erro' LIKE '42501 permission denied%'
                  AND teste.ajustar102(101, 'saldo', 1) ->> 'erro' LIKE '42501 permission denied%'
                  AND teste.bloquear102() LIKE '42501 permission denied%'
                  AND teste.importar102('[]') ->> 'erro' LIKE '42501 permission denied%',
  '9. visitante sem login não chama as funções');
RESET ROLE;
SELECT teste.conferir(teste.falhas102('c1020000-0000-0000-0000-00000000000c') = 0
                  AND teste.falhas102('c1020000-0000-0000-0000-00000000000f') = 0
                  AND teste.falhas102('c1020000-0000-0000-0000-00000000000b') = 0,
  '9. as recusas de cargo, cadastro e permissão não gastam tentativa');
SELECT teste.conferir(teste.saldo102(101) = 8, '9. nada mudou o saldo');
ROLLBACK;

-- 10. A mensalidade: loja bloqueada não libera nem ajusta.
BEGIN;
SELECT teste.funcionarios102();
SELECT teste.saldos102();
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.liberar102('senha-do-gil');
RESET ROLE;
INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
VALUES (:A, 'cancelado', current_date + 30, 3)
ON CONFLICT (tenant_id) DO UPDATE SET status = 'cancelado';
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.liberar102('senha-do-gil') ->> 'erro' = '42501 O estabelecimento está bloqueado pela mensalidade.'
                  AND teste.ajustar102(101, 'saldo', 1) ->> 'erro' = '42501 O estabelecimento está bloqueado pela mensalidade.',
  '10. loja bloqueada pela mensalidade não libera nem ajusta, mesmo com a liberação de antes');
RESET ROLE;
SELECT teste.conferir(teste.falhas102('c1020000-0000-0000-0000-00000000000a') = 0 AND teste.saldo102(101) = 8,
  '10. sem gastar tentativa e sem mudar o saldo');
ROLLBACK;

-- 11. Outro estabelecimento não interfere: a liberação, o saldo e a trilha de
-- cada loja ficam na loja.
BEGIN;
SELECT teste.funcionarios102();
SELECT teste.saldos102();
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.liberar102('senha-do-gil');
SELECT teste.ajustar102(101, 'entrada', 2);
RESET ROLE;
SELECT teste.como_funcionario102('caixa', :B, 'c1020000-0000-0000-0000-000000000010'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.vencida102(teste.ajustar102(201, 'saldo', 1)), '11. a liberação da loja A não vale para a caixa da loja B');
SELECT teste.conferir(teste.liberar102('senha-do-beto') ->> 'autorizado_por' = 'Beto Gerente B', '11. a caixa da loja B libera com a senha do Beto');
SELECT teste.conferir(teste.ajustar102(101, 'saldo', 1) ->> 'erro' LIKE '22023 Este produto%', '11. e não mexe no produto da loja A');
SELECT teste.conferir(teste.ajustou102(teste.ajustar102(201, 'entrada', 4), 34), '11. no da loja B, sim');
SELECT teste.conferir(teste.linhas102($$SELECT 1 FROM public.estoque_ajustes$$) = 0, '11. a caixa não lê a trilha');
RESET ROLE;
SELECT teste.como_funcionario102('gerente', :B, 'c1020000-0000-0000-0000-00000000000d'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(ajustado_por = 'bia102' AND autorizado_por = 'Beto Gerente B') FROM public.estoque_ajustes),
  '11. o gerente da loja B lê só a trilha da loja B');
RESET ROLE;
SELECT teste.como_funcionario102('gerente', :A, 'c1020000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(ajustado_por = 'carla102' AND autorizado_por = 'Gil Gerente') FROM public.estoque_ajustes),
  '11. o gerente da loja A lê só a da loja A');
SELECT teste.conferir(teste.recusa102($$INSERT INTO public.estoque_ajustes (tenant_id, produto_id, produto_nome, modo, quantidade, saldo_antes, saldo_depois, ajustado_por, autorizado_por)
                                       VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 101, 'x', 'saldo', 1, 1, 1, 'gil102', 'Ana Admin')$$) LIKE '42501 permission denied%'
                  AND teste.recusa102($$UPDATE public.estoque_ajustes SET autorizado_por = 'Ana Admin'$$) LIKE '42501 permission denied%'
                  AND teste.recusa102($$DELETE FROM public.estoque_ajustes$$) LIKE '42501 permission denied%',
  '11. ninguém do app escreve, reescreve ou apaga a trilha');
SELECT teste.conferir(teste.recusa102($$SELECT 1 FROM public.estoque_liberacoes$$) LIKE '42501 permission denied%'
                  AND teste.recusa102($$INSERT INTO public.estoque_liberacoes (tenant_id, auth_id, autorizado_por, liberado_ate)
                                         VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'c1020000-0000-0000-0000-00000000000a', 'Ana Admin', now() + interval '1 day')$$) LIKE '42501 permission denied%',
  '11. as liberações não são lidas nem escritas pelo app, só pelas funções');
RESET ROLE;
SELECT teste.conferir(teste.saldo102(101) = 10 AND teste.saldo102(201) = 34, '11. cada loja com o seu saldo');
ROLLBACK;

-- 12. Os caminhos que gravam o saldo pelo banco continuam funcionando, sem
-- liberação: venda e fila sem internet (baixar_estoque), devolução do
-- cancelamento de venda (do banco desde a 20270412; a entrada_estoque, sem
-- senha, é só do gerente e do administrador desde a 20270512, TD037), nota
-- fiscal (importar_nota_fiscal), o pedido do delivery que vira venda (a baixa
-- é a mesma baixar_estoque), criação e exclusão de produto.
BEGIN;
SELECT teste.funcionarios102();
SELECT teste.saldos102();
-- O produto novo entra pelo dono do banco, com o número escolhido: pelo app,
-- o número vem da contagem (20270320).
INSERT INTO public.products (id, name, price, category, tenant_id) VALUES (10299, 'Suco novo', 9, 'Bebidas', :A);
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-000000000011'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT quantidade = 6 FROM public.baixar_estoque(101, 2, 'b1020000-0000-0000-0000-000000000001')),
  '12. a venda baixa o estoque, até pelo caixa sem a permissão Estoque');
SELECT teste.conferir((SELECT quantidade = 6 FROM public.baixar_estoque(101, 2, 'b1020000-0000-0000-0000-000000000001')),
  '12. a baixa reenviada pela fila sem internet não desconta de novo');
SELECT teste.conferir(teste.recusa102($$SELECT * FROM public.entrada_estoque(101, 1, 'b1020000-0000-0000-0000-000000000002')$$)
                        LIKE '42501 Só o gerente ou o administrador dá esta entrada no estoque.%',
  '12. a caixa não soma no estoque pela entrada sem senha (TD037, rodada 333)');
SELECT teste.conferir((SELECT quantidade = 0 FROM public.baixar_estoque(102, 1)),
  '12. a venda de produto sem linha cria a linha e baixa');
RESET ROLE;
SELECT teste.como_funcionario102('gerente', :A, 'c1020000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT quantidade = 7 FROM public.entrada_estoque(101, 1, 'b1020000-0000-0000-0000-000000000002')),
  '12. o gerente ativo soma pela entrada sem senha, a que a nota fiscal usa');
SELECT teste.conferir((SELECT quantidade = 5 FROM public.baixar_estoque(101, 2, 'b1020000-0000-0000-0000-000000000003')),
  '12. a baixa do pedido do delivery que vira venda (a mesma baixar_estoque) continua');
SELECT public.importar_nota_fiscal(
  '{"chave_acesso":"35261200000000000001550010000001021000001021","numero":"1021","serie":"1","data_emissao":"2026-12-18","fornecedor_nome":"Atacado 102","valor_total":"60"}',
  '[{"product_id":"101","descricao_xml":"Pão cx","quantidade":"1","preco_unitario":"60","preco_total":"60","fator_conversao":"12","quantidade_estoque":"12"}]');
SELECT teste.conferir(teste.linhas102($$INSERT INTO public.estoque (produto_id) VALUES (10299) ON CONFLICT (produto_id) DO NOTHING$$) = 1,
  '12. criar produto cria a linha de estoque com saldo zero');
RESET ROLE;
SELECT teste.conferir(teste.saldo102(101) = 17, '12. a nota fiscal somou as 12 unidades pela entrada_estoque');
SELECT teste.conferir(teste.saldo102(10299) = 0, '12. o produto novo nasce controlando estoque com zero');
UPDATE public.estoque SET quantidade = 3 WHERE produto_id = 10299;
SELECT teste.como_funcionario102('admin', :A, 'c1020000-0000-0000-0000-00000000000e'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas102($$DELETE FROM public.products WHERE id = 10299$$) = 1,
  '12. excluir o produto com saldo leva a linha de estoque junto (a cascata roda como dono da tabela)');
RESET ROLE;
SELECT teste.conferir(teste.saldo102(10299) IS NULL, '12. a linha do produto excluído saiu');
ROLLBACK;

-- 13. A importação da planilha de estoque (Configurações, Importar, só a
-- admin) grava saldo e mínimo pela função própria, com a trilha; gerente e
-- caixa não importam, e produto de outra loja derruba o lote inteiro.
BEGIN;
SELECT teste.funcionarios102();
SELECT teste.saldos102();
SELECT teste.como_funcionario102('admin', :A, 'c1020000-0000-0000-0000-00000000000e'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.importar102('[{"produto_id": 101, "quantidade": 40, "minimo": 6}, {"produto_id": 102, "quantidade": 24, "minimo": 10}]')
  = '{"importados": 2}'::jsonb,
  '13. a admin importa a planilha sem liberação, com saldo e mínimo');
SELECT teste.conferir(teste.importar102('[{"produto_id": 101, "quantidade": 41, "minimo": 6}, {"produto_id": 201, "quantidade": 1, "minimo": 1}]') ->> 'erro'
  = '22023 Um produto da planilha não é deste estabelecimento. Atualize a tela e importe de novo.',
  '13. produto de outra loja derruba o lote');
SELECT teste.conferir(teste.importar102('[{"produto_id": 101, "quantidade": -1, "minimo": 6}]') ->> 'erro' = '22023 Uma linha da planilha tem quantidade ou mínimo que não dá para gravar. Confira e importe de novo.'
                  AND teste.importar102('[{"produto_id": 101, "quantidade": "NaN", "minimo": 6}]') ->> 'erro' LIKE '22023 Uma linha da planilha tem quantidade%'
                  AND teste.importar102('[{"produto_id": 101, "quantidade": 1, "minimo": "Infinity"}]') ->> 'erro' LIKE '22023 Uma linha da planilha tem quantidade%'
                  AND teste.importar102('[{"produto_id": 101, "quantidade": "abc", "minimo": 6}]') ->> 'erro' LIKE '22023 Uma linha da planilha tem quantidade%'
                  AND teste.importar102('[{"produto_id": 101, "quantidade": 1}]') ->> 'erro' LIKE '22023 Uma linha da planilha tem quantidade%',
  '13. quantidade ou mínimo negativo, NaN, infinito, ilegível ou vazio derrubam o lote');
SELECT teste.conferir(teste.importar102('[]') ->> 'erro' = '22023 A planilha chegou vazia ou grande demais para uma vez. Tente de novo.'
                  AND teste.importar102('{"produto_id": 101}') ->> 'erro' LIKE '22023 A planilha chegou vazia%'
                  AND teste.importar102((SELECT jsonb_agg(jsonb_build_object('produto_id', 101, 'quantidade', 1, 'minimo', 1)) FROM generate_series(1, 501))) ->> 'erro' LIKE '22023 A planilha chegou vazia%',
  '13. lote vazio, que não é lista ou maior que 500 é recusado');
RESET ROLE;
SELECT teste.conferir(teste.saldo102(101) = 40 AND teste.saldo102(102) = 24 AND (SELECT minimo FROM public.estoque WHERE produto_id = 101) = 6,
  '13. ficou o que o primeiro lote gravou');
SELECT teste.conferir((SELECT count(*) = 2 AND bool_and(modo = 'importacao' AND ajustado_por = 'ana102' AND autorizado_por = 'Ana Admin')
                         FROM public.estoque_ajustes)
                  AND (SELECT saldo_antes = 8 AND saldo_depois = 40 FROM public.estoque_ajustes WHERE produto_id = 101)
                  AND (SELECT saldo_antes = 0 AND saldo_depois = 24 FROM public.estoque_ajustes WHERE produto_id = 102),
  '13. a importação deixa a trilha, com a admin como autora e como quem autorizou');
SELECT teste.como_funcionario102('gerente', :A, 'c1020000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.importar102('[{"produto_id": 101, "quantidade": 1, "minimo": 1}]') ->> 'erro' = '42501 Só o administrador importa a planilha de estoque.',
  '13. o gerente não importa (a aba é só da admin)');
RESET ROLE;
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.importar102('[{"produto_id": 101, "quantidade": 1, "minimo": 1}]') ->> 'erro' = '42501 Só o administrador importa a planilha de estoque.',
  '13. nem a caixa');
RESET ROLE;
SELECT teste.como_funcionario102('admin', :A, 'c1020000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.importar102('[{"produto_id": 101, "quantidade": 1, "minimo": 1}]') ->> 'erro' = '42501 Só o administrador importa a planilha de estoque.',
  '13. nem a garçom com um token de admin (o cadastro manda)');
RESET ROLE;
INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
VALUES (:A, 'cancelado', current_date + 30, 3)
ON CONFLICT (tenant_id) DO UPDATE SET status = 'cancelado';
SELECT teste.como_funcionario102('admin', :A, 'c1020000-0000-0000-0000-00000000000e'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.importar102('[{"produto_id": 101, "quantidade": 1, "minimo": 1}]') ->> 'erro' = '42501 O estabelecimento está bloqueado pela mensalidade.',
  '13. nem com a loja bloqueada pela mensalidade');
RESET ROLE;
SELECT teste.conferir(teste.saldo102(101) = 40, '13. as recusas não mudaram o saldo');
ROLLBACK;

-- 14. O servidor e o dono do banco seguem livres; o token de servidor com o
-- usuário do app não passa.
BEGIN;
SELECT teste.funcionarios102();
SELECT teste.saldos102();
SELECT set_config('request.jwt.claims', json_build_object(
  'sub', 'c1020000-0000-0000-0000-00000000000a', 'role', 'service_role',
  'app_metadata', json_build_object('gastro_role', 'caixa', 'tenant_id', :A)
)::text, true);
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_do_gatilho102(teste.recusa102($$INSERT INTO public.estoque (produto_id, quantidade) VALUES (102, 500)$$)),
  '14. com token de servidor e o usuário do app, a caixa não grava o saldo direto');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "service_role"}', true);
SET LOCAL ROLE service_role;
UPDATE public.estoque SET quantidade = 21 WHERE produto_id = 201;
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT teste.conferir(teste.linhas102($$UPDATE public.estoque SET quantidade = 55 WHERE produto_id = 101$$) = 1,
  '14. o dono do banco continua gravando o saldo direto');
SELECT teste.conferir(teste.saldo102(201) = 21 AND teste.saldo102(101) = 55,
  '14. o servidor também (a importação pela função do servidor usa esse caminho)');
ROLLBACK;

-- 15. A permissão Estoque vale também para quem dá a senha (decisão do dono,
-- integração da rodada 209). A senha certa de um gerente ou admin sem a
-- permissão, lida como a de quem pede (a do funcionário, senão a do cargo
-- neste estabelecimento, senão o padrão), não libera o estoque para ninguém.
-- A resposta é igual à da senha errada e conta como falha no mesmo limite:
-- sem isso, a janela do estoque diria quais senhas são de gerência, e elas
-- servem no cancelamento e na sangria.
BEGIN;
SELECT teste.funcionarios102();
SELECT teste.saldos102();
UPDATE public.users SET permissions = '{"estoque": false}' WHERE id = 10202;
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.liberar102('senha-do-gil')
  = '{"liberado": false, "recusa": "senha_incorreta", "mensagem": "Senha incorreta. Apenas administrador ou gerente pode liberar."}'::jsonb,
  '15. a senha certa do Gil, com o Estoque tirado dele, volta igual à senha errada');
RESET ROLE;
SELECT teste.conferir(teste.falhas102('c1020000-0000-0000-0000-00000000000a') = 1
                  AND teste.liberado_por102('c1020000-0000-0000-0000-00000000000a') IS NULL,
  '15. e conta como falha, sem liberar nada');
UPDATE public.users SET permissions = NULL WHERE id = 10202;
INSERT INTO public.role_permissions (tenant_id, role, permissions) VALUES
  (:A, 'gerente', '{"estoque": false}'), (:A, 'admin', '{"estoque": false}')
ON CONFLICT (tenant_id, role) DO UPDATE SET permissions = EXCLUDED.permissions;
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.liberar102('senha-do-gil') ->> 'recusa' = 'senha_incorreta',
  '15. nem com o Estoque tirado do cargo gerente neste estabelecimento');
SELECT teste.conferir(teste.liberar102('senha-da-ana') ->> 'recusa' = 'senha_incorreta',
  '15. nem a senha da admin, com o Estoque tirado do cargo admin');
RESET ROLE;
SELECT teste.conferir(teste.falhas102('c1020000-0000-0000-0000-00000000000a') = 3
                  AND teste.liberado_por102('c1020000-0000-0000-0000-00000000000a') IS NULL,
  '15. as três contaram como falha');
UPDATE public.users SET permissions = '{"estoque": true}' WHERE id = 10202;
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.liberar102('senha-do-gil') ->> 'autorizado_por' = 'Gil Gerente',
  '15. com o Estoque marcado no cadastro do Gil, por cima do cargo, a senha dele libera');
RESET ROLE;
SELECT teste.conferir(teste.falhas102('c1020000-0000-0000-0000-00000000000a') = 3,
  '15. e liberar não apagou as falhas de antes');
ROLLBACK;

-- 15. Com a permissão, a senha libera; o cargo de outro estabelecimento não
-- pesa; e com a mesma senha em duas contas vale a primeira que tem a permissão.
BEGIN;
SELECT teste.funcionarios102();
SELECT teste.saldos102();
INSERT INTO public.role_permissions (tenant_id, role, permissions) VALUES (:B, 'gerente', '{"estoque": false}')
ON CONFLICT (tenant_id, role) DO UPDATE SET permissions = EXCLUDED.permissions;
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.liberar102('senha-do-gil') ->> 'autorizado_por' = 'Gil Gerente',
  '15. a senha do gerente com a permissão (o padrão do cargo) libera, e o cargo sem o Estoque na loja B não pesa na loja A');
RESET ROLE;
UPDATE public.users SET permissions = '{"estoque": false}' WHERE id = 10202;
UPDATE auth.users SET encrypted_password = extensions.crypt('senha-do-gil', extensions.gen_salt('bf'))
 WHERE id = 'c1020000-0000-0000-0000-00000000000e';
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.liberar102('senha-do-gil') ->> 'autorizado_por' = 'Ana Admin',
  '15. com a senha do Gil igual à da Ana, vale a Ana: o Gil, sem a permissão, não conta, mesmo cadastrado antes');
RESET ROLE;
SELECT teste.conferir(teste.falhas102('c1020000-0000-0000-0000-00000000000a') = 0, '15. nenhuma falha contada');
ROLLBACK;

-- 15. A senha de gerência sem a permissão gasta o mesmo limite: depois de
-- cinco, nem a senha de quem tem a permissão libera.
BEGIN;
SELECT teste.funcionarios102();
SELECT teste.saldos102();
UPDATE public.users SET permissions = '{"estoque": false}' WHERE id = 10202;
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) = 5 FROM generate_series(1, 5) AS g(n) WHERE teste.liberar102('senha-do-gil') ->> 'recusa' = 'senha_incorreta'),
  '15. cinco vezes a senha certa do Gil sem a permissão, cinco recusas iguais à da senha errada');
SELECT teste.conferir(teste.liberar102('senha-da-ana') ->> 'erro' = 'P0001 Muitas tentativas de senha. Aguarde um minuto e tente novamente.',
  '15. na sexta, nem a senha da Ana libera');
RESET ROLE;
SELECT teste.conferir(teste.falhas102('c1020000-0000-0000-0000-00000000000a') = 5
                  AND teste.liberado_por102('c1020000-0000-0000-0000-00000000000a') IS NULL,
  '15. as cinco contaram no limite, e a caixa continua sem liberação');
ROLLBACK;

-- 16. Revisão de segurança da rodada (B-01). O numeric do Postgres aceita NaN
-- e infinito, e em numeric o NaN é maior que qualquer número: a CHECK
-- quantidade >= 0 deixava os dois passarem. A baixar_estoque (aberta ao caixa
-- até o TD037) não confere a quantidade, e GREATEST(0, saldo - 'NaN') gravava
-- NaN no saldo, GREATEST(0, saldo - '-Infinity') gravava infinito; o mínimo
-- gravado direto aceitava NaN; e a entrada da ajustar_estoque somava sobre o
-- saldo NaN e devolvia ajustado, com NaN na trilha. As CHECKs da 20270211
-- recusam NaN e infinito no saldo e no mínimo, nas duas tabelas de saldo.
CREATE OR REPLACE FUNCTION teste.recusa_da_check102(p_recusa text, p_check text) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_recusa LIKE '23514 %' || p_check || '%';
$$;
GRANT EXECUTE ON FUNCTION teste.recusa_da_check102(text, text) TO anon, authenticated;
-- A recusa da quantidade da baixa (20270216), que vem antes da CHECK.
CREATE OR REPLACE FUNCTION teste.recusa_da_baixa102(p_recusa text) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_recusa = '22023 A quantidade da baixa do estoque precisa ser um número igual ou maior que zero.';
$$;
GRANT EXECUTE ON FUNCTION teste.recusa_da_baixa102(text) TO anon, authenticated;
BEGIN;
SELECT teste.funcionarios102();
SELECT teste.saldos102();
INSERT INTO public.estoque_subprodutos (subproduto_id, tenant_id, quantidade, minimo)
VALUES ('5a000000-0000-0000-0000-000000000001', :A, 6, 2);
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-000000000011'); SET LOCAL ROLE authenticated;
-- Desde a 20270216 (ajuste da revisão da rodada 214) a própria baixa recusa a
-- quantidade NaN, infinita, negativa ou vazia, antes de chegar à CHECK. A CHECK
-- do saldo do produto continua provada aqui pela entrada com infinito, as do
-- mínimo pelo mínimo gravado direto, e a do saldo do subproduto pelo saldo
-- gravado direto pelo dono do banco, mais abaixo.
SELECT teste.conferir(teste.recusa_da_baixa102(teste.recusa102($$SELECT * FROM public.baixar_estoque(101, 'NaN', 'b1020000-0000-0000-0000-000000000016')$$)),
  '16. a baixa com NaN é recusada (o defeito: o saldo virava NaN)');
SELECT teste.conferir(teste.recusa_da_baixa102(teste.recusa102($$SELECT * FROM public.baixar_estoque(101, '-Infinity')$$)),
  '16. a baixa com menos infinito é recusada (o defeito: o saldo virava infinito)');
-- A entrada sem senha é do gerente desde a 20270512 (TD037).
RESET ROLE;
SELECT teste.como_funcionario102('gerente', :A, 'c1020000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_da_check102(teste.recusa102($$SELECT * FROM public.entrada_estoque(101, 'Infinity')$$), 'estoque_quantidade_finita'),
  '16. a entrada sem senha com infinito também (a entrada_estoque recusa NaN, não infinito)');
RESET ROLE;
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-000000000011'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_da_check102(teste.recusa102($$UPDATE public.estoque SET minimo = 'NaN' WHERE produto_id = 101$$), 'estoque_minimo_finito'),
  '16. o mínimo NaN gravado direto é recusado');
SELECT teste.conferir(teste.recusa_da_check102(teste.recusa102($$UPDATE public.estoque SET minimo = 'Infinity' WHERE produto_id = 101$$), 'estoque_minimo_finito'),
  '16. nem o mínimo infinito');
SELECT teste.conferir(teste.recusa_da_baixa102(teste.recusa102($$SELECT * FROM public.baixar_estoque_subproduto('5a000000-0000-0000-0000-000000000001', 'NaN')$$)),
  '16. a baixa do subproduto com NaN é recusada');
SELECT teste.conferir(teste.recusa_da_baixa102(teste.recusa102($$SELECT * FROM public.baixar_estoque_subproduto('5a000000-0000-0000-0000-000000000001', '-Infinity')$$)),
  '16. nem com menos infinito');
SELECT teste.conferir(teste.recusa_da_check102(teste.recusa102($$UPDATE public.estoque_subprodutos SET minimo = 'NaN' WHERE subproduto_id = '5a000000-0000-0000-0000-000000000001'$$),
                                               'estoque_subprodutos_minimo_finito'),
  '16. nem o mínimo NaN do subproduto gravado direto');
RESET ROLE;
-- Ajuste da revisão do ajuste da rodada 214 (ponto 4): a CHECK do saldo do
-- subproduto só era provada pela baixa com NaN e menos infinito, que agora a
-- própria baixa recusa antes. O dono do banco passa pelo gatilho do saldo e
-- para na CHECK. O que ela pega sozinha é o NaN (em numeric, NaN >= 0) e o
-- infinito, que era o que a baixa com menos infinito gravava (GREATEST(0, 6 -
-- '-Infinity')). O menos infinito para antes, na CHECK de antes (>= 0): o
-- Postgres confere as CHECKs em ordem de nome, e quantidade_check vem antes
-- de quantidade_finita.
SELECT teste.conferir(teste.recusa_da_check102(teste.recusa102($$UPDATE public.estoque_subprodutos SET quantidade = 'NaN' WHERE subproduto_id = '5a000000-0000-0000-0000-000000000001'$$),
                                               'estoque_subprodutos_quantidade_finita'),
  '16. o saldo NaN do subproduto, gravado direto pelo dono do banco, é recusado pela CHECK');
SELECT teste.conferir(teste.recusa_da_check102(teste.recusa102($$UPDATE public.estoque_subprodutos SET quantidade = 'Infinity' WHERE subproduto_id = '5a000000-0000-0000-0000-000000000001'$$),
                                               'estoque_subprodutos_quantidade_finita'),
  '16. nem o infinito (o que a baixa com menos infinito gravava)');
SELECT teste.conferir(teste.recusa_da_check102(teste.recusa102($$UPDATE public.estoque_subprodutos SET quantidade = '-Infinity' WHERE subproduto_id = '5a000000-0000-0000-0000-000000000001'$$),
                                               'estoque_subprodutos_quantidade_check'),
  '16. e o menos infinito para antes, na CHECK de antes (quantidade >= 0)');
SELECT teste.conferir(teste.saldo102(101) = 8 AND (SELECT minimo FROM public.estoque WHERE produto_id = 101) = 5
                  AND (SELECT quantidade = 6 AND minimo = 2 FROM public.estoque_subprodutos WHERE subproduto_id = '5a000000-0000-0000-0000-000000000001'),
  '16. o saldo e o mínimo ficaram como estavam, no produto e no subproduto');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.estoque_baixas_aplicadas WHERE op_id = 'b1020000-0000-0000-0000-000000000016'),
  '16. a baixa recusada não ficou marcada como aplicada (o reenvio com a mesma chave não seria ignorado)');
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.liberar102('senha-do-gil');
SELECT teste.conferir(teste.ajustou102(teste.ajustar102(101, 'entrada', 2), 10),
  '16. a entrada da ajustar_estoque soma sobre um saldo de número (o defeito: somava sobre NaN e devolvia ajustado)');
RESET ROLE;
SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-000000000011'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT quantidade = 7 FROM public.baixar_estoque(101, 3, 'b1020000-0000-0000-0000-000000000017')),
  '16. a venda normal continua baixando');
SELECT teste.conferir((SELECT quantidade = 5 FROM public.baixar_estoque_subproduto('5a000000-0000-0000-0000-000000000001', 1)),
  '16. e a do subproduto também');
SELECT teste.conferir(teste.linhas102($$UPDATE public.estoque SET minimo = 2.5 WHERE produto_id = 101$$) = 1,
  '16. e o mínimo de número continua gravando');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 4 AND bool_and(c.convalidated AND c.contype = 'c')
                         FROM pg_constraint c
                        WHERE c.conname IN ('estoque_quantidade_finita', 'estoque_minimo_finito',
                                            'estoque_subprodutos_quantidade_finita', 'estoque_subprodutos_minimo_finito')
                          AND c.conrelid IN ('public.estoque'::regclass, 'public.estoque_subprodutos'::regclass)),
  '16. as quatro CHECKs existem e estão validadas (as linhas de antes também foram conferidas)');
ROLLBACK;
