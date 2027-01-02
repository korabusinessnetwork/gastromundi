/**
 * Manuais da área "No celular" (rodada 228).
 *
 * Cada nome entre aspas curvas é o texto da tela, conferido no código pelo
 * teste conteudoParte2.test.js. Telas lidas: MobilePage e useMobilePage,
 * BottomNav, PedidoTab, ComandasTab, PainelTab, MaisTab, as folhas
 * LancarSheet, CarrinhoSheet, EsperasSheet e DetalheComandaSheet, BarraEsperas,
 * Guarda, o PDV rápido (PdvModulo), o registro dos módulos do Mais e a ida
 * direta ao celular depois do login (InicioApp).
 *
 * Ajuste 1 da revisão, contra as telas da main: o aviso Caixa fechado com Abrir
 * caixa, Verificar de novo e Sair (Guarda, MobilePage, regras/primeirosPassos e
 * a janela AberturaCaixaModal), o QR Code do Pix no PDV rápido (PdvModulo,
 * QrPix, useCobrancaPix) e o botão do alto quando a internet cai (MobilePage).
 * A tela cheia Sem internet da Guarda não é desenhada por nenhuma tela.
 *
 * Ajuste 2 da revisão: o botão sem internet aparece com redeOnline === false e
 * um ponteEndereco guardado na configuração, sem conferir se a ponte está
 * ligada agora.
 *
 * Rodada 281 (TD069): o pedido em espera deixou de viver só no estado da tela.
 * Ele fica guardado no aparelho, por estabelecimento e por pessoa, por até duas
 * horas (useEsperasGuardadas e features/comandas/dados/esperasGuardadas), e
 * sair com espera pergunta antes (SairComEsperas).
 *
 * Rodada 314: o pedido sendo montado (o carrinho) também fica guardado no
 * aparelho, do mesmo jeito (useCarrinhoGuardado e
 * features/comandas/dados/carrinhoGuardado), volta com aviso, e "Sair sem
 * lançar" não apaga mais o carrinho (SairComCarrinho).
 *
 * Rodada 315 (TD102): o carrinho e a espera que voltam do aparelho são conferidos com
 * o cardápio de agora (pedidoConferido, useCatalogoDeAgora), e a espera levada à página
 * do Wi-Fi do caixa volta pedindo para conferir a comanda, como o carrinho.
 *
 * Rodada 316 (decisão do dono, "Travar no celular"): o pedido aberto na tela, a espera feita
 * agora e o item do pedido da mesa passam pela mesma conferência. No caixa do computador, não.
 *
 * Rodada 342 (TD116): transferir itens pelo celular, com a senha do administrador ou do
 * gerente (TransferirItensSheet, features/comandas/regras/transferirItens).
 *
 * Rodada 343 (decisão do dono de 2026-12-30): a observação do item no carrinho do celular, igual ao "Obs." da
 * Frente de Caixa (CarrinhoSheet, features/comandas/componentes/ObservacoesDoItem).
 *
 * Rodada 347 (decisões do dono de 2026-12-30): mudar a mesa e o apelido pela folha da comanda, sem senha (MudarMesaSheet), e
 * os Manuais no aviso Caixa fechado (Guarda).
 *
 * Tela nula de propósito: no computador, o botão de ir para a tela abriria a tela do
 * celular. No celular, a tela do fim está em regras/fimNoCelular.js (rodada 341).
 */

