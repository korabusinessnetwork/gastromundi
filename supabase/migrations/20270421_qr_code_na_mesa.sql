-- ══════════════════════════════════════════════════════════════════
-- 20270421 · QR Code na mesa: o cardápio do salão, chamar o garçom e pedir a
--            conta pelo celular do cliente (rodada 301, specs/qr-code-na-mesa.md)
--
-- O QUE ENTRA
-- O cliente aponta a câmera para o QR Code da mesa e, sem login, vê o cardápio
-- do salão, chama o garçom e pede a conta. São as primeiras funções da mesa
-- abertas para visitante, então o desenho é o da segurança:
--
-- 1. O CÓDIGO é aleatório (128 bits, 22 letras), um por mesa, e é a única coisa
--    que a página manda. Não é o número da mesa e não diz de que loja é. Mora em
--    tabela própria, só do servidor: em mesas ele iria junto no tempo real para
--    todos os aparelhos. Só a gestão o recebe, por função, e pode trocar.
-- 2. O VISITANTE só alcança três funções: mesa_publica (a página), mesa_situacao
--    (a consulta de tempos em tempos) e mesa_chamar. QR Code antigo, de mesa
--    excluída, de loja desligada, sem o módulo no plano, com a mensalidade
--    bloqueada ou inventado respondem todos NULL. Nenhuma delas devolve comanda,
--    item da conta, total, nome de cliente nem de funcionário, id ou loja.
-- 3. O CARDÁPIO é o do salão, e não o do delivery: produto ativo e com preço,
--    fora das categorias internas, só nas categorias que o dono escolheu (produto
--    de consumo da equipe é comum). A foto e a descrição são emprestadas do
--    delivery quando existem. O que acabou na cozinha aparece marcado.
-- 4. O CHAMADO é uma linha por mesa e motivo, regravada a cada vez: a tabela não
--    cresce com os chamados, e abuso não a enche. Repetir devolve o que está
--    aberto; sem resposta em cinco minutos a mesa pode insistir, e a mesma linha é
--    renovada (a equipe é avisada outra vez): o garçom costuma ir à mesa sem tocar
--    em "Já vou". Depois de atendido há dois minutos de intervalo; o que ninguém
--    viu vence em duas horas; e há limite por origem de rede, que cresce com o
--    número de mesas porque o salão inteiro costuma sair pelo mesmo Wi-Fi. Com o
--    caixa fechado ninguém da equipe vê a tela de comandas, então não entra.
-- 5. PEDIR A CONTA com uma comanda na mesa grava em pedidos_de_conta com origem
--    'cliente', pela mesma função que a pedir_conta da equipe passa a usar
--    (registrar_pedido_de_conta, extraída dela sem mudar nenhuma recusa). Com mais
--    de uma comanda, ou quando a mesa foi escrita de um jeito que serve para duas
--    ("Mesa 5" com as mesas 5 e 05 cadastradas), o banco não adivinha: vira um
--    chamado do garçom com o motivo 'conta', que guarda de quais comandas é e
--    deixa de valer quando a última delas sai do caixa. O pedido de uma comanda só
--    responde pela mesa quando nenhuma outra comanda dela está sem pedir.
-- 6. NADA DAQUI RODA NA VENDA: nenhum gatilho em pending, nenhuma chave
--    estrangeira para ela, nenhuma trava na linha da comanda.
--
-- O QUE MUDA NO QUE JÁ EXISTE
-- pedir_conta (20270312) passa a chamar a função extraída: as mesmas
-- conferências, na mesma ordem, com as mesmas frases. pedido_de_conta_json ganha
-- 'origem'. O app publicado antes continua lendo tudo: pedido_por do cliente é
-- "O cliente", e a tela antiga escreve "O cliente avisou". Gravar em mesas passa a
-- exigir a gestão ativa agora no cadastro (seção 10), porque excluir a mesa mata o QR
-- Code impresso dela.
--
-- RLS: chamados_da_mesa com leitura para a equipe (menos o que já venceu) e as
-- RESTRICTIVE de isolamento e da mensalidade; mesa_qr_config com leitura só da gestão e as duas RESTRICTIVE;
-- mesa_qr_codigos e mesa_qr_origens só do servidor, com a RESTRICTIVE. Nenhuma
-- com escrita pelo app. mesas ganha as três travas da gestão ativa.
--
-- Precisa da 20270313 e da 20270314, já aplicadas: usa as funções delas.
--
-- Idempotente. RODAR DEPOIS do deploy do app (a tela nova funciona sem ela, só não
-- mostra os chamados, e a configuração diz que ainda não está disponível).
-- ══════════════════════════════════════════════════════════════════

-- ── 1. As tabelas ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.mesa_qr_config (
  tenant_id       uuid        PRIMARY KEY DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) ON DELETE CASCADE,
  ligado          boolean     NOT NULL DEFAULT false,
  categorias      text[]      NOT NULL DEFAULT '{}'::text[],
  atualizado_em   timestamptz NOT NULL DEFAULT now(),
  atualizado_por  text
);

COMMENT ON TABLE public.mesa_qr_config IS
  'QR Code na mesa, por estabelecimento: ligado ou não, e as categorias que o cliente vê. Sem linha: desligado. Escrita só por salvar_qr_da_mesa.';

CREATE TABLE IF NOT EXISTS public.mesa_qr_codigos (
  tenant_id  uuid        NOT NULL,
  mesa       text        NOT NULL,
  codigo     text        NOT NULL,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, mesa),
  CONSTRAINT mesa_qr_codigos_mesa_fkey FOREIGN KEY (tenant_id, mesa)
    REFERENCES public.mesas (tenant_id, numero) ON UPDATE CASCADE ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS mesa_qr_codigos_codigo_idx ON public.mesa_qr_codigos (codigo);

COMMENT ON TABLE public.mesa_qr_codigos IS
  'O código do QR Code de cada mesa. Quem tem o código chama o garçom daquela mesa, então só o servidor lê; a gestão recebe por codigos_das_mesas. Trocar o código, ou excluir a mesa, mata o QR Code impresso.';

-- A impressão da origem de rede de cada chamado, por uma hora, no molde de
-- delivery_origens. O endereço nunca é guardado.
CREATE TABLE IF NOT EXISTS public.mesa_qr_origens (
  id           bigserial   PRIMARY KEY,
  tenant_id    uuid        NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  origem_hash  text        NOT NULL,
  criado_em    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mesa_qr_origens_contagem_idx ON public.mesa_qr_origens (tenant_id, origem_hash, criado_em);
CREATE INDEX IF NOT EXISTS mesa_qr_origens_limpeza_idx ON public.mesa_qr_origens (criado_em);

-- A chave é só o id, e não (loja, mesa, motivo): no modo antigo do tempo real a
-- exclusão chega a todos os aparelhos de todas as lojas com a chave da linha.
CREATE TABLE IF NOT EXISTS public.chamados_da_mesa (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid        NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) ON DELETE CASCADE,
  mesa             text        NOT NULL,
  motivo           text        NOT NULL CHECK (motivo IN ('garcom', 'conta')),
  vez              integer     NOT NULL DEFAULT 1,
  chamado_em       timestamptz NOT NULL DEFAULT now(),
  esperando_desde  timestamptz NOT NULL DEFAULT now(),
  comandas         jsonb,
  atendido_em      timestamptz,
  atendido_por     text,
  atendido_por_id  bigint,
  CONSTRAINT chamados_da_mesa_um_por_motivo UNIQUE (tenant_id, mesa, motivo),
  CONSTRAINT chamados_da_mesa_mesa_fkey FOREIGN KEY (tenant_id, mesa)
    REFERENCES public.mesas (tenant_id, numero) ON UPDATE CASCADE ON DELETE CASCADE
);

