-- Cenários da 20270314 (rodada 260, TD071): o super-admin desligado perde na hora
-- o acesso ao Console da Kora.
--
-- O DEFEITO: is_super_admin() olhava só o cargo 'plataforma' do token, que vale por
-- até uma hora depois de a pessoa ser desligada ou rebaixada. Nesse tempo ela ainda
-- exportava e apagava estabelecimento, mudava plano e mensalidade e lia tudo.
--
-- O que se confere aqui:
--   1. o defeito: com a guarda antiga, as funções do Console passam para quem perdeu
--      o acesso, uma por uma;
--   2. com a de hoje, as mesmas chamadas são recusadas para o desligado, o
--      rebaixado, o login sem cadastro e o cadastro sem conta, e o super-admin
--      ativo, a administradora e o garçom de um restaurante e o visitante têm
--      exatamente o mesmo resultado de antes. A lista de funções vem do catálogo do
--      banco: função nova com a guarda e sem prova aqui reprova o cenário;
--   3. a leitura, em toda tabela que tem regra com is_super_admin() (também pelo
--      catálogo), e as regras de users, que não entram em círculo;
--   4. o caso inteiro, na hora: desligado no meio do uso, religado, o que o gancho
--      do token entrega, e ninguém se religa sozinho;
--   5. o cadastro pago pelo site, de ponta a ponta, sem super-admin nenhum ativo, e
--      a prova de que o caminho do servidor não se alcança com token de pessoa;
--   6. a migration se recusa a trancar a Kora para fora, e passa num banco novo; e a
--      consulta do spec, que o dono roda antes, diz a mesma coisa;
--   7. para quem não é da plataforma nada pesa: a função continua embutida na
--      consulta, e o cadastro não é lido nenhuma vez.
-- A 20270314 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set VERA '''c1440000-0000-0000-0000-000000000001'''
\set DUDA '''c1440000-0000-0000-0000-000000000002'''
\set RENATO '''c1440000-0000-0000-0000-000000000003'''
\set SOFIA '''c1440000-0000-0000-0000-000000000004'''
\set CAIO '''c1440000-0000-0000-0000-000000000005'''
\set ANA '''c1440000-0000-0000-0000-000000000006'''
\set GABI '''c1440000-0000-0000-0000-000000000007'''
\set SITE '''c1440000-0000-0000-0000-000000000008'''
\set LOJA '''c1440000-0000-0000-0000-0000000000f1'''
\set migration `cat :'raiz'/supabase/migrations/20270314_super_admin_ativo_no_cadastro.sql`
\set consulta `sh :'raiz'/scripts/cenarios-banco/consulta-do-doc.sh :'raiz'/specs/super-admin-ativo-no-cadastro.md '### A consulta de antes'`

-- Executa como a pessoa (papel do banco e token) e desfaz tudo em seguida. Devolve
-- "passou: <primeiro valor>" ou "SQLSTATE mensagem".
CREATE OR REPLACE FUNCTION teste.tentar144(p_papel text, p_token jsonb, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_valor text;
BEGIN
  PERFORM set_config('request.jwt.claims', p_token::text, true);
  EXECUTE format('SET LOCAL ROLE %I', p_papel);
  EXECUTE p_sql INTO v_valor;
  RAISE EXCEPTION USING ERRCODE = 'ZZ144', MESSAGE = coalesce(v_valor, 'nada');
EXCEPTION
  WHEN SQLSTATE 'ZZ144' THEN RETURN 'passou: ' || SQLERRM;
  WHEN others THEN RETURN SQLSTATE || ' ' || SQLERRM;
END $$;

CREATE OR REPLACE FUNCTION teste.token144(p_cargo text, p_sub uuid, p_tenant uuid DEFAULT NULL) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_build_object('sub', p_sub, 'role', 'authenticated', 'app_metadata', jsonb_build_object('gastro_role', p_cargo, 'tenant_id', p_tenant));
$$;

-- Vera (super-admin ativa), Duda (super-admin desligada), Renato (era super-admin,
-- virou garçom da loja A), Sofia (login sem cadastro), Caio (cadastro de super-admin
-- cuja conta de acesso foi apagada), Ana (administradora da loja A), Gabi (garçom da
-- loja A) e o login de quem compra pelo site.
CREATE OR REPLACE FUNCTION teste.pessoas144() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email)
  SELECT ('c1440000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'pessoa' || n || '.144@kora.test' FROM generate_series(1, 8) n;
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id)
  SELECT 14400 + p.n, p.nome, p.usuario, p.cargo, p.ativo, CASE WHEN p.cargo <> 'plataforma' THEN 'aaaaaaaa-0000-0000-0000-000000000001'::uuid END,
         ('c1440000-0000-0000-0000-' || lpad(p.n::text, 12, '0'))::uuid
    FROM (VALUES
      (1, 'Vera da Kora', 'vera144', 'plataforma', true),
      (2, 'Duda Desligada', 'duda144', 'plataforma', false),
      (3, 'Renato Rebaixado', 'renato144', 'garcom', true),
      (5, 'Caio Sem Conta', 'caio144', 'plataforma', true),
      (6, 'Ana Administradora', 'ana144', 'admin', true),
      (7, 'Gabi Garçom', 'gabi144', 'garcom', true)) AS p(n, nome, usuario, cargo, ativo);
  DELETE FROM auth.users WHERE id = 'c1440000-0000-0000-0000-000000000005';
