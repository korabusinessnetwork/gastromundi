-- Cenários da 20270521 (rodada 342, TD116 e a parte do garçom na TD040): o garçom
-- transfere itens de uma comanda para outra só com a senha de um gerente ou
-- administrador, conferida no banco, e não tira item já lançado pela API.
--
-- O DEFEITO: a regra pending_all_auth deixa qualquer login do estabelecimento
-- reescrever a comanda. Pela API, sem senha nenhuma, o garçom baixava a
-- quantidade e o preço de um item já lançado, tirava a linha e apagava a comanda.
--
-- O que se confere aqui:
--   1. o defeito, com o gatilho desta migration tirado;
--   2. a trava, direto na tabela: quantidade, preço, linha, lista, situação, valor
--      negativo, "gravar ou trocar", apagar; e o caixa, como antes. A linha nova que a
--      tela de receber não saberia somar, com sorteio (ajuste 3);
--   3. a trava pela gravar_itens_comanda, com as mesmas linhas;
--   4. todo caminho legítimo do garçom continua: abrir, lançar, somar, mesa e
--      apelido, observação, pedido da mesa, a fila sem internet, a Ponte, a trava de
--      edição, a cozinha, cancelar item com a senha, apagar a comanda vazia;
--   5. a fila com lista velha: outro aparelho somou, e o lançamento do garçom entra;
--   6. quem transfere: sem senha, senha errada, de outro garçom, de gerente de outro
--      estabelecimento, desligado, certa; o caixa sem senha; o rebaixado e o
--      desligado com o token velho; o visitante; o limite de tentativas;
--   7. o que acontece: totais, linhas, junção, observação, trilha, e a senha em
--      lugar nenhum;
--   8. a junção é a mesma regra do app, caso a caso;
--   9. as recusas: outro estabelecimento, que não existe, fechada, delivery, mesma
--      comanda, em uso, nome que já existe, quantidade, cancelado, lista inválida,
--      mensalidade;
--  10. a origem esvaziada sai das abertas, com a cópia no arquivo;
--  11. a mesma tentativa duas vezes transfere uma vez;
--  12. a lista velha não ressuscita o que foi transferido, de nenhum cargo, nem a
--      unidade cancelada com senha antes de o resto da linha sair, com sorteio (ajuste 3);
--  13. a cozinha: o que estava pronto, em preparo e na fila continua onde estava, e
--      nada sai de novo como pedido novo;
--  14. a comanda antiga, com linha sem uid;
--  15. duas transferências cruzadas ao mesmo tempo, e a mesma tentativa em duas
--      conexões;
--  17. a Frente de Caixa com a lista atrasada: ela transfere para uma linha que o
--      celular acabou de mexer, e nenhuma cerveja some do salão (ajuste 1);
--  18. a exclusão da comanda cobrada sem internet, que esperou o caixa: o que entrou
--      depois da conta fica na comanda (ajuste 1), sem o cliente nem o pedido de conta
--      de quem já pagou (ajuste 2). A linha cancelada só sai com a conta paga (ajuste 3).
--      No 13, a cozinha com a lista atrasada (ajuste 2);
--  19. a gravação da Frente de Caixa que esperou o caixa na fila, com as que vinham atrás
--      dela já no banco (ajuste 3).
-- A 20270521 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

-- As frases das recusas, como a API devolve.
\set NAO_TIRA '''GMC09 O garçom não tira nem diminui item já lançado. Use a lixeira do item ou “Transferir itens”, com a senha do administrador ou do gerente.'''
\set NAO_APAGA '''GMC09 O garçom não apaga comanda com item lançado. Chame o caixa, o gerente ou o administrador.'''
\set NAO_FECHA '''GMC09 O garçom não fecha comanda com item lançado. Chame o caixa, o gerente ou o administrador.'''
\set FECHADA '''P0002 Esta comanda não está mais aberta.'''
\set DESTINO_FECHADO '''P0002 A comanda de destino não está mais aberta.'''
\set MUDOU '''GMC03 Um dos itens já saiu ou mudou em outro aparelho.'''
\set INVALIDA '''22023 A lista de itens para transferir não é válida.'''

