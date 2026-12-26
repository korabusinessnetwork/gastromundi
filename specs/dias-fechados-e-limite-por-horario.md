# Rodada 321: dias em que a loja não abre e limite de pedidos agendados por horário

Construída como 311. Outra sessão ficou com os números de 310 a 319, e ela passou a ser a 321.

## 1. Escopo
A rodada 300 deixou o cliente agendar com a loja fechada, com dois buracos (resíduos 1 e 8 do spec dela): a loja não tinha
como dizer que não abre no feriado, e nada protegia a cozinha de trinta pedidos para o mesmo horário. O que muda:

- **Dias em que a loja não abre**, em Configurações, Delivery, junto do horário automático, no computador e no celular. Os
  próximos feriados aparecem pelo nome e um toque marca; a data à mão marca um dia ou um período. A lista mostra o que vem
  pela frente, tira com uma pergunta, e o dia que passou sai sozinho. O recado de cada toque aparece onde a pessoa tocou.
- **O dia marcado vale em todo lugar que decide se a loja está aberta:** o cardápio online não abre e diz o próximo dia de
  verdade, o dia não é oferecido para agendar, e o painel não abre o delivery sozinho, e diz por quê.
- **O pedido que já estava agendado para o dia** é contado na linha dele e no recado de quem marcou, com o caminho até lá.
  Marcar não cancela nada.
- **Quantos pedidos cabem no mesmo horário**, dentro da chave Agendar com a loja fechada: sem limite, que é como nasce, ou 1,
  2, 3, 5, 10, 15 ou 20. O horário cheio aparece para o cliente como lotado, sem toque, e o dia todo cheio diz isso. O banco
  confere na hora de gravar, e de dois clientes na última vaga só um entra.
- **Quem foi desligado não grava mais nada na configuração do delivery** (ajuste da revisão), nem com o acesso antigo, que vale
  por até uma hora: os meses que ele marcasse ficariam.
- **No banco**: migration `20270502_dias_fechados_e_limite_por_horario.sql`.

Por que cada tela é intuitiva:
- **Dias em que a loja não abre:** a pergunta do dono ("e no Natal?") já está na tela com um botão. O que ele marcou fica em
  palavras ("Natal, sexta, 25/12"), e o que ainda falta fazer, falar com quem agendou, aparece na própria linha e no recado,
  que fica debaixo do dedo de quem marcou.
- **Escolher outra data:** o botão escreve o que vai acontecer ("Marcar de segunda, 04/01/2027, a sexta, 15/01/2027"), então a
  data trocada se vê antes de gravar.
- **O limite:** é a pergunta que a cozinha faz, com os números prontos, e a frase embaixo diz o que o cliente vai ver.
- **O horário lotado:** continua no lugar dele, apagado e escrito "lotado". Sumir da lista faria a pessoa procurar.

## 2. Fora de escopo
- Agendar com a loja aberta ("quero para mais tarde"): continua fora, como na 300.
- Horário especial num dia (abrir só até 15:00 na véspera de Natal): o dia inteiro abre ou não abre.
- Avisar sozinho o cliente do pedido agendado, ou cancelar por ele: quem fala com o cliente é a loja.
- As outras telas do delivery na recusa do banco: continuam com "Não foi possível salvar", que é verdade. É o assunto da TD079.
- A chave de agendar, e por isso o limite, nas Configurações e no celular: é o resíduo 3 da rodada 300.
- O cardápio do QR Code na mesa (rodada 301): quem está na mesa está com a loja aberta, e ele não olha o horário do delivery.
- Notas de atualização, backlog, pendências, manuais e histórico do loop: integração. Aplicar a migration: o dono.

## 3. Origem e decisões que este item honra
- Pedido do dono (2026-12-25): "Pode começar as próximas features em paralelo". Rodou junto com outras duas.
- CLAUDE.md: intuitividade, sem travessão nem emoji na tela, regra pura com teste, banco isolado por estabelecimento, custo
  zero, cada loja com a sua configuração.
- As 20270420 e 20270421 estão em produção: nada nelas foi editado.

**Já vinham decididas:** o dia fechado vale com o horário automático ligado, e no controle manual quem abre e fecha é a
pessoa. O que fecha é a abertura daquele dia: a noite da véspera que virou continua na madrugada. No limite conta o pedido
não cancelado, começado ou não.

**Decisões tomadas aqui:**

- **Coluna própria (`config_delivery.dias_fechados`), e não um campo em `horario`.** As telas gravam o `horario` inteiro, e
  `normalizarHorario` descarta o que não conhece: a aba na versão anterior que salvasse o horário apagaria os dias.
- **Os dias entram nas funções dentro do horário, e nenhuma assinatura muda.** Só a `cardapio_publico` e a
  `criar_pedido_delivery` chamam `delivery_aberto_agora`, `delivery_janelas` e `delivery_abertura` (procurado em todas as
  migrations). As duas juntam a coluna ao horário numa linha, antes de tudo (`delivery_horario_com_fechados`), e o resto do
  texto delas continua igual. A guarda cobra que ninguém mais as chame sem juntar.
- **O dia é comparado como texto** ("AAAA-MM-DD"), como o horário marcado da 300. O CHECK garante a forma, então nenhuma
  leitura do cardápio público converte data nem pode falhar por causa dela.
- **Períodos `{de, ate}`, e não dias soltos.** Férias são uma linha, para tirar de uma vez. O que se cruza vira um período só;
  dias vizinhos ficam separados, para dar para tirar só o 24 ou só o 25.
