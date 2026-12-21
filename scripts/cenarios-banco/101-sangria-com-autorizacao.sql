-- Cenários da 20270210 (TD036, segunda parte, e TD043, rodada 208): sangria e
-- suprimento registrados pela função registrar_movimento_caixa, com a senha do
-- gerente ou admin conferida no banco acima do limite, e o acerto da senha de
-- gerência sem apagar as falhas.
--
-- Antes, a janela conferia a senha e o app fazia o INSERT direto em
-- caixa_movimentos, com autor e "autorizado por" em texto livre: pela API, o
-- caixa gravava qualquer sangria, com qualquer nome, sem senha, e até com o
-- caixa fechado. Agora só a função grava, o gatilho recusa o caminho direto ao
-- usuário comum, e o pagamento de entregador (gerência, sem senha) continua.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como_funcionario101(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa101(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- Executa como quem chama e devolve quantas linhas o comando pegou.
CREATE OR REPLACE FUNCTION teste.linhas101(p_sql text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  v_linhas integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  RETURN v_linhas;
END $$;
-- A recusa veio do gatilho de caixa_movimentos, pela mensagem. O 42501 sozinho
-- não prova nada: é também o da RLS.
CREATE OR REPLACE FUNCTION teste.recusa_do_gatilho101(p_recusa text) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_recusa LIKE '42501 Este aparelho está com uma versão antiga do sistema. Recarregue a página e tente de novo.%';
$$;
-- A função como quem está logado: o json, ou {"erro": "SQLSTATE mensagem"}.
-- Como no PostgREST, o erro desfaz a chamada inteira.
CREATE OR REPLACE FUNCTION teste.mov101(p_tipo text, p_valor numeric, p_motivo text, p_senha text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.registrar_movimento_caixa(p_tipo, p_valor, p_motivo, p_senha)::jsonb;
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
CREATE OR REPLACE FUNCTION teste.cancelar_venda101(p_venda text, p_motivo text, p_senha text) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.cancelar_venda_fechada(p_venda, p_motivo, p_senha)::jsonb;
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
CREATE OR REPLACE FUNCTION teste.verificar101(p_senha text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.verificar_senha_admin(p_senha)::text;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- Gravou, com quem autorizou (NULL quando não precisou de senha).
CREATE OR REPLACE FUNCTION teste.gravou101(p_resposta jsonb, p_autorizado text) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_resposta ->> 'registrado' = 'true'
     AND (p_resposta -> 'movimento' ->> 'autorizado_por') IS NOT DISTINCT FROM p_autorizado;
$$;
CREATE OR REPLACE FUNCTION teste.recusa_senha101(p_resposta jsonb, p_recusa text) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_resposta ->> 'registrado' = 'false' AND p_resposta ->> 'recusa' = p_recusa;
$$;
GRANT EXECUTE ON FUNCTION teste.como_funcionario101(text, uuid, uuid), teste.recusa101(text), teste.linhas101(text),
  teste.recusa_do_gatilho101(text), teste.mov101(text, numeric, text, text), teste.cancelar_venda101(text, text, text),
  teste.verificar101(text), teste.gravou101(jsonb, text), teste.recusa_senha101(jsonb, text) TO anon, authenticated;

-- Funcionários. Loja A: Carla (caixa, 'senha-da-carla'), Gil (gerente,
-- 'senha-do-gil'), Ana (admin, 'senha-da-ana'), Gabi (garçom) e Ivo (gerente
-- desligado, 'senha-do-ivo'). Loja B: Beto (gerente, 'senha-do-beto') e Bia
-- (caixa).
CREATE OR REPLACE FUNCTION teste.funcionarios101() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email, encrypted_password) VALUES
    ('c1010000-0000-0000-0000-00000000000a', 'caixa101@loja.test', extensions.crypt('senha-da-carla', extensions.gen_salt('bf'))),
    ('c1010000-0000-0000-0000-00000000000b', 'gerente101@loja.test', extensions.crypt('senha-do-gil', extensions.gen_salt('bf'))),
    ('c1010000-0000-0000-0000-00000000000c', 'garcom101@loja.test', extensions.crypt('senha-da-gabi', extensions.gen_salt('bf'))),
    ('c1010000-0000-0000-0000-00000000000d', 'gerenteb101@loja.test', extensions.crypt('senha-do-beto', extensions.gen_salt('bf'))),
    ('c1010000-0000-0000-0000-00000000000e', 'admin101@loja.test', extensions.crypt('senha-da-ana', extensions.gen_salt('bf'))),
    ('c1010000-0000-0000-0000-00000000000f', 'ivo101@loja.test', extensions.crypt('senha-do-ivo', extensions.gen_salt('bf'))),
    ('c1010000-0000-0000-0000-000000000010', 'caixab101@loja.test', extensions.crypt('senha-da-bia', extensions.gen_salt('bf')));
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id) VALUES
    (10101, 'Carla do Caixa', 'carla101', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1010000-0000-0000-0000-00000000000a'),
    (10102, 'Gil Gerente', 'gil101', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1010000-0000-0000-0000-00000000000b'),
    (10103, 'Gabi Garçom', 'gabi101', 'garcom', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1010000-0000-0000-0000-00000000000c'),
    (10104, 'Beto Gerente B', 'beto101', 'gerente', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1010000-0000-0000-0000-00000000000d'),
    (10105, 'Ana Admin', 'ana101', 'admin', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1010000-0000-0000-0000-00000000000e'),
    (10106, 'Ivo Desligado', 'ivo101', 'gerente', false, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1010000-0000-0000-0000-00000000000f'),
    (10107, 'Bia do Caixa B', 'bia101', 'caixa', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1010000-0000-0000-0000-000000000010');
$$;

-- O caixa do estabelecimento como o app grava na tabela `config`: aberto,
-- limite da sangria e começo da sessão. NULL não grava a chave. Desde a
-- 20270215 (TD044, rodada 213) a retirada não passa do dinheiro na gaveta:
-- o fundo vem grande, para as conferências daqui não dependerem dele (a
-- gaveta tem o cenário 106).
CREATE OR REPLACE FUNCTION teste.caixa101(p_tenant uuid, p_aberto jsonb, p_limite jsonb DEFAULT NULL,
                                          p_sessao jsonb DEFAULT '"2026-12-18T08:00:00+00:00"') RETURNS void LANGUAGE sql AS $$
  DELETE FROM public.config WHERE tenant_id = p_tenant AND key IN ('caixa_aberto', 'limite_sangria', 'sessao_aberta_em', 'fundo_atual');
  INSERT INTO public.config (tenant_id, key, value)
  SELECT p_tenant, t.k, t.v
    FROM (VALUES ('caixa_aberto', p_aberto), ('limite_sangria', p_limite), ('sessao_aberta_em', p_sessao), ('fundo_atual', '100000'::jsonb)) AS t(k, v)
   WHERE t.v IS NOT NULL;
$$;
-- Movimentos gravados no estabelecimento, contados como dono do banco.
CREATE OR REPLACE FUNCTION teste.movimentos101(p_tenant uuid) RETURNS bigint LANGUAGE sql AS $$
  SELECT count(*) FROM public.caixa_movimentos WHERE tenant_id = p_tenant;
$$;
-- As falhas de senha contadas para um login (0 sem linha). Chamar como dono
-- do banco: a tabela não tem regra de leitura, e o app lê sempre 0.
CREATE OR REPLACE FUNCTION teste.falhas101(p_sub uuid) RETURNS integer LANGUAGE sql AS $$
  SELECT COALESCE((SELECT falhas FROM public.senha_admin_tentativas WHERE auth_id = p_sub), 0);
$$;

-- 1. O defeito: o caixa, direto na tabela, gravava uma sangria de R$ 5.000,00
-- com o nome de outro funcionário e um gerente como quem autorizou, sem senha
-- nenhuma e com o caixa fechado. Agora o gatilho recusa, e nada entra.
BEGIN;
SELECT teste.funcionarios101();
SELECT teste.caixa101(:A, 'false');
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_do_gatilho101(teste.recusa101($$INSERT INTO public.caixa_movimentos (tipo, valor, motivo, autor, autorizado_por, sessao_aberta_em)
                                                       VALUES ('sangria', 5000, 'qualquer', 'outro_funcionario', 'Gil Gerente', now())$$)),
  '1. o caixa, direto na tabela, não grava sangria sem senha, com outro autor e outro "autorizado por" (o defeito)');
SELECT teste.conferir(teste.recusa_do_gatilho101(teste.recusa101($$INSERT INTO public.caixa_movimentos (tipo, valor, motivo, autor)
                                                       VALUES ('suprimento', 10, 'troco', 'carla101')$$)),
  '1. nem um suprimento pequeno: o caminho direto está fechado ao usuário comum');
RESET ROLE;
SELECT teste.como_funcionario101('gerente', :A, 'c1010000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_do_gatilho101(teste.recusa101($$INSERT INTO public.caixa_movimentos (tipo, valor, motivo, autor)
                                                       VALUES ('sangria', 10, 'cofre', 'gil101')$$)),
  '1. nem o gerente grava direto na tabela');
RESET ROLE;
SELECT teste.conferir(teste.movimentos101(:A) = 0, '1. nenhuma tentativa direta gravou');
ROLLBACK;

-- 2. Abaixo do limite passa sem senha, e o suprimento nunca pede senha. O
-- autor é o login, o valor vai em centavos e o motivo vai aparado; a sessão
-- gravada é a do banco. Desde a 20270214 (TD047) o limite vale para a soma
-- das retiradas sem senha da sessão: o limite aqui é R$ 1.000,00, para as
-- quatro caberem, e o "exatamente no limite" está no cenário 105.
BEGIN;
SELECT teste.funcionarios101();
SELECT teste.caixa101(:A, 'true', '1000');
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou101(teste.mov101('sangria', 150, '  levado ao cofre  '), NULL),
  '2. a caixa registra sangria abaixo do limite sem senha');
SELECT teste.conferir(teste.gravou101(teste.mov101('sangria', 200, 'no limite'), NULL),
  '2. outra sem senha, com a soma ainda dentro do limite, também passa');
SELECT teste.conferir(teste.gravou101(teste.mov101('suprimento', 1500, 'reforço de troco'), NULL),
  '2. suprimento acima do limite passa sem senha: pôr dinheiro na gaveta não é risco');
SELECT teste.conferir(teste.gravou101(teste.mov101('sangria', 50.555, 'troco miúdo'), NULL),
  '2. o valor com fração de centavo é aceito');
SELECT teste.conferir((SELECT r -> 'movimento' ->> 'autor' = 'carla101' AND (r -> 'movimento' ->> 'valor')::numeric = 12.5
                              AND r -> 'movimento' ->> 'motivo' = 'cafezinho' AND r -> 'movimento' ->> 'tipo' = 'sangria'
                              AND r -> 'movimento' ->> 'id' IS NOT NULL AND r -> 'movimento' ->> 'created_at' IS NOT NULL
                         FROM (SELECT teste.mov101('sangria', 12.5, E'\n cafezinho \t') AS r) x),
  '2. a resposta traz a linha gravada, com o autor do login, para a tela e o comprovante');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 5 AND bool_and(tenant_id = :A AND autor = 'carla101'
                                                          AND sessao_aberta_em = '2026-12-18T08:00:00+00:00'::timestamptz)
                         FROM public.caixa_movimentos),
  '2. os cinco ficam no estabelecimento do login, com o autor do login e a sessão que o banco tem');
SELECT teste.conferir((SELECT motivo = 'levado ao cofre' FROM public.caixa_movimentos WHERE valor = 150)
                  AND EXISTS (SELECT 1 FROM public.caixa_movimentos WHERE valor = 50.56),
  '2. o motivo vai aparado e o valor arredondado em centavos, como o app');
ROLLBACK;

-- 3. Acima do limite, o caixa sem senha é recusado, e com a senha do gerente
-- ou da admin grava o dono da senha como quem autorizou.
BEGIN;
SELECT teste.funcionarios101();
SELECT teste.caixa101(:A, 'true');
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
-- Desde a 20270214 (TD047), a recusa diz também o limite inteiro e quanto já
-- saiu sem senha; 'limite' é o que ainda cabe sem senha (aqui, o limite todo).
SELECT teste.conferir(teste.mov101('sangria', 300, 'levado ao cofre')
  = '{"registrado": false, "recusa": "senha_necessaria", "mensagem": "Retirada acima do limite precisa da senha de um gerente ou admin.", "limite": 200, "limite_total": 200, "ja_retirado": 0}'::jsonb,
  '3. a caixa sem senha acima do limite é recusada, com o limite para a janela pedir a senha');
SELECT teste.conferir(teste.recusa_senha101(teste.mov101('sangria', 300, 'levado ao cofre', '   '), 'senha_necessaria'),
  '3. senha em branco é o mesmo que sem senha');
RESET ROLE;
-- A tabela de tentativas não tem regra de leitura: só o dono do banco a lê.
SELECT teste.conferir(teste.falhas101('c1010000-0000-0000-0000-00000000000a') = 0
                  AND NOT EXISTS (SELECT 1 FROM public.senha_admin_tentativas WHERE auth_id = 'c1010000-0000-0000-0000-00000000000a'),
  '3. pedir a senha não gasta tentativa');
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou101(teste.mov101('sangria', 300, 'levado ao cofre', 'senha-do-gil'), 'Gil Gerente'),
  '3. com a senha do Gil, grava e quem autorizou é o Gil');
SELECT teste.conferir(teste.gravou101(teste.mov101('sangria', 250, 'pagamento do gás', 'senha-da-ana'), 'Ana Admin'),
  '3. com a senha da admin, quem autorizou é a Ana');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 2 AND bool_and(autor = 'carla101') FROM public.caixa_movimentos WHERE tenant_id = :A)
                  AND (SELECT autorizado_por = 'Gil Gerente' FROM public.caixa_movimentos WHERE valor = 300),
  '3. só as duas com senha entraram, com a caixa como autora e o dono da senha como quem autorizou');
ROLLBACK;

-- 4. O pagamento de entregador: gerente e admin logados, sem senha, acima do
-- limite, gravam com o próprio nome em "autorizado por". Desde o ajuste 1 da
-- revisão da 20270214 (TD047), abaixo do limite também. Com senha, vale o dono
-- da senha. Gerente desligado no cadastro não passa sem senha, e a senha
-- errada do gerente é recusada.
BEGIN;
SELECT teste.funcionarios101();
SELECT teste.caixa101(:A, 'true');
SELECT teste.como_funcionario101('gerente', :A, 'c1010000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou101(teste.mov101('sangria', 350, 'Pagamento entregador João, 3 entregas'), 'Gil Gerente'),
  '4. o gerente sem senha paga o entregador acima do limite, e fica como quem autorizou');
SELECT teste.conferir(teste.gravou101(teste.mov101('sangria', 80, 'Pagamento entregador Rui, 1 entrega'), 'Gil Gerente'),
  '4. abaixo do limite também, com o próprio nome (e por isso fora da soma do limite da caixa)');
SELECT teste.conferir(teste.gravou101(teste.mov101('sangria', 400, 'levado ao cofre', 'senha-da-ana'), 'Ana Admin'),
  '4. o gerente com a senha da admin: quem autorizou é a dona da senha');
SELECT teste.conferir(teste.recusa_senha101(teste.mov101('sangria', 400, 'levado ao cofre', 'errada'), 'senha_incorreta'),
  '4. a senha errada do gerente é recusada');
RESET ROLE;
SELECT teste.como_funcionario101('admin', :A, 'c1010000-0000-0000-0000-00000000000e'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou101(teste.mov101('sangria', 500, 'Pagamento entregador Leo, 5 entregas'), 'Ana Admin'),
  '4. a admin sem senha também paga, com o próprio nome');
RESET ROLE;
-- Ivo foi desligado, mas o token dele ainda diz gerente (vale até renovar).
SELECT teste.como_funcionario101('gerente', :A, 'c1010000-0000-0000-0000-00000000000f'); SET LOCAL ROLE authenticated;
-- Desde a integração da rodada 208, o desligado não registra nada (bloco 13).
SELECT teste.conferir(teste.mov101('sangria', 300, 'levado ao cofre') ->> 'erro' = '42501 Seu usuário não pode movimentar o dinheiro do caixa.',
  '4. gerente desligado no cadastro não registra, mesmo com o token de gerente');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 4 FROM public.caixa_movimentos WHERE tenant_id = :A)
                  AND (SELECT autor = 'gil101' AND autorizado_por = 'Gil Gerente' FROM public.caixa_movimentos WHERE valor = 350)
                  AND (SELECT autor = 'ana101' AND autorizado_por = 'Ana Admin' FROM public.caixa_movimentos WHERE valor = 500),
  '4. o autor é quem estava logado, e nada entrou com a senha errada nem pelo desligado');
