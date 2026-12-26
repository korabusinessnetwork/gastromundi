-- Cenários da 20270413 (rodada 296): a tela e o banco aceitam o mesmo combo,
-- e o combo, a composição e as escolhas gravam juntos.
--
-- g11 do QA de 24/12/2026: a tela deixava salvar o combo só com o principal,
-- ou só com grupos de escolha, e salvar_combo recusava ("Adicione ao menos um
-- produto ou subproduto ao combo."); os grupos iam depois, noutra chamada.
-- g29: as descrições dos add-ons traziam "(add-on pago, decisão 019)".
--
-- Os cadastros são gravados pela função, como o gerente da tela grava (papel
-- authenticated, com o gerente ativo no cadastro, teste.como_em_dia, que a
-- 20270331 da main exige para gravar em combos e escolhas); a vitrine e o pedido rodam como o visitante (anon), e a
-- venda do delivery como o caixa, como o PostgREST faz.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

-- Executa como quem chama e devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.recusa171(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;

-- A loja A recebendo pedidos, com quatro produtos e estoque, e um produto da
-- loja B para tentar usar como opção:
--   17101 Lanche 171 (R$ 20), 17102 Suco 171 (R$ 7), 17103 Refri 171 (R$ 6),
--   17104 Batata 171 (R$ 9), todos com 10 no estoque; 17191 Produto B 171.
CREATE OR REPLACE FUNCTION teste.loja171() RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.assinaturas (tenant_id, status, data_vencimento, carencia_dias)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'ativo', current_date + 20, 3)
  ON CONFLICT (tenant_id) DO UPDATE SET status = 'ativo', data_vencimento = current_date + 20, isento_ate = NULL;
  INSERT INTO public.config_delivery (tenant_id, aberto, horario, pedido_minimo, permite_retirada, endereco_origem)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', true, '{}'::jsonb, 0, true, 'Rua da Loja A, 171')
  ON CONFLICT (tenant_id) DO UPDATE SET aberto = true, horario = '{}'::jsonb, pedido_minimo = 0,
    permite_retirada = true, endereco_origem = excluded.endereco_origem;
  INSERT INTO public.products (id, name, price, category, active, tenant_id) VALUES
    (17101, 'Lanche 171', 20, 'Lanches 171', true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (17102, 'Suco 171',    7, 'Bebidas 171', true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (17103, 'Refri 171',   6, 'Bebidas 171', true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (17104, 'Batata 171',  9, 'Porções 171', true, 'aaaaaaaa-0000-0000-0000-000000000001'),
    (17191, 'Produto B 171', 5, 'Bebidas 171', true, 'bbbbbbbb-0000-0000-0000-000000000002');
  INSERT INTO public.estoque (produto_id, tenant_id, quantidade, minimo)
  SELECT p, 'aaaaaaaa-0000-0000-0000-000000000001', 10, 0 FROM unnest(ARRAY[17101, 17102, 17103, 17104]::bigint[]) AS p
  ON CONFLICT (produto_id) DO UPDATE SET quantidade = 10, minimo = 0;
$$;

-- Os grupos como a tela manda (gruposParaGravar).
CREATE OR REPLACE FUNCTION teste.grupo171(p_nome text, p_minimo int, p_maximo int, p_produtos bigint[],
                                          p_origem text DEFAULT 'lista', p_categoria text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object(
    'nome', p_nome, 'minimo', p_minimo, 'maximo', p_maximo, 'origem', p_origem,
    'categoria', p_categoria, 'regra_preco', 'soma',
    'itens', COALESCE((SELECT jsonb_agg(jsonb_build_object('produto_id', x, 'preco_customizado', NULL, 'ativo', true) ORDER BY o)
                         FROM unnest(p_produtos) WITH ORDINALITY AS u(x, o)), '[]'::jsonb));
$$;

-- O combo pelo nome, na loja A.
CREATE OR REPLACE FUNCTION teste.combo171(p_nome text) RETURNS uuid LANGUAGE sql AS $$
  SELECT id FROM public.combos WHERE nome = p_nome AND tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001';
$$;

-- Os grupos de um combo, como texto comparável: "nome min max origem [produtos]".
CREATE OR REPLACE FUNCTION teste.grupos171(p_combo uuid) RETURNS text[] LANGUAGE sql AS $$
  SELECT COALESCE(array_agg(ge.nome || ' ' || ge.minimo || ' ' || ge.maximo || ' ' || ge.origem || ' '
           || COALESCE(ge.categoria, '-') || ' ' || COALESCE((SELECT string_agg(gei.produto_id::text, ',' ORDER BY gei.ordem)
                                                                 FROM public.grupo_escolha_itens gei WHERE gei.grupo_id = ge.id), '-')
           ORDER BY ge.ordem), ARRAY[]::text[])
    FROM public.grupos_escolha ge WHERE ge.combo_id = p_combo;
$$;

-- O pedido de retirada que a vitrine manda.
CREATE OR REPLACE FUNCTION teste.pedido171(p_itens jsonb, p_telefone text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object(
    'cliente',   jsonb_build_object('nome', 'Bia', 'telefone', p_telefone),
    'entrega',   jsonb_build_object('tipo', 'retirada'),
    'pagamento', jsonb_build_object('forma', 'pix'),
    'itens',     p_itens);
$$;

-- O combo como o cardápio público devolve, ou NULL quando ele não está lá.
CREATE OR REPLACE FUNCTION teste.vitrine171(p_nome text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT c FROM jsonb_array_elements(public.cardapio_publico('loja-a') -> 'combos') c WHERE c ->> 'nome' = p_nome;
$$;

-- A opção de um combo, pelo produto: o id que a vitrine manda no pedido.
CREATE OR REPLACE FUNCTION teste.opcao171(p_combo uuid, p_produto bigint) RETURNS uuid LANGUAGE sql AS $$
  SELECT gei.id FROM public.grupo_escolha_itens gei JOIN public.grupos_escolha ge ON ge.id = gei.grupo_id
   WHERE ge.combo_id = p_combo AND gei.produto_id = p_produto;
$$;

-- Uma requisição do PostgREST: a gravação e, no fim dela, o COMMIT, que é
-- quando o gatilho adiado combo_nao_fica_vazio confere o combo. Aqui o fim é
-- antecipado com SET CONSTRAINTS ... IMMEDIATE, para o bloco poder terminar
-- em ROLLBACK. Devolve 'SQLSTATE mensagem' da recusa, ou NULL.
CREATE OR REPLACE FUNCTION teste.requisicao171(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  SET CONSTRAINTS public.combo_nao_fica_vazio IMMEDIATE;
  SET CONSTRAINTS public.combo_nao_fica_vazio DEFERRED;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;

GRANT EXECUTE ON FUNCTION teste.recusa171(text), teste.grupo171(text, int, int, bigint[], text, text),
  teste.combo171(text), teste.grupos171(uuid), teste.pedido171(jsonb, text), teste.vitrine171(text),
  teste.opcao171(uuid, bigint), teste.requisicao171(text) TO anon, authenticated;

-- ── 1. O defeito: o combo só com o principal ───────────────────────
-- A tela deixava salvar e o banco recusava. A aba aberta antes do deploy
-- chama com os sete parâmetros de antes, e passa a ser atendida.
BEGIN;
SELECT teste.loja171();
SELECT teste.como_em_dia('gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa171($$SELECT public.salvar_combo(NULL, 'Promo 171', 17101, 'substituir', 15, '[]', '[]')$$) IS NULL,
  '1. o combo só com o produto principal é aceito, também pela aba de antes do deploy (sete parâmetros)');
RESET ROLE;
SELECT teste.conferir((SELECT item_principal_id = 17101 AND modo = 'substituir' AND preco_total = 15 AND ativo
                         FROM public.combos WHERE id = teste.combo171('Promo 171')),
  '1. ele grava o principal, o modo e o preço');
ROLLBACK;

-- ── 2. Principal e uma escolha, sem outros itens ───────────────────
BEGIN;
SELECT teste.loja171();
SELECT teste.como_em_dia('gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa171($$SELECT public.salvar_combo(NULL, 'Lanche e Bebida 171', 17101, 'combo', 25, '[]', '[]',
    '[{"nome": "Bebida", "minimo": 1, "maximo": 1, "origem": "lista", "categoria": null, "regra_preco": "soma",
       "itens": [{"produto_id": 17102, "preco_customizado": 2, "ativo": true},
                 {"produto_id": 17103, "preco_customizado": null, "ativo": false}]}]')$$) IS NULL,
  '2. o combo com o principal e só uma escolha é aceito');
RESET ROLE;
SELECT teste.conferir(teste.grupos171(teste.combo171('Lanche e Bebida 171')) = ARRAY['Bebida 1 1 lista - 17102,17103'],
  '2. a escolha entra na mesma chamada, com as opções na ordem da tela');
SELECT teste.conferir((SELECT bool_and(gei.tenant_id = :A AND ge.tenant_id = :A AND ge.regra_preco = 'soma' AND ge.ordem = 0)
                              AND array_agg(gei.preco_customizado ORDER BY gei.ordem)::text = '{2.00,NULL}'
                              AND array_agg(gei.ativo ORDER BY gei.ordem) = ARRAY[true, false]
                         FROM public.grupo_escolha_itens gei JOIN public.grupos_escolha ge ON ge.id = gei.grupo_id
                        WHERE ge.combo_id = teste.combo171('Lanche e Bebida 171')),
  '2. o grupo e as opções nascem na loja de quem salvou, com o acréscimo e a opção desligada como vieram');
ROLLBACK;

-- ── 3. O combo só de escolhas ──────────────────────────────────────
BEGIN;
SELECT teste.loja171();
SELECT teste.como_em_dia('gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa171(format($$SELECT public.salvar_combo(NULL, 'Monte 171', NULL, 'combo', 25, '[]', '[]', %L)$$,
    jsonb_build_array(teste.grupo171('Lanche', 1, 1, ARRAY[17101]),
                      teste.grupo171('Bebida', 0, 0, ARRAY[]::bigint[], 'categoria', 'Bebidas 171')))) IS NULL,
  '3. o combo só de escolhas, sem principal nem composição, é aceito');
RESET ROLE;
SELECT teste.conferir((SELECT item_principal_id IS NULL AND preco_total = 25 FROM public.combos WHERE id = teste.combo171('Monte 171'))
                      AND NOT EXISTS (SELECT 1 FROM public.combo_produtos WHERE combo_id = teste.combo171('Monte 171'))
                      AND NOT EXISTS (SELECT 1 FROM public.combo_subprodutos WHERE combo_id = teste.combo171('Monte 171')),
  '3. ele nasce sem principal e sem composição');
SELECT teste.conferir(teste.grupos171(teste.combo171('Monte 171')) = ARRAY['Lanche 1 1 lista - 17101', 'Bebida 0 0 categoria Bebidas 171 -'],
  '3. as duas escolhas entram juntas: a lista com a opção, e a categoria inteira sem opção cadastrada');
ROLLBACK;

-- ── 4. O combo vazio continua recusado, com a frase da tela ────────
BEGIN;
SELECT teste.loja171();
CREATE TEMP TABLE antes171 AS SELECT (SELECT count(*) FROM public.combos) AS combos, (SELECT count(*) FROM public.grupos_escolha) AS grupos;
GRANT SELECT ON antes171 TO authenticated;
SELECT teste.como_em_dia('gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa171($$SELECT public.salvar_combo(NULL, 'Vazio 171', NULL, 'combo', 10, '[]', '[]', '[]')$$)
    = 'P0001 O combo está vazio. Escolha o produto principal, adicione outro produto ou subproduto, ou crie uma escolha para o cliente.',
  '4. sem nada fixo e sem escolha, o combo é recusado com a frase da tela');
SELECT teste.conferir(teste.recusa171(format($$SELECT public.salvar_combo(NULL, 'Opcional 171', NULL, 'combo', 10, '[]', '[]', %L)$$,
    jsonb_build_array(teste.grupo171('Extras', 0, 0, ARRAY[17102, 17103]))))
    = 'P0001 No combo só de escolhas, ao menos uma escolha precisa ter opções e mínimo 1 ou mais, para o cliente sempre levar alguma coisa.',
  '4. só escolhas opcionais não bastam: o cliente levaria o combo sem nada');
SELECT teste.conferir(teste.recusa171(format($$SELECT public.salvar_combo(NULL, 'Sem opção 171', NULL, 'combo', 10, '[]', '[]', %L)$$,
    jsonb_build_array(teste.grupo171('Lanche', 1, 1, ARRAY[]::bigint[]),
                      teste.grupo171('Bebida', 1, 1, ARRAY[]::bigint[], 'categoria', '   '))))
    = 'P0001 No combo só de escolhas, ao menos uma escolha precisa ter opções e mínimo 1 ou mais, para o cliente sempre levar alguma coisa.',
  '4. escolha obrigatória sem opção (lista vazia, categoria em branco) também não basta');
SELECT teste.conferir(teste.recusa171($$SELECT public.salvar_combo(NULL, 'Aba antiga 171', NULL, 'combo', 10, '[]', '[]')$$)
    = 'P0001 Para salvar combo só de escolhas, recarregue a página. Se esta frase voltar, espere uns minutos: a atualização do sistema ainda está chegando.',
  '4. a aba de antes do deploy, sem nada fixo, recebe a frase de recarregar em vez de gravar o combo vazio');
SELECT teste.conferir(teste.recusa171(format($$SELECT public.salvar_combo(NULL, 'Substitui 171', NULL, 'substituir', 10, '[]', '[]', %L)$$,
    jsonb_build_array(teste.grupo171('Lanche', 1, 1, ARRAY[17101]))))
    = 'P0001 Para substituir um produto, escolha o produto principal.',
  '4. substituir sem principal é recusado, como na tela');
SELECT teste.conferir(teste.recusa171($$SELECT public.salvar_combo(NULL, 'Sem preço 171', 17101, 'combo', 0, '[]', '[]', '[]')$$)
    = 'P0001 Informe o preço do combo.'
  AND teste.recusa171($$SELECT public.salvar_combo(NULL, 'Sem preço 171', 17101, 'combo', NULL, '[]', '[]', '[]')$$)
    = 'P0001 Informe o preço do combo.'
  AND teste.recusa171($$SELECT public.salvar_combo(NULL, 'Sem preço 171', 17101, 'combo', 'NaN', '[]', '[]', '[]')$$)
    = 'P0001 Informe o preço do combo.',
  '4. preço zero, vazio ou que não é número é recusado, como na tela');
-- Ajuste da revisão (B-2): a coluna guarda dois decimais, e 0,004 virava R$ 0,00.
SELECT teste.conferir(teste.recusa171($$SELECT public.salvar_combo(NULL, 'Quase zero 171', 17101, 'combo', 0.004, '[]', '[]', '[]')$$)
    = 'P0001 Informe o preço do combo.'
  AND teste.recusa171($$SELECT public.salvar_combo(NULL, 'Quase zero 171', 17101, 'combo', 0.001, '[]', '[]')$$)
    = 'P0001 Informe o preço do combo.'
  AND teste.recusa171($$SELECT public.salvar_combo(NULL, 'Meio centavo 171', 17101, 'combo', 0.005, '[]', '[]', '[]')$$) IS NULL,
  '4. preço que arredonda para zero centavo é recusado, também pela aba antiga; meio centavo passa, como na tela');
SELECT teste.conferir((SELECT preco_total FROM public.combos WHERE id = teste.combo171('Meio centavo 171')) = 0.01,
  '4. e o meio centavo fica gravado como R$ 0,01, nunca R$ 0,00');
DELETE FROM public.combos WHERE id = teste.combo171('Meio centavo 171');
-- Segundo ajuste da revisão: o preço próprio negativo de um item ("-5" digitado
-- no campo do preço para este combo) caía na constraint da tabela (23514), e a
-- tela dizia só "tente de novo" a cada clique.
SELECT teste.conferir(teste.recusa171($$SELECT public.salvar_combo(NULL, 'Item negativo 171', 17101, 'combo', 10, '[]',
      '[{"produto_id": 17102, "quantidade": 1, "preco_customizado": -5}]', '[]')$$)
    = 'P0001 Confira os preços dos itens: nenhum pode ser negativo.'
  AND teste.recusa171($$SELECT public.salvar_combo(NULL, 'Item negativo 171', 17101, 'combo', 10,
      '[{"subproduto_id": "5a000000-0000-0000-0000-000000000001", "quantidade": 1, "preco_customizado": -0.5}]', '[]')$$)
    = 'P0001 Confira os preços dos itens: nenhum pode ser negativo.'
  AND teste.recusa171($$SELECT public.salvar_combo(NULL, 'Item zero 171', 17101, 'combo', 10, '[]',
      '[{"produto_id": 17102, "quantidade": 1, "preco_customizado": 0}]', '[]')$$) IS NULL,
  '4. preço próprio negativo de um produto ou subproduto é recusado com a frase da tela, também pela aba antiga; zero passa');
DELETE FROM public.combos WHERE id = teste.combo171('Item zero 171');
-- Ajuste da revisão do segundo ajuste: o item negativo puxa o total calculado
-- da tela para zero ou menos (principal de R$ 20 e um produto a -25 dão -5), e
-- o banco, como a tela, respondia pelo preço do combo e escondia o item.
SELECT teste.conferir(teste.recusa171($$SELECT public.salvar_combo(NULL, 'Total negativo 171', 17101, 'combo', -5, '[]',
      '[{"produto_id": 17102, "quantidade": 1, "preco_customizado": -25}]', '[]')$$)
    = 'P0001 Confira os preços dos itens: nenhum pode ser negativo.'
  AND teste.recusa171($$SELECT public.salvar_combo(NULL, 'Total negativo 171', 17101, 'combo', 0, '[]',
      '[{"produto_id": 17102, "quantidade": 1, "preco_customizado": -25}]')$$)
    = 'P0001 Confira os preços dos itens: nenhum pode ser negativo.',
  '4. o item negativo que deixa o total zerado ou negativo pede para conferir os itens, como na tela, também pela aba antiga');
SELECT teste.conferir(teste.recusa171($$SELECT public.salvar_combo(NULL, '   ', 17101, 'combo', 10, '[]', '[]', '[]')$$)
    = 'P0001 Informe o nome do combo.',
  '4. nome em branco é recusado, como antes');
SELECT teste.conferir(teste.recusa171($$SELECT public.salvar_combo(NULL, 'Torto 171', 17101, 'combo', 10, '[]', '[]', '{}')$$)
    = 'P0001 A composição do combo veio em formato inválido.'
  AND teste.recusa171($$SELECT public.salvar_combo(NULL, 'Torto 171', 17101, 'combo', 10, '[]', '[]', '[1]')$$)
    = 'P0001 A composição do combo veio em formato inválido.'
  AND teste.recusa171($$SELECT public.salvar_combo(NULL, 'Torto 171', 17101, 'combo', 10, '[]', '[]', '[{"nome": "X", "minimo": 1, "maximo": 1, "itens": {}}]')$$)
    = 'P0001 A composição do combo veio em formato inválido.',
  '4. grupos fora de lista, grupo que não é objeto e opções fora de lista são recusados');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) FROM public.combos) = (SELECT combos FROM antes171)
                      AND (SELECT count(*) FROM public.grupos_escolha) = (SELECT grupos FROM antes171),
  '4. nenhuma recusa gravou combo nem grupo');
ROLLBACK;

-- ── 5. A janela fechada: combo e escolhas, tudo ou nada ────────────
-- Uma falha no meio das escolhas (opção de outra loja) desfaz o combo inteiro:
-- não existe mais o combo salvo sem composição e sem grupo.
BEGIN;
SELECT teste.loja171();
SELECT teste.como_em_dia('gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa171(format($$SELECT public.salvar_combo(NULL, 'Quebra 171', NULL, 'combo', 25, '[]', '[]', %L)$$,
    jsonb_build_array(teste.grupo171('Lanche', 1, 1, ARRAY[17101]), teste.grupo171('Bebida', 1, 1, ARRAY[17191]))))
    = 'P0001 Esse item é de outro estabelecimento e não pode ser usado aqui.',
  '5. a opção da loja B no segundo grupo recusa a gravação inteira');
