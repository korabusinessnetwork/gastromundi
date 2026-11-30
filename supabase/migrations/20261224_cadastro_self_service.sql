-- ═══════════════════════════════════════════════════════════════════
-- 20261224, cadastro sozinho pelo kora.codes (/comecar)
-- ═══════════════════════════════════════════════════════════════════
--
-- O QUE MUDA
-- Até aqui, quem queria o KORA entrava numa fila (`solicitacoes_conta`,
-- 20260926) e o dono criava o estabelecimento à mão no Console. Agora o
-- próprio cliente cria a conta, escolhe o endereço, paga o pacote único e o
-- estabelecimento nasce sozinho, pela Edge Function `cadastro-self-service`.
--
-- O QUE ESTA MIGRATION CRIA
--   1. `cadastros_self_service`: o andamento do cadastro de cada conta.
--      Uma linha por conta do Auth (UNIQUE auth_id), uma cobrança por
--      cadastro (UNIQUE provedor + cobranca_id) e um estabelecimento por
--      cadastro (UNIQUE tenant_id). RLS ligada; a conta só LÊ a própria
--      linha (e a plataforma lê todas). Nenhuma policy de escrita: quem
--      escreve é a Edge Function, com o service role.
--   2. `endereco_disponivel(text)`: a tela confere o endereço enquanto a
--      pessoa digita. Pública (anon), só responde sim/não e uma sugestão;
--      a existência de um endereço já é pública pelo `branding_por_slug`.
--   3. `criar_estabelecimento_do_cadastro(uuid)`: só o service role. Cria o
--      estabelecimento de um cadastro PAGO, de forma idempotente.
--   4. `concluir_cadastro_self_service(uuid, text)`: só o service role.
--      Grava a mensalidade, registra o primeiro pagamento e fecha o cadastro.
--
-- IDEMPOTÊNCIA (o mesmo pagamento nunca cria dois estabelecimentos)
-- As duas RPCs de escrita travam a linha do cadastro com FOR UPDATE: duas
-- chamadas ao mesmo tempo (a tela e o aviso do gateway, por exemplo) passam
-- uma de cada vez, e a segunda encontra o `tenant_id` já gravado e devolve o
-- mesmo estabelecimento. Criar o estabelecimento e gravar o `tenant_id`
-- acontecem na mesma transação.
--
-- COMO A RPC REAPROVEITA provisionar_tenant
-- `provisionar_tenant` (20260917) é o único lugar que sabe semear um
-- estabelecimento novo (assinatura, grupos, unidades) e é guardada por
-- `is_super_admin()`, que lê o claim `gastro_role` do JWT. O service role não
-- tem esse claim. Em vez de recriar a função inteira (a 20260908 fez isso e
-- perdeu os seeds em silêncio), a RPC daqui, que SÓ o service role executa,
-- marca o JWT DESTA transação como plataforma durante a chamada e devolve o
-- original logo depois. `set_config(..., true)` vale só até o fim da
-- transação, então nada vaza para outra requisição.
--
-- NÃO APLICAR SEM AUTORIZAÇÃO DO DONO. Ordem: esta migration, depois o deploy
-- da função `cadastro-self-service`.
-- ═══════════════════════════════════════════════════════════════════

-- ── 1) Tabela ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.cadastros_self_service (
  id                   uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_id              uuid          NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  email                text          NOT NULL CHECK (length(email) <= 160),
  responsavel_nome     text          NOT NULL CHECK (length(btrim(responsavel_nome)) BETWEEN 2 AND 80),
  estabelecimento_nome text          NOT NULL CHECK (length(btrim(estabelecimento_nome)) BETWEEN 2 AND 80),
  slug_desejado        text          NOT NULL CHECK (slug_desejado ~ '^[a-z0-9]{2,40}$'),
  -- CPF ou CNPJ de quem paga, só dígitos (o Asaas exige para criar o cliente).
  documento            text          CHECK (documento IS NULL OR documento ~ '^([0-9]{11}|[0-9]{14})$'),
  plano_codigo         text          NOT NULL REFERENCES public.planos(codigo),
  valor_mensal         numeric(10,2) NOT NULL CHECK (valor_mensal >= 0),
  provedor             text,
  cobranca_id          text,
  situacao             text          NOT NULL DEFAULT 'aguardando_pagamento'
                                     CHECK (situacao IN ('aguardando_pagamento', 'pago', 'pronto')),
  -- Vínculo com o estabelecimento que NASCE do cadastro, não chave de
  -- isolamento (mesmo caso de solicitacoes_conta): nullable, sem policy
  -- RESTRICTIVE de tenant.
  tenant_id            uuid          UNIQUE REFERENCES public.tenants(id),
  endereco_final       text,
  admin_username       text,
  created_at           timestamptz   NOT NULL DEFAULT now(),
  updated_at           timestamptz   NOT NULL DEFAULT now(),
  concluido_em         timestamptz,
  UNIQUE (provedor, cobranca_id)
);

ALTER TABLE public.cadastros_self_service ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cadastros_self_service_le_o_proprio ON public.cadastros_self_service;
CREATE POLICY cadastros_self_service_le_o_proprio ON public.cadastros_self_service
  FOR SELECT TO authenticated
  USING (auth_id = auth.uid() OR public.is_super_admin());

REVOKE ALL ON public.cadastros_self_service FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.cadastros_self_service FROM authenticated;
GRANT SELECT ON public.cadastros_self_service TO authenticated;

