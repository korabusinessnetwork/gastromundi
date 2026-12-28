-- ══════════════════════════════════════════════════════════════════
-- 20270310 · A taxa da maquininha e o prazo para o dinheiro cair, por forma
--            de pagamento. Rodada 250 (specs/taxa-da-maquininha.md).
--
-- O PROBLEMA
-- O Financeiro mostrava lucro maior do que o real: não descontava o que a
-- maquininha fica de cada venda, nem dizia quanto do que foi vendido ainda não
-- caiu na conta.
--
-- POR QUE NÃO É A CONFIG
-- A config é lida por todo cargo (o garçom veria as taxas), é gravada em listas
-- inteiras, com quem salva por último apagando o que o outro mudou (TD061), e não
-- guarda histórico. Aqui a taxa tem dia para começar: mudar hoje não reescreve o
-- lucro dos meses passados.
--
-- O QUE ESTA MIGRATION FAZ
--   1. taxas_pagamento: uma linha por mudança, nunca reescrita nem apagada. Vale
--      sempre a última que foi salva (o maior id), do vale_desde dela em diante;
--      vale_desde vazio quer dizer que vale também para as vendas de antes. A
--      conta de qual taxa vale em cada dia mora em
--      src/features/financeiro/regras/taxas.js. A própria linha é o registro de
--      quem mudou e quando.
--   2. Leitura: gerente e administrador, que são os cargos que o banco já deixa
--      ler o Financeiro (lancamentos_all_gerencia) e mudar as formas de pagamento
--      (config_write_gerente_admin). O login e o id de quem mudou não são lidos
--      pelo app, só o nome.
--   3. taxa_pagamento_quem_muda(): gerente ou administrador pelo token E pelo
--      cadastro ativo do login neste estabelecimento, com a mensalidade em dia.
--   4. salvar_taxa_pagamento(...): a única que grava. Recebe o estabelecimento da
--      tela e recusa se o login do navegador for de outro (outra aba entrou em
--      outra loja). Sem dia escolhido, vale a partir de hoje no fuso do
--      estabelecimento, pela hora do servidor. A mesma taxa de novo não vira
--      linha, e a resposta diz desde quando ela já vale. A mesma taxa com um dia
--      depois do marcado adia a mudança: até lá volta a valer a de antes.
--
-- Só leitura para o dinheiro: nada aqui cria lançamento nem mexe em venda.
--
-- O app novo funciona igual a antes enquanto esta migration não estiver aplicada:
-- a leitura diz que a tabela não existe e o Financeiro mostra o lucro como sempre.
-- A ordem segura é publicar o app e depois rodar esta migration.
--
-- Idempotente: CREATE TABLE IF NOT EXISTS, CREATE OR REPLACE, DROP POLICY IF
-- EXISTS. RODAR MANUALMENTE no SQL Editor, depois do deploy do app.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. As taxas ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.taxas_pagamento (
  id         bigint       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id  uuid         NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  metodo     text         NOT NULL,
  taxa       numeric(5,2) NOT NULL,
  dias       integer      NOT NULL,
  vale_desde date,
  quem       text         NOT NULL,
  quem_nome  text         NOT NULL,
  quem_auth  uuid,
  quando     timestamptz  NOT NULL DEFAULT now(),
  -- Dinheiro e fiado não passam na maquininha.
  CONSTRAINT taxas_pagamento_metodo CHECK (length(metodo) BETWEEN 1 AND 200 AND metodo NOT IN ('dinheiro', 'fiado')),
  CONSTRAINT taxas_pagamento_taxa CHECK (taxa BETWEEN 0 AND 100),
  CONSTRAINT taxas_pagamento_dias CHECK (dias BETWEEN 0 AND 60),
  CONSTRAINT taxas_pagamento_vale_desde CHECK (vale_desde BETWEEN DATE '2020-01-01' AND DATE '2200-01-01')
);

CREATE INDEX IF NOT EXISTS taxas_pagamento_tenant_idx ON public.taxas_pagamento (tenant_id, metodo, id DESC);

COMMENT ON TABLE public.taxas_pagamento IS
  'Taxa da maquininha e prazo para o dinheiro cair, por forma de pagamento (20270310). Uma linha por mudança, nunca reescrita: vale a de maior id, do vale_desde dela em diante. Só salvar_taxa_pagamento grava; gerente e administrador leem.';
COMMENT ON COLUMN public.taxas_pagamento.vale_desde IS
  'O dia da venda em que a taxa começa a valer, no fuso do estabelecimento. Vazio: vale também para todas as vendas de antes.';
COMMENT ON COLUMN public.taxas_pagamento.dias IS
  'Em quantos dias corridos o dinheiro cai na conta. 0 é na hora. Até 60, para caber nos 90 dias de vendas que o app carrega.';

