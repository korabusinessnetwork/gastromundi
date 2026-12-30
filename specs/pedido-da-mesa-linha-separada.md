# Rodada 340, o que a equipe soma no pedido da mesa vai em linha separada, sem a observação do cliente

## 1. Escopo
O cliente manda pelo QR Code um Chope "sem gelo". O garçom, ou o caixa, toca em Chope para somar mais um, e os dois iam para a cozinha com "sem
gelo" (TD115, primeira parte). O que muda, igual no celular do garçom e na Frente de Caixa:

- **A linha que veio do pedido da mesa é sempre o que o cliente mandou.** O toque no cardápio no mesmo item cria, ou soma, uma linha da pessoa, sem a
  marca do pedido e sem a observação dele.
- **O botão de mais da linha do pedido** faz o mesmo, e a tela diz para onde o item foi, na própria linha tocada: "Pedido da mesa. Você pôs mais 1 em
  outra linha, sem esta observação.". O de menos e a lixeira continuam tirando do pedido.
- **A linha do pedido diz que é dele**, com o ícone da faixa do pedido e "Pedido da mesa".
- **As duas linhas não se juntam mais em lugar nenhum**: nem ao gravar na comanda, nem no papel da cozinha, nem ao transferir para outra comanda.
- **Quando o pedido sai do carrinho, o que a pessoa pôs fica como está**, e o aviso continua dizendo isso.
- **Os manuais** do celular e da Frente de Caixa dizem a regra.

## 2. Fora de escopo
- Reler as escolhas do pedido da mesa quando ele entra no carrinho, a segunda parte da TD115.
- A observação que a própria pessoa escreve: somar na linha dela continua somando com o que ela escreveu, como sempre.
- O delivery, o PDV rápido do celular (nunca tem pedido da mesa) e a página do Wi-Fi do caixa.
- Sem migration, sem banco, sem função de borda, sem cenário de banco, sem custo. Notas de atualização, `docs/` e registros do loop ficam com a integração.

## 3. Origem e decisões
- **Decisão do dono (2026-12-30)**, resposta "Separar em outra linha": "O item que o garçom acrescenta vai sem a observação do cliente. Vale no celular e na
  Frente de Caixa, para as duas telas terem a mesma regra.". Muda a decisão escrita da rodada 320 (`specs/pedido-da-mesa.md`, item 2 do ajuste da revisão,
  critério 31 e resíduo 2), que somava na mesma linha, e fecha o resíduo da rodada 316 (`specs/acabou-trava-o-pedido-aberto-no-celular.md`, seção 8 e seção 12,
  ponto 6). Os dois specs ganharam a nota. Os dois motivos da 320 contra a linha nova estão resolvidos aqui: o "+" segue a mesma regra, e a grade só muda
  para o item do pedido da mesa, e não para todo item com observação.
- **Uma regra só, num lugar só**: `src/features/comandas/regras/linhaDoCarrinho.js`, pura. As duas telas tinham cada uma a sua cópia. "O mesmo item" continua
  sendo o de sempre: produto, combo e escolhas, sem olhar o preço (`mesmoItemDeVenda`, que não mudou).
- **O "+" da linha do pedido soma na linha da pessoa.** O "+" ao lado da observação à vista pode querer dizer "mais um igual". A frase do dono diz o contrário
  ("o item que o garçom acrescenta vai sem a observação do cliente"), e com duas regras o mesmo Chope iria com ou sem "sem gelo" conforme o botão. O risco
  é a pessoa achar que a observação foi junto, ou que o toque não funcionou, porque o número ao lado não muda. Por isso a frase aparece na linha tocada, conta a
  cada toque e diz "sem esta observação". Se a pessoa escreve a mesma observação na linha dela, essa parte some. Se o fim da lista corta a frase, a lista desce
  até ela, e a linha nova entra logo abaixo da do pedido.
- **Até o que o cliente pediu, o "+" devolve.** Quem tira um por engano e toca no "+" está desfazendo, e não acrescentando. Mandar esse para a linha da pessoa
  entregaria sem a observação um item que o cliente pediu com ela. O limite é a quantidade com que o item entrou (`naMao.prontos`): a linha do pedido nunca passa
  dela.