COMMENT ON TABLE public.chamados_da_mesa IS
  'O último chamado de cada mesa pelo QR Code, um por motivo. Aberto enquanto atendido_em está vazio e chamado_em tem menos de duas horas. Escrita só por mesa_chamar e atender_chamado_da_mesa.';
COMMENT ON COLUMN public.chamados_da_mesa.motivo IS
  'garcom: chamou o garçom; conta: pediu a conta, e a mesa tem mais de uma comanda ou não deu para saber qual é a dela.';
COMMENT ON COLUMN public.chamados_da_mesa.vez IS
  'Sobe a cada chamado novo da mesma mesa e motivo, e quando a mesa insiste. Quem atende manda a vez que viu: a tela atrasada não encerra o chamado novo.';
COMMENT ON COLUMN public.chamados_da_mesa.esperando_desde IS
  'O primeiro toque desta espera. chamado_em é o último, de onde correm os prazos. Quando a mesa insiste só ele muda, e ela não perde o lugar na fila.';
COMMENT ON COLUMN public.chamados_da_mesa.comandas IS
  'Só no motivo conta: os ids de pending que estavam na mesa sem ter pedido a conta quando ela pediu, sem chave estrangeira. O chamado vale enquanto uma delas está aberta: a conta do cliente que já pagou não fica para o seguinte.';

ALTER TABLE public.mesa_qr_config   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mesa_qr_codigos  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mesa_qr_origens  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chamados_da_mesa ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.mesa_qr_config, public.mesa_qr_codigos, public.mesa_qr_origens, public.chamados_da_mesa
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE public.mesa_qr_origens_id_seq FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.mesa_qr_config TO authenticated;
GRANT SELECT ON public.chamados_da_mesa TO authenticated;

DROP POLICY IF EXISTS mesa_qr_config_select_gerencia ON public.mesa_qr_config;
CREATE POLICY mesa_qr_config_select_gerencia ON public.mesa_qr_config FOR SELECT
  USING ((auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('gerente', 'admin'));
-- Todos os cargos leem os chamados, como a comanda. O vencido não sai daqui: quem
-- sabe a hora é o banco, e o aparelho com o relógio errado esconderia o chamado que
-- acabou de chegar se tivesse de julgar sozinho.
DROP POLICY IF EXISTS chamados_da_mesa_select_auth ON public.chamados_da_mesa;
CREATE POLICY chamados_da_mesa_select_auth ON public.chamados_da_mesa FOR SELECT
  USING (auth.role() = 'authenticated' AND chamado_em > now() - interval '2 hours');

DROP POLICY IF EXISTS mesa_qr_config_tenant_isolation ON public.mesa_qr_config;
CREATE POLICY mesa_qr_config_tenant_isolation ON public.mesa_qr_config AS RESTRICTIVE FOR ALL
  USING (tenant_id = public.tenant_atual_id())
  WITH CHECK (tenant_id = public.tenant_atual_id());
DROP POLICY IF EXISTS mesa_qr_codigos_tenant_isolation ON public.mesa_qr_codigos;
CREATE POLICY mesa_qr_codigos_tenant_isolation ON public.mesa_qr_codigos AS RESTRICTIVE FOR ALL
  USING (tenant_id = public.tenant_atual_id())
  WITH CHECK (tenant_id = public.tenant_atual_id());
DROP POLICY IF EXISTS mesa_qr_origens_tenant_isolation ON public.mesa_qr_origens;
CREATE POLICY mesa_qr_origens_tenant_isolation ON public.mesa_qr_origens AS RESTRICTIVE FOR ALL
  USING (tenant_id = public.tenant_atual_id())
  WITH CHECK (tenant_id = public.tenant_atual_id());
DROP POLICY IF EXISTS chamados_da_mesa_tenant_isolation ON public.chamados_da_mesa;
CREATE POLICY chamados_da_mesa_tenant_isolation ON public.chamados_da_mesa AS RESTRICTIVE FOR ALL
  USING (tenant_id = public.tenant_atual_id())
  WITH CHECK (tenant_id = public.tenant_atual_id());

DROP POLICY IF EXISTS mesa_qr_config_assinatura ON public.mesa_qr_config;
CREATE POLICY mesa_qr_config_assinatura ON public.mesa_qr_config AS RESTRICTIVE FOR ALL
  USING (public.assinatura_atual_ativa())
  WITH CHECK (public.assinatura_atual_ativa());
DROP POLICY IF EXISTS chamados_da_mesa_assinatura ON public.chamados_da_mesa;
CREATE POLICY chamados_da_mesa_assinatura ON public.chamados_da_mesa AS RESTRICTIVE FOR ALL
  USING (public.assinatura_atual_ativa())
  WITH CHECK (public.assinatura_atual_ativa());

-- ── 2. Tempo real ──────────────────────────────────────────────────
-- Só o chamado, no canal geral do estabelecimento (gm:<tenant>), que todos os
-- cargos leem. O visitante não abre canal: consulta mesa_situacao.
DROP TRIGGER IF EXISTS gm_transmitir ON public.chamados_da_mesa;
CREATE TRIGGER gm_transmitir AFTER INSERT OR UPDATE OR DELETE ON public.chamados_da_mesa
  FOR EACH ROW EXECUTE FUNCTION public.gm_transmitir_mudanca();

DO $pub$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
     WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'chamados_da_mesa'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chamados_da_mesa;
  END IF;
END;
$pub$;

-- ── 3. O pedido de conta, comum à equipe e ao cliente ──────────────
CREATE OR REPLACE FUNCTION public.comanda_tem_item_ativo(p_items jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_items) = 'array' THEN p_items ELSE '[]'::jsonb END) e
     WHERE jsonb_typeof(e) = 'object' AND NOT public.item_da_comanda_cancelado(e)
  );
$$;

REVOKE ALL ON FUNCTION public.comanda_tem_item_ativo(jsonb) FROM PUBLIC, anon, authenticated, service_role;

-- O corpo da pedir_conta (20270312), da conferência da comanda em diante, sem
-- mudar nenhuma recusa. Quem chama já conferiu quem está pedindo e de que
-- estabelecimento: esta função não confere, e por isso só o servidor a executa.
CREATE OR REPLACE FUNCTION public.registrar_pedido_de_conta(p_tenant uuid, p_comanda_id text, p_origem text, p_por text, p_por_id bigint)
RETURNS public.pedidos_de_conta
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_items  jsonb;
  v_autor  text;
  v_pedido public.pedidos_de_conta;
