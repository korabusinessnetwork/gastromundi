// Manuais da cozinha (rodada 227). Cada nome entre aspas curvas é o texto fixo
// da tela, igual ao código; conteudoParte1.test.js confere que ele existe.

export const MANUAIS = [
  {
    id: "cozinha-painel-de-producao",
    area: "cozinha",
    titulo: "Usar o painel de produção da cozinha",
    resumo: "Como a cozinha acompanha os pedidos lançados, marca o começo do preparo, avisa quando está pronto e tira da venda o prato que acabou.",
    modulo: "cozinha",
    tela: { rotulo: "Cozinha", rota: "/app/cozinha" },
    secoes: [
      {
        titulo: "Abrir o painel",
        passos: [
          "No computador, a tela “Cozinha” não fica no menu ao lado. Abra pelo atalho da tela neste manual.",
          "No celular, toque em “Mais” e depois em “Cozinha”.",
          "A tela se atualiza sozinha: todo pedido lançado no caixa ou no celular do garçom aparece na hora.",
        ],
        dica: "O painel abre para quem tem a permissão da cozinha, que todo cargo tem por padrão.",
      },
      {
        titulo: "Preparar os pedidos",
        passos: [
          "Os pedidos ficam em três colunas: “Aguardando”, “Em Preparo” e “Pronto”, do mais antigo para o mais novo.",
          "Cada cartão mostra a comanda, a mesa, há quanto tempo está na etapa e os itens com as observações.",
          "Ao começar um pedido, toque em “Iniciar Preparo”. Ele passa para “Em Preparo”.",
          "Quando terminar, toque em “Marcar Pronto”. Ele passa para “Pronto”.",
          "O pedido sai do painel quando a comanda é fechada no caixa.",
        ],
        dica: "Pedido parado há mais de 15 minutos na mesma etapa ganha um sinal de atraso no cartão.",
      },
      {
        titulo: "Avisar que um prato acabou",
        passos: [
          "Toque no item do pedido. A ponta de cada item mostra “Acabou?”, para lembrar que dá para tocar.",
          "Na janela, escolha “Acabou, só hoje”, que volta sozinho amanhã, ou “Acabou, até eu avisar”, que só volta quando alguém tocar em “Voltou”.",
          "O prato sai na hora do caixa, do celular do garçom e do cardápio online. O combo que leva o prato também para de vender.",
          "No combo e no item com escolha, a janela pergunta primeiro “O que acabou?”. Toque na parte que acabou, e o resto continua à venda.",
          "O item avisado passa a mostrar “Acabou” na ponta, e um recado no alto confirma que o prato saiu da venda.",
        ],
        dica: "O aviso precisa de internet para chegar às outras telas. Sem conexão, a janela diz que não deu e você toca de novo.",
      },
      {
        titulo: "Ver o que está fora e avisar que voltou",
        passos: [
          "A faixa “Acabou hoje”, no alto do painel, lista tudo que está fora da venda, com quem avisou, a hora e até quando.",
          "Quando o prato voltar, toque em “Voltou” na faixa. Ele volta para a venda na hora.",
          "Tocar de novo num item que já acabou mostra quem avisou e o “Voltou”. No aviso de só hoje, aparece também “Deixar fora até eu avisar”, para ele não voltar sozinho amanhã.",
        ],
        dica: "Avisar que acabou e que voltou é de quem tem a permissão Cozinha. Para tirar um prato do cardápio por muito tempo, o caminho é desabilitar no Cadastro Produtos.",
      },
      {
        titulo: "Imprimir a via de produção",
        passos: [
          "Toque no ícone da impressora no alto do cartão, “Imprimir via de produção”, para sair o papel do pedido.",
          "Se uma ação não der certo, a tela mostra a mensagem no alto. Toque de novo no botão.",
        ],
      },
      {
        titulo: "No celular",
        passos: [
          "As etapas se chamam “Fila”, “Em preparo” e “Prontos”, e os botões são “Começar preparo” e “Marcar pronto”.",
          "O aviso de que acabou funciona igual: toque no item, escolha na janela, e a faixa “Acabou hoje” aparece no alto da lista.",
        ],
      },
    ],
  },
];
