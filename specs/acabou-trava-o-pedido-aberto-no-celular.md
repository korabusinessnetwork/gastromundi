# Rodada 316, no celular, o item que acaba com o pedido aberto também trava o lançamento

## 1. Escopo
A rodada 315 (`specs/pedido-guardado-confere-o-cardapio.md`) passou a conferir com o cardápio de agora o pedido que volta
guardado no celular do garçom. O pedido montado com a tela aberta seguia a decisão da rodada 231
(`specs/acabou-na-cozinha.md`, Edge cases): o item que acabava continuava no carrinho e ia para a cozinha. O dono mudou isso
no celular em 2026-12-29. O que muda:

- **O carrinho aberto e a espera feita agora passam pela mesma conferência do pedido guardado.** O produto que a cozinha avisou
  que acabou, ou que foi pausado ou excluído, fica no pedido, em destaque, com o motivo ("Pão acabou. Bea avisou às 19:40.").
  O "Lançar pedido", o "Criar e Lançar", o "Adicionar à Comanda", o "Revisar e lançar todos" e o "Deixar em espera" esperam a
  pessoa tocar em "Tirar do pedido". Quando a cozinha avisa que voltou, o pedido destrava sozinho.
- **No "Enviar todos"**, a espera com algo que acabou fica na lista com o motivo, e as outras vão, como na 315.
- **O preço que muda com o pedido aberto** tem o tratamento do guardado: vale o de agora, na tela, no total e na comanda, com o
  de antes escrito na linha do item ("Mudou de preço, era R$ 10,00.").
- **O item do pedido que o cliente mandou pela mesa** (rodada 320) também é conferido, com frases que dizem para avisar a mesa e
  por onde refazer a escolha sem o pedido se perder nem ir duas vezes (seção 3).
- **As marcas que evitam o pedido em dobro** (`lancandoNa` e `levadoAoCaixa`) continuam só dos itens que voltaram do aparelho.
- **O que já está na comanda não muda.** A conferência olha só o que ainda não foi lançado.
- **O manual do celular** diz a regra nova, no pedido, nas esperas e no pedido da mesa.

## 2. Fora de escopo
- **O caixa do computador não muda** (decisão do dono): o item que acaba com o carrinho aberto continua podendo ser vendido,
  porque ali o cliente pode já estar com o último na mão. Nenhum arquivo de `src/features/pdv/` foi tocado, e a conferência só é
  chamada pela tela do garçom.
- **O PDV rápido do celular** (aba Mais, PDV): é a venda de balcão, com carrinho próprio, em arquivos da rodada 318, que corre em
  paralelo. Ver Resíduos.
- **A página do Wi-Fi do caixa, o cardápio online e o delivery** não mudam.
- **Mudar o que é catálogo confiável**: fica como a 315 deixou (`useCatalogoDeAgora`).
- Sem migration, sem banco, sem função de borda, sem cenário de banco, sem custo. Notas de atualização, `docs/`, backlog e registros
  do loop ficam com a integração.

## 3. Origem e decisões
- **Decisão do dono (2026-12-29)**, na pergunta "Travar também com a tela aberta?": "Travar no celular". É a pendência da seção 8 do
  spec da 315. Muda a decisão da rodada 231 só no celular do garçom; os dois specs ganharam uma nota.
- **Reproduzido antes de corrigir:** com a tela aberta, o Pão com o aviso da cozinha chegava ao banco num lançamento comum, também
  pelo "Enviar todos", e o Suco entrava a R$ 10,00 com o cardápio a R$ 12,00.
- **Decisão: a marca de quem voltou do aparelho não decide mais a conferência.** Na 315 as duas coisas eram uma só (`doAparelho`): ser
  conferido, e poder já estar numa comanda. Marcar o item posto agora com ela, o atalho que a 315 sugeria, faria a linha "pode já estar
  na Comanda 12" segurar um pedido que nunca saiu da tela, ou continuar depois de o item que voltou sair. Agora `conferirPedido` confere
  todo item, e `doAparelho` só responde à segunda pergunta (`marcasQueFicam`), que não mudou.
- **Decisão: o preço mudado vale o de agora, com o de antes ao lado.** É o tratamento do guardado. Com regras diferentes, dois itens
  iguais no mesmo carrinho (um que voltou, outro posto agora) cobrariam preços diferentes do mesmo produto, e o aviso apareceria num e
  não no outro. Não trava, porque o pedido pode ir: a mesa é que talvez queira saber.
- **Decisão: o item do pedido da mesa é conferido, só pelos produtos.** O aviso da cozinha vale para ele como para qualquer outro, e a
  cozinha não sabe de quem é o pedido. Mas ele é montado com as escolhas e os combos lidos na hora em que entra no carrinho, e os da
  tela são de quando ela abriu, que pode ser horas antes: conferido com os da tela, o combo cadastrado depois "não estaria mais à
  venda", e o acréscimo novo voltaria ao preço velho. Então dele se confere o que depende dos produtos: o próprio produto, a escolha
  que acabou, o que já vem no combo e o preço do item sem escolhas.
- **Decisão: o que a pessoa faz com o pedido da mesa.** É a marca do pedido, num item gravado na comanda, que o tira da lista das mesas
  (rodada 320). Disso sai cada caminho:
  - *sobra outro item do pedido no carrinho*: tirar o que acabou, avisar a mesa e lançar o resto, que leva a marca. A escolha que
    acabou é refeita antes de lançar, limpando o carrinho e tocando em "Ver pedido" de novo. Até o ajuste da revisão (seção 12) o item
    comum era refeito pela grade, sem a marca, e podia ir duas vezes para a cozinha;
  - *era o único*: tirar não grava nada, a comanda escrita no lançamento é solta, e o pedido continua na aba Comandas. O aviso diz isso e
    aponta o "Ver pedido", que refaz a escolha (a que acabou já não aparece) ou leva ao "Não vou lançar", que avisa a mesa. A frase do
    item não manda montar pela grade: o item novo iria sem a marca, e o pedido continuaria na lista para alguém lançar outra vez. Com um item
    da pessoa ficando, o passo ganha o lançar ou limpar o carrinho antes (ajuste 1, seção 11).

  Travar o pedido da mesa sem esse texto deixaria o garçom sem saber que o cliente está esperando; não travar mandaria para a cozinha o
  que ela acabou de dizer que não tem.
