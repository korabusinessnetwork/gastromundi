-- Cenários da 20270421 (rodada 301): o cliente aponta a câmera para o QR Code da
-- mesa, vê o cardápio do salão, chama o garçom e pede a conta, sem login.
--
-- O que se confere aqui:
--   1. quem configura: desligado por padrão, só a gestão ativa, com o plano e a
--      mensalidade em dia, e só liga com categoria que tenha produto;
--   2. o código da mesa: longo, aleatório, um por mesa, só a gestão recebe; trocar
--      mata o antigo, e excluir a mesa também;
--   3. a página do visitante: cardápio do salão só com as categorias escolhidas,
--      sem custo, estoque, id nem produto interno; o que acabou aparece marcado;
--      QR Code que não vale responde igual em todos os casos;
--   4. chamar o garçom: um aberto por mesa, repetir devolve o mesmo, cinco minutos
--      sem resposta e a mesa insiste, intervalo depois de atendido, chamado velho
--      vence, caixa fechado não aceita, limite por origem;
--   5. pedir a conta: com uma comanda entra em pedidos_de_conta com origem
--      cliente; com mais de uma, ou com dúvida de qual mesa é, vira chamado do
--      garçom, que vale enquanto uma daquelas comandas está aberta; "05", "5" e
--      "Mesa 5"; sem pedido, do delivery, fechada e de outra loja não contam; o
--      pedido de uma das comandas não responde pelas outras;
--   6. a equipe: pedir a conta depois do cliente, e as recusas de sempre;
--   7. atender: quem tira pedidos ou tem a Frente de Caixa; a tela atrasada não
--      encerra o chamado novo; ninguém grava direto;
--   8. o visitante não lê tabela nenhuma nem chama função de dentro; quem está
--      logado em outra loja recebe só a da mesa;
--   9. a venda não depende disto, e o tempo real;
--  10. quem grava em mesas: só a gestão ativa agora no cadastro. A gerente rebaixada
--      e a desligada não matam os QR Codes impressos com o token antigo, e ninguém
--      que está em dia perde nada.
-- A 20270421 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

