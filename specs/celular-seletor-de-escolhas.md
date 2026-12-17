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

Ajuste depois da revisão: a fila de espera separa o mesmo produto com escolhas diferentes, como o
carrinho, e mostra a escolha de cada linha. Toda carga boa das opções fica guardada no aparelho; se a
carga falha e existe essa cópia, o cardápio continua liberado com ela (e o lançamento sem internet volta a
funcionar), com uma linha discreta dizendo que valem as opções guardadas. Sem cópia nenhuma, continua
travado. Depois de uma falha, a carga é repetida sozinha quando a rede volta ou o garçom volta para o app.

## 2. Fora de escopo
- Combo no celular. Continua a limitação registrada em `memory/bugs.md` (o Palm não lança combo); a
  carga dos combos vem junto pela mesma função e fica sem uso aqui.
- O PDV rápido do hub Mais (`src/features/pdv/hooks/usePdvCelular.js`, `adicionar`), que também põe o
  produto no carrinho sem perguntar. É outra tela e outro gancho, fora do achado C8, que aponta só o
  lançamento do garçom. Fica como pendência.
- Mostrar as escolhas na folha de detalhe da comanda já lançada (`DetalheComandaSheet`). A comanda grava
  as escolhas no item e a via de produção já as imprime; o detalhe do celular não as lista, antes ou
  depois desta rodada.
- Usar a cópia guardada durante a primeira carga, antes de ela falhar. A cópia é para quando não dá para
  carregar, não para pular a carga: enquanto a primeira carga não termina, o cardápio fica travado como
  antes.