- **A marca fica em toda linha do pedido**, e não só quando há duas iguais. É a mesma informação sempre no mesmo lugar, e quem vê a segunda linha surgir já sabe
  qual é a do cliente. Não havia marca na linha do carrinho, só a faixa em cima; o ícone é o dela.
- **Tirar a linha do cliente por engano ganhou um aviso.** É a confusão que duas linhas do mesmo item criam: tirada a do cliente, sobra um Chope no carrinho, que
  parece certo, vai para a cozinha sem a marca, e o pedido continua na lista para outra pessoa lançar. O aviso espera a pessoa tocar em Entendi. O
  texto dele, quando ele aparece e onde é lido no celular mudaram no ajuste 1 (seção 11).
- **O aviso de que o pedido saiu diz "e o que você pôs a mais ficou" sempre que algo fica.** A conta de antes só via o que tinha sido somado na linha do pedido:
  com uma Água da pessoa no carrinho, em linha própria, a Água ficava e o aviso não dizia. Como cada linha tem um dono, a conta virou "o que sobra sem a marca".
- **A linha somada pela versão antiga não chega à nova, então não há conta para ela.** O carrinho da Frente de Caixa vive só na memória da página. O do celular vai
  para o aparelho sem os itens do pedido da mesa (`itensParaGuardar`), e a linha somada tinha a marca, então também não ia. A versão nova só entra recarregando a
  página (`atualizacaoDoApp.js`): enquanto ela não recarrega, vale o código antigo inteiro, com a conta dele.
- **As junções usam a mesma regra.** A transferência entre comandas junta linhas do mesmo item: as duas viravam uma, com a observação valendo para as duas, ou a
  do cliente sumia dentro da que já estava no destino, com a observação e a marca. Passou a usar `mesmaLinha`. As da espera e do carrinho guardado também, embora
  o pedido da mesa não chegue a elas hoje. Ao gravar, no papel e na tela da cozinha nada junta linhas, e isso ficou provado.
- **O rascunho de "Obs." na Frente de Caixa passou a ser do item, e não da posição dele.** A linha nova entra no meio da lista. Com o campo aberto na Coca, o
  "alergia a limão" que estava sendo escrito passaria para o item de cima.
- **O que nasce do "+" é conferido no celular como a linha do pedido.** Desde a 316 o celular confere cada item com as escolhas lidas quando a tela abriu, e o do
  pedido da mesa só com os produtos, porque as escolhas dele foram lidas depois. A linha criada pelo "+" tem as mesmas escolhas: conferida como as outras, o combo
  cadastrado durante o turno "não estaria mais à venda" logo depois de o cliente pedir, e o acréscimo voltaria ao preço velho. A marca `escolhasDeAgora` diz
  isso, é só da tela e não vai para a comanda. O aviso da cozinha vale para as duas.
- **O item que acabou tira as duas linhas com o nome uma vez.** Pelo lançamento, que tira tudo de uma vez, o aviso diria "2× Chope e Chope saíram do pedido".
  Agora diz "3× Chope saiu do pedido.".
- **A frase da 316 não mudou.** "Limpe o carrinho, toque em Ver pedido na aba Comandas e ponha de novo o que você tiver acrescentado" continua certa: limpar tira as
  duas linhas, e o Ver pedido só traz a do cliente. Mudou só o comentário que dizia que as duas não se distinguiam.
- **De brinde, ao recarregar o celular**, o que o garçom acrescentou volta. Somado na linha do pedido, sumia com ela.

## 4. Arquivos afetados
- `src/features/comandas/regras/linhaDoCarrinho.js` e o teste (novos): em qual linha entra o que a pessoa acrescenta, e o que é dela
- `src/features/comandas/regras/pedidosEmEspera.js`, `carrinhoGuardado.js` e `pedidoConferido.js`, com os testes
- `src/features/pdv/hooks/usePdv.js` e `src/pages/mobile/hooks/useMobilePage.js` (usam a regra)
- `src/features/pdv/acoesTransferencia.js` (não junta as duas) e `PDVView.transferir.test.jsx`
- `src/features/pdv/desktop/CartPanel.jsx` e `src/pages/mobile/sheets/lancamento/CarrinhoSheet.jsx`, com `lancamento.css` (a marca na linha; o rascunho da observação;
  no ajuste 1, o fundo do carrinho segura o segundo toque, com `lancamento.toque.test.js`)