ROLLBACK;

-- 5. O autor vem do login, nunca do app: a função não tem onde receber outro
-- nome, e um login sem cadastro neste estabelecimento é recusado.
BEGIN;
SELECT teste.funcionarios101();
SELECT teste.caixa101(:A, 'true');
SELECT teste.caixa101(:B, 'true');
SELECT teste.conferir((SELECT count(*) = 0 FROM pg_proc p
                        WHERE p.proname = 'registrar_movimento_caixa'
                          AND (p.proargnames && ARRAY['p_autor', 'p_autorizado_por', 'p_sessao_aberta_em'])),
  '5. a função não recebe autor, quem autorizou nem a sessão');
SELECT teste.como_funcionario101('caixa', :A, gen_random_uuid()); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mov101('sangria', 10, 'troco') ->> 'erro' = '42501 Seu usuário não pode movimentar o dinheiro do caixa.',
  '5. login sem cadastro é recusado');
RESET ROLE;
-- A Carla com o token apontando para a loja B: o cadastro dela é da loja A.
SELECT teste.como_funcionario101('caixa', :B, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mov101('sangria', 10, 'troco') ->> 'erro' = '42501 Seu usuário não pode movimentar o dinheiro do caixa.',
  '5. o cadastro de outro estabelecimento não registra aqui');
