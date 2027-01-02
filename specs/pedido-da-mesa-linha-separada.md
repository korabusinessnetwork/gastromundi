# Rodada 340, o que a equipe soma no pedido da mesa vai em linha separada, sem a observação do cliente

## 1. Escopo
O cliente manda pelo QR Code um Chope "sem gelo". O garçom, ou o caixa, toca em Chope para somar mais um, e os dois iam para a cozinha com "sem
gelo" (TD115, primeira parte). O que muda, igual no celular do garçom e na Frente de Caixa:

- **A linha que veio do pedido da mesa é sempre o que o cliente mandou.** O toque no cardápio no mesmo item cria, ou soma, uma linha da pessoa, sem a
  marca do pedido e sem a observação dele.
- **O botão de mais da linha do pedido** faz o mesmo, e a tela diz para onde o item foi, na própria linha tocada: "Pedido da mesa. Você pôs mais 1 em
  outra linha, sem esta observação.". O de menos e a lixeira continuam tirando do pedido.
- **A linha do pedido diz que é dele**, com o ícone da faixa do pedido e "Pedido da mesa".
- **As duas linhas não se juntam onde alguém lê ou escolhe**: ao gravar na comanda, no papel da cozinha, ao transferir para outra comanda e, desde o ajuste 2 (seção 12), na tela de
  finalizar. Só a conta impressa e o comprovante continuam somando o mesmo produto numa linha, como sempre: ali ninguém escolhe nada. Desde a rodada 344, o mesmo produto com a mesma escolha.
- **Depois de lançadas, dá para ver qual é qual** (ajuste 2): a observação, a escolha e a marca "Pedido da mesa" aparecem na folha da comanda do celular, na comanda aberta na Frente de Caixa,
  na janela Transferir itens e nas janelas de tirar um item.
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
  texto dele, quando ele aparece e onde é lido no celular mudaram no ajuste 1 (seção 11); a conta por trás dele, a saída que ele diz e quando ele sai da tela, no ajuste 2 (seção 12).
- **O aviso de que o pedido saiu diz "e o que você pôs a mais ficou" sempre que algo fica.** A conta de antes só via o que tinha sido somado na linha do pedido:
  com uma Água da pessoa no carrinho, em linha própria, a Água ficava e o aviso não dizia. Como cada linha tem um dono, a conta virou "o que sobra sem a marca".
- **A linha somada pela versão antiga não chega à nova, então não há conta para ela.** O carrinho da Frente de Caixa vive só na memória da página. O do celular vai
  para o aparelho sem os itens do pedido da mesa (`itensParaGuardar`), e a linha somada tinha a marca, então também não ia. A versão nova só entra recarregando a
  página (`atualizacaoDoApp.js`): enquanto ela não recarrega, vale o código antigo inteiro, com a conta dele.
- **As junções usam a mesma regra.** A transferência entre comandas junta linhas do mesmo item: as duas viravam uma, com a observação valendo para as duas, ou a
  do cliente sumia dentro da que já estava no destino, com a observação e a marca. Passou a usar `mesmaLinha`. As da espera e do carrinho guardado também, embora
  o pedido da mesa não chegue a elas hoje. Ao gravar, no papel e na tela da cozinha nada junta linhas, e isso ficou provado. A da tela de finalizar escapou da construção, e a revisão a
  achou: é o ponto 1 da seção 12.
- **O rascunho de "Obs." na Frente de Caixa passou a ser do item, e não da posição dele.** A linha nova entra no meio da lista. Com o campo aberto na Coca, o
  "alergia a limão" que estava sendo escrito passaria para o item de cima.
- **O que nasce do "+" é conferido no celular como a linha do pedido.** Desde a 316 o celular confere cada item com as escolhas lidas quando a tela abriu, e o do
  pedido da mesa só com os produtos, porque as escolhas dele foram lidas depois. A linha criada pelo "+" tem as mesmas escolhas: conferida como as outras, o combo
  cadastrado durante o turno "não estaria mais à venda" logo depois de o cliente pedir, e o acréscimo voltaria ao preço velho. A marca `escolhasDeAgora` diz
  isso, é só da tela e não vai para a comanda. Vale para todo item que nasce do "+", também o produto simples (ajuste 2). O aviso da cozinha vale para as duas.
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
- os do ajuste 2 estão na seção 12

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
    nascia atrás do carrinho aberto. Prova: critérios 22 a 27 (seção 11) e 32 a 36 (seção 12).
14. O item que acabou trava as duas linhas, só a do pedido manda avisar a mesa, cada uma sai com o seu toque, e o aviso diz o nome uma vez, com o total. Prova: "a cozinha avisa que
    acabou..." (celular); "ao tirar as duas linhas do mesmo item..." (`pedidoConferido.test.js`).
15. A frase da 316 continua certa: quem limpa, põe o pedido de novo e acrescenta o seu leva os dois, cada um na sua linha. Prova: "com o que o garçom acrescentou, diz para pôr de
    novo..." (celular).
16. No celular, o que nasce do "+" não trava nem muda de preço pelas escolhas velhas da tela, trava pelo aviso da cozinha, e a marca disso não vai para a comanda. **Completado no ajuste 2**:
    valia só para o item com escolha ou combo, e o produto simples cuja escolha saiu do cadastro travava o pedido inteiro. Prova: "nem o que o garçom põe pelo mais dessas linhas..." e "nem o do
    produto simples que perdeu a escolha obrigatória..." (celular); "o mais da linha do pedido..." e "o que nasce do mais é conferido..." (regra).
