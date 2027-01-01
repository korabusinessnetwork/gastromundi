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
- O pedido da mesa (`src/features/qrNaMesa/`), a folha de lançar do celular e o resto do `CartPanel.jsx`: outras rodadas mexem neles. No celular, a primeira versão desta rodada não precisou mudar nada. O ajuste 3 mudou a lista de espera, as frases de recusa e o que vai para o console.
- Impedir que duas comandas abertas tenham o mesmo número. Continua como a D-09 deixou: conferido antes de abrir, sem trava no banco.
- O pedido do Wi-Fi do caixa quando o computador já sabe que o número é de outro cliente: a Ponte junta pelo número, como sempre (resíduo 15).

## 3. Decisões

**Na hora**
- **O código do erro é `comanda_fechada`**, o mesmo que o provedor já devolve na comanda que devia uma transferência (rodada 342). O celular já mostra a frase desse código e guarda o carrinho e a espera, então ele ficou certo sem ser mexido.
- **O nulo não quer dizer sempre "fechada".** Com a mensalidade em atraso, o banco esconde a comanda aberta e responde o mesmo nulo. Antes de falar, o app confere a mensalidade e se a comanda está aberta. São duas leituras, só no caminho que falhou. Sem internet nessa hora, o pedido vai para a fila, como todo lançamento; e se o login do navegador mudou no meio, também, porque o de outro estabelecimento não enxerga a comanda.
- **A mudança de mesa e de cliente** passa a pedir ao banco quantas linhas mudou (`count: "exact"`, o jeito que o caixa já usa). Zero é a comanda que saiu. A frase não fala em pedido: "nada foi gravado nela". Gravação automática nenhuma passa por aqui: a trava de edição tem o caminho dela, e o reenvio da mesa mudada sem internet sai da fila sem aviso.
- **Na Frente de Caixa o pedido continua no carrinho, numa comanda nova com o mesmo número** que só existe na tela. O próximo "Lançar pedido" a abre, pelo caminho de sempre, que antes confere se outro aparelho já abriu uma com esse número. Se já abriu, a tela diz de quem ela é antes de o pedido entrar nela (ajuste 1), numa faixa com o botão de lançar em outra comanda (ajuste 3). Vão a mesa e o apelido; o cliente vinculado não, porque a conta nova pode ser de outra pessoa (a mesma decisão da rodada 342 na comanda que sobra). Quando ela só fechou, o aviso é fixo até o "Entendi", porque é a cozinha que não recebeu, e sai sozinho quando o pedido é lançado. Vale para qualquer jeito de a tela saber que ela fechou: a gravação, o reenvio da fila e o tempo real (ajuste 2).

**A ordem dos pedidos de uma comanda (achado no caminho)**
- **Com pedido desta comanda ainda na fila, o seguinte não passa na frente dele.** Era assim: a comanda aberta sem internet, com a internet de volta e o reenvio por passar, recebia o próximo lançamento direto, o banco não a conhecia, respondia nulo, e o item sumia. Com o erro novo, a tela diria que ela "foi fechada em outro aparelho", o que é falso. Agora a fila dela sobe antes (`enviarPedidosDaComanda`, da rodada 342), e se não der, o novo vai atrás, na fila.
- **O mesmo ao cobrar e ao cancelar.** Cobrada na frente, a comanda sairia sem o pedido, que chegaria depois a uma comanda fechada e viraria um falso "não entrou", com o item já pago. Agora ele sobe antes, entra na conta do arquivo e aparece na cozinha. Vale também para os itens que ela ia receber de uma transferência (seção 19).

**No reenvio**
- **O que a operação punha** são as linhas novas (uid que a tela não conhecia) e as unidades a mais de uma linha que já estava lá, que é como a Frente de Caixa junta itens iguais ao transferir. A linha antiga, sem uid, não é nova.
- **O que já tinha entrado:** o uid no arquivo da comanda, ativo ou cancelado, inteiro ou em parte; na lista do que saiu dela por transferência ou com uma conta paga (`itens_transferidos`); e em qualquer das cópias dela (a conta paga que levou só o que conhecia vai para o arquivo com um sufixo no id). A transferência da Frente de Caixa troca o uid e não deixa marca: ali quem diz é o instante do lançamento e o item, na comanda para onde foi, contado unidade por unidade (ajuste 1).
- **O que este aparelho fez depois conta.** Se atrás do pedido, na fila, há a conta cobrada aqui com ele dentro, ele foi pago. Se há a transferência que o levou para outra comanda, ele está lá. Nos dois casos não há o que avisar.
- **A transferência que não aconteceu não é pedido perdido** (ajuste 3). Se a comanda que ia receber já fechou, o que tiraria os itens da origem sai da fila, e eles continuam na conta onde estavam, como acontece com internet. A tela conta, sem oferecer descarte: tirar item da conta é cancelamento, com senha.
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
- **É o mesmo aviso das vendas guardadas**, no mesmo canto, com o mesmo Recolher. O componente não serviu inteiro, porque o miolo dele é da venda (senha, cliente, total); as classes e o jeito, sim. Os avisos do app que ficam no alto agora moram numa pilha, um embaixo do outro (com o das transferências, do ajuste 3, são cinco), e a pilha desce quando há no caminho o pedido novo do delivery, o "lançar pelo Wi-Fi do caixa" ou a frase do pedido da mesa.

## 4. Arquivos

| Arquivo | O que muda |
|---|---|
| `src/features/comandas/regras/pedidoQueNaoEntrou.js` (novo) | As contas: o que a operação punha, o que faltou, as frases da hora de lançar |
| `src/features/comandas/regras/avisoDoPedidoGuardado.js` (novo) | Os cartões e os textos do aviso |
| `src/features/comandas/dados/comandaQueSaiu.js` (novo) | Por que a gravação não achou a comanda, o rastro dela, e o que o reenvio faz |
| `src/features/comandas/regras/deQuemEAComanda.js` (ajuste 1) | De quem é uma comanda aberta, para a hora de lançar e para o aviso |
| `src/features/comandas/dados/comandaPorNumero.js` (ajuste 1) | A busca por número, que saiu de `comandas.js` sem mudar: `comandaQueSaiu.js` também precisa dela |
| `src/features/comandas/dados/comandas.js` | O nulo e o zero deixam de ser "gravado"; `reenviarMudancaDaComanda`; os passos de uma transferência sobem na ordem (ajuste 3) |
| `src/features/comandas/regras/comandasDaFila.js` | A guardada não é aplicada sobre a cópia sem internet |
| `src/features/comandas/hooks/usePedidoGuardado.js` (novo) | Lançar de novo e descartar |
| `src/features/comandas/componentes/AvisoPedidosGuardados.jsx`, `.css`, `PedidoGuardado.jsx` (novos) | O aviso |
| `src/app/PilhaDeAvisos.jsx`, `.css`, `regras/topoDaPilha.js` (novos) | Os avisos do alto, um embaixo do outro |
| `src/app/CoordenacaoDaCarga.jsx`, `useDrenoFilaOffline.js` | Montam o aviso; o reenvio da mudança passa pela camada de dados |
| `src/context/ComandasProvider.jsx` | O erro novo, a ordem dos pedidos, e o que a fila precisa saber para o aviso |
| `src/features/pdv/hooks/usePdv.js`, `acoesTransferencia.js` | O carrinho fica, e a transferência diz a verdade |
| `src/features/comandas/regras/transferenciaNaFila.js`, `avisoDaTransferencia.js` (ajuste 3) | O que muda na fila quando a transferência não acontece, e o que a tela diz |
| `src/features/comandas/componentes/AvisoDasTransferencias.jsx`, `TransferenciaGuardada.jsx`, `QuadroDeGuardados.jsx`, `ItensDoPedido.jsx` (ajuste 3) | O quadro das transferências, e o que os dois quadros têm em comum |
| `src/features/pdv/hooks/useComandaQueFechou.js`, `useOutraComanda.js` (ajuste 3) | A comanda da tela que fechou, que saiu do `usePdv.js`, e lançar em outra levando o pedido |
| `src/features/pdv/desktop/pdv/FaixaDeOutroCliente.jsx`, `JanelaOutraComanda.jsx`, com `.css` (ajuste 3) | A faixa da comanda que já é de outro cliente, e a janela que pede o número |
| `src/features/pdv/desktop/pdv/ConfirmarVoltar.jsx`, `CartPanel.jsx` (ajuste 3) | O Voltar com a comanda de outro cliente; a pergunta do Finalizar é da comanda em que foi feita |
| `src/features/comandas/regras/esperaParada.js`, `src/pages/mobile/hooks/useEsperaParada.js`, `src/pages/mobile/sheets/comanda/EsperaParada.jsx`, `.css` (ajuste 3) | A espera de uma comanda que fechou, no celular |
| `src/features/comandas/regras/cancelamentoNaComanda.js`, `CartPanel.jsx`, `useCheckout.js`, `PopupRemocao.jsx`, `DetalheComandaSheet.jsx`, `MobilePage.jsx`, `ModalTransferirItens.jsx`, `acoesTransferencia.js` (seção 19) | As janelas falam da linha, com o que ela tem agora, e não do lugar dela |
| `src/features/comandas/regras/mesaDaComanda.js`, `src/pages/mobile/hooks/useMudarMesa.js`, `usePdv.js` (seção 19) | A mesa com a fila, e no histórico pela Frente de Caixa |
| `src/hooks/useTravaComanda.js`, `usePonteLocal.js` (ajuste 3) | A comanda que não existe não é comanda em uso; o nome do cliente fora do console |
| `src/features/manuais/conteudo/caixa.js`, `celular.js` | O aviso nos dois manuais |
| `src/test/bancoDasComandas.js` (novo), `src/context/bancoDaTrocaDeLogin.js`, `scripts/telas/supabaseFalso.mjs` | Os bancos de mentira respondem à gravação de itens como o de verdade |

`esperaDaFila.js`, `guardaDeEnvio.js` e `src/lib/offline/` não precisaram de mudança: a operação guardada já ficava fora da conta do "enviando", da espera e do Sair. Ganharam teste. A operação leva campos novos (`comanda`, `mesa`, `apelido`, `lancadoPor`, `noPapel`, `jaLancados` e `naoEntrou`), escritos pelo provedor e pela camada de dados. As de uma transferência levam também `transferencia` (ajuste 3).

## 5. Critérios de aceite
Os testes sem arquivo dito estão em `src/features/comandas/pedidoEmComandaFechada.test.jsx`, no provedor e na fila de verdade. `telas` é o `.telas.test.jsx` ao lado, com as telas de verdade.

**Na hora**
1. Lançar numa comanda que outro aparelho fechou volta com `comanda_fechada` e "A Comanda 5 foi fechada em outro aparelho, e este pedido não foi lançado. Abra a comanda de novo ou escolha outra.", e ela sai da lista. Prova: "o lançamento volta com erro e a frase que diz o que fazer, e a comanda sai da tela".
2. No celular, o carrinho continua cheio, a tela não diz "enviado com sucesso", e "Criar e Lançar" abre a comanda outra vez. A espera fica na lista com a frase, fora do envio em lote (critério 52). Prova: `telas`, "o celular do garçom".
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
12. O que foi cobrado ou transferido neste aparelho depois do pedido não vira alarme; o item transferido sem internet para uma comanda que fechou não some: desde o ajuste 3 ele nem sai da origem (critério 50), e o que a versão antiga do app guardou, sem a marca da transferência, fica no aviso. Prova: "no reenvio: o que este aparelho fez depois conta" (seis casos: cobrada sem internet, cobrada já com internet, cancelada, e as três transferências).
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
27. O pedido do Wi-Fi do caixa (a Ponte) numa comanda fechada não é confirmado nem impresso, e no ciclo seguinte abre a comanda dele, com a mesa dele, uma vez só. Também quando o número já é de outro cliente e este computador não sabe: nada entra na conta do outro (ajuste 2). Prova: `pedidoEmComandaFechada.ponte.test.jsx`.
28. Transferir pela Frente de Caixa para uma comanda que fechou não muda nada e pede outra; de uma que fechou, desfaz o destino. Prova: `telas`, "transferir para uma comanda que fechou..." e "transferir de uma comanda que fechou...". Sem internet, critério 50.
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
Só o app, sem migration. O que ele lê já existe: `comandas_arquivadas` (20261217), as marcas de transferência (20270521, e sem ela a leitura vem vazia) e `gravar_itens_comanda` (20261202). A rodada 343 já está na `main` e foi junta aqui. O aparelho que ainda está com a versão antiga continua perdendo calado até atualizar, e a fila que ele guardou é lida pela nova.

## 8. Como voltar atrás
Reverter o commit. A operação guardada por esta rodada fica na fila com um motivo que a versão antiga não conhece: ela a pula, não a mostra e não a apaga, e volta a aparecer quando esta versão voltar. A marca da transferência também: a versão antiga não a lê, e as gravações sobem soltas, como antes.

## 9. Por que é intuitivo
- **A tela para de mentir.** Dizia "enviado com sucesso" para um pedido que não estava em lugar nenhum. Agora diz o que houve, com o número da comanda, e o próximo passo é o botão que a pessoa acabou de usar.
- **Nada se redigita.** O pedido continua no carrinho; o guardado volta com um toque; e o que era para outra comanda vai para ela com um número (ajuste 3).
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
| Celular, lançar e enviar esperas | Sim | O erro novo tem o código que o celular já trata. A espera que volta sai do envio em lote até a pessoa decidir (ajuste 3) |
| Frente de Caixa, Lançar e Finalizar | Sim | Corrigido |
| Pedido da mesa, nos dois | Sim, é o mesmo lançamento | O item fica no carrinho com a marca, e a lista do pedido continua |
| Ponte, o Wi-Fi do caixa | Sim: confirmava, a Ponte jogava fora, e o papel saía | Volta com erro, a Ponte segura e o ciclo seguinte abre a comanda. Se o número já é de outro cliente, ele abre a dele, separada, com a mesa do pedido: ninguém lê a resposta ali, e juntar poria o pedido calado na conta do outro (ajuste 2). Se o computador já sabia da comanda reaberta, a Ponte junta pelo número, como sempre (resíduo 15). O código dela não mudou. Com o computador do caixa também sem internet, o pedido vai para a fila dele, e o aviso aparece no computador |
| Transferir pela Frente de Caixa | Sim: para uma comanda fechada, os itens saíam da origem e não entravam em lugar nenhum; de uma fechada, iam cobrados duas vezes | Corrigido na hora, também com o reenvio da fila passando (ajuste 2). Sem internet, para uma fechada, os itens continuam na origem e a tela conta (ajuste 3); de uma fechada, resíduo 11 |
| Transferir pelo celular | Não: a função do banco recusa a comanda fechada | Igual |
| Cancelar item ou comanda com senha | Não: as funções recusam. O caminho de reserva, de antes da 20270209, tinha | Corrigido o de reserva. Com uma transferência ainda na fila, o cancelamento espera por ela (segundo ajuste da revisão) |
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

> **O pedido lançado numa comanda que outro aparelho já fechou** (rodada 348). O banco não recusa: ele não acha a comanda e não grava. Com internet, a tela diz que a comanda foi fechada, o pedido continua no carrinho, e lançar de novo abre a comanda. Se ela já foi aberta de novo com o mesmo número, a tela diz de quem é antes de o pedido entrar nela. Mudar a mesa ou o cliente também diz que nada foi gravado. Na Frente de Caixa, quando o tempo real avisa que a comanda fechou, o que ainda não foi lançado também fica no carrinho.
>
> Na Frente de Caixa, quando o número já é de outro cliente, uma faixa no alto do pedido diz de quem é e tem o botão "Lançar em outra comanda": a pessoa diz o número, e o pedido vai junto, com as observações. No celular, o pedido em espera de uma comanda que fechou fica fora do "Enviar todos" até a pessoa pôr na comanda, trocar a comanda ou tirar da lista.
>
> Sem internet, o pedido sobe depois. Se a comanda fechou antes de ele chegar, o app confere no arquivo das comandas se ele já tinha entrado. Se não, ele fica guardado no aparelho, com um aviso no celular e no computador: a comanda, os itens que faltaram, a hora e quem lançou. "Lançar de novo" diz antes se vai abrir a comanda outra vez ou pôr o pedido na que está aberta com o mesmo número, e de quem ela é. "Descartar" pergunta antes e fica no Histórico de ações. Se o computador já mandou o papel para a cozinha, o aviso diz. Nada é lançado nem descartado sozinho, porque o cliente pode já ter ido embora e o número pode estar com outro. Quem vê o aviso é quem entrar naquele aparelho, do mesmo estabelecimento.
>
> **A transferência feita sem internet para uma comanda que fechou não acontece** (rodada 348). Quando a internet volta e a comanda que ia receber já tinha sido fechada, os itens continuam na comanda de onde iam sair, e o aparelho mostra o quadro "Uma transferência não aconteceu". Se eles já tinham saído dela, o caixa ou a gerência põe de volta ou lança na outra de novo. Tirar da conta continua sendo só pelo cancelamento, com senha. O garçom que entrar naquele aparelho lê o quadro e chama o caixa.
>
> **Os pedidos de uma comanda chegam ao banco na ordem em que foram feitos.** Com um ainda guardado no aparelho, o seguinte espera por ele, e cobrar, cancelar ou transferir pela Frente de Caixa também.

**Backlog:** TD121 resolvida no código. Sugestões de item novo: os resíduos 1, 11, 15 e 18.

**Notas de atualização:** "Se outro aparelho fechar a comanda enquanto você lança, o sistema avisa e o pedido continua no carrinho. Antes ele dizia que tinha enviado, e o pedido se perdia." e "Pedido lançado sem internet numa comanda que já tinha sido fechada: agora aparece um aviso, no celular e no computador, para lançar de novo ou descartar." E, do ajuste 3: "Se a comanda da tela já for de outro cliente, a Frente de Caixa leva o pedido para a comanda certa, sem digitar de novo.", "No celular, o pedido em espera de uma comanda que fechou espera você decidir, e não vai mais junto com os outros." e "Transferência feita sem internet para uma comanda que já tinha sido fechada: os itens continuam onde estavam, e o sistema avisa."

