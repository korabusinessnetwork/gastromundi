-- Cenários da 20270208 (teste de intrusão defensivo de 2026-12-18, frente
-- BANCO, passo 2): referências entre estabelecimentos, grafo de subgrupos e
-- bloqueio do login, refeitos contra o banco montado com todas as
-- migrations. Cada ataque tem de ser recusado ou contido, e o uso honesto
-- tem de continuar passando.
--
-- O funcionário é o papel authenticated com o JWT do cargo (teste.como); o
-- visitante e a tela de login antes da sessão são o papel anon.
\set ON_ERROR_STOP 1

-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa_98(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;

-- Quantas linhas o comando mexeu.
CREATE OR REPLACE FUNCTION teste.linhas_98(p_sql text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  n integer;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

-- Uma falha de login vinda deste endereço (cabeçalho como o PostgREST repassa).
CREATE OR REPLACE FUNCTION teste.falha_98(p_ip text, p_chave text) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.headers', CASE WHEN p_ip IS NULL THEN '{}' ELSE json_build_object('cf-connecting-ip', p_ip)::text END, true);
  RETURN public.login_tentativas_falha(p_chave);
END $$;

-- O estado do login visto deste endereço.
CREATE OR REPLACE FUNCTION teste.estado_98(p_ip text, p_chave text) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.headers', CASE WHEN p_ip IS NULL THEN '{}' ELSE json_build_object('cf-connecting-ip', p_ip)::text END, true);
  RETURN public.login_tentativas_estado(p_chave);
END $$;

-- montar_grupo_delivery como era na 20260822, para comparar o resultado.
CREATE OR REPLACE FUNCTION teste.montar_antigo_98(p_grupo_id uuid, p_tenant uuid, p_depth integer)
RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
DECLARE
  v_grupo  public.grupos_complemento;
  v_result jsonb;
BEGIN
  IF p_depth > 6 THEN
    RETURN NULL;
  END IF;
  SELECT * INTO v_grupo FROM public.grupos_complemento WHERE id = p_grupo_id AND tenant_id = p_tenant;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  v_result := jsonb_build_object(
    'id',   v_grupo.id,
    'nome', v_grupo.nome,
    'min',  v_grupo.min_escolhas,
    'max',  v_grupo.max_escolhas,
    'itens', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'preco', c.preco) ORDER BY c.ordem, c.nome)
      FROM public.complementos c
      WHERE c.grupo_id = v_grupo.id AND c.tenant_id = p_tenant AND c.disponivel
    ), '[]'::jsonb),
    'subgrupos', COALESCE((
      SELECT jsonb_agg(sub ORDER BY sub_ordem)
      FROM (
        SELECT teste.montar_antigo_98(gs.grupo_filho_id, p_tenant, p_depth + 1) AS sub, gs.ordem AS sub_ordem
        FROM public.grupo_subgrupos gs
        WHERE gs.grupo_pai_id = v_grupo.id AND gs.tenant_id = p_tenant
      ) s
      WHERE sub IS NOT NULL
    ), '[]'::jsonb)
  );
  RETURN v_result;
END $$;

-- Quantos grupos uma árvore montada tem (a raiz e todos os subgrupos).
CREATE OR REPLACE FUNCTION teste.grupos_na_arvore_98(p_arvore jsonb) RETURNS integer LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_arvore IS NULL THEN 0
    ELSE 1 + coalesce((SELECT sum(teste.grupos_na_arvore_98(s))::integer
                         FROM jsonb_array_elements(p_arvore -> 'subgrupos') s), 0) END;
$$;

GRANT EXECUTE ON FUNCTION teste.recusa_98(text), teste.linhas_98(text), teste.falha_98(text, text),
  teste.estado_98(text, text), teste.grupos_na_arvore_98(jsonb) TO anon, authenticated;

-- As lojas A e B em dia, a A com o delivery aberto e o Hambúrguer A (101)
-- publicado. Do cardápio da A: dois grupos de complemento, um grupo de
-- escolha do 101, um combo e um grupo de categorias. Da B: um grupo e um
-- combo próprios.
CREATE OR REPLACE FUNCTION teste.lojas_98() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'ativo', current_date + 20, 3),
         ('bbbbbbbb-0000-0000-0000-000000000002', 'ativo', current_date + 20, 3)
  ON CONFLICT (tenant_id) DO UPDATE SET status = 'ativo', data_vencimento = current_date + 20, isento_ate = NULL;
  INSERT INTO public.config_delivery (tenant_id, aberto, horario, pedido_minimo, faixas_taxa, permite_retirada, endereco_origem)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', true, '{}'::jsonb, 0,
          '[{"tipo":"bairro","bairro":"Centro","taxa":4}]'::jsonb, true, 'Rua da Loja A, 1')
  ON CONFLICT (tenant_id) DO UPDATE SET aberto = true, horario = '{}'::jsonb, pedido_minimo = 0,
    faixas_taxa = excluded.faixas_taxa, permite_retirada = true;
  INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 101, true)
  ON CONFLICT (tenant_id, produto_id) DO UPDATE SET disponivel = true;
  DELETE FROM public.estoque WHERE produto_id IN (101, 102, 201);
  INSERT INTO public.grupos_complemento (id, tenant_id, nome, min_escolhas, max_escolhas) VALUES
    ('a9800000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Molhos A', 0, 0),
    ('a9800000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Extras A', 0, 0),
    ('b9800000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'Molhos B', 0, 0);
  INSERT INTO public.complementos (id, tenant_id, grupo_id, nome, preco) VALUES
    ('a9810000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'a9800000-0000-0000-0000-000000000001', 'Barbecue', 2);
  INSERT INTO public.grupos_escolha (id, produto_id, nome, minimo, maximo, tenant_id) VALUES
    ('a9820000-0000-0000-0000-000000000001', 101, 'Bebida', 0, 1, 'aaaaaaaa-0000-0000-0000-000000000001');
  INSERT INTO public.combos (id, nome, item_principal_id, tenant_id) VALUES
    ('a9830000-0000-0000-0000-000000000001', 'Combo A', 101, 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('b9830000-0000-0000-0000-000000000001', 'Combo B', 201, 'bbbbbbbb-0000-0000-0000-000000000002');
  INSERT INTO public.grupos_categoria (id, nome, tenant_id) OVERRIDING SYSTEM VALUE VALUES
    (9841, 'Comidas A', 'aaaaaaaa-0000-0000-0000-000000000001');
$$;

-- ── 1. Estoque de outro estabelecimento ────────────────────────────
-- Ataque do teste: o caixa de B criava a linha de estoque de um produto de
-- A (pela baixa ou por INSERT direto) e A perdia o estoque daquele produto.
BEGIN;
SELECT teste.lojas_98();
SELECT teste.como('caixa', 'bbbbbbbb-0000-0000-0000-000000000002');
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_98('SELECT * FROM public.baixar_estoque(102, 0)')
  = 'P0001 Esse item é de outro estabelecimento e não pode ser usado aqui.',
  '1. o caixa de B não cria linha de estoque de produto de A pela baixa');
SELECT teste.conferir(teste.recusa_98($q$INSERT INTO public.estoque (produto_id, tenant_id) VALUES (101, 'bbbbbbbb-0000-0000-0000-000000000002')$q$)
  = 'P0001 Esse item é de outro estabelecimento e não pode ser usado aqui.',
  '1. o caixa de B não insere linha de estoque de produto de A direto pela API');
SELECT teste.conferir(teste.recusa_98($q$INSERT INTO public.estoque (produto_id, tenant_id, quantidade) VALUES (101, 'bbbbbbbb-0000-0000-0000-000000000002', 1)
                                         ON CONFLICT (produto_id) DO UPDATE SET quantidade = 1$q$) LIKE 'P0001 Esse item é de outro%',
  '1. nem por upsert');
SELECT teste.conferir((SELECT count(*) FROM public.baixar_estoque(201, 0)) = 1,
  '1. a baixa de B no próprio produto continua criando a linha dele');
SELECT teste.conferir(teste.recusa_98('UPDATE public.estoque SET produto_id = 101 WHERE produto_id = 201')
  = 'P0001 Esse item é de outro estabelecimento e não pode ser usado aqui.',
  '1. B não muda a própria linha para um produto de A');
SELECT teste.conferir(teste.recusa_98($q$INSERT INTO public.estoque_subprodutos (subproduto_id, tenant_id) VALUES ('5a000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002')$q$)
  = 'P0001 Esse item é de outro estabelecimento e não pode ser usado aqui.',
  '1. B não ocupa o estoque de um subproduto de A');
RESET ROLE;
SELECT teste.como_em_dia('gerente', 'bbbbbbbb-0000-0000-0000-000000000002');
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_98($q$INSERT INTO public.estoque_entradas (product_id, quantidade, tenant_id) VALUES (101, 5, 'bbbbbbbb-0000-0000-0000-000000000002')$q$)
  = 'P0001 Esse item é de outro estabelecimento e não pode ser usado aqui.',
  '1. o gerente de B não lança entrada de estoque em produto de A');
SELECT teste.conferir(teste.recusa_98('SELECT public.entrada_estoque(102, 5)') LIKE 'P0001 Produto 102 não pertence a este estabelecimento.',
  '1. entrada_estoque continua recusando produto de A, como antes');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) FROM public.estoque WHERE produto_id IN (101, 102)) = 0
                      AND (SELECT count(*) FROM public.estoque_subprodutos WHERE subproduto_id = '5a000000-0000-0000-0000-000000000001'
                             AND tenant_id = 'bbbbbbbb-0000-0000-0000-000000000002') = 0
                      AND (SELECT count(*) FROM public.estoque_entradas WHERE product_id = 101) = 0,
  '1. nenhuma linha de B ficou nos produtos de A');
