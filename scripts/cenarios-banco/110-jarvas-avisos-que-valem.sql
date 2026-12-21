-- Cenários da 20270219 (rodada 219): avisos do Jarvas que valem a pena.
--
-- O DEFEITO (M-3 do raio-x): os alertas imediatos de estoque rodam no aparelho
-- de quem vende, e a única regra de INSERT em jarvas_insights é a da gerência.
-- Quando quem vende é o caixa, o banco recusava e o alerta sumia. E nada no
-- banco impedia dois avisos abertos da mesma situação (M-2).
--
-- O que se confere aqui:
--   1. o caixa e o garçom gravam o alerta imediato pela função (o defeito),
--      com o texto montado no banco e o nome de quem vendeu tirado do login; o
--      INSERT livre continua recusado para eles;
--   2. só o que controla estoque gera aviso (produto com entrada ou contagem,
--      subproduto marcado), e o banco confere o saldo antes de avisar;
--   3. repetição: o aberto não duplica, o executado segura 24 horas, e depois
--      disso a mesma situação volta uma vez;
--   4. recusas: outro estabelecimento, tipo desconhecido, texto mandado pelo
--      aparelho, cadastro inativo, login sem cadastro, cargo desconhecido,
--      visitante e quantidade estranha;
--   5. o alerta sistêmico nomeia e conta só os itens do próprio estabelecimento;
--   6. o índice único: um aberto por chave em cada estabelecimento;
--   7. a migration fecha as cópias abertas repetidas de hoje, mantendo a mais
--      recente com a chave estável, e aplicar de novo não muda nada;
--   8. a leitura do que controla estoque, por estabelecimento e cargo;
--   9. os dois status novos do Jarvas;
--  10. o ajuste da revisão de segurança: a mensalidade bloqueada não grava nem
--      lê produto (S-1); a baixa recusada, que o banco não confere, não deixa o
--      aviso inventado ocupar a chave do verdadeiro e tem limite por hora (B-1);
--      e o segundo ajuste da revisão: o relato que passa do limite entra no
--      aviso agrupado da loja em vez de sumir (10c e 10d), e a venda sem
--      estoque, que o banco confere só pelo saldo zerado, também vale por
--      pessoa (10e); e o terceiro ajuste: no agrupado, cada relato entra com o
--      item e a quantidade, o descarte segura só quem passou do próprio limite,
--      e os itens de cada pessoa nele contam no limite dela (10c, 10d e 10f);
--      e o quarto: o limite de cada pessoa no agrupado conta pela hora em que
--      cada item entrou, e não pela hora em que o agrupado nasceu (10g), e a
--      mesma pessoa com mais um item não aparece como "também relatado por"
--      ela mesma (10d e 10f).
-- A 20270219 aplicar duas vezes é conferido no bloco 7 e no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set CARLA '''c1100000-0000-0000-0000-00000000000a'''
\set GIL '''c1100000-0000-0000-0000-00000000000b'''
\set GABI '''c1100000-0000-0000-0000-00000000000c'''
\set IVO '''c1100000-0000-0000-0000-00000000000d'''
\set BIA '''c1100000-0000-0000-0000-00000000000e'''
\set BETO '''c1100000-0000-0000-0000-00000000000f'''
\set MOLHO '''5a110000-0000-0000-0000-000000000001'''
\set BATATA '''5a110000-0000-0000-0000-000000000002'''

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como_funcionario110(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa110(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- O alerta como quem está logado: o que a função devolveu, ou a recusa.
CREATE OR REPLACE FUNCTION teste.alerta110(p_tipo text, p_dados jsonb) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.jarvas_registrar_alerta_estoque(p_tipo, p_dados);
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- Quantos avisos de uma chave num estabelecimento (como dono, sem RLS), e
-- quantos abertos.
CREATE OR REPLACE FUNCTION teste.avisos110(p_tenant uuid, p_chave text) RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT count(*)::integer FROM public.jarvas_insights WHERE tenant_id = p_tenant AND origem ->> 'chave' = p_chave;
$$;
CREATE OR REPLACE FUNCTION teste.abertos110(p_tenant uuid, p_chave text) RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT count(*)::integer FROM public.jarvas_insights WHERE tenant_id = p_tenant AND origem ->> 'chave' = p_chave AND status IN ('novo', 'lido');
$$;
CREATE OR REPLACE FUNCTION teste.aviso110(p_tenant uuid, p_chave text) RETURNS public.jarvas_insights LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT * FROM public.jarvas_insights WHERE tenant_id = p_tenant AND origem ->> 'chave' = p_chave ORDER BY created_at DESC LIMIT 1;
$$;
GRANT EXECUTE ON FUNCTION teste.como_funcionario110(text, uuid, uuid), teste.recusa110(text), teste.alerta110(text, jsonb),
  teste.avisos110(uuid, text), teste.abertos110(uuid, text), teste.aviso110(uuid, text) TO anon, authenticated;

-- Loja A: Carla (caixa), Gil (gerente), Gabi (garçom), Ivo (caixa inativo).
-- Loja B: Bia (caixa) e Beto (gerente).
-- Produtos da loja A: Chopp 110 (contado, saldo 0), Prato 110 (nunca contado,
-- saldo 0, a linha que a venda cria), Água 110 (entrada de nota, saldo 3 com
-- mínimo 5). Loja B: Produto B 110. Subprodutos da loja A: Molho 110 (controla
-- estoque, saldo 0) e Batata 110 (não controla).
CREATE OR REPLACE FUNCTION teste.dados110() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email) VALUES
    ('c1100000-0000-0000-0000-00000000000a', 'caixa110@loja.test'),
    ('c1100000-0000-0000-0000-00000000000b', 'gerente110@loja.test'),
    ('c1100000-0000-0000-0000-00000000000c', 'garcom110@loja.test'),
    ('c1100000-0000-0000-0000-00000000000d', 'inativo110@loja.test'),
    ('c1100000-0000-0000-0000-00000000000e', 'caixab110@loja.test'),
    ('c1100000-0000-0000-0000-00000000000f', 'gerenteb110@loja.test');
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id) VALUES
    (11001, 'Carla do Caixa 110', 'carla110', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1100000-0000-0000-0000-00000000000a'),
    (11002, 'Gil Gerente 110', 'gil110', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1100000-0000-0000-0000-00000000000b'),
    (11003, 'Gabi Garçom 110', 'gabi110', 'garcom', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1100000-0000-0000-0000-00000000000c'),
    (11004, 'Ivo Inativo 110', 'ivo110', 'caixa', false, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1100000-0000-0000-0000-00000000000d'),
    (11005, 'Bia do Caixa B 110', 'bia110', 'caixa', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1100000-0000-0000-0000-00000000000e'),
    (11006, 'Beto Gerente B 110', 'beto110', 'gerente', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1100000-0000-0000-0000-00000000000f');
  INSERT INTO public.products (id, name, price, category, tenant_id) VALUES
    (11001, 'Chopp 110', 12, 'Bebidas', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (11002, 'Prato 110', 40, 'Pratos', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (11003, 'Água 110', 5, 'Bebidas', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (11004, 'Produto B 110', 9, 'Bebidas', 'bbbbbbbb-0000-0000-0000-000000000002');
  INSERT INTO public.estoque (produto_id, quantidade, minimo, tenant_id) VALUES
    (11001, 0, 10, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (11002, 0, 10, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (11003, 3, 5, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (11004, 0, 10, 'bbbbbbbb-0000-0000-0000-000000000002');
  INSERT INTO public.estoque_ajustes (tenant_id, produto_id, produto_nome, modo, quantidade, saldo_antes, saldo_depois, ajustado_por, autorizado_por) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000001', 11001, 'Chopp 110', 'saldo', 4, 0, 4, 'Gil Gerente 110', 'Gil Gerente 110'),
    ('bbbbbbbb-0000-0000-0000-000000000002', 11004, 'Produto B 110', 'saldo', 4, 0, 4, 'Beto Gerente B 110', 'Beto Gerente B 110');
  INSERT INTO public.estoque_entradas (product_id, quantidade, tenant_id) VALUES
    (11003, 3, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.subprodutos (id, nome, controla_estoque, tenant_id) VALUES
    ('5a110000-0000-0000-0000-000000000001', 'Molho 110', true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('5a110000-0000-0000-0000-000000000002', 'Batata 110', false, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.estoque_subprodutos (subproduto_id, quantidade, minimo, tenant_id) VALUES
    ('5a110000-0000-0000-0000-000000000001', 0, 2, 'aaaaaaaa-0000-0000-0000-000000000001');
$$;
GRANT EXECUTE ON FUNCTION teste.dados110() TO anon, authenticated;

-- 1. O defeito: o caixa grava o alerta imediato.
BEGIN;
SELECT teste.dados110();
SELECT teste.como_funcionario110('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.alerta110('oversell', '{"produto_id": 11001, "vendido": 3, "disponivel": 1}') = 'gravado',
  '1. o caixa grava o alerta de venda sem estoque (o defeito: antes o banco recusava)');
SELECT teste.conferir((teste.aviso110(:A, 'estoque:oversell:produto:11001')).titulo = 'Venda sem estoque: Chopp 110',
  '1. o título é montado no banco com o nome do produto');
SELECT teste.conferir((teste.aviso110(:A, 'estoque:oversell:produto:11001')).descricao
                      = 'Uma venda baixou 3 de Chopp 110, mas o estoque tinha só 1. O saldo foi zerado e a diferença não existe no sistema, confira a contagem e a reposição. Venda registrada por Carla do Caixa 110.',
  '1. a descrição diz quanto e quem vendeu, com o nome tirado do login');
SELECT teste.conferir((SELECT count(*) FROM public.jarvas_insights WHERE origem ->> 'chave' = 'estoque:oversell:produto:11001') = 1,
  '1. o caixa lê o aviso operacional que acabou de nascer');
SELECT teste.conferir((teste.aviso110(:A, 'estoque:oversell:produto:11001')).tenant_id = :A
                      AND (teste.aviso110(:A, 'estoque:oversell:produto:11001')).visibilidade = 'operacional'
                      AND (teste.aviso110(:A, 'estoque:oversell:produto:11001')).status = 'novo',
  '1. no estabelecimento de quem vendeu, operacional e novo');
SELECT teste.conferir(teste.recusa110($$INSERT INTO public.jarvas_insights (tipo, modulo, titulo, descricao, origem) VALUES ('alerta', 'estoque', 'Inventado', 'x', '{"chave": "estoque:inventado"}')$$) LIKE '42501%',
  '1. o INSERT livre na tabela continua recusado para o caixa');
SELECT teste.como_funcionario110('garcom', :A, :GABI);
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"subproduto_id": "5a110000-0000-0000-0000-000000000001", "quantidade": 0.5, "erro": "new row violates row-level security policy"}') = 'gravado',
  '1. o garçom grava o alerta de baixa recusada do subproduto');
SELECT teste.conferir((teste.aviso110(:A, 'estoque:baixa-falhou:subproduto:5a110000-0000-0000-0000-000000000001')).descricao LIKE 'Uma venda saiu com 0,5 de Molho 110,%Venda registrada por Gabi Garçom 110.'
                      AND (teste.aviso110(:A, 'estoque:baixa-falhou:subproduto:5a110000-0000-0000-0000-000000000001')).descricao NOT LIKE '%row-level%',
  '1. o número sai com vírgula, e o erro técnico não vai para o texto');
SELECT teste.conferir((teste.aviso110(:A, 'estoque:baixa-falhou:subproduto:5a110000-0000-0000-0000-000000000001')).origem -> 'dados' ->> 'erro' = 'new row violates row-level security policy',
  '1. o erro técnico fica só no diagnóstico');
ROLLBACK;

-- 2. Só o que controla estoque, e o banco confere o saldo.
BEGIN;
SELECT teste.dados110();
SELECT teste.como_funcionario110('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.alerta110('oversell', '{"produto_id": 11002, "vendido": 1, "disponivel": 0}') = 'nao_controlado',
  '2. o prato que nunca teve entrada nem contagem não vira venda sem estoque');
SELECT teste.conferir(teste.alerta110('minimo', '{"produto_id": 11002}') = 'nao_controlado',
  '2. nem estoque no mínimo');
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"subproduto_id": "5a110000-0000-0000-0000-000000000002", "quantidade": 1}') = 'nao_controlado',
  '2. o subproduto que não controla estoque não vira baixa recusada');
SELECT teste.conferir(teste.avisos110(:A, 'estoque:oversell:produto:11002') + teste.avisos110(:A, 'estoque:minimo:produto:11002') = 0,
  '2. e nada foi gravado');
SELECT teste.conferir(teste.alerta110('minimo', '{"produto_id": 11003}') = 'gravado',
  '2. a água com entrada de nota, abaixo do mínimo, vira estoque baixo');
SELECT teste.conferir((teste.aviso110(:A, 'estoque:minimo:produto:11003')).titulo = 'Estoque baixo: Água 110 (3 de 5)'
                      AND (teste.aviso110(:A, 'estoque:minimo:produto:11003')).severidade = 'warning',
  '2. com o saldo e o mínimo lidos do banco');
SELECT teste.conferir(teste.alerta110('minimo', '{"produto_id": 11001}') = 'gravado'
                      AND (teste.aviso110(:A, 'estoque:minimo:produto:11001')).titulo = 'Sem estoque: Chopp 110'
                      AND (teste.aviso110(:A, 'estoque:minimo:produto:11001')).severidade = 'danger',
  '2. o chopp contado e zerado vira sem estoque, o mesmo nome do aviso do motor e da tela de Estoque (A-2 da revisão de segurança)');
-- Alguém repôs no banco depois da venda: o aparelho com o número velho não
-- consegue mais gravar o aviso.
RESET ROLE;
UPDATE public.estoque SET quantidade = 20 WHERE produto_id = 11003;
UPDATE public.estoque SET quantidade = 2 WHERE produto_id = 11001;
DELETE FROM public.jarvas_insights WHERE origem ->> 'chave' = 'estoque:minimo:produto:11003';
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.alerta110('minimo', '{"produto_id": 11003}') = 'fora_do_minimo',
  '2. com o saldo acima do mínimo no banco, o aparelho não consegue gravar estoque baixo');
SELECT teste.conferir(teste.alerta110('oversell', '{"produto_id": 11001, "vendido": 3, "disponivel": 1}') = 'sem_falta',
  '2. com saldo no banco, não houve venda sem estoque');
SELECT teste.conferir(teste.alerta110('oversell', '{"produto_id": 11001, "vendido": 1, "disponivel": 1}') = 'sem_falta',
  '2. vender o que havia não é venda sem estoque');
ROLLBACK;

-- 3. Repetição: um aberto por situação, e o executado segura 24 horas.
BEGIN;
SELECT teste.dados110();
SELECT teste.como_funcionario110('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.alerta110('oversell', '{"produto_id": 11001, "vendido": 3, "disponivel": 1}') = 'gravado', '3. primeira venda sem estoque');
SELECT teste.conferir(teste.alerta110('oversell', '{"produto_id": 11001, "vendido": 2, "disponivel": 0}') = 'ja_aberto', '3. a segunda, com o aviso aberto, não duplica');
SELECT teste.conferir(teste.avisos110(:A, 'estoque:oversell:produto:11001') = 1, '3. continua um aviso só');
SELECT teste.como_funcionario110('gerente', :A, :GIL);
UPDATE public.jarvas_insights SET status = 'executado', status_por = 'gil110', status_em = now()
 WHERE origem ->> 'chave' = 'estoque:oversell:produto:11001';
SELECT teste.como_funcionario110('caixa', :A, :CARLA);
SELECT teste.conferir(teste.alerta110('oversell', '{"produto_id": 11001, "vendido": 1, "disponivel": 0}') = 'segurado',
  '3. o gerente clicou na ação: a próxima venda sem estoque do mesmo produto não traz o aviso de volta (o defeito M-2)');
SELECT teste.conferir(teste.avisos110(:A, 'estoque:oversell:produto:11001') = 1, '3. e nada foi gravado');
RESET ROLE;
UPDATE public.jarvas_insights SET status_em = now() - interval '25 hours' WHERE origem ->> 'chave' = 'estoque:oversell:produto:11001';
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.alerta110('oversell', '{"produto_id": 11001, "vendido": 1, "disponivel": 0}') = 'gravado',
  '3. passadas 24 horas, uma venda nova sem estoque é notícia de novo');
SELECT teste.conferir(teste.avisos110(:A, 'estoque:oversell:produto:11001') = 2 AND teste.abertos110(:A, 'estoque:oversell:produto:11001') = 1,
  '3. dois avisos na história, um aberto');
ROLLBACK;

-- 4. Recusas.
BEGIN;
SELECT teste.dados110();
SELECT teste.como_funcionario110('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.alerta110('oversell', '{"produto_id": 11004, "vendido": 3, "disponivel": 1}') = 'item_desconhecido',
  '4. produto de outro estabelecimento responde como o que não existe');
SELECT teste.conferir(teste.alerta110('oversell', '{"produto_id": 99999110, "vendido": 3, "disponivel": 1}') = 'item_desconhecido',
  '4. produto que não existe');
SELECT teste.conferir(teste.avisos110(:B, 'estoque:oversell:produto:11004') = 0, '4. e nada nasceu na loja B');
SELECT teste.conferir(teste.alerta110('ruptura_inventada', '{"produto_id": 11001}') LIKE '22023%', '4. tipo desconhecido é recusado');
SELECT teste.conferir(teste.alerta110('minimo', '{}') LIKE '22023%', '4. sem produto é recusado');
SELECT teste.conferir(teste.alerta110('minimo', '{"produto_id": "11001; drop"}') LIKE '22023%', '4. id que não é número é recusado');
SELECT teste.conferir(teste.alerta110('oversell', '{"produto_id": 11001, "vendido": "muito", "disponivel": 1}') LIKE '22023%',
  '4. quantidade que não é número é recusada');
SELECT teste.conferir(teste.alerta110('oversell', '{"produto_id": 11001, "vendido": -3, "disponivel": 1}') LIKE '22023%',
  '4. quantidade negativa é recusada');
SELECT teste.conferir(teste.alerta110('baixa_sistemica', '{"itens": [{"produto_id": 11001, "quantidade": 1}, {"produto_id": 11003, "quantidade": 1}]}') LIKE '22023%',
  '4. falha sistêmica com menos de três itens é recusada');
SELECT teste.conferir(teste.alerta110('oversell', '{"produto_id": 11001, "vendido": 3, "disponivel": 1, "titulo": "Feche a loja"}') = 'gravado'
                      AND (teste.aviso110(:A, 'estoque:oversell:produto:11001')).titulo = 'Venda sem estoque: Chopp 110',
  '4. texto mandado pelo aparelho é ignorado: o título é sempre o do banco');
SELECT teste.como_funcionario110('caixa', :A, :IVO);
SELECT teste.conferir(teste.alerta110('minimo', '{"produto_id": 11003}') LIKE '42501%', '4. cadastro inativo é recusado');
SELECT teste.como_funcionario110('caixa', :A, '9e110000-0000-0000-0000-000000000099');
SELECT teste.conferir(teste.alerta110('minimo', '{"produto_id": 11003}') LIKE '42501%', '4. login sem cadastro no estabelecimento é recusado');
SELECT teste.como_funcionario110('caixa', :B, :CARLA);
SELECT teste.conferir(teste.alerta110('minimo', '{"produto_id": 11003}') LIKE '42501%',
  '4. o login de uma loja com o estabelecimento de outra no token é recusado');
SELECT teste.como_funcionario110('entregador', :A, :CARLA);
SELECT teste.conferir(teste.alerta110('minimo', '{"produto_id": 11003}') LIKE '42501%', '4. cargo desconhecido é recusado');
SELECT teste.conferir(teste.avisos110(:A, 'estoque:minimo:produto:11003') = 0, '4. e nenhuma recusa gravou aviso');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.alerta110('minimo', '{"produto_id": 11003}') LIKE '42501%', '4. o visitante não executa a função');
RESET ROLE;
-- A loja B não lê o aviso da loja A.
SELECT teste.como_funcionario110('caixa', :B, :BIA); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) FROM public.jarvas_insights WHERE origem ->> 'chave' = 'estoque:oversell:produto:11001') = 0,
  '4. a loja B não lê o aviso da loja A');
SELECT teste.conferir(teste.alerta110('oversell', '{"produto_id": 11004, "vendido": 3, "disponivel": 1}') = 'gravado'
                      AND (teste.aviso110(:B, 'estoque:oversell:produto:11004')).tenant_id = :B,
  '4. e grava o dela no próprio estabelecimento');
ROLLBACK;

-- 5. Falha sistêmica: só os itens do próprio estabelecimento ganham nome e
--    entram na conta (ajuste 1: antes o título contava o item inventado).
BEGIN;
SELECT teste.dados110();
SELECT teste.como_funcionario110('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.alerta110('baixa_sistemica', '{"itens": [{"produto_id": 11001, "quantidade": 1}, {"subproduto_id": "5a110000-0000-0000-0000-000000000002", "quantidade": 2}, {"produto_id": 11004, "quantidade": 3}], "erro": "rls"}') = 'item_desconhecido',
  '5. ajuste 1: com o item da loja B, sobram dois desta loja, e o alerta sistêmico não nasce');
SELECT teste.conferir(teste.alerta110('baixa_sistemica', jsonb_build_object('itens',
                        (SELECT jsonb_agg(jsonb_build_object('produto_id', 99000000 + g, 'quantidade', 1)) FROM generate_series(1, 198) g)
                        || '[{"produto_id": 11001, "quantidade": 1}, {"produto_id": 11003, "quantidade": 1}]'::jsonb)) = 'item_desconhecido',
  '5. ajuste 1: 198 itens inventados e dois de verdade não viram "200 itens"');
SELECT teste.conferir(teste.avisos110(:A, 'estoque:baixa-falhou:sistemica') = 0, '5. e nenhuma das duas tentativas gravou aviso');
SELECT teste.conferir(teste.alerta110('baixa_sistemica', '{"itens": [{"produto_id": 11001, "quantidade": 1}, {"subproduto_id": "5a110000-0000-0000-0000-000000000002", "quantidade": 2}, {"produto_id": 11004, "quantidade": 3}, {"produto_id": 11003, "quantidade": 1}], "erro": "rls"}') = 'gravado',
  '5. três baixas recusadas desta loja na mesma venda viram um alerta, mesmo sem controle de estoque');
SELECT teste.conferir((teste.aviso110(:A, 'estoque:baixa-falhou:sistemica')).titulo = 'Estoque não está sendo descontado (3 itens)',
  '5. o título conta só os itens desta loja');
SELECT teste.conferir((teste.aviso110(:A, 'estoque:baixa-falhou:sistemica')).descricao LIKE '%Itens afetados: Chopp 110, Batata 110, Água 110. Chame o suporte. Venda registrada por Carla do Caixa 110.',
  '5. a descrição nomeia só os itens da loja A');
SELECT teste.conferir((teste.aviso110(:A, 'estoque:baixa-falhou:sistemica')).descricao NOT LIKE '%Produto B 110%'
                      AND (teste.aviso110(:A, 'estoque:baixa-falhou:sistemica')).acao -> 'params' -> 'produto_ids' = '[11001, 11003]'::jsonb
                      AND ((teste.aviso110(:A, 'estoque:baixa-falhou:sistemica')).origem -> 'dados' ->> 'total')::int = 3,
  '5. o produto da loja B não aparece nem no nome, nem na ação, nem no total do diagnóstico');
ROLLBACK;

-- 6. O índice único: um aviso aberto por chave em cada estabelecimento.
BEGIN;
SELECT teste.dados110();
SELECT teste.como_funcionario110('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa110($$INSERT INTO public.jarvas_insights (tipo, modulo, titulo, descricao, origem) VALUES ('alerta', 'estoque', 'Sem estoque: Chopp 110', 'x', '{"chave": "estoque:ruptura"}')$$) IS NULL,
  '6. a gerência grava o aviso da situação (o INSERT livre da gerência continua)');
SELECT teste.conferir(teste.recusa110($$INSERT INTO public.jarvas_insights (tipo, modulo, titulo, descricao, origem) VALUES ('alerta', 'estoque', 'Sem estoque: Chopp 110', 'x', '{"chave": "estoque:ruptura"}')$$) LIKE '23505%',
  '6. o segundo aparelho gravando a mesma situação ao mesmo tempo é recusado (o defeito M-2)');
SELECT teste.como_funcionario110('gerente', :B, :BETO);
SELECT teste.conferir(teste.recusa110($$INSERT INTO public.jarvas_insights (tipo, modulo, titulo, descricao, origem) VALUES ('alerta', 'estoque', 'Sem estoque', 'x', '{"chave": "estoque:ruptura"}')$$) IS NULL,
  '6. a mesma chave em outro estabelecimento é outra situação');
SELECT teste.como_funcionario110('gerente', :A, :GIL);
UPDATE public.jarvas_insights SET status = 'descartado' WHERE origem ->> 'chave' = 'estoque:ruptura';
SELECT teste.conferir(teste.recusa110($$INSERT INTO public.jarvas_insights (tipo, modulo, titulo, descricao, origem) VALUES ('alerta', 'estoque', 'Sem estoque: Chopp 110', 'x', '{"chave": "estoque:ruptura"}')$$) IS NULL,
  '6. depois de descartado, a situação pode ter um aviso aberto de novo (o prazo é decisão do motor)');
SELECT teste.conferir(teste.recusa110($$INSERT INTO public.jarvas_insights (tipo, modulo, titulo, descricao) VALUES ('insight', 'pdv', 'Sem chave', 'x')$$) IS NULL
                      AND teste.recusa110($$INSERT INTO public.jarvas_insights (tipo, modulo, titulo, descricao) VALUES ('insight', 'pdv', 'Sem chave', 'x')$$) IS NULL,
  '6. aviso sem chave não entra no índice');
ROLLBACK;

-- 7. A migration fecha as cópias abertas repetidas de hoje.
BEGIN;
DROP INDEX public.jarvas_insights_aberto_por_chave;
INSERT INTO public.jarvas_insights (tipo, modulo, titulo, descricao, origem, status, status_em, created_at, tenant_id) VALUES
  ('alerta', 'estoque', 'Ruptura 17', 'x', '{"chave": "estoque:ruptura:2026-12-17"}', 'novo', NULL, '2026-12-17 12:00Z', :A),
  ('alerta', 'estoque', 'Ruptura 18', 'x', '{"chave": "estoque:ruptura:2026-12-18"}', 'lido', NULL, '2026-12-18 12:00Z', :A),
  ('alerta', 'estoque', 'Ruptura 19', 'x', '{"chave": "estoque:ruptura:2026-12-19"}', 'novo', NULL, '2026-12-19 12:00Z', :A),
  ('alerta', 'estoque', 'Ruptura 16', 'x', '{"chave": "estoque:ruptura:2026-12-16"}', 'executado', '2026-12-16 13:00Z', '2026-12-16 12:00Z', :A),
  ('sugestao', 'estoque', 'Baixo 19', 'x', '{"chave": "estoque:baixo:2026-12-19"}', 'novo', NULL, '2026-12-19 12:00Z', :A),
  ('insight', 'pdv', 'Alta 18', 'x', '{"chave": "vendas:alta:2026-12-18"}', 'novo', NULL, '2026-12-18 12:00Z', :A),
  ('insight', 'pdv', 'Alta 19', 'x', '{"chave": "vendas:alta:2026-12-19"}', 'novo', NULL, '2026-12-19 12:00Z', :A),
  ('insight', 'financeiro', 'Faturamento 19', 'x', '{"chave": "financeiro:previsao_semana:2026-12-19"}', 'lido', NULL, '2026-12-19 12:00Z', :A),
  ('alerta', 'pedidos', 'Cancelamentos', 'x', '{"chave": "pedidos:cancelamentos:joao:2026-08-04"}', 'novo', NULL, '2026-08-04 12:00Z', :A),
  ('alerta', 'estoque', 'Venda sem estoque 1', 'x', '{"chave": "estoque:oversell:produto:7"}', 'novo', NULL, '2026-12-18 12:00Z', :A),
  ('alerta', 'estoque', 'Venda sem estoque 2', 'x', '{"chave": "estoque:oversell:produto:7"}', 'novo', NULL, '2026-12-19 12:00Z', :A),
  ('alerta', 'estoque', 'Ruptura B', 'x', '{"chave": "estoque:ruptura:2026-12-15"}', 'novo', NULL, '2026-12-15 12:00Z', :B),
  -- O app é publicado antes da migration: o motor novo já gravou a previsão com
  -- a chave estável, e uma aba velha gravou depois a mesma situação com o dia.
  ('sugestao', 'estoque', 'Previsão do motor novo', 'x', '{"chave": "estoque:previsao_ruptura", "itens": ["p:7"]}', 'novo', NULL, '2026-12-19 10:00Z', :A),
  ('sugestao', 'estoque', 'Previsão da aba velha', 'x', '{"chave": "estoque:previsao_ruptura:2026-12-19"}', 'novo', NULL, '2026-12-19 18:00Z', :A);
\i :raiz/supabase/migrations/20270219_jarvas_avisos_que_valem.sql
SELECT teste.conferir(teste.abertos110(:A, 'estoque:ruptura') = 1
                      AND (SELECT titulo FROM public.jarvas_insights WHERE tenant_id = :A AND origem ->> 'chave' = 'estoque:ruptura' AND status IN ('novo', 'lido')) = 'Ruptura 19',
  '7. das rupturas abertas fica a mais recente, com a chave estável');
SELECT teste.conferir((SELECT count(*) FROM public.jarvas_insights WHERE tenant_id = :A AND titulo IN ('Ruptura 17', 'Ruptura 18') AND status = 'substituido' AND status_por = 'Jarvas' AND status_em IS NOT NULL) = 2,
  '7. as outras duas se fecham como substituídas pelo Jarvas');
SELECT teste.conferir((SELECT status FROM public.jarvas_insights WHERE tenant_id = :A AND titulo = 'Ruptura 16') = 'executado'
                      AND (SELECT origem ->> 'chave' FROM public.jarvas_insights WHERE tenant_id = :A AND titulo = 'Ruptura 16') = 'estoque:ruptura:2026-12-16',
  '7. o que alguém já resolveu fica como estava');
SELECT teste.conferir(teste.abertos110(:A, 'estoque:baixo') = 1, '7. o estoque baixo único também ganha a chave estável');
SELECT teste.conferir((SELECT count(*) FROM public.jarvas_insights WHERE tenant_id = :A AND titulo IN ('Alta 18', 'Alta 19', 'Faturamento 19', 'Cancelamentos') AND status = 'substituido') = 4,
  '7. os avisos diários que viraram o resumo da semana e os cancelamentos pelo evento se fecham todos');
SELECT teste.conferir(teste.abertos110(:A, 'estoque:oversell:produto:7') = 1
                      AND (SELECT titulo FROM public.jarvas_insights WHERE tenant_id = :A AND origem ->> 'chave' = 'estoque:oversell:produto:7' AND status = 'novo') = 'Venda sem estoque 2',
  '7. a chave aberta repetida fica só com a mais recente');
SELECT teste.conferir(teste.abertos110(:B, 'estoque:ruptura') = 1, '7. a loja B é contada à parte');
SELECT teste.conferir(teste.abertos110(:A, 'estoque:previsao_ruptura') = 1
                      AND (SELECT titulo FROM public.jarvas_insights WHERE tenant_id = :A AND origem ->> 'chave' = 'estoque:previsao_ruptura' AND status IN ('novo', 'lido')) = 'Previsão do motor novo'
                      AND (SELECT status FROM public.jarvas_insights WHERE tenant_id = :A AND titulo = 'Previsão da aba velha') = 'substituido',
  '7. a cópia com a chave estável, do motor novo, fica aberta mesmo sendo mais antiga que a da aba velha');
SELECT teste.conferir(EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'jarvas_insights_aberto_por_chave'), '7. e o índice nasce em seguida');
\i :raiz/supabase/migrations/20270219_jarvas_avisos_que_valem.sql
SELECT teste.conferir((SELECT count(*) FROM public.jarvas_insights WHERE tenant_id IN (:A, :B) AND status = 'substituido') = 8
                      AND teste.abertos110(:A, 'estoque:ruptura') = 1,
  '7. aplicar de novo não fecha nem renomeia mais nada');
-- Depois da migration, uma aba que ainda não atualizou grava a ruptura do dia
-- ao lado da estável (o índice aceita, cada dia é uma chave). Aplicar de novo
-- não pode tropeçar no índice ao renomear.
INSERT INTO public.jarvas_insights (tipo, modulo, titulo, descricao, origem, status, created_at, tenant_id) VALUES
  ('alerta', 'estoque', 'Ruptura 21 da aba velha', 'x', '{"chave": "estoque:ruptura:2026-12-21"}', 'novo', '2026-12-21 12:00Z', :A);
\i :raiz/supabase/migrations/20270219_jarvas_avisos_que_valem.sql
SELECT teste.conferir(teste.abertos110(:A, 'estoque:ruptura') = 1
                      AND (SELECT titulo FROM public.jarvas_insights WHERE tenant_id = :A AND origem ->> 'chave' = 'estoque:ruptura' AND status IN ('novo', 'lido')) = 'Ruptura 19'
                      AND (SELECT status FROM public.jarvas_insights WHERE tenant_id = :A AND titulo = 'Ruptura 21 da aba velha') = 'substituido',
  '7. reaplicar com a ruptura do dia gravada pela aba velha fecha a cópia e mantém a estável, sem tropeçar no índice');
ROLLBACK;

-- 8. O que controla estoque, por estabelecimento e cargo.
BEGIN;
SELECT teste.dados110();
SELECT teste.como_funcionario110('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(public.jarvas_estoque_controlado() -> 'produtos' @> '[11001, 11003]'::jsonb
                      AND NOT (public.jarvas_estoque_controlado() -> 'produtos' @> '[11002]'::jsonb),
  '8. a gerência lê os produtos contados e os com entrada de nota, e não o prato nunca contado');
SELECT teste.conferir(NOT (public.jarvas_estoque_controlado() -> 'produtos' @> '[11004]'::jsonb),
  '8. nem o produto contado da loja B');
SELECT teste.conferir(public.jarvas_estoque_controlado() -> 'subprodutos' @> '[{"nome": "Molho 110", "quantidade": 0, "minimo": 2}]'::jsonb
                      AND NOT (public.jarvas_estoque_controlado()::text LIKE '%Batata 110%'),
  '8. o subproduto marcado vem com o saldo e o mínimo, o outro não');
SELECT teste.como_funcionario110('caixa', :A, :CARLA);
SELECT teste.conferir(public.jarvas_estoque_controlado() -> 'produtos' = '[]'::jsonb,
  '8. o caixa não lê a trilha de estoque, como na tabela (a função roda como quem chama)');
SELECT teste.como_funcionario110('gerente', :B, :BETO);
SELECT teste.conferir(public.jarvas_estoque_controlado() -> 'produtos' @> '[11004]'::jsonb
                      AND NOT (public.jarvas_estoque_controlado() -> 'produtos' @> '[11001]'::jsonb)
                      AND NOT (public.jarvas_estoque_controlado() -> 'produtos' @> '[11003]'::jsonb)
                      AND public.jarvas_estoque_controlado()::text NOT LIKE '%Molho 110%',
  '8. a loja B lê só o dela');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa110('SELECT public.jarvas_estoque_controlado()') LIKE '42501%', '8. o visitante não executa');
ROLLBACK;

-- 9. Os dois status do próprio Jarvas.
BEGIN;
SELECT teste.dados110();
SELECT teste.como_funcionario110('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
INSERT INTO public.jarvas_insights (tipo, modulo, titulo, descricao, origem) VALUES ('alerta', 'estoque', 'Sem estoque', 'x', '{"chave": "estoque:ruptura"}');
SELECT teste.conferir(teste.recusa110($$UPDATE public.jarvas_insights SET status = 'resolvido', status_por = 'Jarvas', status_em = now() WHERE origem ->> 'chave' = 'estoque:ruptura'$$) IS NULL,
  '9. o motor encerra como resolvido a situação que sumiu');
SELECT teste.conferir(teste.recusa110($$UPDATE public.jarvas_insights SET status = 'substituido' WHERE origem ->> 'chave' = 'estoque:ruptura'$$) IS NULL,
  '9. substituído também é aceito');
SELECT teste.conferir(teste.recusa110($$UPDATE public.jarvas_insights SET status = 'apagado' WHERE origem ->> 'chave' = 'estoque:ruptura'$$) LIKE '23514%',
  '9. outro status continua recusado');
ROLLBACK;

-- 10. Ajuste da revisão de segurança da rodada 219.
-- A mensalidade como o app a guarda (status 'cancelado' bloqueia), e quinze
-- itens contados a mais na loja A para o limite por hora, com a Duda, outra
-- caixa da loja A, e o Gui, outro garçom.
CREATE OR REPLACE FUNCTION teste.mensalidade110(p_tenant uuid, p_bloqueada boolean) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
  VALUES (p_tenant, CASE WHEN p_bloqueada THEN 'cancelado' ELSE 'ativo' END, current_date + 30, 3)
  ON CONFLICT (tenant_id) DO UPDATE SET status = EXCLUDED.status, data_vencimento = EXCLUDED.data_vencimento;
$$;
CREATE OR REPLACE FUNCTION teste.mais_itens110() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.products (id, name, price, category, tenant_id)
    SELECT 11100 + g, 'Item ' || g || ' 110', 1, 'Bebidas', 'aaaaaaaa-0000-0000-0000-000000000001' FROM generate_series(1, 15) g;
  INSERT INTO public.estoque (produto_id, quantidade, minimo, tenant_id)
    SELECT 11100 + g, 50, 5, 'aaaaaaaa-0000-0000-0000-000000000001' FROM generate_series(1, 15) g;
  INSERT INTO public.estoque_ajustes (tenant_id, produto_id, produto_nome, modo, quantidade, saldo_antes, saldo_depois, ajustado_por, autorizado_por)
    SELECT 'aaaaaaaa-0000-0000-0000-000000000001', 11100 + g, 'Item ' || g || ' 110', 'saldo', 50, 0, 50, 'Gil Gerente 110', 'Gil Gerente 110'
      FROM generate_series(1, 15) g;
  INSERT INTO auth.users (id, email) VALUES
    ('c1100000-0000-0000-0000-000000000010', 'duda110@loja.test'),
    ('c1100000-0000-0000-0000-000000000011', 'gui110@loja.test');
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id) VALUES
    (11007, 'Duda do Caixa 110', 'duda110', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1100000-0000-0000-0000-000000000010'),
    (11008, 'Gui Garçom 110', 'gui110', 'garcom', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1100000-0000-0000-0000-000000000011');
$$;
-- Quantos dos tipos pedidos responderam cada coisa, como quem está logado.
CREATE OR REPLACE FUNCTION teste.baixas110(p_de integer, p_ate integer, p_resposta text) RETURNS integer LANGUAGE sql AS $$
  SELECT count(*)::integer FROM (
    SELECT teste.alerta110('baixa_falhou', jsonb_build_object('produto_id', 11100 + g, 'quantidade', 1)) AS r
      FROM generate_series(p_de, p_ate) g
  ) x WHERE x.r = p_resposta;
$$;
-- O aviso aberto de uma chave (dentro da mesma transação o created_at empata,
-- e o "mais recente" de aviso110 pode ser o descartado).
CREATE OR REPLACE FUNCTION teste.aberto110(p_tenant uuid, p_chave text) RETURNS public.jarvas_insights LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT * FROM public.jarvas_insights WHERE tenant_id = p_tenant AND origem ->> 'chave' = p_chave AND status IN ('novo', 'lido');
$$;
GRANT EXECUTE ON FUNCTION teste.baixas110(integer, integer, text), teste.aberto110(uuid, text) TO authenticated;

-- 10a. S-1: com a mensalidade bloqueada, a função não lê produto nem saldo e
--      não grava nada. O app nunca chega aqui (a venda e a baixa são recusadas
--      antes); quem chega é a chamada montada à mão.
BEGIN;
SELECT teste.dados110();
SELECT teste.mensalidade110(:A, true);
SELECT teste.como_funcionario110('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.alerta110('minimo', '{"produto_id": 11003}') = '42501 O estabelecimento está bloqueado pela mensalidade.',
  '10a. S-1: com a mensalidade bloqueada, o estoque no mínimo é recusado (o defeito: gravava com o nome, o saldo e o mínimo lidos do banco)');
SELECT teste.conferir(teste.alerta110('oversell', '{"produto_id": 11001, "vendido": 3, "disponivel": 1}') LIKE '42501 %mensalidade%'
                      AND teste.alerta110('baixa_falhou', '{"produto_id": 11001, "quantidade": 1}') LIKE '42501 %mensalidade%'
                      AND teste.alerta110('baixa_sistemica', '{"itens": [{"produto_id": 11001, "quantidade": 1}, {"produto_id": 11002, "quantidade": 1}, {"produto_id": 11003, "quantidade": 1}]}') LIKE '42501 %mensalidade%',
  '10a. S-1: os outros três tipos também');
SELECT teste.conferir(teste.alerta110('oversell', '{"produto_id": 99999110, "vendido": 3, "disponivel": 1}') LIKE '42501 %mensalidade%'
                      AND teste.alerta110('minimo', '{"produto_id": 11002}') LIKE '42501 %mensalidade%',
  '10a. S-1: a resposta não diz se o produto existe nem se ele controla estoque');
RESET ROLE;
-- Outro cenário deixa um aviso sem chave na loja A, fora de transação: conta
-- só o que nasceu nesta.
SELECT teste.conferir((SELECT count(*) FROM public.jarvas_insights WHERE tenant_id = :A AND created_at >= now()) = 0, '10a. S-1: e nada foi gravado');
SELECT teste.mensalidade110(:A, false);
SELECT teste.como_funcionario110('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.alerta110('minimo', '{"produto_id": 11003}') = 'gravado', '10a. S-1: com a mensalidade em dia, grava');
ROLLBACK;

-- 10b. B-1: o aviso inventado não ocupa a chave do verdadeiro. A Gabi (garçom,
--      que nunca baixa estoque) grava baixas recusadas que o banco não tem como
--      conferir; o gerente descarta; a baixa recusada de verdade da Carla chega.
BEGIN;
SELECT teste.dados110();
SELECT teste.como_funcionario110('garcom', :A, :GABI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11003, "quantidade": 1}') = 'gravado'
                      AND teste.alerta110('baixa_sistemica', '{"itens": [{"produto_id": 11001, "quantidade": 1}, {"produto_id": 11002, "quantidade": 1}, {"produto_id": 11003, "quantidade": 1}]}') = 'gravado',
  '10b. B-1: o garçom grava a baixa recusada de um item e a falha sistêmica, sem nenhuma venda');
RESET ROLE;
UPDATE public.jarvas_insights SET status = 'descartado', status_por = 'gil110', status_em = now()
 WHERE tenant_id = :A AND origem ->> 'chave' IN ('estoque:baixa-falhou:produto:11003', 'estoque:baixa-falhou:sistemica');
SELECT teste.como_funcionario110('garcom', :A, :GABI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11003, "quantidade": 1}') = 'segurado',
  '10b. B-1: descartado, o mesmo garçom fica segurado 24 horas, como antes');
SELECT teste.como_funcionario110('caixa', :A, :CARLA);
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11003, "quantidade": 2}') = 'gravado',
  '10b. B-1: a baixa recusada de verdade da caixa chega (o defeito: segurada 24 horas pelo descarte do aviso do garçom)');
SELECT teste.conferir(teste.alerta110('baixa_sistemica', '{"itens": [{"produto_id": 11001, "quantidade": 1}, {"produto_id": 11002, "quantidade": 1}, {"produto_id": 11003, "quantidade": 1}]}') = 'gravado',
  '10b. B-1: a falha sistêmica de verdade também (o defeito: uma chave só, segurada para o estabelecimento inteiro)');
SELECT teste.conferir((teste.aberto110(:A, 'estoque:baixa-falhou:produto:11003')).descricao LIKE '%Venda registrada por Carla do Caixa 110.',
  '10b. B-1: e o aviso novo é o da caixa');
SELECT teste.como_funcionario110('garcom', :A, :GABI);
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11003, "quantidade": 1}') = 'segurado',
  '10b. B-1: o garçom que teve o aviso descartado também não entra no aviso aberto da caixa');
-- Aberto por uma pessoa, a baixa recusada de outra entra nele, com o nome.
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11001, "quantidade": 1}') = 'gravado', '10b. B-1: o garçom abre um aviso do chopp');
SELECT teste.como_funcionario110('caixa', :A, :CARLA);
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11001, "quantidade": 3}') = 'somado',
  '10b. B-1: a caixa relatando a mesma situação entra no aviso aberto (o defeito: sumia dentro do aviso do garçom)');
