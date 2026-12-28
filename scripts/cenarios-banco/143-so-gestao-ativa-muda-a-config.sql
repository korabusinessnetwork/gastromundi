-- Cenários da 20270313 (rodada 253, TD060): só gerente e administrador ativos no
-- cadastro mudam a configuração do estabelecimento (a tabela config).
--
-- O DEFEITO: a regra config_write_gerente_admin olha só o cargo do token, que
-- vale por até uma hora depois de a pessoa ser desligada ou rebaixada. Nesse
-- tempo ela aumentava o limite de retirada sem senha (limite_sangria), o valor
-- ficava gravado, e depois, já como caixa, tirava dinheiro sem a senha do gerente.
--
-- O que se confere aqui:
--   1. o administrador e o gerente ativos continuam gravando toda chave que o
--      app grava, e mudam e apagam;
--   2. o rebaixado e o desligado, administrador ou gerente, com o token antigo,
--      não criam, não mudam nem apagam chave nenhuma, e continuam lendo;
--   3. o caso inteiro, do rebaixamento à retirada sem senha, e a prova de que
--      são estas travas que seguram;
--   4. a caixa ativa grava só o endereço da Ponte, a desligada nem ele, e os
--      outros cargos, o visitante e a outra loja continuam de fora;
--   5. com o token em dia, ninguém perde nada: com e sem as travas, as mesmas
--      pessoas gravam as mesmas chaves;
--   6. as funções do banco e o servidor: abrir e fechar o caixa, a chave Pix, o
--      provisionamento, o cadastro pelo site e o apagamento de um estabelecimento;
--   7. a mensalidade bloqueada continua bloqueando;
--   8. a trava não vale para o super-admin;
--   9. quem salva no mesmo instante em que é rebaixado não grava.
-- A 20270313 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set ANA '''c1430000-0000-0000-0000-000000000001'''
\set GIL '''c1430000-0000-0000-0000-000000000002'''
\set CARLA '''c1430000-0000-0000-0000-000000000003'''
\set GABI '''c1430000-0000-0000-0000-000000000004'''
\set RUI '''c1430000-0000-0000-0000-000000000005'''
\set IVO '''c1430000-0000-0000-0000-000000000006'''
\set RITA '''c1430000-0000-0000-0000-000000000007'''
\set UGO '''c1430000-0000-0000-0000-000000000008'''
\set CAIO '''c1430000-0000-0000-0000-000000000009'''
\set TEO '''c1430000-0000-0000-0000-000000000010'''
\set BETO '''c1430000-0000-0000-0000-000000000011'''
\set NINGUEM '''c1430000-0000-0000-0000-000000000012'''
\set KORA '''c1430000-0000-0000-0000-000000000013'''
\set DONA '''c1430000-0000-0000-0000-000000000014'''

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como_funcionario143(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
CREATE OR REPLACE FUNCTION teste.como_servidor143() RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', '{"role": "service_role"}', true);
$$;
-- Executa como quem chama: quantas linhas pegou, ou "SQLSTATE mensagem".
CREATE OR REPLACE FUNCTION teste.tenta143(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_linhas integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  RETURN v_linhas::text;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- true se o banco recusou: erro de permissão, ou nenhuma linha.
CREATE OR REPLACE FUNCTION teste.recusado143(p_sql text) RETURNS boolean LANGUAGE sql AS $$
  SELECT r = '0' OR r LIKE '42501 %' FROM teste.tenta143(p_sql) AS r;
$$;
-- A gravação do app (gravarChaveConfig): um upsert, sem dizer o estabelecimento.
CREATE OR REPLACE FUNCTION teste.grava143(p_chave text, p_valor jsonb) RETURNS text LANGUAGE sql AS $$
  SELECT teste.tenta143(format($q$ INSERT INTO public.config (key, value) VALUES (%L, %L)
                                   ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value $q$, p_chave, p_valor));
$$;
-- Quem não pode é recusado nos três comandos e no upsert, na chave que existe
-- (limite_sangria) e na que não existe.
CREATE OR REPLACE FUNCTION teste.fechada143() RETURNS boolean LANGUAGE sql AS $$
  SELECT teste.recusado143($q$ UPDATE public.config SET value = '999999' WHERE key = 'limite_sangria' $q$)
     AND teste.recusado143($q$ INSERT INTO public.config (key, value) VALUES ('nova143', '1') $q$)
     AND teste.recusado143($q$ DELETE FROM public.config WHERE key = 'limite_sangria' $q$)
     AND teste.grava143('limite_sangria', '999999') LIKE '42501 %'
     AND teste.grava143('nova143', '1') LIKE '42501 %';
$$;
-- O token que este login recebe na próxima renovação, pelo gancho de verdade.
CREATE OR REPLACE FUNCTION teste.token_em_dia143(p_sub uuid) RETURNS void LANGUAGE sql SECURITY DEFINER AS $$
  SELECT set_config('request.jwt.claims',
    (public.custom_access_token_hook(jsonb_build_object('user_id', p_sub, 'claims',
       jsonb_build_object('sub', p_sub, 'role', 'authenticated', 'app_metadata', '{}'::jsonb))) -> 'claims')::text, true);
$$;
GRANT USAGE ON SCHEMA teste TO service_role;
GRANT EXECUTE ON FUNCTION teste.conferir(boolean, text) TO service_role;
GRANT EXECUTE ON FUNCTION teste.como_funcionario143(text, uuid, uuid), teste.como_servidor143(), teste.tenta143(text),
  teste.recusado143(text), teste.grava143(text, jsonb), teste.fechada143(), teste.token_em_dia143(uuid) TO anon, authenticated, service_role;

-- Loja A: Ana (admin), Gil (gerente), Carla (caixa), Gabi (garçom), Rui (era
-- admin, virou caixa), Ivo (admin desligado), Rita (era gerente, virou caixa),
-- Ugo (gerente desligado), Caio (caixa desligado) e Téo (era caixa, virou
-- garçom). Loja B: Beto (admin).
CREATE OR REPLACE FUNCTION teste.funcionarios143() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email)
  SELECT ('c1430000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'pessoa' || n || '.143@loja.test' FROM generate_series(1, 11) n;
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id)
  SELECT 14300 + p.n, p.nome, p.usuario, p.cargo, p.ativo,
         CASE WHEN p.n = 11 THEN 'bbbbbbbb-0000-0000-0000-000000000002' ELSE 'aaaaaaaa-0000-0000-0000-000000000001' END::uuid,
         ('c1430000-0000-0000-0000-' || lpad(p.n::text, 12, '0'))::uuid
    FROM (VALUES
      (1, 'Ana Administradora', 'ana143', 'admin', true),
      (2, 'Gil Gerente', 'gil143', 'gerente', true),
      (3, 'Carla do Caixa', 'carla143', 'caixa', true),
      (4, 'Gabi Garçom', 'gabi143', 'garcom', true),
      (5, 'Rui Rebaixado', 'rui143', 'caixa', true),
      (6, 'Ivo Desligado', 'ivo143', 'admin', false),
      (7, 'Rita Rebaixada', 'rita143', 'caixa', true),
      (8, 'Ugo Desligado', 'ugo143', 'gerente', false),
      (9, 'Caio Desligado', 'caio143', 'caixa', false),
      (10, 'Téo Virou Garçom', 'teo143', 'garcom', true),
      (11, 'Beto da Loja B', 'beto143', 'admin', true)) AS p(n, nome, usuario, cargo, ativo);
$$;
-- A configuração das duas lojas, gravada pelo dono do banco: caixa aberto agora,
-- com R$ 5.000,00 de fundo e R$ 200,00 de limite sem senha.
CREATE OR REPLACE FUNCTION teste.config143() RETURNS void LANGUAGE sql AS $$
  DELETE FROM public.config WHERE tenant_id IN ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002');
  INSERT INTO public.config (tenant_id, key, value)
  SELECT t.id::uuid, c.k, c.v
    FROM (VALUES ('aaaaaaaa-0000-0000-0000-000000000001'), ('bbbbbbbb-0000-0000-0000-000000000002')) AS t(id),
         (VALUES ('limite_sangria', '200'::jsonb), ('caixa_aberto', 'true'), ('fundo_atual', '5000'), ('ponte_endereco', '"http://192.168.0.9:7070/palm"'),
                 ('sessao_aberta_em', to_jsonb(to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')))) AS c(k, v);
$$;
-- O valor de uma chave na loja A, lido pelo dono do banco.
CREATE OR REPLACE FUNCTION teste.valor143(p_chave text) RETURNS jsonb LANGUAGE sql SECURITY DEFINER AS $$
  SELECT value FROM public.config WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001' AND key = p_chave;
$$;
CREATE OR REPLACE FUNCTION teste.sem_travas143() RETURNS void LANGUAGE sql AS $$
  DROP POLICY IF EXISTS config_insert_so_gestao_ativa ON public.config;
  DROP POLICY IF EXISTS config_update_so_gestao_ativa ON public.config;
  DROP POLICY IF EXISTS config_delete_so_gestao_ativa ON public.config;
$$;
GRANT EXECUTE ON FUNCTION teste.valor143(text) TO anon, authenticated, service_role;

-- 1. O administrador e o gerente ativos. As chaves são as que o app grava hoje.
CREATE OR REPLACE FUNCTION teste.chaves143() RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY['meios_pagamento', 'metodos_custom', 'metodos_tef', 'taxa_servico', 'taxa_servico_percentual', 'modo_pdv', 'dias_alerta_validade',
               'limite_sangria', 'ponte_endereco', 'ponte_local_ativa', 'primeiros_passos_equipe_pulada', 'config_impressao', 'categorias_extra',
               'fichas_tecnicas', 'fornecedores', 'compras', 'impostos', 'meta_faturamento_mensal', 'cmv_maximo', 'fundo_atual', 'caixa_aberto', 'sessao_aberta_em'];
$$;
GRANT EXECUTE ON FUNCTION teste.chaves143() TO anon, authenticated, service_role;
BEGIN;
SELECT teste.funcionarios143(); SELECT teste.config143();
SELECT teste.como_funcionario143('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT bool_and(teste.grava143(c, '"da ana"') = '1') FROM unnest(teste.chaves143()) c), '1. a administradora ativa grava todas as chaves que o app grava');
SELECT teste.conferir(teste.tenta143($q$ UPDATE public.config SET value = '300' WHERE key = 'limite_sangria' $q$) = '1' AND teste.valor143('limite_sangria') = '300',
  '1. muda o limite de retirada sem senha');
SELECT teste.conferir(teste.tenta143($q$ DELETE FROM public.config WHERE key = 'cmv_maximo' $q$) = '1', '1. e apaga uma chave');
RESET ROLE;
SELECT teste.como_funcionario143('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT bool_and(teste.grava143(c, '"do gil"') = '1') FROM unnest(teste.chaves143()) c), '1. o gerente ativo também grava todas');
SELECT teste.conferir(teste.tenta143($q$ UPDATE public.config SET value = '250' WHERE key = 'limite_sangria' $q$) = '1' AND teste.valor143('limite_sangria') = '250'
                  AND teste.tenta143($q$ DELETE FROM public.config WHERE key = 'cmv_maximo' $q$) = '1', '1. muda e apaga');
RESET ROLE;
SELECT teste.conferir((SELECT bool_and(value <> '"do gil"' AND value <> '"da ana"') FROM public.config WHERE tenant_id = :B), '1. e nada disso chega à loja B');
ROLLBACK;

-- 2. Os quatro que perderam o cargo, com o token antigo ainda valendo.
BEGIN;
SELECT teste.funcionarios143(); SELECT teste.config143();
SELECT teste.como_funcionario143('gerente', :A, :RITA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.grava143('limite_sangria', '999999') LIKE '42501 %', '2. a gerente rebaixada não muda o limite de retirada sem senha (o defeito)');
SELECT teste.conferir(teste.fechada143(), '2. nem cria, muda ou apaga outra chave');
SELECT teste.conferir((SELECT count(*) = 5 FROM public.config), '2. e continua lendo a configuração, que o app precisa para abrir');
RESET ROLE;
SELECT teste.como_funcionario143('gerente', :A, :UGO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.grava143('limite_sangria', '999999') LIKE '42501 %', '2. o gerente desligado não muda o limite (o defeito)');
SELECT teste.conferir(teste.fechada143() AND teste.recusado143($q$ UPDATE public.config SET value = '"outro"' WHERE key = 'ponte_endereco' $q$), '2. nem outra chave, nem o endereço da Ponte');
RESET ROLE;
SELECT teste.como_funcionario143('admin', :A, :RUI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.grava143('limite_sangria', '999999') LIKE '42501 %', '2. o administrador rebaixado não muda o limite (o defeito)');
SELECT teste.conferir(teste.fechada143(), '2. nem cria, muda ou apaga outra chave');
RESET ROLE;
SELECT teste.como_funcionario143('admin', :A, :IVO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.grava143('limite_sangria', '999999') LIKE '42501 %', '2. o administrador desligado não muda o limite (o defeito)');
SELECT teste.conferir(teste.fechada143() AND teste.recusado143($q$ UPDATE public.config SET value = '"outro"' WHERE key = 'ponte_endereco' $q$), '2. nem outra chave, nem o endereço da Ponte');
RESET ROLE;
SELECT teste.conferir(teste.valor143('limite_sangria') = '200' AND teste.valor143('nova143') IS NULL AND (SELECT count(*) = 5 FROM public.config WHERE tenant_id = :A),
  '2. depois de tudo isso, a configuração está como a gestão deixou');
ROLLBACK;

-- 3. O caso inteiro: a gerente salva, é rebaixada, tenta aumentar o limite com o
-- token antigo, e com o token de caixa tenta tirar o dinheiro.
CREATE OR REPLACE FUNCTION teste.retira143(p_valor numeric) RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.registrar_movimento_caixa('sangria', p_valor, 'levado ao cofre')::jsonb;
$$;
GRANT EXECUTE ON FUNCTION teste.retira143(numeric) TO authenticated;
BEGIN;
SELECT teste.funcionarios143(); SELECT teste.config143();
UPDATE public.users SET role = 'gerente' WHERE id = 14307;
SELECT teste.como_funcionario143('gerente', :A, :RITA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.grava143('limite_sangria', '250') = '1', '3. a Rita, ainda gerente, salva o limite');
RESET ROLE;
SELECT teste.como_funcionario143('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta143($q$ UPDATE public.users SET role = 'caixa' WHERE id = 14307 $q$) = '1', '3. a administradora a rebaixa para caixa');
RESET ROLE;
SELECT teste.como_funcionario143('gerente', :A, :RITA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.grava143('limite_sangria', '999999') LIKE '42501 %', '3. com o token antigo ela não aumenta mais o limite');
RESET ROLE;
SELECT teste.token_em_dia143(:RITA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(auth.jwt() -> 'app_metadata' ->> 'gastro_role' = 'caixa' AND teste.retira143(500) ->> 'recusa' = 'senha_necessaria',
  '3. e como caixa, tirar R$ 500,00 pede a senha do gerente');
RESET ROLE;
SELECT teste.sem_travas143();
SELECT teste.como_funcionario143('gerente', :A, :RITA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.grava143('limite_sangria', '999999') = '1', '3. (sem as travas, ela aumentava o limite com o token antigo: são elas que seguram)');
RESET ROLE;
SELECT teste.token_em_dia143(:RITA); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT r ->> 'registrado' = 'true' AND r -> 'movimento' ->> 'autorizado_por' IS NULL FROM teste.retira143(500) AS r),
  '3. (e já como caixa tirava os R$ 500,00 sem senha nenhuma)');
RESET ROLE;
SELECT teste.como_funcionario143('gerente', :A, :UGO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.grava143('limite_sangria', '1') = '1', '3. (o gerente desligado também gravava)');
RESET ROLE;
SELECT teste.como_funcionario143('admin', :A, :RUI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.grava143('limite_sangria', '2') = '1', '3. (o administrador rebaixado também)');
RESET ROLE;
SELECT teste.como_funcionario143('admin', :A, :IVO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.grava143('limite_sangria', '3') = '1', '3. (e o administrador desligado também)');
RESET ROLE;
ROLLBACK;

-- 4. A caixa, os outros cargos, o visitante e a outra loja.
BEGIN;
SELECT teste.funcionarios143(); SELECT teste.config143();
SELECT teste.como_funcionario143('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.grava143('ponte_endereco', '"http://192.168.0.10:7070/palm"') = '1' AND teste.valor143('ponte_endereco') = '"http://192.168.0.10:7070/palm"',
  '4. a caixa ativa continua gravando o endereço da Ponte');
SELECT teste.conferir(teste.fechada143(), '4. e só ele: o limite e as outras chaves continuam fechados para ela');
SELECT teste.conferir(teste.recusado143($q$ UPDATE public.config SET key = 'limite_sangria', value = '999999' WHERE key = 'ponte_endereco' $q$),
  '4. nem trocando o nome da chave da Ponte pelo do limite');
RESET ROLE;
SELECT teste.como_funcionario143('caixa', :A, :CAIO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.grava143('ponte_endereco', '"outro"') LIKE '42501 %' AND teste.fechada143(), '4. o caixa desligado não grava nem o endereço da Ponte');
RESET ROLE;
SELECT teste.como_funcionario143('caixa', :A, :TEO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.grava143('ponte_endereco', '"outro"') LIKE '42501 %' AND teste.fechada143(), '4. o caixa que virou garçom também não');
RESET ROLE;
SELECT teste.como_funcionario143('gerente', :A, :RITA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.grava143('ponte_endereco', '"http://192.168.0.11:7070/palm"') = '1',
  '4. a gerente que virou caixa grava o endereço da Ponte já com o token antigo, porque a caixa pode');
SELECT teste.conferir(teste.recusado143($q$ UPDATE public.config SET key = 'limite_sangria', value = '999999' WHERE key = 'ponte_endereco' $q$),
  '4. mas não leva essa linha para o limite');
SELECT teste.conferir(teste.recusado143($q$ UPDATE public.config SET key = 'ponte_endereco' WHERE key = 'limite_sangria' $q$),
  '4. nem some com a do limite, dando a ela o nome da Ponte');
RESET ROLE;
UPDATE public.users SET role = 'gerente' WHERE id = 14303;
SELECT teste.como_funcionario143('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.fechada143() AND teste.grava143('ponte_endereco', '"http://192.168.0.12:7070/palm"') = '1',
  '4. a caixa promovida a gerente segue só com a Ponte até o token novo chegar, como já era');
RESET ROLE;
SELECT teste.como_funcionario143('garcom', :A, :GABI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.fechada143() AND teste.grava143('ponte_endereco', '"outro"') LIKE '42501 %', '4. a garçom não grava nada');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(teste.fechada143(), '4. nem o visitante');
RESET ROLE;
SELECT teste.como_funcionario143('gerente', :A, :NINGUEM); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.fechada143(), '4. nem um login com cargo de gerente no token e sem cadastro');
RESET ROLE;
SELECT teste.como_funcionario143('admin', :B, :BETO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.grava143('limite_sangria', '100') = '1' AND teste.valor143('limite_sangria') = '200', '4. o administrador da loja B muda a dela, e a da A continua igual');
SELECT teste.conferir(teste.tenta143($q$ INSERT INTO public.config (tenant_id, key, value) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'nova143', '1') $q$) LIKE '42501 %'
                  AND teste.tenta143($q$ UPDATE public.config SET tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001', key = 'nova143' WHERE key = 'limite_sangria' $q$) LIKE '42501 %',
  '4. não grava na A dizendo o nome dela, nem leva a linha para lá');
RESET ROLE;
SELECT teste.como_funcionario143('admin', :A, :BETO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.fechada143(), '4. nem com um token que diz loja A: o cadastro tem de ser da mesma loja');
RESET ROLE;
SELECT teste.conferir(teste.valor143('limite_sangria') = '200' AND teste.valor143('nova143') IS NULL, '4. depois de tudo isso, o limite da loja A é o mesmo');
ROLLBACK;

-- 5. Com o token em dia, ninguém perde nada. O gancho do token copia o cargo do
-- cadastro ativo, então quem grava hoje com um token novo é quem a trava deixa.
-- Entram também o cargo escrito de outro jeito e o cadastro sem conta de acesso.
CREATE OR REPLACE FUNCTION teste.quem_grava143() RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_pessoa record;
  v_saida  text := '';
BEGIN
  FOR v_pessoa IN SELECT id, username, auth_id FROM public.users WHERE id BETWEEN 14301 AND 14330 ORDER BY id LOOP
    PERFORM teste.token_em_dia143(COALESCE(v_pessoa.auth_id, 'c1430000-0000-0000-0000-000000000099'));
    PERFORM set_config('role', 'authenticated', true);
    v_saida := v_saida || v_pessoa.username || ':'
            || CASE WHEN teste.grava143('limite_sangria', '200') = '1' THEN 'tudo'
                    WHEN teste.grava143('ponte_endereco', '"x"') = '1' THEN 'ponte' ELSE 'nada' END || ' ';
    PERFORM set_config('role', 'none', true);
  END LOOP;
  RETURN btrim(v_saida);
END $$;
BEGIN;
SELECT teste.funcionarios143(); SELECT teste.config143();
INSERT INTO auth.users (id, email) VALUES ('c1430000-0000-0000-0000-000000000021', 'zeca.143@loja.test');
INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id) VALUES
  (14321, 'Zeca Escrito Diferente', 'zeca143', 'Gerente', true, :A, 'c1430000-0000-0000-0000-000000000021'),
  (14322, 'Lena Sem Conta', 'lena143', 'gerente', true, :A, NULL);
CREATE TEMP TABLE com143 ON COMMIT DROP AS SELECT teste.quem_grava143() AS r;
SELECT teste.sem_travas143();
SELECT teste.conferir((SELECT r FROM com143) = teste.quem_grava143(), '5. com o token em dia, com e sem as travas, as mesmas pessoas gravam as mesmas chaves');
SELECT teste.conferir((SELECT r FROM com143) = 'ana143:tudo gil143:tudo carla143:ponte gabi143:nada rui143:ponte ivo143:nada rita143:ponte ugo143:nada caio143:nada teo143:nada beto143:tudo zeca143:nada lena143:nada',
  '5. o cargo escrito de outro jeito e o cadastro sem conta já não gravavam, e nada muda para eles');
ROLLBACK;

-- 6. As funções do banco e o servidor.
BEGIN;
SELECT teste.funcionarios143(); SELECT teste.config143();
SELECT teste.como_funcionario143('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta143($q$ SELECT public.fechar_caixa('{"totalConferido": 0}') $q$) = '1' AND teste.valor143('caixa_aberto') = 'false', '6. a caixa fecha o caixa, que grava na config');
SELECT teste.conferir(teste.tenta143($q$ SELECT public.abrir_caixa(150) $q$) = '1' AND teste.valor143('caixa_aberto') = 'true' AND teste.valor143('fundo_atual') = '150', '6. e abre de novo, com o fundo e a sessão');
RESET ROLE;
SELECT teste.como_funcionario143('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT public.salvar_chave_pix('cnpj', '11222333000181', 'Cantina A', 'Sao Paulo') ->> 'mudou') = 'true', '6. a administradora cadastra a chave Pix');
RESET ROLE;
SELECT teste.como_servidor143(); SET LOCAL ROLE service_role;
SELECT teste.conferir(teste.tenta143($q$ INSERT INTO public.config (tenant_id, key, value) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'nova143', '1') $q$) = '1'
                  AND teste.tenta143($q$ UPDATE public.config SET value = '2' WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001' AND key = 'nova143' $q$) = '1'
                  AND teste.tenta143($q$ DELETE FROM public.config WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001' AND key = 'nova143' $q$) = '1', '6. o servidor (service_role) cria, muda e apaga');
RESET ROLE;
-- Estabelecimento novo: o Console cria a loja, o servidor cria a conta da dona
-- (é também o que o cadastro pelo site faz), e ela já configura.
INSERT INTO auth.users (id, email) VALUES (:KORA, 'kora143@kora.test'), (:DONA, 'dona143@site.test');
INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id) VALUES (14313, 'Kora', 'kora143', 'plataforma', true, NULL, :KORA);
SELECT teste.token_em_dia143(:KORA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta143($q$ SELECT public.provisionar_tenant('Loja 143', 'loja143') $q$) = '1', '6. o super-admin provisiona um estabelecimento pelo Console');
RESET ROLE;
SELECT teste.como_servidor143(); SET LOCAL ROLE service_role;
SELECT teste.conferir(teste.tenta143($q$ INSERT INTO public.users (name, username, role, active, auth_id, tenant_id)
                                         SELECT 'Dona da Loja', 'dona143', 'admin', true, 'c1430000-0000-0000-0000-000000000014', id FROM public.tenants WHERE slug = 'loja143' $q$) = '1',
  '6. o servidor cria a administradora dele');
RESET ROLE;
SELECT teste.token_em_dia143(:DONA); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT bool_and(teste.grava143(c, '"da dona"') = '1') FROM unnest(teste.chaves143()) c), '6. e a dona da loja nova configura tudo no primeiro acesso');
RESET ROLE;
-- Apagar um estabelecimento também alcança a config. A loja daqui não tem
-- pessoas: com pessoas a função para antes, em login_tentativas (TD063).
INSERT INTO public.tenants (id, nome, slug, plano_codigo) VALUES ('c1430000-0000-0000-0000-0000000000ff', 'Loja Vazia 143', 'vazia143', 'basico');
INSERT INTO public.config (tenant_id, key, value) VALUES ('c1430000-0000-0000-0000-0000000000ff', 'limite_sangria', '200');
SELECT teste.token_em_dia143(:KORA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta143($q$ SELECT public.apagar_dados_estabelecimento('c1430000-0000-0000-0000-0000000000ff', 'vazia143') $q$) = '1',
  '6. o super-admin apaga os dados de um estabelecimento pelo Console');
RESET ROLE;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.config WHERE tenant_id = 'c1430000-0000-0000-0000-0000000000ff'), '6. e a configuração dele vai junto');
ROLLBACK;

-- 7. A mensalidade bloqueada: nada muda, nem para mais nem para menos.
BEGIN;
SELECT teste.funcionarios143(); SELECT teste.config143();
INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias) VALUES (:A, 'cancelado', current_date + 30, 3)
  ON CONFLICT (tenant_id) DO UPDATE SET status = 'cancelado';
SELECT teste.conferir(public.assinatura_ativa(:A) IS NOT TRUE, '7. (a loja A está bloqueada pela mensalidade)');
SELECT teste.como_funcionario143('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.fechada143(), '7. com a loja bloqueada, a administradora ativa continua sem mudar a configuração');
RESET ROLE;
SELECT teste.como_servidor143(); SET LOCAL ROLE service_role;
SELECT teste.conferir(teste.tenta143($q$ UPDATE public.config SET value = '201' WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001' AND key = 'limite_sangria' $q$) = '1', '7. e o servidor continua gravando');
RESET ROLE;
ROLLBACK;

-- 8. O super-admin. Hoje nenhuma regra o deixa escrever na config; se um dia
-- deixar, a trava não o recusa, e o rebaixado continua barrado.
BEGIN;
SELECT teste.funcionarios143(); SELECT teste.config143();
INSERT INTO auth.users (id, email) VALUES (:KORA, 'kora143@kora.test');
INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id) VALUES (14313, 'Kora', 'kora143', 'plataforma', true, NULL, :KORA);
SELECT teste.como_funcionario143('plataforma', :A, :KORA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.fechada143(), '8. o super-admin não grava na configuração de um estabelecimento, como já era');
RESET ROLE;
CREATE POLICY teste_aberta143 ON public.config FOR ALL USING (true) WITH CHECK (true);
SELECT teste.como_funcionario143('plataforma', :A, :KORA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.grava143('nova143', '1') = '1' AND teste.grava143('nova143', '2') = '1' AND teste.tenta143($q$ DELETE FROM public.config WHERE key = 'nova143' $q$) = '1',
  '8. com uma regra que o deixe escrever, a trava não o recusa');
RESET ROLE;
SELECT teste.como_funcionario143('gerente', :A, :RITA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.fechada143(), '8. e nem com uma regra aberta por engano a rebaixada muda a configuração');
RESET ROLE;
ROLLBACK;

-- 9. No mesmo instante, em conexões separadas (dblink): o gerente ativo salva o
-- limite e ainda não terminou; a Rita, também gerente, salva por cima e espera a
-- vez; nesse meio tempo a administradora a rebaixa. Quando chega a vez dela, o
-- banco confere o cadastro como está agora (é o que o VOLATILE garante).
CREATE EXTENSION IF NOT EXISTS dblink WITH SCHEMA teste;
SELECT teste.funcionarios143();
UPDATE public.users SET role = 'gerente' WHERE id = 14307;
INSERT INTO public.config (tenant_id, key, value) VALUES (:A, 'limite_sangria', '200') ON CONFLICT (tenant_id, key) DO UPDATE SET value = '200';
SELECT set_config('teste.conexao143', format('dbname=%s host=%s port=%s user=postgres', current_database(),
  split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port')), false);
SELECT teste.dblink_connect('gil143', current_setting('teste.conexao143')), teste.dblink_connect('rita143', current_setting('teste.conexao143'));
SELECT teste.dblink_exec('gil143', $q$ BEGIN; SET LOCAL statement_timeout = '15s'; DO $d$ BEGIN PERFORM teste.como_funcionario143('gerente', 'aaaaaaaa-0000-0000-0000-000000000001', 'c1430000-0000-0000-0000-000000000002'); END $d$; SET LOCAL ROLE authenticated $q$),
       teste.dblink_exec('rita143', $q$ BEGIN; SET LOCAL statement_timeout = '15s'; DO $d$ BEGIN PERFORM teste.como_funcionario143('gerente', 'aaaaaaaa-0000-0000-0000-000000000001', 'c1430000-0000-0000-0000-000000000007'); END $d$; SET LOCAL ROLE authenticated $q$);
SELECT teste.conferir((SELECT r = '1' FROM teste.dblink('gil143', $q$ SELECT teste.grava143('limite_sangria', '300') $q$) AS t(r text)), '9. o gerente salva o limite, e a gravação ainda não terminou');
SELECT teste.dblink_send_query('rita143', $q$ SELECT teste.grava143('limite_sangria', '999999') $q$);
SELECT pg_sleep(0.5);
SELECT teste.conferir(teste.dblink_is_busy('rita143') = 1, '9. a Rita, ainda gerente, salva por cima e espera a vez');
UPDATE public.users SET role = 'caixa' WHERE id = 14307;
SELECT teste.dblink_exec('gil143', 'COMMIT');
SELECT teste.conferir((SELECT r LIKE '42501 %' FROM teste.dblink_get_result('rita143') AS t(r text)), '9. rebaixada enquanto esperava, a gravação dela é recusada');
SELECT count(*) FROM teste.dblink_get_result('rita143') AS t(r text);
SELECT teste.dblink_exec('rita143', 'COMMIT');
SELECT teste.conferir(teste.valor143('limite_sangria') = '300', '9. e fica o limite que o gerente salvou');
SELECT teste.dblink_disconnect('gil143'), teste.dblink_disconnect('rita143');

-- Limpeza: o bloco 9 gravou de verdade.
DELETE FROM public.config WHERE tenant_id = :A AND key = 'limite_sangria';
DELETE FROM public.users WHERE id BETWEEN 14301 AND 14330;
DELETE FROM auth.users WHERE id::text LIKE 'c1430000-%';
DROP FUNCTION teste.quem_grava143(), teste.retira143(numeric), teste.chaves143(), teste.sem_travas143(), teste.config143(), teste.funcionarios143(),
  teste.valor143(text), teste.fechada143(), teste.grava143(text, jsonb), teste.recusado143(text), teste.tenta143(text), teste.token_em_dia143(uuid),
  teste.como_servidor143(), teste.como_funcionario143(text, uuid, uuid);
