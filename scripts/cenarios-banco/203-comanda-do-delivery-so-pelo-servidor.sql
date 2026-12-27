-- Cenários da 20270513 (rodada 335, TD092): a comanda do delivery só pelo
-- servidor, e o login delivery reservado.
--
-- O DEFEITO: o app só trata uma comanda como do delivery com as três marcas
-- juntas (created_by = 'delivery', nenhum garçom e o id começando por dlv_), e
-- só a função do servidor grava assim. Mas o banco não conferia nenhuma das três
-- em pending: pela API, qualquer login do estabelecimento gravava uma comanda
-- nova com as três (a cozinha prepara, e ela some do salão e do Fechar Caixa) ou
-- punha garçom num espelho (ele aparece no salão para cobrar). E o login delivery
-- era livre: um funcionário nascia com ele, ou trocava para ele pela API.
--
-- O que se confere aqui:
--   1. o defeito, sem os gatilhos desta migration;
--   2. ninguém do app grava comanda com id dlv_ (gravação direta, o "gravar ou
--      ignorar" da fila sem internet, o "gravar ou trocar" da API, o visitante, a
--      loja B), nem põe garçom, troca o autor ou troca o id de um espelho, nem dá
--      a uma comanda o id dlv_;
--   3. o caminho do servidor continua: o pedido do cardápio vira a comanda
--      espelho (pelo visitante e pelo cliente logado), o caixa começa o agendado e
--      a comanda nasce, a cozinha e o caixa mexem no espelho como sempre, cancelar
--      tira o espelho; o servidor de verdade (service_role) e o dono gravam direto;
--   4. a comanda do salão continua: com garçom, sem garçom, com o autor delivery
--      de quem já tem esse login (o banco grava; o QR na mesa e o pedir a conta, de
--      outras rodadas, a tratam como do delivery pelo autor, resíduo do spec), pela
--      fila sem internet, trocando o garçom, e com id que só lembra o do delivery;
--   5. o login delivery: ninguém do app cria nem troca para ele, sem diferença de
--      maiúscula e espaço, nem o visitante; o usuário normal é criado e renomeado;
--      quem já tem o login continua entrando, é editado e pode trocar para outro;
--      o servidor (service_role) grava direto, e a regra do primeiro
--      administrador fica nas funções dele;
--   6. as funções dos gatilhos rodam com o login de quem grava e ninguém as chama
--      pela API;
--   7. a migration aplica com um login delivery e um espelho com garçom já
--      gravados, sem mexer em nenhum dos dois;
--   8. a lista do espelho não muda pelo app (ajuste da revisão, B-1, e
--      terceiro ajuste): nem pela gravação direta nem pela gravar_itens_comanda;
--      nem linha nova, cópia, mais quantidade ou a linha trocada; nem o que a
--      cozinha leria como item novo, com o espelho pronto: trocar, tirar ou
--      repetir o uid, o uid #1 que colide com a posição, dividir a linha, trocar a
--      quantidade entre duas linhas iguais; nem tirar quantidade, a linha de cima
--      ou a de baixo, a origem da transferência, ou regravar com uid. A cozinha
--      (pela coluna status_cozinha e pela função dela), regravar a lista como
--      está (também com o preço como o app devolve), cancelar item pela função do
--      banco, o servidor e o dono continuam.
-- A 20270513 aplicar duas vezes é conferido no fim do rodar.sh.
--
-- Roda sozinho sobre o montar.sh e o 00-base.sql: o servidor (service_role)
-- chama as ajudas do esquema teste nos blocos 3, 5 e 8.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

GRANT USAGE ON SCHEMA teste TO service_role;

-- As frases das recusas, como a API devolve.
\set NOVA '''42501 A comanda do delivery só nasce do pedido feito no cardápio online.'''
\set ESPELHO '''42501 A comanda do delivery não ganha garçom nem troca de autor: ela é do pedido feito no cardápio online.'''
\set ID '''42501 A comanda do delivery não troca de identificação.'''
\set ITEM '''42501 A comanda do delivery não ganha item: ela leva só o que o cliente pediu no cardápio online.'''
\set LOGIN '''23514 O usuário delivery é reservado para os pedidos do delivery. Escolha outro nome de usuário.'''

