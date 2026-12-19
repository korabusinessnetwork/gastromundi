-- Cenários da 20270216 (TD048 item 1 e a mensalidade na baixa, rodada 214).
--
-- 1. O saldo de subproduto (public.estoque_subprodutos) era gravado direto pelo
-- caixa, pelo gerente e pela admin, sem senha nenhuma, pelas regras de
-- 20260748. Agora ele só muda pelas funções do banco, como o saldo de produto
-- desde a rodada 209: o gatilho estoque_subprodutos_saldo_so_pela_funcao recusa
-- ao usuário comum mudar o saldo direto, a ajustar_estoque_subproduto grava com
-- a mesma liberação da senha (liberar_estoque) e deixa a trilha em
-- estoque_ajustes, e o cadastro de subproduto (salvar_subproduto) só mexe no
-- saldo por ela, quando a quantidade muda.
--
-- 2. A baixa da venda (baixar_estoque e baixar_estoque_subproduto) e a entrada
-- da devolução (entrada_estoque) rodam como dono, e as regras RESTRICTIVE da
-- mensalidade não valem para elas: gravavam com o estabelecimento bloqueado.
-- Agora recusam com a frase e o código que o app reconhece.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set CHEDDAR_A '''5a107000-0000-0000-0000-000000000001'''
\set BACON_A '''5a107000-0000-0000-0000-000000000002'''
\set CHEDDAR_B '''5b107000-0000-0000-0000-000000000001'''

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como_funcionario107(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa107(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- Executa como quem chama e devolve quantas linhas o comando pegou.
CREATE OR REPLACE FUNCTION teste.linhas107(p_sql text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  v_linhas integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  RETURN v_linhas;
END $$;
-- A recusa veio do gatilho do saldo, pela mensagem: o 42501 sozinho é também o da RLS.
CREATE OR REPLACE FUNCTION teste.recusa_do_gatilho107(p_recusa text) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_recusa LIKE '42501 Este aparelho está com uma versão antiga do sistema. Recarregue a página e tente de novo.%';
$$;
CREATE OR REPLACE FUNCTION teste.mensalidade107(p_recusa text) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_recusa = '42501 O estabelecimento está bloqueado pela mensalidade.';
$$;
-- As funções como quem está logado: o json, ou {"erro": "SQLSTATE mensagem"}.
CREATE OR REPLACE FUNCTION teste.liberar107(p_senha text) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.liberar_estoque(p_senha)::jsonb;
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
CREATE OR REPLACE FUNCTION teste.ajustar_sub107(p_sub uuid, p_modo text, p_qtd numeric, p_op uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.ajustar_estoque_subproduto(p_sub, p_modo, p_qtd, p_op)::jsonb;
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
CREATE OR REPLACE FUNCTION teste.ajustar107(p_produto bigint, p_modo text, p_qtd numeric) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.ajustar_estoque(p_produto, p_modo, p_qtd, NULL)::jsonb;
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
-- O cadastro do subproduto como a tela manda: o id gravado, ou {"erro": ...}.
CREATE OR REPLACE FUNCTION teste.salvar107(p_id uuid, p_nome text, p_controla boolean, p_qtd numeric, p_minimo numeric) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RETURN jsonb_build_object('id', public.salvar_subproduto(p_id, p_nome, 'Adicionais', 3, 'Unidade', p_controla, true, p_qtd, p_minimo));
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
CREATE OR REPLACE FUNCTION teste.bloquear107() RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM public.bloquear_estoque();
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
CREATE OR REPLACE FUNCTION teste.ajustou107(p_resposta jsonb, p_saldo numeric) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_resposta ->> 'ajustado' = 'true' AND (p_resposta ->> 'quantidade')::numeric = p_saldo;
$$;
CREATE OR REPLACE FUNCTION teste.vencida107(p_resposta jsonb) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_resposta ->> 'erro' = 'GME01 A liberação do estoque venceu. Digite a senha de um gerente ou admin de novo.';
$$;
GRANT EXECUTE ON FUNCTION teste.como_funcionario107(text, uuid, uuid), teste.recusa107(text), teste.linhas107(text),
  teste.recusa_do_gatilho107(text), teste.mensalidade107(text), teste.liberar107(text),
  teste.ajustar_sub107(uuid, text, numeric, uuid), teste.ajustar107(bigint, text, numeric),
  teste.salvar107(uuid, text, boolean, numeric, numeric), teste.bloquear107(),
  teste.ajustou107(jsonb, numeric), teste.vencida107(jsonb)
  TO anon, authenticated;

-- Funcionários. Loja A: Carla (caixa com a permissão Estoque), Caio (caixa sem
-- a permissão, o que vende), Gil (gerente, 'senha-do-gil-107'), Ana (admin) e
-- Gabi (garçom). Loja B: Beto (gerente, 'senha-do-beto-107') e Bia (caixa com
-- a permissão).
CREATE OR REPLACE FUNCTION teste.funcionarios107() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email, encrypted_password) VALUES
    ('c1070000-0000-0000-0000-00000000000a', 'carla107@loja.test', extensions.crypt('senha-da-carla-107', extensions.gen_salt('bf'))),
    ('c1070000-0000-0000-0000-00000000000b', 'caio107@loja.test', extensions.crypt('senha-do-caio-107', extensions.gen_salt('bf'))),
    ('c1070000-0000-0000-0000-00000000000c', 'gil107@loja.test', extensions.crypt('senha-do-gil-107', extensions.gen_salt('bf'))),
    ('c1070000-0000-0000-0000-00000000000d', 'ana107@loja.test', extensions.crypt('senha-da-ana-107', extensions.gen_salt('bf'))),
    ('c1070000-0000-0000-0000-00000000000e', 'gabi107@loja.test', extensions.crypt('senha-da-gabi-107', extensions.gen_salt('bf'))),
    ('c1070000-0000-0000-0000-00000000000f', 'beto107@loja.test', extensions.crypt('senha-do-beto-107', extensions.gen_salt('bf'))),
    ('c1070000-0000-0000-0000-000000000010', 'bia107@loja.test', extensions.crypt('senha-da-bia-107', extensions.gen_salt('bf')));
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id, permissions) VALUES
    (10701, 'Carla do Caixa 107', 'carla107', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1070000-0000-0000-0000-00000000000a', '{"estoque": true}'),
    (10702, 'Caio do Caixa 107', 'caio107', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1070000-0000-0000-0000-00000000000b', NULL),
    (10703, 'Gil Gerente 107', 'gil107', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1070000-0000-0000-0000-00000000000c', NULL),
    (10704, 'Ana Admin 107', 'ana107', 'admin', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1070000-0000-0000-0000-00000000000d', NULL),
    (10705, 'Gabi Garçom 107', 'gabi107', 'garcom', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1070000-0000-0000-0000-00000000000e', '{"estoque": true}'),
    (10706, 'Beto Gerente B 107', 'beto107', 'gerente', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1070000-0000-0000-0000-00000000000f', NULL),
    (10707, 'Bia do Caixa B 107', 'bia107', 'caixa', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1070000-0000-0000-0000-000000000010', '{"estoque": true}');
$$;

-- Os subprodutos e os saldos de partida de cada bloco, gravados como dono do
-- banco: Cheddar A com 6 (mínimo 2), Bacon A sem linha, Cheddar B com 9;
-- Hambúrguer A com 8, Refrigerante A sem linha e Hambúrguer B com 30.
CREATE OR REPLACE FUNCTION teste.saldos107() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.subprodutos (id, nome, controla_estoque, tenant_id) VALUES
    ('5a107000-0000-0000-0000-000000000001', 'Cheddar A107', true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('5a107000-0000-0000-0000-000000000002', 'Bacon A107', true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('5b107000-0000-0000-0000-000000000001', 'Cheddar B107', true, 'bbbbbbbb-0000-0000-0000-000000000002');
  INSERT INTO public.estoque_subprodutos (subproduto_id, tenant_id, quantidade, minimo) VALUES
    ('5a107000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 6, 2),
    ('5b107000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 9, 2);
  DELETE FROM public.estoque WHERE produto_id IN (101, 102, 201);
  INSERT INTO public.estoque (produto_id, tenant_id, quantidade, minimo) VALUES
    (101, 'aaaaaaaa-0000-0000-0000-000000000001', 8, 5),
    (201, 'bbbbbbbb-0000-0000-0000-000000000002', 30, 5);
$$;
-- Lidos como dono do banco: NULL quando não tem linha.
CREATE OR REPLACE FUNCTION teste.saldo_sub107(p_sub uuid) RETURNS numeric LANGUAGE sql AS $$
  SELECT quantidade FROM public.estoque_subprodutos WHERE subproduto_id = p_sub;
$$;
CREATE OR REPLACE FUNCTION teste.saldo107(p_produto bigint) RETURNS numeric LANGUAGE sql AS $$
  SELECT quantidade FROM public.estoque WHERE produto_id = p_produto;
$$;
CREATE OR REPLACE FUNCTION teste.trilha_sub107(p_sub uuid) RETURNS bigint LANGUAGE plpgsql AS $$
BEGIN
  RETURN (SELECT count(*) FROM public.estoque_ajustes WHERE subproduto_id = p_sub);
END $$;
-- A mensalidade de um estabelecimento: bloqueada (cancelada) ou em dia.
CREATE OR REPLACE FUNCTION teste.mensalidade_bloqueada107(p_tenant uuid, p_bloqueada boolean) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
  VALUES (p_tenant, CASE WHEN p_bloqueada THEN 'cancelado' ELSE 'ativo' END, current_date + 30, 3)
  ON CONFLICT (tenant_id) DO UPDATE SET status = EXCLUDED.status, data_vencimento = EXCLUDED.data_vencimento;
$$;

-- 1. O defeito: caixa, gerente e admin gravavam o saldo do subproduto direto na
-- tabela, sem senha nenhuma. Agora o gatilho recusa ao usuário comum mudar o
-- saldo pelo caminho direto. O Caio é caixa SEM a permissão Estoque.
BEGIN;
SELECT teste.funcionarios107();
SELECT teste.saldos107();
SELECT teste.como_funcionario107('caixa', :A, 'c1070000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_do_gatilho107(teste.recusa107($$INSERT INTO public.estoque_subprodutos (subproduto_id, quantidade, updated_at) VALUES ('5a107000-0000-0000-0000-000000000001', 500, now())
                                                       ON CONFLICT (subproduto_id) DO UPDATE SET quantidade = EXCLUDED.quantidade, updated_at = EXCLUDED.updated_at$$)),
  '1. a caixa, direto na tabela, não grava o saldo do subproduto sem senha (o defeito)');
SELECT teste.conferir(teste.recusa_do_gatilho107(teste.recusa107($$UPDATE public.estoque_subprodutos SET quantidade = 999 WHERE subproduto_id = '5a107000-0000-0000-0000-000000000001'$$)),
  '1. nem pelo UPDATE da coluna do saldo');
SELECT teste.conferir(teste.recusa_do_gatilho107(teste.recusa107($$INSERT INTO public.estoque_subprodutos (subproduto_id, quantidade) VALUES ('5a107000-0000-0000-0000-000000000002', 40)$$)),
  '1. nem criando a linha já com saldo');
SELECT teste.conferir(teste.recusa_do_gatilho107(teste.recusa107($$INSERT INTO public.estoque_subprodutos (subproduto_id, quantidade, updated_at) VALUES ('5a107000-0000-0000-0000-000000000001', 0, now())
                                                       ON CONFLICT (subproduto_id) DO UPDATE SET quantidade = EXCLUDED.quantidade$$)),
  '1. nem zerando o saldo pelo upsert');
SELECT teste.conferir(teste.recusa_do_gatilho107(teste.recusa107($$UPDATE public.estoque_subprodutos SET subproduto_id = '5a107000-0000-0000-0000-000000000002' WHERE subproduto_id = '5a107000-0000-0000-0000-000000000001'$$)),
  '1. nem trocando o subproduto da linha (o saldo do Cheddar iria para o Bacon)');
RESET ROLE;
SELECT teste.como_funcionario107('gerente', :A, 'c1070000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_do_gatilho107(teste.recusa107($$UPDATE public.estoque_subprodutos SET quantidade = 999 WHERE subproduto_id = '5a107000-0000-0000-0000-000000000001'$$)),
  '1. nem o gerente grava o saldo do subproduto direto na tabela');
SELECT teste.conferir(teste.recusa_do_gatilho107(teste.recusa107($$DELETE FROM public.estoque_subprodutos WHERE subproduto_id = '5a107000-0000-0000-0000-000000000001'$$)),
  '1. nem apaga a linha que tem saldo (seria zerar sem trilha)');
RESET ROLE;
SELECT teste.como_funcionario107('admin', :A, 'c1070000-0000-0000-0000-00000000000d'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_do_gatilho107(teste.recusa107($$UPDATE public.estoque_subprodutos SET quantidade = 999 WHERE subproduto_id = '5a107000-0000-0000-0000-000000000001'$$)),
  '1. nem a admin');
RESET ROLE;
SELECT teste.conferir(teste.saldo_sub107(:CHEDDAR_A) = 6 AND teste.saldo_sub107(:BACON_A) IS NULL,
  '1. nenhuma tentativa direta mudou o saldo do subproduto');
ROLLBACK;

-- 2. O mínimo continua livre e a linha nasce com saldo zero; a linha zerada
-- pode ser apagada e excluir o subproduto apaga o saldo junto (a cascata).
BEGIN;
SELECT teste.funcionarios107();
SELECT teste.saldos107();
SELECT teste.como_funcionario107('caixa', :A, 'c1070000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas107($$INSERT INTO public.estoque_subprodutos (subproduto_id, minimo, updated_at) VALUES ('5a107000-0000-0000-0000-000000000001', 3, now())
                                        ON CONFLICT (subproduto_id) DO UPDATE SET subproduto_id = EXCLUDED.subproduto_id, minimo = EXCLUDED.minimo$$) = 1,
  '2. o mínimo continua gravando pelo upsert, sem senha');
SELECT teste.conferir(teste.linhas107($$UPDATE public.estoque_subprodutos SET minimo = 4 WHERE subproduto_id = '5a107000-0000-0000-0000-000000000001'$$) = 1,
  '2. e pelo UPDATE só do mínimo');
RESET ROLE;
SELECT teste.como_funcionario107('gerente', :A, 'c1070000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas107($$INSERT INTO public.estoque_subprodutos (subproduto_id) VALUES ('5a107000-0000-0000-0000-000000000002')$$) = 1,
  '2. a linha nasce com saldo zero');
SELECT teste.conferir(teste.linhas107($$DELETE FROM public.estoque_subprodutos WHERE subproduto_id = '5a107000-0000-0000-0000-000000000002'$$) = 1,
  '2. a linha zerada pode ser apagada, não muda saldo nenhum');
SELECT teste.conferir(teste.linhas107($$DELETE FROM public.subprodutos WHERE id = '5a107000-0000-0000-0000-000000000001'$$) = 1,
  '2. excluir o subproduto com saldo continua (a cascata roda como dono da tabela)');
RESET ROLE;
SELECT teste.conferir(teste.saldo_sub107(:CHEDDAR_A) IS NULL, '2. e o saldo dele saiu junto');
ROLLBACK;

-- 3. Com a liberação da senha (a mesma do saldo de produto), o subproduto
-- ganha o ajuste e a entrada, com a trilha.
BEGIN;
SELECT teste.funcionarios107();
SELECT teste.saldos107();
SELECT teste.como_funcionario107('caixa', :A, 'c1070000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.liberar107('senha-do-gil-107') ->> 'autorizado_por' = 'Gil Gerente 107', '3. a Carla libera com a senha do Gil');
SELECT teste.conferir(teste.ajustou107(teste.ajustar_sub107(:CHEDDAR_A, 'saldo', 15, 'a1070000-0000-0000-0000-000000000001'), 15),
  '3. o ajuste grava o saldo absoluto do subproduto');
SELECT teste.conferir(teste.ajustou107(teste.ajustar_sub107(:CHEDDAR_A, 'entrada', 5), 20), '3. a entrada soma no saldo do banco');
SELECT teste.conferir((SELECT r ->> 'repetido' = 'true' AND (r ->> 'quantidade')::numeric = 20
                         FROM teste.ajustar_sub107(:CHEDDAR_A, 'saldo', 15, 'a1070000-0000-0000-0000-000000000001') AS r),
  '3. a mesma chave reenviada não grava de novo');
SELECT teste.conferir(teste.ajustou107(teste.ajustar_sub107(:BACON_A, 'saldo', 3), 3), '3. o subproduto sem linha passa a ter saldo');
SELECT teste.conferir(teste.ajustou107(teste.ajustar107(101, 'entrada', 2), 10), '3. a mesma liberação vale para o produto');
SELECT teste.conferir(teste.linhas107($$SELECT 1 FROM public.estoque_ajustes$$) = 0, '3. a caixa não lê a trilha');
RESET ROLE;
SELECT teste.conferir(teste.saldo_sub107(:CHEDDAR_A) = 20 AND teste.saldo_sub107(:BACON_A) = 3, '3. o saldo gravado é o das funções');
SELECT teste.conferir((SELECT count(*) = 2
                              AND bool_and(produto_id IS NULL AND produto_nome = 'Cheddar A107' AND ajustado_por = 'carla107'
                                           AND autorizado_por = 'Gil Gerente 107')
                              AND bool_or(modo = 'saldo' AND quantidade = 15 AND saldo_antes = 6 AND saldo_depois = 15
                                          AND op_id = 'a1070000-0000-0000-0000-000000000001')
                              AND bool_or(modo = 'entrada' AND quantidade = 5 AND saldo_antes = 15 AND saldo_depois = 20)
                         FROM public.estoque_ajustes WHERE subproduto_id = :CHEDDAR_A),
  '3. cada gravação deixa a trilha com o subproduto, o nome, o modo, o quanto, o antes e o depois, quem ajustou e quem liberou');
SELECT teste.conferir((SELECT count(*) = 1 FROM public.estoque_ajustes WHERE produto_id = 101 AND subproduto_id IS NULL),
  '3. a trilha do produto continua com o produto');
-- O prazo: a gravação renova os 15 minutos.
UPDATE public.estoque_liberacoes SET liberado_ate = now() + interval '1 minute' WHERE auth_id = 'c1070000-0000-0000-0000-00000000000a';
SELECT teste.como_funcionario107('caixa', :A, 'c1070000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.ajustar_sub107(:CHEDDAR_A, 'saldo', 18);
RESET ROLE;
SELECT teste.conferir((SELECT liberado_ate > now() + interval '14 minutes' FROM public.estoque_liberacoes WHERE auth_id = 'c1070000-0000-0000-0000-00000000000a'),
  '3. cada gravação renova o prazo da liberação');
ROLLBACK;

-- 4. Sem a liberação, com a de outro login, vencida ou bloqueada, nada grava.
BEGIN;
SELECT teste.funcionarios107();
SELECT teste.saldos107();
SELECT teste.como_funcionario107('gerente', :A, 'c1070000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.liberar107('senha-do-gil-107');
RESET ROLE;
SELECT teste.como_funcionario107('caixa', :A, 'c1070000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.vencida107(teste.ajustar_sub107(:CHEDDAR_A, 'saldo', 1)),
  '4. sem liberação (a do Gil é do login dele), o ajuste do subproduto cai em GME01');
SELECT teste.liberar107('senha-do-gil-107');
RESET ROLE;
UPDATE public.estoque_liberacoes SET liberado_ate = now() - interval '1 second' WHERE auth_id = 'c1070000-0000-0000-0000-00000000000a';
SELECT teste.como_funcionario107('caixa', :A, 'c1070000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.vencida107(teste.ajustar_sub107(:CHEDDAR_A, 'entrada', 1)), '4. com a liberação vencida, também');
SELECT teste.liberar107('senha-do-gil-107');
SELECT teste.conferir(teste.bloquear107() IS NULL AND teste.vencida107(teste.ajustar_sub107(:CHEDDAR_A, 'saldo', 1)),
  '4. bloquear apaga a liberação e o ajuste seguinte cai em GME01');
RESET ROLE;
-- Quem deu a senha desligado depois de liberar: o ajuste seguinte cai em GME01.
SELECT teste.como_funcionario107('caixa', :A, 'c1070000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.liberar107('senha-do-gil-107');
RESET ROLE;
UPDATE public.users SET active = false WHERE id = 10703;
SELECT teste.como_funcionario107('caixa', :A, 'c1070000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.vencida107(teste.ajustar_sub107(:CHEDDAR_A, 'saldo', 1)), '4. com o Gil desligado depois de liberar, o ajuste cai em GME01');
RESET ROLE;
SELECT teste.conferir(teste.saldo_sub107(:CHEDDAR_A) = 6 AND teste.trilha_sub107(:CHEDDAR_A) = 0, '4. nada mudou e nada ficou na trilha');
ROLLBACK;

-- 5. Parâmetros que a tela não manda são recusados antes da liberação, com frase.
BEGIN;
SELECT teste.funcionarios107();
SELECT teste.saldos107();
SELECT teste.como_funcionario107('caixa', :A, 'c1070000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.ajustar_sub107(:CHEDDAR_A, 'baixa', 1) ->> 'erro' = '22023 Escolha se é uma entrada de mercadoria ou um ajuste do saldo.', '5. modo que a tela não tem');
SELECT teste.conferir(teste.ajustar_sub107(:CHEDDAR_A, 'saldo', NULL) ->> 'erro' = '22023 Digite a quantidade.', '5. quantidade vazia');
SELECT teste.conferir(teste.ajustar_sub107(:CHEDDAR_A, 'saldo', 'NaN') ->> 'erro' = '22023 Digite a quantidade.', '5. quantidade NaN');
SELECT teste.conferir(teste.ajustar_sub107(:CHEDDAR_A, 'entrada', 'Infinity') ->> 'erro' = '22023 Digite a quantidade.', '5. quantidade infinita');
SELECT teste.conferir(teste.ajustar_sub107(:CHEDDAR_A, 'saldo', 1000000001) ->> 'erro' = '22023 A quantidade passa de 1 bilhão, confira o número digitado.', '5. acima de 1 bilhão');
SELECT teste.conferir(teste.ajustar_sub107(:CHEDDAR_A, 'entrada', 0) ->> 'erro' = '22023 A entrada precisa ser maior que zero.', '5. entrada zero');
SELECT teste.conferir(teste.ajustar_sub107(:CHEDDAR_A, 'saldo', -1) ->> 'erro' = '22023 O saldo não pode ser negativo.', '5. saldo negativo');
SELECT teste.conferir(teste.ajustar_sub107(:CHEDDAR_B, 'saldo', 1) ->> 'erro' = '22023 Este subproduto não foi encontrado no estabelecimento. Atualize a tela e tente de novo.',
  '5. subproduto da loja B');
SELECT teste.conferir(teste.ajustar_sub107('5a107000-0000-0000-0000-0000000000ff', 'saldo', 1) ->> 'erro' LIKE '22023 Este subproduto não foi encontrado%', '5. subproduto que não existe');
SELECT teste.conferir(teste.ajustar107(101, 'saldo', 1) ->> 'erro' LIKE 'GME01%', '5. e quando os parâmetros estão certos, é a liberação que falta');
RESET ROLE;
ROLLBACK;

-- 6. Quem mexe no estoque do subproduto é quem mexe no do produto.
BEGIN;
SELECT teste.funcionarios107();
SELECT teste.saldos107();
SELECT teste.como_funcionario107('caixa', :A, 'c1070000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.ajustar_sub107(:CHEDDAR_A, 'saldo', 1) ->> 'erro'
                        = '42501 Seu usuário não tem a permissão Estoque. O dono pode liberar em Configurações, Usuários.',
  '6. o caixa sem a permissão Estoque não ajusta o subproduto');
RESET ROLE;
SELECT teste.como_funcionario107('garcom', :A, 'c1070000-0000-0000-0000-00000000000e'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.ajustar_sub107(:CHEDDAR_A, 'saldo', 1) ->> 'erro' = '42501 Seu usuário não pode mexer no estoque.', '6. nem o garçom');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.ajustar_sub107(:CHEDDAR_A, 'saldo', 1) ->> 'erro' LIKE '42501 permission denied for function ajustar_estoque_subproduto%', '6. nem quem não entrou');
RESET ROLE;
SELECT teste.conferir(teste.saldo_sub107(:CHEDDAR_A) = 6, '6. nada mudou');
ROLLBACK;

-- 7. Outro estabelecimento não interfere.
BEGIN;
SELECT teste.funcionarios107();
SELECT teste.saldos107();
SELECT teste.como_funcionario107('caixa', :A, 'c1070000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.liberar107('senha-do-gil-107');
SELECT teste.ajustar_sub107(:CHEDDAR_A, 'entrada', 2);
RESET ROLE;
SELECT teste.como_funcionario107('caixa', :B, 'c1070000-0000-0000-0000-000000000010'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.vencida107(teste.ajustar_sub107(:CHEDDAR_B, 'saldo', 1)), '7. a liberação da loja A não vale para a caixa da loja B');
SELECT teste.conferir(teste.liberar107('senha-do-beto-107') ->> 'autorizado_por' = 'Beto Gerente B 107', '7. a caixa da loja B libera com a senha do Beto');
SELECT teste.conferir(teste.ajustar_sub107(:CHEDDAR_A, 'saldo', 1) ->> 'erro' LIKE '22023 Este subproduto%', '7. e não mexe no subproduto da loja A');
SELECT teste.conferir(teste.ajustou107(teste.ajustar_sub107(:CHEDDAR_B, 'entrada', 4), 13), '7. no da loja B, sim');
RESET ROLE;
SELECT teste.como_funcionario107('gerente', :B, 'c1070000-0000-0000-0000-00000000000f'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(subproduto_id = '5b107000-0000-0000-0000-000000000001' AND ajustado_por = 'bia107')
                         FROM public.estoque_ajustes WHERE subproduto_id IS NOT NULL),
  '7. o gerente da loja B lê só a trilha de subproduto da loja B');
SELECT teste.conferir(teste.recusa107($$INSERT INTO public.estoque_ajustes (tenant_id, subproduto_id, produto_nome, modo, quantidade, saldo_antes, saldo_depois, ajustado_por, autorizado_por)
                                       VALUES ('bbbbbbbb-0000-0000-0000-000000000002', '5b107000-0000-0000-0000-000000000001', 'x', 'saldo', 1, 1, 1, 'x', 'x')$$) LIKE '42501%',
  '7. ninguém do app escreve na trilha');
RESET ROLE;
SELECT teste.conferir(teste.saldo_sub107(:CHEDDAR_A) = 8 AND teste.saldo_sub107(:CHEDDAR_B) = 13, '7. cada loja com o próprio saldo');
-- A trilha aponta para um item só: o produto ou o subproduto.
SELECT teste.conferir(teste.recusa107($$INSERT INTO public.estoque_ajustes (tenant_id, produto_id, subproduto_id, produto_nome, modo, quantidade, saldo_antes, saldo_depois, ajustado_por, autorizado_por)
                                       VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 101, '5a107000-0000-0000-0000-000000000001', 'x', 'saldo', 1, 1, 1, 'x', 'x')$$) LIKE '23514%estoque_ajustes_um_item%'
                  AND teste.recusa107($$INSERT INTO public.estoque_ajustes (tenant_id, produto_nome, modo, quantidade, saldo_antes, saldo_depois, ajustado_por, autorizado_por)
                                       VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'x', 'saldo', 1, 1, 1, 'x', 'x')$$) LIKE '23514%estoque_ajustes_um_item%',
  '7. a linha da trilha tem o produto ou o subproduto, nunca os dois nem nenhum');
ROLLBACK;

-- 8. O cadastro de subproduto (salvar_subproduto) só mexe no saldo pela
-- ajustar_estoque_subproduto, e só quando a quantidade muda. O Gil é gerente
-- e digita a própria senha (decisão da rodada 209).
BEGIN;
SELECT teste.funcionarios107();
SELECT teste.saldos107();
SELECT teste.como_funcionario107('gerente', :A, 'c1070000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT r ? 'id' FROM teste.salvar107(NULL, 'Molho A107', true, 0, 4) AS r),
  '8. criar com saldo zero não pede senha');
SELECT teste.conferir((SELECT quantidade = 0 AND minimo = 4 FROM public.estoque_subprodutos e JOIN public.subprodutos s ON s.id = e.subproduto_id WHERE s.nome = 'Molho A107'),
  '8. e a linha nasce com zero e o mínimo digitado');
SELECT teste.conferir((SELECT r ? 'id' FROM teste.salvar107(NULL, 'Picles A107', true, NULL, 2) AS r), '8. criar sem quantidade também não pede senha');
SELECT teste.conferir((SELECT quantidade = 0 FROM public.estoque_subprodutos e JOIN public.subprodutos s ON s.id = e.subproduto_id WHERE s.nome = 'Picles A107'),
  '8. e nasce com zero');
SELECT teste.conferir(teste.vencida107(teste.salvar107(NULL, 'Cebola A107', true, 12, 2)),
  '8. criar com saldo sem a liberação cai em GME01');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.subprodutos WHERE nome = 'Cebola A107'),
  '8. e não cria o subproduto pela metade (tudo ou nada)');
SELECT teste.conferir(teste.vencida107(teste.salvar107(:CHEDDAR_A, 'Cheddar cremoso A107', true, 50, 2)),
  '8. editar mudando a quantidade sem a liberação cai em GME01');
SELECT teste.conferir((SELECT nome = 'Cheddar A107' FROM public.subprodutos WHERE id = :CHEDDAR_A), '8. e o nome não mudou');
SELECT teste.conferir((SELECT r ? 'id' FROM teste.salvar107(:CHEDDAR_A, 'Cheddar cremoso A107', true, NULL, 3) AS r),
  '8. editar sem mexer na quantidade (a tela manda vazio) não pede senha');
SELECT teste.conferir((SELECT r ? 'id' FROM teste.salvar107(:CHEDDAR_A, 'Cheddar cremoso A107', true, 6, 3) AS r),
  '8. a aba antiga que manda a mesma quantidade de agora também não');
SELECT teste.conferir(teste.liberar107('senha-do-gil-107') ->> 'liberado' = 'true', '8. o Gil libera com a própria senha');
SELECT teste.conferir((SELECT r ? 'id' FROM teste.salvar107(NULL, 'Cebola A107', true, 12, 2) AS r),
  '8. liberado, cria com saldo');
SELECT teste.conferir((SELECT r ? 'id' FROM teste.salvar107(:CHEDDAR_A, 'Cheddar cremoso A107', true, 25, 3) AS r),
  '8. e edita mudando a quantidade');
RESET ROLE;
SELECT teste.conferir((SELECT quantidade = 12 FROM public.estoque_subprodutos e JOIN public.subprodutos s ON s.id = e.subproduto_id WHERE s.nome = 'Cebola A107')
                  AND teste.saldo_sub107(:CHEDDAR_A) = 25,
  '8. o saldo gravado é o digitado');
SELECT teste.conferir((SELECT count(*) = 2 AND bool_and(modo = 'saldo' AND ajustado_por = 'gil107' AND autorizado_por = 'Gil Gerente 107')
                              AND bool_or(produto_nome = 'Cebola A107' AND saldo_antes = 0 AND saldo_depois = 12)
                              AND bool_or(produto_nome = 'Cheddar cremoso A107' AND saldo_antes = 6 AND saldo_depois = 25)
                         FROM public.estoque_ajustes WHERE subproduto_id IS NOT NULL),
  '8. com a trilha de quem ajustou e quem liberou, só nas duas gravações que mudaram o saldo');
-- Uma venda baixa o saldo com a janela do cadastro aberta: salvar o nome não
-- volta o saldo de antes.
SELECT teste.como_funcionario107('caixa', :A, 'c1070000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT public.baixar_estoque_subproduto(:CHEDDAR_A, 5);
RESET ROLE;
SELECT teste.como_funcionario107('gerente', :A, 'c1070000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.salvar107(:CHEDDAR_A, 'Cheddar A107', true, NULL, 3);
SELECT teste.conferir((SELECT r ? 'id' FROM teste.salvar107(:CHEDDAR_A, 'Cheddar A107', false, NULL, NULL) AS r),
  '8. deixar de controlar o estoque continua sem senha');
RESET ROLE;
SELECT teste.conferir(teste.saldo_sub107(:CHEDDAR_A) = 20, '8. o saldo é o da venda, e deixar de controlar não o apaga');
SELECT teste.como_funcionario107('gerente', :A, 'c1070000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.salvar107(NULL, 'Infinito A107', true, 'Infinity', 1) ->> 'erro' = 'P0001 Quantidade em estoque inválida.'
                  AND teste.salvar107(NULL, 'Infinito A107', true, 1, 'Infinity') ->> 'erro' = 'P0001 Estoque mínimo inválido.'
                  AND teste.salvar107(NULL, 'Negativo A107', true, -1, 1) ->> 'erro' = 'P0001 Quantidade em estoque inválida.',
  '8. quantidade e mínimo infinitos ou negativos são recusados com a frase do cadastro');
RESET ROLE;
SELECT teste.como_funcionario107('caixa', :A, 'c1070000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.liberar107('senha-do-gil-107');
SELECT teste.conferir(teste.salvar107(:BACON_A, 'Bacon da caixa', true, 9, 1) ->> 'erro' LIKE 'P0002 %'
                  AND teste.salvar107(NULL, 'Bacon novo da caixa', true, 9, 1) ->> 'erro' LIKE '42501 %',
  '8. a caixa, mesmo liberada, continua sem alterar nem criar subproduto (as regras de subprodutos valem)');
RESET ROLE;
SELECT teste.conferir(teste.saldo_sub107(:BACON_A) IS NULL, '8. e o saldo do Bacon não nasceu');
ROLLBACK;

-- 9. A mensalidade. O defeito: baixar_estoque, baixar_estoque_subproduto e
-- entrada_estoque rodam como dono, as regras da mensalidade não valem para
-- elas, e a baixa gravava com o estabelecimento bloqueado.
BEGIN;
SELECT teste.funcionarios107();
SELECT teste.saldos107();
SELECT teste.mensalidade_bloqueada107(:A, true);
SELECT teste.como_funcionario107('caixa', :A, 'c1070000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mensalidade107(teste.recusa107($$SELECT * FROM public.baixar_estoque(101, 1, 'b1070000-0000-0000-0000-000000000001')$$)),
  '9. com a loja bloqueada pela mensalidade, a baixa do produto é recusada (o defeito)');
SELECT teste.conferir(teste.mensalidade107(teste.recusa107($$SELECT * FROM public.baixar_estoque_subproduto('5a107000-0000-0000-0000-000000000001', 1, 'b1070000-0000-0000-0000-000000000002')$$)),
  '9. a baixa do subproduto também');
SELECT teste.conferir(teste.mensalidade107(teste.recusa107($$SELECT * FROM public.entrada_estoque(101, 2, 'b1070000-0000-0000-0000-000000000003')$$)),
  '9. e a entrada da devolução também');
SELECT teste.conferir(teste.mensalidade107(teste.recusa107($$SELECT * FROM public.baixar_estoque(101, 1)$$)),
  '9. a baixa sem chave (a fila antiga) também');
RESET ROLE;
SELECT teste.conferir(teste.saldo107(101) = 8 AND teste.saldo_sub107(:CHEDDAR_A) = 6, '9. nenhum saldo mudou');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.estoque_baixas_aplicadas WHERE op_id IN ('b1070000-0000-0000-0000-000000000001',
                                    'b1070000-0000-0000-0000-000000000002', 'b1070000-0000-0000-0000-000000000003')),
  '9. e nenhuma chave ficou marcada como aplicada (a fila reenvia depois)');
-- A nota fiscal: notas_fiscais fica fora das regras da mensalidade, e a
-- entrada_estoque somava o saldo da loja bloqueada. Agora a importação inteira
-- é desfeita (tudo ou nada), sem a nota e sem o saldo.
SELECT teste.como_funcionario107('gerente', :A, 'c1070000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mensalidade107(teste.recusa107($$SELECT public.importar_nota_fiscal(
    '{"chave_acesso":"35261200000000000001550010000001071000001071","numero":"107","serie":"1","data_emissao":"2026-12-19","fornecedor_nome":"Atacado 107","valor_total":"30"}',
    '[{"product_id":"101","descricao_xml":"Pão 107","quantidade":"1","preco_unitario":"30","preco_total":"30","fator_conversao":"1","quantidade_estoque":"5"}]')$$)),
  '9. a nota fiscal da loja bloqueada também é recusada pela entrada');
RESET ROLE;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.notas_fiscais WHERE chave_acesso = '35261200000000000001550010000001071000001071') AND teste.saldo107(101) = 8,
  '9. e a nota não fica gravada sem o saldo');
-- A nota sem nenhum item vinculado a produto não chama a entrada_estoque, e
-- notas_fiscais fica fora das regras da mensalidade: ela continua gravando com
-- a loja bloqueada, sem mexer em saldo (ajuste da revisão: resíduo registrado,
-- junto do mínimo do subproduto).
SELECT teste.como_funcionario107('gerente', :A, 'c1070000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa107($$SELECT public.importar_nota_fiscal(
    '{"chave_acesso":"35261200000000000001550010000001081000001081","numero":"108","serie":"1","data_emissao":"2026-12-19","fornecedor_nome":"Atacado 107","valor_total":"12"}',
    '[{"product_id":"","descricao_xml":"Guardanapo 107","quantidade":"1","preco_unitario":"12","preco_total":"12","fator_conversao":"1","quantidade_estoque":"1"}]')$$) IS NULL,
  '9. a nota sem produto vinculado não passa pela entrada e continua gravando com a loja bloqueada (resíduo registrado)');
RESET ROLE;
SELECT teste.conferir(EXISTS (SELECT 1 FROM public.notas_fiscais WHERE chave_acesso = '35261200000000000001550010000001081000001081')
                      AND teste.saldo107(101) = 8,
  '9. e não mexe em saldo nenhum');
-- O produto sem linha não ganha linha com a loja bloqueada.
SELECT teste.como_funcionario107('caixa', :A, 'c1070000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mensalidade107(teste.recusa107($$SELECT * FROM public.baixar_estoque(102, 1)$$)), '9. nem a baixa de produto sem linha');
RESET ROLE;
SELECT teste.conferir(teste.saldo107(102) IS NULL, '9. a recusa vem antes de criar a linha do produto');
-- A outra loja, em dia, continua vendendo.
SELECT teste.como_funcionario107('caixa', :B, 'c1070000-0000-0000-0000-000000000010'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT quantidade = 29 FROM public.baixar_estoque(201, 1)), '9. a loja B, em dia, continua baixando');
SELECT teste.conferir((SELECT quantidade = 8 FROM public.baixar_estoque_subproduto('5b107000-0000-0000-0000-000000000001', 1)), '9. o subproduto da loja B também');
RESET ROLE;
-- Regularizada a mensalidade, a fila reenvia com as mesmas chaves e as baixas entram uma vez.
SELECT teste.mensalidade_bloqueada107(:A, false);
SELECT teste.como_funcionario107('caixa', :A, 'c1070000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT quantidade = 7 FROM public.baixar_estoque(101, 1, 'b1070000-0000-0000-0000-000000000001')),
  '9. regularizada, a baixa reenviada com a mesma chave entra');
SELECT teste.conferir((SELECT quantidade = 7 FROM public.baixar_estoque(101, 1, 'b1070000-0000-0000-0000-000000000001')),
  '9. uma vez só');
SELECT teste.conferir((SELECT quantidade = 5 FROM public.baixar_estoque_subproduto('5a107000-0000-0000-0000-000000000001', 1, 'b1070000-0000-0000-0000-000000000002')),
  '9. a do subproduto também');
SELECT teste.conferir((SELECT quantidade = 9 FROM public.entrada_estoque(101, 2, 'b1070000-0000-0000-0000-000000000003')),
  '9. e a entrada da devolução');
RESET ROLE;
ROLLBACK;

-- 9b. A baixa já aplicada antes do bloqueio também espera: reenviada com a
-- loja bloqueada é recusada, e depois devolve o saldo sem descontar de novo.
BEGIN;
SELECT teste.funcionarios107();
SELECT teste.saldos107();
SELECT teste.como_funcionario107('caixa', :A, 'c1070000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT public.baixar_estoque(101, 1, 'b1070000-0000-0000-0000-000000000009');
RESET ROLE;
SELECT teste.mensalidade_bloqueada107(:A, true);
SELECT teste.como_funcionario107('caixa', :A, 'c1070000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mensalidade107(teste.recusa107($$SELECT * FROM public.baixar_estoque(101, 1, 'b1070000-0000-0000-0000-000000000009')$$)),
  '9b. o reenvio de uma baixa já aplicada, com a loja bloqueada, também é recusado');
RESET ROLE;
SELECT teste.mensalidade_bloqueada107(:A, false);
SELECT teste.como_funcionario107('caixa', :A, 'c1070000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT quantidade = 7 FROM public.baixar_estoque(101, 1, 'b1070000-0000-0000-0000-000000000009')),
  '9b. regularizada, devolve o saldo sem descontar de novo');
RESET ROLE;
ROLLBACK;

-- 10. A mensalidade no ajuste do subproduto, mesmo com a liberação de antes.
BEGIN;
SELECT teste.funcionarios107();
SELECT teste.saldos107();
SELECT teste.como_funcionario107('caixa', :A, 'c1070000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.liberar107('senha-do-gil-107');
RESET ROLE;
SELECT teste.mensalidade_bloqueada107(:A, true);
SELECT teste.como_funcionario107('caixa', :A, 'c1070000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.ajustar_sub107(:CHEDDAR_A, 'saldo', 1) ->> 'erro' = '42501 O estabelecimento está bloqueado pela mensalidade.',
  '10. loja bloqueada não ajusta o subproduto, mesmo com a liberação de antes');
RESET ROLE;
SELECT teste.conferir(teste.saldo_sub107(:CHEDDAR_A) = 6, '10. nada mudou');
ROLLBACK;

-- 11. O que continua: a venda baixa o subproduto pelo caixa sem a permissão
-- Estoque, o servidor grava direto, e a venda do delivery continua conferindo
-- a mensalidade antes de devolver a lista do estoque (a registrar_venda_delivery
-- não foi tocada).
BEGIN;
SELECT teste.funcionarios107();
SELECT teste.saldos107();
SELECT teste.como_funcionario107('caixa', :A, 'c1070000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT quantidade = 4 FROM public.baixar_estoque_subproduto('5a107000-0000-0000-0000-000000000001', 2, 'b1070000-0000-0000-0000-000000000011')),
  '11. a venda baixa o subproduto, pelo caixa sem a permissão Estoque e sem liberação');
SELECT teste.conferir((SELECT count(*) = 0 FROM public.baixar_estoque_subproduto('5a107000-0000-0000-0000-000000000002', 1)),
  '11. o subproduto sem linha continua sem linha na baixa (o app acusa)');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "service_role"}', true);
SET LOCAL ROLE service_role;
UPDATE public.estoque_subprodutos SET quantidade = 40 WHERE subproduto_id = '5a107000-0000-0000-0000-000000000001';
RESET ROLE;
SELECT teste.conferir(teste.saldo_sub107(:CHEDDAR_A) = 40, '11. o servidor continua gravando o saldo direto');
SELECT teste.conferir((SELECT position('public.assinatura_ativa(v_tenant) IS NOT TRUE' in prosrc) > 0
                         FROM pg_proc WHERE proname = 'registrar_venda_delivery' AND pronamespace = 'public'::regnamespace),
  '11. a venda do delivery continua conferindo a mensalidade antes de devolver a lista do estoque');
ROLLBACK;

-- 12. Ajuste da revisão (decisão do integrador): a baixa recusa a quantidade
-- que a venda nunca manda. O defeito: as duas baixas rodam como dono, abertas
-- ao caixa sem a permissão Estoque, e não conferiam a quantidade. Pela API, a
-- caixa chamava baixar_estoque_subproduto('Cheddar A107', -494, NULL) e o saldo
-- ia de 6 para 500, sem trilha; com a quantidade vazia, GREATEST(0, NULL)
-- zerava o saldo. A baixa do produto tinha o mesmo buraco desde a rodada 209.
-- Agora a quantidade vazia, NaN, infinita ou negativa é recusada com 22023 e
-- frase, logo depois da mensalidade, e a baixa zero não muda nada.
CREATE OR REPLACE FUNCTION teste.quantidade_recusada107(p_recusa text) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_recusa = '22023 A quantidade da baixa do estoque precisa ser um número igual ou maior que zero.';
$$;
GRANT EXECUTE ON FUNCTION teste.quantidade_recusada107(text) TO anon, authenticated;
BEGIN;
SELECT teste.funcionarios107();
SELECT teste.saldos107();
-- A data de agora é a mesma em toda a transação: a gravação se vê pela data antiga que deixa de ser.
UPDATE public.estoque SET updated_at = '2026-01-01 00:00:00+00' WHERE produto_id = 101;
UPDATE public.estoque_subprodutos SET updated_at = '2026-01-01 00:00:00+00' WHERE subproduto_id = :CHEDDAR_A;
SELECT teste.como_funcionario107('caixa', :A, 'c1070000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.quantidade_recusada107(teste.recusa107($$SELECT * FROM public.baixar_estoque_subproduto('5a107000-0000-0000-0000-000000000001', -494, NULL)$$)),
  '12. a caixa sem a permissão Estoque não soma no saldo do subproduto com a baixa negativa (o defeito: 6 virava 500)');
SELECT teste.conferir(teste.quantidade_recusada107(teste.recusa107($$SELECT * FROM public.baixar_estoque_subproduto('5a107000-0000-0000-0000-000000000001', NULL, 'b1070000-0000-0000-0000-000000000121')$$)),
  '12. nem zera o saldo do subproduto com a quantidade vazia (o defeito: GREATEST(0, NULL) zerava)');
SELECT teste.conferir(teste.quantidade_recusada107(teste.recusa107($$SELECT * FROM public.baixar_estoque_subproduto('5a107000-0000-0000-0000-000000000001', 'NaN')$$))
                      AND teste.quantidade_recusada107(teste.recusa107($$SELECT * FROM public.baixar_estoque_subproduto('5a107000-0000-0000-0000-000000000001', 'Infinity')$$))
                      AND teste.quantidade_recusada107(teste.recusa107($$SELECT * FROM public.baixar_estoque_subproduto('5a107000-0000-0000-0000-000000000001', '-Infinity')$$)),
  '12. nem com NaN ou infinito, antes da CHECK');
SELECT teste.conferir(teste.quantidade_recusada107(teste.recusa107($$SELECT * FROM public.baixar_estoque(101, -92, 'b1070000-0000-0000-0000-000000000122')$$)),
  '12. a baixa do produto também recusa a negativa (o mesmo buraco desde a rodada 209)');
SELECT teste.conferir(teste.quantidade_recusada107(teste.recusa107($$SELECT * FROM public.baixar_estoque(101, NULL)$$))
                      AND teste.quantidade_recusada107(teste.recusa107($$SELECT * FROM public.baixar_estoque(101, 'NaN')$$))
                      AND teste.quantidade_recusada107(teste.recusa107($$SELECT * FROM public.baixar_estoque(101, 'Infinity')$$))
                      AND teste.quantidade_recusada107(teste.recusa107($$SELECT * FROM public.baixar_estoque(101, '-Infinity')$$)),
  '12. e a vazia, NaN ou infinita');
SELECT teste.conferir(teste.quantidade_recusada107(teste.recusa107($$SELECT * FROM public.baixar_estoque(102, -1)$$)),
  '12. nem a do produto sem linha');
RESET ROLE;
SELECT teste.conferir(teste.saldo_sub107(:CHEDDAR_A) = 6 AND teste.saldo107(101) = 8, '12. nenhum saldo mudou');
SELECT teste.conferir(teste.saldo107(102) IS NULL, '12. a recusa vem antes de criar a linha do produto');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.estoque_baixas_aplicadas WHERE op_id IN ('b1070000-0000-0000-0000-000000000121', 'b1070000-0000-0000-0000-000000000122')),
  '12. e nenhuma chave ficou marcada como aplicada');
-- A baixa zero (a composição que manda zero, a conversão de unidade que arredonda para zero) não muda nada.
SELECT teste.como_funcionario107('caixa', :A, 'c1070000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(quantidade = 8 AND minimo = 5) FROM public.baixar_estoque(101, 0, 'b1070000-0000-0000-0000-000000000123')),
  '12. a baixa zero do produto devolve o saldo de agora');
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(quantidade = 6 AND minimo = 2) FROM public.baixar_estoque_subproduto('5a107000-0000-0000-0000-000000000001', 0, 'b1070000-0000-0000-0000-000000000124')),
  '12. a do subproduto também');
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(quantidade = 0) FROM public.baixar_estoque(102, 0)),
  '12. o produto sem linha ganha a linha com zero na baixa zero, como antes (sem ela o app acusaria a baixa não aplicada)');
SELECT teste.conferir((SELECT count(*) = 0 FROM public.baixar_estoque_subproduto('5a107000-0000-0000-0000-000000000002', 0)),
  '12. o subproduto sem linha continua sem linha, como em qualquer baixa (o app acusa)');
RESET ROLE;
SELECT teste.conferir((SELECT quantidade = 8 AND updated_at = '2026-01-01 00:00:00+00' FROM public.estoque WHERE produto_id = 101)
                      AND (SELECT quantidade = 6 AND updated_at = '2026-01-01 00:00:00+00' FROM public.estoque_subprodutos WHERE subproduto_id = :CHEDDAR_A),
  '12. a baixa zero não grava nada no saldo');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.estoque_baixas_aplicadas WHERE op_id IN ('b1070000-0000-0000-0000-000000000123', 'b1070000-0000-0000-0000-000000000124')),
  '12. nem marca a chave como aplicada');
