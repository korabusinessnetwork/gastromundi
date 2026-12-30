-- Cenários da 20270305 (rodada 240): emissor de notas por provedor (Brasil NFe).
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
--   7. apagar o estabelecimento apaga o segredo do Token (e o envio guardado);
--   8. ajuste 1 da revisão: o envio que vai ao emissor mora numa tabela só do
--      servidor, que o caixa não lê, não grava e não altera pela linha da
--      nota; uma linha "pendente do emissor" inventada pelo caixa não trava a
--      troca de emissor; o dono não apaga a configuração fiscal de quem emite
--      pelo emissor para voltar à Sefaz sem a plataforma;
--   9. ajuste 3 da revisão: o caixa não troca o id nem o provedor de uma
--      linha de nfce_emitidas (o envio guardado acha a nota pelo id); a
--      gravação do servidor, com o JWT de quem chamou e o mesmo provedor,
--      continua passando.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set C '''c1350000-0000-0000-0000-00000000000c'''
\set TOKEN_A '''token-de-mentira-135-loja-a'''

GRANT USAGE ON SCHEMA teste TO service_role;

-- JWT de um funcionário com cadastro no estabelecimento (sub ligado ao
-- public.users), criado na transação se ainda não existir. Sem estabelecimento,
-- o super-admin da plataforma, que também tem cadastro ativo (20270314).
CREATE OR REPLACE FUNCTION teste.como135(p_papel text, p_tenant uuid, p_ativo boolean DEFAULT true) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  v_sub uuid := md5('cenario 135 ' || p_papel || ' ' || coalesce(p_tenant::text, 'kora') || ' ' || p_ativo)::uuid;
BEGIN
  INSERT INTO auth.users (id, email) VALUES (v_sub, 'c135-' || p_papel || '-' || left(coalesce(p_tenant::text, 'kora'), 8) || '-' || p_ativo || '@loja.test')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.users (name, username, role, active, tenant_id, auth_id)
  VALUES ('Cadastro 135 ' || p_papel, 'c135_' || p_papel || '_' || left(coalesce(p_tenant::text, 'kora'), 8) || '_' || p_ativo, p_papel, p_ativo, p_tenant, v_sub)
  ON CONFLICT (auth_id) DO NOTHING;
  PERFORM set_config('request.jwt.claims', json_build_object(
    'sub', v_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
END $$;
-- Executa como quem chama e devolve a recusa ("SQLSTATE mensagem"), ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa135(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- Executa como quem chama e devolve o jsonb, ou {"erro": "SQLSTATE mensagem"}.
CREATE OR REPLACE FUNCTION teste.json135(p_sql text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  v jsonb;
BEGIN
  EXECUTE p_sql INTO v;
  RETURN v;
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
-- A configuração fiscal mínima de um estabelecimento, gravada pelo dono do banco.
CREATE OR REPLACE FUNCTION teste.config135(p_tenant uuid) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.tenant_fiscal_config (tenant_id, cnpj, ie, crt, razao_social)
  VALUES (p_tenant, '12345678000195', '0960000000', 1, 'Loja 135 Ltda')
  ON CONFLICT (tenant_id) DO NOTHING;
$$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA teste TO anon, authenticated, service_role;

BEGIN;

-- Loja C, só para o bloco 7 (apagar).
INSERT INTO public.tenants (id, nome, slug, plano_codigo)
VALUES ('c1350000-0000-0000-0000-00000000000c', 'Loja C 135', 'loja-c135', 'avancado');
SELECT teste.config135(:A);
SELECT teste.config135(:C);

-- ── 1. O provedor nasce sefaz e o dono não troca sozinho ───────────
SELECT teste.conferir((SELECT provedor = 'sefaz' FROM public.tenant_fiscal_config WHERE tenant_id = :A),
  '135 1. a configuração fiscal nasce com o emissor sefaz (caminho direto)');

SELECT teste.como135('admin', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa135($q$UPDATE public.tenant_fiscal_config SET provedor = 'brasilnfe' WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'$q$) LIKE '42501 Só a plataforma%',
  '135 1. o dono do estabelecimento não troca o emissor pelo UPDATE');
SELECT teste.conferir(teste.recusa135($q$UPDATE public.tenant_fiscal_config SET serie = 2 WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'$q$) IS NULL,
  '135 1. o dono continua mudando o resto da configuração fiscal');
RESET ROLE;
SELECT teste.conferir((SELECT serie = 2 AND provedor = 'sefaz' FROM public.tenant_fiscal_config WHERE tenant_id = :A),
  '135 1. a série mudou e o emissor continuou sefaz');

SELECT teste.como135('admin', :B); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa135($q$INSERT INTO public.tenant_fiscal_config (tenant_id, provedor) VALUES ('bbbbbbbb-0000-0000-0000-000000000002', 'brasilnfe')$q$) LIKE '42501 Só a plataforma%',
  '135 1. o dono não cria a configuração já com o emissor brasilnfe');
SELECT teste.conferir(teste.recusa135($q$INSERT INTO public.tenant_fiscal_config (tenant_id) VALUES ('bbbbbbbb-0000-0000-0000-000000000002')$q$) IS NULL,
  '135 1. o dono cria a configuração com o emissor padrão');
RESET ROLE;

SET LOCAL ROLE service_role;
UPDATE public.tenant_fiscal_config SET provedor = 'brasilnfe' WHERE tenant_id = 'bbbbbbbb-0000-0000-0000-000000000002';
RESET ROLE;
SELECT teste.conferir((SELECT provedor = 'brasilnfe' FROM public.tenant_fiscal_config WHERE tenant_id = :B),
  '135 1. o servidor (service_role) troca o emissor direto');
SELECT teste.conferir(teste.recusa135($q$UPDATE public.tenant_fiscal_config SET provedor = 'outro' WHERE tenant_id = 'bbbbbbbb-0000-0000-0000-000000000002'$q$) LIKE '23514%',
  '135 1. emissor fora da lista é recusado pela regra da coluna');
UPDATE public.tenant_fiscal_config SET provedor = 'sefaz' WHERE tenant_id = :B;

-- ── 2. Só o super-admin troca pela fiscal_definir_provedor ─────────
SELECT teste.como135('admin', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa135($q$SELECT public.fiscal_definir_provedor('aaaaaaaa-0000-0000-0000-000000000001', 'brasilnfe')$q$) LIKE '42501 Só a plataforma%',
  '135 2. o dono do estabelecimento não escolhe o emissor pela função');
RESET ROLE;

SELECT teste.como135('plataforma', NULL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.json135($q$SELECT public.fiscal_definir_provedor('aaaaaaaa-0000-0000-0000-000000000001', 'brasilnfe')$q$) ->> 'provedor' = 'brasilnfe',
  '135 2. o super-admin escolhe a Brasil NFe para a loja A');
SELECT teste.conferir(teste.recusa135($q$SELECT public.fiscal_definir_provedor('aaaaaaaa-0000-0000-0000-000000000001', 'outro')$q$) LIKE '22023%',
  '135 2. emissor desconhecido é recusado');
SELECT teste.conferir(teste.recusa135($q$SELECT public.fiscal_definir_provedor('dddddddd-0000-0000-0000-000000000135', 'brasilnfe')$q$) LIKE 'P0002%',
  '135 2. estabelecimento sem configuração fiscal é recusado');
RESET ROLE;
SELECT teste.conferir((SELECT provedor = 'brasilnfe' FROM public.tenant_fiscal_config WHERE tenant_id = :A),
  '135 2. a troca do super-admin ficou gravada');

-- Nota do provedor esperando envio (envio guardado pelo servidor) segura a
-- troca; a reserva que falhou antes de assinar (pendente sem XML e sem
-- provedor) não segura, nem a linha "do provedor" que o caixa inventa.
INSERT INTO public.nfce_emitidas (id, tenant_id, venda_id, numero, serie, status, motivo)
VALUES ('c1350000-0000-0000-0000-0000000000f1', :A, 'v135-fantasma', 7, 1, 'pendente', 'falha_pos_reserva');
SELECT teste.como135('plataforma', NULL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa135($q$SELECT public.fiscal_definir_provedor('aaaaaaaa-0000-0000-0000-000000000001', 'sefaz')$q$) IS NULL,
  '135 2. a reserva que falhou antes de assinar não segura a troca');
SELECT public.fiscal_definir_provedor(:A, 'brasilnfe');
RESET ROLE;
SELECT teste.como135('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa135($q$INSERT INTO public.nfce_emitidas (id, tenant_id, venda_id, numero, serie, status, provedor)
  VALUES ('c1350000-0000-0000-0000-0000000000f3', 'aaaaaaaa-0000-0000-0000-000000000001', 'v135-inventada', 9, 1, 'pendente', 'brasilnfe')$q$) IS NULL,
  '135 2. o caixa grava uma linha pendente marcada como do emissor (a tabela é do app)');
RESET ROLE;
SELECT teste.como135('plataforma', NULL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa135($q$SELECT public.fiscal_definir_provedor('aaaaaaaa-0000-0000-0000-000000000001', 'sefaz')$q$) IS NULL,
  '135 2. a linha do emissor inventada pelo caixa, sem envio guardado pelo servidor, não trava a troca');
SELECT public.fiscal_definir_provedor(:A, 'brasilnfe');
RESET ROLE;
INSERT INTO public.nfce_emitidas (id, tenant_id, venda_id, numero, serie, status, provedor)
VALUES ('c1350000-0000-0000-0000-0000000000f2', :A, 'v135-pendente', 8, 1, 'pendente', 'brasilnfe');
SET LOCAL ROLE service_role;
SELECT public.fiscal_guardar_envio_provedor(:A, 'c1350000-0000-0000-0000-0000000000f2', 'v135-pendente', 8, 1, 2::smallint,
  repeat('4', 44), now(), 10.00, '{"Numero": 8, "Serie": 1, "TipoAmbiente": 2, "IdentificadorInterno": "a-v135"}');
RESET ROLE;
SELECT teste.como135('plataforma', NULL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa135($q$SELECT public.fiscal_definir_provedor('aaaaaaaa-0000-0000-0000-000000000001', 'sefaz')$q$) LIKE '55006 Este estabelecimento tem nota esperando envio%',
  '135 2. nota do provedor esperando envio segura a troca do emissor');
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT public.fiscal_descartar_envio_provedor(:A, 'c1350000-0000-0000-0000-0000000000f2');
RESET ROLE;
SELECT teste.como135('plataforma', NULL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa135($q$SELECT public.fiscal_definir_provedor('aaaaaaaa-0000-0000-0000-000000000001', 'sefaz')$q$) IS NULL,
  '135 2. com o envio descartado pelo servidor, a troca volta a passar');
SELECT public.fiscal_definir_provedor(:A, 'brasilnfe');
RESET ROLE;
DELETE FROM public.nfce_emitidas WHERE id IN ('c1350000-0000-0000-0000-0000000000f1', 'c1350000-0000-0000-0000-0000000000f2', 'c1350000-0000-0000-0000-0000000000f3');

-- ── 3. Só o service_role grava e lê o Token ────────────────────────
SELECT teste.como135('admin', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa135($q$SELECT public.fiscal_gravar_provedor_empresa('aaaaaaaa-0000-0000-0000-000000000001', 'brasilnfe', 'cadastrada', NULL, 'x', 2::smallint, NULL)$q$) LIKE '42501%',
  '135 3. o dono não grava o token do emissor');
SELECT teste.conferir(teste.recusa135($q$SELECT * FROM public.fiscal_ler_token_provedor('aaaaaaaa-0000-0000-0000-000000000001')$q$) LIKE '42501%',
  '135 3. o dono não lê o token do emissor');
SELECT teste.conferir(teste.recusa135($q$SELECT * FROM public.tenant_provedor_fiscal$q$) LIKE '42501%',
  '135 3. o dono não lê a tabela do cadastro no emissor');
SELECT teste.conferir(teste.recusa135($q$INSERT INTO public.tenant_provedor_fiscal (tenant_id, provedor, situacao) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'brasilnfe', 'recusada')$q$) LIKE '42501%',
  '135 3. o dono não grava na tabela do cadastro no emissor');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT teste.conferir(teste.recusa135($q$SELECT public.fiscal_gravar_provedor_empresa('aaaaaaaa-0000-0000-0000-000000000001', 'brasilnfe', 'cadastrada', NULL, NULL, 2::smallint, NULL)$q$) LIKE '%cadastro sem token%',
  '135 3. cadastrada sem token é recusado');
SELECT public.fiscal_gravar_provedor_empresa(:A, 'brasilnfe', 'cadastrada', 'Cadastro aceito para o token ' || :TOKEN_A, :TOKEN_A, 2::smallint, NULL);
SELECT teste.conferir((SELECT token = 'token-de-mentira-135-loja-a' AND situacao = 'cadastrada' AND ambiente = 2
                         FROM public.fiscal_ler_token_provedor(:A)),
  '135 3. o servidor grava e lê o token da loja A');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.fiscal_ler_token_provedor(:B)),
  '135 3. a loja B não tem token');
RESET ROLE;
SELECT teste.conferir((SELECT mensagem = 'Cadastro aceito para o token ***' AND token_secret_id IS NOT NULL
                         FROM public.tenant_provedor_fiscal WHERE tenant_id = :A),
  '135 3. a mensagem guardada sai sem o token, e o token fica só no Vault');
SELECT teste.conferir((SELECT count(*) = 1 FROM vault.secrets WHERE name = 'brasilnfe_token_' || :A),
  '135 3. um segredo por estabelecimento, com nome próprio');

-- A recusa do certificado depois do cadastro mantém o token guardado.
SET LOCAL ROLE service_role;
SELECT public.fiscal_gravar_provedor_empresa(:A, 'brasilnfe', 'recusada', 'Certificado recusado', NULL, NULL, NULL);
RESET ROLE;
SELECT teste.conferir((SELECT p.situacao = 'recusada' AND p.ambiente = 2 AND s.secret = 'token-de-mentira-135-loja-a'
                         FROM public.tenant_provedor_fiscal p JOIN vault.secrets s ON s.id = p.token_secret_id
                        WHERE p.tenant_id = :A),
  '135 3. a recusa depois do cadastro mantém o token e o ambiente');
SET LOCAL ROLE service_role;
SELECT public.fiscal_gravar_provedor_empresa(:A, 'brasilnfe', 'cadastrada', NULL, 'token-de-mentira-135-novo', 2::smallint, NULL);
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1 AND min(secret) = 'token-de-mentira-135-novo' FROM vault.secrets WHERE name = 'brasilnfe_token_' || :A),
  '135 3. o token novo substitui o antigo no mesmo segredo');

