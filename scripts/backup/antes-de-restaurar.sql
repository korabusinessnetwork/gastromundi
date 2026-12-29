-- Rodar no projeto NOVO, junto da restauração e antes dela (docs/05_FLUXOS/backup-do-banco.md).
--
-- O projeto novo do Supabase vem de fábrica dando tudo o que se cria no schema public ao visitante
-- (anon) e a quem entrou (authenticated). A cópia guarda só as permissões que ela dá, e não as que
-- foram tiradas em relação a esse padrão. Sem este passo a restauração termina sem erro, e o
-- visitante passa a poder chamar as funções internas do sistema: medido em 28/12/2026, 178 no lugar
-- de 24. A própria cópia devolve, no fim, o padrão que o banco de produção usa.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated, service_role;
