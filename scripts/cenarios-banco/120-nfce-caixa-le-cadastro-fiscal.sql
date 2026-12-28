-- Cenários da 20270520 (rodada 231, frente 2 do raio-x da nota fiscal de
-- 2026-12-20): o caixa lê o cadastro fiscal e o banco fiscal fechado.
--
-- OS DEFEITOS:
--   S-1  a emitir-nfce lê itens_fiscal com a sessão de quem fechou a venda, e
--        só gerente e admin liam: para o caixa todo produto voltava "sem
--        cadastro fiscal" e a nota não saía;
--   S-5  qualquer cargo do estabelecimento, inclusive o garçom, lia
--        nfce_emitidas (com o XML, que leva CPF e nome do consumidor) e
--        nfce_inutilizacoes;
--   S-7  o usuário logado podia reescrever proximo_numero da configuração
--        fiscal (número repetido ou pulado sem registro);
--   S-10 apagar os dados de um estabelecimento deixava o certificado, a senha
--        e o CSC no cofre (Vault);
--   S-12 o visitante sem login (anon) tinha todos os privilégios de tabela nas
--        quatro tabelas fiscais; só a RLS segurava.
--
-- O que se confere aqui:
--   1. o caixa lê o cadastro fiscal do próprio estabelecimento, não o do
--      outro, e não grava nele; gerente e admin continuam lendo; o garçom não
--      lê;
--   2. caixa, gerente e admin leem as notas emitidas, com o XML (a segunda via
--      usa), e as inutilizações; o garçom não lê nenhuma das duas, nem a
--      configuração fiscal; ninguém lê as do outro estabelecimento;
--   3. o visitante sem login não tem privilégio nenhum nas quatro tabelas,
--      mesmo partindo dos privilégios que o Supabase dá por padrão, e a
--      migration aplica de novo sem erro;
--   4. ninguém do app muda proximo_numero; o admin continua salvando o resto
--      da configuração (UPDATE e o upsert da tela), a reserva de número pela
--      função continua andando, e o servidor continua podendo corrigir;
--   5. apagar um estabelecimento apaga os três segredos dele no cofre (também
--      o que ficou sem ficha), conta na resposta, e não toca nos segredos de
--      outro estabelecimento; só a plataforma apaga.
-- A 20270520 aplicar duas vezes é conferido na seção 3, lida do arquivo.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set C '''c0f20000-0000-0000-0000-000000000120'''

-- Quantas linhas uma consulta devolve, com o papel e o JWT de quem chama.
-- A plataforma com cadastro ativo (20270314): o cargo no token só vale com a
-- linha em users, como em produção.
CREATE OR REPLACE FUNCTION teste.plataforma_nf2() RETURNS void LANGUAGE plpgsql AS $f$
DECLARE v_sub uuid := md5('cenario 120 plataforma nf2')::uuid;
BEGIN
  INSERT INTO auth.users (id, email) VALUES (v_sub, 'c120-plataforma-nf2@kora.test') ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.users (name, username, role, active, tenant_id, auth_id)
  VALUES ('Plataforma 120', 'c120_plataforma_nf2', 'plataforma', true, NULL, v_sub) ON CONFLICT (auth_id) DO NOTHING;
  PERFORM set_config('request.jwt.claims', json_build_object(
    'sub', v_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', 'plataforma')
  )::text, true);
END $f$;

