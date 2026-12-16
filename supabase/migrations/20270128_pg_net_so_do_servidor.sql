-- ══════════════════════════════════════════════════════════════════
-- 20270128 · pg_net só para o servidor (revisão de segurança de 2026-12-16,
-- modo guia da skill security-audit)
--
-- Ligar o pg_net (20270126, aviso do vigia pelo Sentry) trouxe o padrão do
-- Supabase: visitante (anon) e usuário logado (authenticated) podiam executar
-- net.http_post, net.http_get e net.http_delete e ler as tabelas internas do
-- pg_net (a fila de requisições, com os cabeçalhos, e as respostas).
--
-- Não havia caminho para explorar isso: a API do site expõe só os esquemas
-- public e graphql_public, e nenhuma função pública monta SQL com texto de
-- fora. Mas bastaria uma segunda falha para o banco virar ponte para outros
-- endereços. Quem usa o pg_net é só a conferência do vigia, que roda como
-- dono do banco pelo pg_cron; aqui o acesso de anon, authenticated e PUBLIC
-- sai. O service_role e o dono continuam como estão.
--
-- Sem o pg_net (banco local de testes), não faz nada. Idempotente.
--
-- RESULTADO EM PRODUÇÃO (aplicada em 2026-12-16): sem efeito. No Supabase o
-- esquema net e as funções dele pertencem ao supabase_admin, que deu o acesso
-- a PUBLIC; o postgres (quem aplica migration) não é membro do supabase_admin
-- e não consegue retirar permissão dada por ele. O REVOKE só avisa e segue.
-- No banco de testes funciona porque lá o postgres é o dono. Fechar de fato
-- depende do painel do Supabase (desligar a extensão) ou do suporte; ver
-- .full-auto/PENDENCIAS-DO-MATHEUS.md. O arquivo fica: não faz mal e, se um
-- dia o postgres puder retirar, a reaplicação fecha.
-- ══════════════════════════════════════════════════════════════════

DO $net$
BEGIN
  IF to_regnamespace('net') IS NULL THEN
    RAISE NOTICE 'Sem o esquema net: nada a fechar.';
    RETURN;
  END IF;

  REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA net FROM PUBLIC, anon, authenticated;
  REVOKE ALL ON ALL TABLES IN SCHEMA net FROM PUBLIC, anon, authenticated;
  REVOKE ALL ON ALL SEQUENCES IN SCHEMA net FROM PUBLIC, anon, authenticated;
  REVOKE USAGE ON SCHEMA net FROM PUBLIC, anon, authenticated;
END $net$;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270128_pg_net_so_do_servidor');
