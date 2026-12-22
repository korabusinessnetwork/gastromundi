/**
 * Manuais da área "Jarvas" (rodada 228).
 *
 * Cada nome entre aspas curvas é o texto da tela, conferido no código pelo
 * teste conteudoParte2.test.js. Telas e regras lidas: JarvasPanel,
 * ConversaDoJarvas, MenuDePerguntas, FalaDoJarvas, TutoriaisDoJarvas,
 * conversaDoPainel (frases da confirmação e do limite), catalogoPerguntas
 * (assuntos, perguntas prontas e botões de destino), acessoAoJarvas (quem vê)
 * e useConversaDoJarvas (Como usar mora na aba Tutoriais).
 *
 * O cadastro do cardápio pelo PDF só é citado aqui: o artigo dele é da área
 * Cardápio (rodada 227).
 *
 * Ajuste 2 da revisão: a resposta direta ao texto digitado e o "Não era isso?"
 * estão desligados (RESPOSTA_DIRETA_LIGADA = false em saidaDaPergunta.js); o
 * texto digitado mostra o "Você quis dizer" com as perguntas prontas parecidas.
 */

export const MANUAIS = [
  {
    id: "jarvas-ver-os-avisos",
    area: "jarvas",
    titulo: "Ver os avisos do Jarvas",
    resumo: "O Jarvas acompanha o estabelecimento e avisa quando algo merece atenção, com um atalho para a tela que resolve.",
    modulo: "jarvas",
    tela: null,
    secoes: [
      {
        titulo: "Abrir o painel do Jarvas",
        passos: [
          "No computador, toque no botão redondo do Jarvas, no canto de baixo, à direita da tela. O número em cima dele é a quantidade de avisos ainda não lidos.",
          "O painel abre na aba “Avisos”.",
        ],
        dica: "O Jarvas aparece para o Gerente e o Administrador com a permissão “Jarvas, o assistente”, no plano que inclui o Jarvas. Ele fica só no computador.",
      },
      {
        titulo: "Cada aviso",
        passos: [
          "O selo diz o tipo do aviso: “Insight”, “Alerta” ou “Sugestão”. A cor mostra a gravidade.",
          "Quando o aviso tem um atalho, toque no botão dele para ir direto à tela certa.",
          "Toque no visto para “Marcar como lido”, ou na lixeira para “Descartar”.",
          "Sem nada pendente, aparece “Tudo em ordem por aqui.”",
        ],
      },
      {
        titulo: "Cadastrar o cardápio pelo PDF",
        passos: [
          "Quem pode cadastrar produtos vê, no painel do Jarvas, o botão “Cadastrar o cardápio pelo PDF”.",
          "O passo a passo desse cadastro está nos manuais de Cardápio.",
        ],
      },
    ],
  },
  {
    id: "jarvas-perguntas-prontas",
    area: "jarvas",
    titulo: "Perguntar ao Jarvas com as perguntas prontas",
    resumo: "As perguntas prontas respondem na hora sobre vendas, caixa, estoque e contas, com os números reais do estabelecimento. São de graça e não têm limite.",
    modulo: "jarvas",
    tela: null,
    secoes: [
      {
        titulo: "Fazer uma pergunta pronta",
        passos: [
          "Abra o painel do Jarvas e toque na aba “Perguntar ao Jarvas”.",
          "Escolha o assunto: “Vendas”, “Caixa”, “Estoque” ou “Contas”.",
          "Quando a pergunta depende de período, escolha o período nos botões logo abaixo dos assuntos.",
          "Toque na pergunta, por exemplo “O caixa está aberto?” ou “Tenho conta vencida?”.",
          "A resposta aparece na conversa. Quando há uma tela para ver mais, vem um botão, como “Ver no Painel”.",
        ],
        dica: "Só aparecem as perguntas das telas que você pode abrir.",
      },
    ],
  },
  {
    id: "jarvas-escrever-a-pergunta",
    area: "jarvas",
    titulo: "Escrever a sua pergunta para o Jarvas",
    resumo: "Você pode escrever a pergunta com suas palavras. O Jarvas mostra as perguntas prontas parecidas para você escolher e só usa uma pergunta livre do dia se você confirmar.",
    modulo: "jarvas",
    tela: null,
    secoes: [
      {
        titulo: "Escrever",
        passos: [
          "Na aba “Perguntar ao Jarvas”, escreva no campo “Escreva a sua pergunta…” e toque na seta de enviar, ou aperte Enter.",
          "O Jarvas procura nas perguntas prontas e mostra “Você quis dizer:” com até três perguntas parecidas com a sua.",
          "Toque na certa e a resposta vem na hora, de graça. Se nenhuma serve, toque em “Nenhuma destas, perguntar ao Jarvas”.",
          "Se nenhuma pergunta pronta parece com a sua, o Jarvas já oferece a pergunta livre, explicada abaixo. Se a pergunta parece ser de outro assunto, ele avisa que só ajuda com o estabelecimento e mostra “Era sobre o seu negócio? Perguntar ao Jarvas”.",
        ],
        dica: "A resposta direta ao texto digitado ainda não está ligada: mesmo quando o Jarvas acha a pergunta certa, ele mostra as opções para você tocar.",
      },
      {
        titulo: "Usar uma pergunta livre",
        passos: [
          "Quando nenhuma pergunta pronta serve, o Jarvas pergunta se pode usar uma pergunta livre e diz quantas restam hoje.",
          "Toque em “Sim, perguntar” para enviar, ou em “Agora não” para não gastar.",
          "Enquanto ele pensa, aparece “Jarvas está analisando…”.",
        ],
        dica: "A quantidade de perguntas livres por dia depende do plano. Quando acabam, as perguntas prontas continuam liberadas, e no dia seguinte libera de novo.",
      },
      {
        titulo: "O que o Jarvas responde",
        passos: [
          "Só assuntos do estabelecimento e do sistema: vendas, caixa, estoque, cardápio, equipe e o uso das telas.",
          "Os números vêm dos dados reais do estabelecimento. O Jarvas não faz nada sozinho: ele mostra e você decide.",
        ],
      },
    ],
  },
  {
    id: "jarvas-tutoriais",
    area: "jarvas",
    titulo: "Ver o passo a passo das telas na aba Tutoriais",
    resumo: "A aba Tutoriais do Jarvas explica as tarefas principais do sistema, como abrir o caixa e dar desconto, sem gastar pergunta.",
    modulo: "jarvas",
    tela: null,
    secoes: [
      {
        titulo: "Usar os tutoriais",
        passos: [
          "Abra o painel do Jarvas e toque na aba “Tutoriais”.",
          "Toque num assunto, como “Como abro o caixa?”. A explicação abre logo abaixo.",
          "Toque de novo no assunto para fechar.",
        ],
        dica: "Os tutoriais não gastam pergunta livre. Aparecem só os das telas que você pode abrir.",
      },
    ],
  },
];