$$;

-- Um estabelecimento com uma linha em cada tabela que o Console lê, e outro vazio.
CREATE OR REPLACE FUNCTION teste.loja144() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.tenants (id, nome, slug, plano_codigo) VALUES
    ('c1440000-0000-0000-0000-0000000000f1', 'Loja 144', 'loja144', 'avancado'),
    ('c1440000-0000-0000-0000-0000000000f2', 'Vazia 144', 'vazia144', 'basico');
  INSERT INTO public.assinaturas (tenant_id, valor_mensal, data_inicio, data_vencimento) VALUES ('c1440000-0000-0000-0000-0000000000f1', 100, current_date, current_date + 30);
  INSERT INTO public.assinaturas_pagamentos (id, tenant_id, competencia, valor, metodo, dias_adicionados) VALUES
    ('c1440000-0000-0000-0000-0000000000e1', 'c1440000-0000-0000-0000-0000000000f1', date '2020-01-01', 100, 'pix', 30);
  INSERT INTO public.tenant_addons (tenant_id, addon_codigo) VALUES ('c1440000-0000-0000-0000-0000000000f1', 'nfe');
  INSERT INTO public.tenant_fiscal_config (tenant_id, cnpj, proximo_numero) VALUES ('c1440000-0000-0000-0000-0000000000f1', '11222333000181', 77);
  INSERT INTO public.nfce_inutilizacoes (tenant_id, serie, nnf_ini, nnf_fin, ano, justificativa, status) VALUES ('c1440000-0000-0000-0000-0000000000f1', 1, 5, 5, 26, 'Número pulado por queda do sistema', 'inutilizada');
  INSERT INTO public.solicitacoes_conta (id, nome, whatsapp, email, estabelecimento, slug_desejado) VALUES
    ('c1440000-0000-0000-0000-0000000000e2', 'Pessoa', '11999990000', 'p144@site.test', 'Bar 144', 'bar144');
  INSERT INTO public.leads (nome, whatsapp, email) VALUES ('Interessado', '11999990000', 'i144@site.test');
  INSERT INTO public.cadastros_self_service (id, auth_id, email, responsavel_nome, estabelecimento_nome, slug_desejado, plano_codigo, valor_mensal, provedor, cobranca_id, situacao, valor_cobrado)
  VALUES ('c1440000-0000-0000-0000-0000000000e5', 'c1440000-0000-0000-0000-000000000008', 'site144@site.test', 'Dona do Site', 'Cantina do Site 144', 'cantina144', 'completo', 199.90, 'asaas', 'pay_144', 'pago', 199.90);
  INSERT INTO public.feedbacks (id, tenant_id, origem, texto, triagem, plano, triagem_em) VALUES
    ('c1440000-0000-0000-0000-0000000000e3', 'c1440000-0000-0000-0000-0000000000f1', 'equipe', 'relato 144', 'aguardando_aprovacao', 'plano', now());
$$;

-- A guarda de antes, como a 20260730 a deixou.
CREATE OR REPLACE FUNCTION teste.guarda_antiga144() RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
  CREATE OR REPLACE FUNCTION public.is_super_admin() RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT COALESCE((auth.jwt() -> 'app_metadata' ->> 'gastro_role') = 'plataforma', false);
  $$;
END $f$;

CREATE TABLE teste.quem144 (quem text PRIMARY KEY, perdeu_o_acesso boolean, papel text, token jsonb);
INSERT INTO teste.quem144 VALUES
  ('super-admin ativo', false, 'authenticated', teste.token144('plataforma', :VERA)),
  ('desligado', true, 'authenticated', teste.token144('plataforma', :DUDA)),
  ('rebaixado', true, 'authenticated', teste.token144('plataforma', :RENATO)),
  ('login sem cadastro', true, 'authenticated', teste.token144('plataforma', :SOFIA)),
  ('cadastro sem conta', true, 'authenticated', teste.token144('plataforma', :CAIO)),
  ('administradora do restaurante', false, 'authenticated', teste.token144('admin', :ANA, :A)),
  ('garçom do restaurante', false, 'authenticated', teste.token144('garcom', :GABI, :A)),
  ('visitante', false, 'anon', '{"role": "anon"}');