17. Recarregado o celular, a linha do garçom volta sozinha, sem a observação do cliente, e o pedido continua na lista. Prova: "o que o garçom acrescentou está em linha dele..."
    (`MobilePage.pedidoDaMesaRecarregar.test.jsx`).
18. A observação que está sendo escrita num item continua nele quando a linha nova entra. Prova: "a observação que está sendo escrita..." (caixa).
19. A lista da Frente de Caixa não volta ao começo do pedido quando a pessoa acrescenta. Prova: "a lista desce até o pedido quando ele entra..." (caixa).
20. Os dois manuais dizem a regra, a marca, e como levar a observação se o item acrescentado também precisa; e, desde o ajuste 2, que a tela avisa quando o do cliente sai, e que se confira a
    observação e a marca antes de excluir ou transferir. Prova: `pedidoDaMesa.test.js` dos manuais; `manuaisRotulosGuard` verde.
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
- ~~**No celular não há onde escrever observação.** Quem precisa somar mais um "sem gelo" pede ao cliente para mandar outro pedido, ou ao caixa para lançar com "Obs.". Antes o "+" servia para
  isso, por acaso. O manual diz o caminho; um campo de observação no celular é decisão do dono.~~
  **Fechado na rodada 343**, por decisão do dono de 2026-12-30: o carrinho do celular tem o "Obs." do computador, e a frase dos critérios 34 a 36 passou a mandar escrever nele, com e sem internet (`specs/observacao-no-celular.md`).
- **A transferência entre comandas ainda junta linhas da pessoa com observações diferentes**: o Pão "sem glúten" escrito no caixa, transferido para uma comanda que já tem Pão, perde a
  observação. É anterior à rodada e é da observação da própria pessoa, fora do pedido. Vale uma rodada, porque pode ser alergia.
  **Resolvido na rodada 342** (TD118): a transferência só junta linhas com as mesmas observações e o mesmo preço, por uma regra só, com a do banco (`specs/transferir-itens-pelo-celular.md`).
- **Na janela de remover vários da Frente de Caixa**, se o pedido da mesa sai do carrinho sozinho com ela aberta, a posição do item pode mudar embaixo dela. É anterior à rodada.
- **O garçom monta pela grade, por conta própria, o que acabou no pedido da mesa** (rodada 316): continua como lá.
- **Para a integração**: ver "Para o integrador", na seção 12.
- Os do ajuste 2 estão na seção 12.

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
    fundo do carrinho passou a segurar o toque nos 300 ms em que a folha sai da tela. Vale para todo fechamento do carrinho, também com menos movimento pedido no aparelho. O ajuste 2
    aumentou o tempo quando quem fecha é a tela.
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
  - ainda vai outro item dele: "Você tirou Chope do pedido da Mesa 5. O que você pôs a mais entrou sem a observação do cliente." (o ajuste 2 pôs a saída no fim dela).

  A segunda dá lugar à primeira se o resto também sai: as duas têm o mesmo assunto, e a tela mostra só a última.

### Critérios novos
22. No celular, a frase que espera a pessoa nunca nasce atrás do carrinho nem da janela de lançar: eles fecham, o texto e o Entendi ficam à vista, e o Entendi responde ao toque. Prova: "o carrinho
    fecha para a frase no alto ser lida..." e as outras de "a linha do cliente sai, e a do garçom fica" (celular), que cobram as folhas fechadas; medido no Chrome. **Corrigido no segundo ajuste**: não valia
    quando a frase vinha do Tirar do pedido, porque o aviso verde a cobria por uns 10 segundos, nem sem internet, com o botão do Wi-Fi do caixa por cima (critérios 39 e 40, seção 13).
23. O segundo toque do mesmo gesto na lixeira não põe nem tira nada. **O ajuste 2 estendeu**: até 600 ms, em qualquer lixeira (critérios 37 e 38). Prova: "o fundo do carrinho segura o toque..." (`lancamento.toque.test.js`); medido no Chrome.
24. O aviso vem em qualquer ordem em que a pessoa tire os itens, também quando o último sai pela faixa sem nunca ter entrado no carrinho, e com outra escolha do mesmo produto. Prova: "com dois itens no
    pedido..." (caixa e celular); "e também quando o que sai por último..." e "quem montou pela grade..." (caixa); "o que faltava escolher sai por último..." (celular); "o que a tela diz quando o item do
    pedido sai e o da pessoa fica..." (`pedidoDaMesa.test.js`). **Completado no ajuste 2**: faltavam o Tirar do pedido e a ordem inversa (critérios 34 e 35).
25. Com outro item do pedido ficando, no carrinho ou por escolher, o aviso só vem se a observação do cliente saiu com o item dele e o da pessoa não a tem; o pedido segue na mão e vai com a marca. Prova:
    "com outro item dele ficando..." (caixa); "com outro item do pedido ficando..." (celular); "com outro item do pedido no carrinho..." e "com outro por escolher..." (`pedidoDaMesa.test.js`).
26. Tirar a linha da pessoa, tirar só uma parte da do cliente, ou tirar a do cliente sem ficar nada parecido não avisa nada. Prova: "tirar a da pessoa, só uma parte..." (caixa); "nada parecido
    ficou..." (`pedidoDaMesa.test.js`).