SELECT teste.conferir((teste.aviso110(:A, 'estoque:baixa-falhou:produto:11001')).descricao
                        LIKE '%Venda registrada por Gabi Garçom 110. Também relatado por Carla do Caixa 110.'
                      AND (teste.aviso110(:A, 'estoque:baixa-falhou:produto:11001')).origem -> 'dados' -> 'relatado_por' = '[11003, 11001]'::jsonb
                      AND (teste.aviso110(:A, 'estoque:baixa-falhou:produto:11001')).status = 'novo'
                      AND teste.abertos110(:A, 'estoque:baixa-falhou:produto:11001') = 1,
  '10b. B-1: o gerente lê as duas pessoas no mesmo aviso, que continua um só');
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11001, "quantidade": 1}') = 'ja_aberto'
                      AND (teste.aviso110(:A, 'estoque:baixa-falhou:produto:11001')).descricao NOT LIKE '%Carla do Caixa 110. Também relatado por Carla%',
  '10b. B-1: a mesma pessoa de novo não repete o nome');
RESET ROLE;
UPDATE public.jarvas_insights SET status = 'descartado', status_por = 'gil110', status_em = now()
 WHERE tenant_id = :A AND origem ->> 'chave' = 'estoque:baixa-falhou:produto:11001';
SELECT teste.como_funcionario110('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11001, "quantidade": 1}') = 'segurado',
  '10b. B-1: o aviso com as duas pessoas, descartado, segura as duas');
