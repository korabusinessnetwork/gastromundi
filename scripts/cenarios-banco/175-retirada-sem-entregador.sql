-- Cenários da 20270430 (rodada 298, reteste do QA de 24/12/2026): pedido de
-- retirada não tem entregador. Nasceu como 20270414; na integração com a main
-- passou para depois da 20270420 (agendar pedido), que redefine a mesma função.
--
-- O DEFEITO: o cartão da retirada oferecia escolher entregador, e o banco
-- gravava entregador_id e valor_entregador num pedido que o cliente busca no
-- balcão. O Pagamento dos entregadores passava a contar a retirada.
--
-- O que se confere aqui:
--   1. o defeito, com o gatilho da 20270420: o caixa grava entregador e corrida
--      na retirada;
--   2. com a 20270430, caixa, gerente e administrador são recusados ao pôr
--      entregador ou só a corrida na retirada, e nada fica gravado; a recusa
--      do agendado, que veio da 20270420, continua;
--   3. a entrega continua como era: escolher, trocar, ajustar o valor, tirar e
--      pagar a corrida;
--   4. a retirada antiga que já tem entregador: andar de etapa, chegar a
--      entregue e marcar como paga passam; trocar o entregador ou o valor é
--      recusado; tirar passa;
--   5. o servidor (fora do app) segue passando direto, e o gatilho do painel
--      continua barrando o que barrava;
--   6. a migration não pede delivery_pedidos: aplica com uma gravação do painel
--      aberta na tabela, sem esperar, e não segura trava nenhuma nela. O banco já
--      vem montado com a 20270430, e o bloco 6 a aplica de novo por cima, sem
--      erro;
--   7. antes da 20270420 a migration não aplica: aplicada antes, a 20270420 viria
--      depois e trocaria o corpo pelo dela, sem a recusa da retirada.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''

-- Executa como quem chama: quantas linhas mudou, ou "SQLSTATE mensagem".
CREATE OR REPLACE FUNCTION teste.tenta175(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  n integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n::text;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- O pedido do cenário: entregador e corrida, para conferir o que ficou gravado.
CREATE OR REPLACE FUNCTION teste.corrida175(p_numero text) RETURNS text LANGUAGE sql AS $$
  SELECT coalesce(entregador_id::text, '-') || ' ' || coalesce(valor_entregador::text, '-') || ' ' || status
    FROM public.delivery_pedidos WHERE numero = p_numero;
$$;
GRANT EXECUTE ON FUNCTION teste.tenta175(text), teste.corrida175(text) TO anon, authenticated;

-- A frase da recusa, como o app lê.
\set RECUSA '''23514 Pedido de retirada não tem entregador: o cliente busca no balcão.'''

-- Os pedidos e os entregadores do cenário, gravados como o servidor grava:
-- uma entrega, uma retirada nova e uma retirada antiga, de antes desta
-- migration, que já tem entregador e corrida.
INSERT INTO public.delivery_entregadores (id, tenant_id, nome, valor_por_entrega) VALUES
  ('e1750000-0000-0000-0000-000000000001', :A, 'Carlos 175', 6),
  ('e1750000-0000-0000-0000-000000000002', :A, 'Duda 175', 7)
ON CONFLICT (id) DO NOTHING;
DELETE FROM public.delivery_pedidos WHERE numero IN ('E175', 'R175', 'V175', 'A175');
INSERT INTO public.delivery_pedidos (id, tenant_id, numero, cliente_nome, endereco, subtotal, taxa_entrega, total, forma_pagamento, status, tipo_entrega, entregador_id, valor_entregador)
VALUES
  ('d1750000-0000-0000-0000-000000000001', :A, 'E175', 'Cliente 175', 'Rua 175', 30, 5, 35, 'pix', 'recebido', 'entrega', NULL, NULL),
  ('d1750000-0000-0000-0000-000000000002', :A, 'R175', 'Cliente 175', 'Retirada no local', 37, 0, 37, 'pix', 'recebido', 'retirada', NULL, NULL),
  ('d1750000-0000-0000-0000-000000000003', :A, 'V175', 'Cliente 175', 'Retirada no local', 37, 0, 37, 'pix', 'em_preparo', 'retirada',
   'e1750000-0000-0000-0000-000000000001', 6);
-- E um agendado, para conferir que a recusa da 20270420 continua.
INSERT INTO public.delivery_pedidos (id, tenant_id, numero, cliente_nome, endereco, subtotal, taxa_entrega, total, forma_pagamento, status, tipo_entrega,
                                     agendado_para, comecar_em, comanda_agendada)
VALUES ('d1750000-0000-0000-0000-000000000004', :A, 'A175', 'Cliente 175', 'Rua 175', 30, 5, 35, 'pix', 'agendado', 'entrega',
        now() + interval '2 hours', now() + interval '90 minutes', '{}'::jsonb);

-- 1. O defeito, com o gatilho de antes desta migration (o da 20270420).
BEGIN;
CREATE OR REPLACE FUNCTION public.delivery_pedido_so_operacao()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF OLD.status = 'agendado' AND NEW.status = 'em_preparo' THEN
    RAISE EXCEPTION 'Este pedido é agendado. Toque em Começar o preparo para mandar para a cozinha.'
      USING ERRCODE = 'check_violation';
  END IF;
  IF (to_jsonb(NEW) - ARRAY['status', 'entregador_id', 'valor_entregador', 'entregador_pago_em', 'updated_at'])
     IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status', 'entregador_id', 'valor_entregador', 'entregador_pago_em', 'updated_at']) THEN
    RAISE EXCEPTION 'No pedido do delivery, o painel só muda a etapa e o entregador. Valores, pagamento e dados do cliente ficam como o cliente pediu.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;
SELECT teste.como('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta175($q$UPDATE public.delivery_pedidos SET entregador_id = 'e1750000-0000-0000-0000-000000000001',
                                         valor_entregador = 6, updated_at = now() WHERE numero = 'R175'$q$) = '1',
  '175.1 sem a migration, o caixa põe entregador e corrida na retirada');