27. A frase continua certa depois de limpar o carrinho e depois de lançar, e sai quando o pedido é posto na comanda de novo e, desde o ajuste 2, quando ele sai da lista (critério 32). Prova: "o carrinho fecha..." e
    "com dois itens no pedido..." (celular).

### Testes que mudaram
São desta mesma rodada, e o ajuste mudou o que eles cobravam:
- "tirada a linha do cliente..." (caixa e celular) ganhou a frase nova. No celular virou "o carrinho fecha para a frase no alto ser lida...", e cobra as folhas fechadas.
- "tirar a da pessoa, ou a do cliente com outro item dele ficando, não avisa nada" (caixa) fixava o silêncio na ordem errada. Virou "com dois itens no pedido, o aviso vem em qualquer ordem..." e "com
  outro item dele ficando...". O que continua sem aviso está em "tirar a da pessoa, só uma parte...".
- "nem com outro item dele por escolher..." (caixa) usava um Chope "sem gelo", que agora avisa. Virou "e também quando o que sai por último é o que faltava escolher...", com o Chope sem observação, e
  continua cobrando o silêncio enquanto o Refri não sai.

### Resíduos
- **O celular fecha o carrinho também quando a pessoa tirou o do cliente de propósito.** É um toque a mais para voltar, só quando fica algo parecido, que é quando o carrinho engana.
- ~~O aviso verde comum do alto cobre a frase por alguns segundos, se os dois vêm juntos.~~ Fechado no segundo ajuste (seção 13): escondida, a frase era fechada sem ninguém ler.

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

## 12. Ajuste da revisão (ajuste 2, 2026-12-30)
A rodada foi aprovada com oito pontos. Os sete de código foram conferidos nele e procedem; o oitavo é este spec. Nenhum foi recusado. Em dois a correção foi mais longe do que o pedido, e em um o
número é outro: está dito em cada um.

- **1. Na tela de finalizar, as duas linhas voltavam a ser uma, e "tirar 1" cancelava sempre a do cliente.** O resumo juntava por nome e preço, e o cancelamento andava na ordem da lista. Quem
  tirava o Chope que o garçom pôs a mais cancelava o do cliente, com a alergia, e ficava ativo o que não a tinha. Agora só se juntam as linhas do mesmo dono e com as mesmas observações, em qualquer
  ordem. A regra é uma, `mesmoNoResumo` em `itensDaConta.js`, e serve à lista e ao cancelamento. A janela de remover repete qual das duas sai.
  - **Dono é o cliente ou a equipe**, e não o número do pedido: a mesma Coca de dois pedidos da mesma mesa continua numa linha, porque tirar uma ou outra dá no mesmo.
  - **Vale também sem pedido da mesa.** Dois Chopes da própria pessoa, um "sem gelo" e outro não, eram uma linha com "sem gelo" nos dois. Agora são duas. O segundo ajuste (seção 13) fez o mesmo com a escolha.
  - **O que se cobra não mudou.** O total, o desconto, a taxa e a divisão saem da soma das linhas, que é a mesma. A venda gravada, a nota fiscal e a baixa do estoque nunca leram esta lista: a
    venda leva as linhas da comanda, o que o teste prova, e a nota e o estoque leem dela.
  - **A conta impressa e o comprovante também não mudaram, nem no papel.** Eles usavam a lista da tela, e agora têm a sua, `itensDoPapel`, igual byte a byte à de antes. O papel não segue a tela de
    propósito: nele ninguém escolhe nada, e "1 Coca" em duas linhas iguais pareceria cobrança em dobro para o cliente.
  - A conta de antes escrevia na memória da comanda: juntando duas linhas, a observação da segunda entrava na lista da primeira. A nova não mexe no que recebe.
- **2. Depois de lançar, as duas linhas eram idênticas** na folha da comanda do celular, na janela Excluir item e na janela Transferir itens. Agora as três mostram a observação, a escolha e a marca
  "Pedido da mesa", no formato do carrinho de cada tela. Na Frente de Caixa, a comanda aberta já mostrava a observação e a escolha, e ganhou a marca; a janela de cancelar item só dizia o nome, e
  diz agora o mesmo que a linha.
  - **A escolha entrou junto**, e não estava no pedido: sem ela, o Refri de Coca e o de Fanta continuariam iguais na folha, na Transferir e na janela de cancelar. O dado e o formato já existiam.
- **3. O produto simples que perdeu a escolha obrigatória no cadastro travava o pedido inteiro.** A marca `escolhasDeAgora` passou a valer para tudo o que nasce de uma linha do pedido.
- **4. "Continua na lista" ficava na tela depois de deixar de ser verdade.** Quem lê e não acha o pedido digita tudo à mão, e ele vai em dobro. A frase agora sai quando a pessoa toca em Não vou
  lançar e dá certo, quando o pedido sai da lista por outro aparelho, e quando a marca dele aparece numa comanda da tela. Na Frente de Caixa o aviso fixo continua na tela quando a pessoa vai a outra
  parte do sistema: se o pedido foi lançado enquanto isso, ele sai quando ela volta.
  - Vale para as frases que mandam procurar o pedido. A que diz "já está na Comanda 12" só é dita porque ele saiu da lista, e fica até a pessoa ler.
