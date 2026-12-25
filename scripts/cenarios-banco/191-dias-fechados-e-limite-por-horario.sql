-- Cenários da 20270502 (rodada 321): os dias em que a loja não abre e o limite de
-- pedidos agendados por horário.
--
-- O QUE FALTAVA: com o agendamento ligado, o cliente marcava pedido para o feriado,
-- porque a loja não tinha como dizer que não abre nesse dia, e trinta clientes
-- podiam marcar o mesmo horário.
--
-- O que se confere aqui:
--   1. os casos do dia fechado, os mesmos que o teste do app lê deste arquivo
--      (src/features/delivery/regras/diasFechados.test.js): aberta ou fechada, quando
--      abre e que horários dá para marcar, na véspera, na madrugada, no dia seguinte,
--      em férias, na loja que só abre à noite e em outro fuso;
--   2. o cardápio e o pedido no dia fechado, também com a aba do painel na versão
--      anterior, que grava aberto = true e salva o horário sem saber dos dias;
--   3. o que a coluna aceita, e quem grava;
--   4. o limite por horário: o cheio aparece como lotado, sem dizer quantos são, o
--      pedido é recusado, e cancelar libera a vaga;
--   5. dois clientes na última vaga, no mesmo instante;
--   6. quem grava em config_delivery: só a gestão ativa agora no cadastro. Quem foi
--      desligado não marca dia com o acesso antigo, e quem está em dia tem o mesmo
--      resultado de antes em tudo o que o sistema grava ali, a exclusão da loja inclusive.
-- A 20270502 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, com o detalhe
-- entre colchetes quando há, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa191(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_detalhe text;
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  GET STACKED DIAGNOSTICS v_detalhe = PG_EXCEPTION_DETAIL;
  RETURN SQLSTATE || ' ' || SQLERRM || CASE WHEN SQLSTATE = 'GMV02' AND v_detalhe <> '' THEN ' [' || v_detalhe || ']' ELSE '' END;
END $$;
CREATE OR REPLACE FUNCTION teste.login191(p_n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('c1910000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid;
$$;
CREATE OR REPLACE FUNCTION teste.como191(p_cargo text, p_n integer, p_tenant uuid DEFAULT 'aaaaaaaa-0000-0000-0000-000000000001') RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', teste.login191(p_n), 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_cargo, 'tenant_id', p_tenant))::text, true);
$$;

-- ── 1. Os casos do dia fechado, comuns ao banco e ao app ───────────
-- `aberto` é o que delivery_aberto_agora (e deliveryDeveEstarAberto, no app)
-- responde; nulo quando o horário automático não governa. `abre` é a próxima
-- abertura, e `janelas` os horários oferecidos, tudo na hora da loja. 2027-12-24 é
-- sexta-feira.
CREATE TABLE teste.casos191 (caso jsonb);
INSERT INTO teste.casos191 SELECT jsonb_array_elements($casos191$[
  {"nome": "no feriado, na hora em que abriria",
   "horario": {"auto": true, "dias": [0,1,2,3,4,5,6], "faixas": [{"abre": "11:00", "fecha": "12:30"}]},
   "fechados": [{"de": "2027-12-25", "ate": "2027-12-25"}],
   "fuso": "America/Sao_Paulo", "preparo": 30, "dias": 1, "agora": "2027-12-25T14:15:00Z",
   "aberto": false, "abre": {"dia": "2027-12-26", "hora": "11:00"},
   "janelas": [{"dia": "2027-12-26", "horas": ["11:30", "12:00"]}]},
  {"nome": "na véspera à noite, o feriado não é oferecido e a próxima abertura é a de depois dele",
   "horario": {"auto": true, "dias": [0,1,2,3,4,5,6], "faixas": [{"abre": "11:00", "fecha": "12:30"}]},
   "fechados": [{"de": "2027-12-25", "ate": "2027-12-25"}],
   "fuso": "America/Sao_Paulo", "preparo": 30, "dias": 3, "agora": "2027-12-24T23:30:00Z",
   "aberto": false, "abre": {"dia": "2027-12-26", "hora": "11:00"},
   "janelas": [{"dia": "2027-12-26", "horas": ["11:30", "12:00"]}, {"dia": "2027-12-27", "horas": ["11:30", "12:00"]}]},
  {"nome": "na véspera, aceitando só hoje e amanhã, não sobra horário nenhum",
   "horario": {"auto": true, "dias": [0,1,2,3,4,5,6], "faixas": [{"abre": "11:00", "fecha": "12:30"}]},
   "fechados": [{"de": "2027-12-25", "ate": "2027-12-25"}],
   "fuso": "America/Sao_Paulo", "preparo": 30, "dias": 1, "agora": "2027-12-24T23:30:00Z",
   "aberto": false, "abre": {"dia": "2027-12-26", "hora": "11:00"}, "janelas": null},
  {"nome": "dois dias antes, a véspera continua sendo oferecida",
   "horario": {"auto": true, "dias": [0,1,2,3,4,5,6], "faixas": [{"abre": "11:00", "fecha": "12:30"}]},
   "fechados": [{"de": "2027-12-25", "ate": "2027-12-25"}],
   "fuso": "America/Sao_Paulo", "preparo": 30, "dias": 3, "agora": "2027-12-23T23:30:00Z",
   "aberto": false, "abre": {"dia": "2027-12-24", "hora": "11:00"},
   "janelas": [{"dia": "2027-12-24", "horas": ["11:30", "12:00"]}, {"dia": "2027-12-26", "horas": ["11:30", "12:00"]}]},
  {"nome": "na madrugada do dia fechado, a noite da véspera continua aberta",
   "horario": {"auto": true, "dias": [0,1,2,3,4,5,6], "faixas": [{"abre": "18:00", "fecha": "02:00"}]},
   "fechados": [{"de": "2027-12-25", "ate": "2027-12-25"}],
   "fuso": "America/Sao_Paulo", "preparo": 30, "dias": 1, "agora": "2027-12-25T03:45:00Z",
   "aberto": true, "abre": null,
   "janelas": [{"dia": "2027-12-25", "horas": ["01:30"]}, {"dia": "2027-12-26", "horas": ["18:30", "19:00", "19:30", "20:00", "20:30", "21:00", "21:30", "22:00", "22:30", "23:00", "23:30"]}]},
  {"nome": "a noite da véspera fechou às duas, e o dia fechado não abre mais",
   "horario": {"auto": true, "dias": [0,1,2,3,4,5,6], "faixas": [{"abre": "18:00", "fecha": "02:00"}]},
   "fechados": [{"de": "2027-12-25", "ate": "2027-12-25"}],
   "fuso": "America/Sao_Paulo", "preparo": 30, "dias": 0, "agora": "2027-12-25T05:00:00Z",
   "aberto": false, "abre": {"dia": "2027-12-26", "hora": "18:00"}, "janelas": null},
  {"nome": "na noite do dia fechado, fechada",
   "horario": {"auto": true, "dias": [0,1,2,3,4,5,6], "faixas": [{"abre": "22:00", "fecha": "01:00"}]},
   "fechados": [{"de": "2027-12-25", "ate": "2027-12-25"}],
   "fuso": "America/Sao_Paulo", "preparo": 30, "dias": 1, "agora": "2027-12-26T02:00:00Z",
   "aberto": false, "abre": {"dia": "2027-12-26", "hora": "22:00"},
   "janelas": [{"dia": "2027-12-26", "horas": ["22:30", "23:00", "23:30"]}]},
  {"nome": "na madrugada depois do dia fechado, também fechada: seria a noite dele",
   "horario": {"auto": true, "dias": [0,1,2,3,4,5,6], "faixas": [{"abre": "22:00", "fecha": "01:00"}]},
   "fechados": [{"de": "2027-12-25", "ate": "2027-12-25"}],
   "fuso": "America/Sao_Paulo", "preparo": 30, "dias": 1, "agora": "2027-12-26T03:20:00Z",
   "aberto": false, "abre": {"dia": "2027-12-26", "hora": "22:00"},
   "janelas": [{"dia": "2027-12-26", "horas": ["22:30", "23:00", "23:30"]}, {"dia": "2027-12-27", "horas": ["00:00", "00:30", "22:30", "23:00", "23:30"]}]},
  {"nome": "a loja que só abre à noite oferece a madrugada do dia fechado, e não a noite dele",
   "horario": {"auto": true, "dias": [5, 6], "faixas": [{"abre": "22:00", "fecha": "01:00"}]},
   "fechados": [{"de": "2027-12-25", "ate": "2027-12-25"}],
   "fuso": "America/Sao_Paulo", "preparo": 30, "dias": 7, "agora": "2027-12-24T15:00:00Z",
   "aberto": false, "abre": {"dia": "2027-12-24", "hora": "22:00"},
   "janelas": [{"dia": "2027-12-24", "horas": ["22:30", "23:00", "23:30"]}, {"dia": "2027-12-25", "horas": ["00:00", "00:30"]}, {"dia": "2027-12-31", "horas": ["22:30", "23:00", "23:30"]}]},
  {"nome": "duas faixas no dia, e as duas não abrem",
   "horario": {"auto": true, "dias": [0,1,2,3,4,5,6], "faixas": [{"abre": "11:00", "fecha": "12:00"}, {"abre": "18:00", "fecha": "19:00"}]},
   "fechados": [{"de": "2027-12-25", "ate": "2027-12-25"}],
   "fuso": "America/Sao_Paulo", "preparo": 30, "dias": 1, "agora": "2027-12-25T18:00:00Z",
   "aberto": false, "abre": {"dia": "2027-12-26", "hora": "11:00"},
   "janelas": [{"dia": "2027-12-26", "horas": ["11:30", "18:30"]}]},
  {"nome": "nas férias de trinta dias, a próxima abertura está depois delas",
   "horario": {"auto": true, "dias": [2, 5], "faixas": [{"abre": "18:00", "fecha": "23:00"}]},
   "fechados": [{"de": "2028-01-03", "ate": "2028-02-01"}],
   "fuso": "America/Sao_Paulo", "preparo": 30, "dias": 7, "agora": "2028-01-04T12:00:00Z",
   "aberto": false, "abre": {"dia": "2028-02-04", "hora": "18:00"}, "janelas": null},
  {"nome": "no último dia das férias, abre amanhã",
   "horario": {"auto": true, "dias": [0,1,2,3,4,5,6], "faixas": [{"abre": "18:00", "fecha": "19:00"}]},
   "fechados": [{"de": "2028-01-03", "ate": "2028-02-01"}],
   "fuso": "America/Sao_Paulo", "preparo": 30, "dias": 1, "agora": "2028-02-01T21:30:00Z",
   "aberto": false, "abre": {"dia": "2028-02-02", "hora": "18:00"},
   "janelas": [{"dia": "2028-02-02", "horas": ["18:30"]}]},
  {"nome": "a virada do ano, em dois períodos fora de ordem, com um que já passou",
   "horario": {"auto": true, "dias": [0,1,2,3,4,5,6], "faixas": [{"abre": "11:00", "fecha": "12:00"}]},
   "fechados": [{"de": "2028-01-01", "ate": "2028-01-01"}, {"de": "2027-12-31", "ate": "2027-12-31"}, {"de": "2027-12-25", "ate": "2027-12-26"}],
   "fuso": "America/Sao_Paulo", "preparo": 30, "dias": 3, "agora": "2027-12-30T20:00:00Z",
   "aberto": false, "abre": {"dia": "2028-01-02", "hora": "11:00"},
   "janelas": [{"dia": "2028-01-02", "horas": ["11:30"]}]},
  {"nome": "o dia fechado é o da loja: em Manaus ainda é dia 24",
   "horario": {"auto": true, "dias": [0,1,2,3,4,5,6], "faixas": [{"abre": "18:00", "fecha": "23:45"}]},
   "fechados": [{"de": "2027-12-25", "ate": "2027-12-25"}],
   "fuso": "America/Manaus", "preparo": 0, "dias": 1, "agora": "2027-12-25T03:20:00Z",
   "aberto": true, "abre": null, "janelas": [{"dia": "2027-12-24", "horas": ["23:30"]}]},
  {"nome": "e na mesma hora, em São Paulo, já é o dia fechado",
   "horario": {"auto": true, "dias": [0,1,2,3,4,5,6], "faixas": [{"abre": "00:00", "fecha": "01:00"}]},
   "fechados": [{"de": "2027-12-25", "ate": "2027-12-25"}],
   "fuso": "America/Sao_Paulo", "preparo": 0, "dias": 1, "agora": "2027-12-25T03:20:00Z",
   "aberto": false, "abre": {"dia": "2027-12-26", "hora": "00:00"}, "janelas": [{"dia": "2027-12-26", "horas": ["00:00", "00:30"]}]},
  {"nome": "marcar um dia em que a loja já não abre não muda nada",
   "horario": {"auto": true, "dias": [1], "faixas": [{"abre": "11:00", "fecha": "12:00"}]},
   "fechados": [{"de": "2027-12-25", "ate": "2027-12-25"}],
   "fuso": "America/Sao_Paulo", "preparo": 30, "dias": 7, "agora": "2027-12-25T14:15:00Z",
   "aberto": false, "abre": {"dia": "2027-12-27", "hora": "11:00"},
   "janelas": [{"dia": "2027-12-27", "horas": ["11:30"]}]},
  {"nome": "fechada por mais de um ano, não diz quando abre",
   "horario": {"auto": true, "dias": [0,1,2,3,4,5,6], "faixas": [{"abre": "11:00", "fecha": "12:00"}]},
   "fechados": [{"de": "2027-12-25", "ate": "2029-12-25"}],
   "fuso": "America/Sao_Paulo", "preparo": 30, "dias": 7, "agora": "2027-12-25T14:15:00Z",
   "aberto": false, "abre": null, "janelas": null},
  {"nome": "no controle manual, o dia fechado não decide nada",
   "horario": {"auto": false, "dias": [0,1,2,3,4,5,6], "faixas": [{"abre": "11:00", "fecha": "12:00"}]},
   "fechados": [{"de": "2027-12-25", "ate": "2027-12-25"}],
   "fuso": "America/Sao_Paulo", "preparo": 30, "dias": 7, "agora": "2027-12-25T14:15:00Z",
   "aberto": null, "abre": null, "janelas": null}
]$casos191$::jsonb);

DO $$
DECLARE
  c jsonb; h jsonb; v_abertura jsonb; v_janelas jsonb; v_local timestamp; v_agora timestamptz;
BEGIN
  FOR c IN SELECT caso FROM teste.casos191 LOOP
    v_agora := (c ->> 'agora')::timestamptz;
    v_local := timezone(c ->> 'fuso', v_agora);
    h := public.delivery_horario_com_fechados(c -> 'horario', c -> 'fechados');
    PERFORM teste.conferir(
      CASE WHEN c -> 'aberto' = 'null'::jsonb
             THEN public.delivery_aberto_agora(h, true, c ->> 'fuso', v_agora)
                  AND NOT public.delivery_aberto_agora(h, false, c ->> 'fuso', v_agora)
           ELSE public.delivery_aberto_agora(h, false, c ->> 'fuso', v_agora) = (c ->> 'aberto')::boolean
                AND public.delivery_aberto_agora(h, true, c ->> 'fuso', v_agora) = (c ->> 'aberto')::boolean END,
      '1. aberta ou fechada: ' || (c ->> 'nome'));
    SELECT jsonb_agg(jsonb_build_object('dia', x.dia, 'horas', x.horas) ORDER BY x.dia) INTO v_janelas
      FROM (SELECT to_char(j, 'YYYY-MM-DD') AS dia, jsonb_agg(to_char(j, 'HH24:MI') ORDER BY j) AS horas
              FROM public.delivery_janelas(h, (c ->> 'preparo')::integer, (c ->> 'dias')::integer, v_local) j GROUP BY 1) x;
    PERFORM teste.conferir(v_janelas IS NOT DISTINCT FROM NULLIF(c -> 'janelas', 'null'::jsonb),
      '1. os horários oferecidos: ' || (c ->> 'nome') || coalesce(' ' || NULLIF(v_janelas, NULLIF(c -> 'janelas', 'null'::jsonb))::text, ''));
    IF c -> 'aberto' IS DISTINCT FROM 'true'::jsonb THEN
      v_abertura := public.delivery_abertura(h, c ->> 'fuso', (c ->> 'preparo')::integer, (c ->> 'dias')::integer, v_agora);
      PERFORM teste.conferir(
        CASE WHEN c -> 'abre' = 'null'::jsonb THEN v_abertura IS NULL
             ELSE v_abertura = (c -> 'abre') || jsonb_build_object('hoje', to_char(v_local, 'YYYY-MM-DD'), 'janelas', c -> 'janelas') END,
        '1. quando abre: ' || (c ->> 'nome'));
    END IF;
  END LOOP;
END $$;

-- Em horários e dias fechados sorteados, a loja está aberta quando, e só quando, o
-- instante cai numa faixa que começou num dia que não está fechado. A conta daqui é
-- outra: cada faixa é desenhada na régua do tempo, dia a dia.
SELECT setseed(0.191);
CREATE TEMP TABLE sorteio191 AS
  SELECT n, public.delivery_horario_com_fechados(jsonb_build_object('auto', true,
           'dias', (SELECT coalesce(jsonb_agg(d), '[]') FROM generate_series(0, 6) d WHERE random() < 0.7 + n * 0),
           'faixas', jsonb_build_array(jsonb_build_object(
             'abre',  to_char(time '00:00' + make_interval(mins => (random() * 1435)::int), 'HH24:MI'),
             'fecha', to_char(time '00:00' + make_interval(mins => (random() * 1435)::int), 'HH24:MI')))),
         (SELECT jsonb_agg(jsonb_build_object('de', to_char(date '2027-12-20' + a, 'YYYY-MM-DD'), 'ate', to_char(date '2027-12-20' + a + b, 'YYYY-MM-DD')))
            FROM (SELECT (random() * 12)::int + n * 0 AS a, (random() * 2)::int + k * 0 AS b FROM generate_series(1, 3) k) s)) AS h
    FROM generate_series(1, 60) n;
CREATE TEMP TABLE instantes191 AS
  SELECT s.n, s.h, timestamp '2027-12-19 00:00' + make_interval(mins => (random() * 23000)::int + k * 0) AS em
    FROM sorteio191 s CROSS JOIN generate_series(1, 10) k;
SELECT teste.conferir((SELECT count(*) FILTER (WHERE esperado) > 50 AND count(*) FILTER (WHERE NOT esperado AND sem_fechados) > 20
      AND bool_and(public.delivery_aberto_agora(h, false, 'UTC', em AT TIME ZONE 'UTC') = esperado)
    FROM (SELECT i.*, public.delivery_aberto_agora(i.h - 'fechados', false, 'UTC', i.em AT TIME ZONE 'UTC') AS sem_fechados,
                 EXISTS (SELECT 1 FROM generate_series(date '2027-12-17', date '2028-01-06', interval '1 day') d
                          JOIN public.delivery_faixas_do_horario(i.h) f ON f.dia = EXTRACT(DOW FROM d)::int
                         WHERE i.em >= d + make_interval(mins => f.abre) AND i.em < d + make_interval(mins => f.fecha)
                           AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(i.h -> 'fechados') x
                                            WHERE d::date BETWEEN (x ->> 'de')::date AND (x ->> 'ate')::date)) AS esperado
            FROM instantes191 i WHERE jsonb_array_length(i.h -> 'dias') > 0) y),
  '1. em horários e dias sorteados, só abre a faixa que começa num dia que não está fechado');
SELECT teste.conferir((SELECT count(*) FILTER (WHERE oferecida) > 50 AND count(*) FILTER (WHERE NOT oferecida) > 50
      AND bool_and(oferecida = (public.delivery_aberto_agora(m.h, false, 'UTC', m.meia AT TIME ZONE 'UTC')
                                AND public.delivery_aberto_agora(m.h, false, 'UTC', (m.meia - interval '20 minutes') AT TIME ZONE 'UTC')))
    FROM (SELECT i.h, x.meia, x.meia IN (SELECT public.delivery_janelas(i.h, 20, 7, i.em)) AS oferecida
            FROM (SELECT DISTINCT ON (n) * FROM instantes191 ORDER BY n, em) i
           CROSS JOIN LATERAL (SELECT date_trunc('hour', i.em) + make_interval(mins => 30 * k) AS meia FROM (SELECT 2 + (random() * 298)::int + v * 0 AS k FROM generate_series(1, 8) v) z) x
           WHERE x.meia::date <= i.em::date + 7
             AND NOT EXISTS (SELECT 1 FROM public.delivery_faixas_do_horario(i.h) f WHERE f.fecha - f.abre >= 1420)) m),
  '1. e o que é oferecido para agendar é o que cabe com a loja aberta');

-- ── A loja dos cenários 2 em diante ────────────────────────────────
-- Um horário automático de todos os dias que está fechado agora e abre daqui a duas
-- horas, ou aberto há duas; por quatro e por oito horas.
CREATE OR REPLACE FUNCTION teste.horario191(p_abre interval, p_fecha interval) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('auto', true, 'dias', '[0,1,2,3,4,5,6]'::jsonb, 'faixas', jsonb_build_array(jsonb_build_object(
    'abre',  to_char(timezone('America/Sao_Paulo', now()) + p_abre, 'HH24:MI'),
    'fecha', to_char(timezone('America/Sao_Paulo', now()) + p_fecha, 'HH24:MI'))));
$$;
CREATE OR REPLACE FUNCTION teste.fechado191() RETURNS jsonb LANGUAGE sql AS $$ SELECT teste.horario191('2 hours', '6 hours') $$;
CREATE OR REPLACE FUNCTION teste.aberto191() RETURNS jsonb LANGUAGE sql AS $$ SELECT teste.horario191('-2 hours', '6 hours') $$;
-- Um período a contar de hoje, no calendário da loja.
CREATE OR REPLACE FUNCTION teste.dias191(p_de integer, p_ate integer) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_array(jsonb_build_object('de', to_char(timezone('America/Sao_Paulo', now()) + make_interval(days => p_de), 'YYYY-MM-DD'),
                                              'ate', to_char(timezone('America/Sao_Paulo', now()) + make_interval(days => p_ate), 'YYYY-MM-DD')));
$$;
CREATE OR REPLACE FUNCTION teste.cardapio191(p_slug text DEFAULT 'loja-a') RETURNS jsonb LANGUAGE sql AS $$ SELECT public.cardapio_publico(p_slug) $$;
-- Os horários de uma lista do cardápio (janelas ou lotados), um por linha.
CREATE OR REPLACE FUNCTION teste.horas191(p_lista text, p_slug text DEFAULT 'loja-a') RETURNS SETOF jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('dia', d ->> 'dia', 'hora', h)
    FROM (SELECT public.cardapio_publico(p_slug) -> 'abertura' -> p_lista AS j) c,
         jsonb_array_elements(CASE WHEN jsonb_typeof(c.j) = 'array' THEN c.j ELSE '[]' END) d,
         jsonb_array_elements_text(d -> 'horas') h
   ORDER BY d ->> 'dia', h;
$$;
-- O pedido como a vitrine manda, com um telefone e um aparelho por cliente.
CREATE OR REPLACE FUNCTION teste.pedido191(p_n integer, p_marcado jsonb DEFAULT NULL, p_produto integer DEFAULT 19101) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object(
    'cliente',   jsonb_build_object('nome', 'Lia 191', 'telefone', '5198191' || lpad(p_n::text, 4, '0')),
    'entrega',   jsonb_build_object('tipo', 'retirada'),
    'pagamento', jsonb_build_object('forma', 'pix'),
    'dispositivo_id', 'd1910000-0000-4000-8000-' || lpad(p_n::text, 12, '0'),
    'itens',     jsonb_build_array(jsonb_build_object('produto_id', p_produto, 'qtd', 1)))
    || CASE WHEN p_marcado IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('agendar_para', p_marcado) END;
$$;
CREATE OR REPLACE FUNCTION teste.pedir191(p_n integer, p_marcado jsonb DEFAULT NULL, p_slug text DEFAULT 'loja-a') RETURNS text LANGUAGE sql AS $$
  SELECT teste.recusa191(format('SELECT public.criar_pedido_delivery(%L, %L)', p_slug, teste.pedido191(p_n, p_marcado, CASE p_slug WHEN 'loja-a' THEN 19101 ELSE 19102 END)));
$$;
CREATE OR REPLACE FUNCTION teste.loja191() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email, encrypted_password)
  SELECT teste.login191(n), 'pessoa191-' || n || '@teste.local', 'x' FROM generate_series(1, 4) n;
  INSERT INTO public.users (id, auth_id, name, username, role, active, tenant_id) VALUES
    (19102, teste.login191(2), 'Caio', 'caio191', 'caixa',   true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (19103, teste.login191(3), 'Gil',  'gil191',  'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (19104, teste.login191(4), 'Beto', 'beto191', 'gerente', true, 'bbbbbbbb-0000-0000-0000-000000000002');
  INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'ativo', current_date + 20, 3),
         ('bbbbbbbb-0000-0000-0000-000000000002', 'ativo', current_date + 20, 3)
  ON CONFLICT (tenant_id) DO UPDATE SET status = 'ativo', data_vencimento = current_date + 20, isento_ate = NULL;
  INSERT INTO public.config_delivery (tenant_id, aberto, horario, tempo_preparo_min, fuso, agendar_dias, permite_retirada, endereco_origem)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', false, teste.fechado191(), 30, 'America/Sao_Paulo', 3, true, 'Rua da Loja A, 1'),
         ('bbbbbbbb-0000-0000-0000-000000000002', false, teste.fechado191(), 30, 'America/Sao_Paulo', 3, true, 'Rua da Loja B, 2')
  ON CONFLICT (tenant_id) DO UPDATE SET aberto = false, horario = excluded.horario, pedido_minimo = 0, tempo_preparo_min = 30, fuso = excluded.fuso,
    agendar_dias = 3, aceite_automatico = false, permite_retirada = true, endereco_origem = excluded.endereco_origem;
  INSERT INTO public.products (id, name, price, category, tenant_id) VALUES
    (19101, 'Marmita 191', 25, 'Marmitas 191', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (19102, 'Marmita B 191', 25, 'Marmitas 191', 'bbbbbbbb-0000-0000-0000-000000000002');
  INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000001', 19101, true), ('bbbbbbbb-0000-0000-0000-000000000002', 19102, true);
$$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA teste TO anon, authenticated;

-- ── 2. O cardápio e o pedido no dia fechado ────────────────────────
BEGIN;
SELECT teste.loja191();
-- Sem dia marcado e sem limite, a resposta é a de antes: nenhuma chave nova.
SELECT teste.conferir((SELECT dias_fechados = '[]'::jsonb AND agendar_limite IS NULL FROM public.config_delivery WHERE tenant_id = :A)
  AND NOT teste.cardapio191() -> 'abertura' ? 'lotados', '2. a loja nasce sem dia fechado e sem limite, e o cardápio responde como antes');
-- Dentro do horário, com a loja aberta, o dono marca hoje (e ontem, para a faixa
-- que virou a noite não responder no lugar da de hoje quando o cenário roda de
-- madrugada).
UPDATE public.config_delivery SET horario = teste.aberto191() WHERE tenant_id IN (:A, :B);
SELECT teste.conferir((teste.cardapio191() ->> 'aberto')::boolean AND teste.pedir191(1) IS NULL, '2. antes de marcar, a loja está aberta e recebe');
UPDATE public.config_delivery SET dias_fechados = teste.dias191(-1, 0) WHERE tenant_id = :A;
CREATE TEMP TABLE amanha191 AS SELECT to_char(timezone('America/Sao_Paulo', now()) + interval '1 day', 'YYYY-MM-DD') AS dia;
GRANT SELECT ON amanha191 TO anon;
SET LOCAL ROLE anon;
SELECT teste.conferir((SELECT (c ->> 'aberto')::boolean IS FALSE AND c -> 'abertura' ->> 'dia' >= (SELECT dia FROM amanha191)
      AND c -> 'abertura' ->> 'hora' = to_char(timezone('America/Sao_Paulo', now()) - interval '2 hours', 'HH24:MI') FROM (SELECT teste.cardapio191() AS c) x),
  '2. no dia fechado o cardápio não abre, e diz o próximo dia de verdade');
SELECT teste.conferir((SELECT count(*) > 0 AND bool_and(h ->> 'dia' >= (SELECT dia FROM amanha191)) FROM teste.horas191('janelas') h), '2. e só oferece horário a partir dele');
SELECT teste.conferir(teste.pedir191(2) = 'P0001 Estabelecimento fechado para pedidos no momento.', '2. o pedido para agora é recusado');
SELECT teste.conferir((teste.cardapio191('loja-b') ->> 'aberto')::boolean, '2. a loja B, com o mesmo horário e sem dia marcado, continua aberta');
RESET ROLE;
-- A aba do painel na versão anterior não sabe do dia fechado: grava o aberto que o
-- horário pede, e salva o horário sem a chave nova.
SET LOCAL ROLE authenticated;
SELECT teste.como191('gerente', 3);
UPDATE public.config_delivery SET aberto = true WHERE tenant_id = :A;
SELECT teste.conferir((SELECT aberto FROM public.config_delivery WHERE tenant_id = :A) AND (teste.cardapio191() ->> 'aberto')::boolean IS FALSE
  AND teste.pedir191(2) = 'P0001 Estabelecimento fechado para pedidos no momento.', '2. a aba antiga grava aberto, e o cardápio continua fechado');
UPDATE public.config_delivery SET horario = teste.aberto191() || '{"dias": [0, 1, 2, 3, 4, 5, 6]}' WHERE tenant_id = :A;
SELECT teste.conferir((SELECT dias_fechados = teste.dias191(-1, 0) FROM public.config_delivery WHERE tenant_id = :A) AND (teste.cardapio191() ->> 'aberto')::boolean IS FALSE,
  '2. e salvar o horário por ela não apaga os dias fechados');
-- Na mão, quem abre e fecha é a pessoa.
UPDATE public.config_delivery SET horario = teste.aberto191() || '{"auto": false}' WHERE tenant_id = :A;
SELECT teste.conferir((teste.cardapio191() ->> 'aberto')::boolean AND teste.pedir191(2) IS NULL, '2. com o controle manual, o dia marcado não fecha a loja');
RESET ROLE;
-- O cliente estava com a lista na tela quando o dono marcou o dia.
UPDATE public.config_delivery SET horario = teste.fechado191(), aberto = false, dias_fechados = '[]' WHERE tenant_id = :A;
CREATE TEMP TABLE marcado191 AS SELECT h AS j, row_number() OVER () AS n FROM teste.horas191('janelas') h;
GRANT SELECT ON marcado191 TO anon;
UPDATE public.config_delivery SET dias_fechados = teste.dias191(-1, 5) WHERE tenant_id = :A;
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.pedir191(3, (SELECT j FROM marcado191 WHERE n = 1)) = 'GMV02 Esse horário não está mais disponível. Escolha outro horário para agendar.'
  AND (SELECT count(*) > 3 AND bool_and(teste.pedir191(3, j) LIKE 'GMV02 %') FROM marcado191), '2. o horário que o cliente via no dia fechado é recusado, e nada é gravado');
SELECT teste.conferir(teste.cardapio191() -> 'abertura' -> 'janelas' = 'null'::jsonb AND teste.cardapio191() -> 'abertura' ->> 'hora' IS NOT NULL,
  '2. com todos os dias aceitos fechados, o cardápio só diz quando abre');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 2 FROM public.delivery_pedidos WHERE cliente_nome = 'Lia 191'), '2. só entraram os dois pedidos de quando a loja recebia');