SELECT teste.como_em_dia('gerente', 'aaaaaaaa-0000-0000-0000-000000000001');
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_98('SELECT public.entrada_estoque(102, 50)') IS NULL,
  '1. A continua dando entrada no próprio produto');
SELECT teste.conferir((SELECT quantidade FROM public.estoque WHERE produto_id = 102) = 50,
  '1. e o saldo é o da entrada');
SELECT teste.conferir((SELECT count(*) FROM public.baixar_estoque(101, 1)) = 1,
  '1. a baixa da venda de A continua achando a linha');
-- Desde a 20270211 (rodada 209), o saldo só muda pelas funções do banco; o
-- upsert direto que continua legítimo é o do mínimo.
SELECT teste.conferir(teste.linhas_98($q$INSERT INTO public.estoque (produto_id, minimo) VALUES (101, 7)
                                         ON CONFLICT (produto_id) DO UPDATE SET minimo = 7$q$) = 1
                      AND teste.linhas_98($q$INSERT INTO public.estoque_entradas (product_id, quantidade) VALUES (101, 7)$q$) = 1,
  '1. o upsert do mínimo e a entrada direta de A no próprio produto continuam');
RESET ROLE;
ROLLBACK;

-- O que já estava gravado: a conferência conta e não apaga, e a linha suja
-- não trava a edição de outra coluna.
BEGIN;
SELECT teste.lojas_98();
ALTER TABLE public.estoque DISABLE TRIGGER estoque_mesmo_estabelecimento;
INSERT INTO public.estoque (produto_id, tenant_id) VALUES (101, 'bbbbbbbb-0000-0000-0000-000000000002');
ALTER TABLE public.estoque ENABLE TRIGGER estoque_mesmo_estabelecimento;
SELECT teste.conferir((public.referencias_entre_estabelecimentos() ->> 'estoque.produto_id')::integer = 1
                      AND (SELECT count(*) FROM public.estoque WHERE produto_id = 101) = 1,
  '1. a conferência conta a linha de estoque de B no produto de A e não a apaga');
SELECT teste.como('caixa', 'bbbbbbbb-0000-0000-0000-000000000002');
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas_98('UPDATE public.estoque SET minimo = 3 WHERE produto_id = 101') = 1,
  '1. alterar só o mínimo de uma linha antiga não esbarra na trava (o saldo só muda pelas funções desde a 20270211)');
RESET ROLE;
ROLLBACK;

-- ── 2. Ligações do cardápio ────────────────────────────────────────
-- Ataque do teste: o gerente de B ocupava os pares (produto de A, grupo de
-- A) e A não conseguia mais montar o próprio cardápio.
BEGIN;
SELECT teste.lojas_98();
SELECT teste.como_em_dia('gerente', 'bbbbbbbb-0000-0000-0000-000000000002');
SET LOCAL ROLE authenticated;
CREATE TEMP TABLE r_98 (o text, sql text, recusa text) ON COMMIT DROP;
INSERT INTO r_98 (o, sql) VALUES
  ('produto_grupos (produto e grupo de A)',
   $q$INSERT INTO public.produto_grupos (tenant_id, produto_id, grupo_id) VALUES ('bbbbbbbb-0000-0000-0000-000000000002', 101, 'a9800000-0000-0000-0000-000000000001')$q$),
  ('produto_grupos (produto de B, grupo de A)',
   $q$INSERT INTO public.produto_grupos (tenant_id, produto_id, grupo_id) VALUES ('bbbbbbbb-0000-0000-0000-000000000002', 201, 'a9800000-0000-0000-0000-000000000001')$q$),
  ('produto_grupos (produto de A, grupo de B)',
   $q$INSERT INTO public.produto_grupos (tenant_id, produto_id, grupo_id) VALUES ('bbbbbbbb-0000-0000-0000-000000000002', 101, 'b9800000-0000-0000-0000-000000000001')$q$),
  ('grupo_subgrupos (pai e filho de A)',
   $q$INSERT INTO public.grupo_subgrupos (tenant_id, grupo_pai_id, grupo_filho_id) VALUES ('bbbbbbbb-0000-0000-0000-000000000002', 'a9800000-0000-0000-0000-000000000001', 'a9800000-0000-0000-0000-000000000002')$q$),
  ('grupo_subgrupos (pai de B, filho de A)',
   $q$INSERT INTO public.grupo_subgrupos (tenant_id, grupo_pai_id, grupo_filho_id) VALUES ('bbbbbbbb-0000-0000-0000-000000000002', 'b9800000-0000-0000-0000-000000000001', 'a9800000-0000-0000-0000-000000000002')$q$),
  ('grupo_escolha_itens (grupo de escolha de A)',
   $q$INSERT INTO public.grupo_escolha_itens (tenant_id, grupo_id, produto_id) VALUES ('bbbbbbbb-0000-0000-0000-000000000002', 'a9820000-0000-0000-0000-000000000001', 102)$q$),
  ('grupos_escolha (produto de A)',
   $q$INSERT INTO public.grupos_escolha (produto_id, nome, tenant_id) VALUES (101, 'Intruso', 'bbbbbbbb-0000-0000-0000-000000000002')$q$),
  ('grupos_escolha (combo de A)',
   $q$INSERT INTO public.grupos_escolha (combo_id, nome, tenant_id) VALUES ('a9830000-0000-0000-0000-000000000001', 'Intruso', 'bbbbbbbb-0000-0000-0000-000000000002')$q$),
  ('grupos_complemento (produto de A)',
   $q$INSERT INTO public.grupos_complemento (tenant_id, produto_id, nome) VALUES ('bbbbbbbb-0000-0000-0000-000000000002', 101, 'Intruso')$q$),
  ('complementos (grupo de A)',
   $q$INSERT INTO public.complementos (tenant_id, grupo_id, nome, preco) VALUES ('bbbbbbbb-0000-0000-0000-000000000002', 'a9800000-0000-0000-0000-000000000001', 'Intruso', 0)$q$),
  ('complementos (produto de A)',
   $q$INSERT INTO public.complementos (tenant_id, grupo_id, nome, preco, produto_id) VALUES ('bbbbbbbb-0000-0000-0000-000000000002', 'b9800000-0000-0000-0000-000000000001', 'Intruso', 0, 102)$q$),
  ('produto_delivery (produto de A)',
   $q$INSERT INTO public.produto_delivery (tenant_id, produto_id) VALUES ('bbbbbbbb-0000-0000-0000-000000000002', 102)$q$),
  ('combos (item principal de A)',
   $q$INSERT INTO public.combos (nome, item_principal_id, tenant_id) VALUES ('Intruso', 101, 'bbbbbbbb-0000-0000-0000-000000000002')$q$),
  ('combo_produtos (produto de A no combo de B)',
   $q$INSERT INTO public.combo_produtos (combo_id, produto_id, tenant_id) VALUES ('b9830000-0000-0000-0000-000000000001', 101, 'bbbbbbbb-0000-0000-0000-000000000002')$q$),
  ('combo_produtos (combo de A)',
   $q$INSERT INTO public.combo_produtos (combo_id, produto_id, tenant_id) VALUES ('a9830000-0000-0000-0000-000000000001', 201, 'bbbbbbbb-0000-0000-0000-000000000002')$q$),
  ('combo_subprodutos (subproduto de A)',
   $q$INSERT INTO public.combo_subprodutos (combo_id, subproduto_id, tenant_id) VALUES ('b9830000-0000-0000-0000-000000000001', '5a000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002')$q$),
  ('categoria_grupo (grupo de categorias de A)',
   $q$INSERT INTO public.categoria_grupo (category, grupo_id, tenant_id) VALUES ('Lanches', 9841, 'bbbbbbbb-0000-0000-0000-000000000002')$q$),
  ('itens_fiscal (produto de A)',
   $q$INSERT INTO public.itens_fiscal (item_id, ncm, tenant_id) VALUES (101, '21069090', 'bbbbbbbb-0000-0000-0000-000000000002')$q$);
