-- Rodar no projeto novo DEPOIS da restauração e do complemento. Só lê.
-- O vigia guarda na própria cópia como cada tabela, função e regra era: aqui ele diz o que voltou
-- diferente. Nada pode aparecer na primeira lista.
SELECT 'voltou diferente: ' || a.objeto AS conferir
  FROM public.vigia_catalogo_atual() a JOIN public.vigia_referencia r ON r.objeto = a.objeto
 -- Em tabela, "ninguém além do dono" tem duas escritas iguais no Postgres: quem responde é a RLS, abaixo.
 WHERE a.hash IS DISTINCT FROM r.hash AND a.objeto NOT LIKE 'tabela %'
UNION ALL
SELECT 'faltou voltar: ' || r.objeto
  FROM public.vigia_referencia r
 WHERE NOT EXISTS (SELECT 1 FROM public.vigia_catalogo_atual() a WHERE a.objeto = r.objeto)
UNION ALL
SELECT 'tabela sem a proteção por estabelecimento (RLS): ' || c.relname
  FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND NOT c.relrowsecurity
ORDER BY 1;

SELECT (SELECT count(*) FROM public.tenants) AS estabelecimentos, (SELECT count(*) FROM auth.users) AS logins,
       (SELECT count(*) FROM public.vendas) AS vendas, (SELECT max(at) FROM public.vendas) AS ultima_venda;