RESET ROLE;
SELECT teste.conferir(teste.combo171('Quebra 171') IS NULL,
  '5. o combo novo não ficou gravado sem as escolhas (a janela de antes)');

SELECT teste.como_em_dia('gerente', :A); SET LOCAL ROLE authenticated;
SELECT public.salvar_combo(NULL, 'Monte 171', NULL, 'combo', 25, '[]', '[]',
  jsonb_build_array(teste.grupo171('Lanche', 1, 1, ARRAY[17101])));
RESET ROLE;
CREATE TEMP TABLE grupo_antes171 AS SELECT id FROM public.grupos_escolha WHERE combo_id = teste.combo171('Monte 171');
GRANT SELECT ON grupo_antes171 TO authenticated;
SELECT teste.como_em_dia('gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa171(format($$SELECT public.salvar_combo(%L, 'Monte Grande 171', NULL, 'combo', 30, '[]', '[]', %L)$$,
    teste.combo171('Monte 171'), jsonb_build_array(teste.grupo171('Bebida', 1, 1, ARRAY[17191]))))
    = 'P0001 Esse item é de outro estabelecimento e não pode ser usado aqui.'
  AND teste.recusa171(format($$SELECT public.salvar_combo(%L, 'Monte Grande 171', NULL, 'combo', 30, '[]', '[]', '[]')$$,
    teste.combo171('Monte 171')))
    = 'P0001 O combo está vazio. Escolha o produto principal, adicione outro produto ou subproduto, ou crie uma escolha para o cliente.',
  '5. a edição com a opção de outra loja, e a que tiraria todas as escolhas, são recusadas');
