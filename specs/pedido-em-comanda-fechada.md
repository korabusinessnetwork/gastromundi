# Rodada 348: o pedido lançado numa comanda que outro aparelho já fechou não some calado (TD121)

## 1. Escopo
A função `gravar_itens_comanda` devolve nulo, sem erro, quando a comanda não está mais em `pending`: foi paga, cancelada, ou esvaziada por transferência. O app lia a resposta sem erro como gravado, nos dois caminhos. Na hora, a tela dizia que lançou, o carrinho se esvaziava, e o item não estava em comanda nenhuma, nem no arquivo, nem na cozinha. No reenvio da fila sem internet, a operação saía da fila como enviada, e o pedido sumia.

O pedido da rodada, ponto por ponto:

1. **Na hora, com internet.** A gravação de itens que não acha a comanda vira erro com código próprio e frase humana, com o número da comanda e o que fazer. O pedido continua no carrinho, no celular e na Frente de Caixa, a espera guardada não é apagada, e a comanda fechada sai da lista da tela. A mudança que não é de itens (mesa, apelido, cliente, observação) também diz a verdade onde uma pessoa a pediu, sem aviso em gravação automática. Cuidado com quem chama `updatePending` por outros motivos e com `semFila`.
2. **No reenvio.** Antes de avisar, conferir se o pedido já tinha entrado: a gravação pode ter chegado ao banco com a resposta perdida, e a comanda ter sido paga depois. Os uids novos da operação são procurados no arquivo das comandas e na comanda aberta. Se estão lá, a operação está cumprida. Se não, fica guardada com motivo próprio, sem voltar ao banco a cada minuto, sem segurar as outras operações nem a releitura das comandas.
3. **O aviso**, no celular do garçom e no computador: qual comanda, os itens que faltaram (só os que este aparelho lançou, com a observação e as escolhas) e a hora. "Lançar de novo" abre uma comanda nova com o mesmo número, ou põe na que estiver aberta agora, dizendo qual das duas, e só então tira o guardado da fila. "Descartar", com confirmação. A cozinha recebe o item uma vez só. Nada é decidido sozinho. O aviso sobrevive a recarregar a página, só aparece para quem é do mesmo estabelecimento, não é tapado nem tapa os que já existem. Alvos de 44 px, 360 px de largura.
4. **A comanda nova aberta sem internet** que sobe depois de outra com o mesmo número continua como hoje. A operação guardada por uma versão antiga do app não quebra: se não dá para saber o que é novo, o aviso mostra a lista e diz que não sabe.
5. **O delivery** (a comanda espelho, `dlv_`) não entra em nada disto.
6. **Os outros caminhos** que gravam item em comanda e podem ter o mesmo silêncio: pedido da mesa lançado, Ponte, transferência da Frente de Caixa. Percorrer, corrigir o que estiver no território e escrever o resto como resíduo.
7. **Manuais:** a seção "Se a internet cair ou aparecer um aviso" do celular e a do caixa sem internet ganham o aviso novo.
8. **Este spec**, e a marca no resíduo 8 de `specs/transferir-itens-pelo-celular.md`.

Sem migration: o nulo do banco já diz tudo.

## 2. Fora de escopo
- O delivery, o fiscal, o Jarvas, o banco e os cenários.
- `src/pages/mobile/`, `MobilePage`, `CartPanel.jsx` e o pedido da mesa: a rodada 343 mexe neles agora. O celular não precisou de mudança (seção 11).
- Impedir que duas comandas abertas tenham o mesmo número. Continua como a D-09 deixou: conferido antes de abrir, sem trava no banco.
- O que a Frente de Caixa faz quando o tempo real avisa que a comanda fechou **antes** de a pessoa tocar em Lançar (resíduo 2).

## 3. Decisões

**Na hora**
- **O código do erro é `comanda_fechada`**, o mesmo que o provedor já devolve na comanda que devia uma transferência (rodada 342). O celular já mostra a frase desse código e guarda o carrinho e a espera, então ele ficou certo sem ser mexido.
- **O nulo não quer dizer sempre "fechada".** Com a mensalidade em atraso, o banco esconde a comanda aberta e responde o mesmo nulo. Antes de falar, o app confere a mensalidade e se a comanda está aberta. São duas leituras, só no caminho que falhou. Sem internet nessa hora, o pedido vai para a fila, como todo lançamento; e se o login do navegador mudou no meio, também, porque o de outro estabelecimento não enxerga a comanda.
- **A mudança de mesa e de cliente** passa a pedir ao banco quantas linhas mudou (`count: "exact"`, o jeito que o caixa já usa). Zero é a comanda que saiu. A frase não fala em pedido: "nada foi gravado nela". Gravação automática nenhuma passa por aqui: a trava de edição tem o caminho dela, e o reenvio da mesa mudada sem internet sai da fila sem aviso.
- **Na Frente de Caixa o pedido continua no carrinho, numa comanda nova com o mesmo número** que só existe na tela. O próximo "Lançar pedido" a abre, pelo caminho de sempre, que antes confere se outro aparelho já abriu uma com esse número. Se já abriu, o aviso diz de quem ela é antes de o pedido entrar nela (ajuste 1). Vão a mesa e o apelido; o cliente vinculado não, porque a conta nova pode ser de outra pessoa (a mesma decisão da rodada 342 na comanda que sobra). O aviso é fixo até o "Entendi", porque é a cozinha que não recebeu, e sai sozinho quando o pedido é lançado.