export const MANUAIS = [
  {
    id: "celular-usar-no-celular",
    area: "celular",
    titulo: "Usar o sistema no celular",
    resumo: "No celular, o sistema abre na tela do garçom, com quatro abas embaixo: Pedido, Comandas, Painel e Mais.",
    modulo: null,
    tela: null,
    secoes: [
      {
        titulo: "Entrar",
        passos: [
          "Abra o sistema no navegador do celular e entre com o seu usuário e a sua senha.",
          "Quem tem a permissão de tirar pedidos cai direto na tela do garçom.",
          "Embaixo ficam as abas “Pedido”, “Comandas”, “Painel” e “Mais”.",
        ],
        dica: "A permissão é a “Palm, tirar pedidos”, que de fábrica todos os cargos têm.",
      },
      {
        titulo: "Sair",
        passos: [
          "Na aba “Pedido”, toque no ícone de sair, no alto da tela.",
          "Com itens no carrinho que ainda não foram lançados, o celular pergunta antes. “Lançar e sair” abre o lançamento: escolha a comanda e lance, e o celular sai sozinho. “Sair sem lançar” sai, e o pedido fica guardado neste celular só para você, por até 2 horas: ele volta no carrinho quando você entrar de novo, no mesmo estabelecimento. Os itens do pedido da mesa não ficam guardados no celular e continuam na aba “Comandas”. “Continuar no pedido” fica na tela, com os itens.",
          "Se houver pedido em espera, o celular pergunta antes de sair e diz quantos são, e também se há um pedido sendo montado.",
        ],
        dica: "Sem internet, o pedido lançado pelo “Lançar e sair” fica guardado para enviar, e o celular não sai: ele só vai para a cozinha com alguém no sistema.",
      },
    ],
  },
  {
    id: "celular-lancar-um-pedido",
    area: "celular",
    titulo: "Lançar um pedido pelo celular",
    resumo: "Na aba Pedido o garçom escolhe os produtos, confere o carrinho e lança na comanda, e o pedido vai para a cozinha.",
    modulo: null,
    tela: null,
    secoes: [
      {
        titulo: "Escolher os produtos",
        passos: [
          "Na aba “Pedido”, toque na categoria ou procure no campo “Buscar item…”.",
          "Toque no produto para pôr no pedido. Cada toque soma mais um, e a quantidade aparece no cartão.",
          "Produto com escolha, como sabor ou ponto, mostra “a partir de” no preço e abre as opções no toque.",
        ],
      },
      {
        titulo: "Conferir e lançar",
        passos: [
          "Toque no carrinho, embaixo da tela, para abrir “Seu pedido” e conferir as quantidades.",
          "O cliente pediu diferente, como sem cebola? Toque em “Obs.” na linha do item, escreva e toque no botão de confirmar, ao lado. A observação vira uma etiqueta embaixo do item, vai para a cozinha com ele e sai com um toque no xis. O que você escreveu vale mesmo sem confirmar, e vale para todas as unidades da linha. Para mais um igual, com a observação, toque no mais da linha. Para mais um sem ela, toque de novo no produto, no cardápio: ele entra em outra linha.",
          "Toque em “Lançar pedido”.",
          "Digite o “Nº da Comanda” no teclado da tela. A “Mesa” é opcional, com teclado de números ou de letras. A comanda que já tem mesa mostra a dela, e quem troca é o “Mudar mesa”, na aba “Comandas”.",
          "Toque em “Criar e Lançar” para uma comanda nova, ou em “Adicionar à Comanda” se ela já existe.",
        ],
        dica: "Com o movimento grande, use “Deixar em espera e ir pra próxima” para guardar o pedido e enviar vários de uma vez.",
      },
      {
        titulo: "Se a página recarregar no meio do pedido",
        passos: [
          "O pedido que você está montando fica guardado no celular a cada item, por até 2 horas: recarregar a página, fechar o navegador ou a bateria acabar não apaga.",
          "Ao abrir de novo, os itens voltam para o carrinho e a tela avisa “O pedido que você estava montando voltou. Confira e lance, ou limpe o carrinho.” Se não quer mais o pedido, toque em “Limpar carrinho”, no carrinho.",
          "Depois de lançado na comanda, ou de ficar em espera, ele sai do celular na hora e não volta.",
          "Se a página recarregar enquanto o pedido está sendo lançado, ele volta e a tela diz em qual comanda ele estava sendo lançado: abra essa comanda e confira se os itens já estão lá antes de lançar de novo, para nada ir duas vezes para a cozinha. Se já estiverem, limpe o carrinho. No carrinho e no lançamento, uma linha diz que o pedido pode já estar nessa comanda, até você lançar, limpar o carrinho ou tirar os itens que voltaram. Pôr outro item não tira essa linha.",
        ],
        dica: "Ele volta só para você, no mesmo estabelecimento: outra pessoa que entrar no mesmo celular não vê o seu pedido. Passadas 2 horas da última mudança, ele é descartado e a tela avisa, porque a mesa já pode ter pedido de novo. Os itens que vieram do pedido da mesa não ficam guardados no celular: se a página recarregar antes de lançar, o pedido continua na aba “Comandas”, para pôr na comanda de novo. Se outros itens voltaram junto no carrinho, lance ou limpe o carrinho primeiro, e depois toque em “Ver pedido”.",
      },
      {
        titulo: "Se o cardápio mudar com o pedido no celular",
        passos: [
          "O pedido que ainda não foi lançado é conferido com o cardápio de agora: o que você está montando e o que voltou guardado. Se algo mudou, uma linha fixa na aba “Pedido” diz onde conferir, até você resolver.",
          "Item que a cozinha avisou que acabou, ou que saiu da venda, continua no carrinho, em destaque, com o motivo e quem avisou. O “Lançar pedido” espera: toque em “Tirar do pedido” nesse item, e o resto pode ser lançado. O que já está na comanda não muda.",
          "Item que mudou de preço vai com o preço de agora. No carrinho, a linha dele diz quanto era, e o total já conta o valor novo: avise a mesa, se precisar.",
          "Se foi uma escolha que acabou, como o sabor, ou se as escolhas do produto mudaram no cadastro, a tela pede para montar o item de novo: toque em “Montar de novo” nesse item, escolha outra opção e toque em “Trocar no pedido”. O item novo fica no mesmo lugar, com a mesma quantidade e a observação que você tinha escrito, pelo preço de agora. Se a mesa não quer mais, toque em “Tirar do pedido”. Com o botão parado, a linha do item diz por quê, como quando nenhuma opção está à venda.",
        ],
        dica: "No caixa do computador, o item que acabou com o pedido aberto ainda pode ser lançado: ali o cliente pode já estar com o último na mão. Sem internet, o celular não tem o cardápio de agora para conferir, e o pedido segue como você montou. Quando a internet voltar e o cardápio for carregado de novo, ele é conferido: se aparecer o aviso de que ela voltou, toque em “Recarregar”.",
      },
    ],
  },
  {
    id: "celular-pedidos-em-espera",
    area: "celular",
    titulo: "Guardar pedidos em espera e enviar todos juntos",
    resumo: "No movimento, o garçom anota vários pedidos seguidos no celular e envia todos para a cozinha de uma vez.",
    modulo: null,
    tela: null,
    secoes: [
      {
        titulo: "Guardar",
        passos: [
          "Depois de escolher os produtos e digitar a comanda, toque em “Deixar em espera e ir pra próxima”.",
          "O pedido fica guardado no celular, e a tela já fica pronta para o próximo.",
        ],
        dica: "O pedido em espera fica guardado no celular por até 2 horas: recarregar a página, fechar o navegador, a bateria acabar ou tocar em “Sem internet, lançar pelo Wi-Fi do caixa” não apaga mais. Ele volta só para você, no mesmo estabelecimento: outra pessoa que entrar no mesmo celular não vê os seus pedidos em espera. Passadas 2 horas da última mudança, ele é descartado e a tela avisa, porque a mesa já pode ter pedido de novo.",
      },
      {
        titulo: "Enviar",
        passos: [
          "Com pedidos guardados, aparece a barra “Revisar e enviar”. Toque nela.",
          "Em “Pedidos em espera”, confira a lista. O item com observação diferente fica separado, com ela ao lado do nome. Dá para tirar um pedido antes de enviar.",
          "Toque em “Enviar todos”.",
          "Se o cardápio mudar com o pedido em espera, uma linha fixa diz qual comanda conferir, e a lista diz, em cada pedido, o item que mudou de preço, com quanto era, e o que não pode mais ir. Antes de enviar, se foi a escolha que acabou, toque em “Montar de novo” nesse item: a quantidade e a observação vão junto. Para o que não vai mais, toque em “Tirar do pedido”. Se você enviar sem resolver, os outros pedidos vão, e ele fica na lista com o aviso.",
          "Se outro aparelho fechou a comanda de um pedido em espera, ele fica na lista e não vai no “Enviar todos” até você decidir. Para pôr na comanda, veja de quem ela é: o botão diz a mesa e o nome de quem está com ela agora, ou que ela vai ser aberta de novo. Se é outro cliente, toque em “Trocar a comanda” e digite o número certo: o pedido vai junto, com as observações.",
        ],
        dica: "Enquanto não forem enviados, os pedidos em espera não chegam à cozinha.",
      },
      {
        titulo: "Sair com pedido em espera",
        passos: [
          "Ao tocar em sair com pedidos em espera, o celular pergunta antes e diz quantos são.",
          "Toque em “Revisar e enviar” e depois em “Enviar todos” para mandar para a cozinha antes de sair: com tudo enviado, o celular sai do sistema sozinho. Se algum pedido não for, ele fica na lista com o aviso, e você continua no sistema. Sem internet, os pedidos ficam guardados para enviar, e você continua no sistema até eles irem para a cozinha.",
          "Ou toque em “Sair mesmo assim”: os pedidos ficam guardados e voltam quando você entrar de novo neste celular, no mesmo estabelecimento, por até 2 horas.",
        ],
        dica: "Enquanto os pedidos estão sendo enviados, o celular não sai: espere o envio terminar. Se o celular não conseguir guardar, por falta de espaço, por exemplo, a pergunta avisa que o pedido pode se perder ao sair, e a lista de pedidos em espera também. Nesse caso, envie antes de sair.",
      },
    ],
  },
  {
    id: "celular-comandas",
    area: "celular",
    titulo: "Ver as comandas e acrescentar itens pelo celular",
    resumo: "A aba Comandas mostra as comandas numa grade, com a mesa e o total de cada uma, e abre o detalhe para acrescentar itens, mudar a mesa ou excluir um item.",
    modulo: null,
    tela: null,
    secoes: [
      {
        titulo: "Ver as comandas",
        passos: [
          "Toque na aba “Comandas”. Cada quadrado é um número de comanda, com a mesa dela, marcado como “Aberta”, “Em andamento” ou “Vazio”.",
          "Procure no campo “Buscar comanda…”.",
          "A comanda que outra pessoa está mexendo aparece como “Em uso”.",
          "O pedido do delivery não aparece aqui nem conta no número da aba: ele fica no “Mais”, em “Delivery”, para quem pode ver os pedidos.",
        ],
      },
      {
        titulo: "Acrescentar itens",
        passos: [
          "Toque na comanda para abrir o detalhe, com os itens, o garçom e o total.",
          "Toque em “Adicionar itens”. O sistema volta para a aba “Pedido” com a comanda já escolhida.",
          "Toque num número vazio para abrir uma comanda nova com ele.",
        ],
      },
      {
        titulo: "Mudar a mesa ou o apelido",
        passos: [
          "O cliente mudou de lugar? Na aba “Comandas”, toque na comanda dele e em “Mudar mesa”, no alto, ao lado da mesa. Na comanda que ainda não tem mesa, o botão diz “Informar mesa”.",
          "Escreva a mesa nova em “Número ou nome da mesa” e toque em “Salvar”. Não pede senha. O “Apelido do cliente” é opcional, e dá para mudar no mesmo lugar.",
          "A mesa nova aparece na “Frente de Caixa”, no mapa das mesas e no painel da cozinha, também no prato que já estava em preparo.",
          "Se a comanda estiver em uso por outra pessoa, espere ela sair. Sem internet, a mudança fica guardada no celular e chega aos outros aparelhos quando ela voltar.",
        ],
        dica: "O papel que já saiu na cozinha continua com a mesa de antes: avise quem leva os pratos. Se o cliente pediu pelo QR Code e o pedido ainda não foi lançado, lance o pedido dele antes de mudar a mesa. A mudança feita com internet fica no histórico, com quem mudou, a mesa de antes e a nova.",
      },
      {
        titulo: "Pedir a conta",
        passos: [
          "Quando a mesa pedir a conta, abra a comanda e toque em “Pedir a conta”. O caixa é avisado na hora, e a tela mostra a hora do pedido e quem avisou.",
          "Se a mesa desistir, toque em “Cancelar pedido de conta”.",
          "Quando o caixa entrega a conta, a comanda mostra a hora em que ela foi entregue.",
        ],
        dica: "O aviso precisa de internet. Sem conexão, a tela diz para ir ao caixa.",
      },
      {
        titulo: "Quando a mesa chama pelo QR Code",
        passos: [
          "A mesa que chamou aparece no alto da aba “Comandas”, com há quanto tempo espera. O celular avisa com som.",
          "Toque em “Já vou” e vá até a mesa. O cliente vê que o chamado foi visto.",
        ],
      },
      {
        titulo: "Quando a mesa manda um pedido pelo celular",
        passos: [
          "Na aba “Comandas”, toque em “Ver pedido” na mesa que mandou. Nada foi para a cozinha ainda.",
          "Toque em “Pôr na comanda”. O carrinho e os pedidos em espera precisam estar vazios: lance ou limpe o que está lá primeiro. Se a mesa não tem comanda, ou tem mais de uma, a tela pergunta em qual.",
          "Na aba “Pedido”, escolha o que falta, como o sabor, confira o carrinho e toque em “Lançar pedido”.",
          "Quer somar mais algum? Toque no produto, ou no botão de mais do item. O que você acrescenta vai em outra linha, sem a observação do cliente, e o que ele mandou fica com a marca “Pedido da mesa”. Se o seu também precisa dela, escreva em “Obs.” na linha dele, no carrinho. Se você tirar o item do cliente e o seu ficar, a tela avisa e diz o que fazer. O xis na observação do cliente pergunta antes, porque pode ser alergia: “Deixar” mantém e “Tirar” tira.",
          "Confira a comanda, que já vem preenchida, e toque em “Adicionar à Comanda” ou em “Criar e Lançar”. Só agora o pedido vai para a cozinha.",
          "Se um item acabar com o pedido no carrinho, toque em “Tirar do pedido” nele e avise a mesa: o resto vai para a comanda. Se era o único, o pedido continua na aba “Comandas”. Toque em “Ver pedido” para pôr de novo ou para dizer que não vai lançar. Se você pôs outro item no carrinho, lance ou limpe o carrinho primeiro.",
          "Para trocar a escolha que acabou, como o sabor, refaça pelo próprio pedido, antes de lançar: toque em “Limpar carrinho” e, na aba “Comandas”, em “Ver pedido” de novo. Montado pelo cardápio, o item iria sem a observação do cliente e poderia ir duas vezes para a cozinha. Se você tinha acrescentado algum item, ponha de novo. Isso precisa de internet: sem ela, espere voltar antes de limpar o carrinho.",
          "Não dá para atender? Toque em “Não vou lançar” e em “Sim, avisar a mesa”.",
        ],
        dica: "Se outro aparelho lançar o mesmo pedido, ele sai sozinho do seu carrinho, o que você tinha acrescentado fica, e a frase no alto diz em qual comanda ele está. Toque em “Entendi” quando ler.",
      },
      {
        titulo: "Excluir um item",
        passos: [
          "No detalhe da comanda, toque na lixeira do item. Com duas linhas do mesmo item, confira a observação e a marca “Pedido da mesa” para tirar a certa.",
          "Escreva o motivo e digite a senha do administrador ou do gerente.",
          "Toque em “Excluir item”.",
        ],
        dica: "Só administrador ou gerente autoriza. O item fica cancelado na comanda, registrado para conferência. Se o item é de outra mesa, não exclua: use “Transferir itens”.",
      },
    ],
  },
  {
    id: "celular-transferir-itens",
    area: "celular",
    titulo: "Transferir itens para outra comanda",
    resumo: "Como passar itens já lançados de uma comanda para outra pelo celular, com a senha do administrador ou do gerente.",
    modulo: null,
    tela: null,
    secoes: [
      {
        titulo: "Transferir",
        passos: [
          "Na aba “Comandas”, toque na comanda de onde os itens vão sair e depois em “Transferir itens”.",
          "Escolha o que vai: o mais e o menos dizem quantas unidades, e um toque no nome do item leva todas. Para passar a comanda inteira, toque em “Levar tudo”. Com duas linhas do mesmo item, confira a observação e a marca “Pedido da mesa” para saber qual delas vai.",
          "Toque em “Continuar com”, que mostra quantos itens vão, e escolha a comanda na lista. Para achar mais rápido, digite em “Número ou nome da comanda”.",
          "Para uma comanda nova, digite o número dela no mesmo campo e toque nela, que aparece com “Abrir comanda nova com este número”.",
          "Confira de onde, para onde e o quê. Se o campo “Senha do administrador / gerente” aparecer, peça a um deles para digitar a senha. Depois toque no botão de transferir.",
        ],
        dica: "A comanda que ficar sem nenhum item sai da lista sozinha. O item que já está pronto na cozinha continua pronto na outra comanda, e nada é pedido de novo.",
      },
      {
        titulo: "Quem autoriza",
        passos: [
          "Só a senha de um administrador ou de um gerente deste estabelecimento serve. Se você é garçom, a sua senha não autoriza, nem a de outro garçom.",
          "Caixa, gerente e administrador transferem sem digitar senha: o campo não aparece.",
          "Fica registrado quem transferiu, quem autorizou, os itens e as duas comandas.",
        ],
        dica: "O item com observação diferente chega em outra linha na comanda de destino, para a observação não se perder.",
      },
      {
        titulo: "Se a internet cair ou aparecer um aviso",
        passos: [
          "Sem internet, o botão fica parado e diz “Precisa de internet”. Espere ela voltar, ou peça ao caixa.",
          "Se você acabou de lançar um pedido nesta comanda e ele ainda não foi enviado, o botão diz “Enviando o pedido que você lançou”. Espere um instante: ele acende sozinho quando o pedido chega.",
          "Se a internet cair no meio, a tela não deixa tentar de novo antes de saber o que aconteceu. Toque em “Conferir depois” e continue trabalhando: quando a internet voltar, o celular confere sozinho e avisa se os itens mudaram. Nada é transferido duas vezes.",
          "Até lá, no lugar de “Transferir itens” a comanda mostra “Conferir a transferência”. Com internet, toque nele e em “Conferir as comandas” para saber na hora.",
          "Enquanto não se sabe, não dá para lançar nela, para o pedido não se perder. Lance nas outras comandas, e o desta guarde com “Deixar em espera e ir pra próxima”.",
          "A comanda que outra pessoa está usando aparece parada, com “Em uso por” e o nome dela. Espere ela sair, porque o caixa pode estar recebendo o pagamento.",
          "O que está no carrinho ainda não foi lançado, e não vai junto. Os pedidos do delivery não entram na transferência.",
          "Se outro aparelho fechou a comanda em que você está lançando, a tela avisa e o pedido continua no carrinho. Toque em “Criar e Lançar” para abrir a comanda de novo, ou troque o número. Se ela já foi aberta de novo, o aviso diz a mesa, o nome e quem abriu: se é a sua mesa, toque em “Adicionar à Comanda”. Se não é, troque o número, para o pedido não ir para a conta de outro cliente.",
          "Se você lançou sem internet e a comanda foi fechada antes de o pedido chegar, aparece o quadro “Um pedido não entrou na comanda”, com os itens, a comanda e a hora. Se a mesa ainda quer o pedido, toque em “Lançar de novo”. A tela diz se vai abrir a comanda outra vez ou pôr o pedido na que está aberta com esse número, e só lança depois que você confirmar.",
          "Antes de confirmar, veja se a comanda aberta é da mesma mesa, porque o número pode já estar com outro cliente. Se não for, toque em “Voltar”, lance os itens em outra comanda e descarte o pedido do quadro.",
          "Se o pedido não vale mais, toque em “Descartar” e depois em “Sim, descartar”. Para resolver depois, toque em “Recolher”: o quadro vira um selo pequeno, e o pedido continua guardado neste celular, mesmo se a página recarregar.",
          "Se aparecer o quadro “Uma transferência não aconteceu”, ela foi feita na Frente de Caixa neste aparelho, sem internet. O quadro diz onde os itens estão. Avise o caixa ou o gerente, que é quem resolve.",
        ],
      },
    ],
  },
  {
    id: "celular-painel-do-garcom",
    area: "celular",
    titulo: "Acompanhar o próprio movimento no Painel do celular",
    resumo: "A aba Painel mostra os seus lançamentos no caixa e o Radar de oportunidades, com a venda que falta em cada mesa.",
    modulo: null,
    tela: null,
    secoes: [
      {
        titulo: "Os seus números",
        passos: [
          "Toque na aba “Painel”. Em “Meus lançamentos no caixa” ficam as suas comandas, os itens e o ticket médio.",
        ],
      },
      {
        titulo: "Radar de oportunidades",
        passos: [
          "Em “Radar de oportunidades”, cada comanda vem com a sugestão, como a mesa que pediu comida e não pediu bebida.",
          "Toque na sugestão para abrir a comanda e oferecer o que falta.",
        ],
        dica: "O radar só funciona depois que o gerente diz o que é comida, bebida, café ou sobremesa em “Configurações”, aba “Radar de Oportunidades”.",
      },
    ],
  },
  {
    id: "celular-aba-mais",
    area: "celular",
    titulo: "Abrir as outras telas pela aba Mais",
    resumo: "A aba Mais reúne as outras partes do sistema que o seu cargo e o plano liberam no celular.",
    modulo: null,
    tela: null,
    secoes: [
      {
        titulo: "Os módulos",
        passos: [
          "Toque na aba “Mais”. Em “Módulos”, aparecem os cartões das telas que o seu cargo e o plano liberam: “PDV”, “Cardápio”, “Estoque”, “Cozinha”, “Delivery”, “Financeiro”, “Relatórios” e “Clientes”. O cartão “Manuais”, com o passo a passo das telas que você usa, aparece para todos. Com o caixa fechado, as abas somem, e eles abrem pelo botão “Manuais” do aviso.",
          "No alto, a faixa diz se o caixa está aberto ou fechado.",
          "Quem tem a permissão de Configurações vê também o botão “Configurações”.",
        ],
        dica: "Se uma tela que você usa não aparece aqui, fale com a gerência: ela pode não estar ligada para você.",
      },
    ],
  },
  {
    id: "celular-vender-no-balcao",
    area: "celular",
    titulo: "Vender no balcão pelo celular",
    resumo: "O PDV rápido do celular faz a venda de balcão, sem comanda: escolhe os itens, cobra e registra no mesmo caixa do computador.",
    modulo: "pdv",
    tela: null,
    secoes: [
      {
        titulo: "Vender",
        passos: [
          "Na aba “Mais”, toque em “PDV”.",
          "Toque nos produtos para pôr no carrinho.",
          "Toque no botão de cobrar, que mostra o total.",
          "Escolha a forma de pagamento. Em dinheiro, digite quanto recebeu e a tela mostra o troco.",
          "Toque em “Confirmar pagamento”. Aparece “Venda concluída”.",
          "Para a próxima, toque em “Nova venda”.",
        ],
        dica: "O caixa precisa estar aberto. Com ele fechado, o celular mostra o aviso “Caixa fechado”, e quem pode abrir o caixa toca ali mesmo em “Abrir caixa”.",
      },
      {
        titulo: "Receber em Pix com QR Code",
        passos: [
          "Com a chave Pix do estabelecimento cadastrada, escolher Pix mostra um QR Code com o valor exato da venda.",
          "O cliente lê o QR Code com o aplicativo do banco. Se ele preferir o Pix copia e cola, toque em “Copiar código” e mande o código para ele.",
          "Confira a entrada no aplicativo do banco do estabelecimento, nunca no comprovante do cliente.",
          "Com o dinheiro na conta, toque no botão “Recebi o Pix de”, que mostra o valor da venda. Ele fica no lugar do “Confirmar pagamento”.",
        ],
        dica: "Sem a chave cadastrada, ou com o Pix passando pela maquininha, o Pix é cobrado sem QR Code, pelo “Confirmar pagamento”. A chave se cadastra em “Configurações”, aba “Meios de Pagamento”.",
      },
    ],
  },
  {
    id: "celular-sem-internet-ou-caixa-fechado",
    area: "celular",
    titulo: "Quando o celular fica sem internet ou o caixa está fechado",
    resumo: "Se a internet cair, o celular pode lançar o pedido pelo Wi-Fi do caixa. Com o caixa fechado, ele para e mostra o que fazer: verificar de novo, ler os manuais ou sair.",
    modulo: null,
    tela: null,
    secoes: [
      {
        titulo: "Sem internet",
        passos: [
          "Com a internet fora, aparece no alto da tela o botão “Sem internet, lançar pelo Wi-Fi do caixa”. Se houver ali um aviso com “Entendi”, leia e toque nele: o botão aparece em seguida.",
          "Com o celular no Wi-Fi do estabelecimento, toque nele. Abre a página do computador do caixa, e o pedido continua saindo na impressora.",
        ],
        dica: "O botão aparece quando o sistema já tem guardado o endereço do computador do caixa. Esse endereço é gravado sozinho quando um computador com “Receber pedidos do celular do garçom neste computador” ligado, em “Configurações”, aba “Impressão”, “Pedidos sem Internet”, encontra o programa da ponte. O botão não confere se o computador está ligado agora: se a página não abrir, confira se o computador do caixa está ligado, com o programa aberto, e se o celular está no Wi-Fi do estabelecimento. O pedido em espera não passa para a página do caixa: ele fica guardado no celular, e o que precisa sair agora tem de ser lançado de novo lá. Ao voltar ao sistema, a lista diz, em cada pedido em espera, que ele pode já ter sido lançado por lá: confira a comanda e tire da espera o que você já lançou pelo caixa, para não ir duas vezes para a cozinha. O pedido que você está montando também fica guardado no celular e não passa para a página do caixa. Ao voltar, a tela avisa que ele foi levado para a página do Wi-Fi do caixa: confira na comanda se ele já foi lançado antes de lançar de novo, ou limpe o carrinho.",
      },
      {
        titulo: "Caixa fechado",
        passos: [
          "Com o caixa fechado, o celular troca a tela pelo aviso “Caixa fechado”. Ele diz se o caixa ainda não foi aberto nenhuma vez.",
          "O botão “Abrir caixa” só aparece para quem abre o caixa: o Caixa, o Gerente ou o Administrador.",
          "Quem não pode abrir pede ao responsável e, depois, toca em “Verificar de novo”.",
          "Enquanto espera, toque em “Manuais” para ler o passo a passo das telas que você usa. O botão “Fechar os manuais”, embaixo, volta ao aviso. Se o caixa abrir enquanto você lê, o botão diz, e leva à tela normal.",
          "Para trocar de usuário, toque em “Sair”, embaixo dos botões. Com pedido em espera, o celular pergunta antes.",
        ],
        dica: "Sem internet, espere ela voltar para tocar em “Verificar de novo”. “Verificar de novo” recarrega a página, e o pedido em espera continua guardado no celular: ele aparece de novo quando o caixa estiver aberto.",
      },
    ],
  },
];
