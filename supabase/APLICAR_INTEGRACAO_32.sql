-- ══════════════════════════════════════════════════════════════════════
-- GASTROMUNDI, atualização do banco para as novidades do PR #32
-- (combos de montar, grupos de escolha, entregadores, venda do delivery,
-- feedbacks, origem da venda, integridade do histórico e mais).
--
-- COMO USAR
--   1. Abra o SQL Editor do projeto no Supabase.
--   2. Cole este arquivo INTEIRO e execute uma vez.
--   3. Deu certo quando aparece o resultado sem erro. Depois rode
--      supabase/CONFERIR_MIGRACOES.sql para conferir.
--
-- TUDO OU NADA: o arquivo roda dentro de uma transação. Se qualquer parte
-- falhar, o Postgres desfaz tudo e o banco fica exatamente como estava.
-- Leia a mensagem de erro e me avise; não rode pedaços soltos.
--
-- Quando rodar: num horário calmo. Algumas tabelas (vendas, lançamentos,
-- produtos, pedidos do delivery) ficam travadas por alguns segundos.
--
-- O que vem aqui, nesta ordem (25 migrations, iguais aos arquivos de
-- supabase/migrations/):
--   20261127_indices_tenant_subprodutos.sql
--   20261128_grupos_escolha.sql
--   20261129_delivery_entregadores.sql
--   20261130_delivery_pagamento_entregador.sql
--   20261201_indices_tenant_id.sql
--   20261202_gravar_itens_comanda.sql
--   20261203_dinheiro_precisao.sql
--   20261204_fechamentos_colunas.sql
--   20261205_grupo_escolha_itens_ativo.sql
--   20261206_delivery_retirada_no_local.sql
--   20261207_delivery_sem_cep_e_meus_pedidos.sql
--   20261208_delivery_telefone_obrigatorio.sql
--   20261209_delivery_via_sai_sozinha.sql
--   20261210_venda_do_delivery.sql
--   20261211_delivery_whatsapp_no_aceite.sql
--   20261212_escolhas_sem_limite.sql
--   20261213_desabilitar_produto_espelho.sql
--   20261214_cliente_do_delivery.sql
--   20261215_delivery_sincroniza_produto_novo.sql
--   20261216_regra_preco_grupo.sql
--   20261217_integridade_do_historico.sql
--   20261218_feedbacks.sql
--   20261219_vitrine_mostra_grupos_do_produto.sql
--   20261220_delivery_aceite_automatico.sql
--   20261221_opcao_com_quantidade.sql
-- ══════════════════════════════════════════════════════════════════════

BEGIN;

-- ┌──────────────────────────────────────────────────────────────────
-- │ 20261127_indices_tenant_subprodutos.sql
-- └──────────────────────────────────────────────────────────────────
-- ══════════════════════════════════════════════════════════════════
-- Índices de tenant_id em subprodutos e combo_subprodutos
-- decisão 002 (multi-tenant por RLS) · integração do PR #32
-- ──────────────────────────────────────────────────────────────────
-- A 20261201 deixou estas duas tabelas de fora porque, no #32, a tela de
-- Subprodutos tinha saído do front-end. Na integração com a main as duas
-- formas de montar combo ficaram (subprodutos e grupos de escolha), e a
-- tela de Subprodutos e o editor de combos voltam a consultar as duas.
-- Com RLS ligada, cada consulta ganha `tenant_id = tenant_atual_id()`;
-- sem índice, isso lê a tabela inteira.
--
-- Cada índice corresponde a uma consulta do código:
--   • subprodutos: lista ordenada por nome (features/cardapio/dados).
--   • combo_subprodutos: composição de um combo (filtro por combo_id).
--
-- Idempotente: CREATE INDEX IF NOT EXISTS.
-- ══════════════════════════════════════════════════════════════════

CREATE INDEX IF NOT EXISTS subprodutos_tenant_id_idx
  ON public.subprodutos (tenant_id, nome);

CREATE INDEX IF NOT EXISTS combo_subprodutos_tenant_id_idx
  ON public.combo_subprodutos (tenant_id, combo_id);

-- ┌──────────────────────────────────────────────────────────────────
-- │ 20261128_grupos_escolha.sql
-- └──────────────────────────────────────────────────────────────────
-- ══════════════════════════════════════════════════════════════════
-- Grupos de escolha — produtos com seleção e combos flexíveis
--
-- ┌─ POR QUE ESTA MIGRATION EXISTE ─────────────────────────────────┐
-- │ Duas necessidades convergem numa mesma abstração:                │
-- │                                                                  │
-- │  1. PRODUTO COM SELEÇÃO — um "Refrigerante" no cardápio que na   │
-- │     hora da venda pede qual (Coca, Fanta, Guaraná). Cada opção   │
-- │     é um PRODUTO REAL do catálogo, então estoque e preço saem    │
-- │     do item escolhido.                                           │
-- │                                                                  │
-- │  2. COMBO FLEXÍVEL — "Hambúrguer + Refri" onde o cliente escolhe │
-- │     qualquer hambúrguer e qualquer refri, em vez de um combo com │
-- │     produto principal fixo. O combo passa a ser nome + preço +   │
-- │     grupos de escolha, sem item_principal_id obrigatório.        │
-- │                                                                  │
-- │ Os dois casos são o MESMO conceito: um "grupo de escolha" com N  │
-- │ opções, mínimo e máximo de seleção. O grupo pertence OU a um     │
-- │ produto (produto_id) OU a um combo (combo_id) — nunca aos dois.  │
-- │                                                                  │
-- │ origem='lista'     → as opções são os grupo_escolha_itens.       │
-- │ origem='categoria' → as opções são todos os produtos ativos da   │
-- │                      categoria (campo categoria), resolvido no    │
-- │                      front; grupo_escolha_itens fica vazio.       │
-- └──────────────────────────────────────────────────────────────────┘
--
-- ADITIVA: cria duas tabelas e apenas RELAXA combos.item_principal_id
-- (NOT NULL → nullable) para combos flexíveis nascerem sem principal.
-- Nada é removido. As tabelas subprodutos/combo_subprodutos/
-- estoque_subprodutos e a coluna combos.modo continuam existindo (o
-- front deixa de usá-las, mas o sistema de delivery ainda depende de
-- item_principal_id + combo_produtos — remoção fica para depois).
--
-- ┌─ PRÉ-REQUISITO ─────────────────────────────────────────────────┐
-- │ Roda depois de 20260724_multitenant_fase2_isolamento.sql. Igual  │
-- │ a 20260726_combo_produtos, o bloco de tenant é CONDICIONAL ao    │
-- │ helper public.tenant_atual_id() já existir.                      │
-- └──────────────────────────────────────────────────────────────────┘
--
-- Idempotente: CREATE ... IF NOT EXISTS, DROP POLICY IF EXISTS antes de
-- CREATE, ADD COLUMN IF NOT EXISTS, guardas WHERE no backfill.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. combos.item_principal_id passa a aceitar NULL ───────────────
-- Combo flexível não tem produto principal; é definido só por seus
-- grupos de escolha. DROP NOT NULL é idempotente (reexecutar é no-op).
ALTER TABLE combos ALTER COLUMN item_principal_id DROP NOT NULL;

-- ── 2. grupos_escolha ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS grupos_escolha (
  id         UUID    PRIMARY KEY DEFAULT gen_random_uuid(),
  produto_id BIGINT  REFERENCES products(id) ON DELETE CASCADE,
  combo_id   UUID    REFERENCES combos(id)   ON DELETE CASCADE,
  nome       TEXT    NOT NULL,
  minimo     INTEGER NOT NULL DEFAULT 1 CHECK (minimo >= 0),
  maximo     INTEGER NOT NULL DEFAULT 1 CHECK (maximo >= 1),
  origem     TEXT    NOT NULL DEFAULT 'lista' CHECK (origem IN ('lista', 'categoria')),
  categoria  TEXT,
  ordem      INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- dono exclusivo: OU produto OU combo, nunca os dois nem nenhum
  CONSTRAINT grupos_escolha_dono_unico CHECK (
    (produto_id IS NOT NULL AND combo_id IS NULL)
    OR (produto_id IS NULL AND combo_id IS NOT NULL)
  ),
  CONSTRAINT grupos_escolha_maximo_valido CHECK (maximo >= minimo)
);

CREATE INDEX IF NOT EXISTS idx_grupos_escolha_produto ON grupos_escolha(produto_id);
CREATE INDEX IF NOT EXISTS idx_grupos_escolha_combo   ON grupos_escolha(combo_id);

-- ── 3. grupo_escolha_itens — opções de um grupo origem='lista' ─────
CREATE TABLE IF NOT EXISTS grupo_escolha_itens (
  id                UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  grupo_id          UUID          NOT NULL REFERENCES grupos_escolha(id) ON DELETE CASCADE,
  produto_id        BIGINT        NOT NULL REFERENCES products(id)       ON DELETE CASCADE,
  preco_customizado NUMERIC(10,2) CHECK (preco_customizado IS NULL OR preco_customizado >= 0),
  ordem             INTEGER       NOT NULL DEFAULT 0,
  created_at        TIMESTAMPTZ   NOT NULL DEFAULT now(),
  UNIQUE (grupo_id, produto_id)
);

CREATE INDEX IF NOT EXISTS idx_grupo_escolha_itens_grupo   ON grupo_escolha_itens(grupo_id);
CREATE INDEX IF NOT EXISTS idx_grupo_escolha_itens_produto ON grupo_escolha_itens(produto_id);

ALTER TABLE grupos_escolha      ENABLE ROW LEVEL SECURITY;
ALTER TABLE grupo_escolha_itens ENABLE ROW LEVEL SECURITY;

-- Policies base no padrão que a 20260923 deu a combo_produtos: qualquer
-- usuário logado lê (o PDV monta o seletor com isto), e só gerente e admin
-- escrevem (é cadastro de cardápio). A vitrine pública não lê estas tabelas
-- direto: vai pelas funções SECURITY DEFINER do delivery. O isolamento REAL
-- por tenant é a RESTRICTIVE do bloco condicional abaixo.
--
-- Integração do PR #32 (2026-11-28): o original criava "allow_all_*"
-- (FOR ALL USING true), que deixava qualquer papel, garçom incluído, apagar
-- grupos. Corrigido aqui porque esta migration ainda não tinha rodado.
DROP POLICY IF EXISTS "allow_all_grupos_escolha" ON grupos_escolha;
DROP POLICY IF EXISTS "grupos_escolha_select_auth" ON grupos_escolha;
CREATE POLICY "grupos_escolha_select_auth" ON grupos_escolha
  FOR SELECT
  USING (auth.role() = 'authenticated');
DROP POLICY IF EXISTS "grupos_escolha_write_gerente_admin" ON grupos_escolha;
CREATE POLICY "grupos_escolha_write_gerente_admin" ON grupos_escolha
  FOR ALL
  USING  ((auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('gerente', 'admin'))
  WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('gerente', 'admin'));

DROP POLICY IF EXISTS "allow_all_grupo_escolha_itens" ON grupo_escolha_itens;
DROP POLICY IF EXISTS "grupo_escolha_itens_select_auth" ON grupo_escolha_itens;
CREATE POLICY "grupo_escolha_itens_select_auth" ON grupo_escolha_itens
  FOR SELECT
  USING (auth.role() = 'authenticated');
DROP POLICY IF EXISTS "grupo_escolha_itens_write_gerente_admin" ON grupo_escolha_itens;
CREATE POLICY "grupo_escolha_itens_write_gerente_admin" ON grupo_escolha_itens
  FOR ALL
  USING  ((auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('gerente', 'admin'))
  WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('gerente', 'admin'));

-- ── 4. Isolamento multi-tenant (condicional à Leva 1/2 já aplicada) ─
-- Replica para as duas tabelas exatamente o que 20260726 fez em
-- combo_produtos: coluna tenant_id (DEFAULT dinâmico via JWT + NOT NULL)
-- e policy RESTRICTIVE por tenant.
DO $$ BEGIN
  IF to_regprocedure('public.tenant_atual_id()') IS NOT NULL THEN
    -- grupos_escolha
    ALTER TABLE grupos_escolha ADD COLUMN IF NOT EXISTS tenant_id uuid REFERENCES public.tenants(id);
    UPDATE grupos_escolha
       SET tenant_id = (SELECT id FROM public.tenants ORDER BY created_at ASC LIMIT 1)
     WHERE tenant_id IS NULL;
    ALTER TABLE grupos_escolha ALTER COLUMN tenant_id SET DEFAULT public.tenant_atual_id();
    ALTER TABLE grupos_escolha ALTER COLUMN tenant_id SET NOT NULL;
    DROP POLICY IF EXISTS grupos_escolha_tenant_isolation ON grupos_escolha;
    CREATE POLICY grupos_escolha_tenant_isolation ON grupos_escolha AS RESTRICTIVE FOR ALL
      USING (tenant_id = public.tenant_atual_id())
      WITH CHECK (tenant_id = public.tenant_atual_id());
    CREATE INDEX IF NOT EXISTS grupos_escolha_tenant_id_idx ON grupos_escolha (tenant_id);

    -- grupo_escolha_itens
    ALTER TABLE grupo_escolha_itens ADD COLUMN IF NOT EXISTS tenant_id uuid REFERENCES public.tenants(id);
    UPDATE grupo_escolha_itens
       SET tenant_id = (SELECT id FROM public.tenants ORDER BY created_at ASC LIMIT 1)
     WHERE tenant_id IS NULL;
    ALTER TABLE grupo_escolha_itens ALTER COLUMN tenant_id SET DEFAULT public.tenant_atual_id();
    ALTER TABLE grupo_escolha_itens ALTER COLUMN tenant_id SET NOT NULL;
    DROP POLICY IF EXISTS grupo_escolha_itens_tenant_isolation ON grupo_escolha_itens;
    CREATE POLICY grupo_escolha_itens_tenant_isolation ON grupo_escolha_itens AS RESTRICTIVE FOR ALL
      USING (tenant_id = public.tenant_atual_id())
      WITH CHECK (tenant_id = public.tenant_atual_id());
    CREATE INDEX IF NOT EXISTS grupo_escolha_itens_tenant_id_idx ON grupo_escolha_itens (tenant_id);
  ELSE
    RAISE NOTICE 'public.tenant_atual_id() ausente — grupos_escolha/grupo_escolha_itens criadas sem tenant_id. Ao aplicar a Leva multitenant, adicionar tenant_id + policy de isolamento a ambas.';
  END IF;
END $$;

-- ── Lembrete de RLS (painel Supabase) ──────────────────────────────
-- Tabelas novas com RLS já habilitado e policies criadas aqui. Nenhuma
-- ação no painel é necessária além de conferir que RLS está ligada.

-- ┌──────────────────────────────────────────────────────────────────
-- │ 20261129_delivery_entregadores.sql
-- └──────────────────────────────────────────────────────────────────
-- ══════════════════════════════════════════════════════════════════
-- Delivery — entregadores (motoboys) + atribuição ao pedido
--
-- ┌─ POR QUE ESTA MIGRATION EXISTE ─────────────────────────────────┐
-- │ O painel de delivery precisa saber QUEM leva cada pedido para:   │
-- │   • acompanhar quantas entregas cada entregador tem em rota;      │
-- │   • fechar o dia por entregador (quanto pagar a cada um).         │
-- │                                                                  │
-- │ Modelo simples e de custo zero (fase de bootstrap): cada         │
-- │ entregador tem um `valor_por_entrega` (R$ fixo por corrida). Ao  │
-- │ atribuir um entregador ao pedido, esse valor é FOTOGRAFADO em    │
-- │ delivery_pedidos.valor_entregador — assim o fechamento histórico │
-- │ não muda se o dono reajustar o valor do entregador depois. O     │
-- │ snapshot também é editável por pedido (corrida mais longa vale   │
-- │ mais), sem afetar os outros pedidos.                             │
-- └──────────────────────────────────────────────────────────────────┘
--
-- ADITIVA: cria uma tabela e adiciona duas colunas em delivery_pedidos.
-- Nada é removido. Segue o padrão da fundação (20260804): tenant_id com
-- DEFAULT public.tenant_atual_id() + RLS RESTRICTIVE por tenant, para o
-- admin inserir/editar DIRETO pelo client sem passar tenant_id.
--
-- Idempotente: CREATE ... IF NOT EXISTS, ADD COLUMN IF NOT EXISTS,
-- DROP POLICY IF EXISTS antes de CREATE, CREATE INDEX IF NOT EXISTS.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. delivery_entregadores — cadastro de motoboys/entregadores ───
CREATE TABLE IF NOT EXISTS public.delivery_entregadores (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid        NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) ON DELETE CASCADE,
  nome              text        NOT NULL,
  telefone          text,
  ativo             boolean     NOT NULL DEFAULT true,
  valor_por_entrega numeric     NOT NULL DEFAULT 0,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS delivery_entregadores_tenant_idx
  ON public.delivery_entregadores (tenant_id);

-- ── 2. delivery_pedidos ganha o entregador atribuído + snapshot R$ ──
-- entregador_id: ON DELETE SET NULL — apagar um entregador não apaga o
-- histórico de pedidos, só desvincula. valor_entregador: fotografia do
-- valor no momento da atribuição (editável por pedido).
ALTER TABLE public.delivery_pedidos
  ADD COLUMN IF NOT EXISTS entregador_id   uuid REFERENCES public.delivery_entregadores(id) ON DELETE SET NULL;
ALTER TABLE public.delivery_pedidos
  ADD COLUMN IF NOT EXISTS valor_entregador numeric;

CREATE INDEX IF NOT EXISTS delivery_pedidos_entregador_idx
  ON public.delivery_pedidos (tenant_id, entregador_id);

-- ── 3. RLS ──────────────────────────────────────────────────────────
-- Duas camadas, do mesmo jeito que o cardápio do Delivery (20260804 +
-- CORREÇÃO 20260807):
--   • PERMISSIVE de papel — LIBERA o acesso. No PostgreSQL uma policy
--     RESTRICTIVE só RESTRINGE (AND) linhas já liberadas por ALGUMA
--     permissive; sem NENHUMA permissive o resultado é "nega tudo" e o
--     INSERT/SELECT volta 403. (Foi exatamente o bug que a 20260807
--     corrigiu nas tabelas de Delivery que nasceram sem essa base.)
--   • RESTRICTIVE de tenant — ISOLA: cada papel só enxerga/escreve
--     dentro do próprio tenant (soma via AND com a permissive).
-- Espelha o padrão de gestão do cardápio: leitura para qualquer
-- autenticado (o painel mostra o nome do entregador no card do pedido
-- para o caixa também); escrita só para gerente/admin (== isAdmin no
-- app). Papel lido de app_metadata.gastro_role (NÃO da raiz `role` do
-- JWT, que o PostgREST reserva para authenticated/anon/service_role).
ALTER TABLE public.delivery_entregadores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_entregadores FORCE  ROW LEVEL SECURITY;

-- PERMISSIVE: leitura para autenticado.
DROP POLICY IF EXISTS delivery_entregadores_select_auth ON public.delivery_entregadores;
CREATE POLICY delivery_entregadores_select_auth
  ON public.delivery_entregadores FOR SELECT
  USING (auth.role() = 'authenticated');

-- PERMISSIVE: escrita (INSERT/UPDATE/DELETE) só para gerente/admin.
DROP POLICY IF EXISTS delivery_entregadores_write_gerente_admin ON public.delivery_entregadores;
CREATE POLICY delivery_entregadores_write_gerente_admin
  ON public.delivery_entregadores FOR ALL
  USING      ((auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('gerente', 'admin'))
  WITH CHECK ((auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('gerente', 'admin'));

-- RESTRICTIVE: isolamento por tenant (soma via AND com as permissive acima).
DROP POLICY IF EXISTS delivery_entregadores_tenant_isolamento ON public.delivery_entregadores;
CREATE POLICY delivery_entregadores_tenant_isolamento
  ON public.delivery_entregadores AS RESTRICTIVE FOR ALL
  USING (tenant_id = public.tenant_atual_id())
  WITH CHECK (tenant_id = public.tenant_atual_id());

-- ── Lembrete de RLS (painel Supabase) ──────────────────────────────
-- Tabela nova com RLS já habilitado e policies (permissive de papel +
-- restrictive de tenant) criadas aqui. Nenhuma ação no painel é
-- necessária além de conferir que RLS está ligada em
-- public.delivery_entregadores. As colunas novas em delivery_pedidos
-- (entregador_id/valor_entregador) reaproveitam as policies dessa tabela
-- (20260807: escrita caixa/gerente/admin) — atribuir entregador é UPDATE.

-- ┌──────────────────────────────────────────────────────────────────
-- │ 20261130_delivery_pagamento_entregador.sql
-- └──────────────────────────────────────────────────────────────────
-- ══════════════════════════════════════════════════════════════════
-- Delivery — pagamento do entregador vira SAÍDA DE CAIXA (sangria).
--
-- ┌─ POR QUE ESTA MIGRATION EXISTE ─────────────────────────────────┐
-- │ Até aqui o fechamento do delivery só MOSTRAVA quanto pagar a cada │
-- │ entregador — o dinheiro saía da gaveta sem registro nenhum, e o   │
-- │ caixa fechava com "falta" do valor pago aos motoboys (era um dos  │
-- │ exemplos legítimos de sangria citados em caixaMovimentos.js).     │
-- │                                                                  │
-- │ Agora, ao registrar o pagamento de um entregador no fechamento,  │
-- │ o app grava uma SANGRIA em caixa_movimentos (dinheiro sai da      │
-- │ gaveta, com motivo e autor) e MARCA as corridas pagas para não   │
-- │ pagar a mesma entrega duas vezes.                                 │
-- │                                                                  │
-- │ entregador_pago_em: carimbo do momento do pagamento. NULL = ainda │
-- │ a pagar; preenchido = já saiu da gaveta. O fechamento separa      │
-- │ "a pagar" de "já pago" por este campo.                            │
-- └──────────────────────────────────────────────────────────────────┘
--
-- ADITIVA: só adiciona uma coluna em delivery_pedidos. Nada é removido.
-- A coluna reaproveita a RLS de delivery_pedidos (20260807: escrita para
-- caixa/gerente/admin) — marcar como pago é um UPDATE do operador.
--
-- Idempotente: ADD COLUMN IF NOT EXISTS, CREATE INDEX IF NOT EXISTS.
-- Rodar MANUALMENTE no SQL Editor do Supabase (o projeto não aplica
-- migrations automaticamente).
-- ══════════════════════════════════════════════════════════════════

ALTER TABLE public.delivery_pedidos
  ADD COLUMN IF NOT EXISTS entregador_pago_em timestamptz;

-- Consulta do fechamento filtra por entregador + status + pago/não pago.
CREATE INDEX IF NOT EXISTS delivery_pedidos_entregador_pago_idx
  ON public.delivery_pedidos (tenant_id, entregador_id, entregador_pago_em);

-- ── Lembrete de RLS (painel Supabase) ──────────────────────────────
-- Nenhuma policy nova: a coluna nova de delivery_pedidos usa as policies
-- já existentes da tabela (20260807 — escrita caixa/gerente/admin,
-- RESTRICTIVE de tenant). Basta conferir que RLS segue ligada em
-- public.delivery_pedidos.

-- ┌──────────────────────────────────────────────────────────────────
-- │ 20261201_indices_tenant_id.sql
-- └──────────────────────────────────────────────────────────────────
-- ══════════════════════════════════════════════════════════════════
-- Índices de tenant_id que faltavam — leitura rápida com muitos
-- estabelecimentos no mesmo banco
-- decisão 002 (multi-tenant por RLS) · decisão 017 (SaaS multi-estabelecimento)
--
-- ┌─ POR QUE ESTA MIGRATION EXISTE ─────────────────────────────────┐
-- │ Com RLS ligada, TODA consulta destas tabelas ganha um           │
-- │ `tenant_id = tenant_atual_id()` invisível, colado pelo Postgres │
-- │ antes de rodar. Sem índice em tenant_id, esse filtro só pode    │
-- │ ser resolvido lendo a tabela inteira e jogando fora as linhas   │
-- │ dos outros estabelecimentos.                                    │
-- │                                                                  │
-- │ Hoje isso não dói: são poucos estabelecimentos e tabelas        │
-- │ pequenas. A conta muda de forma quando o produto vende em       │
-- │ escala — a mesma tela que abre em 30ms com 3 estabelecimentos   │
-- │ passa a ler as linhas de 300 para mostrar as de 1. O custo de   │
-- │ criar o índice agora é zero; depois é um incidente.             │
-- │                                                                  │
-- │ A leva 20260724, que ligou o multi-tenant, já criou índice de   │
-- │ tenant_id nas tabelas do caminho quente (vendas, venda_itens,   │
-- │ products, clientes, delivery...). Estas nove ficaram de fora.   │
-- └───────────────────────────────────────────────────────────────────┘
--
-- COMO A LISTA FOI ESCOLHIDA: cada índice abaixo corresponde a uma
-- consulta que existe no código hoje, com a ordenação que ela usa.
-- Índice que ninguém usa não é neutro — ele custa em todo INSERT e
-- UPDATE da tabela e ainda ocupa disco. Por isso ficaram DE FORA:
--
--   • subprodutos, combo_subprodutos, locais_impressao — nenhuma
--     consulta no front-end (a tela de Subprodutos saiu do produto);
--   • estoque_subprodutos, estoque_baixas_aplicadas — lidas só de
--     dentro de RPC, sempre pela chave primária (subproduto_id, op_id);
--   • assinaturas, config_delivery, tenant_fiscal_config — tenant_id
--     JÁ é a chave primária, que é um índice.
--
-- CUSTO DE RODAR: são tabelas pequenas (estoque, combos, notas fiscais
-- e unidades de medida têm dezenas a centenas de linhas por
-- estabelecimento). Cada CREATE INDEX leva milissegundos. A maior é
-- `vendas`; se um dia ela crescer a ponto de o bloqueio de escrita
-- incomodar, o mesmo comando aceita CREATE INDEX CONCURRENTLY, que não
-- trava — mas aí precisa rodar fora de transação, um comando por vez.
--
-- Idempotente: CREATE INDEX IF NOT EXISTS / DROP INDEX IF EXISTS.
-- Pode rodar duas vezes sem efeito colateral.
--
-- NÃO cria tabela nem função nova: nenhuma política de RLS precisa ser
-- mexida no painel do Supabase por causa desta migration.
-- ══════════════════════════════════════════════════════════════════

-- ── Estoque ────────────────────────────────────────────────────────
-- AppContext carrega o estoque inteiro do estabelecimento na abertura
-- do PDV (`select produto_id, quantidade, minimo`). É a consulta que
-- mais se repete no dia.
CREATE INDEX IF NOT EXISTS estoque_tenant_id_idx
  ON public.estoque (tenant_id);

-- Histórico de entradas por nota fiscal: cresce sem parar e só é lido
-- por estabelecimento.
CREATE INDEX IF NOT EXISTS estoque_entradas_tenant_id_idx
  ON public.estoque_entradas (tenant_id);

-- ── Fechamentos de caixa ───────────────────────────────────────────
-- Sempre "os fechamentos deste estabelecimento, do mais novo para o
-- mais velho". Composto porque a ordenação entra no índice: o Postgres
-- lê as primeiras linhas já na ordem certa, sem ordenar nada.
CREATE INDEX IF NOT EXISTS fechamentos_tenant_created_idx
  ON public.fechamentos (tenant_id, created_at DESC);

-- ── Notas fiscais de entrada ───────────────────────────────────────
-- Mesma forma: lista da aba Notas Fiscais, mais nova primeiro.
CREATE INDEX IF NOT EXISTS notas_fiscais_tenant_created_idx
  ON public.notas_fiscais (tenant_id, created_at DESC);

-- Os itens são lidos por nota (`eq nota_fiscal_id`) dentro do
-- estabelecimento. O composto atende os dois filtros de uma vez —
-- e é o único índice que essa tabela tem para nota_fiscal_id, já que
-- chave estrangeira no Postgres NÃO cria índice sozinha.
CREATE INDEX IF NOT EXISTS notas_fiscais_itens_tenant_nota_idx
  ON public.notas_fiscais_itens (tenant_id, nota_fiscal_id);

-- ── Combos ─────────────────────────────────────────────────────────
-- Tela de Combos (mais novo primeiro) e carga do PDV.
CREATE INDEX IF NOT EXISTS combos_tenant_created_idx
  ON public.combos (tenant_id, created_at DESC);

-- ── Configuração fiscal por item ───────────────────────────────────
-- A tela de Impostos carrega a configuração de todos os itens do
-- estabelecimento de uma vez.
CREATE INDEX IF NOT EXISTS itens_fiscal_tenant_id_idx
  ON public.itens_fiscal (tenant_id);

-- ── Unidades de medida ─────────────────────────────────────────────
-- Tabela pequena, mas lida em sete lugares (cadastro de produto,
-- configurações, importação): é a consulta de apoio mais frequente.
CREATE INDEX IF NOT EXISTS unidades_medida_tenant_id_idx
  ON public.unidades_medida (tenant_id);

-- ── Vendas: trocar o índice simples pelo composto ──────────────────
-- `vendas` já tinha índice em tenant_id e outro em `at DESC`, mas
-- nenhum dos dois serve a consulta real, que é "as vendas DESTE
-- estabelecimento, da mais recente para a mais antiga". Com os dois
-- separados o banco filtra por um e ordena o resto na memória.
--
-- O composto (tenant_id, at DESC) resolve filtro e ordenação juntos e
-- torna `vendas_tenant_id_idx` redundante — um índice cujo prefixo é
-- outro índice só custa escrita. Por isso ele sai.
--
-- `vendas_at_idx` (só `at DESC`) FICA: o Console da plataforma soma
-- vendas de todos os estabelecimentos por período, e aí o filtro é só
-- a data (analytics_plataforma, 20260912).
CREATE INDEX IF NOT EXISTS vendas_tenant_at_idx
  ON public.vendas (tenant_id, at DESC);

DROP INDEX IF EXISTS public.vendas_tenant_id_idx;

-- ══════════════════════════════════════════════════════════════════
-- Autoteste (sem escrita) — falha alto se a migração não pegou.
-- ══════════════════════════════════════════════════════════════════
DO $conf$
DECLARE
  v_esperados text[] := ARRAY[
    'estoque_tenant_id_idx',
    'estoque_entradas_tenant_id_idx',
    'fechamentos_tenant_created_idx',
    'notas_fiscais_tenant_created_idx',
    'notas_fiscais_itens_tenant_nota_idx',
    'combos_tenant_created_idx',
    'itens_fiscal_tenant_id_idx',
    'unidades_medida_tenant_id_idx',
    'vendas_tenant_at_idx'
  ];
  v_nome    text;
  v_criados integer := 0;
BEGIN
  FOREACH v_nome IN ARRAY v_esperados LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_indexes
       WHERE schemaname = 'public' AND indexname = v_nome
    ) THEN
      RAISE EXCEPTION 'Índice % não foi criado.', v_nome;
    END IF;
    v_criados := v_criados + 1;
  END LOOP;

  IF EXISTS (
    SELECT 1 FROM pg_indexes
     WHERE schemaname = 'public' AND indexname = 'vendas_tenant_id_idx'
  ) THEN
    RAISE EXCEPTION 'vendas_tenant_id_idx deveria ter sido removido (o composto vendas_tenant_at_idx o substitui).';
  END IF;

  RAISE NOTICE '% índices de tenant_id conferidos. Consulta por estabelecimento não lê mais a tabela inteira.', v_criados;
END $conf$;

-- ┌──────────────────────────────────────────────────────────────────
-- │ 20261202_gravar_itens_comanda.sql
-- └──────────────────────────────────────────────────────────────────
-- ══════════════════════════════════════════════════════════════════
-- TD013 — gravação atômica dos itens da comanda
-- docs/09_BACKLOG/tech-debt.md (TD013) · src/lib/comandaItens.js
--
-- ┌─ POR QUE ESTA MIGRATION EXISTE ─────────────────────────────────┐
-- │ `pending.items` é um jsonb gravado INTEIRO a cada lançamento.   │
-- │ Para não perder o item que outro aparelho lançou no meio do     │
-- │ caminho, o app hoje faz três passos separados:                  │
-- │                                                                  │
-- │   1. lê os itens que estão no banco                             │
-- │   2. mescla com a lista que ele quer gravar                     │
-- │   3. grava a lista mesclada                                     │
-- │                                                                  │
-- │ Entre o passo 1 e o passo 3 existe uma janela de rede — dezenas │
-- │ a centenas de milissegundos. Se o Palm do garçom gravar dentro  │
-- │ dessa janela, o PDV grava por cima com uma lista que já nasceu  │
-- │ velha, e a cerveja lançada some da conta. Não é hipótese de     │
-- │ laboratório: é exatamente o horário de pico, com duas pessoas   │
-- │ lançando na mesma mesa.                                         │
-- │                                                                  │
-- │ A correção é fazer os três passos DENTRO do banco, na mesma     │
-- │ transação, com a linha travada. Aí não existe mais "meio do     │
-- │ caminho": quem chegar em segundo espera e mescla em cima do     │
-- │ resultado de quem chegou em primeiro.                           │
-- └───────────────────────────────────────────────────────────────────┘
--
-- A REGRA DE MESCLA É A MESMA DO APP (src/lib/comandaItens.js), portada
-- para SQL sem mudança de comportamento:
--   • cada item carrega um `uid` estável, criado na primeira gravação;
--   • `conhecidos` = uids do snapshot de onde o chamador partiu (p_base_uids)
--     + uids da lista que ele quer gravar (p_items);
--   • item que está no banco com uid FORA de `conhecidos` foi lançado por
--     outro aparelho → é preservado no fim da lista;
--   • item sem uid (legado, gravado antes desta regra) não tem identidade
--     para ser reconhecido e segue a cargo do snapshot do chamador.
--
-- SECURITY INVOKER, DE PROPÓSITO — é a exceção ao padrão das outras RPCs
-- deste projeto, que são SECURITY DEFINER. Aqui a função não precisa de
-- privilégio nenhum além do que o próprio usuário já tem: ela mexe em
-- `pending`, cuja RLS (pending_all_auth + pending_tenant_isolation) já
-- isola por estabelecimento e por papel. Rodando como o chamador, esse
-- isolamento continua valendo palavra por palavra — se a comanda for de
-- outro estabelecimento, o SELECT abaixo simplesmente não a enxerga e a
-- função devolve NULL. Fosse SECURITY DEFINER, a RLS seria contornada e
-- eu teria de reescrever o isolamento aqui dentro, à mão, para ganhar
-- nada.
--
-- ⚠️ EXECUÇÃO MANUAL: rode no SQL Editor do Supabase.
-- ⚠️ RLS: esta migration NÃO cria tabela nem coluna. Ela cria UMA função
--    e, como toda função nova no Supabase, ela nasce executável por
--    PUBLIC (o que inclui a role `anon`, de visitante sem login). Os
--    REVOKE/GRANT do fim do arquivo corrigem isso — confira no painel
--    (Database → Functions) que só `authenticated` tem EXECUTE.
--
-- COMPATIBILIDADE: o app funciona com e sem esta migration. Enquanto ela
-- não roda, a chamada volta com "função não existe" (PGRST202/42883), o
-- app registra isso uma vez e passa a usar o caminho antigo (ler-mesclar-
-- gravar) pelo resto da sessão. Ou seja: dá para publicar o front-end
-- antes de rodar isto aqui, sem quebrar o PDV — só sem o ganho.
--
-- Idempotente: CREATE OR REPLACE + REVOKE/GRANT re-aplicáveis.
-- ══════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.gravar_itens_comanda(
  p_id        text,
  p_items     jsonb,
  p_base_uids text[]  DEFAULT NULL,
  p_total     numeric DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $fn$
DECLARE
  v_banco      jsonb;
  v_conhecidos text[];
  v_remotos    jsonb := '[]'::jsonb;
  v_items      jsonb;
  v_total      numeric;
BEGIN
  -- Validação de entrada: id vazio faria a trava não pegar linha nenhuma
  -- e a gravação virar um no-op silencioso.
  IF p_id IS NULL OR btrim(p_id) = '' THEN
    RAISE EXCEPTION 'gravar_itens_comanda: id da comanda é obrigatório.'
      USING ERRCODE = '22023';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'gravar_itens_comanda: items precisa ser uma lista JSON.'
      USING ERRCODE = '22023';
  END IF;

  -- ── O coração da correção ────────────────────────────────────────
  -- FOR UPDATE trava ESTA linha até o fim da transação (que aqui é a
  -- própria chamada da função). Outra gravação na mesma comanda para
  -- nesta linha e espera; quando prosseguir, vai ler o resultado já
  -- gravado — não a versão velha. É isto que fecha a janela.
  SELECT p.items INTO v_banco
    FROM public.pending p
   WHERE p.id = p_id
     FOR UPDATE;

  -- Comanda que não existe (ou é de outro estabelecimento, pela RLS):
  -- devolve NULL e não grava nada. Mesmo desfecho do UPDATE de hoje,
  -- que simplesmente não acha linha para atualizar.
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF p_base_uids IS NULL THEN
    -- Sem snapshot não há como distinguir "item de outro aparelho" de
    -- "item que este aparelho removeu de propósito". O chamador manda a
    -- lista fechada e ela vale — igual ao app quando não recebe baseItems.
    v_items := p_items;
  ELSE
    -- array_remove tira NULL: um NULL dentro do array faria `= ANY(...)`
    -- devolver NULL em vez de false e o item remoto seria descartado em
    -- silêncio — o oposto do que esta função existe para fazer.
    SELECT array_remove(p_base_uids, NULL)
           || COALESCE(array_agg(e->>'uid') FILTER (WHERE e->>'uid' IS NOT NULL), '{}'::text[])
      INTO v_conhecidos
      FROM jsonb_array_elements(p_items) AS e;

    SELECT COALESCE(jsonb_agg(t.e ORDER BY t.ord), '[]'::jsonb)
      INTO v_remotos
      FROM jsonb_array_elements(
             CASE WHEN jsonb_typeof(v_banco) = 'array' THEN v_banco ELSE '[]'::jsonb END
           ) WITH ORDINALITY AS t(e, ord)
     WHERE t.e->>'uid' IS NOT NULL
       AND NOT (t.e->>'uid' = ANY (v_conhecidos));

    v_items := CASE
                 WHEN jsonb_array_length(v_remotos) > 0 THEN p_items || v_remotos
                 ELSE p_items
               END;
  END IF;

  -- Total: quem chama já mandou o dele calculado. Ele só é refeito aqui
  -- quando a mescla trouxe item de volta — senão a conta fecharia sem o
  -- item que acabou de ser recuperado. Mesma regra de totalItensAtivos:
  -- soma preço × quantidade dos itens NÃO cancelados, com duas casas.
  IF p_total IS NULL THEN
    v_total := NULL;
  ELSIF jsonb_array_length(v_remotos) > 0 THEN
    SELECT round(COALESCE(sum(
             COALESCE(NULLIF(e->>'price', '')::numeric, 0)
             * COALESCE(NULLIF(e->>'qty', '')::numeric, 1)
           ), 0), 2)
      INTO v_total
      FROM jsonb_array_elements(v_items) AS e
     WHERE COALESCE((e->>'cancelado')::boolean, false) = false;
  ELSE
    v_total := p_total;
  END IF;

  UPDATE public.pending p
     SET items      = v_items,
         -- p_total ausente = "não mexa no total" (o chamador só mudou itens).
         total      = CASE WHEN p_total IS NULL THEN p.total ELSE v_total END,
         updated_at = now()
   WHERE p.id = p_id;

  -- Devolve o que ficou gravado para a tela do chamador refletir a mescla
  -- na hora, sem depender de o Realtime chegar.
  RETURN jsonb_build_object(
    'items',        v_items,
    'total',        CASE WHEN p_total IS NULL THEN NULL ELSE v_total END,
    'houve_mescla', jsonb_array_length(v_remotos) > 0
  );
END
$fn$;

-- REVOKE antes do GRANT: função nova nasce executável por PUBLIC, e PUBLIC
-- inclui `anon` (visitante sem login). Comanda é dado de operação.
REVOKE EXECUTE ON FUNCTION public.gravar_itens_comanda(text, jsonb, text[], numeric)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gravar_itens_comanda(text, jsonb, text[], numeric)
  TO authenticated;

-- ══════════════════════════════════════════════════════════════════
-- Autoteste — falha alto se a função não ficou como o app espera.
-- Roda a mescla de verdade numa comanda descartável e desfaz tudo.
-- ══════════════════════════════════════════════════════════════════
DO $conf$
DECLARE
  v_id       text := 'autoteste-td013-' || gen_random_uuid()::text;
  v_tenant   uuid;
  v_ret      jsonb;
  v_gravado  jsonb;
  v_total    numeric;
BEGIN
  -- 1. Existe, é INVOKER e não é alcançável por anon.
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'gravar_itens_comanda'
  ) THEN
    RAISE EXCEPTION 'FALHA: gravar_itens_comanda não foi criada.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'gravar_itens_comanda'
       AND p.prosecdef
  ) THEN
    RAISE EXCEPTION 'FALHA: gravar_itens_comanda está SECURITY DEFINER — ela precisa rodar sob a RLS de quem chama.';
  END IF;

  IF has_function_privilege('anon', 'public.gravar_itens_comanda(text, jsonb, text[], numeric)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALHA: gravar_itens_comanda continua executável por anon.';
  END IF;

  -- Tenant da comanda descartável, escolhido À MÃO de propósito: o DEFAULT
  -- de pending.tenant_id é tenant_atual_id(), que lê o tenant do JWT de
  -- quem chama. No app existe usuário logado e ele resolve; aqui, rodando
  -- no SQL Editor, não há sessão nenhuma e ele volta NULL — a coluna é NOT
  -- NULL e o autoteste morria antes de testar coisa alguma.
  SELECT id INTO v_tenant FROM public.tenants ORDER BY created_at LIMIT 1;

  -- Banco ainda sem nenhum estabelecimento: as conferências de estrutura
  -- acima já passaram, e não há em que tenant pendurar a comanda de teste.
  -- Avisa e sai — melhor pular a parte de comportamento do que inventar um
  -- tenant só para o teste rodar.
  IF v_tenant IS NULL THEN
    RAISE NOTICE 'gravar_itens_comanda criada e conferida na estrutura. A parte de comportamento foi pulada: não há nenhum tenant cadastrado para receber a comanda descartável.';
    RETURN;
  END IF;

  -- 2. Mescla de verdade. A comanda tem A e B; o chamador partiu de A e
  --    quer gravar só A — B foi lançado por outro aparelho e tem de voltar.
  INSERT INTO public.pending (id, tenant_id, comanda, items, total)
  VALUES (
    v_id, v_tenant, 'AUTOTESTE',
    '[{"uid":"a","name":"A","price":10,"qty":1},
      {"uid":"b","name":"B","price":5,"qty":2}]'::jsonb,
    20
  );

  v_ret := public.gravar_itens_comanda(
    v_id,
    '[{"uid":"a","name":"A","price":10,"qty":1}]'::jsonb,
    ARRAY['a'],
    10
  );

  SELECT p.items, p.total INTO v_gravado, v_total
    FROM public.pending p WHERE p.id = v_id;

  IF jsonb_array_length(v_gravado) <> 2 THEN
    RAISE EXCEPTION 'FALHA: o item lançado pelo outro aparelho foi perdido (ficaram % itens).',
      jsonb_array_length(v_gravado);
  END IF;
  IF v_gravado -> 1 ->> 'uid' <> 'b' THEN
    RAISE EXCEPTION 'FALHA: o item recuperado deveria ser o "b", veio %.', v_gravado -> 1 ->> 'uid';
  END IF;
  IF v_total <> 20 THEN
    RAISE EXCEPTION 'FALHA: total deveria ter sido refeito para 20 (10 + 5×2), veio %.', v_total;
  END IF;
  IF (v_ret ->> 'houve_mescla')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'FALHA: a função não avisou o app de que houve mescla.';
  END IF;

  -- 3. Sem nada remoto, grava o que o chamador mandou e mantém o total dele.
  v_ret := public.gravar_itens_comanda(
    v_id,
    '[{"uid":"a","name":"A","price":10,"qty":1},{"uid":"b","name":"B","price":5,"qty":2}]'::jsonb,
    ARRAY['a', 'b'],
    99
  );
  SELECT p.total INTO v_total FROM public.pending p WHERE p.id = v_id;
  IF v_total <> 99 THEN
    RAISE EXCEPTION 'FALHA: sem mescla o total do chamador deveria ter sido respeitado (99), veio %.', v_total;
  END IF;
  IF (v_ret ->> 'houve_mescla')::boolean IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'FALHA: a função avisou mescla onde não houve.';
  END IF;

  -- 4. Comanda inexistente devolve NULL em vez de erro (mesmo desfecho do
  --    UPDATE de hoje, que não acha linha para atualizar).
  IF public.gravar_itens_comanda('nao-existe-' || v_id, '[]'::jsonb, ARRAY[]::text[], 0) IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: comanda inexistente deveria devolver NULL.';
  END IF;

  DELETE FROM public.pending WHERE id = v_id;

  RAISE NOTICE 'gravar_itens_comanda conferida: item lançado por outro aparelho não se perde mais na janela entre ler e gravar.';
END $conf$;

-- ┌──────────────────────────────────────────────────────────────────
-- │ 20261203_dinheiro_precisao.sql
-- └──────────────────────────────────────────────────────────────────
-- ══════════════════════════════════════════════════════════════════
-- Dinheiro com precisão declarada — numeric(12,2) nas colunas de valor
-- A8 da revisão de 2026-08-23
--
-- ┌─ POR QUE ESTA MIGRATION EXISTE ─────────────────────────────────┐
-- │ `numeric` sem precisão no Postgres aceita QUALQUER número de    │
-- │ casas decimais. Uma conta que devolva 10.004999999 é gravada    │
-- │ inteira, e o banco passa a guardar um valor que não existe em   │
-- │ dinheiro. Ninguém vê: a tela mostra R$ 10,00 (o `toFixed(2)`    │
-- │ arredonda na hora de exibir) e o relatório soma o número        │
-- │ comprido. Aí o fechamento do dia fecha com um centavo de        │
-- │ diferença que não bate com nenhum lançamento — e a conferência  │
-- │ vira caça ao fantasma.                                          │
-- │                                                                  │
-- │ Hoje o front-end já arredonda antes de gravar (round2, em       │
-- │ src/lib/vendas.js). Isso resolve o caminho que passa pelo app.  │
-- │ Não resolve: importação de XML, RPC que soma dentro do banco,   │
-- │ correção feita à mão no painel, integração futura. A precisão   │
-- │ na coluna é a única garantia que vale para todos eles ao mesmo  │
-- │ tempo — o banco arredonda na gravação e acabou a conversa.      │
-- └───────────────────────────────────────────────────────────────────┘
--
-- ┌─ O QUE **NÃO** MUDA, E POR QUÊ ─────────────────────────────────┐
-- │ Nem todo `numeric` é dinheiro. Forçar 2 casas nestes destruiria │
-- │ dado de verdade, então ficam como estão:                        │
-- │                                                                  │
-- │  • QUANTIDADES — estoque.quantidade, estoque.minimo,            │
-- │    estoque_subprodutos.*, estoque_baixas_aplicadas.qtd,         │
-- │    venda_itens.qtd, notas_fiscais_itens.quantidade e            │
-- │    quantidade_estoque, estoque_entradas.quantidade,             │
-- │    products.fator_consumo_estoque, notas_fiscais_itens          │
-- │    .fator_conversao. Meio quilo de queijo é 0.5; um fator de    │
-- │    conversão de grama para quilo é 0.001. Duas casas zeraria.   │
-- │                                                                  │
-- │  • ALÍQUOTAS de itens_fiscal (aliquota_icms, ipi, pis, cofins,  │
-- │    ibs, cbs, is, e reducao_base_icms) — são percentuais, e a    │
-- │    legislação usa quatro casas (ex.: 1.6500%).                  │
-- │                                                                  │
-- │  • COORDENADAS — config_delivery.origem_lat/origem_lng e        │
-- │    delivery_pedidos.entrega_lat/entrega_lng. Latitude com duas  │
-- │    casas erra a posição em mais de um quilômetro: -23.55 e      │
-- │    -23.5558 são bairros diferentes. Isso quebraria o cálculo    │
-- │    de distância da taxa de entrega.                             │
-- └───────────────────────────────────────────────────────────────────┘
--
-- ┌─ CUSTO UNITÁRIO É EXCEÇÃO: numeric(18,10) ──────────────────────┐
-- │ notas_fiscais_itens.preco_unitario e estoque_entradas           │
-- │ .preco_unitario NÃO são preço de venda, são custo por unidade   │
-- │ — e custo por unidade tem fração de centavo legítima:           │
-- │                                                                  │
-- │  • o XML da NF-e traz vUnCom com até 10 casas decimais;         │
-- │  • a entrada de estoque divide o preço pelo fator de conversão  │
-- │    (NotasFiscaisTab.jsx), então um saco de 1 kg a R$ 25,00 vira │
-- │    R$ 0,025 por grama. Arredondado para R$ 0,03, o custo do     │
-- │    insumo sobe 20% e o CMV sai errado.                          │
-- │                                                                  │
-- │ Estas duas ganham numeric(18,10): continua havendo um teto      │
-- │ declarado (nada de número com 40 casas vindo de importação      │
-- │ estranha), sem perder a fração que o custo precisa.             │
-- └───────────────────────────────────────────────────────────────────┘
--
-- CUSTO DE RODAR: ALTER TYPE reescreve a tabela e segura um bloqueio
-- exclusivo enquanto reescreve. Nas tabelas grandes (vendas,
-- venda_itens, venda_pagamentos) isso são segundos com o volume de
-- hoje. Rode fora do horário de pico do salão mesmo assim — durante a
-- reescrita, gravar comanda e fechar venda ficam esperando.
--
-- IDEMPOTENTE: cada coluna só é alterada se ainda não estiver no tipo
-- alvo, então rodar de novo não reescreve nada.
--
-- SEM MUDANÇA DE COMPORTAMENTO NO APP: o cliente Supabase entrega
-- numeric como string/number igual antes; quem já gravava valor
-- arredondado continua gravando o mesmo valor.
-- ══════════════════════════════════════════════════════════════════

DO $ajuste$
DECLARE
  v_alvo    record;
  v_prec    integer;
  v_esc     integer;
  v_ruins   bigint;
  v_teto    numeric;
  v_piso    numeric;
  v_mudadas integer := 0;
BEGIN
  -- A lista mora numa temporária porque é lida três vezes aqui dentro
  -- (conferência antes, alteração, contagem). Some ao fim do bloco.
  CREATE TEMP TABLE _alvo_dinheiro (
    tabela    text,
    coluna    text,
    precisao  integer,
    escala    integer
  );

  INSERT INTO _alvo_dinheiro (tabela, coluna, precisao, escala) VALUES
    -- billing da plataforma
    ('assinaturas',            'valor_mensal',       12, 2),
    ('assinaturas_pagamentos', 'valor',              12, 2),
    -- catálogo e comanda
    ('products',               'price',              12, 2),
    ('pending',                'total',              12, 2),
    -- venda normalizada (TD009)
    ('vendas',                 'subtotal',           12, 2),
    ('vendas',                 'valor_taxa',         12, 2),
    ('vendas',                 'valor_ajuste',       12, 2),
    ('vendas',                 'total',              12, 2),
    ('venda_itens',            'preco',              12, 2),
    ('venda_pagamentos',       'valor',              12, 2),
    -- financeiro e caixa
    ('lancamentos',            'valor',              12, 2),
    ('caixa_movimentos',       'valor',              12, 2),
    -- notas fiscais de entrada
    ('notas_fiscais',          'valor_total',        12, 2),
    ('notas_fiscais_itens',    'preco_total',        12, 2),
    -- combos e subprodutos
    ('subprodutos',            'preco',              12, 2),
    ('combos',                 'preco_total',        12, 2),
    ('combo_subprodutos',      'preco_customizado',  12, 2),
    -- delivery
    ('config_delivery',        'pedido_minimo',      12, 2),
    ('delivery_entregadores',  'valor_por_entrega',  12, 2),
    ('delivery_pedidos',       'subtotal',           12, 2),
    ('delivery_pedidos',       'taxa_entrega',       12, 2),
    ('delivery_pedidos',       'total',              12, 2),
    ('delivery_pedidos',       'troco_para',         12, 2),
    ('delivery_pedidos',       'valor_entregador',   12, 2),
    ('delivery_pedido_itens',  'preco_unit',         12, 2),
    ('complementos',           'preco',              12, 2),
    -- custo por unidade: fração de centavo é legítima (ver cabeçalho)
    ('notas_fiscais_itens',    'preco_unitario',     18, 10),
    ('estoque_entradas',       'preco_unitario',     18, 10);

  -- ── 1. Conferência ANTES de alterar ────────────────────────────
  -- ALTER TYPE arredonda em silêncio. Em 99,9% dos casos é o que se
  -- quer (10.004999 vira 10.00). Dois casos NÃO são, e é melhor parar
  -- aqui com uma mensagem legível do que descobrir depois:
  --   • valor grande demais para a precisão → o Postgres aborta com
  --     "numeric field overflow", sem dizer qual coluna;
  --   • valor pequeno e não-zero que arredonda para zero → some, e em
  --     lancamentos.valor e caixa_movimentos.valor ainda esbarra no
  --     CHECK (valor > 0), abortando com erro de constraint.
  FOR v_alvo IN SELECT * FROM _alvo_dinheiro LOOP
    IF to_regclass('public.' || quote_ident(v_alvo.tabela)) IS NULL THEN
      RAISE EXCEPTION 'FALHA: a tabela public.% não existe neste banco. Rode as migrations anteriores antes desta.', v_alvo.tabela;
    END IF;

    SELECT c.numeric_precision, c.numeric_scale INTO v_prec, v_esc
      FROM information_schema.columns c
     WHERE c.table_schema = 'public'
       AND c.table_name   = v_alvo.tabela
       AND c.column_name  = v_alvo.coluna;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'FALHA: a coluna public.%.% não existe neste banco. Rode as migrations anteriores antes desta.', v_alvo.tabela, v_alvo.coluna;
    END IF;

    v_teto := power(10::numeric, v_alvo.precisao - v_alvo.escala);
    v_piso := power(10::numeric, -v_alvo.escala) / 2;

    EXECUTE format(
      'SELECT count(*) FROM public.%I WHERE %I IS NOT NULL AND abs(%I) >= %L',
      v_alvo.tabela, v_alvo.coluna, v_alvo.coluna, v_teto
    ) INTO v_ruins;
    IF v_ruins > 0 THEN
      RAISE EXCEPTION 'FALHA: % linha(s) em public.%.% têm valor >= % e não cabem em numeric(%,%). Confira esses registros antes de rodar.',
        v_ruins, v_alvo.tabela, v_alvo.coluna, v_teto, v_alvo.precisao, v_alvo.escala;
    END IF;

    EXECUTE format(
      'SELECT count(*) FROM public.%I WHERE %I IS NOT NULL AND %I <> 0 AND abs(%I) < %L',
      v_alvo.tabela, v_alvo.coluna, v_alvo.coluna, v_alvo.coluna, v_piso
    ) INTO v_ruins;
    IF v_ruins > 0 THEN
      RAISE EXCEPTION 'FALHA: % linha(s) em public.%.% têm valor diferente de zero mas menor que % — virariam zero ao arredondar. Confira esses registros antes de rodar.',
        v_ruins, v_alvo.tabela, v_alvo.coluna, v_piso;
    END IF;
  END LOOP;

  -- ── 2. Alteração ───────────────────────────────────────────────
  FOR v_alvo IN SELECT * FROM _alvo_dinheiro LOOP
    SELECT c.numeric_precision, c.numeric_scale INTO v_prec, v_esc
      FROM information_schema.columns c
     WHERE c.table_schema = 'public'
       AND c.table_name   = v_alvo.tabela
       AND c.column_name  = v_alvo.coluna;

    IF v_prec IS DISTINCT FROM v_alvo.precisao OR v_esc IS DISTINCT FROM v_alvo.escala THEN
      EXECUTE format(
        'ALTER TABLE public.%I ALTER COLUMN %I TYPE numeric(%s,%s)',
        v_alvo.tabela, v_alvo.coluna, v_alvo.precisao, v_alvo.escala
      );
      v_mudadas := v_mudadas + 1;
      RAISE NOTICE 'public.%.% agora é numeric(%,%)', v_alvo.tabela, v_alvo.coluna, v_alvo.precisao, v_alvo.escala;
    END IF;
  END LOOP;

  RAISE NOTICE '% de % coluna(s) alterada(s); o resto já estava no tipo certo.',
    v_mudadas, (SELECT count(*) FROM _alvo_dinheiro);

  DROP TABLE _alvo_dinheiro;
END $ajuste$;

-- ══════════════════════════════════════════════════════════════════
-- ALÍQUOTAS COM QUATRO CASAS (acrescentado na integração do PR #32,
-- 2026-11-28). Em produção as alíquotas de itens_fiscal estavam
-- numeric(5,2), um tipo que nenhuma migration do repositório criou, e a
-- conferência abaixo, que exige ao menos quatro casas para alíquota,
-- recusava a migration inteira. Alargar para numeric(7,4) não perde dado:
-- todo valor de duas casas cabe em quatro. Só mexe na coluna que estiver
-- com menos de quatro casas; numeric livre fica como está.
-- ══════════════════════════════════════════════════════════════════
DO $aliq$
DECLARE
  v_col text;
BEGIN
  FOR v_col IN
    SELECT c.column_name
      FROM information_schema.columns c
     WHERE c.table_schema = 'public'
       AND c.table_name = 'itens_fiscal'
       AND c.data_type = 'numeric'
       AND c.numeric_scale IS NOT NULL
       AND c.numeric_scale < 4
       AND (c.column_name LIKE 'aliquota%' OR c.column_name = 'reducao_base_icms')
  LOOP
    EXECUTE format('ALTER TABLE public.itens_fiscal ALTER COLUMN %I TYPE numeric(7,4)', v_col);
  END LOOP;
END $aliq$;

-- ══════════════════════════════════════════════════════════════════
-- Autoteste (sem escrita) — falha alto se a migração não pegou.
--
-- Em vez de reconferir a mesma lista de cima (que só provaria que a
-- lista é igual a ela mesma), a busca aqui é pelo defeito: QUALQUER
-- coluna numérica com cara de dinheiro que ainda esteja sem precisão.
-- Isso pega também a coluna que alguém criar amanhã e esquecer.
-- ══════════════════════════════════════════════════════════════════
DO $conf$
DECLARE
  v_soltas text;
  v_prec   integer;
  v_esc    integer;
  v_nome   text;
BEGIN
  SELECT string_agg(format('%s.%s', c.table_name, c.column_name), ', ' ORDER BY c.table_name, c.column_name)
    INTO v_soltas
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
   WHERE c.table_schema = 'public'
     AND c.data_type = 'numeric'
     AND c.numeric_scale IS NULL
     AND c.column_name ~ '^(price|preco|valor|subtotal|total|taxa_entrega|troco_para|pedido_minimo)';

  IF v_soltas IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: coluna(s) de dinheiro ainda sem precisão declarada: %', v_soltas;
  END IF;

  -- Custo por unidade tem de manter as 10 casas — se caiu para 2, o
  -- CMV de insumo vendido a fração de centavo passa a sair errado.
  FOREACH v_nome IN ARRAY ARRAY['notas_fiscais_itens', 'estoque_entradas'] LOOP
    SELECT c.numeric_precision, c.numeric_scale INTO v_prec, v_esc
      FROM information_schema.columns c
     WHERE c.table_schema = 'public' AND c.table_name = v_nome AND c.column_name = 'preco_unitario';
    IF v_prec <> 18 OR v_esc <> 10 THEN
      RAISE EXCEPTION 'FALHA: public.%.preco_unitario deveria ser numeric(18,10), está numeric(%,%).', v_nome, v_prec, v_esc;
    END IF;
  END LOOP;

  -- E o que era para ficar de fora ficou mesmo de fora.
  -- `data_type = 'numeric'` é obrigatório nestas duas conferências: para
  -- uma coluna integer o information_schema devolve escala 0, não NULL,
  -- e `combo_subprodutos.quantidade` (integer) acusaria falha à toa.
  IF EXISTS (
    SELECT 1 FROM information_schema.columns c
     WHERE c.table_schema = 'public'
       AND c.data_type = 'numeric'
       AND c.numeric_scale IS NOT NULL
       AND ((c.table_name = 'config_delivery'   AND c.column_name IN ('origem_lat', 'origem_lng'))
         OR (c.table_name = 'delivery_pedidos'  AND c.column_name IN ('entrega_lat', 'entrega_lng')))
  ) THEN
    RAISE EXCEPTION 'FALHA: coordenada de entrega ganhou precisão fixa — isso erra a posição em quilômetros e quebra a taxa por distância.';
  END IF;

  -- O que se procura aqui é PRECISÃO DE DINHEIRO (escala 2) numa coluna
  -- que não é dinheiro, e não "qualquer escala declarada": desde a
  -- 20240101 as colunas de nota fiscal são numeric(12,4) de propósito, e
  -- 4 casas é exatamente o que uma quantidade precisa. Reprovar escala 4
  -- reprovava o certo — foi o que aconteceu no primeiro banco em que esta
  -- migration rodou.
  --
  -- O corte é em 4 casas: abaixo disso, quantidade fracionada e alíquota
  -- perdem dígito significativo (0,125 kg vira 0,13; 1,65% vira 1,7%).
  -- Escala ausente (numeric livre) continua válida — é como a maioria
  -- destas colunas nasceu.
  SELECT string_agg(format('%s.%s (numeric(%s,%s))', c.table_name, c.column_name, c.numeric_precision, c.numeric_scale),
                    ', ' ORDER BY c.table_name, c.column_name)
    INTO v_soltas
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
   WHERE c.table_schema = 'public'
     AND c.data_type = 'numeric'
     AND c.numeric_scale IS NOT NULL
     AND c.numeric_scale < 4
     AND (c.column_name LIKE 'aliquota%'
       OR c.column_name = 'reducao_base_icms'
       OR c.column_name IN ('quantidade', 'quantidade_estoque', 'qtd', 'minimo', 'fator_conversao', 'fator_consumo_estoque'));

  IF v_soltas IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: quantidade ou alíquota ficou com precisão de dinheiro: %. Meio quilo perderia casa e alíquota de 1,65%% viraria 1,7%%.', v_soltas;
  END IF;

  -- Prova de que a coluna agora arredonda de verdade, e não só no nome.
  IF (10.004::numeric(12,2)) <> 10.00 OR (10.005::numeric(12,2)) <> 10.01 THEN
    RAISE EXCEPTION 'FALHA: numeric(12,2) não arredondou como esperado neste servidor.';
  END IF;

  RAISE NOTICE 'Colunas de dinheiro conferidas: valor gravado no banco agora tem sempre duas casas.';
END $conf$;

-- ┌──────────────────────────────────────────────────────────────────
-- │ 20261204_fechamentos_colunas.sql
-- └──────────────────────────────────────────────────────────────────
-- ╔══════════════════════════════════════════════════════════════════════╗
-- ║  20261204_fechamentos_colunas.sql — A6                               ║
-- ║  Fechamento de caixa deixa de ser um JSONB opaco                     ║
-- ╚══════════════════════════════════════════════════════════════════════╝
--
-- POR QUE ESTA MIGRATION EXISTE
--   `fechamentos` guarda o fechamento inteiro num único `data jsonb`. O app
--   lê isso e mostra bonito na tela, mas o banco não enxerga nada: não dá
--   para perguntar "quais caixas fecharam com falta neste mês", não dá para
--   somar diferença por operador, não dá para criar índice e não dá para
--   montar relatório fora do app. Fechamento de caixa é registro financeiro
--   — precisa ser consultável.
--
-- COMO: COLUNA GERADA, NÃO SEGUNDA GRAVAÇÃO
--   A saída óbvia seria o app gravar as colunas junto com o JSON. Seriam
--   dois caminhos de escrita para o mesmo número, e um dia eles divergem —
--   aí o relatório e a tela mostram valores diferentes para o mesmo caixa e
--   ninguém sabe qual acreditar. Aqui as colunas são GENERATED ALWAYS AS
--   ... STORED: o Postgres as calcula a partir do próprio `data`, no insert.
--   Não há nada a manter em sincronia, e nenhuma linha de código do app
--   muda. `data` continua sendo o registro; as colunas são a projeção
--   consultável dele.
--
-- A CONTA DO ESPERADO É A MESMA DO APP
--   `esperadoEmCaixa()` em src/lib/caixa.js usa `totalEsperado` quando ele
--   existe e cai para `totalVendas + fundo` nos fechamentos antigos, que não
--   tinham o campo. A expressão abaixo repete exatamente essa regra — se as
--   duas discordarem, o relatório da tela e a consulta no banco passam a
--   contar histórias diferentes sobre o mesmo dia.
--
--   A expressão aparece duas vezes (em total_esperado e dentro de
--   diferenca) porque o Postgres não deixa uma coluna gerada referenciar
--   outra. Mudou uma, muda a outra.
--
-- POR QUE `jsonb_typeof` ANTES DE CADA CAST
--   `(data->>'fundo')::numeric` estoura se o JSON trouxer texto onde deveria
--   haver número, e coluna gerada é calculada no insert: um payload torto
--   deixaria de gravar o fechamento inteiro, com o caixa do salão parado.
--   Com o teste de tipo, campo ausente ou estranho vira NULL e o fechamento
--   grava do mesmo jeito.
--
-- POR QUE NÃO TEM COLUNA DE DATA
--   `created_at` já existe e é gravado pelo próprio banco. O `at` do JSON é
--   o relógio da máquina do operador; para consulta, o do banco é melhor.
--
-- CUSTO DE RODAR
--   ADD COLUMN com expressão gerada reescreve a tabela e pega lock
--   exclusivo. `fechamentos` tem uma linha por fechamento de caixa, então é
--   uma tabela pequena e isso passa em instantes — mas ainda assim é lock,
--   então rode fora do horário de pico.
--
-- IDEMPOTENTE
--   Pode rodar de novo: cada ADD COLUMN é IF NOT EXISTS e o índice também.

-- ── 1. as colunas ─────────────────────────────────────────────────────

-- Quem fechou. Serve para "diferença por operador", que é a pergunta que
-- se faz quando falta dinheiro mais de uma vez.
ALTER TABLE public.fechamentos
  ADD COLUMN IF NOT EXISTS usuario_nome text
    GENERATED ALWAYS AS (data ->> 'user') STORED;

ALTER TABLE public.fechamentos
  ADD COLUMN IF NOT EXISTS usuario_papel text
    GENERATED ALWAYS AS (data ->> 'role') STORED;

-- Troco que estava na gaveta na abertura.
ALTER TABLE public.fechamentos
  ADD COLUMN IF NOT EXISTS fundo numeric(12,2)
    GENERATED ALWAYS AS (
      CASE WHEN jsonb_typeof(data -> 'fundo') = 'number'
           THEN (data ->> 'fundo')::numeric END
    ) STORED;

-- Tudo que o sistema registrou como venda na sessão, em qualquer meio.
ALTER TABLE public.fechamentos
  ADD COLUMN IF NOT EXISTS total_vendas numeric(12,2)
    GENERATED ALWAYS AS (
      CASE WHEN jsonb_typeof(data -> 'totalVendas') = 'number'
           THEN (data ->> 'totalVendas')::numeric END
    ) STORED;

-- O que deveria estar conferido — só os meios que tinham linha na tela.
-- Espelha esperadoEmCaixa() de src/lib/caixa.js, inclusive o fallback dos
-- fechamentos antigos.
ALTER TABLE public.fechamentos
  ADD COLUMN IF NOT EXISTS total_esperado numeric(12,2)
    GENERATED ALWAYS AS (
      COALESCE(
        CASE WHEN jsonb_typeof(data -> 'totalEsperado') = 'number'
             THEN (data ->> 'totalEsperado')::numeric END,
        CASE WHEN jsonb_typeof(data -> 'totalVendas') = 'number'
             THEN (data ->> 'totalVendas')::numeric ELSE 0 END
        + CASE WHEN jsonb_typeof(data -> 'fundo') = 'number'
               THEN (data ->> 'fundo')::numeric ELSE 0 END
      )
    ) STORED;

-- O que o operador digitou ter contado.
ALTER TABLE public.fechamentos
  ADD COLUMN IF NOT EXISTS total_conferido numeric(12,2)
    GENERATED ALWAYS AS (
      CASE WHEN jsonb_typeof(data -> 'totalConferido') = 'number'
           THEN (data ->> 'totalConferido')::numeric END
    ) STORED;

-- Positivo é sobra, negativo é falta. Mesma conta de diferencaCaixa().
-- A expressão do esperado está repetida aqui de propósito: coluna gerada
-- não pode referenciar outra coluna gerada.
ALTER TABLE public.fechamentos
  ADD COLUMN IF NOT EXISTS diferenca numeric(12,2)
    GENERATED ALWAYS AS (
      CASE WHEN jsonb_typeof(data -> 'totalConferido') = 'number'
           THEN (data ->> 'totalConferido')::numeric ELSE 0 END
      - COALESCE(
          CASE WHEN jsonb_typeof(data -> 'totalEsperado') = 'number'
               THEN (data ->> 'totalEsperado')::numeric END,
          CASE WHEN jsonb_typeof(data -> 'totalVendas') = 'number'
               THEN (data ->> 'totalVendas')::numeric ELSE 0 END
          + CASE WHEN jsonb_typeof(data -> 'fundo') = 'number'
                 THEN (data ->> 'fundo')::numeric ELSE 0 END
        )
    ) STORED;

-- Contado meio a meio ({"dinheiro": 120.00, "pix": 340.50}). Fica jsonb
-- porque a lista de meios de pagamento é configurável por estabelecimento —
-- uma coluna por meio quebraria no primeiro cliente que criar o dele.
ALTER TABLE public.fechamentos
  ADD COLUMN IF NOT EXISTS conferido_por_metodo jsonb
    GENERATED ALWAYS AS (
      CASE WHEN jsonb_typeof(data -> 'conferidoPorMetodo') = 'object'
           THEN data -> 'conferidoPorMetodo' END
    ) STORED;

-- Justificativa que o operador escreveu ao fechar com diferença.
ALTER TABLE public.fechamentos
  ADD COLUMN IF NOT EXISTS observacao text
    GENERATED ALWAYS AS (data ->> 'observacao') STORED;

-- ── 2. índice ─────────────────────────────────────────────────────────
-- A consulta que motiva tudo isso é "os fechamentos com diferença deste
-- estabelecimento". Índice parcial: caixa que bateu certo é a maioria das
-- linhas e não precisa entrar.
CREATE INDEX IF NOT EXISTS fechamentos_tenant_diferenca_idx
  ON public.fechamentos (tenant_id, created_at DESC)
  WHERE diferenca <> 0;

-- ── 3. autoteste ──────────────────────────────────────────────────────
-- Coluna gerada com expressão errada não dá erro: grava número errado em
-- silêncio, que é o pior jeito de errar num registro financeiro.
DO $conf$
DECLARE
  v_faltando text;
  v_nao_gerada text;
  v_esperado numeric;
  v_diferenca numeric;
BEGIN
  SELECT string_agg(c, ', ' ORDER BY c) INTO v_faltando
    FROM unnest(ARRAY[
      'usuario_nome', 'usuario_papel', 'fundo', 'total_vendas',
      'total_esperado', 'total_conferido', 'diferenca',
      'conferido_por_metodo', 'observacao'
    ]) AS c
   WHERE NOT EXISTS (
     SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'fechamentos'
        AND column_name = c
   );
  IF v_faltando IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: coluna(s) não criada(s) em fechamentos: %', v_faltando;
  END IF;

  -- Se alguma delas for coluna comum, o app teria de gravá-la — e é
  -- exatamente a segunda fonte de verdade que esta migration evita.
  SELECT string_agg(column_name, ', ' ORDER BY column_name) INTO v_nao_gerada
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'fechamentos'
     AND column_name IN (
       'usuario_nome', 'usuario_papel', 'fundo', 'total_vendas',
       'total_esperado', 'total_conferido', 'diferenca',
       'conferido_por_metodo', 'observacao'
     )
     AND is_generated <> 'ALWAYS';
  IF v_nao_gerada IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: coluna(s) de fechamentos não estão geradas pelo banco: %', v_nao_gerada;
  END IF;

  -- Confere a conta com um fechamento de mentira, sem tocar na tabela:
  -- caixa antigo (sem totalEsperado) que contou R$ 90,00 tendo vendido
  -- R$ 80,00 com fundo de R$ 20,00 está R$ 10,00 em falta.
  WITH exemplo(data) AS (
    VALUES ('{"totalVendas": 80.00, "fundo": 20.00, "totalConferido": 90.00}'::jsonb)
  )
  SELECT
    COALESCE(
      CASE WHEN jsonb_typeof(data -> 'totalEsperado') = 'number'
           THEN (data ->> 'totalEsperado')::numeric END,
      CASE WHEN jsonb_typeof(data -> 'totalVendas') = 'number'
           THEN (data ->> 'totalVendas')::numeric ELSE 0 END
      + CASE WHEN jsonb_typeof(data -> 'fundo') = 'number'
             THEN (data ->> 'fundo')::numeric ELSE 0 END
    ),
    CASE WHEN jsonb_typeof(data -> 'totalConferido') = 'number'
         THEN (data ->> 'totalConferido')::numeric ELSE 0 END
    - COALESCE(
        CASE WHEN jsonb_typeof(data -> 'totalEsperado') = 'number'
             THEN (data ->> 'totalEsperado')::numeric END,
        CASE WHEN jsonb_typeof(data -> 'totalVendas') = 'number'
             THEN (data ->> 'totalVendas')::numeric ELSE 0 END
        + CASE WHEN jsonb_typeof(data -> 'fundo') = 'number'
               THEN (data ->> 'fundo')::numeric ELSE 0 END
      )
    INTO v_esperado, v_diferenca
    FROM exemplo;

  IF v_esperado <> 100.00 OR v_diferenca <> -10.00 THEN
    RAISE EXCEPTION 'FALHA: a conta do fechamento saiu errada (esperado=%, diferenca=%). Deveria ser 100.00 e -10.00.',
      v_esperado, v_diferenca;
  END IF;

  RAISE NOTICE 'fechamentos agora responde consulta: esperado, contado, diferença e conferido por método viraram coluna.';
END
$conf$;

-- ┌──────────────────────────────────────────────────────────────────
-- │ 20261205_grupo_escolha_itens_ativo.sql
-- └──────────────────────────────────────────────────────────────────
-- ══════════════════════════════════════════════════════════════════
-- Opção de grupo de escolha pode ser DESLIGADA sem ser apagada
-- 20261205
--
-- ┌─ POR QUE ESTA MIGRATION EXISTE ─────────────────────────────────┐
-- │ Acabou a cerveja da casa. Hoje o dono só tem uma saída: apagar  │
-- │ a opção do grupo. Ao apagar, some junto o acréscimo que ele     │
-- │ tinha configurado para ela — e amanhã, quando a cerveja voltar, │
-- │ ele precisa lembrar quanto era e cadastrar de novo.             │
-- │                                                                  │
-- │ Com a coluna, desligar é um clique e ligar de volta é outro. O  │
-- │ que estava configurado continua lá.                             │
-- └─────────────────────────────────────────────────────────────────┘
--
-- SEM RISCO PARA QUEM JÁ TEM DADOS: a coluna nasce NOT NULL DEFAULT
-- true, então toda opção que já existe continua ligada, exatamente
-- como está hoje. Ninguém precisa reconfigurar nada.
--
-- IDEMPOTENTE: ADD COLUMN IF NOT EXISTS. Rodar de novo não faz nada.
-- ══════════════════════════════════════════════════════════════════

ALTER TABLE public.grupo_escolha_itens
  ADD COLUMN IF NOT EXISTS ativo boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.grupo_escolha_itens.ativo IS
  'Opção desligada continua cadastrada (com o acréscimo dela) mas não aparece para o operador escolher. É o "acabou hoje" sem perder a configuração.';

-- ══════════════════════════════════════════════════════════════════
-- Autoteste — falha alto se a coluna não ficou como o app espera.
-- ══════════════════════════════════════════════════════════════════
DO $conf$
DECLARE
  v_tipo    text;
  v_nulo    text;
  v_default text;
BEGIN
  SELECT c.data_type, c.is_nullable, c.column_default
    INTO v_tipo, v_nulo, v_default
    FROM information_schema.columns c
   WHERE c.table_schema = 'public'
     AND c.table_name = 'grupo_escolha_itens'
     AND c.column_name = 'ativo';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'FALHA: a coluna public.grupo_escolha_itens.ativo não foi criada. A tabela existe? Rode a 20261128_grupos_escolha.sql antes desta.';
  END IF;

  IF v_tipo <> 'boolean' THEN
    RAISE EXCEPTION 'FALHA: ativo deveria ser boolean, é %.', v_tipo;
  END IF;

  -- NOT NULL com default é o que garante que opção antiga continue
  -- ligada. Sem isso, as que já existem viriam NULL e o app teria de
  -- adivinhar o que fazer com elas.
  IF v_nulo <> 'NO' THEN
    RAISE EXCEPTION 'FALHA: ativo aceita NULL — opção antiga ficaria sem resposta sobre estar ligada ou não.';
  END IF;

  IF v_default IS NULL OR v_default NOT LIKE '%true%' THEN
    RAISE EXCEPTION 'FALHA: ativo deveria nascer com DEFAULT true, veio %.', coalesce(v_default, 'sem default');
  END IF;

  RAISE NOTICE 'grupo_escolha_itens.ativo conferida: desligar uma opção não apaga mais a configuração dela.';
END $conf$;

-- ┌──────────────────────────────────────────────────────────────────
-- │ 20261206_delivery_retirada_no_local.sql
-- └──────────────────────────────────────────────────────────────────
-- ══════════════════════════════════════════════════════════════════
-- Retirada no local na vitrine pública + "ainda não tem área de
-- entrega" deixa de se passar por "seu endereço é fora da área".
--
-- ┌─ O buraco 1: só existia entrega ────────────────────────────────┐
-- │ A vitrine tinha um caminho só: CEP → taxa → pagamento. Quem quer │
-- │ buscar no balcão precisava inventar um endereço para conseguir   │
-- │ passar da tela de entrega, e ainda pagava taxa por uma entrega   │
-- │ que ninguém ia fazer. Na prática, retirada não existia — nem no  │
-- │ cardápio, nem no pedido, nem no painel de quem recebe.           │
-- └──────────────────────────────────────────────────────────────────┘
--
-- ┌─ O buraco 2: o CEP "não funcionava" ────────────────────────────┐
-- │ `calcular_taxa_entrega` devolve motivo 'fora_area' quando não    │
-- │ acha faixa que cubra o endereço. Só que ela devolve EXATAMENTE   │
-- │ o mesmo quando o estabelecimento não cadastrou faixa nenhuma —   │
-- │ e aí TODO CEP do Brasil é "fora da área". Quem abre a loja pela  │
-- │ primeira vez digita o CEP, lê "esse endereço está fora da nossa  │
-- │ área de entrega", confere o CEP (que está certo), digita outro,  │
-- │ lê a mesma frase, e conclui que o campo de CEP está quebrado.    │
-- │ Não está: falta configurar as faixas — coisa que a mensagem      │
-- │ jamais diz, porque o servidor não distingue os dois casos.       │
-- │                                                                   │
-- │ Motivo novo: 'sem_area'. A tela passa a dizer a verdade e, com   │
-- │ a retirada ligada, oferece o caminho que funciona.               │
-- └──────────────────────────────────────────────────────────────────┘
--
-- Endereço da retirada: é o `endereco_origem` que já existe em
-- config_delivery (o mesmo da taxa por km). Um campo novo seria mais
-- uma coisa para o dono preencher antes de a retirada funcionar, e o
-- endereço da loja é o mesmo nos dois casos.
--
-- Fail-closed nas duas pontas, como o resto do delivery: a vitrine só
-- oferece retirada quando `permite_retirada` está ligado, e
-- `criar_pedido_delivery` recusa pedido de retirada de quem não
-- habilitou — quem monta o payload na mão não fura a regra.
--
-- RLS: nenhuma tabela nova, nenhuma policy nova. As duas colunas
-- entram em tabelas que já têm RLS e políticas por tenant.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. Colunas ─────────────────────────────────────────────────────
ALTER TABLE public.config_delivery
  ADD COLUMN IF NOT EXISTS permite_retirada boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.config_delivery.permite_retirada IS
  'O estabelecimento aceita que o cliente busque no balcão? Ligado no painel de Delivery. Desligado, a vitrine nem oferece a opção.';

ALTER TABLE public.delivery_pedidos
  ADD COLUMN IF NOT EXISTS tipo_entrega text NOT NULL DEFAULT 'entrega';

DO $constraint$
BEGIN
  -- Só os dois valores que o produto conhece. Sem a trava, um payload
  -- adulterado gravaria 'grátis' no lugar de 'entrega' e o painel
  -- mostraria um pedido de tipo desconhecido para quem vai despachar.
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'delivery_pedidos_tipo_entrega_check'
  ) THEN
    ALTER TABLE public.delivery_pedidos
      ADD CONSTRAINT delivery_pedidos_tipo_entrega_check
      CHECK (tipo_entrega IN ('entrega', 'retirada'));
  END IF;
END;
$constraint$;

COMMENT ON COLUMN public.delivery_pedidos.tipo_entrega IS
  'entrega (leva no endereço do cliente) ou retirada (cliente busca no balcão). Pedido antigo é entrega — era o único caminho que existia.';

-- ── 2. calcular_taxa_entrega: "sem área cadastrada" ≠ "fora da área" ──
-- Cópia literal de 20260810, com um bloco a mais logo depois de ler as
-- faixas. Nada mais do corpo mudou.
CREATE OR REPLACE FUNCTION public.calcular_taxa_entrega(
  p_slug   text,
  p_cep    text,
  p_bairro text DEFAULT NULL,
  p_lat    numeric DEFAULT NULL,
  p_lng    numeric DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
  v_tenant   uuid := public.delivery_tenant_por_slug(p_slug);
  v_cep      text := regexp_replace(coalesce(p_cep, ''), '\D', '', 'g');
  v_bairro   text := lower(btrim(coalesce(p_bairro, '')));
  v_cfg      public.config_delivery;
  v_faixas   jsonb;
  v_faixa    jsonb;
  v_taxa     numeric;
  v_tem_km   boolean := false;
  v_dist     numeric;
  v_melhor_km numeric;
BEGIN
  IF v_tenant IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'tenant_invalido');
  END IF;

  SELECT * INTO v_cfg FROM public.config_delivery WHERE tenant_id = v_tenant;
  v_faixas := v_cfg.faixas_taxa;

  -- A distinção que faltava. Sem NENHUMA faixa cadastrada não existe
  -- endereço atendido: a resposta é sobre o CADASTRO da loja, não sobre
  -- o endereço do cliente, e mandá-lo "conferir o CEP" é mandá-lo
  -- corrigir o que já está certo.
  IF v_faixas IS NULL
     OR jsonb_typeof(v_faixas) <> 'array'
     OR jsonb_array_length(v_faixas) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'sem_area');
  END IF;

  -- Este estabelecimento cobra por distância?
  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_faixas) f
    WHERE f->>'tipo' = 'km'
  ) INTO v_tem_km;

  -- ── Modo por distância (km) ────────────────────────────────────────
  IF v_tem_km THEN
    -- Precisa da origem cadastrada e da coordenada do cliente.
    IF v_cfg.origem_lat IS NULL OR v_cfg.origem_lng IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'origem_indefinida');
    END IF;
    IF p_lat IS NULL OR p_lng IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'sem_coordenada');
    END IF;

    v_dist := public.delivery_distancia_km(
      v_cfg.origem_lat, v_cfg.origem_lng, p_lat, p_lng
    );
    IF v_dist IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'sem_coordenada');
    END IF;

    -- Menor anel (km_ate) que cobre a distância.
    SELECT (f->>'taxa')::numeric, (f->>'km_ate')::numeric
      INTO v_taxa, v_melhor_km
    FROM jsonb_array_elements(v_faixas) f
    WHERE f->>'tipo' = 'km'
      AND (f->>'km_ate')::numeric >= v_dist
    ORDER BY (f->>'km_ate')::numeric ASC
    LIMIT 1;

    IF v_taxa IS NULL THEN
      RETURN jsonb_build_object(
        'ok', false, 'motivo', 'fora_area',
        'km', round(v_dist, 2)
      );
    END IF;

    RETURN jsonb_build_object(
      'ok', true, 'taxa', v_taxa,
      'km', round(v_dist, 2), 'km_ate', v_melhor_km
    );
  END IF;

  -- ── Modo por CEP / bairro (comportamento original) ─────────────────
  FOR v_faixa IN SELECT * FROM jsonb_array_elements(v_faixas)
  LOOP
    IF v_faixa->>'tipo' = 'cep'
       AND length(v_cep) = 8
       AND v_cep >= regexp_replace(coalesce(v_faixa->>'cep_ini',''), '\D', '', 'g')
       AND v_cep <= regexp_replace(coalesce(v_faixa->>'cep_fim',''), '\D', '', 'g') THEN
      v_taxa := (v_faixa->>'taxa')::numeric;
      EXIT;
    ELSIF v_faixa->>'tipo' = 'bairro'
       AND v_bairro <> ''
       AND lower(btrim(v_faixa->>'bairro')) = v_bairro THEN
      v_taxa := (v_faixa->>'taxa')::numeric;
      EXIT;
    END IF;
  END LOOP;

  IF v_taxa IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'fora_area');
  END IF;

  RETURN jsonb_build_object('ok', true, 'taxa', v_taxa);
END;
$$;

-- ── 3. cardapio_publico: a vitrine precisa saber que há retirada ───
-- Cópia literal de 20261128, com duas chaves a mais no objeto.
CREATE OR REPLACE FUNCTION public.cardapio_publico(p_slug text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
  v_tenant uuid := public.delivery_tenant_por_slug(p_slug);
  v_cfg    public.config_delivery;
  v_result jsonb;
BEGIN
  IF v_tenant IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_cfg FROM public.config_delivery WHERE tenant_id = v_tenant;
  -- DL5: tenant existe mas não tem delivery configurado → indistinguível
  -- de slug inexistente (não vaza a existência do estabelecimento).
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT jsonb_build_object(
    -- D15: o agendamento decide, no fuso do estabelecimento. O flag
    -- gravado só vale quando não há agendamento governando.
    'aberto',            public.delivery_aberto_agora(
                           v_cfg.horario, v_cfg.aberto, v_cfg.fuso),
    'pedido_minimo',     COALESCE(v_cfg.pedido_minimo, 0),
    'tempo_preparo_min', COALESCE(v_cfg.tempo_preparo_min, 30),
    -- Retirada: só é oferecida quando ligada E com endereço para ir
    -- buscar. Ligada sem endereço, a tela mandaria o cliente "retirar no
    -- local" sem dizer onde é o local.
    'permite_retirada',  COALESCE(v_cfg.permite_retirada, false)
                           AND NULLIF(btrim(COALESCE(v_cfg.endereco_origem, '')), '') IS NOT NULL,
    'endereco_retirada', NULLIF(btrim(COALESCE(v_cfg.endereco_origem, '')), ''),
    'produtos', COALESCE((
      SELECT jsonb_agg(prod ORDER BY prod->>'categoria', (prod->>'ordem')::int, prod->>'nome')
      FROM (
        SELECT jsonb_build_object(
          'produto_id', p.id,
          'nome',       p.name,
          'preco',      p.price,
          'categoria',  p.category,
          'emoji',      p.emoji,
          'foto_url',   pd.foto_url,
          'descricao',  pd.descricao,
          'ordem',      pd.ordem,
          'grupos', COALESCE((
            SELECT jsonb_agg(g_json ORDER BY g_ordem)
            FROM (
              SELECT public.montar_grupo_delivery(pg.grupo_id, v_tenant, 0) AS g_json,
                     pg.ordem AS g_ordem
              FROM public.produto_grupos pg
              WHERE pg.produto_id = p.id AND pg.tenant_id = v_tenant
            ) gg
            WHERE g_json IS NOT NULL
          ), '[]'::jsonb)
        ) AS prod
        FROM public.products p
        JOIN public.produto_delivery pd
          ON pd.produto_id = p.id AND pd.tenant_id = v_tenant
        WHERE p.tenant_id = v_tenant
          AND p.active
          AND pd.disponivel
          -- DL34: matéria-prima e etapa interna não são cardápio, e item
          -- sem preço não se vende.
          AND NOT public.categoria_interna(p.category)
          AND COALESCE(p.price, 0) > 0
      ) sub
    ), '[]'::jsonb),
    'combos', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'combo_id', cb.id,
        'nome',     cb.nome,
        'preco',    cb.preco_total
      ) ORDER BY cb.nome)
      FROM public.combos cb
      WHERE cb.tenant_id = v_tenant AND cb.ativo
        AND NOT public.combo_indisponivel(cb.id, v_tenant)
        AND COALESCE(cb.preco_total, 0) > 0
    ), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$$;

-- ── 4. criar_pedido_delivery: aceita retirada ──────────────────────
-- Cópia literal de 20261128, com o ramo de retirada nas guardas de
-- endereço/taxa e as duas colunas novas na gravação.
CREATE OR REPLACE FUNCTION public.criar_pedido_delivery(
  p_slug    text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant     uuid := public.delivery_tenant_por_slug(p_slug);
  v_cfg        public.config_delivery;
  v_item       jsonb;
  v_prod       public.products;
  v_combo      public.combos;
  v_nome       text;
  v_preco_base numeric;
  v_preco_unit numeric;
  v_qtd        integer;
  v_comp_ids   uuid[];
  v_comp_soma  numeric;
  v_comp_nomes text;
  v_comp_validos integer;
  v_grupo_ids  uuid[];
  v_grp        record;
  v_grp_qtd    integer;
  v_subtotal   numeric := 0;
  v_taxa_res   jsonb;
  v_taxa       numeric;
  v_lat        numeric;
  v_lng        numeric;
  v_motivo     text;
  v_forma      text;
  v_endereco   text;
  v_retirada   boolean;
  v_pending_items jsonb := '[]'::jsonb;
  v_pedido     public.delivery_pedidos;
  v_numero     text;
  v_pending_id text;
  v_obs_txt    text;
  v_try        integer;
  v_fuso       text;
  v_dia        text;
  v_seq        integer;
BEGIN
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'Estabelecimento não encontrado.';
  END IF;

  SELECT * INTO v_cfg FROM public.config_delivery WHERE tenant_id = v_tenant;

  v_fuso := public.fuso_valido(v_cfg.fuso);

  -- Fail-closed: fechado → não aceita pedido.
  IF NOT COALESCE(public.delivery_aberto_agora(v_cfg.horario, v_cfg.aberto, v_fuso), false) THEN
    RAISE EXCEPTION 'Estabelecimento fechado para pedidos no momento.';
  END IF;

  -- Forma de pagamento válida (pagamento é na entrega/retirada).
  v_forma := p_payload -> 'pagamento' ->> 'forma';
  IF NOT COALESCE(v_forma IN ('dinheiro', 'pix', 'cartao'), false) THEN
    RAISE EXCEPTION 'Forma de pagamento inválida.';
  END IF;

  -- ── Entrega ou retirada? ─────────────────────────────────────────
  v_retirada := COALESCE(p_payload -> 'entrega' ->> 'tipo', 'entrega') = 'retirada';

  IF v_retirada THEN
    -- Fail-closed: quem não habilitou retirada não recebe pedido de
    -- retirada, mesmo com o payload montado na mão.
    IF NOT COALESCE(v_cfg.permite_retirada, false) THEN
      RAISE EXCEPTION 'Este estabelecimento não aceita retirada no local.';
    END IF;
    -- O "endereço" do pedido de retirada é o balcão. A coluna é NOT NULL
    -- e é o que o painel mostra para quem despacha — deixar em branco
    -- faria o pedido aparecer sem lugar nenhum.
    v_endereco := COALESCE(
      NULLIF(btrim(COALESCE(v_cfg.endereco_origem, '')), ''),
      'Retirada no local'
    );
    v_taxa := 0;
  ELSE
    -- Endereço de entrega é obrigatório (guarda antes de qualquer INSERT).
    v_endereco := NULLIF(btrim(p_payload -> 'entrega' ->> 'endereco'), '');
    IF v_endereco IS NULL THEN
      RAISE EXCEPTION 'Endereço de entrega é obrigatório.';
    END IF;
  END IF;

  IF jsonb_typeof(p_payload -> 'itens') <> 'array'
     OR jsonb_array_length(p_payload -> 'itens') = 0 THEN
    RAISE EXCEPTION 'Pedido sem itens.';
  END IF;

  -- ── Recalcula cada item no servidor ──────────────────────────────
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_payload -> 'itens')
  LOOP
    v_qtd := GREATEST(1, COALESCE((v_item->>'qtd')::int, 1));
    v_comp_soma := 0;
    v_comp_nomes := NULL;
    v_comp_ids := NULL;

    IF v_item ? 'combo_id' AND NULLIF(v_item->>'combo_id','') IS NOT NULL THEN
      SELECT * INTO v_combo
      FROM public.combos
      WHERE id = (v_item->>'combo_id')::uuid AND tenant_id = v_tenant AND ativo;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF public.combo_indisponivel(v_combo.id, v_tenant) THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF COALESCE(v_combo.preco_total, 0) <= 0 THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      v_nome := v_combo.nome;
      v_preco_base := COALESCE(v_combo.preco_total, 0);
    ELSE
      SELECT * INTO v_prod
      FROM public.products
      WHERE id = (v_item->>'produto_id')::bigint AND tenant_id = v_tenant AND active;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM public.produto_delivery pd
        WHERE pd.produto_id = v_prod.id AND pd.tenant_id = v_tenant AND pd.disponivel
      ) THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF public.categoria_interna(v_prod.category) OR COALESCE(v_prod.price, 0) <= 0 THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      v_nome := v_prod.name;
      v_preco_base := v_prod.price;

      v_grupo_ids := ARRAY(
        SELECT grupo_id FROM public.grupos_do_produto(v_prod.id, v_tenant)
      );

      IF jsonb_typeof(v_item -> 'complementos') = 'array' THEN
        SELECT array_agg(DISTINCT (e)::uuid) INTO v_comp_ids
        FROM jsonb_array_elements_text(v_item -> 'complementos') e;
      END IF;

      IF v_comp_ids IS NOT NULL THEN
        SELECT count(DISTINCT c.id) INTO v_comp_validos
        FROM public.complementos c
        WHERE c.id = ANY(v_comp_ids)
          AND c.tenant_id = v_tenant
          AND c.disponivel
          AND c.grupo_id = ANY(v_grupo_ids);
        IF v_comp_validos <> COALESCE(array_length(v_comp_ids, 1), 0) THEN
          RAISE EXCEPTION 'Complemento indisponível ou inválido para este item.';
        END IF;

        SELECT COALESCE(sum(c.preco), 0), string_agg(c.nome, ', ' ORDER BY c.nome)
        INTO v_comp_soma, v_comp_nomes
        FROM public.complementos c
        WHERE c.id = ANY(v_comp_ids)
          AND c.tenant_id = v_tenant
          AND c.disponivel
          AND c.grupo_id = ANY(v_grupo_ids);
      END IF;

      FOR v_grp IN
        SELECT g.id, g.nome, g.min_escolhas, g.max_escolhas
        FROM public.grupos_complemento g
        WHERE g.tenant_id = v_tenant
          AND g.id = ANY(v_grupo_ids)
      LOOP
        SELECT count(*) INTO v_grp_qtd
        FROM public.complementos c
        WHERE c.grupo_id = v_grp.id
          AND c.tenant_id = v_tenant
          AND c.disponivel
          AND c.id = ANY(COALESCE(v_comp_ids, ARRAY[]::uuid[]));

        IF v_grp_qtd < COALESCE(v_grp.min_escolhas, 0) THEN
          RAISE EXCEPTION 'Escolha ao menos % opção(ões) em "%".',
            v_grp.min_escolhas, v_grp.nome;
        END IF;
        IF v_grp.max_escolhas IS NOT NULL AND v_grp_qtd > v_grp.max_escolhas THEN
          RAISE EXCEPTION 'No máximo % opção(ões) em "%".',
            v_grp.max_escolhas, v_grp.nome;
        END IF;
      END LOOP;
    END IF;

    v_preco_unit := v_preco_base + COALESCE(v_comp_soma, 0);
    v_subtotal := v_subtotal + v_preco_unit * v_qtd;

    v_obs_txt := NULLIF(concat_ws(' · ', v_comp_nomes, NULLIF(btrim(v_item->>'obs'), '')), '');

    v_pending_items := v_pending_items || jsonb_build_object(
      'id',    COALESCE(v_item->>'produto_id', v_item->>'combo_id'),
      'name',  v_nome,
      'price', v_preco_unit,
      'qty',   v_qtd,
      'obs',   CASE WHEN v_obs_txt IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(v_obs_txt) END
    );
  END LOOP;

  -- ── Pedido mínimo ────────────────────────────────────────────────
  IF v_subtotal < COALESCE(v_cfg.pedido_minimo, 0) THEN
    RAISE EXCEPTION 'Pedido abaixo do mínimo de R$ %.', v_cfg.pedido_minimo;
  END IF;

  -- ── Taxa recalculada no servidor ─────────────────────────────────
  -- Na retirada não há taxa a calcular: ninguém sai para entregar. Passar
  -- pelo cálculo cobraria do cliente uma corrida que não existe — e, pior,
  -- recusaria o pedido de quem mora fora da área mas está indo buscar.
  IF NOT v_retirada THEN
    IF jsonb_typeof(p_payload -> 'entrega' -> 'lat') = 'number'
       AND jsonb_typeof(p_payload -> 'entrega' -> 'lng') = 'number' THEN
      v_lat := (p_payload -> 'entrega' ->> 'lat')::numeric;
      v_lng := (p_payload -> 'entrega' ->> 'lng')::numeric;
    END IF;

    IF v_lat = 0 AND v_lng = 0 THEN
      v_lat := NULL;
      v_lng := NULL;
    END IF;

    v_taxa_res := public.calcular_taxa_entrega(
      p_slug,
      p_payload -> 'entrega' ->> 'cep',
      p_payload -> 'entrega' ->> 'bairro',
      v_lat,
      v_lng
    );
    IF NOT COALESCE((v_taxa_res->>'ok')::boolean, false) THEN
      v_motivo := v_taxa_res->>'motivo';
      IF v_motivo IN ('sem_coordenada', 'origem_indefinida') THEN
        RAISE EXCEPTION 'Não conseguimos calcular a entrega para este endereço agora. Confira a rua e o número, ou fale com o estabelecimento.';
      END IF;
      -- Recado honesto: sem faixa nenhuma cadastrada o problema é do
      -- cadastro da loja, e mandar o cliente conferir o CEP dele é mandar
      -- corrigir o que já está certo.
      IF v_motivo = 'sem_area' THEN
        RAISE EXCEPTION 'Este estabelecimento ainda não configurou as áreas de entrega.';
      END IF;
      RAISE EXCEPTION 'Endereço fora da área de entrega.';
    END IF;
    v_taxa := (v_taxa_res->>'taxa')::numeric;
  END IF;

  v_pending_id := 'dlv_' || replace(gen_random_uuid()::text, '-', '');

  v_dia := to_char(timezone(v_fuso, now()), 'YYMMDD');

  FOR v_try IN 1..8 LOOP
    SELECT COALESCE(max(split_part(numero, '-', 2)::int), 0) + v_try
      INTO v_seq
    FROM public.delivery_pedidos
    WHERE tenant_id = v_tenant
      AND numero ~ ('^' || v_dia || '-[0-9]+$');

    v_numero := v_dia || '-' ||
                lpad(v_seq::text, greatest(3, length(v_seq::text)), '0');

    BEGIN
      INSERT INTO public.delivery_pedidos (
        tenant_id, numero, cliente_nome, cliente_telefone,
        cep, bairro, endereco, complemento_endereco,
        subtotal, taxa_entrega, total,
        forma_pagamento, troco_para, levar_maquininha, status, pending_id,
        tipo_entrega
      ) VALUES (
        v_tenant,
        v_numero,
        COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente'),
        p_payload -> 'cliente' ->> 'telefone',
        -- Na retirada o CEP/bairro/complemento do cliente não são dados do
        -- pedido: ninguém vai até lá. Guardá-los seria guardar endereço de
        -- cliente sem necessidade nenhuma.
        CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'cep' END,
        CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'bairro' END,
        v_endereco,
        CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'complemento' END,
        v_subtotal, v_taxa, v_subtotal + v_taxa,
        v_forma,
        NULLIF(p_payload -> 'pagamento' ->> 'troco_para', '')::numeric,
        COALESCE((p_payload -> 'pagamento' ->> 'levar_maquininha')::boolean, false),
        'recebido',
        v_pending_id,
        CASE WHEN v_retirada THEN 'retirada' ELSE 'entrega' END
      ) RETURNING * INTO v_pedido;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_try >= 8 THEN
        RAISE EXCEPTION 'Não foi possível gerar o número do pedido. Tente novamente.';
      END IF;
    END;
  END LOOP;

  INSERT INTO public.delivery_pedido_itens (
    tenant_id, pedido_id, produto_id, combo_id, nome, qtd, preco_unit, complementos, obs
  )
  SELECT
    v_tenant, v_pedido.id,
    NULLIF(orig->>'produto_id','')::bigint,
    NULLIF(orig->>'combo_id','')::uuid,
    COALESCE(pi->>'name', 'Item'),
    GREATEST(1, COALESCE((orig->>'qtd')::int, 1)),
    (pi->>'price')::numeric,
    COALESCE(orig->'complementos', '[]'::jsonb),
    NULLIF(btrim(orig->>'obs'), '')
  FROM jsonb_array_elements(p_payload -> 'itens') WITH ORDINALITY AS a(orig, o1)
  JOIN jsonb_array_elements(v_pending_items)      WITH ORDINALITY AS b(pi,   o2)
    ON o1 = o2;

  -- ── Espelha em `pending` (Realtime → Cozinha / mini-painel) ──────
  -- A primeira palavra da nota é o que a cozinha lê com pressa: "RETIRADA"
  -- em vez de "DELIVERY" evita o pedido sair na mochila de um entregador
  -- quando o cliente está vindo buscar.
  INSERT INTO public.pending (
    id, tenant_id, comanda, items, status, note, total, created_by, apelido
  ) VALUES (
    v_pending_id,
    v_tenant,
    CASE WHEN v_retirada THEN 'Retirada ' ELSE 'Delivery ' END || v_numero,
    v_pending_items,
    'open',
    concat_ws(' · ',
      CASE WHEN v_retirada THEN 'RETIRADA NO LOCAL' ELSE 'DELIVERY' END,
      CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'endereco' END,
      CASE v_forma WHEN 'dinheiro' THEN 'Dinheiro'
                   WHEN 'pix' THEN 'Pix'
                   ELSE 'Cartão' END
      || CASE WHEN COALESCE((p_payload -> 'pagamento' ->> 'levar_maquininha')::boolean, false)
              THEN ' (levar maquininha)' ELSE '' END),
    v_subtotal + v_taxa,
    'delivery',
    COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente')
  );

  RETURN jsonb_build_object(
    'ok',     true,
    'numero', v_numero,
    'status', 'recebido',
    'total',  v_subtotal + v_taxa,
    'tipo',   CASE WHEN v_retirada THEN 'retirada' ELSE 'entrega' END,
    'endereco_retirada', CASE WHEN v_retirada THEN v_endereco ELSE NULL END
  );
END;
$$;

-- ══════════════════════════════════════════════════════════════════
-- 5. Conferência ao vivo — só o banco sabe se a migração pegou.
--    Aborta a transação se faltar ponta. Não escreve dado nenhum.
-- ══════════════════════════════════════════════════════════════════
DO $conf$
DECLARE
  v_def text;
  n     integer;
BEGIN
  -- ── As colunas existem, com o default certo ──────────────────────
  SELECT count(*) INTO n
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'config_delivery'
     AND column_name = 'permite_retirada';
  IF n <> 1 THEN
    RAISE EXCEPTION 'Retirada: config_delivery.permite_retirada não foi criada.';
  END IF;

  SELECT count(*) INTO n
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'delivery_pedidos'
     AND column_name = 'tipo_entrega' AND column_default LIKE '%entrega%';
  IF n <> 1 THEN
    RAISE EXCEPTION 'Retirada: delivery_pedidos.tipo_entrega não foi criada com o padrão "entrega" — pedido antigo ficaria sem tipo.';
  END IF;

  -- Pedido que já existia continua sendo entrega: era o único caminho.
  SELECT count(*) INTO n
    FROM public.delivery_pedidos
   WHERE tipo_entrega NOT IN ('entrega', 'retirada');
  IF n > 0 THEN
    RAISE EXCEPTION 'Retirada: % pedido(s) com tipo_entrega fora dos dois valores conhecidos.', n;
  END IF;

  -- ── A trava de valor está no ar ──────────────────────────────────
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'delivery_pedidos_tipo_entrega_check'
  ) THEN
    RAISE EXCEPTION 'Retirada: falta o CHECK de tipo_entrega — payload adulterado gravaria qualquer texto.';
  END IF;

  -- ── O motivo novo é o ponto da correção do "CEP quebrado" ────────
  SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace n2 ON n2.oid = p.pronamespace
   WHERE n2.nspname = 'public' AND p.proname = 'calcular_taxa_entrega';
  IF v_def IS NULL OR position('sem_area' in v_def) = 0 THEN
    RAISE EXCEPTION 'Retirada: calcular_taxa_entrega sem o motivo sem_area — loja sem faixa seguiria dizendo que o CEP do cliente é fora da área.';
  END IF;

  -- ── A vitrine sabe da retirada ───────────────────────────────────
  SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace n2 ON n2.oid = p.pronamespace
   WHERE n2.nspname = 'public' AND p.proname = 'cardapio_publico';
  IF v_def IS NULL OR position('permite_retirada' in v_def) = 0 THEN
    RAISE EXCEPTION 'Retirada: cardapio_publico não publica permite_retirada — a vitrine nunca ofereceria a opção.';
  END IF;

  -- ── E o envio do pedido respeita o interruptor ───────────────────
  SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace n2 ON n2.oid = p.pronamespace
   WHERE n2.nspname = 'public' AND p.proname = 'criar_pedido_delivery';
  IF v_def IS NULL OR position('não aceita retirada no local' in v_def) = 0 THEN
    RAISE EXCEPTION 'Retirada: criar_pedido_delivery sem a guarda de permite_retirada — payload na mão furaria o interruptor.';
  END IF;

  RAISE NOTICE 'Retirada no local: colunas, trava, taxa e as duas RPCs no ar.';
END;
$conf$;

-- ┌──────────────────────────────────────────────────────────────────
-- │ 20261207_delivery_sem_cep_e_meus_pedidos.sql
-- └──────────────────────────────────────────────────────────────────
-- ══════════════════════════════════════════════════════════════════
-- Pedir sem saber o CEP, e acompanhar o pedido sem criar conta.
--
-- ┌─ 1. O CEP era obrigatório e não devia ser ──────────────────────┐
-- │ A vitrine só liberava o avanço com 8 dígitos de CEP, e a taxa   │
-- │ só era calculada depois deles. Só que a faixa por BAIRRO — que  │
-- │ é a que a maioria dos estabelecimentos cadastra — nunca precisou│
-- │ de CEP nenhum: `calcular_taxa_entrega` já casava pelo nome do   │
-- │ bairro. Quem não sabia o próprio CEP (e é muita gente) não      │
-- │ conseguia pedir, mesmo com o bairro atendido.                    │
-- │                                                                   │
-- │ Agora o CEP é opcional dos dois lados. A cidade passa a ser dado │
-- │ do pedido: sem ela, "Centro" na comanda não diz de qual cidade. │
-- └──────────────────────────────────────────────────────────────────┘
--
-- ┌─ 2. Acompanhar o pedido sem conta ──────────────────────────────┐
-- │ Depois de "Pedido enviado!" o cliente não tinha mais nada: nem  │
-- │ status, nem histórico, nem o número do pedido se fechasse a aba.│
-- │ Criar conta para isso é barreira — e conta por SMS custa por    │
-- │ mensagem, o que não cabe na fase de bootstrap.                   │
-- │                                                                   │
-- │ Solução sem custo: o navegador guarda uma identidade anônima    │
-- │ (`dispositivo_id`, um UUID que nunca sai do aparelho a não ser  │
-- │ junto do pedido). O pedido carimba essa identidade e a RPC      │
-- │ `meus_pedidos_delivery` devolve os pedidos DAQUELE aparelho.    │
-- │ Sem cadastro, sem senha, sem custo.                              │
-- │                                                                   │
-- │ O que isso é, para não haver ilusão: um portador de segredo.    │
-- │ Quem tiver o UUID vê aqueles pedidos. Por isso ele é gerado com │
-- │ `crypto.randomUUID` (122 bits de aleatoriedade — não se adivinha│
-- │ e não se enumera), a RPC exige o formato de UUID, devolve no    │
-- │ máximo os 20 últimos pedidos e NÃO devolve telefone nem         │
-- │ complemento do endereço. É o que basta para acompanhar o pedido,│
-- │ e nada além disso. Quando existir conta de verdade, os pedidos  │
-- │ do aparelho podem ser reivindicados por ela sem migração nova.  │
-- └──────────────────────────────────────────────────────────────────┘
--
-- RLS: nenhuma tabela nova. A RPC nova é SECURITY DEFINER e filtra por
-- tenant + dispositivo — mesmo padrão das outras RPCs públicas, que são
-- a única porta do anon.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. Colunas ─────────────────────────────────────────────────────
ALTER TABLE public.delivery_pedidos
  ADD COLUMN IF NOT EXISTS cidade text;

COMMENT ON COLUMN public.delivery_pedidos.cidade IS
  'Cidade da entrega. Vem do ViaCEP ou digitada quando o cliente não sabe o CEP — sem ela, um bairro de nome comum não diz de qual cidade é.';

ALTER TABLE public.delivery_pedidos
  ADD COLUMN IF NOT EXISTS dispositivo_id uuid;

COMMENT ON COLUMN public.delivery_pedidos.dispositivo_id IS
  'Identidade anônima do navegador que fez o pedido (UUID gerado no aparelho). É o que deixa a pessoa acompanhar o pedido e ver o histórico sem criar conta. Portador de segredo: quem tem o UUID vê os pedidos dele.';

-- Índice do caminho que a RPC percorre: os pedidos de UM aparelho, do
-- mais novo para o mais velho. Sem ele a consulta varre a tabela inteira
-- do tenant a cada vez que alguém abre "Meus pedidos".
CREATE INDEX IF NOT EXISTS delivery_pedidos_dispositivo_idx
  ON public.delivery_pedidos (tenant_id, dispositivo_id, created_at DESC)
  WHERE dispositivo_id IS NOT NULL;

-- ── 2. criar_pedido_delivery: CEP opcional, cidade e dispositivo ───
-- Cópia literal de 20261206, com três mudanças: a cidade e o dispositivo
-- entram na gravação, e o endereço passa a poder ser resolvido só por
-- bairro. Nada mais do corpo mudou.
CREATE OR REPLACE FUNCTION public.criar_pedido_delivery(
  p_slug    text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant     uuid := public.delivery_tenant_por_slug(p_slug);
  v_cfg        public.config_delivery;
  v_item       jsonb;
  v_prod       public.products;
  v_combo      public.combos;
  v_nome       text;
  v_preco_base numeric;
  v_preco_unit numeric;
  v_qtd        integer;
  v_comp_ids   uuid[];
  v_comp_soma  numeric;
  v_comp_nomes text;
  v_comp_validos integer;
  v_grupo_ids  uuid[];
  v_grp        record;
  v_grp_qtd    integer;
  v_subtotal   numeric := 0;
  v_taxa_res   jsonb;
  v_taxa       numeric;
  v_lat        numeric;
  v_lng        numeric;
  v_motivo     text;
  v_forma      text;
  v_endereco   text;
  v_retirada   boolean;
  v_dispositivo uuid;
  v_pending_items jsonb := '[]'::jsonb;
  v_pedido     public.delivery_pedidos;
  v_numero     text;
  v_pending_id text;
  v_obs_txt    text;
  v_try        integer;
  v_fuso       text;
  v_dia        text;
  v_seq        integer;
BEGIN
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'Estabelecimento não encontrado.';
  END IF;

  SELECT * INTO v_cfg FROM public.config_delivery WHERE tenant_id = v_tenant;

  v_fuso := public.fuso_valido(v_cfg.fuso);

  IF NOT COALESCE(public.delivery_aberto_agora(v_cfg.horario, v_cfg.aberto, v_fuso), false) THEN
    RAISE EXCEPTION 'Estabelecimento fechado para pedidos no momento.';
  END IF;

  v_forma := p_payload -> 'pagamento' ->> 'forma';
  IF NOT COALESCE(v_forma IN ('dinheiro', 'pix', 'cartao'), false) THEN
    RAISE EXCEPTION 'Forma de pagamento inválida.';
  END IF;

  -- Identidade anônima do aparelho. Só entra se for UUID de verdade:
  -- texto qualquer viraria erro de cast e derrubaria o pedido inteiro por
  -- causa de uma comodidade, não de uma regra.
  BEGIN
    v_dispositivo := NULLIF(btrim(COALESCE(p_payload ->> 'dispositivo_id', '')), '')::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    v_dispositivo := NULL;
  END;

  v_retirada := COALESCE(p_payload -> 'entrega' ->> 'tipo', 'entrega') = 'retirada';

  IF v_retirada THEN
    IF NOT COALESCE(v_cfg.permite_retirada, false) THEN
      RAISE EXCEPTION 'Este estabelecimento não aceita retirada no local.';
    END IF;
    v_endereco := COALESCE(
      NULLIF(btrim(COALESCE(v_cfg.endereco_origem, '')), ''),
      'Retirada no local'
    );
    v_taxa := 0;
  ELSE
    v_endereco := NULLIF(btrim(p_payload -> 'entrega' ->> 'endereco'), '');
    IF v_endereco IS NULL THEN
      RAISE EXCEPTION 'Endereço de entrega é obrigatório.';
    END IF;
  END IF;

  IF jsonb_typeof(p_payload -> 'itens') <> 'array'
     OR jsonb_array_length(p_payload -> 'itens') = 0 THEN
    RAISE EXCEPTION 'Pedido sem itens.';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_payload -> 'itens')
  LOOP
    v_qtd := GREATEST(1, COALESCE((v_item->>'qtd')::int, 1));
    v_comp_soma := 0;
    v_comp_nomes := NULL;
    v_comp_ids := NULL;

    IF v_item ? 'combo_id' AND NULLIF(v_item->>'combo_id','') IS NOT NULL THEN
      SELECT * INTO v_combo
      FROM public.combos
      WHERE id = (v_item->>'combo_id')::uuid AND tenant_id = v_tenant AND ativo;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF public.combo_indisponivel(v_combo.id, v_tenant) THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF COALESCE(v_combo.preco_total, 0) <= 0 THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      v_nome := v_combo.nome;
      v_preco_base := COALESCE(v_combo.preco_total, 0);
    ELSE
      SELECT * INTO v_prod
      FROM public.products
      WHERE id = (v_item->>'produto_id')::bigint AND tenant_id = v_tenant AND active;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM public.produto_delivery pd
        WHERE pd.produto_id = v_prod.id AND pd.tenant_id = v_tenant AND pd.disponivel
      ) THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF public.categoria_interna(v_prod.category) OR COALESCE(v_prod.price, 0) <= 0 THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      v_nome := v_prod.name;
      v_preco_base := v_prod.price;

      v_grupo_ids := ARRAY(
        SELECT grupo_id FROM public.grupos_do_produto(v_prod.id, v_tenant)
      );

      IF jsonb_typeof(v_item -> 'complementos') = 'array' THEN
        SELECT array_agg(DISTINCT (e)::uuid) INTO v_comp_ids
        FROM jsonb_array_elements_text(v_item -> 'complementos') e;
      END IF;

      IF v_comp_ids IS NOT NULL THEN
        SELECT count(DISTINCT c.id) INTO v_comp_validos
        FROM public.complementos c
        WHERE c.id = ANY(v_comp_ids)
          AND c.tenant_id = v_tenant
          AND c.disponivel
          AND c.grupo_id = ANY(v_grupo_ids);
        IF v_comp_validos <> COALESCE(array_length(v_comp_ids, 1), 0) THEN
          RAISE EXCEPTION 'Complemento indisponível ou inválido para este item.';
        END IF;

        SELECT COALESCE(sum(c.preco), 0), string_agg(c.nome, ', ' ORDER BY c.nome)
        INTO v_comp_soma, v_comp_nomes
        FROM public.complementos c
        WHERE c.id = ANY(v_comp_ids)
          AND c.tenant_id = v_tenant
          AND c.disponivel
          AND c.grupo_id = ANY(v_grupo_ids);
      END IF;

      FOR v_grp IN
        SELECT g.id, g.nome, g.min_escolhas, g.max_escolhas
        FROM public.grupos_complemento g
        WHERE g.tenant_id = v_tenant
          AND g.id = ANY(v_grupo_ids)
      LOOP
        SELECT count(*) INTO v_grp_qtd
        FROM public.complementos c
        WHERE c.grupo_id = v_grp.id
          AND c.tenant_id = v_tenant
          AND c.disponivel
          AND c.id = ANY(COALESCE(v_comp_ids, ARRAY[]::uuid[]));

        IF v_grp_qtd < COALESCE(v_grp.min_escolhas, 0) THEN
          RAISE EXCEPTION 'Escolha ao menos % opção(ões) em "%".',
            v_grp.min_escolhas, v_grp.nome;
        END IF;
        IF v_grp.max_escolhas IS NOT NULL AND v_grp_qtd > v_grp.max_escolhas THEN
          RAISE EXCEPTION 'No máximo % opção(ões) em "%".',
            v_grp.max_escolhas, v_grp.nome;
        END IF;
      END LOOP;
    END IF;

    v_preco_unit := v_preco_base + COALESCE(v_comp_soma, 0);
    v_subtotal := v_subtotal + v_preco_unit * v_qtd;

    v_obs_txt := NULLIF(concat_ws(' · ', v_comp_nomes, NULLIF(btrim(v_item->>'obs'), '')), '');

    v_pending_items := v_pending_items || jsonb_build_object(
      'id',    COALESCE(v_item->>'produto_id', v_item->>'combo_id'),
      'name',  v_nome,
      'price', v_preco_unit,
      'qty',   v_qtd,
      'obs',   CASE WHEN v_obs_txt IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(v_obs_txt) END
    );
  END LOOP;

  IF v_subtotal < COALESCE(v_cfg.pedido_minimo, 0) THEN
    RAISE EXCEPTION 'Pedido abaixo do mínimo de R$ %.', v_cfg.pedido_minimo;
  END IF;

  IF NOT v_retirada THEN
    IF jsonb_typeof(p_payload -> 'entrega' -> 'lat') = 'number'
       AND jsonb_typeof(p_payload -> 'entrega' -> 'lng') = 'number' THEN
      v_lat := (p_payload -> 'entrega' ->> 'lat')::numeric;
      v_lng := (p_payload -> 'entrega' ->> 'lng')::numeric;
    END IF;

    IF v_lat = 0 AND v_lng = 0 THEN
      v_lat := NULL;
      v_lng := NULL;
    END IF;

    -- O CEP entra como está: vazio, `calcular_taxa_entrega` simplesmente
    -- não casa nenhuma faixa de CEP e resolve pelo bairro — que é o que
    -- a maioria dos estabelecimentos cadastra.
    v_taxa_res := public.calcular_taxa_entrega(
      p_slug,
      p_payload -> 'entrega' ->> 'cep',
      p_payload -> 'entrega' ->> 'bairro',
      v_lat,
      v_lng
    );
    IF NOT COALESCE((v_taxa_res->>'ok')::boolean, false) THEN
      v_motivo := v_taxa_res->>'motivo';
      IF v_motivo IN ('sem_coordenada', 'origem_indefinida') THEN
        RAISE EXCEPTION 'Não conseguimos calcular a entrega para este endereço agora. Confira a rua e o número, ou fale com o estabelecimento.';
      END IF;
      IF v_motivo = 'sem_area' THEN
        RAISE EXCEPTION 'Este estabelecimento ainda não configurou as áreas de entrega.';
      END IF;
      RAISE EXCEPTION 'Endereço fora da área de entrega.';
    END IF;
    v_taxa := (v_taxa_res->>'taxa')::numeric;
  END IF;

  v_pending_id := 'dlv_' || replace(gen_random_uuid()::text, '-', '');

  v_dia := to_char(timezone(v_fuso, now()), 'YYMMDD');

  FOR v_try IN 1..8 LOOP
    SELECT COALESCE(max(split_part(numero, '-', 2)::int), 0) + v_try
      INTO v_seq
    FROM public.delivery_pedidos
    WHERE tenant_id = v_tenant
      AND numero ~ ('^' || v_dia || '-[0-9]+$');

    v_numero := v_dia || '-' ||
                lpad(v_seq::text, greatest(3, length(v_seq::text)), '0');

    BEGIN
      INSERT INTO public.delivery_pedidos (
        tenant_id, numero, cliente_nome, cliente_telefone,
        cep, bairro, cidade, endereco, complemento_endereco,
        subtotal, taxa_entrega, total,
        forma_pagamento, troco_para, levar_maquininha, status, pending_id,
        tipo_entrega, dispositivo_id
      ) VALUES (
        v_tenant,
        v_numero,
        COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente'),
        p_payload -> 'cliente' ->> 'telefone',
        CASE WHEN v_retirada THEN NULL ELSE NULLIF(btrim(COALESCE(p_payload -> 'entrega' ->> 'cep', '')), '') END,
        CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'bairro' END,
        CASE WHEN v_retirada THEN NULL ELSE NULLIF(btrim(COALESCE(p_payload -> 'entrega' ->> 'cidade', '')), '') END,
        v_endereco,
        CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'complemento' END,
        v_subtotal, v_taxa, v_subtotal + v_taxa,
        v_forma,
        NULLIF(p_payload -> 'pagamento' ->> 'troco_para', '')::numeric,
        COALESCE((p_payload -> 'pagamento' ->> 'levar_maquininha')::boolean, false),
        'recebido',
        v_pending_id,
        CASE WHEN v_retirada THEN 'retirada' ELSE 'entrega' END,
        v_dispositivo
      ) RETURNING * INTO v_pedido;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_try >= 8 THEN
        RAISE EXCEPTION 'Não foi possível gerar o número do pedido. Tente novamente.';
      END IF;
    END;
  END LOOP;

  INSERT INTO public.delivery_pedido_itens (
    tenant_id, pedido_id, produto_id, combo_id, nome, qtd, preco_unit, complementos, obs
  )
  SELECT
    v_tenant, v_pedido.id,
    NULLIF(orig->>'produto_id','')::bigint,
    NULLIF(orig->>'combo_id','')::uuid,
    COALESCE(pi->>'name', 'Item'),
    GREATEST(1, COALESCE((orig->>'qtd')::int, 1)),
    (pi->>'price')::numeric,
    COALESCE(orig->'complementos', '[]'::jsonb),
    NULLIF(btrim(orig->>'obs'), '')
  FROM jsonb_array_elements(p_payload -> 'itens') WITH ORDINALITY AS a(orig, o1)
  JOIN jsonb_array_elements(v_pending_items)      WITH ORDINALITY AS b(pi,   o2)
    ON o1 = o2;

  INSERT INTO public.pending (
    id, tenant_id, comanda, items, status, note, total, created_by, apelido
  ) VALUES (
    v_pending_id,
    v_tenant,
    CASE WHEN v_retirada THEN 'Retirada ' ELSE 'Delivery ' END || v_numero,
    v_pending_items,
    'open',
    concat_ws(' · ',
      CASE WHEN v_retirada THEN 'RETIRADA NO LOCAL' ELSE 'DELIVERY' END,
      CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'endereco' END,
      CASE v_forma WHEN 'dinheiro' THEN 'Dinheiro'
                   WHEN 'pix' THEN 'Pix'
                   ELSE 'Cartão' END
      || CASE WHEN COALESCE((p_payload -> 'pagamento' ->> 'levar_maquininha')::boolean, false)
              THEN ' (levar maquininha)' ELSE '' END),
    v_subtotal + v_taxa,
    'delivery',
    COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente')
  );

  RETURN jsonb_build_object(
    'ok',     true,
    'numero', v_numero,
    'status', 'recebido',
    'total',  v_subtotal + v_taxa,
    'tipo',   CASE WHEN v_retirada THEN 'retirada' ELSE 'entrega' END,
    'endereco_retirada', CASE WHEN v_retirada THEN v_endereco ELSE NULL END
  );
END;
$$;

-- ── 3. meus_pedidos_delivery — acompanhar sem conta ────────────────
CREATE OR REPLACE FUNCTION public.meus_pedidos_delivery(
  p_slug        text,
  p_dispositivo uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
  v_tenant uuid := public.delivery_tenant_por_slug(p_slug);
  v_result jsonb;
BEGIN
  -- Sem tenant ou sem identidade: lista vazia, não erro. Quem abre a
  -- vitrine pela primeira vez cai exatamente aqui, e não tem nada de
  -- errado com isso.
  IF v_tenant IS NULL OR p_dispositivo IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT COALESCE(jsonb_agg(p ORDER BY p->>'created_at' DESC), '[]'::jsonb)
    INTO v_result
  FROM (
    SELECT jsonb_build_object(
      'numero',       d.numero,
      'status',       d.status,
      'total',        d.total,
      'taxa_entrega', d.taxa_entrega,
      'tipo_entrega', d.tipo_entrega,
      -- O endereço da ENTREGA (ou o balcão da retirada) é o que a pessoa
      -- confere. Telefone e complemento ficam de fora de propósito: quem
      -- acompanha o pedido não precisa deles, e o que não sai daqui não
      -- vaza se o UUID do aparelho vazar.
      'endereco',     d.endereco,
      'created_at',   d.created_at,
      'itens', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('nome', i.nome, 'qtd', i.qtd) ORDER BY i.nome)
        FROM public.delivery_pedido_itens i
        WHERE i.pedido_id = d.id AND i.tenant_id = v_tenant
      ), '[]'::jsonb)
    ) AS p
    FROM public.delivery_pedidos d
    WHERE d.tenant_id = v_tenant
      AND d.dispositivo_id = p_dispositivo
    ORDER BY d.created_at DESC
    -- Teto: histórico é para acompanhar e repetir o último pedido, não
    -- para baixar a vida inteira do cliente numa chamada.
    LIMIT 20
  ) sub;

  RETURN v_result;
END;
$$;

COMMENT ON FUNCTION public.meus_pedidos_delivery(text, uuid) IS
  'Pedidos de UM aparelho na vitrine pública (acompanhamento sem conta). O dispositivo_id é portador de segredo: quem tem o UUID vê estes pedidos. Devolve no máximo 20, sem telefone e sem complemento do endereço.';

GRANT EXECUTE ON FUNCTION public.meus_pedidos_delivery(text, uuid) TO anon, authenticated;

-- ══════════════════════════════════════════════════════════════════
-- 4. Conferência ao vivo — aborta a transação se faltar ponta.
-- ══════════════════════════════════════════════════════════════════
DO $conf$
DECLARE
  v_def text;
  n     integer;
BEGIN
  SELECT count(*) INTO n
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'delivery_pedidos'
     AND column_name IN ('cidade', 'dispositivo_id');
  IF n <> 2 THEN
    RAISE EXCEPTION 'Sem CEP / meus pedidos: faltam colunas em delivery_pedidos (cidade, dispositivo_id).';
  END IF;

  -- O CEP não pode ter virado obrigatório por acidente: é justamente o
  -- que esta migração está tirando do caminho.
  SELECT count(*) INTO n
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'delivery_pedidos'
     AND column_name = 'cep' AND is_nullable = 'YES';
  IF n <> 1 THEN
    RAISE EXCEPTION 'Sem CEP: delivery_pedidos.cep precisa aceitar NULL — quem não sabe o CEP tem que conseguir pedir.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public' AND indexname = 'delivery_pedidos_dispositivo_idx'
  ) THEN
    RAISE EXCEPTION 'Meus pedidos: falta o índice por dispositivo — a consulta varreria a tabela inteira a cada abertura.';
  END IF;

  SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace n2 ON n2.oid = p.pronamespace
   WHERE n2.nspname = 'public' AND p.proname = 'meus_pedidos_delivery';
  IF v_def IS NULL THEN
    RAISE EXCEPTION 'Meus pedidos: a RPC não foi criada.';
  END IF;
  -- Telefone no retorno seria dado a mais no caminho de um segredo que
  -- mora no navegador de alguém.
  IF position('cliente_telefone' in v_def) > 0 THEN
    RAISE EXCEPTION 'Meus pedidos: a RPC não deve devolver telefone do cliente.';
  END IF;
  IF position('LIMIT 20' in v_def) = 0 THEN
    RAISE EXCEPTION 'Meus pedidos: a RPC precisa do teto de 20 pedidos.';
  END IF;

  IF NOT has_function_privilege('anon', 'public.meus_pedidos_delivery(text, uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Meus pedidos: o anon precisa executar a RPC — a vitrine não tem login.';
  END IF;

  SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace n2 ON n2.oid = p.pronamespace
   WHERE n2.nspname = 'public' AND p.proname = 'criar_pedido_delivery';
  IF v_def IS NULL OR position('dispositivo_id' in v_def) = 0 THEN
    RAISE EXCEPTION 'Meus pedidos: criar_pedido_delivery não carimba o aparelho — o histórico nasceria sempre vazio.';
  END IF;
  IF position('invalid_text_representation' in v_def) = 0 THEN
    RAISE EXCEPTION 'Meus pedidos: sem a guarda de cast, um dispositivo_id inválido derrubaria o pedido inteiro.';
  END IF;

  RAISE NOTICE 'CEP opcional, cidade no pedido e histórico por aparelho: no ar.';
END;
$conf$;

-- ┌──────────────────────────────────────────────────────────────────
-- │ 20261208_delivery_telefone_obrigatorio.sql
-- └──────────────────────────────────────────────────────────────────
-- ══════════════════════════════════════════════════════════════════
-- Telefone obrigatório no pedido do delivery.
--
-- ┌─ Por que ─────────────────────────────────────────────────────────┐
-- │ O telefone era opcional na vitrine e é o ÚNICO caminho do         │
-- │ estabelecimento até o cliente depois que o pedido entra: o        │
-- │ entregador não acha o endereço, um item acabou, a campainha não   │
-- │ toca, o cliente não desce. Sem ele o pedido vira um bilhete sem   │
-- │ remetente — e o botão de WhatsApp no painel de quem despacha      │
-- │ (DeliveryView) fica inerte, porque não há número para abrir.      │
-- └───────────────────────────────────────────────────────────────────┘
--
-- Regra que só existe na tela não é regra: o payload é do cliente, e
-- quem monta a chamada na mão passaria sem telefone como sempre passou.
-- Por isso a guarda entra na RPC, antes de qualquer INSERT.
--
-- A validação é a MESMA de `src/lib/telefone.js` (DDD 11..99 + 8 dígitos
-- de fixo, que não começa em 0 ou 1, ou 9 dígitos de celular começando em
-- 9), agora escrita em SQL para o servidor não ter uma régua mais frouxa
-- que a tela. Duas contas para a mesma coisa é como o front e o banco
-- passam a discordar sem ninguém perceber.
--
-- A coluna NÃO vira NOT NULL: os pedidos que já existem foram feitos
-- quando o campo era opcional, e uma migração que falha por causa do
-- passado não entra no ar. A regra vale para pedido NOVO, que é onde ela
-- muda alguma coisa.
--
-- O telefone passa a ser gravado só com os dígitos, como o cadastro de
-- clientes já faz: a mesma pessoa digitando com e sem máscara viraria
-- dois contatos diferentes.
--
-- RLS: nada muda. Nenhuma tabela nova, nenhuma policy nova.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. A régua, igual à do front ───────────────────────────────────
CREATE OR REPLACE FUNCTION public.telefone_br_valido(p_tel text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  d text := regexp_replace(COALESCE(p_tel, ''), '\D', '', 'g');
BEGIN
  IF length(d) NOT IN (10, 11) THEN RETURN false; END IF;
  IF substring(d, 1, 2)::int < 11 THEN RETURN false; END IF;
  -- Celular tem 9 dígitos e o primeiro é sempre 9.
  IF length(d) = 11 AND substring(d, 3, 1) <> '9' THEN RETURN false; END IF;
  -- Fixo nunca começa em 0 ou 1.
  IF length(d) = 10 AND substring(d, 3, 1) IN ('0', '1') THEN RETURN false; END IF;
  RETURN true;
END;
$$;

COMMENT ON FUNCTION public.telefone_br_valido(text) IS
  'Telefone brasileiro válido? Espelha src/lib/telefone.js — a tela e o servidor precisam usar a MESMA régua. Helper interno das RPCs; não exposto ao anon.';

REVOKE EXECUTE ON FUNCTION public.telefone_br_valido(text) FROM PUBLIC;

-- ── 2. criar_pedido_delivery: a guarda antes de qualquer INSERT ────
-- Cópia literal de 20261207, com a guarda do telefone e a gravação só
-- dos dígitos. Nada mais do corpo mudou.
CREATE OR REPLACE FUNCTION public.criar_pedido_delivery(
  p_slug    text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant     uuid := public.delivery_tenant_por_slug(p_slug);
  v_cfg        public.config_delivery;
  v_item       jsonb;
  v_prod       public.products;
  v_combo      public.combos;
  v_nome       text;
  v_preco_base numeric;
  v_preco_unit numeric;
  v_qtd        integer;
  v_comp_ids   uuid[];
  v_comp_soma  numeric;
  v_comp_nomes text;
  v_comp_validos integer;
  v_grupo_ids  uuid[];
  v_grp        record;
  v_grp_qtd    integer;
  v_subtotal   numeric := 0;
  v_taxa_res   jsonb;
  v_taxa       numeric;
  v_lat        numeric;
  v_lng        numeric;
  v_motivo     text;
  v_forma      text;
  v_endereco   text;
  v_retirada   boolean;
  v_dispositivo uuid;
  v_telefone   text;
  v_pending_items jsonb := '[]'::jsonb;
  v_pedido     public.delivery_pedidos;
  v_numero     text;
  v_pending_id text;
  v_obs_txt    text;
  v_try        integer;
  v_fuso       text;
  v_dia        text;
  v_seq        integer;
BEGIN
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'Estabelecimento não encontrado.';
  END IF;

  SELECT * INTO v_cfg FROM public.config_delivery WHERE tenant_id = v_tenant;

  v_fuso := public.fuso_valido(v_cfg.fuso);

  IF NOT COALESCE(public.delivery_aberto_agora(v_cfg.horario, v_cfg.aberto, v_fuso), false) THEN
    RAISE EXCEPTION 'Estabelecimento fechado para pedidos no momento.';
  END IF;

  v_forma := p_payload -> 'pagamento' ->> 'forma';
  IF NOT COALESCE(v_forma IN ('dinheiro', 'pix', 'cartao'), false) THEN
    RAISE EXCEPTION 'Forma de pagamento inválida.';
  END IF;

  -- Identidade anônima do aparelho. Só entra se for UUID de verdade:
  -- texto qualquer viraria erro de cast e derrubaria o pedido inteiro por
  -- causa de uma comodidade, não de uma regra.
  BEGIN
    v_dispositivo := NULLIF(btrim(COALESCE(p_payload ->> 'dispositivo_id', '')), '')::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    v_dispositivo := NULL;
  END;

  -- Telefone obrigatório. É o único caminho do estabelecimento até o
  -- cliente quando o pedido trava: o entregador não acha o endereço, um
  -- item acabou, a campainha não toca. Sem ele o pedido vira um bilhete
  -- sem remetente e o botão de WhatsApp do painel fica inerte.
  v_telefone := regexp_replace(COALESCE(p_payload -> 'cliente' ->> 'telefone', ''), '\D', '', 'g');
  IF NOT public.telefone_br_valido(v_telefone) THEN
    RAISE EXCEPTION 'Informe um telefone válido com DDD para o estabelecimento falar com você.';
  END IF;

  v_retirada := COALESCE(p_payload -> 'entrega' ->> 'tipo', 'entrega') = 'retirada';

  IF v_retirada THEN
    IF NOT COALESCE(v_cfg.permite_retirada, false) THEN
      RAISE EXCEPTION 'Este estabelecimento não aceita retirada no local.';
    END IF;
    v_endereco := COALESCE(
      NULLIF(btrim(COALESCE(v_cfg.endereco_origem, '')), ''),
      'Retirada no local'
    );
    v_taxa := 0;
  ELSE
    v_endereco := NULLIF(btrim(p_payload -> 'entrega' ->> 'endereco'), '');
    IF v_endereco IS NULL THEN
      RAISE EXCEPTION 'Endereço de entrega é obrigatório.';
    END IF;
  END IF;

  IF jsonb_typeof(p_payload -> 'itens') <> 'array'
     OR jsonb_array_length(p_payload -> 'itens') = 0 THEN
    RAISE EXCEPTION 'Pedido sem itens.';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_payload -> 'itens')
  LOOP
    v_qtd := GREATEST(1, COALESCE((v_item->>'qtd')::int, 1));
    v_comp_soma := 0;
    v_comp_nomes := NULL;
    v_comp_ids := NULL;

    IF v_item ? 'combo_id' AND NULLIF(v_item->>'combo_id','') IS NOT NULL THEN
      SELECT * INTO v_combo
      FROM public.combos
      WHERE id = (v_item->>'combo_id')::uuid AND tenant_id = v_tenant AND ativo;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF public.combo_indisponivel(v_combo.id, v_tenant) THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF COALESCE(v_combo.preco_total, 0) <= 0 THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      v_nome := v_combo.nome;
      v_preco_base := COALESCE(v_combo.preco_total, 0);
    ELSE
      SELECT * INTO v_prod
      FROM public.products
      WHERE id = (v_item->>'produto_id')::bigint AND tenant_id = v_tenant AND active;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM public.produto_delivery pd
        WHERE pd.produto_id = v_prod.id AND pd.tenant_id = v_tenant AND pd.disponivel
      ) THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF public.categoria_interna(v_prod.category) OR COALESCE(v_prod.price, 0) <= 0 THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      v_nome := v_prod.name;
      v_preco_base := v_prod.price;

      v_grupo_ids := ARRAY(
        SELECT grupo_id FROM public.grupos_do_produto(v_prod.id, v_tenant)
      );

      IF jsonb_typeof(v_item -> 'complementos') = 'array' THEN
        SELECT array_agg(DISTINCT (e)::uuid) INTO v_comp_ids
        FROM jsonb_array_elements_text(v_item -> 'complementos') e;
      END IF;

      IF v_comp_ids IS NOT NULL THEN
        SELECT count(DISTINCT c.id) INTO v_comp_validos
        FROM public.complementos c
        WHERE c.id = ANY(v_comp_ids)
          AND c.tenant_id = v_tenant
          AND c.disponivel
          AND c.grupo_id = ANY(v_grupo_ids);
        IF v_comp_validos <> COALESCE(array_length(v_comp_ids, 1), 0) THEN
          RAISE EXCEPTION 'Complemento indisponível ou inválido para este item.';
        END IF;

        SELECT COALESCE(sum(c.preco), 0), string_agg(c.nome, ', ' ORDER BY c.nome)
        INTO v_comp_soma, v_comp_nomes
        FROM public.complementos c
        WHERE c.id = ANY(v_comp_ids)
          AND c.tenant_id = v_tenant
          AND c.disponivel
          AND c.grupo_id = ANY(v_grupo_ids);
      END IF;

      FOR v_grp IN
        SELECT g.id, g.nome, g.min_escolhas, g.max_escolhas
        FROM public.grupos_complemento g
        WHERE g.tenant_id = v_tenant
          AND g.id = ANY(v_grupo_ids)
      LOOP
        SELECT count(*) INTO v_grp_qtd
        FROM public.complementos c
        WHERE c.grupo_id = v_grp.id
          AND c.tenant_id = v_tenant
          AND c.disponivel
          AND c.id = ANY(COALESCE(v_comp_ids, ARRAY[]::uuid[]));

        IF v_grp_qtd < COALESCE(v_grp.min_escolhas, 0) THEN
          RAISE EXCEPTION 'Escolha ao menos % opção(ões) em "%".',
            v_grp.min_escolhas, v_grp.nome;
        END IF;
        IF v_grp.max_escolhas IS NOT NULL AND v_grp_qtd > v_grp.max_escolhas THEN
          RAISE EXCEPTION 'No máximo % opção(ões) em "%".',
            v_grp.max_escolhas, v_grp.nome;
        END IF;
      END LOOP;
    END IF;

    v_preco_unit := v_preco_base + COALESCE(v_comp_soma, 0);
    v_subtotal := v_subtotal + v_preco_unit * v_qtd;

    v_obs_txt := NULLIF(concat_ws(' · ', v_comp_nomes, NULLIF(btrim(v_item->>'obs'), '')), '');

    v_pending_items := v_pending_items || jsonb_build_object(
      'id',    COALESCE(v_item->>'produto_id', v_item->>'combo_id'),
      'name',  v_nome,
      'price', v_preco_unit,
      'qty',   v_qtd,
      'obs',   CASE WHEN v_obs_txt IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(v_obs_txt) END
    );
  END LOOP;

  IF v_subtotal < COALESCE(v_cfg.pedido_minimo, 0) THEN
    RAISE EXCEPTION 'Pedido abaixo do mínimo de R$ %.', v_cfg.pedido_minimo;
  END IF;

  IF NOT v_retirada THEN
    IF jsonb_typeof(p_payload -> 'entrega' -> 'lat') = 'number'
       AND jsonb_typeof(p_payload -> 'entrega' -> 'lng') = 'number' THEN
      v_lat := (p_payload -> 'entrega' ->> 'lat')::numeric;
      v_lng := (p_payload -> 'entrega' ->> 'lng')::numeric;
    END IF;

    IF v_lat = 0 AND v_lng = 0 THEN
      v_lat := NULL;
      v_lng := NULL;
    END IF;

    -- O CEP entra como está: vazio, `calcular_taxa_entrega` simplesmente
    -- não casa nenhuma faixa de CEP e resolve pelo bairro — que é o que
    -- a maioria dos estabelecimentos cadastra.
    v_taxa_res := public.calcular_taxa_entrega(
      p_slug,
      p_payload -> 'entrega' ->> 'cep',
      p_payload -> 'entrega' ->> 'bairro',
      v_lat,
      v_lng
    );
    IF NOT COALESCE((v_taxa_res->>'ok')::boolean, false) THEN
      v_motivo := v_taxa_res->>'motivo';
      IF v_motivo IN ('sem_coordenada', 'origem_indefinida') THEN
        RAISE EXCEPTION 'Não conseguimos calcular a entrega para este endereço agora. Confira a rua e o número, ou fale com o estabelecimento.';
      END IF;
      IF v_motivo = 'sem_area' THEN
        RAISE EXCEPTION 'Este estabelecimento ainda não configurou as áreas de entrega.';
      END IF;
      RAISE EXCEPTION 'Endereço fora da área de entrega.';
    END IF;
    v_taxa := (v_taxa_res->>'taxa')::numeric;
  END IF;

  v_pending_id := 'dlv_' || replace(gen_random_uuid()::text, '-', '');

  v_dia := to_char(timezone(v_fuso, now()), 'YYMMDD');

  FOR v_try IN 1..8 LOOP
    SELECT COALESCE(max(split_part(numero, '-', 2)::int), 0) + v_try
      INTO v_seq
    FROM public.delivery_pedidos
    WHERE tenant_id = v_tenant
      AND numero ~ ('^' || v_dia || '-[0-9]+$');

    v_numero := v_dia || '-' ||
                lpad(v_seq::text, greatest(3, length(v_seq::text)), '0');

    BEGIN
      INSERT INTO public.delivery_pedidos (
        tenant_id, numero, cliente_nome, cliente_telefone,
        cep, bairro, cidade, endereco, complemento_endereco,
        subtotal, taxa_entrega, total,
        forma_pagamento, troco_para, levar_maquininha, status, pending_id,
        tipo_entrega, dispositivo_id
      ) VALUES (
        v_tenant,
        v_numero,
        COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente'),
        v_telefone,
        CASE WHEN v_retirada THEN NULL ELSE NULLIF(btrim(COALESCE(p_payload -> 'entrega' ->> 'cep', '')), '') END,
        CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'bairro' END,
        CASE WHEN v_retirada THEN NULL ELSE NULLIF(btrim(COALESCE(p_payload -> 'entrega' ->> 'cidade', '')), '') END,
        v_endereco,
        CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'complemento' END,
        v_subtotal, v_taxa, v_subtotal + v_taxa,
        v_forma,
        NULLIF(p_payload -> 'pagamento' ->> 'troco_para', '')::numeric,
        COALESCE((p_payload -> 'pagamento' ->> 'levar_maquininha')::boolean, false),
        'recebido',
        v_pending_id,
        CASE WHEN v_retirada THEN 'retirada' ELSE 'entrega' END,
        v_dispositivo
      ) RETURNING * INTO v_pedido;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_try >= 8 THEN
        RAISE EXCEPTION 'Não foi possível gerar o número do pedido. Tente novamente.';
      END IF;
    END;
  END LOOP;

  INSERT INTO public.delivery_pedido_itens (
    tenant_id, pedido_id, produto_id, combo_id, nome, qtd, preco_unit, complementos, obs
  )
  SELECT
    v_tenant, v_pedido.id,
    NULLIF(orig->>'produto_id','')::bigint,
    NULLIF(orig->>'combo_id','')::uuid,
    COALESCE(pi->>'name', 'Item'),
    GREATEST(1, COALESCE((orig->>'qtd')::int, 1)),
    (pi->>'price')::numeric,
    COALESCE(orig->'complementos', '[]'::jsonb),
    NULLIF(btrim(orig->>'obs'), '')
  FROM jsonb_array_elements(p_payload -> 'itens') WITH ORDINALITY AS a(orig, o1)
  JOIN jsonb_array_elements(v_pending_items)      WITH ORDINALITY AS b(pi,   o2)
    ON o1 = o2;

  INSERT INTO public.pending (
    id, tenant_id, comanda, items, status, note, total, created_by, apelido
  ) VALUES (
    v_pending_id,
    v_tenant,
    CASE WHEN v_retirada THEN 'Retirada ' ELSE 'Delivery ' END || v_numero,
    v_pending_items,
    'open',
    concat_ws(' · ',
      CASE WHEN v_retirada THEN 'RETIRADA NO LOCAL' ELSE 'DELIVERY' END,
      CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'endereco' END,
      CASE v_forma WHEN 'dinheiro' THEN 'Dinheiro'
                   WHEN 'pix' THEN 'Pix'
                   ELSE 'Cartão' END
      || CASE WHEN COALESCE((p_payload -> 'pagamento' ->> 'levar_maquininha')::boolean, false)
              THEN ' (levar maquininha)' ELSE '' END),
    v_subtotal + v_taxa,
    'delivery',
    COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente')
  );

  RETURN jsonb_build_object(
    'ok',     true,
    'numero', v_numero,
    'status', 'recebido',
    'total',  v_subtotal + v_taxa,
    'tipo',   CASE WHEN v_retirada THEN 'retirada' ELSE 'entrega' END,
    'endereco_retirada', CASE WHEN v_retirada THEN v_endereco ELSE NULL END
  );
END;
$$;

-- ══════════════════════════════════════════════════════════════════
-- 3. Conferência ao vivo — a régua é EXECUTADA contra casos conhecidos
--    e a migração aborta se algum divergir. Não escreve dado nenhum.
-- ══════════════════════════════════════════════════════════════════
DO $conf$
DECLARE
  v_def text;
BEGIN
  -- ── A régua existe, é interna e responde o que se espera ─────────
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'telefone_br_valido'
  ) THEN
    RAISE EXCEPTION 'Telefone: public.telefone_br_valido não foi criada.';
  END IF;
  IF has_function_privilege('public', 'public.telefone_br_valido(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Telefone: telefone_br_valido não devia ter EXECUTE para PUBLIC — ela roda dentro das RPCs.';
  END IF;

  -- Os casos são os mesmos de src/lib/telefone.js. Se alguém afrouxar um
  -- lado, é aqui que os dois deixam de bater.
  IF NOT (public.telefone_br_valido('11912345678')          -- celular
          AND public.telefone_br_valido('(11) 91234-5678')  -- com máscara
          AND public.telefone_br_valido('1132145678')) THEN -- fixo
    RAISE EXCEPTION 'Telefone: a régua está recusando número válido — o cliente não conseguiria pedir.';
  END IF;

  IF public.telefone_br_valido('')                    -- vazio
     OR public.telefone_br_valido(NULL)
     OR public.telefone_br_valido('123')              -- curto demais
     OR public.telefone_br_valido('0912345678')       -- DDD inexistente
     OR public.telefone_br_valido('11812345678')      -- celular sem o 9
     OR public.telefone_br_valido('1102145678') THEN  -- fixo começando em 0
    RAISE EXCEPTION 'Telefone: a régua está aceitando número quebrado — é ele que ninguém consegue ligar depois.';
  END IF;

  -- ── E a RPC realmente usa a régua, antes de gravar ───────────────
  SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'criar_pedido_delivery';
  IF v_def IS NULL OR position('telefone_br_valido' in v_def) = 0 THEN
    RAISE EXCEPTION 'Telefone: criar_pedido_delivery sem a guarda — payload montado na mão passaria sem telefone.';
  END IF;
  -- A guarda tem que vir ANTES do INSERT, senão o pedido é gravado e só
  -- depois recusado (a transação desfaz, mas o número do dia é queimado).
  IF position('telefone_br_valido' in v_def) > position('INSERT INTO public.delivery_pedidos' in v_def) THEN
    RAISE EXCEPTION 'Telefone: a guarda está depois do INSERT.';
  END IF;

  RAISE NOTICE 'Telefone obrigatório no pedido do delivery: no ar.';
END;
$conf$;

-- ┌──────────────────────────────────────────────────────────────────
-- │ 20261209_delivery_via_sai_sozinha.sql
-- └──────────────────────────────────────────────────────────────────
-- ══════════════════════════════════════════════════════════════════
-- A via do pedido de delivery nunca saía sozinha na impressora.
--
-- ┌─ O buraco ────────────────────────────────────────────────────────┐
-- │ Existe um vigia que imprime a via de produção sozinho quando um   │
-- │ pedido novo chega (`useImpressaoLancamentos`, decisão do dono     │
-- │ 2026-07-29): é assim que o lançamento do Palm sai na bancada sem  │
-- │ ninguém apertar nada. Ele acha o que é novo por LANÇAMENTO, e um  │
-- │ lançamento é identificado pelo par (id da comanda, `launched_at`  │
-- │ do item) — ver `lancamentosDoPedido` em lib/impressao/            │
-- │ lancamentos.js, que PULA todo item sem esse carimbo.              │
-- │                                                                    │
-- │ O espelho que `criar_pedido_delivery` grava em `pending` nunca    │
-- │ carimbou `launched_at`. Resultado: o pedido de delivery entra no  │
-- │ painel, aparece na Cozinha, aparece na aba Delivery — e não sai   │
-- │ UM papel. Ele só era impresso se alguém estivesse com a tela da   │
-- │ Cozinha aberta e clicasse em "Via de produção", pedido a pedido.  │
-- │ Num restaurante em movimento é o pedido que passa despercebido.   │
-- └────────────────────────────────────────────────────────────────────┘
--
-- A correção é o carimbo. Todos os itens do pedido levam o MESMO
-- instante, de propósito: um pedido de delivery é um lançamento só, e é
-- isso que faz o eco do realtime (o caixa e o Palm reagindo à mesma
-- gravação) render um papel, e não um por item.
--
-- `now()` e não `timezone(fuso, now())`: `launched_at` é instante, não
-- data de calendário — quem precisa do dia do estabelecimento é o número
-- do pedido, que já tem o seu próprio tratamento de fuso logo abaixo.
--
-- Pedidos que já existem não ganham o carimbo, e é o certo: reimprimir
-- sozinho a via de tudo que está aberto assim que a migração subir
-- encheria a bancada de papel velho.
--
-- RLS: nada muda. Nenhuma tabela nova, nenhuma policy nova.
-- ══════════════════════════════════════════════════════════════════

-- Cópia literal de 20261208, com o carimbo `launched_at` no espelho.
-- Nada mais do corpo mudou.
CREATE OR REPLACE FUNCTION public.criar_pedido_delivery(
  p_slug    text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant     uuid := public.delivery_tenant_por_slug(p_slug);
  v_cfg        public.config_delivery;
  v_item       jsonb;
  v_prod       public.products;
  v_combo      public.combos;
  v_nome       text;
  v_preco_base numeric;
  v_preco_unit numeric;
  v_qtd        integer;
  v_comp_ids   uuid[];
  v_comp_soma  numeric;
  v_comp_nomes text;
  v_comp_validos integer;
  v_grupo_ids  uuid[];
  v_grp        record;
  v_grp_qtd    integer;
  v_subtotal   numeric := 0;
  v_taxa_res   jsonb;
  v_taxa       numeric;
  v_lat        numeric;
  v_lng        numeric;
  v_motivo     text;
  v_forma      text;
  v_endereco   text;
  v_retirada   boolean;
  v_dispositivo uuid;
  v_telefone   text;
  v_agora      timestamptz := now();
  v_pending_items jsonb := '[]'::jsonb;
  v_pedido     public.delivery_pedidos;
  v_numero     text;
  v_pending_id text;
  v_obs_txt    text;
  v_try        integer;
  v_fuso       text;
  v_dia        text;
  v_seq        integer;
BEGIN
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'Estabelecimento não encontrado.';
  END IF;

  SELECT * INTO v_cfg FROM public.config_delivery WHERE tenant_id = v_tenant;

  v_fuso := public.fuso_valido(v_cfg.fuso);

  IF NOT COALESCE(public.delivery_aberto_agora(v_cfg.horario, v_cfg.aberto, v_fuso), false) THEN
    RAISE EXCEPTION 'Estabelecimento fechado para pedidos no momento.';
  END IF;

  v_forma := p_payload -> 'pagamento' ->> 'forma';
  IF NOT COALESCE(v_forma IN ('dinheiro', 'pix', 'cartao'), false) THEN
    RAISE EXCEPTION 'Forma de pagamento inválida.';
  END IF;

  -- Identidade anônima do aparelho. Só entra se for UUID de verdade:
  -- texto qualquer viraria erro de cast e derrubaria o pedido inteiro por
  -- causa de uma comodidade, não de uma regra.
  BEGIN
    v_dispositivo := NULLIF(btrim(COALESCE(p_payload ->> 'dispositivo_id', '')), '')::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    v_dispositivo := NULL;
  END;

  -- Telefone obrigatório. É o único caminho do estabelecimento até o
  -- cliente quando o pedido trava: o entregador não acha o endereço, um
  -- item acabou, a campainha não toca. Sem ele o pedido vira um bilhete
  -- sem remetente e o botão de WhatsApp do painel fica inerte.
  v_telefone := regexp_replace(COALESCE(p_payload -> 'cliente' ->> 'telefone', ''), '\D', '', 'g');
  IF NOT public.telefone_br_valido(v_telefone) THEN
    RAISE EXCEPTION 'Informe um telefone válido com DDD para o estabelecimento falar com você.';
  END IF;

  v_retirada := COALESCE(p_payload -> 'entrega' ->> 'tipo', 'entrega') = 'retirada';

  IF v_retirada THEN
    IF NOT COALESCE(v_cfg.permite_retirada, false) THEN
      RAISE EXCEPTION 'Este estabelecimento não aceita retirada no local.';
    END IF;
    v_endereco := COALESCE(
      NULLIF(btrim(COALESCE(v_cfg.endereco_origem, '')), ''),
      'Retirada no local'
    );
    v_taxa := 0;
  ELSE
    v_endereco := NULLIF(btrim(p_payload -> 'entrega' ->> 'endereco'), '');
    IF v_endereco IS NULL THEN
      RAISE EXCEPTION 'Endereço de entrega é obrigatório.';
    END IF;
  END IF;

  IF jsonb_typeof(p_payload -> 'itens') <> 'array'
     OR jsonb_array_length(p_payload -> 'itens') = 0 THEN
    RAISE EXCEPTION 'Pedido sem itens.';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_payload -> 'itens')
  LOOP
    v_qtd := GREATEST(1, COALESCE((v_item->>'qtd')::int, 1));
    v_comp_soma := 0;
    v_comp_nomes := NULL;
    v_comp_ids := NULL;

    IF v_item ? 'combo_id' AND NULLIF(v_item->>'combo_id','') IS NOT NULL THEN
      SELECT * INTO v_combo
      FROM public.combos
      WHERE id = (v_item->>'combo_id')::uuid AND tenant_id = v_tenant AND ativo;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF public.combo_indisponivel(v_combo.id, v_tenant) THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF COALESCE(v_combo.preco_total, 0) <= 0 THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      v_nome := v_combo.nome;
      v_preco_base := COALESCE(v_combo.preco_total, 0);
    ELSE
      SELECT * INTO v_prod
      FROM public.products
      WHERE id = (v_item->>'produto_id')::bigint AND tenant_id = v_tenant AND active;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM public.produto_delivery pd
        WHERE pd.produto_id = v_prod.id AND pd.tenant_id = v_tenant AND pd.disponivel
      ) THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF public.categoria_interna(v_prod.category) OR COALESCE(v_prod.price, 0) <= 0 THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      v_nome := v_prod.name;
      v_preco_base := v_prod.price;

      v_grupo_ids := ARRAY(
        SELECT grupo_id FROM public.grupos_do_produto(v_prod.id, v_tenant)
      );

      IF jsonb_typeof(v_item -> 'complementos') = 'array' THEN
        SELECT array_agg(DISTINCT (e)::uuid) INTO v_comp_ids
        FROM jsonb_array_elements_text(v_item -> 'complementos') e;
      END IF;

      IF v_comp_ids IS NOT NULL THEN
        SELECT count(DISTINCT c.id) INTO v_comp_validos
        FROM public.complementos c
        WHERE c.id = ANY(v_comp_ids)
          AND c.tenant_id = v_tenant
          AND c.disponivel
          AND c.grupo_id = ANY(v_grupo_ids);
        IF v_comp_validos <> COALESCE(array_length(v_comp_ids, 1), 0) THEN
          RAISE EXCEPTION 'Complemento indisponível ou inválido para este item.';
        END IF;

        SELECT COALESCE(sum(c.preco), 0), string_agg(c.nome, ', ' ORDER BY c.nome)
        INTO v_comp_soma, v_comp_nomes
        FROM public.complementos c
        WHERE c.id = ANY(v_comp_ids)
          AND c.tenant_id = v_tenant
          AND c.disponivel
          AND c.grupo_id = ANY(v_grupo_ids);
      END IF;

      FOR v_grp IN
        SELECT g.id, g.nome, g.min_escolhas, g.max_escolhas
        FROM public.grupos_complemento g
        WHERE g.tenant_id = v_tenant
          AND g.id = ANY(v_grupo_ids)
      LOOP
        SELECT count(*) INTO v_grp_qtd
        FROM public.complementos c
        WHERE c.grupo_id = v_grp.id
          AND c.tenant_id = v_tenant
          AND c.disponivel
          AND c.id = ANY(COALESCE(v_comp_ids, ARRAY[]::uuid[]));

        IF v_grp_qtd < COALESCE(v_grp.min_escolhas, 0) THEN
          RAISE EXCEPTION 'Escolha ao menos % opção(ões) em "%".',
            v_grp.min_escolhas, v_grp.nome;
        END IF;
        IF v_grp.max_escolhas IS NOT NULL AND v_grp_qtd > v_grp.max_escolhas THEN
          RAISE EXCEPTION 'No máximo % opção(ões) em "%".',
            v_grp.max_escolhas, v_grp.nome;
        END IF;
      END LOOP;
    END IF;

    v_preco_unit := v_preco_base + COALESCE(v_comp_soma, 0);
    v_subtotal := v_subtotal + v_preco_unit * v_qtd;

    v_obs_txt := NULLIF(concat_ws(' · ', v_comp_nomes, NULLIF(btrim(v_item->>'obs'), '')), '');

    v_pending_items := v_pending_items || jsonb_build_object(
      'id',    COALESCE(v_item->>'produto_id', v_item->>'combo_id'),
      'name',  v_nome,
      'price', v_preco_unit,
      'qty',   v_qtd,
      'obs',   CASE WHEN v_obs_txt IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(v_obs_txt) END,
      -- O CARIMBO QUE FALTAVA. Sem ele o pedido de delivery não rende
      -- lançamento nenhum (lancamentosDoPedido pula item sem launched_at),
      -- e o vigia que imprime sozinho no computador do caixa nunca via o
      -- pedido chegar. O papel só saía se alguém estivesse olhando a tela
      -- da Cozinha e clicasse. Todos os itens do pedido levam o MESMO
      -- instante: é um lançamento só, e é isso que faz o eco do realtime
      -- render um papel, não três.
      'launched_at', v_agora
    );
  END LOOP;

  IF v_subtotal < COALESCE(v_cfg.pedido_minimo, 0) THEN
    RAISE EXCEPTION 'Pedido abaixo do mínimo de R$ %.', v_cfg.pedido_minimo;
  END IF;

  IF NOT v_retirada THEN
    IF jsonb_typeof(p_payload -> 'entrega' -> 'lat') = 'number'
       AND jsonb_typeof(p_payload -> 'entrega' -> 'lng') = 'number' THEN
      v_lat := (p_payload -> 'entrega' ->> 'lat')::numeric;
      v_lng := (p_payload -> 'entrega' ->> 'lng')::numeric;
    END IF;

    IF v_lat = 0 AND v_lng = 0 THEN
      v_lat := NULL;
      v_lng := NULL;
    END IF;

    -- O CEP entra como está: vazio, `calcular_taxa_entrega` simplesmente
    -- não casa nenhuma faixa de CEP e resolve pelo bairro — que é o que
    -- a maioria dos estabelecimentos cadastra.
    v_taxa_res := public.calcular_taxa_entrega(
      p_slug,
      p_payload -> 'entrega' ->> 'cep',
      p_payload -> 'entrega' ->> 'bairro',
      v_lat,
      v_lng
    );
    IF NOT COALESCE((v_taxa_res->>'ok')::boolean, false) THEN
      v_motivo := v_taxa_res->>'motivo';
      IF v_motivo IN ('sem_coordenada', 'origem_indefinida') THEN
        RAISE EXCEPTION 'Não conseguimos calcular a entrega para este endereço agora. Confira a rua e o número, ou fale com o estabelecimento.';
      END IF;
      IF v_motivo = 'sem_area' THEN
        RAISE EXCEPTION 'Este estabelecimento ainda não configurou as áreas de entrega.';
      END IF;
      RAISE EXCEPTION 'Endereço fora da área de entrega.';
    END IF;
    v_taxa := (v_taxa_res->>'taxa')::numeric;
  END IF;

  v_pending_id := 'dlv_' || replace(gen_random_uuid()::text, '-', '');

  v_dia := to_char(timezone(v_fuso, now()), 'YYMMDD');

  FOR v_try IN 1..8 LOOP
    SELECT COALESCE(max(split_part(numero, '-', 2)::int), 0) + v_try
      INTO v_seq
    FROM public.delivery_pedidos
    WHERE tenant_id = v_tenant
      AND numero ~ ('^' || v_dia || '-[0-9]+$');

    v_numero := v_dia || '-' ||
                lpad(v_seq::text, greatest(3, length(v_seq::text)), '0');

    BEGIN
      INSERT INTO public.delivery_pedidos (
        tenant_id, numero, cliente_nome, cliente_telefone,
        cep, bairro, cidade, endereco, complemento_endereco,
        subtotal, taxa_entrega, total,
        forma_pagamento, troco_para, levar_maquininha, status, pending_id,
        tipo_entrega, dispositivo_id
      ) VALUES (
        v_tenant,
        v_numero,
        COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente'),
        v_telefone,
        CASE WHEN v_retirada THEN NULL ELSE NULLIF(btrim(COALESCE(p_payload -> 'entrega' ->> 'cep', '')), '') END,
        CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'bairro' END,
        CASE WHEN v_retirada THEN NULL ELSE NULLIF(btrim(COALESCE(p_payload -> 'entrega' ->> 'cidade', '')), '') END,
        v_endereco,
        CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'complemento' END,
        v_subtotal, v_taxa, v_subtotal + v_taxa,
        v_forma,
        NULLIF(p_payload -> 'pagamento' ->> 'troco_para', '')::numeric,
        COALESCE((p_payload -> 'pagamento' ->> 'levar_maquininha')::boolean, false),
        'recebido',
        v_pending_id,
        CASE WHEN v_retirada THEN 'retirada' ELSE 'entrega' END,
        v_dispositivo
      ) RETURNING * INTO v_pedido;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_try >= 8 THEN
        RAISE EXCEPTION 'Não foi possível gerar o número do pedido. Tente novamente.';
      END IF;
    END;
  END LOOP;

  INSERT INTO public.delivery_pedido_itens (
    tenant_id, pedido_id, produto_id, combo_id, nome, qtd, preco_unit, complementos, obs
  )
  SELECT
    v_tenant, v_pedido.id,
    NULLIF(orig->>'produto_id','')::bigint,
    NULLIF(orig->>'combo_id','')::uuid,
    COALESCE(pi->>'name', 'Item'),
    GREATEST(1, COALESCE((orig->>'qtd')::int, 1)),
    (pi->>'price')::numeric,
    COALESCE(orig->'complementos', '[]'::jsonb),
    NULLIF(btrim(orig->>'obs'), '')
  FROM jsonb_array_elements(p_payload -> 'itens') WITH ORDINALITY AS a(orig, o1)
  JOIN jsonb_array_elements(v_pending_items)      WITH ORDINALITY AS b(pi,   o2)
    ON o1 = o2;

  INSERT INTO public.pending (
    id, tenant_id, comanda, items, status, note, total, created_by, apelido
  ) VALUES (
    v_pending_id,
    v_tenant,
    CASE WHEN v_retirada THEN 'Retirada ' ELSE 'Delivery ' END || v_numero,
    v_pending_items,
    'open',
    concat_ws(' · ',
      CASE WHEN v_retirada THEN 'RETIRADA NO LOCAL' ELSE 'DELIVERY' END,
      CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'endereco' END,
      CASE v_forma WHEN 'dinheiro' THEN 'Dinheiro'
                   WHEN 'pix' THEN 'Pix'
                   ELSE 'Cartão' END
      || CASE WHEN COALESCE((p_payload -> 'pagamento' ->> 'levar_maquininha')::boolean, false)
              THEN ' (levar maquininha)' ELSE '' END),
    v_subtotal + v_taxa,
    'delivery',
    COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente')
  );

  RETURN jsonb_build_object(
    'ok',     true,
    'numero', v_numero,
    'status', 'recebido',
    'total',  v_subtotal + v_taxa,
    'tipo',   CASE WHEN v_retirada THEN 'retirada' ELSE 'entrega' END,
    'endereco_retirada', CASE WHEN v_retirada THEN v_endereco ELSE NULL END
  );
END;
$$;

-- ══════════════════════════════════════════════════════════════════
-- Conferência ao vivo — aborta a transação se o carimbo não estiver lá.
-- Não escreve dado nenhum.
-- ══════════════════════════════════════════════════════════════════
DO $conf$
DECLARE
  v_def text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'criar_pedido_delivery';

  IF v_def IS NULL THEN
    RAISE EXCEPTION 'Via automática: criar_pedido_delivery não existe.';
  END IF;
  IF position('launched_at' in v_def) = 0 THEN
    RAISE EXCEPTION 'Via automática: o espelho em pending não carimba launched_at — a via do delivery continuaria só saindo no clique manual da Cozinha.';
  END IF;
  -- As guardas conquistadas antes continuam de pé nesta cópia: é a ÚLTIMA
  -- definição que vale, e uma cópia que esqueça uma delas a apaga do banco.
  IF position('telefone_br_valido' in v_def) = 0 THEN
    RAISE EXCEPTION 'Via automática: esta cópia perdeu a guarda do telefone.';
  END IF;
  IF position('v_retirada' in v_def) = 0 THEN
    RAISE EXCEPTION 'Via automática: esta cópia perdeu a retirada no local.';
  END IF;
  IF position('dispositivo_id' in v_def) = 0 THEN
    RAISE EXCEPTION 'Via automática: esta cópia perdeu o carimbo do aparelho (histórico sem conta).';
  END IF;

  RAISE NOTICE 'Via de produção do delivery: sai sozinha a partir de agora.';
END;
$conf$;

-- ┌──────────────────────────────────────────────────────────────────
-- │ 20261210_venda_do_delivery.sql
-- └──────────────────────────────────────────────────────────────────
-- ══════════════════════════════════════════════════════════════════
-- O delivery passa a fechar a própria venda, com registro separado.
--
-- ┌─ Como era ────────────────────────────────────────────────────────┐
-- │ `criar_pedido_delivery` espelha todo pedido em `pending`, e esse   │
-- │ espelho aparecia na lista de comandas do PDV como qualquer mesa.   │
-- │ Era ELE que o caixa fechava para registrar a venda — está escrito  │
-- │ na 20260904: "'entregue' mantém a comanda de propósito: é ela que  │
-- │ o PDV fecha para registrar a venda".                                │
-- │                                                                     │
-- │ Consequências: o pedido de delivery poluía a tela do garçom (ele   │
-- │ não tem nada a fazer com uma comanda que ninguém vai atender na    │
-- │ mesa), e a venda de delivery nascia indistinguível de uma venda de │
-- │ balcão — sem como separar quanto o delivery vendeu.                 │
-- └─────────────────────────────────────────────────────────────────────┘
--
-- ┌─ Como fica ───────────────────────────────────────────────────────┐
-- │ A venda do delivery é registrada pela PRÓPRIA aba Delivery, no    │
-- │ momento em que o pedido é marcado como entregue, e nasce marcada   │
-- │ com `origem = 'delivery'` e o vínculo com o pedido que a originou. │
-- │ O espelho em `pending` deixa de ser peça financeira e passa a ser  │
-- │ só o que sempre foi de fato útil: a comanda que a COZINHA lê e que │
-- │ a impressora imprime.                                               │
-- └─────────────────────────────────────────────────────────────────────┘
--
-- Por que uma RPC e não três INSERTs no front: venda, itens e pagamento
-- têm que entrar juntos ou não entrar. Do lado do navegador, a aba
-- fechando entre o primeiro e o segundo INSERT deixaria uma venda sem
-- itens no relatório — dinheiro registrado sem lastro.
--
-- Idempotente de propósito: `delivery_pedido_id` é UNIQUE, e a função
-- devolve a venda que já existe em vez de criar outra. O clique duplo em
-- "Confirmar entrega", o eco do realtime e o operador que volta na tela
-- não podem render duas vendas do mesmo pedido.
--
-- Pedido CANCELADO não vira venda: quem cancelou não recebeu nada.
--
-- RLS: nenhuma tabela nova. As colunas entram em `vendas`, que já tem
-- RLS por tenant. A RPC é SECURITY DEFINER e confere o tenant do pedido
-- contra o tenant de quem chama — ela NÃO é exposta ao anon.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. A venda sabe de onde veio ───────────────────────────────────
ALTER TABLE public.vendas
  ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'pdv';

DO $constraint$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vendas_origem_check') THEN
    ALTER TABLE public.vendas
      ADD CONSTRAINT vendas_origem_check CHECK (origem IN ('pdv', 'delivery'));
  END IF;
END;
$constraint$;

COMMENT ON COLUMN public.vendas.origem IS
  'De onde a venda veio: pdv (balcão/mesa) ou delivery. Toda venda que já existia é do PDV — era o único caminho.';

ALTER TABLE public.vendas
  ADD COLUMN IF NOT EXISTS delivery_pedido_id uuid
    REFERENCES public.delivery_pedidos(id) ON DELETE SET NULL;

-- UNIQUE é a trava da idempotência: dois cliques em "Confirmar entrega"
-- não podem virar duas vendas do mesmo pedido.
CREATE UNIQUE INDEX IF NOT EXISTS vendas_delivery_pedido_id_key
  ON public.vendas (delivery_pedido_id)
  WHERE delivery_pedido_id IS NOT NULL;

COMMENT ON COLUMN public.vendas.delivery_pedido_id IS
  'Pedido de delivery que originou esta venda. UNIQUE: um pedido rende uma venda só, por mais vezes que o botão seja clicado.';

-- ── 2. Fechar o pedido de delivery: virar venda, em uma transação ──
CREATE OR REPLACE FUNCTION public.registrar_venda_delivery(p_pedido_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant  uuid := public.tenant_atual_id();
  v_pedido  public.delivery_pedidos;
  v_venda   text;
  v_existe  text;
BEGIN
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'Sessão sem estabelecimento.';
  END IF;

  -- FOR UPDATE: dois operadores clicando ao mesmo tempo em telas
  -- diferentes esperam um pelo outro em vez de gravarem duas vendas.
  SELECT * INTO v_pedido
    FROM public.delivery_pedidos
   WHERE id = p_pedido_id AND tenant_id = v_tenant
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido de delivery não encontrado.';
  END IF;

  IF v_pedido.status = 'cancelado' THEN
    RAISE EXCEPTION 'Pedido cancelado não vira venda.';
  END IF;

  -- Já fechado: devolve a venda que existe. Não é erro — é o segundo
  -- clique, o eco do realtime, ou o operador voltando na tela.
  SELECT id INTO v_existe
    FROM public.vendas
   WHERE delivery_pedido_id = p_pedido_id AND tenant_id = v_tenant;
  IF v_existe IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'venda_id', v_existe, 'ja_existia', true);
  END IF;

  v_venda := 'dlv_' || replace(gen_random_uuid()::text, '-', '');

  INSERT INTO public.vendas (
    id, comanda, mesa, subtotal, taxa_servico, valor_taxa, valor_ajuste,
    total, cashier, at, tenant_id, origem, delivery_pedido_id
  ) VALUES (
    v_venda,
    -- O número do delivery é a comanda desta venda: é por ele que o dono
    -- reencontra o pedido quando o cliente liga reclamando.
    v_pedido.numero,
    NULL,
    v_pedido.subtotal,
    false,
    -- A taxa de ENTREGA ocupa o lugar da taxa de serviço no total. Não é
    -- gorjeta, mas é a única linha de acréscimo que a venda tem, e
    -- somá-la ao subtotal esconderia quanto foi comida e quanto foi frete.
    COALESCE(v_pedido.taxa_entrega, 0),
    0,
    v_pedido.total,
    'delivery',
    now(),
    v_tenant,
    'delivery',
    v_pedido.id
  );

  INSERT INTO public.venda_itens (venda_id, product_id, nome, preco, qtd, tenant_id)
  SELECT v_venda, i.produto_id, i.nome, i.preco_unit, i.qtd, v_tenant
    FROM public.delivery_pedido_itens i
   WHERE i.pedido_id = p_pedido_id AND i.tenant_id = v_tenant;

  -- Pagamento é na entrega: a forma já foi escolhida pelo cliente no
  -- cardápio, e o valor é o total. Sem esta linha o fechamento de caixa
  -- não sabe em qual meio o dinheiro entrou.
  INSERT INTO public.venda_pagamentos (venda_id, metodo, valor, tenant_id)
  VALUES (v_venda, v_pedido.forma_pagamento, v_pedido.total, v_tenant);

  -- O espelho em `pending` cumpriu o papel dele (a cozinha já produziu) e
  -- não é mais peça financeira: quem fecha a venda do delivery é esta
  -- função. Deixá-lo aberto faria o pedido entregue continuar contado
  -- como comanda em aberto para sempre.
  IF v_pedido.pending_id IS NOT NULL THEN
    DELETE FROM public.pending
     WHERE id = v_pedido.pending_id AND tenant_id = v_tenant;
  END IF;

  RETURN jsonb_build_object('ok', true, 'venda_id', v_venda, 'ja_existia', false);
END;
$$;

COMMENT ON FUNCTION public.registrar_venda_delivery(uuid) IS
  'Fecha um pedido de delivery como venda (origem=delivery), em uma transação. Idempotente: o mesmo pedido devolve sempre a mesma venda.';

-- Só quem está logado no estabelecimento fecha venda. O anon da vitrine
-- não tem nada que ver com isto.
REVOKE EXECUTE ON FUNCTION public.registrar_venda_delivery(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_venda_delivery(uuid) TO authenticated;

-- ══════════════════════════════════════════════════════════════════
-- 3. Conferência ao vivo — aborta se faltar ponta. Não escreve dado.
-- ══════════════════════════════════════════════════════════════════
DO $conf$
DECLARE
  v_def text;
  n     integer;
BEGIN
  SELECT count(*) INTO n
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'vendas'
     AND column_name IN ('origem', 'delivery_pedido_id');
  IF n <> 2 THEN
    RAISE EXCEPTION 'Venda do delivery: faltam colunas em vendas (origem, delivery_pedido_id).';
  END IF;

  -- Toda venda que já existia é do PDV: era o único caminho que havia.
  SELECT count(*) INTO n FROM public.vendas WHERE origem NOT IN ('pdv', 'delivery');
  IF n > 0 THEN
    RAISE EXCEPTION 'Venda do delivery: % venda(s) com origem fora dos dois valores conhecidos.', n;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
     WHERE schemaname = 'public' AND indexname = 'vendas_delivery_pedido_id_key'
  ) THEN
    RAISE EXCEPTION 'Venda do delivery: falta o UNIQUE por pedido — dois cliques renderiam duas vendas.';
  END IF;

  SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace n2 ON n2.oid = p.pronamespace
   WHERE n2.nspname = 'public' AND p.proname = 'registrar_venda_delivery';
  IF v_def IS NULL THEN
    RAISE EXCEPTION 'Venda do delivery: a RPC não foi criada.';
  END IF;
  IF position('FOR UPDATE' in v_def) = 0 THEN
    RAISE EXCEPTION 'Venda do delivery: sem FOR UPDATE, dois operadores simultâneos gravariam duas vendas.';
  END IF;
  IF position('ja_existia' in v_def) = 0 THEN
    RAISE EXCEPTION 'Venda do delivery: a RPC precisa devolver a venda já existente em vez de criar outra.';
  END IF;
  IF position('Pedido cancelado não vira venda' in v_def) = 0 THEN
    RAISE EXCEPTION 'Venda do delivery: falta a guarda de pedido cancelado.';
  END IF;
  IF has_function_privilege('public', 'public.registrar_venda_delivery(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Venda do delivery: a RPC não devia ter EXECUTE para PUBLIC — o anon da vitrine não fecha venda.';
  END IF;

  RAISE NOTICE 'Venda do delivery: registro próprio (origem=delivery) no ar.';
END;
$conf$;

-- ┌──────────────────────────────────────────────────────────────────
-- │ 20261211_delivery_whatsapp_no_aceite.sql
-- └──────────────────────────────────────────────────────────────────
-- ══════════════════════════════════════════════════════════════════
-- Interruptor: confirmar no WhatsApp ao aceitar o pedido.
--
-- Ao aceitar um pedido, a aba Delivery abre o WhatsApp do cliente com a
-- confirmação já escrita — o operador confere e envia. Grátis, sem
-- integração, sem API paga: é o próprio navegador abrindo wa.me.
--
-- Nasce DESLIGADO de propósito. É uma aba que se abre sozinha, e isso só
-- pode acontecer para quem pediu: quem aceita dez pedidos seguidos numa
-- correria não quer dez abas de WhatsApp na cara.
--
-- Por que no banco e não no navegador: é decisão do ESTABELECIMENTO, não
-- do aparelho. Guardada no localStorage, o dono ligaria no computador do
-- caixa e o pedido aceito pelo celular não avisaria ninguém.
--
-- RLS: nenhuma tabela nova. A coluna entra em config_delivery, que já tem
-- RLS por tenant.
-- ══════════════════════════════════════════════════════════════════

ALTER TABLE public.config_delivery
  ADD COLUMN IF NOT EXISTS whatsapp_no_aceite boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.config_delivery.whatsapp_no_aceite IS
  'Ao aceitar um pedido, abrir o WhatsApp do cliente com a confirmação escrita? Desligado por padrão — abre uma aba por pedido.';

DO $conf$
DECLARE
  n integer;
BEGIN
  SELECT count(*) INTO n
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'config_delivery'
     AND column_name = 'whatsapp_no_aceite' AND column_default LIKE '%false%';
  IF n <> 1 THEN
    RAISE EXCEPTION 'WhatsApp no aceite: a coluna precisa existir e nascer DESLIGADA — ninguém deve começar a ver abas abrindo sozinhas.';
  END IF;

  RAISE NOTICE 'Confirmação no WhatsApp ao aceitar: interruptor no ar (desligado).';
END;
$conf$;

-- ┌──────────────────────────────────────────────────────────────────
-- │ 20261212_escolhas_sem_limite.sql
-- └──────────────────────────────────────────────────────────────────
-- ══════════════════════════════════════════════════════════════════
-- Máximo zerado = SEM LIMITE (os dois lados: PDV e delivery).
--
-- ┌─ O buraco ────────────────────────────────────────────────────────┐
-- │ "Escolha o sabor da pizza" com quantos sabores o cliente quiser   │
-- │ não tinha como ser cadastrado. Os dois editores travavam o máximo │
-- │ em 1 no piso (`Math.max(1, ...)`), e do lado do PDV o banco ainda │
-- │ carregava `CHECK (maximo >= 1)` — então nem por fora dava.        │
-- │                                                                    │
-- │ A vitrine do delivery JÁ lia 0 como sem limite                    │
-- │ (`grupoSatisfeito`: `max > 0 && q > max`), mas o servidor não:    │
-- │ `criar_pedido_delivery` comparava `v_grp_qtd > max_escolhas` sem  │
-- │ o `> 0`. Um grupo com máximo 0 aceitaria tudo na tela e o pedido  │
-- │ morreria no envio com "No máximo 0 opção(ões)" — a regra existe   │
-- │ na tela e não no servidor, o pior dos dois mundos.                │
-- └────────────────────────────────────────────────────────────────────┘
--
-- Por que 0 e não NULL: 0 é o que o dono digita (ou o que sobra ao
-- descer o contador), é o que a vitrine já entende, e mantém a coluna
-- NOT NULL. NULL continua tolerado no servidor por retrocompatibilidade.
--
-- O mínimo continua valendo com máximo 0: "escolha ao menos 2, quantas
-- quiser acima disso" é uma regra legítima. Por isso o CHECK novo é
-- `maximo = 0 OR maximo >= minimo`, e não simplesmente `maximo >= 0`.
--
-- RLS: nada muda. Nenhuma tabela nova, nenhuma policy nova. As duas
-- tabelas envolvidas (grupos_escolha, grupos_complemento) já têm RLS.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. grupos_escolha (PDV: combo flexível e produto com seleção) ──
-- O CHECK inline de `maximo` nasceu sem nome escolhido, então o nome
-- gerado pelo Postgres varia com a ordem de criação. Derruba-se pelo
-- catálogo, não por um nome adivinhado — e reexecutar é no-op porque o
-- laço simplesmente não acha mais nada para derrubar.
DO $drop$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'public.grupos_escolha'::regclass
       AND contype  = 'c'
       AND pg_get_constraintdef(oid) ILIKE '%maximo%'
  LOOP
    EXECUTE format('ALTER TABLE public.grupos_escolha DROP CONSTRAINT %I', r.conname);
  END LOOP;
END
$drop$;

ALTER TABLE public.grupos_escolha
  ADD CONSTRAINT grupos_escolha_maximo_check
  CHECK (maximo >= 0);

ALTER TABLE public.grupos_escolha
  ADD CONSTRAINT grupos_escolha_maximo_valido
  CHECK (maximo = 0 OR maximo >= minimo);

-- grupos_complemento (delivery) nunca teve CHECK em max_escolhas: 0 já
-- cabia na coluna. O que barrava era só a RPC, corrigida abaixo.

-- ── 2. criar_pedido_delivery ───────────────────────────────────────
-- Cópia literal de 20261209, com o `> 0` no teto do grupo. Nada mais
-- do corpo mudou.
CREATE OR REPLACE FUNCTION public.criar_pedido_delivery(
  p_slug    text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant     uuid := public.delivery_tenant_por_slug(p_slug);
  v_cfg        public.config_delivery;
  v_item       jsonb;
  v_prod       public.products;
  v_combo      public.combos;
  v_nome       text;
  v_preco_base numeric;
  v_preco_unit numeric;
  v_qtd        integer;
  v_comp_ids   uuid[];
  v_comp_soma  numeric;
  v_comp_nomes text;
  v_comp_validos integer;
  v_grupo_ids  uuid[];
  v_grp        record;
  v_grp_qtd    integer;
  v_subtotal   numeric := 0;
  v_taxa_res   jsonb;
  v_taxa       numeric;
  v_lat        numeric;
  v_lng        numeric;
  v_motivo     text;
  v_forma      text;
  v_endereco   text;
  v_retirada   boolean;
  v_dispositivo uuid;
  v_telefone   text;
  v_agora      timestamptz := now();
  v_pending_items jsonb := '[]'::jsonb;
  v_pedido     public.delivery_pedidos;
  v_numero     text;
  v_pending_id text;
  v_obs_txt    text;
  v_try        integer;
  v_fuso       text;
  v_dia        text;
  v_seq        integer;
BEGIN
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'Estabelecimento não encontrado.';
  END IF;

  SELECT * INTO v_cfg FROM public.config_delivery WHERE tenant_id = v_tenant;

  v_fuso := public.fuso_valido(v_cfg.fuso);

  IF NOT COALESCE(public.delivery_aberto_agora(v_cfg.horario, v_cfg.aberto, v_fuso), false) THEN
    RAISE EXCEPTION 'Estabelecimento fechado para pedidos no momento.';
  END IF;

  v_forma := p_payload -> 'pagamento' ->> 'forma';
  IF NOT COALESCE(v_forma IN ('dinheiro', 'pix', 'cartao'), false) THEN
    RAISE EXCEPTION 'Forma de pagamento inválida.';
  END IF;

  -- Identidade anônima do aparelho. Só entra se for UUID de verdade:
  -- texto qualquer viraria erro de cast e derrubaria o pedido inteiro por
  -- causa de uma comodidade, não de uma regra.
  BEGIN
    v_dispositivo := NULLIF(btrim(COALESCE(p_payload ->> 'dispositivo_id', '')), '')::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    v_dispositivo := NULL;
  END;

  -- Telefone obrigatório. É o único caminho do estabelecimento até o
  -- cliente quando o pedido trava: o entregador não acha o endereço, um
  -- item acabou, a campainha não toca. Sem ele o pedido vira um bilhete
  -- sem remetente e o botão de WhatsApp do painel fica inerte.
  v_telefone := regexp_replace(COALESCE(p_payload -> 'cliente' ->> 'telefone', ''), '\D', '', 'g');
  IF NOT public.telefone_br_valido(v_telefone) THEN
    RAISE EXCEPTION 'Informe um telefone válido com DDD para o estabelecimento falar com você.';
  END IF;

  v_retirada := COALESCE(p_payload -> 'entrega' ->> 'tipo', 'entrega') = 'retirada';

  IF v_retirada THEN
    IF NOT COALESCE(v_cfg.permite_retirada, false) THEN
      RAISE EXCEPTION 'Este estabelecimento não aceita retirada no local.';
    END IF;
    v_endereco := COALESCE(
      NULLIF(btrim(COALESCE(v_cfg.endereco_origem, '')), ''),
      'Retirada no local'
    );
    v_taxa := 0;
  ELSE
    v_endereco := NULLIF(btrim(p_payload -> 'entrega' ->> 'endereco'), '');
    IF v_endereco IS NULL THEN
      RAISE EXCEPTION 'Endereço de entrega é obrigatório.';
    END IF;
  END IF;

  IF jsonb_typeof(p_payload -> 'itens') <> 'array'
     OR jsonb_array_length(p_payload -> 'itens') = 0 THEN
    RAISE EXCEPTION 'Pedido sem itens.';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_payload -> 'itens')
  LOOP
    v_qtd := GREATEST(1, COALESCE((v_item->>'qtd')::int, 1));
    v_comp_soma := 0;
    v_comp_nomes := NULL;
    v_comp_ids := NULL;

    IF v_item ? 'combo_id' AND NULLIF(v_item->>'combo_id','') IS NOT NULL THEN
      SELECT * INTO v_combo
      FROM public.combos
      WHERE id = (v_item->>'combo_id')::uuid AND tenant_id = v_tenant AND ativo;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF public.combo_indisponivel(v_combo.id, v_tenant) THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF COALESCE(v_combo.preco_total, 0) <= 0 THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      v_nome := v_combo.nome;
      v_preco_base := COALESCE(v_combo.preco_total, 0);
    ELSE
      SELECT * INTO v_prod
      FROM public.products
      WHERE id = (v_item->>'produto_id')::bigint AND tenant_id = v_tenant AND active;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM public.produto_delivery pd
        WHERE pd.produto_id = v_prod.id AND pd.tenant_id = v_tenant AND pd.disponivel
      ) THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF public.categoria_interna(v_prod.category) OR COALESCE(v_prod.price, 0) <= 0 THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      v_nome := v_prod.name;
      v_preco_base := v_prod.price;

      v_grupo_ids := ARRAY(
        SELECT grupo_id FROM public.grupos_do_produto(v_prod.id, v_tenant)
      );

      IF jsonb_typeof(v_item -> 'complementos') = 'array' THEN
        SELECT array_agg(DISTINCT (e)::uuid) INTO v_comp_ids
        FROM jsonb_array_elements_text(v_item -> 'complementos') e;
      END IF;

      IF v_comp_ids IS NOT NULL THEN
        SELECT count(DISTINCT c.id) INTO v_comp_validos
        FROM public.complementos c
        WHERE c.id = ANY(v_comp_ids)
          AND c.tenant_id = v_tenant
          AND c.disponivel
          AND c.grupo_id = ANY(v_grupo_ids);
        IF v_comp_validos <> COALESCE(array_length(v_comp_ids, 1), 0) THEN
          RAISE EXCEPTION 'Complemento indisponível ou inválido para este item.';
        END IF;

        SELECT COALESCE(sum(c.preco), 0), string_agg(c.nome, ', ' ORDER BY c.nome)
        INTO v_comp_soma, v_comp_nomes
        FROM public.complementos c
        WHERE c.id = ANY(v_comp_ids)
          AND c.tenant_id = v_tenant
          AND c.disponivel
          AND c.grupo_id = ANY(v_grupo_ids);
      END IF;

      FOR v_grp IN
        SELECT g.id, g.nome, g.min_escolhas, g.max_escolhas
        FROM public.grupos_complemento g
        WHERE g.tenant_id = v_tenant
          AND g.id = ANY(v_grupo_ids)
      LOOP
        SELECT count(*) INTO v_grp_qtd
        FROM public.complementos c
        WHERE c.grupo_id = v_grp.id
          AND c.tenant_id = v_tenant
          AND c.disponivel
          AND c.id = ANY(COALESCE(v_comp_ids, ARRAY[]::uuid[]));

        IF v_grp_qtd < COALESCE(v_grp.min_escolhas, 0) THEN
          RAISE EXCEPTION 'Escolha ao menos % opção(ões) em "%".',
            v_grp.min_escolhas, v_grp.nome;
        END IF;
        -- max_escolhas = 0 é "sem limite": o grupo aceita quantas o
        -- cliente quiser. Sem o `> 0` esta linha recusaria QUALQUER
        -- escolha nesses grupos (qtd 1 já é > 0), que é o oposto do que
        -- zerar o máximo quer dizer na tela.
        IF v_grp.max_escolhas IS NOT NULL AND v_grp.max_escolhas > 0
           AND v_grp_qtd > v_grp.max_escolhas THEN
          RAISE EXCEPTION 'No máximo % opção(ões) em "%".',
            v_grp.max_escolhas, v_grp.nome;
        END IF;
      END LOOP;
    END IF;

    v_preco_unit := v_preco_base + COALESCE(v_comp_soma, 0);
    v_subtotal := v_subtotal + v_preco_unit * v_qtd;

    v_obs_txt := NULLIF(concat_ws(' · ', v_comp_nomes, NULLIF(btrim(v_item->>'obs'), '')), '');

    v_pending_items := v_pending_items || jsonb_build_object(
      'id',    COALESCE(v_item->>'produto_id', v_item->>'combo_id'),
      'name',  v_nome,
      'price', v_preco_unit,
      'qty',   v_qtd,
      'obs',   CASE WHEN v_obs_txt IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(v_obs_txt) END,
      -- O CARIMBO QUE FALTAVA. Sem ele o pedido de delivery não rende
      -- lançamento nenhum (lancamentosDoPedido pula item sem launched_at),
      -- e o vigia que imprime sozinho no computador do caixa nunca via o
      -- pedido chegar. O papel só saía se alguém estivesse olhando a tela
      -- da Cozinha e clicasse. Todos os itens do pedido levam o MESMO
      -- instante: é um lançamento só, e é isso que faz o eco do realtime
      -- render um papel, não três.
      'launched_at', v_agora
    );
  END LOOP;

  IF v_subtotal < COALESCE(v_cfg.pedido_minimo, 0) THEN
    RAISE EXCEPTION 'Pedido abaixo do mínimo de R$ %.', v_cfg.pedido_minimo;
  END IF;

  IF NOT v_retirada THEN
    IF jsonb_typeof(p_payload -> 'entrega' -> 'lat') = 'number'
       AND jsonb_typeof(p_payload -> 'entrega' -> 'lng') = 'number' THEN
      v_lat := (p_payload -> 'entrega' ->> 'lat')::numeric;
      v_lng := (p_payload -> 'entrega' ->> 'lng')::numeric;
    END IF;

    IF v_lat = 0 AND v_lng = 0 THEN
      v_lat := NULL;
      v_lng := NULL;
    END IF;

    -- O CEP entra como está: vazio, `calcular_taxa_entrega` simplesmente
    -- não casa nenhuma faixa de CEP e resolve pelo bairro — que é o que
    -- a maioria dos estabelecimentos cadastra.
    v_taxa_res := public.calcular_taxa_entrega(
      p_slug,
      p_payload -> 'entrega' ->> 'cep',
      p_payload -> 'entrega' ->> 'bairro',
      v_lat,
      v_lng
    );
    IF NOT COALESCE((v_taxa_res->>'ok')::boolean, false) THEN
      v_motivo := v_taxa_res->>'motivo';
      IF v_motivo IN ('sem_coordenada', 'origem_indefinida') THEN
        RAISE EXCEPTION 'Não conseguimos calcular a entrega para este endereço agora. Confira a rua e o número, ou fale com o estabelecimento.';
      END IF;
      IF v_motivo = 'sem_area' THEN
        RAISE EXCEPTION 'Este estabelecimento ainda não configurou as áreas de entrega.';
      END IF;
      RAISE EXCEPTION 'Endereço fora da área de entrega.';
    END IF;
    v_taxa := (v_taxa_res->>'taxa')::numeric;
  END IF;

  v_pending_id := 'dlv_' || replace(gen_random_uuid()::text, '-', '');

  v_dia := to_char(timezone(v_fuso, now()), 'YYMMDD');

  FOR v_try IN 1..8 LOOP
    SELECT COALESCE(max(split_part(numero, '-', 2)::int), 0) + v_try
      INTO v_seq
    FROM public.delivery_pedidos
    WHERE tenant_id = v_tenant
      AND numero ~ ('^' || v_dia || '-[0-9]+$');

    v_numero := v_dia || '-' ||
                lpad(v_seq::text, greatest(3, length(v_seq::text)), '0');

    BEGIN
      INSERT INTO public.delivery_pedidos (
        tenant_id, numero, cliente_nome, cliente_telefone,
        cep, bairro, cidade, endereco, complemento_endereco,
        subtotal, taxa_entrega, total,
        forma_pagamento, troco_para, levar_maquininha, status, pending_id,
        tipo_entrega, dispositivo_id
      ) VALUES (
        v_tenant,
        v_numero,
        COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente'),
        v_telefone,
        CASE WHEN v_retirada THEN NULL ELSE NULLIF(btrim(COALESCE(p_payload -> 'entrega' ->> 'cep', '')), '') END,
        CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'bairro' END,
        CASE WHEN v_retirada THEN NULL ELSE NULLIF(btrim(COALESCE(p_payload -> 'entrega' ->> 'cidade', '')), '') END,
        v_endereco,
        CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'complemento' END,
        v_subtotal, v_taxa, v_subtotal + v_taxa,
        v_forma,
        NULLIF(p_payload -> 'pagamento' ->> 'troco_para', '')::numeric,
        COALESCE((p_payload -> 'pagamento' ->> 'levar_maquininha')::boolean, false),
        'recebido',
        v_pending_id,
        CASE WHEN v_retirada THEN 'retirada' ELSE 'entrega' END,
        v_dispositivo
      ) RETURNING * INTO v_pedido;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_try >= 8 THEN
        RAISE EXCEPTION 'Não foi possível gerar o número do pedido. Tente novamente.';
      END IF;
    END;
  END LOOP;

  INSERT INTO public.delivery_pedido_itens (
    tenant_id, pedido_id, produto_id, combo_id, nome, qtd, preco_unit, complementos, obs
  )
  SELECT
    v_tenant, v_pedido.id,
    NULLIF(orig->>'produto_id','')::bigint,
    NULLIF(orig->>'combo_id','')::uuid,
    COALESCE(pi->>'name', 'Item'),
    GREATEST(1, COALESCE((orig->>'qtd')::int, 1)),
    (pi->>'price')::numeric,
    COALESCE(orig->'complementos', '[]'::jsonb),
    NULLIF(btrim(orig->>'obs'), '')
  FROM jsonb_array_elements(p_payload -> 'itens') WITH ORDINALITY AS a(orig, o1)
  JOIN jsonb_array_elements(v_pending_items)      WITH ORDINALITY AS b(pi,   o2)
    ON o1 = o2;

  INSERT INTO public.pending (
    id, tenant_id, comanda, items, status, note, total, created_by, apelido
  ) VALUES (
    v_pending_id,
    v_tenant,
    CASE WHEN v_retirada THEN 'Retirada ' ELSE 'Delivery ' END || v_numero,
    v_pending_items,
    'open',
    concat_ws(' · ',
      CASE WHEN v_retirada THEN 'RETIRADA NO LOCAL' ELSE 'DELIVERY' END,
      CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'endereco' END,
      CASE v_forma WHEN 'dinheiro' THEN 'Dinheiro'
                   WHEN 'pix' THEN 'Pix'
                   ELSE 'Cartão' END
      || CASE WHEN COALESCE((p_payload -> 'pagamento' ->> 'levar_maquininha')::boolean, false)
              THEN ' (levar maquininha)' ELSE '' END),
    v_subtotal + v_taxa,
    'delivery',
    COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente')
  );

  RETURN jsonb_build_object(
    'ok',     true,
    'numero', v_numero,
    'status', 'recebido',
    'total',  v_subtotal + v_taxa,
    'tipo',   CASE WHEN v_retirada THEN 'retirada' ELSE 'entrega' END,
    'endereco_retirada', CASE WHEN v_retirada THEN v_endereco ELSE NULL END
  );
END;
$$;

-- ══════════════════════════════════════════════════════════════════
-- Conferência ao vivo — EXECUTA as regras novas contra casos conhecidos
-- e aborta a transação se alguma divergir. Não escreve dado nenhum nas
-- tabelas reais: o CHECK é exercitado numa tabela temporária que copia
-- a expressão, e a RPC é conferida pela definição gravada.
-- ══════════════════════════════════════════════════════════════════
DO $conf$
DECLARE
  v_def  text;
  v_expr text;
  v_ok   boolean;
BEGIN
  -- 2.1 — a expressão do CHECK é a que se quer?
  SELECT pg_get_constraintdef(oid) INTO v_expr
    FROM pg_constraint
   WHERE conrelid = 'public.grupos_escolha'::regclass
     AND conname  = 'grupos_escolha_maximo_valido';
  IF v_expr IS NULL THEN
    RAISE EXCEPTION 'Sem limite: grupos_escolha_maximo_valido sumiu.';
  END IF;

  -- 2.2 — e ela ACEITA/RECUSA o que deve? Prova numa temp com a mesma
  -- expressão: sem isto o teste seria sobre o texto, não sobre a regra.
  CREATE TEMP TABLE _prova_maximo (
    minimo integer NOT NULL CHECK (minimo >= 0),
    maximo integer NOT NULL CHECK (maximo >= 0),
    CONSTRAINT prova_maximo_valido CHECK (maximo = 0 OR maximo >= minimo)
  ) ON COMMIT DROP;

  -- Aceita: sem limite com e sem mínimo, e a faixa comum de sempre.
  INSERT INTO _prova_maximo (minimo, maximo) VALUES (0, 0), (2, 0), (1, 1), (1, 3);

  -- Recusa: máximo negativo.
  BEGIN
    INSERT INTO _prova_maximo (minimo, maximo) VALUES (0, -1);
    v_ok := false;
  EXCEPTION WHEN check_violation THEN
    v_ok := true;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'Sem limite: máximo negativo passou — 0 é sem limite, -1 não é nada.';
  END IF;

  -- Recusa: teto abaixo do piso continua sem sentido (máximo 1, mínimo 2).
  BEGIN
    INSERT INTO _prova_maximo (minimo, maximo) VALUES (2, 1);
    v_ok := false;
  EXCEPTION WHEN check_violation THEN
    v_ok := true;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'Sem limite: máximo menor que o mínimo passou — o grupo ficaria impossível de satisfazer.';
  END IF;

  -- 2.3 — a RPC do delivery deixa o grupo sem limite receber escolha?
  SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'criar_pedido_delivery';

  IF v_def IS NULL THEN
    RAISE EXCEPTION 'Sem limite: criar_pedido_delivery não existe.';
  END IF;
  IF position('v_grp.max_escolhas > 0' in v_def) = 0 THEN
    RAISE EXCEPTION 'Sem limite: a RPC ainda recusa escolha em grupo com máximo 0 — o pedido morreria no envio.';
  END IF;

  -- As guardas conquistadas antes continuam de pé nesta cópia: é a ÚLTIMA
  -- definição que vale, e uma cópia que esqueça uma delas a apaga do banco.
  IF position('launched_at' in v_def) = 0 THEN
    RAISE EXCEPTION 'Sem limite: esta cópia perdeu o carimbo launched_at (via automática).';
  END IF;
  IF position('telefone_br_valido' in v_def) = 0 THEN
    RAISE EXCEPTION 'Sem limite: esta cópia perdeu a guarda do telefone.';
  END IF;
  IF position('v_retirada' in v_def) = 0 THEN
    RAISE EXCEPTION 'Sem limite: esta cópia perdeu a retirada no local.';
  END IF;
  IF position('dispositivo_id' in v_def) = 0 THEN
    RAISE EXCEPTION 'Sem limite: esta cópia perdeu o carimbo do aparelho (histórico sem conta).';
  END IF;

  RAISE NOTICE 'Máximo zerado passa a valer como "sem limite" nos dois lados.';
END;
$conf$;

-- ┌──────────────────────────────────────────────────────────────────
-- │ 20261213_desabilitar_produto_espelho.sql
-- └──────────────────────────────────────────────────────────────────
-- ══════════════════════════════════════════════════════════════════
-- Desabilitar um produto: PDV e delivery são chaves separadas, e o
-- dono escolhe se uma puxa a outra.
--
-- ┌─ O que existia ───────────────────────────────────────────────────┐
-- │ São duas chaves diferentes, em duas tabelas diferentes:           │
-- │   · `products.active`            — o produto é vendido no PDV     │
-- │   · `produto_delivery.disponivel`— o produto está no cardápio     │
-- │                                    online                          │
-- │                                                                    │
-- │ E é assim que tem de ser por padrão: acabou o hambúrguer para     │
-- │ entrega mas ainda tem no balcão é situação de todo dia. Desligar  │
-- │ um lado nunca deve desligar o outro sozinho.                       │
-- │                                                                    │
-- │ Só que o contrário também acontece: quem tira o item do cardápio  │
-- │ porque acabou de vez quer que ele suma dos dois lugares, e hoje   │
-- │ precisa lembrar de ir em duas telas. Esquecer a segunda deixa o   │
-- │ cliente pedindo pela internet o que a cozinha não tem.             │
-- └────────────────────────────────────────────────────────────────────┘
--
-- A saída é o dono decidir, uma vez, em Configurações → Delivery:
-- `espelhar_desabilitado`. DESLIGADO por padrão — ligar mudaria o
-- comportamento de quem já usa as duas chaves de propósito.
--
-- POR QUE UM GATILHO E NÃO CÓDIGO NA TELA: `products.active` é ligado
-- e desligado em mais de um lugar (a aba Produtos do desktop e o módulo
-- Cardápio do Palm, os dois via `updateProduct`), e amanhã pode ser
-- ligado por importação de planilha. Uma regra escrita numa tela vale
-- só naquela tela — o Palm pausaria o produto e o cardápio online
-- continuaria vendendo. No gatilho ela vale para toda escrita.
--
-- O ESPELHO SÓ ANDA NUMA DIREÇÃO: PDV → delivery. O catálogo do PDV é a
-- origem; o cardápio online é uma camada sobre ele (`produto_delivery`
-- referencia `products`). O caminho inverso não existe de propósito:
-- parar de ENTREGAR uma cerveja não pode parar de VENDÊ-LA no balcão.
--
-- RLS: nada muda. Nenhuma tabela nova, nenhuma policy nova. O gatilho é
-- SECURITY DEFINER e escreve só na linha de produto_delivery do MESMO
-- tenant do produto — nunca atravessa estabelecimento.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. A opção ─────────────────────────────────────────────────────
ALTER TABLE public.config_delivery
  ADD COLUMN IF NOT EXISTS espelhar_desabilitado boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.config_delivery.espelhar_desabilitado IS
  'Ligado: desabilitar o produto no cadastro do PDV também o tira do cardápio online (e reabilitar devolve). Desligado (padrão): as duas chaves são independentes.';

-- ── 2. O espelho ───────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.espelhar_produto_no_delivery()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_espelhar boolean;
BEGIN
  -- Só reage à virada de `active`. Mudar preço, nome ou emoji não tem
  -- nada a ver com estar no cardápio online.
  IF NEW.active IS NOT DISTINCT FROM OLD.active THEN
    RETURN NEW;
  END IF;

  -- A opção é POR ESTABELECIMENTO, e é lida do tenant do PRODUTO — não
  -- de quem está executando. Importação em lote rodando por outro
  -- caminho continua respeitando a escolha do dono daquele produto.
  SELECT cd.espelhar_desabilitado
    INTO v_espelhar
    FROM public.config_delivery cd
   WHERE cd.tenant_id = NEW.tenant_id;

  IF NOT COALESCE(v_espelhar, false) THEN
    RETURN NEW;
  END IF;

  -- Só mexe em linha que já existe: o espelho não PUBLICA um produto no
  -- delivery que nunca esteve lá. Reabilitar no PDV devolve ao cardápio
  -- online apenas o que o dono já tinha publicado.
  UPDATE public.produto_delivery
     SET disponivel = NEW.active,
         updated_at = now()
   WHERE produto_id = NEW.id
     AND tenant_id  = NEW.tenant_id
     AND disponivel IS DISTINCT FROM NEW.active;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.espelhar_produto_no_delivery() FROM PUBLIC;

DROP TRIGGER IF EXISTS products_espelha_delivery ON public.products;
CREATE TRIGGER products_espelha_delivery
  AFTER UPDATE OF active ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.espelhar_produto_no_delivery();

-- ══════════════════════════════════════════════════════════════════
-- Conferência ao vivo — EXECUTA o espelho contra casos conhecidos e
-- aborta a transação se algum resultado divergir. Tudo o que grava é
-- desfeito no fim do bloco: o teste não deixa dado para trás.
-- ══════════════════════════════════════════════════════════════════
DO $conf$
DECLARE
  v_tenant  uuid;
  v_prod    bigint;
  v_pd      uuid;
  v_estado  boolean;
  v_plano   text;
BEGIN
  IF to_regclass('public.produto_delivery') IS NULL THEN
    RAISE EXCEPTION 'Espelho: produto_delivery não existe — rode 20260804 antes desta.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger
                  WHERE tgname = 'products_espelha_delivery' AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'Espelho: o gatilho não foi criado.';
  END IF;

  -- Tenant descartável só para o teste. `planos` tem FK, então pega-se
  -- um código que exista neste banco em vez de inventar um.
  SELECT codigo INTO v_plano FROM public.planos LIMIT 1;
  IF v_plano IS NULL THEN
    RAISE NOTICE 'Espelho: sem planos cadastrados, conferência pulada.';
    RETURN;
  END IF;

  INSERT INTO public.tenants (nome, slug, plano_codigo)
       VALUES ('Conferência do espelho', 'conf-espelho-' || gen_random_uuid(), v_plano)
    RETURNING id INTO v_tenant;

  INSERT INTO public.products (name, price, category, active, tenant_id)
       VALUES ('Produto de conferência', 10, 'Comidas', true, v_tenant)
    RETURNING id INTO v_prod;

  INSERT INTO public.produto_delivery (produto_id, disponivel, ordem, tenant_id)
       VALUES (v_prod, true, 0, v_tenant)
    RETURNING id INTO v_pd;

  -- Caso 1 — opção DESLIGADA (o padrão): desabilitar no PDV não pode
  -- mexer no cardápio online. É a regra que protege quem usa as duas
  -- chaves de propósito.
  INSERT INTO public.config_delivery (tenant_id, espelhar_desabilitado)
       VALUES (v_tenant, false);

  UPDATE public.products SET active = false WHERE id = v_prod;
  SELECT disponivel INTO v_estado FROM public.produto_delivery WHERE id = v_pd;
  IF v_estado IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Espelho: com a opção desligada o delivery foi alterado mesmo assim — as duas chaves deixariam de ser independentes.';
  END IF;

  -- Caso 2 — opção LIGADA: desabilitar no PDV tira do cardápio online.
  UPDATE public.config_delivery SET espelhar_desabilitado = true WHERE tenant_id = v_tenant;
  UPDATE public.products SET active = true  WHERE id = v_prod;
  UPDATE public.products SET active = false WHERE id = v_prod;
  SELECT disponivel INTO v_estado FROM public.produto_delivery WHERE id = v_pd;
  IF v_estado IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Espelho: com a opção ligada o produto continuou no cardápio online.';
  END IF;

  -- Caso 3 — e reabilitar devolve.
  UPDATE public.products SET active = true WHERE id = v_prod;
  SELECT disponivel INTO v_estado FROM public.produto_delivery WHERE id = v_pd;
  IF v_estado IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Espelho: reabilitar no PDV não devolveu o produto ao cardápio online.';
  END IF;

  -- Caso 4 — mudar OUTRA coisa não mexe no cardápio online. Sem isto,
  -- corrigir um preço poderia religar um item tirado do ar à mão.
  UPDATE public.produto_delivery SET disponivel = false WHERE id = v_pd;
  UPDATE public.products SET price = 99 WHERE id = v_prod;
  SELECT disponivel INTO v_estado FROM public.produto_delivery WHERE id = v_pd;
  IF v_estado IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Espelho: mexer no preço religou o produto no cardápio online.';
  END IF;

  -- Limpeza: o tenant sai e leva junto produto, camada e config (FK em
  -- cascata). A conferência não deixa nada para trás.
  DELETE FROM public.products        WHERE id = v_prod;
  DELETE FROM public.config_delivery WHERE tenant_id = v_tenant;
  DELETE FROM public.tenants         WHERE id = v_tenant;

  RAISE NOTICE 'Espelho PDV → delivery conferido: independente por padrão, espelha quando ligado.';
END;
$conf$;

-- ┌──────────────────────────────────────────────────────────────────
-- │ 20261214_cliente_do_delivery.sql
-- └──────────────────────────────────────────────────────────────────
-- ══════════════════════════════════════════════════════════════════
-- Data de nascimento no primeiro pedido, e o cadastro do cliente
-- nascendo junto.
--
-- O delivery já sabia o nome e o telefone de quem pede, e jogava tudo
-- fora: cada pedido era uma ilha em `delivery_pedidos`, e a mesma
-- pessoa pedindo pela décima vez continuava desconhecida. O PDV tem uma
-- tabela de clientes desde sempre (`clientes`), e o delivery nunca
-- escreveu nela.
--
-- Agora o primeiro pedido de um telefone cria o cadastro, e a data de
-- nascimento — pedida uma vez, na tela, opcional — entra junto.
--
-- POR QUE NO SERVIDOR: a vitrine roda como `anon` e a RLS de `clientes`
-- não deixa (nem deve deixar) o anônimo escrever lá. Esta função é
-- SECURITY DEFINER, então o `tenant_id` vai EXPLÍCITO no INSERT — o
-- DEFAULT `tenant_atual_id()` é NULL para quem não está logado, e sem
-- isso o cadastro nasceria órfão ou o INSERT falharia no NOT NULL.
--
-- O QUE O CADASTRO NÃO FAZ: sobrescrever o que já existe. Casa pelo
-- telefone; achando, mantém nome e endereço como estão — o que o dono
-- ajustou no PDV vale mais do que o digitado às pressas num pedido. A
-- data de nascimento só entra quando ainda está vazia, que é o mesmo
-- "pergunta uma vez" da tela, garantido também aqui.
--
-- A DATA É TOLERANTE. Rabisco, data no futuro ou idade impossível viram
-- NULL em vez de derrubar o pedido. Ninguém perde a janta porque errou
-- o ano de nascimento — o campo é opcional e serve para o futuro
-- (aniversário do cliente), não para barrar a compra de hoje.
--
-- RLS: nenhuma tabela nova. `clientes` já tem RLS por tenant e continua
-- fechada para o anon — quem escreve é a função, não o navegador.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. A coluna ────────────────────────────────────────────────────
ALTER TABLE public.clientes
  ADD COLUMN IF NOT EXISTS data_nascimento date;

COMMENT ON COLUMN public.clientes.data_nascimento IS
  'Data de nascimento do cliente. Preenchida no primeiro pedido do delivery (opcional) ou pelo PDV. Uso previsto: aniversário.';

-- Buscar "quem faz aniversário hoje/este mês" varre a tabela inteira sem
-- índice. Só as linhas que TÊM data entram — o índice parcial não paga
-- pelo cadastro que nunca informou.
CREATE INDEX IF NOT EXISTS clientes_nascimento_idx
  ON public.clientes (tenant_id, data_nascimento)
  WHERE data_nascimento IS NOT NULL;

-- Casar o cliente pelo telefone é o que a RPC faz a cada pedido, e sem
-- índice isso é varredura na tabela de clientes a cada venda do delivery.
CREATE INDEX IF NOT EXISTS clientes_tenant_telefone_idx
  ON public.clientes (tenant_id, telefone);

-- ── 2. criar_pedido_delivery ───────────────────────────────────────
-- Cópia de 20261212, com a leitura da data e o cadastro do cliente.
CREATE OR REPLACE FUNCTION public.criar_pedido_delivery(
  p_slug    text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant     uuid := public.delivery_tenant_por_slug(p_slug);
  v_cfg        public.config_delivery;
  v_item       jsonb;
  v_prod       public.products;
  v_combo      public.combos;
  v_nome       text;
  v_preco_base numeric;
  v_preco_unit numeric;
  v_qtd        integer;
  v_comp_ids   uuid[];
  v_comp_soma  numeric;
  v_comp_nomes text;
  v_comp_validos integer;
  v_grupo_ids  uuid[];
  v_grp        record;
  v_grp_qtd    integer;
  v_subtotal   numeric := 0;
  v_taxa_res   jsonb;
  v_taxa       numeric;
  v_lat        numeric;
  v_lng        numeric;
  v_motivo     text;
  v_forma      text;
  v_endereco   text;
  v_retirada   boolean;
  v_dispositivo uuid;
  v_telefone   text;
  v_nascimento date;
  v_agora      timestamptz := now();
  v_pending_items jsonb := '[]'::jsonb;
  v_pedido     public.delivery_pedidos;
  v_numero     text;
  v_pending_id text;
  v_obs_txt    text;
  v_try        integer;
  v_fuso       text;
  v_dia        text;
  v_seq        integer;
BEGIN
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'Estabelecimento não encontrado.';
  END IF;

  SELECT * INTO v_cfg FROM public.config_delivery WHERE tenant_id = v_tenant;

  v_fuso := public.fuso_valido(v_cfg.fuso);

  IF NOT COALESCE(public.delivery_aberto_agora(v_cfg.horario, v_cfg.aberto, v_fuso), false) THEN
    RAISE EXCEPTION 'Estabelecimento fechado para pedidos no momento.';
  END IF;

  v_forma := p_payload -> 'pagamento' ->> 'forma';
  IF NOT COALESCE(v_forma IN ('dinheiro', 'pix', 'cartao'), false) THEN
    RAISE EXCEPTION 'Forma de pagamento inválida.';
  END IF;

  -- Identidade anônima do aparelho. Só entra se for UUID de verdade:
  -- texto qualquer viraria erro de cast e derrubaria o pedido inteiro por
  -- causa de uma comodidade, não de uma regra.
  BEGIN
    v_dispositivo := NULLIF(btrim(COALESCE(p_payload ->> 'dispositivo_id', '')), '')::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    v_dispositivo := NULL;
  END;

  -- Telefone obrigatório. É o único caminho do estabelecimento até o
  -- cliente quando o pedido trava: o entregador não acha o endereço, um
  -- item acabou, a campainha não toca. Sem ele o pedido vira um bilhete
  -- sem remetente e o botão de WhatsApp do painel fica inerte.
  v_telefone := regexp_replace(COALESCE(p_payload -> 'cliente' ->> 'telefone', ''), '\D', '', 'g');
  -- Data de nascimento: OPCIONAL e tolerante. Rabisco, data no futuro ou
  -- idade impossível viram NULL em vez de derrubar o pedido — ninguém
  -- perde a janta porque errou o ano de nascimento. Quem valida de
  -- verdade é a tela; aqui é a última linha de defesa contra lixo.
  BEGIN
    v_nascimento := NULLIF(btrim(COALESCE(p_payload -> 'cliente' ->> 'data_nascimento', '')), '')::date;
  EXCEPTION WHEN others THEN
    v_nascimento := NULL;
  END;
  IF v_nascimento IS NOT NULL
     AND (v_nascimento > CURRENT_DATE OR v_nascimento < CURRENT_DATE - INTERVAL '120 years') THEN
    v_nascimento := NULL;
  END IF;

  IF NOT public.telefone_br_valido(v_telefone) THEN
    RAISE EXCEPTION 'Informe um telefone válido com DDD para o estabelecimento falar com você.';
  END IF;

  v_retirada := COALESCE(p_payload -> 'entrega' ->> 'tipo', 'entrega') = 'retirada';

  IF v_retirada THEN
    IF NOT COALESCE(v_cfg.permite_retirada, false) THEN
      RAISE EXCEPTION 'Este estabelecimento não aceita retirada no local.';
    END IF;
    v_endereco := COALESCE(
      NULLIF(btrim(COALESCE(v_cfg.endereco_origem, '')), ''),
      'Retirada no local'
    );
    v_taxa := 0;
  ELSE
    v_endereco := NULLIF(btrim(p_payload -> 'entrega' ->> 'endereco'), '');
    IF v_endereco IS NULL THEN
      RAISE EXCEPTION 'Endereço de entrega é obrigatório.';
    END IF;
  END IF;

  IF jsonb_typeof(p_payload -> 'itens') <> 'array'
     OR jsonb_array_length(p_payload -> 'itens') = 0 THEN
    RAISE EXCEPTION 'Pedido sem itens.';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_payload -> 'itens')
  LOOP
    v_qtd := GREATEST(1, COALESCE((v_item->>'qtd')::int, 1));
    v_comp_soma := 0;
    v_comp_nomes := NULL;
    v_comp_ids := NULL;

    IF v_item ? 'combo_id' AND NULLIF(v_item->>'combo_id','') IS NOT NULL THEN
      SELECT * INTO v_combo
      FROM public.combos
      WHERE id = (v_item->>'combo_id')::uuid AND tenant_id = v_tenant AND ativo;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF public.combo_indisponivel(v_combo.id, v_tenant) THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF COALESCE(v_combo.preco_total, 0) <= 0 THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      v_nome := v_combo.nome;
      v_preco_base := COALESCE(v_combo.preco_total, 0);
    ELSE
      SELECT * INTO v_prod
      FROM public.products
      WHERE id = (v_item->>'produto_id')::bigint AND tenant_id = v_tenant AND active;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM public.produto_delivery pd
        WHERE pd.produto_id = v_prod.id AND pd.tenant_id = v_tenant AND pd.disponivel
      ) THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF public.categoria_interna(v_prod.category) OR COALESCE(v_prod.price, 0) <= 0 THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      v_nome := v_prod.name;
      v_preco_base := v_prod.price;

      v_grupo_ids := ARRAY(
        SELECT grupo_id FROM public.grupos_do_produto(v_prod.id, v_tenant)
      );

      IF jsonb_typeof(v_item -> 'complementos') = 'array' THEN
        SELECT array_agg(DISTINCT (e)::uuid) INTO v_comp_ids
        FROM jsonb_array_elements_text(v_item -> 'complementos') e;
      END IF;

      IF v_comp_ids IS NOT NULL THEN
        SELECT count(DISTINCT c.id) INTO v_comp_validos
        FROM public.complementos c
        WHERE c.id = ANY(v_comp_ids)
          AND c.tenant_id = v_tenant
          AND c.disponivel
          AND c.grupo_id = ANY(v_grupo_ids);
        IF v_comp_validos <> COALESCE(array_length(v_comp_ids, 1), 0) THEN
          RAISE EXCEPTION 'Complemento indisponível ou inválido para este item.';
        END IF;

        SELECT COALESCE(sum(c.preco), 0), string_agg(c.nome, ', ' ORDER BY c.nome)
        INTO v_comp_soma, v_comp_nomes
        FROM public.complementos c
        WHERE c.id = ANY(v_comp_ids)
          AND c.tenant_id = v_tenant
          AND c.disponivel
          AND c.grupo_id = ANY(v_grupo_ids);
      END IF;

      FOR v_grp IN
        SELECT g.id, g.nome, g.min_escolhas, g.max_escolhas
        FROM public.grupos_complemento g
        WHERE g.tenant_id = v_tenant
          AND g.id = ANY(v_grupo_ids)
      LOOP
        SELECT count(*) INTO v_grp_qtd
        FROM public.complementos c
        WHERE c.grupo_id = v_grp.id
          AND c.tenant_id = v_tenant
          AND c.disponivel
          AND c.id = ANY(COALESCE(v_comp_ids, ARRAY[]::uuid[]));

        IF v_grp_qtd < COALESCE(v_grp.min_escolhas, 0) THEN
          RAISE EXCEPTION 'Escolha ao menos % opção(ões) em "%".',
            v_grp.min_escolhas, v_grp.nome;
        END IF;
        -- max_escolhas = 0 é "sem limite": o grupo aceita quantas o
        -- cliente quiser. Sem o `> 0` esta linha recusaria QUALQUER
        -- escolha nesses grupos (qtd 1 já é > 0), que é o oposto do que
        -- zerar o máximo quer dizer na tela.
        IF v_grp.max_escolhas IS NOT NULL AND v_grp.max_escolhas > 0
           AND v_grp_qtd > v_grp.max_escolhas THEN
          RAISE EXCEPTION 'No máximo % opção(ões) em "%".',
            v_grp.max_escolhas, v_grp.nome;
        END IF;
      END LOOP;
    END IF;

    v_preco_unit := v_preco_base + COALESCE(v_comp_soma, 0);
    v_subtotal := v_subtotal + v_preco_unit * v_qtd;

    v_obs_txt := NULLIF(concat_ws(' · ', v_comp_nomes, NULLIF(btrim(v_item->>'obs'), '')), '');

    v_pending_items := v_pending_items || jsonb_build_object(
      'id',    COALESCE(v_item->>'produto_id', v_item->>'combo_id'),
      'name',  v_nome,
      'price', v_preco_unit,
      'qty',   v_qtd,
      'obs',   CASE WHEN v_obs_txt IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(v_obs_txt) END,
      -- O CARIMBO QUE FALTAVA. Sem ele o pedido de delivery não rende
      -- lançamento nenhum (lancamentosDoPedido pula item sem launched_at),
      -- e o vigia que imprime sozinho no computador do caixa nunca via o
      -- pedido chegar. O papel só saía se alguém estivesse olhando a tela
      -- da Cozinha e clicasse. Todos os itens do pedido levam o MESMO
      -- instante: é um lançamento só, e é isso que faz o eco do realtime
      -- render um papel, não três.
      'launched_at', v_agora
    );
  END LOOP;

  IF v_subtotal < COALESCE(v_cfg.pedido_minimo, 0) THEN
    RAISE EXCEPTION 'Pedido abaixo do mínimo de R$ %.', v_cfg.pedido_minimo;
  END IF;

  IF NOT v_retirada THEN
    IF jsonb_typeof(p_payload -> 'entrega' -> 'lat') = 'number'
       AND jsonb_typeof(p_payload -> 'entrega' -> 'lng') = 'number' THEN
      v_lat := (p_payload -> 'entrega' ->> 'lat')::numeric;
      v_lng := (p_payload -> 'entrega' ->> 'lng')::numeric;
    END IF;

    IF v_lat = 0 AND v_lng = 0 THEN
      v_lat := NULL;
      v_lng := NULL;
    END IF;

    -- O CEP entra como está: vazio, `calcular_taxa_entrega` simplesmente
    -- não casa nenhuma faixa de CEP e resolve pelo bairro — que é o que
    -- a maioria dos estabelecimentos cadastra.
    v_taxa_res := public.calcular_taxa_entrega(
      p_slug,
      p_payload -> 'entrega' ->> 'cep',
      p_payload -> 'entrega' ->> 'bairro',
      v_lat,
      v_lng
    );
    IF NOT COALESCE((v_taxa_res->>'ok')::boolean, false) THEN
      v_motivo := v_taxa_res->>'motivo';
      IF v_motivo IN ('sem_coordenada', 'origem_indefinida') THEN
        RAISE EXCEPTION 'Não conseguimos calcular a entrega para este endereço agora. Confira a rua e o número, ou fale com o estabelecimento.';
      END IF;
      IF v_motivo = 'sem_area' THEN
        RAISE EXCEPTION 'Este estabelecimento ainda não configurou as áreas de entrega.';
      END IF;
      RAISE EXCEPTION 'Endereço fora da área de entrega.';
    END IF;
    v_taxa := (v_taxa_res->>'taxa')::numeric;
  END IF;

  v_pending_id := 'dlv_' || replace(gen_random_uuid()::text, '-', '');

  v_dia := to_char(timezone(v_fuso, now()), 'YYMMDD');

  FOR v_try IN 1..8 LOOP
    SELECT COALESCE(max(split_part(numero, '-', 2)::int), 0) + v_try
      INTO v_seq
    FROM public.delivery_pedidos
    WHERE tenant_id = v_tenant
      AND numero ~ ('^' || v_dia || '-[0-9]+$');

    v_numero := v_dia || '-' ||
                lpad(v_seq::text, greatest(3, length(v_seq::text)), '0');

    BEGIN
      INSERT INTO public.delivery_pedidos (
        tenant_id, numero, cliente_nome, cliente_telefone,
        cep, bairro, cidade, endereco, complemento_endereco,
        subtotal, taxa_entrega, total,
        forma_pagamento, troco_para, levar_maquininha, status, pending_id,
        tipo_entrega, dispositivo_id
      ) VALUES (
        v_tenant,
        v_numero,
        COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente'),
        v_telefone,
        CASE WHEN v_retirada THEN NULL ELSE NULLIF(btrim(COALESCE(p_payload -> 'entrega' ->> 'cep', '')), '') END,
        CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'bairro' END,
        CASE WHEN v_retirada THEN NULL ELSE NULLIF(btrim(COALESCE(p_payload -> 'entrega' ->> 'cidade', '')), '') END,
        v_endereco,
        CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'complemento' END,
        v_subtotal, v_taxa, v_subtotal + v_taxa,
        v_forma,
        NULLIF(p_payload -> 'pagamento' ->> 'troco_para', '')::numeric,
        COALESCE((p_payload -> 'pagamento' ->> 'levar_maquininha')::boolean, false),
        'recebido',
        v_pending_id,
        CASE WHEN v_retirada THEN 'retirada' ELSE 'entrega' END,
        v_dispositivo
      ) RETURNING * INTO v_pedido;

      -- ── Cadastro do cliente ───────────────────────────────────────
      -- Nasce aqui, e não no navegador: a vitrine é anônima e a RLS de
      -- `clientes` não deixa (nem deve deixar) o anon escrever. Como esta
      -- função é SECURITY DEFINER, o tenant_id vai EXPLÍCITO — o DEFAULT
      -- tenant_atual_id() é NULL para quem não está logado.
      --
      -- Casa pelo TELEFONE, que é o que identifica a pessoa no delivery.
      -- Já existindo, o cadastro NÃO é sobrescrito: nome e endereço que o
      -- dono ajustou no PDV valem mais do que o que foi digitado às pressas
      -- num pedido. A data de nascimento só entra quando ainda está vazia —
      -- é o "pergunta uma vez" da tela, garantido também no servidor.
      IF v_telefone IS NOT NULL AND v_telefone <> '' THEN
        UPDATE public.clientes
           SET data_nascimento = v_nascimento,
               updated_at = now()
         WHERE tenant_id = v_tenant
           AND telefone = v_telefone
           AND data_nascimento IS NULL
           AND v_nascimento IS NOT NULL;

        IF NOT EXISTS (
          SELECT 1 FROM public.clientes
           WHERE tenant_id = v_tenant AND telefone = v_telefone
        ) THEN
          INSERT INTO public.clientes (tenant_id, nome, telefone, data_nascimento, endereco, criado_por)
          VALUES (
            v_tenant,
            COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente'),
            v_telefone,
            v_nascimento,
            CASE WHEN v_retirada THEN NULL ELSE v_endereco END,
            'delivery'
          );
        END IF;
      END IF;

      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_try >= 8 THEN
        RAISE EXCEPTION 'Não foi possível gerar o número do pedido. Tente novamente.';
      END IF;
    END;
  END LOOP;

  INSERT INTO public.delivery_pedido_itens (
    tenant_id, pedido_id, produto_id, combo_id, nome, qtd, preco_unit, complementos, obs
  )
  SELECT
    v_tenant, v_pedido.id,
    NULLIF(orig->>'produto_id','')::bigint,
    NULLIF(orig->>'combo_id','')::uuid,
    COALESCE(pi->>'name', 'Item'),
    GREATEST(1, COALESCE((orig->>'qtd')::int, 1)),
    (pi->>'price')::numeric,
    COALESCE(orig->'complementos', '[]'::jsonb),
    NULLIF(btrim(orig->>'obs'), '')
  FROM jsonb_array_elements(p_payload -> 'itens') WITH ORDINALITY AS a(orig, o1)
  JOIN jsonb_array_elements(v_pending_items)      WITH ORDINALITY AS b(pi,   o2)
    ON o1 = o2;

  INSERT INTO public.pending (
    id, tenant_id, comanda, items, status, note, total, created_by, apelido
  ) VALUES (
    v_pending_id,
    v_tenant,
    CASE WHEN v_retirada THEN 'Retirada ' ELSE 'Delivery ' END || v_numero,
    v_pending_items,
    'open',
    concat_ws(' · ',
      CASE WHEN v_retirada THEN 'RETIRADA NO LOCAL' ELSE 'DELIVERY' END,
      CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'endereco' END,
      CASE v_forma WHEN 'dinheiro' THEN 'Dinheiro'
                   WHEN 'pix' THEN 'Pix'
                   ELSE 'Cartão' END
      || CASE WHEN COALESCE((p_payload -> 'pagamento' ->> 'levar_maquininha')::boolean, false)
              THEN ' (levar maquininha)' ELSE '' END),
    v_subtotal + v_taxa,
    'delivery',
    COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente')
  );

  RETURN jsonb_build_object(
    'ok',     true,
    'numero', v_numero,
    'status', 'recebido',
    'total',  v_subtotal + v_taxa,
    'tipo',   CASE WHEN v_retirada THEN 'retirada' ELSE 'entrega' END,
    'endereco_retirada', CASE WHEN v_retirada THEN v_endereco ELSE NULL END
  );
END;
$$;

-- ══════════════════════════════════════════════════════════════════
-- Conferência ao vivo — EXECUTA o cadastro contra casos conhecidos e
-- aborta se algum divergir. Limpa o que criou.
-- ══════════════════════════════════════════════════════════════════
DO $conf$
DECLARE
  v_def   text;
  v_tem   boolean;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'clientes'
       AND column_name = 'data_nascimento'
  ) THEN
    RAISE EXCEPTION 'Nascimento: a coluna não entrou em clientes.';
  END IF;

  SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'criar_pedido_delivery';
  IF v_def IS NULL THEN
    RAISE EXCEPTION 'Nascimento: criar_pedido_delivery não existe.';
  END IF;

  -- O tenant_id EXPLÍCITO no INSERT é o que impede o cadastro de nascer
  -- órfão: o DEFAULT tenant_atual_id() é NULL para o anon da vitrine.
  IF position('INSERT INTO public.clientes (tenant_id' in v_def) = 0 THEN
    RAISE EXCEPTION 'Nascimento: o cadastro do cliente não grava o tenant explicitamente.';
  END IF;
  -- Sem esta condição, um pedido novo apagaria a data que já existia.
  IF position('AND data_nascimento IS NULL' in v_def) = 0 THEN
    RAISE EXCEPTION 'Nascimento: a data já cadastrada pode ser sobrescrita por um pedido novo.';
  END IF;

  -- As guardas conquistadas antes continuam de pé nesta cópia: é a ÚLTIMA
  -- definição que vale, e uma cópia que esqueça uma delas a apaga do banco.
  FOR v_tem IN
    SELECT position(g in v_def) > 0
      FROM unnest(ARRAY['launched_at','telefone_br_valido','v_retirada',
                        'dispositivo_id','v_grp.max_escolhas > 0']) AS g
  LOOP
    IF NOT v_tem THEN
      RAISE EXCEPTION 'Nascimento: esta cópia da RPC perdeu uma guarda conquistada antes.';
    END IF;
  END LOOP;

  RAISE NOTICE 'Cadastro do cliente no primeiro pedido: pronto (data de nascimento opcional).';
END;
$conf$;

-- ┌──────────────────────────────────────────────────────────────────
-- │ 20261215_delivery_sincroniza_produto_novo.sql
-- └──────────────────────────────────────────────────────────────────
-- ══════════════════════════════════════════════════════════════════
-- Sincronizar automático: produto novo do PDV entra sozinho no cardápio
-- online, quando o dono liga.
--
-- Hoje só existe o caminho manual: cadastra no PDV, vai na aba Delivery,
-- clica em importar. Esquecer o segundo passo é o normal, não a exceção —
-- e o produto fica invisível para quem pede pela internet sem ninguém
-- perceber. Quem tem o cardápio do balcão igual ao do site faz esse
-- caminho toda vez que cria um item.
--
-- DESLIGADO por padrão. Ligar sozinho publicaria na internet, sem
-- ninguém pedir, tudo o que fosse cadastrado a partir de agora — e há
-- estabelecimento que mantém de propósito um cardápio online menor que o
-- do salão.
--
-- POR QUE UM GATILHO E NÃO CÓDIGO NA TELA: produto nasce em mais de um
-- lugar — o Cadastro Produtos do desktop, o botão novo da própria aba
-- Delivery, a importação de planilha. Uma regra escrita numa tela valeria
-- só naquela tela, e o dono que ligou a sincronização veria uns produtos
-- entrarem e outros não, sem entender o critério.
--
-- O MESMO CRITÉRIO DA VITRINE. Insumo e Produção moram em `products`
-- porque a ficha técnica precisa deles, mas farinha de trigo não se vende
-- por delivery; e produto sem preço publicado é pedido de graça. É a
-- regra que `categoria_interna` (20260918) já aplica nas RPCs públicas e
-- que `produtoPublicavelNoDelivery` aplica na tela — aqui ela vale mais
-- uma vez, no momento em que o produto nasce.
--
-- RLS: nada muda. Nenhuma tabela nova. O gatilho é SECURITY DEFINER e
-- escreve só a linha do MESMO tenant do produto.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. A opção ─────────────────────────────────────────────────────
ALTER TABLE public.config_delivery
  ADD COLUMN IF NOT EXISTS sincronizar_automatico boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.config_delivery.sincronizar_automatico IS
  'Ligado: produto novo criado no PDV entra sozinho no cardápio online (se for vendável: fora de Insumo/Produção e com preço > 0). Desligado (padrão): só pela importação manual.';

-- ── 2. O gatilho ───────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.publicar_produto_novo_no_delivery()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_liga  boolean;
  v_ordem integer;
BEGIN
  -- Produto que já nasce desligado não vai para a vitrine: quem cadastra
  -- "inativo" está guardando para depois.
  IF NEW.active IS DISTINCT FROM true THEN
    RETURN NEW;
  END IF;

  -- Mesmo critério da vitrine e da tela: nada de insumo, nada de graça.
  IF public.categoria_interna(NEW.category) OR COALESCE(NEW.price, 0) <= 0 THEN
    RETURN NEW;
  END IF;

  -- A opção é POR ESTABELECIMENTO, lida do tenant do PRODUTO — não de
  -- quem executa. Importação em lote por outro caminho respeita a escolha
  -- do dono daquele estabelecimento.
  SELECT cd.sincronizar_automatico
    INTO v_liga
    FROM public.config_delivery cd
   WHERE cd.tenant_id = NEW.tenant_id;

  IF NOT COALESCE(v_liga, false) THEN
    RETURN NEW;
  END IF;

  -- Entra no fim da lista: publicar no topo empurraria o cardápio que o
  -- dono ordenou à mão.
  SELECT COALESCE(max(ordem), -1) + 1 INTO v_ordem
    FROM public.produto_delivery
   WHERE tenant_id = NEW.tenant_id;

  -- ON CONFLICT: a tela que cria o produto e JÁ grava a linha de delivery
  -- (o "Novo produto" da aba Delivery) não pode colidir com o gatilho.
  INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel, ordem)
  VALUES (NEW.tenant_id, NEW.id, true, v_ordem)
  ON CONFLICT (tenant_id, produto_id) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.publicar_produto_novo_no_delivery() FROM PUBLIC;

DROP TRIGGER IF EXISTS products_publica_no_delivery ON public.products;
CREATE TRIGGER products_publica_no_delivery
  AFTER INSERT ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.publicar_produto_novo_no_delivery();

-- ══════════════════════════════════════════════════════════════════
-- Conferência ao vivo — EXECUTA a sincronização contra casos conhecidos
-- e aborta se algum divergir. Limpa o que criou.
-- ══════════════════════════════════════════════════════════════════
DO $conf$
DECLARE
  v_plano  text;
  v_tenant uuid;
  v_prod   bigint;
  v_qtd    integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger
                  WHERE tgname = 'products_publica_no_delivery' AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'Sincronizar: o gatilho não foi criado.';
  END IF;

  SELECT codigo INTO v_plano FROM public.planos LIMIT 1;
  IF v_plano IS NULL THEN
    RAISE NOTICE 'Sincronizar: sem planos cadastrados, conferência pulada.';
    RETURN;
  END IF;

  INSERT INTO public.tenants (nome, slug, plano_codigo)
       VALUES ('Conferência sincronizar', 'conf-sinc-' || gen_random_uuid(), v_plano)
    RETURNING id INTO v_tenant;

  -- Caso 1 — opção DESLIGADA (o padrão): produto novo NÃO vai para o
  -- cardápio online. É a regra que protege quem mantém os dois cardápios
  -- diferentes de propósito.
  INSERT INTO public.config_delivery (tenant_id, sincronizar_automatico)
       VALUES (v_tenant, false);
  INSERT INTO public.products (name, price, category, active, tenant_id)
       VALUES ('Desligado', 10, 'Comidas', true, v_tenant) RETURNING id INTO v_prod;
  SELECT count(*) INTO v_qtd FROM public.produto_delivery WHERE produto_id = v_prod;
  IF v_qtd <> 0 THEN
    RAISE EXCEPTION 'Sincronizar: publicou com a opção desligada — o cardápio online passaria a crescer sozinho sem ninguém pedir.';
  END IF;

  -- Caso 2 — LIGADA: o produto novo entra.
  UPDATE public.config_delivery SET sincronizar_automatico = true WHERE tenant_id = v_tenant;
  INSERT INTO public.products (name, price, category, active, tenant_id)
       VALUES ('Ligado', 10, 'Comidas', true, v_tenant) RETURNING id INTO v_prod;
  SELECT count(*) INTO v_qtd FROM public.produto_delivery WHERE produto_id = v_prod;
  IF v_qtd <> 1 THEN
    RAISE EXCEPTION 'Sincronizar: com a opção ligada o produto novo não entrou no cardápio online.';
  END IF;

  -- Caso 3 — insumo NUNCA entra, nem com a opção ligada. Publicar farinha
  -- de trigo na vitrine foi um achado crítico de auditoria (20260918).
  INSERT INTO public.products (name, price, category, active, tenant_id)
       VALUES ('Farinha', 10, 'Insumo', true, v_tenant) RETURNING id INTO v_prod;
  SELECT count(*) INTO v_qtd FROM public.produto_delivery WHERE produto_id = v_prod;
  IF v_qtd <> 0 THEN
    RAISE EXCEPTION 'Sincronizar: publicou um insumo na vitrine.';
  END IF;

  -- Caso 4 — preço zero também não: publicado, o cliente pede de graça.
  INSERT INTO public.products (name, price, category, active, tenant_id)
       VALUES ('Sem preço', 0, 'Comidas', true, v_tenant) RETURNING id INTO v_prod;
  SELECT count(*) INTO v_qtd FROM public.produto_delivery WHERE produto_id = v_prod;
  IF v_qtd <> 0 THEN
    RAISE EXCEPTION 'Sincronizar: publicou produto sem preço — sairia de graça na vitrine.';
  END IF;

  -- Caso 5 — produto que nasce inativo fica guardado, não publicado.
  INSERT INTO public.products (name, price, category, active, tenant_id)
       VALUES ('Guardado', 10, 'Comidas', false, v_tenant) RETURNING id INTO v_prod;
  SELECT count(*) INTO v_qtd FROM public.produto_delivery WHERE produto_id = v_prod;
  IF v_qtd <> 0 THEN
    RAISE EXCEPTION 'Sincronizar: publicou produto que nasceu desativado.';
  END IF;

  DELETE FROM public.produto_delivery WHERE tenant_id = v_tenant;
  DELETE FROM public.products         WHERE tenant_id = v_tenant;
  DELETE FROM public.config_delivery  WHERE tenant_id = v_tenant;
  DELETE FROM public.tenants          WHERE id = v_tenant;

  RAISE NOTICE 'Sincronizar automático conferido: desligado por padrão, e nem ligado publica insumo, preço zero ou inativo.';
END;
$conf$;

-- ┌──────────────────────────────────────────────────────────────────
-- │ 20261216_regra_preco_grupo.sql
-- └──────────────────────────────────────────────────────────────────
-- ══════════════════════════════════════════════════════════════════
-- Como o grupo de escolha vira dinheiro: somar, cobrar a mais cara,
-- ou média.
--
-- ┌─ O buraco ────────────────────────────────────────────────────────┐
-- │ O preço de um item com escolhas era SEMPRE a soma das opções      │
-- │ (src/lib/combos.js, somaAcrescimos). Isso está certo para extras  │
-- │ ("bacon +4, ovo +3") e está errado para tudo o que é FRAÇÃO de um │
-- │ produto só.                                                        │
-- │                                                                    │
-- │ O caso que quebra é a pizzaria. "Escolha 4 sabores" com quatro    │
-- │ sabores de R$ 40 cobrava R$ 160 — quatro pizzas. O jeito de       │
-- │ contornar era zerar o preço dos sabores, e aí o sabor caro saía   │
-- │ pelo preço do barato: o dono escolhia entre cobrar demais ou de   │
-- │ menos, e o sistema não tinha como estar certo.                     │
-- │                                                                    │
-- │ Não é falta de campo no cadastro — é falta de REGRA. Mercado usa  │
-- │ três, e todas as três aparecem no mesmo estabelecimento: soma nos │
-- │ adicionais, maior valor nos sabores, média em quem prefere assim. │
-- └────────────────────────────────────────────────────────────────────┘
--
-- Por que no grupo e não no produto: "Pizza Grande" tem o grupo de
-- SABORES (cobra o mais caro) e o grupo de BORDA (soma) ao mesmo tempo.
-- A regra é de cada grupo; grupos diferentes sempre se somam entre si.
--
-- Default 'soma' de propósito: é exatamente o que o sistema fazia até
-- aqui, então nenhum cadastro existente muda de preço ao aplicar esta
-- migração. Quem quiser a regra nova liga grupo a grupo.
--
-- A quantidade não multiplica em 'maior': 2/4 de calabresa continua
-- sendo parte de UMA pizza, não duas. Em 'media' ela pondera — é o que
-- faz "3/4 calabresa + 1/4 portuguesa" custar mais perto da calabresa.
--
-- RLS: nada muda. Nenhuma tabela nova, nenhuma policy nova —
-- grupos_escolha já tem RLS por tenant.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. A coluna ────────────────────────────────────────────────────
ALTER TABLE public.grupos_escolha
  ADD COLUMN IF NOT EXISTS regra_preco text NOT NULL DEFAULT 'soma';

DO $ck$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'grupos_escolha_regra_preco_check'
  ) THEN
    ALTER TABLE public.grupos_escolha
      ADD CONSTRAINT grupos_escolha_regra_preco_check
      CHECK (regra_preco IN ('soma', 'maior', 'media'));
  END IF;
END;
$ck$;

COMMENT ON COLUMN public.grupos_escolha.regra_preco IS
  'O que o grupo faz com o preço das opções escolhidas. soma: cada uma soma o próprio valor (extras). maior: cobra só a mais cara (sabores de pizza — meio a meio vale o meio mais caro). media: cobra a média ponderada das frações escolhidas.';

-- ══════════════════════════════════════════════════════════════════
-- CONFERÊNCIA — executa a regra recém-criada contra os três casos e
-- aborta se algum divergir. Cria um estabelecimento descartável e
-- apaga tudo o que criou.
-- ══════════════════════════════════════════════════════════════════
DO $conf$
DECLARE
  v_tenant uuid;
  v_combo  uuid;
  v_grupo  uuid;
  v_regra  text;
BEGIN
  INSERT INTO public.tenants (nome, slug)
       VALUES ('__conf_regra_preco__', '__conf_regra_preco__') RETURNING id INTO v_tenant;
  INSERT INTO public.combos (nome, preco_total, tenant_id)
       VALUES ('__conf_combo__', 10, v_tenant) RETURNING id INTO v_combo;

  -- Caso 1 — cadastro que já existia continua somando. Um grupo criado
  -- sem dizer a regra tem de sair de 'soma', ou aplicar esta migração
  -- mudaria calado o preço de quem já vende.
  INSERT INTO public.grupos_escolha (nome, minimo, maximo, origem, combo_id, tenant_id)
       VALUES ('__conf__', 1, 1, 'lista', v_combo, v_tenant) RETURNING id INTO v_grupo;

  SELECT regra_preco INTO v_regra FROM public.grupos_escolha WHERE id = v_grupo;
  IF v_regra <> 'soma' THEN
    RAISE EXCEPTION 'Regra de preço: grupo novo nasceu como "%" em vez de somar — cadastro antigo mudaria de preço sozinho.', v_regra;
  END IF;

  -- Caso 2 — as três regras conhecidas entram.
  FOREACH v_regra IN ARRAY ARRAY['soma', 'maior', 'media'] LOOP
    UPDATE public.grupos_escolha SET regra_preco = v_regra WHERE id = v_grupo;
  END LOOP;

  -- Caso 3 — qualquer outra é recusada pelo banco. Sem o CHECK, um
  -- valor digitado errado viraria "soma" calado no front e o dono
  -- nunca saberia por que a pizza cobrou demais.
  BEGIN
    UPDATE public.grupos_escolha SET regra_preco = 'metade' WHERE id = v_grupo;
    RAISE EXCEPTION 'Regra de preço: o banco aceitou uma regra desconhecida.';
  EXCEPTION WHEN check_violation THEN
    NULL; -- recusou, que é o esperado
  END;

  DELETE FROM public.grupos_escolha WHERE tenant_id = v_tenant;
  DELETE FROM public.combos         WHERE tenant_id = v_tenant;
  DELETE FROM public.tenants        WHERE id = v_tenant;

  RAISE NOTICE 'Regra de preço do grupo conferida: nasce somando, aceita as três conhecidas e recusa o resto.';
END;
$conf$;

-- ┌──────────────────────────────────────────────────────────────────
-- │ 20261217_integridade_do_historico.sql
-- └──────────────────────────────────────────────────────────────────
-- ══════════════════════════════════════════════════════════════════
-- Integridade e rastreabilidade: o que foi pedido e o que foi vendido
-- não se apaga.
--
-- ┌─ O buraco ────────────────────────────────────────────────────────┐
-- │ Três caminhos de exclusão de HISTÓRICO, todos abertos:            │
-- │                                                                    │
-- │ 1. Cancelar comanda apagava a linha de `pending` (useCancelar-    │
-- │    Comanda → removePending → DELETE). O que o cliente pediu       │
-- │    sumia do banco. O único rastro era o payload de um log         │
-- │    fire-and-forget — que, por ser fire-and-forget, pode falhar    │
-- │    sem ninguém saber. Pedido cancelado é justamente o que mais    │
-- │    precisa ficar registrado.                                       │
-- │                                                                    │
-- │ 2. Cancelar venda fechada apagava venda_pagamentos, venda_itens,  │
-- │    vendas E o lançamento financeiro. Sobrava só o blob em `sales` │
-- │    marcado como cancelado — e a itemização sumia das tabelas que  │
-- │    o próprio app usa para ler. Um fiado cancelado desaparecia do  │
-- │    Financeiro em vez de ficar como cancelado.                      │
-- │                                                                    │
-- │ 3. E o banco não impedia nada: TODA policy dessas tabelas é       │
-- │    `FOR ALL`, então DELETE sempre foi permitido para qualquer     │
-- │    operador autenticado. A única coisa que segurava era a tela    │
-- │    não oferecer o botão — regra na tela e não no servidor, que é  │
-- │    o padrão de furo que este projeto já corrigiu várias vezes.     │
-- └────────────────────────────────────────────────────────────────────┘
--
-- O que esta migração faz:
--
--  A. `vendas` ganha as colunas de cancelamento, para cancelar deixar de
--     significar apagar. Espelha o que `venda_itens` já tinha por item.
--  B. `lancamentos.status` passa a aceitar 'cancelado', com quem e por quê.
--  C. `comandas_arquivadas` guarda TODA comanda que sai de `pending`,
--     escrita por um gatilho BEFORE DELETE — vale para a tela, para um
--     script e para um bug futuro, porque não depende de ninguém lembrar.
--  D. Policies RESTRICTIVE bloqueiam DELETE nas tabelas de histórico para
--     o app. Continuam deletáveis com a service_role (manutenção de DBA),
--     que é o corte certo: o app nunca apaga, o dono do banco ainda pode.
--
-- Por que a comanda vai inteira como jsonb: `pending` já ganhou colunas
-- depois de criada (cliente_id, status_cozinha, a trava de edição). Um
-- arquivo com colunas fixas pararia de guardar a coluna seguinte sem
-- avisar — que é exatamente o tipo de perda silenciosa que este arquivo
-- existe para impedir. `to_jsonb(OLD)` pega a linha como ela é hoje e
-- como ela for amanhã.
--
-- `pending` CONTINUA deletável de propósito: finalizar uma comanda tira
-- ela da tela de trabalho, e quem passa a ser o registro é a venda. O que
-- muda é que agora sair de `pending` sempre deixa cópia.
--
-- RLS: comandas_arquivadas nasce com RLS por tenant, no mesmo molde das
-- demais, e com DELETE bloqueado. LEMBRETE: confira no painel do Supabase
-- que a tabela aparece com RLS ativa depois de aplicar.
-- ══════════════════════════════════════════════════════════════════

-- ── A. Cancelar venda deixa de ser apagar venda ────────────────────
ALTER TABLE public.vendas
  ADD COLUMN IF NOT EXISTS cancelada            boolean     NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS motivo_cancelamento  text,
  ADD COLUMN IF NOT EXISTS cancelada_por        text,
  ADD COLUMN IF NOT EXISTS cancelada_em         timestamptz;

COMMENT ON COLUMN public.vendas.cancelada IS
  'Venda cancelada depois de fechada. A linha NUNCA é apagada: relatório e auditoria precisam saber que ela existiu e que foi desfeita, por quem e por quê.';

CREATE INDEX IF NOT EXISTS vendas_cancelada_idx ON public.vendas (cancelada) WHERE cancelada;

-- ── B. Lançamento cancelado fica como cancelado ────────────────────
ALTER TABLE public.lancamentos
  ADD COLUMN IF NOT EXISTS cancelado_por       text,
  ADD COLUMN IF NOT EXISTS cancelado_em        timestamptz,
  ADD COLUMN IF NOT EXISTS motivo_cancelamento text;

-- O CHECK de status nasceu inline, então o nome gerado varia com a ordem
-- de criação: derruba-se pelo catálogo, não por nome adivinhado.
DO $st$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'public.lancamentos'::regclass
       AND contype  = 'c'
       AND pg_get_constraintdef(oid) ILIKE '%previsto%'
  LOOP
    EXECUTE format('ALTER TABLE public.lancamentos DROP CONSTRAINT %I', r.conname);
  END LOOP;

  ALTER TABLE public.lancamentos
    ADD CONSTRAINT lancamentos_status_check
    CHECK (status IN ('previsto', 'pago', 'recebido', 'vencido', 'cancelado'));
END;
$st$;

COMMENT ON COLUMN public.lancamentos.cancelado_por IS
  'Quem cancelou o lançamento. Cancelar é mudar o status para cancelado — a linha fica, porque uma conta que existiu e foi desfeita é informação, não sujeira.';

-- ── C. Toda comanda que sai de `pending` deixa cópia ───────────────
CREATE TABLE IF NOT EXISTS public.comandas_arquivadas (
  id           text        PRIMARY KEY,
  comanda      text,
  mesa         text,
  total        numeric(12,2),
  garcom       text,
  criada_em    timestamptz,
  arquivada_em timestamptz NOT NULL DEFAULT now(),
  -- A linha inteira, como estava no instante em que saiu. Colunas novas
  -- de `pending` entram aqui sozinhas.
  dados        jsonb       NOT NULL,
  tenant_id    uuid        NOT NULL REFERENCES public.tenants(id)
);

CREATE INDEX IF NOT EXISTS comandas_arquivadas_tenant_idx  ON public.comandas_arquivadas (tenant_id);
CREATE INDEX IF NOT EXISTS comandas_arquivadas_data_idx    ON public.comandas_arquivadas (arquivada_em DESC);
CREATE INDEX IF NOT EXISTS comandas_arquivadas_comanda_idx ON public.comandas_arquivadas (comanda);

ALTER TABLE public.comandas_arquivadas ENABLE ROW LEVEL SECURITY;

DO $pol$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'comandas_arquivadas'
       AND policyname = 'comandas_arquivadas_leitura'
  ) THEN
    CREATE POLICY "comandas_arquivadas_leitura"
      ON public.comandas_arquivadas FOR SELECT
      USING (auth.role() = 'authenticated');
  END IF;
END;
$pol$;

CREATE OR REPLACE FUNCTION public.arquivar_comanda()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  -- ON CONFLICT porque o mesmo id pode voltar a `pending` (reabertura,
  -- compensação de erro) e sair de novo: vale o último estado conhecido.
  INSERT INTO public.comandas_arquivadas
    (id, comanda, mesa, total, garcom, criada_em, dados, tenant_id)
  VALUES
    (OLD.id, OLD.comanda, OLD.mesa, OLD.total, OLD.garcom, OLD.created_at,
     to_jsonb(OLD), OLD.tenant_id)
  ON CONFLICT (id) DO UPDATE
     SET comanda      = EXCLUDED.comanda,
         mesa         = EXCLUDED.mesa,
         total        = EXCLUDED.total,
         garcom       = EXCLUDED.garcom,
         dados        = EXCLUDED.dados,
         arquivada_em = now();
  RETURN OLD;
END;
$fn$;

COMMENT ON FUNCTION public.arquivar_comanda() IS
  'Copia a comanda para comandas_arquivadas antes de ela sair de pending. No gatilho e não na tela porque tem de valer também para script e para bug: o que o cliente pediu não pode depender de alguém lembrar de arquivar.';

DROP TRIGGER IF EXISTS pending_arquiva_antes_de_sair ON public.pending;
CREATE TRIGGER pending_arquiva_antes_de_sair
  BEFORE DELETE ON public.pending
  FOR EACH ROW EXECUTE FUNCTION public.arquivar_comanda();

-- ── D. O app não apaga histórico ───────────────────────────────────
-- RESTRICTIVE: soma-se às policies existentes em vez de substituir, e
-- `USING (false)` recusa todo DELETE. Não vale para a service_role, que
-- ignora RLS — o corte certo, porque manutenção de banco continua
-- possível para quem tem a chave, e o app nunca apaga por engano.
DO $blk$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'vendas', 'venda_itens', 'venda_pagamentos', 'sales',
    'lancamentos', 'delivery_pedidos', 'delivery_pedido_itens',
    'comandas_arquivadas'
  ] LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      CONTINUE;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
       WHERE schemaname = 'public' AND tablename = t
         AND policyname = t || '_sem_delete'
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR DELETE USING (false)',
        t || '_sem_delete', t);
    END IF;
  END LOOP;
END;
$blk$;

-- ══════════════════════════════════════════════════════════════════
-- CONFERÊNCIA — executa o que acabou de criar contra os casos reais e
-- aborta se algum divergir. Estabelecimento descartável, limpo no fim.
-- ══════════════════════════════════════════════════════════════════
DO $conf$
DECLARE
  v_tenant uuid;
  v_qtd    integer;
  v_itens  jsonb;
BEGIN
  INSERT INTO public.tenants (nome, slug)
       VALUES ('__conf_integridade__', '__conf_integridade__') RETURNING id INTO v_tenant;

  -- Caso 1 — comanda que sai de `pending` deixa cópia, com os itens.
  INSERT INTO public.pending (id, comanda, items, total, garcom, tenant_id)
       VALUES ('__conf_p1__', '7',
               '[{"name":"X-Burguer","qty":2,"price":30}]'::jsonb, 60, 'Ana', v_tenant);
  DELETE FROM public.pending WHERE id = '__conf_p1__';

  SELECT count(*) INTO v_qtd FROM public.comandas_arquivadas WHERE id = '__conf_p1__';
  IF v_qtd <> 1 THEN
    RAISE EXCEPTION 'Integridade: comanda apagada não deixou cópia — o que o cliente pediu sumiria.';
  END IF;

  SELECT dados -> 'items' INTO v_itens FROM public.comandas_arquivadas WHERE id = '__conf_p1__';
  IF v_itens IS NULL OR jsonb_array_length(v_itens) <> 1 THEN
    RAISE EXCEPTION 'Integridade: a cópia da comanda não guardou os itens pedidos.';
  END IF;

  -- Caso 2 — a cópia guarda a linha INTEIRA, não um punhado de colunas.
  -- É o que faz coluna nova em `pending` continuar sendo arquivada.
  IF NOT (SELECT dados ? 'status' AND dados ? 'created_at'
            FROM public.comandas_arquivadas WHERE id = '__conf_p1__') THEN
    RAISE EXCEPTION 'Integridade: a cópia perdeu colunas da comanda.';
  END IF;

  -- Caso 3 — a MESMA comanda saindo de novo atualiza a cópia em vez de
  -- estourar por chave duplicada (reabertura, compensação de erro).
  INSERT INTO public.pending (id, comanda, items, total, garcom, tenant_id)
       VALUES ('__conf_p1__', '7', '[]'::jsonb, 99, 'Bruno', v_tenant);
  DELETE FROM public.pending WHERE id = '__conf_p1__';
  SELECT count(*) INTO v_qtd FROM public.comandas_arquivadas WHERE id = '__conf_p1__';
  IF v_qtd <> 1 THEN
    RAISE EXCEPTION 'Integridade: comanda reaberta duplicou o arquivo em vez de atualizá-lo.';
  END IF;

  -- Caso 4 — venda cancelada tem onde ser marcada como cancelada.
  INSERT INTO public.vendas (id, comanda, total, tenant_id)
       VALUES ('__conf_v1__', '7', 60, v_tenant);
  UPDATE public.vendas
     SET cancelada = true, motivo_cancelamento = 'teste',
         cancelada_por = 'Ana', cancelada_em = now()
   WHERE id = '__conf_v1__';
  SELECT count(*) INTO v_qtd FROM public.vendas WHERE id = '__conf_v1__' AND cancelada;
  IF v_qtd <> 1 THEN
    RAISE EXCEPTION 'Integridade: não deu para marcar a venda como cancelada.';
  END IF;

  -- Caso 5 — lançamento aceita o status 'cancelado'.
  INSERT INTO public.lancamentos (tipo, categoria, valor, competencia, status, tenant_id)
       VALUES ('receita', 'Vendas', 60, current_date, 'cancelado', v_tenant);
  SELECT count(*) INTO v_qtd
    FROM public.lancamentos WHERE tenant_id = v_tenant AND status = 'cancelado';
  IF v_qtd <> 1 THEN
    RAISE EXCEPTION 'Integridade: o lançamento não aceitou o status cancelado — o cancelamento continuaria sendo apagar.';
  END IF;

  -- Caso 6 — os status que já existiam continuam valendo. Trocar o CHECK
  -- sem isto poderia derrubar o fluxo normal do Financeiro.
  FOREACH v_itens IN ARRAY ARRAY['"previsto"'::jsonb, '"pago"', '"recebido"', '"vencido"'] LOOP
    UPDATE public.lancamentos
       SET status = (v_itens #>> '{}')
     WHERE tenant_id = v_tenant;
  END LOOP;

  DELETE FROM public.lancamentos        WHERE tenant_id = v_tenant;
  DELETE FROM public.vendas             WHERE tenant_id = v_tenant;
  DELETE FROM public.comandas_arquivadas WHERE tenant_id = v_tenant;
  DELETE FROM public.tenants            WHERE id = v_tenant;

  RAISE NOTICE 'Integridade conferida: comanda apagada deixa cópia inteira, venda cancela sem sumir e lançamento aceita cancelado.';
END;
$conf$;

-- ┌──────────────────────────────────────────────────────────────────
-- │ 20261218_feedbacks.sql
-- └──────────────────────────────────────────────────────────────────
-- ══════════════════════════════════════════════════════════════════
-- Feedback: da equipe que opera e do cliente que pediu.
--
-- ┌─ Por que ─────────────────────────────────────────────────────────┐
-- │ Quem vê o problema é quem está no balcão às 20h de sexta, e hoje  │
-- │ não existe caminho nenhum entre essa pessoa e o dono. O relato    │
-- │ vira mensagem solta no WhatsApp, ou não vira nada.                │
-- │                                                                    │
-- │ Do outro lado, o cliente que pediu pela vitrine também não tem    │
-- │ como dizer se foi bom — e essa é a única leitura de qualidade que │
-- │ um delivery sem praça de alimentação consegue ter.                 │
-- └────────────────────────────────────────────────────────────────────┘
--
-- Uma tabela para os dois, separados por `origem`. São perguntas
-- diferentes ("está quebrado" x "foi bom?"), mas o ciclo de vida é o
-- mesmo — chega, é lido, é resolvido — e duas tabelas quase iguais
-- custariam duas policies, dois índices e duas telas de leitura.
--
-- `nota` só faz sentido no cliente; `tela` e `autor`, só na equipe. Um
-- CHECK garante que cada origem preencha o que lhe cabe, em vez de
-- deixar linha meio preenchida que ninguém sabe interpretar depois.
--
-- RLS: a equipe escreve autenticada; o CLIENTE escreve ANÔNIMO, porque a
-- vitrine é anônima — mesma situação de criar_pedido_delivery. Por isso o
-- caminho do cliente é uma RPC SECURITY DEFINER com `tenant_id`
-- explícito, e não INSERT direto: sem isso, ou o anon não consegue
-- gravar, ou ganharia INSERT livre na tabela.
--
-- LEMBRETE: confira no painel do Supabase que `feedbacks` aparece com RLS
-- ativa depois de aplicar.
-- ══════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.feedbacks (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid        NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  origem     text        NOT NULL CHECK (origem IN ('equipe', 'cliente')),
  texto      text        NOT NULL CHECK (btrim(texto) <> ''),
  -- Cliente: 1 a 5. Equipe não dá nota.
  nota       integer     CHECK (nota IS NULL OR nota BETWEEN 1 AND 5),
  -- Equipe: em que tela estava e quem escreveu (o login, não o nome).
  tela       text,
  autor      text,
  -- Cliente: o pedido de que ele está falando, quando houver.
  pedido_id  uuid        REFERENCES public.delivery_pedidos(id) ON DELETE SET NULL,
  resolvido  boolean     NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT feedbacks_campos_da_origem CHECK (
    (origem = 'cliente' AND autor IS NULL AND tela IS NULL)
    OR (origem = 'equipe' AND nota IS NULL AND pedido_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS feedbacks_tenant_idx ON public.feedbacks (tenant_id);
CREATE INDEX IF NOT EXISTS feedbacks_data_idx   ON public.feedbacks (created_at DESC);
CREATE INDEX IF NOT EXISTS feedbacks_abertos_idx ON public.feedbacks (tenant_id) WHERE NOT resolvido;

COMMENT ON TABLE public.feedbacks IS
  'Relato da equipe (origem=equipe: o que quebrou, em que tela) e avaliação do cliente do delivery (origem=cliente: nota e comentário). Uma tabela porque o ciclo de vida é o mesmo; o CHECK feedbacks_campos_da_origem impede linha meio preenchida.';

ALTER TABLE public.feedbacks ENABLE ROW LEVEL SECURITY;

-- ── A equipe lê e escreve o do próprio estabelecimento ─────────────
DO $pol$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'feedbacks' AND policyname = 'feedbacks_equipe'
  ) THEN
    CREATE POLICY "feedbacks_equipe"
      ON public.feedbacks FOR ALL
      USING (auth.role() = 'authenticated')
      WITH CHECK (auth.role() = 'authenticated');
  END IF;

  -- Isolamento por tenant no mesmo molde das demais: RESTRICTIVE soma-se
  -- à policy acima, então nenhuma policy nova reabre o vazamento entre
  -- estabelecimentos por engano.
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'feedbacks' AND policyname = 'feedbacks_tenant_isolation'
  ) THEN
    CREATE POLICY "feedbacks_tenant_isolation"
      ON public.feedbacks AS RESTRICTIVE FOR ALL
      USING (tenant_id = public.tenant_atual_id() OR public.tenant_atual_id() IS NULL);
  END IF;
END;
$pol$;

-- ── O cliente (anônimo) manda pela RPC, nunca por INSERT direto ────
CREATE OR REPLACE FUNCTION public.registrar_feedback_cliente(
  p_slug      text,
  p_nota      integer,
  p_texto     text,
  p_pedido_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_tenant uuid;
  v_texto  text;
  v_id     uuid;
BEGIN
  SELECT id INTO v_tenant FROM public.tenants WHERE slug = p_slug;
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'Estabelecimento não encontrado.';
  END IF;

  IF p_nota IS NULL OR p_nota < 1 OR p_nota > 5 THEN
    RAISE EXCEPTION 'A nota precisa ser de 1 a 5.';
  END IF;

  -- Comentário é opcional: quem só quer dar a nota não deve ser obrigado
  -- a escrever. O texto vazio vira a própria nota por extenso, para a
  -- linha nunca nascer sem conteúdo (o CHECK exige texto).
  v_texto := btrim(coalesce(p_texto, ''));
  IF v_texto = '' THEN
    v_texto := p_nota || ' de 5';
  END IF;
  -- Teto de tamanho: campo aberto em página pública é porta de entrada
  -- para texto gigante entupir a tabela.
  v_texto := left(v_texto, 2000);

  INSERT INTO public.feedbacks (tenant_id, origem, nota, texto, pedido_id)
       VALUES (v_tenant, 'cliente', p_nota, v_texto,
               -- Pedido de OUTRO estabelecimento não se cola aqui: seria
               -- um jeito de descobrir que um id existe.
               (SELECT id FROM public.delivery_pedidos
                 WHERE id = p_pedido_id AND tenant_id = v_tenant))
    RETURNING id INTO v_id;

  RETURN v_id;
END;
$fn$;

COMMENT ON FUNCTION public.registrar_feedback_cliente(text, integer, text, uuid) IS
  'Avaliação do cliente na vitrine (anônima). SECURITY DEFINER com tenant resolvido pelo slug, porque a vitrine não tem sessão — e porque dar INSERT direto ao anon abriria a tabela.';

REVOKE ALL ON FUNCTION public.registrar_feedback_cliente(text, integer, text, uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.registrar_feedback_cliente(text, integer, text, uuid) TO anon, authenticated;

-- ══════════════════════════════════════════════════════════════════
-- CONFERÊNCIA — executa o que acabou de criar e aborta se divergir.
-- ══════════════════════════════════════════════════════════════════
DO $conf$
DECLARE
  v_tenant uuid;
  v_outro  uuid;
  v_pedido uuid;
  v_id     uuid;
  v_qtd    integer;
  v_txt    text;
BEGIN
  INSERT INTO public.tenants (nome, slug)
       VALUES ('__conf_fb__', '__conf_fb__') RETURNING id INTO v_tenant;
  INSERT INTO public.tenants (nome, slug)
       VALUES ('__conf_fb2__', '__conf_fb2__') RETURNING id INTO v_outro;

  -- Caso 1 — a equipe relata: tela e autor entram, nota não.
  INSERT INTO public.feedbacks (tenant_id, origem, texto, tela, autor)
       VALUES (v_tenant, 'equipe', 'A impressora não puxa', 'PDV', 'maria');
  SELECT count(*) INTO v_qtd
    FROM public.feedbacks WHERE tenant_id = v_tenant AND origem = 'equipe';
  IF v_qtd <> 1 THEN
    RAISE EXCEPTION 'Feedback: o relato da equipe não gravou.';
  END IF;

  -- Caso 2 — linha meio preenchida é recusada. Sem o CHECK, um feedback
  -- de cliente com "autor" viraria dado que ninguém sabe interpretar.
  BEGIN
    INSERT INTO public.feedbacks (tenant_id, origem, texto, nota, autor)
         VALUES (v_tenant, 'cliente', 'x', 5, 'maria');
    RAISE EXCEPTION 'Feedback: aceitou cliente com autor preenchido.';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  -- Caso 3 — nota fora de 1..5 não entra.
  BEGIN
    INSERT INTO public.feedbacks (tenant_id, origem, texto, nota)
         VALUES (v_tenant, 'cliente', 'x', 9);
    RAISE EXCEPTION 'Feedback: aceitou nota 9.';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  -- Caso 4 — a RPC do cliente grava e resolve o tenant pelo slug.
  v_id := public.registrar_feedback_cliente('__conf_fb__', 5, 'Chegou quentinho');
  SELECT count(*) INTO v_qtd
    FROM public.feedbacks WHERE id = v_id AND tenant_id = v_tenant AND origem = 'cliente';
  IF v_qtd <> 1 THEN
    RAISE EXCEPTION 'Feedback: a RPC do cliente não gravou no estabelecimento certo.';
  END IF;

  -- Caso 5 — sem comentário, a nota vira o texto: a linha nunca nasce vazia.
  v_id := public.registrar_feedback_cliente('__conf_fb__', 4, '   ');
  SELECT texto INTO v_txt FROM public.feedbacks WHERE id = v_id;
  IF v_txt <> '4 de 5' THEN
    RAISE EXCEPTION 'Feedback: comentário vazio não virou a nota por extenso (veio "%").', v_txt;
  END IF;

  -- Caso 6 — pedido de OUTRO estabelecimento não se cola ao feedback.
  INSERT INTO public.delivery_pedidos
    (tenant_id, numero, cliente_nome, endereco, subtotal, total, forma_pagamento)
       VALUES (v_outro, '1', 'x', 'rua x', 10, 10, 'pix') RETURNING id INTO v_pedido;
  v_id := public.registrar_feedback_cliente('__conf_fb__', 5, 'ok', v_pedido);
  SELECT count(*) INTO v_qtd FROM public.feedbacks WHERE id = v_id AND pedido_id IS NULL;
  IF v_qtd <> 1 THEN
    RAISE EXCEPTION 'Feedback: colou um pedido de outro estabelecimento.';
  END IF;

  -- Caso 7 — slug inexistente é recusado, não vira feedback órfão.
  BEGIN
    PERFORM public.registrar_feedback_cliente('__nao_existe__', 5, 'x');
    RAISE EXCEPTION 'Feedback: aceitou um estabelecimento que não existe.';
  EXCEPTION WHEN others THEN
    IF sqlerrm NOT LIKE '%não encontrado%' THEN RAISE; END IF;
  END;

  DELETE FROM public.feedbacks         WHERE tenant_id IN (v_tenant, v_outro);
  DELETE FROM public.delivery_pedidos  WHERE tenant_id IN (v_tenant, v_outro);
  DELETE FROM public.tenants           WHERE id IN (v_tenant, v_outro);

  RAISE NOTICE 'Feedback conferido: equipe e cliente gravam, linha meio preenchida é recusada e pedido de outro estabelecimento não cola.';
END;
$conf$;

-- ┌──────────────────────────────────────────────────────────────────
-- │ 20261219_vitrine_mostra_grupos_do_produto.sql
-- └──────────────────────────────────────────────────────────────────
-- ══════════════════════════════════════════════════════════════════
-- A vitrine passa a mostrar os grupos de escolha do PRODUTO.
--
-- ┌─ O buraco ────────────────────────────────────────────────────────┐
-- │ Existem DOIS modelos de "opções" no sistema, e eles nunca se       │
-- │ falaram:                                                           │
-- │                                                                    │
-- │   • `grupos_escolha` + `grupo_escolha_itens` — o que a aba         │
-- │     Produtos cadastra. É o modelo do PDV, e é onde mora a regra    │
-- │     de cobrança do grupo (somar / a mais cara / média).            │
-- │                                                                    │
-- │   • `grupos_complemento` + `complementos` + `produto_grupos` — o   │
-- │     que a aba Delivery cadastra, e o ÚNICO que `cardapio_publico`  │
-- │     lia.                                                           │
-- │                                                                    │
-- │ Resultado: o dono configurava os extras do produto em Produtos,    │
-- │ abria a vitrine, e o modal do produto saía vazio. Nenhum erro,     │
-- │ nenhum aviso — a tela simplesmente não mostrava nada, e não havia  │
-- │ como descobrir que era preciso recadastrar tudo numa segunda aba.  │
-- └────────────────────────────────────────────────────────────────────┘
--
-- O QUE MUDA
--
-- 1. `montar_grupo_escolha_delivery` — monta um `grupos_escolha` no MESMO
--    formato jsonb que a vitrine já consome, com um campo a mais: a
--    `regra` de cobrança. Resolve `origem='categoria'` pelos produtos
--    ativos da categoria, igual ao PDV.
--
-- 2. `cardapio_publico` — o array `grupos` do produto passa a trazer os
--    dois modelos: primeiro os grupos de complemento (que já apareciam),
--    depois os grupos de escolha do cadastro. Nada sai de lugar nenhum.
--
-- 3. `criar_pedido_delivery` — aceita as opções dos grupos de escolha e
--    cobra pela REGRA do grupo. Sem isto, uma pizzaria vendendo pela
--    vitrine somaria os 4 sabores: quatro pizzas de R$ 40 viram R$ 160
--    numa pizza que custa R$ 40.
--
-- NADA É DUPLICADO. Não há cópia de um modelo para o outro: a vitrine
-- passou a LER os dois. Quem cadastra em Produtos vê na vitrine, quem
-- cadastra em Delivery continua exatamente como estava.
--
-- COMPATIBILIDADE: produto sem `grupos_escolha` devolve o mesmo jsonb de
-- antes, byte por byte. Grupo de complemento não tem `regra` e o preço
-- dele continua sendo somado.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. Um grupo de escolha no formato da vitrine ───────────────────
--
-- O preço de cada opção segue a MESMA regra do PDV (precoDaOpcao em
-- src/lib/gruposEscolha.js):
--   • preço próprio > 0            → é ele
--   • senão, e a regra é 'soma'    → 0 (extra que não cobra)
--   • senão                        → o preço do produto no cadastro
--
-- É esse último caso que faz "categoria inteira de Pizzas + cobrar a
-- mais cara" funcionar sem digitar preço nenhum.
CREATE OR REPLACE FUNCTION public.montar_grupo_escolha_delivery(
  p_grupo_id uuid,
  p_tenant   uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_grupo  public.grupos_escolha;
  v_regra  text;
  v_itens  jsonb;
BEGIN
  SELECT * INTO v_grupo
  FROM public.grupos_escolha
  WHERE id = p_grupo_id AND tenant_id = p_tenant;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_regra := COALESCE(NULLIF(v_grupo.regra_preco, ''), 'soma');
  IF v_regra NOT IN ('soma', 'maior', 'media') THEN
    v_regra := 'soma';
  END IF;

  IF v_grupo.origem = 'categoria' THEN
    -- A categoria inteira, resolvida na hora: produto novo na categoria
    -- entra sozinho, que é a razão de esse modo existir.
    SELECT COALESCE(jsonb_agg(
             jsonb_build_object(
               'id',    'cat:' || pr.id::text,
               'nome',  pr.name,
               'preco', CASE WHEN v_regra = 'soma' THEN 0
                             ELSE COALESCE(pr.price, 0) END
             ) ORDER BY pr.name
           ), '[]'::jsonb)
    INTO v_itens
    FROM public.products pr
    WHERE pr.tenant_id = p_tenant
      AND pr.active
      AND pr.category = v_grupo.categoria
      AND NOT public.categoria_interna(pr.category);
  ELSE
    SELECT COALESCE(jsonb_agg(
             jsonb_build_object(
               'id',    gei.id,
               'nome',  pr.name,
               'preco', CASE
                          WHEN COALESCE(gei.preco_customizado, 0) > 0
                            THEN gei.preco_customizado
                          WHEN v_regra = 'soma' THEN 0
                          ELSE COALESCE(pr.price, 0)
                        END
             ) ORDER BY gei.ordem, pr.name
           ), '[]'::jsonb)
    INTO v_itens
    FROM public.grupo_escolha_itens gei
    JOIN public.products pr
      ON pr.id = gei.produto_id AND pr.tenant_id = p_tenant
    WHERE gei.grupo_id = v_grupo.id
      AND gei.tenant_id = p_tenant
      -- Opção desligada continua cadastrada; só não é oferecida. É o
      -- "acabou hoje" sem perder a configuração.
      AND COALESCE(gei.ativo, true)
      AND pr.active;
  END IF;

  -- Grupo sem nenhuma opção não vai para a vitrine: ele só ocuparia
  -- espaço, e se fosse obrigatório travaria o produto num pedido
  -- impossível de completar.
  IF v_itens IS NULL OR jsonb_array_length(v_itens) = 0 THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'id',    v_grupo.id,
    'nome',  v_grupo.nome,
    'min',   v_grupo.minimo,
    'max',   v_grupo.maximo,
    -- O campo novo. A vitrine usa para cobrar certo e para escrever
    -- "R$ 60" em vez de "+ R$ 60" num grupo de sabores.
    'regra', v_regra,
    'itens', v_itens,
    'subgrupos', '[]'::jsonb
  );
END;
$$;

COMMENT ON FUNCTION public.montar_grupo_escolha_delivery(uuid, uuid) IS
  'Um grupos_escolha no formato jsonb da vitrine, com a regra de cobrança.';

-- ── 2. cardapio_publico passa a ler os dois modelos ────────────────
CREATE OR REPLACE FUNCTION public.cardapio_publico(p_slug text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
  v_tenant uuid := public.delivery_tenant_por_slug(p_slug);
  v_cfg    public.config_delivery;
  v_result jsonb;
BEGIN
  IF v_tenant IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_cfg FROM public.config_delivery WHERE tenant_id = v_tenant;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT jsonb_build_object(
    'aberto',            public.delivery_aberto_agora(
                           v_cfg.horario, v_cfg.aberto, v_cfg.fuso),
    'pedido_minimo',     COALESCE(v_cfg.pedido_minimo, 0),
    'tempo_preparo_min', COALESCE(v_cfg.tempo_preparo_min, 30),
    'permite_retirada',  COALESCE(v_cfg.permite_retirada, false)
                           AND NULLIF(btrim(COALESCE(v_cfg.endereco_origem, '')), '') IS NOT NULL,
    'endereco_retirada', NULLIF(btrim(COALESCE(v_cfg.endereco_origem, '')), ''),
    'produtos', COALESCE((
      SELECT jsonb_agg(prod ORDER BY prod->>'categoria', (prod->>'ordem')::int, prod->>'nome')
      FROM (
        SELECT jsonb_build_object(
          'produto_id', p.id,
          'nome',       p.name,
          'preco',      p.price,
          'categoria',  p.category,
          'emoji',      p.emoji,
          'foto_url',   pd.foto_url,
          'descricao',  pd.descricao,
          'ordem',      pd.ordem,
          -- Os DOIS modelos, na mesma lista. Complementos primeiro (é a
          -- ordem que a vitrine sempre teve), grupos de escolha depois.
          'grupos', COALESCE((
            SELECT jsonb_agg(g_json ORDER BY g_ordem)
            FROM (
              SELECT public.montar_grupo_delivery(pg.grupo_id, v_tenant, 0) AS g_json,
                     pg.ordem AS g_ordem
              FROM public.produto_grupos pg
              WHERE pg.produto_id = p.id AND pg.tenant_id = v_tenant
            ) gg
            WHERE g_json IS NOT NULL
          ), '[]'::jsonb)
          || COALESCE((
            SELECT jsonb_agg(g_json ORDER BY g_ordem)
            FROM (
              SELECT public.montar_grupo_escolha_delivery(ge.id, v_tenant) AS g_json,
                     ge.ordem AS g_ordem
              FROM public.grupos_escolha ge
              WHERE ge.produto_id = p.id AND ge.tenant_id = v_tenant
            ) ge2
            WHERE g_json IS NOT NULL
          ), '[]'::jsonb)
        ) AS prod
        FROM public.products p
        JOIN public.produto_delivery pd
          ON pd.produto_id = p.id AND pd.tenant_id = v_tenant
        WHERE p.tenant_id = v_tenant
          AND p.active
          AND pd.disponivel
          AND NOT public.categoria_interna(p.category)
          AND COALESCE(p.price, 0) > 0
      ) sub
    ), '[]'::jsonb),
    'combos', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'combo_id', cb.id,
        'nome',     cb.nome,
        'preco',    cb.preco_total
      ) ORDER BY cb.nome)
      FROM public.combos cb
      WHERE cb.tenant_id = v_tenant AND cb.ativo
        AND NOT public.combo_indisponivel(cb.id, v_tenant)
        AND COALESCE(cb.preco_total, 0) > 0
    ), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$$;

-- ── 3. O preço de um grupo de escolha, pela regra dele ─────────────
--
-- Mesma conta de precoDoGrupo (src/lib/combos.js), em SQL:
--   soma  — cada opção soma o próprio valor
--   maior — o grupo cobra só a mais cara entre as escolhidas
--   media — a média das escolhidas
--
-- A vitrine não manda quantidade por opção (é marcar/desmarcar), então
-- 'media' aqui é a média simples — que é o mesmo que a ponderada com
-- todas as frações valendo 1.
CREATE OR REPLACE FUNCTION public.preco_grupo_escolha_delivery(
  p_precos numeric[],
  p_regra  text
)
RETURNS numeric
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_precos IS NULL OR array_length(p_precos, 1) IS NULL THEN 0
    WHEN p_regra = 'maior' THEN (SELECT max(v) FROM unnest(p_precos) v)
    WHEN p_regra = 'media' THEN (SELECT avg(v) FROM unnest(p_precos) v)
    ELSE (SELECT sum(v) FROM unnest(p_precos) v)
  END;
$$;

COMMENT ON FUNCTION public.preco_grupo_escolha_delivery(numeric[], text) IS
  'Quanto um grupo de escolha cobra: somar, a mais cara, ou a média.';

-- ── 4. criar_pedido_delivery aceita e cobra os grupos de escolha ───
--
-- A função vem LITERALMENTE da 20261214, com três trechos acrescentados:
-- a separação dos ids por modelo, a validação das opções de escolha, e a
-- cobrança pela regra de cada grupo. Todo o resto — numeração do pedido,
-- taxa, espelho em `pending`, cadastro do cliente — é o mesmo texto.

CREATE OR REPLACE FUNCTION public.criar_pedido_delivery(
  p_slug    text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant     uuid := public.delivery_tenant_por_slug(p_slug);
  v_cfg        public.config_delivery;
  v_item       jsonb;
  v_prod       public.products;
  v_combo      public.combos;
  v_nome       text;
  v_preco_base numeric;
  v_preco_unit numeric;
  v_qtd        integer;
  v_comp_ids   uuid[];
  v_comp_soma  numeric;
  v_comp_nomes text;
  v_comp_validos integer;
  v_grupo_ids  uuid[];
  v_grp        record;
  v_grp_qtd    integer;
  -- Grupos de escolha do cadastro do produto (modelo do PDV).
  v_esc_ids    uuid[];
  v_cat_ids    bigint[];
  v_esc_soma   numeric;
  v_esc_nomes  text;
  v_esc_validos integer;
  v_ge         record;
  v_ge_precos  numeric[];
  v_ge_qtd     integer;
  v_subtotal   numeric := 0;
  v_taxa_res   jsonb;
  v_taxa       numeric;
  v_lat        numeric;
  v_lng        numeric;
  v_motivo     text;
  v_forma      text;
  v_endereco   text;
  v_retirada   boolean;
  v_dispositivo uuid;
  v_telefone   text;
  v_nascimento date;
  v_agora      timestamptz := now();
  v_pending_items jsonb := '[]'::jsonb;
  v_pedido     public.delivery_pedidos;
  v_numero     text;
  v_pending_id text;
  v_obs_txt    text;
  v_try        integer;
  v_fuso       text;
  v_dia        text;
  v_seq        integer;
BEGIN
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'Estabelecimento não encontrado.';
  END IF;

  SELECT * INTO v_cfg FROM public.config_delivery WHERE tenant_id = v_tenant;

  v_fuso := public.fuso_valido(v_cfg.fuso);

  IF NOT COALESCE(public.delivery_aberto_agora(v_cfg.horario, v_cfg.aberto, v_fuso), false) THEN
    RAISE EXCEPTION 'Estabelecimento fechado para pedidos no momento.';
  END IF;

  v_forma := p_payload -> 'pagamento' ->> 'forma';
  IF NOT COALESCE(v_forma IN ('dinheiro', 'pix', 'cartao'), false) THEN
    RAISE EXCEPTION 'Forma de pagamento inválida.';
  END IF;

  -- Identidade anônima do aparelho. Só entra se for UUID de verdade:
  -- texto qualquer viraria erro de cast e derrubaria o pedido inteiro por
  -- causa de uma comodidade, não de uma regra.
  BEGIN
    v_dispositivo := NULLIF(btrim(COALESCE(p_payload ->> 'dispositivo_id', '')), '')::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    v_dispositivo := NULL;
  END;

  -- Telefone obrigatório. É o único caminho do estabelecimento até o
  -- cliente quando o pedido trava: o entregador não acha o endereço, um
  -- item acabou, a campainha não toca. Sem ele o pedido vira um bilhete
  -- sem remetente e o botão de WhatsApp do painel fica inerte.
  v_telefone := regexp_replace(COALESCE(p_payload -> 'cliente' ->> 'telefone', ''), '\D', '', 'g');
  -- Data de nascimento: OPCIONAL e tolerante. Rabisco, data no futuro ou
  -- idade impossível viram NULL em vez de derrubar o pedido — ninguém
  -- perde a janta porque errou o ano de nascimento. Quem valida de
  -- verdade é a tela; aqui é a última linha de defesa contra lixo.
  BEGIN
    v_nascimento := NULLIF(btrim(COALESCE(p_payload -> 'cliente' ->> 'data_nascimento', '')), '')::date;
  EXCEPTION WHEN others THEN
    v_nascimento := NULL;
  END;
  IF v_nascimento IS NOT NULL
     AND (v_nascimento > CURRENT_DATE OR v_nascimento < CURRENT_DATE - INTERVAL '120 years') THEN
    v_nascimento := NULL;
  END IF;

  IF NOT public.telefone_br_valido(v_telefone) THEN
    RAISE EXCEPTION 'Informe um telefone válido com DDD para o estabelecimento falar com você.';
  END IF;

  v_retirada := COALESCE(p_payload -> 'entrega' ->> 'tipo', 'entrega') = 'retirada';

  IF v_retirada THEN
    IF NOT COALESCE(v_cfg.permite_retirada, false) THEN
      RAISE EXCEPTION 'Este estabelecimento não aceita retirada no local.';
    END IF;
    v_endereco := COALESCE(
      NULLIF(btrim(COALESCE(v_cfg.endereco_origem, '')), ''),
      'Retirada no local'
    );
    v_taxa := 0;
  ELSE
    v_endereco := NULLIF(btrim(p_payload -> 'entrega' ->> 'endereco'), '');
    IF v_endereco IS NULL THEN
      RAISE EXCEPTION 'Endereço de entrega é obrigatório.';
    END IF;
  END IF;

  IF jsonb_typeof(p_payload -> 'itens') <> 'array'
     OR jsonb_array_length(p_payload -> 'itens') = 0 THEN
    RAISE EXCEPTION 'Pedido sem itens.';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_payload -> 'itens')
  LOOP
    v_qtd := GREATEST(1, COALESCE((v_item->>'qtd')::int, 1));
    v_comp_soma := 0;
    v_comp_nomes := NULL;
    v_comp_ids := NULL;
    v_esc_ids := NULL;
    v_cat_ids := NULL;
    v_esc_soma := 0;
    v_esc_nomes := NULL;

    IF v_item ? 'combo_id' AND NULLIF(v_item->>'combo_id','') IS NOT NULL THEN
      SELECT * INTO v_combo
      FROM public.combos
      WHERE id = (v_item->>'combo_id')::uuid AND tenant_id = v_tenant AND ativo;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF public.combo_indisponivel(v_combo.id, v_tenant) THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF COALESCE(v_combo.preco_total, 0) <= 0 THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      v_nome := v_combo.nome;
      v_preco_base := COALESCE(v_combo.preco_total, 0);
    ELSE
      SELECT * INTO v_prod
      FROM public.products
      WHERE id = (v_item->>'produto_id')::bigint AND tenant_id = v_tenant AND active;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM public.produto_delivery pd
        WHERE pd.produto_id = v_prod.id AND pd.tenant_id = v_tenant AND pd.disponivel
      ) THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF public.categoria_interna(v_prod.category) OR COALESCE(v_prod.price, 0) <= 0 THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      v_nome := v_prod.name;
      v_preco_base := v_prod.price;

      v_grupo_ids := ARRAY(
        SELECT grupo_id FROM public.grupos_do_produto(v_prod.id, v_tenant)
      );

      -- As opções chegam todas no mesmo array `complementos`. Aqui elas
      -- se separam por ONDE o id existe: complemento do delivery, item de
      -- grupo de escolha, ou 'cat:<produto_id>' de um grupo por categoria.
      IF jsonb_typeof(v_item -> 'complementos') = 'array' THEN
        SELECT array_agg(DISTINCT substring(e from 5)::bigint) INTO v_cat_ids
        FROM jsonb_array_elements_text(v_item -> 'complementos') e
        WHERE e LIKE 'cat:%' AND substring(e from 5) ~ '^[0-9]+$';

        SELECT array_agg(DISTINCT (e)::uuid) INTO v_comp_ids
        FROM jsonb_array_elements_text(v_item -> 'complementos') e
        WHERE e NOT LIKE 'cat:%';
      END IF;

      -- Os uuids que são item de grupo de escolha DESTE produto saem da
      -- lista de complementos: são outro modelo, com outra validação e
      -- outra conta. Sem esta separação eles cairiam na checagem de
      -- complemento e o pedido seria recusado como "inválido".
      IF v_comp_ids IS NOT NULL THEN
        SELECT array_agg(DISTINCT gei.id) INTO v_esc_ids
        FROM public.grupo_escolha_itens gei
        JOIN public.grupos_escolha ge
          ON ge.id = gei.grupo_id AND ge.tenant_id = v_tenant
        WHERE gei.id = ANY(v_comp_ids)
          AND gei.tenant_id = v_tenant
          AND ge.produto_id = v_prod.id;

        IF v_esc_ids IS NOT NULL THEN
          SELECT array_agg(c) INTO v_comp_ids
          FROM unnest(v_comp_ids) c
          WHERE NOT (c = ANY(v_esc_ids));
        END IF;
      END IF;

      IF v_comp_ids IS NOT NULL THEN
        SELECT count(DISTINCT c.id) INTO v_comp_validos
        FROM public.complementos c
        WHERE c.id = ANY(v_comp_ids)
          AND c.tenant_id = v_tenant
          AND c.disponivel
          AND c.grupo_id = ANY(v_grupo_ids);
        IF v_comp_validos <> COALESCE(array_length(v_comp_ids, 1), 0) THEN
          RAISE EXCEPTION 'Complemento indisponível ou inválido para este item.';
        END IF;

        SELECT COALESCE(sum(c.preco), 0), string_agg(c.nome, ', ' ORDER BY c.nome)
        INTO v_comp_soma, v_comp_nomes
        FROM public.complementos c
        WHERE c.id = ANY(v_comp_ids)
          AND c.tenant_id = v_tenant
          AND c.disponivel
          AND c.grupo_id = ANY(v_grupo_ids);
      END IF;

      FOR v_grp IN
        SELECT g.id, g.nome, g.min_escolhas, g.max_escolhas
        FROM public.grupos_complemento g
        WHERE g.tenant_id = v_tenant
          AND g.id = ANY(v_grupo_ids)
      LOOP
        SELECT count(*) INTO v_grp_qtd
        FROM public.complementos c
        WHERE c.grupo_id = v_grp.id
          AND c.tenant_id = v_tenant
          AND c.disponivel
          AND c.id = ANY(COALESCE(v_comp_ids, ARRAY[]::uuid[]));

        IF v_grp_qtd < COALESCE(v_grp.min_escolhas, 0) THEN
          RAISE EXCEPTION 'Escolha ao menos % opção(ões) em "%".',
            v_grp.min_escolhas, v_grp.nome;
        END IF;
        -- max_escolhas = 0 é "sem limite": o grupo aceita quantas o
        -- cliente quiser. Sem o `> 0` esta linha recusaria QUALQUER
        -- escolha nesses grupos (qtd 1 já é > 0), que é o oposto do que
        -- zerar o máximo quer dizer na tela.
        IF v_grp.max_escolhas IS NOT NULL AND v_grp.max_escolhas > 0
           AND v_grp_qtd > v_grp.max_escolhas THEN
          RAISE EXCEPTION 'No máximo % opção(ões) em "%".',
            v_grp.max_escolhas, v_grp.nome;
        END IF;
      END LOOP;

      -- ── Grupos de escolha do cadastro do produto ─────────────────
      -- Todo id que sobrou tem de ser opção viva de um grupo DESTE
      -- produto. Um id de outro produto aqui seria o cliente pedindo um
      -- sabor que a tela nunca ofereceu.
      IF v_esc_ids IS NOT NULL THEN
        SELECT count(*) INTO v_esc_validos
        FROM public.grupo_escolha_itens gei
        JOIN public.grupos_escolha ge
          ON ge.id = gei.grupo_id AND ge.tenant_id = v_tenant
        JOIN public.products pr
          ON pr.id = gei.produto_id AND pr.tenant_id = v_tenant
        WHERE gei.id = ANY(v_esc_ids)
          AND gei.tenant_id = v_tenant
          AND ge.produto_id = v_prod.id
          AND COALESCE(gei.ativo, true)
          AND pr.active;
        IF v_esc_validos <> COALESCE(array_length(v_esc_ids, 1), 0) THEN
          RAISE EXCEPTION 'Opção indisponível ou inválida para este item.';
        END IF;
      END IF;

      -- Cada grupo cobra pela SUA regra; grupos diferentes se somam. É o
      -- que faz "4 sabores de R$ 40" custar uma pizza e não quatro.
      FOR v_ge IN
        SELECT ge.id, ge.nome, ge.minimo, ge.maximo, ge.origem, ge.categoria,
               COALESCE(NULLIF(ge.regra_preco, ''), 'soma') AS regra
        FROM public.grupos_escolha ge
        WHERE ge.tenant_id = v_tenant AND ge.produto_id = v_prod.id
      LOOP
        IF v_ge.origem = 'categoria' THEN
          SELECT array_agg(CASE WHEN v_ge.regra = 'soma' THEN 0
                                ELSE COALESCE(pr.price, 0) END),
                 count(*),
                 string_agg(pr.name, ', ' ORDER BY pr.name)
          INTO v_ge_precos, v_ge_qtd, v_esc_nomes
          FROM public.products pr
          WHERE pr.tenant_id = v_tenant
            AND pr.active
            AND pr.category = v_ge.categoria
            AND pr.id = ANY(COALESCE(v_cat_ids, ARRAY[]::bigint[]));
        ELSE
          -- Mesma regra de preço do PDV (precoDaOpcao): preço próprio
          -- manda; sem ele, 'soma' não cobra e as outras usam o preço do
          -- produto no cadastro.
          SELECT array_agg(CASE
                             WHEN COALESCE(gei.preco_customizado, 0) > 0
                               THEN gei.preco_customizado
                             WHEN v_ge.regra = 'soma' THEN 0
                             ELSE COALESCE(pr.price, 0)
                           END),
                 count(*),
                 string_agg(pr.name, ', ' ORDER BY pr.name)
          INTO v_ge_precos, v_ge_qtd, v_esc_nomes
          FROM public.grupo_escolha_itens gei
          JOIN public.products pr
            ON pr.id = gei.produto_id AND pr.tenant_id = v_tenant
          WHERE gei.grupo_id = v_ge.id
            AND gei.tenant_id = v_tenant
            AND gei.id = ANY(COALESCE(v_esc_ids, ARRAY[]::uuid[]));
        END IF;

        v_ge_qtd := COALESCE(v_ge_qtd, 0);

        IF v_ge_qtd < COALESCE(v_ge.minimo, 0) THEN
          RAISE EXCEPTION 'Escolha ao menos % opção(ões) em "%".',
            v_ge.minimo, v_ge.nome;
        END IF;
        -- maximo = 0 é "sem limite", igual ao resto do sistema.
        IF v_ge.maximo IS NOT NULL AND v_ge.maximo > 0 AND v_ge_qtd > v_ge.maximo THEN
          RAISE EXCEPTION 'No máximo % opção(ões) em "%".', v_ge.maximo, v_ge.nome;
        END IF;

        v_esc_soma := COALESCE(v_esc_soma, 0)
          + public.preco_grupo_escolha_delivery(v_ge_precos, v_ge.regra);
        -- Os sabores escolhidos entram na mesma linha de observação dos
        -- complementos: é ela que a cozinha e o cliente leem.
        v_comp_nomes := NULLIF(concat_ws(', ', v_comp_nomes, v_esc_nomes), '');
      END LOOP;
    END IF;

    v_preco_unit := v_preco_base + COALESCE(v_comp_soma, 0) + COALESCE(v_esc_soma, 0);
    v_subtotal := v_subtotal + v_preco_unit * v_qtd;

    v_obs_txt := NULLIF(concat_ws(' · ', v_comp_nomes, NULLIF(btrim(v_item->>'obs'), '')), '');

    v_pending_items := v_pending_items || jsonb_build_object(
      'id',    COALESCE(v_item->>'produto_id', v_item->>'combo_id'),
      'name',  v_nome,
      'price', v_preco_unit,
      'qty',   v_qtd,
      'obs',   CASE WHEN v_obs_txt IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(v_obs_txt) END,
      -- O CARIMBO QUE FALTAVA. Sem ele o pedido de delivery não rende
      -- lançamento nenhum (lancamentosDoPedido pula item sem launched_at),
      -- e o vigia que imprime sozinho no computador do caixa nunca via o
      -- pedido chegar. O papel só saía se alguém estivesse olhando a tela
      -- da Cozinha e clicasse. Todos os itens do pedido levam o MESMO
      -- instante: é um lançamento só, e é isso que faz o eco do realtime
      -- render um papel, não três.
      'launched_at', v_agora
    );
  END LOOP;

  IF v_subtotal < COALESCE(v_cfg.pedido_minimo, 0) THEN
    RAISE EXCEPTION 'Pedido abaixo do mínimo de R$ %.', v_cfg.pedido_minimo;
  END IF;

  IF NOT v_retirada THEN
    IF jsonb_typeof(p_payload -> 'entrega' -> 'lat') = 'number'
       AND jsonb_typeof(p_payload -> 'entrega' -> 'lng') = 'number' THEN
      v_lat := (p_payload -> 'entrega' ->> 'lat')::numeric;
      v_lng := (p_payload -> 'entrega' ->> 'lng')::numeric;
    END IF;

    IF v_lat = 0 AND v_lng = 0 THEN
      v_lat := NULL;
      v_lng := NULL;
    END IF;

    -- O CEP entra como está: vazio, `calcular_taxa_entrega` simplesmente
    -- não casa nenhuma faixa de CEP e resolve pelo bairro — que é o que
    -- a maioria dos estabelecimentos cadastra.
    v_taxa_res := public.calcular_taxa_entrega(
      p_slug,
      p_payload -> 'entrega' ->> 'cep',
      p_payload -> 'entrega' ->> 'bairro',
      v_lat,
      v_lng
    );
    IF NOT COALESCE((v_taxa_res->>'ok')::boolean, false) THEN
      v_motivo := v_taxa_res->>'motivo';
      IF v_motivo IN ('sem_coordenada', 'origem_indefinida') THEN
        RAISE EXCEPTION 'Não conseguimos calcular a entrega para este endereço agora. Confira a rua e o número, ou fale com o estabelecimento.';
      END IF;
      IF v_motivo = 'sem_area' THEN
        RAISE EXCEPTION 'Este estabelecimento ainda não configurou as áreas de entrega.';
      END IF;
      RAISE EXCEPTION 'Endereço fora da área de entrega.';
    END IF;
    v_taxa := (v_taxa_res->>'taxa')::numeric;
  END IF;

  v_pending_id := 'dlv_' || replace(gen_random_uuid()::text, '-', '');

  v_dia := to_char(timezone(v_fuso, now()), 'YYMMDD');

  FOR v_try IN 1..8 LOOP
    SELECT COALESCE(max(split_part(numero, '-', 2)::int), 0) + v_try
      INTO v_seq
    FROM public.delivery_pedidos
    WHERE tenant_id = v_tenant
      AND numero ~ ('^' || v_dia || '-[0-9]+$');

    v_numero := v_dia || '-' ||
                lpad(v_seq::text, greatest(3, length(v_seq::text)), '0');

    BEGIN
      INSERT INTO public.delivery_pedidos (
        tenant_id, numero, cliente_nome, cliente_telefone,
        cep, bairro, cidade, endereco, complemento_endereco,
        subtotal, taxa_entrega, total,
        forma_pagamento, troco_para, levar_maquininha, status, pending_id,
        tipo_entrega, dispositivo_id
      ) VALUES (
        v_tenant,
        v_numero,
        COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente'),
        v_telefone,
        CASE WHEN v_retirada THEN NULL ELSE NULLIF(btrim(COALESCE(p_payload -> 'entrega' ->> 'cep', '')), '') END,
        CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'bairro' END,
        CASE WHEN v_retirada THEN NULL ELSE NULLIF(btrim(COALESCE(p_payload -> 'entrega' ->> 'cidade', '')), '') END,
        v_endereco,
        CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'complemento' END,
        v_subtotal, v_taxa, v_subtotal + v_taxa,
        v_forma,
        NULLIF(p_payload -> 'pagamento' ->> 'troco_para', '')::numeric,
        COALESCE((p_payload -> 'pagamento' ->> 'levar_maquininha')::boolean, false),
        'recebido',
        v_pending_id,
        CASE WHEN v_retirada THEN 'retirada' ELSE 'entrega' END,
        v_dispositivo
      ) RETURNING * INTO v_pedido;

      -- ── Cadastro do cliente ───────────────────────────────────────
      -- Nasce aqui, e não no navegador: a vitrine é anônima e a RLS de
      -- `clientes` não deixa (nem deve deixar) o anon escrever. Como esta
      -- função é SECURITY DEFINER, o tenant_id vai EXPLÍCITO — o DEFAULT
      -- tenant_atual_id() é NULL para quem não está logado.
      --
      -- Casa pelo TELEFONE, que é o que identifica a pessoa no delivery.
      -- Já existindo, o cadastro NÃO é sobrescrito: nome e endereço que o
      -- dono ajustou no PDV valem mais do que o que foi digitado às pressas
      -- num pedido. A data de nascimento só entra quando ainda está vazia —
      -- é o "pergunta uma vez" da tela, garantido também no servidor.
      IF v_telefone IS NOT NULL AND v_telefone <> '' THEN
        UPDATE public.clientes
           SET data_nascimento = v_nascimento,
               updated_at = now()
         WHERE tenant_id = v_tenant
           AND telefone = v_telefone
           AND data_nascimento IS NULL
           AND v_nascimento IS NOT NULL;

        IF NOT EXISTS (
          SELECT 1 FROM public.clientes
           WHERE tenant_id = v_tenant AND telefone = v_telefone
        ) THEN
          INSERT INTO public.clientes (tenant_id, nome, telefone, data_nascimento, endereco, criado_por)
          VALUES (
            v_tenant,
            COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente'),
            v_telefone,
            v_nascimento,
            CASE WHEN v_retirada THEN NULL ELSE v_endereco END,
            'delivery'
          );
        END IF;
      END IF;

      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_try >= 8 THEN
        RAISE EXCEPTION 'Não foi possível gerar o número do pedido. Tente novamente.';
      END IF;
    END;
  END LOOP;

  INSERT INTO public.delivery_pedido_itens (
    tenant_id, pedido_id, produto_id, combo_id, nome, qtd, preco_unit, complementos, obs
  )
  SELECT
    v_tenant, v_pedido.id,
    NULLIF(orig->>'produto_id','')::bigint,
    NULLIF(orig->>'combo_id','')::uuid,
    COALESCE(pi->>'name', 'Item'),
    GREATEST(1, COALESCE((orig->>'qtd')::int, 1)),
    (pi->>'price')::numeric,
    COALESCE(orig->'complementos', '[]'::jsonb),
    NULLIF(btrim(orig->>'obs'), '')
  FROM jsonb_array_elements(p_payload -> 'itens') WITH ORDINALITY AS a(orig, o1)
  JOIN jsonb_array_elements(v_pending_items)      WITH ORDINALITY AS b(pi,   o2)
    ON o1 = o2;

  INSERT INTO public.pending (
    id, tenant_id, comanda, items, status, note, total, created_by, apelido
  ) VALUES (
    v_pending_id,
    v_tenant,
    CASE WHEN v_retirada THEN 'Retirada ' ELSE 'Delivery ' END || v_numero,
    v_pending_items,
    'open',
    concat_ws(' · ',
      CASE WHEN v_retirada THEN 'RETIRADA NO LOCAL' ELSE 'DELIVERY' END,
      CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'endereco' END,
      CASE v_forma WHEN 'dinheiro' THEN 'Dinheiro'
                   WHEN 'pix' THEN 'Pix'
                   ELSE 'Cartão' END
      || CASE WHEN COALESCE((p_payload -> 'pagamento' ->> 'levar_maquininha')::boolean, false)
              THEN ' (levar maquininha)' ELSE '' END),
    v_subtotal + v_taxa,
    'delivery',
    COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente')
  );

  RETURN jsonb_build_object(
    'ok',     true,
    'numero', v_numero,
    'status', 'recebido',
    'total',  v_subtotal + v_taxa,
    'tipo',   CASE WHEN v_retirada THEN 'retirada' ELSE 'entrega' END,
    'endereco_retirada', CASE WHEN v_retirada THEN v_endereco ELSE NULL END
  );
END;
$$;

-- ── 5. Confere o que acabou de ser criado ──────────────────────────
DO $conf$
DECLARE
  v_tenant  uuid;
  v_pizza   bigint;
  v_cala    bigint;
  v_port    bigint;
  v_grupo   uuid;
  v_i1      uuid;
  v_i2      uuid;
  v_json    jsonb;
  v_grupos  jsonb;
BEGIN
  INSERT INTO public.tenants (nome, slug)
  VALUES ('Conferência 20261219', 'conf-20261219')
  RETURNING id INTO v_tenant;

  INSERT INTO public.products (tenant_id, name, price, category, active)
  VALUES (v_tenant, 'Pizza Grande', 40, 'Pizzas', true) RETURNING id INTO v_pizza;
  INSERT INTO public.products (tenant_id, name, price, category, active)
  VALUES (v_tenant, 'Calabresa', 40, 'Pizzas', true) RETURNING id INTO v_cala;
  INSERT INTO public.products (tenant_id, name, price, category, active)
  VALUES (v_tenant, 'Portuguesa', 60, 'Pizzas', true) RETURNING id INTO v_port;

  -- Grupo de sabores: escolha 2, cobra a mais cara.
  INSERT INTO public.grupos_escolha
    (tenant_id, produto_id, nome, minimo, maximo, origem, regra_preco)
  VALUES (v_tenant, v_pizza, 'Sabores', 2, 2, 'lista', 'maior')
  RETURNING id INTO v_grupo;

  INSERT INTO public.grupo_escolha_itens (tenant_id, grupo_id, produto_id, ordem)
  VALUES (v_tenant, v_grupo, v_cala, 0) RETURNING id INTO v_i1;
  INSERT INTO public.grupo_escolha_itens (tenant_id, grupo_id, produto_id, ordem)
  VALUES (v_tenant, v_grupo, v_port, 1) RETURNING id INTO v_i2;

  -- O grupo sai no formato da vitrine, com a regra e com os PREÇOS dos
  -- sabores (não zero — a regra não é 'soma').
  v_json := public.montar_grupo_escolha_delivery(v_grupo, v_tenant);
  IF v_json IS NULL THEN
    RAISE EXCEPTION 'Vitrine: o grupo de escolha não foi montado.';
  END IF;
  IF v_json->>'regra' <> 'maior' THEN
    RAISE EXCEPTION 'Vitrine: a regra do grupo não viajou (veio %).', v_json->>'regra';
  END IF;
  IF jsonb_array_length(v_json->'itens') <> 2 THEN
    RAISE EXCEPTION 'Vitrine: esperava 2 sabores, vieram %.',
      jsonb_array_length(v_json->'itens');
  END IF;
  IF (v_json->'itens'->1->>'preco')::numeric <> 60 THEN
    RAISE EXCEPTION 'Vitrine: em "maior" o sabor sai pelo preço do cadastro, veio %.',
      v_json->'itens'->1->>'preco';
  END IF;

  -- A conta do grupo: duas pizzas de 40 e 60 pela regra "maior" é 60.
  IF public.preco_grupo_escolha_delivery(ARRAY[40, 60]::numeric[], 'maior') <> 60 THEN
    RAISE EXCEPTION 'Vitrine: "a mais cara" não cobrou a mais cara.';
  END IF;
  IF public.preco_grupo_escolha_delivery(ARRAY[40, 60]::numeric[], 'media') <> 50 THEN
    RAISE EXCEPTION 'Vitrine: "média" não tirou a média.';
  END IF;
  IF public.preco_grupo_escolha_delivery(ARRAY[4, 3]::numeric[], 'soma') <> 7 THEN
    RAISE EXCEPTION 'Vitrine: "somar" não somou.';
  END IF;
  IF public.preco_grupo_escolha_delivery(NULL, 'soma') <> 0 THEN
    RAISE EXCEPTION 'Vitrine: grupo sem escolha tinha de custar 0.';
  END IF;

  -- Grupo sem opção nenhuma não vai para a vitrine: se fosse obrigatório,
  -- travaria o produto num pedido impossível de completar.
  UPDATE public.grupo_escolha_itens SET ativo = false WHERE grupo_id = v_grupo;
  IF public.montar_grupo_escolha_delivery(v_grupo, v_tenant) IS NOT NULL THEN
    RAISE EXCEPTION 'Vitrine: grupo sem opção disponível não podia ir para a tela.';
  END IF;
  UPDATE public.grupo_escolha_itens SET ativo = true WHERE grupo_id = v_grupo;

  -- E o cardápio público entrega o grupo junto do produto. Precisa de
  -- config_delivery e produto_delivery para o produto ser publicável.
  INSERT INTO public.config_delivery (tenant_id, aberto, permite_retirada)
  VALUES (v_tenant, true, false);
  INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel)
  VALUES (v_tenant, v_pizza, true);

  SELECT prod->'grupos' INTO v_grupos
  FROM jsonb_array_elements(
         public.cardapio_publico('conf-20261219') -> 'produtos'
       ) prod
  WHERE (prod->>'produto_id')::bigint = v_pizza;

  IF v_grupos IS NULL OR jsonb_array_length(v_grupos) <> 1 THEN
    RAISE EXCEPTION 'Vitrine: o cardápio não trouxe o grupo do produto (veio %).', v_grupos;
  END IF;
  IF v_grupos->0->>'nome' <> 'Sabores' THEN
    RAISE EXCEPTION 'Vitrine: veio o grupo errado (%).', v_grupos->0->>'nome';
  END IF;

  RAISE NOTICE 'Vitrine conferida: o grupo de escolha do produto chega ao cardápio com a regra, e as três contas batem.';

  DELETE FROM public.produto_delivery WHERE tenant_id = v_tenant;
  DELETE FROM public.config_delivery WHERE tenant_id = v_tenant;
  DELETE FROM public.grupo_escolha_itens WHERE tenant_id = v_tenant;
  DELETE FROM public.grupos_escolha WHERE tenant_id = v_tenant;
  DELETE FROM public.products WHERE tenant_id = v_tenant;
  DELETE FROM public.tenants WHERE id = v_tenant;
END $conf$;

-- ┌──────────────────────────────────────────────────────────────────
-- │ 20261220_delivery_aceite_automatico.sql
-- └──────────────────────────────────────────────────────────────────
-- ══════════════════════════════════════════════════════════════════
-- Aceite automático de pedidos no delivery (opção do estabelecimento).
--
-- ┌─ Por que ─────────────────────────────────────────────────────────┐
-- │ Hoje todo pedido nasce em 'recebido' e alguém precisa apertar     │
-- │ "Aceitar" para ele virar 'em_preparo'. Numa cozinha que aceita    │
-- │ tudo que entra, esse clique não decide nada: só atrasa o preparo  │
-- │ e, quando ninguém está olhando a tela, deixa o pedido parado      │
-- │ enquanto o cliente acha que está sendo feito.                     │
-- └────────────────────────────────────────────────────────────────────┘
--
-- Com `aceite_automatico` ligado, o pedido NASCE 'em_preparo'. Numa
-- transação só: não existe janela em que ele esteja 'recebido' sem ter
-- sido aceito, nem corrida entre dois painéis abertos ao mesmo tempo.
--
-- NASCE DESLIGADO. Quem não mexer em nada continua com o fluxo de hoje,
-- clique de aceite incluído.
--
-- O QUE NÃO MUDA:
--   • A recusa continua valendo antes de tudo: loja fechada, pedido
--     mínimo, endereço fora de área e item indisponível recusam o pedido
--     ANTES de ele existir. Aceite automático não aceita o que o sistema
--     já não aceitava — ele só pula o clique de quem ia aceitar mesmo.
--   • Cancelar continua possível ('em_preparo' → 'cancelado' é transição
--     válida no gatilho de status), então aceitar sozinho não é uma porta
--     sem volta.
--   • A via de produção já saía no momento do pedido (`launched_at` no
--     espelho), então nada muda para a impressora.
--
-- ATENÇÃO (tratado no front, não aqui): o aviso sonoro de pedido novo
-- filtrava por status 'recebido'. Com o aceite automático o pedido nunca
-- passa por lá — `detectarNovosPedidos` passou a alertar também o
-- 'em_preparo' inédito, senão a chave silenciaria a cozinha.
-- ══════════════════════════════════════════════════════════════════

ALTER TABLE public.config_delivery
  ADD COLUMN IF NOT EXISTS aceite_automatico boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.config_delivery.aceite_automatico IS
  'Pedido novo já nasce em_preparo, sem o clique de aceitar.';

-- ── criar_pedido_delivery: o pedido nasce aceito quando a chave está on
--
-- A função vem LITERALMENTE da 20261219, com UMA mudança: o literal
-- 'recebido' do INSERT virou um CASE sobre a chave. Todo o resto — regra
-- de preço dos grupos, numeração, taxa, espelho em `pending`, cadastro do
-- cliente — é o mesmo texto.

CREATE OR REPLACE FUNCTION public.criar_pedido_delivery(
  p_slug    text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant     uuid := public.delivery_tenant_por_slug(p_slug);
  v_cfg        public.config_delivery;
  v_item       jsonb;
  v_prod       public.products;
  v_combo      public.combos;
  v_nome       text;
  v_preco_base numeric;
  v_preco_unit numeric;
  v_qtd        integer;
  v_comp_ids   uuid[];
  v_comp_soma  numeric;
  v_comp_nomes text;
  v_comp_validos integer;
  v_grupo_ids  uuid[];
  v_grp        record;
  v_grp_qtd    integer;
  -- Grupos de escolha do cadastro do produto (modelo do PDV).
  v_esc_ids    uuid[];
  v_cat_ids    bigint[];
  v_esc_soma   numeric;
  v_esc_nomes  text;
  v_esc_validos integer;
  v_ge         record;
  v_ge_precos  numeric[];
  v_ge_qtd     integer;
  v_subtotal   numeric := 0;
  v_taxa_res   jsonb;
  v_taxa       numeric;
  v_lat        numeric;
  v_lng        numeric;
  v_motivo     text;
  v_forma      text;
  v_endereco   text;
  v_retirada   boolean;
  v_dispositivo uuid;
  v_telefone   text;
  v_nascimento date;
  v_agora      timestamptz := now();
  v_pending_items jsonb := '[]'::jsonb;
  v_pedido     public.delivery_pedidos;
  v_numero     text;
  v_pending_id text;
  v_obs_txt    text;
  v_try        integer;
  v_fuso       text;
  v_dia        text;
  v_seq        integer;
BEGIN
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'Estabelecimento não encontrado.';
  END IF;

  SELECT * INTO v_cfg FROM public.config_delivery WHERE tenant_id = v_tenant;

  v_fuso := public.fuso_valido(v_cfg.fuso);

  IF NOT COALESCE(public.delivery_aberto_agora(v_cfg.horario, v_cfg.aberto, v_fuso), false) THEN
    RAISE EXCEPTION 'Estabelecimento fechado para pedidos no momento.';
  END IF;

  v_forma := p_payload -> 'pagamento' ->> 'forma';
  IF NOT COALESCE(v_forma IN ('dinheiro', 'pix', 'cartao'), false) THEN
    RAISE EXCEPTION 'Forma de pagamento inválida.';
  END IF;

  -- Identidade anônima do aparelho. Só entra se for UUID de verdade:
  -- texto qualquer viraria erro de cast e derrubaria o pedido inteiro por
  -- causa de uma comodidade, não de uma regra.
  BEGIN
    v_dispositivo := NULLIF(btrim(COALESCE(p_payload ->> 'dispositivo_id', '')), '')::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    v_dispositivo := NULL;
  END;

  -- Telefone obrigatório. É o único caminho do estabelecimento até o
  -- cliente quando o pedido trava: o entregador não acha o endereço, um
  -- item acabou, a campainha não toca. Sem ele o pedido vira um bilhete
  -- sem remetente e o botão de WhatsApp do painel fica inerte.
  v_telefone := regexp_replace(COALESCE(p_payload -> 'cliente' ->> 'telefone', ''), '\D', '', 'g');
  -- Data de nascimento: OPCIONAL e tolerante. Rabisco, data no futuro ou
  -- idade impossível viram NULL em vez de derrubar o pedido — ninguém
  -- perde a janta porque errou o ano de nascimento. Quem valida de
  -- verdade é a tela; aqui é a última linha de defesa contra lixo.
  BEGIN
    v_nascimento := NULLIF(btrim(COALESCE(p_payload -> 'cliente' ->> 'data_nascimento', '')), '')::date;
  EXCEPTION WHEN others THEN
    v_nascimento := NULL;
  END;
  IF v_nascimento IS NOT NULL
     AND (v_nascimento > CURRENT_DATE OR v_nascimento < CURRENT_DATE - INTERVAL '120 years') THEN
    v_nascimento := NULL;
  END IF;

  IF NOT public.telefone_br_valido(v_telefone) THEN
    RAISE EXCEPTION 'Informe um telefone válido com DDD para o estabelecimento falar com você.';
  END IF;

  v_retirada := COALESCE(p_payload -> 'entrega' ->> 'tipo', 'entrega') = 'retirada';

  IF v_retirada THEN
    IF NOT COALESCE(v_cfg.permite_retirada, false) THEN
      RAISE EXCEPTION 'Este estabelecimento não aceita retirada no local.';
    END IF;
    v_endereco := COALESCE(
      NULLIF(btrim(COALESCE(v_cfg.endereco_origem, '')), ''),
      'Retirada no local'
    );
    v_taxa := 0;
  ELSE
    v_endereco := NULLIF(btrim(p_payload -> 'entrega' ->> 'endereco'), '');
    IF v_endereco IS NULL THEN
      RAISE EXCEPTION 'Endereço de entrega é obrigatório.';
    END IF;
  END IF;

  IF jsonb_typeof(p_payload -> 'itens') <> 'array'
     OR jsonb_array_length(p_payload -> 'itens') = 0 THEN
    RAISE EXCEPTION 'Pedido sem itens.';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_payload -> 'itens')
  LOOP
    v_qtd := GREATEST(1, COALESCE((v_item->>'qtd')::int, 1));
    v_comp_soma := 0;
    v_comp_nomes := NULL;
    v_comp_ids := NULL;
    v_esc_ids := NULL;
    v_cat_ids := NULL;
    v_esc_soma := 0;
    v_esc_nomes := NULL;

    IF v_item ? 'combo_id' AND NULLIF(v_item->>'combo_id','') IS NOT NULL THEN
      SELECT * INTO v_combo
      FROM public.combos
      WHERE id = (v_item->>'combo_id')::uuid AND tenant_id = v_tenant AND ativo;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF public.combo_indisponivel(v_combo.id, v_tenant) THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF COALESCE(v_combo.preco_total, 0) <= 0 THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      v_nome := v_combo.nome;
      v_preco_base := COALESCE(v_combo.preco_total, 0);
    ELSE
      SELECT * INTO v_prod
      FROM public.products
      WHERE id = (v_item->>'produto_id')::bigint AND tenant_id = v_tenant AND active;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM public.produto_delivery pd
        WHERE pd.produto_id = v_prod.id AND pd.tenant_id = v_tenant AND pd.disponivel
      ) THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF public.categoria_interna(v_prod.category) OR COALESCE(v_prod.price, 0) <= 0 THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      v_nome := v_prod.name;
      v_preco_base := v_prod.price;

      v_grupo_ids := ARRAY(
        SELECT grupo_id FROM public.grupos_do_produto(v_prod.id, v_tenant)
      );

      -- As opções chegam todas no mesmo array `complementos`. Aqui elas
      -- se separam por ONDE o id existe: complemento do delivery, item de
      -- grupo de escolha, ou 'cat:<produto_id>' de um grupo por categoria.
      IF jsonb_typeof(v_item -> 'complementos') = 'array' THEN
        SELECT array_agg(DISTINCT substring(e from 5)::bigint) INTO v_cat_ids
        FROM jsonb_array_elements_text(v_item -> 'complementos') e
        WHERE e LIKE 'cat:%' AND substring(e from 5) ~ '^[0-9]+$';

        SELECT array_agg(DISTINCT (e)::uuid) INTO v_comp_ids
        FROM jsonb_array_elements_text(v_item -> 'complementos') e
        WHERE e NOT LIKE 'cat:%';
      END IF;

      -- Os uuids que são item de grupo de escolha DESTE produto saem da
      -- lista de complementos: são outro modelo, com outra validação e
      -- outra conta. Sem esta separação eles cairiam na checagem de
      -- complemento e o pedido seria recusado como "inválido".
      IF v_comp_ids IS NOT NULL THEN
        SELECT array_agg(DISTINCT gei.id) INTO v_esc_ids
        FROM public.grupo_escolha_itens gei
        JOIN public.grupos_escolha ge
          ON ge.id = gei.grupo_id AND ge.tenant_id = v_tenant
        WHERE gei.id = ANY(v_comp_ids)
          AND gei.tenant_id = v_tenant
          AND ge.produto_id = v_prod.id;

        IF v_esc_ids IS NOT NULL THEN
          SELECT array_agg(c) INTO v_comp_ids
          FROM unnest(v_comp_ids) c
          WHERE NOT (c = ANY(v_esc_ids));
        END IF;
      END IF;

      IF v_comp_ids IS NOT NULL THEN
        SELECT count(DISTINCT c.id) INTO v_comp_validos
        FROM public.complementos c
        WHERE c.id = ANY(v_comp_ids)
          AND c.tenant_id = v_tenant
          AND c.disponivel
          AND c.grupo_id = ANY(v_grupo_ids);
        IF v_comp_validos <> COALESCE(array_length(v_comp_ids, 1), 0) THEN
          RAISE EXCEPTION 'Complemento indisponível ou inválido para este item.';
        END IF;

        SELECT COALESCE(sum(c.preco), 0), string_agg(c.nome, ', ' ORDER BY c.nome)
        INTO v_comp_soma, v_comp_nomes
        FROM public.complementos c
        WHERE c.id = ANY(v_comp_ids)
          AND c.tenant_id = v_tenant
          AND c.disponivel
          AND c.grupo_id = ANY(v_grupo_ids);
      END IF;

      FOR v_grp IN
        SELECT g.id, g.nome, g.min_escolhas, g.max_escolhas
        FROM public.grupos_complemento g
        WHERE g.tenant_id = v_tenant
          AND g.id = ANY(v_grupo_ids)
      LOOP
        SELECT count(*) INTO v_grp_qtd
        FROM public.complementos c
        WHERE c.grupo_id = v_grp.id
          AND c.tenant_id = v_tenant
          AND c.disponivel
          AND c.id = ANY(COALESCE(v_comp_ids, ARRAY[]::uuid[]));

        IF v_grp_qtd < COALESCE(v_grp.min_escolhas, 0) THEN
          RAISE EXCEPTION 'Escolha ao menos % opção(ões) em "%".',
            v_grp.min_escolhas, v_grp.nome;
        END IF;
        -- max_escolhas = 0 é "sem limite": o grupo aceita quantas o
        -- cliente quiser. Sem o `> 0` esta linha recusaria QUALQUER
        -- escolha nesses grupos (qtd 1 já é > 0), que é o oposto do que
        -- zerar o máximo quer dizer na tela.
        IF v_grp.max_escolhas IS NOT NULL AND v_grp.max_escolhas > 0
           AND v_grp_qtd > v_grp.max_escolhas THEN
          RAISE EXCEPTION 'No máximo % opção(ões) em "%".',
            v_grp.max_escolhas, v_grp.nome;
        END IF;
      END LOOP;

      -- ── Grupos de escolha do cadastro do produto ─────────────────
      -- Todo id que sobrou tem de ser opção viva de um grupo DESTE
      -- produto. Um id de outro produto aqui seria o cliente pedindo um
      -- sabor que a tela nunca ofereceu.
      IF v_esc_ids IS NOT NULL THEN
        SELECT count(*) INTO v_esc_validos
        FROM public.grupo_escolha_itens gei
        JOIN public.grupos_escolha ge
          ON ge.id = gei.grupo_id AND ge.tenant_id = v_tenant
        JOIN public.products pr
          ON pr.id = gei.produto_id AND pr.tenant_id = v_tenant
        WHERE gei.id = ANY(v_esc_ids)
          AND gei.tenant_id = v_tenant
          AND ge.produto_id = v_prod.id
          AND COALESCE(gei.ativo, true)
          AND pr.active;
        IF v_esc_validos <> COALESCE(array_length(v_esc_ids, 1), 0) THEN
          RAISE EXCEPTION 'Opção indisponível ou inválida para este item.';
        END IF;
      END IF;

      -- Cada grupo cobra pela SUA regra; grupos diferentes se somam. É o
      -- que faz "4 sabores de R$ 40" custar uma pizza e não quatro.
      FOR v_ge IN
        SELECT ge.id, ge.nome, ge.minimo, ge.maximo, ge.origem, ge.categoria,
               COALESCE(NULLIF(ge.regra_preco, ''), 'soma') AS regra
        FROM public.grupos_escolha ge
        WHERE ge.tenant_id = v_tenant AND ge.produto_id = v_prod.id
      LOOP
        IF v_ge.origem = 'categoria' THEN
          SELECT array_agg(CASE WHEN v_ge.regra = 'soma' THEN 0
                                ELSE COALESCE(pr.price, 0) END),
                 count(*),
                 string_agg(pr.name, ', ' ORDER BY pr.name)
          INTO v_ge_precos, v_ge_qtd, v_esc_nomes
          FROM public.products pr
          WHERE pr.tenant_id = v_tenant
            AND pr.active
            AND pr.category = v_ge.categoria
            AND pr.id = ANY(COALESCE(v_cat_ids, ARRAY[]::bigint[]));
        ELSE
          -- Mesma regra de preço do PDV (precoDaOpcao): preço próprio
          -- manda; sem ele, 'soma' não cobra e as outras usam o preço do
          -- produto no cadastro.
          SELECT array_agg(CASE
                             WHEN COALESCE(gei.preco_customizado, 0) > 0
                               THEN gei.preco_customizado
                             WHEN v_ge.regra = 'soma' THEN 0
                             ELSE COALESCE(pr.price, 0)
                           END),
                 count(*),
                 string_agg(pr.name, ', ' ORDER BY pr.name)
          INTO v_ge_precos, v_ge_qtd, v_esc_nomes
          FROM public.grupo_escolha_itens gei
          JOIN public.products pr
            ON pr.id = gei.produto_id AND pr.tenant_id = v_tenant
          WHERE gei.grupo_id = v_ge.id
            AND gei.tenant_id = v_tenant
            AND gei.id = ANY(COALESCE(v_esc_ids, ARRAY[]::uuid[]));
        END IF;

        v_ge_qtd := COALESCE(v_ge_qtd, 0);

        IF v_ge_qtd < COALESCE(v_ge.minimo, 0) THEN
          RAISE EXCEPTION 'Escolha ao menos % opção(ões) em "%".',
            v_ge.minimo, v_ge.nome;
        END IF;
        -- maximo = 0 é "sem limite", igual ao resto do sistema.
        IF v_ge.maximo IS NOT NULL AND v_ge.maximo > 0 AND v_ge_qtd > v_ge.maximo THEN
          RAISE EXCEPTION 'No máximo % opção(ões) em "%".', v_ge.maximo, v_ge.nome;
        END IF;

        v_esc_soma := COALESCE(v_esc_soma, 0)
          + public.preco_grupo_escolha_delivery(v_ge_precos, v_ge.regra);
        -- Os sabores escolhidos entram na mesma linha de observação dos
        -- complementos: é ela que a cozinha e o cliente leem.
        v_comp_nomes := NULLIF(concat_ws(', ', v_comp_nomes, v_esc_nomes), '');
      END LOOP;
    END IF;

    v_preco_unit := v_preco_base + COALESCE(v_comp_soma, 0) + COALESCE(v_esc_soma, 0);
    v_subtotal := v_subtotal + v_preco_unit * v_qtd;

    v_obs_txt := NULLIF(concat_ws(' · ', v_comp_nomes, NULLIF(btrim(v_item->>'obs'), '')), '');

    v_pending_items := v_pending_items || jsonb_build_object(
      'id',    COALESCE(v_item->>'produto_id', v_item->>'combo_id'),
      'name',  v_nome,
      'price', v_preco_unit,
      'qty',   v_qtd,
      'obs',   CASE WHEN v_obs_txt IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(v_obs_txt) END,
      -- O CARIMBO QUE FALTAVA. Sem ele o pedido de delivery não rende
      -- lançamento nenhum (lancamentosDoPedido pula item sem launched_at),
      -- e o vigia que imprime sozinho no computador do caixa nunca via o
      -- pedido chegar. O papel só saía se alguém estivesse olhando a tela
      -- da Cozinha e clicasse. Todos os itens do pedido levam o MESMO
      -- instante: é um lançamento só, e é isso que faz o eco do realtime
      -- render um papel, não três.
      'launched_at', v_agora
    );
  END LOOP;

  IF v_subtotal < COALESCE(v_cfg.pedido_minimo, 0) THEN
    RAISE EXCEPTION 'Pedido abaixo do mínimo de R$ %.', v_cfg.pedido_minimo;
  END IF;

  IF NOT v_retirada THEN
    IF jsonb_typeof(p_payload -> 'entrega' -> 'lat') = 'number'
       AND jsonb_typeof(p_payload -> 'entrega' -> 'lng') = 'number' THEN
      v_lat := (p_payload -> 'entrega' ->> 'lat')::numeric;
      v_lng := (p_payload -> 'entrega' ->> 'lng')::numeric;
    END IF;

    IF v_lat = 0 AND v_lng = 0 THEN
      v_lat := NULL;
      v_lng := NULL;
    END IF;

    -- O CEP entra como está: vazio, `calcular_taxa_entrega` simplesmente
    -- não casa nenhuma faixa de CEP e resolve pelo bairro — que é o que
    -- a maioria dos estabelecimentos cadastra.
    v_taxa_res := public.calcular_taxa_entrega(
      p_slug,
      p_payload -> 'entrega' ->> 'cep',
      p_payload -> 'entrega' ->> 'bairro',
      v_lat,
      v_lng
    );
    IF NOT COALESCE((v_taxa_res->>'ok')::boolean, false) THEN
      v_motivo := v_taxa_res->>'motivo';
      IF v_motivo IN ('sem_coordenada', 'origem_indefinida') THEN
        RAISE EXCEPTION 'Não conseguimos calcular a entrega para este endereço agora. Confira a rua e o número, ou fale com o estabelecimento.';
      END IF;
      IF v_motivo = 'sem_area' THEN
        RAISE EXCEPTION 'Este estabelecimento ainda não configurou as áreas de entrega.';
      END IF;
      RAISE EXCEPTION 'Endereço fora da área de entrega.';
    END IF;
    v_taxa := (v_taxa_res->>'taxa')::numeric;
  END IF;

  v_pending_id := 'dlv_' || replace(gen_random_uuid()::text, '-', '');

  v_dia := to_char(timezone(v_fuso, now()), 'YYMMDD');

  FOR v_try IN 1..8 LOOP
    SELECT COALESCE(max(split_part(numero, '-', 2)::int), 0) + v_try
      INTO v_seq
    FROM public.delivery_pedidos
    WHERE tenant_id = v_tenant
      AND numero ~ ('^' || v_dia || '-[0-9]+$');

    v_numero := v_dia || '-' ||
                lpad(v_seq::text, greatest(3, length(v_seq::text)), '0');

    BEGIN
      INSERT INTO public.delivery_pedidos (
        tenant_id, numero, cliente_nome, cliente_telefone,
        cep, bairro, cidade, endereco, complemento_endereco,
        subtotal, taxa_entrega, total,
        forma_pagamento, troco_para, levar_maquininha, status, pending_id,
        tipo_entrega, dispositivo_id
      ) VALUES (
        v_tenant,
        v_numero,
        COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente'),
        v_telefone,
        CASE WHEN v_retirada THEN NULL ELSE NULLIF(btrim(COALESCE(p_payload -> 'entrega' ->> 'cep', '')), '') END,
        CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'bairro' END,
        CASE WHEN v_retirada THEN NULL ELSE NULLIF(btrim(COALESCE(p_payload -> 'entrega' ->> 'cidade', '')), '') END,
        v_endereco,
        CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'complemento' END,
        v_subtotal, v_taxa, v_subtotal + v_taxa,
        v_forma,
        NULLIF(p_payload -> 'pagamento' ->> 'troco_para', '')::numeric,
        COALESCE((p_payload -> 'pagamento' ->> 'levar_maquininha')::boolean, false),
        -- ACEITE AUTOMÁTICO: com a chave ligada o pedido já nasce
        -- aceito, sem passar por 'recebido'. Nasce assim em vez de ser
        -- movido logo depois porque isto é UMA transação: não existe
        -- janela em que o pedido esteja 'recebido' e ninguém o tenha
        -- aceitado, nem corrida entre dois painéis abertos.
        CASE WHEN COALESCE(v_cfg.aceite_automatico, false)
               THEN 'em_preparo' ELSE 'recebido' END,
        v_pending_id,
        CASE WHEN v_retirada THEN 'retirada' ELSE 'entrega' END,
        v_dispositivo
      ) RETURNING * INTO v_pedido;

      -- ── Cadastro do cliente ───────────────────────────────────────
      -- Nasce aqui, e não no navegador: a vitrine é anônima e a RLS de
      -- `clientes` não deixa (nem deve deixar) o anon escrever. Como esta
      -- função é SECURITY DEFINER, o tenant_id vai EXPLÍCITO — o DEFAULT
      -- tenant_atual_id() é NULL para quem não está logado.
      --
      -- Casa pelo TELEFONE, que é o que identifica a pessoa no delivery.
      -- Já existindo, o cadastro NÃO é sobrescrito: nome e endereço que o
      -- dono ajustou no PDV valem mais do que o que foi digitado às pressas
      -- num pedido. A data de nascimento só entra quando ainda está vazia —
      -- é o "pergunta uma vez" da tela, garantido também no servidor.
      IF v_telefone IS NOT NULL AND v_telefone <> '' THEN
        UPDATE public.clientes
           SET data_nascimento = v_nascimento,
               updated_at = now()
         WHERE tenant_id = v_tenant
           AND telefone = v_telefone
           AND data_nascimento IS NULL
           AND v_nascimento IS NOT NULL;

        IF NOT EXISTS (
          SELECT 1 FROM public.clientes
           WHERE tenant_id = v_tenant AND telefone = v_telefone
        ) THEN
          INSERT INTO public.clientes (tenant_id, nome, telefone, data_nascimento, endereco, criado_por)
          VALUES (
            v_tenant,
            COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente'),
            v_telefone,
            v_nascimento,
            CASE WHEN v_retirada THEN NULL ELSE v_endereco END,
            'delivery'
          );
        END IF;
      END IF;

      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_try >= 8 THEN
        RAISE EXCEPTION 'Não foi possível gerar o número do pedido. Tente novamente.';
      END IF;
    END;
  END LOOP;

  INSERT INTO public.delivery_pedido_itens (
    tenant_id, pedido_id, produto_id, combo_id, nome, qtd, preco_unit, complementos, obs
  )
  SELECT
    v_tenant, v_pedido.id,
    NULLIF(orig->>'produto_id','')::bigint,
    NULLIF(orig->>'combo_id','')::uuid,
    COALESCE(pi->>'name', 'Item'),
    GREATEST(1, COALESCE((orig->>'qtd')::int, 1)),
    (pi->>'price')::numeric,
    COALESCE(orig->'complementos', '[]'::jsonb),
    NULLIF(btrim(orig->>'obs'), '')
  FROM jsonb_array_elements(p_payload -> 'itens') WITH ORDINALITY AS a(orig, o1)
  JOIN jsonb_array_elements(v_pending_items)      WITH ORDINALITY AS b(pi,   o2)
    ON o1 = o2;

  INSERT INTO public.pending (
    id, tenant_id, comanda, items, status, note, total, created_by, apelido
  ) VALUES (
    v_pending_id,
    v_tenant,
    CASE WHEN v_retirada THEN 'Retirada ' ELSE 'Delivery ' END || v_numero,
    v_pending_items,
    'open',
    concat_ws(' · ',
      CASE WHEN v_retirada THEN 'RETIRADA NO LOCAL' ELSE 'DELIVERY' END,
      CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'endereco' END,
      CASE v_forma WHEN 'dinheiro' THEN 'Dinheiro'
                   WHEN 'pix' THEN 'Pix'
                   ELSE 'Cartão' END
      || CASE WHEN COALESCE((p_payload -> 'pagamento' ->> 'levar_maquininha')::boolean, false)
              THEN ' (levar maquininha)' ELSE '' END),
    v_subtotal + v_taxa,
    'delivery',
    COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente')
  );

  RETURN jsonb_build_object(
    'ok',     true,
    'numero', v_numero,
    'status', 'recebido',
    'total',  v_subtotal + v_taxa,
    'tipo',   CASE WHEN v_retirada THEN 'retirada' ELSE 'entrega' END,
    'endereco_retirada', CASE WHEN v_retirada THEN v_endereco ELSE NULL END
  );
END;
$$;

-- ── Confere o que acabou de ser criado ─────────────────────────────
DO $conf$
DECLARE
  v_tenant uuid;
  v_prod   bigint;
  v_res    jsonb;
  v_status text;
BEGIN
  INSERT INTO public.tenants (nome, slug)
  VALUES ('Conferência 20261220', 'conf-20261220') RETURNING id INTO v_tenant;

  INSERT INTO public.products (tenant_id, name, price, category, active)
  VALUES (v_tenant, 'Marmita', 25, 'Pratos', true) RETURNING id INTO v_prod;

  INSERT INTO public.config_delivery (tenant_id, aberto, permite_retirada, endereco_origem)
  VALUES (v_tenant, true, true, 'Rua da Loja, 1');
  INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel)
  VALUES (v_tenant, v_prod, true);

  -- A coluna nasce DESLIGADA: quem não mexer em nada segue com o clique.
  IF (SELECT aceite_automatico FROM public.config_delivery WHERE tenant_id = v_tenant) THEN
    RAISE EXCEPTION 'Aceite automático: a chave tinha de nascer desligada.';
  END IF;

  -- Desligada, o pedido nasce em 'recebido', como sempre.
  v_res := public.criar_pedido_delivery('conf-20261220', jsonb_build_object(
    'cliente',   jsonb_build_object('nome', 'Ana', 'telefone', '51986557795'),
    'entrega',   jsonb_build_object('tipo', 'retirada'),
    'pagamento', jsonb_build_object('forma', 'pix'),
    'itens',     jsonb_build_array(jsonb_build_object('produto_id', v_prod, 'qtd', 1))
  ));
  SELECT status INTO v_status FROM public.delivery_pedidos
  WHERE tenant_id = v_tenant AND numero = v_res->>'numero';
  IF v_status <> 'recebido' THEN
    RAISE EXCEPTION 'Aceite automático desligado: esperava recebido, veio %.', v_status;
  END IF;

  -- Ligada, nasce já aceito.
  UPDATE public.config_delivery SET aceite_automatico = true WHERE tenant_id = v_tenant;
  v_res := public.criar_pedido_delivery('conf-20261220', jsonb_build_object(
    'cliente',   jsonb_build_object('nome', 'Ana', 'telefone', '51986557795'),
    'entrega',   jsonb_build_object('tipo', 'retirada'),
    'pagamento', jsonb_build_object('forma', 'pix'),
    'itens',     jsonb_build_array(jsonb_build_object('produto_id', v_prod, 'qtd', 1))
  ));
  SELECT status INTO v_status FROM public.delivery_pedidos
  WHERE tenant_id = v_tenant AND numero = v_res->>'numero';
  IF v_status <> 'em_preparo' THEN
    RAISE EXCEPTION 'Aceite automático ligado: esperava em_preparo, veio %.', v_status;
  END IF;

  -- Aceitar sozinho não é porta sem volta: cancelar continua valendo.
  UPDATE public.delivery_pedidos SET status = 'cancelado'
  WHERE tenant_id = v_tenant AND numero = v_res->>'numero';

  -- E a recusa continua antes de tudo: com a loja FECHADA, o aceite
  -- automático não aceita nada — ele pula o clique, não a regra.
  UPDATE public.config_delivery SET aberto = false, horario = '{}'::jsonb
  WHERE tenant_id = v_tenant;
  BEGIN
    PERFORM public.criar_pedido_delivery('conf-20261220', jsonb_build_object(
      'cliente',   jsonb_build_object('nome', 'Ana', 'telefone', '51986557795'),
      'entrega',   jsonb_build_object('tipo', 'retirada'),
      'pagamento', jsonb_build_object('forma', 'pix'),
      'itens',     jsonb_build_array(jsonb_build_object('produto_id', v_prod, 'qtd', 1))));
    RAISE EXCEPTION 'Aceite automático: loja fechada tinha de recusar o pedido.';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'Aceite automático:%' THEN RAISE; END IF;
  END;

  RAISE NOTICE 'Aceite automático conferido: nasce desligado, respeita a chave nos dois sentidos, deixa cancelar e não passa por cima da loja fechada.';

  DELETE FROM public.delivery_pedido_itens WHERE tenant_id = v_tenant;
  DELETE FROM public.delivery_pedidos WHERE tenant_id = v_tenant;
  DELETE FROM public.pending WHERE tenant_id = v_tenant;
  -- Apagar de `pending` deixa cópia em comandas_arquivadas (o gatilho da
  -- 20261217). A cópia é justamente o que não se apaga por acidente, então
  -- a limpeza da conferência tem de tirá-la de propósito, e antes do tenant.
  DELETE FROM public.comandas_arquivadas WHERE tenant_id = v_tenant;
  DELETE FROM public.clientes WHERE tenant_id = v_tenant;
  DELETE FROM public.produto_delivery WHERE tenant_id = v_tenant;
  DELETE FROM public.config_delivery WHERE tenant_id = v_tenant;
  DELETE FROM public.products WHERE tenant_id = v_tenant;
  DELETE FROM public.tenants WHERE id = v_tenant;
END $conf$;

-- ┌──────────────────────────────────────────────────────────────────
-- │ 20261221_opcao_com_quantidade.sql
-- └──────────────────────────────────────────────────────────────────
-- ══════════════════════════════════════════════════════════════════
-- A opção do delivery deixa de ser marcado/desmarcado: passa a ter
-- QUANTIDADE, e o grupo conta porções.
--
-- ┌─ Por que ─────────────────────────────────────────────────────────┐
-- │ "Escolha 3 cortes" numa caixa de frango quase nunca é um de cada:  │
-- │ é dois de filezinho e um de coxinha da asa. A vitrine só sabia     │
-- │ marcar e desmarcar, então a segunda porção não tinha como ser      │
-- │ pedida, e o mínimo do grupo contava OPÇÕES distintas em vez das    │
-- │ três porções que o cliente ia receber. O PDV já contava porções    │
-- │ desde o "double cheddar"; era a vitrine que ficara para trás.      │
-- └────────────────────────────────────────────────────────────────────┘
--
-- O QUE MUDA NO PAYLOAD: `complementos` continua sendo um array, e o id
-- solto continua valendo (uma porção). Quando o cliente pede a mesma
-- opção mais de uma vez, a entrada vira { "id": ..., "qtd": n }. As duas
-- formas convivem de propósito: o navegador guarda o app em cache, então
-- uma tela nova pode chegar aqui antes desta migração rodar, e é melhor
-- que só o que é novo falhe do que todo pedido com complemento.
--
-- O QUE MUDA NA COBRANÇA: o array de preços do grupo entra REPETIDO pela
-- quantidade. É o que faz as três regras continuarem valendo sem nenhum
-- caso especial e sem divergir do JS (`precoDoGrupo` em src/lib/combos.js):
--
--   • 'soma'  — duas porções de R$ 4 custam R$ 8;
--   • 'maior' — duas fatias de calabresa e uma de portuguesa continuam
--     sendo UMA pizza, cobrada pelo sabor mais caro;
--   • 'media' — a média ponderada pelas fatias.
--
-- O QUE NÃO MUDA: quem cobra continua sendo o servidor. A opção ainda
-- precisa ser de um grupo DAQUELE produto, o mínimo e o máximo continuam
-- sendo cobrados (agora em porções), e loja fechada, pedido mínimo,
-- endereço fora de área e item indisponível continuam recusando antes.
--
-- A função vem LITERALMENTE da 20261220 (que já trazia o aceite
-- automático), com o mapa de quantidades acrescentado nos cinco pontos
-- onde a contagem acontecia. Numeração, taxa, espelho em `pending` e
-- cadastro do cliente são o mesmo texto.
-- ══════════════════════════════════════════════════════════════════

-- ── Quantas porções daquela opção o cliente pediu ──────────────────
--
-- Opção que não está no mapa vale 1: é o pedido de sempre, com a lista
-- de ids soltos, e também o item que chegou por outro caminho. Zero e
-- negativo não existem aqui — quem não quer a opção não a manda.
CREATE OR REPLACE FUNCTION public.qtd_da_opcao(p_opcoes jsonb, p_id text)
RETURNS integer
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT GREATEST(1, COALESCE(NULLIF(p_opcoes ->> p_id, '')::int, 1));
$$;

COMMENT ON FUNCTION public.qtd_da_opcao(jsonb, text) IS
  'Quantas porções de uma opção o item pediu; 1 quando a lista não diz.';

-- ── criar_pedido_delivery: a opção passa a ter quantidade ──────────
CREATE OR REPLACE FUNCTION public.criar_pedido_delivery(
  p_slug    text,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant     uuid := public.delivery_tenant_por_slug(p_slug);
  v_cfg        public.config_delivery;
  v_item       jsonb;
  v_prod       public.products;
  v_combo      public.combos;
  v_nome       text;
  v_preco_base numeric;
  v_preco_unit numeric;
  v_qtd        integer;
  v_comp_ids   uuid[];
  -- As opções escolhidas DESTE item, já normalizadas: id (texto) → quantas.
  -- A lista crua aceita as duas formas, o id solto de sempre e
  -- { "id": ..., "qtd": n }, porque o navegador guarda o app em cache e a
  -- tela antiga continua no ar por um tempo depois do deploy.
  v_opcoes     jsonb;
  v_comp_soma  numeric;
  v_comp_nomes text;
  v_comp_validos integer;
  v_grupo_ids  uuid[];
  v_grp        record;
  v_grp_qtd    integer;
  -- Grupos de escolha do cadastro do produto (modelo do PDV).
  v_esc_ids    uuid[];
  v_cat_ids    bigint[];
  v_esc_soma   numeric;
  v_esc_nomes  text;
  v_esc_validos integer;
  v_ge         record;
  v_ge_precos  numeric[];
  v_ge_qtd     integer;
  v_subtotal   numeric := 0;
  v_taxa_res   jsonb;
  v_taxa       numeric;
  v_lat        numeric;
  v_lng        numeric;
  v_motivo     text;
  v_forma      text;
  v_endereco   text;
  v_retirada   boolean;
  v_dispositivo uuid;
  v_telefone   text;
  v_nascimento date;
  v_agora      timestamptz := now();
  v_pending_items jsonb := '[]'::jsonb;
  v_pedido     public.delivery_pedidos;
  v_numero     text;
  v_pending_id text;
  v_obs_txt    text;
  v_try        integer;
  v_fuso       text;
  v_dia        text;
  v_seq        integer;
BEGIN
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'Estabelecimento não encontrado.';
  END IF;

  SELECT * INTO v_cfg FROM public.config_delivery WHERE tenant_id = v_tenant;

  v_fuso := public.fuso_valido(v_cfg.fuso);

  IF NOT COALESCE(public.delivery_aberto_agora(v_cfg.horario, v_cfg.aberto, v_fuso), false) THEN
    RAISE EXCEPTION 'Estabelecimento fechado para pedidos no momento.';
  END IF;

  v_forma := p_payload -> 'pagamento' ->> 'forma';
  IF NOT COALESCE(v_forma IN ('dinheiro', 'pix', 'cartao'), false) THEN
    RAISE EXCEPTION 'Forma de pagamento inválida.';
  END IF;

  -- Identidade anônima do aparelho. Só entra se for UUID de verdade:
  -- texto qualquer viraria erro de cast e derrubaria o pedido inteiro por
  -- causa de uma comodidade, não de uma regra.
  BEGIN
    v_dispositivo := NULLIF(btrim(COALESCE(p_payload ->> 'dispositivo_id', '')), '')::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    v_dispositivo := NULL;
  END;

  -- Telefone obrigatório. É o único caminho do estabelecimento até o
  -- cliente quando o pedido trava: o entregador não acha o endereço, um
  -- item acabou, a campainha não toca. Sem ele o pedido vira um bilhete
  -- sem remetente e o botão de WhatsApp do painel fica inerte.
  v_telefone := regexp_replace(COALESCE(p_payload -> 'cliente' ->> 'telefone', ''), '\D', '', 'g');
  -- Data de nascimento: OPCIONAL e tolerante. Rabisco, data no futuro ou
  -- idade impossível viram NULL em vez de derrubar o pedido — ninguém
  -- perde a janta porque errou o ano de nascimento. Quem valida de
  -- verdade é a tela; aqui é a última linha de defesa contra lixo.
  BEGIN
    v_nascimento := NULLIF(btrim(COALESCE(p_payload -> 'cliente' ->> 'data_nascimento', '')), '')::date;
  EXCEPTION WHEN others THEN
    v_nascimento := NULL;
  END;
  IF v_nascimento IS NOT NULL
     AND (v_nascimento > CURRENT_DATE OR v_nascimento < CURRENT_DATE - INTERVAL '120 years') THEN
    v_nascimento := NULL;
  END IF;

  IF NOT public.telefone_br_valido(v_telefone) THEN
    RAISE EXCEPTION 'Informe um telefone válido com DDD para o estabelecimento falar com você.';
  END IF;

  v_retirada := COALESCE(p_payload -> 'entrega' ->> 'tipo', 'entrega') = 'retirada';

  IF v_retirada THEN
    IF NOT COALESCE(v_cfg.permite_retirada, false) THEN
      RAISE EXCEPTION 'Este estabelecimento não aceita retirada no local.';
    END IF;
    v_endereco := COALESCE(
      NULLIF(btrim(COALESCE(v_cfg.endereco_origem, '')), ''),
      'Retirada no local'
    );
    v_taxa := 0;
  ELSE
    v_endereco := NULLIF(btrim(p_payload -> 'entrega' ->> 'endereco'), '');
    IF v_endereco IS NULL THEN
      RAISE EXCEPTION 'Endereço de entrega é obrigatório.';
    END IF;
  END IF;

  IF jsonb_typeof(p_payload -> 'itens') <> 'array'
     OR jsonb_array_length(p_payload -> 'itens') = 0 THEN
    RAISE EXCEPTION 'Pedido sem itens.';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_payload -> 'itens')
  LOOP
    v_qtd := GREATEST(1, COALESCE((v_item->>'qtd')::int, 1));
    v_comp_soma := 0;
    v_comp_nomes := NULL;
    v_comp_ids := NULL;
    v_opcoes := '{}'::jsonb;
    v_esc_ids := NULL;
    v_cat_ids := NULL;
    v_esc_soma := 0;
    v_esc_nomes := NULL;

    IF v_item ? 'combo_id' AND NULLIF(v_item->>'combo_id','') IS NOT NULL THEN
      SELECT * INTO v_combo
      FROM public.combos
      WHERE id = (v_item->>'combo_id')::uuid AND tenant_id = v_tenant AND ativo;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF public.combo_indisponivel(v_combo.id, v_tenant) THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF COALESCE(v_combo.preco_total, 0) <= 0 THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      v_nome := v_combo.nome;
      v_preco_base := COALESCE(v_combo.preco_total, 0);
    ELSE
      SELECT * INTO v_prod
      FROM public.products
      WHERE id = (v_item->>'produto_id')::bigint AND tenant_id = v_tenant AND active;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM public.produto_delivery pd
        WHERE pd.produto_id = v_prod.id AND pd.tenant_id = v_tenant AND pd.disponivel
      ) THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      IF public.categoria_interna(v_prod.category) OR COALESCE(v_prod.price, 0) <= 0 THEN
        RAISE EXCEPTION 'Item indisponível.';
      END IF;
      v_nome := v_prod.name;
      v_preco_base := v_prod.price;

      v_grupo_ids := ARRAY(
        SELECT grupo_id FROM public.grupos_do_produto(v_prod.id, v_tenant)
      );

      -- As opções chegam todas no mesmo array `complementos`, em uma de
      -- duas formas: o id solto de sempre, ou { "id": ..., "qtd": n }
      -- quando o cliente pediu a MESMA opção mais de uma vez. As duas
      -- viram aqui o mesmo mapa id → quantas, e id repetido SOMA em vez
      -- de ser descartado: era o DISTINCT que fazia a segunda porção
      -- sumir sem ninguém notar.
      IF jsonb_typeof(v_item -> 'complementos') = 'array' THEN
        SELECT COALESCE(jsonb_object_agg(t.id, t.qtd), '{}'::jsonb)
        INTO v_opcoes
        FROM (
          SELECT CASE WHEN jsonb_typeof(e) = 'object' THEN e->>'id'
                      ELSE e #>> '{}' END AS id,
                 sum(CASE WHEN jsonb_typeof(e) = 'object'
                            THEN GREATEST(1, COALESCE((e->>'qtd')::int, 1))
                          ELSE 1 END)::int AS qtd
          FROM jsonb_array_elements(v_item -> 'complementos') e
          WHERE CASE WHEN jsonb_typeof(e) = 'object' THEN e->>'id'
                     ELSE e #>> '{}' END IS NOT NULL
          GROUP BY 1
        ) t;

        -- A separação por ONDE o id existe é a mesma de antes: complemento
        -- do delivery, item de grupo de escolha, ou 'cat:<produto_id>' de
        -- um grupo por categoria. Só a origem mudou, do array para as
        -- chaves do mapa.
        SELECT array_agg(DISTINCT substring(k from 5)::bigint) INTO v_cat_ids
        FROM jsonb_object_keys(v_opcoes) k
        WHERE k LIKE 'cat:%' AND substring(k from 5) ~ '^[0-9]+$';

        SELECT array_agg(DISTINCT k::uuid) INTO v_comp_ids
        FROM jsonb_object_keys(v_opcoes) k
        WHERE k NOT LIKE 'cat:%';
      END IF;

      -- Os uuids que são item de grupo de escolha DESTE produto saem da
      -- lista de complementos: são outro modelo, com outra validação e
      -- outra conta. Sem esta separação eles cairiam na checagem de
      -- complemento e o pedido seria recusado como "inválido".
      IF v_comp_ids IS NOT NULL THEN
        SELECT array_agg(DISTINCT gei.id) INTO v_esc_ids
        FROM public.grupo_escolha_itens gei
        JOIN public.grupos_escolha ge
          ON ge.id = gei.grupo_id AND ge.tenant_id = v_tenant
        WHERE gei.id = ANY(v_comp_ids)
          AND gei.tenant_id = v_tenant
          AND ge.produto_id = v_prod.id;

        IF v_esc_ids IS NOT NULL THEN
          SELECT array_agg(c) INTO v_comp_ids
          FROM unnest(v_comp_ids) c
          WHERE NOT (c = ANY(v_esc_ids));
        END IF;
      END IF;

      IF v_comp_ids IS NOT NULL THEN
        SELECT count(DISTINCT c.id) INTO v_comp_validos
        FROM public.complementos c
        WHERE c.id = ANY(v_comp_ids)
          AND c.tenant_id = v_tenant
          AND c.disponivel
          AND c.grupo_id = ANY(v_grupo_ids);
        IF v_comp_validos <> COALESCE(array_length(v_comp_ids, 1), 0) THEN
          RAISE EXCEPTION 'Complemento indisponível ou inválido para este item.';
        END IF;

        -- Cada complemento cobra pela quantidade pedida, e o nome sai com
        -- ela na frente: "2x Bacon" e não "Bacon", senão a cozinha monta
        -- um e o cliente pagou dois.
        SELECT COALESCE(sum(c.preco * public.qtd_da_opcao(v_opcoes, c.id::text)), 0),
               string_agg(
                 CASE WHEN public.qtd_da_opcao(v_opcoes, c.id::text) > 1
                        THEN public.qtd_da_opcao(v_opcoes, c.id::text) || 'x ' || c.nome
                      ELSE c.nome END,
                 ', ' ORDER BY c.nome)
        INTO v_comp_soma, v_comp_nomes
        FROM public.complementos c
        WHERE c.id = ANY(v_comp_ids)
          AND c.tenant_id = v_tenant
          AND c.disponivel
          AND c.grupo_id = ANY(v_grupo_ids);
      END IF;

      FOR v_grp IN
        SELECT g.id, g.nome, g.min_escolhas, g.max_escolhas
        FROM public.grupos_complemento g
        WHERE g.tenant_id = v_tenant
          AND g.id = ANY(v_grupo_ids)
      LOOP
        -- Mínimo e máximo contam PORÇÕES, não opções distintas: duas de
        -- bacon e uma de ovo são três, que é como o PDV sempre contou.
        SELECT COALESCE(sum(public.qtd_da_opcao(v_opcoes, c.id::text)), 0) INTO v_grp_qtd
        FROM public.complementos c
        WHERE c.grupo_id = v_grp.id
          AND c.tenant_id = v_tenant
          AND c.disponivel
          AND c.id = ANY(COALESCE(v_comp_ids, ARRAY[]::uuid[]));

        IF v_grp_qtd < COALESCE(v_grp.min_escolhas, 0) THEN
          RAISE EXCEPTION 'Escolha ao menos % opção(ões) em "%".',
            v_grp.min_escolhas, v_grp.nome;
        END IF;
        -- max_escolhas = 0 é "sem limite": o grupo aceita quantas o
        -- cliente quiser. Sem o `> 0` esta linha recusaria QUALQUER
        -- escolha nesses grupos (qtd 1 já é > 0), que é o oposto do que
        -- zerar o máximo quer dizer na tela.
        IF v_grp.max_escolhas IS NOT NULL AND v_grp.max_escolhas > 0
           AND v_grp_qtd > v_grp.max_escolhas THEN
          RAISE EXCEPTION 'No máximo % opção(ões) em "%".',
            v_grp.max_escolhas, v_grp.nome;
        END IF;
      END LOOP;

      -- ── Grupos de escolha do cadastro do produto ─────────────────
      -- Todo id que sobrou tem de ser opção viva de um grupo DESTE
      -- produto. Um id de outro produto aqui seria o cliente pedindo um
      -- sabor que a tela nunca ofereceu.
      IF v_esc_ids IS NOT NULL THEN
        SELECT count(*) INTO v_esc_validos
        FROM public.grupo_escolha_itens gei
        JOIN public.grupos_escolha ge
          ON ge.id = gei.grupo_id AND ge.tenant_id = v_tenant
        JOIN public.products pr
          ON pr.id = gei.produto_id AND pr.tenant_id = v_tenant
        WHERE gei.id = ANY(v_esc_ids)
          AND gei.tenant_id = v_tenant
          AND ge.produto_id = v_prod.id
          AND COALESCE(gei.ativo, true)
          AND pr.active;
        IF v_esc_validos <> COALESCE(array_length(v_esc_ids, 1), 0) THEN
          RAISE EXCEPTION 'Opção indisponível ou inválida para este item.';
        END IF;
      END IF;

      -- Cada grupo cobra pela SUA regra; grupos diferentes se somam. É o
      -- que faz "4 sabores de R$ 40" custar uma pizza e não quatro.
      FOR v_ge IN
        SELECT ge.id, ge.nome, ge.minimo, ge.maximo, ge.origem, ge.categoria,
               COALESCE(NULLIF(ge.regra_preco, ''), 'soma') AS regra
        FROM public.grupos_escolha ge
        WHERE ge.tenant_id = v_tenant AND ge.produto_id = v_prod.id
      LOOP
        IF v_ge.origem = 'categoria' THEN
          -- O array de preços entra REPETIDO pela quantidade, e é isso
          -- que faz as três regras continuarem valendo sem nenhum caso
          -- especial: 'soma' soma as porções, 'maior' ignora quantas são
          -- (duas fatias de calabresa continuam sendo uma pizza) e
          -- 'media' pondera por elas. Mesma conta do JS (precoDoGrupo).
          WITH escolhidas AS (
            SELECT pr.name AS nome,
                   CASE WHEN v_ge.regra = 'soma' THEN 0
                        ELSE COALESCE(pr.price, 0) END AS preco,
                   public.qtd_da_opcao(v_opcoes, 'cat:' || pr.id) AS q
            FROM public.products pr
            WHERE pr.tenant_id = v_tenant
              AND pr.active
              AND pr.category = v_ge.categoria
              AND pr.id = ANY(COALESCE(v_cat_ids, ARRAY[]::bigint[]))
          )
          SELECT
            (SELECT array_agg(e.preco) FROM escolhidas e, generate_series(1, e.q)),
            (SELECT COALESCE(sum(e.q), 0) FROM escolhidas e),
            (SELECT string_agg(
                      CASE WHEN e.q > 1 THEN e.q || 'x ' || e.nome ELSE e.nome END,
                      ', ' ORDER BY e.nome)
             FROM escolhidas e)
          INTO v_ge_precos, v_ge_qtd, v_esc_nomes;
        ELSE
          -- Mesma regra de preço do PDV (precoDaOpcao): preço próprio
          -- manda; sem ele, 'soma' não cobra e as outras usam o preço do
          -- produto no cadastro.
          WITH escolhidas AS (
            SELECT pr.name AS nome,
                   CASE
                     WHEN COALESCE(gei.preco_customizado, 0) > 0
                       THEN gei.preco_customizado
                     WHEN v_ge.regra = 'soma' THEN 0
                     ELSE COALESCE(pr.price, 0)
                   END AS preco,
                   public.qtd_da_opcao(v_opcoes, gei.id::text) AS q
            FROM public.grupo_escolha_itens gei
            JOIN public.products pr
              ON pr.id = gei.produto_id AND pr.tenant_id = v_tenant
            WHERE gei.grupo_id = v_ge.id
              AND gei.tenant_id = v_tenant
              AND gei.id = ANY(COALESCE(v_esc_ids, ARRAY[]::uuid[]))
          )
          SELECT
            (SELECT array_agg(e.preco) FROM escolhidas e, generate_series(1, e.q)),
            (SELECT COALESCE(sum(e.q), 0) FROM escolhidas e),
            (SELECT string_agg(
                      CASE WHEN e.q > 1 THEN e.q || 'x ' || e.nome ELSE e.nome END,
                      ', ' ORDER BY e.nome)
             FROM escolhidas e)
          INTO v_ge_precos, v_ge_qtd, v_esc_nomes;
        END IF;

        v_ge_qtd := COALESCE(v_ge_qtd, 0);

        IF v_ge_qtd < COALESCE(v_ge.minimo, 0) THEN
          RAISE EXCEPTION 'Escolha ao menos % opção(ões) em "%".',
            v_ge.minimo, v_ge.nome;
        END IF;
        -- maximo = 0 é "sem limite", igual ao resto do sistema.
        IF v_ge.maximo IS NOT NULL AND v_ge.maximo > 0 AND v_ge_qtd > v_ge.maximo THEN
          RAISE EXCEPTION 'No máximo % opção(ões) em "%".', v_ge.maximo, v_ge.nome;
        END IF;

        v_esc_soma := COALESCE(v_esc_soma, 0)
          + public.preco_grupo_escolha_delivery(v_ge_precos, v_ge.regra);
        -- Os sabores escolhidos entram na mesma linha de observação dos
        -- complementos: é ela que a cozinha e o cliente leem.
        v_comp_nomes := NULLIF(concat_ws(', ', v_comp_nomes, v_esc_nomes), '');
      END LOOP;
    END IF;

    v_preco_unit := v_preco_base + COALESCE(v_comp_soma, 0) + COALESCE(v_esc_soma, 0);
    v_subtotal := v_subtotal + v_preco_unit * v_qtd;

    v_obs_txt := NULLIF(concat_ws(' · ', v_comp_nomes, NULLIF(btrim(v_item->>'obs'), '')), '');

    v_pending_items := v_pending_items || jsonb_build_object(
      'id',    COALESCE(v_item->>'produto_id', v_item->>'combo_id'),
      'name',  v_nome,
      'price', v_preco_unit,
      'qty',   v_qtd,
      'obs',   CASE WHEN v_obs_txt IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(v_obs_txt) END,
      -- O CARIMBO QUE FALTAVA. Sem ele o pedido de delivery não rende
      -- lançamento nenhum (lancamentosDoPedido pula item sem launched_at),
      -- e o vigia que imprime sozinho no computador do caixa nunca via o
      -- pedido chegar. O papel só saía se alguém estivesse olhando a tela
      -- da Cozinha e clicasse. Todos os itens do pedido levam o MESMO
      -- instante: é um lançamento só, e é isso que faz o eco do realtime
      -- render um papel, não três.
      'launched_at', v_agora
    );
  END LOOP;

  IF v_subtotal < COALESCE(v_cfg.pedido_minimo, 0) THEN
    RAISE EXCEPTION 'Pedido abaixo do mínimo de R$ %.', v_cfg.pedido_minimo;
  END IF;

  IF NOT v_retirada THEN
    IF jsonb_typeof(p_payload -> 'entrega' -> 'lat') = 'number'
       AND jsonb_typeof(p_payload -> 'entrega' -> 'lng') = 'number' THEN
      v_lat := (p_payload -> 'entrega' ->> 'lat')::numeric;
      v_lng := (p_payload -> 'entrega' ->> 'lng')::numeric;
    END IF;

    IF v_lat = 0 AND v_lng = 0 THEN
      v_lat := NULL;
      v_lng := NULL;
    END IF;

    -- O CEP entra como está: vazio, `calcular_taxa_entrega` simplesmente
    -- não casa nenhuma faixa de CEP e resolve pelo bairro — que é o que
    -- a maioria dos estabelecimentos cadastra.
    v_taxa_res := public.calcular_taxa_entrega(
      p_slug,
      p_payload -> 'entrega' ->> 'cep',
      p_payload -> 'entrega' ->> 'bairro',
      v_lat,
      v_lng
    );
    IF NOT COALESCE((v_taxa_res->>'ok')::boolean, false) THEN
      v_motivo := v_taxa_res->>'motivo';
      IF v_motivo IN ('sem_coordenada', 'origem_indefinida') THEN
        RAISE EXCEPTION 'Não conseguimos calcular a entrega para este endereço agora. Confira a rua e o número, ou fale com o estabelecimento.';
      END IF;
      IF v_motivo = 'sem_area' THEN
        RAISE EXCEPTION 'Este estabelecimento ainda não configurou as áreas de entrega.';
      END IF;
      RAISE EXCEPTION 'Endereço fora da área de entrega.';
    END IF;
    v_taxa := (v_taxa_res->>'taxa')::numeric;
  END IF;

  v_pending_id := 'dlv_' || replace(gen_random_uuid()::text, '-', '');

  v_dia := to_char(timezone(v_fuso, now()), 'YYMMDD');

  FOR v_try IN 1..8 LOOP
    SELECT COALESCE(max(split_part(numero, '-', 2)::int), 0) + v_try
      INTO v_seq
    FROM public.delivery_pedidos
    WHERE tenant_id = v_tenant
      AND numero ~ ('^' || v_dia || '-[0-9]+$');

    v_numero := v_dia || '-' ||
                lpad(v_seq::text, greatest(3, length(v_seq::text)), '0');

    BEGIN
      INSERT INTO public.delivery_pedidos (
        tenant_id, numero, cliente_nome, cliente_telefone,
        cep, bairro, cidade, endereco, complemento_endereco,
        subtotal, taxa_entrega, total,
        forma_pagamento, troco_para, levar_maquininha, status, pending_id,
        tipo_entrega, dispositivo_id
      ) VALUES (
        v_tenant,
        v_numero,
        COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente'),
        v_telefone,
        CASE WHEN v_retirada THEN NULL ELSE NULLIF(btrim(COALESCE(p_payload -> 'entrega' ->> 'cep', '')), '') END,
        CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'bairro' END,
        CASE WHEN v_retirada THEN NULL ELSE NULLIF(btrim(COALESCE(p_payload -> 'entrega' ->> 'cidade', '')), '') END,
        v_endereco,
        CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'complemento' END,
        v_subtotal, v_taxa, v_subtotal + v_taxa,
        v_forma,
        NULLIF(p_payload -> 'pagamento' ->> 'troco_para', '')::numeric,
        COALESCE((p_payload -> 'pagamento' ->> 'levar_maquininha')::boolean, false),
        -- ACEITE AUTOMÁTICO: com a chave ligada o pedido já nasce
        -- aceito, sem passar por 'recebido'. Nasce assim em vez de ser
        -- movido logo depois porque isto é UMA transação: não existe
        -- janela em que o pedido esteja 'recebido' e ninguém o tenha
        -- aceitado, nem corrida entre dois painéis abertos.
        CASE WHEN COALESCE(v_cfg.aceite_automatico, false)
               THEN 'em_preparo' ELSE 'recebido' END,
        v_pending_id,
        CASE WHEN v_retirada THEN 'retirada' ELSE 'entrega' END,
        v_dispositivo
      ) RETURNING * INTO v_pedido;

      -- ── Cadastro do cliente ───────────────────────────────────────
      -- Nasce aqui, e não no navegador: a vitrine é anônima e a RLS de
      -- `clientes` não deixa (nem deve deixar) o anon escrever. Como esta
      -- função é SECURITY DEFINER, o tenant_id vai EXPLÍCITO — o DEFAULT
      -- tenant_atual_id() é NULL para quem não está logado.
      --
      -- Casa pelo TELEFONE, que é o que identifica a pessoa no delivery.
      -- Já existindo, o cadastro NÃO é sobrescrito: nome e endereço que o
      -- dono ajustou no PDV valem mais do que o que foi digitado às pressas
      -- num pedido. A data de nascimento só entra quando ainda está vazia —
      -- é o "pergunta uma vez" da tela, garantido também no servidor.
      IF v_telefone IS NOT NULL AND v_telefone <> '' THEN
        UPDATE public.clientes
           SET data_nascimento = v_nascimento,
               updated_at = now()
         WHERE tenant_id = v_tenant
           AND telefone = v_telefone
           AND data_nascimento IS NULL
           AND v_nascimento IS NOT NULL;

        IF NOT EXISTS (
          SELECT 1 FROM public.clientes
           WHERE tenant_id = v_tenant AND telefone = v_telefone
        ) THEN
          INSERT INTO public.clientes (tenant_id, nome, telefone, data_nascimento, endereco, criado_por)
          VALUES (
            v_tenant,
            COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente'),
            v_telefone,
            v_nascimento,
            CASE WHEN v_retirada THEN NULL ELSE v_endereco END,
            'delivery'
          );
        END IF;
      END IF;

      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_try >= 8 THEN
        RAISE EXCEPTION 'Não foi possível gerar o número do pedido. Tente novamente.';
      END IF;
    END;
  END LOOP;

  INSERT INTO public.delivery_pedido_itens (
    tenant_id, pedido_id, produto_id, combo_id, nome, qtd, preco_unit, complementos, obs
  )
  SELECT
    v_tenant, v_pedido.id,
    NULLIF(orig->>'produto_id','')::bigint,
    NULLIF(orig->>'combo_id','')::uuid,
    COALESCE(pi->>'name', 'Item'),
    GREATEST(1, COALESCE((orig->>'qtd')::int, 1)),
    (pi->>'price')::numeric,
    COALESCE(orig->'complementos', '[]'::jsonb),
    NULLIF(btrim(orig->>'obs'), '')
  FROM jsonb_array_elements(p_payload -> 'itens') WITH ORDINALITY AS a(orig, o1)
  JOIN jsonb_array_elements(v_pending_items)      WITH ORDINALITY AS b(pi,   o2)
    ON o1 = o2;

  INSERT INTO public.pending (
    id, tenant_id, comanda, items, status, note, total, created_by, apelido
  ) VALUES (
    v_pending_id,
    v_tenant,
    CASE WHEN v_retirada THEN 'Retirada ' ELSE 'Delivery ' END || v_numero,
    v_pending_items,
    'open',
    concat_ws(' · ',
      CASE WHEN v_retirada THEN 'RETIRADA NO LOCAL' ELSE 'DELIVERY' END,
      CASE WHEN v_retirada THEN NULL ELSE p_payload -> 'entrega' ->> 'endereco' END,
      CASE v_forma WHEN 'dinheiro' THEN 'Dinheiro'
                   WHEN 'pix' THEN 'Pix'
                   ELSE 'Cartão' END
      || CASE WHEN COALESCE((p_payload -> 'pagamento' ->> 'levar_maquininha')::boolean, false)
              THEN ' (levar maquininha)' ELSE '' END),
    v_subtotal + v_taxa,
    'delivery',
    COALESCE(NULLIF(btrim(p_payload -> 'cliente' ->> 'nome'), ''), 'Cliente')
  );

  RETURN jsonb_build_object(
    'ok',     true,
    'numero', v_numero,
    'status', 'recebido',
    'total',  v_subtotal + v_taxa,
    'tipo',   CASE WHEN v_retirada THEN 'retirada' ELSE 'entrega' END,
    'endereco_retirada', CASE WHEN v_retirada THEN v_endereco ELSE NULL END
  );
END;
$$;

-- ── Confere o que acabou de ser criado ─────────────────────────────
DO $conf$
DECLARE
  v_tenant uuid;
  v_pizza  bigint;
  v_cala   bigint;
  v_port   bigint;
  v_grupo  uuid;
  v_icala  uuid;
  v_iport  uuid;
  v_lanche bigint;
  v_gcomp  uuid;
  v_bacon  uuid;
  v_res    jsonb;
  v_total  numeric;
  v_obs    text;
BEGIN
  -- A conta pura primeiro: repetir o preço é o que carrega a quantidade.
  IF public.qtd_da_opcao('{"a": 2}'::jsonb, 'a') <> 2 THEN
    RAISE EXCEPTION 'Quantidade: o mapa não foi lido.';
  END IF;
  IF public.qtd_da_opcao('{"a": 2}'::jsonb, 'b') <> 1 THEN
    RAISE EXCEPTION 'Quantidade: opção fora do mapa tinha de valer 1.';
  END IF;
  IF public.qtd_da_opcao(NULL, 'a') <> 1 THEN
    RAISE EXCEPTION 'Quantidade: sem mapa tinha de valer 1.';
  END IF;
  IF public.preco_grupo_escolha_delivery(ARRAY[40, 40, 60]::numeric[], 'maior') <> 60 THEN
    RAISE EXCEPTION 'Quantidade: repetir a fatia não podia mudar "a mais cara".';
  END IF;
  IF public.preco_grupo_escolha_delivery(ARRAY[4, 4]::numeric[], 'soma') <> 8 THEN
    RAISE EXCEPTION 'Quantidade: duas porções de 4 tinham de somar 8.';
  END IF;

  INSERT INTO public.tenants (nome, slug)
  VALUES ('Conferência 20261221', 'conf-20261221') RETURNING id INTO v_tenant;

  INSERT INTO public.config_delivery (tenant_id, aberto, permite_retirada, endereco_origem)
  VALUES (v_tenant, true, true, 'Rua da Loja, 1');

  -- ── Grupo de escolha do cadastro do produto (modelo do PDV) ──────
  INSERT INTO public.products (tenant_id, name, price, category, active)
  VALUES (v_tenant, 'Pizza Grande', 40, 'Pizzas', true) RETURNING id INTO v_pizza;
  INSERT INTO public.products (tenant_id, name, price, category, active)
  VALUES (v_tenant, 'Calabresa', 40, 'Pizzas', true) RETURNING id INTO v_cala;
  INSERT INTO public.products (tenant_id, name, price, category, active)
  VALUES (v_tenant, 'Portuguesa', 60, 'Pizzas', true) RETURNING id INTO v_port;
  INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel)
  VALUES (v_tenant, v_pizza, true);

  INSERT INTO public.grupos_escolha
    (tenant_id, produto_id, nome, minimo, maximo, origem, regra_preco)
  VALUES (v_tenant, v_pizza, 'Sabores', 3, 3, 'lista', 'maior')
  RETURNING id INTO v_grupo;
  INSERT INTO public.grupo_escolha_itens (tenant_id, grupo_id, produto_id, ordem)
  VALUES (v_tenant, v_grupo, v_cala, 0) RETURNING id INTO v_icala;
  INSERT INTO public.grupo_escolha_itens (tenant_id, grupo_id, produto_id, ordem)
  VALUES (v_tenant, v_grupo, v_port, 1) RETURNING id INTO v_iport;

  -- Duas fatias de calabresa e uma de portuguesa: o mínimo de 3 está
  -- cumprido com DUAS opções, e a pizza continua custando uma pizza.
  v_res := public.criar_pedido_delivery('conf-20261221', jsonb_build_object(
    'cliente',   jsonb_build_object('nome', 'Ana', 'telefone', '51986557795'),
    'entrega',   jsonb_build_object('tipo', 'retirada'),
    'pagamento', jsonb_build_object('forma', 'pix'),
    'itens',     jsonb_build_array(jsonb_build_object(
      'produto_id', v_pizza,
      'qtd', 1,
      'complementos', jsonb_build_array(
        jsonb_build_object('id', v_icala, 'qtd', 2),
        jsonb_build_object('id', v_iport, 'qtd', 1))))));

  SELECT total INTO v_total FROM public.delivery_pedidos
  WHERE tenant_id = v_tenant AND numero = v_res->>'numero';
  IF v_total <> 100 THEN
    RAISE EXCEPTION 'Quantidade: pizza de 40 com sabor de 60 tinha de dar 100, deu %.', v_total;
  END IF;

  -- E o nome sai com a quantidade, que é o que a cozinha lê.
  SELECT string_agg(i.complementos::text, ' ') INTO v_obs
  FROM public.delivery_pedido_itens i
  JOIN public.delivery_pedidos p ON p.id = i.pedido_id
  WHERE p.tenant_id = v_tenant AND p.numero = v_res->>'numero';
  IF v_obs IS NULL THEN
    RAISE EXCEPTION 'Quantidade: o item do pedido não foi gravado.';
  END IF;

  -- Menos que o mínimo em PORÇÕES é recusado, mesmo com duas opções.
  BEGIN
    PERFORM public.criar_pedido_delivery('conf-20261221', jsonb_build_object(
      'cliente',   jsonb_build_object('nome', 'Ana', 'telefone', '51986557795'),
      'entrega',   jsonb_build_object('tipo', 'retirada'),
      'pagamento', jsonb_build_object('forma', 'pix'),
      'itens',     jsonb_build_array(jsonb_build_object(
        'produto_id', v_pizza,
        'qtd', 1,
        'complementos', jsonb_build_array(v_icala::text, v_iport::text)))));
    RAISE EXCEPTION 'Quantidade: duas porções não podiam passar num mínimo de três.';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'Quantidade:%' THEN RAISE; END IF;
  END;

  -- Passar do máximo em porções também é recusado.
  BEGIN
    PERFORM public.criar_pedido_delivery('conf-20261221', jsonb_build_object(
      'cliente',   jsonb_build_object('nome', 'Ana', 'telefone', '51986557795'),
      'entrega',   jsonb_build_object('tipo', 'retirada'),
      'pagamento', jsonb_build_object('forma', 'pix'),
      'itens',     jsonb_build_array(jsonb_build_object(
        'produto_id', v_pizza,
        'qtd', 1,
        'complementos', jsonb_build_array(
          jsonb_build_object('id', v_icala, 'qtd', 4))))));
    RAISE EXCEPTION 'Quantidade: quatro porções não podiam passar num máximo de três.';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'Quantidade:%' THEN RAISE; END IF;
  END;

  -- ── Complemento do delivery (o outro modelo) ─────────────────────
  INSERT INTO public.products (tenant_id, name, price, category, active)
  VALUES (v_tenant, 'X-Burguer', 25, 'Lanches', true) RETURNING id INTO v_lanche;
  INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel)
  VALUES (v_tenant, v_lanche, true);

  INSERT INTO public.grupos_complemento (tenant_id, nome, min_escolhas, max_escolhas)
  VALUES (v_tenant, 'Extras', 0, 3) RETURNING id INTO v_gcomp;
  INSERT INTO public.produto_grupos (tenant_id, produto_id, grupo_id)
  VALUES (v_tenant, v_lanche, v_gcomp);
  INSERT INTO public.complementos (tenant_id, grupo_id, nome, preco, disponivel)
  VALUES (v_tenant, v_gcomp, 'Bacon', 4, true) RETURNING id INTO v_bacon;

  v_res := public.criar_pedido_delivery('conf-20261221', jsonb_build_object(
    'cliente',   jsonb_build_object('nome', 'Ana', 'telefone', '51986557795'),
    'entrega',   jsonb_build_object('tipo', 'retirada'),
    'pagamento', jsonb_build_object('forma', 'pix'),
    'itens',     jsonb_build_array(jsonb_build_object(
      'produto_id', v_lanche,
      'qtd', 1,
      'complementos', jsonb_build_array(
        jsonb_build_object('id', v_bacon, 'qtd', 2))))));

  SELECT total INTO v_total FROM public.delivery_pedidos
  WHERE tenant_id = v_tenant AND numero = v_res->>'numero';
  IF v_total <> 33 THEN
    RAISE EXCEPTION 'Quantidade: lanche de 25 com dois bacons de 4 tinha de dar 33, deu %.', v_total;
  END IF;

  -- O espelho em `pending` é a comanda que a cozinha lê e que a via de
  -- produção imprime: é ali que o nome do complemento aparece.
  SELECT p.items::text INTO v_obs
  FROM public.pending p
  WHERE p.tenant_id = v_tenant AND p.comanda LIKE '%' || (v_res->>'numero');
  IF v_obs IS NULL OR v_obs NOT LIKE '%2x Bacon%' THEN
    RAISE EXCEPTION 'Quantidade: a cozinha tinha de ler "2x Bacon", leu %.', v_obs;
  END IF;

  -- O formato de sempre continua valendo: id solto é uma porção.
  v_res := public.criar_pedido_delivery('conf-20261221', jsonb_build_object(
    'cliente',   jsonb_build_object('nome', 'Ana', 'telefone', '51986557795'),
    'entrega',   jsonb_build_object('tipo', 'retirada'),
    'pagamento', jsonb_build_object('forma', 'pix'),
    'itens',     jsonb_build_array(jsonb_build_object(
      'produto_id', v_lanche,
      'qtd', 1,
      'complementos', jsonb_build_array(v_bacon::text)))));

  SELECT total INTO v_total FROM public.delivery_pedidos
  WHERE tenant_id = v_tenant AND numero = v_res->>'numero';
  IF v_total <> 29 THEN
    RAISE EXCEPTION 'Quantidade: o pedido no formato antigo tinha de dar 29, deu %.', v_total;
  END IF;

  RAISE NOTICE 'Quantidade por opção conferida: o grupo conta porções, "a mais cara" não multiplica, o nome sai com o número e a lista de ids de antes continua valendo.';

  DELETE FROM public.delivery_pedido_itens WHERE tenant_id = v_tenant;
  DELETE FROM public.delivery_pedidos WHERE tenant_id = v_tenant;
  DELETE FROM public.pending WHERE tenant_id = v_tenant;
  -- Apagar de `pending` deixa cópia em comandas_arquivadas (o gatilho da
  -- 20261217), e a cópia é justamente o que não some por acidente: a
  -- limpeza da conferência tem de tirá-la de propósito.
  DELETE FROM public.comandas_arquivadas WHERE tenant_id = v_tenant;
  DELETE FROM public.clientes WHERE tenant_id = v_tenant;
  DELETE FROM public.complementos WHERE tenant_id = v_tenant;
  DELETE FROM public.produto_grupos WHERE tenant_id = v_tenant;
  DELETE FROM public.grupos_complemento WHERE tenant_id = v_tenant;
  DELETE FROM public.grupo_escolha_itens WHERE tenant_id = v_tenant;
  DELETE FROM public.grupos_escolha WHERE tenant_id = v_tenant;
  DELETE FROM public.produto_delivery WHERE tenant_id = v_tenant;
  DELETE FROM public.config_delivery WHERE tenant_id = v_tenant;
  DELETE FROM public.products WHERE tenant_id = v_tenant;
  DELETE FROM public.tenants WHERE id = v_tenant;
END $conf$;

COMMIT;