- `src/features/qrNaMesa/componentes/MarcaDoPedidoDaMesa.jsx`, o `.css` e o teste (novos)
- `src/features/qrNaMesa/regras/pedidoDaMesa.js` (`semOPedido`), `hooks/usePedidoDaMesa.js`, `hooks/usePdvComPedidoDaMesa.js`, `hooks/useCelularComPedidoDaMesa.js` e
  `desktop/PedidoDaMesaNoPdv.jsx` (a lista desce quando entra item do pedido, e não a cada linha nova)
- `src/features/manuais/conteudo/vendas.js` e `celular.js`, e `pedidoDaMesa.test.js` (novo)
- `PDVView.pedidoDaMesa.test.jsx`, `MobilePage.pedidoDaMesa.test.jsx`, `MobilePage.pedidoDaMesaRecarregar.test.jsx`, `usePdvComPedidoDaMesa.test.jsx`
- este spec, e a nota em `specs/pedido-da-mesa.md` e `specs/acabou-trava-o-pedido-aberto-no-celular.md`

### Testes de antes que mudaram
Todos cobravam a decisão da rodada 320, que o dono mudou:
- "o que passa do que veio do pedido é de quem somou..." (`pedidoDaMesa.test.js`) cobrava dividir a linha somada. Virou "a linha do pedido sai inteira, e a da pessoa do mesmo
  item fica como estava".
- "o que a pessoa somou na grade fica..." e "o que ela somou no + ..." (Frente de Caixa) ganharam as duas linhas. "o que o garçom somou na grade fica..." (celular) virou "outro
  aparelho já lançou o pedido: o que o garçom pôs fica...", com o mesmo que cobrava e mais as linhas.
- "com o que o garçom acrescentou, em linha dele ou somado na do pedido..." (celular, rodada 316) esperava um Chope de quantidade 2 na comanda. Espera agora o do cliente, com a
  marca, e o do garçom, sem.
- "outro já lançou, então não grava..." (`usePdvComPedidoDaMesa.test.jsx`) tem uma Água da pessoa no carrinho, e o aviso passou a dizer que ela ficou.

## 5. Critérios de aceite
"Regra" é `linhaDoCarrinho.test.js`; "caixa", `PDVView.pedidoDaMesa.test.jsx`; "celular", `MobilePage.pedidoDaMesa.test.jsx`; "marca", `MarcaDoPedidoDaMesa.test.jsx`.

1. O toque no cardápio nunca soma na linha do pedido da mesa: cria ou soma a da pessoa, sem a marca nem a observação, também quando o pedido veio sem observação. Prova: os dois
   primeiros casos de "acrescentar" (regra); "tocado na grade..." (caixa e celular).
2. Sem pedido da mesa nada muda: mesma escolha soma, outra vira linha, combo não se junta ao produto, o preço da linha fica, e o que não pode mais ir não recebe. Prova: os
   outros casos de "acrescentar" (regra), e os testes de antes do carrinho das duas telas, verdes.
3. O "+" da linha do pedido soma na da pessoa, com o sabor e o combo. Prova: "o mais da linha do pedido põe na linha da pessoa..." (regra); "o mais da linha do cliente também
   vai..." (caixa e celular).
4. A pessoa vê para onde foi: a frase na linha tocada conta a cada toque, diz quando a observação não foi junto, e a lista desce até ela se estiver cortada; a linha nova entra
   logo abaixo. Prova: "o mais da linha do cliente..." (caixa); "diz quanto a pessoa pôs a mais..." e "cortada pelo fim da lista..." (marca); medida no Chrome (seção 10).
5. Tirado um do pedido por engano, o "+" devolve ao pedido, com a observação, e só depois do que o cliente pediu passa para a pessoa. Prova: "tirado um por engano..." (regra, caixa e
   celular).
