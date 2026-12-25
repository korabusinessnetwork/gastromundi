-- ══════════════════════════════════════════════════════════════════
-- 20270501 · O cliente pede pela mesa, e a equipe confere antes de lançar
--            (rodada 320, specs/pedido-da-mesa.md)
--
-- O QUE ENTRA
-- Na página do QR Code da mesa (20270421) o cliente escolhe produtos e manda o
-- pedido. NADA vai para a cozinha nem para a comanda: o pedido é um rascunho em
-- tabela própria. Alguém da equipe confere, põe no carrinho e lança pelo caminho de
-- sempre, que cuida de preço, estoque, cozinha e impressão.
--
-- 1. A CHAVE: mesa_qr_config.aceita_pedidos, desligada por padrão e separada de ligar
--    o QR Code. Desligada, a mesa_publica responde exatamente o que respondia.
-- 2. O CARDÁPIO É UM SÓ. O corpo da cardapio_do_salao saiu para itens_do_salao, sem
--    mudar nada, e três lugares o leem: a página de antes, a página com a referência de
--    cada item, e a conferência do pedido. O que o cliente pode pedir é, por
--    construção, o que ele vê: categoria marcada, ativo, com preço, e que não acabou.
-- 3. O QUE O CLIENTE MANDA é a referência, a quantidade e uma observação curta. Nome e
--    preço quem grava é o banco, no instante do envio, só para mostrar: o preço da
--    comanda é o do Lançar pedido.
-- 4. O PEDIDO CONTA COMO ANOTADO QUANDO A MARCA DELE APARECE NA COMANDA GRAVADA. O item
--    do carrinho leva pedidoDaMesa com o id, e o banco procura essa marca em pending e
--    em comandas_arquivadas (onde fica toda comanda paga ou cancelada). Nenhuma segunda
--    chamada precisa dar certo: se a de avisar se perde, a próxima leitura descobre.
-- 5. NEM DUAS VEZES. pegar_pedido_da_mesa dá o pedido a um aparelho de cada vez, com a
--    mesa travada. O app chama ao pôr no carrinho e de novo ao lançar: quem perdeu a
--    vez, ou chegou depois de o pedido estar na comanda, não lança. Quem pegou e
--    desistiu não prende ninguém: em um minuto outro aparelho pega, lendo quem foi.
-- 6. O CLIENTE SÓ VÊ O DELE. O aparelho dele guarda uma chave aleatória, e o banco só a
--    impressão dela. Quem senta depois na mesma mesa não vê o que o anterior mandou.
-- 7. ABUSO: caixa aberto, até oito pedidos à espera por mesa, limite por origem de rede,
--    tamanho do pedido, da quantidade e da observação, duas horas de validade. As duas
--    recusas de limite respondem igual e não dizem o motivo, mas isso não esconde a mesa:
--    quem insiste com a foto do QR Code deduz quantos pedidos esperam (os que entram antes
--    da recusa são o que faltava para oito). Os itens e quem mandou ele não vê. O que ele
--    deixa acumulado na mesa (vencido, recusado) não pesa na equipe: cada chamada só
--    procura nas comandas a marca do que interessa a ela, e a página do cliente não segura
--    a trava da mesa.
-- 8. NADA DAQUI RODA NA VENDA: nenhum gatilho em pending, nenhuma chave estrangeira
--    para ela, nenhuma trava nem gravação na comanda.
--
-- O QUE MUDA NO QUE JÁ EXISTE
-- cardapio_do_salao passa a ler de itens_do_salao, com a mesma resposta. mesa_publica
-- ganha 'pede', e 'ref' e 'escolhe' em cada item, só com a chave ligada. mesa_qr_config
-- ganha uma coluna. Nenhuma outra função da 20270421 é tocada.
--
-- RLS: pedidos_da_mesa com leitura para a equipe (menos o que já venceu) e as
-- RESTRICTIVE de isolamento e da mensalidade; nenhuma escrita pelo app.
--
-- Idempotente. RODAR DEPOIS do deploy do app (a tela nova funciona sem ela, só não
-- oferece a chave).
-- ══════════════════════════════════════════════════════════════════

-- ── 1. A chave e a tabela ──────────────────────────────────────────
ALTER TABLE public.mesa_qr_config ADD COLUMN IF NOT EXISTS aceita_pedidos boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.mesa_qr_config.aceita_pedidos IS
  'O cliente pode mandar pedido pela página da mesa. Escrita só por salvar_pedido_pela_mesa. Com o QR Code desligado não tem efeito.';

