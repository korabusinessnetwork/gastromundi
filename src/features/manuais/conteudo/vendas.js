// Manuais de vendas e comandas (rodada 227). Cada nome entre aspas curvas é o
// texto fixo da tela, igual ao código; conteudoParte1.test.js confere que ele existe.

const FRENTE_DE_CAIXA = { rotulo: "Frente de Caixa", rota: "/app/pdv" };

export const MANUAIS = [
  {
    id: "vendas-abrir-comanda",
    area: "vendas",
    titulo: "Abrir uma comanda ou mesa e lançar o pedido",
    resumo: "Como abrir a comanda do cliente, escolher os produtos e mandar o pedido para a cozinha.",
    modulo: null,
    tela: FRENTE_DE_CAIXA,
    secoes: [
      {
        titulo: "Abrir a comanda",
        passos: [
          "No menu ao lado, toque em “Frente de Caixa”. A tela abre na aba “Lista”, com as comandas numeradas.",
          "Toque num número que mostra “Livre, toque para abrir”. Se preferir, digite o número no campo “Número da comanda” e toque no cartão que aparece.",
          "Para usar um nome em vez de número, toque em “Nova comanda”, preencha “Nome / Número” e toque em “Abrir”.",
          "No atendimento com mesa, o sistema pede a mesa antes de entrar. Preencha “Número ou nome da mesa”, o “Apelido do cliente” se quiser, e toque em “Entrar na comanda”.",
        ],
        dica: "A comanda aberta pelo número só fica salva quando você lança o primeiro pedido nela.",
      },
      {
        titulo: "Abrir pela mesa",
        passos: [
          "Na aba “Mapa”, toque numa mesa “Livre” para abrir a comanda dela, ou numa mesa “Aberta” para continuar a conta.",
          "O mapa mostra as mesas cadastradas em “Configurações”, aba “Mesas”.",
        ],
      },
      {
        titulo: "Lançar o pedido",
        passos: [
          "Toque nos produtos. Cada toque soma uma unidade no pedido, à direita.",
          "Use os botões de mais e de menos para mudar a quantidade, e “Obs.” para escrever uma observação no item, como sem cebola. Ela vale para todas as unidades da linha. Para mais um igual, com a observação, toque no mais da linha. Para mais um sem ela, toque de novo no produto: ele entra em outra linha.",
          "Confira o “Total da comanda” e toque em “Lançar pedido”.",
          "Aparece “Pedido lançado!” e a tela volta para a lista. Se a impressão automática estiver ligada em “Configurações”, aba “Impressão”, a comanda sai na impressora da produção.",
        ],
        dica: "O item só vai para a cozinha depois de “Lançar pedido”. Se tocar em “Voltar”, em “Sair” ou em outro item do menu, com itens ainda não lançados, o sistema pergunta antes de apagar: “Lançar e sair”, “Sair sem lançar” ou “Continuar no pedido”. Enquanto o pedido está sendo lançado, o “Sair” e o menu pedem para esperar. Sem internet, o pedido fica guardado neste computador e só vai para a cozinha quando a internet voltar, com alguém no sistema: o “Lançar e sair” não sai, e o “Sair” pergunta antes, com “Continuar no sistema” ou “Sair mesmo assim”.",
      },
    ],
  },
  {
    id: "vendas-buscar-produto",
    area: "vendas",
    titulo: "Achar o produto pela busca ou pelo botão Categorias",
    resumo: "Como encontrar rápido o produto na hora de lançar, pelo nome, pelo código ou pela categoria.",
    modulo: null,
    tela: FRENTE_DE_CAIXA,
    secoes: [
      {
        titulo: "Buscar pelo nome",
        passos: [
          "Com a comanda aberta, use o campo “Buscar produto pelo nome ou código”, em cima dos produtos.",
          "Digite parte do nome. A lista encolhe enquanto você digita, e acento ou letra maiúscula não atrapalham.",
          "Se sobrar um produto só, aperte Enter e ele entra no pedido.",
          "Para limpar a busca, toque no X do campo ou aperte Esc.",
        ],
        dica: "Atalho de teclado: F2 leva direto para o campo da busca.",
      },
      {
        titulo: "Escolher pela categoria",
        passos: [
          "Toque em “Categorias”. Abre uma grade com todas as categorias, e o campo “Buscar categoria” encolhe a lista.",
          "Toque na categoria. A tela mostra só os produtos dela, e o nome dela fica ao lado do botão.",
          "Para voltar a ver todos os produtos, toque no nome da categoria escolhida.",
        ],
        dica: "Enquanto há texto na busca, ela procura no cardápio inteiro, sem olhar a categoria escolhida.",
      },
      {
        titulo: "Produto com escolha e combo",
        passos: [
          "Produto que pede escolha, como o sabor ou o ponto, abre uma janela. Faça as escolhas e toque em “Adicionar ao pedido”.",
          "Enquanto falta uma escolha obrigatória, o botão mostra “Faça as escolhas obrigatórias”.",
          "Os combos aparecem ao lado do produto principal, com a marca “COMBO”. O combo de montar, sem produto principal, fica na categoria “Combos”.",
        ],
      },
      {
        titulo: "Produto que acabou",
        passos: [
          "Quando a cozinha avisa que um produto acabou, o cartão dele continua na grade, travado, com “Acabou” e quem avisou no lugar do preço. Tocar nele não põe nada no pedido.",
          "O combo que leva esse produto também trava, e o cartão diz qual parte acabou.",
          "Na busca, apertar Enter no produto que acabou não põe ele no pedido. O cartão com o aviso é a resposta.",
          "Se a janela de escolhas estava aberta quando o produto acabou, o botão dela vira “Fora da venda” e não deixa adicionar. Se acabou só uma das opções, ela sai da lista e a janela avisa.",
        ],
        dica: "Quando o produto volta, quem tem a permissão Cozinha toca em “Voltou”, no painel da cozinha ou no Cadastro Produtos. O manual do painel da cozinha explica.",
      },
    ],
  },
  {
    id: "vendas-cliente-na-comanda",
    area: "vendas",
    titulo: "Pôr o cliente na comanda",
    resumo: "Como ligar um cliente cadastrado à comanda, ou cadastrar um novo na hora, para o histórico de compras e o CPF na nota.",
    modulo: null,
    tela: FRENTE_DE_CAIXA,
    secoes: [
      {
        titulo: "Vincular o cliente",
        passos: [
          "Dentro da comanda, toque em “Cliente”, no alto.",
          "Digite no campo “Busque por nome ou telefone” e toque no cliente certo.",
          "Se a busca não achar ninguém, aparece o botão de cadastrar o nome digitado como novo cliente: toque nele, preencha o telefone com DDD e toque em “Cadastrar e usar”. A busca e o cadastro precisam de internet.",
          "Toque em “Vincular cliente”. O nome dele passa a aparecer no botão.",
        ],
        dica: "Com a nota fiscal ligada, o CPF do cliente vinculado já vem preenchido na hora de emitir.",
      },
      {
        titulo: "Trocar ou tirar o cliente",
        passos: [
          "Toque no botão com o nome do cliente.",
          "Toque no X ao lado do nome e busque outro, ou toque em “Salvar sem cliente” para desvincular.",
        ],
      },
    ],
  },
  {
    id: "vendas-transferir",
    area: "vendas",
    titulo: "Transferir itens ou a comanda inteira",
    resumo: "Como passar itens já lançados de uma comanda para outra, juntar comandas ou trocar a mesa.",
    modulo: null,
    tela: FRENTE_DE_CAIXA,
    secoes: [
      {
        titulo: "Transferir itens",
        passos: [
          "Dentro da comanda, toque em “Transferir”. O botão aparece quando a comanda já tem item lançado.",
          "Na janela “Transferir itens”, escolha quantas unidades de cada item vão mudar, com os botões de mais e de menos, ou toque em “Todos”. Com duas linhas do mesmo item, confira a observação e a marca “Pedido da mesa” para saber qual delas vai.",
          "Escolha o destino: “Comandas abertas” para uma que já existe, “Buscar por número” para digitar o número, ou “+ Nova comanda” para criar uma com esses itens.",
          "Toque no botão de confirmar, que mostra o nome da comanda de destino.",
        ],
        dica: "Só item lançado pode ser transferido. O item com observação diferente fica em outra linha no destino, para a observação não se perder. Se aparecer aviso de itens duplicados, confira as duas comandas antes de cobrar. O garçom também transfere, pelo celular, com a senha do administrador ou do gerente.",
      },
      {
        titulo: "Juntar a comanda inteira em outra",
        passos: [
          "Toque em “Todos” em cada item e escolha a comanda de destino.",
          "Quando não sobra nada, a comanda de origem sai da lista sozinha.",
        ],
      },
      {
        titulo: "Trocar a mesa",
        passos: [
          "Dentro da comanda, toque no botão da mesa, no alto. Ele mostra “Mesa” ou o número da mesa.",
          "Mude o “Número ou nome da mesa” ou o apelido e toque em “Entrar na comanda”.",
          "O garçom também troca, pelo celular, em “Mudar mesa”.",
        ],
      },
    ],
  },
  {
    id: "vendas-reimprimir",
    area: "vendas",
    titulo: "Reimprimir a comanda da cozinha, a conta e o comprovante",
    resumo: "Como tirar de novo cada papel da venda sem lançar nada em dobro.",
    modulo: null,
    tela: FRENTE_DE_CAIXA,
    secoes: [
      {
        titulo: "A comanda da cozinha",
        passos: [
          "Dentro da comanda, toque em “Reimprimir comanda”, no alto do pedido. O botão aparece quando já há item lançado.",
          "Sai de novo a via de produção com o que foi lançado, sem repetir o pedido. Aparece “Enviado para a cozinha”.",
        ],
      },
      {
        titulo: "A conta, antes de pagar",
        passos: [
          "Na tela de pagamento, toque em “Imprimir conta”, no alto, para entregar a conta ao cliente.",
          "Se o estabelecimento ligou o QR Code do Pix na conta, o papel sai com ele, no valor certo. O cliente lê no aplicativo do banco e avisa quem atende.",
          "Quando o cliente avisar, confira o dinheiro no aplicativo do banco, escolha “Pix” na tela de pagamento e toque no botão verde “Recebi o Pix de”.",
        ],
        dica: "A conta dividida sai sem o QR Code, porque o código do total cobraria a mesa inteira de uma pessoa só: o de cada parte aparece na tela. Também sai sem ele quando outra forma já foi escolhida, quando falta internet e quando quem imprime é o garçom, e o motivo aparece embaixo do botão. Se a conta mudar depois de impressa, recolha o papel e imprima outra.",
      },
      {
        titulo: "O comprovante, depois de pagar",
        passos: [
          "Logo depois do pagamento, toque em “Imprimir comprovante”, antes de “Concluir”.",
        ],
        dica: "Se a impressão falhar, o motivo aparece ao lado do botão. Confira se a impressora está ligada e toque de novo. A nota fiscal emitida se reimprime em “Gestão”, “Notas Emitidas”, para quem tem acesso.",
      },
    ],
  },
  {
    id: "vendas-receber",
    area: "vendas",
    titulo: "Finalizar a comanda e receber",
    resumo: "Como cobrar a conta, escolher a forma de pagamento, calcular o troco e dividir entre pessoas.",
    modulo: null,
    tela: FRENTE_DE_CAIXA,
    secoes: [
      {
        titulo: "Quando a mesa pede a conta pelo garçom",
        passos: [
          "A comanda que pediu a conta vai para o começo da lista, em destaque, com há quanto tempo pediu e quem avisou.",
          "Entregou a conta e a mesa ainda vai pagar? Toque em “Conta entregue” para tirar o destaque sem fechar a comanda.",
          "Tocou sem querer? Use “Desfazer”, que aparece por alguns segundos.",
        ],
        dica: "Ao fechar a comanda, o pedido de conta some sozinho.",
      },
      {
        titulo: "Quando a mesa chama pelo QR Code",
        passos: [
          "A mesa que chamou o garçom ou pediu a conta aparece no alto das comandas e em destaque na aba “Mapa”, com há quanto tempo espera.",
          "Toque em “Já vou”. O destaque sai de todos os aparelhos, e o cliente vê que o chamado foi visto.",
          "Se ninguém responder em cinco minutos, o cliente pode chamar outra vez, e aparece “Chamou de novo”.",
        ],
        dica: "Na mesa com uma comanda só, a conta pedida pelo cliente marca a comanda, como a pedida pelo garçom. Com mais de uma, confira na mesa de qual comanda é.",
      },
      {
        titulo: "Quando a mesa manda um pedido pelo celular",
        passos: [
          "A mesa aparece no alto das comandas e no “Mapa”, com o aviso e o som de sempre. Toque em “Ver pedido”. Nada foi para a cozinha ainda.",
          "Confira os itens e as observações e toque em “Pôr na comanda”. Se a mesa não tem comanda, ou tem mais de uma, a tela pergunta em qual.",
          "Os itens entram no carrinho. Se um deles pede sabor ou tamanho, a faixa diz “Falta escolher”: pergunte à mesa e escolha.",
          "Quer somar mais algum? Toque no produto, ou no botão de mais do item. O que você acrescenta vai em outra linha, sem a observação do cliente. Se o seu também precisa dela, escreva em “Obs.” na linha dele. O que o cliente mandou fica com a marca “Pedido da mesa”. Se você tirar o item do cliente e o seu ficar, a tela avisa e diz o que fazer. O xis na observação do cliente pergunta antes, porque pode ser alergia: “Deixar” mantém e “Tirar” tira.",
          "Confira o carrinho e toque em “Lançar pedido”. Só agora ele vai para a cozinha, e o cliente vê que o pedido foi anotado.",
          "Não dá para atender? Toque em “Não vou lançar” e em “Sim, avisar a mesa”. O cliente lê que o garçom vai falar com ele.",
        ],
        dica: "Se outro aparelho lançar o mesmo pedido, ele sai sozinho do seu carrinho, com um aviso, e o que você tinha acrescentado por conta própria fica. O item que acabou aparece em “Ficou de fora, avise a mesa”. Pedido sem resposta sai da lista depois de duas horas. Sem internet, confira com a equipe antes de lançar, para o mesmo pedido não ir duas vezes.",
      },
      {
        titulo: "Ir para o pagamento",
        passos: [
          "Com a comanda aberta, toque em “Finalizar comanda”, embaixo do pedido.",
          "Confira o total na janela “Finalizar comanda?” e toque em “Sim, finalizar”.",
          "Itens que ainda não foram lançados entram direto na conta, sem sair na cozinha.",
        ],
        dica: "Atalho de teclado: F9 aperta “Finalizar comanda” e, na tela de pagamento, o botão de receber.",
      },
      {
        titulo: "Escolher a forma de pagamento",
        passos: [
          "Em “Forma de Pagamento”, toque na forma que o cliente vai usar. Aparecem as formas ligadas em “Configurações”, aba “Meios de Pagamento”.",
          "Depois de escolher, a forma fica numa linha só. Para mudar, toque em “Trocar”.",
          "Em dinheiro, toque em “Valor exato” ou na nota que o cliente entregou, ou digite em “Valor recebido”. O “Troco” aparece logo abaixo.",
          "Toque no botão verde de receber. Ele começa com “Receber”, com o total e a forma escolhida. No Pix com QR Code, explicado abaixo, ele diz “Recebi o Pix de” e o valor.",
        ],
        dica: "Se o dinheiro recebido for menor que o total, o botão fica travado e a tela diz quanto falta.",
      },
      {
        titulo: "Receber em Pix com QR Code",
        passos: [
          "Se o estabelecimento cadastrou a chave Pix, tocar em “Pix” mostra o QR Code com o valor exato da conta e o nome de quem recebe. O cliente lê o código com o aplicativo do banco dele.",
          "Se o cliente pedir o código em texto, toque em “Copiar código” e mande para ele.",
          "Confira se o dinheiro entrou no aplicativo do banco do estabelecimento, e nunca pelo comprovante que o cliente mostra.",
          "Com o dinheiro na conta, toque no botão verde, que agora diz “Recebi o Pix de” e o valor.",
          "Na conta dividida, escolher Pix numa parte abre o QR Code com o valor daquela parte. Fica um QR Code aberto por vez, para cada cliente ler o seu: toque em “Mostrar QR Code de” na parte seguinte, ou em “Esconder QR Code” para fechar. O botão final passa a dizer “Recebi” em vez de “Receber”.",
        ],
        dica: "A chave Pix é cadastrada pelo administrador em “Configurações”, aba “Meios de Pagamento”, no quadro “Pix com QR Code”. O QR Code aparece para o caixa, o gerente e o administrador. Sem chave cadastrada, ou com o Pix passando pela maquininha, o botão continua com “Receber” e a cobrança é como antes.",
      },
      {
        titulo: "Dividir a conta",
        passos: [
          "Toque em “Dividir pagamento”, escolha entre quantas pessoas e toque em “Dividir”.",
          "Cada parte ganha a sua forma de pagamento e o seu valor. Use “+ Adicionar outro” para mais uma parte.",
          "A soma das partes tem que fechar o total. A tela mostra quanto ainda falta dividir.",
          "Para voltar a um pagamento só, toque em “Pagamento único”.",
        ],
      },
      {
        titulo: "Taxa de serviço",
        passos: [
          "Se o estabelecimento cobra taxa de serviço, ela já vem no resumo da conta. Toque em “Remover” para tirar só desta conta, ou em “Aplicar” para pôr de volta.",
          "A cobrança e o percentual ficam em “Configurações”, aba “Geral”, no quadro “Taxa de serviço”.",
        ],
      },
      {
        titulo: "Depois de receber",
        passos: [
          "Aparece “Pagamento confirmado!”, com o troco em destaque quando houver.",
          "Toque em “Imprimir comprovante” se o cliente quiser o papel.",
          "Toque em “Concluir” para voltar à lista de comandas.",
        ],
        dica: "Enquanto grava, o botão mostra “Registrando o pagamento, não feche a tela”. Espere terminar.",
      },
    ],
  },
  {
    id: "vendas-desconto-acrescimo",
    area: "vendas",
    titulo: "Dar desconto ou cobrar acréscimo",
    resumo: "Como baixar ou aumentar o valor da conta na hora de receber, e por que o desconto pede a senha do gerente.",
    modulo: null,
    tela: FRENTE_DE_CAIXA,
    secoes: [
      {
        titulo: "Aplicar",
        passos: [
          "Na tela de pagamento, toque em “Desconto / Acréscimo”, no alto.",
          "Escolha “Desconto” para baixar o valor ou “Acréscimo” para aumentar.",
          "Escolha “Percentual (%)” ou “Valor Fixo (R$)” e digite o valor. A janela mostra o “Novo total” antes de aplicar.",
          "No desconto, um gerente ou administrador digita a senha no campo “Senha de gerente ou admin”.",
          "Toque em “Aplicar”.",
        ],
        dica: "Todo desconto pede senha, qualquer que seja o valor. Acréscimo não pede.",
      },
      {
        titulo: "Conferir e tirar",
        passos: [
          "O desconto ou o acréscimo aparece no resumo da conta, acima do total. No desconto, a linha “Autorizado por” mostra o dono da senha.",
          "Para desfazer, toque em “Remover”, ao lado dele.",
        ],
        dica: "O desconto precisa de internet, porque a senha é conferida online.",
      },
    ],
  },
  {
    id: "vendas-cancelar-item",
    area: "vendas",
    titulo: "Cancelar um item da comanda",
    resumo: "Como tirar um item do pedido, antes e depois de lançado, com o motivo e a senha quando ele já foi para a cozinha.",
    modulo: null,
    tela: FRENTE_DE_CAIXA,
    secoes: [
      {
        titulo: "Item que ainda não foi lançado",
        passos: [
          "Use o botão de menos ou a lixeira ao lado do item. Ele sai na hora, sem senha.",
          "Se o item tem mais de uma unidade, a janela “Remover item?” pergunta quantas tirar.",
        ],
      },
      {
        titulo: "Item já lançado, dentro da comanda",
        passos: [
          "Toque na lixeira ao lado do item, na parte “Lançados”.",
          "Na janela “Cancelar item?”, escolha quantas unidades cancelar, se houver mais de uma.",
          "Escreva o “Motivo do cancelamento”.",
          "Um gerente ou administrador digita a senha em “Senha do administrador / gerente”.",
          "Toque em “Cancelar tudo” ou no botão com a quantidade escolhida.",
          "O item fica marcado como “Cancelado”, com o motivo e quem autorizou, e sai do total.",
        ],
      },
      {
        titulo: "Na tela de pagamento",
        passos: [
          "Toque em “Remover item”, embaixo da lista, e depois na lixeira do item. Com duas linhas do mesmo item, confira a observação e a marca “Pedido da mesa” para tirar a certa. No item com sabor ou opção, a linha diz qual é.",
          "Escolha a quantidade, escreva o motivo em “Motivo (obrigatório)” e peça a senha em “Senha de gerente ou admin”.",
          "Toque em “Remover tudo” ou em “Remover”. Para sair do modo de remoção, toque em “Concluir remoção”.",
        ],
        dica: "Cancelar item lançado precisa de internet, porque a senha é conferida online.",
      },
    ],
  },
  {
    id: "vendas-cancelar-comanda",
    area: "vendas",
    titulo: "Cancelar uma comanda",
    resumo: "Como cancelar a comanda inteira, com o motivo, e quando é preciso a senha do gerente.",
    modulo: null,
    tela: FRENTE_DE_CAIXA,
    secoes: [
      {
        titulo: "Comanda sem nada lançado",
        passos: [
          "Dentro da comanda, toque em “Cancelar comanda”, no alto.",
          "Escreva o motivo e toque em “Sim, cancelar”. Não pede senha, porque nada foi lançado.",
          "Se a comanda nem chegou a ser salva, ela só sai da tela. Com itens ainda não lançados, a janela avisa que eles vão sumir e oferece “Continuar no pedido”.",
        ],
      },
      {
        titulo: "Comanda com item lançado",
        passos: [
          "Toque em “Cancelar comanda”.",
          "A janela diz quantos itens serão cancelados. Escreva o “Motivo do cancelamento”.",
          "Um gerente ou administrador digita a senha em “Senha do administrador ou gerente”.",
          "Toque em “Sim, cancelar”. A comanda sai da lista, e o cancelamento fica registrado com o nome de quem autorizou.",
        ],
        dica: "Comanda aberta há horas sem consumo ganha um aviso na aba “Comandas abertas”. Abra e cancele para liberar a mesa.",
      },
    ],
  },
  {
    id: "vendas-cancelar-venda-paga",
    area: "vendas",
    titulo: "Cancelar uma venda já paga",
    resumo: "Como cancelar uma venda que já foi recebida, com o motivo e a senha do gerente, e o que acontece com o estoque e os relatórios.",
    modulo: null,
    tela: FRENTE_DE_CAIXA,
    secoes: [
      {
        titulo: "Cancelar",
        passos: [
          "No menu ao lado, logo abaixo de “Frente de Caixa”, toque em “Comandas fechadas”. O botão aparece quando já há venda paga neste caixa.",
          "Toque na venda para ver os itens e o total. Em “Itens consumidos” fica só o que foi cobrado. O item cancelado antes de fechar a conta aparece à parte, em “Itens cancelados”, como “Não cobrado”, com o motivo e quem autorizou.",
          "Toque em “Cancelar venda”.",
          "Escreva o motivo em “Motivo (obrigatório)”, e um gerente ou administrador digita a senha em “Senha de gerente ou admin”.",
          "Toque em “Cancelar venda” de novo, para confirmar.",
        ],
        dica: "A lista mostra as vendas do caixa aberto agora. Cancelar precisa de internet, porque a senha é conferida online.",
      },
      {
        titulo: "O que acontece depois",
        passos: [
          "A venda sai do saldo do dia, dos relatórios e do financeiro, e os produtos que ela tirou do estoque voltam para ele. O produto vendido com o estoque zerado não volta, porque a venda não tirou nada dele. O subproduto do combo não volta sozinho: se ele controla estoque, acerte a quantidade em “Cadastro Produtos”, aba “Subprodutos”. Não dá para desfazer.",
          "A janela “Venda cancelada” confirma qual venda saiu e o valor. Se ficou algo para resolver, como uma nota fiscal a cancelar ou um produto para conferir no estoque, ela diz o que fazer. Toque em “Entendi” depois de ler.",
        ],
      },
    ],
  },
  {
    id: "vendas-cpf-na-nota",
    area: "vendas",
    titulo: "Pôr o CPF na nota fiscal",
    resumo: "Como informar o CPF ou o CNPJ do cliente ao receber, quando o estabelecimento emite nota fiscal.",
    modulo: null,
    tela: FRENTE_DE_CAIXA,
    secoes: [
      {
        titulo: "Na hora de receber",
        passos: [
          "Na tela de pagamento, toque no botão de receber. Com a nota fiscal ligada, abre a janela “CPF na nota fiscal”.",
          "Digite o documento em “CPF / CNPJ do cliente”. Se o cliente vinculado à comanda já tem CPF no cadastro, ele vem preenchido.",
          "Toque no botão verde para emitir com o documento. Para a nota sem CPF, deixe o campo em branco e toque em “Emitir sem CPF”.",
          "Para voltar à tela de pagamento sem emitir, toque em “Voltar”.",
        ],
        dica: "A janela só aparece no estabelecimento que emite nota fiscal. Sem documento, a nota sai sem identificar o cliente.",
      },
    ],
  },
  {
    id: "vendas-balcao",
    area: "vendas",
    titulo: "Vender no balcão, sem mesa",
    resumo: "Como fazer a venda rápida, sem pedir a mesa e cobrando na hora.",
    modulo: null,
    tela: FRENTE_DE_CAIXA,
    secoes: [
      {
        titulo: "Ligar o atendimento de balcão",
        passos: [
          "Em “Configurações”, aba “Geral”, no quadro “Como é o atendimento”, escolha “Balcão, sem mesa”.",
          "A escolha vale para o estabelecimento todo. Com “Salão, com mesa”, a comanda volta a pedir a mesa ao abrir.",
        ],
        dica: "Essa escolha fica com quem abre as Configurações, normalmente o administrador.",
      },
      {
        titulo: "Fazer a venda",
        passos: [
          "Na “Frente de Caixa”, toque num número livre ou em “Nova comanda”. A comanda abre direto, sem pedir a mesa.",
          "Toque nos produtos. No balcão, o botão em destaque é “Finalizar comanda”.",
          "Toque em “Finalizar comanda”, confirme em “Sim, finalizar” e receba como em qualquer venda.",
          "Se o pedido precisa ir para a cozinha, toque em “Lançar pedido” antes de finalizar. Item finalizado sem lançar vai só para a conta.",
        ],
        dica: "Se a comanda pedir a mesa, o estabelecimento está no atendimento com mesa. Quem muda isso é a gerência.",
      },
    ],
  },
];