6. O "-" e a lixeira tiram do pedido, sem mexer na linha da pessoa, e na dela funcionam como sempre. Prova: "menos e lixeira..." e "na linha da pessoa..." (regra).
7. Com as duas linhas iguais à vista, a do pedido diz "Pedido da mesa", e a da pessoa não. Prova: "aparece só nela..." (marca); "o mais da linha do cliente..." (caixa, a Coca sem
   observação).
8. As duas chegam à comanda separadas pelo Lançar pedido, pelo Finalizar comanda e pelo Adicionar à Comanda, só a do cliente com a marca e a observação, e o total é o das duas. Prova:
   "tocado na grade..." (caixa, dois casos, e celular).
9. No papel da cozinha são duas linhas, e só a do cliente leva a observação. Prova: o mesmo teste do caixa, que monta a via com o que foi lançado.
10. Na transferência as duas não se juntam: vão as duas, nenhuma entra na outra no destino, e a que já estava lá recebe só a do mesmo dono. Prova: os 3 casos de "a linha do pedido da
    mesa e a da pessoa não se juntam no destino" (`PDVView.transferir.test.jsx`).
11. Também não na espera nem no carrinho guardado. Prova: "o item da pessoa não soma na linha do pedido da mesa..." (`pedidosEmEspera.test.js`) e "o item guardado, que é da pessoa..."
    (`carrinhoGuardado.test.js`).
12. O pedido lançado por outro aparelho, com ou sem toque, ou recusado na folha, sai inteiro. O que a pessoa pôs fica, vai para a comanda uma vez, sem a marca nem a observação, e o
    aviso diz que ficou; sem nada dela, não diz. Prova: "o que a pessoa somou na grade fica...", "o que ela somou no + ..." e "com os itens no carrinho, eles saem..." (caixa); "outro
    aparelho já lançou o pedido..." e "a pessoa desiste do pedido na folha..." (celular).
13. Quando o pedido sai inteiro do carrinho por toque da pessoa e fica algo dela do mesmo produto, o aviso espera a pessoa e diz que o pedido continua na lista; pôr o pedido na comanda
    de novo tira o aviso. No celular ele é lido na hora, sem folha nenhuma por cima. **Corrigido no ajuste 1**: a primeira versão dava este critério por atendido, e no celular o aviso
    nascia atrás do carrinho aberto. Prova: critérios 22 a 27 (seção 11).
14. O item que acabou trava as duas linhas, só a do pedido manda avisar a mesa, cada uma sai com o seu toque, e o aviso diz o nome uma vez, com o total. Prova: "a cozinha avisa que
    acabou..." (celular); "ao tirar as duas linhas do mesmo item..." (`pedidoConferido.test.js`).
15. A frase da 316 continua certa: quem limpa, põe o pedido de novo e acrescenta o seu leva os dois, cada um na sua linha. Prova: "com o que o garçom acrescentou, diz para pôr de
    novo..." (celular).
16. No celular, o que nasce do "+" não trava nem muda de preço pelas escolhas velhas da tela, trava pelo aviso da cozinha, e a marca disso não vai para a comanda. Prova: "nem o que o
    garçom põe pelo mais dessas linhas..." (celular); "o mais da linha do pedido..." (regra).
17. Recarregado o celular, a linha do garçom volta sozinha, sem a observação do cliente, e o pedido continua na lista. Prova: "o que o garçom acrescentou está em linha dele..."
    (`MobilePage.pedidoDaMesaRecarregar.test.jsx`).
18. A observação que está sendo escrita num item continua nele quando a linha nova entra. Prova: "a observação que está sendo escrita..." (caixa).
19. A lista da Frente de Caixa não volta ao começo do pedido quando a pessoa acrescenta. Prova: "a lista desce até o pedido quando ele entra..." (caixa).
20. Os dois manuais dizem a regra, a marca, e como levar a observação se o item acrescentado também precisa. Prova: `pedidoDaMesa.test.js` dos manuais; `manuaisRotulosGuard` verde.
21. Texto de tela sem travessão e sem emoji. Prova: `travessaoGuard` e `emojiGuard` verdes.