- **O que a aba antiga do painel faz não importa ao cliente.** Ela grava `aberto = true` no dia fechado. Com o horário
  automático ligado esse campo não decide nada, e o cardápio continua fechado (cenário 191, bloco 2). O painel novo grava
  `false` uma vez, e os dois não ficam se desfazendo.
- **A próxima abertura é procurada em 400 dias, e não em sete**, e só quando há dia marcado: a loja sem dia fechado não paga
  nada (medido: 7,7 milissegundos, como antes; com sessenta períodos marcados, 21). Fechada por mais que isso, o cardápio
  responde como quem não tem horário automático.
- **Quantos pedidos caem no dia é a conta da abertura, e não do calendário.** O das 00:30 do dia marcado é da noite da véspera e
  continua valendo; o das 00:30 do dia seguinte cai junto. O pedido de uma hora em que a loja nem abre mais vai pelo
  calendário.
- **A tela lê os pedidos com prova** (`listarPedidosAgendados`, rodada 236), e de novo depois de marcar, quando mais ninguém
  agenda para o dia. Sem conseguir ler, diz que não conferiu, em vez de parecer que não há nenhum. Conferindo, não deu e
  conferiu são três estados à vista (ajuste da revisão).
- **A gravação relê a lista antes** (`mudarDiasFechados`, como a faixa de taxa), e o dia que outro aparelho marcou não se perde.
  A linha que volta de outro estabelecimento, ou que some sem erro, não é lista vazia: nada é gravado.
- **Os feriados saem de uma conta no aparelho** (a Páscoa pelo algoritmo de Meeus). Entram também o Carnaval, a Páscoa e o
  Corpus Christi, que não são feriado nacional por lei, porque muita loja fecha; por isso a tela diz "Próximos feriados", e não
  "feriados nacionais", e avisa que o da cidade e o do estado se escolhem pela data.
- **O horário cheio usa a recusa que já existia** (`GMV02`), com o detalhe `lotado`. A vitrine na versão anterior já sabe pedir
  outro horário por ela; um código novo viraria "Tente novamente". Pelo mesmo motivo `abertura.janelas` continua sendo só o que
  dá para marcar, e os cheios vão em `abertura.lotados`.
- **O limite é contado dentro da fila da loja que já existia**, depois do freio de cada pessoa: quem já tem três agendados lê
  isso, em vez de trocar de horário e ser recusado de novo.
- **O limite só aceita os números da tela**, no banco também, como os prazos da 300.

## 4. Arquivos afetados
- `supabase/migrations/20270502_dias_fechados_e_limite_por_horario.sql` (nova): 2 colunas em `config_delivery`, 1 índice em
  `delivery_pedidos` (só dos agendados), 3 regras RESTRICTIVE em `config_delivery`; funções novas `delivery_horario_com_fechados`, `delivery_dia_fechado` e
  `delivery_separar_lotados`; recriadas da última definição `delivery_aberto_agora` (20260903), `delivery_janelas`,
  `delivery_abertura`, `cardapio_publico` e `criar_pedido_delivery` (20270420).
- `scripts/cenarios-banco/191-dias-fechados-e-limite-por-horario.sql` (novo) e a reaplicação em `rodar.sh`; `supabase/schema.sql`
  (trecho do delivery). O cenário 138 gravava com login sem cadastro, e passou a usar `teste.como_em_dia`.
- `scripts/telas/diasFechados.mjs` (novo, ajuste da revisão): o app inteiro no Chromium, medindo onde cada recado aparece.
- Guardas: `src/lib/diasFechadosELimiteSqlGuard.test.js` (nova); `src/lib/deliveryEspelhoSqlGuard.test.js`, que procurava o
  INSERT da comanda na mesma migration do pedido, e desde a 20270420 ele mora na `delivery_lancar_comanda`.
- Regras e dados: `regras/diasFechados.js` (novo), `regras/deliveryHorario.js`, `regras/agendamento.js`, `regras/admin.js`,
  `dados/admin.js`, `dados/pedido.js`, `delivery.js`, `deliveryAdmin.js`.
- Loja: `componentes/DiasFechados.jsx` e `.css`, `componentes/DiaFechadoLinha.jsx`, `componentes/EscolherDiaFechado.jsx`,
  `hooks/useDiasFechados.js` e `desktop/LimitePorHorario.jsx` (novos); `desktop/AgendamentoDaLoja.jsx` e `.css`; a ligação em
  `DeliveryTab.jsx` (3 linhas), `DeliveryView.jsx` (2 linhas, mais uma no ajuste 1 e quatro no da revisão) e
  `SecaoDelivery.jsx` (3 linhas). A `AbaEntrega.jsx` não mudou. No ajuste 1, `componentes/PerguntaFechaAgora.jsx`. No da
  revisão, `componentes/RespostaDosDias.jsx`, `componentes/ConferenciaDosPedidos.jsx` e `componentes/trazerParaATela.js`. No
  segundo, `hooks/useToqueDobrado.js`.
- Cardápio: `QuandoReceber.jsx` e `.css`, `HorarioDoPedido.jsx`, `CheckoutPagamento.jsx` e `CardapioPage.jsx`.
- Os testes de cada um, `docs/03_REGRAS_DE_NEGOCIO/DELIVERY.md` e este spec.

## 5. Critérios de aceite
1. No dia fechado o cardápio não abre, e diz o próximo dia de verdade, também depois de férias longas. Prova: cenário 191,
   blocos 1 e 2; "férias marcadas" em `CardapioPage.agendar.test.jsx`.
2. O banco e o app concordam em cada caso de véspera, madrugada, dia seguinte, vários dias, loja que só abre à noite, outro
   fuso e controle manual. Prova: os 18 casos do bloco 1, lidos também por `diasFechados.test.js`, mais 60 horários com dias
   sorteados, conferidos por uma conta independente.
