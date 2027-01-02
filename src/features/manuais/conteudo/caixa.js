// Manuais do caixa (rodada 227). Cada nome entre aspas curvas é o texto fixo
// da tela, igual ao código; conteudoParte1.test.js confere que ele existe.

export const MANUAIS = [
  {
    id: "caixa-abrir",
    area: "caixa",
    titulo: "Abrir o caixa",
    resumo: "Como abrir o caixa no começo do turno, com o dinheiro de troco que já está na gaveta.",
    modulo: null,
    tela: { rotulo: "Frente de Caixa", rota: "/app/pdv" },
    secoes: [
      {
        titulo: "Abrir o caixa",
        passos: [
          "No pé do menu ao lado, toque em “Abrir Caixa”.",
          "No campo “Fundo de Caixa (R$)”, digite quanto dinheiro de troco já está na gaveta. Se não houver nenhum, digite 0.",
          "Toque em “Abrir Caixa”, na própria janela, para confirmar.",
          "O selo no alto do menu muda para “Aberto”, e a “Frente de Caixa” libera as vendas.",
        ],
        dica: "Apertar Enter no campo do fundo também confirma a abertura.",
      },
      {
        titulo: "Abrir pela própria Frente de Caixa",
        passos: [
          "Enquanto o caixa está fechado, a “Frente de Caixa” mostra “Caixa fechado” e não deixa vender.",
          "No estabelecimento que ainda não fez a primeira venda, o administrador e o gerente veem ali os “Primeiros passos”, que vão do cardápio até a primeira venda. Quando chega a vez do caixa, o quadro mostra o botão “Abrir caixa”. Com o quadro recolhido, o botão “Abrir caixa” fica no aviso “Caixa fechado”.",
          "Tocar em “Abrir caixa” abre a mesma janela do menu. Preencha o fundo de caixa e confirme do mesmo jeito.",
          "Depois da primeira venda, o aviso “Caixa fechado” do computador manda usar o “Abrir Caixa” do pé do menu.",
        ],
        dica: "Quando o aviso traz o botão de abrir e há comandas abertas esperando, ele diz quantas são, para você abrir o caixa e receber.",
      },
      {
        titulo: "Abrir pelo celular",
        passos: [
          "No celular, a tela “Caixa fechado” mostra o botão “Abrir caixa” para quem pode abrir. Ele leva à Frente de Caixa com a janela de abertura já na tela.",
          "Quem não pode abrir vê “Verificar de novo”. Peça ao responsável para abrir e toque nele depois.",
        ],
      },
      {
        titulo: "Quem pode abrir",
        passos: [
          "O botão “Abrir Caixa” aparece para o administrador, o gerente e o caixa. Os outros cargos veem só o selo “Aberto” ou “Fechado”, no alto do menu.",
          "Abrir o caixa precisa de internet. Sem conexão, a janela avisa e continua aberta para você tentar de novo. No celular sem internet, o botão “Abrir caixa” nem aparece.",
        ],
        dica: "Se o caixa já tinha sido aberto em outro aparelho, a janela fecha sozinha e a tela passa a mostrar o caixa aberto.",
      },
    ],
  },
  {
    id: "caixa-fechar",
    area: "caixa",
    titulo: "Fechar o caixa e conferir a gaveta",
    resumo: "Como contar o dinheiro e as outras formas de pagamento no fim do turno e fechar o caixa com a conferência registrada.",
    modulo: null,
    tela: { rotulo: "Frente de Caixa", rota: "/app/pdv" },
    secoes: [
      {
        titulo: "Antes de fechar",
        passos: [
          "Todas as comandas precisam estar fechadas. Enquanto houver comanda em aberto, o botão “Fechar Caixa” fica travado, e o menu mostra quantas faltam.",
          "Cobre ou cancele as que sobraram. Na “Frente de Caixa”, a aba “Comandas abertas” mostra só as que ainda não foram pagas.",
          "O pedido do delivery não entra nessa conta e não trava o botão, nem conta no número da aba “Comandas” do celular. Ele se resolve na tela “Delivery”, aba “Pedidos”, que abre para o caixa, o gerente e o administrador: toque no aviso “Novo pedido de delivery” ou, no celular, em “Delivery” no “Mais”. O caixa aceita, manda sair e confirma a entrega, e no computador escolhe o entregador enquanto o pedido anda; cancelar é do gerente e do administrador.",
        ],
        dica: "Antes de fechar, confira na tela “Delivery”, aba “Pedidos”, se ficou pedido sem entregar: ele não aparece na conta das comandas em aberto. O pedido agendado que ainda não começou também não trava o fechamento.",
      },
      {
        titulo: "Contar e fechar",
        passos: [
          "No pé do menu ao lado, toque em “Fechar Caixa”.",
          "A tabela mostra cada forma de pagamento. A coluna “Sistema” diz quanto deveria haver, e a coluna “Conferido” é onde você digita o que contou.",
          "Na linha do dinheiro, o valor do sistema já soma o fundo de caixa e os reforços de troco, e já desconta as retiradas.",
          "Digite o valor contado de cada forma. Se não houver nada numa delas, digite 0, porque campo vazio não deixa fechar.",
          "Confira o resultado embaixo da tabela: “Caixa Conferido”, “Sobra no Caixa” ou “Falta no Caixa”.",
          "Se a diferença passar de R$ 1,00, escreva o motivo no campo da justificativa. Sem ele, o botão não libera.",
          "Toque em “Confirmar Fechamento”.",
        ],
        dica: "Fechar o caixa precisa de internet. Se der erro, a janela continua aberta com a sua contagem. Se a internet cair no meio, o fechamento pode ter entrado mesmo assim: antes de tentar de novo, confira em Relatório, na aba Fechamentos.",
      },
      {
        titulo: "Se aparecer “Faltam as vendas de hoje nesta tela”",
        passos: [
          "O aparelho abriu sem conseguir buscar o que já foi vendido, e fechar assim gravaria o dia com as vendas zeradas. Por isso a tabela da conferência nem aparece.",
          "Com a internet funcionando, toque em “Recarregar” e depois em “Fechar Caixa” de novo.",
          "Sem internet, o botão “Recarregar” fica travado. Toque em “Agora não” e espere a conexão voltar.",
        ],
      },
      {
        titulo: "Depois de fechar",
        passos: [
          "A janela mostra “Caixa fechado” com o resultado da conferência.",
          "Toque em “Imprimir comprovante” se quiser o papel para guardar junto com o dinheiro.",
          "Toque em “Concluir” para sair.",
        ],
      },
    ],
  },
  {
    id: "caixa-retirada-e-reforco",
    area: "caixa",
    titulo: "Retirar dinheiro (sangria) e colocar troco (suprimento)",
    resumo: "Como registrar o dinheiro que sai da gaveta no meio do turno e o troco que entra, e quando é preciso a senha de um gerente.",
    modulo: null,
    tela: { rotulo: "Frente de Caixa", rota: "/app/pdv" },
    secoes: [
      {
        titulo: "Registrar a retirada ou o reforço",
        passos: [
          "Com o caixa aberto, toque em “Retirar / Colocar Dinheiro”, no pé do menu ao lado.",
          "Escolha “Retirar” para tirar dinheiro da gaveta, por exemplo para levar ao cofre, ou “Colocar” para pôr troco.",
          "Confira o quadro “Dinheiro na gaveta agora”. Não dá para retirar mais do que está ali.",
          "Digite o valor em “Valor (R$)” e escreva o motivo. O motivo é obrigatório e aparece na conferência do caixa.",
          "Toque em “Registrar retirada” ou em “Registrar entrada”.",
          "Na tela de sucesso, toque em “Imprimir comprovante” se quiser o papel para anexar à gaveta, e depois em “Concluir”.",
        ],
        dica: "Colocar dinheiro nunca pede senha. Registrar dinheiro do caixa precisa de internet.",
      },
      {
        titulo: "O limite de retirada sem senha",
        passos: [
          "Cada estabelecimento define até quanto se pode retirar sem senha, em “Configurações”, aba “Geral”, no quadro “Retirada sem autorização”. Se ninguém mudou, o limite é R$ 200,00.",
          "O limite vale para a soma das retiradas sem senha do caixa aberto, e não para cada retirada sozinha. A janela mostra quanto já saiu.",
          "Quando a soma passa do limite, aparece o campo “Senha do gerente ou admin”. Peça a um gerente ou administrador para digitar a senha dele, mesmo que quem está no caixa seja gerente.",
          "O nome de quem autorizou aparece na tela de sucesso e no comprovante.",
        ],
        dica: "Senha recusada aparece embaixo do próprio campo da senha. Confira com quem autorizou e digite de novo.",
      },
    ],
  },
  {
    id: "caixa-saldo-do-dia",
    area: "caixa",
    titulo: "Ver o saldo do dia",
    resumo: "Como ver quanto já foi vendido no dia e quanto está nas comandas abertas, sem sair da Frente de Caixa.",
    modulo: null,
    tela: { rotulo: "Frente de Caixa", rota: "/app/pdv" },
    secoes: [
      {
        titulo: "Abrir o saldo",
        passos: [
          "Na “Frente de Caixa”, toque em “Saldo do dia”, ao lado do título.",
          "Digite a senha de um administrador ou gerente e toque em “Acessar”.",
          "A janela mostra “Vendas finalizadas”, “Em Aberto (estimado)” e o “Total do dia (projetado)”, que soma os dois e deixa os cancelamentos de fora.",
        ],
        dica: "A senha é pedida toda vez que a janela abre, mesmo para quem já está logado como gerente.",
      },
    ],
  },
  {
    id: "caixa-sem-internet",
    area: "caixa",
    titulo: "O caixa sem internet",
    resumo: "O que continua funcionando quando a internet cai, o que precisa esperar a conexão voltar e como resolver as vendas e os pedidos guardados no aparelho.",
    modulo: null,
    tela: { rotulo: "Frente de Caixa", rota: "/app/pdv" },
    secoes: [
      {
        titulo: "Como saber que a internet caiu",
        passos: [
          "Aparece o aviso “Sem internet, os pedidos ficam guardados aqui”. Quando já há pedidos esperando, o aviso diz “Sem internet, há pedidos guardados para enviar”.",
          "No computador, o aviso de pedido guardado, que fica até você tocar em “Entendi”, aparece logo acima dessa frase, e os dois ficam à vista.",
          "Quando a conexão volta, o aviso mostra que os pedidos guardados estão sendo enviados e some quando termina.",
        ],
      },
      {
        titulo: "O que continua funcionando",
        passos: [
          "Lançar pedido e receber em dinheiro, Pix ou outra forma continuam. A venda fica guardada no aparelho e sobe sozinha quando a conexão voltar.",
          "Se o estabelecimento usa a maquininha de cartão ligada ao sistema, as formas de cartão aparecem com “sem internet” e não podem ser escolhidas. Troque para dinheiro, Pix ou outra forma.",
        ],
      },
      {
        titulo: "O que precisa de internet",
        passos: [
          "Abrir e fechar o caixa.",
          "Retirar e colocar dinheiro na gaveta.",
          "Dar desconto, porque a senha do gerente é conferida online.",
          "Buscar e cadastrar cliente.",
          "Cancelar item já lançado, comanda com item lançado ou venda paga, porque a senha também é conferida online.",
        ],
        dica: "Sem internet, a tela avisa e a operação não vai. Se a internet cair no meio, ela pode ter entrado mesmo assim: confira antes de repetir. O fechamento aparece em Relatório, na aba Fechamentos.",
      },
      {
        titulo: "Quando faltam as vendas de hoje",
        passos: [
          "Se o sistema abriu sem conseguir buscar as vendas, por exemplo sem internet, o aparelho não tem as vendas e as retiradas feitas antes, e a internet que volta não as traz sozinha. Ao tocar em “Fechar Caixa”, em “Retirar / Colocar Dinheiro” ou em “Saldo do dia”, aparece “Faltam as vendas de hoje nesta tela” no lugar da janela, para ninguém ver um total errado.",
          "Quando a internet voltar, toque em “Recarregar”. A tela busca as vendas e o botão volta a funcionar.",
          "Para seguir vendendo enquanto isso, toque em “Agora não”.",
        ],
      },
      {
        titulo: "Vendas guardadas neste aparelho",
        passos: [
          "Se uma venda não consegue entrar no caixa, aparece o quadro “Uma venda está guardada neste aparelho”, com a frase “O dinheiro já foi recebido, mas a venda ainda não entrou no caixa.” Quando a venda tem fiado, a frase diz que a conta já foi fechada.",
          "Cada venda do quadro diz o que fazer. Quando aparecer “Tentar de novo”, toque nele.",
          "Se o desconto da venda ficou sem a autorização registrada, um gerente ou administrador digita a senha no campo da venda e toca em “Autorizar e enviar”.",
          "Se o cliente da venda foi excluído do cadastro enquanto ela esperava para subir, a venda diz isso. Paga em dinheiro, Pix ou cartão, toque em “Enviar sem o cliente” e depois em “Sim, enviar”: ela entra no caixa e nos relatórios, com a data e o valor de antes, só sem o nome do cliente. A nota fiscal sai com o CPF ou o CNPJ informado na compra, também sem o nome.",
          "Se essa venda tem fiado, inteiro ou só uma parte, ela não sobe sem cliente, porque a dívida precisa ficar com alguém. Com internet, busque outro cliente ali mesmo, confira o nome e toque em “Enviar com este cliente”, que acende um instante depois da escolha. Para escolher outro, toque em “Voltar”.",
          "Para tirar o quadro da frente sem resolver agora, toque em “Recolher”. Ele vira um selo pequeno, e um toque no selo abre de novo.",
        ],
        dica: "Não limpe os dados do navegador deste aparelho enquanto houver venda guardada, porque ela fica só nele até subir.",
      },
      {
        titulo: "Pedido que não entrou na comanda",
        passos: [
          "Se outro aparelho fechou a comanda enquanto você montava ou lançava, a tela avisa e o pedido continua no carrinho. Toque em “Lançar pedido” para abrir a comanda de novo com ele.",
          "Se a comanda já foi aberta de novo com o mesmo número, o aviso diz a mesa, o nome e quem abriu. Se é a mesma mesa, toque em “Lançar pedido” para pôr o pedido nela. Se já é de outro cliente, toque em “Lançar em outra comanda”, no alto da tela, e digite o número: o pedido vai junto, com as observações. Confira a comanda e toque em “Lançar pedido”.",
          "Se o pedido foi lançado sem internet e a comanda foi fechada em outro aparelho antes de ele chegar, aparece o quadro “Um pedido não entrou na comanda”, com a comanda, os itens que faltaram, a hora e quem lançou. O que veio pelo Wi-Fi do caixa aparece sem o nome. Ele não entrou em conta nenhuma.",
          "Se o cliente ainda quer o pedido, toque em “Lançar de novo”. A tela diz se vai abrir a comanda outra vez ou pôr o pedido na que está aberta com esse número, e só lança depois que você confirmar. Lançar e descartar precisam de internet, e lançar precisa do caixa aberto.",
          "Antes de confirmar, veja a mesa, a hora e quem abriu a comanda, porque o número pode já estar com outro cliente. Se for de outro, toque em “Voltar”, lance os itens em outra comanda e descarte o pedido do quadro.",
          "Se o pedido não vale mais, toque em “Descartar” e depois em “Sim, descartar”. Fica registrado quem descartou e o que era.",
          "Se o quadro disser “O papel dele já foi mandado para a cozinha”, o prato pode já ter saído. Confira com a cozinha antes de descartar, porque o pedido descartado não é cobrado em conta nenhuma.",
          "Para resolver depois, toque em “Recolher”. O quadro vira um selo pequeno, e o pedido continua guardado neste aparelho, mesmo se a página recarregar.",
        ],
        dica: "O quadro aparece no aparelho em que o pedido foi lançado, para qualquer pessoa deste estabelecimento que entrar nele. Não limpe os dados do navegador antes de resolver.",
      },
      {
        titulo: "Transferência que não aconteceu",
        passos: [
          "Se você transferiu itens sem internet, e a comanda que ia receber foi fechada em outro aparelho antes de ela voltar, aparece o quadro “Uma transferência não aconteceu”. Os itens continuam na comanda de onde iam sair, e nada se perde: leia e toque em “Entendi”.",
          "Se o quadro disser que o sistema não conseguiu pôr os itens na outra comanda, eles também continuam na primeira. Toque em “Entendi” e, se precisar, transfira de novo. Se ele disser também que a outra comanda já foi cobrada, ou que os itens já tinham seguido dela para uma terceira, confira onde eles estão antes de cobrar.",
          "Se as duas comandas já tinham sido fechadas, o quadro diz que os itens ficaram na primeira. Não lance de novo, porque eles já estavam na conta.",
          "Se o quadro disser que a transferência não terminou, os itens já tinham saído da primeira comanda e não estão em conta nenhuma. Escolha entre pôr de volta nela ou lançar na outra de novo. Antes de confirmar, a tela diz como a comanda está e de quem ela é.",
          "Se eles não são mais para cobrar, ponha de volta e cancele os itens, com a senha do gerente ou do administrador. O quadro não tem botão para tirar da conta.",
          "Se, ao cancelar um item ou a comanda, a tela disser que uma transferência de antes não aconteceu, nada foi cancelado: os itens dela voltaram para a conta, ou não chegaram a ela. Confira a lista e cancele de novo.",
        ],
        dica: "O garçom que entrar neste aparelho vê o quadro, mas só o caixa, o gerente ou o administrador resolve.",
      },
    ],
  },
];
