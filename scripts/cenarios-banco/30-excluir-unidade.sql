-- Cenários da refatoração 1.3 (excluir_unidade_medida, 20261125_excluir_unidade_medida_atomica.sql)
-- e do TD022 (20270129_excluir_unidade_por_tipo.sql: excluir limpa só o campo do tipo da unidade).
\set ON_ERROR_STOP 1

-- Unidade "cx" em A, usada pelo produto 101 no estoque, no consumo e na compra;
-- e uma unidade em B.
INSERT INTO public.unidades_medida (id, nome, abreviacao, tipo, tenant_id) VALUES
  ('a1000000-0000-0000-0000-0000000000c1', 'Caixa', 'cx', 'compra', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('b1000000-0000-0000-0000-0000000000c2', 'Fardo', 'fd', 'compra', 'bbbbbbbb-0000-0000-0000-000000000002')
ON CONFLICT DO NOTHING;
UPDATE public.products SET unidade_estoque = 'cx', unidade_consumo = 'cx',
  unidades_compra = '[{"unidade":"cx","fator":12},{"unidade":"un","fator":1}]' WHERE id = 101;

-- 1 e 2. Gerente e caixa são recusados, e nenhum produto muda.
DO $$
DECLARE papel text;
BEGIN
  FOREACH papel IN ARRAY ARRAY['gerente', 'caixa'] LOOP
    PERFORM teste.como_em_dia(papel, 'aaaaaaaa-0000-0000-0000-000000000001');
    SET LOCAL ROLE authenticated;
    BEGIN
      PERFORM public.excluir_unidade_medida('a1000000-0000-0000-0000-0000000000c1');
      RAISE EXCEPTION 'FALHOU: % excluiu a unidade', papel;
    EXCEPTION WHEN insufficient_privilege THEN PERFORM teste.conferir(true, format('1 e 2. %s é recusado (42501)', papel));
    END;
    RESET ROLE;
    PERFORM teste.conferir((SELECT unidade_estoque = 'cx' AND unidade_consumo = 'cx' AND jsonb_array_length(unidades_compra) = 2 FROM public.products WHERE id = 101),
      format('1 e 2. depois da recusa ao %s, o produto continua com a unidade', papel));
  END LOOP;
END $$;

-- 5 e 6. Unidade inexistente, ou de outro estabelecimento, é recusada sem mudar nada.
DO $$
BEGIN
  PERFORM teste.como_em_dia('admin', 'aaaaaaaa-0000-0000-0000-000000000001');
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.excluir_unidade_medida('00000000-0000-0000-0000-00000000dead');
    RAISE EXCEPTION 'FALHOU: 5. unidade inexistente passou';
  EXCEPTION WHEN no_data_found THEN PERFORM teste.conferir(true, '5. unidade inexistente é recusada (P0002)');
  END;
  BEGIN
    PERFORM public.excluir_unidade_medida('b1000000-0000-0000-0000-0000000000c2');
    RAISE EXCEPTION 'FALHOU: 6. A excluiu a unidade de B';
  EXCEPTION WHEN no_data_found THEN PERFORM teste.conferir(true, '6. a unidade de B é invisível para A (P0002)');
  END;
  RESET ROLE;
  PERFORM teste.conferir(EXISTS (SELECT 1 FROM public.unidades_medida WHERE id = 'b1000000-0000-0000-0000-0000000000c2'), '6. a unidade de B continua lá');
END $$;

-- 3 e 4. Admin exclui a unidade de COMPRA "cx": sai só da lista de compra do
-- produto; o estoque e o consumo "cx" do produto ficam (TD022).
DO $$
BEGIN
  PERFORM teste.como_em_dia('admin', 'aaaaaaaa-0000-0000-0000-000000000001');
  SET LOCAL ROLE authenticated;
  PERFORM public.excluir_unidade_medida('a1000000-0000-0000-0000-0000000000c1');
  RESET ROLE;
  PERFORM teste.conferir(NOT EXISTS (SELECT 1 FROM public.unidades_medida WHERE id = 'a1000000-0000-0000-0000-0000000000c1'), '3. admin exclui a unidade');
  PERFORM teste.conferir((SELECT unidade_estoque = 'cx' AND unidade_consumo = 'cx' AND unidades_compra = '[{"unidade":"un","fator":1}]'::jsonb FROM public.products WHERE id = 101),
    '4. a unidade de compra sai só da compra; estoque, consumo e a outra unidade de compra ficam');
END $$;

-- 8 a 10 (TD022). "un" cadastrada como unidade de estoque, de consumo e de
-- compra em A; o produto 102 usa "un" nos três campos. Cada exclusão limpa só
-- o campo do próprio tipo.
INSERT INTO public.unidades_medida (id, nome, abreviacao, tipo, tenant_id) VALUES
  ('a1000000-0000-0000-0000-0000000000e1', 'Unidade', 'un', 'estoque', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('a1000000-0000-0000-0000-0000000000e2', 'Unidade', 'un', 'consumo', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('a1000000-0000-0000-0000-0000000000e3', 'Unidade', 'un', 'compra',  'aaaaaaaa-0000-0000-0000-000000000001')
ON CONFLICT DO NOTHING;
UPDATE public.products SET unidade_estoque = 'un', unidade_consumo = 'un',
  unidades_compra = '[{"unidade":"un","fator":1},{"unidade":"fd","fator":6}]' WHERE id = 102;

DO $$
BEGIN
  PERFORM teste.como_em_dia('admin', 'aaaaaaaa-0000-0000-0000-000000000001');
  SET LOCAL ROLE authenticated;
  PERFORM public.excluir_unidade_medida('a1000000-0000-0000-0000-0000000000e3');
  RESET ROLE;
  PERFORM teste.conferir((SELECT unidade_estoque = 'un' AND unidade_consumo = 'un' AND unidades_compra = '[{"unidade":"fd","fator":6}]'::jsonb FROM public.products WHERE id = 102),
    '8. excluir "un" de compra tira "un" só da compra; o estoque e o consumo "un" ficam');

  SET LOCAL ROLE authenticated;
  PERFORM public.excluir_unidade_medida('a1000000-0000-0000-0000-0000000000e2');
  RESET ROLE;
  PERFORM teste.conferir((SELECT unidade_estoque = 'un' AND unidade_consumo IS NULL AND unidades_compra = '[{"unidade":"fd","fator":6}]'::jsonb FROM public.products WHERE id = 102),
    '9. excluir "un" de consumo limpa só o consumo; o estoque "un" fica');

  SET LOCAL ROLE authenticated;
  PERFORM public.excluir_unidade_medida('a1000000-0000-0000-0000-0000000000e1');
  RESET ROLE;
  PERFORM teste.conferir((SELECT unidade_estoque = '' AND unidade_consumo IS NULL AND unidades_compra = '[{"unidade":"fd","fator":6}]'::jsonb FROM public.products WHERE id = 102),
    '10. excluir "un" de estoque limpa só o estoque; a compra fica');
  PERFORM teste.conferir(NOT EXISTS (SELECT 1 FROM public.unidades_medida WHERE abreviacao = 'un' AND tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001' AND id IN ('a1000000-0000-0000-0000-0000000000e1','a1000000-0000-0000-0000-0000000000e2','a1000000-0000-0000-0000-0000000000e3')),
    '10. as três unidades "un" foram excluídas');
END $$;

-- 7. Anônimo não executa.
DO $$
BEGIN
  SET LOCAL ROLE anon;
  BEGIN
    PERFORM public.excluir_unidade_medida('b1000000-0000-0000-0000-0000000000c2');
    RAISE EXCEPTION 'FALHOU: 7. anônimo executou';
  EXCEPTION WHEN insufficient_privilege THEN PERFORM teste.conferir(true, '7. anônimo não executa a função');
  END;
  RESET ROLE;
END $$;