CREATE OR REPLACE FUNCTION teste.login210(p_n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT ('c2100000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid;
$$;
-- O token de um funcionário, como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como210(p_cargo text, p_n integer, p_tenant uuid DEFAULT 'aaaaaaaa-0000-0000-0000-000000000001') RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', teste.login210(p_n), 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_cargo, 'tenant_id', p_tenant))::text, true);
$$;
-- Executa como quem chama: quantas linhas mudou, ou "SQLSTATE mensagem".
CREATE OR REPLACE FUNCTION teste.tenta210(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  n integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n::text;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- A transferência, como a tela a chama: a resposta, ou "SQLSTATE mensagem".
CREATE OR REPLACE FUNCTION teste.transferir210(p_origem text, p_itens jsonb, p_destino text, p_nome text DEFAULT NULL,
  p_senha text DEFAULT NULL, p_aparelho text DEFAULT NULL, p_chave uuid DEFAULT NULL) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.transferir_itens_comanda(p_origem, p_itens, p_destino, p_nome, p_senha, p_aparelho, p_chave)::text;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- A lista da comanda numa linha: "Cerveja×2 | Pão×1 (sem glúten) | Pizza×1 cancelada".
CREATE OR REPLACE FUNCTION teste.itens210(p_id text) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg((e ->> 'name') || '×' || (e ->> 'qty') || COALESCE(' (' || (e -> 'obs' ->> 0) || ')', '')
                    || CASE WHEN e ? 'cancelado' THEN ' cancelada' ELSE '' END, ' | ' ORDER BY o)
    FROM public.pending p, jsonb_array_elements(p.items) WITH ORDINALITY AS t(e, o) WHERE p.id = p_id;
$$;
CREATE OR REPLACE FUNCTION teste.total210(p_id text) RETURNS numeric LANGUAGE sql AS $$
  SELECT total FROM public.pending WHERE id = p_id;
$$;
CREATE OR REPLACE FUNCTION teste.uid210(p_id text, p_indice int) RETURNS text LANGUAGE sql AS $$
  SELECT items -> p_indice ->> 'uid' FROM public.pending WHERE id = p_id;
$$;
-- As rodadas da cozinha, com o nome do item: "1 pronto Cerveja=2 | 2 aguardando Suco=1".
CREATE OR REPLACE FUNCTION teste.rodadas210(p_id text) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg((r ->> 'n') || ' ' || (r ->> 'situacao') || COALESCE((
           SELECT string_agg(' ' || COALESCE(i.e ->> 'name', '?' || k.key) || '=' || k.value, '' ORDER BY i.e ->> 'name', k.key)
             FROM jsonb_each_text(r -> 'itens') k
             LEFT JOIN jsonb_array_elements(p.items) AS i(e) ON i.e ->> 'uid' = k.key), ''), ' | ' ORDER BY (r ->> 'n')::int)
    FROM public.pending p, jsonb_array_elements(p.cozinha_rodadas) r WHERE p.id = p_id;
$$;
CREATE OR REPLACE FUNCTION teste.falhas210(p_n integer) RETURNS integer LANGUAGE sql AS $$
  SELECT COALESCE((SELECT falhas FROM public.senha_admin_tentativas WHERE auth_id = teste.login210(p_n)), 0);
$$;
GRANT EXECUTE ON FUNCTION teste.login210(integer), teste.como210(text, integer, uuid), teste.tenta210(text),
  teste.transferir210(text, jsonb, text, text, text, text, uuid), teste.itens210(text), teste.total210(text),
  teste.uid210(text, int), teste.rodadas210(text) TO anon, authenticated;

-- Loja A: Gabi (garçom, 1), Caio (caixa, 2), Gil (gerente, 3), Ana (admin, 4),
-- Guga (outro garçom, 5), Ivo (gerente desligado, 6), Rui (garçom que era caixa, 7:
-- o token dele ainda diz caixa), Davi (caixa desligado, 8). Loja B: Beto (gerente,
-- 9) e Bia (garçom, 10). A senha de cada um é senha-<nome>-210.
-- Comandas da loja A: 5 (a210, mesa 1): 3 cervejas e 1 batata; 6 (b210): 1 cerveja;
-- 7 (c210): 1 suco e 1 pizza já cancelada; 8 (v210), vazia. Loja B: a 5 dela (z210).
CREATE OR REPLACE FUNCTION teste.loja210() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email, encrypted_password)
  SELECT teste.login210(n), nome || '210@loja.test', extensions.crypt('senha-' || nome || '-210', extensions.gen_salt('bf', 4))
    FROM (VALUES (1, 'gabi'), (2, 'caio'), (3, 'gil'), (4, 'ana'), (5, 'guga'), (6, 'ivo'), (7, 'rui'), (8, 'davi'), (9, 'beto'), (10, 'bia')) AS f(n, nome);
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id)
  SELECT 21000 + n, nome, lower(split_part(nome, ' ', 1)) || '210', cargo, ativo,
         CASE loja WHEN 'A' THEN 'aaaaaaaa-0000-0000-0000-000000000001' ELSE 'bbbbbbbb-0000-0000-0000-000000000002' END::uuid, teste.login210(n)
    FROM (VALUES (1, 'Gabi Garçom', 'garcom', true, 'A'), (2, 'Caio do Caixa', 'caixa', true, 'A'), (3, 'Gil Gerente', 'gerente', true, 'A'),
                 (4, 'Ana Admin', 'admin', true, 'A'), (5, 'Guga Garçom', 'garcom', true, 'A'), (6, 'Ivo Desligado', 'gerente', false, 'A'),
                 (7, 'Rui Rebaixado', 'garcom', true, 'A'), (8, 'Davi Desligado', 'caixa', false, 'A'),
                 (9, 'Beto Gerente B', 'gerente', true, 'B'), (10, 'Bia Garçom B', 'garcom', true, 'B')) AS f(n, nome, cargo, ativo, loja);
  INSERT INTO public.pending (id, comanda, mesa, apelido, items, status, total, garcom, created_by, tenant_id) VALUES
    ('a210', '5', '1', 'João', '[{"uid":"u1","id":1,"name":"Cerveja","price":16.1,"qty":3},{"uid":"u2","id":2,"name":"Batata","price":20,"qty":1}]',
     'open', 68.3, 'Gabi Garçom', 'gabi210', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('b210', '6', '2', NULL, '[{"uid":"u3","id":1,"name":"Cerveja","price":16.1,"qty":1}]', 'open', 16.1, 'Guga Garçom', 'guga210', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('c210', '7', NULL, NULL, '[{"uid":"u4","id":3,"name":"Suco","price":8,"qty":1},{"uid":"u5","id":4,"name":"Pizza","price":50,"qty":1,"cancelado":true,"motivoCancelamento":"antes","autorizadoPor":"Gil Gerente"}]',
     'open', 8, 'Gabi Garçom', 'gabi210', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('v210', '8', NULL, NULL, '[]', 'open', 0, 'Gabi Garçom', 'gabi210', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('dlv_210', 'Delivery 210', NULL, NULL, '[{"uid":"d1","id":1,"name":"Marmita","price":25,"qty":2}]', 'open', 50, NULL, 'delivery', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('z210', '5', NULL, NULL, '[{"uid":"z1","id":9,"name":"Cerveja B","price":10,"qty":2}]', 'open', 20, 'Bia Garçom B', 'bia210', 'bbbbbbbb-0000-0000-0000-000000000002');
$$;
-- As linhas que nenhuma tela grava, e que a tela de receber não sabia somar (ajuste 3).
CREATE TABLE teste.nao_somam210 (caso text, linha text);
INSERT INTO teste.nao_somam210 VALUES
  ('uma lista', '[]'), ('um número', '3'), ('um texto', '"x"'), ('um sim ou não', 'true'), ('nula', 'null'),
  ('a quantidade que o navegador não conta', '{"uid":"n1","id":3,"name":"Água","price":0,"qty":1e309}'),
  ('o preço que o navegador não conta', '{"uid":"n1","id":3,"name":"Água","price":1e309,"qty":1}'),
  ('a quantidade acima do teto', '{"uid":"n1","id":3,"name":"Água","price":0,"qty":1000000000}'),
  ('o preço acima do teto', '{"uid":"n1","id":3,"name":"Água","price":1000000000,"qty":1}'),
  ('a quantidade em texto vazio', '{"uid":"n1","id":3,"name":"Água","price":0,"qty":""}'),
  ('a quantidade "5e0", que o navegador lê como cinco', '{"uid":"n1","id":3,"name":"Água","price":0,"qty":"5e0"}'),
  ('a quantidade em texto acima do teto', '{"uid":"n1","id":3,"name":"Água","price":0,"qty":"1000000000"}'),
  ('o preço em texto que não é número', '{"uid":"n1","id":3,"name":"Água","price":"abc","qty":1}'),
  ('o preço negativo, em texto', '{"uid":"n1","id":3,"name":"Água","price":"-50","qty":1}'),
  ('a quantidade que é uma lista', '{"uid":"n1","id":3,"name":"Água","price":0,"qty":[]}'),
  ('o preço que é um sim ou não', '{"uid":"n1","id":3,"name":"Água","price":true,"qty":1}');
GRANT SELECT ON teste.nao_somam210 TO authenticated;
-- A linha que a tela soma, escrita de novo aqui, sem usar as funções da migration.
CREATE OR REPLACE FUNCTION teste.soma210(p_linha jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT COALESCE(jsonb_typeof(p_linha) = 'object'
    AND CASE jsonb_typeof(p_linha -> 'price') WHEN 'number' THEN abs((p_linha ->> 'price')::numeric) <= 999999999 WHEN 'null' THEN true ELSE false END
    AND CASE COALESCE(jsonb_typeof(p_linha -> 'qty'), 'null') WHEN 'number' THEN abs((p_linha ->> 'qty')::numeric) <= 999999999 WHEN 'null' THEN true ELSE false END, false);
$$;
CREATE OR REPLACE FUNCTION teste.valor210(p_linha jsonb) RETURNS numeric LANGUAGE sql IMMUTABLE AS $$
  SELECT COALESCE((p_linha ->> 'price')::numeric, 0) * COALESCE((p_linha ->> 'qty')::numeric, 1);
$$;
-- Listas sorteadas por cima da comanda 5 (68,30), como garçom: até quatro linhas novas, na frente ou no fim.
CREATE OR REPLACE FUNCTION teste.sorteio_linhas210(p_n integer) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  -- Os sete primeiros são os que as telas gravam.
  valores text[] := ARRAY['1', '0', '2.5', '16.1', 'null', '3', '20', '1e309', '999999999', '1000000000', '-1', '"0.0"', '"1.0"', '"16.1"', '""', '"abc"', '"5e0"', 'true', '[]', '{}'];
  v_um text;
  v_outro text;
  v_novas jsonb;
  v_depois jsonb;
  v_frente boolean;
  v_certa boolean;
  ruins integer := 0;
  aceitas integer := 0;
  recusadas integer := 0;
BEGIN
  FOR i IN 1..p_n LOOP
    v_novas := '[]';
    FOR j IN 1..(1 + floor(random() * 4)::int) LOOP
      v_um := valores[1 + floor(random() * CASE WHEN random() < 0.8 THEN 7 ELSE 20 END)::int];
      v_outro := valores[1 + floor(random() * CASE WHEN random() < 0.8 THEN 7 ELSE 20 END)::int];
      v_novas := v_novas || jsonb_build_array(CASE WHEN random() < 0.05 THEN (ARRAY['null', '3', '[]', '"x"'])[1 + floor(random() * 4)::int]::jsonb
        ELSE jsonb_build_object('uid', 'n' || j, 'id', 3, 'name', 'Água')
          || CASE WHEN random() < 0.05 THEN '{}'::jsonb ELSE jsonb_build_object('price', v_um::jsonb) END
          || CASE WHEN random() < 0.05 THEN '{}'::jsonb ELSE jsonb_build_object('qty', v_outro::jsonb) END END);
    END LOOP;
    v_frente := random() < 0.5;
    -- A que só não tem o preço está certa, e vale zero; e a que tem o número escrito como texto também.
    SELECT bool_and(CASE WHEN teste.soma210(c.linha) THEN teste.valor210(c.linha) >= 0 ELSE false END) INTO v_certa
      FROM jsonb_array_elements(v_novas) e CROSS JOIN LATERAL (SELECT CASE WHEN jsonb_typeof(e) = 'object' THEN '{"price":0}'::jsonb || e || COALESCE((
        SELECT jsonb_object_agg(k, (v #>> '{}')::numeric) FROM jsonb_each(e) AS x(k, v) WHERE v IN ('"0.0"', '"1.0"', '"16.1"')), '{}') ELSE e END AS linha) c;
    PERFORM teste.como210('garcom', 1);
    BEGIN
      SET LOCAL ROLE authenticated;
      UPDATE public.pending SET items = CASE WHEN v_frente THEN v_novas || items ELSE items || v_novas END WHERE id = 'a210' RETURNING items INTO v_depois;
      RESET ROLE;
      aceitas := aceitas + 1;
      -- A conta como a tela a faz, que não pode ficar abaixo da de antes.
      IF (SELECT bool_and(teste.soma210(e)) FROM jsonb_array_elements(v_depois) e) IS NOT TRUE THEN
        ruins := ruins + 1;
      ELSIF (SELECT sum(teste.valor210(e)) FROM jsonb_array_elements(v_depois) e) < 68.3 THEN
        ruins := ruins + 1;
      END IF;
      UPDATE public.pending SET items = '[{"uid":"u1","id":1,"name":"Cerveja","price":16.1,"qty":3},{"uid":"u2","id":2,"name":"Batata","price":20,"qty":1}]' WHERE id = 'a210';
    EXCEPTION WHEN SQLSTATE 'GMC09' THEN
      recusadas := recusadas + 1;
      -- A lista sem nada de errado, recusada, seria um lançamento perdido.
      IF v_certa THEN ruins := ruins + 1; END IF;
    END;
  END LOOP;
  RETURN format('ruins=%s aceitas=%s recusadas=%s', ruins, aceitas, recusadas);
END $$;
-- Nada mudou nas comandas do começo.
CREATE OR REPLACE FUNCTION teste.intactas210() RETURNS boolean LANGUAGE sql AS $$
  SELECT teste.itens210('a210') = 'Cerveja×3 | Batata×1' AND teste.total210('a210') = 68.3 AND teste.itens210('b210') = 'Cerveja×1'
     AND teste.itens210('c210') = 'Suco×1 | Pizza×1 cancelada' AND teste.itens210('dlv_210') = 'Marmita×2' AND teste.itens210('z210') = 'Cerveja B×2'
     AND (SELECT count(*) = 6 AND bool_and(status = 'open') FROM public.pending WHERE id LIKE '%210')
     AND NOT EXISTS (SELECT 1 FROM public.operator_logs WHERE action_type = 'itens:transferir' AND payload::text LIKE '%210%');
$$;
GRANT EXECUTE ON FUNCTION teste.intactas210() TO anon, authenticated;

-- ── 1. O defeito, sem o gatilho ────────────────────────────────────
BEGIN;
SELECT teste.loja210();
DROP TRIGGER pending_garcom_nao_tira_item ON public.pending;
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta210($$UPDATE public.pending SET items = jsonb_set(items, '{0,qty}', '1'), total = 36.1 WHERE id = 'a210'$$) = '1'
  AND teste.tenta210($$UPDATE public.pending SET items = items - 1 WHERE id = 'a210'$$) = '1'
  AND teste.tenta210($$DELETE FROM public.pending WHERE id = 'a210'$$) = '1',
  '210.1 sem a trava, o garçom baixa a quantidade, tira a linha e apaga a comanda, sem senha (o defeito)');
RESET ROLE;
ROLLBACK;

-- ── 2. A trava, direto na tabela ───────────────────────────────────
BEGIN;
SELECT teste.loja210();
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta210($$UPDATE public.pending SET items = jsonb_set(items, '{0,qty}', '2') WHERE id = 'a210'$$) = :NAO_TIRA,
  '210.2 o garçom não baixa a quantidade de um item lançado');
SELECT teste.conferir(teste.tenta210($$UPDATE public.pending SET items = jsonb_set(items, '{0,price}', '1') WHERE id = 'a210'$$) = :NAO_TIRA,
  '210.2 nem o preço');
SELECT teste.conferir(teste.tenta210($$UPDATE public.pending SET items = jsonb_set(items, '{0,qty}', '"nada"') WHERE id = 'a210'$$) = :NAO_TIRA
  AND teste.tenta210($$UPDATE public.pending SET items = items #- '{0,price}' WHERE id = 'a210'$$) = :NAO_TIRA
  AND teste.tenta210($$UPDATE public.pending SET items = items #- '{0,qty}' WHERE id = 'a210'$$) = :NAO_TIRA,
  '210.2 nem com um número que não é número, nem tirando o campo');
-- O texto vazio vale 1 aqui e zero na tela; o "5e0", zero aqui e cinco na tela.
SELECT teste.conferir(teste.tenta210($$UPDATE public.pending SET items = jsonb_set(items, '{1,qty}', '""') WHERE id = 'a210'$$) = :NAO_TIRA
  AND teste.tenta210($$UPDATE public.pending SET items = items || '[{"uid":"n1","id":1,"name":"Cerveja","price":16.1,"qty":"5e0"}]' WHERE id = 'a210'$$) = :NAO_TIRA
  AND teste.tenta210($$INSERT INTO public.pending (id, comanda, items) VALUES ('n210', '90', '[{"uid":"n1","id":1,"name":"Cerveja","price":" 16.1","qty":5}]')$$) = :NAO_TIRA,
  '210.2 nem usa um número que a tela e o banco leem diferente, para baixar depois');
SELECT teste.conferir(teste.tenta210($$UPDATE public.pending SET items = items - 1 WHERE id = 'a210'$$) = :NAO_TIRA
  AND teste.tenta210($$UPDATE public.pending SET items = '[]', total = 0 WHERE id = 'a210'$$) = :NAO_TIRA
  AND teste.tenta210($$UPDATE public.pending SET items = '{}' WHERE id = 'a210'$$) = :NAO_TIRA,
  '210.2 não tira a linha, nem a lista toda');
SELECT teste.conferir(teste.tenta210($$UPDATE public.pending SET items = jsonb_set(items, '{0,uid}', '"outro"') WHERE id = 'a210'$$) = :NAO_TIRA
  AND teste.tenta210($$UPDATE public.pending SET items = items #- '{0,uid}' WHERE id = 'a210'$$) = :NAO_TIRA,
  '210.2 nem troca a linha por outra igual, que não é a mesma');
SELECT teste.conferir(teste.tenta210($$UPDATE public.pending SET items = jsonb_set(items, '{0,price}', '1') || '[{"uid":"n1","id":1,"name":"Cerveja","price":45.3,"qty":1}]' WHERE id = 'a210'$$) = :NAO_TIRA,
  '210.2 nem baixa o preço compensando em outra linha');
SELECT teste.conferir(teste.tenta210($$UPDATE public.pending SET items = items || '[{"uid":"n1","id":1,"name":"Desconto","price":-50,"qty":1}]' WHERE id = 'a210'$$) = :NAO_TIRA
  AND teste.tenta210($$UPDATE public.pending SET items = items || '[{"uid":"n1","id":1,"name":"Desconto","price":50,"qty":-1}]' WHERE id = 'a210'$$) = :NAO_TIRA
  AND teste.tenta210($$INSERT INTO public.pending (id, comanda, items) VALUES ('n210', '90', '[{"uid":"n1","id":1,"name":"Desconto","price":-50,"qty":1}]')$$) = :NAO_TIRA,
  '210.2 nem põe uma linha de valor negativo, que baixa a conta do mesmo jeito');
SELECT teste.conferir(teste.tenta210($$INSERT INTO public.pending (id, comanda, items) VALUES ('a210', '5', '[]') ON CONFLICT (id) DO UPDATE SET items = EXCLUDED.items$$) = :NAO_TIRA,
  '210.2 nem pelo gravar ou trocar da API');
-- A linha nova que o banco lê como zero e a tela de receber não sabia somar (ajuste 3): com ela, a
-- comanda inteira de R$ 68,30 era cobrada por R$ 0,00, sem senha.
SELECT teste.conferir(teste.tenta210(format('UPDATE public.pending SET items = items || %L WHERE id = %L', jsonb_build_array(linha::jsonb), 'a210')) = :NAO_TIRA
    AND teste.tenta210(format('INSERT INTO public.pending (id, comanda, items) VALUES (%L, %L, %L)', 'n210', '90', jsonb_build_array(linha::jsonb))) = :NAO_TIRA,
  '210.2 nem põe uma linha nova que a tela não soma: ' || caso)
  FROM teste.nao_somam210;
-- A que vem sem o preço, ou com o número em texto, entra com o número que o banco lê, escrito na linha: a tela antiga
-- também a soma, e nenhum lançamento se perde.
SAVEPOINT sem_preco;
SELECT teste.conferir(teste.tenta210($$UPDATE public.pending SET items = '[{"uid":"n1","id":3,"name":"Água","qty":1}]'::jsonb || items || '[{"id":4,"name":"Gelo"}]' WHERE id = 'a210'$$) = '1'
  AND teste.tenta210($$INSERT INTO public.pending (id, comanda, items) VALUES ('n210', '90', '[{"uid":"n1","id":3,"name":"Água","qty":1}]')$$) = '1',
  '210.2 a linha nova sem o preço não é recusada, nem a comanda que nasce com uma');
SELECT teste.conferir((SELECT items -> 0 -> 'price' = '0' AND items -> 3 -> 'price' = '0' AND items -> 1 ->> 'price' = '16.1' AND jsonb_array_length(items) = 4 FROM public.pending WHERE id = 'a210')
  AND (SELECT items -> 0 -> 'price' = '0' FROM public.pending WHERE id = 'n210'), '210.2 ela entra com o preço zero escrito, e as outras ficam como estavam');
ROLLBACK TO sem_preco;
SELECT teste.conferir(teste.tenta210($$UPDATE public.pending SET items = '[{"uid":"n1","id":1,"name":"Cerveja","price":16.1,"qty":"0.0"}]'::jsonb || items
    || '[{"uid":"n2","id":3,"name":"Água","price":"5.50","qty":"1.0"},{"uid":"n3","id":3,"name":"Água","price":"5.50","qty":"1.0"}]' WHERE id = 'a210'$$) = '1',
  '210.2 a linha nova com o número em texto também não é recusada');
SELECT teste.conferir((SELECT string_agg((e -> 'price')::text || 'x' || (e -> 'qty')::text, ' | ' ORDER BY o) = '16.1x0 | 16.1x3 | 20x1 | 5.5x1 | 5.5x1'
    FROM public.pending, jsonb_array_elements(items) WITH ORDINALITY AS t(e, o) WHERE id = 'a210'),
  '210.2 ela entra com o número: "0.0" na frente de 3 não vira mais 0.03, nem duas de "1.0" viram "1.01.0"');
ROLLBACK TO sem_preco;
SELECT teste.conferir(teste.tenta210($$UPDATE public.pending SET items = jsonb_set(items, '{1,price}', '"20 reais"') WHERE id = 'a210'$$) = :NAO_TIRA
  AND teste.tenta210($$UPDATE public.pending SET items = jsonb_set(items, '{1,qty}', '1e309') WHERE id = 'a210'$$) = :NAO_TIRA,
  '210.2 e nem deixa sem somar uma linha que já estava lá');
SELECT teste.conferir(teste.tenta210($$UPDATE public.pending SET status = 'closed' WHERE id = 'a210'$$) = :NAO_FECHA,
  '210.2 nem marca a comanda como fechada, que some do salão como a apagada');
SELECT teste.conferir(teste.tenta210($$DELETE FROM public.pending WHERE id = 'a210'$$) = :NAO_APAGA
  AND teste.tenta210($$DELETE FROM public.pending$$) = :NAO_APAGA,
  '210.2 nem apaga a comanda com item ativo');
SELECT teste.conferir(teste.tenta210($$UPDATE public.pending SET items = jsonb_set(items, '{0,cancelado}', 'true') WHERE id = 'a210'$$) LIKE '42501 O cancelamento de item só é feito%',
  '210.2 marcar como cancelado continua com a recusa de sempre');
RESET ROLE;
SELECT teste.conferir(teste.intactas210(), '210.2 nenhuma tentativa mudou comanda nenhuma');
-- O que as telas gravam passa: o preço zero e o nulo, a quantidade que falta, e o que é vendido por peso.
SAVEPOINT certas;
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta210($$UPDATE public.pending SET items = items || '[{"uid":"n1","id":3,"name":"Água","price":0,"qty":1},{"uid":"n2","id":3,"name":"Água","price":null,"qty":1},
    {"uid":"n3","id":3,"name":"Água","price":5},{"uid":"n4","id":9,"name":"Queijo","price":89.9,"qty":0.350},{"uid":"n5","id":9,"name":"Mesa posta","price":999999999,"qty":1}]' WHERE id = 'a210'$$) = '1',
  '210.2 a linha com preço zero, nulo, sem quantidade ou por peso entra');
RESET ROLE;
-- A comanda antiga, que já tinha linhas assim, continua recebendo lançamento: a conferência é da linha nova, pelo uid.
UPDATE public.pending SET items = '[null, {"uid":"v1","id":3,"name":"Água","qty":1}, {"id":4,"name":"Gelo","qty":2}, {"uid":"v3","id":5,"name":"Café","price":"4.50","qty":"2"}, 3]', total = 9 WHERE id = 'v210';
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SAVEPOINT antiga;
SELECT teste.conferir((public.gravar_itens_comanda('v210', '[null, {"uid":"v1","id":3,"name":"Água","qty":3}, {"uid":"v2","id":4,"name":"Gelo","qty":2}, {"uid":"v3","id":5,"name":"Café","price":"4.50","qty":"2"}, 3, {"uid":"g1","id":3,"name":"Suco","price":8,"qty":1}]',
    ARRAY['v1','v3'], 17) ->> 'total')::numeric = 17, '210.2 a comanda antiga com linhas assim ganha uid, soma na que não tem preço e recebe o suco');
SELECT teste.conferir((SELECT items -> 1 -> 'price' = '0' AND items -> 3 -> 'price' = '4.5' AND items -> 3 -> 'qty' = '2' AND items -> 0 = 'null' FROM public.pending WHERE id = 'v210'), '210.2 e o que dá para ler nela fica escrito como número');
ROLLBACK TO antiga;
SELECT teste.conferir(teste.tenta210($$UPDATE public.pending SET items = jsonb_set(items, '{1,obs}', '["com gás"]') WHERE id = 'v210'$$) = '1', '210.2 e a observação dela muda');
SELECT teste.conferir(teste.tenta210($$UPDATE public.pending SET items = jsonb_set(items, '{3,price}', '"9e9"') WHERE id = 'v210'$$) = :NAO_TIRA
  AND teste.tenta210($$UPDATE public.pending SET items = items || '[{"uid":"v9","id":3,"name":"Água","price":0,"qty":"muitas"}]' WHERE id = 'v210'$$) = :NAO_TIRA
  AND teste.tenta210($$UPDATE public.pending SET items = items || '[[]]' WHERE id = 'v210'$$) = :NAO_TIRA, '210.2 mas não ganha outra que não soma, nem perde o número que tinha');
RESET ROLE;
ROLLBACK TO certas;
-- Sorteio: listas com linhas de todo jeito. Toda linha nova que a trava deixa passar a tela soma, e a conta não desce;
-- e a que não tem nada de errado não é recusada.
SELECT setseed(0.342);
SELECT teste.conferir(r LIKE 'ruins=0 %' AND r NOT LIKE '% aceitas=0 %' AND r NOT LIKE '% recusadas=0', '210.2 sorteio de 400 listas: ' || r) FROM (SELECT teste.sorteio_linhas210(400) AS r) x;
-- Um token sem cargo do caixa também só lança: a dúvida fecha.
SELECT teste.como210('qualquer', 1); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta210($$DELETE FROM public.pending WHERE id = 'a210'$$) = :NAO_APAGA, '210.2 o cargo que o banco não conhece também não apaga');
RESET ROLE;
-- Caixa, gerente e administrador continuam como antes (a TD040 deles fica para depois).
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta210($$UPDATE public.pending SET items = jsonb_set(items, '{0,qty}', '1') WHERE id = 'a210'$$) = '1'
  AND teste.tenta210($$UPDATE public.pending SET items = items - 1 WHERE id = 'a210'$$) = '1'
  AND public.gravar_itens_comanda('a210', '[]', ARRAY['u1'], 0) ->> 'total' = '0'
  AND teste.tenta210($$DELETE FROM public.pending WHERE id = 'a210'$$) = '1'
  AND teste.tenta210($$DELETE FROM public.pending WHERE id = 'b210'$$) = '1',
  '210.2 o caixa baixa, tira e apaga como antes: é assim que a Frente de Caixa transfere e fecha');
RESET ROLE;
SELECT teste.como210('gerente', 3); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta210($$UPDATE public.pending SET items = '[]' WHERE id = 'c210'$$) LIKE '42501 O cancelamento%'
  AND teste.tenta210($$UPDATE public.pending SET items = items - 0 WHERE id = 'c210'$$) = '1', '210.2 e o gerente também');
RESET ROLE;
ROLLBACK;

-- ── 3. A trava pela gravar_itens_comanda ───────────────────────────
BEGIN;
SELECT teste.loja210();
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta210($$SELECT public.gravar_itens_comanda('a210', '[{"uid":"u1","id":1,"name":"Cerveja","price":16.1,"qty":3}]', ARRAY['u1','u2'], 48.3)$$) = :NAO_TIRA,
  '210.3 a linha que o garçom conhecia e não mandou é recusada, e não some');
SELECT teste.conferir((public.gravar_itens_comanda('a210', '[{"uid":"u1","id":1,"name":"Cerveja","price":1,"qty":1},{"uid":"u2","id":2,"name":"Batata","price":20,"qty":1}]', ARRAY['u1','u2'], 21) ->> 'total')::numeric = 68.3,
  '210.3 a quantidade e o preço menores não valem: fica o que estava, e a conta também');
SELECT teste.conferir((public.gravar_itens_comanda('a210', '[]', NULL, 0) ->> 'total')::numeric = 68.3, '210.3 sem dizer o que conhecia, a lista vazia não tira nada');
SELECT teste.conferir(teste.tenta210(format('SELECT public.gravar_itens_comanda(%L, %L, %L, 68.3)', 'a210',
    '[{"uid":"u1","id":1,"name":"Cerveja","price":16.1,"qty":3},{"uid":"u2","id":2,"name":"Batata","price":20,"qty":1}]'::jsonb || jsonb_build_array(linha::jsonb), '{u1,u2}')) = :NAO_TIRA,
  '210.3 a linha que a tela não soma também não entra por aqui: ' || caso)
  FROM teste.nao_somam210;
SAVEPOINT sem_preco;
SELECT teste.conferir((public.gravar_itens_comanda('a210', (SELECT items || '[{"uid":"n1","id":3,"name":"Água","qty":1},{"uid":"n2","id":3,"name":"Água","price":"2.50","qty":"2.0"}]' FROM public.pending WHERE id = 'a210'), ARRAY['u1','u2'], 73.3) ->> 'total')::numeric = 73.3,
  '210.3 a linha nova sem o preço, ou com o número em texto, não é recusada, e a conta é a que o banco lê');
SELECT teste.conferir((SELECT items -> 2 -> 'price' = '0' AND items -> 3 -> 'price' = '2.5' AND items -> 3 -> 'qty' = '2' FROM public.pending WHERE id = 'a210'), '210.3 e entra com o número escrito');
ROLLBACK TO sem_preco;
RESET ROLE;
SELECT teste.conferir(teste.intactas210(), '210.3 a comanda continua como estava');
ROLLBACK;

-- ── 4. Todo caminho legítimo do garçom ─────────────────────────────
BEGIN;
SELECT teste.loja210();
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta210($$INSERT INTO public.pending (id, comanda, mesa, items, status, total, garcom, created_by) VALUES ('n210', '9', '4', '[]', 'open', 0, 'Gabi Garçom', 'gabi210')$$) = '1',
  '210.4 abre a comanda');
SELECT teste.conferir((public.gravar_itens_comanda('n210', '[{"uid":"n1","id":1,"name":"Cerveja","price":16.1,"qty":2,"launched_at":"2026-12-30T20:00:00.000Z"},
    {"uid":"n2","id":5,"name":"Pão","price":9,"qty":1,"obs":["sem glúten"],"pedidoDaMesa":"ped210"}]', '{}', 41.2) ->> 'houve_mescla') = 'false'
  AND teste.itens210('n210') = 'Cerveja×2 | Pão×1 (sem glúten)' AND teste.total210('n210') = 41.2, '210.4 lança, com a observação e com o item do pedido da mesa');
SELECT teste.conferir((public.gravar_itens_comanda('n210', (SELECT items || '[{"uid":"n3","id":1,"name":"Cerveja","price":16.1,"qty":1}]' FROM public.pending WHERE id = 'n210'), ARRAY['n1','n2'], 57.3) ->> 'total')::numeric = 57.3,
  '210.4 lança de novo na mesma comanda');
SELECT teste.conferir((public.gravar_itens_comanda('n210', (SELECT jsonb_set(items, '{0,qty}', '4') FROM public.pending WHERE id = 'n210'), ARRAY['n1','n2','n3'], 89.5) ->> 'total')::numeric = 89.5
  AND teste.itens210('n210') = 'Cerveja×4 | Pão×1 (sem glúten) | Cerveja×1', '210.4 soma na linha que já está lá');
SELECT teste.conferir(teste.tenta210($$UPDATE public.pending SET items = jsonb_set(items, '{0,obs}', '["bem gelada"]'), updated_at = now() WHERE id = 'n210'$$) = '1',
  '210.4 escreve a observação numa linha');
SELECT teste.conferir(teste.tenta210($$UPDATE public.pending SET mesa = '9', apelido = 'Maria', updated_at = now() WHERE id = 'n210'$$) = '1'
  AND teste.tenta210($$UPDATE public.pending SET cliente_nome = 'Maria', note = 'aniversário' WHERE id = 'n210'$$) = '1', '210.4 muda a mesa, o apelido, o cliente e a nota');
-- A trava de edição (Leva 14), que o app renova a cada 30 segundos.
SELECT teste.conferir(teste.tenta210($$UPDATE public.pending SET editando_por = 'gabi210.ap-1', editando_nome = 'Gabi Garçom', editando_desde = now() WHERE id = 'n210'$$) = '1'
  AND teste.tenta210($$UPDATE public.pending SET editando_por = NULL, editando_nome = NULL, editando_desde = NULL WHERE id = 'n210'$$) = '1', '210.4 segura e solta a comanda');
-- A cozinha, com a permissão dele: pela rodada e pela aba com a versão antiga.
SELECT teste.conferir((public.cozinha_mover_rodada('n210', 1, 'aguardando', 'em_preparo') ->> 'moveu')::boolean
  AND teste.tenta210($$UPDATE public.pending SET status_cozinha = 'em_preparo', em_preparo_em = now() WHERE id = 'a210'$$) = '1', '210.4 marca o preparo na cozinha');
-- A fila sem internet: a comanda nova que já tinha chegado, a mudança de mesa e os itens.
SELECT teste.conferir(teste.tenta210($$INSERT INTO public.pending (id, comanda, items, status, total) VALUES ('n210', '9', '[]', 'open', 0) ON CONFLICT (id) DO NOTHING$$) = '0'
  AND teste.itens210('n210') LIKE 'Cerveja×4%', '210.4 o reenvio da comanda que já chegou não a apaga nem é recusado');
SELECT teste.conferir(teste.tenta210($$UPDATE public.pending SET mesa = '10', updated_at = '2026-12-30T20:00:00Z' WHERE id = 'n210'$$) = '1', '210.4 a mudança guardada sem internet sobe');
-- A Ponte: o computador do caixa, com quem estiver logado nele, junta o pedido na comanda.
SELECT teste.conferir((public.gravar_itens_comanda('n210', (SELECT items || '[{"uid":"p1","id":2,"name":"Batata","price":20,"qty":1}]' FROM public.pending WHERE id = 'n210'),
    (SELECT array_agg(e ->> 'uid') FROM public.pending p, jsonb_array_elements(p.items) e WHERE p.id = 'n210'), 109.5) ->> 'total')::numeric = 109.5, '210.4 o pedido que veio pela Ponte entra');
-- Cancelar item continua com a senha, e é o caminho para tirar.
SELECT teste.conferir(public.cancelar_itens_comanda('n210', '[{"uid":"n2","qty":1}]', 'desistiu', 'senha-gil-210') ->> 'cancelado' = 'true'
  AND teste.itens210('n210') LIKE '%Pão×1 (sem glúten) cancelada%', '210.4 cancela o item com a senha do gerente');
SELECT teste.conferir((public.gravar_itens_comanda('n210', (SELECT items || '[{"uid":"n4","id":3,"name":"Suco","price":8,"qty":1}]' FROM public.pending WHERE id = 'n210'),
    (SELECT array_agg(e ->> 'uid') FROM public.pending p, jsonb_array_elements(p.items) e WHERE p.id = 'n210'), 108.5) ->> 'total')::numeric = 108.5, '210.4 e lança depois do cancelamento');
SELECT teste.conferir(teste.tenta210($$DELETE FROM public.pending WHERE id = 'v210'$$) = '1', '210.4 a comanda vazia ele ainda apaga');
RESET ROLE;
ROLLBACK;

-- ── 5. A lista velha da fila ───────────────────────────────────────
-- O garçom lançou sem internet com a comanda 6 como estava (1 cerveja). Enquanto
-- isso, o caixa somou duas na mesma linha, pela transferência da Frente de Caixa.
BEGIN;
SELECT teste.loja210();
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
SELECT public.gravar_itens_comanda('b210', '[{"uid":"u3","id":1,"name":"Cerveja","price":16.1,"qty":3},{"uid":"c1","id":3,"name":"Suco","price":8,"qty":1}]', ARRAY['u3'], 56.3);
RESET ROLE;
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT teste.conferir((public.gravar_itens_comanda('b210', '[{"uid":"u3","id":1,"name":"Cerveja","price":16.1,"qty":1},{"uid":"g1","id":2,"name":"Batata","price":20,"qty":1}]', ARRAY['u3'], 36.1) ->> 'houve_mescla')::boolean,
  '210.5 a lista velha do garçom não é recusada');
RESET ROLE;
SELECT teste.conferir(teste.itens210('b210') = 'Cerveja×3 | Batata×1 | Suco×1' AND teste.total210('b210') = 76.3,
  '210.5 o lançamento dele entra, as cervejas que o caixa somou ficam, e o suco também');
-- O preço também: o caixa tem o de agora.
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT public.gravar_itens_comanda('b210', '[{"uid":"u3","id":1,"name":"Cerveja","price":15,"qty":3},{"uid":"g2","id":3,"name":"Suco","price":8,"qty":1}]', ARRAY['u3'], 53);
RESET ROLE;
SELECT teste.conferir(teste.itens210('b210') = 'Cerveja×3 | Suco×1 | Batata×1 | Suco×1' AND teste.total210('b210') = 84.3, '210.5 com o preço de antes também não');
ROLLBACK;

-- ── 6. Quem transfere, e a senha ───────────────────────────────────
BEGIN;
SELECT teste.loja210();
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.transferir210('a210', '[{"uid":"u1","qty":1}]', 'b210')::jsonb
    = '{"transferido": false, "recusa": "senha_necessaria", "mensagem": "Para transferir, digite a senha do administrador ou do gerente."}'
  AND teste.transferir210('a210', '[{"uid":"u1","qty":1}]', 'b210', p_senha => '   ')::jsonb ->> 'recusa' = 'senha_necessaria',
  '210.6 o garçom sem senha é recusado');
SELECT teste.conferir(teste.transferir210('a210', '[{"uid":"u1","qty":1}]', 'b210', p_senha => 'errada')::jsonb
    = '{"transferido": false, "recusa": "senha_incorreta", "mensagem": "Senha incorreta. Apenas admin ou gerente pode transferir itens."}',
  '210.6 a senha errada devolve a recusa com a frase da janela, e não um erro');
SELECT teste.conferir(teste.transferir210('a210', '[{"uid":"u1","qty":1}]', 'b210', p_senha => 'senha-guga-210')::jsonb ->> 'recusa' = 'senha_incorreta'
  AND teste.transferir210('a210', '[{"uid":"u1","qty":1}]', 'b210', p_senha => 'senha-gabi-210')::jsonb ->> 'recusa' = 'senha_incorreta', '210.6 a de outro garçom, e a dele, não autorizam');
SELECT teste.conferir(teste.transferir210('a210', '[{"uid":"u1","qty":1}]', 'b210', p_senha => 'senha-beto-210')::jsonb ->> 'recusa' = 'senha_incorreta', '210.6 a do gerente de outro estabelecimento não autoriza');
RESET ROLE;
SELECT teste.conferir(teste.falhas210(1) = 4, '210.6 a senha em branco não gasta tentativa, e as quatro erradas ficam contadas');
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.transferir210('a210', '[{"uid":"u1","qty":1}]', 'b210', p_senha => 'senha-ivo-210')::jsonb ->> 'recusa' = 'senha_incorreta', '210.6 a do gerente desligado não autoriza');
SELECT teste.conferir(teste.transferir210('a210', '[{"uid":"u1","qty":1}]', 'b210', p_senha => 'senha-gil-210') = 'P0001 Muitas tentativas de senha. Aguarde um minuto e tente novamente.',
  '210.6 na sexta, nem a senha certa: o limite de tentativas vale por aqui');
SELECT teste.conferir(teste.tenta210($$SELECT public.cancelar_itens_comanda('a210', '[{"uid":"u1","qty":1}]', 'x', 'senha-gil-210')$$) LIKE 'P0001 Muitas tentativas%',
  '210.6 e é o mesmo do cancelamento de item: testar senha por aqui não abre outro caminho');
RESET ROLE;
SELECT teste.conferir(teste.intactas210(), '210.6 nenhuma recusa mudou comanda nenhuma');
UPDATE public.senha_admin_tentativas SET janela_inicio = now() - interval '2 minutes' WHERE auth_id = teste.login210(1);
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT r ->> 'transferido' = 'true' AND r ->> 'autorizado_por' = 'Gil Gerente'
                         FROM (SELECT teste.transferir210('a210', '[{"uid":"u1","qty":1}]', 'b210', p_senha => 'senha-gil-210')::jsonb AS r) x), '210.6 com a do gerente, transfere, e a resposta diz quem autorizou');
SELECT teste.conferir(teste.transferir210('a210', '[{"uid":"u1","qty":1}]', 'b210', p_senha => 'senha-ana-210')::jsonb ->> 'autorizado_por' = 'Ana Admin', '210.6 com a do administrador também');
RESET ROLE;
SELECT teste.conferir(teste.itens210('a210') = 'Cerveja×1 | Batata×1' AND teste.itens210('b210') = 'Cerveja×3', '210.6 as duas transferências aconteceram');
ROLLBACK;

BEGIN;
SELECT teste.loja210();
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT r ->> 'transferido' = 'true' AND r -> 'autorizado_por' = 'null' FROM (SELECT teste.transferir210('a210', '[{"uid":"u1","qty":1}]', 'b210')::jsonb AS r) x),
  '210.6 o caixa transfere sem senha');
SELECT teste.conferir(teste.transferir210('a210', '[{"uid":"u1","qty":1}]', 'b210', p_senha => 'errada')::jsonb ->> 'transferido' = 'true',
  '210.6 a senha que ele mandar não é olhada: a resposta não diz se ela está certa');
RESET ROLE;
SELECT teste.conferir(teste.falhas210(2) = 0, '210.6 nem conta como tentativa');
SELECT teste.como210('gerente', 3); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.transferir210('b210', '[{"uid":"u3","qty":1}]', 'a210')::jsonb ->> 'transferido' = 'true', '210.6 o gerente também');
RESET ROLE;
SELECT teste.como210('admin', 4); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.transferir210('a210', '[{"uid":"u2","qty":1}]', 'b210')::jsonb ->> 'transferido' = 'true', '210.6 e o administrador');
RESET ROLE;
-- O token vale por até uma hora depois de o cadastro mudar.
SELECT teste.como210('caixa', 7); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.transferir210('b210', '[{"uid":"u3","qty":1}]', 'a210')::jsonb ->> 'recusa' = 'senha_necessaria', '210.6 o caixa que virou garçom, com o token de antes, precisa da senha');
RESET ROLE;
SELECT teste.como210('caixa', 8); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.transferir210('b210', '[{"uid":"u3","qty":1}]', 'a210', p_senha => 'senha-gil-210') = '42501 Seu usuário não pode transferir itens.', '210.6 o caixa desligado não transfere, nem com a senha');
RESET ROLE;
SELECT teste.como210('plataforma', 4); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.transferir210('b210', '[{"uid":"u3","qty":1}]', 'a210') = '42501 Seu usuário não pode transferir itens.', '210.6 nem quem tem no token um cargo que não é do estabelecimento');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(teste.transferir210('b210', '[{"uid":"u3","qty":1}]', 'a210', p_senha => 'senha-gil-210') LIKE '42501 permission denied%', '210.6 o visitante sem login não chama a função');
RESET ROLE;
ROLLBACK;

