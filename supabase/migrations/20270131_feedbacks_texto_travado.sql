-- ══════════════════════════════════════════════════════════════════
-- feedbacks: depois da triagem, o relato não muda mais para quem usa o
-- sistema (TD030, rodada 194)
--
-- O DEFEITO
-- A 20270130 travou os sete campos da triagem, mas a regra
-- feedbacks_resolver_gerencia (20270109) continua deixando gerente e admin
-- alterar todas as outras colunas. Depois que o dono aprova o plano no
-- Console, o gerente trocava o texto, a tela ou o autor do relato. A sessão
-- noturna (docs/05_FLUXOS/CORRECAO_DE_BUGS.md) lê o texto junto com o plano
-- aprovado: um texto trocado depois da aprovação faria ela agir sobre algo
-- que o dono não leu.
--
-- A CORREÇÃO
-- Recria a função do gatilho da 20270130 com tudo o que ela fazia, e
-- acrescenta: no UPDATE de usuário comum (current_user 'authenticated' ou
-- 'anon'), quando o relato já tem triagem, nenhuma coluna muda além de
-- resolvido. A comparação é a linha inteira menos resolvido, no mesmo molde
-- da venda fechada (20270109): uma coluna que entrar na tabela depois já
-- nasce travada, em vez de nascer editável sem ninguém notar. Os campos da
-- triagem continuam com a recusa própria, antes desta.
--
-- Antes da triagem nada muda: a gerência segue corrigindo o relato. O app só
-- grava resolvido (src/features/feedback/dados/feedback.js), então a recusa
-- só alcança quem chama a API direto.
--
-- A função continua SECURITY INVOKER com search_path fixo, pelo motivo da
-- 20270130: decide por current_user, e como dono a trava nunca agiria. As
-- RPCs do Console, o service role e a sessão noturna passam.
--
-- O gatilho e o REVOKE são refeitos aqui para esta migration funcionar
-- sozinha, mesmo se a 20270130 ainda não tiver sido aplicada.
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

  IF OLD.triagem IS NOT NULL
     AND (to_jsonb(NEW) - 'resolvido')
         IS DISTINCT FROM (to_jsonb(OLD) - 'resolvido') THEN
    RAISE EXCEPTION 'Depois que a plataforma analisa o relato, ele não pode mais ser editado. Marcar como resolvido continua liberado.'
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
SELECT public.vigia_aceitar('20270131_feedbacks_texto_travado');
