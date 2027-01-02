-- =============================================================
-- GastroMundi — Schema de referência
--
-- O QUE ESTE ARQUIVO É: a melhor descrição do banco que se obtém lendo
-- supabase/migrations/*.sql. Revisado em 2026-08-02 (TD016).
--
-- O QUE ELE NÃO É: um dump do banco. O bloco "núcleo operacional" abaixo
-- nasceu de uma leitura direta da produção em 2026-07-04
-- (information_schema + pg_catalog); de lá pra cá o arquivo acompanha as
-- migrations, e ninguém reconferiu contra o banco desde então. Só um
-- `supabase db dump -f supabase/schema.sql --schema public` (exige Docker
-- e a senha do banco) devolve a garantia de que os dois batem.
--
-- Consequência prática: use este arquivo para saber QUE tabela e QUE
-- coluna existem. Para o detalhe exato de uma coluna recém-criada, a
-- migration que a criou é a fonte — ela é que rodou no banco.
--
-- NÃO edite à mão para mudar schema: mudança nasce em
-- supabase/migrations/ e este arquivo é atualizado junto.
-- `src/lib/schemaSqlGuard.test.js` quebra a suíte quando uma tabela nova,
-- um tenant_id novo ou um DROP TABLE não chega aqui.
--
-- ── Migrations descritas aqui que podem NÃO estar no banco ────
-- Entregues em código, aplicação manual pendente pelo dono:
--   20260912_analytics_plataforma.sql          (só funções)
--   20260913_estorno_pagamento_assinatura.sql  (funções + as 3 colunas
--                                               estornado_* de
--                                               assinaturas_pagamentos)
--   20260914_identidade_tenant.sql             (só funções)
--   20260915_alternar_addon_tenant.sql         (só funções)
--   20261230_jarvas_limite_diario.sql          (coluna planos.jarvas_perguntas_dia,
--                                               tabela jarvas_uso_diario e a RPC)
--   20261231_tempo_real_broadcast.sql          (gatilhos gm_transmitir nas 6 tabelas ao
--                                               vivo e a policy em realtime.messages)
--   20270101_operator_logs_arquivo.sql         (índice, tabela operator_logs_arquivo
--                                               e a RPC arquivar_operator_logs)
--
-- ── Convenções de RLS ─────────────────────────────────────────
-- (20240107_rls_por_role.sql; claim corrigido em
--  20260722_fix_jwt_role_claim_v2.sql)
--   auth.role() = 'authenticated'                          → qualquer usuário logado
--   (auth.jwt() -> 'app_metadata' ->> 'gastro_role')        → 'admin' | 'gerente' | 'caixa' | 'garcom' | 'plataforma'
--   NUNCA usar (auth.jwt() ->> 'role') para o papel do app — a raiz
--   `role` do JWT é reservada pelo PostgREST pro role do banco
--   (sempre 'authenticated'); o papel de negócio só existe em
--   app_metadata.gastro_role, injetado pelo custom_access_token_hook
--   (20240105/20240108) a partir de public.users.
--
-- ── Convenção de isolamento por tenant ────────────────────────
-- (20260723/20260724; estendida por 20260726, 20260743 e 20260813)
--   public.tenant_atual_id() → uuid do tenant do usuário logado, lido de
--     app_metadata.tenant_id no JWT. É o DEFAULT da coluna tenant_id em
--     toda tabela isolada — o app nunca envia tenant_id no INSERT.
--   Além da policy de papel, cada tabela isolada tem UMA policy a mais:
--     CREATE POLICY <tabela>_tenant_isolation ON public.<tabela>
--       AS RESTRICTIVE FOR ALL
--       USING (tenant_id = public.tenant_atual_id())
--       WITH CHECK (tenant_id = public.tenant_atual_id());
--   RESTRICTIVE é o ponto: ela não CONCEDE nada, ela SUBTRAI. Some com a
--   policy de papel e o usuário perde o acesso; some com a RESTRICTIVE e
--   ele passa a ver os outros estabelecimentos. As duas precisam existir.
--   public.is_super_admin() → true quando gastro_role = 'plataforma' no token
--     E o cadastro em users está ativo com esse cargo, conferido na hora (20270314).
--     O super-admin tem tenant_id NULL (está "acima" dos tenants) e é a
--     única exceção ao isolamento — só nas tabelas da plataforma.
-- =============================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- =============================================================
-- CAMADA DA PLATAFORMA (SaaS multi-estabelecimento — decisão 017)
-- Estas tabelas NÃO são isoladas por tenant_id: elas descrevem os
-- tenants. Quem escreve nelas é o Console da plataforma (F022), sempre
-- por RPC SECURITY DEFINER guardada por is_super_admin() — várias delas
-- não têm policy de escrita nenhuma, de propósito.
-- =============================================================

-- ── tenants (o estabelecimento) — 20260716_tenants_minimo.sql ──
-- tema: jsonb de white-label (cores, layout, nome de exibição, logo).
-- slug (20260740): identificador de URL, usado pelo delivery público.
CREATE TABLE public.tenants (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  nome         text        NOT NULL,
  tema         jsonb       NOT NULL DEFAULT '{}',
  plano_codigo text        NOT NULL DEFAULT 'avancado' REFERENCES public.planos(codigo), -- 20260717
  slug         text,                                                                     -- 20260740
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- ── planos / planos_modulos (F013) — 20260717_planos_modulos.sql ──
-- Gating por módulo: o app pergunta "este plano inclui o módulo X?".
CREATE TABLE public.planos (
  codigo text    PRIMARY KEY,
  nome   text    NOT NULL,
  ordem  integer NOT NULL UNIQUE,
  ativo  boolean NOT NULL DEFAULT true,
  jarvas_perguntas_dia integer NOT NULL DEFAULT 30 CHECK (jarvas_perguntas_dia >= 0), -- 20261230
  -- 20270222: de 0 a 200 contra erro de digitação; Avançado com 50 e Completo com 10 (decisão do dono de 2026-12-22), os dois com o módulo jarvas, os outros com 0
  CONSTRAINT planos_jarvas_perguntas_dia_faixa CHECK (jarvas_perguntas_dia BETWEEN 0 AND 200)
);

CREATE TABLE public.planos_modulos (
  plano_codigo  text NOT NULL REFERENCES public.planos(codigo),
  modulo_codigo text NOT NULL,
  PRIMARY KEY (plano_codigo, modulo_codigo)
);

-- ── addons / tenant_addons (decisão 019) — 20260718_addons.sql ──
-- Add-on é módulo vendido fora do plano (ex.: fiscal). tenant_addons
-- não tem policy de escrita: só a RPC alternar_addon_tenant (20260915).
CREATE TABLE public.addons (
  codigo    text PRIMARY KEY,
  nome      text NOT NULL,
  descricao text
);

CREATE TABLE public.tenant_addons (
  tenant_id    uuid        NOT NULL REFERENCES public.tenants(id),
  addon_codigo text        NOT NULL REFERENCES public.addons(codigo),
  ativo        boolean     NOT NULL DEFAULT true,
  ativado_em   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, addon_codigo)
);

-- ── assinaturas (billing manual) — 20260719_assinaturas.sql ────
-- Cobrança é manual (Pix/dinheiro): o Console confirma o pagamento e
-- empurra data_vencimento. status bloqueia o tenant no RLS (20260720).
CREATE TABLE public.assinaturas (
  tenant_id       uuid        PRIMARY KEY REFERENCES public.tenants(id),
  valor_mensal    numeric(12,2)     NOT NULL DEFAULT 0,
  ciclo_dias      integer     NOT NULL DEFAULT 30,
  data_inicio     date        NOT NULL DEFAULT current_date,
  data_vencimento date        NOT NULL,
  status          text        NOT NULL DEFAULT 'ativo'
                    CHECK (status IN ('ativo', 'carencia', 'bloqueado', 'cancelado')),
  carencia_dias   integer     NOT NULL DEFAULT 3,
  ultima_renovacao date,
  criado_em       timestamptz NOT NULL DEFAULT now()
);

-- Histórico de pagamentos da assinatura. As colunas estornado_* vêm da
-- 20260913 (estorno de pagamento) — pendente de aplicação em produção.
CREATE TABLE public.assinaturas_pagamentos (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid        NOT NULL REFERENCES public.tenants(id),
  competencia    date        NOT NULL,
  valor          numeric(12,2)     NOT NULL,
  metodo         text,
  confirmado_por text,
  confirmado_em  timestamptz NOT NULL DEFAULT now(),
  estornado_em   timestamptz,  -- 20260913
  estornado_por  text,         -- 20260913
  estorno_motivo text,         -- 20260913
  pagamento_gateway text       -- 20270103: pagamento do gateway que gerou a linha
);

-- ── tenant_fiscal_config — 20260731_tenant_fiscal_config.sql ───
-- Configuração fiscal POR ESTABELECIMENTO, preenchida pelo próprio
-- tenant no PainelFiscal (src/components/fiscal/PainelFiscal.jsx), não
-- pelo Console. O certificado A1 e o VALOR do CSC não moram aqui: são
-- secret de servidor (S1-4/F019). csc_id é só o identificador.
CREATE TABLE public.tenant_fiscal_config (
  tenant_id        uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  -- Identidade do emitente
  cnpj             text,
  ie               text,          -- inscrição estadual
  im               text,          -- inscrição municipal (ISS, opcional)
  razao_social     text,
  nome_fantasia    text,
  -- CRT — 1=Simples Nacional, 2=Simples (excesso de sublimite), 3=Normal.
  crt              smallint,
  -- Endereço fiscal do emitente (obrigatório no XML)
  uf               text NOT NULL DEFAULT 'RS',
  codigo_municipio text,          -- IBGE, 7 dígitos
  municipio        text,
  logradouro       text,
  numero_end       text,
  complemento      text,
  bairro           text,
  cep              text,
  fone             text,
  -- Parâmetros de emissão
  ambiente         smallint NOT NULL DEFAULT 2,  -- tpAmb: 1=produção, 2=homologação
  serie            integer  NOT NULL DEFAULT 1,
  proximo_numero   integer  NOT NULL DEFAULT 1,  -- próximo nNF a emitir
  csc_id           text,                         -- idToken do CSC (NÃO o segredo)
  -- 20270305: por onde a nota sai. 'sefaz' (direto, padrão) ou 'brasilnfe'.
  -- Só a plataforma troca (fiscal_definir_provedor); o gatilho
  -- tenant_fiscal_provedor_protegido recusa a troca pelo app, inclusive por DELETE.
  provedor         text NOT NULL DEFAULT 'sefaz',
  -- Endpoints da SEFAZ (públicos, por UF e ambiente — não são segredo).
  url_qrcode           text,
  url_autorizacao      text,
  url_recepcao_evento  text,  -- 20260734
  url_inutilizacao     text,  -- 20260736
  -- Contingência offline (20260737)
  contingencia_ativa   boolean NOT NULL DEFAULT false,
  contingencia_desde   timestamptz,
  -- Só emite de verdade quando configurado e ligado de propósito.
  ativo            boolean  NOT NULL DEFAULT false,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tenant_fiscal_crt_valido      CHECK (crt IS NULL OR crt IN (1, 2, 3)),
  CONSTRAINT tenant_fiscal_ambiente_valido CHECK (ambiente IN (1, 2)),
  CONSTRAINT tenant_fiscal_serie_positiva  CHECK (serie >= 1),
  CONSTRAINT tenant_fiscal_numero_positivo CHECK (proximo_numero >= 1)
);

-- ── tenant_certificado_fiscal — 20261222_certificado_fiscal_por_estabelecimento.sql ───
-- Certificado digital A1, senha e CSC POR ESTABELECIMENTO. O arquivo, a senha
-- e o CSC ficam no Vault (só os ids aqui, que nenhum usuário lê); a tabela
-- guarda a ficha pública. Um CNPJ só em um estabelecimento. Gravação e leitura
-- dos segredos só pelas funções fiscal_* (service_role, Edge Functions).
CREATE TABLE public.tenant_certificado_fiscal (
  tenant_id        uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  titular          text        NOT NULL,
  cnpj             text        NOT NULL CHECK (cnpj ~ '^[0-9]{14}$'),
  valido_de        timestamptz NOT NULL,
  valido_ate       timestamptz NOT NULL,
  cert_secret_id   uuid        NOT NULL,
  senha_secret_id  uuid        NOT NULL,
  csc_secret_id    uuid,
  tem_csc          boolean     GENERATED ALWAYS AS (csc_secret_id IS NOT NULL) STORED,
  atualizado_em    timestamptz NOT NULL DEFAULT now(),
  atualizado_por   uuid
);
CREATE UNIQUE INDEX tenant_certificado_fiscal_cnpj_unico ON public.tenant_certificado_fiscal (cnpj);

-- ── ia_uso (rate limit do Jarvas) — 20260817_ia_uso_rate_limit.sql ──
-- Uma linha por tenant/dia. Existe porque chamada de IA custa dinheiro.
CREATE TABLE public.ia_uso (
  tenant_id  uuid        NOT NULL DEFAULT public.tenant_atual_id(),
  dia        date        NOT NULL DEFAULT current_date,
  chamadas   integer     NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, dia)
);

-- ── leads (site institucional) — 20260925_leads_apex.sql ──────
-- Quem preencheu "Agendar demonstração" no apex. SEM tenant_id de
-- propósito: é alguém que ainda NÃO é estabelecimento, a plataforma
-- vendendo (decisão 017). Fechada para anon; a única escrita é a RPC
-- public.registrar_lead_apex (SECURITY DEFINER, valida e limita), e a
-- leitura é do super-admin da plataforma.
CREATE TABLE public.leads (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  nome        text        NOT NULL,
  whatsapp    text        NOT NULL,
  email       text        NOT NULL,
  plano_total numeric(10,2),
  plano_itens text[],
  origem      text        NOT NULL DEFAULT 'apex',
  criado_em   timestamptz NOT NULL DEFAULT now()
);

-- ── solicitacoes_conta (site institucional) — 20260926_solicitacoes_conta.sql
-- Quem preencheu "Criar minha conta" no apex: pede um estabelecimento e um
-- plano. NÃO é isolada por tenant — quem pede ainda não é estabelecimento
-- (decisão 017), e `tenant_id` aqui é o vínculo com o tenant que NASCE na
-- aprovação, não uma chave de isolamento (por isso nullable e sem policy
-- RESTRICTIVE). Fechada para anon; a única escrita pública é a RPC
-- public.registrar_solicitacao_conta (SECURITY DEFINER, valida, recusa
-- endereço em uso e limita); a decisão passa por
-- public.decidir_solicitacao_conta, guardada por is_super_admin().
CREATE TABLE public.solicitacoes_conta (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  nome            text        NOT NULL,
  whatsapp        text        NOT NULL,
  email           text        NOT NULL,
  estabelecimento text        NOT NULL,
  slug_desejado   text        NOT NULL,
  plano_codigo    text,
  plano_nome      text,
  plano_itens     text[],
  plano_total     numeric(10,2),
  status          text        NOT NULL DEFAULT 'pendente'
                              CHECK (status IN ('pendente', 'aprovada', 'recusada')),
  tenant_id       uuid        REFERENCES public.tenants(id),
  observacao      text,
  criado_em       timestamptz NOT NULL DEFAULT now(),
  decidido_em     timestamptz,
  decidido_por    uuid
);

-- ── cadastros_self_service (cadastro sozinho, /comecar) — 20261224_cadastro_self_service.sql
-- Andamento do cadastro de quem cria a conta, paga o pacote e ganha o
-- estabelecimento sem passar pelo Console. Uma linha por conta do Auth.
-- Como em solicitacoes_conta, `tenant_id` é o vínculo com o tenant que NASCE
-- do cadastro, não chave de isolamento (nullable, sem policy RESTRICTIVE).
-- RLS: a conta só lê a própria linha (a plataforma lê todas); quem escreve é
-- a Edge Function cadastro-self-service, com o service role, e o
-- estabelecimento nasce pelas RPCs criar_estabelecimento_do_cadastro e
-- concluir_cadastro_self_service, executáveis só pelo service role.
-- Situação: aguardando_pagamento → pago → pronto.
CREATE TABLE public.cadastros_self_service (
  id                   uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_id              uuid          NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  email                text          NOT NULL,
  responsavel_nome     text          NOT NULL,
  estabelecimento_nome text          NOT NULL,
  slug_desejado        text          NOT NULL,
  documento            text,
  plano_codigo         text          NOT NULL REFERENCES public.planos(codigo),
  valor_mensal         numeric(10,2) NOT NULL,
  provedor             text,
  cobranca_id          text,
  situacao             text          NOT NULL DEFAULT 'aguardando_pagamento'
                                     CHECK (situacao IN ('aguardando_pagamento', 'pago', 'pronto')),
  tenant_id            uuid          UNIQUE REFERENCES public.tenants(id),
  endereco_final       text,
  admin_username       text,
  created_at           timestamptz   NOT NULL DEFAULT now(),
  updated_at           timestamptz   NOT NULL DEFAULT now(),
  concluido_em         timestamptz,
  -- 20270102: período escolhido no cadastro (1, 3, 6 ou 12 meses) e o valor cobrado.
  meses                integer       NOT NULL DEFAULT 1 CHECK (meses IN (1, 3, 6, 12)),
  valor_cobrado        numeric(10,2) CHECK (valor_cobrado IS NULL OR valor_cobrado > 0),
  UNIQUE (provedor, cobranca_id)
);

-- ── Limite diário do Jarvas — 20261230_jarvas_limite_diario.sql
-- Tabela só do servidor: RLS ligada e nenhuma policy. Quem conta e confere é a
-- RPC jarvas_consumir_pergunta(), com o tenant de tenant_atual_id().
CREATE TABLE public.jarvas_uso_diario (
  tenant_id uuid    NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  dia       date    NOT NULL,
  perguntas integer NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, dia)
);

-- ── Contagem de uso do Jarvas, 20270221_jarvas_retrato_do_negocio.sql
-- Por estabelecimento e por dia (rodada 221, decisão 053): perguntas resolvidas
-- pelo menu, pela sugestão, recusadas e pela IA, o código das perguntas prontas
-- tocadas e os tokens de entrada, saída e cache. Nunca o texto da pergunta. RLS
-- ligada, leitura só de gerente e admin, RESTRICTIVE de isolamento; ninguém
-- logado escreve: só jarvas_contar_uso (servidor) grava e
-- limpar_jarvas_contagem_de_uso (pg_cron, 90 dias) apaga.
CREATE TABLE public.jarvas_contagem_de_uso (
  tenant_id             uuid        NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  dia                   date        NOT NULL,
  pelo_menu             integer     NOT NULL DEFAULT 0 CHECK (pelo_menu >= 0),
  pela_sugestao         integer     NOT NULL DEFAULT 0 CHECK (pela_sugestao >= 0),
  recusadas             integer     NOT NULL DEFAULT 0 CHECK (recusadas >= 0),
  pela_ia               integer     NOT NULL DEFAULT 0 CHECK (pela_ia >= 0),
  perguntas_prontas     jsonb       NOT NULL DEFAULT '{}'::jsonb,  -- { codigo_da_pergunta: vezes }, até 200 códigos e 16 KB
  tokens_entrada        bigint      NOT NULL DEFAULT 0 CHECK (tokens_entrada >= 0),
  tokens_saida          bigint      NOT NULL DEFAULT 0 CHECK (tokens_saida >= 0),
  tokens_cache_lidos    bigint      NOT NULL DEFAULT 0 CHECK (tokens_cache_lidos >= 0),
  tokens_cache_gravados bigint      NOT NULL DEFAULT 0 CHECK (tokens_cache_gravados >= 0),
  atualizado_em         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, dia)
);

-- ── Cadastro de cardápio pelo Jarvas — 20270218_jarvas_importacao_de_cardapio.sql
-- O jeito de cadastrar de cada estabelecimento (categorias pelas seções do PDF
-- ou pelas que já existem, o destino de cada seção, tamanhos como um produto
-- por tamanho ou com a escolha) e o registro de cada importação, para o
-- Desfazer (24 horas). RLS ligada, leitura só de gerente e admin, RESTRICTIVE
-- de isolamento; só jarvas_salvar_metodo_cardapio, jarvas_importar_cardapio e
-- jarvas_desfazer_importacao_cardapio escrevem, depois de
-- jarvas_quem_cadastra_cardapio (cargo, cadastro ativo, permissões Jarvas e
-- Cadastro de produtos, plano com o Jarvas e o cardápio, e mensalidade).
CREATE TABLE public.jarvas_metodo_cardapio (
  tenant_id      uuid        PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  metodo         jsonb       NOT NULL DEFAULT '{}'::jsonb,
  atualizado_por text        NOT NULL,
  atualizado_em  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT jarvas_metodo_cardapio_objeto CHECK (jsonb_typeof(metodo) = 'object' AND octet_length(metodo::text) <= 32768)
);

CREATE TABLE public.jarvas_importacoes_cardapio (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          uuid        NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  arquivo            text        NOT NULL DEFAULT '',
  feita_por          text        NOT NULL,
  feita_por_auth     uuid        NOT NULL,
  criados            bigint[]    NOT NULL DEFAULT '{}',   -- sem chave estrangeira: o registro fica quando o produto sai
  atualizados        jsonb       NOT NULL DEFAULT '[]'::jsonb, -- [{ id, antes: {price, category, active}, depois: {price, category, active} }]
  grupos             integer     NOT NULL DEFAULT 0,
  feita_em           timestamptz NOT NULL DEFAULT now(),
  desfazer_ate       timestamptz NOT NULL,
  desfeita_em        timestamptz,
  desfeita_por       text,
  resultado_desfazer jsonb,
  chave              uuid,       -- gerada no aparelho por importação: a mesma de novo devolve a importação que existe
  CONSTRAINT jarvas_importacoes_cardapio_atualizados_lista CHECK (jsonb_typeof(atualizados) = 'array')
);
CREATE INDEX jarvas_importacoes_cardapio_tenant_idx ON public.jarvas_importacoes_cardapio (tenant_id, feita_em DESC);
CREATE UNIQUE INDEX jarvas_importacoes_cardapio_chave_idx ON public.jarvas_importacoes_cardapio (tenant_id, chave) WHERE chave IS NOT NULL;

-- ── Recarga da assinatura (Minha assinatura) — 20261229_assinatura_recarga.sql
-- Tabelas só do servidor: RLS ligada e nenhuma policy. A tela lê e paga pela
-- Edge Function assinatura-recarga, que confere o papel; os dias entram pela
-- RPC creditar_assinatura, executável só pelo service role, quando o gateway
-- confirma o pagamento. `tenant_id` é de quem paga e vem do servidor, nunca
-- do navegador.
CREATE TABLE public.assinatura_clientes (
  tenant_id  uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  provedor   text NOT NULL,
  cliente_id text NOT NULL,
  criado_em  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.assinatura_cobrancas (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  provedor       text NOT NULL,
  cobranca_id    text,
  assinatura_id  text,
  meses          integer NOT NULL CHECK (meses IN (1, 3, 6, 12)),
  forma          text NOT NULL CHECK (forma IN ('pix', 'cartao', 'debito')),
  recorrente     boolean NOT NULL DEFAULT false,
  valor          numeric(10,2) NOT NULL CHECK (valor > 0),
  situacao       text NOT NULL DEFAULT 'pendente' CHECK (situacao IN ('pendente', 'paga', 'cancelada')),
  url_pagamento  text,
  criado_por     uuid,
  criado_em      timestamptz NOT NULL DEFAULT now(),
  atualizado_em  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.assinatura_creditos (
  provedor      text NOT NULL,
  pagamento_id  text NOT NULL,
  tenant_id     uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  meses         integer NOT NULL CHECK (meses > 0),
  valor         numeric(10,2) NOT NULL CHECK (valor > 0),
  creditado_em  timestamptz NOT NULL DEFAULT now(),
  -- 20270103: dias que o crédito deu e quando o gateway estornou.
  dias          integer CHECK (dias IS NULL OR dias > 0),
  estornado_em  timestamptz,
  PRIMARY KEY (provedor, pagamento_id)
);

-- =============================================================
-- NÚCLEO OPERACIONAL
-- Todas as tabelas desta seção são isoladas por tenant_id
-- (20260724_multitenant_fase2_isolamento.sql): coluna NOT NULL com
-- DEFAULT public.tenant_atual_id() e policy RESTRICTIVE de isolamento.
-- =============================================================

-- ── users (papéis e vínculo com Supabase Auth) ────────────────
-- Senhas vivem SOMENTE em auth.users (coluna password foi removida
-- na migração 20240107; credenciais legíveis removidas em 20260704).
-- tenant_id (20260723) é NULLABLE aqui de propósito: o super-admin da
-- plataforma não pertence a estabelecimento nenhum.
CREATE TABLE public.users (
  id        bigint  PRIMARY KEY GENERATED BY DEFAULT AS IDENTITY,
  name      text    NOT NULL,
  username  text    NOT NULL UNIQUE,
  role      text    NOT NULL,
  active    boolean NOT NULL DEFAULT true,
  auth_id   uuid    UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  tenant_id uuid    REFERENCES public.tenants(id)  -- 20260723; NULL = plataforma
);
-- 20270320 (TD054): o gatilho users_id_pelo_banco (BEFORE INSERT OR UPDATE OF id) tira o id da
-- sequência para quem grava pelo app e não deixa o app trocar o id de um cadastro.
-- 20270513 (rodada 335, TD092): o gatilho users_login_delivery_reservado (BEFORE INSERT OR UPDATE
-- OF username, função login_delivery_reservado(), sem SECURITY DEFINER) decide por current_user:
-- para authenticated e anon, recusa criar o cadastro com o login delivery e trocar o login de
-- alguém para ele, sem diferença de maiúscula e sem contar espaço nenhum, com check_violation
-- (23514) e a frase "O usuário delivery é reservado para os pedidos do delivery. Escolha outro
-- nome de usuário.". Quem já tinha o login continua como está. O servidor (service_role) e o dono
-- do banco gravam direto.

-- ── products ──────────────────────────────────────────────────
-- (SEM as colunas legadas unidade_compra/fator_compra_estoque/
--  detalhamento_compra que a versão antiga deste arquivo listava)
CREATE TABLE public.products (
  id                    bigint  PRIMARY KEY GENERATED BY DEFAULT AS IDENTITY,
  name                  text    NOT NULL,
  price                 numeric(12,2) NOT NULL,
  category              text    NOT NULL,
  emoji                 text,
  active                boolean NOT NULL DEFAULT true,
  unidades_compra       jsonb   NOT NULL DEFAULT '[]',
  unidade_estoque       text    NOT NULL DEFAULT 'un',
  unidade_consumo       text,
  fator_consumo_estoque numeric(10,4) DEFAULT 1, -- 4 casas: 20261203 em produção, 20270123 no repositório
  produzivel            boolean NOT NULL DEFAULT true, -- F015, 20260721_produtos_produzivel.sql
  validade_dias         integer,                       -- C1, 20260731_produtos_validade.sql
  proxima_validade      date,                          -- C1, 20260731_produtos_validade.sql
  codigo_barras         text,                          -- 20260745_produtos_codigo_barras.sql
  tenant_id             uuid    NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id), -- 20260724
  chave_do_cadastro     uuid                           -- 20270514: a chave da tentativa de cadastro (TD093)
);
-- 20270320 (TD054): o gatilho products_id_pelo_banco (BEFORE INSERT OR UPDATE OF id) tira o id da
-- sequência para quem grava pelo app e não deixa o app trocar o id de um produto.
-- 20270514 (rodada 336, TD093): o aparelho manda a chave da tentativa com o cadastro, e o produto gravado
-- sem resposta é achado por ela; a mesma tentativa repetida é recusada pelo índice único por loja
-- products_chave_do_cadastro_unica (tenant_id, chave_do_cadastro) WHERE chave_do_cadastro IS NOT NULL.

-- ── pending (pedidos em aberto — Realtime habilitado) ─────────
CREATE TABLE public.pending (
  id         text  PRIMARY KEY,
  comanda    text,
  items      jsonb NOT NULL DEFAULT '[]',
  status     text  NOT NULL DEFAULT 'open',
  note       text,
  total      numeric(12,2),
  garcom     text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  mesa       text,
  apelido    text,
  status_cozinha  text NOT NULL DEFAULT 'aguardando' CHECK (status_cozinha IN ('aguardando', 'em_preparo', 'pronto')), -- 20260711
  em_preparo_em   timestamptz, -- 20260711
  pronto_em       timestamptz, -- 20260711
  cozinha_rodadas jsonb,       -- 20270311
  itens_transferidos jsonb,    -- 20270521
  tenant_id  uuid NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) -- 20260724
);
-- 20270311 (rodada 251): cada lançamento é uma rodada na cozinha, em
-- cozinha_rodadas ([{n, situacao, chegou_em, em_preparo_em, em_preparo_por,
-- pronto_em, pronto_por, itens: {uid ou "#posição": quantidade}}]). O gatilho
-- pending_cozinha_2_rodadas confere as rodadas com os itens a cada gravação
-- (item novo vira rodada em Aguardando, com a hora em que chegou ao banco; o novo
-- que tem produzivel = false não entra; o transferido chega como estava na origem,
-- sem o nome de quem preparou) e a falha dele não impede a venda: a comanda é
-- gravada sem aceitar a situação que veio na gravação. O
-- pending_cozinha_1_so_pelo_banco joga fora o que o navegador mandar nela. Quem
-- avança ou volta é cozinha_mover_rodada.
-- status_cozinha, em_preparo_em e pronto_em são o resumo: a rodada menos adiantada.
-- 20270513 (rodada 335, TD092): o gatilho pending_delivery_so_pelo_servidor (BEFORE INSERT OR
-- UPDATE, função comanda_do_delivery_so_pelo_servidor(), sem SECURITY DEFINER) decide por
-- current_user. Para authenticated e anon: a comanda com id dlv_ (o espelho do pedido do cardápio
-- online) só nasce pelo servidor (delivery_lancar_comanda, que roda como dono, chamada pela
-- criar_pedido_delivery e pela comecar_pedido_agendado); o id dlv_ não é dado a comanda do salão;
-- e numa comanda dlv_ não muda o id, o garçom, o autor (created_by) nem a lista de itens
-- (comparada em jsonb: regravar a lista igual passa). Recusa com insufficient_privilege (42501).
-- As outras colunas do espelho continuam mudando pelo app (a situação, a observação, o preparo da
-- cozinha), e as funções do banco que rodam como dono (cancelar_itens_comanda) mudam a lista. O
-- servidor (service_role) e o dono do banco gravam direto.
-- 20270521 (rodada 342, TD116 e a parte do garçom na TD040): o gatilho pending_garcom_nao_tira_item (BEFORE
-- INSERT OR DELETE OR UPDATE OF items, status, itens_transferidos, função comanda_garcom_nao_tira_item(), sem
-- SECURITY DEFINER) decide por so_lanca_na_comanda(): quem grava pelo app e não tem no token caixa, gerente
-- nem admin. Recusa (GMC09): baixar a quantidade ou o preço de item ativo, tirar linha ativa, pôr linha de
-- valor negativo, pôr linha que a tela de receber não soma como o banco (price ou qty que não é número ou passa de
-- 999.999.999, elemento que não é objeto; a que já estava assim continua; a sem price entra com zero, e o número em
-- texto, como número), mudar a situação da comanda com item ativo e apagá-la. Caixa, gerente e admin gravam como
-- antes. itens_transferidos guarda o que cada transferência mudou em cada linha, [{uid, chave, qtd, pedaco}], qtd
-- negativa no que saiu e positiva no que chegou (pedaco: a unidade cancelada que saiu com a conta paga, pelo uid do
-- pedaço): gravar_itens_comanda soma o que o aparelho não viu à
-- quantidade que ele mandou. O que o app mandar nela é jogado fora. A linha leva em `transferencias` as chaves
-- por que passou (o gatilho repõe a que faltar), e a que chegou nova por uma transferência, a hora do lançamento
-- em `lancado_em`, com `launched_at` vazio. A cozinha compara as linhas sem essa marca (cozinha_itens_da_comanda).

-- ── pedidos_de_conta — 20270312_pedir_a_conta.sql ─────────────
-- A mesa pediu a conta, avisado pelo celular do garçom (rodada 252). Vale
-- enquanto encerrado_em está vazio E a comanda ainda está em pending: fechar a
-- comanda encerra o pedido pela leitura, sem gatilho em pending nem chave
-- estrangeira, para nada daqui segurar o pagamento. A linha que sobrou aberta é
-- fechada como 'comanda_fechada' pelo próximo pedir_conta do estabelecimento. Só
-- as funções pedir_conta, mesa_chamar (o cliente, desde a 20270421) e
-- encerrar_pedido_de_conta escrevem; todos os cargos leem no próprio estabelecimento. Está no tempo real (gatilho gm_transmitir e
-- publicação supabase_realtime).
CREATE TABLE public.pedidos_de_conta (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid        NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) ON DELETE CASCADE,
  comanda_id        text        NOT NULL,   -- pending.id, sem chave estrangeira de propósito
  origem            text        NOT NULL DEFAULT 'equipe' CHECK (origem IN ('equipe', 'cliente')), -- 'cliente': o QR Code na mesa (20270421), com pedido_por 'O cliente'
  pedido_em         timestamptz NOT NULL DEFAULT now(),
  pedido_por        text        NOT NULL,   -- o nome de quem pediu, como a tela mostra
  pedido_por_id     bigint,                 -- users.id, sem chave estrangeira: o histórico fica
  itens_no_pedido   jsonb       NOT NULL DEFAULT '{}'::jsonb, -- {uid: quantidade} do que estava ativo na hora
  encerrado_em      timestamptz,
  desfecho          text        CHECK (desfecho IN ('entregue', 'cancelado', 'comanda_fechada')),
  encerrado_por     text,
  encerrado_por_id  bigint,
  CONSTRAINT pedidos_de_conta_encerrado_com_desfecho CHECK ((encerrado_em IS NULL) = (desfecho IS NULL))
);
CREATE UNIQUE INDEX pedidos_de_conta_um_aberto_idx ON public.pedidos_de_conta (tenant_id, comanda_id) WHERE encerrado_em IS NULL;
CREATE INDEX pedidos_de_conta_encerrados_idx ON public.pedidos_de_conta (tenant_id, comanda_id, encerrado_em DESC) WHERE encerrado_em IS NOT NULL;

-- ── feedbacks — 20261218_feedbacks.sql ────────────────────────
-- Dois canais, uma tabela: o relato da EQUIPE (origem='equipe': o que
-- quebrou e em que tela) e a avaliação do CLIENTE do delivery
-- (origem='cliente': nota de 1 a 5 e comentário). O ciclo de vida é o
-- mesmo — chega, é lido, é resolvido —, e o CHECK
-- feedbacks_campos_da_origem impede linha meio preenchida.
-- O cliente escreve ANÔNIMO, pela RPC registrar_feedback_cliente
-- (SECURITY DEFINER, tenant pelo slug): a vitrine não tem sessão, e dar
-- INSERT direto ao anon abriria a tabela.
CREATE TABLE public.feedbacks (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid        NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) ON DELETE CASCADE,
  origem     text        NOT NULL CHECK (origem IN ('equipe', 'cliente')),
  texto      text        NOT NULL CHECK (btrim(texto) <> ''),
  nota       integer     CHECK (nota IS NULL OR nota BETWEEN 1 AND 5),
  tela       text,
  autor      text,
  pedido_id  uuid        REFERENCES public.delivery_pedidos(id) ON DELETE SET NULL,
  resolvido  boolean     NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- 20261225: correção de bugs com plano e aprovação do dono no Console.
  triagem      text,
  triagem_nota text,
  triagem_em   timestamptz,
  plano        text,
  decisao_obs  text,
  decidido_em  timestamptz,
  decidido_por text,
  CONSTRAINT feedbacks_campos_da_origem CHECK (
    (origem = 'cliente' AND autor IS NULL AND tela IS NULL)
    OR (origem = 'equipe' AND nota IS NULL AND pedido_id IS NULL)
  ),
  CONSTRAINT feedbacks_triagem_valida CHECK (
    (triagem IS NULL OR (origem = 'equipe' AND triagem IN (
      'aguardando_aprovacao', 'aprovado', 'recusado', 'ajustar', 'corrigindo', 'corrigido', 'nao_e_bug', 'precisa_dono')))
    AND (triagem_nota IS NULL OR char_length(triagem_nota) <= 600)
    AND (plano IS NULL OR char_length(plano) <= 4000)
    AND (decisao_obs IS NULL OR char_length(decisao_obs) <= 600)
  )
);
CREATE INDEX feedbacks_tenant_idx  ON public.feedbacks (tenant_id);
CREATE INDEX feedbacks_data_idx    ON public.feedbacks (created_at DESC);
CREATE INDEX feedbacks_abertos_idx ON public.feedbacks (tenant_id) WHERE NOT resolvido;
CREATE INDEX feedbacks_bugs_idx ON public.feedbacks (created_at) WHERE origem = 'equipe' AND NOT resolvido;
-- RPCs do Console (20261225, 20261228): relatos_bug_plataforma(int), decidir_plano_relato(uuid, boolean, text), pedir_ajuste_plano_relato(uuid, text).

-- ── comandas_arquivadas — 20261217_integridade_do_historico.sql ──
-- O que o cliente pediu não se apaga. Toda comanda que sai de `pending`
-- (finalizada OU cancelada) é copiada para cá por um gatilho BEFORE
-- DELETE (public.arquivar_comanda), então o registro não depende de a
-- tela lembrar de arquivar — vale também para script e para bug.
-- `dados` é a linha INTEIRA em jsonb: coluna nova em `pending` entra
-- aqui sozinha, em vez de parar de ser guardada sem avisar.
-- DELETE bloqueado para o app por policy RESTRICTIVE.
CREATE TABLE public.comandas_arquivadas (
  id           text        PRIMARY KEY,
  comanda      text,
  mesa         text,
  total        numeric(12,2),
  garcom       text,
  criada_em    timestamptz,
  arquivada_em timestamptz NOT NULL DEFAULT now(),
  dados        jsonb       NOT NULL,
  tenant_id    uuid        NOT NULL REFERENCES public.tenants(id),
  -- 20270209 (TD036): a comanda cancelada pela função cancelar_comanda, com a
  -- senha do gerente conferida no banco. Só a função grava (sem regra de
  -- INSERT nem de UPDATE). O arquivo de comanda cancelada, ou com item
  -- cancelado (onde fica quem autorizou), não é reescrito; outra comanda que
  -- sai com o mesmo id (ou com o id do arquivo de outro estabelecimento) ganha
  -- cópia própria, com o id seguido de ':' e um uuid.
  motivo_cancelamento text,
  cancelada_por       text,
  autorizada_por      text,          -- o gerente ou admin dono da senha
  cancelada_em        timestamptz
);
-- 20270209 (TD036): cancelar_comanda e cancelar_itens_comanda conferem a senha
-- (autorizador_pela_senha, só para elas) e cancelam no mesmo passo; o gatilho
-- pending_cancelamento_so_pela_funcao recusa o cancelamento direto em pending
-- e a troca do id da comanda.
CREATE INDEX comandas_arquivadas_tenant_idx  ON public.comandas_arquivadas (tenant_id);
CREATE INDEX comandas_arquivadas_data_idx    ON public.comandas_arquivadas (arquivada_em DESC);
CREATE INDEX comandas_arquivadas_comanda_idx ON public.comandas_arquivadas (comanda);

-- ── sales (vendas finalizadas — payload JSONB; ver TD009) ─────
-- TD009 etapa 2: sales mantida como gravação de backup (dual-write).
-- O app já NÃO lê mais daqui — leituras vêm de vendas/venda_itens/venda_pagamentos.
CREATE TABLE public.sales (
  id        text  PRIMARY KEY,
  data      jsonb NOT NULL DEFAULT '{}',
  at        timestamptz NOT NULL DEFAULT now(),
  tenant_id uuid  NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) -- 20260724
);

-- ── vendas / venda_itens / venda_pagamentos ───────────────────
-- TD009 etapa 1 — gravação dupla (supabase/migrations/20260707_vendas_normalizadas.sql).
-- TD009 etapa 2 (supabase/migrations/20260708_backfill_vendas.sql) — backfill
-- do histórico e inversão da fonte de verdade: as LEITURAS (bootstrap do
-- AppContext, assistente do Jarvas) agora vêm destas tabelas; sales
-- segue recebendo a gravação dupla como backup até uma futura etapa 3.
CREATE TABLE public.vendas (
  id           text        PRIMARY KEY,  -- formato do id conferido no INSERT (venda_id_no_formato, 20270411)
  comanda      text,
  mesa         text,
  subtotal     numeric(12,2),
  taxa_servico boolean     NOT NULL DEFAULT false,
  valor_taxa   numeric(12,2)     NOT NULL DEFAULT 0,
  valor_ajuste numeric(12,2)     NOT NULL DEFAULT 0,
  total        numeric(12,2)     NOT NULL,
  cashier      text,
  cliente_id   uuid        REFERENCES public.clientes(id) ON DELETE SET NULL, -- F010, 20260713_clientes.sql
  at           timestamptz NOT NULL DEFAULT now(),
  tenant_id    uuid        NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id), -- 20260724
  origem       text        NOT NULL DEFAULT 'pdv',  -- 20261210 — 'pdv' | 'delivery' (CHECK na migração)
  delivery_pedido_id uuid  REFERENCES public.delivery_pedidos(id) ON DELETE SET NULL,  -- 20261210 — UNIQUE parcial
  -- 20261217 — cancelar é MARCAR, nunca apagar: a venda existiu e precisa
  -- continuar dizendo quanto foi, por quem foi desfeita e por quê.
  cancelada            boolean     NOT NULL DEFAULT false,
  motivo_cancelamento  text,
  cancelada_por        text,
  cancelada_em         timestamptz,
  -- 20270209 (TD035 completo): o gerente ou admin dono da senha que autorizou
  -- o cancelamento. Só cancelar_venda_fechada grava; as travas
  -- venda_so_cancelamento e venda_nasce_sem_cancelamento recusam ao usuário comum.
  cancelamento_autorizado_por text
);

CREATE TABLE public.venda_itens (
  id                  uuid    PRIMARY KEY DEFAULT gen_random_uuid(),
  venda_id            text    NOT NULL REFERENCES public.vendas(id) ON DELETE CASCADE,
  product_id          bigint  REFERENCES public.products(id) ON DELETE SET NULL,
  nome                text    NOT NULL,
  preco               numeric(12,2) NOT NULL,
  qtd                 numeric NOT NULL DEFAULT 1,
  cancelado           boolean NOT NULL DEFAULT false,
  motivo_cancelamento text,
  cancelado_por       text,
  tenant_id           uuid    NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id), -- 20260724
  -- 20270206 (TD038): o combo do item como a baixa de estoque o usou,
  -- {"produtos": [{"id", "quantidade", "nome"}], "escolhas": [{"produtoId", "qtd", "nome"}]}.
  -- Nula sem combo e nas vendas anteriores. Só objeto, até 16384 bytes.
  -- A venda do delivery grava a composição desde 20270212 (TD039).
  composicao          jsonb,
  -- 20270217 (TD041): o gerente ou admin dono da senha que autorizou o
  -- cancelamento do item, como a cancelar_itens_comanda gravou no item da
  -- comanda. registrar_venda_completa grava só no item cancelado (nulo no
  -- ativo); nula nas vendas anteriores. Fora da gravação, venda_itens_sem_update
  -- e filha_so_na_gravacao recusam ao usuário comum, como nas outras colunas.
  cancelamento_autorizado_por text,
  CONSTRAINT venda_itens_composicao_valida CHECK (
    composicao IS NULL OR (jsonb_typeof(composicao) = 'object' AND octet_length(composicao::text) <= 16384)
  ),
  -- 20270411: NaN passava por preco >= 0 e qtd > 0 (20270118). O teto da
  -- quantidade barra também infinito e o número enorme que derruba o relatório. As
  -- duas entraram NOT VALID, como a de venda_pagamentos.
  CONSTRAINT venda_itens_preco_e_numero CHECK (preco <> 'NaN'::numeric),
  CONSTRAINT venda_itens_qtd_e_numero CHECK (qtd < 1e309)
);
CREATE INDEX venda_itens_venda_id_idx   ON public.venda_itens (venda_id);
CREATE INDEX venda_itens_product_id_idx ON public.venda_itens (product_id);

CREATE TABLE public.venda_pagamentos (
  id        uuid    PRIMARY KEY DEFAULT gen_random_uuid(),
  venda_id  text    NOT NULL REFERENCES public.vendas(id) ON DELETE CASCADE,
  metodo    text    NOT NULL,
  valor     numeric(12,2) NOT NULL,
  tenant_id uuid    NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id), -- 20260724
  CONSTRAINT venda_pagamentos_valor_e_numero CHECK (valor <> 'NaN'::numeric) -- 20270411, NOT VALID
);
CREATE INDEX venda_pagamentos_venda_id_idx ON public.venda_pagamentos (venda_id);
CREATE INDEX venda_pagamentos_metodo_idx   ON public.venda_pagamentos (metodo);
CREATE INDEX vendas_at_idx ON public.vendas (at DESC);

-- 20270213 (TD036, quarta parte): o gatilho venda_desconto_com_autorizacao
-- (BEFORE INSERT) recusa ao usuário comum a taxa de serviço negativa e a
-- venda cujo total não fecha com greatest(0, round(subtotal + valor_taxa +
-- valor_ajuste, 2)), com 1 centavo de folga (GMD02), e a venda com desconto
-- (valor_ajuste negativo) sem a autorização registrada para ela em
-- autorizacoes_desconto (GMD01). O acréscimo passa livre. A venda já gravada
-- segue para a chave única ('ja_existia'). A venda do delivery
-- (registrar_venda_delivery, que roda como dono), o servidor e o dono do
-- banco passam.

-- 20270411: o gatilho venda_id_no_formato (BEFORE INSERT) só aceita venda nova com
-- id de 1 a 64 letras, algarismos, hífen ou sublinhado, de quem quer que grave. O id
-- vai no endereço da leitura das vendas, e um id fora disso atrapalhava o caixa de
-- todos. A venda já gravada segue para a chave única. Gatilho, e não CHECK, para a
-- venda antiga continuar podendo ser cancelada.

-- ── autorizacoes_desconto — 20270213_desconto_com_autorizacao.sql ──
-- A autorização do desconto de cada venda, gravada pela autorizar_desconto
-- com a senha de um gerente ou admin conferida no banco, antes de a venda
-- existir (ela pode subir horas depois pela fila sem internet). Uma por venda:
-- a última vale. RLS ligada, com a RESTRICTIVE de isolamento; gerente e admin
-- leem; ninguém escreve direto. venda_id sem chave estrangeira de propósito.
CREATE TABLE public.autorizacoes_desconto (
  id             bigserial   PRIMARY KEY,
  tenant_id      uuid        NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  venda_id       text        NOT NULL,
  modo           text        NOT NULL CHECK (modo IN ('percentual', 'fixo')),
  valor          numeric(14,4) NOT NULL CHECK (valor > 0 AND valor NOT IN ('NaN'::numeric, 'Infinity'::numeric)),
  base           numeric(12,2),
  solicitado_por text        NOT NULL,
  autorizado_por text        NOT NULL,
  autorizado_em  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT autorizacoes_desconto_uma_por_venda UNIQUE (tenant_id, venda_id)
);

-- ── lancamentos (Financeiro fase 1 — docs/03_REGRAS_DE_NEGOCIO/FINANCEIRO.md) ──
-- Receita automática nasce de venda.finalizada (por pagamento); fiado
-- vira conta a receber (status 'previsto'). NÃO inclui nesta fase:
-- estorno/reversão, margem por custo de estoque, DRE, centros de custo.
CREATE TABLE public.lancamentos (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo        text        NOT NULL CHECK (tipo IN ('receita', 'despesa')),
  categoria   text        NOT NULL,
  descricao   text,
  valor       numeric(12,2)     NOT NULL CHECK (valor > 0),
  competencia date        NOT NULL,
  vencimento  date,
  -- 'cancelado' entrou em 20261217: conta desfeita fica como desfeita, em
  -- vez de sumir do Financeiro.
  status      text        NOT NULL DEFAULT 'previsto' CHECK (status IN ('previsto', 'pago', 'recebido', 'vencido', 'cancelado')),
  origem      text        NOT NULL DEFAULT 'manual' CHECK (origem IN ('venda', 'manual', 'estoque')),
  venda_id    text        REFERENCES public.vendas(id) ON DELETE SET NULL,
  cliente_id  uuid        REFERENCES public.clientes(id) ON DELETE SET NULL, -- F010, 20260713_clientes.sql
  retroativo  boolean     NOT NULL DEFAULT false,
  criado_por  text,
  baixado_por text,
  baixado_em  timestamptz,
  cancelado_por       text,        -- 20261217
  cancelado_em        timestamptz, -- 20261217
  motivo_cancelamento text,        -- 20261217
  created_at  timestamptz NOT NULL DEFAULT now(),
  tenant_id   uuid        NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) -- 20260724
);
CREATE INDEX lancamentos_competencia_idx ON public.lancamentos (competencia);
CREATE INDEX lancamentos_status_idx      ON public.lancamentos (status);
CREATE INDEX lancamentos_tipo_idx         ON public.lancamentos (tipo);
CREATE INDEX lancamentos_venda_id_idx     ON public.lancamentos (venda_id);
CREATE INDEX lancamentos_cliente_id_idx   ON public.lancamentos (cliente_id);

-- ── clientes (F010 — docs/03_REGRAS_DE_NEGOCIO/CLIENTES.md) ───
-- Cadastro, histórico de compras (via vendas.cliente_id) e fiado
-- (via lancamentos.cliente_id — o fiado em si já existe como conta a
-- receber no Financeiro; esta tabela só acrescenta o vínculo).
-- documento/documento_tipo: CPF ou CNPJ opcional (só dígitos, sem máscara;
-- o tipo é escolhido no toggle do cadastro). Ver migration 20260825.
CREATE TABLE public.clientes (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  nome           text        NOT NULL,
  telefone       text,
  documento      text,
  documento_tipo text        CHECK (documento_tipo IS NULL OR documento_tipo IN ('cpf','cnpj')),
  -- Preenchida no primeiro pedido do delivery (opcional) ou pelo PDV.
  -- Uso previsto: aniversário do cliente. 20261214
  data_nascimento date,
  endereco       text,
  observacoes    text,
  anonimizado    boolean     NOT NULL DEFAULT false,
  criado_por     text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  tenant_id      uuid        NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) -- 20260724
);
CREATE INDEX clientes_nome_idx      ON public.clientes (nome);
CREATE INDEX clientes_telefone_idx  ON public.clientes (telefone);
CREATE INDEX clientes_documento_idx ON public.clientes (documento);
-- 20270330 (rodada 280): o gatilho clientes_exclusao_protegida (BEFORE UPDATE) apaga os dados pessoais
-- de quem é marcado como excluído (anonimizado), por qualquer caminho; para quem grava pelo app, só a
-- gerência ativa muda anonimizado, com o fiado conferido, e o excluído não muda mais. Excluir é
-- excluir_cliente(uuid); ninguém apaga a linha (RESTRICTIVE clientes_sem_delete).
-- 20270426 (rodada 313): o gatilho clientes_contato_so_gerencia_apaga (AFTER UPDATE OF nome, telefone)
-- recusa (GMK02), para quem grava pelo app e não é gerência ativa no cadastro, deixar qualquer cliente
-- com o nome sem nenhuma letra nem algarismo ou com o telefone fora da regra de telefoneValido, com a
-- mesma resposta para todos (não lê o fiado). AFTER para a recusa só aparecer depois da regra de acesso
-- e das regras da tabela. Trocar por outro nome ou telefone continua; só conta o valor que muda.
-- E os gatilhos vendas_so_de_cliente_ativo (BEFORE INSERT OR UPDATE OF cliente_id, tenant_id) e
-- lancamentos_so_de_cliente_ativo (o mesmo, mais status, valor e tipo) recusam venda e fiado novos para
-- cliente excluído (GMK03), por qualquer caminho, e para cliente de outro estabelecimento (P0002); a linha
-- que já existe segue para a chave única, e o lançamento do excluído não é reaberto nem aumentado.

-- ── fechamentos ───────────────────────────────────────────────
-- `data` é o registro do fechamento, gravado pelo app. As colunas abaixo
-- são projeção dele, calculadas pelo próprio banco (20261204): existem para
-- o fechamento ser consultável — "quais caixas fecharam com falta este mês",
-- "diferença por operador" — sem que ninguém tenha de gravar o mesmo número
-- duas vezes. `total_esperado` e `diferenca` repetem a regra de
-- esperadoEmCaixa()/diferencaCaixa() em src/lib/caixa.js, fallback dos
-- fechamentos antigos incluído; mudou lá, muda aqui.
CREATE TABLE public.fechamentos (
  id         bigint PRIMARY KEY GENERATED BY DEFAULT AS IDENTITY,
  data       jsonb  NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  tenant_id  uuid   NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id), -- 20260724

  -- 20261204 — colunas geradas (GENERATED ALWAYS AS ... STORED)
  usuario_nome         text          GENERATED ALWAYS AS (data ->> 'user') STORED,
  usuario_papel        text          GENERATED ALWAYS AS (data ->> 'role') STORED,
  fundo                numeric(12,2) GENERATED ALWAYS AS (
    CASE WHEN jsonb_typeof(data -> 'fundo') = 'number'
         THEN (data ->> 'fundo')::numeric END
  ) STORED,
  total_vendas         numeric(12,2) GENERATED ALWAYS AS (
    CASE WHEN jsonb_typeof(data -> 'totalVendas') = 'number'
         THEN (data ->> 'totalVendas')::numeric END
  ) STORED,
  total_esperado       numeric(12,2) GENERATED ALWAYS AS (
    COALESCE(
      CASE WHEN jsonb_typeof(data -> 'totalEsperado') = 'number'
           THEN (data ->> 'totalEsperado')::numeric END,
      CASE WHEN jsonb_typeof(data -> 'totalVendas') = 'number'
           THEN (data ->> 'totalVendas')::numeric ELSE 0 END
      + CASE WHEN jsonb_typeof(data -> 'fundo') = 'number'
             THEN (data ->> 'fundo')::numeric ELSE 0 END
    )
  ) STORED,
  total_conferido      numeric(12,2) GENERATED ALWAYS AS (
    CASE WHEN jsonb_typeof(data -> 'totalConferido') = 'number'
         THEN (data ->> 'totalConferido')::numeric END
  ) STORED,
  -- positivo = sobra, negativo = falta
  diferenca            numeric(12,2) GENERATED ALWAYS AS (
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
  ) STORED,
  -- jsonb porque a lista de meios de pagamento é configurável por tenant
  conferido_por_metodo jsonb         GENERATED ALWAYS AS (
    CASE WHEN jsonb_typeof(data -> 'conferidoPorMetodo') = 'object'
         THEN data -> 'conferidoPorMetodo' END
  ) STORED,
  observacao           text          GENERATED ALWAYS AS (data ->> 'observacao') STORED
);
CREATE INDEX fechamentos_tenant_diferenca_idx  -- 20261204
  ON public.fechamentos (tenant_id, created_at DESC)
  WHERE diferenca <> 0;

-- ── config (chave/valor de configurações do caixa) ────────────
-- Keys atuais: fundo_atual, caixa_aberto, sessao_aberta_em,
-- meios_pagamento, taxa_servico, metodos_custom, limite_sangria (20260916).
-- (keys 'credentials' e 'estoque' foram removidas — 20260704/20260705)
-- PK composta desde 20260738: a chave natural `key` era global e o 2º
-- tenant colidiria em 'caixa_aberto' sem sequer enxergar a linha do 1º.
CREATE TABLE public.config (
  key       text  NOT NULL,
  value     jsonb NOT NULL,
  tenant_id uuid  NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id), -- 20260724
  PRIMARY KEY (tenant_id, key)  -- 20260738
);

-- ── Chave Pix do estabelecimento — 20270301_chave_pix_do_estabelecimento.sql
-- A chave que vira o QR Code com o valor certo no caixa e no celular (rodada
-- 230). Fora da `config` de propósito: lá o gerente grava qualquer chave, e
-- quem troca a chave Pix desvia o dinheiro. Só salvar_chave_pix(tipo, chave,
-- nome, cidade) e remover_chave_pix() gravam, com chave_pix_quem_troca()
-- (administrador pelo token e pelo cadastro ativo, mensalidade em dia) e a
-- chave conferida por chave_pix_normalizada(tipo, chave). RLS ligada, leitura
-- de caixa, gerente e administrador, RESTRICTIVE de isolamento, e nenhuma
-- permissão de escrita, nem para o servidor.
CREATE TABLE public.chave_pix (
  tenant_id     uuid        PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  tipo          text        NOT NULL,   -- 'cpf' | 'cnpj' | 'telefone' | 'email' | 'aleatoria' (CHECK chave_pix_formato, com a chave)
  chave         text        NOT NULL,   -- como vai no QR Code: só números, +55 com DDD, ou minúsculas
  nome          text        NOT NULL,   -- até 25, sem acento (CHECK)
  cidade        text        NOT NULL,   -- até 15, sem acento (CHECK)
  atualizada_em timestamptz NOT NULL DEFAULT now()
);

-- O registro das mudanças da chave, uma linha por mudança, só leitura do
-- administrador. Ninguém muda nem apaga.
CREATE TABLE public.chave_pix_trocas (
  id           bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id    uuid        NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  acao         text        NOT NULL,   -- CHECK: 'cadastrou' | 'trocou' | 'removeu'
  tipo         text,                   -- os quatro de depois ficam nulos ao remover
  chave        text,
  nome         text,
  cidade       text,
  tipo_antes   text,                   -- os quatro de antes ficam nulos ao cadastrar
  chave_antes  text,
  nome_antes   text,
  cidade_antes text,
  quem         text        NOT NULL,   -- username do login
  quem_nome    text        NOT NULL,
  quem_auth    uuid,
  quando       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chave_pix_trocas_tenant_idx ON public.chave_pix_trocas (tenant_id, id DESC);

-- ── Taxas das maquininhas — 20270310_taxas_dos_meios_de_pagamento.sql
-- A taxa e o prazo para o dinheiro cair, por forma de pagamento (rodada 250),
-- que o Financeiro usa para estimar o lucro. Uma linha por mudança, nunca
-- reescrita: vale a de maior id, do vale_desde dela em diante. Fora da `config`,
-- que todo cargo lê e que não guarda histórico. Só salvar_taxa_pagamento grava.
-- RLS ligada, leitura de gerente e administrador (sem as colunas quem e
-- quem_auth), RESTRICTIVE de isolamento e as quatro da mensalidade, e nenhuma
-- permissão de escrita, nem para o servidor.
CREATE TABLE public.taxas_pagamento (
  id         bigint       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id  uuid         NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  metodo     text         NOT NULL,   -- id da forma; CHECK: nunca 'dinheiro' nem 'fiado'
  taxa       numeric(5,2) NOT NULL,   -- em %, CHECK de 0 a 100
  dias       integer      NOT NULL,   -- dias corridos até cair, CHECK de 0 a 60
  vale_desde date,                    -- nulo: vale também para as vendas de antes
  quem       text         NOT NULL,   -- username do login
  quem_nome  text         NOT NULL,
  quem_auth  uuid,
  quando     timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX taxas_pagamento_tenant_idx ON public.taxas_pagamento (tenant_id, metodo, id DESC);

-- ── caixa_movimentos — 20260916_caixa_movimentos.sql (F005) ───
-- Sangria (dinheiro sai da gaveta) e suprimento (reforço de troco) da
-- sessão de caixa. Entram no valor esperado do fechamento:
--   esperado = fundo + entradas em dinheiro + suprimentos − sangrias.
-- Sem policy de UPDATE nem de DELETE, de propósito: é trilha de
-- auditoria. Errou o valor? Registra o movimento inverso.
CREATE TABLE public.caixa_movimentos (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid        NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id),
  tipo             text        NOT NULL,   -- CHECK: 'sangria' | 'suprimento'
  valor            numeric(12,2)     NOT NULL,   -- CHECK: > 0 (o sinal está no tipo)
  motivo           text        NOT NULL,
  autor            text        NOT NULL,   -- username, mesma chave do activity_log
  autorizado_por   text,                   -- só quando passou do limite_sangria
  sessao_aberta_em timestamptz,            -- recorte da sessão para o fechamento
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX caixa_movimentos_sessao_idx ON public.caixa_movimentos (tenant_id, created_at DESC);
-- 20270210 (TD036, segunda parte): só a função registrar_movimento_caixa grava.
-- Ela confere cargo, mensalidade, tipo, valor, motivo (até 60 letras), caixa
-- aberto e limite_sangria lidos de `config`, e acima do limite a senha do
-- gerente ou admin (autorizador_pela_senha); grava o autor pelo login, quem
-- autorizou pelo dono da senha (gerência sem senha: o próprio nome) e a sessão
-- que o banco tem. O gatilho caixa_movimento_so_pela_funcao recusa o INSERT
-- direto ao usuário comum.
-- 20270214 (TD047): o limite_sangria vale para a soma das retiradas sem quem
-- autorizou da sessão do caixa aberto (sessao_aberta_em igual à da config; sem
-- sessão válida, as das últimas 24 horas; a sessão só vale como data com
-- fuso), e não para cada retirada. As retiradas do estabelecimento passam uma
-- de cada vez (pg_advisory_xact_lock pelo estabelecimento). A recusa
-- senha_necessaria diz em limite o que ainda cabe sem senha, em limite_total o
-- limite inteiro e em ja_retirado o que já saiu. A gerência ativa sem senha
-- grava sempre o próprio nome em autorizado_por, e por isso não entra na soma.
-- 20270215 (TD044 e TD046): a trava do estabelecimento vale para a retirada e
-- o reforço, antes de ler o caixa aberto, e é a mesma da abrir_caixa e da
-- fechar_caixa. A retirada maior que o dinheiro na gaveta da sessão é recusada
-- (GMC06), com a conta da janela: fundo_atual + pagamentos em dinheiro das
-- vendas não canceladas da sessão (por vendas.at) + reforços − retiradas (por
-- created_at), desde a abertura (sem sessão válida, desde o começo do dia no
-- fuso do estabelecimento). Das vendas, entra só a de vendas.at até agora mais
-- 10 minutos (relógio de aparelho adiantado) e, de cada venda, no máximo o
-- total dela: least(soma do dinheiro da venda, vendas.total). abrir_caixa(fundo) grava fundo, sessão (hora do
-- servidor) e caixa aberto juntos e recusa o caixa já aberto (GMC05);
-- fechar_caixa(fechamento) grava o fechamento (quem fechou pelo login, hora do
-- servidor) e o caixa fechado juntos e recusa o caixa já fechado (GMC04).

-- ── operator_logs (auditoria fire-and-forget) ─────────────────
CREATE TABLE public.operator_logs (
  id          bigint PRIMARY KEY GENERATED BY DEFAULT AS IDENTITY,
  operator_id text   NOT NULL,
  action_type text   NOT NULL,
  payload     jsonb,
  created_at  timestamptz NOT NULL DEFAULT now(),
  tenant_id   uuid   NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) -- 20260724
);
CREATE INDEX operator_logs_operator_id_idx ON public.operator_logs (operator_id);
CREATE INDEX operator_logs_action_type_idx ON public.operator_logs (action_type);
CREATE INDEX operator_logs_created_at_idx  ON public.operator_logs (created_at DESC);
CREATE INDEX operator_logs_tenant_created_idx ON public.operator_logs (tenant_id, created_at DESC); -- 20270101
-- 20270320 (TD054): o gatilho operator_logs_id_pelo_banco (BEFORE INSERT OR UPDATE OF id) tira o id
-- da sequência para quem grava pelo app.
-- 20270511 (TD095): o gatilho operator_logs_autor_do_login (20270113) escreve também payload.name e
-- payload.role pelo cadastro do login no estabelecimento da linha, ignorando os do aparelho, e marca
-- payload.autor_conferido (true com o cadastro, false sem ele). Nunca recusa; o servidor grava o que mandar.

-- ── operator_logs_arquivo — 20270101_operator_logs_arquivo.sql
-- Linhas com mais de 180 dias saem de operator_logs para cá, pela RPC
-- arquivar_operator_logs (só service role), agendada por pg_cron. Tabela só do
-- servidor: RLS ligada e nenhuma policy.
CREATE TABLE public.operator_logs_arquivo (
  id           bigint      PRIMARY KEY,
  operator_id  text        NOT NULL,
  action_type  text        NOT NULL,
  payload      jsonb,
  created_at   timestamptz NOT NULL,
  tenant_id    uuid        NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  arquivado_em timestamptz NOT NULL DEFAULT now()
);

-- ── unidades_medida ───────────────────────────────────────────
-- Isolada por tenant só em 20260813 (ficou de fora das 24 da 20260724).
CREATE TABLE public.unidades_medida (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome       text NOT NULL,
  abreviacao text NOT NULL,
  tipo       text NOT NULL,  -- estoque | compra | consumo
  ordem      integer DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  tenant_id  uuid NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) -- 20260813
);

-- ── notas_fiscais / itens / entradas de estoque ───────────────
-- (nota fiscal de ENTRADA — compra de fornecedor. Nota de saída/NFC-e
--  é outra história: ver nfce_emitidas.)
CREATE TABLE public.notas_fiscais (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chave_acesso    text UNIQUE,
  numero          text,
  serie           text,
  data_emissao    date,
  fornecedor_nome text,
  fornecedor_cnpj text,
  valor_total     numeric(12,2),
  origem          text DEFAULT 'xml',
  status          text DEFAULT 'importada',
  xml_raw         text,
  created_at      timestamptz DEFAULT now(),
  tenant_id       uuid NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) -- 20260724
);

CREATE TABLE public.notas_fiscais_itens (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nota_fiscal_id     uuid   REFERENCES public.notas_fiscais(id) ON DELETE CASCADE,
  product_id         bigint REFERENCES public.products(id) ON DELETE SET NULL,
  descricao_xml      text,
  codigo_xml         text,
  unidade_xml        text,
  quantidade         numeric,
  preco_unitario     numeric(18,10),
  preco_total        numeric(12,2),
  fator_conversao    numeric DEFAULT 1,
  quantidade_estoque numeric,
  tenant_id          uuid NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) -- 20260724
);

CREATE TABLE public.estoque_entradas (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id     bigint REFERENCES public.products(id) ON DELETE CASCADE,
  nota_fiscal_id uuid   REFERENCES public.notas_fiscais(id) ON DELETE SET NULL,
  quantidade     numeric,
  preco_unitario numeric(18,10),
  data_entrada   date DEFAULT CURRENT_DATE,
  observacao     text,
  created_at     timestamptz DEFAULT now(),
  tenant_id      uuid NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) -- 20260724
);

-- ── itens_fiscal (dados fiscais por produto) ──────────────────
CREATE TABLE public.itens_fiscal (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id            bigint NOT NULL UNIQUE REFERENCES public.products(id) ON DELETE CASCADE,
  ncm                text,
  cest               text,
  cfop               text,
  origem_mercadoria  text,
  csosn              text,
  cst_icms           text,
  aliquota_icms      numeric(7,4) DEFAULT 0,
  reducao_base_icms  numeric(7,4) DEFAULT 0,
  cst_ipi            text,
  aliquota_ipi       numeric(7,4) DEFAULT 0,
  cst_pis            text,
  aliquota_pis       numeric(7,4) DEFAULT 0,
  cst_cofins         text,
  aliquota_cofins    numeric(7,4) DEFAULT 0,
  aliquota_ibs       numeric(7,4) DEFAULT 0,
  aliquota_cbs       numeric(7,4) DEFAULT 0,
  aliquota_is        numeric(7,4) DEFAULT 0,
  regime_tributario  text DEFAULT 'simples',
  observacao_fiscal  text,
  updated_at         timestamptz DEFAULT now(),
  tenant_id          uuid NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) -- 20260724
);

-- ── subprodutos / combos ──────────────────────────────────────
CREATE TABLE public.subprodutos (
  id               uuid    PRIMARY KEY DEFAULT gen_random_uuid(),
  nome             text    NOT NULL,
  categoria        text,
  preco            numeric(12,2) NOT NULL DEFAULT 0,
  unidade_medida   text,
  controla_estoque boolean NOT NULL DEFAULT false,
  ativo            boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  tenant_id        uuid    NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) -- 20260724
);

CREATE TABLE public.combos (
  id                uuid    PRIMARY KEY DEFAULT gen_random_uuid(),
  nome              text    NOT NULL,
  item_principal_id bigint  REFERENCES public.products(id) ON DELETE CASCADE, -- nullable desde 20261128 (combo flexível não tem principal)
  modo              text    NOT NULL DEFAULT 'combo',
  preco_total       numeric(12,2),
  ativo             boolean NOT NULL DEFAULT true,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  tenant_id         uuid    NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) -- 20260724
);

CREATE TABLE public.combo_subprodutos (
  id                uuid    PRIMARY KEY DEFAULT gen_random_uuid(),
  combo_id          uuid    NOT NULL REFERENCES public.combos(id) ON DELETE CASCADE,
  subproduto_id     uuid    NOT NULL REFERENCES public.subprodutos(id),
  quantidade        integer NOT NULL DEFAULT 1,
  preco_customizado numeric(12,2),
  created_at        timestamptz NOT NULL DEFAULT now(),
  tenant_id         uuid    NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) -- 20260724
);

-- combo_produtos — 20260726_combo_produtos.sql. O combo passou a agregar
-- vários PRODUTOS do catálogo (cada um baixa o próprio estoque), não só
-- subprodutos. Nasceu depois da 20260724, então a própria migration
-- replicou o isolamento por tenant que a lista das 24 não cobria.
CREATE TABLE public.combo_produtos (
  id                uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  combo_id          uuid          NOT NULL REFERENCES public.combos(id) ON DELETE CASCADE,
  produto_id        bigint        NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  quantidade        integer       NOT NULL DEFAULT 1 CHECK (quantidade > 0),
  preco_customizado numeric(10,2) CHECK (preco_customizado IS NULL OR preco_customizado >= 0),
  created_at        timestamptz   NOT NULL DEFAULT now(),
  tenant_id         uuid          NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id),
  UNIQUE (combo_id, produto_id)
);
CREATE INDEX idx_combo_produtos_combo   ON public.combo_produtos (combo_id);
CREATE INDEX idx_combo_produtos_produto ON public.combo_produtos (produto_id);
-- 20270413: salvar_combo ganha p_grupos jsonb DEFAULT NULL (combo, composição e escolhas numa transação
-- só; recusa o combo sem nada fixo e sem escolha que garanta alguma coisa, com as frases da tela). O gatilho
-- de restrição adiado combo_nao_fica_vazio (SECURITY INVOKER, trava de transação por estabelecimento,
-- WHEN pg_trigger_depth() = 0) em combos, combo_produtos, combo_subprodutos, grupos_escolha e
-- grupo_escolha_itens recusa o mesmo combo vazio por gravação direta; excluir o combo e a cascata de
-- excluir um produto ficam livres.

-- ── grupos_escolha / grupo_escolha_itens — 20261128_grupos_escolha.sql ──
-- Abstração única para "produto com seleção" (produto_id) e "combo
-- flexível" (combo_id): um grupo com N opções, mínimo e máximo de
-- seleção. Dono exclusivo (OU produto OU combo). origem='lista' usa os
-- grupo_escolha_itens; origem='categoria' resolve as opções pelos
-- produtos ativos da categoria no front.
CREATE TABLE public.grupos_escolha (
  id         uuid    PRIMARY KEY DEFAULT gen_random_uuid(),
  produto_id bigint  REFERENCES public.products(id) ON DELETE CASCADE,
  combo_id   uuid    REFERENCES public.combos(id)   ON DELETE CASCADE,
  nome       text    NOT NULL,
  minimo     integer NOT NULL DEFAULT 1 CHECK (minimo >= 0),
  -- 0 = SEM LIMITE: o cliente escolhe quantas quiser (pizza de quantos
  -- sabores der). O mínimo continua valendo nesse caso — "ao menos 2,
  -- quantas quiser acima disso" —, por isso a exceção no CHECK abaixo.
  maximo     integer NOT NULL DEFAULT 1 CHECK (maximo >= 0),
  origem     text    NOT NULL DEFAULT 'lista' CHECK (origem IN ('lista', 'categoria')),
  categoria  text,
  ordem      integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  tenant_id  uuid    NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id),
  CONSTRAINT grupos_escolha_dono_unico CHECK (
    (produto_id IS NOT NULL AND combo_id IS NULL)
    OR (produto_id IS NULL AND combo_id IS NOT NULL)
  ),
  CONSTRAINT grupos_escolha_maximo_valido CHECK (maximo = 0 OR maximo >= minimo)
);
CREATE INDEX idx_grupos_escolha_produto ON public.grupos_escolha (produto_id);
CREATE INDEX idx_grupos_escolha_combo   ON public.grupos_escolha (combo_id);

CREATE TABLE public.grupo_escolha_itens (
  id                uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  grupo_id          uuid          NOT NULL REFERENCES public.grupos_escolha(id) ON DELETE CASCADE,
  produto_id        bigint        NOT NULL REFERENCES public.products(id)       ON DELETE CASCADE,
  preco_customizado numeric(10,2) CHECK (preco_customizado IS NULL OR preco_customizado >= 0),
  ordem             integer       NOT NULL DEFAULT 0,
  created_at        timestamptz   NOT NULL DEFAULT now(),
  tenant_id         uuid          NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id),
  UNIQUE (grupo_id, produto_id)
);
CREATE INDEX idx_grupo_escolha_itens_grupo   ON public.grupo_escolha_itens (grupo_id);
CREATE INDEX idx_grupo_escolha_itens_produto ON public.grupo_escolha_itens (produto_id);

-- ── impressão (locais e roteamento por categoria) ─────────────
CREATE TABLE public.locais_impressao (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome       text NOT NULL,
  descricao  text,
  ativo      boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  tenant_id  uuid NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) -- 20260724
);

-- UNIQUE composta desde 20260738 (era UNIQUE(categoria), global).
CREATE TABLE public.categorias_roteamento (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  categoria          text NOT NULL,
  local_impressao_id uuid REFERENCES public.locais_impressao(id) ON DELETE SET NULL,
  updated_at         timestamptz DEFAULT now(),
  tenant_id          uuid NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id), -- 20260724
  CONSTRAINT categorias_roteamento_tenant_categoria_key UNIQUE (tenant_id, categoria)  -- 20260738
);

-- ── estacoes (F020) — 20260823_estacoes_impressao.sql ─────────
-- Uma estação = um computador com a Ponte KORA rodando. impressoras
-- mapeia local_impressao_id → nome da impressora daquela máquina.
CREATE TABLE public.estacoes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id),
  nome        text NOT NULL,
  impressoras jsonb NOT NULL DEFAULT '{}'::jsonb,  -- { [local_impressao_id]: { "nome": "<impressora>" } }
  created_at  timestamptz DEFAULT now(),
  updated_at  timestamptz DEFAULT now()
);

-- ── trabalhos_impressao — 20260824_trabalhos_impressao.sql ────
-- Fila de impressão: o app enfileira, a Ponte KORA consome. É o que
-- faz a comanda sair mesmo quando a impressora está em outra máquina.
CREATE TABLE public.trabalhos_impressao (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          uuid NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id),
  local_impressao_id uuid NOT NULL,
  documento          jsonb NOT NULL,
  status             text NOT NULL DEFAULT 'pendente',  -- pendente → processando → impresso | erro
  tentativas         int  NOT NULL DEFAULT 0,
  erro               text,
  estacao_id         uuid,
  criado_em          timestamptz DEFAULT now(),
  atualizado_em      timestamptz DEFAULT now(),
  impresso_em        timestamptz
);

-- ── mesas (layout físico; status derivado no front) ───────────
-- PK composta desde 20260738 (mesa "1" existe em todo estabelecimento).
CREATE TABLE public.mesas (
  numero        text NOT NULL,
  capacidade    integer DEFAULT 4,
  posicao_x     integer,
  posicao_y     integer,
  status_manual text DEFAULT 'livre',
  created_at    timestamptz DEFAULT now(),
  updated_at    timestamptz DEFAULT now(),
  tenant_id     uuid NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id), -- 20260724
  PRIMARY KEY (tenant_id, numero)  -- 20260738
);

-- ── QR Code na mesa — 20270421_qr_code_na_mesa.sql (rodada 301) ──
-- O cliente abre /mesa/<código>, vê o cardápio do salão, chama o garçom e pede a
-- conta, sem login. Ligado ou não, e as categorias que ele vê (sem linha: desligado).
-- Escrita só por salvar_qr_da_mesa; leitura só da gestão.
CREATE TABLE public.mesa_qr_config (
  tenant_id       uuid        PRIMARY KEY DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) ON DELETE CASCADE,
  ligado          boolean     NOT NULL DEFAULT false,
  categorias      text[]      NOT NULL DEFAULT '{}'::text[],
  atualizado_em   timestamptz NOT NULL DEFAULT now(),
  atualizado_por  text,
  aceita_pedidos  boolean     NOT NULL DEFAULT false  -- 20270501: o cliente manda pedido pela página; escrita só por salvar_pedido_pela_mesa
);

-- O código do QR Code de cada mesa (22 letras, 128 bits). Quem o tem chama o garçom
-- daquela mesa: só o servidor lê, e a gestão recebe por codigos_das_mesas. Fora de
-- mesas de propósito, porque ela vai no tempo real para todos os aparelhos.
CREATE TABLE public.mesa_qr_codigos (
  tenant_id  uuid        NOT NULL,
  mesa       text        NOT NULL,
  codigo     text        NOT NULL,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, mesa),
  CONSTRAINT mesa_qr_codigos_mesa_fkey FOREIGN KEY (tenant_id, mesa)
    REFERENCES public.mesas (tenant_id, numero) ON UPDATE CASCADE ON DELETE CASCADE
);
CREATE UNIQUE INDEX mesa_qr_codigos_codigo_idx ON public.mesa_qr_codigos (codigo);

-- A impressão da origem de rede de cada chamado, por uma hora, para o limite por
-- origem (o molde de delivery_origens). Só o servidor.
CREATE TABLE public.mesa_qr_origens (
  id           bigserial   PRIMARY KEY,
  tenant_id    uuid        NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  origem_hash  text        NOT NULL,
  criado_em    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX mesa_qr_origens_contagem_idx ON public.mesa_qr_origens (tenant_id, origem_hash, criado_em);
CREATE INDEX mesa_qr_origens_limpeza_idx ON public.mesa_qr_origens (criado_em);

-- O último chamado de cada mesa, um por motivo, regravado a cada vez: não cresce com os
-- chamados. Aberto enquanto atendido_em está vazio e chamado_em tem menos de duas
-- horas; sem resposta em cinco minutos, a mesa insiste e a linha é renovada. Só mesa_chamar e atender_chamado_da_mesa escrevem; todos os cargos leem. Está
-- no tempo real (gatilho gm_transmitir e publicação supabase_realtime).
CREATE TABLE public.chamados_da_mesa (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid        NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) ON DELETE CASCADE,
  mesa             text        NOT NULL,
  motivo           text        NOT NULL CHECK (motivo IN ('garcom', 'conta')), -- 'conta': há mais de uma comanda na mesa, e alguma ainda não pediu
  vez              integer     NOT NULL DEFAULT 1,   -- sobe a cada chamado: a tela atrasada não encerra o novo
  chamado_em       timestamptz NOT NULL DEFAULT now(),   -- o último toque: é dele que correm os prazos
  esperando_desde  timestamptz NOT NULL DEFAULT now(),   -- o primeiro toque desta espera: insistir não o muda, e a fila é por ele
  comandas         jsonb,       -- motivo 'conta': os ids de pending que faltavam pedir; vale enquanto um deles está aberto
  atendido_em      timestamptz,
  atendido_por     text,
  atendido_por_id  bigint,
  CONSTRAINT chamados_da_mesa_um_por_motivo UNIQUE (tenant_id, mesa, motivo),
  CONSTRAINT chamados_da_mesa_mesa_fkey FOREIGN KEY (tenant_id, mesa)
    REFERENCES public.mesas (tenant_id, numero) ON UPDATE CASCADE ON DELETE CASCADE
);

-- ── Pedido pela mesa — 20270501_pedido_da_mesa.sql (rodada 320) ──
-- O que o cliente mandou pela página do QR Code, à espera da equipe. É um rascunho: não é
-- comanda, e nada daqui vai para a cozinha. Vira 'anotado' quando a marca dele (o campo
-- pedidoDaMesa do item) aparece numa comanda, em pending ou em comandas_arquivadas: não há
-- gatilho nem chave estrangeira em pending. Aberto enquanto enviado_em tem menos de duas
-- horas; o que tem mais de três dias sai no próximo envio do estabelecimento. Só as funções
-- escrevem; todos os cargos leem. Está no tempo real (gm_transmitir e supabase_realtime).
CREATE TABLE public.pedidos_da_mesa (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid        NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) ON DELETE CASCADE,
  mesa              text        NOT NULL,
  aparelho          text        NOT NULL,     -- sha256 da chave que só o celular do cliente guarda
  envio             text        NOT NULL,     -- o número do pedido no celular: repetir o envio não cria outro
  itens             jsonb       NOT NULL,     -- [{produto_id ou combo_id, nome, preco, qtd, obs, escolhe}], nome e preço do banco na hora do envio
  enviado_em        timestamptz NOT NULL DEFAULT now(),
  vez               integer     NOT NULL DEFAULT 1,   -- sobe a cada mudança: a tela atrasada não vale por cima
  situacao          text        NOT NULL DEFAULT 'aberto' CHECK (situacao IN ('aberto', 'anotado', 'recusado')),
  pego_em           timestamptz,              -- quem está com ele no carrinho: outro aparelho toma o lugar depois de um minuto
  pego_por          text,
  pego_aparelho     text,
  resolvido_em      timestamptz,
  resolvido_por     text,
  resolvido_por_id  bigint,
  CONSTRAINT pedidos_da_mesa_um_por_envio UNIQUE (tenant_id, mesa, aparelho, envio),
  CONSTRAINT pedidos_da_mesa_mesa_fkey FOREIGN KEY (tenant_id, mesa)
    REFERENCES public.mesas (tenant_id, numero) ON UPDATE CASCADE ON DELETE CASCADE
);
CREATE INDEX pedidos_da_mesa_recentes_idx ON public.pedidos_da_mesa (tenant_id, enviado_em);

-- ── estoque (uma linha por produto — migração 20260705) ───────
CREATE TABLE public.estoque (
  produto_id bigint  PRIMARY KEY REFERENCES public.products(id) ON DELETE CASCADE,
  quantidade numeric NOT NULL DEFAULT 0 CHECK (quantidade >= 0),
  minimo     numeric NOT NULL DEFAULT 10 CHECK (minimo >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  tenant_id  uuid    NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id), -- 20260724
  -- 20270211 (revisão de segurança da rodada 209): o numeric aceita NaN e
  -- infinito, e o NaN passava pelo >= 0. Saldo e mínimo só com número de verdade.
  CONSTRAINT estoque_quantidade_finita CHECK (quantidade NOT IN ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric)),
  CONSTRAINT estoque_minimo_finito CHECK (minimo NOT IN ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric))
);

-- 20270211 (TD036, terceira parte): o saldo só muda pelas funções do banco.
-- O gatilho estoque_saldo_so_pela_funcao recusa ao usuário comum criar linha
-- com saldo, alterar o saldo, trocar o produto da linha (levaria o saldo de um
-- produto para outro) e apagar linha com saldo; o mínimo continua livre e a
-- linha nasce com zero. Entrada e ajuste da tela de Estoque e da contagem do
-- celular vão pela ajustar_estoque, com a liberação dada pela senha de um
-- gerente ou admin (liberar_estoque); a planilha da admin pela importar_estoque.
-- Venda, fila e delivery seguem pela baixar_estoque; a devolução do
-- cancelamento é do banco (estoque_devolver_da_venda, 20270412); a nota fiscal
-- soma pela entrada_estoque, só do gerente e do administrador ativos no
-- cadastro desde a 20270512 (TD037). O zerar pela baixar_estoque continua
-- aberto à caixa (resíduo do TD037).

-- ── estoque_liberacoes — 20270211_estoque_com_autorizacao.sql ──
-- Quem liberou o estoque para cada login (o gerente ou admin dono da senha, o
-- nome e o login dele) e até quando (15 minutos sem gravar). Cada ajuste
-- confere de novo que o login de quem liberou ainda pode liberar. RLS ligada,
-- só a RESTRICTIVE de isolamento: só liberar_estoque, ajustar_estoque e
-- bloquear_estoque leem e escrevem.
CREATE TABLE public.estoque_liberacoes (
  tenant_id           uuid        NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  auth_id             uuid        NOT NULL,
  autorizado_por      text        NOT NULL,
  autorizador_auth_id uuid        NOT NULL,
  liberado_em         timestamptz NOT NULL DEFAULT now(),
  liberado_ate        timestamptz NOT NULL,
  PRIMARY KEY (tenant_id, auth_id)
);

-- ── estoque_ajustes — 20270211_estoque_com_autorizacao.sql ─────
-- A trilha de cada entrada e ajuste do saldo pela tela, pela contagem e pela
-- planilha: quem ajustou (o login) e quem liberou (o dono da senha). Só as
-- funções escrevem; gerente e admin leem no próprio estabelecimento.
-- produto_id sem chave estrangeira: a trilha fica quando o produto sai.
-- 20270216 (rodada 214): o saldo de subproduto usa a mesma trilha. Cada linha
-- tem o produto OU o subproduto (estoque_ajustes_um_item), e produto_nome
-- guarda o nome do item, produto ou subproduto.
CREATE TABLE public.estoque_ajustes (
  id             bigserial   PRIMARY KEY,
  tenant_id      uuid        NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  produto_id     bigint,                -- NOT NULL até a 20270216
  subproduto_id  uuid,                  -- 20270216, sem chave estrangeira, como produto_id
  produto_nome   text        NOT NULL,
  modo           text        NOT NULL CHECK (modo IN ('entrada', 'saldo', 'importacao')),
  quantidade     numeric     NOT NULL,
  saldo_antes    numeric     NOT NULL,
  saldo_depois   numeric     NOT NULL,
  ajustado_por   text        NOT NULL,
  autorizado_por text        NOT NULL,
  op_id          uuid,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT estoque_ajustes_um_item CHECK (num_nonnulls(produto_id, subproduto_id) = 1)  -- 20270216
);
CREATE UNIQUE INDEX estoque_ajustes_op_idx ON public.estoque_ajustes (tenant_id, op_id);
CREATE INDEX estoque_ajustes_tenant_data_idx ON public.estoque_ajustes (tenant_id, created_at DESC);

-- ── produtos_em_falta — 20270302_produto_acabou.sql ────────────
-- Os avisos de "acabou" dados pela cozinha (rodada 231). O produto está fora da
-- venda enquanto há uma linha com voltou_em vazio e volta_em vazio ou no futuro.
-- Separado de products.active, que é a chave do dono. Só as funções
-- marcar_produto_acabou e desmarcar_produto_acabou escrevem; todos os cargos
-- leem no próprio estabelecimento. Está no tempo real (gatilho gm_transmitir e
-- publicação supabase_realtime).
CREATE TABLE public.produtos_em_falta (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid        NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) ON DELETE CASCADE,
  produto_id    bigint      NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  acabou_em     timestamptz NOT NULL DEFAULT now(),
  acabou_por    text        NOT NULL,   -- o nome de quem avisou, como a tela mostra
  acabou_por_id bigint,                 -- users.id, sem chave estrangeira: o histórico fica
  volta_em      timestamptz,            -- só hoje: a meia-noite seguinte no fuso do estabelecimento; vazio: até avisar
  voltou_em     timestamptz,
  voltou_por    text,                   -- vazio com voltou_em preenchido: voltou sozinho
  voltou_por_id bigint
);
CREATE UNIQUE INDEX produtos_em_falta_um_aberto_idx ON public.produtos_em_falta (produto_id) WHERE voltou_em IS NULL;
CREATE INDEX produtos_em_falta_tenant_idx ON public.produtos_em_falta (tenant_id, acabou_em DESC);

-- ── estoque_subprodutos — 20260748_estoque_subprodutos.sql ────
-- O espelho de `estoque` para o que não é produto de catálogo.
CREATE TABLE public.estoque_subprodutos (
  subproduto_id uuid    PRIMARY KEY REFERENCES public.subprodutos(id) ON DELETE CASCADE,
  quantidade    numeric NOT NULL DEFAULT 0 CHECK (quantidade >= 0),
  minimo        numeric NOT NULL DEFAULT 10 CHECK (minimo >= 0),
  tenant_id     uuid    NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  -- 20270211: as mesmas CHECKs de número de public.estoque.
  CONSTRAINT estoque_subprodutos_quantidade_finita CHECK (quantidade NOT IN ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric)),
  CONSTRAINT estoque_subprodutos_minimo_finito CHECK (minimo NOT IN ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric))
);

-- 20270216 (TD048 item 1, rodada 214): o saldo de subproduto também só muda
-- pelas funções do banco. O gatilho estoque_subprodutos_saldo_so_pela_funcao
-- (o estoque_saldo_so_pela_funcao com subproduto_id) recusa ao usuário comum
-- criar linha com saldo, alterar o saldo, trocar o subproduto da linha e apagar
-- linha com saldo; o mínimo continua livre e a linha nasce com zero. O ajuste
-- vai pela ajustar_estoque_subproduto, com a mesma liberação da senha
-- (liberar_estoque) e a trilha em estoque_ajustes; o cadastro de subproduto
-- (salvar_subproduto) só mexe no saldo por ela, quando a quantidade muda. A
-- venda segue pela baixar_estoque_subproduto.

-- ── estoque_baixas_aplicadas — 20260830_idempotencia_baixa_estoque.sql ──
-- Idempotência da baixa: a chave da operação é a PK, então reenviar a mesma
-- operação (retry de rede, clique duplo) não baixa o estoque duas vezes.
-- tipo (20260901) distingue 'baixa' de 'estorno'.
-- 20270512 (TD085): a PK é (tenant_id, op_id), e tenant_id é obrigatório:
-- cada estabelecimento tem as suas chaves, e a que outro gravou não conflita.
CREATE TABLE public.estoque_baixas_aplicadas (
  op_id         uuid    NOT NULL,
  tenant_id     uuid    NOT NULL,  -- 20270512
  produto_id    bigint,
  subproduto_id uuid,
  qtd           numeric NOT NULL,
  aplicada_em   timestamptz NOT NULL DEFAULT now(),
  tipo          text    NOT NULL DEFAULT 'baixa',  -- 20260901; 20270412 acrescenta 'devolucao' e 'baixa_cancelada'
  saiu          numeric,  -- 20270412: o que a baixa de fato tirou (o saldo para em zero); CHECK saiu >= 0 e finito
  venda_id      text,     -- 20270412: a venda cancelada, nas linhas 'devolucao' e 'baixa_cancelada'; nulo nas baixas e entradas comuns
  baixa_op_id   uuid,     -- 20270412: na linha 'devolucao', a baixa devolvida
  CONSTRAINT estoque_baixas_aplicadas_pkey PRIMARY KEY (tenant_id, op_id)  -- 20270512 (antes, op_id sozinho)
);
-- 20270412: índice único (tenant_id, baixa_op_id) WHERE tipo = 'devolucao' (uma devolução por baixa)

-- ── grupos_categoria / categoria_grupo — 20260732 ─────────────
-- Agrupa categorias do cardápio (ex.: "Bebidas" reúne Refrigerante,
-- Suco, Cerveja). Isoladas por tenant só em 20260743.
CREATE TABLE public.grupos_categoria (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nome       text   NOT NULL,
  created_at timestamptz DEFAULT now(),
  tenant_id  uuid   NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id), -- 20260743
  CONSTRAINT grupos_categoria_tenant_nome_key UNIQUE (tenant_id, nome)  -- 20260743
);

CREATE TABLE public.categoria_grupo (
  category   text   NOT NULL,
  grupo_id   bigint NOT NULL REFERENCES public.grupos_categoria(id) ON DELETE CASCADE,
  updated_at timestamptz DEFAULT now(),
  tenant_id  uuid   NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id), -- 20260743
  PRIMARY KEY (tenant_id, category)  -- 20260743
);

-- ── role_permissions — 20260828_permissoes_por_cargo_e_funcionario.sql ──
-- Permissões por cargo, sobrescrevendo o default do papel, por tenant.
CREATE TABLE public.role_permissions (
  tenant_id   uuid  NOT NULL DEFAULT public.tenant_atual_id(),
  role        text  NOT NULL,
  permissions jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, role)
);

-- ── senha_admin_tentativas — 20260802_leva16_hardening_rpcs.sql ──
-- Rate limit da senha de gerente: N falhas na janela e a RPC recusa.
CREATE TABLE public.senha_admin_tentativas (
  auth_id       uuid    PRIMARY KEY,
  falhas        integer NOT NULL DEFAULT 0,
  janela_inicio timestamptz NOT NULL DEFAULT now()
);

-- ── login_tentativas — 20260927_login_tentativas_servidor.sql ──
-- Rate limit do LOGIN (TD008): 5 falhas na janela de 15 min bloqueiam por 2 min.
-- A chave é `md5(usuario@slug.local)`, e não `auth.uid()`, porque o login
-- acontece antes de existir sessão. Guardar o digest, e não o e-mail, evita
-- deixar aqui uma lista legível de logins válidos. Linhas são descartáveis.
CREATE TABLE public.login_tentativas (
  chave         text        PRIMARY KEY,
  falhas        integer     NOT NULL DEFAULT 0,
  janela_inicio timestamptz NOT NULL DEFAULT now(),
  bloqueado_ate timestamptz
);
CREATE INDEX login_tentativas_janela_idx ON public.login_tentativas (janela_inicio);

-- ── nfce_emissao_trava — 20270119_trava_emissao_nfce.sql ──
-- Um pedido de NFC-e por venda de cada vez (S-04). A emitir-nfce pega a
-- trava antes de numerar e solta no fim; com mais de 2 minutos ela é
-- considerada abandonada. RESTRICTIVE por tenant, só caixa/gerente/admin.
CREATE TABLE public.nfce_emissao_trava (
  tenant_id uuid        NOT NULL DEFAULT public.tenant_atual_id(),
  venda_id  uuid        NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, venda_id)
);

-- ── Jarvas (eventos + insights — migração 20260703) ───────────
CREATE TABLE public.jarvas_eventos (
  id          bigserial PRIMARY KEY, -- em produção é bigserial (sequência jarvas_eventos_id_seq), como a 20260703 criou
  tipo        text   NOT NULL,
  modulo      text   NOT NULL,
  payload     jsonb  NOT NULL DEFAULT '{}',
  operator_id text,
  operator_auth_id uuid, -- 20270220: login de quem gravou pelo app (sem chave estrangeira, para o registro de 1 ano não perder o login)
  created_at  timestamptz NOT NULL DEFAULT now(),
  tenant_id   uuid   NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id), -- 20260724
  CONSTRAINT jarvas_eventos_payload_tamanho CHECK (octet_length(payload::text) <= 8192), -- 20270220
  CONSTRAINT jarvas_eventos_tipo_modulo_tamanho CHECK (octet_length(tipo) <= 100 AND octet_length(modulo) <= 50) -- 20270220
);
-- 20270220: a coluna processado e o índice dela saíram (ninguém usava). O gatilho BEFORE INSERT
-- jarvas_eventos_autor_do_login preenche autor, login, hora e id pelo login de quem grava pelo app.
CREATE INDEX jarvas_eventos_tipo_idx       ON public.jarvas_eventos (tipo);
CREATE INDEX jarvas_eventos_created_at_idx ON public.jarvas_eventos (created_at DESC);

CREATE TABLE public.jarvas_insights (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo         text NOT NULL CHECK (tipo IN ('insight', 'alerta', 'sugestao')),
  severidade   text NOT NULL DEFAULT 'info' CHECK (severidade IN ('info', 'warning', 'danger')),
  visibilidade text NOT NULL DEFAULT 'operacional' CHECK (visibilidade IN ('operacional', 'estrategico')),
  modulo       text NOT NULL,
  titulo       text NOT NULL,
  descricao    text NOT NULL,
  acao         jsonb,
  origem       jsonb NOT NULL DEFAULT '{}',
  status       text NOT NULL DEFAULT 'novo' CHECK (status IN ('novo', 'lido', 'descartado', 'executado', 'resolvido', 'substituido')), -- 20270219: resolvido e substituido são o próprio Jarvas fechando
  status_por   text,
  status_em    timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  tenant_id    uuid NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) -- 20260724
);
CREATE INDEX jarvas_insights_status_idx     ON public.jarvas_insights (status, created_at DESC);
CREATE INDEX jarvas_insights_tipo_idx       ON public.jarvas_insights (tipo);
CREATE INDEX jarvas_insights_created_at_idx ON public.jarvas_insights (created_at DESC);
CREATE UNIQUE INDEX jarvas_insights_aberto_por_chave ON public.jarvas_insights (tenant_id, (origem ->> 'chave')) WHERE status IN ('novo', 'lido') AND (origem ->> 'chave') IS NOT NULL; -- 20270219

-- =============================================================
-- DELIVERY (F016 — 20260804_delivery_fundacao.sql e sucessoras)
-- Cardápio público por tenant (slug), carrinho e pedido. Tudo isolado
-- por tenant_id; a leitura pública do cardápio é o único caminho que
-- roda sem usuário logado.
-- =============================================================

CREATE TABLE public.config_delivery (
  tenant_id                 uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  aberto                    boolean NOT NULL DEFAULT false,
  pedido_minimo             numeric(12,2) NOT NULL DEFAULT 0,
  tempo_preparo_min         integer NOT NULL DEFAULT 30,
  horario                   jsonb   NOT NULL DEFAULT '{}',
  faixas_taxa               jsonb   NOT NULL DEFAULT '[]',
  updated_at                timestamptz NOT NULL DEFAULT now(),
  origem_lat                numeric,  -- 20260810
  origem_lng                numeric,  -- 20260810
  endereco_origem           text,     -- 20260811
  endereco_origem_bloqueado boolean NOT NULL DEFAULT false,                    -- 20260827
  fuso                      text    NOT NULL DEFAULT 'America/Sao_Paulo',      -- 20260903
  permite_retirada          boolean NOT NULL DEFAULT false,                    -- 20261206 — aceita retirada no balcão
  whatsapp_no_aceite        boolean NOT NULL DEFAULT false,                    -- 20261211 — confirma no WhatsApp ao aceitar
  espelhar_desabilitado     boolean NOT NULL DEFAULT false,                    -- 20261213 — desabilitar no PDV tira do cardápio online
  sincronizar_automatico    boolean NOT NULL DEFAULT false,                    -- 20261215 — produto novo do PDV entra sozinho
  -- 20270308: o WhatsApp da loja para o botão Falar com a loja do cardápio
  -- online, só dígitos (DDD e número, a mesma régua do telefone do cliente);
  -- nulo esconde o botão. A vitrine lê por delivery_contato_da_loja(p_slug).
  whatsapp_loja             text CONSTRAINT config_delivery_whatsapp_loja_valido
                              CHECK (whatsapp_loja IS NULL OR whatsapp_loja ~ '^(1[1-9]|[2-9][0-9])([2-9][0-9]{7}|9[0-9]{8})$'),
  -- 20270420: com a loja fechada, até quantos dias à frente o cliente agenda o
  -- pedido; nulo é desligado. Só vale com o horário automático preenchido.
  agendar_dias              smallint CONSTRAINT config_delivery_agendar_dias_valido
                              CHECK (agendar_dias IS NULL OR agendar_dias IN (1, 3, 7)),
  -- 20270502: os dias em que a loja não abre, em períodos {"de", "ate"}
  -- (AAAA-MM-DD, os dois inclusive), até sessenta. Só valem com o horário automático
  -- ligado. O CHECK (config_delivery_dias_fechados_valido, na migration) confere a forma, que
  -- as datas existem e o ano de 1000 em diante.
  dias_fechados             jsonb NOT NULL DEFAULT '[]',
  -- 20270502: quantos pedidos agendados cabem no mesmo horário; nulo é sem limite.
  agendar_limite            smallint CONSTRAINT config_delivery_agendar_limite_valido
                              CHECK (agendar_limite IS NULL OR agendar_limite IN (1, 2, 3, 5, 10, 15, 20))
);

CREATE TABLE public.delivery_entregadores (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) ON DELETE CASCADE,
  nome              text NOT NULL,
  telefone          text,
  ativo             boolean NOT NULL DEFAULT true,
  valor_por_entrega numeric(12,2) NOT NULL DEFAULT 0,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.delivery_pedidos (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  numero               text NOT NULL,
  cliente_nome         text NOT NULL,
  cliente_telefone     text,
  cep                  text,
  bairro               text,
  endereco             text NOT NULL,
  complemento_endereco text,
  subtotal             numeric(12,2) NOT NULL,
  taxa_entrega         numeric(12,2) NOT NULL DEFAULT 0,
  total                numeric(12,2) NOT NULL,
  forma_pagamento      text NOT NULL,
  troco_para           numeric(12,2),
  levar_maquininha     boolean NOT NULL DEFAULT false,
  -- agendado (20270420) | recebido | em_preparo | saiu_entrega | entregue | cancelado;
  -- quem garante o caminho é delivery_status_transicao_check
  status               text NOT NULL DEFAULT 'recebido',
  pending_id           text,  -- a comanda em pending; nulo no agendado, que só a ganha ao começar (20270420)
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  entrega_lat          numeric,  -- 20260810
  entrega_lng          numeric,  -- 20260810
  entregador_id        uuid REFERENCES public.delivery_entregadores(id) ON DELETE SET NULL,  -- 20261129
  valor_entregador     numeric(12,2),  -- 20261129
  entregador_pago_em   timestamptz,  -- 20261130 — carimbo do pagamento (sangria); NULL = a pagar
  tipo_entrega         text NOT NULL DEFAULT 'entrega',  -- 20261206 — 'entrega' | 'retirada' (CHECK na migração)
  cidade               text,  -- 20261207 — quem não sabe o CEP informa cidade + bairro
  dispositivo_id       uuid,  -- 20261207; sempre NULL desde 20270207 (CHECK delivery_pedidos_dispositivo_id_vazio)
  cartao_tipo          text CHECK (cartao_tipo IN ('credito', 'debito')),  -- 20270204: crédito ou débito no cartão
  -- 20270207: só a impressão do aparelho por estabelecimento,
  -- sha256("<dispositivo>:<estabelecimento>") em hexadecimal; o id cru não fica gravado.
  dispositivo_hash     text CHECK (dispositivo_hash ~ '^[0-9a-f]{64}$'),
  entrega_km           numeric,  -- 20270207: distância usada na taxa, da origem da loja até a coordenada declarada
  -- 20270420, o pedido agendado com a loja fechada. Ao começar o preparo,
  -- created_at vira a hora em que ele entrou em preparo; a do cliente fica em agendado_em.
  agendado_para        timestamptz,  -- para quando é; nulo no pedido que vai para agora
  comecar_em           timestamptz,  -- agendado_para menos o tempo de preparo da hora do pedido
  agendado_em          timestamptz,  -- quando o cliente fez o pedido
  comanda_agendada     jsonb,        -- a comanda pronta ("Delivery 261226-001, para 12:30"), até comecar_pedido_agendado levá-la para pending
  CONSTRAINT delivery_pedidos_agendado_completo
    CHECK (status <> 'agendado' OR (agendado_para IS NOT NULL AND comecar_em IS NOT NULL
                                    AND comanda_agendada IS NOT NULL))
);

CREATE TABLE public.delivery_pedido_itens (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  pedido_id    uuid NOT NULL REFERENCES public.delivery_pedidos(id) ON DELETE CASCADE,
  produto_id   bigint REFERENCES public.products(id) ON DELETE SET NULL,
  combo_id     uuid   REFERENCES public.combos(id) ON DELETE SET NULL,
  nome         text NOT NULL,
  qtd          integer NOT NULL DEFAULT 1,
  preco_unit   numeric(12,2) NOT NULL,
  complementos jsonb NOT NULL DEFAULT '[]',  -- desde 20270207: [{id, qtd}] já normalizado, o que o servidor cobrou
  obs          text,
  escolhas_texto text  -- 20270204: as escolhas por nome, como o servidor resolveu
);

-- Vitrine do produto no delivery: foto, descrição e disponibilidade
-- separadas do cadastro do PDV (o mesmo produto pode estar ativo no
-- salão e esgotado no delivery).
CREATE TABLE public.produto_delivery (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) ON DELETE CASCADE,
  produto_id bigint NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  foto_url   text,
  descricao  text,
  disponivel boolean NOT NULL DEFAULT true,
  ordem      integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, produto_id)
);

-- ── complementos (adicionais do delivery) ─────────────────────
CREATE TABLE public.grupos_complemento (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) ON DELETE CASCADE,
  produto_id   bigint NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  nome         text NOT NULL,
  min_escolhas integer NOT NULL DEFAULT 0,
  -- 0 = SEM LIMITE, igual a grupos_escolha.maximo. Quem cobra o teto é
  -- criar_pedido_delivery, e só quando ele é maior que zero.
  max_escolhas integer NOT NULL DEFAULT 1,
  ordem        integer NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.complementos (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) ON DELETE CASCADE,
  grupo_id   uuid NOT NULL REFERENCES public.grupos_complemento(id) ON DELETE CASCADE,
  nome       text NOT NULL,
  preco      numeric(12,2) NOT NULL DEFAULT 0,
  disponivel boolean NOT NULL DEFAULT true,
  ordem      integer NOT NULL DEFAULT 0,
  produto_id bigint REFERENCES public.products(id) ON DELETE SET NULL  -- 20260808
);

-- Reuso de grupo entre produtos (20260809) — antes cada grupo pertencia
-- a um produto só e era preciso recriar "Ponto da carne" em cada prato.
CREATE TABLE public.produto_grupos (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) ON DELETE CASCADE,
  produto_id bigint NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  grupo_id   uuid NOT NULL REFERENCES public.grupos_complemento(id) ON DELETE CASCADE,
  ordem      integer NOT NULL DEFAULT 0,
  UNIQUE (produto_id, grupo_id)
);

-- Subgrupos (20260822): grupo que abre outro grupo. O CHECK impede o
-- auto-vínculo; ciclos mais longos são barrados no código.
CREATE TABLE public.grupo_subgrupos (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) ON DELETE CASCADE,
  grupo_pai_id   uuid NOT NULL REFERENCES public.grupos_complemento(id) ON DELETE CASCADE,
  grupo_filho_id uuid NOT NULL REFERENCES public.grupos_complemento(id) ON DELETE CASCADE,
  ordem          integer NOT NULL DEFAULT 0,
  UNIQUE (grupo_pai_id, grupo_filho_id),
  CONSTRAINT grupo_subgrupos_sem_auto CHECK (grupo_pai_id <> grupo_filho_id)
);

-- =============================================================
-- FISCAL — NFC-e (F019 / S1-4)
-- A emissão em si depende de certificado A1 e do valor do CSC, que são
-- secret de servidor e ainda não existem. Estas tabelas guardam o que
-- foi (ou seria) transmitido.
-- =============================================================

CREATE TABLE public.nfce_emitidas (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  venda_id      uuid,      -- null em reenvio avulso / sem venda
  chave         text,      -- 44 dígitos
  numero        integer,   -- nNF
  serie         integer,
  -- autorizada | rejeitada | pendente (fila de contingência) | cancelada
  status        text NOT NULL,
  tp_amb        smallint,  -- 1=produção, 2=homologação
  tp_emis       smallint,  -- 1=normal, 9=contingência offline
  protocolo     text,
  c_stat        text,
  x_motivo      text,
  v_nf          numeric(12,2),
  dh_emi        timestamptz,
  url_qrcode    text,      -- QR já hasheado no servidor — não expõe o CSC
  -- xml_tipo: 'proc' = nfeProc autorizado (reimpressão);
  --           'assinado' = aguardando retransmissão.
  xml           text,
  xml_tipo      text,
  tentativas    integer NOT NULL DEFAULT 0,
  motivo        text,              -- por que entrou na fila
  transmitida_em timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  cancelada_em                timestamptz,  -- 20260734
  justificativa_cancelamento  text,         -- 20260734
  protocolo_cancelamento      text,         -- 20260734
  xml_evento                  text,         -- 20260734
  provedor                    text,         -- 20270305: 'brasilnfe' quando a nota saiu pelo emissor; null = Sefaz direta
  CONSTRAINT nfce_emitidas_status_valido
    CHECK (status IN ('autorizada', 'rejeitada', 'pendente', 'cancelada')),
  CONSTRAINT nfce_emitidas_xml_tipo_valido
    CHECK (xml_tipo IS NULL OR xml_tipo IN ('proc', 'assinado')),
  -- Idempotência: uma nota (chave) por tenant. A Edge usa
  -- ON CONFLICT (tenant_id, chave) para não duplicar num reenvio.
  CONSTRAINT nfce_emitidas_chave_unica UNIQUE (tenant_id, chave)
);

-- ── Emissor de notas por provedor — 20270305_provedor_fiscal.sql ──
-- As duas tabelas são só do servidor: RLS ligada, sem policy e sem grant
-- para anon e authenticated. O app lê a situação pela RPC
-- fiscal_situacao_provedor (admin e gerente do próprio estabelecimento).

-- O envio guardado da nota pendente pelo emissor, para o reenvio mandar o
-- mesmo número depois de consultar. Sem FK para nfce_emitidas de propósito.
CREATE TABLE public.nfce_envio_provedor (
  nota_id               uuid PRIMARY KEY,
  tenant_id             uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  venda_id              text NOT NULL,
  provedor              text NOT NULL DEFAULT 'brasilnfe' CHECK (provedor IN ('brasilnfe')),
  identificador_interno text NOT NULL,
  numero                integer NOT NULL CHECK (numero > 0),
  serie                 integer NOT NULL CHECK (serie >= 0),
  tp_amb                smallint NOT NULL CHECK (tp_amb IN (1, 2)),
  chave                 text NOT NULL,
  dh_emi                timestamptz NOT NULL,
  v_nf                  numeric(12,2),
  envio                 jsonb NOT NULL CHECK (jsonb_typeof(envio) = 'object'),
  criado_em             timestamptz NOT NULL DEFAULT now()
);

-- O cadastro de cada estabelecimento no emissor. O Token da empresa fica no
-- Vault (token_secret_id), nunca em coluna comum.
CREATE TABLE public.tenant_provedor_fiscal (
  tenant_id        uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  provedor         text NOT NULL CHECK (provedor IN ('brasilnfe')),
  situacao         text NOT NULL CHECK (situacao IN ('cadastrada', 'recusada')),
  mensagem         text CHECK (mensagem IS NULL OR char_length(mensagem) <= 500),
  token_secret_id  uuid,
  ambiente         smallint CHECK (ambiente IS NULL OR ambiente IN (1, 2)),
  atualizado_em    timestamptz NOT NULL DEFAULT now(),
  atualizado_por   uuid,
  CONSTRAINT tenant_provedor_cadastrada_tem_token CHECK (situacao <> 'cadastrada' OR token_secret_id IS NOT NULL)
);

CREATE TABLE public.nfce_inutilizacoes (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL DEFAULT public.tenant_atual_id()
                  REFERENCES public.tenants(id) ON DELETE CASCADE,
  serie         integer  NOT NULL,
  nnf_ini       integer  NOT NULL,
  nnf_fin       integer  NOT NULL,
  ano           smallint NOT NULL,  -- AA (2 dígitos)
  justificativa text     NOT NULL,  -- 15–255 caracteres
  tp_amb        smallint,
  status        text NOT NULL,      -- inutilizada (cStat 102) | rejeitada
  protocolo     text,               -- nProt
  c_stat        text,
  x_motivo      text,
  xml           text,               -- procInutNFe
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT nfce_inut_faixa_valida   CHECK (nnf_fin >= nnf_ini),
  CONSTRAINT nfce_inut_serie_valida   CHECK (serie >= 0),
  CONSTRAINT nfce_inut_tp_amb_valido  CHECK (tp_amb IS NULL OR tp_amb IN (1, 2)),
  CONSTRAINT nfce_inut_status_valido  CHECK (status IN ('inutilizada', 'rejeitada'))
);

-- =============================================================
-- PAUTAS DA KORA (ferramenta interna) — 20260919_pautas.sql
-- =============================================================
-- FORA do multi-tenant de propósito: não é dado de estabelecimento, é a
-- pauta de trabalho dos sócios da Kora, servida no host dedicado
-- pautas.<dominio>. Por isso NÃO tem tenant_id e não entra no
-- isolamento por tenant. O acesso é restrito ao namespace de e-mail
-- @pautas.local (public.eh_socio_pautas()).

CREATE TABLE public.pautas_pessoas (
  slug       text        PRIMARY KEY,   -- parte do e-mail antes do @
  nome       text        NOT NULL,      -- como aparece na tela
  ativo      boolean     NOT NULL DEFAULT true,
  ordem      smallint    NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Semeada com matheus / guilherme / bonato (ON CONFLICT DO NOTHING).

CREATE TABLE public.pautas (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo         text        NOT NULL,
  intuito        text        NOT NULL,           -- para que serve
  contexto       text        NOT NULL DEFAULT '',
  envolvidos     text[]      NOT NULL DEFAULT '{}', -- slugs de pautas_pessoas
  status         text        NOT NULL DEFAULT 'pendente',
  criada_por     text,
  atualizada_por text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(), -- trigger pautas_updated_at
  finalizada_em  timestamptz,
  CONSTRAINT pautas_status_check  CHECK (status IN ('pendente', 'em_progresso', 'finalizado')),
  CONSTRAINT pautas_titulo_check  CHECK (length(btrim(titulo)) > 0),
  CONSTRAINT pautas_intuito_check CHECK (length(btrim(intuito)) > 0)
);

-- =============================================================
-- LIMITE POR ORIGEM NA VITRINE DO DELIVERY (X-14) — 20270127
-- =============================================================
-- Só do servidor: RLS com a RESTRICTIVE de isolamento e nenhuma policy
-- permissiva, sem acesso de anon, authenticated nem service_role. Quem
-- escreve e lê é o freio delivery_rate_limit_check (SECURITY DEFINER).
-- LGPD: guarda md5(estabelecimento | endereço de rede), nunca o endereço,
-- e apaga o que passa de uma hora. O pedido agendado deixa outra impressão, por
-- doze horas (delivery_freio_do_agendado, 20270420: vinte por endereço).

CREATE TABLE public.delivery_origens (
  id           bigserial   PRIMARY KEY,
  tenant_id    uuid        NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  origem_hash  text        NOT NULL,   -- md5(tenant_id | endereço de rede)
  criado_em    timestamptz NOT NULL DEFAULT now(),  -- no agendado, onze horas à frente: a limpeza de uma hora o leva em doze
  sem_aparelho boolean     NOT NULL DEFAULT false  -- 20270207: pedido sem aparelho conta num balde comum por origem
);

-- =============================================================
-- VIGIA DO BANCO (X-16) — 20270121_vigia_do_banco.sql
-- =============================================================
-- Só do servidor: RLS ligada, nenhuma policy, sem acesso de anon,
-- authenticated nem service_role. Não tem tenant_id: vigia o catálogo do
-- banco (funções, tabelas, regras), não dado de estabelecimento. O Console
-- lê pelo console_vigia_do_banco(), só a plataforma.

CREATE TABLE public.vigia_referencia (
  objeto         text        PRIMARY KEY,   -- "função x(uuid)", "regra public.t.p"...
  tipo           text        NOT NULL,      -- funcao, tabela, visao, regra, gatilho, bucket, agendamento
  hash           text        NOT NULL,      -- md5 da definição, dono e permissões
  migration      text        NOT NULL,      -- a migration que gravou esta foto
  registrado_em  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.vigia_aceites (
  id         bigserial   PRIMARY KEY,
  migration  text        NOT NULL,
  aceito_em  timestamptz NOT NULL DEFAULT now(),
  mudancas   jsonb       NOT NULL DEFAULT '[]'   -- [{objeto, situacao}] que esta migration mudou
);

CREATE TABLE public.vigia_divergencias (
  id               bigserial   PRIMARY KEY,
  objeto           text        NOT NULL,
  tipo             text        NOT NULL,
  situacao         text        NOT NULL CHECK (situacao IN ('mudou', 'novo', 'sumiu')),
  hash_encontrado  text,
  achada_em        timestamptz NOT NULL DEFAULT now(),
  resolvida_em     timestamptz,             -- NULL = aberta (uma aberta por objeto)
  resolvida_por    text                     -- "migration <nome>", "voltou ao normal", "mudou de novo"
);

CREATE TABLE public.vigia_conferencias (
  id        bigserial   PRIMARY KEY,
  rodou_em  timestamptz NOT NULL DEFAULT now(),
  abertas   integer     NOT NULL           -- guarda 90 dias
);

-- =============================================================
-- TABELAS QUE JÁ EXISTIRAM E NÃO EXISTEM MAIS
-- =============================================================
-- public.logs → derrubada em 20260706_drop_logs.sql (substituída por
--   operator_logs). Não recriar: o guard falha se ela voltar a aparecer
--   descrita aqui sem uma migration que a recrie.

-- =============================================================
-- FUNÇÕES (definições completas nas migrações indicadas)
-- =============================================================
-- vigia_aceitar(p_migration text) / vigia_conferir() / vigia_catalogo_atual() → 20270121_vigia_do_banco.sql
--   (toda migration termina com vigia_aceitar('<nome>'); o pg_cron roda vigia_conferir às 9h17 UTC;
--   nenhuma é chamável pela API)
-- console_vigia_do_banco()                                → 20270121_vigia_do_banco.sql (só plataforma)
-- delivery_origem_da_requisicao()                         → 20270127_limite_por_origem_no_delivery.sql
--   (origem de rede dos cabeçalhos da requisição, para o freio da vitrine; não é chamável pela API)
-- vigia_evento_sentry(dsn, abertas, objetos) / vigia_avisar_sentry(abertas, objetos) → 20270126_vigia_avisa_sentry.sql
--   (divergência nova manda evento ao Sentry pelo pg_net, com o DSN do Vault 'vigia_sentry_dsn'; nenhuma é chamável pela API)
-- verificar_senha_admin(p_password text, p_username text)  → 20240106_rpc_verificar_senha.sql
--   (rate limit por auth_id em senha_admin_tentativas — 20260802; desde a 20270210,
--    TD043, o acerto não apaga as falhas: a janela de 1 minuto só recomeça quando vence,
--    também na autorizador_pela_senha)
-- verificar_senha_relatorio(p_usuario text, p_senha text)  → 20270425_relatorio_so_quem_tem_a_permissao.sql
--   (rodada 312, só do cadeado do Relatório: a verificar_senha_admin com o usuário, o mesmo
--    limite e a mesma tabela de tentativas, e ainda a permissão Relatórios do cadastro, lida
--    como o app calcula; responde 'liberado', 'sem_permissao' ou 'senha_incorreta', e toda
--    resposta que não libera conta falha; só authenticated)
-- login_tentativas_estado(p_chave text)                    → 20260927_login_tentativas_servidor.sql
--   (consulta o bloqueio do login antes do signInWithPassword; `anon`, porque é pré-sessão)
-- login_tentativas_falha(p_chave text)                     → 20260927_login_tentativas_servidor.sql
--   (só SOMA falha: 5 na janela de 15 min bloqueiam por 2 min; `anon`)
-- login_tentativas_sucesso()                               → 20260927_login_tentativas_servidor.sql
--   (zera o contador; SEM parâmetro de propósito, a chave sai do e-mail do JWT, e só
--    `authenticated` executa — se o `anon` pudesse zerar, o freio seria contornável — TD008)
-- custom_access_token_hook(event jsonb)                    → 20240105 + 20240108 (claim `role` no JWT)
--   (passou a injetar também tenant_id em app_metadata — 20260723)
-- limpar_reserva_mesa(mesa_numero text)                    → 20260702_rpc_limpar_reserva_mesa.sql
-- baixar_estoque(p_produto_id bigint, p_qtd numeric)       → 20260705_estoque_tabela.sql ; 20260712_estoque_alerta_minimo.sql
--   (SECURITY DEFINER com checagem de role caixa/gerente/admin)
--   RETURNS TABLE (quantidade numeric, minimo numeric) desde 20260712 — antes RETURNS void (F008)
--   Idempotente por op_id desde 20260830 (estoque_baixas_aplicadas)
--   Cria a linha de `estoque` do produto antes de descontar desde 20260919 —
--   antes, produto sem linha era vendido sem baixa nenhuma, em silêncio
--   Desde 20270216 recusa a loja bloqueada pela mensalidade (42501, "O estabelecimento
--   está bloqueado pela mensalidade."), como a baixar_estoque_subproduto e a entrada_estoque
--   Desde 20270216 (ajuste da revisão), ela e a baixar_estoque_subproduto recusam, logo depois
--   da mensalidade, a quantidade vazia, NaN, infinita ou negativa (22023, "A quantidade da baixa
--   do estoque precisa ser um número igual ou maior que zero."); a baixa zero devolve o saldo de
--   agora sem gravar e sem marcar a chave (na do produto, depois de garantir a linha)
--   Desde 20270412, ela e a baixar_estoque_subproduto gravam em `saiu` o que de fato saiu (o
--   saldo de antes menos o de depois, com a linha travada), e a chave da venda liga a baixa à venda
--   Desde 20270512 (TD085), ela, a baixar_estoque_subproduto, a entrada_estoque e a devolução
--   usam a chave (tenant_id, op_id): a chave que outro estabelecimento gravou não conflita, e a
--   recusa da 20270412 para a chave de outro estabelecimento saiu (o caso ficou impossível)
-- entrada_estoque(p_produto_id bigint, p_delta numeric, p_op_id uuid) → 20260901 ; 20270216 ; 20270512
--   (soma sem senha; desde 20270512, TD037, só gerente e admin ativos no cadastro, pela
--    gestao_ativa_no_cadastro; é a soma da importar_nota_fiscal; a tela usa a ajustar_estoque)
-- importar_nota_fiscal(p_nota jsonb, p_itens jsonb) → 20261124 ; 20270512 (desde 20270512, TD090,
--   soma o saldo na ordem do produto, a mesma da devolução do cancelamento; e confere o cadastro,
--   gestao_ativa_no_cadastro, no primeiro IF: a nota do gerente desligado é recusada inteira)
--   Desde 20270512 (ajuste da revisão), a baixar_estoque, a baixar_estoque_subproduto e a
--   entrada_estoque recusam o token sem estabelecimento no primeiro IF, com frase.
--   Voltar atrás da 20270512: supabase/ops/VOLTAR_20270512_estoque_chave_por_loja.sql (uma execução só)
-- estoque_devolver_da_venda(p_venda_id text) → 20270412 (interna: sem EXECUTE para ninguém do app;
--   devolve de cada baixa da venda só o que saiu, uma vez só, e responde o que não voltou)
-- cancelar_venda_devolvendo_estoque(p_venda_id text, p_motivo text, p_senha text) → 20270412
--   (a cancelar_venda_fechada e a devolução no mesmo passo; o app cancela por ela)
-- liberar_estoque(p_senha text) / bloquear_estoque()      → 20270211_estoque_com_autorizacao.sql
--   (TD036, terceira parte: confere cargo, cadastro ativo, permissão Estoque e mensalidade
--    pela estoque_quem_ajusta, e a senha por último pela estoque_autorizador_pela_senha, que
--    só aceita gerente ou admin com a permissão Estoque; a errada, e a de quem não tem a
--    permissão, volta como resposta e conta como falha; guarda quem liberou, nome e login,
--    por 15 minutos em estoque_liberacoes)
-- ajustar_estoque(p_produto_id bigint, p_modo text, p_quantidade numeric, p_op_id uuid) → 20270211
--   (entrada soma, saldo grava o absoluto; quantidade até 1 bilhão; só com a liberação do login no prazo
--    e quem liberou ainda ativo, gerente ou admin, no estabelecimento e com a permissão Estoque, senão GME01;
--    idempotente por op_id; trilha em estoque_ajustes; renova o prazo)
-- importar_estoque(p_itens jsonb)                          → 20270211 (a planilha, só a admin, com a trilha)
--   (desde 20270512, TD090, confere a planilha inteira antes e grava na ordem do produto)
-- ajustar_estoque_subproduto(p_subproduto_id uuid, p_modo text, p_quantidade numeric, p_op_id uuid) → 20270216
--   (a ajustar_estoque com o saldo de subproduto: a mesma liberação, os mesmos limites e a trilha em
--    estoque_ajustes com subproduto_id; a salvar_subproduto a chama quando a quantidade do cadastro muda)
-- marcar_produto_acabou(p_produto_id bigint, p_so_hoje boolean) / desmarcar_produto_acabou(p_produto_id bigint) → 20270302
--   (a cozinha avisa que acabou ou que voltou; exigem a permissão Cozinha efetiva, cadastro ativo e mensalidade
--    em dia; só gravam em produtos_em_falta)
-- cozinha_mover_rodada(p_comanda_id text, p_rodada int, p_de text, p_para text) → 20270311
--   (avança ou volta um passo de uma rodada da comanda; exige a permissão Cozinha, como a de cima, e a situação que
--    a tela viu: se outra estação mexeu antes, devolve moveu = false. Devolve sempre os itens e as rodadas como
--    estão, com a hora, para a tela trocar os dois juntos)
-- fichas_da_cozinha()                                       → 20270522 (as fichas técnicas da loja de quem chama,
--    montadas por lista do que pode sair: ingredientes, quantidades, rendimento e preparo, nunca o custo; a unidade
--    vazia vem do produto ligado; exige a permissão Cozinha, como as de cima)
-- delivery_contato_da_loja(p_slug text)                     → 20270308 (pública: anon e authenticated; devolve só
--   {"whatsapp": dígitos ou null}; slug desconhecido, loja fora da vitrine e loja sem número respondem igual)
-- comecar_pedido_agendado(p_pedido_id uuid, p_mesmo_assim boolean) → 20270420
--   (o pedido agendado do delivery vai para a cozinha: caixa, gerente ou administrador ativo no cadastro e mensalidade
--    em dia; cria a comanda e põe em preparo na mesma transação; com algo que acabou ou saiu do cardápio, devolve os
--    nomes e não começa até a pessoa confirmar; dois aparelhos juntos criam uma comanda só. É o único caminho: direto na
--    tabela, delivery_pedido_so_operacao recusa)
-- delivery_freio_do_agendado(uuid, text) → 20270420 (só o servidor, chamada pela criar_pedido_delivery: três
--   agendados em aberto por aparelho e vinte em doze horas por endereço de rede, em cada loja)
-- delivery_janelas(jsonb, integer, integer, timestamp) / delivery_abertura(jsonb, text, integer, integer, timestamptz) /
-- delivery_faixas_do_horario(jsonb) → 20270420 (só o servidor: que horários dá para agendar e quando a loja abre, do
--   mesmo config_delivery.horario que a delivery_aberto_agora lê; com a loja aberta, só o que ainda dá tempo de preparar;
--   cardapio_publico oferece e criar_pedido_delivery confere)
--   Desde a 20270502 as duas primeiras, e a delivery_aberto_agora (20260903), sabem dos dias em que a loja não abre: a
--   cardapio_publico e a criar_pedido_delivery juntam config_delivery.dias_fechados ao horário antes de chamá-las
--   (delivery_horario_com_fechados), e delivery_dia_fechado(jsonb, date) responde
-- delivery_separar_lotados(jsonb, uuid, integer, text) → 20270502 (só o servidor: com limite por horário, os cheios saem
--   de 'janelas' e vão em 'lotados'; a criar_pedido_delivery conta o mesmo dentro da fila da loja e recusa com GMV02 e o
--   detalhe 'lotado')
-- produto_acabou(bigint, uuid) / combo_acabou(uuid, uuid)   → 20270302 (só o servidor: a regra que cardapio_publico,
--   montar_grupo_escolha_delivery e criar_pedido_delivery consultam)
-- combo_indisponivel(p_combo_id uuid, p_tenant uuid)        → 20260907 ; 20270204 ; 20270307 ; 20270510
--   (só o servidor, SECURITY DEFINER e fail-closed: o combo não pode ser vendido no site. Desde a 20270510, rodada 331,
--    TD087, o combo de montar sem opção sai da venda: o combo sem nada fixo (sem principal, sem combo_produtos, sem
--    combo_subprodutos) sem nenhuma escolha obrigatória (mínimo 1 ou mais) com opção à venda agora, pela
--    montar_grupo_escolha_delivery; cardapio_publico o tira da vitrine, criar_pedido_delivery o recusa e
--    delivery_em_falta o lista no agendado. O combo com algo fixo não mudou)
-- delivery_baixas_da_venda(p_linhas jsonb)                  → 20270306 ; 20270510
--   (pura, IMMUTABLE, fechada ao app; a registrar_venda_delivery a usa: quanto cada produto e cada subproduto que controla
--    estoque sai na venda do delivery, um total por produto. Desde a 20270510, rodada 331, TD088, os outros produtos do
--    combo baixam com ou sem principal; antes, só no item com produto ou principal)
-- salvar_taxa_pagamento(p_estabelecimento uuid, p_metodo text, p_taxa numeric, p_dias int, p_vale_desde date, p_anteriores boolean) → 20270310
--   (gerente ou administrador ativo pela taxa_pagamento_quem_muda, mensalidade em dia e o estabelecimento da tela igual ao
--    do login; sem dia, vale de hoje em diante no fuso do estabelecimento; a mesma taxa de novo não vira linha, e a
--    resposta traz mudou=false e o dia desde quando ela já vale; a mesma taxa num dia depois do marcado adia a mudança,
--    salvando de novo a de antes e, no dia novo, a adiada)
-- pedir_conta(p_comanda_id text) / encerrar_pedido_de_conta(p_pedido_id uuid, p_desfecho text) → 20270312
--   (o garçom avisa o caixa de que a mesa pediu a conta; 'entregue' só de quem tem a Frente de Caixa, 'cancelado'
--    de quem tira pedidos; exigem cadastro ativo, Palm ou Frente de Caixa efetivos e mensalidade em dia; só
--    gravam em pedidos_de_conta. conta_quem_pede() e pedido_de_conta_json() são só do servidor. Desde a 20270421 o corpo
--    comum é a registrar_pedido_de_conta(uuid, text, text, text, bigint), só do servidor, que a mesa_chamar também usa)
-- mesa_publica(p_codigo text) / mesa_situacao(p_codigo text) / mesa_chamar(p_codigo text, p_motivo text) → 20270421
--   (públicas: anon e authenticated; a página do QR Code da mesa. NULL quando o código não vale, sem dizer por quê: antigo,
--    mesa excluída, desligado, sem Mesas e comandas no plano, mensalidade bloqueada. Nunca devolvem comanda, item, total,
--    nome de cliente ou de funcionário, id nem loja. mesa_chamar: caixa aberto, um aberto por mesa e motivo, que a mesa
--    renova depois de cinco minutos sem resposta, dois minutos depois de atendido, limite por origem; a conta com uma comanda vai para pedidos_de_conta, com mais de uma vira chamado das
--    que ainda não pediram, e o pedido de uma só responde pela mesa quando nenhuma falta)
-- atender_chamado_da_mesa(p_id uuid, p_vez integer)         → 20270421 (a equipe, pela conta_quem_pede)
-- salvar_qr_da_mesa(p_ligado boolean, p_categorias text[]) / previa_do_cardapio_da_mesa() / codigos_das_mesas() /
--   trocar_codigo_da_mesa(p_mesa text)                      → 20270421 (só gestão ativa no cadastro, com a mensalidade em
--   dia e, menos para desligar, Mesas e comandas no plano, pela qr_da_mesa_quem_configura)
-- cardapio_do_salao(uuid, text[]) / situacao_da_mesa(uuid, text) / comandas_da_mesa(uuid, text) / mesa_do_codigo(text) /
--   mesa_normalizada(text) / comanda_tem_item_ativo(jsonb) / mesa_qr_origem_liberada(uuid) / novo_codigo_de_mesa()
--                                                           → 20270421 (só do servidor)
-- mesa_pedir(p_codigo text, p_chave text, p_envio text, p_itens jsonb) / mesa_meus_pedidos(p_codigo text, p_chave text) → 20270501
--   (públicas: anon e authenticated; o cliente manda o pedido e acompanha só os do aparelho dele. NULL quando o código não
--    vale. O item é a referência que mesa_publica mandou, conferida de novo; nome e preço são do banco. Exigem a chave
--    aceita_pedidos ligada e o caixa aberto; até oito à espera por mesa e limite por origem, com a mesma resposta. Só a
--    mesa_pedir trava a mesa, como a pegar e a recusar da equipe; a consulta do cliente não segura ninguém)
-- pegar_pedido_da_mesa(p_id uuid, p_aparelho text) / recusar_pedido_da_mesa(p_id uuid, p_aparelho text) /
--   anotar_pedido_da_mesa(p_id uuid)                        → 20270501 (a equipe, pela conta_quem_pede: um aparelho de cada
--   vez; nenhuma grava na comanda, que é do Lançar pedido)
-- salvar_pedido_pela_mesa(p_ligado boolean)                 → 20270501 (só gestão ativa, pela qr_da_mesa_quem_configura)
-- itens_do_salao(uuid, text[]) (o corpo que era da cardapio_do_salao) / cardapio_para_pedir(uuid, text[]) /
--   item_pede_escolha(uuid, bigint, uuid) / ref_do_item(bigint, uuid) / comanda_do_pedido_da_mesa(uuid, uuid, timestamptz) /
--   travar_pedidos_da_mesa(uuid, text) / anotar_pedidos_lancados(uuid, uuid[]) / texto_do_cliente(text) /
--   impressao_do_aparelho(uuid, text) / pedidos_do_aparelho(uuid, text, text) / pedido_da_mesa_origem_liberada(uuid) /
--   pedido_da_mesa_da_equipe(uuid, text) / resposta_do_pedido_da_mesa(text, pedidos_da_mesa) → 20270501 (só do servidor)
-- jarvas_resumo_vendas(p_desde timestamptz, p_limite_produtos int) → 20260709_jarvas_resumo_vendas.sql
-- jarvas_eventos_autor_do_login() (gatilho BEFORE INSERT em jarvas_eventos: autor, login, hora e id pelo login) → 20270220
-- id_pelo_banco() (gatilho BEFORE INSERT OR UPDATE OF id em operator_logs, products e users: para quem grava pelo app, o id é
--   o próximo da sequência e o UPDATE não troca o id; o servidor grava o que mandar; nunca recusa; TD054) → 20270320
-- jarvas_eventos_sem_nome_do_cliente() (gatilho clientes_anonimizado_limpa_eventos: tira o nome do cliente anonimizado dos eventos) → 20270220
-- excluir_cliente(p_cliente_id uuid) → 20270330 (só gerente ou administrador ativo no cadastro, no estabelecimento do login e
--   com a mensalidade em dia; trava o cliente, recusa com fiado em aberto (GMK01), apaga os dados pessoais e mantém a linha)
-- cliente_tem_fiado_em_aberto(p_cliente_id uuid) → 20270330 (receita prevista ou vencida do cliente; responde só à gerência ativa, NULL para os outros)
-- clientes_exclusao_protegida() (gatilho BEFORE UPDATE em clientes; decide por current_user, sem SECURITY DEFINER de propósito) → 20270330
-- clientes_contato_so_gerencia_apaga() (gatilho AFTER UPDATE OF nome, telefone em clientes; sem SECURITY DEFINER, não lê o fiado,
--   decide quem grava pelo token; recusa GMK02 a quem não é gerência ativa deixar o cliente sem nome ou com telefone inválido) → 20270426
-- venda_e_fiado_so_de_cliente_ativo() (gatilho BEFORE INSERT OR UPDATE OF cliente_id, tenant_id em vendas e, mais status, valor e
--   tipo, em lancamentos; recusa GMK03 o cliente excluído, e o lançamento dele reaberto ou aumentado, e P0002 o de outro
--   estabelecimento, para todos; trava o cliente antes de ler) → 20270426
-- comanda_do_delivery_so_pelo_servidor() (gatilho pending_delivery_so_pelo_servidor) / login_delivery_reservado() (gatilho
--   users_login_delivery_reservado) → 20270513 (decidem por current_user, sem SECURITY DEFINER e sem EXECUTE para o app;
--   o que cada um recusa está nas notas de pending e de users, acima)
-- transferir_itens_comanda(p_origem_id, p_itens, p_destino_id, p_destino_nome, p_senha, p_aparelho, p_transferencia) → 20270521
--   (SECURITY DEFINER, só authenticated: transfere itens lançados de uma comanda para outra, aberta ou nova, num passo só, no
--   estabelecimento do login. O garçom precisa da senha de um gerente ou admin ativo, conferida por último pela
--   autorizador_pela_senha, e a errada devolve a recusa; caixa, gerente e admin, no token e no cadastro, não precisam. Leva a
--   situação da cozinha, grava a trilha em operator_logs e tira das abertas a origem sem item ativo. A mesma
--   p_transferencia de novo devolve o que já aconteceu. GMC03 item mudou, GMC07 em uso, GMC08 nome que já existe, P0002)
-- excluir_comanda_conferida(p_id, p_linhas, p_chave) → 20270521 (SECURITY DEFINER, só authenticated: a exclusão de comanda
--   feita sem internet, no reenvio da fila. Só saem as linhas que o aparelho conhecia, com a cópia no arquivo; o que entrou
--   depois continua na comanda aberta, sem o cliente de quem pagou, e o pedido de conta dele em pedidos_de_conta termina
--   (comanda_fechada). Sem item ativo saindo, nada sai: a linha cancelada só vai com a conta paga. No estabelecimento do
--   login, com a mensalidade em dia; com item ativo, só caixa, gerente e admin, GMC09. A mesma p_chave de novo não tira
--   mais nada)
-- junta_na_transferencia(jsonb, jsonb), comanda_depois_da_transferencia(pending) → 20270521 (peças delas, sem EXECUTE para ninguém)
-- numero_do_item(jsonb, numeric), linhas_ativas_da_comanda(jsonb), itens_da_comanda_baixaram(jsonb, jsonb), so_lanca_na_comanda(),
--   com_as_transferencias(jsonb, jsonb) → 20270521 (a leitura do item, a regra da trava do garçom e a marca da transferência
--   na linha; executáveis por authenticated porque o gatilho e a gravar_itens_comanda rodam com o login de quem grava)
-- cozinha_itens_da_comanda(jsonb) → 20270311 e 20270521 (os itens como a cozinha os conta, sem a marca `transferencias` e com o preço ausente como zero; sem EXECUTE)
-- gravar_itens_comanda(p_id, p_items, p_base_uids, p_total) → 20261202, 20270209 e 20270521 (SECURITY INVOKER; a lista velha não
--   desfaz cancelamento nem transferência, nem cobra a unidade cancelada de uma linha que já saiu, e a do garçom não diminui o
--   que outro aparelho somou)
-- limpar_jarvas_eventos(p_dias, p_dias_documento, p_lote) (só service role; pg_cron limpar-jarvas-eventos todo dia às 7h30 UTC; 90 dias, 1 ano para quem viu o documento) → 20270220
--   (agregação SQL de vendas 30d/top produtos para o assistente do Jarvas — TD009 etapa 2)
-- jarvas_retrato_do_negocio(p_agora timestamptz, p_limite_produtos int, p_limite_estoque int) → 20270221 e 20270428
--   (20270428: os mais vendidos com o desempate do Painel, receita, quantidade, nome e código do produto)
--   (SECURITY INVOKER, a RLS de quem chama vale: o retrato do negócio no fuso do estabelecimento e sem
--    venda cancelada, com hoje, ontem, semana e mês contra as comparações do Painel, por forma de
--    pagamento (pelo id inteiro, com quantas houve e os nomes que o estabelecimento deu), origem e hora,
--    o caixa com o esperado na gaveta, as contas vencidas e da semana (só gerência) e o estoque crítico
--    com o nome; cada parte só com a permissão da tela, lida no cadastro do login (vendas com
--    Relatórios, caixa com Frente de Caixa, contas com Financeiro, estoque com Estoque; sem ela,
--    {"sem_permissao": true}); recusa sem estabelecimento e com a mensalidade bloqueada.
--    O assistente do Jarvas e as perguntas prontas da rodada 217 leem daqui. Formato em
--    specs/jarvas-numeros-certos.md. A jarvas_resumo_vendas acima sai depois do deploy da função nova.)
-- jarvas_contar_uso(p_tenant uuid, p_dia date, p_canal text, p_pergunta text, p_tokens_*) → 20270221
--   (só service_role; soma na jarvas_contagem_de_uso; código da pergunta pronta só no menu e na sugestão)
-- limpar_jarvas_contagem_de_uso(p_dias int)                 → 20270221 (só service_role; pg_cron às 7h40 UTC)
-- jarvas_portas_do_login()                                  → 20270222 (fechada a todos, só as funções do Jarvas chamam: no
--   estabelecimento do login, o plano com o módulo jarvas, a mensalidade em dia, o cadastro ativo de admin ou gerente e a
--   permissão Jarvas efetiva, a do funcionário, senão a do cargo no estabelecimento, senão a de roles.js; devolve o limite do plano)
-- jarvas_consumir_pergunta()                                → 20261230, 20270120 e 20270222 (as portas antes de contar: a recusa
--   não gasta a pergunta e diz o motivo, sem_modulo, mensalidade, cargo ou sem_permissao, com a frase de tela em mensagem)
-- jarvas_perguntas_restantes()                              → 20270222 (só authenticated, só lê: liberado, limite, usadas,
--   restantes e motivo, do estabelecimento do login no dia de Brasília; para o painel da rodada 217)
-- jarvas_contar_uso_do_painel(p_canal text, p_pergunta text) → 20270222 (só authenticated: menu, sugestão e recusa pela
--   jarvas_contar_uso, no estabelecimento do login e no dia de Brasília, com as portas, só o código da pergunta pronta e um
--   teto de 5000 por dia em cada contador)
-- relatorio_vendas(p_inicio timestamptz, p_fim timestamptz, p_limite_produtos int, p_tz text) → 20260714_relatorio_vendas.sql,
--   20260746, 20261223 e 20270428
--   (faturamento/nº vendas/série diária/por método/top produtos por período, F011, Relatórios; SECURITY INVOKER,
--    a RLS de quem chama vale; desde a 20270428 toda lista sai com ordem fixa: os mais vendidos pela receita,
--    depois a quantidade, o nome e o código do produto, no corte e na lista; as formas de pagamento pelo total e
--    pelo id; a origem pelo total e pelo nome; rodada 310, TD078)
--
-- ── Multi-tenant ─────────────────────────────────────────────
-- tenant_atual_id()          → 20260716 ; lê app_metadata.tenant_id do JWT desde 20260725
-- is_super_admin()           → gastro_role = 'plataforma' no token (Leva 4 do Console) E, desde a 20270314, super_admin_ativo_no_cadastro(), ou a chave do servidor (o cadastro pago pelo site); sem SECURITY DEFINER, sem SET e STABLE de propósito, para o banco embuti-la nas regras; nunca NULL
-- super_admin_ativo_no_cadastro() → 20270314 ; quem chama é, agora, super-admin ativo em users; parte de is_super_admin(), que é a guarda a usar; executável também por anon, porque as regras rodam em nome de quem consulta
-- admin_ativo_no_cadastro()  → 20270304 ; quem chama é, agora, administrador ativo deste estabelecimento em users (VOLATILE de propósito); nas travas de users e de role_permissions, e desde a 20270331 nas de tenant_fiscal_config e nfce_inutilizacoes
-- gestao_ativa_no_cadastro() / caixa_ativo_no_cadastro() → 20270313 ; quem chama é, agora, gerente ou administrador (ou caixa) ativo deste estabelecimento em users (VOLATILE de propósito); nas travas de config, e desde a 20270331 nas do cardápio, de itens_fiscal, nfce_emitidas e nfce_emissao_trava, e dentro de set_contingencia_fiscal, proximo_numero_nfce e excluir_unidade_medida
-- plano_do_tenant() / tenant_tem_modulo(text) → 20260717_planos_modulos.sql
-- assinatura_ativa()         → 20260720 ; usada nas policies para bloquear tenant inadimplente
--
-- ── Pautas da Kora (ferramenta interna) ──────────────────────
-- eh_socio_pautas()          → 20260919 ; true quando o e-mail do JWT
--   termina em @pautas.local (o namespace do host pautas.<dominio>)
-- pautas_marcar_atualizacao() → 20260919 ; trigger BEFORE UPDATE que
--   mantém pautas.updated_at
--
-- ── Console da plataforma (F022) — todas SECURITY DEFINER com
--    guarda is_super_admin() e REVOKE de PUBLIC/anon ───────────
-- provisionar_tenant(text, text, text, jsonb) → 20260727 ; slug em 20260741 ;
--   cria a assinatura junto desde 20260908 ; semeia grupos_categoria e
--   unidades_medida desde 20260917  (aplicada 2026-08-02)
-- alterar_plano_tenant / alterar_mensalidade_tenant           → 20260728 / 20260801
-- alterar_layout_tenant(uuid, text)                           → 20260801
-- confirmar_pagamento_assinatura(...)                         → 20260719 e sucessoras
-- confirmar_renovacao_assinatura(uuid, numeric, text)         → 20260911 (recusa p_valor <= 0)
-- analytics_plataforma(...)                                   → 20260912  (aplicada 2026-08-02)
-- estornar_pagamento_assinatura(uuid, text, text)             → 20260913  (aplicada 2026-08-02)
-- atualizar_identidade_tenant(text, text)                     → 20260914  (aplicada 2026-08-02)
--   sem parâmetro de tenant de propósito: o alvo é sempre tenant_do_usuario_atual()
-- alternar_addon_tenant(uuid, text, boolean)                  → 20260915  (aplicada 2026-08-02)

-- =============================================================
-- ROW LEVEL SECURITY
-- Definições completas: 20240107_rls_por_role.sql, 20260701_mesas.sql,
-- 20260703_jarvas.sql, 20260705_estoque_tabela.sql, 20260724 (isolamento
-- por tenant), 20260739 (users), 20260804 (delivery).
-- Toda tabela do núcleo operacional tem, ALÉM da policy de papel abaixo,
-- a policy RESTRICTIVE <tabela>_tenant_isolation descrita no cabeçalho.
-- =============================================================
-- users                 → users_{select,insert,update,delete}_admin (só admin) ; RLS por tenant em 20260739
--                         20270304: users_{insert,update,delete}_so_admin_ativo (RESTRICTIVE): criar, mudar e excluir só com admin_ativo_no_cadastro(), porque o token do rebaixado ou desligado ainda vale; o super-admin não é barrado
-- products              → products_select_auth ; products_write_gerente_admin
--                         20270331: <tabela>_{insert,update,delete}_so_gestao_ativa (RESTRICTIVE) em products, produto_delivery, combos, combo_produtos, combo_subprodutos, subprodutos, grupos_escolha, grupo_escolha_itens, grupos_complemento, complementos, produto_grupos, grupo_subgrupos e itens_fiscal: criar, mudar e excluir só com gestao_ativa_no_cadastro(), porque o token do rebaixado ou desligado ainda vale; o super-admin não é barrado
-- pending               → pending_all_auth (qualquer logado)
-- pedidos_de_conta      → 20270312: pedidos_de_conta_select_auth (qualquer logado) + RESTRICTIVE de isolamento e da mensalidade (pedidos_de_conta_assinatura); escrita só pelas funções
--                         (desde a 20270311 o que o usuário comum grava em cozinha_rodadas é jogado fora por gatilho)
-- sales                 → sales_all_caixa_up (caixa/gerente/admin)
-- vendas                → vendas_all_caixa_up (caixa/gerente/admin), TD009 etapa 1 ; 20270405: token lido num subselect
-- venda_itens           → venda_itens_all_caixa_up (caixa/gerente/admin), TD009 etapa 1 ; 20270405: token lido num subselect
-- venda_pagamentos      → venda_pagamentos_all_caixa_up (caixa/gerente/admin), TD009 etapa 1 ; 20270405: token lido num subselect
--                         20270405 (TD059): nas três, a regra de cargo, a RESTRICTIVE de isolamento e as <tabela>_assinatura_*
--                         chamam tenant_atual_id(), assinatura_atual_ativa() e auth.jwt() dentro de um subselect
--                         (InitPlan, uma vez por consulta, e não uma vez por linha); mesmo comando, papéis e tipo.
--                         As <tabela>_sem_delete e venda_itens_sem_update, venda_pagamentos_sem_update (sempre falsas) não mudam.
-- fechamentos           → fechamentos_all_caixa_up (caixa/gerente/admin) ; gatilho fechamento_so_pela_funcao: INSERT só pela fechar_caixa (20270215)
-- caixa_movimentos      → caixa_movimentos_select_auth ; caixa_movimentos_insert_operacao (admin/gerente/caixa) ; caixa_movimentos_tenant_isolation (RESTRICTIVE) — 20260916 (F005). SEM policy de UPDATE/DELETE: razão append-only, a trilha da sangria não se apaga.
-- config                → config_select_auth ; config_write_gerente_admin ; config_write_caixa_sessao (caixa: só ponte_endereco desde 20270215; fundo_atual/caixa_aberto/sessao_aberta_em pela abrir_caixa e fechar_caixa)
--                         20270313: config_{insert,update,delete}_so_gestao_ativa (RESTRICTIVE): criar, mudar e excluir só com gestao_ativa_no_cadastro(), ou caixa_ativo_no_cadastro() na chave ponte_endereco, porque o token do rebaixado ou desligado ainda vale; o super-admin não é barrado
--                         20270522: config_select_custo_so_gerencia (RESTRICTIVE, SELECT, authenticated): fichas_tecnicas, compras, fornecedores, impostos e cmv_maximo só para quem é gestão ativa no cadastro; toda outra chave segue legível para qualquer logado
-- chave_pix             → 20270301: chave_pix_select_quem_recebe (caixa/gerente/admin) + RESTRICTIVE de isolamento; escrita só pelas funções, só do administrador
-- chave_pix_trocas      → 20270301: chave_pix_trocas_select_admin (só admin) + RESTRICTIVE de isolamento; escrita só pelas funções
-- taxas_pagamento       → 20270310: taxas_pagamento_select_gerencia (gerente/admin) + RESTRICTIVE de isolamento e taxas_pagamento_assinatura_*; escrita só pela função
-- operator_logs         → oplogs_insert_auth ; oplogs_select_gerente_admin
-- unidades_medida       → unidades_select_auth ; unidades_write_admin
-- notas_fiscais         → nf_all_gerente_admin
-- notas_fiscais_itens   → nf_itens_all_gerente_admin
-- estoque_entradas      → estoque_all_gerente_admin
--                         (as três, desde a 20270512, ajuste da revisão: <tabela>_insert/_update/_delete_so_gestao_ativa,
--                          RESTRICTIVE, com gestao_ativa_no_cadastro(); a gravação direta do gerente desligado
--                          com o token valendo não passa; a leitura não mudou)
-- itens_fiscal          → itens_fiscal_all_gerente_admin
-- subprodutos           → subprodutos_select_auth ; subprodutos_write_gerente_admin
-- combos                → combos_select_auth ; combos_write_gerente_admin
-- combo_subprodutos     → combo_subs_select_auth ; combo_subs_write_gerente_admin
-- combo_produtos        → allow_all_combo_produtos + combo_produtos_tenant_isolation (20260726)
-- locais_impressao      → impressao_select_auth ; impressao_write_admin
-- categorias_roteamento → roteamento_select_auth ; roteamento_write_admin
-- estacoes              → 20260823 (leitura auth, escrita gerência)
-- trabalhos_impressao   → 20260824 (a Ponte KORA consome com o próprio login do tenant)
-- mesas                 → mesas_select_auth ; mesas_write_gerente_admin ; mesas_{insert,update,delete}_so_gestao_ativa
--                         (20270421, RESTRICTIVE: a gestão ativa agora no cadastro, como no cardápio; excluir a mesa mata o QR Code impresso)
-- mesa_qr_config        → 20270421: mesa_qr_config_select_gerencia (gerente/admin) + RESTRICTIVE de isolamento e da mensalidade; escrita só pela função
-- mesa_qr_codigos, mesa_qr_origens → 20270421: só a RESTRICTIVE de isolamento, nenhuma regra de acesso (só as funções)
-- chamados_da_mesa      → 20270421: chamados_da_mesa_select_auth (qualquer logado, só os de menos de duas horas) + RESTRICTIVE de isolamento e da mensalidade; escrita só pelas funções
-- pedidos_da_mesa       → 20270501: pedidos_da_mesa_select_auth (qualquer logado, só os de menos de duas horas) + RESTRICTIVE de isolamento e da mensalidade; escrita só pelas funções
-- estoque               → estoque_select_auth ; estoque_{insert,update}_caixa_gerencia ; estoque_delete_gerencia
--                         (desde a 20270211 o gatilho estoque_saldo_so_pela_funcao recusa ao usuário comum mudar o saldo ou o produto da linha)
-- estoque_liberacoes    → 20270211: só a RESTRICTIVE de isolamento, nenhuma regra de acesso (só as funções)
-- estoque_ajustes       → 20270211: estoque_ajustes_select_gerencia (gerente/admin) + RESTRICTIVE de isolamento; escrita só pelas funções; desde a 20270216 também a trilha do subproduto
-- produtos_em_falta     → 20270302: produtos_em_falta_select_auth (qualquer logado) + RESTRICTIVE de isolamento; escrita só pelas funções
-- jarvas_metodo_cardapio, jarvas_importacoes_cardapio → 20270218: *_select_gerencia (gerente/admin) + RESTRICTIVE de isolamento; escrita só pelas funções
-- estoque_subprodutos   → 20260748 (mesmo desenho de estoque)
--                         (desde a 20270216 o gatilho estoque_subprodutos_saldo_so_pela_funcao recusa ao usuário comum mudar o saldo ou o subproduto da linha)
-- estoque_baixas_aplicadas → 20260830 (só as funções de baixa e de devolução escrevem; colunas saiu, venda_id e baixa_op_id em 20270412; chave (tenant_id, op_id) em 20270512)
-- grupos_categoria      → 20260732 ; isolamento por tenant em 20260743 ; grupos_categoria_{insert,update,delete}_so_gestao_ativa
--                         (RESTRICTIVE, 20270511: criar, mudar e excluir só com gestao_ativa_no_cadastro() ou o super-admin)
-- categoria_grupo       → 20260732 ; isolamento por tenant em 20260743 ; categoria_grupo_{insert,update,delete}_so_gestao_ativa
--                         (RESTRICTIVE, 20270511, a mesma guarda; a leitura continua para todo cargo)
-- role_permissions      → 20260828 (leitura auth do próprio tenant, escrita admin)
--                         20270304: role_permissions_{insert,update,delete}_so_admin_ativo (RESTRICTIVE): a mesma trava de users, porque pode_ver_clientes, estoque_quem_ajusta, estoque_autorizador_pela_senha e jarvas_quem_cadastra_cardapio, entre outras, leem a matriz
-- senha_admin_tentativas → sem policy: só a RPC verificar_senha_admin (SECURITY DEFINER) escreve
-- login_tentativas     → sem policy: só as funções login_tentativas_* (SECURITY DEFINER) escrevem (TD008, 20260927)
-- jarvas_eventos        → jarvas_eventos_insert_auth ; jarvas_eventos_select_gerencia ; RESTRICTIVE jarvas_eventos_sem_update e jarvas_eventos_sem_delete (20270220; a update_gerencia saiu)
-- jarvas_insights       → jarvas_insights_select_{operacional,estrategico} ; jarvas_insights_{insert,update}_gerencia
--                         (20270219: jarvas_registrar_alerta_estoque(text, jsonb), SECURITY DEFINER, grava os alertas imediatos de estoque para qualquer cargo do estabelecimento com a mensalidade em dia; o INSERT livre continua só da gerência. jarvas_estoque_controlado(), SECURITY INVOKER, o que controla estoque para o motor)
-- ia_uso                → sem policy de escrita: só a Edge Function do Jarvas incrementa
-- lancamentos           → lancamentos_all_gerencia ; lancamentos_insert_venda_caixa (Financeiro fase 1)
-- clientes              → clientes_select_auth ; clientes_insert_update_operacional (garcom/caixa/gerente/admin) (F010, 20260713_clientes.sql)
--                         20270330: a clientes_delete_gerencia saiu; RESTRICTIVE clientes_sem_delete (ninguém apaga a linha, excluir é excluir_cliente)
--
-- ── Plataforma ───────────────────────────────────────────────
-- tenants               → leitura do próprio tenant ; super-admin vê todos ; escrita só por RPC
-- planos / planos_modulos / addons → leitura para qualquer logado (catálogo), escrita só por RPC
-- tenant_addons         → SEM policy de escrita: só alternar_addon_tenant (20260915)
-- assinaturas           → leitura do próprio tenant (S1-3 "Minha assinatura") ; escrita só por RPC
-- assinaturas_pagamentos → idem: leitura do próprio tenant, escrita só por RPC
-- tenant_fiscal_config  → leitura/escrita do próprio tenant, papel admin (PainelFiscal)
--                         20270331: tenant_fiscal_config e nfce_inutilizacoes com <tabela>_{insert,update,delete}_so_admin_ativo (RESTRICTIVE, admin_ativo_no_cadastro())
-- tenant_certificado_fiscal → leitura da ficha pela gerência do próprio tenant ; escrita e segredos só pelas funções fiscal_* (service_role)
-- nfce_emitidas / nfce_inutilizacoes → leitura gerência do próprio tenant ; escrita pela Edge fiscal
--                         20270331: nfce_emitidas e nfce_emissao_trava com <tabela>_{insert,update,delete}_so_quem_emite_ativo (RESTRICTIVE, gestão ou caixa ativos no cadastro), porque a emissão grava com o acesso de quem está no caixa
--
-- ── Delivery (20260804 e sucessoras) ─────────────────────────
-- config_delivery / produto_delivery / grupos_complemento / complementos /
-- produto_grupos / grupo_subgrupos → leitura PÚBLICA (anon) filtrada pelo
--   slug do tenant, para o cardápio abrir sem login ; escrita só gerência
--   do próprio tenant.
--   20270502: config_delivery_{insert,update,delete}_so_gestao_ativa (RESTRICTIVE, a mesma da
--   20270331): só com gestao_ativa_no_cadastro(), porque os dias fechados que o desligado marcasse
--   com o token antigo fechariam o cardápio por meses ; o super-admin não é barrado
-- delivery_pedidos / delivery_pedido_itens → insert público (o cliente faz
--   o pedido sem conta) ; leitura e update só pelo tenant dono.
-- delivery_entregadores (20260919) → PERMISSIVE leitura p/ authenticated +
--   escrita p/ gerente/admin (gastro_role) ; RESTRICTIVE de isolamento por
--   tenant somada via AND. (Só a RESTRICTIVE, sem permissive, negaria tudo.)

-- ── Pautas da Kora (interna, fora do multi-tenant) ───────────
-- pautas_pessoas → pautas_pessoas_select_socio (leitura) ; SEM policy de
--   escrita: sócio entra/sai por SQL no painel, não por botão na tela.
-- pautas         → pautas_select_socio ; pautas_insert_socio ;
--   pautas_update_socio. SEM policy de DELETE: pauta encerrada vira
--   'finalizado' e fica no histórico.
-- Todas guardadas por public.eh_socio_pautas() — só o namespace
-- @pautas.local entra, e ele não autentica em nenhum tenant.

-- ── Realtime ──────────────────────────────────────────────────
-- Habilitado no dashboard para: pending, estoque, jarvas_insights, mesas,
-- delivery_pedidos, trabalhos_impressao ; produtos_em_falta pela 20270302 ;
-- pedidos_de_conta pela 20270312 ; chamados_da_mesa pela 20270421 ; pedidos_da_mesa pela 20270501
-- (Database → Replication → Tables)
