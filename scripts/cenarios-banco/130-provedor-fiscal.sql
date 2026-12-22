-- Cenários da 20270240 (rodada 240): emissor de notas por provedor (Brasil NFe).
--
-- O caminho direto na Sefaz continua o padrão. A plataforma escolhe, por
-- estabelecimento, emitir pela Brasil NFe; cada estabelecimento é cadastrado
-- na conta da Kora no emissor e recebe um Token de empresa, que fica no Vault
-- e que só o servidor (service_role) grava e lê.
--
-- Prova, em ordem:
--   1. o provedor nasce 'sefaz' e o dono do estabelecimento não troca sozinho
--      (nem pelo UPDATE, nem pelo INSERT); o servidor troca;
--   2. só o super-admin troca pela fiscal_definir_provedor, com valor
--      válido, estabelecimento com configuração e sem nota esperando envio;
--   3. só o service_role grava e lê o Token; a mensagem sai sem o token;
--   4. a situação: admin e gerente do próprio estabelecimento veem, sem
--      segredo; garçom, caixa, desligado e login sem cadastro não veem; um
--      estabelecimento não vê o do outro;
--   5. a lista da plataforma é só do super-admin;
--   6. visitante sem login não alcança nada;
--   7. apagar o estabelecimento apaga o segredo do Token.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set C '''c1300000-0000-0000-0000-00000000000c'''
\set TOKEN_A '''token-de-mentira-130-loja-a'''

GRANT USAGE ON SCHEMA teste TO service_role;

