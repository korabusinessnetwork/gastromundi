-- ══════════════════════════════════════════════════════════════════
-- 20270218 · O Jarvas cadastra o cardápio a partir de um PDF. Rodada 218.
--
-- O PEDIDO DO DONO
-- A pessoa manda o PDF do cardápio para o Jarvas; ele entende o cardápio e
-- cadastra os produtos que não têm nada igual nem parecido já cadastrado; os
-- iguais e parecidos ele resolve com a pessoa, um a um, com botões; e lembra
-- o jeito de cadastrar de cada estabelecimento.
--
-- O QUE ESTA MIGRATION FAZ
-- A leitura e a comparação são do app (regras puras com teste, em
-- src/features/importacao/regras). O banco faz o que precisa ser garantido:
--   1. jarvas_metodo_cardapio: o jeito de cadastrar de cada estabelecimento
--      (categorias pelas seções do PDF ou pelas que já existem, o destino de
--      cada seção, e tamanhos como um produto por tamanho ou com a escolha do
--      tamanho). Uma linha por estabelecimento; só a função grava.
--   2. jarvas_importacoes_cardapio: o registro de cada importação (quem, o
--      arquivo, os produtos criados, o antes e o depois de cada atualizado, e
--      até quando dá para desfazer). Sem ele, não há como desfazer. Só as
--      funções gravam.
--   3. jarvas_quem_cadastra_cardapio(): quem pode, conferido no banco e não
--      só na tela. Admin ou gerente pelo token E pelo cadastro do login neste
--      estabelecimento, ativo; as permissões Jarvas e Cadastro de produtos
--      como o app lê (mesclarPermissoes: a da pessoa quando a chave existe,
--      senão a do cargo neste estabelecimento, senão o padrão do cargo, ligado
--      para admin e gerente); o plano com os módulos jarvas e cardapio (o
--      mesmo módulo da tela de Produtos); a mensalidade em dia. Só as outras
--      funções chamam.
--   4. jarvas_acesso_cardapio(): a mesma conferência em forma de resposta,
--      para a função de borda da leitura pelo Jarvas recusar antes de gastar
--      uma pergunta paga.
--   5. jarvas_salvar_metodo_cardapio(p_metodo): guarda o jeito de cadastrar,
--      só com as chaves conhecidas.
--   6. jarvas_importar_cardapio(...): grava a importação inteira numa
--      transação (os novos, as atualizações de preço e categoria, o religar
--      do desligado, os grupos de tamanho) e o registro. Uma importação por
--      vez no estabelecimento (trava da transação). Qualquer linha errada
--      recusa tudo. A chave que o aparelho manda por importação faz o
--      "Tentar de novo" devolver a importação já feita, sem cadastrar duas
--      vezes; se ela já foi desfeita, recusa e pede o PDF de novo.
--   7. jarvas_desfazer_importacao_cardapio(p_id): desfaz pelo registro,
--      dentro do prazo (24 horas), uma vez só. O produto criado que ninguém
--      usou é apagado; o que já foi usado (vendido, também como a escolha de
--      um tamanho ou como produto de um combo na composição da venda, numa
--      comanda aberta, do mesmo jeito, num pedido do delivery, com entrada ou
--      contagem de estoque, pela nota ou pela tela de Estoque, numa nota, num
--      combo ou como opção de outro produto) fica cadastrado e desligado,
--      para não perder o histórico nem o saldo; e a opção do grupo
--      de um produto que ficou fica junto. O atualizado volta ao preço, à
--      categoria e ao ligado de antes só se ninguém mudou depois da
--      importação; se mudou, fica como está.
--
-- TAMANHOS COM A ESCOLHA
-- No sistema, cada opção de um grupo de escolha é um produto do cardápio
-- (20261128). "Um produto com a escolha do tamanho" cria o produto principal
-- com o menor preço e o grupo "Tamanho" (escolher um, regra Somar tudo), com
-- cada tamanho como opção e o acréscimo dele sobre o menor. O preço do
-- principal nunca é zero: o cadastro de produtos pede preço maior que zero e
-- o delivery não publica preço zero (20260918).
--
-- Idempotente: CREATE TABLE IF NOT EXISTS, CREATE OR REPLACE, DROP POLICY IF
-- EXISTS. RODAR MANUALMENTE no SQL Editor, depois do deploy do app e da
-- publicação da função jarvas-ler-cardapio (specs/jarvas-cadastra-cardapio.md).
-- ══════════════════════════════════════════════════════════════════

-- ── 1. O jeito de cadastrar de cada estabelecimento ────────────────
CREATE TABLE IF NOT EXISTS public.jarvas_metodo_cardapio (
  tenant_id      uuid        PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  metodo         jsonb       NOT NULL DEFAULT '{}'::jsonb,
  atualizado_por text        NOT NULL,
  atualizado_em  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT jarvas_metodo_cardapio_objeto CHECK (jsonb_typeof(metodo) = 'object' AND octet_length(metodo::text) <= 32768)
);

ALTER TABLE public.jarvas_metodo_cardapio ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.jarvas_metodo_cardapio FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.jarvas_metodo_cardapio TO authenticated;