## 6. Edge cases
- **O mesmo item escolhido um de cada vez** (2 Refris, os dois de Coca): são duas linhas do pedido, como antes. A da pessoa entra embaixo da última, e a frase aparece nas duas.
- **A pessoa já tinha a linha dela quando o cliente escolheu o sabor**: a do pedido entra no fim, e o "+" soma na da pessoa, que está acima. A frase diz "em outra linha", e não "na de
  baixo", por isso.
- **O preço mudou no cadastro com o carrinho aberto na Frente de Caixa**: a linha do pedido fica com o de quando entrou, e a da pessoa, criada pela grade, com o de agora. Antes o
  item novo era cobrado pelo preço da linha. No celular a conferência iguala as duas.
- **A pessoa escreve uma observação na linha do pedido** (só na Frente de Caixa): ela sai junto com a linha, se o pedido sair do carrinho.
- **Dois toques rápidos no "+", no que cria a linha nova**: a folha do celular cresce, ou a lista desce até a frase, e o "+" sobe. O segundo toque, no mesmo lugar, cai no "+" da linha da
  pessoa, que faz o mesmo, ou em nada, e aí não conta. Nunca cai em outro botão (medido em 360x640, 390x844, 960x657 e 1366x657). A frase diz quantos foram de verdade. Do segundo em diante
  nada sai do lugar.
- **A pessoa tira o Chope do cliente porque ele desistiu, e fica com o seu**: o aviso aparece, e é o que ela precisa saber. O pedido continua na lista até alguém tocar em Não vou lançar.
- **Com outro item do pedido ainda no carrinho**, tirar a linha do Chope do cliente não tira o pedido da mão: ele vai com a marca pelos outros itens. Se o Chope tinha observação e
  ficou um da pessoa sem ela, o aviso diz isso (ajuste 1). Antes da rodada não sobrava um Chope parecido, e o "como hoje" que estava escrito aqui não valia para esse caso.
- **A comanda fechada em outro aparelho com o carrinho aberto na Frente de Caixa**: a comanda some, e com ela o carrinho inteiro, com o aviso de sempre. No celular o carrinho não é da
  comanda, e o que a pessoa pôs fica.

## 7. Ordem segura de publicação
Só tela: sem migration e sem mudança no banco. Pode ir para a `main` quando a rodada fechar. O que o aparelho guarda não mudou, então voltar para a versão anterior não quebra nada. Até
tocar em Atualizar, o aparelho com a versão antiga continua somando na linha do pedido.

## 8. Resíduos
- **TD115, segunda parte**: reler as escolhas do pedido da mesa quando ele entra no carrinho (preço do item com escolha, escolha pausada e combo pausado depois disso).
- **No celular não há onde escrever observação.** Quem precisa somar mais um "sem gelo" pede ao cliente para mandar outro pedido, ou ao caixa para lançar com "Obs.". Antes o "+" servia para
  isso, por acaso. O manual diz o caminho; um campo de observação no celular é decisão do dono.
- **A transferência entre comandas ainda junta linhas da pessoa com observações diferentes**: o Pão "sem glúten" escrito no caixa, transferido para uma comanda que já tem Pão, perde a
  observação. É anterior à rodada e é da observação da própria pessoa, fora do pedido. Vale uma rodada, porque pode ser alergia.
- **Na janela de remover vários da Frente de Caixa**, se o pedido da mesa sai do carrinho sozinho com ela aberta, a posição do item pode mudar embaixo dela. É anterior à rodada.
- **O garçom monta pela grade, por conta própria, o que acabou no pedido da mesa** (rodada 316): continua como lá.
- **Para a integração**: notas de atualização; em `docs/03_REGRAS_DE_NEGOCIO/PDV.md`, o item "Do carrinho sai só o que veio do pedido" diz que "o que ela soma entra na mesma linha, como em
  qualquer item com observação", e precisa dizer que entra em outra linha, sem a observação, nas duas telas; TD115 com a primeira parte feita.