-- JWT de um funcionário com cadastro no estabelecimento (sub ligado ao
-- public.users), criado na transação se ainda não existir.
CREATE OR REPLACE FUNCTION teste.como130(p_papel text, p_tenant uuid, p_ativo boolean DEFAULT true) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  v_sub uuid := md5('cenario 130 ' || p_papel || ' ' || p_tenant || ' ' || p_ativo)::uuid;
BEGIN
  INSERT INTO auth.users (id, email) VALUES (v_sub, 'c130-' || p_papel || '-' || left(p_tenant::text, 8) || '-' || p_ativo || '@loja.test')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.users (name, username, role, active, tenant_id, auth_id)
  VALUES ('Cadastro 130 ' || p_papel, 'c130_' || p_papel || '_' || left(p_tenant::text, 8) || '_' || p_ativo, p_papel, p_ativo, p_tenant, v_sub)
  ON CONFLICT (auth_id) DO NOTHING;
  PERFORM set_config('request.jwt.claims', json_build_object(
    'sub', v_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
END $$;
-- Executa como quem chama e devolve a recusa ("SQLSTATE mensagem"), ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa130(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- Executa como quem chama e devolve o jsonb, ou {"erro": "SQLSTATE mensagem"}.
CREATE OR REPLACE FUNCTION teste.json130(p_sql text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  v jsonb;
BEGIN
  EXECUTE p_sql INTO v;
  RETURN v;
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
-- A configuração fiscal mínima de um estabelecimento, gravada pelo dono do banco.
CREATE OR REPLACE FUNCTION teste.config130(p_tenant uuid) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.tenant_fiscal_config (tenant_id, cnpj, ie, crt, razao_social)
  VALUES (p_tenant, '12345678000195', '0960000000', 1, 'Loja 130 Ltda')
  ON CONFLICT (tenant_id) DO NOTHING;
$$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA teste TO anon, authenticated, service_role;

BEGIN;

-- Loja C, só para o bloco 7 (apagar).
INSERT INTO public.tenants (id, nome, slug, plano_codigo)
VALUES ('c1300000-0000-0000-0000-00000000000c', 'Loja C 130', 'loja-c130', 'avancado');
SELECT teste.config130(:A);
SELECT teste.config130(:C);

-- ── 1. O provedor nasce sefaz e o dono não troca sozinho ───────────
SELECT teste.conferir((SELECT provedor = 'sefaz' FROM public.tenant_fiscal_config WHERE tenant_id = :A),
  '130 1. a configuração fiscal nasce com o emissor sefaz (caminho direto)');

SELECT teste.como130('admin', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa130($q$UPDATE public.tenant_fiscal_config SET provedor = 'brasilnfe' WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'$q$) LIKE '42501 Só a plataforma%',
  '130 1. o dono do estabelecimento não troca o emissor pelo UPDATE');
SELECT teste.conferir(teste.recusa130($q$UPDATE public.tenant_fiscal_config SET serie = 2 WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'$q$) IS NULL,
  '130 1. o dono continua mudando o resto da configuração fiscal');
RESET ROLE;
SELECT teste.conferir((SELECT serie = 2 AND provedor = 'sefaz' FROM public.tenant_fiscal_config WHERE tenant_id = :A),
  '130 1. a série mudou e o emissor continuou sefaz');

SELECT teste.como130('admin', :B); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa130($q$INSERT INTO public.tenant_fiscal_config (tenant_id, provedor) VALUES ('bbbbbbbb-0000-0000-0000-000000000002', 'brasilnfe')$q$) LIKE '42501 Só a plataforma%',
  '130 1. o dono não cria a configuração já com o emissor brasilnfe');
SELECT teste.conferir(teste.recusa130($q$INSERT INTO public.tenant_fiscal_config (tenant_id) VALUES ('bbbbbbbb-0000-0000-0000-000000000002')$q$) IS NULL,
  '130 1. o dono cria a configuração com o emissor padrão');
RESET ROLE;

SET LOCAL ROLE service_role;
UPDATE public.tenant_fiscal_config SET provedor = 'brasilnfe' WHERE tenant_id = 'bbbbbbbb-0000-0000-0000-000000000002';
RESET ROLE;
SELECT teste.conferir((SELECT provedor = 'brasilnfe' FROM public.tenant_fiscal_config WHERE tenant_id = :B),
  '130 1. o servidor (service_role) troca o emissor direto');
SELECT teste.conferir(teste.recusa130($q$UPDATE public.tenant_fiscal_config SET provedor = 'outro' WHERE tenant_id = 'bbbbbbbb-0000-0000-0000-000000000002'$q$) LIKE '23514%',
  '130 1. emissor fora da lista é recusado pela regra da coluna');
UPDATE public.tenant_fiscal_config SET provedor = 'sefaz' WHERE tenant_id = :B;

-- ── 2. Só o super-admin troca pela fiscal_definir_provedor ─────────
SELECT teste.como130('admin', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa130($q$SELECT public.fiscal_definir_provedor('aaaaaaaa-0000-0000-0000-000000000001', 'brasilnfe')$q$) LIKE '42501 Só a plataforma%',
  '130 2. o dono do estabelecimento não escolhe o emissor pela função');
RESET ROLE;

SELECT teste.como('plataforma', NULL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.json130($q$SELECT public.fiscal_definir_provedor('aaaaaaaa-0000-0000-0000-000000000001', 'brasilnfe')$q$) ->> 'provedor' = 'brasilnfe',
  '130 2. o super-admin escolhe a Brasil NFe para a loja A');
SELECT teste.conferir(teste.recusa130($q$SELECT public.fiscal_definir_provedor('aaaaaaaa-0000-0000-0000-000000000001', 'outro')$q$) LIKE '22023%',
  '130 2. emissor desconhecido é recusado');
SELECT teste.conferir(teste.recusa130($q$SELECT public.fiscal_definir_provedor('dddddddd-0000-0000-0000-000000000130', 'brasilnfe')$q$) LIKE 'P0002%',
  '130 2. estabelecimento sem configuração fiscal é recusado');
RESET ROLE;
SELECT teste.conferir((SELECT provedor = 'brasilnfe' FROM public.tenant_fiscal_config WHERE tenant_id = :A),
  '130 2. a troca do super-admin ficou gravada');

-- Nota do provedor esperando envio segura a troca; a reserva que falhou antes
-- de assinar (pendente sem XML e sem provedor) não segura.
INSERT INTO public.nfce_emitidas (id, tenant_id, venda_id, numero, serie, status, motivo)
VALUES ('c1300000-0000-0000-0000-0000000000f1', :A, 'v130-fantasma', 7, 1, 'pendente', 'falha_pos_reserva');
SELECT teste.como('plataforma', NULL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa130($q$SELECT public.fiscal_definir_provedor('aaaaaaaa-0000-0000-0000-000000000001', 'sefaz')$q$) IS NULL,
  '130 2. a reserva que falhou antes de assinar não segura a troca');
SELECT public.fiscal_definir_provedor(:A, 'brasilnfe');
RESET ROLE;
INSERT INTO public.nfce_emitidas (id, tenant_id, venda_id, numero, serie, status, provedor, envio_provedor)
VALUES ('c1300000-0000-0000-0000-0000000000f2', :A, 'v130-pendente', 8, 1, 'pendente', 'brasilnfe', '{"Numero": 8}');
SELECT teste.como('plataforma', NULL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa130($q$SELECT public.fiscal_definir_provedor('aaaaaaaa-0000-0000-0000-000000000001', 'sefaz')$q$) LIKE '55006 Este estabelecimento tem nota esperando envio%',
  '130 2. nota do provedor esperando envio segura a troca do emissor');
RESET ROLE;
DELETE FROM public.nfce_emitidas WHERE id IN ('c1300000-0000-0000-0000-0000000000f1', 'c1300000-0000-0000-0000-0000000000f2');

-- ── 3. Só o service_role grava e lê o Token ────────────────────────
SELECT teste.como130('admin', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa130($q$SELECT public.fiscal_gravar_provedor_empresa('aaaaaaaa-0000-0000-0000-000000000001', 'brasilnfe', 'cadastrada', NULL, 'x', 2::smallint, NULL)$q$) LIKE '42501%',
  '130 3. o dono não grava o token do emissor');
SELECT teste.conferir(teste.recusa130($q$SELECT * FROM public.fiscal_ler_token_provedor('aaaaaaaa-0000-0000-0000-000000000001')$q$) LIKE '42501%',
  '130 3. o dono não lê o token do emissor');
SELECT teste.conferir(teste.recusa130($q$SELECT * FROM public.tenant_provedor_fiscal$q$) LIKE '42501%',
  '130 3. o dono não lê a tabela do cadastro no emissor');
SELECT teste.conferir(teste.recusa130($q$INSERT INTO public.tenant_provedor_fiscal (tenant_id, provedor, situacao) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'brasilnfe', 'recusada')$q$) LIKE '42501%',
  '130 3. o dono não grava na tabela do cadastro no emissor');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT teste.conferir(teste.recusa130($q$SELECT public.fiscal_gravar_provedor_empresa('aaaaaaaa-0000-0000-0000-000000000001', 'brasilnfe', 'cadastrada', NULL, NULL, 2::smallint, NULL)$q$) LIKE '%cadastro sem token%',
  '130 3. cadastrada sem token é recusado');
SELECT public.fiscal_gravar_provedor_empresa(:A, 'brasilnfe', 'cadastrada', 'Cadastro aceito para o token ' || :TOKEN_A, :TOKEN_A, 2::smallint, NULL);
SELECT teste.conferir((SELECT token = 'token-de-mentira-130-loja-a' AND situacao = 'cadastrada' AND ambiente = 2
                         FROM public.fiscal_ler_token_provedor(:A)),
  '130 3. o servidor grava e lê o token da loja A');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.fiscal_ler_token_provedor(:B)),
  '130 3. a loja B não tem token');
RESET ROLE;
SELECT teste.conferir((SELECT mensagem = 'Cadastro aceito para o token ***' AND token_secret_id IS NOT NULL
                         FROM public.tenant_provedor_fiscal WHERE tenant_id = :A),
  '130 3. a mensagem guardada sai sem o token, e o token fica só no Vault');
SELECT teste.conferir((SELECT count(*) = 1 FROM vault.secrets WHERE name = 'brasilnfe_token_' || :A),
  '130 3. um segredo por estabelecimento, com nome próprio');

-- A recusa do certificado depois do cadastro mantém o token guardado.
SET LOCAL ROLE service_role;
SELECT public.fiscal_gravar_provedor_empresa(:A, 'brasilnfe', 'recusada', 'Certificado recusado', NULL, NULL, NULL);
RESET ROLE;
SELECT teste.conferir((SELECT p.situacao = 'recusada' AND p.ambiente = 2 AND s.secret = 'token-de-mentira-130-loja-a'
                         FROM public.tenant_provedor_fiscal p JOIN vault.secrets s ON s.id = p.token_secret_id
                        WHERE p.tenant_id = :A),
  '130 3. a recusa depois do cadastro mantém o token e o ambiente');
SET LOCAL ROLE service_role;
SELECT public.fiscal_gravar_provedor_empresa(:A, 'brasilnfe', 'cadastrada', NULL, 'token-de-mentira-130-novo', 2::smallint, NULL);
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1 AND min(secret) = 'token-de-mentira-130-novo' FROM vault.secrets WHERE name = 'brasilnfe_token_' || :A),
  '130 3. o token novo substitui o antigo no mesmo segredo');

