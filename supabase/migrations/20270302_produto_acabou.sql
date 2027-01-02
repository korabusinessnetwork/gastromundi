-- ══════════════════════════════════════════════════════════════════
-- 20270302 · Acabou: quem está na cozinha tira o prato da venda
--            (rodada 231, specs/acabou-na-cozinha.md)
--
-- O DEFEITO
-- Tirar um produto da venda era só de gerente e admin, no cadastro, longe da
-- cozinha e sem volta sozinha. Quando o prato acabava, o caixa, o garçom e o
-- cardápio online continuavam vendendo.
--
-- A CORREÇÃO
-- 1. produtos_em_falta: uma linha por aviso de "acabou", com quem avisou e a
--    hora, até quando vale e, na volta, quem disse que voltou e a hora. Tabela
--    própria, e não products.active nem coluna nova em products, porque:
--    - products.active é a chave do dono. A volta sozinha religaria um produto
--      que ele desligou de vez, e o espelho do delivery (20261213) devolveria
--      ao cardápio online um item que ele tirou da internet;
--    - em products a gerência grava direto pela RLS, e o "quem avisou" poderia
--      ser escrito pelo navegador. Aqui ninguém grava direto: só as duas
--      funções abaixo, e elas não mexem em mais nada;
--    - a lista de produtos do app não muda, então a tela publicada antes desta
--      migration continua lendo o catálogo como sempre;
--    - o tempo real leva só a linha do aviso, e não o produto inteiro a cada
--      troca de preço;
--    - o histórico (quem tirou, quem devolveu, quando) fica guardado.
-- 2. marcar_produto_acabou e desmarcar_produto_acabou: qualquer pessoa com a
--    permissão Cozinha, conferida no banco como o app lê (a do funcionário,
--    senão a do cargo neste estabelecimento, senão o padrão do cargo, que é
--    ligada nos quatro cargos, roles.js).
-- 3. "Só hoje" volta sozinho sem tarefa agendada: o aviso guarda a meia-noite
--    do dia seguinte no fuso do estabelecimento (volta_em), e quem lê compara
--    com a hora de agora. "Até eu avisar" guarda volta_em vazio.
-- 4. O cardápio online e o pedido cortam o que acabou, pela mesma resposta que
--    já davam ao produto desligado: sai da vitrine e a sacola antiga recebe
--    "<nome> acabou, tire da sacola para continuar.". A regra mora em
--    produto_acabou e combo_acabou; nas três funções grandes entram só as
--    linhas que chamam uma das duas (a lista exata está no spec, para quem
--    juntar com outra migration que redefina alguma delas).
-- 5. Tempo real: a tabela entra no gatilho do Broadcast (20261231), no canal
--    geral do estabelecimento, e na publicação do modo antigo, que é o que a
--    produção usa hoje.
--
-- products, products.active, preço e produto_delivery não são tocados.
--
-- RLS: tabela nova com leitura para quem está logado no estabelecimento e a
-- RESTRICTIVE de isolamento por tenant_atual_id(); sem policy nem GRANT de
-- escrita.
--
-- Idempotente. RODAR DEPOIS do deploy do app (a tela nova funciona sem ela, só
-- não mostra o botão).
-- ══════════════════════════════════════════════════════════════════

-- ── 1. Os avisos ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.produtos_em_falta (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid        NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) ON DELETE CASCADE,
  produto_id    bigint      NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  acabou_em     timestamptz NOT NULL DEFAULT now(),
  acabou_por    text        NOT NULL,
  acabou_por_id bigint,
  volta_em      timestamptz,
  voltou_em     timestamptz,
  voltou_por    text,
  voltou_por_id bigint
);

COMMENT ON TABLE public.produtos_em_falta IS
  'Avisos de que um produto acabou, dados pela cozinha. Vale enquanto voltou_em está vazio e volta_em está vazio ou no futuro. Escrita só por marcar_produto_acabou e desmarcar_produto_acabou.';
COMMENT ON COLUMN public.produtos_em_falta.volta_em IS
  'Só hoje: a meia-noite do dia seguinte no fuso do estabelecimento, quando o produto volta sozinho. Vazio: até alguém avisar que voltou.';
COMMENT ON COLUMN public.produtos_em_falta.voltou_por IS
  'Quem avisou que voltou. Vazio com voltou_em preenchido: voltou sozinho no dia seguinte.';

-- Um aviso aberto por produto. É também o índice que produto_acabou usa.
CREATE UNIQUE INDEX IF NOT EXISTS produtos_em_falta_um_aberto_idx
  ON public.produtos_em_falta (produto_id) WHERE voltou_em IS NULL;
CREATE INDEX IF NOT EXISTS produtos_em_falta_tenant_idx
  ON public.produtos_em_falta (tenant_id, acabou_em DESC);

ALTER TABLE public.produtos_em_falta ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.produtos_em_falta FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.produtos_em_falta TO authenticated;

-- Todos os cargos leem: é o que trava o produto nas telas de venda.
DROP POLICY IF EXISTS produtos_em_falta_select_auth ON public.produtos_em_falta;
CREATE POLICY produtos_em_falta_select_auth ON public.produtos_em_falta FOR SELECT
  USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS produtos_em_falta_tenant_isolation ON public.produtos_em_falta;
CREATE POLICY produtos_em_falta_tenant_isolation ON public.produtos_em_falta AS RESTRICTIVE FOR ALL
  USING (tenant_id = public.tenant_atual_id())
  WITH CHECK (tenant_id = public.tenant_atual_id());

-- A mesma trava das outras tabelas que apontam para products (20270208).
DROP TRIGGER IF EXISTS produtos_em_falta_mesmo_estabelecimento ON public.produtos_em_falta;
CREATE TRIGGER produtos_em_falta_mesmo_estabelecimento
  BEFORE INSERT OR UPDATE OF produto_id, tenant_id ON public.produtos_em_falta
  FOR EACH ROW EXECUTE FUNCTION public.referencia_do_mesmo_estabelecimento('produto_id', 'products');

-- ── 2. Tempo real ──────────────────────────────────────────────────
-- Canal geral do estabelecimento (gm:<tenant>): a leitura da tabela também é
-- de todos os cargos.
DROP TRIGGER IF EXISTS gm_transmitir ON public.produtos_em_falta;
CREATE TRIGGER gm_transmitir AFTER INSERT OR UPDATE OR DELETE ON public.produtos_em_falta
  FOR EACH ROW EXECUTE FUNCTION public.gm_transmitir_mudanca();

DO $pub$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
     WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'produtos_em_falta'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.produtos_em_falta;
  END IF;
END;
$pub$;