RESET ROLE;
SELECT teste.conferir(teste.movimentos101(:A) = 0 AND teste.movimentos101(:B) = 0, '5. nada entrou');
ROLLBACK;

-- 6. O caixa fechado no banco é recusado, mesmo com a tela achando que está
-- aberto, e a sessão gravada é a que o banco tem.
BEGIN;
SELECT teste.funcionarios101();
SELECT teste.caixa101(:A, 'false');
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mov101('sangria', 10, 'troco', 'senha-do-gil') ->> 'erro' = 'GMC04 O caixa está fechado, abra o caixa antes de movimentar dinheiro.',
  '6. caixa fechado é recusado com o código próprio');
RESET ROLE;
SELECT teste.caixa101(:A, NULL);
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mov101('suprimento', 10, 'troco') ->> 'erro' LIKE 'GMC04 %',
  '6. sem a chave do caixa aberto é fechado, como o app lê');
RESET ROLE;
SELECT teste.conferir(teste.falhas101('c1010000-0000-0000-0000-00000000000a') = 0, '6. a recusa do caixa fechado não gasta tentativa');
SELECT teste.caixa101(:A, '"true"', NULL, '"ontem de manhã"');
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou101(teste.mov101('suprimento', 10, 'troco'), NULL),
  '6. aberto gravado como texto vale, como o app lê');
