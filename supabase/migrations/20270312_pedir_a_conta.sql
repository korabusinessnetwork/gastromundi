-- ══════════════════════════════════════════════════════════════════
-- 20270312 · Pedir a conta pelo celular do garçom
--            (rodada 252, specs/pedir-a-conta.md)
--
-- O DEFEITO
-- Quando a mesa pede a conta, o garçom anda até o caixa para avisar. O caixa
-- não vê na tela quais mesas estão esperando, nem há quanto tempo.
--
-- A CORREÇÃO
-- 1. pedidos_de_conta: uma linha por pedido, com quem pediu e a hora, o que
--    estava na comanda naquele instante e, no fim, como terminou, quem encerrou
--    e a hora. Tabela própria, e não coluna em pending, porque:
--    - em pending qualquer login do estabelecimento grava direto (o app lança
--      item por ali), e o "quem pediu" poderia ser escrito pelo navegador. Aqui
--      ninguém grava direto: só as duas funções abaixo, e elas não gravam em
--      mais nada;
--    - cada UPDATE em pending espera a linha que o caixa pode estar cobrando;
--    - a comanda sai de pending ao ser paga, e o histórico iria junto.
-- 2. FECHAR A COMANDA ENCERRA O PEDIDO SOZINHO, PELA LEITURA, e não por gatilho
--    em pending: o app só mostra o pedido cuja comanda ainda está aberta. Nada
--    desta migration roda no pagamento, no cancelamento nem na junção de
--    comandas (não há gatilho em pending nem chave estrangeira para ela), então
--    nada daqui pode impedir ou atrasar a venda. A linha que sobrou aberta é
--    fechada como 'comanda_fechada' pelo próximo pedir_conta do estabelecimento.
-- 3. pedir_conta e encerrar_pedido_de_conta: cadastro ativo deste
--    estabelecimento e a permissão de tirar pedidos (Palm) ou a Frente de Caixa,
--    conferidas no banco como o app lê (a do funcionário, senão a do cargo neste
--    estabelecimento, senão o padrão do cargo, roles.js). "Conta entregue" é só
--    de quem tem a Frente de Caixa.
-- 4. Tempo real: a tabela entra no gatilho do Broadcast (20261231), no canal
--    geral do estabelecimento, e na publicação do modo antigo, que é o que a
--    produção usa hoje.
-- 5. origem: hoje só 'equipe'. A coluna existe para o pedido que um dia vier do
--    QR Code na mesa entrar na mesma lista ('cliente'), sem mudar a tela do
--    caixa. Nada grava 'cliente' ainda.
--
-- pending, sales, vendas e as funções que gravam a comanda não são tocadas.
--
-- RLS: tabela nova com leitura para quem está logado no estabelecimento, a
-- RESTRICTIVE de isolamento por tenant_atual_id() e a da mensalidade; sem
-- policy nem GRANT de escrita.
--
-- Idempotente. RODAR DEPOIS do deploy do app (a tela nova funciona sem ela, só
-- não mostra o botão).
-- ══════════════════════════════════════════════════════════════════

-- ── 1. Os pedidos ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.pedidos_de_conta (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid        NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) ON DELETE CASCADE,
  comanda_id        text        NOT NULL,
  origem            text        NOT NULL DEFAULT 'equipe' CHECK (origem IN ('equipe', 'cliente')),
  pedido_em         timestamptz NOT NULL DEFAULT now(),
  pedido_por        text        NOT NULL,
  pedido_por_id     bigint,
  itens_no_pedido   jsonb       NOT NULL DEFAULT '{}'::jsonb,
  encerrado_em      timestamptz,
  desfecho          text        CHECK (desfecho IN ('entregue', 'cancelado', 'comanda_fechada')),
  encerrado_por     text,
  encerrado_por_id  bigint,
  CONSTRAINT pedidos_de_conta_encerrado_com_desfecho CHECK ((encerrado_em IS NULL) = (desfecho IS NULL))
);

COMMENT ON TABLE public.pedidos_de_conta IS
  'Pedidos de conta das mesas. Vale enquanto encerrado_em está vazio e a comanda ainda está em pending. Escrita só por pedir_conta e encerrar_pedido_de_conta.';
COMMENT ON COLUMN public.pedidos_de_conta.comanda_id IS
  'pending.id, sem chave estrangeira de propósito: a comanda sai de pending ao ser paga, e nada daqui pode segurar o pagamento.';
COMMENT ON COLUMN public.pedidos_de_conta.itens_no_pedido IS
  'O que estava ativo na comanda na hora do pedido, {uid: quantidade}, para o caixa ver o que entrou depois.';