**O nome do garçom no pedido do Wi-Fi do caixa** (menor 3 do ajuste 1). O quadro no computador não diz mais que foi a caixa que lançou, e fica sem nome. Para ele dizer quem foi, são duas linhas, e a segunda é na Ponte, fora deste território:

- `src/context/ComandasProvider.jsx`, em `updatePending`: aceitar `lancadoPor = null` nas opções, e trocar `lancadoPor: novas.some(i => i.palm_pedido_id) ? null : currentUser?.name ?? null,` por `lancadoPor: lancadoPor ?? (novas.some(i => i.palm_pedido_id) ? null : currentUser?.name ?? null),`.
- `src/hooks/usePonteLocal.js`, na chamada de `updatePending`: trocar `{ baseItems: encaixe.itensAnteriores },` por `{ baseItems: encaixe.itensAnteriores, lancadoPor: order.garcom || null },`.

**Com a rodada 343:** já está na `main` e foi junta nesta branch, antes do ajuste 3. O teste dela que contava com o carrinho sumindo com a comanda virou dois, em `src/features/pdv/desktop/PDVView.observacao.test.jsx`: o texto fica no item e vai com o pedido, e quem sai sem lançar não o vê na próxima comanda. O ajuste 3 só pôs no primeiro o tempo de ler o aviso.

**Com a rodada 347**, que entrou na `main` durante o ajuste 3. Já está junta nesta branch (`fc0fe746`), do jeito que está escrito aqui, e a junção foi conferida na seção 19. O que o integrador seguiu, nos três arquivos de linhas vizinhas:

- `src/features/comandas/dados/comandas.js`, em `enviarOpsDaComanda`: ficar com a leitura da fila da 347 (`reenviarOpDaComanda(filaOffline.listar().find(...) ?? op)`) e com a linha desta logo depois (`if (error?.motivoGuardada === COMANDA_FECHADA) continue;`).
- `src/features/comandas/regras/esperasGuardadas.js`, nos dois pontos: `...doQueEraDaComanda(e), ...marcasDaEspera(e)`. `marcaDeLevada` deixa de existir, e está dentro de `marcasDaEspera`.
- `src/pages/mobile/hooks/useMobilePage.js`: ficam os dois imports; das duas descrições de `RECUSAS_DE_LANCAR`, uma só, com os três códigos; o laço é `for (const esp of quais)`, com o `const jaTinham = [];` da 347 antes dele; e `const iaSair = sairDepoisDeEnviar.current && erros.length === 0 && !sobram;`. Se a 347 fecha a lista de esperas num ponto que esta não tem, ele também precisa do `!sobram`.
- No mesmo arquivo, do segundo ajuste da revisão: a assinatura é `gravarLancamento = async (nomeComanda, mesa, itensCarrinho, apelido = "", daComanda = null, conferida) =>`, e a chamada em `enviarEstas` termina em `esp.apelido || "", esp.daComanda, conferida)`. O `const existente = emQual(esp.comanda, conferida);` junta sozinho, e o `if (!existente) jaTinham.push(...)` da 347 continua certo: a comanda conferida a pessoa já leu no botão.
- Os dois lados escrevem no console do celular: valem as linhas desta (`registrarFalha`), em qualquer ponto novo.
- A espera da 347 guarda à parte a mesa e o apelido que eram da comanda (`daComanda`). Este spec dizia que trocar a comanda os leva junto, e estava errado: se o número estava errado, eles são de outro cliente. Desde a seção 19 eles ficam com a comanda de antes.

## 14. Fora do território
- **`src/features/pdv/acoesTransferencia.js`**: não estava na lista do que a rodada podia mexer. O ponto 6 do pedido manda percorrer a transferência da Frente de Caixa, e o silêncio dela só se corrige ali: era ela que tirava os itens da origem sem saber que o destino tinha fechado. Nenhuma outra rodada em curso mexe no arquivo.
- **`src/pages/desktop/DesktopLayout.sairComCarrinho.test.jsx`** (um teste, ajuste 2): ele cobrava que a comanda encerrada em outro aparelho levasse o carrinho junto. Com a regra nova, cobra que o item fica, que o aviso diz isso, e que o Sair pergunta de novo.
- **`src/context/bancoDaTrocaDeLogin.js`** (6 linhas): banco de mentira dos testes. Respondia nulo a `gravar_itens_comanda`, que agora quer dizer comanda fechada. A rodada 342 fez o mesmo com a exclusão.
- **`scripts/telas/supabaseFalso.mjs`** (5 linhas): o banco falso do roteiro de telas e dos fluxos, pelo mesmo motivo. Sem isso o fluxo do celular terminaria dizendo que o pedido não foi lançado.
- **`src/test/bancoDasComandas.js`**: arquivo novo, só de teste.
- **`src/features/caixa/`** ficou só em leitura. O aviso novo importa o CSS do aviso das vendas guardadas, e a pilha (`src/app/PilhaDeAvisos.css`) é quem diz onde os dois ficam.
- **`src/features/manuais/regras/cargosDoManual.test.js`** (uma linha): o teste manda pôr ali o título da seção nova.
- **`src/features/pdv/desktop/index.jsx`** (ajuste 3, quatro linhas): só monta a faixa e a janela novas.
- **`src/test/mockApp.jsx`** (ajuste 3): as duas ações novas do provedor no contexto de mentira.
- **Testes de outras rodadas que mudaram no ajuste 3, sem perder o que cobram:** `PDVView.checkout.test.jsx` e `DesktopLayout.sairComCarrinho.test.jsx` esperam a resposta do banco quando a única comanda aberta some; `PDVView.transferir.test.jsx` confere também a marca da transferência; `MobilePage.transferir.test.jsx` acha a frase no lugar novo e confere o botão ao lado; `AppContext.comandaAtomica.test.jsx` e `AppContext.cancelarComandaEItem.test.jsx` usam o `resumoErro` de verdade.

## Resíduos
1. **A comanda aberta sem internet cuja abertura chegou ao banco com a resposta perdida, e que foi paga antes do reenvio, reabre com o que já foi pago.** O reenvio da abertura grava pelo id, e a paga não está mais em `pending`. É anterior, o pedido manda deixar a abertura como está, e agora ao menos a comanda aparece. Recomendação: antes de reenviar a abertura, procurar o id no arquivo com `lerRastroDaComanda`, que já existe.
2. **Resolvido no ajuste 2.** Na Frente de Caixa, a comanda que o tempo real avisava que tinha fechado levava o carrinho junto.
3. **Resolvido no ajuste 3.** "Em uso por outra pessoa" numa comanda que já fechou. Este resíduo dizia que nada se perdia, e estava errado: quem já tinha tocado num produto perdia o carrinho, e o celular pedia a trava ao banco sem parar.
4. **Com o caixa fechado, o celular não mostra o aviso:** a tela de caixa fechado cobre tudo, e as vendas guardadas também. Ele volta quando o caixa abre, e no computador aparece.
5. **Quem tem o pedido guardado é só o aparelho.** Se o navegador for limpo antes de alguém resolver, ele se perde, como a venda guardada. O manual avisa.
6. **As unidades a mais somadas pela Frente de Caixa numa linha igual**, sem internet, numa comanda que fechou: quando a cópia tem a mesma quantidade, o aviso aparece e diz que não sabe. Desde o ajuste 3 os itens continuam na origem, e a frase manda conferir antes de cobrar. Fecha quando a transferência dela usar a função do banco (resíduo 3 da rodada 342).
7. **O item que a Frente de Caixa transferiu juntando numa linha igual**, com a resposta do lançamento perdida e a comanda de origem vazia: não sobra rastro dele, e o aviso aparece à toa. A pessoa confere e descarta.
8. **A comanda cobrada aqui no mesmo instante em que outro aparelho a fechou**, com um pedido desta tela ainda na fila: a venda daqui leva o item, e o aviso pode dizer que ele não entrou. As duas vendas da mesma comanda já são um problema maior, que a tela avisa. A pessoa confere e descarta.
9. **O pedido guardado que alguém redigitou pela tela** continua no aviso: o app não tem como saber que é o mesmo. Por isso nada é lançado sozinho.
10. **O computador que imprime não é o que lançou:** com dois computadores no caixa, o papel do pedido feito sem internet num deles pode sair de novo no outro quando ele é lançado de novo. É a mesma limitação do lançamento comum que sobe depois.
11. **Transferir pela Frente de Caixa, sem internet, de uma comanda que outro aparelho já fechou:** os itens que estavam na conta paga vão também para a comanda de destino, e seriam cobrados duas vezes. Vale também quando a internet falta na primeira pergunta e volta antes de o destino ser gravado. Com internet e o reenvio da fila passando na hora, não: a tela pede para esperar (ajuste 2). É anterior: sem internet a tela não tem como saber, e a transferência são duas gravações soltas na fila. O teste "e a transferência de uma comanda que fechou..." mostra isso. Fecha quando a transferência dela usar a função do banco (resíduo 3 da rodada 342). Desde o ajuste 3 há um caminho mais curto: a marca da transferência diz qual é a origem, e o reenvio pode conferir se ela ainda está aberta antes de pôr os itens no destino. Não foi feito, porque não estava no pedido do ajuste. A tabela da seção 11 dizia que estava corrigido também na fila, e não estava.
12. **Resolvido na seção 21.** No celular, a comanda reaberta entre a frase e o segundo toque, sem o tempo real avisar: "Criar e Lançar" punha o pedido nela sem dizer. Agora a frase muda, com quem está com ela, e só o toque seguinte põe, como na Frente de Caixa.
13. **O papel que o quadro diz que foi e não saiu.** Quando a impressora recusa na hora, a Frente de Caixa avisa ("não saiu na produção"), mas o quadro continua dizendo que ele foi mandado, porque com mais de um ponto de impressão uma parte pode ter saído. E o pedido do Wi-Fi do caixa é marcado pela Ponte antes de imprimir: no estabelecimento que não imprime ao lançar, o quadro dele diz que o papel foi.
14. **A página que fecha entre o banco gravar e a fila saber, e a Frente de Caixa que leva o item dali em seguida:** ela troca o uid, e "Lançar de novo" não o reconhece. Pelo celular a transferência deixa marca, e ele reconhece. O "Descartar" confere do mesmo jeito, com o mesmo limite.
15. **O pedido do Wi-Fi do caixa e o número que já é de outro cliente.** São dois lados da mesma escolha, e ela é do dono:
    - Se o computador **já sabe** da comanda reaberta (o tempo real avisou, ou a página foi recarregada), a Ponte junta o pedido nela pelo número, sem perguntar. É a decisão do dono de 2026-07-29, feita para a conta não se partir em duas, e esta rodada não a mudou. O pedido da mesa 3 pode cair na conta da mesa 8.
    - Se ele **não sabe**, o pedido abre a comanda dele, e ficam duas com o mesmo número. As duas aparecem na busca, em "Comandas abertas" e no mapa das mesas, e o caixa não fecha com uma delas em aberto. Mas a grade por número mostra uma só, e quem tocar no 5 pode ver a errada. Isso tem dois efeitos:
        - **Os pedidos seguintes da Ana pelo Wi-Fi do caixa caem na da mesa 3.** Com as duas abertas, `acharComandaAberta` escolhe a mais recente, que é a que o pedido da mesa 3 acabou de abrir.
        - **Se a 5 foi fechada por engano e reaberta para a mesma mesa, a conta se parte em duas.** É o que a decisão de 2026-07-29 queria evitar.
    Recomendação, que fica para o dono decidir e não foi implementada: comparar a mesa do pedido com a da comanda aberta. Iguais, juntar, como hoje. Diferentes, não juntar nem abrir sozinho. O pedido iria para o quadro "Um pedido não entrou na comanda", no computador, e uma pessoa decidiria lendo de quem ela é. Mexe em `encaixarPedidoDoPalm` (`src/features/ponte/regras/ponteComandas.js`) e em `usePonteLocal.js`, fora do território.
16. **Transferir tudo pela Frente de Caixa com item ainda no carrinho** volta para a lista, e o item do carrinho some sem aviso. É anterior e não depende de a comanda ter fechado: `handleTransferir`, no fim, não olha o carrinho. Recomendação: a mesma pergunta do Voltar antes de sair da comanda.
17. **A transferência que a versão antiga do app deixou na fila** não tem a marca, e continua como no ajuste 2: os itens saem da origem e aparecem no quadro do pedido que não entrou, com Descartar. Vale só para o que estava na fila de um aparelho no dia em que ele atualizar. A versão antiga perdia esses itens calada.
18. **Com uma espera parada na lista, o pedido da mesa espera.** "Pôr na comanda", na aba Comandas, pede a lista de esperas vazia, e a espera de uma comanda que fechou conta como cheia. A frase manda resolver a lista, e a pessoa resolve. É `src/features/qrNaMesa/`, fora do território. Recomendação: contar só as que vão no lote (`vaiNoLote`, em `esperaParada.js`).
19. **A espera parada vence em duas horas**, como toda espera (rodada 281). O pedido some do celular, e a tela avisa quantos venceram.
20. **Transferir sem internet para uma comanda nova que o banco recuse abrir.** A abertura recusada de vez sai da fila, como toda abertura, e os itens já saíram da origem. A marca só cobre a comanda que já existia: desde a seção 20 a gravação que tira da origem também a leva, mas para dizer para onde os itens foram, e não para esperar a abertura. Não se conhece um caso: a mensalidade em atraso para a fila antes.
21. **O quadro da transferência diz como estava quando ela foi desfeita.** Se a Comanda 5 for cobrada ou cancelada depois, ele continua dizendo que os itens "continuam na Comanda 5" até alguém tocar em Entendi. Quem cancelou já leu que eles tinham voltado (seção 18), e os itens foram na conta certa. Recomendação: conferir a comanda de origem ao desenhar o cartão, se incomodar.
22. **A comanda cobrada sem internet logo depois de uma transferência sai das abertas por último,** seja ela a de onde os itens saem ou a que os recebe (seção 19). Enquanto a transferência não tem resposta, os outros aparelhos ainda a veem aberta. Com internet é a mesma passada; com um erro passageiro do servidor, um minuto a mais. Na frente, o que já foi pago voltava para a comanda (seção 18).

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
- 31. Com o link voltando no meio da transferência, **o que estava na fila** está num lugar só, na comanda ou no aviso. O que já tinha sido pago na origem é o resíduo 11. Prova: `telas`, "e o link que volta no meio: a Cerveja não some" (três casos).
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

## 16. Ajuste 2 da revisão
O revisor achou duas regressões que ainda perdiam o pedido ou o punham na conta de outro, e seis menores. Todos confirmados no código, com teste que falhava antes, e todos corrigidos. Nenhuma discordância.

**1. O pedido do Wi-Fi do caixa caía calado na conta de outro cliente.** Regressão do ajuste 1: ao descobrir que a 5 fechou, a comanda da Ana entrava na lista da tela, e a Ponte, 5 segundos depois, punha nela a Cerveja da mesa 3.
- **Escolhida a saída (a):** a comanda reaberta não entra na lista quando quem grava é a Ponte, e o pedido abre a dele, com a mesa dele. No celular e na Frente de Caixa a pessoa lê de quem é a comanda antes do segundo toque. (No celular, só desde a seção 21: o segundo toque dado no instante em que a frase aparecia valia como lido.) Na Ponte ninguém lê nada, e o pedido na conta de outro é o erro caro da seção 9. A comanda separada aparece, e o caixa não fecha com ela aberta.
- A regra de juntar pelo número, quando o computador já sabe da comanda, continua como o dono decidiu. O preço de cada lado e a recomendação estão no resíduo 15.

**2. Na Frente de Caixa o carrinho ainda se esvaziava, com o aviso dizendo que o pedido continuava nele.** A comanda some da lista enquanto a gravação ainda espera o banco, a tela se desenha nesse meio, e o efeito que reage à comanda que sumiu limpava tudo. O mesmo na passada comum do reenvio, com alguém montando o pedido.
- Esse efeito agora usa o mesmo caminho da gravação (`seguirSemAComanda`): o que está no carrinho fica, numa comanda nova só da tela, com o aviso fixo. Sem nada no carrinho, a tela volta para a lista com a frase de sempre. Resolve também o resíduo 2, o do tempo real.
- Ele espera a mudança de mesa e a de cliente terminarem, para sair um aviso só.
- Se a lista já tem a comanda reaberta, o aviso diz de quem ela é.
- As janelas de transferir e de cancelar fecham: falavam de uma comanda que não existe mais. A pergunta de sair também, para o aviso ser lido, e o Sair pergunta de novo.
- **Achados no caminho, com a mesma raiz:** o item que o leitor de código de barras põe enquanto a mesa é gravada também sumia, e o carrinho se perdia quando a transferência descobria que a origem tinha fechado.

**Menores**
- **Transferir com o reenvio da fila passando.** O pedido não subia por ali, e a transferência entendia que faltava internet: gravava o destino na frente, e a Batata já paga entrava também na 8. Agora a tela pede para esperar, com a frase que o celular já usa, e a janela continua aberta. Sem internet, continua indo para a fila.
- **"Lançar de novo" que ia para a fila sumia pela irmã** que está em outra comanda. A marca `transferencia` virou `jaLancados`, que diz o que ela é: os itens já tinham sido lançados antes, e achar um igual não prova nada. O relançamento também a leva.
- **Descartar confere as comandas já tentadas.** Se o pedido entrou numa delas, a tela diz em qual, e o histórico não registra um descarte que não houve. Se só uma parte entrou, sai só o resto, e as duas coisas são ditas. Uma aba por vez, como no lançar.
- **O login conferido também depois da segunda leitura** do reenvio.
- **A frase da comanda já reaberta, quando se gravava a mesa ou o nome,** serve para quem estava lançando pelo celular: "Nada foi gravado. Se é nela mesmo, tente de novo. Se não, escolha outra comanda." O celular não foi mexido.
- **Este spec:** as seções 13 (a 343 já está na `main`, e o conflito é um só) e 14.

