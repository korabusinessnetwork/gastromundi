-- Cenários da 20270127 (X-14): limite de pedidos por aparelho e por origem de
-- rede na vitrine do delivery. Os pedidos entram direto na tabela, cada um com
-- um telefone diferente (o freio por telefone fica de fora), e a origem vem de
-- request.headers, como o Supabase repassa numa chamada de verdade.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

CREATE OR REPLACE FUNCTION teste.pedido(p_tenant uuid, p_n int, p_dispositivo uuid DEFAULT NULL) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.delivery_pedidos (tenant_id, numero, cliente_nome, cliente_telefone, endereco, subtotal, total, forma_pagamento, dispositivo_id)
  VALUES (p_tenant, 'T' || p_n, 'Cliente', '5199' || lpad(p_n::text, 7, '0'), 'Rua 1', 10, 10, 'pix', p_dispositivo);
$$;
CREATE OR REPLACE FUNCTION teste.recusa(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN check_violation THEN
  RETURN SQLERRM;
END $$;

-- 1. O mesmo aparelho: 5 passam, o sexto é recusado com recado claro.
BEGIN;
SELECT teste.pedido(:A, n, 'dddddddd-0000-0000-0000-000000000001') FROM generate_series(1, 5) n;
SELECT teste.conferir(teste.recusa($$SELECT teste.pedido('aaaaaaaa-0000-0000-0000-000000000001', 6, 'dddddddd-0000-0000-0000-000000000001')$$)
  = 'Muitos pedidos feitos daqui em pouco tempo. Aguarde alguns minutos e tente de novo, ou fale com o estabelecimento.',
  '1. o sexto pedido do mesmo aparelho em 10 minutos é recusado, com recado claro');
SELECT teste.conferir(teste.recusa($$SELECT teste.pedido('aaaaaaaa-0000-0000-0000-000000000001', 7, 'dddddddd-0000-0000-0000-000000000002')$$) IS NULL,
  '1. outro aparelho continua pedindo');
ROLLBACK;

-- 2. A mesma origem: 10 passam, o 11º é recusado; outro estabelecimento não é afetado.
BEGIN;
SELECT set_config('request.headers', '{"x-forwarded-for": "203.0.113.7, 10.0.0.1"}', true);
SELECT teste.pedido(:B, n) FROM generate_series(1, 10) n;
SELECT teste.conferir(teste.recusa($$SELECT teste.pedido('bbbbbbbb-0000-0000-0000-000000000002', 11)$$) IS NOT NULL,
  '2. o 11º pedido da mesma origem em 10 minutos é recusado');
SELECT teste.conferir(teste.recusa($$SELECT teste.pedido('aaaaaaaa-0000-0000-0000-000000000001', 12)$$) IS NULL,
  '2. a mesma origem pedindo em outro estabelecimento conta à parte');
SELECT set_config('request.headers', '{"x-forwarded-for": "198.51.100.20"}', true);
SELECT teste.conferir(teste.recusa($$SELECT teste.pedido('bbbbbbbb-0000-0000-0000-000000000002', 13)$$) IS NULL,
  '2. outra origem continua pedindo');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.delivery_origens WHERE origem_hash LIKE '%203.0.113%' OR origem_hash LIKE '%198.51%')
  AND (SELECT count(DISTINCT origem_hash) FROM public.delivery_origens WHERE tenant_id = :B) = 2,
  '2. o banco guarda a impressão da origem, nunca o endereço');
ROLLBACK;

-- 3. O cabeçalho da Cloudflare manda, e endereço inválido ou ausente não limita.
BEGIN;
SELECT set_config('request.headers', '{"cf-connecting-ip": "2001:db8::1", "x-forwarded-for": "1.1.1.1"}', true);
SELECT teste.conferir(public.delivery_origem_da_requisicao() = '2001:db8::1', '3. cf-connecting-ip vem antes do x-forwarded-for');
SELECT set_config('request.headers', '{"x-forwarded-for": "não é endereço"}', true);
SELECT teste.conferir(public.delivery_origem_da_requisicao() IS NULL, '3. endereço inválido é ignorado');
SELECT set_config('request.headers', '', true);
SELECT teste.conferir(public.delivery_origem_da_requisicao() IS NULL, '3. sem cabeçalho, sem origem');
SELECT teste.pedido(:B, n) FROM generate_series(20, 31) n;
SELECT teste.conferir((SELECT count(*) FROM public.delivery_pedidos WHERE numero LIKE 'T2%' OR numero LIKE 'T3%') = 12,
  '3. sem origem, o freio de origem não age (o resto continua)');
ROLLBACK;

-- 4. A impressão some depois de uma hora.
BEGIN;
INSERT INTO public.delivery_origens (tenant_id, origem_hash, criado_em) VALUES (:B, 'velha', now() - interval '2 hours');
SELECT set_config('request.headers', '{"x-real-ip": "192.0.2.9"}', true);
SELECT teste.pedido(:B, 40);
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.delivery_origens WHERE origem_hash = 'velha'),
  '4. impressão com mais de uma hora é apagada no pedido seguinte');
ROLLBACK;

-- 5. Ninguém pela API lê as impressões nem chama a função de origem.
BEGIN;
SET LOCAL ROLE anon;
SELECT teste.conferir(NOT has_table_privilege('anon', 'public.delivery_origens', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.delivery_origens', 'SELECT')
  AND NOT has_function_privilege('anon', 'public.delivery_origem_da_requisicao()', 'EXECUTE'),
  '5. visitante e usuário logado não leem as impressões nem a origem');
ROLLBACK;