ROLLBACK;

-- Marcar o dia não mexe em pedido que já existe, nem impede de começar.
BEGIN;
SELECT teste.loja191();
SELECT teste.conferir(teste.pedir191(1, (SELECT h FROM teste.horas191('janelas') h LIMIT 1)) IS NULL, '2. um cliente agenda');
CREATE TEMP TABLE antes191 AS SELECT to_jsonb(p) AS p FROM public.delivery_pedidos p WHERE cliente_nome = 'Lia 191';
GRANT SELECT ON antes191 TO authenticated;
SET LOCAL ROLE authenticated;
SELECT teste.como191('gerente', 3);
UPDATE public.config_delivery SET dias_fechados = teste.dias191(-1, 5) WHERE tenant_id = :A;
SELECT teste.conferir((SELECT to_jsonb(p) = (SELECT p FROM antes191) FROM public.delivery_pedidos p WHERE cliente_nome = 'Lia 191'), '2. marcar o dia não cancela nem muda o pedido');
SELECT teste.como191('caixa', 2);
SELECT teste.conferir((public.comecar_pedido_agendado((SELECT id FROM public.delivery_pedidos WHERE cliente_nome = 'Lia 191')) ->> 'ok')::boolean, '2. e a loja que resolver atender começa como sempre');
ROLLBACK;

