-- ══════════════════════════════════════════════════════════════════
-- 20270121 · Vigia do banco (X-16 / I-03 da revisão de 2026-12)
--
-- O problema: duas falhas críticas da revisão (a função pública que testava
-- senha e a senha de gerente sem limite) nasceram de mudança feita direto em
-- produção, fora das migrations. A comparação de 2026-12-12 foi feita uma vez,
-- à mão; nada avisava se acontecesse de novo. Um guarda no CI que lesse a
-- produção exigiria guardar a chave de gestão do Supabase no GitHub, e isso
-- ficou fora de propósito (decisões da Onda 2).
--
-- A solução mora dentro do banco, sem credencial nova:
--
--   1. vigia_catalogo_atual() tira uma "foto" do que importa para segurança:
--      funções de public (texto, dono e permissões), tabelas e visões de
--      public (colunas, restrições, RLS, permissões), regras de acesso
--      (policies) de public e do storage, gatilhos, buckets e agendamentos.
--      Cada item vira um hash; nenhum dado de cliente entra.
--   2. vigia_aceitar('<migration>') grava a foto como referência. TODA
--      migration a partir desta termina com essa chamada (o guarda
--      src/lib/vigiaDoBancoSqlGuard.test.js cobra), então o caminho oficial
--      atualiza a referência sozinho e registra o que cada migration mudou.
--   3. vigia_conferir() roda todo dia pelo pg_cron (6h17 de Brasília) e anota
--      cada diferença entre a foto atual e a referência: o que mudou, o que
--      apareceu e o que sumiu sem passar por migration.
--   4. console_vigia_do_banco() entrega o resultado ao Console da plataforma,
--      que mostra o aviso no Dashboard.
--
-- Limite conhecido: quem tem acesso de dono ao banco também pode chamar
-- vigia_aceitar à mão. O vigia pega o esquecimento e o atalho, não o ataque
-- de quem já é dono; para isso, cada aceite fica registrado em vigia_aceites
-- com a lista do que mudou, para conferir contra o repositório.
--
-- Tabelas só do servidor: RLS ligada e nenhuma policy, sem acesso de anon,
-- authenticated nem service_role. Idempotente.
--
-- Aplicada em produção em 2026-12-16: referência inicial com 460 objetos,
-- zero divergências, agendamento vigia-do-banco ativo como postgres.
-- ══════════════════════════════════════════════════════════════════

