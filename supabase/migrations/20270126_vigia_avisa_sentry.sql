-- ══════════════════════════════════════════════════════════════════
-- 20270126 · Vigia do banco avisa pelo Sentry (Onda 6, 3.1 do plano do que
-- faltou da revisão de 2026-12)
--
-- Até aqui a divergência achada pelo vigia (20270121) só aparecia quando
-- alguém abria o Console. Agora, quando a conferência diária acha uma
-- divergência NOVA, o banco manda um evento ao Sentry pelo pg_net. Com o
-- alerta de "novo problema" ligado no Sentry, isso vira e-mail para o dono.
--
-- O evento leva só quantas divergências estão abertas e quais objetos (nome
-- de função, tabela ou regra): nenhum dado de estabelecimento ou de cliente.
-- Cada conjunto diferente de objetos vira um problema novo no Sentry
-- (fingerprint), para o alerta disparar de novo quando a lista mudar.
--
-- Precisa de duas coisas em produção, e sem elas não faz nada e não quebra
-- a conferência:
--   1. a extensão pg_net (grátis no Supabase), ligada aqui quando existe;
--   2. o endereço do projeto do Sentry (DSN) no Vault, com o nome
--      vigia_sentry_dsn. O DSN não é segredo (o site já o publica), mas fica
--      no Vault para não morar em coluna comum. Passo a passo em
--      .full-auto/PENDENCIAS-DO-MATHEUS.md.
--
-- Idempotente.
-- ══════════════════════════════════════════════════════════════════

DO $pgnet$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_net') THEN
    CREATE EXTENSION IF NOT EXISTS pg_net;
  ELSE
    RAISE NOTICE 'pg_net não está disponível neste banco: o vigia não vai avisar o Sentry.';
  END IF;
END $pgnet$;

-- ── O evento, sem efeito colateral: testável sem rede ─────────────
-- DSN no formato https://<chave>@<host>/<projeto>. Devolve NULL para DSN
-- que não tenha essa forma.
CREATE OR REPLACE FUNCTION public.vigia_evento_sentry(p_dsn text, p_abertas integer, p_objetos text[])
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_partes text[];
  v_objetos text[] := coalesce(p_objetos, '{}');
BEGIN
  v_partes := regexp_match(btrim(coalesce(p_dsn, '')), '^https://([0-9a-f]+)@([A-Za-z0-9.-]+)/([0-9]+)$');
  IF v_partes IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'url', format('https://%s/api/%s/store/', v_partes[2], v_partes[3]),
    'headers', jsonb_build_object(
      'Content-Type', 'application/json',
      'X-Sentry-Auth', format('Sentry sentry_version=7, sentry_key=%s, sentry_client=kora-vigia/1.0', v_partes[1])
    ),
    'body', jsonb_build_object(
      'event_id', replace(gen_random_uuid()::text, '-', ''),
      'timestamp', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'level', 'warning',
      'logger', 'vigia-do-banco',
      'platform', 'other',
      'message', jsonb_build_object('formatted',
        CASE WHEN p_abertas = 1
          THEN 'Vigia do banco: 1 mudança no banco fora das atualizações registradas'
          ELSE format('Vigia do banco: %s mudanças no banco fora das atualizações registradas', p_abertas)
        END),
      'fingerprint', jsonb_build_array('vigia-do-banco', md5(array_to_string(v_objetos, ','))),
      'tags', jsonb_build_object('funcao', 'vigia-do-banco'),
      'extra', jsonb_build_object('objetos', to_jsonb(v_objetos[1:50]))
    )
  );
END;
$$;

-- ── Mandar o evento: nunca derruba a conferência ──────────────────
CREATE OR REPLACE FUNCTION public.vigia_avisar_sentry(p_abertas integer, p_objetos text[])
RETURNS boolean
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_dsn    text;
  v_evento jsonb;
