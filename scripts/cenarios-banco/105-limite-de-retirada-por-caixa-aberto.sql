-- Cenários da 20270214 (TD047, rodada 211): o limite de retirada do caixa vale
-- para a soma das retiradas sem senha do caixa aberto, e não para cada uma.
--
-- Antes (20270210), a registrar_movimento_caixa só pedia a senha do gerente ou
-- admin quando a retirada sozinha passava do limite: o caixa fazia quantas
-- retiradas abaixo do limite quisesse, sem senha, pela janela ou pela API.
-- Agora a função soma as retiradas sem quem autorizou da sessão do caixa
-- aberto (ou das últimas 24 horas, sem sessão válida), pede a senha quando a
-- soma com esta passa do limite, e as retiradas do estabelecimento passam uma
-- de cada vez. Decisões do dono: só as sem senha entram na soma, a soma vale
-- por caixa aberto, e o reforço de troco não desconta.
--
-- Ajuste 1 da revisão: a sessão só vale como data com fuso (bloco 10); a recusa
-- senha_necessaria manda em 'limite' o que ainda cabe sem senha, para a aba
-- velha abrir o campo da senha, e o limite inteiro em 'limite_total'; e a
-- gerência sem senha grava sempre o próprio nome, então nunca entra na soma
-- (bloco 3).
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set CARLA '''c1050000-0000-0000-0000-00000000000a'''
\set GIL '''c1050000-0000-0000-0000-00000000000b'''
\set ANA '''c1050000-0000-0000-0000-00000000000e'''
\set BIA '''c1050000-0000-0000-0000-000000000010'''

-- JWT de um funcionário com conta de login (sub), como o PostgREST monta.
CREATE OR REPLACE FUNCTION teste.como_funcionario105(p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant)
  )::text, true);