RESET ROLE;
SELECT teste.conferir((SELECT sessao_aberta_em IS NULL FROM public.caixa_movimentos WHERE tenant_id = :A),
  '6. a sessão ilegível no banco fica vazia, sem impedir o registro');
SELECT teste.caixa101(:A, 'true', NULL, '"2026-12-18T10:30:00-03:00"');
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.mov101('sangria', 20, 'cofre');
RESET ROLE;
SELECT teste.conferir((SELECT sessao_aberta_em = '2026-12-18T13:30:00+00:00'::timestamptz FROM public.caixa_movimentos WHERE valor = 20),
  '6. a sessão gravada é a do banco');
ROLLBACK;

-- 7. Limite torto cai no padrão do app (R$ 200,00); limite válido, número ou
-- texto, vale com a mesma conta do app. Desde o ajuste 1 da revisão da 20270214
-- (TD047), o limite do estabelecimento vem em 'limite_total', e 'limite' é o
-- que ainda cabe sem senha nesta sessão.
BEGIN;
SELECT teste.funcionarios101();
SELECT teste.caixa101(:A, 'true', '0');
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mov101('sangria', 250, 'cofre') ->> 'limite_total' = '200'
                  AND teste.gravou101(teste.mov101('sangria', 199, 'cofre'), NULL),
  '7. limite zero cai no padrão: 250 pede senha, 199 passa');