**A ordem dos pedidos de uma comanda (achado no caminho)**
- **Com pedido desta comanda ainda na fila, o seguinte não passa na frente dele.** Era assim: a comanda aberta sem internet, com a internet de volta e o reenvio por passar, recebia o próximo lançamento direto, o banco não a conhecia, respondia nulo, e o item sumia. Com o erro novo, a tela diria que ela "foi fechada em outro aparelho", o que é falso. Agora a fila dela sobe antes (`enviarPedidosDaComanda`, da rodada 342), e se não der, o novo vai atrás, na fila.
- **O mesmo ao cobrar e ao cancelar.** Cobrada na frente, a comanda sairia sem o pedido, que chegaria depois a uma comanda fechada e viraria um falso "não entrou", com o item já pago. Agora ele sobe antes, entra na conta do arquivo e aparece na cozinha.

**No reenvio**
- **O que a operação punha** são as linhas novas (uid que a tela não conhecia) e as unidades a mais de uma linha que já estava lá, que é como a Frente de Caixa junta itens iguais ao transferir. A linha antiga, sem uid, não é nova.
- **O que já tinha entrado:** o uid no arquivo da comanda, ativo ou cancelado, inteiro ou em parte; na lista do que saiu dela por transferência ou com uma conta paga (`itens_transferidos`); e em qualquer das cópias dela (a conta paga que levou só o que conhecia vai para o arquivo com um sufixo no id). A transferência da Frente de Caixa troca o uid e não deixa marca: ali quem diz é o instante do lançamento e o item, na comanda para onde foi, contado unidade por unidade (ajuste 1).
- **O que este aparelho fez depois conta.** Se atrás do pedido, na fila, há a conta cobrada aqui com ele dentro, ele foi pago. Se há a transferência que o levou para outra comanda, ele está lá. Nos dois casos não há o que avisar.
- **Na dúvida, nem perdido nem enviado.** Sem internet, com a mensalidade em atraso, com a comanda ainda aberta ou com o login de outro estabelecimento no navegador, a operação continua na fila, sem carimbo.
- **Quando ninguém consegue provar, a pessoa decide.** As unidades a mais não têm marca própria: se a cópia tem tantas quantas esta operação deixaria, elas podem ser dela ou de outro aparelho. O pedido fica guardado, e o aviso diz que não sabe. O erro ficou para o lado que não perde o item.

**O aviso e o "Lançar de novo"**
- **Um cartão por comanda**, com os pedidos dela e a hora de cada um: dois lançamentos na mesma comanda fechada se resolvem com um toque.
- **Lançar tem dois passos.** O primeiro toque lê o banco e diz o que vai acontecer: abrir a comanda de novo, ou pôr na que está aberta, com a mesa, o apelido, quantos itens, a hora e quem abriu. O número é do cartão de papel, e o cliente seguinte pode estar com ele. Só o segundo lança. Se a comanda mudou entre um e outro, a pergunta volta com a situação nova, sem gravar.
- **Só acrescenta.** Na comanda aberta, vão os itens que ela tem no banco mais os do pedido, pela mesma função de sempre, que mescla com o que outro aparelho lançar no mesmo instante. Nada sai nem baixa: a trava do garçom (rodada 342) não é tocada. A comanda em uso por outro aparelho espera, como no lançamento comum.
- **Não entra duas vezes.** O uid de cada linha é o mesmo em toda tentativa, e o que já está na comanda não vai de novo. O id da comanda que vai receber o pedido, a nova ou a que já está aberta, é escrito na fila antes de ir ao banco: se a página fechar depois de gravar e antes de tirar o guardado, a tentativa seguinte confere cada uma delas, aberta ou já paga (a que já estava aberta entrou no ajuste 1). Dois toques são um, e duas abas também.
- **A cozinha recebe uma vez.** O item leva a hora do lançamento de verdade. No computador que já mandou o papel quando o pedido foi feito (a Frente de Caixa imprime também sem internet), o papel não sai de novo.
- **O pedido que o cliente mandou pela mesa** pode ter sido lançado por outra pessoa, pela lista: antes de lançar, o banco é perguntado, e se ele já está numa comanda a tela diz qual.
- **Lançar precisa de internet e de caixa aberto**, e o botão parado diz por quê. Descartar pergunta antes, e também espera a internet: quem descartou e o que era ficam no Histórico de ações, que é do banco. Com o login de outro estabelecimento no navegador, nenhum dos dois acontece, e nada do pedido vai para o histórico dele.
- **É o mesmo aviso das vendas guardadas**, no mesmo canto, com o mesmo Recolher. O componente não serviu inteiro, porque o miolo dele é da venda (senha, cliente, total); as classes e o jeito, sim. Os quatro avisos do app que ficam no alto agora moram numa pilha, um embaixo do outro, e a pilha desce quando há no caminho o pedido novo do delivery, o "lançar pelo Wi-Fi do caixa" ou a frase do pedido da mesa.

## 4. Arquivos