COMMENT ON COLUMN public.pedidos_de_conta.desfecho IS
  'entregue: o caixa tocou em Conta entregue; cancelado: a equipe desfez o pedido; comanda_fechada: a comanda foi paga, cancelada ou juntada com o pedido aberto.';

-- Um pedido aberto por comanda. É também o índice da lista que as telas leem.
CREATE UNIQUE INDEX IF NOT EXISTS pedidos_de_conta_um_aberto_idx
  ON public.pedidos_de_conta (tenant_id, comanda_id) WHERE encerrado_em IS NULL;
-- Como terminou o último pedido de uma comanda: a folha do celular lê ao abrir, e
-- a tabela guarda todos os pedidos, sem limpeza.
CREATE INDEX IF NOT EXISTS pedidos_de_conta_encerrados_idx
  ON public.pedidos_de_conta (tenant_id, comanda_id, encerrado_em DESC) WHERE encerrado_em IS NOT NULL;

ALTER TABLE public.pedidos_de_conta ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pedidos_de_conta FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.pedidos_de_conta TO authenticated;

-- Todos os cargos leem, como a comanda.
DROP POLICY IF EXISTS pedidos_de_conta_select_auth ON public.pedidos_de_conta;
CREATE POLICY pedidos_de_conta_select_auth ON public.pedidos_de_conta FOR SELECT
  USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS pedidos_de_conta_tenant_isolation ON public.pedidos_de_conta;
CREATE POLICY pedidos_de_conta_tenant_isolation ON public.pedidos_de_conta AS RESTRICTIVE FOR ALL
  USING (tenant_id = public.tenant_atual_id())
  WITH CHECK (tenant_id = public.tenant_atual_id());

-- A mesma regra da mensalidade que esconde a comanda (20260720).
DROP POLICY IF EXISTS pedidos_de_conta_assinatura ON public.pedidos_de_conta;
CREATE POLICY pedidos_de_conta_assinatura ON public.pedidos_de_conta AS RESTRICTIVE FOR ALL
  USING (public.assinatura_atual_ativa())
  WITH CHECK (public.assinatura_atual_ativa());

-- ── 2. Tempo real ──────────────────────────────────────────────────
-- Canal geral do estabelecimento (gm:<tenant>): a leitura da tabela também é
-- de todos os cargos.
DROP TRIGGER IF EXISTS gm_transmitir ON public.pedidos_de_conta;
CREATE TRIGGER gm_transmitir AFTER INSERT OR UPDATE OR DELETE ON public.pedidos_de_conta
  FOR EACH ROW EXECUTE FUNCTION public.gm_transmitir_mudanca();

DO $pub$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
     WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'pedidos_de_conta'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.pedidos_de_conta;
  END IF;
END;
$pub$;

-- ── 3. Quem pode ───────────────────────────────────────────────────
-- Devolve o cadastro de quem está pedindo e se ele tem a Frente de Caixa, ou
-- recusa. Só as duas funções abaixo chamam.
CREATE OR REPLACE FUNCTION public.conta_quem_pede(OUT id bigint, OUT nome text, OUT no_caixa boolean)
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
  v_palm   boolean;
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
    RAISE EXCEPTION 'Seu usuário não pode pedir a conta.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- As permissões como o app lê (mesclarPermissoes): a do funcionário, quando a
  -- chave existe; senão a do cargo neste estabelecimento; senão o padrão do
  -- cargo (roles.js): o Palm é ligado nos quatro, e a Frente de Caixa em todos
  -- menos o garçom.
  SELECT r.permissions INTO v_matriz
    FROM public.role_permissions r
   WHERE r.tenant_id = v_tenant
     AND r.role = v_cargo;
  v_palm := CASE
    WHEN jsonb_typeof(v_pessoa) = 'object' AND v_pessoa ? 'palm' THEN v_pessoa ->> 'palm' = 'true'
    WHEN jsonb_typeof(v_matriz) = 'object' AND v_matriz ? 'palm' THEN v_matriz ->> 'palm' = 'true'
    ELSE true
  END;
  no_caixa := COALESCE(CASE
    WHEN jsonb_typeof(v_pessoa) = 'object' AND v_pessoa ? 'pdv' THEN v_pessoa ->> 'pdv' = 'true'
    WHEN jsonb_typeof(v_matriz) = 'object' AND v_matriz ? 'pdv' THEN v_matriz ->> 'pdv' = 'true'
    ELSE v_cargo <> 'garcom'
  END, false);
  IF (v_palm OR no_caixa) IS NOT TRUE THEN
    RAISE EXCEPTION 'Seu usuário não tem permissão para tirar pedidos. O dono pode liberar em Configurações, Usuários.'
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