-- A mensalidade vem antes da quantidade: a fila espera a regularização em vez de descartar.
SELECT teste.mensalidade_bloqueada107(:A, true);
SELECT teste.como_funcionario107('caixa', :A, 'c1070000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mensalidade107(teste.recusa107($$SELECT * FROM public.baixar_estoque_subproduto('5a107000-0000-0000-0000-000000000001', -1)$$)),
  '12. com a loja bloqueada, a recusa é a da mensalidade, que vem antes');
RESET ROLE;
SELECT teste.mensalidade_bloqueada107(:A, false);
-- O que a venda manda continua entrando: a venda normal, a fração da conversão de unidade e o combo.
SELECT teste.como_funcionario107('caixa', :A, 'c1070000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT quantidade = 7 FROM public.baixar_estoque(101, 1, 'b1070000-0000-0000-0000-000000000125')),
  '12. a venda normal continua baixando o produto');
SELECT teste.conferir((SELECT quantidade = 6.5 FROM public.baixar_estoque(101, 0.5)),
  '12. e a quantidade com fração (a conversão de unidade)');
SELECT teste.conferir((SELECT quantidade = 4 FROM public.baixar_estoque_subproduto('5a107000-0000-0000-0000-000000000001', 2, 'b1070000-0000-0000-0000-000000000126')),
  '12. o combo continua baixando o subproduto');