-- ── 3. O que a coluna aceita, e quem grava ─────────────────────────
BEGIN;
SELECT teste.loja191();
CREATE OR REPLACE FUNCTION teste.gravar191(p_dias jsonb) RETURNS text LANGUAGE sql AS $$
  SELECT teste.recusa191(format('UPDATE public.config_delivery SET dias_fechados = %L WHERE tenant_id = %L', p_dias, 'aaaaaaaa-0000-0000-0000-000000000001'));
$$;
SELECT teste.conferir((SELECT bool_and(teste.gravar191(j::jsonb) IS NULL) FROM unnest(ARRAY[
    '[]', '[{"de": "2027-12-25", "ate": "2027-12-25"}]', '[{"de": "2028-01-01", "ate": "2028-01-15"}, {"de": "2027-12-24", "ate": "2027-12-25"}]',
    '[{"de": "2028-02-29", "ate": "2028-02-29"}]']) j)
  AND teste.gravar191((SELECT jsonb_agg('{"de": "2027-12-25", "ate": "2027-12-25"}'::jsonb) FROM generate_series(1, 60))) IS NULL,
  '3. aceita nenhum período, um, vários, o 29 de fevereiro do ano bissexto, e até sessenta');
SELECT teste.conferir(count(*) = 0, '3. recusa o que não é um período de datas: ' || coalesce(string_agg(j, '; '), '')) FROM unnest(ARRAY[
    '{}', '"2027-12-25"', 'null', '[1]', '["2027-12-25"]', '[null]', '[{}]', '[{"de": "2027-12-25"}]', '[{"de": "2027-12-25", "ate": null}]',
    '[{"de": 20271225, "ate": 20271225}]', '[{"de": "2027-12-25", "ate": 20271225}]', '[{"de": "2027-12-26", "ate": "2027-12-25"}]',
    '[{"de": "25/12/2027", "ate": "25/12/2027"}]', '[{"de": "0", "ate": "9"}]', '[{"de": "2027-12-25", "ate": "2027-12-25"}, {"de": "x", "ate": "y"}]',
    '[[]]', '[[{"de": "2027-12-25", "ate": "2027-12-25"}]]', '[{"de": ["2027-12-25"], "ate": "2027-12-25"}]']) j
 WHERE teste.gravar191(j::jsonb) IS NULL OR teste.gravar191(j::jsonb) NOT LIKE '23514 %';
