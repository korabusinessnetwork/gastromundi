-- Cenários da 20270201 (C12 da varredura de 2026-12-17, rodada 198): o
-- estabelecimento com a mensalidade vencida além da carência, ou cancelado,
-- continua com o cardápio online no ar, mas não recebe pedido por ele.
--
-- As chamadas rodam como o visitante da vitrine (papel anon), como o PostgREST
-- faz. A assinatura é gravada como superusuário, que é o que o Console faz.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa_da_vitrine(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
GRANT EXECUTE ON FUNCTION teste.recusa_da_vitrine(text) TO anon, authenticated;

-- As duas lojas com o delivery aberto, retirada no local e um produto na vitrine.
CREATE OR REPLACE FUNCTION teste.vitrine_pronta() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.config_delivery (tenant_id, aberto, horario, permite_retirada, endereco_origem)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', true, '{}'::jsonb, true, 'Rua da Loja A, 1'),
         ('bbbbbbbb-0000-0000-0000-000000000002', true, '{}'::jsonb, true, 'Rua da Loja B, 2')
  ON CONFLICT (tenant_id) DO UPDATE SET aberto = true, horario = '{}'::jsonb,
    permite_retirada = true, endereco_origem = excluded.endereco_origem;
  INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 101, true),
         ('bbbbbbbb-0000-0000-0000-000000000002', 201, true);
$$;

-- A assinatura do estabelecimento, como o Console grava.
CREATE OR REPLACE FUNCTION teste.assinatura(p_tenant uuid, p_status text, p_vencimento date, p_isento_ate date DEFAULT NULL)
RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias, isento_ate)
  VALUES (p_tenant, p_status, p_vencimento, 3, p_isento_ate)
  ON CONFLICT (tenant_id) DO UPDATE SET status = excluded.status,
    data_vencimento = excluded.data_vencimento, carencia_dias = 3, isento_ate = excluded.isento_ate;
$$;

-- O pedido de retirada que a vitrine manda (sem endereço, sem taxa).
CREATE OR REPLACE FUNCTION teste.pedido_da_vitrine(p_produto bigint, p_telefone text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object(
    'cliente',   jsonb_build_object('nome', 'Ana', 'telefone', p_telefone),
    'entrega',   jsonb_build_object('tipo', 'retirada'),
    'pagamento', jsonb_build_object('forma', 'pix'),
    'itens',     jsonb_build_array(jsonb_build_object('produto_id', p_produto, 'qtd', 1))
  );
$$;
GRANT EXECUTE ON FUNCTION teste.pedido_da_vitrine(bigint, text) TO anon, authenticated;

-- O que os pedidos deste cenário deixaram gravados no estabelecimento: pedido,
-- comanda e cliente. Só os telefones daqui contam (o cenário 50 deixa um pedido
-- de delivery da loja A no banco).
CREATE OR REPLACE FUNCTION teste.rastro_do_pedido(p_tenant uuid) RETURNS integer LANGUAGE sql AS $$
  SELECT (SELECT count(*) FROM public.delivery_pedidos WHERE tenant_id = p_tenant AND cliente_telefone LIKE '5199999%')::int
       + (SELECT count(*) FROM public.pending WHERE tenant_id = p_tenant AND created_by = 'delivery' AND comanda LIKE 'Retirada %')::int
       + (SELECT count(*) FROM public.clientes WHERE tenant_id = p_tenant AND telefone LIKE '5199999%')::int;
$$;

\set RECADO_SEM_PEDIDOS '''GMV01 Este estabelecimento não está recebendo pedidos pelo cardápio online agora.'''

-- 1. Mensalidade em dia: o pedido entra, e o cardápio diz que recebe pedidos.
BEGIN;
SELECT teste.vitrine_pronta();
SELECT teste.assinatura(:A, 'ativo', current_date + 20);
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa_da_vitrine($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_da_vitrine(101, '51999990001'))$$) IS NULL,
  '1. com a mensalidade em dia, o pedido da vitrine é aceito');
SELECT teste.conferir((public.cardapio_publico('loja-a') ->> 'recebe_pedidos')::boolean IS TRUE
  AND (public.cardapio_publico('loja-a') ->> 'aberto')::boolean IS TRUE,
  '1. com a mensalidade em dia, o cardápio diz que recebe pedidos e que está aberto');
RESET ROLE;
SELECT teste.conferir(teste.rastro_do_pedido(:A) = 3,
  '1. o pedido aceito grava o pedido, a comanda e o cliente');
ROLLBACK;

-- 2. Vencida além da carência: o pedido é recusado com o recado neutro e o
--    código que a vitrine reconhece, e nada é gravado.
BEGIN;
SELECT teste.vitrine_pronta();
SELECT teste.assinatura(:A, 'ativo', current_date - 10);
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa_da_vitrine($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_da_vitrine(101, '51999990002'))$$)
  = :RECADO_SEM_PEDIDOS,
  '2. vencida além da carência, o pedido é recusado com o recado neutro e o código GMV01');
