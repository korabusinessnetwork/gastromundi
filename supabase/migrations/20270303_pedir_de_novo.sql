-- ══════════════════════════════════════════════════════════════════
-- 20270303 · Pedir de novo em Meus pedidos (rodada 232)
--
-- O QUE FALTAVA
-- Em Meus pedidos, no cardápio online, o cliente via o que comprou e tinha de
-- montar tudo de novo à mão. A meus_pedidos_delivery devolvia por item só o
-- nome e a quantidade, o que não basta para refazer a sacola.
--
-- O QUE MUDA (só esta função)
-- Cada item devolve também:
--   produto_id, combo_id  de qual item do cardápio ele é (nulos quando o
--                         produto ou o combo foi apagado);
--   complementos          as escolhas, sempre [{"id", "qtd"}], uma entrada por
--                         opção, com o id na forma única que o cardápio usa.
--                         NULO quando o que está gravado não dá para ler, ou
--                         quando o pedido passa do teto (ver CUSTO);
--   escolhas              o texto das escolhas que o servidor escreveu no
--                         pedido (escolhas_texto, 20270204), para o aviso
--                         dizer pelo nome o que saiu do cardápio. NULO junto
--                         com a lista quando o pedido passa do teto;
--   obs                   a observação que o cliente digitou no item.
-- 'nome' e 'qtd' continuam no mesmo lugar, e o pedido não ganha nenhuma chave:
-- a página aberta antes desta migration lê a resposta como sempre.
--
-- PREÇO: não sai preço por item de propósito. O pedido refeito vale o preço de
-- hoje, que a página lê do cardápio e a criar_pedido_delivery recalcula.
--
-- PRIVACIDADE
-- Quem lê é o mesmo de antes: só quem tem o id do aparelho, e só na loja do
-- pedido (dispositivo_hash, 20270207), no máximo 20 pedidos. O que entra é o
-- que essa mesma pessoa escolheu e digitou. Continuam de fora: id do pedido e
-- do item, telefone, nome, complemento do endereço e o aparelho.
--
-- PEDIDOS DE ANTES DA 20270207
-- As escolhas eram gravadas do jeito que chegavam: id solto, uuid em
-- maiúsculas, "cat:" com zero à esquerda, id repetido, e até texto ou objeto
-- de megabytes. O que tem a forma aceita (a mesma da
-- delivery_complementos_forma_ok, no máximo 100 entradas) volta normalizado, do
-- jeito que a criar_pedido_delivery cobra. O resto volta NULO, e a página pede
-- para a pessoa conferir as escolhas em vez de montar um item errado. A
-- observação sai com até 400 caracteres, o mesmo teto do pedido (20260905),
-- para uma linha antiga sem teto não virar uma resposta de megabytes.
--
-- CUSTO
-- A função é pública, sem freio, e lida em sequência enquanto a tela está
-- aberta. A lista de escolhas é aberta uma vez só, conferida e normalizada na
-- mesma passada, em vez de passar antes pela delivery_complementos_forma_ok, que
-- a abriria de novo.
-- E cada pedido detalha no máximo 200 escolhas (as opções diferentes, somadas
-- por todos os itens), bem acima de qualquer pedido real. Os itens com menos
-- escolhas entram primeiro, e o que não tem nenhuma nunca é cortado. O item que
-- passa do teto volta sem a lista e sem o texto dela, inteiro ou nada: a página
-- lê a lista nula como item a conferir, e ele nunca entra na sacola sem as
-- escolhas. No pior caso que cabe no banco (20 pedidos de 100 linhas, com 100
-- escolhas e 400 caracteres de observação em cada), a leitura cai de 4,4 s e
-- 17 MB para 0,2 s e 1,4 MB; no uso normal o tempo não muda.
--
-- ORDEM DE PUBLICAÇÃO: tanto faz. Página nova com a função antiga: os campos
-- não vêm e o botão não aparece. Página antiga com a função nova: ignora os
-- campos. O caminho seguro é o de sempre, deploy antes da migration.
--
-- Depende da 20270207 (dispositivo_hash e delivery_opcao_canonica) e da 20270204
-- (escolhas_texto e delivery_qtd_do_payload).
--
-- Idempotente.
-- ══════════════════════════════════════════════════════════════════

DO $dep$
BEGIN
  IF to_regprocedure('public.delivery_opcao_canonica(text)') IS NULL
     OR to_regprocedure('public.delivery_qtd_do_payload(jsonb)') IS NULL
     OR to_regprocedure('public.delivery_dispositivo_hash(uuid, uuid)') IS NULL THEN
    RAISE EXCEPTION 'Pedir de novo: aplique a 20270207_delivery_seguranca_pedido antes desta.';
  END IF;
END
$dep$;