CREATE OR REPLACE FUNCTION teste.linhas_nf2(p_sql text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  n integer;
BEGIN
  EXECUTE 'SELECT count(*) FROM (' || p_sql || ') AS q' INTO n;
  RETURN n;
END $$;

-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa_nf2(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;

-- Quantas linhas o comando mexeu.
CREATE OR REPLACE FUNCTION teste.mexeu_nf2(p_sql text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  n integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

-- Um privilégio de tabela qualquer que o visitante ainda tenha nas quatro.
CREATE OR REPLACE FUNCTION teste.anon_tem_algo_nf2() RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(t || ':' || p, ', ' ORDER BY t, p)
    FROM unnest(ARRAY['itens_fiscal', 'nfce_emitidas', 'nfce_inutilizacoes', 'tenant_fiscal_config']) AS t,
         unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) AS p
   WHERE has_table_privilege('anon', 'public.' || t, p);
$$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA teste TO anon, authenticated;

-- Dados fiscais dos dois estabelecimentos, gravados pelo dono do banco, como a
-- tela do admin e a função de emitir deixariam.
CREATE OR REPLACE FUNCTION teste.dados_fiscais_nf2() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.tenant_fiscal_config (tenant_id, cnpj, razao_social, proximo_numero)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', '11111111000111', 'Loja A nf2', 10),
         ('bbbbbbbb-0000-0000-0000-000000000002', '22222222000122', 'Loja B nf2', 20);
  INSERT INTO public.itens_fiscal (item_id, tenant_id, ncm, cfop)
  VALUES (101, 'aaaaaaaa-0000-0000-0000-000000000001', '21069090', '5102'),
         (201, 'bbbbbbbb-0000-0000-0000-000000000002', '21069090', '5102');
  INSERT INTO public.nfce_emitidas (tenant_id, venda_id, status, numero, serie, tp_amb, chave, xml, xml_tipo)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'venda-a-nf2', 'autorizada', 9, 1, 2, 'chave-a-nf2', '<dest><CPF>00000000191</CPF></dest>', 'proc'),
         ('bbbbbbbb-0000-0000-0000-000000000002', 'venda-b-nf2', 'autorizada', 19, 1, 2, 'chave-b-nf2', '<dest><CPF>00000000272</CPF></dest>', 'proc');
  INSERT INTO public.nfce_inutilizacoes (tenant_id, serie, nnf_ini, nnf_fin, ano, justificativa, status)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 1, 5, 6, 26, 'numeracao pulada no teste nf2', 'inutilizada'),
         ('bbbbbbbb-0000-0000-0000-000000000002', 1, 15, 16, 26, 'numeracao pulada no teste nf2', 'inutilizada');
$$;

-- 1. O cadastro fiscal dos produtos (S-1).
BEGIN;
SELECT teste.dados_fiscais_nf2();
SELECT teste.como('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas_nf2('SELECT 1 FROM public.itens_fiscal WHERE item_id = 101') = 1,
  '1. o caixa lê o cadastro fiscal do produto do próprio estabelecimento (a emitir-nfce acha o NCM)');
SELECT teste.conferir(teste.linhas_nf2('SELECT 1 FROM public.itens_fiscal') = 1,
  '1. e só o do próprio estabelecimento: o do outro não aparece');
SELECT teste.conferir(teste.mexeu_nf2($$UPDATE public.itens_fiscal SET ncm = '22030000' WHERE item_id = 101$$) = 0,
  '1. o caixa não muda o cadastro fiscal (a leitura não abriu a gravação)');
SELECT teste.conferir(teste.recusa_nf2($$INSERT INTO public.itens_fiscal (item_id, tenant_id, ncm, cfop)
                                         VALUES (102, 'aaaaaaaa-0000-0000-0000-000000000001', '22021000', '5102')$$) LIKE '42501%',
  '1. nem cria cadastro fiscal de produto');
SELECT teste.conferir(teste.mexeu_nf2($$DELETE FROM public.itens_fiscal WHERE item_id = 101$$) = 0,
  '1. nem apaga');
RESET ROLE;
SELECT teste.como('gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas_nf2('SELECT 1 FROM public.itens_fiscal') = 1,
  '1. o gerente continua lendo o cadastro fiscal do próprio estabelecimento');
RESET ROLE;
SELECT teste.como_em_dia('admin', :B); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas_nf2('SELECT 1 FROM public.itens_fiscal WHERE item_id = 201') = 1
                  AND teste.mexeu_nf2($$UPDATE public.itens_fiscal SET ncm = '21069090' WHERE item_id = 201$$) = 1,
  '1. o admin continua lendo e gravando o cadastro fiscal do próprio estabelecimento');
RESET ROLE;
SELECT teste.como('garcom', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas_nf2('SELECT 1 FROM public.itens_fiscal') = 0,
  '1. o garçom não lê o cadastro fiscal');
RESET ROLE;
ROLLBACK;

-- 2. Notas emitidas, inutilizações e configuração fiscal por cargo (S-5).
BEGIN;
SELECT teste.dados_fiscais_nf2();
SELECT teste.como('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas_nf2($$SELECT xml FROM public.nfce_emitidas WHERE xml LIKE '%<CPF>%'$$) = 1,
  '2. o caixa lê as notas do próprio estabelecimento, com o XML (a segunda via usa)');
SELECT teste.conferir(teste.linhas_nf2('SELECT 1 FROM public.nfce_inutilizacoes') = 1,
  '2. o caixa lê as inutilizações do próprio estabelecimento');
RESET ROLE;
SELECT teste.como('gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas_nf2('SELECT xml FROM public.nfce_emitidas') = 1
                  AND teste.linhas_nf2('SELECT 1 FROM public.nfce_inutilizacoes') = 1,
  '2. o gerente lê as notas, com o XML, e as inutilizações, só as do próprio estabelecimento');