-- ── 4. A situação, só para admin e gerente, sem segredo ────────────
SELECT teste.como135('admin', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT s ->> 'provedor' = 'brasilnfe' AND s ->> 'situacao' = 'cadastrada' AND (s ->> 'ambiente')::int = 2
                              AND s ? 'atualizado_em' AND s ? 'mensagem'
                              AND NOT (s::text ~* 'token|secret')
                         FROM teste.json135('SELECT public.fiscal_situacao_provedor()') s),
  '135 4. o dono da loja A vê a situação do emissor, sem token nem id de segredo');
RESET ROLE;
SELECT teste.como135('gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.json135('SELECT public.fiscal_situacao_provedor()') ->> 'situacao' = 'cadastrada',
  '135 4. o gerente da loja A vê a situação');
RESET ROLE;
SELECT teste.como135('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.json135('SELECT public.fiscal_situacao_provedor()') ->> 'erro' LIKE '42501%',
  '135 4. o caixa não vê a situação do emissor');
RESET ROLE;
SELECT teste.como135('garcom', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.json135('SELECT public.fiscal_situacao_provedor()') ->> 'erro' LIKE '42501%',
  '135 4. o garçom não vê a situação do emissor');
RESET ROLE;
SELECT teste.como135('admin', :A, false); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.json135('SELECT public.fiscal_situacao_provedor()') ->> 'erro' LIKE '42501%',
  '135 4. o dono desligado, com o token ainda valendo, não vê');
