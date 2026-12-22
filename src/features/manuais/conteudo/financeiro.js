/**
 * Manuais da área "Financeiro e clientes" (rodada 228).
 *
 * Cada nome entre aspas curvas é o texto da tela, conferido no código pelo
 * teste conteudoParte2.test.js. Telas lidas: FinanceiroView,
 * NovoLancamentoModal, LancamentosList, PeriodoSelector, ResumoCards,
 * ClientesView, ClienteDetalhe, ClienteEdicao, a seção Financeiro da Gestão
 * (AdminView) e, no celular, FinanceiroModulo e ClientesModulo.
 */

const FINANCEIRO = { rotulo: "Financeiro", rota: "/app/financeiro" };
const CLIENTES = { rotulo: "Clientes", rota: "/app/clientes" };

export const MANUAIS = [
  {
    id: "financeiro-lancar-uma-conta",
    area: "financeiro",
    titulo: "Lançar uma conta a pagar ou a receber",
    resumo: "No Financeiro você registra as despesas, como aluguel e fornecedores, e as receitas que não vieram do caixa, com a data de vencimento de cada uma.",
    modulo: "financeiro",
    tela: FINANCEIRO,
    secoes: [
      {
        titulo: "Abrir o Financeiro",
        passos: [
          "No computador, abra o menu “Gestão” e toque em “Financeiro”.",
          "A tela mostra os lançamentos, as contas e o fluxo de caixa do período escolhido.",
        ],
        dica: "O Financeiro abre para quem tem a permissão Financeiro, que por padrão é do Gerente e do Administrador. O menu “Gestão” aparece para quem tem a permissão Configurações, que o Gerente não tem de fábrica.",
      },
      {
        titulo: "Lançar a conta",
        passos: [
          "Toque em “Novo lançamento”.",
          "Escolha “Despesa” para uma conta a pagar ou “Receita” para um valor a receber.",
          "Escolha a “Categoria” e, se quiser, escreva uma descrição.",
          "Preencha o “Valor (R$)”.",
          "Em “Competência”, informe o dia a que a conta se refere. Em “Vencimento”, o dia de pagar ou de receber.",
          "Em “Status”, deixe “Previsto” se a conta ainda vai ser paga ou recebida, ou escolha “Pago” ou “Recebido” se já foi.",
          "Toque em “Salvar Lançamento”.",
        ],
        dica: "Conta prevista precisa de vencimento. Sem ele, a tela avisa antes de salvar.",
      },
      {
        titulo: "As vendas entram sozinhas",
        passos: [
          "Cada venda paga no caixa vira uma receita no Financeiro automaticamente.",
          "Não lance de novo as vendas do caixa, senão o valor conta duas vezes.",
        ],
      },
    ],
  },
  {
    id: "financeiro-marcar-conta-como-paga",
    area: "financeiro",
    titulo: "Marcar uma conta como paga ou recebida",
    resumo: "Quando você paga uma conta ou recebe um valor, dê baixa no Financeiro para o saldo ficar certo.",
    modulo: "financeiro",
    tela: FINANCEIRO,
    secoes: [
      {
        titulo: "Dar baixa",
        passos: [
          "Abra o Financeiro pelo menu “Gestão”.",
          "Para achar a conta, use os filtros da lista, “Todos os tipos” e “Todos os status”. No status, escolha “Previsto” ou “Vencido”.",
          "Na linha da conta, toque em “Baixar”.",
          "O status muda na hora para “Pago” ou “Recebido”.",
        ],
        dica: "O botão marca na hora, sem pedir confirmação. Confira a conta e o valor antes de tocar. O menu “Gestão” aparece para quem tem a permissão Configurações, que o Gerente não tem de fábrica.",
      },
      {
        titulo: "Contas vencidas",
        passos: [
          "Conta prevista cujo vencimento já passou aparece como “Vencido”.",
          "Ela continua com o botão “Baixar”, para registrar o pagamento atrasado.",
        ],
      },
    ],
  },
  {
    id: "financeiro-fluxo-de-caixa-e-lucro",
    area: "financeiro",
    titulo: "Acompanhar o fluxo de caixa e o lucro",
    resumo: "O alto do Financeiro mostra o que entrou, o que saiu, o saldo, o que ainda está previsto e o lucro do período.",
    modulo: "financeiro",
    tela: FINANCEIRO,
    secoes: [
      {
        titulo: "Escolher o período",
        passos: [
          "Toque num atalho: “Este mês”, “Mês passado”, “7 dias”, “30 dias” ou “Este ano”.",
          "Para datas específicas, escolha o primeiro dia em “De” e o último em “Até”.",
        ],
      },
      {
        titulo: "Os quadros",
        passos: [
          "“Entradas realizadas” e “Saídas realizadas” mostram o que já entrou e o que já saiu de verdade.",
          "“Saldo” é a diferença entre as duas.",
          "O quadro do previsto mostra o que ainda está a receber e a pagar.",
          "O lucro é o total das vendas, menos o custo dos produtos pela ficha técnica, menos as saídas já pagas.",
        ],
        dica: "Se o custo dos produtos não carregar, o lucro não é calculado e a tela mostra o botão “Tentar de novo”.",
      },
      {
        titulo: "No celular",
        passos: [
          "No celular, o Financeiro fica na aba “Mais” e é só para consulta: mostra o saldo, o que está a receber e a pagar, os vencidos e os próximos lançamentos.",
          "Lançar conta e dar baixa só pelo computador.",
        ],
      },
    ],
  },
  {
    id: "financeiro-cadastrar-cliente",
    area: "financeiro",
    titulo: "Cadastrar, editar e excluir um cliente",
    resumo: "O cadastro de clientes guarda telefone, endereço de entrega, aniversário e observações, e mostra o histórico de compras de cada um.",
    modulo: "clientes",
    tela: CLIENTES,
    secoes: [
      {
        titulo: "Cadastrar",
        passos: [
          "No menu da lateral esquerda, toque em “Clientes”.",
          "Toque em “Novo Cliente”.",
          "Preencha o “Nome” e o “Telefone”, com DDD.",
          "Se quiser, preencha o CPF ou CNPJ, a “Data de nascimento”, o “Endereço”, que serve para o delivery, e as “Observações”, como “sem cebola” ou o número do apartamento.",
          "Toque em “Cadastrar”.",
        ],
        dica: "Telefone incompleto não passa: a tela pede o DDD e o número.",
      },
      {
        titulo: "Editar",
        passos: [
          "Na lista, toque no cliente para abrir a ficha dele.",
          "Toque em “Editar”, mude o que precisar e toque em “Salvar”.",
        ],
      },
      {
        titulo: "Excluir",
        passos: [
          "Na ficha do cliente, toque em “Excluir” e confirme em “Sim, excluir”.",
          "Os dados pessoais são apagados e o cliente sai das listas. As vendas já registradas continuam no sistema, sem identificação.",
          "Cliente com fiado em aberto não pode ser excluído. Registre o pagamento antes.",
        ],
        dica: "Excluir cliente e ver o CPF ou CNPJ completo é só do Gerente e do Administrador, que tocam em “Ver” ao lado do documento. Os outros cargos veem o documento escondido.",
      },
    ],
  },
  {
    id: "financeiro-receber-o-fiado",
    area: "financeiro",
    titulo: "Receber o fiado de um cliente",
    resumo: "A ficha do cliente mostra quanto ele deve de fiado e cada conta em aberto, e é ali que você registra o pagamento.",
    modulo: "clientes",
    tela: CLIENTES,
    secoes: [
      {
        titulo: "Ver quanto o cliente deve",
        passos: [
          "Abra “Clientes” e toque no cliente.",
          "No alto da ficha, o “Saldo de fiado” diz quanto ele deve, ou mostra “Sem pendências”.",
          "Em “Contas em aberto” aparece cada fiado, com o valor e o vencimento. O fiado atrasado vem marcado como vencido.",
        ],
      },
      {
        titulo: "Registrar o pagamento",
        passos: [
          "Na conta que o cliente pagou, toque em “Registrar pagamento”.",
          "Confira e toque em “Confirmar”.",
          "A conta sai da lista, o saldo diminui e a baixa entra no Financeiro junto.",
        ],
        dica: "Se o cliente pagou várias contas, registre uma de cada vez.",
      },
      {
        titulo: "No celular",
        passos: [
          "Na aba “Mais”, toque em “Clientes” e abra o cliente.",
          "Toque em “Registrar pagamento” e depois em “Confirmar pagamento”.",
        ],
      },
    ],
  },
  {
    id: "financeiro-encontrar-clientes-e-aniversariantes",
    area: "financeiro",
    titulo: "Encontrar clientes e os aniversariantes do mês",
    resumo: "A busca e os filtros da lista de clientes separam quem compra no salão ou no delivery, quem tem endereço e quem faz aniversário em cada mês.",
    modulo: "clientes",
    tela: CLIENTES,
    secoes: [
      {
        titulo: "Buscar",
        passos: [
          "Em “Clientes”, digite o nome ou o telefone no campo de busca.",
        ],
      },
      {
        titulo: "Filtrar",
        passos: [
          "Escolha de onde o cliente compra: “Todos”, “Frente de caixa” ou “Delivery”.",
          "Em “Aniversário em”, escolha o mês. “Qualquer mês” volta a mostrar todos.",
          "Toque em “Com endereço” para ver só quem tem endereço de entrega.",
          "Toque em “Limpar filtros” para voltar à lista completa.",
        ],
        dica: "O cliente só aparece no filtro de aniversário se a data de nascimento estiver no cadastro.",
      },
    ],
  },
];