UPDATE r_98 SET recusa = teste.recusa_98(sql);
SELECT teste.conferir(recusa = 'P0001 Esse item é de outro estabelecimento e não pode ser usado aqui.',
                      '2. o gerente de B não liga ' || o)
  FROM r_98 ORDER BY o;
-- O que é de B continua ligando, inclusive por alteração.
SELECT teste.conferir(teste.linhas_98($q$INSERT INTO public.produto_grupos (tenant_id, produto_id, grupo_id) VALUES ('bbbbbbbb-0000-0000-0000-000000000002', 201, 'b9800000-0000-0000-0000-000000000001')$q$) = 1
                      AND teste.linhas_98($q$INSERT INTO public.combo_produtos (combo_id, produto_id, tenant_id) VALUES ('b9830000-0000-0000-0000-000000000001', 201, 'bbbbbbbb-0000-0000-0000-000000000002')$q$) = 1
                      AND teste.linhas_98($q$INSERT INTO public.itens_fiscal (item_id, ncm, tenant_id) VALUES (201, '21069090', 'bbbbbbbb-0000-0000-0000-000000000002')$q$) = 1,
  '2. B liga o próprio produto ao próprio grupo, ao próprio combo e ao próprio cadastro fiscal');
SELECT teste.conferir(teste.recusa_98($q$UPDATE public.produto_grupos SET grupo_id = 'a9800000-0000-0000-0000-000000000001' WHERE produto_id = 201$q$)
  = 'P0001 Esse item é de outro estabelecimento e não pode ser usado aqui.',
  '2. B não troca a própria ligação para um grupo de A');
SELECT teste.conferir(teste.linhas_98('UPDATE public.produto_grupos SET ordem = 3 WHERE produto_id = 201') = 1,
  '2. reordenar a própria ligação continua');
RESET ROLE;
-- A monta o próprio cardápio como o app faz (upsert que ignora repetido).
SELECT teste.como_em_dia('gerente', 'aaaaaaaa-0000-0000-0000-000000000001');
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.linhas_98($q$INSERT INTO public.produto_grupos (tenant_id, produto_id, grupo_id) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 101, 'a9800000-0000-0000-0000-000000000001') ON CONFLICT (produto_id, grupo_id) DO NOTHING$q$) = 1
                      AND teste.linhas_98($q$INSERT INTO public.grupo_subgrupos (tenant_id, grupo_pai_id, grupo_filho_id) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'a9800000-0000-0000-0000-000000000001', 'a9800000-0000-0000-0000-000000000002') ON CONFLICT (grupo_pai_id, grupo_filho_id) DO NOTHING$q$) = 1
                      AND teste.linhas_98($q$INSERT INTO public.grupo_escolha_itens (tenant_id, grupo_id, produto_id) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'a9820000-0000-0000-0000-000000000001', 102)$q$) = 1
                      AND teste.linhas_98($q$INSERT INTO public.itens_fiscal (item_id, ncm) VALUES (101, '21069090') ON CONFLICT (item_id) DO UPDATE SET ncm = excluded.ncm$q$) = 1,
  '2. A liga o próprio grupo, aninha os próprios grupos, monta o grupo de escolha e grava o fiscal do próprio produto');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SET LOCAL ROLE anon;
SELECT teste.conferir((SELECT g ->> 'nome' = 'Molhos A' AND g -> 'subgrupos' -> 0 ->> 'nome' = 'Extras A'
                         FROM jsonb_array_elements(public.cardapio_publico('loja-a') -> 'produtos') p,
                              jsonb_array_elements(p -> 'grupos') g
                        WHERE (p ->> 'produto_id')::bigint = 101 AND g ->> 'nome' = 'Molhos A'),
  '2. a vitrine de A mostra o grupo e o subgrupo que A ligou');
RESET ROLE;
ROLLBACK;

-- Ligação antiga já suja: contada, não apagada, e não trava o SET NULL da
-- chave estrangeira nem o contorno de A (apagar o grupo).
BEGIN;
SELECT teste.lojas_98();
ALTER TABLE public.produto_grupos DISABLE TRIGGER produto_grupos_mesmo_estabelecimento;
ALTER TABLE public.complementos DISABLE TRIGGER complementos_mesmo_estabelecimento;
INSERT INTO public.produto_grupos (tenant_id, produto_id, grupo_id)
VALUES ('bbbbbbbb-0000-0000-0000-000000000002', 101, 'a9800000-0000-0000-0000-000000000001');
INSERT INTO public.complementos (tenant_id, grupo_id, nome, preco, produto_id)
VALUES ('bbbbbbbb-0000-0000-0000-000000000002', 'a9800000-0000-0000-0000-000000000002', 'Sujo', 0, 201);
ALTER TABLE public.produto_grupos ENABLE TRIGGER produto_grupos_mesmo_estabelecimento;
ALTER TABLE public.complementos ENABLE TRIGGER complementos_mesmo_estabelecimento;
SELECT teste.conferir((public.referencias_entre_estabelecimentos() ->> 'produto_grupos.produto_id')::integer = 1
                      AND (public.referencias_entre_estabelecimentos() ->> 'produto_grupos.grupo_id')::integer = 1
                      AND (public.referencias_entre_estabelecimentos() ->> 'complementos.grupo_id')::integer = 1
                      AND (public.referencias_entre_estabelecimentos() ->> 'complementos.produto_id')::integer = 0,
  '2. a conferência conta as ligações antigas para outro estabelecimento');
