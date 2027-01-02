-- Cenários da 20270420 (rodada 300): agendar pedido no cardápio online com a
-- loja fechada.
--
-- O QUE FALTAVA: com a loja fechada, o cliente lia "está fechado agora" e ia
-- embora. A criar_pedido_delivery recusava, e nada dizia quando a loja abre.
--
-- O que se confere aqui:
--   1. os casos do horário, os mesmos que o teste do app lê deste arquivo
--      (src/features/delivery/regras/agendamento.test.js): quando abre e que
--      horários o cliente pode escolher, com faixa que vira a meia-noite, fuso da
--      loja, tempo de preparo e dias aceitos. Com a loja aberta, só o que ainda dá
--      tempo de preparar;
--   2. o cardápio diz quando abre para toda loja com horário automático, e
--      oferece os horários só para a que ligou o agendamento;
--   3. o pedido agendado não vira comanda, nem em preparo com o aceite
--      automático ligado; o número é do dia para o qual ele é;
--   4. só vale horário que a loja ofereceu; com a loja aberta ou sem a chave,
--      tudo continua como antes;
--   5. a mensalidade, o pedido mínimo, o que acabou e o freio valem igual, e uma
--      pessoa não junta uma pilha de agendados falsos durante a noite;
--   6. começar o preparo: quem pode, a comanda igual à de um pedido normal, dois
--      aparelhos ao mesmo tempo criam uma comanda só, e ninguém começa por fora com
--      uma comanda plantada;
--   7. o que acabou ou saiu do cardápio é avisado antes de começar;
--   8. cancelar o agendado, e o que o pedido vira depois: entrega, venda e
--      Meus pedidos;
--   9. a chave dos dias só aceita os três prazos, e é da gestão.
-- A 20270420 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa180(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;

CREATE OR REPLACE FUNCTION teste.login180(p_n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('c1800000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid;
$$;
-- O token de um funcionário, como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como180(p_cargo text, p_n integer, p_tenant uuid DEFAULT 'aaaaaaaa-0000-0000-0000-000000000001') RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', teste.login180(p_n), 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_cargo, 'tenant_id', p_tenant))::text, true);
$$;

-- Um horário automático de todos os dias que está fechado agora e abre daqui a
-- duas horas, por quatro horas (pode virar a meia-noite, conforme a hora em que
-- o cenário roda).
CREATE OR REPLACE FUNCTION teste.fechado180(p_fuso text DEFAULT 'America/Sao_Paulo') RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('auto', true, 'dias', '[0,1,2,3,4,5,6]'::jsonb, 'faixas', jsonb_build_array(jsonb_build_object(
    'abre',  to_char(timezone(p_fuso, now()) + interval '2 hours', 'HH24:MI'),
    'fecha', to_char(timezone(p_fuso, now()) + interval '6 hours', 'HH24:MI'))));
$$;
CREATE OR REPLACE FUNCTION teste.aberto180(p_fuso text DEFAULT 'America/Sao_Paulo') RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('auto', true, 'dias', '[0,1,2,3,4,5,6]'::jsonb, 'faixas', jsonb_build_array(jsonb_build_object(
    'abre',  to_char(timezone(p_fuso, now()) - interval '2 hours', 'HH24:MI'),
    'fecha', to_char(timezone(p_fuso, now()) + interval '6 hours', 'HH24:MI'))));
$$;

-- O primeiro horário (ou o p_n-ésimo) que o cardápio da loja A oferece, como a
-- vitrine manda de volta.
CREATE OR REPLACE FUNCTION teste.janela180(p_n integer DEFAULT 1) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('dia', d ->> 'dia', 'hora', h)
    FROM (SELECT public.cardapio_publico('loja-a') -> 'abertura' -> 'janelas' AS j) c,
         jsonb_array_elements(CASE WHEN jsonb_typeof(c.j) = 'array' THEN c.j ELSE '[]' END) d,
         jsonb_array_elements_text(d -> 'horas') h
   ORDER BY d ->> 'dia', h OFFSET p_n - 1 LIMIT 1;
$$;

-- O pedido como a vitrine manda: entrega no Centro e Pix. `p_extra` acrescenta
-- o horário marcado ou o aparelho.
CREATE OR REPLACE FUNCTION teste.pedido180(p_itens jsonb, p_telefone text, p_extra jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object(
    'cliente',   jsonb_build_object('nome', 'Bia 180', 'telefone', p_telefone),
    'entrega',   jsonb_build_object('tipo', 'entrega', 'bairro', 'Centro', 'endereco', 'Rua X, 10', 'cidade', 'Porto Alegre'),
    'pagamento', jsonb_build_object('forma', 'cartao', 'cartao_tipo', 'debito', 'levar_maquininha', true),
    'itens',     p_itens) || p_extra;
$$;
CREATE OR REPLACE FUNCTION teste.ultimo180() RETURNS public.delivery_pedidos LANGUAGE sql SECURITY DEFINER AS $$
  SELECT p FROM public.delivery_pedidos p WHERE p.cliente_nome = 'Bia 180' ORDER BY p.created_at DESC, p.numero DESC LIMIT 1;
$$;
CREATE OR REPLACE FUNCTION teste.agendados180() RETURNS SETOF public.delivery_pedidos LANGUAGE sql SECURITY DEFINER AS $$
  SELECT p.* FROM public.delivery_pedidos p WHERE p.cliente_nome = 'Bia 180' AND p.status = 'agendado';
$$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA teste TO anon, authenticated;

-- A loja A fechada agora, com horário automático e agendando para hoje e
-- amanhã; vende a Marmita 180 com Molho (lista), Bebida (categoria) e
-- Adicionais, e o Combo 180. Quem age: Caio (caixa, 2), Gil (gerente, 3), Ana
-- (admin, 4), Gabi (garçom, 1), Zeca (caixa desligado, 5), Beto (gerente da
-- loja B, 6) e o login 9 sem cadastro.
CREATE OR REPLACE FUNCTION teste.loja180() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email, encrypted_password)
  SELECT teste.login180(n), 'pessoa180-' || n || '@teste.local', 'x' FROM generate_series(1, 9) n;
  INSERT INTO public.users (id, auth_id, name, username, role, active, tenant_id) VALUES
    (18001, teste.login180(1), 'Gabi', 'gabi180', 'garcom',  true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (18002, teste.login180(2), 'Caio', 'caio180', 'caixa',   true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (18003, teste.login180(3), 'Gil',  'gil180',  'gerente', true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (18004, teste.login180(4), 'Ana',  'ana180',  'admin',   true,  'aaaaaaaa-0000-0000-0000-000000000001'),
    (18005, teste.login180(5), 'Zeca', 'zeca180', 'caixa',   false, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (18006, teste.login180(6), 'Beto', 'beto180', 'gerente', true,  'bbbbbbbb-0000-0000-0000-000000000002');
  INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'ativo', current_date + 20, 3),
         ('bbbbbbbb-0000-0000-0000-000000000002', 'ativo', current_date + 20, 3)
  ON CONFLICT (tenant_id) DO UPDATE SET status = 'ativo', data_vencimento = current_date + 20, isento_ate = NULL;
  INSERT INTO public.config_delivery (tenant_id, aberto, horario, pedido_minimo, tempo_preparo_min, faixas_taxa, fuso, agendar_dias, aceite_automatico, permite_retirada, endereco_origem)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', false, teste.fechado180(), 0, 30, '[{"tipo":"bairro","bairro":"Centro","taxa":4}]'::jsonb, 'America/Sao_Paulo', 1, true, true, 'Rua da Loja A, 1'),
         ('bbbbbbbb-0000-0000-0000-000000000002', false, teste.fechado180(), 0, 30, '[{"tipo":"bairro","bairro":"Centro","taxa":4}]'::jsonb, 'America/Sao_Paulo', NULL, false, true, 'Rua da Loja B, 2')
  ON CONFLICT (tenant_id) DO UPDATE SET aberto = false, horario = excluded.horario, pedido_minimo = 0, tempo_preparo_min = 30,
    faixas_taxa = excluded.faixas_taxa, fuso = excluded.fuso, agendar_dias = excluded.agendar_dias, aceite_automatico = excluded.aceite_automatico,
    permite_retirada = true, endereco_origem = excluded.endereco_origem, espelhar_desabilitado = false;
  INSERT INTO public.products (id, name, price, category, tenant_id) VALUES
    (18001, 'Marmita 180',    25, 'Marmitas 180', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (18002, 'Bolo 180',       12, 'Doces 180',    'aaaaaaaa-0000-0000-0000-000000000001'),
    (18003, 'Molho verde 180', 0, 'Molhos 180',   'aaaaaaaa-0000-0000-0000-000000000001'),
    (18004, 'Molho rosé 180',  0, 'Molhos 180',   'aaaaaaaa-0000-0000-0000-000000000001'),
    (18005, 'Suco de uva 180', 9, 'Sucos 180',    'aaaaaaaa-0000-0000-0000-000000000001'),
    (18006, 'Suco de caju 180',9, 'Sucos 180',    'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000001', 18001, true),
    ('aaaaaaaa-0000-0000-0000-000000000001', 18002, true);
  INSERT INTO public.combos (id, nome, item_principal_id, modo, preco_total, ativo, tenant_id) VALUES
    ('a1800000-0000-0000-0000-000000000001', 'Combo 180', 18001, 'combo', 32, true, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.combo_produtos (combo_id, produto_id, quantidade, tenant_id) VALUES
    ('a1800000-0000-0000-0000-000000000001', 18002, 1, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.grupos_escolha (id, produto_id, nome, minimo, maximo, origem, categoria, regra_preco, ordem, tenant_id) VALUES
    ('a1801000-0000-0000-0000-000000000001', 18001, 'Molho',  0, 2, 'lista',     NULL,        'soma', 1, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('a1801000-0000-0000-0000-000000000002', 18001, 'Bebida', 0, 1, 'categoria', 'Sucos 180', 'soma', 2, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.grupo_escolha_itens (id, grupo_id, produto_id, ativo, tenant_id) VALUES
    ('a1802000-0000-0000-0000-000000000001', 'a1801000-0000-0000-0000-000000000001', 18003, true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('a1802000-0000-0000-0000-000000000002', 'a1801000-0000-0000-0000-000000000001', 18004, true, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.grupos_complemento (id, tenant_id, nome, min_escolhas, max_escolhas) VALUES
    ('a1803000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Adicionais 180', 0, 0);
  INSERT INTO public.produto_grupos (tenant_id, produto_id, grupo_id) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000001', 18001, 'a1803000-0000-0000-0000-000000000001');
  INSERT INTO public.complementos (id, tenant_id, grupo_id, nome, preco) VALUES
    ('a1804000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1803000-0000-0000-0000-000000000001', 'Ovo 180', 3);
$$;
-- Uma marmita com as escolhas todas e um bolo com observação.
CREATE OR REPLACE FUNCTION teste.itens180() RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT '[{"produto_id": 18001, "qtd": 2, "obs": "sem cebola",
            "complementos": ["a1802000-0000-0000-0000-000000000001", "cat:18005", "a1804000-0000-0000-0000-000000000001"]},
           {"produto_id": 18002, "qtd": 1}]'::jsonb;
$$;

-- ── 1. Os casos do horário, comuns ao banco e ao app ───────────────
-- `aberto` é o que delivery_aberto_agora (e deliveryDeveEstarAberto, no app)
-- responde; nulo quando o horário automático não governa. `abre` é a próxima
-- abertura, e `janelas` os horários oferecidos, tudo na hora da loja.
CREATE TABLE teste.casos180 (caso jsonb);
INSERT INTO teste.casos180 SELECT jsonb_array_elements($casos180$[
  {"nome": "à noite, fechada, abre amanhã",
   "horario": {"auto": true, "dias": [0,1,2,3,4,5,6], "faixas": [{"abre": "11:00", "fecha": "14:00"}]},
   "fuso": "America/Sao_Paulo", "preparo": 30, "dias": 1, "agora": "2027-04-20T23:30:00Z",
   "aberto": false, "abre": {"dia": "2027-04-21", "hora": "11:00"},
   "janelas": [{"dia": "2027-04-21", "horas": ["11:30", "12:00", "12:30", "13:00", "13:30"]}]},
  {"nome": "de manhã, fechada, abre hoje",
   "horario": {"auto": true, "dias": [0,1,2,3,4,5,6], "faixas": [{"abre": "11:00", "fecha": "12:30"}]},
   "fuso": "America/Sao_Paulo", "preparo": 30, "dias": 1, "agora": "2027-04-20T13:00:00Z",
   "aberto": false, "abre": {"dia": "2027-04-20", "hora": "11:00"},
   "janelas": [{"dia": "2027-04-20", "horas": ["11:30", "12:00"]}, {"dia": "2027-04-21", "horas": ["11:30", "12:00"]}]},
  {"nome": "duas faixas no dia, no intervalo entre elas",
   "horario": {"auto": true, "dias": [2, 3], "faixas": [{"abre": "8:00", "fecha": "10:00"}, {"abre": "22:30", "fecha": "00:00"}]},
   "fuso": "America/Sao_Paulo", "preparo": 30, "dias": 1, "agora": "2027-04-20T15:00:00Z",
   "aberto": false, "abre": {"dia": "2027-04-20", "hora": "22:30"},
   "janelas": [{"dia": "2027-04-20", "horas": ["23:00", "23:30"]},
               {"dia": "2027-04-21", "horas": ["08:30", "09:00", "09:30", "23:00", "23:30"]}]},
  {"nome": "a faixa vira a meia-noite e a madrugada é do dia seguinte",
   "horario": {"auto": true, "dias": [5], "faixas": [{"abre": "22:00", "fecha": "01:00"}]},
   "fuso": "America/Sao_Paulo", "preparo": 30, "dias": 3, "agora": "2027-04-22T15:00:00Z",
   "aberto": false, "abre": {"dia": "2027-04-23", "hora": "22:00"},
   "janelas": [{"dia": "2027-04-23", "horas": ["22:30", "23:00", "23:30"]}, {"dia": "2027-04-24", "horas": ["00:00", "00:30"]}]},
  {"nome": "a madrugada depois do último dia aceito fica de fora",
   "horario": {"auto": true, "dias": [5], "faixas": [{"abre": "22:00", "fecha": "01:00"}]},
   "fuso": "America/Sao_Paulo", "preparo": 30, "dias": 1, "agora": "2027-04-22T15:00:00Z",
   "aberto": false, "abre": {"dia": "2027-04-23", "hora": "22:00"},
   "janelas": [{"dia": "2027-04-23", "horas": ["22:30", "23:00", "23:30"]}]},
  {"nome": "na madrugada da faixa que virou, a loja está aberta e só vale o que dá tempo de preparar",
   "horario": {"auto": true, "dias": [5], "faixas": [{"abre": "22:00", "fecha": "01:00"}]},
   "fuso": "America/Sao_Paulo", "preparo": 15, "dias": 1, "agora": "2027-04-24T03:15:00Z",
   "aberto": true, "abre": null,
   "janelas": [{"dia": "2027-04-24", "horas": ["00:30"]}]},
  {"nome": "na mesma madrugada, com meia hora de preparo o que falta não dá mais tempo",
   "horario": {"auto": true, "dias": [5], "faixas": [{"abre": "22:00", "fecha": "01:00"}]},
   "fuso": "America/Sao_Paulo", "preparo": 30, "dias": 1, "agora": "2027-04-24T03:15:00Z",
   "aberto": true, "abre": null, "janelas": null},
  {"nome": "a loja abriu há uma hora e o preparo é de 90 minutos: nada que já nasceria atrasado",
   "horario": {"auto": true, "dias": [0,1,2,3,4,5,6], "faixas": [{"abre": "11:00", "fecha": "15:00"}]},
   "fuso": "America/Sao_Paulo", "preparo": 90, "dias": 1, "agora": "2027-04-20T15:06:00Z",
   "aberto": true, "abre": null,
   "janelas": [{"dia": "2027-04-20", "horas": ["14:00", "14:30"]}, {"dia": "2027-04-21", "horas": ["12:30", "13:00", "13:30", "14:00", "14:30"]}]},
  {"nome": "quatro minutos depois de abrir, o primeiro horário ainda vale para quem estava confirmando",
   "horario": {"auto": true, "dias": [2], "faixas": [{"abre": "11:00", "fecha": "13:30"}]},
   "fuso": "America/Sao_Paulo", "preparo": 90, "dias": 1, "agora": "2027-04-20T14:04:00Z",
   "aberto": true, "abre": null,
   "janelas": [{"dia": "2027-04-20", "horas": ["12:30", "13:00"]}]},
  {"nome": "cinco minutos depois, já não: a loja o receberia como atrasado",
   "horario": {"auto": true, "dias": [2], "faixas": [{"abre": "11:00", "fecha": "13:30"}]},
   "fuso": "America/Sao_Paulo", "preparo": 90, "dias": 1, "agora": "2027-04-20T14:05:00Z",
   "aberto": true, "abre": null,
   "janelas": [{"dia": "2027-04-20", "horas": ["13:00"]}]},
  {"nome": "só abre na segunda que vem, depois dos dias aceitos",
   "horario": {"auto": true, "dias": [1], "faixas": [{"abre": "11:00", "fecha": "13:00"}]},
   "fuso": "America/Sao_Paulo", "preparo": 30, "dias": 3, "agora": "2027-04-20T13:00:00Z",
   "aberto": false, "abre": {"dia": "2027-04-26", "hora": "11:00"}, "janelas": null},
  {"nome": "só abre às terças, e hoje é terça depois de fechar",
   "horario": {"auto": true, "dias": [2], "faixas": [{"abre": "11:00", "fecha": "12:00"}]},
   "fuso": "America/Sao_Paulo", "preparo": 0, "dias": 7, "agora": "2027-04-20T18:00:00Z",
   "aberto": false, "abre": {"dia": "2027-04-27", "hora": "11:00"},
   "janelas": [{"dia": "2027-04-27", "horas": ["11:00", "11:30"]}]},
  {"nome": "preparo de 40 minutos vai para a próxima meia hora",
   "horario": {"auto": true, "dias": [0,1,2,3,4,5,6], "faixas": [{"abre": "11:00", "fecha": "13:00"}]},
   "fuso": "America/Sao_Paulo", "preparo": 40, "dias": 1, "agora": "2027-04-20T23:30:00Z",
   "aberto": false, "abre": {"dia": "2027-04-21", "hora": "11:00"},
   "janelas": [{"dia": "2027-04-21", "horas": ["12:00", "12:30"]}]},
  {"nome": "preparo maior que a faixa não sobra horário",
   "horario": {"auto": true, "dias": [0,1,2,3,4,5,6], "faixas": [{"abre": "11:00", "fecha": "12:00"}]},
   "fuso": "America/Sao_Paulo", "preparo": 90, "dias": 7, "agora": "2027-04-20T23:30:00Z",
   "aberto": false, "abre": {"dia": "2027-04-21", "hora": "11:00"}, "janelas": null},
  {"nome": "o dia é o da loja em Manaus, que ainda não virou",
   "horario": {"auto": true, "dias": [0,1,2,3,4,5,6], "faixas": [{"abre": "11:00", "fecha": "12:00"}]},
   "fuso": "America/Manaus", "preparo": 30, "dias": 1, "agora": "2027-04-21T03:30:00Z",
   "aberto": false, "abre": {"dia": "2027-04-21", "hora": "11:00"},
   "janelas": [{"dia": "2027-04-21", "horas": ["11:30"]}]},
  {"nome": "o horário no formato antigo, com uma janela só no topo",
   "horario": {"auto": true, "dias": [0,1,2,3,4,5,6], "abre": "18:00", "fecha": "19:30"},
   "fuso": "America/Sao_Paulo", "preparo": 30, "dias": 1, "agora": "2027-04-21T01:00:00Z",
   "aberto": false, "abre": {"dia": "2027-04-21", "hora": "18:00"},
   "janelas": [{"dia": "2027-04-21", "horas": ["18:30", "19:00"]}]},
  {"nome": "horário automático desligado não diz nada",
   "horario": {"auto": false, "dias": [0,1,2,3,4,5,6], "faixas": [{"abre": "11:00", "fecha": "14:00"}]},
   "fuso": "America/Sao_Paulo", "preparo": 30, "dias": 7, "agora": "2027-04-20T23:30:00Z",
   "aberto": null, "abre": null, "janelas": null},
  {"nome": "horário automático com uma faixa pela metade não diz nada",
   "horario": {"auto": true, "dias": [0,1,2,3,4,5,6], "faixas": [{"abre": "11:00", "fecha": "14:00"}, {"abre": "18:00", "fecha": null}]},
   "fuso": "America/Sao_Paulo", "preparo": 30, "dias": 7, "agora": "2027-04-20T23:30:00Z",
   "aberto": null, "abre": null, "janelas": null},
  {"nome": "horário automático sem dia nenhum não diz nada",
   "horario": {"auto": true, "dias": [], "faixas": [{"abre": "11:00", "fecha": "14:00"}]},
   "fuso": "America/Sao_Paulo", "preparo": 30, "dias": 7, "agora": "2027-04-20T23:30:00Z",
   "aberto": null, "abre": null, "janelas": null}
]$casos180$::jsonb);

DO $$
DECLARE
  c jsonb; v_abertura jsonb; v_janelas jsonb; v_local timestamp; v_agora timestamptz;
BEGIN
  FOR c IN SELECT caso FROM teste.casos180 LOOP
    v_agora := (c ->> 'agora')::timestamptz;
    v_local := timezone(c ->> 'fuso', v_agora);
    -- O automático governa quando a resposta não depende da chave manual.
    PERFORM teste.conferir(
      CASE WHEN c -> 'aberto' = 'null'::jsonb
             THEN public.delivery_aberto_agora(c -> 'horario', true, c ->> 'fuso', v_agora)
                  AND NOT public.delivery_aberto_agora(c -> 'horario', false, c ->> 'fuso', v_agora)
           ELSE public.delivery_aberto_agora(c -> 'horario', false, c ->> 'fuso', v_agora) = (c ->> 'aberto')::boolean
                AND public.delivery_aberto_agora(c -> 'horario', true, c ->> 'fuso', v_agora) = (c ->> 'aberto')::boolean END,
      '1. aberta ou fechada: ' || (c ->> 'nome'));
    SELECT jsonb_agg(jsonb_build_object('dia', x.dia, 'horas', x.horas) ORDER BY x.dia) INTO v_janelas
      FROM (SELECT to_char(j, 'YYYY-MM-DD') AS dia, jsonb_agg(to_char(j, 'HH24:MI') ORDER BY j) AS horas
              FROM public.delivery_janelas(c -> 'horario', (c ->> 'preparo')::integer, (c ->> 'dias')::integer, v_local) j GROUP BY 1) x;
    PERFORM teste.conferir(v_janelas IS NOT DISTINCT FROM NULLIF(c -> 'janelas', 'null'::jsonb),
      '1. os horários oferecidos: ' || (c ->> 'nome') || coalesce(' ' || NULLIF(v_janelas, NULLIF(c -> 'janelas', 'null'::jsonb))::text, ''));
    IF c -> 'aberto' IS DISTINCT FROM 'true'::jsonb THEN
      v_abertura := public.delivery_abertura(c -> 'horario', c ->> 'fuso', (c ->> 'preparo')::integer, (c ->> 'dias')::integer, v_agora);
      PERFORM teste.conferir(
        CASE WHEN c -> 'abre' = 'null'::jsonb THEN v_abertura IS NULL
             ELSE v_abertura = (c -> 'abre') || jsonb_build_object('hoje', to_char(v_local, 'YYYY-MM-DD'), 'janelas', c -> 'janelas') END,
        '1. quando abre: ' || (c ->> 'nome'));
    END IF;
  END LOOP;
END $$;
-- As duas regras do banco concordam em horários sorteados. Para cada um, oito
-- meias horas sorteadas nos dias seguintes: a oferecida é a que tem a loja aberta
-- nela e também no tempo de preparo antes dela, e ainda dá tempo de preparar.
SELECT setseed(0.18);
CREATE TEMP TABLE sorteio180 AS
  SELECT jsonb_build_object('auto', true,
           'dias', (SELECT coalesce(jsonb_agg(d), '[]') FROM generate_series(0, 6) d WHERE random() < 0.6 + n * 0),
           'faixas', jsonb_build_array(jsonb_build_object(
             'abre',  to_char(time '00:00' + make_interval(mins => (random() * 1435)::int), 'HH24:MI'),
             'fecha', to_char(time '00:00' + make_interval(mins => (random() * 1435)::int), 'HH24:MI')))) AS horario,
         (random() * 90)::int AS preparo,
         timestamp '2027-04-20 00:00' + make_interval(mins => (random() * 10000)::int) AS agora
    FROM generate_series(1, 60) n;
CREATE TEMP TABLE meias180 AS
  SELECT s.*, x.em, x.em IN (SELECT public.delivery_janelas(s.horario, s.preparo, 3, s.agora)) AS oferecida
    FROM sorteio180 s
   CROSS JOIN LATERAL (SELECT date_trunc('hour', s.agora) + make_interval(mins => 30 * (2 + (random() * 130)::int + k * 0)) AS em FROM generate_series(1, 8) k) x
         -- Faixa de quase um dia inteiro emenda com a do dia seguinte, e a loja que
         -- não chegou a fechar não espera o preparo de novo.
   WHERE x.em::date <= s.agora::date + 3
     AND NOT EXISTS (SELECT 1 FROM public.delivery_faixas_do_horario(s.horario) f WHERE f.fecha - f.abre >= 1440 - s.preparo);
SELECT teste.conferir((SELECT count(*) FILTER (WHERE oferecida) > 50 AND count(*) FILTER (WHERE NOT oferecida) > 50
      AND bool_and(oferecida = (public.delivery_aberto_agora(m.horario, false, 'UTC', m.em AT TIME ZONE 'UTC')
                                AND public.delivery_aberto_agora(m.horario, false, 'UTC', (m.em - make_interval(mins => m.preparo)) AT TIME ZONE 'UTC')
                                AND m.em - make_interval(mins => m.preparo) > m.agora - interval '5 minutes'))
    FROM meias180 m), '1. em horários sorteados, o oferecido é o que cabe com a loja aberta e o preparo feito');
SELECT teste.conferir((SELECT count(*) = 0 FROM public.delivery_janelas(teste.fechado180(), 2147483647, 7, now()::timestamp))
                  AND (SELECT count(*) = 0 FROM public.delivery_janelas(teste.fechado180(), 30, NULL, now()::timestamp))
                  AND (SELECT count(*) = 0 FROM public.delivery_janelas(NULL, 30, 7, now()::timestamp)),
  '1. preparo absurdo, sem os dias ou sem o horário: nenhum horário, e nenhum erro');

-- ── 2. O cardápio ──────────────────────────────────────────────────
BEGIN;
SELECT teste.loja180();
SET LOCAL ROLE anon;
SELECT teste.conferir((SELECT (c ->> 'aberto')::boolean IS FALSE
      AND c -> 'abertura' ->> 'hoje' = to_char(timezone('America/Sao_Paulo', now()), 'YYYY-MM-DD')
      AND c -> 'abertura' ->> 'dia'  = to_char(timezone('America/Sao_Paulo', now()) + interval '2 hours', 'YYYY-MM-DD')
      AND c -> 'abertura' ->> 'hora' = to_char(timezone('America/Sao_Paulo', now()) + interval '2 hours', 'HH24:MI')
      AND jsonb_typeof(c -> 'abertura' -> 'janelas') = 'array'
    FROM (SELECT public.cardapio_publico('loja-a') AS c) x), '2. a loja que agenda diz quando abre e oferece os horários');
SELECT teste.conferir((SELECT c -> 'abertura' ->> 'hora' IS NOT NULL AND c -> 'abertura' -> 'janelas' = 'null'::jsonb
    FROM (SELECT public.cardapio_publico('loja-b') AS c) x), '2. a loja que não ligou o agendamento diz quando abre, e não oferece horário');
SELECT teste.conferir(teste.recusa180('SELECT public.delivery_abertura(''{}''::jsonb, ''UTC'', 30, 7)') LIKE '42501%'
                  AND teste.recusa180('SELECT public.delivery_janelas(''{}''::jsonb, 30, 7, now()::timestamp)') LIKE '42501%'
                  AND teste.recusa180('SELECT public.delivery_lancar_comanda(gen_random_uuid(), ''x'', ''{}''::jsonb, now())') LIKE '42501%'
                  AND teste.recusa180('SELECT public.delivery_em_falta(gen_random_uuid(), gen_random_uuid())') LIKE '42501%'
                  AND teste.recusa180('SELECT public.comecar_pedido_agendado(gen_random_uuid())') LIKE '42501%',
  '2. o visitante só chama o cardápio e o pedido, nenhuma das funções de dentro');
RESET ROLE;
UPDATE public.config_delivery SET horario = teste.aberto180() WHERE tenant_id = :A;
UPDATE public.config_delivery SET horario = '{}'::jsonb, agendar_dias = 7 WHERE tenant_id = :B;
SELECT teste.conferir((SELECT (c ->> 'aberto')::boolean AND NOT c ? 'abertura' FROM (SELECT public.cardapio_publico('loja-a') AS c) x),
  '2. com a loja aberta o cardápio volta como antes');
SELECT teste.conferir((SELECT (c ->> 'aberto')::boolean IS FALSE AND c -> 'abertura' = 'null'::jsonb FROM (SELECT public.cardapio_publico('loja-b') AS c) x),
  '2. fechada na mão, sem horário automático: não diz quando abre nem oferece horário, mesmo com a chave ligada');
ROLLBACK;

-- ── 3. O pedido agendado ───────────────────────────────────────────
BEGIN;
SELECT teste.loja180();
CREATE TEMP TABLE r180 (etapa text PRIMARY KEY, v jsonb);
GRANT ALL ON r180 TO anon, authenticated;
SET LOCAL ROLE anon;
INSERT INTO r180 SELECT 'janela', teste.janela180(3);
INSERT INTO r180 SELECT 'agendado', public.criar_pedido_delivery('loja-a', teste.pedido180(teste.itens180(), '51987650180',
  jsonb_build_object('agendar_para', teste.janela180(3), 'dispositivo_id', 'd1800000-0000-4000-8000-000000000001')));
RESET ROLE;
SELECT teste.conferir((SELECT v ->> 'status' = 'agendado' AND v -> 'agendado' = (SELECT v FROM r180 WHERE etapa = 'janela') AND (v ->> 'ok')::boolean
    FROM r180 WHERE etapa = 'agendado'), '3. a resposta diz que o pedido ficou agendado, com o dia e a hora');
SELECT teste.conferir((SELECT p.status = 'agendado'
      AND to_char(timezone('America/Sao_Paulo', p.agendado_para), 'YYYY-MM-DD HH24:MI') = (SELECT (v ->> 'dia') || ' ' || (v ->> 'hora') FROM r180 WHERE etapa = 'janela')
      AND p.comecar_em = p.agendado_para - interval '30 minutes' AND p.agendado_em = now()
      AND p.total = 2 * 28 + 12 + 4 FROM teste.ultimo180() p),
  '3. nasce agendado mesmo com o aceite automático, com a hora marcada, a de começar e o preço de agora');
SELECT teste.conferir((SELECT count(*) = 0 FROM public.pending c WHERE c.created_by = 'delivery' AND c.created_at = now())
                  AND (SELECT p.pending_id IS NULL AND p.comanda_agendada IS NOT NULL FROM teste.ultimo180() p),
  '3. nenhuma comanda: não vai para a cozinha, para o caixa nem para a impressora, e o pedido não diz que id ela vai ter');
SELECT teste.conferir((SELECT p.numero ~ ('^' || replace(substr((SELECT v ->> 'dia' FROM r180 WHERE etapa = 'janela'), 3), '-', '') || '-[0-9]{3}$') FROM teste.ultimo180() p),
  '3. o número é do dia para o qual o pedido é, e não do dia em que foi feito');
SELECT teste.conferir((SELECT count(*) = 2 FROM public.delivery_pedido_itens i, teste.ultimo180() p WHERE i.pedido_id = p.id)
  AND EXISTS (SELECT 1 FROM public.clientes WHERE tenant_id = :A AND telefone = '51987650180'),
  '3. os itens e o cadastro do cliente entram como em todo pedido');
SET LOCAL ROLE anon;
SELECT teste.conferir((SELECT m -> 0 ->> 'status' = 'agendado'
      AND (m -> 0 -> 'agendado') - 'em' = (SELECT v FROM r180 WHERE etapa = 'janela')
      AND (m -> 0 -> 'agendado' ->> 'em')::timestamptz > now()
      AND NOT (m -> 0) ?| ARRAY['id', 'comanda_agendada', 'cliente_telefone', 'comecar_em']
    FROM (SELECT public.meus_pedidos_delivery('loja-a', 'd1800000-0000-4000-8000-000000000001') AS m) x),
  '3. Meus pedidos mostra o pedido agendado, com o dia e a hora da loja');
-- A retirada também agenda.
SELECT teste.conferir((SELECT x.v ->> 'status' = 'agendado' AND x.v ->> 'tipo' = 'retirada' AND x.v ->> 'endereco_retirada' = 'Rua da Loja A, 1'
    FROM (SELECT public.criar_pedido_delivery('loja-a', teste.pedido180('[{"produto_id": 18002, "qtd": 1}]', '51987650181',
      jsonb_build_object('agendar_para', teste.janela180(1), 'entrega', '{"tipo": "retirada"}'::jsonb))) AS v) x), '3. a retirada também agenda');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 2 AND bool_and(length(p.comanda_agendada ->> 'comanda') <= 32
      AND p.comanda_agendada ->> 'comanda' = CASE p.tipo_entrega WHEN 'retirada' THEN 'Retirada ' ELSE 'Delivery ' END
        || p.numero || ', para ' || to_char(timezone('America/Sao_Paulo', p.agendado_para), 'HH24:MI'))
    FROM public.delivery_pedidos p WHERE p.cliente_nome = 'Bia 180' AND p.status = 'agendado'),
  '3. a comanda guardada diz no nome para que hora é, e cabe na linha do papel de 58 mm');
ROLLBACK;

-- ── 4. Só o horário que a loja ofereceu ────────────────────────────
BEGIN;
SELECT teste.loja180();
CREATE OR REPLACE FUNCTION teste.agendar180(p_janela jsonb) RETURNS text LANGUAGE sql AS $$
  SELECT teste.recusa180(format('SELECT public.criar_pedido_delivery(''loja-a'', %L)',
    teste.pedido180('[{"produto_id": 18002, "qtd": 1}]', '51987650182', jsonb_build_object('agendar_para', p_janela))));
$$;
SET LOCAL ROLE anon;
SELECT teste.conferir(count(*) = 0, '4. recusa horário inventado, passado, longe, quebrado ou malfeito, sempre com o mesmo recado: ' || coalesce(string_agg(x.j || ' ' || coalesce(teste.agendar180(x.j::jsonb), 'PASSOU'), '; '), ''))
  FROM (SELECT unnest(ARRAY[
      teste.janela180(1) || '{"hora": "12:07"}',
      jsonb_build_object('dia', to_char(timezone('America/Sao_Paulo', now()) - interval '1 day', 'YYYY-MM-DD'), 'hora', teste.janela180(1) ->> 'hora'),
      jsonb_build_object('dia', to_char(timezone('America/Sao_Paulo', now()) + interval '3 days', 'YYYY-MM-DD'), 'hora', teste.janela180(1) ->> 'hora'),
      '{"dia": "hoje", "hora": "agora"}', '{"dia": "2027-02-31", "hora": "25:99"}', '{}', '[]', '"2027-04-21T11:30"', '1', 'true',
      '{"dia": null, "hora": null}', '{"dia": ["2027-04-21"], "hora": {"a": 1}}']::jsonb[])::text AS j) x
 WHERE teste.agendar180(x.j::jsonb) IS DISTINCT FROM 'GMV02 Esse horário não está mais disponível. Escolha outro horário para agendar.';
SELECT teste.conferir(teste.agendar180('null') = 'P0001 Estabelecimento fechado para pedidos no momento.'
                  AND teste.recusa180(format('SELECT public.criar_pedido_delivery(''loja-a'', %L)', teste.pedido180('[{"produto_id": 18002, "qtd": 1}]', '51987650182')))
                      = 'P0001 Estabelecimento fechado para pedidos no momento.',
  '4. sem horário marcado, a loja fechada recusa como sempre: nada vai para agora');
RESET ROLE;
CREATE TEMP TABLE j180 AS SELECT teste.janela180(4) AS j;
GRANT SELECT ON j180 TO anon;
UPDATE public.config_delivery SET agendar_dias = NULL WHERE tenant_id = :A;
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.agendar180((SELECT j FROM j180)) LIKE 'GMV02 %', '4. com o agendamento desligado, o horário que existia não vale');
RESET ROLE;
UPDATE public.config_delivery SET agendar_dias = 1, horario = jsonb_set(horario, '{auto}', 'false') WHERE tenant_id = :A;
SELECT teste.conferir(teste.agendar180((SELECT j FROM j180)) LIKE 'GMV02 %', '4. com o horário automático desligado, também não');
-- A loja abriu com o cliente na tela.
UPDATE public.config_delivery SET horario = teste.aberto180() WHERE tenant_id = :A;
CREATE TEMP TABLE aberta180 AS SELECT jsonb_build_object('dia', to_char(j, 'YYYY-MM-DD'), 'hora', to_char(j, 'HH24:MI')) AS j
  FROM public.delivery_janelas(teste.aberto180(), 30, 1, timezone('America/Sao_Paulo', now())) j ORDER BY 1 LIMIT 1;
GRANT SELECT ON aberta180 TO anon;
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.agendar180((SELECT j FROM aberta180)) IS NULL AND (SELECT status = 'agendado' FROM teste.ultimo180()),
  '4. a loja abriu enquanto ele confirmava: o pedido marcado continua marcado');
RESET ROLE;
-- Com o preparo de 90 minutos, a próxima meia hora está na faixa, mas a hora de
-- começar já passou há pelo menos uma hora.
UPDATE public.config_delivery SET tempo_preparo_min = 90 WHERE tenant_id = :A;
CREATE TEMP TABLE tarde180 AS SELECT jsonb_build_object('dia', to_char(em, 'YYYY-MM-DD'), 'hora', to_char(em, 'HH24:MI')) AS j
  FROM (SELECT date_bin('30 minutes', timezone('America/Sao_Paulo', now()), '2027-01-01') + interval '30 minutes' AS em) x;
CREATE TEMP TABLE cabe180 AS SELECT jsonb_build_object('dia', to_char(j, 'YYYY-MM-DD'), 'hora', to_char(j, 'HH24:MI')) AS j
  FROM public.delivery_janelas(teste.aberto180(), 90, 1, timezone('America/Sao_Paulo', now())) j ORDER BY j LIMIT 1;
GRANT SELECT ON tarde180, cabe180 TO anon;
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.agendar180((SELECT j FROM tarde180)) LIKE 'GMV02 %', '4. com a loja aberta, o horário que não dá mais tempo de preparar é recusado');
SELECT teste.conferir(teste.agendar180((SELECT j FROM cabe180)) IS NULL
  AND (SELECT count(*) = 2 AND bool_and(comecar_em > now() - interval '5 minutes') FROM teste.agendados180()),
  '4. e o primeiro que cabe entra: nenhum pedido nasce atrasado');
CREATE TEMP TABLE agora180 AS SELECT public.criar_pedido_delivery('loja-a', teste.pedido180('[{"produto_id": 18002, "qtd": 1}]', '51987650183')) AS v;
RESET ROLE;
SELECT teste.conferir((SELECT v ->> 'status' = 'recebido' AND v -> 'agendado' = 'null'::jsonb FROM agora180)
  AND (SELECT count(*) = 1 FROM public.pending c WHERE c.created_by = 'delivery' AND c.created_at = now()),
  '4. e o pedido sem horário, com a loja aberta, vai para agora com a comanda, como sempre');
ROLLBACK;

-- ── 5. As travas de todo pedido valem para o agendado ──────────────
BEGIN;
SELECT teste.loja180();
CREATE OR REPLACE FUNCTION teste.agendar_com180(p_itens jsonb, p_telefone text, p_extra jsonb DEFAULT '{}') RETURNS text LANGUAGE sql AS $$
  SELECT teste.recusa180(format('SELECT public.criar_pedido_delivery(''loja-a'', %L)',
    teste.pedido180(p_itens, p_telefone, jsonb_build_object('agendar_para', teste.janela180(1)) || p_extra)));
$$;
INSERT INTO public.produtos_em_falta (tenant_id, produto_id, acabou_por) VALUES (:A, 18002, 'Gil');
SELECT teste.conferir(teste.agendar_com180('[{"produto_id": 18002, "qtd": 1}]', '51987650184') = 'P0001 Bolo 180 acabou, tire da sacola para continuar.',
  '5. o que acabou não entra no pedido agendado');
UPDATE public.config_delivery SET pedido_minimo = 100 WHERE tenant_id = :A;
SELECT teste.conferir(teste.agendar_com180('[{"produto_id": 18001, "qtd": 1}]', '51987650184') LIKE 'P0001 Pedido abaixo do mínimo%', '5. o pedido mínimo vale');
UPDATE public.config_delivery SET pedido_minimo = 0 WHERE tenant_id = :A;
-- O agendado fica em aberto até o dia seguinte, e à noite ninguém está vendo: além
-- dos freios de sempre, três em aberto por aparelho.
SELECT teste.conferir((SELECT count(*) FILTER (WHERE r IS NULL) = 3 AND count(*) FILTER (WHERE r = '23514 Você já tem 3 pedidos agendados aqui. Para marcar mais, fale com o estabelecimento.') = 1
    FROM (SELECT teste.agendar_com180('[{"produto_id": 18001, "qtd": 1}]', '5198765019' || n, '{"dispositivo_id": "d1800000-0000-4000-8000-000000000002"}') AS r FROM generate_series(1, 4) n) x),
  '5. três agendados em aberto por aparelho, com telefones diferentes; o quarto é recusado com o que fazer');
UPDATE public.delivery_pedidos SET status = 'cancelado' WHERE cliente_nome = 'Bia 180' AND status = 'agendado';
SELECT teste.conferir((SELECT count(*) FILTER (WHERE r IS NULL) = 2 AND count(*) FILTER (WHERE r LIKE '23514 Muitos pedidos feitos daqui%') = 1
    FROM (SELECT teste.agendar_com180('[{"produto_id": 18001, "qtd": 1}]', '5198765020' || n, '{"dispositivo_id": "d1800000-0000-4000-8000-000000000002"}') AS r FROM generate_series(1, 3) n) x),
  '5. cancelar libera a vaga, e o freio de cinco pedidos em dez minutos continua contando os cancelados');
UPDATE public.assinaturas SET status = 'bloqueado', data_vencimento = current_date - 60 WHERE tenant_id = :A;
SELECT teste.conferir(teste.agendar_com180('[{"produto_id": 18001, "qtd": 1}]', '51987650199') LIKE 'GMV01 %', '5. a loja bloqueada pela mensalidade recusa antes de tudo');
ROLLBACK;

-- ── 5, de novo: uma pessoa e a noite inteira ───────────────────────
-- Achado da revisão de segurança: com os freios contando minutos, um endereço de
-- rede só juntou 780 agendados numa noite. Aqui o tempo anda de verdade: envelhecer
-- soma minutos a tudo que já foi gravado.
BEGIN;
SELECT teste.loja180();
UPDATE public.config_delivery SET agendar_dias = 1 WHERE tenant_id = :B;
INSERT INTO public.products (id, name, price, category, tenant_id) VALUES (18007, 'Pão 180', 9, 'Pães 180', :B);
INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel) VALUES (:B, 18007, true);
CREATE OR REPLACE FUNCTION teste.noite180(p_loja text, p_n integer, p_telefone text DEFAULT NULL, p_agendar boolean DEFAULT true) RETURNS text LANGUAGE sql AS $$
  SELECT teste.recusa180(format('SELECT public.criar_pedido_delivery(%L, %L)', p_loja, teste.pedido180(
    jsonb_build_array(jsonb_build_object('produto_id', CASE p_loja WHEN 'loja-a' THEN 18002 ELSE 18007 END, 'qtd', 1)),
    COALESCE(p_telefone, '51988' || lpad(p_n::text, 6, '0')),
    jsonb_build_object('dispositivo_id', 'd1810000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))
      || CASE WHEN p_agendar THEN jsonb_build_object('agendar_para', teste.janela180(1)) ELSE '{}' END)));
$$;
CREATE OR REPLACE FUNCTION teste.envelhecer180(p_min integer) RETURNS void LANGUAGE sql AS $$
  UPDATE public.delivery_pedidos SET created_at = created_at - make_interval(mins => p_min) WHERE cliente_nome = 'Bia 180';
  UPDATE public.delivery_origens SET criado_em = criado_em - make_interval(mins => p_min) WHERE tenant_id IN ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002');
$$;
-- O aparelho, sem origem de rede no cabeçalho e um telefone por pedido.
CREATE TEMP TABLE tel180 AS SELECT 0 AS n, NULL::text AS r;
DO $$
BEGIN
  FOR n IN 1..4 LOOP
    INSERT INTO tel180 SELECT n, teste.noite180('loja-a', 1, '5198765018' || n);
    PERFORM teste.envelhecer180(30);
  END LOOP;
END $$;
SELECT teste.conferir((SELECT bool_and(r IS NULL) FROM tel180 WHERE n BETWEEN 1 AND 3)
  AND (SELECT r = '23514 Você já tem 3 pedidos agendados aqui. Para marcar mais, fale com o estabelecimento.' FROM tel180 WHERE n = 4),
  '5. três agendados em aberto por aparelho, mesmo um de cada vez, trocando de telefone e a noite toda');
SELECT teste.conferir(teste.noite180('loja-b', 1, '51987650185') IS NULL AND teste.noite180('loja-a', 6, '51987650189') IS NULL,
  '5. a conta é da loja: o mesmo aparelho agenda na loja B, e outro cliente agenda na A');
-- O telefone não entra na conta: quem soubesse o de outra pessoa ocuparia as vagas
-- dela, e pela recusa saberia que ela tem pedido marcado ali.
DO $$
BEGIN
  FOR n IN 5..8 LOOP
    PERFORM teste.envelhecer180(30);
    INSERT INTO tel180 SELECT n, teste.noite180('loja-a', 20 + n, '51987650188');
  END LOOP;
END $$;
SELECT teste.conferir((SELECT count(*) = 4 AND bool_and(r IS NULL) FROM tel180 WHERE n BETWEEN 5 AND 8), '5. a recusa não conta a um estranho quantos pedidos um telefone tem marcados');
SELECT teste.envelhecer180(30);
SELECT teste.como180('caixa', 2);
SELECT teste.conferir((public.comecar_pedido_agendado((SELECT id FROM teste.agendados180() WHERE cliente_telefone = '51987650181' AND tenant_id = :A ORDER BY numero LIMIT 1)) ->> 'ok')::boolean
  AND teste.noite180('loja-a', 1, '51987650186') IS NULL, '5. começar um libera a vaga');
SELECT teste.envelhecer180(30);
UPDATE public.config_delivery SET horario = teste.aberto180() WHERE tenant_id = :A;
SELECT teste.conferir(teste.noite180('loja-a', 1, '51987650187', false) IS NULL, '5. com a loja aberta, quem tem três agendados pede para agora como sempre');
UPDATE public.config_delivery SET horario = teste.fechado180() WHERE tenant_id = :A;
-- A origem de rede: um pedido a cada meia hora, cada um com telefone e aparelho.
SELECT teste.envelhecer180(30);
SELECT set_config('request.headers', '{"x-forwarded-for": "198.51.100.180"}', true);
CREATE TEMP TABLE noite180 AS SELECT 0 AS n, NULL::text AS r;
DO $$
BEGIN
  FOR n IN 1..21 LOOP
    INSERT INTO noite180 SELECT n, teste.noite180('loja-a', 100 + n);
    PERFORM teste.envelhecer180(30);
  END LOOP;
END $$;
SELECT teste.conferir((SELECT count(*) = 20 AND bool_and(r IS NULL) FROM noite180 WHERE n BETWEEN 1 AND 20)
  AND (SELECT r = '23514 Já foram agendados muitos pedidos por esta internet. Tente por outra internet, ou peça quando o estabelecimento abrir.' FROM noite180 WHERE n = 21),
  '5. vinte agendados em doze horas por endereço de rede, trocando de telefone e de aparelho');
SELECT teste.conferir(teste.noite180('loja-b', 130) IS NULL, '5. o endereço que encheu a cota na loja A agenda na B');
UPDATE public.config_delivery SET horario = teste.aberto180() WHERE tenant_id = :A;
SELECT teste.conferir(teste.noite180('loja-a', 131, NULL, false) IS NULL, '5. e pede para agora na A, com a loja aberta');
UPDATE public.config_delivery SET horario = teste.fechado180() WHERE tenant_id = :A;
SELECT set_config('request.headers', '{"x-forwarded-for": "198.51.100.181"}', true);
SELECT teste.conferir(teste.noite180('loja-a', 132) IS NULL, '5. outro endereço agenda na A: a loja não tem teto, e ninguém fecha a agenda dela');
SELECT set_config('request.headers', '{"x-forwarded-for": "198.51.100.180"}', true);
SELECT teste.envelhecer180(120);
SELECT teste.conferir(teste.noite180('loja-a', 133) IS NULL, '5. passadas doze horas do primeiro, a vaga volta');
SELECT teste.conferir((SELECT count(*) BETWEEN 15 AND 20 FROM public.delivery_origens WHERE tenant_id = :A AND origem_hash = md5(:A || '|agendado|198.51.100.180'))
  AND NOT EXISTS (SELECT 1 FROM public.delivery_origens WHERE origem_hash LIKE '%198.51%'),
  '5. a marca do endereço some depois de doze horas, e nunca é o endereço');
SELECT set_config('request.headers', '', true);
ROLLBACK;

-- ── 6. Começar o preparo ───────────────────────────────────────────
BEGIN;
SELECT teste.loja180();
CREATE TEMP TABLE p180 (qual text PRIMARY KEY, id uuid);
GRANT ALL ON p180 TO anon, authenticated;
SELECT public.criar_pedido_delivery('loja-a', teste.pedido180(teste.itens180(), '51987650180', jsonb_build_object('agendar_para', teste.janela180(1), 'dispositivo_id', 'd1800000-0000-4000-8000-000000000001')));
INSERT INTO p180 SELECT 'agendado', (teste.ultimo180()).id;
CREATE OR REPLACE FUNCTION teste.comecar180(p_mesmo_assim boolean DEFAULT false) RETURNS text LANGUAGE sql AS $$
  SELECT teste.recusa180(format('SELECT public.comecar_pedido_agendado(%L, %L)', (SELECT id FROM p180 WHERE qual = 'agendado'), p_mesmo_assim));
$$;
-- O que o aviso do Caixa lê, sem passar pela tela do Delivery (ajuste 1).
CREATE OR REPLACE FUNCTION teste.aviso180() RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(p.numero || ' ' || p.cliente_nome || ' ' || p.cliente_telefone, ', ')
    FROM (SELECT id, numero, cliente_nome, cliente_telefone, total, tipo_entrega, status, created_at, agendado_para, comecar_em
            FROM public.delivery_pedidos WHERE status = 'agendado') p;
$$;
GRANT EXECUTE ON FUNCTION teste.aviso180() TO authenticated;
SET LOCAL ROLE authenticated;
SELECT teste.como180('caixa', 2);
SELECT teste.conferir(teste.aviso180() ~ '^[0-9]{6}-[0-9]{3} Bia 180 51987650180$', '6. o caixa lê os agendados da loja dele, para o aviso da hora');
SELECT teste.como180('caixa', 6, :B);
SELECT teste.conferir(teste.aviso180() IS NULL, '6. o caixa da loja B não lê o agendado da loja A');
SELECT teste.como180('garcom', 1);
SELECT teste.conferir(teste.aviso180() IS NULL, '6. o garçom não lê os pedidos do delivery');
SELECT teste.conferir(teste.comecar180() LIKE '42501 %', '6. o garçom não começa');
SELECT teste.como180('caixa', 5);
SELECT teste.conferir(teste.comecar180() LIKE '42501 %', '6. o caixa desligado, com o token ainda valendo, não começa');
SELECT teste.como180('admin', 9);
SELECT teste.conferir(teste.comecar180() LIKE '42501 %', '6. o login sem cadastro não começa');
SELECT teste.como180('gerente', 6, :B);
SELECT teste.conferir(teste.comecar180() LIKE 'P0002 %', '6. o gerente da loja B não acha o pedido da loja A');
SELECT teste.como180('caixa', 2);
SELECT teste.conferir(teste.recusa180(format('UPDATE public.delivery_pedidos SET status = ''em_preparo'' WHERE id = %L', (SELECT id FROM p180))) = '23514 Este pedido é agendado. Toque em Começar o preparo para mandar para a cozinha.'
                  AND teste.recusa180(format('UPDATE public.delivery_pedidos SET status = ''recebido'' WHERE id = %L', (SELECT id FROM p180))) LIKE '23514 %'
                  AND teste.recusa180(format('UPDATE public.delivery_pedidos SET status = ''entregue'' WHERE id = %L', (SELECT id FROM p180))) LIKE '23514 %'
                  AND teste.recusa180(format('UPDATE public.delivery_pedidos SET agendado_para = now() WHERE id = %L', (SELECT id FROM p180))) LIKE '42501 %'
                  AND teste.recusa180(format('UPDATE public.delivery_pedidos SET comanda_agendada = ''{}'' WHERE id = %L', (SELECT id FROM p180))) LIKE '42501 %',
  '6. a tela antiga, ou quem chama a API direto, não começa o agendado nem muda a hora dele');
RESET ROLE;
UPDATE public.assinaturas SET status = 'bloqueado', data_vencimento = current_date - 60 WHERE tenant_id = :A;
SELECT teste.conferir(teste.comecar180() = '42501 O estabelecimento está bloqueado pela mensalidade.', '6. a loja bloqueada pela mensalidade não começa');
UPDATE public.assinaturas SET status = 'ativo', data_vencimento = current_date + 20 WHERE tenant_id = :A;
SELECT teste.conferir((SELECT status = 'agendado' FROM public.delivery_pedidos WHERE id = (SELECT id FROM p180))
                  AND (SELECT count(*) = 0 FROM public.pending WHERE created_by = 'delivery' AND created_at = now()), '6. nenhuma recusa deixou rastro');
-- Começar por fora. Achado da revisão de segurança: quem tem token de caixa, mesmo
-- já desligado, criava uma comanda vazia em pending com o id que o pedido guardava e
-- mudava o status direto na API. A cozinha recebia a vazia, e a de verdade se perdia.
CREATE OR REPLACE FUNCTION teste.plantar180(p_tenant uuid) RETURNS text LANGUAGE sql AS $$
  SELECT teste.recusa180(format('INSERT INTO public.pending (id, tenant_id, comanda, items, created_by) VALUES (%L, %L, ''Plantada 180'', ''[]'', ''delivery'')',
    COALESCE((teste.ultimo180()).pending_id, 'dlv_plantada180'), p_tenant));
$$;
GRANT EXECUTE ON FUNCTION teste.plantar180(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION teste.por_fora180() RETURNS text LANGUAGE sql AS $$
  SELECT teste.recusa180(format('UPDATE public.delivery_pedidos SET status = ''em_preparo'' WHERE id = %L', (SELECT id FROM p180 WHERE qual = 'agendado')));
$$;
GRANT EXECUTE ON FUNCTION teste.por_fora180() TO authenticated;
SET LOCAL ROLE authenticated;
SELECT teste.como180('caixa', 5);
-- Desde a 20270513 (rodada 335) o app não grava comanda com o id do delivery:
-- a plantada é recusada já na gravação.
SELECT teste.conferir(teste.plantar180(:A) LIKE '42501 %' AND teste.por_fora180() = '23514 Este pedido é agendado. Toque em Começar o preparo para mandar para a cozinha.',
  '6. o caixa desligado não planta a comanda vazia, e mesmo assim não começa por fora');
SELECT teste.como180('gerente', 3);
SELECT teste.conferir(teste.por_fora180() = '23514 Este pedido é agendado. Toque em Começar o preparo para mandar para a cozinha.'
  AND teste.recusa180(format('UPDATE public.delivery_pedidos SET status = ''em_preparo'', pending_id = ''dlv_plantada180'' WHERE id = %L', (SELECT id FROM p180 WHERE qual = 'agendado'))) LIKE '23514 %',
  '6. nem o gerente ativo, pela API: começar é só pela função');
RESET ROLE;
-- A plantada gravada por fora do app (pelo dono do banco), para conferir que
-- mesmo assim o id da comanda é sorteado na hora de começar.
SELECT teste.conferir(teste.plantar180(:A) IS NULL, '6. (a comanda plantada por fora do app)');
SELECT teste.conferir((SELECT p.status = 'agendado' AND p.pending_id IS NULL AND jsonb_array_length(p.comanda_agendada -> 'items') = 2 FROM teste.ultimo180() p),
  '6. o pedido continua agendado, com a comanda de verdade guardada');
-- O pedido feito ontem, com a comanda guardada com o carimbo de ontem, para ver a
-- hora de chegada e a do lançamento andarem para a hora do preparo.
UPDATE public.delivery_pedidos p SET created_at = now() - interval '20 hours', agendado_em = now() - interval '20 hours',
  comanda_agendada = jsonb_set(comanda_agendada, '{items}', (SELECT jsonb_agg(i || jsonb_build_object('launched_at', now() - interval '20 hours') ORDER BY o)
                                                               FROM jsonb_array_elements(p.comanda_agendada -> 'items') WITH ORDINALITY AS x(i, o)))
 WHERE id = (SELECT id FROM p180);
SET LOCAL ROLE authenticated;
SELECT teste.como180('caixa', 2);
CREATE TEMP TABLE c180 (v jsonb);
INSERT INTO c180 SELECT public.comecar_pedido_agendado((SELECT id FROM p180 WHERE qual = 'agendado'));
SELECT teste.conferir((SELECT v = '{"ok": true, "ja_comecou": false}'::jsonb FROM c180), '6. o caixa começa com um toque');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(jsonb_array_length(c.items) = 2 AND c.total = 72 AND c.tenant_id = :A AND c.id ~ '^dlv_[0-9a-f]{32}$')
      FROM public.pending c JOIN public.delivery_pedidos p ON p.pending_id = c.id WHERE p.id = (SELECT id FROM p180 WHERE qual = 'agendado'))
  AND (SELECT count(*) = 1 AND bool_and(c.items = '[]'::jsonb) FROM public.pending c WHERE c.comanda = 'Plantada 180'),
  '6. a cozinha recebe a comanda inteira, com id sorteado na hora, e a plantada não tem nada com o pedido');
SET LOCAL ROLE authenticated;
SELECT teste.como180('caixa', 2);
SELECT teste.conferir(public.comecar_pedido_agendado((SELECT id FROM p180 WHERE qual = 'agendado')) = '{"ok": true, "ja_comecou": true}'::jsonb,
  '6. o segundo toque responde que já começou');
-- O que a mensagem de WhatsApp ao cliente lê depois de começar pelo aviso do Caixa
-- (ajuste 2): a chave da loja, o pedido com o endereço e os itens.
SELECT teste.conferir((SELECT c.whatsapp_no_aceite IS NOT NULL AND c.tempo_preparo_min IS NOT NULL FROM public.config_delivery c)
                  AND (SELECT p.endereco = 'Rua X, 10' AND p.forma_pagamento = 'cartao' AND p.status = 'em_preparo' FROM public.delivery_pedidos p WHERE p.id = (SELECT id FROM p180 WHERE qual = 'agendado'))
                  AND (SELECT count(*) = 2 FROM public.delivery_pedido_itens i WHERE i.pedido_id = (SELECT id FROM p180 WHERE qual = 'agendado')),
  '6. o caixa lê o que a confirmação ao cliente mostra: a chave da loja, o endereço e os itens');
SELECT teste.como180('caixa', 6, :B);
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.config_delivery WHERE tenant_id = :A)
                  AND NOT EXISTS (SELECT 1 FROM public.delivery_pedidos WHERE id = (SELECT id FROM p180 WHERE qual = 'agendado'))
                  AND NOT EXISTS (SELECT 1 FROM public.delivery_pedido_itens WHERE pedido_id = (SELECT id FROM p180 WHERE qual = 'agendado')),
  '6. e o caixa da loja B não lê nada disso');
RESET ROLE;
SELECT teste.conferir((SELECT p.status = 'em_preparo' AND p.created_at = now() AND p.agendado_em = now() - interval '20 hours'
      AND p.comanda_agendada IS NULL AND p.agendado_para IS NOT NULL FROM public.delivery_pedidos p WHERE p.id = (SELECT id FROM p180)),
  '6. o pedido entra em preparo agora, e continua sabendo quando foi feito e para quando é');
-- O mesmo pedido, feito com a loja aberta: a comanda tem de ser a mesma.
UPDATE public.config_delivery SET horario = teste.aberto180() WHERE tenant_id = :A;
SELECT public.criar_pedido_delivery('loja-a', teste.pedido180(teste.itens180(), '51987650181'));
INSERT INTO p180 SELECT 'normal', id FROM public.delivery_pedidos WHERE cliente_telefone = '51987650181';
CREATE TEMP TABLE comandas180 AS
  SELECT x.qual, to_jsonb(c) AS c, p.numero, to_char(timezone('America/Sao_Paulo', p.agendado_para), 'HH24:MI') AS hora FROM p180 x JOIN public.delivery_pedidos p ON p.id = x.id JOIN public.pending c ON c.id = p.pending_id AND c.tenant_id = p.tenant_id;
SELECT teste.conferir((SELECT count(*) = 2 FROM comandas180)
  AND (SELECT (a.c - 'id' - 'comanda') = (n.c - 'id' - 'comanda') AND a.c ->> 'comanda' = 'Delivery ' || a.numero || ', para ' || a.hora AND n.c ->> 'comanda' = 'Delivery ' || n.numero
         FROM comandas180 a, comandas180 n WHERE a.qual = 'agendado' AND n.qual = 'normal'),
  '6. uma comanda só, igual à do pedido normal em tudo (itens, escolhas, observação, pagamento, total, cliente e a hora do lançamento, que é a de agora), e o nome diz para que hora é');
SELECT teste.conferir((SELECT jsonb_array_length(c -> 'items') = 2 AND c -> 'items' -> 0 ->> 'name' = 'Marmita 180'
      AND c -> 'items' -> 0 -> 'obs' ->> 0 LIKE '%Ovo 180%Molho: Molho verde 180%Bebida: Suco de uva 180%sem cebola%'
      AND (c -> 'items' -> 0 ->> 'launched_at')::timestamptz = now() FROM comandas180 WHERE qual = 'agendado'),
  '6. na ordem em que o cliente pediu, e com o carimbo que faz a via sair sozinha');
-- Depois de começar, segue o caminho de todo pedido, e a venda sai pelo preço
-- da hora do pedido.
UPDATE public.products SET price = 99 WHERE id IN (18001, 18002);
SET LOCAL ROLE authenticated;
SELECT teste.como180('caixa', 2);
UPDATE public.delivery_pedidos SET status = 'saiu_entrega' WHERE id = (SELECT id FROM p180 WHERE qual = 'agendado');
SELECT public.registrar_venda_delivery((SELECT id FROM p180 WHERE qual = 'agendado'));
UPDATE public.delivery_pedidos SET status = 'entregue' WHERE id = (SELECT id FROM p180 WHERE qual = 'agendado');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1 AND min(total) = 72 FROM public.vendas WHERE delivery_pedido_id = (SELECT id FROM p180 WHERE qual = 'agendado')),
  '6. entregue, vira uma venda só, com o preço da hora do pedido');
SELECT teste.conferir((SELECT m -> 0 ->> 'status' = 'entregue' AND m -> 0 -> 'agendado' ->> 'hora' IS NOT NULL
    FROM (SELECT public.meus_pedidos_delivery('loja-a', 'd1800000-0000-4000-8000-000000000001') AS m) x), '6. Meus pedidos continua dizendo para quando era');
SELECT public.criar_pedido_delivery('loja-a', teste.pedido180('[{"produto_id": 18002, "qtd": 1}]', '51987650187', '{"dispositivo_id": "d1800000-0000-4000-8000-000000000003"}'));
SELECT teste.conferir((SELECT m -> 0 ->> 'status' IN ('recebido', 'em_preparo') AND NOT (m -> 0) ? 'agendado'
    FROM (SELECT public.meus_pedidos_delivery('loja-a', 'd1800000-0000-4000-8000-000000000003') AS m) x), '6. e o pedido normal volta como sempre, sem a chave do agendado');
ROLLBACK;

-- ── 6, de novo: a comanda plantada na loja B ───────────────────────
-- O id de pending é um só para todas as lojas. Com ele guardado no pedido, quem o
-- lesse na loja A e o passasse para a B travava o Começar o preparo para sempre.
BEGIN;
SELECT teste.loja180();
SELECT public.criar_pedido_delivery('loja-a', teste.pedido180(teste.itens180(), '51987650180', jsonb_build_object('agendar_para', teste.janela180(1))));
SELECT set_config('teste.reservado180', COALESCE((teste.ultimo180()).pending_id, 'dlv_plantada180b'), true),
       set_config('teste.pedido180', (teste.ultimo180()).id::text, true);
SET LOCAL ROLE authenticated;
SELECT teste.como180('gerente', 6, :B);
-- Desde a 20270513 (rodada 335) a loja B não grava comanda com o id do
-- delivery; a plantada vai pelo dono do banco, para conferir o resto.
SELECT teste.conferir(teste.recusa180($q$INSERT INTO public.pending (id, tenant_id, comanda, items, created_by) VALUES (current_setting('teste.reservado180'), 'bbbbbbbb-0000-0000-0000-000000000002', 'Plantada 180', '[]', 'delivery')$q$) LIKE '42501 %',
  '6. a loja B não cria uma comanda com o que se sabe do pedido da loja A');
RESET ROLE;
INSERT INTO public.pending (id, tenant_id, comanda, items, created_by) VALUES (current_setting('teste.reservado180'), :B, 'Plantada 180', '[]', 'delivery');
SET LOCAL ROLE authenticated;
SELECT teste.como180('caixa', 2);
SELECT teste.conferir(teste.recusa180(format('SELECT public.comecar_pedido_agendado(%L)', current_setting('teste.pedido180'))) IS NULL,
  '6. e o caixa da A começa do mesmo jeito');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(jsonb_array_length(c.items) = 2 AND c.tenant_id = :A)
      FROM public.pending c JOIN public.delivery_pedidos p ON p.pending_id = c.id WHERE p.id = current_setting('teste.pedido180')::uuid)
  AND (SELECT count(*) = 1 FROM public.pending WHERE tenant_id = :B AND comanda = 'Plantada 180'),
  '6. com a comanda inteira, sem tocar na da loja B');