RESET ROLE;
SELECT teste.como('admin', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.json135('SELECT public.fiscal_situacao_provedor()') ->> 'erro' LIKE '42501%',
  '135 4. login com cargo de dono mas sem cadastro no estabelecimento não vê');
RESET ROLE;
SELECT teste.como135('admin', :B); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT s ->> 'provedor' = 'sefaz' AND s ->> 'situacao' = 'nao_cadastrada' AND s -> 'mensagem' = 'null'::jsonb
                         FROM teste.json135('SELECT public.fiscal_situacao_provedor()') s),
  '135 4. o dono da loja B vê só a própria situação (sefaz, não cadastrada), nada da loja A');
SELECT teste.conferir(teste.recusa135($q$SELECT public.fiscal_definir_provedor('aaaaaaaa-0000-0000-0000-000000000001', 'sefaz')$q$) LIKE '42501%',
  '135 4. o dono da loja B não mexe no emissor da loja A');
RESET ROLE;

-- ── 5. A lista da plataforma ───────────────────────────────────────
SELECT teste.como135('plataforma', NULL); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) FILTER (WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001' AND provedor = 'brasilnfe' AND situacao = 'cadastrada') = 1
                          AND count(*) FILTER (WHERE tenant_id = 'bbbbbbbb-0000-0000-0000-000000000002' AND provedor = 'sefaz' AND situacao = 'nao_cadastrada') = 1
                         FROM public.fiscal_situacao_provedores_plataforma()),
  '135 5. o super-admin vê o emissor de cada estabelecimento');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.fiscal_situacao_provedores_plataforma() r WHERE to_jsonb(r)::text ~* 'token|secret'),
  '135 5. a lista da plataforma não leva token nem id de segredo');