RESET ROLE;
SELECT teste.conferir(teste.corrida175('R175') = 'e1750000-0000-0000-0000-000000000001 6.00 recebido',
  '175.1 e o banco grava a corrida de R$ 6,00 num pedido que o cliente busca no balcão');
ROLLBACK;

-- 2. Com a migration, ninguém do app põe entregador nem corrida na retirada.
BEGIN;
SELECT teste.conferir(teste.corrida175('R175') = '- - recebido', '175.2 a retirada começa sem entregador');
SELECT teste.como('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta175($q$UPDATE public.delivery_pedidos SET entregador_id = 'e1750000-0000-0000-0000-000000000001',
                                         valor_entregador = 6, updated_at = now() WHERE numero = 'R175'$q$) = :RECUSA,
  '175.2 o caixa é recusado ao pôr entregador e corrida na retirada, com a frase da recusa');
SELECT teste.conferir(teste.tenta175($q$UPDATE public.delivery_pedidos SET entregador_id = 'e1750000-0000-0000-0000-000000000001',
                                         updated_at = now() WHERE numero = 'R175'$q$) = :RECUSA,
  '175.2 e também só com o entregador');
SELECT teste.conferir(teste.tenta175($q$UPDATE public.delivery_pedidos SET valor_entregador = 6, updated_at = now() WHERE numero = 'R175'$q$) = :RECUSA,
  '175.2 e também só com a corrida');
RESET ROLE;
SELECT teste.como('gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta175($q$UPDATE public.delivery_pedidos SET entregador_id = 'e1750000-0000-0000-0000-000000000002',
                                         valor_entregador = 7, updated_at = now() WHERE numero = 'R175'$q$) = :RECUSA,
  '175.2 o gerente também é recusado: é regra do dado, não do cargo');
RESET ROLE;
SELECT teste.como('admin', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta175($q$UPDATE public.delivery_pedidos SET entregador_id = 'e1750000-0000-0000-0000-000000000002',
                                         valor_entregador = 7, updated_at = now() WHERE numero = 'R175'$q$) = :RECUSA,
  '175.2 e o administrador também');
-- A retirada anda normalmente, sem entregador.
SELECT teste.conferir(teste.tenta175($q$UPDATE public.delivery_pedidos SET status = 'em_preparo', updated_at = now() WHERE numero = 'R175'$q$) = '1'
                      AND teste.tenta175($q$UPDATE public.delivery_pedidos SET status = 'saiu_entrega', updated_at = now() WHERE numero = 'R175'$q$) = '1',
  '175.2 a retirada anda de etapa sem entregador, como o painel faz');
-- A recusa do agendado (20270420) continua: começar é só pela função.
SELECT teste.conferir(teste.tenta175($q$UPDATE public.delivery_pedidos SET status = 'em_preparo', updated_at = now() WHERE numero = 'A175'$q$)
                        = '23514 Este pedido é agendado. Toque em Começar o preparo para mandar para a cozinha.',
  '175.2 e o agendado continua sem ir para a cozinha pela tabela, como na 20270420');
-- Tirar o entregador que não existe, como o "Sem entregador" do cartão manda.
SELECT teste.conferir(teste.tenta175($q$UPDATE public.delivery_pedidos SET entregador_id = NULL, valor_entregador = NULL, updated_at = now() WHERE numero = 'R175'$q$) = '1',
  '175.2 e gravar a retirada sem entregador continua passando');
RESET ROLE;
SELECT teste.conferir(teste.corrida175('R175') = '- - saiu_entrega', '175.2 e nada da corrida ficou gravado');
ROLLBACK;

