-- Cenários da 20270302 (rodada 231): quem está na cozinha avisa que o prato
-- acabou, e ele sai de todas as telas de venda.
--
-- O DEFEITO: tirar um produto da venda era só de gerente e admin, no cadastro,
-- e sem volta sozinha. Quem está na cozinha não tinha como avisar, e o cardápio
-- online continuava vendendo o prato que acabou.
--
-- O que se confere aqui:
--   1. o garçom, o caixa, o gerente e o admin avisam (a permissão Cozinha vem
--      ligada nos quatro), e fica quem foi e a hora; preço, active e
--      produto_delivery não mudam;
--   2. a permissão é a efetiva: a do funcionário por cima da do cargo, a do
--      cargo por cima do padrão; desligado, sem cadastro, cargo desconhecido,
--      loja bloqueada e visitante são recusados;
--   3. ninguém grava direto na tabela, nem gerente nem admin;
--   4. só hoje vale até a meia-noite do estabelecimento, no fuso dele, e volta
--      sozinho; até eu avisar não vence;
--   5. avisar de novo, trocar o prazo e desfazer; o histórico fica;
--   6. um estabelecimento não marca, não desfaz nem lê o do outro;
--   7. o cardápio online: produto, opção de escolha (lista e categoria) e combo
--      somem, e voltam com o Voltou;
--   8. o pedido com sacola antiga é recusado com os recados que já existiam;
--   9. o produto que o dono desligou não volta com o Voltou nem com a virada do
--      dia, e o espelho do delivery não republica nada;
--  10. o tempo real: a tabela está no gatilho e na publicação, e visitante de
--      fora lê sem erro e não vê nada.
-- A 20270302 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como_funcionario131(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa131(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- Entrega no Centro com Pix, como a vitrine manda.
CREATE OR REPLACE FUNCTION teste.pedido131(p_itens jsonb, p_telefone text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object(
    'cliente',   jsonb_build_object('nome', 'Bia', 'telefone', p_telefone),
    'entrega',   jsonb_build_object('tipo', 'entrega', 'bairro', 'Centro', 'endereco', 'Rua X, 10', 'cidade', 'Porto Alegre'),
    'pagamento', jsonb_build_object('forma', 'pix'),
    'itens',     p_itens);
$$;
-- O que a vitrine da loja A oferece agora: nomes dos produtos, dos combos e das
-- opções de um grupo.
CREATE OR REPLACE FUNCTION teste.vitrine131(p_o_que text) RETURNS text[] LANGUAGE sql AS $$
  SELECT coalesce(array_agg(x ->> 'nome' ORDER BY x ->> 'nome'), '{}')
    FROM jsonb_array_elements(public.cardapio_publico('loja-a') -> p_o_que) x;
$$;
CREATE OR REPLACE FUNCTION teste.opcoes131(p_grupo text) RETURNS text[] LANGUAGE sql AS $$
  SELECT coalesce(array_agg(i ->> 'nome' ORDER BY i ->> 'nome'), '{}')
    FROM (SELECT public.cardapio_publico('loja-a') AS c) s,
         LATERAL (SELECT jsonb_array_elements(c -> 'produtos') AS dono
                  UNION ALL SELECT jsonb_array_elements(c -> 'combos')) d,
         LATERAL jsonb_array_elements(d.dono -> 'grupos') g,
         LATERAL jsonb_array_elements(g -> 'itens') i
   WHERE g ->> 'nome' = p_grupo;
$$;
GRANT EXECUTE ON FUNCTION teste.como_funcionario131(text, uuid, uuid), teste.recusa131(text),
  teste.pedido131(jsonb, text), teste.vitrine131(text), teste.opcoes131(text) TO anon, authenticated;

-- Loja A: Gabi (garçom), Caio (caixa), Gil (gerente), Ana (admin), Zeca
-- (garçom desligado). Loja B: Beto (gerente). O login c131...0f não tem
-- cadastro. A loja A está em Manaus (uma hora atrás de Brasília) e vende o
-- Prato 131 com Molhos (lista) e Bebidas da casa (categoria), o combo Combo 131
-- (principal Prato, com a Batata) e o combo flexível Monte 131.
CREATE OR REPLACE FUNCTION teste.loja131() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email, encrypted_password) VALUES
    ('c1310000-0000-0000-0000-000000000001', 'gabi131@teste.local', 'x'),
    ('c1310000-0000-0000-0000-000000000002', 'caio131@teste.local', 'x'),
    ('c1310000-0000-0000-0000-000000000003', 'gil131@teste.local', 'x'),
    ('c1310000-0000-0000-0000-000000000004', 'ana131@teste.local', 'x'),
    ('c1310000-0000-0000-0000-000000000005', 'zeca131@teste.local', 'x'),
    ('c1310000-0000-0000-0000-000000000006', 'beto131@teste.local', 'x');
  INSERT INTO public.users (id, auth_id, name, username, role, active, tenant_id) VALUES
    (13101, 'c1310000-0000-0000-0000-000000000001', 'Gabi', 'gabi131', 'garcom',  true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (13102, 'c1310000-0000-0000-0000-000000000002', 'Caio', 'caio131', 'caixa',   true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (13103, 'c1310000-0000-0000-0000-000000000003', 'Gil',  'gil131',  'gerente', true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (13104, 'c1310000-0000-0000-0000-000000000004', 'Ana',  'ana131',  'admin',   true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (13105, 'c1310000-0000-0000-0000-000000000005', 'Zeca', 'zeca131', 'garcom',  false, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (13106, 'c1310000-0000-0000-0000-000000000006', 'Beto', 'beto131', 'gerente', true,  'bbbbbbbb-0000-0000-0000-000000000002');
  INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'ativo', current_date + 20, 3),
         ('bbbbbbbb-0000-0000-0000-000000000002', 'ativo', current_date + 20, 3)
  ON CONFLICT (tenant_id) DO UPDATE SET status = 'ativo', data_vencimento = current_date + 20, isento_ate = NULL;
  DELETE FROM public.role_permissions WHERE tenant_id IN ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002');
  INSERT INTO public.config_delivery (tenant_id, aberto, horario, pedido_minimo, faixas_taxa, fuso)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', true, '{}'::jsonb, 0,
          '[{"tipo":"bairro","bairro":"Centro","taxa":4}]'::jsonb, 'America/Manaus')
  ON CONFLICT (tenant_id) DO UPDATE SET aberto = true, horario = '{}'::jsonb, pedido_minimo = 0,
    faixas_taxa = excluded.faixas_taxa, fuso = excluded.fuso, espelhar_desabilitado = false;
  INSERT INTO public.products (id, name, price, category, tenant_id) VALUES
    (13101, 'Prato 131',    30, 'Pratos 131',  'aaaaaaaa-0000-0000-0000-000000000001'),
    (13102, 'Batata 131',   12, 'Porções 131', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (13103, 'Molho verde',   0, 'Molhos 131',  'aaaaaaaa-0000-0000-0000-000000000001'),
    (13104, 'Molho rosé',    0, 'Molhos 131',  'aaaaaaaa-0000-0000-0000-000000000001'),
    (13105, 'Suco de uva',   9, 'Sucos 131',   'aaaaaaaa-0000-0000-0000-000000000001'),
    (13106, 'Suco de caju',  9, 'Sucos 131',   'aaaaaaaa-0000-0000-0000-000000000001'),
    (13201, 'Prato da B',   30, 'Pratos 131',  'bbbbbbbb-0000-0000-0000-000000000002');
  INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000001', 13101, true),
    ('aaaaaaaa-0000-0000-0000-000000000001', 13102, true);
  INSERT INTO public.combos (id, nome, item_principal_id, modo, preco_total, ativo, tenant_id) VALUES
    ('a1310000-0000-0000-0000-000000000001', 'Combo 131', 13101, 'combo', 38, true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('a1310000-0000-0000-0000-000000000002', 'Monte 131', NULL,  'combo', 25, true, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.combo_produtos (combo_id, produto_id, quantidade, tenant_id) VALUES
    ('a1310000-0000-0000-0000-000000000001', 13102, 1, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.grupos_escolha (id, produto_id, combo_id, nome, minimo, maximo, origem, categoria, regra_preco, ordem, tenant_id) VALUES
    ('a1311000-0000-0000-0000-000000000001', 13101, NULL, 'Molho', 0, 1, 'lista', NULL, 'soma', 1, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('a1311000-0000-0000-0000-000000000002', NULL, 'a1310000-0000-0000-0000-000000000002', 'Suco', 1, 1, 'categoria', 'Sucos 131', 'soma', 1, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.grupo_escolha_itens (id, grupo_id, produto_id, ativo, tenant_id) VALUES
    ('a1312000-0000-0000-0000-000000000001', 'a1311000-0000-0000-0000-000000000001', 13103, true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('a1312000-0000-0000-0000-000000000002', 'a1311000-0000-0000-0000-000000000001', 13104, true, 'aaaaaaaa-0000-0000-0000-000000000001');
$$;

-- ── 1. Os quatro cargos avisam, e só o aviso muda ──────────────────
BEGIN;
SELECT teste.loja131();
CREATE TEMP TABLE antes131 AS
  SELECT (SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id) FROM public.products p WHERE p.id BETWEEN 13101 AND 13106) AS produtos,
         (SELECT jsonb_agg(to_jsonb(d) ORDER BY d.produto_id) FROM public.produto_delivery d WHERE d.produto_id BETWEEN 13101 AND 13106) AS delivery;
CREATE TEMP TABLE r131 (etapa text, v jsonb);
GRANT ALL ON r131 TO authenticated;
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario131('garcom', :A, 'c1310000-0000-0000-0000-000000000001');
INSERT INTO r131 SELECT 'garcom', public.marcar_produto_acabou(13101, true);
SELECT teste.conferir((SELECT v ->> 'acabou_por' = 'Gabi' AND (v ->> 'produto_id')::bigint = 13101
                              AND (v ->> 'acabou_em')::timestamptz = now() AND v ->> 'voltou_em' IS NULL
                         FROM r131 WHERE etapa = 'garcom'),
  '1. a garçom, com a permissão Cozinha do cargo, avisa que acabou, e o aviso tem quem foi e a hora');
SELECT teste.como_funcionario131('caixa', :A, 'c1310000-0000-0000-0000-000000000002');
SELECT teste.conferir(public.marcar_produto_acabou(13102, false) ->> 'acabou_por' = 'Caio', '1. o caixa avisa');
SELECT teste.como_funcionario131('gerente', :A, 'c1310000-0000-0000-0000-000000000003');
SELECT teste.conferir(public.marcar_produto_acabou(13103, true) ->> 'acabou_por' = 'Gil', '1. o gerente avisa');
SELECT teste.como_funcionario131('admin', :A, 'c1310000-0000-0000-0000-000000000004');
SELECT teste.conferir(public.marcar_produto_acabou(13105, true) ->> 'acabou_por' = 'Ana', '1. a admin avisa');
SELECT teste.conferir((SELECT count(*) FROM public.produtos_em_falta WHERE produto_id BETWEEN 13101 AND 13106) = 4,
  '1. os quatro avisos estão na lista que as telas de venda leem');
RESET ROLE;
SELECT teste.conferir((SELECT produtos FROM antes131) = (SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id) FROM public.products p WHERE p.id BETWEEN 13101 AND 13106)
  AND (SELECT delivery FROM antes131) = (SELECT jsonb_agg(to_jsonb(d) ORDER BY d.produto_id) FROM public.produto_delivery d WHERE d.produto_id BETWEEN 13101 AND 13106),
  '1. nada do produto mudou: nem preço, nem a chave de venda, nem o cardápio online do dono');
ROLLBACK;

-- ── 2. A permissão efetiva ─────────────────────────────────────────
BEGIN;
SELECT teste.loja131();
UPDATE public.users SET permissions = '{"cozinha": false}' WHERE id = 13101;
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario131('garcom', :A, 'c1310000-0000-0000-0000-000000000001');
SELECT teste.conferir(teste.recusa131('SELECT public.marcar_produto_acabou(13101, true)')
  = '42501 Seu usuário não tem a permissão Cozinha. O dono pode liberar em Configurações, Usuários.',
  '2. a garçom com a Cozinha tirada dela não avisa');
SELECT teste.conferir(teste.recusa131('SELECT public.desmarcar_produto_acabou(13101)') LIKE '42501 Seu usuário não tem a permissão Cozinha.%',
  '2. nem desfaz');
RESET ROLE;
INSERT INTO public.role_permissions (tenant_id, role, permissions) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001', 'garcom', '{"cozinha": false}'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'caixa',  '{"cozinha": false}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'gerente', '{"cozinha": false}');
UPDATE public.users SET permissions = '{"cozinha": true}' WHERE id = 13101;
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa131('SELECT public.marcar_produto_acabou(13101, true)') IS NULL,
  '2. a permissão da funcionária vale por cima da do cargo');
SELECT teste.como_funcionario131('caixa', :A, 'c1310000-0000-0000-0000-000000000002');
SELECT teste.conferir(teste.recusa131('SELECT public.marcar_produto_acabou(13101, true)') LIKE '42501 Seu usuário não tem a permissão Cozinha.%',
  '2. o cargo caixa sem a Cozinha no estabelecimento não avisa');
SELECT teste.como_funcionario131('gerente', :A, 'c1310000-0000-0000-0000-000000000003');
SELECT teste.conferir(teste.recusa131('SELECT public.marcar_produto_acabou(13102, true)') IS NULL,
  '2. o cargo gerente sem a Cozinha em outro estabelecimento não pesa aqui');
SELECT teste.como_funcionario131('garcom', :A, 'c1310000-0000-0000-0000-000000000005');
SELECT teste.conferir(teste.recusa131('SELECT public.marcar_produto_acabou(13101, true)') = '42501 Seu usuário não pode avisar que um produto acabou.',
  '2. o funcionário desligado, com o token ainda valendo, não avisa');
SELECT teste.como_funcionario131('gerente', :A, 'c1310000-0000-0000-0000-00000000000f');
SELECT teste.conferir(teste.recusa131('SELECT public.marcar_produto_acabou(13101, true)') LIKE '42501 Seu usuário não pode%',
  '2. login sem cadastro no estabelecimento não avisa');
SELECT teste.como_funcionario131('gerente', :A, 'c1310000-0000-0000-0000-000000000006');
SELECT teste.conferir(teste.recusa131('SELECT public.marcar_produto_acabou(13101, true)') LIKE '42501 Seu usuário não pode%',
  '2. nem o gerente da B com o token dizendo loja A');
SELECT teste.como_funcionario131('plataforma', :A, 'c1310000-0000-0000-0000-000000000004');
SELECT teste.conferir(teste.recusa131('SELECT public.marcar_produto_acabou(13101, true)') LIKE '42501 Seu usuário não pode%',
  '2. cargo que não é do estabelecimento não avisa');
RESET ROLE;
UPDATE public.assinaturas SET status = 'bloqueado', data_vencimento = current_date - 60 WHERE tenant_id = :A;
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario131('admin', :A, 'c1310000-0000-0000-0000-000000000004');
SELECT teste.conferir(teste.recusa131('SELECT public.marcar_produto_acabou(13101, true)') = '42501 O estabelecimento está bloqueado pela mensalidade.',
  '2. com a mensalidade bloqueada ninguém avisa, com a frase que o app reconhece');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa131('SELECT public.marcar_produto_acabou(13101, true)') LIKE '42501%'
  AND teste.recusa131('SELECT public.desmarcar_produto_acabou(13101)') LIKE '42501%'
  AND teste.recusa131('SELECT public.produto_acabou(13101, ''aaaaaaaa-0000-0000-0000-000000000001'')') LIKE '42501%',
  '2. visitante sem login não chama nenhuma das funções');
RESET ROLE;
ROLLBACK;

-- ── 3. Ninguém grava direto, e os parâmetros ───────────────────────
BEGIN;
SELECT teste.loja131();
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario131('admin', :A, 'c1310000-0000-0000-0000-000000000004');
SELECT public.marcar_produto_acabou(13101, true);
SELECT teste.conferir(teste.recusa131($$INSERT INTO public.produtos_em_falta (produto_id, acabou_por) VALUES (13102, 'Outra pessoa')$$) LIKE '42501%',
  '3. nem a admin escreve um aviso direto, com o nome de outra pessoa');
SELECT teste.conferir(teste.recusa131($$UPDATE public.produtos_em_falta SET acabou_por = 'Outra pessoa'$$) LIKE '42501%'
  AND teste.recusa131('DELETE FROM public.produtos_em_falta') LIKE '42501%',
  '3. nem reescreve ou apaga quem avisou');
SELECT teste.conferir(teste.recusa131('SELECT public.marcar_produto_acabou(13101, NULL)') = '22023 Escolha se acabou só hoje ou até você avisar.',
  '3. sem dizer até quando, é recusado');
SELECT teste.conferir(teste.recusa131('SELECT public.marcar_produto_acabou(NULL, true)') LIKE '22023 Este produto não foi encontrado%'
  AND teste.recusa131('SELECT public.marcar_produto_acabou(987654321, true)') LIKE '22023 Este produto não foi encontrado%',
  '3. produto que não existe é recusado');
RESET ROLE;
ROLLBACK;

-- ── 4. Até quando vale ─────────────────────────────────────────────
BEGIN;
SELECT teste.loja131();
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario131('garcom', :A, 'c1310000-0000-0000-0000-000000000001');
SELECT public.marcar_produto_acabou(13101, true);
SELECT public.marcar_produto_acabou(13102, false);
SELECT teste.conferir((SELECT timezone('America/Manaus', volta_em) = (timezone('America/Manaus', now())::date + 1)::timestamp
                         FROM public.produtos_em_falta WHERE produto_id = 13101),
  '4. só hoje vale até a meia-noite no fuso do estabelecimento (Manaus), e não no de Brasília nem em UTC');
SELECT teste.conferir((SELECT volta_em IS NULL FROM public.produtos_em_falta WHERE produto_id = 13102),
  '4. até eu avisar não tem data de volta');
RESET ROLE;
SELECT teste.conferir(public.produto_acabou(13101, :A) AND public.produto_acabou(13102, :A) AND NOT public.produto_acabou(13103, :A)
  AND NOT public.produto_acabou(NULL, :A) AND NOT public.produto_acabou(13101, NULL) AND NOT public.produto_acabou(13101, :B),
  '4. hoje os dois estão fora, os outros não, e o aviso de uma loja não responde pela outra');
-- A virada do dia: os dois avisos de ontem.
UPDATE public.produtos_em_falta SET acabou_em = now() - interval '1 day', volta_em = CASE WHEN volta_em IS NOT NULL THEN now() END;
SELECT teste.conferir(NOT public.produto_acabou(13101, :A) AND public.produto_acabou(13102, :A),
  '4. no dia seguinte o só hoje volta sozinho, sem tarefa agendada, e o até eu avisar continua fora');
-- Acabou de novo no dia seguinte: o aviso de ontem fecha sem nome (voltou
-- sozinho) e nasce o de hoje.
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario131('caixa', :A, 'c1310000-0000-0000-0000-000000000002');
SELECT public.marcar_produto_acabou(13101, true);
SELECT teste.conferir((SELECT array_agg(acabou_por || ':' || (voltou_em IS NOT NULL) || ':' || coalesce(voltou_por, 'sozinho') ORDER BY acabou_em)
                         FROM public.produtos_em_falta WHERE produto_id = 13101) = ARRAY['Gabi:true:sozinho', 'Caio:false:sozinho'],
  '4. avisar de novo no dia seguinte abre um aviso novo, e o de ontem fica como voltou sozinho');
RESET ROLE;
-- Fuso desconhecido ou loja sem delivery configurado: o padrão do app.
DELETE FROM public.config_delivery WHERE tenant_id = :A;
SET LOCAL ROLE authenticated;
SELECT public.marcar_produto_acabou(13103, true);
SELECT teste.conferir((SELECT timezone('America/Sao_Paulo', volta_em) = (timezone('America/Sao_Paulo', now())::date + 1)::timestamp
                         FROM public.produtos_em_falta WHERE produto_id = 13103),
  '4. sem fuso configurado, a meia-noite é a de Brasília, o padrão do app');
RESET ROLE;
ROLLBACK;

-- ── 5. De novo, trocar o prazo e desfazer ──────────────────────────
-- A chamada e a conferência ficam em comandos separados: dentro do mesmo
-- comando a leitura não vê o que a função acabou de gravar.
BEGIN;
SELECT teste.loja131();
CREATE TEMP TABLE r131 (etapa text, v jsonb);
GRANT ALL ON r131 TO authenticated;
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario131('garcom', :A, 'c1310000-0000-0000-0000-000000000001');
SELECT public.marcar_produto_acabou(13101, true);
SELECT teste.como_funcionario131('caixa', :A, 'c1310000-0000-0000-0000-000000000002');
INSERT INTO r131 SELECT 'de novo', public.marcar_produto_acabou(13101, true);
SELECT teste.conferir((SELECT v ->> 'acabou_por' FROM r131 WHERE etapa = 'de novo') = 'Gabi'
  AND (SELECT count(*) FROM public.produtos_em_falta WHERE produto_id = 13101) = 1,
  '5. avisar de novo do mesmo jeito não cria outro aviso nem troca quem avisou');
INSERT INTO r131 SELECT 'outro prazo', public.marcar_produto_acabou(13101, false);
SELECT teste.conferir((SELECT v ->> 'volta_em' IS NULL AND v ->> 'acabou_por' = 'Caio' FROM r131 WHERE etapa = 'outro prazo')
  AND (SELECT array_agg(acabou_por || ':' || coalesce(voltou_por, 'valendo') || ':' || (volta_em IS NULL) ORDER BY volta_em IS NULL)
         FROM public.produtos_em_falta WHERE produto_id = 13101) = ARRAY['Gabi:Caio:false', 'Caio:valendo:true'],
  '5. trocar de só hoje para até eu avisar deixa um aviso valendo e os dois no histórico');
SELECT teste.como_funcionario131('gerente', :A, 'c1310000-0000-0000-0000-000000000003');
INSERT INTO r131 SELECT 'voltou', public.desmarcar_produto_acabou(13101);
SELECT teste.conferir((SELECT (v ->> 'voltou')::boolean FROM r131 WHERE etapa = 'voltou')
  AND (SELECT count(*) FROM public.produtos_em_falta WHERE produto_id = 13101 AND voltou_em IS NULL) = 0
  AND (SELECT count(*) FROM public.produtos_em_falta WHERE produto_id = 13101 AND voltou_por = 'Gil' AND voltou_em = now()) = 1,
  '5. outra pessoa com a permissão desfaz, e fica quem foi e a hora');
INSERT INTO r131 SELECT 'voltou de novo', public.desmarcar_produto_acabou(13101);
SELECT teste.conferir((SELECT (v ->> 'voltou')::boolean FROM r131 WHERE etapa = 'voltou de novo')
  AND (SELECT array_agg(voltou_por ORDER BY voltou_por) FROM public.produtos_em_falta WHERE produto_id = 13101) = ARRAY['Caio', 'Gil'],
  '5. desfazer de novo (outro aparelho já desfez) responde igual e não mexe no histórico');
RESET ROLE;
SELECT teste.conferir(NOT public.produto_acabou(13101, :A), '5. o produto voltou para a venda');
ROLLBACK;

-- ── 6. Entre estabelecimentos ──────────────────────────────────────
BEGIN;
SELECT teste.loja131();
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario131('gerente', :B, 'c1310000-0000-0000-0000-000000000006');
SELECT teste.conferir(teste.recusa131('SELECT public.marcar_produto_acabou(13101, true)') LIKE '22023 Este produto não foi encontrado%',
  '6. o gerente da B não tira da venda um produto da A');
SELECT teste.como_funcionario131('garcom', :A, 'c1310000-0000-0000-0000-000000000001');
SELECT public.marcar_produto_acabou(13101, false);
SELECT teste.como_funcionario131('gerente', :B, 'c1310000-0000-0000-0000-000000000006');
SELECT teste.conferir((SELECT count(*) FROM public.produtos_em_falta) = 0, '6. a B não vê o aviso da A');
SELECT teste.conferir(teste.recusa131('SELECT public.desmarcar_produto_acabou(13101)') LIKE '22023 Este produto não foi encontrado%',
  '6. nem desfaz o aviso da A');
RESET ROLE;
SELECT teste.conferir(public.produto_acabou(13101, :A), '6. o aviso da A continua valendo');
SELECT teste.conferir(teste.recusa131($$INSERT INTO public.produtos_em_falta (tenant_id, produto_id, acabou_por)
    VALUES ('bbbbbbbb-0000-0000-0000-000000000002', 13102, 'x')$$) LIKE 'P0001 Esse item é de outro estabelecimento%',
  '6. nem o servidor grava um aviso apontando para produto de outra loja');
ROLLBACK;

-- ── 7. O cardápio online ───────────────────────────────────────────
BEGIN;
SELECT teste.loja131();
CREATE TEMP TABLE vitrine131 AS SELECT public.cardapio_publico('loja-a') AS antes;
GRANT ALL ON vitrine131 TO authenticated, anon;
SELECT teste.conferir(teste.vitrine131('produtos') @> ARRAY['Prato 131', 'Batata 131'] AND teste.vitrine131('combos') @> ARRAY['Combo 131', 'Monte 131']
  AND teste.opcoes131('Molho') = ARRAY['Molho rosé', 'Molho verde'] AND teste.opcoes131('Suco') = ARRAY['Suco de caju', 'Suco de uva'],
  '7. antes do aviso a vitrine tem os dois produtos, os dois combos e todas as opções');
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario131('garcom', :A, 'c1310000-0000-0000-0000-000000000001');
SELECT public.marcar_produto_acabou(13102, true);
SELECT public.marcar_produto_acabou(13103, true);
SELECT public.marcar_produto_acabou(13105, false);
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SET LOCAL ROLE anon;
SELECT teste.conferir('Prato 131' = ANY (teste.vitrine131('produtos')) AND NOT 'Batata 131' = ANY (teste.vitrine131('produtos')),
  '7. a batata que acabou sai da vitrine e o prato fica');
SELECT teste.conferir(NOT 'Combo 131' = ANY (teste.vitrine131('combos')) AND 'Monte 131' = ANY (teste.vitrine131('combos')),
  '7. o combo que leva a batata sai, e o combo de montar fica');
SELECT teste.conferir(teste.opcoes131('Molho') = ARRAY['Molho rosé'], '7. a opção de lista que acabou sai das escolhas');
SELECT teste.conferir(teste.opcoes131('Suco') = ARRAY['Suco de caju'], '7. a opção de categoria que acabou sai das escolhas');
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario131('garcom', :A, 'c1310000-0000-0000-0000-000000000001');
SELECT public.marcar_produto_acabou(13101, true);
SELECT public.desmarcar_produto_acabou(13102);
RESET ROLE;
SELECT teste.conferir('Batata 131' = ANY (teste.vitrine131('produtos')) AND NOT 'Combo 131' = ANY (teste.vitrine131('combos')),
  '7. com o principal do combo acabado, o combo continua fora mesmo com a batata de volta');
SET LOCAL ROLE authenticated;
SELECT public.desmarcar_produto_acabou(13101);
SELECT public.desmarcar_produto_acabou(13103);
SELECT public.desmarcar_produto_acabou(13105);
RESET ROLE;
SELECT teste.conferir(public.cardapio_publico('loja-a') = (SELECT antes FROM vitrine131),
  '7. com o Voltou de todos, a vitrine é idêntica à de antes');
ROLLBACK;

-- ── 8. A sacola montada antes do aviso ─────────────────────────────
BEGIN;
SELECT teste.loja131();
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario131('garcom', :A, 'c1310000-0000-0000-0000-000000000001');
SELECT public.marcar_produto_acabou(13102, true);
SELECT public.marcar_produto_acabou(13103, true);
SELECT public.marcar_produto_acabou(13105, true);
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa131($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido131('[{"produto_id": 13102, "qtd": 1}]', '51999131001'))$$)
  = 'P0001 Batata 131 acabou, tire da sacola para continuar.', '8. o produto que acabou é recusado com o nome');
SELECT teste.conferir(teste.recusa131($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido131('[{"combo_id": "a1310000-0000-0000-0000-000000000001", "qtd": 1}]', '51999131002'))$$)
  = 'P0001 Combo 131 acabou, tire da sacola para continuar.', '8. o combo que leva a batata é recusado com o nome');
SELECT teste.conferir(teste.recusa131($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido131('[{"produto_id": 13101, "qtd": 1, "complementos": ["a1312000-0000-0000-0000-000000000001"]}]', '51999131003'))$$)
  = 'P0001 Uma das escolhas de Prato 131 não está mais disponível. Revise o item na sacola.', '8. a escolha de lista que acabou é recusada');
SELECT teste.conferir(teste.recusa131($$SELECT public.criar_pedido_delivery('loja-a', teste.pedido131('[{"combo_id": "a1310000-0000-0000-0000-000000000002", "qtd": 1, "complementos": ["cat:13105"]}]', '51999131004'))$$)
  = 'P0001 Uma das escolhas de Monte 131 não está mais disponível. Revise o item na sacola.', '8. a escolha de categoria que acabou é recusada');
SELECT teste.conferir((public.criar_pedido_delivery('loja-a', teste.pedido131('[{"produto_id": 13101, "qtd": 1, "complementos": ["a1312000-0000-0000-0000-000000000002"]},
    {"combo_id": "a1310000-0000-0000-0000-000000000002", "qtd": 1, "complementos": ["cat:13106"]}]', '51999131005')) ->> 'total')::numeric = 59,
  '8. o pedido com o que não acabou passa, com o preço de sempre');
RESET ROLE;
-- Item já lançado continua na comanda: o aviso não toca em pending.
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario131('garcom', :A, 'c1310000-0000-0000-0000-000000000001');
SELECT public.marcar_produto_acabou(13101, true);
SELECT teste.conferir((SELECT jsonb_array_length(items) FROM public.pending WHERE tenant_id = :A AND items @> '[{"id": "13101"}]') = 2,
  '8. o prato já lançado continua na comanda depois do aviso');
RESET ROLE;
ROLLBACK;

-- ── 9. A chave do dono continua dele ───────────────────────────────
BEGIN;
SELECT teste.loja131();
UPDATE public.config_delivery SET espelhar_desabilitado = true WHERE tenant_id = :A;
UPDATE public.produto_delivery SET disponivel = false WHERE produto_id = 13102;
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario131('garcom', :A, 'c1310000-0000-0000-0000-000000000001');
SELECT public.marcar_produto_acabou(13101, true);
SELECT public.marcar_produto_acabou(13102, true);
RESET ROLE;
SELECT teste.conferir((SELECT active FROM public.products WHERE id = 13101) AND (SELECT disponivel FROM public.produto_delivery WHERE produto_id = 13101),
  '9. avisar que acabou não mexe na chave de venda nem na do cardápio online, com o espelho ligado');
-- O dono desliga o prato de vez enquanto ele está como acabou.
UPDATE public.products SET active = false WHERE id = 13101;
UPDATE public.produtos_em_falta SET volta_em = now() WHERE produto_id IN (13101, 13102);
SELECT teste.conferir(NOT 'Prato 131' = ANY (teste.vitrine131('produtos')) AND NOT (SELECT active FROM public.products WHERE id = 13101),
  '9. a virada do dia não religa o produto que o dono desligou');
SELECT teste.conferir(NOT 'Batata 131' = ANY (teste.vitrine131('produtos')) AND NOT (SELECT disponivel FROM public.produto_delivery WHERE produto_id = 13102),
  '9. nem republica o item que ele tirou da internet');
SET LOCAL ROLE authenticated;
SELECT public.desmarcar_produto_acabou(13101);
SELECT public.desmarcar_produto_acabou(13102);
RESET ROLE;
SELECT teste.conferir(NOT (SELECT active FROM public.products WHERE id = 13101) AND NOT (SELECT disponivel FROM public.produto_delivery WHERE produto_id = 13102),
  '9. e o Voltou da cozinha também não');
-- Excluir o produto do cadastro continua funcionando, com o aviso junto.
DELETE FROM public.combos WHERE id = 'a1310000-0000-0000-0000-000000000001';
DELETE FROM public.products WHERE id = 13102;
SELECT teste.conferir((SELECT count(*) FROM public.produtos_em_falta WHERE produto_id = 13102) = 0, '9. excluir o produto leva os avisos dele');
ROLLBACK;

-- ── 10. Tempo real ─────────────────────────────────────────────────
BEGIN;
SELECT teste.loja131();
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario131('garcom', :A, 'c1310000-0000-0000-0000-000000000001');
SELECT public.marcar_produto_acabou(13101, false);
RESET ROLE;
SELECT teste.conferir(EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.produtos_em_falta'::regclass AND tgname = 'gm_transmitir' AND NOT tgisinternal)
  AND EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'produtos_em_falta'),
  '10. o aviso chega aos outros aparelhos nos dois modos do tempo real');
-- O tempo real confere a regra de leitura de cada aparelho conectado: ela pode
-- negar, nunca dar erro (20270104).
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"role": "authenticated", "app_metadata": {"gastro_role": "plataforma", "tenant_id": "null"}}', true);
SELECT teste.conferir((SELECT count(*) FROM public.produtos_em_falta) = 0, '10. o Console da plataforma lê sem erro e não vê nada');
SELECT set_config('request.jwt.claims', '{"role": "authenticated", "app_metadata": {"gastro_role": "admin", "tenant_id": "abc"}}', true);
SELECT teste.conferir((SELECT count(*) FROM public.produtos_em_falta) = 0, '10. token com lixo no estabelecimento lê sem erro e não vê nada');
SELECT set_config('request.jwt.claims', '{"role": "authenticated"}', true);
SELECT teste.conferir((SELECT count(*) FROM public.produtos_em_falta) = 0, '10. token sem estabelecimento lê sem erro e não vê nada');
SELECT teste.como_funcionario131('caixa', :A, 'c1310000-0000-0000-0000-000000000002');
SELECT teste.conferir((SELECT count(*) FROM public.produtos_em_falta) = 1, '10. quem é do estabelecimento lê o aviso, em qualquer cargo');
RESET ROLE;
ROLLBACK;