- **5 e 7. A conta deixou de depender do toque.** Ela era chamada em cada caminho por onde o item sai: faltava o Tirar do pedido, do item que acabou, e faltava a ordem inversa, em que a pessoa
  tira o do cliente e só depois toca no mesmo produto. Em vez de chamá-la em mais dois lugares, `avisoDoQueFicou` virou uma conta sobre **o que veio no pedido e o que há no carrinho agora**, sem
  estado novo, e a frase aparece quando ela passa a dizer algo. Qualquer ordem e qualquer caminho dão a mesma resposta, também os que alguém criar depois.
  - **A frase diz a saída.** No celular, com as palavras da rodada 316: "Para levá-la, limpe o carrinho, toque em Ver pedido na aba Comandas e ponha de novo o que você tiver acrescentado.", e com a espera
    pela internet quando ela caiu. Na Frente de Caixa: "Para levá-la, escreva “sem gelo” em Obs. de Chope." A observação vai escrita porque saiu da tela com a linha do cliente, e ninguém escreve
    de memória uma alergia.
  - Escrita a observação, o aviso sai sozinho. Saindo dois itens com observação, a frase diz os dois.
  - **O item da pessoa que não pode mais ir não conta** (acabou, e está travado): ele não vai para a cozinha com nem sem observação, e a saída da frase nem existiria.
- **6. O segundo toque.** São duas guardas:
  - **A frase segura a página inteira por 600 ms**, e não só o Entendi por uns 400. Ela nasce no alto e empurra tudo para baixo: na ordem inversa, que este ajuste passou a avisar, o segundo toque em
    Chope caía em outro produto e punha um Chá no pedido (medido em 390x844 e 412x915, sem a guarda). Os 600 ms cobrem o intervalo que a revisão mediu no outro gesto, porque o dedo é o mesmo. O teclado e
    o leitor de tela acionam o Entendi na hora.
  - **O fundo do carrinho segura 700 ms quando quem fecha é a tela**, também no Tirar do pedido. No fechamento que a pessoa pediu continuam os 300 ms da animação.
  - Com a saída, a frase ficou mais longa, e espremida ao lado do Entendi ocupava o dobro de linhas e empurrava a barra do carrinho para fora da tela em 360x640. O botão desceu para baixo dela: são 6
    linhas, e a barra fica à vista.
- **8. Este spec**: a frase das linhas que não se juntam, os critérios 13, 16, 20, 23, 24 e 27, os trechos das seções 3, 8 e 11 que o ajuste mudou, e "Para o integrador", abaixo.

### Arquivos
- `src/features/comandas/regras/itensDaConta.js` e o teste (novos); `cancelamentoNaComanda.js`; `linhaDoCarrinho.js`; `pedidoConferido.js` (só exporta o que a frase reusa)
- `src/features/pdv/hooks/useCheckout.js` e `usePdv.js`; `regras/composicaoDoItem.js` e o teste (novos, tirados do `CartPanel`; no segundo ajuste, em `src/features/comandas/regras/`); `desktop/DetalhesDoItem.jsx` e `.css` (novos), usados em `CartPanel.jsx`,
  `pdv/ModalTransferirItens.jsx` e `checkout/PopupRemocao.jsx`; `checkout/ResumoPedido.jsx`; `PDVView.duasLinhas.test.jsx` (novo)
- `src/pages/mobile/sheets/comanda/DetalhesNaComanda.jsx` e `.css` (novos) e `DetalheComandaSheet.jsx`; `sheets/lancamento/CarrinhoSheet.jsx` e `lancamento.css`; `hooks/useMobilePage.js`; `MobilePage.jsx`
- `src/features/qrNaMesa/regras/pedidoDaMesa.js`; `hooks/usePedidoDaMesa.js`, `usePdvComPedidoDaMesa.js` e `useCelularComPedidoDaMesa.js`; `componentes/AvisoPorLer.jsx`, `.css` e o teste (novo),
  `PedidoDaMesa.jsx` e `MarcaDoPedidoDaMesa.jsx`
- `src/features/manuais/conteudo/vendas.js` e `celular.js`

### Critérios novos
"Conta" é `itensDaConta.test.js`; "duas linhas", `PDVView.duasLinhas.test.jsx`; "excluir", `MobilePage.excluirItem.test.jsx`; os outros nomes são os da seção 5.

28. Na tela de finalizar, a do cliente e a da pessoa são duas linhas, só a dele com a observação e a marca, e o número de itens é o de antes. O que é igual continua numa linha. Prova: "são duas linhas..."
    (duas linhas); "itensDoResumo..." (conta).
29. Tirar a da pessoa deixa ativa a do cliente, com a observação, e o contrário também; a janela diz qual é, e o cancelamento nunca passa do grupo tocado. Prova: "tirar a da pessoa..." e "tirar a do
    cliente..." (duas linhas); "tirar um item da conta" (conta).
30. O total, a conta impressa, a venda gravada, e com ela a nota e o estoque, são os de antes. Prova: "a conta impressa, o total e a venda gravada..." (duas linhas), que já passava com o código antigo;
    "o que é cobrado e o papel do cliente não mudam" (conta), contra a conta antiga copiada no teste. **Mudou na rodada 344**: na conta impressa, cada sabor sai na sua linha. O resto vale, e o papel de item sem escolha é o de antes.