- **Decisão: o aviso da cozinha sobre a escolha vale também quando a carga das escolhas falha.** Na 315, sem as escolhas, o item com
  sabor ficava como estava, mesmo com o sabor fora da venda. Os produtos vieram do banco e o aviso mora no produto: nenhum grupo oferece o
  que acabou ou foi excluído (`resolverOpcoes`), então dá para travar com certeza. O preço do item com escolhas e a escolha só pausada
  continuam sem conferência nesse caso, porque dependem do grupo. É a mesma conta que serve ao pedido da mesa.
- **Decisão: sem catálogo confiável, nada trava**, como na 315 (lista vazia, cópia offline e, para o que depende delas, escolhas a
  caminho). O caso novo é o item
  tocado na grade da cópia offline: ele fica com o preço da cópia, pode ser lançado assim, e é conferido quando os produtos do banco
  chegam. Se o aviso da cozinha chega antes deles, a grade mostra "Acabou", e o carrinho espera o cardápio do banco para travar.
- **Decisão: o aviso de Tirar do pedido não é apagado pelo relógio do anterior.** Tirando dois itens seguidos, o relógio do primeiro
  apagava o segundo, que agora pode dizer onde o pedido da mesa está. Esse fica 10 segundos, como os outros avisos com instrução, e fecha o
  carrinho e o lançamento, que ficariam por cima dele.

## 4. Arquivos afetados
- `src/features/comandas/regras/pedidoConferido.js` e o teste (todo item, o cardápio de cada um, o pedido da mesa, as frases)
- `src/features/cardapio/regras/conferirItem.js` e o teste (sem as escolhas, o aviso da cozinha sobre a escolha e sobre o combo)
- `src/pages/mobile/hooks/useMobilePage.js` (a espera pela conferência, o aviso de tirar com pedido da mesa e, no ajuste 1, com a comanda que
  ficou aberta sem itens)
- ajuste 1: `src/pages/mobile/hooks/useCatalogoDeAgora.js` (o cardápio com as escolhas a caminho) e `src/pages/MobilePage.jsx` (diz ao Tirar do
  pedido que ainda falta escolher)
- ajuste da revisão (seção 12): `pedidoConferido.js`, `useMobilePage.js`, o manual do celular e os testes deles
- `src/pages/mobile/hooks/useMobilePage.acabouComPedidoAberto.test.jsx` e `src/pages/MobilePage.acabouComPedidoAberto.test.jsx` (novos)
- `src/pages/mobile/hooks/useMobilePage.cardapioDeAgora.test.jsx` e `src/pages/MobilePage.pedidoDaMesa.test.jsx`
- `src/features/manuais/conteudo/celular.js` e `celular.esperas.test.js`
- só comentário: `useCarrinhoGuardado.js`, `useEsperasGuardadas.js`, `useOpcoesDoCelular.js`,
  `pedidosEmEspera.js`, `CarrinhoSheet.jsx`, `LancarSheet.jsx`, `AvisoDoCardapio.jsx`, `EsperasSheet.jsx`,
  `AvisoFixo.jsx`, `PedidoTab.jsx`
- este spec, e uma nota em `specs/pedido-guardado-confere-o-cardapio.md` e em `specs/acabou-na-cozinha.md`

### Testes de antes que mudaram
- "o item posto agora no carrinho segue como sempre: acaba com o carrinho aberto e pode ser lançado" (gancho da 315) cobrava a decisão
  da rodada 231 no celular. Cobra agora a nova: trava até tirar.
- "só confere o que voltou do aparelho..." (regra do pedido) virou "confere todo item do pedido...", que cobra também a marca de quem
  voltou ficar como estava em cada item.
- "do item com escolhas, só o próprio produto fora da venda..." e "o combo fica como está..." (regra do item, sem as escolhas) aceitavam a
  escolha que acabou. Passaram a cobrar a trava; o que continua sem conferência (o preço, a escolha pausada) segue cobrado.
- "montar de novo o mesmo item com o travado..." e "o item montado agora não se junta ao travado..." (gancho da 315) punham no carrinho um
  item que a folha de escolhas não monta, e ele só passava por não ser conferido. Usam agora um que ela monta; o que cobram é o mesmo, e
  conferem também qual dos dois ficou.
- O manual: a seção "Se o cardápio mudar enquanto o pedido estava guardado" virou "Se o cardápio mudar com o pedido no celular", e o teste
  dela junto.

## 5. Critérios de aceite
"Gancho" é `useMobilePage.acabouComPedidoAberto.test.jsx`; "tela", `MobilePage.acabouComPedidoAberto.test.jsx`; "mesa", o bloco "um item do
pedido acaba com ele no carrinho" de `MobilePage.pedidoDaMesa.test.jsx`; "pedido", `pedidoConferido.test.js`; "item", `conferirItem.test.js`.

1. O produto que acaba, é pausado ou excluído com o carrinho aberto fica marcado com o motivo, e nem lança nem vai para a espera até a
   pessoa tirar; o resto vai. Prova: "o produto ... fica marcado com o motivo..." (três casos, gancho); "no carrinho aberto..." e "com o
   lançamento já aberto..." (tela).