SELECT teste.conferir(teste.recusa_98('DELETE FROM public.products WHERE id = 201') IS NULL,
  '2. apagar produto com complemento antigo sujo continua (o SET NULL não esbarra na trava)');
SELECT teste.conferir((SELECT produto_id IS NULL FROM public.complementos WHERE nome = 'Sujo'),
  '2. e o complemento sujo fica sem o produto, como a chave estrangeira manda');
SELECT teste.conferir(teste.recusa_98($q$DELETE FROM public.grupos_complemento WHERE id = 'a9800000-0000-0000-0000-000000000001'$q$) IS NULL,
  '2. o contorno de A continua: apagar o grupo');
SELECT teste.conferir((public.referencias_entre_estabelecimentos() ->> 'produto_grupos.produto_id')::integer = 0,
  '2. e a ligação de B vai junto');
ROLLBACK;

-- ── 3. Grafo de subgrupos ──────────────────────────────────────────
-- Ataque do teste: ciclo gravado pela API, e o anon chamando a montagem
-- direto com profundidade negativa.
BEGIN;
SELECT teste.lojas_98();
SELECT teste.como_em_dia('gerente', 'aaaaaaaa-0000-0000-0000-000000000001');
SET LOCAL ROLE authenticated;
INSERT INTO public.grupos_complemento (id, tenant_id, nome, min_escolhas, max_escolhas)
  SELECT ('c9800000-0000-0000-0000-00000000000' || k)::uuid, 'aaaaaaaa-0000-0000-0000-000000000001', 'G' || k, 0, 0
    FROM generate_series(1, 5) k;
INSERT INTO public.complementos (tenant_id, grupo_id, nome, preco, ordem)
  SELECT 'aaaaaaaa-0000-0000-0000-000000000001', ('c9800000-0000-0000-0000-00000000000' || k)::uuid, 'Opção ' || k || '.' || j, k + j, j
    FROM generate_series(1, 5) k, generate_series(1, 2) j;
INSERT INTO public.grupo_subgrupos (tenant_id, grupo_pai_id, grupo_filho_id, ordem) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001', 'c9800000-0000-0000-0000-000000000001', 'c9800000-0000-0000-0000-000000000002', 1),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'c9800000-0000-0000-0000-000000000002', 'c9800000-0000-0000-0000-000000000003', 1),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'c9800000-0000-0000-0000-000000000003', 'c9800000-0000-0000-0000-000000000004', 1);
SELECT teste.conferir(teste.recusa_98($q$INSERT INTO public.grupo_subgrupos (tenant_id, grupo_pai_id, grupo_filho_id) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'c9800000-0000-0000-0000-000000000002', 'c9800000-0000-0000-0000-000000000001')$q$)
  = '23514 Esse subgrupo já tem este grupo dentro dele. Ligar os dois deixaria um dentro do outro sem fim.',
  '3. ciclo de dois grupos gravado pela API é recusado no banco');
SELECT teste.conferir(teste.recusa_98($q$INSERT INTO public.grupo_subgrupos (tenant_id, grupo_pai_id, grupo_filho_id) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'c9800000-0000-0000-0000-000000000004', 'c9800000-0000-0000-0000-000000000001')$q$)
  LIKE '23514 Esse subgrupo já tem este grupo dentro dele.%',
  '3. ciclo de quatro grupos também');
SELECT teste.conferir(teste.recusa_98($q$UPDATE public.grupo_subgrupos SET grupo_filho_id = 'c9800000-0000-0000-0000-000000000001' WHERE grupo_pai_id = 'c9800000-0000-0000-0000-000000000003'$q$)
  LIKE '23514 Esse subgrupo já tem este grupo dentro dele.%',
  '3. e trocar o filho de uma ligação para fechar o ciclo');
SELECT teste.conferir(teste.recusa_98($q$INSERT INTO public.grupo_subgrupos (tenant_id, grupo_pai_id, grupo_filho_id) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'c9800000-0000-0000-0000-000000000005', 'c9800000-0000-0000-0000-000000000005')$q$)
  LIKE '23514 %grupo_subgrupos_sem_auto%',
  '3. grupo dentro dele mesmo continua com o recado de antes');
