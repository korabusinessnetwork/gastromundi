-- ══════════════════════════════════════════════════════════════════
-- 20270310 · O caixa lê o cadastro fiscal e o banco fiscal fechado.
--            Rodada 231, frente 2 do raio-x da nota fiscal de 2026-12-20.
--
-- OS DEFEITOS
-- S-1  A emitir-nfce aceita caixa, gerente e admin, mas lê o cadastro fiscal
--      dos produtos (itens_fiscal) com a sessão de quem fechou a venda, e a
--      única regra de acesso da tabela liberava só gerente e admin. Para o
--      caixa a leitura voltava vazia, sem erro: todo produto aparecia "sem
--      cadastro fiscal", a nota não saía e a fila de pendentes crescia. Em
--      produção, só vendas fechadas pelo admin emitiriam.
-- S-5  A leitura de nfce_emitidas não olhava o cargo: o garçom lia pela API o
--      XML das notas, que leva CPF e nome do consumidor que pediu CPF na nota.
--      O mesmo valia para nfce_inutilizacoes.
-- S-7  O usuário logado podia mudar proximo_numero da configuração fiscal
--      direto pela API: número repetido (recusado por duplicidade) ou pulado,
--      sem registro.
-- S-10 apagar_dados_estabelecimento apagava a ficha do certificado, mas não os
--      três segredos que ela aponta no cofre (certificado, senha e CSC).
-- S-12 O visitante sem login (anon) tinha todos os privilégios de tabela nas
--      quatro tabelas fiscais; só a RLS segurava.
--
-- A CORREÇÃO
-- 1. itens_fiscal: regra nova só de leitura para o caixa do próprio
--    estabelecimento (a RESTRICTIVE de isolamento continua valendo). Gravar
--    continua só com gerente e admin.
-- 2. nfce_emitidas e nfce_inutilizacoes: a leitura passa a exigir caixa,
--    gerente ou admin do próprio estabelecimento (o ramo da plataforma fica
--    como estava). A coluna xml continua legível para esses três, porque a
--    segunda via do cupom usa o XML. A configuração fiscal já lia por cargo
--    (20270122) e não muda.
-- 3. As quatro tabelas sem privilégio nenhum para anon.
-- 4. tenant_fiscal_config: authenticated perde o UPDATE da tabela inteira e
--    recebe UPDATE e INSERT coluna a coluna, de todas menos proximo_numero, e
--    perde o DELETE. O provedor (20270305) segue protegido pelo gatilho dele,
--    que recusa a troca feita pelo app com a mensagem própria. O número
--    continua andando pela proximo_numero_nfce (SECURITY DEFINER) e pelo
--    servidor (service_role). Coluna nova nesta tabela que a tela grave
--    precisa de GRANT UPDATE (coluna) e GRANT INSERT (coluna) TO authenticated na própria migration;
--    aplicar esta de novo também resolve.
-- 5. apagar_dados_estabelecimento: a vigente (20270305) linha a linha, mais a
--    leitura dos três ids de segredo antes da varredura e o DELETE deles em
--    vault.secrets na mesma transação, como fiscal_remover_certificado faz.
--    Apaga também o segredo que ficou sem ficha, pelo nome que a gravação
--    dá (nfce_cert_a1_, nfce_cert_senha_ e nfce_csc_ seguidos do id do
--    estabelecimento). A resposta conta as linhas em 'vault.secrets'.
--
-- Nenhuma coluna muda e nenhuma Edge Function muda. A migration só aumenta a
-- leitura do caixa e fecha o resto, então pode ser aplicada antes ou depois da
-- publicação das funções.
--
-- Prova: scripts/cenarios-banco/120-nfce-caixa-le-cadastro-fiscal.sql.
-- Guarda: src/lib/nfceCaixaLeCadastroFiscalSqlGuard.test.js.
--
-- Idempotente: DROP POLICY IF EXISTS, REVOKE e GRANT, CREATE OR REPLACE.
-- RODAR MANUALMENTE no SQL Editor do Supabase.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. S-1: o caixa lê o cadastro fiscal do próprio estabelecimento ─
DROP POLICY IF EXISTS "itens_fiscal_select_caixa" ON public.itens_fiscal;
CREATE POLICY "itens_fiscal_select_caixa" ON public.itens_fiscal
  FOR SELECT TO authenticated
  USING (
    (auth.jwt() -> 'app_metadata' ->> 'gastro_role') = 'caixa'
    AND tenant_id = public.tenant_atual_id()
  );