BEGIN
  -- Leitura comum, sem travar a linha: o pagamento nunca espera este aviso. Se a
  -- comanda for paga neste instante, o pedido fica sem comanda e nenhuma tela o
  -- mostra.
  SELECT CASE WHEN jsonb_typeof(c.items) = 'array' THEN c.items ELSE '[]'::jsonb END, c.created_by
    INTO v_items, v_autor
    FROM public.pending c
   WHERE c.id = p_comanda_id
     AND c.tenant_id = p_tenant
     AND c.status NOT IN ('closed', 'cancelada');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Esta comanda não está mais aberta no caixa.'
      USING ERRCODE = 'no_data_found';
  END IF;
  IF v_autor = 'delivery' THEN
    RAISE EXCEPTION 'Pedido do delivery não tem conta para pedir.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF NOT public.comanda_tem_item_ativo(v_items) THEN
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
      WHERE x.tenant_id = p_tenant
        AND x.encerrado_em IS NULL
        AND NOT EXISTS (SELECT 1 FROM public.pending c WHERE c.id = x.comanda_id AND c.tenant_id = p_tenant)
        FOR UPDATE SKIP LOCKED
   );

  INSERT INTO public.pedidos_de_conta (tenant_id, comanda_id, origem, pedido_por, pedido_por_id, itens_no_pedido)
  SELECT p_tenant, p_comanda_id, p_origem, p_por, p_por_id,
         COALESCE(jsonb_object_agg(e ->> 'uid', COALESCE(e -> 'qty', '1'::jsonb))
                    FILTER (WHERE jsonb_typeof(e -> 'uid') = 'string' AND NOT public.item_da_comanda_cancelado(e)), '{}'::jsonb)
    FROM jsonb_array_elements(v_items) e
  ON CONFLICT (tenant_id, comanda_id) WHERE encerrado_em IS NULL DO NOTHING
  RETURNING * INTO v_pedido;

  IF v_pedido.id IS NULL THEN
    SELECT p.* INTO v_pedido
      FROM public.pedidos_de_conta p
     WHERE p.tenant_id = p_tenant
       AND p.comanda_id = p_comanda_id
       AND p.encerrado_em IS NULL;
    -- Outro aparelho encerrou o pedido entre um comando e o outro.
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Outro aparelho mexeu neste pedido de conta agora. Toque de novo.'
        USING ERRCODE = 'no_data_found';
    END IF;
  END IF;

  RETURN v_pedido;
END;
$$;

COMMENT ON FUNCTION public.registrar_pedido_de_conta(uuid, text, text, text, bigint) IS
  'Só do servidor: abre (ou devolve) o pedido de conta de uma comanda. Não confere quem pede: isso é da pedir_conta (equipe) e da mesa_chamar (cliente).';

REVOKE ALL ON FUNCTION public.registrar_pedido_de_conta(uuid, text, text, text, bigint) FROM PUBLIC, anon, authenticated, service_role;

-- Vem de 20270312. Só entra 'origem'.
CREATE OR REPLACE FUNCTION public.pedido_de_conta_json(p public.pedidos_de_conta)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'id',              p.id,
    'comanda_id',      p.comanda_id,
    'origem',          p.origem,
    'pedido_em',       p.pedido_em,
    'pedido_por',      p.pedido_por,
    'itens_no_pedido', p.itens_no_pedido,
    'encerrado_em',    p.encerrado_em,
    'desfecho',        p.desfecho
  );
$$;

REVOKE ALL ON FUNCTION public.pedido_de_conta_json(public.pedidos_de_conta) FROM PUBLIC, anon, authenticated, service_role;

