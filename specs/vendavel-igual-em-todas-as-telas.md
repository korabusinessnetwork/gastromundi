# TD033, o que se vende é igual no computador, no celular do garçom e no PDV rápido

## 1. Escopo
A regra de vendável da aba Pedido do garçom (`produtoVendavel`, rodada 192: produto ligado no cadastro e
de categoria de cardápio, sem insumo nem item de produção) passa a valer no PDV do computador e no PDV
rápido do celular. No computador, insumo e item de produção somem da grade, das abas de categoria, da
busca e do Enter da busca (que é por onde o leitor digita o código), e o leitor de código de barras
global diz "Código não encontrado" para o código deles, como já dizia para o produto desligado. No PDV
rápido do celular, os três somem da grade, das categorias e da busca, e o `adicionar` recusa os três,
como o `handleAddProduct` do garçom. O produto vendável continua entrando como antes.

## 2. Fora de escopo
- A página do Wi-Fi do caixa (`ponte/palm.html`) e a Ponte (`ponte/**`), que também aparecem no TD033.
  São de outra frente nesta rodada; a página continua mostrando o produto desligado, e a Ponte continua
  recusando só na hora de enviar.
- O seletor de escolhas. As opções de um grupo já excluem insumo e item de produção no cadastro do grupo
  (`EditorGruposEscolha.jsx`), e a opção desligada já sai em `resolverOpcoes`.
- Uma mensagem própria no leitor para o código de um insumo ("é insumo, não se vende"). O leitor dá a
  mesma resposta que já dava para o produto desligado; mudar o texto é outra decisão de tela.
- O cadastro do item de produção, que continua pedindo preço maior que zero (`validar` em
  `useProdutos.js`) mesmo sem ser vendido em tela nenhuma. Não muda o que se vende e fica registrado no
  relatório.

## 3. Origem e decisões que este item honra
- Rodada 203. Item TD033 de `docs/09_BACKLOG/tech-debt.md`. O dono respondeu "Pode fazer" à
  recomendação de levar a regra do garçom às outras telas.
- Confirmado no código antes da correção: `ProductGrid.jsx` filtrava `p.active !== false`, o
  `handleBarcodeScan` de `usePdv.js` procurava o código com `p.active !== false`, e `usePdvCelular.js`
  filtrava `p.active !== false` na lista e não conferia nada no `adicionar`. Insumo (preço zero) entrava no
  pedido do caixa por R$ 0,00, e a grade ganhava as abas "Insumo" e "Produção".
- Pedido da rodada: antes de mudar o computador, conferir se insumo ou item de produção é vendido de
  propósito no caixa. Não é. O que foi conferido:
  - `docs/03_REGRAS_DE_NEGOCIO/PDV.md` e `ESTOQUE.md` só tratam o insumo como baixa pela ficha técnica;
    nenhuma linha fala em vender insumo ou item de produção no caixa, e o histórico do git não tem
    commit nesse sentido.
  - O servidor não publica nenhum dos dois no cardápio público nem aceita no pedido do delivery
    (`public.categoria_interna`, migration `20260918_delivery_nao_publica_insumo_nem_preco_zero.sql`).
  - O combo não aceita os dois como principal nem como item (`CATS_NAO_VENDAVEIS` em
    `combos/apoio.jsx`), o grupo de escolha também não (`EditorGruposEscolha.jsx`), e a tela de impostos
    de venda nem os lista (`CATS_EXCLUIDAS` em `fiscal/desktop/impostos/apoio.jsx`): vendidos no caixa,
    sairiam sem os dados fiscais da nota.
  - O cadastro chama o item de produção de "preparo da casa" e o insumo de "matéria-prima"
    (`ModalCadastroProduto.jsx`), e a regra de categorias diz que "Insumo" e "Produção" não são
    categorias de cardápio (`categoriasProduto.js`).
  Por isso a regra vale no computador e no celular. Preparo da casa vendido inteiro (um bolo) se
  cadastra como produto comum, numa categoria de cardápio; isso foi para `PDV.md`.
- CLAUDE.md: regra de domínio em `regras/` com teste, tela sem Supabase, sem travessão nem emoji no texto
  de tela.
