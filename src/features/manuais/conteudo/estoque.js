// Manuais do estoque e das compras (rodada 227). Cada nome entre aspas curvas é
// o texto fixo da tela, igual ao código; conteudoParte1.test.js confere que ele existe.

const ESTOQUE = { rotulo: "Estoque", rota: "/app/estoque" };
// Os artigos das seções da Gestão dizem qual seção abrir (secao): a rota é a
// mesma para todas, e o botão leva direto à seção.

export const MANUAIS = [
  {
    id: "estoque-dar-entrada",
    area: "estoque",
    titulo: "Dar entrada de mercadoria no estoque",
    resumo: "Como somar ao estoque o que chegou, com a liberação pela senha de um gerente ou administrador.",
    modulo: "estoque",
    tela: ESTOQUE,
    secoes: [
      {
        titulo: "Liberar a entrada",
        passos: [
          "No menu ao lado, toque em “Estoque”.",
          "Toque em “Registrar entrada (pede senha)”, no alto.",
          "Na janela “Liberar Entrada de Estoque”, um gerente ou administrador digita a senha e toca em “Liberar”.",
          "O botão do alto passa a mostrar quem liberou. A liberação vale até você tocar em “Bloquear”, sair da tela ou passar 15 minutos sem gravar.",
        ],
        dica: "A tela de Estoque abre para quem tem a permissão de estoque, por padrão o gerente e o administrador. Mesmo assim, mexer no saldo sempre pede a senha.",
      },
      {
        titulo: "Somar o que chegou",
        passos: [
          "Ache o produto pelo campo “Buscar produto...” ou pelas categorias.",
          "Se o produto tem unidade de compra, escolha na linha a unidade em que chegou, como a caixa, digite a quantidade e toque em “+ Adicionar”. A linha mostra quanto isso vira no estoque.",
          "Se o produto não tem unidade de compra, use o botão de mais, ou digite o saldo novo no campo da linha e aperte Enter.",
          "O saldo da linha muda na hora. Se algo não gravar, um aviso aparece no alto da tela dizendo o que houve.",
        ],
        dica: "Se aparecer o aviso de que a liberação venceu, toque de novo em “Registrar entrada (pede senha)” e peça a senha.",
      },
      {
        titulo: "Mercadoria com nota do fornecedor",
        passos: [
          "Para somar tudo de uma nota de uma vez, use a importação da nota em “Gestão”, “Notas de Entrada”.",
          "As “Notas de Entrada” aparecem na “Gestão” para quem tem a permissão Configurações, por padrão só o administrador. Se você é gerente e não vê as Notas de Entrada, peça ao administrador para importar a nota, ou dê a entrada aqui, produto por produto.",
        ],
      },
    ],
  },
  {
    id: "estoque-contar-e-corrigir",
    area: "estoque",
    titulo: "Contar o estoque e corrigir o saldo",
    resumo: "Como acertar o saldo do sistema com o que você contou na prateleira.",
    modulo: "estoque",
    tela: ESTOQUE,
    secoes: [
      {
        titulo: "Corrigir no computador",
        passos: [
          "Em “Estoque”, libere com “Registrar entrada (pede senha)” e a senha de um gerente ou administrador.",
          "Ache o produto. Na coluna “Entrada”, digite no campo do saldo a quantidade que você contou e aperte Enter, ou toque fora do campo.",
          "Os botões de mais e de menos ajustam de um em um.",
          "Campo vazio ou com o mesmo número não grava nada.",
        ],
        dica: "Nos produtos com unidade de compra, a linha do computador só soma entradas. Para acertar o saldo deles, use a contagem no celular.",
      },
      {
        titulo: "Contar no celular",
        passos: [
          "No celular, toque em “Mais” e depois em “Estoque”.",
          "Toque em “Iniciar contagem” e peça a senha de um gerente ou administrador.",
          "Digite o que contou em cada item. Só precisa preencher os itens que mudaram.",
          "Toque em “Revisar ajustes”, confira a diferença de cada item e toque no botão de confirmar e gravar.",
        ],
      },
    ],
  },
  {
    id: "estoque-minimo-e-aviso",
    area: "estoque",
    titulo: "Estoque mínimo e o aviso de estoque baixo",
    resumo: "Como definir a quantidade mínima de cada produto e onde aparece o aviso quando o saldo chega nela.",
    modulo: "estoque",
    tela: ESTOQUE,
    secoes: [
      {
        titulo: "Definir o mínimo",
        passos: [
          "Em “Estoque”, ache o produto. Embaixo do saldo, no campo “mín:”, digite a quantidade mínima e aperte Enter.",
          "Mudar o mínimo não pede senha.",
          "Enquanto ninguém define, o campo mostra 10.",
        ],
      },
      {
        titulo: "Onde aparece o aviso",
        passos: [
          "Na tela de Estoque, os quadros “Sem estoque” e “Estoque baixo” contam os produtos, e a linha de cada um mostra “Baixo” ou “Sem estoque”.",
          "Na “Frente de Caixa”, aparece um aviso com os produtos sem estoque, para todos, e com os de estoque baixo, só para o gerente e o administrador. Toque em “Ver” para abrir a lista.",
          "O aviso vale para o produto que controla estoque. O que mostra “Não controla” passa a contar depois da primeira entrada.",
        ],
        dica: "Toque no título “Saldo” da tabela para ordenar pelo saldo e ver primeiro o que está acabando.",
      },
    ],
  },
  {
    id: "estoque-importar-nota-xml",
    area: "estoque",
    titulo: "Importar a nota de entrada (XML) do fornecedor",
    resumo: "Como dar entrada de uma nota fiscal inteira pelo arquivo XML, ligando cada item da nota a um produto do cadastro.",
    modulo: null,
    tela: { rotulo: "Notas de Entrada", rota: "/app/admin", secao: "notas_fiscais" },
    secoes: [
      {
        titulo: "Importar o XML",
        passos: [
          "No menu ao lado, toque em “Gestão” e depois em “Notas de Entrada”.",
          "Toque em “Importar XML”.",
          "No quadro “Arraste o XML ou clique para selecionar”, coloque o arquivo XML da nota. Só serve o XML de NF-e.",
          "Confira as “Informações da nota”: fornecedor, número, data e valor. Se o fornecedor não tem cadastro, o sistema oferece cadastrar na hora.",
          "Toque em “Continuar”.",
          "Em “Vincular itens a produtos”, ligue cada item da nota a um produto do seu cadastro, buscando pelo nome. Confira o fator, que diz quanto cada unidade da nota vira no estoque.",
          "Toque em “Ver Preview”, confira as entradas que serão criadas e toque em “Confirmar Importação”.",
          "Aparece “Nota importada com sucesso!”, e o saldo dos produtos vinculados já subiu.",
        ],
        dica: "Item sem vínculo é ignorado e não entra no estoque. A mesma nota não entra duas vezes: a tela avisa com “Nota já importada” e não deixa continuar.",
      },
      {
        titulo: "Os preços da nota e o custo dos pratos",
        passos: [
          "Logo abaixo de “Nota importada com sucesso!”, a tela compara o preço de cada produto com a última compra. Quando algo mudou, aparece “O que mudou de preço nesta nota”, com quanto subiu ou baixou e quantos pratos usam o produto.",
          "Em “Pratos que mudam de custo”, cada prato com ficha técnica mostra o custo da porção antes e depois. Só o custo muda, o preço de venda continua o mesmo.",
          "Desmarque o prato que não quer mudar e toque no botão que começa com “Atualizar o custo”. Aparece quantos pratos foram atualizados.",
          "Em “Confira antes, estes não mudam sozinhos”, ficam os ingredientes que o sistema não consegue converter, como a ficha em grama e o estoque em caixa. Toque em “Abrir Ficha Técnica” e corrija o custo à mão.",
        ],
        dica: "Os valores são os da nota, sem frete, impostos e descontos. Atualize ou desmarque os pratos antes de abrir a Ficha Técnica, porque abrir fecha a lista. A nota já está gravada, e nada neste quadro a desfaz.",
      },
      {
        titulo: "Nota sem XML",
        passos: [
          "Toque em “Nova nota manual”.",
          "Preencha o fornecedor, o número da nota e os itens, com “Adicionar item” para cada linha.",
          "Continue para vincular os produtos e confirme, do mesmo jeito da importação pelo XML.",
        ],
        dica: "As “Notas de Entrada” aparecem na “Gestão” para quem tem a permissão Configurações, por padrão o administrador.",
      },
    ],
  },
  {
    id: "estoque-ficha-tecnica",
    area: "estoque",
    titulo: "Montar a ficha técnica de um prato",
    resumo: "Como registrar os ingredientes de um prato, quanto a receita rende e quanto custa cada porção.",
    modulo: null,
    tela: { rotulo: "Ficha Técnica", rota: "/app/admin", secao: "fichas" },
    secoes: [
      {
        titulo: "Criar a ficha",
        passos: [
          "Em “Gestão”, toque em “Ficha Técnica” e em “Nova Ficha”.",
          "Em “Produto vinculado”, busque e escolha o prato do cardápio. A categoria vem junto.",
          "Em “Rendimento”, diga quantas porções a receita rende.",
          "Adicione os ingredientes tocando nos itens da lista ao lado, ou em “Adicionar manualmente”. Para cada um, preencha a quantidade e a unidade.",
          "O ingrediente escolhido da lista já vem com o custo por unidade da última compra lançada por nota, e a linha mostra “Última compra em” com a data e o preço. Confira e troque se precisar.",
          "Se a unidade da ficha for uma que o sistema não sabe converter, ou se o preço da nota parecer errado, o custo fica vazio e a linha diz por quê. Digite o custo de 1 unidade.",
          "Escreva o “Modo de preparo”, se quiser, e toque em “Salvar”.",
        ],
        dica: "O ingrediente digitado à mão, em “Adicionar manualmente”, não busca a última compra: o custo dele é sempre digitado. A “Ficha Técnica” aparece na “Gestão” para quem tem a permissão Configurações, por padrão só o administrador; se você é gerente e não vê a Ficha Técnica, peça ao administrador.",
      },
      {
        titulo: "Ler a ficha",
        passos: [
          "O cartão da ficha mostra o “Rendimento” e o “Custo/porção”.",
          "Para cada ingrediente, mostra o “Necessário” e o que há “Em estoque”.",
          "Para mudar, toque no lápis do cartão.",
          "Quem tem a permissão Cozinha lê esta ficha na tela “Cozinha”, sem os custos. O que você escrever no modo de preparo aparece para a cozinha. A mudança aparece lá quando a tela é aberta de novo.",
        ],
        dica: "A ficha serve para custo e conferência, e o custo por porção entra na margem dos produtos nos relatórios. Vender o prato baixa o próprio produto, e não os ingredientes da ficha. Quando uma nota de entrada muda o preço de um ingrediente, a própria importação da nota oferece atualizar o custo dos pratos.",
      },
      {
        titulo: "Saber quanto cobrar",
        passos: [
          "Embaixo do custo por porção, a ficha mostra o “Preço de hoje” do prato, quanto dele vai em ingrediente e, quando o custo passa do máximo da loja, o “Preço sugerido”. A conta muda enquanto você mexe nos ingredientes.",
          "O preço sugerido é o que faz o ingrediente caber no custo máximo da loja, arredondado para cima.",
          "Se o preço de hoje já cabe no custo máximo, a tela diz que não precisa mudar e a partir de quanto dá para cobrar.",
          "Se faltar o custo de algum ingrediente, o sistema não sugere: diz qual falta.",
          "Para mudar o preço, abra o produto em “Cadastro Produtos”. Para o gerente e o administrador, o mesmo quadro aparece embaixo do preço, com o botão de usar o valor sugerido. Ele só preenche o campo, e quem grava é o salvar.",
        ],
        dica: "A conta olha só os ingredientes. Aluguel, salário, gás, imposto e taxa da maquininha ficam por sua conta, e as opções e os complementos que o cliente escolhe também não entram. O preço é o de uma porção: quem vende a receita inteira, como uma pizza, põe rendimento 1.",
      },
    ],
  },
  {
    id: "estoque-fornecedores",
    area: "estoque",
    titulo: "Cadastrar fornecedores",
    resumo: "Como guardar o contato de cada fornecedor para usar nas compras e nas notas de entrada.",
    modulo: null,
    tela: { rotulo: "Fornecedores", rota: "/app/admin", secao: "fornecedores" },
    secoes: [
      {
        titulo: "Cadastrar e editar",
        passos: [
          "Em “Gestão”, toque em “Fornecedores” e em “Novo Fornecedor”.",
          "Preencha o nome e, se quiser, a categoria, o CNPJ, o contato, o telefone, o e-mail e as observações, como o prazo de entrega.",
          "Toque em “Salvar”.",
          "Para mudar, toque em “Editar”, na linha do fornecedor. A lixeira da linha apaga, depois de você confirmar em “Excluir”.",
        ],
        dica: "Fornecedor novo que chega numa nota XML pode ser cadastrado na própria importação. Os “Fornecedores” aparecem na “Gestão” para quem tem a permissão Configurações, por padrão só o administrador; se você é gerente e não vê os Fornecedores, peça ao administrador.",
      },
    ],
  },
  {
    id: "estoque-compras",
    area: "estoque",
    titulo: "Registrar as compras",
    resumo: "Como anotar cada compra feita ao fornecedor, com os itens, o total e se já foi paga.",
    modulo: null,
    tela: { rotulo: "Compras", rota: "/app/admin", secao: "compras" },
    secoes: [
      {
        titulo: "Registrar",
        passos: [
          "Em “Gestão”, toque em “Compras” e em “Registrar Compra”.",
          "Escolha o fornecedor na lista, ou “Outro (digitar)” para escrever o nome, e a data.",
          "Toque em “Adicionar item” para cada produto, com a quantidade, a unidade e o valor por unidade.",
          "Marque a situação: “Pendente”, “Pago” ou “Cancelado”.",
          "Toque em “Salvar”. Para mudar depois, toque em “Editar”, na linha da compra.",
        ],
        dica: "O registro da compra não mexe no estoque. Quando a mercadoria chegar, dê a entrada no Estoque ou importe a nota em “Notas de Entrada”, aqui mesmo na Gestão. As “Compras” e as “Notas de Entrada” aparecem na “Gestão” para quem tem a permissão Configurações, por padrão só o administrador; o gerente dá a entrada pela tela de Estoque.",
      },
    ],
  },
];
