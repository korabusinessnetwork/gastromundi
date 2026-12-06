-- Tempo real por Broadcast privado, por estabelecimento (plano de capacidade,
-- docs/01_ARQUITETURA/capacidade-e-custos.md, item 1 de "O que precisa mudar").
--
-- Por quê: no modo antigo (postgres_changes), a exclusão de uma linha é
-- entregue a todos os aparelhos conectados de todos os estabelecimentos, com a
-- chave da linha (o Supabase não filtra DELETE nem aplica RLS a ele). E cada
-- mudança é conferida contra todos os aparelhos, o que não escala.
--
-- Como fica: um gatilho em cada tabela que atualiza ao vivo publica a mudança
-- no canal privado do próprio estabelecimento, `gm:<tenant_id>`, com o evento
-- `<tabela>.<OPERAÇÃO>` (ex.: `mesas.DELETE`). A policy em realtime.messages só
-- deixa ler o canal cujo tenant é o do token de quem ouve. Ninguém escreve nesses
-- canais pelo navegador: não há policy de INSERT.
--
-- Compatível com o modo antigo: aplicar esta migration não muda nada na tela.
-- A tela só passa a ouvir o Broadcast quando VITE_TEMPO_REAL_BROADCAST=1 na
-- Vercel. O passo seguinte (tirar as tabelas da publicação supabase_realtime e
-- desligar o acesso público do Realtime) está em
-- supabase/ops/TEMPO_REAL_BROADCAST_ETAPA2.sql e só roda depois disso.

CREATE OR REPLACE FUNCTION public.gm_transmitir_mudanca()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tenant uuid := COALESCE(NEW.tenant_id, OLD.tenant_id);
BEGIN
  IF v_tenant IS NOT NULL THEN
    PERFORM realtime.broadcast_changes(
      'gm:' || v_tenant::text,             -- canal do estabelecimento
      TG_TABLE_NAME || '.' || TG_OP,       -- evento: tabela e operação
      TG_OP,
      TG_TABLE_NAME,
      TG_TABLE_SCHEMA,
      NEW,
      OLD
    );
  END IF;
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.gm_transmitir_mudanca() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS gm_transmitir ON public.mesas;
CREATE TRIGGER gm_transmitir AFTER INSERT OR UPDATE OR DELETE ON public.mesas
  FOR EACH ROW EXECUTE FUNCTION public.gm_transmitir_mudanca();

DROP TRIGGER IF EXISTS gm_transmitir ON public.pending;
CREATE TRIGGER gm_transmitir AFTER INSERT OR UPDATE OR DELETE ON public.pending
  FOR EACH ROW EXECUTE FUNCTION public.gm_transmitir_mudanca();

DROP TRIGGER IF EXISTS gm_transmitir ON public.delivery_pedidos;
CREATE TRIGGER gm_transmitir AFTER INSERT OR UPDATE OR DELETE ON public.delivery_pedidos
  FOR EACH ROW EXECUTE FUNCTION public.gm_transmitir_mudanca();

DROP TRIGGER IF EXISTS gm_transmitir ON public.sales;
CREATE TRIGGER gm_transmitir AFTER INSERT OR UPDATE OR DELETE ON public.sales
  FOR EACH ROW EXECUTE FUNCTION public.gm_transmitir_mudanca();

DROP TRIGGER IF EXISTS gm_transmitir ON public.estoque;
CREATE TRIGGER gm_transmitir AFTER INSERT OR UPDATE OR DELETE ON public.estoque
  FOR EACH ROW EXECUTE FUNCTION public.gm_transmitir_mudanca();

DROP TRIGGER IF EXISTS gm_transmitir ON public.jarvas_insights;
CREATE TRIGGER gm_transmitir AFTER INSERT OR UPDATE OR DELETE ON public.jarvas_insights
  FOR EACH ROW EXECUTE FUNCTION public.gm_transmitir_mudanca();

-- Quem ouve: só o canal do próprio estabelecimento, e só mensagem de Broadcast.
-- Sem tenant no token (super-admin), a comparação dá nulo e nada é lido.
DROP POLICY IF EXISTS gm_ler_canal_do_estabelecimento ON realtime.messages;
CREATE POLICY gm_ler_canal_do_estabelecimento ON realtime.messages
  FOR SELECT TO authenticated
  USING (
    realtime.messages.extension = 'broadcast'
    AND (SELECT realtime.topic()) = 'gm:' || (SELECT public.tenant_atual_id())::text
  );
