/**
 * Manuais da área "Relatórios e Painel" (rodada 228).
 *
 * Cada nome entre aspas curvas é o texto da tela, conferido no código pelo
 * teste conteudoParte2.test.js. Telas lidas: DashboardView, MetaDoMes,
 * PrecisaAtencao, CmvAcimaModal, FaltaConfigurar, AvisoFaltaConfigurar,
 * RelatorioView e as abas dele, ExportBar, DesempenhoReport, DeliveryReport,
 * FechamentoDetalheModal, ModalSenhaRelatorio e o menu lateral (useSidebar).
 * Ajuste 1 da revisão: os Primeiros passos da main (PrimeirosPassos, PassoDaVez,
 * ParabensPrimeiraVenda, CabecalhoPdv) e o cadeado do Relatório.
 * Rodada 280 (TD068): o cadeado abre o Relatório de verdade, com a senha de um
 * gerente ou administrador, só naquela visita (RotaDoRelatorio); e a aba
 * Acessos é só do Administrador, porque o banco só entrega a ele a equipe.
 * Rodada 312 (decisão do dono, 2026-12-26): quem digita a senha no cadeado tem
 * a permissão Relatórios; a senha certa de quem não tem não abre.
 */

const PAINEL = { rotulo: "Painel", rota: "/app/dashboard" };
const RELATORIO = { rotulo: "Relatório", rota: "/app/relatorio" };