-- ── 4. A situação, só para admin e gerente, sem segredo ────────────
SELECT teste.como130('admin', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT s ->> 'provedor' = 'brasilnfe' AND s ->> 'situacao' = 'cadastrada' AND (s ->> 'ambiente')::int = 2
                              AND s ? 'atualizado_em' AND s ? 'mensagem'
                              AND NOT (s::text ~* 'token|secret')
                         FROM teste.json130('SELECT public.fiscal_situacao_provedor()') s),
  '130 4. o dono da loja A vê a situação do emissor, sem token nem id de segredo');
RESET ROLE;
SELECT teste.como130('gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.json130('SELECT public.fiscal_situacao_provedor()') ->> 'situacao' = 'cadastrada',
  '130 4. o gerente da loja A vê a situação');
RESET ROLE;
SELECT teste.como130('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.json130('SELECT public.fiscal_situacao_provedor()') ->> 'erro' LIKE '42501%',
  '130 4. o caixa não vê a situação do emissor');
RESET ROLE;
SELECT teste.como130('garcom', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.json130('SELECT public.fiscal_situacao_provedor()') ->> 'erro' LIKE '42501%',
  '130 4. o garçom não vê a situação do emissor');
RESET ROLE;
SELECT teste.como130('admin', :A, false); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.json130('SELECT public.fiscal_situacao_provedor()') ->> 'erro' LIKE '42501%',
  '130 4. o dono desligado, com o token ainda valendo, não vê');