| Arquivo | O que muda |
|---|---|
| `src/features/comandas/regras/pedidoQueNaoEntrou.js` (novo) | As contas: o que a operação punha, o que faltou, as frases da hora de lançar |
| `src/features/comandas/regras/avisoDoPedidoGuardado.js` (novo) | Os cartões e os textos do aviso |
| `src/features/comandas/dados/comandaQueSaiu.js` (novo) | Por que a gravação não achou a comanda, o rastro dela, e o que o reenvio faz |
| `src/features/comandas/regras/deQuemEAComanda.js` (ajuste 1) | De quem é uma comanda aberta, para a hora de lançar e para o aviso |
| `src/features/comandas/dados/comandaPorNumero.js` (ajuste 1) | A busca por número, que saiu de `comandas.js` sem mudar: `comandaQueSaiu.js` também precisa dela |
| `src/features/comandas/dados/comandas.js` | O nulo e o zero deixam de ser "gravado"; `reenviarMudancaDaComanda` |
| `src/features/comandas/regras/comandasDaFila.js` | A guardada não é aplicada sobre a cópia sem internet |
| `src/features/comandas/hooks/usePedidoGuardado.js` (novo) | Lançar de novo e descartar |
| `src/features/comandas/componentes/AvisoPedidosGuardados.jsx`, `.css`, `PedidoGuardado.jsx` (novos) | O aviso |
| `src/app/PilhaDeAvisos.jsx`, `.css`, `regras/topoDaPilha.js` (novos) | Os avisos do alto, um embaixo do outro |
| `src/app/CoordenacaoDaCarga.jsx`, `useDrenoFilaOffline.js` | Montam o aviso; o reenvio da mudança passa pela camada de dados |
| `src/context/ComandasProvider.jsx` | O erro novo, a ordem dos pedidos, e o que a fila precisa saber para o aviso |
| `src/features/pdv/hooks/usePdv.js`, `acoesTransferencia.js` | O carrinho fica, e a transferência diz a verdade |
| `src/features/manuais/conteudo/caixa.js`, `celular.js` | O aviso nos dois manuais |
| `src/test/bancoDasComandas.js` (novo), `src/context/bancoDaTrocaDeLogin.js`, `scripts/telas/supabaseFalso.mjs` | Os bancos de mentira respondem à gravação de itens como o de verdade |

`esperaDaFila.js`, `guardaDeEnvio.js` e `src/lib/offline/` não precisaram de mudança: a operação guardada já ficava fora da conta do "enviando", da espera e do Sair. Ganharam teste. A operação leva campos novos (`comanda`, `mesa`, `apelido`, `lancadoPor`, `noPapel`, `transferencia` e `naoEntrou`), escritos pelo provedor e pela camada de dados.

## 5. Critérios de aceite
Os testes sem arquivo dito estão em `src/features/comandas/pedidoEmComandaFechada.test.jsx`, no provedor e na fila de verdade. `telas` é o `.telas.test.jsx` ao lado, com as telas de verdade.

**Na hora**
1. Lançar numa comanda que outro aparelho fechou volta com `comanda_fechada` e "A Comanda 5 foi fechada em outro aparelho, e este pedido não foi lançado. Abra a comanda de novo ou escolha outra.", e ela sai da lista. Prova: "o lançamento volta com erro e a frase que diz o que fazer, e a comanda sai da tela".
2. No celular, o carrinho continua cheio, a tela não diz "enviado com sucesso", e "Criar e Lançar" abre a comanda outra vez. A espera fica na lista com a frase. Prova: `telas`, "o celular do garçom".
3. Na Frente de Caixa, "Lançar pedido" e "Finalizar comanda" deixam o item no carrinho, a conta paga some da tela, nada é impresso nem cobrado, e o próximo "Lançar pedido" abre a comanda com ele. Prova: `telas`, "Lançar pedido: o item fica no carrinho..." e "Finalizar comanda: não vai para a conta...".
4. Mudar a mesa ou o cliente de uma comanda fechada diz que nada foi gravado; com item no carrinho, ele não some. Prova: `telas`, "mudar a mesa...", "e com item no carrinho..." e "tirar o cliente vinculado".
5. Com a mensalidade em atraso, a tela não diz que a comanda fechou, e ela continua na lista. Prova: "com a mensalidade em atraso...", e `comandaQueSaiu.test.js`.
6. A internet que cai antes de o app saber leva o pedido para a fila, e o login de outro estabelecimento que entrou no meio também. Prova: "a internet que cai antes de saber leva o pedido para a fila..." e "o login de outro estabelecimento, que entrou no meio...".
7. Com `semFila` (o cancelamento de reserva), o erro volta, e a comanda que outro aparelho fechou não é dada como cancelada aqui. Prova: "a gravação que não pode ir para a fila..." e "cancelar, no banco sem as funções de cancelamento".
8. A comanda aberta aqui sem internet e ainda na fila recebe o lançamento seguinte: ela sobe antes, ou os dois sobem na ordem. Prova: "a comanda aberta aqui sem internet, e ainda na fila, sobe antes..." e o seguinte.

**No reenvio**
9. O pedido que não achou a comanda fica guardado com o motivo dele, a comanda sai da tela, e nada vai ao suporte como falha. Prova: "o pedido não sai da fila calado...".
10. Guardado, ele não vai ao banco nas passadas seguintes, não segura o resto da fila nem a releitura das comandas, e não conta como "enviando", como espera nem no Sair. Prova: "guardado, ele não volta ao banco...", "nem a releitura...", `esperaDaFila.test.js` e `guardaDeEnvio.test.js`.
11. O pedido que já tinha entrado sai da fila sem alarme: comanda paga com ele, item cancelado, conta paga em parte, transferido pelo celular, e levado pela Frente de Caixa. Prova: "no reenvio: o pedido que já tinha entrado não vira alarme" (cinco casos) e `pedidoQueNaoEntrou.test.js`.
12. O que foi cobrado ou transferido neste aparelho depois do pedido não vira alarme; o item transferido sem internet para uma comanda que fechou fica guardado, e não some. Prova: "no reenvio: o que este aparelho fez depois conta" (seis casos: cobrada sem internet, cobrada já com internet, cancelada, e as três transferências).
13. A mensalidade que atrasa no meio da passada, a rede que cai e o login que muda deixam o pedido na fila, sem carimbo. Prova: "no reenvio: na dúvida, nada é dado como perdido nem como enviado".
14. A comanda reaberta com o mesmo número não recebe o pedido sozinha. Prova: "e a comanda aberta de novo com o mesmo número não recebe o pedido sozinha...".
15. As operações das versões antigas do app não quebram: a lista inteira gravada como mudança comum, os itens sem o que a tela conhecia, e sem as quantidades. O aviso mostra a lista e diz que não sabe; se o arquivo prova que estavam todos lá, ela sai da fila. Prova: "no reenvio: o que a versão antiga do app guardou..." e "a operação da versão antiga mostra a lista...".
16. A operação de uma comanda `dlv_` não vira aviso. Prova: "a comanda espelho do delivery não entra nisto".