**Critérios novos**
- 41. O pedido do Wi-Fi do caixa para um número que já é de outro cliente, sem o computador saber, abre a comanda dele, com a mesa dele, uma vez só, com um papel na cozinha, e nada entra na do outro. Prova: `pedidoEmComandaFechada.ponte.test.jsx`, "sem este computador saber..." e, no provedor, "o pedido do Wi-Fi do caixa não a traz para a tela".
- 42. Com pedido da comanda na fila, item no carrinho e o banco demorando, mudar a mesa, tirar o cliente ou o reenvio passar deixam o item no carrinho, com um aviso só, e o próximo Lançar abre a comanda com ele. Prova: `telas`, "a comanda que some da lista com item no carrinho", os quatro primeiros.
- 43. O tempo real que avisa que ela fechou também não leva o carrinho. As janelas de transferir, de cancelar e a pergunta de sair fecham, e o aviso diz de quem ela é se já foi reaberta. Prova: no mesmo grupo, "pelo tempo real..." e "e se a lista já tem a comanda reaberta..."; `DesktopLayout.sairComCarrinho.test.jsx`, "a pergunta fecha...".
- 44. Transferir com o reenvio passando pede para esperar, não grava nada no destino, e o toque seguinte transfere. Sem internet, vai tudo para a fila, na ordem, como antes. Prova: `telas`, "com o reenvio da fila passando na mesma hora" (dois casos) e "sem internet, tudo vai para a fila...".
- 45. Transferir de uma que fechou, com item no carrinho, não o perde. Prova: `telas`, "de uma que outro aparelho já fechou, com item no carrinho...".
- 46. "Lançar de novo" com a internet caindo, numa comanda que fecha também, volta para o aviso, e o aviso diz que não sabe. Prova: "lançado de novo com a internet caindo...".
- 47. Descartar o que uma tentativa anterior já tinha lançado, com a comanda aberta ou paga, diz onde ele está e não registra descarte. Em parte, descarta só o que faltava. Sem conseguir conferir, ou com outra aba no meio, ele continua guardado. Prova: "Descartar o que uma tentativa anterior pode ter lançado" (seis casos).
- 48. O login de outro estabelecimento que entra entre uma leitura e a outra do reenvio deixa a operação na fila, sem carimbo. Prova: "o login de outro estabelecimento que entra entre uma leitura e a outra...".
- 49. Lançar pelo celular com o nome preenchido, numa que já foi reaberta: a frase diz o que fazer, o carrinho fica, e nada muda na do outro. Prova: `telas`, "lançando com o nome preenchido...".

**Verificação do ajuste**
- **Testes novos vistos falhando antes**, contra o código que a revisão leu: 24 dos novos e dos reescritos falham, pelo motivo certo (a Cerveja na conta da Ana, o carrinho vazio com o aviso dizendo que ele continuava cheio, a 8 com a Batata já paga, a fila vazia com a Picanha em lugar nenhum, o descarte escrito para um pedido que estava na comanda, o aviso falso por causa do outro login). Os outros protegem o que já valia e não podia mudar.
- **25 testes a mais:** 13 nas telas, 10 no provedor e 2 na Ponte. Reescritos: a frase da mudança de mesa, a marca da operação que mudou de nome, e o do Sair com a comanda encerrada, que passou a cobrar que o item fica. O banco de mentira ganhou o atraso das respostas (`atraso`): sem ele, as respostas chegam juntas, a tela não se desenha no meio da gravação, e o defeito 2 não aparece.
- **Cada trava nova tirada de propósito reprova a suíte:** 19 de 19. Uma tinha sobrado, a que separa "o reenvio está passando" de "sem internet", e ganhou o teste da transferência feita sem internet.
- **Lint** sem erro, **build** limpo, **sem migration** e sem cenário de banco. **Suíte** inteira verde no código final, 15.946 testes em 921 arquivos. Numa passada anterior, com a máquina dividida com outra rodada, `src/lib/manuaisRotulosGuard.test.js` estourou os 5 segundos, e passou sozinho.

## 17. Ajuste da revisão (ajuste 3)
Onze pontos, com a base já junta à `main` com a rodada 343. Todos confirmados no código, com teste que falhava antes. Nenhuma discordância. A numeração dos ajustes segue a do spec: este é o terceiro.

### Os pontos, como vieram
1. **(segurança, média) A transferência que não aconteceu tira item da conta pelo Descartar, sem senha.** O caixa, sem internet, transfere Cerveja x3 da 5 para a 6. A 6 fecha em outro aparelho. No reenvio, a metade do destino virava pedido guardado, a que tira da origem subia assim mesmo, e quem tocasse em Descartar, garçom inclusive, fazia três cervejas servidas sumirem da conta. Tirar item lançado exige senha do gerente ou do administrador (GMC09). Saída pedida: dar no mesmo que com internet, com os itens na origem e a tela contando, e o que a pessoa fez depois na origem valendo. Se a gravação da origem já subiu, ou não dá para separar, um cartão sem descarte, com pôr de volta ou lançar na outra. O garçom vê e chama.
2. **(segurança, baixa) O item já pago na origem.** Com as duas pagas em outro aparelho, o aviso afirmava "não entrou em conta nenhuma", e Lançar de novo cobrava duas vezes.
3. **(segurança, média) Celular, a lista de espera.** A espera que voltou com a comanda já de outro cliente ia junto no próximo "Enviar todos", para a conta dele. Saída pedida: fora do lote até a pessoa decidir, com pôr na comanda e trocar a comanda, e a marca sobrevivendo a recarregar.
4. **(segurança, média) Frente de Caixa, o Voltar.** O aviso mandava voltar e lançar em outra, e o Voltar oferecia primeiro "Lançar e sair", que põe na conta do outro cliente. A outra saída apagava os itens. Saída pedida: lançar em outra comanda levando o carrinho, e "Lançar e sair" fora da frente e dizendo em qual conta põe.
5. **A pergunta do Finalizar e o toque que já ia sair.** Com a pergunta aberta, a 5 virava a 5 da Ana por baixo, e o "Sim, finalizar" gravava na conta dela. O toque dado no instante do aviso valia como lido. As janelas de cancelar, da mesa e do cliente ficavam abertas.
6. **Finalizar depois do aviso trocado** dizia que a comanda foi encerrada em outro dispositivo, com o item gravado nela.
7. **(segurança, baixa) O nome do cliente no serviço de erros**, pelo console do celular e da Ponte.
8. **A mensalidade em atraso:** (a) a frase certa nunca aparecia na hora; (b) a releitura vazia dizia que a comanda foi fechada; (c) Descartar registrava um descarte que não houve.
9. **Comanda que não existe mais não é comanda em uso:** o carrinho se perdia na Frente de Caixa, e o celular pedia a trava 11 vezes por segundo.
10. **"Nada foi transferido"** não aparecia com item no carrinho.
11. **O spec:** os resíduos 3 e 15, a frase da 343, e o que este ajuste tornasse falso.

### O que mudou
**1. A transferência na fila.** As gravações da transferência levam uma marca em comum, com a origem, o destino, e em qual linha do destino cada item entrou.
- Quando o destino já fechou, a gravação que tiraria os itens da origem sai da fila, e a que apagaria a origem vazia também. Se uma parte dos itens já tinha seguido para uma terceira comanda, ela passa a tirar só essa parte.
- O que a pessoa fez depois na origem continua valendo. O lançamento que tinha partido da comanda com duas cervejas passa a partir de três: sem isso, ele baixaria a terceira.
- **Nada sai da origem antes de se saber do destino.** Os passos sobem na ordem, também quando um lançamento manda a fila de uma comanda só, e quando a internet volta no meio da transferência. É o que faz o cartão com os dois botões quase nunca aparecer: ele fica para quando a gravação da origem já não está na fila.
- A comanda volta para a tela na hora, também a que tinha saído dela por ter ficado vazia.
- A pessoa que estava transferindo outra coisa dali lê que os itens voltaram, e confere antes de transferir de novo.
- O quadro é outro, "Uma transferência não aconteceu", com "Entendi". Não há Descartar em lugar nenhum dele. O garçom não tem botão, só a frase que manda avisar o caixa ou o gerente.

**2. O item já pago.** Na transferência com a marca, o app olha a origem: se ela também fechou com os itens, a tela diz que eles ficaram nela. No que não tem a marca, a cópia do arquivo volta a valer como sinal, e o quadro deixa de afirmar "não entrou em conta nenhuma" quando não sabe.

**3. A espera parada.** (A mesa e o nome que vão com a troca mudaram na seção 19.) Na linha dela ficam a frase e os dois caminhos. "Pôr na Comanda 5, mesa 8, Ana" ou "Abrir a Comanda 5 de novo" pergunta ao banco antes, e se a comanda mudou de mão o botão muda e espera outro toque. "Trocar a comanda" abre o número ali, diz de quem é a digitada, e leva os itens, as observações, as escolhas, e a mesa e o nome que a pessoa escreveu para este pedido. Com a comanda de outro cliente, quem fica em destaque é trocar. Um pedido novo de outra comanda sai na hora. Um pedido novo da mesma comanda não se mistura com a parada.

**4. Lançar em outra comanda.** Escolhida uma faixa no alto do pedido, com o botão ao lado da frase, e não só dentro do Voltar: é onde a pessoa está lendo, e a ação fica a um toque. A faixa ficou no lugar do aviso fixo quando o número já é de outro cliente, porque no tablet o aviso ficava em cima do botão. A janela pede só o número. Nada é gravado nela: a tela passa para a comanda escolhida, com o que ela já tem, e o "Lançar pedido" continua sendo o toque que grava. O banco é perguntado antes, para a que esta tela não conhece, a que está em uso e a que já fechou. O Voltar tem o mesmo botão na frente, com o foco, e "Pôr na Comanda 5, mesa 8, Ana, e sair" depois.

**5 e 6.** A pergunta do Finalizar guarda de qual comanda é, e some quando a da tela muda. Enquanto o aviso tem menos de 800 ms na tela, Lançar, Finalizar e "Pôr e sair" não fazem nada: é a mesma guarda do toque repetido que o pedido da mesa usa. As janelas fecham todas juntas. A comanda achada pelo número entra na lista da tela, nos dois caminhos.

**7.** `comanda_fechada` e as outras recusas do dia a dia não vão para o console. O resto vai com código e resumo, no celular, na Ponte e no provedor, que também escrevia o objeto inteiro.

**8.** A frase da mensalidade aparece na hora, nas duas telas. A lista inteira que volta vazia não prova nada: a tela pergunta ao banco antes de afirmar, também quando só havia uma aberta. Descartar e Lançar de novo dizem que não dá para conferir, e o pedido fica guardado.

**9.** A trava separa a comanda que não existe da que está em uso. Na Frente de Caixa, confirmado que ela fechou, o carrinho continua. A nova tentativa na hora só acontece quando a trava de outra pessoa passa de ativa para livre.

**Achados no caminho**
- **O nome do cliente de outro estabelecimento podia aparecer no aviso da Frente de Caixa:** a procura pelo número não conferia o login depois da resposta. Conferido agora.
- **As duas comandas fechadas, com um pedido que nunca chegou ao banco** (lançado e transferido sem internet): ele não está em conta nenhuma, e a tela oferece lançar, em vez de só contar.
- **O destino que recusa os itens por outro motivo** também não os tira mais da origem. Aqui ele saía da fila sem a pessoa saber: desde o segundo ajuste da revisão há um cartão (seção 18).

### Critérios novos
Sem arquivo dito, `src/features/comandas/transferenciaQueNaoAconteceu.test.jsx` (nas telas de verdade). `fechou` é `src/features/pdv/desktop/PDVView.comandaQueFechou.test.jsx`, e `espera`, `src/pages/MobilePage.esperaDeComandaFechada.test.jsx`.

- 50. A transferência sem internet para uma comanda que fechou deixa os itens na origem, no banco e na tela, com o aviso e sem descarte. Também com o garçom entrando depois do caixa e um lançamento novo na origem no meio da fila, em parte, com a origem esvaziada, com ela cobrada depois, com uma parte levada adiante, e com um lançamento ou outra transferência antes de o reenvio passar. Prova: "a comanda de destino fechou antes de a fila subir" (onze casos).
- 51. Com as duas fechadas, a tela diz que os itens ficaram na origem, e não oferece lançar. O que não tem a marca diz que não sabe, sem afirmar que não entrou em conta nenhuma. Prova: "a origem também já fechou" e, em `pedidoEmComandaFechada.test.jsx`, "o item já pago na comanda de onde sairia...".
- 52. A espera de uma comanda que fechou fica fora do envio em lote, também depois de recarregar, e um pedido novo de outra comanda sai com ela na lista. Prova: `espera`, "a espera de uma comanda que fechou sai do envio em lote" (cinco casos).
- 53. Pôr na comanda diz de quem ela é, espera a leitura, e não põe se ela mudou de mão, sem internet, com a mensalidade em atraso ou com o login de outro. Trocar a comanda leva o pedido inteiro, e desde a seção 19 não leva a mesa nem o nome que eram da comanda de antes. Prova: `espera`, "pôr na comanda" e "trocar a comanda", e `esperaParada.test.js`.
- 54. Com a comanda da tela já de outro cliente, a faixa e o Voltar levam o pedido para outra, com as observações, a mesa e o nome, seguindo as regras de comanda em uso e de mesa obrigatória. Prova: `fechou`, "a comanda da tela já é de outro cliente..." (onze casos).
- 55. O que estava aberto sobre a comanda que mudou de mão fecha, e o toque que já ia sair não vale. Prova: `fechou`, "o que estava aberto quando a comanda mudou de mão" (sete casos).
- 56. Finalizar depois do aviso trocado vai para a conta da comanda achada, sem dizer que ela foi encerrada, e a de outro estabelecimento não aparece. Prova: `fechou`, "Finalizar depois do aviso".
- 57. O nome do cliente não vai para o console nem para o serviço de erros. Prova: `nomeDoClienteForaDoConsole.test.jsx`, com o serviço de verdade ligado como o app o liga e o que ele manda pela rede, e a Ponte em `pedidoEmComandaFechada.ponte.test.jsx`.
- 58. Com a mensalidade em atraso, a tela diz o porquê no lançar, no finalizar, na mesa, no cliente e no celular; não diz que a comanda fechou; e não registra descarte que não houve. Prova: `fechou`, "com a mensalidade em atraso", `espera`, "sem internet, ou com a mensalidade em atraso...", e, em `pedidoEmComandaFechada.test.jsx`, "com a mensalidade em atraso".
- 59. Entrar numa comanda que não existe mais não perde o carrinho nem diz que ela está em uso, e a trava é pedida uma vez a cada intervalo. A em uso de verdade continua como era, e a aberta aqui sem internet não é dada como fechada. Prova: `fechou`, "entrar numa comanda que não existe mais", e `useTravaComanda.test.jsx`.
- 60. Transferir de uma que fechou, com item no carrinho, diz também que nada foi transferido. Prova: `fechou`, o último.
- 61. Quando os itens já tinham saído da origem, o cartão diz de onde vieram e oferece pôr de volta ou lançar no destino, sem descarte, uma vez só e sem papel novo na cozinha. O garçom não tem botão. Se a internet cai ao pôr de volta, ou o banco recusa, o cartão continua ali. Prova: "os itens já tinham saído da origem" (seis casos).
- 62. O pedido que nunca chegou a nenhuma das duas, e o destino que recusa por outro motivo, não deixam item sem conta. Prova: "as duas fechadas, com um pedido que nunca chegou..." e "o destino que recusa...".
- 63. Os manuais ensinam o caminho novo, a transferência que não aconteceu e a espera parada. Prova: `transferir.test.js` e `cargosDoManual.test.js`.

### Por que é intuitivo
- **O botão está ao lado da frase que manda usar ele**, e a ação que põe o pedido na conta de outro nunca é a que está em destaque.
- **O botão diz em qual conta põe**, com a mesa e o nome.
- **Na transferência que não aconteceu quase nunca há o que fazer:** a frase diz onde os itens estão, e um "Entendi" basta.
- **A tela só afirma o que o banco confirmou.** Na dúvida, ou não diz nada, ou diz que não sabe.

### Medidas no Chrome
App de verdade, com o banco falso do roteiro. Nenhuma sobra na largura em nenhuma.

| O quê | Medida |
|---|---|
| A faixa em 1366x768 e em 768x1024 | 1146 x 93 e 588 x 196, com o botão de 250 x 48 à vista |
| A janela do número | 400 x 289, campo de 342 x 52, botões de 71 de altura com o nome da comanda em duas linhas |
| O Voltar com a comanda de outro | 400 x 500, os quatro botões de 342 x 52 |
| A espera parada em 360x640 e em 390x844 | frase inteira, dois botões de 44 de altura na largura da linha, tudo à vista |
| Trocar a comanda | campo de 48 e botão de 44; em 360 a lista rola até ele |
| O quadro das transferências em 360 e em 1366 | 336 x 524 com dois cartões sem botão, e 380 x 648 com os dois tipos, no canto direito |

