-- Cenários da 20270330 (rodada 280, TD068 item 5): só a gerência ativa exclui
-- cliente, e o banco confere o fiado.
--
-- O DEFEITO: excluir cliente era um UPDATE direto em clientes (anonimizado =
-- true e os dados pessoais apagados). A regra clientes_update_operacional deixa
-- o caixa, e o garçom com a permissão Clientes, mudar qualquer coluna; só a tela
-- escondia o botão. E a trava do fiado morava só na tela.
--
-- O que se confere aqui:
--   1. a gerente e a administradora ativas excluem o cliente sem fiado, e os
--      dados pessoais saem, a data de nascimento junto;
--   2. o cliente com fiado em aberto é recusado, com a frase da tela; pago o
--      fiado, sai;
--   3. o caixa e o garçom com Clientes: recusados pela função e pelo UPDATE
--      direto (o defeito), e as edições comuns do cadastro continuam;
--   4. o rebaixado e o desligado, com o token antigo, não excluem;
--   5. a outra loja nunca alcança o cliente, nem pela função nem pelo UPDATE;
--   6. a gerência pelo UPDATE direto passa pela mesma conferência do fiado, e o
--      excluído não volta nem é editado; ninguém apaga a linha;
--   7. o visitante não chama a função, a mensalidade bloqueada barra, e excluir
--      de novo não é erro;
--   8. quem pergunta pelo fiado sem ser da gerência não recebe resposta;
--   9. a exclusão pedida enquanto uma venda fiado do mesmo cliente é gravada
--      espera a venda e enxerga o fiado;
--  10. as provas das duas decisões de tela da rodada: a caixa lê, com o token
--      dela, o que o Relatório mostra; o gerente lê só a própria linha de users.
-- A 20270330 aplicar duas vezes é conferido no fim do rodar.sh.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set ANA '''c1600000-0000-0000-0000-000000000001'''
\set GIL '''c1600000-0000-0000-0000-000000000002'''
\set CARLA '''c1600000-0000-0000-0000-000000000003'''
\set GABI '''c1600000-0000-0000-0000-000000000004'''
\set UGO '''c1600000-0000-0000-0000-000000000005'''
\set RITA '''c1600000-0000-0000-0000-000000000006'''
\set BETO '''c1600000-0000-0000-0000-000000000007'''
\set TEO '''c1600000-0000-0000-0000-000000000008'''
\set SEM_FIADO '''c160c000-0000-0000-0000-000000000001'''
\set COM_FIADO '''c160c000-0000-0000-0000-000000000002'''
\set FIADO_PAGO '''c160c000-0000-0000-0000-000000000003'''
\set DA_LOJA_B '''c160c000-0000-0000-0000-000000000009'''

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como_funcionario160(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- Executa como quem chama: quantas linhas pegou, ou "SQLSTATE mensagem".
CREATE OR REPLACE FUNCTION teste.tenta160(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_linhas integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  RETURN v_linhas::text;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- A exclusão como o app chama: a resposta da função, ou "SQLSTATE mensagem".
CREATE OR REPLACE FUNCTION teste.exclui160(p_cliente uuid) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_resposta jsonb;
BEGIN
  v_resposta := public.excluir_cliente(p_cliente);
  RETURN v_resposta::text;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
-- O UPDATE direto que o app fazia antes (anonimizarCliente da main).
CREATE OR REPLACE FUNCTION teste.anonimiza_direto160(p_cliente uuid) RETURNS text LANGUAGE sql AS $$
  SELECT teste.tenta160(format($q$ UPDATE public.clientes SET anonimizado = true, nome = 'Cliente removido', telefone = NULL, documento = NULL,
                                      documento_tipo = NULL, endereco = NULL, observacoes = NULL, updated_at = now() WHERE id = %L $q$, p_cliente));
$$;
-- O cliente como está no banco, lido pelo dono do banco.
CREATE OR REPLACE FUNCTION teste.cliente160(p_cliente uuid) RETURNS public.clientes LANGUAGE sql SECURITY DEFINER AS $$
  SELECT * FROM public.clientes WHERE id = p_cliente;
$$;
-- Excluído de verdade: marcado e sem nenhum dado pessoal.
CREATE OR REPLACE FUNCTION teste.apagado160(p_cliente uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$
  SELECT c.anonimizado AND c.nome = 'Cliente removido' AND c.telefone IS NULL AND c.documento IS NULL AND c.documento_tipo IS NULL
         AND c.endereco IS NULL AND c.observacoes IS NULL AND c.data_nascimento IS NULL
    FROM public.clientes c WHERE c.id = p_cliente;
$$;
-- Intacto: não marcado e com o nome do cadastro.
CREATE OR REPLACE FUNCTION teste.intacto160(p_cliente uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$
  SELECT NOT c.anonimizado AND c.nome LIKE '% 160' AND c.telefone IS NOT NULL AND c.data_nascimento IS NOT NULL
    FROM public.clientes c WHERE c.id = p_cliente;
$$;
GRANT EXECUTE ON FUNCTION teste.como_funcionario160(text, uuid, uuid), teste.tenta160(text), teste.exclui160(uuid),
  teste.anonimiza_direto160(uuid), teste.cliente160(uuid), teste.apagado160(uuid), teste.intacto160(uuid) TO anon, authenticated;

-- Loja A: Ana (admin), Gil (gerente), Carla (caixa), Gabi (garçom com a
-- permissão Clientes), Ugo (gerente desligado), Rita (era gerente, virou caixa)
-- e Téo (garçom sem Clientes). Loja B: Beto (admin).
CREATE OR REPLACE FUNCTION teste.funcionarios160() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email)
  SELECT ('c1600000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'pessoa' || n || '.160@loja.test' FROM generate_series(1, 8) n;
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id, permissions)
  SELECT 16000 + p.n, p.nome, p.usuario, p.cargo, p.ativo,
         CASE WHEN p.n = 7 THEN 'bbbbbbbb-0000-0000-0000-000000000002' ELSE 'aaaaaaaa-0000-0000-0000-000000000001' END::uuid,
         ('c1600000-0000-0000-0000-' || lpad(p.n::text, 12, '0'))::uuid, p.permissoes
    FROM (VALUES
      (1, 'Ana Administradora', 'ana160', 'admin', true, NULL::jsonb),
      (2, 'Gil Gerente', 'gil160', 'gerente', true, NULL),
      (3, 'Carla do Caixa', 'carla160', 'caixa', true, NULL),
      (4, 'Gabi Garçom', 'gabi160', 'garcom', true, '{"clientes": true}'::jsonb),
      (5, 'Ugo Desligado', 'ugo160', 'gerente', false, NULL),
      (6, 'Rita Rebaixada', 'rita160', 'caixa', true, NULL),
      (7, 'Beto da Loja B', 'beto160', 'admin', true, NULL),
      (8, 'Téo Garçom', 'teo160', 'garcom', true, NULL)) AS p(n, nome, usuario, cargo, ativo, permissoes);
$$;
-- Os clientes: na loja A, um sem fiado, um com R$ 30,00 de fiado em aberto e um
-- que já pagou o fiado; na loja B, um com o mesmo jeito de cadastro.
CREATE OR REPLACE FUNCTION teste.clientes160() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.clientes (id, nome, telefone, documento, documento_tipo, endereco, observacoes, data_nascimento, tenant_id)
  SELECT c.id::uuid, c.nome, c.fone, '52998224725', 'cpf', 'Rua das Flores, 160', 'sem cebola', DATE '1990-05-10', c.loja::uuid
    FROM (VALUES
      ('c160c000-0000-0000-0000-000000000001', 'Sem Fiado 160', '11916000001', 'aaaaaaaa-0000-0000-0000-000000000001'),
      ('c160c000-0000-0000-0000-000000000002', 'Com Fiado 160', '11916000002', 'aaaaaaaa-0000-0000-0000-000000000001'),
      ('c160c000-0000-0000-0000-000000000003', 'Fiado Pago 160', '11916000003', 'aaaaaaaa-0000-0000-0000-000000000001'),
      ('c160c000-0000-0000-0000-000000000009', 'Da Loja B 160', '11916000009', 'bbbbbbbb-0000-0000-0000-000000000002')) AS c(id, nome, fone, loja);
  INSERT INTO public.lancamentos (tipo, categoria, descricao, valor, competencia, vencimento, status, origem, cliente_id, tenant_id) VALUES
    ('receita', 'vendas', 'Fiado, comanda 160', 30, current_date, current_date + 7, 'previsto', 'venda', 'c160c000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('receita', 'vendas', 'Fiado pago, comanda 161', 20, current_date, current_date, 'recebido', 'venda', 'c160c000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('receita', 'vendas', 'Fiado da loja B, comanda 169', 40, current_date, current_date, 'previsto', 'venda', 'c160c000-0000-0000-0000-000000000009', 'bbbbbbbb-0000-0000-0000-000000000002');
$$;

-- 1. A gerência ativa exclui o cliente sem fiado.
BEGIN;
SELECT teste.funcionarios160(); SELECT teste.clientes160();
SELECT teste.como_funcionario160('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.exclui160(:SEM_FIADO) = '{"excluido": true, "ja_excluido": false}', '1. o gerente ativo exclui o cliente sem fiado');
RESET ROLE;
SELECT teste.conferir(teste.apagado160(:SEM_FIADO), '1. e os dados pessoais saem, a data de nascimento junto');
SELECT teste.conferir(teste.intacto160(:COM_FIADO) AND teste.intacto160(:FIADO_PAGO) AND teste.intacto160(:DA_LOJA_B), '1. os outros clientes ficam como estavam');
SELECT teste.como_funcionario160('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.exclui160(:FIADO_PAGO) = '{"excluido": true, "ja_excluido": false}', '1. a administradora ativa exclui o cliente que já pagou o fiado');
RESET ROLE;
SELECT teste.conferir(teste.apagado160(:FIADO_PAGO), '1. e os dados dele saem');
SELECT teste.conferir((SELECT count(*) = 1 FROM public.lancamentos WHERE cliente_id = :FIADO_PAGO), '1. a conta paga continua, presa ao cliente excluído');
ROLLBACK;

-- 2. O fiado em aberto, conferido no banco.
BEGIN;
SELECT teste.funcionarios160(); SELECT teste.clientes160();
SELECT teste.como_funcionario160('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.exclui160(:COM_FIADO) = 'GMK01 Este cliente ainda tem fiado em aberto. Registre o pagamento das contas em aberto antes de excluir.',
  '2. o cliente com fiado em aberto é recusado, com a frase da tela');
RESET ROLE;
SELECT teste.conferir(teste.intacto160(:COM_FIADO), '2. e continua inteiro');
UPDATE public.lancamentos SET status = 'vencido' WHERE cliente_id = :COM_FIADO;
SELECT teste.como_funcionario160('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.exclui160(:COM_FIADO) LIKE 'GMK01 %', '2. vencido também é fiado em aberto');
RESET ROLE;
UPDATE public.lancamentos SET status = 'recebido' WHERE cliente_id = :COM_FIADO;
SELECT teste.como_funcionario160('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.exclui160(:COM_FIADO) LIKE '{"excluido": true%', '2. recebido o fiado, o cliente sai');
RESET ROLE;
SELECT teste.conferir(teste.apagado160(:COM_FIADO), '2. e os dados dele saem');
ROLLBACK;

-- 3. O caixa e o garçom com Clientes.
BEGIN;
SELECT teste.funcionarios160(); SELECT teste.clientes160();
SELECT teste.como_funcionario160('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.exclui160(:SEM_FIADO) = '42501 Só o gerente ou o administrador exclui cliente.', '3. a caixa é recusada pela função');
SELECT teste.conferir(teste.anonimiza_direto160(:SEM_FIADO) = '42501 Só o gerente ou o administrador exclui cliente.', '3. e pelo UPDATE direto que o app fazia (o defeito)');
SELECT teste.conferir(teste.anonimiza_direto160(:COM_FIADO) LIKE '42501 %', '3. nem o cliente com fiado');
SELECT teste.conferir(teste.tenta160($q$ UPDATE public.clientes SET anonimizado = true WHERE id = 'c160c000-0000-0000-0000-000000000001' $q$) LIKE '42501 %',
  '3. nem só marcando, sem apagar os dados');
SELECT teste.conferir(teste.tenta160($q$ UPDATE public.clientes SET nome = 'Sem Fiado Editado 160', telefone = '11916000101', endereco = 'Rua Nova, 160',
                                         data_nascimento = DATE '1991-06-11', observacoes = 'sem pimenta', documento = NULL, documento_tipo = NULL,
                                         updated_at = now() WHERE id = 'c160c000-0000-0000-0000-000000000001' $q$) = '1',
  '3. a caixa continua editando o cadastro, como o app faz (atualizarCliente)');
SELECT teste.conferir(teste.tenta160($q$ INSERT INTO public.clientes (nome, telefone) VALUES ('Novo do Caixa 160', '11916000111') $q$) = '1',
  '3. e cadastrando cliente novo');
RESET ROLE;
SELECT teste.conferir((SELECT NOT anonimizado AND nome = 'Sem Fiado Editado 160' AND telefone = '11916000101' FROM teste.cliente160(:SEM_FIADO)),
  '3. a edição da caixa ficou gravada, e o cliente não foi excluído');
SELECT teste.como_funcionario160('garcom', :A, :GABI); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.exclui160(:SEM_FIADO) LIKE '42501 %', '3. o garçom com Clientes é recusado pela função');
SELECT teste.conferir(teste.anonimiza_direto160(:SEM_FIADO) LIKE '42501 %', '3. e pelo UPDATE direto (o defeito)');
SELECT teste.conferir(teste.tenta160($q$ UPDATE public.clientes SET endereco = 'Rua do Garçom, 160', updated_at = now() WHERE id = 'c160c000-0000-0000-0000-000000000001' $q$) = '1',
  '3. e continua editando o cadastro');
RESET ROLE;
SELECT teste.como_funcionario160('garcom', :A, :TEO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.exclui160(:SEM_FIADO) LIKE '42501 %' AND teste.anonimiza_direto160(:SEM_FIADO) = '0',
  '3. o garçom sem Clientes nem enxerga o cliente');
RESET ROLE;
SELECT teste.conferir((SELECT NOT anonimizado FROM teste.cliente160(:SEM_FIADO)), '3. depois de tudo isso, o cliente continua no cadastro');
ROLLBACK;

-- 4. O rebaixado e o desligado, com o token antigo.
BEGIN;
SELECT teste.funcionarios160(); SELECT teste.clientes160();
SELECT teste.como_funcionario160('gerente', :A, :RITA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.exclui160(:SEM_FIADO) LIKE '42501 %', '4. a gerente rebaixada a caixa não exclui pela função');
SELECT teste.conferir(teste.anonimiza_direto160(:SEM_FIADO) LIKE '42501 %', '4. nem pelo UPDATE direto');
RESET ROLE;
SELECT teste.como_funcionario160('gerente', :A, :UGO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.exclui160(:SEM_FIADO) LIKE '42501 %' AND teste.anonimiza_direto160(:SEM_FIADO) LIKE '42501 %', '4. nem o gerente desligado');
RESET ROLE;
UPDATE public.users SET role = 'gerente' WHERE id = 16003;
SELECT teste.como_funcionario160('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.exclui160(:COM_FIADO) LIKE 'GMK01 %' AND teste.anonimiza_direto160(:COM_FIADO) LIKE 'GMK01 %',
  '4. a caixa promovida a gerente, ainda com o token de caixa, enxerga o fiado que a RLS esconderia');
RESET ROLE;
SELECT teste.conferir(teste.intacto160(:SEM_FIADO) AND teste.intacto160(:COM_FIADO), '4. ninguém foi excluído');
ROLLBACK;

-- 5. A outra loja nunca alcança.
BEGIN;
SELECT teste.funcionarios160(); SELECT teste.clientes160();
SELECT teste.como_funcionario160('admin', :B, :BETO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.exclui160(:SEM_FIADO) = 'P0002 Este cliente não está no cadastro deste estabelecimento.', '5. o administrador da loja B não exclui o cliente da loja A pela função');
SELECT teste.conferir(teste.anonimiza_direto160(:SEM_FIADO) = '0', '5. nem pelo UPDATE direto');
SELECT teste.conferir(teste.exclui160(:COM_FIADO) = 'P0002 Este cliente não está no cadastro deste estabelecimento.',
  '5. e a resposta é a mesma com ou sem fiado: não se descobre nada da loja A');
SELECT teste.conferir(public.cliente_tem_fiado_em_aberto(:COM_FIADO) IS FALSE, '5. a pergunta do fiado de um cliente da loja A responde não');
SELECT teste.conferir(teste.exclui160(:DA_LOJA_B) LIKE 'GMK01 %', '5. e o cliente da própria loja, com fiado, ele é recusado como na loja A');
RESET ROLE;
SELECT teste.como_funcionario160('admin', :A, :BETO); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.exclui160(:SEM_FIADO) LIKE '42501 %', '5. com um token que diz loja A, o login da loja B não é gerência ativa dela');
RESET ROLE;
SELECT teste.conferir(teste.intacto160(:SEM_FIADO) AND teste.intacto160(:COM_FIADO) AND teste.intacto160(:DA_LOJA_B), '5. ninguém foi excluído');
ROLLBACK;

-- 6. A gerência pelo UPDATE direto, o excluído que não volta e o DELETE.
BEGIN;
SELECT teste.funcionarios160(); SELECT teste.clientes160();
SELECT teste.como_funcionario160('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.anonimiza_direto160(:COM_FIADO) = 'GMK01 Este cliente ainda tem fiado em aberto. Registre o pagamento das contas em aberto antes de excluir.',
  '6. o gerente pelo UPDATE direto passa pela mesma conferência do fiado');
SELECT teste.conferir(teste.tenta160($q$ UPDATE public.clientes SET anonimizado = true WHERE id = 'c160c000-0000-0000-0000-000000000001' $q$) = '1',
  '6. sem fiado, o UPDATE direto do gerente exclui');
RESET ROLE;
SELECT teste.conferir(teste.apagado160(:SEM_FIADO), '6. e apaga os dados pessoais mesmo que o UPDATE só marque');
SELECT teste.como_funcionario160('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta160($q$ UPDATE public.clientes SET anonimizado = false WHERE id = 'c160c000-0000-0000-0000-000000000001' $q$)
                        = '42501 Este cliente foi excluído e não pode mais ser alterado.', '6. o excluído não volta');
SELECT teste.conferir(teste.tenta160($q$ UPDATE public.clientes SET nome = 'De Volta 160', telefone = '11916000001' WHERE id = 'c160c000-0000-0000-0000-000000000001' $q$) LIKE '42501 %',
  '6. nem ganha o nome e o telefone de volta');
SELECT teste.conferir(teste.exclui160(:SEM_FIADO) = '{"excluido": true, "ja_excluido": true}', '6. excluir de novo não é erro: a resposta que se perdeu não trava a tela');
SELECT teste.conferir(teste.tenta160($q$ DELETE FROM public.clientes WHERE id = 'c160c000-0000-0000-0000-000000000002' $q$) = '0',
  '6. ninguém apaga a linha do cliente com fiado, nem a gerência');
RESET ROLE;
SELECT teste.como_funcionario160('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.tenta160($q$ DELETE FROM public.clientes WHERE id = 'c160c000-0000-0000-0000-000000000003' $q$) = '0', '6. nem a administradora');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1 FROM public.lancamentos WHERE cliente_id = :COM_FIADO), '6. o fiado continua preso ao cliente');
ROLLBACK;

-- 7. O visitante, a mensalidade e o servidor.
BEGIN;
SELECT teste.funcionarios160(); SELECT teste.clientes160();
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true); SET LOCAL ROLE anon;
SELECT teste.conferir(teste.exclui160(:SEM_FIADO) LIKE '42501 %', '7. o visitante não chama a função');
SELECT teste.conferir(teste.tenta160($q$ SELECT public.cliente_tem_fiado_em_aberto('c160c000-0000-0000-0000-000000000002') $q$) LIKE '42501 %',
  '7. nem pergunta pelo fiado');
RESET ROLE;
DELETE FROM public.assinaturas WHERE tenant_id = :A;
INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias) VALUES (:A, 'cancelado', current_date + 30, 3);
SELECT teste.como_funcionario160('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.exclui160(:SEM_FIADO) = '42501 O estabelecimento está bloqueado pela mensalidade.', '7. com a mensalidade bloqueada, a gerência não exclui');
RESET ROLE;
SELECT teste.conferir(teste.intacto160(:SEM_FIADO), '7. e o cliente continua');
ROLLBACK;

-- 8. A pergunta do fiado só responde à gerência.
BEGIN;
SELECT teste.funcionarios160(); SELECT teste.clientes160();
SELECT teste.como_funcionario160('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(public.cliente_tem_fiado_em_aberto(:COM_FIADO) IS NULL AND public.cliente_tem_fiado_em_aberto(:SEM_FIADO) IS NULL,
  '8. a caixa, que a RLS não deixa ler o fiado, não descobre quem deve pela pergunta');
RESET ROLE;
SELECT teste.como_funcionario160('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(public.cliente_tem_fiado_em_aberto(:COM_FIADO) IS TRUE AND public.cliente_tem_fiado_em_aberto(:SEM_FIADO) IS FALSE,
  '8. o gerente recebe a resposta certa');
RESET ROLE;
ROLLBACK;

-- 10. As provas das duas decisões de tela da rodada (TD068, itens 2 e 3), lidas
-- com o token de cada um, como o app lê.
-- Item 2: o cadeado do Relatório pode abrir a tela para a caixa, porque o banco
-- já entrega a ela, com o token dela, o que o Relatório mostra nas abas que ela
-- vê: as vendas com itens e pagamentos (Vendas e Delivery), os fechamentos e as
-- comandas canceladas do arquivo. Com a tela aberta, os números chegam.
-- Item 3: a lista da aba Acessos vem de users, e o banco só a entrega inteira
-- ao administrador; o gerente lê só a própria linha. Por isso a aba é do
-- administrador.
BEGIN;
SELECT teste.funcionarios160();
INSERT INTO public.vendas (id, total, at, tenant_id) VALUES ('venda-160', 42, now(), :A), ('venda-160-b', 99, now(), :B);
INSERT INTO public.venda_itens (venda_id, nome, preco, qtd, tenant_id) VALUES ('venda-160', 'Café 160', 42, 1, :A);
INSERT INTO public.venda_pagamentos (venda_id, metodo, valor, tenant_id) VALUES ('venda-160', 'dinheiro', 42, :A);
INSERT INTO public.fechamentos (id, data, tenant_id) VALUES (16001, '{"user": "carla160", "totalVendas": 42}', :A);
INSERT INTO public.comandas_arquivadas (id, dados, tenant_id) VALUES ('comanda-160', '{"status": "cancelada", "items": []}', :A);
INSERT INTO public.operator_logs (operator_id, action_type, payload, tenant_id) VALUES ('gil160', 'auth:login', '{"msg": "entrou 160"}', :A);
SELECT teste.como_funcionario160('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT array_agg(id) = ARRAY['venda-160'] FROM public.vendas WHERE id LIKE 'venda-160%')
                      AND (SELECT count(*) = 1 FROM public.venda_itens WHERE venda_id = 'venda-160') AND (SELECT count(*) = 1 FROM public.venda_pagamentos WHERE venda_id = 'venda-160'),
  '10. a caixa lê as vendas da loja dela, com itens e pagamentos, e não as da loja B');
SELECT teste.conferir((SELECT count(*) = 1 FROM public.fechamentos WHERE id = 16001) AND (SELECT count(*) = 1 FROM public.comandas_arquivadas WHERE id = 'comanda-160'),
  '10. e os fechamentos e as comandas canceladas: o Relatório aberto pelo cadeado mostra números de verdade');
SELECT teste.conferir((SELECT count(*) = 0 FROM public.operator_logs), '10. o histórico de ações não chega a ela, e a aba dele continua da gerência');
RESET ROLE;
SELECT teste.como_funcionario160('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT array_agg(username) = ARRAY['gil160'] FROM public.users WHERE active), '10. o gerente lê só a própria linha de usuários');
SELECT teste.conferir((SELECT count(*) = 1 FROM public.operator_logs WHERE payload ->> 'msg' = 'entrou 160'), '10. e lê o histórico de ações');
RESET ROLE;
SELECT teste.como_funcionario160('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir((SELECT count(*) = 6 FROM public.users WHERE active AND username LIKE '%160'), '10. a administradora lê a equipe ativa inteira da loja dela');
RESET ROLE;
ROLLBACK;

-- 9. A venda fiado gravada ao mesmo tempo que a exclusão. A caixa grava o fiado
-- do cliente e a gravação ainda não terminou; a gerente pede a exclusão do mesmo
-- cliente. A exclusão espera a venda terminar e então enxerga o fiado novo: sem
-- essa espera, ela conferia antes, não via nada e apagava o cliente que acabou
-- de ficar devendo.
CREATE EXTENSION IF NOT EXISTS dblink WITH SCHEMA teste;
SELECT teste.funcionarios160(); SELECT teste.clientes160();
SELECT set_config('teste.conexao160', format('dbname=%s host=%s port=%s user=postgres', current_database(),
  split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port')), false);
SELECT teste.dblink_connect('gil160', current_setting('teste.conexao160')), teste.dblink_connect('carla160', current_setting('teste.conexao160'));
SELECT teste.dblink_exec('gil160', $q$ BEGIN; SET LOCAL statement_timeout = '15s'; DO $d$ BEGIN PERFORM teste.como_funcionario160('gerente', 'aaaaaaaa-0000-0000-0000-000000000001', 'c1600000-0000-0000-0000-000000000002'); END $d$; SET LOCAL ROLE authenticated $q$),
       teste.dblink_exec('carla160', $q$ BEGIN; SET LOCAL statement_timeout = '15s'; DO $d$ BEGIN PERFORM teste.como_funcionario160('caixa', 'aaaaaaaa-0000-0000-0000-000000000001', 'c1600000-0000-0000-0000-000000000003'); END $d$; SET LOCAL ROLE authenticated $q$);
SELECT teste.conferir((SELECT r = '1' FROM teste.dblink('carla160', $q$ SELECT teste.tenta160($s$ INSERT INTO public.lancamentos (tipo, categoria, descricao, valor, competencia, status, origem, cliente_id)
  VALUES ('receita', 'vendas', 'Fiado da corrida 160', 25, current_date, 'previsto', 'venda', 'c160c000-0000-0000-0000-000000000001') $s$) $q$) AS t(r text)),
  '9. a caixa grava uma venda fiado para o cliente, e a gravação ainda não terminou');
SELECT teste.dblink_send_query('gil160', $q$ SELECT teste.exclui160('c160c000-0000-0000-0000-000000000001') $q$);
SELECT pg_sleep(0.5);
SELECT teste.conferir(teste.dblink_is_busy('gil160') = 1, '9. a exclusão do mesmo cliente espera a venda terminar');
SELECT teste.dblink_exec('carla160', 'COMMIT');
SELECT teste.conferir((SELECT r LIKE 'GMK01 %' FROM teste.dblink_get_result('gil160') AS t(r text)), '9. terminada a venda, a exclusão enxerga o fiado novo e recusa');
SELECT count(*) FROM teste.dblink_get_result('gil160') AS t(r text);
SELECT teste.dblink_exec('gil160', 'COMMIT');
SELECT teste.conferir(teste.intacto160(:SEM_FIADO), '9. e o cliente que ficou devendo continua no cadastro');
SELECT teste.dblink_disconnect('gil160'), teste.dblink_disconnect('carla160');

-- Limpeza: o bloco 9 gravou de verdade.
DELETE FROM public.lancamentos WHERE cliente_id::text LIKE 'c160c000-%';
DELETE FROM public.clientes WHERE id::text LIKE 'c160c000-%' OR nome LIKE '% 160';
DELETE FROM public.users WHERE id BETWEEN 16001 AND 16030;
DELETE FROM auth.users WHERE id::text LIKE 'c1600000-%';
DROP FUNCTION teste.clientes160(), teste.funcionarios160(), teste.intacto160(uuid), teste.apagado160(uuid), teste.cliente160(uuid),
  teste.anonimiza_direto160(uuid), teste.exclui160(uuid), teste.tenta160(text), teste.como_funcionario160(text, uuid, uuid);
