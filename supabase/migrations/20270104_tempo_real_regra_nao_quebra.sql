-- Tempo real isolado por estabelecimento: a regra de leitura nunca dá erro.
--
-- O problema (medido em produção em 2026-12-06, pelo teste de carga e pelos
-- logs do Realtime):
--   O tempo real do Supabase (modo antigo, postgres_changes) confere a regra de
--   leitura de TODOS os aparelhos conectados numa tabela antes de entregar uma
--   linha nova ou alterada, numa consulta só. Se a regra der ERRO para um
--   aparelho, a consulta inteira cai e a linha não chega a NINGUÉM, de nenhum
--   estabelecimento. Duas abas que nada tinham com o GastroMundi derrubavam as
--   comandas novas dele:
--     1. Aba do Console (conta da plataforma, sem estabelecimento). No tempo
--        real o estabelecimento chega como o texto "null", e
--        `tenant_atual_id()` fazia `'null'::uuid`: "invalid input syntax for
--        type uuid".
--     2. Aba sem login (ou com a sessão vencida). A regra chama
--        `assinatura_atual_ativa()`, que só `authenticated` podia executar:
--        "permission denied for function assinatura_atual_ativa".
--   A exclusão chegava, porque o tempo real não confere regra na exclusão. Por
--   isso a comanda sumia dos outros aparelhos, mas nunca aparecia.
--
-- A correção: as duas funções que as regras das tabelas ao vivo usam passam a
-- responder para qualquer visitante, sem erro. Quem não é do estabelecimento
-- continua sem ver nada, porque a regra NEGA (falso), só deixa de QUEBRAR.
--   • `tenant_atual_id()` só converte o que é um código válido; qualquer outra
--     coisa ("null", vazio, lixo) vira "sem estabelecimento" (NULL). Com NULL,
--     `tenant_id = tenant_atual_id()` é falso e a linha fica escondida, como já
--     era para quem não tem estabelecimento.
--   • `assinatura_atual_ativa()` pode ser executada por `anon`. Ela é SECURITY
--     DEFINER e só responde verdadeiro ou falso sobre o estabelecimento do
--     próprio token; para quem não tem, a regra de estabelecimento já esconde
--     tudo. Nenhum dado novo fica visível.
--
-- Nenhuma regra (policy) muda. Vale para as seis tabelas ao vivo (pending,
-- mesas, sales, estoque, delivery_pedidos, jarvas_insights) e também para a
-- regra do canal do Broadcast (20261231), que usa `tenant_atual_id()`.
--
-- Cenários: scripts/cenarios-banco/50-tempo-real-isolado.sql.
-- Aplica mais de uma vez sem erro.

CREATE OR REPLACE FUNCTION public.tenant_atual_id()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT CASE
    WHEN v.texto ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN v.texto::uuid
  END
  FROM (SELECT auth.jwt() -> 'app_metadata' ->> 'tenant_id' AS texto) AS v;
$$;

GRANT EXECUTE ON FUNCTION public.tenant_atual_id() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assinatura_atual_ativa() TO anon, authenticated;