CREATE TABLE IF NOT EXISTS public.pedidos_da_mesa (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid        NOT NULL DEFAULT public.tenant_atual_id() REFERENCES public.tenants(id) ON DELETE CASCADE,
  mesa              text        NOT NULL,
  aparelho          text        NOT NULL,
  envio             text        NOT NULL,
  itens             jsonb       NOT NULL,
  enviado_em        timestamptz NOT NULL DEFAULT now(),
  vez               integer     NOT NULL DEFAULT 1,
  situacao          text        NOT NULL DEFAULT 'aberto' CHECK (situacao IN ('aberto', 'anotado', 'recusado')),
  pego_em           timestamptz,
  pego_por          text,
  pego_aparelho     text,
  resolvido_em      timestamptz,
  resolvido_por     text,
  resolvido_por_id  bigint,
  CONSTRAINT pedidos_da_mesa_um_por_envio UNIQUE (tenant_id, mesa, aparelho, envio),
  CONSTRAINT pedidos_da_mesa_mesa_fkey FOREIGN KEY (tenant_id, mesa)
    REFERENCES public.mesas (tenant_id, numero) ON UPDATE CASCADE ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS pedidos_da_mesa_recentes_idx ON public.pedidos_da_mesa (tenant_id, enviado_em);

COMMENT ON TABLE public.pedidos_da_mesa IS
  'O que o cliente mandou pela página da mesa, à espera da equipe. É um rascunho: não é comanda, e nada daqui vai para a cozinha. Escrita só pelas funções; o que tem mais de três dias sai no próximo envio do estabelecimento.';
COMMENT ON COLUMN public.pedidos_da_mesa.aparelho IS
  'A impressão (sha256) da chave aleatória que só o celular do cliente guarda. É o que separa o pedido dele do de quem senta depois.';
COMMENT ON COLUMN public.pedidos_da_mesa.envio IS
  'O número que o celular dá a cada pedido antes de mandar: repetir o envio, porque a resposta se perdeu, não cria outro.';
COMMENT ON COLUMN public.pedidos_da_mesa.itens IS
  'Lista de {produto_id ou combo_id, nome, preco, qtd, obs, escolhe}. Nome e preço são os do banco na hora do envio, para mostrar; o da comanda é o do Lançar pedido.';
COMMENT ON COLUMN public.pedidos_da_mesa.situacao IS
  'aberto: ninguém resolveu; anotado: a marca dele está numa comanda gravada; recusado: a equipe disse que não vai lançar, e fala com o cliente.';
COMMENT ON COLUMN public.pedidos_da_mesa.pego_aparelho IS
  'O aparelho da equipe que pôs o pedido no carrinho por último. Só ele pode lançar; outro toma o lugar depois de um minuto.';

ALTER TABLE public.pedidos_da_mesa ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pedidos_da_mesa FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.pedidos_da_mesa TO authenticated;

-- Todos os cargos leem, como o chamado e a comanda. O vencido não sai daqui, pelo mesmo
-- motivo do chamado: quem sabe a hora é o banco.
DROP POLICY IF EXISTS pedidos_da_mesa_select_auth ON public.pedidos_da_mesa;
CREATE POLICY pedidos_da_mesa_select_auth ON public.pedidos_da_mesa FOR SELECT
  USING (auth.role() = 'authenticated' AND enviado_em > now() - interval '2 hours');

DROP POLICY IF EXISTS pedidos_da_mesa_tenant_isolation ON public.pedidos_da_mesa;
CREATE POLICY pedidos_da_mesa_tenant_isolation ON public.pedidos_da_mesa AS RESTRICTIVE FOR ALL
  USING (tenant_id = public.tenant_atual_id())
  WITH CHECK (tenant_id = public.tenant_atual_id());

DROP POLICY IF EXISTS pedidos_da_mesa_assinatura ON public.pedidos_da_mesa;
CREATE POLICY pedidos_da_mesa_assinatura ON public.pedidos_da_mesa AS RESTRICTIVE FOR ALL
  USING (public.assinatura_atual_ativa())
  WITH CHECK (public.assinatura_atual_ativa());

-- ── 2. Tempo real ──────────────────────────────────────────────────
-- No canal geral do estabelecimento, como chamados_da_mesa. O cliente não abre canal:
-- consulta mesa_meus_pedidos.
DROP TRIGGER IF EXISTS gm_transmitir ON public.pedidos_da_mesa;
CREATE TRIGGER gm_transmitir AFTER INSERT OR UPDATE OR DELETE ON public.pedidos_da_mesa
  FOR EACH ROW EXECUTE FUNCTION public.gm_transmitir_mudanca();

DO $pub$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
     WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'pedidos_da_mesa'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.pedidos_da_mesa;
  END IF;
END;
$pub$;

-- ── 3. O cardápio do salão, com a referência de cada item ──────────
-- O corpo da cardapio_do_salao (20270421), igual linha a linha. Só entram produto_id e
-- combo_id, que ela não devolve.
CREATE OR REPLACE FUNCTION public.itens_do_salao(p_tenant uuid, p_categorias text[])
RETURNS TABLE (produto_id bigint, combo_id uuid, nome text, preco numeric, categoria text, foto_url text, descricao text,
               ordem integer, acabou boolean, inclui jsonb)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT i.*
    FROM (
      SELECT p.id AS produto_id, NULL::uuid AS combo_id,
             p.name AS nome, p.price AS preco, btrim(p.category) AS categoria, pd.foto_url, pd.descricao,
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
      SELECT NULL::bigint, cb.id,
             cb.nome, cb.preco_total, btrim(COALESCE(p.category, 'Combos')), cb.foto_url, cb.descricao,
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

COMMENT ON FUNCTION public.itens_do_salao(uuid, text[]) IS
  'Só do servidor: o que se vende no salão nas categorias pedidas. É daqui que a página da mesa lê o cardápio e que o pedido do cliente é conferido.';

REVOKE ALL ON FUNCTION public.itens_do_salao(uuid, text[]) FROM PUBLIC, anon, authenticated, service_role;

-- Vem de 20270421. A mesma resposta, na mesma ordem.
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
    FROM public.itens_do_salao(p_tenant, p_categorias) i;
$$;

COMMENT ON FUNCTION public.cardapio_do_salao(uuid, text[]) IS
  'Só do servidor: o cardápio do salão que a página da mesa mostra. A resposta é pública, então nenhum id, custo, estoque ou campo interno pode entrar nela.';

REVOKE ALL ON FUNCTION public.cardapio_do_salao(uuid, text[]) FROM PUBLIC, anon, authenticated, service_role;

-- A referência que o cliente devolve ao pedir: 'p' e o número do produto, ou 'c' e o id
-- do combo. Só diz qual item do cardápio à vista ele quer, e é conferida de novo.
CREATE OR REPLACE FUNCTION public.ref_do_item(p_produto_id bigint, p_combo_id uuid)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE WHEN p_combo_id IS NOT NULL THEN 'c' || p_combo_id::text ELSE 'p' || p_produto_id::text END;
$$;

REVOKE ALL ON FUNCTION public.ref_do_item(bigint, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- O garçom vai ter de perguntar alguma coisa (sabor, ponto, tamanho)?
CREATE OR REPLACE FUNCTION public.item_pede_escolha(p_tenant uuid, p_produto_id bigint, p_combo_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.grupos_escolha g
     WHERE g.tenant_id = p_tenant
       AND g.minimo > 0
       AND (g.produto_id = p_produto_id OR g.combo_id = p_combo_id)
  );
$$;

REVOKE ALL ON FUNCTION public.item_pede_escolha(uuid, bigint, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- O cardápio de quem pode pedir: as mesmas sete chaves, mais 'ref' (nulo no que acabou) e
-- 'escolhe', quando o garçom vai ter de perguntar a opção (sabor, ponto, tamanho).
CREATE OR REPLACE FUNCTION public.cardapio_para_pedir(p_tenant uuid, p_categorias text[])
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
           'inclui',    i.inclui,
           'ref',       CASE WHEN NOT i.acabou THEN public.ref_do_item(i.produto_id, i.combo_id) END,
           'escolhe',   public.item_pede_escolha(p_tenant, i.produto_id, i.combo_id)
         ) ORDER BY i.categoria, i.ordem, i.nome), '[]'::jsonb)
    FROM public.itens_do_salao(p_tenant, p_categorias) i;
$$;

REVOKE ALL ON FUNCTION public.cardapio_para_pedir(uuid, text[]) FROM PUBLIC, anon, authenticated, service_role;

-- Vem de 20270421. Só mudam o cardápio e 'pede', e só com a chave ligada.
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
           'itens',    CASE WHEN c.aceita_pedidos THEN public.cardapio_para_pedir(m.tenant_id, c.categorias)
                            ELSE public.cardapio_do_salao(m.tenant_id, c.categorias) END,
           'situacao', public.situacao_da_mesa(m.tenant_id, m.mesa))
         || CASE WHEN c.aceita_pedidos THEN '{"pede": true}'::jsonb ELSE '{}'::jsonb END
    FROM public.mesa_do_codigo(p_codigo) m
    JOIN public.tenants t ON t.id = m.tenant_id
    JOIN public.mesa_qr_config c ON c.tenant_id = m.tenant_id;