-- Reaproveitar um grupo em dois lugares (sem ciclo) continua: G3 também
-- dentro de G1, e G5 dentro de G2 e de G3.
SELECT teste.conferir(teste.linhas_98($q$INSERT INTO public.grupo_subgrupos (tenant_id, grupo_pai_id, grupo_filho_id, ordem) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001', 'c9800000-0000-0000-0000-000000000001', 'c9800000-0000-0000-0000-000000000003', 2),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'c9800000-0000-0000-0000-000000000002', 'c9800000-0000-0000-0000-000000000005', 2),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'c9800000-0000-0000-0000-000000000003', 'c9800000-0000-0000-0000-000000000005', 2)$q$) = 3,
  '3. o mesmo grupo dentro de dois grupos, sem ciclo, continua aceito');
SELECT teste.conferir(teste.recusa_98($q$UPDATE public.grupo_subgrupos SET ordem = 9 WHERE grupo_pai_id = 'c9800000-0000-0000-0000-000000000001' AND grupo_filho_id = 'c9800000-0000-0000-0000-000000000002'$q$) IS NULL,
  '3. reordenar subgrupos continua');
INSERT INTO public.produto_grupos (tenant_id, produto_id, grupo_id, ordem)
VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 101, 'c9800000-0000-0000-0000-000000000001', 1);
RESET ROLE;
-- A montagem nova devolve exatamente o que a antiga devolvia para o
-- cardápio de verdade (dentro do teto), inclusive com grupo reaproveitado.
SELECT teste.conferir(public.montar_grupo_delivery('c9800000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 0)
                      = teste.montar_antigo_98('c9800000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 0)
                      AND teste.grupos_na_arvore_98(public.montar_grupo_delivery('c9800000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 0)) = 9,
  '3. o grupo montado é idêntico ao de antes (9 grupos com os reaproveitados)');
SELECT teste.conferir(public.montar_grupo_delivery('c9800000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', -60) IS NULL
                      AND public.montar_grupo_delivery('c9800000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 7) IS NULL
                      AND public.montar_grupo_delivery('c9800000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', NULL) IS NULL,
  '3. profundidade negativa, acima de 6 ou vazia não monta nada');
-- Uma escolha no grupo raiz e outra num subgrupo reaproveitado (G5).
CREATE TEMP TABLE e_98 AS
  SELECT jsonb_agg(c.id) AS ids FROM public.complementos c
   WHERE c.grupo_id IN ('c9800000-0000-0000-0000-000000000001', 'c9800000-0000-0000-0000-000000000005') AND c.ordem = 1;
GRANT SELECT ON e_98 TO anon;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa_98($q$SELECT public.montar_grupo_delivery('c9800000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', -60)$q$)
                        = '42501 permission denied for function montar_grupo_delivery'
                      AND teste.recusa_98($q$SELECT * FROM public.grupos_do_produto(101, 'aaaaaaaa-0000-0000-0000-000000000001')$q$)
                        = '42501 permission denied for function grupos_do_produto'
                      AND teste.recusa_98($q$SELECT public.delivery_tenant_por_slug('loja-a')$q$)
                        = '42501 permission denied for function delivery_tenant_por_slug',
  '3. o anon não chama mais as três ajudantes internas');
SELECT teste.conferir((SELECT teste.grupos_na_arvore_98(g)
                         FROM jsonb_array_elements(public.cardapio_publico('loja-a') -> 'produtos') p,
                              jsonb_array_elements(p -> 'grupos') g
                        WHERE (p ->> 'produto_id')::bigint = 101 AND g ->> 'nome' = 'G1') = 9,
  '3. a vitrine continua mostrando a árvore inteira de grupos');
SELECT teste.conferir((public.criar_pedido_delivery('loja-a', jsonb_build_object(
    'cliente', jsonb_build_object('nome', 'Bia', 'telefone', '51999980001'),
    'entrega', jsonb_build_object('tipo', 'retirada'),
    'pagamento', jsonb_build_object('forma', 'pix'),
    'itens', jsonb_build_array(jsonb_build_object('produto_id', 101, 'qtd', 1,
      'complementos', (SELECT ids FROM e_98))))) ->> 'ok')::boolean
                      AND jsonb_array_length((SELECT ids FROM e_98)) = 2,
  '3. o pedido com escolha num subgrupo continua passando');
RESET ROLE;
SELECT teste.como_em_dia('gerente', 'aaaaaaaa-0000-0000-0000-000000000001');
SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa_98($q$SELECT * FROM public.grupos_do_produto(101, 'aaaaaaaa-0000-0000-0000-000000000001')$q$)
  = '42501 permission denied for function grupos_do_produto',
  '3. nem quem está logado');
RESET ROLE;
ROLLBACK;

-- Grafo montado para pesar: 16 grupos, cada um dentro de todos os de número
-- menor (sem ciclo). Antes, um de 14 levava 7,3 s e 460 KB por abertura.
BEGIN;
SELECT teste.lojas_98();
SET LOCAL track_functions = 'pl';
SELECT teste.como_em_dia('gerente', 'aaaaaaaa-0000-0000-0000-000000000001');
SET LOCAL ROLE authenticated;
INSERT INTO public.grupos_complemento (id, tenant_id, nome, min_escolhas, max_escolhas)
  SELECT ('c9900000-0000-0000-0000-0000000000' || lpad(k::text, 2, '0'))::uuid, 'aaaaaaaa-0000-0000-0000-000000000001', 'D' || k, 0, 0
    FROM generate_series(1, 16) k;
INSERT INTO public.grupo_subgrupos (tenant_id, grupo_pai_id, grupo_filho_id, ordem)
  SELECT 'aaaaaaaa-0000-0000-0000-000000000001',
         ('c9900000-0000-0000-0000-0000000000' || lpad(a::text, 2, '0'))::uuid,
         ('c9900000-0000-0000-0000-0000000000' || lpad(b::text, 2, '0'))::uuid, b
    FROM generate_series(1, 16) a, generate_series(1, 16) b WHERE a < b;
INSERT INTO public.produto_grupos (tenant_id, produto_id, grupo_id)
VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 101, 'c9900000-0000-0000-0000-000000000001');
RESET ROLE;
CREATE TEMP TABLE t_98 AS SELECT pg_stat_get_xact_function_calls('public.montar_grupo_delivery_no(uuid, uuid, integer, uuid[], integer)'::regprocedure) AS antes,
                                 clock_timestamp() AS inicio;
GRANT ALL ON t_98 TO anon;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SET LOCAL ROLE anon;
CREATE TEMP TABLE c_98 AS SELECT public.cardapio_publico('loja-a') AS v;
RESET ROLE;
SELECT teste.conferir((SELECT teste.grupos_na_arvore_98(g) FROM c_98, jsonb_array_elements(v -> 'produtos') p, jsonb_array_elements(p -> 'grupos') g
                        WHERE (p ->> 'produto_id')::bigint = 101 AND g ->> 'nome' = 'D1') = 50
                      AND (SELECT length(v::text) FROM c_98) < 20000,
  '3. a árvore montada para pesar para em 50 grupos');
SELECT teste.conferir(coalesce(pg_stat_get_xact_function_calls('public.montar_grupo_delivery_no(uuid, uuid, integer, uuid[], integer)'::regprocedure), 0)
                        - coalesce((SELECT antes FROM t_98), 0) <= 2 * 50 * 16
                      AND clock_timestamp() - (SELECT inicio FROM t_98) < interval '2 seconds',
  '3. e o custo da abertura do cardápio fica limitado');
ROLLBACK;

-- Achado da revisão de segurança: o teto de 50 era por árvore, e cada par
-- (produto, grupo) do cardápio montava a sua. Um DAG sem ciclo de 12 grupos
-- (66 ligações) ligado a 150 produtos dava 10,3 MB em 6,4 s por abertura
-- anônima (sem o DAG, as mesmas ligações dão 364 KB). Agora cada abertura
-- tem um saldo de 10000 subgrupos (2,25 MB em menos de 1 s); passado ele, o
-- grupo aparece com os itens e sem os subgrupos.
BEGIN;
SELECT teste.lojas_98();
-- Os produtos entram pelo dono do banco, com o número escolhido: pelo app, o
-- número vem da contagem (20270320).
INSERT INTO public.products (id, name, price, category, tenant_id)
  SELECT 980000 + k, 'Lanche ' || k, 10, 'Lanches', 'aaaaaaaa-0000-0000-0000-000000000001' FROM generate_series(1, 150) k;
SELECT teste.como_em_dia('gerente', 'aaaaaaaa-0000-0000-0000-000000000001');
SET LOCAL ROLE authenticated;
INSERT INTO public.grupos_complemento (id, tenant_id, nome, min_escolhas, max_escolhas)
  SELECT ('c9b00000-0000-0000-0000-0000000000' || lpad(k::text, 2, '0'))::uuid, 'aaaaaaaa-0000-0000-0000-000000000001', 'E' || k, 0, 0
    FROM generate_series(1, 12) k;
INSERT INTO public.complementos (tenant_id, grupo_id, nome, preco)
  SELECT 'aaaaaaaa-0000-0000-0000-000000000001', ('c9b00000-0000-0000-0000-0000000000' || lpad(k::text, 2, '0'))::uuid, 'Opção E' || k, 1
    FROM generate_series(1, 12) k;
INSERT INTO public.grupo_subgrupos (tenant_id, grupo_pai_id, grupo_filho_id, ordem)
  SELECT 'aaaaaaaa-0000-0000-0000-000000000001',
         ('c9b00000-0000-0000-0000-0000000000' || lpad(a::text, 2, '0'))::uuid,
         ('c9b00000-0000-0000-0000-0000000000' || lpad(b::text, 2, '0'))::uuid, b
    FROM generate_series(1, 12) a, generate_series(1, 12) b WHERE a < b;
INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel)
  SELECT 'aaaaaaaa-0000-0000-0000-000000000001', 980000 + k, true FROM generate_series(1, 150) k;
INSERT INTO public.produto_grupos (tenant_id, produto_id, grupo_id, ordem)
  SELECT 'aaaaaaaa-0000-0000-0000-000000000001', 980000 + k, ('c9b00000-0000-0000-0000-0000000000' || lpad(g::text, 2, '0'))::uuid, g
    FROM generate_series(1, 150) k, generate_series(1, 12) g;
RESET ROLE;
CREATE TEMP TABLE t_98b (inicio timestamptz, fim timestamptz);
GRANT ALL ON t_98b TO anon;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SET LOCAL ROLE anon;
INSERT INTO t_98b (inicio) VALUES (clock_timestamp());
CREATE TEMP TABLE c_98b AS SELECT public.cardapio_publico('loja-a') AS v;
UPDATE t_98b SET fim = clock_timestamp();
-- Outro comando, com lixo guardado no lugar do saldo: saldo cheio de novo.
SELECT set_config('gm.cardapio_subgrupos', 'lixo|-5', true);
CREATE TEMP TABLE c_98c AS SELECT public.cardapio_publico('loja-a') AS v;
RESET ROLE;
SELECT teste.conferir((SELECT count(*) = 1800
                              AND bool_and(jsonb_typeof(g) = 'object' AND jsonb_array_length(g -> 'itens') = 1)
                              AND sum(teste.grupos_na_arvore_98(g)) - count(*) = 10000
                         FROM c_98b, jsonb_array_elements(v -> 'produtos') p, jsonb_array_elements(p -> 'grupos') g
                        WHERE (p ->> 'produto_id')::bigint > 980000),
  '3. a abertura do cardápio monta no máximo 10000 subgrupos, e todo grupo continua na lista, com os itens');
SELECT teste.conferir((SELECT length(v::text) < 3000000 FROM c_98b)
                      AND (SELECT fim - inicio < interval '3 seconds' FROM t_98b),
  '3. o DAG ligado a 150 produtos abre abaixo de 3 MB e de 3 s (antes, 10,3 MB e 6,4 s)');
SELECT teste.conferir((SELECT v FROM c_98b) = (SELECT v FROM c_98c),
  '3. o saldo é por abertura: a seguinte, mesmo com lixo guardado no lugar dele, sai igual');
ROLLBACK;

-- Achado da segunda revisão de segurança: com o saldo em 2000, um cardápio
-- honesto, sem DAG, de 250 produtos ligados aos mesmos 2 grupos ("Monte" e
-- "Extras", 5 subgrupos cada, 2500 no total) saía com 50 produtos sem o
-- subgrupo obrigatório do "Monte", e o pedido deles era recusado sem a loja
-- nem o cliente saberem por quê. Com o saldo em 10000 esse cardápio sai
-- inteiro, e cardapio_subgrupos_por_abertura() mostra quanto cada cardápio
-- monta, para o limite ficar à vista antes de morder. A fronteira: um
-- cardápio de exatamente 10000 subgrupos sai inteiro; com um produto a
-- mais, o que passa do saldo sai sem os subgrupos.
BEGIN;
SELECT teste.lojas_98();
INSERT INTO public.grupos_complemento (id, tenant_id, nome, min_escolhas, max_escolhas)
  SELECT ('c9c00000-0000-0000-0000-0000000000' || lpad(k::text, 2, '0'))::uuid, 'aaaaaaaa-0000-0000-0000-000000000001',
         CASE k WHEN 1 THEN 'Monte' WHEN 2 THEN 'Extras' WHEN 13 THEN 'Grande' ELSE 'Sub' || k END,
         CASE WHEN k = 3 THEN 1 ELSE 0 END, 0
    FROM generate_series(1, 43) k;
INSERT INTO public.complementos (id, tenant_id, grupo_id, nome, preco)
  SELECT ('c9c10000-0000-0000-0000-0000000000' || lpad(k::text, 2, '0'))::uuid, 'aaaaaaaa-0000-0000-0000-000000000001',
         ('c9c00000-0000-0000-0000-0000000000' || lpad(k::text, 2, '0'))::uuid, 'Opção ' || k, 1
    FROM generate_series(1, 43) k;
-- Monte (1) com os subgrupos 3 a 7, Extras (2) com 8 a 12; Grande (13), com
-- 14 a 43, fica para a fronteira.
INSERT INTO public.grupo_subgrupos (tenant_id, grupo_pai_id, grupo_filho_id, ordem)
  SELECT 'aaaaaaaa-0000-0000-0000-000000000001', ('c9c00000-0000-0000-0000-0000000000' || lpad(pai::text, 2, '0'))::uuid,
         ('c9c00000-0000-0000-0000-0000000000' || lpad(filho::text, 2, '0'))::uuid, filho
    FROM (SELECT 1 AS pai, generate_series(3, 7) AS filho
          UNION ALL SELECT 2, generate_series(8, 12)
          UNION ALL SELECT 13, generate_series(14, 43)) x;
INSERT INTO public.products (id, name, price, category, tenant_id)
  SELECT 970000 + k, 'Prato ' || k, 30, 'Pratos', 'aaaaaaaa-0000-0000-0000-000000000001' FROM generate_series(1, 251) k;
INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel, ordem)
  SELECT 'aaaaaaaa-0000-0000-0000-000000000001', 970000 + k, true, k FROM generate_series(1, 250) k;