RESET ROLE;
SELECT teste.como135('admin', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa135('SELECT * FROM public.fiscal_situacao_provedores_plataforma()') LIKE '42501%',
  '135 5. o dono do estabelecimento não vê a lista da plataforma');
RESET ROLE;

-- ── 6. Visitante sem login ─────────────────────────────────────────
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa135('SELECT public.fiscal_situacao_provedor()') LIKE '42501%',
  '135 6. visitante sem login não vê a situação');
SELECT teste.conferir(teste.recusa135('SELECT * FROM public.fiscal_situacao_provedores_plataforma()') LIKE '42501%',
  '135 6. visitante sem login não vê a lista da plataforma');
SELECT teste.conferir(teste.recusa135($q$SELECT public.fiscal_definir_provedor('aaaaaaaa-0000-0000-0000-000000000001', 'sefaz')$q$) LIKE '42501%',
  '135 6. visitante sem login não escolhe o emissor');
SELECT teste.conferir(teste.recusa135($q$SELECT * FROM public.fiscal_ler_token_provedor('aaaaaaaa-0000-0000-0000-000000000001')$q$) LIKE '42501%',
  '135 6. visitante sem login não lê o token');
SELECT teste.conferir(teste.recusa135('SELECT * FROM public.tenant_provedor_fiscal') LIKE '42501%',
  '135 6. visitante sem login não lê a tabela do cadastro no emissor');
