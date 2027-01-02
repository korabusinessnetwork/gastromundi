-- ══════════════════════════════════════════════════════════════════
-- 20270331 · Quem foi desligado ou rebaixado perde na hora o poder de mudar
--            preço, cardápio e dados fiscais.
-- Rodada 290 (TD072, primeira parte).
--
-- O DEFEITO
-- As regras de escrita destas tabelas olham só o cargo que está no token. O
-- token vale por até uma hora depois do login ou da última renovação, e
-- rebaixar ou desligar alguém não o invalida. Nesse intervalo, quem deixou de
-- ser gerente ou administrador punha produto a R$ 0,01, e o caixa e o cardápio
-- online vendiam por esse preço; e quem deixou de ser administrador trocava o
-- ambiente e os dados da nota fiscal. O valor ficava gravado. As funções
-- set_contingencia_fiscal e proximo_numero_nfce tinham o mesmo defeito, por
-- dentro. A 20270304 já fechou users e role_permissions, e a 20270313 a config.
--
-- O CONSERTO
-- Três regras RESTRICTIVE (criar, mudar e excluir) em cada tabela, POR CIMA das
-- que já existem, com as funções que já existem, que leem o cadastro na hora:
--   gerente e administrador (gestao_ativa_no_cadastro, da 20270313)
--     o cardápio inteiro e itens_fiscal;
--   só administrador (admin_ativo_no_cadastro, da 20270304)
--     tenant_fiscal_config e nfce_inutilizacoes;
--   quem emite nota: gerente, administrador e caixa (as duas da 20270313)
--     nfce_emitidas e nfce_emissao_trava, e as duas funções.
-- Nenhuma regra antiga muda, e ninguém passa a poder mais do que podia.
--
-- O QUE CONTINUA IGUAL
-- - A leitura não muda, para ninguém.
-- - A venda não grava em nenhuma destas tabelas: a baixa e a entrada de estoque
--   gravam em estoque, e o "Acabou" da cozinha em produtos_em_falta, por
--   funções SECURITY DEFINER.
-- - A emissão da nota roda com o acesso de quem está no caixa, e o caixa ativo
--   passa nas quatro gravações dela (a trava da venda, o número, a nota e a
--   contingência).
-- - O servidor (service_role) ignora RLS: certificado, provisionamento e a
--   importação de planilha pela função de borda.
-- - Os gatilhos que publicam e espelham o produto no delivery e a exclusão em
--   cascata rodam como dono do banco, e não passam por estas regras.
-- - O super-admin não é barrado: fiscal_definir_provedor e proximo_numero_nfce
--   seguem com is_super_admin().
-- Com o token em dia ninguém perde nada: o gancho do token
-- (custom_access_token_hook) copia o cargo do mesmo cadastro ativo.
-- Provado no cenário de banco 170.
--
-- PODE SER APLICADA SOZINHA, antes ou depois do app desta rodada e antes ou
-- depois da 20270310_nfce_caixa_le_cadastro_fiscal (PR 316), que mexe só na
-- leitura e nas permissões das tabelas fiscais. Precisa da 20270304 e da
-- 20270313, já aplicadas: usa as funções delas.
--
-- ANTES DE APLICAR: rode a consulta só de leitura de
-- specs/so-gestao-ativa-muda-cardapio-e-fiscal.md, seção 9.
--
-- PARA VOLTAR ATRÁS: a mesma seção tem o SQL.
--
-- Idempotente: DROP POLICY IF EXISTS e CREATE OR REPLACE. RODAR MANUALMENTE no
-- SQL Editor.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. As três travas de cada tabela ──────────────────────────────
-- Num laço porque a regra é a mesma: o que muda de uma lista para outra é quem
-- passa. O upsert do app passa pela regra de criar e pela de mudar.
--
-- Criar regra pede a tabela só para si. As 17 são pedidas de uma vez, antes de
-- mudar a primeira, e a espera por cada uma é de no máximo meio segundo: enquanto
-- a migration espera, quem abre o cardápio espera junto. Se uma consulta estiver
-- usando alguma delas, vem "canceling statement due to lock timeout", nada muda,
-- e é só rodar de novo.
-- Os combos vêm antes de products porque é nessa ordem que o pedido do site e o
-- salvar combo pegam as duas: ao contrário, um espera o outro para sempre, e o
-- banco derruba o pedido do cliente.
DO $travas$
DECLARE
  v record;
  v_espera text := current_setting('lock_timeout');