RESET ROLE;
SELECT teste.conferir((SELECT nome = 'Monte 171' AND preco_total = 25 FROM public.combos WHERE id = teste.combo171('Monte 171'))
                      AND (SELECT array_agg(id) FROM public.grupos_escolha WHERE combo_id = teste.combo171('Monte 171'))
                          = (SELECT array_agg(id) FROM grupo_antes171),
  '5. depois das recusas, o combo continua com o nome, o preço e o mesmo grupo de antes');

SELECT teste.como_em_dia('gerente', :A); SET LOCAL ROLE authenticated;
SELECT public.salvar_combo(teste.combo171('Monte 171'), 'Monte Grande 171', NULL, 'combo', 30, '[]', '[]',
  jsonb_build_array(teste.grupo171('Lanche', 1, 2, ARRAY[17101, 17104]), teste.grupo171('Bebida', 1, 1, ARRAY[17102])));
RESET ROLE;
SELECT teste.conferir(teste.grupos171(teste.combo171('Monte Grande 171')) = ARRAY['Lanche 1 2 lista - 17101,17104', 'Bebida 1 1 lista - 17102']
                      AND NOT EXISTS (SELECT 1 FROM public.grupos_escolha WHERE id IN (SELECT id FROM grupo_antes171)),
  '5. a edição troca as escolhas inteiras, na mesma chamada do nome e do preço');
ROLLBACK;

-- ── 6. A aba de antes do deploy não mexe nas escolhas ──────────────
-- Ela chama sem os grupos e grava as escolhas depois, como sempre fez; a
-- função não apaga o que ela vai regravar em seguida.
BEGIN;
SELECT teste.loja171();
SELECT teste.como_em_dia('gerente', :A); SET LOCAL ROLE authenticated;
SELECT public.salvar_combo(NULL, 'Lanche e Bebida 171', 17101, 'combo', 25, '[]', '[]',
  jsonb_build_array(teste.grupo171('Bebida', 1, 1, ARRAY[17102, 17103])));
SELECT public.salvar_combo(teste.combo171('Lanche e Bebida 171'), 'Lanche e Bebida 171', 17101, 'combo', 26,
  '[]', '[{"produto_id": 17104, "quantidade": 1}]');
RESET ROLE;
SELECT teste.conferir(teste.grupos171(teste.combo171('Lanche e Bebida 171')) = ARRAY['Bebida 1 1 lista - 17102,17103']
                      AND (SELECT preco_total = 26 FROM public.combos WHERE id = teste.combo171('Lanche e Bebida 171'))
                      AND (SELECT array_agg(produto_id) FROM public.combo_produtos WHERE combo_id = teste.combo171('Lanche e Bebida 171')) = ARRAY[17104]::bigint[],
  '6. a chamada sem os grupos grava o combo e a composição e deixa as escolhas como estavam');
ROLLBACK;

-- ── 7. Quem pode salvar continua o mesmo ───────────────────────────
BEGIN;
SELECT teste.loja171();
SELECT teste.como_em_dia('gerente', :A); SET LOCAL ROLE authenticated;
SELECT public.salvar_combo(NULL, 'Monte 171', NULL, 'combo', 25, '[]', '[]',
  jsonb_build_array(teste.grupo171('Lanche', 1, 1, ARRAY[17101])));
RESET ROLE;
SELECT teste.como('garcom', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa171(format($$SELECT public.salvar_combo(NULL, 'Do garçom 171', NULL, 'combo', 10, '[]', '[]', %L)$$,
    jsonb_build_array(teste.grupo171('Lanche', 1, 1, ARRAY[17101])))) LIKE '42501 %',
  '7. o garçom não cria combo de escolhas (RLS de combos)');
SELECT teste.conferir(teste.recusa171(format($$SELECT public.salvar_combo(%L, 'Mexido 171', NULL, 'combo', 1, '[]', '[]', '[]')$$,
    teste.combo171('Monte 171'))) LIKE 'P0001 %'
  AND teste.recusa171(format($$SELECT public.salvar_combo(%L, 'Mexido 171', NULL, 'combo', 1, '[]', '[]', %L)$$,
    teste.combo171('Monte 171'), jsonb_build_array(teste.grupo171('Lanche', 1, 1, ARRAY[17104]))))
    = 'P0002 Este combo não existe mais, ou seu usuário não pode alterá-lo.',
  '7. o garçom não edita o combo nem troca as escolhas dele');
RESET ROLE;
-- O id é lido antes de trocar de loja: na sessão da loja B o combo da A nem aparece.
SELECT teste.combo171('Monte 171') AS combo_a171 \gset
SELECT teste.como_em_dia('gerente', :B); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.recusa171(format($$SELECT public.salvar_combo(%L, 'Tomado 171', NULL, 'combo', 1, '[]', '[]', %L)$$,
    :'combo_a171', jsonb_build_array(teste.grupo171('Lanche', 1, 1, ARRAY[17191]))))
    = 'P0002 Este combo não existe mais, ou seu usuário não pode alterá-lo.',
  '7. o gerente da loja B não edita o combo da loja A nem as escolhas dele');