RESET ROLE;
SELECT teste.caixa101(:A, 'true', '"abc"');
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mov101('sangria', 250, 'cofre') ->> 'limite_total' = '200', '7. limite ilegível cai no padrão');
RESET ROLE;
SELECT teste.caixa101(:A, 'true', '-50');
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mov101('sangria', 250, 'cofre') ->> 'limite_total' = '200', '7. limite negativo cai no padrão');
RESET ROLE;
SELECT teste.caixa101(:A, 'true', '1e400');
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mov101('sangria', 250, 'cofre') ->> 'limite_total' = '200',
  '7. limite maior que o maior número do navegador cai no padrão, como no app');
RESET ROLE;
SELECT teste.caixa101(:A, 'true', '{"valor": 500}');
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mov101('sangria', 250, 'cofre') ->> 'limite_total' = '200', '7. limite que não é número nem texto cai no padrão');
RESET ROLE;
-- Desde a 20270214 (TD047) o limite vale para a soma da sessão: cada limite
-- abaixo é conferido numa sessão própria, sem as retiradas dos de cima.
SELECT teste.caixa101(:A, 'true', '" 300 "', '"2026-12-18T09:00:00+00:00"');
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou101(teste.mov101('sangria', 250, 'cofre'), NULL)
                  AND teste.mov101('sangria', 300.01, 'cofre') ->> 'limite_total' = '300.00',
  '7. limite em texto vale como número: 250 passa, 300,01 pede senha');
RESET ROLE;
SELECT teste.caixa101(:A, 'true', '150.004', '"2026-12-18T10:00:00+00:00"');
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou101(teste.mov101('sangria', 150, 'cofre'), NULL)
                  AND teste.mov101('sangria', 150.01, 'cofre') ->> 'limite_total' = '150.00',
  '7. o limite vai em centavos, como no app');
RESET ROLE;
SELECT teste.caixa101(:A, 'true', '150.004', '"2026-12-18T11:00:00+00:00"');
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou101(teste.mov101('sangria', 150.004, 'cofre'), NULL),
  '7. o valor arredondado é o que se compara com o limite');
RESET ROLE;
ROLLBACK;

-- 8. Outro estabelecimento não interfere: o caixa fechado, o limite e a senha
-- do gerente da loja B não valem na loja A, e cada loja vê só os seus.
BEGIN;
SELECT teste.funcionarios101();
SELECT teste.caixa101(:A, 'true', '100');
SELECT teste.caixa101(:B, 'false', '1000');
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou101(teste.mov101('sangria', 50, 'cofre'), NULL),
  '8. o caixa fechado da loja B não fecha o da loja A');
SELECT teste.conferir(teste.mov101('sangria', 150, 'cofre') ->> 'limite_total' = '100.00',
  '8. o limite da loja B não vale na loja A');
SELECT teste.conferir(teste.recusa_senha101(teste.mov101('sangria', 150, 'cofre', 'senha-do-beto'), 'senha_incorreta'),
  '8. a senha do gerente da loja B não autoriza na loja A');
RESET ROLE;
SELECT teste.como_funcionario101('caixa', :B, 'c1010000-0000-0000-0000-000000000010'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mov101('sangria', 50, 'cofre') ->> 'erro' LIKE 'GMC04 %', '8. na loja B o caixa está fechado');
SELECT teste.conferir((SELECT count(*) = 0 FROM public.caixa_movimentos), '8. a caixa da loja B não lê os movimentos da loja A');
RESET ROLE;
SELECT teste.caixa101(:B, 'true', '1000');
SELECT teste.como_funcionario101('caixa', :B, 'c1010000-0000-0000-0000-000000000010'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou101(teste.mov101('sangria', 900, 'cofre'), NULL), '8. na loja B vale o limite da loja B');
SELECT teste.conferir(teste.gravou101(teste.mov101('sangria', 1100, 'cofre', 'senha-do-beto'), 'Beto Gerente B'),
  '8. e a senha do gerente da loja B autoriza lá');
RESET ROLE;
SELECT teste.conferir(teste.movimentos101(:A) = 1 AND teste.movimentos101(:B) = 2, '8. cada movimento ficou na sua loja');
ROLLBACK;