$$;

COMMENT ON FUNCTION public.mesa_publica(text) IS
  'Pública: a página do QR Code da mesa (identidade, mesa, cardápio do salão e situação). Com o pedido pelo celular ligado, também a referência de cada item. NULL quando o QR Code não vale, sem dizer por quê.';

REVOKE ALL ON FUNCTION public.mesa_publica(text) FROM PUBLIC, service_role;
GRANT EXECUTE ON FUNCTION public.mesa_publica(text) TO anon, authenticated;

-- ── 4. A marca na comanda ──────────────────────────────────────────
-- A comanda em que o pedido já está, pela marca que o item leva do carrinho até a
-- gravação. A que saiu do caixa, paga ou cancelada, está em comandas_arquivadas. Só
-- lê: nada aqui trava nem grava a comanda.
CREATE OR REPLACE FUNCTION public.comanda_do_pedido_da_mesa(p_tenant uuid, p_id uuid, p_enviado_em timestamptz)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT COALESCE(c.comanda, '') FROM public.pending c
      WHERE c.tenant_id = p_tenant
        AND c.items @> jsonb_build_array(jsonb_build_object('pedidoDaMesa', p_id))
      LIMIT 1),
    (SELECT COALESCE(a.comanda, '') FROM public.comandas_arquivadas a
      WHERE a.tenant_id = p_tenant
        AND a.arquivada_em >= p_enviado_em
        AND a.dados -> 'items' @> jsonb_build_array(jsonb_build_object('pedidoDaMesa', p_id))
      LIMIT 1));
$$;

COMMENT ON FUNCTION public.comanda_do_pedido_da_mesa(uuid, uuid, timestamptz) IS
  'Só do servidor: o número da comanda gravada que tem item deste pedido da mesa, aberta ou já arquivada. NULL quando nenhuma tem.';

REVOKE ALL ON FUNCTION public.comanda_do_pedido_da_mesa(uuid, uuid, timestamptz) FROM PUBLIC, anon, authenticated, service_role;

-- Um de cada vez por mesa, em quem decide: o cliente que manda (o limite conta certo, e o
-- mesmo envio repetido não entra duas vezes) e a equipe que pega ou recusa (dois toques no
-- mesmo instante são um depois do outro). Quem só lê o estado, ou só avisa que lançou, não
-- trava: passar a limpo grava o que a comanda já diz, e dá no mesmo em qualquer ordem. A
-- trava é um número daqui, e não a linha da mesa nem a da comanda.
CREATE OR REPLACE FUNCTION public.travar_pedidos_da_mesa(p_tenant uuid, p_mesa text)
RETURNS void
LANGUAGE sql
VOLATILE
SET search_path = public
AS $$
  SELECT pg_advisory_xact_lock(hashtextextended('mesa_pedido:' || p_tenant::text || ':' || p_mesa, 0));
$$;

REVOKE ALL ON FUNCTION public.travar_pedidos_da_mesa(uuid, text) FROM PUBLIC, anon, authenticated, service_role;