RESET ROLE;

-- ── 7. Apagar o estabelecimento apaga o segredo do Token ───────────
INSERT INTO public.nfce_emitidas (id, tenant_id, venda_id, numero, serie, status, provedor)
VALUES ('c1350000-0000-0000-0000-0000000000c1', :C, 'v135-loja-c', 3, 1, 'pendente', 'brasilnfe');
SET LOCAL ROLE service_role;
SELECT public.fiscal_gravar_provedor_empresa(:C, 'brasilnfe', 'cadastrada', NULL, 'token-de-mentira-135-loja-c', 1::smallint, NULL);
SELECT public.fiscal_guardar_envio_provedor(:C, 'c1350000-0000-0000-0000-0000000000c1', 'v135-loja-c', 3, 1, 1::smallint,
  repeat('4', 44), now(), 5.00, '{"Numero": 3, "Serie": 1, "TipoAmbiente": 1, "IdentificadorInterno": "c-v135"}');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1 FROM vault.secrets WHERE name = 'brasilnfe_token_' || :C),
  '135 7. a loja C tem o segredo do token antes de apagar');
SELECT teste.como135('plataforma', NULL); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT (r -> 'linhas' ->> 'segredos_do_emissor')::int = 1 AND (r -> 'linhas' ->> 'tenant_provedor_fiscal')::int = 1
                         FROM teste.json135($q$SELECT public.apagar_dados_estabelecimento('c1350000-0000-0000-0000-00000000000c', 'loja-c135')$q$) r),
  '135 7. a plataforma apaga a loja C e a contagem mostra o segredo do emissor');
RESET ROLE;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'brasilnfe_token_' || :C),
  '135 7. o segredo do token da loja C saiu do Vault');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.tenant_provedor_fiscal WHERE tenant_id = :C),
  '135 7. o cadastro da loja C no emissor saiu junto');