REVOKE ALL ON FUNCTION public.conta_quem_pede() FROM PUBLIC, anon, authenticated, service_role;

-- O pedido como a tela lê a tabela, nem uma coluna a mais. O desfecho é o que
-- está gravado: quem encerra um pedido que outro aparelho já tinha encerrado lê
-- como ele terminou de verdade.
CREATE OR REPLACE FUNCTION public.pedido_de_conta_json(p public.pedidos_de_conta)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'id',              p.id,
    'comanda_id',      p.comanda_id,
    'pedido_em',       p.pedido_em,
    'pedido_por',      p.pedido_por,
    'itens_no_pedido', p.itens_no_pedido,
    'encerrado_em',    p.encerrado_em,
    'desfecho',        p.desfecho
  );
$$;

REVOKE ALL ON FUNCTION public.pedido_de_conta_json(public.pedidos_de_conta) FROM PUBLIC, anon, authenticated, service_role;

-- ── 4. Pedir a conta ───────────────────────────────────────────────
-- Devolve o pedido que ficou valendo. Pedir de novo (dois celulares na mesma
-- comanda, toque repetido) devolve o primeiro, com quem pediu primeiro.
CREATE OR REPLACE FUNCTION public.pedir_conta(p_comanda_id text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant uuid := public.tenant_atual_id();
  v_quem   record;
  v_items  jsonb;
  v_autor  text;
  v_pedido public.pedidos_de_conta;
BEGIN
  SELECT q.id, q.nome INTO v_quem FROM public.conta_quem_pede() q;

  -- A função roda como dono: o recorte do estabelecimento é explícito. Leitura
  -- comum, sem travar a linha: o pagamento nunca espera este aviso. Se a comanda
  -- for paga neste instante, o pedido fica sem comanda e nenhuma tela o mostra.
  SELECT CASE WHEN jsonb_typeof(c.items) = 'array' THEN c.items ELSE '[]'::jsonb END, c.created_by
    INTO v_items, v_autor
    FROM public.pending c
   WHERE c.id = p_comanda_id
     AND c.tenant_id = v_tenant
     AND c.status NOT IN ('closed', 'cancelada');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Esta comanda não está mais aberta no caixa.'
      USING ERRCODE = 'no_data_found';
  END IF;
  IF v_autor = 'delivery' THEN
    RAISE EXCEPTION 'Pedido do delivery não tem conta para pedir.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_items) e
     WHERE jsonb_typeof(e) = 'object' AND NOT public.item_da_comanda_cancelado(e)
  ) THEN
    RAISE EXCEPTION 'Esta comanda ainda não tem itens. Lance o pedido antes de pedir a conta.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- A faxina: os pedidos cuja comanda já saiu de pending. É aqui, e não no
  -- pagamento, para a venda nunca depender disto. SKIP LOCKED: dois celulares
  -- pedindo ao mesmo tempo não esperam um pelo outro.
  UPDATE public.pedidos_de_conta p
     SET encerrado_em = now(), desfecho = 'comanda_fechada'
   WHERE p.id IN (
     SELECT x.id
       FROM public.pedidos_de_conta x
      WHERE x.tenant_id = v_tenant
        AND x.encerrado_em IS NULL
        AND NOT EXISTS (SELECT 1 FROM public.pending c WHERE c.id = x.comanda_id AND c.tenant_id = v_tenant)
        FOR UPDATE SKIP LOCKED
   );

  INSERT INTO public.pedidos_de_conta (tenant_id, comanda_id, pedido_por, pedido_por_id, itens_no_pedido)
  SELECT v_tenant, p_comanda_id, v_quem.nome, v_quem.id,
         COALESCE(jsonb_object_agg(e ->> 'uid', COALESCE(e -> 'qty', '1'::jsonb))
                    FILTER (WHERE jsonb_typeof(e -> 'uid') = 'string' AND NOT public.item_da_comanda_cancelado(e)), '{}'::jsonb)
    FROM jsonb_array_elements(v_items) e
  ON CONFLICT (tenant_id, comanda_id) WHERE encerrado_em IS NULL DO NOTHING
  RETURNING * INTO v_pedido;

  IF v_pedido.id IS NULL THEN
    SELECT p.* INTO v_pedido
      FROM public.pedidos_de_conta p
     WHERE p.tenant_id = v_tenant
       AND p.comanda_id = p_comanda_id
       AND p.encerrado_em IS NULL;
    -- Outro aparelho encerrou o pedido entre um comando e o outro.
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Outro aparelho mexeu neste pedido de conta agora. Toque de novo.'
        USING ERRCODE = 'no_data_found';
    END IF;
  END IF;

  RETURN public.pedido_de_conta_json(v_pedido);