3. A noite da véspera continua até fechar, na madrugada do dia fechado, e a noite do dia fechado não abre nem de um lado nem
   do outro da meia-noite. Prova: cinco casos do bloco 1; `DeliveryView.diaFechado.test.jsx`.
4. O dia fechado não é oferecido para agendar, e quem estava com a lista na tela é recusado, sem gravar nada. Prova: blocos 1
   e 2.
5. A aba do painel na versão anterior não abre a loja no dia fechado, e salvar o horário por ela não apaga os dias. Prova:
   bloco 2.
6. O painel novo não abre nem fica brigando com o banco, relê antes de abrir quando o dia foi marcado em outro aparelho, e diz
   "Hoje não abre, dia marcado". Prova: `DeliveryView.diaFechado.test.jsx`.
7. No controle manual, o dia marcado não fecha nada, e a tela diz que quem fecha é a pessoa. Prova: bloco 2;
   `DiasFechados.test.jsx`.
8. O próximo feriado marca num toque, no computador e no celular; a data à mão marca um dia ou um período, com o erro dito
   antes de gravar; tirar pergunta; o dia que passou não aparece. Prova: `DiasFechados.test.jsx`; `diasFechados.test.js`.
9. Os feriados estão certos, inclusive os que andam com a Páscoa. Prova: 2027 inteiro e a Páscoa de sete anos em
   `diasFechados.test.js`.
10. Marcar um dia que tem pedido agendado diz quantos são e leva até eles, e não muda nenhum. Sem conseguir ler, diz que não
    conferiu. Prova: `DiasFechados.test.jsx`; bloco 2 ("marcar o dia não cancela nem muda o pedido").
11. O dia marcado em outro aparelho não se perde, e leitura sem prova não grava por cima. Resposta perdida não afirma nada, e o
    segundo toque resolve. Prova: `diasFechadosNoBanco.test.js`; "quando a gravação não vai" em `DiasFechados.test.jsx`.
12. Marcar um dia não perde nem grava o horário que a pessoa estava mudando, e salvar o horário no dia fechado não manda abrir
    a loja. Prova: "ao lado do horário, que tem o Salvar dele" em `DiasFechados.test.jsx`.
13. A coluna só aceita períodos de datas que existem no calendário (ajuste 1), até sessenta, e o limite só os números da tela;
    só a gestão ativa agora no cadastro grava (critério 33), e o visitante não lê nem chama as funções de dentro. Prova:
    blocos 3 e 6.
14. O limite nasce desligado e troca num toque, gravando só ele. Prova: `AbaEntrega.agendamento.test.jsx`.
15. O horário cheio aparece como lotado, sem toque; o dia todo cheio diz isso; com tudo cheio o cardápio diz isso e quando
    abre. O cardápio não diz quantos pedidos há nem quantos cabem. Prova: bloco 4; `QuandoReceber.test.jsx`;
    `CardapioPage.agendar.test.jsx`.
16. Conta o começado, não conta o cancelado, não conta o da loja B, e o pedido para agora não tem limite. Prova: bloco 4.
17. De dois clientes na última vaga no mesmo instante, um entra e o outro lê o que houve, com a sacola inteira, e escolhe
    outro horário. Prova: bloco 5 (duas conexões); "o horário lota" em `CardapioPage.agendar.test.jsx`.
18. A loja sem dia marcado e sem limite recebe do banco a mesma resposta de antes. Prova: blocos 2 e 4; o cenário 180 inteiro
    continua verde; a guarda compara linha a linha as cinco funções com a definição de origem, nos dois sentidos.
19. App novo com o banco antigo: tudo funciona como antes, e os dias e o limite dizem que esperam a atualização. Prova:
    `diasFechadosNoBanco.test.js`; "com o banco ainda sem a 20270502" em `AbaEntrega.agendamento.test.jsx` e em
    `DiasFechados.test.jsx`.

## 6. Edge cases
- **Marcar hoje com a loja aberta:** pergunta antes (ajuste 1), e com o sim fecha na hora, no cardápio e no painel. O recado só
  diz que fechou se o banco devolveu que fechou (ajuste da revisão). O cliente que ia confirmar para agora lê que o
  estabelecimento fechou, com a sacola como está.
- **Marcar hoje de madrugada, com a noite de ontem aberta:** ela continua até a hora de fechar, e a tela diz isso.
- **Véspera, aceitando só hoje e amanhã:** não sobra horário para agendar, e o cardápio só diz quando abre.
- **O dia fechado é um em que a loja já não abre:** nada muda.
- **Feriado dentro das férias:** a linha das férias fica sem o nome dele.
- **Páscoa em 21/04 (2030):** aparece uma vez, "Tiradentes e Páscoa".
- **Tirar um dia que outro aparelho juntou num período maior:** nada é gravado, e a tela pede para conferir a lista.
- **O ano ainda sendo digitado no campo de data:** a tela espera, sem acusar erro, e o botão diz "Confira o ano" (ajuste 1).
- **A loja que nunca salvou o delivery:** marcar cria a configuração dela, com o resto no padrão.
- **O dono baixa o limite depois:** os pedidos já marcados ficam, e o horário acima do novo limite passa a lotado.
- **O horário escolhido lota com o cliente no pagamento:** o cardápio se relê a cada 2 minutos e diz antes de ele mandar.
- **Lotou com a loja já aberta:** ele escolhe se quer para agora.
- **O horário recusado, com a lista ainda sem saber:** não fica mais escolhido, e o botão de seguir pede outro.

