/**
 * Manuais da área "Delivery" (rodada 228).
 *
 * Escritos só LENDO o código do delivery (o dono pediu para não mexer no
 * delivery nesta sessão; o manual não muda nada nele). Cada nome entre aspas
 * curvas é o texto da tela, conferido no código pelo teste
 * conteudoParte2.test.js. Telas lidas: DeliveryView, AbaPedidos, CardPedido,
 * BotaoReimprimirPedido, AbaFechamento, AbaCardapio, CardProduto,
 * ModalProduto, ModalImportar, AbaComplementos, GrupoEditor,
 * SeletorProdutoComplemento, AbaEntregadores, EquipeEntregadores,
 * EntregadorLinha, FechamentoEntregadores, AbaEntrega, AgendamentoDaLoja,
 * ComecarPreparo e, nas Configurações, DeliveryTab. Os status e botões do pedido vêm de deliveryPedidos.
 */

const DELIVERY = { rotulo: "Delivery", rota: "/app/delivery" };

export const MANUAIS = [
  {
    id: "delivery-abrir-e-fechar",
    area: "delivery",
    titulo: "Abrir e fechar o delivery",
    resumo: "O botão no alto da tela Delivery liga e desliga o recebimento de pedidos pelo cardápio online.",
    modulo: "delivery",
    tela: DELIVERY,
    secoes: [
      {
        titulo: "Abrir a tela",
        passos: [
          "No menu da lateral esquerda do computador, toque em “Delivery”.",
          "O alto da tela mostra quantos itens estão no cardápio online e se o delivery está “Integrado ao PDV” ou é “Delivery independente”.",
          "Se o alto da tela diz que o cardápio online ainda não está no ar, a loja nunca salvou a entrega: toque em “Abrir delivery” ou preencha a aba “Entrega e taxas”.",
        ],
        dica: "No plano que inclui o delivery, a aba “Pedidos” é do Caixa, do Gerente e do Administrador. As outras abas são do Gerente e do Administrador que têm a permissão de cadastro de produtos, e abrir e fechar o delivery também. O Caixa vê quanto do delivery já entrou em “Relatório”, aba “Vendas”, com os filtros “Delivery” e “Dinheiro”. Pede a permissão “Relatórios”, e quem tem a “Frente de Caixa” também abre com a senha de um gerente.",
      },
      {
        titulo: "Abrir e fechar na mão",
        passos: [
          "Toque em “Abrir delivery” para começar a receber pedidos.",
          "Toque em “Fechar delivery” para parar.",
        ],
      },
      {
        titulo: "No automático",
        passos: [
          "Com a abertura automática ligada, o alto da tela mostra “Aberto no automático” ou “Fechado no automático”, e o delivery abre e fecha sozinho no horário.",
          "O horário fica em “Configurações”, na aba “Delivery”.",
        ],
      },
      {
        titulo: "Ver como o cliente vê",
        passos: [
          "Toque em “Ver cardápio do cliente” para abrir, numa aba nova do navegador, o cardápio exatamente como o cliente vê.",
        ],
      },
    ],
  },
  {
    id: "delivery-horario-automatico",
    area: "delivery",
    titulo: "Abrir e fechar o delivery no horário certo",
    resumo: "Em Configurações, aba Delivery, você define os dias e os horários de atendimento, e o delivery abre e fecha sozinho.",
    modulo: "delivery",
    tela: { rotulo: "Configurações", rota: "/app/configuracoes" },
    secoes: [
      {
        titulo: "Ligar a abertura automática",
        passos: [
          "Abra “Configurações” e toque na aba “Delivery”.",
          "Ligue “Abrir e fechar automaticamente”.",
          "Em “Dias de atendimento”, marque os dias.",
          "Em “Horários”, escolha a hora em que “Abre” e a hora em que “Fecha”.",
          "Toque em “Salvar”.",
        ],
        dica: "A aba é do Gerente e do Administrador. Pelo menos um dia precisa estar marcado, e os horários de abrir e de fechar precisam ser diferentes.",
      },
      {
        titulo: "Cardápio online sempre em dia",
        passos: [
          "Ligue “Publicar produto novo automaticamente” para todo produto novo do cadastro já entrar no cardápio online.",
          "Ligue “Desabilitar no cadastro tira do cardápio online” para a chave do produto no Delivery desligar junto quando ele for desabilitado no cadastro, e ligar de novo quando for reabilitado.",
        ],
        dica: "As duas chaves ficam só no computador. Com a opção ligada ou desligada, o produto desabilitado no cadastro sai do cardápio online, porque o site só mostra o que está à venda no PDV. A opção decide só o que acontece com a chave dele no Delivery.",
      },
    ],
  },
  {
    id: "delivery-atender-os-pedidos",
    area: "delivery",
    titulo: "Atender os pedidos do delivery",
    resumo: "Na aba Pedidos cada pedido anda pelas etapas, do pedido novo até a entrega, e a venda é registrada quando você confirma a entrega.",
    modulo: "delivery",
    tela: DELIVERY,
    secoes: [
      {
        titulo: "Ouvir o aviso de pedido novo",
        passos: [
          "No computador, na aba “Pedidos”, toque em “Ativar avisos” para ouvir um som a cada pedido novo, em qualquer tela deste computador.",
          "Para o alerta aparecer no computador mesmo com outra janela na frente, toque em “Permitir alerta do sistema” e aceite no navegador.",
          "No celular, se aparecer “Ativar som dos pedidos”, toque nele para ouvir os pedidos novos.",
          "Se a lista parecer parada, toque em “Atualizar”.",
        ],
      },
      {
        titulo: "Andar com o pedido",
        passos: [
          "Os pedidos ficam em colunas: “Novo pedido”, “Em preparo”, “Saiu para entrega”, “Pronto para retirar”, “Entregue” e “Cancelado”. Quem recebe pedido agendado vê antes a coluna “Agendados”.",
          "No pedido novo, toque em “Aceitar e preparar”.",
          "Quando o pedido sair, toque em “Saiu para entrega”.",
          "Na entrega, toque em “Confirmar entrega”. A venda é registrada nessa hora.",
          "No pedido de retirada, quando ficar pronto, toque em “Pronto para retirar”. Quando o cliente buscar, toque em “Confirmar retirada”, e a venda é registrada.",
          "Precisa cancelar? Cancelar é do Gerente e do Administrador: chame um deles.",
        ],
        dica: "Toque em “Ver itens” para conferir o que o cliente pediu, em “Reimprimir” para a via sair de novo na impressora, e em “WhatsApp” para falar com o cliente.",
      },
      {
        titulo: "Escolher o entregador",
        passos: [
          "No pedido, escolha quem leva na lista de entregadores. “Sem entregador” deixa em aberto.",
          "Ajuste o valor da corrida, se precisar, e toque no visto para salvar.",
        ],
        dica: "Quem manda o pedido sair escolhe o entregador, no computador: o Caixa, o Gerente e o Administrador. Depois de entregue, ou com a corrida já paga, só o Gerente e o Administrador trocam o entregador ou o valor. O pedido de retirada não tem entregador nem corrida, porque o cliente busca no balcão. Cadastrar entregador é da gerência, na aba “Entregadores”.",
      },
      {
        titulo: "Dizer ao cliente quanto fica a entrega",
        passos: [
          "No computador, no alto da tela “Delivery”, toque em “Ver cardápio do cliente”.",
          "Ponha um item na sacola e toque em “Ir para a entrega”.",
          "Preencha o bairro ou o CEP do cliente. O valor da entrega aparece ali mesmo. Não confirme o pedido.",
        ],
      },
      {
        titulo: "Cancelar um pedido",
        passos: [
          "Toque no X do pedido. Os botões “Cancelar mesmo” e “Voltar” aparecem numa linha própria, embaixo: confirme em “Cancelar mesmo” ou, para desistir, toque em “Voltar”.",
          "Pedido já entregue não se cancela por aqui.",
        ],
        dica: "O Caixa, o Gerente e o Administrador andam com o pedido e escolhem o entregador. Cancelar é do Gerente e do Administrador.",
      },
    ],
  },
  {
    id: "delivery-agendar-com-a-loja-fechada",
    area: "delivery",
    titulo: "Receber pedidos agendados com a loja fechada",
    resumo: "O cliente que entra no cardápio online com a loja fechada escolhe o dia e o horário. O pedido só vai para a cozinha quando você tocar em Começar o preparo.",
    modulo: "delivery",
    tela: DELIVERY,
    secoes: [
      {
        titulo: "Ligar",
        passos: [
          "Primeiro deixe o horário pronto: em “Configurações”, aba “Delivery”, ligue “Abrir e fechar automaticamente” e preencha os dias e os horários. É de lá que saem os horários que o cliente escolhe.",
          "Na tela “Delivery”, aba “Entrega e taxas”, ligue “Agendar com a loja fechada”.",
          "Escolha “Até quando o cliente pode agendar?”: hoje e amanhã, até 3 dias ou até 7 dias.",
        ],
        dica: "Vai fechar num feriado? Marque o dia em que a loja não abre, explicado abaixo. Não precisa mais desligar a chave. Ligar e desligar a chave é do Gerente e do Administrador.",
      },
      {
        titulo: "Limitar quantos pedidos cabem em cada horário",
        passos: [
          "Com a chave ligada, em “Quantos pedidos você aceita no mesmo horário?”, escolha de 1 a 20. O normal é “Sem limite”.",
          "Quando o horário enche, ele aparece como lotado e o cliente escolhe outro.",
          "Cancelar um pedido agendado libera a vaga na hora.",
        ],
      },
      {
        titulo: "Marcar os dias em que a loja não abre",
        passos: [
          "Em “Configurações”, aba “Delivery”, no quadro “Dias em que a loja não abre”, toque no feriado. Para folga, férias ou feriado da cidade, use “Escolher outra data”.",
          "Nesses dias o cardápio online não abre, diz quando volta a abrir, e ninguém agenda pedido para eles.",
          "Se já há pedido agendado para o dia, a tela diz quantos são e leva até eles. Marcar não cancela nenhum: fale com os clientes.",
          "Mudou de ideia? Tire o dia da lista. O dia que passou sai sozinho.",
        ],
        dica: "Vale com “Abrir e fechar automaticamente” ligado. No controle manual, quem abre e fecha é você, e o dia marcado não muda nada. Marcar hoje com o delivery aberto fecha na hora, depois de uma pergunta. A noite da véspera continua até a hora de fechar, mesmo depois da meia-noite.",
      },
      {
        titulo: "O que o cliente vê",
        passos: [
          "Quem liga a chave “Agendar com a loja fechada” é a gerência.",
          "Com o horário automático, o cardápio fechado sempre diz quando abre, mesmo com a chave desligada.",
          "Com a chave ligada, o cliente monta a sacola, escolhe o dia e o horário e confirma. O pagamento é na entrega ou na retirada, como nos outros pedidos.",
          "Cada celular pode ter até 3 pedidos agendados esperando. Para marcar mais, o cliente fala com você.",
        ],
      },
      {
        titulo: "Na hora de preparar",
        passos: [
          "O pedido espera na coluna “Agendados”, com o dia e a hora grandes, e não vai para a cozinha nem imprime.",
          "Quando chega a hora, o sistema avisa com som, em qualquer tela. Toque em “Ver pedido”: o pedido abre na coluna “Agendados”.",
          "Toque em “Começar o preparo”: o pedido vai para a cozinha e segue como os outros.",
          "Está no meio de uma venda? Toque no X do aviso: ele vira uma faixa no alto, “1 pedido agendado para começar”, que não cobre nada da tela. Quando puder, toque na faixa e o aviso volta. Ela some quando o pedido começa ou é cancelado, e não aparece na tela do Delivery, onde o pedido já está, na coluna “Agendados”.",
          "Se um item acabou depois do pedido, a tela diz qual e mostra o telefone do cliente. Combine com ele antes ou toque em “Começar mesmo assim”.",
        ],
        dica: "Deixe o sistema aberto em pelo menos um aparelho, com o login do caixa ou da gerência: é ele que avisa. O Caixa, o Gerente e o Administrador recebem o aviso e começam o preparo, no computador e no celular.",
      },
    ],
  },
  {
    id: "delivery-fechamento",
    area: "delivery",
    titulo: "Conferir o fechamento do delivery",
    resumo: "A aba Fechamento soma o que o delivery vendeu num período e mostra como o dinheiro entrou.",
    modulo: "delivery",
    tela: DELIVERY,
    secoes: [
      {
        titulo: "Ver o fechamento",
        passos: [
          "Toque na aba “Fechamento”.",
          "Escolha o período em “De” e “Até” e toque em “Atualizar”.",
          "No alto ficam “Vendido”, “Entregues”, “Ticket médio”, “Taxas de entrega” e “Cancelados”.",
          "Em “Como o dinheiro entrou”, aparece o total de cada forma de pagamento.",
          "O pedido entregue cuja venda foi cancelada no caixa fica fora dessas contas e aparece embaixo, em “Venda cancelada no caixa”, com o número do pedido e o valor.",
        ],
        dica: "Só conta como vendido o que foi entregue e não teve a venda cancelada. O que pagar aos entregadores fica na aba “Entregadores”, em “Pagamento”.",
      },
    ],
  },
  {
    id: "delivery-montar-o-cardapio",
    area: "delivery",
    titulo: "Montar o cardápio do delivery",
    resumo: "Na aba Cardápio você traz os produtos do sistema para o cardápio online, cria produtos novos, coloca foto e tira do ar o que acabou.",
    modulo: "delivery",
    tela: DELIVERY,
    secoes: [
      {
        titulo: "Trazer os produtos do sistema",
        passos: [
          "Na aba “Cardápio”, o quadro “Importar cardápio do PDV” diz quantos produtos do sistema ainda não estão no delivery.",
          "Toque em “Escolher e importar”, marque os produtos e toque no botão de importar.",
          "Depois, coloque foto e descrição em cada um.",
        ],
        dica: "No plano só de delivery não há importação: crie os produtos direto em “Novo produto”.",
      },
      {
        titulo: "Criar ou editar um produto",
        passos: [
          "Toque em “Novo produto”, ou em “Editar” no cartão do produto.",
          "Preencha o nome, o preço, a categoria e a descrição, e coloque a foto.",
          "Toque em “Salvar”.",
        ],
      },
      {
        titulo: "Tirar do ar o que acabou",
        passos: [
          "No cartão do produto, toque na chave ao lado do nome. Desligada, o produto sai do cardápio online e volta quando você ligar de novo.",
          "Com a chave ligada, o cartão avisa quando o cliente não vê o item e diz por quê: desabilitado no PDV, acabou na cozinha, sem preço, ou, no combo, o produto ou o subproduto que está desativado. O alto da tela conta só o que o cliente vê, e logo depois de mexer numa chave mostra que está conferindo o cardápio online.",
          "Para tirar de vez, toque na lixeira e confirme em “Confirmar remoção”.",
        ],
        dica: "Só o Gerente e o Administrador que têm a permissão de cadastro de produtos abrem a aba “Cardápio” e mexem no cardápio do delivery.",
      },
    ],
  },
  {
    id: "delivery-complementos",
    area: "delivery",
    titulo: "Criar complementos e adicionais",
    resumo: "Complementos são grupos de escolhas, como adicionais ou molhos, criados uma vez e ligados aos produtos em que aparecem.",
    modulo: "delivery",
    tela: DELIVERY,
    secoes: [
      {
        titulo: "Criar o grupo",
        passos: [
          "Toque na aba “Complementos”.",
          "Escreva o nome do grupo no campo “Novo grupo (ex.: Adicionais)” e toque em “Grupo”.",
          "Toque no cartão do grupo para editar.",
        ],
        dica: "Só o Gerente e o Administrador que têm a permissão de cadastro de produtos abrem a aba “Complementos”, criam e mudam os complementos.",
      },
      {
        titulo: "Configurar o grupo",
        passos: [
          "Escolha se o cliente é obrigado a escolher: “Opcional” ou “Obrigatório”.",
          "No campo do máximo, defina quantas opções o cliente pode marcar. Zero quer dizer sem limite.",
          "Para cada opção, busque um item já criado, informe o preço e toque em “Adicionar”. Sem preço, a opção sai como “Grátis”.",
          "Em “Aparece nestes produtos”, escolha os produtos que mostram o grupo.",
          "Toque em “Salvar”.",
        ],
        dica: "Arraste as opções pela alça para mudar a ordem, que é a mesma que o cliente vê. Para apagar o grupo, use “Remover grupo”.",
      },
    ],
  },
  {
    id: "delivery-entregadores",
    area: "delivery",
    titulo: "Cadastrar e pagar os entregadores",
    resumo: "Na aba Entregadores você cadastra a equipe de entrega, com o valor padrão por corrida, e paga cada um pelo caixa.",
    modulo: "delivery",
    tela: DELIVERY,
    secoes: [
      {
        titulo: "Cadastrar",
        passos: [
          "Toque na aba “Entregadores” e fique em “Equipe”.",
          "Preencha o nome, o telefone se quiser, e o valor padrão “por entrega”.",
          "Toque em “Adicionar”.",
          "Para mudar os dados, toque no lápis do entregador. Para tirar da lista de escolha dos pedidos sem apagar, desative. Para voltar, reative.",
        ],
      },
      {
        titulo: "Pagar",
        passos: [
          "Toque em “Pagamento” e escolha o período em “De” e “Até”.",
          "A tabela mostra as entregas de cada um e o valor “A pagar”. As corridas ainda na rua não entram, e o pedido de retirada também não, mesmo que um entregador tenha sido escolhido nele antes. Se a corrida desse pedido já tinha sido paga, o dinheiro que saiu do caixa naquele pagamento continua registrado, mas o valor não aparece mais como pago na tabela.",
          "Toque em “Pagar” e confirme em “Confirmar”. O valor sai do caixa como uma sangria.",
        ],
        dica: "Para pagar, o caixa precisa estar aberto e ter dinheiro suficiente na gaveta. Só o Gerente e o Administrador pagam.",
      },
    ],
  },
  {
    id: "delivery-entrega-e-taxas",
    area: "delivery",
    titulo: "Definir a entrega e as taxas",
    resumo: "Na aba Entrega e taxas você define o pedido mínimo, o tempo de preparo, a retirada no local e a taxa de entrega por bairro, por CEP ou por distância.",
    modulo: "delivery",
    tela: DELIVERY,
    secoes: [
      {
        titulo: "Regras do pedido",
        passos: [
          "Toque na aba “Entrega e taxas”.",
          "Preencha o “Pedido mínimo (R$)” e o “Tempo de preparo (min)”. O valor é salvo quando você sai do campo.",
          "Ligue “Retirada no local” para o cliente poder buscar no balcão, sem taxa.",
          "Ligue “Aceitar pedidos automaticamente” para o pedido já entrar em preparo, sem ninguém precisar aceitar.",
          "Ligue “Confirmar no WhatsApp” para abrir a mensagem pronta ao cliente quando você aceitar o pedido e quando ele sair para entrega.",
        ],
        dica: "A retirada no local só aparece para o cliente quando o endereço do estabelecimento está preenchido.",
      },
      {
        titulo: "Taxa por bairro ou por CEP",
        passos: [
          "Em “Taxa de entrega”, escolha “Por bairro / CEP”.",
          "Escolha “Por bairro” ou “Por CEP”, preencha o nome do bairro ou os dois CEPs e a taxa, e toque em “Adicionar”.",
          "Quem estiver fora de todas as faixas não consegue pedir para entrega.",
        ],
      },
      {
        titulo: "Taxa por distância",
        passos: [
          "Escolha “Por distância (km)”.",
          "Digite o endereço do estabelecimento e toque em “Localizar no mapa”. Arraste o pino para o ponto exato, se precisar.",
          "Crie os anéis: em “Até quantos km”, a distância, e em “Taxa R$”, o valor. Toque em “Adicionar”.",
          "Fora do maior anel, o cliente não consegue pedir.",
        ],
        dica: "Só o Gerente e o Administrador que têm a permissão de cadastro de produtos abrem a aba “Entrega e taxas”. O Caixa vê a taxa de um endereço em “Ver cardápio do cliente”: põe um item na sacola, toca em “Ir para a entrega” e preenche o bairro ou o CEP, sem confirmar o pedido.",
      },
    ],
  },
];