-- ── 7. O que acontece ──────────────────────────────────────────────
BEGIN;
SELECT teste.loja210();
UPDATE public.pending SET items = '[{"uid":"u1","id":1,"name":"Cerveja","price":16.1,"qty":3,"launched_at":"2026-12-30T20:00:00.000Z"},
  {"uid":"u2","id":5,"name":"Pão","price":9.1,"qty":2,"obs":["sem glúten"],"launched_at":"2026-12-30T20:05:00.000Z"}]', total = 66.5 WHERE id = 'a210';
UPDATE public.pending SET items = '[{"uid":"u3","id":1,"name":"Cerveja","price":16.1,"qty":1},{"uid":"u6","id":5,"name":"Pão","price":9.1,"qty":1}]', total = 25.2 WHERE id = 'b210';
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r7 AS SELECT teste.transferir210('a210', '[{"uid":"u2","qty":1},{"uid":"u1","qty":2}]', 'b210', p_senha => 'senha-gil-210', p_chave => 'c2107000-0000-0000-0000-000000000001')::jsonb AS r;
RESET ROLE;
SELECT teste.conferir(teste.itens210('a210') = 'Cerveja×1 | Pão×1 (sem glúten)' AND teste.total210('a210') = 25.2, '210.7 a origem fica com o resto, e com a conta refeita');
SELECT teste.conferir(teste.itens210('b210') = 'Cerveja×3 | Pão×1 | Pão×1 (sem glúten)' AND teste.total210('b210') = 66.5,
  '210.7 no destino a cerveja soma na linha dela, e o pão sem glúten fica separado, com a observação (TD118)');
SELECT teste.conferir(teste.uid210('b210', 2) NOT IN ('u2', '') AND teste.uid210('b210', 0) = 'u3', '210.7 a linha que chega ganha uid próprio, e a que já estava fica com o dela');
SELECT teste.conferir((SELECT r -> 'origem' ->> 'id' = 'a210' AND (r -> 'origem' ->> 'total')::numeric = 25.2 AND r -> 'destino' ->> 'comanda' = '6' AND (r -> 'destino' ->> 'total')::numeric = 66.5
                              AND r -> 'destino' -> 'items' = (SELECT items FROM public.pending WHERE id = 'b210') AND r ->> 'ja_feita' = 'false' FROM r7),
  '210.7 a resposta traz as duas comandas como ficaram, para a tela não esperar o tempo real');
SELECT teste.conferir((SELECT array_agg(k ORDER BY k) = ARRAY['autorizado_por','destino','ja_feita','origem','transferido'] FROM r7, jsonb_object_keys(r) k)
  AND (SELECT array_agg(k ORDER BY k) = ARRAY['apelido','comanda','created_at','created_by','garcom','id','items','mesa','status','total','updated_at'] FROM r7, jsonb_object_keys(r -> 'destino') k),
  '210.7 e nada além do que a tela mostra');
-- A trilha: quem fez, quem autorizou, de onde, para onde, o quê e quanto.
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(operator_id = 'gabi210' AND tenant_id = :A
                              AND payload ->> 'msg' = 'Transferência: 3 itens da Comanda 5 para a Comanda 6, autorizada por Gil Gerente'
                              AND payload ->> 'de' = '5' AND payload ->> 'para' = '6' AND payload ->> 'qtd' = '3' AND payload ->> 'autorizado_por' = 'Gil Gerente'
                              AND payload -> 'itens' = '[{"nome":"Cerveja","qtd":2},{"nome":"Pão","qtd":1}]'
                              AND payload ->> 'name' = 'Gabi Garçom' AND payload ->> 'role' = 'garcom' AND payload ->> 'autor_conferido' = 'true')
                         FROM public.operator_logs WHERE action_type = 'itens:transferir' AND payload ->> 'transferencia' = 'c2107000-0000-0000-0000-000000000001'),
  '210.7 a trilha guarda quem fez, quem autorizou, a origem, o destino, os itens e a quantidade');
SELECT teste.conferir((SELECT r::text NOT LIKE '%senha%' FROM r7)
  AND NOT EXISTS (SELECT 1 FROM public.operator_logs WHERE payload::text LIKE '%senha-%210%') AND NOT EXISTS (SELECT 1 FROM public.pending WHERE to_jsonb(pending)::text LIKE '%senha-%210%'),
  '210.7 a senha não está na resposta, na trilha nem na comanda');
-- Comanda nova, com a mesa e o apelido da origem, no nome de quem transferiu.
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r7n AS SELECT teste.transferir210('a210', '[{"uid":"u1","qty":1}]', NULL, ' Mesa VIP ', 'senha-ana-210')::jsonb AS r;
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(p.id <> 'a210' AND p.mesa = '1' AND p.apelido = 'João' AND p.garcom = 'Gabi Garçom' AND p.created_by = 'gabi210' AND p.status = 'open'
                              AND p.total = 16.1 AND p.tenant_id = :A AND teste.itens210(p.id) = 'Cerveja×1' AND p.id = r -> 'destino' ->> 'id')
                         FROM r7n, public.pending p WHERE p.comanda = 'Mesa VIP'), '210.7 a comanda nova nasce com os itens, a mesa e o apelido da origem');
SELECT teste.conferir((SELECT payload ->> 'msg' = 'Transferência: 1 item da Comanda 5 para a comanda Mesa VIP, autorizada por Ana Admin' AND payload ->> 'comanda_nova' = 'true'
                         FROM public.operator_logs WHERE action_type = 'itens:transferir' AND payload ->> 'para' = 'Mesa VIP'), '210.7 e a trilha diz que ela é nova');
SELECT teste.conferir(teste.itens210('a210') = 'Pão×1 (sem glúten)' AND teste.total210('a210') = 9.1, '210.7 a linha que foi inteira sai da origem');
-- Duas linhas iguais da origem viram uma no destino.
UPDATE public.pending SET items = '[{"uid":"i1","id":7,"name":"Café","price":5,"qty":1},{"uid":"i2","id":7,"name":"Café","price":5,"qty":2},{"uid":"i3","id":7,"name":"Café","price":6,"qty":1}]' WHERE id = 'a210';
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
SELECT teste.transferir210('a210', '[{"uid":"i1","qty":1},{"uid":"i2","qty":2},{"uid":"i3","qty":1}]', 'v210');
RESET ROLE;
SELECT teste.conferir(teste.itens210('v210') = 'Café×3 | Café×1' AND teste.total210('v210') = 21, '210.7 o mesmo item de dois lançamentos chega numa linha só, e o de outro preço, em outra');
ROLLBACK;