- O PDV do computador. Ele continua com a carga sem cópia e a faixa da rodada 183; a cópia é só do
  celular (`useOpcoesDoCelular`), e `useOpcoesDeVenda` não mudou.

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
- Ajuste depois da revisão (rodada 195). A revisão independente apontou dois pontos, e os dois procedem:
  1. A fila de espera (`adicionarEspera`, `pedidosEmEspera.js`) fundia itens só pelo id do produto. Com a
     escolha no celular, a comanda 7 em espera com Refrigerante (Coca, R$ 8) e depois em espera de novo
     com Refrigerante (Fanta, R$ 6) virava "Coca, 2, R$ 8 cada": a cozinha recebia duas Cocas e a conta
     saía R$ 2 a mais, sem aviso. O mesmo vale para o "Lançar" com esperas na fila, que também passa por
     `adicionarEspera`. Confirmado no código e no teste, que mostrou "2× Refrigerante" e R$ 16,00 na folha
     de esperas. Decisões:
     - A fusão usa `mesmoItemDeVenda`, a mesma identidade do carrinho: mesmo produto e mesmas escolhas
       empilham, escolhas diferentes viram outra linha, e produto com escolha não se funde com o mesmo
       produto sem escolha.
     - O texto da espera mostra a escolha entre parênteses ("1× Refrigerante (Coca)"). A frase da escolha
       que o carrinho montava foi para `fmtEscolhas` (`src/pages/mobile/fmt.js`), usada pelos dois, para o
       garçom ler o mesmo texto no carrinho e na espera.
  2. A trava tirava do garçom o lançamento sem internet, que é documentado (`src/lib/offline/snapshot.js`).
     Aberto ou recarregado sem internet, a carga falhava e o cardápio inteiro travava, até o produto sem
     escolha e até no estabelecimento sem grupo nenhum; com o Wi-Fi ligado e a internet do provedor caída,
     o atalho da ponte nem aparece e o "Tentar de novo" falha sempre. A primeira versão deste spec deixou a
     cópia local como "decisão do dono", mas a perda do offline foi decidida sem ele. Decisões:
     - Toda carga boa dos grupos fica guardada no aparelho (`copiaDosGruposDeEscolha.js`, chave própria
       `kora.copia.gruposDeEscolha.v1`), carimbada com o estabelecimento do token da sessão pelo mesmo
       `salvarSnapshot`/`lerSnapshot` da cópia do bootstrap. Só o mesmo estabelecimento lê; sem
       estabelecimento conhecido, não guarda nem lê. Chave própria, e não dentro do snapshot do bootstrap,
       para não mexer no salvamento do snapshot, que é de outra frente (C10).
     - O logout apaga a cópia pela mesma regra do snapshot (D-19, `limparCopiaAoSair`): sai com a fila
       vazia, fica com trabalho na fila.
     - A cópia vale para qualquer falha da carga, e não só para a de rede, que a revisão sugeriu. Motivos:
       distinguir exigiria mudar `useOpcoesDeVenda`, que é do computador; a cópia é a última carga boa do
       mesmo estabelecimento, e o risco de estar velha é o mesmo qualquer que seja a causa; e sem ela o
       garçom fica sem lançar nada, enquanto o PDV do computador segue vendendo na mesma falha. Por isso o
       texto da linha não diz "sem internet", e sim "Não deu para atualizar as opções dos produtos, usando
       as que estão guardadas neste aparelho."
     - Com a cópia em uso, o cardápio fica liberado (`cargaOpcoes` "copia"), a faixa vermelha não aparece,
       e a linha discreta fica no lugar da linha de carregando. Uma nova tentativa não volta a travar
       enquanto carrega; a primeira carga boa troca a cópia pela carga nova e a linha some.
     - Depois de uma falha, a carga é repetida sozinha quando a rede volta (`redeOnline` de falso para
       verdadeiro), quando o garçom volta para o app ou quando o tempo real volta (`aoVoltarParaOApp`). Só
       na volta da rede, e não a cada falha com a rede ligada, senão a carga repetiria sem parar.
     - A cópia é lida no próprio render em que a carga falha, e não num efeito depois, para a faixa vermelha
       não piscar antes de a cópia entrar.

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
- No ajuste depois da revisão:
  - `src/features/comandas/regras/pedidosEmEspera.js` e `.test.js` (fusão por `mesmoItemDeVenda`)
  - `src/pages/mobile/fmt.js` (`fmtEscolhas`, que saiu do `CarrinhoSheet.jsx`) e `src/pages/MobilePage.jsx`
    (texto da espera com a escolha)
  - `src/features/cardapio/dados/copiaDosGruposDeEscolha.js` e `.test.js` (novos: a cópia no aparelho)
  - `src/pages/mobile/hooks/useOpcoesDoCelular.js` (novo: carga, cópia e nova tentativa sozinha), usado
    por `useMobilePage.js`
  - `src/pages/mobile/tabs/pedido/PedidoTab.jsx` e `PedidoTab.css` (estado "copia": liberado, com a linha)
  - `src/context/SessaoProvider.jsx` e `src/context/AppContext.sessao.test.jsx` (o logout apaga a cópia)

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
9. Na fila de espera, o mesmo produto com escolhas diferentes vira linhas separadas com o preço de cada, e
   escolhas iguais somam. Prova: "o mesmo produto com escolhas diferentes vira linhas separadas; escolhas
   iguais somam", "produto com escolha não se funde com o mesmo produto sem escolha" e, na tela, "duas
   esperas da mesma comanda, uma com Coca e outra com Fanta, viram duas linhas com o preço de cada" (a
   folha mostra "1× Refrigerante (Coca), 1× Refrigerante (Fanta)" e R$ 14,00, e a comanda recebe 8 e 6).
10. Com a carga falhando e uma carga boa guardada no aparelho, o produto sem grupo entra e o com grupo abre a
    folha, com a linha que diz que valem as opções guardadas. Prova: "com a carga falhando e uma carga boa
    guardada, o produto sem grupo entra e o com grupo abre a folha", "com a cópia em uso, tentar de novo
    não trava o cardápio enquanto carrega", "a carga boa fica guardada para a próxima abertura sem
    internet" e, na tela, "sem internet, com as opções guardadas no aparelho, o cardápio continua liberado
    e diz que usa as guardadas".
11. Sem cópia, ou com a cópia de outro estabelecimento, continua travado, e a carga não fica repetindo sem
    parar. Prova: "sem cópia guardada, continua travado e não fica repetindo a carga sozinho", "a cópia de
    outro estabelecimento não libera nada", e os testes do módulo da cópia ("a cópia de outro
    estabelecimento não serve", "sem estabelecimento na sessão não guarda nem lê", "cópia estragada vale
    como cópia nenhuma").
