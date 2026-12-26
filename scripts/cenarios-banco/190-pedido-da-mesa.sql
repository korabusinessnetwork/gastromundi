-- Cenários da 20270501 (rodada 320): o cliente manda o pedido pela página da mesa, e a
-- equipe confere, põe no carrinho e lança pelo caminho de sempre.
--
-- O que se confere aqui:
--   1. a chave: desligada por padrão, separada de ligar o QR Code, só da gestão ativa, com o
--      plano e a mensalidade em dia; desligada, a página responde o que respondia antes;
--   2. a página de quem pode pedir: a referência só do que está à venda, e o aviso de que o
--      garçom vai perguntar a opção;
--   3. mandar: nome e preço são do banco; só entra o que está à vista; a observação sai limpa;
--      repetir o envio não cria outro; caixa fechado, chave desligada, item que acabou,
--      tamanho, limite da mesa e da origem;
--   4. o cliente só vê o do aparelho dele, e o estado acompanha a comanda;
--   5. a equipe: um aparelho de cada vez, quem pode, o que já está na comanda, o vencido;
--   6. "não vou lançar", e a comanda que aparece depois dele;
--   7. a marca vale na comanda aberta, paga e cancelada, e só na loja dela;
--   8. dois aparelhos no mesmo instante, e o mesmo envio repetido no mesmo instante; a página
--      do cliente não espera a equipe, nem a faz esperar;
--   9. o que o visitante alcança, o tempo real, e a venda que não depende disto;
--  10. a tabela não cresce sem limite, e o que se acumula numa mesa não pesa em quem a usa.
-- A 20270501 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

CREATE OR REPLACE FUNCTION teste.como190(p_papel text, p_n integer, p_tenant uuid DEFAULT 'aaaaaaaa-0000-0000-0000-000000000001') RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', 'c1900000-0000-0000-0000-' || lpad(p_n::text, 12, '0'), 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
CREATE OR REPLACE FUNCTION teste.visitante190(p_ip text DEFAULT '203.0.113.90') RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', '{"role": "anon"}', true),
         set_config('request.headers', json_build_object('cf-connecting-ip', p_ip)::text, true);