SELECT teste.conferir((SELECT quantidade = 0 FROM public.baixar_estoque(102, 1)),
  '12. e o produto do combo, com a linha que a baixa zero criou');
-- Resíduo registrado (ajuste da revisão do ajuste, ponto 3): a recusa fechou a
-- forma vazia e negativa da baixa, não o zerar. Aberta ao caixa sem a permissão
-- Estoque e sem trilha (TD037), a baixa positiva de qualquer tamanho leva o
-- saldo a zero (GREATEST(0, ...)), e nenhuma das duas limita as casas
-- decimais (TD048 item 4). Quando o TD037 fechar, estas três mudam.
SELECT teste.conferir((SELECT quantidade = 6.49999999999999999999 FROM public.baixar_estoque(101, 1e-20)),
  '12. resíduo registrado (TD048 item 4): a baixa não limita as casas decimais (6,5 virou 6,49999999999999999999)');
SELECT teste.conferir((SELECT quantidade = 0 FROM public.baixar_estoque_subproduto('5a107000-0000-0000-0000-000000000001', 1e30)),
  '12. resíduo registrado (TD037): a caixa sem a permissão Estoque ainda zera o saldo do subproduto com uma baixa positiva enorme');
RESET ROLE;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.estoque_ajustes WHERE subproduto_id = :CHEDDAR_A OR produto_id = 101),
  '12. resíduo registrado (TD037): e nenhuma das duas deixa trilha');