-- 9. A senha errada devolve a recusa com a frase da janela, não grava e fica
-- contada no mesmo limite das outras janelas: duas aqui, duas na
-- verificar_senha_admin e uma no cancelar venda, e na sexta nem a senha certa
-- passa.
BEGIN;
SELECT teste.funcionarios101();
SELECT teste.caixa101(:A, 'true');
INSERT INTO public.vendas (id, total, tenant_id) VALUES ('v-a101', 20, :A);
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mov101('sangria', 300, 'cofre', 'errada-1')
  = '{"registrado": false, "recusa": "senha_incorreta", "mensagem": "Senha incorreta. Só gerente ou admin pode autorizar a retirada."}'::jsonb,
  '9. senha errada devolve a recusa com a frase da janela');
SELECT teste.conferir(teste.recusa_senha101(teste.mov101('sangria', 300, 'cofre', 'senha-da-carla'), 'senha_incorreta'),
  '9. a senha da própria caixa não autoriza');
RESET ROLE;
SELECT teste.conferir(teste.falhas101('c1010000-0000-0000-0000-00000000000a') = 2, '9. as duas ficam contadas');
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.verificar101('errada-3') = 'false' AND teste.verificar101('errada-4') = 'false',
  '9. mais duas pela verificar_senha_admin');
SELECT teste.conferir(teste.cancelar_venda101('v-a101', 'desistiu', 'errada-5') ->> 'recusa' = 'senha_incorreta',
  '9. e uma no cancelar venda');
SELECT teste.conferir(teste.mov101('sangria', 300, 'cofre', 'senha-do-gil') ->> 'erro' = 'P0001 Muitas tentativas de senha. Aguarde um minuto e tente novamente.',
  '9. na sexta no mesmo minuto, nem a senha certa registra: o limite é um só para todas as janelas');
RESET ROLE;
SELECT teste.conferir(teste.movimentos101(:A) = 0, '9. nenhuma senha recusada gravou');
ROLLBACK;

-- 10. TD043: o acerto não apaga as falhas, nas duas funções. Quatro erradas,
-- uma certa, uma errada, e a próxima é bloqueada; vencida a janela de 1
-- minuto, a senha certa volta a passar.
BEGIN;
SELECT teste.funcionarios101();
SELECT teste.caixa101(:A, 'true');
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) = 4 FROM generate_series(1, 4) AS g(n) WHERE teste.verificar101('errada-' || n) = 'false'),
  '10. verificar_senha_admin: quatro senhas erradas');
SELECT teste.conferir(teste.verificar101('senha-do-gil') = 'true', '10. verificar_senha_admin: a certa passa');
RESET ROLE;
SELECT teste.conferir(teste.falhas101('c1010000-0000-0000-0000-00000000000a') = 4,
  '10. verificar_senha_admin: o acerto não apagou as quatro falhas (TD043)');
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.verificar101('errada-5') = 'false', '10. verificar_senha_admin: mais uma errada');
SELECT teste.conferir(teste.verificar101('senha-do-gil') = 'P0001 Muitas tentativas de senha. Aguarde um minuto e tente novamente.',
  '10. verificar_senha_admin: bloqueia, porque intercalar o acerto não zera mais as falhas');
RESET ROLE;
UPDATE public.senha_admin_tentativas SET janela_inicio = now() - interval '61 seconds'
 WHERE auth_id = 'c1010000-0000-0000-0000-00000000000a';
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.verificar101('senha-do-gil') = 'true', '10. verificar_senha_admin: vencida a janela, a certa volta a passar');
SELECT teste.conferir(teste.verificar101('errada-6') = 'false', '10. verificar_senha_admin: e a errada seguinte começa a contar de novo');
RESET ROLE;
SELECT teste.conferir(teste.falhas101('c1010000-0000-0000-0000-00000000000a') = 1, '10. verificar_senha_admin: com uma falha na janela nova');
ROLLBACK;

BEGIN;
SELECT teste.funcionarios101();
SELECT teste.caixa101(:A, 'true');
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) = 4 FROM generate_series(1, 4) AS g(n)
                        WHERE teste.recusa_senha101(teste.mov101('sangria', 300, 'cofre', 'errada-' || n), 'senha_incorreta')),
  '10. autorizador_pela_senha: quatro senhas erradas na sangria');
SELECT teste.conferir(teste.gravou101(teste.mov101('sangria', 300, 'cofre', 'senha-do-gil'), 'Gil Gerente'),
  '10. autorizador_pela_senha: a certa registra');
RESET ROLE;
SELECT teste.conferir(teste.falhas101('c1010000-0000-0000-0000-00000000000a') = 4,
  '10. autorizador_pela_senha: o acerto não apagou as quatro falhas (TD043)');
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_senha101(teste.mov101('sangria', 300, 'cofre', 'errada-5'), 'senha_incorreta'),
  '10. autorizador_pela_senha: mais uma errada');
SELECT teste.conferir(teste.mov101('sangria', 300, 'cofre', 'senha-do-gil') ->> 'erro' = 'P0001 Muitas tentativas de senha. Aguarde um minuto e tente novamente.',
  '10. autorizador_pela_senha: bloqueia, porque intercalar o acerto não zera mais as falhas');