- Decisões tomadas aqui:
  - Uma regra só, a mesma função `produtoVendavel`, chamada pelas três telas. Copiar a condição para cada
    tela foi o que deixou as três diferentes.
  - No computador o corte fica onde o produto é escolhido: na lista da grade (que alimenta grade,
    categorias, busca e Enter) e na procura do leitor global. O `handleAddProduct` do computador não
    ganhou trava própria: ele só recebe o que vem desses dois caminhos (e o combo, montado de um principal
    que já é vendável), e uma trava que nenhum teste de tela alcança seria código sem prova.
  - No celular o corte fica na lista e no `adicionar`, igual ao `useMobilePage.js` do garçom, que é a
    referência pedida.
  - O leitor recusa o código de insumo e de item de produção com a mesma frase do produto desligado,
    "Código não encontrado". Do ponto de vista do caixa, é um código que não está à venda.
  - Catálogo só com insumo e item de produção mostra, no computador, "Seu cardápio ainda está vazio" com
    o caminho do cadastro, porque não há nada para vender. No celular vale o vazio que já existia.
- Por que fica mais intuitivo: o operador só vê o que pode cobrar. As abas "Insumo" e "Produção" deixam
  de aparecer no caixa, a farinha de R$ 0,00 não entra mais no pedido por engano, e as três telas de
  venda mostram a mesma lista.

## 4. Arquivos afetados
- `src/features/pdv/desktop/ProductGrid.jsx` (lista da grade por `produtoVendavel`)
- `src/features/pdv/hooks/usePdv.js` (leitor de código de barras por `produtoVendavel`)
- `src/features/pdv/hooks/usePdvCelular.js` (lista e `adicionar` por `produtoVendavel`)
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md` (a regra de o que se vende)
- Testes: `src/features/pdv/desktop/ProductGrid.test.jsx`, `src/features/pdv/desktop/PDVView.vendavel.test.jsx`
  (novo), `src/features/pdv/hooks/usePdvCelular.test.jsx`, `src/pages/mobile/modulos/pdv/PdvModulo.test.jsx`

## 5. Critérios de aceite
1. No computador, insumo e item de produção ligados não aparecem na grade, e "Insumo" e "Produção" não
   viram aba, inclusive com a categoria escrita de outro jeito. Prova: "insumo e item de produção ligados
   não aparecem, e as categorias deles não viram aba".
2. No computador, a busca não acha os dois, e o Enter da busca com o código ou o nome deles não põe nada
   no pedido. Prova: "a busca não acha insumo nem item de produção" e "o Enter com o código ou o nome de
   um insumo ou item de produção não põe nada no pedido".
3. No computador, o leitor de código de barras não põe no pedido o código de insumo, de item de produção
   nem de produto desligado, e diz que não achou. Prova: "o código de um insumo não entra no pedido e o
   leitor diz que não achou" (e as variações de item de produção e de produto desligado) e "só o produto
   vendável entra: lançar depois de ler os quatro códigos leva só a cerveja".
4. No celular, insumo, item de produção e produto desligado não aparecem na grade, nas categorias nem na
   busca. Prova: "insumo, item de produção e produto desligado não aparecem nem viram categoria", "nem a
   busca acha insumo ou item de produção" e, na tela, "a grade e as categorias não mostram insumo, item
   de produção nem produto desligado".
5. No celular, os três não entram no carrinho nem abrem o seletor de escolhas, mesmo o item de produção
   com grupo. Prova: "insumo, item de produção e produto desligado não entram no carrinho nem abrem o
   seletor".
6. O produto vendável continua entrando nas duas telas. Prova: "o produto vendável continua: o toque e o
   Enter com o código põem no pedido", "o produto vendável continua entrando" e os testes que já existiam
   do PDV do computador e do celular.
7. Catálogo só com insumo e item de produção orienta o cadastro no computador. Prova: "catálogo só com
   insumo e item de produção orienta o cadastro".

## 6. Edge cases
- Categoria de sistema escrita de outro jeito (" producao ", "INSUMO"): a mesma trava, porque
  `produtoVendavel` compara pela chave tolerante de `ehCategoriaFixa`.
- Produto antigo sem o campo `active`: continua à venda, como antes.
- Combo com principal: aparece junto do principal, que já é vendável; combo avulso não tem categoria e
  continua aparecendo.
- O leitor global de código de barras está atrás de `FEATURE_BARCODE_SCANNER`, desligado hoje; o teste
  liga a chave para provar o caminho. O Enter da busca da grade é o caminho do leitor que funciona hoje.
- Comanda já lançada com um insumo, de antes desta rodada: continua como está; a regra vale para o que
  entra a partir de agora.

## 7. Aprovado sem ressalvas
Os 7 critérios em sim, lint sem erro e suíte verde.
