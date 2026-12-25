-- Cenários da 20270308 (rodada 250): o WhatsApp da loja e a função pública
-- delivery_contato_da_loja, que o cardápio online usa para o botão "Falar com
-- a loja no WhatsApp".
--
-- A vitrine roda como o visitante (papel anon), como o PostgREST faz. O painel
-- grava como a aba Entrega grava: upsert em config_delivery com o login do
-- estabelecimento (papel authenticated e o JWT de quem age). Tudo o que este
-- cenário grava fica dentro de BEGIN ... ROLLBACK: os cenários dividem o banco.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set C '''cccccccc-0138-0000-0000-000000000003'''

-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa_138(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;

-- Executa uma escrita como quem chama e devolve quantas linhas ela mexeu, ou o
-- SQLSTATE da recusa.
CREATE OR REPLACE FUNCTION teste.linhas_138(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  n integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n::text;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE;
END $$;

-- O número gravado de uma loja, lido como dono do banco (sem RLS).
CREATE OR REPLACE FUNCTION teste.numero_138(p_tenant uuid) RETURNS text LANGUAGE sql AS $$
  SELECT whatsapp_loja FROM public.config_delivery WHERE tenant_id = p_tenant;
$$;

-- As lojas A e B com o delivery configurado (plano avançado, na vitrine), e a
-- loja C138 com o número gravado mas no plano básico, sem o delivery: fora da
-- vitrine.
CREATE OR REPLACE FUNCTION teste.lojas_138(p_numero_a text, p_numero_b text) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.tenants (id, nome, slug, plano_codigo)
  VALUES ('cccccccc-0138-0000-0000-000000000003', 'Loja C138', 'loja-c138', 'basico')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.config_delivery (tenant_id, aberto, whatsapp_loja)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', true, p_numero_a),
         ('bbbbbbbb-0000-0000-0000-000000000002', true, p_numero_b),
         ('cccccccc-0138-0000-0000-000000000003', true, '21987654321')
  ON CONFLICT (tenant_id) DO UPDATE SET whatsapp_loja = excluded.whatsapp_loja;
$$;

GRANT EXECUTE ON FUNCTION teste.recusa_138(text), teste.linhas_138(text) TO anon, authenticated;

-- 0. O que a migration deixou no banco.
SELECT teste.conferir(
  (SELECT p.prosecdef AND p.proconfig @> ARRAY['search_path=public'] AND p.provolatile = 's'
     FROM pg_proc p WHERE p.oid = to_regprocedure('public.delivery_contato_da_loja(text)')),
  '0. a função pública existe, SECURITY DEFINER, com search_path fixo e só leitura');
SELECT teste.conferir(
  NOT has_function_privilege('public', 'public.delivery_contato_da_loja(text)', 'EXECUTE')
  AND has_function_privilege('anon', 'public.delivery_contato_da_loja(text)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.delivery_contato_da_loja(text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.delivery_tenant_por_slug(text)', 'EXECUTE'),
  '0. a função é fechada a PUBLIC, aberta a anon e authenticated, e o helper da vitrine continua fechado');

-- 1. O visitante lê o número da loja A pelo slug, e só o número.
BEGIN;
SELECT teste.lojas_138('11987654321', '5133334444');
SET LOCAL ROLE anon;
SELECT teste.conferir(public.delivery_contato_da_loja('loja-a') = '{"whatsapp": "11987654321"}'::jsonb,
  '1. o visitante lê o WhatsApp da loja A pelo slug, e a resposta tem só o número');
SELECT teste.conferir(public.delivery_contato_da_loja('  LOJA-A ') = '{"whatsapp": "11987654321"}'::jsonb,
  '1. o slug com espaço e maiúscula acha a mesma loja, como no cardápio');
SELECT teste.conferir(public.delivery_contato_da_loja('loja-b') = '{"whatsapp": "5133334444"}'::jsonb,
  '1. o slug da loja B dá o número da B, nunca o da A');
SELECT teste.conferir(teste.linhas_138($$SELECT whatsapp_loja FROM public.config_delivery$$) IN ('0', '42501'),
  '1. o visitante não lê a tabela da configuração: o número só sai pela função');
RESET ROLE;
ROLLBACK;

-- 2. Fora da vitrine, slug desconhecido e loja sem número respondem igual.
BEGIN;
SELECT teste.lojas_138(NULL, '5133334444');
DELETE FROM public.config_delivery WHERE tenant_id = :B;
SET LOCAL ROLE anon;
SELECT teste.conferir(public.delivery_contato_da_loja('loja-c138') = '{"whatsapp": null}'::jsonb,
  '2. a loja fora da vitrine (plano sem o delivery) não entrega o número, mesmo tendo um gravado');
SELECT teste.conferir(public.delivery_contato_da_loja('loja-que-nao-existe-138') = '{"whatsapp": null}'::jsonb,
  '2. slug desconhecido responde {"whatsapp": null}');
SELECT teste.conferir(public.delivery_contato_da_loja('loja-a') = '{"whatsapp": null}'::jsonb,
  '2. loja na vitrine sem número responde {"whatsapp": null}');
SELECT teste.conferir(public.delivery_contato_da_loja('loja-b') = '{"whatsapp": null}'::jsonb,
  '2. loja na vitrine sem a configuração do delivery responde {"whatsapp": null}');
SELECT teste.conferir(
  public.delivery_contato_da_loja('loja-c138')::text = public.delivery_contato_da_loja('loja-que-nao-existe-138')::text
  AND public.delivery_contato_da_loja('loja-a')::text = public.delivery_contato_da_loja('loja-que-nao-existe-138')::text
  AND public.delivery_contato_da_loja(NULL)::text = public.delivery_contato_da_loja('')::text
  AND public.delivery_contato_da_loja('')::text = public.delivery_contato_da_loja('loja-a')::text,
  '2. as respostas são idênticas, byte a byte: ninguém descobre por ela qual loja existe');
RESET ROLE;
ROLLBACK;

-- 3. O CHECK recusa número inválido, e diz o mesmo que a régua do checkout.
BEGIN;
SELECT teste.lojas_138(NULL, NULL);
SELECT teste.conferir(teste.recusa_138(format($$UPDATE public.config_delivery SET whatsapp_loja = %L WHERE tenant_id = %L$$, n, :A)) LIKE '23514 %',
         format('3. o CHECK recusa %L', n))
  FROM unnest(ARRAY['1198765', '(11) 98765-4321', '+5511987654321', '5511987654321', '', ' 11987654321',
                    '10987654321', '11887654321', '1112345678', '0198765432']) AS n;
SELECT teste.conferir(teste.recusa_138(format($$UPDATE public.config_delivery SET whatsapp_loja = %L WHERE tenant_id = %L$$, n, :A)) IS NULL,
         format('3. o CHECK aceita %L', n))
  FROM unnest(ARRAY['11987654321', '5133334444', '99912345678', '2023456789']) AS n;
SELECT teste.conferir(teste.recusa_138(format($$UPDATE public.config_delivery SET whatsapp_loja = NULL WHERE tenant_id = %L$$, :A)) IS NULL,
  '3. nulo é aceito: é a loja sem número, e o botão some');
-- A régua do CHECK contra telefone_br_valido, gravando de verdade.
SELECT teste.conferir(count(*) = 0, '3. para todo DDD, primeiro dígito e tamanho, o CHECK aceita exatamente o que o checkout aceita')
  FROM generate_series(0, 99) AS ddd, generate_series(0, 9) AS primeiro, unnest(ARRAY[9, 10, 11, 12]) AS tamanho,
       LATERAL (SELECT lpad(ddd::text, 2, '0') || primeiro::text || repeat('6', tamanho - 3) AS n) a
 WHERE (teste.recusa_138(format($$UPDATE public.config_delivery SET whatsapp_loja = %L WHERE tenant_id = %L$$, a.n, :A)) IS NULL)
       IS DISTINCT FROM public.telefone_br_valido(a.n);
ROLLBACK;

-- 4. Quem grava: o gerente e o administrador da própria loja, pelo caminho da
-- aba Entrega (upsert só com o campo que mudou). O caixa não grava.
BEGIN;
SELECT teste.lojas_138(NULL, '5133334444');
UPDATE public.config_delivery SET pedido_minimo = 20 WHERE tenant_id = :A;
SELECT teste.como_em_dia('gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas_138($$INSERT INTO public.config_delivery (tenant_id, whatsapp_loja, updated_at)
                                          VALUES ('aaaaaaaa-0000-0000-0000-000000000001', '11987654321', now())
                                          ON CONFLICT (tenant_id) DO UPDATE SET whatsapp_loja = excluded.whatsapp_loja, updated_at = excluded.updated_at$$) = '1',
  '4. o gerente da loja A grava o WhatsApp da A como a aba Entrega grava');
SELECT teste.conferir(teste.recusa_138($$INSERT INTO public.config_delivery (tenant_id, whatsapp_loja)
                                         VALUES ('aaaaaaaa-0000-0000-0000-000000000001', '(11) 98765-4321')
                                         ON CONFLICT (tenant_id) DO UPDATE SET whatsapp_loja = excluded.whatsapp_loja$$) LIKE '23514 %',
  '4. com a máscara, nem o gerente grava: o banco guarda só os dígitos');
RESET ROLE;
SELECT teste.conferir(teste.numero_138(:A) = '11987654321'
                      AND (SELECT pedido_minimo = 20 FROM public.config_delivery WHERE tenant_id = :A),
  '4. o número ficou gravado, e o resto da configuração ficou como estava');
SELECT teste.como_em_dia('admin', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas_138($$UPDATE public.config_delivery SET whatsapp_loja = NULL$$) = '1',
  '4. o administrador da A apaga o número da A, e só a linha da A é tocada');
RESET ROLE;
SELECT teste.conferir(teste.numero_138(:A) IS NULL AND teste.numero_138(:B) = '5133334444',
  '4. apagar o número da A não mexe no da B');
SELECT teste.como_em_dia('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas_138($$UPDATE public.config_delivery SET whatsapp_loja = '11911112222'$$) = '0',
  '4. o caixa da A não grava o WhatsApp da loja (a escrita da configuração é do gerente e do administrador)');
RESET ROLE;
SELECT teste.conferir(teste.numero_138(:A) IS NULL, '4. e o número da A continua o mesmo');
ROLLBACK;

-- 5. O funcionário de B não grava o número de A.
BEGIN;
SELECT teste.lojas_138('11987654321', '5133334444');
SELECT teste.como_em_dia('admin', :B); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas_138($$UPDATE public.config_delivery SET whatsapp_loja = '51999990138'
                                          WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$) = '0',
  '5. o administrador de B não acha a linha de A para mudar');
