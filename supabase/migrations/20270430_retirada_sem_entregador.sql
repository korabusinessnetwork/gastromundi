-- ══════════════════════════════════════════════════════════════════
-- 20270430 · Pedido de retirada não tem entregador (rodada 298, reteste do QA
--            de 24/12/2026)
--
-- Nasceu como 20270414, em cima da 20270207. Na integração com a main, a
-- 20270420 (agendar pedido, rodada 300 da main) redefiniu esta mesma função
-- com a recusa do agendado; esta migration passou para depois dela, com o corpo
-- da 20270420 e a recusa da retirada a mais.
--
-- O DEFEITO
-- O cartão do pedido de retirada oferecia escolher entregador, e o banco
-- gravava. No reteste, o caixa escolheu um entregador para a retirada
-- 261224-027 em preparo: o pedido ficou com entregador_id e
-- valor_entregador = 6,00, e o Pagamento dos entregadores passou de 3
-- entregues e R$ 18,00 para 4 e R$ 24,00, contando a retirada. Retirada não
-- tem entregador nem corrida: o cliente busca no balcão (DELIVERY.md, Como
-- receber), e o espelho começa com RETIRADA NO LOCAL justamente para o pedido
-- não sair na mochila de um entregador.
--
-- O app desta rodada já não oferece o seletor na retirada, a regra da tela
-- recusa (mudarEntregadorDoPedido) e o pagamento ignora a retirada, inclusive
-- o dado antigo que tenha entregador. Esta migration põe a mesma regra no
-- banco, para o login de caixa, gerente ou administrador não gravar a corrida
-- pela API: é uma regra do dado, de qualquer cargo, e não uma decisão de quem
-- pode o quê.
--
-- O QUE MUDA
-- Só o corpo de delivery_pedido_so_operacao (o da 20270420), o gatilho que já
-- limita as colunas que o painel muda no pedido. A recusa do agendado e a
-- conferência das colunas ficam iguais, letra por letra; entra uma terceira: no
-- pedido de retirada, o painel não põe nem troca entregador ou valor da corrida.
-- Tirar (os dois nulos) continua valendo.
--
-- ORDEM ENTRE AS MIGRATIONS: esta só aplica depois da 20270420. Antes dela, ela
-- recusa no começo, sem mudar nada: aplicada primeiro, a 20270420 viria depois e
-- trocaria o corpo pelo dela, sem a recusa da retirada.
--
-- O QUE JÁ ESTÁ GRAVADO
-- A retirada que já tem entregador fica como está: mudar a etapa dela ou
-- marcar a corrida como paga não mexe nas duas colunas e passa. Trocar o
-- entregador ou o valor é recusado, e tirar o entregador passa. O pagamento do
-- app não conta essa corrida. Para contar, só de leitura:
--   SELECT tenant_id, numero, status, entregador_id, valor_entregador, entregador_pago_em
--     FROM public.delivery_pedidos
--    WHERE tipo_entrega = 'retirada' AND (entregador_id IS NOT NULL OR valor_entregador IS NOT NULL);
--
-- QUEM NÃO É O APP
-- O servidor (service_role, funções SECURITY DEFINER) passa direto, como
-- sempre passou por este gatilho: nenhum caminho do servidor grava entregador.
--
-- SEM TRAVA DE TABELA
-- CREATE OR REPLACE FUNCTION troca o corpo da função no catálogo e não pede
-- delivery_pedidos: o gatilho delivery_pedidos_so_operacao continua o mesmo e
-- chama a função pelo nome. O site, o painel e o caixa não esperam a migration,
-- nem ela espera por eles (cenário 175, bloco 6, com uma gravação do painel
-- aberta ao mesmo tempo). Por isso não há LOCK TABLE aqui; a lição do
-- memory/learnings.md (pedir a tabela sem esperar, com prazo total) vale para
-- a migration que troca o gatilho ou a policy, e esta não troca.
--
-- ORDEM: o app desta rodada primeiro, esta migration depois. No intervalo, o app
-- novo já não oferece o seletor na retirada. Na ordem inversa, o app antigo
-- mostraria o seletor e, ao escolher, "Não foi possível atribuir o entregador.
-- Tente novamente.", sem gravar nada.
--
-- PARA VOLTAR ATRÁS: reaplicar o CREATE OR REPLACE FUNCTION da 20270420.
--
-- Idempotente. Provado em scripts/cenarios-banco/175-retirada-sem-entregador.sql.
-- RODAR MANUALMENTE no SQL Editor do Supabase.
-- ══════════════════════════════════════════════════════════════════

-- Antes da 20270420 esta migration não aplica: a recusa do agendado tem de estar
-- no corpo de agora, senão a 20270420, aplicada depois, apagaria a da retirada.
DO $antes$
BEGIN
  IF (SELECT position('OLD.status = ''agendado'' AND NEW.status = ''em_preparo''' in p.prosrc) = 0
        FROM pg_proc p WHERE p.oid = 'public.delivery_pedido_so_operacao()'::regprocedure) THEN
    RAISE EXCEPTION 'Retirada sem entregador: aplique antes a 20270420_agendar_pedido_do_delivery.';
  END IF;
END
$antes$;

-- As colunas que o painel muda, e o que ele não pode no agendado e na retirada.
-- "Usuário do app" é decidido por current_user ('authenticated' ou 'anon'), como
-- em 20270207: por isso esta função NÃO é SECURITY DEFINER.
CREATE OR REPLACE FUNCTION public.delivery_pedido_so_operacao()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF OLD.status = 'agendado' AND NEW.status = 'em_preparo' THEN
    RAISE EXCEPTION 'Este pedido é agendado. Toque em Começar o preparo para mandar para a cozinha.'
      USING ERRCODE = 'check_violation';
  END IF;
  IF (to_jsonb(NEW) - ARRAY['status', 'entregador_id', 'valor_entregador', 'entregador_pago_em', 'updated_at'])
     IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status', 'entregador_id', 'valor_entregador', 'entregador_pago_em', 'updated_at']) THEN
    RAISE EXCEPTION 'No pedido do delivery, o painel só muda a etapa e o entregador. Valores, pagamento e dados do cliente ficam como o cliente pediu.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- Retirada: o cliente busca no balcão. O painel não põe nem troca entregador
  -- ou corrida; tirar (os dois nulos) e o que não mexe nas duas colunas passam,
  -- inclusive na retirada antiga que já tem entregador.
  IF NEW.tipo_entrega = 'retirada'
     AND (NEW.entregador_id IS NOT NULL OR NEW.valor_entregador IS NOT NULL)
     AND (NEW.entregador_id, NEW.valor_entregador) IS DISTINCT FROM (OLD.entregador_id, OLD.valor_entregador) THEN
    RAISE EXCEPTION 'Pedido de retirada não tem entregador: o cliente busca no balcão.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.delivery_pedido_so_operacao() FROM PUBLIC, anon, authenticated;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270430_retirada_sem_entregador');