ROLLBACK;

-- ── 7. O que acabou ou saiu do cardápio não some calado ────────────
BEGIN;
SELECT teste.loja180();
SELECT public.criar_pedido_delivery('loja-a', teste.pedido180(teste.itens180() || '[{"combo_id": "a1800000-0000-0000-0000-000000000001", "qtd": 1}]', '51987650180', jsonb_build_object('agendar_para', teste.janela180(1))));
SELECT teste.como180('gerente', 3);
CREATE OR REPLACE FUNCTION teste.falta180(p_sql text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v jsonb;
BEGIN
  BEGIN
    IF p_sql IS NOT NULL THEN EXECUTE p_sql; END IF;
    v := public.comecar_pedido_agendado((teste.ultimo180()).id);
    IF EXISTS (SELECT 1 FROM public.pending c WHERE c.id = (teste.ultimo180()).pending_id) IS DISTINCT FROM (v ->> 'ok')::boolean THEN
      v := v || '{"comanda": "não bate com a resposta"}';
    END IF;
    RAISE EXCEPTION USING ERRCODE = 'ZZ180', MESSAGE = v::text;
  EXCEPTION WHEN SQLSTATE 'ZZ180' THEN RETURN SQLERRM::jsonb;
  END;
END $$;
SELECT teste.conferir(teste.falta180(NULL) = '{"ok": true, "ja_comecou": false}'::jsonb, '7. com tudo no cardápio, começa direto');
SELECT teste.conferir(teste.falta180(x.q) = jsonb_build_object('ok', false, 'em_falta', x.falta::jsonb), '7. avisa e não começa: ' || x.nome || ' ' || teste.falta180(x.q)::text)
  FROM (VALUES
    ('o bolo acabou na cozinha (e está no combo)', 'INSERT INTO public.produtos_em_falta (tenant_id, produto_id, acabou_por) VALUES (''aaaaaaaa-0000-0000-0000-000000000001'', 18002, ''Gil'')', '["Bolo 180", "Combo 180"]'),
    ('a marmita saiu do cardápio online', 'UPDATE public.produto_delivery SET disponivel = false WHERE produto_id = 18001', '["Combo 180", "Marmita 180"]'),
    ('a marmita foi desativada no cadastro', 'UPDATE public.products SET active = false WHERE id = 18001', '["Combo 180", "Marmita 180"]'),
    ('o combo saiu do site', 'UPDATE public.combos SET disponivel_delivery = false WHERE id = ''a1800000-0000-0000-0000-000000000001''', '["Combo 180"]'),
    ('o combo foi apagado', 'DELETE FROM public.combos WHERE id = ''a1800000-0000-0000-0000-000000000001''', '["Combo 180"]'),
    ('o molho escolhido acabou', 'INSERT INTO public.produtos_em_falta (tenant_id, produto_id, acabou_por) VALUES (''aaaaaaaa-0000-0000-0000-000000000001'', 18003, ''Gil'')', '["Molho verde 180, em Marmita 180"]'),
    ('a bebida escolhida pela categoria acabou', 'INSERT INTO public.produtos_em_falta (tenant_id, produto_id, acabou_por) VALUES (''aaaaaaaa-0000-0000-0000-000000000001'', 18005, ''Gil'')', '["Suco de uva 180, em Marmita 180"]'),
    ('o adicional foi desligado', 'UPDATE public.complementos SET disponivel = false WHERE id = ''a1804000-0000-0000-0000-000000000001''', '["Ovo 180, em Marmita 180"]'),
    ('o molho acabou depois de o dono salvar a marmita, que troca o id das opções',
     'UPDATE public.grupo_escolha_itens SET id = gen_random_uuid() WHERE grupo_id = ''a1801000-0000-0000-0000-000000000001''; INSERT INTO public.produtos_em_falta (tenant_id, produto_id, acabou_por) VALUES (''aaaaaaaa-0000-0000-0000-000000000001'', 18003, ''Gil'')', '["Molho verde 180, em Marmita 180"]')
  ) AS x(nome, q, falta);
SELECT teste.conferir(teste.falta180('INSERT INTO public.produtos_em_falta (tenant_id, produto_id, acabou_por) VALUES (''aaaaaaaa-0000-0000-0000-000000000001'', 18004, ''Gil''), (''aaaaaaaa-0000-0000-0000-000000000001'', 18006, ''Gil'')') = '{"ok": true, "ja_comecou": false}'::jsonb
                  AND teste.falta180('UPDATE public.grupo_escolha_itens SET id = gen_random_uuid() WHERE grupo_id = ''a1801000-0000-0000-0000-000000000001''') = '{"ok": true, "ja_comecou": false}'::jsonb,
  '7. o que o cliente não escolheu, e a opção que só trocou de id, não seguram ninguém');
INSERT INTO public.produtos_em_falta (tenant_id, produto_id, acabou_por) VALUES (:A, 18002, 'Gil');
SELECT teste.conferir(public.comecar_pedido_agendado((teste.ultimo180()).id, true) = '{"ok": true, "ja_comecou": false}'::jsonb,
  '7. a pessoa pode começar mesmo assim');
SELECT teste.conferir((SELECT jsonb_array_length(c.items) = 3 FROM public.pending c WHERE c.id = (teste.ultimo180()).pending_id),
  '7. e a comanda vai inteira, sem tirar nada');
ROLLBACK;

-- ── 8. Cancelar o agendado ─────────────────────────────────────────
BEGIN;
SELECT teste.loja180();
SELECT public.criar_pedido_delivery('loja-a', teste.pedido180('[{"produto_id": 18002, "qtd": 1}]', '51987650180', jsonb_build_object('agendar_para', teste.janela180(1))));
SET LOCAL ROLE authenticated;
SELECT teste.como180('caixa', 2);
SELECT teste.conferir(teste.recusa180(format('UPDATE public.delivery_pedidos SET status = ''cancelado'', updated_at = now() WHERE id = %L', (teste.ultimo180()).id)) IS NULL
  AND (SELECT status = 'cancelado' AND comanda_agendada IS NULL FROM teste.ultimo180()), '8. o agendado cancela pelo mesmo caminho de hoje, também na tela antiga');
SELECT teste.conferir(teste.recusa180(format('SELECT public.comecar_pedido_agendado(%L)', (teste.ultimo180()).id)) = '55000 Este pedido foi cancelado.'
  AND (SELECT pending_id IS NULL FROM teste.ultimo180()) AND (SELECT count(*) = 0 FROM public.pending WHERE created_by = 'delivery' AND created_at = now()), '8. e o cancelado não começa mais, nem deixa comanda');
ROLLBACK;

-- ── 9. A chave dos dias ────────────────────────────────────────────
BEGIN;
SELECT teste.loja180();
SELECT teste.conferir((SELECT bool_and(teste.recusa180(format('UPDATE public.config_delivery SET agendar_dias = %s WHERE tenant_id = %L', n, 'aaaaaaaa-0000-0000-0000-000000000001')) IS NULL) FROM unnest(ARRAY['1', '3', '7', 'NULL']) n)
  AND (SELECT bool_and(teste.recusa180(format('UPDATE public.config_delivery SET agendar_dias = %s WHERE tenant_id = %L', n, 'aaaaaaaa-0000-0000-0000-000000000001')) LIKE '23514 %') FROM unnest(ARRAY['0', '2', '30', '-1']) n),
  '9. só hoje e amanhã, 3 dias, 7 dias ou desligado');
UPDATE public.config_delivery SET agendar_dias = 1 WHERE tenant_id = :A;
SET LOCAL ROLE authenticated;
SELECT teste.como180('caixa', 2);
UPDATE public.config_delivery SET agendar_dias = 7 WHERE tenant_id = :A;
SELECT teste.como180('gerente', 6, :B);
UPDATE public.config_delivery SET agendar_dias = 7 WHERE tenant_id = :A;
RESET ROLE;
SELECT teste.conferir((SELECT agendar_dias = 1 FROM public.config_delivery WHERE tenant_id = :A), '9. o caixa e a gerência de outra loja não mudam a chave');
SET LOCAL ROLE authenticated;
SELECT teste.como180('gerente', 3);
UPDATE public.config_delivery SET agendar_dias = 3 WHERE tenant_id = :A;
SELECT teste.conferir((SELECT agendar_dias = 3 FROM public.config_delivery WHERE tenant_id = :A), '9. a gerência da loja muda');
ROLLBACK;

-- ── 6, de novo: dois aparelhos no mesmo instante ───────────────────
-- Em conexões separadas (dblink): o primeiro começa e ainda não terminou; o
-- segundo espera, e recebe que já começou. Uma comanda só. E quem foi desligado
-- enquanto esperava não começa.
CREATE EXTENSION IF NOT EXISTS dblink WITH SCHEMA teste;
SELECT teste.loja180();
SELECT public.criar_pedido_delivery('loja-a', teste.pedido180('[{"produto_id": 18002, "qtd": 1}]', '51987650180', jsonb_build_object('agendar_para', teste.janela180(1))));
CREATE TABLE teste.corrida180 AS SELECT 'a' AS qual, (teste.ultimo180()).id;
SELECT public.criar_pedido_delivery('loja-a', teste.pedido180('[{"produto_id": 18002, "qtd": 1}]', '51987650181', jsonb_build_object('agendar_para', teste.janela180(1))));
INSERT INTO teste.corrida180 SELECT 'b', id FROM public.delivery_pedidos WHERE cliente_telefone = '51987650181' AND cliente_nome = 'Bia 180';
SELECT set_config('teste.conexao180', format('dbname=%s host=%s port=%s user=postgres', current_database(),
  split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port')), false);
CREATE OR REPLACE FUNCTION teste.ligar180(p_c text, p_cargo text, p_n integer) RETURNS void LANGUAGE sql AS $$
  SELECT teste.dblink_exec(p_c, format($q$ BEGIN; SET LOCAL statement_timeout = '15s'; SET LOCAL request.jwt.claims = %L; SET LOCAL ROLE authenticated $q$,
    json_build_object('sub', teste.login180(p_n), 'role', 'authenticated', 'app_metadata', json_build_object('gastro_role', p_cargo, 'tenant_id', 'aaaaaaaa-0000-0000-0000-000000000001'))::text));
$$;
CREATE OR REPLACE FUNCTION teste.toque180(p_qual text) RETURNS text LANGUAGE sql AS $$
  SELECT format('SELECT public.comecar_pedido_agendado(%L)::text', (SELECT id FROM teste.corrida180 WHERE qual = p_qual));
$$;
SELECT teste.dblink_connect(c, current_setting('teste.conexao180')) FROM (VALUES ('caio180'), ('gil180')) x(c);
SELECT teste.ligar180('caio180', 'caixa', 2), teste.ligar180('gil180', 'gerente', 3);
SELECT teste.conferir((SELECT r::jsonb = '{"ok": true, "ja_comecou": false}' FROM teste.dblink('caio180', teste.toque180('a')) AS t(r text)), '6. o caixa toca, e a gravação ainda não terminou');
SELECT teste.dblink_send_query('gil180', teste.toque180('a'));
SELECT pg_sleep(0.5);
SELECT teste.conferir(teste.dblink_is_busy('gil180') = 1, '6. o gerente toca no mesmo instante e espera a vez');
SELECT teste.dblink_exec('caio180', 'COMMIT');
SELECT teste.conferir((SELECT r::jsonb = '{"ok": true, "ja_comecou": true}' FROM teste.dblink_get_result('gil180') AS t(r text)), '6. e recebe que já começou');
SELECT count(*) FROM teste.dblink_get_result('gil180') AS t(r text);
SELECT teste.dblink_exec('gil180', 'COMMIT');
SELECT teste.conferir((SELECT count(*) = 1 FROM public.pending c JOIN public.delivery_pedidos p ON p.pending_id = c.id WHERE p.id = (SELECT id FROM teste.corrida180 WHERE qual = 'a')),
  '6. dois aparelhos juntos, uma comanda só');
SELECT teste.ligar180('caio180', 'caixa', 2), teste.ligar180('gil180', 'gerente', 3);
SELECT teste.dblink_exec('caio180', format('UPDATE public.delivery_pedidos SET updated_at = now() WHERE id = %L', (SELECT id FROM teste.corrida180 WHERE qual = 'b')));
SELECT teste.dblink_send_query('gil180', teste.toque180('b'));
SELECT pg_sleep(0.5);
UPDATE public.users SET active = false WHERE auth_id = teste.login180(3);
SELECT teste.dblink_exec('caio180', 'COMMIT');
SELECT teste.conferir(teste.recusa180($q$ SELECT * FROM teste.dblink_get_result('gil180') AS t(r text) $q$) LIKE '42501 %'
  AND (SELECT status = 'agendado' FROM public.delivery_pedidos WHERE id = (SELECT id FROM teste.corrida180 WHERE qual = 'b')),
  '6. desligado enquanto esperava, não começa');
-- Dois toques juntos em Agendar no mesmo aparelho, com a última vaga: o segundo
-- espera o primeiro gravar, e conta com ele.
UPDATE public.delivery_pedidos SET created_at = now() - interval '3 hours' WHERE cliente_nome = 'Bia 180';
SELECT public.criar_pedido_delivery('loja-a', teste.pedido180('[{"produto_id": 18002, "qtd": 1}]', '51987650182', jsonb_build_object('agendar_para', teste.janela180(1), 'dispositivo_id', 'd1820000-0000-4000-8000-000000000001'))) FROM generate_series(1, 2);
CREATE OR REPLACE FUNCTION teste.vaga180() RETURNS text LANGUAGE sql AS $$
  SELECT format('SELECT public.criar_pedido_delivery(''loja-a'', %L) ->> ''status''', teste.pedido180('[{"produto_id": 18002, "qtd": 1}]', '51987650182', jsonb_build_object('agendar_para', teste.janela180(1), 'dispositivo_id', 'd1820000-0000-4000-8000-000000000001')));
$$;
UPDATE public.delivery_pedidos SET created_at = now() - interval '3 hours' WHERE cliente_nome = 'Bia 180';
SELECT teste.dblink_disconnect(c), teste.dblink_connect(c, current_setting('teste.conexao180')),
       teste.dblink_exec(c, $q$ BEGIN; SET LOCAL statement_timeout = '15s'; SET LOCAL ROLE anon $q$) FROM (VALUES ('caio180'), ('gil180')) x(c);
SELECT teste.conferir((SELECT r = 'agendado' FROM teste.dblink('caio180', teste.vaga180()) AS t(r text)), '5. o terceiro agendado do aparelho entra, e a gravação ainda não terminou');
SELECT teste.dblink_send_query('gil180', teste.vaga180());
SELECT pg_sleep(0.5);
SELECT teste.conferir(teste.dblink_is_busy('gil180') = 1, '5. o quarto, no mesmo instante, espera a vez');
SELECT teste.dblink_exec('caio180', 'COMMIT');
SELECT teste.conferir(teste.recusa180($q$ SELECT * FROM teste.dblink_get_result('gil180') AS t(r text) $q$) LIKE '23514 Você já tem 3 pedidos agendados aqui.%'
  AND (SELECT count(*) = 3 FROM teste.agendados180() WHERE cliente_telefone = '51987650182'), '5. e é recusado: a rajada não passa por cima da conta');
SELECT teste.dblink_disconnect('caio180'), teste.dblink_disconnect('gil180');

-- Arruma a casa: os outros cenários rodam no mesmo banco.
DELETE FROM public.pending WHERE id IN (SELECT pending_id FROM public.delivery_pedidos WHERE cliente_nome = 'Bia 180');
DELETE FROM public.comandas_arquivadas a WHERE to_jsonb(a)::text LIKE '%Bia 180%';
DELETE FROM public.delivery_pedidos WHERE cliente_nome = 'Bia 180';
DELETE FROM public.clientes WHERE nome = 'Bia 180';
DELETE FROM public.combos WHERE id = 'a1800000-0000-0000-0000-000000000001';
DELETE FROM public.grupos_complemento WHERE id = 'a1803000-0000-0000-0000-000000000001';
DELETE FROM public.products WHERE id BETWEEN 18001 AND 18006;
DELETE FROM public.config_delivery WHERE tenant_id IN (:A, :B);
DELETE FROM public.users WHERE id BETWEEN 18001 AND 18006;
DELETE FROM auth.users WHERE id IN (SELECT teste.login180(n) FROM generate_series(1, 9) n);
DROP TABLE teste.corrida180, teste.casos180;