31. Depois de lançadas, as duas linhas se distinguem pela observação, pela escolha e pela marca na folha do celular e na janela Excluir item, na comanda aberta e na janela de cancelar da Frente de Caixa,
    e na Transferir itens. Prova: "as duas linhas do mesmo item se distinguem..." (excluir); "na comanda aberta..." e "na janela Transferir itens" (duas linhas).
32. A frase que manda procurar o pedido na lista sai quando ele é recusado por esta pessoa, recusado ou lançado por outro aparelho, e lançado daqui; pego por outro e ainda por lançar, ela fica, e
    recusa que o banco não aceitou também. Prova: "a frase sai quando o pedido sai da lista" e "com outro item do pedido ficando..." (celular); "o aviso sai quando o pedido sai da lista" (caixa).
33. A frase que diz onde o pedido foi parar não sai com ele, e toma o lugar da outra. Prova: "já lançado por outro, que o tempo real conta..." e "e se outro aparelho lança enquanto ela está na tela..."
    (celular); "o que diz que o lançamento parou..." (caixa).
34. O aviso vem quando o último item do pedido sai pelo Tirar do pedido. Se o que acabou é o próprio item, e as duas linhas travaram, a tela não fala da observação. Prova: "o último sai pelo Tirar do
    pedido..." e "o que acabou é o próprio item..." (celular).
35. Tirada a linha do cliente e só depois tocado o mesmo produto, com outro item do pedido no carrinho, o aviso da observação vem, uma vez. Prova: "na ordem inversa também..." (celular); "tirada a do
    cliente, e só depois..." (caixa).
36. O aviso da observação diz a saída que a tela tem, e ela funciona. Prova: os do 35, que a seguem até o fim; "onde há campo de observação..." e "sem internet..." (`pedidoDaMesa.test.js`); "sem
    internet, a saída manda esperar..." (celular).
37. A frase que acaba de aparecer segura o toque na página inteira por 600 ms, e o teclado e o leitor de tela acionam o Entendi na hora. Prova: `AvisoPorLer.test.jsx`; medido no Chrome.
38. O carrinho que a tela fechou segura o toque por 700 ms, e o que a pessoa fechou, pelos 300 de antes. Prova: `lancamento.toque.test.js`; "o carrinho que a tela fechou..." (celular); "tirado o último
    item do pedido..." (`useMobilePage.acabouComPedidoAberto.test.jsx`); medido no Chrome.

### Testes que mudaram
- `avisoDoQueFicou` passou a receber o carrinho, e não o item tirado: os casos dela em `pedidoDaMesa.test.js` foram reescritos com as mesmas respostas, menos a frase, que ganhou a saída. O caso "o item
  tirado é da própria pessoa..." perdeu o sentido (não há mais item tirado na conta), e o que ele guardava está em "tirar a da pessoa, só uma parte..." (caixa).
- As frases esperadas em "quem montou pela grade..." e "com outro item dele ficando..." (caixa) e em "com outro item do pedido ficando..." (celular) ganharam a saída.
- O guarda do fundo do carrinho (`lancamento.toque.test.js`) lê a espera de uma variável, e cobra os dois valores.

### Para o integrador
Em `docs/03_REGRAS_DE_NEGOCIO/PDV.md`, o item "Do carrinho sai só o que veio do pedido" diz que "o que ela soma entra na mesma linha, como em qualquer item com observação". O texto novo:

> - **O que a pessoa soma vai em outra linha, sem a observação do cliente.** Vale no celular do garçom e na Frente de Caixa, pela grade ou pelo "+" (decisão do dono de 2026-12-30). A linha do cliente
>   nunca passa do que ele pediu, tem a marca "Pedido da mesa", e as duas continuam separadas na comanda, na cozinha, na transferência e na tela de finalizar. Na conta impressa o mesmo produto sai
>   numa linha só.
> - **Do carrinho sai só o que veio do pedido.** O que a pessoa pôs a mais fica, e o aviso diz isso.
> - **A tela avisa quando o carrinho engana.** Tirado o item do cliente com um parecido da pessoa ficando, em qualquer ordem: se o pedido saiu inteiro, que ele continua na lista; se ainda vai outro
>   item dele, que o da pessoa está sem a observação, e como levá-la. O aviso sai sozinho quando o pedido é lançado ou recusado.

Também: as notas de atualização, e a TD115 com a primeira parte feita.

### Resíduos
- ~~A tela de finalizar continua juntando escolhas diferentes do mesmo preço.~~ Fechado no segundo ajuste (seção 13). Este ajuste tinha piorado o caso sem dizer: a janela de remover passou a mostrar o sabor do
  primeiro como se fosse o das duas unidades. Fica só a conta impressa, que está nos resíduos de lá.
- **Tirado o pedido inteiro, e só depois tocado o mesmo produto**: nada avisa, porque o pedido já não está na mão de ninguém, e saber exigiria guardar o que ele tinha. Ele está à vista na aba Comandas e na
  faixa das mesas.
- ~~"O lançamento parou... O pedido da Mesa 5 continua na lista. O que você pôs a mais também não foi lançado: ponha de novo." fica até a pessoa ler, mesmo que outro lance o pedido.~~ Fechado no segundo ajuste
  (seção 13): são duas frases, e a da lista sai com o pedido.