2. A escolha que acaba pede para montar de novo, e a montada depois não se junta à travada. Prova: "a escolha que acabou pede..." (gancho).
3. A espera feita agora fica na lista com o motivo, as outras vão, e depois de tirar ela vai. Prova: "a que tem algo que acabou..."
   (gancho); "na espera feita agora..." (tela).
4. O "Revisar e lançar todos" espera. Prova: "Revisar e lançar todos: o carrinho com algo que acabou..." (gancho).
5. O que acaba com o lançamento no caminho não vai, e o carrinho fica. Prova: "o que acaba com o lançamento já no caminho..." (gancho).
6. A cozinha avisa que voltou, e o pedido segue sem ninguém tirar nada. Prova: "a cozinha avisou que voltou..." (gancho).
7. O preço de agora vale na tela, no total e na comanda, com o de antes escrito, e não trava. Prova: "vale o de agora..." (gancho); "o preço
   que muda com o carrinho aberto..." (tela).
8. As marcas de lançamento interrompido e de levado ao caixa ficam enquanto houver item que voltou, saem com o último deles mesmo com
   itens de agora conferidos, e não aparecem num pedido que nunca saiu da tela. Prova: os 3 casos de "conferir o item posto agora não mexe
   nas marcas..." (gancho).
9. Trocar o preço não regrava o pedido no aparelho. Prova: "não aparece num pedido que nunca saiu da tela..." (gancho).
10. Sem catálogo confiável nada trava nem muda. Prova: "a lista de produtos que volta vazia..." e "o item tocado na grade da cópia não é
    conferido com ela..." (gancho).
11. O item da cópia é conferido quando o cardápio do banco chega, inclusive com os grupos de escolha regravados. Prova: "quando o cardápio do
    banco chega..." (gancho).
12. Com as escolhas em falha, o sabor que acabou trava, e o preço do item com escolhas fica. Prova: "com as escolhas em falha..." (gancho); "a
    escolha que acabou, ou excluída..." e "o combo fica como está..." (item).
13. O item do pedido da mesa: trava, manda avisar a mesa, e o resto vai com a marca, uma vez. Prova: "um dos itens..." (mesa); "o que saiu da
    venda trava..." (pedido).
14. Se era o único, nada é gravado, a comanda é solta, o pedido continua na aba Comandas e o aviso diz isso. Prova: "o único item..." (mesa);
    "tirado o último item do pedido..." (gancho).
15. A escolha que acabou no pedido da mesa é refeita por onde a marca não se perde. Prova: "o sabor do único item..." (mesa); "a frase manda
    avisar a mesa...", "sem outro item do pedido ficando..." e "a escolha do combo..." (pedido).
16. O pedido da mesa não trava nem muda de preço por causa das escolhas e dos combos velhos da tela. Prova: "não trava nem muda de preço..."
    (mesa); "não é conferido com as escolhas e os combos da tela..." (pedido).
17. O aviso que chega com a conferência do pedido da mesa no ar: nada vai, e o motivo aparece no lançamento. Prova: "o aviso que chega com a
    conferência..." (mesa). Com as escolhas da tela ainda a caminho, ele não espera por elas (mudou no ajuste 1, critério 27).
18. O item já lançado na comanda não muda nem trava, mesmo acabado e com outro preço. Prova: "o item já lançado na comanda..." (gancho).
19. O que a grade e a folha de escolhas vendem agora, a conferência aceita: a venda comum não ganhou trava nem linha. Prova: os 2 casos de "o que
    a grade e a folha de escolhas vendem..." (gancho); "sem nada mudado..." (tela).
20. O manual diz o mesmo que a tela. Prova: os 4 casos de "o cardápio que muda com o pedido no celular" que falam disso, em
    `celular.esperas.test.js`; `manuaisRotulosGuard` verde.
21. Texto de tela sem travessão e sem emoji. Prova: `travessaoGuard` e `emojiGuard` verdes.
22. O que as rodadas 231, 281, 314, 315 e 320 entregaram continua, fora os testes listados na seção 4. Prova: os testes delas, verdes.

## 6. Edge cases
- **O carrinho está aberto na tela quando o aviso chega**: o "Tirar do pedido" entra no lugar do mais e do menos, naquele item. No lançamento
  aberto, o motivo entra no alto e os dois botões travam; a comanda digitada continua lá.
- **A pessoa está em outra aba quando o aviso chega**: a linha fixa da aba Pedido espera por ela, e na aba Comandas a das esperas.
- **Produto pausado, excluído ou com outro preço no cadastro**: chega ao celular quando ele relê o cardápio (ao voltar para o app, ou
  recarregando). O aviso da cozinha chega na hora.
- **"Só hoje" vence com o pedido aberto**: destrava, porque o produto voltou à venda.
- **A internet cai com o app aberto**: vale o que já se sabia. O que estava travado continua travado, como na grade.
- **O mesmo produto tocado depois de mudar de preço**: soma na linha que já existe, com o preço de agora e o de antes escrito.
- **O pedido lançado sem internet, na fila do aparelho**: já foi lançado, e não é conferido.
- **A categoria dos sabores foi renomeada no cadastro com a tela aberta**: a grade já não monta o produto até o celular reabrir, e o item do
  carrinho pede para montar de novo. Recarregar resolve os dois.
- **Pedido da mesa com escolha ainda por fazer, e o único item pronto acabou**: tirado ele, a faixa continua com o que falta escolher, e o
  aviso não diz que não sobrou nada (ajuste 1). Se o que acabou foi a escolha dele, o aviso diz por onde trocar antes de lançar o resto
  (ajuste da revisão).
- **O garçom somou unidades ao item da mesa que acabou**: a linha é uma só, e sai inteira. O aviso diz quantas saíram (ajuste da revisão).
- **A escolha de um item da mesa acaba, com outro da mesa e um do garçom no carrinho**: "limpe o carrinho" tira também o do garçom. Lançar o resto não
  serve, porque a marca iria junto e o pedido sairia da lista. A frase diz para pôr de novo o que ele acrescentou (ajuste da revisão).
