/**
 * Manuais da área "Configurações e assinatura" (rodada 228).
 *
 * Cada nome entre aspas curvas é o texto da tela, conferido no código pelo
 * teste conteudoParte2.test.js. Telas lidas: ConfiguracoesView e as abas
 * GeralTab, IdentidadeTab, MeiosPagamentoTab, MetodoPagamentoCard,
 * CategoriasGrupoTab, MinhaAssinaturaTab, RecargaAssinatura, a Impressão
 * (ConfiguracaoImpressao, ImpressaoNoKoraPrinter, PonteLocalConfig),
 * BotaoFeedback, FeedbacksView e PainelTab do celular.
 * Ajuste 1 da revisão: o cadastro da chave Pix da main (CadastroChavePix,
 * TesteQrPix, TrocasDaChavePix) dentro de MeiosPagamentoTab.
 */

import MODULOS from "@/constants/modulos";

const CONFIGURACOES = { rotulo: "Configurações", rota: "/app/configuracoes" };

export const MANUAIS = [
  {
    id: "configuracoes-jeito-de-trabalhar",
    area: "configuracoes",
    titulo: "Ajustar o jeito de trabalhar do estabelecimento",
    resumo: "A aba Geral define se o atendimento é de salão ou de balcão, a taxa de serviço, o aviso de validade e o limite de retirada sem senha.",
    modulo: null,
    tela: CONFIGURACOES,
    secoes: [
      {
        titulo: "Abrir as Configurações",
        passos: [
          "No computador, toque em “Configurações”, no pé do menu da lateral esquerda. A aba “Geral” abre primeiro.",
        ],
        dica: "De fábrica, só o Administrador abre as Configurações. Ele pode dar esse acesso ao Gerente, e a mais ninguém.",
      },
      {
        titulo: "Como é o atendimento",
        passos: [
          "Em “Como é o atendimento”, escolha “Salão, com mesa” ou “Balcão, sem mesa”.",
          "No salão, a comanda pede a mesa e o botão em destaque na Frente de Caixa é o de lançar o pedido para a cozinha.",
          "No balcão, a mesa é opcional e o destaque é o de cobrar na hora.",
        ],
      },
      {
        titulo: "Taxa de serviço",
        passos: [
          "Ligue a chave da “Taxa de serviço” para cobrar a taxa no fechamento da comanda.",
          "Ajuste a porcentagem e toque em “Salvar”.",
        ],
      },
      {
        titulo: "Alerta de validade",
        passos: [
          "Em “Alerta de Validade”, informe com quantos dias de antecedência o caixa avisa que um produto está perto de vencer.",
          "Toque em “Salvar”.",
        ],
      },
      {
        titulo: "Retirada sem autorização",
        passos: [
          "Em “Retirada sem autorização”, informe o valor máximo que dá para tirar da gaveta sem senha. Acima dele, o sistema pede a senha de um gerente.",
          "Toque em “Salvar”.",
        ],
      },
    ],
  },
  {
    id: "configuracoes-nome-e-logo",
    area: "configuracoes",
    titulo: "Colocar o nome e o logo do estabelecimento",
    resumo: "A aba Identidade define o nome e o logo que aparecem no sistema.",
    modulo: null,
    tela: CONFIGURACOES,
    secoes: [
      {
        titulo: "Trocar o nome e o logo",
        passos: [
          "Abra “Configurações” e toque na aba “Identidade”.",
          "Em “Nome do estabelecimento”, escreva o nome como quer que apareça.",
          "Em “Logo”, toque em “Enviar logo” e escolha a imagem. Se já houver um logo, o botão é “Trocar logo”.",
          "Confira a prévia, que mostra como a marca vai aparecer, e toque em “Salvar identidade”.",
        ],
        dica: "Uma imagem PNG com fundo transparente fica melhor, e o sistema ajusta o tamanho sozinho. A aba é só do Administrador.",
      },
    ],
  },
  {
    id: "configuracoes-impressora",
    area: "configuracoes",
    titulo: "Configurar a impressora",
    resumo: "As impressoras, as áreas de impressão e o layout do papel ficam no Kora Printer, o programa do computador do caixa. A aba Impressão ajuda a instalar e a levar a configuração para ele.",
    modulo: null,
    tela: CONFIGURACOES,
    secoes: [
      {
        titulo: "Onde fica",
        passos: [
          "Abra “Configurações”, toque na aba “Impressão” e depois em “Impressoras”.",
          "A tela procura o Kora Printer neste computador e diz o que encontrou.",
        ],
        dica: "A aba é só do Administrador.",
      },
      {
        titulo: "Se o Kora Printer não está aberto",
        passos: [
          "Aparece “O Kora Printer não está aberto neste computador.”",
          "Toque em “Baixar o Kora Printer”, instale e abra o programa.",
          "Volte à tela e toque em “Procurar de novo”.",
        ],
        dica: "Sem o Kora Printer, os papéis saem pela janela de impressão do navegador. Se o botão de baixar não aparecer, peça o instalador ao suporte.",
      },
      {
        titulo: "Se ele está aberto, mas sem impressoras",
        passos: [
          "Toque em “Levar a configuração para o Kora Printer” para trazer as impressoras que o sistema já tinha.",
          "Escolha as impressoras e as áreas, como caixa, cozinha e bar, no próprio Kora Printer, pelo ícone perto do relógio do Windows.",
          "Quando está tudo certo, aparece “O Kora Printer deste computador está configurado e imprimindo.”",
        ],
      },
      {
        titulo: "Pedidos sem internet",
        passos: [
          "Na aba “Pedidos sem Internet”, ligue “Receber pedidos do celular do garçom neste computador”. Assim os celulares lançam pelo Wi-Fi quando a internet cair.",
          "Siga os passos da tela para preparar os celulares da equipe, uma vez só, com o QR code.",
        ],
      },
    ],
  },
  {
    id: "configuracoes-formas-de-pagamento",
    area: "configuracoes",
    titulo: "Escolher as formas de pagamento do caixa",
    resumo: "A aba Meios de Pagamento liga e desliga as formas que aparecem na cobrança e no fechamento de caixa, cria formas novas, como um vale, e cadastra a chave Pix que mostra o QR Code com o valor certo.",
    modulo: null,
    tela: CONFIGURACOES,
    secoes: [
      {
        titulo: "Ligar e desligar",
        passos: [
          "Abra “Configurações” e toque na aba “Meios de Pagamento”.",
          "Toque no cartão de cada forma para deixar “Ativo” ou “Desativado”.",
          "Toque em “Salvar Configurações”.",
        ],
        dica: "Precisa ficar pelo menos uma forma ativa. Só o Administrador muda as formas de pagamento. Logo depois de abrir a aba ou recarregar a página, os cartões ficam travados por um instante, com “Lendo as formas de pagamento salvas…”, até a lista chegar: assim nenhum Salvar apaga uma forma que já estava gravada. Se a leitura falhar, a tela pede para recarregar a página.",
      },
      {
        titulo: "Criar uma forma nova",
        passos: [
          "Toque em “Adicionar”, escreva o nome e toque em “Confirmar”. A forma nova já entra ativa.",
          "Para mudar o nome, toque em “Editar” no cartão dela.",
          "Para tirar, toque em “Excluir” e confirme em “Sim, excluir”. As vendas antigas continuam no relatório.",
        ],
      },
      {
        titulo: "Pix com QR Code",
        passos: [
          "No quadro “Pix com QR Code”, toque em “Cadastrar chave Pix”.",
          "Escolha o tipo da chave, cole a chave que está no aplicativo do banco, confira o “Nome de quem recebe” e escreva a “Cidade”.",
          "Com tudo preenchido, aparece um QR Code de teste. Leia com o aplicativo do banco e confira se o nome que aparece é o do estabelecimento.",
          "Toque em “Salvar chave Pix”. A partir da próxima cobrança, o caixa e o celular mostram o QR Code com o valor exato da conta.",
          "Depois de salva, a chave vira um resumo com “Testar QR Code”, “Trocar chave” e “Remover”. Logo abaixo, “Quem mexeu na chave” mostra cada mudança.",
        ],
        dica: "Enquanto a chave está sendo editada, o “Salvar Configurações” do fim da tela some: salve ou cancele a chave primeiro. Prefira a “Chave aleatória” ou o CNPJ, porque a chave fica visível para quem paga. Só o Administrador cadastra ou troca a chave.",
      },
      {
        titulo: "Pôr o QR Code do Pix na conta impressa",
        passos: [
          "No quadro “Pix com QR Code”, com a chave cadastrada, toque em “Ver como fica” para ver o papel antes de ligar.",
          "Ligue “Imprimir o QR Code do Pix na conta”. Vale na próxima conta.",
          "Antes de usar com clientes, imprima uma conta e leia o QR Code com o aplicativo do seu banco. Confira o valor e o nome de quem recebe.",
          "Na impressora térmica, o QR Code precisa do Kora Printer 1.8.0 ou mais novo. Se a tela disser que a versão é antiga, abra a janela dele no computador do caixa e toque em Procurar atualização.",
        ],
        dica: "Nasce desligado, e só o gerente e o administrador ligam. Quem confere se o dinheiro entrou continua sendo você, no aplicativo do banco. Ao trocar a chave Pix, recolha as contas que já estão nas mesas: o papel continua com a chave de antes.",
      },
      {
        titulo: "Taxas das maquininhas",
        passos: [
          "No quadro “Taxas das maquininhas”, toque em “Cadastrar taxa” na linha da forma de pagamento.",
          "Escreva quanto a maquininha desconta, em porcentagem, e em quantos dias o dinheiro cai na conta. Os dois números estão no contrato ou no aplicativo da maquininha.",
          "Na primeira taxa, escolha “Só as vendas de hoje em diante” ou “Também as vendas anteriores”, que muda o lucro que você já viu.",
          "Toque em “Salvar taxa”. O Financeiro passa a descontar a taxa do lucro. Nada muda na hora de cobrar.",
          "Quando a taxa mudar, toque em “Mudar” e escolha em “Vale a partir de” o dia em que a nova começa. As vendas de antes ficam com a taxa antiga.",
        ],
        dica: "Só o gerente e o administrador veem e mudam as taxas. Se você já lança a taxa da maquininha como despesa no Financeiro, escolha um jeito só, para ela não sair do lucro duas vezes.",
      },
      {
        titulo: "Maquininha",
        passos: [
          "No quadro “Maquininha (TEF)”, marque as formas que passam pela maquininha.",
          "Com o adicional de maquininha integrada contratado no plano, essas formas só cobram com internet, e as outras funcionam mesmo sem internet, com a venda subindo sozinha quando a conexão voltar. Sem o adicional, marcar uma forma aqui não muda nada: todas cobram mesmo sem internet.",
        ],
        dica: "Com o adicional de maquininha integrada contratado e o Pix marcado aqui, o Pix passa na maquininha, e o QR Code da chave Pix não aparece na cobrança. Sem o adicional, marcar o Pix não muda a cobrança: o QR Code continua aparecendo.",
      },
    ],
  },
  {
    id: "configuracoes-situacao-da-assinatura",
    area: "configuracoes",
    titulo: "Ver a situação da assinatura",
    resumo: "A aba Minha assinatura diz se o estabelecimento está em dia, quantos dias de uso restam, o plano contratado e os pagamentos já feitos.",
    modulo: null,
    tela: CONFIGURACOES,
    secoes: [
      {
        titulo: "Abrir",
        passos: [
          "Abra “Configurações” e toque na aba “Minha assinatura”.",
        ],
        dica: "A aba é do Gerente e do Administrador.",
      },
      {
        titulo: "O que a tela mostra",
        passos: [
          "No alto, a situação da mensalidade e quantos dias de uso faltam, com a data até quando o sistema funciona.",
          "Em “Seu plano”, o nome do plano e o valor por mês. Em “O que está incluído”, as partes do sistema que o plano tem.",
          "Em “Pagamentos”, cada mensalidade paga, com o mês e o valor. Pagamento cancelado aparece como “Cancelado”.",
        ],
      },
    ],
  },
  {
    id: "configuracoes-pagar-a-assinatura",
    area: "configuracoes",
    titulo: "Pagar a assinatura e escolher o período",
    resumo: "Em Adicionar dias de uso você escolhe por quanto tempo pagar, com desconto nos períodos mais longos, e a forma de pagamento.",
    modulo: null,
    tela: CONFIGURACOES,
    secoes: [
      {
        titulo: "Escolher e pagar",
        passos: [
          "Abra “Configurações”, aba “Minha assinatura”, e vá até “Adicionar dias de uso”.",
          "Em “Por quanto tempo?”, escolha o período. Cada opção mostra o preço total, o desconto e quanto sai por mês.",
          "Em “Como quer pagar?”, escolha “Pix”, “Cartão de crédito”, “Débito” ou “Boleto”.",
          "Na primeira compra, informe o “CPF ou CNPJ de quem paga”.",
          "Toque no botão de pagar, que mostra o valor e a forma escolhida antes do toque.",
        ],
        dica: "No Pix a aprovação é na hora. No boleto, os dias entram quando o banco compensar, em até 3 dias úteis.",
      },
      {
        titulo: "Pagamento em aberto",
        passos: [
          "Enquanto o pagamento não é aprovado, a tela mostra o que está em aberto.",
          "Toque em “Abrir a página de pagamento” para pagar.",
          "Depois de pagar, toque em “Já paguei, conferir”. Os dias entram sozinhos assim que o pagamento é aprovado.",
          "Para mudar o período ou a forma, toque em “Escolher outro período ou forma”.",
        ],
        dica: "Se a tela disser que a compra de dias pelo sistema ainda não está ligada, fale com o suporte para renovar.",
      },
      {
        titulo: "Renovação automática",
        passos: [
          "Um mês pago no cartão de crédito vira renovação automática: a mensalidade é cobrada todo mês no cartão, até você cancelar.",
          "Para parar, toque em “Cancelar a renovação automática” e confirme em “Sim, cancelar”.",
        ],
        dica: "Só o Administrador cancela a renovação.",
      },
    ],
  },
  {
    id: "configuracoes-cancelar-a-assinatura",
    area: "configuracoes",
    titulo: "Cancelar a assinatura",
    resumo: "O cancelamento fica na própria aba Minha assinatura, e a tela diz antes do toque se há devolução do dinheiro.",
    modulo: null,
    tela: CONFIGURACOES,
    secoes: [
      {
        titulo: "Cancelar",
        passos: [
          "Abra “Configurações”, aba “Minha assinatura”, e vá até “Cancelar a assinatura”.",
          "Leia o aviso. Até 7 dias úteis depois do pagamento, o valor é devolvido e os dias desse pagamento saem da assinatura.",
          "Depois desse prazo, nenhuma cobrança nova é feita e o sistema funciona até o fim do período já pago.",
          "Toque em “Cancelar a assinatura” e confirme em “Sim, cancelar e devolver” ou em “Sim, cancelar”.",
          "Para desistir, toque em “Manter a assinatura”.",
        ],
        dica: "Só o Administrador vê o cancelamento. A devolução volta pela mesma forma de pagamento.",
      },
    ],
  },
  {
    id: "configuracoes-reportar-algo",
    area: "configuracoes",
    titulo: "Reportar um problema ou dar uma ideia",
    resumo: "Qualquer pessoa da equipe manda um relato ao dono pelo botão Reportar algo, de qualquer tela do computador.",
    modulo: null,
    tela: null,
    secoes: [
      {
        titulo: "Enviar o relato",
        passos: [
          "No pé do menu da lateral esquerda, toque em “Reportar algo”.",
          "Conte o problema ou a ideia com suas palavras. A tela em que você estava vai junto, não precisa explicar.",
          "Toque em “Enviar”. Quando o relato chega, aparece “Obrigado!”.",
        ],
        dica: "O botão fica no computador. Os relatos aparecem para o dono na tela Feedbacks.",
      },
    ],
  },
  {
    id: "configuracoes-feedbacks",
    area: "configuracoes",
    titulo: "Ler os relatos da equipe e as avaliações dos clientes",
    resumo: "A tela Feedbacks junta o que a equipe reportou e o que os clientes avaliaram, para você resolver e acompanhar.",
    modulo: null,
    tela: { rotulo: "Feedbacks", rota: "/app/feedbacks" },
    secoes: [
      {
        titulo: "Abrir",
        passos: [
          "Abra o menu “Gestão” e toque em “Feedbacks”.",
        ],
        dica: "A tela abre para quem tem a permissão Configurações, de fábrica o Administrador. Além dele, só o Gerente pode ter essa permissão.",
      },
      {
        titulo: "Ler e filtrar",
        passos: [
          "No alto ficam quantos relatos estão esperando resposta e a “Nota dos clientes”.",
          "Filtre por “Da equipe” ou “Dos clientes”, e por “Abertos” ou “Resolvidos”.",
          "Toque em “Atualizar” para ver os mais recentes.",
        ],
      },
      {
        titulo: "Resolver",
        passos: [
          "Depois de cuidar de um relato, toque em “Marcar como resolvido”.",
          "Se o problema voltar, toque em “Reabrir”.",
        ],
      },
    ],
  },
  {
    id: "configuracoes-radar-de-oportunidades",
    area: "configuracoes",
    titulo: "Ligar o Radar de oportunidades do garçom",
    resumo: "O radar avisa o garçom, no celular, da venda que está faltando em cada mesa. Para funcionar, cada categoria do cardápio precisa de um tipo.",
    modulo: null,
    tela: CONFIGURACOES,
    secoes: [
      {
        titulo: "Configurar",
        passos: [
          "Abra “Configurações” e toque na aba “Radar de Oportunidades”.",
          "Para cada categoria do cardápio, escolha na lista o tipo, como comida, bebida, café ou sobremesa. A escolha é salva na hora.",
          "Categoria deixada em “Sem tipo” fica de fora do radar.",
        ],
        dica: "A aba é do Gerente e do Administrador. Enquanto faltar configurar, o quadro “Falta configurar” do Painel lembra.",
      },
      {
        titulo: "Onde o garçom vê",
        passos: [
          "No celular, na aba “Painel”, o quadro “Radar de oportunidades” lista as mesas com a sugestão, como a mesa que pediu comida e não pediu bebida.",
        ],
      },
    ],
  },
  {
    id: "configuracoes-qr-code-na-mesa",
    area: "configuracoes",
    titulo: "Pôr QR Code nas mesas",
    resumo: "O cliente aponta a câmera, vê o cardápio, chama o garçom e pede a conta. Você escolhe o que ele vê e imprime os códigos.",
    modulo: MODULOS.MESAS_COMANDAS,
    tela: CONFIGURACOES,
    secoes: [
      {
        titulo: "Escolher e ligar",
        passos: [
          "No computador, abra “Configurações”, aba “Mesas”, e toque em “QR Code na mesa”.",
          "Marque as categorias que o cliente pode ver. Deixe de fora o que é só da equipe, como consumo de funcionário.",
          "Confira ao lado, em “Como fica no celular”, e toque em “Ligar o QR Code”.",
        ],
        dica: "Mudou as categorias depois de ligar? Toque em “Salvar categorias”. Até lá, o cliente vê o cardápio de antes. Categoria nova só aparece depois que você marcar.",
      },
      {
        titulo: "Imprimir",
        passos: [
          "No quadro “3. Imprima e coloque nas mesas”, imprima todos de uma vez, seis por folha A4, ou toque em “Imprimir” ao lado de uma mesa.",
          "Recorte e coloque cada um na mesa certa. O número da mesa sai escrito.",
          "Toque em “Ver” para abrir a página como o cliente vê.",
        ],
        dica: "Se um código foi copiado ou está sendo mal usado, toque em “Trocar” ao lado da mesa e em “Sim, trocar”. O impresso antigo para na hora, e você imprime o novo.",
      },
      {
        titulo: "O que o cliente consegue fazer",
        passos: [
          "Ver o cardápio com os preços e o que acabou, chamar o garçom e pedir a conta.",
          "Pedir pelo celular, só se você ligar. Ele nunca vê os itens nem o total da conta.",
          "Com o caixa fechado, ele vê o cardápio, mas não consegue chamar.",
        ],
        dica: "Para parar tudo de uma vez, toque em “Desligar”. Os códigos impressos voltam a valer quando você ligar de novo.",
      },
      {
        titulo: "Deixar o cliente pedir pelo celular",
        passos: [
          "Com o QR Code ligado, vá ao quadro “Deixar o cliente pedir pelo celular” e toque em “Ligar o pedido pelo celular”.",
          "Na página da mesa, o cliente escolhe a quantidade, escreve uma observação se quiser e toca em “Mandar para o garçom”.",
          "A mesa aparece na Frente de Caixa e no celular dos garçons. Nada vai sozinho para a cozinha: alguém da equipe confere e lança na comanda.",
          "O cliente acompanha só o que mandou daquele celular: se foi enviado, se foi anotado ou se o garçom vai falar com ele.",
        ],
        dica: "Antes de ligar, atualize a tela dos computadores e dos celulares do salão, porque o aparelho com a versão antiga aberta não mostra o pedido da mesa. Para parar só o pedido, toque em “Desligar” nesse mesmo quadro: o cardápio e os chamados continuam. O “Desligar” do quadro 2 desliga tudo.",
      },
    ],
  },
];