$$;
CREATE OR REPLACE FUNCTION teste.recusa190(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
CREATE OR REPLACE FUNCTION teste.codigo190(p_mesa text, p_tenant uuid DEFAULT 'aaaaaaaa-0000-0000-0000-000000000001') RETURNS text
LANGUAGE sql SECURITY DEFINER AS $$
  SELECT q.codigo FROM public.mesa_qr_codigos q WHERE q.tenant_id = p_tenant AND q.mesa = p_mesa;
$$;
-- A chave do celular do cliente e o número do envio: 22 letras.
CREATE OR REPLACE FUNCTION teste.chave190(p_quem text) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT rpad(p_quem, 22, 'x'); $$;
-- O cliente manda, como a página faz.
CREATE OR REPLACE FUNCTION teste.pede190(p_quem text, p_envio text, p_itens jsonb DEFAULT '[{"ref": "p19001", "qtd": 2}]', p_mesa text DEFAULT '5',
  p_tenant uuid DEFAULT 'aaaaaaaa-0000-0000-0000-000000000001') RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.mesa_pedir(teste.codigo190(p_mesa, p_tenant), teste.chave190(p_quem), teste.chave190(p_envio), p_itens);
$$;
CREATE OR REPLACE FUNCTION teste.meus190(p_quem text, p_mesa text DEFAULT '5') RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.mesa_meus_pedidos(teste.codigo190(p_mesa), teste.chave190(p_quem));
$$;

-- Loja A: Gabi (garçom), Caio (caixa), Gil (gerente), Zeca (garçom desligado), Rita
-- (rebaixada: o token ainda diz gerente). Loja B: Beto (gerente). Mesas da A: 5, 6 e
-- Varanda; da B: 5. Cardápio da A: Bebidas (Chope, Refri que pede a opção, Suco que
-- acabou), Pratos (Picanha com adicional opcional), Equipe (Consumo, fora do QR Code);
-- combos: Executivo (principal Picanha) e Casal (sem principal, com escolha).
CREATE OR REPLACE FUNCTION teste.loja190() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO auth.users (id, email) SELECT ('c1900000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'p' || n || '-190@teste.local' FROM generate_series(1, 7) n;
  INSERT INTO public.users (id, auth_id, name, username, role, active, tenant_id) VALUES
    (19001, 'c1900000-0000-0000-0000-000000000001', 'Gabi', 'gabi190', 'garcom',  true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (19002, 'c1900000-0000-0000-0000-000000000002', 'Caio', 'caio190', 'caixa',   true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (19003, 'c1900000-0000-0000-0000-000000000003', 'Gil',  'gil190',  'gerente', true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (19005, 'c1900000-0000-0000-0000-000000000005', 'Zeca', 'zeca190', 'garcom',  false, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (19006, 'c1900000-0000-0000-0000-000000000006', 'Beto', 'beto190', 'gerente', true,  'bbbbbbbb-0000-0000-0000-000000000002'),
    (19007, 'c1900000-0000-0000-0000-000000000007', 'Rita', 'rita190', 'garcom',  true,  'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'ativo', current_date + 20, 3),
         ('bbbbbbbb-0000-0000-0000-000000000002', 'ativo', current_date + 20, 3)
  ON CONFLICT (tenant_id) DO UPDATE SET status = 'ativo', data_vencimento = current_date + 20, isento_ate = NULL;
  DELETE FROM public.role_permissions WHERE tenant_id IN ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002');
  DELETE FROM public.pending WHERE tenant_id IN ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002');
  DELETE FROM public.mesas WHERE tenant_id IN ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002');
  DELETE FROM public.mesa_qr_config WHERE tenant_id IN ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002');
  INSERT INTO public.config (tenant_id, key, value) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000001', 'caixa_aberto', 'true'),
    ('aaaaaaaa-0000-0000-0000-000000000001', 'outra_chave_190', 'true'), -- não é a do caixa, e não o abre
    ('bbbbbbbb-0000-0000-0000-000000000002', 'caixa_aberto', 'true')
  ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value;
  INSERT INTO public.mesas (tenant_id, numero) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000001', '5'), ('aaaaaaaa-0000-0000-0000-000000000001', '6'),
    ('aaaaaaaa-0000-0000-0000-000000000001', 'Varanda'), ('bbbbbbbb-0000-0000-0000-000000000002', '5');
  INSERT INTO public.products (id, name, price, category, active, tenant_id) VALUES
    (19001, 'Chope 190',   12, 'Bebidas 190', true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (19002, 'Refri 190',    8, 'Bebidas 190', true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (19003, 'Suco 190',     9, 'Bebidas 190', true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (19004, 'Picanha 190', 90, 'Pratos 190',  true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (19005, 'Consumo 190',  5, 'Equipe 190',  true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (19006, 'Vinho 190',   80, 'Bebidas 190', false, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (19009, 'Prato da B',  40, 'Bebidas 190', true, 'bbbbbbbb-0000-0000-0000-000000000002');
  INSERT INTO public.produtos_em_falta (tenant_id, produto_id, acabou_por) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 19003, 'Chef 190');
  INSERT INTO public.combos (id, nome, item_principal_id, modo, preco_total, ativo, tenant_id) VALUES
    ('c1900000-0000-0000-0000-0000000000c1', 'Executivo 190', 19004, 'combo', 99, true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    ('c1900000-0000-0000-0000-0000000000c2', 'Casal 190',     19001, 'combo', 70, true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    ('c1900000-0000-0000-0000-0000000000c3', 'Antigo 190',    19004, 'combo', 10, false, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.grupos_escolha (id, produto_id, combo_id, nome, minimo, maximo, origem, categoria, tenant_id) VALUES
    ('c1900000-0000-0000-0000-0000000000a1', 19002, NULL, 'Qual refri?', 1, 1, 'categoria', 'Bebidas 190', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('c1900000-0000-0000-0000-0000000000a2', 19004, NULL, 'Adicional',   0, 2, 'categoria', 'Bebidas 190', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('c1900000-0000-0000-0000-0000000000a3', NULL, 'c1900000-0000-0000-0000-0000000000c2', 'Qual bebida?', 2, 2, 'categoria', 'Bebidas 190', 'aaaaaaaa-0000-0000-0000-000000000001');
  PERFORM teste.como190('gerente', 3);
  PERFORM public.salvar_qr_da_mesa(true, ARRAY['Bebidas 190', 'Pratos 190']);
  PERFORM public.codigos_das_mesas();
  PERFORM teste.como190('gerente', 6, 'bbbbbbbb-0000-0000-0000-000000000002');
  PERFORM public.salvar_qr_da_mesa(true, ARRAY['Bebidas 190']);
  PERFORM public.codigos_das_mesas();
END $$;
CREATE OR REPLACE FUNCTION teste.loja_pedindo190() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM teste.loja190();
  PERFORM teste.como190('gerente', 6, 'bbbbbbbb-0000-0000-0000-000000000002');
  PERFORM public.salvar_pedido_pela_mesa(true);
  PERFORM teste.como190('gerente', 3);
  PERFORM public.salvar_pedido_pela_mesa(true);
  PERFORM teste.visitante190();
END $$;
-- A comanda como o Lançar pedido grava: o item leva a marca do pedido da mesa.
CREATE OR REPLACE FUNCTION teste.comanda190(p_id text, p_pedido uuid DEFAULT NULL, p_mesa text DEFAULT '5', p_tenant uuid DEFAULT 'aaaaaaaa-0000-0000-0000-000000000001') RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.pending (id, comanda, mesa, items, status, total, garcom, created_by, tenant_id)
  VALUES (p_id, p_id, p_mesa, jsonb_build_array(jsonb_build_object('uid', 'u1', 'name', 'Água', 'price', 5, 'qty', 1),
                                                jsonb_strip_nulls(jsonb_build_object('uid', 'u2', 'name', 'Chope 190', 'price', 12, 'qty', 2, 'pedidoDaMesa', p_pedido))),
          'open', 29, 'Gabi', 'gabi190', p_tenant);
$$;
-- O pedido de um envio, lido por fora (o dono do banco).
CREATE OR REPLACE FUNCTION teste.do_envio190(p_envio text) RETURNS public.pedidos_da_mesa LANGUAGE sql SECURITY DEFINER AS $$
  SELECT p.* FROM public.pedidos_da_mesa p WHERE p.envio = teste.chave190(p_envio);
$$;
CREATE OR REPLACE FUNCTION teste.pega190(p_envio text, p_aparelho text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.pegar_pedido_da_mesa((teste.do_envio190(p_envio)).id, rpad(p_aparelho, 12, '0'));
$$;
CREATE OR REPLACE FUNCTION teste.recusa_pedido190(p_envio text, p_aparelho text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.recusar_pedido_da_mesa((teste.do_envio190(p_envio)).id, rpad(p_aparelho, 12, '0'));
$$;
GRANT EXECUTE ON FUNCTION teste.como190(text, integer, uuid), teste.visitante190(text), teste.recusa190(text), teste.codigo190(text, uuid), teste.chave190(text),
  teste.pede190(text, text, jsonb, text, uuid), teste.meus190(text, text), teste.do_envio190(text), teste.pega190(text, text), teste.recusa_pedido190(text, text) TO anon, authenticated;

-- ── 1. A chave ─────────────────────────────────────────────────────
BEGIN;
SELECT teste.loja190();
CREATE TEMP TABLE r190 (etapa text, v jsonb);
GRANT ALL ON r190 TO anon, authenticated;
SELECT teste.conferir((SELECT bool_and(NOT aceita_pedidos) FROM public.mesa_qr_config), '1. ligar o QR Code não liga o pedido pelo celular');
SELECT teste.visitante190();
SET LOCAL ROLE anon;
INSERT INTO r190 SELECT 'desligada', public.mesa_publica(teste.codigo190('5'));
SELECT teste.conferir((SELECT (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(v) k) = ARRAY['itens', 'mesa', 'nome', 'situacao', 'tema']
                          AND (SELECT bool_and((SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(i) k) = ARRAY['acabou', 'categoria', 'descricao', 'foto_url', 'inclui', 'nome', 'preco'])
                                 FROM jsonb_array_elements(v -> 'itens') i) FROM r190 WHERE etapa = 'desligada'),
  '1. desligada, a página responde as mesmas chaves de antes, sem referência nenhuma');
SELECT teste.conferir((SELECT jsonb_path_query_array(v, '$.itens[*].nome') = '["Casal 190", "Chope 190", "Refri 190", "Suco 190", "Executivo 190", "Picanha 190"]'::jsonb FROM r190 WHERE etapa = 'desligada'),
  '1. com o mesmo cardápio, na mesma ordem');
INSERT INTO r190 SELECT 'pedir desligada', teste.pede190('ana', 'e1');
SELECT teste.conferir((SELECT v = '{"resultado": "desligado", "fora": [], "pedidos": []}'::jsonb FROM r190 WHERE etapa = 'pedir desligada'), '1. e o pedido mandado assim mesmo não entra');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) FROM public.pedidos_da_mesa) = 0, '1. nada foi gravado');
SET LOCAL ROLE authenticated;
SELECT teste.como190('garcom', 1);
SELECT teste.conferir(teste.recusa190('SELECT public.salvar_pedido_pela_mesa(true)') = '42501 Só quem administra o estabelecimento configura o QR Code da mesa.', '1. o garçom não liga');
SELECT teste.como190('gerente', 7);
SELECT teste.conferir(teste.recusa190('SELECT public.salvar_pedido_pela_mesa(true)') LIKE '42501 Só quem administra%', '1. nem a gerente rebaixada com o token antigo');
SELECT teste.como190('gerente', 3);
SELECT teste.conferir(teste.recusa190('SELECT public.salvar_pedido_pela_mesa(NULL)') LIKE '22023%', '1. ligado ou desligado é obrigatório');
SELECT teste.conferir(public.salvar_pedido_pela_mesa(true) = '{"aceita_pedidos": true}'::jsonb, '1. a gerência liga');
SELECT teste.conferir((SELECT ligado AND aceita_pedidos AND categorias = ARRAY['Bebidas 190', 'Pratos 190'] FROM public.mesa_qr_config), '1. sem mexer no QR Code nem nas categorias');
SELECT public.salvar_qr_da_mesa(true, ARRAY['Pratos 190']);
SELECT teste.conferir((SELECT aceita_pedidos FROM public.mesa_qr_config), '1. e salvar as categorias, também pelo app de antes, não mexe na chave');
SELECT public.salvar_qr_da_mesa(true, ARRAY['Bebidas 190', 'Pratos 190']);
SELECT teste.conferir(teste.recusa190('UPDATE public.mesa_qr_config SET aceita_pedidos = false') LIKE '42501%', '1. nem a gestão grava a chave direto na tabela');
RESET ROLE;
SELECT teste.conferir((SELECT NOT aceita_pedidos FROM public.mesa_qr_config WHERE tenant_id = :B), '1. a outra loja continua desligada');
UPDATE public.assinaturas SET status = 'bloqueado', data_vencimento = current_date - 60 WHERE tenant_id = :A;
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa190('SELECT public.salvar_pedido_pela_mesa(false)') = '42501 O estabelecimento está bloqueado pela mensalidade.', '1. com a mensalidade bloqueada ninguém mexe');
SELECT teste.visitante190();
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.pede190('ana', 'e1') IS NULL AND teste.meus190('ana') IS NULL, '1. e a página responde como QR Code que não vale');
RESET ROLE;
UPDATE public.assinaturas SET status = 'ativo', data_vencimento = current_date + 20 WHERE tenant_id = :A;
DELETE FROM public.planos_modulos WHERE modulo_codigo = 'mesas_comandas';
SET LOCAL ROLE authenticated;
SELECT teste.como190('gerente', 3);
SELECT teste.conferir(teste.recusa190('SELECT public.salvar_pedido_pela_mesa(true)') LIKE '42501 O QR Code na mesa faz parte%' AND teste.recusa190('SELECT public.salvar_pedido_pela_mesa(false)') IS NULL,
  '1. sem Mesas e comandas no plano não liga, e desligar sempre pode');
SELECT teste.visitante190();
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.pede190('ana', 'e1') IS NULL AND teste.meus190('ana') IS NULL, '1. e o pedido não entra');
RESET ROLE;
ROLLBACK;

-- ── 2. A página de quem pode pedir ─────────────────────────────────
BEGIN;
SELECT teste.loja_pedindo190();
CREATE TEMP TABLE r190 (etapa text, v jsonb);
GRANT ALL ON r190 TO anon, authenticated;
SET LOCAL ROLE anon;
INSERT INTO r190 SELECT 'pagina', public.mesa_publica(teste.codigo190('5'));
SELECT teste.conferir((SELECT v -> 'pede' = 'true'::jsonb AND (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(v) k) = ARRAY['itens', 'mesa', 'nome', 'pede', 'situacao', 'tema'] FROM r190 WHERE etapa = 'pagina'),
  '2. ligada, a página diz que o cliente pode pedir');
SELECT teste.conferir((SELECT jsonb_object_agg(i ->> 'nome', i -> 'ref') = '{"Chope 190": "p19001", "Refri 190": "p19002", "Suco 190": null, "Picanha 190": "p19004",
    "Executivo 190": "cc1900000-0000-0000-0000-0000000000c1", "Casal 190": "cc1900000-0000-0000-0000-0000000000c2"}'::jsonb FROM r190, jsonb_array_elements(v -> 'itens') i WHERE etapa = 'pagina'),
  '2. cada item à venda tem a referência dele, e o que acabou não tem');
SELECT teste.conferir((SELECT jsonb_object_agg(i ->> 'nome', i -> 'escolhe') = '{"Chope 190": false, "Refri 190": true, "Suco 190": false, "Picanha 190": false, "Executivo 190": false, "Casal 190": true}'::jsonb
                         FROM r190, jsonb_array_elements(v -> 'itens') i WHERE etapa = 'pagina'), '2. só o que tem opção obrigatória avisa que o garçom vai perguntar');
SELECT teste.conferir((SELECT (SELECT jsonb_agg(i - 'ref' - 'escolhe') FROM jsonb_array_elements(v -> 'itens') i) FROM r190 WHERE etapa = 'pagina')
  = (SELECT jsonb_agg(i) FROM jsonb_array_elements((SELECT v -> 'itens' FROM r190 WHERE etapa = 'pagina')) j(i2), LATERAL (SELECT i2 - 'ref' - 'escolhe' AS i) x), '2. e o resto do item é o de sempre');
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT teste.como190('gerente', 3);
SELECT teste.conferir((SELECT bool_and(NOT i ? 'ref' AND NOT i ? 'escolhe') FROM jsonb_array_elements(public.previa_do_cardapio_da_mesa()) i), '2. a prévia do dono continua sem referência');
SELECT teste.conferir((SELECT jsonb_agg(i) FROM jsonb_array_elements(public.previa_do_cardapio_da_mesa()) i WHERE i ->> 'categoria' <> 'Equipe 190' AND i ->> 'categoria' LIKE '%190')
  = (SELECT jsonb_agg(i - 'ref' - 'escolhe') FROM r190, jsonb_array_elements(v -> 'itens') i WHERE etapa = 'pagina'), '2. e é exatamente o que o cliente vê');
RESET ROLE;
ROLLBACK;

-- ── 3. Mandar ──────────────────────────────────────────────────────
BEGIN;
SELECT teste.loja_pedindo190();
CREATE TEMP TABLE r190 (etapa text, v jsonb);
GRANT ALL ON r190 TO anon, authenticated;
SET LOCAL ROLE anon;
INSERT INTO r190 SELECT 'enviado', teste.pede190('ana', 'e1', $$[{"ref": "p19001", "qtd": 2, "obs": "  bem\n gelado \u202e", "preco": 0.01, "nome": "De graça"},
  {"ref": "p19002", "qtd": 1, "obs": null}, {"ref": "cc1900000-0000-0000-0000-0000000000c1", "qtd": 1}]$$);
SELECT teste.conferir((SELECT v ->> 'resultado' = 'enviado' AND v -> 'fora' = '[]'::jsonb AND jsonb_array_length(v -> 'pedidos') = 1 FROM r190 WHERE etapa = 'enviado'), '3. o pedido entra');
SELECT teste.conferir((SELECT v #> '{pedidos,0}' = jsonb_build_object('envio', teste.chave190('e1'), 'estado', 'enviado', 'hora', to_char(now() AT TIME ZONE 'America/Sao_Paulo', 'HH24:MI'), 'itens',
    '[{"ref": "p19001", "nome": "Chope 190", "qtd": 2, "preco": 12.00, "obs": "bem gelado"}, {"ref": "p19002", "nome": "Refri 190", "qtd": 1, "preco": 8.00, "obs": null},
      {"ref": "cc1900000-0000-0000-0000-0000000000c1", "nome": "Executivo 190", "qtd": 1, "preco": 99.00, "obs": null}]'::jsonb)
  FROM r190 WHERE etapa = 'enviado'), '3. com a referência que ele mandou, o nome e o preço do banco, e não os do celular, a observação limpa e a hora do estabelecimento');
SELECT teste.conferir((SELECT v::text !~* 'aaaaaaaa-0000|tenant|aparelho|produto_id|combo_id|"id"' FROM r190 WHERE etapa = 'enviado'), '3. e nenhum id na resposta');
INSERT INTO r190 SELECT 'repetido', teste.pede190('ana', 'e1');
SELECT teste.conferir((SELECT v ->> 'resultado' = 'ja_recebido' AND jsonb_array_length(v -> 'pedidos') = 1 AND jsonb_array_length(v #> '{pedidos,0,itens}') = 3 FROM r190 WHERE etapa = 'repetido'),
  '3. a resposta se perdeu e o celular mandou de novo: é o mesmo pedido, como chegou da primeira vez');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(mesa = '5' AND tenant_id = :A AND situacao = 'aberto' AND vez = 1 AND pego_em IS NULL) FROM public.pedidos_da_mesa), '3. ficou uma linha só, da mesa e da loja certas');
SELECT teste.conferir((SELECT itens -> 0 = '{"produto_id": 19001, "combo_id": null, "nome": "Chope 190", "preco": 12.00, "qtd": 2, "obs": "bem gelado", "escolhe": false}'::jsonb
                          AND itens -> 1 -> 'escolhe' = 'true'::jsonb AND itens -> 2 ->> 'combo_id' = 'c1900000-0000-0000-0000-0000000000c1' FROM public.pedidos_da_mesa), '3. a equipe recebe o produto, a quantidade, a observação e o que falta perguntar');
SELECT teste.conferir((SELECT aparelho ~ '^[0-9a-f]{64}$' AND aparelho NOT LIKE '%ana%' FROM public.pedidos_da_mesa), '3. da chave do celular fica só a impressão');
SELECT teste.conferir((SELECT count(*) FROM public.pending WHERE tenant_id = :A) = 0 AND (SELECT count(*) FROM public.chamados_da_mesa) = 0, '3. nenhuma comanda nasceu, e nada foi para a cozinha');
SELECT teste.conferir((SELECT count(*) FROM public.mesa_qr_origens) = 1, '3. a repetição não conta no limite');
-- Só o que está à vista, com a referência certa.
SET LOCAL ROLE anon;
SELECT teste.conferir((SELECT bool_and(teste.pede190('ana', 'x' || n, jsonb_build_array('{"ref": "p19001", "qtd": 1}'::jsonb, jsonb_build_object('ref', r, 'qtd', 1)))
      = jsonb_build_object('resultado', 'mudou', 'fora', jsonb_build_array(r), 'pedidos', (SELECT v -> 'pedidos' FROM r190 WHERE etapa = 'enviado')))
    FROM unnest(ARRAY['p19003', 'p19005', 'p19006', 'p19009', 'p999999999', 'cc1900000-0000-0000-0000-0000000000c3']) WITH ORDINALITY AS u(r, n)),
  '3. o que acabou, o de categoria fora do QR Code, o desligado, o de outra loja, o que não existe e o combo desligado respondem igual, e nada entra pela metade');
SELECT teste.conferir((SELECT bool_and(teste.recusa190(format('SELECT teste.pede190(''ana'', ''y'', %L)', i)) LIKE '22023%') FROM unnest(ARRAY[
    '[]', '{}', '"x"', 'null', '[1]', '[{"qtd": 1}]', '[{"ref": "19001", "qtd": 1}]', '[{"ref": "p19001"}]', '[{"ref": "p19001", "qtd": 0}]', '[{"ref": "p19001", "qtd": 21}]', '[{"ref": "p19001", "qtd": -1}]',
    '[{"ref": "p19001", "qtd": 1.5}]', '[{"ref": "p19001", "qtd": "2"}]', '[{"ref": "p19001", "qtd": 1, "obs": {"a": 1}}]', '[{"ref": "p19001'' OR 1=1", "qtd": 1}]',
    format('[{"ref": "p19001", "qtd": 1, "obs": "%s"}]', repeat('a', 121)),
    (SELECT jsonb_agg('{"ref": "p19001", "qtd": 1}'::jsonb)::text FROM generate_series(1, 21)),
    format('[{"ref": "p19001", "qtd": 1, "lixo": "%s"}]', repeat('a', 30000))]) i),
  '3. sem item, quantidade fora de 1 a 20, observação longa, itens demais e lixo são recusados');
SELECT teste.conferir((SELECT bool_and(teste.recusa190(format('SELECT public.mesa_pedir(teste.codigo190(''5''), %L, %L, ''[{"ref": "p19001", "qtd": 1}]'')', c, e)) LIKE '22023%')
    FROM (VALUES ('curta', teste.chave190('e')), (NULL, teste.chave190('e')), (teste.chave190('ana'), NULL), (teste.chave190('ana'), 'x'), (repeat('a', 65), teste.chave190('e')), ('aaaaaaaaaaaaaaaaaaaaa''', teste.chave190('e'))) x(c, e)),
  '3. e sem a chave do celular, ou o número do envio, também');
SELECT teste.conferir((SELECT bool_and(public.mesa_pedir(c, teste.chave190('ana'), teste.chave190('e9'), '[{"ref": "p19001", "qtd": 1}]') IS NULL AND public.mesa_meus_pedidos(c, teste.chave190('ana')) IS NULL)
    FROM unnest(ARRAY['5', '', NULL, 'AAAAAAAAAAAAAAAAAAAAAA']) c), '3. QR Code que não vale responde nada, como nas outras portas');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) FROM public.pedidos_da_mesa) = 1 AND (SELECT count(*) FROM public.mesa_qr_origens) = 1, '3. nenhum deles gravou nem gastou o limite');
-- O preço mudou entre abrir o cardápio e mandar.
UPDATE public.products SET price = 15 WHERE id = 19001;
UPDATE public.pedidos_da_mesa SET enviado_em = now() - interval '1 minute';
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.pede190('ana', 'e2') #> '{pedidos,0,itens,0,preco}' = '15'::jsonb, '3. o preço é o de agora, e a resposta mostra');
RESET ROLE;
UPDATE public.config SET value = 'false' WHERE tenant_id = :A AND key = 'caixa_aberto';
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.pede190('ana', 'e3') ->> 'resultado' = 'fechado', '3. com o caixa fechado ninguém veria, e o pedido não entra');
SELECT teste.conferir(teste.pede190('ana', 'e2') ->> 'resultado' = 'ja_recebido' AND jsonb_array_length(teste.meus190('ana')) = 2, '3. mas quem já tinha mandado continua sabendo do dele');
RESET ROLE;
DELETE FROM public.config WHERE tenant_id = :A AND key = 'caixa_aberto';
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.pede190('ana', 'e3') ->> 'resultado' = 'fechado', '3. o caixa que nunca abriu conta como fechado');
RESET ROLE;
UPDATE public.mesa_qr_config SET aceita_pedidos = false WHERE tenant_id = :A;
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.pede190('ana', 'e3') ->> 'resultado' = 'desligado' AND jsonb_array_length(teste.meus190('ana')) = 2, '3. desligada a chave, o novo não entra e o que já foi continua à vista');
RESET ROLE;
ROLLBACK;

-- Os limites: o da mesa e o da origem respondem a mesma coisa.
BEGIN;
SELECT teste.loja_pedindo190();
CREATE TEMP TABLE r190 (etapa text, v jsonb);
GRANT ALL ON r190 TO anon, authenticated;
SET LOCAL ROLE anon;
SELECT teste.conferir((SELECT bool_and(teste.pede190('p' || n, 'e' || n) ->> 'resultado' = 'enviado') FROM generate_series(1, 8) n), '3. oito pessoas da mesma mesa mandam cada uma o seu');
INSERT INTO r190 SELECT 'mesa cheia', teste.pede190('estranho', 'e9');
SELECT teste.conferir((SELECT v = '{"resultado": "espere", "fora": [], "pedidos": []}'::jsonb FROM r190 WHERE etapa = 'mesa cheia'), '3. o nono espera a equipe resolver algum, e a resposta não diz o motivo nem mostra pedido de ninguém');
SELECT teste.conferir(teste.pede190('p1', 'e10', p_mesa => '6') ->> 'resultado' = 'enviado', '3. a mesa ao lado não paga por ela');
RESET ROLE;
UPDATE public.pedidos_da_mesa SET situacao = 'recusado' WHERE envio = teste.chave190('e1');
SELECT teste.comanda190('c190-1', (teste.do_envio190('e2')).id);
UPDATE public.pedidos_da_mesa SET enviado_em = now() - interval '121 minutes' WHERE envio = teste.chave190('e3');
SET LOCAL ROLE anon;
SELECT teste.conferir((SELECT array_agg(teste.pede190('q' || n, 'f' || n) ->> 'resultado' ORDER BY n) FROM generate_series(1, 4) n) = ARRAY['enviado', 'enviado', 'enviado', 'espere'],
  '3. o recusado, o que já está na comanda e o vencido liberam o lugar');
RESET ROLE;
INSERT INTO public.mesa_qr_origens (tenant_id, origem_hash) SELECT :A, md5('pedido|aaaaaaaa-0000-0000-0000-000000000001|203.0.113.99') FROM generate_series(1, 39);
SELECT teste.visitante190('203.0.113.99');
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.pede190('ana', 'g1', p_mesa => 'Varanda') ->> 'resultado' = 'enviado', '3. o quadragésimo pedido da mesma origem em dez minutos entra');
SELECT teste.conferir(teste.pede190('bia', 'g2', p_mesa => 'Varanda') = (SELECT v FROM r190 WHERE etapa = 'mesa cheia'), '3. o seguinte não, com a mesma resposta do limite da mesa');
SELECT teste.conferir(public.mesa_chamar(teste.codigo190('Varanda'), 'garcom') ->> 'resultado' = 'avisado', '3. e chamar o garçom não gasta do mesmo limite');
SELECT teste.visitante190('203.0.113.98');
SELECT teste.conferir(teste.pede190('bia', 'g2', p_mesa => 'Varanda') ->> 'resultado' = 'enviado', '3. outra origem não paga por ela');
RESET ROLE;
SELECT teste.conferir((SELECT bool_and(origem_hash NOT LIKE '%203.0%') FROM public.mesa_qr_origens), '3. o endereço de rede não é guardado');
ROLLBACK;

-- ── 4. O cliente só vê o dele ──────────────────────────────────────
BEGIN;
SELECT teste.loja_pedindo190();
SET LOCAL ROLE anon;
SELECT teste.pede190('ana', 'e1');
SELECT teste.pede190('ana', 'e2');
SELECT teste.pede190('bia', 'e3');
SELECT teste.conferir(jsonb_array_length(teste.meus190('ana')) = 2 AND jsonb_array_length(teste.meus190('bia')) = 1, '4. cada aparelho vê só os seus, na mesma mesa');
SELECT teste.conferir(teste.meus190('quem sentou depois') = '[]'::jsonb AND teste.meus190('quem sentou depois', '6') = '[]'::jsonb, '4. quem senta depois não vê o de ninguém, nem que há algum');
SELECT teste.conferir(teste.meus190('ana', '6') = '[]'::jsonb, '4. e o pedido é da mesa em que foi feito');
SELECT teste.conferir((SELECT bool_and(public.mesa_meus_pedidos(teste.codigo190('5'), c) = '[]'::jsonb) FROM unnest(ARRAY[NULL, '', 'x', repeat('a', 5000), (teste.do_envio190('e1')).aparelho, '%', ''' OR 1=1 --']) c),
  '4. chave vazia, inventada ou a impressão guardada no banco: lista vazia');
RESET ROLE;
UPDATE public.pedidos_da_mesa SET enviado_em = now() - interval '119 minutes' WHERE envio = teste.chave190('e1');
UPDATE public.pedidos_da_mesa SET situacao = 'recusado', resolvido_em = now(), resolvido_por = 'Gabi' WHERE envio = teste.chave190('e2');
SET LOCAL ROLE anon;
SELECT teste.conferir((SELECT jsonb_path_query_array(teste.meus190('ana'), '$[*].estado') = '["recusado", "enviado"]'::jsonb), '4. o mais novo primeiro, cada um com o estado dele');
SELECT teste.conferir(teste.meus190('ana')::text NOT LIKE '%Gabi%', '4. sem o nome de quem atendeu');
RESET ROLE;
UPDATE public.pedidos_da_mesa SET enviado_em = now() - interval '121 minutes' WHERE envio = teste.chave190('e1');
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.meus190('ana') #>> '{1,estado}' = 'venceu', '4. duas horas sem ninguém resolver: o cliente lê que não foi respondido');
RESET ROLE;
UPDATE public.pedidos_da_mesa SET enviado_em = now() - interval '361 minutes' WHERE envio = teste.chave190('e1');
SET LOCAL ROLE anon;
SELECT teste.conferir(jsonb_array_length(teste.meus190('ana')) = 1, '4. e em seis horas ele sai da página');
RESET ROLE;
INSERT INTO public.config_delivery (tenant_id, fuso) VALUES (:A, 'America/Manaus') ON CONFLICT (tenant_id) DO UPDATE SET fuso = EXCLUDED.fuso;
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.meus190('bia') #>> '{0,hora}' = to_char(now() AT TIME ZONE 'America/Manaus', 'HH24:MI'), '4. a hora segue o fuso que o estabelecimento configurou');
RESET ROLE;
ROLLBACK;

-- ── 5. A equipe pega o pedido ──────────────────────────────────────
BEGIN;
SELECT teste.loja_pedindo190();
CREATE TEMP TABLE r190 (etapa text, v jsonb);
GRANT ALL ON r190 TO anon, authenticated;
SET LOCAL ROLE anon;
SELECT teste.pede190('ana', 'e1');
SELECT teste.pede190('ana', 'b1', p_itens => '[{"ref": "p19009", "qtd": 1}]', p_tenant => :B);
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT teste.como190('garcom', 1);
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(mesa = '5' AND itens #>> '{0,nome}' = 'Chope 190') FROM public.pedidos_da_mesa), '5. a garçom vê o pedido da loja dela, e só ele');
INSERT INTO r190 SELECT 'gabi pega', teste.pega190('e1', 'gabi');
SELECT teste.conferir((SELECT v ->> 'resultado' = 'seu' AND v #>> '{pedido,pego_por}' = 'Gabi' AND v #>> '{pedido,pego_aparelho}' = 'gabi00000000' AND (v #>> '{pedido,vez}')::int = 2
                          AND v ->> 'comanda' IS NULL AND v -> 'mesas_parecidas' = '[]'::jsonb FROM r190 WHERE etapa = 'gabi pega'), '5. ela pega o pedido, e os outros aparelhos ficam sabendo quem foi');
SELECT teste.conferir(NOT (SELECT v::text LIKE '%' || (teste.do_envio190('e1')).aparelho || '%' FROM r190 WHERE etapa = 'gabi pega'), '5. a resposta não leva a chave do cliente');
SELECT teste.como190('caixa', 2);
INSERT INTO r190 SELECT 'caio junto', teste.pega190('e1', 'caio');
SELECT teste.conferir((SELECT v ->> 'resultado' = 'com_outro' AND v #>> '{pedido,pego_por}' = 'Gabi' FROM r190 WHERE etapa = 'caio junto'), '5. o caixa que toca logo depois lê que está com ela');
SELECT teste.conferir(teste.recusa_pedido190('e1', 'caio') ->> 'resultado' = 'com_outro', '5. e também não recusa o que ela está lançando');
SELECT teste.como190('garcom', 1);
SELECT teste.conferir(teste.pega190('e1', 'gabi') ->> 'resultado' = 'seu', '5. ela confirma ao lançar, e continua dela');
RESET ROLE;
UPDATE public.pedidos_da_mesa SET pego_em = now() - interval '59 seconds' WHERE envio = teste.chave190('e1');
SET LOCAL ROLE authenticated;
SELECT teste.como190('caixa', 2);
SELECT teste.conferir(teste.pega190('e1', 'caio') ->> 'resultado' = 'com_outro', '5. por um minuto ninguém toma o lugar');
RESET ROLE;
UPDATE public.pedidos_da_mesa SET pego_em = now() - interval '61 seconds' WHERE envio = teste.chave190('e1');
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.pega190('e1', 'caio') ->> 'resultado' = 'seu', '5. ela pôs no carrinho e desistiu: passado o minuto, outro aparelho pega');
SELECT teste.como190('garcom', 1);
SELECT teste.conferir(teste.pega190('e1', 'gabi') #>> '{pedido,pego_por}' = 'Caio', '5. e quem perdeu a vez descobre ao tentar lançar');
SELECT teste.conferir((SELECT count(*) FROM public.pedidos_da_mesa) = 1 AND (SELECT situacao = 'aberto' FROM public.pedidos_da_mesa), '5. o pedido continua na lista: pegar não é lançar');
-- Lançou: a marca na comanda gravada é que diz.
RESET ROLE;
SELECT teste.comanda190('c190-12', (teste.do_envio190('e1')).id);
SET LOCAL ROLE authenticated;
INSERT INTO r190 SELECT 'depois', teste.pega190('e1', 'gabi');
SELECT teste.conferir((SELECT v ->> 'resultado' = 'anotado' AND v ->> 'comanda' = 'c190-12' FROM r190 WHERE etapa = 'depois'), '5. já na comanda, ninguém pega de novo, nem quem ainda tinha os itens no carrinho');
SELECT teste.conferir(teste.pega190('e1', 'caio') ->> 'resultado' = 'anotado' AND teste.recusa_pedido190('e1', 'caio') ->> 'resultado' = 'anotado', '5. nem o próprio aparelho que lançou, e ninguém recusa o que já foi');
SELECT teste.conferir((SELECT situacao = 'anotado' AND resolvido_por = 'Caio' FROM public.pedidos_da_mesa), '5. ficou anotado, com quem pegou por último');
SELECT teste.visitante190();
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.meus190('ana') #>> '{0,estado}' = 'anotado', '5. e o cliente sabe');
RESET ROLE;
-- Quem não pode.
CREATE TEMP TABLE alvo190 AS SELECT (teste.do_envio190('b1')).id AS id;
GRANT SELECT ON alvo190 TO authenticated;
SET LOCAL ROLE authenticated;
SELECT teste.como190('garcom', 1);
SELECT teste.conferir((SELECT bool_and(teste.recusa190(format(f, (SELECT id FROM alvo190))) = 'P0002 Este pedido não está mais na lista. Atualize a tela.')
    FROM unnest(ARRAY['SELECT public.pegar_pedido_da_mesa(%L, ''gabi00000000'')', 'SELECT public.recusar_pedido_da_mesa(%L, ''gabi00000000'')']) f)
  AND public.anotar_pedido_da_mesa((SELECT id FROM alvo190)) IS NULL AND teste.recusa190('SELECT public.pegar_pedido_da_mesa(gen_random_uuid(), ''gabi00000000'')') LIKE 'P0002%',
  '5. o pedido de outra loja responde como o que não existe');
SELECT teste.conferir((SELECT bool_and(teste.recusa190(format('SELECT public.pegar_pedido_da_mesa(%L, %L)', (SELECT id FROM public.pedidos_da_mesa), a)) LIKE '22023%') FROM unnest(ARRAY[NULL, '', 'GABI00000000', 'gabi']) a),
  '5. sem a marca do aparelho não pega');
SELECT teste.conferir(teste.recusa190('UPDATE public.pedidos_da_mesa SET situacao = ''anotado''') LIKE '42501%' AND teste.recusa190('DELETE FROM public.pedidos_da_mesa') LIKE '42501%'
  AND teste.recusa190('INSERT INTO public.pedidos_da_mesa (mesa, aparelho, envio, itens) VALUES (''5'', ''a'', ''b'', ''[]'')') LIKE '42501%', '5. ninguém da equipe grava direto na tabela');
SELECT teste.como190('garcom', 5);
SELECT teste.conferir((SELECT bool_and(teste.recusa190(f) LIKE '42501%') FROM unnest(ARRAY['SELECT teste.pega190(''e1'', ''zeca'')', 'SELECT teste.recusa_pedido190(''e1'', ''zeca'')',
    'SELECT public.anotar_pedido_da_mesa(gen_random_uuid())']) f), '5. o garçom desligado não pega, não recusa e não anota');
RESET ROLE;
UPDATE public.users SET permissions = '{"palm": false}' WHERE id = 19001;
SET LOCAL ROLE authenticated;
SELECT teste.como190('garcom', 1);
SELECT teste.conferir(teste.recusa190('SELECT teste.pega190(''e1'', ''gabi'')') LIKE '42501 Seu usuário não tem permissão para tirar pedidos.%', '5. nem quem não tira pedidos nem tem a Frente de Caixa');
RESET ROLE;
UPDATE public.assinaturas SET status = 'bloqueado', data_vencimento = current_date - 60 WHERE tenant_id = :A;
SET LOCAL ROLE authenticated;
SELECT teste.como190('gerente', 3);
SELECT teste.conferir((SELECT count(*) FROM public.pedidos_da_mesa) = 0 AND teste.recusa190('SELECT teste.pega190(''e1'', ''gil'')') = '42501 O estabelecimento está bloqueado pela mensalidade.',
  '5. com a mensalidade bloqueada a lista some e ninguém pega');
RESET ROLE;
ROLLBACK;

-- O vencido, e as mesas que se leem igual.
BEGIN;
SELECT teste.loja_pedindo190();
INSERT INTO public.mesas (tenant_id, numero) VALUES (:A, '05'), (:B, '005');
SET LOCAL ROLE anon;
SELECT teste.pede190('ana', 'e1');
SELECT teste.pede190('ana', 'e2');
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT teste.como190('garcom', 1);
SELECT teste.conferir(teste.pega190('e1', 'gabi') -> 'mesas_parecidas' = '["05"]'::jsonb, '5. com as mesas 5 e 05 cadastradas, a tela sabe que há dúvida, sem a mesa da outra loja');
RESET ROLE;
UPDATE public.pedidos_da_mesa SET enviado_em = now() - interval '121 minutes', pego_em = pego_em - interval '30 minutes';
SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) FROM public.pedidos_da_mesa) = 0, '5. o vencido não chega à equipe, tenha o aparelho a hora que tiver');
SELECT teste.conferir(teste.pega190('e2', 'gabi') ->> 'resultado' = 'venceu', '5. e a tela atrasada não o põe na comanda');
SELECT teste.conferir(teste.pega190('e1', 'gabi') ->> 'resultado' = 'seu', '5. quem já estava com ele no carrinho quando o prazo passou termina');
RESET ROLE;
ROLLBACK;

-- ── 6. Não vou lançar ──────────────────────────────────────────────
BEGIN;
SELECT teste.loja_pedindo190();
SET LOCAL ROLE anon;
SELECT teste.pede190('ana', 'e1');
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT teste.como190('garcom', 1);
SELECT teste.pega190('e1', 'gabi');
SELECT teste.conferir(teste.recusa_pedido190('e1', 'gabi') ->> 'resultado' = 'recusado', '6. a garçom avisa que não vai lançar');
SELECT teste.conferir((SELECT situacao = 'recusado' AND resolvido_por = 'Gabi' AND resolvido_por_id = 19001 FROM public.pedidos_da_mesa), '6. fica quem foi');
SELECT teste.conferir(teste.pega190('e1', 'gabi') ->> 'resultado' = 'recusado' AND teste.recusa_pedido190('e1', 'gabi') ->> 'resultado' = 'recusado', '6. o pedido recusado não volta para o carrinho de ninguém');
SELECT teste.visitante190();
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.meus190('ana') #>> '{0,estado}' = 'recusado', '6. o cliente lê que o garçom vai falar com ele');
RESET ROLE;
-- O outro aparelho tinha os itens no carrinho, sem internet, e lançou depois: vale a comanda.
SELECT teste.comanda190('c190-13', (teste.do_envio190('e1')).id);
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.meus190('ana') #>> '{0,estado}' = 'anotado', '6. lançado depois por quem estava sem internet, o que vale é a comanda');
RESET ROLE;
ROLLBACK;

-- ── 7. A marca na comanda ──────────────────────────────────────────
BEGIN;
SELECT teste.loja_pedindo190();
SET LOCAL ROLE anon;
SELECT teste.pede190('ana', 'e' || n) FROM generate_series(1, 5) n;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT teste.como190('caixa', 2);
SELECT teste.conferir(public.anotar_pedido_da_mesa((teste.do_envio190('e1')).id) ->> 'resultado' = 'aberto', '7. avisar que lançou, sem a marca em comanda nenhuma, não muda nada');
RESET ROLE;
SELECT teste.comanda190('c190-paga', (teste.do_envio190('e1')).id);
SELECT teste.comanda190('c190-cancelada', (teste.do_envio190('e2')).id);
SELECT teste.comanda190('c190-outra-loja', (teste.do_envio190('e3')).id, p_tenant => :B);
-- Duas saem do caixa antes de qualquer aparelho ter avisado: uma paga, outra cancelada.
DELETE FROM public.pending WHERE id = 'c190-paga';
UPDATE public.pending SET status = 'cancelada' WHERE id = 'c190-cancelada';
DELETE FROM public.pending WHERE id = 'c190-cancelada';
SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT public.anotar_pedido_da_mesa((teste.do_envio190('e1')).id) ->> 'comanda') = 'c190-paga', '7. a comanda foi paga antes de alguém avisar, e o pedido conta como anotado mesmo assim');
SELECT teste.conferir(teste.pega190('e2', 'caio') ->> 'resultado' = 'anotado', '7. a cancelada também: ela foi lançada');
SELECT teste.conferir(teste.pega190('e3', 'caio') ->> 'resultado' = 'seu', '7. a marca numa comanda de outra loja não vale nada');
RESET ROLE;
-- O item mudou de comanda antes de alguém avisar: a marca vai com ele.
SELECT teste.comanda190('c190-de', (teste.do_envio190('e4')).id);
UPDATE public.pending SET id = 'c190-para', comanda = 'c190-para', mesa = '6' WHERE id = 'c190-de';
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.pega190('e4', 'caio') ->> 'comanda' = 'c190-para', '7. transferido para outra comanda, a marca foi junto');
RESET ROLE;
-- Item sem a marca, marca estranha e comanda com lixo não anotam nem quebram.
INSERT INTO public.pending (id, comanda, mesa, items, status, total, tenant_id) VALUES
  ('c190-lixo1', '91', '5', '{"pedidoDaMesa": "x"}', 'open', 0, :A), ('c190-lixo2', '92', '5', '[{"pedidoDaMesa": null}, 3, "a"]', 'open', 0, :A), ('c190-lixo3', '93', '5', 'null', 'open', 0, :A);
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.pega190('e5', 'caio') ->> 'resultado' = 'seu', '7. comanda com lixo no lugar dos itens não anota nem quebra');
RESET ROLE;
ROLLBACK;