RESET ROLE;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.combos WHERE nome = 'Tomado 171'),
  '7. e nada nasce na loja B com o nome que ele mandou');
SELECT teste.conferir((SELECT nome FROM public.combos WHERE id = teste.combo171('Monte 171')) = 'Monte 171'
                      AND teste.grupos171(teste.combo171('Monte 171')) = ARRAY['Lanche 1 1 lista - 17101'],
  '7. o combo e as escolhas continuam como o gerente da loja A deixou');
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.recusa171($$SELECT public.salvar_combo(NULL, 'Anônimo 171', 17101, 'combo', 1, '[]', '[]', '[]')$$) LIKE '42501 %',
  '7. o visitante não executa a função');
RESET ROLE;
SELECT teste.conferir(NOT has_function_privilege('anon', 'public.salvar_combo(uuid, text, bigint, text, numeric, jsonb, jsonb, jsonb)', 'EXECUTE')
                      AND has_function_privilege('authenticated', 'public.salvar_combo(uuid, text, bigint, text, numeric, jsonb, jsonb, jsonb)', 'EXECUTE')
                      AND to_regprocedure('public.salvar_combo(uuid, text, bigint, text, numeric, jsonb, jsonb)') IS NULL
                      AND NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.salvar_combo(uuid, text, bigint, text, numeric, jsonb, jsonb, jsonb)'::regprocedure),
  '7. uma assinatura só, que roda com a permissão de quem chama, fechada ao visitante');
ROLLBACK;

-- ── 8. O combo só de escolhas na vitrine, no pedido e na baixa ─────
BEGIN;
SELECT teste.loja171();
SELECT teste.como_em_dia('gerente', :A); SET LOCAL ROLE authenticated;
SELECT public.salvar_combo(NULL, 'Monte 171', NULL, 'combo', 25, '[]', '[]',
  '[{"nome": "Lanche", "minimo": 1, "maximo": 1, "origem": "lista", "categoria": null, "regra_preco": "soma",
     "itens": [{"produto_id": 17101, "preco_customizado": null, "ativo": true}]},
    {"nome": "Bebida", "minimo": 1, "maximo": 1, "origem": "lista", "categoria": null, "regra_preco": "soma",
     "itens": [{"produto_id": 17102, "preco_customizado": 2, "ativo": true},
               {"produto_id": 17103, "preco_customizado": null, "ativo": true}]}]');
SELECT public.salvar_combo(NULL, 'Promo 171', 17101, 'combo', 15, '[]', '[]', '[]');
RESET ROLE;
-- Os ids que a vitrine entrega ao cliente, lidos antes de virar visitante.
SELECT teste.combo171('Monte 171') AS monte171, teste.combo171('Promo 171') AS promo171,
       teste.opcao171(teste.combo171('Monte 171'), 17101) AS lanche171,
       teste.opcao171(teste.combo171('Monte 171'), 17102) AS suco171 \gset
SELECT teste.conferir(NOT public.combo_indisponivel(teste.combo171('Monte 171'), :A)
                      AND NOT public.combo_acabou(teste.combo171('Monte 171'), :A),
  '8. o combo só de escolhas está disponível para o site (nada fixo nele para acabar)');
SET LOCAL ROLE anon;
SELECT teste.conferir(teste.vitrine171('Monte 171') -> 'inclui' = '[]'::jsonb
                      AND (teste.vitrine171('Monte 171') ->> 'preco')::numeric = 25
                      AND jsonb_path_query_array(teste.vitrine171('Monte 171'), '$.grupos[*].nome') = '["Lanche", "Bebida"]'::jsonb
                      AND jsonb_path_query_array(teste.vitrine171('Monte 171'), '$.grupos[1].itens[*].preco') = '[2, 0]'::jsonb,
  '8. a vitrine mostra o combo só de escolhas com as duas escolhas e o acréscimo do suco');
SELECT teste.conferir(teste.vitrine171('Promo 171') -> 'inclui' = '[{"nome": "Lanche 171", "qtd": 1}]'::jsonb,
  '8. o combo só com o principal diz na vitrine o que vem nele');
SELECT teste.conferir(teste.recusa171(format($$SELECT public.criar_pedido_delivery('loja-a', %L::jsonb)$$, teste.pedido171(
    jsonb_build_array(jsonb_build_object('combo_id', :'monte171', 'qtd', 1,
      'complementos', jsonb_build_array(:'lanche171'))), '51999171001')))
    = 'P0001 Escolha ao menos 1 opção(ões) em "Bebida".',
  '8. o pedido do combo só de escolhas sem a bebida obrigatória é recusado: ninguém leva o combo vazio');
SELECT teste.conferir(teste.recusa171(format($$SELECT public.criar_pedido_delivery('loja-a', %L::jsonb)$$, teste.pedido171(
    jsonb_build_array(
      jsonb_build_object('combo_id', :'monte171', 'qtd', 1, 'complementos', jsonb_build_array(:'lanche171', :'suco171')),
      jsonb_build_object('combo_id', :'promo171', 'qtd', 1)), '51999171002'))) IS NULL,
  '8. o pedido com o combo montado (lanche e suco) e o combo só com o principal entra');
RESET ROLE;
SELECT teste.conferir((SELECT subtotal = 25 + 2 + 15 FROM public.delivery_pedidos WHERE cliente_telefone = '51999171002')
                      AND (SELECT i.produto_id IS NULL AND i.preco_unit = 27
                                  AND i.escolhas_texto = 'Lanche: Lanche 171, Bebida: Suco 171'
                             FROM public.delivery_pedido_itens i JOIN public.delivery_pedidos p ON p.id = i.pedido_id
                            WHERE p.cliente_telefone = '51999171002' AND i.combo_id = teste.combo171('Monte 171')),
  '8. o pedido cobra o combo com o acréscimo do suco e grava as escolhas no item');
UPDATE public.delivery_pedidos SET status = 'em_preparo' WHERE cliente_telefone = '51999171002';
UPDATE public.delivery_pedidos SET status = 'saiu_entrega' WHERE cliente_telefone = '51999171002';
CREATE TEMP TABLE venda171 (r jsonb);
GRANT ALL ON venda171 TO authenticated;
SELECT teste.como('caixa', :A); SET LOCAL ROLE authenticated;
INSERT INTO venda171 SELECT public.registrar_venda_delivery(id) FROM public.delivery_pedidos WHERE cliente_telefone = '51999171002';
RESET ROLE;
SELECT teste.conferir((SELECT jsonb_object_agg(b ->> 'produto_id', (b ->> 'qtd')::numeric)
                         FROM venda171, jsonb_array_elements(r -> 'baixas') b WHERE b ? 'produto_id')
                      = '{"17101": 2, "17102": 1}'::jsonb
                      AND (SELECT jsonb_array_length(r -> 'falhas') = 0 FROM venda171),
  '8. a entrega baixa o lanche e o suco escolhidos no combo montado, e o lanche do combo só com o principal');
SELECT teste.conferir((SELECT array_agg(quantidade ORDER BY produto_id) FROM public.estoque WHERE produto_id IN (17101, 17102, 17103))
                      = ARRAY[8, 9, 10]::numeric[],
  '8. o estoque do refri, que não foi escolhido, fica como estava');
ROLLBACK;

-- ── 9. Escolha obrigatória que esvaziou na hora: o pedido é recusado ──
-- O cadastro tinha opção; no dia, as duas bebidas foram pausadas no site.
BEGIN;
SELECT teste.loja171();
SELECT teste.como_em_dia('gerente', :A); SET LOCAL ROLE authenticated;
SELECT public.salvar_combo(NULL, 'Monte 171', NULL, 'combo', 25, '[]', '[]',
  jsonb_build_array(teste.grupo171('Bebida', 1, 1, ARRAY[17102, 17103])));
RESET ROLE;
SELECT teste.combo171('Monte 171') AS monte171 \gset
INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel) VALUES (:A, 17102, false), (:A, 17103, false);
SET LOCAL ROLE anon;
-- Rodada 331 (TD087, 20270510): o combo de montar sem opção sai da vitrine;
-- até ela, aparecia com a escolha obrigatória vazia.
SELECT teste.conferir(teste.vitrine171('Monte 171') IS NULL,
  '9. a vitrine não mostra o combo de montar com a escolha obrigatória sem opção');
SELECT teste.conferir(teste.recusa171(format($$SELECT public.criar_pedido_delivery('loja-a', %L::jsonb)$$, teste.pedido171(
    jsonb_build_array(jsonb_build_object('combo_id', :'monte171', 'qtd', 1)), '51999171003')))
    = 'P0001 Monte 171 acabou, tire da sacola para continuar.',
  '9. e o pedido do combo é recusado pelo nome, em vez de sair vazio');
RESET ROLE;
ROLLBACK;

-- ── 10. Os add-ons sem jargão (g29) ────────────────────────────────
SELECT teste.conferir((SELECT count(*) = 2 AND bool_and(descricao !~* 'decis[aã]o|add-?on|/') FROM public.addons WHERE codigo IN ('nfe', 'tef')),
  '10. as duas descrições de add-on não citam decisão interna nem "add-on pago"');