## 7. Ordem segura de publicação
1. **Deploy do app primeiro.** Com o banco antigo, a configuração é relida sem as colunas novas: os dias e o limite dizem "Esta
   opção fica disponível assim que a atualização do sistema terminar.", a chave de agendar mantém o aviso de desligar antes do
   feriado, e o cardápio não muda.
2. **Depois, a migration** `20270502_dias_fechados_e_limite_por_horario.sql`. Precisa da 20260903, da 20270313 e da 20270420, já
   aplicadas. Muda uma tabela, com três regras de acesso nela, e cria um índice em outra, e espera no máximo meio segundo por
   cada uma: se vier "canceling statement due to lock timeout", é só rodar de novo.
3. A ordem contrária não quebra nada: ninguém consegue marcar dia nem limite, e as respostas do banco são as de antes.
4. **O computador na versão antiga** diz "Aberto no automático" no dia fechado, e o cardápio está fechado. Atualizar resolve.
5. **Para voltar atrás:** tirar os dias da lista e pôr Sem limite para o efeito na hora. Desfazer as funções é reaplicar as
   definições da 20260903 e da 20270420. Desfazer as regras de acesso:
   `DROP POLICY config_delivery_insert_so_gestao_ativa ON public.config_delivery;`, e o mesmo com `_update_` e `_delete_`.

Não há tabela nova, e as três regras de acesso vêm na própria migration, então não há RLS a configurar no painel. `src/types/database.ts` é gerado da produção
(`npm run tipos:banco`): regerar depois de aplicar.

## 8. Resíduos (registrados, fora deste item)
1. **O que sobra do pedido falso com limite baixo.** O freio da 300 continua sendo a contenção: três em aberto por aparelho e
   vinte em doze horas por endereço de rede. Com limite 2, uma pessoa num endereço só ainda enche dez horários, e com vários
   endereços, mais. Cancelar libera na hora, e a loja que passar por isso pode subir o limite ou tirá-lo. A barreira forte é um
   desafio como o Turnstile, que já está registrado para o dono.
2. **Pedido cuja resposta se perdeu.** Se a conexão cai logo depois de o banco gravar, o cliente lê "Tente novamente", como já
   era. Com limite, se ele tinha pegado a última vaga, o horário aparece lotado por causa do pedido dele mesmo, e ele pode
   marcar outro. O repetido já acontecia antes desta rodada; o conserto é uma chave por envio, que muda o pedido inteiro.
3. **O painel do computador aberto enquanto alguém mexe nos dias pelo celular.** Eram dois sentidos, e o ajuste 1 fechou o
   segundo:
   - **Marcar hoje no celular:** o painel continua dizendo "Aberto no automático" até a próxima virada, porque ele só relê a
     configuração quando vai mudar alguma coisa. Já era assim com o horário. O cardápio fecha na hora, então o que se perde é o
     aviso à equipe, e não um pedido. Reler sempre, com a loja aberta, seria uma leitura a cada 30 segundos em todo painel
     aberto, em toda loja: fica para quando o painel ouvir a configuração em tempo real.
   - **Tirar hoje no celular:** dentro do horário, o painel confere o banco e volta a dizer "Aberto no automático" em até 30
     segundos. Antes da hora de abrir ele ainda diz "Hoje não abre, dia marcado", e se corrige na hora de abrir.
4. **Dois aparelhos marcando dias no mesmo instante:** entre a releitura e a gravação sobra o tempo de uma ida e volta ao banco,
   como nas faixas de taxa (TD032).
5. **Um cliente que confirma no mesmo segundo em que o dono marca o dia** pode entrar depois da conta da tela. Ele aparece em
   Agendados e na próxima vez que a tela abrir.
6. **O Gerente padrão não abre as Configurações**, então não marca dia: a chave de agendar diz para pedir ao administrador, como
   já fazia com o horário.
7. **O manual do Delivery**: a integração precisa contar os dias em que a loja não abre, o limite por horário, que o feriado
   não pede mais para desligar a chave, que marcar hoje com o delivery aberto fecha na hora, depois de uma pergunta, que o
   recado de marcar já diz quantos pedidos estão agendados e leva até eles, e que no controle manual o dia marcado não fecha
   nem abre nada.
8. **A tela leu o controle manual, e outro aparelho ligou o automático:** marcar hoje não pergunta, porque pela cópia da tela
   não fecharia nada. O delivery fecha, e o recado diz. Perguntar exigiria ler o banco antes de cada toque.
9. **A pergunta de hoje aberta na tela na hora em que a loja fecha sozinha** continua ali até a pessoa tocar em alguma coisa. Com
   o Sim, o dia é marcado, e o recado não diz que fechou nada.
10. **O desligado com o painel aberto** continua vendo o painel até o acesso vencer. Ele não grava, e o rótulo do delivery dele
    pode ficar velho. O cardápio e os outros aparelhos não dependem dele.
11. **`remover_tenant_provisionado` e `apagar_dados_estabelecimento`** falham no banco de teste por motivo antigo, sem relação com
    esta rodada (TD063): a primeira, nos grupos de categoria com que a loja já nasce; a segunda, só quando a loja tem pessoas
    com login. O cenário 191 prova a cascata tirando antes os grupos, e a varredura com a loja que ainda não tem ninguém.
12. **Quem marca feriados em sequência muito rápida** espera a grade assentar: os botões ficam apagados enquanto salva e por mais
    450 milissegundos. É o preço de o toque dobrado não marcar o que ninguém escolheu.
13. **Uma pergunta de tirar deixada aberta.** O segundo toque de quem dobrou Ver na lista pode, em tese, cair no "Sim, tirar" de uma
    linha que a pessoa já tinha deixado perguntando. Não foi medido. A mesma espera ali atrapalharia quem toca em
    Tirar e responde logo, e o dia tirado volta com um toque.