**O aviso**
17. Diz a comanda, a mesa, os itens que faltaram com a observação e as escolhas, a hora e quem lançou, e nada do resto da comanda. Prova: "diz qual comanda, os itens que faltaram...".
18. Continua depois de recarregar e para outra pessoa do mesmo estabelecimento; não aparece para outro. Prova: "continua ali depois de recarregar a página..." e "não aparece para outro estabelecimento no mesmo aparelho".
19. "Lançar de novo" diz se abre a comanda ou se põe na aberta, e de quem ela é, antes de gravar qualquer coisa. Só depois do segundo toque lança e tira o guardado. Prova: "Lançar de novo, com a comanda fechada...", "com outra Comanda 5 aberta...".
20. Se a comanda abre, fecha ou é usada por outro aparelho entre um toque e o outro, nada é lançado às cegas. Prova: "se a comanda abre enquanto a pessoa lê...", "e se ela fecha bem na hora de gravar..." e "a comanda que o caixa está usando espera".
21. Só acrescenta. Prova: "só acrescenta: o que outro aparelho lança no mesmo instante continua lá".
22. Uma vez só: dois toques, a internet que cai no meio, e a página que fecha depois de gravar, com a comanda nova, ou a que já estava aberta, ainda aberta ou já paga. Prova: "dois toques seguidos...", "a internet que cai no meio..." e "a página que fecha depois de lançar...".
23. O papel da cozinha sai uma vez só. Prova: "o papel que o computador já mandou..." e "e o do celular, que ainda não saiu, sai uma vez".
24. O pedido da mesa que outra pessoa já lançou não vai em dobro. Na hora, o que veio da mesa fica no carrinho com a marca e lança na comanda nova. Prova: "o pedido que o cliente mandou pela mesa..." e, em `telas`, "o pedido que veio da mesa...".
25. "Descartar" pergunta antes e fica no histórico. Sem internet, com o caixa fechado ou sem saber a comanda, "Lançar de novo" fica parado e diz por quê. Com o login de outro estabelecimento no navegador, nada acontece. Prova: "Descartar pergunta antes...", "sem internet, as duas saídas esperam...", "com o caixa fechado...", "sem saber de qual comanda era..." e "com o login de outro estabelecimento no navegador...".
26. Nenhum aviso do alto cobre outro, em 360 px e no computador; a caixa em volta deles não engole o toque; todo botão tem 44 px ou mais. Prova: seção 10, `PilhaDeAvisos.test.jsx` e `topoDaPilha.test.js`.

**Os outros caminhos**
27. O pedido do Wi-Fi do caixa (a Ponte) numa comanda fechada não é confirmado nem impresso, e no ciclo seguinte abre a comanda, uma vez só. Prova: `pedidoEmComandaFechada.ponte.test.jsx`.
28. Transferir pela Frente de Caixa para uma comanda que fechou não muda nada e pede outra; de uma que fechou, desfaz o destino. Prova: `telas`, os dois últimos.
29. Os dois manuais ensinam o quadro. Prova: `transferir.test.js`, `conteudoParte1.test.js` e `cargosDoManual.test.js`.

## 6. Edge cases
- **A comanda nova que sobe depois de outra com o mesmo número existir** (ponto 4): conferido, continua como hoje. A abertura guardada na fila sobe pelo id, não olha o número, e ficam duas comandas abertas com o mesmo número. Nada se perde. A busca por número pega uma delas; a situação do "Lançar de novo" mostra a mesa, a hora e quem abriu, para a pessoa reconhecer.
- **A comanda sem rastro nenhum**, nem aberta nem no arquivo (a abertura dela foi recusada pelo banco): o pedido fica guardado. Se a versão antiga do app não guardou o número, o aviso manda anotar e lançar pela tela.
- **O pedido de outro dia** mostra o dia junto da hora.
- **Item vendido por peso** aparece como "0,35×".
- **Comanda com nome** ("Balcão"): as frases dizem "a comanda Balcão".
- **Duas abas:** a que chega depois não acha mais o guardado e só atualiza a tela; no mesmo instante, a trava do navegador deixa uma por vez. Sem a trava (navegador de antes de 2022), o uid igual não deixa a linha entrar duas vezes na mesma comanda.
- **O aviso com muita coisa:** a pilha rola dentro dela, e para antes do indicador de internet no pé da tela.

## 7. Ordem segura de publicação
Só o app, sem migration. O que ele lê já existe: `comandas_arquivadas` (20261217), as marcas de transferência (20270521, e sem ela a leitura vem vazia) e `gravar_itens_comanda` (20261202). Não depende da rodada 343, nem ela desta. O aparelho que ainda está com a versão antiga continua perdendo calado até atualizar, e a fila que ele guardou é lida pela nova.

## 8. Como voltar atrás
Reverter o commit. A operação guardada por esta rodada fica na fila com um motivo que a versão antiga não conhece: ela a pula, não a mostra e não a apaga, e volta a aparecer quando esta versão voltar.