-- A venda sem estoque e o mínimo, que o banco confere pelo saldo, continuam
-- segurando a chave inteira (bloco 3).
ROLLBACK;

-- 10c. B-1: a baixa recusada de um item, vinda do caixa e do garçom, abre no
--      máximo 5 avisos por pessoa e 10 abertos no estabelecimento na última
--      hora. Segundo ajuste da revisão: o relato que passa do limite não some,
--      entra no aviso agrupado da loja, com o nome de quem relatou; e o aviso
--      que o gerente já descartou não ocupa mais o limite da loja. A gerência,
--      que já grava direto na tabela, não tem limite aqui.
BEGIN;
SELECT teste.dados110();
SELECT teste.mais_itens110();
SELECT teste.como_funcionario110('garcom', :A, :GABI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.baixas110(1, 6, 'gravado') = 5,
  '10c. B-1: o garçom abre cinco avisos de baixa recusada na hora (o defeito: 60 de 60)');
SELECT teste.conferir(teste.avisos110(:A, 'estoque:baixa-falhou:produto:11106') = 0
                      AND teste.abertos110(:A, 'estoque:baixa-falhou:varias') = 1
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).descricao LIKE '%Item 6 110.%Venda registrada por Gabi Garçom 110.',
  '10c. a sexta não abre aviso próprio: entra no aviso agrupado da loja, com o item e o nome de quem relatou (o defeito: limite, e nada chegava)');
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11107, "quantidade": 1}') = 'ja_aberto'
                      AND teste.avisos110(:A, 'estoque:baixa-falhou:produto:11107') = 0
                      AND teste.abertos110(:A, 'estoque:baixa-falhou:varias') = 1,
  '10c. a seguinte do mesmo garçom fica no mesmo aviso agrupado, que já tem o nome dele');
