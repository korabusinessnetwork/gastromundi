-- ══════════════════════════════════════════════════════════════════
-- 20270522 · Quem cozinha lê a Ficha Técnica, só para ler e sem os custos,
--            e o custo passa a ser só da gerência também no banco.
-- Rodada 346 (TD116). Decisão do dono (2026-12-30): "Sim, sem os custos. A
-- cozinha vê ingredientes e quantidades. O custo do prato continua só com a
-- gerência."
--
-- O DEFEITO
-- As fichas moram em config, chave fichas_tecnicas, com o custo de cada
-- ingrediente (custoUnit). A tela é da gerência, mas a regra config_select_auth
-- entrega a chave inteira a qualquer login do estabelecimento que peça pela API.
-- O mesmo vale para as compras, os fornecedores, os impostos e o custo máximo.
--
-- O QUE MUDA
-- 1. fichas_da_cozinha(): devolve as fichas do estabelecimento de quem chama,
--    montadas campo a campo por lista do que PODE sair (produto, nome, categoria,
--    rendimento, preparo e, de cada ingrediente, nome, quantidade e unidade). Não
--    é a ficha menos o custo: um campo novo na ficha não vaza sozinho. Texto ou
--    número só; um objeto no lugar (que poderia trazer o custo dentro) vira nulo.
--    Do produto ligado ao ingrediente saem só o nome de agora e, quando a ficha não
--    diz a unidade, a unidade dele.
--    Quem pode é quem a cozinha_quem_avisa (20270302) deixa: cadastro ativo, a
--    permissão Cozinha (da pessoa, senão do cargo, senão o padrão) e a
--    mensalidade em dia. O módulo do plano não é cobrado, como nas outras funções
--    da cozinha.
-- 2. config_select_custo_so_gerencia: regra RESTRICTIVE de leitura, POR CIMA
--    das que já existem. As chaves fichas_tecnicas, compras, fornecedores,
--    impostos e cmv_maximo só aparecem para o gerente e o administrador ativos no
--    cadastro. O token do rebaixado e do desligado ainda vale por até uma hora, e
--    por isso a conferência é no cadastro, como na 20270313.
--
-- O QUE CONTINUA IGUAL
-- - Toda outra chave de config (caixa, meios de pagamento, taxa, tema, impressão)
--   continua legível para todos os logins, como hoje.
-- - Quem grava: as travas de escrita são as da 20270313, e nenhuma muda. Quem
--   deixa de ler também não vê a ficha pelo retorno de uma escrita.
-- - O servidor (service_role) ignora RLS, e o super-admin não é barrado por esta
--   regra.
--
-- O CUSTO DA REGRA: a config é lida em toda abertura do sistema. As duas
-- conferências ficam em (SELECT ...), então rodam no máximo uma vez por consulta
-- (InitPlan) e nenhuma vez quando a consulta só pede chaves abertas.
--
-- TO authenticated: o banco confere a permissão das funções no começo da
-- consulta, e o visitante não executa a gestao_ativa_no_cadastro; com a regra
-- valendo para ele, a leitura que hoje volta vazia viraria erro. Ele continua
-- fora pela config_select_auth, que só abre para quem está logado.
--
-- ORDEM: o app desta rodada sobe ANTES. Sem a função, a Cozinha funciona como
-- hoje e a receita não aparece. Com a migration antes, o Caixa com Relatórios
-- continuaria no Painel antigo, que sem as fichas não diz que não conferiu.
-- Detalhes e consultas em specs/ficha-tecnica-na-cozinha.md. Depende da 20270302,
-- da 20270313 e da 20270314.
--
-- PARA VOLTAR ATRÁS: DROP POLICY config_select_custo_so_gerencia ON
-- public.config e DROP FUNCTION public.fichas_da_cozinha().
--
-- Provado no cenário de banco 211. Idempotente: CREATE OR REPLACE e DROP POLICY
-- IF EXISTS. RODAR MANUALMENTE no SQL Editor.
-- ══════════════════════════════════════════════════════════════════

-- ── 1. A receita para a cozinha ───────────────────────────────────
CREATE OR REPLACE FUNCTION public.fichas_da_cozinha()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant uuid := public.tenant_atual_id();
  v_fichas jsonb;