-- Uma chamada de verdade para cada função com a guarda.
CREATE TABLE teste.provas144 (funcao text PRIMARY KEY, chamada text);
INSERT INTO teste.provas144 VALUES
  ('alterar_layout_tenant', $q$ SELECT (public.alterar_layout_tenant('c1440000-0000-0000-0000-0000000000f1', 'escuro')).tema ->> 'layout' $q$),
  ('alterar_plano_tenant', $q$ SELECT (public.alterar_plano_tenant('c1440000-0000-0000-0000-0000000000f1', 'basico')).plano_codigo $q$),
  ('alternar_addon_tenant', $q$ SELECT (public.alternar_addon_tenant('c1440000-0000-0000-0000-0000000000f1', 'tef', true)).ativo $q$),
  ('analytics_plataforma', $q$ SELECT count(*) > 0 FROM public.analytics_plataforma(30) $q$),
  ('apagar_dados_estabelecimento', $q$ SELECT public.apagar_dados_estabelecimento('c1440000-0000-0000-0000-0000000000f1', 'loja144') ->> 'ok' $q$),
  ('confirmar_renovacao_assinatura', $q$ SELECT (public.confirmar_renovacao_assinatura('c1440000-0000-0000-0000-0000000000f1', current_date, 100, 'pix', 'teste')).data_vencimento $q$),
  ('console_vigia_do_banco', $q$ SELECT public.console_vigia_do_banco() ? 'referencia' $q$),
  ('decidir_plano_relato', $q$ SELECT public.decidir_plano_relato('c1440000-0000-0000-0000-0000000000e3', true, 'pode') IS NOT NULL $q$),
  ('decidir_solicitacao_conta', $q$ SELECT (public.decidir_solicitacao_conta('c1440000-0000-0000-0000-0000000000e2', 'recusada')).status $q$),
  ('definir_isencao_tenant', $q$ SELECT (public.definir_isencao_tenant('c1440000-0000-0000-0000-0000000000f1', current_date + 30, 'piloto')).isento_ate $q$),
  ('definir_mensalidade_tenant', $q$ SELECT (public.definir_mensalidade_tenant('c1440000-0000-0000-0000-0000000000f1', 1)).valor_mensal $q$),
  ('estornar_pagamento_assinatura', $q$ SELECT (public.estornar_pagamento_assinatura('c1440000-0000-0000-0000-0000000000e1', 'lançado errado', 'teste')).data_vencimento $q$),
  ('exportar_dados_estabelecimento', $q$ SELECT public.exportar_dados_estabelecimento('c1440000-0000-0000-0000-0000000000f1')::text LIKE '%Loja 144%' $q$),
  ('fiscal_definir_provedor', $q$ SELECT public.fiscal_definir_provedor('c1440000-0000-0000-0000-0000000000f1', 'brasilnfe') ->> 'provedor' $q$),
  ('fiscal_situacao_provedores_plataforma', $q$ SELECT count(*) > 0 FROM public.fiscal_situacao_provedores_plataforma() $q$),
  ('pedir_ajuste_plano_relato', $q$ SELECT public.pedir_ajuste_plano_relato('c1440000-0000-0000-0000-0000000000e3', 'explique') IS NOT NULL $q$),
  ('provisionar_tenant', $q$ SELECT (public.provisionar_tenant('Nova 144', 'nova144')).slug $q$),
  ('proximo_numero_nfce', $q$ SELECT public.proximo_numero_nfce('c1440000-0000-0000-0000-0000000000f1') $q$),
  ('relatos_bug_plataforma', $q$ SELECT public.relatos_bug_plataforma(200)::text LIKE '%relato 144%' $q$),
  ('remover_tenant_provisionado', $q$ SELECT public.remover_tenant_provisionado('c1440000-0000-0000-0000-0000000000f2') $q$),
  ('renomear_tenant', $q$ SELECT (public.renomear_tenant('c1440000-0000-0000-0000-0000000000f1', 'Outro nome')).nome $q$),
  ('saude_plataforma', $q$ SELECT count(*) >= 0 FROM public.saude_plataforma(30) $q$),
  ('sincronizar_status_assinatura', $q$ SELECT public.sincronizar_status_assinatura('c1440000-0000-0000-0000-0000000000f1') $q$),
  -- O gatilho que protege o emissor de notas, com uma gravação direta na tabela.
  ('tenant_fiscal_provedor_protegido', $q$ INSERT INTO public.tenant_fiscal_config (tenant_id, provedor) VALUES ('c1440000-0000-0000-0000-0000000000f2', 'brasilnfe') RETURNING provedor $q$);

CREATE TABLE teste.resultado144 (versao text, tipo text, alvo text, quem text, resultado text, PRIMARY KEY (versao, tipo, alvo, quem));
-- Toda função e toda leitura, por toda pessoa. A leitura de users não conta a
-- própria linha, que todo login lê (é por ela que o app abre).
CREATE OR REPLACE FUNCTION teste.rodar144(p_versao text) RETURNS void LANGUAGE sql AS $$
  INSERT INTO teste.resultado144
  SELECT p_versao, 'função', p.funcao, q.quem, teste.tentar144(q.papel, q.token, p.chamada) FROM teste.provas144 p, teste.quem144 q;
  INSERT INTO teste.resultado144
  SELECT p_versao, 'leitura', t.tabela, q.quem,
         teste.tentar144(q.papel, q.token, format('SELECT count(*) FROM %s', t.tabela) || CASE WHEN t.tabela = 'public.users' THEN ' WHERE auth_id IS DISTINCT FROM auth.uid()' ELSE '' END)
    FROM (SELECT DISTINCT format('%I.%I', schemaname, tablename) AS tabela FROM pg_policies
           WHERE concat(qual, with_check) ~ 'is_super_admin') t, teste.quem144 q;
