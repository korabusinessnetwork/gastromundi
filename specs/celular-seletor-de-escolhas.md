# C8, o celular do garçom pergunta a escolha do produto

## 1. Escopo
No celular do garçom (aba Pedido do /palm), o produto que tem grupos de escolha (sabor, ponto, tamanho,
adicionais) deixa de entrar no carrinho com um toque. O toque abre uma folha de escolhas feita para o
celular, que só deixa adicionar com as escolhas obrigatórias feitas. O item entra com o mesmo preço e a
mesma forma do PDV do computador: preço base mais as escolhas, e as escolhas guardadas no item, para a
cozinha saber qual sai e para a baixa de estoque. O carrinho mostra a escolha de cada linha, e o cartão
do produto com escolha diz "a partir de", como no computador. Enquanto as opções não carregaram, ou se
a carga falhou, os produtos ficam travados, com uma linha "Carregando as opções dos produtos…" ou a faixa
de erro com "Tentar de novo". Produto sem grupo continua entrando com um toque.

## 2. Fora de escopo
- Combo no celular. Continua a limitação registrada em `memory/bugs.md` (o Palm não lança combo); a
  carga dos combos vem junto pela mesma função e fica sem uso aqui.
- O PDV rápido do hub Mais (`src/features/pdv/hooks/usePdvCelular.js`, `adicionar`), que também põe o
  produto no carrinho sem perguntar. É outra tela e outro gancho, fora do achado C8, que aponta só o
  lançamento do garçom. Fica como pendência.
- Mostrar as escolhas na folha de detalhe da comanda já lançada (`DetalheComandaSheet`). A comanda grava
  as escolhas no item e a via de produção já as imprime; o detalhe do celular não as lista, antes ou
  depois desta rodada.
- Guardar no aparelho a última carga das opções para vender sem internet desde a abertura. Ver edge
  cases; é decisão do dono.

## 3. Origem e decisões que este item honra
- Rodada 195. Achado C8 da varredura de 2026-12-17 (`docs/09_BACKLOG/varredura_2026-12-17.md`), marcado
  como decisão. Decisão do dono: levar o seletor para o celular, e não esconder os produtos. Pedido do
  dono no loop: "Faz tudo".
- Confirmado no código antes da correção: `handleAddProduct` (useMobilePage.js) punha
  `{ ...product, qty: 1 }` no carrinho, e nada em `src/pages/mobile` usava `useOpcoesDeVenda`,
  `gruposPorProduto` ou um seletor. No computador, `ProductGrid` abre o `SeletorEscolhas` e o preço vem de
  `montarItemProdutoEscolhas` (`price: produto.price + precoDasEscolhas(escs)`).
- Rodada 183 (`specs/pdv-opcoes-que-nao-carregaram.md`): a faixa do PDV quando os combos e as escolhas
  não carregam. O celular segue o mesmo espírito e vai um passo além, como o pedido manda: além de
  avisar, não deixa lançar.
- CLAUDE.md: tela não fala com o Supabase direto, o celular não importa da árvore do computador, CSS
  separado com variáveis `--gm-*`, sem travessão nem emoji no texto de tela.
- Decisões tomadas aqui:
  - A carga é a do PDV, `useOpcoesDeVenda`, sem cópia. Ela traz os combos junto; se só os combos
    falharem, o celular também trava. Erra para o lado seguro, e o caso comum (sem rede) derruba as duas
    cargas juntas.
  - A seleção do seletor do computador (escolha única troca de opção, o teto do grupo conta unidades, a
    obrigatória trava, as escolhas levam grupo e regra, o total sai de `precoDasEscolhas`) saiu de dentro
    do `SeletorEscolhas` para o gancho `useSelecaoDeEscolhas`, usado pelas duas telas. O código foi
    movido sem mudar comportamento; os 133 testes do PDV do computador passam depois da extração. Copiar
    essa regra para o celular era a alternativa, e o pedido proíbe.
  - O item do celular sai de `montarItemProdutoEscolhas`, e o carrinho empilha pela mesma identidade do
    computador (`mesmoItemDeVenda`): o mesmo produto com escolhas diferentes vira outra linha. Empilhar só
    pelo id, como o celular fazia, juntaria Coca e Fanta numa linha.
  - A trava vale também enquanto a carga não terminou, e não só quando falha. No PDV isso ficou de fora
    porque travaria o caixa a cada entrada na tela; no celular a carga acontece uma vez, ao abrir, e sem
    a trava o toque rápido logo depois de abrir repetiria o defeito do C8.
  - Sem a carga não há como saber quais produtos pedem escolha, então todos ficam travados (não só os
    que "podem ter" escolha, que não se distinguem sem ela).
  - O contador do cartão passou a somar as linhas do mesmo produto, porque agora ele pode ter mais de
    uma linha no carrinho.
  - A linha da escolha no carrinho usa `escolhasDoItem`, a mesma função que monta o papel da cozinha.