## 9. Por que é intuitivo
- **A tela para de mentir.** Dizia "enviado com sucesso" para um pedido que não estava em lugar nenhum. Agora diz o que houve, com o número da comanda, e o próximo passo é o botão que a pessoa acabou de usar.
- **Nada se redigita.** O pedido continua no carrinho; o guardado volta com um toque.
- **O aviso é o que o caixa já conhece**, no mesmo canto, e mostra o pedido como a cozinha o leria. São dois botões com o nome do que fazem.
- **Antes de lançar, diz onde vai entrar** e de quem é a comanda, no lugar de lançar e avisar depois. O erro caro aqui é o pedido de uma mesa cair na conta de outra.
- **O botão parado diz o que falta**, e o que não dá para saber está escrito que não dá.

## 10. Medidas no Chrome
App de verdade, com o banco falso do roteiro de telas, em 360x640, 390x844 e 1366x768.

| O quê | 360x640 | 390x844 | 1366x768 |
|---|---|---|---|
| Cartão de uma comanda com dois itens | 336 x 368 | 366 x 368 | 380 x 368, no canto direito |
| Com a pergunta da comanda aberta | 336 x 487 | 366 x 487 | 380 x 487 |
| Recolhido, o selo | 191 a 205 x 44 | 205 x 44 | 205 x 44 |
| Menor botão | 82 x 44 | 82 x 44 | 82 x 44 |
| Sobra na largura da página | 0 | 0 | 0 |
| Venda guardada e pedido guardado juntos | um embaixo do outro, 8 px entre eles; a pilha rola 83 px | cabem | cabem |
| Com o pedido novo do delivery | delivery de 12 a 76, pilha começa em 96 | | não se encostam (453 a 913, e 974 a 1354) |
| Com "lançar pelo Wi-Fi do caixa" | pill de 10 a 44, pilha começa em 64 | | |
| Com a frase do pedido da mesa | frase de 10 a 149, pilha começa em 169 | | |

Com três cartões abertos em 360 px, a pilha rola até o fim e o último "Descartar" responde ao toque. O Sair do celular, no canto esquerdo, continua livre com o selo na tela. O selo encosta no fim do título "Pedido", e não cobre botão nenhum. Na hora, o celular mostra a frase dentro da folha de lançar, acima do botão; a Frente de Caixa, no aviso fixo do pé, com o item no carrinho ao lado.

## 11. Os outros caminhos que gravam item em comanda
| Caminho | Tinha o mesmo silêncio? | Como ficou |
|---|---|---|
| Celular, lançar e enviar esperas | Sim | O erro novo tem o código que o celular já trata. Provado com a tela de verdade, sem mexer nela |
| Frente de Caixa, Lançar e Finalizar | Sim | Corrigido |
| Pedido da mesa, nos dois | Sim, é o mesmo lançamento | O item fica no carrinho com a marca, e a lista do pedido continua |
| Ponte, o Wi-Fi do caixa | Sim: confirmava, a Ponte jogava fora, e o papel saía | Volta com erro, a Ponte segura e o ciclo seguinte abre a comanda. O código dela não mudou. Com o computador do caixa também sem internet, o pedido vai para a fila dele, e o aviso aparece no computador |
| Transferir pela Frente de Caixa | Sim: para uma comanda fechada, os itens saíam da origem e não entravam em lugar nenhum; de uma fechada, iam cobrados duas vezes | Corrigido na hora. Sem internet, para uma fechada, os itens ficam no aviso; de uma fechada, resíduo 11 |
| Transferir pelo celular | Não: a função do banco recusa a comanda fechada | Igual |
| Cancelar item ou comanda com senha | Não: as funções recusam. O caminho de reserva, de antes da 20270209, tinha | Corrigido o de reserva |
| Mesa, apelido e cliente | Sim, com zero linhas | Diz a verdade onde a pessoa pediu |

## 12. Resultado da verificação
- **Testes novos vistos falhando antes.** Os três arquivos de ponta a ponta (provedor, telas e Ponte) rodados contra o código da `main`: 58 de 71 falham, pelo motivo certo. A gravação devolve `{ error: null }`, a fila fica vazia, o celular mostra "Pedido enviado com sucesso!" e a Ponte confirma o pedido. Os 13 que passam nos dois protegem o que já valia (o que já tinha entrado, o delivery, a mesa mudada sem internet).
- **118 testes a mais**, em oito arquivos novos e quatro que já existiam: 71 de ponta a ponta, 27 das regras puras, 8 da camada de dados, 8 da pilha de avisos, 2 dos manuais, 1 da conta da espera e 1 do Sair.
- **Cada trava tirada de propósito, uma por vez, reprova a suíte** (dezenove: a ordem dos pedidos, a mensalidade, o login, o estabelecimento do aviso, a comanda que mudou, a em uso, o uid, o id guardado antes, o papel, o pedido da mesa, a origem por mexer e as outras). A vigésima, a referência que segura o segundo toque, não muda nada nos testes, porque o botão parado já o segura: ficou por ser lida antes do desenho.
- **Lint** sem erro. **Suíte** inteira verde, 15.878 testes em 921 arquivos, no limite de tempo de sempre. **Build** limpo. **Sem migration** e sem cenário de banco.
- **Fluxos no navegador** (`npm run fluxos`): 11 de 13 passam, entre eles lançar pelo celular e vender sem internet. Os dois que falham, abrir e fechar o caixa, falham igual na `main`.
- **Conferido no cliente de verdade do Supabase** (sem servidor): a mudança com `count` devolve 0 quando a resposta diz `*/0`, e as três leituras novas saem com os filtros certos na URL.
- **Nada de teste desligado ou enfraquecido.** Dois bancos de mentira passaram a responder à `gravar_itens_comanda` como o de verdade (a lista gravada, e não nulo): `bancoDaTrocaDeLogin.js` e o começo de um grupo de `comandas.test.js`. Nenhuma conferência mudou. O mapa de seções lidas pelo caixa ganhou a seção nova, como o próprio teste pede.