-- Passa a limpo, dos pedidos dados, os que têm a marca numa comanda. Toda função daqui
-- passa por ela, então ninguém depende de o aparelho que lançou ter conseguido avisar. O
-- recusado também: se alguém lançou depois, o que vale é a comanda.
--
-- Procurar a marca lê as comandas da loja, e é o que custa: cada chamada diz quais pedidos
-- interessam a ela, e o que se acumulou na mesa não pesa em ninguém. Só a linha que vai
-- mudar é travada, e sempre na mesma ordem, porque nem todo mundo aqui trava a mesa.
CREATE OR REPLACE FUNCTION public.anotar_pedidos_lancados(p_tenant uuid, p_ids uuid[])
RETURNS void
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.pedidos_da_mesa p
     SET situacao = 'anotado', resolvido_em = now(), resolvido_por = p.pego_por, resolvido_por_id = NULL, vez = p.vez + 1
   WHERE p.situacao <> 'anotado'
     AND p.id IN (SELECT x.id FROM public.pedidos_da_mesa x
                   WHERE x.id = ANY (p_ids)
                     AND x.tenant_id = p_tenant
                     AND x.situacao <> 'anotado'
                     AND public.comanda_do_pedido_da_mesa(p_tenant, x.id, x.enviado_em) IS NOT NULL
                   ORDER BY x.id
                     FOR UPDATE);
$$;

REVOKE ALL ON FUNCTION public.anotar_pedidos_lancados(uuid, uuid[]) FROM PUBLIC, anon, authenticated, service_role;

-- ── 5. O cliente manda e acompanha ─────────────────────────────────
-- A observação é texto de estranho, e sai na tela da equipe e no papel da cozinha: sem
-- quebra de linha, sem caractere de controle (a impressora obedece a eles) e sem os
-- invisíveis que mudam a ordem das letras.
CREATE OR REPLACE FUNCTION public.texto_do_cliente(p_texto text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT NULLIF(btrim(regexp_replace(COALESCE(p_texto, ''),
           '[\s\u0001-\u001F\u007F-\u00A0\u00AD\u200B-\u200F\u2028-\u202F\u2060-\u206F\uFEFF]+', ' ', 'g')), '');
$$;

REVOKE ALL ON FUNCTION public.texto_do_cliente(text) FROM PUBLIC, anon, authenticated, service_role;

-- A impressão da chave que só o aparelho do cliente guarda, ou NULL se ela não tem a
-- forma de uma. Com a loja junto, a mesma chave em duas não se reconhece.
CREATE OR REPLACE FUNCTION public.impressao_do_aparelho(p_tenant uuid, p_chave text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE WHEN p_chave ~ '^[A-Za-z0-9_-]{22,64}$'
              THEN encode(sha256(convert_to(p_tenant::text || '|' || p_chave, 'UTF8')), 'hex') END;
$$;

REVOKE ALL ON FUNCTION public.impressao_do_aparelho(uuid, text) FROM PUBLIC, anon, authenticated, service_role;

-- O que este aparelho mandou desta mesa nas últimas seis horas, do mais novo para o mais
-- velho. A resposta é pública: nenhum id, nome de gente, comanda ou pedido de outro. A
-- referência de cada item é a que ele mesmo mandou, e diz à página o que já foi e não pode
-- ir de novo.
CREATE OR REPLACE FUNCTION public.pedidos_do_aparelho(p_tenant uuid, p_mesa text, p_aparelho text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_fuso text;
BEGIN
  SELECT cd.fuso INTO v_fuso FROM public.config_delivery cd WHERE cd.tenant_id = p_tenant;
  -- fuso_valido lê a lista inteira de fusos: só para quem não está no padrão.
  v_fuso := CASE WHEN COALESCE(v_fuso, 'America/Sao_Paulo') = 'America/Sao_Paulo' THEN 'America/Sao_Paulo' ELSE public.fuso_valido(v_fuso) END;

  RETURN (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'envio',  p.envio,
             'estado', CASE WHEN p.situacao <> 'aberto' THEN p.situacao
                            WHEN p.enviado_em > now() - interval '2 hours' THEN 'enviado'
                            ELSE 'venceu' END,
             'hora',   to_char(p.enviado_em AT TIME ZONE v_fuso, 'HH24:MI'),
             'itens',  (SELECT jsonb_agg(jsonb_build_object('ref', public.ref_do_item((e.item ->> 'produto_id')::bigint, (e.item ->> 'combo_id')::uuid),
                                                            'nome', e.item -> 'nome', 'qtd', e.item -> 'qtd',
                                                            'preco', e.item -> 'preco', 'obs', e.item -> 'obs') ORDER BY e.n)
                          FROM jsonb_array_elements(p.itens) WITH ORDINALITY AS e(item, n))
           ) ORDER BY p.enviado_em DESC), '[]'::jsonb)
      FROM public.pedidos_da_mesa p
     WHERE p.tenant_id = p_tenant
       AND p.mesa = p_mesa
       AND p.aparelho = p_aparelho
       AND p.enviado_em > now() - interval '6 hours');
END;
$$;

REVOKE ALL ON FUNCTION public.pedidos_do_aparelho(uuid, text, text) FROM PUBLIC, anon, authenticated, service_role;