INSERT INTO public.produto_grupos (tenant_id, produto_id, grupo_id, ordem)
  SELECT 'aaaaaaaa-0000-0000-0000-000000000001', 970000 + k, ('c9c00000-0000-0000-0000-0000000000' || lpad(g::text, 2, '0'))::uuid, g
    FROM generate_series(1, 250) k, generate_series(1, 2) g;
-- Quantos subgrupos o cardápio publicado de cada produto mostra, e quantos
-- mostra o cardápio inteiro.
CREATE TEMP TABLE c_98d (v jsonb);
GRANT ALL ON c_98d TO anon;
CREATE OR REPLACE FUNCTION pg_temp.subgrupos_98d(p_produto bigint) RETURNS integer LANGUAGE sql AS $q$
  SELECT coalesce(sum(teste.grupos_na_arvore_98(g) - 1), 0)::integer
    FROM c_98d, jsonb_array_elements(v -> 'produtos') p, jsonb_array_elements(p -> 'grupos') g
   WHERE p_produto IS NULL OR (p ->> 'produto_id')::bigint = p_produto;
$q$;
SELECT teste.conferir((SELECT subgrupos FROM public.cardapio_subgrupos_por_abertura() WHERE slug = 'loja-a') = 2500,
  '3. a contagem mostra os 2500 subgrupos que o cardápio honesto monta por abertura');
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SET LOCAL ROLE anon;
INSERT INTO c_98d SELECT public.cardapio_publico('loja-a');
SELECT teste.conferir((SELECT count(*) FILTER (WHERE EXISTS (SELECT 1 FROM jsonb_array_elements(p -> 'grupos') g, jsonb_array_elements(g -> 'subgrupos') s
                                                             WHERE s ->> 'nome' = 'Sub3' AND (s ->> 'min')::integer = 1))
                         FROM c_98d, jsonb_array_elements(v -> 'produtos') p
                        WHERE (p ->> 'produto_id')::bigint > 970000) = 250,
  '3. o cardápio honesto de 2500 subgrupos sai inteiro: os 250 produtos com o subgrupo obrigatório');
SELECT teste.conferir(teste.recusa_98($q$SELECT public.criar_pedido_delivery('loja-a', '{"cliente": {"nome": "Bia", "telefone": "51999980101"}, "entrega": {"tipo": "retirada"}, "pagamento": {"forma": "pix"}, "itens": [{"produto_id": 970250, "qtd": 1, "complementos": ["c9c10000-0000-0000-0000-000000000003"]}]}')$q$) IS NULL
                      AND teste.recusa_98($q$SELECT public.criar_pedido_delivery('loja-a', '{"cliente": {"nome": "Bia", "telefone": "51999980102"}, "entrega": {"tipo": "retirada"}, "pagamento": {"forma": "pix"}, "itens": [{"produto_id": 970250, "qtd": 1}]}')$q$)
                          LIKE '%Escolha ao menos 1 opção(ões) em "Sub3".',
  '3. e o pedido do último produto, com a escolha obrigatória que a vitrine mostra, passa (sem ela, o servidor recusa)');
