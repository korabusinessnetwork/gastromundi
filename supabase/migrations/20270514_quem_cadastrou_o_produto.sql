-- ══════════════════════════════════════════════════════════════════
-- 20270514 · O produto cadastrado sem resposta é achado pela chave da
--            tentativa, e não pelo nome (rodada 336, TD093,
--            specs/produto-cadastrado-sem-resposta-pelo-id.md)
--
-- O QUE FALTAVA
-- O cadastro de produto que ficou sem resposta do banco (a internet cai depois
-- do envio) pode ter sido gravado. O app relia a lista e tomava como o gravado
-- um produto que não estava nela antes, com o mesmo nome, a mesma categoria e o
-- mesmo preço. O produto igual cadastrado por outro aparelho no mesmo intervalo
-- passava pelo critério: no grupo de escolha, entrava o dele; na janela do
-- produto do Delivery, a camada do delivery dele era regravada.
--
-- O QUE MUDA
-- 1. products.chave_do_cadastro (uuid, pode ser nula, sem valor padrão): o
--    aparelho gera uma chave para cada tentativa de cadastro e a manda junto, a
--    mesma em toda tentativa repetida. Depois da falta de resposta, o produto é
--    procurado na lista relida pela chave.
-- 2. O índice único products_chave_do_cadastro_unica (tenant_id,
--    chave_do_cadastro), só onde a chave não é nula: a mesma tentativa mandada
--    de novo é recusada (23505, com o nome do índice na mensagem), e nunca vira
--    dois produtos. Por estabelecimento: a chave de uma loja não recusa nem
--    revela nada da outra.
--
-- PARA VOLTAR ATRÁS (só com o ok do dono, no SQL Editor; o app novo cai na
-- recusa PGRST204 e segue sem a chave):
--   DROP INDEX public.products_chave_do_cadastro_unica;
--   ALTER TABLE public.products DROP COLUMN chave_do_cadastro;
--   SELECT public.vigia_aceitar('volta_20270514');
-- senão o vigia avisa como mudança feita por fora (supabase/ops/README.md).
--
-- POR QUE UMA COLUNA, e não o id escolhido pelo app: o gatilho
-- products_id_pelo_banco (20270320) tira o id da sequência para quem grava pelo
-- app, de propósito (o id escolhido pelo app derrubava o cadastro das outras
-- lojas).
--
-- O QUE CONTINUA IGUAL
-- - A RLS de products não muda: nenhuma regra nova, nenhuma trocada. Quem
--   cadastra continua sendo o gerente e o administrador em dia (20270331).
-- - O cadastro sem a chave (a aba na versão anterior, o servidor, a importação
--   do Jarvas) grava como sempre, com a chave nula, e quantos quiser.
-- - O cardápio público monta cada produto campo a campo: a coluna nova não sai
--   para o visitante.
-- - O app novo contra o banco sem esta migration: o PostgREST recusa a coluna
--   (PGRST204), nada é gravado, e o app cadastra de novo sem ela e procura pelo
--   nome, como antes (src/features/cardapio/dados/produtos.js).
--
-- ORDEM DE PUBLICAÇÃO: o app antes, a migration depois, ou o contrário; as duas
-- ordens funcionam. Ver o spec, seção "Ordem segura de publicação".
--
-- Precisa da 20270320 e da 20270331, já aplicadas. Idempotente.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. A coluna e o índice ────────────────────────────────────────
-- Mudar a tabela pede ela só para si, e quem vende e quem abre o cardápio espera
-- junto. A espera é de no máximo meio segundo: se vier "canceling statement due
-- to lock timeout", nada mudou, e é só rodar de novo. A coluna nasce nula e sem
-- valor padrão, o que não reescreve a tabela; o índice só guarda as linhas com
-- chave, e nenhuma tem ainda.
DO $coluna$
BEGIN
  PERFORM set_config('lock_timeout', '500ms', true);

  ALTER TABLE public.products ADD COLUMN IF NOT EXISTS chave_do_cadastro uuid;
  COMMENT ON COLUMN public.products.chave_do_cadastro IS
    'A chave da tentativa de cadastro, gerada pelo aparelho (rodada 336, TD093). Acha o produto gravado sem resposta; a mesma tentativa repetida é recusada pelo índice products_chave_do_cadastro_unica. Nula no cadastro sem a chave.';
  CREATE UNIQUE INDEX IF NOT EXISTS products_chave_do_cadastro_unica
    ON public.products (tenant_id, chave_do_cadastro)
    WHERE chave_do_cadastro IS NOT NULL;
END
$coluna$;

-- ── 2. Conferência ────────────────────────────────────────────────
-- Para alto se a coluna, o índice ou a RLS não estão como o app espera.
DO $conf$
BEGIN
  IF NOT EXISTS (
       SELECT 1 FROM pg_attribute
        WHERE attrelid = 'public.products'::regclass AND attname = 'chave_do_cadastro'
          AND NOT attisdropped AND atttypid = 'uuid'::regtype AND NOT attnotnull AND NOT atthasdef) THEN
    RAISE EXCEPTION 'Chave do cadastro: a coluna products.chave_do_cadastro não está como uuid nulo sem valor padrão.';
  END IF;

  IF NOT EXISTS (
       SELECT 1 FROM pg_index i
         JOIN pg_class c ON c.oid = i.indexrelid
        WHERE i.indrelid = 'public.products'::regclass AND c.relname = 'products_chave_do_cadastro_unica'
          AND i.indisunique AND i.indisvalid
          AND pg_get_indexdef(i.indexrelid) LIKE '%(tenant_id, chave_do_cadastro) WHERE (chave_do_cadastro IS NOT NULL)') THEN
    RAISE EXCEPTION 'Chave do cadastro: o índice products_chave_do_cadastro_unica não é único por estabelecimento.';
  END IF;

  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.products'::regclass)
     OR EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'products'
                 AND (coalesce(qual, '') || coalesce(with_check, '')) LIKE '%chave_do_cadastro%') THEN
    RAISE EXCEPTION 'Chave do cadastro: a RLS de products mudou.';
  END IF;
END
$conf$;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270514_quem_cadastrou_o_produto');