RESET ROLE;
SELECT teste.como('admin', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.json130('SELECT public.fiscal_situacao_provedor()') ->> 'erro' LIKE '42501%',
  '130 4. login com cargo de dono mas sem cadastro no estabelecimento não vê');
RESET ROLE;
SELECT teste.como130('admin', :B); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT s ->> 'provedor' = 'sefaz' AND s ->> 'situacao' = 'nao_cadastrada' AND s -> 'mensagem' = 'null'::jsonb
                         FROM teste.json130('SELECT public.fiscal_situacao_provedor()') s),
  '130 4. o dono da loja B vê só a própria situação (sefaz, não cadastrada), nada da loja A');
SELECT teste.conferir(teste.recusa130($q$SELECT public.fiscal_definir_provedor('aaaaaaaa-0000-0000-0000-000000000001', 'sefaz')$q$) LIKE '42501%',
  '130 4. o dono da loja B não mexe no emissor da loja A');
RESET ROLE;

-- ── 5. A lista da plataforma ───────────────────────────────────────
SELECT teste.como('plataforma', NULL); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) FILTER (WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001' AND provedor = 'brasilnfe' AND situacao = 'cadastrada') = 1
                          AND count(*) FILTER (WHERE tenant_id = 'bbbbbbbb-0000-0000-0000-000000000002' AND provedor = 'sefaz' AND situacao = 'nao_cadastrada') = 1
                         FROM public.fiscal_situacao_provedores_plataforma()),
  '130 5. o super-admin vê o emissor de cada estabelecimento');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.fiscal_situacao_provedores_plataforma() r WHERE to_jsonb(r)::text ~* 'token|secret'),
  '130 5. a lista da plataforma não leva token nem id de segredo');
RESET ROLE;
SELECT teste.como130('admin', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa130('SELECT * FROM public.fiscal_situacao_provedores_plataforma()') LIKE '42501%',
  '130 5. o dono do estabelecimento não vê a lista da plataforma');
RESET ROLE;

-- ── 6. Visitante sem login ─────────────────────────────────────────
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa130('SELECT public.fiscal_situacao_provedor()') LIKE '42501%',
  '130 6. visitante sem login não vê a situação');
SELECT teste.conferir(teste.recusa130('SELECT * FROM public.fiscal_situacao_provedores_plataforma()') LIKE '42501%',
  '130 6. visitante sem login não vê a lista da plataforma');
SELECT teste.conferir(teste.recusa130($q$SELECT public.fiscal_definir_provedor('aaaaaaaa-0000-0000-0000-000000000001', 'sefaz')$q$) LIKE '42501%',
  '130 6. visitante sem login não escolhe o emissor');
SELECT teste.conferir(teste.recusa130($q$SELECT * FROM public.fiscal_ler_token_provedor('aaaaaaaa-0000-0000-0000-000000000001')$q$) LIKE '42501%',
  '130 6. visitante sem login não lê o token');
SELECT teste.conferir(teste.recusa130('SELECT * FROM public.tenant_provedor_fiscal') LIKE '42501%',
  '130 6. visitante sem login não lê a tabela do cadastro no emissor');
RESET ROLE;

-- ── 7. Apagar o estabelecimento apaga o segredo do Token ───────────
SET LOCAL ROLE service_role;
SELECT public.fiscal_gravar_provedor_empresa(:C, 'brasilnfe', 'cadastrada', NULL, 'token-de-mentira-130-loja-c', 1::smallint, NULL);
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1 FROM vault.secrets WHERE name = 'brasilnfe_token_' || :C),
  '130 7. a loja C tem o segredo do token antes de apagar');
SELECT teste.como('plataforma', NULL); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT (r -> 'linhas' ->> 'segredos_do_emissor')::int = 1 AND (r -> 'linhas' ->> 'tenant_provedor_fiscal')::int = 1
                         FROM teste.json130($q$SELECT public.apagar_dados_estabelecimento('c1300000-0000-0000-0000-00000000000c', 'loja-c130')$q$) r),
  '130 7. a plataforma apaga a loja C e a contagem mostra o segredo do emissor');
RESET ROLE;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'brasilnfe_token_' || :C),
  '130 7. o segredo do token da loja C saiu do Vault');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.tenant_provedor_fiscal WHERE tenant_id = :C),
  '130 7. o cadastro da loja C no emissor saiu junto');
SELECT teste.conferir((SELECT count(*) = 1 FROM vault.secrets WHERE name = 'brasilnfe_token_' || :A),
  '130 7. o segredo da loja A continua lá');

ROLLBACK;