-- O limite por origem, separado do dos chamados: quem pede e chama no mesmo jantar não
-- gasta o dos dois. A mesma tabela e a mesma janela de dez minutos da 20270421.
CREATE OR REPLACE FUNCTION public.pedido_da_mesa_origem_liberada(p_tenant uuid)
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
  v_origem := md5('pedido|' || p_tenant::text || '|' || v_origem);
  PERFORM pg_advisory_xact_lock(hashtextextended('mesa_qr_origem:' || v_origem, 0));

  DELETE FROM public.mesa_qr_origens o
   WHERE o.id IN (SELECT x.id FROM public.mesa_qr_origens x WHERE x.criado_em < now() - interval '1 hour'
                   ORDER BY x.id LIMIT 500 FOR UPDATE SKIP LOCKED);

  -- O salão inteiro costuma sair pelo mesmo Wi-Fi, e cada pessoa da mesa pode mandar o seu.
  SELECT GREATEST(40, 2 * count(*)) INTO v_teto FROM public.mesas m WHERE m.tenant_id = p_tenant;
  IF (SELECT count(*) FROM public.mesa_qr_origens o
       WHERE o.tenant_id = p_tenant AND o.origem_hash = v_origem AND o.criado_em > now() - interval '10 minutes') >= v_teto THEN
    RETURN false;
  END IF;

  INSERT INTO public.mesa_qr_origens (tenant_id, origem_hash) VALUES (p_tenant, v_origem);
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.pedido_da_mesa_origem_liberada(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- O cliente manda o pedido. p_itens: [{ref, qtd, obs}], e mais nada é lido. `resultado`:
--   enviado      entrou agora;
--   ja_recebido  este envio já tinha chegado (a resposta de antes se perdeu);
--   mudou        algum item não se vende mais: `fora` traz a referência, e nada entra;
--   fechado      o caixa está fechado, e ninguém veria;
--   desligado    o dono desligou o pedido pelo celular;
--   espere       o limite da mesa ou o da origem. A mesma resposta para os dois, sem
--                dizer qual. Como o da origem é bem maior, quem insiste deduz quantos
--                pedidos da mesa esperam, e só isso.
-- `pedidos` são os deste aparelho, com o que acabou de entrar.
CREATE OR REPLACE FUNCTION public.mesa_pedir(p_codigo text, p_chave text, p_envio text, p_itens jsonb)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mesa      record;
  v_config    record;
  v_aparelho  text;
  v_resultado text;
  v_itens     jsonb;
  v_fora      jsonb;
BEGIN
  SELECT m.tenant_id, m.mesa INTO v_mesa FROM public.mesa_do_codigo(p_codigo) m;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_aparelho := public.impressao_do_aparelho(v_mesa.tenant_id, p_chave);
  IF v_aparelho IS NULL OR p_envio IS NULL OR p_envio !~ '^[A-Za-z0-9_-]{22,64}$' OR p_itens IS NULL OR jsonb_typeof(p_itens) <> 'array' THEN
    RAISE EXCEPTION 'Não deu para ler o pedido.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF jsonb_array_length(p_itens) NOT BETWEEN 1 AND 20 OR octet_length(p_itens::text) > 20000 THEN
    RAISE EXCEPTION 'O pedido é grande demais.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_itens) e
     WHERE CASE WHEN jsonb_typeof(e) <> 'object' THEN true
                ELSE COALESCE(e ->> 'ref', '') !~ '^(p[0-9]{1,18}|c[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$'
                     OR jsonb_typeof(e -> 'qtd') IS DISTINCT FROM 'number'
                     OR e ->> 'qtd' !~ '^([1-9]|1[0-9]|20)$'
                     OR COALESCE(jsonb_typeof(e -> 'obs'), 'null') NOT IN ('string', 'null')
                     OR char_length(COALESCE(e ->> 'obs', '')) > 120 END
  ) THEN
    RAISE EXCEPTION 'Confira os itens do pedido.' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- Trava a mesa e passa a limpo os que contam no limite, que são os abertos no prazo.
  PERFORM public.travar_pedidos_da_mesa(v_mesa.tenant_id, v_mesa.mesa);
  PERFORM public.anotar_pedidos_lancados(v_mesa.tenant_id, ARRAY(
    SELECT p.id FROM public.pedidos_da_mesa p
     WHERE p.tenant_id = v_mesa.tenant_id AND p.mesa = v_mesa.mesa AND p.situacao = 'aberto'
       AND p.enviado_em > now() - interval '2 hours'));

  SELECT c.aceita_pedidos, c.categorias INTO v_config FROM public.mesa_qr_config c WHERE c.tenant_id = v_mesa.tenant_id;
  IF EXISTS (SELECT 1 FROM public.pedidos_da_mesa p
              WHERE p.tenant_id = v_mesa.tenant_id AND p.mesa = v_mesa.mesa AND p.aparelho = v_aparelho AND p.envio = p_envio) THEN
    v_resultado := 'ja_recebido';
  ELSIF v_config.aceita_pedidos IS NOT TRUE THEN
    v_resultado := 'desligado';
  ELSIF NOT EXISTS (SELECT 1 FROM public.config c WHERE c.tenant_id = v_mesa.tenant_id AND c.key = 'caixa_aberto'
                       AND c.value IN ('true'::jsonb, '"true"'::jsonb)) THEN
    v_resultado := 'fechado';
  ELSE
    -- Só o que está à vista e não acabou, com o nome e o preço de agora.
    SELECT jsonb_agg(jsonb_build_object('produto_id', s.produto_id, 'combo_id', s.combo_id, 'nome', s.nome, 'preco', s.preco,
                                        'qtd', (x.e ->> 'qtd')::integer, 'obs', public.texto_do_cliente(x.e ->> 'obs'),
                                        'escolhe', public.item_pede_escolha(v_mesa.tenant_id, s.produto_id, s.combo_id)) ORDER BY x.n)
             FILTER (WHERE s.nome IS NOT NULL),
           jsonb_agg(x.e -> 'ref' ORDER BY x.n) FILTER (WHERE s.nome IS NULL)
      INTO v_itens, v_fora
      FROM jsonb_array_elements(p_itens) WITH ORDINALITY AS x(e, n)
      LEFT JOIN (SELECT public.ref_do_item(i.produto_id, i.combo_id) AS ref, i.*
                   FROM public.itens_do_salao(v_mesa.tenant_id, v_config.categorias) i
                  WHERE NOT i.acabou) s ON s.ref = x.e ->> 'ref';
    IF v_fora IS NOT NULL THEN
      v_resultado := 'mudou';
    ELSIF (SELECT count(*) FROM public.pedidos_da_mesa p
            WHERE p.tenant_id = v_mesa.tenant_id AND p.mesa = v_mesa.mesa AND p.situacao = 'aberto'
              AND p.enviado_em > now() - interval '2 hours') >= 8
          OR NOT public.pedido_da_mesa_origem_liberada(v_mesa.tenant_id) THEN
      v_resultado := 'espere';
    ELSE
      DELETE FROM public.pedidos_da_mesa p
       WHERE p.id IN (SELECT x.id FROM public.pedidos_da_mesa x
                       WHERE x.tenant_id = v_mesa.tenant_id AND x.enviado_em < now() - interval '3 days'
                       ORDER BY x.enviado_em LIMIT 200 FOR UPDATE SKIP LOCKED);
      INSERT INTO public.pedidos_da_mesa (tenant_id, mesa, aparelho, envio, itens)
      VALUES (v_mesa.tenant_id, v_mesa.mesa, v_aparelho, p_envio, v_itens);
      v_resultado := 'enviado';
    END IF;
  END IF;

  RETURN jsonb_build_object('resultado', v_resultado,
                            'fora',      COALESCE(v_fora, '[]'::jsonb),
                            'pedidos',   public.pedidos_do_aparelho(v_mesa.tenant_id, v_mesa.mesa, v_aparelho));