END;
$$;

COMMENT ON FUNCTION public.pedir_conta(text) IS
  'O garçom avisa o caixa de que a mesa pediu a conta. Um pedido aberto por comanda; não toca na comanda. Exige a permissão de tirar pedidos ou a Frente de Caixa.';

REVOKE ALL ON FUNCTION public.pedir_conta(text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.pedir_conta(text) TO authenticated;

-- ── 5. Conta entregue, ou pedido cancelado ─────────────────────────
-- Pelo id do pedido, e não pelo da comanda: a tela atrasada de um aparelho não
-- encerra o pedido novo que outro acabou de fazer. O que já estava encerrado
-- responde do mesmo jeito, sem mudar quem encerrou.
CREATE OR REPLACE FUNCTION public.encerrar_pedido_de_conta(p_pedido_id uuid, p_desfecho text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant uuid := public.tenant_atual_id();
  v_quem   record;
  v_pedido public.pedidos_de_conta;
BEGIN
  SELECT q.id, q.nome, q.no_caixa INTO v_quem FROM public.conta_quem_pede() q;

  IF p_desfecho IS NULL OR p_desfecho NOT IN ('entregue', 'cancelado') THEN
    RAISE EXCEPTION 'Escolha se a conta foi entregue ou se o pedido foi cancelado.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_desfecho = 'entregue' AND v_quem.no_caixa IS NOT TRUE THEN
    RAISE EXCEPTION 'Só quem tem a Frente de Caixa marca a conta como entregue.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  UPDATE public.pedidos_de_conta p
     SET encerrado_em = now(), desfecho = p_desfecho, encerrado_por = v_quem.nome, encerrado_por_id = v_quem.id
   WHERE p.id = p_pedido_id
     AND p.tenant_id = v_tenant
     AND p.encerrado_em IS NULL
  RETURNING p.* INTO v_pedido;

  IF v_pedido.id IS NULL THEN
    SELECT p.* INTO v_pedido
      FROM public.pedidos_de_conta p
     WHERE p.id = p_pedido_id
       AND p.tenant_id = v_tenant;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Este pedido de conta não foi encontrado. Atualize a tela e tente de novo.'
        USING ERRCODE = 'no_data_found';
    END IF;
  END IF;

  RETURN public.pedido_de_conta_json(v_pedido);
END;
$$;

COMMENT ON FUNCTION public.encerrar_pedido_de_conta(uuid, text) IS
  'Encerra um pedido de conta: entregue (só quem tem a Frente de Caixa) ou cancelado (quem tira pedidos). Não toca na comanda.';

REVOKE ALL ON FUNCTION public.encerrar_pedido_de_conta(uuid, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.encerrar_pedido_de_conta(uuid, text) TO authenticated;

-- ── Conferência ───────────────────────────────────────────────────
-- Nada aqui escreve em tabela.
DO $conf$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.pedidos_de_conta'::regclass)
     OR (SELECT count(*) FROM pg_policies
          WHERE schemaname = 'public' AND tablename = 'pedidos_de_conta' AND permissive = 'RESTRICTIVE'
            AND policyname IN ('pedidos_de_conta_tenant_isolation', 'pedidos_de_conta_assinatura')) <> 2 THEN
    RAISE EXCEPTION 'pedidos_de_conta ficou sem o isolamento por estabelecimento ou sem a regra da mensalidade.';
  END IF;
  IF has_table_privilege('authenticated', 'public.pedidos_de_conta', 'INSERT, UPDATE, DELETE')
     OR has_table_privilege('anon', 'public.pedidos_de_conta', 'SELECT, INSERT, UPDATE, DELETE') THEN
    RAISE EXCEPTION 'pedidos_de_conta ficou aberta para gravação direta ou para visitante.';
  END IF;
  IF has_function_privilege('anon', 'public.pedir_conta(text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.encerrar_pedido_de_conta(uuid, text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.conta_quem_pede()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.pedido_de_conta_json(public.pedidos_de_conta)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Uma função do pedido de conta ficou aberta para quem não devia.';
  END IF;
  -- O pagamento não pode depender daqui: nenhuma chave estrangeira entre as duas.
  IF EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE contype = 'f' AND conrelid = 'public.pedidos_de_conta'::regclass AND confrelid = 'public.pending'::regclass
  ) THEN
    RAISE EXCEPTION 'pedidos_de_conta aponta para pending: a venda passaria a depender do pedido de conta.';
  END IF;
END
$conf$;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270312_pedir_a_conta');
