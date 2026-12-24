-- ══════════════════════════════════════════════════════════════════
-- 20270405 · As regras de acesso das vendas deixam de custar uma chamada
-- de função por linha lida. Rodada 290 (TD059).
--
-- O DEFEITO
-- As regras (policies) de vendas, venda_itens e venda_pagamentos chamam as
-- funções de acesso direto na expressão:
--   <tabela>_tenant_isolation   tenant_id = tenant_atual_id()          (20260724)
--   <tabela>_all_caixa_up       auth.jwt() -> app_metadata -> cargo     (20260722)
--   <tabela>_assinatura_*       assinatura_atual_ativa()                (20260720)
-- Nenhuma delas depende da linha, mas o Postgres avalia a chamada em cada
-- linha lida. A assinatura_atual_ativa() é SECURITY DEFINER e lê a tabela de
-- assinaturas: por linha, é uma consulta inteira. Medido com um ano de vendas
-- (300 por dia, scripts/medir-tempo-do-retrato.sh): Relatório de um ano em
-- cerca de 30 s, acima do limite de 15 s de quem está logado, e o retrato do
-- Jarvas em cerca de 5 s.
--
-- O CONSERTO
-- Cada chamada vai para dentro de um subselect, por exemplo
-- tenant_id = (SELECT public.tenant_atual_id()). Subselect sem referência à
-- linha vira InitPlan: o planejador avalia uma vez por consulta e usa o
-- resultado como parâmetro em todas as linhas. O resultado é o mesmo, porque
-- as três funções são STABLE e nenhuma recebe coluna da linha: dentro de uma
-- consulta elas devolvem sempre o mesmo valor.
--
-- A troca é por ALTER POLICY, que muda só o USING e o WITH CHECK: o comando
-- (SELECT, INSERT, UPDATE, DELETE ou ALL), os papéis e o tipo (PERMISSIVE ou
-- RESTRICTIVE) ficam como estavam por construção, e a regra nunca deixa de
-- existir no meio do caminho (não há DROP).
--
-- Antes de trocar, a migration confere as 23 regras das três tabelas no
-- catálogo: cada uma com o comando, o tipo e os papéis de sempre, e com o
-- texto antigo ou o novo. Regra a mais, regra a menos, papel trocado ou texto
-- diferente: recusa, diz qual, e nada é mudado. Depois de trocar, confere de
-- novo e só aceita o texto novo. Assim ela nunca reescreve uma regra que não é
-- a que se espera, e nunca deixa uma mais aberta.
--
-- O QUE CONTINUA IGUAL
-- - Quem vê, quem grava e quem é recusado, token a token: provado no cenário
--   de banco 170, que roda a mesma matriz com as regras antigas e com as novas
--   na mesma execução e compara prova a prova.
-- - As regras sempre falsas (<tabela>_sem_delete e venda_itens_sem_update,
--   venda_pagamentos_sem_update) não chamam função e não são tocadas.
-- - Os gatilhos das três tabelas, as funções e o app.
--
-- ORDEM DE PUBLICAÇÃO: independe do app; aplicar quando quiser. Antes, a
-- conferência só lendo em specs/rls-vendas-sem-custo-por-linha.md mostra se a
-- produção está no estado que esta migration espera.
--
-- PARA VOLTAR ATRÁS: ALTER POLICY em cada uma das 18 regras com o texto antigo
-- (está no cenário 170, teste.regras_antigas170).
--
-- Idempotente: aplicada de novo, encontra o texto novo e o reescreve igual.
-- RODAR MANUALMENTE no SQL Editor do Supabase.
-- ══════════════════════════════════════════════════════════════════

DO $$
DECLARE
  v_caminho text := current_setting('search_path');
  v_espera  text := current_setting('lock_timeout');
  v_problemas text;
  -- O texto que o catálogo devolve (pg_get_expr com search_path = public).
  v_loja_antiga  constant text := '(tenant_id = tenant_atual_id())';
  v_loja_nova    constant text := '(tenant_id = ( SELECT tenant_atual_id() AS tenant_atual_id))';
  v_cargo_antigo constant text := $t$(((auth.jwt() -> 'app_metadata'::text) ->> 'gastro_role'::text) = ANY (ARRAY['caixa'::text, 'gerente'::text, 'admin'::text]))$t$;
  v_cargo_novo   constant text := $t$(( SELECT ((auth.jwt() -> 'app_metadata'::text) ->> 'gastro_role'::text)) = ANY (ARRAY['caixa'::text, 'gerente'::text, 'admin'::text]))$t$;
  v_mens_antiga  constant text := 'assinatura_atual_ativa()';
  v_mens_nova    constant text := '( SELECT assinatura_atual_ativa() AS assinatura_atual_ativa)';
