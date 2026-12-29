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
    acabou é refeita pela grade; a do combo, que a grade do celular não tem, limpando o carrinho e tocando em "Ver pedido" de novo. O item
    com observação do cliente também só é refeito limpando o carrinho (ajuste 1, seção 11);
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
  aviso não diz que não sobrou nada (ajuste 1).
- **O garçom somou unidades ao item da mesa que acabou**: a linha é uma só, e sai inteira.
- **O item da mesa tem observação, e há um item do garçom no carrinho** (ajuste 1): "limpe o carrinho" tira também o do garçom. Lançar o resto não
  serve, porque a marca iria junto e o pedido sairia da lista. Ele vê os itens antes de limpar, e põe o dele de novo.
- **O aviso da cozinha chega entre abrir a comanda nova e gravar os itens** (ajuste 1): a comanda já está aberta no salão, e nenhum item foi.
  Se sobra algo no pedido, ele vai para ela. Se não sobra, o aviso de Tirar do pedido diz qual ficou aberta e o que fazer com ela.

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
- **A comanda que ficou aberta sem itens** (ajuste 1): a tela diz quando o pedido esvazia pelo Tirar do pedido, no carrinho e na espera, que é o
  botão que aparece na hora. Esvaziando por outro caminho (Limpar carrinho, a lixeira de um item, a da lista de esperas) ou lançando noutra
  comanda, ela fica no salão sem aviso, e recarregar a página também esquece. A janela é a ida e volta de uma gravação. Fechar de vez é gravar
  a comanda já com os itens, de uma vez só, e isso muda o caminho de todo lançamento novo do celular.
- **O toque na grade soma na linha do pedido da mesa que tem observação** (rodada 320): o Chope que o garçom acrescenta vai para a cozinha com o
  "sem gelo" do cliente. É anterior à rodada. O ajuste 1 só garante que a tela não mande fazer isso.
- **Escolha que acabou, outra ainda por escolher e um item da pessoa no carrinho, os três juntos** (ajuste 1): a linha oferece lançar ou limpar
  antes do Ver pedido, e ali só limpar serve, porque o lançamento leva o que falta escolher com a marca. A conferência não sabe do que está por
  escolher, que mora na faixa (`src/features/qrNaMesa/`, só leitura aqui).
- **Os outros avisos passageiros da tela** ainda podem ser apagados pelo relógio de um anterior; só o de Tirar do pedido foi corrigido.
- **Para a integração**: notas de atualização; em `docs/03_REGRAS_DE_NEGOCIO/COZINHA.md`, seção Acabou, dizer que no celular do garçom o item que
  acaba com o pedido aberto trava até tirar, e no caixa não; em `PDV.md`, no pedido da mesa, o que fazer quando um item acaba.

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
  carrinho e toque em Ver pedido na aba Comandas."), que traz a observação e a marca. Vale também quando o travado não tem observação, mas fica no
  carrinho outra linha do mesmo produto que tem: o item da grade somaria nela, e iria com a observação do outro. Levar a observação para o item
  montado pela grade foi descartado: a tela teria de adivinhar qual item substitui qual, e com observação de alergia adivinhar errado é pior que
  um passo a mais.
- **O aviso de depois de tirar repete esse caminho**, porque a frase da linha some com o item. Ele fica 10 segundos, e o carrinho fecha para não ficar
  por cima dele.
- **O aviso não diz mais que o pedido da mesa voltou enquanto falta escolher outro item dele.** A tela passa ao Tirar do pedido se ainda há item por
  escolher (`faltaEscolher`): aí o aviso é "Chope saiu do pedido. Avise a mesa.", e a comanda continua sendo a do pedido, segura por este celular
  até ele sair da mão, como na rodada 320.
- **Com um item da pessoa no carrinho, o passo é completo.** O Ver pedido é recusado enquanto houver algo no carrinho. A linha do item diz "tire do
  pedido, lance ou limpe o carrinho, e depois toque em Ver pedido na aba Comandas", e o aviso, "Lance ou limpe o carrinho primeiro, e depois toque
  em Ver pedido".
- **A comanda que ficou aberta sem itens é dita.** Quando o aviso da cozinha chega entre abrir a comanda e gravar os itens, e tirar o que acabou
  esvazia o pedido, o aviso acrescenta "A Comanda 12 ficou aberta, sem itens: use no próximo pedido, ou peça ao caixa para cancelar.". A tela lembra
  só das que o próprio lançamento abriu, e confere na lista de comandas se ela ainda está aberta e vazia antes de falar. Vale na espera também.