-- Quem grava direto pela API não passa pela tela: a data tem de existir no calendário.
SELECT teste.conferir(count(*) = 0, '3. recusa a data que não existe: ' || coalesce(string_agg(d, '; '), '')) FROM unnest(ARRAY[
    '2027-02-29', '2027-02-31', '2027-04-31', '2027-13-01', '2027-00-10', '2027-12-00', '2027-12-45', '20277-01-15',
    -- No ano 0000 o banco lê como data o que não existe em ano nenhum.
    '0000-02-30', '0000-02-31', '0000-04-31', '0000-06-31', '0000-09-31', '0000-11-31', '0999-12-31']) d
 WHERE coalesce(teste.gravar191(jsonb_build_array(jsonb_build_object('de', '2027-01-04', 'ate', d))), '') NOT LIKE '23514 %'
    OR coalesce(teste.gravar191(jsonb_build_array(jsonb_build_object('de', d, 'ate', '2099-12-31'))), '') NOT LIKE '23514 %';
SELECT teste.conferir(teste.gravar191((SELECT jsonb_agg('{"de": "2027-12-25", "ate": "2027-12-25"}'::jsonb) FROM generate_series(1, 61))) LIKE '23514 %'
  AND teste.recusa191('UPDATE public.config_delivery SET dias_fechados = NULL') LIKE '23502 %', '3. e nem mais de sessenta, nem vazio de verdade');