## Ajuste 1 da revisão (2026-12-25)
O ponto obrigatório e os três menores foram conferidos no código, e os quatro procedem. O obrigatório ia além do que foi
relatado, e a trava da coluna deixava passar mais coisa.

1. **Um número a mais no ano derrubava o sistema (obrigatório).** Reproduzido no Chromium com o app inteiro: a tela toda vira
   "Unexpected Application Error!". O relato dizia que só o **Último dia** caía, e o **Primeiro dia** também caía quando o ano
   é o de hoje: em 25/12/2026, com 31/12/20266, a data passava por ser "2026" seguido de um 6. Agora:
   - `periodoEscolhido` só devolve período com as duas datas no calendário (`ehDiaDoCalendario`: a forma AAAA-MM-DD, e a mesma
     data de volta depois de lida). Fora disso, "Confira o ano do último dia." ou "Confira o ano do primeiro dia.".
   - O último dia também vai só até um ano à frente. Antes o limite valia para o primeiro.
   - Os dois campos ganharam o máximo. Com ele o navegador só aceita quatro números no ano, e o 20277 vira 0277 no campo,
     igual a um ano que ainda está sendo escrito. Por isso o botão, nesse estado, diz "Confira o ano", e não "Escolha o dia".
2. **A data que não existe, gravada por fora da tela.** `normalizarDiasFechados` descarta o período, a lista abre com os
   outros, e a próxima gravação o limpa. O CHECK recusa a data que não existe, inclusive 31 de fevereiro e 29 de fevereiro
   fora do ano bissexto. Só apertar o mês e o dia, como sugerido, deixaria esses dois; só ler como data (`.datetime`)
   deixaria o mês e o dia 00, que o Postgres lê como 01. Ficaram os dois. Ao conferir apareceu mais um buraco: a lista dentro
   da lista (`[[]]`) e a data dentro de lista (`"de": ["2027-12-25"]`) passavam, porque o caminho desembrulhava sozinho.
   Agora a conta é a do contrário, e no modo estrito: todo item da lista tem de ser um período.
3. **Marcar hoje fechava o delivery num toque, sem dizer.** Com o delivery aberto pelo horário automático, e só aí, a tela
   pergunta: "O delivery está aberto agora e vai fechar na hora. Marcar assim mesmo?". Vale no feriado e na data à mão. Com o
   sim, o recado termina em "O delivery está fechado agora.".
   - A pergunta abre embaixo do botão tocado, e o foco vai para "Não marcar". Aqui se dizia que o toque dobrado não caía no
     sim, e caía: o foco rolava a tela. O ajuste da revisão, item 6, fechou.
   - Não pergunta quando nada fecha agora: outro dia, delivery já fechado, controle manual, ou a madrugada de hoje com a noite
     da véspera aberta, que continua até a hora de fechar.
   - Por que é intuitivo: a pergunta só existe quando o toque tem efeito para o cliente naquele minuto, e os botões dizem o que
     cada um faz.
4. **Tirar o dia pelo celular não chegava ao painel.** Coube numa linha do `DeliveryView.jsx`, sem encostar no que o PR 340
   muda (conferido no diff dele): quando é só o dia marcado que segura o delivery fechado, dentro do horário, o painel relê a
   configuração na volta de 30 segundos que já existia. Fora dessa hora não lê nada. Os dois sentidos estão no resíduo 3.

**Critérios novos:**

20. Data com o ano comprido, em qualquer dos dois campos, ou que não existe, nunca vira período: a tela continua de pé, diz em
    que campo está e não grava. Prova: "a data escolhida à mão" em `diasFechados.test.js`; "um número a mais no ano" em
    `DiasFechados.test.jsx`, no computador e no celular.
21. Os dois campos vão até um ano à frente, no calendário e na regra, e o botão diz "Confira o ano" enquanto ele não fecha.
    Prova: "o campo de data não deixa passar de um ano à frente" e "com o ano ainda pela metade" em `DiasFechados.test.jsx`.
22. O período com data que não existe não entra na coluna, e se já estivesse lá não derruba a tela, sai da lista e a próxima
    gravação limpa. Prova: cenário 191, bloco 3; "a data que não existe no calendário" em `diasFechados.test.js`; "gravada por
    fora da tela" em `DiasFechados.test.jsx`; a guarda da migration.
23. Marcar um período que fecha o delivery agora pergunta antes, não grava com o não, e com o sim diz que ele está fechado, se o
    banco devolveu que está (critério 27).
    Marcar o que não fecha nada continua num toque. Prova: "marcar um dia fecha o delivery agora?" em `diasFechados.test.js`;
    "marcar hoje com o delivery aberto" em `DiasFechados.test.jsx`.
24. O dia tirado em outro aparelho chega ao painel aberto, dentro do horário, sem gravar nada, e fora dele o painel não fica
    lendo o banco. Prova: dois casos em `DeliveryView.diaFechado.test.jsx`.

**Vistos falhando antes, pelo motivo certo:** 24 dos 25 testes novos. Os da tela com o ano comprido e com a data que não
existe, com o mesmo TypeError que derrubava o sistema; os da pergunta, porque o toque gravava direto; os do painel, porque ele
não relia; a guarda, com a migration de antes. O outro ("com o delivery fechado agora, hoje marca num toque") já passava, e
guarda que a pergunta não apareça à toa. No banco, o cenário 191 com a trava de antes aceitou as sete datas que não existem, e
com só a leitura como data ainda aceitou o mês e o dia 00.