$$;
-- "função alvo (quem): resultado" do que não bate, para a falha dizer onde.
CREATE OR REPLACE FUNCTION teste.diferentes144() RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(format('%s %s (%s): %s / %s', a.tipo, a.alvo, a.quem, a.resultado, d.resultado), '; ')
    FROM teste.resultado144 a JOIN teste.resultado144 d USING (tipo, alvo, quem) JOIN teste.quem144 q USING (quem)
   WHERE a.versao = 'antes' AND d.versao = 'depois' AND NOT q.perdeu_o_acesso AND a.resultado IS DISTINCT FROM d.resultado;
$$;

-- 1, 2 e 3. As mesmas chamadas e leituras com a guarda antiga e com a de hoje.
BEGIN;
SELECT teste.pessoas144(); SELECT teste.loja144();
-- Só para a gravação direta chegar ao gatilho do emissor e passar dele.
CREATE POLICY teste_aberta144 ON public.tenant_fiscal_config FOR INSERT WITH CHECK (true);
CREATE TEMP TABLE hoje144 ON COMMIT DROP AS SELECT pg_get_functiondef('public.is_super_admin()'::regprocedure) AS definicao;
SELECT teste.guarda_antiga144();
SELECT teste.rodar144('antes');
SELECT teste.conferir((SELECT count(*) = 4 * (SELECT count(*) FROM teste.provas144) AND bool_and(resultado LIKE 'passou: %') FROM teste.resultado144 JOIN teste.quem144 USING (quem)
                        WHERE versao = 'antes' AND tipo = 'função' AND perdeu_o_acesso),
  '1. (o defeito) com a guarda antiga, o desligado, o rebaixado, o sem cadastro e o sem conta usam todas as funções que têm a guarda: ' || coalesce((SELECT string_agg(DISTINCT alvo || ' ' || resultado, '; ')
     FROM teste.resultado144 JOIN teste.quem144 USING (quem) WHERE versao = 'antes' AND tipo = 'função' AND perdeu_o_acesso AND resultado NOT LIKE 'passou: %'), 'todas passam'));
SELECT teste.conferir((SELECT resultado = 'passou: true' FROM teste.resultado144 WHERE versao = 'antes' AND alvo = 'exportar_dados_estabelecimento' AND quem = 'desligado')
                  AND (SELECT resultado = 'passou: true' FROM teste.resultado144 WHERE versao = 'antes' AND alvo = 'apagar_dados_estabelecimento' AND quem = 'desligado'),
  '1. (o defeito) o desligado exporta todos os dados de um restaurante e apaga o estabelecimento');
SELECT teste.conferir((SELECT count(*) >= 9 FROM teste.resultado144 WHERE versao = 'antes' AND tipo = 'leitura' AND quem = 'desligado' AND resultado ~ '^passou: [1-9]'),
  '1. (o defeito) e lê a lista de estabelecimentos, as mensalidades, os pagamentos, os pedidos de conta e as outras tabelas da plataforma');

-- A guarda de hoje: a que as migrations deixaram, e não uma cópia escrita aqui.
DO $$ BEGIN EXECUTE (SELECT definicao FROM hoje144); END $$;
SELECT teste.rodar144('depois');

SELECT teste.conferir(faltam IS NULL, '2. toda função do banco com a guarda tem prova aqui' || coalesce('. Faltam: ' || faltam, ''))
  FROM (SELECT string_agg(p.oid::regprocedure::text, ', ') AS faltam
          FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname NOT IN ('teste', 'pg_catalog', 'information_schema') AND p.proname <> 'is_super_admin'
           AND pg_get_functiondef(p.oid) ~ 'is_super_admin' AND p.prokind = 'f'
           AND NOT EXISTS (SELECT 1 FROM teste.provas144 t WHERE t.funcao = p.proname)) f;
SELECT teste.conferir((SELECT count(*) = 4 * (SELECT count(*) FROM teste.provas144) AND bool_and(resultado ~ '^(42501|P0001) .*([Pp]lataforma|Sem permissão)') FROM teste.resultado144 JOIN teste.quem144 USING (quem)
                        WHERE versao = 'depois' AND tipo = 'função' AND perdeu_o_acesso),
  '2. com a de hoje, cada uma delas recusa os quatro, com a frase da própria guarda' || coalesce('. Passou: ' || (SELECT string_agg(alvo || ' (' || quem || ') ' || resultado, '; ')
     FROM teste.resultado144 JOIN teste.quem144 USING (quem) WHERE versao = 'depois' AND tipo = 'função' AND perdeu_o_acesso AND resultado !~ '^(42501|P0001) .*([Pp]lataforma|Sem permissão)'), ''));
SELECT teste.conferir((SELECT count(*) = (SELECT count(*) FROM teste.provas144) AND bool_and(resultado LIKE 'passou: %') FROM teste.resultado144 WHERE versao = 'depois' AND tipo = 'função' AND quem = 'super-admin ativo'),
  '2. o super-admin ativo continua usando todas');
