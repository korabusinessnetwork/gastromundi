-- ══════════════════════════════════════════════════════════════════
-- feedbacks: a triagem de um relato só muda pelo Console e pelo servidor
-- (C6 da varredura de 2026-12-17, rodada 188)
--
-- O DEFEITO
-- A triagem (situação, plano e decisão do dono) mora na própria tabela
-- feedbacks (20261225). A regra feedbacks_enviar (20270109) deixa qualquer
-- usuário logado inserir com qualquer coluna, e feedbacks_resolver_gerencia
-- deixa gerente e admin alterar todas. Com isso, um funcionário chamando a
-- API direto criava o relato já 'aprovado' com um plano escrito por ele, e
-- um gerente aprovava o plano do próprio estabelecimento. A sessão noturna
-- (docs/05_FLUXOS/CORRECAO_DE_BUGS.md) lê triagem in ('aprovado',
-- 'corrigindo'), executa o plano e publica na main, para todos.
--
-- A CORREÇÃO
-- Um gatilho BEFORE INSERT OR UPDATE em feedbacks. Quando quem chama é
-- usuário comum (current_user 'authenticated' ou 'anon'):
--   INSERT  zera os sete campos de triagem: o relato nasce sem triagem;
--   UPDATE  recusa qualquer mudança neles (42501). Marcar resolvido e o
--           resto do relato continuam como antes.
-- Os campos são os da 20261225 (a 20261228 só acrescentou a situação
-- 'ajustar'): triagem, triagem_nota, triagem_em, plano, decisao_obs,
-- decidido_em e decidido_por.
--
-- POR QUE current_user, E NÃO O TOKEN
-- As RPCs do Console (decidir_plano_relato, pedir_ajuste_plano_relato) são
-- SECURITY DEFINER: dentro delas current_user é o dono da função, mas o
-- token continua dizendo 'authenticated'. Decidir por auth.role() barraria
-- a aprovação do dono. Pelo mesmo motivo a função do gatilho NÃO pode ser
-- SECURITY DEFINER: current_user seria sempre o dono e a trava nunca agiria.
-- O service role e a sessão noturna (Management API) não são usuário comum
-- e passam.
--
-- Idempotente. RODAR MANUALMENTE no SQL Editor do Supabase.
-- ══════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.feedbacks_proteger_triagem()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.triagem      := NULL;
    NEW.triagem_nota := NULL;
    NEW.triagem_em   := NULL;
    NEW.plano        := NULL;
    NEW.decisao_obs  := NULL;
    NEW.decidido_em  := NULL;
    NEW.decidido_por := NULL;
    RETURN NEW;
  END IF;

  IF NEW.triagem      IS DISTINCT FROM OLD.triagem
  OR NEW.triagem_nota IS DISTINCT FROM OLD.triagem_nota
  OR NEW.triagem_em   IS DISTINCT FROM OLD.triagem_em
  OR NEW.plano        IS DISTINCT FROM OLD.plano
  OR NEW.decisao_obs  IS DISTINCT FROM OLD.decisao_obs
  OR NEW.decidido_em  IS DISTINCT FROM OLD.decidido_em
  OR NEW.decidido_por IS DISTINCT FROM OLD.decidido_por THEN
    RAISE EXCEPTION 'Só a plataforma muda a situação da correção de um relato.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.feedbacks_proteger_triagem() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS feedbacks_proteger_triagem ON public.feedbacks;
CREATE TRIGGER feedbacks_proteger_triagem
  BEFORE INSERT OR UPDATE ON public.feedbacks
  FOR EACH ROW EXECUTE FUNCTION public.feedbacks_proteger_triagem();

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270130_feedbacks_triagem_protegida');