SELECT teste.como_funcionario110('caixa', :A, :CARLA);
SELECT teste.conferir(teste.baixas110(8, 12, 'gravado') = 5, '10c. B-1: a caixa tem os cinco dela');
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11001, "quantidade": 4}') = 'somado'
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).descricao LIKE '%Venda registrada por Gabi Garçom 110. Também relatado por Carla do Caixa 110: 4 de Chopp 110.',
  '10c. a sexta da caixa entra no aviso agrupado do garçom com o item e a quantidade dela (terceiro ajuste: o texto dizia só o nome, e o chopp não aparecia em aviso nenhum)');
SELECT teste.como_funcionario110('caixa', :A, 'c1100000-0000-0000-0000-000000000010');
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11113, "quantidade": 1}') = 'somado'
                      AND teste.avisos110(:A, 'estoque:baixa-falhou:produto:11113') = 0
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).descricao LIKE '%Também relatado por Duda do Caixa 110: 1 de Item 13 110.',
  '10c. com dez abertos na loja, a outra caixa entra no aviso agrupado, com o nome dela e o item (o defeito: limite)');
SELECT teste.conferir(teste.alerta110('oversell', '{"produto_id": 11001, "vendido": 3, "disponivel": 1}') = 'gravado'
                      AND teste.alerta110('baixa_sistemica', '{"itens": [{"produto_id": 11001, "quantidade": 1}, {"produto_id": 11002, "quantidade": 1}, {"produto_id": 11003, "quantidade": 1}]}') = 'gravado',
  '10c. B-1: o limite é só da baixa recusada de um item; a venda sem estoque e a falha sistêmica, uma chave só, passam');