## 13. Para o integrador
**`docs/03_REGRAS_DE_NEGOCIO/PDV.md`**, texto novo, na parte das comandas:

> **O pedido lançado numa comanda que outro aparelho já fechou** (rodada 348). O banco não recusa: ele não acha a comanda e não grava. Com internet, a tela diz que a comanda foi fechada, o pedido continua no carrinho, e lançar de novo abre a comanda. Se ela já foi aberta de novo com o mesmo número, a tela diz de quem é antes de o pedido entrar nela. Mudar a mesa ou o cliente também diz que nada foi gravado.
>
> Sem internet, o pedido sobe depois. Se a comanda fechou antes de ele chegar, o app confere no arquivo das comandas se ele já tinha entrado. Se não, ele fica guardado no aparelho, com um aviso no celular e no computador: a comanda, os itens que faltaram, a hora e quem lançou. "Lançar de novo" diz antes se vai abrir a comanda outra vez ou pôr o pedido na que está aberta com o mesmo número, e de quem ela é. "Descartar" pergunta antes e fica no Histórico de ações. Se o computador já mandou o papel para a cozinha, o aviso diz. Nada é lançado nem descartado sozinho, porque o cliente pode já ter ido embora e o número pode estar com outro. Quem vê o aviso é quem entrar naquele aparelho, do mesmo estabelecimento.
>
> **Os pedidos de uma comanda chegam ao banco na ordem em que foram feitos.** Com um ainda guardado no aparelho, o seguinte espera por ele, e cobrar, cancelar ou transferir pela Frente de Caixa também.

**Backlog:** TD121 resolvida no código. Sugestões de item novo: os resíduos 1, 2 e 3.

**Notas de atualização:** "Se outro aparelho fechar a comanda enquanto você lança, o sistema avisa e o pedido continua no carrinho. Antes ele dizia que tinha enviado, e o pedido se perdia." e "Pedido lançado sem internet numa comanda que já tinha sido fechada: agora aparece um aviso, no celular e no computador, para lançar de novo ou descartar."

**O nome do garçom no pedido do Wi-Fi do caixa** (menor 3 do ajuste 1). O quadro no computador não diz mais que foi a caixa que lançou, e fica sem nome. Para ele dizer quem foi, são duas linhas, e a segunda é na Ponte, fora deste território:

- `src/context/ComandasProvider.jsx`, em `updatePending`: aceitar `lancadoPor = null` nas opções, e trocar `lancadoPor: novas.some(i => i.palm_pedido_id) ? null : currentUser?.name ?? null,` por `lancadoPor: lancadoPor ?? (novas.some(i => i.palm_pedido_id) ? null : currentUser?.name ?? null),`.
- `src/hooks/usePonteLocal.js`, na chamada de `updatePending`: trocar `{ baseItems: encaixe.itensAnteriores },` por `{ baseItems: encaixe.itensAnteriores, lancadoPor: order.garcom || null },`.

**Com a rodada 343:** nenhum arquivo em comum. Se ela mudar como o item leva a observação, o aviso mostra `obs` em lista ou em texto.

## 14. Fora do território
- **`src/context/bancoDaTrocaDeLogin.js`** (6 linhas): banco de mentira dos testes. Respondia nulo a `gravar_itens_comanda`, que agora quer dizer comanda fechada. A rodada 342 fez o mesmo com a exclusão.
- **`scripts/telas/supabaseFalso.mjs`** (5 linhas): o banco falso do roteiro de telas e dos fluxos, pelo mesmo motivo. Sem isso o fluxo do celular terminaria dizendo que o pedido não foi lançado.
- **`src/test/bancoDasComandas.js`**: arquivo novo, só de teste.
- **`src/features/caixa/`** ficou só em leitura. O aviso novo importa o CSS do aviso das vendas guardadas, e a pilha (`src/app/PilhaDeAvisos.css`) é quem diz onde os dois ficam.
- **`src/features/manuais/regras/cargosDoManual.test.js`** (uma linha): o teste manda pôr ali o título da seção nova.