ROLLBACK;

-- 12b. O delivery continua baixando: a lista que a registrar_venda_delivery
-- devolve, baixada como o aparelho baixa (useAvancarPedidoDelivery: a conta do
-- PDV sobre a lista, aproximada aqui pela teste.baixa_103 do cenário 103, e o
-- subproduto do combo vezes a quantidade do item). As quantidades que saem da
-- lista são inteiras e positivas (o pedido corta a fração e tem piso 1).
SELECT teste.conferir(to_regprocedure('teste.catalogo_da_venda()') IS NOT NULL
                      AND to_regprocedure('teste.pedido_em_rota(uuid, uuid, text, text, text, numeric, text)') IS NOT NULL
                      AND to_regprocedure('teste.baixa_103(jsonb)') IS NOT NULL,
  '12b. as ajudas dos cenários 96 e 103 existem');
GRANT EXECUTE ON FUNCTION teste.baixa_103(jsonb) TO authenticated;
BEGIN;
SELECT teste.catalogo_da_venda();
INSERT INTO public.estoque (produto_id, tenant_id, quantidade, minimo)
SELECT p, :A, 50, 5 FROM unnest(ARRAY[101, 102, 103, 104, 105]::bigint[]) AS p
ON CONFLICT (produto_id) DO UPDATE SET quantidade = 50;
INSERT INTO public.estoque_subprodutos (subproduto_id, tenant_id, quantidade, minimo)
VALUES ('5a000000-0000-0000-0000-000000000001', :A, 50, 2)
ON CONFLICT (subproduto_id) DO UPDATE SET quantidade = 50;
SELECT teste.pedido_em_rota('d1070000-0000-0000-0000-000000000001', :A, 'D107', 'pix', NULL, 98);
INSERT INTO public.delivery_pedido_itens (tenant_id, pedido_id, produto_id, combo_id, nome, qtd, preco_unit, complementos) VALUES
  (:A, 'd1070000-0000-0000-0000-000000000001', 101, NULL, 'Hambúrguer A', 2, 10,
   '[{"id": "9a000000-0000-0000-0000-000000000001", "qtd": 1}, {"id": "cat:104", "qtd": 1}]'),
  (:A, 'd1070000-0000-0000-0000-000000000001', NULL, 'c0000000-0000-0000-0000-0000000000c1', 'Combo A', 2, 20, '[]'),
  (:A, 'd1070000-0000-0000-0000-000000000001', 102, NULL, 'Refrigerante A', 3, 6, '[]');