As telas foram abertas no Chromium, com o app inteiro e o Supabase falso: a pergunta no feriado e na data à mão em 1366x657,
960x657 e 390x844, nos temas claro e escuro, com toque dobrado (nenhuma gravação); o ano 20277 digitado no teclado, antes e
depois; e o painel com o dia tirado por fora, antes ("Hoje não abre, dia marcado", sem reler) e depois ("Aberto no automático"
em 31 segundos). Isso mudou duas coisas: no celular a pergunta ficava embaixo dos seis feriados, escondida pelo Salvar do
rodapé, e passou para logo abaixo do botão de hoje; e ela ganhou a moldura de aviso, porque sumia entre os botões.

Conferência final: 24 de 24 critérios em sim, lint limpo, 12.239 testes em 735 arquivos (25 novos), build limpo e 3.389
conferências de banco, nenhuma falha, com a migration aplicada duas vezes.

## Ajuste da revisão (rodada 321, 2026-12-25)
O revisor aprovou, e a revisão de segurança não achou vazamento nem burla entre lojas. Os dez pontos que sobraram foram
conferidos no código, e os dez procedem.

1. **O recado aparecia fora da tela (o mais importante).** Medido no Chromium, com o app inteiro: marcando pela data, o recado
   e os pedidos já agendados ficavam embaixo do cabeçalho em 1366x657 e 960x657, e acima da janela em 390x844; o motivo da
   recusa, embaixo do cabeçalho em 1366x657. Tirando o primeiro de uma lista de doze, aparecia a 1.200 pixels, abaixo da janela.
   Agora ele aparece no lugar do toque: embaixo dos feriados; no formulário quando não foi, e no lugar dele quando foi; e no
   lugar da linha tirada. Depois de marcar, diz quantos pedidos já estão agendados, com Ver os pedidos e **Ver na lista**, que leva até a linha do dia e a
   contorna. A folga embaixo desconta o Salvar, a barra das abas e a área segura do celular.
   - **A tela não vai sozinha até a linha.** Ir tiraria o recado de debaixo do dedo, e quem marca três feriados seguidos perderia
     o lugar. O recado já traz quantos pedidos são e o caminho até eles.
2. **O link Marcar os dias** ganhou a classe de botão secundário da própria tela. O contraste era 1,8 no tema escuro, no azul do
   navegador, e passou de 4,5 nos dois temas.
3. **"O delivery está fechado agora."** sai da linha que o banco devolveu (`comoFicouAgora`): só com o horário automático
   governando, `aberto` falso, e este período sendo o motivo. No controle manual, com hoje marcado e o delivery aberto, diz que
   ele continua aberto e que quem fecha é a pessoa. O cartão passa a decidir pelo horário que veio com a gravação, sem mexer no
   rascunho do horário ao lado, que não é dele.
4. **A conferência dos pedidos** tem três estados à vista, na lista e no recado. Conferir de novo mostra "Conferindo…" por pelo
   menos meio segundo, porque o erro sem internet volta na hora, e a segunda falha diz "Ainda não deu para conferir (...).
   Confira a internet.".
5. **No controle manual, tirar um dia** pergunta "No controle manual, quem abre e fecha o delivery é você, e isso não muda. Tirar
   da lista?".
6. **O toque dobrado caía no Sim.** Reproduzido nas três janelas: com o botão perto da borda de baixo, o foco rolava a tela e o
   segundo toque gravava. Ficaram as duas correções, porque cada uma cobre o que a outra deixa: o foco não rola, e a tela só
   anda depois do tempo de um toque dobrado; e o Sim demora o dobro disso para responder, para quem tocou de novo por não ver a
   pergunta. O Não responde sempre, porque não muda nada.
7. **No celular, os botões da pergunta** ficavam cobertos pelo Salvar. A folga era de 104 pixels e são precisos 117, mais a área
   segura. Agora é a conta dessas peças com 24 de sobra, e vale para as três peças até onde a tela é levada.
8. **Uma pergunta de cada vez no cartão**, e só enquanto é verdade. Responder uma não deixa a outra dizendo que o delivery está
   aberto.
9. **O ano 0000.** O banco aceitava seis datas que não existem nele (30 e 31 de fevereiro e o dia 31 dos quatro meses de trinta).
   As duas expressões do CHECK, e a do app, pedem o ano de 1000 em diante.
10. **Quem foi desligado ainda gravava.** Provado no banco: com o acesso antigo, a gerente e a administradora desligadas, as
    rebaixadas e um login sem cadastro gravavam tudo em `config_delivery`. Três regras RESTRICTIVE, iguais às da 20270331 e às
    que a 20270421 pôs em `mesas`.
    - **Tudo o que grava ali**, levantado no código e no catálogo do banco: as telas mandam upsert só com o que mudou, pelo mesmo
      caminho (`atualizarConfigDelivery`): o painel (botão e abertura automática), a aba Entrega e as Configurações do computador e
      do celular. Fora delas, só a função de borda do Console, que semeia o endereço da loja nova com a chave do servidor, e a
      exclusão da loja. Nenhuma função grava nesta tabela pelo nome, nem a `provisionar_tenant` nem o cadastro pago pelo site, e
      ela não tem gatilho nem visão. A `apagar_dados_estabelecimento`, da plataforma, apaga a linha na varredura por
      `tenant_id`, e não é barrada, porque só atende o super-admin; a `remover_tenant_provisionado` a leva em cascata. O cenário
      cobra que continue assim (texto corrigido no segundo ajuste).
    - **Quem está em dia tem o mesmo resultado de antes**, em cada uma das onze operações, para oito pessoas: gestão, caixa,
      garçom, outra loja, super-admin, servidor e visitante.
    - **A abertura automática no aparelho do desligado** tentava de novo a cada 30 segundos, calada, até o acesso vencer. Agora
      para na primeira recusa e só tenta de novo dez minutos depois (acerto da integração: sem isso, quem acabou de virar gerente, com o acesso de antes, ficava com o rótulo errado até reabrir o painel). Falha de conexão continua tentando.
    - **O que ele lê nos dias fechados:** "Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo.", a frase
      que a TD079 já tinha pronta.