-- ── 8. A junção, com os casos do app ───────────────────────────────
-- Os mesmos textos de src/features/comandas/regras/juntarNaTransferencia.casos.js
-- (o guarda transferirItensComAutorizacaoSqlGuard cobra).
SELECT teste.conferir(public.junta_na_transferencia(a::jsonb, b::jsonb) = junta AND public.junta_na_transferencia(b::jsonb, a::jsonb) = junta, '210.8 junção: ' || caso)
  FROM (VALUES
    ('o mesmo item, sem nada a mais', '{"id":1,"name":"Pão","price":9}', '{"id":1,"name":"Pão","price":9}', true),
    ('o mesmo preço escrito de outro jeito', '{"id":1,"name":"Pão","price":16.10}', '{"id":1,"name":"Pão","price":16.1}', true),
    ('o preço mudou no cadastro entre um lançamento e outro', '{"id":1,"name":"Pão","price":9}', '{"id":1,"name":"Pão","price":8}', false),
    ('outro produto', '{"id":1,"name":"Pão","price":9}', '{"id":2,"name":"Pão","price":9}', false),
    ('a observação só na que chega', '{"id":1,"name":"Pão","price":9,"obs":["sem glúten"]}', '{"id":1,"name":"Pão","price":9}', false),
    ('a observação só na que já está lá', '{"id":1,"name":"Pão","price":9}', '{"id":1,"name":"Pão","price":9,"obs":["sem glúten"]}', false),
    ('observações diferentes', '{"id":1,"name":"Pão","price":9,"obs":["sem glúten"]}', '{"id":1,"name":"Pão","price":9,"obs":["sem queijo"]}', false),
    ('uma observação a mais', '{"id":1,"name":"Pão","price":9,"obs":["sem glúten","tostado"]}', '{"id":1,"name":"Pão","price":9,"obs":["tostado"]}', false),
    ('as mesmas observações em outra ordem', '{"id":1,"name":"Pão","price":9,"obs":["tostado","sem glúten"]}', '{"id":1,"name":"Pão","price":9,"obs":["sem glúten","tostado"]}', true),
    ('a mesma observação, texto e lista', '{"id":1,"name":"Pão","price":9,"obs":"sem glúten"}', '{"id":1,"name":"Pão","price":9,"obs":["sem glúten"]}', true),
    ('sem observação, escrito de três jeitos', '{"id":1,"name":"Pão","price":9,"obs":[""]}', '{"id":1,"name":"Pão","price":9,"obs":null}', true),
    ('o pedido da mesa e o da equipe', '{"id":1,"name":"Chope","price":13.1,"pedidoDaMesa":"ped1"}', '{"id":1,"name":"Chope","price":13.1}', false),
    ('dois pedidos da mesa', '{"id":1,"name":"Chope","price":13.1,"pedidoDaMesa":"ped1"}', '{"id":1,"name":"Chope","price":13.1,"pedidoDaMesa":"ped2"}', false),
    ('o mesmo pedido da mesa', '{"id":1,"name":"Chope","price":13.1,"obs":["sem gelo"],"pedidoDaMesa":"ped1"}', '{"id":1,"name":"Chope","price":13.1,"obs":["sem gelo"],"pedidoDaMesa":"ped1"}', true),
    ('outra escolha', '{"id":3,"name":"Refri","price":8,"combo":{"escolhas":[{"produtoId":"coca","qtd":1}]}}', '{"id":3,"name":"Refri","price":8,"combo":{"escolhas":[{"produtoId":"fanta","qtd":1}]}}', false),
    ('as mesmas escolhas em outra ordem', '{"id":3,"name":"Pizza","price":50,"combo":{"escolhas":[{"produtoId":7,"qtd":1},{"produtoId":8,"qtd":2}]}}', '{"id":3,"name":"Pizza","price":50,"combo":{"escolhas":[{"produtoId":8,"qtd":2},{"produtoId":7}]}}', true),
    ('a mesma escolha em outra quantidade', '{"id":3,"name":"Pizza","price":50,"combo":{"escolhas":[{"produtoId":7,"qtd":2}]}}', '{"id":3,"name":"Pizza","price":50,"combo":{"escolhas":[{"produtoId":7,"qtd":1}]}}', false),
    ('o combo e o produto avulso', '{"id":4,"name":"Hambúrguer","price":30,"combo":{"comboId":9}}', '{"id":4,"name":"Hambúrguer","price":30}', false),
    ('o mesmo combo', '{"id":4,"name":"Trio","price":40,"combo":{"comboId":9,"escolhas":[]}}', '{"id":4,"name":"Trio","price":40,"combo":{"comboId":9}}', true),
    ('sem produto do cadastro, vale o nome', '{"name":"Rolha","price":30}', '{"name":"Couvert","price":30}', false)
  ) AS c(caso, a, b, junta);

-- ── 9. As recusas, e nenhuma gasta tentativa de senha ──────────────
BEGIN;
SELECT teste.loja210();
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.transferir210('z210', '[{"uid":"z1","qty":1}]', 'b210', p_senha => 'errada') = :FECHADA
  AND teste.transferir210('nao-existe', '[{"uid":"z1","qty":1}]', 'b210', p_senha => 'errada') = :FECHADA, '210.9 a comanda de outro estabelecimento e a que não existe são a mesma recusa, na origem');
SELECT teste.conferir(teste.transferir210('a210', '[{"uid":"u1","qty":1}]', 'z210', p_senha => 'errada') = :DESTINO_FECHADO
  AND teste.transferir210('a210', '[{"uid":"u1","qty":1}]', 'nao-existe', p_senha => 'errada') = :DESTINO_FECHADO, '210.9 e no destino');
SELECT teste.conferir(teste.transferir210('dlv_210', '[{"uid":"d1","qty":1}]', 'b210', p_senha => 'errada') = '22023 A comanda do delivery não entra na transferência.'
  AND teste.transferir210('a210', '[{"uid":"u1","qty":1}]', 'dlv_210', p_senha => 'errada') = '22023 A comanda do delivery não entra na transferência.'
  AND teste.transferir210('dlv_nao_existe', '[{"uid":"d1","qty":1}]', 'b210', p_senha => 'errada') = '22023 A comanda do delivery não entra na transferência.',
  '210.9 a do delivery não é origem nem destino, exista ou não');
SELECT teste.conferir(teste.transferir210('a210', '[{"uid":"u1","qty":1}]', 'a210', p_senha => 'errada') = '22023 Os itens já estão nesta comanda. Escolha outra.', '210.9 o destino igual à origem é recusado');
SELECT teste.conferir(teste.transferir210('a210', '[{"uid":"u1","qty":1}]', NULL, '6', 'errada') = 'GMC08 Já existe uma comanda aberta com este número ou nome. Escolha ela na lista.'
  AND teste.transferir210('a210', '[{"uid":"u1","qty":1}]', NULL, ' 5 ', 'errada') LIKE 'GMC08 %', '210.9 a comanda nova com o número de uma aberta é recusada');
SELECT teste.conferir(teste.transferir210('a210', '[{"uid":"u1","qty":4}]', 'b210', p_senha => 'errada') = :MUDOU, '210.9 mais do que a linha tem é recusado');
SELECT teste.conferir(teste.transferir210('c210', '[{"uid":"u5","qty":1}]', 'b210', p_senha => 'errada') = :MUDOU, '210.9 o item cancelado não vai');
SELECT teste.conferir(teste.transferir210('a210', '[{"uid":"u9","qty":1}]', 'b210', p_senha => 'errada') = :MUDOU
  AND teste.transferir210('a210', '[{"uid":"u1","qty":1},{"uid":"u2","qty":1},{"uid":"u9","qty":1}]', 'b210', p_senha => 'errada') = :MUDOU, '210.9 nem o que não está mais na comanda');
SELECT teste.conferir(teste.transferir210('a210', '[{"uid":"u1","qty":0}]', 'b210', p_senha => 'errada') = :INVALIDA
  AND teste.transferir210('a210', '[{"uid":"u1","qty":-2}]', 'b210', p_senha => 'errada') = :INVALIDA
  AND teste.transferir210('a210', '[{"uid":"u1","qty":1.5}]', 'b210', p_senha => 'errada') = :INVALIDA
  AND teste.transferir210('a210', '[{"uid":"u1","qty":"1"}]', 'b210', p_senha => 'errada') = :INVALIDA
  AND teste.transferir210('a210', '[{"uid":"u1","qty":1},{"uid":"u1","qty":1}]', 'b210', p_senha => 'errada') = :INVALIDA
  AND teste.transferir210('a210', '[{"qty":1}]', 'b210', p_senha => 'errada') = :INVALIDA
  AND teste.transferir210('a210', '["u1"]', 'b210', p_senha => 'errada') = :INVALIDA, '210.9 quantidade zero, negativa, quebrada, em texto, o mesmo item duas vezes e lista torta são recusados');
SELECT teste.conferir(teste.transferir210('a210', '[]', 'b210', p_senha => 'errada') = '22023 Escolha o item a transferir.'
  AND teste.transferir210('a210', NULL, 'b210', p_senha => 'errada') = '22023 Escolha o item a transferir.'
  AND teste.transferir210('a210', '[{"uid":"u1","qty":1}]', NULL, '  ', 'errada') = '22023 Escolha a comanda que vai receber os itens.'
  AND teste.transferir210('a210', '[{"uid":"u1","qty":1}]', 'b210', 'nova', 'errada') = '22023 Escolha a comanda que vai receber os itens.'
  AND teste.transferir210('a210', '[{"uid":"u1","qty":1}]', NULL, repeat('n', 41), 'errada') LIKE '22023 O nome da comanda nova%', '210.9 sem item, sem destino, com dois destinos ou com o nome comprido demais também');
RESET ROLE;
-- A comanda aberta em outro aparelho, a de origem e a de destino. A do próprio não conta, nem a vencida.
UPDATE public.pending SET editando_por = 'caio210.ap-9', editando_nome = 'Caio do Caixa', editando_desde = now() WHERE id = 'b210';
UPDATE public.pending SET editando_por = 'gabi210.ap-1', editando_nome = 'Gabi Garçom', editando_desde = now() WHERE id = 'a210';
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.transferir210('a210', '[{"uid":"u1","qty":1}]', 'b210', p_senha => 'errada', p_aparelho => 'gabi210.ap-1') = 'GMC07 A comanda 6 está em uso por Caio do Caixa. Espere ela ser liberada e tente de novo.'
  AND teste.transferir210('b210', '[{"uid":"u3","qty":1}]', 'c210', p_senha => 'errada', p_aparelho => 'gabi210.ap-1') LIKE 'GMC07 A comanda 6 %'
  AND teste.transferir210('a210', '[{"uid":"u1","qty":1}]', 'c210', p_senha => 'errada') LIKE 'GMC07 A comanda 5 %', '210.9 a comanda em uso por outro aparelho não entra: o caixa pode estar recebendo o pagamento dela');
RESET ROLE;
SELECT teste.conferir(teste.falhas210(1) = 0 AND teste.intactas210(), '210.9 nenhuma recusa gastou tentativa de senha nem mudou comanda');
-- A que já fechou: a mesma frase da que não existe.
UPDATE public.pending SET status = 'closed' WHERE id = 'c210';
UPDATE public.pending SET editando_desde = now() - interval '6 minutes' WHERE id = 'b210';
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.transferir210('c210', '[{"uid":"u4","qty":1}]', 'b210', p_senha => 'errada') = :FECHADA AND teste.transferir210('a210', '[{"uid":"u1","qty":1}]', 'c210', p_senha => 'errada', p_aparelho => 'gabi210.ap-1') = :DESTINO_FECHADO,
  '210.9 a que já fechou tem a mesma recusa da que não existe');
SELECT teste.conferir(teste.transferir210('a210', '[{"uid":"u1","qty":1}]', 'b210', p_senha => 'senha-gil-210', p_aparelho => 'gabi210.ap-1')::jsonb ->> 'transferido' = 'true', '210.9 a trava deste aparelho e a vencida não impedem');
RESET ROLE;
-- O garçom da loja B não mexe na loja A, nem com a senha do gerente dela.
SELECT teste.como210('garcom', 10, :B); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.transferir210('a210', '[{"uid":"u1","qty":1}]', 'z210', p_senha => 'senha-gil-210') = :FECHADA
  AND teste.transferir210('z210', '[{"uid":"z1","qty":1}]', 'b210', p_senha => 'senha-beto-210') = :DESTINO_FECHADO, '210.9 nada passa de um estabelecimento para outro');
SELECT teste.conferir(teste.transferir210('z210', '[{"uid":"z1","qty":1}]', NULL, '6', 'senha-beto-210')::jsonb ->> 'transferido' = 'true', '210.9 e o número aberto na loja A não atrapalha a loja B');
RESET ROLE;
INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias) VALUES (:A, 'cancelado', current_date + 30, 3)
ON CONFLICT (tenant_id) DO UPDATE SET status = 'cancelado';
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.transferir210('a210', '[{"uid":"u1","qty":1}]', 'b210', p_senha => 'senha-gil-210') = '42501 O estabelecimento está bloqueado pela mensalidade.', '210.9 com a mensalidade em atraso não transfere');
RESET ROLE;
ROLLBACK;

-- ── 10. A origem esvaziada ─────────────────────────────────────────
BEGIN;
SELECT teste.loja210();
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT r ->> 'transferido' = 'true' AND r -> 'origem' = 'null' AND r -> 'destino' ->> 'id' = 'b210'
                         FROM (SELECT teste.transferir210('a210', '[{"uid":"u1","qty":3},{"uid":"u2","qty":1}]', 'b210', p_senha => 'senha-gil-210')::jsonb AS r) x),
  '210.10 a comanda que ficou vazia sai das abertas, e a resposta diz');
SELECT teste.conferir(teste.transferir210('c210', '[{"uid":"u4","qty":1}]', 'b210', p_senha => 'senha-gil-210')::jsonb -> 'origem' = 'null', '210.10 e a que só ficou com item cancelado também');
RESET ROLE;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.pending WHERE id IN ('a210', 'c210')) AND teste.itens210('b210') = 'Cerveja×4 | Batata×1 | Suco×1' AND teste.total210('b210') = 92.4, '210.10 os itens estão todos no destino');
SELECT teste.conferir((SELECT comanda = '5' AND total = 0 AND dados -> 'items' = '[]' AND dados -> 'itens_transferidos' @> '[{"uid":"u1","qtd":-3},{"uid":"u2","qtd":-1}]' FROM public.comandas_arquivadas WHERE id = 'a210')
  AND (SELECT jsonb_array_length(dados -> 'items') = 1 AND dados #>> '{items,0,autorizadoPor}' = 'Gil Gerente' FROM public.comandas_arquivadas WHERE id = 'c210'),
  '210.10 a cópia fica no arquivo, com o item cancelado e quem autorizou');
-- O número fica livre para uma comanda nova.
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.transferir210('b210', '[{"uid":"u3","qty":1}]', NULL, '5', 'senha-gil-210')::jsonb ->> 'transferido' = 'true', '210.10 e o número dela pode ser usado de novo');
RESET ROLE;
ROLLBACK;

-- ── 11. A mesma tentativa, duas vezes ──────────────────────────────
BEGIN;
SELECT teste.loja210();
CREATE TABLE teste.pagas210 (id text);
GRANT ALL ON teste.pagas210 TO authenticated;
UPDATE public.pending SET items = '[{"uid":"u4","id":3,"name":"Suco","price":8,"qty":1},{"uid":"u6","id":7,"name":"Café","price":4,"qty":1},{"uid":"u5","id":4,"name":"Pizza","price":50,"qty":1,"cancelado":true,"motivoCancelamento":"antes","autorizadoPor":"Gil Gerente"}]', total = 12 WHERE id = 'c210';
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT teste.transferir210('a210', '[{"uid":"u1","qty":1}]', 'b210', p_senha => 'senha-gil-210', p_chave => 'c2101100-0000-0000-0000-000000000001');
SELECT teste.conferir((SELECT r ->> 'transferido' = 'true' AND r ->> 'ja_feita' = 'true' AND r -> 'origem' ->> 'id' = 'a210' AND r -> 'destino' ->> 'id' = 'b210'
                         FROM (SELECT teste.transferir210('a210', '[{"uid":"u1","qty":1}]', 'b210', p_senha => 'senha-gil-210', p_chave => 'c2101100-0000-0000-0000-000000000001')::jsonb AS r) x),
  '210.11 a resposta se perdeu e a tela tentou de novo: o banco diz que já foi');
SELECT teste.conferir(teste.itens210('a210') = 'Cerveja×2 | Batata×1' AND teste.itens210('b210') = 'Cerveja×2', '210.11 e transferiu uma vez só');
SELECT teste.transferir210('a210', '[{"uid":"u1","qty":2},{"uid":"u2","qty":1}]', NULL, '99', 'senha-gil-210', NULL, 'c2101100-0000-0000-0000-000000000002');
SELECT teste.conferir((SELECT r ->> 'ja_feita' = 'true' AND r -> 'origem' = 'null' AND r -> 'destino' ->> 'comanda' = '99'
                         FROM (SELECT teste.transferir210('a210', '[{"uid":"u1","qty":2},{"uid":"u2","qty":1}]', NULL, '99', 'senha-gil-210', NULL, 'c2101100-0000-0000-0000-000000000002')::jsonb AS r) x)
  AND (SELECT count(*) = 1 FROM public.pending WHERE comanda = '99' AND tenant_id = :A), '210.11 também com a origem que já saiu e a comanda nova que já nasceu');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 2 FROM public.operator_logs WHERE action_type = 'itens:transferir' AND payload ->> 'transferencia' LIKE 'c2101100%'), '210.11 e a trilha tem uma linha por transferência');