BEGIN
  IF to_regnamespace('net') IS NULL OR to_regclass('vault.decrypted_secrets') IS NULL THEN
    RETURN false;
  END IF;

  EXECUTE 'SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = $1 LIMIT 1'
    INTO v_dsn USING 'vigia_sentry_dsn';
  v_evento := public.vigia_evento_sentry(v_dsn, p_abertas, p_objetos);
  IF v_evento IS NULL THEN
    RETURN false;
  END IF;

  EXECUTE 'SELECT net.http_post(url := $1, body := $2, headers := $3)'
    USING v_evento->>'url', v_evento->'body', v_evento->'headers';
  RETURN true;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'O vigia do banco não conseguiu avisar o Sentry: %', SQLERRM;
  RETURN false;
END;
$$;

-- ── Conferência com o aviso (igual à 20270121, mais o aviso) ──────
CREATE OR REPLACE FUNCTION public.vigia_conferir()
RETURNS integer
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_abertas integer;
  v_novas   integer;
  v_objetos text[];
BEGIN
  -- Sem referência ainda, não há com o que comparar: tudo seria "novo".
  IF NOT EXISTS (SELECT 1 FROM public.vigia_referencia) THEN
    RAISE EXCEPTION 'O vigia do banco ainda não tem referência. Rode vigia_aceitar com o nome da última migration.'
      USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;

  CREATE TEMP TABLE IF NOT EXISTS vigia_dif (objeto text, tipo text, situacao text, hash_encontrado text) ON COMMIT DROP;
  TRUNCATE vigia_dif;
  INSERT INTO vigia_dif
  SELECT coalesce(a.objeto, r.objeto), coalesce(a.tipo, r.tipo),
         CASE WHEN r.objeto IS NULL THEN 'novo' WHEN a.objeto IS NULL THEN 'sumiu' ELSE 'mudou' END,
         a.hash
  FROM public.vigia_catalogo_atual() a
  FULL JOIN public.vigia_referencia r ON r.objeto = a.objeto
  WHERE a.hash IS DISTINCT FROM r.hash;

  -- Voltou a ficar igual à referência: a divergência se resolve sozinha.
  UPDATE public.vigia_divergencias v
     SET resolvida_em = now(), resolvida_por = 'voltou ao normal'
   WHERE v.resolvida_em IS NULL
     AND NOT EXISTS (SELECT 1 FROM vigia_dif d WHERE d.objeto = v.objeto);

  -- Mudou de novo depois de anotada: fecha a anterior e abre a nova.
  UPDATE public.vigia_divergencias v
     SET resolvida_em = now(), resolvida_por = 'mudou de novo'
    FROM vigia_dif d
   WHERE v.resolvida_em IS NULL
     AND d.objeto = v.objeto
     AND (d.situacao IS DISTINCT FROM v.situacao OR d.hash_encontrado IS DISTINCT FROM v.hash_encontrado);

  INSERT INTO public.vigia_divergencias (objeto, tipo, situacao, hash_encontrado)
  SELECT d.objeto, d.tipo, d.situacao, d.hash_encontrado
  FROM vigia_dif d
  WHERE NOT EXISTS (SELECT 1 FROM public.vigia_divergencias v WHERE v.objeto = d.objeto AND v.resolvida_em IS NULL);
  GET DIAGNOSTICS v_novas = ROW_COUNT;

  SELECT count(*) INTO v_abertas FROM public.vigia_divergencias WHERE resolvida_em IS NULL;

  -- Divergência nova avisa o Sentry (20270126). Só a nova: a que continua
  -- aberta já avisou no dia em que apareceu.
  IF v_novas > 0 THEN
    SELECT array_agg(objeto ORDER BY objeto) INTO v_objetos
      FROM public.vigia_divergencias WHERE resolvida_em IS NULL;
    PERFORM public.vigia_avisar_sentry(v_abertas, v_objetos);
  END IF;
  INSERT INTO public.vigia_conferencias (abertas) VALUES (v_abertas);
  DELETE FROM public.vigia_conferencias WHERE rodou_em < now() - interval '90 days';

  TRUNCATE vigia_dif;
  RETURN v_abertas;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.vigia_evento_sentry(text, integer, text[]), public.vigia_avisar_sentry(integer, text[]), public.vigia_conferir()
  FROM PUBLIC, anon, authenticated, service_role;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270126_vigia_avisa_sentry');
