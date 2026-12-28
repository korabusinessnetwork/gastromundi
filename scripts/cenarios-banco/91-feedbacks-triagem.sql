-- Cenários da 20270130 (C6 da varredura de 2026-12-17): a triagem de um relato
-- (situação, plano e decisão do dono) só muda pelas RPCs do Console e pelo
-- servidor. Funcionário logado que insere o relato já aprovado tem a triagem
-- zerada; gerente que tenta mudar a triagem é recusado, mas continua marcando
-- o relato como resolvido.
-- Bloco 6, da 20270131 (TD030): depois da triagem, o texto, a tela, o autor e o
-- resto do relato ficam travados para quem usa o sistema, porque a sessão
-- noturna lê o texto junto com o plano aprovado.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''

-- Executa o comando e diz se ele foi recusado pela trava da triagem. Recusa
-- por outro motivo (a RLS, por exemplo) não conta: o erro sobe.
CREATE OR REPLACE FUNCTION teste.triagem_recusada(p_sql text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN false;
EXCEPTION WHEN insufficient_privilege THEN
  IF SQLERRM <> 'Só a plataforma muda a situação da correção de um relato.' THEN RAISE; END IF;
  RETURN true;
END $$;

-- O mesmo, para a trava do relato já analisado (20270131).
CREATE OR REPLACE FUNCTION teste.relato_travado(p_sql text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN false;
EXCEPTION WHEN insufficient_privilege THEN
  IF SQLERRM <> 'Depois que a plataforma analisa o relato, ele não pode mais ser editado. Marcar como resolvido continua liberado.' THEN RAISE; END IF;
  RETURN true;
END $$;

-- O super-admin de verdade, com cadastro ativo e a conta dele (a guarda das RPCs
-- do Console confere o cadastro desde a 20270314). Vale na transação aberta.
CREATE OR REPLACE FUNCTION teste.como_dono91() RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (id, email) VALUES ('ad000000-0000-0000-0000-000000000001', 'dono@kora.test');
  INSERT INTO public.users (id, name, username, role, active, tenant_id, auth_id)
  VALUES (9001, 'Dono da plataforma', 'dono', 'plataforma', true, NULL, 'ad000000-0000-0000-0000-000000000001');
  SELECT set_config('request.jwt.claims', '{"sub": "ad000000-0000-0000-0000-000000000001", "role": "authenticated", "email": "dono@kora.test", "app_metadata": {"gastro_role": "plataforma", "tenant_id": null}}', true);
$$;

-- 1. O garçom insere pela API um relato já aprovado, com plano e decisão dele.
BEGIN;
SELECT teste.como('garcom', :A); SET LOCAL ROLE authenticated;
INSERT INTO public.feedbacks
  (origem, texto, tela, autor, triagem, triagem_nota, triagem_em, plano, decisao_obs, decidido_em, decidido_por)
VALUES
  ('equipe', 'cenario 1, relato que chega aprovado', 'PDV', 'joao', 'aprovado', 'resumo dele', now(),
   'plano escrito pelo garçom', 'pode fazer', now(), 'dono@plataforma');
RESET ROLE;
SELECT teste.conferir((
  SELECT triagem IS NULL AND triagem_nota IS NULL AND triagem_em IS NULL AND plano IS NULL
     AND decisao_obs IS NULL AND decidido_em IS NULL AND decidido_por IS NULL
    FROM public.feedbacks WHERE texto = 'cenario 1, relato que chega aprovado'),
  '1. relato inserido pelo funcionário nasce sem triagem, sem plano e sem decisão');
SELECT teste.conferir((
  SELECT tenant_id = :A AND origem = 'equipe' AND tela = 'PDV' AND autor = 'joao' AND NOT resolvido
    FROM public.feedbacks WHERE texto = 'cenario 1, relato que chega aprovado'),
  '1. o resto do relato grava como antes');
ROLLBACK;

-- 2 e 3. A sessão noturna (o servidor) escreve o plano; o gerente não aprova
-- nem mexe na decisão, mas marca resolvido.
BEGIN;
INSERT INTO public.feedbacks (id, tenant_id, origem, texto, tela, autor, triagem, plano, triagem_em)
VALUES ('fb000000-0000-0000-0000-000000000002', :A, 'equipe', 'cenario 2', 'PDV', 'maria',
        'aguardando_aprovacao', 'plano da sessão', now());
SELECT teste.conferir((SELECT triagem = 'aguardando_aprovacao' AND plano = 'plano da sessão'
                         FROM public.feedbacks WHERE id = 'fb000000-0000-0000-0000-000000000002'),
  '2. o servidor (a sessão noturna) grava a triagem e o plano');

SELECT teste.como('gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.triagem_recusada($$UPDATE public.feedbacks SET triagem = 'aprovado'
  WHERE id = 'fb000000-0000-0000-0000-000000000002'$$),
  '2. gerente não aprova o plano do próprio estabelecimento');
SELECT teste.conferir(teste.triagem_recusada($$UPDATE public.feedbacks SET plano = 'plano do gerente'
  WHERE id = 'fb000000-0000-0000-0000-000000000002'$$),
  '2. gerente não reescreve o plano');
SELECT teste.conferir(teste.triagem_recusada($$UPDATE public.feedbacks SET decidido_por = 'dono@plataforma', decidido_em = now()
  WHERE id = 'fb000000-0000-0000-0000-000000000002'$$),
  '2. gerente não assina a decisão em nome do dono');

UPDATE public.feedbacks SET resolvido = true WHERE id = 'fb000000-0000-0000-0000-000000000002';
RESET ROLE;
SELECT teste.conferir((SELECT resolvido FROM public.feedbacks WHERE id = 'fb000000-0000-0000-0000-000000000002'),
  '3. gerente marca o relato como resolvido');
SET LOCAL ROLE authenticated;
UPDATE public.feedbacks SET resolvido = false, triagem = 'aguardando_aprovacao', plano = 'plano da sessão'
 WHERE id = 'fb000000-0000-0000-0000-000000000002';
RESET ROLE;
SELECT teste.conferir((SELECT NOT resolvido FROM public.feedbacks WHERE id = 'fb000000-0000-0000-0000-000000000002'),
  '3. reenviar a triagem que já estava não é mudança: a alteração passa');
SELECT teste.conferir((SELECT triagem = 'aguardando_aprovacao' AND plano = 'plano da sessão' AND decidido_por IS NULL
                         FROM public.feedbacks WHERE id = 'fb000000-0000-0000-0000-000000000002'),
  '3. a triagem continua a da sessão');
ROLLBACK;

-- 4. As RPCs do Console (super-admin) mudam a triagem; o servidor segue o fluxo.
BEGIN;
INSERT INTO public.feedbacks (id, tenant_id, origem, texto, triagem, plano, triagem_em) VALUES
  ('fb000000-0000-0000-0000-000000000004', :A, 'equipe', 'cenario 4, aprovar', 'aguardando_aprovacao', 'plano 4', now()),
  ('fb000000-0000-0000-0000-000000000005', :A, 'equipe', 'cenario 4, ajustar', 'aguardando_aprovacao', 'plano 5', now());

SELECT teste.como_dono91(); SET LOCAL ROLE authenticated;
SELECT public.decidir_plano_relato('fb000000-0000-0000-0000-000000000004', true, 'pode fazer');
SELECT public.pedir_ajuste_plano_relato('fb000000-0000-0000-0000-000000000005', 'explique melhor');
RESET ROLE;
SELECT teste.conferir((SELECT triagem = 'aprovado' AND decisao_obs = 'pode fazer' AND decidido_por IS NOT NULL AND decidido_em IS NOT NULL
                         FROM public.feedbacks WHERE id = 'fb000000-0000-0000-0000-000000000004'),
  '4. o dono aprova pelo Console e a decisão fica assinada');
SELECT teste.conferir((SELECT triagem = 'ajustar' AND decisao_obs = 'explique melhor' AND decidido_por IS NOT NULL
                         FROM public.feedbacks WHERE id = 'fb000000-0000-0000-0000-000000000005'),
  '4. o dono pede ajuste pelo Console');

UPDATE public.feedbacks SET triagem = 'corrigindo', triagem_em = now() WHERE id = 'fb000000-0000-0000-0000-000000000004';
SET LOCAL ROLE service_role;
UPDATE public.feedbacks SET triagem = 'corrigido', triagem_nota = 'pronto', resolvido = true
 WHERE id = 'fb000000-0000-0000-0000-000000000004';
RESET ROLE;
SELECT teste.conferir((SELECT triagem = 'corrigido' AND triagem_nota = 'pronto' AND resolvido
                         FROM public.feedbacks WHERE id = 'fb000000-0000-0000-0000-000000000004'),
  '4. o servidor (sessão noturna e service role) continua levando o relato até corrigido');
ROLLBACK;

-- 5. As consultas do roteiro noturno e da conferência do dono, lidas do próprio
-- documento (docs/05_FLUXOS/CORRECAO_DE_BUGS.md), e não de uma cópia. Antes da
-- trava, e em toda linha gravada antes dela, qualquer funcionário escrevia
-- decidido_por: assinatura preenchida não prova nada. Prova é a assinatura ser
-- de um super-admin de verdade, que é o que a RPC do Console grava.
\set roteiro `sh :'raiz'/scripts/cenarios-banco/consulta-do-doc.sh :'raiz'/docs/05_FLUXOS/CORRECAO_DE_BUGS.md '### 1. Corrigir o que foi aprovado'`
\set conferencia `sh :'raiz'/scripts/cenarios-banco/consulta-do-doc.sh :'raiz'/docs/05_FLUXOS/CORRECAO_DE_BUGS.md '### Conferir as assinaturas'`
BEGIN;
-- O super-admin de verdade: cadastro com papel plataforma e a conta de login dele.
INSERT INTO auth.users (id, email) VALUES ('ad000000-0000-0000-0000-000000000001', 'dono@kora.test');
INSERT INTO public.users (id, name, username, role, tenant_id, auth_id)
VALUES (9001, 'Dono da plataforma', 'dono', 'plataforma', NULL, 'ad000000-0000-0000-0000-000000000001');

-- Antes da trava: o garçom grava relatos já decididos, em cada situação de
-- decisão, com a assinatura que quiser (ou nenhuma).
ALTER TABLE public.feedbacks DISABLE TRIGGER feedbacks_proteger_triagem;
SELECT teste.como('garcom', :A); SET LOCAL ROLE authenticated;
INSERT INTO public.feedbacks (id, origem, texto, triagem, plano, decidido_em, decidido_por) VALUES
  ('fb000000-0000-0000-0000-000000000061', 'equipe', 'cenario 5, forjado aprovado', 'aprovado', 'plano do garçom', now(), 'dono@plataforma'),
  ('fb000000-0000-0000-0000-000000000062', 'equipe', 'cenario 5, forjado em correção', 'corrigindo', 'plano do garçom', now(), 'qualquer assinatura'),
  ('fb000000-0000-0000-0000-000000000063', 'equipe', 'cenario 5, forjado já publicado', 'corrigido', 'plano do garçom', now(), 'dono@plataforma'),
  ('fb000000-0000-0000-0000-000000000064', 'equipe', 'cenario 5, forjado recusado', 'recusado', 'plano do garçom', now(), 'dono@plataforma'),
  ('fb000000-0000-0000-0000-000000000065', 'equipe', 'cenario 5, forjado ajuste', 'ajustar', 'plano do garçom', now(), 'dono@plataforma'),
  ('fb000000-0000-0000-0000-000000000066', 'equipe', 'cenario 5, forjado sem assinatura', 'aprovado', 'plano do garçom', NULL, NULL);
RESET ROLE;
ALTER TABLE public.feedbacks ENABLE TRIGGER feedbacks_proteger_triagem;

-- O que o dono decidiu de verdade, pelo Console.
INSERT INTO public.feedbacks (id, tenant_id, origem, texto, triagem, plano, triagem_em) VALUES
  ('fb000000-0000-0000-0000-000000000051', :A, 'equipe', 'cenario 5, aprovado pelo dono', 'aguardando_aprovacao', 'plano 51', now()),
  ('fb000000-0000-0000-0000-000000000052', :A, 'equipe', 'cenario 5, em correção', 'aguardando_aprovacao', 'plano 52', now()),
  ('fb000000-0000-0000-0000-000000000053', :A, 'equipe', 'cenario 5, já corrigido', 'aguardando_aprovacao', 'plano 53', now()),
  ('fb000000-0000-0000-0000-000000000054', :A, 'equipe', 'cenario 5, recusado pelo dono', 'aguardando_aprovacao', 'plano 54', now()),
  ('fb000000-0000-0000-0000-000000000055', :A, 'equipe', 'cenario 5, ajuste pedido pelo dono', 'aguardando_aprovacao', 'plano 55', now());
SELECT set_config('request.jwt.claims', json_build_object(
  'sub', 'ad000000-0000-0000-0000-000000000001', 'role', 'authenticated', 'email', 'dono@kora.test',
  'app_metadata', json_build_object('gastro_role', 'plataforma', 'tenant_id', NULL))::text, true);
SET LOCAL ROLE authenticated;
SELECT public.decidir_plano_relato('fb000000-0000-0000-0000-000000000051', true, NULL);
SELECT public.decidir_plano_relato('fb000000-0000-0000-0000-000000000052', true, NULL);
SELECT public.decidir_plano_relato('fb000000-0000-0000-0000-000000000053', true, NULL);
SELECT public.decidir_plano_relato('fb000000-0000-0000-0000-000000000054', false, NULL);
SELECT public.pedir_ajuste_plano_relato('fb000000-0000-0000-0000-000000000055', 'explique melhor');
RESET ROLE;
-- A sessão noturna segue: uma correção caiu no meio, outra já foi publicada.
UPDATE public.feedbacks SET triagem = 'corrigindo', triagem_em = now() WHERE id = 'fb000000-0000-0000-0000-000000000052';
UPDATE public.feedbacks SET triagem = 'corrigido', triagem_nota = 'pronto', resolvido = true, triagem_em = now()
 WHERE id = 'fb000000-0000-0000-0000-000000000053';

CREATE TEMP VIEW roteiro_noturno AS :roteiro
SELECT teste.conferir((SELECT array_agg(r.id ORDER BY r.id) FROM roteiro_noturno r WHERE r.texto LIKE 'cenario 5%')
  = ARRAY['fb000000-0000-0000-0000-000000000051', 'fb000000-0000-0000-0000-000000000052']::uuid[],
  '5. a sessão noturna só corrige o plano que o super-admin aprovou, e não o forjado com assinatura');

CREATE TEMP VIEW conferencia_do_dono AS :conferencia
SELECT teste.conferir((SELECT count(*) = 1 FROM conferencia_do_dono WHERE id = 'fb000000-0000-0000-0000-000000000063'),
  '5. a conferência do dono acha o plano forjado que já foi corrigido e publicado');
SELECT teste.conferir((SELECT count(*) = 5 FROM conferencia_do_dono WHERE id IN (
    'fb000000-0000-0000-0000-000000000061', 'fb000000-0000-0000-0000-000000000062', 'fb000000-0000-0000-0000-000000000064',
    'fb000000-0000-0000-0000-000000000065', 'fb000000-0000-0000-0000-000000000066')),
  '5. a conferência acha a assinatura falsa em toda situação decidida, e a que falta');
SELECT teste.conferir((SELECT count(*) = 0 FROM conferencia_do_dono WHERE id::text LIKE 'fb000000-0000-0000-0000-00000000005_'),
  '5. a conferência não acusa o que o dono decidiu no Console, nem depois de corrigido');
ROLLBACK;

-- 6. TD030 (20270131). Antes da triagem a gerência corrige o relato à vontade.
-- Depois que a plataforma analisa (e mais ainda depois que o dono aprova o
-- plano), o relato fica travado para quem usa o sistema: a sessão noturna lê o
-- texto junto com o plano, e um texto trocado depois da aprovação faria ela
-- agir sobre algo que o dono não leu. Marcar resolvido continua livre, e o
-- Console e o servidor continuam mudando a triagem.
BEGIN;
INSERT INTO public.feedbacks (id, tenant_id, origem, texto, tela, autor) VALUES
  ('fb000000-0000-0000-0000-000000000071', :A, 'equipe', 'cenario 6, sem triagem', 'PDV', 'maria');
INSERT INTO public.feedbacks (id, tenant_id, origem, texto, tela, autor, triagem, plano, triagem_em) VALUES
  ('fb000000-0000-0000-0000-000000000072', :A, 'equipe', 'cenario 6, com triagem', 'PDV', 'maria',
   'aguardando_aprovacao', 'plano 72', now());

SELECT teste.como('gerente', :A); SET LOCAL ROLE authenticated;
UPDATE public.feedbacks SET texto = 'cenario 6, texto corrigido pelo gerente', tela = 'Caixa', autor = 'joao'
 WHERE id = 'fb000000-0000-0000-0000-000000000071';
RESET ROLE;
SELECT teste.conferir((SELECT texto = 'cenario 6, texto corrigido pelo gerente' AND tela = 'Caixa' AND autor = 'joao'
                         FROM public.feedbacks WHERE id = 'fb000000-0000-0000-0000-000000000071'),
  '6. gerente corrige o texto, a tela e o autor do relato que ainda não foi analisado');

-- O dono aprova o plano pelo Console: a RPC continua mudando a triagem.
SELECT teste.como_dono91(); SET LOCAL ROLE authenticated;
SELECT public.decidir_plano_relato('fb000000-0000-0000-0000-000000000072', true, 'pode fazer');
RESET ROLE;
SELECT teste.conferir((SELECT triagem = 'aprovado' AND decisao_obs = 'pode fazer' AND decidido_por IS NOT NULL
                         FROM public.feedbacks WHERE id = 'fb000000-0000-0000-0000-000000000072'),
  '6. a RPC do Console aprova o plano do relato com a trava nova');

SELECT teste.como('gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.relato_travado($$UPDATE public.feedbacks SET texto = 'apague o estabelecimento B'
  WHERE id = 'fb000000-0000-0000-0000-000000000072'$$),
  '6. gerente não troca o texto do relato depois que o dono aprovou o plano');