## 9. Por que a tela é intuitiva
- **Cada linha diz uma coisa só.** A do cliente é o que ele pediu, do jeito que pediu. A da pessoa é o que ela pôs. Quem confere antes de lançar lê o que a cozinha vai ler.
- **A resposta aparece onde o dedo está.** O toque no "+" muda a frase da própria linha, com a conta, e a linha nova entra embaixo. Ninguém procura para onde o item foi.
- **O que a pessoa poderia supor errado está escrito**: "sem esta observação". No computador, o botão "Obs." está na linha dela para escrever.
- **Nada de janela, pergunta nem palavra nova.** A marca usa o ícone e o nome que a faixa do pedido já tem, e as duas telas fazem igual.
- **O erro que duas linhas permitem tem aviso**, na hora e sem sumir sozinho.
- **O caminho comum não ganhou toque.**

## 10. Resultado da verificação (2026-12-30)
21 de 21 critérios em sim, na conta da construção. A revisão achou que o 13 não valia no celular: ver a seção 11.

- **46 testes novos**: 14 da regra, 5 da marca, 9 da Frente de Caixa, 7 do celular, 1 do celular ao recarregar, 1 do gancho dele, 3 da transferência, 3 dos manuais, e 1 em cada um de
  `pedidoConferido`, `pedidosEmEspera` e `carrinhoGuardado`. Os que mudaram estão na seção 4.
- **Vistos falhando antes, pelo motivo certo**, com o código da `main`: 43 dos novos (19 deles porque o módulo não existia) e 6 dos que mudaram. O Chope ia com quantidade 3 e "sem gelo", a
  cerveja do cliente sumia dentro da que já estava no destino, a observação aberta mudava de item, o que o garçom pôs não voltava ao recarregar. Os outros 3 novos já passavam e ficam como guarda: tirar e
  devolver no celular, desistir na folha, e não avisar com escolha por fazer.
- **34 mutações** do código novo, uma por vez, com o código restaurado e conferido. 33 pegas de primeira; a que sobrou (avisar com outro item do pedido por escolher) ganhou o teste "nem com outro item
  dele por escolher...", que a pega. O "+" que não soma na linha travada, no celular, ganhou um teste do gancho antes de ser mutado.
- **Medido no Chrome**, com os componentes e o CSS reais, em 360x640 e 390x844 (celular), 960x657 e 1366x657 (Frente de Caixa), tocando no "+" de cada linha: a frase fica inteira à vista em todas, e
  embaixo do dedo fica o "+" ou nada. Antes de a lista descer, em 1366x657, o "+" da segunda linha aparecia com a frase escondida pelo rodapé. Conferido também por imagem, nos temas escuro e claro. Dali
  saiu a marca do celular embaixo da linha, na largura toda, para a frase crescer sem empurrar os botões.
- **Segurança** (skills `security-review` e `security-audit`, no modo guia, só do que mudou): nada a corrigir. Nenhuma chamada de rede, tabela, função do banco nem dado guardado no aparelho mudou. O texto do
  cliente continua entrando como texto (React), e a linha da pessoa não o leva. A marca do pedido vem do banco, e nenhum caminho a põe na linha da pessoa nem a tira da do cliente. O que foi olhado
  com mais atenção: o item em dobro (o aviso ao tirar a linha do cliente), a observação que passa de um prato a outro (o rascunho de "Obs." e a transferência) e o preço (o "+" num item com escolha).
- `npm run lint` sem erro e sem aviso; `npm test` com 883 arquivos e 14892 testes, verde; `npm run build` limpo. Sem migration, sem banco e sem cenário.

## 11. Ajuste 1 da revisão (2026-12-30)
Os três pontos da revisão foram conferidos no código e procedem. Nenhum foi recusado.