-- ── 2. Quem lê ────────────────────────────────────────────────────
ALTER TABLE public.taxas_pagamento ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.taxas_pagamento FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT (id, tenant_id, metodo, taxa, dias, vale_desde, quem_nome, quando) ON public.taxas_pagamento TO authenticated;

DROP POLICY IF EXISTS taxas_pagamento_select_gerencia ON public.taxas_pagamento;
CREATE POLICY taxas_pagamento_select_gerencia ON public.taxas_pagamento FOR SELECT
  USING ((auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('gerente', 'admin'));

DROP POLICY IF EXISTS taxas_pagamento_tenant_isolation ON public.taxas_pagamento;
CREATE POLICY taxas_pagamento_tenant_isolation ON public.taxas_pagamento AS RESTRICTIVE FOR ALL
  USING (tenant_id = public.tenant_atual_id())
  WITH CHECK (tenant_id = public.tenant_atual_id());

-- A mensalidade, como nas tabelas da operação (20260720). As de escrita valem
-- mesmo sem ninguém ter permissão de gravar: seguram uma permissão dada por engano.
DROP POLICY IF EXISTS taxas_pagamento_assinatura_select ON public.taxas_pagamento;
CREATE POLICY taxas_pagamento_assinatura_select ON public.taxas_pagamento AS RESTRICTIVE FOR SELECT
  USING (public.assinatura_atual_ativa());
DROP POLICY IF EXISTS taxas_pagamento_assinatura_insert ON public.taxas_pagamento;
CREATE POLICY taxas_pagamento_assinatura_insert ON public.taxas_pagamento AS RESTRICTIVE FOR INSERT
  WITH CHECK (public.assinatura_atual_ativa());
DROP POLICY IF EXISTS taxas_pagamento_assinatura_update ON public.taxas_pagamento;
CREATE POLICY taxas_pagamento_assinatura_update ON public.taxas_pagamento AS RESTRICTIVE FOR UPDATE
  USING (public.assinatura_atual_ativa()) WITH CHECK (public.assinatura_atual_ativa());
DROP POLICY IF EXISTS taxas_pagamento_assinatura_delete ON public.taxas_pagamento;
CREATE POLICY taxas_pagamento_assinatura_delete ON public.taxas_pagamento AS RESTRICTIVE FOR DELETE
  USING (public.assinatura_atual_ativa());

-- ── 3. Quem pode mudar ────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.taxa_pagamento_quem_muda(OUT quem text, OUT quem_nome text)
RETURNS record
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_tenant uuid := public.tenant_atual_id();
BEGIN
  -- O cargo do token e o cadastro do login neste estabelecimento, ativo e ainda
  -- na gerência: o desligado ou rebaixado, com o token valendo, não passa.
  IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') IN ('gerente', 'admin') THEN
    SELECT u.username, COALESCE(NULLIF(btrim(u.name), ''), u.username) INTO quem, quem_nome
      FROM public.users u
     WHERE u.auth_id = auth.uid()
       AND u.tenant_id = v_tenant
       AND u.active IS TRUE
       AND u.role IN ('gerente', 'admin')
     ORDER BY u.id
     LIMIT 1;
  END IF;
  IF quem IS NULL THEN
    RAISE EXCEPTION 'Só o gerente ou o administrador pode mudar as taxas.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.taxa_pagamento_quem_muda() FROM PUBLIC, anon, authenticated, service_role;

-- ── 4. Salvar ─────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.salvar_taxa_pagamento(
  p_estabelecimento uuid,
  p_metodo          text,
  p_taxa            numeric,
  p_dias            integer,
  p_vale_desde      date    DEFAULT NULL,
  p_anteriores      boolean DEFAULT false
)
RETURNS json
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_quem   record;
  v_tenant uuid := public.tenant_atual_id();
  v_fuso   text;
  v_hoje   date;
  v_desde  date;
  v_comeco date;
  v_ultima public.taxas_pagamento%ROWTYPE;
  v_mudou  boolean;
BEGIN
  SELECT * INTO v_quem FROM public.taxa_pagamento_quem_muda();

  IF p_estabelecimento IS DISTINCT FROM v_tenant THEN
    RAISE EXCEPTION 'Outra aba deste navegador entrou em outro estabelecimento. Nada foi alterado, saia e entre de novo.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- As três de fábrica que passam na maquininha, ou uma criada por este
  -- estabelecimento (a lista da tela de Meios de Pagamento).
  IF p_metodo IS NULL OR (p_metodo NOT IN ('credito', 'debito', 'pix') AND NOT EXISTS (
    SELECT 1
      FROM public.config c,
           jsonb_array_elements(CASE WHEN jsonb_typeof(c.value) = 'array' THEN c.value ELSE '[]'::jsonb END) AS m
     WHERE c.tenant_id = v_tenant AND c.key = 'metodos_custom' AND m ->> 'id' = p_metodo
  )) THEN
    RAISE EXCEPTION 'Esta forma de pagamento não está mais no cadastro. Atualize a tela e tente de novo.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_taxa IS NULL OR NOT (p_taxa BETWEEN 0 AND 100) OR p_taxa <> round(p_taxa, 2) THEN
    RAISE EXCEPTION 'A taxa vai de 0 a 100, com até duas casas depois da vírgula.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_dias IS NULL OR p_dias NOT BETWEEN 0 AND 60 THEN
    RAISE EXCEPTION 'O prazo vai de 0 a 60 dias.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT cd.fuso INTO v_fuso FROM public.config_delivery cd WHERE cd.tenant_id = v_tenant;
  v_hoje := timezone(public.fuso_valido(v_fuso), now())::date;
  IF p_anteriores IS NOT TRUE THEN
    v_desde := COALESCE(p_vale_desde, v_hoje);
    -- Um dia a mais que a tela: o relógio do aparelho pode estar na frente.
    IF v_desde NOT BETWEEN DATE '2020-01-01' AND v_hoje + 366 THEN
      RAISE EXCEPTION 'Escolha um dia, no máximo daqui a um ano.'
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
  END IF;

  -- Uma mudança por vez no estabelecimento: a última que se compara é mesmo a última.
  PERFORM pg_advisory_xact_lock(hashtextextended('taxas_pagamento:' || v_tenant::text, 0));

  -- A última salva vale do dia dela em diante. Se já é esta e já vale no dia
  -- escolhido, nada muda.
  SELECT t.* INTO v_ultima FROM public.taxas_pagamento t
   WHERE t.tenant_id = v_tenant AND t.metodo = p_metodo
   ORDER BY t.id DESC LIMIT 1;
  v_mudou := v_ultima.id IS NULL
    OR (v_ultima.taxa, v_ultima.dias) IS DISTINCT FROM (p_taxa, p_dias)
    OR COALESCE(v_ultima.vale_desde, '-infinity'::date) > COALESCE(v_desde, '-infinity'::date);

  -- A não ser que ela ainda esteja marcada para depois: um dia mais para a frente
  -- é adiar. A que valia na véspera é salva de novo, igual, e cancela a marcada.
  IF NOT v_mudou AND v_ultima.vale_desde > v_hoje AND v_desde > v_ultima.vale_desde THEN
    INSERT INTO public.taxas_pagamento (tenant_id, metodo, taxa, dias, vale_desde, quem, quem_nome, quem_auth)
    SELECT v_tenant, p_metodo, t.taxa, t.dias, t.vale_desde, v_quem.quem, v_quem.quem_nome, auth.uid()
      FROM public.taxas_pagamento t
     WHERE t.tenant_id = v_tenant AND t.metodo = p_metodo
       AND COALESCE(t.vale_desde, '-infinity'::date) < v_ultima.vale_desde
     ORDER BY t.id DESC LIMIT 1;
    v_mudou := FOUND;  -- sem nenhuma antes, não há o que valer até lá
  END IF;

  IF v_mudou THEN
    -- Se a da véspera já é esta mesma, ela só continua, do dia em que começou: o
    -- vale_desde da última é sempre o começo de verdade dela.
    SELECT CASE WHEN (t.taxa, t.dias) = (p_taxa, p_dias) THEN t.vale_desde ELSE v_desde END INTO v_comeco
      FROM public.taxas_pagamento t
     WHERE t.tenant_id = v_tenant AND t.metodo = p_metodo
       AND COALESCE(t.vale_desde, '-infinity'::date) < v_desde
     ORDER BY t.id DESC LIMIT 1;
    IF FOUND THEN v_desde := v_comeco; END IF;
    INSERT INTO public.taxas_pagamento (tenant_id, metodo, taxa, dias, vale_desde, quem, quem_nome, quem_auth)
    VALUES (v_tenant, p_metodo, p_taxa, p_dias, v_desde, v_quem.quem, v_quem.quem_nome, auth.uid());
  ELSE
    v_desde := v_ultima.vale_desde;
  END IF;

  RETURN json_build_object('mudou', v_mudou, 'metodo', p_metodo, 'taxa', p_taxa, 'dias', p_dias, 'vale_desde', v_desde);
END;
$$;

REVOKE ALL ON FUNCTION public.salvar_taxa_pagamento(uuid, text, numeric, integer, date, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salvar_taxa_pagamento(uuid, text, numeric, integer, date, boolean) TO authenticated;

SELECT public.vigia_aceitar('20270310_taxas_dos_meios_de_pagamento');
