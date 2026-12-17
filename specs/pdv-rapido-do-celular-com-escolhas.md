# TD031, o PDV rápido do celular pergunta a escolha do produto

## 1. Escopo
No PDV rápido do hub Mais do celular (venda de balcão, sem comanda), o produto que tem grupos de escolha
(sabor, ponto, tamanho, adicionais) deixa de entrar no carrinho com um toque e pelo preço base. O toque
abre a mesma folha de escolhas da aba Pedido do garçom, que só deixa adicionar com as escolhas
obrigatórias feitas. O item entra com o mesmo preço e a mesma forma do PDV do computador: preço base mais
as escolhas, e as escolhas guardadas no item, para o comprovante dizer qual saiu e para a baixa de
estoque. O carrinho mostra a escolha de cada linha, separa o mesmo produto com escolhas diferentes, e o
cartão do produto com escolha diz "a partir de". Enquanto as opções não carregaram, ou se a carga falhou
sem cópia guardada no aparelho, os produtos ficam travados, com a linha "Carregando as opções dos
produtos…" ou a faixa de erro com "Tentar de novo". Com a carga falhando e uma cópia guardada, valem as
opções guardadas, com uma linha discreta dizendo isso. Produto sem grupo continua entrando com um toque.

## 2. Fora de escopo
- A página de lançar pelo Wi-Fi do caixa (`ponte/palm.html`), a outra metade do TD031. É outra frente
  desta mesma leva, com outros arquivos.
- Combo no PDV rápido. Continua a limitação registrada em `memory/bugs.md` (o celular não lança combo); a
  carga dos combos vem junto pela mesma função e fica sem uso aqui, como na aba Pedido.
- A grade do PDV rápido ainda mostra insumo e item de produção: ela corta só o produto desligado
  (`active !== false`), e não usa `produtoVendavel`, que a rodada 192 levou só para a aba Pedido. É outro
  defeito, fora do TD031; fica como pendência.
- O rótulo do botão da folha continua "Adicionar ao pedido", o mesmo da aba Pedido. A folha é uma só para
  as duas telas, e a venda de balcão também é um pedido para quem está no caixa.

## 3. Origem e decisões que este item honra
- Rodada 199. TD031 (`docs/09_BACKLOG/tech-debt.md`), achado na revisão da rodada 195: o PDV rápido do hub
  Mais (`src/features/pdv/hooks/usePdvCelular.js`, função `adicionar`) punha o produto com escolha no
  carrinho sem perguntar e pelo preço base. Pedido do dono no loop: "Faça o próximo".
- Confirmado no código antes da correção: `adicionar` fazia `{ ...produto, qty: 1 }` sem consultar grupo
  nenhum, e nada no gancho nem em `PdvModulo.jsx` carregava os grupos de escolha. O carrinho empilhava por
  `i.id === produto.id`, o mesmo defeito que a revisão da rodada 195 achou na fila de espera: com a folha
  de escolhas ligada e esse empilhamento, Coca, Fanta e Coca do mesmo refrigerante viravam "Coca, 3,
  R$ 8 cada", e a Fanta saía cobrada pelo preço da Coca (visto no teste).
- Rodada 195 (`specs/celular-seletor-de-escolhas.md`): a correção da aba Pedido do garçom. Esta rodada
  reaproveita as mesmas peças, sem copiar regra.
- CLAUDE.md: tela não fala com o Supabase direto, o celular não importa da árvore do computador, CSS
  separado com variáveis `--gm-*`, sem travessão nem emoji no texto de tela.
- Decisões tomadas aqui:
  - A carga é a do celular, `useOpcoesDoCelular`, com a cópia guardada no aparelho e a nova tentativa
    sozinha quando a rede volta ou o operador volta para o app. A mesma regra da aba Pedido, inclusive a
    trava enquanto a primeira carga não termina.
  - A seleção é a da folha `EscolhasSheet` com `useSelecaoDeEscolhas`, sem mudança nenhuma nelas.
  - O item sai de `montarItemProdutoEscolhas` e o carrinho empilha por `mesmoItemDeVenda`, a mesma
    identidade do computador e da aba Pedido: o mesmo produto com escolhas diferentes vira outra linha, e o
    produto com escolha não se junta com o mesmo produto sem escolha.
  - O contador do cartão já somava as linhas do mesmo produto (`qtdPorId` soma por id), então ficou como
    estava.
  - A linha da escolha no carrinho usa `fmtEscolhas`, o mesmo texto da aba Pedido e do papel da cozinha.
  - A faixa de erro usa a `.mod-falha-carga` dos módulos do hub Mais (a mesma da Cozinha), e não a da aba
    Pedido, para o PDV rápido ficar igual às outras telas do hub. O texto é o da aba Pedido, com
    "os produtos ficam travados" no lugar de "o cardápio fica travado", porque esta tela chama a lista de
    produtos.
  - Os dois testes antigos do balcão tocavam no café logo ao abrir a tela; agora esperam a carga das
    opções terminar, como `MobilePage.lancamento.test.jsx` passou a fazer na rodada 195.
- Por que a tela continua intuitiva: o toque no produto faz o que o operador espera do caixa do
  computador (pergunta o sabor antes de cobrar), o cartão avisa com "a partir de" que vai perguntar, o
  botão da folha diz o que falta enquanto a escolha obrigatória não foi feita, e a trava nunca é muda: a
  tela diz que está carregando, ou que não carregou e oferece "Tentar de novo".

## 4. Arquivos afetados
- `src/features/pdv/hooks/usePdvCelular.js` (carga das opções, trava, seletor, item pela regra do PDV,
  empilhamento por `mesmoItemDeVenda`)