CREATE OR REPLACE FUNCTION teste.como_funcionario181(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- O visitante: sem login, com o endereço de rede que o Supabase repassa.
CREATE OR REPLACE FUNCTION teste.visitante181(p_ip text DEFAULT '203.0.113.7') RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', '{"role": "anon"}', true),
         set_config('request.headers', json_build_object('cf-connecting-ip', p_ip)::text, true);
$$;
-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa181(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- O código de uma mesa, lido por fora (o dono do banco), para o visitante usar.
CREATE OR REPLACE FUNCTION teste.codigo181(p_mesa text, p_tenant uuid DEFAULT 'aaaaaaaa-0000-0000-0000-000000000001') RETURNS text
LANGUAGE sql SECURITY DEFINER AS $$
  SELECT q.codigo FROM public.mesa_qr_codigos q WHERE q.tenant_id = p_tenant AND q.mesa = p_mesa;
$$;
GRANT EXECUTE ON FUNCTION teste.como_funcionario181(text, uuid, uuid), teste.visitante181(text), teste.recusa181(text), teste.codigo181(text, uuid)
  TO anon, authenticated;

-- Loja A: Gabi (garçom), Caio (caixa), Gil (gerente), Ana (admin), Zeca (garçom
-- desligado), Rita (rebaixada: o token ainda diz gerente, o cadastro diz garçom).
-- Loja B: Beto (gerente). Mesas da A: 5, 6, 7 e Varanda; da B: 5. Caixa aberto
-- nas duas. Cardápio da A: Bebidas (Chope com foto, Suco que acabou), Pratos
-- (Picanha), Equipe (Consumo), Insumo (Farinha), um desligado e um sem preço;
-- combos: Executivo (principal Picanha), Chope em dobro (no lugar do Balde),
-- Rodízio (sem principal) e um desligado.
CREATE OR REPLACE FUNCTION teste.loja181() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email) VALUES
    ('c1810000-0000-0000-0000-000000000001', 'gabi181@teste.local'),
    ('c1810000-0000-0000-0000-000000000002', 'caio181@teste.local'),
    ('c1810000-0000-0000-0000-000000000003', 'gil181@teste.local'),
    ('c1810000-0000-0000-0000-000000000004', 'ana181@teste.local'),
    ('c1810000-0000-0000-0000-000000000005', 'zeca181@teste.local'),
    ('c1810000-0000-0000-0000-000000000006', 'beto181@teste.local'),
    ('c1810000-0000-0000-0000-000000000007', 'rita181@teste.local');
  INSERT INTO public.users (id, auth_id, name, username, role, active, tenant_id) VALUES
    (18101, 'c1810000-0000-0000-0000-000000000001', 'Gabi', 'gabi181', 'garcom',  true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (18102, 'c1810000-0000-0000-0000-000000000002', 'Caio', 'caio181', 'caixa',   true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (18103, 'c1810000-0000-0000-0000-000000000003', 'Gil',  'gil181',  'gerente', true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (18104, 'c1810000-0000-0000-0000-000000000004', 'Ana',  'ana181',  'admin',   true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (18105, 'c1810000-0000-0000-0000-000000000005', 'Zeca', 'zeca181', 'garcom',  false, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (18106, 'c1810000-0000-0000-0000-000000000006', 'Beto', 'beto181', 'gerente', true,  'bbbbbbbb-0000-0000-0000-000000000002'),
    (18107, 'c1810000-0000-0000-0000-000000000007', 'Rita', 'rita181', 'garcom',  true,  'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'ativo', current_date + 20, 3),
         ('bbbbbbbb-0000-0000-0000-000000000002', 'ativo', current_date + 20, 3)
  ON CONFLICT (tenant_id) DO UPDATE SET status = 'ativo', data_vencimento = current_date + 20, isento_ate = NULL;
  DELETE FROM public.role_permissions WHERE tenant_id IN ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002');
  DELETE FROM public.pending WHERE tenant_id IN ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002');
  DELETE FROM public.mesas WHERE tenant_id IN ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002');
  INSERT INTO public.config (tenant_id, key, value) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000001', 'caixa_aberto', 'true'),
    ('bbbbbbbb-0000-0000-0000-000000000002', 'caixa_aberto', 'true')
  ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value;
  INSERT INTO public.mesas (tenant_id, numero) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000001', '5'), ('aaaaaaaa-0000-0000-0000-000000000001', '6'),
    ('aaaaaaaa-0000-0000-0000-000000000001', '7'), ('aaaaaaaa-0000-0000-0000-000000000001', 'Varanda'),
    ('bbbbbbbb-0000-0000-0000-000000000002', '5');
  INSERT INTO public.products (id, name, price, category, active, tenant_id) VALUES
    (18101, 'Chope 181',    12, 'Bebidas 181', true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (18102, 'Suco 181',      9, 'Bebidas 181', true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (18103, 'Picanha 181',  90, 'Pratos 181',  true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (18104, 'Consumo 181',   5, 'Equipe 181',  true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (18105, 'Farinha 181',   3, 'Insumo',      true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (18106, 'Vinho 181',    80, 'Bebidas 181', false, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (18107, 'Água 181',      0, 'Bebidas 181', true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (18108, 'Balde 181',    50, 'Bebidas 181', true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (18109, 'Prato da B',   40, 'Bebidas 181', true,  'bbbbbbbb-0000-0000-0000-000000000002');
  INSERT INTO public.produto_delivery (tenant_id, produto_id, foto_url, descricao, disponivel, ordem) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000001', 18101, 'https://fotos.test/chope.jpg', 'Bem gelado', false, 0)
  ON CONFLICT (tenant_id, produto_id) DO UPDATE SET foto_url = EXCLUDED.foto_url, descricao = EXCLUDED.descricao, disponivel = false, ordem = 0;
  INSERT INTO public.produtos_em_falta (tenant_id, produto_id, acabou_por) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000001', 18102, 'Chef 181');
  INSERT INTO public.combos (id, nome, item_principal_id, modo, preco_total, ativo, tenant_id) VALUES
    ('c1810000-0000-0000-0000-0000000000c1', 'Executivo 181',      18103, 'combo',      99, true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    ('c1810000-0000-0000-0000-0000000000c2', 'Chope em dobro 181', 18108, 'substituir', 60, true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    ('c1810000-0000-0000-0000-0000000000c3', 'Rodízio 181',        NULL,  'combo',      70, true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    ('c1810000-0000-0000-0000-0000000000c4', 'Antigo 181',         18103, 'combo',      10, false, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.combo_produtos (combo_id, produto_id, quantidade, tenant_id) VALUES
    ('c1810000-0000-0000-0000-0000000000c1', 18102, 1, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('c1810000-0000-0000-0000-0000000000c3', 18101, 2, 'aaaaaaaa-0000-0000-0000-000000000001');
$$;
-- A loja com o QR Code ligado e os códigos criados.
CREATE OR REPLACE FUNCTION teste.loja_ligada181() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM teste.loja181();
  PERFORM teste.como_funcionario181('gerente', 'aaaaaaaa-0000-0000-0000-000000000001', 'c1810000-0000-0000-0000-000000000003');
  PERFORM public.salvar_qr_da_mesa(true, ARRAY['Bebidas 181', 'Pratos 181']);
  PERFORM public.codigos_das_mesas();
  PERFORM teste.como_funcionario181('gerente', 'bbbbbbbb-0000-0000-0000-000000000002', 'c1810000-0000-0000-0000-000000000006');
  PERFORM public.salvar_qr_da_mesa(true, ARRAY['Bebidas 181']);
  PERFORM public.codigos_das_mesas();
END $$;
CREATE OR REPLACE FUNCTION teste.comanda181(p_id text, p_mesa text, p_items jsonb DEFAULT '[{"uid":"u1","name":"Chope","price":12,"qty":2}]',
  p_status text DEFAULT 'open', p_autor text DEFAULT 'gabi181', p_tenant uuid DEFAULT 'aaaaaaaa-0000-0000-0000-000000000001') RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.pending (id, comanda, mesa, apelido, items, status, total, garcom, created_by, tenant_id)
  VALUES (p_id, p_id, p_mesa, 'Cliente Secreto', p_items, p_status, 24, 'Gabi', p_autor, p_tenant);
$$;

-- ── 1. Quem configura ──────────────────────────────────────────────
BEGIN;
SELECT teste.loja181();
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario181('gerente', :A, 'c1810000-0000-0000-0000-000000000003');
SELECT teste.conferir((SELECT count(*) FROM public.mesa_qr_config) = 0, '1. nasce desligado: ninguém tem configuração até a gestão salvar');
SELECT teste.conferir(teste.recusa181('SELECT public.salvar_qr_da_mesa(true, ''{}'')')
  = '22023 Escolha pelo menos uma categoria com produto à venda antes de ligar o QR Code.', '1. sem categoria escolhida não liga');
SELECT teste.conferir(teste.recusa181('SELECT public.salvar_qr_da_mesa(true, ARRAY[''Não existe'', ''Insumo''])') LIKE '22023 Escolha pelo menos uma categoria%',
  '1. categoria sem produto, ou interna, não vale como escolha');
SELECT teste.conferir(public.salvar_qr_da_mesa(false, ARRAY['Pratos 181', ' Bebidas 181 ', 'Pratos 181', 'Insumo', '', NULL])
  = '{"ligado": false, "categorias": ["Bebidas 181", "Pratos 181"]}'::jsonb, '1. as categorias ficam sem repetir, sem espaço sobrando e sem a interna');
SELECT teste.conferir(public.salvar_qr_da_mesa(true, NULL) = '{"ligado": true, "categorias": ["Bebidas 181", "Pratos 181"]}'::jsonb,
  '1. ligar sem mandar categorias usa as que já estavam escolhidas');
SELECT teste.conferir(teste.recusa181('SELECT public.salvar_qr_da_mesa(NULL, NULL)') LIKE '22023%', '1. ligado ou desligado é obrigatório');
SELECT teste.conferir((SELECT ligado AND atualizado_por = 'Gil' FROM public.mesa_qr_config), '1. fica quem mudou por último');
SELECT teste.conferir(teste.recusa181('UPDATE public.mesa_qr_config SET ligado = false') LIKE '42501%'
  AND teste.recusa181('INSERT INTO public.mesa_qr_config (ligado) VALUES (true)') LIKE '42501%'
  AND teste.recusa181('DELETE FROM public.mesa_qr_config') LIKE '42501%', '1. nem a gestão grava a configuração direto na tabela');
SELECT teste.como_funcionario181('garcom', :A, 'c1810000-0000-0000-0000-000000000001');
SELECT teste.conferir((SELECT count(*) FROM public.mesa_qr_config) = 0, '1. o garçom não lê a configuração');
SELECT teste.conferir((SELECT bool_and(teste.recusa181(f) = '42501 Só quem administra o estabelecimento configura o QR Code da mesa.')
  FROM unnest(ARRAY['SELECT public.salvar_qr_da_mesa(false, NULL)', 'SELECT public.codigos_das_mesas()',
                    'SELECT public.trocar_codigo_da_mesa(''5'')', 'SELECT public.previa_do_cardapio_da_mesa()']) f),
  '1. o garçom não configura, não recebe código, não troca nem vê a prévia');
SELECT teste.como_funcionario181('caixa', :A, 'c1810000-0000-0000-0000-000000000002');
SELECT teste.conferir(teste.recusa181('SELECT public.salvar_qr_da_mesa(false, NULL)') LIKE '42501 Só quem administra%', '1. nem o caixa');
SELECT teste.como_funcionario181('gerente', :A, 'c1810000-0000-0000-0000-000000000007');
SELECT teste.conferir(teste.recusa181('SELECT public.codigos_das_mesas()') LIKE '42501 Só quem administra%'
  AND teste.recusa181('SELECT public.salvar_qr_da_mesa(false, NULL)') LIKE '42501 Só quem administra%',
  '1. a gerente rebaixada, com o token antigo, não pega os códigos nem desliga');
SELECT teste.como_funcionario181('gerente', :B, 'c1810000-0000-0000-0000-000000000006');
SELECT teste.conferir((SELECT count(*) FROM public.mesa_qr_config) = 0, '1. a B não lê a configuração da A');
SELECT public.salvar_qr_da_mesa(false, ARRAY['Bebidas 181']);
RESET ROLE;
SELECT teste.conferir((SELECT ligado FROM public.mesa_qr_config WHERE tenant_id = :A), '1. nem mexe nela');
SELECT teste.conferir((SELECT count(*) FROM public.mesa_qr_config WHERE tenant_id = :B AND NOT ligado) = 1, '1. e a dela é outra linha');
UPDATE public.assinaturas SET status = 'bloqueado', data_vencimento = current_date - 60 WHERE tenant_id = :A;
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario181('admin', :A, 'c1810000-0000-0000-0000-000000000004');
SELECT teste.conferir(teste.recusa181('SELECT public.codigos_das_mesas()') = '42501 O estabelecimento está bloqueado pela mensalidade.',
  '1. com a mensalidade bloqueada ninguém configura, com a frase que o app reconhece');
RESET ROLE;
UPDATE public.assinaturas SET status = 'ativo', data_vencimento = current_date + 20 WHERE tenant_id = :A;
DELETE FROM public.planos_modulos WHERE modulo_codigo = 'mesas_comandas';
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa181('SELECT public.salvar_qr_da_mesa(true, NULL)') = '42501 O QR Code na mesa faz parte dos planos com Mesas e comandas.'
  AND teste.recusa181('SELECT public.codigos_das_mesas()') LIKE '42501 O QR Code na mesa faz parte%', '1. sem Mesas e comandas no plano não liga');
SELECT teste.conferir(teste.recusa181('SELECT public.salvar_qr_da_mesa(false, NULL)') IS NULL, '1. mas desligar sempre pode');
RESET ROLE;
ROLLBACK;

-- ── 2. O código da mesa ────────────────────────────────────────────
BEGIN;
SELECT teste.loja_ligada181();
CREATE TEMP TABLE r181 (etapa text, v jsonb);
GRANT ALL ON r181 TO anon, authenticated;
SELECT teste.conferir((SELECT count(*) = 5 AND count(DISTINCT codigo) = 5 AND bool_and(codigo ~ '^[A-Za-z0-9_-]{22}$') FROM public.mesa_qr_codigos),
  '2. um código por mesa, de 22 letras e números (128 bits), sem repetir');
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario181('gerente', :A, 'c1810000-0000-0000-0000-000000000003');
INSERT INTO r181 SELECT 'codigos', public.codigos_das_mesas();
SELECT teste.conferir((SELECT jsonb_path_query_array(v, '$[*].mesa') = '["5", "6", "7", "Varanda"]'::jsonb FROM r181 WHERE etapa = 'codigos'),
  '2. a gestão recebe os códigos só das mesas dela, em ordem');
SELECT teste.conferir((SELECT v = public.codigos_das_mesas() FROM r181 WHERE etapa = 'codigos'), '2. pedir de novo não muda código nenhum');
SELECT teste.conferir(teste.recusa181('SELECT * FROM public.mesa_qr_codigos') LIKE '42501%', '2. nem a gestão lê a tabela dos códigos direto');
INSERT INTO public.mesas (numero) VALUES ('10'), ('8');
INSERT INTO r181 SELECT 'com novas', public.codigos_das_mesas();
SELECT teste.conferir((SELECT jsonb_path_query_array(v, '$[*].mesa') = '["5", "6", "7", "8", "10", "Varanda"]'::jsonb FROM r181 WHERE etapa = 'com novas'),
  '2. a mesa nova ganha código, e a 10 vem depois da 8');
INSERT INTO r181 SELECT 'trocou', public.trocar_codigo_da_mesa('5');
SELECT teste.conferir((SELECT t.v ->> 'mesa' = '5' AND t.v ->> 'codigo' ~ '^[A-Za-z0-9_-]{22}$' AND t.v ->> 'codigo' <> c.v -> 0 ->> 'codigo'
                         FROM r181 t, r181 c WHERE t.etapa = 'trocou' AND c.etapa = 'codigos'), '2. trocar dá um código novo');
SELECT teste.conferir(teste.recusa181('SELECT public.trocar_codigo_da_mesa(''não tem'')') = 'P0002 Esta mesa não está mais cadastrada. Atualize a tela.'
  AND teste.recusa181('SELECT public.trocar_codigo_da_mesa(NULL)') LIKE 'P0002%', '2. mesa que não existe não ganha código');
SELECT teste.visitante181();
SET LOCAL ROLE anon;
SELECT teste.conferir((SELECT public.mesa_publica(c.v -> 0 ->> 'codigo') IS NULL AND public.mesa_chamar(c.v -> 0 ->> 'codigo', 'garcom') IS NULL
                          AND public.mesa_situacao(c.v -> 0 ->> 'codigo') IS NULL AND public.mesa_publica(t.v ->> 'codigo') ->> 'mesa' = '5'
                         FROM r181 t, r181 c WHERE t.etapa = 'trocou' AND c.etapa = 'codigos'), '2. o QR Code antigo para na hora, e o novo vale');
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario181('gerente', :A, 'c1810000-0000-0000-0000-000000000003');
DELETE FROM public.mesas WHERE numero = '6';
INSERT INTO public.mesas (numero) VALUES ('6');
SELECT public.codigos_das_mesas();
SELECT teste.visitante181();
SET LOCAL ROLE anon;
SELECT teste.conferir((SELECT public.mesa_publica(v -> 1 ->> 'codigo') IS NULL FROM r181 WHERE etapa = 'codigos') AND public.mesa_publica(teste.codigo181('6')) IS NOT NULL,
  '2. excluir a mesa mata o QR Code dela, e criar outra com o mesmo número não o traz de volta');
RESET ROLE;
ROLLBACK;

-- ── 3. A página do visitante ───────────────────────────────────────
BEGIN;
SELECT teste.loja_ligada181();
CREATE TEMP TABLE r181 (etapa text, v jsonb);
GRANT ALL ON r181 TO anon, authenticated;
SELECT teste.visitante181();
SET LOCAL ROLE anon;
INSERT INTO r181 SELECT 'pagina', public.mesa_publica(teste.codigo181('5'));
SELECT teste.conferir((SELECT v ->> 'nome' = 'Loja A' AND v ->> 'mesa' = '5' AND (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(v) k)
                         = ARRAY['itens', 'mesa', 'nome', 'situacao', 'tema'] FROM r181 WHERE etapa = 'pagina'),
  '3. a página traz a identidade, a mesa, o cardápio e a situação, e mais nada');
SELECT teste.conferir((SELECT jsonb_path_query_array(v, '$.itens[*].nome')
                         = '["Chope 181", "Chope em dobro 181", "Suco 181", "Executivo 181", "Picanha 181"]'::jsonb FROM r181 WHERE etapa = 'pagina'),
  '3. só as categorias escolhidas, por categoria e nome, sem insumo, equipe, desligado nem preço zero; o combo que substitui entra no lugar do produto');
SELECT teste.conferir((SELECT v -> 'itens' -> 0 = '{"nome": "Chope 181", "preco": 12.00, "categoria": "Bebidas 181", "foto_url": "https://fotos.test/chope.jpg",
                                                  "descricao": "Bem gelado", "acabou": false, "inclui": []}'::jsonb FROM r181 WHERE etapa = 'pagina'),
  '3. a foto e a descrição vêm do delivery mesmo com o produto fora do site, sem id, custo nem estoque');
SELECT teste.conferir((SELECT jsonb_object_agg(i ->> 'nome', i -> 'acabou') = '{"Chope 181": false, "Chope em dobro 181": false, "Suco 181": true, "Executivo 181": true, "Picanha 181": false}'::jsonb
                         FROM r181, jsonb_array_elements(v -> 'itens') i WHERE etapa = 'pagina'), '3. o que acabou na cozinha aparece marcado, e o combo que leva ele também');
SELECT teste.conferir((SELECT i -> 'inclui' = '[{"nome": "Picanha 181", "qtd": 1}, {"nome": "Suco 181", "qtd": 1}]'::jsonb
                         FROM r181, jsonb_array_elements(v -> 'itens') i WHERE etapa = 'pagina' AND i ->> 'nome' = 'Executivo 181'), '3. o combo diz o que vem nele');
SELECT teste.conferir((SELECT v -> 'situacao' = '{"atendendo": true, "garcom": null, "conta": null}'::jsonb FROM r181 WHERE etapa = 'pagina'), '3. a mesa começa sem chamado');
SELECT teste.conferir((SELECT v::text NOT LIKE '%aaaaaaaa-0000%' AND v::text NOT LIKE '%loja-a%' AND v::text NOT ILIKE '%custo%' AND v::text NOT ILIKE '%estoque%'
                          AND v::text NOT ILIKE '%tenant%' FROM r181 WHERE etapa = 'pagina'), '3. nem o identificador do estabelecimento sai na resposta');
-- QR Code que não vale: a mesma resposta em todos os casos.
SELECT teste.conferir((SELECT bool_and(public.mesa_publica(c) IS NULL AND public.mesa_situacao(c) IS NULL AND public.mesa_chamar(c, 'garcom') IS NULL)
  FROM unnest(ARRAY['5', '', NULL, 'AAAAAAAAAAAAAAAAAAAAAA', lower(teste.codigo181('5')) || 'x', repeat('a', 5000), ''' OR 1=1 --']) c),
  '3. número da mesa, vazio, lixo e código que não existe respondem igual');
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario181('gerente', :A, 'c1810000-0000-0000-0000-000000000003');
SELECT teste.conferir((SELECT jsonb_path_query_array(public.previa_do_cardapio_da_mesa(), '$[*].nome') @> '["Consumo 181", "Rodízio 181", "Chope 181"]'::jsonb),
  '3. a prévia da gestão traz todas as categorias, para o dono escolher');
SELECT teste.conferir((SELECT jsonb_agg(i) FROM jsonb_array_elements(public.previa_do_cardapio_da_mesa()) i WHERE i ->> 'categoria' IN ('Bebidas 181', 'Pratos 181'))
  = (SELECT v -> 'itens' FROM r181 WHERE etapa = 'pagina'), '3. e, nas escolhidas, é exatamente o que o cliente recebe');
SELECT teste.conferir((SELECT count(*) FROM jsonb_array_elements(public.previa_do_cardapio_da_mesa()) i WHERE i ->> 'nome' IN ('Farinha 181', 'Vinho 181', 'Água 181', 'Balde 181', 'Antigo 181', 'Prato da B')) = 0,
  '3. a prévia também não traz insumo, desligado, sem preço nem produto de outra loja');
SELECT public.salvar_qr_da_mesa(false, NULL);
SELECT teste.visitante181();
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_publica(teste.codigo181('5')) IS NULL AND public.mesa_chamar(teste.codigo181('5'), 'garcom') IS NULL, '3. desligado, o QR Code responde como se não existisse');
SELECT teste.conferir(public.mesa_publica(teste.codigo181('5', :B)) ->> 'nome' = 'Loja B', '3. e o da outra loja continua');
RESET ROLE;
UPDATE public.mesa_qr_config SET ligado = true;
UPDATE public.assinaturas SET status = 'bloqueado', data_vencimento = current_date - 60 WHERE tenant_id = :A;
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_publica(teste.codigo181('5')) IS NULL AND public.mesa_chamar(teste.codigo181('5'), 'conta') IS NULL AND public.mesa_situacao(teste.codigo181('5')) IS NULL,
  '3. mensalidade bloqueada: a mesma resposta');
RESET ROLE;
UPDATE public.assinaturas SET status = 'ativo', data_vencimento = current_date + 20 WHERE tenant_id = :A;
DELETE FROM public.planos_modulos WHERE modulo_codigo = 'mesas_comandas';
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_publica(teste.codigo181('5')) IS NULL AND public.mesa_chamar(teste.codigo181('5'), 'garcom') IS NULL, '3. sem Mesas e comandas no plano: a mesma resposta');
RESET ROLE;
ROLLBACK;

-- ── 4. Chamar o garçom ─────────────────────────────────────────────
-- A chamada e a conferência ficam em comandos separados: dentro do mesmo comando
-- a leitura não vê o que a função acabou de gravar.
BEGIN;
SELECT teste.loja_ligada181();
CREATE TEMP TABLE r181 (etapa text, v jsonb);
GRANT ALL ON r181 TO anon, authenticated;
SELECT teste.visitante181();
SET LOCAL ROLE anon;
INSERT INTO r181 SELECT 'primeiro', public.mesa_chamar(teste.codigo181('5'), 'garcom');
SELECT teste.conferir((SELECT v ->> 'resultado' = 'avisado' AND v #>> '{situacao,garcom,estado}' = 'esperando'
                          AND v #>> '{situacao,garcom,hora}' = to_char(now() AT TIME ZONE 'America/Sao_Paulo', 'HH24:MI')
                          AND v #> '{situacao,garcom,de_novo_em}' = '300'::jsonb
                          AND v #> '{situacao,conta}' = 'null'::jsonb FROM r181 WHERE etapa = 'primeiro'),
  '4. um toque chama o garçom, com a hora do estabelecimento e quanto falta para poder insistir');
INSERT INTO r181 SELECT 'repetido', public.mesa_chamar(teste.codigo181('5'), 'garcom');
SELECT teste.conferir((SELECT v ->> 'resultado' = 'ja_avisado' FROM r181 WHERE etapa = 'repetido')
  AND (SELECT r.v -> 'situacao' = p.v -> 'situacao' FROM r181 r, r181 p WHERE r.etapa = 'repetido' AND p.etapa = 'primeiro'), '4. repetir devolve o chamado que já está aberto');
SELECT teste.conferir(public.mesa_situacao(teste.codigo181('5')) = (SELECT v -> 'situacao' FROM r181 WHERE etapa = 'primeiro')
  AND public.mesa_situacao(teste.codigo181('6')) ->> 'garcom' IS NULL, '4. quem está na mesma mesa vê o chamado, e a mesa ao lado não');
SELECT teste.conferir(teste.recusa181(format('SELECT public.mesa_chamar(%L, ''pizza'')', teste.codigo181('5'))) LIKE '22023%'
  AND teste.recusa181(format('SELECT public.mesa_chamar(%L, NULL)', teste.codigo181('5'))) LIKE '22023%', '4. só garçom ou conta');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(mesa = '5' AND motivo = 'garcom' AND tenant_id = :A AND vez = 1 AND atendido_em IS NULL) FROM public.chamados_da_mesa),
  '4. ficou uma linha só, da mesa e da loja certas');
SELECT teste.conferir((SELECT esperando_desde = chamado_em FROM public.chamados_da_mesa), '4. a mesa espera desde este toque');
SELECT teste.conferir((SELECT count(*) FROM public.mesa_qr_origens) = 1, '4. a repetição não conta no limite nem grava nada');
SELECT teste.conferir((SELECT origem_hash NOT LIKE '%203.0.113%' FROM public.mesa_qr_origens), '4. o endereço de rede não é guardado, só a impressão dele');
-- Atendido: a mesa sabe, e só chama de novo depois do intervalo.
UPDATE public.chamados_da_mesa SET atendido_em = now() - interval '30 seconds', atendido_por = 'Gabi';
SET LOCAL ROLE anon;
INSERT INTO r181 SELECT 'logo depois', public.mesa_chamar(teste.codigo181('5'), 'garcom');
SELECT teste.conferir((SELECT v ->> 'resultado' = 'aguarde' AND v #>> '{situacao,garcom,estado}' = 'atendido' AND (v #>> '{situacao,garcom,de_novo_em}')::int = 90
                          AND v::text NOT LIKE '%Gabi%' FROM r181 WHERE etapa = 'logo depois'),
  '4. depois de atendido a mesa vê que alguém viu, sem o nome de quem, e espera dois minutos');
RESET ROLE;
UPDATE public.chamados_da_mesa SET atendido_em = now() - interval '121 seconds', chamado_em = now() - interval '6 minutes', esperando_desde = now() - interval '20 minutes';
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_situacao(teste.codigo181('5')) #> '{garcom,de_novo_em}' = '0'::jsonb, '4. passado o intervalo a tela libera o botão');
INSERT INTO r181 SELECT 'de novo', public.mesa_chamar(teste.codigo181('5'), 'garcom');
SELECT teste.conferir((SELECT v ->> 'resultado' = 'avisado' FROM r181 WHERE etapa = 'de novo'), '4. e o chamado novo entra');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(vez = 2 AND atendido_em IS NULL AND atendido_por IS NULL) FROM public.chamados_da_mesa),
  '4. na mesma linha: a tabela não cresce com os chamados');
SELECT teste.conferir((SELECT esperando_desde = now() FROM public.chamados_da_mesa), '4. e a espera recomeça, porque o chamado de antes tinha sido atendido');
-- O garçom foi à mesa sem tocar em Já vou, ou ninguém viu: em cinco minutos a mesa insiste.
UPDATE public.chamados_da_mesa SET chamado_em = now() - interval '4 minutes 59 seconds';
SET LOCAL ROLE anon;
INSERT INTO r181 SELECT 'cedo', public.mesa_chamar(teste.codigo181('5'), 'garcom');
SELECT teste.conferir((SELECT v ->> 'resultado' = 'ja_avisado' AND v #> '{situacao,garcom,de_novo_em}' = '1'::jsonb FROM r181 WHERE etapa = 'cedo'),
  '4. sem resposta, antes de cinco minutos ainda é o mesmo chamado');
RESET ROLE;
UPDATE public.chamados_da_mesa SET chamado_em = now() - interval '110 minutes', esperando_desde = now() - interval '118 minutes';
CREATE TEMP TABLE origens181 AS SELECT count(*) AS n FROM public.mesa_qr_origens;
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_situacao(teste.codigo181('5')) #>> '{garcom,estado}' = 'esperando' AND public.mesa_situacao(teste.codigo181('5')) #> '{garcom,de_novo_em}' = '0'::jsonb,
  '4. passados os cinco minutos a tela solta o botão, e continua dizendo a que horas chamou');
INSERT INTO r181 SELECT 'insistiu', public.mesa_chamar(teste.codigo181('5'), 'garcom');
INSERT INTO r181 SELECT 'insistiu de novo', public.mesa_chamar(teste.codigo181('5'), 'garcom');
SELECT teste.conferir((SELECT v ->> 'resultado' = 'avisado' AND v #> '{situacao,garcom,de_novo_em}' = '300'::jsonb
                          AND v #>> '{situacao,garcom,hora}' = to_char(now() AT TIME ZONE 'America/Sao_Paulo', 'HH24:MI') FROM r181 WHERE etapa = 'insistiu')
  AND (SELECT v ->> 'resultado' = 'ja_avisado' FROM r181 WHERE etapa = 'insistiu de novo'),
  '4. insistir com 110 minutos sem resposta avisa de novo, com a hora de agora, e o toque seguinte volta a esperar');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(vez = 3 AND chamado_em = now() AND atendido_em IS NULL) FROM public.chamados_da_mesa),
  '4. na mesma linha, com a vez acima: a equipe recebe o aviso e o som outra vez');
SELECT teste.conferir((SELECT esperando_desde = now() - interval '118 minutes' FROM public.chamados_da_mesa),
  '4. e a mesa continua esperando desde o primeiro toque: quem insiste não perde o lugar na fila');
SELECT teste.conferir((SELECT count(*) FROM public.mesa_qr_origens) = (SELECT n + 1 FROM origens181), '4. e insistir conta no limite por origem');
-- O chamado que ninguém viu não atravessa a noite.
UPDATE public.chamados_da_mesa SET chamado_em = now() - interval '121 minutes';
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_situacao(teste.codigo181('5')) ->> 'garcom' IS NULL, '4. chamado de mais de duas horas venceu: a mesa já é de outro cliente');
SELECT teste.conferir(public.mesa_chamar(teste.codigo181('5'), 'garcom') ->> 'resultado' = 'avisado', '4. e o próximo cliente consegue chamar');
RESET ROLE;
SELECT teste.conferir((SELECT esperando_desde = now() FROM public.chamados_da_mesa), '4. com a espera dele, e não a de quem chamou antes');
UPDATE public.chamados_da_mesa SET atendido_em = now() - interval '11 minutes';
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_situacao(teste.codigo181('5')) ->> 'garcom' IS NULL, '4. dez minutos depois de atendido a mesa volta ao começo');
RESET ROLE;
INSERT INTO public.config_delivery (tenant_id, fuso) VALUES (:A, 'America/Manaus') ON CONFLICT (tenant_id) DO UPDATE SET fuso = EXCLUDED.fuso;
UPDATE public.chamados_da_mesa SET atendido_em = NULL, chamado_em = now();
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_situacao(teste.codigo181('5')) #>> '{garcom,hora}' = to_char(now() AT TIME ZONE 'America/Manaus', 'HH24:MI'), '4. a hora segue o fuso que o estabelecimento configurou');
RESET ROLE;
DELETE FROM public.chamados_da_mesa;
-- Caixa fechado: ninguém vê o chamado, então a página não diz que avisou.
UPDATE public.config SET value = 'false' WHERE tenant_id = :A AND key = 'caixa_aberto';
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_chamar(teste.codigo181('6'), 'garcom') = '{"resultado": "fechado", "situacao": {"atendendo": false, "garcom": null, "conta": null}}'::jsonb
  AND public.mesa_chamar(teste.codigo181('6'), 'conta') ->> 'resultado' = 'fechado', '4. com o caixa fechado o chamado não entra, e a resposta diz por quê');
SELECT teste.conferir(public.mesa_publica(teste.codigo181('6')) -> 'itens' <> '[]'::jsonb, '4. e o cardápio continua à vista');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) FROM public.chamados_da_mesa WHERE mesa = '6') = 0, '4. nada foi gravado');
ROLLBACK;

-- O limite por origem: folgado para o Wi-Fi do salão, fechado para uma pessoa só.
BEGIN;
SELECT teste.loja_ligada181();
SELECT teste.visitante181('203.0.113.50');
INSERT INTO public.mesa_qr_origens (tenant_id, origem_hash) SELECT :A, md5('aaaaaaaa-0000-0000-0000-000000000001|203.0.113.50') FROM generate_series(1, 29);
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_chamar(teste.codigo181('5'), 'garcom') ->> 'resultado' = 'avisado', '4. o trigésimo chamado da mesma origem em dez minutos entra');
SELECT teste.conferir(public.mesa_chamar(teste.codigo181('6'), 'garcom') ->> 'resultado' = 'muitos', '4. o seguinte não');
SELECT teste.conferir(public.mesa_situacao(teste.codigo181('6')) ->> 'garcom' IS NULL, '4. e a tela não diz que avisou');
RESET ROLE;
UPDATE public.chamados_da_mesa SET chamado_em = now() - interval '6 minutes' WHERE mesa = '5' AND tenant_id = :A;
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_chamar(teste.codigo181('5'), 'garcom') ->> 'resultado' = 'muitos', '4. nem para insistir');
RESET ROLE;
SELECT teste.conferir((SELECT vez = 1 AND chamado_em < now() FROM public.chamados_da_mesa WHERE mesa = '5' AND tenant_id = :A), '4. e o chamado de antes fica como estava');
SET LOCAL ROLE anon;
SELECT teste.visitante181('203.0.113.51');
SELECT teste.conferir(public.mesa_chamar(teste.codigo181('6'), 'garcom') ->> 'resultado' = 'avisado', '4. outra origem não paga por ela');
SELECT teste.visitante181('203.0.113.50');
SELECT teste.conferir(public.mesa_chamar(teste.codigo181('5', :B), 'garcom') ->> 'resultado' = 'avisado', '4. nem outra loja');
RESET ROLE;
INSERT INTO public.mesas (tenant_id, numero) SELECT :A, 'S' || n FROM generate_series(1, 60) n;
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_chamar(teste.codigo181('7'), 'garcom') ->> 'resultado' = 'avisado', '4. o limite cresce com o salão: 64 mesas no mesmo Wi-Fi podem chamar');
SELECT set_config('request.headers', '', true);
SELECT teste.conferir(public.mesa_chamar(teste.codigo181('Varanda'), 'garcom') ->> 'resultado' = 'avisado', '4. sem o cabeçalho de origem o limite não age');
RESET ROLE;
UPDATE public.mesa_qr_origens SET criado_em = now() - interval '61 minutes';
DELETE FROM public.chamados_da_mesa;
SELECT teste.visitante181('203.0.113.50');
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_chamar(teste.codigo181('5'), 'garcom') ->> 'resultado' = 'avisado', '4. passada a janela, a origem volta a chamar');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) FROM public.mesa_qr_origens) = 1, '4. e o que passou de uma hora foi apagado');
ROLLBACK;

-- ── 5. Pedir a conta ───────────────────────────────────────────────
BEGIN;
SELECT teste.loja_ligada181();
CREATE TEMP TABLE r181 (etapa text, v jsonb);
GRANT ALL ON r181 TO anon, authenticated;
SELECT teste.comanda181('c181-5', '05');
CREATE TEMP TABLE antes181 AS SELECT to_jsonb(c) AS comanda FROM public.pending c WHERE c.id = 'c181-5';
SELECT teste.visitante181();
SET LOCAL ROLE anon;
INSERT INTO r181 SELECT 'conta', public.mesa_chamar(teste.codigo181('5'), 'conta');
SELECT teste.conferir((SELECT v ->> 'resultado' = 'avisado' AND v #>> '{situacao,conta,estado}' = 'esperando' AND v #> '{situacao,conta,de_novo_em}' = 'null'::jsonb
                          AND v #> '{situacao,garcom}' = 'null'::jsonb
                          AND v::text NOT LIKE '%c181-5%' AND v::text NOT LIKE '%Secreto%' AND v::text NOT LIKE '%Chope%' AND v::text NOT LIKE '%Gabi%'
                         FROM r181 WHERE etapa = 'conta'), '5. a conta é pedida, sem comanda, cliente, item, total nem funcionário na resposta');
INSERT INTO r181 SELECT 'conta de novo', public.mesa_chamar(teste.codigo181('5'), 'conta');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(comanda_id = 'c181-5' AND tenant_id = :A AND origem = 'cliente' AND pedido_por = 'O cliente' AND pedido_por_id IS NULL
                          AND itens_no_pedido = '{"u1": 2}'::jsonb AND encerrado_em IS NULL) FROM public.pedidos_de_conta),
  '5. uma linha só em pedidos_de_conta, com origem cliente e o que estava na comanda, na mesa escrita como 05');
SELECT teste.conferir((SELECT v ->> 'resultado' = 'ja_avisado' FROM r181 WHERE etapa = 'conta de novo') AND (SELECT count(*) FROM public.chamados_da_mesa) = 0, '5. repetir não abre outro pedido nem chamado');
SELECT teste.conferir((SELECT comanda FROM antes181) = (SELECT to_jsonb(c) FROM public.pending c WHERE c.id = 'c181-5'), '5. a comanda não mudou em nada');
-- A conta de uma comanda está na lista do caixa até alguém responder: não tem hora para insistir.
UPDATE public.pedidos_de_conta SET pedido_em = now() - interval '110 minutes';
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_chamar(teste.codigo181('5'), 'conta') ->> 'resultado' = 'ja_avisado'
  AND public.mesa_chamar(teste.codigo181('5'), 'garcom') ->> 'resultado' = 'avisado', '5. demorou? o pedido continua na lista do caixa, e o caminho é chamar o garçom');
RESET ROLE;
DELETE FROM public.chamados_da_mesa;
-- Entregue pelo caixa: a mesa sabe. Paga: a mesa volta ao começo.
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario181('caixa', :A, 'c1810000-0000-0000-0000-000000000002');
SELECT public.encerrar_pedido_de_conta((SELECT id FROM public.pedidos_de_conta), 'entregue');
SELECT teste.visitante181();
SET LOCAL ROLE anon;
INSERT INTO r181 SELECT 'entregue', public.mesa_chamar(teste.codigo181('5'), 'conta');
SELECT teste.conferir((SELECT v ->> 'resultado' = 'aguarde' AND v #>> '{situacao,conta,estado}' = 'atendido' AND (v #>> '{situacao,conta,de_novo_em}')::int = 120 AND v::text NOT LIKE '%Caio%'
                         FROM r181 WHERE etapa = 'entregue'), '5. o caixa marcou Conta entregue, a mesa vê, e não dá para pedir de novo na hora');
RESET ROLE;
UPDATE public.pedidos_de_conta SET desfecho = 'cancelado';
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_situacao(teste.codigo181('5')) #>> '{conta,estado}' = 'cancelado', '5. cancelado pela equipe, a mesa também fica sabendo');
RESET ROLE;
UPDATE public.pedidos_de_conta SET origem = 'equipe', pedido_por = 'Gabi';
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_situacao(teste.codigo181('5')) ->> 'conta' IS NULL, '5. mas o que a equipe pediu e ela mesma cancelou não aparece para quem não pediu nada');
RESET ROLE;
UPDATE public.pedidos_de_conta SET origem = 'cliente', pedido_por = 'O cliente', desfecho = 'comanda_fechada';
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_situacao(teste.codigo181('5')) ->> 'conta' IS NULL, '5. e o pedido que a faxina fechou não é conta vista por ninguém');
RESET ROLE;
DELETE FROM public.pending WHERE id = 'c181-5';
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_situacao(teste.codigo181('5')) ->> 'conta' IS NULL, '5. comanda paga: o próximo cliente não vê o pedido do anterior');
INSERT INTO r181 SELECT 'sem pedido', public.mesa_chamar(teste.codigo181('5'), 'conta');
SELECT teste.conferir((SELECT v ->> 'resultado' = 'sem_pedido' FROM r181 WHERE etapa = 'sem pedido'), '5. mesa sem comanda aberta não tem conta para pedir');
RESET ROLE;
-- O que não conta como comanda da mesa.
SELECT teste.comanda181('c181-v', '5', '[]');
SELECT teste.comanda181('c181-x', '5', '[{"uid":"ux","name":"Chope","price":12,"qty":1,"cancelado":true}]');
SELECT teste.comanda181('c181-l', '5', '{"a": 1}');
SELECT teste.comanda181('c181-f', '5', p_status => 'closed');
SELECT teste.comanda181('c181-d', '5', p_autor => 'delivery');
SELECT teste.comanda181('c181-b', '5', p_tenant => :B);
SELECT teste.comanda181('c181-m', '55');
SELECT teste.comanda181('c181-n', NULL);
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_chamar(teste.codigo181('5'), 'conta') ->> 'resultado' = 'sem_pedido',
  '5. vazia, só com item cancelado, com lixo, fechada, do delivery, de outra loja, da mesa 55 e sem mesa não são a conta da 5');
RESET ROLE;
SELECT teste.comanda181('c181-1', 'Mesa 5');
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_chamar(teste.codigo181('5'), 'conta') ->> 'resultado' = 'avisado', '5. com uma comanda de verdade entre as vazias, é dela a conta');
RESET ROLE;
SELECT teste.conferir((SELECT array_agg(comanda_id) = ARRAY['c181-1'] FROM public.pedidos_de_conta WHERE encerrado_em IS NULL AND tenant_id = :A), '5. a escrita Mesa 5 também é a mesa 5');
SELECT teste.conferir((SELECT count(*) FROM public.pedidos_de_conta WHERE tenant_id = :B) = 0, '5. e a da loja B não foi tocada');
ROLLBACK;

-- Como a equipe escreve a mesa.
BEGIN;
SELECT teste.loja_ligada181();
SELECT teste.visitante181();
SELECT teste.conferir((SELECT bool_and(public.mesa_normalizada(t) = n) FROM (VALUES ('5', '5'), ('05', '5'), (' 5 ', '5'), ('Mesa 5', '5'), ('MESA 05', '5'), ('mesa5', '5'), ('mesa nº 5', '5'),
    ('Mesa n. 05', '5'), ('mesa: 5', '5'), ('0', '0'), ('000', '0'), ('Varanda', 'varanda'), ('mesa varanda', 'varanda'), ('Mesa Norte', 'norte'), ('Mesa', 'mesa'), ('Área  Externa', 'area externa'),
    ('5A', '5a'), ('', ''), (NULL, '')) v(t, n)), '5. 5, 05, Mesa 5 e mesa nº 5 são a mesma mesa, e Mesa Norte não perde letra');
SELECT teste.comanda181('c181-va', 'mesa varanda');
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_chamar(teste.codigo181('Varanda'), 'conta') ->> 'resultado' = 'avisado', '5. vale para a mesa com nome');
RESET ROLE;
ROLLBACK;

-- Mais de uma comanda, e a mesa escrita de um jeito que serve para duas.
BEGIN;
SELECT teste.loja_ligada181();
SELECT teste.visitante181();
SELECT teste.comanda181('c181-1', '5');
SELECT teste.comanda181('c181-2', '05');
SET LOCAL ROLE anon;
SELECT teste.conferir((SELECT r #>> '{situacao,conta,estado}' = 'esperando' AND r #> '{situacao,conta,de_novo_em}' = '300'::jsonb AND r::text NOT LIKE '%c181-%'
                         FROM public.mesa_chamar(teste.codigo181('5'), 'conta') r), '5. com duas comandas na mesa o pedido também é aceito, sem dizer quais são');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) FROM public.pedidos_de_conta) = 0
  AND (SELECT count(*) = 1 AND bool_and(motivo = 'conta' AND mesa = '5' AND comandas @> '["c181-1", "c181-2"]' AND jsonb_array_length(comandas) = 2) FROM public.chamados_da_mesa),
  '5. mas o banco não adivinha qual: vira chamado do garçom com o motivo conta, e guarda de quais comandas é');
-- Uma foi paga, ninguém respondeu, e a mesa insiste: o mesmo aviso, e não um segundo pedido.
UPDATE public.chamados_da_mesa SET chamado_em = now() - interval '6 minutes';
UPDATE public.pending SET status = 'closed' WHERE id = 'c181-1';
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_situacao(teste.codigo181('5')) #> '{conta,de_novo_em}' = '0'::jsonb AND public.mesa_chamar(teste.codigo181('5'), 'conta') ->> 'resultado' = 'avisado',
  '5. sem resposta, a mesa também insiste na conta');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) FROM public.pedidos_de_conta) = 0 AND (SELECT count(*) = 1 AND bool_and(vez = 2 AND chamado_em = now() AND comandas = '["c181-2"]') FROM public.chamados_da_mesa),
  '5. renova o chamado aberto, com a comanda que sobrou, em vez de abrir um pedido ao lado dele');
UPDATE public.chamados_da_mesa SET atendido_em = now();
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_situacao(teste.codigo181('5')) #>> '{conta,estado}' = 'atendido' AND public.mesa_situacao(teste.codigo181('5')) ->> 'garcom' IS NULL,
  '5. atendido, a mesa vê na conta, e não em chamar o garçom');
RESET ROLE;
DELETE FROM public.pending;
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_situacao(teste.codigo181('5')) ->> 'conta' IS NULL, '5. pagas as duas, o cliente seguinte não vê a conta que o anterior pediu');
RESET ROLE;
UPDATE public.chamados_da_mesa SET atendido_em = NULL, chamado_em = now() - interval '40 minutes';
SELECT teste.comanda181('c181-9', '5');
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_situacao(teste.codigo181('5')) ->> 'conta' IS NULL, '5. nem depois de fazer o próprio pedido, com o chamado do anterior sem resposta');
SELECT teste.conferir(public.mesa_chamar(teste.codigo181('5'), 'conta') ->> 'resultado' = 'avisado', '5. e a conta dele');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(comanda_id = 'c181-9') FROM public.pedidos_de_conta), '5. vai direto na comanda dele');
SELECT teste.conferir((SELECT count(*) FROM public.chamados_da_mesa WHERE comandas ? 'c181-9') = 0, '5. sem entrar no chamado do anterior');
DELETE FROM public.pedidos_de_conta;
DELETE FROM public.pending;
DELETE FROM public.chamados_da_mesa;
INSERT INTO public.mesas (tenant_id, numero) VALUES (:A, '05');
SELECT teste.como_funcionario181('gerente', :A, 'c1810000-0000-0000-0000-000000000003');
SELECT public.codigos_das_mesas();
SELECT teste.visitante181();
SELECT teste.comanda181('c181-1', '05');
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_chamar(teste.codigo181('5'), 'conta') ->> 'resultado' = 'sem_pedido', '5. com as mesas 5 e 05 cadastradas, a comanda da 05 não é da 5');
SELECT teste.conferir(public.mesa_chamar(teste.codigo181('05'), 'conta') ->> 'resultado' = 'avisado', '5. e é da 05');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) FROM public.pedidos_de_conta WHERE comanda_id = 'c181-1') = 1, '5. direto na comanda dela');
DELETE FROM public.pedidos_de_conta;
DELETE FROM public.pending;
SELECT teste.comanda181('c181-3', 'Mesa 5');
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_chamar(teste.codigo181('5'), 'conta') ->> 'resultado' = 'avisado' , '5. escrita Mesa 5, que serve para as duas, o pedido é aceito');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) FROM public.pedidos_de_conta) = 0 AND (SELECT count(*) FROM public.chamados_da_mesa WHERE motivo = 'conta' AND mesa = '5') = 1, '5. como chamado, para o garçom conferir na mesa');
ROLLBACK;

-- O pedido de uma comanda não responde pelas outras da mesa. `pede181` é o toque da
-- equipe (a garçom Gabi) na comanda; `cliente181` é o do cliente na página.
CREATE OR REPLACE FUNCTION teste.pede181(p_comanda text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v jsonb;
BEGIN
  PERFORM teste.como_funcionario181('garcom', 'aaaaaaaa-0000-0000-0000-000000000001', 'c1810000-0000-0000-0000-000000000001');
  SET LOCAL ROLE authenticated;
  v := public.pedir_conta(p_comanda);
  RESET ROLE;
  RETURN v;
END $$;
CREATE OR REPLACE FUNCTION teste.cliente181(p_o_que text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v jsonb;
BEGIN
  PERFORM teste.visitante181();
  SET LOCAL ROLE anon;
  IF p_o_que IS NULL THEN v := public.mesa_situacao(teste.codigo181('5'));
  ELSE v := public.mesa_chamar(teste.codigo181('5'), p_o_que); END IF;
  RESET ROLE;
  RETURN v;
END $$;
BEGIN;
SELECT teste.loja_ligada181();
SELECT teste.comanda181('c181-1', '5');
SELECT teste.comanda181('c181-2', '05');
SELECT teste.pede181('c181-1');
SELECT teste.conferir(teste.cliente181() = '{"atendendo": true, "garcom": null, "conta": null}'::jsonb,
  '5. a garçom pediu a conta de uma das duas: quem está na outra não lê que a dela foi pedida');
CREATE TEMP TABLE outra181 AS SELECT teste.cliente181('conta') AS v;
SELECT teste.conferir((SELECT v ->> 'resultado' = 'avisado' AND v #> '{situacao,conta,de_novo_em}' = '300'::jsonb FROM outra181), '5. e pede a dela, que chega à equipe');
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(motivo = 'conta' AND comandas = '["c181-2"]') FROM public.chamados_da_mesa) AND (SELECT count(*) FROM public.pedidos_de_conta) = 1,
  '5. como chamado, só com a comanda que ainda não pediu, e sem abrir outro pedido');
SELECT teste.conferir((SELECT array_agg(k ORDER BY k) = ARRAY['resultado', 'situacao'] FROM outra181, jsonb_object_keys(v) k)
  AND (SELECT array_agg(k ORDER BY k) = ARRAY['de_novo_em', 'estado', 'hora'] FROM outra181, jsonb_object_keys(v #> '{situacao,conta}') k)
  AND (SELECT v::text NOT LIKE '%c181-%' FROM outra181), '5. e a resposta não diz quantas comandas a mesa tem');
-- Ninguém respondeu, e a equipe pede a de quem chamou também: insistir continua valendo.
UPDATE public.chamados_da_mesa SET chamado_em = now() - interval '6 minutes', esperando_desde = now() - interval '6 minutes';
UPDATE public.pedidos_de_conta SET pedido_em = now() - interval '1 minute';
SELECT teste.conferir(teste.cliente181() #> '{conta,de_novo_em}' = '0'::jsonb, '5. o pedido da equipe não trava o chamado que a mesa já abriu');
SELECT teste.pede181('c181-2');
SELECT teste.conferir(teste.cliente181() #> '{conta,de_novo_em}' = '0'::jsonb AND teste.cliente181('conta') ->> 'resultado' = 'avisado', '5. nem quando ela pede a conta de todas: a mesa insiste');
SELECT teste.conferir((SELECT vez = 2 AND comandas @> '["c181-1", "c181-2"]' AND esperando_desde = now() - interval '6 minutes' FROM public.chamados_da_mesa),
  '5. no mesmo chamado, que continua sendo de comandas abertas e contando a espera desde o primeiro toque');
ROLLBACK;

-- O chamado de conta é da mesa inteira: quem chega com outra comanda depois dele espera
-- como os outros, e entra na insistência.
BEGIN;
SELECT teste.loja_ligada181();
SELECT teste.comanda181('c181-1', '5');
SELECT teste.comanda181('c181-2', '5');
SELECT teste.pede181('c181-1');
SELECT teste.cliente181('conta');
SELECT teste.comanda181('c181-3', '5');
SELECT teste.conferir(teste.cliente181() #>> '{conta,estado}' = 'esperando' AND teste.cliente181() #> '{conta,de_novo_em}' = '300'::jsonb AND teste.cliente181('conta') ->> 'resultado' = 'ja_avisado',
  '5. o chamado de conta é da mesa inteira: a comanda que chega depois dele vê a conta pedida, e espera');
UPDATE public.chamados_da_mesa SET chamado_em = now() - interval '5 minutes';
SELECT teste.conferir(teste.cliente181('conta') ->> 'resultado' = 'avisado', '5. por cinco minutos, e a mesa insiste');
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(vez = 2 AND comandas @> '["c181-2", "c181-3"]' AND jsonb_array_length(comandas) = 2) FROM public.chamados_da_mesa), '5. com a comanda nova junto');
UPDATE public.chamados_da_mesa SET atendido_em = now(), comandas = '["c181-2"]';
SELECT teste.conferir(teste.cliente181() #>> '{conta,estado}' = 'atendido' AND teste.cliente181('conta') ->> 'resultado' = 'aguarde', '5. depois do Já vou, também vale para ela');
UPDATE public.chamados_da_mesa SET atendido_em = now() - interval '2 minutes';
SELECT teste.conferir(teste.cliente181('conta') ->> 'resultado' = 'avisado', '5. por dois minutos');
SELECT teste.conferir((SELECT comandas @> '["c181-2", "c181-3"]' FROM public.chamados_da_mesa), '5. e o pedido novo também a inclui');
ROLLBACK;

BEGIN;
SELECT teste.loja_ligada181();
SELECT teste.comanda181('c181-1', '5');
SELECT teste.conferir(teste.cliente181('conta') ->> 'resultado' = 'avisado' AND teste.cliente181() #>> '{conta,estado}' = 'esperando', '5. o cliente pediu com uma comanda na mesa');
SELECT teste.comanda181('c181-2', '5');
SELECT teste.conferir(teste.cliente181() ->> 'conta' IS NULL, '5. chegou a segunda: a conta dela não foi pedida, e o botão está livre');
SELECT teste.conferir(teste.cliente181('conta') ->> 'resultado' = 'avisado', '5. e o pedido dela entra');
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(comandas = '["c181-2"]') FROM public.chamados_da_mesa) AND (SELECT count(*) FROM public.pedidos_de_conta) = 1, '5. sem mexer no da primeira');
ROLLBACK;

BEGIN;
SELECT teste.loja_ligada181();
SELECT teste.comanda181('c181-1', '5');
SELECT teste.comanda181('c181-2', '5');
SELECT teste.comanda181('c181-v', '5', '[]');
SELECT teste.pede181('c181-1');
UPDATE public.pedidos_de_conta SET encerrado_em = now() - interval '10 seconds', desfecho = 'entregue';
SELECT teste.conferir(teste.cliente181() ->> 'conta' IS NULL, '5. entregue a primeira, quem ainda não pediu não lê que a dela foi vista');
SELECT teste.conferir(teste.cliente181('conta') ->> 'resultado' = 'avisado', '5. nem espera os dois minutos dela');
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(comandas = '["c181-2"]') FROM public.chamados_da_mesa), '5. e o chamado é só da que falta');
DELETE FROM public.chamados_da_mesa;
-- Todas pediram: aí sim é a situação da mesa. A comanda vazia não conta.
SELECT teste.pede181('c181-2');
SELECT teste.conferir(teste.cliente181() #>> '{conta,estado}' = 'esperando' AND teste.cliente181() #> '{conta,de_novo_em}' = 'null'::jsonb AND teste.cliente181('conta') ->> 'resultado' = 'ja_avisado'
  AND (SELECT count(*) FROM public.chamados_da_mesa) = 0, '5. pedida a de todas, uma entregue e a outra na lista do caixa, a mesa lê que a conta foi pedida e o botão trava');
UPDATE public.pedidos_de_conta SET encerrado_em = now() - interval '30 seconds', desfecho = 'entregue' WHERE encerrado_em IS NULL;
SELECT teste.conferir(teste.cliente181() #>> '{conta,estado}' = 'atendido' AND teste.cliente181('conta') ->> 'resultado' = 'aguarde', '5. entregues as duas, a mesa vê e espera o intervalo');
UPDATE public.pedidos_de_conta SET encerrado_em = now() - interval '3 minutes';
SELECT teste.conferir(teste.cliente181('conta') ->> 'resultado' = 'avisado', '5. passado ele, a mesa pode pedir de novo');
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(jsonb_array_length(comandas) = 2) FROM public.chamados_da_mesa), '5. e o chamado vale para as duas');
DELETE FROM public.chamados_da_mesa;
-- O que a equipe pediu e ela mesma cancelou é comanda que não pediu.
UPDATE public.pedidos_de_conta SET desfecho = 'cancelado' WHERE comanda_id = 'c181-2';
SELECT teste.conferir(teste.cliente181() ->> 'conta' IS NULL AND teste.cliente181('conta') ->> 'resultado' = 'avisado', '5. a que a equipe cancelou volta a poder ser pedida');
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(comandas = '["c181-2"]') FROM public.chamados_da_mesa), '5. só ela');
ROLLBACK;

-- A conta que o cliente pediu e a equipe cancelou só responde pela mesa enquanto não há
-- outra pedida: senão quem foi cancelado leria que a conta dele vem vindo.
BEGIN;
SELECT teste.loja_ligada181();
SELECT teste.comanda181('c181-1', '5');
SELECT teste.conferir(teste.cliente181('conta') ->> 'resultado' = 'avisado', '5. o cliente pediu a conta da primeira');
UPDATE public.pedidos_de_conta SET encerrado_em = now() - interval '5 minutes', desfecho = 'cancelado';
SELECT teste.conferir(teste.cliente181() #>> '{conta,estado}' = 'cancelado', '5. a equipe cancelou, e com ela só na mesa a página diz isso');
SELECT teste.comanda181('c181-2', '5');
SAVEPOINT sem_pedido;
SELECT teste.conferir(teste.cliente181('conta') ->> 'resultado' = 'avisado', '5. chegou outra comanda, que não pediu: quem foi cancelado pede de novo');
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(comandas @> '["c181-1", "c181-2"]' AND jsonb_array_length(comandas) = 2) FROM public.chamados_da_mesa), '5. e o chamado leva a comanda dele também');
ROLLBACK TO SAVEPOINT sem_pedido;
SELECT teste.pede181('c181-2');
SELECT teste.conferir(teste.cliente181() ->> 'conta' IS NULL, '5. chegou outra comanda e a conta dela foi pedida: quem foi cancelado não lê que a dele vem vindo');
SELECT teste.conferir(teste.cliente181('conta') ->> 'resultado' = 'avisado', '5. e pode pedir de novo na hora');
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(comandas = '["c181-1"]') FROM public.chamados_da_mesa), '5. com o chamado só da cancelada');
ROLLBACK;

-- ── 6. A equipe depois do cliente ──────────────────────────────────
BEGIN;
SELECT teste.loja_ligada181();
CREATE TEMP TABLE r181 (etapa text, v jsonb);
GRANT ALL ON r181 TO anon, authenticated;
SELECT teste.comanda181('c181-5', '5');
SELECT teste.visitante181();
SET LOCAL ROLE anon;
SELECT public.mesa_chamar(teste.codigo181('5'), 'conta');
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario181('garcom', :A, 'c1810000-0000-0000-0000-000000000001');
INSERT INTO r181 SELECT 'garcom', public.pedir_conta('c181-5');
SELECT teste.conferir((SELECT v ->> 'pedido_por' = 'O cliente' AND v ->> 'origem' = 'cliente' FROM r181 WHERE etapa = 'garcom'), '6. a garçom que pede depois recebe o pedido do cliente, e a resposta diz de quem foi');
SELECT public.encerrar_pedido_de_conta((SELECT (v ->> 'id')::uuid FROM r181 WHERE etapa = 'garcom'), 'cancelado');
INSERT INTO r181 SELECT 'equipe', public.pedir_conta('c181-5');
SELECT teste.conferir((SELECT v ->> 'pedido_por' = 'Gabi' AND v ->> 'origem' = 'equipe' AND v -> 'itens_no_pedido' = '{"u1": 2}'::jsonb FROM r181 WHERE etapa = 'equipe'), '6. e a equipe pede na hora, sem o intervalo do cliente');
SELECT teste.conferir(teste.recusa181('SELECT public.pedir_conta(''nao-existe-181'')') = 'P0002 Esta comanda não está mais aberta no caixa.', '6. com as recusas de sempre');
SELECT teste.visitante181();
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_chamar(teste.codigo181('5'), 'conta') ->> 'resultado' = 'ja_avisado', '6. o cliente que toca depois da garçom vê que a conta já foi pedida');
RESET ROLE;
ROLLBACK;

-- ── 7. Atender ─────────────────────────────────────────────────────
BEGIN;
SELECT teste.loja_ligada181();
CREATE TEMP TABLE r181 (etapa text, v jsonb);
GRANT ALL ON r181 TO anon, authenticated;
SELECT teste.visitante181();
SET LOCAL ROLE anon;
SELECT public.mesa_chamar(teste.codigo181('5'), 'garcom');
SELECT public.mesa_chamar(teste.codigo181('6'), 'garcom');
SELECT public.mesa_chamar(teste.codigo181('5', :B), 'garcom');
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario181('garcom', :A, 'c1810000-0000-0000-0000-000000000001');
SELECT teste.conferir((SELECT array_agg(mesa ORDER BY mesa) FROM public.chamados_da_mesa) = ARRAY['5', '6'], '7. a garçom vê os chamados da loja dela, e só eles');
INSERT INTO r181 SELECT 'atendeu', public.atender_chamado_da_mesa(id, vez) FROM public.chamados_da_mesa WHERE mesa = '5';
SELECT teste.conferir((SELECT v ->> 'mesa' = '5' AND v ->> 'motivo' = 'garcom' AND (v ->> 'atendido_em')::timestamptz = now() FROM r181 WHERE etapa = 'atendeu')
  AND (SELECT atendido_por = 'Gabi' AND atendido_por_id = 18101 FROM public.chamados_da_mesa WHERE mesa = '5'), '7. um toque atende, e fica quem foi');
SELECT teste.como_funcionario181('caixa', :A, 'c1810000-0000-0000-0000-000000000002');
INSERT INTO r181 SELECT 'depois', public.atender_chamado_da_mesa(id, vez) FROM public.chamados_da_mesa WHERE mesa = '5';
SELECT teste.conferir((SELECT atendido_por = 'Gabi' FROM public.chamados_da_mesa WHERE mesa = '5'), '7. o segundo a tocar não troca o nome de quem atendeu primeiro');
RESET ROLE;
UPDATE public.chamados_da_mesa SET atendido_em = now() - interval '3 minutes' WHERE mesa = '5';
SELECT teste.visitante181();
SET LOCAL ROLE anon;
SELECT public.mesa_chamar(teste.codigo181('5'), 'garcom');
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario181('caixa', :A, 'c1810000-0000-0000-0000-000000000002');
INSERT INTO r181 SELECT 'atrasado', public.atender_chamado_da_mesa(id, 1) FROM public.chamados_da_mesa WHERE mesa = '5';
SELECT teste.conferir((SELECT atendido_em IS NULL AND vez = 2 FROM public.chamados_da_mesa WHERE mesa = '5') AND (SELECT v ->> 'atendido_em' IS NULL AND (v ->> 'vez')::int = 2 FROM r181 WHERE etapa = 'atrasado'),
  '7. a tela atrasada, tocando no chamado antigo, não encerra o novo, e recebe o novo');
SELECT teste.conferir((SELECT v ? 'comandas' AND v ? 'esperando_desde' FROM r181 WHERE etapa = 'atrasado'), '7. com as comandas da conta, que a tela usa para tirar a mesa que já pagou, e desde quando a mesa espera');
RESET ROLE;
UPDATE public.chamados_da_mesa SET chamado_em = now() - interval '2 hours' WHERE mesa = '5' AND tenant_id = :A;
SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT array_agg(mesa) FROM public.chamados_da_mesa) = ARRAY['6'], '7. o chamado vencido não chega à equipe, tenha o aparelho a hora que tiver');
SELECT teste.conferir(teste.recusa181($$UPDATE public.chamados_da_mesa SET atendido_em = now()$$) LIKE '42501%' AND teste.recusa181('DELETE FROM public.chamados_da_mesa') LIKE '42501%'
  AND teste.recusa181($$INSERT INTO public.chamados_da_mesa (mesa, motivo) VALUES ('7', 'garcom')$$) LIKE '42501%', '7. ninguém da equipe grava direto na tabela');
SELECT teste.como_funcionario181('gerente', :B, 'c1810000-0000-0000-0000-000000000006');
SELECT teste.conferir((SELECT count(*) FROM public.chamados_da_mesa) = 1, '7. a B só vê o dela');
RESET ROLE;
CREATE TEMP TABLE alvo181 AS SELECT id FROM public.chamados_da_mesa WHERE tenant_id = :A AND mesa = '6';
GRANT SELECT ON alvo181 TO authenticated;
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa181('SELECT public.atender_chamado_da_mesa((SELECT id FROM alvo181), 1)') = 'P0002 Este chamado não está mais na lista. Atualize a tela.'
  AND teste.recusa181('SELECT public.atender_chamado_da_mesa(gen_random_uuid(), 1)') LIKE 'P0002%' AND teste.recusa181('SELECT public.atender_chamado_da_mesa(NULL, NULL)') LIKE 'P0002%',
  '7. nem atende o da A sabendo o id, que responde como se não existisse');
SELECT teste.como_funcionario181('garcom', :A, 'c1810000-0000-0000-0000-000000000005');
SELECT teste.conferir(teste.recusa181('SELECT public.atender_chamado_da_mesa((SELECT id FROM alvo181), 1)') LIKE '42501%', '7. o garçom desligado não atende');
RESET ROLE;
UPDATE public.users SET permissions = '{"palm": false}' WHERE id = 18101;
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario181('garcom', :A, 'c1810000-0000-0000-0000-000000000001');
SELECT teste.conferir(teste.recusa181('SELECT public.atender_chamado_da_mesa((SELECT id FROM alvo181), 1)') LIKE '42501 Seu usuário não tem permissão para tirar pedidos.%', '7. nem quem não tira pedidos nem tem a Frente de Caixa');
RESET ROLE;
UPDATE public.assinaturas SET status = 'bloqueado', data_vencimento = current_date - 60 WHERE tenant_id = :A;
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario181('admin', :A, 'c1810000-0000-0000-0000-000000000004');
SELECT teste.conferir((SELECT count(*) FROM public.chamados_da_mesa) = 0 AND teste.recusa181('SELECT public.atender_chamado_da_mesa((SELECT id FROM alvo181), 1)') = '42501 O estabelecimento está bloqueado pela mensalidade.',
  '7. com a mensalidade bloqueada a lista some e ninguém atende');
RESET ROLE;
SELECT teste.conferir((SELECT atendido_em IS NULL FROM public.chamados_da_mesa WHERE id = (SELECT id FROM alvo181)), '7. nenhuma das recusas mexeu no chamado');
ROLLBACK;

-- ── 8. O que o visitante alcança ───────────────────────────────────
-- As funções do pedido pela mesa (20270501) são do cenário 190.
BEGIN;
SELECT teste.loja_ligada181();
SELECT teste.visitante181();
SELECT teste.conferir((SELECT array_agg(p.proname::text ORDER BY p.proname) FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname ~ 'mesa|qr|chamado|cardapio_do_salao|item_ativo|registrar_pedido_de_conta'
    AND has_function_privilege('anon', p.oid, 'EXECUTE') AND p.proname NOT IN ('limpar_reserva_mesa') AND p.proname !~ 'pedido_(da|pela)_mesa|mesa_pedir|mesa_meus_pedidos')
  = ARRAY['mesa_chamar', 'mesa_publica', 'mesa_situacao'], '8. das funções desta rodada, o visitante só chama as três da página');
SELECT teste.conferir((SELECT array_agg(p.proname::text ORDER BY p.proname) FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname ~ 'mesa|qr|chamado|cardapio_do_salao|item_ativo|registrar_pedido_de_conta'
    AND has_function_privilege('authenticated', p.oid, 'EXECUTE') AND p.proname NOT IN ('limpar_reserva_mesa') AND p.proname !~ 'pedido_(da|pela)_mesa|mesa_pedir|mesa_meus_pedidos')
  = ARRAY['atender_chamado_da_mesa', 'codigos_das_mesas', 'mesa_chamar', 'mesa_publica', 'mesa_situacao', 'previa_do_cardapio_da_mesa', 'salvar_qr_da_mesa', 'trocar_codigo_da_mesa'],
  '8. e quem está logado, essas e as cinco da equipe');
SET LOCAL ROLE anon;
SELECT teste.conferir((SELECT bool_and(teste.recusa181('SELECT * FROM public.' || t) LIKE '42501%') FROM unnest(ARRAY['mesa_qr_config', 'mesa_qr_codigos', 'mesa_qr_origens', 'chamados_da_mesa', 'pedidos_de_conta']) t),
  '8. nenhuma tabela fica aberta para o visitante');
SELECT teste.conferir((SELECT bool_and(teste.recusa181(f) LIKE '42501%') FROM unnest(ARRAY[
    'SELECT public.salvar_qr_da_mesa(true, NULL)', 'SELECT public.codigos_das_mesas()', 'SELECT public.trocar_codigo_da_mesa(''5'')', 'SELECT public.previa_do_cardapio_da_mesa()',
    'SELECT public.atender_chamado_da_mesa(gen_random_uuid(), 1)', 'SELECT public.situacao_da_mesa(gen_random_uuid(), ''5'')', 'SELECT public.cardapio_do_salao(gen_random_uuid(), NULL)',
    'SELECT * FROM public.mesa_do_codigo(''x'')', 'SELECT * FROM public.comandas_da_mesa(gen_random_uuid(), ''5'')',
    'SELECT public.registrar_pedido_de_conta(gen_random_uuid(), ''x'', ''equipe'', ''Eu'', NULL)']) f),
  '8. nem chama o que é da equipe ou de dentro do banco');
-- Logado em outra loja (o dono da B jantando na A): a página é a do código.
RESET ROLE;
SELECT teste.comanda181('c181-b', '5', p_tenant => :B);
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario181('gerente', :B, 'c1810000-0000-0000-0000-000000000006');
SELECT teste.conferir(public.mesa_publica(teste.codigo181('5')) ->> 'nome' = 'Loja A' AND public.mesa_chamar(teste.codigo181('5'), 'conta') ->> 'resultado' = 'sem_pedido',
  '8. quem está logado em outra loja vê a da mesa, e a comanda da loja dele não entra na conta');
SELECT teste.conferir((SELECT count(*) FROM public.pedidos_de_conta) = 0, '8. nem ganha pedido de conta na loja dele');
RESET ROLE;
ROLLBACK;

-- ── 9. A venda não depende disto, e o tempo real ───────────────────
BEGIN;
SELECT teste.loja_ligada181();
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM pg_constraint WHERE contype = 'f' AND confrelid = 'public.pending'::regclass
                                     AND conrelid IN ('public.chamados_da_mesa'::regclass, 'public.mesa_qr_codigos'::regclass, 'public.mesa_qr_config'::regclass, 'public.pedidos_de_conta'::regclass))
  AND NOT EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_proc f ON f.oid = t.tgfoid WHERE t.tgrelid IN ('public.pending'::regclass, 'public.mesas'::regclass) AND NOT t.tgisinternal
                     AND pg_get_functiondef(f.oid) ~* 'chamados_da_mesa|mesa_qr'), '9. nem chave estrangeira para pending nem gatilho em pending ou em mesas');
SELECT teste.conferir(EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.chamados_da_mesa'::regclass AND tgname = 'gm_transmitir' AND NOT tgisinternal)
  AND EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'chamados_da_mesa')
  AND NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename IN ('mesa_qr_codigos', 'mesa_qr_config', 'mesa_qr_origens')),
  '9. o chamado chega aos outros aparelhos nos dois modos do tempo real, e o código e a configuração nunca passam por ele');
SELECT teste.conferir((SELECT array_agg(a.attname::text ORDER BY a.attname) FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
                        WHERE i.indrelid = 'public.chamados_da_mesa'::regclass AND i.indisprimary) = ARRAY['id'], '9. a chave do chamado é só o id: a exclusão que passa pelo tempo real não leva mesa nem loja');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"role": "authenticated", "app_metadata": {"gastro_role": "plataforma", "tenant_id": "null"}}', true);
SELECT teste.conferir((SELECT count(*) FROM public.chamados_da_mesa) = 0, '9. o Console da plataforma lê sem erro e não vê nada');
SELECT set_config('request.jwt.claims', '{"role": "authenticated", "app_metadata": {"gastro_role": "admin", "tenant_id": "abc"}}', true);
SELECT teste.conferir((SELECT count(*) FROM public.chamados_da_mesa) = 0 AND (SELECT count(*) FROM public.mesa_qr_config) = 0, '9. token com lixo no estabelecimento lê sem erro e não vê nada');
RESET ROLE;
ROLLBACK;

-- ── 10. Quem grava em mesas ────────────────────────────────────────
-- Excluir a mesa mata o QR Code impresso dela, e gravar direto na tabela não passava
-- por nenhuma conferência do cadastro: a gerente rebaixada, ou desligada, matava todos
-- enquanto o token antigo valia. As três regras são as da 20270331.
-- Executa como a pessoa e desfaz tudo. "passou: <linhas>" ou "SQLSTATE mensagem".
CREATE OR REPLACE FUNCTION teste.tentar181(p_papel text, p_token jsonb, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_linhas integer;
BEGIN
  PERFORM set_config('request.jwt.claims', p_token::text, true);
  EXECUTE format('SET LOCAL ROLE %I', p_papel);
  EXECUTE p_sql;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  RAISE EXCEPTION USING ERRCODE = 'ZZ181', MESSAGE = v_linhas;
EXCEPTION
  WHEN SQLSTATE 'ZZ181' THEN RETURN 'passou: ' || SQLERRM;
  WHEN others THEN RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
CREATE OR REPLACE FUNCTION teste.token181(p_cargo text, p_n integer, p_tenant uuid DEFAULT 'aaaaaaaa-0000-0000-0000-000000000001') RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('sub', 'c1810000-0000-0000-0000-' || lpad(p_n::text, 12, '0'), 'role', 'authenticated', 'app_metadata', jsonb_build_object('gastro_role', p_cargo, 'tenant_id', p_tenant));
$$;
-- Quem age, e tudo o que o app faz na tabela: criar, mudar a capacidade, marcar
-- reservada, salvar o mapa inteiro (upsert), excluir e, no pagamento, tirar a reserva.
CREATE TABLE teste.quem181 (quem text, papel text, token jsonb, em_dia boolean);
INSERT INTO teste.quem181 VALUES
  ('gerente em dia', 'authenticated', teste.token181('gerente', 3), true),
  ('administradora em dia', 'authenticated', teste.token181('admin', 4), true),
  ('caixa em dia', 'authenticated', teste.token181('caixa', 2), true),
  ('garçom em dia', 'authenticated', teste.token181('garcom', 1), true),
  ('gerente de outra loja', 'authenticated', teste.token181('gerente', 6, 'bbbbbbbb-0000-0000-0000-000000000002'), true),
  ('super-admin', 'authenticated', teste.token181('plataforma', 8, NULL), true),
  ('servidor', 'service_role', '{"role": "service_role"}', true),
  ('visitante', 'anon', '{"role": "anon"}', true),
  ('gerente que virou garçom', 'authenticated', teste.token181('gerente', 7), false),
  ('gerente desligada', 'authenticated', teste.token181('gerente', 9), false),
  ('administradora que virou garçom', 'authenticated', teste.token181('admin', 7), false),
  ('login de gerente sem cadastro', 'authenticated', teste.token181('gerente', 99), false);
CREATE TABLE teste.faz181 (faz text, comando text);
INSERT INTO teste.faz181 VALUES
  ('criar', $$INSERT INTO public.mesas (tenant_id, numero, capacidade, posicao_x, posicao_y) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', '99', 4, 1, 1)$$),
  ('mudar', $$UPDATE public.mesas SET capacidade = 9 WHERE numero = '7'$$),
  ('reservar', $$UPDATE public.mesas SET status_manual = 'reservada' WHERE numero = '7'$$),
  ('salvar o mapa', $$INSERT INTO public.mesas (tenant_id, numero, capacidade, posicao_x) SELECT 'aaaaaaaa-0000-0000-0000-000000000001', n, 4, 2 FROM unnest(ARRAY['5', '6', '7', 'Varanda']) n
                       ON CONFLICT (tenant_id, numero) DO UPDATE SET capacidade = EXCLUDED.capacidade, posicao_x = EXCLUDED.posicao_x$$),
  ('excluir', $$DELETE FROM public.mesas WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$),
  ('tirar a reserva', $$SELECT public.limpar_reserva_mesa('6')$$);
CREATE OR REPLACE FUNCTION teste.rodada181() RETURNS TABLE (quem text, em_dia boolean, faz text, resultado text) LANGUAGE sql AS $$
  SELECT q.quem, q.em_dia, f.faz, teste.tentar181(q.papel, q.token, f.comando) FROM teste.quem181 q CROSS JOIN teste.faz181 f;
$$;
GRANT EXECUTE ON FUNCTION teste.tentar181(text, jsonb, text), teste.token181(text, integer, uuid) TO anon, authenticated;

BEGIN;
SELECT teste.loja_ligada181();
INSERT INTO auth.users (id, email) VALUES ('c1810000-0000-0000-0000-000000000008', 'kora181@teste.local'), ('c1810000-0000-0000-0000-000000000009', 'dora181@teste.local');
INSERT INTO public.users (id, auth_id, name, username, role, active, tenant_id) VALUES
  (18108, 'c1810000-0000-0000-0000-000000000008', 'Kora', 'kora181', 'plataforma', true, NULL),
  (18109, 'c1810000-0000-0000-0000-000000000009', 'Dora', 'dora181', 'gerente', false, :A);
CREATE TEMP TABLE hoje181 AS SELECT * FROM teste.rodada181();
SELECT teste.conferir((SELECT count(*) = 3 AND bool_and(permissive = 'RESTRICTIVE' AND roles = '{public}') AND array_agg(cmd ORDER BY cmd) = ARRAY['DELETE', 'INSERT', 'UPDATE']
                          AND bool_and(COALESCE(qual, with_check) = '(gestao_ativa_no_cadastro() OR (is_super_admin() IS TRUE))' AND COALESCE(with_check, qual) = COALESCE(qual, with_check)
                                       AND policyname = 'mesas_' || lower(cmd) || '_so_gestao_ativa')
                         FROM pg_policies WHERE schemaname = 'public' AND tablename = 'mesas' AND policyname LIKE '%so_gestao_ativa'), '10. mesas tem as três travas da 20270331, com o mesmo nome e a mesma guarda');
SELECT teste.conferir((SELECT bool_and(resultado ~ CASE faz WHEN 'salvar o mapa' THEN '^passou: 4$' WHEN 'excluir' THEN '^passou: 4$' ELSE '^passou: 1$' END) AND count(*) = 12
                         FROM hoje181 WHERE quem IN ('gerente em dia', 'administradora em dia')), '10. a gerente e a administradora em dia fazem tudo o que a tela de Mesas faz');
SELECT teste.conferir((SELECT bool_and(resultado !~ '^passou: [1-9]') AND count(*) = 20 FROM hoje181 WHERE NOT em_dia AND faz <> 'tirar a reserva'),
  '10. quem foi desligado, rebaixado ou não tem cadastro não cria, não muda, não salva o mapa e não exclui mesa, com o token antigo');
SELECT teste.conferir((SELECT resultado = 'passou: 1' FROM hoje181 WHERE quem = 'caixa em dia' AND faz = 'tirar a reserva'), '10. e o pagamento no caixa continua tirando a reserva da mesa');
-- O gerente rebaixado de verdade, sem desfazer: a mesa e o QR Code impresso continuam.
SET LOCAL ROLE authenticated;
SELECT teste.como_funcionario181('gerente', :A, 'c1810000-0000-0000-0000-000000000007');
DELETE FROM public.mesas;
SELECT teste.visitante181();
SET LOCAL ROLE anon;
SELECT teste.conferir(public.mesa_publica(teste.codigo181('5')) ->> 'mesa' = '5' AND public.mesa_publica(teste.codigo181('Varanda')) IS NOT NULL, '10. a rebaixada que apaga todas as mesas não mata nenhum QR Code');
RESET ROLE;
-- A prova de que ninguém em dia perdeu nada: a mesma rodada sem as três regras.
DROP POLICY mesas_insert_so_gestao_ativa ON public.mesas;
DROP POLICY mesas_update_so_gestao_ativa ON public.mesas;
DROP POLICY mesas_delete_so_gestao_ativa ON public.mesas;
CREATE TEMP TABLE antes181 AS SELECT * FROM teste.rodada181();
SELECT teste.conferir((SELECT count(*) = 48 AND bool_and(a.resultado = h.resultado) FROM antes181 a JOIN hoje181 h USING (quem, faz) WHERE a.em_dia),
  '10. quem está em dia tem o mesmo resultado de antes em tudo: gestão, caixa, garçom, outra loja, super-admin, servidor e visitante');
SELECT teste.conferir((SELECT bool_and(resultado !~ '^passou: [1-9]') FROM antes181 WHERE quem IN ('caixa em dia', 'garçom em dia') AND faz <> 'tirar a reserva'),
  '10. o caixa e o garçom já não gravavam em mesas, pela regra do cargo');
SELECT teste.conferir((SELECT count(*) = 20 AND bool_and(resultado ~ '^passou: [1-9]') FROM antes181 WHERE NOT em_dia AND faz <> 'tirar a reserva'),
  '10. e eram mesmo estas regras que faltavam: sem elas, os quatro de token antigo gravavam');
ROLLBACK;