- **Pedido recusado por outro aparelho com a pessoa em outra parte do computador**: o aviso fixo só sai quando ela toca em Entendi. O lançado, que é o que vai em dobro, sai quando ela volta.
- **A frase da observação sai quando o lançamento daqui começa a gravar.** Se a gravação falha, ela não volta, e os itens continuam no carrinho. A pessoa já passou por ela para chegar ao botão.
- ~~O aviso verde comum cobre a frase por até 10 segundos quando os dois vêm do Tirar do pedido.~~ Fechado no segundo ajuste (seção 13). O que estava escrito aqui não dizia o principal: o Entendi ficava à
  mostra nesse tempo.
- Os 300 ms do fechamento que a pessoa pediu continuam curtos para dois toques em sequência no X do carrinho. É outro gesto, e não foi pedido.

### Resultado da verificação
11 de 11 critérios novos em sim, e o 13, o 16, o 20, o 23, o 24 e o 27 completados.

- **58 testes novos**: 13 da conta e 2 da composição do item, 1 da linha do carrinho, 6 da regra do aviso, 4 da frase que segura o toque, 1 da folha de estilo, 7 das duas linhas na Frente de Caixa, 6 do pedido
  da mesa nela, 11 do celular, 2 da folha da comanda e 5 dos manuais.
- **Rodados contra o código de antes do ajuste**: 53 falham, 15 deles porque o arquivo da regra não existia, e os da regra do aviso porque ela recebia outra coisa. Os das telas falham pelo defeito: uma linha só na
  conta, o cancelamento do item errado, as linhas sem observação, o Lançar pedido travado, a frase que não vem ou que não sai, um segundo toque sem guarda. Os 5 que já passavam ficam como guarda: a conta impressa e a venda
  gravada iguais, o item que acabou, a parte do item, o da pessoa que não pode ir, e a frase do lançamento que parou. Dos testes de antes, 5 mudaram e também falham no código antigo.
- **37 mutações** do código do ajuste, uma por vez, com o código restaurado e conferido. 33 pegas de primeira. As 4 que sobraram ganharam teste e são pegas: outra linha do pedido, do mesmo produto, sem a observação
  que saiu; o item que ainda espera a escolha; a volta de outra tela com o pedido ainda na lista; e a frase do lançamento que parou, que saía com o pedido.
- **Medido no Chrome**, com a `MobilePage`, a Frente de Caixa e o CSS reais e toque de verdade, o segundo toque a 60, 150, 290, 400, 500 e 600 ms do primeiro, em 390x844 e 412x915:

  | Gesto | Antes do ajuste | Agora |
  |---|---|---|
  | Lixeira de um item e, em seguida, onde estava a de outro | até 290 ms nada; de 400 a 600 ms, um Vinho no pedido (412x915) ou a folha de escolhas do Refri aberta (390x844) | o toque cai no fundo do carrinho, e nada muda |
  | Duas vezes na lixeira da faixa | em 412x915, a frase some em todos os intervalos medidos; em 390x844 o toque cai no vazio | o toque é segurado, e a frase fica |
  | Duas vezes no mesmo produto da grade, na ordem inversa | a frase não existia; com ela e sem a guarda, um Chá no pedido, nas duas telas | o toque é segurado, e nada muda |

  Repetido em 430x932 e com menos movimento pedido no aparelho, com o mesmo resultado. A 900 ms o toque passa, nas duas telas: ninguém fica preso. O Enter no Entendi tira a frase. Conferidas por imagem as três
  janelas, a comanda aberta e a tela de finalizar em 1366x657, e a folha, a janela de excluir e as frases em 390x844 e 360x640.
- **Segurança** (skills `security-review` e `security-audit`, no modo guia, só do que mudou): nada a corrigir. O que foi olhado com mais atenção:
  - **conta cobrada a mais ou a menos**: a soma é feita sobre as mesmas linhas, o cancelamento nunca sai do grupo tocado nem passa dele, e continua sendo o banco que confere a senha e a linha; a venda gravada não lê a lista
    da tela;
  - **item em dobro**: a frase que mandava procurar um pedido que já não estava na lista, e o segundo toque;
  - **observação trocada**: a de uma linha não entra mais na outra nem na memória, e a que saiu com o cliente é dita em qualquer ordem.

  A observação do cliente aparece em mais telas e no aviso da Frente de Caixa, sempre como texto (React), com os 120 caracteres que o pedido já aceita. O que ficou fora do gancho guarda só o número interno do pedido. Nenhuma
  chamada de rede, tabela, função do banco nem dado guardado no aparelho mudou.
- `npm run lint` sem erro e sem aviso; `npm test` com 887 arquivos e 15064 testes, verde; `npm run build` limpo. Sem migration, sem banco e sem cenário.

## 13. Segundo ajuste da revisão (2026-12-30)
Um ponto obrigatório e três menores. Os quatro foram conferidos no código, o obrigatório também no Chrome, e procedem. Em um dos menores a correção é outra, e está dito por quê.

