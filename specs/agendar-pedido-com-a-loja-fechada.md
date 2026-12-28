# Rodada 300: agendar pedido no cardápio online com a loja fechada

## 1. Escopo
O cliente abre o cardápio online à noite, a loja está fechada, e hoje ele lê "está fechado agora" e vai embora. O que
muda:

- **Toda loja com horário automático diz quando abre**, no selo e no aviso do cardápio: "Abre hoje às 18:00", "Abre
  amanhã às 11:00", "Abre segunda às 11:00". Sem horário automático, o texto é o de antes.
- **A loja que quiser aceita pedido agendado.** Chave "Agendar com a loja fechada" na aba Delivery, Entrega, desligada
  por padrão, com o prazo: hoje e amanhã, até 3 dias ou até 7 dias. Sem o horário automático preenchido ela não liga:
  diz o que falta e leva até lá.
- **O cliente** monta a sacola normalmente e, depois da entrega ou retirada, escolhe o dia e a hora numa lista de 30 em
  30 minutos. O botão final diz o que vai acontecer ("Agendar para amanhã, 11:30"). A confirmação e o Meus pedidos
  mostram o dia e a hora.
- **A loja** recebe o pedido em **Agendados** (computador e celular), na ordem do horário, com o dia e a hora grandes.
  Ele não cria comanda, não vai para a cozinha e não imprime. Na hora de começar (o horário marcado menos o tempo de
  preparo) o app avisa com o som e o aviso do pedido novo, e **Começar o preparo** faz tudo num toque. O atrasado fica
  em destaque e avisa de novo quando o app abre.
- **No banco**: migration `20270420_agendar_pedido_do_delivery.sql`.

Por que cada tela é intuitiva:
- **Cardápio fechado:** a frase responde a pergunta que a pessoa tem ("que horas abre?") e, na loja que agenda, convida
  a continuar. O caminho até o pagamento é o mesmo de sempre, com um passo a mais.
- **Escolher o dia e a hora:** dois toques com o polegar, o dia em palavras ("Hoje", "Amanhã", "Sábado, 26/12") e as
  horas em botões grandes. Só aparece horário que a loja aceita, então não há o que digitar nem o que errar, e o botão
  de seguir fica sempre à vista, só acende com a escolha feita e diz qual ela é ("Seguir com amanhã, 11:30"), também com
  outro dia aberto. A madrugada é dita ("00:30 da madrugada"), porque
  00:30 de sábado é a noite de sexta.
- **Pagamento:** o horário escolhido aparece ao lado do total, com "Trocar o horário", e o botão repete para quando é.
  Se a loja abre no meio, a tela diz, e a pessoa decide com um botão que diz o que faz.
- **Aba Entrega:** a chave fica junto das outras opções, não deixa errar (sem horário, não liga e mostra o caminho) e já
  vale com o prazo mais curto.