RESET ROLE;
UPDATE public.senha_admin_tentativas SET janela_inicio = now() - interval '61 seconds'
 WHERE auth_id = 'c1010000-0000-0000-0000-00000000000a';
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou101(teste.mov101('sangria', 300, 'cofre', 'senha-do-gil'), 'Gil Gerente'),
  '10. autorizador_pela_senha: vencida a janela, a certa volta a registrar');
RESET ROLE;
SELECT teste.conferir(teste.movimentos101(:A) = 2, '10. só as duas com a senha certa gravaram');
ROLLBACK;

-- 11. As recusas antes da senha não gastam tentativa: cargo, visitante, tipo,
-- valor, motivo e mensalidade, todas com a senha do gerente.
BEGIN;
SELECT teste.funcionarios101();
SELECT teste.caixa101(:A, 'true');
SELECT teste.como_funcionario101('garcom', :A, 'c1010000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mov101('sangria', 300, 'cofre', 'senha-do-gil') ->> 'erro' = '42501 Seu usuário não pode movimentar o dinheiro do caixa.',
  '11. o garçom é recusado, mesmo com a senha do gerente');
RESET ROLE;
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mov101('estorno', 300, 'cofre', 'senha-do-gil') ->> 'erro' = '22023 Escolha se é uma retirada ou um reforço de troco.'
                  AND teste.mov101(NULL, 300, 'cofre', 'senha-do-gil') ->> 'erro' LIKE '22023 Escolha%',
  '11. tipo que a janela não tem é recusado');
SELECT teste.conferir(teste.mov101('sangria', NULL, 'cofre', 'senha-do-gil') ->> 'erro' = '22023 Digite quanto está saindo ou entrando.'
                  AND teste.mov101('sangria', 'NaN'::numeric, 'cofre', 'senha-do-gil') ->> 'erro' LIKE '22023 Digite%'
                  AND teste.mov101('sangria', 'Infinity'::numeric, 'cofre', 'senha-do-gil') ->> 'erro' LIKE '22023 Digite%'
                  AND teste.mov101('sangria', '-Infinity'::numeric, 'cofre', 'senha-do-gil') ->> 'erro' LIKE '22023 Digite%',
  '11. valor vazio, NaN e infinito são recusados');
SELECT teste.conferir(teste.mov101('sangria', 0, 'cofre', 'senha-do-gil') ->> 'erro' = '22023 O valor precisa ser maior que zero.'
                  AND teste.mov101('sangria', -300, 'cofre', 'senha-do-gil') ->> 'erro' LIKE '22023 O valor precisa%'
                  AND teste.mov101('sangria', 0.004, 'cofre', 'senha-do-gil') ->> 'erro' LIKE '22023 O valor precisa%',
  '11. zero, negativo e o que arredonda para zero são recusados');
SELECT teste.conferir(teste.mov101('suprimento', 10000000000, 'cofre', 'senha-do-gil') ->> 'erro' = '22023 O valor passa do máximo que o caixa registra.',
  '11. valor maior que a coluna é recusado com frase, e não com erro técnico');
SELECT teste.conferir(teste.mov101('sangria', 300, ' ab ', 'senha-do-gil') ->> 'erro' = '22023 Escreva o motivo, é ele que aparece na conferência do caixa.'
                  AND teste.mov101('sangria', 300, NULL, 'senha-do-gil') ->> 'erro' LIKE '22023 Escreva%'
                  AND teste.mov101('sangria', 300, repeat('m', 61), 'senha-do-gil') ->> 'erro' = '22023 O motivo passa de 60 letras.',
  '11. motivo curto, vazio e maior que o da janela são recusados');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(teste.mov101('sangria', 300, 'cofre', 'senha-do-gil') ->> 'erro' LIKE '42501 permission denied%',
  '11. visitante sem login não chama a função');
RESET ROLE;
SELECT teste.conferir(teste.falhas101('c1010000-0000-0000-0000-00000000000a') = 0
                  AND teste.falhas101('c1010000-0000-0000-0000-00000000000c') = 0,
  '11. as recusas antes da senha não gastam tentativa');
INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
VALUES (:A, 'cancelado', current_date + 30, 3)
ON CONFLICT (tenant_id) DO UPDATE SET status = 'cancelado';
SELECT teste.como_funcionario101('gerente', :A, 'c1010000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mov101('sangria', 300, 'Pagamento entregador João, 3 entregas') ->> 'erro' = '42501 O estabelecimento está bloqueado pela mensalidade.',
  '11. loja bloqueada pela mensalidade não movimenta o caixa');
RESET ROLE;
DELETE FROM public.assinaturas WHERE tenant_id = :A;
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou101(teste.mov101('sangria', 10, repeat('m', 60)), NULL),
  '11. com a mensalidade em dia, o motivo no teto da janela passa');
RESET ROLE;
SELECT teste.conferir(teste.movimentos101(:A) = 1, '11. só a última entrou');
ROLLBACK;