-- ── 3. A regra: o produto acabou? ──────────────────────────────────
-- O único lugar do banco que decide. O estabelecimento vem de quem chama (a
-- vitrine é anônima), e as duas só são executadas pelas funções do servidor.
CREATE OR REPLACE FUNCTION public.produto_acabou(p_produto_id bigint, p_tenant uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.produtos_em_falta f
     WHERE f.produto_id = p_produto_id
       AND f.tenant_id = p_tenant
       AND f.voltou_em IS NULL
       AND (f.volta_em IS NULL OR f.volta_em > now())
  );
$$;

COMMENT ON FUNCTION public.produto_acabou(bigint, uuid) IS
  'A cozinha avisou que o produto acabou e o aviso ainda vale (até a meia-noite do estabelecimento, ou até alguém avisar que voltou).';

REVOKE ALL ON FUNCTION public.produto_acabou(bigint, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- O combo leva um produto que acabou: o principal ou qualquer um dos que já vêm
-- nele, como combo_indisponivel faz com o produto desligado. O que o cliente
-- escolhe nos grupos não entra aqui: a opção é que sai (montar_grupo_escolha_delivery).
CREATE OR REPLACE FUNCTION public.combo_acabou(p_combo_id uuid, p_tenant uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.combos c
     WHERE c.id = p_combo_id
       AND c.tenant_id = p_tenant
       AND (
         public.produto_acabou(c.item_principal_id, p_tenant)
         OR EXISTS (
              SELECT 1
                FROM public.combo_produtos cp
               WHERE cp.combo_id = c.id
                 AND public.produto_acabou(cp.produto_id, p_tenant)
            )
       )
  );
$$;

COMMENT ON FUNCTION public.combo_acabou(uuid, uuid) IS
  'O combo leva um produto que acabou (o principal ou um dos que já vêm nele).';

REVOKE ALL ON FUNCTION public.combo_acabou(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- ── 4. Quem pode avisar ────────────────────────────────────────────
-- Devolve o cadastro de quem está avisando, ou recusa. Só as duas funções
-- abaixo chamam.
CREATE OR REPLACE FUNCTION public.cozinha_quem_avisa(OUT id bigint, OUT nome text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant uuid := public.tenant_atual_id();
  v_cargo  text;
  v_pessoa jsonb;
  v_matriz jsonb;
  v_pode   boolean;
BEGIN
  -- O cadastro do login neste estabelecimento, ativo e com um cargo do
  -- estabelecimento: o funcionário desligado, com o token ainda valendo, não
  -- passa.
  IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') IN ('garcom', 'caixa', 'gerente', 'admin') THEN
    SELECT u.id, COALESCE(NULLIF(btrim(u.name), ''), u.username), u.role, u.permissions
      INTO id, nome, v_cargo, v_pessoa
      FROM public.users u
     WHERE u.auth_id = auth.uid()
       AND u.tenant_id = v_tenant
       AND u.active IS TRUE
       AND u.role IN ('garcom', 'caixa', 'gerente', 'admin')
     ORDER BY u.id
     LIMIT 1;
  END IF;
  IF id IS NULL THEN
    RAISE EXCEPTION 'Seu usuário não pode avisar que um produto acabou.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- A permissão Cozinha, como o app lê (mesclarPermissoes): a do funcionário,
  -- quando a chave existe; senão a do cargo neste estabelecimento; senão o
  -- padrão do cargo, que é ligada nos quatro (roles.js).
  SELECT r.permissions INTO v_matriz
    FROM public.role_permissions r
   WHERE r.tenant_id = v_tenant
     AND r.role = v_cargo;
  IF jsonb_typeof(v_pessoa) = 'object' AND v_pessoa ? 'cozinha' THEN
    v_pode := v_pessoa ->> 'cozinha' = 'true';
  ELSIF jsonb_typeof(v_matriz) = 'object' AND v_matriz ? 'cozinha' THEN
    v_pode := v_matriz ->> 'cozinha' = 'true';
  ELSE
    v_pode := true;
  END IF;
  IF v_pode IS NOT TRUE THEN
    RAISE EXCEPTION 'Seu usuário não tem a permissão Cozinha. O dono pode liberar em Configurações, Usuários.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- A função roda como dono, e a regra da mensalidade das tabelas não vale
  -- aqui. A frase e o código são os que o app reconhece.
  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.cozinha_quem_avisa() FROM PUBLIC, anon, authenticated, service_role;

-- ── 5. Acabou ──────────────────────────────────────────────────────
-- Devolve o aviso que ficou valendo, no formato da leitura da tabela. Avisar de
-- novo do mesmo jeito não muda nada (continua quem avisou primeiro); avisar com
-- outro prazo fecha o aviso anterior e abre um novo, e os dois ficam no
-- histórico.
CREATE OR REPLACE FUNCTION public.marcar_produto_acabou(p_produto_id bigint, p_so_hoje boolean)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant uuid := public.tenant_atual_id();
  v_quem   record;
  v_fuso   text;
  v_volta  timestamptz;
  v_aviso  public.produtos_em_falta;
BEGIN
  SELECT q.id, q.nome INTO v_quem FROM public.cozinha_quem_avisa() q;

  IF p_so_hoje IS NULL THEN
    RAISE EXCEPTION 'Escolha se acabou só hoje ou até você avisar.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- A função roda como dono: o recorte do estabelecimento é explícito. A linha
  -- do produto fica travada para dois aparelhos não abrirem dois avisos.
  PERFORM 1
    FROM public.products p
   WHERE p.id = p_produto_id
     AND p.tenant_id = v_tenant
     FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Este produto não foi encontrado no estabelecimento. Atualize a tela e tente de novo.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- A meia-noite do dia seguinte no fuso do estabelecimento, o mesmo do
  -- número do pedido do delivery e do "hoje" do app.
  IF p_so_hoje THEN
    SELECT cd.fuso INTO v_fuso FROM public.config_delivery cd WHERE cd.tenant_id = v_tenant;
    v_fuso  := public.fuso_valido(v_fuso);
    v_volta := (timezone(v_fuso, now())::date + 1)::timestamp AT TIME ZONE v_fuso;
  END IF;

  -- O aviso de um dia que já passou: o produto já tinha voltado sozinho.
  UPDATE public.produtos_em_falta f
     SET voltou_em = f.volta_em
   WHERE f.produto_id = p_produto_id
     AND f.tenant_id = v_tenant
     AND f.voltou_em IS NULL
     AND f.volta_em <= now();

  SELECT f.* INTO v_aviso
    FROM public.produtos_em_falta f
   WHERE f.produto_id = p_produto_id
     AND f.tenant_id = v_tenant
     AND f.voltou_em IS NULL;

  IF v_aviso.id IS NOT NULL AND (v_aviso.volta_em IS NULL) IS DISTINCT FROM (v_volta IS NULL) THEN
    UPDATE public.produtos_em_falta f
       SET voltou_em = now(), voltou_por = v_quem.nome, voltou_por_id = v_quem.id
     WHERE f.id = v_aviso.id;
    v_aviso := NULL;
  END IF;

  IF v_aviso.id IS NULL THEN
    INSERT INTO public.produtos_em_falta (tenant_id, produto_id, acabou_por, acabou_por_id, volta_em)
    VALUES (v_tenant, p_produto_id, v_quem.nome, v_quem.id, v_volta)
    RETURNING * INTO v_aviso;
  END IF;

  RETURN jsonb_build_object(
    'id',         v_aviso.id,
    'produto_id', v_aviso.produto_id,
    'acabou_em',  v_aviso.acabou_em,
    'acabou_por', v_aviso.acabou_por,
    'volta_em',   v_aviso.volta_em,
    'voltou_em',  v_aviso.voltou_em
  );
END;
$$;

COMMENT ON FUNCTION public.marcar_produto_acabou(bigint, boolean) IS
  'A cozinha avisa que o produto acabou: só hoje (volta sozinho na meia-noite do estabelecimento) ou até avisar. Exige a permissão Cozinha.';

REVOKE ALL ON FUNCTION public.marcar_produto_acabou(bigint, boolean) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.marcar_produto_acabou(bigint, boolean) TO authenticated;

-- ── 6. Voltou ──────────────────────────────────────────────────────
-- Fecha o aviso com quem disse que voltou. Sem aviso aberto (outro aparelho já
-- desfez, ou voltou sozinho) responde do mesmo jeito: o produto está à venda.
CREATE OR REPLACE FUNCTION public.desmarcar_produto_acabou(p_produto_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant uuid := public.tenant_atual_id();
  v_quem   record;
BEGIN
  SELECT q.id, q.nome INTO v_quem FROM public.cozinha_quem_avisa() q;

  PERFORM 1
    FROM public.products p
   WHERE p.id = p_produto_id
     AND p.tenant_id = v_tenant
     FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Este produto não foi encontrado no estabelecimento. Atualize a tela e tente de novo.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- O aviso vencido fecha na hora em que venceu e sem nome: voltou sozinho.
  UPDATE public.produtos_em_falta f
     SET voltou_em     = CASE WHEN f.volta_em <= now() THEN f.volta_em ELSE now() END,
         voltou_por    = CASE WHEN f.volta_em <= now() THEN NULL ELSE v_quem.nome END,
         voltou_por_id = CASE WHEN f.volta_em <= now() THEN NULL ELSE v_quem.id END
   WHERE f.produto_id = p_produto_id
     AND f.tenant_id = v_tenant
     AND f.voltou_em IS NULL;

  RETURN jsonb_build_object('produto_id', p_produto_id, 'voltou', true);
END;
$$;

COMMENT ON FUNCTION public.desmarcar_produto_acabou(bigint) IS
  'A cozinha avisa que o produto voltou. Exige a permissão Cozinha.';

REVOKE ALL ON FUNCTION public.desmarcar_produto_acabou(bigint) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.desmarcar_produto_acabou(bigint) TO authenticated;

-- ── 7. As opções do cardápio online ────────────────────────────────
-- Vem de 20270204 (a última definição). Entram só as duas linhas com
-- produto_acabou, uma em cada consulta de opções.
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
      AND NOT public.produto_acabou(pr.id, p_tenant)
      AND pr.category = v_grupo.categoria
      AND NOT public.categoria_interna(pr.category)
      AND NOT EXISTS (
            SELECT 1 FROM public.produto_delivery pd
            WHERE pd.produto_id = pr.id
              AND pd.tenant_id  = p_tenant
              AND NOT COALESCE(pd.disponivel, false)
          );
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
      AND COALESCE(gei.ativo, true)
      AND pr.active
      AND NOT public.produto_acabou(pr.id, p_tenant)
      AND NOT EXISTS (
            SELECT 1 FROM public.produto_delivery pd
            WHERE pd.produto_id = pr.id
              AND pd.tenant_id  = p_tenant
              AND NOT COALESCE(pd.disponivel, false)
          );
  END IF;

  v_itens := COALESCE(v_itens, '[]'::jsonb);

  IF jsonb_array_length(v_itens) = 0 AND COALESCE(v_grupo.minimo, 0) = 0 THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'id',    v_grupo.id,
    'nome',  v_grupo.nome,
    'min',   v_grupo.minimo,
    'max',   v_grupo.maximo,
    'regra', v_regra,
    'itens', v_itens,
    'subgrupos', '[]'::jsonb
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.montar_grupo_escolha_delivery(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- ── 8. O cardápio online ───────────────────────────────────────────
-- Vem de 20270207 (a última definição). Entram só duas linhas: produto_acabou
-- nos produtos e combo_acabou nos combos.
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
  v_recebe boolean;
  v_result jsonb;
BEGIN
  IF v_tenant IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_cfg FROM public.config_delivery WHERE tenant_id = v_tenant;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_recebe := public.assinatura_ativa(v_tenant) IS TRUE;

  SELECT jsonb_build_object(
    'aberto',            public.delivery_aberto_agora(
                           v_cfg.horario, v_cfg.aberto, v_cfg.fuso),
    'recebe_pedidos',    v_recebe,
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
          AND NOT public.produto_acabou(p.id, v_tenant)
          AND pd.disponivel
          AND NOT public.categoria_interna(p.category)
          AND COALESCE(p.price, 0) > 0
        OFFSET 0
      ) sub
    ), '[]'::jsonb),
    'combos', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'combo_id', cb.id,
        'nome',     cb.nome,
        'preco',    cb.preco_total,
        'inclui',   COALESCE((
          SELECT jsonb_agg(jsonb_build_object('nome', x.nome, 'qtd', x.qtd)
                           ORDER BY x.ordem, x.nome)
          FROM (
            SELECT 0 AS ordem, pp.name AS nome, 1 AS qtd
            FROM public.products pp
            WHERE pp.id = cb.item_principal_id AND pp.tenant_id = v_tenant
            UNION ALL
            SELECT 1, pp.name, cp.quantidade
            FROM public.combo_produtos cp
            JOIN public.products pp
              ON pp.id = cp.produto_id AND pp.tenant_id = v_tenant
            WHERE cp.combo_id = cb.id
            UNION ALL
            SELECT 2, s.nome, cs.quantidade
            FROM public.combo_subprodutos cs
            JOIN public.subprodutos s
              ON s.id = cs.subproduto_id AND s.tenant_id = v_tenant
            WHERE cs.combo_id = cb.id
          ) x
        ), '[]'::jsonb),
        'grupos',   COALESCE((
          SELECT jsonb_agg(g_json ORDER BY g_ordem, g_nome)
          FROM (
            SELECT public.montar_grupo_escolha_delivery(ge.id, v_tenant) AS g_json,
                   ge.ordem AS g_ordem, ge.nome AS g_nome
            FROM public.grupos_escolha ge
            WHERE ge.combo_id = cb.id AND ge.tenant_id = v_tenant
          ) gc
          WHERE g_json IS NOT NULL
        ), '[]'::jsonb)
      ) ORDER BY cb.nome)
      FROM public.combos cb
      WHERE cb.tenant_id = v_tenant AND cb.ativo
        AND NOT public.combo_indisponivel(cb.id, v_tenant)
        AND NOT public.combo_acabou(cb.id, v_tenant)
        AND COALESCE(cb.preco_total, 0) > 0
    ), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.cardapio_publico(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cardapio_publico(text) TO anon, authenticated;

-- ── 9. O pedido do cardápio online ─────────────────────────────────
-- Vem de 20270207 (a última definição). Entram só quatro linhas: combo_acabou
-- no combo, e produto_acabou no produto, na opção de lista e na opção de
-- categoria. A sacola montada antes do aviso recebe os recados que já existiam.
CREATE OR REPLACE FUNCTION public.criar_pedido_delivery(p_slug text, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $$
DECLARE
  v_tenant     uuid := public.delivery_tenant_por_slug(p_slug);
  -- Tetos. Linhas e unidades são os mesmos dos gatilhos de 20260905, que
  -- só agem no INSERT, depois dos laços; aqui eles chegam antes.
  c_teto_linhas  CONSTANT integer := 100;
  c_teto_item    CONSTANT integer := 500;
  c_teto_opcoes  CONSTANT integer := 100;
  -- Porções de UMA opção. Não é regra de cardápio (essa é o máximo do
  -- grupo, conferido adiante): é só a trava contra número absurdo, o mesmo
  -- teto do item, e a vitrine para o "+" da opção nele.
  c_teto_porcoes CONSTANT integer := 500;
  c_uuid       CONSTANT text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_cfg        public.config_delivery;
  v_item       jsonb;
  v_prod       public.products;
  v_combo      public.combos;
  -- Dono das escolhas do item: o produto OU o combo (o outro fica NULL).
  v_dono_prod  bigint;
  v_dono_combo uuid;
  v_nome       text;
  v_preco_base numeric;
  v_preco_unit numeric;
  v_qtd        integer;
  v_comp_ids   uuid[];
  -- As opções escolhidas DESTE item, já normalizadas: id (texto) → quantas.
  -- A lista crua aceita as duas formas, o id solto de sempre e
  -- { "id": ..., "qtd": n }, porque o navegador guarda o app em cache.
  v_opcoes     jsonb;
  -- A lista de escolhas como veio (já conferida na forma) e a lista que o
  -- servidor cobrou, normalizada, que é o que fica gravado no item.
  v_compl      jsonb;
  v_lista      jsonb;
  v_opcao_ruim boolean;
  v_maior_qtd  integer;
  v_comp_soma  numeric;
  v_comp_nomes text;
  v_comp_validos integer;
  v_grupo_ids  uuid[];
  v_grp        record;
  v_grp_qtd    integer;
  v_esc_ids    uuid[];
  v_cat_ids    bigint[];
  v_esc_soma   numeric;
  v_esc_nomes  text;
  v_esc_validos integer;
  v_ge         record;
  v_ge_preco   numeric;
  v_ge_qtd     integer;
  v_escolhas   text;
  v_linhas     jsonb := '[]'::jsonb;
  v_subtotal   numeric := 0;
  v_taxa_res   jsonb;
  v_taxa       numeric;
  v_lat        numeric;
  v_lng        numeric;
  v_km         numeric;
  v_motivo     text;
  v_forma      text;
  v_cartao_tipo text;
  v_endereco   text;
  v_retirada   boolean;
  v_dispositivo uuid;
  v_dispositivo_hash text;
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

  -- Antes de tudo, e antes da recusa do horário (20270201).
  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RAISE EXCEPTION 'Este estabelecimento não está recebendo pedidos pelo cardápio online agora.'
      USING ERRCODE = 'GMV01';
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

  -- Crédito ou débito (C1). Só vale para cartão; nas outras formas é
  -- ignorado. Sem o campo (vitrine antiga em cache) grava NULL: o painel
  -- lida com o pedido sem o tipo, e recusar derrubaria o pedido de quem só
  -- está com a tela velha aberta.
  IF v_forma = 'cartao' THEN
    v_cartao_tipo := NULLIF(lower(btrim(COALESCE(p_payload -> 'pagamento' ->> 'cartao_tipo', ''))), '');
    IF v_cartao_tipo IS NOT NULL AND v_cartao_tipo NOT IN ('credito', 'debito') THEN
      RAISE EXCEPTION 'Escolha se o cartão é de crédito ou de débito.';
    END IF;
  END IF;

  BEGIN
    v_dispositivo := NULLIF(btrim(COALESCE(p_payload ->> 'dispositivo_id', '')), '')::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    v_dispositivo := NULL;
  END;
  -- Só a impressão por estabelecimento vai para o pedido (20270207): o id
  -- cru não é gravado, e a impressão desta loja não serve em outra.
  v_dispositivo_hash := public.delivery_dispositivo_hash(v_dispositivo, v_tenant);

  v_telefone := regexp_replace(COALESCE(p_payload -> 'cliente' ->> 'telefone', ''), '\D', '', 'g');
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

  -- IS DISTINCT FROM: sem a lista, `<> 'array'` dava NULL e o pedido
  -- seguia vazio.
  IF jsonb_typeof(p_payload -> 'itens') IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_payload -> 'itens') = 0 THEN
    RAISE EXCEPTION 'Pedido sem itens.';
  END IF;
  IF jsonb_array_length(p_payload -> 'itens') > c_teto_linhas THEN
    RAISE EXCEPTION 'Pedido com itens demais (máximo % linhas).', c_teto_linhas;
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_payload -> 'itens')
  LOOP
    v_comp_soma := 0;
    v_comp_nomes := NULL;
    v_comp_ids := NULL;
    v_opcoes := '{}'::jsonb;
    v_lista := '[]'::jsonb;
    v_esc_ids := NULL;
    v_cat_ids := NULL;
    v_esc_soma := 0;
    v_esc_nomes := NULL;
    v_escolhas := NULL;
    v_grupo_ids := NULL;
    v_dono_prod := NULL;
    v_dono_combo := NULL;

    -- ── O item: produto ou combo, sempre deste estabelecimento ─────
    -- O id só é convertido quando tem a forma certa: texto qualquer viraria
    -- erro de conversão, e o cliente leria o recado genérico.
    IF v_item ? 'combo_id' AND NULLIF(v_item->>'combo_id','') IS NOT NULL THEN
      SELECT * INTO v_combo
      FROM public.combos
      WHERE id = CASE WHEN btrim(v_item->>'combo_id') ~ c_uuid
                      THEN btrim(v_item->>'combo_id')::uuid END
        AND tenant_id = v_tenant;
      -- Combo desativado responde como o que não existe: o nome só sai na
      -- recusa de combo que está ativo (e que por isso esteve na vitrine).
      IF NOT FOUND OR NOT v_combo.ativo THEN
        RAISE EXCEPTION 'Um item da sacola não está mais no cardápio. Tire da sacola para continuar.';
      END IF;
      IF public.combo_indisponivel(v_combo.id, v_tenant)
         OR public.combo_acabou(v_combo.id, v_tenant)
         OR COALESCE(v_combo.preco_total, 0) <= 0 THEN
        RAISE EXCEPTION '% acabou, tire da sacola para continuar.', v_combo.nome;
      END IF;
      v_dono_combo := v_combo.id;
      v_nome := v_combo.nome;
      v_preco_base := COALESCE(v_combo.preco_total, 0);
    ELSE
      SELECT * INTO v_prod
      FROM public.products
      WHERE id = CASE WHEN btrim(COALESCE(v_item->>'produto_id', '')) ~ '^[0-9]{1,18}$'
                      THEN btrim(v_item->>'produto_id')::bigint END
        AND tenant_id = v_tenant;
      -- O id do produto é sequencial. Dizer o nome de qualquer id deixaria
      -- um visitante listar pelo slug o cadastro inteiro da loja (insumo,
      -- produto que nunca foi ao delivery). O nome só sai na recusa do
      -- produto publicado no delivery (tem linha em produto_delivery) e que
      -- não é de categoria interna; o resto lê o recado genérico.
      IF NOT FOUND
         OR NOT EXISTS (
              SELECT 1 FROM public.produto_delivery pd
              WHERE pd.produto_id = v_prod.id AND pd.tenant_id = v_tenant
            )
         OR public.categoria_interna(v_prod.category) THEN
        RAISE EXCEPTION 'Um item da sacola não está mais no cardápio. Tire da sacola para continuar.';
      END IF;
      IF NOT v_prod.active
         OR public.produto_acabou(v_prod.id, v_tenant)
         OR NOT EXISTS (
              SELECT 1 FROM public.produto_delivery pd
              WHERE pd.produto_id = v_prod.id AND pd.tenant_id = v_tenant AND pd.disponivel
            )
         OR COALESCE(v_prod.price, 0) <= 0 THEN
        RAISE EXCEPTION '% acabou, tire da sacola para continuar.', v_prod.name;
      END IF;
      v_dono_prod := v_prod.id;
      v_nome := v_prod.name;
      v_preco_base := v_prod.price;

      v_grupo_ids := ARRAY(
        SELECT grupo_id FROM public.grupos_do_produto(v_prod.id, v_tenant)
      );
    END IF;

    -- ── Quantidade do item, com teto antes de qualquer conta ───────
    v_qtd := public.delivery_qtd_do_payload(v_item -> 'qtd');
    IF v_qtd IS NULL THEN
      RAISE EXCEPTION 'A quantidade de % não é um número. Revise o item na sacola.', v_nome;
    END IF;
    IF v_qtd > c_teto_item THEN
      RAISE EXCEPTION 'Quantidade de % acima do permitido (máximo %).', v_nome, c_teto_item;
    END IF;

    -- ── As escolhas, conferidas, canonizadas e limitadas ───────────
    -- Ausente ou null é a lista vazia. Fora isso, a FORMA é conferida antes
    -- de tudo (20270207): uma lista, e cada entrada é o id solto (uma
    -- porção) ou { "id": ..., "qtd": n }, sem nenhuma outra chave. Texto,
    -- objeto ou chave extra eram gravados crus e engordavam o banco.
    v_compl := v_item -> 'complementos';
    IF v_compl IS NULL OR jsonb_typeof(v_compl) = 'null' THEN
      v_compl := '[]'::jsonb;
    END IF;
    IF jsonb_typeof(v_compl) <> 'array' THEN
      RAISE EXCEPTION 'Uma das escolhas de % não está mais disponível. Revise o item na sacola.', v_nome;
    END IF;
    IF jsonb_array_length(v_compl) > c_teto_opcoes THEN
      RAISE EXCEPTION 'Escolhas demais em %. Revise o item na sacola.', v_nome;
    END IF;
    IF NOT public.delivery_complementos_forma_ok(v_compl) THEN
      RAISE EXCEPTION 'Uma das escolhas de % não está mais disponível. Revise o item na sacola.', v_nome;
    END IF;

    IF jsonb_array_length(v_compl) > 0 THEN
      -- O id é canonizado ANTES de agrupar (uuid em minúsculas, cat: sem
      -- zeros à esquerda): "cat:09402" e "cat:9402" são a mesma opção e se
      -- somam aqui, antes do teto de porções, do máximo do grupo e do
      -- preço. Id repetido SOMA.
      WITH entradas AS (
        SELECT public.delivery_opcao_canonica(
                 CASE WHEN jsonb_typeof(e) = 'object' THEN e->>'id'
                      ELSE e #>> '{}' END) AS id,
               CASE WHEN jsonb_typeof(e) = 'object'
                      THEN public.delivery_qtd_do_payload(e -> 'qtd')
                    ELSE 1 END AS q
        FROM jsonb_array_elements(v_compl) e
      ), por_id AS (
        SELECT id, sum(q)::int AS qtd, bool_or(q IS NULL OR id IS NULL) AS ruim
        FROM entradas
        GROUP BY id
      )
      SELECT COALESCE(jsonb_object_agg(id, qtd) FILTER (WHERE id IS NOT NULL), '{}'::jsonb),
             COALESCE(bool_or(ruim), false),
             COALESCE(max(qtd), 0)
      INTO v_opcoes, v_opcao_ruim, v_maior_qtd
      FROM por_id;

      IF v_opcao_ruim THEN
        RAISE EXCEPTION 'Uma das escolhas de % não está mais disponível. Revise o item na sacola.', v_nome;
      END IF;
      IF v_maior_qtd > c_teto_porcoes THEN
        RAISE EXCEPTION 'Em %, cada opção pode ir no máximo % vezes.', v_nome, c_teto_porcoes;
      END IF;

      SELECT array_agg(DISTINCT substring(k from 5)::bigint) INTO v_cat_ids
      FROM jsonb_object_keys(v_opcoes) k
      WHERE k LIKE 'cat:%';

      SELECT array_agg(DISTINCT k::uuid) INTO v_comp_ids
      FROM jsonb_object_keys(v_opcoes) k
      WHERE k NOT LIKE 'cat:%';

      -- O que fica gravado no item: a lista que o servidor cobra, uma
      -- entrada por opção, com a quantidade somada. Toda opção daqui passa
      -- pela validação abaixo, ou o pedido inteiro é recusado.
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', k, 'qtd', v::int) ORDER BY k), '[]'::jsonb)
        INTO v_lista
      FROM jsonb_each_text(v_opcoes) AS o(k, v);
    END IF;

    -- Os uuids que são opção de grupo de escolha DESTE produto ou DESTE
    -- combo saem da lista de complementos: são outro modelo, com outra
    -- validação e outra conta.
    IF v_comp_ids IS NOT NULL THEN
      SELECT array_agg(DISTINCT gei.id) INTO v_esc_ids
      FROM public.grupo_escolha_itens gei
      JOIN public.grupos_escolha ge
        ON ge.id = gei.grupo_id AND ge.tenant_id = v_tenant
      WHERE gei.id = ANY(v_comp_ids)
        AND gei.tenant_id = v_tenant
        AND (ge.produto_id = v_dono_prod OR ge.combo_id = v_dono_combo);

      IF v_esc_ids IS NOT NULL THEN
        SELECT array_agg(c) INTO v_comp_ids
        FROM unnest(v_comp_ids) c
        WHERE NOT (c = ANY(v_esc_ids));
      END IF;
    END IF;

    -- ── Complementos do delivery (só produto tem; no combo, v_grupo_ids
    -- é vazio e qualquer id que sobrou é recusado) ───────────────────
    IF v_comp_ids IS NOT NULL THEN
      SELECT count(DISTINCT c.id) INTO v_comp_validos
      FROM public.complementos c
      WHERE c.id = ANY(v_comp_ids)
        AND c.tenant_id = v_tenant
        AND c.disponivel
        AND c.grupo_id = ANY(v_grupo_ids);
      IF v_comp_validos <> COALESCE(array_length(v_comp_ids, 1), 0) THEN
        RAISE EXCEPTION 'Uma das escolhas de % não está mais disponível. Revise o item na sacola.', v_nome;
      END IF;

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
      -- max_escolhas = 0 é "sem limite".
      IF v_grp.max_escolhas IS NOT NULL AND v_grp.max_escolhas > 0
         AND v_grp_qtd > v_grp.max_escolhas THEN
        RAISE EXCEPTION 'No máximo % opção(ões) em "%".',
          v_grp.max_escolhas, v_grp.nome;
      END IF;
    END LOOP;

    -- ── Grupos de escolha (produto ou combo) ───────────────────────
    -- Toda opção tem de ser viva, de um grupo DESTE dono, e não pausada no
    -- delivery: o mesmo filtro de montar_grupo_escolha_delivery, que é o
    -- que a vitrine ofereceu.
    IF v_esc_ids IS NOT NULL THEN
      SELECT count(*) INTO v_esc_validos
      FROM public.grupo_escolha_itens gei
      JOIN public.grupos_escolha ge
        ON ge.id = gei.grupo_id AND ge.tenant_id = v_tenant
      JOIN public.products pr
        ON pr.id = gei.produto_id AND pr.tenant_id = v_tenant
      WHERE gei.id = ANY(v_esc_ids)
        AND gei.tenant_id = v_tenant
        AND (ge.produto_id = v_dono_prod OR ge.combo_id = v_dono_combo)
        AND COALESCE(gei.ativo, true)
        AND pr.active
        AND NOT public.produto_acabou(pr.id, v_tenant)
        AND NOT EXISTS (
              SELECT 1 FROM public.produto_delivery pd
              WHERE pd.produto_id = pr.id
                AND pd.tenant_id  = v_tenant
                AND NOT COALESCE(pd.disponivel, false)
            );
      IF v_esc_validos <> COALESCE(array_length(v_esc_ids, 1), 0) THEN
        RAISE EXCEPTION 'Uma das escolhas de % não está mais disponível. Revise o item na sacola.', v_nome;
      END IF;
    END IF;

    -- A opção de categoria também é conferida: produto ativo, da categoria
    -- de um grupo deste dono, que não é de sistema nem está pausado. Antes
    -- ela era só ignorada quando não casava, e a opção pausada sumia do
    -- pedido sem ninguém saber.
    IF v_cat_ids IS NOT NULL THEN
      SELECT count(DISTINCT pr.id) INTO v_esc_validos
      FROM public.products pr
      WHERE pr.tenant_id = v_tenant
        AND pr.id = ANY(v_cat_ids)
        AND pr.active
        AND NOT public.produto_acabou(pr.id, v_tenant)
        AND NOT public.categoria_interna(pr.category)
        AND EXISTS (
              SELECT 1 FROM public.grupos_escolha ge
              WHERE ge.tenant_id = v_tenant
                AND ge.origem = 'categoria'
                AND ge.categoria = pr.category
                AND (ge.produto_id = v_dono_prod OR ge.combo_id = v_dono_combo)
            )
        AND NOT EXISTS (
              SELECT 1 FROM public.produto_delivery pd
              WHERE pd.produto_id = pr.id
                AND pd.tenant_id  = v_tenant
                AND NOT COALESCE(pd.disponivel, false)
            );
      IF v_esc_validos <> COALESCE(array_length(v_cat_ids, 1), 0) THEN
        RAISE EXCEPTION 'Uma das escolhas de % não está mais disponível. Revise o item na sacola.', v_nome;
      END IF;
    END IF;

    -- Cada grupo cobra pela SUA regra; grupos diferentes se somam. A regra
    -- desconhecida vira 'soma', como montar_grupo_escolha_delivery mostra.
    FOR v_ge IN
      SELECT ge.id, ge.nome, ge.minimo, ge.maximo, ge.origem, ge.categoria,
             CASE WHEN ge.regra_preco IN ('soma', 'maior', 'media')
                    THEN ge.regra_preco ELSE 'soma' END AS regra
      FROM public.grupos_escolha ge
      WHERE ge.tenant_id = v_tenant
        AND (ge.produto_id = v_dono_prod OR ge.combo_id = v_dono_combo)
      ORDER BY ge.ordem, ge.nome
    LOOP
      -- 1. Quantas porções, antes de qualquer conta de preço.
      IF v_ge.origem = 'categoria' THEN
        SELECT COALESCE(sum(public.qtd_da_opcao(v_opcoes, 'cat:' || pr.id)), 0)
          INTO v_ge_qtd
        FROM public.products pr
        WHERE pr.tenant_id = v_tenant
          AND pr.category = v_ge.categoria
          AND pr.id = ANY(COALESCE(v_cat_ids, ARRAY[]::bigint[]));
      ELSE
        SELECT COALESCE(sum(public.qtd_da_opcao(v_opcoes, gei.id::text)), 0)
          INTO v_ge_qtd
        FROM public.grupo_escolha_itens gei
        WHERE gei.grupo_id = v_ge.id
          AND gei.tenant_id = v_tenant
          AND gei.id = ANY(COALESCE(v_esc_ids, ARRAY[]::uuid[]));
      END IF;

      -- 2. Mínimo e máximo. Grupo obrigatório sem nenhuma opção para
      -- escolher é o item indisponível, que é o que a vitrine mostra.
      IF v_ge_qtd < COALESCE(v_ge.minimo, 0) THEN
        IF jsonb_array_length(COALESCE(
             public.montar_grupo_escolha_delivery(v_ge.id, v_tenant) -> 'itens',
             '[]'::jsonb)) = 0 THEN
          RAISE EXCEPTION '% acabou, tire da sacola para continuar.', v_nome;
        END IF;
        RAISE EXCEPTION 'Escolha ao menos % opção(ões) em "%".',
          v_ge.minimo, v_ge.nome;
      END IF;
      -- maximo = 0 é "sem limite", igual ao resto do sistema.
      IF v_ge.maximo IS NOT NULL AND v_ge.maximo > 0 AND v_ge_qtd > v_ge.maximo THEN
        RAISE EXCEPTION 'No máximo % opção(ões) em "%".', v_ge.maximo, v_ge.nome;
      END IF;

      -- 3. Preço e nomes, pela quantidade e sem montar lista: 'soma' é o
      -- preço vezes as porções, 'maior' é o preço da mais cara entre as
      -- escolhidas, 'media' é a média ponderada pelas porções. É o mesmo
      -- valor (e a mesma escala) de preco_grupo_escolha_delivery com o
      -- preço repetido pela quantidade, e o mesmo de precoDoGrupo no JS.
      -- Antes a lista era montada com generate_series, e o custo crescia
      -- com as porções; agora um "cento" com 50 e 50 é uma conta de duas
      -- linhas. A quantidade já passou pelo teto e pelo máximo do grupo.
      IF v_ge_qtd > 0 THEN
        IF v_ge.origem = 'categoria' THEN
          WITH escolhidas AS (
            SELECT pr.name AS nome,
                   CASE WHEN v_ge.regra = 'soma' THEN 0
                        ELSE COALESCE(pr.price, 0) END AS preco,
                   public.qtd_da_opcao(v_opcoes, 'cat:' || pr.id) AS q
            FROM public.products pr
            WHERE pr.tenant_id = v_tenant
              AND pr.category = v_ge.categoria
              AND pr.id = ANY(COALESCE(v_cat_ids, ARRAY[]::bigint[]))
          )
          SELECT CASE v_ge.regra
                   WHEN 'maior' THEN max(e.preco)
                   WHEN 'media' THEN sum(e.preco * e.q) / sum(e.q)
                   ELSE sum(e.preco * e.q)
                 END,
                 string_agg(
                   CASE WHEN e.q > 1 THEN e.q || 'x ' || e.nome ELSE e.nome END,
                   ', ' ORDER BY e.nome)
          INTO v_ge_preco, v_esc_nomes
          FROM escolhidas e;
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
                   public.qtd_da_opcao(v_opcoes, gei.id::text) AS q,
                   gei.ordem AS ordem
            FROM public.grupo_escolha_itens gei
            JOIN public.products pr
              ON pr.id = gei.produto_id AND pr.tenant_id = v_tenant
            WHERE gei.grupo_id = v_ge.id
              AND gei.tenant_id = v_tenant
              AND gei.id = ANY(COALESCE(v_esc_ids, ARRAY[]::uuid[]))
          )
          SELECT CASE v_ge.regra
                   WHEN 'maior' THEN max(e.preco)
                   WHEN 'media' THEN sum(e.preco * e.q) / sum(e.q)
                   ELSE sum(e.preco * e.q)
                 END,
                 string_agg(
                   CASE WHEN e.q > 1 THEN e.q || 'x ' || e.nome ELSE e.nome END,
                   ', ' ORDER BY e.ordem, e.nome)
          INTO v_ge_preco, v_esc_nomes
          FROM escolhidas e;
        END IF;

        v_esc_soma := COALESCE(v_esc_soma, 0) + COALESCE(v_ge_preco, 0);
        -- "Borda: Catupiry": o nome do grupo na frente, para a cozinha e o
        -- painel saberem o que cada escolha responde.
        v_escolhas := concat_ws(', ', v_escolhas, v_ge.nome || ': ' || v_esc_nomes);
      END IF;
    END LOOP;

    v_preco_unit := v_preco_base + COALESCE(v_comp_soma, 0) + COALESCE(v_esc_soma, 0);
    v_subtotal := v_subtotal + v_preco_unit * v_qtd;

    -- O texto do que foi escolhido (C2): complementos primeiro, depois os
    -- grupos de escolha. É o mesmo na via da cozinha e no item gravado.
    v_escolhas := NULLIF(concat_ws(', ', v_comp_nomes, v_escolhas), '');
    v_obs_txt := NULLIF(concat_ws(' · ', v_escolhas, NULLIF(btrim(v_item->>'obs'), '')), '');

    v_pending_items := v_pending_items || jsonb_build_object(
      'id',    COALESCE(v_dono_prod::text, v_dono_combo::text),
      'name',  v_nome,
      'price', v_preco_unit,
      'qty',   v_qtd,
      'obs',   CASE WHEN v_obs_txt IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(v_obs_txt) END,
      -- O carimbo que faz a via de produção sair sozinha (20261209). Todos
      -- os itens do pedido levam o MESMO instante: é um lançamento só.
      'launched_at', v_agora
    );

    v_linhas := v_linhas || jsonb_build_object(
      'produto_id', v_dono_prod,
      'combo_id',   v_dono_combo,
      'escolhas',   v_escolhas,
      'complementos', v_lista
    );
  END LOOP;

  IF v_subtotal < COALESCE(v_cfg.pedido_minimo, 0) THEN
    RAISE EXCEPTION 'Pedido abaixo do mínimo de %.', public.texto_reais(v_cfg.pedido_minimo);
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

    -- Fora do globo não é coordenada (e um número gigante não vai para a
    -- conta nem para o pedido). Sete casas é cerca de um centímetro.
    IF v_lat IS NOT NULL
       AND (v_lat NOT BETWEEN -90 AND 90 OR v_lng NOT BETWEEN -180 AND 180) THEN
      v_lat := NULL;
      v_lng := NULL;
    END IF;
    IF v_lat IS NOT NULL THEN
      v_lat := round(v_lat, 7);
      v_lng := round(v_lng, 7);
      -- O rastro para o dono conferir a taxa: a distância em linha reta
      -- até a origem do estabelecimento, quando ela está configurada.
      BEGIN
        v_km := round(public.delivery_distancia_km(v_cfg.origem_lat, v_cfg.origem_lng, v_lat, v_lng), 2);
      EXCEPTION WHEN OTHERS THEN
        v_km := NULL;
      END;
    END IF;

    -- O CEP entra como está; vazio, a taxa resolve pelo bairro, que agora
    -- é comparado sem acento (texto_comparavel, dentro da função da taxa).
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

  -- A fila do freio da loja antes de calcular o número. Achado da revisão de
  -- segurança: com a fila só no gatilho do INSERT, quem esperava nela já
  -- trazia um número velho, colidia, voltava para a fila e, com uns 12
  -- pedidos honestos no mesmo instante numa loja, alguns esgotavam as 8
  -- tentativas. Aqui, fora do bloco de cada tentativa, a trava dura até o
  -- fim da transação e o máximo é lido com os pedidos anteriores já
  -- gravados. O gatilho pega a mesma trava de novo (é reentrante) e continua
  -- valendo para os outros caminhos de INSERT. Nenhuma escrita acontece
  -- antes deste ponto, então a fila não cruza com outra trava.
  PERFORM pg_advisory_xact_lock(hashtextextended('delivery_freio:' || v_tenant::text, 0));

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
        tipo_entrega, dispositivo_hash, cartao_tipo,
        entrega_lat, entrega_lng, entrega_km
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
        -- Na retirada não há maquininha a levar: a vitrine nova nem pergunta,
        -- e a antiga em cache ainda pode mandar true.
        COALESCE((p_payload -> 'pagamento' ->> 'levar_maquininha')::boolean, false) AND NOT v_retirada,
        -- ACEITE AUTOMÁTICO: com a chave ligada o pedido já nasce aceito,
        -- na mesma transação, sem janela em que esteja 'recebido'.
        CASE WHEN COALESCE(v_cfg.aceite_automatico, false)
               THEN 'em_preparo' ELSE 'recebido' END,
        v_pending_id,
        CASE WHEN v_retirada THEN 'retirada' ELSE 'entrega' END,
        v_dispositivo_hash,
        v_cartao_tipo,
        v_lat, v_lng, v_km
      ) RETURNING * INTO v_pedido;

      -- Cadastro do cliente: nasce aqui (a vitrine é anônima), com o
      -- tenant EXPLÍCITO, casado pelo telefone. Cadastro existente não é
      -- sobrescrito; a data de nascimento só entra quando está vazia.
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

  -- Os três arrays andam juntos pela posição: o que o cliente mandou (a
  -- observação), o espelho (nome, preço, quantidade) e o que o servidor
  -- conferiu (produto ou combo, o texto das escolhas e a lista cobrada).
  INSERT INTO public.delivery_pedido_itens (
    tenant_id, pedido_id, produto_id, combo_id, nome, qtd, preco_unit, complementos, obs,
    escolhas_texto
  )
  SELECT
    v_tenant, v_pedido.id,
    (ln->>'produto_id')::bigint,
    (ln->>'combo_id')::uuid,
    COALESCE(pi->>'name', 'Item'),
    (pi->>'qty')::int,
    (pi->>'price')::numeric,
    COALESCE(ln->'complementos', '[]'::jsonb),
    NULLIF(btrim(orig->>'obs'), ''),
    ln->>'escolhas'
  FROM jsonb_array_elements(p_payload -> 'itens') WITH ORDINALITY AS a(orig, o1)
  JOIN jsonb_array_elements(v_pending_items)      WITH ORDINALITY AS b(pi,   o2)
    ON o1 = o2
  JOIN jsonb_array_elements(v_linhas)             WITH ORDINALITY AS c(ln,   o3)
    ON o1 = o3;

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
      CASE v_forma WHEN 'dinheiro' THEN 'Dinheiro'
                   WHEN 'pix' THEN 'Pix'
                   ELSE 'Cartão' || CASE v_cartao_tipo
                                      WHEN 'credito' THEN ' de crédito'
                                      WHEN 'debito'  THEN ' de débito'
                                      ELSE '' END
      END
      || CASE WHEN NOT v_retirada
                   AND COALESCE((p_payload -> 'pagamento' ->> 'levar_maquininha')::boolean, false)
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

