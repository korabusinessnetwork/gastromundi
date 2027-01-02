/**
 * Manuais da área "Financeiro e clientes" (rodada 228).
 *
 * Cada nome entre aspas curvas é o texto da tela, conferido no código pelo
 * teste conteudoParte2.test.js. Telas lidas: FinanceiroView,
 * NovoLancamentoModal, LancamentosList, PeriodoSelector, ResumoCards,
 * ClientesView, ClienteDetalhe, ClienteEdicao, a seção Financeiro da Gestão
 * (AdminView) e, no celular, FinanceiroModulo e ClientesModulo.
 *
 * Ajuste 2 da revisão: o fiado mora em lancamentos, que a RLS só deixa gerente
 * e admin lerem (lancamentos_all_gerencia), então para os outros cargos a ficha
 * diz "Sem pendências". Desde a rodada 280 (TD068), a exclusão de cliente é a
 * função do banco excluir_cliente (20270330): só a gerência ativa exclui, e o
 * banco confere o fiado. O CNPJ
 * aparece inteiro para todos (DocumentoProtegido) e a janela do CPF na nota já
 * vem com o documento inteiro (ModalCpfNota).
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
        dica: "O Financeiro abre para quem tem a permissão Financeiro, que por padrão é do Gerente e do Administrador. O menu “Gestão” aparece para quem tem a permissão Configurações, Financeiro ou Relatórios. O Gerente de fábrica vê nele “Financeiro”, “Notas Emitidas” e “Manuais”.",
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
        dica: "O botão marca na hora, sem pedir confirmação. Confira a conta e o valor antes de tocar. O menu “Gestão” aparece para quem tem a permissão Configurações, Financeiro ou Relatórios. O Gerente de fábrica vê nele “Financeiro”, “Notas Emitidas” e “Manuais”.",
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
          "O lucro é o total das vendas, menos o custo dos produtos pela ficha técnica, menos as saídas já pagas e menos a taxa das maquininhas, quando ela está cadastrada.",
        ],
        dica: "Se o custo dos produtos não carregar, o lucro não é calculado e a tela mostra o botão “Tentar de novo”.",
      },
      {
        titulo: "A taxa da maquininha e o que ainda vai cair",
        passos: [
          "O quadro “Taxas das maquininhas (estimativa)” mostra quanto as maquininhas descontaram no período. Toque em “Ver por forma de pagamento” para ver cada uma.",
          "O quadro “Quanto ainda vai cair (estimativa)” mostra o que já foi vendido e ainda não caiu na conta: “Hoje”, “Amanhã”, “Próximos 7 dias” e “Depois”.",
          "Se uma forma de pagamento está sem taxa, ela conta sem desconto. Toque em “Cadastrar taxas” para informar.",
        ],
        dica: "São estimativas pela taxa e pelo prazo que você informou. Fim de semana, feriado e antecipação mudam o dia em que o dinheiro cai.",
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
    titulo: "Cadastrar e editar um cliente",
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
          "O “Nome” e o “Telefone” não podem ficar em branco, e o nome precisa ter pelo menos uma letra ou um número: o “Salvar” fica travado e a tela diz por quê, embaixo do campo. Para corrigir a grafia, troque o nome pelo certo.",
        ],
        dica: "O nome e o telefone são o que permite cobrar o fiado. Mudou o número do cliente? Troque pelo novo, com DDD.",
      },
      {
        titulo: "O que a ficha mostra",
        passos: [
          "Na ficha e na lista, o CPF aparece escondido. O Gerente e o Administrador veem o CPF inteiro tocando em “Ver” ao lado dele. O CNPJ, que é de empresa, aparece inteiro para todos.",
          "O fiado é da gerência. Para os outros cargos, o “Saldo de fiado” mostra “Sem pendências”, ou “Em dia” no celular, mesmo quando o cliente tem conta em aberto. Se ele quer acertar, chame o Gerente ou o Administrador.",
          "Excluir cliente também é do Gerente e do Administrador.",
        ],
      },
      {
        titulo: "Na hora de cobrar",
        passos: [
          "Na venda com nota fiscal, a janela “CPF na nota fiscal” já vem com o documento do cliente vinculado à venda, inteiro.",
          "O cliente excluído não recebe venda nem fiado: ele some da busca do “Cliente do fiado”.",
          "Se ele for excluído em outro aparelho com a conta aberta, o fechamento avisa e tira o cliente da venda. No fiado, escolha outro cliente; nas outras formas de pagamento, confirme o pagamento de novo e a venda entra sem cliente.",
        ],
      },
      {
        titulo: "Excluir",
        passos: [
          "Só o Gerente e o Administrador excluem cliente. O botão “Excluir” aparece na ficha do cliente só para eles, e o sistema confere de novo na hora de excluir.",
          "Ao abrir a ficha, o botão fica travado por um instante, enquanto o sistema confere o fiado do cliente.",
          "Na ficha do cliente, toque em “Excluir” e confirme em “Sim, excluir”.",
          "Os dados pessoais, a data de nascimento junto, são apagados e o cliente sai das listas. As vendas já registradas continuam no sistema, sem identificação.",
          "Se o cliente ainda tem fiado em aberto, ele não é excluído: a ficha mostra quanto ele deve e, no lugar do “Sim, excluir”, só oferece “Entendi”. Registre o pagamento antes.",
          "Se não deu para conferir o fiado, a ficha diz isso e também só oferece “Entendi”. Feche a ficha e abra de novo.",
        ],
      },
    ],
  },
  {
    id: "financeiro-receber-o-fiado",
    area: "financeiro",
    titulo: "Receber o fiado de um cliente",
    resumo: "Para o Gerente e o Administrador, a ficha do cliente mostra quanto ele deve de fiado e cada conta em aberto, e é ali que eles registram o pagamento.",
    modulo: "clientes",
    tela: CLIENTES,
    secoes: [
      {
        titulo: "Quem confere o fiado",
        passos: [
          "Conferir e receber o fiado é da gerência: o Gerente e o Administrador.",
          "Para os outros cargos que abrem Clientes, como o Caixa, a ficha não mostra o que o cliente deve. O “Saldo de fiado” aparece como “Sem pendências” mesmo quando ele tem conta em aberto.",
        ],
        dica: "Se o cliente quer acertar o fiado e quem está no caixa não é da gerência, chame o Gerente ou o Administrador para conferir e registrar o pagamento.",
      },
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
        dica: "No celular vale o mesmo: para quem não é da gerência, o “Saldo de fiado” aparece como “Em dia”.",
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