-- O destino era uma comanda nova, e já foi paga: quem diz que aconteceu é a origem. A
-- primeira leva uma cerveja de duas; a segunda, a linha inteira da batata.
SAVEPOINT antes;
INSERT INTO teste.pagas210 VALUES (teste.transferir210('b210', '[{"uid":"u3","qty":1}]', NULL, '77', 'senha-gil-210', NULL, 'c2101100-0000-0000-0000-000000000003')::jsonb -> 'destino' ->> 'id');
INSERT INTO teste.pagas210 VALUES (teste.transferir210('c210', '[{"uid":"u4","qty":1}]', NULL, '78', 'senha-gil-210', NULL, 'c2101100-0000-0000-0000-000000000004')::jsonb -> 'destino' ->> 'id');
RESET ROLE;
DELETE FROM public.pending WHERE id IN (SELECT id FROM teste.pagas210);
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT r ->> 'transferido' = 'true' AND r ->> 'ja_feita' = 'true' AND r -> 'origem' ->> 'id' = 'b210' AND r -> 'destino' = 'null'
                         FROM (SELECT teste.transferir210('b210', '[{"uid":"u3","qty":1}]', NULL, '77', 'senha-gil-210', NULL, 'c2101100-0000-0000-0000-000000000003')::jsonb AS r) x)
  AND teste.itens210('b210') = 'Cerveja×1' AND NOT EXISTS (SELECT 1 FROM public.pending WHERE comanda = '77'), '210.11 com o destino já pago, a mesma tentativa não transfere de novo');
SELECT teste.conferir((SELECT r ->> 'ja_feita' = 'true' AND r -> 'destino' = 'null'
                         FROM (SELECT teste.transferir210('c210', '[{"uid":"u6","qty":1}]', NULL, '78', 'senha-gil-210', NULL, 'c2101100-0000-0000-0000-000000000004')::jsonb AS r) x)
  AND teste.itens210('c210') = 'Café×1 | Pizza×1 cancelada', '210.11 nem quando foi a linha inteira que saiu');
ROLLBACK TO antes;
-- A chave de uma transferência da loja A não diz nada à loja B.
SELECT teste.como210('garcom', 10, :B); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.transferir210('z210', '[{"uid":"z1","qty":1}]', NULL, '99', NULL, NULL, 'c2101100-0000-0000-0000-000000000002')::jsonb ->> 'recusa' = 'senha_necessaria', '210.11 a chave de outro estabelecimento não é reconhecida');
RESET ROLE;
ROLLBACK;

-- ── 12. A lista velha não ressuscita o que foi transferido ─────────
BEGIN;
SELECT teste.loja210();
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
-- 1 de 3 cervejas para a 6, onde já havia uma, e a batata inteira.
SELECT teste.transferir210('a210', '[{"uid":"u1","qty":1},{"uid":"u2","qty":1}]', 'b210');
RESET ROLE;
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SAVEPOINT depois;
SELECT teste.conferir((public.gravar_itens_comanda('a210', '[{"uid":"u1","id":1,"name":"Cerveja","price":16.1,"qty":3},{"uid":"u2","id":2,"name":"Batata","price":20,"qty":1},{"uid":"g1","id":3,"name":"Suco","price":8,"qty":1}]',
    ARRAY['u1','u2'], 76.3) ->> 'total')::numeric = 40.2 AND teste.itens210('a210') = 'Cerveja×2 | Suco×1', '210.12 a lista velha do garçom lança o suco, e nem a cerveja nem a batata transferidas voltam');
SELECT teste.conferir((public.gravar_itens_comanda('b210', '[{"uid":"u3","id":1,"name":"Cerveja","price":16.1,"qty":1},{"uid":"g2","id":3,"name":"Suco","price":8,"qty":1}]', ARRAY['u3'], 24.1) ->> 'total')::numeric = 60.2
  AND teste.itens210('b210') = 'Cerveja×2 | Suco×1 | Batata×1', '210.12 e a do destino não apaga a cerveja que chegou');
-- Quem já viu a transferência manda a lista de agora, e ela vale inteira.
SELECT teste.conferir((public.gravar_itens_comanda('b210', (SELECT items || '[{"uid":"g3","id":7,"name":"Café","price":5,"qty":1}]' FROM public.pending WHERE id = 'b210'),
    (SELECT array_agg(e ->> 'uid') FROM public.pending p, jsonb_array_elements(p.items) e WHERE p.id = 'b210'), 65.2) ->> 'houve_mescla') = 'false', '210.12 a lista de agora vale como chegou');
ROLLBACK TO depois;
RESET ROLE;
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
SELECT public.gravar_itens_comanda('a210', '[{"uid":"u1","id":1,"name":"Cerveja","price":16.1,"qty":3},{"uid":"u2","id":2,"name":"Batata","price":20,"qty":1},{"uid":"k1","id":3,"name":"Suco","price":8,"qty":1}]', ARRAY['u1','u2'], 76.3);
SELECT public.gravar_itens_comanda('b210', '[{"uid":"u3","id":1,"name":"Cerveja","price":16.1,"qty":1},{"uid":"k2","id":3,"name":"Suco","price":8,"qty":1}]', ARRAY['u3'], 24.1);
SELECT teste.conferir(teste.itens210('a210') = 'Cerveja×2 | Suco×1' AND teste.itens210('b210') = 'Cerveja×2 | Suco×1 | Batata×1', '210.12 a do caixa também: nem ressuscita na origem, nem some no destino');
-- E o caixa que já viu a transferência continua podendo tirar da linha (a Frente de Caixa transfere assim).
SELECT public.gravar_itens_comanda('a210', (SELECT jsonb_set(items, '{0,qty}', '1') FROM public.pending WHERE id = 'a210'), (SELECT array_agg(e ->> 'uid') FROM public.pending p, jsonb_array_elements(p.items) e WHERE p.id = 'a210'), 24.1);
SELECT teste.conferir(teste.itens210('a210') = 'Cerveja×1 | Suco×1', '210.12 a Frente de Caixa continua transferindo da mesma linha');
-- O que cada transferência mudou não é do app: o que ele mandar é jogado fora, sem recusar.
SELECT teste.conferir(teste.tenta210($$UPDATE public.pending SET itens_transferidos = '[]' WHERE id = 'a210'$$) = '1' AND teste.tenta210($$UPDATE public.pending SET itens_transferidos = '[{"uid":"u3","chave":"x","qtd":-1}]' WHERE id = 'b210'$$) = '1'
  AND teste.tenta210($$INSERT INTO public.pending (id, comanda, items, itens_transferidos) VALUES ('n210', '90', '[]', '[{"uid":"u3","chave":"x","qtd":-1}]')$$) = '1', '210.12 o app grava a coluna sem ser recusado');
RESET ROLE;
SELECT teste.conferir((SELECT jsonb_array_length(itens_transferidos) = 2 AND itens_transferidos @> '[{"uid":"u1","qtd":-1},{"uid":"u2","qtd":-1}]' FROM public.pending WHERE id = 'a210')
  AND (SELECT jsonb_array_length(itens_transferidos) = 2 AND itens_transferidos @> '[{"uid":"u3","qtd":1}]' FROM public.pending WHERE id = 'b210')
  AND (SELECT itens_transferidos IS NULL FROM public.pending WHERE id = 'n210'), '210.12 e nada do que ele mandou fica');
ROLLBACK;

-- A unidade cancelada com senha, e depois o resto da linha, inteiro, para outra comanda (ajuste 3). A lista
-- velha chega com as três cervejas de antes: menos as duas que foram, sobrava uma, a cancelada, para o
-- cliente pagar.
\set VELHA '''[{"uid":"u1","id":1,"name":"Cerveja","price":16.1,"qty":3},{"uid":"u2","id":2,"name":"Batata","price":20,"qty":1},{"uid":"g9","id":3,"name":"Suco","price":8,"qty":1}]'''
BEGIN;
SELECT teste.loja210();
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT public.cancelar_itens_comanda('a210', '[{"uid":"u1","qty":1}]', 'desistiu', 'senha-gil-210');
SAVEPOINT cancelou;
SELECT teste.transferir210('a210', '[{"uid":"u1","qty":2}]', 'b210', p_senha => 'senha-gil-210');
SAVEPOINT transferiu;
SELECT public.gravar_itens_comanda('a210', :VELHA, ARRAY['u1','u2'], 76.3);
SELECT teste.conferir(teste.itens210('a210') = 'Batata×1 | Suco×1 | Cerveja×1 cancelada' AND teste.total210('a210') = 28,
  '210.12 a cerveja cancelada com senha não volta a ser cobrada quando o resto da linha é transferido');
ROLLBACK TO transferiu;
RESET ROLE;
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
SELECT public.gravar_itens_comanda('a210', :VELHA, ARRAY['u1','u2'], 76.3);
SELECT teste.conferir(teste.itens210('a210') = 'Batata×1 | Suco×1 | Cerveja×1 cancelada' AND teste.total210('a210') = 28, '210.12 nem com a lista velha do caixa');
-- Quem somou duas na linha sem ver nada disso não as perde.
SELECT public.gravar_itens_comanda('a210', jsonb_set(:VELHA, '{0,qty}', '5'), ARRAY['u1','u2'], 108.5);
SELECT teste.conferir(teste.itens210('a210') = 'Cerveja×2 | Batata×1 | Suco×1 | Cerveja×1 cancelada' AND teste.total210('a210') = 60.2, '210.12 e as duas que ele somou sem ver ficam');
ROLLBACK TO transferiu;
RESET ROLE;
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
-- Quem já tinha visto o cancelamento sabia de duas: a que passa disso é dele, e não a cancelada.
SELECT public.gravar_itens_comanda('a210', '[{"uid":"u1","id":1,"name":"Cerveja","price":16.1,"qty":3},{"uid":"u2","id":2,"name":"Batata","price":20,"qty":1}]'::jsonb
  || (SELECT jsonb_agg(e) FROM public.pending p, jsonb_array_elements(p.items) e WHERE p.id = 'a210' AND e ? 'cancelado'), ARRAY['u1','u2'], 68.3);
SELECT teste.conferir(teste.itens210('a210') = 'Cerveja×1 | Batata×1 | Cerveja×1 cancelada', '210.12 quem já tinha visto o cancelamento, e somou uma, fica com a que somou');
ROLLBACK TO cancelou;
-- Os controles: só o cancelamento, e o cancelamento com só uma parte do resto transferida.
SELECT public.gravar_itens_comanda('a210', :VELHA, ARRAY['u1','u2'], 76.3);
SELECT teste.conferir(teste.total210('a210') = 60.2, '210.12 só com o cancelamento, a conta é a de antes');
ROLLBACK TO cancelou;
SELECT teste.transferir210('a210', '[{"uid":"u1","qty":1}]', 'b210', p_senha => 'senha-gil-210');
SELECT public.gravar_itens_comanda('a210', :VELHA, ARRAY['u1','u2'], 76.3);
SELECT teste.conferir(teste.total210('a210') = 44.1, '210.12 com uma parte transferida, também');
ROLLBACK TO cancelou;
-- O outro caminho: a conta paga sem internet leva a linha e o pedaço cancelado, e o suco lançado depois fica.
SELECT public.gravar_itens_comanda('a210', (SELECT items || '[{"uid":"s9","id":3,"name":"Suco","price":8,"qty":1}]' FROM public.pending WHERE id = 'a210'), ARRAY['u1','u2'], 60.2);
RESET ROLE;
CREATE TEMP TABLE conta12 AS SELECT jsonb_agg(e) FILTER (WHERE e ->> 'uid' <> 's9') AS linhas FROM public.pending p, jsonb_array_elements(p.items) e WHERE p.id = 'a210';
GRANT SELECT ON conta12 TO authenticated;
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
SELECT public.excluir_comanda_conferida('a210', (SELECT linhas FROM conta12), 'e1');
SELECT teste.conferir(teste.itens210('a210') = 'Suco×1', '210.12 a conta paga sai com o pedaço cancelado, e fica o suco lançado depois');
RESET ROLE;
SAVEPOINT pagou;
SELECT teste.como210('garcom', 5); SET LOCAL ROLE authenticated;
SELECT public.gravar_itens_comanda('a210', :VELHA, ARRAY['u1','u2'], 76.3);
SELECT teste.conferir(teste.itens210('a210') = 'Suco×1 | Suco×1' AND teste.total210('a210') = 16, '210.12 e a lista velha não traz de volta a cerveja cancelada, que saiu com a conta');
RESET ROLE;
ROLLBACK TO pagou;
SELECT teste.como210('garcom', 5); SET LOCAL ROLE authenticated;
SELECT public.gravar_itens_comanda('a210', jsonb_set((SELECT linhas FROM conta12), '{0,qty}', '3') || '[{"uid":"g9","id":3,"name":"Suco","price":8,"qty":1}]', (SELECT array_agg(e ->> 'uid') FROM conta12, jsonb_array_elements(linhas) e), 76.3);
SELECT teste.conferir(teste.itens210('a210') LIKE 'Cerveja×1 | %' AND teste.total210('a210') = 32.1, '210.12 quem já tinha visto o cancelamento, e somou uma antes da conta, fica com a que somou');
RESET ROLE;
ROLLBACK;
-- Sorteio: a comanda 5 com quatro a oito cervejas. Cancelar com senha, levar para a 6 e cobrar sem internet, em qualquer
-- ordem, e duas listas velhas no fim, uma do garçom e uma do caixa. Nenhuma cerveja a mais, nenhuma a menos.
CREATE OR REPLACE FUNCTION teste.sorteio_cancelado210(p_n integer) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_tinha integer;
  v_ativa integer;
  v_leva integer;
  v_devia integer;
  v_ha numeric;
  v_canceladas integer;
  v_quem text;
  a_mais integer := 0;
  a_menos integer := 0;
  perdidos integer := 0;
  valeram integer := 0;
BEGIN
  FOR i IN 1..p_n LOOP
    v_tinha := 4 + floor(random() * 5)::int;
    v_devia := v_tinha;
    v_canceladas := 0;
    DELETE FROM public.pending WHERE id IN ('a210', 'b210');
    INSERT INTO public.pending (id, comanda, items, status, total, tenant_id) VALUES
      ('a210', '5', jsonb_build_array(jsonb_build_object('uid', 'u1', 'id', 1, 'name', 'Cerveja', 'price', 16.1, 'qty', v_tinha), '{"uid":"u2","id":2,"name":"Batata","price":20,"qty":1}'::jsonb), 'open', 0, 'aaaaaaaa-0000-0000-0000-000000000001'),
      ('b210', '6', '[]', 'open', 0, 'aaaaaaaa-0000-0000-0000-000000000001');
    FOR passo IN 1..(2 + floor(random() * 4)::int) LOOP
      SELECT COALESCE(sum((e ->> 'qty')::numeric), 0) INTO v_ativa FROM public.pending p, jsonb_array_elements(p.items) e WHERE p.id = 'a210' AND e ->> 'uid' = 'u1' AND NOT e ? 'cancelado';
      EXIT WHEN v_ativa = 0;
      v_leva := CASE WHEN random() < 0.4 THEN v_ativa ELSE 1 + floor(random() * v_ativa)::int END;
      IF random() < 0.45 THEN
        PERFORM teste.como210('garcom', 1);
        PERFORM public.cancelar_itens_comanda('a210', jsonb_build_array(jsonb_build_object('uid', 'u1', 'qty', v_leva)), 'sorteio', 'senha-gil-210');
        v_devia := v_devia - v_leva;
        v_canceladas := v_canceladas + 1;
      ELSIF random() < 0.75 THEN
        PERFORM teste.como210('caixa', 2);
        PERFORM public.transferir_itens_comanda('a210', jsonb_build_array(jsonb_build_object('uid', 'u1', 'qty', v_leva)), 'b210');
      ELSE
        -- Cobrada com o que está na tela, e um café lançado depois da conta.
        PERFORM teste.como210('caixa', 2);
        UPDATE public.pending SET items = items || jsonb_build_array(jsonb_build_object('uid', 'cafe' || passo, 'id', 7, 'name', 'Café', 'price', 5, 'qty', 1)) WHERE id = 'a210';
        PERFORM public.excluir_comanda_conferida('a210', (SELECT jsonb_agg(e) FROM public.pending p, jsonb_array_elements(p.items) e WHERE p.id = 'a210' AND e ->> 'uid' <> 'cafe' || passo), 'e' || i || '-' || passo);
        v_devia := v_devia - v_ativa;
      END IF;
    END LOOP;
    CONTINUE WHEN v_canceladas = 0 OR NOT EXISTS (SELECT 1 FROM public.pending WHERE id = 'a210');
    valeram := valeram + 1;
    FOREACH v_quem IN ARRAY ARRAY['garcom', 'caixa'] LOOP
      PERFORM teste.como210(v_quem, CASE v_quem WHEN 'garcom' THEN 5 ELSE 2 END);
      SET LOCAL ROLE authenticated;
      PERFORM public.gravar_itens_comanda('a210', jsonb_build_array(jsonb_build_object('uid', 'u1', 'id', 1, 'name', 'Cerveja', 'price', 16.1, 'qty', v_tinha), '{"uid":"u2","id":2,"name":"Batata","price":20,"qty":1}'::jsonb,
        jsonb_build_object('uid', 'novo-' || v_quem, 'id', 3, 'name', 'Suco', 'price', 8, 'qty', 1)), ARRAY['u1', 'u2'], 0);
      RESET ROLE;
    END LOOP;
    SELECT COALESCE(sum((e ->> 'qty')::numeric), 0) INTO v_ha FROM public.pending p, jsonb_array_elements(p.items) e WHERE p.id IN ('a210', 'b210') AND e ->> 'name' = 'Cerveja' AND NOT e ? 'cancelado';
    a_mais := a_mais + (v_ha > v_devia)::int;
    a_menos := a_menos + (v_ha < v_devia)::int;
    perdidos := perdidos + ((SELECT count(*) FROM public.pending p, jsonb_array_elements(p.items) e WHERE p.id = 'a210' AND e ->> 'uid' LIKE 'novo-%') <> 2)::int;
  END LOOP;
  RETURN format('a mais=%s a menos=%s lançamentos perdidos=%s, em %s com cancelamento', a_mais, a_menos, perdidos, valeram);
END $$;
BEGIN;
SELECT teste.loja210();
SELECT setseed(0.342);
SELECT teste.conferir(r LIKE 'a mais=0 a menos=0 lançamentos perdidos=0, %' AND r NOT LIKE '% em 0 com%', '210.12 sorteio de 150 comandas: ' || r) FROM (SELECT teste.sorteio_cancelado210(150) AS r) x;
ROLLBACK;

