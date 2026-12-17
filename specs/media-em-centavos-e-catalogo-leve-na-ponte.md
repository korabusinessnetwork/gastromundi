# TD034 e C44, a regra média em centavos, o catálogo leve da Ponte e o que se vende pelo Wi-Fi do caixa

## 1. Escopo
Rodada 204. Três correções que se encontram na Ponte e na página do Wi-Fi do caixa (`ponte/palm.html`):

1. **Regra de preço "média" sem fração de centavo** (C44 da varredura de 2026-12-17 e TD034 item 1). O preço do
   item com escolhas passa a ser o preço base mais o que cada grupo cobra, contado em centavos inteiros e
   arredondado uma vez, no item, com meio centavo subindo. A conta mora em `precoComEscolhas`
   (`src/features/cardapio/regras/combos.js`) e é a mesma no PDV do computador e no celular (os dois montam o item
   por `montarItemProdutoEscolhas` e `montarItemCombo`), no total do seletor de escolhas (`useSelecaoDeEscolhas`,
   usado pelo computador e pelo celular), na Ponte (`ponte/lib/escolhas.js`, usada por `validarPedido`) e na página
   do Wi-Fi do caixa. Três pizzas de três sabores (40, 60, 55) dão R$ 51,67 cada e R$ 155,01 no caixa, na Ponte, na
   página e na nota.
2. **Catálogo leve para a Ponte** (TD034 item 2). O caixa manda no `POST /snapshot` só os campos que a página e a
   Ponte leem: do produto `id`, `name`, `price`, `category`, `active` e `produzivel`; do grupo de escolha `id`,
   `nome`, `minimo`, `maximo`, `origem`, `categoria`, `regraPreco` e, de cada opção, `produtoId`, `preco` e
   `ativo`. A seleção mora em `src/features/ponte/regras/catalogoDaPonte.js`.
3. **A parte do TD033 que mora na Ponte.** A página mostra só o que o sistema vende, pela regra de
   `produtoVendavel` (ligado e de categoria de cardápio, sem insumo nem item de produção), no cardápio, nos filtros
   de categoria e na contagem de produtos. A opção de um grupo continua vindo do cardápio inteiro, como no PDV. A
   Ponte recusa, como fora do cardápio, o item que não se vende (`ponte/lib/vendavel.js`).

## 2. Fora de escopo
- O PDV do computador (`ProductGrid.jsx`) e o PDV rápido do celular (`usePdvCelular.js`) com a regra de vendável:
  são a outra frente do TD033 nesta rodada. Esta rodada não mexe neles nem em `categoriasProduto.js`; a página e a
  Ponte repetem a regra e o teste compara com a do sistema, então uma mudança lá aparece aqui como teste vermelho.
- O delivery (`src/features/delivery/regras/carrinho.js` e `criar_pedido_delivery` no banco). Ele usa
  `precoDoGrupo`, que continua igual: a conta do cardápio público é só para mostrar, e o banco cobra pela média
  sem arredondar o grupo. Arredondar só o lado do JS faria a tela do cliente divergir do que o banco cobra.
- Itens já gravados em comandas abertas com fração de centavo. O arredondamento vale para o item montado a partir
  do deploy; uma comanda aberta antes guarda o preço que tinha.
- Apagar o código do `emoji` da página. O caixa deixa de mandar o campo (decisão 037), e a página só o escrevia
  na tela quando vinha; limpar isso é faxina, não esta correção.
- Publicar o Kora Printer 1.8.0. É decisão do dono; ver a seção 3.

## 3. Origem e decisões que este item honra
- **TD034** (`docs/09_BACKLOG/tech-debt.md`), dois pontos vistos na revisão da rodada 200, e **C44**
  (`docs/09_BACKLOG/varredura_2026-12-17.md`), a mesma raiz no computador. Mais a parte do **TD033** que mora na
  Ponte. Pedido do dono no loop: "Pode fazer".
