-- Cenários da 20270426 (rodada 313, duas decisões do dono de 2026-12-26).
--
-- (a) Cliente com fiado em aberto não perde o nome nem o telefone. A regra
--     clientes_update_operacional deixa o caixa, e o garçom com a permissão
--     Clientes, mudar qualquer coluna do cadastro, e o gatilho da 20270330 só
--     cuidava da exclusão: pela edição comum, eles apagavam o nome e o telefone
--     de quem deve, e a conta ficava sem a quem cobrar.
-- (b) Venda e fiado não apontam para cliente excluído. O banco aceitava gravar
--     venda e fiado novos para um cliente já excluído, se o pedido chegasse por
--     fora da tela.
--
-- O que se confere aqui:
--   1. a caixa não apaga o nome nem o telefone de quem deve (vazio, só espaços,
--      espaço invisível, telefone sem DDD e número), com a frase da tela; o
--      vencido também é fiado em aberto; e ela continua editando o resto e
--      trocando o nome por outro;
--   2. o garçom com Clientes, o mesmo; o garçom sem Clientes nem enxerga;
--   3. sem fiado em aberto (nenhum, pago, cancelado), todos editam como antes;
--   4. a gerência ativa no cadastro apaga; a rebaixada, a desligada e o login de
--      outra loja com o token desta, não; a promovida, com o token antigo, sim;
--   5. a outra loja nunca alcança, e o fiado dela não conta aqui;
--   6. o dono do banco segue livre (correção administrativa);
--   7. a exclusão da 20270330 continua igual;
--   8. venda e fiado para cliente excluído são recusados por todos os caminhos de
--      gravação: a função de venda do app, o INSERT direto, o lançamento manual
--      da gerência, a troca de cliente do lançamento e o dono do banco; para
--      cliente ativo e sem cliente, tudo continua;
--   9. o que já existia continua: o reenvio da venda e do fiado que já entraram,
--      a baixa do fiado antigo, o cancelamento da venda antiga;
--  10. o cliente de outra loja é recusado com a frase do cliente de fora, a mesma
--      para o ativo e para o excluído (nada se descobre da outra loja);
--  11. a venda gravada enquanto a exclusão do mesmo cliente termina espera a
--      exclusão e é recusada;
--  12. (ajuste 1 da revisão) a recusa do contato de quem deve só aparece quando
--      a gravação teria dado certo: a tentativa que o banco recusaria por outro
--      motivo responde igual para quem deve e para quem não deve, e os outros
--      caracteres invisíveis também contam como nome em branco. O bloco 12 vem
--      antes do 11 porque o 11 grava de verdade.
-- A 20270426 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set ANA '''c1970000-0000-0000-0000-000000000001'''
\set GIL '''c1970000-0000-0000-0000-000000000002'''
\set CARLA '''c1970000-0000-0000-0000-000000000003'''
\set GABI '''c1970000-0000-0000-0000-000000000004'''
\set RITA '''c1970000-0000-0000-0000-000000000005'''
\set PEDRO '''c1970000-0000-0000-0000-000000000006'''
\set BETO '''c1970000-0000-0000-0000-000000000007'''
\set BIA '''c1970000-0000-0000-0000-000000000008'''
\set TEO '''c1970000-0000-0000-0000-000000000009'''
\set UGO '''c1970000-0000-0000-0000-000000000010'''
\set DEVE '''c197c000-0000-0000-0000-000000000001'''
\set VENCIDO '''c197c000-0000-0000-0000-000000000002'''
\set PAGO '''c197c000-0000-0000-0000-000000000003'''
\set SEM '''c197c000-0000-0000-0000-000000000004'''
\set CANCELADO '''c197c000-0000-0000-0000-000000000005'''
\set EXCLUIDO '''c197c000-0000-0000-0000-000000000006'''
\set ATIVO '''c197c000-0000-0000-0000-000000000007'''
\set CORRIDA '''c197c000-0000-0000-0000-000000000008'''
\set DA_B '''c197c000-0000-0000-0000-000000000009'''
\set EXCLUIDO_B '''c197c000-0000-0000-0000-000000000010'''
\set FIADO_ANTIGO '''c197f000-0000-0000-0000-000000000001'''

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como_funcionario197(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- Executa como quem chama: quantas linhas pegou, ou "SQLSTATE mensagem".
CREATE OR REPLACE FUNCTION teste.tenta197(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_linhas integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  RETURN v_linhas::text;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- Muda uma coluna do cliente, como a edição do app (atualizarCliente).
CREATE OR REPLACE FUNCTION teste.muda197(p_cliente uuid, p_coluna text, p_valor text) RETURNS text LANGUAGE sql AS $$
  SELECT teste.tenta197(format('UPDATE public.clientes SET %I = %L, updated_at = now() WHERE id = %L', p_coluna, p_valor, p_cliente));
$$;
-- Uma venda fiado de R$ 20,00 pela função do app: a resposta, ou a recusa.
CREATE OR REPLACE FUNCTION teste.vende197(p_id text, p_cliente uuid) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_resposta text;
BEGIN
  v_resposta := public.registrar_venda_completa(
    jsonb_build_object('id', p_id, 'comanda', '197', 'subtotal', 20, 'total', 20, 'cashier', 'carla197', 'cliente_id', p_cliente),
    jsonb_build_array(jsonb_build_object('nome', 'Prato 197', 'preco', 20, 'qtd', 1)),
    jsonb_build_array(jsonb_build_object('metodo', 'fiado', 'valor', 20)));
  RETURN v_resposta;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- O fiado da venda, como o app grava (criarLancamento, sem pedir a linha de volta).
-- Sem token (o dono do banco), o estabelecimento vai escrito na linha.
CREATE OR REPLACE FUNCTION teste.fiado197(p_cliente uuid, p_venda text DEFAULT NULL, p_origem text DEFAULT 'venda', p_id uuid DEFAULT NULL, p_tenant uuid DEFAULT NULL) RETURNS text LANGUAGE sql AS $$
  SELECT teste.tenta197(format($q$ INSERT INTO public.lancamentos (id, tipo, categoria, descricao, valor, competencia, vencimento, status, origem, venda_id, cliente_id, tenant_id)
    VALUES (%L, 'receita', 'vendas', 'Fiado, comanda 197', 20, current_date, current_date + 30, 'previsto', %L, %L, %L, coalesce(%L::uuid, public.tenant_atual_id())) $q$,
    coalesce(p_id, gen_random_uuid()), p_origem, p_venda, p_cliente, p_tenant));
$$;
-- O cliente como está no banco, lido pelo dono do banco.
CREATE OR REPLACE FUNCTION teste.cliente197(p_cliente uuid) RETURNS public.clientes LANGUAGE sql SECURITY DEFINER AS $$
  SELECT * FROM public.clientes WHERE id = p_cliente;
$$;
-- Quantas vendas e lançamentos deste cenário apontam para o cliente, lidos pelo dono.
CREATE OR REPLACE FUNCTION teste.ligados197(p_cliente uuid) RETURNS integer LANGUAGE sql SECURITY DEFINER AS $$
  SELECT ((SELECT count(*) FROM public.vendas WHERE cliente_id = p_cliente) + (SELECT count(*) FROM public.lancamentos WHERE cliente_id = p_cliente))::integer;
$$;
GRANT EXECUTE ON FUNCTION teste.como_funcionario197(text, uuid, uuid), teste.tenta197(text), teste.muda197(uuid, text, text),
  teste.vende197(text, uuid), teste.fiado197(uuid, text, text, uuid, uuid), teste.cliente197(uuid), teste.ligados197(uuid) TO anon, authenticated;

-- Loja A: Ana (admin), Gil (gerente), Carla (caixa), Gabi (garçom com a
-- permissão Clientes), Rita (era gerente, virou caixa no cadastro), Pedro (era
-- caixa, virou gerente no cadastro), Téo (garçom sem Clientes) e Ugo (gerente
-- desligado). Loja B: Beto (admin) e Bia (caixa).
CREATE OR REPLACE FUNCTION teste.funcionarios197() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email)
  SELECT ('c1970000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'pessoa' || n || '.197@loja.test' FROM generate_series(1, 10) n;
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id, permissions)
  SELECT 19700 + p.n, p.nome, p.usuario, p.cargo, p.ativo,
         CASE WHEN p.n IN (7, 8) THEN 'bbbbbbbb-0000-0000-0000-000000000002' ELSE 'aaaaaaaa-0000-0000-0000-000000000001' END::uuid,
         ('c1970000-0000-0000-0000-' || lpad(p.n::text, 12, '0'))::uuid, p.permissoes
    FROM (VALUES
      (1, 'Ana Administradora', 'ana197', 'admin', true, NULL::jsonb),
      (2, 'Gil Gerente', 'gil197', 'gerente', true, NULL),
      (3, 'Carla do Caixa', 'carla197', 'caixa', true, NULL),
      (4, 'Gabi Garçom', 'gabi197', 'garcom', true, '{"clientes": true}'::jsonb),
      (5, 'Rita Rebaixada', 'rita197', 'caixa', true, NULL),
      (6, 'Pedro Promovido', 'pedro197', 'gerente', true, NULL),
      (7, 'Beto da Loja B', 'beto197', 'admin', true, NULL),
      (8, 'Bia do Caixa B', 'bia197', 'caixa', true, NULL),
      (9, 'Téo Garçom', 'teo197', 'garcom', true, NULL),
      (10, 'Ugo Desligado', 'ugo197', 'gerente', false, NULL)) AS p(n, nome, usuario, cargo, ativo, permissoes);
$$;
-- Os clientes e o fiado de cada um. O excluído tinha uma venda e um fiado antes
-- de ser excluído (o fiado ficou em aberto: dado de antes da 20270330).
CREATE OR REPLACE FUNCTION teste.clientes197() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.clientes (id, nome, telefone, endereco, data_nascimento, tenant_id)
  SELECT c.id::uuid, c.nome, c.fone, 'Rua das Flores, 197', DATE '1990-05-10', c.loja::uuid
    FROM (VALUES
      ('c197c000-0000-0000-0000-000000000001', 'Deve 197', '11919700001', 'aaaaaaaa-0000-0000-0000-000000000001'),
      ('c197c000-0000-0000-0000-000000000002', 'Vencido 197', '11919700002', 'aaaaaaaa-0000-0000-0000-000000000001'),
      ('c197c000-0000-0000-0000-000000000003', 'Pago 197', '11919700003', 'aaaaaaaa-0000-0000-0000-000000000001'),
      ('c197c000-0000-0000-0000-000000000004', 'Sem Fiado 197', '11919700004', 'aaaaaaaa-0000-0000-0000-000000000001'),
      ('c197c000-0000-0000-0000-000000000005', 'Cancelado 197', '11919700005', 'aaaaaaaa-0000-0000-0000-000000000001'),
      ('c197c000-0000-0000-0000-000000000006', 'Vai Sair 197', '11919700006', 'aaaaaaaa-0000-0000-0000-000000000001'),
      ('c197c000-0000-0000-0000-000000000007', 'Ativo 197', '11919700007', 'aaaaaaaa-0000-0000-0000-000000000001'),
      ('c197c000-0000-0000-0000-000000000008', 'Corrida 197', '11919700008', 'aaaaaaaa-0000-0000-0000-000000000001'),
      ('c197c000-0000-0000-0000-000000000009', 'Da Loja B 197', '11919700009', 'bbbbbbbb-0000-0000-0000-000000000002'),
      ('c197c000-0000-0000-0000-000000000010', 'Sai da Loja B 197', '11919700010', 'bbbbbbbb-0000-0000-0000-000000000002')) AS c(id, nome, fone, loja);
  INSERT INTO public.vendas (id, comanda, subtotal, total, at, cliente_id, tenant_id) VALUES
    ('v197-antiga', '196', 20, 20, now() - interval '10 days', 'c197c000-0000-0000-0000-000000000006', 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.lancamentos (id, tipo, categoria, descricao, valor, competencia, vencimento, status, origem, venda_id, cliente_id, tenant_id) VALUES
    (gen_random_uuid(), 'receita', 'vendas', 'Fiado, comanda 191', 30, current_date, current_date + 7, 'previsto', 'venda', NULL, 'c197c000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (gen_random_uuid(), 'receita', 'vendas', 'Fiado, comanda 192', 30, current_date - 40, current_date - 10, 'vencido', 'venda', NULL, 'c197c000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (gen_random_uuid(), 'receita', 'vendas', 'Fiado pago, comanda 193', 30, current_date, current_date, 'recebido', 'venda', NULL, 'c197c000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (gen_random_uuid(), 'receita', 'vendas', 'Fiado cancelado, comanda 194', 30, current_date, current_date, 'cancelado', 'venda', NULL, 'c197c000-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('c197f000-0000-0000-0000-000000000001', 'receita', 'vendas', 'Fiado, comanda 196', 20, current_date - 10, current_date + 20, 'previsto', 'venda', 'v197-antiga', 'c197c000-0000-0000-0000-000000000006', 'aaaaaaaa-0000-0000-0000-000000000001'),
    (gen_random_uuid(), 'receita', 'vendas', 'Fiado da loja B, comanda 199', 40, current_date, current_date + 7, 'previsto', 'venda', NULL, 'c197c000-0000-0000-0000-000000000009', 'bbbbbbbb-0000-0000-0000-000000000002');
  -- A exclusão pelo dono do banco, depois da venda e do fiado.
  UPDATE public.clientes SET anonimizado = true
   WHERE id IN ('c197c000-0000-0000-0000-000000000006', 'c197c000-0000-0000-0000-000000000010');
$$;

-- 1. A caixa não apaga o nome nem o telefone de quem deve.
BEGIN;
SELECT teste.funcionarios197(); SELECT teste.clientes197();
SELECT teste.como_funcionario197('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.muda197(:DEVE, 'nome', '') = 'GMK02 Este cliente tem fiado em aberto. Só o gerente ou o administrador pode apagar o nome ou o telefone dele.',
  '1. a caixa não apaga o nome de quem deve, e a recusa vem com a frase da tela');
SELECT teste.conferir(teste.muda197(:DEVE, 'nome', '   ') LIKE 'GMK02 %', '1. nem deixa o nome só com espaços');
SELECT teste.conferir(teste.muda197(:DEVE, 'nome', chr(160) || chr(8203) || chr(12288) || E'\t') LIKE 'GMK02 %', '1. nem com espaços invisíveis');
SELECT teste.conferir(teste.muda197(:DEVE, 'telefone', NULL) LIKE 'GMK02 %', '1. não apaga o telefone de quem deve');
SELECT teste.conferir(teste.muda197(:DEVE, 'telefone', '') LIKE 'GMK02 %', '1. nem deixa o telefone vazio');
SELECT teste.conferir(teste.muda197(:DEVE, 'telefone', '(11) 9') LIKE 'GMK02 %', '1. nem sem o DDD e o número inteiros');
SELECT teste.conferir(teste.tenta197($q$ UPDATE public.clientes SET nome = '', telefone = NULL WHERE id = 'c197c000-0000-0000-0000-000000000001' $q$) LIKE 'GMK02 %',
  '1. nem os dois de uma vez');
SELECT teste.conferir(teste.muda197(:VENCIDO, 'telefone', NULL) LIKE 'GMK02 %', '1. o fiado vencido também é fiado em aberto');
RESET ROLE;
SELECT teste.conferir((SELECT nome = 'Deve 197' AND telefone = '11919700001' FROM teste.cliente197(:DEVE)), '1. quem deve continua com o nome e o telefone');
SELECT teste.como_funcionario197('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta197($q$ UPDATE public.clientes SET nome = 'Deve Corrigido 197', telefone = '11919700101', endereco = 'Rua Nova, 197',
                                         data_nascimento = DATE '1991-06-11', observacoes = 'sem sal', documento = NULL, documento_tipo = NULL,
                                         updated_at = now() WHERE id = 'c197c000-0000-0000-0000-000000000001' $q$) = '1',
  '1. a caixa continua editando o cadastro de quem deve, como o app faz, e troca o nome e o telefone por outros');
SELECT teste.conferir(teste.muda197(:DEVE, 'endereco', NULL) = '1' AND teste.muda197(:DEVE, 'observacoes', NULL) = '1' AND teste.muda197(:DEVE, 'data_nascimento', NULL) = '1',
  '1. e apaga o que não é o contato: endereço, observações e nascimento');
SELECT teste.conferir(teste.muda197(:DEVE, 'telefone', '+55 (11) 91970-0102') = '1', '1. telefone com máscara e DDI conta os algarismos');
RESET ROLE;
SELECT teste.conferir((SELECT nome = 'Deve Corrigido 197' AND endereco IS NULL FROM teste.cliente197(:DEVE)), '1. as edições da caixa ficaram gravadas');
ROLLBACK;

-- 2. O garçom com Clientes, o mesmo; o garçom sem Clientes nem enxerga.
BEGIN;
SELECT teste.funcionarios197(); SELECT teste.clientes197();
SELECT teste.como_funcionario197('garcom', :A, :GABI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.muda197(:DEVE, 'telefone', NULL) LIKE 'GMK02 %', '2. o garçom com Clientes não apaga o telefone de quem deve');
SELECT teste.conferir(teste.muda197(:DEVE, 'nome', '') LIKE 'GMK02 %', '2. nem o nome');
SELECT teste.conferir(teste.muda197(:DEVE, 'nome', 'Deve da Gabi 197') = '1' AND teste.muda197(:DEVE, 'endereco', 'Rua do Garçom, 197') = '1',
  '2. e continua trocando o nome por outro e editando o resto');
RESET ROLE;
SELECT teste.como_funcionario197('garcom', :A, :TEO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.muda197(:DEVE, 'telefone', NULL) = '0', '2. o garçom sem Clientes nem enxerga o cliente');
RESET ROLE;
SELECT teste.conferir((SELECT nome = 'Deve da Gabi 197' AND telefone = '11919700001' FROM teste.cliente197(:DEVE)), '2. o contato de quem deve continua');
ROLLBACK;

-- 3. Sem fiado em aberto, todos editam como antes.
BEGIN;
SELECT teste.funcionarios197(); SELECT teste.clientes197();
SELECT teste.como_funcionario197('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.muda197(:SEM, 'telefone', NULL) = '1' AND teste.muda197(:SEM, 'nome', ' ') = '1',
  '3. a caixa apaga o telefone e o nome de quem não tem fiado, como antes');
SELECT teste.conferir(teste.muda197(:PAGO, 'telefone', NULL) = '1', '3. de quem já pagou o fiado também');
SELECT teste.conferir(teste.muda197(:CANCELADO, 'telefone', NULL) = '1', '3. e de quem teve o fiado cancelado');
RESET ROLE;
SELECT teste.como_funcionario197('garcom', :A, :GABI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.muda197(:SEM, 'telefone', '') = '1', '3. o garçom com Clientes também');
RESET ROLE;
ROLLBACK;

-- 4. A gerência ativa no cadastro apaga; o cargo vale pelo cadastro, não pelo token.
BEGIN;
SELECT teste.funcionarios197(); SELECT teste.clientes197();
SELECT teste.como_funcionario197('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.muda197(:DEVE, 'telefone', NULL) = '1', '4. o gerente apaga o telefone de quem deve');
RESET ROLE;
SELECT teste.como_funcionario197('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.muda197(:VENCIDO, 'nome', '') = '1', '4. a administradora apaga o nome de quem deve');
RESET ROLE;
SELECT teste.como_funcionario197('gerente', :A, :RITA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.muda197(:DEVE, 'nome', '') LIKE 'GMK02 %', '4. a gerente rebaixada a caixa, com o token antigo, não apaga');
RESET ROLE;
SELECT teste.como_funcionario197('gerente', :A, :UGO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.muda197(:DEVE, 'nome', '') LIKE 'GMK02 %', '4. nem o gerente desligado');
RESET ROLE;
SELECT teste.como_funcionario197('admin', :A, :BETO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.muda197(:DEVE, 'nome', '') LIKE 'GMK02 %', '4. nem o login da loja B com um token que diz loja A');
RESET ROLE;
SELECT teste.como_funcionario197('caixa', :A, :PEDRO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.muda197(:DEVE, 'nome', '') = '1', '4. a caixa promovida a gerente, ainda com o token de caixa, apaga');
RESET ROLE;
ROLLBACK;

-- 5. A outra loja nunca alcança, e o fiado dela não conta aqui.
BEGIN;
SELECT teste.funcionarios197(); SELECT teste.clientes197();
SELECT teste.como_funcionario197('admin', :B, :BETO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.muda197(:DEVE, 'telefone', NULL) = '0' AND teste.muda197(:SEM, 'telefone', NULL) = '0',
  '5. o administrador da loja B não alcança os clientes da loja A');
RESET ROLE;
SELECT teste.como_funcionario197('caixa', :B, :BIA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.muda197(:DEVE, 'telefone', NULL) = '0', '5. nem a caixa da loja B');
SELECT teste.conferir(teste.muda197(:DA_B, 'telefone', NULL) LIKE 'GMK02 %', '5. e na loja dela a regra é a mesma');
RESET ROLE;
-- Um fiado da loja B apontando para um cliente da loja A (dado antigo, de antes
-- de o banco recusar o cliente de fora).
SET LOCAL session_replication_role = replica;
INSERT INTO public.lancamentos (tipo, categoria, valor, competencia, vencimento, status, origem, cliente_id, tenant_id)
VALUES ('receita', 'vendas', 50, current_date, current_date + 7, 'previsto', 'venda', :SEM, :B);
SET LOCAL session_replication_role = origin;
SELECT teste.como_funcionario197('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.muda197(:SEM, 'telefone', NULL) = '1', '5. o fiado de outra loja não trava o cadastro desta');
RESET ROLE;
SELECT teste.conferir((SELECT telefone = '11919700001' FROM teste.cliente197(:DEVE)), '5. quem deve na loja A continua com o telefone');
ROLLBACK;

-- 6 e 7. O dono do banco, e a exclusão da 20270330 como era.
BEGIN;
SELECT teste.funcionarios197(); SELECT teste.clientes197();
SELECT set_config('request.jwt.claims', '', true);
SELECT teste.conferir(teste.muda197(:DEVE, 'telefone', NULL) = '1', '6. o dono do banco apaga o telefone de quem deve (correção administrativa)');
SELECT teste.como_funcionario197('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(public.excluir_cliente(:SEM)::text = '{"excluido": true, "ja_excluido": false}', '7. o gerente exclui o cliente sem fiado, como antes');
RESET ROLE;
SELECT teste.conferir((SELECT anonimizado AND nome = 'Cliente removido' AND telefone IS NULL FROM teste.cliente197(:SEM)), '7. e os dados dele saem');
SELECT teste.como_funcionario197('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta197($q$ UPDATE public.clientes SET anonimizado = true, nome = 'Cliente removido', telefone = NULL WHERE id = 'c197c000-0000-0000-0000-000000000002' $q$)
                        = '42501 Só o gerente ou o administrador exclui cliente.', '7. a caixa continua recusada na exclusão, com a frase de antes');
SELECT teste.conferir(teste.muda197(:EXCLUIDO, 'nome', '') = '42501 Este cliente foi excluído e não pode mais ser alterado.', '7. e o excluído continua sem mudar');
RESET ROLE;
ROLLBACK;

-- 8. Venda e fiado para cliente excluído, por todos os caminhos de gravação.
BEGIN;
SELECT teste.funcionarios197(); SELECT teste.clientes197();
SELECT teste.como_funcionario197('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.vende197('v197-1', :EXCLUIDO) = 'GMK03 Este cliente foi excluído do cadastro e não pode receber venda nem fiado. Escolha outro cliente.',
  '8. a venda fiado do app para cliente excluído é recusada, com a frase da tela');
SELECT teste.conferir(teste.vende197('v197-2', :ATIVO) = 'gravada', '8. para cliente ativo, a venda entra');
SELECT teste.conferir(teste.vende197('v197-3', NULL) = 'gravada', '8. e sem cliente também');
SELECT teste.conferir(teste.fiado197(:EXCLUIDO, 'v197-2') LIKE 'GMK03 %', '8. o fiado da venda para cliente excluído é recusado');
SELECT teste.conferir(teste.fiado197(:ATIVO, 'v197-2') = '1', '8. para cliente ativo, o fiado entra');
SELECT teste.conferir(teste.tenta197($q$ INSERT INTO public.vendas (id, subtotal, total, cliente_id) VALUES ('v197-4', 20, 20, 'c197c000-0000-0000-0000-000000000006') $q$) LIKE 'GMK03 %',
  '8. a venda gravada direto na tabela, por fora da função, também');
RESET ROLE;
SELECT teste.como_funcionario197('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.fiado197(:EXCLUIDO, NULL, 'manual') LIKE 'GMK03 %', '8. o lançamento manual da gerência para cliente excluído é recusado');
SELECT teste.conferir(teste.tenta197($q$ UPDATE public.lancamentos SET cliente_id = 'c197c000-0000-0000-0000-000000000006' WHERE cliente_id = 'c197c000-0000-0000-0000-000000000007' $q$) LIKE 'GMK03 %',
  '8. e passar um fiado de um cliente ativo para o excluído também');
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT teste.conferir(teste.tenta197($q$ INSERT INTO public.vendas (id, subtotal, total, cliente_id, tenant_id) VALUES ('v197-5', 20, 20, 'c197c000-0000-0000-0000-000000000006', 'aaaaaaaa-0000-0000-0000-000000000001') $q$) LIKE 'GMK03 %'
                      AND teste.fiado197(:EXCLUIDO, NULL, 'venda', NULL, :A) LIKE 'GMK03 %',
  '8. nem o dono do banco grava venda ou fiado novos para cliente excluído');
SELECT teste.conferir(teste.ligados197(:EXCLUIDO) = 2, '8. o excluído continua só com a venda e o fiado de antes');
SELECT teste.conferir((SELECT count(*) = 0 FROM public.vendas WHERE id IN ('v197-1', 'v197-4', 'v197-5')), '8. e nenhuma das vendas recusadas entrou');
ROLLBACK;

-- 9. O que já existia continua.
BEGIN;
SELECT teste.funcionarios197(); SELECT teste.clientes197();
SELECT teste.como_funcionario197('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.vende197('v197-antiga', :EXCLUIDO) = 'ja_existia',
  '9. o reenvio da venda que entrou antes da exclusão volta "ja_existia", e a fila a tira');
SELECT teste.conferir(teste.fiado197(:EXCLUIDO, 'v197-antiga', 'venda', :FIADO_ANTIGO) LIKE '23505 %',
  '9. o reenvio do fiado que já entrou cai na chave única, que o app conta como gravado');
RESET ROLE;
SELECT teste.como_funcionario197('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta197($q$ UPDATE public.lancamentos SET status = 'recebido', baixado_por = 'gil197', baixado_em = now() WHERE id = 'c197f000-0000-0000-0000-000000000001' $q$) = '1',
  '9. o fiado antigo do cliente excluído continua podendo ser recebido');
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SELECT teste.conferir(teste.tenta197($q$ UPDATE public.vendas SET cancelada = true, motivo_cancelamento = 'teste 197', cancelada_por = 'gil197', cancelada_em = now() WHERE id = 'v197-antiga' $q$) = '1',
  '9. a venda antiga do cliente excluído continua podendo ser cancelada');
SELECT teste.conferir(teste.tenta197($q$ UPDATE public.vendas SET cliente_id = 'c197c000-0000-0000-0000-000000000006' WHERE id = 'v197-antiga' $q$) = '1',
  '9. e o UPDATE que repete o mesmo cliente não é recusado');
SELECT teste.conferir((SELECT cancelada FROM public.vendas WHERE id = 'v197-antiga')
                      AND (SELECT status = 'recebido' FROM public.lancamentos WHERE id = :FIADO_ANTIGO), '9. o cancelamento e a baixa ficaram gravados');
ROLLBACK;

-- 10. O cliente de outra loja: a mesma frase para o ativo e para o excluído.
BEGIN;
SELECT teste.funcionarios197(); SELECT teste.clientes197();
SELECT teste.como_funcionario197('caixa', :B, :BIA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.vende197('v197-b1', :ATIVO) = 'P0002 Este cliente não está no cadastro deste estabelecimento.',
  '10. a venda da loja B para um cliente da loja A é recusada');
SELECT teste.conferir(teste.vende197('v197-b2', :EXCLUIDO) = 'P0002 Este cliente não está no cadastro deste estabelecimento.',
  '10. e o excluído da loja A recebe a mesma resposta: não se descobre nada da outra loja');
SELECT teste.conferir(teste.fiado197(:ATIVO) = 'P0002 Este cliente não está no cadastro deste estabelecimento.', '10. o fiado também');
SELECT teste.conferir(teste.tenta197($q$ INSERT INTO public.vendas (id, subtotal, total, cliente_id, tenant_id) VALUES ('v197-b5', 20, 20, 'c197c000-0000-0000-0000-000000000006', 'aaaaaaaa-0000-0000-0000-000000000001') $q$)
                        = 'P0002 Este cliente não está no cadastro deste estabelecimento.',
  '10. nem escrevendo a loja A na linha: a resposta é a do cliente de fora, antes de qualquer outra');
SELECT teste.conferir(teste.vende197('v197-b3', :DA_B) = 'gravada', '10. o cliente da própria loja continua');
SELECT teste.conferir(teste.vende197('v197-b4', :EXCLUIDO_B) LIKE 'GMK03 %', '10. e o excluído da própria loja é recusado como na loja A');
RESET ROLE;
SELECT teste.conferir(teste.ligados197(:ATIVO) = 0, '10. nada da loja B ficou ligado ao cliente da loja A');
ROLLBACK;

-- 12. Ajuste 1 da revisão: a recusa do contato de quem deve só aparece quando a
-- gravação teria dado certo. A tentativa que o banco recusaria por outro motivo
-- (uma regra da tabela, a regra de acesso, um cliente excluído na mesma
-- instrução) responde igual para quem deve e para quem não deve, e nada muda:
-- sem isso, a caixa repetia a tentativa cliente por cliente e listava quem deve,
-- sem apagar nada e sem rastro, o que a 20270330 fechou de propósito.
BEGIN;
SELECT teste.funcionarios197(); SELECT teste.clientes197();
SELECT teste.como_funcionario197('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT set_config('teste.sonda197_deve', teste.tenta197($q$ UPDATE public.clientes SET nome = '', documento_tipo = 'x' WHERE id = 'c197c000-0000-0000-0000-000000000001' $q$), true),
       set_config('teste.sonda197_sem', teste.tenta197($q$ UPDATE public.clientes SET nome = '', documento_tipo = 'x' WHERE id = 'c197c000-0000-0000-0000-000000000004' $q$), true);
SELECT teste.conferir(current_setting('teste.sonda197_deve') LIKE '23514 %' AND current_setting('teste.sonda197_deve') = current_setting('teste.sonda197_sem'),
  '12. a tentativa que fere uma regra da tabela responde igual para quem deve e para quem não deve');
SELECT set_config('teste.sonda197_deve', teste.tenta197($q$ UPDATE public.clientes SET telefone = NULL, tenant_id = 'bbbbbbbb-0000-0000-0000-000000000002' WHERE id = 'c197c000-0000-0000-0000-000000000001' $q$), true),
       set_config('teste.sonda197_sem', teste.tenta197($q$ UPDATE public.clientes SET telefone = NULL, tenant_id = 'bbbbbbbb-0000-0000-0000-000000000002' WHERE id = 'c197c000-0000-0000-0000-000000000004' $q$), true);
SELECT teste.conferir(current_setting('teste.sonda197_deve') LIKE '42501 %' AND current_setting('teste.sonda197_deve') = current_setting('teste.sonda197_sem'),
  '12. a tentativa que a regra de acesso recusa (o cliente levado a outra loja) também');
SELECT set_config('teste.sonda197_deve', teste.tenta197($q$ UPDATE public.clientes SET nome = '' WHERE id IN ('c197c000-0000-0000-0000-000000000001', 'c197c000-0000-0000-0000-000000000006') $q$), true),
       set_config('teste.sonda197_sem', teste.tenta197($q$ UPDATE public.clientes SET nome = '' WHERE id IN ('c197c000-0000-0000-0000-000000000004', 'c197c000-0000-0000-0000-000000000006') $q$), true);
SELECT teste.conferir(current_setting('teste.sonda197_deve') = '42501 Este cliente foi excluído e não pode mais ser alterado.'
                      AND current_setting('teste.sonda197_deve') = current_setting('teste.sonda197_sem'),
  '12. e a tentativa junto com um cliente excluído na mesma instrução também');
SELECT teste.conferir(teste.tenta197($q$ UPDATE public.clientes SET nome = '' WHERE id IN ('c197c000-0000-0000-0000-000000000001', 'c197c000-0000-0000-0000-000000000004') $q$) LIKE 'GMK02 %',
  '12. a tentativa que apagaria quem deve e quem não deve é recusada inteira');
SELECT teste.conferir(teste.muda197(:DEVE, 'nome', chr(8204)) LIKE 'GMK02 %' AND teste.muda197(:DEVE, 'nome', chr(8205) || chr(8288) || chr(6158)) LIKE 'GMK02 %'
                      AND teste.muda197(:DEVE, 'nome', chr(12644) || chr(4447) || chr(4448) || chr(65440)) LIKE 'GMK02 %'
                      AND teste.muda197(:DEVE, 'nome', chr(173) || chr(847) || chr(1564) || chr(8206) || chr(8234) || chr(8294) || chr(65039)) LIKE 'GMK02 %',
  '12. o nome só com os outros caracteres invisíveis (juntores, preenchimentos, marcas de direção) também é nome em branco');
RESET ROLE;
SELECT teste.conferir((SELECT nome = 'Deve 197' AND telefone = '11919700001' AND documento_tipo IS NULL AND tenant_id = :A FROM teste.cliente197(:DEVE))
                      AND (SELECT nome = 'Sem Fiado 197' AND telefone = '11919700004' AND documento_tipo IS NULL AND tenant_id = :A FROM teste.cliente197(:SEM)),
  '12. nenhuma das tentativas mudou o cadastro de quem deve nem o de quem não deve');
SELECT teste.como_funcionario197('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.muda197(:DEVE, 'nome', 'Ana' || chr(8204) || 'Lu 197') = '1', '12. e o nome de verdade com um juntor no meio continua valendo');
RESET ROLE;
ROLLBACK;

-- 11. A venda gravada enquanto a exclusão do mesmo cliente termina. A gerente
-- pede a exclusão e a transação dela ainda não terminou; a caixa grava uma venda
-- fiado do mesmo cliente. A venda espera a exclusão terminar e então enxerga o
-- cliente excluído: sem essa espera, ela lia o cliente antes, via ativo, e o fiado
-- ficava preso a um cliente sem nome nem telefone.
CREATE EXTENSION IF NOT EXISTS dblink WITH SCHEMA teste;
SELECT teste.funcionarios197(); SELECT teste.clientes197();
SELECT set_config('teste.conexao197', format('dbname=%s host=%s port=%s user=postgres', current_database(),
  split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port')), false);
SELECT teste.dblink_connect('gil197', current_setting('teste.conexao197')), teste.dblink_connect('carla197', current_setting('teste.conexao197'));
SELECT teste.dblink_exec('gil197', $q$ BEGIN; SET LOCAL statement_timeout = '15s'; DO $d$ BEGIN PERFORM teste.como_funcionario197('gerente', 'aaaaaaaa-0000-0000-0000-000000000001', 'c1970000-0000-0000-0000-000000000002'); END $d$; SET LOCAL ROLE authenticated $q$),
       teste.dblink_exec('carla197', $q$ BEGIN; SET LOCAL statement_timeout = '15s'; DO $d$ BEGIN PERFORM teste.como_funcionario197('caixa', 'aaaaaaaa-0000-0000-0000-000000000001', 'c1970000-0000-0000-0000-000000000003'); END $d$; SET LOCAL ROLE authenticated $q$);
SELECT teste.conferir((SELECT r LIKE '{"excluido": true%' FROM teste.dblink('gil197', $q$ SELECT public.excluir_cliente('c197c000-0000-0000-0000-000000000008')::text $q$) AS t(r text)),
  '11. a gerente exclui o cliente, e a exclusão ainda não terminou');
SELECT teste.dblink_send_query('carla197', $q$ SELECT teste.vende197('v197-corrida', 'c197c000-0000-0000-0000-000000000008') $q$);
SELECT pg_sleep(0.5);
SELECT teste.conferir(teste.dblink_is_busy('carla197') = 1, '11. a venda fiado do mesmo cliente espera a exclusão terminar');
SELECT teste.dblink_exec('gil197', 'COMMIT');
SELECT teste.conferir((SELECT r LIKE 'GMK03 %' FROM teste.dblink_get_result('carla197') AS t(r text)), '11. terminada a exclusão, a venda enxerga o cliente excluído e é recusada');
SELECT count(*) FROM teste.dblink_get_result('carla197') AS t(r text);
SELECT teste.dblink_exec('carla197', 'COMMIT');
SELECT teste.conferir(teste.ligados197(:CORRIDA) = 0 AND NOT EXISTS (SELECT 1 FROM public.vendas WHERE id = 'v197-corrida'),
  '11. e nenhuma venda ficou presa ao cliente excluído');
SELECT teste.dblink_disconnect('gil197'), teste.dblink_disconnect('carla197');

-- Limpeza: o bloco 11 gravou de verdade.
DELETE FROM public.lancamentos WHERE cliente_id::text LIKE 'c197c000-%';
DELETE FROM public.vendas WHERE id LIKE 'v197-%';
DELETE FROM public.clientes WHERE id::text LIKE 'c197c000-%';
DELETE FROM public.users WHERE id BETWEEN 19701 AND 19710;
DELETE FROM auth.users WHERE id::text LIKE 'c1970000-%';
DROP FUNCTION teste.clientes197(), teste.funcionarios197(), teste.ligados197(uuid), teste.cliente197(uuid), teste.fiado197(uuid, text, text, uuid, uuid),
  teste.vende197(text, uuid), teste.muda197(uuid, text, text), teste.tenta197(text), teste.como_funcionario197(text, uuid, uuid);
