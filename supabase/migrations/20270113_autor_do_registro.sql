-- ══════════════════════════════════════════════════════════════════
-- 20270113 · Autor do registro de atividade vem do login
--            (Onda 2, rodada 2.4 da revisão de 2026-12, X-12)
--
-- `operator_logs.operator_id` vinha do aparelho: qualquer pessoa logada podia
-- gravar uma ação em nome de outro funcionário. Agora, para quem grava pelo
-- app (papel authenticated), o banco troca o autor pelo usuário do próprio
-- login. O servidor (service role) segue gravando o que mandar.
--
-- Sem usuário encontrado para o login (conta de plataforma, por exemplo), o
-- autor fica o que veio, como antes: o registro nunca é recusado por isso,
-- porque o registro de atividade não pode travar a operação.
--
-- Idempotente.
-- ══════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.operator_logs_autor_do_login()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_login text;
BEGIN
  IF coalesce(auth.role(), '') <> 'authenticated' THEN
    RETURN NEW;
  END IF;
  SELECT u.username INTO v_login
    FROM public.users u
   WHERE u.auth_id = auth.uid()
   LIMIT 1;
  IF v_login IS NOT NULL THEN
    NEW.operator_id := v_login;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.operator_logs_autor_do_login() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS operator_logs_autor_do_login ON public.operator_logs;
CREATE TRIGGER operator_logs_autor_do_login
  BEFORE INSERT ON public.operator_logs
  FOR EACH ROW EXECUTE FUNCTION public.operator_logs_autor_do_login();