SELECT teste.conferir(teste.diferentes144() IS NULL,
  '2. e o super-admin ativo, a administradora, o garçom e o visitante têm o mesmo resultado de antes em todas as funções e leituras' || coalesce('. Mudou: ' || teste.diferentes144(), ''));

SELECT teste.conferir((SELECT count(*) = 4 * count(DISTINCT alvo) AND count(DISTINCT alvo) >= 15 AND bool_and(resultado = 'passou: 0' OR resultado LIKE '42501 permission denied for table %') FROM teste.resultado144 JOIN teste.quem144 USING (quem)
                        WHERE versao = 'depois' AND tipo = 'leitura' AND perdeu_o_acesso),
  '3. em toda tabela com regra que chama is_super_admin(), quem perdeu o acesso não lê linha nenhuma' || coalesce('. Leu: ' || (SELECT string_agg(alvo || ' (' || quem || ') ' || resultado, '; ')
     FROM teste.resultado144 JOIN teste.quem144 USING (quem) WHERE versao = 'depois' AND tipo = 'leitura' AND perdeu_o_acesso AND resultado <> 'passou: 0'), ''));
SELECT teste.conferir((SELECT resultado ~ '^passou: [1-9]' FROM teste.resultado144 WHERE versao = 'depois' AND alvo = 'public.users' AND quem = 'administradora do restaurante')
                  AND NOT EXISTS (SELECT 1 FROM teste.resultado144 WHERE versao = 'depois' AND resultado ~* 'recursion'),
  '3. a administradora continua lendo os usuários da loja, e nenhuma regra entra em círculo');
SELECT teste.conferir((SELECT f.proowner = t.relowner AND f.prosecdef AND NOT t.relforcerowsecurity FROM pg_proc f, pg_class t
                        WHERE f.oid = 'public.super_admin_ativo_no_cadastro()'::regprocedure AND t.oid = 'public.users'::regclass),
  '3. a conferência do cadastro lê users como o dono da tabela, que não passa pelas regras dela');
SELECT teste.conferir(teste.tentar144('authenticated', token, 'SELECT active FROM public.users WHERE auth_id = auth.uid()') = CASE quem WHEN 'desligado' THEN 'passou: false' ELSE 'passou: true' END,
  format('3. o %s continua lendo a própria linha, que é por onde o app e as funções de borda sabem do desligamento', quem))
  FROM teste.quem144 WHERE quem IN ('super-admin ativo', 'desligado');
ROLLBACK;

-- 4. O caso inteiro, com o mesmo token o tempo todo.
BEGIN;
SELECT teste.pessoas144(); SELECT teste.loja144();
CREATE OR REPLACE FUNCTION teste.como_vera144(p_sql text) RETURNS text LANGUAGE sql AS $$
  SELECT teste.tentar144(papel, token, p_sql) FROM teste.quem144 WHERE quem = 'super-admin ativo';
$$;
CREATE OR REPLACE FUNCTION teste.gancho144(p_sub uuid) RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.custom_access_token_hook(jsonb_build_object('user_id', p_sub, 'claims', jsonb_build_object('sub', p_sub, 'role', 'authenticated', 'app_metadata', '{}'::jsonb))) -> 'claims' -> 'app_metadata';
$$;
SELECT teste.conferir(teste.como_vera144($q$ SELECT (public.renomear_tenant('c1440000-0000-0000-0000-0000000000f1', 'Outro')).nome $q$) = 'passou: Outro'
                  AND teste.gancho144(:VERA) ->> 'gastro_role' = 'plataforma', '4. a Vera, super-admin ativa, usa o Console');
UPDATE public.users SET active = false WHERE auth_id = :VERA;
SELECT teste.conferir(teste.como_vera144($q$ SELECT (public.renomear_tenant('c1440000-0000-0000-0000-0000000000f1', 'Outro')).nome $q$) LIKE '42501 %'
                  AND teste.como_vera144('SELECT count(*) FROM public.tenants') = 'passou: 0'
                  AND teste.como_vera144('SELECT public.is_super_admin()') = 'passou: false', '4. desligada, o mesmo token já não vale na chamada seguinte');
SELECT teste.conferir(teste.gancho144(:VERA) = '{"gastro_role": null, "tenant_id": null}'::jsonb, '4. e o token seguinte dela vem sem cargo');
-- Ninguém se religa: nem na tabela, nem na conta de acesso, nem por função.
SELECT teste.conferir(bool_and(r = 'passou: 0' OR r LIKE '42501 %'), '4. ela não se religa: não grava em users nem em auth.users' || coalesce(string_agg(r, '; ') FILTER (WHERE r <> 'passou: 0' AND r NOT LIKE '42501 %'), ''))
  FROM (SELECT teste.como_vera144(s) AS r FROM unnest(ARRAY[
    $q$ WITH m AS (UPDATE public.users SET active = true WHERE auth_id = auth.uid() RETURNING 1) SELECT count(*) FROM m $q$,
    $q$ WITH m AS (UPDATE public.users SET role = 'plataforma', tenant_id = NULL, active = true WHERE id IN (14402, 14403) RETURNING 1) SELECT count(*) FROM m $q$,
    $q$ WITH m AS (INSERT INTO public.users (name, username, role, active, tenant_id) VALUES ('Outra Vera', 'vera2144', 'plataforma', true, NULL) RETURNING 1) SELECT count(*) FROM m $q$,
    $q$ WITH m AS (DELETE FROM public.users WHERE auth_id = auth.uid() RETURNING 1) SELECT count(*) FROM m $q$,
    $q$ WITH m AS (UPDATE auth.users SET raw_app_meta_data = '{"gastro_role": "plataforma"}' WHERE id = auth.uid() RETURNING 1) SELECT count(*) FROM m $q$]) s) t;