SELECT teste.conferir((SELECT count(*) = 1 FROM vault.secrets WHERE name = 'brasilnfe_token_' || :A),
  '135 7. o segredo da loja A continua lá');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.nfce_envio_provedor WHERE tenant_id = :C),
  '135 7. o envio guardado da loja C saiu junto (varredura pelo tenant_id)');

-- ── 8. Ajuste 1: o envio ao emissor é só do servidor ───────────────
INSERT INTO public.nfce_emitidas (id, tenant_id, venda_id, numero, serie, status, provedor, tp_amb, chave)
VALUES ('c1350000-0000-0000-0000-0000000000e1', :A, 'v135-emissor', 21, 1, 'pendente', 'brasilnfe', 2, repeat('4', 44));

SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM information_schema.columns
                                   WHERE table_schema = 'public' AND table_name = 'nfce_emitidas' AND column_name = 'envio_provedor'),
  '135 8. nfce_emitidas não tem mais a coluna do envio (o app grava nessa tabela)');

-- O servidor guarda só o envio que confere com a nota deste estabelecimento.
SET LOCAL ROLE service_role;
SELECT teste.conferir(teste.recusa135($q$SELECT public.fiscal_guardar_envio_provedor('aaaaaaaa-0000-0000-0000-000000000001', 'c1350000-0000-0000-0000-0000000000e1',
  'v135-emissor', 21, 1, 2::smallint, repeat('4', 44), now(), 10.00, '{"Numero": 22, "Serie": 1, "TipoAmbiente": 2, "IdentificadorInterno": "a-v135e"}')$q$) LIKE '%não confere%',
  '135 8. envio com outro número não é guardado');
SELECT teste.conferir(teste.recusa135($q$SELECT public.fiscal_guardar_envio_provedor('aaaaaaaa-0000-0000-0000-000000000001', 'c1350000-0000-0000-0000-0000000000e1',
  'v135-emissor', 21, 1, 2::smallint, repeat('4', 44), now(), 10.00, '{"Numero": 21, "Serie": 1, "TipoAmbiente": 1, "IdentificadorInterno": "a-v135e"}')$q$) LIKE '%não confere%',
  '135 8. envio com outro ambiente (produção no lugar de homologação) não é guardado');
SELECT teste.conferir(teste.recusa135($q$SELECT public.fiscal_guardar_envio_provedor('bbbbbbbb-0000-0000-0000-000000000002', 'c1350000-0000-0000-0000-0000000000e1',
  'v135-emissor', 21, 1, 2::smallint, repeat('4', 44), now(), 10.00, '{"Numero": 21, "Serie": 1, "TipoAmbiente": 2, "IdentificadorInterno": "a-v135e"}')$q$) LIKE '%outro estabelecimento%',
  '135 8. o envio não é ligado à nota de outro estabelecimento');
SELECT public.fiscal_guardar_envio_provedor(:A, 'c1350000-0000-0000-0000-0000000000e1', 'v135-emissor', 21, 1, 2::smallint,
  repeat('4', 44), now(), 10.00, '{"Numero": 21, "Serie": 1, "TipoAmbiente": 2, "IdentificadorInterno": "a-v135e", "ValorTotal": 10.0, "Produtos": [{"NmProduto": "X-Burguer", "ValorTotal": 10.0}]}');
RESET ROLE;

-- O caixa não alcança o envio, nem pela tabela, nem pelas funções.
SELECT teste.como135('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa135('SELECT * FROM public.nfce_envio_provedor') LIKE '42501%',
  '135 8. o caixa não lê o envio guardado');
SELECT teste.conferir(teste.recusa135($q$UPDATE public.nfce_envio_provedor SET envio = '{"ValorTotal": 1}' WHERE nota_id = 'c1350000-0000-0000-0000-0000000000e1'$q$) LIKE '42501%',
  '135 8. o caixa não altera o envio guardado');
SELECT teste.conferir(teste.recusa135($q$INSERT INTO public.nfce_envio_provedor (nota_id, tenant_id, venda_id, identificador_interno, numero, serie, tp_amb, chave, dh_emi, envio)
  VALUES ('c1350000-0000-0000-0000-0000000000e2', 'aaaaaaaa-0000-0000-0000-000000000001', 'v135-inventada', 'x', 1, 1, 1, 'x', now(), '{}')$q$) LIKE '42501%',
  '135 8. o caixa não inventa um envio');