-- Vem de 20270207 (a última definição). Só os itens mudam: o objeto de cada um e
-- a conta do teto.
CREATE OR REPLACE FUNCTION public.meus_pedidos_delivery(
  p_slug        text,
  p_dispositivo uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
  v_tenant uuid := public.delivery_tenant_por_slug(p_slug);
  v_result jsonb;
BEGIN
  -- Sem tenant ou sem identidade: lista vazia, não erro.
  IF v_tenant IS NULL OR p_dispositivo IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT COALESCE(jsonb_agg(p ORDER BY p->>'created_at' DESC), '[]'::jsonb)
    INTO v_result
  FROM (
    SELECT jsonb_build_object(
      'numero',       d.numero,
      'status',       d.status,
      'total',        d.total,
      'taxa_entrega', d.taxa_entrega,
      'tipo_entrega', d.tipo_entrega,
      -- Telefone e complemento ficam de fora de propósito.
      'endereco',     d.endereco,
      'created_at',   d.created_at,
      'itens', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 'nome',       i.nome,
                 'qtd',        i.qtd,
                 'produto_id', i.produto_id,
                 'combo_id',   i.combo_id,
                 -- A ordem do CASE importa: a lista só é aberta quando é lista e
                 -- tem até 100 entradas. Aberta uma vez só: cada entrada vira id
                 -- e quantidade, e a que não tem a forma aceita vira nulo e
                 -- anula a lista inteira. O OFFSET 0 segura o planejador, que
                 -- senão chamaria cada função de novo a cada uso do valor.
                 'complementos', CASE
                   WHEN i.passou_do_teto THEN NULL
                   WHEN jsonb_typeof(i.complementos) = 'null' THEN '[]'::jsonb
                   WHEN jsonb_typeof(i.complementos) <> 'array' THEN NULL
                   WHEN jsonb_array_length(i.complementos) > 100 THEN NULL
                   ELSE (
                     SELECT CASE WHEN bool_or(o.id IS NULL OR o.qtd IS NULL) THEN NULL
                                 ELSE COALESCE(jsonb_agg(jsonb_build_object('id', o.id, 'qtd', o.qtd) ORDER BY o.id), '[]'::jsonb) END
                     FROM (
                       SELECT x.id, CASE WHEN count(x.qtd) = count(*) THEN sum(x.qtd)::int END AS qtd
                       FROM (
                         SELECT public.delivery_opcao_canonica(
                                  CASE WHEN jsonb_typeof(e) = 'object' THEN e->>'id'
                                       ELSE e #>> '{}' END) AS id,
                                CASE WHEN jsonb_typeof(e) <> 'object' THEN 1
                                     WHEN e - 'id' - 'qtd' <> '{}'::jsonb THEN NULL
                                     ELSE public.delivery_qtd_do_payload(e -> 'qtd') END AS qtd
                         FROM jsonb_array_elements(i.complementos) e
                         OFFSET 0
                       ) x
                       GROUP BY x.id
                     ) o
                   )
                 END,
                 'escolhas',   CASE WHEN NOT i.passou_do_teto THEN i.escolhas_texto END,
                 'obs',        left(i.obs, 400)
               ) ORDER BY i.nome)
        FROM (
          -- O teto de escolhas detalhadas do pedido, contado do item com menos
          -- escolhas para o com mais. A lista que nem será aberta conta zero.
          SELECT i.nome, i.qtd, i.produto_id, i.combo_id, i.complementos, i.escolhas_texto, i.obs,
                 sum(t.escolhas) OVER (ORDER BY t.escolhas, i.id) > 200 AS passou_do_teto
          FROM public.delivery_pedido_itens i
          CROSS JOIN LATERAL (
            SELECT CASE WHEN jsonb_typeof(i.complementos) <> 'array' THEN 0
                        WHEN jsonb_array_length(i.complementos) > 100 THEN 0
                        ELSE jsonb_array_length(i.complementos) END AS escolhas
          ) t
          WHERE i.pedido_id = d.id AND i.tenant_id = v_tenant
        ) i
      ), '[]'::jsonb)
    ) AS p
    FROM public.delivery_pedidos d
    WHERE d.tenant_id = v_tenant
      AND d.dispositivo_hash = public.delivery_dispositivo_hash(p_dispositivo, v_tenant)
    ORDER BY d.created_at DESC
    LIMIT 20
  ) sub;

  RETURN v_result;
END;
$$;

COMMENT ON FUNCTION public.meus_pedidos_delivery(text, uuid) IS
  'Pedidos de UM aparelho na vitrine pública (acompanhamento sem conta e Pedir de novo), comparados pela impressão do aparelho neste estabelecimento. Devolve no máximo 20, com o que o cliente escolheu em cada item, sem telefone e sem complemento do endereço.';

REVOKE ALL ON FUNCTION public.meus_pedidos_delivery(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.meus_pedidos_delivery(text, uuid) TO anon, authenticated;

SELECT public.vigia_aceitar('20270303_pedir_de_novo');