-- Executa como quem chama: quantas linhas mudou, ou "SQLSTATE mensagem".
CREATE OR REPLACE FUNCTION teste.tenta203(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  n integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n::text;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;

CREATE OR REPLACE FUNCTION teste.login203(p_n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('c2030000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid;
$$;
-- O token de um funcionário, como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como203(p_cargo text, p_n integer, p_tenant uuid DEFAULT 'aaaaaaaa-0000-0000-0000-000000000001') RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', teste.login203(p_n), 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_cargo, 'tenant_id', p_tenant))::text, true);
$$;

-- O horário automático de todos os dias, aberto agora, ou fechado agora e
-- abrindo daqui a duas horas (pode virar a meia-noite, conforme a hora em que o
-- cenário roda).
CREATE OR REPLACE FUNCTION teste.horario203(p_aberto boolean) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('auto', true, 'dias', '[0,1,2,3,4,5,6]'::jsonb, 'faixas', jsonb_build_array(jsonb_build_object(
    'abre',  to_char(timezone('America/Sao_Paulo', now()) + CASE WHEN p_aberto THEN interval '-2 hours' ELSE interval '2 hours' END, 'HH24:MI'),
    'fecha', to_char(timezone('America/Sao_Paulo', now()) + interval '6 hours', 'HH24:MI'))));
$$;
-- O primeiro horário que o cardápio da loja A oferece, como a vitrine manda de volta.
CREATE OR REPLACE FUNCTION teste.janela203() RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('dia', d ->> 'dia', 'hora', h)
    FROM (SELECT public.cardapio_publico('loja-a') -> 'abertura' -> 'janelas' AS j) c,
         jsonb_array_elements(CASE WHEN jsonb_typeof(c.j) = 'array' THEN c.j ELSE '[]' END) d,
         jsonb_array_elements_text(d -> 'horas') h
   ORDER BY d ->> 'dia', h LIMIT 1;
$$;
-- O pedido como a vitrine manda: uma marmita, entrega no Centro, cartão.
CREATE OR REPLACE FUNCTION teste.pedido203(p_telefone text, p_extra jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object(
    'cliente',   jsonb_build_object('nome', 'Bia 203', 'telefone', p_telefone),
    'entrega',   jsonb_build_object('tipo', 'entrega', 'bairro', 'Centro', 'endereco', 'Rua X, 10', 'cidade', 'Porto Alegre'),
    'pagamento', jsonb_build_object('forma', 'cartao', 'cartao_tipo', 'debito'),
    'itens',     '[{"produto_id": 20301, "qtd": 1}]'::jsonb) || p_extra;
$$;
-- O pedido do telefone e a comanda espelho dele, lidos como o dono (o garçom não
-- lê delivery_pedidos).
CREATE OR REPLACE FUNCTION teste.pedido_de203(p_telefone text) RETURNS public.delivery_pedidos LANGUAGE sql SECURITY DEFINER AS $$
  SELECT p FROM public.delivery_pedidos p WHERE p.cliente_telefone = p_telefone ORDER BY p.created_at DESC LIMIT 1;
$$;
CREATE OR REPLACE FUNCTION teste.espelho203(p_telefone text) RETURNS text LANGUAGE sql SECURITY DEFINER AS $$
  SELECT (teste.pedido_de203(p_telefone)).pending_id;
$$;
-- A comanda como ela está no banco: "garçom | autor | id".
CREATE OR REPLACE FUNCTION teste.marcas203(p_id text) RETURNS text LANGUAGE sql SECURITY DEFINER AS $$
  SELECT coalesce(garcom, '-') || ' | ' || coalesce(created_by, '-') || ' | ' || id FROM public.pending WHERE id = p_id;
$$;

-- Uma comanda nova gravada como o app grava, com o id, o garçom e o autor dados.
CREATE OR REPLACE FUNCTION teste.nova203(p_id text DEFAULT 'dlv_falsa203', p_garcom text DEFAULT NULL, p_autor text DEFAULT 'delivery') RETURNS text LANGUAGE sql AS $$
  SELECT teste.tenta203(format('INSERT INTO public.pending (id, comanda, items, garcom, created_by) VALUES (%L, ''Delivery 203'', ''[{"name":"Marmita 203","price":25,"qty":1}]'', %L, %L)',
    p_id, p_garcom, p_autor));
$$;
-- A loja A abre o delivery com o aceite automático e agenda para hoje e amanhã;
-- vende a Marmita 203. Quem age: Gabi (garçom, 1), Caio (caixa, 2), Gil
-- (gerente, 3), Ana (admin, 4) e Beto (admin da loja B, 6). Dico (5), com o login
-- delivery de antes desta migration, entra só onde o bloco pede (teste.dico203).
CREATE OR REPLACE FUNCTION teste.loja203() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email, encrypted_password)
  SELECT teste.login203(n), 'pessoa203-' || n || '@teste.local', 'x' FROM generate_series(1, 9) n;
  INSERT INTO public.users (id, auth_id, name, username, role, active, tenant_id) VALUES
    (20301, teste.login203(1), 'Gabi', 'gabi203', 'garcom',  true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (20302, teste.login203(2), 'Caio', 'caio203', 'caixa',   true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (20303, teste.login203(3), 'Gil',  'gil203',  'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (20304, teste.login203(4), 'Ana',  'ana203',  'admin',   true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (20306, teste.login203(6), 'Beto', 'beto203', 'admin',   true, 'bbbbbbbb-0000-0000-0000-000000000002');
  INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'ativo', current_date + 20, 3),
         ('bbbbbbbb-0000-0000-0000-000000000002', 'ativo', current_date + 20, 3)
  ON CONFLICT (tenant_id) DO UPDATE SET status = 'ativo', data_vencimento = current_date + 20, isento_ate = NULL;
  INSERT INTO public.config_delivery (tenant_id, aberto, horario, pedido_minimo, tempo_preparo_min, faixas_taxa, fuso, agendar_dias, aceite_automatico, permite_retirada, endereco_origem)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', true, teste.horario203(true), 0, 30, '[{"tipo":"bairro","bairro":"Centro","taxa":4}]'::jsonb, 'America/Sao_Paulo', 1, true, true, 'Rua da Loja A, 1')
  ON CONFLICT (tenant_id) DO UPDATE SET aberto = true, horario = excluded.horario, pedido_minimo = 0, tempo_preparo_min = 30,
    faixas_taxa = excluded.faixas_taxa, fuso = excluded.fuso, agendar_dias = 1, aceite_automatico = true,
    permite_retirada = true, endereco_origem = excluded.endereco_origem, espelhar_desabilitado = false;
  INSERT INTO public.products (id, name, price, category, tenant_id) VALUES
    (20301, 'Marmita 203', 25, 'Marmitas 203', 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000001', 20301, true);
$$;
-- O funcionário que já tinha o login delivery antes desta migration, gravado como
-- estava em produção (pelo dono, por fora dos gatilhos).
CREATE OR REPLACE FUNCTION teste.dico203() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.users (id, auth_id, name, username, role, active, tenant_id) VALUES
    (20305, teste.login203(5), 'Dico', 'delivery', 'garcom', true, 'aaaaaaaa-0000-0000-0000-000000000001');
$$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA teste TO anon, authenticated;

-- ── 1. O defeito, sem os gatilhos desta migration ──────────────────
BEGIN;
SELECT teste.loja203();
DROP TRIGGER IF EXISTS pending_delivery_so_pelo_servidor ON public.pending;
DROP TRIGGER IF EXISTS users_login_delivery_reservado ON public.users;
SELECT public.criar_pedido_delivery('loja-a', teste.pedido203('51987652031'));
SET LOCAL ROLE authenticated;
SELECT teste.como203('caixa', 2);
SELECT teste.conferir(teste.tenta203($q$INSERT INTO public.pending (id, comanda, items, created_by) VALUES ('dlv_falsa203', 'Delivery 203', '[]', 'delivery')$q$) = '1',
  '203.1 sem os gatilhos, o caixa grava uma comanda nova com as três marcas do delivery (o defeito)');
SELECT teste.como203('garcom', 1);
SELECT teste.conferir(teste.tenta203(format('UPDATE public.pending SET garcom = %L WHERE id = %L', 'Gabi', teste.espelho203('51987652031'))) = '1',
  '203.1 e o garçom põe o nome dele num espelho, que passa a aparecer no salão (o defeito)');
SELECT teste.como203('admin', 4);
SELECT teste.conferir(teste.tenta203($q$INSERT INTO public.users (name, username, role) VALUES ('Novo', 'delivery', 'garcom')$q$) = '1'
                  AND teste.tenta203($q$UPDATE public.users SET username = 'Delivery' WHERE id = 20301$q$) = '1',
  '203.1 e o administrador cria um funcionário com o login delivery, e troca outro para ele (o defeito)');
RESET ROLE;
ROLLBACK;

-- ── 2. Ninguém do app grava, nem mexe, na comanda do delivery ──────
BEGIN;
SELECT teste.loja203();
SELECT public.criar_pedido_delivery('loja-a', teste.pedido203('51987652031'));
SELECT set_config('teste.espelho203', teste.espelho203('51987652031'), true);
SET LOCAL ROLE authenticated;
SELECT teste.como203('garcom', 1);
SELECT teste.conferir(teste.nova203() = :NOVA, '203.2 o garçom não grava comanda nova com as três marcas do delivery');
SELECT teste.como203('caixa', 2);
SELECT teste.conferir(teste.nova203() = :NOVA, '203.2 nem o caixa');
SELECT teste.como203('gerente', 3);
SELECT teste.conferir(teste.nova203() = :NOVA, '203.2 nem o gerente');
SELECT teste.como203('admin', 4);
SELECT teste.conferir(teste.nova203() = :NOVA, '203.2 nem o administrador');
SELECT teste.como203('admin', 6, :B);
SELECT teste.conferir(teste.nova203() = :NOVA, '203.2 nem o administrador da loja B');
SELECT teste.como203('caixa', 2);
SELECT teste.conferir(teste.nova203('dlv_falsa203', 'Caio', 'caio203') = :NOVA AND teste.nova203('dlv_' || replace(gen_random_uuid()::text, '-', ''), NULL, NULL) = :NOVA,
  '203.2 o id dlv_ basta para recusar, com garçom, com outro autor ou sem autor');
SELECT teste.conferir(teste.tenta203(format($q$INSERT INTO public.pending (id, comanda, items, created_by) VALUES (%L, 'Delivery 203', '[]', 'delivery') ON CONFLICT (id) DO NOTHING$q$,
                        current_setting('teste.espelho203'))) = :NOVA
                  AND teste.tenta203($q$INSERT INTO public.pending (id, comanda, items, created_by) VALUES ('dlv_falsa203', 'Delivery 203', '[]', 'delivery') ON CONFLICT (id) DO NOTHING$q$) = :NOVA,
  '203.2 nem pelo "gravar ou ignorar" da fila sem internet, com o id de um espelho que existe ou de um que não existe');
SELECT teste.conferir(teste.tenta203(format($q$INSERT INTO public.pending (id, comanda, items, created_by) VALUES (%L, 'Delivery 203', '[]', 'delivery') ON CONFLICT (id) DO UPDATE SET garcom = 'Caio'$q$,
                        current_setting('teste.espelho203'))) = :NOVA,
  '203.2 nem pelo "gravar ou trocar" da API, para pôr garçom no espelho');
SELECT teste.como203('garcom', 1);
SELECT teste.conferir(teste.tenta203(format('UPDATE public.pending SET garcom = %L WHERE id = %L', 'Gabi', current_setting('teste.espelho203'))) = :ESPELHO
                  AND teste.tenta203(format('UPDATE public.pending SET garcom = %L WHERE id = %L', '', current_setting('teste.espelho203'))) = :ESPELHO,
  '203.2 o garçom não põe o nome dele num espelho, nem um nome vazio');
SELECT teste.como203('caixa', 2);
SELECT teste.conferir(teste.tenta203(format('UPDATE public.pending SET created_by = %L WHERE id = %L', 'caio203', current_setting('teste.espelho203'))) = :ESPELHO
                  AND teste.tenta203(format('UPDATE public.pending SET created_by = NULL WHERE id = %L', current_setting('teste.espelho203'))) = :ESPELHO
                  AND teste.tenta203(format('UPDATE public.pending SET garcom = %L, items = items WHERE id = %L', 'Caio', current_setting('teste.espelho203'))) = :ESPELHO,
  '203.2 o caixa não troca o autor do espelho, não o apaga, e não põe garçom junto de outra gravação');
-- A comanda do salão aberta pelo garçom, para as trocas de id.
SELECT teste.como203('garcom', 1);
SELECT teste.conferir(teste.tenta203($q$INSERT INTO public.pending (id, comanda, items, garcom, created_by) VALUES ('c2030000-0000-4000-8000-000000000001', 'Mesa 203', '[]', 'Gabi', 'gabi203')$q$) = '1',
  '203.2 (a comanda do salão para as trocas de id)');
SELECT teste.como203('caixa', 2);
SELECT teste.conferir(teste.tenta203($q$UPDATE public.pending SET id = 'dlv_falsa203', garcom = NULL, created_by = 'delivery' WHERE id = 'c2030000-0000-4000-8000-000000000001'$q$) LIKE '42501 %'
                  AND teste.tenta203(format($q$UPDATE public.pending SET id = 'c2030000-0000-4000-8000-000000000009' WHERE id = %L$q$, current_setting('teste.espelho203'))) LIKE '42501 %',
  '203.2 ninguém dá a uma comanda do salão o id do delivery, nem tira do espelho a marca dele');
RESET ROLE;
-- O visitante, com as permissões de tabela que o Supabase dá por padrão: os
-- gatilhos recusam antes da regra de acesso (o do cancelamento primeiro, na
-- ordem dos nomes; o desta migration, sem ele, logo abaixo).
GRANT INSERT ON public.pending TO anon;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SELECT teste.conferir(teste.nova203() LIKE '42501 %', '203.2 nem o visitante, sem login');
RESET ROLE;
SELECT teste.conferir(teste.marcas203(current_setting('teste.espelho203')) = '- | delivery | ' || current_setting('teste.espelho203')
                  AND NOT EXISTS (SELECT 1 FROM public.pending WHERE id = 'dlv_falsa203' OR comanda = 'Delivery 203')
                  AND teste.marcas203('c2030000-0000-4000-8000-000000000001') = 'Gabi | gabi203 | c2030000-0000-4000-8000-000000000001',
  '203.2 nenhuma recusa deixou rastro: o espelho sem garçom, com o autor delivery, e a comanda do salão como estava');
-- O gatilho desta migration recusa a troca de id sozinho, sem o do cancelamento
-- (20270209), que hoje recusa antes dele toda troca de id.
DROP TRIGGER pending_cancelamento_so_pela_funcao ON public.pending;
SET LOCAL ROLE authenticated;
SELECT teste.como203('caixa', 2);
SELECT teste.conferir(teste.tenta203($q$UPDATE public.pending SET id = 'dlv_falsa203' WHERE id = 'c2030000-0000-4000-8000-000000000001'$q$) = :NOVA
                  AND teste.tenta203(format($q$UPDATE public.pending SET id = 'c2030000-0000-4000-8000-000000000009' WHERE id = %L$q$, current_setting('teste.espelho203'))) = :ID,
  '203.2 a troca de id também é recusada pelo gatilho desta migration, sem depender do gatilho do cancelamento');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SELECT teste.conferir(teste.nova203() = :NOVA, '203.2 e o visitante também, pela frase deste gatilho');
RESET ROLE;
ROLLBACK;

-- ── 3. O caminho do servidor continua ──────────────────────────────
BEGIN;
SELECT teste.loja203();
-- O pedido do cardápio, pelo visitante e pelo cliente logado.
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SELECT public.criar_pedido_delivery('loja-a', teste.pedido203('51987652031'));
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT teste.como203('caixa', 2);
SELECT public.criar_pedido_delivery('loja-a', teste.pedido203('51987652032'));
RESET ROLE;
SELECT teste.conferir(teste.marcas203(teste.espelho203(t)) ~ '^- \| delivery \| dlv_[0-9a-f]{32}$'
                  AND (SELECT tenant_id = :A FROM public.pending WHERE id = teste.espelho203(t)),
  '203.3 o pedido do cardápio, feito ' || quem || ', vira a comanda espelho com as três marcas, na loja dele')
  FROM (VALUES ('51987652031', 'pelo visitante'), ('51987652032', 'por quem está logado')) x(t, quem);
-- O agendado: o caixa começa, pelo token dele, e a comanda nasce dentro da função.
UPDATE public.config_delivery SET horario = teste.horario203(false) WHERE tenant_id = :A;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SELECT public.criar_pedido_delivery('loja-a', teste.pedido203('51987652033', jsonb_build_object('agendar_para', teste.janela203())));
RESET ROLE;
SELECT teste.conferir((SELECT p.status = 'agendado' AND p.pending_id IS NULL FROM teste.pedido_de203('51987652033') p),
  '203.3 (o agendado ainda sem comanda)');
SET LOCAL ROLE authenticated;
SELECT teste.como203('caixa', 2);
SELECT teste.conferir(public.comecar_pedido_agendado((teste.pedido_de203('51987652033')).id) = '{"ok": true, "ja_comecou": false}'::jsonb,
  '203.3 o caixa começa o agendado com um toque');
RESET ROLE;
SELECT teste.conferir(teste.marcas203(teste.espelho203('51987652033')) ~ '^- \| delivery \| dlv_[0-9a-f]{32}$'
                  AND (SELECT status = 'em_preparo' FROM teste.pedido_de203('51987652033')),
  '203.3 e a comanda dele nasce com as três marcas: dentro da função quem grava é o dono, mesmo com o token do caixa');
-- A cozinha e o caixa mexem no espelho como sempre.
SET LOCAL ROLE authenticated;
SELECT teste.como203('garcom', 1);
SELECT teste.conferir(teste.tenta203(format($q$UPDATE public.pending SET status_cozinha = 'em_preparo', em_preparo_em = now() WHERE id = %L$q$, teste.espelho203('51987652031'))) = '1'
                  AND teste.tenta203(format($q$UPDATE public.pending SET garcom = NULL, created_by = 'delivery', updated_at = now() WHERE id = %L$q$, teste.espelho203('51987652031'))) = '1',
  '203.3 a tela da Cozinha avança o espelho, e regravar o garçom e o autor como já estão passa');
SELECT teste.como203('caixa', 2);
SELECT teste.conferir(teste.tenta203(format($q$UPDATE public.pending SET status = 'open', note = note, items = items, total = total WHERE id = %L$q$, teste.espelho203('51987652032'))) = '1',
  '203.3 o caixa grava o espelho pelas colunas do app');
RESET ROLE;
-- Cancelar tira o espelho (o gatilho do servidor apaga em pending).
SET LOCAL ROLE authenticated;
SELECT teste.como203('gerente', 3);
SELECT teste.conferir(teste.tenta203(format($q$UPDATE public.delivery_pedidos SET status = 'cancelado' WHERE id = %L$q$, (teste.pedido_de203('51987652032')).id)) = '1',
  '203.3 o gerente cancela um pedido');
RESET ROLE;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.pending WHERE id = (teste.pedido_de203('51987652032')).pending_id),
  '203.3 e o espelho dele sai da cozinha');
-- O servidor de verdade e o dono gravam direto.
SET LOCAL ROLE service_role;
SELECT teste.conferir(teste.tenta203($q$INSERT INTO public.pending (id, tenant_id, comanda, items, created_by) VALUES ('dlv_servidor203', 'aaaaaaaa-0000-0000-0000-000000000001', 'Delivery 203', '[]', 'delivery')$q$) = '1'
                  AND teste.tenta203($q$UPDATE public.pending SET garcom = 'Servidor' WHERE id = 'dlv_servidor203'$q$) = '1',
  '203.3 o servidor (service_role) grava e corrige uma comanda do delivery direto');
RESET ROLE;
SELECT teste.conferir(teste.tenta203($q$INSERT INTO public.pending (id, tenant_id, comanda, items, created_by) VALUES ('dlv_dono203', 'aaaaaaaa-0000-0000-0000-000000000001', 'Delivery 203', '[]', 'delivery')$q$) = '1'
                  AND teste.tenta203($q$UPDATE public.pending SET id = 'dlv_dono203b', created_by = 'dono' WHERE id = 'dlv_dono203'$q$) = '1',
  '203.3 e o dono do banco também');
ROLLBACK;

-- ── 4. A comanda do salão continua ─────────────────────────────────
BEGIN;
SELECT teste.loja203();
SELECT teste.dico203();
SET LOCAL ROLE authenticated;
SELECT teste.como203('garcom', 1);
SELECT teste.conferir(teste.tenta203($q$INSERT INTO public.pending (id, comanda, items, garcom, created_by) VALUES ('c2030000-0000-4000-8000-000000000002', 'Mesa 203', '[]', 'Gabi', 'gabi203')$q$) = '1',
  '203.4 o garçom abre a comanda do salão com o nome dele');
SELECT teste.como203('garcom', 5);
SELECT teste.conferir(teste.tenta203($q$INSERT INTO public.pending (id, comanda, items, garcom, created_by) VALUES ('c2030000-0000-4000-8000-000000000003', 'Mesa 2031', '[]', 'Dico', 'delivery')$q$) = '1'
                  AND teste.tenta203($q$INSERT INTO public.pending (id, comanda, items, garcom, created_by) VALUES ('c2030000-0000-4000-8000-000000000004', 'Mesa 2032', '[]', NULL, 'delivery')$q$) = '1',
  '203.4 o banco grava a comanda do salão de quem já tem o login delivery, com garçom e sem garçom: o autor delivery sozinho não é recusado');
SELECT teste.como203('caixa', 2);
SELECT teste.conferir(teste.tenta203($q$UPDATE public.pending SET garcom = 'Caio', created_by = 'caio203' WHERE id = 'c2030000-0000-4000-8000-000000000002'$q$) = '1',
  '203.4 o garçom e o autor de uma comanda do salão continuam podendo mudar');
SELECT teste.conferir(teste.tenta203($q$INSERT INTO public.pending (id, comanda, items, garcom, created_by) VALUES ('c2030000-0000-4000-8000-000000000005', 'Mesa 2033', '[]', 'Caio', 'caio203') ON CONFLICT (id) DO NOTHING$q$) = '1'
                  AND teste.tenta203($q$INSERT INTO public.pending (id, comanda, items, garcom, created_by) VALUES ('c2030000-0000-4000-8000-000000000005', 'Mesa 2033', '[]', 'Caio', 'caio203') ON CONFLICT (id) DO NOTHING$q$) = '0',
  '203.4 a fila sem internet reenvia a comanda do salão, e o reenvio repetido não duplica');
SELECT teste.conferir(teste.tenta203($q$INSERT INTO public.pending (id, comanda, items, garcom, created_by) VALUES ('DLV_maiuscula203', 'Mesa 2034', '[]', NULL, 'delivery')$q$) = '1'
                  AND teste.tenta203($q$INSERT INTO public.pending (id, comanda, items, garcom, created_by) VALUES ('mesa_dlv_203', 'Mesa 2035', '[]', NULL, 'delivery')$q$) = '1',
  '203.4 o id que só lembra o do delivery (maiúsculo, ou com dlv_ no meio) continua livre: o app só reconhece o que começa por dlv_');
RESET ROLE;
ROLLBACK;

-- ── 5. O login delivery ────────────────────────────────────────────
BEGIN;
SELECT teste.loja203();
SELECT teste.dico203();
SET LOCAL ROLE authenticated;
SELECT teste.como203('admin', 4);
-- 'delivery' já é do Dico; os outros jeitos de escrever não colidem com ele na
-- chave única, então a recusa é do gatilho.
SELECT teste.conferir(teste.tenta203(format('INSERT INTO public.users (name, username, role) VALUES (%L, %L, %L)', 'Novo', u, 'garcom')) = :LOGIN,
  '203.5 o administrador não cria funcionário com o login ' || replace(quote_literal(u), E'\t', '(tabulação)'))
  FROM unnest(ARRAY['Delivery', ' delivery', 'delivery ', 'DELIVERY', 'de livery', E'deli\tvery']) u;
SELECT teste.conferir(teste.tenta203(format('UPDATE public.users SET username = %L WHERE id = 20301', u)) = :LOGIN,
  '203.5 nem troca o login de alguém para ' || quote_literal(u))
  FROM unnest(ARRAY['Delivery', ' delivery', 'DELIVERY', 'de livery']) u;
RESET ROLE;
DELETE FROM public.users WHERE id = 20305;
SET LOCAL ROLE authenticated;
SELECT teste.como203('admin', 4);
SELECT teste.conferir(teste.tenta203($q$INSERT INTO public.users (name, username, role) VALUES ('Novo', 'delivery', 'garcom')$q$) = :LOGIN
                  AND teste.tenta203($q$UPDATE public.users SET username = 'delivery' WHERE id = 20301$q$) = :LOGIN,
  '203.5 nem o login delivery exato, livre na chave única');
SELECT teste.conferir(teste.tenta203($q$INSERT INTO public.users (name, username, role) VALUES ('Maria', 'maria203', 'caixa')$q$) = '1'
                  AND teste.tenta203($q$UPDATE public.users SET username = 'maria203b' WHERE username = 'maria203'$q$) = '1'
                  AND teste.tenta203($q$UPDATE public.users SET username = 'delivery' WHERE username = 'maria203b'$q$) = :LOGIN,
  '203.5 o usuário normal é criado e renomeado, e só o login delivery é recusado');
RESET ROLE;
-- O visitante, com as permissões de tabela que o Supabase dá por padrão: a
-- regra de acesso de users já o recusa (a 20270304 não lhe dá a função dela);
-- com ela aberta, o gatilho recusa do mesmo jeito.
GRANT INSERT ON public.users TO anon;
DO $$ BEGIN EXECUTE format('GRANT USAGE, UPDATE ON SEQUENCE %s TO anon', pg_get_serial_sequence('public.users', 'id')); END $$;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SELECT teste.conferir(teste.tenta203($q$INSERT INTO public.users (name, username, role, tenant_id) VALUES ('Novo', 'delivery', 'garcom', 'aaaaaaaa-0000-0000-0000-000000000001')$q$) LIKE '42501 %',
  '203.5 nem o visitante, sem login');
RESET ROLE;
GRANT EXECUTE ON FUNCTION public.admin_ativo_no_cadastro() TO anon;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SELECT teste.conferir(teste.tenta203($q$INSERT INTO public.users (name, username, role, tenant_id) VALUES ('Novo', 'delivery', 'garcom', 'aaaaaaaa-0000-0000-0000-000000000001')$q$) = :LOGIN,
  '203.5 e, com a regra de acesso aberta, o gatilho recusa o visitante pela mesma frase');
RESET ROLE;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.users WHERE lower(regexp_replace(username, '[[:space:]]', '', 'g')) = 'delivery')
                  AND (SELECT username = 'gabi203' FROM public.users WHERE id = 20301),
  '203.5 nenhuma recusa deixou rastro');
-- O servidor (service_role) grava direto: o gatilho é para quem grava pelo app.
-- O primeiro administrador do Console e do cadastro pelo site não nasce com o
-- login delivery pela regra das próprias funções (_shared/loginReservado.ts,
-- ajuste da revisão), conferida nos testes delas.
SET LOCAL ROLE service_role;
SELECT teste.conferir(teste.tenta203($q$INSERT INTO public.users (name, username, role, tenant_id) VALUES ('Primeiro', 'delivery', 'admin', 'bbbbbbbb-0000-0000-0000-000000000002')$q$) = '1',
  '203.5 o servidor (service_role) grava direto em users: o gatilho é só para quem grava pelo app');
RESET ROLE;
ROLLBACK;

-- Quem já tem o login delivery continua entrando, é editado e troca para outro.
BEGIN;
SELECT teste.loja203();
SELECT teste.dico203();
SELECT teste.conferir((SELECT c -> 'claims' -> 'app_metadata' ->> 'gastro_role' = 'garcom' AND c -> 'claims' -> 'app_metadata' ->> 'tenant_id' = 'aaaaaaaa-0000-0000-0000-000000000001'
                         FROM (SELECT public.custom_access_token_hook(jsonb_build_object('user_id', teste.login203(5), 'claims', '{"app_metadata": {}}'::jsonb)) AS c) x),
  '203.5 quem já tem o login delivery continua entrando: o token dele sai com o cargo e a loja');
SET LOCAL ROLE authenticated;
SELECT teste.como203('admin', 4);
SELECT teste.conferir(teste.tenta203($q$UPDATE public.users SET name = 'Dico Silva', role = 'caixa', active = false WHERE id = 20305$q$) = '1'
                  AND teste.tenta203($q$UPDATE public.users SET active = true WHERE id = 20305$q$) = '1'
                  AND teste.tenta203($q$UPDATE public.users SET username = 'delivery', name = 'Dico' WHERE id = 20305$q$) = '1',
  '203.5 o administrador edita o nome, o cargo e o ativo dele, e regravar o mesmo login passa');
SELECT teste.conferir(teste.tenta203($q$UPDATE public.users SET username = 'dico203' WHERE id = 20305$q$) = '1'
                  AND teste.tenta203($q$UPDATE public.users SET username = 'delivery' WHERE id = 20305$q$) = :LOGIN,
  '203.5 ele pode trocar para outro login, e depois não volta para o delivery');
RESET ROLE;
ROLLBACK;

-- ── 6. As funções dos gatilhos ─────────────────────────────────────
SELECT teste.conferir((SELECT bool_and(NOT p.prosecdef AND p.proconfig = ARRAY['search_path=public'])
                         FROM pg_proc p WHERE p.oid IN ('public.comanda_do_delivery_so_pelo_servidor()'::regprocedure, 'public.login_delivery_reservado()'::regprocedure)),
  '203.6 as duas funções rodam com o login de quem grava (sem SECURITY DEFINER), com search_path fixo');
SELECT teste.conferir(NOT has_function_privilege(r, f, 'EXECUTE'), '203.6 ' || r || ' não chama ' || f || ' pela API')
  FROM unnest(ARRAY['anon', 'authenticated']) r,
       unnest(ARRAY['public.comanda_do_delivery_so_pelo_servidor()', 'public.login_delivery_reservado()']) f;
SELECT teste.conferir((SELECT count(*) = 2 FROM pg_trigger t
                        WHERE (t.tgname, t.tgrelid) IN (('pending_delivery_so_pelo_servidor', 'public.pending'::regclass), ('users_login_delivery_reservado', 'public.users'::regclass))
                          AND t.tgenabled = 'O' AND NOT t.tgisinternal),
  '203.6 os dois gatilhos estão ligados');

-- ── 7. A migration aplica com o que já está gravado ────────────────
BEGIN;
SELECT teste.loja203();
SELECT teste.dico203();
-- O banco como estava antes desta migration.
DROP TRIGGER IF EXISTS pending_delivery_so_pelo_servidor ON public.pending;
DROP TRIGGER IF EXISTS users_login_delivery_reservado ON public.users;
DROP FUNCTION IF EXISTS public.comanda_do_delivery_so_pelo_servidor();
DROP FUNCTION IF EXISTS public.login_delivery_reservado();
INSERT INTO public.pending (id, tenant_id, comanda, items, garcom, created_by)
VALUES ('dlv_antiga203', :A, 'Delivery antiga 203', '[]', 'Gabi', 'delivery');
\i :raiz/supabase/migrations/20270513_comanda_do_delivery_so_pelo_servidor.sql
SELECT teste.conferir((SELECT username = 'delivery' AND name = 'Dico' AND active FROM public.users WHERE id = 20305)
                  AND teste.marcas203('dlv_antiga203') = 'Gabi | delivery | dlv_antiga203',
  '203.7 a migration aplica com um login delivery e um espelho com garçom já gravados, sem mexer em nenhum dos dois');
SET LOCAL ROLE authenticated;
SELECT teste.como203('caixa', 2);
SELECT teste.conferir(teste.tenta203($q$UPDATE public.pending SET status_cozinha = 'pronto' WHERE id = 'dlv_antiga203'$q$) = '1'
                  AND teste.tenta203($q$UPDATE public.pending SET garcom = NULL WHERE id = 'dlv_antiga203'$q$) = :ESPELHO,
  '203.7 o espelho antigo com garçom segue o caminho dele, e o garçom só sai pelo servidor (edge case do spec)');
RESET ROLE;
ROLLBACK;


-- ── 8. A lista do espelho não muda pelo app (ajuste da revisão, B-1) ───
-- Até o ajuste, qualquer login do estabelecimento acrescentava item a um espelho
-- que já existe, pela gravação direta ou pela gravar_itens_comanda (que grava como
-- quem chama): a cozinha preparava, e ninguém cobrava, porque o espelho não
-- aparece no salão nem no Fechar Caixa e o pedido do delivery é cobrado pelo valor
-- dele. As duas voltas seguintes conferiam a lista linha a linha, e cada uma
-- deixava um jeito de a cozinha ler item novo sem nada acrescentado: o uid trocado
-- ou tirado, a linha dividida, a quantidade trocada entre linhas iguais (segundo
-- ajuste), o uid repetido e o uid com cara de posição, '#1', que colide com a
-- posição de uma linha sem uid (terceiro ajuste). Nenhum caminho do app muda a
-- lista de um espelho (o salão, o caixa e a transferência só veem as comandas do
-- salão, o painel do delivery não grava em pending, a cozinha grava a coluna
-- status_cozinha e as rodadas, e cancelar é das funções do banco). Desde o
-- terceiro ajuste, para quem grava pelo app, a lista do espelho não muda: a regra
-- fecha a família inteira, e as funções do servidor continuam gravando.
-- As linhas do espelho com o uid que o app daria a cada uma.
CREATE OR REPLACE FUNCTION teste.com_uid203(p_items jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(jsonb_agg(e || jsonb_build_object('uid', 'u203-' || o) ORDER BY o), '[]'::jsonb)
    FROM jsonb_array_elements(p_items) WITH ORDINALITY x(e, o);
$$;
-- A lista como o app devolve, depois do JSON.parse e do JSON.stringify: o preço
-- que o servidor grava com duas casas (25.00, 25.90) volta sem os zeros do fim
-- (25, 25.9) (segundo ajuste da revisão).
CREATE OR REPLACE FUNCTION teste.como_o_app203(p_items jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(jsonb_agg(CASE WHEN jsonb_typeof(e -> 'price') = 'number' THEN jsonb_set(e, '{price}', to_jsonb(trim_scale((e ->> 'price')::numeric))) ELSE e END ORDER BY o), '[]'::jsonb)
    FROM jsonb_array_elements(p_items) WITH ORDINALITY x(e, o);
$$;
-- A situação do espelho e as rodadas dele numa linha, como a cozinha as vê:
-- "pronto: 1 pronto #0=1 #1=2 | 2 aguardando trocado=1".
CREATE OR REPLACE FUNCTION teste.rodadas203() RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT p.status_cozinha || ': ' || coalesce(string_agg(concat_ws(' ', r ->> 'n', r ->> 'situacao',
           (SELECT string_agg(k.key || '=' || k.value, ' ' ORDER BY k.key) FROM jsonb_each_text(r -> 'itens') k)), ' | ' ORDER BY (r ->> 'n')::int), '(nenhuma)')
    FROM public.pending p LEFT JOIN LATERAL jsonb_array_elements(p.cozinha_rodadas) r ON true
   WHERE p.id = current_setting('teste.espelho203')
   GROUP BY p.status_cozinha;
$$;
GRANT EXECUTE ON FUNCTION teste.com_uid203(jsonb), teste.como_o_app203(jsonb), teste.rodadas203() TO anon, authenticated;
-- Uma gravação nos itens do espelho, como a API recebe: `p_expr` é a lista nova,
-- escrita em função de `items` (a lista que está no banco).
CREATE OR REPLACE FUNCTION teste.itens203(p_expr text) RETURNS text LANGUAGE sql AS $$
  SELECT teste.tenta203(format('UPDATE public.pending SET items = %s WHERE id = %L', p_expr, current_setting('teste.espelho203')));
$$;
-- A mesma, pela gravar_itens_comanda, como o app grava: a lista com uid e, de
-- base, os uids da lista que a tela tinha (nenhum, enquanto as linhas do espelho
-- são as do servidor).
CREATE OR REPLACE FUNCTION teste.gravar203(p_expr text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_items jsonb;
  v_base  text[];
BEGIN
  EXECUTE format('SELECT %s, ARRAY(SELECT e ->> ''uid'' FROM jsonb_array_elements(items) e WHERE e ? ''uid'') FROM public.pending WHERE id = %L',
                 p_expr, current_setting('teste.espelho203')) INTO v_items, v_base;
  RETURN teste.tenta203(format('SELECT public.gravar_itens_comanda(%L, %L::jsonb, %L::text[], NULL)', current_setting('teste.espelho203'), v_items, v_base));
END $$;
GRANT EXECUTE ON FUNCTION teste.itens203(text), teste.gravar203(text) TO anon, authenticated;

BEGIN;
SELECT teste.loja203();
SELECT public.criar_pedido_delivery('loja-a', teste.pedido203('51987652034', '{"itens": [{"produto_id": 20301, "qtd": 3}]}'));
SELECT set_config('teste.espelho203', teste.espelho203('51987652034'), true);
SELECT set_config('teste.itens203', (SELECT items::text FROM public.pending WHERE id = current_setting('teste.espelho203')), true);
SELECT teste.conferir((SELECT jsonb_array_length(items) = 1 AND (items -> 0 ->> 'qty')::numeric = 3 AND NOT (items -> 0 ? 'uid')
                         FROM public.pending WHERE id = current_setting('teste.espelho203')),
  '203.8 (o espelho com uma linha de três marmitas, sem uid, como o servidor grava)');
SET LOCAL ROLE authenticated;
SELECT teste.como203('caixa', 2);
SELECT teste.conferir(teste.itens203($e$items || '[{"id": "20302", "name": "Picanha 203", "price": 80, "qty": 1}]'$e$) = :ITEM,
  '203.8 o caixa não acrescenta um prato ao espelho pela gravação direta (o achado B-1)');
SELECT teste.conferir(teste.itens203($e$items || jsonb_build_array((items -> 0) || '{"uid": "copia203"}')$e$) = :ITEM
                  AND teste.itens203($e$teste.com_uid203(items) || jsonb_build_array((items -> 0) || '{"qty": 1}')$e$) = :ITEM,
  '203.8 nem a cópia de uma linha que já está lá, com uid novo ou sem uid');
SELECT teste.conferir(teste.itens203($e$jsonb_set(items, '{0,qty}', '4')$e$) = :ITEM
                  AND teste.itens203($e$jsonb_set(teste.com_uid203(items), '{0,qty}', '"3.5"')$e$) = :ITEM,
  '203.8 nem mais quantidade numa linha que já está lá, com ou sem uid');
SELECT teste.conferir(teste.itens203($e$jsonb_set(items, '{0,name}', '"Picanha 203"')$e$) = :ITEM
                  AND teste.itens203($e$jsonb_set(items, '{0,price}', '80')$e$) = :ITEM,
  '203.8 nem a linha trocada por outra, com a mesma quantidade');
SELECT teste.conferir(teste.itens203($e$items || '[{"name": "Picanha 203", "price": 80, "qty": "-5"}]'$e$) = :ITEM
                  AND teste.itens203($e$items || '[{"name": "Picanha 203", "price": 80, "qty": "muitas"}]'$e$) = :ITEM
                  AND teste.itens203($e$items || '[{"name": "Picanha 203", "price": 80, "qty": 0}]'$e$) = :ITEM
                  AND teste.itens203($e$items || '["Picanha 203"]'$e$) = :ITEM,
  '203.8 nem a linha com quantidade que não é número, negativa ou zero, nem o que não é um item');
SELECT teste.como203('garcom', 1);
SELECT teste.conferir(teste.gravar203($e$teste.com_uid203(items) || '[{"uid": "nova203", "id": "20302", "name": "Picanha 203", "price": 80, "qty": 1}]'$e$) = :ITEM,
  '203.8 o garçom não acrescenta um prato pela gravar_itens_comanda, como o app grava');
SELECT teste.como203('gerente', 3);
SELECT teste.conferir(teste.gravar203($e$jsonb_set(teste.com_uid203(items), '{0,qty}', '5')$e$) = :ITEM,
  '203.8 nem o gerente aumenta a quantidade por ela');
SELECT teste.como203('admin', 4);
SELECT teste.conferir(teste.itens203($e$items || '[{"id": "20302", "name": "Picanha 203", "price": 80, "qty": 1}]'$e$) = :ITEM,
  '203.8 nem o administrador');
-- Terceiro ajuste: a lista do espelho não muda pelo app, nem para menos. Nenhuma
-- tela tira item de um espelho nem transfere dele (a transferência só lista as
-- comandas do salão); pela API, a origem da transferência, como o app a gravaria
-- (a lista com o uid que ele dá às linhas e o preço como ele devolve), é recusada.
SELECT teste.como203('caixa', 2);
SELECT teste.conferir(teste.gravar203($e$jsonb_set(teste.com_uid203(teste.como_o_app203(items)), '{0,qty}', '2')$e$) = :ITEM,
  '203.8 a origem da transferência de uma marmita do espelho é recusada, com o uid que o app dá às linhas e o preço como ele devolve (terceiro ajuste)');
SELECT teste.conferir(teste.itens203($e$jsonb_set(items, '{0,qty}', '1')$e$) = :ITEM
                  AND teste.itens203($e$'[]'::jsonb$e$) = :ITEM
                  AND teste.gravar203($e$jsonb_set(items, '{0,qty}', '1')$e$) = :ITEM
                  AND teste.gravar203($e$'[]'::jsonb$e$) = :ITEM,
  '203.8 nem tirar quantidade ou o item do espelho, pela gravação direta e pela gravar_itens_comanda (terceiro ajuste)');
RESET ROLE;
SELECT teste.conferir((SELECT items::text = current_setting('teste.itens203') FROM public.pending WHERE id = current_setting('teste.espelho203')),
  '203.8 nenhuma recusa deixou rastro: o espelho continua com a linha que o servidor gravou');
-- O que continua: a cozinha pela coluna status_cozinha, e regravar a lista como
-- está, também com o preço como o app devolve (o jsonb compara número pelo valor:
-- a lista é a mesma).
SET LOCAL ROLE authenticated;
SELECT teste.como203('garcom', 1);
SELECT teste.conferir(teste.tenta203(format($q$UPDATE public.pending SET status_cozinha = 'em_preparo', em_preparo_em = now() WHERE id = %L$q$, current_setting('teste.espelho203'))) = '1'
                  AND teste.itens203('items') = '1'
                  AND teste.itens203('teste.como_o_app203(items)') = '1',
  '203.8 a cozinha avança o espelho pela coluna status_cozinha, e regravar a lista como está passa, também com o preço como o app devolve (25.00 como 25)');
RESET ROLE;
SELECT teste.conferir((SELECT items = current_setting('teste.itens203')::jsonb AND status_cozinha = 'em_preparo' FROM public.pending WHERE id = current_setting('teste.espelho203')),
  '203.8 (o espelho em preparo, com a mesma lista)');
-- As funções do banco continuam mudando a lista: cancelar uma marmita com a senha
-- do gerente (cancelar_itens_comanda, SECURITY DEFINER, roda como dono). A senha
-- de cada login da loja, para a função conferir a do gerente entre as da gerência.
UPDATE auth.users SET encrypted_password = extensions.crypt(CASE WHEN id = teste.login203(3) THEN 'senha-do-gil203' ELSE 'outra-senha203' END, extensions.gen_salt('bf'))
 WHERE email LIKE 'pessoa203-%';
SET LOCAL ROLE authenticated;
SELECT teste.como203('caixa', 2);
SELECT teste.conferir(teste.tenta203(format('SELECT public.cancelar_itens_comanda(%L, %L::jsonb, %L, %L)', current_setting('teste.espelho203'),
                        (SELECT jsonb_build_array(jsonb_build_object('indice', 0, 'name', items -> 0 ->> 'name', 'price', items -> 0 -> 'price', 'qty', 1))
                           FROM public.pending WHERE id = current_setting('teste.espelho203')),
                        'O cliente desistiu de uma', 'senha-do-gil203')) = '1',
  '203.8 o caixa cancela uma marmita do espelho com a senha do gerente, pela função do banco');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 2 AND count(*) FILTER (WHERE e ->> 'cancelado' = 'true' AND (e ->> 'qty')::numeric = 1) = 1
                              AND count(*) FILTER (WHERE NOT (e ? 'cancelado') AND (e ->> 'qty')::numeric = 2) = 1
                         FROM public.pending p, jsonb_array_elements(p.items) e WHERE p.id = current_setting('teste.espelho203')),
  '203.8 e a lista do espelho fica com duas marmitas e a cancelada');
-- O servidor e o dono corrigem o espelho direto.
SET LOCAL ROLE service_role;
SELECT teste.conferir(teste.itens203($e$items || '[{"id": "20301", "name": "Marmita 203", "price": 25, "qty": 1}]'$e$) = '1',
  '203.8 o servidor (service_role) acrescenta item ao espelho direto');
RESET ROLE;
SELECT teste.conferir(teste.itens203($e$items || '[{"id": "20301", "name": "Marmita 203", "price": 25, "qty": 1}]'$e$) = '1',
  '203.8 e o dono do banco também');
-- O visitante, com a regra de acesso fora dentro da transação: o gatilho do
-- cancelamento o recusa antes (o visitante não chama a função dos itens
-- cancelados); sem esse gatilho, o desta migration o recusa pela frase dele. Fica
-- no fim do bloco porque derruba o gatilho do cancelamento.
GRANT SELECT, UPDATE ON public.pending TO anon;
ALTER TABLE public.pending DISABLE ROW LEVEL SECURITY;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SELECT teste.conferir(teste.itens203($e$items || '[{"id": "20302", "name": "Picanha 203", "price": 80, "qty": 1}]'$e$) LIKE '42501 %',
  '203.8 nem o visitante, sem login');
RESET ROLE;
DROP TRIGGER pending_cancelamento_so_pela_funcao ON public.pending;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SELECT teste.conferir(teste.itens203($e$items || '[{"id": "20302", "name": "Picanha 203", "price": 80, "qty": 1}]'$e$) = :ITEM
                  AND teste.itens203($e$items - 0$e$) = :ITEM,
  '203.8 e, sem o gatilho do cancelamento, o visitante é recusado pela frase deste, também para tirar item');
RESET ROLE;
ALTER TABLE public.pending ENABLE ROW LEVEL SECURITY;
SELECT teste.conferir((SELECT jsonb_array_length(items) = 4 FROM public.pending WHERE id = current_setting('teste.espelho203')),
  '203.8 (a recusa do visitante não deixou rastro)');
ROLLBACK;

-- O uid (segundo e terceiro ajustes da revisão). A cozinha reconhece o item pelo
-- uid, e a linha sem uid pela posição na lista, '#n', que passa para o uid que o
-- app der a ela (cozinha_itens_da_comanda e cozinha_conferir_rodadas, 20270311).
-- Comparar a lista linha a linha deixava passar gravações que não acrescentam
-- nada mas que a cozinha lê como item novo: trocar ou tirar o uid de uma linha,
-- dividi-la, trocar a quantidade entre duas linhas iguais (segundo ajuste), dar o
-- mesmo uid a todas as linhas, ou dar a uma linha o uid '#1', que soma com a
-- posição da linha sem uid (terceiro ajuste). A cozinha recebia uma rodada nova em
-- Aguardando com os mesmos pratos, também com o espelho pronto, e preparava de
-- novo sem ninguém cobrar.
BEGIN;
SELECT teste.loja203();
INSERT INTO public.products (id, name, price, category, tenant_id) VALUES
  (20303, 'Suco 203', 25.90, 'Marmitas 203', 'aaaaaaaa-0000-0000-0000-000000000001');
INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001', 20303, true);
-- O cliente pôs a marmita duas vezes no carrinho: duas linhas iguais, sem uid.
SELECT public.criar_pedido_delivery('loja-a', teste.pedido203('51987652036',
  '{"itens": [{"produto_id": 20301, "qtd": 1}, {"produto_id": 20303, "qtd": 2}, {"produto_id": 20301, "qtd": 2}]}'));
SELECT set_config('teste.espelho203', teste.espelho203('51987652036'), true);
SET LOCAL ROLE authenticated;
SELECT teste.como203('admin', 4);
SELECT teste.conferir((public.cozinha_mover_rodada(current_setting('teste.espelho203'), 1, 'aguardando', 'em_preparo') ->> 'moveu')::boolean
                  AND (public.cozinha_mover_rodada(current_setting('teste.espelho203'), 1, 'em_preparo', 'pronto') ->> 'moveu')::boolean
                  AND teste.rodadas203() = 'pronto: 1 pronto #0=1 #1=2 #2=2',
  '203.8 (a cozinha leva o espelho até pronto, numa rodada, com as linhas sem uid pela posição)');
SELECT teste.como203('caixa', 2);
SELECT teste.conferir(teste.itens203($e$jsonb_set(jsonb_set(items, '{0,qty}', '2'), '{2,qty}', '1')$e$) = :ITEM,
  '203.8 o caixa não troca a quantidade entre as duas linhas iguais sem uid (a cozinha leria uma marmita nova)');
SELECT teste.conferir(teste.itens203($e$jsonb_set(items, '{1,qty}', '1') || jsonb_build_array((items -> 1) || '{"qty": 1}')$e$) = :ITEM,
  '203.8 nem divide uma linha sem uid em duas');
SELECT teste.conferir(teste.itens203($e$jsonb_set(items, '{1,qty}', '1') || jsonb_build_array((items -> 1) || '{"qty": 1, "uid": "parte203"}')$e$) = :ITEM,
  '203.8 nem dá uid novo a uma parte de uma linha sem uid');
SELECT teste.conferir(teste.itens203($e$(SELECT jsonb_agg(e || '{"uid": "dup203"}' ORDER BY o) FROM jsonb_array_elements(items) WITH ORDINALITY x(e, o))$e$) = :ITEM,
  '203.8 nem dá o mesmo uid a todas as linhas (a cozinha somava as três num item só e fazia a rodada 2; terceiro ajuste)');
SELECT teste.conferir(teste.itens203($e$jsonb_set(items, '{0,uid}', '"#1"')$e$) = :ITEM,
  '203.8 nem dá a uma linha o uid #1, que soma com a posição da linha sem uid (terceiro ajuste)');
SELECT teste.conferir(teste.itens203('teste.com_uid203(teste.como_o_app203(items))') = :ITEM,
  '203.8 nem regrava a lista com uid em cada linha: a lista do espelho não muda pelo app (terceiro ajuste)');
SELECT teste.conferir(teste.itens203($e$items - 0$e$) = :ITEM
                  AND teste.itens203($e$items - 2$e$) = :ITEM,
  '203.8 nem tira a linha de cima, igual à de baixo, nem a de baixo (terceiro ajuste)');
SELECT teste.como203('garcom', 1);
SELECT teste.conferir(teste.gravar203($e$(SELECT jsonb_agg(e || '{"uid": "dup203"}' ORDER BY o) FROM jsonb_array_elements(items) WITH ORDINALITY x(e, o))$e$) = :ITEM
                  AND teste.gravar203($e$jsonb_set(items, '{0,uid}', '"#1"')$e$) = :ITEM
                  AND teste.gravar203($e$items - 2$e$) = :ITEM,
  '203.8 nem o garçom pela gravar_itens_comanda: o uid repetido, o uid #1 e tirar a linha de baixo (terceiro ajuste)');
RESET ROLE;
SELECT teste.conferir(teste.rodadas203() = 'pronto: 1 pronto #0=1 #1=2 #2=2',
  '203.8 nenhuma dessas gravações deu rodada nova à cozinha: o espelho continua pronto, numa rodada só, com as linhas pela posição');
-- O espelho que já tem uid (ganho antes desta migration, pela gravação do app, ou
-- dado pelo servidor): o dono dá uid a cada linha, e a rodada pronta passa para os uids.
SELECT teste.conferir(teste.itens203('teste.com_uid203(items)') = '1'
                  AND teste.rodadas203() = 'pronto: 1 pronto u203-1=1 u203-2=2 u203-3=2',
  '203.8 (o dono dá uid a cada linha do espelho, e a rodada pronta passa para os uids)');
SET LOCAL ROLE authenticated;
SELECT teste.como203('caixa', 2);
SELECT teste.conferir(teste.itens203($e$jsonb_set(items, '{0,uid}', '"trocado203"')$e$) = :ITEM,
  '203.8 o caixa não troca o uid de uma linha pela gravação direta');
SELECT teste.conferir(teste.itens203($e$items #- '{0,uid}'$e$) = :ITEM,
  '203.8 nem tira o uid dela');
SELECT teste.conferir(teste.itens203($e$jsonb_set(items, '{2,qty}', '1') || jsonb_build_array((items -> 2) || '{"uid": "parte203", "qty": 1}')$e$) = :ITEM
                  AND teste.itens203($e$jsonb_set(items, '{2,qty}', '1') || jsonb_build_array(((items -> 2) - 'uid') || '{"qty": 1}')$e$) = :ITEM,
  '203.8 nem divide a linha, com uid novo ou sem uid numa parte');
SELECT teste.conferir(teste.itens203($e$jsonb_set(jsonb_set(items, '{0,qty}', '2'), '{2,qty}', '1')$e$) = :ITEM,
  '203.8 nem troca a quantidade entre as duas linhas iguais com uid');
SELECT teste.conferir(teste.itens203($e$(SELECT jsonb_agg(e || '{"uid": "dup203"}' ORDER BY o) FROM jsonb_array_elements(items) WITH ORDINALITY x(e, o))$e$) = :ITEM
                  AND teste.itens203($e$jsonb_set(items, '{2,uid}', '"u203-1"')$e$) = :ITEM,
  '203.8 nem repete o uid, em todas as linhas ou numa linha com o uid de outra (terceiro ajuste)');
SELECT teste.como203('garcom', 1);
SELECT teste.conferir(teste.gravar203($e$jsonb_set(items, '{0,uid}', '"g203"')$e$) = :ITEM
                  AND teste.gravar203($e$items #- '{0,uid}'$e$) = :ITEM
                  AND teste.gravar203($e$jsonb_set(items, '{2,qty}', '1') || jsonb_build_array((items -> 2) || '{"uid": "parte203", "qty": 1}')$e$) = :ITEM,
  '203.8 nem o garçom pela gravar_itens_comanda: trocar o uid, tirar o uid e dividir a linha com uid novo');
SELECT teste.conferir(teste.gravar203($e$jsonb_set(jsonb_set(items, '{2,qty}', '1'), '{1,price}', '25.90')$e$) = :ITEM
                  AND teste.gravar203($e$teste.como_o_app203(items) - 0$e$) = :ITEM,
  '203.8 nem tira quantidade ou a linha de cima, com o preço escrito como o servidor escreve ou como o app devolve (terceiro ajuste)');
RESET ROLE;
SELECT teste.conferir(teste.rodadas203() = 'pronto: 1 pronto u203-1=1 u203-2=2 u203-3=2',
  '203.8 nenhuma dessas gravações deu rodada nova à cozinha: o espelho continua pronto, numa rodada só');
-- A cozinha continua mexendo no espelho: volta a rodada pela função dela e avança
-- de novo pela coluna status_cozinha, como a tela antiga.
SET LOCAL ROLE authenticated;
SELECT teste.como203('admin', 4);
SELECT teste.conferir((public.cozinha_mover_rodada(current_setting('teste.espelho203'), 1, 'pronto', 'em_preparo') ->> 'moveu')::boolean
                  AND teste.tenta203(format($q$UPDATE public.pending SET status_cozinha = 'pronto', pronto_em = now() WHERE id = %L$q$, current_setting('teste.espelho203'))) = '1'
                  AND teste.rodadas203() = 'pronto: 1 pronto u203-1=1 u203-2=2 u203-3=2',
  '203.8 a cozinha volta a rodada pela função dela e avança de novo pela coluna status_cozinha, com a lista do espelho como está');
RESET ROLE;
ROLLBACK;