Também entrou a lição da rodada 235: `mudarDiasFechados` lê antes de gravar, e entre as duas confere se quem pediu continua logado.

**Critérios novos:**

25. O recado de marcar e o de tirar, o motivo da recusa, os pedidos já agendados e o caminho até eles aparecem inteiros na tela,
    junto do toque, sem nada por cima; e Ver na lista deixa a linha do dia inteira à vista. Prova: `scripts/telas/diasFechados.mjs`,
    em 1366x657, 960x657 e 390x844 (com 34 pixels de área segura); "o recado aparece junto de onde a pessoa tocou" em
    `DiasFechados.test.jsx`, no computador e no celular.
26. O link Marcar os dias se lê nos temas claro e escuro, com as cores da tela. Prova: o mesmo roteiro (contraste de pelo menos
    4,5); `AbaEntrega.agendamento.test.jsx`.
27. O recado só diz que o delivery fechou quando o banco devolveu que fechou, nos dois sentidos da troca de controle. Prova: "o
    recado diz o que o banco devolveu" em `DiasFechados.test.jsx`; "como o delivery ficou depois de marcar" em
    `diasFechados.test.js`.
28. Conferindo, não deu e conferiu se distinguem, e o Conferir de novo que falha mostra que tentou. Prova: "a conferência dos
    pedidos diz em que pé está" em `DiasFechados.test.jsx`.
29. No controle manual, tirar um dia não promete que a loja abre. Prova: "tirar um dia no controle manual" em
    `DiasFechados.test.jsx`.
30. O toque dobrado não grava nem responde a pergunta, com o botão em qualquer altura da janela e o segundo toque de 0 a 420
    milissegundos depois. Prova: o roteiro do Chromium, 304 toques nas três janelas; "a pergunta de hoje, com o dedo ainda na
    tela" em `DiasFechados.test.jsx`. E no feriado que não pergunta, ou em qualquer botão do cartão que muda a grade de lugar,
    ele grava só o que o primeiro toque pediu (segundo ajuste). Prova: o mesmo roteiro, "toque dobrado na grade", com a gravação
    demorando de propósito; "o segundo toque do mesmo gesto não marca outro feriado" em `DiasFechados.test.jsx`.
31. A pergunta fica inteira acima do Salvar do celular e da área segura. Prova: o roteiro do Chromium, na mesma varredura.
32. O cartão nunca tem duas perguntas, nem uma que deixou de ser verdade. Prova: "uma pergunta de cada vez" e "a pergunta some" em
    `DiasFechados.test.jsx`.
33. Só a gestão ativa agora no cadastro grava em `config_delivery`, e ninguém em dia perdeu nada, nem a plataforma ao apagar uma
    loja. Prova: cenário 191, bloco 6; a guarda da migration, que cobra o nome, a guarda e a espera curta.
34. O período com o ano antes do 1000 não entra na coluna. Prova: cenário 191, bloco 3; `diasFechados.test.js`; a guarda.
35. Recusada uma vez pelo cadastro, a abertura automática não grava, não lê e não mostra nada nas voltas seguintes; a falha de
    conexão continua tentando. Prova: "o painel de quem foi desligado" em `DeliveryView.diaFechado.test.jsx`.

**Vistos falhando antes, pelo motivo certo:** 27 dos 32 testes novos, e oito dos que já existiam, com a expectativa nova. Os outros
cinco novos já passavam, e guardam o que não podia mudar (a falha de conexão continua tentando, o controle manual não fala do
delivery de agora ao marcar outro dia). No banco, o cenário 191 parou primeiro nas sete datas de antes do ano 1000, aceitas, e,
sem elas, na falta das três regras: os cinco acessos antigos gravavam nas onze operações. No Chromium, com o app de antes, 21 de
32 conferências falharam, entre elas o toque dobrado gravando nas três janelas e o link com contraste 1,8. A folga do celular foi
provada também sozinha: com os 104 pixels de antes, ou sem a área segura, o Salvar cobre a pergunta.

**Conferência final:** lint limpo, 12.271 testes em 735 arquivos (32 novos), build limpo, 3.404 conferências de banco (15 novas),
nenhuma falha, com a migration aplicada duas vezes, e 35 de 35 no roteiro do Chromium. As telas foram olhadas nas fotos dele, nas
três janelas e nos dois temas.

## Segundo ajuste da revisão (rodada 321, 2026-12-25)
O ponto obrigatório e o menor foram conferidos, e os dois procedem. O obrigatório ia além do que foi relatado.