BEGIN
  PERFORM set_config('lock_timeout', '500ms', true);
  LOCK TABLE
    public.combos, public.combo_subprodutos, public.combo_produtos,
    public.products, public.produto_delivery, public.subprodutos,
    public.grupos_escolha, public.grupo_escolha_itens,
    public.grupos_complemento, public.complementos, public.produto_grupos, public.grupo_subgrupos,
    public.itens_fiscal,
    public.tenant_fiscal_config, public.nfce_inutilizacoes,
    public.nfce_emitidas, public.nfce_emissao_trava
    IN ACCESS EXCLUSIVE MODE;

  FOR v IN
    SELECT t.tabela, q.sufixo, q.quem
      FROM (VALUES
        ('so_gestao_ativa',
         'public.gestao_ativa_no_cadastro()',
         ARRAY['products', 'produto_delivery',
               'combos', 'combo_produtos', 'combo_subprodutos', 'subprodutos',
               'grupos_escolha', 'grupo_escolha_itens',
               'grupos_complemento', 'complementos', 'produto_grupos', 'grupo_subgrupos',
               'itens_fiscal']),
        ('so_admin_ativo',
         'public.admin_ativo_no_cadastro()',
         ARRAY['tenant_fiscal_config', 'nfce_inutilizacoes']),
        ('so_quem_emite_ativo',
         'public.gestao_ativa_no_cadastro() OR public.caixa_ativo_no_cadastro()',
         ARRAY['nfce_emitidas', 'nfce_emissao_trava'])
      ) AS q(sufixo, quem, tabelas),
      LATERAL unnest(q.tabelas) AS t(tabela)
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v.tabela || '_insert_' || v.sufixo, v.tabela);
    EXECUTE format('CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR INSERT WITH CHECK (%s OR public.is_super_admin() IS TRUE)',
                   v.tabela || '_insert_' || v.sufixo, v.tabela, v.quem);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v.tabela || '_update_' || v.sufixo, v.tabela);
    EXECUTE format('CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR UPDATE USING (%s OR public.is_super_admin() IS TRUE) WITH CHECK (%s OR public.is_super_admin() IS TRUE)',
                   v.tabela || '_update_' || v.sufixo, v.tabela, v.quem, v.quem);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v.tabela || '_delete_' || v.sufixo, v.tabela);
    EXECUTE format('CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR DELETE USING (%s OR public.is_super_admin() IS TRUE)',
                   v.tabela || '_delete_' || v.sufixo, v.tabela, v.quem);
  END LOOP;

  PERFORM set_config('lock_timeout', v_espera, true);
END;
$travas$;