### Revisão de segurança
As skills `security-review` e `security-audit` (modo guia) foram o método, sobre o que este ajuste muda:
- **Tirar item da conta:** nenhum caminho do app tira item lançado sem senha. O quadro das transferências não tem descarte, e a fila não sobe a gravação que tira da origem sem a do destino ter sido aceita. Isso só valia para as gravações com a marca da transferência: um lançamento feito depois na mesma origem levava a quantidade baixada na frente. Fechado no segundo ajuste da revisão (seção 18). A trava de verdade continua no banco (GMC09).
- **Isolamento entre estabelecimentos:** toda leitura nova confere o login antes e depois da resposta, e a operação da fila e o aviso são só do estabelecimento carimbado nela. Foi aqui que apareceu o nome do cliente de outro no aviso, corrigido.
- **Dado pessoal:** nada novo vai para log, console ou serviço de erros. A marca da transferência guarda no aparelho a mesa e o apelido das duas comandas, como a operação da fila já guardava.
- Nenhuma vulnerabilidade alta ou média restante no que este ajuste muda. Os dois últimos achados da lista acima saíram desta passada.

### Verificação do ajuste
- **Testes novos vistos falhando antes**, contra o código que a revisão leu, pelo motivo certo (a Cerveja fora da Comanda 5, a da Ana com o pedido de outro, o carrinho vazio com "está em uso por outra pessoa", o nome da cliente no que sai para o serviço de erros): 19 dos 21 primeiros da transferência, 29 dos 31 da Frente de Caixa, 17 dos 18 da espera, 3 dos 4 da trava, os 3 do console e os 4 dos manuais. Os que já passavam protegem o que não podia mudar. Os achados da revisão de segurança também nasceram de teste falhando.
- **118 testes a mais.** Reescritos porque a regra mudou: os da frase com a comanda já de outro cliente, que agora é da faixa; o da Batata levada para uma comanda que fechou, que agora nem sai da 5; e os que tocavam em Lançar no mesmo instante do aviso, que ganharam o tempo de ler. O banco de mentira ficou mais fiel: recusa a trava em uso, recusa ao garçom tirar item, e a exclusão não leva o que não conhecia.
- **Cada trava nova tirada de propósito reprova a suíte:** 46 de 46. Três tinham sobrado na primeira passada, e ganharam teste.
- **Lint** sem erro, **build** limpo, **sem migration** e sem cenário de banco. **Suíte** inteira verde no código final, 16.145 testes em 935 arquivos, no limite de tempo de sempre.
- **Fluxos no navegador** (`npm run fluxos`): 11 de 13 passam. Os dois que falham, abrir e fechar o caixa, são os mesmos da seção 12.

## 18. Segundo ajuste da revisão
O revisor independente do ajuste 3 pediu um ponto obrigatório e quatro menores, todos provados com sonda. Todos confirmados no código, com teste que falhava antes, e todos corrigidos. Nenhuma discordância, e nenhum menor ficou como resíduo.

### Os pontos, como vieram
1. **(obrigatório) Celular, o toque em "Pôr na Comanda 5, mesa 8, Ana" lia o banco sem a tela mudar.** A lixeira, o "Trocar a comanda" e o próprio botão continuavam ligados, e a resposta enviava a espera do toque. Trocando para a 8 no meio, a Cerveja ia para a conta da Ana e para a 8. Tocando na lixeira, ela ia assim mesmo.
2. **A ordem só valia para as gravações com a marca da transferência.** Um Suco lançado depois na 5 subia na frente, com a quantidade já baixada, quando a leitura do arquivo falhava uma vez.
3. **Cancelar a 5 com a transferência na fila** cancelava também as três cervejas que tinham voltado, com a janela mostrando só a Batata.
4. **Com duas comandas 5 abertas**, o botão dizia a do Beto, e o pedido ia para a da Ana.
5. **O banco recusava o destino, e ninguém ficava sabendo**, quando quem mandava a fila era um lançamento na origem.

### O que mudou
**1. A espera que está sendo conferida.** A tela guarda qual é, e o botão dela diz "Conferindo…" e depois "Enviando…", com a escrita das outras frases da mesma lista. Até a resposta, a linha dela inteira fica parada (pôr, trocar, lixeira e "Tirar do pedido"), e também o "Enviar todos" e o pôr de outra espera parada. Trocar ou tirar as outras continua valendo (trocar só passou a valer na seção 19).
- Antes de enviar, o app procura a espera na lista de agora, na mesma versão e ainda parada. Se ela não está lá, nada é enviado. Se a tela saiu, também não: quem voltar encontra a espera.
- Quem envia é o envio de agora, e não o do toque: se outro pedido começou a ser lançado com a lista fechada, a linha diz "Este pedido ainda não foi lançado. Toque de novo."
- Os dois botões ficam um embaixo do outro com qualquer texto. "Conferindo…" é curto, e o de trocar subia para o lado, embaixo do dedo.

**4. O pedido vai para a comanda que o banco acabou de dizer**, pelo id, e não para a que a lista mostra com o número. "Abrir a Comanda 5 de novo" abre, sem procurar outra.
- **Achado no caminho:** a comanda que este celular abriu sem internet e ainda não subiu o banco não conhece, e o pedido entrava nela calado. Agora a linha diz de quem ela é e espera outro toque.

**2. A fila.** A gravação de itens de uma comanda, com marca ou sem, espera quando há antes dela uma que tira itens da mesma comanda e ainda não teve resposta.
- **Achado no caminho, criado por esta correção:** a comanda cobrada depois do Suco subia na frente dele, e o Suco já pago entrava sozinho na 5. A exclusão também espera a vez dela.

**3. O cancelamento.** Se o envio da fila devolveu itens para a comanda, nada é cancelado: "Uma transferência de antes não aconteceu, e os itens dela voltaram para a comanda. Nada foi cancelado. Confira e cancele de novo." A janela continua aberta, já com a contagem de agora. Isso só era verdade na da comanda inteira: a do item apontava para o lugar, e o segundo toque cancelava outro (seção 19).
- Se ainda não se sabe (o servidor não respondeu, ou o reenvio está passando), a frase pede para esperar. Sem internet, com a mensalidade em atraso ou com a comanda já fechada, vale a frase de sempre de cada caso.
- **Achado no caminho, com a mesma raiz: o cancelamento de um item.** De três cervejas, uma foi para a 6 sem internet, e as duas que a tela mostrava eram canceladas com senha. O cancelamento passava na frente da fila, e a quantidade da transferência era gravada por cima. Agora ele também espera. Vale para a Frente de Caixa, a tela de finalizar e o celular, que chamam a mesma ação.

**5. O destino recusado vira cartão**, no reenvio e no lançamento: "A transferência da Comanda 5 para a Comanda 6 não aconteceu: o sistema não conseguiu pôr os itens na Comanda 6. Os itens continuam na Comanda 5. Se precisar, transfira de novo." Se este aparelho já tinha cobrado a 6 com eles, ou os levado dela para outra, a última frase manda conferir (seção 19). O suporte é avisado uma vez, por quem recebeu a recusa. Escolhido o cartão, e não só o aviso ao suporte, porque a pessoa viu a transferência acontecer e os itens voltaram para a comanda.
- A comanda que recusou continua aberta: dela ainda se transfere, e a frase não diz que ela fechou.
- **Achados no caminho:** com a origem já fechada e um pedido que nunca chegou a ela, a recusa apagava os itens sem ninguém saber. Agora o cartão oferece lançar, e só o que não foi pago na origem. E a leitura da origem que falhava passava por origem fechada: agora a operação espera a próxima passada.

O manual do caixa ganhou as duas frases novas: a do sistema que não conseguiu pôr os itens, e a do cancelamento que pede para conferir.

### Critérios novos
`espera` é `src/pages/MobilePage.esperaDeComandaFechada.test.jsx`, `gancho`, `src/pages/mobile/hooks/useEsperaParada.test.jsx`, `lista`, `src/pages/mobile/sheets/comanda/EsperasSheet.parada.test.jsx`, e `transferência`, `src/features/comandas/transferenciaQueNaoAconteceu.test.jsx`.

- 64. Enquanto o banco responde de quem é a comanda, a linha diz que está conferindo, e nada que mudaria o pedido funciona. Com a troca, a lixeira ou o Enviar todos no meio, o pedido fica numa conta só. Prova: `espera`, "enquanto o banco responde de quem é a comanda" (cinco casos, com o banco demorando), e `lista`.
- 65. A espera que mudou, saiu da lista ou deixou de estar parada durante a leitura não é enviada, nem a de uma tela que saiu. Prova: `gancho`.
- 66. O pedido entra na comanda que o botão disse, também com duas abertas com o mesmo número, uma delas em uso, e com uma aberta neste celular que ainda não subiu. Prova: `espera`, "o pedido entra na comanda que o botão disse" (quatro casos), e `gancho`.
- 67. Com um erro passageiro do servidor, o que foi lançado ou cobrado na origem depois da transferência espera a vez dele, e nenhum item sai da conta nem volta para ela. Prova: `transferência`, "com um erro passageiro do servidor..." e "e a comanda cobrada depois do lançamento...", e `transferenciaNaFila.test.js`, "a gravação de depois na mesma origem...".
- 68. A senha cancela o que a tela mostra, na comanda inteira e no item, com a transferência aceita, desfeita ou sem resposta. No item, só ficou verdade com os critérios 71 a 74. Prova: `transferência`, "cancelar a comanda de origem..." (sete casos) e "cancelar um item..." (dois).
- 69. O destino que recusa os itens mostra o cartão e avisa o suporte uma vez, nos dois caminhos. Nada se perde com a origem fechada. Prova: `transferência`, "o destino que recusa os itens por outro motivo" (quatro casos), `avisoDaTransferencia.test.js` e `comandaQueSaiu.test.js`. Substitui a segunda metade do critério 62.
- 70. O manual do caixa diz o que fazer nos dois casos. Prova: `transferir.test.js`.

### Por que é intuitivo
- **O toque responde na hora:** o botão que a pessoa tocou diz o que está acontecendo, no mesmo lugar.
- **O que não pode ser feito agora está parado**, em vez de aceitar o toque e fazer outra coisa.
- **O botão diz em qual comanda põe, e é nela que põe.**
- **Nada volta para a conta sem a tela contar**, e a frase diz o próximo passo.

### Medidas no Chrome
App de verdade, com o banco falso do roteiro respondendo em 4 segundos.

| O quê | 360x640 | 390x844 |
|---|---|---|
| "Pôr na Comanda 15, mesa 8, Ana", "Conferindo…" e "Enviando…" | 288 x 44, sempre no mesmo lugar | 318 x 44, sempre no mesmo lugar |
| "Trocar a comanda", nos três momentos | 288 x 44, sem se mover | 318 x 44, sem se mover |
| Lixeira e "Enviar todos" | 44 x 44 e 318 x 44, parados | 44 x 44 e 348 x 44, parados |
| Sobra na largura da página | 0 | 0 |

### Revisão de segurança
As skills `security-review` e `security-audit` (modo guia) foram o método, sobre o que este ajuste muda:
- **Tirar item da conta:** a fila não tem mais caminho que baixe a quantidade antes de o destino responder, com marca ou sem. A senha do gerente vale só para o que a janela mostra, na comanda e no item. O cartão novo também não tem descarte.
- **A senha** vai direto ao banco, como antes, e não passa pela fila nem pelo registro de erros.
- **Isolamento entre estabelecimentos:** a leitura da origem confere o login depois da resposta também na recusa, e a busca na fila deste aparelho é só do estabelecimento da sessão. A comanda lida pelo número só é usada depois de o login ser conferido, e a tela guarda dela o resumo. (Na busca que o celular faz antes de lançar, só desde a seção 21.)
- **Dado pessoal:** a recusa vai para o serviço de erros com o código e a mensagem, sem o detalhe do banco, que traz a linha inteira.
- Nenhuma vulnerabilidade alta ou média no que este ajuste muda.

### Verificação do ajuste
- **Testes novos vistos falhando antes**, contra o código que a revisão leu, rodado numa cópia à parte: 41 dos 51 novos e reescritos falham, pelo motivo certo (a Cerveja na conta da Ana com a espera já tirada da lista, a do Beto na da Ana, a 5 com duas cervejas no lugar de três, o cancelamento que levava o que voltou, a recusa sem quadro nenhum). Os outros protegem o que não podia mudar. O da conta cobrada depois do lançamento, com a Comanda 6 aberta, passa nos dois códigos e falhava com a correção do ponto 2 sozinha.
- **49 testes a mais.** Reescritos porque a regra mudou: o do destino que recusa, que agora cobra o cartão, o aviso ao suporte uma vez só e a fila vazia depois do Entendi; e o da origem que não dá para ler, que passou a valer também na recusa. O banco de mentira ganhou a falha que acontece uma vez (`falhas`), e uma função de resposta que devolve `undefined` deixa o banco responder como sempre.
- **Cada trava nova tirada de propósito reprova a suíte:** 44 de 44. Três tinham sobrado na primeira passada, e ganharam teste.
- **Lint** sem erro, **build** limpo, **sem migration** e sem cenário de banco. **Suíte** inteira verde no código final, 16.194 testes em 938 arquivos, no limite de tempo de sempre.
- **Fluxos no navegador** (`npm run fluxos`): 11 de 13 passam. Os dois que falham, abrir e fechar o caixa, são os mesmos da seção 12.

## 19. Terceiro ajuste da revisão, depois da junção com a main
A base (`fc0fe746`) já tem a `main` com a rodada 347 e a rodada 349 juntas. Sete pontos, todos confirmados no código, com teste que falhava antes, e todos corrigidos. Nenhuma discordância.

### Os pontos, como vieram
1. **(importante) O cancelamento de item cancela outro item, com a senha do gerente, no segundo toque que a própria tela pede.** Regressão do segundo ajuste, provada com sonda nas telas de verdade contra `dbd2e117` e `9c3158c5`.
   - Frente de Caixa: sem internet, a linha inteira de Cerveja x3 vai da 5 para a 6, e a tela da 5 mostra só a Batata, na posição 0. A pessoa toca em Cancelar Batata e põe motivo e senha. A 6 já tinha fechado, e o link voltou. No primeiro toque nada é cancelado, a janela continua aberta com "Cancelar item? Batata", e a lista atrás já é Cerveja x3, Batata x1. No segundo, `cancelar_itens_comanda` recebe o uid da Cerveja, e o banco fica com Cerveja x2 e Batata x1. No celular, o segundo toque cancela as três cervejas. No código de antes do segundo ajuste, a Batata certa saía no primeiro toque.
   - Motivo: as duas janelas guardam a posição (`confirmExcluir.idx` e `excluindo.indice`) e só montam o pedido na confirmação. `itens_voltaram` muda a lista e não fecha a janela.
   - Na transferência em parte, uma de três, a janela continua com "total: 2" e "Todos os itens serão cancelados" com 3 na comanda, e o segundo toque deixa 1. O teste que havia chamava a ação do provedor direto, e não passava pela janela.
   - Saída pedida: achar o item pelo uid da linha que a janela mostra, com a quantidade máxima da lista de agora, e fechar a janela com a frase se a linha não existe mais, sem cancelar nada. Cobrir a linha antiga sem uid, a transferência em parte, a comanda inteira, e o reenvio que passa com a janela aberta sem a pessoa tocar. Conferir a tela de finalizar e a transferência com senha do celular, e corrigir ou provar que não têm o mesmo risco. Teste pela janela de verdade nas duas telas, com dois toques, conferindo o uid que chegou ao banco.
2. **(menor) Trocar outra espera parada durante a conferência não faz nada, e a tela não diz.** Com a 5 em "Conferindo…", a linha da 8 mantém ligados "Trocar a comanda" e "Passar para a Comanda 12", e o toque é ignorado calado. `trocar()` saía com qualquer espera em curso. No Wi-Fi ruim isso dura até vinte segundos. Saída pedida: guardar em `emCurso` qual comanda está em curso e recusar só ela. Teste com duas paradas.
3. **(menor) A ordem da fila só foi fechada do lado da origem.** Sem internet, 1 Cerveja vai da 5 para a 6, e a 6 é cobrada aqui, com a Cerveja na conta. O link volta, e a gravação da 6 falha uma vez com um erro que não é de rede. A exclusão da 6 sobe na frente. Na passada seguinte a transferência é desfeita, a 5 volta a Cerveja x3, e a Cerveja já paga será cobrada de novo, com o quadro dizendo que quem fechou a 6 foi outro aparelho. Com a recusa definitiva o mesmo, e o quadro diz "Se precisar, transfira de novo". Na cadeia 5, 6 e 7, a Cerveja fica na 5 e na 7. Saída pedida: a exclusão de uma comanda, e a gravação que tira itens dela, esperam também o passo de destino sem resposta. A recusa definitiva com o destino já cobrado aqui não se resolve pela ordem: o quadro precisa mandar conferir se os itens já foram pagos na 6.
4. **(dívida TD123, primeira parte)** A Frente de Caixa não registra a mudança de mesa no histórico de ações, e o celular registra.
5. **(dívida TD123, segunda parte)** Em `updatePending`, a mudança que o banco recusa devolve a comanda inteira de antes, e apaga da tela o que chegou de outro aparelho nesse meio tempo. Devolver só os campos que esta chamada mudou, e conferir se para `items` e `total` o campo velho não apaga o item que o tempo real trouxe.
6. **(resíduo 2 da rodada 349)** A Frente de Caixa grava a observação pela posição da linha. Passar para a chave do item, como no celular.
7. **(a junção)** Conferir o que a 347 pôs com o que a 348 pôs. Em especial, mudar a mesa pelo celular numa comanda com transferência ou lançamento na fila, e numa que fechou em outro aparelho; e a espera parada que tem `daComanda`, ao abrir a comanda de novo, ao trocar de comanda e ao ser posta na de outro cliente. O nome e a mesa do cliente anterior não podem ir para a conta de outro.