SELECT teste.conferir((SELECT bool_and(teste.recusa191(format('UPDATE public.config_delivery SET agendar_limite = %s', n)) IS NULL) FROM unnest(ARRAY['1', '2', '3', '5', '10', '15', '20', 'NULL']) n)
  AND (SELECT bool_and(teste.recusa191(format('UPDATE public.config_delivery SET agendar_limite = %s', n)) LIKE '23514 %') FROM unnest(ARRAY['0', '-1', '4', '100']) n),
  '3. o limite só aceita os números da tela, ou nenhum');
UPDATE public.config_delivery SET dias_fechados = '[]', agendar_limite = NULL;
SET LOCAL ROLE authenticated;
SELECT teste.como191('caixa', 2);
UPDATE public.config_delivery SET dias_fechados = teste.dias191(0, 0), agendar_limite = 1 WHERE tenant_id = :A;
SELECT teste.como191('gerente', 4, :B);
UPDATE public.config_delivery SET dias_fechados = teste.dias191(0, 0), agendar_limite = 1 WHERE tenant_id = :A;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.config_delivery WHERE tenant_id = :A), '3. a gerência da loja B não lê os dias da loja A');
RESET ROLE;
SELECT teste.conferir((SELECT dias_fechados = '[]' AND agendar_limite IS NULL FROM public.config_delivery WHERE tenant_id = :A), '3. o caixa e a gerência de outra loja não marcam dia nem mudam o limite');
SET LOCAL ROLE authenticated;
SELECT teste.como191('gerente', 3);
UPDATE public.config_delivery SET dias_fechados = teste.dias191(0, 0), agendar_limite = 2 WHERE tenant_id = :A;
SELECT teste.conferir((SELECT dias_fechados = teste.dias191(0, 0) AND agendar_limite = 2 FROM public.config_delivery WHERE tenant_id = :A), '3. a gerência da loja, sim');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa191('SELECT public.delivery_separar_lotados(''{}'', gen_random_uuid(), 1, ''UTC'')') LIKE '42501 %'
  AND teste.recusa191('SELECT public.delivery_dia_fechado(''{}'', current_date)') LIKE '42501 %'
  AND teste.recusa191('SELECT dias_fechados, agendar_limite FROM public.config_delivery') LIKE '42501 %',
  '3. o visitante não chama as funções de dentro nem lê a configuração');
RESET ROLE;
ROLLBACK;

-- ── 4. O limite por horário ────────────────────────────────────────
BEGIN;
SELECT teste.loja191();
UPDATE public.config_delivery SET agendar_limite = 2 WHERE tenant_id = :A;
CREATE TEMP TABLE h191 AS SELECT h AS j, row_number() OVER () AS n FROM teste.horas191('janelas') h;
GRANT SELECT ON h191 TO anon, authenticated;
SET LOCAL ROLE anon;
SELECT teste.conferir(NOT teste.cardapio191() -> 'abertura' ? 'lotados' AND (SELECT count(*) > 3 FROM h191), '4. com limite e nenhum pedido, o cardápio não fala em lotado');
SELECT teste.conferir(teste.pedir191(1, (SELECT j FROM h191 WHERE n = 2)) IS NULL AND NOT teste.cardapio191() -> 'abertura' ? 'lotados', '4. o primeiro entra, e o horário continua aberto');
SELECT teste.conferir(teste.pedir191(2, (SELECT j FROM h191 WHERE n = 2)) IS NULL, '4. o segundo entra');
SELECT teste.conferir((SELECT array_agg(h) = ARRAY[(SELECT j FROM h191 WHERE n = 2)] FROM teste.horas191('lotados') h)
  AND (SELECT array_agg(h) = (SELECT array_agg(j ORDER BY n) FROM h191 WHERE n <> 2) FROM teste.horas191('janelas') h),
  '4. cheio, o horário sai dos que dá para marcar e vai para os lotados; os outros ficam');
SELECT teste.conferir(teste.pedir191(3, (SELECT j FROM h191 WHERE n = 2)) = 'GMV02 Esse horário acabou de lotar. Escolha outro horário para agendar. [lotado]',
  '4. o terceiro é recusado, com o código que a vitrine antiga já trata');
SELECT teste.conferir(teste.pedir191(3, (SELECT j FROM h191 WHERE n = 3)) IS NULL, '4. e entra no horário seguinte');
SELECT teste.conferir((SELECT array_agg(k ORDER BY k) = ARRAY['dia', 'hoje', 'hora', 'janelas', 'lotados'] FROM jsonb_object_keys(teste.cardapio191() -> 'abertura') k)
  AND (SELECT bool_and(d - 'dia' - 'horas' = '{}') FROM jsonb_array_elements(teste.cardapio191() -> 'abertura' -> 'lotados') d),
  '4. o cardápio diz que lotou, e não quantos pedidos há nem quantos cabem');
SELECT teste.conferir(NOT teste.cardapio191('loja-b') -> 'abertura' ? 'lotados' AND (SELECT bool_and(teste.pedir191(n, (SELECT j FROM h191 WHERE n = 2), 'loja-b') IS NULL) FROM generate_series(1, 4) n),
  '4. a conta é da loja: a B, sem limite, recebe quatro no mesmo horário');