- **Confirmado no código antes da correção.**
  - `precoDoGrupo` com regra `media` divide sem arredondar, e `montarItemProdutoEscolhas` e `montarItemCombo`
    punham o resultado direto em `price`: três sabores de 40, 60 e 55 davam 51,666...; com 40, 45 e 60 lançados
    em duas rodadas, o caixa somava e arredondava no fim (96,67) e a nota arredondava linha por linha (96,66). Já a
    Ponte fazia `round2(precoFinal)` por item: três pizzas davam 155,01 pela Ponte e 155,00 no caixa. Os testes
    novos mostraram `expected 51.666666666666664 to be 51.67` e `expected 155 to be 155.01`.
  - `usePonteLocal` mandava `products: estadoRef.current.products`, que vem de `select("*")` (todas as colunas,
    inclusive `unidades_compra`, `codigo_barras` e `tenant_id`), e os grupos como a carga do PDV entrega (com
    `ordem` e o id de cada opção), contra o teto de 1 MB do corpo na Ponte (`MAX_CORPO`, `ponte/lib/corpo.js`).
  - `palm.html` desenhava o cardápio, os filtros e a contagem a partir de `produtos` inteiro: o produto pausado
    aparecia e só era recusado ao enviar, e insumo e item de produção apareciam e passavam pela Ponte.
- **Onde arredondar.** No item, uma vez, como o C44 sugere ("no momento de montar o item"), e não em
  `precoDoGrupo`: o delivery usa `precoDoGrupo` e o banco cobra a média sem arredondar o grupo. Com dois grupos de
  média no mesmo item, arredondar cada grupo somaria dois arredondamentos; no item é um só.
- **Por que centavos inteiros.** Em reais, a média de 10,02 e 10,03 vira 10,02499... no ponto flutuante e
  arredondaria para baixo (10,02), enquanto a conta certa, meio centavo subindo, dá 10,03. Em centavos é
  (1002 + 1003) / 2 = 1002,5, que sobe para 1003. Cada preço vira centavo inteiro antes da conta; só a divisão da
  média pode cair entre dois centavos, e o item arredonda no fim. `precoComEscolhas` reaproveita `precoDoGrupo`
  passando os preços em centavos, então as três regras continuam escritas num lugar só.
- **O seletor de escolhas mostra o mesmo número que entra na comanda.** `useSelecaoDeEscolhas` já dizia "a MESMA
  conta que monta o item do carrinho" e somava em reais; agora chama `precoComEscolhas`. Sem isso, o meio centavo
  aparecia como R$ 10,02 no botão e entrava R$ 10,03 na comanda.
- **A Ponte e a página repetem a conta** (a Ponte não importa nada do app e a página é HTML puro, decisão da
  rodada 200). `ponte/lib/escolhas.js` ganhou `precoComEscolhas` e `validarPedido` passou a usá-la no lugar de somar
  `precoDasEscolhas` ao preço do cardápio; a página trocou `precoDasEscolhas` por `precoComEscolhas` no total da
  tela de escolhas e no preço do item. `escolhas.test.js` compara a função da Ponte com a do sistema e com
  `montarItemProdutoEscolhas`; `palm.test.js` compara o que a página mostra e manda com o sistema, com o que
  `validarPedido` aceita e com o que `montarVendaFiscal` põe na nota.
- **Os campos do catálogo, conferidos um por um.**
  - Página (`palm.html`): produto `id`, `name`, `price`, `category`, `active` (nas opções de grupo de categoria e,
    agora, no vendável), `produzivel` (vai no item) e `emoji` (só escrito na tela); grupo `id`, `nome`, `minimo`,
    `maximo`, `origem`, `categoria`, `regraPreco`, `itens`; opção `produtoId`, `preco`, `ativo`.
  - Ponte (`lib/pedidos.js`, `lib/escolhas.js`, `lib/catalogoImpressao.js`): produto `id`, `name`, `price`,
    `active`, `category`; os mesmos campos do grupo e da opção.
  - `produzivel` fica: a página manda no item, a Ponte guarda, e a via de produção do caixa não imprime o item
    marcado como `false` (`viaProducao.js`). Sem ele, a bebida iria para a cozinha.
  - `emoji` sai: o sistema não mostra emoji (decisão 037) e a coluna está sem uso; mandá-la poria emoji antigo do
    banco na tela do garçom.
  - `ordem` do grupo e o id da opção saem: a carga já entrega os grupos na ordem, e ninguém lê o id da opção.
  - `tenant_id` sai junto com as outras colunas: o catálogo da Ponte é servido ao celular pela rede local, e nada
    que a página não usa precisa estar lá.