### O que mudou
**1. A janela fala da linha.** As duas janelas de cancelar item guardam qual é a linha, e não o lugar dela, e a cada desenho a procuram na comanda de agora pelo uid (`linhaDaJanela`). O nome, os detalhes, a quantidade máxima e o texto do botão são os dela agora.
- **As duas saídas, como pedido.** Com a linha ainda na comanda, a janela continua aberta e o toque seguinte cancela o que ela mostra. Se a linha saiu, nada vai ao banco, a janela fecha e a frase aparece: "Este item já foi cancelado ou mudou em outro aparelho. A comanda foi atualizada, confira e tente de novo."
- **A linha antiga, sem uid**, vale pelo lugar só se o que está nele a tela mostraria igual. Fora dele, só serve a única antiga igual. Na dúvida, a janela fecha.
- **A quantidade.** Na Frente de Caixa a pessoa escolhe quantas, e a escolha fica: com três onde havia duas, "Cancelar tudo" vira "Cancelar 2". No celular a janela cancela a linha inteira, e a senha dada para duas não leva a terceira: se a quantidade mudou sem ninguém ver, o toque diz quantas são agora e espera outro. Se quem descobriu foi o próprio toque, a frase dele basta.
- **No celular a frase do item que saiu aparece na folha da comanda.** Ela saía no aviso verde do alto, que fica atrás do fundo escurecido (medido na rodada 347).
- **Se a comanda da tela fecha com a janela aberta**, na Frente de Caixa, a janela some junto, e quem fala é o aviso da comanda. Ela ficava por cima dele, falando de uma comanda que já não existia.
- **A tela de finalizar não troca o item**, porque casa pelo que ele é, mas tinha a conta velha: "Remover tudo" de duas com três na conta. A quantidade agora é a da conta de agora.
- **A transferência com senha do celular não tem o risco:** ela já guardava a escolha pelo uid, e o banco confere o nome e o preço da linha antiga. Provado com teste.
- **Achado no caminho, com a mesma raiz: a janela Transferir da Frente de Caixa.** Ela guardava a posição, e ali não há senha. Escolhida a Batata, as cervejas voltavam pelo reenvio, e o toque levava uma Cerveja. A escolha agora é da linha, com a mesma regra do celular (`linhasParaTransferir`), e nunca passa do que ela tem.

**2. Trocar outra espera parada** vale na hora, no meio da conferência. Só a que está em curso não troca. O toque que chega com a tela ocupada, com o cardápio ainda carregando, não some mais calado: a linha diz "Este pedido ainda não foi lançado. Toque de novo."

**3. A fila do lado do destino.** O que leva embora itens de uma comanda (a conta cobrada aqui, e a transferência que segue dela para outra) espera o passo que ainda vai pôr itens nela. (Este texto dizia que o lançamento que só acrescenta não precisava esperar, porque leva a mesma linha com o mesmo uid. Não é verdade em dois casos, e a transferência para uma comanda nova também passava na frente. Desde a seção 20 tudo espera.)
- **A recusa definitiva com a 6 já cobrada aqui:** "Os itens continuam na Comanda 5. A Comanda 6 já foi cobrada neste aparelho com eles na conta: confira se já foram pagos antes de cobrar de novo." Com eles já levados para a 7: "Este aparelho já tinha levado itens destes da Comanda 6 para a Comanda 7: confira em qual comanda eles ficam antes de cobrar." Os itens não saem da 5 sozinhos: tirar é cancelamento, com senha.
- **Achado no caminho: a comanda que recusou os itens continuava com eles.** O lançamento feito depois na 6 partia dela já com a Cerveja, e a punha lá: ela ficava na 5 e na 6, com o quadro dizendo que só na 5. Agora as gravações de depois vão sem eles, na fila e na hora, e a tela da 6 também. Transferir dali para outra, ou de outra para ali, pede para conferir.
- **Achado no caminho: cancelar a comanda que ia receber.** A janela mostrava a Cerveja, o banco cancelava a comanda sem ela, e ela voltava para a 5. O cancelamento agora espera também desse lado, e diz quando os itens não vieram.

**4. O histórico.** "Comanda 5 mudou da Mesa 3 para a Mesa 8", com quem mudou, sem o apelido, como no celular. A mesa de antes é a que valia na hora de gravar, e nada é escrito se outra pessoa entrou neste navegador no meio.

**5. A gravação recusada** devolve só o que ela pôs, e que ainda está na tela.
- **Para `items`, o campo velho apagaria, sim, o que o tempo real trouxe.** Decidido: a lista de itens é um campo só, e só volta ao que era se a da tela ainda é a desta gravação. Se ela já é outra, é a do banco, que não tem o que foi recusado. O total segue a lista, e não o valor, porque os dois podem coincidir.
- **O que voltou de uma transferência desfeita** enquanto a gravação esperava também fica. Antes sumia da tela junto.

**6. A observação** é gravada pela chave do item. A posição fica só para o item sem chave.

**7. A junção.** O que foi conferido, e o que saiu:

| O quê | Como estava | Como ficou |
|---|---|---|
| Mudar a mesa com uma transferência que não aconteceu na fila | A comanda voltava do banco para a tela com a mesa de antes por cima da nova, com a frase dizendo a nova | A nova vale, no banco e na tela, e os itens voltam |
| Mudar a mesa sem se saber da transferência | Certo: a mesa sobe, e a quantidade baixada continua esperando | Igual, agora com teste |
| Lançar sem internet, mudar a mesa, e a comanda fechar | O quadro mostrava a mesa velha, e "Lançar de novo" abria a comanda nela | O quadro e a comanda nova têm a mesa e o nome de agora. Vale também para as duas comandas do cartão da transferência |
| Mudar a mesa de uma comanda que fechou, ou que já foi reaberta | Certo: a folha fecha, nada é gravado na do outro cliente, e nada vai para a fila nem para o histórico | Igual, agora com teste |
| Mudar a mesa sem internet e de novo com ela | Certo no celular (rodada 347). Na Frente de Caixa a mesa velha voltava minutos depois | A regra passou para o provedor, e vale nas duas, também para o cliente vinculado |
| A fila que manda a operação como está na vez dela | Certo: a desfeita sai da fila e não vai, e a que mudou vai mudada | Igual |
| Espera parada, "Abrir a Comanda 5 de novo" | Certo: volta com a mesa e o nome de quem estava nela | Igual, agora com teste |
| Espera parada, posta na de outro cliente | A mesa e o nome escritos para o cliente anterior preenchiam a comanda do outro, se ela ainda não tinha | Vão só os itens |
| Espera parada, trocar a comanda | A mesa e o nome que eram da comanda de antes abriam a nova, e substituíam os da outra espera quando as duas se juntavam | Ficam com a comanda de antes. Vão os que a pessoa escreveu para este pedido, e a tela diz antes se a nova abre sem mesa |

- Quem troca a comanda porque o cliente mudou de cartão, e não por ter errado o número, perde a mesa dele e põe de novo. O celular não tem como saber qual dos dois é, e o nome de um cliente na conta de outro é o erro caro. A Frente de Caixa continua levando os dois em "Lançar em outra comanda": ali a pessoa os vê no alto da tela antes de lançar.

### Critérios novos
`linha` é `src/features/comandas/aLinhaDaJanela.test.jsx`; `recusada`, `src/features/comandas/gravacaoRecusada.test.jsx`; `mesa`, `src/features/comandas/mudarMesaComAFila.test.jsx`. `espera`, `gancho` e `transferência`, como na seção 18.

- 71. O segundo toque cancela a Batata que a janela mostra, na Frente de Caixa e no celular, com o uid dela chegando ao banco, também quando o reenvio passou com a janela aberta sem ninguém tocar. Prova: `linha`, "os itens voltam no primeiro toque..." e "o reenvio que passa com a janela aberta..." (dois de cada).
- 72. Transferida em parte, a janela conta as que a comanda tem agora, para mais e para menos, e não diz "todos" com a conta velha. No celular, a senha dada para duas não leva a terceira sem outro toque. Prova: `linha`, "transferida em parte..." (dois), "e se a comanda ficou com menos..." e "e quando quem as descobre é o próprio toque...".
- 73. A linha que saiu da comanda com a janela aberta: nada vai ao banco, a janela fecha, e a frase aparece onde a pessoa está olhando. A comanda que fecha leva a janela junto. A linha antiga é achada pelo que a tela mostra dela. Prova: `linha`, "a linha que saiu..." (dois), "a comanda fecha com a janela aberta..." e "a linha antiga..."; `cancelamentoNaComanda.test.js`, "linhaDaJanela".
- 74. A tela de finalizar conta as de agora, e a da comanda inteira também. A transferência do celular não troca o que foi escolhido, e a da Frente de Caixa deixou de trocar. Prova: `linha`, "a tela de finalizar", "a comanda inteira...", "transferir com a senha..." e "a janela de transferir".
- 75. Com duas esperas paradas, trocar uma vale enquanto a outra é conferida, e o toque que não pode valer é dito. Prova: `espera`, "com duas paradas..."; `gancho`, os três últimos.
- 76. A comanda que ia receber, cobrada aqui ou com os itens levados para outra, espera por eles, e o que já foi pago não volta para a origem. Prova: `transferência`, "a comanda que ia receber já andou neste aparelho", os quatro primeiros; `transferenciaNaFila.test.js`, "na que recebe...".
- 77. Com a recusa definitiva, o quadro manda conferir onde os itens valem, o que foi feito depois na comanda vai sem eles, e cancelar ou transferir a partir dela espera ou pede para conferir. Prova: no mesmo grupo de `transferência`, os oito seguintes, e "com a recusa do banco, um lançamento feito depois na 6..."; `avisoDaTransferencia.test.js`; `transferenciaNaFila.test.js`, "a comanda que não recebeu os itens".
- 78. A mudança de mesa pela Frente de Caixa fica no histórico, sem o apelido, e não fica quando só o apelido mudou, quando o banco recusou, quando a comanda já tinha fechado ou quando outra pessoa entrou no meio. Prova: `mesa`, os seis primeiros de "na Frente de Caixa".
- 79. A gravação recusada não apaga da tela a mesa, os itens nem o total que chegaram de outro aparelho no meio, nem o que voltou de uma transferência. Prova: `recusada` (seis casos).
- 80. A observação fica no item dela, com a lista mudando antes de a tela se desenhar. Prova: `PDVView.observacao.test.jsx`, "a lista muda entre o desenho e a gravação...".
- 81. A mudança de mesa com a fila cheia, e na comanda que fechou, nas duas telas. Prova: `mesa`, "no celular" (cinco casos) e o último de "na Frente de Caixa"; `mesaDaComanda.test.js`, "a mesa e o nome depois de uma operação..."; `comandaQueSaiu.test.js`, "as duas comandas ficam no cartão...".
- 82. A mesa e o nome do cliente anterior não vão para a conta de outro. Prova: `espera`, "a mesa e o nome do cliente anterior" (cinco casos), e `esperaParada.test.js`, "a mesa e o nome que eram da comanda...".
- 83. O manual do caixa diz o que fazer quando a outra comanda já foi cobrada, e quando os itens não chegaram à que está sendo cancelada. Prova: `transferir.test.js`.

### Resíduos novos
23. **Resolvido na seção 21.** A espera que ainda não foi enviada, com a comanda paga e reaberta para outro cliente, e este celular já sabendo, ia no "Enviar todos" para a conta do outro, com a mesa e o nome digitados para o de antes. Agora ela guarda qual era a comanda, e para com a frase e os dois botões.
24. **A espera guarda a mesa que a comanda tinha quando ela foi feita.** Se a comanda mudou de mesa depois, fechou, e a pessoa toca em "Abrir a Comanda 5 de novo", ela abre na mesa velha. A folha mostra a mesa, e o Mudar mesa está ali.

### Por que é intuitivo
- **O que está escrito na janela é o que a senha faz**, mesmo com a lista mudando atrás dela, e quando não dá para garantir isso a janela diz e não faz.
- **Nenhum botão ligado fica mudo:** ou faz, ou a linha diz por que não fez.
- **O quadro diz o próximo passo:** quando mandar transferir de novo levaria a cobrar duas vezes, ele manda conferir, e onde.
- **Antes de trocar a comanda, a tela diz se ela abre sem mesa**, e por onde pôr.

### Medidas no Chrome
App de verdade, com o banco falso do roteiro, e a lista relida com a janela aberta. Nenhuma sobra na largura em nenhuma.

| O quê | Medida |
|---|---|
| Excluir item em 360x640, com a frase da quantidade | cartão de 358 x 431 para 358 x 497, a frase inteira em 316 x 59, os dois botões de 44 à vista, embaixo dela |
| O mesmo em 390x844 | de 388 x 431 para 388 x 497, frase em 346 x 59, botões de 44 à vista |
| A frase do item que saiu, na folha | 318 x 59 em 360 e 348 x 39 em 390, em cima da lista, e "Adicionar itens" no lugar de sempre |
| Trocar a comanda, com "sem mesa" | frase de 288 x 59 em 360 e 318 x 59 em 390, "Passar para a Comanda 30" de 44 de altura; em 360 a lista rola até ele |
| Cancelar item na Frente de Caixa, de "Cancelar tudo" para "Cancelar 2" | cartão de 400 x 585 para 400 x 558 em 1366x768 e em 768x1024; o botão sobe 14 px e continua com 165 x 51 |

### Revisão de segurança
As skills `security-review` e `security-audit` (modo guia) foram o método, sobre o que este ajuste muda:
- **A senha do gerente vale para o que a janela mostra.** É a mudança principal. O pedido vai ao banco com o uid da linha mostrada, e com a quantidade mostrada. A linha que não está mais na comanda não gera pedido nenhum, no provedor, para qualquer tela que chame. A trava de verdade continua no banco (`cancelar_itens_comanda` confere a senha, o uid e a quantidade).
- **Tirar item da conta:** a fila do lado do destino não abre caminho novo. A Cerveja recusada na 6 continua na 5, e o quadro não tem botão para tirá-la. O que sai das gravações da 6 é só o que o banco nunca pôs nela, linha por linha e unidade por unidade.
- **Dinheiro:** o que foi pago na 6 não volta para a 5 por causa da ordem. Quando a ordem não resolve, o item fica na conta, e a tela manda conferir: o erro fica do lado que não perde a venda.
- **Dado de cliente:** a mesa e o nome de um cliente não vão mais para a comanda de outro **quando a espera parada é posta nela, ou trocada de comanda**. Na espera que ainda não parou, eles ainda iam, até a seção 21 (resíduo 23). O apelido continua fora do console e do serviço de erros. Do histórico ele só saiu na seção 21: "Lançar de novo" e "Descartar" o gravavam. As frases novas falam do número da comanda, e não de quem está nela.
- **Isolamento entre estabelecimentos:** o aviso novo da fila só tira itens de uma comanda que a tela já tem, achada pelo id, e não põe nenhuma nela. A mesa que vai para o quadro vem só de operações do mesmo estabelecimento. O histórico da Frente de Caixa confere o login antes de escrever.
- **A fila mora no navegador**, que deixa qualquer um editá-la: nada do que este ajuste lê dela autoriza nada. Os itens e a mesa passam pelas mesmas funções do banco, com as mesmas travas.
- Nenhuma vulnerabilidade alta ou média no que este ajuste muda. O que sobrava de risco de dado de cliente nesta tela, o resíduo 23, fechou na seção 21.

### Verificação do ajuste
- **Testes novos vistos falhando antes**, contra o código que a revisão leu, rodado numa cópia à parte: 66 dos 79 novos e reescritos falham, pelo motivo certo (o uid da Cerveja no lugar do da Batata, "total: 2" com três na comanda, a Cerveja paga de volta na 5, a mesa 3 e o João na comanda de outro, a "alergia a glúten" na Batata, o histórico vazio). Os outros protegem o que não podia mudar.
- **74 testes a mais.** Reescritos porque a regra mudou, cinco: a frase da troca de comanda, que agora fala da mesa (dois), o segundo toque na espera em curso, com uma segunda parada na lista, a transferência sem resposta, que agora é das duas comandas, e o do manual do caixa, que ganhou uma cobrança. Nenhum foi enfraquecido.
- **Cada trava nova tirada de propósito reprova a suíte:** 58 de 58. Quatro tinham sobrado na primeira passada: duas ganharam teste, e duas mostraram código a mais, que saiu (uma delas escondia um caso, que ganhou teste).
- **Lint** sem erro, **build** limpo, **sem migration** e sem cenário de banco. **Suíte** inteira verde no código final, 16.460 testes em 950 arquivos, no limite de tempo de sempre.
- **Fluxos no navegador** (`npm run fluxos`): 11 de 13 passam. Os dois que falham, abrir e fechar o caixa, são os mesmos da seção 12.

### Para o integrador, deste ajuste
**`docs/03_REGRAS_DE_NEGOCIO/PDV.md`:**
- No item do histórico da mesa (rodada 347), trocar "A mudança feita pelo celular, com internet, fica no histórico de ações" por "A mudança feita com internet, pelo celular ou pela Frente de Caixa, fica no histórico de ações".
- Nas comandas, depois do texto da seção 13: "**A senha cancela o que a janela mostra.** Se a comanda muda com a janela de cancelar aberta, ela mostra a linha como está agora. A linha que saiu da comanda não é cancelada, e a janela fecha com a frase."
- E: "**O pedido em espera que voltou porque a comanda fechou** leva só os itens quando é posto na que está aberta: a mesa e o nome do cliente de antes não vão junto. Trocada a comanda, vão a mesa e o nome que a pessoa escreveu para aquele pedido, e não os da comanda de antes." (O texto anterior abria com "A mesa e o nome de um cliente não vão para a comanda de outro", que o resíduo 23 desmente.)

**Backlog:** TD123 resolvida nas duas partes. O resíduo 23, que era a sugestão de item novo, foi resolvido na seção 21.

**Notas de atualização:** "Cancelar um item com a senha cancela sempre o item que a janela mostra, mesmo se a comanda mudar enquanto ela está aberta." e "A mudança de mesa feita na Frente de Caixa também fica no histórico."