SELECT teste.conferir(teste.recusa_98('SELECT * FROM public.cardapio_subgrupos_por_abertura()')
                        = '42501 permission denied for function cardapio_subgrupos_por_abertura',
  '3. o anônimo não lê a contagem, que passa por todos os estabelecimentos');
RESET ROLE;
SELECT teste.conferir((SELECT subgrupos FROM public.cardapio_subgrupos_por_abertura() WHERE slug = 'loja-a') = pg_temp.subgrupos_98d(NULL),
  '3. a contagem é a mesma do cardápio que o anônimo recebe');
-- A fronteira: o Grande, com 30 subgrupos, nos mesmos 250 produtos dá
-- exatamente 10000.
INSERT INTO public.produto_grupos (tenant_id, produto_id, grupo_id, ordem)
  SELECT 'aaaaaaaa-0000-0000-0000-000000000001', 970000 + k, 'c9c00000-0000-0000-0000-000000000013', 3 FROM generate_series(1, 250) k;
SELECT teste.conferir((SELECT subgrupos FROM public.cardapio_subgrupos_por_abertura() WHERE slug = 'loja-a') = 10000,
  '3. com o Grande nos 250 produtos, a contagem chega a 10000, o saldo');
TRUNCATE c_98d;
SET LOCAL ROLE anon;
INSERT INTO c_98d SELECT public.cardapio_publico('loja-a');
RESET ROLE;
SELECT teste.conferir(pg_temp.subgrupos_98d(NULL) = 10000
                      AND (SELECT bool_and(pg_temp.subgrupos_98d(970000 + k) = 40) FROM generate_series(1, 250) k),
  '3. um cardápio de exatamente 10000 subgrupos sai inteiro (40 em cada produto)');
-- Um produto a mais, com os 5 subgrupos do Extras, passa do saldo.
INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel, ordem)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 970251, true, 251);
INSERT INTO public.produto_grupos (tenant_id, produto_id, grupo_id, ordem)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 970251, 'c9c00000-0000-0000-0000-000000000002', 2);
SELECT teste.conferir((SELECT subgrupos FROM public.cardapio_subgrupos_por_abertura() WHERE slug = 'loja-a') = 10005,
  '3. com um produto a mais, a contagem mostra 10005, acima do saldo');
TRUNCATE c_98d;
SET LOCAL ROLE anon;
INSERT INTO c_98d SELECT public.cardapio_publico('loja-a');
RESET ROLE;
SELECT teste.conferir(pg_temp.subgrupos_98d(NULL) = 10000
                      AND (SELECT count(*) FROM c_98d, jsonb_array_elements(v -> 'produtos') p, jsonb_array_elements(p -> 'grupos') g
                            WHERE (p ->> 'produto_id')::bigint > 970000) = 751
                      AND (SELECT sum(least(pg_temp.subgrupos_98d(970000 + k), CASE WHEN k = 251 THEN 5 ELSE 40 END)) FROM generate_series(1, 251) k) = 10000
                      AND (SELECT count(*) FROM generate_series(1, 251) k
                            WHERE pg_temp.subgrupos_98d(970000 + k) < CASE WHEN k = 251 THEN 5 ELSE 40 END) = 1,
  '3. acima do saldo, o cardápio para em 10000 subgrupos: todos os grupos continuam na lista e só um produto perde subgrupos');
ROLLBACK;

-- Ciclo que já estava gravado antes desta migration: a montagem não repete
-- grupo no caminho, e a conferência conta os grupos em ciclo.
BEGIN;
SELECT teste.lojas_98();
INSERT INTO public.grupos_complemento (id, tenant_id, nome, min_escolhas, max_escolhas) VALUES
  ('c9a00000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Ciclo 1', 0, 0),
  ('c9a00000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Ciclo 2', 0, 0);
ALTER TABLE public.grupo_subgrupos DISABLE TRIGGER grupo_subgrupos_sem_ciclo;
INSERT INTO public.grupo_subgrupos (tenant_id, grupo_pai_id, grupo_filho_id) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001', 'c9a00000-0000-0000-0000-000000000001', 'c9a00000-0000-0000-0000-000000000002'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'c9a00000-0000-0000-0000-000000000002', 'c9a00000-0000-0000-0000-000000000001');
ALTER TABLE public.grupo_subgrupos ENABLE TRIGGER grupo_subgrupos_sem_ciclo;
SELECT teste.conferir((public.referencias_entre_estabelecimentos() ->> 'grupo_subgrupos.grupos_em_ciclo')::integer = 2,
  '3. a conferência conta os grupos que já estão em ciclo');