SELECT teste.como_funcionario('caixa', :A, 'da000000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r107 AS SELECT public.registrar_venda_delivery('d1070000-0000-0000-0000-000000000001') AS r;
CREATE TEMP TABLE b107 AS
  SELECT t.pid, t.qtd, (SELECT s.quantidade FROM public.baixar_estoque(t.pid, t.qtd, gen_random_uuid()) AS s) AS saldo
    FROM r107, LATERAL (SELECT key::bigint AS pid, value::numeric AS qtd FROM jsonb_each_text(teste.baixa_103(r107.r))) AS t;
CREATE TEMP TABLE s107 AS
  SELECT t.sid, t.qtd, (SELECT s.quantidade FROM public.baixar_estoque_subproduto(t.sid, t.qtd, gen_random_uuid()) AS s) AS saldo
    FROM (SELECT (s ->> 'subproduto_id')::uuid AS sid, sum((s ->> 'quantidade')::numeric * (x ->> 'qtd')::numeric) AS qtd
            FROM r107, jsonb_array_elements(r107.r -> 'estoque') x, jsonb_array_elements(x -> 'subprodutos') s
           WHERE (s ->> 'controla_estoque')::boolean
           GROUP BY 1) AS t;
RESET ROLE;
SELECT teste.conferir((SELECT (r ->> 'ok')::boolean AND NOT (r ->> 'ja_existia')::boolean FROM r107),
  '12b. a venda do delivery nasce com a lista do estoque');
SELECT teste.conferir((SELECT jsonb_object_agg(pid, qtd ORDER BY pid) = '{"101": 4, "102": 5, "103": 2, "104": 2}'::jsonb FROM b107),
  '12b. a lista pede: principal 4 (2 avulsos e 2 combos), refrigerante 5 (3 avulsos e 2 do combo), bacon 2 e calabresa 2');
SELECT teste.conferir((SELECT bool_and(saldo = 50 - qtd) AND count(*) = 4 FROM b107)
                      AND (SELECT bool_and(e.quantidade = 50 - b.qtd) FROM b107 b JOIN public.estoque e ON e.produto_id = b.pid),
  '12b. cada produto da entrega baixou o que a lista pediu');
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(qtd = 4 AND saldo = 46) FROM s107)
                      AND (SELECT quantidade = 46 FROM public.estoque_subprodutos WHERE subproduto_id = '5a000000-0000-0000-0000-000000000001'),
  '12b. e o subproduto do combo baixou 4 (2 combos com 2 batatas)');
ROLLBACK;