- **A comanda nova é aberta, e os itens não são gravados**, porque o aviso da cozinha chegou nesse instante (ajuste 1) ou porque a gravação deles falhou
  (ajuste da revisão): a comanda já está aberta no salão, e nenhum item foi. Se sobra algo no pedido, ele vai para ela. Se não sobra, o aviso
  de Tirar do pedido diz qual ficou aberta e o que fazer com ela.

## 7. Ordem segura de publicação
Sem migration e sem mudança no banco: é só a tela, e pode ir para a `main` quando a rodada fechar. Nada muda no que o aparelho guarda, então
voltar para a versão anterior não quebra nada. Depois de publicar, pedir para tocar em Atualizar nos celulares do salão: até lá, o celular
com a versão antiga continua lançando o que acabou com o pedido aberto.

## 8. Resíduos
- **PDV rápido do celular**: o carrinho dele não é conferido. Falta o dono dizer se ali vale a regra do celular ou a do caixa (é venda de
  balcão, com o cliente na frente, como no computador). A mesma função serve.
- **Pedido da mesa, o que depende das escolhas**: o preço do item com escolha, a escolha pausada e o combo pausado depois que o pedido entrou no
  carrinho não são conferidos. O pedido fica ali minutos, e antes desta rodada nada dele era conferido. Fechar pede as escolhas da tela
  relidas quando o pedido entra (`src/features/qrNaMesa/`, só leitura aqui).
- **As escolhas da tela são lidas quando ela abre**: a grade e a conferência usam as mesmas, então concordam, mas as duas só veem a mudança no
  cadastro das escolhas quando o celular reabre. É anterior à rodada.
- **A comanda que ficou aberta sem itens** (ajuste 1, e o da revisão para a gravação que falha): a tela diz quando o pedido esvazia pelo Tirar do
  pedido, no carrinho e na espera, que é o botão que aparece na hora. Esvaziando por outro caminho (Limpar carrinho, a lixeira de um item, a da lista
  de esperas) ou lançando noutra comanda, ela fica no salão sem aviso, e recarregar a página também esquece. A janela é a ida e volta de uma gravação.
  Fechar de vez é gravar a comanda já com os itens, de uma vez só, e isso muda o caminho de todo lançamento novo do celular.
- **O toque na grade soma na linha do pedido da mesa que tem observação** (rodada 320): o Chope que o garçom acrescenta vai para a cozinha com o
  "sem gelo" do cliente. É anterior à rodada, e é **decisão escrita da rodada 320** (`specs/pedido-da-mesa.md`, item 2 do ajuste da revisão, critério 31 e
  resíduo 2), que considerou e descartou pôr o item da grade em outra linha. Por que não mudou aqui está na seção 12, ponto 6. **Fechado na rodada 340**, por
  decisão do dono de 2026-12-30: o que o garçom ou o caixa acrescenta vai em linha separada, sem a observação (`specs/pedido-da-mesa-linha-separada.md`). A
  frase da seção 13, ponto 1, não mudou: limpar o carrinho continua levando os dois.
- **O garçom monta pela grade, por conta própria, a escolha que acabou no pedido da mesa** (ajuste da revisão): a tela não manda mais fazer isso, e diz
  por onde é, mas a grade continua aberta para vender o mesmo produto a quem pediu mais um, e não há como distinguir os dois toques. O item dele vai sem
  a marca, como todo item da pessoa. Por esse caminho o item em dobro da seção 12, ponto 1, continua possível: se o outro item do pedido também sai do
  carrinho, o pedido volta para a lista e o item pode ir duas vezes para a cozinha. O manual do celular avisa.
- **A internet que cai sem o aparelho perceber** (integração): a frase de esperar a internet só aparece quando o celular sabe que está sem rede. Sem isso,
  o Ver pedido responde "Sem internet, não dá para resolver o pedido da mesa. Confira a rede e toque de novo.", e nada se perde no banco.
- **Escolha que acabou, outra ainda por escolher e um item da pessoa no carrinho, os três juntos** (ajuste 1): a linha do item oferece lançar ou limpar
  antes do Ver pedido, e ali só limpar serve, porque o lançamento leva o que falta escolher com a marca. A conferência não sabe do que está por
  escolher, que mora na faixa (`src/features/qrNaMesa/`, só leitura aqui). Desde o ajuste da revisão, o aviso de Tirar do pedido, que sabe, diz o
  caminho certo: limpar, tocar em Ver pedido e pôr de novo o que é da pessoa.
- **Os outros avisos passageiros da tela** ainda podem ser apagados pelo relógio de um anterior; só o de Tirar do pedido foi corrigido.
- **Para a integração**: notas de atualização; em `docs/03_REGRAS_DE_NEGOCIO/COZINHA.md`, seção Acabou, dizer que no celular do garçom o item que
  acaba com o pedido aberto trava até tirar, e no caixa não; em `PDV.md`, no pedido da mesa, o que fazer quando um item acaba, e que a escolha é
  trocada sempre pelo próprio pedido, nunca pela grade.

## 9. Por que a tela é intuitiva
- **O problema aparece onde a pessoa está, com a saída no mesmo lugar.** O item ganha o motivo embaixo do nome, com quem avisou e a hora, e o
  "Tirar do pedido" no lugar da quantidade. Não há janela nova, nem pergunta.
- **O erro é evitado antes.** O garçom sabe que o prato acabou enquanto ainda está na mesa, e não depois, pela cozinha. Os botões de mandar
  travam, e a linha acima deles diz o que falta.
- **Nada some sozinho.** O item continua no pedido até a pessoa tocar, então ninguém entrega um pedido incompleto sem perceber.
- **Uma regra só na tela inteira.** O item que voltou guardado, o posto agora, a espera e o pedido da mesa têm a mesma cor, a mesma frase e o
  mesmo botão, que o garçom já conhece desde a 315.