SELECT teste.conferir((SELECT descricao LIKE '%NFC-e%' AND descricao !~ 'NF-e' FROM public.addons WHERE codigo = 'nfe'),
  '10. a da nota fiscal fala da NFC-e, que é a nota que o sistema emite');

-- ── 11. O combo não fica vazio por fora de salvar_combo (ajuste) ────
-- B-1 da revisão de segurança: a regra só existia dentro da função, e o
-- gerente, com a própria sessão, gravava direto nas tabelas pelo PostgREST:
-- o combo vazio ia para a vitrine e era vendido pelo preço cheio. E a aba
-- aberta antes do deploy, ao gravar as escolhas numa segunda chamada,
-- apagava as que a tela nova tinha acabado de salvar no combo sem principal.
-- Cada teste.requisicao171 é uma requisição, conferida no fim, como no COMMIT.
BEGIN;
SELECT teste.loja171();
SELECT teste.como_em_dia('gerente', :A); SET LOCAL ROLE authenticated;
SELECT public.salvar_combo(NULL, 'Monte 171', NULL, 'combo', 25, '[]', '[]',
  jsonb_build_array(teste.grupo171('Lanche', 1, 1, ARRAY[17101]), teste.grupo171('Extras', 0, 0, ARRAY[17104])));
SELECT public.salvar_combo(NULL, 'Monte Bebida 171', NULL, 'combo', 12, '[]', '[]',
  jsonb_build_array(teste.grupo171('Bebida', 1, 1, ARRAY[]::bigint[], 'categoria', 'Bebidas 171')));
SELECT public.salvar_combo(NULL, 'Promo 171', 17101, 'substituir', 15, '[]', '[]', '[]');
SELECT public.salvar_combo(NULL, 'Lanche e Bebida 171', 17101, 'combo', 25, '[]', '[]',
  jsonb_build_array(teste.grupo171('Bebida', 1, 1, ARRAY[17102, 17103])));
RESET ROLE;
SELECT teste.combo171('Monte 171') AS monte171, teste.combo171('Monte Bebida 171') AS bebida171,
       teste.combo171('Promo 171') AS promo171, teste.combo171('Lanche e Bebida 171') AS lanchebebida171 \gset
SELECT teste.como_em_dia('gerente', :A); SET LOCAL ROLE authenticated;

SELECT teste.conferir(teste.requisicao171($$INSERT INTO public.combos (nome, preco_total) VALUES ('Vazio direto 171', 10)$$)
    = 'P0001 O combo está vazio. Escolha o produto principal, adicione outro produto ou subproduto, ou crie uma escolha para o cliente.',
  '11. o combo criado direto na tabela, sem nada, é recusado no fim da requisição com a frase da tela');
SELECT teste.conferir(teste.requisicao171(format($$DELETE FROM public.grupos_escolha WHERE combo_id = %L$$, :'monte171'))
    = 'P0001 O combo está vazio. Escolha o produto principal, adicione outro produto ou subproduto, ou crie uma escolha para o cliente.',
  '11. apagar direto as escolhas do combo só de escolhas é recusado');
SELECT teste.conferir(teste.requisicao171(format($$UPDATE public.grupos_escolha SET minimo = 0 WHERE combo_id = %L$$, :'monte171'))
    = 'P0001 No combo só de escolhas, ao menos uma escolha precisa ter opções e mínimo 1 ou mais, para o cliente sempre levar alguma coisa.'
  AND teste.requisicao171(format($$DELETE FROM public.grupo_escolha_itens WHERE grupo_id IN
        (SELECT id FROM public.grupos_escolha WHERE combo_id = %L AND nome = 'Lanche')$$, :'monte171'))
    = 'P0001 No combo só de escolhas, ao menos uma escolha precisa ter opções e mínimo 1 ou mais, para o cliente sempre levar alguma coisa.'
  AND teste.requisicao171(format($$UPDATE public.grupos_escolha SET categoria = '  ' WHERE combo_id = %L$$, :'bebida171'))
    = 'P0001 No combo só de escolhas, ao menos uma escolha precisa ter opções e mínimo 1 ou mais, para o cliente sempre levar alguma coisa.',
  '11. tornar opcional a única escolha obrigatória, tirar a última opção dela ou apagar a categoria também é recusado');
SELECT teste.conferir(teste.requisicao171(format($$UPDATE public.combos SET item_principal_id = NULL WHERE id = %L$$, :'promo171'))
    = 'P0001 O combo está vazio. Escolha o produto principal, adicione outro produto ou subproduto, ou crie uma escolha para o cliente.',
  '11. tirar direto o principal do combo que só tem ele é recusado');
RESET ROLE;
SELECT teste.conferir((SELECT count(*) FROM public.combos WHERE nome = 'Vazio direto 171') = 0
                      AND teste.grupos171(:'monte171') = ARRAY['Lanche 1 1 lista - 17101', 'Extras 0 0 lista - 17104']
                      AND teste.grupos171(:'bebida171') = ARRAY['Bebida 1 1 categoria Bebidas 171 -']
                      AND (SELECT item_principal_id FROM public.combos WHERE id = :'promo171') = 17101,
  '11. depois das recusas, nada ficou gravado pela metade: os combos estão como estavam');

-- A corrida com a aba antiga: ela salvou o combo com o principal (sete
-- parâmetros); a tela nova tirou o principal e pôs uma escolha; por último
-- chega a segunda chamada da aba antiga, salvarGrupos com a lista vazia.
SELECT teste.como_em_dia('gerente', :A); SET LOCAL ROLE authenticated;
SELECT public.salvar_combo(NULL, 'Corrida 171', 17101, 'combo', 25, '[]', '[]');
RESET ROLE;
SELECT teste.combo171('Corrida 171') AS corrida171 \gset
SELECT teste.como_em_dia('gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.requisicao171(format($$SELECT public.salvar_combo(%L, 'Corrida 171', NULL, 'combo', 25, '[]', '[]', %L)$$,
    :'corrida171', jsonb_build_array(teste.grupo171('Lanche', 1, 1, ARRAY[17101])))) IS NULL
  AND teste.requisicao171(format($$DELETE FROM public.grupos_escolha WHERE combo_id = %L$$, :'corrida171'))
    = 'P0001 O combo está vazio. Escolha o produto principal, adicione outro produto ou subproduto, ou crie uma escolha para o cliente.',
  '11. na corrida, a segunda chamada da aba antiga não apaga as escolhas que a tela nova gravou no combo sem principal');
RESET ROLE;
SELECT teste.conferir((SELECT item_principal_id IS NULL FROM public.combos WHERE id = :'corrida171')
                      AND teste.grupos171(:'corrida171') = ARRAY['Lanche 1 1 lista - 17101'],
  '11. e o combo fica inteiro como a tela nova salvou');

-- O que continua livre: a edição pela função, a aba antiga no combo com algo
-- fixo, os grupos do produto, as chaves do painel do delivery, excluir o
-- combo inteiro e excluir do cadastro o produto que era opção.
SELECT teste.como_em_dia('gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.requisicao171(format($$SELECT public.salvar_combo(%L, 'Monte 171', NULL, 'combo', 27, '[]', '[]', %L)$$,
    :'monte171', jsonb_build_array(teste.grupo171('Bebida', 1, 1, ARRAY[17102, 17103])))) IS NULL,
  '11. a edição pela função troca as escolhas inteiras do combo só de escolhas (apaga e regrava na mesma requisição)');
SELECT teste.conferir(teste.requisicao171(format($$SELECT public.salvar_combo(%L, 'Lanche e Bebida 171', 17101, 'combo', 26, '[]', '[]')$$,
    :'lanchebebida171')) IS NULL
  AND teste.requisicao171(format($$DELETE FROM public.grupos_escolha WHERE combo_id = %L$$, :'lanchebebida171')) IS NULL
  AND teste.requisicao171(format($$INSERT INTO public.grupos_escolha (combo_id, nome, minimo, maximo, origem, regra_preco, ordem)
        VALUES (%L, 'Bebida', 1, 1, 'lista', 'soma', 0)$$, :'lanchebebida171')) IS NULL,
  '11. a aba antiga continua salvando o combo com o principal e regravando as escolhas em chamadas separadas');
SELECT teste.conferir(teste.requisicao171($$INSERT INTO public.grupos_escolha (produto_id, nome, minimo, maximo, origem, regra_preco, ordem)
        VALUES (17102, 'Gelo', 0, 1, 'lista', 'soma', 0)$$) IS NULL
  AND teste.requisicao171($$DELETE FROM public.grupos_escolha WHERE produto_id = 17102$$) IS NULL,
  '11. os grupos de escolha do produto (fora de combo) continuam livres');