- **Obrigatório, o aviso verde cobria a frase que espera a pessoa.** Os dois nasciam no mesmo lugar do alto do celular. No Tirar do pedido, o verde ficava por cima da frase por 10 segundos, com o Entendi à
  mostra embaixo dele, como se fosse o botão dele: a pessoa tocava, a frase da alergia sumia sem ser lida, e o Refri que ela já tinha trocado pela grade ia sem a observação.
  - **Agora o verde começa onde a frase acaba**, qualquer que seja a altura dela. Os dois moram no mesmo lugar da página, `.mobile-page__alto`, a frase primeiro. Vale para todo aviso verde, em qualquer aba, e não
    só para o do Tirar do pedido. Sem frase, o verde fica onde sempre ficou. Lida a frase, ele sobe, e é o mesmo elemento: o leitor de tela não o lê duas vezes.
  - **Descartado apagar o verde e levar para a frase o que só ele dizia**: resolveria este caminho, e o próximo aviso verde, de outra mesa que chama, cobriria a frase do mesmo jeito.
  - A frase saiu de dentro da área que rola. Nas outras abas a lista passava por baixo dela; agora começa depois dela.
  - **O mesmo defeito, achado ao medir: o botão "Sem internet, lançar pelo Wi-Fi do caixa"** flutua no alto até a internet voltar, e tapava a primeira linha da frase, que nessa hora manda esperar por ela. Ele agora
    aparece depois do Entendi. Descer a frase para baixo dele foi medido e descartado: em 360x640 a barra do carrinho saía da tela. O manual do celular diz isso.
- **Menor, a janela Remover item dizia o sabor da primeira unidade para as duas.** Feito o conserto completo: a escolha, e o que vem no combo, entraram na regra de quais linhas são uma só (`mesmoNoResumo`), e a lista da
  tela de finalizar mostra o que vai em cada uma. O Refri de Coca e o de Fanta são duas linhas, e tirar a Fanta cancela a Fanta; antes, cancelava a Coca. Só ficam juntas as linhas que a tela mostraria iguais.
  - **O papel, o total, a venda, a nota e o estoque não mudaram.** A conta impressa continua por nome e preço.
  - `composicaoDoItem.js` foi de `pdv/regras` para `comandas/regras`: a regra da conta passou a usá-lo, e comandas não depende da Frente de Caixa.
- **Menor, o aviso não saía se a observação fosse escrita com outra letra.** "Sem gelo", como o teclado do tablet começa, agora vale como "sem gelo", também com espaço nas pontas, no aviso e na frase da linha. O que vai para a
  cozinha é o que a pessoa escreveu. Escrever só uma parte ("gelo") não basta.
- **Menor, "continua na lista" ficava na tela com o pedido já lançado por outro.** O pedido era trocar a frase por outra quando ele saísse da lista. **São duas frases desde o começo**: "O lançamento parou, porque você saiu
  da comanda antes de ele terminar. O que você pôs a mais não foi lançado: ponha de novo." e "O pedido da Mesa 5 também não foi lançado, e continua na lista.". A segunda sai com o pedido, e fica na tela a primeira, com as
  palavras que a revisão pediu. Trocar traria de volta uma frase que a pessoa já leu: o aviso fixo da Frente de Caixa não conta a ninguém que ela tocou em Entendi, e, lendo "ponha de novo" outra vez, ela poria o item em dobro.
  - Posto o pedido na comanda de novo, saem as duas, como antes. Sem nada da pessoa, ou com o pedido já em outra comanda, continua uma frase só.

### Arquivos
- `src/pages/MobilePage.jsx`, `MobilePage.css` e `MobilePage.avisosDoAlto.test.js` (novo); `src/features/qrNaMesa/componentes/AvisoPorLer.css` e `PedidoDaMesa.jsx` (a frase é desenhada pela página). `Toast.jsx` e
  `Toast.css` não mudaram
- `src/features/comandas/regras/itensDaConta.js`, `composicaoDoItem.js` (mudou de pasta, com o teste) e `linhaDoCarrinho.js`; `src/features/pdv/desktop/checkout/ResumoPedido.jsx` e `CheckoutView.css`
- `src/features/qrNaMesa/hooks/usePedidoDaMesa.js`
- `src/features/manuais/conteudo/vendas.js` e `celular.js`

### Critérios novos
39. No celular, nenhum aviso verde fica por cima da frase que espera a pessoa, no Tirar do pedido, com outra mesa chamando ou em outra aba: ele começa abaixo do Entendi, some sozinho, e a frase fica. Prova: "o último sai
    pelo Tirar do pedido...", "trocado o sabor pela grade..." e "outra mesa chama com a frase na tela..." (celular); `MobilePage.avisosDoAlto.test.js`, que cobra o CSS, porque o jsdom não desenha; medido no Chrome.
40. Sem internet, o botão do Wi-Fi do caixa espera o Entendi, e a barra do carrinho não sai da tela. Prova: "sem internet, o botão do Wi-Fi do caixa espera..." (celular); medido no Chrome.
41. Na tela de finalizar, a mesma escolha é uma linha, em qualquer ordem, e outra escolha, ou outra receita do combo, é outra; cada linha e a janela dizem a sua, e o cancelamento é o da linha tocada. O papel não muda. Prova: "nem
    o mesmo produto com outra escolha...", "nem o combo cuja receita mudou...", "e a escolha tocada é a que sai..." e "no papel, dois sabores..." (conta); "dois sabores são duas linhas..." (duas linhas). **"O papel não muda" deixou de valer na rodada 344**, e o teste "no papel, dois sabores..." saiu com ela.
42. Escrita a observação do cliente, com qualquer letra maiúscula ou minúscula, o aviso sai; escrita só em parte, não. Prova: "tirada a do cliente, e só depois... escrita a observação..." (caixa, três grafias); "conta o que
    ela pôs a mais..." (regra).