RESET ROLE;
SELECT teste.como('admin', :B); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas_nf2($$SELECT xml FROM public.nfce_emitidas WHERE venda_id = 'venda-b-nf2'$$) = 1
                  AND teste.linhas_nf2('SELECT 1 FROM public.nfce_emitidas') = 1
                  AND teste.linhas_nf2('SELECT 1 FROM public.nfce_inutilizacoes') = 1,
  '2. o admin lê as notas, com o XML, e as inutilizações, só as do próprio estabelecimento');
RESET ROLE;
SELECT teste.como('garcom', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas_nf2('SELECT 1 FROM public.nfce_emitidas') = 0,
  '2. o garçom não lê as notas emitidas (nem o CPF do consumidor que vai no XML)');
SELECT teste.conferir(teste.linhas_nf2('SELECT 1 FROM public.nfce_inutilizacoes') = 0,
  '2. o garçom não lê as inutilizações');
SELECT teste.conferir(teste.linhas_nf2('SELECT 1 FROM public.tenant_fiscal_config') = 0,
  '2. o garçom não lê a configuração fiscal');
RESET ROLE;
SELECT teste.como('cozinha', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas_nf2('SELECT 1 FROM public.nfce_emitidas') = 0
                  AND teste.linhas_nf2('SELECT 1 FROM public.nfce_inutilizacoes') = 0
                  AND teste.linhas_nf2('SELECT 1 FROM public.itens_fiscal') = 0,
  '2. cargo fora de caixa, gerente e admin não lê nada fiscal');
RESET ROLE;
SELECT teste.como('caixa', NULL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas_nf2('SELECT 1 FROM public.nfce_emitidas') = 0
                  AND teste.linhas_nf2('SELECT 1 FROM public.itens_fiscal') = 0,
  '2. caixa sem estabelecimento no token não lê nota nem cadastro fiscal de ninguém');
RESET ROLE;
ROLLBACK;

-- 3. O visitante sem login (S-12). Aqui o banco montado não dá nada ao anon,
-- mas o Supabase dá todos os privilégios de tabela por padrão (conferido em
-- produção). Então parte do estado da produção, aplica a migration lida do
-- arquivo (a segunda vez neste banco) e confere que não sobra nada.
SELECT teste.conferir(teste.anon_tem_algo_nf2() IS NULL,
  '3. no banco montado, o visitante sem login não tem privilégio nenhum nas quatro tabelas fiscais');
BEGIN;
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa_nf2('SELECT 1 FROM public.nfce_emitidas') LIKE '42501%'
                  AND teste.recusa_nf2('SELECT 1 FROM public.itens_fiscal') LIKE '42501%'
                  AND teste.recusa_nf2('SELECT 1 FROM public.nfce_inutilizacoes') LIKE '42501%'
                  AND teste.recusa_nf2('SELECT 1 FROM public.tenant_fiscal_config') LIKE '42501%',
  '3. o visitante que tenta ler as quatro tabelas é recusado pela permissão, antes da RLS');
RESET ROLE;
ROLLBACK;
BEGIN;
GRANT ALL ON public.itens_fiscal, public.nfce_emitidas, public.nfce_inutilizacoes, public.tenant_fiscal_config TO anon;
GRANT UPDATE ON public.tenant_fiscal_config TO authenticated;
SELECT teste.conferir(teste.anon_tem_algo_nf2() LIKE '%nfce_emitidas:SELECT%'
                  AND has_column_privilege('authenticated', 'public.tenant_fiscal_config', 'proximo_numero', 'UPDATE'),
  '3. partindo do estado da produção (anon com tudo, authenticated com UPDATE na tabela inteira)');
SELECT teste.conferir(teste.recusa_nf2(pg_read_file(:'raiz' || '/supabase/migrations/20270520_nfce_caixa_le_cadastro_fiscal.sql')) IS NULL,
  '3. a migration aplica de novo sem erro (segunda vez neste banco)');
SELECT teste.conferir(teste.anon_tem_algo_nf2() IS NULL,
  '3. e o visitante sem login fica sem privilégio nenhum nas quatro tabelas');
SELECT teste.conferir(NOT has_column_privilege('authenticated', 'public.tenant_fiscal_config', 'proximo_numero', 'UPDATE'),
  '3. e o usuário logado fica sem UPDATE em proximo_numero');
SELECT teste.conferir(teste.recusa_nf2(pg_read_file(:'raiz' || '/supabase/migrations/20270520_nfce_caixa_le_cadastro_fiscal.sql')) IS NULL
                  AND teste.anon_tem_algo_nf2() IS NULL,
  '3. e aplica uma terceira vez, com o mesmo resultado');