- `src/pages/mobile/modulos/pdv/PdvModulo.jsx` e `PdvModulo.css` (folha de escolhas, faixa de erro, linha
  de carregando e de cópia, cartões travados, "a partir de", escolha na linha do carrinho)
- Testes: `src/features/pdv/hooks/usePdvCelular.test.jsx` (novo),
  `src/pages/mobile/modulos/pdv/PdvModulo.escolhas.test.jsx` (novo),
  `src/pages/mobile/modulos/pdv/PdvModulo.test.jsx` (espera a carga das opções antes de tocar no café)

## 5. Critérios de aceite
1. Tocar num produto com grupo de escolha abre a folha de escolhas e não põe nada no carrinho. Prova:
   "produto com grupo de escolha abre o seletor em vez de ir para o carrinho" e "tocar no produto com
   grupo abre as escolhas e não põe nada no carrinho".
2. A escolha obrigatória trava o botão ("Faça as escolhas obrigatórias") até ser feita, e o item entra
   com a escolha à vista no carrinho. Prova: "a escolha obrigatória trava o adicionar, e o item entra com a
   escolha e o preço dela".
3. O item entra com o preço base mais as escolhas e na forma do computador (`montarItemProdutoEscolhas`),
   e a venda é registrada com as escolhas no item e o total com elas. Prova: "confirmar as escolhas põe o
   item com o preço e a forma do computador" e "a venda cobrada leva a escolha no item e o preço com ela".
4. O mesmo produto com escolhas diferentes fica em linhas separadas, escolhas iguais empilham, e o produto
   com escolha não se junta com o mesmo produto sem escolha. Prova: "o mesmo produto com escolhas
   diferentes fica em linhas separadas, e escolhas iguais empilham", "produto com escolha não se junta com
   o mesmo produto sem escolha" e "Coca e Fanta do mesmo produto ficam em linhas separadas, cada uma com o
   seu preço".
5. O cartão do produto com escolha diz "a partir de", e o sem escolha não. Prova: "diz quais produtos
   pedem escolha, para o cartão mostrar o preço a partir de" e "o cartão do produto com escolha diz o preço
   a partir de, como no computador".
6. Produto sem grupo continua entrando com um toque, e fechar a folha não põe nada no carrinho. Prova:
   "produto sem grupo continua entrando com um toque, sem seletor", "produto sem grupo continua entrando
   com um toque" e "fechar o seletor não põe nada no carrinho".
7. Enquanto as opções carregam, a tela diz que está carregando e o toque não põe nada no carrinho; com a
   carga falhando e sem cópia, a faixa avisa, os produtos ficam travados e "Tentar de novo" libera. Prova:
   "enquanto as opções carregam, o toque não põe nada no carrinho", "com a carga falhando e sem cópia
   guardada, nenhum produto entra, e tentar de novo libera", "se as opções não carregam, avisa, trava os
   produtos e libera depois de tentar de novo" e "enquanto as opções carregam, os produtos ficam travados e
   a tela diz por quê".
8. Com a carga falhando e uma carga boa guardada no aparelho, valem as opções guardadas: o produto sem
   grupo entra, o com grupo abre a folha, e a tela diz que usa as guardadas. Prova: "com a carga falhando
   e uma carga boa guardada no aparelho, vale a cópia" e "sem internet, com as opções guardadas no
   aparelho, os produtos continuam liberados e a tela diz que usa as guardadas".
9. A venda de balcão sem escolha continua igual. Prova: os testes antigos de `PdvModulo.test.jsx` (busca
   sem acento, dois cafés com troco, dinheiro abaixo do total).

## 6. Edge cases
- Celular aberto sem internet, com uma carga boa guardada: vale a cópia e o PDV rápido segue vendendo.
  Sem cópia nenhuma, fica travado com "Tentar de novo", e a carga é repetida sozinha quando a rede volta ou
  o operador volta para o app. A cópia é a mesma da aba Pedido (mesma chave e mesmo carimbo do
  estabelecimento), então a carga boa de uma tela serve à outra.
- Grupo opcional (mínimo zero): dá para adicionar sem escolher nada, e o item entra pelo preço base, numa
  linha separada da do mesmo produto com escolha.
- Fechar a folha (X ou toque fora) não põe nada no carrinho.
- Opção desligada ou cujo produto sumiu do catálogo não aparece (mesma `resolverOpcoes` do computador).
- O comprovante já imprime as escolhas do item (`montarComprovantePagamento` usa `escolhasDoItem`); antes
  desta rodada não havia escolha para imprimir.
- Caixa fechado: a guarda continua antes de tudo, e a carga das opções não muda nada nela.

## 7. Aprovado sem ressalvas
Os 9 critérios em sim, lint sem erro, suíte verde e build limpo.

## Resultado da review (2026-12-17)
9 de 9 critérios em sim. Os testes novos foram vistos falhando antes da correção pelo motivo certo: no
gancho, `cargaOpcoes`, o seletor e `confirmarEscolhas` não existiam e o produto ia direto para o
carrinho; na tela, nenhuma folha de escolhas abria, o cartão não dizia "a partir de" e não havia aviso,
linha de carregando nem trava. Com a folha ligada e o empilhamento antigo só por id, os testes das linhas
separadas falharam mostrando `[["Coca", 3, 8]]` no lugar de Coca e Fanta em linhas separadas, e o item
sem escolha somado ao com escolha; passaram depois da troca para `mesmoItemDeVenda`. 19 testes novos (10
do gancho, 9 da tela) e os 3 antigos do balcão esperando a carga das opções. `npm run lint` sem erro;
`npm test` 465 arquivos e 6390 testes, verde; `npm run build` limpo. Sem migration.