43. Com o lançamento parado e algo da pessoa por pôr de novo, a frase da lista sai com o pedido, e a do que é dela fica até ela ler ou pôr o pedido de novo. Prova: "com o lançamento parado" (caixa); "com a conferência no ar..."
    e "com algo a mais, e o pedido já não é daqui..." (`usePdvComPedidoDaMesa.test.jsx`).

### Testes que mudaram
- "com a conferência no ar: lê que parou, e que o que pôs a mais não foi" (dois casos, `usePdvComPedidoDaMesa.test.jsx`) esperava a frase única, e espera as duas. A frase única com o pedido já em outra comanda, que ninguém cobrava,
  ganhou teste.
- "tirada a do cliente, e só depois tocado o mesmo produto..." (caixa) roda com três grafias da observação. "o último sai pelo Tirar do pedido..." (celular) cobra também o lugar do aviso verde.

### Para o integrador
O texto da seção 12 para `PDV.md` continua valendo, com um item a mais:

> - **Na tela de finalizar, só são uma linha os itens iguais em tudo**: produto, preço, escolha, observação e dono (o pedido da mesa ou a equipe). O Refri de Coca e o de Fanta são duas. Na conta impressa continuam por nome e preço.

### Resíduos
- ~~A conta impressa junta dois sabores do mesmo preço e só escreve o do primeiro.~~ Fechado na rodada 344, por decisão do dono de 2026-12-30: cada sabor sai na sua linha (`specs/conta-impressa-por-sabor.md`). O texto novo das duas
  frases sobre a conta impressa em `PDV.md` está lá, em "Para o integrador", e vale por cima dos daqui.
- **O aviso de falha na carga ainda pode cobrir a frase no celular.** Ele é fixo no alto da tela inteira e tapa a frase e o Entendi juntos, então ninguém fecha o que não leu. O de que a internet voltou deixava o
  Entendi à mostra: na integração ele passou a esperar o Entendi (`MobilePage.css`, com teste e medido em 360, 390 e 412 px), e o de que o acesso mudou passou a descer para baixo da frase (`AvisoAcessoMudado.jsx`).
- **Um aviso verde pode sair antes da hora se outro apareceu segundos antes**: o relógio do primeiro apaga o que estiver na tela. Visto no Chrome, com o "Não deu para guardar neste celular" logo antes do Tirar do pedido. É
  anterior à rodada, e não toca a frase que espera a pessoa. Vale uma rodada curta em `useMobilePage.js`.
- **Para o leitor de tela, as lixeiras de duas linhas do mesmo produto têm o mesmo nome** ("Remover Refri"). Quem vê a tela distingue pela linha, e a janela diz qual é antes de tirar.
- **Com a frase e o aviso verde juntos, o alto do celular fica cheio por até 10 segundos**, e o verde cobre o título e a busca, como já cobria. O toque continua passando por ele.

### Resultado da verificação
5 de 5 critérios novos em sim, e o 22 refeito.

- **21 testes novos**: 4 da conta, 1 das duas linhas na tela de finalizar, 6 do pedido da mesa na Frente de Caixa, 2 do gancho dela, 3 do celular, 3 do alto do celular e 2 dos manuais.
- **Rodados contra o código de antes deste ajuste**: 17 falham, pelo defeito, e também os 4 que mudaram ou ganharam mais uma cobrança. Os outros 4 já passavam e ficam como guarda: o papel com dois sabores, a frase única do lançamento que
  parou sem nada da pessoa, e a de quando o pedido já estava em outra comanda (duas saídas).
- **19 mutações** do código do ajuste, uma por vez, numa cópia. 18 pegas de primeira. A que sobrou (a frase única que não saía com o pedido) ganhou o teste "sem nada dela...", que a pega.
- **Medido no Chrome**, com a `MobilePage` e o CSS reais e toque de verdade, em 360x640, 390x844 e 412x915, os dois caminhos do Tirar do pedido (com alergia, e com o pedido saindo inteiro):

  | | Antes | Agora |
  |---|---|---|
  | Frase da alergia, 126 px de texto | 101 px cobertos, com o Entendi livre logo abaixo | nenhum; o verde começa 31 px abaixo do Entendi |
  | Frase do pedido que saiu, 63 px de texto | coberta inteira, com o Entendi em parte (em 360, inteiro) | nenhum |
  | Sem internet, com o botão do Wi-Fi do caixa (360 e 390) | o botão sobre a primeira linha, até a internet voltar | nenhum; ele volta com o Entendi |

  O verde continua por 10,4 segundos em 390x844, e a frase fica depois dele. Nas três telas a barra do carrinho continua à vista. Com a aba Comandas rolada, e outra mesa chamando, também (360 e 390). O segundo toque do mesmo gesto
  foi medido de novo, de 60 a 600 ms, em 390 e 412: continua segurado, e a 900 ms passa. Conferidas por imagem a lista e a janela de remover em 1366x657, e as duas frases do lançamento que parou em 1366 e 390.
- **Segurança**: lido o que mudou, sem nada a corrigir. O cancelamento segue do grupo tocado, que ficou mais estreito, e é o banco que confere a senha e a linha. Nenhuma chamada de rede, tabela, função do banco nem dado
  guardado no aparelho mudou. O que ficou fora do gancho continua sendo só o número interno do pedido.
- `npm run lint` sem erro e sem aviso; `npm test` com 888 arquivos e 15085 testes, verde; `npm run build` limpo. Sem migration, sem banco e sem cenário.