-- 3. A entrega continua como era.
BEGIN;
SELECT teste.como('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta175($q$UPDATE public.delivery_pedidos SET entregador_id = 'e1750000-0000-0000-0000-000000000001',
                                         valor_entregador = 6, updated_at = now() WHERE numero = 'E175'$q$) = '1'
                      AND teste.tenta175($q$UPDATE public.delivery_pedidos SET entregador_id = 'e1750000-0000-0000-0000-000000000002',
                                         valor_entregador = 7, updated_at = now() WHERE numero = 'E175'$q$) = '1'
                      AND teste.tenta175($q$UPDATE public.delivery_pedidos SET valor_entregador = 9, updated_at = now() WHERE numero = 'E175'$q$) = '1',
  '175.3 na entrega, o caixa escolhe, troca o entregador e ajusta a corrida');
SELECT teste.conferir(teste.corrida175('E175') = 'e1750000-0000-0000-0000-000000000002 9.00 recebido', '175.3 e a corrida fica gravada');
SELECT teste.conferir(teste.tenta175($q$UPDATE public.delivery_pedidos SET entregador_id = NULL, valor_entregador = NULL, updated_at = now() WHERE numero = 'E175'$q$) = '1'
                      AND teste.tenta175($q$UPDATE public.delivery_pedidos SET entregador_id = 'e1750000-0000-0000-0000-000000000001',
                                         valor_entregador = 6, updated_at = now() WHERE numero = 'E175'$q$) = '1'
                      AND teste.tenta175($q$UPDATE public.delivery_pedidos SET entregador_pago_em = now(), updated_at = now() WHERE numero = 'E175'$q$) = '1',
  '175.3 tira, escolhe de novo e marca a corrida como paga');
SELECT teste.conferir(teste.tenta175($q$UPDATE public.delivery_pedidos SET total = 1 WHERE numero = 'E175'$q$)
                        LIKE '42501 No pedido do delivery, o painel só muda a etapa e o entregador.%',
  '175.3 e o painel continua sem reescrever o valor do pedido');
RESET ROLE;
ROLLBACK;

-- 4. A retirada antiga que já tem entregador gravado.
BEGIN;
SELECT teste.como('caixa', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta175($q$UPDATE public.delivery_pedidos SET status = 'saiu_entrega', updated_at = now() WHERE numero = 'V175'$q$) = '1',
  '175.4 a retirada antiga com entregador anda de etapa: a migration não a prende');
SELECT teste.conferir(teste.tenta175($q$UPDATE public.delivery_pedidos SET entregador_id = 'e1750000-0000-0000-0000-000000000002', updated_at = now() WHERE numero = 'V175'$q$) = :RECUSA
                      AND teste.tenta175($q$UPDATE public.delivery_pedidos SET valor_entregador = 8, updated_at = now() WHERE numero = 'V175'$q$) = :RECUSA
                      AND teste.tenta175($q$UPDATE public.delivery_pedidos SET entregador_id = NULL, updated_at = now() WHERE numero = 'V175'$q$) = :RECUSA,
  '175.4 trocar o entregador, o valor ou só um dos dois é recusado');
RESET ROLE;
SELECT teste.conferir(teste.corrida175('V175') = 'e1750000-0000-0000-0000-000000000001 6.00 saiu_entrega', '175.4 e ela continua como estava');
SELECT teste.como('gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta175($q$UPDATE public.delivery_pedidos SET entregador_pago_em = now(), updated_at = now() WHERE numero = 'V175'$q$) = '1',
  '175.4 marcar a corrida antiga como paga não mexe nas duas colunas e passa (o app de antes desta rodada pagava junto)');
SELECT teste.conferir(teste.tenta175($q$UPDATE public.delivery_pedidos SET entregador_id = NULL, valor_entregador = NULL, updated_at = now() WHERE numero = 'V175'$q$) = '1',
  '175.4 e tirar o entregador dela passa');
RESET ROLE;
SELECT teste.conferir(teste.corrida175('V175') = '- - saiu_entrega', '175.4 a retirada fica sem entregador nem corrida');
ROLLBACK;

-- 5. Fora do app, nada muda.
BEGIN;
SELECT teste.conferir(teste.tenta175($q$UPDATE public.delivery_pedidos SET entregador_id = 'e1750000-0000-0000-0000-000000000001',
                                         valor_entregador = 6 WHERE numero = 'R175'$q$) = '1',
  '175.5 o servidor (fora do app) passa direto pelo gatilho do painel, como antes');
