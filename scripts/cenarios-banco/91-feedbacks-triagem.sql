-- Cenários da 20270130 (C6 da varredura de 2026-12-17): a triagem de um relato
-- (situação, plano e decisão do dono) só muda pelas RPCs do Console e pelo
-- servidor. Funcionário logado que insere o relato já aprovado tem a triagem
-- zerada; gerente que tenta mudar a triagem é recusado, mas continua marcando
-- o relato como resolvido.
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

SELECT teste.como('plataforma', NULL); SET LOCAL ROLE authenticated;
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