-- ── 2) endereco_disponivel ─────────────────────────────────────────
-- Mesma regra de "ocupado" do registrar_solicitacao_conta (20260926):
-- reservado, de um estabelecimento ou pedido na fila. A sugestão segue o
-- laço de provisionar_tenant (base, base2, base3…).
CREATE OR REPLACE FUNCTION public.endereco_disponivel(p_slug text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_slug  text := left(coalesce(public.slugify_tenant(p_slug), ''), 40);
  v_livre text;
  v_n     int := 1;
BEGIN
  IF length(v_slug) < 2 THEN
    RETURN jsonb_build_object('disponivel', false, 'endereco', v_slug, 'sugestao', NULL);
  END IF;

  v_livre := v_slug;
  WHILE public.slug_reservado(v_livre)
        OR EXISTS (SELECT 1 FROM public.tenants WHERE slug = v_livre)
        OR EXISTS (SELECT 1 FROM public.solicitacoes_conta
                    WHERE slug_desejado = v_livre AND status = 'pendente') LOOP
    v_n := v_n + 1;
    v_livre := v_slug || v_n::text;
    EXIT WHEN v_n > 50;  -- teto de segurança: o laço nunca é infinito
  END LOOP;

  RETURN jsonb_build_object(
    'disponivel', v_livre = v_slug,
    'endereco', v_slug,
    'sugestao', CASE WHEN v_livre = v_slug THEN NULL ELSE v_livre END
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.endereco_disponivel(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.endereco_disponivel(text) TO anon, authenticated, service_role;

-- ── 3) criar_estabelecimento_do_cadastro ───────────────────────────
CREATE OR REPLACE FUNCTION public.criar_estabelecimento_do_cadastro(p_cadastro_id uuid)
RETURNS public.tenants
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cadastro public.cadastros_self_service;
  v_tenant   public.tenants;
  v_claims   jsonb;
BEGIN
  -- Só a Edge Function (service role). O GRANT abaixo já fecha a porta; a
  -- checagem aqui é a segunda tranca.
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Somente o servidor pode criar o estabelecimento de um cadastro.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_cadastro
    FROM public.cadastros_self_service
   WHERE id = p_cadastro_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cadastro não encontrado.' USING ERRCODE = 'no_data_found';
  END IF;

  -- Idempotência: já nasceu, devolve o mesmo.
  IF v_cadastro.tenant_id IS NOT NULL THEN
    SELECT * INTO v_tenant FROM public.tenants WHERE id = v_cadastro.tenant_id;
    RETURN v_tenant;
  END IF;

  IF v_cadastro.situacao <> 'pago' THEN
    RAISE EXCEPTION 'O pagamento deste cadastro ainda não foi confirmado.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Ver cabeçalho: plataforma só durante a chamada, só nesta transação.
  v_claims := coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
  PERFORM set_config(
    'request.jwt.claims',
    jsonb_set(v_claims, '{app_metadata}',
              coalesce(v_claims -> 'app_metadata', '{}'::jsonb) || '{"gastro_role": "plataforma"}'::jsonb)::text,
    true);

  v_tenant := public.provisionar_tenant(
    v_cadastro.estabelecimento_nome,
    v_cadastro.slug_desejado,
    v_cadastro.plano_codigo,
    '{}'::jsonb);

  PERFORM set_config('request.jwt.claims', v_claims::text, true);

  UPDATE public.cadastros_self_service
     SET tenant_id = v_tenant.id,
         endereco_final = v_tenant.slug,
         updated_at = now()
   WHERE id = p_cadastro_id;

  RETURN v_tenant;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.criar_estabelecimento_do_cadastro(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.criar_estabelecimento_do_cadastro(uuid) TO service_role;

-- ── 4) concluir_cadastro_self_service ──────────────────────────────
CREATE OR REPLACE FUNCTION public.concluir_cadastro_self_service(p_cadastro_id uuid, p_username text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cadastro public.cadastros_self_service;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Somente o servidor pode concluir um cadastro.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_cadastro
    FROM public.cadastros_self_service
   WHERE id = p_cadastro_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cadastro não encontrado.' USING ERRCODE = 'no_data_found';
  END IF;

  -- Idempotência: concluir de novo não registra outro pagamento.
  IF v_cadastro.situacao = 'pronto' THEN
    RETURN;
  END IF;

  IF v_cadastro.tenant_id IS NULL THEN
    RAISE EXCEPTION 'O estabelecimento deste cadastro ainda não foi criado.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- A mensalidade paga vale 30 dias a partir de hoje (ciclo da decisão 022).
  UPDATE public.assinaturas
     SET valor_mensal = v_cadastro.valor_mensal,
         data_inicio = current_date,
         data_vencimento = current_date + 30
   WHERE tenant_id = v_cadastro.tenant_id;

  INSERT INTO public.assinaturas_pagamentos (tenant_id, competencia, valor, metodo, confirmado_por)
  VALUES (v_cadastro.tenant_id, current_date, v_cadastro.valor_mensal,
          'online:' || coalesce(v_cadastro.provedor, 'desconhecido'), 'cadastro-self-service');

  UPDATE public.cadastros_self_service
     SET situacao = 'pronto',
         admin_username = left(btrim(coalesce(p_username, '')), 30),
         concluido_em = now(),
         updated_at = now()
   WHERE id = p_cadastro_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.concluir_cadastro_self_service(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.concluir_cadastro_self_service(uuid, text) TO service_role;
