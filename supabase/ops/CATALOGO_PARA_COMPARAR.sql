-- Só leitura. Foto do catálogo para comparar a produção com um banco montado do repositório
-- (scripts/cenarios-banco). Funções pelo texto do corpo, poder de dono, search_path e quem executa;
-- tabelas por colunas, RLS e acesso; regras de acesso, gatilhos e visões pelo texto. Não lê dado de
-- cliente. Rode com search_path = public, extensions nos dois lados e compare com
-- scripts/cenarios-banco/comparar-catalogo.mjs. Feito na Onda 6 (2026-12-16).

SELECT coalesce(jsonb_agg(x), '[]'::jsonb) AS catalogo FROM (
  SELECT 'funcao' AS tipo,
         p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' AS nome,
         jsonb_build_object('src', md5(p.prosrc), 'secdef', p.prosecdef, 'vol', p.provolatile,
           'cfg', p.proconfig, 'lang', l.lanname, 'ret', pg_get_function_result(p.oid),
           'anon', has_function_privilege('anon', p.oid, 'EXECUTE'),
           'auth', has_function_privilege('authenticated', p.oid, 'EXECUTE')) AS a
  FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
  WHERE p.pronamespace = 'public'::regnamespace AND p.prokind IN ('f','p')
    AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')
  UNION ALL
  SELECT 'tabela', c.relname,
         jsonb_build_object('rls', c.relrowsecurity,
           'cols', (SELECT jsonb_agg(a.attname || ':' || format_type(a.atttypid, a.atttypmod) ORDER BY a.attname)
                    FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped),
           'anon_sel', has_table_privilege('anon', c.oid, 'SELECT'),
           'anon_ins', has_table_privilege('anon', c.oid, 'INSERT'),
           'auth_sel', has_table_privilege('authenticated', c.oid, 'SELECT'))
  FROM pg_class c
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r','p')
    AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype = 'e')
  UNION ALL
  SELECT 'visao', c.relname,
         jsonb_build_object('def', md5(regexp_replace(pg_get_viewdef(c.oid), '\s+', ' ', 'g')), 'opt', c.reloptions,
           'anon_sel', has_table_privilege('anon', c.oid, 'SELECT'))
  FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('v','m')
  UNION ALL
  SELECT 'regra', n.nspname || '.' || c.relname || '.' || pol.polname,
         jsonb_build_object('cmd', pol.polcmd, 'perm', pol.polpermissive,
           'roles', (SELECT jsonb_agg(nome ORDER BY nome) FROM (SELECT CASE WHEN r = 0 THEN 'public' ELSE pg_get_userbyid(r) END AS nome FROM unnest(pol.polroles) r) z),
           'using', regexp_replace(coalesce(pg_get_expr(pol.polqual, pol.polrelid), ''), '\s+', ' ', 'g'),
           'check', regexp_replace(coalesce(pg_get_expr(pol.polwithcheck, pol.polrelid), ''), '\s+', ' ', 'g'))
  FROM pg_policy pol JOIN pg_class c ON c.oid = pol.polrelid JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname IN ('public', 'storage')
  UNION ALL
  SELECT 'gatilho', c.relname || '.' || t.tgname,
         jsonb_build_object('def', regexp_replace(pg_get_triggerdef(t.oid), '\s+', ' ', 'g'), 'on', t.tgenabled::text)
  FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
  WHERE c.relnamespace = 'public'::regnamespace AND NOT t.tgisinternal
) x;