END;
$$;

COMMENT ON FUNCTION public.mesa_pedir(text, text, text, jsonb) IS
  'Pública: o cliente manda o pedido pela página da mesa. Só grava em pedidos_da_mesa e mesa_qr_origens: nada vai para a comanda nem para a cozinha. NULL quando o QR Code não vale.';

REVOKE ALL ON FUNCTION public.mesa_pedir(text, text, text, jsonb) FROM PUBLIC, service_role;
GRANT EXECUTE ON FUNCTION public.mesa_pedir(text, text, text, jsonb) TO anon, authenticated;

-- Os pedidos deste aparelho, para a consulta de tempos em tempos. Vale também com o
-- pedido pelo celular já desligado: quem mandou precisa saber o que aconteceu. Chave
-- errada é lista vazia, haja ou não pedido de outra pessoa.
CREATE OR REPLACE FUNCTION public.mesa_meus_pedidos(p_codigo text, p_chave text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mesa     record;
  v_aparelho text;
BEGIN
  SELECT m.tenant_id, m.mesa INTO v_mesa FROM public.mesa_do_codigo(p_codigo) m;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  v_aparelho := public.impressao_do_aparelho(v_mesa.tenant_id, p_chave);
  -- Só os deste aparelho, e no prazo da resposta: quem não tem nenhum não faz o banco
  -- procurar em comanda nenhuma. Sem a trava da mesa, porque aqui nada se decide.
  PERFORM public.anotar_pedidos_lancados(v_mesa.tenant_id, ARRAY(
    SELECT p.id FROM public.pedidos_da_mesa p
     WHERE p.tenant_id = v_mesa.tenant_id AND p.mesa = v_mesa.mesa AND p.aparelho = v_aparelho
       AND p.situacao <> 'anotado' AND p.enviado_em > now() - interval '6 hours'));
  RETURN public.pedidos_do_aparelho(v_mesa.tenant_id, v_mesa.mesa, v_aparelho);
END;
$$;

COMMENT ON FUNCTION public.mesa_meus_pedidos(text, text) IS
  'Pública: o que este aparelho mandou desta mesa, e em que pé está. NULL quando o QR Code não vale; lista vazia para quem não tem a chave.';

REVOKE ALL ON FUNCTION public.mesa_meus_pedidos(text, text) FROM PUBLIC, service_role;
GRANT EXECUTE ON FUNCTION public.mesa_meus_pedidos(text, text) TO anon, authenticated;

-- ── 6. A equipe ────────────────────────────────────────────────────
-- Quem resolve é quem tira pedidos ou tem a Frente de Caixa, a mesma conferência do
-- chamado, que inclui o cadastro ativo e a mensalidade.
CREATE OR REPLACE FUNCTION public.pedido_da_mesa_da_equipe(p_id uuid, p_aparelho text)
RETURNS public.pedidos_da_mesa
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant uuid := public.tenant_atual_id();
  v_mesa   text;
  v_pedido public.pedidos_da_mesa;
BEGIN
  IF p_aparelho IS NULL OR p_aparelho !~ '^[a-z0-9]{12}$' THEN
    RAISE EXCEPTION 'Atualize a tela e toque de novo.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- A mesa fica travada até o fim da chamada: dois toques no mesmo instante são um depois
  -- do outro, e o segundo lê, aqui embaixo, o que o primeiro gravou.
  SELECT p.mesa INTO v_mesa FROM public.pedidos_da_mesa p WHERE p.id = p_id AND p.tenant_id = v_tenant;
  IF FOUND THEN
    PERFORM public.travar_pedidos_da_mesa(v_tenant, v_mesa);
    PERFORM public.anotar_pedidos_lancados(v_tenant, ARRAY[p_id]);
    SELECT p.* INTO v_pedido FROM public.pedidos_da_mesa p WHERE p.id = p_id AND p.tenant_id = v_tenant;
  END IF;
  IF v_pedido.id IS NULL THEN
    RAISE EXCEPTION 'Este pedido não está mais na lista. Atualize a tela.' USING ERRCODE = 'no_data_found';
  END IF;
  RETURN v_pedido;
END;
$$;

REVOKE ALL ON FUNCTION public.pedido_da_mesa_da_equipe(uuid, text) FROM PUBLIC, anon, authenticated, service_role;

-- O pedido como a tela lê a tabela, e o que ela precisa para levar à comanda certa:
-- `comanda` é onde ele já está, e `mesas_parecidas` são as outras mesas cadastradas que
-- se leem igual ("5" e "05"), porque aí a comanda "Mesa 5" não diz de qual das duas é.
CREATE OR REPLACE FUNCTION public.resposta_do_pedido_da_mesa(p_resultado text, p public.pedidos_da_mesa)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'resultado', p_resultado,
    'comanda',   CASE WHEN p.situacao = 'anotado' THEN public.comanda_do_pedido_da_mesa(p.tenant_id, p.id, p.enviado_em) END,
    'mesas_parecidas', (SELECT COALESCE(jsonb_agg(m.numero ORDER BY m.numero), '[]'::jsonb) FROM public.mesas m
                         WHERE m.tenant_id = p.tenant_id AND m.numero <> p.mesa
                           AND public.mesa_normalizada(m.numero) = public.mesa_normalizada(p.mesa)),
    'pedido', jsonb_build_object(
      'id',            p.id,
      'mesa',          p.mesa,
      'itens',         p.itens,
      'enviado_em',    p.enviado_em,
      'vez',           p.vez,
      'situacao',      p.situacao,
      'pego_em',       p.pego_em,
      'pego_por',      p.pego_por,
      'pego_aparelho', p.pego_aparelho,
      'resolvido_em',  p.resolvido_em));