SELECT teste.como_funcionario110('gerente', :A, :GIL);
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11114, "quantidade": 1}') = 'gravado', '10c. B-1: a gerência não tem limite aqui');
-- O gerente descarta os cinco avisos do garçom: o limite da loja se abre.
RESET ROLE;
UPDATE public.jarvas_insights SET status = 'descartado', status_por = 'gil110', status_em = now()
 WHERE tenant_id = :A AND origem ->> 'chave' LIKE 'estoque:baixa-falhou:produto:%' AND origem -> 'dados' -> 'relatado_por' -> 0 = '11003'::jsonb;
SELECT teste.como_funcionario110('caixa', :A, 'c1100000-0000-0000-0000-000000000010'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11115, "quantidade": 1}') = 'gravado',
  '10c. descartados os avisos do garçom, a caixa volta a ter o aviso do item (o defeito: o descartado continuava ocupando o limite da loja)');
SELECT teste.como_funcionario110('garcom', :A, :GABI);
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11113, "quantidade": 1}') = 'ja_aberto'
                      AND teste.avisos110(:A, 'estoque:baixa-falhou:produto:11113') = 0,
  '10c. o garçom continua no limite dele: o descarte não devolve os cinco da hora');
RESET ROLE;
UPDATE public.jarvas_insights SET created_at = now() - interval '61 minutes' WHERE tenant_id = :A;
SELECT teste.como_funcionario110('garcom', :A, :GABI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11107, "quantidade": 1}') = 'gravado',
  '10c. B-1: passada a hora, volta a gravar');