$$;
-- A função como quem está logado: o json, ou {"erro": "SQLSTATE mensagem"}.
CREATE OR REPLACE FUNCTION teste.mov105(p_tipo text, p_valor numeric, p_motivo text, p_senha text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RETURN public.registrar_movimento_caixa(p_tipo, p_valor, p_motivo, p_senha)::jsonb;
EXCEPTION WHEN others THEN
  RETURN jsonb_build_object('erro', SQLSTATE || ' ' || SQLERRM);
END $$;
-- Gravou, com quem autorizou (NULL quando não precisou de senha).
CREATE OR REPLACE FUNCTION teste.gravou105(p_resposta jsonb, p_autorizado text) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_resposta ->> 'registrado' = 'true'
     AND (p_resposta -> 'movimento' ->> 'autorizado_por') IS NOT DISTINCT FROM p_autorizado;
$$;
-- Pediu a senha, dizendo quanto já saiu sem senha neste caixa.
CREATE OR REPLACE FUNCTION teste.pediu_senha105(p_resposta jsonb, p_ja_retirado numeric) RETURNS boolean LANGUAGE sql AS $$
  SELECT p_resposta ->> 'registrado' = 'false'
     AND p_resposta ->> 'recusa' = 'senha_necessaria'
     AND (p_resposta ->> 'ja_retirado')::numeric = p_ja_retirado;
$$;
GRANT EXECUTE ON FUNCTION teste.como_funcionario105(text, uuid, uuid), teste.mov105(text, numeric, text, text),
  teste.gravou105(jsonb, text), teste.pediu_senha105(jsonb, numeric) TO anon, authenticated;

-- Funcionários. Loja A: Carla (caixa), Gil (gerente, 'senha-do-gil') e Ana
-- (admin, 'senha-da-ana'). Loja B: Bia (caixa) e Beto (gerente).
CREATE OR REPLACE FUNCTION teste.funcionarios105() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email, encrypted_password) VALUES
    ('c1050000-0000-0000-0000-00000000000a', 'caixa105@loja.test', extensions.crypt('senha-da-carla', extensions.gen_salt('bf'))),
    ('c1050000-0000-0000-0000-00000000000b', 'gerente105@loja.test', extensions.crypt('senha-do-gil', extensions.gen_salt('bf'))),
    ('c1050000-0000-0000-0000-00000000000e', 'admin105@loja.test', extensions.crypt('senha-da-ana', extensions.gen_salt('bf'))),
    ('c1050000-0000-0000-0000-000000000010', 'caixab105@loja.test', extensions.crypt('senha-da-bia', extensions.gen_salt('bf'))),
    ('c1050000-0000-0000-0000-00000000000d', 'gerenteb105@loja.test', extensions.crypt('senha-do-beto', extensions.gen_salt('bf')));
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id) VALUES
    (10501, 'Carla do Caixa', 'carla105', 'caixa', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1050000-0000-0000-0000-00000000000a'),
    (10502, 'Gil Gerente', 'gil105', 'gerente', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1050000-0000-0000-0000-00000000000b'),
    (10503, 'Ana Admin', 'ana105', 'admin', true, 'aaaaaaaa-0000-0000-0000-000000000001', 'c1050000-0000-0000-0000-00000000000e'),
    (10504, 'Bia do Caixa B', 'bia105', 'caixa', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1050000-0000-0000-0000-000000000010'),
    (10505, 'Beto Gerente B', 'beto105', 'gerente', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'c1050000-0000-0000-0000-00000000000d');
$$;

-- O caixa do estabelecimento como o app grava na tabela `config`: aberto,
-- limite da sangria e começo da sessão. NULL não grava a chave. Desde a
-- 20270215 (TD044, rodada 213) a retirada não passa do dinheiro na gaveta:
-- o fundo vem grande, para as conferências daqui não dependerem dele (a
-- gaveta tem o cenário 106).
CREATE OR REPLACE FUNCTION teste.caixa105(p_tenant uuid, p_aberto jsonb, p_limite jsonb DEFAULT NULL,
                                          p_sessao jsonb DEFAULT '"2026-12-19T08:00:00+00:00"') RETURNS void LANGUAGE sql AS $$
  DELETE FROM public.config WHERE tenant_id = p_tenant AND key IN ('caixa_aberto', 'limite_sangria', 'sessao_aberta_em', 'fundo_atual');
  INSERT INTO public.config (tenant_id, key, value)
  SELECT p_tenant, t.k, t.v
    FROM (VALUES ('caixa_aberto', p_aberto), ('limite_sangria', p_limite), ('sessao_aberta_em', p_sessao), ('fundo_atual', '100000'::jsonb)) AS t(k, v)
   WHERE t.v IS NOT NULL;
$$;
-- Movimentos gravados no estabelecimento, contados como dono do banco.
CREATE OR REPLACE FUNCTION teste.movimentos105(p_tenant uuid) RETURNS bigint LANGUAGE sql AS $$
  SELECT count(*) FROM public.caixa_movimentos WHERE tenant_id = p_tenant;
$$;
-- O que saiu sem senha no estabelecimento, contado como dono do banco.
CREATE OR REPLACE FUNCTION teste.sem_senha105(p_tenant uuid) RETURNS numeric LANGUAGE sql AS $$
  SELECT COALESCE(sum(valor), 0) FROM public.caixa_movimentos
   WHERE tenant_id = p_tenant AND tipo = 'sangria' AND autorizado_por IS NULL;
$$;
-- As falhas de senha contadas para um login (0 sem linha).
CREATE OR REPLACE FUNCTION teste.falhas105(p_sub uuid) RETURNS integer LANGUAGE sql AS $$
  SELECT COALESCE((SELECT falhas FROM public.senha_admin_tentativas WHERE auth_id = p_sub), 0);
$$;

-- 1. O defeito: com o limite de R$ 200,00, a caixa tirava 150 e depois 80, sem
-- senha, cada uma abaixo do limite, somando 230. Agora a segunda pede a senha.
-- E várias pequenas: somando exatamente o limite passa, um centavo a mais não.
BEGIN;
SELECT teste.funcionarios105();
SELECT teste.caixa105(:A, 'true');
SELECT teste.como_funcionario105('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou105(teste.mov105('sangria', 150, 'levado ao cofre'), NULL),
  '1. a caixa tira 150 sem senha, abaixo do limite de 200');
SELECT teste.conferir(teste.pediu_senha105(teste.mov105('sangria', 80, 'levado ao cofre'), 150),
  '1. a de 80, que somada à primeira passa do limite, pede a senha (o defeito: antes passava sem senha)');
SELECT teste.conferir(teste.mov105('sangria', 80, 'levado ao cofre')
  = '{"registrado": false, "recusa": "senha_necessaria", "mensagem": "Retirada acima do limite precisa da senha de um gerente ou admin.", "limite": 50, "limite_total": 200, "ja_retirado": 150}'::jsonb,
  '1. a recusa diz o que ainda cabe sem senha (50, para a aba velha abrir o campo da senha), o limite inteiro e quanto já saiu sem senha');
SELECT teste.conferir(teste.gravou105(teste.mov105('sangria', 50, 'troco miúdo'), NULL),
  '1. a de 50 passa: somando exatamente o limite (150 + 50 = 200) não pede senha, como no app');
SELECT teste.conferir(teste.pediu_senha105(teste.mov105('sangria', 0.01, 'um centavo'), 200),
  '1. depois dela, nem um centavo sai sem senha');
SELECT teste.conferir(teste.mov105('sangria', 10, 'troco miúdo') ->> 'limite' = '0.01'
                  AND teste.mov105('sangria', 10, 'troco miúdo') ->> 'limite_total' = '200',
  '1. com o limite gasto, o que ainda cabe vai como um centavo, nunca zero: a aba velha leria zero como o limite padrão');
RESET ROLE;
SELECT teste.conferir(teste.movimentos105(:A) = 2 AND teste.sem_senha105(:A) = 200,
  '1. só as duas que cabem no limite foram gravadas, somando 200 sem senha');
SELECT teste.conferir(teste.falhas105(:CARLA) = 0, '1. pedir a senha pela soma não gasta tentativa');
ROLLBACK;

-- 2. A retirada autorizada pela senha não gasta o limite (o exemplo do dono):
-- limite 200; tira 150 sem senha; a de 60 pede a senha (150 + 60 > 200); com a
-- senha do Gil, grava; depois dela, uma de 30 ainda passa sem senha.
BEGIN;
SELECT teste.funcionarios105();
SELECT teste.caixa105(:A, 'true');
SELECT teste.como_funcionario105('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou105(teste.mov105('sangria', 150, 'levado ao cofre'), NULL), '2. 150 sem senha');
SELECT teste.conferir(teste.pediu_senha105(teste.mov105('sangria', 60, 'levado ao cofre'), 150), '2. a de 60 pede a senha');
SELECT teste.conferir(teste.gravou105(teste.mov105('sangria', 60, 'levado ao cofre', 'senha-do-gil'), 'Gil Gerente'),
  '2. com a senha do Gil, a de 60 grava, autorizada por ele');
SELECT teste.conferir(teste.gravou105(teste.mov105('sangria', 30, 'troco miúdo'), NULL),
  '2. a de 30 passa sem senha: a autorizada não gastou o limite (150 + 30 = 180)');
SELECT teste.conferir(teste.pediu_senha105(teste.mov105('sangria', 30, 'troco miúdo'), 180),
  '2. a seguinte de 30 passa do limite (180 + 30 = 210) e pede a senha');
SELECT teste.conferir(teste.gravou105(teste.mov105('sangria', 500, 'pagamento do gás', 'senha-da-ana'), 'Ana Admin'),
  '2. com a senha, qualquer valor grava, autorizado pela dona da senha');
RESET ROLE;
SELECT teste.conferir(teste.movimentos105(:A) = 4 AND teste.sem_senha105(:A) = 180,
  '2. foram quatro, e só as duas sem senha somam 180');
ROLLBACK;

-- 3. A gerência ativa (gerente ou admin) que retira sem senha, como no
-- pagamento de entregador (TD045), grava sempre o próprio nome em "autorizado
-- por", abaixo ou acima do limite (ajuste 1 da revisão, decisão do
-- integrador), e por isso nunca entra na soma. Antes do ajuste, dependia da
-- ordem: abaixo da soma ela gravava sem quem autorizou e gastava o limite da
-- caixa; acima, gravava com o próprio nome e ficava fora.
BEGIN;
SELECT teste.funcionarios105();
SELECT teste.caixa105(:A, 'true');
SELECT teste.como_funcionario105('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.mov105('sangria', 150, 'levado ao cofre');
RESET ROLE;
SELECT teste.como_funcionario105('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou105(teste.mov105('sangria', 80, 'Pagamento entregador João, 2 entregas'), 'Gil Gerente'),
  '3. o gerente paga o entregador sem senha com a soma acima do limite, com o próprio nome');
RESET ROLE;
SELECT teste.como_funcionario105('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou105(teste.mov105('sangria', 50, 'troco miúdo'), NULL),
  '3. o pagamento com o nome do gerente não gastou o limite da caixa (150 + 50 = 200)');
RESET ROLE;
SELECT teste.conferir(teste.sem_senha105(:A) = 200, '3. sem senha saíram 200');
ROLLBACK;

-- O exemplo do revisor: três pagamentos de 60 pela gerência, todos abaixo do
-- limite, e depois a caixa tira 30. Antes do ajuste, os três somavam 180 sem
-- quem autorizou e a de 30 da caixa pedia a senha (180 + 30 > 200).
BEGIN;
SELECT teste.funcionarios105();
SELECT teste.caixa105(:A, 'true');
SELECT teste.como_funcionario105('gerente', :A, :GIL); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou105(teste.mov105('sangria', 60, 'Pagamento entregador Rui, 1 entrega'), 'Gil Gerente'),
  '3. o pagamento abaixo do limite também grava com o próprio nome do gerente');
SELECT teste.conferir(teste.gravou105(teste.mov105('sangria', 60, 'Pagamento entregador Leo, 1 entrega'), 'Gil Gerente')
                  AND teste.gravou105(teste.mov105('sangria', 60, 'Pagamento entregador Ivo, 1 entrega'), 'Gil Gerente'),
  '3. os três pagamentos de 60 ficam com o nome do gerente');
RESET ROLE;
SELECT teste.como_funcionario105('admin', :A, :ANA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou105(teste.mov105('sangria', 50, 'Pagamento entregador Rita, 1 entrega'), 'Ana Admin'),
  '3. a admin abaixo do limite também grava com o próprio nome');
RESET ROLE;
SELECT teste.como_funcionario105('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou105(teste.mov105('sangria', 30, 'troco miúdo'), NULL),
  '3. depois dos pagamentos da gerência, a de 30 da caixa passa sem senha: eles não gastaram o limite dela');
SELECT teste.conferir(teste.gravou105(teste.mov105('sangria', 170, 'levado ao cofre'), NULL)
                  AND teste.pediu_senha105(teste.mov105('sangria', 0.01, 'um centavo'), 200),
  '3. a caixa tem o limite inteiro só para ela: 30 + 170 = 200 passa, e depois nem um centavo');
RESET ROLE;
SELECT teste.conferir(teste.sem_senha105(:A) = 200 AND teste.movimentos105(:A) = 6,
  '3. sem senha saíram só as 200 da caixa, e os quatro pagamentos ficaram fora da soma');
ROLLBACK;

-- 4. Outra sessão e outro estabelecimento não entram na soma. Abrir o caixa de
-- novo começa do zero (decisão do dono), e a loja B soma só as dela.
BEGIN;
SELECT teste.funcionarios105();
SELECT teste.caixa105(:A, 'true');
SELECT teste.caixa105(:B, 'true');
SELECT teste.como_funcionario105('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou105(teste.mov105('sangria', 180, 'levado ao cofre'), NULL), '4. a loja A tira 180 sem senha');
RESET ROLE;
SELECT teste.como_funcionario105('caixa', :B, :BIA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou105(teste.mov105('sangria', 190, 'levado ao cofre'), NULL),
  '4. a loja B tira 190 sem senha na mesma hora: a soma da loja A não vale lá');
RESET ROLE;
SELECT teste.como_funcionario105('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou105(teste.mov105('sangria', 20, 'troco miúdo'), NULL),
  '4. na loja A, a de 20 passa: as 190 da loja B não entram (180 + 20 = 200)');
SELECT teste.conferir(teste.pediu_senha105(teste.mov105('sangria', 10, 'troco miúdo'), 200), '4. e a de 10 já pede a senha');
RESET ROLE;
-- O caixa fecha e abre de novo: outra sessão.
SELECT teste.caixa105(:A, 'false');
SELECT teste.como_funcionario105('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.mov105('sangria', 10, 'troco miúdo') ->> 'erro' LIKE 'GMC04 %',
  '4. com o caixa fechado, a recusa continua sendo a do caixa fechado');
RESET ROLE;
SELECT teste.caixa105(:A, 'true', NULL, '"2026-12-19T15:00:00+00:00"');
SELECT teste.como_funcionario105('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou105(teste.mov105('sangria', 150, 'levado ao cofre'), NULL),
  '4. aberto de novo, a soma começa do zero: 150 passa sem senha');
SELECT teste.conferir(teste.pediu_senha105(teste.mov105('sangria', 60, 'levado ao cofre'), 150),
  '4. e a de 60 pede a senha só pelas 150 desta sessão');
RESET ROLE;
SELECT teste.como_funcionario105('caixa', :B, :BIA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou105(teste.mov105('sangria', 10, 'troco miúdo'), NULL)
                  AND teste.pediu_senha105(teste.mov105('sangria', 0.01, 'um centavo'), 200),
  '4. a loja B soma só as dela: 190 + 10 passa, e depois nem um centavo');
RESET ROLE;
SELECT teste.conferir(teste.sem_senha105(:A) = 350 AND teste.sem_senha105(:B) = 200,
  '4. cada loja com as suas: 350 na A, em duas sessões, e 200 na B');
ROLLBACK;

-- 5. O reforço de troco não desconta da soma (senão um reforço falso liberaria
-- o limite) e continua sem senha, com qualquer soma.
BEGIN;
SELECT teste.funcionarios105();
SELECT teste.caixa105(:A, 'true');
SELECT teste.como_funcionario105('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.mov105('sangria', 150, 'levado ao cofre');
SELECT teste.conferir(teste.gravou105(teste.mov105('suprimento', 500, 'reforço de troco'), NULL),
  '5. o reforço de troco passa sem senha, com a soma em 150');
SELECT teste.conferir(teste.pediu_senha105(teste.mov105('sangria', 60, 'levado ao cofre'), 150),
  '5. e não desconta: a de 60 continua pedindo a senha, com 150 já retirados');
SELECT teste.conferir(teste.gravou105(teste.mov105('suprimento', 1000, 'reforço de troco'), NULL),
  '5. reforço acima do limite também passa sem senha');
RESET ROLE;
SELECT teste.conferir(teste.sem_senha105(:A) = 150 AND teste.movimentos105(:A) = 3, '5. só a retirada de 150 está na soma');
ROLLBACK;

-- 6. Sem sessão válida na config, a soma é a das retiradas sem senha das
-- últimas 24 horas: mais estrito, e o caixa não zera a soma apagando a chave.
BEGIN;
SELECT teste.funcionarios105();
SELECT teste.caixa105(:A, 'true', NULL, NULL);
-- Retiradas antigas, gravadas como dono do banco: uma de 23 horas atrás (outra
-- sessão), uma de 25 horas atrás e uma autorizada de 1 hora atrás.
INSERT INTO public.caixa_movimentos (tenant_id, tipo, valor, motivo, autor, autorizado_por, sessao_aberta_em, created_at) VALUES
  (:A, 'sangria', 120, 'cofre', 'carla105', NULL, '2026-12-18T08:00:00+00:00', now() - interval '23 hours'),
  (:A, 'sangria', 100, 'cofre', 'carla105', NULL, NULL, now() - interval '25 hours'),
  (:A, 'sangria', 500, 'cofre', 'carla105', 'Gil Gerente', NULL, now() - interval '1 hour'),
  (:B, 'sangria', 190, 'cofre', 'bia105', NULL, NULL, now() - interval '1 hour');
SELECT teste.como_funcionario105('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou105(teste.mov105('sangria', 70, 'levado ao cofre'), NULL),
  '6. sem sessão, a de 70 passa: das últimas 24 horas, só as 120 sem senha desta loja contam (120 + 70 = 190)');
SELECT teste.conferir(teste.pediu_senha105(teste.mov105('sangria', 20, 'levado ao cofre'), 190),
  '6. e a de 20 pede a senha: a de 25 horas atrás, a autorizada e a da loja B ficam fora');
RESET ROLE;
SELECT teste.conferir((SELECT sessao_aberta_em IS NULL FROM public.caixa_movimentos WHERE tenant_id = :A AND valor = 70),
  '6. a retirada sem sessão é gravada sem sessão, como antes');
SELECT teste.caixa105(:A, 'true', NULL, '"ontem de manhã"');
SELECT teste.como_funcionario105('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.pediu_senha105(teste.mov105('sangria', 20, 'levado ao cofre'), 190),
  '6. sessão ilegível é o mesmo que sem sessão');
RESET ROLE;
ROLLBACK;

BEGIN;
SELECT teste.funcionarios105();
SELECT teste.caixa105(:A, 'true');
SELECT teste.como_funcionario105('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.mov105('sangria', 150, 'levado ao cofre');
-- A caixa podia apagar a chave da sessão pela API (regra
-- config_write_caixa_sessao) para zerar a soma. Desde a 20270215 (TD046) ela
-- não grava mais a chave (cenário 106); a chave apagada aqui é pelo dono do
-- banco, para conferir a soma sem sessão.
RESET ROLE;
DELETE FROM public.config WHERE tenant_id = :A AND key = 'sessao_aberta_em';
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.config WHERE tenant_id = :A AND key = 'sessao_aberta_em'),
  '6. a chave da sessão foi apagada');
SELECT teste.como_funcionario105('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.pediu_senha105(teste.mov105('sangria', 60, 'levado ao cofre'), 150),
  '6. apagar a chave não zera a soma: as 150 das últimas 24 horas continuam contando');
RESET ROLE;
ROLLBACK;

-- 7. A recusa devolve o que ainda cabe sem senha, o limite do estabelecimento
-- e quanto já saiu sem senha, e não grava nem gasta tentativa.
BEGIN;
SELECT teste.funcionarios105();
SELECT teste.caixa105(:A, 'true', '" 300 "');
SELECT teste.como_funcionario105('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.mov105('sangria', 250.5, 'levado ao cofre');
SELECT teste.conferir(teste.mov105('sangria', 60, 'levado ao cofre')
  = '{"registrado": false, "recusa": "senha_necessaria", "mensagem": "Retirada acima do limite precisa da senha de um gerente ou admin.", "limite": 49.5, "limite_total": 300, "ja_retirado": 250.5}'::jsonb,
  '7. a recusa traz o que ainda cabe sem senha (49,50), o limite desta loja (em texto vale como número) e as 250,50 já retiradas');
SELECT teste.conferir(teste.mov105('sangria', 60, 'levado ao cofre', '   ') ->> 'recusa' = 'senha_necessaria',
  '7. senha em branco é o mesmo que sem senha');
RESET ROLE;
SELECT teste.conferir(teste.movimentos105(:A) = 1 AND teste.falhas105(:CARLA) = 0,
  '7. a recusa não grava e não gasta tentativa');
ROLLBACK;

-- 8. A senha errada conta a falha e não grava, e a certa grava o dono dela.
BEGIN;
SELECT teste.funcionarios105();
SELECT teste.caixa105(:A, 'true');
SELECT teste.como_funcionario105('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.mov105('sangria', 150, 'levado ao cofre');
SELECT teste.conferir(teste.mov105('sangria', 60, 'levado ao cofre', 'errada')
  = '{"registrado": false, "recusa": "senha_incorreta", "mensagem": "Senha incorreta. Só gerente ou admin pode autorizar a retirada."}'::jsonb,
  '8. a senha errada pela soma devolve a recusa da senha');
RESET ROLE;
SELECT teste.conferir(teste.falhas105(:CARLA) = 1 AND teste.movimentos105(:A) = 1,
  '8. a falha fica contada, e nada foi gravado');
SELECT teste.como_funcionario105('caixa', :A, :CARLA); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.gravou105(teste.mov105('sangria', 60, 'levado ao cofre', 'senha-do-gil'), 'Gil Gerente'),
  '8. com a certa, grava e quem autorizou é o Gil');
RESET ROLE;
ROLLBACK;

-- 9. A corrida: dois aparelhos do mesmo caixa retiram ao mesmo tempo, em duas
-- conexões do banco (dblink), cada uma na sua transação. Primeiro, com a trava
-- tirada da função, para mostrar que a corrida existe: cada uma lê a soma sem
-- a outra, e as duas passam sem senha. Depois, com a função da migration: a
-- segunda espera a primeira terminar, lê a soma com ela, e pede a senha. A
-- trava é do estabelecimento: a loja B não espera a loja A.
CREATE EXTENSION IF NOT EXISTS dblink WITH SCHEMA teste;
CREATE OR REPLACE FUNCTION teste.aparelho105(p_conexao text, p_papel text, p_tenant uuid, p_sub uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM teste.dblink_connect(p_conexao, format('host=%s port=%s dbname=%s user=%s',
    split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port'), current_database(), current_user));
  PERFORM teste.dblink_exec(p_conexao, 'BEGIN');
  PERFORM teste.dblink_exec(p_conexao, 'SET LOCAL statement_timeout = ''15s''');
  PERFORM teste.dblink_exec(p_conexao, format('SET LOCAL "request.jwt.claims" = %L', json_build_object(
    'sub', p_sub, 'role', 'authenticated',
    'app_metadata', json_build_object('gastro_role', p_papel, 'tenant_id', p_tenant))::text));
  PERFORM teste.dblink_exec(p_conexao, 'SET LOCAL ROLE authenticated');
END $$;
CREATE OR REPLACE FUNCTION teste.retirar105(p_conexao text, p_valor numeric) RETURNS jsonb LANGUAGE sql AS $$
  SELECT r::jsonb FROM teste.dblink(p_conexao,
    format('SELECT public.registrar_movimento_caixa(''sangria'', %s, ''levado ao cofre'')::text', p_valor)) AS t(r text);
$$;
CREATE OR REPLACE FUNCTION teste.retirar_sem_esperar105(p_conexao text, p_valor numeric) RETURNS integer LANGUAGE sql AS $$
  SELECT teste.dblink_send_query(p_conexao,
    format('SELECT public.registrar_movimento_caixa(''sangria'', %s, ''levado ao cofre'')::text', p_valor));
$$;
CREATE OR REPLACE FUNCTION teste.resposta105(p_conexao text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  v jsonb;
BEGIN
  SELECT r::jsonb INTO v FROM teste.dblink_get_result(p_conexao) AS t(r text);
  -- O dblink pede mais uma leitura, vazia, antes de a conexão aceitar outro comando.
  PERFORM 1 FROM teste.dblink_get_result(p_conexao) AS t(r text);
  RETURN v;
END $$;
CREATE OR REPLACE FUNCTION teste.esperando_trava105() RETURNS boolean LANGUAGE sql AS $$
  SELECT EXISTS (SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND NOT granted);
$$;

-- Os funcionários e o caixa ficam gravados, para as outras conexões verem.
SELECT teste.funcionarios105();
SELECT teste.caixa105(:A, 'true');
SELECT teste.caixa105(:B, 'true');

-- Sem a trava: a função vigente com a linha da trava tirada.
DO $$
DECLARE
  v_def text := pg_get_functiondef('public.registrar_movimento_caixa(text, numeric, text, text)'::regprocedure);
  v_trava text := 'PERFORM pg_advisory_xact_lock(hashtextextended(''caixa_retirada:'' || v_tenant::text, 0));';
BEGIN
  PERFORM teste.conferir(position(v_trava in v_def) > 0, '9. a função vigente tem a trava do estabelecimento');
  EXECUTE replace(v_def, v_trava, 'NULL;');
END $$;
SELECT teste.aparelho105('aparelho1_105', 'caixa', :A, :CARLA);
SELECT teste.aparelho105('aparelho2_105', 'caixa', :A, :CARLA);
SELECT teste.conferir(teste.gravou105(teste.retirar105('aparelho1_105', 150), NULL), '9. sem a trava, o aparelho 1 tira 150 sem senha');
SELECT teste.conferir(teste.gravou105(teste.retirar105('aparelho2_105', 150), NULL),
  '9. sem a trava, o aparelho 2 também tira 150 sem senha ao mesmo tempo: a corrida existe');
SELECT teste.dblink_exec('aparelho1_105', 'COMMIT');
SELECT teste.dblink_exec('aparelho2_105', 'COMMIT');
SELECT teste.dblink_disconnect('aparelho1_105');
SELECT teste.dblink_disconnect('aparelho2_105');
SELECT teste.conferir(teste.sem_senha105(:A) = 300, '9. sem a trava, saíram 300 sem senha com o limite em 200');

-- Com a trava: a função da migration de volta.
\i :raiz/supabase/migrations/20270214_limite_de_retirada_por_caixa_aberto.sql
DELETE FROM public.caixa_movimentos WHERE tenant_id IN (:A, :B);
SELECT teste.aparelho105('aparelho1_105', 'caixa', :A, :CARLA);
SELECT teste.aparelho105('aparelho2_105', 'caixa', :A, :CARLA);
SELECT teste.aparelho105('lojab_105', 'caixa', :B, :BIA);
SELECT teste.conferir(teste.gravou105(teste.retirar105('aparelho1_105', 150), NULL),
  '9. com a trava, o aparelho 1 tira 150 sem senha e ainda não terminou');
SELECT teste.retirar_sem_esperar105('aparelho2_105', 150);
SELECT teste.retirar_sem_esperar105('lojab_105', 150);
SELECT pg_sleep(0.5);
SELECT teste.conferir(teste.dblink_is_busy('aparelho2_105') = 1 AND teste.esperando_trava105(),
  '9. com a trava, o aparelho 2 espera o aparelho 1 terminar');
SELECT teste.conferir(teste.dblink_is_busy('lojab_105') = 0 AND teste.gravou105(teste.resposta105('lojab_105'), NULL),
  '9. a loja B não espera a trava da loja A');
SELECT teste.dblink_exec('aparelho1_105', 'COMMIT');
SELECT teste.conferir(teste.pediu_senha105(teste.resposta105('aparelho2_105'), 150),
  '9. terminado o aparelho 1, o aparelho 2 vê a retirada dele e pede a senha');
SELECT teste.dblink_exec('aparelho2_105', 'COMMIT');
SELECT teste.dblink_exec('lojab_105', 'COMMIT');
SELECT teste.dblink_disconnect('aparelho1_105');
SELECT teste.dblink_disconnect('aparelho2_105');
SELECT teste.dblink_disconnect('lojab_105');
SELECT teste.conferir(teste.sem_senha105(:A) = 150 AND teste.movimentos105(:A) = 1,
  '9. com a trava, só a primeira saiu sem senha');

-- 10. Ajuste 1 da revisão: a sessão só vale como a data com fuso que o app
-- grava (toISOString, "2026-12-19T12:34:56.789Z"). A caixa pode gravar a chave
-- da sessão (regra config_write_caixa_sessao), e "now" passava no ::timestamptz
-- e virava o now() de cada transação: cada retirada numa sessão própria, e a
-- soma sempre zero com uma gravação só (150, 150 e 199 sem senha com o limite
-- em 200). "today", "infinity" e a data sem fuso também não são o que o app
-- grava (a sem fuso depende do fuso do servidor). Fora do formato, a sessão é
-- nula e vale a soma das últimas 24 horas. Cada retirada aqui é uma transação
-- própria, como cada chamada da API: numa transação só, o now() seria o mesmo e
-- o defeito não aparecia.
CREATE OR REPLACE FUNCTION teste.retirar_sozinha105(p_valor numeric) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  v jsonb;
BEGIN
  PERFORM teste.aparelho105('sozinha105', 'caixa', 'aaaaaaaa-0000-0000-0000-000000000001', 'c1050000-0000-0000-0000-00000000000a');
  v := teste.retirar105('sozinha105', p_valor);
  PERFORM teste.dblink_exec('sozinha105', 'COMMIT');
  PERFORM teste.dblink_disconnect('sozinha105');
  RETURN v;
END $$;
-- As retiradas da loja A gravadas sem sessão: quantas, e se são todas.
CREATE OR REPLACE FUNCTION teste.sem_sessao105() RETURNS boolean LANGUAGE sql AS $$
  SELECT count(*) > 0 AND bool_and(sessao_aberta_em IS NULL)
    FROM public.caixa_movimentos WHERE tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001';
$$;

DELETE FROM public.caixa_movimentos WHERE tenant_id = :A;
SELECT teste.caixa105(:A, 'true', NULL, '"now"');
SELECT teste.conferir(teste.gravou105(teste.retirar_sozinha105(150), NULL), '10. com "now" na sessão, a de 150 passa sem senha');
SELECT teste.conferir(teste.pediu_senha105(teste.retirar_sozinha105(150), 150),
  '10. "now" não é sessão: a segunda de 150, noutra transação, pede a senha (o defeito: cada retirada numa sessão própria e a soma sempre zero)');
SELECT teste.conferir(teste.sem_sessao105(), '10. com "now", a retirada fica sem sessão, e a soma é a das últimas 24 horas');

DELETE FROM public.caixa_movimentos WHERE tenant_id = :A;
SELECT teste.caixa105(:A, 'true', NULL, '"today"');
SELECT teste.conferir(teste.gravou105(teste.retirar_sozinha105(150), NULL)
                  AND teste.pediu_senha105(teste.retirar_sozinha105(60), 150),
  '10. com "today" na sessão, 150 passa e a de 60 pede a senha');
SELECT teste.conferir(teste.sem_sessao105(), '10. "today" não é a data que o app grava: a retirada fica sem sessão');

DELETE FROM public.caixa_movimentos WHERE tenant_id = :A;
SELECT teste.caixa105(:A, 'true', NULL, '"infinity"');
SELECT teste.conferir(teste.gravou105(teste.retirar_sozinha105(150), NULL)
                  AND teste.pediu_senha105(teste.retirar_sozinha105(60), 150),
  '10. com "infinity" na sessão, 150 passa e a de 60 pede a senha');
SELECT teste.conferir(teste.sem_sessao105(), '10. "infinity" não é a data que o app grava: a retirada fica sem sessão');

DELETE FROM public.caixa_movimentos WHERE tenant_id = :A;
SELECT teste.caixa105(:A, 'true', NULL, '"2026-12-19T08:00:00"');
SELECT teste.conferir(teste.gravou105(teste.retirar_sozinha105(150), NULL)
                  AND teste.pediu_senha105(teste.retirar_sozinha105(60), 150),
  '10. com a data sem fuso na sessão, 150 passa e a de 60 pede a senha');
SELECT teste.conferir(teste.sem_sessao105(), '10. a data sem fuso depende do fuso do servidor: a retirada fica sem sessão');

DELETE FROM public.caixa_movimentos WHERE tenant_id = :A;
SELECT teste.caixa105(:A, 'true', NULL, '"2026-12-19T12:34:56.789Z"');
SELECT teste.conferir(teste.gravou105(teste.retirar_sozinha105(150), NULL)
                  AND teste.pediu_senha105(teste.retirar_sozinha105(60), 150),
  '10. com a data que o app grava (toISOString), 150 passa e a de 60 pede a senha');
SELECT teste.conferir((SELECT count(*) = 1 AND bool_and(sessao_aberta_em = '2026-12-19T12:34:56.789Z'::timestamptz)
                         FROM public.caixa_movimentos WHERE tenant_id = :A),
  '10. a data com fuso é a sessão, gravada na retirada');

-- Limpeza do que os blocos 9 e 10 gravaram fora de transação.
DELETE FROM public.caixa_movimentos WHERE tenant_id IN (:A, :B);
DELETE FROM public.config WHERE tenant_id IN (:A, :B) AND key IN ('caixa_aberto', 'limite_sangria', 'sessao_aberta_em', 'fundo_atual');
DELETE FROM public.senha_admin_tentativas WHERE auth_id IN (SELECT auth_id FROM public.users WHERE id BETWEEN 10501 AND 10505);
DELETE FROM public.users WHERE id BETWEEN 10501 AND 10505;
DELETE FROM auth.users WHERE id::text LIKE 'c1050000-%';
DROP EXTENSION dblink;
