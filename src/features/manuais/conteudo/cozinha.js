// Manuais da cozinha (rodada 227). Cada nome entre aspas curvas é o texto fixo
// da tela, igual ao código; conteudoParte1.test.js confere que ele existe.

export const MANUAIS = [
  {
    id: "cozinha-painel-de-producao",
    area: "cozinha",
    titulo: "Usar o painel de produção da cozinha",
    resumo: "Como a cozinha acompanha os pedidos lançados, marca o começo do preparo e avisa quando está pronto.",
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
        ],
      },
    ],
  },
];