- **O Kora Printer antigo continua funcionando.** O publicado é o 1.7.0 (`7bb31fe`), anterior à rodada 200. Ele
  grava o corpo do snapshot inteiro e lê dos produtos: `id`, `name`, `price`, `active` (`validarPedido`),
  `category`, `produzivel` e `emoji` (a página antiga) e `id`, `name`, `category`, `active` (a janela de áreas,
  `catalogoParaEditor`). Todos ficam, menos o `emoji`, que só aparecia na tela. Os grupos ele só guarda.
- **A Ponte recusa o que não se vende.** A página esconde; a Ponte é quem confere (P-03, nunca confia no celular),
  então `validarPedido` usa a mesma regra para montar o cardápio que aceita, com o recado de sempre ("não está no
  cardápio. Atualize a lista e tente de novo."). As opções das escolhas continuam saindo do cardápio inteiro, como
  no PDV: o bacon do adicional pode estar cadastrado como insumo.
- **A regra de vendável na página aceita navegador antigo.** O sistema tira acentos com `\p{Diacritic}`, que
  navegador antigo não entende (e um erro de sintaxe derrubaria a página inteira). A página monta essa expressão
  dentro de um `try` e, sem ela, tira os acentos comuns (`\u0300` a `\u036f`), que cobrem "Produção" e "Insumo".
- **Quando vale.**
  - Com o deploy do site: o arredondamento no computador e no celular, o total do seletor e o catálogo leve.
  - Com o Kora Printer novo: a página e a conferência na Ponte (`palm.html`, `lib/escolhas.js`, `lib/pedidos.js`,
    `lib/vendavel.js`). O 1.8.0 ainda não foi publicado e já leva a rodada 200; estas mudanças entram junto nele
    se a versão for subida depois desta rodada mesclada. Os passos do dono são os da rodada 200
    (`specs/wifi-do-caixa-com-escolhas.md`, seção 3). Sem migration.
- CLAUDE.md: dinheiro em centavos, sem travessão nem emoji em texto de tela (nenhum texto de tela novo), tela que
  não fala com o Supabase, nada sensível sai sem precisar.

## 4. Arquivos afetados
- `src/features/cardapio/regras/combos.js` (`precoComEscolhas`, usada por `montarItemCombo` e
  `montarItemProdutoEscolhas`) e `combos.test.js`
- `src/features/pdv/hooks/useSelecaoDeEscolhas.js` (o total usa `precoComEscolhas`) e
  `src/features/pdv/desktop/SeletorEscolhas.test.jsx`
- `src/features/ponte/regras/catalogoDaPonte.js` e `catalogoDaPonte.test.js` (novos)
- `src/hooks/usePonteLocal.js` (manda o catálogo leve) e `usePonteLocal.test.js`
- `ponte/lib/escolhas.js` (`precoComEscolhas`) e `escolhas.test.js`
- `ponte/lib/vendavel.js` e `vendavel.test.js` (novos)
- `ponte/lib/pedidos.js` (preço em centavos e só o vendável) e `pedidos.test.js`
- `ponte/palm.html` (preço em centavos e cardápio só com o vendável) e `ponte/lib/palm.test.js`
- `ponte/README.md`, `docs/03_REGRAS_DE_NEGOCIO/PONTE.md` e `docs/03_REGRAS_DE_NEGOCIO/PDV.md`

## 5. Critérios de aceite
1. O item com regra média sai em centavos exatos no produto e no combo, com meio centavo subindo, e soma e mais
   cara continuam como eram. Prova: "três sabores (40, 60, 55) saem a R$ 51,67 no produto e no combo", "a conta é
   em centavos inteiros: meio centavo sobe, sem o erro do ponto flutuante", "o preço base e os outros grupos entram
   na mesma conta em centavos" e "soma e mais cara continuam como eram".
2. O caixa cobra o que a nota soma. Prova: "a mesma pizza lançada em duas rodadas: o caixa cobra o que a nota soma"
   e "três pizzas na mesma linha: o total do item é o que vai para a nota".
3. O total do seletor é o preço que entra na comanda. Prova: "média que cai no meio centavo mostra o mesmo preço
   que entra na comanda".
4. A Ponte faz a mesma conta do sistema e fecha com a nota. Prova: "o preço do item com escolhas sai igual ao do
   sistema, em centavos", "a média que não fecha em centavos dá o mesmo número nos dois lados" e "três sabores pela
   média (40, 60, 55), três pizzas: a Ponte, o sistema e a nota fecham no mesmo total".
5. A página faz a mesma conta e fecha com o sistema, a Ponte e a nota, com quantidade maior que 1. Prova: "três
   sabores pela média (40, 60, 55), três pizzas: a página, o sistema, a Ponte e a nota fecham no mesmo total" e
   "média que cai no meio centavo: a página mostra e manda o preço do sistema".
6. O catálogo vai leve, sem campo que a página e a Ponte não leem, e cabe no teto de 1 MB num cardápio grande.
   Prova: os testes de `produtosParaPonte` e `gruposParaPonte` e "o catálogo vai enxuto, só com o que a página e a
   Ponte usam".
7. Nenhum campo usado ficou de fora. Prova: "a Ponte confere cada pedido igual" e "as opções de cada grupo e o
   cardápio da janela do Kora Printer saem iguais", com o catálogo completo e o leve.
8. A página mostra só o que o sistema vende, sem insumo nem produção nos filtros, e a opção que é insumo continua
   no grupo. Prova: "a página mostra os mesmos produtos que o sistema vende", "insumo e item de produção não viram
   filtro de categoria" e "o adicional que é insumo continua sendo opção do produto".
9. A Ponte usa a regra de vendável do sistema e recusa o que não se vende. Prova: "dá a mesma resposta do sistema
   para cada produto" e "insumo e item de produção são recusados como fora do cardápio".

## 6. Edge cases
- Dois grupos de média no mesmo item: soma as frações e arredonda uma vez, no item.
- Preço do cadastro com ruído de ponto flutuante (0,29 vira 28,999... centavos): cada preço vira centavo inteiro
  antes da conta.
- Comanda aberta antes do deploy com item fracionado: guarda o preço antigo. Um item igual lançado depois tem o
  preço arredondado e aparece em outra linha no fechamento (o fechamento agrupa por nome e preço).
- Kora Printer 1.7.0 com o site novo: recebe o catálogo leve, lança como antes, sem o emoji na tela.
- Kora Printer novo com um catálogo antigo no disco (com todas as colunas): funciona igual, só lê os campos que
  usa; o próximo envio do caixa troca pelo leve.
- Produto pausado que é opção de um grupo de lista: some do cardápio e continua opção, como no PDV. Produto
  pausado num grupo de categoria inteira continua fora, como antes.
- Categoria escrita "PRODUCAO", " insumo " ou "produçao": não se vende, igual ao sistema.

## 7. Aprovado sem ressalvas
Os 9 critérios em sim, lint sem erro, suíte verde e build limpo.

## Resultado do build (2026-12-17)
9 de 9 critérios em sim. 28 testes novos: 6 em `combos.test.js`, 1 no seletor, 2 em `escolhas.test.js`, 5 na
página, 2 em `vendavel.test.js`, 3 em `pedidos.test.js`, 8 em `catalogoDaPonte.test.js` e 1 em
`usePonteLocal.test.js`; um teste da Ponte e quatro do caixa foram ajustados ao comportamento novo (a média em
centavos e o grupo sem o id da opção). Vistos falhando antes da correção, pelo motivo certo: o item saía a
51,666... e 48,333..., três pizzas davam 155,00 no item e 155,01 pela Ponte, o seletor e a página mostravam
R$ 10,02 no meio centavo, a página listava 16 produtos em vez de 11 e criava filtro de "Produção" e "Insumo", a
Ponte aceitava insumo, e o caixa mandava os grupos com o id das opções e os produtos com todas as colunas. Dois
testes são guarda e passam dos dois lados de propósito ("soma e mais cara continuam como eram" e "o adicional que é
insumo continua sendo opção do produto"). `npm run lint` sem erro; `npm test` 469 arquivos e 6458 testes, verde;
`npm run build` limpo. Sem migration.
