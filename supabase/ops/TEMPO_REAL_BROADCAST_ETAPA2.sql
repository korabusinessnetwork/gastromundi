-- Tempo real por Broadcast, ETAPA 2. NÃO é migration: roda à mão, depois que
--   1. supabase/migrations/20261231_tempo_real_broadcast.sql foi aplicada, e
--   2. VITE_TEMPO_REAL_BROADCAST=1 está na Vercel, com a produção publicada de
--      novo e um dia de operação sem reclamação (aparelhos com a versão nova).
--
-- O que faz: tira as tabelas da publicação do modo antigo. A partir daqui, a
-- exclusão de uma linha deixa de ser entregue aos outros estabelecimentos, e o
-- banco para de conferir cada mudança contra todos os aparelhos.
--
-- Depois, no painel: Realtime, Settings, desligar "Allow public access", para
-- que só canais privados (com policy) funcionem.
--
-- Para voltar atrás: ALTER PUBLICATION supabase_realtime ADD TABLE ... com as
-- mesmas tabelas, e tirar a variável da Vercel.

-- Só tira as que estão na publicação (o painel pode não ter ligado todas).
DO $$
DECLARE
  v_tabela text;
BEGIN
  FOREACH v_tabela IN ARRAY ARRAY['mesas', 'pending', 'delivery_pedidos', 'sales', 'estoque', 'jarvas_insights', 'produtos_em_falta', 'pedidos_de_conta', 'chamados_da_mesa', 'pedidos_da_mesa'] LOOP
    IF EXISTS (
      SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = v_tabela
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime DROP TABLE public.%I', v_tabela);
    END IF;
  END LOOP;
END;
$$;

-- Conferência: deve voltar vazio.
SELECT tablename FROM pg_publication_tables
 WHERE pubname = 'supabase_realtime' AND schemaname = 'public'
   AND tablename IN ('mesas', 'pending', 'delivery_pedidos', 'sales', 'estoque', 'jarvas_insights', 'produtos_em_falta', 'pedidos_de_conta', 'chamados_da_mesa', 'pedidos_da_mesa');