- **Obrigatório, a frase nascia atrás do carrinho aberto.** No celular, a lixeira e o menos só existem dentro da folha do carrinho, que cobre a tela, e a frase fica no alto da página. Quem
  tirava o Chope do cliente via uma folha normal, com o Chope dele e o Lançar pedido. **Agora o carrinho fecha quando uma frase espera a pessoa ler**, como já fazia quando outro aparelho lança
  o pedido (rodada 320) e quando o Tirar do pedido diz um caminho (rodada 316). A regra passou a morar num lugar só, na função que mostra a frase (`useCelularComPedidoDaMesa`), e não em
  quem a chama: a próxima frase que alguém criar não nasce escondida.
  - Descartada a frase dentro da folha: seria mais uma caixa em cima do Lançar pedido, que já pode ter duas, com a lista espremida em 360x640, e nada obrigaria a parar nela. Com o carrinho
    fechado, a pessoa lê antes de voltar a ele, que está a um toque, na barra de baixo.
  - **O segundo toque do mesmo gesto.** Fechado embaixo do dedo, o carrinho deixava o toque duplo na lixeira cair num produto do cardápio: medido em 390x844, entrava uma Água no pedido. O
    fundo do carrinho passou a segurar o toque nos 300 ms em que a folha sai da tela. Vale para todo fechamento do carrinho, também com menos movimento pedido no aparelho.
- **Menor, o aviso dependia da ordem.** A conta olhava só a linha tocada por último, e o tirar da faixa (o item por escolher) não passava por ela. Agora, quando o pedido sai inteiro da mão, o
  que ficou é comparado com **tudo o que veio dele** (`naMao.vieram`), também com o que nunca chegou ao carrinho. A regra é pura e serve às duas telas: `avisoDoQueFicou`, em
  `pedidoDaMesa.js`.
  - **Parecido é o mesmo produto, ou o mesmo combo, com qualquer escolha.** Quem troca o sabor pela grade, ou monta por ela o Refri que o pedido esperava escolher, fica com um item que não é
    do pedido e parece ser. Para somar na linha da pessoa, a regra continua exigindo a mesma escolha.
  - **Com outro item do pedido ficando**, o Chope da pessoa ia sem o "sem amendoim, alergia", e o pedido saía da lista como anotado, sem uma palavra. Ganhou frase própria, só quando o que saiu
    tinha uma observação que o da pessoa não tem. Sem observação, os dois são iguais para a cozinha, e a tela não diz nada.
- **Menor, a frase deixava de ser verdade.** "O que ficou no carrinho é o que você pôs a mais" ficava na tela com o carrinho limpo, ou depois de lançar. As frases novas contam o que aconteceu, e
  continuam certas depois:
  - o pedido saiu inteiro: "O pedido da Mesa 5 saiu do carrinho e continua na lista. O que você pôs a mais não faz parte dele.";
  - ainda vai outro item dele: "Você tirou Chope do pedido da Mesa 5. O que você pôs a mais entrou sem a observação do cliente.".

  A segunda dá lugar à primeira se o resto também sai: as duas têm o mesmo assunto, e a tela mostra só a última.

### Critérios novos
22. No celular, a frase que espera a pessoa nunca nasce atrás do carrinho nem da janela de lançar: eles fecham, o texto e o Entendi ficam à vista, e o Entendi responde ao toque. Prova: "o carrinho
    fecha para a frase no alto ser lida..." e as outras de "a linha do cliente sai, e a do garçom fica" (celular), que cobram as folhas fechadas; medido no Chrome.
23. O segundo toque do mesmo gesto na lixeira não põe nem tira nada. Prova: "o fundo do carrinho segura o toque..." (`lancamento.toque.test.js`); medido no Chrome.
24. O aviso vem em qualquer ordem em que a pessoa tire os itens, também quando o último sai pela faixa sem nunca ter entrado no carrinho, e com outra escolha do mesmo produto. Prova: "com dois itens no
    pedido..." (caixa e celular); "e também quando o que sai por último..." e "quem montou pela grade..." (caixa); "o que faltava escolher sai por último..." (celular); "o que a tela diz quando a pessoa
    tira um item do pedido e o dela fica" (`pedidoDaMesa.test.js`).
25. Com outro item do pedido ficando, no carrinho ou por escolher, o aviso só vem se a observação do cliente saiu com o item dele e o da pessoa não a tem; o pedido segue na mão e vai com a marca. Prova:
    "com outro item dele ficando..." (caixa); "com outro item do pedido ficando..." (celular); "com outro item do pedido no carrinho..." e "... por escolher..." (`pedidoDaMesa.test.js`).