## 20. Segundo ajuste da revisão, depois da junção com a main
O revisor independente leu o ajuste da seção 19 (`2d5d29d3`) e pediu um ponto obrigatório e quatro menores. Todos confirmados no código, com teste que falhava antes, e todos corrigidos. Nenhuma discordância, e nenhum menor ficou como resíduo.

### Os pontos, como vieram
1. **(obrigatório) Lançar numa comanda que ainda tem transferência na fila cobra item duas vezes, cobra item que não existe, ou tira item servido da conta, sem senha.** A gravação supõe que a tela já mostra a comanda com a fila aplicada, e isso deixava de ser verdade: abrir a comanda pega a trava, a trava é uma gravação em `pending` que se renova a cada 30 segundos, e o tempo real devolve a linha inteira do banco, que a tela punha no lugar da dela. Com o link do provedor caído e o roteador de pé, o reenvio só passa de minuto em minuto, e entre a volta do link e a passada basta abrir a comanda e lançar.
   - As duas abertas, 1 de 3 Cervejas da 5 para a 6: a 5 ficava com três, e a 6 com uma. A linha inteira: três e três.
   - A 6 já fechada em outro aparelho: a 5 ficava com quatro.
   - A 6 com duas, a que vem soma na mesma linha, e o banco não aceita: a 6 ficava com uma. Uma Cerveja que sempre foi dela saía da conta.
2. **(menor) A transferência que segue da 6 para uma comanda nova** não levava a marca. Com um erro passageiro, a 6 reabria com a Cerveja que já estava na 88. Com a recusa de vez, o quadro mandava transferir de novo.
3. **(menor) O lançamento e a transferência que só acrescentam à comanda de destino** ainda passavam na frente do passo sem resposta. Duas transferências somando na mesma linha da 6: cinco cervejas de seis. Um Suco lançado na 6 levava a Cerveja que o banco recusava em seguida.
4. **(menor) A frase da troca de comanda** dizia a mesa errada quando já havia uma espera para a outra comanda, e não contava que os dois pedidos vão juntos.
5. **(menor) O spec dizia mais do que foi feito:** "a mesa e o nome de um cliente não vão mais para a comanda de outro", com o resíduo 23 mostrando que ainda vão por outro caminho.

### O que mudou
**1. A tela tem sempre o mesmo significado: a comanda do banco, com a fila deste aparelho por cima.** Escolhida a primeira saída que a revisão ofereceu, e não a releitura na hora de gravar. A releitura consertaria o lançamento que chega ao banco, mas não o que vai para a fila com a lista velha dentro, nem o que a pessoa lê e recebe: com a 5 mostrando três cervejas, a conta cobrada seria a de três.
- **A conta é a do banco.** `comOQueFaltaSubir` agora faz com a linha que chega o que a `gravar_itens_comanda` fará com ela quando a fila subir: a linha que a transferência mudou fica como a operação a manda, a que ela tirou sai, a nova entra. A linha em que este aparelho não mexeu continua sendo a do banco. (Não é exatamente a do banco em três casos, todos com outro aparelho ou um garçom mexendo na mesma linha: o resíduo 27 diz quais, e a seção 21 faz a tela se corrigir assim que a gravação sobe.)
- **É a quantidade que a operação manda, e não uma diferença.** Por isso dá no mesmo com a operação já feita: a resposta pode ter se perdido, ou o tempo real ter chegado antes dela, e nada é descontado duas vezes. (Desde a seção 21, duas valem pela diferença: a que esperou o caixa, que é refeita antes de subir, e a conta paga. Com a quantidade guardada, a primeira gravava a de horas atrás.)
- **O que foi cancelado com a senha em outro aparelho não volta para a conta**, e a linha antiga, sem uid, não aparece duas vezes.
- **Vale para tudo que põe uma linha do banco na tela:** o tempo real, a abertura do app, a releitura ao voltar para ele, a resposta do cancelamento de item, a comanda relida porque o item mudou, e a que entra na lista por ter sido achada.
- **Achado no caminho: a comanda procurada pelo número.** Com a 5 levada inteira sem internet, ela sai da tela e continua aberta no banco. Aberta outra vez pelo número, o app a achava lá, com as três cervejas, e o lançamento as punha de volta: três na 5 e três na 6. A busca pelo número devolve agora a comanda com a fila por cima (`buscarComandaAbertaPorNumero`), e quem procura é a Frente de Caixa, o celular e os quadros.
- **Achado no caminho: do lado de quem recebe, com tudo dando certo.** A 6 com duas, mais uma da 5 na mesma linha: o eco trazia duas, e o Suco lançado nela gravava duas. A Cerveja transferida sumia das duas contas. Mesma raiz, mesma correção.
- **Achado no caminho: o eco que chega com a gravação a caminho**, quando ela acaba na fila. A tela ficava sem o que a pessoa acabou de fazer. Agora a fila é posta por cima de novo.
- **A operação que já subiu fica anotada nela mesma** (`subiu`). Ela só sai da fila no fim da passada, e com muita coisa na fila outro aparelho pode mexer na comanda antes disso: o que ele fez é o que vale, e a operação não vai de novo se a página fechar no meio. A marca `resolvida`, que só as transferências tinham, virou esta.

**2 e 3. As gravações dos itens de uma comanda sobem sempre na ordem em que foram feitas.** Enquanto uma não teve resposta, as que este aparelho fez depois na mesma comanda esperam por ela, com transferência ou sem, tirando ou só acrescentando, e a conta cobrada depois também.
- **Achado no caminho, com a sonda ao acaso: um lançamento comum também leva as quantidades de antes.** Um Suco lançado na 5 sem internet, e depois 1 Cerveja dela para a 6. Com um erro passageiro no Suco, a transferência passava na frente, e o Suco voltava por cima com as três: duas para a 5 e uma para a 6 viravam três e uma. Por isso a regra é de toda gravação de itens, e não só das que vêm depois de uma transferência, que era o que a revisão pedia.
- **O preço, decidido:** com um erro passageiro do servidor numa gravação, o lançamento feito depois na mesma comanda chega à cozinha uma passada mais tarde, no máximo um minuto. O papel da Frente de Caixa sai na hora, como sempre. Com internet e sem erro, é a mesma passada.
- **A transferência para uma comanda nova leva a marca da origem**, com o número da nova. O quadro diz "Este aparelho já tinha levado itens destes da Comanda 6 para a Comanda 88: confira em qual comanda eles ficam antes de cobrar." Não foi preciso uma frase sem o número: toda gravação que leva itens embora tem agora a marca.
- **De quebra:** um lançamento na 5, com itens dela indo para uma comanda nova, manda a nova antes de tirar da 5. Antes tirava primeiro.

**4. A frase diz a mesa que a comanda vai ter**, porque pergunta à própria troca. "Já há um pedido em espera para a Comanda 12, e os dois vão juntos. Ela vai ser aberta, na mesa 4." Com a 12 já aberta, a frase dela ganha "Já há um pedido em espera para ela, e os dois vão juntos."

**5.** Corrigidos aqui a frase da revisão de segurança, o texto para o `PDV.md` e o tamanho do resíduo 23, na seção 19.

**O banco de mentira dos testes** ficou como o de verdade em dois pontos: a trava devolve só as quatro colunas que o app pede, e não a comanda inteira, e cada gravação em `pending` pode ecoar pelo tempo real, antes ou depois da resposta (`eco`). Era por falta disso que a suíte não via o defeito.

### Critérios novos
`fila por cima` é `src/features/comandas/comandaComAFilaPorCima.test.jsx`, na Frente de Caixa de verdade, com o eco antes e depois da resposta. `transferência`, como na seção 18.

- 84. Abrir uma comanda com transferência na fila e lançar nela não traz de volta o que foi, não cobra a mais nem tira o que é dela: as duas abertas, em parte e com a linha inteira; o destino fechado; o destino que recusa, com a unidade somada numa linha que ele já tinha, pelo lançamento e pelo reenvio. As duas comandas são conferidas no banco. Prova: `fila por cima`, os sete primeiros de cada momento do eco.
- 85. O mesmo com o lançamento indo para a fila, com a resposta perdida, com a conta recebida, com a comanda aberta outra vez pelo número, e com a página recarregada. Prova: `fila por cima`, os outros do mesmo grupo e "a tela que abre com a fila cheia...".
- 86. Tudo que vem do banco para a tela passa pela fila, e o que já subiu não volta por cima do que outro aparelho fez depois. Prova: `fila por cima`, "o que o banco devolve com um pedido ainda na fila" (quatro casos), "o eco que chega com a gravação a caminho..." e "com a passada ainda no meio..."; `comandasDaFila.test.js`, "comOQueFaltaSubir, com o que uma transferência tira e soma" (oito casos); `comandaQueSaiu.test.js`, "o que já subiu fica anotado...".
- 87. A 6 levada inteira para uma comanda nova espera por ela, com o erro passageiro, e com a recusa de vez o quadro diz o número da nova. Prova: `transferência`, "levada da 6 para uma comanda nova..." (dois) e "ou para a comanda nova...".
- 88. As gravações de itens de uma comanda sobem na ordem: o que só acrescenta também espera, as quantidades de duas transferências na mesma linha somam, e um lançamento que falhou uma vez não volta por cima da transferência feita depois dele. Prova: `transferência`, "o lançamento feito depois na 6 espera...", "duas transferências que somam...", "um lançamento que falhou uma vez..." e "para uma comanda nova, um lançamento na origem..."; `transferenciaNaFila.test.js`, "a ordem dos passos".
- 89. A frase da troca diz que os dois pedidos vão juntos, e a mesa em que a comanda vai abrir. Prova: `esperaParada.test.js`, "com um pedido em espera para ela...", que compara a frase com o que a troca faz.

### Resíduos novos
25. **A gravação que tira da origem, recusada de vez pelo banco.** A outra comanda já recebeu os itens, a operação sai da fila, e eles ficam nas duas contas. O suporte é avisado (`reportarFalha`), e a tela não diz nada: até o próximo aviso do tempo real, mostra a origem sem eles. É anterior, igual no código que a revisão leu (achado com a sonda abaixo). Não se conhece um caso: tirar uma linha é o que o banco menos tem por que recusar, e a recusa ao garçom espera o caixa. Recomendação: um cartão no mesmo quadro, com "confira em qual comanda eles ficam", quando `reenviarItensComanda` recebe a recusa no papel `origem`.
26. **Duas janelas do sistema abertas no mesmo computador.** A fila é das duas, e cada uma tem a sua tela. Se a transferência é desfeita pela passada de uma, a outra só fica sabendo no próximo aviso do tempo real daquela comanda, que com ela aberta vem em até 30 segundos, pela trava. É anterior, e não piora. Recomendação: a janela que desfaz avisar as outras pelo mesmo canal que a fila já usa (`storageIdb.js`).
27. **O que o banco faz com uma transferência em parte feita sem internet, quando mais alguém mexe na mesma linha antes de ela subir.** Provado num Postgres descartável, com as funções de verdade: a 5 com 3 Cervejas, e uma vai para a 7 sem internet.
    - (a) **Outro aparelho cancela uma com a senha.** O banco fica com a linha dele, 2 na 5, e não desconta a que foi: ela está nas duas contas. A tela mostra as 2 o tempo todo.
    - (b) **Quem está no aparelho na hora do reenvio é um garçom.** O banco fica com a maior quantidade, pela mesma regra que protege a lista velha dele: 3 na 5, e uma na 7. Até a seção 21 a tela dizia 2 na 5, e o banco tinha 3. Agora ela mostra 3.
    - (c) **O celular transfere outra da mesma linha para a 6.** O banco acerta, 1 na 5. Até a gravação subir, no máximo um minuto depois de a internet voltar, a tela mostra 2: a marca da transferência do celular fica numa coluna que a abertura do app e a busca não leem. Cobrada nesse minuto, a 5 pagaria uma Cerveja que está na 6. Trazer a coluna para a tela e refazer aqui a conta que o banco faz com ela não cabe em poucas linhas, e ficou de fora.

    (a) e (b) são anteriores a esta rodada, e iguais na `main`. Os três fecham quando a transferência da Frente de Caixa usar a função do banco (resíduo 3 da rodada 342), que já é a saída dos resíduos 6 e 11.

**O resíduo 23** ficou aqui com a correção escrita, porque a rodada 350 mexia nos mesmos arquivos. Foi feita na seção 21.

### Por que é intuitivo
- **O que a pessoa fez não se desfaz na frente dela.** Os itens que ela transferiu não voltam para a comanda porque a internet voltou, e a conta que ela lê é a que vai valer, fora os casos do resíduo 27.
- **Nada novo para aprender:** a tela só passou a mostrar sempre a mesma coisa.
- **Antes de trocar a comanda, a frase conta que já há outro pedido esperando por ela**, e em que mesa os dois vão abrir.

Nenhuma tela mudou de forma. A única diferença à vista é a frase da troca, no mesmo lugar e com a mesma letra. Medida no Chrome com o estilo dela: a mais comprida, com os dois pedidos e sem mesa, tem 288 x 78 em 360x640 e 318 x 78 em 390x844, uma linha a mais do que a de antes. As outras têm até 59 de altura.

### Sonda ao acaso, além dos testes
Um roteiro à parte, que não ficou no código, sorteia 14 passos por vez no provedor de verdade (transferir para outra ou para uma nova, lançar, abrir, reabrir pelo número, cair e voltar a internet, passar o reenvio) e, no fim, soma as cervejas e os sucos de todas as contas. As mesmas sequências contra o código que a revisão leu:

| O que podia acontecer, 500 sequências cada | Contas erradas antes | Agora |
|---|---|---|
| Só este aparelho, sem erro do servidor | 5 | nenhuma |
| Com nulo, leitura que falha e resposta perdida | 11 | nenhuma |
| Com a comanda que recebe fechando em outro aparelho | 8 | nenhuma |
| As duas coisas juntas | 11 | 1, em que o quadro manda conferir: a resposta se perdeu, e a comanda fechou |
| Com a comanda de origem fechando em outro aparelho | 43 | 37, todas com a origem já fechada, que é o resíduo 11 |
| Com recusa de vez do banco | 9 | 8: seis são o resíduo 25, uma é o lançamento recusado de vez, que já saía da fila com aviso só ao suporte, e uma manda conferir |

Com mais 4.000 sequências novas, só no código final, sem a origem fechando e sem recusa de vez: nenhuma conta errada em silêncio. Em nove, a resposta se perdeu e a comanda fechou, e o quadro manda conferir.

### Revisão de segurança
As skills `security-review` e `security-audit` (modo guia) foram o método, sobre o que este ajuste muda:
- **Tirar item da conta sem senha:** era o que o ponto 1 fazia com a Cerveja da 6. A tela não desconta mais o que não tinha somado, e a gravação parte da comanda que o banco vai ter. A trava de verdade para o garçom continua no banco (GMC09).
- **Dinheiro:** o que a tela mostra, o que o Receber cobra e o que o banco grava saem da mesma conta, com o total refeito a partir da lista.
- **Isolamento entre estabelecimentos:** a fila por cima usa só as operações carimbadas com o estabelecimento da sessão. Na busca pelo número, com o do login que o navegador tem, que é o mesmo com que o banco responde.
- **A fila mora no navegador**, que deixa qualquer um editá-la: a marca `subiu` só faz uma operação de itens ou de mesa não ir ao banco, o que quem edita já conseguia apagando-a. A venda não a lê. A exclusão da comanda passou a escrevê-la na seção 21, e só a tela a usa: o reenvio dela continua indo ao banco.
- **Dado pessoal:** nada novo vai para o console, o histórico ou o serviço de erros. A marca da transferência para uma comanda nova guarda no aparelho a mesa e o apelido, como a abertura dela já guardava.
- Nenhuma vulnerabilidade alta ou média no que este ajuste muda.

### Verificação do ajuste
- **Testes novos vistos falhando antes**, contra o código que a revisão leu, rodado numa cópia à parte: 46 dos 51 novos e reescritos falham, pelo motivo certo (a 5 com quatro e com seis cervejas, a 6 sem a que recebeu, a Cerveja na 6 e na 88, o Suco na frente da transferência, a frase com a mesa errada). Os outros protegem o que não podia mudar.
- **47 testes a mais.** Reescritos porque a regra mudou, quatro, em `transferenciaNaFila.test.js`: o lançamento que só acrescenta agora espera, e a marca `resolvida` virou `subiu`. Nenhum foi enfraquecido. E os doze arquivos que usam o banco de mentira passam também com o eco ligado em todos, nos dois momentos.
- **Cada trava nova tirada de propósito reprova a suíte:** 36 de 36. Uma tinha sobrado na primeira passada, mostrou código a mais, e saiu.
- **Lint** sem erro nem aviso, **build** limpo, **sem migration** e sem cenário de banco. **Suíte** inteira verde no código final, 16.507 testes em 951 arquivos, no limite de tempo de sempre. Numa passada anterior, `src/features/cozinha/componentes/receitaNaCozinha.test.jsx` falhou num teste que conta leituras no tempo. Ele não tem nada com as comandas, e passou sozinho três vezes.
- **Fluxos no navegador** (`npm run fluxos`): 11 de 13 passam. Os dois que falham, abrir e fechar o caixa, são os mesmos da seção 12.

### Para o integrador, deste ajuste
**`docs/03_REGRAS_DE_NEGOCIO/PDV.md`:** no texto da transferência sem internet, "**A tela mostra a comanda como ela vai ficar.** Enquanto uma transferência feita sem internet espera na fila, as duas comandas aparecem já com ela feita, neste aparelho, também depois que a internet volta. O que um aparelho faz sem internet nos itens de uma comanda sobe na ordem em que foi feito." E os dois textos corrigidos na seção 19.

**Backlog:** itens novos, os resíduos 23 (com a correção escrita acima), 25 e 27.