-- ── 8. No mesmo instante ───────────────────────────────────────────
-- Em conexões separadas (dblink): a primeira começa e ainda não terminou; a segunda
-- espera, e lê o que a primeira gravou.
CREATE EXTENSION IF NOT EXISTS dblink WITH SCHEMA teste;
SELECT set_config('teste.conexao190', format('dbname=%s host=%s port=%s user=postgres', current_database(),
  split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port')), false);
SELECT teste.loja_pedindo190();
CREATE OR REPLACE FUNCTION teste.abrir190(p_c text, p_como text) RETURNS void LANGUAGE sql AS $$
  SELECT teste.dblink_exec(p_c, format($q$ BEGIN; SET LOCAL statement_timeout = '15s'; DO $d$ BEGIN PERFORM %s; END $d$; SET LOCAL ROLE %I $q$, p_como,
    CASE WHEN p_como LIKE '%visitante%' THEN 'anon' ELSE 'authenticated' END));
$$;
SELECT teste.dblink_connect(c, current_setting('teste.conexao190')) FROM (VALUES ('um190'), ('dois190')) x(c);
-- O celular do cliente mandou, a rede engasgou, e ele tocou de novo.
SELECT teste.abrir190('um190', 'teste.visitante190()'), teste.abrir190('dois190', 'teste.visitante190()');
SELECT teste.conferir((SELECT r::jsonb ->> 'resultado' = 'enviado' FROM teste.dblink('um190', $q$ SELECT teste.pede190('ana', 'e1')::text $q$) AS t(r text)), '8. o pedido entra, e a gravação ainda não terminou');
SELECT teste.dblink_send_query('dois190', $q$ SELECT teste.pede190('ana', 'e1')::text $q$);
SELECT pg_sleep(0.4);
SELECT teste.conferir(teste.dblink_is_busy('dois190') = 1, '8. o mesmo envio repetido espera a vez');
SELECT teste.dblink_exec('um190', 'COMMIT');
SELECT teste.conferir((SELECT r::jsonb ->> 'resultado' = 'ja_recebido' FROM teste.dblink_get_result('dois190') AS t(r text)), '8. e recebe o que já entrou');
SELECT count(*) FROM teste.dblink_get_result('dois190') AS t(r text);
SELECT teste.dblink_exec('dois190', 'COMMIT');
SELECT teste.conferir((SELECT count(*) FROM public.pedidos_da_mesa) = 1, '8. um pedido só');
-- A garçom e o caixa tocam em Pôr na comanda no mesmo instante.
SELECT teste.abrir190('um190', $q$teste.como190('garcom', 1)$q$), teste.abrir190('dois190', $q$teste.como190('caixa', 2)$q$);
SELECT teste.conferir((SELECT r::jsonb ->> 'resultado' = 'seu' FROM teste.dblink('um190', $q$ SELECT teste.pega190('e1', 'gabi')::text $q$) AS t(r text)), '8. a garçom pega, e a gravação ainda não terminou');
SELECT teste.dblink_send_query('dois190', $q$ SELECT teste.pega190('e1', 'caio')::text $q$);
SELECT pg_sleep(0.4);
SELECT teste.conferir(teste.dblink_is_busy('dois190') = 1, '8. o caixa toca no mesmo instante e espera');
SELECT teste.dblink_exec('um190', 'COMMIT');
SELECT teste.conferir((SELECT r::jsonb ->> 'resultado' = 'com_outro' AND r::jsonb #>> '{pedido,pego_por}' = 'Gabi' FROM teste.dblink_get_result('dois190') AS t(r text)), '8. e lê que está com ela: só um leva para o carrinho');
SELECT count(*) FROM teste.dblink_get_result('dois190') AS t(r text);
SELECT teste.dblink_exec('dois190', 'COMMIT');
-- Ela confirma e lança; ele, que esperou o minuto, tenta logo depois.
UPDATE public.pedidos_da_mesa SET pego_em = now() - interval '5 minutes';
SELECT teste.abrir190('um190', $q$teste.como190('garcom', 1)$q$), teste.abrir190('dois190', $q$teste.como190('caixa', 2)$q$);
SELECT teste.conferir((SELECT r::jsonb ->> 'resultado' = 'seu' FROM teste.dblink('um190', $q$ SELECT teste.pega190('e1', 'gabi')::text $q$) AS t(r text)), '8. cinco minutos depois ela toca em Lançar pedido e confirma a vez');
SELECT teste.dblink_exec('um190', 'COMMIT');
SELECT teste.conferir((SELECT r::jsonb ->> 'resultado' = 'com_outro' FROM teste.dblink('dois190', $q$ SELECT teste.pega190('e1', 'caio')::text $q$) AS t(r text)), '8. enquanto a comanda dela está sendo gravada, ele não toma o lugar');
SELECT teste.comanda190('c190-8', (teste.do_envio190('e1')).id);
SELECT teste.conferir((SELECT r::jsonb ->> 'resultado' = 'anotado' AND r::jsonb ->> 'comanda' = 'c190-8' FROM teste.dblink('dois190', $q$ SELECT teste.pega190('e1', 'caio')::text $q$) AS t(r text)), '8. e, gravada, ele lê em qual comanda está');
SELECT teste.dblink_exec('dois190', 'COMMIT');
-- Só quem decide trava a mesa: com a equipe no meio de um pedido, a página do cliente lê o
-- estado dele sem esperar; e a consulta dele, sem terminar, não segura a equipe.
UPDATE public.pending SET items = '[]' WHERE id = 'c190-8';
UPDATE public.pedidos_da_mesa SET situacao = 'aberto', pego_em = NULL;
SELECT teste.abrir190('um190', $q$teste.como190('garcom', 1)$q$), teste.abrir190('dois190', 'teste.visitante190()');
SELECT count(*) FROM teste.dblink('um190', $q$ SELECT teste.pega190('e1', 'gabi')::text $q$) AS t(r text);
SELECT teste.dblink_exec('dois190', $q$ SET LOCAL lock_timeout = '500ms' $q$);
SELECT teste.conferir((SELECT r::jsonb #>> '{0,estado}' = 'enviado' FROM teste.dblink('dois190', $q$ SELECT teste.meus190('ana')::text $q$, false) AS t(r text)), '8. com a equipe pegando o pedido em outra conexão, a página do cliente não espera');
SELECT teste.dblink_exec('um190', 'COMMIT');
SELECT teste.dblink_exec('dois190', 'ROLLBACK', false);
SELECT teste.abrir190('um190', $q$teste.como190('garcom', 1)$q$), teste.abrir190('dois190', 'teste.visitante190()');
SELECT count(*) FROM teste.dblink('dois190', $q$ SELECT teste.meus190('ana')::text $q$) AS t(r text);
SELECT teste.dblink_exec('um190', $q$ SET LOCAL lock_timeout = '500ms' $q$);
SELECT teste.conferir((SELECT r::jsonb ->> 'resultado' = 'seu' FROM teste.dblink('um190', $q$ SELECT teste.pega190('e1', 'gabi')::text $q$, false) AS t(r text)), '8. e a consulta dele, sem terminar, não segura quem vai lançar');
SELECT teste.dblink_exec(c, 'ROLLBACK', false) FROM (VALUES ('um190'), ('dois190')) x(c);
UPDATE public.pending SET items = jsonb_build_array(jsonb_build_object('uid', 'u2', 'name', 'Chope 190', 'price', 12, 'qty', 2, 'pedidoDaMesa', (SELECT id FROM public.pedidos_da_mesa))) WHERE id = 'c190-8';
-- O cliente e a equipe passam a limpo o mesmo pedido, no mesmo instante: é anotado uma vez.
SELECT vez AS vez_antes FROM public.pedidos_da_mesa \gset
SELECT teste.abrir190('um190', 'teste.visitante190()'), teste.abrir190('dois190', $q$teste.como190('caixa', 2)$q$);
SELECT teste.conferir((SELECT r::jsonb #>> '{0,estado}' = 'anotado' FROM teste.dblink('um190', $q$ SELECT teste.meus190('ana')::text $q$) AS t(r text)), '8. o cliente lê anotado, e a gravação disso ainda não terminou');
SELECT teste.dblink_send_query('dois190', $q$ SELECT teste.pega190('e1', 'caio')::text $q$);
SELECT pg_sleep(0.4);
SELECT teste.dblink_exec('um190', 'COMMIT');
SELECT teste.conferir((SELECT r::jsonb ->> 'resultado' = 'anotado' FROM teste.dblink_get_result('dois190') AS t(r text)), '8. a equipe, no mesmo instante, também lê que já está na comanda');
SELECT count(*) FROM teste.dblink_get_result('dois190') AS t(r text);
SELECT teste.dblink_exec('dois190', 'COMMIT');
SELECT teste.conferir((SELECT situacao = 'anotado' AND vez = :vez_antes + 1 FROM public.pedidos_da_mesa), '8. e ele foi anotado uma vez só');
-- Gravar na comanda não espera nada daqui.
SELECT teste.abrir190('um190', $q$teste.como190('garcom', 1)$q$);
SELECT count(*) FROM teste.dblink('um190', $q$ SELECT teste.pega190('e1', 'gabi')::text $q$) AS t(r text);
SET lock_timeout = '500ms';
UPDATE public.pending SET total = 30 WHERE id = 'c190-8';
RESET lock_timeout;
SELECT teste.conferir((SELECT total = 30 FROM public.pending WHERE id = 'c190-8'), '8. com um pedido da mesa ainda sem terminar em outra conexão, gravar na comanda não espera');
SELECT teste.dblink_exec('um190', 'COMMIT');
SELECT teste.dblink_disconnect('um190'), teste.dblink_disconnect('dois190');
-- Arruma a casa: os outros cenários rodam no mesmo banco.
DELETE FROM public.pending WHERE id LIKE 'c190-%';
DELETE FROM public.comandas_arquivadas WHERE id LIKE 'c190-%';
DELETE FROM public.mesas WHERE tenant_id IN (:A, :B);
DELETE FROM public.mesa_qr_config WHERE tenant_id IN (:A, :B);
DELETE FROM public.mesa_qr_origens WHERE tenant_id IN (:A, :B);
DELETE FROM public.config WHERE key = 'outra_chave_190';
DELETE FROM public.combos WHERE id::text LIKE 'c1900000-%';
DELETE FROM public.products WHERE id BETWEEN 19001 AND 19009;
DELETE FROM public.users WHERE id BETWEEN 19001 AND 19007;
DELETE FROM auth.users WHERE id::text LIKE 'c1900000-%';
SELECT teste.conferir((SELECT count(*) FROM public.pedidos_da_mesa) = 0, '8. excluir a mesa leva os pedidos dela');

-- ── 9. O que o visitante alcança, o tempo real e a venda ───────────
BEGIN;
SELECT teste.loja_pedindo190();
SELECT teste.conferir((SELECT array_agg(p.proname::text ORDER BY p.proname) FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
    AND p.proname ~ 'pedid[oa]s?_(da|pela|do_aparelho|lancad)|mesa_pedir|mesa_meus|itens_do_salao|cardapio_para_pedir|item_pede|ref_do_item|texto_do_cliente|impressao_do_aparelho'
    AND has_function_privilege('anon', p.oid, 'EXECUTE')) = ARRAY['mesa_meus_pedidos', 'mesa_pedir'], '9. das funções desta rodada, o visitante só chama as duas da página');
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa190('SELECT * FROM public.pedidos_da_mesa') LIKE '42501%' AND teste.recusa190('SELECT aceita_pedidos FROM public.mesa_qr_config') LIKE '42501%'
  AND teste.recusa190($q$ INSERT INTO public.pedidos_da_mesa (tenant_id, mesa, aparelho, envio, itens) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', '5', 'a', 'b', '[]') $q$) LIKE '42501%',
  '9. nem lê nem grava a tabela');
SELECT teste.conferir((SELECT bool_and(teste.recusa190(f) LIKE '42501%') FROM unnest(ARRAY['SELECT public.pegar_pedido_da_mesa(gen_random_uuid(), ''a'')', 'SELECT public.recusar_pedido_da_mesa(gen_random_uuid(), ''a'')',
    'SELECT public.anotar_pedido_da_mesa(gen_random_uuid())', 'SELECT public.salvar_pedido_pela_mesa(true)', 'SELECT * FROM public.itens_do_salao(gen_random_uuid(), NULL)',
    'SELECT public.pedidos_do_aparelho(gen_random_uuid(), ''5'', ''a'')', 'SELECT public.anotar_pedidos_lancados(gen_random_uuid(), ''{}'')']) f), '9. nem chama o que é da equipe ou de dentro do banco');
RESET ROLE;
-- Logado em outra loja, jantando na A: a página é a do código, e o pedido é da A.
SET LOCAL ROLE authenticated;
SELECT teste.como190('gerente', 6, :B);
SELECT teste.conferir(teste.pede190('beto', 'z1') ->> 'resultado' = 'enviado', '9. quem está logado em outra loja pede na mesa em que está');
SELECT teste.conferir((SELECT count(*) FROM public.pedidos_da_mesa) = 0, '9. e o pedido não aparece na loja dele');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(tenant_id = :A) FROM public.pedidos_da_mesa), '9. é da loja da mesa');
SELECT teste.conferir(EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.pedidos_da_mesa'::regclass AND tgname = 'gm_transmitir' AND NOT tgisinternal)
  AND EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'pedidos_da_mesa'), '9. o pedido chega aos outros aparelhos nos dois modos do tempo real');
SELECT teste.conferir((SELECT array_agg(a.attname::text) FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey) WHERE i.indrelid = 'public.pedidos_da_mesa'::regclass AND i.indisprimary) = ARRAY['id'],
  '9. a chave é só o id: a exclusão que passa pelo tempo real não leva mesa nem loja');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM pg_constraint WHERE contype = 'f' AND confrelid = 'public.pending'::regclass AND conrelid = 'public.pedidos_da_mesa'::regclass)
  AND NOT EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_proc f ON f.oid = t.tgfoid WHERE t.tgrelid IN ('public.pending'::regclass, 'public.mesas'::regclass, 'public.sales'::regclass, 'public.vendas'::regclass)
                     AND NOT t.tgisinternal AND pg_get_functiondef(f.oid) ~* 'pedidos_da_mesa|pedidoDaMesa'), '9. nem chave estrangeira para a comanda nem gatilho nela ou na venda');
SELECT teste.conferir((SELECT bool_and(pg_get_functiondef(p.oid) !~* '(update|insert into|delete from)\s+public\.(pending|sales|vendas|comandas_arquivadas)') FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND pg_get_functiondef(p.oid) ~ 'pedidos_da_mesa'  AND p.prokind = 'f'), '9. e nenhuma função que mexe no pedido grava na comanda');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"role": "authenticated", "app_metadata": {"gastro_role": "plataforma", "tenant_id": "null"}}', true);
SELECT teste.conferir((SELECT count(*) FROM public.pedidos_da_mesa) = 0, '9. o Console da plataforma lê sem erro e não vê nada');
RESET ROLE;
ROLLBACK;

