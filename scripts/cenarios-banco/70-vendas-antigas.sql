-- Cenários da 20270125 (vendas antigas que ficaram fora da tabela nova): a venda
-- da tabela antiga `sales` chega em `vendas`, itens e pagamentos com o
-- estabelecimento dela, e aplicar de novo não duplica nada.
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''

INSERT INTO public.sales (id, data, at, tenant_id) VALUES
  ('antiga-a1', '{"comanda":"7","mesa":"3","subtotal":30,"total":33,"taxaServico":true,"valorTaxa":3,
    "cashier":"Ana","items":[{"id":"101","name":"Lanche","price":30,"qty":1}],
    "pagamentos":[{"metodo":"pix","valor":20},{"metodo":"dinheiro","valor":13}]}', '2026-07-05 20:00-03', :A),
  ('antiga-a2', '{"total":12,"metodo":"debito","items":[{"id":"201","name":"Produto de B","price":12,"qty":1}]}', '2026-08-02 13:00-03', :A),
  ('antiga-a3', '{"items":[]}', '2026-08-04 13:00-03', :A),
  ('antiga-b1', '{"total":8,"metodo":"dinheiro","items":[{"id":"201","name":"Coisa de B","price":8,"qty":1}]}', '2026-07-24 12:00-03', :B)
ON CONFLICT (id) DO NOTHING;

\ir ../../supabase/migrations/20270125_vendas_antigas_que_faltaram.sql
\ir ../../supabase/migrations/20270125_vendas_antigas_que_faltaram.sql

SELECT teste.conferir((SELECT count(*) FROM public.vendas WHERE id IN ('antiga-a1','antiga-a2','antiga-b1')) = 3,
  '1. vendas antigas com total chegam à tabela nova');
SELECT teste.conferir(NOT EXISTS (SELECT 1 FROM public.vendas WHERE id = 'antiga-a3'),
  '2. venda antiga sem total continua de fora, como na cópia de julho');
SELECT teste.conferir((SELECT tenant_id FROM public.vendas WHERE id = 'antiga-a1') = :A
  AND (SELECT tenant_id FROM public.vendas WHERE id = 'antiga-b1') = :B,
  '3. cada venda fica com o estabelecimento dela');
SELECT teste.conferir((SELECT total FROM public.vendas WHERE id = 'antiga-a1') = 33
  AND (SELECT valor_taxa FROM public.vendas WHERE id = 'antiga-a1') = 3,
  '4. total e taxa de serviço vêm da venda antiga');
SELECT teste.conferir((SELECT count(*) FROM public.venda_pagamentos WHERE venda_id = 'antiga-a1') = 2
  AND (SELECT sum(valor) FROM public.venda_pagamentos WHERE venda_id = 'antiga-a1') = 33,
  '5. a lista de pagamentos vira um pagamento por forma');
SELECT teste.conferir((SELECT metodo || ':' || valor FROM public.venda_pagamentos WHERE venda_id = 'antiga-a2') = 'debito:12.00',
  '6. venda antiga sem lista usa o método e o total do topo');
SELECT teste.conferir((SELECT product_id FROM public.venda_itens WHERE venda_id = 'antiga-a1') = 101,
  '7. item ligado ao produto do mesmo estabelecimento');
SELECT teste.conferir((SELECT product_id FROM public.venda_itens WHERE venda_id = 'antiga-a2') IS NULL
  AND (SELECT nome FROM public.venda_itens WHERE venda_id = 'antiga-a2') = 'Produto de B',
  '8. produto de outro estabelecimento não é ligado; o nome guardado fica');
SELECT teste.conferir((SELECT count(*) FROM public.venda_itens WHERE venda_id LIKE 'antiga-%') = 3
  AND (SELECT count(*) FROM public.venda_pagamentos WHERE venda_id LIKE 'antiga-%') = 4,
  '9. aplicar duas vezes não duplica item nem pagamento');
SELECT teste.conferir((SELECT tenant_id FROM public.venda_itens WHERE venda_id = 'antiga-b1') = :B
  AND (SELECT tenant_id FROM public.venda_pagamentos WHERE venda_id = 'antiga-b1') = :B,
  '10. itens e pagamentos também ficam com o estabelecimento da venda');