-- ── 13. A cozinha ──────────────────────────────────────────────────
-- A comanda 5 com um hambúrguer pronto, dois em preparo e um na fila, na mesma linha,
-- e um suco pronto. Bea é quem preparou.
CREATE OR REPLACE FUNCTION teste.cozinha210() RETURNS void LANGUAGE sql AS $$
  UPDATE public.pending SET items = '[{"uid":"h1","id":101,"name":"Hambúrguer","price":30,"qty":4,"launched_at":"2026-12-30T20:00:00.000Z"},{"uid":"s1","id":3,"name":"Suco","price":8,"qty":1,"launched_at":"2026-12-30T20:00:00.000Z"},
    {"uid":"x1","id":8,"name":"Chopp","price":12,"qty":2,"produzivel":false,"launched_at":"2026-12-30T20:00:00.000Z"}]', total = 152 WHERE id = 'a210';
  UPDATE public.pending SET cozinha_rodadas = jsonb_build_array(
    jsonb_build_object('n', 1, 'situacao', 'pronto', 'chegou_em', now() - interval '50 minutes', 'em_preparo_em', now() - interval '45 minutes', 'em_preparo_por', 'Bea', 'pronto_em', now() - interval '30 minutes', 'pronto_por', 'Bea', 'itens', '{"h1":1,"s1":1}'::jsonb),
    jsonb_build_object('n', 2, 'situacao', 'em_preparo', 'chegou_em', now() - interval '20 minutes', 'em_preparo_em', now() - interval '10 minutes', 'em_preparo_por', 'Bea', 'itens', '{"h1":2}'::jsonb),
    jsonb_build_object('n', 3, 'situacao', 'aguardando', 'chegou_em', now() - interval '5 minutes', 'itens', '{"h1":1}'::jsonb)) WHERE id = 'a210';
  UPDATE public.pending SET items = '[{"uid":"h9","id":101,"name":"Hambúrguer","price":30,"qty":1,"launched_at":"2026-12-30T21:00:00.000Z"}]',
    cozinha_rodadas = jsonb_build_array(jsonb_build_object('n', 1, 'situacao', 'pronto', 'chegou_em', now() - interval '3 minutes', 'em_preparo_em', now(), 'pronto_em', now(), 'itens', '{"h9":1}'::jsonb)) WHERE id = 'b210';
$$;
-- Quanto de cada item está em cada situação, no salão inteiro: a transferência não muda.
CREATE OR REPLACE FUNCTION teste.na_cozinha210() RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(situacao || ' ' || nome || '=' || qtd, ' | ' ORDER BY situacao, nome)
    FROM (SELECT r ->> 'situacao' AS situacao, i ->> 'name' AS nome, sum(k.value::numeric) AS qtd
            FROM public.pending p, jsonb_array_elements(p.cozinha_rodadas) r, jsonb_each_text(r -> 'itens') k, jsonb_array_elements(p.items) i
           WHERE p.tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001' AND i ->> 'uid' = k.key AND i ->> 'name' IN ('Hambúrguer', 'Suco', 'Chopp') GROUP BY 1, 2) x;
$$;
BEGIN;
SELECT teste.loja210();
DELETE FROM public.pending WHERE id = 'c210';
SELECT teste.cozinha210();
SELECT teste.conferir(teste.rodadas210('a210') = '1 pronto Hambúrguer=1 Suco=1 | 2 em_preparo Hambúrguer=2 | 3 aguardando Hambúrguer=1' AND teste.na_cozinha210() = 'aguardando Hambúrguer=1 | em_preparo Hambúrguer=2 | pronto Hambúrguer=2 | pronto Suco=1',
  '210.13 o começo: quatro hambúrgueres em três situações, numa linha só');
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SAVEPOINT antes;
-- Dois para a comanda que já tem hambúrguer: vai o da fila e um em preparo, como o gatilho tira da origem.
SELECT teste.transferir210('a210', '[{"uid":"h1","qty":2},{"uid":"s1","qty":1}]', 'b210', p_senha => 'senha-gil-210');
SELECT teste.conferir(teste.rodadas210('a210') = '1 pronto Hambúrguer=1 | 2 em_preparo Hambúrguer=1 | 3 aguardando'
  AND teste.rodadas210('b210') = '1 pronto Hambúrguer=1 | 2 pronto Suco=1 | 3 em_preparo Hambúrguer=1 | 4 aguardando Hambúrguer=1', '210.13 cada unidade chega na situação em que estava, e a origem fica com o resto');
SELECT teste.conferir(teste.na_cozinha210() = 'aguardando Hambúrguer=1 | em_preparo Hambúrguer=2 | pronto Hambúrguer=2 | pronto Suco=1', '210.13 no salão inteiro não falta nem sobra nada para fazer');
SELECT teste.conferir((SELECT (r ->> 'chegou_em')::timestamptz = now() - interval '20 minutes' AND (r ->> 'em_preparo_em')::timestamptz = now() - interval '10 minutes' AND NOT r ?| ARRAY['em_preparo_por','pronto_por']
                         FROM public.pending p, jsonb_array_elements(p.cozinha_rodadas) r WHERE p.id = 'b210' AND r ->> 'n' = '3')
  AND (SELECT cozinha_rodadas -> 0 ->> 'pronto_por' = 'Bea' FROM public.pending WHERE id = 'a210'), '210.13 com as horas dela, e sem o nome de quem preparou na outra comanda');
-- O computador do caixa imprime como pedido novo a comanda com um launched_at que ele não viu.
SELECT teste.conferir((SELECT count(*) = 0 FROM public.pending p, jsonb_array_elements(p.items) i WHERE p.id = 'b210' AND i ? 'transferencias' AND COALESCE(i ->> 'launched_at', '') NOT IN ('', '2026-12-30T21:00:00.000Z'))
  AND (SELECT i ->> 'lancado_em' = '2026-12-30T20:00:00.000Z' AND i ->> 'launched_at' = '' FROM public.pending p, jsonb_array_elements(p.items) i WHERE p.id = 'b210' AND i ->> 'name' = 'Suco'),
  '210.13 o que chega não sai em papel de novo na cozinha, e guarda a hora em que foi lançado');
ROLLBACK TO antes;
-- Tudo para uma comanda nova.
CREATE TEMP TABLE r13 AS SELECT teste.transferir210('a210', '[{"uid":"h1","qty":4},{"uid":"s1","qty":1},{"uid":"x1","qty":2}]', NULL, '40', 'senha-gil-210')::jsonb AS r;
SELECT teste.conferir((SELECT teste.rodadas210(p.id) = '1 pronto Hambúrguer=1 Suco=1 | 2 em_preparo Hambúrguer=2 | 3 aguardando Hambúrguer=1' AND p.status_cozinha = 'aguardando'
                              AND teste.itens210(p.id) = 'Hambúrguer×4 | Suco×1 | Chopp×2' FROM r13, public.pending p WHERE p.id = r -> 'destino' ->> 'id'),
  '210.13 para uma comanda nova, a cozinha vê as mesmas três rodadas, e o chopp continua fora dela');
SELECT teste.conferir(teste.na_cozinha210() = 'aguardando Hambúrguer=1 | em_preparo Hambúrguer=2 | pronto Hambúrguer=2 | pronto Suco=1', '210.13 e o salão continua com o mesmo a fazer');
ROLLBACK TO antes;
-- Depois do celular, a Frente de Caixa transfere o suco pronto, do jeito dela (destino, depois origem).
SELECT teste.transferir210('a210', '[{"uid":"s1","qty":1}]', 'b210', p_senha => 'senha-gil-210');
RESET ROLE;
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
SELECT teste.tenta210(format($$INSERT INTO public.pending (id, comanda, items) SELECT 'f210', '41', jsonb_build_array((i || '{"uid":"f1"}')) FROM public.pending p, jsonb_array_elements(p.items) i WHERE p.id = 'b210' AND i ->> 'name' = 'Suco'$$));
SELECT teste.conferir(teste.rodadas210('f210') = '1 pronto Suco=1', '210.13 e o suco pronto continua pronto quando a Frente de Caixa o passa adiante');
RESET ROLE;
ROLLBACK;

-- A Frente de Caixa com a lista atrasada passa adiante uma parte da linha de que o celular já
-- levou outra (ajuste 2 da revisão): a marca da transferência, que a lista dela não tem, não faz
-- da linha outro item, e o que está pronto não volta para a cozinha como pedido novo.
BEGIN;
SELECT teste.loja210();
UPDATE public.pending SET items = '[{"uid":"h1","id":101,"name":"Hambúrguer","price":30,"qty":4,"launched_at":"2026-12-30T20:00:00.000Z"}]', total = 120 WHERE id = 'a210';
UPDATE public.pending SET cozinha_rodadas = jsonb_build_array(jsonb_build_object('n', 1, 'situacao', 'pronto', 'chegou_em', now() - interval '50 minutes',
  'em_preparo_em', now() - interval '45 minutes', 'pronto_em', now() - interval '30 minutes', 'itens', '{"h1":4}'::jsonb)) WHERE id = 'a210';
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT teste.transferir210('a210', '[{"uid":"h1","qty":1}]', 'b210', p_senha => 'senha-gil-210');
RESET ROLE;
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
SAVEPOINT celular;
SELECT public.gravar_itens_comanda('v210', '[{"uid":"h8","id":101,"name":"Hambúrguer","price":30,"qty":1,"launched_at":"2026-12-30T20:00:00.000Z"}]', '{}', 30);
SELECT teste.conferir(teste.rodadas210('v210') = '1 pronto Hambúrguer=1', '210.13 um hambúrguer pronto que a Frente de Caixa passa adiante com a lista atrasada continua pronto');
SELECT public.gravar_itens_comanda('a210', '[{"uid":"h1","id":101,"name":"Hambúrguer","price":30,"qty":3,"launched_at":"2026-12-30T20:00:00.000Z"}]', ARRAY['h1'], 90);
SELECT teste.conferir(teste.rodadas210('a210') = '1 pronto Hambúrguer=2' AND teste.na_cozinha210() LIKE 'aguardando Suco=1 | pronto Hambúrguer=4', '210.13 e no salão continuam os quatro, prontos');
ROLLBACK TO celular;
SELECT public.gravar_itens_comanda('v210', '[{"uid":"h8","id":101,"name":"Hambúrguer","price":30,"qty":2,"launched_at":"2026-12-30T20:00:00.000Z"}]', '{}', 60);
SELECT teste.conferir(teste.rodadas210('v210') = '1 pronto Hambúrguer=2', '210.13 dois de uma vez também');
ROLLBACK TO celular;
SELECT teste.tenta210($$INSERT INTO public.pending (id, comanda, items) VALUES ('n210', '41', '[{"uid":"h8","id":101,"name":"Hambúrguer","price":30,"qty":2,"launched_at":"2026-12-30T20:00:00.000Z"}]')$$);
SELECT teste.conferir(teste.rodadas210('n210') = '1 pronto Hambúrguer=2', '210.13 e para uma comanda nova');
RESET ROLE;
ROLLBACK;
-- A linha que o garçom mandou sem o preço ficou com o zero escrito, e quem a tem sem ele fala da mesma linha.
BEGIN;
SELECT teste.loja210();
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
INSERT INTO public.pending (id, comanda, items) VALUES ('w210', '42', '[{"id":101,"name":"Hambúrguer","qty":1}]');
UPDATE public.pending SET items = '[{"uid":"w1","id":101,"name":"Hambúrguer","qty":1,"produzivel":false}]' WHERE id = 'w210';
SELECT teste.conferir(teste.rodadas210('w210') = '1 aguardando Hambúrguer=1' AND (SELECT items -> 0 -> 'price' = '0' FROM public.pending WHERE id = 'w210'),
  '210.13 a linha sem o preço não vira outro item na cozinha, nem some da fila, por ganhar o zero');
RESET ROLE;
UPDATE public.pending SET items = '[{"uid":"w1","id":101,"name":"Hambúrguer","price":0,"qty":1,"launched_at":"2026-12-30T20:00:00.000Z"}]' WHERE id = 'w210';
UPDATE public.pending SET cozinha_rodadas = jsonb_build_array(jsonb_build_object('n', 1, 'situacao', 'pronto', 'chegou_em', now(), 'em_preparo_em', now(), 'pronto_em', now(), 'itens', '{"w1":1}'::jsonb)) WHERE id = 'w210';
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
INSERT INTO public.pending (id, comanda, items) VALUES ('n210', '43', '[{"uid":"w2","id":101,"name":"Hambúrguer","qty":1,"launched_at":"2026-12-30T20:00:00.000Z"}]');
SELECT teste.conferir(teste.rodadas210('n210') = '1 pronto Hambúrguer=1', '210.13 e a que estava pronta continua pronta quando a Frente de Caixa a passa adiante sem o preço');
RESET ROLE;
ROLLBACK;

-- ── 14. A comanda antiga, com linha sem uid ────────────────────────
BEGIN;
SELECT teste.loja210();
UPDATE public.pending SET items = '[{"id":6,"name":"Água","price":5,"qty":2},{"id":7,"name":"Café","price":4,"qty":1}]', total = 14 WHERE id = 'a210';
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta210($$UPDATE public.pending SET items = jsonb_set(items, '{0,qty}', '1') WHERE id = 'a210'$$) = :NAO_TIRA
  AND teste.tenta210($$UPDATE public.pending SET items = items - 1 WHERE id = 'a210'$$) = :NAO_TIRA, '210.14 a linha sem uid também não baixa nem sai');
SAVEPOINT antes;
SELECT teste.conferir((public.gravar_itens_comanda('a210', '[{"uid":"x1","id":6,"name":"Água","price":5,"qty":2},{"uid":"x2","id":7,"name":"Café","price":4,"qty":1},{"uid":"x3","id":3,"name":"Suco","price":8,"qty":1}]', '{}', 22) ->> 'houve_mescla') = 'false'
  AND teste.itens210('a210') = 'Água×2 | Café×1 | Suco×1', '210.14 o app dá uid a elas ao lançar, e o lançamento passa');
ROLLBACK TO antes;
SELECT teste.conferir((public.gravar_itens_comanda('a210', '[{"uid":"x1","id":6,"name":"Água","price":5,"qty":1},{"uid":"x3","id":3,"name":"Suco","price":8,"qty":1}]', '{}', 13) ->> 'total')::numeric = 22,
  '210.14 a lista velha com menos lança o suco e não perde nada');
ROLLBACK TO antes;
SELECT teste.conferir(teste.transferir210('a210', '[{"indice":0,"name":"Suco","price":5,"qty":1}]', 'b210', p_senha => 'senha-gil-210') = :MUDOU
  AND teste.transferir210('a210', '[{"indice":0.5,"name":"Água","price":5,"qty":1}]', 'b210', p_senha => 'senha-gil-210') = :INVALIDA, '210.14 pela posição, conferindo o nome');
SELECT teste.transferir210('a210', '[{"indice":0,"name":"Água","price":5,"qty":1},{"indice":1,"name":"Café","price":4,"qty":1}]', 'b210', p_senha => 'senha-gil-210');
SELECT teste.conferir(teste.itens210('a210') = 'Água×1' AND teste.itens210('b210') = 'Cerveja×1 | Água×1 | Café×1' AND teste.uid210('b210', 1) <> '' AND teste.rodadas210('b210') LIKE '%Água=1%', '210.14 e transfere, com uid no destino');
RESET ROLE;
ROLLBACK;