SELECT teste.conferir((SELECT prosecdef IS FALSE AND proconfig = ARRAY['search_path=public']
                         FROM pg_proc WHERE oid = 'public.delivery_pedido_so_operacao()'::regprocedure)
                      AND (SELECT count(*) = 1 FROM pg_trigger
                            WHERE tgrelid = 'public.delivery_pedidos'::regclass AND tgname = 'delivery_pedidos_so_operacao'
                              AND tgfoid = 'public.delivery_pedido_so_operacao()'::regprocedure AND tgenabled = 'O')
                      AND NOT has_function_privilege('authenticated', 'public.delivery_pedido_so_operacao()', 'EXECUTE'),
  '175.5 a função segue sem SECURITY DEFINER, fechada ao app, e o gatilho é o mesmo de antes');
ROLLBACK;

-- 6. A migration não pede delivery_pedidos. Uma gravação do painel fica aberta
-- na tabela, numa conexão própria (dblink), como uma requisição do PostgREST no
-- meio; a migration é aplicada de novo e tem de terminar sem esperar, e sem
-- segurar trava nenhuma na tabela.
CREATE EXTENSION IF NOT EXISTS dblink WITH SCHEMA teste;
SELECT teste.dblink_connect('a175', format('host=%s port=%s dbname=%s user=%s',
  split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port'), current_database(), current_user));
SELECT teste.dblink_exec('a175', format($q$BEGIN; SELECT teste.como('caixa', %L); SET LOCAL ROLE authenticated;
  UPDATE public.delivery_pedidos SET status = 'em_preparo', updated_at = now() WHERE numero = 'E175'$q$, :A));
SELECT teste.conferir((SELECT count(*) > 0 FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid
                        WHERE l.relation = 'public.delivery_pedidos'::regclass AND l.granted AND a.pid <> pg_backend_pid()),
  '175.6 há uma gravação do painel aberta em delivery_pedidos');
-- A gravação aberta só termina depois: se a migration precisasse da tabela, a
-- espera de 2 s venceria e o cenário pararia com erro.
BEGIN;
SET LOCAL lock_timeout = '2s';
\i :raiz/supabase/migrations/20270430_retirada_sem_entregador.sql
SELECT teste.conferir(true, '175.6 a migration aplica de novo, por cima do banco já montado com ela, com a gravação aberta e sem esperar por ela');
SELECT teste.conferir((SELECT count(*) = 0 FROM pg_locks
                        WHERE pid = pg_backend_pid() AND relation IN ('public.delivery_pedidos'::regclass, 'public.delivery_pedido_itens'::regclass)),
  '175.6 e não segura trava em delivery_pedidos nem nos itens: o site e o caixa não ficam na fila atrás dela');
ROLLBACK;
SELECT teste.dblink_exec('a175', 'COMMIT');
SELECT teste.dblink_disconnect('a175');
SELECT teste.conferir(teste.corrida175('E175') = '- - em_preparo', '175.6 e a gravação do painel termina normalmente');

-- 7. Antes da 20270420, a migration não aplica e não muda nada. O corpo de antes
-- é o da 20270207, sem a recusa do agendado; a migration é lida do arquivo e
-- aplicada inteira, numa transação desfeita.
BEGIN;
CREATE OR REPLACE FUNCTION public.delivery_pedido_so_operacao()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF (to_jsonb(NEW) - ARRAY['status', 'entregador_id', 'valor_entregador', 'entregador_pago_em', 'updated_at'])
     IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status', 'entregador_id', 'valor_entregador', 'entregador_pago_em', 'updated_at']) THEN
    RAISE EXCEPTION 'No pedido do delivery, o painel só muda a etapa e o entregador. Valores, pagamento e dados do cliente ficam como o cliente pediu.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;
SELECT teste.conferir(teste.tenta175(pg_read_file(:'raiz' || '/supabase/migrations/20270430_retirada_sem_entregador.sql'))
                        = 'P0001 Retirada sem entregador: aplique antes a 20270420_agendar_pedido_do_delivery.',
  '175.7 antes da 20270420, a migration para no começo, com a frase que diz o que aplicar antes');
SELECT teste.conferir((SELECT position('retirada' in prosrc) = 0 FROM pg_proc WHERE oid = 'public.delivery_pedido_so_operacao()'::regprocedure),
  '175.7 e o corpo da função fica como estava');
ROLLBACK;
SELECT teste.conferir((SELECT position($t$OLD.status = 'agendado' AND NEW.status = 'em_preparo'$t$ in prosrc) > 0
                              AND position('Pedido de retirada não tem entregador' in prosrc) > 0
                         FROM pg_proc WHERE oid = 'public.delivery_pedido_so_operacao()'::regprocedure),
  '175.7 no banco montado, a função tem a recusa do agendado e a da retirada');

-- Limpeza: os cenários rodam todos no mesmo banco.
DELETE FROM public.delivery_pedidos WHERE numero IN ('E175', 'R175', 'V175', 'A175');
DELETE FROM public.delivery_entregadores WHERE id IN ('e1750000-0000-0000-0000-000000000001', 'e1750000-0000-0000-0000-000000000002');