SELECT teste.conferir(teste.recusa135($q$DELETE FROM public.nfce_envio_provedor$q$) LIKE '42501%',
  '135 8. o caixa não apaga o envio guardado');
SELECT teste.conferir(teste.recusa135($q$SELECT public.fiscal_guardar_envio_provedor('aaaaaaaa-0000-0000-0000-000000000001', 'c1350000-0000-0000-0000-0000000000e1',
  'v135-emissor', 21, 1, 1::smallint, repeat('4', 44), now(), 1.00, '{"Numero": 21, "Serie": 1, "TipoAmbiente": 1, "IdentificadorInterno": "a-v135e"}')$q$) LIKE '42501%',
  '135 8. o caixa não chama a função que guarda o envio');
SELECT teste.conferir(teste.recusa135($q$SELECT * FROM public.fiscal_ler_envios_provedor('aaaaaaaa-0000-0000-0000-000000000001', NULL, 10)$q$) LIKE '42501%',
  '135 8. o caixa não chama a função que lê o envio');
SELECT teste.conferir(teste.recusa135($q$SELECT public.fiscal_descartar_envio_provedor('aaaaaaaa-0000-0000-0000-000000000001', 'c1350000-0000-0000-0000-0000000000e1')$q$) LIKE '42501%',
  '135 8. o caixa não descarta o envio guardado');
SELECT teste.conferir(teste.recusa135($q$UPDATE public.nfce_emitidas SET envio_provedor = '{"ValorTotal": 1, "TipoAmbiente": 1}' WHERE id = 'c1350000-0000-0000-0000-0000000000e1'$q$) LIKE '42703%',
  '135 8. o caixa não tem onde gravar um envio na linha da nota');
-- O que o caixa ainda grava na linha da nota (é a tabela do app) não muda o que vai ao emissor.
SELECT teste.conferir(teste.recusa135($q$UPDATE public.nfce_emitidas SET numero = 99, tp_amb = 1, v_nf = 1.00 WHERE id = 'c1350000-0000-0000-0000-0000000000e1'$q$) IS NULL,
  '135 8. o caixa ainda altera a linha da nota que a tela mostra');
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT teste.conferir((SELECT numero = 21 AND tp_amb = 2 AND v_nf = 10.00 AND envio ->> 'TipoAmbiente' = '2'
                              AND envio -> 'Produtos' -> 0 ->> 'NmProduto' = 'X-Burguer'
                         FROM public.fiscal_ler_envios_provedor(:A, 'v135-emissor', 10)),
  '135 8. o envio que o servidor lê é o que ele guardou, não o que o caixa alterou na linha');
SELECT teste.conferir((SELECT count(*) = 0 FROM public.fiscal_ler_envios_provedor(:B, NULL, 10)),
  '135 8. a loja B não lê o envio da loja A');
RESET ROLE;
-- A plataforma não troca o emissor com essa nota esperando, mesmo com a linha
-- da tela alterada para autorizada.
UPDATE public.nfce_emitidas SET status = 'autorizada' WHERE id = 'c1350000-0000-0000-0000-0000000000e1';
SELECT teste.como135('plataforma', NULL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa135($q$SELECT public.fiscal_definir_provedor('aaaaaaaa-0000-0000-0000-000000000001', 'sefaz')$q$) LIKE '55006%',
  '135 8. o envio guardado segura a troca, qualquer que seja a linha da tela');
RESET ROLE;