DROP POLICY IF EXISTS jarvas_metodo_cardapio_select_gerencia ON public.jarvas_metodo_cardapio;
CREATE POLICY jarvas_metodo_cardapio_select_gerencia ON public.jarvas_metodo_cardapio FOR SELECT
  USING ((auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('gerente', 'admin'));

DROP POLICY IF EXISTS jarvas_metodo_cardapio_tenant_isolation ON public.jarvas_metodo_cardapio;
CREATE POLICY jarvas_metodo_cardapio_tenant_isolation ON public.jarvas_metodo_cardapio AS RESTRICTIVE FOR ALL
  USING (tenant_id = public.tenant_atual_id())
  WITH CHECK (tenant_id = public.tenant_atual_id());

COMMENT ON TABLE public.jarvas_metodo_cardapio IS
  'Jeito de cadastrar o cardápio de cada estabelecimento, que o Jarvas pergunta na primeira importação (20270218). Só jarvas_salvar_metodo_cardapio grava; gerente e admin leem.';

-- ── 2. O registro das importações ─────────────────────────────────
-- criados sem chave estrangeira de propósito: o registro fica quando o
-- produto é excluído, e o desfazer conta o que já não existia.
CREATE TABLE IF NOT EXISTS public.jarvas_importacoes_cardapio (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          uuid        NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  arquivo            text        NOT NULL DEFAULT '',
  feita_por          text        NOT NULL,
  feita_por_auth     uuid        NOT NULL,
  criados            bigint[]    NOT NULL DEFAULT '{}',
  atualizados        jsonb       NOT NULL DEFAULT '[]'::jsonb,
  grupos             integer     NOT NULL DEFAULT 0,
  feita_em           timestamptz NOT NULL DEFAULT now(),
  desfazer_ate       timestamptz NOT NULL,
  desfeita_em        timestamptz,
  desfeita_por       text,
  resultado_desfazer jsonb,
  chave              uuid,
  CONSTRAINT jarvas_importacoes_cardapio_atualizados_lista CHECK (jsonb_typeof(atualizados) = 'array')
);

-- A chave que o aparelho gera para cada importação (ajuste 1 da revisão): a
-- mesma chave de novo devolve a importação que já existe. Por estabelecimento.
ALTER TABLE public.jarvas_importacoes_cardapio ADD COLUMN IF NOT EXISTS chave uuid;
CREATE UNIQUE INDEX IF NOT EXISTS jarvas_importacoes_cardapio_chave_idx
  ON public.jarvas_importacoes_cardapio (tenant_id, chave) WHERE chave IS NOT NULL;

CREATE INDEX IF NOT EXISTS jarvas_importacoes_cardapio_tenant_idx ON public.jarvas_importacoes_cardapio (tenant_id, feita_em DESC);

ALTER TABLE public.jarvas_importacoes_cardapio ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.jarvas_importacoes_cardapio FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.jarvas_importacoes_cardapio TO authenticated;

DROP POLICY IF EXISTS jarvas_importacoes_cardapio_select_gerencia ON public.jarvas_importacoes_cardapio;
CREATE POLICY jarvas_importacoes_cardapio_select_gerencia ON public.jarvas_importacoes_cardapio FOR SELECT
  USING ((auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('gerente', 'admin'));

DROP POLICY IF EXISTS jarvas_importacoes_cardapio_tenant_isolation ON public.jarvas_importacoes_cardapio;
CREATE POLICY jarvas_importacoes_cardapio_tenant_isolation ON public.jarvas_importacoes_cardapio AS RESTRICTIVE FOR ALL
  USING (tenant_id = public.tenant_atual_id())
  WITH CHECK (tenant_id = public.tenant_atual_id());

COMMENT ON TABLE public.jarvas_importacoes_cardapio IS
  'Registro de cada importação de cardápio pelo Jarvas (20270218): quem, o arquivo, os produtos criados, o antes e o depois dos atualizados e o prazo para desfazer. Só jarvas_importar_cardapio e jarvas_desfazer_importacao_cardapio gravam; gerente e admin leem.';

-- ── 3. Quem cadastra ──────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.jarvas_quem_cadastra_cardapio()
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_tenant  uuid := public.tenant_atual_id();
  v_usuario text;
  v_cargo   text;
  v_pessoa  jsonb;
  v_matriz  jsonb;
  v_pode    boolean;
BEGIN
  IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') NOT IN ('admin', 'gerente') THEN
    RAISE EXCEPTION 'Só o administrador ou o gerente cadastram o cardápio pelo Jarvas.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- O cadastro do login neste estabelecimento, ativo e com um desses cargos:
  -- o funcionário desligado ou rebaixado, com o token ainda valendo, não passa.
  SELECT u.username, u.role, u.permissions
    INTO v_usuario, v_cargo, v_pessoa
    FROM public.users u
   WHERE u.auth_id = auth.uid()
     AND u.tenant_id = v_tenant
     AND u.active IS TRUE
     AND u.role IN ('admin', 'gerente')
   ORDER BY u.id
   LIMIT 1;
  IF v_usuario IS NULL THEN
    RAISE EXCEPTION 'Só o administrador ou o gerente cadastram o cardápio pelo Jarvas.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- A permissão Jarvas, como o app lê (mesclarPermissoes): a do funcionário,
  -- quando a chave existe; senão a do cargo neste estabelecimento; senão o
  -- padrão do cargo (roles.js: ligada para admin e gerente).
  SELECT r.permissions INTO v_matriz
    FROM public.role_permissions r
   WHERE r.tenant_id = v_tenant
     AND r.role = v_cargo;
  IF jsonb_typeof(v_pessoa) = 'object' AND v_pessoa ? 'jarvas' THEN
    v_pode := v_pessoa ->> 'jarvas' = 'true';
  ELSIF jsonb_typeof(v_matriz) = 'object' AND v_matriz ? 'jarvas' THEN
    v_pode := v_matriz ->> 'jarvas' = 'true';
  ELSE
    v_pode := v_cargo IN ('admin', 'gerente');
  END IF;
  IF v_pode IS NOT TRUE THEN
    RAISE EXCEPTION 'Seu usuário não tem a permissão Jarvas. O administrador libera em Configurações, Usuários.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- A permissão Cadastro de produtos, lida do mesmo jeito: é a que abre a
  -- tela de Produtos, e o Jarvas cria produtos e muda preço e categoria.
  IF jsonb_typeof(v_pessoa) = 'object' AND v_pessoa ? 'produtos' THEN
    v_pode := v_pessoa ->> 'produtos' = 'true';
  ELSIF jsonb_typeof(v_matriz) = 'object' AND v_matriz ? 'produtos' THEN
    v_pode := v_matriz ->> 'produtos' = 'true';
  ELSE
    v_pode := v_cargo IN ('admin', 'gerente');
  END IF;
  IF v_pode IS NOT TRUE THEN
    RAISE EXCEPTION 'Seu usuário não tem a permissão Cadastro de produtos. O administrador libera em Configurações, Usuários.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF public.tenant_tem_modulo(v_tenant, 'jarvas') IS NOT TRUE THEN
    RAISE EXCEPTION 'O plano do estabelecimento não inclui o Jarvas.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF public.tenant_tem_modulo(v_tenant, 'cardapio') IS NOT TRUE THEN
    RAISE EXCEPTION 'O plano do estabelecimento não inclui o cadastro de produtos.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN v_usuario;
END;
$$;

-- Só as funções do cadastro de cardápio chamam (elas rodam como dono).
REVOKE ALL ON FUNCTION public.jarvas_quem_cadastra_cardapio() FROM PUBLIC, anon, authenticated, service_role;

-- ── 4. A conferência em forma de resposta ─────────────────────────
CREATE OR REPLACE FUNCTION public.jarvas_acesso_cardapio()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
BEGIN
  PERFORM public.jarvas_quem_cadastra_cardapio();
  RETURN jsonb_build_object('permitido', true);
EXCEPTION WHEN insufficient_privilege THEN
  RETURN jsonb_build_object('permitido', false, 'mensagem', SQLERRM);
END;
$$;

REVOKE ALL ON FUNCTION public.jarvas_acesso_cardapio() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.jarvas_acesso_cardapio() TO authenticated;

-- ── 5. Guardar o jeito de cadastrar ───────────────────────────────
CREATE OR REPLACE FUNCTION public.jarvas_salvar_metodo_cardapio(p_metodo jsonb)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_tenant  uuid := public.tenant_atual_id();
  v_usuario text;
  v_metodo  jsonb := '{}'::jsonb;
  v_secoes  jsonb := '{}'::jsonb;
  v_chave   text;
  v_valor   jsonb;
  v_texto   text;
BEGIN
  v_usuario := public.jarvas_quem_cadastra_cardapio();

  IF jsonb_typeof(p_metodo) IS DISTINCT FROM 'object'
     OR EXISTS (SELECT 1 FROM jsonb_object_keys(p_metodo) k WHERE k NOT IN ('categorias', 'tamanhos', 'secoes')) THEN
    RAISE EXCEPTION 'O jeito de cadastrar veio num formato que o sistema não entende.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF p_metodo ? 'categorias' THEN
    IF jsonb_typeof(p_metodo -> 'categorias') IS DISTINCT FROM 'string'
       OR (p_metodo ->> 'categorias') NOT IN ('secoes', 'existentes') THEN
      RAISE EXCEPTION 'O jeito de cadastrar veio num formato que o sistema não entende.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_metodo := v_metodo || jsonb_build_object('categorias', p_metodo ->> 'categorias');
  END IF;

  IF p_metodo ? 'tamanhos' THEN
    IF jsonb_typeof(p_metodo -> 'tamanhos') IS DISTINCT FROM 'string'
       OR (p_metodo ->> 'tamanhos') NOT IN ('um_por_tamanho', 'com_opcoes') THEN
      RAISE EXCEPTION 'O jeito de cadastrar veio num formato que o sistema não entende.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_metodo := v_metodo || jsonb_build_object('tamanhos', p_metodo ->> 'tamanhos');
  END IF;

  -- O destino de cada seção do PDF: chave da seção (até 80 letras) para uma
  -- categoria (até 40 letras, o limite do cadastro), no máximo 200.
  IF p_metodo ? 'secoes' THEN
    IF jsonb_typeof(p_metodo -> 'secoes') IS DISTINCT FROM 'object'
       OR (SELECT count(*) FROM jsonb_object_keys(p_metodo -> 'secoes')) > 200 THEN
      RAISE EXCEPTION 'O jeito de cadastrar veio num formato que o sistema não entende.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    FOR v_chave, v_valor IN SELECT e.key, e.value FROM jsonb_each(p_metodo -> 'secoes') AS e LOOP
      v_texto := CASE WHEN jsonb_typeof(v_valor) = 'string' THEN btrim(v_valor #>> '{}') END;
      IF char_length(v_chave) NOT BETWEEN 1 AND 80
         OR v_texto IS NULL OR char_length(v_texto) NOT BETWEEN 1 AND 40 THEN
        RAISE EXCEPTION 'O jeito de cadastrar veio num formato que o sistema não entende.'
          USING ERRCODE = 'invalid_parameter_value';
      END IF;
      v_secoes := v_secoes || jsonb_build_object(v_chave, v_texto);
    END LOOP;
  END IF;
  v_metodo := v_metodo || jsonb_build_object('secoes', v_secoes);

  INSERT INTO public.jarvas_metodo_cardapio (tenant_id, metodo, atualizado_por, atualizado_em)
  VALUES (v_tenant, v_metodo, v_usuario, now())
  ON CONFLICT (tenant_id) DO UPDATE
     SET metodo = EXCLUDED.metodo,
         atualizado_por = EXCLUDED.atualizado_por,
         atualizado_em = EXCLUDED.atualizado_em;

  RETURN v_metodo;
END;
$$;

REVOKE ALL ON FUNCTION public.jarvas_salvar_metodo_cardapio(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.jarvas_salvar_metodo_cardapio(jsonb) TO authenticated;

-- ── 6. Importar ───────────────────────────────────────────────────
-- p_criar:     [{ "nome", "preco" (número), "categoria" }]
-- p_atualizar: [{ "id" (número), "preco" (número), "categoria",
--                 "religar" (verdadeiro para ligar o produto desligado) }]; o
--              nome do que já existe fica como está.
-- p_grupos:    [{ "produto_indice" (posição em p_criar), "nome",
--                 "opcoes": [{ "indice" (posição em p_criar) ou "id" (produto
--                 já cadastrado), "acrescimo" (número) }] }]
-- p_chave:     a chave que o aparelho gera para esta importação. Se ela já
--              foi gravada neste estabelecimento, a função devolve a
--              importação que existe e não grava nada (o "Tentar de novo"
--              depois de a conexão cair com a gravação já feita); se essa
--              importação já foi desfeita, recusa com no_data_found.
-- Os limites são os do importador do app (planilha.js): 5000 linhas, nome
-- até 80 letras, categoria até 40, preço maior que zero e até um milhão.
-- A assinatura de quatro parâmetros da primeira versão sai: com a de cinco,
-- uma chamada sem a chave ficaria ambígua.
DROP FUNCTION IF EXISTS public.jarvas_importar_cardapio(text, jsonb, jsonb, jsonb);

CREATE OR REPLACE FUNCTION public.jarvas_importar_cardapio(p_arquivo text, p_criar jsonb, p_atualizar jsonb, p_grupos jsonb, p_chave uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_tenant     uuid := public.tenant_atual_id();
  v_usuario    text;
  v_criar      jsonb := COALESCE(p_criar, '[]'::jsonb);
  v_atualizar  jsonb := COALESCE(p_atualizar, '[]'::jsonb);
  v_grupos     jsonb := COALESCE(p_grupos, '[]'::jsonb);
  v_item       jsonb;
  v_opcao      jsonb;
  v_nome       text;
  v_categoria  text;
  v_preco      numeric;
  v_id         bigint;
  v_atual      record;
  v_ids        bigint[] := '{}';
  v_vistos     bigint[] := '{}';
  v_mudancas   jsonb := '[]'::jsonb;
  v_indice     integer;
  v_pai        bigint;
  v_grupo      uuid;
  v_nome_grupo text;
  v_opcao_id   bigint;
  v_acrescimo  numeric;
  v_ordem      integer;
  v_qtd_grupos integer := 0;
  v_registro   uuid;
  v_religar    boolean;
  v_ja_feita   public.jarvas_importacoes_cardapio%ROWTYPE;
BEGIN
  v_usuario := public.jarvas_quem_cadastra_cardapio();

  IF jsonb_typeof(v_criar) IS DISTINCT FROM 'array' OR jsonb_typeof(v_atualizar) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'A lista de produtos veio num formato que o sistema não entende.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF jsonb_typeof(v_grupos) IS DISTINCT FROM 'array' OR jsonb_array_length(v_grupos) > 1000 THEN
    RAISE EXCEPTION 'Um grupo de tamanhos veio num formato que o sistema não entende.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF jsonb_array_length(v_criar) + jsonb_array_length(v_atualizar) = 0 THEN
    RAISE EXCEPTION 'Nada para cadastrar nem atualizar.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF jsonb_array_length(v_criar) + jsonb_array_length(v_atualizar) > 5000 THEN
    RAISE EXCEPTION 'São no máximo 5000 produtos por importação.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- Uma importação (ou um desfazer) por vez no estabelecimento. A trava da
  -- transação some sozinha no fim; a loja B não espera a loja A.
  PERFORM pg_advisory_xact_lock(hashtextextended('jarvas_cardapio:' || v_tenant::text, 0));

  -- 6.0 A mesma chave de novo: devolve a importação que já existe, sem gravar
  -- nada. Depois da trava, para duas chamadas iguais não passarem juntas. A
  -- que já foi desfeita (em outro aparelho, antes do "Tentar de novo") é
  -- recusada: devolvê-la faria a tela dizer "Pronto" com produtos que não
  -- existem mais (ajuste 2 da revisão). O código no_data_found diz à tela que
  -- tentar de novo não adianta.
  IF p_chave IS NOT NULL THEN
    SELECT i.* INTO v_ja_feita
      FROM public.jarvas_importacoes_cardapio i
     WHERE i.tenant_id = v_tenant
       AND i.chave = p_chave;
    IF FOUND THEN
      IF v_ja_feita.desfeita_em IS NOT NULL THEN
        RAISE EXCEPTION 'Esta importação já foi desfeita. Mande o PDF de novo.'
          USING ERRCODE = 'no_data_found';
      END IF;
      RETURN jsonb_build_object(
        'id', v_ja_feita.id,
        'criados', COALESCE(array_length(v_ja_feita.criados, 1), 0),
        'atualizados', jsonb_array_length(v_ja_feita.atualizados),
        'grupos', v_ja_feita.grupos,
        'ids', to_jsonb(v_ja_feita.criados),
        'desfazer_ate', v_ja_feita.desfazer_ate,
        'repetida', true
      );
    END IF;
  END IF;

  -- 6.1 Os novos.
  FOR v_item IN SELECT e.value FROM jsonb_array_elements(v_criar) AS e LOOP
    IF jsonb_typeof(v_item) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'A lista de produtos veio num formato que o sistema não entende.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_nome := CASE WHEN jsonb_typeof(v_item -> 'nome') = 'string'
                   THEN btrim(regexp_replace(v_item ->> 'nome', '[[:space:]]+', ' ', 'g')) END;
    IF v_nome IS NULL OR v_nome = '' OR char_length(v_nome) > 80 THEN
      RAISE EXCEPTION 'Um produto veio sem nome ou com nome maior que 80 letras.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF jsonb_typeof(v_item -> 'preco') IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'Um produto veio com preço inválido.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_preco := round((v_item ->> 'preco')::numeric, 2);
    IF v_preco <= 0 OR v_preco > 1000000 THEN
      RAISE EXCEPTION 'Um produto veio com preço inválido.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_categoria := CASE WHEN jsonb_typeof(v_item -> 'categoria') = 'string'
                        THEN btrim(regexp_replace(v_item ->> 'categoria', '[[:space:]]+', ' ', 'g')) END;
    IF v_categoria IS NULL OR v_categoria = '' OR char_length(v_categoria) > 40 THEN
      RAISE EXCEPTION 'Um produto veio sem categoria ou com categoria maior que 40 letras.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;

    INSERT INTO public.products (name, price, category, active, unidade_estoque, tenant_id)
    VALUES (v_nome, v_preco, v_categoria, true, 'un', v_tenant)
    RETURNING id INTO v_id;
    v_ids := v_ids || v_id;
  END LOOP;

  -- 6.2 As atualizações: preço e categoria (e religar o desligado, quando a
  -- pessoa escolheu), só de produto deste estabelecimento, com o antes
  -- guardado para o desfazer.
  FOR v_item IN SELECT e.value FROM jsonb_array_elements(v_atualizar) AS e LOOP
    IF jsonb_typeof(v_item) IS DISTINCT FROM 'object'
       OR jsonb_typeof(v_item -> 'id') IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'Um dos produtos para atualizar não é deste estabelecimento.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF (v_item ->> 'id') !~ '^[0-9]{1,18}$' THEN
      RAISE EXCEPTION 'Um dos produtos para atualizar não é deste estabelecimento.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_id := (v_item ->> 'id')::bigint;
    IF v_id = ANY (v_vistos) THEN
      RAISE EXCEPTION 'O mesmo produto veio duas vezes para atualizar.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_vistos := v_vistos || v_id;

    IF jsonb_typeof(v_item -> 'preco') IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'Um produto veio com preço inválido.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_preco := round((v_item ->> 'preco')::numeric, 2);
    IF v_preco <= 0 OR v_preco > 1000000 THEN
      RAISE EXCEPTION 'Um produto veio com preço inválido.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_categoria := CASE WHEN jsonb_typeof(v_item -> 'categoria') = 'string'
                        THEN btrim(regexp_replace(v_item ->> 'categoria', '[[:space:]]+', ' ', 'g')) END;
    IF v_categoria IS NULL OR v_categoria = '' OR char_length(v_categoria) > 40 THEN
      RAISE EXCEPTION 'Um produto veio sem categoria ou com categoria maior que 40 letras.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;

    v_religar := jsonb_typeof(v_item -> 'religar') = 'boolean' AND (v_item ->> 'religar')::boolean;

    SELECT p.price, p.category, p.active INTO v_atual
      FROM public.products p
     WHERE p.id = v_id
       AND p.tenant_id = v_tenant
     FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Um dos produtos para atualizar não é deste estabelecimento.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;

    UPDATE public.products
       SET price = v_preco,
           category = v_categoria,
           active = CASE WHEN v_religar THEN true ELSE active END
     WHERE id = v_id;
    v_mudancas := v_mudancas || jsonb_build_array(jsonb_build_object(
      'id', v_id,
      'antes', jsonb_build_object('price', v_atual.price, 'category', v_atual.category, 'active', v_atual.active),
      'depois', jsonb_build_object('price', v_preco, 'category', v_categoria,
                                   'active', CASE WHEN v_religar THEN true ELSE v_atual.active END)
    ));
  END LOOP;

  -- 6.3 Os grupos de tamanho: o produto principal é um dos novos; as opções
  -- são novas desta lista ou produtos já cadastrados deste estabelecimento.
  FOR v_item IN SELECT e.value FROM jsonb_array_elements(v_grupos) AS e LOOP
    IF jsonb_typeof(v_item) IS DISTINCT FROM 'object'
       OR jsonb_typeof(v_item -> 'produto_indice') IS DISTINCT FROM 'number'
       OR jsonb_typeof(v_item -> 'opcoes') IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'Um grupo de tamanhos veio num formato que o sistema não entende.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF (v_item ->> 'produto_indice') !~ '^[0-9]{1,5}$'
       OR jsonb_array_length(v_item -> 'opcoes') NOT BETWEEN 2 AND 20 THEN
      RAISE EXCEPTION 'Um grupo de tamanhos veio num formato que o sistema não entende.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_indice := (v_item ->> 'produto_indice')::integer;
    IF v_indice >= COALESCE(array_length(v_ids, 1), 0) THEN
      RAISE EXCEPTION 'Um grupo de tamanhos veio num formato que o sistema não entende.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    v_pai := v_ids[v_indice + 1];
    v_nome_grupo := CASE WHEN jsonb_typeof(v_item -> 'nome') = 'string' THEN btrim(v_item ->> 'nome') END;
    IF v_nome_grupo IS NULL OR v_nome_grupo = '' OR char_length(v_nome_grupo) > 40 THEN
      v_nome_grupo := 'Tamanho';
    END IF;

    INSERT INTO public.grupos_escolha (produto_id, nome, minimo, maximo, origem, regra_preco, ordem, tenant_id)
    VALUES (v_pai, v_nome_grupo, 1, 1, 'lista', 'soma', 0, v_tenant)
    RETURNING id INTO v_grupo;

    v_ordem := 0;
    FOR v_opcao IN SELECT e.value FROM jsonb_array_elements(v_item -> 'opcoes') AS e LOOP
      IF jsonb_typeof(v_opcao) IS DISTINCT FROM 'object'
         OR jsonb_typeof(v_opcao -> 'acrescimo') IS DISTINCT FROM 'number' THEN
        RAISE EXCEPTION 'Um grupo de tamanhos veio num formato que o sistema não entende.'
          USING ERRCODE = 'invalid_parameter_value';
      END IF;
      v_acrescimo := round((v_opcao ->> 'acrescimo')::numeric, 2);
      IF v_acrescimo < 0 OR v_acrescimo > 1000000 THEN
        RAISE EXCEPTION 'Um grupo de tamanhos veio num formato que o sistema não entende.'
          USING ERRCODE = 'invalid_parameter_value';
      END IF;

      v_opcao_id := NULL;
      IF jsonb_typeof(v_opcao -> 'indice') = 'number' AND (v_opcao ->> 'indice') ~ '^[0-9]{1,5}$' THEN
        v_indice := (v_opcao ->> 'indice')::integer;
        IF v_indice < COALESCE(array_length(v_ids, 1), 0) THEN
          v_opcao_id := v_ids[v_indice + 1];
        END IF;
      ELSIF jsonb_typeof(v_opcao -> 'id') = 'number' AND (v_opcao ->> 'id') ~ '^[0-9]{1,18}$' THEN
        SELECT p.id INTO v_opcao_id
          FROM public.products p
         WHERE p.id = (v_opcao ->> 'id')::bigint
           AND p.tenant_id = v_tenant;
      END IF;
      IF v_opcao_id IS NULL OR v_opcao_id = v_pai
         OR EXISTS (SELECT 1 FROM public.grupo_escolha_itens gi WHERE gi.grupo_id = v_grupo AND gi.produto_id = v_opcao_id) THEN
        RAISE EXCEPTION 'Um grupo de tamanhos veio num formato que o sistema não entende.'
          USING ERRCODE = 'invalid_parameter_value';
      END IF;

      INSERT INTO public.grupo_escolha_itens (grupo_id, produto_id, preco_customizado, ordem, ativo, tenant_id)
      VALUES (v_grupo, v_opcao_id, v_acrescimo, v_ordem, true, v_tenant);
      v_ordem := v_ordem + 1;
    END LOOP;
    v_qtd_grupos := v_qtd_grupos + 1;
  END LOOP;

  -- 6.4 O registro, com o prazo para desfazer (PRAZO_PARA_DESFAZER_HORAS no app).
  INSERT INTO public.jarvas_importacoes_cardapio
    (tenant_id, arquivo, feita_por, feita_por_auth, criados, atualizados, grupos, desfazer_ate, chave)
  VALUES
    (v_tenant, left(btrim(regexp_replace(COALESCE(p_arquivo, ''), '[[:cntrl:]]+', ' ', 'g')), 120),
     v_usuario, auth.uid(), v_ids, v_mudancas, v_qtd_grupos, now() + interval '24 hours', p_chave)
  RETURNING id INTO v_registro;

  RETURN jsonb_build_object(
    'id', v_registro,
    'criados', COALESCE(array_length(v_ids, 1), 0),
    'atualizados', jsonb_array_length(v_mudancas),
    'grupos', v_qtd_grupos,
    'ids', to_jsonb(v_ids),
    'desfazer_ate', now() + interval '24 hours',
    'repetida', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.jarvas_importar_cardapio(text, jsonb, jsonb, jsonb, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.jarvas_importar_cardapio(text, jsonb, jsonb, jsonb, uuid) TO authenticated;

-- ── 7. Desfazer ───────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.jarvas_desfazer_importacao_cardapio(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_tenant       uuid := public.tenant_atual_id();
  v_usuario      text;
  v_imp          public.jarvas_importacoes_cardapio%ROWTYPE;
  v_id           bigint;
  v_mudanca      jsonb;
  v_atual        record;
  v_manter       bigint[];
  v_mais         bigint[];
  v_removidos    integer := 0;
  v_desligados   integer := 0;
  v_restaurados  integer := 0;
  v_mudados      integer := 0;
  v_ja_removidos integer := 0;
  v_resultado    jsonb;
BEGIN
  v_usuario := public.jarvas_quem_cadastra_cardapio();

  PERFORM pg_advisory_xact_lock(hashtextextended('jarvas_cardapio:' || v_tenant::text, 0));

  SELECT i.* INTO v_imp
    FROM public.jarvas_importacoes_cardapio i
   WHERE i.id = p_id
     AND i.tenant_id = v_tenant
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Importação não encontrada.'
      USING ERRCODE = 'no_data_found';
  END IF;
  IF v_imp.desfeita_em IS NOT NULL THEN
    RAISE EXCEPTION 'Esta importação já foi desfeita.';
  END IF;
  IF now() > v_imp.desfazer_ate THEN
    RAISE EXCEPTION 'O prazo para desfazer esta importação acabou. Ajuste os produtos na tela de Produtos.';
  END IF;

  -- 7.1 Os criados: apagar o que ninguém usou; desligar o que já foi usado.
  -- 7.1a Usado dentro de uma venda ou de uma comanda aberta: a escolha do
  -- tamanho (escolhas[].produtoId) e o produto do combo (produtos[].id) não
  -- vão em venda_itens.product_id, só na composição (20270206) e, na comanda,
  -- em items[].combo. Lido uma vez só, como texto (o id pode vir como número
  -- ou como texto), e só o que é desta importação.
  SELECT COALESCE(array_agg(DISTINCT u.id::bigint), '{}'::bigint[]) INTO v_manter
    FROM (
      SELECT x.e ->> 'produtoId' AS id
        FROM public.venda_itens vi
       CROSS JOIN LATERAL jsonb_array_elements(
               CASE WHEN jsonb_typeof(vi.composicao -> 'escolhas') = 'array' THEN vi.composicao -> 'escolhas' ELSE '[]'::jsonb END) AS x(e)
       WHERE vi.tenant_id = v_tenant AND vi.composicao IS NOT NULL
      UNION ALL
      SELECT x.e ->> 'id'
        FROM public.venda_itens vi
       CROSS JOIN LATERAL jsonb_array_elements(
               CASE WHEN jsonb_typeof(vi.composicao -> 'produtos') = 'array' THEN vi.composicao -> 'produtos' ELSE '[]'::jsonb END) AS x(e)
       WHERE vi.tenant_id = v_tenant AND vi.composicao IS NOT NULL
      UNION ALL
      SELECT x.e ->> 'produtoId'
        FROM public.pending pe
       CROSS JOIN LATERAL jsonb_array_elements(
               CASE WHEN jsonb_typeof(pe.items) = 'array' THEN pe.items ELSE '[]'::jsonb END) AS it(item)
       CROSS JOIN LATERAL jsonb_array_elements(
               CASE WHEN jsonb_typeof(it.item -> 'combo' -> 'escolhas') = 'array' THEN it.item -> 'combo' -> 'escolhas' ELSE '[]'::jsonb END) AS x(e)
       WHERE pe.tenant_id = v_tenant
      UNION ALL
      SELECT x.e ->> 'id'
        FROM public.pending pe
       CROSS JOIN LATERAL jsonb_array_elements(
               CASE WHEN jsonb_typeof(pe.items) = 'array' THEN pe.items ELSE '[]'::jsonb END) AS it(item)
       CROSS JOIN LATERAL jsonb_array_elements(
               CASE WHEN jsonb_typeof(it.item -> 'combo' -> 'produtos') = 'array' THEN it.item -> 'combo' -> 'produtos' ELSE '[]'::jsonb END) AS x(e)
       WHERE pe.tenant_id = v_tenant
    ) u
   WHERE u.id = ANY (v_imp.criados::text[]);

  -- 7.1b Usado direto: vendido, numa comanda aberta, num pedido do delivery,
  -- com entrada de estoque, numa nota, num combo, ou como opção de um grupo
  -- que não é de um produto desta importação. A entrada e a contagem da tela
  -- de Estoque e do celular passam pela ajustar_estoque (20270211), que grava
  -- o saldo em public.estoque e a trilha em estoque_ajustes, e não em
  -- estoque_entradas (só a nota fiscal grava lá): saldo diferente de zero ou
  -- qualquer linha na trilha é uso. Apagar levaria o saldo junto pela cascata
  -- e deixaria a trilha apontando para um produto que não existe (ajuste 2 da
  -- revisão). A linha com saldo zero e sem trilha (só o mínimo mudado) não é
  -- uso.
  FOREACH v_id IN ARRAY v_imp.criados LOOP
    IF v_id = ANY (v_manter) THEN
      CONTINUE;
    END IF;
    IF EXISTS (SELECT 1 FROM public.venda_itens vi WHERE vi.product_id = v_id)
      OR EXISTS (SELECT 1 FROM public.pending pe
                  CROSS JOIN LATERAL jsonb_array_elements(
                    CASE WHEN jsonb_typeof(pe.items) = 'array' THEN pe.items ELSE '[]'::jsonb END) AS it(item)
                  WHERE pe.tenant_id = v_tenant
                    AND jsonb_typeof(it.item) = 'object'
                    AND it.item ->> 'id' = v_id::text)
      OR EXISTS (SELECT 1 FROM public.delivery_pedido_itens di WHERE di.produto_id = v_id)
      OR EXISTS (SELECT 1 FROM public.estoque_entradas ee WHERE ee.product_id = v_id)
      OR EXISTS (SELECT 1 FROM public.estoque e WHERE e.produto_id = v_id AND e.quantidade <> 0)
      OR EXISTS (SELECT 1 FROM public.estoque_ajustes ea WHERE ea.tenant_id = v_tenant AND ea.produto_id = v_id)
      OR EXISTS (SELECT 1 FROM public.notas_fiscais_itens nf WHERE nf.product_id = v_id)
      OR EXISTS (SELECT 1 FROM public.combos co WHERE co.item_principal_id = v_id)
      OR EXISTS (SELECT 1 FROM public.combo_produtos cp WHERE cp.produto_id = v_id)
      OR EXISTS (SELECT 1 FROM public.grupo_escolha_itens gi
                   JOIN public.grupos_escolha ge ON ge.id = gi.grupo_id
                  WHERE gi.produto_id = v_id
                    AND (ge.produto_id IS NULL OR NOT (ge.produto_id = ANY (v_imp.criados)))) THEN
      v_manter := v_manter || v_id;
    END IF;
  END LOOP;

  -- 7.1c A opção do grupo de um produto que fica, fica junto: o principal
  -- vendido continua com o grupo Tamanho inteiro. Até não mudar mais.
  LOOP
    SELECT COALESCE(array_agg(DISTINCT gi.produto_id), '{}'::bigint[]) INTO v_mais
      FROM public.grupo_escolha_itens gi
      JOIN public.grupos_escolha ge ON ge.id = gi.grupo_id
     WHERE gi.produto_id = ANY (v_imp.criados)
       AND NOT (gi.produto_id = ANY (v_manter))
       AND ge.produto_id = ANY (v_manter);
    EXIT WHEN cardinality(v_mais) = 0;
    v_manter := v_manter || v_mais;
  END LOOP;

  -- 7.1d Apagar ou desligar. Quem tem grupo vem antes das opções: se apagar o
  -- principal esbarrar numa referência que a lista acima não conhece, ele fica
  -- desligado e as opções do grupo dele ficam junto.
  FOR v_id IN
    SELECT c.id
      FROM unnest(v_imp.criados) WITH ORDINALITY AS c(id, n)
     ORDER BY EXISTS (SELECT 1 FROM public.grupos_escolha ge WHERE ge.produto_id = c.id) DESC, c.n
  LOOP
    IF NOT EXISTS (SELECT 1 FROM public.products p WHERE p.id = v_id AND p.tenant_id = v_tenant) THEN
      v_ja_removidos := v_ja_removidos + 1;
      CONTINUE;
    END IF;

    IF NOT (v_id = ANY (v_manter)) THEN
      BEGIN
        DELETE FROM public.products WHERE id = v_id;
        v_removidos := v_removidos + 1;
        CONTINUE;
      EXCEPTION WHEN foreign_key_violation THEN
        v_manter := v_manter || v_id || ARRAY(
          SELECT gi.produto_id
            FROM public.grupo_escolha_itens gi
            JOIN public.grupos_escolha ge ON ge.id = gi.grupo_id
           WHERE ge.produto_id = v_id);
      END;
    END IF;
    UPDATE public.products SET active = false WHERE id = v_id;
    v_desligados := v_desligados + 1;
  END LOOP;

  -- 7.2 Os atualizados: voltar o preço, a categoria e o ligado de antes, só
  -- se ninguém mudou depois da importação.
  FOR v_mudanca IN SELECT e.value FROM jsonb_array_elements(v_imp.atualizados) AS e LOOP
    v_id := (v_mudanca ->> 'id')::bigint;
    SELECT p.price, p.category, p.active INTO v_atual
      FROM public.products p
     WHERE p.id = v_id
       AND p.tenant_id = v_tenant
     FOR UPDATE;
    IF NOT FOUND THEN
      v_ja_removidos := v_ja_removidos + 1;
      CONTINUE;
    END IF;
    IF v_atual.price = (v_mudanca -> 'depois' ->> 'price')::numeric
       AND v_atual.category = v_mudanca -> 'depois' ->> 'category'
       AND (jsonb_typeof(v_mudanca -> 'depois' -> 'active') IS DISTINCT FROM 'boolean'
            OR v_atual.active IS NOT DISTINCT FROM (v_mudanca -> 'depois' ->> 'active')::boolean) THEN
      UPDATE public.products
         SET price = (v_mudanca -> 'antes' ->> 'price')::numeric,
             category = v_mudanca -> 'antes' ->> 'category',
             active = CASE WHEN jsonb_typeof(v_mudanca -> 'antes' -> 'active') = 'boolean'
                           THEN (v_mudanca -> 'antes' ->> 'active')::boolean
                           ELSE active END
       WHERE id = v_id;
      v_restaurados := v_restaurados + 1;
    ELSE
      v_mudados := v_mudados + 1;
    END IF;
  END LOOP;

  v_resultado := jsonb_build_object(
    'removidos', v_removidos,
    'desligados', v_desligados,
    'restaurados', v_restaurados,
    'mudados_depois', v_mudados,
    'ja_removidos', v_ja_removidos
  );
  UPDATE public.jarvas_importacoes_cardapio
     SET desfeita_em = now(), desfeita_por = v_usuario, resultado_desfazer = v_resultado
   WHERE id = v_imp.id;

  RETURN v_resultado;
END;
$$;

REVOKE ALL ON FUNCTION public.jarvas_desfazer_importacao_cardapio(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.jarvas_desfazer_importacao_cardapio(uuid) TO authenticated;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270218_jarvas_importacao_de_cardapio');