-- ── 15. Ao mesmo tempo ─────────────────────────────────────────────
-- Cada aparelho é uma conexão de verdade (dblink), na sua transação.
CREATE EXTENSION IF NOT EXISTS dblink WITH SCHEMA teste;
CREATE OR REPLACE FUNCTION teste.aparelho210(p_conexao text, p_cargo text, p_n integer) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM teste.dblink_connect(p_conexao, format('host=%s port=%s dbname=%s user=%s',
    split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port'), current_database(), current_user));
  PERFORM teste.dblink_exec(p_conexao, 'BEGIN');
  PERFORM teste.dblink_exec(p_conexao, 'SET LOCAL statement_timeout = ''15s''');
  PERFORM teste.dblink_exec(p_conexao, format('SET LOCAL "request.jwt.claims" = %L', json_build_object('sub', teste.login210(p_n), 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_cargo, 'tenant_id', 'aaaaaaaa-0000-0000-0000-000000000001'))::text));
  PERFORM teste.dblink_exec(p_conexao, 'SET LOCAL ROLE authenticated');
END $$;
CREATE OR REPLACE FUNCTION teste.mandar210(p_conexao text, p_origem text, p_itens text, p_destino text, p_nome text DEFAULT NULL, p_chave text DEFAULT NULL) RETURNS integer LANGUAGE sql AS $$
  SELECT teste.dblink_send_query(p_conexao, format('SELECT teste.transferir210(%L, %L, %L, %L, NULL, NULL, %L)', p_origem, p_itens, p_destino, p_nome, p_chave));
$$;
CREATE OR REPLACE FUNCTION teste.resposta210(p_conexao text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v text;
BEGIN
  SELECT r INTO v FROM teste.dblink_get_result(p_conexao) AS t(r text);
  PERFORM 1 FROM teste.dblink_get_result(p_conexao) AS t(r text);
  PERFORM teste.dblink_exec(p_conexao, 'COMMIT');
  PERFORM teste.dblink_disconnect(p_conexao);
  RETURN v;
END $$;
SELECT teste.loja210();

-- Cruzadas: a da 6 para a 5 com a 5 presa; a da 5 para a 6 em seguida. Travando na ordem
-- do que foi pedido, uma esperaria a outra, e o banco derrubaria uma das duas.
SELECT teste.aparelho210('segura_210', 'caixa', 2), teste.aparelho210('um_210', 'caixa', 2), teste.aparelho210('dois_210', 'caixa', 2);
SELECT teste.dblink_exec('segura_210', $$UPDATE public.pending SET mesa = '1' WHERE id = 'a210'$$);
SELECT teste.mandar210('um_210', 'b210', '[{"uid":"u3","qty":1}]', 'c210');
SELECT pg_sleep(0.3);
SELECT teste.conferir(teste.dblink_is_busy('um_210') = 0, '210.15 quem não usa a comanda presa não espera');
SELECT teste.conferir(teste.resposta210('um_210')::jsonb ->> 'transferido' = 'true', '210.15 e transfere');
INSERT INTO public.pending (id, comanda, items, total, tenant_id) VALUES ('b210', '6', '[{"uid":"u3","id":1,"name":"Cerveja","price":16.1,"qty":1},{"uid":"u7","id":2,"name":"Batata","price":20,"qty":1}]', 36.1, :A);
SELECT teste.aparelho210('um_210', 'caixa', 2);
SELECT teste.mandar210('um_210', 'b210', '[{"uid":"u3","qty":1}]', 'a210');
SELECT pg_sleep(0.3);
SELECT teste.mandar210('dois_210', 'a210', '[{"uid":"u2","qty":1}]', 'b210');
SELECT pg_sleep(0.3);
SELECT teste.conferir(teste.dblink_is_busy('um_210') = 1 AND teste.dblink_is_busy('dois_210') = 1, '210.15 as duas esperam a comanda 5');
-- A que pede a 6 primeiro não segura a 6 enquanto espera a 5: a ordem é a do id.
SELECT teste.conferir((SELECT count(*) = 1 FROM (SELECT 1 FROM public.pending WHERE id = 'b210' FOR UPDATE NOWAIT) x), '210.15 e nenhuma delas segura a 6 enquanto espera');
SELECT teste.dblink_exec('segura_210', 'COMMIT'), teste.dblink_disconnect('segura_210');
CREATE TEMP TABLE r15 AS SELECT 'um' AS quem, NULL::text AS r UNION ALL SELECT 'dois', NULL;
UPDATE r15 SET r = teste.resposta210('um_210') WHERE quem = 'um';
UPDATE r15 SET r = teste.resposta210('dois_210') WHERE quem = 'dois';
SELECT teste.conferir((SELECT bool_and(r::jsonb ->> 'transferido' = 'true') FROM r15), '210.15 as duas cruzadas terminam, uma depois da outra');
SELECT teste.conferir((SELECT sum((e ->> 'qty')::int) = 4 FROM public.pending p, jsonb_array_elements(p.items) e WHERE p.id IN ('a210', 'b210') AND e ->> 'name' = 'Cerveja')
  AND (SELECT sum((e ->> 'qty')::int) = 2 FROM public.pending p, jsonb_array_elements(p.items) e WHERE p.id IN ('a210', 'b210') AND e ->> 'name' = 'Batata')
  AND teste.itens210('a210') = 'Cerveja×4' AND teste.itens210('b210') = 'Batata×2', '210.15 e nada some nem dobra');

-- A mesma tentativa em duas conexões (a primeira resposta demorou, e a pessoa tocou de novo).
SELECT teste.aparelho210('um_210', 'caixa', 2), teste.aparelho210('dois_210', 'caixa', 2);
SELECT teste.mandar210('um_210', 'a210', '[{"uid":"u1","qty":1}]', NULL, '77', 'c2101500-0000-0000-0000-000000000001');
SELECT pg_sleep(0.3);
SELECT teste.mandar210('dois_210', 'a210', '[{"uid":"u1","qty":1}]', NULL, '77', 'c2101500-0000-0000-0000-000000000001');
SELECT pg_sleep(0.3);
SELECT teste.conferir(teste.dblink_is_busy('dois_210') = 1, '210.15 a segunda espera a primeira terminar');
SELECT teste.conferir(teste.resposta210('um_210')::jsonb ->> 'ja_feita' = 'false' AND teste.resposta210('dois_210')::jsonb ->> 'ja_feita' = 'true', '210.15 a mesma tentativa em duas conexões transfere uma vez');
SELECT teste.conferir((SELECT count(*) = 1 FROM public.pending WHERE comanda = '77' AND tenant_id = :A) AND teste.itens210('a210') = 'Cerveja×3', '210.15 numa comanda nova só');

-- Limpeza do que o bloco 15 gravou fora de transação.
DELETE FROM public.pending WHERE id LIKE '%210' OR (comanda = '77' AND tenant_id = :A);
DELETE FROM public.operator_logs WHERE operator_id LIKE '%210';
DELETE FROM public.comandas_arquivadas WHERE id LIKE '%210' OR (comanda = '77' AND tenant_id = :A);
DELETE FROM public.users WHERE id BETWEEN 21001 AND 21010;
DELETE FROM auth.users WHERE id::text LIKE 'c2100000-%';
DROP EXTENSION dblink;
DROP TABLE teste.nao_somam210;

-- ── 16. As funções por dentro ──────────────────────────────────────
SELECT teste.conferir((SELECT prosecdef AND proconfig @> ARRAY['search_path=public, auth, extensions'] FROM pg_proc WHERE oid = 'public.transferir_itens_comanda(text, jsonb, text, text, text, text, uuid)'::regprocedure)
  AND NOT (SELECT bool_or(prosecdef) FROM pg_proc WHERE oid IN ('public.comanda_garcom_nao_tira_item()'::regprocedure, 'public.so_lanca_na_comanda()'::regprocedure, 'public.gravar_itens_comanda(text, jsonb, text[], numeric)'::regprocedure)),
  '210.16 a transferência roda como dona, e a trava e o lançamento, com o login de quem grava');
SELECT teste.conferir(has_function_privilege('authenticated', 'public.transferir_itens_comanda(text, jsonb, text, text, text, text, uuid)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.transferir_itens_comanda(text, jsonb, text, text, text, text, uuid)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.comanda_garcom_nao_tira_item()', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.junta_na_transferencia(jsonb, jsonb)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.comanda_depois_da_transferencia(public.pending)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.excluir_comanda_conferida(text, jsonb, text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.excluir_comanda_conferida(text, jsonb, text)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.autorizador_pela_senha(text)', 'EXECUTE'), '210.16 quem está logado chama a transferência, e nada das peças dela');

-- ── 17. A Frente de Caixa com a lista atrasada ─────────────────────
-- O caixa sem internet, ou antes de o tempo real chegar, transfere para uma linha, ou de
-- uma linha, que o celular acabou de mexer. A lista dele chega pela gravar_itens_comanda,
-- o destino primeiro, com a quantidade que ele via. Comandas 5 (três cervejas), 6 (uma)
-- e 9 (duas): são seis no salão.
CREATE OR REPLACE FUNCTION teste.salao210() RETURNS void LANGUAGE sql AS $$
  SELECT teste.loja210();
  UPDATE public.pending SET items = '[{"uid":"u1","id":1,"name":"Cerveja","price":16.1,"qty":3}]', total = 48.3 WHERE id = 'a210';
  INSERT INTO public.pending (id, comanda, items, status, total, tenant_id)
  VALUES ('f210', '9', '[{"uid":"u9","id":1,"name":"Cerveja","price":16.1,"qty":2}]', 'open', 32.2, 'aaaaaaaa-0000-0000-0000-000000000001');
$$;
CREATE OR REPLACE FUNCTION teste.cervejas210() RETURNS numeric LANGUAGE sql AS $$
  SELECT sum((e ->> 'qty')::numeric) FROM public.pending p, jsonb_array_elements(p.items) e
   WHERE p.id IN ('a210', 'b210', 'f210') AND e ->> 'name' = 'Cerveja' AND NOT e ? 'cancelado';
$$;
-- A lista de uma linha só, como o aparelho a via.
CREATE OR REPLACE FUNCTION teste.via210(p_uid text, p_qtd numeric, p_marcas jsonb DEFAULT NULL) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_array(jsonb_build_object('uid', p_uid, 'id', 1, 'name', 'Cerveja', 'price', 16.1, 'qty', p_qtd)
    || CASE WHEN p_marcas IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('transferencias', p_marcas) END);
$$;
-- O garçom leva cervejas da 5 para a 6 pelo celular, com a senha do gerente.
CREATE OR REPLACE FUNCTION teste.celular210(p_qtd integer) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM teste.como210('garcom', 1);
  IF teste.transferir210('a210', jsonb_build_array(jsonb_build_object('uid', 'u1', 'qty', p_qtd)), 'b210', p_senha => 'senha-gil-210',
       p_chave => 'c2101700-0000-0000-0000-000000000001')::jsonb ->> 'transferido' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'o celular não transferiu';
  END IF;
  PERFORM teste.como210('caixa', 2);
END $$;
BEGIN;
SELECT teste.salao210();
SELECT teste.celular210(1);
SET LOCAL ROLE authenticated;
SAVEPOINT depois;
-- As duas da 9 para a 6, que ele via com uma: chega 1 + 2, e a que o celular pôs fica.
SELECT public.gravar_itens_comanda('b210', teste.via210('u3', 3), ARRAY['u3'], 48.3);
SELECT public.gravar_itens_comanda('f210', '[]', ARRAY['u9'], 0);
SELECT teste.conferir(teste.itens210('a210') = 'Cerveja×2' AND teste.itens210('b210') = 'Cerveja×4' AND teste.itens210('f210') IS NULL AND teste.cervejas210() = 6,
  '210.17 o caixa transfere com a lista atrasada para uma linha que o celular mexeu, e o salão continua com seis cervejas');
SELECT teste.conferir(teste.total210('b210') = 64.4 AND teste.total210('a210') = 32.2, '210.17 com a conta de cada comanda certa');
ROLLBACK TO depois;
-- Duas da 5, que ele via com três, para a 9.
SELECT public.gravar_itens_comanda('f210', teste.via210('u9', 4), ARRAY['u9'], 64.4);
SELECT public.gravar_itens_comanda('a210', teste.via210('u1', 1), ARRAY['u1'], 16.1);
SELECT teste.conferir(teste.itens210('a210') IS NULL AND teste.itens210('b210') = 'Cerveja×2' AND teste.itens210('f210') = 'Cerveja×4' AND teste.cervejas210() = 6,
  '210.17 também da linha de onde o celular tirou: nada some e nada dobra');
ROLLBACK TO depois;
-- A linha inteira da 6, que ele via com uma, para a 9.
SELECT public.gravar_itens_comanda('f210', teste.via210('u9', 3), ARRAY['u9'], 48.3);
SELECT public.gravar_itens_comanda('b210', '[]', ARRAY['u3'], 0);
SELECT teste.conferir(teste.itens210('b210') = 'Cerveja×1' AND teste.total210('b210') = 16.1 AND teste.cervejas210() = 6, '210.17 a linha que ele tirou inteira fica com a que o celular pôs');
ROLLBACK TO depois;
-- Quem já tinha visto a transferência tira a linha inteira, e ela sai.
SELECT public.gravar_itens_comanda('f210', teste.via210('u9', 4), ARRAY['u9'], 64.4);
SELECT public.gravar_itens_comanda('b210', '[]', ARRAY['u3', 'u3#c2101700-0000-0000-0000-000000000001'], 0);
SELECT teste.conferir(teste.itens210('b210') IS NULL AND teste.cervejas210() = 6, '210.17 quem já viu a transferência tira a linha inteira');
ROLLBACK TO depois;
-- Duas gravações da fila em seguida, as duas com a quantidade que o aparelho via.
SELECT public.gravar_itens_comanda('b210', teste.via210('u3', 3), ARRAY['u3'], 48.3);
SELECT public.gravar_itens_comanda('b210', teste.via210('u3', 2), ARRAY['u3'], 32.2);
SELECT teste.conferir(teste.itens210('b210') = 'Cerveja×3', '210.17 a segunda gravação da mesma fila conta a diferença uma vez só');
ROLLBACK TO depois;
RESET ROLE;
ROLLBACK;

-- Os dois tiram quase tudo da mesma linha: não desce de zero. Aparece a mais, e dá para ver.
BEGIN;
SELECT teste.salao210();
SELECT teste.celular210(2);
SET LOCAL ROLE authenticated;
SELECT public.gravar_itens_comanda('f210', teste.via210('u9', 4), ARRAY['u9'], 64.4);
SELECT public.gravar_itens_comanda('a210', teste.via210('u1', 1), ARRAY['u1'], 16.1);
SELECT teste.conferir(teste.itens210('a210') IS NULL AND teste.total210('a210') = 0 AND teste.cervejas210() = 7, '210.17 a quantidade não desce de zero: no pior caso aparece a mais, nunca some');
RESET ROLE;
ROLLBACK;

-- O lançamento do garçom na linha que foi transferida, em parte e inteira.
BEGIN;
SELECT teste.salao210();
SELECT teste.celular210(1);
SELECT teste.como210('garcom', 5); SET LOCAL ROLE authenticated;
SELECT public.gravar_itens_comanda('a210', teste.via210('u1', 4), ARRAY['u1'], 64.4);
SELECT teste.conferir(teste.itens210('a210') = 'Cerveja×3' AND teste.total210('a210') = 48.3, '210.17 a cerveja que o garçom somou com a lista velha entra, e a transferida não volta');
RESET ROLE;
ROLLBACK;
BEGIN;
SELECT teste.salao210();
UPDATE public.pending SET items = items || '[{"uid":"u2","id":2,"name":"Batata","price":20,"qty":1}]' WHERE id = 'a210';
SELECT teste.celular210(3);
SELECT teste.como210('garcom', 5); SET LOCAL ROLE authenticated;
SELECT public.gravar_itens_comanda('a210', teste.via210('u1', 4) || '[{"uid":"u2","id":2,"name":"Batata","price":20,"qty":1}]', ARRAY['u1','u2'], 84.4);
SELECT teste.conferir(teste.itens210('a210') = 'Cerveja×1 | Batata×1' AND teste.total210('a210') = 36.1, '210.17 e também quando a linha saiu inteira: volta só a que ele somou');
SELECT public.gravar_itens_comanda('a210', teste.via210('u1', 3) || '[{"uid":"u2","id":2,"name":"Batata","price":20,"qty":1}]', ARRAY['u1','u2'], 68.3);
SELECT teste.conferir(teste.itens210('a210') = 'Cerveja×1 | Batata×1', '210.17 e a lista velha de outro aparelho, depois disso, não muda nada');
RESET ROLE;
ROLLBACK;

-- A diferença é do banco: o garçom não usa a marca para baixar pela lista dos outros.
BEGIN;
SELECT teste.salao210();
SELECT teste.celular210(1);
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
-- Apagada a marca da linha, o caixa pareceria não ter visto a transferência, e perderia mais uma.
SELECT teste.conferir(teste.tenta210($$UPDATE public.pending SET items = jsonb_build_array((items -> 0) - 'transferencias') WHERE id = 'a210'$$) = '1'
  AND (SELECT items -> 0 -> 'transferencias' = '["c2101700-0000-0000-0000-000000000001"]' FROM public.pending WHERE id = 'a210'), '210.17 a marca apagada pela API volta para a linha');
SELECT teste.conferir(teste.tenta210($$UPDATE public.pending SET items = jsonb_build_array((items -> 0) || '{"transferencias":["inventada"]}') WHERE id = 'b210'$$) = '1', '210.17 a marca inventada não é recusada');
RESET ROLE;
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
SELECT public.gravar_itens_comanda('a210', (SELECT items FROM public.pending WHERE id = 'a210'), ARRAY['u1'], 32.2);
SELECT public.gravar_itens_comanda('b210', teste.via210('u3', 1), ARRAY['u3'], 16.1);
SELECT teste.conferir(teste.itens210('a210') = 'Cerveja×2' AND teste.itens210('b210') = 'Cerveja×2', '210.17 e nenhuma das duas muda a conta de ninguém');
RESET ROLE;
ROLLBACK;

-- ── 18. A exclusão que esperou o caixa ─────────────────────────────
-- O caixa cobrou a comanda 5 sem internet e saiu, e um garçom entrou no mesmo aparelho. A
-- exclusão espera na fila, com a comanda paga aparecendo aberta para o salão. O que for
-- lançado nela para o cliente seguinte não pode sair junto, sem ser cobrado.
\set CONTA_5 '''[{"uid":"u1","name":"Cerveja","price":16.1,"qty":3},{"uid":"u2","name":"Batata","price":20,"qty":1}]'''
CREATE OR REPLACE FUNCTION teste.excluir210(p_id text, p_linhas jsonb, p_chave text DEFAULT NULL) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.excluir_comanda_conferida(p_id, p_linhas, p_chave)::text;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
CREATE OR REPLACE FUNCTION teste.lancar210(p_id text, p_linha jsonb) RETURNS void LANGUAGE sql AS $$
  SELECT public.gravar_itens_comanda(p_id, p.items || p_linha, (SELECT array_agg(e ->> 'uid') FROM jsonb_array_elements(p.items) e), 0) FROM public.pending p WHERE p.id = p_id;
$$;
BEGIN;
SELECT teste.loja210();
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.excluir210('a210', :CONTA_5, 'k1') = :NAO_APAGA, '210.18 com o garçom no aparelho, a exclusão é recusada e espera');
SELECT teste.lancar210('a210', '{"uid":"p1","id":8,"name":"Picanha","price":120,"qty":1}');
RESET ROLE;
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT r ->> 'saiu' = 'false' AND r -> 'comanda' ->> 'id' = 'a210' AND (r -> 'comanda' ->> 'total')::numeric = 120 AND r #>> '{comanda,items,0,name}' = 'Picanha'
                         FROM (SELECT teste.excluir210('a210', :CONTA_5, 'k1')::jsonb AS r) x), '210.18 o caixa entra, a exclusão sobe, e a resposta traz o que sobrou');
RESET ROLE;
SELECT teste.conferir(teste.itens210('a210') = 'Picanha×1' AND teste.total210('a210') = 120 AND (SELECT status = 'open' AND comanda = '5' FROM public.pending WHERE id = 'a210'),
  '210.18 a Picanha do cliente seguinte continua na comanda, e o que foi pago sai');
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(comanda = '5' AND total = 68.3 AND jsonb_array_length(dados -> 'items') = 2 AND dados #>> '{items,0,name}' = 'Cerveja' AND (dados ->> 'total')::numeric = 68.3 AND tenant_id = :A)
                         FROM public.comandas_arquivadas WHERE id LIKE 'a210%'), '210.18 o que foi pago fica no arquivo, com a conta dele');
-- A resposta se perdeu, e a fila manda de novo: a mesma exclusão não leva o que sobrou.
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT r ->> 'saiu' = 'false' AND r #>> '{comanda,items,0,name}' = 'Picanha' FROM (SELECT teste.excluir210('a210', '[{"uid":"p1","name":"Picanha","price":120,"qty":1}]', 'k1')::jsonb AS r) x)
  AND teste.itens210('a210') = 'Picanha×1', '210.18 mandada de novo, ela não tira mais nada');
RESET ROLE;
-- Outro celular, com a comanda como era antes da conta, lança um suco.
SELECT teste.como210('garcom', 5); SET LOCAL ROLE authenticated;
SELECT public.gravar_itens_comanda('a210', '[{"uid":"u1","id":1,"name":"Cerveja","price":16.1,"qty":3},{"uid":"u2","id":2,"name":"Batata","price":20,"qty":1},{"uid":"s1","id":3,"name":"Suco","price":8,"qty":1}]', ARRAY['u1','u2'], 76.3);
RESET ROLE;
SELECT teste.conferir(teste.itens210('a210') = 'Suco×1 | Picanha×1' AND teste.total210('a210') = 128, '210.18 a lista velha lança o suco e não traz de volta o que foi pago');
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.excluir210('a210', '[{"uid":"s1","qty":1},{"uid":"p1","qty":1}]', 'k2') = '{"saiu": true, "comanda": null}', '210.18 cobrada a conta seguinte, a comanda sai inteira');
RESET ROLE;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.pending WHERE id = 'a210') AND (SELECT count(*) = 2 FROM public.comandas_arquivadas WHERE id LIKE 'a210%'), '210.18 com a cópia dela no arquivo');
ROLLBACK;