RESET ROLE;
SELECT teste.conferir(teste.rastro_do_pedido(:A) = 0,
  '2. o pedido recusado não deixa pedido, comanda nem cliente gravados');
ROLLBACK;

-- 3. O cardápio continua no ar, com o sinal de que não recebe pedidos.
BEGIN;
SELECT teste.vitrine_pronta();
SELECT teste.assinatura(:A, 'ativo', current_date - 10);
SET LOCAL ROLE anon;
SELECT teste.conferir(jsonb_array_length(public.cardapio_publico('loja-a') -> 'produtos') = 1,
  '3. vencida além da carência, o cardápio continua mostrando os produtos');
SELECT teste.conferir((public.cardapio_publico('loja-a') ->> 'recebe_pedidos')::boolean IS FALSE,
  '3. o cardápio devolve o sinal de que não está recebendo pedidos');
SELECT teste.conferir((public.cardapio_publico('loja-a') ->> 'aberto')::boolean IS TRUE,
  '3. o horário continua respondendo só pelo horário (a vitrine combina os dois)');
ROLLBACK;

-- 4. Cancelado também recusa, mesmo com o vencimento no futuro.
BEGIN;
SELECT teste.vitrine_pronta();
SELECT teste.assinatura(:A, 'cancelado', current_date + 20);
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa_da_vitrine($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_da_vitrine(101, '51999990004'))$$)
  = :RECADO_SEM_PEDIDOS,
  '4. estabelecimento cancelado não recebe pedido pela vitrine');
SELECT teste.conferir((public.cardapio_publico('loja-a') ->> 'recebe_pedidos')::boolean IS FALSE,
  '4. e o cardápio dele avisa que não recebe pedidos');
ROLLBACK;

-- 5. Dentro da carência e com isenção em dia, o pedido continua entrando.
BEGIN;
SELECT teste.vitrine_pronta();
SELECT teste.assinatura(:A, 'ativo', current_date - 1);
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa_da_vitrine($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_da_vitrine(101, '51999990005'))$$) IS NULL,
  '5. dentro da carência o pedido da vitrine continua entrando');
RESET ROLE;
SELECT teste.assinatura(:A, 'ativo', current_date - 30, current_date + 5);
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa_da_vitrine($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_da_vitrine(101, '51999990006'))$$) IS NULL,
  '5. com isenção em dia o pedido da vitrine continua entrando');
ROLLBACK;

-- 6. A trava é por estabelecimento: com A bloqueado, B continua recebendo.
BEGIN;
SELECT teste.vitrine_pronta();
SELECT teste.assinatura(:A, 'cancelado', current_date + 20);
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa_da_vitrine($$SELECT public.criar_pedido_delivery('loja-b', teste.pedido_da_vitrine(201, '51999990007'))$$) IS NULL
  AND (public.cardapio_publico('loja-b') ->> 'recebe_pedidos')::boolean IS TRUE,
  '6. com a loja A bloqueada, a loja B continua recebendo pedido');
ROLLBACK;

-- 7. O recado não fala de pagamento, e a recusa vem antes da do horário.
BEGIN;
SELECT teste.vitrine_pronta();
UPDATE public.config_delivery SET aberto = false WHERE tenant_id = :A;
SELECT teste.assinatura(:A, 'ativo', current_date - 10);
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa_da_vitrine($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_da_vitrine(101, '51999990008'))$$)
  = :RECADO_SEM_PEDIDOS,
  '7. bloqueado e fora do horário, o cliente lê o recado de que não recebe pedidos');
SELECT teste.conferir(teste.recusa_da_vitrine($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido_da_vitrine(101, '51999990009'))$$)
  !~* '(pag|assinatura|mensalidade|venc|bloque|plano)',
  '7. o recado não fala de pagamento, mensalidade, vencimento, bloqueio nem plano');
ROLLBACK;

-- 8. As funções seguem como eram: do dono, com search_path fixo, abertas à
--    vitrine, e a função da assinatura continua fechada para quem é de fora.
BEGIN;
SELECT teste.conferir((SELECT bool_and(p.prosecdef AND p.proconfig @> ARRAY['search_path=public'])
                         FROM pg_proc p WHERE p.oid IN ('public.criar_pedido_delivery(text, jsonb)'::regprocedure,
                                                         'public.cardapio_publico(text)'::regprocedure)),
  '8. criar_pedido_delivery e cardapio_publico continuam SECURITY DEFINER com search_path fixo');
SELECT teste.conferir(has_function_privilege('anon', 'public.criar_pedido_delivery(text, jsonb)', 'EXECUTE')
  AND has_function_privilege('anon', 'public.cardapio_publico(text)', 'EXECUTE'),
  '8. a vitrine continua chamando as duas funções sem login');
SELECT teste.conferir(NOT has_function_privilege('anon', 'public.assinatura_ativa(uuid)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.assinatura_ativa(uuid)', 'EXECUTE'),
  '8. ninguém de fora pergunta pela assinatura de um estabelecimento');
ROLLBACK;