-- ── Tabelas ───────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.vigia_referencia (
  objeto         text PRIMARY KEY,
  tipo           text NOT NULL,
  hash           text NOT NULL,
  migration      text NOT NULL,
  registrado_em  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.vigia_aceites (
  id         bigserial PRIMARY KEY,
  migration  text NOT NULL,
  aceito_em  timestamptz NOT NULL DEFAULT now(),
  mudancas   jsonb NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS public.vigia_divergencias (
  id               bigserial PRIMARY KEY,
  objeto           text NOT NULL,
  tipo             text NOT NULL,
  situacao         text NOT NULL CHECK (situacao IN ('mudou', 'novo', 'sumiu')),
  hash_encontrado  text,
  achada_em        timestamptz NOT NULL DEFAULT now(),
  resolvida_em     timestamptz,
  resolvida_por    text
);

-- Uma divergência aberta por objeto.
CREATE UNIQUE INDEX IF NOT EXISTS vigia_divergencias_aberta_idx
  ON public.vigia_divergencias (objeto) WHERE resolvida_em IS NULL;

CREATE TABLE IF NOT EXISTS public.vigia_conferencias (
  id        bigserial PRIMARY KEY,
  rodou_em  timestamptz NOT NULL DEFAULT now(),
  abertas   integer NOT NULL
);

ALTER TABLE public.vigia_referencia   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vigia_aceites      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vigia_divergencias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vigia_conferencias ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.vigia_referencia, public.vigia_aceites, public.vigia_divergencias, public.vigia_conferencias
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE public.vigia_aceites_id_seq, public.vigia_divergencias_id_seq, public.vigia_conferencias_id_seq
  FROM PUBLIC, anon, authenticated, service_role;

-- ── A foto do catálogo ────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.vigia_catalogo_atual()
RETURNS TABLE (objeto text, tipo text, hash text)
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog, public
AS $$
BEGIN
  -- Funções de public, sem as que pertencem a extensões. O texto completo já
  -- traz SECURITY DEFINER, STABLE/VOLATILE e o search_path; dono e permissões
  -- entram à parte porque mudam quem consegue chamar e com que poder.
  RETURN QUERY
  SELECT 'função ' || p.oid::regprocedure::text,
         'funcao',
         md5(pg_get_functiondef(p.oid) || '|' || pg_get_userbyid(p.proowner) || '|' || coalesce(p.proacl::text, ''))
  FROM pg_proc p
  WHERE p.pronamespace = 'public'::regnamespace
    AND p.prokind IN ('f', 'p')
    AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e');

  -- Tabelas de public: colunas, restrições, RLS ligada ou não, dono e permissões.
  RETURN QUERY
  SELECT 'tabela public.' || c.relname,
         'tabela',
         md5(concat_ws('|',
           c.relrowsecurity, c.relforcerowsecurity, pg_get_userbyid(c.relowner), coalesce(c.relacl::text, ''),
           (SELECT string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || ' ' || a.attnotnull
                              || ' ' || coalesce(pg_get_expr(ad.adbin, ad.adrelid), '') || ' ' || coalesce(a.attacl::text, ''),
                              ',' ORDER BY a.attname)
              FROM pg_attribute a
              LEFT JOIN pg_attrdef ad ON ad.adrelid = a.attrelid AND ad.adnum = a.attnum
             WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped),
           (SELECT string_agg(co.conname || ' ' || pg_get_constraintdef(co.oid), ',' ORDER BY co.conname)
              FROM pg_constraint co WHERE co.conrelid = c.oid)))
  FROM pg_class c
  WHERE c.relnamespace = 'public'::regnamespace
    AND c.relkind IN ('r', 'p')
    AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype = 'e');

  -- Visões de public: a consulta, as opções (security_invoker) e permissões.
  RETURN QUERY
  SELECT 'visão public.' || c.relname,
         'visao',
         md5(concat_ws('|', pg_get_viewdef(c.oid), coalesce(c.reloptions::text, ''),
                       pg_get_userbyid(c.relowner), coalesce(c.relacl::text, '')))
  FROM pg_class c
  WHERE c.relnamespace = 'public'::regnamespace
    AND c.relkind IN ('v', 'm')
    AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype = 'e');

  -- Regras de acesso (policies) de public e do storage.
  RETURN QUERY
  SELECT 'regra ' || n.nspname || '.' || c.relname || '.' || pol.polname,
         'regra',
         md5(concat_ws('|', pol.polcmd, pol.polpermissive,
                       (SELECT string_agg(nome, ',' ORDER BY nome)
                          FROM (SELECT CASE WHEN r = 0 THEN 'public' ELSE pg_get_userbyid(r) END AS nome
                                  FROM unnest(pol.polroles) r) papeis),
                       coalesce(pg_get_expr(pol.polqual, pol.polrelid), ''),
                       coalesce(pg_get_expr(pol.polwithcheck, pol.polrelid), '')))
  FROM pg_policy pol
  JOIN pg_class c ON c.oid = pol.polrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname IN ('public', 'storage');

  -- Gatilhos das tabelas de public (os que protegem venda fechada, autor do
  -- registro e afins).
  RETURN QUERY
  SELECT 'gatilho public.' || c.relname || '.' || t.tgname,
         'gatilho',
         md5(pg_get_triggerdef(t.oid) || '|' || t.tgenabled::text)
  FROM pg_trigger t
  JOIN pg_class c ON c.oid = t.tgrelid
  WHERE c.relnamespace = 'public'::regnamespace
    AND NOT t.tgisinternal;

  -- Buckets: público ou não, limite de tamanho e tipos aceitos. Lido por
  -- consulta dinâmica porque o esqueleto local do storage pode não ter a tabela.
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    RETURN QUERY EXECUTE $q$
      SELECT 'bucket ' || b.id::text, 'bucket',
             md5((to_jsonb(b) - 'created_at' - 'updated_at' - 'owner' - 'owner_id')::text)
      FROM storage.buckets b
    $q$;
  END IF;

  -- Agendamentos do pg_cron: um agendamento novo roda SQL como dono do banco.
  IF to_regclass('cron.job') IS NOT NULL THEN
    RETURN QUERY EXECUTE $q$
      SELECT 'agendamento ' || coalesce(j.jobname, j.jobid::text), 'agendamento',
             md5(concat_ws('|', j.schedule, j.command, j.active, j.username, j.database))
      FROM cron.job j
    $q$;
  END IF;
END;
$$;

-- ── Aceitar: a migration grava a foto como referência ─────────────

CREATE OR REPLACE FUNCTION public.vigia_aceitar(p_migration text)
RETURNS integer
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_migration text := nullif(btrim(coalesce(p_migration, '')), '');
  v_mudancas  jsonb;