-- ── 2. As duas funções da emissão ─────────────────────────────────
-- São SECURITY DEFINER e não passam pelas regras acima, então a conferência é
-- por dentro. Recriadas a partir da 20270118, a última definição: só a guarda
-- mudou, e o cargo do token continua sendo exigido. A conferência se repete depois
-- do UPDATE: se ele esperou outra gravação terminar, a pessoa pode ter sido
-- desligada nesse meio tempo, e a recusa desfaz tudo.
CREATE OR REPLACE FUNCTION public.set_contingencia_fiscal(p_ativa boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') NOT IN ('caixa', 'gerente', 'admin')
     OR (public.gestao_ativa_no_cadastro() OR public.caixa_ativo_no_cadastro()) IS NOT TRUE THEN
    RAISE EXCEPTION 'Sem permissão para mudar a contingência fiscal.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE public.tenant_fiscal_config
     SET contingencia_ativa = p_ativa,
         contingencia_desde = CASE WHEN p_ativa THEN now() ELSE NULL END,
         updated_at         = now()
   WHERE tenant_id = public.tenant_atual_id();
  IF (public.gestao_ativa_no_cadastro() OR public.caixa_ativo_no_cadastro()) IS NOT TRUE THEN
    RAISE EXCEPTION 'Sem permissão para mudar a contingência fiscal.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.set_contingencia_fiscal(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_contingencia_fiscal(boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.proximo_numero_nfce(p_tenant_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
DECLARE
  v_numero integer;
BEGIN
  IF (p_tenant_id = public.tenant_atual_id()) IS NOT TRUE
     AND public.is_super_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Sem permissão para numerar NFC-e deste estabelecimento.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- X-11: numerar nota é de quem emite (caixa, gerente, admin) ou da plataforma.
  -- 20270331: e quem emite tem de estar ativo no cadastro agora.
  IF public.is_super_admin() IS NOT TRUE
     AND (COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') NOT IN ('caixa', 'gerente', 'admin')
          OR (public.gestao_ativa_no_cadastro() OR public.caixa_ativo_no_cadastro()) IS NOT TRUE) THEN
    RAISE EXCEPTION 'Sem permissão para numerar NFC-e.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  UPDATE public.tenant_fiscal_config
     SET proximo_numero = proximo_numero + 1,
         updated_at     = now()
   WHERE tenant_id = p_tenant_id
  RETURNING proximo_numero - 1 INTO v_numero;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Estabelecimento sem configuração fiscal: %', p_tenant_id
      USING ERRCODE = 'no_data_found';
  END IF;

  IF public.is_super_admin() IS NOT TRUE
     AND (public.gestao_ativa_no_cadastro() OR public.caixa_ativo_no_cadastro()) IS NOT TRUE THEN
    RAISE EXCEPTION 'Sem permissão para numerar NFC-e.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN v_numero;
END;
$$;
REVOKE ALL ON FUNCTION public.proximo_numero_nfce(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.proximo_numero_nfce(uuid) TO authenticated, service_role;

-- ── 3. Excluir unidade de medida ──────────────────────────────────
-- Roda com o acesso de quem chama e mexe em duas tabelas: tira a unidade dos
-- produtos e apaga a unidade. Só products ganhou a trava nesta rodada, então o
-- administrador desligado apagaria a unidade sem tirá-la de produto nenhum. A
-- conferência antes do primeiro UPDATE, repetida antes do DELETE porque o UPDATE
-- pode ter esperado, mantém o "tudo ou nada". O resto é a
-- 20270129, linha a linha. O servidor não tem cadastro e segue como antes.
CREATE OR REPLACE FUNCTION public.excluir_unidade_medida(p_unidade_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_abbr    text;
  v_tipo    text;
  v_apagada uuid;
BEGIN
  SELECT u.abreviacao, u.tipo INTO v_abbr, v_tipo FROM public.unidades_medida u WHERE u.id = p_unidade_id;
  IF v_abbr IS NULL THEN
    RAISE EXCEPTION 'Esta unidade não existe mais. Recarregue a lista.' USING ERRCODE = 'P0002';
  END IF;

  -- 20270331
  IF current_user = 'authenticated' AND public.gestao_ativa_no_cadastro() IS NOT TRUE THEN
    RAISE EXCEPTION 'Seu usuário não pode excluir unidades de medida. Peça ao administrador.' USING ERRCODE = '42501';
  END IF;

  IF v_tipo = 'estoque' THEN
    UPDATE public.products SET unidade_estoque = '' WHERE unidade_estoque = v_abbr;
  ELSIF v_tipo = 'consumo' THEN
    UPDATE public.products SET unidade_consumo = NULL WHERE unidade_consumo = v_abbr;
  ELSIF v_tipo = 'compra' THEN
    UPDATE public.products p
       SET unidades_compra = (
             SELECT COALESCE(jsonb_agg(c), '[]'::jsonb)
               FROM jsonb_array_elements(p.unidades_compra) AS c
              WHERE c->>'unidade' IS DISTINCT FROM v_abbr
           )
     WHERE p.unidades_compra @> jsonb_build_array(jsonb_build_object('unidade', v_abbr));
  END IF;

  -- O DELETE por último, e conferido: zero linhas aqui é a RLS recusando
  -- em silêncio, e o RAISE desfaz o UPDATE acima.
  IF current_user = 'authenticated' AND public.gestao_ativa_no_cadastro() IS NOT TRUE THEN
    RAISE EXCEPTION 'Seu usuário não pode excluir unidades de medida. Peça ao administrador.' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.unidades_medida WHERE id = p_unidade_id RETURNING id INTO v_apagada;
  IF v_apagada IS NULL THEN
    RAISE EXCEPTION 'Seu usuário não pode excluir unidades de medida. Peça ao administrador.' USING ERRCODE = '42501';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.excluir_unidade_medida(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.excluir_unidade_medida(uuid) TO authenticated;

SELECT public.vigia_aceitar('20270331_so_gestao_ativa_muda_cardapio_e_fiscal');
