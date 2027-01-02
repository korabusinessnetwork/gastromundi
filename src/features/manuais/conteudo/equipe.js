/**
 * Manuais da área "Equipe e permissões" (rodada 228).
 *
 * Cada nome entre aspas curvas é o texto da tela, conferido no código pelo
 * teste conteudoParte2.test.js. Telas e regras lidas: UsuariosTab e o apoio
 * das Configurações (cargos e matriz), os acessos de fábrica de cada cargo
 * (constants/roles), GeralTab (limite de retirada), ModalSenhaRelatorio e o
 * menu lateral (useSidebar, ModalUpgradePlano).
 *
 * Rodada 280 (TD068): a tela passou a seguir o servidor. Só o Administrador vê
 * os botões de criar, editar e excluir usuário; o cadeado do Relatório abre a
 * tela para o Caixa, com a senha de um gerente ou administrador, só naquela
 * visita; e o Gerente chega ao Financeiro, às Notas Emitidas e aos Manuais pelo
 * menu Gestão.
 *
 * Rodada 318 (TD081): o Cadastro de produtos não é mais oferecido ao Caixa nem ao
 * Garçom, porque o banco só aceita o Gerente e o Administrador mudando o cardápio.
 *
 * Rodada 319 (TD113): o mesmo com o resto do que não funcionava para o cargo. O
 * Financeiro, as Configurações e o Jarvas são só da gerência; a Frente de Caixa, o
 * Estoque e os Relatórios, do Caixa para cima. "Transferir comandas" saiu: não mudava
 * nada, e transferir itens vem com a Frente de Caixa.
 *
 * Rodada 341: os Manuais abrem para toda a equipe, no pé do menu do computador e no
 * "Mais" do celular, e cada cargo lê os dele (regras/cargosDoManual.js). Rodada 347: no celular, também no aviso Caixa fechado.
 */

const CONFIGURACOES = { rotulo: "Configurações", rota: "/app/configuracoes" };