ROLLBACK;

-- 10d. Segundo ajuste da revisão, o caso que ela achou: dois garçons gravam
--      dez baixas recusadas sem nenhuma venda e esgotam o limite da loja; a
--      caixa, sem nenhum aviso dela, tem uma falha de verdade.
BEGIN;
SELECT teste.dados110();
SELECT teste.mais_itens110();
SELECT teste.como_funcionario110('garcom', :A, :GABI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.baixas110(1, 5, 'gravado') = 5, '10d. a Gabi, garçom, grava cinco baixas recusadas sem nenhuma venda');
SELECT teste.como_funcionario110('garcom', :A, 'c1100000-0000-0000-0000-000000000011');
SELECT teste.conferir(teste.baixas110(6, 10, 'gravado') = 5, '10d. o Gui, outro garçom, grava outras cinco');
SELECT teste.como_funcionario110('garcom', :A, :GABI);
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11111, "quantidade": 1}') = 'agrupado',
  '10d. a sexta da Gabi abre o aviso agrupado da loja');
RESET ROLE;
UPDATE public.jarvas_insights SET status = 'descartado', status_por = 'gil110', status_em = now()
 WHERE tenant_id = :A AND origem ->> 'chave' = 'estoque:baixa-falhou:varias';
SELECT teste.como_funcionario110('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11112, "quantidade": 2}') = 'agrupado',
  '10d. a falha de verdade da caixa chega, no aviso agrupado (o defeito: limite, e o app não registrava nada)');