RESET ROLE;
-- Começar não libera a vaga: a cozinha continua com ele para aquela hora. Cancelar
-- libera.
SET LOCAL ROLE authenticated;
SELECT teste.como191('caixa', 2);
SELECT teste.conferir((public.comecar_pedido_agendado((SELECT id FROM public.delivery_pedidos WHERE cliente_telefone = '51981910001')) ->> 'ok')::boolean, '4. o caixa começa um deles antes da hora');
RESET ROLE;
SELECT teste.conferir(teste.pedir191(4, (SELECT j FROM h191 WHERE n = 2)) LIKE 'GMV02 %[lotado]', '4. começado, continua contando');
UPDATE public.delivery_pedidos SET status = 'cancelado' WHERE cliente_telefone = '51981910002' AND tenant_id = :A;
SELECT teste.conferir(NOT teste.cardapio191() -> 'abertura' ? 'lotados' AND teste.pedir191(4, (SELECT j FROM h191 WHERE n = 2)) IS NULL, '4. cancelado, libera a vaga, e o próximo cliente entra');
-- O dono baixa o limite: o que já foi marcado fica.
UPDATE public.config_delivery SET agendar_limite = 1 WHERE tenant_id = :A;
SELECT teste.conferir((SELECT count(*) = 2 FROM teste.horas191('lotados')) AND (SELECT count(*) = 3 FROM public.delivery_pedidos WHERE tenant_id = :A AND cliente_nome = 'Lia 191' AND status <> 'cancelado'),
  '4. baixar o limite só muda o que ainda dá para marcar');
-- O dia inteiro cheio, e depois tudo cheio.
INSERT INTO public.delivery_pedidos (tenant_id, numero, cliente_nome, cliente_telefone, created_at, endereco, subtotal, total, forma_pagamento, status, agendado_para, comecar_em, comanda_agendada)
SELECT :A, '191-' || n, 'Lia 191', '5198192' || lpad(n::text, 4, '0'), now() - interval '1 day', 'x', 1, 1, 'pix', 'agendado', timezone('America/Sao_Paulo', ((j ->> 'dia') || ' ' || (j ->> 'hora'))::timestamp), now(), '{}'
  FROM h191 WHERE j ->> 'dia' = (SELECT max(j ->> 'dia') FROM h191);
SELECT teste.conferir((SELECT bool_and(h ->> 'dia' <> (SELECT max(j ->> 'dia') FROM h191)) FROM teste.horas191('janelas') h)
  AND (SELECT count(*) FROM teste.horas191('lotados') h WHERE h ->> 'dia' = (SELECT max(j ->> 'dia') FROM h191)) = (SELECT count(*) FROM h191 WHERE j ->> 'dia' = (SELECT max(j ->> 'dia') FROM h191)),
  '4. o dia todo cheio só aparece entre os lotados');
INSERT INTO public.delivery_pedidos (tenant_id, numero, cliente_nome, cliente_telefone, created_at, endereco, subtotal, total, forma_pagamento, status, agendado_para, comecar_em, comanda_agendada)
SELECT :A, '191-x' || n, 'Lia 191', '5198193' || lpad(n::text, 4, '0'), now() - interval '1 day', 'x', 1, 1, 'pix', 'agendado', timezone('America/Sao_Paulo', ((j ->> 'dia') || ' ' || (j ->> 'hora'))::timestamp), now(), '{}' FROM h191;
SELECT teste.conferir(teste.cardapio191() -> 'abertura' -> 'janelas' = 'null'::jsonb AND (SELECT count(*) FROM teste.horas191('lotados')) = (SELECT count(*) FROM h191)
  AND teste.cardapio191() -> 'abertura' ->> 'hora' IS NOT NULL, '4. tudo cheio: nenhum horário para marcar, os lotados à parte, e ainda diz quando abre');
-- Sem limite de novo, tudo volta.
UPDATE public.config_delivery SET agendar_limite = NULL WHERE tenant_id = :A;
SELECT teste.conferir(NOT teste.cardapio191() -> 'abertura' ? 'lotados' AND (SELECT count(*) FROM teste.horas191('janelas')) = (SELECT count(*) FROM h191)
  AND teste.pedir191(9, (SELECT j FROM h191 WHERE n = 2)) IS NULL, '4. sem limite, o cardápio e o pedido são os de antes');
ROLLBACK;

-- O limite vale também quando a loja abriu com o cliente na tela, e não para o
-- pedido de agora.
BEGIN;
SELECT teste.loja191();
UPDATE public.config_delivery SET agendar_limite = 1, horario = teste.aberto191() WHERE tenant_id = :A;
CREATE TEMP TABLE a191 AS SELECT public.delivery_dia_e_hora(j) AS j FROM public.delivery_janelas(teste.aberto191(), 30, 1, timezone('America/Sao_Paulo', now())) j ORDER BY j LIMIT 1;
SELECT teste.conferir(teste.pedir191(1, (SELECT j FROM a191)) IS NULL AND teste.pedir191(2, (SELECT j FROM a191)) LIKE 'GMV02 %[lotado]', '4. com a loja já aberta, o horário marcado também lota');
SELECT teste.conferir((SELECT bool_and(teste.pedir191(n) IS NULL) FROM generate_series(3, 5) n) AND NOT teste.cardapio191() ? 'abertura', '4. o pedido para agora não tem limite por horário');
-- Sem horário automático não há o que separar.
UPDATE public.config_delivery SET aberto = false, horario = '{}' WHERE tenant_id = :A;
SELECT teste.conferir(teste.cardapio191() -> 'abertura' = 'null'::jsonb, '4. fechada na mão, com limite: o cardápio responde como antes');
ROLLBACK;