ROLLBACK;

-- 4. O contador da numeração (S-7).
SELECT teste.conferir(NOT has_column_privilege('authenticated', 'public.tenant_fiscal_config', 'proximo_numero', 'UPDATE'),
  '4. o usuário logado não tem UPDATE em proximo_numero');
SELECT teste.conferir((SELECT bool_and(has_column_privilege('authenticated', 'public.tenant_fiscal_config', a.attname, 'UPDATE'))
                         FROM pg_attribute a
                        WHERE a.attrelid = 'public.tenant_fiscal_config'::regclass AND a.attnum > 0
                          AND NOT a.attisdropped AND a.attname <> 'proximo_numero'),
  '4. e continua com UPDATE em todas as outras colunas da configuração fiscal');
SELECT teste.conferir(has_column_privilege('service_role', 'public.tenant_fiscal_config', 'proximo_numero', 'UPDATE'),
  '4. o servidor continua podendo corrigir o contador');
SELECT teste.conferir(NOT has_table_privilege('authenticated', 'public.tenant_fiscal_config', 'DELETE'),
  '4. o usuário logado não apaga a configuração fiscal (apagar e criar de novo voltaria o contador)');
SELECT teste.conferir(NOT has_column_privilege('authenticated', 'public.tenant_fiscal_config', 'proximo_numero', 'INSERT'),
  '4. nem cria a configuração já com o contador escolhido');
BEGIN;
SELECT teste.dados_fiscais_nf2();
SELECT teste.como_em_dia('admin', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_nf2('UPDATE public.tenant_fiscal_config SET proximo_numero = 1') LIKE '42501%',
  '4. o admin não volta o contador para trás pela API (número repetido)');
SELECT teste.conferir(teste.recusa_nf2('UPDATE public.tenant_fiscal_config SET proximo_numero = 500') LIKE '42501%',
  '4. nem pula o contador para a frente (número sem nota e sem registro)');
SELECT teste.conferir(teste.mexeu_nf2($$UPDATE public.tenant_fiscal_config SET razao_social = 'Loja A nova nf2', ativo = true$$) = 1,
  '4. o admin continua mudando o resto da configuração fiscal');
SELECT teste.conferir(teste.recusa_nf2($$INSERT INTO public.tenant_fiscal_config (tenant_id, razao_social, csc_id, updated_at)
                                         VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'Loja A tela nf2', '1', now())
                                         ON CONFLICT (tenant_id) DO UPDATE
                                           SET razao_social = EXCLUDED.razao_social, csc_id = EXCLUDED.csc_id,
                                               updated_at = EXCLUDED.updated_at$$) IS NULL,
  '4. e o salvar da tela (upsert sem proximo_numero) continua passando');
SELECT teste.conferir(teste.recusa_nf2('DELETE FROM public.tenant_fiscal_config') LIKE '42501%',
  '4. o admin não apaga a própria configuração para recriar o contador');
SELECT teste.conferir(teste.recusa_nf2($$INSERT INTO public.tenant_fiscal_config (tenant_id, razao_social, proximo_numero)
                                         VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'Loja A nf2', 1)
                                         ON CONFLICT (tenant_id) DO UPDATE SET razao_social = EXCLUDED.razao_social$$) LIKE '42501%',
  '4. nem manda o contador junto no salvar');
RESET ROLE;
SELECT teste.como_em_dia('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(public.proximo_numero_nfce(:A) = 10 AND public.proximo_numero_nfce(:A) = 11,
  '4. a reserva de número pela função continua andando para o caixa');
SELECT teste.conferir(teste.recusa_nf2('UPDATE public.tenant_fiscal_config SET proximo_numero = 1') LIKE '42501%',
  '4. e o caixa também não reescreve o contador');
RESET ROLE;
SELECT teste.conferir((SELECT proximo_numero FROM public.tenant_fiscal_config WHERE tenant_id = :A) = 12
                  AND (SELECT razao_social FROM public.tenant_fiscal_config WHERE tenant_id = :A) = 'Loja A tela nf2',
  '4. o contador ficou onde a função deixou, e o resto foi salvo');
ROLLBACK;