RESET ROLE;
-- Um combo vazio de antes desta migration, gravado sem passar pelo gatilho.
SET LOCAL session_replication_role = replica;
INSERT INTO public.combos (nome, preco_total, tenant_id) VALUES ('Antigo vazio 171', 9, :A);
SET LOCAL session_replication_role = origin;
SELECT teste.combo171('Antigo vazio 171') AS antigo171 \gset
SELECT teste.como_em_dia('gerente', :A); SET LOCAL ROLE authenticated;
SELECT teste.conferir(teste.requisicao171(format($$UPDATE public.combos SET ativo = false, descricao = 'Pausado', disponivel_delivery = false
        WHERE id = %L$$, :'antigo171')) IS NULL,
  '11. ligar, desligar e mudar a descrição de um combo antigo não esbarra na conferência');
SELECT teste.conferir(teste.requisicao171(format($$DELETE FROM public.combos WHERE id = %L$$, :'monte171')) IS NULL,
  '11. excluir o combo inteiro continua livre (as escolhas saem em cascata)');
SELECT teste.conferir(teste.combo171('Monte 171') IS NULL, '11. e o combo excluído sumiu mesmo');
-- O Lanche 171 é a única opção da escolha obrigatória do 'Corrida 171'.
SELECT teste.conferir(teste.requisicao171($$DELETE FROM public.products WHERE id = 17101$$) IS NULL,
  '11. excluir do cadastro o produto que era a única opção de um combo continua livre (a cascata não passa pela conferência)');
RESET ROLE;
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.products WHERE id = 17101), '11. e o produto saiu do cadastro');
-- Resíduo registrado no spec: o combo fica com a escolha sem opção, como a
-- escolha que esvazia no dia (bloco 9), e o pedido dele é recusado pelo nome.
SELECT teste.conferir(teste.grupos171(:'corrida171') = ARRAY['Lanche 1 1 lista - -'],
  '11. o combo cuja única opção foi excluída fica com a escolha vazia (resíduo do spec, como no bloco 9)');
ROLLBACK;

-- ── 12. Duas requisições ao mesmo tempo não esvaziam o combo (segundo ajuste) ──
-- Revisão independente: o gatilho conferia o combo no COMMIT sem travar nada.
-- Duas requisições, cada uma apagando uma das duas escolhas obrigatórias,
-- conferiam vendo a escolha que a outra apagou e ainda não tinha gravado: as
-- duas passavam, e o combo ficava vazio à venda. Aqui cada requisição é uma
-- conexão do banco (dblink), na sua transação, como o PostgREST faz, e a
-- sobreposição é forçada: a primeira para no meio do COMMIT, depois de
-- conferir o combo (o gatilho de teste pausa171, adiado e enfileirado depois,
-- espera uma trava que este script segura), e a segunda termina a requisição
-- nesse meio tempo. Os combos ficam gravados, para as conexões os verem, e
-- saem no fim do bloco.
CREATE EXTENSION IF NOT EXISTS dblink WITH SCHEMA teste;