BEGIN
  IF v_migration IS NULL THEN
    RAISE EXCEPTION 'Informe o nome da migration que está sendo aceita.'
      USING ERRCODE = 'check_violation';
  END IF;

  LOCK TABLE public.vigia_referencia IN EXCLUSIVE MODE;

  CREATE TEMP TABLE IF NOT EXISTS vigia_foto (objeto text, tipo text, hash text) ON COMMIT DROP;
  TRUNCATE vigia_foto;
  INSERT INTO vigia_foto SELECT * FROM public.vigia_catalogo_atual();

  SELECT coalesce(jsonb_agg(jsonb_build_object('objeto', d.objeto, 'situacao', d.situacao) ORDER BY d.objeto), '[]'::jsonb)
    INTO v_mudancas
  FROM (
    SELECT coalesce(a.objeto, r.objeto) AS objeto,
           CASE WHEN r.objeto IS NULL THEN 'novo' WHEN a.objeto IS NULL THEN 'sumiu' ELSE 'mudou' END AS situacao
    FROM vigia_foto a
    FULL JOIN public.vigia_referencia r ON r.objeto = a.objeto
    WHERE a.hash IS DISTINCT FROM r.hash
  ) d;

  DELETE FROM public.vigia_referencia;
  INSERT INTO public.vigia_referencia (objeto, tipo, hash, migration)
  SELECT f.objeto, f.tipo, f.hash, v_migration FROM vigia_foto f;

  INSERT INTO public.vigia_aceites (migration, mudancas) VALUES (v_migration, v_mudancas);

  UPDATE public.vigia_divergencias
     SET resolvida_em = now(), resolvida_por = 'migration ' || v_migration
   WHERE resolvida_em IS NULL;

  TRUNCATE vigia_foto;
  RETURN jsonb_array_length(v_mudancas);
END;
$$;

-- ── Conferir: roda todo dia pelo pg_cron ──────────────────────────

CREATE OR REPLACE FUNCTION public.vigia_conferir()
RETURNS integer
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_abertas integer;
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

  SELECT count(*) INTO v_abertas FROM public.vigia_divergencias WHERE resolvida_em IS NULL;
  INSERT INTO public.vigia_conferencias (abertas) VALUES (v_abertas);
  DELETE FROM public.vigia_conferencias WHERE rodou_em < now() - interval '90 days';

  TRUNCATE vigia_dif;
  RETURN v_abertas;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.vigia_catalogo_atual(), public.vigia_aceitar(text), public.vigia_conferir()
  FROM PUBLIC, anon, authenticated, service_role;

-- ── Leitura para o Console da plataforma ──────────────────────────

CREATE OR REPLACE FUNCTION public.console_vigia_do_banco()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_super_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Apenas a plataforma pode ver o vigia do banco.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN jsonb_build_object(
    'ultima_conferencia', (SELECT max(rodou_em) FROM public.vigia_conferencias),
    'referencia', (SELECT jsonb_build_object('migration', a.migration, 'aceito_em', a.aceito_em)
                     FROM public.vigia_aceites a ORDER BY a.aceito_em DESC, a.id DESC LIMIT 1),
    'total_abertas', (SELECT count(*) FROM public.vigia_divergencias WHERE resolvida_em IS NULL),
    'divergencias', coalesce((
      SELECT jsonb_agg(jsonb_build_object('objeto', v.objeto, 'tipo', v.tipo, 'situacao', v.situacao, 'achada_em', v.achada_em)
                       ORDER BY v.achada_em DESC, v.objeto)
      FROM (SELECT * FROM public.vigia_divergencias WHERE resolvida_em IS NULL
             ORDER BY achada_em DESC, objeto LIMIT 50) v
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.console_vigia_do_banco() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.console_vigia_do_banco() TO authenticated;

-- ── Agendamento diário ────────────────────────────────────────────
-- 9h17 UTC, 6h17 de Brasília, fora do horário de restaurante. O pg_cron já é
-- usado pelo arquivamento do registro de ações; sem ele, a migration segue e o
-- Console avisa que a conferência nunca rodou. Com o mesmo nome, reaplicar só
-- atualiza o agendamento.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('vigia-do-banco', '17 9 * * *', 'SELECT public.vigia_conferir()');
  ELSE
    RAISE NOTICE 'pg_cron não está ligado: o vigia do banco não vai rodar sozinho. Ligue em Database, Extensions, pg_cron e reaplique esta migration.';
  END IF;
END $$;

-- ── Referência inicial e primeira conferência ─────────────────────
-- Toda migration a partir daqui termina com a linha abaixo, com o próprio nome.
SELECT public.vigia_aceitar('20270121_vigia_do_banco');
SELECT public.vigia_conferir();