export const MANUAIS = [
  {
    id: "equipe-criar-usuario",
    area: "equipe",
    titulo: "Criar um usuário para um funcionário",
    resumo: "Cada pessoa da equipe entra com o próprio login e senha, e o cargo decide o que ela vê no sistema.",
    modulo: null,
    tela: CONFIGURACOES,
    secoes: [
      {
        titulo: "Onde fica",
        passos: [
          "No computador, toque em “Configurações”, no pé do menu da lateral esquerda, e abra a aba “Usuários”.",
        ],
        dica: "Criar usuário, trocar senha e excluir é do Administrador. De fábrica, a tela de Configurações também só abre para ele, e só o Gerente pode ganhar esse acesso. O Gerente que abre a aba vê, no lugar do “Novo Usuário”, o aviso “Só o administrador cria, edita e exclui usuários.”",
      },
      {
        titulo: "Criar o usuário",
        passos: [
          "Toque em “Novo Usuário”.",
          "Preencha o “Nome completo”.",
          "Em “Usuário (login)”, escreva o nome de entrada, com letras sem acento, números, ponto, hífen ou sublinhado, sem espaço.",
          "Escolha o “Cargo”: “Administrador”, “Gerente”, “Caixa” ou “Garçom”.",
          "Crie a senha inicial em “Senha” e repita em “Confirmar Senha”.",
          "Toque em “Criar Usuário”.",
        ],
        dica: "Passe o login e a senha para o funcionário. Ele entra com eles na tela de login, no computador ou no celular. O login não muda depois de criado: em “Editar” ele aparece só para leitura. Para outro login, crie outro usuário.",
      },
      {
        titulo: "Excluir um usuário",
        passos: [
          "Na linha do usuário, toque em “Excluir”.",
          "A janela “Excluir usuário?” avisa que não dá para desfazer. Confirme em “Sim, excluir”.",
          "Ninguém exclui o próprio usuário: o botão não aparece na sua linha.",
        ],
      },
    ],
  },
  {
    id: "equipe-o-que-cada-cargo-ve",
    area: "equipe",
    titulo: "O que cada cargo vê no sistema",
    resumo: "O cargo define o que a pessoa acessa. Estes são os acessos de fábrica, que o administrador pode mudar para o estabelecimento.",
    modulo: null,
    tela: CONFIGURACOES,
    secoes: [
      {
        titulo: "Garçom",
        passos: [
          "Tira pedidos pelo celular, onde vê o preço de cada produto na aba “Pedido”, e vê a cozinha.",
          "Muda a mesa e o apelido da comanda pelo celular, sem senha. Para transferir ou excluir item, precisa da senha de um gerente ou administrador.",
          "Mudar preço e cardápio é do Gerente e do Administrador.",
          "De fábrica não abre os “Clientes”, e o Administrador pode liberar.",
          "Trabalha pelo celular. “Frente de Caixa”, “Estoque”, “Relatórios”, “Cadastro de produtos”, “Financeiro”, “Configurações” e “Jarvas, o assistente” não têm como ser ligados para ele. Se a pessoa precisa de um deles, mude o cargo dela.",
        ],
      },
      {
        titulo: "Caixa",
        passos: [
          "Opera a “Frente de Caixa”: abre comandas, lança pedidos e recebe os pagamentos.",
          "Também tira pedidos pelo celular, transfere comandas, vê a cozinha e os clientes, mas não o fiado deles, que só a gerência vê.",
          "Vê o preço de cada produto na “Frente de Caixa” e no celular. Mudar preço e cardápio é do Gerente e do Administrador.",
          "De fábrica, o “Relatório” aparece no menu com um cadeado. Para uma consulta, um gerente ou administrador com a permissão “Relatórios” digita o usuário e a senha dele na janela “Acesso Restrito” e toca em “Acessar Relatório”. O Relatório abre só até o Caixa sair dele; para ver de novo, pede a senha de novo.",
          "Para liberar de vez, o Administrador liga “Relatórios” para o cargo em “Permissões por cargo”, ou só para a pessoa em “Acesso deste funcionário”.",
          "A permissão “Relatórios” abre, além do Relatório com todas as vendas, os cancelamentos e os fechamentos de caixa, o “Painel”, com o faturamento, a tela “Notas Emitidas” e, no celular, o cartão “Relatórios” da aba “Mais”. Para liberar um funcionário só, prefira “Acesso deste funcionário” ao cargo inteiro.",
          "“Estoque” também pode ser ligado para o cargo ou só para a pessoa.",
          "“Cadastro de produtos”, “Financeiro”, “Configurações” e “Jarvas, o assistente” são da gerência e não têm como ser ligados para ele. Se a pessoa precisa de um deles, mude o cargo dela para Gerente.",
        ],
      },
      {
        titulo: "Gerente",
        passos: [
          "Tudo o que o caixa faz, mais o Painel e os relatórios, o cadastro de produtos, o estoque, o financeiro e o Jarvas.",
          "Autoriza com a própria senha o que pede gerente: desconto, cancelamento, retirada acima do limite e entrada de estoque.",
          "De fábrica, não abre as “Configurações”. No menu “Gestão”, vê só “Financeiro”, “Notas Emitidas” e “Manuais”.",
          "Não cria, não edita e não exclui usuários: isso é do Administrador.",
        ],
      },
      {
        titulo: "Administrador",
        passos: [
          "Acesso total, inclusive “Configurações” e “Gestão”.",
          "Ninguém tira “Configurações” de um administrador: nem a tabela “Permissões por cargo” nem o quadro “Acesso deste funcionário”, onde esse acesso aparece ligado e travado.",
          "É quem muda as permissões dos cargos, a identidade do estabelecimento, a impressão e os meios de pagamento.",
        ],
        dica: "Algumas telas também dependem do plano. Tela fora do plano aparece no menu com um ícone de brilho e, ao tocar, explica como habilitar.",
      },
      {
        titulo: "Os manuais de cada cargo",
        passos: [
          "Cada pessoa abre os manuais em “Manuais”, no pé do menu do computador. No celular, eles ficam na aba “Mais”, no cartão “Manuais”, e também no aviso “Caixa fechado”.",
          "O Garçom lê só os do Garçom, e o Caixa lê só os do Caixa. O que é mesmo dos dois, como o painel da cozinha, aparece para os dois.",
          "O Gerente lê os dele, os do Caixa e os do Garçom. O Administrador lê todos.",
          "O manual de uma tela que está desligada para o Caixa ou para o Garçom também não aparece para ele. Quando o Administrador liga o acesso, o manual aparece junto.",
        ],
      },
      {
        titulo: "Quando o cargo muda com o sistema aberto",
        passos: [
          "A mudança de cargo ou de acesso feita pelo Administrador chega a quem está com o sistema aberto em outro aparelho na renovação do login, que acontece sozinha de hora em hora, ou quando o sistema recusa uma gravação em Usuários ou no Cadastro de Produtos.",
          "Nessa hora o menu passa a ser o do cargo novo. Quem estava numa tela que saiu do menu vai para a primeira tela que o cargo abre, e um aviso no alto diz o nome do cargo novo e que algumas telas saíram do menu.",
          "Toque em “Entendi” para tirar o aviso.",
          "Quem foi desligado volta para a tela de entrada, com o aviso de que o acesso a este estabelecimento foi desligado.",
        ],
        dica: "Quando o Administrador muda só os acessos de alguém, sem mudar o cargo, o aviso diz que o administrador mudou o acesso.",
      },
      {
        titulo: "Onde conferir",
        passos: [
          "Em “Configurações”, aba “Usuários”, o quadro “Guia de Cargos e Permissões” resume cada cargo.",
          "Logo abaixo, a tabela “Permissões por cargo” mostra o que cada cargo acessa neste estabelecimento.",
        ],
      },
    ],
  },
  {
    id: "equipe-permissoes-por-cargo",
    area: "equipe",
    titulo: "Mudar o que um cargo acessa",
    resumo: "Na tabela Permissões por cargo o administrador liga e desliga cada acesso para todos os funcionários de um cargo de uma vez.",
    modulo: null,
    tela: CONFIGURACOES,
    secoes: [
      {
        titulo: "Mudar um acesso do cargo",
        passos: [
          "Abra “Configurações”, aba “Usuários”, e desça até “Permissões por cargo”.",
          "Cada linha é um acesso, como “Frente de Caixa (PDV)”, “Relatórios” ou “Financeiro”, e cada coluna é um cargo.",
          "Toque no quadrinho do cargo para dar ou tirar o acesso. A mudança é salva na hora e vale para todos do cargo.",
          "Onde não há quadrinho, o acesso não serve àquele cargo. A linha diz para quem ele vale.",
          "Em “Cadastro de produtos”, “Financeiro”, “Configurações” e “Jarvas, o assistente”, só têm quadrinho o Gerente e o Administrador. O Caixa e o Garçom não têm, porque quem cuida disso é a gerência.",
          "Em “Frente de Caixa (PDV)”, “Estoque” e “Relatórios”, só têm quadrinho o Caixa, o Gerente e o Administrador. O Garçom não tem: ele lança o pedido pelo celular.",
          "Passar itens de uma comanda para outra vem junto com a “Frente de Caixa (PDV)”. Não é um acesso à parte. O garçom faz isso pelo celular, com a senha do administrador ou do gerente.",
        ],
        dica: "Só o Administrador muda as permissões. A coluna do Administrador não muda: ele tem acesso total. Se a tela avisar que não conseguiu ler as permissões dos cargos, os quadrinhos ficam travados para não apagar o que já está salvo: recarregue a página para tentar de novo.",
      },
    ],
  },
  {
    id: "equipe-excecao-por-funcionario",
    area: "equipe",
    titulo: "Dar ou tirar um acesso de um funcionário só",
    resumo: "Quando uma pessoa precisa de um acesso diferente do resto do cargo, a exceção fica no cadastro dela.",
    modulo: null,
    tela: CONFIGURACOES,
    secoes: [
      {
        titulo: "Abrir a exceção",
        passos: [
          "Em “Configurações”, aba “Usuários”, toque em “Editar” na linha do funcionário.",
          "No quadro “Acesso deste funcionário”, toque em cada acesso para ligar ou desligar.",
          "O quadro só mostra o que funciona para o cargo da pessoa. Se ela precisa de um acesso que não aparece, mude o cargo dela.",
          "“Cadastro de produtos”, “Financeiro”, “Configurações” e “Jarvas, o assistente” só aparecem no quadro do Gerente e do Administrador. No do Caixa e no do Garçom, não.",
          "“Frente de Caixa (PDV)”, “Estoque” e “Relatórios” só aparecem no quadro do Caixa, do Gerente e do Administrador. No do Garçom, não.",
          "O quadro passa a dizer “Personalizado, difere do cargo em algumas permissões.”",
          "Toque em “Salvar Alterações”.",
        ],
        dica: "Só o Administrador mexe nas exceções. No cadastro de um administrador, “Configurações” fica sempre ligada: é por lá que ele cuida da equipe. Se o quadro avisar que não conseguiu ler as permissões dos cargos, ele fica travado para não apagar a exceção que já está salva: o nome, o cargo e a senha continuam podendo ser salvos, e para mexer nos acessos recarregue a página.",
      },
      {
        titulo: "Voltar a seguir o cargo",
        passos: [
          "No mesmo quadro, toque em “Seguir o cargo”.",
          "Toque em “Salvar Alterações”.",
        ],
      },
    ],
  },
  {
    id: "equipe-senha-de-gerente",
    area: "equipe",
    titulo: "A senha de gerente: quando o sistema pede e como trocar",
    resumo: "Algumas ações pedem a senha de um gerente ou administrador. É a mesma senha que essa pessoa usa para entrar no sistema.",
    modulo: null,
    tela: CONFIGURACOES,
    secoes: [
      {
        titulo: "Quando o sistema pede",
        passos: [
          "Para dar desconto na cobrança.",
          "Para cancelar um item lançado, uma comanda que já tem item ou uma venda já paga.",
          "Para o garçom passar itens de uma comanda para outra pelo celular.",
          "Para retirar dinheiro do caixa acima do limite de retirada sem autorização.",
          "Para registrar entrada de mercadoria no estoque.",
          "Para o Caixa abrir o Relatório pelo cadeado do menu, só naquela visita. Aqui, a senha é de quem tem a permissão “Relatórios”.",
        ],
        dica: "Quem autoriza digita a própria senha na hora. Não passe a sua senha para a equipe: cada autorização fica registrada.",
      },
      {
        titulo: "Trocar a senha de alguém",
        passos: [
          "Abra “Configurações”, aba “Usuários”, e toque em “Editar” na linha da pessoa.",
          "No quadro “Redefinir senha (deixe em branco para manter)”, escreva a senha nova em “Senha” e repita em “Confirmar Senha”.",
          "Toque em “Salvar Alterações”.",
        ],
        dica: "Só o Administrador troca a senha de alguém.",
      },
      {
        titulo: "O limite de retirada",
        passos: [
          "O valor acima do qual a retirada de dinheiro pede senha fica em “Configurações”, aba “Geral”, no quadro “Retirada sem autorização”.",
        ],
      },
    ],
  },
];
