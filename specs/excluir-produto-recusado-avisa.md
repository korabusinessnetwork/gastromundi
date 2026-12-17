# Excluir produto que o banco recusa avisa na janela

## 1. Escopo
Na exclusão de produto do cardápio, quando o banco recusa, a janela de confirmação fica aberta com a
mensagem e o log não registra "Produto removido". Produto que faz parte de um combo ganha mensagem
própria dizendo o que fazer.

## 2. Fora de escopo
- Avisar antes de abrir a janela que o produto está num combo (exigiria consultar a composição).
- Tirar o produto do combo automaticamente.

## 3. Origem e decisões que este item honra
- Item 5 da varredura de 2026-12-16; pedido do dono em 2026-12-17: "Faça o próximo".
- `combo_produtos.produto_id` é `ON DELETE RESTRICT` (`supabase/schema.sql`): o banco recusa com 23503.
- Mesmo padrão da exclusão de subproduto (`SubprodutosView.jsx`): erro na janela, que só fecha no
  sucesso. Entrevista pulada: a varredura e o padrão existente definem o comportamento.

## 4. Arquivos afetados
- `src/features/cardapio/hooks/useProdutos.js`
- `src/features/cardapio/desktop/produtos/ConfirmarExclusaoProduto.jsx`
- `src/features/cardapio/desktop/ProdutosView.test.jsx`

## 5. Critérios de aceite
1. Produto em combo: a janela fica aberta com "Este produto faz parte de um combo. Tire ele do combo
   antes de excluir." e o log não grava. Prova: teste "produto em combo".
2. Outra recusa: "Não deu para excluir o produto. Nada foi apagado, tente de novo." Prova: teste
   "outra recusa".
3. Sucesso fecha a janela e grava o log. Prova: teste "exclusão que dá certo".
4. Reabrir a janela não mostra o erro anterior. Prova: teste "cancelar e abrir de novo".

## 6. Edge cases
- `removeProduct` sem retorno é tratado como sucesso, como antes.

## 7. Aprovado sem ressalvas
Os 4 critérios em sim, lint sem erro, suíte e build verdes.

## Resultado da review (2026-12-17)
4 de 4 critérios em sim. Os testes 1, 2 e 4 foram vistos falhando antes; o 3 trava o sucesso.