- **O pedido da mesa não espera as escolhas da tela.** Ele é conferido só pelos produtos, que já chegaram, então com as escolhas a caminho ele já
  trava pelo aviso da cozinha, já mostra o preço de agora e pode ser lançado. O carrinho com outro item continua esperando. **Decisão:** o cardápio de
  agora existe também nesse meio tempo, com a marca `escolhasACaminho`, e só o item do pedido da mesa é conferido com ele. Conferir os outros pelos
  produtos, antes das escolhas, mudaria o que a 315 decidiu (o pedido que volta fica inteiro até ser conferido de uma vez).
- Consequência no envio: se as escolhas voltam a carregar com o lançamento no caminho, valem as do toque com os produtos de agora. Antes valia o
  cardápio inteiro do toque, e o que acabasse nesse instante ia para a cozinha.
- **Manual do celular**: o passo do pedido da mesa diz para lançar ou limpar o carrinho primeiro quando há outro item, e ganhou um passo sobre trocar a
  escolha que acabou sem perder a observação.

### Testes de antes que mudaram
- "espera a conferência quando as escolhas da tela ainda estão a caminho..." (gancho) cobrava a espera que o revisor pediu para tirar. Virou "com as
  escolhas da tela ainda a caminho, é conferido e lançado...", que continua cobrando que o que acabou não passa, e ganhou ao lado "com um item da
  pessoa junto, as escolhas a caminho ainda seguram o lançamento".
- "tirado o último item do pedido, com um da pessoa ficando..." (gancho) fixava o passo incompleto. Cobra agora o completo.
- "sem outro item do pedido ficando, a escolha é refeita pelo próprio pedido..." (regra do pedido) tinha um item do garçom no carrinho, caso que agora tem
  frase própria e teste próprio.

### Critérios de aceite novos
23. O item da mesa com observação é refeito pelo pedido, com a observação e a marca, e o aviso de tirar repete o caminho. Prova: "com outro item do
    pedido ficando, a tela não manda montar pela grade..." (mesa); "o item com observação do cliente..." e "ao tirar a escolha que só o próprio
    pedido refaz..." (pedido).
24. O que é refeito não pega a observação de outra linha do mesmo produto; sem observação em jogo, montar pela grade continua valendo. Prova: "a de outro
    item do mesmo produto..." e "sem observação, montar pela grade..." (mesa); "e também quando o item montado pela grade somaria..." (pedido).
25. Com outro item da mesa por escolher, o aviso não diz que não sobrou nada nem manda para a aba Comandas, e o resto vai com a marca para a comanda do
    pedido. Prova: "o único item pronto, com outro por escolher..." (mesa).
26. Com um item da pessoa ficando, a linha e o aviso dizem o passo completo, e ele funciona até o fim. Prova: "com um item do garçom ficando..."
    (mesa); "ficando um item da pessoa..." e "ao tirar do pedido da mesa, com um item da pessoa ficando..." (pedido); "tirado o último item do
    pedido..." (gancho).
27. O carrinho só com itens do pedido da mesa é conferido e lançado com as escolhas da tela a caminho; com outro item junto, espera. Prova: "com as escolhas
    da tela ainda a caminho..." e "com um item da pessoa junto..." (gancho); "com as escolhas da tela a caminho, só o item..." (pedido).
28. A comanda que o lançamento parado abriu e ficou vazia é dita ao tirar o último item, no carrinho e na espera, e só ela: não a que ganhou itens, a
    cancelada, a que já estava aberta, nem a que uma espera ainda vai usar. Prova: os 7 casos de "a comanda que o lançamento parado deixou aberta"
    (gancho); "diz a comanda que o lançamento parado..." (pedido).
29. As escolhas que voltam a carregar com o lançamento no caminho não fazem o preço velho valer nem deixam passar o que acabou. Prova: os 2 casos de "as
    escolhas voltam a carregar com o lançamento no caminho" (gancho).
30. O manual diz como trocar a escolha sem perder a observação, e o que fazer com outro item no carrinho. Prova: "no pedido da mesa, diz como trocar..."
    (`celular.esperas.test.js`).

### Resultado da verificação
30 de 30 critérios em sim.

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