SELECT teste.conferir(teste.grupos_na_arvore_98(public.montar_grupo_delivery('c9a00000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 0)) = 2,
  '3. o ciclo antigo é montado uma vez só (Ciclo 1 dentro dele, Ciclo 2 sem repetir)');
ROLLBACK;

-- ── 4. Bloqueio do login ───────────────────────────────────────────
-- Ataque do teste: cinco falhas com a identidade do dono, de qualquer
-- lugar, deixavam o dono fora do app por 2 minutos, repetidamente.
BEGIN;
DELETE FROM public.login_tentativas;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SET LOCAL ROLE anon;
SELECT teste.conferir((teste.falha_98('203.0.113.50', 'admin@loja-a.local') ->> 'restantes')::integer = 4
                      AND (SELECT count(teste.falha_98('203.0.113.50', 'admin@loja-a.local')) FROM generate_series(1, 3)) = 3
                      AND teste.falha_98('203.0.113.50', 'admin@loja-a.local') = '{"bloqueado": true, "restantes": 0, "segundos": 120}'::jsonb,
  '4. quem erra 5 vezes no mesmo lugar continua bloqueado 2 minutos, como a tela promete');
SELECT teste.conferir((teste.estado_98('203.0.113.50', 'ADMIN@loja-a.local') ->> 'bloqueado')::boolean,
  '4. e a consulta desse lugar vê o bloqueio');
SELECT teste.conferir(teste.estado_98('198.51.100.20', 'ADMIN@loja-a.local') = '{"bloqueado": false, "restantes": 5, "segundos": 0}'::jsonb,
  '4. o dono, de outro lugar, não fica bloqueado pelas falhas de um anônimo');
SELECT teste.conferir((teste.falha_98('198.51.100.20', 'admin@loja-a.local') ->> 'restantes')::integer = 4,
  '4. e a conta dele começa do zero');
RESET ROLE;
CREATE TEMP TABLE l_98 AS SELECT bloqueado_ate FROM public.login_tentativas
 WHERE chave = 'o:' || md5('admin@loja-a.local|203.0.113.50');
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SET LOCAL ROLE anon;
SELECT teste.conferir((teste.falha_98('203.0.113.50', 'admin@loja-a.local') ->> 'bloqueado')::boolean,
  '4. falha durante o bloqueio responde bloqueado');
RESET ROLE;
SELECT teste.conferir((SELECT bloqueado_ate FROM public.login_tentativas WHERE chave = 'o:' || md5('admin@loja-a.local|203.0.113.50'))
                        = (SELECT bloqueado_ate FROM l_98)
                      AND (SELECT falhas FROM public.login_tentativas WHERE chave = md5('admin@loja-a.local')) = 6,
  '4. e não conta nem estica o bloqueio');

-- IPv6 trocando de endereço dentro do mesmo /64 é o mesmo lugar.
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SET LOCAL ROLE anon;
SELECT teste.conferir((SELECT count(teste.falha_98('2001:db8:5:7::' || g, 'gerente@loja-a.local')) FROM generate_series(1, 4) g) = 4
                      AND (teste.falha_98('2001:db8:5:7::ff', 'gerente@loja-a.local') ->> 'bloqueado')::boolean
                      AND (teste.estado_98('2001:db8:5:7:abcd::1', 'gerente@loja-a.local') ->> 'bloqueado')::boolean
                      AND NOT (teste.estado_98('2001:db8:5:8::1', 'gerente@loja-a.local') ->> 'bloqueado')::boolean,
  '4. trocar de endereço dentro do mesmo bloco IPv6 não escapa do bloqueio');

-- Ataque espalhado: a identidade inteira trava quando 4 lugares somam 20.
SELECT teste.conferir((SELECT count(teste.falha_98('192.0.2.' || o, 'caixa@loja-a.local')) FROM generate_series(1, 3) o, generate_series(1, 5) g) = 15
                      AND NOT (teste.estado_98('198.51.100.20', 'caixa@loja-a.local') ->> 'bloqueado')::boolean,
  '4. três lugares com 5 falhas cada não travam a identidade para os outros');
SELECT teste.conferir((SELECT count(teste.falha_98('192.0.2.4', 'caixa@loja-a.local')) FROM generate_series(1, 5)) = 5
                      AND (teste.estado_98('198.51.100.20', 'caixa@loja-a.local') ->> 'bloqueado')::boolean
                      AND (teste.estado_98('198.51.100.20', 'caixa@loja-a.local') ->> 'segundos')::integer BETWEEN 1 AND 120,
  '4. o quarto lugar trava a identidade para todo mundo por 2 minutos (teto contra ataque espalhado)');

-- Achado da revisão de segurança: a soma da identidade contava o IPv6 pelo
-- /64, e 4 blocos /64 do mesmo cliente (o /56 de um provedor doméstico, o
-- /48 de um túnel gratuito) somavam 20 e travavam o dono. Na soma, o IPv6
-- conta pelo /48; o /64 continua valendo para o bloqueio de quem digita.
SELECT teste.conferir((SELECT count(*) FILTER (WHERE (teste.falha_98('2001:db8:aa:' || b || '::' || n, 'entregador@loja-a.local') ->> 'bloqueado')::boolean)
                         FROM generate_series(0, 3) b, generate_series(1, 5) n) = 4
                      AND (teste.estado_98('2001:db8:aa:3::77', 'entregador@loja-a.local') ->> 'bloqueado')::boolean
                      AND teste.estado_98('203.0.113.10', 'entregador@loja-a.local') = '{"bloqueado": false, "restantes": 5, "segundos": 0}'::jsonb,
  '4. quatro blocos /64 do mesmo /48 bloqueiam cada um o próprio lugar e não travam o dono de outro endereço');
SELECT teste.conferir((SELECT count(teste.falha_98('2001:db8:' || to_hex(160 + b) || '::' || n, 'cozinha@loja-a.local'))
                         FROM generate_series(0, 3) b, generate_series(1, 5) n) = 20
                      AND (teste.estado_98('203.0.113.10', 'cozinha@loja-a.local') ->> 'bloqueado')::boolean,
  '4. quatro blocos /48 diferentes continuam travando a identidade (teto contra ataque espalhado)');
RESET ROLE;
SELECT teste.conferir((SELECT falhas FROM public.login_tentativas WHERE chave = 'g:' || md5('entregador@loja-a.local|2001:db8:aa::/48')) = 20
                      AND (SELECT falhas FROM public.login_tentativas WHERE chave = md5('entregador@loja-a.local')) = 5
                      AND (SELECT count(*) FROM public.login_tentativas WHERE chave LIKE 'g:%' AND chave IN (
                             SELECT 'g:' || md5('cozinha@loja-a.local|2001:db8:' || to_hex(160 + b) || '::/48') FROM generate_series(0, 3) b)) = 4,
  '4. o /48 soma as 20 falhas na conta dele, e só as 5 primeiras entram na identidade');
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SET LOCAL ROLE anon;

-- Um lugar sozinho nunca chega ao teto da identidade, mesmo esperando cada
-- bloqueio passar: 40 falhas em 8 rodadas de 5.
RESET ROLE;
DO $rodadas$
BEGIN
  FOR r IN 1 .. 8 LOOP
    PERFORM teste.falha_98('203.0.113.77', 'dono@loja-a.local') FROM generate_series(1, 5);
    UPDATE public.login_tentativas SET bloqueado_ate = now() - interval '1 second'
     WHERE chave = 'o:' || md5('dono@loja-a.local|203.0.113.77');
  END LOOP;
END
$rodadas$;
SELECT teste.conferir((SELECT falhas FROM public.login_tentativas WHERE chave = 'o:' || md5('dono@loja-a.local|203.0.113.77')) = 40
                      AND (SELECT falhas FROM public.login_tentativas WHERE chave = md5('dono@loja-a.local')) = 5
                      AND NOT (teste.estado_98('198.51.100.20', 'dono@loja-a.local') ->> 'bloqueado')::boolean,
  '4. um lugar só soma no máximo 5 falhas à identidade e não trava o dono');

-- Identidade montada com "|<endereço do dono>" não atinge a conta do dono.
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SET LOCAL ROLE anon;
SELECT teste.conferir((SELECT count(teste.falha_98('192.0.2.1' || o, 'admin@loja-a.local|198.51.100.20')) FROM generate_series(1, 4) o, generate_series(1, 5) g) = 20
                      AND (teste.estado_98('192.0.2.99', 'admin@loja-a.local|198.51.100.20') ->> 'bloqueado')::boolean
                      AND (teste.estado_98('198.51.100.20', 'admin@loja-a.local') ->> 'restantes')::integer = 4
                      AND NOT (teste.estado_98('198.51.100.20', 'admin@loja-a.local') ->> 'bloqueado')::boolean,
  '4. a conta de um lugar não se confunde com a conta de outra identidade');

-- Sem cabeçalho de origem nenhum, todos dividem a mesma conta, como antes.
SELECT teste.conferir((SELECT count(teste.falha_98(NULL, 'garcom@loja-a.local')) FROM generate_series(1, 5)) = 5
                      AND (teste.estado_98(NULL, 'garcom@loja-a.local') ->> 'bloqueado')::boolean
                      AND NOT (teste.estado_98('198.51.100.20', 'garcom@loja-a.local') ->> 'bloqueado')::boolean,
  '4. sem cabeçalho de origem a conta é a de antes, e não atinge quem tem origem');
SELECT teste.conferir(teste.recusa_98('SELECT public.login_tentativas_sucesso()') = '42501 permission denied for function login_tentativas_sucesso',
  '4. o anon continua sem o caminho que zera');
RESET ROLE;

-- O acerto limpa só a conta do lugar de quem entrou.
SELECT set_config('request.jwt.claims', '{"role": "authenticated", "email": "admin@loja-a.local", "sub": "00000000-0000-4000-8000-000000000098"}', true);
SELECT set_config('request.headers', '{"cf-connecting-ip": "198.51.100.20"}', true);
SET LOCAL ROLE authenticated;
SELECT public.login_tentativas_sucesso();
RESET ROLE;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.login_tentativas WHERE chave = 'o:' || md5('admin@loja-a.local|198.51.100.20'))
                      AND NOT EXISTS (SELECT 1 FROM public.login_tentativas WHERE chave = 'g:' || md5('admin@loja-a.local|198.51.100.20'))
                      AND EXISTS (SELECT 1 FROM public.login_tentativas WHERE chave = 'o:' || md5('admin@loja-a.local|203.0.113.50'))
                      AND EXISTS (SELECT 1 FROM public.login_tentativas WHERE chave = 'g:' || md5('admin@loja-a.local|203.0.113.50')),
  '4. o acerto do dono limpa a conta dele (lugar e grupo) e não a do atacante');
ROLLBACK;