**Notas de atualização:** "Com a internet oscilando, lançar numa comanda logo depois de transferir itens dela não traz mais os itens de volta para a conta."

## 21. Ajuste da revisão, as duas revisões finais
Duas revisões independentes leram o ajuste da seção 20 já junto com a `main` (`568c234b`), uma funcional e uma de segurança, com sondas ligadas a um Postgres. Pediram cinco pontos obrigatórios e oito menores. Todos confirmados no código, com teste que falhava antes, e todos corrigidos. Nenhuma discordância. Ao conferir o conjunto, o sorteio e a leitura acharam mais três defeitos, do próprio ajuste, corrigidos aqui também.

### Os pontos, como vieram
1. **(dinheiro)** A transferência que esperou o caixa ia para a tela com a quantidade de horas atrás. O caixa que lançava antes de ela subir gravava essa quantidade: a Cerveja cancelada com a senha voltava para a conta, ou duas Cervejas servidas saíam dela.
2. **(dinheiro, o mais importante)** A conta já paga sem internet voltava para a tela pela busca do número, e era cobrada do cliente seguinte: R$ 57,00 no lugar de R$ 9,00.
3. No celular, o segundo toque dado no instante em que o aviso aparecia punha o pedido na comanda de outro cliente.
4. A espera ainda não enviada (resíduo 23), e o "Criar e Lançar" com a comanda reaberta entre a frase e o toque (resíduo 12), iam para a conta de outro cliente sem perguntar.
5. "Lançar de novo", "Descartar" e o pedido que já tinha entrado gravavam o nome do cliente no histórico de ações.
6. **(menor)** O celular não conferia o login depois da resposta da busca pelo número.
7. **(menor)** Sem internet, "Pôr na Comanda 5, mesa 8, Ana, e sair" abria outra Comanda 5, com a mesa do cliente anterior.
8. **(menor)** A comanda achada pelo número não dizia que outro aparelho estava com ela, e o pedido entrava durante o pagamento.
9. **(menor)** A tela ficava com o que a fila pediu, e não com o que o banco gravou.
10. **(menor)** Uma gravação sem o carimbo do estabelecimento nunca sobe, e segurava para sempre as de trás na mesma comanda.
11. **(menor)** A frase da espera parada mandava "envie de novo", sem botão de enviar, ou "abra a comanda de novo", com o botão dizendo "Pôr na Comanda 5, mesa 8, Ana".
12. e 13. **(menores)** O texto do resíduo 27, e as frases deste spec que tinham ficado falsas.

### O que mudou
**1. A que esperou o caixa vale pela diferença, na tela como já valia no reenvio.** `comOQueFaltaSubir` usa a mesma conta do reenvio (`refazerGravacaoQueEsperou`) enquanto ela não foi refeita.

**2. A conta paga que está na fila sai da comanda que o banco devolve.** É a conta da `excluir_comanda_conferida`, linha por linha e unidade por unidade, na ordem do que foi feito aqui. Se não sobra nada a cobrar, a comanda não entra na tela (`comoATelaMostra`: o tempo real, a abertura, a releitura, a busca e, desde a seção 22, a transferência pelo celular), e a busca pelo número segue procurando outra. A do cliente seguinte nasce nova, com a mesa e o nome dele.
- **O que outro aparelho lançou depois da conta aparece para ser cobrado, e só isso.** O cliente vinculado sai junto com a conta, como o banco faz: o CPF na nota e o fiado do seguinte não vão para quem pagou e foi embora.
- **O lançamento que parte do que sobrou de uma linha vai depois da conta.** Na frente, a conta tiraria também as unidades que ninguém pagou (`partiuDaContaPaga`, e `esperaOPassoAnterior` no reenvio).
- **A exclusão é anotada como feita (`subiu`) antes de a tela saber do que sobrou**, e a resposta mesclada do banco passa pela mesma conta.
- **Nada é descontado duas vezes.** A conta e a que esperou o caixa valem pela diferença, e a comanda achada pela busca vai em seguida para a tela. A que já passou pela fila fica marcada em memória, e passar de novo não muda nada.

**3 e 4. No celular, o pedido só entra na comanda que a pessoa leu.** O toque nos 800 ms depois de a frase aparecer não vale (`useToqueRepetido`, a guarda que a Frente de Caixa já tinha). O "Criar e Lançar" leva de quem a frase disse que a comanda é, ou que não é de ninguém. Se já não é assim, a frase muda e espera outro toque. A espera guarda o id da comanda de quando foi feita. Se a aberta com o número é outra, ela para, com a frase e os dois botões de sempre.
- **Não para à toa:** a da mesma comanda com a mesa mudada, a de uma versão antiga do app, sem o id, a da comanda que este celular abriu sem internet, e a da comanda certa quando há duas abertas com o número.

**5.** O histórico diz a comanda e a mesa. O nome fica no cartão da tela.

**6.** A comanda achada só é usada se for do estabelecimento desta tela. A leitura traz de qual ela é, em vez de só perguntar quem está logado: a comanda daqui, lida logo antes de outro login entrar, ainda recebe o pedido, pela fila.

**7 e 8.** Sem internet, o pedido entra na comanda que a pessoa leu, pela fila. Se ela já não está na lista, nada é gravado, e a frase diz por quê. A busca traz quem está com a comanda, e a em uso por outro espera: na Frente de Caixa, no celular e na lista de esperas.

**9. Quando a gravação sobe, a tela fica com o que o banco gravou**, com o que ainda falta subir por cima. Quando o banco não a aceita do garçom, a tela mostra a comanda como ela está no banco, sem ela. Quando o caixa entra, ela volta a valer também na tela.

**10.** Só segura as de trás a gravação do mesmo estabelecimento.

**11.** A frase sai de quem está com a comanda agora, e a do item que acabou manda tocar no botão que existe: "toque em “Pôr na Comanda 5, mesa 8, Ana”".

**Achados ao conferir o conjunto:**
- **O garçom que lança sem internet com a transferência do caixa parada (dinheiro, e era deste ajuste).** Com o ponto 9, a tela dele passou a mostrar a comanda como o banco a tem, e o lançamento dele guardava a Cerveja e a Batata que já tinham ido para a 7. Quando o caixa entrava, a transferência subia antes, e a lista do garçom trazia as duas de volta: ficavam nas duas contas, sem aviso. Antes do ponto 9 o mesmo acontecia se a comanda fosse aberta com internet, e na `main` acontece sempre. Agora, quando a transferência volta a valer, o que foi lançado depois dela é refeito como se ela já estivesse feita (`comASoltaJaFeita`).
- **Cancelar a comanda inteira que sobrou, com a conta ainda na fila.** A janela mostra só o que sobrou, e o banco cancelaria também o que foi pago. O cancelamento espera, e a janela diz: "A conta que já foi paga nesta comanda ainda está sendo enviada, e cancelar agora levaria também o que foi pago. Nada foi cancelado, tente de novo em instantes."
- **O cliente vinculado de quem já pagou** ficava na comanda que sobrou, na tela.
- **Um teste desta rodada só passava até 31/12 à tarde.** O banco de mentira arquivava a comanda sempre com a data de 30/12, e o reenvio procura as do último dia. Era o teste que falhava. Agora a cópia leva a hora de agora, como no banco, e os testes das pastas tocadas passam também com o relógio 45 dias adiante.

**O banco de mentira** devolve só as colunas pedidas também na leitura das comandas, e a conta paga leva o cliente, como no de verdade.

### Critérios novos
`conta paga` é `src/features/comandas/contaPagaNaFila.test.jsx`, na Frente de Caixa de verdade. `tela e banco` é `oQueOBancoGravouNaTela.test.jsx`, no provedor de verdade. Os dois com o tempo real chegando antes e depois da resposta. `esperas` é `src/pages/MobilePage.esperaDeComandaFechada.test.jsx`, e `faixa`, `src/features/pdv/desktop/PDVView.comandaQueFechou.test.jsx`.

- 90. O caixa que lança antes de a transferência que esperou por ele subir não traz de volta a Cerveja cancelada, nem tira a que outro computador pôs. Prova: `tela e banco`, "...o caixa que lança antes de ela subir não estraga a conta" (dois casos); `comandasDaFila.test.js`, "a gravação que esperou o caixa, por cima do que o banco mandou".
- 91. Com a 5 paga sem internet e o link de volta, o cliente seguinte paga só o dele, direto em Finalizar ou lançando antes, e a passada tira só a paga. A página recarregada e a comanda que nasceu e foi paga sem internet não a trazem de volta. Prova: `conta paga`, "direto em Finalizar...", "Lançar pedido: a comanda dele nasce...", "a página aberta de novo..." e "a que nasceu e foi paga...".
- 92. O que entrou depois da conta é cobrado, e só isso: a linha nova, as unidades somadas na mesma linha, com a internet caindo no meio, e sem o cliente de quem pagou. Prova: `conta paga`, "o que outro aparelho lançou...", "outro computador somou duas Cervejas..." (que até a seção 22 passava sem provar: o banco de mentira não fazia o desconto do de verdade, e no de verdade as duas sumiam), "a internet cai com o lançamento a caminho...", "e sem o cliente...", "com a passada ainda no meio..." e "receber o que sobrou..."; `comandasDaFila.test.js`, "a conta paga que ainda está na fila".
- 93. Quem pergunta de quem é o número não ouve o nome de quem já pagou, e cancelar a que sobrou espera a conta subir. Prova: `conta paga`, "quem pergunta de quem é..." e "cancelar a comanda que sobrou...".
- 94. O segundo toque no instante da frase não lança nada, e o toque depois de ler lança. Prova: `telas`, "o segundo toque dado no instante em que a frase aparece" (quatro casos).
- 95. A comanda que muda de mão entre a frase e o toque muda a frase, e espera outro. Prova: `telas`, "a comanda muda de mão entre a frase e o segundo toque" (cinco casos, com o número trocado depois da frase).
- 96. A espera de uma comanda que mudou de mão para, nada do cliente de antes entra na conta do outro, e ela não para à toa. Prova: `esperas`, "a espera de uma comanda que mudou de mão antes do envio" (nove casos).
- 97. O nome do cliente não vai para o histórico, e continua no cartão. Prova: `pedidoEmComandaFechada.test.jsx`, "Lançar de novo, com a comanda fechada...", "Descartar pergunta antes..." e "Descartar o que uma tentativa anterior..."; `transferenciaQueNaoAconteceu.test.jsx`, "pôr de volta...".
- 98. O login de outro estabelecimento que entra no meio da busca do celular não mostra a comanda dele, nem a põe na fila deste. Prova: `telas`, "o login de outro estabelecimento que entra no meio da procura...".
- 99. Sem internet, o pedido vai para a comanda que a pessoa leu, e não para uma segunda com o mesmo número. Prova: `faixa`, "a internet cai entre a leitura e o toque" (três casos); `telas`, "sem internet no toque seguinte...".
- 100. A comanda em uso por outro aparelho espera também quando foi achada pelo número. Prova: `faixa`, "a que já está aberta de novo, e outro aparelho está usando" (quatro casos); `telas`, "a comanda que este celular não conhecia, em uso..."; `esperas`, "a da Ana em uso...".
- 101. A tela fica com o que o banco gravou; com o garçom no aparelho, mostra a comanda sem o que ele não pode gravar; e a conta paga que ele não pode tirar aparece aberta. Prova: `tela e banco`, os outros.
- 102. O que o garçom lança sem internet com a transferência parada não traz de volta o que ela levou. Prova: `tela e banco`, "o garçom lança sem internet enquanto ela espera..."; `gravacaoQueEsperou.test.js`, "o que foi lançado enquanto ela esperava...".
- 103. A gravação sem carimbo não segura as outras. Prova: `transferenciaNaFila.test.js`, "a sem carimbo, ou a de outra loja, não segura as desta".
- 104. A frase da espera parada fala da mesma comanda que o botão, e manda tocar no que existe. Prova: `esperas`, "com um item que acabou..." e "a da Ana em uso..."; `esperaParada.test.js`.

### Resíduos novos
28. **Duas transferências sem internet que mexem na mesma linha, com um garçom entrando no aparelho antes de elas subirem.** A 5 tem 3 Cervejas e a Batata. O caixa leva 1 Cerveja e a Batata para a 7, e depois traz 2 Cervejas da 6 para a 5, que na tela dele fica com 4. O garçom entra: a primeira para, e a segunda sobe com as 4. O caixa volta, a primeira tira 1, e a 5 fica com 3. Uma Cerveja some. Provado no Postgres, e igual na `main` (`140561b3`) e no código que as revisões leram. Não foi feito por ser anterior e raro. Recomendação: o inverso de `comASoltaJaFeita`, em `comoEstaNoBanco`. Quando uma gravação para à espera do caixa, as de trás que partiram dela já feita mudam como se ela não estivesse.
    Um caso parecido, com uma conta paga sem internet no lugar da primeira transferência, nasceu na seção 21 e foi corrigido na seção 23.
29. **Por até um minuto, os outros aparelhos ainda veem aberta a comanda paga sem internet**, junto da nova com o mesmo número. É como era com qualquer conta paga sem internet, e só este aparelho sabe que ela foi paga. O pedido que outro celular puser nela não se perde: a passada tira o que foi pago, e a comanda continua aberta só com ele, com a mesa e o nome de quem pagou. Mas o item já pago que outro aparelho transferir dela nesse minuto vai para a outra comanda, e é cobrado de novo, sem aviso (visto no sorteio da seção 22, e igual na base). Só se fecha com o banco sabendo da conta antes de a fila subir, que é o que falta a quem está sem internet.

### Por que é intuitivo
- **Comanda paga é comanda paga.** O cartão volta vazio para o cliente seguinte, com internet ou sem, e a conta que aparece é só a dele.
- **O pedido vai para quem a pessoa leu.** Um toque por impaciência não decide nada, e se a comanda mudou de dono a frase muda antes.
- **A frase e o botão dizem a mesma coisa**, com a mesa e o nome, e a frase só manda tocar em botão que existe.
- **A tela mostra o que está valendo.** Quando o banco grava diferente do que a pessoa pediu, ela vê na hora, e não na cobrança.

Nenhuma tela mudou de forma. As frases novas ocupam o lugar das que já existiam: o aviso do alto na Frente de Caixa, a linha de erro da folha e a da espera no celular, e a da janela de cancelar. Não foram medidas no Chrome: a mais comprida tem 163 letras, e a janela dela já mostrava uma de 148.

### Sorteio ao acaso, além dos testes
Um roteiro à parte, que não ficou no código, sorteia 14 passos por vez no provedor de verdade, ligado a um Postgres descartável com as migrations do projeto: transferir, lançar, abrir, cobrar e usar o cartão de novo antes da passada, cancelar com a senha, um garçom entrando no meio, queda de rede, resposta perdida, página recarregada, a passada no meio, e outro aparelho lançando. No fim, soma tudo que está aberto, pago e cancelado, e compara com o que foi pedido. As mesmas sequências contra o código que as revisões leram:

| O que podia acontecer | Sequências | Contas erradas antes | Agora |
|---|---|---|---|
| Só este aparelho, sem garçom, com o cartão usado de novo | 2.000 | 1.495 | nenhuma |
| Garçom entrando, com a transferência parando e o cartão usado de novo | 1.200 | 484 | nenhuma |
| O mesmo, e ele lançando sem internet | 1.000 | 468 | nenhuma |
| Sem limite nenhum: transferência em parte com garçom, duas na mesma linha, cancelar a linha que já foi, outro aparelho transferindo e cobrando | 1.000 | 229 | 80 |

As 80 da última linha são casos que já existiam: o resíduo 27 (a transferência em parte que um garçom mandou), o 28, o 11 (outro aparelho cobrando ou transferindo a comanda de onde sairia), e o item cancelado na comanda de onde sairia quando ele já estava também na outra, à espera do caixa: a pessoa cancelou um dos dois, e o outro continua na conta. O segundo e o terceiro grupos são o mesmo sorteio sem eles, e ali não sobra nenhuma. Com outros aparelhos mexendo, as 19 são as mesmas 19 de antes, com os mesmos valores. Duas sequências erram só no código novo, e são o resíduo 27: antes a tela escondia que o banco tinha ficado com a Cerveja, e o lançamento seguinte a apagava por acaso.

**O que este sorteio não via:** o outro aparelho só lançava linhas novas. Somando na mesma linha, o código deste ajuste errava calado em 148 de 250 sequências. A conta refeita, com a correção, está na seção 22.

O primeiro grupo rodou no código do primeiro commit deste ajuste, e mais 1.000 sequências no código final, também sem nenhuma. Os outros rodaram no código final, fora o último, que só não tem a espera ao cancelar.

O terceiro grupo foi o que achou o defeito do garçom sem internet: com o resto do ajuste pronto e sem essa correção, eram 106 contas erradas em 1.000.

Com internet boa e a fila vazia, abrir o app, abrir a comanda, lançar e cobrar fazem as mesmas idas ao banco de antes, na Frente de Caixa e no celular.

### Revisão de segurança
As skills `security-review` e `security-audit` (modo guia) foram o método, sobre o que este ajuste muda:
- **Dado de cliente:** a mesa, o nome e o cliente vinculado de quem pagou não passam mais para a conta do seguinte, pela espera, pelo segundo toque, pela comanda sem internet nem pela que sobrou. O histórico de ações não recebe o nome. As recusas novas, que podem ter o nome de um cliente ou de quem está com a comanda, são do dia a dia e não vão para o console nem para o serviço de erros.
- **Isolamento entre estabelecimentos:** a comanda achada pelo número no celular é comparada com o estabelecimento da tela, pelo que o banco diz dela. O que a fila gravou só muda a tela se a operação tem o carimbo desta sessão. A conta paga e a gravação que esperou o caixa só contam com o carimbo, como as outras.
- **Tirar item da conta sem senha:** a trava de verdade continua no banco (GMC09). O que mudou no app só faz a tela e a lista mandada partirem da comanda certa. A conta paga só tira da tela o que a própria exclusão leva, e quem decide o que sai é a `excluir_comanda_conferida`, com a lista que já ia nela.
- **A senha vale para o que a janela mostra:** cancelar a comanda que sobrou não cancela mais o que foi pago.
- **A fila e as esperas moram no navegador**, que deixa qualquer um editá-las. O id da comanda na espera só serve para parar e perguntar, e não autoriza nada. A lista refeita quando o caixa entra passa pela mesma função do banco, com o login dele.
- Nenhuma vulnerabilidade alta ou média no que este ajuste muda.