SELECT teste.conferir(teste.linhas_138($$INSERT INTO public.config_delivery (tenant_id, whatsapp_loja)
                                          VALUES ('aaaaaaaa-0000-0000-0000-000000000001', '51999990138')
                                          ON CONFLICT (tenant_id) DO UPDATE SET whatsapp_loja = excluded.whatsapp_loja$$) = '42501',
  '5. o upsert de B com o estabelecimento de A é recusado pela RLS');
SELECT teste.conferir((SELECT count(*) FROM public.config_delivery WHERE tenant_id = :A) = 0,
  '5. B nem enxerga a configuração de A');
RESET ROLE;
SELECT teste.conferir(teste.numero_138(:A) = '11987654321', '5. o número de A continua o de A');
ROLLBACK;

-- 6. O visitante não grava nada.
BEGIN;
SELECT teste.lojas_138('11987654321', '5133334444');
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.linhas_138($$UPDATE public.config_delivery SET whatsapp_loja = '51999990138'$$) IN ('0', '42501'),
  '6. o visitante não muda o WhatsApp de loja nenhuma');
SELECT teste.conferir(teste.linhas_138($$INSERT INTO public.config_delivery (tenant_id, whatsapp_loja)
                                          VALUES ('aaaaaaaa-0000-0000-0000-000000000001', '51999990138')
                                          ON CONFLICT (tenant_id) DO UPDATE SET whatsapp_loja = excluded.whatsapp_loja$$) = '42501',
  '6. o visitante não cria nem sobrescreve a configuração');
RESET ROLE;
SELECT teste.conferir(teste.numero_138(:A) = '11987654321' AND teste.numero_138(:B) = '5133334444',
  '6. os números das duas lojas continuam os mesmos');
ROLLBACK;

-- 7. A migration aplica duas vezes, e o número gravado continua lá.
BEGIN;
SELECT teste.lojas_138('11987654321', NULL);
\i :raiz/supabase/migrations/20270308_delivery_whatsapp_da_loja.sql
\i :raiz/supabase/migrations/20270308_delivery_whatsapp_da_loja.sql
SELECT teste.conferir(teste.numero_138(:A) = '11987654321',
  '7. aplicar a migration de novo não apaga o número gravado');
SELECT teste.conferir((SELECT count(*) FROM pg_constraint
                        WHERE conrelid = 'public.config_delivery'::regclass AND conname LIKE '%whatsapp_loja%') = 1,
  '7. o CHECK continua um só depois de reaplicar');
SET LOCAL ROLE anon;
SELECT teste.conferir(public.delivery_contato_da_loja('loja-a') = '{"whatsapp": "11987654321"}'::jsonb,
  '7. e a função responde igual depois de reaplicar');
RESET ROLE;
ROLLBACK;