SELECT teste.conferir((teste.aberto110(:A, 'estoque:baixa-falhou:varias')).titulo = 'Estoque não descontado em mais itens'
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).descricao
                          = 'Mais vendas desta última hora saíram sem descontar do estoque, além dos avisos de cada item. A primeira delas foi de 2 de Item 12 110. Quando a falha se repete em vários itens, costuma ser o sistema, e não o produto. Confira a contagem e, se continuar, chame o suporte. Venda registrada por Carla do Caixa 110.'
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).origem -> 'dados' -> 'relatado_por' = '[11001]'::jsonb
                      AND jsonb_array_length((teste.aberto110(:A, 'estoque:baixa-falhou:varias')).origem -> 'dados' -> 'itens') = 1
                      AND ((teste.aberto110(:A, 'estoque:baixa-falhou:varias')).origem -> 'dados' -> 'itens' -> 0) - 'em'
                          = '{"produto_id": 11112, "nome": "Item 12 110", "quantidade": 2, "relatado_por": 11001}'::jsonb
                      AND jsonb_typeof((teste.aberto110(:A, 'estoque:baixa-falhou:varias')).origem -> 'dados' -> 'itens' -> 0 -> 'em') = 'number'
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).acao -> 'params' -> 'produto_ids' = '[11112]'::jsonb,
  '10d. o aviso agrupado diz o item, quem relatou e abre o estoque dele; o descartado do garçom não segurou a caixa');
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11001, "quantidade": 1}') = 'somado'
                      AND teste.abertos110(:A, 'estoque:baixa-falhou:varias') = 1
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).descricao LIKE '%Venda registrada por Carla do Caixa 110. Mais uma venda de Carla do Caixa 110: 1 de Chopp 110.'
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).descricao NOT LIKE '%Também relatado por Carla%'
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).origem -> 'dados' -> 'relatado_por' = '[11001]'::jsonb,
  '10d. a falha seguinte da caixa na mesma hora entra no mesmo aviso agrupado com o item, sem repetir a pessoa na lista nem dizer que ela foi "também relatada" por ela mesma (terceiro ajuste: ja_aberto, e o chopp sumia; quarto: o texto dizia "Também relatado por Carla" logo depois de "Venda registrada por Carla")');
SELECT teste.como_funcionario110('garcom', :A, :GABI);
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11113, "quantidade": 1}') = 'segurado',
  '10d. a Gabi, que teve o agrupado descartado, não entra no aviso agrupado da caixa');
SELECT teste.como_funcionario110('garcom', :A, 'c1100000-0000-0000-0000-000000000011');
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11113, "quantidade": 1}') = 'somado'
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).descricao LIKE '%Venda registrada por Carla do Caixa 110.%Também relatado por Gui Garçom 110: 1 de Item 13 110.',
  '10d. o Gui entra no aviso agrupado com o nome dele e o item: o gerente lê as duas pessoas antes de decidir');
-- O gerente descarta os dez avisos dos garçons.
RESET ROLE;
UPDATE public.jarvas_insights SET status = 'descartado', status_por = 'gil110', status_em = now()
 WHERE tenant_id = :A AND origem ->> 'chave' LIKE 'estoque:baixa-falhou:produto:%'
   AND origem -> 'dados' -> 'relatado_por' -> 0 IN ('11003'::jsonb, '11008'::jsonb);
SELECT teste.como_funcionario110('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11114, "quantidade": 1}') = 'gravado'
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:produto:11114')).descricao LIKE '%Venda registrada por Carla do Caixa 110.',
  '10d. descartados os dez inventados, a falha seguinte da caixa volta a ter o aviso do item (o defeito: limite pela hora inteira)');
ROLLBACK;

-- 10e. Segundo ajuste da revisão: a venda sem estoque o banco confere só pelo
--      saldo zerado, não a venda nem os números. Então ela vale por pessoa,
--      como a baixa recusada. O mínimo, que o banco confere inteiro (o saldo e
--      o mínimo são lidos aqui), continua segurando a chave inteira.
BEGIN;
SELECT teste.dados110();
SELECT teste.como_funcionario110('garcom', :A, :GABI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.alerta110('oversell', '{"produto_id": 11001, "vendido": 3, "disponivel": 1}') = 'gravado',
  '10e. o garçom, que nunca vende, grava uma venda sem estoque do chopp zerado');
RESET ROLE;
UPDATE public.jarvas_insights SET status = 'descartado', status_por = 'gil110', status_em = now()
 WHERE tenant_id = :A AND origem ->> 'chave' = 'estoque:oversell:produto:11001';
SELECT teste.como_funcionario110('garcom', :A, :GABI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.alerta110('oversell', '{"produto_id": 11001, "vendido": 3, "disponivel": 1}') = 'segurado',
  '10e. descartada, segura 24 horas o garçom que a gravou');
SELECT teste.como_funcionario110('caixa', :A, :CARLA);
SELECT teste.conferir(teste.alerta110('oversell', '{"produto_id": 11001, "vendido": 2, "disponivel": 0}') = 'gravado'
                      AND (teste.aberto110(:A, 'estoque:oversell:produto:11001')).descricao LIKE 'Uma venda baixou 2 de Chopp 110,%Venda registrada por Carla do Caixa 110.',
  '10e. a venda sem estoque de verdade da caixa chega (o defeito: segurada 24 horas pelo descarte da inventada)');
SELECT teste.como_funcionario110('gerente', :A, :GIL);
SELECT teste.conferir(teste.alerta110('oversell', '{"produto_id": 11001, "vendido": 1, "disponivel": 0}') = 'somado'
                      AND (teste.aberto110(:A, 'estoque:oversell:produto:11001')).descricao LIKE '%Venda registrada por Carla do Caixa 110. Também relatado por Gil Gerente 110.'
                      AND teste.abertos110(:A, 'estoque:oversell:produto:11001') = 1,
  '10e. aberta pela caixa, a venda sem estoque de outra pessoa entra no mesmo aviso, com o nome dela');
SELECT teste.como_funcionario110('garcom', :A, :GABI);
SELECT teste.conferir(teste.alerta110('minimo', '{"produto_id": 11003}') = 'gravado', '10e. o garçom grava o estoque no mínimo da água');
RESET ROLE;
UPDATE public.jarvas_insights SET status = 'descartado', status_por = 'gil110', status_em = now()
 WHERE tenant_id = :A AND origem ->> 'chave' = 'estoque:minimo:produto:11003';
SELECT teste.como_funcionario110('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.alerta110('minimo', '{"produto_id": 11003}') = 'segurado',
  '10e. o mínimo, que o banco confere inteiro, continua segurando a chave para todos');
ROLLBACK;

-- 10f. Terceiro ajuste da revisão, o caso que ela achou: dois garçons esgotam o
--      limite da loja e a sexta da Gabi abre o aviso agrupado com um item
--      inventado. A caixa, sem nenhum aviso dela, tem falhas de verdade: cada
--      uma entra no agrupado com o item e a quantidade; o descarte do agrupado
--      inventado não segura a caixa, que só chegou ali pelo limite da loja; e os
--      itens dela no agrupado contam no limite de 5 dela.
BEGIN;
SELECT teste.dados110();
SELECT teste.mais_itens110();
SELECT teste.como_funcionario110('garcom', :A, :GABI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.baixas110(1, 5, 'gravado') = 5, '10f. a Gabi, garçom, grava cinco baixas recusadas sem nenhuma venda');
SELECT teste.como_funcionario110('garcom', :A, 'c1100000-0000-0000-0000-000000000011');
SELECT teste.conferir(teste.baixas110(6, 10, 'gravado') = 5, '10f. o Gui, outro garçom, grava outras cinco');
SELECT teste.como_funcionario110('garcom', :A, :GABI);
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11111, "quantidade": 1}') = 'agrupado',
  '10f. a sexta da Gabi abre o aviso agrupado da loja com o Item 11, inventado');
SELECT teste.como_funcionario110('caixa', :A, :CARLA);
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11112, "quantidade": 2}') = 'somado'
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).descricao
                          LIKE '%A primeira delas foi de 1 de Item 11 110.%Venda registrada por Gabi Garçom 110. Também relatado por Carla do Caixa 110: 2 de Item 12 110.'
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).origem -> 'dados' -> 'itens'
                          @> '[{"produto_id": 11112, "nome": "Item 12 110", "quantidade": 2, "relatado_por": 11001}]'::jsonb
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).acao -> 'params' -> 'produto_ids' @> '[11111, 11112]'::jsonb
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).status = 'novo',
  '10f. a falha de verdade da caixa entra no agrupado inventado com o item e a quantidade dela, e no Ver estoque (o defeito: só o nome, e o Item 12 não aparecia em aviso nenhum)');
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11113, "quantidade": 1}') = 'somado'
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).descricao
                          LIKE '%Carla do Caixa 110: 2 de Item 12 110. Mais uma venda de Carla do Caixa 110: 1 de Item 13 110.'
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).origem -> 'dados' -> 'relatado_por' = '[11003, 11001]'::jsonb,
  '10f. a seguinte da caixa, abaixo do limite dela, também entra com o item (o defeito: ja_aberto, e o Item 13 sumia)');
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11113, "quantidade": 1}') = 'ja_aberto'
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).descricao NOT LIKE '%Item 13 110.%Item 13 110.%',
  '10f. o mesmo item da mesma pessoa não se repete no texto');