SELECT teste.conferir(soltas IS NULL, '4. e toda função que grava em users ou em auth.users e que alguém logado alcança tem a guarda da plataforma' || coalesce('. Sem a guarda: ' || soltas, ''))
  FROM (SELECT string_agg(p.oid::regprocedure::text, ', ') AS soltas FROM pg_proc p
         WHERE p.pronamespace = 'public'::regnamespace AND p.prorettype <> 'trigger'::regtype
           AND p.prosrc ~* '(update|insert\s+into|delete\s+from)\s+(public\.|auth\.)?users\M'
           AND (has_function_privilege('authenticated', p.oid, 'EXECUTE') OR has_function_privilege('anon', p.oid, 'EXECUTE'))
           AND p.prosrc !~ 'IF public\.is_super_admin\(\) IS NOT TRUE THEN') f;
UPDATE public.users SET active = true WHERE auth_id = :VERA;
SELECT teste.conferir(teste.como_vera144('SELECT count(*) > 0 FROM public.tenants') = 'passou: true', '4. religada por quem administra, volta a usar na hora');
SELECT teste.conferir((SELECT count(*) = 6 AND bool_and(teste.tentar144('authenticated', t, 'SELECT public.is_super_admin() IS FALSE') = 'passou: true')
                         FROM unnest(ARRAY['{}', '{"role": "authenticated"}', '{"role": "authenticated", "app_metadata": null}', '{"role": "authenticated", "app_metadata": {"gastro_role": null}}',
                                           '{"role": "authenticated", "app_metadata": {"gastro_role": "plataforma"}}', '{"app_metadata": {"gastro_role": "plataforma"}}']::jsonb[]) t),
  '4. sem cargo, sem login ou sem papel no token, a resposta é "não", e nunca vazia');
ROLLBACK;

-- 5. O cadastro pago pelo site, com a chave do servidor, sem super-admin ativo.
BEGIN;
SELECT teste.pessoas144(); SELECT teste.loja144();
UPDATE public.users SET active = false WHERE role = 'plataforma';
GRANT USAGE ON SCHEMA teste TO service_role;
GRANT EXECUTE ON FUNCTION teste.conferir(boolean, text) TO service_role;
SELECT set_config('request.jwt.claims', '{"role": "service_role"}', true); SET LOCAL ROLE service_role;
SELECT id AS nova144 FROM public.criar_estabelecimento_do_cadastro('c1440000-0000-0000-0000-0000000000e5') \gset
SELECT teste.conferir((SELECT slug = 'cantina144' AND nome = 'Cantina do Site 144' AND plano_codigo = 'completo' FROM public.tenants WHERE id = :'nova144'), '5. o cadastro pago cria o estabelecimento, mesmo sem super-admin nenhum ativo');
SELECT teste.conferir((SELECT count(*) = 1 FROM public.assinaturas WHERE tenant_id = :'nova144') AND (SELECT count(*) = 4 FROM public.grupos_categoria WHERE tenant_id = :'nova144')
                  AND (SELECT count(*) = 24 FROM public.unidades_medida WHERE tenant_id = :'nova144'), '5. com a mensalidade, os grupos de categoria e as unidades de medida');
SELECT teste.conferir(current_setting('request.jwt.claims')::jsonb = '{"role": "service_role"}' AND public.is_super_admin() IS FALSE, '5. e o cargo emprestado sai do token assim que a chamada termina');
SELECT teste.conferir((SELECT id = :'nova144' FROM public.criar_estabelecimento_do_cadastro('c1440000-0000-0000-0000-0000000000e5')), '5. repetir devolve o mesmo estabelecimento');
INSERT INTO public.users (name, username, role, active, auth_id, tenant_id) VALUES ('Dona do Site', 'dona144', 'admin', true, :SITE, :'nova144');
SELECT public.concluir_cadastro_self_service('c1440000-0000-0000-0000-0000000000e5', 'dona144');
SELECT public.concluir_cadastro_self_service('c1440000-0000-0000-0000-0000000000e5', 'dona144');
SELECT teste.conferir((SELECT situacao = 'pronto' AND tenant_id = :'nova144' AND admin_username = 'dona144' FROM public.cadastros_self_service WHERE id = 'c1440000-0000-0000-0000-0000000000e5')
                  AND (SELECT valor_mensal = 199.90 AND data_vencimento = current_date + 30 FROM public.assinaturas WHERE tenant_id = :'nova144')
                  AND (SELECT count(*) = 1 AND sum(valor) = 199.90 FROM public.assinaturas_pagamentos WHERE tenant_id = :'nova144'), '5. concluir grava a mensalidade e um pagamento só, mesmo chamado duas vezes');