## Resíduos
1. **A comanda aberta sem internet cuja abertura chegou ao banco com a resposta perdida, e que foi paga antes do reenvio, reabre com o que já foi pago.** O reenvio da abertura grava pelo id, e a paga não está mais em `pending`. É anterior, o pedido manda deixar a abertura como está, e agora ao menos a comanda aparece. Recomendação: antes de reenviar a abertura, procurar o id no arquivo com `lerRastroDaComanda`, que já existe.
2. **Na Frente de Caixa, a comanda que o tempo real avisa que fechou antes do Lançar** leva o carrinho junto, com o aviso "foi encerrada em outro dispositivo", que não fala dos itens. É anterior, e não é silêncio, mas a pessoa redigita. Recomendação: usar ali o mesmo `seguirSemAComanda`.
3. **"Em uso por outra pessoa" numa comanda que já fechou.** Com o tempo real fora do ar, entrar nela tenta pegar a trava, não acha a comanda, e o app diz que outra pessoa a está usando. Nada se perde. Recomendação: `adquirirTrava` separar a comanda que não existe da que está travada.
4. **Com o caixa fechado, o celular não mostra o aviso:** a tela de caixa fechado cobre tudo, e as vendas guardadas também. Ele volta quando o caixa abre, e no computador aparece.
5. **Quem tem o pedido guardado é só o aparelho.** Se o navegador for limpo antes de alguém resolver, ele se perde, como a venda guardada. O manual avisa.
6. **As unidades a mais somadas pela Frente de Caixa numa linha igual**, sem internet, numa comanda que fechou: quando a cópia tem a mesma quantidade, o aviso aparece e diz que não sabe. Fecha quando a transferência dela usar a função do banco (resíduo 3 da rodada 342).
7. **O item que a Frente de Caixa transferiu juntando numa linha igual**, com a resposta do lançamento perdida e a comanda de origem vazia: não sobra rastro dele, e o aviso aparece à toa. A pessoa confere e descarta.
8. **A comanda cobrada aqui no mesmo instante em que outro aparelho a fechou**, com um pedido desta tela ainda na fila: a venda daqui leva o item, e o aviso pode dizer que ele não entrou. As duas vendas da mesma comanda já são um problema maior, que a tela avisa. A pessoa confere e descarta.
9. **O pedido guardado que alguém redigitou pela tela** continua no aviso: o app não tem como saber que é o mesmo. Por isso nada é lançado sozinho.
10. **O computador que imprime não é o que lançou:** com dois computadores no caixa, o papel do pedido feito sem internet num deles pode sair de novo no outro quando ele é lançado de novo. É a mesma limitação do lançamento comum que sobe depois.
11. **Transferir pela Frente de Caixa, sem internet, de uma comanda que outro aparelho já fechou:** os itens que estavam na conta paga vão também para a comanda de destino, e seriam cobrados duas vezes. É anterior: sem internet a tela não tem como saber, e a transferência são duas gravações soltas na fila. O teste "e a transferência de uma comanda que fechou..." mostra isso. Fecha quando a transferência dela usar a função do banco (resíduo 3 da rodada 342). A tabela da seção 11 dizia que estava corrigido também na fila, e não estava.
12. **No celular, a comanda reaberta entre a frase e o segundo toque** (provado com sonda na tela de verdade). A frase disse "abra a comanda de novo", outra pessoa abriu a 5 nesse meio tempo, e o tempo real não avisou: "Criar e Lançar" põe o pedido nela sem dizer, pela regra de juntar pelo número (D-09). Na Frente de Caixa isto já pergunta. No celular é `gravarLancamento`, em `src/pages/mobile/hooks/useMobilePage.js`, fora do território. Recomendação: usar lá a mesma marca que a Frente de Caixa usa (`_avisada`, em `usePdv.js`).
13. **O papel que o quadro diz que foi e não saiu.** Quando a impressora recusa na hora, a Frente de Caixa avisa ("não saiu na produção"), mas o quadro continua dizendo que ele foi mandado, porque com mais de um ponto de impressão uma parte pode ter saído. E o pedido do Wi-Fi do caixa é marcado pela Ponte antes de imprimir: no estabelecimento que não imprime ao lançar, o quadro dele diz que o papel foi.
14. **A página que fecha entre o banco gravar e a fila saber, e a Frente de Caixa que leva o item dali em seguida:** ela troca o uid, e "Lançar de novo" não o reconhece. Pelo celular a transferência deixa marca, e ele reconhece.

## 15. Ajuste 1 da revisão
O revisor provou com sondas quatro caminhos em que o pedido ainda se perdia, dobrava ou ia para a conta de outro, e três menores. Todos confirmados no código, e todos corrigidos. Nenhuma discordância.

**1. A Frente de Caixa transferia na frente do pedido que estava na fila.** A cópia do item no destino passava por prova de que ele tinha chegado, o pedido saía da fila, o destino era desfeito, e a Cerveja sumia.
- A transferência manda antes o que está na fila das duas comandas. Se a de origem já fechou, para ali, sem tocar no destino, e o pedido fica no aviso. Se a de destino fechou, a janela pede outra.
- Se não der para mandar, o que tira os itens da origem vai para a fila, atrás dele, e o destino não é desfeito. Era preciso: com o link voltando no meio, a origem seria conferida com a cópia já no destino, e a Cerveja sumiria do mesmo jeito.
- **A prova é por unidade.** Das duas Picanhas lançadas, a que está na Comanda 6 não prova nada sobre a outra. O item tem de ser o mesmo também na observação, nas escolhas e no preço.
- **Achado no caminho, com a mesma raiz:** de três Batatas, uma é levada para a 6, a 6 fecha, e as duas que ficaram na 5 têm o mesmo instante de lançamento. Passavam por prova de que a terceira tinha chegado, e ela sumia. Agora a operação diz se os itens vieram de uma transferência, e nesse caso achar os irmãos deles não prova: o pedido fica no aviso, que diz que não sabe. O mesmo vale para o que a versão antiga do app guardou.

**2. "Pôr na Comanda 5" não ficava anotado**, e a página que fechasse depois de gravar lançava em dobro. As duas saídas anotam antes, numa lista, e cada comanda tentada é conferida: aberta, paga, ou com o item já transferido pelo celular.

**3. A frase da hora prometia abrir a comanda, e o pedido ia para a da Ana.** Ao descobrir que a comanda fechou, o app procura também a aberta com o mesmo número. Se há uma, a frase diz a mesa, o nome, quantos itens, a hora e quem abriu, e ela entra na lista da tela: no celular, o botão passa de "Criar e Lançar" para "Adicionar à Comanda" sem ele ser mexido. Na Frente de Caixa, o toque seguinte só faz o que o aviso disse: se o número mudou de mão enquanto a pessoa lia, o aviso muda e espera outro toque. Quem chama recebe só o que a tela diz, e não a comanda inteira: o celular escreve o erro no console do navegador.

