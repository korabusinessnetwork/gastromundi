-- Cenários da 20270301 (rodada 230): a chave Pix do estabelecimento, usada no
-- QR Code com o valor certo do caixa e do celular.
--
-- O RISCO: quem troca a chave desvia o dinheiro. A tabela config aceita escrita
-- de gerente em qualquer chave (config_write_gerente_admin), então a chave mora
-- em tabela própria, só o administrador ativo grava, só pelas funções, e cada
-- troca fica registrada com quem e quando.
--
-- O que se confere aqui:
--   1. o administrador cadastra, troca e remove; a chave fica como vai para o QR
--      Code; cada mudança deixa uma linha com o antes, o depois, quem e quando;
--      salvar sem mudar nada não cria linha;
--   2. gerente, caixa, garçom, visitante, administrador desligado, rebaixado,
--      de outra loja e sem cadastro não mudam a chave nem pela função;
--   3. a conferência por tipo é a mesma da tela (chavePix.test.js): as mesmas
--      chaves aceitas, com o mesmo texto guardado, e as mesmas recusadas;
--   4. nome e cidade fora do formato são recusados;
--   5. ninguém grava direto nas duas tabelas (INSERT, UPDATE, DELETE, upsert),
--      nem o administrador, e o registro das trocas não se apaga nem se muda;
--   6. quem recebe dinheiro lê a chave; o garçom e o visitante não; o registro
--      das trocas é só do administrador; a loja B não lê nem muda nada da A,
--      nem com uma regra de acesso aberta por engano (a RESTRICTIVE segura);
--   7. com a mensalidade vencida, não muda;
--   8. duas trocas ao mesmo tempo passam uma de cada vez, e o "antes" da segunda
--      é o "depois" da primeira.
-- A 20270301 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set ANA '''c1300000-0000-0000-0000-00000000000a'''
\set GIL '''c1300000-0000-0000-0000-00000000000b'''
\set CARLA '''c1300000-0000-0000-0000-00000000000c'''
\set GABI '''c1300000-0000-0000-0000-00000000000d'''
\set IVO '''c1300000-0000-0000-0000-00000000000e'''
\set BETO '''c1300000-0000-0000-0000-00000000000f'''
\set RUI '''c1300000-0000-0000-0000-000000000010'''

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como_funcionario130(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- As funções como quem está logado: o json, ou {"erro": "SQLSTATE mensagem"}.
CREATE OR REPLACE FUNCTION teste.salvar130(p_tipo text, p_chave text, p_nome text DEFAULT 'Cantina A', p_cidade text DEFAULT 'Sao Paulo') RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.salvar_chave_pix(p_tipo, p_chave, p_nome, p_cidade)::jsonb;
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
CREATE OR REPLACE FUNCTION teste.remover130() RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.remover_chave_pix()::jsonb;
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
-- Executa como quem chama: quantas linhas pegou, ou "SQLSTATE mensagem".
CREATE OR REPLACE FUNCTION teste.tenta130(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_linhas integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  RETURN v_linhas::text;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
GRANT EXECUTE ON FUNCTION teste.como_funcionario130(text, uuid, uuid), teste.salvar130(text, text, text, text),
  teste.remover130(), teste.tenta130(text) TO anon, authenticated;

-- Loja A: Ana (admin), Gil (gerente), Carla (caixa), Gabi (garçom), Ivo (admin
-- desligado) e Rui (era admin, virou caixa, com o token antigo ainda valendo).
-- Loja B: Beto (admin).
CREATE OR REPLACE FUNCTION teste.funcionarios130() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email) VALUES
    ('c1300000-0000-0000-0000-00000000000a', 'ana130@loja.test'),
    ('c1300000-0000-0000-0000-00000000000b', 'gil130@loja.test'),
    ('c1300000-0000-0000-0000-00000000000c', 'carla130@loja.test'),
    ('c1300000-0000-0000-0000-00000000000d', 'gabi130@loja.test'),
    ('c1300000-0000-0000-0000-00000000000e', 'ivo130@loja.test'),
    ('c1300000-0000-0000-0000-00000000000f', 'beto130@loja.test'),
    ('c1300000-0000-0000-0000-000000000010', 'rui130@loja.test');
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id) VALUES
    (13001, 'Ana Administradora', 'ana130', 'admin', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1300000-0000-0000-0000-00000000000a'),
    (13002, 'Gil Gerente', 'gil130', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1300000-0000-0000-0000-00000000000b'),
    (13003, 'Carla do Caixa', 'carla130', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1300000-0000-0000-0000-00000000000c'),
    (13004, 'Gabi Garçom', 'gabi130', 'garcom', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1300000-0000-0000-0000-00000000000d'),
    (13005, 'Ivo Desligado', 'ivo130', 'admin', false, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1300000-0000-0000-0000-00000000000e'),
    (13006, 'Beto da Loja B', 'beto130', 'admin', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1300000-0000-0000-0000-00000000000f'),
    (13007, 'Rui Rebaixado', 'rui130', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1300000-0000-0000-0000-000000000010');
$$;

-- 1. Cadastrar, trocar, salvar sem mudar e remover, com o registro de cada uma.
BEGIN;
SELECT teste.funcionarios130();
SELECT teste.como_funcionario130('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.salvar130('cnpj', '11.222.333/0001-81') ->> 'mudou' = 'true',
  '1. o administrador cadastra a chave Pix');
SELECT teste.conferir((SELECT count(*) = 1 AND min(tipo) = 'cnpj' AND min(chave) = '11222333000181' AND min(nome) = 'Cantina A'
                              AND min(cidade) = 'Sao Paulo' AND bool_and(tenant_id = :A) FROM public.chave_pix),
  '1. a chave fica guardada como vai para o QR Code, no estabelecimento do login');
SELECT teste.conferir(teste.salvar130('cnpj', '11222333000181') ->> 'mudou' = 'false',
  '1. salvar de novo a mesma chave não é troca');
SELECT teste.conferir(teste.salvar130('aleatoria', '123E4567-E12B-12D1-A456-426655440000', 'Cantina A', 'Sao Paulo') ->> 'mudou' = 'true',
  '1. o administrador troca a chave');
SELECT teste.conferir((SELECT count(*) = 1 AND min(chave) = '123e4567-e12b-12d1-a456-426655440000' FROM public.chave_pix),
  '1. o estabelecimento tem uma chave só, a nova');
SELECT teste.conferir(teste.remover130() ->> 'removida' = 'true', '1. o administrador remove a chave');
SELECT teste.conferir(teste.remover130() ->> 'removida' = 'false', '1. remover sem chave não é mudança');
SELECT teste.conferir((SELECT count(*) = 0 FROM public.chave_pix), '1. sem chave, o caixa volta a ser como antes');
SELECT teste.conferir((SELECT array_agg(acao ORDER BY id) = ARRAY['cadastrou', 'trocou', 'removeu'] FROM public.chave_pix_trocas),
  '1. cada mudança deixou uma linha no registro, e só as mudanças');
SELECT teste.conferir((SELECT bool_and(quem = 'ana130' AND quem_nome = 'Ana Administradora' AND quem_auth = :ANA AND quando = now()) FROM public.chave_pix_trocas),
  '1. o registro diz quem mudou, pelo login, e quando, pela hora do servidor');
-- O nome e o usuário gravados são texto da hora, e o administrador muda os
-- próprios. A tela acha a conta pelo login gravado, com o cadastro de hoje.
UPDATE public.users SET name = 'Beto Lima', username = 'beto130b' WHERE auth_id = :ANA;
SELECT teste.conferir((SELECT count(*) = 3 AND bool_and(t.quem_nome = 'Ana Administradora' AND u.name = 'Beto Lima' AND u.username = 'beto130b')
                         FROM public.chave_pix_trocas t JOIN public.users u ON u.auth_id = t.quem_auth),
  '1. e a conta de quem mudou continua achada depois de trocar o próprio nome e o próprio usuário');
SELECT teste.conferir((SELECT chave_antes = '11222333000181' AND tipo_antes = 'cnpj' AND nome_antes = 'Cantina A'
                              AND chave = '123e4567-e12b-12d1-a456-426655440000' AND tipo = 'aleatoria'
                         FROM public.chave_pix_trocas WHERE acao = 'trocou'),
  '1. a troca guarda a chave de antes e a de depois');
SELECT teste.conferir((SELECT chave IS NULL AND chave_antes = '123e4567-e12b-12d1-a456-426655440000' FROM public.chave_pix_trocas WHERE acao = 'removeu'),
  '1. a remoção guarda a chave que saiu');
RESET ROLE;
ROLLBACK;

-- 2. Quem não pode mudar a chave.
BEGIN;
SELECT teste.funcionarios130();
SELECT teste.como_funcionario130('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.salvar130('cnpj', '11.222.333/0001-81') ->> 'mudou' = 'true', '2. a loja A tem a chave da Ana');
RESET ROLE;
CREATE OR REPLACE FUNCTION teste.barrado130(p_resposta jsonb) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_resposta ->> 'erro' = '42501 Só o administrador pode cadastrar ou trocar a chave Pix.';
$$;
GRANT EXECUTE ON FUNCTION teste.barrado130(jsonb) TO anon, authenticated;
SELECT teste.como_funcionario130('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.barrado130(teste.salvar130('cpf', '52998224725')) AND teste.barrado130(teste.remover130()), '2. o gerente não troca nem remove a chave');
SELECT teste.conferir(teste.tenta130($q$ INSERT INTO public.config (key, value) VALUES ('algo130', '1') $q$) = '1',
  '2. (e a config, que o gerente grava em qualquer chave, não serviria para guardar a chave Pix)');
RESET ROLE;
SELECT teste.como_funcionario130('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.barrado130(teste.salvar130('cpf', '52998224725')) AND teste.barrado130(teste.remover130()), '2. a caixa não troca nem remove a chave');
RESET ROLE;
SELECT teste.como_funcionario130('garcom', :A, :GABI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.barrado130(teste.salvar130('cpf', '52998224725')) AND teste.barrado130(teste.remover130()), '2. a garçom não troca nem remove a chave');
RESET ROLE;
SELECT teste.como_funcionario130('admin', :A, :IVO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.barrado130(teste.salvar130('cpf', '52998224725')) AND teste.barrado130(teste.remover130()), '2. o administrador desligado, com o token ainda valendo, não muda');
RESET ROLE;
SELECT teste.como_funcionario130('admin', :A, :RUI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.barrado130(teste.salvar130('cpf', '52998224725')) AND teste.barrado130(teste.remover130()), '2. o administrador que virou caixa, com o token antigo, não muda');
RESET ROLE;
SELECT teste.como_funcionario130('gerente', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.barrado130(teste.salvar130('cpf', '52998224725')), '2. o cargo do token também conta: só o cadastro de administrador não basta');
RESET ROLE;
SELECT teste.como_funcionario130('admin', :A, :BETO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.barrado130(teste.salvar130('cpf', '52998224725')) AND teste.barrado130(teste.remover130()), '2. o administrador da loja B não muda a chave da loja A');
RESET ROLE;
SELECT teste.como_funcionario130('admin', :A, gen_random_uuid()); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.barrado130(teste.salvar130('cpf', '52998224725')), '2. o login sem cadastro no estabelecimento não muda');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(teste.salvar130('cpf', '52998224725') ->> 'erro' LIKE '42501 permission denied%' AND teste.remover130() ->> 'erro' LIKE '42501 permission denied%',
  '2. o visitante nem executa as funções');
RESET ROLE;
SELECT teste.como_funcionario130('admin', NULL, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.barrado130(teste.salvar130('cpf', '52998224725')), '2. o login sem estabelecimento no token não muda');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1 AND min(chave) = '11222333000181' FROM public.chave_pix)
                  AND (SELECT count(*) = 1 FROM public.chave_pix_trocas),
  '2. depois de todas as recusas, a chave é a mesma e o registro não ganhou linha');
ROLLBACK;

-- 3. A conferência por tipo: a mesma tabela de src/features/caixa/regras/chavePix.test.js.
BEGIN;
SELECT teste.funcionarios130();
SELECT teste.como_funcionario130('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.salvar130(t.tipo, t.bruto) ->> 'chave' = t.chave, '3. aceita ' || t.tipo || ' ' || t.bruto)
  FROM (VALUES
    ('cpf', '529.982.247-25', '52998224725'),
    ('cpf', ' 52998224725 ', '52998224725'),
    ('cnpj', '11.222.333/0001-81', '11222333000181'),
    ('telefone', '(11) 91234-5678', '+5511912345678'),
    ('telefone', '+55 11 91234-5678', '+5511912345678'),
    ('telefone', '5511912345678', '+5511912345678'),
    ('telefone', '55 99123-4567', '+5555991234567'),
    ('email', 'Financeiro@Cantina.com.br', 'financeiro@cantina.com.br'),
    ('aleatoria', '123E4567-E12B-12D1-A456-426655440000', '123e4567-e12b-12d1-a456-426655440000')
  ) AS t(tipo, bruto, chave);
SELECT teste.conferir(teste.salvar130(t.tipo, t.bruto) ->> 'erro' = '22023 Esta chave Pix não está certa, confira e tente de novo.',
                      '3. recusa ' || coalesce(t.tipo, 'sem tipo') || ' ' || coalesce(left(t.bruto, 40), 'sem chave'))
  FROM (VALUES
    ('cpf', '529.982.247-24'), ('cpf', '111.111.111-11'), ('cpf', '5299822472'), ('cpf', 'cpf 52998224725'),
    ('cnpj', '11.222.333/0001-82'), ('cnpj', '00.000.000/0000-00'), ('cnpj', '12.ABC.345/01DE-35'),
    ('telefone', '1234-5678'), ('telefone', '(11) 1234-5678'), ('telefone', '+1 11 91234-5678'), ('telefone', '(01) 91234-5678'),
    ('email', 'financeiro'), ('email', 'a@b'), ('email', 'a b@cantina.com'), ('email', '<a>@cantina.com'),
    ('email', repeat('a', 70) || '@exemplo.com'),
    ('aleatoria', '123e4567e12b12d1a456426655440000'), ('aleatoria', '123e4567-e12b-12d1-a456-42665544000z'),
    ('aleatoria', ''), ('inventado', '52998224725'), (NULL, '52998224725'), ('cpf', NULL)
  ) AS t(tipo, bruto);
RESET ROLE;
ROLLBACK;

-- 4. Nome e cidade: o texto que vai no QR Code, sem acento e no tamanho.
BEGIN;
SELECT teste.funcionarios130();
SELECT teste.como_funcionario130('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.salvar130('cpf', '52998224725', t.nome, t.cidade) ->> 'erro' LIKE '22023 ' || t.frase, '4. recusa ' || t.caso)
  FROM (VALUES
    ('nome vazio', '   ', 'Sao Paulo', 'Digite o nome%'), ('nome nulo', NULL, 'Sao Paulo', 'Digite o nome%'),
    ('nome com acento', 'Cantina da Praça', 'Sao Paulo', 'Digite o nome%'), ('nome comprido', repeat('a', 26), 'Sao Paulo', 'Digite o nome%'),
    ('nome com quebra de linha', E'Cantina\nA', 'Sao Paulo', 'Digite o nome%'),
    ('cidade vazia', 'Cantina A', '', 'Digite a cidade%'), ('cidade comprida', 'Cantina A', repeat('a', 16), 'Digite a cidade%'),
    ('cidade com acento', 'Cantina A', 'São Paulo', 'Digite a cidade%')
  ) AS t(caso, nome, cidade, frase);
SELECT teste.conferir(teste.salvar130('cpf', '52998224725', ' ' || repeat('a', 25) || ' ', repeat('b', 15)) ->> 'nome' = repeat('a', 25),
  '4. aceita o nome de 25 e a cidade de 15 letras, sem os espaços das pontas');
RESET ROLE;
ROLLBACK;

-- 5. Ninguém grava direto, nem o administrador.
BEGIN;
SELECT teste.funcionarios130();
SELECT teste.como_funcionario130('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.salvar130('cnpj', '11.222.333/0001-81') ->> 'mudou' = 'true', '5. a loja A tem a chave da Ana');
SELECT teste.conferir(teste.tenta130(t.comando) LIKE '42501 permission denied%', '5. o administrador não grava direto: ' || t.caso)
  FROM (VALUES
    ('trocar a chave', $q$ UPDATE public.chave_pix SET chave = '52998224725', tipo = 'cpf' $q$),
    ('apagar a chave', $q$ DELETE FROM public.chave_pix $q$),
    ('cadastrar a chave', $q$ INSERT INTO public.chave_pix (tenant_id, tipo, chave, nome, cidade) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'cpf', '52998224725', 'X', 'Y') $q$),
    ('apagar o registro', $q$ DELETE FROM public.chave_pix_trocas $q$),
    ('mudar o registro', $q$ UPDATE public.chave_pix_trocas SET quem = 'outro' $q$),
    ('inventar registro', $q$ INSERT INTO public.chave_pix_trocas (tenant_id, acao, quem, quem_nome) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'removeu', 'gil130', 'Gil') $q$),
    ('esvaziar o registro', $q$ TRUNCATE public.chave_pix_trocas $q$)
  ) AS t(caso, comando);
SELECT teste.conferir(teste.tenta130($q$ SELECT public.chave_pix_quem_troca() $q$) LIKE '42501 permission denied%',
  '5. a função de apoio não é chamada de fora');
RESET ROLE;
SELECT teste.conferir(NOT has_table_privilege('service_role', 'public.chave_pix', 'INSERT, UPDATE, DELETE')
                  AND NOT has_table_privilege('service_role', 'public.chave_pix_trocas', 'INSERT, UPDATE, DELETE'), '5. nem o servidor grava direto');
-- O formato também é cobrado na tabela, para quem grava como dono do banco.
SELECT teste.conferir(teste.tenta130($q$ UPDATE public.chave_pix SET chave = 'qualquer coisa' $q$) LIKE '23514 %', '5. a tabela recusa chave fora do formato');
SELECT teste.conferir(teste.tenta130($q$ UPDATE public.chave_pix SET nome = 'Praça' $q$) LIKE '23514 %', '5. a tabela recusa nome com acento');
ROLLBACK;

-- 6. Quem lê.
BEGIN;
SELECT teste.funcionarios130();
SELECT teste.como_funcionario130('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.salvar130('cnpj', '11.222.333/0001-81') ->> 'mudou' = 'true', '6. a loja A tem a chave dela');
RESET ROLE;
SELECT teste.como_funcionario130('admin', :B, :BETO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.salvar130('cpf', '529.982.247-25', 'Loja B', 'Recife') ->> 'mudou' = 'true', '6. a loja B tem a dela');
SELECT teste.conferir((SELECT count(*) = 1 AND min(chave) = '52998224725' FROM public.chave_pix)
                  AND (SELECT count(*) = 1 AND min(quem) = 'beto130' FROM public.chave_pix_trocas),
  '6. a loja B lê só a chave e o registro dela');
RESET ROLE;
SELECT teste.como_funcionario130('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) = 1 AND min(chave) = '11222333000181' FROM public.chave_pix), '6. a caixa lê a chave do estabelecimento dela, para cobrar');
SELECT teste.conferir((SELECT count(*) = 0 FROM public.chave_pix_trocas), '6. a caixa não lê o registro das trocas');
RESET ROLE;
SELECT teste.como_funcionario130('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) = 1 FROM public.chave_pix) AND (SELECT count(*) = 0 FROM public.chave_pix_trocas), '6. o gerente lê a chave, e não o registro das trocas');
RESET ROLE;
SELECT teste.como_funcionario130('garcom', :A, :GABI); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) = 0 FROM public.chave_pix) AND (SELECT count(*) = 0 FROM public.chave_pix_trocas), '6. a garçom, que não registra venda, não lê a chave');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(teste.tenta130('SELECT * FROM public.chave_pix') LIKE '42501 %' AND teste.tenta130('SELECT * FROM public.chave_pix_trocas') LIKE '42501 %',
  '6. o visitante não lê nenhuma das duas');
RESET ROLE;
-- Uma regra de acesso aberta por engano no futuro não vira vazamento.
CREATE POLICY teste_aberta130 ON public.chave_pix FOR SELECT USING (true);
CREATE POLICY teste_aberta130 ON public.chave_pix_trocas FOR SELECT USING (true);
SELECT teste.como_funcionario130('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT bool_and(tenant_id = :A) AND count(*) = 1 FROM public.chave_pix) AND (SELECT bool_and(tenant_id = :A) FROM public.chave_pix_trocas),
  '6. nem com uma regra aberta por engano a loja A lê a da B (a trava por estabelecimento segura)');
RESET ROLE;
ROLLBACK;

-- 7. Mensalidade vencida.
BEGIN;
SELECT teste.funcionarios130();
INSERT INTO public.assinaturas (tenant_id, status, data_vencimento) VALUES (:A, 'cancelado', current_date - 90)
  ON CONFLICT (tenant_id) DO UPDATE SET status = 'cancelado', data_vencimento = current_date - 90;
SELECT teste.como_funcionario130('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.salvar130('cpf', '52998224725') ->> 'erro' = '42501 O estabelecimento está bloqueado pela mensalidade.'
                  AND teste.remover130() ->> 'erro' = '42501 O estabelecimento está bloqueado pela mensalidade.',
  '7. com a mensalidade vencida, não muda a chave');
RESET ROLE;
ROLLBACK;

-- 8. Duas trocas ao mesmo tempo, em conexões separadas (dblink).
CREATE EXTENSION IF NOT EXISTS dblink WITH SCHEMA teste;
SELECT teste.funcionarios130();
SELECT set_config('teste.conexao130', format('dbname=%s host=%s port=%s user=postgres', current_database(),
  split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port')), false);
SELECT teste.dblink_connect('um130', current_setting('teste.conexao130')), teste.dblink_connect('dois130', current_setting('teste.conexao130'));
SELECT teste.dblink_exec(c, $q$ BEGIN; SET LOCAL statement_timeout = '15s'; DO $d$ BEGIN PERFORM teste.como_funcionario130('admin', 'aaaaaaaa-0000-0000-0000-000000000001', 'c1300000-0000-0000-0000-00000000000a'); END $d$; SET LOCAL ROLE authenticated $q$)
  FROM (VALUES ('um130'), ('dois130')) AS t(c);
SELECT teste.conferir((SELECT r ->> 'mudou' = 'true' FROM teste.dblink('um130', $q$ SELECT teste.salvar130('cnpj', '11.222.333/0001-81') $q$) AS t(r jsonb)), '8. a primeira cadastra e ainda não terminou');
SELECT teste.dblink_send_query('dois130', $q$ SELECT teste.salvar130('cpf', '529.982.247-25') $q$);
SELECT pg_sleep(0.5);
SELECT teste.conferir(teste.dblink_is_busy('dois130') = 1, '8. a segunda espera a primeira');
SELECT teste.dblink_exec('um130', 'COMMIT');
SELECT teste.conferir((SELECT r ->> 'mudou' = 'true' FROM teste.dblink_get_result('dois130') AS t(r jsonb)), '8. a segunda entra depois');
SELECT count(*) FROM teste.dblink_get_result('dois130') AS t(r jsonb);
SELECT teste.dblink_exec('dois130', 'COMMIT');
SELECT teste.conferir((SELECT array_agg(acao || ' ' || coalesce(chave_antes, 'nada') || ' ' || chave ORDER BY id)
                              = ARRAY['cadastrou nada 11222333000181', 'trocou 11222333000181 52998224725']
                         FROM public.chave_pix_trocas WHERE tenant_id = :A),
  '8. o antes da segunda é o depois da primeira: o registro não perde nenhuma chave');
SELECT teste.dblink_disconnect('um130'), teste.dblink_disconnect('dois130');

-- Limpeza: o bloco 8 gravou de verdade.
DELETE FROM public.chave_pix WHERE tenant_id = :A;
DELETE FROM public.chave_pix_trocas WHERE tenant_id = :A;
DELETE FROM public.users WHERE id BETWEEN 13001 AND 13007;
DELETE FROM auth.users WHERE id::text LIKE 'c1300000-%';