$$;

REVOKE ALL ON FUNCTION public.resposta_do_pedido_da_mesa(text, public.pedidos_da_mesa) FROM PUBLIC, anon, authenticated, service_role;

-- O aparelho pega o pedido: ao pôr no carrinho e outra vez ao lançar. `resultado`:
--   seu        pode pôr na comanda, e por um minuto ninguém toma o lugar;
--   com_outro  outro aparelho pegou há menos de um minuto;
--   anotado    já está numa comanda (`comanda` diz qual);
--   recusado   alguém avisou a mesa que não vai lançar;
--   venceu     tem mais de duas horas, e a mesa já pode ser de outro cliente.
CREATE OR REPLACE FUNCTION public.pegar_pedido_da_mesa(p_id uuid, p_aparelho text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quem   record;
  v_pedido public.pedidos_da_mesa;
  v_meu    boolean;
BEGIN
  SELECT q.id, q.nome INTO v_quem FROM public.conta_quem_pede() q;
  v_pedido := public.pedido_da_mesa_da_equipe(p_id, p_aparelho);
  v_meu := COALESCE(v_pedido.pego_aparelho = p_aparelho, false);

  IF v_pedido.situacao <> 'aberto' THEN
    RETURN public.resposta_do_pedido_da_mesa(v_pedido.situacao, v_pedido);
  END IF;
  -- Quem já estava com ele no carrinho termina, mesmo que o prazo vença no meio.
  IF NOT v_meu AND v_pedido.enviado_em <= now() - interval '2 hours' THEN
    RETURN public.resposta_do_pedido_da_mesa('venceu', v_pedido);
  END IF;
  IF NOT v_meu AND v_pedido.pego_em > now() - interval '1 minute' THEN
    RETURN public.resposta_do_pedido_da_mesa('com_outro', v_pedido);
  END IF;

  UPDATE public.pedidos_da_mesa p
     SET pego_em = now(), pego_por = v_quem.nome, pego_aparelho = p_aparelho, vez = p.vez + 1
   WHERE p.id = v_pedido.id
  RETURNING p.* INTO v_pedido;
  RETURN public.resposta_do_pedido_da_mesa('seu', v_pedido);
END;
$$;

COMMENT ON FUNCTION public.pegar_pedido_da_mesa(uuid, text) IS
  'A equipe pega o pedido da mesa para pôr no carrinho, e confirma ao lançar. Um aparelho de cada vez. Exige a permissão de tirar pedidos ou a Frente de Caixa.';

REVOKE ALL ON FUNCTION public.pegar_pedido_da_mesa(uuid, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.pegar_pedido_da_mesa(uuid, text) TO authenticated;

-- "Não vou lançar": o cliente lê que o garçom vai falar com ele. O que outro aparelho
-- acabou de pegar, ou já está na comanda, não é recusado.
CREATE OR REPLACE FUNCTION public.recusar_pedido_da_mesa(p_id uuid, p_aparelho text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quem   record;
  v_pedido public.pedidos_da_mesa;
BEGIN
  SELECT q.id, q.nome INTO v_quem FROM public.conta_quem_pede() q;
  v_pedido := public.pedido_da_mesa_da_equipe(p_id, p_aparelho);

  IF v_pedido.situacao <> 'aberto' THEN
    RETURN public.resposta_do_pedido_da_mesa(v_pedido.situacao, v_pedido);
  END IF;
  IF v_pedido.pego_aparelho <> p_aparelho AND v_pedido.pego_em > now() - interval '1 minute' THEN
    RETURN public.resposta_do_pedido_da_mesa('com_outro', v_pedido);
  END IF;

  UPDATE public.pedidos_da_mesa p
     SET situacao = 'recusado', resolvido_em = now(), resolvido_por = v_quem.nome, resolvido_por_id = v_quem.id, vez = p.vez + 1
   WHERE p.id = v_pedido.id
  RETURNING p.* INTO v_pedido;
  RETURN public.resposta_do_pedido_da_mesa('recusado', v_pedido);
END;
$$;

COMMENT ON FUNCTION public.recusar_pedido_da_mesa(uuid, text) IS
  'A equipe diz que não vai lançar o pedido da mesa, e o cliente lê que o garçom vai falar com ele. Exige a permissão de tirar pedidos ou a Frente de Caixa.';

REVOKE ALL ON FUNCTION public.recusar_pedido_da_mesa(uuid, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.recusar_pedido_da_mesa(uuid, text) TO authenticated;

-- O aparelho viu a marca do pedido numa comanda e avisa, para ele sair das outras telas e
-- o cliente saber logo. Quem confere é o banco: sem a marca gravada, nada muda.
CREATE OR REPLACE FUNCTION public.anotar_pedido_da_mesa(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pedido public.pedidos_da_mesa;
BEGIN
  PERFORM public.conta_quem_pede();
  SELECT p.* INTO v_pedido FROM public.pedidos_da_mesa p WHERE p.id = p_id AND p.tenant_id = public.tenant_atual_id();
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  PERFORM public.anotar_pedidos_lancados(v_pedido.tenant_id, ARRAY[p_id]);
  SELECT p.* INTO v_pedido FROM public.pedidos_da_mesa p WHERE p.id = p_id;
  RETURN public.resposta_do_pedido_da_mesa(v_pedido.situacao, v_pedido);
END;
$$;

COMMENT ON FUNCTION public.anotar_pedido_da_mesa(uuid) IS
  'Confere se o pedido da mesa já está numa comanda gravada, e o marca como anotado. Sem a marca na comanda, não muda nada.';

REVOKE ALL ON FUNCTION public.anotar_pedido_da_mesa(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.anotar_pedido_da_mesa(uuid) TO authenticated;

-- ── 7. O dono liga ─────────────────────────────────────────────────
-- Separada de salvar_qr_da_mesa de propósito: o app publicado antes continua salvando as
-- categorias sem mexer nesta chave. Desligar não exige o módulo no plano.
CREATE OR REPLACE FUNCTION public.salvar_pedido_pela_mesa(p_ligado boolean)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quem text;
BEGIN
  v_quem := public.qr_da_mesa_quem_configura(p_ligado);
  IF p_ligado IS NULL THEN
    RAISE EXCEPTION 'Escolha se o cliente pode pedir pelo celular ou não.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  INSERT INTO public.mesa_qr_config AS c (tenant_id, aceita_pedidos, atualizado_por)
  VALUES (public.tenant_atual_id(), p_ligado, v_quem)
  ON CONFLICT (tenant_id) DO UPDATE
     SET aceita_pedidos = EXCLUDED.aceita_pedidos, atualizado_em = now(), atualizado_por = EXCLUDED.atualizado_por;
  RETURN jsonb_build_object('aceita_pedidos', p_ligado);
END;
$$;

COMMENT ON FUNCTION public.salvar_pedido_pela_mesa(boolean) IS
  'Liga ou desliga o pedido do cliente pela página da mesa. Só gerente ou administrador ativo; ligar exige Mesas e comandas no plano.';

REVOKE ALL ON FUNCTION public.salvar_pedido_pela_mesa(boolean) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.salvar_pedido_pela_mesa(boolean) TO authenticated;

-- ── Conferência ───────────────────────────────────────────────────
-- Nada aqui escreve em tabela.
DO $conf$
DECLARE
  v_nome text;
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.pedidos_da_mesa'::regclass)
     OR NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'pedidos_da_mesa'
                       AND permissive = 'RESTRICTIVE' AND policyname = 'pedidos_da_mesa_tenant_isolation') THEN
    RAISE EXCEPTION 'pedidos_da_mesa ficou sem o isolamento por estabelecimento.';
  END IF;
  IF has_table_privilege('anon', 'public.pedidos_da_mesa', 'SELECT, INSERT, UPDATE, DELETE')
     OR has_table_privilege('authenticated', 'public.pedidos_da_mesa', 'INSERT, UPDATE, DELETE') THEN
    RAISE EXCEPTION 'pedidos_da_mesa ficou aberta para visitante ou para gravação direta.';
  END IF;

  FOREACH v_nome IN ARRAY ARRAY['mesa_publica(text)', 'mesa_pedir(text, text, text, jsonb)', 'mesa_meus_pedidos(text, text)'] LOOP
    IF NOT has_function_privilege('anon', 'public.' || v_nome, 'EXECUTE') THEN
      RAISE EXCEPTION 'A página da mesa não consegue chamar %.', v_nome;
    END IF;
  END LOOP;
  FOREACH v_nome IN ARRAY ARRAY['pegar_pedido_da_mesa(uuid, text)', 'recusar_pedido_da_mesa(uuid, text)', 'anotar_pedido_da_mesa(uuid)',
                                'salvar_pedido_pela_mesa(boolean)'] LOOP
    IF has_function_privilege('anon', 'public.' || v_nome, 'EXECUTE') THEN
      RAISE EXCEPTION '% ficou aberta para visitante.', v_nome;
    END IF;
  END LOOP;
  FOREACH v_nome IN ARRAY ARRAY['itens_do_salao(uuid, text[])', 'cardapio_do_salao(uuid, text[])', 'cardapio_para_pedir(uuid, text[])',
                                'item_pede_escolha(uuid, bigint, uuid)', 'ref_do_item(bigint, uuid)', 'texto_do_cliente(text)',
                                'comanda_do_pedido_da_mesa(uuid, uuid, timestamptz)', 'anotar_pedidos_lancados(uuid, uuid[])',
                                'impressao_do_aparelho(uuid, text)', 'pedidos_do_aparelho(uuid, text, text)',
                                'pedido_da_mesa_origem_liberada(uuid)', 'travar_pedidos_da_mesa(uuid, text)', 'pedido_da_mesa_da_equipe(uuid, text)',
                                'resposta_do_pedido_da_mesa(text, public.pedidos_da_mesa)'] LOOP
    IF has_function_privilege('anon', 'public.' || v_nome, 'EXECUTE') OR has_function_privilege('authenticated', 'public.' || v_nome, 'EXECUTE') THEN
      RAISE EXCEPTION '% é de dentro do banco e ficou aberta.', v_nome;
    END IF;
  END LOOP;

  -- A venda não pode depender daqui.
  IF EXISTS (SELECT 1 FROM pg_constraint
              WHERE contype = 'f' AND confrelid = 'public.pending'::regclass AND conrelid = 'public.pedidos_da_mesa'::regclass) THEN
    RAISE EXCEPTION 'O pedido da mesa aponta para pending: a venda passaria a depender dele.';
  END IF;
END
$conf$;

-- ── Referência do vigia do banco ──────────────────────────────────
SELECT public.vigia_aceitar('20270501_pedido_da_mesa');