-- Vem de 20270312: confere quem pede antes de tudo, e o resto é a função comum.
CREATE OR REPLACE FUNCTION public.pedir_conta(p_comanda_id text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quem record;
BEGIN
  SELECT q.id, q.nome INTO v_quem FROM public.conta_quem_pede() q;
  RETURN public.pedido_de_conta_json(
    public.registrar_pedido_de_conta(public.tenant_atual_id(), p_comanda_id, 'equipe', v_quem.nome, v_quem.id));
END;
$$;

REVOKE ALL ON FUNCTION public.pedir_conta(text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.pedir_conta(text) TO authenticated;

-- ── 4. Qual comanda é da mesa ──────────────────────────────────────
-- A comanda guarda a mesa como texto digitado: "5", "05", "Mesa 5", "mesa nº 5".
CREATE OR REPLACE FUNCTION public.mesa_normalizada(p_mesa text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE WHEN s.nome ~ '^[0-9]+$' THEN COALESCE(NULLIF(ltrim(s.nome, '0'), ''), '0') ELSE s.nome END
    FROM (
      SELECT COALESCE(NULLIF(btrim(regexp_replace(t.nome, '^mesa\s*(n[ºo°.]{0,2}\s*(?=[0-9]))?[#:.-]*\s*', '')), ''), t.nome) AS nome
        FROM (
          SELECT regexp_replace(btrim(translate(
                   lower(COALESCE(p_mesa, '')),
                   'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ',
                   'aaaaaeeeeiiiiooooouuuucaaaaaeeeeiiiiooooouuuuc')), '\s+', ' ', 'g') AS nome
        ) t
    ) s;
$$;

REVOKE ALL ON FUNCTION public.mesa_normalizada(text) FROM PUBLIC, anon, authenticated, service_role;

-- As comandas abertas, com item, desta mesa. `certa` é falsa quando o que está
-- escrito na comanda também serve para outra mesa cadastrada; a escrita igual à de
-- outra mesa é dela, e não entra aqui.
-- `pedido_id` é a conta dela já pedida, pelo cliente ou pela equipe: a que está aberta,
-- ou a encerrada há menos de dez minutos. O que a equipe pediu e ela mesma cancelou não
-- é pedido, e na dúvida de que mesa é a comanda também não. O que o cliente pediu e a
-- equipe cancelou só conta sozinho. Havendo outra comanda, ele é de quem não pediu: a
-- página diria que a conta dele vem vindo, ou o chamado novo sairia sem a comanda dele.
CREATE OR REPLACE FUNCTION public.comandas_da_mesa(p_tenant uuid, p_mesa text)
RETURNS TABLE (comanda_id text, certa boolean, pedido_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT d.id, d.certa,
         CASE WHEN pedido.desfecho = 'cancelado'
                   AND bool_or(pedido.desfecho IS DISTINCT FROM 'cancelado') OVER () THEN NULL
              ELSE pedido.id END
    FROM (
      SELECT c.id,
             btrim(c.mesa) = btrim(p_mesa)
             OR NOT EXISTS (
                  SELECT 1 FROM public.mesas m
                   WHERE m.tenant_id = p_tenant AND m.numero <> p_mesa
                     AND public.mesa_normalizada(m.numero) = public.mesa_normalizada(p_mesa)
                ) AS certa
        FROM public.pending c
       WHERE c.tenant_id = p_tenant
         AND c.status NOT IN ('closed', 'cancelada')
         AND c.created_by IS DISTINCT FROM 'delivery'
         AND btrim(COALESCE(c.mesa, '')) <> ''
         AND public.mesa_normalizada(c.mesa) = public.mesa_normalizada(p_mesa)
         AND NOT EXISTS (
               SELECT 1 FROM public.mesas m
                WHERE m.tenant_id = p_tenant AND m.numero <> p_mesa AND btrim(m.numero) = btrim(c.mesa)
             )
         AND public.comanda_tem_item_ativo(c.items)
    ) d
    LEFT JOIN LATERAL (
      SELECT pc.id, pc.desfecho
        FROM public.pedidos_de_conta pc
       WHERE d.certa
         AND pc.tenant_id = p_tenant
         AND pc.comanda_id = d.id
         AND (pc.encerrado_em IS NULL
              OR (pc.encerrado_em > now() - interval '10 minutes'
                  AND (pc.desfecho = 'entregue' OR (pc.desfecho = 'cancelado' AND pc.origem = 'cliente'))))
       ORDER BY (pc.encerrado_em IS NULL) DESC, pc.encerrado_em DESC
       LIMIT 1
    ) pedido ON true;
$$;

REVOKE ALL ON FUNCTION public.comandas_da_mesa(uuid, text) FROM PUBLIC, anon, authenticated, service_role;

-- ── 5. O cardápio do salão ─────────────────────────────────────────
-- O que se vende na Frente de Caixa, na mesma arrumação dela: o combo entra na
-- categoria do produto principal (sem principal, em "Combos"), e o que substitui o
-- produto entra no lugar dele. p_categorias nulo é a prévia, com todas. O que
-- acabou vem marcado, e não some: o cliente que procura entende.
-- Nada além destas sete chaves sai daqui, porque a resposta é pública.
CREATE OR REPLACE FUNCTION public.cardapio_do_salao(p_tenant uuid, p_categorias text[])
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'nome',      i.nome,
           'preco',     i.preco,
           'categoria', i.categoria,
           'foto_url',  NULLIF(btrim(COALESCE(i.foto_url, '')), ''),
           'descricao', NULLIF(btrim(COALESCE(i.descricao, '')), ''),
           'acabou',    i.acabou,
           'inclui',    i.inclui
         ) ORDER BY i.categoria, i.ordem, i.nome), '[]'::jsonb)
    FROM (
      SELECT p.name AS nome, p.price AS preco, btrim(p.category) AS categoria, pd.foto_url, pd.descricao,
             COALESCE(pd.ordem, 0) AS ordem, public.produto_acabou(p.id, p_tenant) AS acabou, '[]'::jsonb AS inclui
        FROM public.products p
        LEFT JOIN public.produto_delivery pd ON pd.produto_id = p.id AND pd.tenant_id = p_tenant
       WHERE p.tenant_id = p_tenant
         AND p.active
         AND p.price > 0
         AND NOT public.categoria_interna(p.category)
         AND NOT EXISTS (
               SELECT 1 FROM public.combos cb
                WHERE cb.item_principal_id = p.id AND cb.tenant_id = p_tenant
                  AND cb.ativo AND cb.modo = 'substituir' AND cb.preco_total > 0
             )
      UNION ALL
      SELECT cb.nome, cb.preco_total, btrim(COALESCE(p.category, 'Combos')), cb.foto_url, cb.descricao,
             COALESCE(pd.ordem, 0), public.combo_acabou(cb.id, p_tenant),
             COALESCE((
               SELECT jsonb_agg(jsonb_build_object('nome', x.nome, 'qtd', x.qtd) ORDER BY x.ordem, x.nome)
                 FROM (
                   SELECT 0 AS ordem, p.name AS nome, 1 AS qtd WHERE p.id IS NOT NULL
                   UNION ALL
                   SELECT 1, pp.name, cp.quantidade
                     FROM public.combo_produtos cp
                     JOIN public.products pp ON pp.id = cp.produto_id AND pp.tenant_id = p_tenant
                    WHERE cp.combo_id = cb.id
                   UNION ALL
                   SELECT 2, s.nome, cs.quantidade
                     FROM public.combo_subprodutos cs
                     JOIN public.subprodutos s ON s.id = cs.subproduto_id AND s.tenant_id = p_tenant
                    WHERE cs.combo_id = cb.id
                 ) x
             ), '[]'::jsonb)
        FROM public.combos cb
        LEFT JOIN public.products p ON p.id = cb.item_principal_id AND p.tenant_id = p_tenant
        LEFT JOIN public.produto_delivery pd ON pd.produto_id = p.id AND pd.tenant_id = p_tenant
       WHERE cb.tenant_id = p_tenant
         AND cb.ativo
         AND cb.preco_total > 0
         AND (cb.item_principal_id IS NULL OR (p.active AND NOT public.categoria_interna(p.category)))
    ) i
   WHERE p_categorias IS NULL OR i.categoria = ANY (p_categorias);
$$;

COMMENT ON FUNCTION public.cardapio_do_salao(uuid, text[]) IS
  'Só do servidor: o cardápio do salão que a página da mesa mostra. A resposta é pública, então nenhum id, custo, estoque ou campo interno pode entrar nela.';

REVOKE ALL ON FUNCTION public.cardapio_do_salao(uuid, text[]) FROM PUBLIC, anon, authenticated, service_role;

-- ── 6. A situação da mesa ──────────────────────────────────────────
-- O que a página mostra dos dois botões: esperando, atendido ou cancelado, com a
-- hora no fuso do estabelecimento e quantos segundos faltam para poder tocar de
-- novo. É aqui que moram os prazos: sem resposta, a mesa pode insistir em cinco
-- minutos; o intervalo depois de atendido é de dois; a mesa volta ao começo em dez;
-- e o chamado vence em duas horas (o mesmo número da regra de leitura e do app).
-- de_novo_em nulo é a conta que já está na lista do caixa até alguém responder, e
-- insistir não mudaria nada. Se demorar, o cliente chama o garçom.
CREATE OR REPLACE FUNCTION public.situacao_da_mesa(p_tenant uuid, p_mesa text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caixa  jsonb;
  v_fuso   text;
  v_linhas jsonb := '{"garcom": null, "conta": null}'::jsonb;
  v        record;
BEGIN
  -- Aberto como abrir_caixa lê: true ou "true", e sem a chave é fechado. O app deixa o
  -- caixa aberto na tela de quem já vendia sem nunca o ter aberto (CoordenacaoDaCarga):
  -- lá os chamados só entram depois da primeira abertura, e a tela que liga o QR Code
  -- avisa e leva a abrir.
  SELECT c.value INTO v_caixa FROM public.config c WHERE c.tenant_id = p_tenant AND c.key = 'caixa_aberto';

  FOR v IN
    WITH da_mesa AS (SELECT * FROM public.comandas_da_mesa(p_tenant, p_mesa))
    SELECT DISTINCT ON (s.motivo) s.motivo, s.estado, s.quando,
           CASE WHEN s.solta_em IS NOT NULL THEN GREATEST(0, ceil(extract(epoch FROM s.solta_em - now())))::integer END AS de_novo_em
      FROM (
        SELECT ch.motivo, CASE WHEN ch.atendido_em IS NULL THEN 'esperando' ELSE 'atendido' END AS estado,
               COALESCE(ch.atendido_em, ch.chamado_em) AS quando,
               CASE WHEN ch.atendido_em IS NULL THEN ch.chamado_em + interval '5 minutes' ELSE ch.atendido_em + interval '2 minutes' END AS solta_em
          FROM public.chamados_da_mesa ch
         WHERE ch.tenant_id = p_tenant
           AND ch.mesa = p_mesa
           AND CASE WHEN ch.atendido_em IS NULL THEN ch.chamado_em > now() - interval '2 hours'
                    ELSE ch.atendido_em > now() - interval '10 minutes' END
           -- Pagas as comandas de quem pediu, o cliente seguinte não vê a conta do
           -- anterior, nem depois de ter a dele.
           AND (ch.motivo <> 'conta' OR EXISTS (SELECT 1 FROM da_mesa cm WHERE ch.comandas ? cm.comanda_id))
        UNION ALL
        -- A conta das comandas da mesa, pedida pelo cliente ou pela equipe. A comanda
        -- paga saiu de pending, e o pedido sai daqui com ela. Só vale para a mesa quando
        -- todas já pediram: quem está na comanda que ninguém pediu não pode ler que a
        -- conta dele vem vindo.
        SELECT 'conta', CASE WHEN pc.encerrado_em IS NULL THEN 'esperando' WHEN pc.desfecho = 'cancelado' THEN 'cancelado' ELSE 'atendido' END,
               COALESCE(pc.encerrado_em, pc.pedido_em), pc.encerrado_em + interval '2 minutes'
          FROM da_mesa cm
          JOIN public.pedidos_de_conta pc ON pc.id = cm.pedido_id
         WHERE NOT EXISTS (SELECT 1 FROM da_mesa falta WHERE falta.pedido_id IS NULL)
      ) s
     -- Entre dois à espera, o chamado, que tem hora para insistir: o pedido da equipe não
     -- tira da mesa a vez de chamar de novo.
     ORDER BY s.motivo, (s.estado = 'esperando') DESC, (s.solta_em IS NOT NULL) DESC, s.quando DESC
  LOOP
    IF v_fuso IS NULL THEN
      SELECT cd.fuso INTO v_fuso FROM public.config_delivery cd WHERE cd.tenant_id = p_tenant;
      -- fuso_valido lê a lista inteira de fusos: só para quem não está no padrão.
      v_fuso := CASE WHEN COALESCE(v_fuso, 'America/Sao_Paulo') = 'America/Sao_Paulo' THEN 'America/Sao_Paulo' ELSE public.fuso_valido(v_fuso) END;
    END IF;
    v_linhas := v_linhas || jsonb_build_object(v.motivo, jsonb_build_object(
      'estado',     v.estado,
      'hora',       to_char(v.quando AT TIME ZONE v_fuso, 'HH24:MI'),
      'de_novo_em', v.de_novo_em));
  END LOOP;

  RETURN v_linhas || jsonb_build_object('atendendo', COALESCE(v_caixa IN ('true'::jsonb, '"true"'::jsonb), false));
END;
$$;

REVOKE ALL ON FUNCTION public.situacao_da_mesa(uuid, text) FROM PUBLIC, anon, authenticated, service_role;

-- ── 7. As três portas do visitante ─────────────────────────────────
-- Do código para a mesa, só quando o QR Code vale: ligado, com o módulo no plano e
-- a mensalidade em dia. Todo o resto é linha nenhuma, sem dizer o motivo.
CREATE OR REPLACE FUNCTION public.mesa_do_codigo(p_codigo text)
RETURNS TABLE (tenant_id uuid, mesa text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT q.tenant_id, q.mesa
    FROM public.mesa_qr_codigos q
    JOIN public.mesa_qr_config c ON c.tenant_id = q.tenant_id AND c.ligado
   WHERE q.codigo = p_codigo
     AND public.tenant_tem_modulo(q.tenant_id, 'mesas_comandas') IS TRUE
     AND public.assinatura_ativa(q.tenant_id) IS TRUE;
$$;

REVOKE ALL ON FUNCTION public.mesa_do_codigo(text) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.mesa_publica(p_codigo text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
           'nome',     t.nome,
           'tema',     COALESCE(t.tema, '{}'::jsonb),
           'mesa',     m.mesa,
           'itens',    public.cardapio_do_salao(m.tenant_id, c.categorias),
           'situacao', public.situacao_da_mesa(m.tenant_id, m.mesa))
    FROM public.mesa_do_codigo(p_codigo) m
    JOIN public.tenants t ON t.id = m.tenant_id
    JOIN public.mesa_qr_config c ON c.tenant_id = m.tenant_id;
$$;

COMMENT ON FUNCTION public.mesa_publica(text) IS
  'Pública: a página do QR Code da mesa (identidade, mesa, cardápio do salão e situação). NULL quando o QR Code não vale, sem dizer por quê.';

REVOKE ALL ON FUNCTION public.mesa_publica(text) FROM PUBLIC, service_role;
GRANT EXECUTE ON FUNCTION public.mesa_publica(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.mesa_situacao(p_codigo text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.situacao_da_mesa(m.tenant_id, m.mesa) FROM public.mesa_do_codigo(p_codigo) m;
$$;

COMMENT ON FUNCTION public.mesa_situacao(text) IS
  'Pública: só a situação dos dois botões da página da mesa, para a consulta de tempos em tempos. NULL quando o QR Code não vale.';

REVOKE ALL ON FUNCTION public.mesa_situacao(text) FROM PUBLIC, service_role;
GRANT EXECUTE ON FUNCTION public.mesa_situacao(text) TO anon, authenticated;

-- O limite por origem, no molde do delivery: conta só o chamado que entra, em dez
-- minutos. O teto cresce com o número de mesas, porque o salão inteiro costuma sair
-- pelo mesmo Wi-Fi, e o cliente de verdade não pode pagar pelo vizinho.
CREATE OR REPLACE FUNCTION public.mesa_qr_origem_liberada(p_tenant uuid)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_origem text := public.delivery_origem_do_freio();
  v_teto   integer;
BEGIN
  IF v_origem IS NULL THEN
    RETURN true;
  END IF;
  v_origem := md5(p_tenant::text || '|' || v_origem);
  -- Um de cada vez por origem: numa rajada, todos contariam antes de o primeiro gravar.
  PERFORM pg_advisory_xact_lock(hashtextextended('mesa_qr_origem:' || v_origem, 0));

  DELETE FROM public.mesa_qr_origens o
   WHERE o.id IN (SELECT x.id FROM public.mesa_qr_origens x WHERE x.criado_em < now() - interval '1 hour'
                   ORDER BY x.id LIMIT 500 FOR UPDATE SKIP LOCKED);

  SELECT GREATEST(30, count(*)) INTO v_teto FROM public.mesas m WHERE m.tenant_id = p_tenant;
  IF (SELECT count(*) FROM public.mesa_qr_origens o
       WHERE o.tenant_id = p_tenant AND o.origem_hash = v_origem AND o.criado_em > now() - interval '10 minutes') >= v_teto THEN
    RETURN false;
  END IF;

  INSERT INTO public.mesa_qr_origens (tenant_id, origem_hash) VALUES (p_tenant, v_origem);
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.mesa_qr_origem_liberada(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Chamar o garçom ou pedir a conta. `resultado` diz o que aconteceu, e `situacao`
-- como a mesa ficou:
--   avisado     entrou agora, ou a mesa insistiu num que ninguém respondeu;
--   ja_avisado  já estava aberto: devolve o mesmo, sem gravar nada;
--   aguarde     acabou de ser atendido;
--   sem_pedido  a mesa não tem comanda aberta com item;
--   fechado     o caixa está fechado, e ninguém veria;
--   muitos      o limite por origem.
CREATE OR REPLACE FUNCTION public.mesa_chamar(p_codigo text, p_motivo text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mesa      record;
  v_situacao  jsonb;
  v_resultado text;
  v_comandas  integer;
  v_comanda   text;
  v_ids       jsonb;
  v_insiste   boolean;
BEGIN
  SELECT m.tenant_id, m.mesa INTO v_mesa FROM public.mesa_do_codigo(p_codigo) m;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF p_motivo IS NULL OR p_motivo NOT IN ('garcom', 'conta') THEN
    RAISE EXCEPTION 'Escolha chamar o garçom ou pedir a conta.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- Um de cada vez por mesa: dois celulares da mesma mesa no mesmo instante. A trava
  -- é um número desta função, e não a linha da mesa nem a da comanda.
  PERFORM pg_advisory_xact_lock(hashtextextended('mesa_qr:' || v_mesa.tenant_id::text || ':' || v_mesa.mesa, 0));

  v_situacao := public.situacao_da_mesa(v_mesa.tenant_id, v_mesa.mesa);
  -- Daqui em diante, à espera é um chamado aberto que já pode ser renovado.
  v_insiste := COALESCE(v_situacao #>> ARRAY[p_motivo, 'estado'] = 'esperando', false);
  IF v_situacao -> 'atendendo' <> 'true'::jsonb THEN
    v_resultado := 'fechado';
  ELSIF v_insiste AND v_situacao #> ARRAY[p_motivo, 'de_novo_em'] <> '0'::jsonb THEN
    v_resultado := 'ja_avisado';
  ELSIF COALESCE((v_situacao #>> ARRAY[p_motivo, 'de_novo_em'])::integer, 0) > 0 THEN
    v_resultado := 'aguarde';
  ELSIF p_motivo = 'conta' THEN
    -- A comanda só quando há uma, e sem dúvida de que é desta mesa. O chamado leva as
    -- que ainda não pediram, ou todas quando nenhuma falta (a mesa está pedindo de novo).
    SELECT count(*), CASE WHEN count(*) = 1 AND bool_and(cm.certa) THEN min(cm.comanda_id) END,
           COALESCE(jsonb_agg(cm.comanda_id) FILTER (WHERE cm.pedido_id IS NULL), jsonb_agg(cm.comanda_id))
      INTO v_comandas, v_comanda, v_ids
      FROM public.comandas_da_mesa(v_mesa.tenant_id, v_mesa.mesa) cm;
    IF v_comandas = 0 THEN
      v_resultado := 'sem_pedido';
    ELSIF v_insiste THEN
      -- Num chamado aberto, renova o mesmo, em vez de abrir um pedido ao
      -- lado dele e deixar a mesa duas vezes na tela da equipe.
      v_comanda := NULL;
    END IF;
  END IF;
  IF v_resultado IS NOT NULL THEN
    RETURN jsonb_build_object('resultado', v_resultado, 'situacao', v_situacao);
  END IF;

  IF NOT public.mesa_qr_origem_liberada(v_mesa.tenant_id) THEN
    RETURN jsonb_build_object('resultado', 'muitos', 'situacao', v_situacao);
  END IF;

  IF v_comanda IS NOT NULL THEN
    BEGIN
      PERFORM public.registrar_pedido_de_conta(v_mesa.tenant_id, v_comanda, 'cliente', 'O cliente', NULL);
    EXCEPTION WHEN no_data_found OR invalid_parameter_value THEN
      -- A comanda foi paga ou esvaziada neste instante. A frase da equipe fala de
      -- comanda, e não vai para o visitante.
      RETURN jsonb_build_object('resultado', 'sem_pedido', 'situacao', v_situacao);
    END;
  ELSE
    INSERT INTO public.chamados_da_mesa AS ch (tenant_id, mesa, motivo, comandas)
    VALUES (v_mesa.tenant_id, v_mesa.mesa, p_motivo, v_ids)
    ON CONFLICT (tenant_id, mesa, motivo) DO UPDATE
       SET vez = ch.vez + 1, chamado_em = now(), atendido_em = NULL, atendido_por = NULL, atendido_por_id = NULL, comandas = EXCLUDED.comandas,
           -- A espera só recomeça quando a de antes já tinha terminado.
           esperando_desde = CASE WHEN v_insiste THEN ch.esperando_desde ELSE now() END;
  END IF;

  RETURN jsonb_build_object('resultado', 'avisado', 'situacao', public.situacao_da_mesa(v_mesa.tenant_id, v_mesa.mesa));
END;
$$;

COMMENT ON FUNCTION public.mesa_chamar(text, text) IS
  'Pública: o cliente chama o garçom ou pede a conta pelo QR Code da mesa. Só grava em chamados_da_mesa, pedidos_de_conta e mesa_qr_origens. NULL quando o QR Code não vale.';

REVOKE ALL ON FUNCTION public.mesa_chamar(text, text) FROM PUBLIC, service_role;
GRANT EXECUTE ON FUNCTION public.mesa_chamar(text, text) TO anon, authenticated;

-- ── 8. A equipe atende ─────────────────────────────────────────────
-- Quem atende é quem tira pedidos ou tem a Frente de Caixa, a mesma conferência do
-- pedido de conta. O que já estava atendido responde do mesmo jeito, sem mudar quem
-- foi, e a tela atrasada (outra `vez`) recebe o chamado como está agora.
CREATE OR REPLACE FUNCTION public.atender_chamado_da_mesa(p_id uuid, p_vez integer)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant  uuid := public.tenant_atual_id();
  v_quem    record;
  v_chamado public.chamados_da_mesa;
BEGIN
  SELECT q.id, q.nome INTO v_quem FROM public.conta_quem_pede() q;

  UPDATE public.chamados_da_mesa c
     SET atendido_em = now(), atendido_por = v_quem.nome, atendido_por_id = v_quem.id
   WHERE c.id = p_id
     AND c.tenant_id = v_tenant
     AND c.vez = p_vez
     AND c.atendido_em IS NULL
  RETURNING c.* INTO v_chamado;

  IF v_chamado.id IS NULL THEN
    SELECT c.* INTO v_chamado
      FROM public.chamados_da_mesa c
     WHERE c.id = p_id
       AND c.tenant_id = v_tenant;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Este chamado não está mais na lista. Atualize a tela.'
        USING ERRCODE = 'no_data_found';
    END IF;
  END IF;

  RETURN jsonb_build_object('id', v_chamado.id, 'mesa', v_chamado.mesa, 'motivo', v_chamado.motivo, 'vez', v_chamado.vez,
                            'chamado_em', v_chamado.chamado_em, 'esperando_desde', v_chamado.esperando_desde, 'atendido_em', v_chamado.atendido_em, 'comandas', v_chamado.comandas);
END;
$$;

COMMENT ON FUNCTION public.atender_chamado_da_mesa(uuid, integer) IS
  'A equipe diz que viu o chamado da mesa: tira o destaque de todos os aparelhos. Exige a permissão de tirar pedidos ou a Frente de Caixa.';

REVOKE ALL ON FUNCTION public.atender_chamado_da_mesa(uuid, integer) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.atender_chamado_da_mesa(uuid, integer) TO authenticated;

-- ── 9. O dono configura ────────────────────────────────────────────
-- Devolve o nome de quem está mexendo, ou recusa. O cadastro é lido na hora
-- (gestao_ativa_no_cadastro, 20270313): quem foi rebaixado não pega os códigos com
-- o token antigo. Desligar não exige o módulo no plano.
CREATE OR REPLACE FUNCTION public.qr_da_mesa_quem_configura(p_exige_plano boolean)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant uuid := public.tenant_atual_id();
BEGIN
  IF COALESCE(auth.jwt() -> 'app_metadata' ->> 'gastro_role', '') NOT IN ('gerente', 'admin')
     OR public.gestao_ativa_no_cadastro() IS NOT TRUE THEN
    RAISE EXCEPTION 'Só quem administra o estabelecimento configura o QR Code da mesa.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF public.assinatura_ativa(v_tenant) IS NOT TRUE THEN
    RAISE EXCEPTION 'O estabelecimento está bloqueado pela mensalidade.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_exige_plano IS NOT FALSE AND public.tenant_tem_modulo(v_tenant, 'mesas_comandas') IS NOT TRUE THEN
    RAISE EXCEPTION 'O QR Code na mesa faz parte dos planos com Mesas e comandas.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN (SELECT COALESCE(NULLIF(btrim(u.name), ''), u.username) FROM public.users u
           WHERE u.auth_id = auth.uid() AND u.tenant_id = v_tenant AND u.active IS TRUE
           ORDER BY u.id LIMIT 1);
END;
$$;

REVOKE ALL ON FUNCTION public.qr_da_mesa_quem_configura(boolean) FROM PUBLIC, anon, authenticated, service_role;

-- p_categorias nulo mantém as escolhidas (o botão do celular só liga e desliga).
CREATE OR REPLACE FUNCTION public.salvar_qr_da_mesa(p_ligado boolean, p_categorias text[])
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant     uuid := public.tenant_atual_id();
  v_quem       text;
  v_categorias text[];
  v_config     public.mesa_qr_config;
BEGIN
  v_quem := public.qr_da_mesa_quem_configura(p_ligado);
  IF p_ligado IS NULL OR cardinality(p_categorias) > 500 THEN
    RAISE EXCEPTION 'Escolha se o QR Code fica ligado ou desligado, e as categorias do cardápio da mesa.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF p_categorias IS NULL THEN
    SELECT c.categorias INTO v_categorias FROM public.mesa_qr_config c WHERE c.tenant_id = v_tenant;
  ELSE
    SELECT array_agg(DISTINCT x.nome ORDER BY x.nome) INTO v_categorias
      FROM (SELECT left(btrim(u), 200) AS nome FROM unnest(p_categorias) u) x
     WHERE x.nome <> '' AND NOT public.categoria_interna(x.nome);
  END IF;
  v_categorias := COALESCE(v_categorias, '{}'::text[]);

  IF p_ligado AND public.cardapio_do_salao(v_tenant, v_categorias) = '[]'::jsonb THEN
    RAISE EXCEPTION 'Escolha pelo menos uma categoria com produto à venda antes de ligar o QR Code.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  INSERT INTO public.mesa_qr_config AS c (tenant_id, ligado, categorias, atualizado_por)
  VALUES (v_tenant, p_ligado, v_categorias, v_quem)
  ON CONFLICT (tenant_id) DO UPDATE
     SET ligado = EXCLUDED.ligado, categorias = EXCLUDED.categorias, atualizado_em = now(), atualizado_por = EXCLUDED.atualizado_por
  RETURNING c.* INTO v_config;

  RETURN jsonb_build_object('ligado', v_config.ligado, 'categorias', to_jsonb(v_config.categorias));
END;
$$;

COMMENT ON FUNCTION public.salvar_qr_da_mesa(boolean, text[]) IS
  'Liga ou desliga o QR Code das mesas e guarda as categorias que o cliente vê. Só gerente ou administrador ativo; ligar exige Mesas e comandas no plano e uma categoria com produto.';

REVOKE ALL ON FUNCTION public.salvar_qr_da_mesa(boolean, text[]) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.salvar_qr_da_mesa(boolean, text[]) TO authenticated;

-- A prévia: o cardápio do salão com todas as categorias. O dono vê, em cada uma, o
-- que o cliente veria, antes de ligar.
CREATE OR REPLACE FUNCTION public.previa_do_cardapio_da_mesa()
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.qr_da_mesa_quem_configura(true);
  RETURN public.cardapio_do_salao(public.tenant_atual_id(), NULL);
END;
$$;

REVOKE ALL ON FUNCTION public.previa_do_cardapio_da_mesa() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.previa_do_cardapio_da_mesa() TO authenticated;

-- 16 bytes do gerador criptográfico, em 22 letras que cabem no endereço sem
-- precisar de troca. Curto de propósito: o QR Code fica com menos quadradinhos.
CREATE OR REPLACE FUNCTION public.novo_codigo_de_mesa()
RETURNS text
LANGUAGE sql
VOLATILE
SET search_path = public
AS $$
  SELECT translate(encode(extensions.gen_random_bytes(16), 'base64'), '+/=', '-_');
$$;

REVOKE ALL ON FUNCTION public.novo_codigo_de_mesa() FROM PUBLIC, anon, authenticated, service_role;

-- Os códigos de todas as mesas, criando o das que ainda não têm.
CREATE OR REPLACE FUNCTION public.codigos_das_mesas()
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant uuid := public.tenant_atual_id();
BEGIN
  PERFORM public.qr_da_mesa_quem_configura(true);

  INSERT INTO public.mesa_qr_codigos (tenant_id, mesa, codigo)
  SELECT m.tenant_id, m.numero, public.novo_codigo_de_mesa()
    FROM public.mesas m
   WHERE m.tenant_id = v_tenant
     AND NOT EXISTS (SELECT 1 FROM public.mesa_qr_codigos q WHERE q.tenant_id = m.tenant_id AND q.mesa = m.numero)
  ON CONFLICT (tenant_id, mesa) DO NOTHING;

  RETURN (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('mesa', q.mesa, 'codigo', q.codigo)
                              ORDER BY CASE WHEN q.mesa ~ '^[0-9]{1,18}$' THEN q.mesa::bigint END NULLS LAST, q.mesa), '[]'::jsonb)
      FROM public.mesa_qr_codigos q
     WHERE q.tenant_id = v_tenant);
END;
$$;

COMMENT ON FUNCTION public.codigos_das_mesas() IS
  'Os códigos dos QR Codes das mesas, para imprimir; cria o das que não têm. Só gerente ou administrador ativo.';

REVOKE ALL ON FUNCTION public.codigos_das_mesas() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.codigos_das_mesas() TO authenticated;

CREATE OR REPLACE FUNCTION public.trocar_codigo_da_mesa(p_mesa text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant uuid := public.tenant_atual_id();
  v_codigo text;
BEGIN
  PERFORM public.qr_da_mesa_quem_configura(true);

  INSERT INTO public.mesa_qr_codigos (tenant_id, mesa, codigo)
  SELECT m.tenant_id, m.numero, public.novo_codigo_de_mesa()
    FROM public.mesas m
   WHERE m.tenant_id = v_tenant AND m.numero = p_mesa
  ON CONFLICT (tenant_id, mesa) DO UPDATE SET codigo = EXCLUDED.codigo, criado_em = now()
  RETURNING codigo INTO v_codigo;
  IF v_codigo IS NULL THEN
    RAISE EXCEPTION 'Esta mesa não está mais cadastrada. Atualize a tela.'
      USING ERRCODE = 'no_data_found';
  END IF;

  RETURN jsonb_build_object('mesa', p_mesa, 'codigo', v_codigo);
END;
$$;

COMMENT ON FUNCTION public.trocar_codigo_da_mesa(text) IS
  'Troca o código de uma mesa: o QR Code impresso antes para de funcionar na hora. Só gerente ou administrador ativo.';

REVOKE ALL ON FUNCTION public.trocar_codigo_da_mesa(text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.trocar_codigo_da_mesa(text) TO authenticated;

-- ── 10. Quem grava em mesas ───────────────────────────────────────
-- Excluir a mesa mata o QR Code impresso dela, e a regra de escrita de mesas olha só o
-- cargo do token, que vale por até uma hora depois de a pessoa ser desligada ou
-- rebaixada. As três regras RESTRICTIVE são as da 20270331, com o mesmo nome e a mesma
-- guarda, por cima das que já existem: nenhuma muda, e ninguém passa a poder mais.
-- O que continua igual: a leitura; o caixa e o garçom, que já não gravavam; o pagamento,
-- que tira a reserva por limpar_reserva_mesa (SECURITY DEFINER, não passa por aqui); o
-- servidor. Provado no cenário 181, bloco 10.
--
-- Criar regra pede a tabela só para si, e a espera é de no máximo meio segundo: enquanto
-- a migration espera, quem abre o mapa de mesas espera junto. Se vier "canceling statement
-- due to lock timeout", nada muda, e é só rodar de novo.
DO $travas$
DECLARE
  v_espera text := current_setting('lock_timeout');
BEGIN
  PERFORM set_config('lock_timeout', '500ms', true);
  LOCK TABLE public.mesas IN ACCESS EXCLUSIVE MODE;

  DROP POLICY IF EXISTS mesas_insert_so_gestao_ativa ON public.mesas;
  CREATE POLICY mesas_insert_so_gestao_ativa ON public.mesas AS RESTRICTIVE FOR INSERT
    WITH CHECK (public.gestao_ativa_no_cadastro() OR public.is_super_admin() IS TRUE);
  DROP POLICY IF EXISTS mesas_update_so_gestao_ativa ON public.mesas;
  CREATE POLICY mesas_update_so_gestao_ativa ON public.mesas AS RESTRICTIVE FOR UPDATE
    USING (public.gestao_ativa_no_cadastro() OR public.is_super_admin() IS TRUE)
    WITH CHECK (public.gestao_ativa_no_cadastro() OR public.is_super_admin() IS TRUE);
  DROP POLICY IF EXISTS mesas_delete_so_gestao_ativa ON public.mesas;
  CREATE POLICY mesas_delete_so_gestao_ativa ON public.mesas AS RESTRICTIVE FOR DELETE
    USING (public.gestao_ativa_no_cadastro() OR public.is_super_admin() IS TRUE);

  PERFORM set_config('lock_timeout', v_espera, true);
END;
$travas$;

-- ── Conferência ───────────────────────────────────────────────────
-- Nada aqui escreve em tabela.
DO $conf$
DECLARE
  v_nome text;
BEGIN
  FOREACH v_nome IN ARRAY ARRAY['mesa_qr_config', 'mesa_qr_codigos', 'mesa_qr_origens', 'chamados_da_mesa'] LOOP
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = ('public.' || v_nome)::regclass)
       OR NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = v_nome
                         AND permissive = 'RESTRICTIVE' AND policyname = v_nome || '_tenant_isolation') THEN
      RAISE EXCEPTION '% ficou sem o isolamento por estabelecimento.', v_nome;
    END IF;
    IF has_table_privilege('anon', 'public.' || v_nome, 'SELECT, INSERT, UPDATE, DELETE')
       OR has_table_privilege('authenticated', 'public.' || v_nome, 'INSERT, UPDATE, DELETE') THEN
      RAISE EXCEPTION '% ficou aberta para visitante ou para gravação direta.', v_nome;
    END IF;
  END LOOP;
  IF has_table_privilege('authenticated', 'public.mesa_qr_codigos', 'SELECT') THEN
    RAISE EXCEPTION 'Os códigos das mesas ficaram à vista de qualquer funcionário.';
  END IF;

  FOREACH v_nome IN ARRAY ARRAY['mesa_publica(text)', 'mesa_situacao(text)', 'mesa_chamar(text, text)'] LOOP
    IF NOT has_function_privilege('anon', 'public.' || v_nome, 'EXECUTE') THEN
      RAISE EXCEPTION 'A página da mesa não consegue chamar %.', v_nome;
    END IF;
  END LOOP;
  FOREACH v_nome IN ARRAY ARRAY['pedir_conta(text)', 'atender_chamado_da_mesa(uuid, integer)', 'salvar_qr_da_mesa(boolean, text[])',
                                'previa_do_cardapio_da_mesa()', 'codigos_das_mesas()', 'trocar_codigo_da_mesa(text)'] LOOP
    IF has_function_privilege('anon', 'public.' || v_nome, 'EXECUTE') THEN
      RAISE EXCEPTION '% ficou aberta para visitante.', v_nome;
    END IF;
  END LOOP;
  FOREACH v_nome IN ARRAY ARRAY['registrar_pedido_de_conta(uuid, text, text, text, bigint)', 'mesa_do_codigo(text)', 'comandas_da_mesa(uuid, text)',
                                'cardapio_do_salao(uuid, text[])', 'situacao_da_mesa(uuid, text)', 'mesa_qr_origem_liberada(uuid)',
                                'qr_da_mesa_quem_configura(boolean)', 'novo_codigo_de_mesa()', 'mesa_normalizada(text)', 'comanda_tem_item_ativo(jsonb)'] LOOP
    IF has_function_privilege('anon', 'public.' || v_nome, 'EXECUTE') OR has_function_privilege('authenticated', 'public.' || v_nome, 'EXECUTE') THEN
      RAISE EXCEPTION '% é de dentro do banco e ficou aberta.', v_nome;
    END IF;
  END LOOP;

  -- A venda não pode depender daqui.
  IF EXISTS (SELECT 1 FROM pg_constraint
              WHERE contype = 'f' AND confrelid = 'public.pending'::regclass
                AND conrelid IN ('public.chamados_da_mesa'::regclass, 'public.mesa_qr_codigos'::regclass, 'public.pedidos_de_conta'::regclass)) THEN
    RAISE EXCEPTION 'O QR Code da mesa aponta para pending: a venda passaria a depender dele.';
  END IF;
END
$conf$;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270421_qr_code_na_mesa');