**4. Descartar dizia que o pedido não foi para a cozinha, com o papel dele já lá.** O cartão conta que o papel foi mandado, e a pergunta também. E só diz isso quando houve papel: se o estabelecimento não imprime ao lançar, ou o item não vai para a cozinha, a marca sai da operação.

**Menores**
- **O alarme falso** do item que entrou e foi levado para uma comanda em que este aparelho também lançou: corrigido. Só deixa de contar a linha que este aparelho ainda vai tirar de lá.
- **A comanda de outro estabelecimento**, lida quando o login muda no meio da leitura: o login é conferido também depois da resposta, na comanda aberta e nas tentativas de antes.
- **O pedido do Wi-Fi do caixa** não aparece mais no nome de quem está no computador. Fica sem nome, e a hora basta para achar o pedido. O nome do garçom depende da Ponte (seção 13).

**Critérios novos**
- 30. Transferir pela Frente de Caixa, para uma comanda aberta ou uma nova, com pedido na fila e a origem fechada: nada é gravado no destino, a tela diz que a comanda fechou, e o pedido fica no aviso. Com o destino fechado, a janela pede outra. Com as duas abertas, ele sobe antes e vai junto. Prova: `telas`, "transferir com um pedido ainda na fila".
- 31. Com o link voltando no meio da transferência, o item está num lugar só, na comanda ou no aviso. Prova: `telas`, "e o link que volta no meio: a Cerveja não some" (três casos).
- 32. Duas lançadas, uma levada, e o destino que sobe antes: a que ficou aparece no aviso. Prova: "duas lançadas e uma levada..." e `pedidoQueNaoEntrou.test.js`, "conta as unidades...".
- 33. O que uma transferência trouxe não é dado como entregue pelos irmãos que ficaram na origem. Prova: "uma de três levada para uma que fechou..." e "a linha que uma transferência trouxe tem irmãs...".
- 34. O pedido que entrou e foi levado para uma comanda em que este aparelho também lançou não vira aviso. Prova: "o que já entrou e foi levado para uma comanda em que este aparelho também lançou...".
- 35. "Pôr na Comanda 5", com a página fechando depois de gravar, não lança outra vez: a comanda ainda aberta, paga, paga com uma terceira aberta, ou com o item transferido pelo celular. Prova: "a página que fecha depois de lançar..." (seis casos).
- 36. A comanda fechada e já reaberta: a frase diz de quem ela é, no celular e na Frente de Caixa, no Lançar, no Finalizar e na mudança de mesa, e nada entra nela antes do segundo toque. Se ela é reaberta, ou fecha, com o aviso na tela, o aviso muda e nada é lançado. Prova: "e já foi aberta de novo com o mesmo número" e, em `telas`, "a comanda paga e já reaberta...", "com a comanda já reaberta...", "se ela é reaberta enquanto o aviso está na tela..." e "mudar a mesa da que já foi reaberta...".
- 37. Com o papel já na cozinha, o cartão e a pergunta de descartar dizem isso; sem papel, não falam dele. Prova: "com o papel já na cozinha...", "e sem papel nenhum..." e, em `telas`, "o papel do pedido lançado sem internet...".
- 38. O login de outro estabelecimento que entra no meio de uma leitura não mostra nada da comanda dele, nem na hora nem no quadro. Prova: "o login de outro estabelecimento que entrou no meio..." e "o login de outro estabelecimento que entra...".
- 39. O pedido do Wi-Fi do caixa não diz que foi lançado por quem está no computador. Prova: "o pedido que veio pelo Wi-Fi do caixa...".
- 40. Os manuais dizem o que fazer com a comanda já reaberta, e o do caixa manda conferir com a cozinha antes de descartar o que tem papel lá. Prova: `transferir.test.js`.

**Verificação do ajuste**
- **Testes novos vistos falhando antes**, contra o código que a revisão leu: 33 dos novos e reescritos falham, pelo motivo certo (a fila vazia com a Cerveja em lugar nenhum, duas Picanhas no lugar de uma, a frase que prometia abrir, "nem para a cozinha" com o papel lá, a comanda do outro estabelecimento na tela). Os outros protegem o que já valia e não podia mudar.
- **43 testes a mais:** nas telas, no provedor, nas regras puras e nos manuais. Os dois da regra antiga (`semOQueFoiParaOutra`) foram reescritos sobre `oQueFaltou`, que ficou com a conta, com os mesmos casos e outros. O da página que fecha depois de lançar passou de dois para seis casos. O do papel que não sai de novo ganhou um instante próprio, porque o registro dos papéis vale para o arquivo inteiro.
- **Cada trava nova tirada de propósito reprova a suíte:** 24 de 24. Outras três tiradas não mudavam nada, eram código a mais, e saíram.
- **No Chrome, em 360x640, 390x844 e 1366x768**, com o app de verdade e o banco falso do roteiro: a frase do celular ocupa 262 x 96 px, inteira, acima do botão; o aviso fixo da Frente de Caixa, 412 x 135 px, sem cobrir o carrinho nem o "Lançar pedido"; o cartão com o papel e a pergunta, 336 x 419 px em 360 px, com os dois botões de 44 px à vista. Nenhuma sobra na largura.
- **Lint** sem erro, **build** limpo, **sem migration** e sem cenário de banco. **Suíte** inteira: verde no código final, 15.921 testes em 921 arquivos, no limite de tempo de sempre. Nas passadas anteriores, com a máquina dividida com outra rodada, falharam por vez um ou dois testes de fora deste assunto, e cada um passou sozinho.
- **Para o integrador:** `src/features/cozinha/componentes/receitaNaCozinha.test.jsx` (rodada 346) falha de vez em quando com a máquina ocupada, cada vez num teste diferente. Falhou também no código de antes deste ajuste, e não foi mexido.