- **No pedido da mesa, a frase diz o próximo passo**: avisar a mesa, e por onde trocar o sabor.
- **O caminho feliz não ganhou passo nem linha.**

## 10. Resultado da verificação da construção (2026-12-29)
22 de 22 critérios em sim.

- **41 testes novos**: 21 do gancho, 5 da tela, 6 do pedido da mesa, 6 da regra do pedido, 1 da regra do item e 2 do manual. Outros 9
  mudaram, os da seção 4 mais o das frases de tirar e o das esperas no manual.
- **Vistos falhando antes, pelo motivo certo**, com o código da `main`: 32 dos novos e 6 dos que mudaram. O Pão que acabou chegava ao banco, o
  Suco ia a R$ 10,00, a espera saía inteira no "Enviar todos", o pedido da mesa era gravado com o que a cozinha tinha acabado de tirar.
- **Passavam antes e ficam como guarda** (9 novos): o item já lançado, a marca que não aparece num pedido da tela, a lista vazia, a cópia offline,
  a grade e a conferência de acordo (2), a tela sem nada mudado, e o pedido da mesa com as escolhas velhas da tela (na regra e na tela). Os dois da
  315 sobre não somar ao travado, e o do item com escolha pausada, também passavam, porque o que cobram não mudou.
- **26 mutações**, uma de cada vez, com o código restaurado, todas pegas: entre elas travar só o que voltou do aparelho, marcar o item posto agora
  como vindo do aparelho, conferir o pedido da mesa com as escolhas da tela, mandar refazer sempre pela grade, aceitar a cópia offline e a lista
  vazia, conferir o que já está na comanda, somar no travado, guardar na espera o preço de agora, não conferir no caminho do envio, não esperar as
  escolhas com o pedido da mesa no carrinho, e deixar o relógio de um aviso apagar o seguinte.
- **Conferido por imagem** no Chrome sem janela, com os componentes e o CSS reais numa moldura de 360px: carrinho e lançamento, com itens comuns e do
  pedido da mesa, e o aviso de depois de tirar. Dali saíram a frase mais curta do pedido da mesa e fechar as folhas quando o pedido volta para a
  aba Comandas, porque elas ficam por cima do aviso.
- `npm run lint` sem erro e sem aviso; `npm test` com 874 arquivos e 14638 testes, verde; `npm run build` limpo. Sem migration, sem função de borda e
  sem regra de acesso no banco, então sem cenário de banco.

## 11. Ajuste 1 da revisão (2026-12-29)
Os cinco pontos do revisor foram conferidos no código e procedem. Todos foram corrigidos; do terceiro sobra o resíduo da seção 8.