RESET ROLE;
SELECT teste.conferir(teste.gancho144 ->> 'gastro_role' = 'admin' AND teste.tentar144('authenticated', teste.token144('admin', :SITE, :'nova144'), 'SELECT count(*) FROM public.tenants') = 'passou: 1',
  '5. e a dona entra e vê só o estabelecimento dela')
  FROM (SELECT public.custom_access_token_hook(jsonb_build_object('user_id', :SITE, 'claims', '{"app_metadata": {}}'::jsonb)) -> 'claims' -> 'app_metadata' AS gancho144) teste;
SELECT teste.conferir(teste.tentar144('service_role', '{"role": "service_role"}', $q$ SELECT (public.provisionar_tenant('Direto 144')).slug $q$) LIKE '42501 Apenas a plataforma%',
  '5. o servidor sem o cargo emprestado continua sem provisionar direto, como já era');

-- Com token de pessoa ninguém chega ao caminho do servidor. O papel (role) e o
-- app_metadata são escritos pelo Supabase; a pessoa só muda o user_metadata.
SELECT teste.conferir(bool_and(teste.tentar144(papel, t, 'SELECT public.is_super_admin()') = 'passou: false'), '5. nem o desligado com "service_role" escrito onde ele consegue escrever, nem o visitante com o cargo, passam pelo caminho do servidor')
  FROM (VALUES
    ('authenticated', teste.token144('plataforma', :DUDA) || '{"user_metadata": {"role": "service_role", "gastro_role": "plataforma"}}'),
    ('authenticated', jsonb_set(teste.token144('plataforma', :DUDA), '{app_metadata,role}', '"service_role"')),
    ('anon', '{"role": "anon", "app_metadata": {"gastro_role": "plataforma"}}')) AS f(papel, t);
SELECT teste.conferir((SELECT array_agg(p.oid::regprocedure::text) = ARRAY['criar_estabelecimento_do_cadastro(uuid)'] FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                        WHERE n.nspname NOT IN ('teste', 'pg_catalog', 'information_schema') AND p.prosrc ~* 'request\.jwt' AND p.prosrc ~* 'set_config|set\s+local'),
  '5. a única função do banco que troca o token é a do cadastro pelo site');
SELECT teste.conferir(bool_and(NOT has_function_privilege('anon', f, 'EXECUTE') AND NOT has_function_privilege('authenticated', f, 'EXECUTE') AND has_function_privilege('service_role', f, 'EXECUTE')),
  '5. e ela e a que conclui o cadastro só a chave do servidor executa')
  FROM unnest(ARRAY['public.criar_estabelecimento_do_cadastro(uuid)', 'public.concluir_cadastro_self_service(uuid, text)']) f;
ROLLBACK;

