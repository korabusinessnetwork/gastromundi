# Celular do garçom sem produto pausado, insumo ou item de produção

## 1. Escopo
A aba Pedido do celular do garçom passa a oferecer só o que está à venda: some da grade e das
categorias o produto pausado, o insumo e o item de produção, e nenhum deles entra no carrinho do
garçom. A regra mora numa função pura, `produtoVendavel`, ao lado das categorias de sistema.

## 2. Fora de escopo
- A grade do PDV do computador (`ProductGrid.jsx:22`) e a do PDV rápido do celular
  (`usePdvCelular.js:68`): as duas cortam só o pausado e continuam mostrando insumo e item de
  produção. Alinhar as duas é mudança de comportamento do computador, fica como pendência do dono.
- Item que já estava no carrinho ou numa espera quando o gerente pausou o produto: segue como no
  computador, que também não tira do carrinho o que já foi escolhido.
- Produto com escolha obrigatória lançado sem a escolha (C8 da mesma varredura, item à parte).
- O comentário de `CardapioModulo.jsx` que diz que os produtos chegam com `.eq("active", true)`:
  não procede (o catálogo traz todos), mas é comentário, não muda o que o usuário vê.

## 3. Origem e decisões que este item honra
- Rodada 192. Achado C7 da varredura de 2026-12-17 (`docs/09_BACKLOG/varredura_2026-12-17.md`):
  o gerente pausa um prato que acabou e o garçom continua vendo e lançando o prato.
- Defeito conferido no código: `useMobilePage.js` montava `categorias` e `filtrados` direto de
  `products`, e `handleAddProduct` aceitava qualquer produto. O catálogo traz os pausados de
  propósito (`cardapio/dados/produtos.js`), e quem vende é que precisa cortar.
- Como o computador decide o que é vendável: a grade do PDV corta `active !== false`. Insumo e
  produção ficam de fora em todo o resto do que oferece produto para venda (combos, grupos de
  escolha, delivery e cadastro, via `ehCategoriaFixa`), porque "Insumo e Produção não são
  categorias de cardápio" (`categoriasProduto.js`). O pedido da rodada mandou tirar os três da grade
  do garçom; a função nova junta as duas regras que já existiam, reaproveitando `ehCategoriaFixa`,
  que aceita a categoria escrita de outro jeito ("producao", " PRODUÇÃO ").
- A trava também fica no `handleAddProduct`, não só na grade: o pedido pede que o produto não possa
  ser adicionado, e a grade sozinha não garante isso para quem chama a função.

## 4. Arquivos afetados
- `src/features/cardapio/regras/categoriasProduto.js` (`produtoVendavel`, nova)
- `src/features/cardapio/regras/categoriasProduto.test.js`
- `src/pages/mobile/hooks/useMobilePage.js` (grade, categorias e `handleAddProduct`)
- `src/pages/mobile/hooks/useMobilePage.test.jsx` (novo)

## 5. Critérios de aceite
1. Produto pausado, insumo e item de produção não aparecem na grade do garçom. Prova: teste "mostra
   só o que está à venda: some o pausado, o insumo e o item de produção".
2. Categoria que só tem pausado, insumo ou produção não vira chip na grade. Prova: teste "não
   oferece categoria que só tem pausado, insumo ou produção".
3. Produto pausado, insumo e item de produção não entram no carrinho. Prova: teste "produto pausado,
   insumo e item de produção não entram no carrinho".
4. O produto à venda continua entrando no carrinho e somando quantidade. Prova: teste "o produto à
   venda continua entrando no carrinho".
5. A regra pura aceita o produto antigo sem o campo `active`, recusa o pausado, recusa insumo e
   produção com a categoria escrita de outro jeito e não quebra com produto ausente. Prova: os
   quatro testes de `produtoVendavel`.

## 6. Edge cases
- Produto antigo sem o campo `active`: conta como ligado, como no resto do sistema.
- O garçom está numa categoria cujo único prato é pausado: a grade fica vazia (teste "escolhendo a
  categoria do prato pausado, a grade fica vazia"), o mesmo comportamento do computador.
- Insumo e item de produção sem preço, ou com preço: ficam de fora pela categoria, não pelo preço.
- Produto de preço zero de cardápio (por exemplo, água da casa): continua à venda.

## 7. Aprovado sem ressalvas
Os 5 critérios em sim, lint sem erro e suíte verde.

## Resultado da review (2026-12-17)
5 de 5 critérios em sim. Os testes novos foram vistos falhando antes pelo motivo certo
(`produtoVendavel` não existia, a grade devolvia os ids 1 a 5 e o carrinho aceitava os três) e
passando depois. `npm run lint` sem erro; `npm test` 443 arquivos e 6174 testes, verde.