### O que mudou
- **A observação do cliente não se perde (importante).** A grade e a folha de escolhas do celular não têm onde escrever, e a tela mandava montar de
  novo por elas um item com "sem gelo, alergia a limão". **Decisão: esse item é refeito pelo próprio pedido** ("Avise a mesa. Para trocar, limpe o
  carrinho e toque em Ver pedido na aba Comandas."), que traz a observação e a marca. O ajuste da revisão (seção 12) estendeu isso a todo item do pedido da
  mesa, com ou sem observação. Levar a observação para o item
  montado pela grade foi descartado: a tela teria de adivinhar qual item substitui qual, e com observação de alergia adivinhar errado é pior que
  um passo a mais.
- **O aviso de depois de tirar repete esse caminho**, porque a frase da linha some com o item. Ele fica 10 segundos, e o carrinho fecha para não ficar
  por cima dele.
- **O aviso não diz mais que o pedido da mesa voltou enquanto falta escolher outro item dele.** A tela passa ao Tirar do pedido se ainda há item por
  escolher (`faltaEscolher`): aí o aviso é "Chope saiu do pedido. Avise a mesa.", e a comanda continua sendo a do pedido, segura por este celular
  até ele sair da mão, como na rodada 320. Quando o que saiu foi uma escolha, ele diz também por onde trocar (seção 12).
- **Com um item da pessoa no carrinho, o passo é completo.** O Ver pedido é recusado enquanto houver algo no carrinho. A linha do item diz "tire do
  pedido, lance ou limpe o carrinho, e depois toque em Ver pedido na aba Comandas", e o aviso, "Lance ou limpe o carrinho primeiro, e depois toque
  em Ver pedido".
- **A comanda que ficou aberta sem itens é dita.** Quando o aviso da cozinha chega entre abrir a comanda e gravar os itens, e tirar o que acabou
  esvazia o pedido, o aviso acrescenta (desde a seção 12, também quando a gravação dos itens falha) "A Comanda 12 ficou aberta, sem itens: use no
  próximo pedido, ou peça ao caixa para cancelar.". A tela lembra só das que o próprio lançamento abriu, e confere na lista de comandas se ela ainda
  está aberta e vazia antes de falar. Vale na espera também.
- **O pedido da mesa não espera as escolhas da tela.** Ele é conferido só pelos produtos, que já chegaram, então com as escolhas a caminho ele já
  trava pelo aviso da cozinha, já mostra o preço de agora e pode ser lançado. O carrinho com outro item continua esperando. **Decisão:** o cardápio de
  agora existe também nesse meio tempo, com a marca `escolhasACaminho`, e só o item do pedido da mesa é conferido com ele. Conferir os outros pelos
  produtos, antes das escolhas, mudaria o que a 315 decidiu (o pedido que volta fica inteiro até ser conferido de uma vez).
- Consequência no envio: se as escolhas voltam a carregar com o lançamento no caminho, valem as do toque com os produtos de agora. Antes valia o
  cardápio inteiro do toque, e o que acabasse nesse instante ia para a cozinha.
- **Manual do celular**: o passo do pedido da mesa diz para lançar ou limpar o carrinho primeiro quando há outro item, e ganhou um passo sobre trocar a
  escolha que acabou sem perder a observação (reescrito na seção 12).

### Testes de antes que mudaram
- "espera a conferência quando as escolhas da tela ainda estão a caminho..." (gancho) cobrava a espera que o revisor pediu para tirar. Virou "com as
  escolhas da tela ainda a caminho, é conferido e lançado...", que continua cobrando que o que acabou não passa, e ganhou ao lado "com um item da
  pessoa junto, as escolhas a caminho ainda seguram o lançamento".
- "tirado o último item do pedido, com um da pessoa ficando..." (gancho) fixava o passo incompleto. Cobra agora o completo.
- "sem outro item do pedido ficando, a escolha é refeita pelo próprio pedido..." (regra do pedido) tinha um item do garçom no carrinho, caso que agora tem
  frase própria e teste próprio.

### Critérios de aceite novos
23. O item da mesa com observação é refeito pelo pedido, com a observação e a marca, e o aviso de tirar repete o caminho. Prova: "com observação do
    cliente, refeito pelo pedido..." (mesa); "nenhum item do pedido da mesa é refeito pela grade..." e "ao tirar a escolha que acabou, o aviso repete
    por onde trocar..." (pedido).
24. (mudou no ajuste da revisão, seção 12) Nenhum item do pedido da mesa é refeito pela grade, com ou sem observação, qualquer que seja o outro que fica: a
    frase manda sempre pelo próprio pedido, e o refeito não pega a observação de outra linha do mesmo produto. Prova: "a de outro item do mesmo
    produto..." e os 2 casos de "sem observação também: refeito..." (mesa); "nenhum item do pedido da mesa é refeito pela grade..." e "a escolha do
    combo..." (pedido).
25. Com outro item da mesa por escolher, e um produto que saiu da venda, o aviso não diz que não sobrou nada nem manda para a aba Comandas, porque não há o
    que trocar, e o resto vai com a marca para a comanda do pedido. Prova: "o único item pronto, com outro por escolher..." (mesa). Quando saiu uma
    escolha, vale o critério 32.
26. Com um item da pessoa ficando, a linha e o aviso dizem o passo completo, e ele funciona até o fim. Prova: "com um item do garçom ficando..."
    (mesa); "ficando um item da pessoa..." e "ao tirar do pedido da mesa, com um item da pessoa ficando..." (pedido); "tirado o último item do
    pedido..." (gancho).
27. O carrinho só com itens do pedido da mesa é conferido e lançado com as escolhas da tela a caminho; com outro item junto, espera. Prova: "com as escolhas
    da tela ainda a caminho..." e "com um item da pessoa junto..." (gancho); "com as escolhas da tela a caminho, só o item..." (pedido).
28. A comanda que o lançamento parado abriu e ficou vazia é dita ao tirar o último item, no carrinho e na espera, e só ela: não a que ganhou itens, a
    cancelada, a que já estava aberta, nem a que uma espera ainda vai usar. Prova: os casos de "a comanda que o lançamento parado deixou aberta"
    (gancho; 7 no ajuste 1, 11 com os da seção 12); "diz a comanda que o lançamento parado..." (pedido).
29. As escolhas que voltam a carregar com o lançamento no caminho não fazem o preço velho valer nem deixam passar o que acabou. Prova: os 2 casos de "as
    escolhas voltam a carregar com o lançamento no caminho" (gancho).
30. O manual diz como trocar a escolha sem perder a observação, e o que fazer com outro item no carrinho. Prova: "no pedido da mesa, diz para trocar a
    escolha que acabou sempre pelo próprio pedido..." (`celular.esperas.test.js`).

### Resultado da verificação
30 de 30 critérios em sim, como estavam escritos naquele ajuste. O 24, que aceitava montar pela grade o item sem observação, foi reprovado pela revisão de
segurança e mudou (seção 12).

- **23 testes novos**: 7 da regra do pedido, 10 do gancho, 5 do pedido da mesa e 1 do manual. Outros 3 mudaram, os listados acima.
- **Vistos falhando antes, pelo motivo certo**, com o código da construção: 15 dos novos e 2 dos que mudaram. Os outros 8 novos já passavam e ficam como
  guarda: montar pela grade sem observação, a espera com item da pessoa junto, o preço do toque com as escolhas recarregando e os 5 casos em que a
  comanda aberta não é assunto.
- **25 mutações**, uma de cada vez, com o código restaurado. 24 foram pegas de primeira; a que sobrou (falar também da comanda que já estava aberta) virou
  o teste "não fala da comanda que alguém já tinha aberto vazia...", que a pega.
- **Conferido por imagem** no Chrome sem janela, com os componentes e o CSS reais: as duas frases novas na linha do item, com observação, e o aviso mais
  comprido, com a comanda aberta. Nada corta nem empurra o botão de tirar.
- `npm run lint` sem erro e sem aviso; `npm test` com 874 arquivos e 14661 testes, verde; `npm run build` limpo. Sem migration e sem cenário de banco.
  Na primeira passada, com a suíte de outra rodada rodando na mesma máquina, o `manuaisRotulosGuard` estourou o limite de 5 segundos por teste; sozinho ele
  leva 2,6 segundos e passa, e a suíte inteira passou na repetição, sem mudar nada.

### Por que continua intuitiva
A frase diz um caminho só, o que funciona naquele carrinho, em vez de um que a tela recusaria depois ou que perderia o que o cliente escreveu. O caminho
comum não ganhou passo nem linha, e o pedido da mesa deixou de esperar à toa com a internet ruim.

## 12. Ajuste da revisão (2026-12-29)
Seis pontos, da revisão e da revisão de segurança, conferidos no código antes de mexer. Cinco procedem e foram corrigidos. O sexto conflita com uma decisão
escrita da rodada 320, e ficou como estava, com o porquê abaixo. A `main`, com a rodada 317, entrou na branch por merge antes de tudo, sem conflito.

### O que mudou
1. **O item da mesa não vai mais em dobro para a cozinha (segurança B-1 e A-1).** Reproduzido na tela inteira com o código de antes: Chope e Refri da
   mesa no carrinho, a Coca acaba, a tela manda "monte de novo com outra escolha", o garçom monta o Refri de Fanta pela grade, e o Chope também sai,
   porque acabou ou porque o cliente desistiu e ele tirou pela lixeira. O Refri vai para a comanda sem a marca, o pedido volta inteiro para a lista, e
   o Refri vai outra vez. **Decisão: nenhum item do pedido da mesa é refeito pela grade.** A frase manda sempre pelo próprio pedido, que traz a marca
   e a observação: "Avise a mesa. Para trocar, limpe o carrinho e toque em Ver pedido na aba Comandas." (texto completado na integração, seção 13). A conta que procurava observação em outra
   linha saiu, porque não decide mais nada. Com um item do garçom junto, a frase é completa: "limpe o carrinho, toque em Ver pedido na aba Comandas e
   ponha de novo o que você acrescentou". Os dois caminhos de quando não fica outro item do pedido (tirar, e lançar ou limpar antes) não mudaram.
2. **O aviso diz por onde trocar antes de o resto ser lançado.** Tirada a única escolha pronta, com outra por fazer, o aviso era só "Avise a mesa.", e
   a faixa logo abaixo pede para escolher e lançar: quem a seguia tirava o pedido da lista e perdia o item, com a "alergia a limão" escrita nele.
   Agora é "Avise a mesa. Para trocar, toque em Ver pedido na aba Comandas antes de lançar.", por 10 segundos. Com um item do garçom no carrinho, em
   que o Ver pedido é recusado, o caminho é o de limpar e pôr de novo. O que dizer do pedido da mesa depois de tirar virou uma função pura
   (`pedidoDaMesaDepoisDeTirar`), que olha o que saiu, o que ficou e o que falta escolher. O produto que saiu da venda não tem o que trocar, e
   continua só com "Avise a mesa.".
3. **A quantidade é dita (segurança A-2).** No lançamento e na espera, a linha do que trava diz quantos eram quando passa de um: "3× Refri (Coca):
   Coca acabou. Bea avisou às 19:40. Monte de novo com outra escolha.". O aviso de tirar também: "3× Refri (Coca) saiu do pedido.". Com um, o texto é
   o de sempre. No carrinho a linha do item já mostrava "3×", e a frase não repete. Vale para o pedido comum, o que voltou guardado, a espera e o
   pedido da mesa. A linha do preço que mudou não ganhou a quantidade: o item continua no pedido, e ninguém vai montá-lo de novo.
4. **A folha de esperas não tapa mais o aviso da comanda aberta (segurança A-3).** Com mais de uma espera na lista, ela ficava aberta por cima de "A
   Comanda 12 ficou aberta, sem itens". Agora fecha quando há esse aviso. Sem ele, continua aberta para a pessoa seguir com as outras.
5. **A comanda aberta e vazia é dita também quando a gravação dos itens falha.** Ela é lembrada assim que abre com itens a gravar, e esquecida quando
   eles são gravados. A que a pessoa abre vazia porque quis, pelo "Criar Comanda", não entra.
6. **Não mudou: o toque na grade continua somando na linha do pedido da mesa.** A correção pedida era pôr o item em outra linha, "se não conflitar com
   uma decisão da rodada 320", e conflita:
   - o item 2 do ajuste da revisão de `specs/pedido-da-mesa.md` diz: "A soma na grade, ou no "+", continua na mesma linha, como em qualquer item com
     observação. [...] Preferi isso a a grade criar outra linha: a linha nova não resolveria o "+" da própria linha, e mudaria a grade para todo item
     com observação.". O critério 31 e o resíduo 2 de lá registram o mesmo;
   - feita a mudança como experimento, a prova desse critério cai ("o que o garçom somou na grade fica no carrinho..."): quando o pedido sai do
     carrinho, o aviso deixa de dizer "e o que você pôs a mais ficou", porque essa conta olha só as linhas com a marca. Consertar é mexer em
     `src/features/qrNaMesa/`, só leitura aqui;
   - a Frente de Caixa soma do mesmo jeito, e o celular ficaria com outra regra para o mesmo pedido.

   Mudar isso é uma decisão para as duas telas, e fica registrada na seção 8.

O **manual do celular** diz agora para trocar a escolha sempre pelo próprio pedido, antes de lançar, e por quê.

### Testes de antes que mudaram
- "sem observação, montar pela grade continua valendo..." (mesa) cobrava o caminho que põe o item em dobro. Deu lugar aos 2 casos de "sem observação
  também: refeito...".
- "o item com observação do cliente..." e "e também quando o item montado pela grade somaria..." (pedido) viraram "nenhum item do pedido da mesa é
  refeito pela grade...", que passa pelos arranjos dos dois, com e sem observação, todos agora pelo próprio pedido. Saiu só o da linha travada em que
  a grade não somaria, que não tem mais sentido.
- "a frase manda avisar a mesa; com outro item do pedido ficando..." (pedido) cobra a frase nova. "ao tirar a escolha que só o próprio pedido
  refaz..." virou "ao tirar a escolha que acabou, o aviso repete por onde trocar...", com os três caminhos.
- "o aviso que chega com a conferência do pedido no ar..." (mesa) tem 2 Chopes, e a linha do lançamento passou a dizer "2× Chope: Chope acabou.".
- O do manual sobre trocar a escolha cobra o texto novo.

### Critérios de aceite novos
31. A escolha de um item da mesa que acaba com outro item do pedido no carrinho chega à comanda uma vez só e com a marca, quando o outro também acaba
    e quando o garçom o tira pela lixeira. Prova: os 2 casos de "sem observação também: refeito..." (mesa); "nenhum item do pedido da mesa é refeito
    pela grade..." (pedido).
32. Com outro item da mesa por escolher, tirar a única escolha pronta diz por onde trocar antes de lançar, por 10 segundos e sem folha por cima, e o
    caminho traz de volta o item com a observação. Prova: "a escolha do único item pronto, com outro por escolher..." (mesa); os 2 casos de "tirada a
    única escolha pronta..." (gancho); "o que dizer do pedido da mesa depois de tirar..." (pedido).
33. Com um item da pessoa junto do pedido da mesa, a linha e o aviso dizem para pôr de novo o que é dela. Prova: "com um item do garçom junto..."
    (mesa); "com outro item do pedido e um da pessoa ficando..." (pedido).
34. O que trava diz quantos eram, na linha e no aviso de tirar, quando passa de 1, no pedido de agora, no que voltou guardado e na espera; com 1 o
    texto é o de antes, e no carrinho a frase não repete. Prova: "a quantidade do que trava..." e "no carrinho, a linha do item já mostra..."
    (pedido); "com mais de um, o aviso de tirar diz quantos saíram..." (gancho); "no lançamento, o item que trava diz quantos eram..." (tela).
35. Com outra espera na lista, a folha fecha para o aviso da comanda aberta ser lido, e sem esse aviso continua aberta. Prova: "na espera, com outra
    na lista..." (gancho).
36. A comanda que o lançamento abriu e ficou vazia porque a gravação dos itens falhou é dita ao tirar o último item, no carrinho e na espera; a que
    não chegou a abrir, e a que a pessoa abriu vazia, não. Prova: os 2 casos de "...também quando a gravação dos itens falha por erro" e "não fala da
    comanda que não abriu..." (gancho).
37. O manual manda trocar a escolha pelo próprio pedido, antes de lançar, e diz por quê. Prova: "no pedido da mesa, diz para trocar a escolha que
    acabou sempre pelo próprio pedido..." (`celular.esperas.test.js`).

### Resultado da verificação
37 de 37 critérios em sim, contando os da seção 5 e os do ajuste 1.

- **17 testes novos**: 5 da regra do pedido, 7 do gancho, 1 da tela e 4 do pedido da mesa. Outros 4 mudaram e 3 deram lugar a eles, os listados acima.
- **Vistos falhando antes, pelo motivo certo**, com o código do ajuste 1: 15 dos novos e os 4 que mudaram. Os outros 2 novos já passavam e ficam como
  guarda: a frase do carrinho que não repete a quantidade, e a comanda que não abriu ou que a pessoa abriu vazia.
- **O dobro foi reproduzido** com o código de antes, na tela inteira e nos dois caminhos: a comanda recebia o Refri de Fanta sem a marca, e depois
  outro com ela.
- **20 mutações**, uma de cada vez, com o código restaurado, todas pegas: entre elas não dizer para pôr de novo o item da pessoa, ignorar o que falta
  escolher, mostrar "1×", não fechar a folha de esperas ou fechá-la sempre, lembrar a comanda que não abriu, e não esquecer a que recebeu os itens.
- `npm run lint` sem erro e sem aviso; `npm test` com 878 arquivos e 14777 testes, verde, já com a `main` da rodada 317; `npm run build` limpo. Sem
  migration, sem banco e sem cenário.
- **Sem conferência por imagem neste ajuste**: nenhum componente nem CSS mudou, e as frases novas são mais curtas que as maiores já conferidas no ajuste 1.

### Por que continua intuitiva
A frase do item manda para um lugar só, o mesmo "Ver pedido" que o garçom já usou para pegar o pedido, e diz o que fazer com o que é dele. Quem vai
montar de novo lê quantos eram, sem depender da memória. E o aviso que pede uma ação não fica mais escondido atrás de uma folha. O caminho comum não
ganhou passo nem linha.

## 13. Integração (2026-12-29)
A revisão aprovou o ajuste com três pontos menores, fechados aqui. A `main`, com a rodada 318, entrou por merge sem conflito.

1. **O que o garçom somou na linha do pedido também se perdia ao limpar o carrinho.** A frase só mandava pôr de novo o que era dele quando estava em
   linha separada. O toque na grade soma na linha do pedido (rodada 320), e dali não se distingue quanto veio do cliente. Agora a frase é uma só, e
   lembra sempre: "Avise a mesa. Para trocar, limpe o carrinho, toque em Ver pedido na aba Comandas e ponha de novo o que você tiver acrescentado.".
   O caminho `limparERepor` saiu. O texto da seção 12, pontos 1 e 2, e do critério 33 passa a ser este.
2. **Sem internet, a frase mandava para um caminho que não funciona.** O Ver pedido não põe na comanda sem rede, e o carrinho limpo prendia o resto
   do pedido, que podia ir pela fila do aparelho. Agora a frase diz "espere a internet voltar e só então" antes do passo, na linha do item e no aviso de
   tirar, e volta ao normal quando a internet volta. O item do garçom continua sendo montado pela grade, que funciona sem internet.
3. **O resíduo do item montado pela grade por conta própria** diz agora a consequência (seção 8).

38. Com o Chope somado na linha do pedido, a frase lembra de pôr de novo, e quem a segue leva os dois Chopes para a comanda. Prova: "com o que o garçom
    acrescentou, em linha dele ou somado na do pedido..." (mesa).
39. Sem internet, a troca espera ela voltar, por qualquer dos caminhos, e a frase volta quando ela volta. Prova: "sem internet, a troca espera ela
    voltar..." (pedido); "a internet cai com o item travado..." (mesa).

Testes vistos falhando antes. O teste "com um item do garçom junto..." deu lugar ao do critério 38, e o `limparERepor` saiu dos da regra.