BEGIN;
SELECT teste.loja210();
SELECT teste.cozinha210();
-- Mais um hambúrguer na mesma linha, depois da conta de quatro. O pago está em três situações.
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
SELECT public.gravar_itens_comanda('a210', (SELECT jsonb_set(items, '{0,qty}', '5') FROM public.pending WHERE id = 'a210'), ARRAY['h1','s1','x1'], 182);
SELECT teste.excluir210('a210', '[{"uid":"h1","qty":4},{"uid":"s1","qty":1},{"uid":"x1","qty":2}]', 'k3');
SELECT teste.conferir(teste.itens210('a210') = 'Hambúrguer×1' AND teste.total210('a210') = 30 AND teste.rodadas210('a210') LIKE '%aguardando Hambúrguer=1%' AND teste.rodadas210('a210') NOT LIKE '%pronto Hambúrguer%',
  '210.18 da linha que cresceu fica a diferença, e a cozinha ainda a tem para fazer');
RESET ROLE;
ROLLBACK;

BEGIN;
SELECT teste.loja210();
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT teste.lancar210('c210', '{"uid":"p1","id":7,"name":"Café","price":5,"qty":1}');
SELECT teste.transferir210('a210', '[{"uid":"u1","qty":1}]', 'b210', p_senha => 'senha-gil-210');
RESET ROLE;
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
SELECT teste.excluir210('c210', '[{"uid":"u4","qty":1},{"uid":"u5","qty":1,"cancelado":true}]', 'k4');
SELECT teste.conferir(teste.itens210('c210') = 'Café×1' AND (SELECT dados #>> '{items,1,autorizadoPor}' = 'Gil Gerente' AND total = 8 FROM public.comandas_arquivadas WHERE id LIKE 'c210%'),
  '210.18 o item cancelado sai com a conta dele, e quem autorizou continua no arquivo');
SELECT teste.excluir210('b210', '[{"uid":"u3","qty":1}]', 'k5');
SELECT teste.conferir(teste.itens210('b210') = 'Cerveja×1', '210.18 a cerveja que o celular transferiu para a comanda depois da conta também fica');
-- Quem esvaziou a comanda sem internet (a Frente de Caixa transferiu tudo) não conhece linha nenhuma nela.
SELECT public.gravar_itens_comanda('a210', '[]', ARRAY['u1','u2'], 0);
RESET ROLE;
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT teste.lancar210('a210', '{"uid":"p2","id":7,"name":"Café","price":5,"qty":1}');
RESET ROLE;
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
SELECT teste.excluir210('a210', '[]', 'k6');
SELECT teste.conferir(teste.itens210('a210') = 'Café×1' AND NOT EXISTS (SELECT 1 FROM public.comandas_arquivadas WHERE id LIKE 'a210%'), '210.18 a comanda que o caixa esvaziou e recebeu um café continua aberta com ele');
SELECT teste.conferir(teste.excluir210('b210', '[{"uid":"u3","qty":2}]', 'k7') = '{"saiu": true, "comanda": null}', '210.18 sem nada a mais, a comanda sai como sempre');
RESET ROLE;
-- A comanda antiga, com linha sem uid: conhecida pelo nome e pelo preço, também depois de ganhar uid.
UPDATE public.pending SET items = '[{"id":6,"name":"Água","price":5,"qty":2}]', total = 10 WHERE id = 'a210';
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT public.gravar_itens_comanda('a210', '[{"uid":"x1","id":6,"name":"Água","price":5,"qty":2},{"uid":"x2","id":3,"name":"Suco","price":8,"qty":1}]', '{}', 18);
RESET ROLE;
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
SELECT teste.excluir210('a210', '[{"name":"Água","price":5,"qty":2}]', 'k8');
SELECT teste.conferir(teste.itens210('a210') = 'Suco×1', '210.18 na comanda antiga, a linha sem uid sai pelo nome e pelo preço');
RESET ROLE;
ROLLBACK;

-- Quem pagou leva os dados dele (ajuste 2 da revisão): a conta seguinte não vai para o fiado
-- nem para a nota do cliente de antes, e a comanda não aparece como quem ainda espera a conta.
CREATE OR REPLACE FUNCTION teste.conta_de_maria210() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.clientes (id, nome, tenant_id) VALUES ('c2100000-0000-0000-0001-000000000001', 'Maria', 'aaaaaaaa-0000-0000-0000-000000000001');
  UPDATE public.pending SET cliente_id = 'c2100000-0000-0000-0001-000000000001', cliente_nome = 'Maria', note = 'aniversário' WHERE id IN ('a210', 'c210');
$$;
CREATE OR REPLACE FUNCTION teste.conta_pedida210(p_id text) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(COALESCE(desfecho, 'esperando'), ' | ' ORDER BY pedido_em, id) FROM public.pedidos_de_conta WHERE comanda_id = p_id AND tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001';
$$;
BEGIN;
SELECT teste.loja210();
SELECT teste.conta_de_maria210();
-- O pedido de conta de outro estabelecimento, com o mesmo id de comanda.
INSERT INTO public.pedidos_de_conta (tenant_id, comanda_id, pedido_por) VALUES (:B, 'a210', 'Bia');
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SAVEPOINT aberta;
SELECT public.pedir_conta('a210');
SELECT teste.lancar210('a210', '{"uid":"p1","id":8,"name":"Picanha","price":120,"qty":1}');
RESET ROLE;
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT r ->> 'saiu' = 'false' AND r #>> '{comanda,items,0,name}' = 'Picanha' AND r -> 'comanda' -> 'cliente_id' = 'null' AND r -> 'comanda' -> 'cliente_nome' = 'null'
                         FROM (SELECT teste.excluir210('a210', :CONTA_5, 'c1')::jsonb AS r) x), '210.18 a comanda que sobra volta para a tela sem o cliente que já pagou');
RESET ROLE;
SELECT teste.conferir((SELECT cliente_id IS NULL AND cliente_nome IS NULL AND comanda = '5' AND mesa = '1' AND apelido = 'João' AND note = 'aniversário' FROM public.pending WHERE id = 'a210'),
  '210.18 e fica no banco sem ele, com a mesa, o apelido e a nota, que são da comanda');
SELECT teste.conferir((SELECT dados ->> 'cliente_nome' = 'Maria' AND dados ->> 'cliente_id' = 'c2100000-0000-0000-0001-000000000001' FROM public.comandas_arquivadas WHERE id LIKE 'a210%'), '210.18 a cópia no arquivo guarda de quem era a conta');
SELECT teste.conferir(teste.conta_pedida210('a210') = 'comanda_fechada', '210.18 o pedido de conta de quem pagou termina junto');
SELECT teste.conferir((SELECT encerrado_em IS NULL FROM public.pedidos_de_conta WHERE comanda_id = 'a210' AND tenant_id = :B), '210.18 e o de outro estabelecimento não é tocado');
ROLLBACK TO aberta;
-- O cliente seguinte já pediu a conta dele antes de a exclusão subir: o pedido conta a Picanha, e continua esperando.
SELECT teste.lancar210('a210', '{"uid":"p1","id":8,"name":"Picanha","price":120,"qty":1}');
SELECT public.pedir_conta('a210');
RESET ROLE;
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
SELECT teste.excluir210('a210', :CONTA_5, 'c2');
SELECT teste.conferir(teste.itens210('a210') = 'Picanha×1' AND teste.conta_pedida210('a210') = 'esperando', '210.18 o pedido de conta feito depois, para o que ficou, continua esperando');
RESET ROLE;
ROLLBACK TO aberta;
-- Na linha que cresceu: antes da conta o pedido tinha três cervejas, e depois, quatro.
SELECT public.pedir_conta('a210');
SELECT public.gravar_itens_comanda('a210', (SELECT jsonb_set(items, '{0,qty}', '4') FROM public.pending WHERE id = 'a210'), ARRAY['u1','u2'], 84.4);
SAVEPOINT cresceu;
RESET ROLE;
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
SELECT teste.excluir210('a210', :CONTA_5, 'c3');
SELECT teste.conferir(teste.itens210('a210') = 'Cerveja×1' AND teste.conta_pedida210('a210') = 'comanda_fechada', '210.18 na linha que cresceu, o pedido feito antes da conta termina');
RESET ROLE;
ROLLBACK TO cresceu;
SELECT public.encerrar_pedido_de_conta((SELECT id FROM public.pedidos_de_conta WHERE comanda_id = 'a210' AND encerrado_em IS NULL), 'cancelado');
SELECT public.pedir_conta('a210');
RESET ROLE;
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
SELECT teste.excluir210('a210', :CONTA_5, 'c4');
SELECT teste.conferir(teste.itens210('a210') = 'Cerveja×1' AND teste.conta_pedida210('a210') LIKE '%esperando%', '210.18 e o feito depois, que conta a cerveja a mais, não');
RESET ROLE;
ROLLBACK TO aberta;
-- A comanda que a Frente de Caixa esvaziou transferindo, e a de onde só saiu item cancelado: ninguém pagou nada.
SELECT teste.lancar210('c210', '{"uid":"p2","id":7,"name":"Café","price":5,"qty":1}');
SELECT public.pedir_conta('c210');
RESET ROLE;
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
SELECT teste.excluir210('c210', '[{"uid":"u5","qty":1,"cancelado":true}]', 'c5');
SELECT teste.excluir210('a210', '[]', 'c6');
SELECT teste.conferir((SELECT bool_and(cliente_nome = 'Maria' AND cliente_id IS NOT NULL) AND count(*) = 2 FROM public.pending WHERE id IN ('a210', 'c210')) AND teste.conta_pedida210('c210') = 'esperando',
  '210.18 sem conta paga, o cliente e o pedido de conta continuam na comanda');
-- A linha cancelada guarda o motivo e quem autorizou, e "nada cancelado sai da lista" (20270209). Só ela, sem
-- conta paga nenhuma, não sai por aqui (ajuste 3), nem na segunda vez.
SELECT teste.conferir(teste.itens210('c210') = 'Suco×1 | Pizza×1 cancelada | Café×1' AND NOT EXISTS (SELECT 1 FROM public.comandas_arquivadas WHERE id LIKE 'c210%'),
  '210.18 a linha cancelada não sai sozinha: fica na comanda, e nada vai para o arquivo');
SELECT teste.conferir((SELECT r ->> 'saiu' = 'false' AND r #>> '{comanda,items,1,autorizadoPor}' = 'Gil Gerente' AND r #>> '{comanda,cliente_nome}' = 'Maria'
                         FROM (SELECT teste.excluir210('c210', '[{"uid":"u5","qty":1,"cancelado":true}]', 'c5')::jsonb AS r) x)
  AND teste.itens210('c210') = 'Suco×1 | Pizza×1 cancelada | Café×1', '210.18 e a resposta traz a comanda como ela está');
SELECT teste.conferir(teste.excluir210('c210', '[{"uid":"nenhuma","qty":1}]', 'c7')::jsonb ->> 'saiu' = 'false' AND teste.itens210('c210') = 'Suco×1 | Pizza×1 cancelada | Café×1',
  '210.18 a exclusão que não conhecia nada do que está lá não muda nada');
-- Com a conta paga ela vai junto, para o arquivo, como sempre.
SELECT teste.excluir210('c210', '[{"uid":"u4","qty":1},{"uid":"u5","qty":1,"cancelado":true}]', 'c8');
SELECT teste.conferir(teste.itens210('c210') = 'Café×1', '210.18 com a conta paga ela vai junto');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(total = 8 AND dados #>> '{items,1,autorizadoPor}' = 'Gil Gerente') FROM public.comandas_arquivadas WHERE id LIKE 'c210%'), '210.18 para o arquivo, com quem autorizou');
ROLLBACK;

-- A comanda vazia, só com canceladas, ainda sai: pelo apagar direto e pela exclusão que esperou, também com o garçom.
BEGIN;
SELECT teste.loja210();
UPDATE public.pending SET items = '[{"uid":"u5","id":4,"name":"Pizza","price":50,"qty":1,"cancelado":true,"autorizadoPor":"Gil Gerente"}]', total = 0 WHERE id = 'c210';
SAVEPOINT vazia;
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta210($$DELETE FROM public.pending WHERE id = 'c210'$$) = '1', '210.18 a comanda só com canceladas o garçom ainda apaga direto');
ROLLBACK TO vazia;
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.excluir210('c210', '[]', 'v1') = '{"saiu": true, "comanda": null}', '210.18 e pela exclusão que esperou, mesmo sem conhecer a cancelada');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(dados #>> '{items,0,autorizadoPor}' = 'Gil Gerente') FROM public.comandas_arquivadas WHERE id LIKE 'c210%'), '210.18 com a cancelada na cópia do arquivo');
ROLLBACK TO vazia;
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.excluir210('c210', '[{"uid":"u5","qty":1,"cancelado":true}]', 'v2') = '{"saiu": true, "comanda": null}', '210.18 e o caixa também');
RESET ROLE;
ROLLBACK;

-- As recusas.
BEGIN;
SELECT teste.loja210();
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.excluir210('v210', '[]', 'k9') = '{"saiu": true, "comanda": null}', '210.18 a comanda vazia o garçom ainda apaga');
RESET ROLE;
SELECT teste.como210('qualquer', 1); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.excluir210('a210', :CONTA_5, 'k9') = :NAO_APAGA, '210.18 o cargo que o banco não conhece não apaga');
RESET ROLE;
SELECT teste.como210('gerente', 9, :B); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.excluir210('a210', :CONTA_5, 'k9') = '{"saiu": false, "comanda": null}' AND teste.excluir210('nao-existe', '[]', 'k9') = '{"saiu": false, "comanda": null}',
  '210.18 a comanda de outro estabelecimento é a que não existe');
RESET ROLE;
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.excluir210('dlv_210', '[]', 'k9') LIKE '22023 %' AND teste.excluir210('a210', NULL, 'k9') LIKE '22023 %' AND teste.excluir210('a210', '{}', 'k9') LIKE '22023 %', '210.18 a do delivery e a lista torta são recusadas');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(teste.excluir210('a210', :CONTA_5, 'k9') LIKE '42501 permission denied%', '210.18 o visitante sem login não chama a função');
RESET ROLE;
INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias) VALUES (:A, 'cancelado', current_date + 30, 3)
ON CONFLICT (tenant_id) DO UPDATE SET status = 'cancelado';
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.excluir210('a210', :CONTA_5, 'k9') = '42501 O estabelecimento está bloqueado pela mensalidade.', '210.18 com a mensalidade em atraso, a fila espera');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1 FROM public.pending WHERE id = 'a210') AND teste.itens210('dlv_210') = 'Marmita×2', '210.18 e nada mudou');
ROLLBACK;

-- ── 19. A gravação que esperou o caixa na fila ─────────────────────
-- Os passos do achado (ajuste 3). Sem internet, no mesmo aparelho, o caixa passa a Batata inteira da 5 para a 6 e
-- depois 1 Cerveja da 6 para a 5, que junta na linha dela. Ele sai, e um garçom entra: as quatro gravações sobem
-- com o login do garçom, e as duas que tiram linha inteira param. Quando o caixa volta, o app relê a comanda e manda
-- só o que elas tiraram (gravacaoQueEsperou.js, com o caminho inteiro em exclusaoQueEsperou.test.jsx).
BEGIN;
SELECT teste.loja210();
SELECT teste.como210('garcom', 1); SET LOCAL ROLE authenticated;
SELECT public.gravar_itens_comanda('b210', '[{"uid":"u3","id":1,"name":"Cerveja","price":16.1,"qty":1},{"uid":"b9","id":2,"name":"Batata","price":20,"qty":1}]', ARRAY['u3'], 36.1);
SELECT teste.conferir(teste.tenta210($$SELECT public.gravar_itens_comanda('a210', '[{"uid":"u1","id":1,"name":"Cerveja","price":16.1,"qty":3}]', ARRAY['u1','u2'], 48.3)$$) = :NAO_TIRA, '210.19 a que tira a batata da 5 espera o caixa');
SELECT public.gravar_itens_comanda('a210', '[{"uid":"u1","id":1,"name":"Cerveja","price":16.1,"qty":4}]', ARRAY['u1'], 64.4);
SELECT teste.conferir(teste.tenta210($$SELECT public.gravar_itens_comanda('b210', '[{"uid":"b9","id":2,"name":"Batata","price":20,"qty":1}]', ARRAY['u3','b9'], 20)$$) = :NAO_TIRA, '210.19 a que tira a cerveja da 6 também');
RESET ROLE;
SELECT teste.conferir(teste.itens210('a210') = 'Cerveja×4 | Batata×1' AND teste.itens210('b210') = 'Cerveja×1 | Batata×1', '210.19 as que põem já subiram: enquanto espera, o que mudou de comanda aparece nas duas');
SELECT teste.como210('caixa', 2); SET LOCAL ROLE authenticated;
SAVEPOINT voltou;
-- Como subia antes: a lista guardada, de antes da cerveja que entrou.
SELECT public.gravar_itens_comanda('a210', '[{"uid":"u1","id":1,"name":"Cerveja","price":16.1,"qty":3}]', ARRAY['u1','u2'], 48.3);
SELECT teste.conferir(teste.itens210('a210') = 'Cerveja×3', '210.19 com a lista guardada, a cerveja sumia do salão (o defeito)');
ROLLBACK TO voltou;
-- Como sobe agora: a comanda relida, sem o que a gravação tirou, e dizendo ao banco que a conhece.
SELECT public.gravar_itens_comanda(p.id, (SELECT jsonb_agg(e) FROM jsonb_array_elements(p.items) e WHERE e ->> 'uid' <> 'u2'), (SELECT array_agg(e ->> 'uid') FROM jsonb_array_elements(p.items) e), 64.4) FROM public.pending p WHERE p.id = 'a210';
SELECT public.gravar_itens_comanda(p.id, (SELECT jsonb_agg(e) FROM jsonb_array_elements(p.items) e WHERE e ->> 'uid' <> 'u3'), (SELECT array_agg(e ->> 'uid') FROM jsonb_array_elements(p.items) e), 20) FROM public.pending p WHERE p.id = 'b210';
SELECT teste.conferir(teste.itens210('a210') = 'Cerveja×4' AND teste.total210('a210') = 64.4 AND teste.itens210('b210') = 'Batata×1' AND teste.total210('b210') = 20,
  '210.19 refeita sobre a comanda de agora, cada item fica numa comanda só, com a quantidade certa');
RESET ROLE;
ROLLBACK;