- **Agendados:** a hora é a maior coisa do cartão, a frase diz o que falta fazer ("Começar hoje às 11:00", "Hora de
  começar", "Atrasado, era para começar há 12 min"), e há um botão só. A tela só pergunta quando há o que decidir:
  muito antes da hora, ou quando algo do pedido acabou, dito pelo nome.

## 2. Fora de escopo
- Agendar com a loja aberta ("quero para mais tarde") e limite de pedidos por horário: próximos passos (seção 8).
- Pagamento antecipado: continua na entrega ou na retirada. Tarefa agendada no servidor e serviço pago: nenhum.
- A chave nas Configurações do computador e do celular (`DeliveryTab.jsx`, `SecaoDelivery.jsx`): fora do território
  desta rodada (seção 8).
- `supabase/functions`, Jarvas, manuais, notas de atualização, backlog, pendências e histórico do loop: integração.
- Aplicar a migration no Supabase.

## 3. Origem e decisões que este item honra
- Pedido do dono (2026-12-24): "Sim, pode começar as duas novidades". Roda junto com a 301 (QR Code na mesa).
- CLAUDE.md: intuitividade, sem travessão nem emoji na tela, regra pura com teste, banco isolado por estabelecimento,
  custo zero.

**Decisões tomadas aqui:**

- **Quem calcula os horários é o banco, uma vez só.** A orientação previa a conta nas duas pontas. O cardápio já vem do
  banco e a conferência é dele; duplicar a conta em JavaScript criaria a terceira cópia da regra do horário. O
  `cardapio_publico` manda a lista pronta, na hora da loja, e a `criar_pedido_delivery` procura o horário escolhido
  nessa mesma lista (`delivery_janelas`). A tela não usa o relógio nem o fuso do celular. O **caso de teste comum**
  existe: os casos (15, e 19 desde o ajuste 1) moram no cenário 180, e `agendamento.test.js` lê o mesmo texto e confere cada um com a regra de
  abertura do app (`deliveryDeveEstarAberto`).
- **O que isso custa ao cardápio:** só com a loja fechada, uns 10 milissegundos a mais por leitura (a conferência do
  nome do fuso, que o banco já fazia uma vez) e no máximo 3,4 KB, com 7 dias de loja aberta quase o dia todo. Com a loja
  aberta, nada.
- **O horário é comparado como texto** (`{"dia", "hora"}` contra a lista), nunca convertido: data malfeita não vira erro
  de conversão nem horário aproximado.
- **O primeiro horário respeita o preparo a partir da abertura**, arredondado para a próxima meia hora cheia (abre
  11:00, preparo 40: 12:00). O último é antes de fechar.
- **Status novo `agendado`, com a hora numa coluna**, e não `recebido` com a hora do lado:

  | O que a aba antiga do caixa faz | `agendado` (escolhido) | `recebido` com a hora do lado |
  | --- | --- | --- |
  | Avisa como pedido novo | Não | Sim, à noite, sem dizer que é para amanhã |
  | Oferece "Aceitar e preparar" | Não | Sim. O banco poderia recusar, com "Não foi possível atualizar o pedido" |
  | Deixa imprimir a via | Não no computador nem no celular | Sim, pelo Reimprimir |
  | Mostra o pedido | Celular: em Recebidos, escrito "agendado", só com Cancelar. Computador: conta em "1 pedido em andamento", sem cartão | Sim, como pedido novo |
  | Quebra | Não | Não |

  Medido rodando o código da base desta rodada com um pedido agendado na lista. O ponto fraco é o computador na versão
  antiga, que conta o pedido e não desenha o cartão. Foi aceito porque a outra opção engana: o cartão de "Novo pedido"
  com a via na mão faz a cozinha preparar na véspera, e isso não tem volta. A chave só se liga pela versão nova, e a
  aba antiga mostra o aviso de versão nova e troca sozinha quando fica escondida. A ordem de publicação trata do resto.
- **O banco não deixa começar por fora.** `agendado` só vai para `em_preparo` com a comanda já criada
  (`delivery_status_transicao_check`), que é o que a `comecar_pedido_agendado` faz, e a mudança direta na tabela é
  recusada para qualquer funcionário (`delivery_pedido_so_operacao`, ajuste 3): a comanda exigida, quem tem token de caixa
  também cria. O id da comanda é sorteado ao começar, e até lá o pedido o guarda nulo.
- **O freio do agendado conta o que está em aberto** (ajuste 3): três por aparelho e vinte em doze horas
  por endereço de rede, em cada loja. Sem teto por loja, porque com ele uma pessoa fecharia a agenda para os clientes de
  verdade. A impressão do endereço do agendado dura doze horas, e não uma; o endereço continua sem ser guardado.
- **A comanda fica guardada pronta** no pedido (`comanda_agendada`), montada pelo mesmo código do pedido normal, e quem
  grava em `pending` é uma função só (`delivery_lancar_comanda`). O carimbo do lançamento é trocado pela hora de
  começar, porque é por ele que a via sai na impressora. Começado ou cancelado, a cópia é apagada.
- **A hora de começar é gravada no pedido** (`comecar_em`), com o tempo de preparo da hora do pedido. Assim o aviso não
  depende de ler a configuração em qualquer tela, nem de dado que precisaria morrer na troca de login.
- **`created_at` vira a hora em que o pedido entrou em preparo**, e a hora do cliente fica em `agendado_em`. O quadro, o
  Fechamento, o pagamento de entregador, o relatório e o tempo médio de entrega contam por `created_at`: com a hora do
  cliente, o pedido feito na quinta para o sábado sairia do fechamento do sábado, e a entrega "demoraria" dois dias.
- **O número é do dia para o qual o pedido é** (feito dia 24 para o dia 26: `261226-001`). A cozinha e o entregador
  chamam pelo final, e um "003" de anteontem confundiria com o "003" do dia.
- **O agendado não toca quando chega.** O aviso é para agir, e não há o que fazer com ele na véspera.
- **A loja abriu ou fechou com o cliente na tela** (`situacaoDoHorario`): o marcado continua marcado, e a página e o
  banco aceitam mesmo com a loja já aberta, enquanto der tempo de preparar (ajuste 1); só vai para agora com "Quero para
  agora". Sem nada marcado, a loja que abriu
  recebe para agora, avisado no pagamento. Horário recusado ou que saiu da lista trava o envio até a pessoa responder, também para o
  toque duplo no botão não virar pedido para agora.
- **O que acabou é avisado antes, pelo nome**, e a comanda vai inteira se a pessoa mandar. A escolha é procurada pelo id
  e, como salvar o produto troca o id das opções de lista, também pelo nome.
- **Quem começa** é quem aceita pedido hoje no banco (caixa, gerente, administrador), agora também ativo no cadastro, em
  qualquer tela (ajuste 1). No cartão do computador, os outros botões continuam sendo da gerência.
- **Mais de 15 minutos antes da hora, a tela pergunta**: começar imprime e não tem volta.

**Onde o status do delivery é lido, e o que acontece com `agendado`:**

| Onde | O que faz |
| --- | --- |
| `delivery_status_transicao_check` | Ganha a transição, com a comanda exigida |
| `delivery_pedido_so_operacao` (o que o app muda direto na tabela) | Recusa `agendado` para `em_preparo`: só pela função |
| `registrar_venda_delivery` e a baixa de estoque (20270306) | Só `saiu_entrega` e `entregue`: não muda |
| `delivery_cancelado_limpa_espelho` | Sem comanda, não apaga nada: não muda |
| `delivery_rate_limit_check` | Conta por `created_at`, sem olhar status: vale igual. O agendado tem o freio dele por cima, `delivery_freio_do_agendado` |
| `meus_pedidos_delivery` | Devolve o status e, só no agendado, o dia e a hora |
| `registrar_feedback_cliente` | Não olha status, e a tela não oferece a avaliação no agendado |
| Retrato do Jarvas (20270221) e `supabase/functions` | Não leem `delivery_pedidos`; o retrato lê vendas |
| `pending` (Cozinha, caixa, impressão, comandas abertas) | O agendado não está lá |
| Quem lê `pending_id` (nulo no agendado): `delivery_cancelado_limpa_espelho` e `registrar_venda_delivery` | O primeiro já saía sem fazer nada com ele nulo; o segundo só age depois de sair para entrega. O app o lê da tabela e não usa; `cancelar_comanda` e Meus pedidos não olham para ele |
| `STATUS_FLUXO`, `proximoStatus`, `rotuloAcao` | Fica de fora: não avança pelo botão de sempre |
| `detectarNovosPedidos` | Só `recebido` e `em_preparo`: não avisa como novo |
| `listarPedidosDelivery` sem janela (Fechamento, entregadores, relatório) | Passa a pedir ao banco tudo menos `agendado` |
| Contagens do quadro e do celular | "2 pedidos em andamento, 1 agendado"; fora de "pedidos hoje" |
| `pedidoAntigo` (Pedir de novo) | Conta da hora marcada |

## 4. Arquivos afetados
- `supabase/migrations/20270420_agendar_pedido_do_delivery.sql` (nova): 1 coluna em `config_delivery`, 4 em
  `delivery_pedidos`; funções novas `delivery_faixas_do_horario`, `delivery_janelas`, `delivery_dia_e_hora`,
  `delivery_abertura`, `delivery_lancar_comanda`, `delivery_freio_do_agendado`, `delivery_em_falta`,
  `comecar_pedido_agendado`; recriadas da última definição `cardapio_publico` (20270307), `criar_pedido_delivery`
  (20270302), `meus_pedidos_delivery` (20270303), `delivery_status_transicao_check` e `delivery_pedido_so_operacao`
  (20270207).
- `scripts/cenarios-banco/180-agendar-pedido-do-delivery.sql` (novo) e a linha da reaplicação em `rodar.sh`;
  `supabase/schema.sql` (trecho do delivery).
- `src/lib/agendarPedidoDeliverySqlGuard.test.js` (novo); `pedirDeNovoSqlGuard.test.js` (a coluna nova em Meus pedidos).
- Regras e dados: `regras/agendamento.js` (novo), `regras/deliveryAlertas.js`, `regras/pedirDeNovo.js`,
  `regras/admin.js`, `dados/deliveryPedidos.js`, `dados/pedido.js`, `dados/admin.js`, `delivery.js`.
- Loja: `componentes/HorarioAgendado.jsx` e `componentes/ComecarPreparo.jsx` (novos, do computador e do celular),
  `desktop/AgendamentoDaLoja.jsx` (novo), `desktop/AbaEntrega.jsx`, `desktop/AbaPedidos.jsx`, `desktop/CardPedido.jsx`,
  `desktop/DeliveryView.css`, `hooks/useMontarCentralPedidosDelivery.js`,
  `src/pages/mobile/modulos/delivery/DeliveryModulo.jsx` e `.css`. Dos ajustes, os arquivos novos estão na seção de cada um.
- Cardápio: `QuandoReceber.jsx` e `HorarioDoPedido.jsx` (novos), `CardapioPage.jsx`, `CheckoutEntrega.jsx`,
  `CheckoutPagamento.jsx`, `Confirmacao.jsx`, `MeusPedidos.jsx` e os `.css`.
- Os testes de cada um; quatro testes antigos da aba Entrega e do painel ganharam o roteador em volta, porque a chave
  tem um link.
- `docs/03_REGRAS_DE_NEGOCIO/DELIVERY.md` e este spec.

## 5. Critérios de aceite
1. A loja fechada com horário automático diz quando abre, e sem ele fica como antes. Prova: cenário 180, blocos 1 e 2;
   "a loja fechada diz quando abre" em `CardapioPage.agendar.test.jsx`; "quando abre, na frase do cardápio" em
   `agendamento.test.js`.
2. A chave nasce desligada, só aceita os três prazos, só a gerência da loja muda, e só liga com o horário preenchido.
   Prova: cenário 180, bloco 9; `AbaEntrega.agendamento.test.jsx`.
3. Os horários oferecidos cabem nas faixas, com o preparo a partir da abertura, no fuso da loja, inclusive na faixa que
   vira a meia-noite, e só até o último dia aceito. Prova: 19 casos do bloco 1, mais 60 horários sorteados comparados
   com `delivery_aberto_agora`; os mesmos casos em `agendamento.test.js`.
4. O banco recusa horário inventado, passado, longe demais, malfeito, com o agendamento ou o horário desligado, e não
   grava nada. Prova: cenário 180, bloco 4 (12 formas).
5. O agendado não cria comanda, também com o aceite automático. Prova: cenário 180, bloco 3; a guarda.
6. O cliente faz o pedido inteiro, escolhe o dia e a hora, e vê isso no botão, na confirmação e em Meus pedidos.
   Entrega e retirada. Prova: "o cliente faz o pedido inteiro..." em `CardapioPage.agendar.test.jsx`;
   `QuandoReceber.test.jsx`; `MeusPedidos.test.jsx`; cenário 180, bloco 3.
7. A loja abre ou fecha no meio: o marcado não vai para agora sozinho, nem o contrário, e a sacola fica. Prova: "a loja
   abre com o cliente na tela", "a loja fecha com o cliente na tela" e "o horário escolhido deixa de valer" na página;
   bloco 4.
8. Mensalidade bloqueada, pedido mínimo, o que acabou e o freio por aparelho valem para o agendado. Prova: bloco 5.
9. Grupo Agendados na ordem do horário, com dia e hora, fora das contagens. Prova: `AbaPedidos.agendados.test.jsx`,
   `DeliveryModulo.agendados.test.jsx`, `pedidosAgendados.test.js`.
10. Na hora de começar, som e aviso uma vez, em qualquer tela; o atrasado avisa quando o app abre e fica até alguém
    agir. Prova: `ProvedorPedidosDelivery.agendado.test.jsx`.
11. Começar cria a comanda igual à do pedido normal, com o carimbo de agora, e dois aparelhos juntos criam uma só.
    Prova: bloco 6 (compara a linha inteira de `pending` com a de um pedido igual feito com a loja aberta, menos o nome,
    que leva a hora desde o ajuste 1; duas conexões ao mesmo tempo).
12. Garçom, desligado, sem cadastro, outra loja, visitante e loja bloqueada não começam; quem é desligado enquanto
    espera também não. Prova: blocos 2 e 6. Nem por fora: critério 32.
13. O que acabou ou saiu é avisado pelo nome e nada é gravado até a pessoa mandar. Prova: bloco 7 (nove situações);
    `ComecarPreparo.test.jsx`.
14. Cancelar é o de sempre, também pela tela antiga. Prova: bloco 8; "cancela com os dois toques de sempre".
15. O agendado que não começou não entra em Fechamento, entregadores nem relatório; depois de entregue vira uma venda, no
    preço da hora do pedido, no dia do preparo. Prova: "o Fechamento e o relatório..." em `pedidosAgendados.test.js`;
    bloco 6.
16. As funções copiadas não perderam nada. Prova: a guarda compara linha a linha com a definição de origem; os outros
    cenários do delivery continuam verdes; a migration aplica duas vezes.
17. App novo com o banco antigo: o quadro, a configuração e o cardápio funcionam, e a chave trava dizendo por quê. Prova:
    `colunasNovasAusentes.test.js`; "com o banco ainda sem a 20270420".

Do ajuste 1 da revisão:

18. O Caixa padrão (`getPermissions("caixa")`, sem o Delivery) ouve e vê a hora de começar em qualquer tela, no
    computador e no celular, e começa dali. O pedido de sempre não toca para ele, e nada o leva à tela que ele não abre.
    Prova: `AvisoDeAgendados.test.jsx`; cenário 180, bloco 6 ("o caixa lê os agendados da loja dele, para o aviso da
    hora", e o de outra loja e o garçom não leem).
19. O aviso do Caixa não se perde: o X encolhe para uma faixa que reabre, o próximo pedido abre de novo, e o que foi
    começado ou cancelado em outro aparelho sai sozinho, mesmo com o tempo real caído. Prova: `AvisoDeAgendados.test.jsx`.
20. No quadro do computador, quem o banco deixa começar tem o botão, e só ele: cancelar e avançar continuam da gerência.
    Prova: "o Caixa com o Delivery liberado começa daqui também" em `AbaPedidos.agendados.test.jsx`; a guarda compara a
    lista de cargos do app com a do banco.
21. Com a loja aberta, o banco só aceita o horário que ainda dá tempo de preparar, com cinco minutos de folga. Prova:
    cenário 180, quatro casos novos no bloco 1, o sorteio, e "nenhum pedido nasce atrasado" no bloco 4; a guarda confere
    que a folga é a do "Atrasado" da tela.
22. A folha do horário só diz que a loja abriu quando ela abriu. Se parou de agendar, diz isso e quando abre, e não segue
    para o pagamento. Prova: `QuandoReceber.test.jsx`; "a loja desligou o agendamento com ele escolhendo o horário" e
    "desligou antes, na folha da entrega" em `CardapioPage.agendar.test.jsx`.
23. O Gerente padrão lê a quem pedir o horário, em vez do botão que não leva a lugar nenhum; a chave diz para atualizar os
    outros computadores antes de ligar, com que login deixar o sistema aberto e o que fazer antes de um feriado. Prova:
    `AbaEntrega.agendamento.test.jsx`.
24. Falhou ao começar: a tela relê a lista, no computador, no celular e no aviso. Prova: "falhou ao começar" nos dois
    testes de agendados; "cancelado em outro aparelho" em `AvisoDeAgendados.test.jsx`.
25. A comanda diz para que hora é, e isso sai na via, na reimpressão e na Cozinha. Prova: cenário 180, blocos 3 e 6; "a
    comanda leva a hora marcada no nome, e cabe na largura do papel de 58 mm" em `agendamento.test.js`;
    `BotaoReimprimirPedido.test.jsx`.

Do ajuste 2 da revisão:

26. O aviso encolhido não cobre nada: é uma faixa no fluxo da página, a tela começa abaixo dela e continua terminando no
    fim do aparelho, com o rodapé à vista. O Voltar, o Sair, o Saldo do dia e a mesa da comanda respondem, no computador
    e no celular, e a venda montada na tela Cobrar não se perde. Prova: "o aviso encolhido não atrapalha o que está
    embaixo" em `AvisoDeAgendados.test.jsx`; `avisoPorCimaDaTelaGuard.test.js`; o roteiro no navegador, na seção do
    ajuste.
27. A caixa fixa em volta dos avisos não recebe toque, só o que se vê dentro dela, também no aviso de pedido novo de quem
    abre o Delivery. O recado que só se lê deixa o toque passar. Prova: `avisoPorCimaDaTelaGuard.test.js`.
28. A leitura vazia só tira o pedido do aviso com prova: sessão que não vale, sessão de outra loja, mensalidade bloqueada
    e cargo que não lê deixam a lista como estava, e a loja sem agendado não paga pergunta a mais por minuto. Prova: "a
    leitura vazia só tira o pedido da tela com prova" em `AvisoDeAgendados.test.jsx`.
29. O pedido que a pessoa acabou de começar sai do aviso na hora, mesmo que a releitura falhe. Prova: "mas o que começou
    aqui sai na hora, sem esperar a releitura", no mesmo arquivo.
30. Na loja que confirma pelo WhatsApp, começar pelo aviso do Caixa oferece a mesma mensagem do quadro, uma por cliente,
    até a pessoa avisar ou fechar. Quem não usa não vê nada, e o que outro aparelho começou não oferece de novo. Prova:
    "a confirmação ao cliente na loja que usa o WhatsApp" em `AvisoDeAgendados.test.jsx`; cenário 180, bloco 6 ("o caixa
    lê o que a confirmação ao cliente mostra", e o da loja B não).

Do ajuste 3 da revisão:

31. Com a faixa na tela, o Finalizar comanda fica inteiro e no mesmo lugar, com 60 produtos e uma comanda aberta, em
    1366x657, 1366x768 e 1920x1080, e nenhuma tela do computador ou do celular corta mais do que sem ela. Tela nova com a
    altura da janela reprova a suíte se não descontar a faixa. Prova: o roteiro no navegador, na seção do ajuste; "toda
    tela com a altura da janela desconta a faixa" em `avisoPorCimaDaTelaGuard.test.js`.
32. Ninguém começa o agendado por fora da função, nem com uma comanda plantada, nem sendo o gerente ativo, e a comanda
    plantada em qualquer loja não trava o Começar. A cozinha recebe a comanda inteira. Prova: cenário 180, bloco 6 ("o
    caixa desligado planta uma comanda vazia, e mesmo assim não começa por fora", "nem o gerente ativo, pela API" e "a
    cozinha recebe a comanda inteira") e "6, de novo: a comanda plantada na loja B"; a guarda compara a
    `delivery_pedido_so_operacao` com a de origem.
33. Um aparelho deixa em aberto no máximo três agendados em cada loja, e cada endereço de rede marca vinte em doze horas.
    Começar ou cancelar libera a vaga do aparelho, a do endereço só volta com o tempo, o telefone não entra na conta, a loja B não conta, o pedido para agora não muda e a rajada
    simultânea não passa. Prova: cenário 180, "5" e "5, de novo: uma pessoa e a noite inteira", e a corrida no fim; "uma
    pessoa não junta agendados falsos a noite toda" na guarda.
34. O cliente recusado lê o porquê no pagamento, com a sacola e o horário como estavam, e o mesmo botão manda quando a vaga
    volta. Prova: "o cliente já tem três pedidos agendados" em `CardapioPage.agendar.test.jsx`.
35. Sem a resposta do banco ao começar, a tela não afirma o que não sabe. O segundo toque conta como começado ali, com o
    WhatsApp do cliente, e quando o pedido sai da lista ela confere a etapa dele antes de dizer que começou ou que foi
    cancelado. Prova: "a resposta que se perdeu ao começar" em `AvisoDeAgendados.test.jsx`; "a resposta se perdeu" em
    `AbaPedidos.agendados.test.jsx` e em `DeliveryModulo.agendados.test.jsx`; `pedidosAgendados.test.js`.
36. Quando algo do pedido acabou, quem não cancela dali lê a quem pedir. Prova: "quem não pode cancelar lê o que fazer se o
    cliente desistir" em `ComecarPreparo.test.jsx`; "o Caixa, que não cancela daqui, lê a quem pedir" em
    `AbaPedidos.agendados.test.jsx`.
37. O botão da folha do horário diz a escolha, também com outro dia aberto, e o da folha da entrega diz o próximo passo.
    Prova: "o botão de seguir diz o que foi escolhido" em `QuandoReceber.test.jsx`; "na folha da entrega o botão diz o
    próximo passo, e muda quando a loja abre" em `CardapioPage.agendar.test.jsx`.

## 6. Edge cases
- **Madrugada:** 00:30 de sábado, da faixa de sexta, aparece no sábado como "00:30 da madrugada". A que cairia depois do
  último dia aceito fica de fora.
- **Preparo maior que o tempo aberto:** nenhum horário cabe, o cardápio só diz quando abre, e a aba Entrega avisa.
- **Loja que só abre depois do prazo aceito:** diz quando abre, não oferece horário.
- **A meia-noite vira com a tela aberta:** o cardápio se relê a cada 2 minutos; o "amanhã" da tela é o do dia em que a
  pessoa escolheu, e o banco confere a data.
- **Relógio do celular errado:** não importa para escolher nem para enviar. Em Meus pedidos o "amanhã" usa o relógio do
  aparelho; fora de hoje e amanhã a data vai escrita.
- **O dono muda o tempo de preparo depois:** o pedido já feito mantém a hora de começar que tinha.
- **O dono muda o horário ou desliga a chave depois:** o pedido já feito continua em Agendados, e a loja decide.
- **Ninguém começou e o dia passou:** fica em Agendados, atrasado, até começar ou cancelar. Seis horas depois da hora
  marcada o cliente volta a ver o Pedir de novo.
- **Produto apagado do cadastro:** é avisado com o nome que o pedido guardou, e a comanda vai com ele.
- **A opção escolhida foi apagada, não trocada:** não há como saber, e não segura ninguém; o nome está na comanda.
- **Sem internet na hora de começar:** diz que não deu para confirmar, porque o banco pode ter começado antes de a rede
  cair. O segundo toque ou a releitura resolvem (ajuste 3). A recusa que o banco responde continua dizendo que o pedido
  segue agendado.
- **A resposta se perdeu, o toque daqui nem chegou ao banco, e outro aparelho começou:** a tela trata como começado aqui e
  oferece o WhatsApp. O pedido foi mesmo para a cozinha; no pior caso o cliente recebe a confirmação duas vezes.
- **O cliente com três agendados em aberto numa loja:** pede para agora normalmente, quando ela abre.
- **Som bloqueado pelo navegador:** o aviso aparece na tela, com o botão de ativar o som de sempre. Para o Caixa que não
  abre o Delivery, o botão só aparece quando há pedido agendado: a loja que não agenda não tem o que ouvir.
- **A hora chega com o Caixa cobrando:** o aviso abre por cima, o X encolhe, e a venda continua como estava. Se outro
  pedido chega à hora com a faixa na tela, o aviso abre de novo e a faixa fica, para a tela não andar debaixo do dedo.
- **Falhou ao ler a chave do WhatsApp ou o pedido depois de começar:** o recado sai sem o botão, ou a mensagem sai sem o
  endereço. O preparo já começou, e não depende disso.
- **Só o garçom ou a cozinha logados:** ninguém é avisado, porque o banco não os deixa ler nem começar o pedido. A chave
  diz para deixar um aparelho com o login do caixa ou da gerência.
- **Pedido começado na véspera, a pedido da loja:** a comanda leva a hora, e o dia está no número (`261226-001`).

## 7. Ordem segura de publicação
1. **Deploy do app primeiro.** Com o banco antigo: o quadro e a configuração releem sem as colunas novas, a chave fica
   travada ("Esta opção fica disponível assim que a atualização do sistema terminar."), o cardápio não muda.
2. **Depois, a migration** `20270420_agendar_pedido_do_delivery.sql`. Precisa da 20270207, 20270302, 20270303, 20270307
   e 20270313, já aplicadas. Ela muda duas tabelas e espera no máximo meio segundo por cada uma: se vier "canceling
   statement due to lock timeout", nada mudou, é só rodar de novo. Vitrine antiga em cache com o banco novo: continua
   "Fechado no momento" e não agenda.
3. **Antes de ligar a chave, atualizar o sistema nos computadores que ficam abertos** (tocar em Atualizar no aviso de
   versão nova). O computador na versão antiga não mostra o cartão do agendado nem avisa a hora. A própria chave diz isso.
4. A ordem contrária (migration antes do app) não quebra nada: ninguém consegue ligar a chave.
5. **Para voltar atrás:** desligar a chave (`agendar_dias` nulo) para de aceitar na hora, e os pedidos já feitos
   continuam em Agendados para começar ou cancelar. Reaplicar as funções das migrations de origem só depois de não haver
   nenhum pedido `agendado`.

Não há tabela nova, então não há RLS a configurar no painel.

## 8. Resíduos e próximos passos (registrados, fora deste item)
1. **Limite de pedidos por horário.** Trinta pedidos de trinta clientes para as 11:30 são aceitos: nada protege a cozinha
   de um horário cheio. Uma pessoa só não enche a agenda (ajuste 3): vinte em doze horas por endereço de rede, onde antes
   cabiam 780 numa noite. Quem tem vários endereços (celular, casa, blocos IPv6) multiplica essa conta; a barreira forte é
   um desafio como o Turnstile, já registrado para o dono na 20270207. Quem divide a
   rede com o autor do trote fica até doze horas sem agendar naquela loja por ali, mesmo depois de a loja cancelar os falsos: a
   frase diz para tentar por outra internet, e pedir para agora continua funcionando.
2. **Agendar com a loja aberta** ("quero para mais tarde"). O banco já aceita; falta oferecer na tela.
3. **A chave nas Configurações, Delivery, no computador e no celular.** Hoje só na aba Entrega do computador; quem só usa
   o celular não liga. Foi o mesmo caminho do WhatsApp da loja (rodada 250, depois 275).
4. **Começar muitos agendados no mesmo minuto conta no freio da loja** (20 pedidos por minuto, por `created_at`): começar
   20 em um minuto faria a loja recusar pedido novo por um minuto. Não mexi no freio.
5. **`src/types/database.ts`** é gerado da produção (`npm run tipos:banco`): regerar depois de aplicar a migration.
6. **O manual do Delivery**: feito na integração ("Receber pedidos agendados com a loja fechada").
7. Com o app fechado em todos os aparelhos ninguém avisa a hora de começar. É a decisão de custo zero; o Web Push está
   na fase 2 da notificação do delivery.
8. **Dias fechados (feriado).** Não há como marcar um dia em que a loja não abre: com o horário automático preenchido, o
   cliente agenda na noite de 24/12 para as 11:30 de 25/12. A abertura automática já tinha esse limite, e agora ele vira
   pedido prometido com até 7 dias de antecedência. Por enquanto a chave lembra de desligar antes do feriado, e quem já
   marcou aparece em Agendados, para cancelar e avisar.
9. **Avisos desligados no aparelho valem para quem usar aquele aparelho.** O Caixa que não abre o Delivery não tem onde
   ligar de volta (o botão é do quadro de pedidos). O aviso na tela continua aparecendo, só o som não toca.

## Acertos da integração (2026-12-24)
A revisão do ajuste 3 aprovou e deixou três pontos menores. Entraram todos, com o que a segunda revisão de segurança achou, cada um
com teste visto falhando antes.

1. **A resposta que chega depois da releitura.** Depois de uma resposta perdida, a releitura já dizia "em preparo, foi para a
   cozinha", e a resposta atrasada do segundo toque trocava o recado por "já tinha sido começado em outro aparelho" e tirava o
   botão do WhatsApp. `useComecoSemResposta` guarda o que já confirmou (`jaConfirmado`), e a resposta atrasada cala nas três telas.
2. **Quem cancela dali.** Cancelar um pedido em dúvida dizia "cancelado" e logo depois "cancelado em outro aparelho". Cancelar
   agora encerra a dúvida, no quadro e no celular.
3. **O que a segunda revisão de segurança achou** (três focos, com verificador; tudo de gravidade baixa, sem vazamento entre lojas):
   - **O limite por telefone saiu.** A recusa contava a um estranho quantos pedidos um telefone tinha marcados naquela loja, até
     sem gravar nada, e deixava ocupar as três vagas de outra pessoa. Quem abusa troca de telefone a cada pedido, então ele não
     protegia. Ficam o do aparelho e o do endereço de rede.
   - **A frase do endereço de rede** mandava esperar "alguns minutos" numa espera de até doze horas. Agora: "Já foram agendados
     muitos pedidos por esta internet. Tente por outra internet, ou peça quando o estabelecimento abrir."
   - **Os recados da resposta perdida no computador** sumiam em 2,5 segundos, e um deles é o único a dizer que o cliente não foi
     avisado. Agora ficam até a pessoa tocar em Entendi, dizem qual é o pedido, e o que se sabe depois (começou, foi cancelado) tira
     o de antes: `notify` ganhou a `chave` do assunto. A frase da falha passou a dizer o que fazer, porque "se sair desta lista, já
     foi para a cozinha" era falso para o cancelado: "Se o pedido continuar nesta lista, toque de novo em Começar o preparo."
   - **Quem cancela dali**, com a resposta do cancelar também perdida, ainda lia "em outro aparelho". A dúvida se cala enquanto o
     cancelar vai e volta (`cancelarDaqui`), e a frase não diz mais por quem: "O pedido X foi cancelado."
4. **A Frente de Caixa acompanha a casca do app.** `.pdv__raiz`, `.pdv__loading` e `.pdv__lock` passam de `height: 100vh` para
   `height: 100%` com `min-height: 0`, e o desconto delas saiu de `AvisoDeAgendados.css`. Isso conserta também o que já estava
   em produção: com a faixa da mensalidade perto de vencer (38 px, vista pelo gerente e pelo administrador), o Finalizar
   comanda ia de 629 a 677 numa tela de 657, e de 1048 a 1096 numa de 1080. Agora fica de 591 a 639 e de 1010 a 1058, o mesmo
   lugar de sem faixa nenhuma, também com as duas faixas juntas.
   - Com o sino do Jarvas na tela, a comanda aberta e a tela de cobrar dispensam o espaço embaixo (`DesktopLayout.css`), porque o
     próprio botão principal encolhe ao lado do sino. A lista de comandas e a venda concluída continuam parando antes dele. A última
     leitura independente achou que, sem isso na de cobrar, as formas de pagamento sumiam em janela estreita e baixa (960x657).
   - A guarda da faixa cobra as três alturas, e a página do QR Code da mesa (rodada 301) entrou na lista das superfícies sem o
     aviso, porque é do cliente e não monta o provedor.

## Ajuste 3 da revisão (2026-12-24)
Os sete pontos vieram da revisão de segurança, foram conferidos no código, no banco local e no app de verdade, e os sete
procedem. A migration mudou no próprio arquivo e ainda não foi aplicada.

1. **A faixa cortava o Finalizar comanda.** A Frente de Caixa escreve a altura da janela nela mesma (`height: 100vh`), e com
   muitos produtos não encolhe: sobravam 44 px para fora. O desconto foi para `AvisoDeAgendados.css`, sem mexer no PDV.
   - As outras telas de dentro do app com a altura da janela foram procuradas, e descontam também: o aviso de caixa fechado
     e o carregando do PDV, "sem acesso", os quadros do cabeçalho do PDV, o mapa das Mesas e a prévia da comanda. O aviso de
     caixa fechado com os Primeiros passos fica fora de propósito: ele já acompanha a casca (`height: 100%`), e o desconto o
     faria perder a rolagem.
   - **A guarda agora varre** todo CSS das telas do estabelecimento (altura ou altura mínima de meia janela para cima, e
     qualquer medida feita de 100vh ou 100dvh, dentro de `@media` ou em variável) e reprova a que não desconta. Cinco
     exceções, cada uma com o motivo, e as que dizem cobrir a faixa são conferidas como fixas. As superfícies sem o aviso
     (cardápio, Console, site, Pautas, login) estão numa lista à parte; pasta nova entra na varredura sozinha.
2. **Começar por fora.** Reproduzido no banco: o caixa desligado criou uma comanda vazia com o id do pedido, mudou o status
   pela API, e a cozinha recebeu a vazia. A mudança direta agora é recusada, e o agendado não tem mais id de comanda para
   ninguém copiar (era também o que deixava uma comanda da loja B travar o Começar da loja A para sempre). Nada que lê o
   `pending_id` muda (tabela da seção 3).
3. **Centenas de agendados falsos.** `delivery_freio_do_agendado`, chamada dentro da fila da loja que já existia, então dois
   pedidos juntos não contam a mesma vaga.
   - `delivery_origens` guardava uma hora só, e as duas funções que escrevem nela (o freio do pedido e a avaliação) apagam o
     que passa disso: a limpeza atrapalhava. Em vez de recriar as duas, a linha do agendado entra com `criado_em` onze horas
     à frente, e a mesma limpeza a leva em doze. A guarda confere que as duas contas continuam combinando.
4. **A resposta perdida ao começar.** Falha sem código do servidor não afirma nada. `useComecoSemResposta` guarda, só
   enquanto a tela está aberta, os pedidos nessa dúvida, e serve ao aviso do Caixa, ao quadro e ao celular. No quadro, quando
   é a releitura que mostra o pedido em preparo, a mensagem do WhatsApp não abre sozinha (sem um toque o navegador a
   barraria): o recado aponta o botão do cartão.
5. **O cliente desistiu.** "Se o cliente desistir, peça para a gerência cancelar em Delivery, Pedidos.", só para quem não tem
   o Cancelar naquela tela: o aviso do Caixa e o cartão do Caixa no computador. No celular quem abre o módulo cancela ali.
6. **A escolha escondida.** O botão de seguir diz o dia e a hora escolhidos.
7. **O rótulo da folha da entrega.** "Escolher o dia e o horário" pela mesma condição que decide para onde o botão leva.

**No navegador** (o app inteiro com o Supabase falso do repositório, 60 produtos, comanda 15 aberta, login de caixa), com a
faixa na tela:

| Tela | Finalizar comanda antes | Agora |
| --- | --- | --- |
| 1366x657 | de 635 a 683, cortado: a tela acaba em 657 | de 591 a 639, o mesmo lugar de sem a faixa |
| 1366x768 | a tela rolava 44 px sozinha ao focar o botão, e o alto do cabeçalho sumia | de 702 a 750, e nada rola |
| 1920x1080 | de 1054 a 1102, cortado: a tela acaba em 1080 | de 1010 a 1058, o mesmo lugar de sem a faixa |

Em 390x844 e 375x667, nada fica cortado em Pedido, Comandas, a comanda aberta, Mais, PDV e Cobrar, e o Sair, o Voltar, o
Cobrar e o Adicionar respondem de ponta a ponta. As outras 44 telas e abas do computador (Painel, Relatórios, Configurações,
Estoque, Financeiro, Cozinha, Clientes, Gestão, Feedbacks, Notas e Fiscal), em 1366x657 e 1920x1080, não cortam nada a mais
com a faixa. Também foram vistos o carregar da resposta perdida (cai, volta, o recado vira "foi para a cozinha" com o
WhatsApp), o aviso com item em falta em 390, e a recusa dos três agendados em 375.

**Vistos falhando antes, pelo motivo certo:** no banco, 18 conferências do cenário 180 contra a migration do ajuste 2 (entre
elas o quarto agendado do telefone e o vigésimo primeiro do endereço passando, a comanda vazia na cozinha e o Começar
travado pela comanda da loja B); na guarda da migration, 4; na guarda da faixa, 2 (as sete telas pelo nome); começar o
preparo (aviso, quadro, celular, botão e dados), 15; o cardápio, 16.

**Arquivos novos:** `hooks/useComecoSemResposta.js`.

**Fora deste ajuste, visto de passagem:** a Frente de Caixa tinha a altura da janela, e não a da casca, e a faixa da mensalidade
perto de vencer cortava o Finalizar comanda. Resolvido na integração (seção acima).

Conferência final: 37 de 37 critérios em sim, lint limpo, 11.843 testes em 715 arquivos (32 a mais), build limpo e 3.105
conferências de banco (21 a mais), nenhuma falha, com a migration aplicada duas vezes.

## Ajuste 2 da revisão (2026-12-24)
Os três pontos foram conferidos no código e no app de verdade, e os três procedem.

1. **O aviso encolhido desligava o Voltar do celular (obrigatório).** Reproduzido antes de mexer, com o login de caixa
   padrão: Voltar do PDV, da Cozinha, dos Clientes e da aba Comandas, Sair, Saldo do dia e a mesa da comanda não
   respondiam, e na tela Cobrar a seta não voltava. Duas correções:
   - A caixa em volta (`.aviso-delivery`) não recebe mais toque, só o que está dentro dela. Vale também para o aviso de
     pedido novo de quem abre o Delivery, que usa a mesma caixa.
   - O encolhido deixou de flutuar. Agora é uma **faixa no alto que empurra a tela para baixo**, com 44 px de altura, e
     a casca do computador, a do celular, o aviso de caixa fechado e o de sem internet descontam essa altura. A pílula
     curta foi descartada: em alguma tela ela sempre cairia em cima de um botão. Um lugar livre também não existe, o pé
     tem as abas do celular, o Jarvas e o aviso de versão nova.
   - O desconto mora em `AvisoDeAgendados.css`, e a guarda confere em cada arquivo da casca a medida que ele desconta.
     Quem mudar a altura da casca sem mudar a faixa reprova a suíte.
   - O recado curto ("em preparo, foi para a cozinha") também fica no alto por 8 segundos, e agora deixa o toque passar.
   - Por que é intuitivo: a faixa diz quantos pedidos esperam, o alvo é a largura inteira, e nada do que a pessoa usava
     some de debaixo do dedo.
2. **Leitura vazia sem prova.** `listarPedidosAgendados` usa `lerComSessaoConferida`, com o estabelecimento da tela e os
   três cargos. Sem certeza volta erro, e a lista fica como estava. A conferência a mais no servidor só é feita quando há
   pedido na tela para perder.
   - Consequência tratada: com a resposta vazia exigindo prova, o pedido que a própria pessoa acabou de começar poderia
     continuar no aviso, com o botão. Ele sai pela resposta do banco ao toque, sem depender da releitura.
3. **A mensagem de WhatsApp ao começar.** O recado traz o botão **Avisar o cliente no WhatsApp**, e é um botão, não uma
   janela que abre sozinha: quem está cobrando não perde a tela da venda. A regra do quadro foi para
   `dados/confirmacaoNoWhatsapp.js`, usada pelos dois. A configuração e o pedido inteiro só são lidos depois de começar,
   e o aviso em si continua sem o endereço. A RLS é a de sempre (o caixa já podia ler os três), conferida no cenário 180.
   - Esse recado tem botão, então recebe o toque e fica por cima do cabeçalho até a pessoa avisar ou tocar no X. É
     diferente do defeito 1: um toque o tira de vez.

**Correção do registro do ajuste 1:** as telas dele foram abertas numa página isolada, só com o aviso, e por isso o
defeito 1 não apareceu. Desta vez foi o app inteiro (Vite com o Supabase falso do repositório, `scripts/telas/`), logado
como caixa com as permissões padrão, com o mesmo roteiro no código de antes e no de agora:

| O que foi tocado, com o aviso encolhido | Antes | Agora |
| --- | --- | --- |
| Celular 390x844 e 375x667: Voltar de PDV, Cozinha, Clientes e Comandas, e Sair | Não respondem | Respondem |
| Celular, tela Cobrar com dois itens (R$ 15,50): a seta Voltar | Nada acontece | Volta aos itens, com os R$ 15,50 |
| Computador 1366x768: Saldo do dia, e a mesa dentro da comanda 15 | Não respondem | Abrem |
| Botões com algum ponto coberto pelo aviso, em cada uma dessas telas | 1 ou 2 | Nenhum |

Também no navegador: a hora chegando com a venda montada, o botão do WhatsApp abrindo a conversa com a mensagem certa, dois
pedidos seguidos, a sessão sumindo com o pedido na tela, o caixa fechado, e as larguras 700, 844 e 1024.

**Arquivos novos:** `dados/confirmacaoNoWhatsapp.js` e `src/lib/avisoPorCimaDaTelaGuard.test.js`. Mudaram
`AvisoDeAgendados` (tela, estilo e testes), `AvisoPedidosDelivery.css`, `ProvedorPedidosDelivery.jsx` (o aviso vem antes da
tela), `dados/deliveryPedidos.js`, `hooks/usePedidosDelivery.js`, `desktop/AbaPedidos.jsx`, `colunasNovasAusentes.test.js`
(a leitura agora tem sessão) e o cenário 180 (duas conferências).

**Vistos falhando antes, pelo motivo certo:** com o código do ajuste 1, 19 dos 22 testes novos. Os outros três guardam o
que tinha de continuar igual: a loja sem agendado não pergunta a mais, a loja que não usa o WhatsApp não vê nada, e o que
outro aparelho começou não oferece a mensagem.

Conferência final: 30 de 30 critérios em sim, lint limpo, 11.811 testes em 715 arquivos (22 a mais), build limpo e 3.084
conferências de banco, nenhuma falha, com a migration aplicada duas vezes. A migration não mudou neste ajuste.

## Ajuste 1 da revisão (2026-12-24)
Os oito pontos foram conferidos no código, e os oito procedem. Um foi resolvido de outro jeito, com prova (o 6).

1. **O Caixa padrão não era avisado e não tinha como começar (obrigatório).** Confirmado: com `getPermissions("caixa")`, o
   provedor não lia nem tocava nada. Agora quem pode começar e não abre o Delivery recebe um aviso próprio
   (`AvisoDeAgendados`), por cima de qualquer tela, no computador e no celular, com a hora grande, há quanto tempo
   atrasou e o **Começar o preparo** ali mesmo. Se algo do pedido acabou, o aviso diz o quê e mostra o telefone do
   cliente. O aviso não some ao tocar no X, só encolhe, porque é o único caminho dessa pessoa. O cartão do computador
   também ganhou o botão para o Caixa que tem o Delivery liberado.
   - Ele lê só os agendados, sem endereço, e a RLS é a de sempre (o caixa já podia ler). Para o resto do sistema a
     central continua desligada, para o som do Pedir a conta não mudar de regra.
   - Vale para caixa, gerente e administrador sem o Delivery liberado. O garçom e o plano sem o módulo não leem nada.
   - Por que é intuitivo: repete o cartão do quadro de pedidos, resolve no lugar em que a pessoa está, e o botão diz o
     que faz.
2. **Horário que já não dava tempo de preparar.** A `delivery_janelas` agora exige que a hora de começar não tenha
   passado, com cinco minutos de folga, a mesma do "Atrasado" da tela. Com a loja fechada nada muda, porque a próxima
   abertura está à frente. O caso "só o que falta vale" mudou, e entraram quatro.
3. **"Acabou de abrir" com a loja fechada.** A folha do horário recebe se a loja está aberta e separa os dois casos. Quem
   está na folha da entrega quando a loja para de agendar também passa por ela, e não por um pagamento que o servidor
   recusaria.
4. **"Preencher o horário" sem saída para o Gerente.** Quem não abre as Configurações lê "Peça ao administrador para
   preencher o horário em Configurações, Delivery."
5. **Releitura quando começar falha.** No computador, no celular e no aviso, em qualquer falha, e não só na 55000: relendo
   sem internet, a lista fica como está.
6. **A comanda sem a hora marcada.** O problema procede, mas a observação (`note`) não resolveria: a via é montada em
   `viaProducao.js` com o nome da comanda, o apelido, a mesa, o garçom e os itens, a Cozinha lê as colunas de
   `CAMPOS_COZINHA` sem `note`, e nenhuma tela mostra o campo. A hora foi para o **nome da comanda**, que a via imprime e
   a Cozinha mostra: "Delivery 261226-001, para 12:30", 31 letras, na linha de 32 do papel de 58 mm. A reimpressão usa o
   mesmo nome. Nenhum código procura o pedido do delivery pelo nome da comanda (o vínculo é `pending_id`).
7. **Computador na versão antiga.** A chave desligada diz para tocar em Atualizar nos outros computadores antes de ligar.
8. **Feriado.** Registrado na seção 8, e a chave ligada lembra de desligar antes.

Fora do que foi pedido, nada mudou. O que era da central e passou a servir também ao aviso do Caixa foi separado em
`useHoraDosAgendados` e `useSomDosPedidos`, com os testes da central intactos.

**Arquivos novos:** `src/app/AvisoDeAgendados.jsx` e `.css`, `src/app/BotaoAtivarSom.jsx`,
`hooks/useHoraDosAgendados.js`, `hooks/useSomDosPedidos.js`, e os testes `AvisoDeAgendados.test.jsx` e
`BotaoReimprimirPedido.test.jsx`.

**Vistos falhando antes, pelo motivo certo:** o aviso do Caixa, 12 (nenhum toque, nenhuma leitura); o quadro, o celular e
a reimpressão, 4; a chave, 3; o cardápio, 4; o banco antigo, 1; a guarda, 2 com a migration de antes; e o cenário 180
parou em "na mesma madrugada, com meia hora de preparo o que falta não dá mais tempo" e depois em "a comanda guardada diz
no nome para que hora é".

As telas novas foram abertas no navegador, com o servidor simulado na própria máquina: o aviso com um e com dois pedidos,
encolhido e com item em falta, a chave nos três estados e a folha do horário com a loja que parou de agendar.

Conferência final: 25 de 25 critérios em sim, lint limpo, 11.789 testes em 714 arquivos (41 a mais), build limpo e 3.082
conferências de banco, nenhuma falha, com a migration aplicada duas vezes.

## Resultado do build (2026-12-24)
17 de 17 critérios em sim. Vistos falhando antes, pelo motivo certo:

- **Banco:** o cenário 180 sem a migration parou em "column agendar_dias does not exist". Com a migration alterada de
  propósito: sem a trava da linha, dois aparelhos batem na chave da comanda; sem conferir o cadastro, o desligado começa;
  sem o carimbo novo, a comanda sai com a hora de ontem; sem mover `created_at` e aceitando horário passado, também
  reprova.
- **Guarda:** 13 de 13 sem a migration.
- **Regras e dados:** 14 casos (a função não existia, o agendado contava no Fechamento, a mensagem dizia que já começou).
- **Cardápio:** 10 de 12 (os outros dois são o comportamento de antes, que tinha de continuar), e mais 2 do aviso de que
  a loja abriu no meio; Meus pedidos e Pedir de novo, 4.
- **Loja:** aviso da hora, 10; quadro e celular, 12; chave da aba Entrega, 10.

As telas foram abertas no navegador, com as respostas do servidor simuladas na própria máquina: o cardápio em 390 pixels
do início ao Meus pedidos, o quadro do computador, o módulo do celular, o aviso e a aba Entrega com e sem horário.

Conferência final: lint limpo, 11.748 testes em 712 arquivos (135 novos), build limpo e 3.068 conferências de banco, nenhuma
falha, com a migration aplicada duas vezes.