-- 6. A migration não tranca a Kora para fora. Roda o arquivo de verdade, por cima
-- da guarda antiga, e a consulta do spec ao lado, que tem de dizer a mesma coisa.
CREATE OR REPLACE FUNCTION teste.aplicar144(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM teste.guarda_antiga144();
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN raise_exception THEN
    RETURN 'recusou: ' || SQLERRM || CASE WHEN (SELECT prosrc FROM pg_proc WHERE oid = 'public.is_super_admin()'::regprocedure) ~ 'super_admin_ativo' THEN ' (mas mudou a guarda)' ELSE '' END;
  END;
  RETURN CASE WHEN (SELECT prosrc FROM pg_proc WHERE oid = 'public.is_super_admin()'::regprocedure) ~ 'super_admin_ativo' THEN 'aplicou' ELSE 'não mudou nada' END;
END $$;
-- O que a consulta do spec responde: quantos continuam entrando e quantos ficam de fora.
CREATE OR REPLACE FUNCTION teste.consulta144(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v text;
BEGIN
  EXECUTE format('SELECT count(*) FILTER (WHERE situacao LIKE ''1.%%'') || '' entram, '' || count(*) FILTER (WHERE situacao NOT LIKE ''1.%%'') || '' ficam de fora'' FROM (%s) c', rtrim(btrim(p_sql, E' \n'), ';')) INTO v;
  RETURN v;
END $$;
BEGIN;
-- A coluna existe no Supabase; o esqueleto de auth.users do banco de teste não a tem.
ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS last_sign_in_at timestamptz;
DELETE FROM public.users WHERE role = 'plataforma';
SELECT teste.conferir(teste.consulta144(:'consulta') = '0 entram, 0 ficam de fora' AND teste.aplicar144(:'migration') = 'aplicou', '6. num banco novo, sem super-admin nenhum, a migration aplica');
SELECT teste.pessoas144();
SELECT teste.conferir(teste.consulta144(:'consulta') = '1 entram, 2 ficam de fora' AND teste.aplicar144(:'migration') = 'aplicou', '6. com um super-admin ativo e outros não, aplica, e a consulta lista os que ficam de fora');
UPDATE public.users SET active = false WHERE auth_id = :VERA;
SELECT teste.conferir(teste.consulta144(:'consulta') = '0 entram, 3 ficam de fora' AND teste.aplicar144(:'migration') LIKE 'recusou: Nada foi mudado%' AND teste.aplicar144(:'migration') NOT LIKE '%mas mudou a guarda%',
  '6. com o único super-admin desligado, ela se recusa e a guarda antiga continua');
UPDATE public.users SET active = true, auth_id = NULL WHERE username = 'vera144';
SELECT teste.conferir(teste.consulta144(:'consulta') LIKE '0 entram,%' AND teste.aplicar144(:'migration') LIKE 'recusou: Nada foi mudado%', '6. com o cadastro ativo e sem conta de acesso, também');
DELETE FROM public.users WHERE role = 'plataforma';
UPDATE auth.users SET raw_app_meta_data = '{"gastro_role": "plataforma"}' WHERE id = :SOFIA;
SELECT teste.conferir(teste.consulta144(:'consulta') = '0 entram, 1 ficam de fora' AND teste.aplicar144(:'migration') LIKE 'recusou: Nada foi mudado%', '6. e com um login de plataforma que não tem cadastro nenhum, também');
ROLLBACK;

-- 7. O peso para quem não é da plataforma, e a permissão que as regras pedem.
BEGIN;
SELECT teste.pessoas144(); SELECT teste.loja144();
CREATE OR REPLACE FUNCTION teste.plano144(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_linha text; v_plano text := '';
BEGIN
  FOR v_linha IN EXECUTE 'EXPLAIN ' || p_sql LOOP v_plano := v_plano || v_linha || E'\n'; END LOOP;
  RETURN v_plano;
END $$;
GRANT EXECUTE ON FUNCTION teste.plano144(text) TO authenticated;
SELECT set_config('request.jwt.claims', teste.token144('admin', :ANA, :A)::text, true); SET LOCAL ROLE authenticated;
SELECT teste.conferir(bool_and(p !~ 'is_super_admin' AND p ~ 'gastro_role.*super_admin_ativo_no_cadastro'), '7. a guarda continua embutida nas consultas: o cargo é comparado antes, na própria linha')
  FROM (SELECT teste.plano144('SELECT * FROM public.' || t) AS p FROM unnest(ARRAY['nfce_emitidas', 'ia_uso', 'tenants', 'users', 'assinaturas_pagamentos']) t) x;
RESET ROLE;
SET LOCAL track_functions = 'all';
SELECT set_config('request.jwt.claims', teste.token144('admin', :ANA, :A)::text, true); SET LOCAL ROLE authenticated;
SELECT count(*) FROM public.tenants, public.users, public.ia_uso;
SELECT count(*) FROM public.assinaturas_pagamentos;
RESET ROLE;
SELECT teste.conferir(coalesce(pg_stat_get_xact_function_calls('public.super_admin_ativo_no_cadastro()'::regprocedure), 0) = 0, '7. e quem é de restaurante lê as tabelas sem uma chamada sequer à conferência do cadastro');
SELECT set_config('request.jwt.claims', teste.token144('plataforma', :VERA)::text, true); SET LOCAL ROLE authenticated;
SELECT count(*) FROM public.tenants;
RESET ROLE;
SELECT teste.conferir(pg_stat_get_xact_function_calls('public.super_admin_ativo_no_cadastro()'::regprocedure) > 0, '7. (o contador funciona: com o super-admin ela é chamada)');
SELECT teste.conferir(has_function_privilege(papel, f, 'EXECUTE'), format('7. o papel %s executa %s, que as regras chamam em nome dele', papel, f))
  FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) papel, unnest(ARRAY['public.is_super_admin()', 'public.super_admin_ativo_no_cadastro()']) f;
-- Por que o visitante precisa dela: sem a permissão, a leitura cai com erro em vez
-- de voltar vazia, porque o banco confere a permissão antes de fazer a conta.
GRANT SELECT ON public.tenants TO anon;
SELECT teste.conferir(teste.tentar144('anon', '{"role": "anon"}', 'SELECT count(*) FROM public.tenants') = 'passou: 0', '7. o visitante lê sem erro, e não vê estabelecimento nenhum');
REVOKE EXECUTE ON FUNCTION public.super_admin_ativo_no_cadastro() FROM anon;
SELECT teste.conferir(teste.tentar144('anon', '{"role": "anon"}', 'SELECT count(*) FROM public.tenants') LIKE '42501 permission denied for function super_admin_ativo_no_cadastro%', '7. (fechada para ele, a mesma leitura daria erro: por isso a permissão fica)');
ROLLBACK;

DROP TABLE teste.resultado144, teste.provas144, teste.quem144;
DROP FUNCTION teste.aplicar144(text), teste.consulta144(text), teste.diferentes144(), teste.rodar144(text), teste.guarda_antiga144(), teste.loja144(),
  teste.pessoas144(), teste.token144(text, uuid, uuid), teste.tentar144(text, jsonb, text);