REVOKE ALL ON FUNCTION public.criar_pedido_delivery(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.criar_pedido_delivery(text, jsonb) TO anon, authenticated, service_role;

-- ── Conferência ───────────────────────────────────────────────────
-- Nada aqui escreve em tabela. Comentário fica de fora da busca no texto das
-- funções.
DO $conf$
DECLARE
  v_grupo    text;
  v_cardapio text;
  v_pedido   text;
BEGIN
  SELECT regexp_replace(pg_get_functiondef('public.montar_grupo_escolha_delivery(uuid, uuid)'::regprocedure), '--.*', '', 'gn')
    INTO v_grupo;
  SELECT regexp_replace(pg_get_functiondef('public.cardapio_publico(text)'::regprocedure), '--.*', '', 'gn')
    INTO v_cardapio;
  SELECT regexp_replace(pg_get_functiondef('public.criar_pedido_delivery(text, jsonb)'::regprocedure), '--.*', '', 'gn')
    INTO v_pedido;

  IF position('NOT public.produto_acabou(pr.id, p_tenant)' in v_grupo) = 0
     OR position('NOT public.produto_acabou(p.id, v_tenant)' in v_cardapio) = 0
     OR position('NOT public.combo_acabou(cb.id, v_tenant)' in v_cardapio) = 0
     OR position('OFFSET 0' in v_cardapio) = 0
     OR position('OR public.produto_acabou(v_prod.id, v_tenant)' in v_pedido) = 0
     OR position('OR public.combo_acabou(v_combo.id, v_tenant)' in v_pedido) = 0 THEN
    RAISE EXCEPTION 'O cardápio online ou o pedido ainda vende o que acabou.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'produtos_em_falta'
       AND policyname = 'produtos_em_falta_tenant_isolation' AND permissive = 'RESTRICTIVE'
  ) OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.produtos_em_falta'::regclass) THEN
    RAISE EXCEPTION 'produtos_em_falta ficou sem o isolamento por estabelecimento.';
  END IF;
  IF has_table_privilege('authenticated', 'public.produtos_em_falta', 'INSERT, UPDATE, DELETE')
     OR has_table_privilege('anon', 'public.produtos_em_falta', 'SELECT, INSERT, UPDATE, DELETE') THEN
    RAISE EXCEPTION 'produtos_em_falta ficou aberta para gravação direta ou para visitante.';
  END IF;

  IF has_function_privilege('anon', 'public.marcar_produto_acabou(bigint, boolean)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.desmarcar_produto_acabou(bigint)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.produto_acabou(bigint, uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.combo_acabou(uuid, uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.cozinha_quem_avisa()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Uma função do Acabou ficou aberta para quem não devia.';
  END IF;
  IF NOT has_function_privilege('anon', 'public.cardapio_publico(text)', 'EXECUTE')
     OR NOT has_function_privilege('anon', 'public.criar_pedido_delivery(text, jsonb)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.montar_grupo_escolha_delivery(uuid, uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'As permissões do cardápio online mudaram.';
  END IF;
END
$conf$;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270302_produto_acabou');