### Verificação do ajuste
- **Testes novos vistos falhando antes**, contra `568c234b`, rodado numa cópia à parte: 97 dos 644 testes dos vinte arquivos tocados falham, pelo motivo certo (a conta de R$ 77,00 no lugar de R$ 9,00, a Cerveja cancelada de volta, o pedido na comanda da Ana, o nome no histórico, a segunda Comanda 5). Os outros protegem o que não podia mudar.
- **105 testes a mais.** Reescritos porque a regra mudou, cinco: dois do celular que tocavam duas vezes seguidas sem dar tempo de ler, o do "sem internet no toque seguinte", que abria a segunda Comanda 5, o da mesa na espera de uma comanda reaberta, que agora para e pergunta, e o das duas exclusões na fila, em que a tela já não mostra o que foi pago. Nenhum foi enfraquecido. Os que conferem o histórico passaram a usar uma comanda com o nome do cliente.
- **Cada trava nova tirada de propósito reprova a suíte:** 55 de 55. Catorze tinham sobrado na primeira passada: doze ganharam teste, e duas mostraram código a mais, que saiu.
- **Lint** sem erro nem aviso, **build** limpo, **sem migration** e sem cenário de banco. **Suíte** inteira verde no código final, 16.687 testes em 956 arquivos, no limite de tempo de sempre.
- **O relógio:** os testes das pastas tocadas passam também com a data 45 dias adiante.

### Para o integrador, deste ajuste
**`docs/03_REGRAS_DE_NEGOCIO/PDV.md`:**
- No texto da seção 20, depois de "também depois que a internet volta", juntar: "Quando ela sobe, a tela fica com o que o banco gravou. Com um garçom no aparelho, a que só o caixa pode gravar espera, e as comandas aparecem como estão no banco até um caixa entrar."
- Nas comandas: "**A conta recebida sem internet não volta.** Até ela subir, no máximo um minuto depois de a internet voltar, o número já está livre neste aparelho, e a comanda do cliente seguinte nasce nova. O que outro aparelho lançou na paga depois da conta aparece sozinho, para ser cobrado, e cancelar a comanda inteira espera a conta subir."
- No texto da seção 13 sobre a comanda que já é de outro cliente: "No celular também, o toque seguinte só vale para a comanda que a frase disse. O pedido em espera de uma comanda que mudou de mão para na lista e pergunta."

**Backlog:** TD128 resolvida (os resíduos 12 e 23). Itens novos, os resíduos 27 e 28.

**Notas de atualização:** "A conta recebida sem internet não aparece mais para o cliente seguinte que usar o mesmo número de comanda.", "No celular, um segundo toque por impaciência não põe mais o pedido na comanda de outro cliente.", "O pedido em espera de uma comanda que já é de outro cliente para e pergunta antes de ir." e "O histórico de ações não guarda mais o nome do cliente no pedido lançado de novo ou descartado."

## 22. Segundo ajuste da revisão
O revisor independente leu o ajuste da seção 21 (`85dea556`) com sondas ligadas a um Postgres, e pediu um ponto obrigatório e dois menores. Os três confirmados, com teste que falhava antes, e corrigidos. Nenhuma discordância. Ao provar o obrigatório, a leitura da função do banco mostrou dois vizinhos dele, corrigidos junto.

### Os pontos, como vieram
1. **(dinheiro, criado pela seção 21)** As unidades que outro aparelho somou na mesma linha de uma comanda paga sem internet sumiam da conta, sem aviso. A 5 tem 3 Cervejas e é cobrada sem internet. Outro aparelho transfere 2 da 6 para ela, e o banco fica com 5. O link volta, o cartão 5 é usado de novo para um Suco, e no fim a 5 só tem o Suco. Era o caso que o critério 92 dizia cobrir.
2. **(menor)** O cliente vinculado ao que sobrou de uma conta paga, com ela ainda na fila, não aparecia na tela, e o banco o apagava quando a conta subia.
3. **(menor)** Transferir pelo celular tudo o que tinha sobrado deixava na lista uma Comanda 5 vazia, com a mesa e o nome de quem pagou.

### O que mudou
**1. A linha que sobra em parte leva a marca da conta.** O banco guarda o que cada conta paga tirou de cada linha, e desconta isso de toda lista que não traz a marca dela: é como ele protege a comanda da lista velha de outro aparelho. A tela já mostrava 2 Cervejas, a gravação ia com 2 e sem a marca, e o banco tirava as 3 da conta outra vez. Agora a linha leva a marca, que é a chave da própria exclusão (`semOQueFoiPago`).

**Os dois vizinhos**, provados no Postgres com a correção acima sozinha:
- **A marca não pode chegar antes da conta (dinheiro).** O caixa lança em cima do que sobrou e sai, e um garçom entra antes da passada. A conta para à espera do caixa, e o lançamento sobe na frente dela, com a marca. O aparelho que lesse a comanda nesse meio tempo, e gravasse depois de a conta sair, trazia as 3 Cervejas pagas de volta: o banco tomava a lista velha por nova. Seria criado pela correção. A marca da conta que ainda está na fila não vai para o banco (`semAMarcaDaConta`, na única função que grava os itens).
- **A conta sobe, e a resposta se perde (dinheiro, criado pela seção 21).** O banco já a tirou, e a exclusão continua na fila até a passada seguinte. A tela descontava a conta outra vez das que sobraram: de 4 Cervejas mostrava 1, e o lançamento seguinte gravava 1. A linha que já vem do banco com a marca desta conta está sem ela, e fica como veio.

**2. O cliente vinculado agora vai depois da conta.** Com a conta por subir, o vínculo entra na fila atrás dela, a tela o mostra na hora, e ele fica quando ela sobe. Nem o lançamento feito em seguida, que manda na hora o que está na fila, o põe na frente. O vínculo de antes da conta continua indo antes, e sai com ela. A mesa vai direto, como ia: a conta não mexe nela.

**3. A comanda que ficou sem nada a cobrar sai da lista também pela transferência do celular**, com a resposta na hora ou perdida, e a folha dela se fecha.

**O banco de mentira** faz o que o de verdade faz com as marcas: a conta grava a dela e a põe na linha que fica, a gravação desconta a que a linha não traz, a mesma exclusão mandada duas vezes não tira mais nada, e a lista do garçom não diminui nenhuma linha. Só com isso, antes de qualquer correção, o teste do critério 92 passou a falhar, com a conta que a revisão descreveu.

### Critérios novos
`conta paga` e `tela e banco`, como na seção 21.

- 105. As unidades que outro aparelho somou na linha de uma conta já paga não somem quando alguém lança em cima: somadas por outro computador ou transferidas pelo celular. Prova: `conta paga`, "...lançar em cima não as faz sumir" (dois casos); `comandasDaFila.test.js`, "a linha que fica em parte leva a marca da conta...".
- 106. Transferir uma parte do que sobrou, ou tudo, deixa cada unidade numa conta só. Prova: `conta paga`, "transferir 1 das duas..." e "transferir 2 das duas...".
- 107. Com a resposta da conta perdida, o que sobrou continua na tela e na conta. Prova: `conta paga`, "a conta sobe e a resposta se perde..."; `comandasDaFila.test.js`, "a linha que o banco já devolve com a marca...".
- 108. Com a conta parada à espera do caixa, a lista que outro aparelho leu não traz de volta o que foi pago. Prova: `tela e banco`, "a conta que para à espera do caixa..."; `comandasDaFila.test.js`, "a marca da conta que ainda está na fila não vai para o banco...".
- 109. O cliente vinculado ao que sobrou aparece na hora e fica, também com lançamentos logo depois dele. Prova: `conta paga`, "vincular o cliente seguinte ao que sobrou...", "e também com a conta demorando a subir..." e "a mesa nova do que sobrou..."; `comandaQueSaiu.test.js`, "o cliente vinculado a uma comanda com a conta paga na fila" (dois casos).
- 110. Transferir pelo celular tudo o que sobrou tira a comanda da lista. Prova: `conta paga`, "o celular transfere tudo o que sobrou nela..." (dois casos).

Todos os de `conta paga` com o tempo real chegando antes e depois da resposta.

### Resíduos novos
30. **Uma gravação de itens que esperava na fila passa por cima do que outro computador somou na mesma linha depois dela.** A 5 tem 3 Cervejas. Este aparelho lança um Suco sem internet, e outro computador, na Frente de Caixa, transfere 2 Cervejas para a mesma linha, que fica com 5. O link volta, e a gravação do Suco leva a linha com 3: as 2 somem, sem aviso. Com uma conta paga atrás dela na fila é igual. Só acontece com a soma da Frente de Caixa, que não deixa marca: a transferência do celular deixa, e o banco acerta. É anterior, igual na base. Fecha quando a transferência da Frente de Caixa usar a função do banco (resíduo 3 da rodada 342), como o 6, o 11 e o 27.
31. **O cliente vinculado com a conta parada à espera do caixa.** Com um garçom no aparelho, a comanda aparece como está no banco, e o vínculo vai direto. Quando o caixa entra e a conta sai, o banco leva o cliente com ela, e é preciso vincular de novo. É como era. Segurar o vínculo atrás da conta parada faria este aparelho deixar de reler as comandas, às vezes por horas, e esconderia o que os outros fazem.

O resíduo 29 ganhou a frase do item pago que outro aparelho transfere da comanda antes de a conta subir.

### Por que é intuitivo
- **O que foi servido está na conta que a pessoa lê**, e a conta que ela lê é a que o banco tem.
- **Vincular o cliente funciona sempre do mesmo jeito:** o nome aparece na hora e não some depois.
- **Comanda sem nada a cobrar não fica na lista**, e o cartão volta livre para o cliente seguinte.

Nenhuma tela mudou de forma, e nenhuma frase é nova.

### Sorteio ao acaso, além dos testes
O mesmo roteiro da seção 21, num Postgres descartável próprio com as migrations do projeto, apagado no fim. Agora o outro aparelho soma na mesma linha da comanda que acabou de ser paga (pela gravação do outro computador e pela transferência do celular), e a resposta da exclusão se perde. `Base` é `568c234b`, e `Antes`, o código da seção 21:

| O que podia acontecer | Sequências | Base | Antes | Agora |
|---|---|---|---|---|
| O modo em que a revisão achou o ponto 1: o cartão usado de novo, e outro computador somando na linha | 250 | 204 | 148 | 6 |
| O mesmo, com cancelamento, transferência para comanda nova e a internet oscilando | 250 | 184 | 102 | 8 |
| O mesmo, com um garçom entrando no meio e a transferência do caixa parando | 250 | 130 | 109 | 9 |
| Com a transferência do celular no lugar da soma, e a resposta da exclusão se perdendo | 250 | 161 | 33 | 9 |
| Sequências novas, os quatro juntos, sem os resíduos conhecidos | 2.000 | 957 | 860 | 1 |

**As que sobram são resíduos.** Os mesmos sorteios, só sem a soma por cima de uma gravação que esperava na fila (30) e sem outro aparelho transferindo item já pago (29), não erram nenhuma vez no primeiro, no segundo e no quarto grupos. No terceiro erram 8, todas com uma transferência em parte e um garçom entrando (27), e todas já erradas na base. A da última linha é o 11, com os mesmos valores na base.

### Revisão de segurança
A skill `security-audit` (modo guia) foi o método, sobre o que este ajuste muda, com as categorias da `security-review`: entrada, permissão, isolamento, dado exposto. O comando `security-review` não foi rodado: ele lê a branch inteira contra a `main`, mais de um milhão de letras, e não só este ajuste.
- **Tirar item da conta sem senha:** nada novo. A marca só diz ao banco que o aparelho já viu a conta, e quem a põe na linha de verdade é a `excluir_comanda_conferida`. Uma marca inventada pela API já era possível antes, e a trava do garçom (GMC09) continua valendo: ele não diminui nada.
- **A marca não vaza nem antecipa nada:** é a chave aleatória da exclusão, só vai para a comanda do mesmo estabelecimento, e só depois que a conta saiu.
- **Isolamento entre estabelecimentos:** o cliente só espera pela conta com o carimbo do mesmo estabelecimento, e a marca só é comparada na mesma comanda.
- **Dado de cliente:** o cliente de quem pagou não fica na comanda, e o do seguinte não se perde com ele. O nome do novo pode passar até um minuto na fila do aparelho, onde o vínculo feito sem internet já ficava. Nada vai para o console, o histórico ou o serviço de erros.
- **A fila mora no navegador:** quem a edita só estraga a própria tela, e o vínculo é filtrado outra vez na saída, como antes.
- Nenhuma vulnerabilidade alta ou média no que este ajuste muda.

### Verificação do ajuste
- **Testes novos vistos falhando antes**, contra `85dea556`, rodado numa cópia à parte: 21 falham, 19 dos 25 novos e os dois do critério 92, que já existiam e só passavam pelo banco de mentira. Falham pelo motivo certo ("Suco×1" no lugar de "Cerveja×2 | Suco×1", a tela sem o Bruno, a Comanda 5 vazia). Dos outros seis, o da conta parada à espera do caixa falha com a correção do ponto 1 sozinha, e os demais protegem o que não podia mudar.
- **25 testes a mais.** Nenhum foi reescrito por a regra mudar, e nenhum foi enfraquecido.
- **Cada trava nova tirada de propósito reprova a suíte:** 19 de 19.
- **Lint** sem erro nem aviso, **build** limpo, **sem migration** e sem cenário de banco. **Suíte** inteira verde no código final, 16.712 testes em 956 arquivos, no limite de tempo de sempre.
- **O relógio:** os testes de `src/features/comandas` passam também com a data 45 dias adiante.

### Para o integrador, deste ajuste
**`docs/03_REGRAS_DE_NEGOCIO/PDV.md`:** no texto da seção 21 sobre a conta recebida sem internet, depois de "aparece sozinho, para ser cobrado", juntar: "também quando ele soma na mesma linha, e o cliente vinculado a partir daí é o do cliente seguinte".

**Backlog:** itens novos, os resíduos 30 e 31.

**Notas de atualização:** as da seção 21 já contam o que muda para quem usa. Os defeitos daqui nunca chegaram à produção, fora o do cliente vinculado: "O cliente vinculado a uma comanda logo depois de a internet voltar não se perde mais."

## 23. Integração
A última revisão aprovou o código da seção 22 (`3ee08473`), e a revisão de segurança, com três focos e um verificador para cada um, não achou nada crítico, alto nem médio. Os nove achados da revisão de segurança anterior estão fechados. Ficaram sete pontos baixos: quatro corrigidos aqui, cada um com teste que falhava antes, e três no backlog.

**Corrigidos:**
1. **(dinheiro, criado pela seção 21, achado também pela última revisão)** A 5 é cobrada sem internet, outro computador soma 2 Cervejas na mesma linha, o caixa transfere 2 da 6 para ela, e um garçom entra antes da passada. A conta para à espera do caixa, e a gravação da 5 subia com a quantidade que já vinha sem a conta: o banco tirava a conta outra vez, e as 2 que vieram da 6 sumiam. Agora a linha vai para o banco como se a conta que ainda está na fila não tivesse acontecido, sem a marca dela e com as unidades que ela vai tirar (`semAMarcaDaConta`), e o total é refeito. Critério 111. Prova: `tela e banco`, "...o que foi transferido para a linha que sobrou não some" (dois casos); `comandasDaFila.test.js`, "a marca da conta que ainda está na fila...". Num Postgres com as funções de verdade, o roteiro dos revisores termina com 4 Cervejas, e terminava com 2. No sorteio que achou o caso, 240 sequências sem nenhuma conta errada.
2. **Na Frente de Caixa, as duas recusas novas do lançamento** (a comanda em uso, e a que não dá para conferir sem internet) têm 119 e 164 letras, e sumiam em dois segundos e meio. Agora ficam na tela até o "Entendi", e saem sozinhas quando o pedido entra (`avisarQueNaoFoi`). Critério 112. Prova: `faixa`, "a frase fica na tela até ser lida...".
3. **No celular, a frase mandava resolver o pedido "parado na lista de espera", e a linha dele não tinha frase nem botão.** Acontecia quando a comanda da espera tinha mudado de mão e ninguém tinha tentado enviar. Agora ela para na hora em que a frase aparece, com quem está com a comanda e os dois botões. Critério 113. Prova: `esperas`, "um pedido do cliente novo não se mistura..." e "e pelo Revisar e lançar todos...".
4. **No celular, a comanda que o próprio garçom acabou de abrir era tomada por mudança de mão**, se a gravação dos itens falhasse logo depois do "Criar e Lançar". O toque seguinte agora lança. Critério 114. Prova: `telas`, "a que este celular acabou de abrir é dela...".

**No backlog:** no celular, com o tempo real caído, a lista de esperas acredita na trava que já conhecia por até cinco minutos, nos dois sentidos (TD135, e já era assim para a comanda que estava na lista); recarregar a página sem internet esconde o que sobrou de uma conta paga, até a internet voltar (TD136, anterior); e a atividade do lançamento pode ir para o histórico de quem entrou no mesmo navegador (TD065, anterior, já registrada).

**Fluxos no navegador:** 11 de 13, com as mesmas duas falhas da `main`. **Tamanho:** o arquivo principal foi de 3,84 para 3,93 MB, de 4,19 (TD117).