-- ── 5. Dois clientes na última vaga ────────────────────────────────
-- Em conexões separadas (dblink): o primeiro grava e ainda não terminou; o segundo
-- espera na fila da loja, e conta com ele.
CREATE EXTENSION IF NOT EXISTS dblink WITH SCHEMA teste;
SELECT teste.loja191();
UPDATE public.config_delivery SET agendar_limite = 1 WHERE tenant_id = :A;
CREATE TABLE teste.corrida191 AS SELECT h AS j, row_number() OVER () AS n FROM teste.horas191('janelas') h LIMIT 2;
SELECT set_config('teste.conexao191', format('dbname=%s host=%s port=%s user=postgres', current_database(),
  split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port')), false);
CREATE OR REPLACE FUNCTION teste.envio191(p_n integer, p_hora integer) RETURNS text LANGUAGE sql AS $$
  SELECT format('SELECT public.criar_pedido_delivery(''loja-a'', %L) ->> ''status''', teste.pedido191(p_n, (SELECT j FROM teste.corrida191 WHERE n = p_hora)));
$$;
SELECT teste.dblink_connect(c, current_setting('teste.conexao191')),
       teste.dblink_exec(c, $q$ BEGIN; SET LOCAL statement_timeout = '15s'; SET LOCAL ROLE anon $q$) FROM (VALUES ('ana191'), ('bia191')) x(c);
SELECT teste.conferir((SELECT r = 'agendado' FROM teste.dblink('ana191', teste.envio191(1, 1)) AS t(r text)), '5. a primeira cliente pega a última vaga, e a gravação ainda não terminou');
SELECT teste.dblink_send_query('bia191', teste.envio191(2, 1));
SELECT pg_sleep(0.5);
SELECT teste.conferir(teste.dblink_is_busy('bia191') = 1, '5. a segunda, no mesmo instante, espera a vez');
SELECT teste.dblink_exec('ana191', 'COMMIT');
SELECT teste.conferir(teste.recusa191($q$ SELECT * FROM teste.dblink_get_result('bia191') AS t(r text) $q$) LIKE 'GMV02 Esse horário acabou de lotar.%'
  AND (SELECT count(*) = 1 FROM public.delivery_pedidos WHERE cliente_nome = 'Lia 191'), '5. e lê que lotou: um pedido só na vaga');
SELECT count(*) FROM teste.dblink_get_result('bia191') AS t(r text);
SELECT teste.dblink_exec('bia191', 'ROLLBACK');
SELECT teste.conferir((SELECT r = 'agendado' FROM teste.dblink('bia191', teste.envio191(2, 2)) AS t(r text)), '5. e marca o horário seguinte');
SELECT teste.dblink_disconnect('ana191'), teste.dblink_disconnect('bia191');

-- ── 6. Quem grava em config_delivery ───────────────────────────────
-- A regra de escrita olhava só o cargo do token, que vale por até uma hora depois do
-- desligamento: a gerente desligada marcava meses de dias fechados, e eles ficavam. As
-- três regras são as da 20270331, com o mesmo nome e a mesma guarda.
-- Executa como a pessoa e desfaz tudo, o preparo inclusive, que roda como dono do
-- banco. "passou: <linhas>" ou "SQLSTATE mensagem".
CREATE OR REPLACE FUNCTION teste.tentar191(p_papel text, p_token jsonb, p_sql text, p_preparo text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_linhas integer;
BEGIN
  IF p_preparo IS NOT NULL THEN EXECUTE p_preparo; END IF;
  PERFORM set_config('request.jwt.claims', p_token::text, true);
  EXECUTE format('SET LOCAL ROLE %I', p_papel);
  EXECUTE p_sql;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  RAISE EXCEPTION USING ERRCODE = 'ZZ191', MESSAGE = v_linhas;
EXCEPTION
  WHEN SQLSTATE 'ZZ191' THEN RETURN 'passou: ' || SQLERRM;
  WHEN others THEN RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
CREATE OR REPLACE FUNCTION teste.token191(p_cargo text, p_n integer, p_tenant uuid DEFAULT 'aaaaaaaa-0000-0000-0000-000000000001') RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('sub', teste.login191(p_n), 'role', 'authenticated', 'app_metadata', jsonb_build_object('gastro_role', p_cargo, 'tenant_id', p_tenant));
$$;
CREATE TABLE teste.quem191 (quem text, papel text, token jsonb, em_dia boolean);
INSERT INTO teste.quem191 VALUES
  ('gerente em dia', 'authenticated', teste.token191('gerente', 3), true),
  ('administradora em dia', 'authenticated', teste.token191('admin', 5), true),
  ('caixa em dia', 'authenticated', teste.token191('caixa', 2), true),
  ('garçom em dia', 'authenticated', teste.token191('garcom', 6), true),
  ('gerente de outra loja', 'authenticated', teste.token191('gerente', 4, 'bbbbbbbb-0000-0000-0000-000000000002'), true),
  ('super-admin', 'authenticated', teste.token191('plataforma', 7, NULL), true),
  ('servidor', 'service_role', '{"role": "service_role"}', true),
  ('visitante', 'anon', '{"role": "anon"}', true),
  ('gerente desligada', 'authenticated', teste.token191('gerente', 8), false),
  ('administradora desligada', 'authenticated', teste.token191('admin', 9), false),
  ('gerente que virou garçom', 'authenticated', teste.token191('gerente', 6), false),
  ('administradora que virou caixa', 'authenticated', teste.token191('admin', 2), false),
  ('login de gerente sem cadastro', 'authenticated', teste.token191('gerente', 99), false);
-- Tudo o que grava na tabela. As telas mandam um upsert só com os campos mudados
-- (atualizarConfigDelivery): o painel e a abertura automática dele mandam o aberto; a
-- aba Entrega, as taxas, a retirada, o agendamento e o WhatsApp; as Configurações, do
-- computador e do celular, o horário, as chaves e os dias. Quem nunca salvou o delivery
-- cria a linha pelo mesmo caminho. O Console e o servidor, mais abaixo.
CREATE OR REPLACE FUNCTION teste.upsert191(p_campos jsonb) RETURNS text LANGUAGE sql AS $$
  SELECT format('INSERT INTO public.config_delivery (tenant_id, updated_at, %1$s) SELECT %2$L, now(), %1$s FROM jsonb_populate_record(NULL::public.config_delivery, %3$L)
                 ON CONFLICT (tenant_id) DO UPDATE SET updated_at = excluded.updated_at, %4$s RETURNING tenant_id',
    string_agg(quote_ident(c), ', '), 'aaaaaaaa-0000-0000-0000-000000000001', p_campos, string_agg(format('%1$I = excluded.%1$I', c), ', ')) FROM jsonb_object_keys(p_campos) c;
$$;
CREATE TABLE teste.faz191 (faz text, comando text, preparo text);
INSERT INTO teste.faz191 (faz, comando) VALUES
  ('abrir e fechar, na mão ou no automático', teste.upsert191('{"aberto": true}')),
  ('o horário', teste.upsert191('{"horario": {"auto": true, "dias": [1], "faixas": [{"abre": "11:00", "fecha": "14:00"}]}, "aberto": false}')),
  ('os dias fechados', teste.upsert191('{"dias_fechados": [{"de": "2028-01-01", "ate": "2028-03-30"}], "aberto": false}')),
  ('o agendamento e o limite', teste.upsert191('{"agendar_dias": 7, "agendar_limite": 5}')),
  ('a faixa de taxa', teste.upsert191('{"faixas_taxa": [{"bairro": "Centro", "taxa": 5}]}')),
  ('a entrega e a retirada', teste.upsert191('{"pedido_minimo": 20, "tempo_preparo_min": 45, "endereco_origem": "Rua Nova, 9", "endereco_origem_bloqueado": true, "origem_lat": -30, "origem_lng": -51, "permite_retirada": false}')),
  ('as chaves', teste.upsert191('{"whatsapp_no_aceite": true, "aceite_automatico": true, "espelhar_desabilitado": true, "sincronizar_automatico": true}')),
  ('o WhatsApp da loja', teste.upsert191('{"whatsapp_loja": "51999990191"}')),
  ('mudar direto pela API', $$UPDATE public.config_delivery SET dias_fechados = '[]' WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$),
  ('excluir direto pela API', $$DELETE FROM public.config_delivery WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$);
INSERT INTO teste.faz191 VALUES
  ('a primeira gravação da loja', teste.upsert191('{"dias_fechados": [], "aberto": false}'), $$DELETE FROM public.config_delivery WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$);
CREATE OR REPLACE FUNCTION teste.rodada191() RETURNS TABLE (quem text, em_dia boolean, faz text, resultado text) LANGUAGE sql AS $$
  SELECT q.quem, q.em_dia, f.faz, teste.tentar191(q.papel, q.token, f.comando, f.preparo) FROM teste.quem191 q CROSS JOIN teste.faz191 f;
$$;
-- As duas lojas e as pessoas de 1 a 4 são as do bloco 5, que ficou gravado.
CREATE OR REPLACE FUNCTION teste.pessoas191() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email) SELECT teste.login191(n), 'pessoa191-' || n || '@teste.local' FROM generate_series(5, 9) n;
  INSERT INTO public.users (id, auth_id, name, username, role, active, tenant_id) VALUES
    (19105, teste.login191(5), 'Dora', 'dora191', 'admin', true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (19106, teste.login191(6), 'Nico', 'nico191', 'garcom', true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (19107, teste.login191(7), 'Kora', 'kora191', 'plataforma', true, NULL),
    (19108, teste.login191(8), 'Rita', 'rita191', 'gerente', false, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (19109, teste.login191(9), 'Lena', 'lena191', 'admin', false, 'aaaaaaaa-0000-0000-0000-000000000001');
$$;
GRANT EXECUTE ON FUNCTION teste.tentar191(text, jsonb, text, text), teste.token191(text, integer, uuid) TO anon, authenticated;

BEGIN;
SELECT teste.pessoas191();
CREATE TEMP TABLE hoje191 AS SELECT * FROM teste.rodada191();
SELECT teste.conferir((SELECT count(*) = 3 AND bool_and(permissive = 'RESTRICTIVE' AND roles = '{public}') AND array_agg(cmd ORDER BY cmd) = ARRAY['DELETE', 'INSERT', 'UPDATE']
                          AND bool_and(COALESCE(qual, with_check) = '(gestao_ativa_no_cadastro() OR (is_super_admin() IS TRUE))' AND COALESCE(with_check, qual) = COALESCE(qual, with_check)
                                       AND policyname = 'config_delivery_' || lower(cmd) || '_so_gestao_ativa')
                         FROM pg_policies WHERE schemaname = 'public' AND tablename = 'config_delivery' AND policyname LIKE '%so_gestao_ativa'),
  '6. config_delivery tem as três travas da 20270331, com o mesmo nome e a mesma guarda');
SELECT teste.conferir((SELECT count(*) = 22 AND bool_and(resultado = 'passou: 1') FROM hoje191 WHERE quem IN ('gerente em dia', 'administradora em dia')),
  '6. a gerente e a administradora em dia gravam tudo o que as telas do delivery gravam, e a primeira gravação da loja');
SELECT teste.conferir((SELECT count(*) = 55 AND bool_and(resultado !~ '^passou: [1-9]') FROM hoje191 WHERE NOT em_dia),
  '6. quem foi desligado, rebaixado ou não tem cadastro não grava nada, com o acesso antigo: '
  || COALESCE((SELECT string_agg(quem || ', ' || faz, '; ') FROM hoje191 WHERE NOT em_dia AND resultado ~ '^passou: [1-9]'), ''));
-- O app grava por upsert, e a recusa chega como erro, com o código que a tela conhece.
-- Zero linhas, calado, pareceria que gravou.
SELECT teste.conferir((SELECT count(*) = 45 AND bool_and(resultado LIKE '42501 %') FROM hoje191 WHERE NOT em_dia AND faz NOT LIKE '%direto pela API'),
  '6. e a recusa do que o app manda é sempre o erro 42501, nunca zero linhas em silêncio');
-- O caso inteiro, sem desfazer: a desligada marca meses, e o cardápio continua abrindo.
UPDATE public.config_delivery SET horario = teste.aberto191() WHERE tenant_id = :A;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', teste.token191('gerente', 8)::text, true);
SELECT teste.conferir(teste.recusa191(teste.upsert191(jsonb_build_object('dias_fechados', teste.dias191(0, 89), 'aberto', false))) LIKE '42501 %', '6. a gerente desligada marca três meses de dias fechados, e é recusada');
RESET ROLE;
SELECT teste.conferir((SELECT dias_fechados = '[]' FROM public.config_delivery WHERE tenant_id = :A) AND (teste.cardapio191() ->> 'aberto')::boolean, '6. nada ficou, e o cardápio continua aberto');
-- A prova de que ninguém em dia perdeu nada: a mesma rodada sem as três regras.
DROP POLICY config_delivery_insert_so_gestao_ativa ON public.config_delivery;
DROP POLICY config_delivery_update_so_gestao_ativa ON public.config_delivery;
DROP POLICY config_delivery_delete_so_gestao_ativa ON public.config_delivery;
CREATE TEMP TABLE antes191 AS SELECT * FROM teste.rodada191();
SELECT teste.conferir((SELECT count(*) = 88 AND bool_and(a.resultado = h.resultado) FROM antes191 a JOIN hoje191 h USING (quem, faz) WHERE a.em_dia),
  '6. quem está em dia tem o mesmo resultado de antes em tudo: gestão, caixa, garçom, outra loja, super-admin, servidor e visitante');
SELECT teste.conferir((SELECT count(*) = 22 AND bool_and(resultado !~ '^passou: [1-9]') FROM antes191 WHERE quem IN ('caixa em dia', 'garçom em dia')),
  '6. o caixa e o garçom já não gravavam ali, pela regra do cargo');
SELECT teste.conferir((SELECT count(*) = 55 AND bool_and(resultado = 'passou: 1') FROM antes191 WHERE NOT em_dia),
  '6. e eram mesmo estas regras que faltavam: sem elas, os cinco de token antigo gravavam tudo');
ROLLBACK;

-- O que grava ali sem ser tela. Pelo catálogo, nenhuma função escreve o nome da tabela, e
-- ela não tem gatilho nem visão. A apagar_dados_estabelecimento, da plataforma, apaga a
-- linha sem escrever o nome, na varredura por tenant_id, e é a única que faz isso. Sobram a
-- loja que nasce pelo Console (o servidor semeia o endereço) e a que é desfeita antes de
-- terminar de nascer, que leva a linha em cascata. O cadastro pago pelo site cria a loja
-- por criar_estabelecimento_do_cadastro, que não toca na tabela.
SELECT teste.conferir(count(*) = 0, '6. nenhuma função do banco grava em config_delivery pelo nome; quem passar a gravar precisa de prova aqui: ' || COALESCE(string_agg(p.oid::regprocedure::text, ', '), ''))
  FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prosrc ~* '(insert\s+into|update|delete\s+from|merge\s+into)\s+(only\s+)?(public\.)?config_delivery\y';
SELECT teste.conferir(string_agg(p.oid::regprocedure::text, ', ') = 'apagar_dados_estabelecimento(uuid,text)', '6. e a única que grava sem escrever o nome da tabela é a varredura da plataforma; outra que surgir precisa de prova aqui: ' || COALESCE(string_agg(p.oid::regprocedure::text, ', '), 'nenhuma'))
  FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prosrc ~* '(insert\s+into|update|delete\s+from|merge\s+into)\s+(only\s+)?(public\.)?%';
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.config_delivery'::regclass AND NOT tgisinternal)
  AND NOT EXISTS (SELECT 1 FROM pg_views WHERE schemaname = 'public' AND definition LIKE '%config_delivery%'), '6. e a tabela não tem gatilho nem visão por cima');
BEGIN;
SELECT teste.pessoas191();
CREATE TEMP TABLE nova191 (id uuid);
GRANT ALL ON nova191 TO authenticated, service_role;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', teste.token191('plataforma', 7, NULL)::text, true);
INSERT INTO nova191 SELECT id FROM public.provisionar_tenant('Loja nova 191');
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims', '{"role": "service_role"}', true);
INSERT INTO public.config_delivery (tenant_id, endereco_origem, origem_lat, origem_lng, updated_at) SELECT id, 'Rua Nova, 1', -30, -51, now() FROM nova191
  ON CONFLICT (tenant_id) DO UPDATE SET endereco_origem = excluded.endereco_origem;
RESET ROLE;
SELECT teste.conferir((SELECT endereco_origem = 'Rua Nova, 1' AND dias_fechados = '[]' FROM public.config_delivery WHERE tenant_id = (SELECT id FROM nova191)), '6. a loja nova nasce pelo Console, com o endereço do delivery');
SAVEPOINT nasceu;
-- A loja que a plataforma apaga, com as três regras no lugar.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', teste.token191('plataforma', 7, NULL)::text, true);
SELECT teste.conferir((SELECT public.apagar_dados_estabelecimento(t.id, COALESCE(NULLIF(btrim(t.slug), ''), t.nome)) -> 'linhas' ->> 'config_delivery' FROM public.tenants t WHERE t.id = (SELECT id FROM nova191)) = '1',
  '6. a plataforma apaga os dados da loja, e a configuração do delivery sai na varredura');
RESET ROLE;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.config_delivery WHERE tenant_id = (SELECT id FROM nova191)), '6. e não sobra nada dela em config_delivery');
ROLLBACK TO SAVEPOINT nasceu;
-- Desfazer a loja esbarra nos grupos de categoria que ela já nasce tendo, com ou sem
-- esta rodada (TD063): aqui eles saem antes.
DELETE FROM public.grupos_categoria WHERE tenant_id = (SELECT id FROM nova191);
DELETE FROM public.unidades_medida WHERE tenant_id = (SELECT id FROM nova191);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', teste.token191('plataforma', 7, NULL)::text, true);
SELECT teste.conferir(public.remover_tenant_provisionado((SELECT id FROM nova191)), '6. o Console desfaz a loja que não terminou de nascer');
RESET ROLE;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.config_delivery WHERE tenant_id = (SELECT id FROM nova191)), '6. e a configuração do delivery dela sai junto, em cascata');
ROLLBACK TO SAVEPOINT nasceu;
-- A primeira gravação do administrador da loja que acabou de nascer.
INSERT INTO auth.users (id, email) VALUES (teste.login191(10), 'pessoa191-10@teste.local');
INSERT INTO public.users (id, auth_id, name, username, role, active, tenant_id) SELECT 19110, teste.login191(10), 'Novo', 'novo191', 'admin', true, id FROM nova191;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', teste.token191('admin', 10, (SELECT id FROM nova191))::text, true);
UPDATE public.config_delivery SET dias_fechados = '[{"de": "2028-01-01", "ate": "2028-01-01"}]';
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(jsonb_array_length(dias_fechados) = 1) FROM public.config_delivery), '6. o administrador da loja nova configura o delivery no primeiro acesso');
ROLLBACK;

-- Arruma a casa: os outros cenários rodam no mesmo banco.
DELETE FROM public.delivery_pedidos WHERE cliente_nome = 'Lia 191';
DELETE FROM public.clientes WHERE nome = 'Lia 191';
DELETE FROM public.products WHERE id IN (19101, 19102);
DELETE FROM public.config_delivery WHERE tenant_id IN (:A, :B);
DELETE FROM public.users WHERE id BETWEEN 19101 AND 19104;
DELETE FROM auth.users WHERE id IN (SELECT teste.login191(n) FROM generate_series(1, 4) n);
DROP TABLE teste.corrida191, teste.casos191, teste.quem191, teste.faz191;