BEGIN
  -- O texto do catálogo depende do search_path; fixa só public enquanto confere.
  PERFORM set_config('search_path', 'public', true);
  -- ALTER POLICY pede a tabela só para si. As três são pedidas de uma vez, no
  -- começo, na ordem em que a venda grava (vendas, itens, pagamentos), e a
  -- espera por cada uma é de no máximo 2 s. Enquanto a migration espera, quem
  -- estiver vendendo também espera (até cerca de 2 s por tabela); se uma
  -- consulta longa estiver segurando alguma delas, a migration desiste sem
  -- mudar nada e pode ser repetida. Integração da rodada 290, menor da revisão:
  -- antes eram 5 s por tabela, pedidas uma a uma no meio das trocas.
  PERFORM set_config('lock_timeout', '2s', true);
  LOCK TABLE public.vendas, public.venda_itens, public.venda_pagamentos IN ACCESS EXCLUSIVE MODE;

  -- Passo 1 confere o estado de partida (antigo ou novo) e troca; passo 2
  -- confere o de chegada (só o novo).
  FOR v_passo IN 1..2 LOOP
    WITH esperadas AS (
      SELECT t AS tabela, t || r.sufixo AS politica, r.comando, r.permissiva,
             r.usando_antigo, r.conferindo_antigo, r.usando_novo, r.conferindo_novo
        FROM unnest(ARRAY['vendas', 'venda_itens', 'venda_pagamentos']) AS t
       CROSS JOIN (VALUES
         ('_tenant_isolation',  '*', false, v_loja_antiga,  v_loja_antiga,  v_loja_nova,  v_loja_nova),
         ('_all_caixa_up',      '*', true,  v_cargo_antigo, v_cargo_antigo, v_cargo_novo, v_cargo_novo),
         ('_assinatura_select', 'r', false, v_mens_antiga,  NULL,           v_mens_nova,  NULL),
         ('_assinatura_insert', 'a', false, NULL,           v_mens_antiga,  NULL,         v_mens_nova),
         ('_assinatura_update', 'w', false, v_mens_antiga,  v_mens_antiga,  v_mens_nova,  v_mens_nova),
         ('_assinatura_delete', 'd', false, v_mens_antiga,  NULL,           v_mens_nova,  NULL),
         ('_sem_delete',        'd', false, 'false',        NULL,           'false',      NULL),
         ('_sem_update',        'w', false, 'false',        NULL,           'false',      NULL)
       ) AS r(sufixo, comando, permissiva, usando_antigo, conferindo_antigo, usando_novo, conferindo_novo)
       WHERE NOT (t = 'vendas' AND r.sufixo = '_sem_update')
    ),
    atuais AS (
      SELECT c.relname::text AS tabela, p.polname::text AS politica, p.polcmd::text AS comando,
             p.polpermissive AS permissiva, p.polroles AS papeis,
             pg_get_expr(p.polqual, p.polrelid) AS usando, pg_get_expr(p.polwithcheck, p.polrelid) AS conferindo
        FROM pg_policy p
        JOIN pg_class c ON c.oid = p.polrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relname IN ('vendas', 'venda_itens', 'venda_pagamentos')
    )
    SELECT string_agg(coalesce(a.politica, e.politica) || ' (' ||
             CASE WHEN e.politica IS NULL THEN 'regra a mais'
                  WHEN a.politica IS NULL THEN 'regra a menos'
                  WHEN a.comando <> e.comando OR a.permissiva <> e.permissiva OR a.papeis <> '{0}'::oid[]
                    THEN 'comando, tipo ou papéis diferentes'
                  ELSE 'texto diferente' END || ')', ', ' ORDER BY coalesce(a.politica, e.politica))
      INTO v_problemas
      FROM esperadas e
      FULL JOIN atuais a ON a.tabela = e.tabela AND a.politica = e.politica
     WHERE e.politica IS NULL
        OR a.politica IS NULL
        OR a.comando <> e.comando
        OR a.permissiva <> e.permissiva
        OR a.papeis <> '{0}'::oid[]
        OR NOT ((a.usando IS NOT DISTINCT FROM e.usando_novo AND a.conferindo IS NOT DISTINCT FROM e.conferindo_novo)
             OR (v_passo = 1 AND a.usando IS NOT DISTINCT FROM e.usando_antigo AND a.conferindo IS NOT DISTINCT FROM e.conferindo_antigo));

    IF v_problemas IS NOT NULL AND v_passo = 1 THEN
      RAISE EXCEPTION 'As regras de acesso das vendas não estão como esta migration espera, e nada foi mudado: %. Confira as regras de vendas, venda_itens e venda_pagamentos antes de aplicar.', v_problemas
        USING ERRCODE = 'object_not_in_prerequisite_state';
    ELSIF v_problemas IS NOT NULL THEN
      RAISE EXCEPTION 'As regras de acesso das vendas não ficaram como esperado, e nada foi mudado: %.', v_problemas
        USING ERRCODE = 'object_not_in_prerequisite_state';
    END IF;

    EXIT WHEN v_passo = 2;

    -- ── vendas ─────────────────────────────────────────────────────
    ALTER POLICY vendas_tenant_isolation ON public.vendas
      USING (tenant_id = (SELECT public.tenant_atual_id()))
      WITH CHECK (tenant_id = (SELECT public.tenant_atual_id()));
    ALTER POLICY vendas_all_caixa_up ON public.vendas
      USING ((SELECT auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin'))
      WITH CHECK ((SELECT auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin'));
    ALTER POLICY vendas_assinatura_select ON public.vendas
      USING ((SELECT public.assinatura_atual_ativa()));
    ALTER POLICY vendas_assinatura_insert ON public.vendas
      WITH CHECK ((SELECT public.assinatura_atual_ativa()));
    ALTER POLICY vendas_assinatura_update ON public.vendas
      USING ((SELECT public.assinatura_atual_ativa()))
      WITH CHECK ((SELECT public.assinatura_atual_ativa()));
    ALTER POLICY vendas_assinatura_delete ON public.vendas
      USING ((SELECT public.assinatura_atual_ativa()));

    -- ── venda_itens ────────────────────────────────────────────────
    ALTER POLICY venda_itens_tenant_isolation ON public.venda_itens
      USING (tenant_id = (SELECT public.tenant_atual_id()))
      WITH CHECK (tenant_id = (SELECT public.tenant_atual_id()));
    ALTER POLICY venda_itens_all_caixa_up ON public.venda_itens
      USING ((SELECT auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin'))
      WITH CHECK ((SELECT auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin'));
    ALTER POLICY venda_itens_assinatura_select ON public.venda_itens
      USING ((SELECT public.assinatura_atual_ativa()));
    ALTER POLICY venda_itens_assinatura_insert ON public.venda_itens
      WITH CHECK ((SELECT public.assinatura_atual_ativa()));
    ALTER POLICY venda_itens_assinatura_update ON public.venda_itens
      USING ((SELECT public.assinatura_atual_ativa()))
      WITH CHECK ((SELECT public.assinatura_atual_ativa()));
    ALTER POLICY venda_itens_assinatura_delete ON public.venda_itens
      USING ((SELECT public.assinatura_atual_ativa()));

    -- ── venda_pagamentos ───────────────────────────────────────────
    ALTER POLICY venda_pagamentos_tenant_isolation ON public.venda_pagamentos
      USING (tenant_id = (SELECT public.tenant_atual_id()))
      WITH CHECK (tenant_id = (SELECT public.tenant_atual_id()));
    ALTER POLICY venda_pagamentos_all_caixa_up ON public.venda_pagamentos
      USING ((SELECT auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin'))
      WITH CHECK ((SELECT auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin'));
    ALTER POLICY venda_pagamentos_assinatura_select ON public.venda_pagamentos
      USING ((SELECT public.assinatura_atual_ativa()));
    ALTER POLICY venda_pagamentos_assinatura_insert ON public.venda_pagamentos
      WITH CHECK ((SELECT public.assinatura_atual_ativa()));
    ALTER POLICY venda_pagamentos_assinatura_update ON public.venda_pagamentos
      USING ((SELECT public.assinatura_atual_ativa()))
      WITH CHECK ((SELECT public.assinatura_atual_ativa()));
    ALTER POLICY venda_pagamentos_assinatura_delete ON public.venda_pagamentos
      USING ((SELECT public.assinatura_atual_ativa()));
  END LOOP;

  PERFORM set_config('search_path', v_caminho, true);
  PERFORM set_config('lock_timeout', v_espera, true);
END $$;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270405_vendas_rls_sem_custo_por_linha');