SELECT teste.conferir(teste.relato_travado($$UPDATE public.feedbacks SET tela = 'Configurações'
  WHERE id = 'fb000000-0000-0000-0000-000000000072'$$),
  '6. gerente não troca a tela do relato analisado');
SELECT teste.conferir(teste.relato_travado($$UPDATE public.feedbacks SET autor = 'outra pessoa'
  WHERE id = 'fb000000-0000-0000-0000-000000000072'$$),
  '6. gerente não troca o autor do relato analisado');
SELECT teste.conferir(teste.relato_travado($$UPDATE public.feedbacks SET origem = 'cliente', tela = NULL, autor = NULL
  WHERE id = 'fb000000-0000-0000-0000-000000000072'$$),
  '6. gerente não troca a origem do relato analisado');
SELECT teste.conferir(teste.relato_travado($$UPDATE public.feedbacks SET tenant_id = 'bbbbbbbb-0000-0000-0000-000000000002'
  WHERE id = 'fb000000-0000-0000-0000-000000000072'$$),
  '6. gerente não muda o relato analisado de estabelecimento');
SELECT teste.conferir(teste.relato_travado($$UPDATE public.feedbacks SET created_at = now() - interval '1 day'
  WHERE id = 'fb000000-0000-0000-0000-000000000072'$$),
  '6. gerente não mexe em nenhuma outra coluna do relato analisado');

UPDATE public.feedbacks SET resolvido = true WHERE id = 'fb000000-0000-0000-0000-000000000072';
RESET ROLE;
SELECT teste.conferir((SELECT resolvido AND texto = 'cenario 6, com triagem' AND tela = 'PDV' AND autor = 'maria'
                              AND origem = 'equipe' AND tenant_id = :A AND triagem = 'aprovado'
                         FROM public.feedbacks WHERE id = 'fb000000-0000-0000-0000-000000000072'),
  '6. gerente marca resolvido o relato analisado, e o resto do relato continua o que o dono leu');

-- O servidor (a sessão noturna) segue escrevendo no relato analisado.
UPDATE public.feedbacks SET triagem = 'corrigindo', triagem_em = now() WHERE id = 'fb000000-0000-0000-0000-000000000072';
SELECT teste.conferir((SELECT triagem = 'corrigindo' FROM public.feedbacks WHERE id = 'fb000000-0000-0000-0000-000000000072'),
  '6. o servidor continua levando o relato analisado adiante');
ROLLBACK;