1. **O toque dobrado num feriado que não pergunta marcava também o seguinte (obrigatório).** Reproduzido no Chromium, com o app
   inteiro e a gravação demorando de propósito: a resposta chega, o feriado marcado sai da grade, os outros andam uma casa, e o
   segundo toque grava o que parou debaixo do dedo. Medindo os outros botões do cartão, apareceram mais três com o mesmo
   defeito, e o pior era justamente **Não marcar**: a pergunta fecha, a grade sobe, e o segundo toque marcava um feriado que
   ninguém escolheu, em todas as alturas medidas.

   | Toque dobrado em | 1366x657 | 960x657 | 390x844 |
   |---|---|---|---|
   | Um feriado que não pergunta | 3 de 12 | 6 de 15 | 9 de 15 |
   | O mesmo, com um dia na lista | 3 de 12 | 6 de 15 | 6 de 15 |
   | Não marcar | 4 de 4 | 4 de 4 | 5 de 5 |
   | Sim, marcar e fechar | 2 de 4 | 2 de 4 | 3 de 5 |
   | Ver na lista | 1 de 5 | 1 de 5 | 2 de 5 |

   Quantas vezes gravou um feriado a mais, antes deste ajuste. Agora, zero em todas. Os botões Deixar marcado, "Sim, tirar",
   Desistir e Marcar na data à mão não gravavam a mais, e ficaram no roteiro, junto com Tirar, para continuar assim.

   Uma regra só cobre todos (`useToqueDobrado`): a grade não atende o segundo toque do mesmo gesto, venha ele de onde vier.
   - **Enquanto salva, e por mais 450 milissegundos depois que a grade mudou**, os feriados ficam apagados. A conta é da mudança, e
     não do toque, porque a rede pode demorar mais que o gesto inteiro.
   - **Depois de qualquer outro toque do cartão**, o segundo não vale durante os mesmos 450 milissegundos, e nada se apaga: não há
     nada sendo salvo, e a grade piscaria à toa. O toque que não valeu não recomeça a conta, então quem insiste é atendido.
   - **Por que não deixar o feriado marcado no lugar, como "Marcado"**, a outra saída sugerida: resolveria o primeiro caso, e não o de
     Não marcar nem o de Ver na lista, em que a grade anda sem perder ninguém.
   - **O roteiro não pegava** porque só dobrava o toque quando havia pergunta. Agora a gravação também demora, sempre menos que o
     intervalo entre os toques: se demora mais, o segundo cai no botão ainda apagado, e o defeito se esconde.
   - **Por que é intuitivo:** um toque continua marcando um feriado. A espera aparece, nos botões apagados, só quando a pessoa pode
     notar, que é depois de salvar.
2. **Nem toda gravação no banco escreve o nome da tabela (menor).** A `apagar_dados_estabelecimento` varre toda tabela com
   `tenant_id`, e `config_delivery` está entre elas. O texto da migration, o do cenário e o do item 10 acima dizem isso agora. No
   catálogo, ela é a única assim. O bloco 6 ganhou três conferências: que continua sendo a única, que a plataforma apaga a loja com
   as três regras no lugar, e que não sobra linha dela.

**Conferido e deixado como está:** o toque dobrado em Delivery, na lista das Configurações do celular, não alcança a grade da tela
que abre, em 390x844, 360x640 e 320x568, com e sem o horário automático.

**Vistos falhando antes, pelo motivo certo:** 7 dos 8 testes novos. O oitavo ("quem toca pela primeira vez no cartão é atendido na
hora") já passava, e guarda que a espera não atrase ninguém. Quatro testes que já existiam tocavam no feriado logo depois de outro
toque, e passaram a esperar outro gesto. No Chromium, 15 conferências falhavam, cinco em cada janela.

**Conferência final:** lint limpo, 12.279 testes em 735 arquivos (8 novos), build limpo, 3.407 conferências de banco (3 novas),
nenhuma falha, com a migration aplicada duas vezes, e 65 de 65 no roteiro do Chromium (30 novas): os 304 toques dobrados na
pergunta e mais 194 na grade, nas três janelas. As fotos da grade apagada e de volta foram olhadas no computador e no celular.

## Resultado do build (2026-12-25)
19 de 19 critérios em sim. Vistos falhando antes, pelo motivo certo:

- **Banco:** o cenário 191 sem a migration parou em "function delivery_horario_com_fechados does not exist". Com a migration
  alterada de propósito, em onze versões, reprova em todas: sem olhar a véspera, sem olhar hoje, sem o dia nos horários
  oferecidos, com a procura de sete dias, sem juntar os dias no cardápio ou no pedido, contando o cancelado, contando só o que
  não começou, contando fora da fila (os dois clientes passam) e contando o de outra loja no pedido ou no cardápio.
- **Regras e dados:** a regra dos dias não existia; o limite, os lotados e a limpeza dos campos, 6; marcar e tirar no banco, 9.
- **Loja:** a tela dos dias, 26 (o último, com a releitura tirada de propósito); a chave de agendar, 5; o painel no dia
  fechado, 3 (o quarto já passava pela regra nova e guarda que os dois lados não se desfaçam).
- **Cardápio:** 11.

As telas foram abertas no navegador, com o app inteiro e o Supabase falso do repositório: a configuração em 1366x657 e 960x657
(com e sem o sino do Jarvas, nos temas claro, escuro e o da marca), o celular em 390x844 nos dois temas, a chave com o limite, o
painel no dia fechado, e o cardápio em 390, 960 e 1366 do início à recusa por lotação. Isso mudou três coisas: o desenho do
calendário sumia no tema claro e agora segue a cor do texto, os feriados ficaram em duas colunas no celular, e os números do
limite ficaram centralizados.

Um teste da rodada 300 ("o cliente já tem três pedidos agendados") falhava às vezes com a máquina cheia, também no código de
antes (1 em 12, medido na base): ele olhava a confirmação sem esperar por ela. Agora espera.

Conferência final: 19 de 19 critérios em sim, lint limpo, 12.214 testes em 735 arquivos (131 novos), build limpo e 3.388
conferências de banco (100 novas), nenhuma falha, com a migration aplicada duas vezes. O cenário 191 depende da hora em que
roda, e passou também com a loja em fusos em que eram 00:02, 01:03, 11:03 e 15:03.