-- ── 10. A tabela não cresce sem limite ─────────────────────────────
BEGIN;
SELECT teste.loja_pedindo190();
INSERT INTO public.pedidos_da_mesa (tenant_id, mesa, aparelho, envio, itens, situacao, enviado_em)
SELECT t, '5', 'velho', 'v' || n, '[]', 'anotado', now() - make_interval(days => n) FROM generate_series(1, 6) n, unnest(ARRAY[:A, :B]::uuid[]) t;
SET LOCAL ROLE anon;
SELECT teste.pede190('ana', 'e1');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) FROM public.pedidos_da_mesa WHERE tenant_id = :A AND envio LIKE 'v%') = 3, '10. o que tem mais de três dias sai no próximo envio');
SELECT teste.conferir((SELECT count(*) FROM public.pedidos_da_mesa WHERE tenant_id = :B) = 6, '10. só do estabelecimento de quem mandou');
ROLLBACK;

-- O que se acumula na mesa. Reconferir um pedido é procurar a marca dele nas comandas, e
-- cada chamada só procura a dos que interessam a ela. Um visitante com a foto do QR Code
-- junta dezenas de pedidos vencidos e recusados, e nenhum deles pesa em quem usa a mesa.
BEGIN;
SELECT teste.loja_pedindo190();
SET LOCAL track_functions = 'all';
CREATE TEMP TABLE reconferidos190 (chamada text, mesa text, n bigint);
-- Quantas marcas uma chamada procurou, contadas pelo próprio Postgres nesta transação.
CREATE OR REPLACE FUNCTION teste.medir190(p_chamada text, p_mesa text, p_como text, p_sql text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  v_antes bigint;
BEGIN
  SELECT COALESCE(sum(f.calls), 0) INTO v_antes FROM pg_stat_xact_user_functions f WHERE f.funcname = 'comanda_do_pedido_da_mesa';
  EXECUTE 'SELECT ' || p_como;
  EXECUTE p_sql;
  INSERT INTO reconferidos190 SELECT p_chamada, p_mesa, COALESCE(sum(f.calls), 0) - v_antes FROM pg_stat_xact_user_functions f WHERE f.funcname = 'comanda_do_pedido_da_mesa';
END $$;
CREATE OR REPLACE FUNCTION teste.medir_a_mesa190(p_mesa text) RETURNS void LANGUAGE sql AS $$
  SELECT teste.medir190('o cliente manda', p_mesa, 'teste.visitante190()', format('SELECT teste.pede190(''ana'', ''m%s'', p_mesa => %L)', p_mesa, p_mesa));
  SELECT teste.medir190('o cliente consulta', p_mesa, 'teste.visitante190()', format('SELECT teste.meus190(''ana'', %L)', p_mesa));
  SELECT teste.medir190('quem não mandou consulta', p_mesa, 'teste.visitante190()', format('SELECT teste.meus190(''bia'', %L)', p_mesa));
  SELECT teste.medir190('pôr na comanda', p_mesa, 'teste.como190(''garcom'', 1)', format('SELECT teste.pega190(''m%s'', ''gabi'')', p_mesa));
  SELECT teste.medir190('avisar que lançou', p_mesa, 'teste.como190(''garcom'', 1)', format('SELECT public.anotar_pedido_da_mesa((teste.do_envio190(''m%s'')).id)', p_mesa));
  SELECT teste.medir190('não vou lançar', p_mesa, 'teste.como190(''garcom'', 1)', format('SELECT teste.recusa_pedido190(''m%s'', ''gabi'')', p_mesa));
$$;
-- Nas duas mesas há um pedido de outra pessoa à espera; na 6, mais 60 vencidos e 60 recusados.
SELECT teste.pede190('caio', 'c' || m, p_mesa => m) FROM unnest(ARRAY['5', '6']) m;
INSERT INTO public.pedidos_da_mesa (tenant_id, mesa, aparelho, envio, itens, situacao, enviado_em)
SELECT :A, '6', 'estranho', k || n, '[]', k, now() - CASE k WHEN 'aberto' THEN interval '3 hours' ELSE interval '10 minutes' END FROM generate_series(1, 60) n, unnest(ARRAY['aberto', 'recusado']) k;
SELECT teste.medir_a_mesa190('5');
SELECT teste.medir_a_mesa190('6');
SELECT teste.conferir((SELECT jsonb_object_agg(chamada, n) = '{"o cliente manda": 1, "o cliente consulta": 1, "quem não mandou consulta": 0, "pôr na comanda": 1, "avisar que lançou": 1, "não vou lançar": 1}'::jsonb
    FROM reconferidos190 WHERE mesa = '5'),
  '10. mandar reconfere os que contam no limite, consultar só os deste celular, e a equipe só o que ela tocou: ' || (SELECT string_agg(chamada || ' ' || n, ', ' ORDER BY chamada) FROM reconferidos190 WHERE mesa = '5'));
SELECT teste.conferir(NOT EXISTS (SELECT chamada, n FROM reconferidos190 WHERE mesa = '6' EXCEPT SELECT chamada, n FROM reconferidos190 WHERE mesa = '5'),
  '10. com 60 vencidos e 60 recusados na mesa, são os mesmos: ' || (SELECT string_agg(chamada || ' ' || n, ', ' ORDER BY chamada) FROM reconferidos190 WHERE mesa = '6'));
-- O dono do celular que mandou há mais de seis horas não o vê, e ninguém procura a marca dele.
UPDATE public.pedidos_da_mesa SET situacao = 'aberto', enviado_em = now() - interval '361 minutes' WHERE envio = teste.chave190('m5');
SELECT teste.medir190('consulta depois de seis horas', '5', 'teste.visitante190()', 'SELECT teste.meus190(''ana'')');
SELECT teste.conferir((SELECT n = 0 FROM reconferidos190 WHERE chamada = 'consulta depois de seis horas'), '10. o que já saiu da página do cliente também não é procurado');
ROLLBACK;