12. Depois de uma falha, a carga é repetida sozinha quando a rede volta e quando o garçom volta para o app;
    o logout apaga a cópia com a fila vazia e a mantém com trabalho na fila. Prova: "quando a rede volta,
    carrega de novo sozinho e passa a usar a carga nova", "quando o garçom volta para o app, carrega de
    novo sozinho", e os dois testes de logout de `AppContext.sessao.test.jsx` (D-19), que agora conferem
    também a chave da cópia.

## 6. Edge cases
- Celular aberto sem internet, com uma carga boa guardada (o caso comum: o aparelho já abriu com internet
  antes): vale a cópia, o cardápio fica liberado e o pedido vai para a fila offline como antes da rodada.
  Se a internet cai depois de abrir, nada muda: as opções já carregaram.
- Celular aberto sem internet pela primeira vez, sem cópia nenhuma (aparelho novo, ou logo depois de um
  logout com a fila vazia): continua travado com "Tentar de novo", e a carga é repetida sozinha quando a
  rede volta ou o garçom volta para o app. Com a ponte configurada, o atalho "Sem internet, lançar pelo
  Wi-Fi do caixa" continua aparecendo quando o aparelho sabe que está sem rede.
- Cópia velha: um grupo criado depois da última carga boa não é perguntado enquanto vale a cópia. É o
  mesmo risco da cópia do cardápio do bootstrap, e some na primeira carga boa.
- Só os combos falham e os grupos carregam: a carga inteira conta como falha, e vale a cópia (ou trava,
  sem cópia), porque `useOpcoesDeVenda` não diz qual das duas falhou.
- Dois estabelecimentos no mesmo navegador: a cópia é carimbada e só o estabelecimento do token lê a sua.
- Fila de espera com o mesmo produto sem escolha: continua somando como antes (a identidade sem escolha é
  a mesma do id).
- Grupo opcional (mínimo zero): dá para adicionar sem escolher nada, e o item entra pelo preço base.
- Fechar a folha (X ou toque fora) não põe nada no carrinho.
- Opção desligada ou cujo produto sumiu do catálogo não aparece (mesma `resolverOpcoes` do computador);
  grupo sem opção nenhuma mostra "Nenhuma opção disponível.".
- Produto pausado, insumo e item de produção continuam fora da grade e do carrinho (rodada 192).

## 7. Aprovado sem ressalvas
Os 12 critérios em sim, lint sem erro, suíte verde e build limpo.

## Resultado da review (2026-12-17)
8 de 8 critérios em sim. Os testes novos foram vistos falhando antes da correção pelo motivo certo: no
gancho, `cargaOpcoes` e o seletor não existiam e o produto ia direto para o carrinho; na tela, nenhuma
janela de escolhas abria, não havia aviso nem trava; a folha de escolhas não existia. 21 testes novos (7
do gancho, 7 da folha, 7 da tela). `npm run lint` sem erro; `npm test` 451 arquivos e 6256 testes,
verde; `npm run build` limpo. Sem migration.

### Ajuste depois da revisão (2026-12-17)
Os dois pontos da revisão independente procedem e foram corrigidos (seção 3, "Ajuste depois da
revisão"). 12 de 12 critérios em sim. Vistos falhando antes da correção, pelo motivo certo: na regra, a
Fanta somava na Coca (`[["Coca", 2, 8]]` em vez de duas linhas) e o produto com escolha se fundia com o
sem escolha; na tela, a folha de esperas mostrava "2× Refrigerante" e R$ 16,00; no gancho, com a carga
falhando e uma carga boa guardada, `cargaOpcoes` ficava em "erro", a carga não se repetia com a volta da
rede nem com a volta para o app, e nada era guardado; na tela, a linha das opções guardadas não aparecia;
no logout, a cópia ficava no navegador. 15 testes novos (2 da fila de espera, 4 do módulo da cópia, 7 do
gancho, 2 da tela) e duas conferências a mais nos testes de logout. `npm run lint` sem erro; `npm test`
452 arquivos e 6271 testes, verde; `npm run build` limpo. Sem migration.