-- Uma requisição de quem gerencia a loja: a conexão com a transação aberta.
CREATE OR REPLACE FUNCTION teste.sessao171(p_con text, p_tenant uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM teste.dblink_connect(p_con, format('host=%s port=%s dbname=%s user=%s',
    split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port'), current_database(), current_user));
  PERFORM teste.dblink_exec(p_con, format($q$BEGIN; SET LOCAL statement_timeout = '15s';
    SELECT teste.como_em_dia('gerente', %L); SET LOCAL ROLE authenticated$q$, p_tenant));
END $$;

-- O que a conexão respondeu: o resultado, ou 'ERRO ' e a mensagem da recusa.
CREATE OR REPLACE FUNCTION teste.resposta171(p_con text) RETURNS text LANGUAGE plpgsql
SET client_min_messages = warning AS $$
DECLARE
  v text;
  n int;
BEGIN
  SELECT r INTO v FROM teste.dblink_get_result(p_con, false) AS t(r text);
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN
    v := 'ERRO ' || teste.dblink_error_message(p_con);
  END IF;
  -- O dblink pede mais uma leitura, vazia, antes de a conexão aceitar outro comando.
  PERFORM 1 FROM teste.dblink_get_result(p_con, false) AS t(r text);
  RETURN v;
END $$;

-- Espera até haver p_travas pedidos de trava na fila do banco (verdadeiro) ou
-- até a conexão p_con terminar o que estava fazendo (falso), por até 15 s.
CREATE OR REPLACE FUNCTION teste.espera171(p_travas int, p_con text DEFAULT NULL) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  FOR i IN 1..150 LOOP
    IF (SELECT count(*) FROM pg_locks WHERE NOT granted) >= p_travas THEN
      RETURN true;
    END IF;
    IF p_con IS NOT NULL AND teste.dblink_is_busy(p_con) = 0 THEN
      RETURN false;
    END IF;
    PERFORM pg_sleep(0.1);
  END LOOP;
  RETURN false;
END $$;

-- A pausa no meio do COMMIT: adiada, dispara depois da conferência do combo
-- (os gatilhos adiados disparam na ordem das gravações) e espera a trava
-- 'pausa171', que este script segura até a outra requisição terminar.
DROP TABLE IF EXISTS teste.pausa171;
CREATE TABLE teste.pausa171 (id int);
GRANT INSERT ON teste.pausa171 TO authenticated;
CREATE OR REPLACE FUNCTION teste.pausa171() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('pausa171', 0));
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER pausa171 AFTER INSERT ON teste.pausa171
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION teste.pausa171();

-- A corrida do revisor no combo p_combo (escolhas obrigatórias 'Lanche' e
-- 'Bebida'): a requisição A apaga o Lanche e para no meio do COMMIT; a B apaga
-- a Bebida e termina. Enquanto A está parada, a loja B salva o combo dela
-- (p_combo_b), numa terceira conexão que desiste depois de 5 s de espera.
CREATE OR REPLACE FUNCTION teste.corrida171(p_combo uuid, p_combo_b uuid) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  v_pausada boolean;
  v_esperou boolean;
  v_loja_b text;
  v jsonb;
BEGIN
  PERFORM pg_advisory_lock(hashtextextended('pausa171', 0));
  PERFORM teste.sessao171('a171', 'aaaaaaaa-0000-0000-0000-000000000001');
  PERFORM teste.sessao171('b171', 'aaaaaaaa-0000-0000-0000-000000000001');
  PERFORM teste.sessao171('c171', 'bbbbbbbb-0000-0000-0000-000000000002');
  PERFORM teste.dblink_exec('a171', format($q$DELETE FROM public.grupos_escolha WHERE combo_id = %L AND nome = 'Lanche'$q$, p_combo));
  PERFORM teste.dblink_exec('a171', 'INSERT INTO teste.pausa171 VALUES (1)');
  PERFORM teste.dblink_send_query('a171', 'COMMIT');
  v_pausada := teste.espera171(1, 'a171');
  PERFORM teste.dblink_exec('b171', format($q$DELETE FROM public.grupos_escolha WHERE combo_id = %L AND nome = 'Bebida'$q$, p_combo));
  PERFORM teste.dblink_send_query('b171', 'COMMIT');
  v_esperou := teste.espera171(2, 'b171');
  PERFORM teste.dblink_exec('c171', $q$SET LOCAL lock_timeout = '5s'$q$);
  PERFORM 1 FROM teste.dblink('c171', format($q$SELECT public.salvar_combo(%L, 'Combo B 171', 201, 'combo', 31, '[]', '[]', '[]')::text$q$,
    p_combo_b)) AS t(r text);
  PERFORM teste.dblink_send_query('c171', 'COMMIT');
  v_loja_b := teste.resposta171('c171');
  PERFORM pg_advisory_unlock(hashtextextended('pausa171', 0));
  v := jsonb_build_object('a_pausada', v_pausada, 'b_esperou', v_esperou, 'loja_b', v_loja_b,
                          'a', teste.resposta171('a171'), 'b', teste.resposta171('b171'));
  PERFORM teste.dblink_disconnect(c) FROM unnest(ARRAY['a171', 'b171', 'c171']) AS c;
  RETURN v;
END $$;

-- Duas requisições no mesmo combo, a segunda esperando a linha que a primeira
-- apagou: A grava p_sql_a e fica aberta; B manda p_sql_b e espera; A termina.
CREATE OR REPLACE FUNCTION teste.duas171(p_sql_a text, p_sql_b text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  v_esperou boolean;
  v jsonb;
BEGIN
  PERFORM teste.sessao171('a171', 'aaaaaaaa-0000-0000-0000-000000000001');
  PERFORM teste.sessao171('b171', 'aaaaaaaa-0000-0000-0000-000000000001');
  PERFORM teste.dblink_exec('a171', p_sql_a);
  PERFORM teste.dblink_send_query('b171', p_sql_b);
  v_esperou := teste.espera171(1, 'b171');
  PERFORM teste.dblink_send_query('a171', 'COMMIT');
  v := jsonb_build_object('b_esperou', v_esperou, 'a', teste.resposta171('a171'), 'b', teste.resposta171('b171'));
  PERFORM teste.dblink_send_query('b171', 'COMMIT');
  v := v || jsonb_build_object('b_commit', teste.resposta171('b171'));
  PERFORM teste.dblink_disconnect(c) FROM unnest(ARRAY['a171', 'b171']) AS c;
  RETURN v;
END $$;

-- O gatilho da migration, para trocar a trava e pôr de volta.
DROP TABLE IF EXISTS teste.gatilho171;
CREATE TABLE teste.gatilho171 AS SELECT pg_get_functiondef('public.combo_nao_fica_vazio()'::regprocedure) AS def;
CREATE OR REPLACE FUNCTION teste.trava171(p_no_lugar text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE
  v_def text := (SELECT def FROM teste.gatilho171);
  v_trava text := 'PERFORM pg_advisory_xact_lock(hashtextextended(''combo_nao_fica_vazio:'' || v_tenant::text, 0));';
BEGIN
  IF position(v_trava in v_def) = 0 THEN
    RETURN false;
  END IF;
  EXECUTE replace(v_def, v_trava, COALESCE(p_no_lugar, v_trava));
  RETURN true;
END $$;

-- Os combos: só de escolhas, com duas escolhas obrigatórias (Lanche e Bebida),
-- e um combo da loja B.
BEGIN;
SELECT teste.como_em_dia('gerente', :A); SET LOCAL ROLE authenticated;
SELECT public.salvar_combo(NULL, n, NULL, 'combo', 25, '[]', '[]',
         jsonb_build_array(teste.grupo171('Lanche', 1, 1, ARRAY[101]), teste.grupo171('Bebida', 1, 1, ARRAY[102])))
  FROM unnest(ARRAY['Corrida 171', 'Sem trava 171', 'Aba 171', 'Aba linha 171', 'Exclui 171']) AS n;
COMMIT;
BEGIN;
SELECT teste.como_em_dia('gerente', :B); SET LOCAL ROLE authenticated;
SELECT public.salvar_combo(NULL, 'Combo B 171', 201, 'combo', 30, '[]', '[]', '[]');
COMMIT;
SELECT id AS combob171 FROM public.combos WHERE nome = 'Combo B 171' AND tenant_id = :B \gset

-- Com o gatilho da migration: a segunda espera a primeira gravar e é recusada.
SELECT teste.corrida171(teste.combo171('Corrida 171'), :'combob171') AS r \gset
SELECT teste.conferir((:'r'::jsonb ->> 'a_pausada')::boolean AND (:'r'::jsonb ->> 'b_esperou')::boolean,
  '12. com a trava, a segunda requisição espera a primeira terminar de gravar');
SELECT teste.conferir(:'r'::jsonb ->> 'a' = 'COMMIT'
                      AND :'r'::jsonb ->> 'b' LIKE 'ERRO %O combo está vazio. Escolha o produto principal, adicione outro produto ou subproduto, ou crie uma escolha para o cliente.%',
  '12. terminada a primeira, a segunda vê a escolha que ela apagou e é recusada com a frase da tela');
SELECT teste.conferir(teste.grupos171(teste.combo171('Corrida 171')) = ARRAY['Bebida 1 1 lista - 102'],
  '12. e o combo fica com a escolha que a segunda tentou apagar, nunca vazio');
SELECT teste.conferir(:'r'::jsonb ->> 'loja_b' = 'COMMIT'
                      AND (SELECT preco_total FROM public.combos WHERE id = :'combob171') = 31,
  '12. a trava é do estabelecimento: a loja B salva o combo dela sem esperar a loja A');

-- Sem a trava (a linha tirada do gatilho): a corrida existe.
SELECT teste.conferir(teste.trava171('NULL;'), '12. o gatilho da migration tem a trava do estabelecimento');
SELECT teste.corrida171(teste.combo171('Sem trava 171'), :'combob171') AS r \gset
SELECT teste.trava171(NULL);
SELECT teste.conferir(NOT (:'r'::jsonb ->> 'b_esperou')::boolean
                      AND :'r'::jsonb ->> 'a' = 'COMMIT' AND :'r'::jsonb ->> 'b' = 'COMMIT'
                      AND teste.grupos171(teste.combo171('Sem trava 171')) = ARRAY[]::text[],
  '12. sem a trava, as duas passam e o combo fica vazio: a corrida que a revisão achou existe');

-- A aba antiga apaga as escolhas enquanto a tela nova salva o mesmo combo, e
-- a exclusão do combo enquanto outra requisição tira uma escolha: a segunda
-- espera a linha que a primeira apagou. Com a trava do estabelecimento, as
-- duas terminam como terminavam sem trava nenhuma.
SELECT teste.duas171(format('DELETE FROM public.grupos_escolha WHERE combo_id = %L', teste.combo171('Aba 171')),
                     format($q$SELECT public.salvar_combo(%L, 'Aba 171', NULL, 'combo', 30, '[]', '[]', %L)::text$q$,
                            teste.combo171('Aba 171'), jsonb_build_array(teste.grupo171('Suco', 1, 1, ARRAY[102])))) AS r \gset
SELECT teste.conferir((:'r'::jsonb ->> 'b_esperou')::boolean
                      AND :'r'::jsonb ->> 'a' LIKE 'ERRO %O combo está vazio.%'
                      AND :'r'::jsonb ->> 'b_commit' = 'COMMIT'
                      AND teste.grupos171(teste.combo171('Aba 171')) = ARRAY['Suco 1 1 lista - 102'],
  '12. a aba antiga que apaga as escolhas é recusada, e a tela nova, que esperava, salva o combo sem impasse');
SELECT teste.duas171(format($q$DELETE FROM public.grupos_escolha WHERE combo_id = %L AND nome = 'Lanche'$q$, teste.combo171('Exclui 171')),
                     format($q$WITH d AS (DELETE FROM public.combos WHERE id = %L RETURNING 1) SELECT count(*)::text FROM d$q$,
                            teste.combo171('Exclui 171'))) AS r \gset
SELECT teste.conferir((:'r'::jsonb ->> 'b_esperou')::boolean
                      AND :'r'::jsonb ->> 'a' = 'COMMIT' AND :'r'::jsonb ->> 'b' = '1' AND :'r'::jsonb ->> 'b_commit' = 'COMMIT'
                      AND teste.combo171('Exclui 171') IS NULL,
  '12. excluir o combo enquanto outra requisição tira uma escolha dele termina, sem impasse');

-- Por que não a trava da linha do combo (FOR NO KEY UPDATE, a sugestão da
-- revisão): a salvar_combo já trava a linha (UPDATE) e espera a escolha que a
-- aba antiga apagou; a aba antiga, no COMMIT, esperaria a linha: impasse, e o
-- banco derruba uma das duas.
SELECT teste.conferir(teste.trava171('PERFORM 1 FROM public.combos c WHERE c.id = v_combo FOR NO KEY UPDATE;'),
  '12. o gatilho trocado para a trava da linha do combo');
SELECT teste.duas171(format('DELETE FROM public.grupos_escolha WHERE combo_id = %L', teste.combo171('Aba linha 171')),
                     format($q$SELECT public.salvar_combo(%L, 'Aba linha 171', NULL, 'combo', 30, '[]', '[]', %L)::text$q$,
                            teste.combo171('Aba linha 171'), jsonb_build_array(teste.grupo171('Suco', 1, 1, ARRAY[102])))) AS r \gset
SELECT teste.trava171(NULL);
SELECT teste.conferir(:'r'::jsonb ->> 'a' LIKE 'ERRO %deadlock detected%' OR :'r'::jsonb ->> 'b' LIKE 'ERRO %deadlock detected%',
  '12. com a trava da linha, a aba antiga e a tela nova caem em impasse, e o banco derruba uma das duas');
SELECT teste.conferir(pg_get_functiondef('public.combo_nao_fica_vazio()'::regprocedure) = (SELECT def FROM teste.gatilho171),
  '12. e o gatilho volta como a migration o deixa');

-- Limpeza do que o bloco 12 gravou fora de transação.
DELETE FROM public.combos WHERE nome LIKE '% 171' AND tenant_id IN (:A, :B);
DROP TABLE teste.pausa171;
DROP TABLE teste.gatilho171;

-- ── 13. A migration não aplica onde quem grava não pode tomar a trava ──
-- Ajuste da revisão do segundo ajuste: o gatilho é SECURITY INVOKER, então
-- quem grava o combo (authenticated) executa a trava. Num banco em que esse
-- papel não pudesse, a migration aplicaria sem erro e toda gravação de combo
-- cairia no COMMIT (42501), com a tela dizendo ao próprio gerente que o
-- usuário dele não pode alterar combos. A migration, lida do arquivo e
-- aplicada inteira numa transação desfeita, recusa esse banco.
BEGIN;
SELECT teste.conferir(has_function_privilege('authenticated', 'pg_catalog.pg_advisory_xact_lock(bigint)', 'EXECUTE')
                      AND has_function_privilege('authenticated', 'pg_catalog.hashtextextended(text, bigint)', 'EXECUTE')
                      AND teste.recusa171(pg_read_file(:'raiz' || '/supabase/migrations/20270413_combo_so_de_escolhas.sql')) IS NULL,
  '13. com a trava liberada para quem grava o combo, a migration aplica');
ROLLBACK;
BEGIN;
REVOKE EXECUTE ON FUNCTION pg_catalog.pg_advisory_xact_lock(bigint) FROM PUBLIC;
SELECT teste.conferir(NOT has_function_privilege('authenticated', 'pg_catalog.pg_advisory_xact_lock(bigint)', 'EXECUTE')
                      AND teste.recusa171(pg_read_file(:'raiz' || '/supabase/migrations/20270413_combo_so_de_escolhas.sql'))
                          LIKE 'P0001 combo_nao_fica_vazio: quem grava o combo%',
  '13. sem a trava para quem grava o combo, a migration para, alto, em vez de deixar toda gravação de combo falhar');
ROLLBACK;
BEGIN;
REVOKE EXECUTE ON FUNCTION pg_catalog.hashtextextended(text, bigint) FROM PUBLIC;
SELECT teste.conferir(NOT has_function_privilege('authenticated', 'pg_catalog.hashtextextended(text, bigint)', 'EXECUTE')
                      AND teste.recusa171(pg_read_file(:'raiz' || '/supabase/migrations/20270413_combo_so_de_escolhas.sql'))
                          LIKE 'P0001 combo_nao_fica_vazio: quem grava o combo%',
  '13. e também sem a função que monta a chave da trava');
ROLLBACK;

-- ── 14. Na hora de aplicar, a migration não para o cardápio (integração com a main) ──
-- Trocar o gatilho (DROP TRIGGER) pede a tabela só para si, e quem chega
-- depois espera na fila atrás da migration. Sem pedir as tabelas antes, a
-- migration pegava combos, ficava esperando um relatório aberto em
-- combo_produtos, e o cliente que abria o cardápio online esperava junto, sem
-- fim. Ela pede as cinco de uma vez, na ordem da 20270331 da main, sem esperar:
-- com uma delas em uso, solta tudo e tenta de novo, por até 3 segundos. O
-- cliente é atendido na hora, a migration desiste no prazo sem mudar nada, e
-- repetida sem ninguém no caminho ela passa.
\set migracao171 `cat :'raiz'/supabase/migrations/20270413_combo_so_de_escolhas.sql`
CREATE OR REPLACE FUNCTION teste.gatilhos171() RETURNS text LANGUAGE sql AS $$
  SELECT count(*) || ' ' || md5(string_agg(oid::text, ',' ORDER BY oid)) FROM pg_trigger WHERE tgname = 'combo_nao_fica_vazio';
$$;
-- Espera a conexão terminar o que mandou e devolve 'OK' ou a mensagem do erro.
CREATE OR REPLACE FUNCTION teste.terminar171(p_conexao text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_linhas integer;
  v_erro text;
BEGIN
  LOOP
    SELECT count(*) INTO v_linhas FROM teste.dblink_get_result(p_conexao, false) AS t(x text);
    v_erro := teste.dblink_error_message(p_conexao);
    IF v_erro <> 'OK' THEN
      PERFORM * FROM teste.dblink_get_result(p_conexao, false) AS t(x text);
      RETURN v_erro;
    END IF;
    IF v_linhas = 0 THEN RETURN 'OK'; END IF;
  END LOOP;
END $$;
SELECT teste.gatilhos171() AS gatilhos_de_antes171 \gset
-- O cardápio da loja A no ar, para o cliente ler os combos (sai no fim do bloco:
-- o cenário 172 grava a configuração da loja A de novo).
INSERT INTO public.config_delivery (tenant_id, aberto, horario) VALUES (:A, true, '{}'::jsonb);
SELECT teste.conferir(public.cardapio_publico('loja-a') ? 'combos', '14. o cardápio online da loja A está no ar e lista os combos');
SELECT teste.dblink_connect(c, format('host=%s port=%s dbname=%s user=%s',
         split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port'), current_database(), current_user))
  FROM unnest(ARRAY['relatorio171', 'aplica171', 'cliente171']) AS c;
SELECT teste.dblink_exec('cliente171', $q$ SET statement_timeout = '5s'; SET ROLE anon $q$);
SELECT teste.dblink_exec('relatorio171', 'BEGIN');
SELECT * FROM teste.dblink('relatorio171', 'SELECT count(*)::text FROM public.combo_produtos') AS t(itens text);
SELECT teste.dblink_send_query('aplica171', :'migracao171');
SELECT pg_sleep(0.2);
SELECT teste.conferir(teste.dblink_is_busy('aplica171') = 1, '14. com um relatório de combos aberto, a migration fica tentando');
SELECT teste.conferir(EXISTS (SELECT 1 FROM teste.dblink('cliente171', $q$ SELECT coalesce(public.cardapio_publico('loja-a')::text, 'sem cardápio') $q$, false) AS t(cardapio text))
                      AND teste.dblink_is_busy('aplica171') = 1,
  '14. e o cliente que abre o cardápio online nessa hora é atendido na hora, com a migration ainda tentando');
SELECT teste.terminar171('aplica171') AS desfecho171 \gset
SELECT teste.conferir(:'desfecho171' LIKE '%As tabelas dos combos estão em uso agora. Nada mudou: rode a migration de novo em alguns instantes.%'
                      AND teste.gatilhos171() = :'gatilhos_de_antes171',
  '14. com o relatório aberto até o fim do prazo, ela desiste sem trocar nenhum gatilho, e a mensagem diz para rodar de novo');
SELECT teste.dblink_exec('relatorio171', 'COMMIT');
SELECT teste.dblink_exec('aplica171', $q$ BEGIN; SET LOCAL lock_timeout = '7s' $q$);
SELECT teste.dblink_send_query('aplica171', :'migracao171');
SELECT teste.conferir(teste.terminar171('aplica171') = 'OK'
                      AND (SELECT espera = '7s' FROM teste.dblink('aplica171', $q$ SELECT current_setting('lock_timeout') $q$) AS t(espera text)),
  '14. repetida sem ninguém no caminho, ela passa, sem mexer no tempo de espera de quem aplica');
SELECT teste.dblink_exec('aplica171', 'COMMIT');
SELECT teste.conferir(teste.gatilhos171() LIKE '5 %' AND teste.gatilhos171() <> :'gatilhos_de_antes171',
  '14. com os cinco gatilhos criados de novo');
-- Duas leituras escalonadas (revisão da integração): uma segura
-- combo_subprodutos por 0,45 s e outra combo_produtos por 0,9 s, e o cliente
-- abre o cardápio logo depois de a migration começar. Com a espera contada
-- por tabela, a migration segurava combos enquanto esperava as duas leituras
-- e pedia grupos_escolha, que o cardápio já tinha aberto, mais de 0,5 s depois
-- de o cliente começar a esperar combos: o banco via o impasse pelo lado do
-- cliente e derrubava o cardápio ("deadlock detected"). Pedindo as tabelas sem
-- esperar, de novo a cada tentativa, a migration nunca fica segurando uma
-- tabela enquanto espera outra.
SELECT teste.gatilhos171() AS gatilhos_do_meio171 \gset
SELECT teste.dblink_connect(c, format('host=%s port=%s dbname=%s user=%s',
         split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port'), current_database(), current_user))
  FROM unnest(ARRAY['leitura_a171', 'leitura_b171', 'visitante171']) AS c;
SELECT teste.dblink_exec('visitante171', $q$ SET statement_timeout = '5s'; SET ROLE anon $q$);
SELECT teste.dblink_send_query('leitura_a171', $q$ BEGIN; SELECT count(*) FROM public.combo_subprodutos; SELECT pg_sleep(0.45); COMMIT $q$);
SELECT teste.dblink_send_query('leitura_b171', $q$ BEGIN; SELECT count(*) FROM public.combo_produtos; SELECT pg_sleep(0.9); COMMIT $q$);
SELECT pg_sleep(0.08);
SELECT teste.dblink_send_query('aplica171', :'migracao171');
SELECT pg_sleep(0.12);
SELECT teste.dblink_send_query('visitante171', $q$ SELECT (public.cardapio_publico('loja-a') ? 'combos')::text $q$);
SELECT teste.terminar171('visitante171') AS visitante171 \gset
SELECT teste.terminar171('leitura_a171') AS leitura_a171 \gset
SELECT teste.terminar171('leitura_b171') AS leitura_b171 \gset
SELECT teste.terminar171('aplica171') AS desfecho_escalonado171 \gset
SELECT teste.conferir(:'visitante171' = 'OK',
  '14. com duas leituras escalonadas no caminho, o cliente que abre o cardápio online é atendido, sem impasse');
SELECT teste.conferir(:'leitura_a171' = 'OK' AND :'leitura_b171' = 'OK' AND :'desfecho_escalonado171' = 'OK'
                      AND teste.gatilhos171() LIKE '5 %' AND teste.gatilhos171() <> :'gatilhos_do_meio171',
  '14. e a migration passa quando as leituras terminam');
SELECT teste.dblink_disconnect(c) FROM unnest(ARRAY['relatorio171', 'aplica171', 'cliente171', 'leitura_a171', 'leitura_b171', 'visitante171']) AS c;
DELETE FROM public.config_delivery WHERE tenant_id = :A;