-- O dono não apaga a configuração de quem emite pelo emissor (voltaria ao padrão sefaz).
SELECT teste.como135('admin', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa135($q$DELETE FROM public.tenant_fiscal_config WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'$q$) LIKE '42501%',
  '135 8. o dono não apaga a configuração fiscal de quem emite pelo emissor');
RESET ROLE;
SELECT teste.conferir((SELECT provedor = 'brasilnfe' FROM public.tenant_fiscal_config WHERE tenant_id = :A),
  '135 8. a configuração da loja A continua no emissor');
SELECT teste.como135('admin', :B); SET LOCAL ROLE authenticated;
-- Desde a 20270530 (revisão de segurança do PR 316) o app não apaga a
-- configuração de ninguém: apagar e criar de novo voltaria o contador da nota.
SELECT teste.conferir(teste.recusa135($q$DELETE FROM public.tenant_fiscal_config WHERE tenant_id = 'bbbbbbbb-0000-0000-0000-000000000002'$q$) LIKE '42501%',
  '135 8. nem o dono da loja na Sefaz direta apaga a configuração pelo app (o contador da nota voltaria)');
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT public.fiscal_descartar_envio_provedor(:A, 'c1350000-0000-0000-0000-0000000000e1');
SELECT teste.conferir((SELECT count(*) = 0 FROM public.fiscal_ler_envios_provedor(:A, NULL, 10)),
  '135 8. o servidor descarta o envio quando a nota sai de pendente');
RESET ROLE;

-- ── 9. Ajuste 3: o id e o provedor da linha não mudam pelo app ─────
INSERT INTO public.nfce_emitidas (id, tenant_id, venda_id, numero, serie, status, provedor, tp_amb, chave)
VALUES ('c1350000-0000-0000-0000-0000000000a9', :A, 'v135-ajuste3', 31, 1, 'pendente', 'brasilnfe', 2, repeat('6', 44)),
       ('c1350000-0000-0000-0000-0000000000aa', :A, 'v135-sefaz3', 32, 1, 'pendente', NULL, 2, repeat('7', 44));
SELECT teste.conferir(EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'nfce_emitidas_identidade_protegida'
                                AND tgrelid = 'public.nfce_emitidas'::regclass AND NOT tgisinternal),
  '135 9. o gatilho que protege o id e o provedor está em nfce_emitidas');
SELECT teste.como135('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa135($q$UPDATE public.nfce_emitidas SET id = 'c1350000-0000-0000-0000-0000000000ab' WHERE id = 'c1350000-0000-0000-0000-0000000000a9'$q$) LIKE '42501 A identificação da nota fiscal não pode ser trocada.%',
  '135 9. o caixa não troca o id da linha pendente do emissor');
SELECT teste.conferir(teste.recusa135($q$UPDATE public.nfce_emitidas SET provedor = NULL WHERE id = 'c1350000-0000-0000-0000-0000000000a9'$q$) LIKE '42501 O emissor por onde a nota fiscal saiu%',
  '135 9. o caixa não tira a linha do emissor (provedor nulo seria nota da Sefaz)');
SELECT teste.conferir(teste.recusa135($q$UPDATE public.nfce_emitidas SET provedor = 'brasilnfe' WHERE id = 'c1350000-0000-0000-0000-0000000000aa'$q$) LIKE '42501 O emissor por onde a nota fiscal saiu%',
  '135 9. o caixa não marca uma nota da Sefaz como do emissor');
SELECT teste.conferir(teste.recusa135($q$UPDATE public.nfce_emitidas SET status = 'autorizada', provedor = 'brasilnfe', tentativas = 1 WHERE id = 'c1350000-0000-0000-0000-0000000000a9'$q$) IS NULL,
  '135 9. a gravação do desfecho com o JWT de quem chamou e o mesmo provedor continua passando');
SELECT teste.conferir(teste.recusa135($q$UPDATE public.nfce_emitidas SET status = 'rejeitada' WHERE id = 'c1350000-0000-0000-0000-0000000000aa'$q$) IS NULL,
  '135 9. a linha da Sefaz continua gravada pelo app como antes');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1 FROM public.nfce_emitidas WHERE id = 'c1350000-0000-0000-0000-0000000000a9' AND provedor = 'brasilnfe' AND status = 'autorizada')
                      AND NOT EXISTS (SELECT 1 FROM public.nfce_emitidas WHERE id = 'c1350000-0000-0000-0000-0000000000ab'),
  '135 9. a linha segue com o mesmo id e o mesmo provedor');
SELECT teste.conferir((SELECT provedor IS NULL FROM public.nfce_emitidas WHERE id = 'c1350000-0000-0000-0000-0000000000aa'),
  '135 9. a nota da Sefaz continua da Sefaz');
SET LOCAL ROLE service_role;
SELECT teste.conferir(teste.recusa135($q$UPDATE public.nfce_emitidas SET provedor = 'brasilnfe' WHERE id = 'c1350000-0000-0000-0000-0000000000aa'$q$) IS NULL,
  '135 9. o servidor (service_role) não é barrado pelo gatilho');
RESET ROLE;

ROLLBACK;
