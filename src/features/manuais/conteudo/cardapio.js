// Manuais do cardápio e produtos (rodada 227). Cada nome entre aspas curvas é o
// texto fixo da tela, igual ao código; conteudoParte1.test.js confere que ele existe.

const CADASTRO_PRODUTOS = { rotulo: "Cadastro Produtos", rota: "/app/produtos" };

export const MANUAIS = [
  {
    id: "cardapio-cadastrar-produto",
    area: "cardapio",
    titulo: "Cadastrar e editar um produto",
    resumo: "Como criar um produto do cardápio com nome, categoria e preço, e como mudar qualquer um deles depois.",
    modulo: null,
    tela: CADASTRO_PRODUTOS,
    secoes: [
      {
        titulo: "Cadastrar",
        passos: [
          "No menu ao lado, toque em “Cadastro Produtos” e fique na aba “Produtos”.",
          "Toque em “+ Novo Produto”.",
          "Preencha o nome do produto.",
          "Na categoria, digite no campo “Buscar ou criar categoria” e toque na que já existe. Se ela não existir, toque na opção de criar a categoria com o nome digitado.",
          "Se a categoria é nova, a janela pergunta de que tipo ela é. Isso ajuda o Radar de oportunidades a sugerir bebida, café ou sobremesa ao garçom.",
          "Digite o preço em “Preço (R$)”.",
          "Em “Unidades de medida”, escolha em “Eu estoco esse produto em” a unidade em que ele é contado no estoque.",
          "Toque em “Cadastrar Produto”.",
        ],
        dica: "A tela “Cadastro Produtos” é do gerente e do administrador. O caixa e o garçom veem o preço na Frente de Caixa e na aba “Pedido” do celular, onde lançam o pedido.",
      },
      {
        titulo: "Editar",
        passos: [
          "Na lista, ache o produto pelo campo “Buscar produto...” ou pela categoria e toque em “Editar”, na linha dele.",
          "Mude o que precisar, como o preço ou a categoria, e toque em “Salvar Alterações”.",
          "O preço novo vale para os próximos lançamentos. O que já foi lançado numa comanda continua com o preço daquela hora.",
        ],
        dica: "Se a tela disser “Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo.”, o seu cargo pode ter mudado em outro aparelho. O sistema confere o seu cadastro na hora e, se o cargo mudou mesmo, ajusta o menu e avisa no alto da tela.",
      },
      {
        titulo: "Comprar em uma unidade e estocar em outra",
        passos: [
          "Se você compra em caixa e estoca em unidade, toque em “+ Adicionar fornecedor”, em “Unidade de compra”.",
          "Escolha a unidade de compra e diga quanto ela vale no estoque, por exemplo uma caixa equivale a 12 unidades.",
          "Com isso, a entrada no Estoque pode ser feita pela unidade de compra, e o sistema faz a conta.",
        ],
        dica: "As unidades que aparecem para escolher são as de “Configurações”, aba “Unidades de Medida”.",
      },
    ],
  },
  {
    id: "cardapio-categorias",
    area: "cardapio",
    titulo: "Organizar as categorias",
    resumo: "Como criar, renomear e excluir as categorias que separam o cardápio na Frente de Caixa.",
    modulo: null,
    tela: CADASTRO_PRODUTOS,
    secoes: [
      {
        titulo: "Criar",
        passos: [
          "Em “Cadastro Produtos”, aba “Produtos”, toque em “Categorias”, no alto.",
          "Em “Nova Categoria”, digite o nome, escolha o tipo dela e toque em “Adicionar”.",
          "Também dá para criar a categoria no próprio cadastro do produto, digitando o nome novo no campo da categoria.",
        ],
        dica: "Se aparecer “Esta categoria já existe.”, use a que já está na lista.",
      },
      {
        titulo: "Renomear e excluir",
        passos: [
          "Na janela “Categorias”, toque no lápis da categoria para renomear, ou na lixeira para excluir.",
          "Ao excluir uma categoria que tem produtos, eles vão para “Sem Categoria”, e nenhum produto é apagado. Confirme em “Mover e excluir”.",
          "As categorias marcadas como “padrão” ou “automática” são do sistema e não podem ser renomeadas nem excluídas.",
        ],
      },
    ],
  },
  {
    id: "cardapio-tirar-do-cardapio",
    area: "cardapio",
    titulo: "Tirar um produto do cardápio sem apagar",
    resumo: "Como parar de vender um produto por um tempo sem perder o cadastro, o que quer dizer o aviso de que acabou e como apagar de vez quando for o caso.",
    modulo: null,
    tela: CADASTRO_PRODUTOS,
    secoes: [
      {
        titulo: "Acabou hoje ou parou de vender",
        passos: [
          "Acabou hoje e volta logo: quem avisa é a cozinha, tocando no item do pedido. O produto sai na hora do caixa, do celular do garçom e do cardápio online, e volta sozinho amanhã ou quando alguém tocar em “Voltou”.",
          "Parou de vender por um tempo, como o prato que saiu de temporada: desabilite no cadastro, como explicado abaixo. Ele só volta quando alguém religar.",
        ],
        dica: "O aviso de que acabou não mexe no cadastro. Desabilitar é decisão do cadastro e não volta sozinho.",
      },
      {
        titulo: "Desabilitar",
        passos: [
          "Em “Cadastro Produtos”, aba “Produtos”, ache o produto na lista.",
          "Na coluna “Situação”, toque em “À venda”. O selo muda para “Desabilitado”, e o produto some da Frente de Caixa.",
          "O cadastro continua salvo. Para voltar a vender, toque em “Desabilitado”.",
        ],
        dica: "Insumo e item de produção mostram “Uso interno” no lugar de “À venda”, porque nunca vão ao caixa.",
      },
      {
        titulo: "Quando o selo mostra “Acabou”",
        passos: [
          "Se a cozinha avisou que o produto acabou, a coluna “Situação” mostra “Acabou” no lugar de “À venda”. Embaixo do nome aparece “Acabou, fora da venda”, com quem avisou, a hora e até quando.",
          "“Só hoje, volta sozinho amanhã” quer dizer que ele volta na virada do dia. “Até alguém avisar que voltou” quer dizer que ele fica fora até alguém tocar em “Voltou”.",
          "Se o produto chegou antes, toque em “Voltou”, ao lado do aviso. Ele volta para a venda na hora.",
          "O caixa e o garçom avisam que voltou pela “Cozinha”: no celular, em “Mais”. No computador, a “Cozinha” não fica no menu, então quem toca em “Voltou” é a gerência, nesta tela, ou quem está com a “Cozinha” aberta. O atalho para abrir está no manual do painel da cozinha.",
          "Tocar no selo “Acabou” desabilita o produto no cadastro. Faça isso só se ele não vai voltar.",
        ],
        dica: "O botão “Voltou” aparece para quem tem a permissão Cozinha. Para os outros, o aviso diz quem pode avisar que voltou. O mesmo aviso aparece ao abrir o produto com “Editar”.",
      },
      {
        titulo: "Apagar de vez",
        passos: [
          "Toque em “Excluir”, na linha do produto.",
          "Confira o nome na janela “Excluir produto?” e toque em “Sim, excluir”. Não dá para desfazer.",
        ],
        dica: "Só o gerente e o administrador mudam a situação e excluem produtos.",
      },
    ],
  },
  {
    id: "cardapio-insumo-e-producao",
    area: "cardapio",
    titulo: "Cadastrar insumo e item de produção",
    resumo: "Como cadastrar o que a cozinha usa mas não vende sozinho, como a farinha ou o molho da casa.",
    modulo: null,
    tela: CADASTRO_PRODUTOS,
    secoes: [
      {
        titulo: "Cadastrar",
        passos: [
          "Em “Cadastro Produtos”, aba “Produtos”, toque em “+ Novo Insumo” para a matéria-prima que você compra, como a farinha de trigo. O insumo não tem preço de venda.",
          "Toque em “+ Item de Produção” para o que a casa prepara, como um molho. Ele não aparece no caixa; para vender, cadastre como produto.",
          "Preencha o nome e as unidades de medida e toque em “Cadastrar Insumo” ou em “Cadastrar Item”.",
        ],
        dica: "Os dois aparecem para escolher na ficha técnica e entram nos avisos de estoque.",
      },
    ],
  },
  {
    id: "cardapio-subprodutos",
    area: "cardapio",
    titulo: "Cadastrar subprodutos (acompanhamentos)",
    resumo: "Como cadastrar os acompanhamentos que entram nos combos, como a batata pequena ou o refrigerante em lata, com estoque próprio se quiser.",
    modulo: null,
    tela: CADASTRO_PRODUTOS,
    secoes: [
      {
        titulo: "Cadastrar",
        passos: [
          "Em “Cadastro Produtos”, toque na aba “Subprodutos” e em “Novo Subproduto”.",
          "Preencha o nome, escolha a “Categoria” e a “Unidade” e digite o “Preço unitário (R$)”.",
          "Para baixar o estoque a cada venda, ligue “Controlar estoque” e preencha “Qtd. em estoque” e “Estoque mínimo”.",
          "Toque em “Criar subproduto”. Se você preencheu a quantidade, o botão vira “Liberar e criar” e pede a senha, como explicado abaixo.",
        ],
        dica: "O subproduto entra na venda pelos combos. Monte o combo na aba “Combos”. Só o gerente e o administrador criam, editam e excluem subprodutos; os outros cargos que abrem o cadastro só veem a lista.",
      },
      {
        titulo: "Pôr ou mudar a quantidade em estoque",
        passos: [
          "Pôr ou mudar a quantidade pede a senha de um gerente ou administrador, no campo que aparece na janela. O botão vira “Liberar e criar” ou “Liberar e salvar”.",
          "A liberação vale até você sair da tela ou passar 15 minutos sem gravar. Para fechar antes, toque em “Bloquear”.",
          "Mudar o nome, o preço ou o mínimo não pede senha.",
        ],
      },
      {
        titulo: "Tirar da venda e excluir",
        passos: [
          "Toque no selo “Ativo” para deixar o subproduto “Inativo”. Ele para de aparecer na venda, e o cadastro fica salvo.",
          "A lixeira da linha exclui de vez. Subproduto que está em algum combo não pode ser excluído: tire do combo antes, ou deixe inativo.",
        ],
      },
    ],
  },
  {
    id: "cardapio-combos",
    area: "cardapio",
    titulo: "Montar combos",
    resumo: "Como juntar produtos e acompanhamentos num combo com preço próprio, e escolher como ele aparece na Frente de Caixa.",
    modulo: null,
    tela: CADASTRO_PRODUTOS,
    secoes: [
      {
        titulo: "Criar o combo",
        passos: [
          "Em “Cadastro Produtos”, toque na aba “Combos” e em “Criar Combo”.",
          "Preencha o “Nome do combo”.",
          "Escolha o “Produto principal”, como o lanche do combo. No combo de montar, em que o cliente escolhe tudo, ele é opcional.",
          "Some o que vem junto em “Outros produtos” e em “Subprodutos”, com a quantidade de cada um.",
          "Se o cliente escolhe parte do combo, como a bebida, monte a escolha em “O cliente escolhe”.",
          "Confira o “Preço total calculado”, ou digite o “Preço fixo do combo” para cobrar outro valor. No combo só de escolhas, o preço fixo é obrigatório.",
          "Toque em “Criar combo”.",
        ],
        dica: "Só o gerente e o administrador criam, editam, pausam e excluem combos; os outros cargos que abrem o cadastro só veem a lista.",
      },
      {
        titulo: "Como o combo aparece no caixa",
        passos: [
          "Em “Comportamento do combo”, a opção “Exibir como combo” mostra o combo ao lado do produto principal.",
          "A opção “Substituir produto” troca o cartão do produto principal pelo combo enquanto o combo estiver ativo.",
          "Toque no selo “Ativo” da lista para pausar o combo sem apagar.",
        ],
        dica: "Excluir o combo não apaga os produtos nem os subprodutos que estão nele. Se a cozinha avisar que um produto que já vem no combo acabou, o combo também para de vender até ele voltar.",
      },
    ],
  },
  {
    id: "cardapio-grupos-de-escolha",
    area: "cardapio",
    titulo: "Criar escolhas e adicionais no produto",
    resumo: "Como fazer o produto pedir uma escolha na venda, como o sabor, o ponto ou os extras, e como cada opção é cobrada.",
    modulo: null,
    tela: CADASTRO_PRODUTOS,
    secoes: [
      {
        titulo: "Montar a escolha",
        passos: [
          "Abra o produto com “Editar”, ou crie um com “+ Novo Produto”.",
          "Em “Opções de escolha”, toque em “Adicionar grupo de escolha”.",
          "Escreva a pergunta que o caixa vai ver, por exemplo Escolha o hambúrguer.",
          "Escolha o tipo: “Extras”, quando cada item soma no preço; “Escolha obrigatória”, quando o cliente tem de escolher uma opção; ou “Sabores”, como a pizza de dois sabores.",
          "Escolha de onde vêm as opções: “Lista de opções”, em que você escolhe os produtos, ou “Categoria inteira”, com todos os produtos ativos de uma categoria.",
          "Na lista, busque e adicione cada opção, com o acréscimo de cada uma quando houver.",
          "Ajuste o “Mínimo” e o “Máximo” de escolhas. A frase embaixo diz em palavras o que o cliente vai poder escolher.",
          "Toque em “Salvar Alterações”, ou em “Cadastrar Produto” se o produto é novo.",
        ],
        dica: "Cada opção é um produto do cadastro e baixa o próprio estoque. O mesmo jeito de montar vale para a parte “O cliente escolhe” dos combos.",
      },
      {
        titulo: "Como cobrar as opções",
        passos: [
          "Em “Como cobrar”, a regra “Somar tudo” soma o valor de cada opção escolhida, como os extras.",
          "A regra “Cobrar a mais cara” cobra só a opção mais cara, como a pizza meio a meio.",
          "A regra “Preço médio” cobra a média das opções escolhidas.",
        ],
        dica: "Na venda, o caixa vê a janela com as escolhas e só consegue adicionar quando as obrigatórias estão feitas. A opção que a cozinha avisou que acabou sai da janela até voltar, e a configuração dela continua guardada.",
      },
    ],
  },
  {
    id: "cardapio-importar-pdf",
    area: "cardapio",
    titulo: "Cadastrar o cardápio pelo PDF com o Jarvas",
    resumo: "Como mandar o PDF do cardápio para o Jarvas ler, comparar com o que você já tem e cadastrar os produtos novos de uma vez.",
    modulo: "jarvas",
    tela: null,
    secoes: [
      {
        titulo: "Quem pode usar",
        passos: [
          "O administrador ou o gerente que tem a permissão Jarvas e a permissão de cadastro de produtos, no plano que inclui o Jarvas.",
        ],
      },
      {
        titulo: "Mandar o PDF",
        passos: [
          "Toque no botão redondo do Jarvas, no canto da tela, e depois em “Cadastrar o cardápio pelo PDF”.",
          "Toque em “Escolher o PDF do cardápio” e escolha o arquivo.",
          "O Jarvas lê o PDF e mostra o andamento. Essa primeira leitura não gasta pergunta do Jarvas.",
          "Na primeira vez, ele pergunta como você organiza o cardápio: “Usar as seções do PDF” ou “Usar as categorias que já tenho”. A resposta fica guardada para as próximas.",
          "Com as categorias que você já tem, ele pergunta em qual delas entra cada seção nova do PDF, ou oferece criar a categoria.",
          "Se achar produtos em tamanhos, ele pergunta se é “Um produto por tamanho” ou “Um produto com a escolha do tamanho”.",
        ],
      },
      {
        titulo: "Quando a leitura não fica boa",
        passos: [
          "Toque em “Tentar a leitura grátis do Google”, que não usa pergunta do Jarvas.",
          "Se ainda não der, “Pedir ao Jarvas para ler” usa 1 das perguntas do dia, e só depois de você tocar em “Confirmar e usar 1 pergunta”.",
          "Também dá para seguir só com os itens que ele entendeu, ou “Escolher outro PDF”.",
        ],
        dica: "A leitura pelo Jarvas aceita PDF de até 6 MB. Se o arquivo for maior, mande só as páginas do cardápio.",
      },
      {
        titulo: "Produtos parecidos com os seus",
        passos: [
          "Para cada produto do PDF que parece um que você já tem, a tela mostra os dois lado a lado, “No PDF” e “Já cadastrado”.",
          "Escolha “Atualizar o que já tem”, “Manter como está” ou “Cadastrar como novo”. Para repetir a resposta nos próximos, marque “Fazer igual para os próximos”.",
        ],
      },
      {
        titulo: "Conferir e desfazer",
        passos: [
          "No fim, o resumo mostra os “Produtos novos” e os “Atualizados”. Toque em “Concluir”.",
          "Se algo não ficou certo, toque em “Desfazer esta importação” dentro do prazo que a tela mostra, e confirme em “Sim, desfazer”.",
        ],
      },
    ],
  },
];