-- 5. Apagar um estabelecimento apaga os segredos dele no cofre (S-10).
CREATE OR REPLACE FUNCTION teste.loja_c_nf2() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.tenants (id, nome, slug, plano_codigo)
  VALUES ('c0f20000-0000-0000-0000-000000000120', 'Loja C nf2', 'loja-c-nf2', 'avancado');
  INSERT INTO public.tenant_fiscal_config (tenant_id, cnpj, razao_social)
  VALUES ('c0f20000-0000-0000-0000-000000000120', '33333333000133', 'Loja C nf2');
  SELECT public.fiscal_gravar_certificado('c0f20000-0000-0000-0000-000000000120', 'arquivo-c-nf2', 'senha-c-nf2',
    'Titular C nf2', '33333333000133', now() - interval '1 day', now() + interval '1 year', NULL);
  SELECT public.fiscal_gravar_csc('c0f20000-0000-0000-0000-000000000120', 'csc-c-nf2', NULL);
  SELECT public.fiscal_gravar_certificado('aaaaaaaa-0000-0000-0000-000000000001', 'arquivo-a-nf2', 'senha-a-nf2',
    'Titular A nf2', '11111111000111', now() - interval '1 day', now() + interval '1 year', NULL);
  SELECT public.fiscal_gravar_csc('aaaaaaaa-0000-0000-0000-000000000001', 'csc-a-nf2', NULL);
$$;

BEGIN;
SELECT teste.loja_c_nf2();
SELECT teste.conferir((SELECT count(*) FROM vault.secrets WHERE name LIKE '%' || :C) = 3
                  AND (SELECT count(*) FROM vault.secrets WHERE name LIKE '%' || :A) = 3,
  '5. as lojas A e C têm certificado, senha e CSC no cofre');
SELECT teste.como('admin', :C); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_nf2($$SELECT public.apagar_dados_estabelecimento('c0f20000-0000-0000-0000-000000000120', 'loja-c-nf2')$$) LIKE '42501%',
  '5. o admin do estabelecimento não apaga os dados (só a plataforma)');
RESET ROLE;
SELECT teste.plataforma_nf2(); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE resposta_nf2 ON COMMIT DROP AS
  SELECT public.apagar_dados_estabelecimento('c0f20000-0000-0000-0000-000000000120', 'loja-c-nf2') AS r;
RESET ROLE;
SELECT teste.conferir((SELECT count(*) FROM vault.secrets WHERE name LIKE '%' || :C) = 0,
  '5. apagar a loja C apaga o certificado, a senha e o CSC dela no cofre');
SELECT teste.conferir((SELECT count(*) FROM vault.secrets WHERE name LIKE '%' || :A) = 3
                  AND EXISTS (SELECT 1 FROM public.tenant_certificado_fiscal WHERE tenant_id = :A),
  '5. e não toca no certificado, na senha nem no CSC da loja A');
SELECT teste.conferir((SELECT (r -> 'linhas' ->> 'vault.secrets')::int FROM resposta_nf2) = 3
                  AND (SELECT (r ->> 'ok')::boolean FROM resposta_nf2),
  '5. a resposta conta os três segredos apagados');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = :C)
                  AND NOT EXISTS (SELECT 1 FROM public.tenant_certificado_fiscal WHERE tenant_id = :C)
                  AND NOT EXISTS (SELECT 1 FROM public.tenant_fiscal_config WHERE tenant_id = :C),
  '5. e o resto continua sendo apagado como antes (ficha do certificado, configuração e cadastro)');
ROLLBACK;

BEGIN;
SELECT teste.loja_c_nf2();
-- Um segredo que ficou sem ficha (a ficha saiu e o cofre não), pelo nome que a
-- gravação dá a ele.
DELETE FROM public.tenant_certificado_fiscal WHERE tenant_id = :C;
SELECT teste.plataforma_nf2(); SET LOCAL ROLE authenticated;
SELECT teste.conferir((public.apagar_dados_estabelecimento('c0f20000-0000-0000-0000-000000000120', 'loja-c-nf2') -> 'linhas' ->> 'vault.secrets')::int = 3,
  '5. os segredos que ficaram sem ficha também saem, pelo nome que levam o id do estabelecimento');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) FROM vault.secrets WHERE name LIKE '%' || :C) = 0
                  AND (SELECT count(*) FROM vault.secrets WHERE name LIKE '%' || :A) = 3,
  '5. e os da loja A continuam lá');
ROLLBACK;

BEGIN;
INSERT INTO public.tenants (id, nome, slug, plano_codigo)
VALUES ('c0f20000-0000-0000-0000-000000000120', 'Loja C nf2', 'loja-c-nf2', 'avancado');
SELECT teste.plataforma_nf2(); SET LOCAL ROLE authenticated;
SELECT teste.conferir((public.apagar_dados_estabelecimento('c0f20000-0000-0000-0000-000000000120', 'loja-c-nf2') -> 'linhas' ->> 'vault.secrets')::int = 0,
  '5. estabelecimento sem certificado é apagado normalmente, com zero segredos');
RESET ROLE;
ROLLBACK;