-- 12. A trilha continua sem UPDATE nem DELETE para o app, e o servidor e o dono
-- do banco seguem livres. O token de servidor com o usuário do app não passa.
BEGIN;
SELECT teste.funcionarios101();
SELECT teste.caixa101(:A, 'true');
SELECT teste.como_funcionario101('gerente', :A, 'c1010000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.mov101('sangria', 350, 'Pagamento entregador João, 3 entregas');
SELECT teste.conferir(teste.linhas101($$UPDATE public.caixa_movimentos SET autorizado_por = 'Ana Admin'$$) = 0
                  AND teste.linhas101($$DELETE FROM public.caixa_movimentos$$) = 0,
  '12. o gerente não reescreve nem apaga um movimento');
RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object(
  'sub', 'c1010000-0000-0000-0000-00000000000a', 'role', 'service_role',
  'app_metadata', json_build_object('gastro_role', 'caixa', 'tenant_id', :A)
)::text, true);
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_do_gatilho101(teste.recusa101($$INSERT INTO public.caixa_movimentos (tipo, valor, motivo, autor)
                                                       VALUES ('sangria', 5000, 'sem senha', 'carla101')$$)),
  '12. com token de servidor e o usuário do app, a caixa não grava direto');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "service_role"}', true);
SET LOCAL ROLE service_role;
INSERT INTO public.caixa_movimentos (tenant_id, tipo, valor, motivo, autor) VALUES (:A, 'suprimento', 5, 'acerto do servidor', 'servidor');
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT teste.conferir(teste.linhas101($$INSERT INTO public.caixa_movimentos (tenant_id, tipo, valor, motivo, autor)
                                        VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'sangria', 7, 'correção do dono', 'dono')$$) = 1,
  '12. o dono do banco continua gravando direto na tabela');
SELECT teste.conferir(teste.movimentos101(:A) = 3, '12. o servidor também, e a sangria do gerente está lá');
ROLLBACK;

-- 13. Integração da rodada 208. O funcionário desligado não registra
-- movimento, nem abaixo do limite, enquanto o token dele ainda vale. E a linha
-- de tentativas existe desde a primeira conferência, também na que acerta:
-- é ela que faz chamadas ao mesmo tempo esperarem umas pelas outras.
BEGIN;
SELECT teste.funcionarios101();
SELECT teste.caixa101(:A, 'true');
UPDATE public.users SET active = false WHERE id = 10101;
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mov101('sangria', 10, 'troco') ->> 'erro' = '42501 Seu usuário não pode movimentar o dinheiro do caixa.',
  '13. a caixa desligada não registra sangria, nem abaixo do limite');
SELECT teste.conferir(teste.mov101('suprimento', 10, 'troco') ->> 'erro' = '42501 Seu usuário não pode movimentar o dinheiro do caixa.',
  '13. nem suprimento');
RESET ROLE;
SELECT teste.conferir(teste.movimentos101(:A) = 0, '13. nada entrou');
SELECT teste.como_funcionario101('gerente', :A, 'c1010000-0000-0000-0000-00000000000b'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.verificar101('senha-do-gil') = 'true', '13. o Gil confere a própria senha, sem falha antes');
RESET ROLE;
SELECT teste.conferir((SELECT falhas = 0 FROM public.senha_admin_tentativas WHERE auth_id = 'c1010000-0000-0000-0000-00000000000b'),
  '13. e a linha de tentativas dele já existe, com zero falhas');
ROLLBACK;

-- 14. Revisão de segurança da rodada 208. O funcionário rebaixado (garçom no
-- cadastro, token de caixa até renovar) não registra. E a senha que vem
-- numa sangria abaixo do limite do banco (a aba com um limite menor pede a
-- senha) é conferida: a errada é recusada e contada, a certa grava o dono.
BEGIN;
SELECT teste.funcionarios101();
SELECT teste.caixa101(:A, 'true', '1000');
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000c'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mov101('sangria', 10, 'troco') ->> 'erro' = '42501 Seu usuário não pode movimentar o dinheiro do caixa.',
  '14. a garçom com o token velho de caixa não registra sangria');
SELECT teste.conferir(teste.mov101('suprimento', 5000, 'troco') ->> 'erro' = '42501 Seu usuário não pode movimentar o dinheiro do caixa.',
  '14. nem suprimento');
RESET ROLE;
SELECT teste.como_funcionario101('caixa', :A, 'c1010000-0000-0000-0000-00000000000a'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_senha101(teste.mov101('sangria', 300, 'levado ao cofre', 'chute-qualquer'), 'senha_incorreta'),
  '14. abaixo do limite do banco, a senha errada que veio é recusada');
SELECT teste.conferir(teste.gravou101(teste.mov101('sangria', 300, 'levado ao cofre', 'senha-do-gil'), 'Gil Gerente'),
  '14. e a certa grava o dono dela como quem autorizou');
SELECT teste.conferir(teste.gravou101(teste.mov101('sangria', 300, 'levado ao cofre'), NULL),
  '14. sem senha, abaixo do limite, continua passando sem autorização');
RESET ROLE;
SELECT teste.conferir(teste.falhas101('c1010000-0000-0000-0000-00000000000a') = 1, '14. a senha errada ficou contada');
SELECT teste.conferir(teste.movimentos101(:A) = 2, '14. só as duas retiradas aceitas entraram');
ROLLBACK;