## 4. Arquivos afetados
- `src/features/pdv/hooks/useSelecaoDeEscolhas.js` (novo: a seleção que era do `SeletorEscolhas`)
- `src/features/pdv/desktop/SeletorEscolhas.jsx` (passa a usar o gancho, sem mudar comportamento)
- `src/pages/mobile/hooks/useMobilePage.js` (carga das opções, trava, seletor, item pela regra do PDV)
- `src/pages/MobilePage.jsx` (monta a folha, passa o estado da carga para a aba, contador por produto)
- `src/pages/mobile/sheets/escolhas/EscolhasSheet.jsx` e `EscolhasSheet.css` (novos)
- `src/pages/mobile/tabs/pedido/PedidoTab.jsx` e `PedidoTab.css` (faixa, linha de carregando, cartões
  travados, "a partir de")
- `src/pages/mobile/sheets/lancamento/CarrinhoSheet.jsx` e `lancamento.css` (linha da escolha)
- Testes: `src/pages/mobile/hooks/useMobilePage.test.jsx`, `src/pages/MobilePage.escolhas.test.jsx`
  (novo), `src/pages/mobile/sheets/escolhas/EscolhasSheet.test.jsx` (novo),
  `src/pages/MobilePage.lancamento.test.jsx` (espera a carga das opções antes de tocar no produto)

## 5. Critérios de aceite
1. Tocar num produto com grupo de escolha abre a folha de escolhas e não põe nada no carrinho. Prova:
   "produto com grupo de escolha abre o seletor em vez de ir para o carrinho" e "tocar no produto com
   grupo abre as escolhas e não põe nada no carrinho".
2. A escolha obrigatória trava o botão ("Faça as escolhas obrigatórias") até ser feita. Prova: "a
   escolha obrigatória trava o confirmar até ser feita" e "a escolha obrigatória trava o adicionar, e o
   item entra com a escolha e o preço dela".
3. O item entra com o preço base mais as escolhas e na forma do computador
   (`montarItemProdutoEscolhas`), e é lançado na comanda com as escolhas no item. Prova: "confirmar as
   escolhas põe o item com o preço e a forma do computador" e "o item lançado na comanda leva a escolha e
   o preço com ela".
4. O total da folha sai da mesma conta do computador, inclusive no grupo que cobra a mais cara. Prova: "o
   total inclui o acréscimo da escolha" e "grupo que cobra a mais cara não soma os sabores".
5. Escolhas diferentes do mesmo produto viram linhas separadas e iguais empilham. Prova: "escolhas
   diferentes viram linhas separadas e escolhas iguais empilham".
6. Produto sem grupo continua entrando com um toque. Prova: "produto sem grupo continua entrando com um
   toque, sem seletor" e "produto sem grupo continua entrando com um toque".
7. Com a carga das opções falhando, a faixa avisa, os produtos ficam travados e "Tentar de novo" libera;
   enquanto carrega, a tela diz que está carregando e o toque não lança nada. Prova: "com a carga das
   opções falhando, nenhum produto entra sem perguntar, e tentar de novo libera", "enquanto as opções
   carregam, o toque não lança nada", "se as opções não carregam, avisa, trava os produtos e libera depois
   de tentar de novo" e "enquanto as opções carregam, os produtos ficam travados e a tela diz por quê".
8. O seletor do computador continua igual. Prova: os testes de `src/features/pdv/desktop` (17 arquivos,
   133 testes) passam depois da extração do gancho.

## 6. Edge cases
- Celular aberto sem internet: a carga das opções falha e o cardápio do garçom fica travado até carregar,
  com "Tentar de novo". Antes ele lançava qualquer produto para a fila offline, inclusive o que pede
  escolha. Com a ponte configurada, o atalho "Sem internet, lançar pelo Wi-Fi do caixa" continua
  aparecendo. Se a internet cai depois de abrir, nada muda: as opções já carregaram.
- Grupo opcional (mínimo zero): dá para adicionar sem escolher nada, e o item entra pelo preço base.
- Fechar a folha (X ou toque fora) não põe nada no carrinho.
- Opção desligada ou cujo produto sumiu do catálogo não aparece (mesma `resolverOpcoes` do computador);
  grupo sem opção nenhuma mostra "Nenhuma opção disponível.".
- Produto pausado, insumo e item de produção continuam fora da grade e do carrinho (rodada 192).

## 7. Aprovado sem ressalvas
Os 8 critérios em sim, lint sem erro, suíte verde e build limpo.

## Resultado da review (2026-12-17)
8 de 8 critérios em sim. Os testes novos foram vistos falhando antes da correção pelo motivo certo: no
gancho, `cargaOpcoes` e o seletor não existiam e o produto ia direto para o carrinho; na tela, nenhuma
janela de escolhas abria, não havia aviso nem trava; a folha de escolhas não existia. 21 testes novos (7
do gancho, 7 da folha, 7 da tela). `npm run lint` sem erro; `npm test` 451 arquivos e 6256 testes,
verde; `npm run build` limpo. Sem migration.