26. Tirar a linha da pessoa, tirar só uma parte da do cliente, ou tirar a do cliente sem ficar nada parecido não avisa nada. Prova: "tirar a da pessoa, só uma parte..." (caixa); "nada parecido
    ficou..." (`pedidoDaMesa.test.js`).
27. A frase continua certa depois de limpar o carrinho e depois de lançar, e sai quando o pedido é posto na comanda de novo. Prova: "o carrinho fecha..." e "com dois itens no pedido..." (celular).

### Testes que mudaram
São desta mesma rodada, e o ajuste mudou o que eles cobravam:
- "tirada a linha do cliente..." (caixa e celular) ganhou a frase nova. No celular virou "o carrinho fecha para a frase no alto ser lida...", e cobra as folhas fechadas.
- "tirar a da pessoa, ou a do cliente com outro item dele ficando, não avisa nada" (caixa) fixava o silêncio na ordem errada. Virou "com dois itens no pedido, o aviso vem em qualquer ordem..." e "com
  outro item dele ficando...". O que continua sem aviso está em "tirar a da pessoa, só uma parte...".
- "nem com outro item dele por escolher..." (caixa) usava um Chope "sem gelo", que agora avisa. Virou "e também quando o que sai por último é o que faltava escolher...", com o Chope sem observação, e
  continua cobrando o silêncio enquanto o Refri não sai.

### Resíduos
- **O celular fecha o carrinho também quando a pessoa tirou o do cliente de propósito.** É um toque a mais para voltar, só quando fica algo parecido, que é quando o carrinho engana.
- **O aviso verde comum do alto cobre a frase por alguns segundos**, se os dois vêm juntos. Ele some sozinho, e a frase fica. É assim desde a rodada 320.

### Resultado da verificação
6 de 6 critérios novos em sim, e o 13 refeito.

- **15 testes novos**: 7 da regra, 3 da Frente de Caixa, 3 do celular e 2 da folha de estilo. Contra o código de antes do ajuste, falham os 15, e também 3 dos 4 que mudaram; o outro, "tirar a da pessoa, só uma
  parte...", já passava e fica como guarda. As folhas fechadas foram cobradas à parte: com as frases novas já no lugar e o carrinho ainda aberto, 3 dos 4 do celular falhavam por isso.
- **19 mutações** do código do ajuste, uma por vez, com o código restaurado e conferido: 18 pegas. A que sobrou (a conta feita também ao tirar uma linha da própria pessoa) levou a pergunta para
  dentro da regra, com o teste "o item tirado é da própria pessoa...", visto falhando antes.
- **Medido no Chrome**, com a `MobilePage` e o CSS reais e toque de verdade, em 390x844 e 360x640, nos temas escuro e claro, com o pedido saindo inteiro e com outro item dele ficando:
  - com o código de antes, medido em 390x844, o texto e o Entendi ficavam embaixo do fundo do carrinho, e tocar em Entendi não funcionava;
  - agora os dois ficam à vista nos oito casos, a faixa do pedido também quando ele segue na mão, e o Entendi tira a frase;
  - o segundo toque na lixeira, 150 ms depois do primeiro: sem a guarda, em 390x844, o pedido ia de 1 para 2 itens, com uma Água; com ela, a 60, 150 e 250 ms, nada muda em nenhum dos oito casos;
  - o caminho inteiro da sonda do revisor: tirada a linha do cliente, a frase é lida, e a comanda recebe só o Chope da pessoa, com o pedido na lista e a frase ainda certa. A janela de lançar recebe os
    toques assim que abre, por cima do fundo do carrinho que sai.
- **Segurança**: nada a corrigir. O ajuste não toca em rede, banco nem dado guardado no aparelho. O nome do item e o da mesa entram na frase como texto (React).
- `npm run lint` sem erro e sem aviso; `npm test` com 883 arquivos e 14907 testes, verde; `npm run build` limpo. Sem migration, sem banco e sem cenário.