BEGIN
  -- Recusa quem não tem a permissão Cozinha, antes de ler qualquer coisa.
  PERFORM 1 FROM public.cozinha_quem_avisa();

  -- A função roda como dono: o recorte do estabelecimento é explícito.
  SELECT c.value INTO v_fichas
    FROM public.config c
   WHERE c.tenant_id = v_tenant AND c.key = 'fichas_tecnicas';
  IF jsonb_typeof(v_fichas) IS DISTINCT FROM 'array' THEN
    RETURN '[]'::jsonb;
  END IF;

  RETURN (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'produtoId',    CASE WHEN jsonb_typeof(f.v -> 'produtoId') IN ('string', 'number') THEN f.v ->> 'produtoId' END,
             'nome',         CASE WHEN jsonb_typeof(f.v -> 'nome') = 'string' THEN f.v ->> 'nome' END,
             'categoria',    CASE WHEN jsonb_typeof(f.v -> 'categoria') = 'string' THEN f.v ->> 'categoria' END,
             'rendimento',   CASE WHEN jsonb_typeof(f.v -> 'rendimento') IN ('string', 'number') THEN f.v ->> 'rendimento' END,
             'preparo',      CASE WHEN jsonb_typeof(f.v -> 'preparo') = 'string' THEN f.v ->> 'preparo' END,
             'ingredientes', (
               SELECT COALESCE(jsonb_agg(jsonb_build_object(
                        -- O ingrediente ligado ao cadastro aparece com o nome de agora, como na
                        -- Ficha Técnica da Gestão. Só o produto da própria loja conta.
                        'nome',    COALESCE(p.name, CASE WHEN jsonb_typeof(i.v -> 'nome') = 'string' THEN i.v ->> 'nome' END),
                        'qtd',     CASE WHEN jsonb_typeof(i.v -> 'qtd') IN ('string', 'number') THEN i.v ->> 'qtd' END,
                        -- A ficha sem a unidade ("200" sozinho não diz do quê): a de consumo do produto, na
                        -- ordem do app (labelConsumo, src/utils/conversaoUnidades.js). Sem produto, fica nula.
                        'unidade', COALESCE(NULLIF(btrim(CASE WHEN jsonb_typeof(i.v -> 'unidade') = 'string' THEN i.v ->> 'unidade' END), ''),
                                            NULLIF(btrim(p.unidade_consumo), ''), NULLIF(btrim(p.unidade_estoque), ''))
                      ) ORDER BY i.o), '[]'::jsonb)
                 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(f.v -> 'ingredientes') = 'array' THEN f.v -> 'ingredientes' ELSE '[]'::jsonb END)
                      WITH ORDINALITY AS i(v, o)
                 -- Pelo número, para achar cada produto no índice em vez de ler o cadastro inteiro por ficha.
                 LEFT JOIN public.products p ON p.tenant_id = v_tenant
                      AND p.id = CASE WHEN i.v ->> 'produtoId' ~ '^[0-9]{1,18}$' THEN (i.v ->> 'produtoId')::bigint END
                WHERE jsonb_typeof(i.v) = 'object'
             )
           ) ORDER BY f.o), '[]'::jsonb)
      FROM jsonb_array_elements(v_fichas) WITH ORDINALITY AS f(v, o)
     WHERE jsonb_typeof(f.v) = 'object'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.fichas_da_cozinha() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.fichas_da_cozinha() TO authenticated;

COMMENT ON FUNCTION public.fichas_da_cozinha() IS
  'As fichas técnicas do estabelecimento de quem chama, para a tela da Cozinha: só ingredientes, quantidades, rendimento e preparo, nunca o custo. Exige a permissão Cozinha (20270522).';

-- ── 2. O custo só da gerência ─────────────────────────────────────
DROP POLICY IF EXISTS config_select_custo_so_gerencia ON public.config;
CREATE POLICY config_select_custo_so_gerencia ON public.config AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    key NOT IN ('fichas_tecnicas', 'compras', 'fornecedores', 'impostos', 'cmv_maximo')
    OR (SELECT public.gestao_ativa_no_cadastro())
    OR (SELECT public.is_super_admin() IS TRUE)
  );

SELECT public.vigia_aceitar('20270522_ficha_tecnica_na_cozinha_sem_custo');
