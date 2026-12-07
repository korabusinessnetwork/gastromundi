// Notas de atualização do sistema, publicadas em kora.codes/patchnotes.
//
// Regra do dono (2026-11-26): toda atualização entregue entra aqui, na mesma
// rodada. A mais nova vai em cima. Escreva para quem usa o sistema no
// restaurante: o que mudou para ele, em português do dia a dia, sem nome de
// arquivo nem termo técnico. Mudança só por dentro, sem efeito na tela, entra
// como "Por dentro", em uma linha.
//
// tipo de cada item: "novo" (algo que não existia), "corrigido" (algo que
// estava errado) ou "melhoria" (algo que existia e ficou melhor).
// `anexo` (opcional): { href, rotulo }, um arquivo em `public/relatorios/` que a
// página oferece para baixar ao lado do item.

export const TIPOS_DE_NOTA = {
  novo: "Novo",
  melhoria: "Melhoria",
  corrigido: "Corrigido",
  interno: "Por dentro",
};

export const NOTAS_DE_ATUALIZACAO = [
  {
    data: "2026-12-07",
    titulo: "Revisão da cobrança",
    itens: [
      { tipo: "corrigido", texto: "Frente de Caixa: tocar em Voltar com itens ainda não lançados pergunta antes de apagar, com as opções Lançar e sair, Sair sem lançar e Continuar no pedido. Antes um toque apagava o pedido inteiro sem aviso." },
      { tipo: "melhoria", texto: "Frente de Caixa: a tela de pagamento confirmado mostra o troco em letra grande, para conferir enquanto conta as notas." },
      { tipo: "corrigido", texto: "Frente de Caixa: tocar fora da janela da mesa agora cancela, como nas outras janelas, em vez de entrar na comanda. O aviso de mesa obrigatória só aparece depois de tentar entrar." },
      { tipo: "melhoria", texto: "Frente de Caixa: enquanto o pagamento é registrado, o botão mostra um indicador girando e pede para não fechar a tela. Mensagens técnicas de erro deram lugar a frases que dizem o que fazer, e a lixeira de um item com uma unidade só tira direto, igual ao botão de menos." },
      { tipo: "corrigido", texto: "Cancelar a assinatura também anula o Pix ou boleto que estava em aberto, para ele não ser pago depois e dar dias de volta." },
      { tipo: "corrigido", texto: "Contestação no cartão vencida pelo estabelecimento devolve os dias na hora; antes eles só voltavam quando o dinheiro caía na conta." },
      { tipo: "melhoria", texto: "Se o meio de pagamento recusar uma devolução no cancelamento, a tela diz o valor que não voltou, em vez de uma mensagem de erro genérica. O quadro de cancelar só aparece quando há algo para cancelar." },
      { tipo: "corrigido", texto: "Desligar a renovação automática da assinatura passou a ser só do dono, como cancelar. O gerente continua vendo a situação." },
    ],
  },
  {
    data: "2026-12-06",
    titulo: "Kora Printer que se atualiza sozinho",
    itens: [
      { tipo: "corrigido", texto: "Comanda nova volta a aparecer na hora nos outros aparelhos do estabelecimento, como caixa, cozinha e delivery. Uma tela aberta em outro lugar, como uma página sem login ou com a sessão vencida, podia travar a atualização ao vivo de todos. Agora o que está aberto fora do seu estabelecimento não interfere nele. Vale assim que o servidor for atualizado." },
      { tipo: "novo", texto: "Minha assinatura: o dono pode cancelar a assinatura ali mesmo. Até 7 dias úteis depois do pagamento, o dinheiro é devolvido. Depois disso, cancelar só para as próximas cobranças, e o sistema funciona até o fim do período já pago. A tela diz qual dos dois vale antes do clique." },
      { tipo: "melhoria", texto: "Assinatura: se um pagamento for estornado ou contestado no cartão, os dias que ele deu saem do vencimento e o pagamento aparece como estornado no histórico. Se a contestação for resolvida a favor, os dias voltam sozinhos." },
      { tipo: "interno", texto: "Atualizadas seis peças internas do sistema e do Kora Printer, o que fechou três alertas de segurança de ferramentas de terceiros. Nada muda no uso." },
      { tipo: "novo", texto: "Na contratação pelo kora.codes, a pessoa escolhe por quanto tempo: 1 mês, que renova todo mês, ou 3 meses com 10% de desconto, 6 meses com 20% e 1 ano com 40%, pagos de uma vez. O resumo diz quantos meses de mensalidade o pagamento cobre, e o sistema já nasce com esses meses de uso." },
      { tipo: "novo", texto: "Kora Printer 1.2.0: o aviso de versão nova ganhou o botão Atualizar agora, que baixa e instala a versão nova sozinho e abre o programa de novo, já atualizado. Antes de instalar, ele confere se o arquivo é exatamente o publicado pela Kora. No rodapé da janela, Procurar atualização confere na hora se há versão nova." },
      { tipo: "interno", texto: "As telas que se atualizam sozinhas, como mesas, cozinha, delivery, caixa, comandas, estoque e alertas do Jarvas, passaram a pedir ao servidor só as mudanças do próprio estabelecimento. Nada muda no uso, e o servidor aguenta muito mais clientes ao mesmo tempo." },
      { tipo: "novo", texto: "O Jarvas passa a ter um limite de perguntas por dia, conforme o plano. Quando o estabelecimento chega no limite, o Jarvas avisa quantas o plano inclui e que libera de novo no dia seguinte." },
      { tipo: "interno", texto: "Preparado o modo novo das telas que se atualizam sozinhas, em que cada estabelecimento tem um canal próprio e nada de um chega a outro. Fica desligado até a ligação no servidor." },
      { tipo: "interno", texto: "O teste de carga ganhou um modo para rodar num estabelecimento real por até 5 minutos, com comandas de teste que não aparecem na cozinha e são apagadas no fim." },
      { tipo: "interno", texto: "Preparados o arquivamento do registro de ações com mais de 6 meses, sem apagar nada, e um teste de carga para medir o sistema com centenas de estabelecimentos." },
      { tipo: "corrigido", texto: "Venda feita sem internet volta a ficar marcada com o estabelecimento que vendeu. Num aparelho usado por mais de um estabelecimento, ela só é enviada quando o dono dela entra de novo, e os dados guardados para usar sem internet não passam de um estabelecimento para outro." },
      { tipo: "interno", texto: "Console: a aba Feedbacks lista do mais recente para o mais antigo e tem os botões Todos, Não aprovados, Aprovados e Em produção, cada um com a contagem, para trocar o que aparece." },
      { tipo: "interno", texto: "Console: o Dashboard ganhou o bloco Infraestrutura, com a fase do plano de capacidade pelo número de clientes pagantes, o que assinar nela e os sinais que dizem a hora de cada assinatura, com botão para o painel certo." },
    ],
  },
  {
    data: "2026-12-05",
    titulo: "Venda online aberta",
    itens: [
      { tipo: "novo", texto: "Em Configurações, Minha assinatura: a contagem de dias de uso que faltam e a compra de mais dias, por 1 mês, 3 meses com 10% de desconto, 6 meses com 20% ou 1 ano com 40%, no Pix, no cartão de crédito ou no débito. Um mês no cartão renova sozinho todo mês, até você cancelar ali mesmo. Os dias entram assim que o pagamento é aprovado." },
      { tipo: "corrigido", texto: "Quem contratou pelo kora.codes passa a ter os meses seguintes somados ao vencimento quando a mensalidade é paga. Antes só o primeiro pagamento contava." },
      { tipo: "interno", texto: "Plano de infraestrutura para 200 e 500 clientes: o que assinar em cada fase, quanto custa e o sinal que indica a hora de cada assinatura." },
      { tipo: "novo", texto: "Quadro Falta configurar: dono e gerente veem no topo do Dashboard o que o estabelecimento ainda precisa preencher, como o certificado digital, a Inscrição Estadual e o CSC da nota fiscal e o Radar de oportunidades. Na Frente de Caixa aparece um botão com a contagem. Cada item leva direto à tela que resolve." },
      { tipo: "melhoria", texto: "Radar de oportunidades no Palm: quando o cardápio ainda não diz o que é comida e o que é bebida, o painel avisa e mostra onde o gerente define isso, em vez de só dizer que não há oportunidade. Na configuração do Radar, a opção vazia agora se chama Sem tipo." },
      { tipo: "interno", texto: "Console no celular: a tela voltou a rolar. Antes ficava presa no topo, e o que estava mais embaixo, como os feedbacks novos, não dava para ver." },
      { tipo: "interno", texto: "Console: o Dashboard virou a aba que abre primeiro, e o filtro da lista de estabelecimentos ficou só com Todos e Precisam de atenção." },
      { tipo: "interno", texto: "Fechada a rodada de atualizações grandes da base do sistema: telas, Kora Printer, monitor de erros, testes, app Android, conferências automáticas e importador de cardápio, cada uma conferida antes de entrar." },
      { tipo: "interno", texto: "O importador de cardápio por planilha foi atualizado e agora pede o Node 22.22 ou mais novo no computador onde roda." },
      { tipo: "interno", texto: "As conferências automáticas que rodam a cada mudança (testes, instalador do Kora Printer, app Android e análise de segurança) foram atualizadas para as versões novas." },
      { tipo: "interno", texto: "O app Kora Garçom para Android passou a ser montado com as ferramentas novas do Android. Nada muda no uso." },
      { tipo: "interno", texto: "Atualizada a ferramenta que simula o navegador nos testes automáticos. Nada muda para quem usa." },
      { tipo: "interno", texto: "Console: aba nova Dashboard, com a receita da Kora (receita mensal, previsão no ano, recebido no mês e por mês), os clientes em dia e em atraso, as vendas dos clientes e o que precisa do dono, cada item levando à aba que resolve." },
      { tipo: "interno", texto: "Console no celular: todas as abas aparecem de uma vez, e as tabelas de assinaturas, uso e saúde viram cartões, sem coluna escondida para o lado. No computador as abas quebram de linha em vez de sumir." },
      { tipo: "interno", texto: "O monitor de erros foi atualizado e passou a ser configurado para nunca coletar dado de cliente ou de estabelecimento, como usuário, cookies e conteúdo das telas." },
      { tipo: "melhoria", texto: "Saiu o Kora Printer 1.1.0, com a mudança da ordem dos blocos no papel e uma base mais nova e segura por dentro. Quem já tem o programa vê o aviso de versão nova na janela dele." },
      { tipo: "interno", texto: "O sistema passou para a versão 19 do React, a base das telas. Nada muda para quem usa." },
      { tipo: "melhoria", texto: "Na contratação pelo kora.codes, a pessoa escolhe como quer pagar, Pix, cartão de crédito ou boleto, antes de a cobrança ser criada. Antes saía um boleto sem perguntar. Quem já tem uma cobrança em aberto pode trocar a forma." },
      { tipo: "melhoria", texto: "Depois de confirmar o e-mail, o link leva para a tela de entrar, e a pessoa continua de onde parou no cadastro, em vez de começar tudo de novo." },
      { tipo: "corrigido", texto: "O aviso de versão nova ficava estourado no celular, com letra diferente e cobrindo os botões. Agora cabe na tela, e tem o botão Depois para fechar." },
      { tipo: "novo", texto: "No Kora Printer, em O que aparece no papel, dá para mudar a ordem dos blocos do cupom e da comanda com as setas para cima e para baixo. A lista mostra também as linhas divisórias, na mesma ordem em que saem no papel." },
      { tipo: "interno", texto: "Console: a aba Bugs virou Feedbacks, para defeitos e pedidos de melhoria da equipe. Aprovar abre uma janela para dizer como quer que fique, e dá para pedir ajuste no plano antes de aprovar." },
      { tipo: "interno", texto: "Cada versão nova do Kora Printer é publicada sozinha depois de passar na conferência no Windows." },
      { tipo: "corrigido", texto: "O botão Reportar algo voltou a funcionar: o relato era recusado e aparecia \"Não deu para enviar agora\". Agora chega ao dono e à correção de bugs." },
      { tipo: "novo", texto: "O Kora Printer está disponível para baixar: o botão Baixar o Kora Printer, em Configurações, Impressão, leva direto ao instalador para Windows." },
      { tipo: "melhoria", texto: "O layout de cores creme de dia e marrom-café à noite passa a se chamar Café (dia e noite automático). Quem já usa continua com ele, sem mudar nada." },
      { tipo: "interno", texto: "Venda online do kora.codes ligada ao Asaas, e o e-mail de confirmação da conta nova volta para o cadastro em kora.codes." },
    ],
  },
  {
    data: "2026-12-03",
    titulo: "Configuração fiscal quase sozinha",
    itens: [
      { tipo: "melhoria", texto: "Na Configuração fiscal, basta enviar o certificado digital com a senha: o sistema preenche sozinho o CNPJ, a razão social, o endereço, o regime tributário e os endereços da Sefaz. Antes era preciso preencher tudo à mão, e o certificado só era aceito depois." },
      { tipo: "melhoria", texto: "Um quadro novo, logo abaixo do certificado, mostra só o que ainda falta para emitir nota, normalmente a Inscrição Estadual e o CSC, com os campos ali mesmo. Os dados preenchidos pelo sistema ficam recolhidos, para conferir quando quiser." },
      { tipo: "melhoria", texto: "Ao trocar o ambiente entre teste e produção, os endereços da Sefaz mudam sozinhos." },
      { tipo: "corrigido", texto: "Estabelecimento sem certificado digital, ou com a emissão de nota desligada, vende normalmente sem nota: o caixa não abre mais o aviso de nota com erro a cada venda, e essas notas não ficam presas tentando sair." },
      { tipo: "novo", texto: "Na Configuração fiscal, dois passos a passo para quem não sabe: onde achar a Inscrição Estadual e como gerar o CSC no portal da Sefaz, com o que vai em cada campo. Ficam logo abaixo dos campos, abertos com um toque." },
      { tipo: "interno", texto: "Planejado: com o certificado e a emissão ligados, avisar e bloquear antes do caixa os produtos à venda sem tributação. Sem certificado, as vendas seguem sem nota e qualquer produto pode ser lançado." },
      { tipo: "novo", texto: "No topo da Configuração fiscal, o quadro Situação da nota fiscal mostra cada passo como feito ou faltando: o certificado guardado (tipo, empresa, CNPJ e validade), os dados da empresa, a Inscrição Estadual, o CSC, os endereços da Sefaz e se a emissão está ligada." },
      { tipo: "melhoria", texto: "Depois de enviar o certificado, a tela confere se ele ficou mesmo guardado, e avisa se não ficou. Sem certificado, o quadro dele diz isso com todas as letras." },
      { tipo: "corrigido", texto: "Quando saía uma versão nova do sistema, a página podia recarregar sozinha no meio do que você estava fazendo, como enviar o certificado ou lançar uma comanda. Agora aparece o aviso Versão nova do sistema pronta, e a página só atualiza quando você tocar em Atualizar." },
      { tipo: "corrigido", texto: "Enviar o certificado digital dava \"Falha ao guardar o certificado\". Corrigido: o certificado e a senha do CSC voltam a ser guardados." },
    ],
  },
  {
    data: "2026-12-01",
    titulo: "Um pacote só também no pedido de conta",
    itens: [
      { tipo: "interno", texto: "Mais três correções de segurança e atualizações pequenas nas bibliotecas do sistema e do app do garçom." },
      { tipo: "interno", texto: "Correção de segurança numa biblioteca da Ponte, a parte do Kora Printer que recebe os pedidos do celular." },
      { tipo: "interno", texto: "Bibliotecas do sistema, do Kora Printer e da Ponte atualizadas para as versões de correção mais recentes." },
      { tipo: "interno", texto: "Regra de proteção de dados das empresas escrita para todo código novo: cada estabelecimento só vê o que é dele, e senha, certificado e chave ficam no cofre criptografado." },
      { tipo: "interno", texto: "Conferência de segurança automática no código e nas bibliotecas a cada mudança." },
      { tipo: "interno", texto: "Biblioteca de ferramenta de desenvolvimento atualizada para fechar uma falha de segurança publicada hoje." },
      { tipo: "melhoria", texto: "A página Criar minha conta do site deixou de mostrar os planos antigos e mostra o pacote único, KORA completo, por R$ 89,90 por mês, igual ao resto do site." },
    ],
  },
  {
    data: "2026-11-30",
    titulo: "Radar de oportunidades mais certeiro",
    itens: [
      { tipo: "novo", texto: "Site novo do kora.codes: um pacote só, com o sistema inteiro, por R$ 89,90 por mês, e o botão Começar agora. O dono do negócio cria a conta, cadastra o estabelecimento, escolhe o endereço, paga por Pix, boleto ou cartão e entra no sistema dele já pronto. Enquanto o pagamento online não estiver ligado, a página oferece falar com a Kora." },
      { tipo: "melhoria", texto: "Na tela de feedbacks, cada relato da equipe mostra em que pé está: em análise, em correção, corrigido, ou analisado e não é defeito, com a explicação quando houver." },
      { tipo: "interno", texto: "Console: aba Bugs com os relatos de todos os estabelecimentos e o plano de correção de cada um, para aprovar ou recusar antes de qualquer mudança." },
      { tipo: "novo", texto: "As impressoras agora são escolhidas no Kora Printer, e não mais no navegador. Na janela dele, em Escolher impressoras e áreas, o dono cria as áreas (caixa, cozinha, bar), escolhe a impressora de cada uma e diz para onde vai cada categoria do cardápio, com exceção por produto." },
      { tipo: "novo", texto: "O que aparece no cupom e na comanda (logo, endereço, CNPJ, rodapé, total, troco e o resto) também é escolhido no Kora Printer, junto com a largura do papel, as vias e o corte." },
      { tipo: "melhoria", texto: "O sistema manda o pedido inteiro ao Kora Printer, e ele separa o papel da cozinha e o do bar sozinho. Na primeira vez, o Kora Printer recebe a configuração que já estava no sistema, para ninguém começar do zero." },
      { tipo: "melhoria", texto: "Em Configurações, Impressão, a tela mostra se o Kora Printer está ligado e pronto, com o botão de baixar quando ele não está neste computador." },
      { tipo: "novo", texto: "App Kora Garçom para Android: o celular do garçom acha o Kora Printer sozinho no Wi-Fi, sem digitar endereço de computador. Liga uma vez com o código de 6 dígitos que aparece no Kora Printer, em Ligar celular do garçom, e continua tirando pedido quando a internet cai." },
      { tipo: "novo", texto: "Dashboard: o estabelecimento inteiro numa tela só, primeiro item do menu. Faturamento do dia e do mês com meta, ticket médio, comandas abertas, vendas por hora comparadas com a média do mesmo dia da semana, faturamento de cada dia do mês, formas de pagamento, mais vendidos, comandas abertas há mais tempo e a situação do caixa. Atualiza sozinho a cada venda." },
      { tipo: "novo", texto: "No Dashboard, o quadro Precisa da sua atenção avisa estoque baixo, cancelamentos do dia, certificado digital perto de vencer e produtos com CMV acima do esperado. O aviso de CMV abre a lista com preço, custo, CMV e markup de cada produto, e o dono escolhe o CMV máximo ali mesmo." },
      { tipo: "corrigido", texto: "O relatório de Desempenho deixou de somar as vendas canceladas no faturamento, no número de vendas, nas formas de pagamento e nos mais vendidos." },
      { tipo: "novo", texto: "Kora Printer, o novo programa do computador do caixa. Imprime as comandas e os cupons e recebe os pedidos do celular quando a internet cai, igual à Ponte, mas fica perto do relógio do Windows, com uma janela que mostra se está tudo certo, as últimas impressões com botão de reimprimir e o teste de impressão. Nunca abre a janela preta." },
      { tipo: "novo", texto: "Ao ser instalado, o Kora Printer toma o lugar da KORA Ponte sozinho, sem precisar ligar o estabelecimento de novo, e tira a tela preta que aparecia ao ligar o computador." },
      { tipo: "melhoria", texto: "Quando a impressora para de responder, o ícone do Kora Printer fica vermelho, o Windows avisa e a janela diz o que conferir, com o botão Tentar de novo." },
      { tipo: "melhoria", texto: "As telas de Impressão e de Pedidos sem internet agora falam do Kora Printer: o botão de baixar e o passo a passo mandam abrir o instalador." },
      { tipo: "interno", texto: "O botão de baixar o Kora Printer usa um endereço novo, separado do arquivo antigo da Ponte, e só aparece quando o link do instalador estiver configurado." },
      { tipo: "melhoria", texto: "No Estoque, as categorias ficam numa linha só, que rola para o lado, e o botão Categorias abre todas de uma vez, com busca. Antes eram várias linhas de botões em cima da tabela." },
      { tipo: "novo", texto: "Área Certificado digital na Configuração fiscal: o dono envia o certificado A1 (.pfx) com a senha e a senha do CSC. A tela mostra de quem é o certificado, o CNPJ, até quando vale, e avisa 30 dias antes de vencer." },
      { tipo: "novo", texto: "Cada estabelecimento emite nota só com o próprio certificado. O sistema confere se o CNPJ de dentro do certificado é o mesmo do estabelecimento, ao guardar e antes de cada nota. Certificado de outro CNPJ, vencido ou com senha errada é recusado com o motivo na tela." },
      { tipo: "corrigido", texto: "Na Configuração fiscal, o quadro de inutilizar numeração ficava preso no pé da tela e espremia o formulário, e no tema escuro os nomes dos campos dele sumiam. O aviso de inutilizar também aparecia quebrado em colunas. Corrigido." },
      { tipo: "novo", texto: "Ao criar uma categoria de produtos, você escolhe o tipo dela: Comida, Bebida, Café, Sobremesa ou Outro. É isso que faz o Radar de oportunidades sugerir a bebida ou a sobremesa certa ao garçom." },
      { tipo: "novo", texto: "Na janela Categorias, cada categoria mostra o tipo ao lado, e dá para trocar ali mesmo. No cadastro do produto, se a categoria ainda não tem tipo, a pergunta aparece logo abaixo dela." },
      { tipo: "novo", texto: "O Radar de oportunidades ganhou uma sugestão nova: mesa que só pediu bebida ou café aparece como \"pediu bebida e não pediu comida\", para o garçom oferecer uma porção. Só aparece se o cardápio tem comida à venda." },
      { tipo: "melhoria", texto: "Mudanças no cadastro de produtos e no tipo das categorias feitas em outro aparelho chegam quando você volta para o app, sem recarregar. O Radar de oportunidades passa a usar a correção na hora." },
      { tipo: "melhoria", texto: "Atualizações do sistema chegam sem precisar fechar o app. Quem deixa a aba aberta o dia todo, como no celular do garçom, recebe a versão nova quando volta para o app." },
      { tipo: "corrigido", texto: "O Radar de oportunidades passou a olhar a categoria atual de cada produto. Antes, um item lançado quando o produto estava sem categoria continuava sem tipo na comanda, mesmo depois de o cadastro ser corrigido." },
      { tipo: "melhoria", texto: "O Radar só sugere o que o cardápio tem à venda. Sem nenhuma sobremesa cadastrada, ele não fica mais dizendo que a mesa não pediu sobremesa." },
      { tipo: "corrigido", texto: "Renomear ou excluir uma categoria de produtos agora leva junto o grupo dela no Radar de oportunidades (comida, bebida, café, sobremesa). Antes o grupo ficava para trás, e o Radar podia dizer que uma comanda com suco não tinha bebida." },
    ],
  },
  {
    data: "2026-11-29",
    titulo: "Conferência das telas em vários tamanhos",
    itens: [
      { tipo: "corrigido", texto: "Em Cadastro Produtos, em monitores de 1024x768, as categorias de cima passavam por cima do campo de busca. Agora elas descem para uma segunda linha quando falta espaço, e o preço da tabela não quebra mais em duas linhas." },
      { tipo: "corrigido", texto: "Os Relatórios, em monitores de 1024x768, deixavam a página inteira rolar para o lado. Corrigido." },
      { tipo: "corrigido", texto: "No tablet em pé, a comanda aberta mostrava as abas Produtos e Carrinho como uma coluna estreita ao lado dos produtos, e o botão Cancelar Comanda ficava cortado. Agora as abas ficam no topo e os botões da comanda descem para uma segunda linha." },
      { tipo: "corrigido", texto: "Em Subprodutos e nas tabelas da Área Admin, telas estreitas cortavam as colunas da direita. Agora a tabela rola para o lado dentro do próprio quadro." },
      { tipo: "corrigido", texto: "Na Cozinha, com muitos pedidos na fila, os cartões eram espremidos até o texto se sobrepor. Agora cada cartão mantém o tamanho e a fila rola." },
      { tipo: "corrigido", texto: "Na busca de cliente do fiado, o campo passava da borda da janela em telas estreitas. Corrigido." },
      { tipo: "melhoria", texto: "Na hora de pagar, depois de escolher a forma de pagamento, os outros cartões saem da frente e fica só a escolhida, com o botão Trocar ao lado. Sobra espaço para o troco, o cliente do fiado e o Confirmar Pagamento." },
      { tipo: "melhoria", texto: "Em monitores de 1024 px, a coluna de pagamento ficou mais larga, e em telas mais baixas os cartões das formas de pagamento mostram o ícone ao lado do nome, para caberem todas sem cortar." },
      { tipo: "melhoria", texto: "Na hora de pagar, a forma de pagamento não ocupa mais metade da tela. Lado a lado, o resumo da comanda fica com uns 70% e o pagamento com uns 30%. No tablet, com o resumo em cima, os cartões das formas ficam baixos e em até três por linha, e o resumo ganha o resto da tela." },
      { tipo: "interno", texto: "A conferência automática passou a usar as abas Produtos e Carrinho no tablet em pé, e agora testa a Frente de Caixa inteira também nesse tamanho." },
      { tipo: "interno", texto: "Conferência automática de todas as telas em nove tamanhos, de celular pequeno a monitor grande, procurando página que rola para o lado, partes que saem da tela, botões cobrindo outros e texto cortado." },
    ],
  },
  {
    data: "2026-11-28",
    titulo: "Valores em reais também nos Relatórios",
    itens: [
      { tipo: "novo", texto: "Menu de categorias dentro da comanda: o botão Categorias, no começo da fileira, abre todas as categorias de uma vez, em botões grandes, com campo de pesquisa. Com cardápio grande não é mais preciso arrastar a fileira para achar a categoria." },
      { tipo: "corrigido", texto: "Na tela de pagamento em monitores de 1024x768, o título \"Forma de pagamento\" e o botão \"Dividir pagamento\" se espremiam e o texto de apoio virava uma coluna estreita. Agora o botão desce quando falta espaço, e os valores da tela de pagamento saem com vírgula, como no resto do sistema." },
      { tipo: "novo", texto: "No cadastro de produto, a categoria virou uma lista com campo de pesquisa: digite duas letras e a lista encolhe. Se a categoria não existe, a própria lista oferece criar. Enter escolhe a primeira." },
      { tipo: "novo", texto: "Em Configurações, Meios de Pagamento, as formas criadas pelo estabelecimento ganharam os botões Editar e Excluir. Excluir pede confirmação, e as vendas antigas continuam no relatório. Dinheiro, Crédito, Débito e Pix ganharam o botão Desativar, porque são do sistema." },
      { tipo: "corrigido", texto: "Em telas de 1024x768, o menu lateral escondia Clientes, Cadastro Produtos, Estoque e Delivery atrás do rodapé. Agora todas as telas aparecem, e o menu rola quando falta altura." },
      { tipo: "corrigido", texto: "Na grade de comandas em telas menores, o valor da comanda quebrava no meio e o tempo saía pela borda do cartão. Comanda aberta há mais de um dia mostra o tempo em dias (\"85 dias\") em vez de horas (\"2045h\")." },
      { tipo: "corrigido", texto: "No carrinho em telas menores, o nome comprido de um item escondia a quantidade. Agora a quantidade fica sempre à vista, e o botão do assistente não cobre mais o botão de finalizar." },
      { tipo: "melhoria", texto: "Os Relatórios passaram a mostrar os valores no formato brasileiro, com vírgula, como o resto do sistema." },
      { tipo: "melhoria", texto: "Quando o banco de dados ainda não recebeu uma atualização, o Delivery avisa em linguagem simples para chamar o responsável pelo sistema." },
      { tipo: "corrigido", texto: "O painel do Delivery dizia \"items no cardápio online\". Agora diz \"itens\"." },
      { tipo: "interno", texto: "Preparação da atualização do banco de dados para as novidades de combos, delivery e feedback, com um ajuste de segurança: só gerente e administrador alteram as opções de escolha dos produtos. A atualização foi aplicada no banco de dados, e as alíquotas de imposto dos produtos passaram a guardar quatro casas decimais, como a legislação usa. Com isso, as novidades de combos, delivery e feedback do dia 27 já estão no ar." },
      { tipo: "interno", texto: "Conferência visual automática das telas novas (opções de escolha no PDV e no cadastro, entregadores, fechamento do delivery, Feedbacks e a aba Delivery dos Relatórios). O comando de preparar o Git de cada máquina voltou a funcionar e passou a ligar a cobrança das notas de atualização. O sistema deixou de carregar o emoji antigo dos produtos." },
    ],
  },
  {
    data: "2026-11-27",
    titulo: "Combos de montar, entregadores, feedback e origem de cada venda",
    itens: [
      { tipo: "novo", texto: "Opções de escolha no produto e no combo: o cliente escolhe o refrigerante, o acompanhamento ou o sabor na hora da venda, e cada opção baixa o próprio estoque. No PDV, o produto com escolhas abre uma janela para montar o pedido antes de ir para a comanda." },
      { tipo: "novo", texto: "Combo de montar, sem produto principal, com preço fixo do combo. O combo de sempre, com produto principal, outros produtos e subprodutos, continua igual." },
      { tipo: "novo", texto: "Cadastro de entregadores no Delivery, com o valor de cada entrega e o fechamento do que cada um tem a receber no dia." },
      { tipo: "novo", texto: "O pedido do delivery vira venda quando é marcado como entregue, e aparece nos relatórios com a origem \"Delivery\". Os relatórios ganharam o filtro por origem e uma aba que compara o delivery com a frente de caixa." },
      { tipo: "novo", texto: "Botão \"Reportar algo\" no rodapé do menu, para a equipe avisar de um problema, e a tela de Feedbacks na Área Admin, com o que a equipe relatou e a nota que os clientes deram ao pedido." },
      { tipo: "novo", texto: "Depois de receber o pagamento, o PDV mostra a venda concluída com o botão de imprimir o comprovante, e só volta para a grade quando você toca em Concluir. Fechar o caixa e retirar ou colocar dinheiro também oferecem o comprovante." },
      { tipo: "novo", texto: "Desabilitar a venda de um produto direto na lista do Cadastro Produtos, sem apagar o cadastro. Ele some do PDV e volta quando você religa." },
      { tipo: "novo", texto: "Clientes mostram de onde vieram (frente de caixa ou delivery) e a data de aniversário, com filtros para separar os aniversariantes do mês." },
      { tipo: "novo", texto: "Reimprimir a via da produção pela comanda, o pedido pelo Delivery e o comprovante pelos Relatórios." },
      { tipo: "novo", texto: "Nas opções de escolha dá para definir como o preço é cobrado: somar cada opção, cobrar a mais cara (como pizza de dois sabores) ou cobrar a média. Também dá para escolher a mesma opção mais de uma vez, como o cheddar em dobro." },
      { tipo: "novo", texto: "Uma opção de escolha pode ser desligada por um tempo, no \"acabou hoje\", sem perder a configuração dela." },
      { tipo: "novo", texto: "O cardápio online mostra as opções de escolha de cada produto, e o cliente monta o pedido nelas, com busca quando a lista é grande." },
      { tipo: "novo", texto: "Retirada no local: o cliente pode escolher buscar o pedido no balcão, sem taxa de entrega. O estabelecimento liga essa opção em Delivery, Entrega e taxas." },
      { tipo: "novo", texto: "O cliente consegue pedir sem saber o CEP e acompanha os próprios pedidos na página \"Meus pedidos\", no mesmo aparelho, sem precisar de conta." },
      { tipo: "novo", texto: "Depois que o pedido chega, o cliente pode avaliar com uma nota e um comentário, que aparecem na tela de Feedbacks." },
      { tipo: "novo", texto: "O cadastro do cliente no delivery guarda a data de aniversário (opcional), e o cliente feito pelo delivery passa a aparecer na lista de Clientes." },
      { tipo: "novo", texto: "Aceite automático dos pedidos do delivery, para quem prefere não confirmar um por um. E a via da produção do pedido do delivery passou a sair sozinha na impressora quando ele chega, como já acontecia com o que o garçom lança pelo celular." },
      { tipo: "novo", texto: "Mensagem de WhatsApp pronta ao aceitar o pedido e ao sair para entrega, para o operador conferir e enviar ao cliente num toque." },
      { tipo: "novo", texto: "Ao importar produtos do PDV para o cardápio online, você escolhe quais entram. E, se quiser, todo produto novo do Cadastro Produtos já entra sozinho no cardápio online." },
      { tipo: "novo", texto: "Desabilitar um produto no Cadastro Produtos pode tirar ele também do cardápio online, se você ligar essa opção em Configurações, Delivery." },
      { tipo: "novo", texto: "No Delivery dá para criar um grupo de complementos (os extras) direto no cadastro do produto, sem trocar de tela." },
      { tipo: "novo", texto: "O pagamento dos entregadores sai do caixa como retirada registrada, e fica marcado o que já foi pago e o que ainda falta pagar." },
      { tipo: "novo", texto: "O cupom e a comanda mostram o que o cliente escolheu no combo (\"2x Cheddar\", \"1x Coca\"), e no editor de layout da comanda dá para ajustar a largura das colunas da lista de itens." },
      { tipo: "corrigido", texto: "Um item lançado pelo celular do garçom no mesmo instante em que o caixa mexia na comanda podia sumir da conta. Agora os dois lançamentos entram." },
      { tipo: "melhoria", texto: "Cancelar uma comanda passa a registrar o motivo e quem cancelou antes de ela sair da tela, e o banco guarda uma cópia da comanda como ela terminou." },
      { tipo: "melhoria", texto: "O telefone passou a ser obrigatório no pedido do delivery, para o estabelecimento conseguir falar com o cliente." },
      { tipo: "melhoria", texto: "Os valores em dinheiro são guardados com duas casas decimais em todo o banco de dados, o que evita diferença de um centavo no fechamento do caixa." },
      { tipo: "melhoria", texto: "Os valores em reais passaram a sair no formato brasileiro, com vírgula, no PDV e no cadastro de produtos." },
      { tipo: "melhoria", texto: "As comandas criadas pelo delivery não aparecem mais na grade do salão: elas são cuidadas no painel do Delivery." },
      { tipo: "melhoria", texto: "Cancelar uma venda passa a guardar o lançamento no Financeiro como cancelado, com quem cancelou e por quê, em vez de apagar." },
      { tipo: "interno", texto: "Integração das novidades de combos, delivery e feedback que estavam paradas desde setembro, trazidas para a organização atual do sistema, sem emoji e com as cores do estabelecimento. A atualização do banco de dados que elas pediam foi aplicada no dia 28." },
    ],
  },
  {
    data: "2026-11-26",
    titulo: "Cores do seu estabelecimento em todo lugar e datas no dia certo",
    itens: [
      { tipo: "novo", texto: "Relatório completo da reorganização do sistema, de 23 a 26 de novembro: o que mudou para quem usa, o que mudou por dentro e como cada etapa foi conferida.", anexo: { href: "/relatorios/reorganizacao-2026-11.pdf", rotulo: "Baixar o relatório (PDF)" } },
      { tipo: "novo", texto: "Página de novidades do sistema, em kora.codes/patchnotes, com tudo o que muda a cada atualização. O link fica no rodapé do site." },
      { tipo: "corrigido", texto: "No PDV do celular, a busca de produto passou a ignorar acento, como no resto do sistema: digitar \"cafe\" encontra \"Café\"." },
      { tipo: "corrigido", texto: "A data da compra, na Área Admin, aparecia um dia antes do escolhido. Agora mostra o dia certo." },
      { tipo: "corrigido", texto: "O vencimento do fiado, no detalhe do cliente, também aparecia um dia antes. Corrigido." },
      { tipo: "melhoria", texto: "A prévia do cupom em Configurações, Impressão, e a impressão pelo navegador usam as cores do seu estabelecimento." },
      { tipo: "melhoria", texto: "Reforçamos a segurança da impressão pelo navegador: só as cores válidas do seu estabelecimento entram no cupom." },
      { tipo: "melhoria", texto: "O aviso \"sem valor fiscal\" do cupom e a barra de força da senha seguem as cores do seu estabelecimento." },
      { tipo: "interno", texto: "Organização do sistema por assunto (nota fiscal, delivery, estoque, caixa, PDV, clientes, Console, cardápio, Configurações, impressão, mesas, Área Admin, cozinha, financeiro, relatório, Jarvas, importação de planilha, assinatura, ponte e login) e das rotas por tipo de acesso (site, Console, cardápio público e estabelecimento), sem mudança nas telas. Os programas da ponte e do importador de cardápio ganharam guia próprio, e a documentação técnica passou a descrever o sistema como ele está. A revisão final de qualidade e segurança da reorganização terminou, com os caminhos mais usados (abrir e fechar o caixa, vender, lançar pelo celular do garçom, vender sem internet, pedido pelo cardápio e cadastro no Console) testados de ponta a ponta, e os salvamentos que acontecem de uma vez só (combo, nota de compra, unidade de medida e subproduto) testados direto no banco. A página da Kora e as pautas ganharam conferência visual automática. As ferramentas de trabalho automático da equipe foram consertadas e passaram a fazer parte do projeto. Começou a integração das novidades de combos, delivery e feedback que estavam paradas desde setembro; elas entram no sistema quando estiverem prontas e conferidas." },
    ],
  },
  {
    data: "2026-11-25",
    titulo: "Sistema sem emoji, com ícones na cor do seu estabelecimento",
    itens: [
      { tipo: "melhoria", texto: "Os emojis saíram das telas, dos avisos e do cupom. No lugar entram ícones que seguem as cores do seu estabelecimento e aparecem iguais em qualquer aparelho." },
      { tipo: "corrigido", texto: "A observação do item no cupom saía como um quadrado na impressora térmica. Agora sai como \"Obs.:\"." },
      { tipo: "melhoria", texto: "A planilha de produtos não tem mais a coluna de emoji. Planilhas antigas continuam sendo aceitas, e a coluna é ignorada." },
    ],
  },
  {
    data: "2026-11-24",
    titulo: "Mesmas regras no computador e no celular",
    itens: [
      { tipo: "corrigido", texto: "O Financeiro no celular passa a mostrar também as contas já marcadas como vencidas." },
      { tipo: "corrigido", texto: "Na Cozinha do computador, pedido sem etapa definida volta a mostrar o botão \"Iniciar Preparo\"." },
      { tipo: "corrigido", texto: "No Estoque, saldo negativo passa a aparecer como em falta, e não mais como baixo. No celular, digitar uma contagem negativa não grava mais zero." },
      { tipo: "corrigido", texto: "O troco em dinheiro registrado no computador sai sempre em centavos exatos, igual ao celular." },
      { tipo: "melhoria", texto: "A busca por nome ignora acento em todo o sistema: digitar \"cafe\" encontra \"Café\"." },
      { tipo: "interno", texto: "Unificamos as regras de PDV, Delivery, Estoque, Clientes, Relatórios, Cozinha, Cardápio e Configurações entre computador e celular, sem mudar a aparência das telas." },
    ],
  },
  {
    data: "2026-11-23",
    titulo: "Salvamentos que nunca ficam pela metade",
    itens: [
      { tipo: "melhoria", texto: "Salvar um combo agora grava tudo de uma vez: se algo falhar no meio, nada fica pela metade." },
      { tipo: "corrigido", texto: "Importar nota fiscal de compra passou a ser tudo ou nada, e depois de uma falha dá para importar a mesma nota de novo." },
      { tipo: "corrigido", texto: "Salvar subproduto não cria mais um item duplicado quando você tenta de novo depois de uma falha." },
      { tipo: "corrigido", texto: "Excluir unidade de medida não diz mais \"excluída\" quando nada foi apagado. Agora a exclusão acontece por inteiro ou nada muda." },
      { tipo: "melhoria", texto: "Adicionar e remover unidade de medida aparece só para o administrador. O gerente vê a lista com um aviso de que só o administrador altera." },
      { tipo: "melhoria", texto: "Reforçamos a proteção da composição dos combos, que agora só a gerência altera." },
      { tipo: "melhoria", texto: "O PDV ficou mais leve: cada tela só se atualiza quando muda a informação que ela mostra." },
      { tipo: "interno", texto: "Reorganizamos a base do sistema em partes menores, sem mudar nada do que aparece na tela." },
    ],
  },
  {
    data: "2026-09-14",
    titulo: "Segurança reforçada",
    itens: [
      { tipo: "melhoria", texto: "Reforçamos a proteção dos dados do estabelecimento, conferindo tudo o que é gravado, inclusive o que fica guardado no aparelho durante a falta de internet." },
      { tipo: "corrigido", texto: "Corrigimos um defeito que impediria o reenvio automático das notas fiscais pendentes." },
      { tipo: "interno", texto: "Adicionamos revisões de segurança automáticas ao nosso processo de desenvolvimento." },
    ],
  },
  {
    data: "2026-09-11",
    titulo: "Saúde da operação no Console",
    itens: [
      { tipo: "novo", texto: "O Console da plataforma ganhou a aba \"Saúde da operação\", com notas fiscais recusadas ou paradas e erros de impressão por estabelecimento, os casos mais antigos primeiro." },
      { tipo: "corrigido", texto: "No Console, os botões de cada estabelecimento voltaram a ficar dentro do próprio cartão." },
      { tipo: "corrigido", texto: "A barra de abas do Console voltou a caber inteira na tela, sem rolagem." },
      { tipo: "melhoria", texto: "Os textos das telas ficaram mais simples de ler, com vírgula no lugar do travessão." },
      { tipo: "interno", texto: "Continuamos organizando o visual da tela de Notas Fiscais, sem mudança na aparência." },
    ],
  },
  {
    data: "2026-09-10",
    titulo: "Vendas sem internet guardadas com mais segurança",
    itens: [
      { tipo: "melhoria", texto: "As operações feitas sem internet ficam guardadas de forma mais segura no aparelho até a conexão voltar." },
      { tipo: "melhoria", texto: "O bloqueio após 5 tentativas erradas de login passa a ser controlado pelo sistema, e não mais pelo navegador." },
      { tipo: "melhoria", texto: "Cancelar uma venda fechada agora mantém o registro com o motivo do cancelamento, em vez de apagá-lo." },
      { tipo: "interno", texto: "Registramos as decisões do funcionamento sem internet e organizamos as listas das telas." },
    ],
  },
  {
    data: "2026-09-01",
    titulo: "Entrar e criar conta pela página da Kora",
    itens: [
      { tipo: "novo", texto: "Na página da Kora, o botão \"Entrar\" pergunta o endereço do estabelecimento e leva direto ao login dele." },
      { tipo: "novo", texto: "Quem ainda não é cliente pode pedir a própria conta pela página, informando o nome do negócio, o endereço desejado e o plano de interesse." },
      { tipo: "novo", texto: "O Console da plataforma ganhou a aba \"Pedidos de conta\": aprovar um pedido abre o cadastro do estabelecimento já preenchido." },
    ],
  },
  {
    data: "2026-08-24",
    titulo: "Layout da comanda e programa da impressora",
    itens: [
      { tipo: "novo", texto: "Nova aba \"Layout da comanda\" em Configurações, Impressão, com prévia ao vivo. Edite logo, endereço, CNPJ e mensagem final, e monte o papel bloco a bloco, escolhendo o que sai, alinhamento, tamanho e negrito." },
      { tipo: "novo", texto: "Botão para baixar o programa da impressora na tela de Impressão e na aba \"Pedidos sem Internet\", com a instrução de descompactar o arquivo antes de abrir." },
      { tipo: "corrigido", texto: "A etiqueta de itens e o tempo no cartão da comanda não ficam mais brancos em paletas claras." },
      { tipo: "melhoria", texto: "Na página da Kora, o pedido de demonstração passou a ser registrado de verdade, a confirmação diz o próximo passo e os campos do formulário ficaram legíveis." },
      { tipo: "corrigido", texto: "Na página da Kora, o quadro \"Seu plano\" não some mais por baixo do menu ao rolar." },
      { tipo: "melhoria", texto: "Reforçamos a proteção do sistema no navegador." },
      { tipo: "interno", texto: "Organizamos onde o programa da impressora fica guardado para download." },
    ],
  },
  {
    data: "2026-08-23",
    titulo: "Permissões e proteção de dados reforçadas",
    itens: [
      { tipo: "melhoria", texto: "Reforçamos a proteção dos dados entre estabelecimentos." },
      { tipo: "melhoria", texto: "Emitir e reenviar nota fiscal fica restrito a caixa, gerente e administrador. O garçom deixa de ver vendas, fechamentos e a configuração fiscal." },
      { tipo: "melhoria", texto: "A página de pedidos no celular do garçom, usada quando a internet cai, ficou mais protegida." },
      { tipo: "melhoria", texto: "O Delivery ficou mais protegido contra pedidos falsos em sequência." },
      { tipo: "interno", texto: "Reforços adicionais de segurança nos bastidores." },
    ],
  },
  {
    data: "2026-08-22",
    titulo: "Botão de dinheiro do caixa mais limpo",
    itens: [
      { tipo: "melhoria", texto: "O botão \"Retirar / Colocar Dinheiro\" do caixa passa a mostrar só o texto, sem ícone." },
      { tipo: "interno", texto: "Preparamos o lugar e as instruções do programa da impressora para quem for instalá-lo." },
    ],
  },
  {
    data: "2026-08-20",
    titulo: "Impressão sem internet mais confiável",
    itens: [
      { tipo: "corrigido", texto: "Na impressão de pedidos sem internet, nomes com acento não saem mais trocados por pontos de interrogação na comanda." },
      { tipo: "melhoria", texto: "O programa da impressora não fecha mais sozinho quando algo dá errado, e uma reimpressão que falhou volta para a fila." },
      { tipo: "novo", texto: "O painel do programa avisa quando o firewall do computador está bloqueando o celular do garçom e oferece um botão para liberar." },
    ],
  },
  {
    data: "2026-08-18",
    titulo: "Notas fiscais e importação mais seguras",
    itens: [
      { tipo: "melhoria", texto: "Reforçamos a segurança das notas fiscais emitidas." },
      { tipo: "corrigido", texto: "Importar cardápio em PDF não trava mais a tela com arquivos muito grandes." },
      { tipo: "melhoria", texto: "As mensagens de erro da nota fiscal e da importação passam a explicar o problema, sem mostrar detalhes técnicos." },
      { tipo: "interno", texto: "Removemos acessos de teste antigos e melhoramos a ferramenta interna de pautas da equipe Kora." },
    ],
  },
  {
    data: "2026-08-17",
    titulo: "Grade de produtos do PDV corrigida",
    itens: [
      { tipo: "corrigido", texto: "A grade de produtos do PDV voltou a receber todo o seu ajuste de layout." },
      { tipo: "melhoria", texto: "Reforçamos a segurança da importação de planilhas." },
      { tipo: "interno", texto: "Atualizamos as bases do sistema e ajustamos a ferramenta interna de pautas da equipe Kora." },
    ],
  },
  {
    data: "2026-08-15",
    titulo: "Toda venda dá baixa no estoque",
    itens: [
      { tipo: "corrigido", texto: "Produtos cadastrados pelo sistema não descontavam o estoque na venda. Agora toda venda dá baixa, e o Estoque mostra a situação real desde o cadastro." },
      { tipo: "melhoria", texto: "Quando várias baixas de estoque falham na mesma venda, o Jarvas mostra um único alerta sobre o problema geral, em vez de um cartão por produto." },
      { tipo: "interno", texto: "Padronizamos a cor de atenção para seguir o tema do estabelecimento e deixamos os testes mais confiáveis." },
    ],
  },
  {
    data: "2026-08-13",
    titulo: "Ferramenta interna da equipe Kora",
    itens: [
      { tipo: "interno", texto: "Criamos uma ferramenta interna para a equipe Kora organizar suas pautas, sem efeito no seu sistema." },
    ],
  },
  {
    data: "2026-08-10",
    titulo: "Vinte correções vindas do teste manual",
    itens: [
      { tipo: "corrigido", texto: "A tela de assinatura bloqueada não aparece mais por engano logo após o login, e o PDV não congela mais quando a conexão demora a responder." },
      { tipo: "corrigido", texto: "Falha ao emitir NFC-e agora aparece com uma mensagem clara, sem detalhes técnicos." },
      { tipo: "corrigido", texto: "Insumos internos e produtos sem preço não aparecem mais no cardápio público." },
      { tipo: "corrigido", texto: "O navegador não preenche mais sozinho a senha de aprovação do gerente." },
      { tipo: "corrigido", texto: "Os produtos sem estoque do PDV agora batem com o Estoque, e Produtos e Estoque não aparecem vazios logo após o login." },
      { tipo: "corrigido", texto: "O cadastro de novo usuário não vem mais preenchido com o login do administrador, e o campo de troco não aceita valor negativo." },
      { tipo: "melhoria", texto: "O telefone do cliente passa a ser validado, e o CPF fica oculto por padrão, visível só para gerente ou administrador." },
      { tipo: "novo", texto: "Aviso dois minutos antes de a sessão expirar por inatividade, com o botão \"Continuar conectado\"." },
    ],
  },
  {
    data: "2026-08-07",
    titulo: "Melhoria no nosso jeito de trabalhar",
    itens: [
      { tipo: "interno", texto: "Passamos a detalhar cada pedido com perguntas antes de construir, para entregar exatamente o que foi pedido." },
    ],
  },
  {
    data: "2026-08-03",
    titulo: "Console mais rápido para cadastrar e cobrar",
    itens: [
      { tipo: "melhoria", texto: "A lista de estabelecimentos do Console ganhou atalho por plano, marca de quem está sem mensalidade, endereço visível e buscável, e carregamento por partes." },
      { tipo: "novo", texto: "O cadastro de estabelecimento aceita a mensalidade combinada, a escolha do endereço do cardápio e sugere o usuário a partir do nome do responsável. Um botão gera a senha provisória e avisa se ela for fraca." },
      { tipo: "novo", texto: "Cartão de primeiro acesso logo após o cadastro, com o endereço do estabelecimento e botão para copiar. Também dá para copiar o acesso de quem já existe." },
      { tipo: "novo", texto: "Prévia do cardápio direto do cartão do estabelecimento no Console." },
      { tipo: "melhoria", texto: "Quando o usuário escolhido já está em uso, o Console sugere outro livre em um clique." },
      { tipo: "melhoria", texto: "As janelas do Console perguntam antes de descartar um cadastro pela metade, fecham com Esc ou clique fora e funcionam bem pelo teclado." },
      { tipo: "melhoria", texto: "O Console avisa quando a internet cai, trava o que não dá para fazer e se atualiza sozinho quando a conexão volta. Também ficou fácil de usar no celular." },
      { tipo: "interno", texto: "As cores do Console e do módulo fiscal passam a seguir o tema, sem mudança visível, e ganhamos mais testes." },
    ],
  },
  {
    data: "2026-08-02",
    titulo: "Sangria e suprimento no caixa",
    itens: [
      { tipo: "novo", texto: "O caixa passa a registrar sangria e suprimento, o dinheiro que sai e entra na gaveta no meio do turno. O fechamento soma esses valores, e acima do limite definido em Configurações a retirada pede a senha de um gerente." },
      { tipo: "novo", texto: "No Console, dá para ligar e desligar adicionais, como NF-e e TEF, para cada estabelecimento." },
      { tipo: "melhoria", texto: "A lista do Console mostra a situação da cobrança e o vencimento de cada estabelecimento, ordena por urgência e tem busca por nome e filtro por situação." },
      { tipo: "novo", texto: "Registrar pagamento e ver o histórico de pagamentos direto do cartão do estabelecimento no Console." },
      { tipo: "melhoria", texto: "O Console lembra a aba, o filtro e o período escolhidos ao recarregar a página." },
      { tipo: "melhoria", texto: "No primeiro dia, com o cardápio ainda vazio, o PDV explica o que fazer e aponta para o cadastro de produtos." },
      { tipo: "corrigido", texto: "Bordas que sumiam voltaram a aparecer, como a borda vermelha de senha errada, e os campos do Delivery voltaram a se destacar ao receber o clique." },
      { tipo: "interno", texto: "Separamos o visual do PDV, do Delivery e do Relatório para seguir as cores de cada estabelecimento, e conferimos a documentação." },
    ],
  },
  {
    data: "2026-08-01",
    titulo: "Assinatura, identidade e Console",
    itens: [
      { tipo: "novo", texto: "No Console, a assinatura de um estabelecimento é renovada registrando o pagamento." },
      { tipo: "novo", texto: "Aba \"Uso e faturamento\" no Console, com faturamento, pedidos, ticket médio e última venda de cada estabelecimento em 7, 30 ou 90 dias." },
      { tipo: "novo", texto: "Histórico de pagamentos da assinatura no Console, com opção de cancelar um pagamento lançado por engano informando o motivo." },
      { tipo: "novo", texto: "Aba \"Minha assinatura\" em Configurações, para gerente e administrador verem se estão em dia, o plano e os pagamentos feitos." },
      { tipo: "novo", texto: "Aba \"Identidade\" em Configurações: o administrador define o nome de exibição e o logo do estabelecimento, com prévia antes de salvar." },
      { tipo: "corrigido", texto: "O botão de prévia do cardápio agora abre o cardápio do seu estabelecimento." },
      { tipo: "corrigido", texto: "Quando a baixa de estoque falha, o Jarvas avisa no painel em vez de mostrar um saldo estimado." },
      { tipo: "interno", texto: "Mais uma conferência automática na suíte de testes." },
    ],
  },
];

/**
 * Data da nota ("AAAA-MM-DD") por extenso, sem passar pelo fuso horário:
 * `new Date("AAAA-MM-DD")` é meia-noite UTC, que no Brasil ainda é o dia
 * anterior.
 *
 * @param {string} dia - "AAAA-MM-DD"
 * @returns {string} ex.: "26 de novembro de 2026"
 */
export function dataPorExtenso(dia) {
  const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho",
    "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const [ano, mes, d] = String(dia ?? "").split("-").map(Number);
  if (!ano || !mes || !d || mes > 12) return "";
  return `${d} de ${MESES[mes - 1]} de ${ano}`;
}