-- ── 2. S-5: notas e inutilizações só para caixa, gerente e admin ────
DROP POLICY IF EXISTS "nfce_emitidas_select" ON public.nfce_emitidas;
CREATE POLICY "nfce_emitidas_select" ON public.nfce_emitidas
  FOR SELECT
  USING (
    (
      (auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin')
      AND tenant_id = public.tenant_atual_id()
    )
    OR public.is_super_admin()
  );

DROP POLICY IF EXISTS "nfce_inutilizacoes_select" ON public.nfce_inutilizacoes;
CREATE POLICY "nfce_inutilizacoes_select" ON public.nfce_inutilizacoes
  FOR SELECT
  USING (
    (
      (auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin')
      AND tenant_id = public.tenant_atual_id()
    )
    OR public.is_super_admin()
  );

-- ── 3. S-12: visitante sem login fora das quatro tabelas fiscais ────
REVOKE ALL ON public.itens_fiscal FROM anon;
REVOKE ALL ON public.nfce_emitidas FROM anon;
REVOKE ALL ON public.nfce_inutilizacoes FROM anon;
REVOKE ALL ON public.tenant_fiscal_config FROM anon;

-- ── 4. S-7: ninguém do app muda proximo_numero ──────────────────────
-- Tirar o UPDATE da tabela tira também o de cada coluna; depois devolve o de
-- todas as colunas, menos o contador. Lido do catálogo, para cobrir as colunas
-- que já existem sem lista escrita à mão.
-- Apagar a linha e criar de novo, ou criar já com o contador, também voltaria
-- ou pularia a numeração; por isso o INSERT é coluna a coluna, sem o contador,
-- e o DELETE sai (o app nunca apaga a configuração; a ficha é do servidor).
REVOKE UPDATE, INSERT, DELETE ON public.tenant_fiscal_config FROM authenticated;
DO $grant$
DECLARE
  v_colunas text;
BEGIN
  SELECT string_agg(quote_ident(a.attname), ', ' ORDER BY a.attnum)
    INTO v_colunas
    FROM pg_attribute a
   WHERE a.attrelid = 'public.tenant_fiscal_config'::regclass
     AND a.attnum > 0
     AND NOT a.attisdropped
     AND a.attname <> 'proximo_numero';
  EXECUTE format('GRANT UPDATE (%s) ON public.tenant_fiscal_config TO authenticated', v_colunas);
  EXECUTE format('GRANT INSERT (%s) ON public.tenant_fiscal_config TO authenticated', v_colunas);
END;
$grant$;
REVOKE UPDATE (proximo_numero), INSERT (proximo_numero) ON public.tenant_fiscal_config FROM authenticated;

-- ── 5. S-10: apagar o estabelecimento apaga os segredos dele no cofre ─
-- A vigente é a da 20270305 (emissor de notas), que já apaga o Token do
-- emissor no cofre. Esta é ela linha a linha, mais v_segredos_nfce (lido antes
-- da varredura, que leva a ficha) e o DELETE do certificado, da senha e do CSC
-- em vault.secrets depois da varredura.
CREATE OR REPLACE FUNCTION public.apagar_dados_estabelecimento(p_tenant_id uuid, p_confirmacao text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant     public.tenants;
  v_esperado   text;
  v_auth_ids   uuid[];
  v_emails     text[];
  v_pendentes  text[];
  v_proximas   text[];
  v_tabela     text;
  v_contagem   jsonb := '{}'::jsonb;
  v_total      integer := 0;
  v_n          integer;
  v_segredos   uuid[];
  v_segredos_nfce uuid[];
BEGIN
  -- ── Autorização: só a plataforma apaga ───────────────────────────
  IF public.is_super_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Apenas a plataforma pode apagar os dados de um estabelecimento.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_tenant_id IS NULL THEN
    RAISE EXCEPTION 'O estabelecimento é obrigatório.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Trava a linha antes de conferir a confirmação: entre ler e apagar, um
  -- segundo operador não muda o slug nem apaga o mesmo tenant por outra aba.
  SELECT * INTO v_tenant FROM public.tenants WHERE id = p_tenant_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Estabelecimento não encontrado: %', p_tenant_id
      USING ERRCODE = 'no_data_found';
  END IF;

  -- ── Segunda prova humana ─────────────────────────────────────────
  -- O endereço (slug) é o que identifica o estabelecimento sem ambiguidade;
  -- se ele não existir, cai no nome. Comparação sem diferenciar maiúsculas
  -- e sem espaço nas pontas — o operador está digitando, não colando hash.
  v_esperado := lower(btrim(coalesce(nullif(btrim(coalesce(v_tenant.slug, '')), ''), v_tenant.nome)));

  IF lower(btrim(coalesce(p_confirmacao, ''))) IS DISTINCT FROM v_esperado THEN
    RAISE EXCEPTION 'Confirmação não confere. Para apagar, digite exatamente: %', v_esperado
      USING ERRCODE = 'check_violation';
  END IF;

  -- ── Quem são as pessoas deste estabelecimento ────────────────────
  -- Coletado ANTES de qualquer DELETE: depois de apagar `public.users` não
  -- há mais como ligar o login ao estabelecimento, e as contas de acesso
  -- sobreviveriam à eliminação.
  SELECT array_agg(u.auth_id)
    INTO v_auth_ids
    FROM public.users u
   WHERE u.tenant_id = p_tenant_id
     AND u.auth_id IS NOT NULL;

  v_auth_ids := coalesce(v_auth_ids, ARRAY[]::uuid[]);

  SELECT array_agg(lower(au.email))
    INTO v_emails
    FROM auth.users au
   WHERE au.id = ANY (v_auth_ids)
     AND au.email IS NOT NULL;

  v_emails := coalesce(v_emails, ARRAY[]::text[]);

  -- ── O segredo do emissor de notas (20270305) ─────────────────────
  -- O Token da empresa no emissor fica no Vault, fora do alcance da
  -- varredura: guarda o id ANTES de a linha de tenant_provedor_fiscal sair,
  -- para apagar o segredo depois dela.
  SELECT array_agg(p.token_secret_id)
    INTO v_segredos
    FROM public.tenant_provedor_fiscal p
   WHERE p.tenant_id = p_tenant_id
     AND p.token_secret_id IS NOT NULL;

  -- ── Os segredos do certificado no cofre (20270310) ─────────────
  -- Lidos ANTES da varredura: ela apaga a ficha (tenant_certificado_fiscal),
  -- que é o único lugar que guarda os ids. Sem isso, certificado, senha e CSC
  -- ficavam no Vault depois da eliminação (S-10, C48).
  SELECT array_remove(ARRAY[c.cert_secret_id, c.senha_secret_id, c.csc_secret_id], NULL)
    INTO v_segredos_nfce
    FROM public.tenant_certificado_fiscal c
   WHERE c.tenant_id = p_tenant_id;

  v_segredos_nfce := coalesce(v_segredos_nfce, ARRAY[]::uuid[]);

  -- ── Varredura de apagamento ──────────────────────────────────────
  -- As tabelas se referenciam entre si e não há ordem topológica escrita em
  -- lugar nenhum. Em vez de manter essa ordem à mão — que quebra calada no
  -- primeiro relacionamento novo — apaga-se na ordem que der: o que bater em
  -- chave estrangeira volta para a próxima passada, quando o filho dele já
  -- terá saído. Repete até a fila esvaziar. Se uma passada inteira não
  -- resolver nada, é ciclo real de dependência e a função para, sem apagar
  -- pela metade.
  v_pendentes := ARRAY(
    SELECT c.table_name::text
      FROM information_schema.columns c
      JOIN information_schema.tables t
        ON t.table_schema = c.table_schema
       AND t.table_name   = c.table_name
     WHERE c.table_schema = 'public'
       AND c.column_name  = 'tenant_id'
       AND t.table_type   = 'BASE TABLE'
     ORDER BY c.table_name
  );

  WHILE array_length(v_pendentes, 1) IS NOT NULL LOOP
    v_proximas := ARRAY[]::text[];

    FOREACH v_tabela IN ARRAY v_pendentes LOOP
      BEGIN
        EXECUTE format('DELETE FROM public.%I WHERE tenant_id = $1', v_tabela)
          USING p_tenant_id;
        GET DIAGNOSTICS v_n = ROW_COUNT;
        v_total    := v_total + v_n;
        v_contagem := v_contagem || jsonb_build_object(v_tabela, v_n);
      EXCEPTION WHEN foreign_key_violation THEN
        -- Ainda tem filho pendurado. Volta para a fila.
        v_proximas := v_proximas || v_tabela;
      END;
    END LOOP;

    IF array_length(v_proximas, 1) = array_length(v_pendentes, 1) THEN
      RAISE EXCEPTION 'Não foi possível apagar: as tabelas % dependem umas das outras em ciclo.',
        array_to_string(v_proximas, ', ')
        USING ERRCODE = 'foreign_key_violation';
    END IF;

    v_pendentes := v_proximas;
  END LOOP;

  -- ── O segredo do Token do emissor, já sem a linha que o apontava ──
  IF array_length(v_segredos, 1) IS NOT NULL THEN
    DELETE FROM vault.secrets WHERE id = ANY (v_segredos);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_total    := v_total + v_n;
    v_contagem := v_contagem || jsonb_build_object('segredos_do_emissor', v_n);
  END IF;

  -- ── O cofre: certificado, senha e CSC (20270310) ────────────────
  -- Pelos ids da ficha e também pelo nome que a gravação dá a cada segredo
  -- (com o id do estabelecimento), para não sobrar o que ficou sem ficha.
  -- Mesma transação: se algo acima falhar, nada sai do cofre.
  DELETE FROM vault.secrets s
   WHERE s.id = ANY (v_segredos_nfce)
      OR s.name IN ('nfce_cert_a1_'    || p_tenant_id::text,
                    'nfce_cert_senha_' || p_tenant_id::text,
                    'nfce_csc_'        || p_tenant_id::text);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_total    := v_total + v_n;
  v_contagem := v_contagem || jsonb_build_object('vault.secrets', v_n);

  -- ── As tabelas sem `tenant_id` que guardam identificador ─────────
  -- Nenhuma das duas é dado de negócio: são o controle de tentativas de
  -- senha. Mas guardam o e-mail de login e o id da conta das pessoas deste
  -- estabelecimento, então ficariam como rastro depois da eliminação.
  -- `planos`, `planos_modulos` e `addons` são catálogo da plataforma, iguais
  -- para todo mundo, e por isso não entram.
  IF array_length(v_emails, 1) IS NOT NULL THEN
    DELETE FROM public.login_tentativas WHERE email = ANY (v_emails);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_total    := v_total + v_n;
    v_contagem := v_contagem || jsonb_build_object('login_tentativas', v_n);
  END IF;

  IF array_length(v_auth_ids, 1) IS NOT NULL THEN
    DELETE FROM public.senha_admin_tentativas WHERE auth_id = ANY (v_auth_ids);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_total    := v_total + v_n;
    v_contagem := v_contagem || jsonb_build_object('senha_admin_tentativas', v_n);

    -- ── As contas de acesso ────────────────────────────────────────
    -- Por último entre os dados das pessoas: enquanto `public.users`
    -- existia, o `ON DELETE SET NULL` do `auth_id` teria apagado o vínculo
    -- e deixado a conta órfã em `auth.users`, viva e capaz de logar.
    -- Apagar a linha de `auth.users` leva junto identidades, sessões e
    -- refresh tokens, que são cascata dela.
    DELETE FROM auth.users WHERE id = ANY (v_auth_ids);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_total    := v_total + v_n;
    v_contagem := v_contagem || jsonb_build_object('auth.users', v_n);
  END IF;

  -- ── O cadastro do estabelecimento, por fim ───────────────────────
  DELETE FROM public.tenants WHERE id = p_tenant_id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_total    := v_total + v_n;
  v_contagem := v_contagem || jsonb_build_object('tenants', v_n);

  RETURN jsonb_build_object(
    'ok',              true,
    'tenant_id',       p_tenant_id,
    'nome',            v_tenant.nome,
    'slug',            v_tenant.slug,
    'apagado_em',      now(),
    'total_de_linhas', v_total,
    'linhas',          v_contagem
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.apagar_dados_estabelecimento(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apagar_dados_estabelecimento(uuid, text) TO authenticated, service_role;

SELECT public.vigia_aceitar('20270310_nfce_caixa_le_cadastro_fiscal');