SELECT teste.como_funcionario110('garcom', :A, :GABI);
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11114, "quantidade": 1}') = 'ja_aberto'
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).descricao NOT LIKE '%Item 14 110%',
  '10f. a Gabi, que passou do limite dela, entra no agrupado uma vez só');
-- O gerente lê o agrupado, confere o Item 11, que está certo, e descarta.
RESET ROLE;
UPDATE public.jarvas_insights SET status = 'descartado', status_por = 'gil110', status_em = now()
 WHERE tenant_id = :A AND origem ->> 'chave' = 'estoque:baixa-falhou:varias';
SELECT teste.como_funcionario110('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11114, "quantidade": 1}') = 'agrupado'
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).descricao
                          LIKE '%A primeira delas foi de 1 de Item 14 110.%Venda registrada por Carla do Caixa 110.',
  '10f. descartado o agrupado inventado, a falha seguinte da caixa chega num agrupado novo, com o item (o defeito: segurado, e nenhum aviso tinha o Item 14)');
SELECT teste.conferir(teste.alerta110('baixa_falhou', jsonb_build_object('subproduto_id', :MOLHO, 'quantidade', 0.5)) = 'somado'
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).descricao LIKE '%Venda registrada por Carla do Caixa 110. Mais uma venda de Carla do Caixa 110: 0,5 de Molho 110.'
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).acao -> 'params' -> 'produto_ids' = '[11114]'::jsonb
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).acao -> 'params' -> 'subproduto_ids' = jsonb_build_array(:MOLHO::text),
  '10f. o subproduto também entra com o item, e o Ver estoque abre os dois');
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11001, "quantidade": 1}') = 'somado',
  '10f. a quinta falha da caixa na hora, contando as que estavam no agrupado descartado, ainda entra');
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11003, "quantidade": 1}') = 'segurado'
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).descricao NOT LIKE '%Água 110%',
  '10f. a sexta não: os itens dela no agrupado contam no limite de 5 por hora, como os avisos de item');
SELECT teste.como_funcionario110('garcom', :A, :GABI);
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11115, "quantidade": 1}') = 'segurado',
  '10f. a Gabi, no limite dela e com o agrupado descartado, continua segurada');
SELECT teste.como_funcionario110('garcom', :A, 'c1100000-0000-0000-0000-000000000011');
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11115, "quantidade": 1}') = 'somado'
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).descricao LIKE '%Também relatado por Gui Garçom 110: 1 de Item 15 110.',
  '10f. o Gui, que não estava no agrupado descartado, entra no da caixa uma vez, com o nome e o item');
-- O teto: com 50 itens no agrupado, o texto e a lista param de crescer.
RESET ROLE;
UPDATE public.jarvas_insights SET status = 'descartado', status_por = 'gil110', status_em = now()
 WHERE tenant_id = :A AND origem ->> 'chave' = 'estoque:baixa-falhou:varias';
INSERT INTO public.jarvas_insights (tipo, severidade, visibilidade, modulo, titulo, descricao, acao, origem, tenant_id)
SELECT 'alerta', 'danger', 'operacional', 'estoque', 'Estoque não descontado em mais itens', 'Texto cheio.', NULL,
       jsonb_build_object('chave', 'estoque:baixa-falhou:varias', 'dados', jsonb_build_object('relatado_por', '[11002]'::jsonb,
         'itens', (SELECT jsonb_agg(jsonb_build_object('produto_id', 11001, 'nome', 'Chopp 110', 'quantidade', g, 'relatado_por', 11002)) FROM generate_series(1, 50) g))),
       :A;
SELECT teste.como_funcionario110('caixa', :A, 'c1100000-0000-0000-0000-000000000010'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11112, "quantidade": 1}') = 'ja_aberto'
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).descricao = 'Texto cheio.'
                      AND jsonb_array_length((teste.aberto110(:A, 'estoque:baixa-falhou:varias')).origem -> 'dados' -> 'itens') = 50,
  '10f. com 50 itens no agrupado, quem relata depois não aumenta o texto nem a lista');
ROLLBACK;

-- 10g. Quarto ajuste da revisão, o caso que ela achou: a conta dos itens de
--      cada pessoa no agrupado olhava a hora em que o agrupado nasceu. Aberto
--      há mais de uma hora e com o limite da loja cheio, ele deixava de contar,
--      uma caixa sem nenhum aviso dela punha item inventado atrás de item até
--      o teto de 50, e a falha de verdade de outra pessoa respondia ja_aberto,
--      sem o item em aviso nenhum. A conta passa a olhar a hora em que cada
--      item entrou no agrupado.
BEGIN;
SELECT teste.dados110();
SELECT teste.mais_itens110();
-- Mais 55 itens contados (Item 16 a Item 70), para a Duda ter o que inventar.
INSERT INTO public.products (id, name, price, category, tenant_id)
  SELECT 11100 + g, 'Item ' || g || ' 110', 1, 'Bebidas', :A FROM generate_series(16, 70) g;
INSERT INTO public.estoque (produto_id, quantidade, minimo, tenant_id)
  SELECT 11100 + g, 50, 5, :A FROM generate_series(16, 70) g;
INSERT INTO public.estoque_ajustes (tenant_id, produto_id, produto_nome, modo, quantidade, saldo_antes, saldo_depois, ajustado_por, autorizado_por)
  SELECT :A, 11100 + g, 'Item ' || g || ' 110', 'saldo', 50, 0, 50, 'Gil Gerente 110', 'Gil Gerente 110' FROM generate_series(16, 70) g;
SELECT teste.como_funcionario110('garcom', :A, :GABI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.baixas110(1, 5, 'gravado') = 5, '10g. a Gabi, garçom, grava cinco baixas recusadas sem nenhuma venda');
SELECT teste.como_funcionario110('garcom', :A, 'c1100000-0000-0000-0000-000000000011');
SELECT teste.conferir(teste.baixas110(6, 10, 'gravado') = 5, '10g. o Gui, outro garçom, grava outras cinco, e o limite da loja enche');
SELECT teste.como_funcionario110('garcom', :A, :GABI);
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11111, "quantidade": 1}') = 'agrupado',
  '10g. a sexta da Gabi abre o aviso agrupado da loja');
-- Ninguém olha o agrupado por duas horas; os avisos de item continuam na hora.
RESET ROLE;
UPDATE public.jarvas_insights SET created_at = now() - interval '2 hours'
 WHERE tenant_id = :A AND origem ->> 'chave' = 'estoque:baixa-falhou:varias';
SELECT teste.como_funcionario110('caixa', :A, 'c1100000-0000-0000-0000-000000000010'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.baixas110(16, 70, 'somado') = 5
                      AND jsonb_array_length((teste.aberto110(:A, 'estoque:baixa-falhou:varias')).origem -> 'dados' -> 'itens') = 6,
  '10g. com o agrupado aberto há duas horas, a Duda, sem aviso dela, entra com 5 itens inventados e não mais (o defeito: 49, e a lista chegava a 50)');
SELECT teste.como_funcionario110('caixa', :A, :CARLA);
SELECT teste.conferir(teste.alerta110('baixa_falhou', '{"produto_id": 11112, "quantidade": 2}') = 'somado'
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).descricao LIKE '%Também relatado por Carla do Caixa 110: 2 de Item 12 110.'
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).origem -> 'dados' -> 'itens' @> '[{"produto_id": 11112, "relatado_por": 11001}]'::jsonb
                      AND (teste.aberto110(:A, 'estoque:baixa-falhou:varias')).acao -> 'params' -> 'produto_ids' @> '[11112]'::jsonb,
  '10g. a falha de verdade seguinte, da caixa, aparece no agrupado com o item e no Ver estoque (o defeito: ja_aberto, e nenhum aviso tinha o Item 12)');
-- Passada uma hora da entrada dos itens (cada um guarda quando entrou), a Duda
-- volta a ter 5 na hora seguinte: o limite é por hora, pela entrada de cada item.
RESET ROLE;
UPDATE public.jarvas_insights
   SET origem = jsonb_set(origem, '{dados,itens}', (
         SELECT jsonb_agg(x.e || jsonb_build_object('em', (x.e ->> 'em')::numeric - 7200) ORDER BY x.n)
           FROM jsonb_array_elements(origem -> 'dados' -> 'itens') WITH ORDINALITY AS x(e, n)))
 WHERE tenant_id = :A AND origem ->> 'chave' = 'estoque:baixa-falhou:varias';
SELECT teste.como_funcionario110('caixa', :A, 'c1100000-0000-0000-0000-000000000010'); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.baixas110(21, 30, 'somado') = 5
                      AND jsonb_array_length((teste.aberto110(:A, 'estoque:baixa-falhou:varias')).origem -> 'dados' -> 'itens') = 12,
  '10g. passada uma hora da entrada dos itens dela, a Duda volta a ter 5 na hora seguinte, e não mais');
ROLLBACK;