export const MANUAIS = [
  {
    id: "relatorios-painel-resumo-do-dia",
    area: "relatorios",
    titulo: "Ver o resumo do dia no Painel",
    resumo: "O Painel mostra num lugar só quanto o estabelecimento vendeu, como os clientes pagaram e o que precisa de atenção agora.",
    modulo: "relatorios",
    tela: PAINEL,
    secoes: [
      {
        titulo: "Abrir o Painel",
        passos: [
          "No computador, toque em “Painel” no menu da lateral esquerda.",
          "No alto da tela, escolha o período: “Hoje”, “Ontem”, “Esta semana” ou “Este mês”.",
          "Os números se atualizam sozinhos. Ao lado do título aparece a hora da última atualização.",
        ],
        dica: "O Painel aparece para quem tem a permissão de Relatórios, que por padrão é do Gerente e do Administrador, e só no plano que inclui Relatórios.",
      },
      {
        titulo: "O que cada quadro mostra",
        passos: [
          "Na primeira linha ficam o faturamento do período, o “Faturamento do mês”, o ticket médio, as “Comandas abertas agora” e o número de vendas, separado entre salão e delivery.",
          "O faturamento e o ticket médio do período dizem quanto subiram ou caíram em relação ao período anterior.",
          "Na coluna da esquerda ficam as vendas por hora e o “Faturamento de cada dia do mês”, com o melhor dia e a média.",
          "Na coluna do meio ficam “Como os clientes pagaram” e “Mais vendidos”.",
          "Na coluna da direita ficam “Comandas abertas há mais tempo”, “Precisa da sua atenção” e o quadro “Caixa”, que diz se o caixa está aberto.",
        ],
      },
    ],
  },
  {
    id: "relatorios-meta-do-mes",
    area: "relatorios",
    titulo: "Definir a meta de faturamento do mês",
    resumo: "Com a meta definida, o Painel mostra quanto já foi vendido, quanto falta para bater a meta e quantos dias restam no mês.",
    modulo: "relatorios",
    tela: PAINEL,
    secoes: [
      {
        titulo: "Definir a meta",
        passos: [
          "Abra o “Painel”.",
          "No quadro “Faturamento do mês”, toque em “Definir meta do mês”.",
          "Digite o valor da meta, só com números, e toque em “Salvar”.",
        ],
        dica: "Só o Administrador define e troca a meta. Os outros cargos veem o andamento, mas não o botão.",
      },
      {
        titulo: "Acompanhar e trocar a meta",
        passos: [
          "Com a meta definida, o quadro mostra a porcentagem já vendida, uma barra de andamento, quanto falta e quantos dias ainda restam.",
          "Quando o faturamento chega à meta, aparece “Meta batida”.",
          "Para mudar o valor, toque em “Trocar”, digite o valor novo e toque em “Salvar”.",
        ],
      },
    ],
  },
  {
    id: "relatorios-precisa-da-sua-atencao",
    area: "relatorios",
    titulo: "Entender o quadro Precisa da sua atenção",
    resumo: "O quadro do Painel reúne o que pede uma ação agora: estoque baixo, cancelamentos do dia, certificado digital vencendo e produtos com custo alto.",
    modulo: "relatorios",
    tela: PAINEL,
    secoes: [
      {
        titulo: "O que pode aparecer",
        passos: [
          "Produtos com estoque baixo, com o nome dos primeiros da lista.",
          "Itens cancelados hoje, com o valor e quem cancelou. Os detalhes ficam em “Relatório”, na aba “Cancelamentos”.",
          "Vendas canceladas inteiras hoje, com o valor e quem cancelou. Elas não entram na aba “Cancelamentos”: quem cancelou e quem autorizou ficam em “Relatório”, na aba “Histórico de ações”.",
          "O certificado digital da nota fiscal, quando faltam 30 dias ou menos para vencer, ou quando já venceu.",
          "Produtos com custo acima do limite, calculado pela ficha técnica. Toque no aviso para ver a lista, com o preço de hoje, o custo e quanto cobrar em cada um.",
          "Quando está tudo certo, aparece “Nada pedindo atenção agora.”",
        ],
      },
      {
        titulo: "Acertar o preço de um produto com custo alto",
        passos: [
          "Toque no aviso dos produtos com custo acima do limite.",
          "No produto, toque em “Mudar preço”. O preço sugerido já vem escrito, e você pode digitar outro.",
          "Confira o preço de antes e o novo e confirme. Um produto de cada vez.",
        ],
        dica: "Quem muda o preço é a gerência com a permissão Cadastro de produtos. Se aparecer “Não deu para confirmar se o preço mudou”, confira a internet e toque de novo.",
      },
      {
        titulo: "Mudar o limite de custo",
        passos: [
          "Toque no aviso dos produtos com custo acima do limite.",
          "Na janela que abre, toque em “Mudar o custo máximo”.",
          "Digite um número entre 1 e 99, que é a porcentagem do preço, e toque em “Salvar”.",
        ],
        dica: "Só o Administrador muda o custo máximo.",
      },
    ],
  },
  {
    id: "relatorios-falta-configurar",
    area: "relatorios",
    titulo: "Seguir os Primeiros passos e resolver o que falta configurar",
    resumo: "O estabelecimento novo segue os Primeiros passos até a primeira venda. Depois dela, o quadro Falta configurar lista o que ainda precisa ser preenchido e leva à tela que resolve cada item.",
    modulo: null,
    tela: PAINEL,
    secoes: [
      {
        titulo: "Estabelecimento novo: os Primeiros passos",
        passos: [
          "Enquanto o estabelecimento não fez nenhuma venda, o “Painel” mostra, logo abaixo do título, o quadro “Primeiros passos”, com quantos passos já foram feitos.",
          "São quatro passos: “Cadastrar o cardápio”, “Dizer como é o atendimento”, “Cadastrar a equipe” e “Abrir o caixa e fazer a primeira venda”. O passo da vez fica em destaque, com o botão que resolve.",
          "O atendimento se escolhe ali mesmo, em “Salão, com mesa” ou “Balcão, sem mesa”. Quem trabalha sem equipe toca em “Pular”.",
          "Cada passo se marca sozinho quando fica pronto. Para o quadro ocupar menos espaço, toque em “Recolher”: ele vira uma linha com o próximo passo.",
          "Na “Frente de Caixa”, com o caixa fechado, o mesmo quadro aparece no lugar da tela de vender, com o botão “Abrir caixa”. A exceção é quando o próximo passo ainda é “Cadastrar o cardápio” e não há comanda aberta: aí o quadro não oferece “Abrir caixa”, e o caminho é cadastrar o cardápio primeiro.",
          "Com o caixa aberto, o quadro abre por um botão no alto da “Frente de Caixa”, que mostra o progresso.",
          "Na primeira venda aparece “Parabéns pela primeira venda!”, e o quadro some.",
        ],
        dica: "Só o Gerente e o Administrador veem os Primeiros passos. Enquanto eles estão na tela, o que falta configurar espera a primeira venda, e o próprio quadro diz o que ficou para depois.",
      },
      {
        titulo: "Depois da primeira venda: Falta configurar",
        passos: [
          "No “Painel”, logo abaixo do título, aparece o quadro “Falta configurar”, com a quantidade de itens pendentes.",
          "Na “Frente de Caixa”, o mesmo quadro abre por um botão no alto da tela, que mostra quantas configurações estão pendentes.",
          "Sem nada pendente, o quadro some. Tela limpa quer dizer que está tudo configurado.",
        ],
        dica: "Só o Gerente e o Administrador veem o quadro.",
      },
      {
        titulo: "Resolver um item",
        passos: [
          "Cada item diz o assunto, o que fazer e por quê, por exemplo “Informar a Inscrição Estadual” ou “Enviar o certificado digital”.",
          "Toque no item. O sistema abre a tela certa para resolver.",
          "Depois de resolvido, o item sai da lista sozinho.",
        ],
      },
    ],
  },
  {
    id: "relatorios-abrir-o-relatorio",
    area: "relatorios",
    titulo: "Abrir o Relatório, escolher o período e exportar",
    resumo: "O Relatório mostra o movimento do estabelecimento em abas, no período que você escolher, e salva em PDF ou planilha do Excel.",
    modulo: "relatorios",
    tela: RELATORIO,
    secoes: [
      {
        titulo: "Abrir o Relatório",
        passos: [
          "No menu da lateral esquerda do computador, toque em “Relatório”.",
          "O Relatório abre para quem tem a permissão de Relatórios, que de fábrica é do Gerente e do Administrador.",
          "O Caixa vê o item com um cadeado. Ao tocar, abre a janela “Acesso Restrito”: um gerente ou administrador com a permissão “Relatórios” digita o usuário e a senha dele e toca em “Acessar Relatório”.",
          "Com a senha certa, o Relatório abre para o Caixa só até ele sair da tela. Para ver de novo, pede a senha de novo. Quem liberou fica anotado no “Histórico de ações”.",
          "A senha certa de quem não tem a permissão “Relatórios” não abre: a janela avisa “Esta pessoa não tem a permissão Relatórios”. Peça a senha a quem tem, ou peça ao Administrador para ligar a permissão.",
          "A senha é sempre de outra pessoa. O Gerente que teve “Relatórios” desligado também vê o cadeado, e não abre o Relatório com a própria senha: a janela já diz que outro gerente ou o administrador, com a permissão Relatórios, digita a senha. Quem digita o próprio usuário, seja o Caixa ou o Gerente, lê “Este é o seu usuário”, e nada abre.",
        ],
        dica: "Aberto pelo cadeado, o Relatório mostra ao Caixa as abas que ele vê com a permissão: “Desempenho”, “Histórico de ações” e “Acessos” continuam fechadas para ele.",
      },
      {
        titulo: "Abrir sem pedir a senha",
        passos: [
          "Para o Caixa abrir sem pedir senha, o Administrador liga “Relatórios” para o cargo inteiro em “Permissões por cargo”, ou só para uma pessoa em “Acesso deste funcionário”. As duas ficam em “Configurações”, aba “Usuários”.",
          "Antes de ligar, saiba o que a permissão “Relatórios” abre: no Relatório, todas as vendas, os cancelamentos e os fechamentos de caixa; o “Painel”, com o faturamento; a tela “Notas Emitidas”; e, no celular, o cartão “Relatórios” da aba “Mais”. Se a ideia é liberar um funcionário só, prefira “Acesso deste funcionário” ao cargo inteiro.",
        ],
      },
      {
        titulo: "Escolher o período",
        passos: [
          "No alto da tela, escolha “Hoje”, “7 dias”, “30 dias”, “Tudo” ou “Período”.",
          "Em “Período”, escolha a data inicial e a data final nos dois campos de data.",
          "“Tudo” e “Período” mostram as vendas dos últimos 90 dias.",
        ],
      },
      {
        titulo: "As abas",
        passos: [
          "“Vendas”: cada venda, com filtros, busca por comanda e reimpressão do comprovante.",
          "“Delivery”: o delivery comparado com a frente de caixa.",
          "“Desempenho”: faturamento, ticket médio, vendas por dia e margem dos produtos. Só para gerente e administrador.",
          "“Cancelamentos”: itens e comandas cancelados, com o motivo e quem cancelou.",
          "“Fechamentos”: cada fechamento de caixa, com o que foi conferido e a diferença.",
          "“Histórico de ações”: o que cada pessoa fez no sistema. Só para gerente e administrador.",
          "“Acessos”: a lista de usuários com o login de cada um. Só para o administrador.",
          "“Gestão”: o faturamento de cada operador, comparado com o período anterior. Só para o administrador.",
        ],
      },
      {
        titulo: "Exportar",
        passos: [
          "Nas abas que têm os botões “PDF” e “Excel”, toque num deles para salvar o que está na tela, no período escolhido.",
          "Na planilha do Excel, os valores em reais saem como número, prontos para somar, e a planilha de vendas termina com a linha do total.",
          "Em “Vendas”, no “Detalhado”, cada venda traz também a taxa de entrega ou de serviço e o desconto ou acréscimo numa linha própria, e a coluna com o total da venda. A soma bate com o “Total Arrecadado” da tela.",
        ],
        dica: "Na aba “Cancelamentos”, os botões ficam desligados enquanto a lista carrega, para o arquivo não sair incompleto.",
      },
    ],
  },
  {
    id: "relatorios-conferir-as-vendas",
    area: "relatorios",
    titulo: "Conferir as vendas e reimprimir um comprovante",
    resumo: "Na aba Vendas você vê cada venda do período, filtra por origem e forma de pagamento, procura uma comanda e reimprime o comprovante.",
    modulo: "relatorios",
    tela: RELATORIO,
    secoes: [
      {
        titulo: "Os números do período",
        passos: [
          "Abra “Relatório” na aba “Vendas”.",
          "No alto ficam o “Total Arrecadado”, as “Vendas Realizadas”, o “Ticket Médio” e o “Método Mais Usado”.",
        ],
      },
      {
        titulo: "Ver do seu jeito",
        passos: [
          "Escolha “Resumido” para uma linha por venda, “Detalhado” para ver os itens de cada comanda, ou “Por dia” para o total de cada dia.",
          "Em “Por dia”, a coluna “Outras formas” soma o que não é dinheiro, crédito, débito nem Pix, como voucher, fiado e as formas que o estabelecimento criou. Ela só aparece quando há valor.",
          "Filtre pela origem da venda: “Tudo”, “Frente de caixa” ou “Delivery”.",
          "Filtre pela forma de pagamento, ou deixe em “Todos”.",
          "Para achar uma venda, digite o número da comanda no campo de busca.",
        ],
        dica: "“Por dia” não combina com “Hoje”: ao escolher, o período passa sozinho para “7 dias”.",
      },
      {
        titulo: "Reimprimir o comprovante",
        passos: [
          "Em “Resumido”, toque no ícone de impressora na linha da venda.",
          "Em “Detalhado”, o botão aparece escrito: “Reimprimir comprovante”.",
          "O comprovante de pagamento sai de novo na impressora.",
        ],
      },
    ],
  },
  {
    id: "relatorios-desempenho",
    area: "relatorios",
    titulo: "Comparar o desempenho entre períodos",
    resumo: "A aba Desempenho mostra faturamento, ticket médio, vendas por dia, formas de pagamento e margem dos produtos, e compara com outro período.",
    modulo: "relatorios",
    tela: RELATORIO,
    secoes: [
      {
        titulo: "Escolher o período",
        passos: [
          "Abra “Relatório” e toque na aba “Desempenho”.",
          "A aba tem a própria escolha de período: “Hoje”, “7 dias”, “30 dias” ou “Período”, com as duas datas.",
        ],
        dica: "A aba é só do Gerente e do Administrador. Os outros cargos veem o aviso de acesso restrito.",
      },
      {
        titulo: "Comparar com outro período",
        passos: [
          "Marque “Comparar com”.",
          "Toque no botão que aparece ao lado e escolha contra o que comparar: “Ontem”, “7 dias”, “30 dias” ou “Período”.",
          "Cada número passa a mostrar quanto subiu ou caiu.",
        ],
      },
      {
        titulo: "O que a aba mostra",
        passos: [
          "“Vendas por dia”, “Faturamento por forma de pagamento” e “Produtos mais vendidos”.",
          "Na lista de produtos, a coluna “Margem” usa o custo da ficha técnica de cada produto.",
        ],
      },
    ],
  },
  {
    id: "relatorios-cancelamentos-e-fechamentos",
    area: "relatorios",
    titulo: "Conferir cancelamentos e fechamentos de caixa",
    resumo: "As abas Cancelamentos e Fechamentos mostram o que foi cancelado, por quem e por quê, e como fechou cada caixa.",
    modulo: "relatorios",
    tela: RELATORIO,
    secoes: [
      {
        titulo: "Cancelamentos",
        passos: [
          "Abra “Relatório” e toque em “Cancelamentos”.",
          "No alto aparecem os “Itens Cancelados”, o “Valor Perdido” e o “Motivo Mais Comum”.",
          "A lista mostra cada item cancelado, com o produto, o valor, o motivo, quem cancelou e a hora.",
        ],
      },
      {
        titulo: "Fechamentos",
        passos: [
          "Toque em “Fechamentos”. Cada linha é um fechamento de caixa, com o “Fundo de Caixa”, o “Total Vendas”, o valor “Conferido” e a “Diferença”.",
          "Diferença em vermelho quer dizer que faltou dinheiro na conferência.",
          "Toque numa linha para ver o fechamento por forma de pagamento, com o “Total Esperado em Caixa” e o “Total Conferido”.",
        ],
      },
    ],
  },
  {
    id: "relatorios-historico-e-acessos",
    area: "relatorios",
    titulo: "Ver o histórico de ações e os acessos da equipe",
    resumo: "O Histórico de ações mostra o que cada pessoa fez no sistema, e Acessos lista para o Administrador os usuários com o login de cada um.",
    modulo: "relatorios",
    tela: RELATORIO,
    secoes: [
      {
        titulo: "Histórico de ações",
        passos: [
          "Abra “Relatório” e toque em “Histórico de ações”.",
          "Filtre por “Todos”, “Vendas”, “Caixa” ou “Delivery”. O filtro “Delivery” mostra as trocas de etapa dos pedidos do delivery, com o número do pedido e as duas etapas. O filtro “Auth” mostra as entradas no sistema.",
          "Toque em “Atualizar” para buscar as ações mais recentes.",
        ],
        dica: "Só o Gerente e o Administrador veem esta aba.",
      },
      {
        titulo: "Acessos",
        passos: [
          "Toque em “Acessos”. A lista mostra o nome, o login e o cargo de cada usuário.",
          "A senha não aparece aqui. Para trocar a senha de alguém, vá em “Configurações”, aba “Usuários”.",
          "Toque em “PDF” para guardar a lista.",
        ],
        dica: "Só o Administrador vê esta aba. Para os outros, ela diz “Acesso restrito a administradores”. É informação da equipe, não compartilhe.",
      },
    ],
  },
  {
    id: "relatorios-delivery-e-frente-de-caixa",
    area: "relatorios",
    titulo: "Comparar o delivery com a frente de caixa",
    resumo: "A aba Delivery do Relatório mostra a operação do delivery e compara com as vendas do salão no mesmo período.",
    modulo: "relatorios",
    tela: RELATORIO,
    secoes: [
      {
        titulo: "Ver a comparação",
        passos: [
          "Abra “Relatório” e toque na aba “Delivery”.",
          "O quadro “Delivery x Frente de caixa” mostra quanto cada lado vendeu.",
          "Em “Operação do delivery” ficam os pedidos entregues, em andamento e cancelados, as taxas de entrega e o tempo até entregar.",
          "O pedido entregue cuja venda foi cancelada no caixa não entra em nenhuma conta da aba. Ele aparece numa linha embaixo da “Operação do delivery”, que começa com “Fora destas contas”, com a quantidade e o valor.",
          "Mais abaixo ficam “Bairros que mais pedem” e “Como o delivery paga”.",
        ],
        dica: "O período é o do alto da tela, o mesmo das outras abas. Até os números do delivery chegarem, o “PDF” e o “Excel” ficam desligados, com o motivo ao lado. Se a aba avisar que não foi possível carregar, toque em “Tentar de novo”.",
      },
    ],
  },
];
