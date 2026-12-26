# Delivery sem sobra do reteste: relatório sem a venda cancelada, retirada sem entregador, histórico legível, chave travada que explica e botão que cabe

## 1. Escopo
Rodada 298. Cinco achados confirmados no reteste do QA de 24/12/2026, frente Delivery, sobre a base
753833a3 (`integracao-qa-2412`). Cada um tem a causa conferida no código e um teste visto falhando antes da
correção.

1. **(importante) Relatório, aba Delivery, sem a venda cancelada no caixa.** "Operação do delivery", "Como o
   delivery paga" e "Bairros" contavam o pedido entregue cuja venda foi cancelada no caixa (no reteste, depois
   de cancelar a venda do 261224-026, de R$ 37,00, o quadro de comparação caiu de R$ 832,00 para R$ 795,00 e a
   Operação seguiu em R$ 967,00, igual ao Fechamento do delivery menos as 4 vendas canceladas, R$ 172,00). A
   causa: `DeliveryReport` somava os pedidos lidos do delivery sem cruzar com a
   venda. Agora a aba usa a mesma separação do Fechamento: `separarVendaCancelada(pedidos, vendasCanceladas)`,
   extraída de `fecharDelivery` em `src/features/delivery/regras/fechamentoDelivery.js`, sem regra duplicada.
   `operacaoDoDelivery` (`relatorioDelivery.js`) devolve o resumo, os bairros, os pagamentos e o tempo médio
   só com o que vale, mais a lista e o valor do que ficou de fora. A tela lê as vendas canceladas pela mesma
   `listarVendasCanceladasDoDelivery` do Fechamento, só para os pedidos entregues que leu (todos os lidos, para
   a troca de período no topo não precisar reler), e mostra embaixo da Operação: "Fora destas contas: 1 pedido entregue com a venda cancelada no caixa (R$ 37,00)." A planilha
   e o PDF da aba exportam os mesmos números da tela. Se a leitura dos pedidos ou das vendas canceladas falha,
   a aba mostra o erro com "Tentar de novo" e esconde a Operação, os Bairros e Como o delivery paga, em vez de
   mostrar zeros; o quadro "Delivery x Frente de caixa", que vem das vendas, continua.
2. **(importante) Retirada não tem entregador nem corrida.** O cartão da retirada oferecia o seletor; no
   reteste, o caixa escolheu entregador para a 261224-027 e o Pagamento passou de 3 entregues e R$ 18,00 para
   4 e R$ 24,00. Agora:
   - `pedidoTemEntregador(pedido)` (nova, em `acessoAoDelivery.js`) diz que só a entrega leva entregador, e
     `mudarEntregadorDoPedido` recusa a retirada para qualquer cargo;
   - `CardPedido` não mostra o bloco Entregador na retirada, nem o entregador que um dado antigo tenha
     gravado;
   - o Pagamento dos entregadores (`calcularFechamento` e `idsAPagarDoEntregador`, em `entregadores.js`)
     ignora a retirada, inclusive a antiga com entregador: não conta e não é marcada como paga junto;
   - **o banco recusa** (migration `20270430_retirada_sem_entregador.sql`, que nasceu como 20270414 e passou
     para depois da 20270420 da main na integração): o corpo de `delivery_pedido_so_operacao` ganha mais uma
     conferência, que recusa o login do app pondo ou trocando
     entregador ou valor da corrida num pedido de retirada, com "Pedido de retirada não tem entregador: o
     cliente busca no balcão." (`check_violation`).
3. **(menor) Histórico de ações legível.** A linha da troca de etapa mostrava o código `delivery:status`. A
   causa: `tipoLog` (`apoio.jsx`) não tinha o prefixo `delivery` em `ACTION_TYPE_META` e caía no código
   cru. Agora aparece "Delivery", e `AbaLogs` ganhou o chip "Delivery". O filtro já existente em
   `useRelatorios` (`action_type` igual ao filtro ou começando por `filtro:`) cobre o chip, então
   `useRelatorios.js` não mudou.
4. **(menor) Cardápio do delivery só para ver, explicado.** Com a permissão de produtos e sem ser gerente
   ou admin, o caixa abria a aba Cardápio com a chave travada e o texto ao passar o mouse dizendo "Clique
   para tirar do ar". Agora a aba mostra "Só a gerência muda o cardápio online. Aqui você confere o cardápio
   do delivery." (texto do ajuste 1; o rascunho dizia "Aqui você vê o que está no site.", mas a aba lista
   também o que está fora do site), e o texto da chave diz de quem é a decisão, sem "Clique": "Está no cardápio online. Só a gerência
   tira do ar." (produto), "Está no cardápio online. Só a gerência tira do site." (combo), "Fora do cardápio
   online. Só a gerência volta a oferecer." e, ligado e fora da vitrine, o motivo seguido de "Só a gerência
   muda esta chave." Na seção de combos, a explicação "Use a chave para tirar um combo..." vira "Só a
   gerência tira um combo do site ou muda a foto e a descrição." Para a gerência, nada muda.
5. **(menor) A confirmação de cancelar cabe no cartão.** Com "Aceitar e preparar", "Cancelar mesmo" e
   "Voltar" numa linha sem quebra, o "Voltar" passava da borda (23 px no reteste, gerente a 1400x900). Agora
   `.delivery-view__pedido-acoes` quebra a linha, e "Cancelar mesmo" e "Voltar" ficam num grupo próprio
   (`.delivery-view__pedido-confirmar`, `role="group"`, "Cancelar este pedido?") que ocupa a linha inteira:
   cada botão com a largura do próprio texto e o que sobra dividido entre os dois, sem largura mínima e com o
   texto podendo quebrar se a fonte do estabelecimento for maior.

Docs e manuais: `DELIVERY.md` (tabela de Permissões e a seção nova "Sem sobra do reteste"), `RELATORIOS.md`
(seção nova "Aba Delivery e Histórico de ações"), manual do delivery (entregador, cancelar, cardápio e
pagamento) e manual dos relatórios (filtro Delivery e a linha "Fora destas contas").

## 2. Fora de escopo
- O número da aba Comandas no celular contando os espelhos do delivery (é da rodada 299).
- As abas Complementos e Entrega e taxas, que também ficavam travadas para quem não é da gerência sem dizer
  por quê (não foram achados do reteste; ficaram nos resíduos e foram resolvidas no "Reteste 3 pela tela", no
  fim deste spec).
- A exportação do Histórico de ações, que ainda leva o código da ação (`useRelatorios.js`, fora do trecho do
  filtro que esta rodada pode mexer; resíduo).
- O quadro "Delivery x Frente de caixa", que soma pelas vendas (`compararOrigens`), e não pelos pedidos: a
  venda cancelada já não entra nele.
- Limpar as retiradas antigas que já têm entregador gravado: o app passa a ignorá-las, e a consulta de
  leitura está na migration; apagar é decisão do dono.
- O celular (`DeliveryModulo`, da rodada 299): conferido, ele não tem seletor de entregador; o nome do
  entregador só entra na mensagem de "saiu para entrega", que a retirada não usa (ela tem a mensagem de
  "pronto para retirar", rodada 291). Nada a mudar lá.

## 3. Origem e decisões
- **Base das regras.** `RELATORIOS.md`: a venda cancelada fica fora de todos os relatórios. `DELIVERY.md`,
  Como receber: a retirada o cliente busca no balcão, e o espelho começa com RETIRADA NO LOCAL para o pedido
  não sair na mochila de um entregador.
- **O pedido da venda cancelada sai de toda a aba**, inclusive de Pedidos e do Tempo médio, e não só do
  faturamento: ele continua entregue no Delivery, mas o que foi desfeito no caixa não é operação do período.
  A linha "Fora destas contas" mostra quantos e quanto, para o número não sumir sem explicação.
- **Sem conseguir ler as vendas canceladas, a aba não mostra a Operação.** Mostrar os números com a venda
  cancelada dentro seria exatamente o defeito, e mostrar zeros seria um número falso. A tela diz "Não foi
  possível conferir as vendas canceladas no caixa agora. Os números do delivery ficam de fora até carregar.",
  com o botão "Tentar de novo", como o Fechamento faz; a Operação, os Bairros e Como o delivery paga somem até
  a leitura dar certo. A falha ao ler os pedidos segue o mesmo caminho (antes ela também mostrava a Operação
  zerada embaixo do aviso). O quadro "Delivery x Frente de caixa" continua, porque vem das vendas que a tela
  já tem.
- **O banco recusa a retirada com entregador.** É regra do dado, não decisão de quem pode o quê: vale para
  caixa, gerente e admin. Sem a recusa, qualquer login do app pela API gravaria a corrida, e o app novo
  apenas a esconderia. A migration troca só o corpo de `delivery_pedido_so_operacao` (CREATE OR REPLACE
  FUNCTION): o gatilho continua o mesmo, a lista das cinco colunas e a saída para quem não é o app ficam
  iguais (o guarda `deliverySegurancaPedidoSqlGuard` continua valendo), a função continua sem SECURITY
  DEFINER e fechada ao app.
- **Sem trava de tabela, e por isso sem o laço com NOWAIT.** A lição do `memory/learnings.md` (pedir as
  tabelas com NOWAIT, num laço com prazo total, nunca `lock_timeout` por tabela) é sobre a migration que
  precisa da trava da tabela: `LOCK TABLE`, ou trocar o gatilho ou a policy, que pedem a tabela. Esta não
  precisa: `CREATE OR REPLACE FUNCTION` troca só o corpo da função no catálogo, e o gatilho
  `delivery_pedidos_so_operacao` continua o mesmo, ligado à função pelo identificador, que não muda. Pôr um
  `LOCK TABLE` só para seguir a receita criaria a espera que a lição quer evitar. O cenário 175 (bloco 6)
  prova: a migration aplica com uma gravação do painel aberta em `delivery_pedidos`, com `lock_timeout` de
  2 s para o caso de ela precisar esperar, e termina sem segurar trava nenhuma na tabela nem nos itens.
- **A retirada antiga com entregador continua andando.** A recusa só vale quando entregador ou valor mudam
  para algo não nulo. Mudar a etapa, chegar a entregue e marcar como paga não mexem nas duas colunas e
  passam; tirar (os dois nulos) passa. Assim a migration não prende pedido nenhum que já esteja no painel.
- **O cartão esconde o entregador da retirada antiga**, em vez de mostrar com um aviso: na retirada não há
  corrida, e o Pagamento já não a conta.
- **O filtro Delivery entra só pelo chip.** O filtro de `useRelatorios` já aceita o prefixo.
- **A confirmação desce para a linha de baixo** em vez de encolher os três botões na mesma linha: em 240 px
  de coluna não há como três botões legíveis caberem lado a lado. Na linha de baixo, cada botão tem a largura
  do próprio texto e o que sobra é dividido (`flex: 1 1 auto`): com metade exata para cada um, "Cancelar
  mesmo" quebrava em duas linhas nas colunas de 280 e 240 px; assim, fica numa linha só em todas.

## 4. Arquivos afetados
- `src/features/delivery/regras/fechamentoDelivery.js`: `separarVendaCancelada`, usada por `fecharDelivery`.
- `src/features/relatorios/regras/relatorioDelivery.js` e o teste: `operacaoDoDelivery`.
- `src/features/relatorios/desktop/DeliveryReport.jsx`, `.css` e o teste: leitura das vendas canceladas, a
  linha "Fora destas contas", e o erro com "Tentar de novo" e sem a Operação zerada.
- `src/features/delivery/regras/acessoAoDelivery.js` e o teste: `pedidoTemEntregador` e a recusa em
  `mudarEntregadorDoPedido`; o teste também prende o corpo da última definição do gatilho no banco.
- `src/features/delivery/dados/entregadores.js` e o teste: o Pagamento sem a retirada.
- `src/features/delivery/desktop/CardPedido.jsx` e `DeliveryView.css`: sem o bloco Entregador na retirada; a
  confirmação de cancelar num grupo próprio que quebra a linha.
- `src/features/delivery/desktop/CardPedido.retirada.test.jsx` e `CardPedido.confirmarCancelar.test.jsx`
  (novos).
- `src/features/delivery/desktop/AbaCardapio.jsx`, `CardProduto.jsx`, `CardComboDelivery.jsx` e
  `SecaoCombosDelivery.jsx`; teste novo `DeliveryView.cardapioSoLeitura.test.jsx`.
- `src/features/relatorios/desktop/apoio.jsx` e o teste; `AbaLogs.jsx`; teste novo
  `AbaLogs.delivery.test.jsx`.
- `supabase/migrations/20270414_retirada_sem_entregador.sql` e
  `scripts/cenarios-banco/175-retirada-sem-entregador.sql` (novos). O `scripts/cenarios-banco/rodar.sh` é do
  integrador e não muda nesta rodada (o ajuste 1 desfez a linha que o rascunho tinha trocado): a 20270414
  entra no fim da lista de reaplicação na integração.
- `docs/03_REGRAS_DE_NEGOCIO/DELIVERY.md`, `docs/03_REGRAS_DE_NEGOCIO/RELATORIOS.md`,
  `src/features/manuais/conteudo/delivery.js` e `relatorios.js`.

## 5. Critérios de aceite
1. Na aba Delivery, com dois pedidos entregues (um de venda cancelada no caixa), a Operação, o Tempo médio,
   Como o delivery paga e Bairros contam só o que vale (R$ 400,00, 3 pedidos, 1 entregue, nos números do
   teste). **Prova:** `DeliveryReport.test.jsx`, "DeliveryReport, venda cancelada no caixa"; e
   `relatorioDelivery.test.js`, "operacaoDoDelivery, sem a venda cancelada no caixa", que confere o mesmo
   resultado de `fecharDelivery`.
2. A linha "Fora destas contas: 1 pedido entregue com a venda cancelada no caixa (R$ 37,00)." aparece só
   quando há venda cancelada, e a exportação leva os números sem ela. **Prova:** os mesmos dois testes.
3. As vendas canceladas são lidas só para os pedidos entregues que a aba leu (`["p1","p4"]` no teste). Se a
   leitura dos pedidos ou das vendas canceladas falha, a aba mostra o erro e "Tentar de novo", esconde a
   Operação, os Bairros e Como o delivery paga (nem zerados) e mantém "Delivery x Frente de caixa"; tentar de
   novo relê e, dando certo, mostra os números sem a venda cancelada. **Prova:** `DeliveryReport.test.jsx`, os
   três últimos casos de "DeliveryReport, venda cancelada no caixa".
4. O cartão da retirada não mostra o bloco Entregador para o caixa nem para a gerência, em nenhuma etapa,
   nem o entregador e o valor de um dado antigo; a entrega mantém o seletor. **Prova:**
   `CardPedido.retirada.test.jsx`.
5. `mudarEntregadorDoPedido` devolve falso na retirada para todos os cargos. **Prova:**
   `acessoAoDelivery.test.js`, "mudarEntregadorDoPedido, a retirada não tem entregador".
6. O Pagamento dos entregadores não conta a retirada, nem a antiga com entregador, e não a marca como paga.
   **Prova:** `entregadores.test.js`, "pagamento do entregador sem retirada".
7. No banco, caixa, gerente e admin são recusados ao pôr entregador, só o entregador ou só a corrida na
   retirada, com a frase da recusa, e nada fica gravado; sem a migration, o caixa gravava. **Prova:**
   cenário 175, blocos 1 e 2.
8. A entrega continua: escolher, trocar, ajustar, tirar e pagar a corrida; o painel segue sem mudar o valor
   do pedido. **Prova:** cenário 175, bloco 3, e o cenário 98 inteiro.
9. A retirada antiga com entregador anda de etapa, é marcada como paga e pode ficar sem entregador; trocar
   entregador ou valor é recusado. **Prova:** cenário 175, bloco 4.
10. O servidor passa direto; a função segue sem SECURITY DEFINER, fechada ao app, e o gatilho é o mesmo.
    **Prova:** cenário 175, bloco 5, e `deliverySegurancaPedidoSqlGuard.test.js`.
11. A migration aplica com uma gravação do painel aberta em `delivery_pedidos`, sem esperar, sem segurar
    trava na tabela, e aplica duas vezes sem erro. **Prova:** cenário 175, bloco 6, que aplica a migration de
    novo por cima do banco já montado com ela (o `montar.sh` aplica todas as migrations antes dos cenários).
    A reaplicação no fim do `rodar.sh` fica com o integrador (ajuste 1).
12. O Histórico de ações mostra "Delivery" na linha de `delivery:status`, e o chip "Delivery" filtra só o
    delivery; "Todos" volta a mostrar tudo. **Prova:** `apoio.test.jsx`, "tipoLog do delivery", e
    `AbaLogs.delivery.test.jsx`.
13. Para o caixa com a permissão de produtos, a aba Cardápio mostra o aviso da gerência, nenhum texto de chave
    tem "Clique", e a seção de combos explica sem mandar usar a chave; para a gerência, nada muda. **Prova:**
    `DeliveryView.cardapioSoLeitura.test.jsx`.
14. A confirmação de cancelar é um grupo próprio, e o CSS quebra a linha e divide o que sobra entre os dois
    botões; no navegador, os três botões terminam dentro do cartão nas colunas de 340, 312, 280 e 240 px (o
    máximo e o mínimo da coluna do quadro). **Prova:** `CardPedido.confirmarCancelar.test.jsx` (estrutura e
    CSS; o jsdom não faz layout) e a medida no Chromium (seção "Conferência no navegador").
15. Texto de tela sem travessão nem emoji, e manuais só com nomes que existem na tela. **Prova:**
    `travessaoGuard`, `emojiGuard` e os testes de conteúdo dos manuais.

## 6. Edge cases
- **Pedido entregue com venda cancelada e sem total na venda:** entra na linha de fora com o total do pedido
  (regra do Fechamento, `separarVendaCancelada`).
- **Pedido cancelado no Delivery** (sem venda): continua contando como cancelado na Operação, como antes; a
  separação só tira o entregue com venda cancelada.
- **Nenhum pedido entregue lido:** a leitura das vendas não vai ao banco (lista vazia), e a linha "Fora destas
  contas" não aparece. Com entregues só fora do período, a linha também não aparece.
- **Retirada antiga já paga ao entregador:** o app não a conta mais em nada do Pagamento: ela sai de A pagar,
  e sai também do valor pago e do Total da tela (`calcularFechamento` pula a retirada antes de somar). O
  carimbo `entregador_pago_em` no pedido e a saída do caixa feita naquele pagamento (a sangria "Pagamento
  entregador X, 4 entregas") ficam como foram gravados. Num período com esse caso, o pago da tela fica menor que o
  dinheiro que saiu do caixa (texto corrigido no ajuste 1; a outra saída está nos resíduos).
- **App antigo depois da migration** (ordem errada): o seletor ainda aparece na retirada e, ao escolher, o
  caixa lê "Não foi possível atribuir o entregador. Tente novamente.", sem gravar nada.
- **Pedido sem `tipo_entrega`** (anterior à coluna): é entrega, como sempre foi (a coluna nasceu com
  DEFAULT 'entrega').
- **Fonte maior escolhida pelo estabelecimento:** os botões da confirmação podem quebrar o texto em duas
  linhas, mas continuam dentro do cartão (conferido com uma fonte mais larga, a 17 px, nas quatro larguras).
- **Leitura que falha e volta:** "Tentar de novo" relê os pedidos e as vendas canceladas; enquanto lê, a aba
  mostra "Carregando o movimento do delivery...", e o botão não fica disponível para dois toques seguidos. O
  "PDF" e o "Excel" da aba ficam desligados, com a dica ao lado, até a leitura dar certo (ajuste da integração).
- **Período cujo único movimento é o pedido da venda cancelada:** a Operação aparece zerada, com a linha "Fora
  destas contas" embaixo, e não "Nenhum movimento no período selecionado" (ajuste da integração).

## 7. Ordem segura de publicação
1. Publicar o app desta rodada (merge e deploy). Ele já esconde o seletor na retirada e já ignora a retirada
   no Pagamento; funciona com o banco de antes.
2. Depois, aplicar `supabase/migrations/20270430_retirada_sem_entregador.sql` no SQL Editor (o dono), sempre
   depois da 20270420 (agendar pedido, da main): antes dela, a 20270430 para no começo sem mudar nada. Ela
   não pede a tabela, então pode ir no horário de operação.
3. Conferir só lendo: `SELECT pg_get_functiondef('public.delivery_pedido_so_operacao()'::regprocedure)` mostra
   a frase "Pedido de retirada não tem entregador"; a consulta de leitura do cabeçalho da migration conta as
   retiradas antigas com entregador.
4. Para voltar atrás: reaplicar o CREATE OR REPLACE FUNCTION da 20270420.

As migrations 20270412 e 20270413, da base, não foram tocadas e seguem pendentes em produção.

## Conferência no navegador (critério 14)
Página temporária, fora de `src/` e apagada depois, servida pelo Vite local (com uma URL do Supabase falsa,
em 127.0.0.1, porque o cartão não lê nada ao abrir): o `CardPedido` real, com o `tema.css` e o
`DeliveryView.css` reais, dentro do quadro real (`.delivery-view__kanban` e `.delivery-view__coluna`), gerente,
pedido em Novo pedido. A coluna foi fixada em 340, 312, 280 e 240 px (o máximo e o mínimo que o CSS da coluna
permite, então qualquer largura do computador cai entre elas), numa janela de 1400x900 do Chromium
(Playwright), e o X de cancelar foi tocado em todos os cartões. A medida é a borda direita de cada botão contra
a borda de fora do cartão (positivo é para fora):

| Coluna | Antes, "Voltar" | Antes, "Cancelar mesmo" | Depois, os três botões |
|---|---|---|---|
| 340 px | 23 px para fora | dentro | 13 px para dentro, numa linha só cada um |
| 312 px | 51 px para fora | dentro | 13 px para dentro, numa linha só cada um |
| 280 px | 83 px para fora | 12 px para fora | 13 px para dentro, numa linha só cada um |
| 240 px | 123 px para fora | 52 px para fora | 13 px para dentro, numa linha só cada um |

O "antes" a 340 px dá os mesmos 23 px do reteste (22,7 px), com a mesma fonte do tema. Depois, "Aceitar e
preparar" ocupa a primeira linha, e "Cancelar mesmo" e "Voltar" a segunda; os 13 px são o recuo interno do
cartão (12 px) mais a borda. Com uma fonte mais larga (DejaVu Sans a 17 px nos botões), os três continuam
dentro nas quatro larguras, e "Cancelar mesmo" passa a duas linhas só em 280 e 240 px. Com metade exata para
cada botão (o desenho do rascunho desta rodada), "Cancelar mesmo" quebrava em duas linhas já com a fonte do
tema em 280 e 240 px; por isso o grupo divide só o espaço que sobra.

## Por que a tela continua intuitiva
- A retirada não oferece uma escolha que não existe: quem olha o cartão não precisa saber que a corrida não
  vale para quem busca no balcão.
- A aba Delivery do Relatório bate com o Fechamento, e o que saiu da conta aparece numa linha, com o valor.
- No Histórico, a linha diz "Delivery" em vez de um código, e o filtro tem o mesmo nome do menu.
- A chave travada diz quem decide antes de alguém tentar, em vez de convidar a clicar e não responder.
- A confirmação de cancelar fica inteira à vista, logo embaixo do botão principal, com "Cancelar mesmo" e
  "Voltar" lado a lado e legíveis em qualquer largura da coluna.
- Quando a leitura falha, a aba não mostra zero como se fosse verdade: diz o que faltou e oferece "Tentar de
  novo" no mesmo lugar.

## Resultado do build (2026-12-25)
- **Testes novos: 33.** 29 vistos falhando antes da correção, pelo motivo certo, com os arquivos de produção da
  base (753833a3) postos no lugar e a migration 20270414 fora: R$ 437,00 no lugar de R$ 400,00 na Operação, o
  seletor de entregador no cartão da retirada, a retirada contada no Pagamento e marcada como paga, a regra
  deixando trocar entregador na retirada, o corpo do gatilho sem a recusa, o código `delivery:status` cru e sem
  o chip, o title com "Clique" e sem o aviso, o CSS sem quebra de linha e sem o grupo. Os três do erro da aba
  Delivery falharam também contra o rascunho desta rodada (ele mostrava a Operação zerada e não tinha "Tentar de
  novo"). Os outros 4 prendem o que não pode mudar e passam antes e depois: a entrega mantém o seletor e a
  regra, "Voltar" desfaz a confirmação, e a gerência continua com a chave que convida a mexer.
- **Cenário 175:** 27 conferências passando, com o bloco 1 mostrando o defeito com o gatilho de antes; a
  20270414 aplicava de novo sem erro no fim do `rodar.sh`, com a linha que o ajuste 1 desfez (agora a
  reaplicação desta rodada é a do bloco 6).
- **Lint e build** limpos.
- **Suíte completa:** 742 arquivos e 12120 testes passando. Com a máquina carregada por outras sessões, o
  `manuaisRotulosGuard` (que não é desta rodada) passou do limite de 5 s duas vezes; sozinho ele leva de 3,3 a
  3,7 s, o mesmo tempo com os manuais da base, e passou na rodada final com a máquina livre.
- **Cenários completos:** 3149 conferências, nenhuma falha (a base dá 3121; as 28 a mais são as 27 do 175 e a
  reaplicação da 20270414). Com a máquina carregada, o bloco 16 do cenário 174 (rodada 297, nota fiscal e
  cancelamento ao mesmo tempo, com esperas de 0,1 s a 1,2 s) falhou duas vezes; com a máquina livre, passou
  rodando desta pasta e de uma cópia dela, e a base também passa.

## Resíduos
- **A planilha exportada do Histórico de ações** leva o `action_type` cru (`useRelatorios.js`, na montagem
  das linhas da exportação), fora do trecho que esta rodada podia mexer.
- **Complementos e Entrega e taxas** ficavam travadas para quem não é da gerência sem dizer por quê.
  Resolvido no "Reteste 3 pela tela", no fim deste spec (critérios 49 a 53): as duas abas dizem no alto que
  são da gerência, a chave e o campo travados dizem o mesmo, e o que manda agir só aparece para quem pode.
  Saiu dos resíduos.
- **A exportação da aba Delivery com a leitura falhando** já não sai com zeros (ajuste 1), e os botões "PDF"
  e "Excel" ficam desligados com a dica à vista enquanto a aba lê e com a leitura falhando (ajuste da
  integração, ponto 2). Saiu dos resíduos.
- **O PDF e a planilha da aba Delivery não dizem quantos pedidos ficaram fora** por venda cancelada: o
  arquivo mostra menos pedidos que o Delivery sem a linha "Fora destas contas". A montagem está em
  `exportDelivery` (`useRelatorios.js`), fora do território; os números já existem em `operacaoDoDelivery`
  (`vendasCanceladas.length` e `valorVendasCanceladas`), e basta a aba passá-los junto quando a montagem os
  usar.
- **Retirada antiga já paga e o valor pago da tela.** Com a retirada fora de `calcularFechamento`, a corrida
  antiga que já foi paga sai do valor pago e do Total, e a saída do caixa daquele pagamento continua lá
  (caso de borda corrigido no ajuste 1). A outra saída, se o dono preferir que o pago da tela bata sempre com
  o dinheiro que saiu, é continuar contando em Entregues, Total e pago só a retirada antiga já paga, e nunca
  a não paga (A pagar e o botão Pagar seguem sem ela). Fica para o dono decidir; o caso só existe em retirada
  que teve entregador escolhido antes desta rodada e foi paga.
- **Retiradas antigas com entregador gravado** continuam no banco; o app as ignora, e a consulta de leitura
  está no cabeçalho da migration.
- **Para o integrador:** `supabase/schema.sql` e os tipos do banco não mudam (só o corpo de uma função).
  `20270414_retirada_sem_entregador` entra no fim da lista de reaplicação do `rodar.sh` (esta rodada não
  mexe no arquivo, que é do integrador). A nota de atualização desta rodada
  fica para a integração: "No Delivery, o pedido de retirada não tem mais entregador nem corrida, a
  confirmação de cancelar cabe no cartão e o cardápio diz quando só a gerência pode mudar. No Relatório, a
  aba Delivery deixa de fora o pedido com a venda cancelada no caixa, e o Histórico de ações mostra o
  delivery pelo nome, com filtro próprio."
- **A migration 20270414** (hoje 20270430) fica para o dono aplicar, depois do deploy.

## Ajuste 1 da revisão
A revisão independente da rodada 298 pediu um ponto obrigatório e três menores. Os quatro foram conferidos
no código e confirmados; nenhum discordado.

1. **(obrigatório) `scripts/cenarios-banco/rodar.sh` volta ao que está em 753833a3.** O rascunho tinha
   trocado a linha da lista de reaplicação para pôr a 20270414 no fim, e o arquivo é do integrador: a linha é
   uma só, todas as rodadas com migration a editam, e o merge com as rodadas 299, 300 e a integração dava
   conflito certo. A reaplicação que vale nesta rodada é a do bloco 6 do cenário 175: o `montar.sh` já monta
   o banco com a 20270414 (aplica todas as migrations), e o bloco 6 a aplica de novo por cima, com
   `ON_ERROR_STOP`, com uma gravação do painel aberta e sem esperar. O cabeçalho do cenário 175 e o texto da
   conferência 175.6 passam a dizer isso, o critério 11 também, e os resíduos dizem ao integrador:
   "`20270414_retirada_sem_entregador` entra no fim da lista de reaplicação do `rodar.sh`".
2. **(menor) A exportação da aba Delivery não sai com números falsos.** Com a leitura dos pedidos ou das
   vendas canceladas falhando, a tela já escondia a Operação, mas o `useEffect` continuava passando a
   `onExportar` o resumo zerado, e o PDF saía com "Delivery: 0 pedido(s), 0 cancelado(s) · Taxas: R$ 0,00",
   sem bairros nem formas de pagamento. O mesmo acontecia enquanto a aba lia. Agora, enquanto lê e enquanto
   a leitura falha, `DeliveryReport` chama `onExportar(null)`, e o `exportDelivery` (que já sai sem fazer
   nada quando não recebe dados) não monta arquivo. Dando certo o "Tentar de novo", a exportação volta a
   receber os números sem a venda cancelada. Desligar os botões com uma dica e pôr a linha "Fora destas
   contas" no arquivo ficaram nos resíduos (`RelatorioView.jsx` e `useRelatorios.js`, fora do território); o
   primeiro foi feito no ajuste da integração.
3. **(menor) O spec e o `DELIVERY.md` dizem o que o código faz.**
   (a) O caso de borda da retirada antiga já paga dizia que "o histórico de pagamento já feito não muda".
   Não é o que a tela mostra: `calcularFechamento` pula a retirada antes de somar, então a corrida antiga
   já paga sai também do valor pago e do Total, enquanto a saída do caixa "Pagamento entregador X, 4
   entregas" fica no caixa. O texto do spec, do `DELIVERY.md` e do manual do Pagamento passa a dizer isso. A
   outra saída (continuar contando só a retirada antiga já paga) muda a regra e fica para o dono, nos
   resíduos; o ajuste seguiu a correção principal pedida, que é a do texto.
   (b) O `DELIVERY.md` dizia que a retirada antiga anda "porque o gatilho só recusa quando as duas colunas
   mudam". O gatilho recusa quando o entregador ou o valor da corrida mudam e um deles fica preenchido
   (cenário 175, blocos 2 e 4, que recusam "só com o entregador", "só com a corrida" e `entregador_id = NULL`
   sozinho). A frase passa a ser essa, com "mudar a etapa, marcar como paga e tirar os dois passam".
4. **(menor) O cardápio que o caixa só confere não convida a clicar em nada.** O produto sem descrição dizia
   "Sem descrição, clique em editar para caprichar." também para quem não é da gerência, que não tem o
   Editar; agora diz "Sem descrição.", e a gerência segue lendo o convite. O aviso da aba trocou "Aqui você vê
   o que está no site." por "Aqui você confere o cardápio do delivery.", porque a aba lista também o que está
   fora do site. Na mesma aba, o cardápio vazio mandava o caixa tocar em "Novo produto" ou em "Importar
   cardápio do PDV", botões que ele não tem; agora diz "A gerência ainda não pôs produtos no cardápio online."
   (achado na conferência do critério novo, que olha todos os textos da aba). A dica do manual do cardápio
   acompanha o aviso novo.

### Critérios novos
16. O `scripts/cenarios-banco/rodar.sh` é igual ao de 753833a3. **Prova:** `git diff 753833a3 --
    scripts/cenarios-banco/rodar.sh` vazio.
17. Enquanto a aba Delivery lê, e com a leitura dos pedidos ou das vendas canceladas falhando, a exportação
    recebe `null` (com `{ falhou }` dizendo se é falha, desde o ajuste da integração), e nenhum aviso com o
    resumo zerado sai; com o "Tentar de novo" dando certo, ela recebe os
    números sem a venda cancelada, e só eles. **Prova:** `DeliveryReport.test.jsx`, "DeliveryReport,
    exportação sem número falso".
18. Para o caixa com a permissão de produtos, nenhum texto da aba Cardápio (o texto da tela e os `title` e
    `aria-label`) tem "clique": o produto sem descrição diz "Sem descrição.", o aviso diz "Só a gerência
    muda o cardápio online. Aqui você confere o cardápio do delivery.", e o cardápio vazio diz "A gerência
    ainda não pôs produtos no cardápio online."; a gerência segue com "Sem descrição, clique em editar para
    caprichar.". **Prova:** `DeliveryView.cardapioSoLeitura.test.jsx`.
19. O cenário 175 continua passando inteiro, com a conferência 175.6 dizendo que a migration aplica de novo
    por cima do banco já montado com ela. **Prova:** `npm run cenarios-banco`.
20. O spec, o `DELIVERY.md`, o `RELATORIOS.md` e os manuais dizem o que o código faz sobre a retirada antiga
    já paga, sobre quando o gatilho recusa e sobre a exportação com a leitura falhando. **Prova:** leitura
    contra `calcularFechamento`, o corpo da 20270414 e o cenário 175; os testes de conteúdo dos manuais.

### Por que a tela continua intuitiva
- Quem só confere o cardápio não lê convite para um botão que não tem, nem no cartão, nem no cardápio vazio.
- O aviso da aba diz o que a pessoa faz ali (conferir), sem prometer que tudo o que aparece está no site.
- O arquivo exportado nunca mostra zero como se fosse verdade; a tela já diz o que faltou e oferece "Tentar
  de novo".

### Resultado do ajuste 1
- **Testes novos: 7.** Seis vistos falhando antes da correção, pelo motivo certo: os quatro da exportação
  (a aba passava o resumo zerado, e não `null`, ao ler e com as duas leituras falhando, e um aviso com
  faturamento zero saía antes do "Tentar de novo" dar certo), o do produto sem descrição ("Sem descrição."
  não existia; o texto era o convite a clicar) e o do cardápio vazio (a frase da gerência não existia). O
  sétimo prende o que não pode mudar e passa antes e depois: a gerência segue com o convite a editar. O teste
  do aviso da aba mudou de frase e falhou antes pelo mesmo motivo. O teste "o recorte por período vale para
  as vendas e para os pedidos" passou a esperar o último aviso com dados, porque o primeiro agora é `null`.
- **Lint e build** limpos.
- **Suíte completa:** 742 arquivos e 12127 testes passando (12120 da rodada mais os 7 novos).
- **Cenários completos:** 3148 conferências, nenhuma falha, numa pasta e porta próprias desta volta
  (`/var/lib/postgresql/gm-cen-r298-aj1`, porta 55981; o Postgres foi parado e a pasta apagada no fim). São
  as 3149 da rodada menos a reaplicação da 20270414 no fim do `rodar.sh`, que saiu com a linha devolvida ao
  integrador; as 27 do cenário 175 passam, com a 175.6 aplicando a migration de novo por cima do banco já
  montado com ela.
- **Fora do território:** nada. O `rodar.sh` voltou a ser igual ao da base.

## Ajuste da integração
Ajuste da revisão da integração (branch `integracao-qa-2412`, commit 651a256c, com as rodadas 298, 299 e 300
juntas). A revisão pediu cinco pontos; os cinco foram conferidos no código e confirmados, nenhum discordado.
Os pontos 1, 2, 3 e 5 ficam aqui. O ponto 4 (a segurança S-1 da rodada 299, `ehComandaDeDelivery`) está
registrado no "Ajuste da revisão" de `specs/comandas-e-avisos-que-batem.md` e no `DELIVERY.md`.

1. **(baixo, segurança A-1) O período cujo único movimento é o pedido da venda cancelada mostra a Operação
   zerada e a linha do que ficou de fora.** `DeliveryReport` decidia "Nenhum movimento no período
   selecionado" olhando só as vendas e os pedidos que valem, então o período com um único pedido entregue e a
   venda dele cancelada no caixa dizia que não houve movimento, enquanto o Delivery mostrava o pedido entregue e
   o Fechamento o mostrava à parte. Agora o pedido que ficou de fora também conta (`foraPorVendaCancelada`): a
   Operação aparece com Pedidos 0 e Faturamento R$ 0,00, e a linha "Fora destas contas: 1 pedido entregue com a
   venda cancelada no caixa (R$ 37,00)." embaixo.
2. **(menor) O "PDF" e o "Excel" da aba Delivery ficam desligados, com a dica à vista, enquanto os números
   não chegam.** O ajuste 1 já impedia o arquivo com zeros, mas os botões continuavam com cara de disponíveis e,
   tocados, não faziam nada nem diziam por quê: o dado da exportação ficava num `useRef` de `useRelatorios.js`,
   que não redesenha a tela. Agora é estado do gancho (`exportacaoDelivery`, com `dados` e `falhou`), e a aba
   Delivery passa `desabilitado` e `dica` ao `ExportBar`, como a aba Cancelamentos já faz. `DeliveryReport`
   chama `onExportar(null, { falhou })`: lendo, a dica é "Os números do delivery ainda não chegaram."; com a
   leitura dos pedidos ou das vendas canceladas falhando, "Os números do delivery não carregaram. Use o Tentar
   de novo antes de exportar.". Dando certo o "Tentar de novo", os botões voltam e exportam os números sem a
   venda cancelada. O estado novo só é escrito pela aba Delivery e só é lido pela barra dela: a barra das outras
   abas continua ligada e sem dica, e a leitura do delivery terminando não redesenha a aba que está à vista. O
   recorte por período ("Hoje", "30 dias") continua valendo para o quadro "Delivery x Frente de caixa" exportado.
3. **(menor, texto) "Retirada" só quer dizer o pedido que o cliente busca, no Pagamento.** O texto do manual
   e do `DELIVERY.md` usava "retirada" também para o dinheiro que sai do caixa ao pagar o entregador, na mesma
   frase em que falava da retirada antiga. O manual passa a dizer "Se a corrida desse pedido já tinha sido
   paga, o dinheiro que saiu do caixa naquele pagamento continua registrado, mas o valor não aparece mais como
   pago na tabela.", e o `DELIVERY.md`, "a saída do caixa feita naquele pagamento (a sangria "Pagamento
   entregador ...")". Procurando o mesmo nos textos da rodada: o passo de antes, no mesmo trecho do manual,
   dizia "O valor sai do caixa como uma retirada." e passa a dizer "como uma sangria." (o nome que o movimento
   tem no caixa); este spec dizia "a retirada do caixa" em três lugares (o caso de borda, o resíduo da retirada
   antiga e o ajuste 1) e passa a dizer "a saída do caixa".
5. **(menor, podia repetir produto) A janela do produto do Delivery fala em português e não cadastra o
   mesmo produto duas vezes.** O Salvar de `ModalProduto.jsx` mostrava o texto cru da falha ("TypeError: Failed
   to fetch", a mensagem do banco). E, no produto novo, a falha depois do cadastro (a foto, a galeria ou a
   camada do delivery) e a falta de resposta do banco deixavam a pessoa tocar em Salvar de novo, e o segundo
   Salvar criava outro produto. Agora (corrigido no ajuste 2 da integração, abaixo: este ajuste resolveu a falha
   depois do cadastro, mas não a falta de resposta, porque o produto só virava edição quando o cadastro respondia
   com o id; o segundo Salvar depois de um cadastro sem resposta ainda chamava o cadastro outra vez):
   - a etapa do cadastro usa `fraseDaGravacaoDoProduto` do Cadastro de Produtos (só importada, nada mudou em
     `src/features/cardapio/**`), com `{ novo: true }` no produto novo: sem resposta, "Sem internet, não deu
     para saber se o cadastro foi gravado. Feche a janela e confira a lista antes de cadastrar de novo.",
     que não afirma que nada foi gravado (trocada no ajuste 2 da integração: a lista do Cardápio do delivery não
     mostra o produto gravado sem a camada do delivery, e fechar a janela perdia a conferência); na recusa de acesso, "Nada foi gravado. Seu acesso pode ter mudado:
     saia do sistema e entre de novo.";
   - a foto, a galeria e a camada do delivery têm frases próprias (`fraseDoSalvarDoProduto`, em
     `src/features/delivery/regras/fraseDoProdutoDoDelivery.js`), que dizem o que já ficou gravado e o que
     resolve: "O produto foi cadastrado, mas a foto não foi enviada. Confira a internet e toque em Salvar de
     novo." (trocada no ajuste 2 da integração: a foto que falha não segura mais a camada do delivery), "... mas
     ainda não entrou no cardápio do delivery. Toque em Salvar de novo.", e na recusa de acesso
     a frase de acesso sem o "Nada foi gravado";
   - o produto novo cadastrado vira edição dele na mesma janela, como a janela do Cadastro de Produtos faz
     desde a rodada 300: o Salvar seguinte não chama o cadastro outra vez, e só regrava nome, preço e categoria
     se a pessoa os mudou. A foto vai para o mesmo lugar do produto e a camada do delivery é um upsert por
     produto, então repetir as duas não duplica nada;
   - o Salvar que falhou depois de começar a gravar (inclusive o dos extras) relê a lista de produtos e o
     cardápio do delivery ao fechar a janela (`onReler`, passado por `AbaCardapio`).

### Critérios novos
21. Com o pedido da venda cancelada como único movimento do período, a aba mostra a Operação com Pedidos 0 e
    Faturamento R$ 0,00 e a linha "Fora destas contas", e não "Nenhum movimento". **Prova:**
    `DeliveryReport.test.jsx`, "com o pedido da venda cancelada como único movimento, mostra a Operação zerada
    e a linha do que ficou de fora".
22. Enquanto a aba Delivery lê, o "PDF" e o "Excel" ficam desligados, a dica "Os números do delivery ainda não
    chegaram." aparece ao lado e tocar não exporta nada. **Prova:** `RelatorioView.exportarDelivery.test.jsx`,
    "enquanto os números do delivery não chegam, PDF e Excel ficam desligados, com a dica à vista".
23. Com a leitura dos pedidos ou das vendas canceladas falhando, os botões ficam desligados com a dica "Os
    números do delivery não carregaram. Use o Tentar de novo antes de exportar."; com o "Tentar de novo" dando
    certo, voltam e o Excel sai com os números do delivery. `DeliveryReport` passa `{ falhou: false }` lendo e
    `{ falhou: true }` com a falha. **Prova:** o mesmo arquivo, "com a leitura falhando, a dica manda usar o
    Tentar de novo; dando certo, os botões voltam e exportam" e "sem conseguir conferir as vendas canceladas,
    também fica desligado com a dica da falha"; `DeliveryReport.test.jsx`, "DeliveryReport, exportação sem
    número falso".
24. As outras abas exportam como antes: a aba Vendas segue com os botões ligados e sem dica depois de passar
    pelo Delivery que ainda lia, não redesenha quando a leitura do delivery termina, e o PDF dela sai com o
    título dela. O período vale para a exportação do Delivery ("Hoje" só com a venda de hoje, "30 dias" com as
    duas). **Prova:** o mesmo arquivo, "as outras abas exportam como antes e não redesenham quando a leitura do
    delivery termina" e "o arquivo leva os números do período escolhido, e trocar o período troca o arquivo"; `PlanilhaDeVendas.test.jsx`.
25. No Pagamento, o manual e o `DELIVERY.md` usam "retirada" só para o pedido que o cliente busca; o dinheiro
    do pagamento é "o dinheiro que saiu do caixa", "a saída do caixa" ou "sangria". **Prova:** leitura; os
    testes de conteúdo dos manuais, o `manuaisRotulosGuard`, o `travessaoGuard` e o `emojiGuard`.
26. No produto novo sem resposta do banco, a janela mostra "Sem internet, não deu para saber se o cadastro foi
    gravado. Deixe a janela aberta e toque em Salvar quando a internet voltar: se ele já foi gravado, o Salvar
    termina o mesmo produto." e o que vale no modo (critério 30), sem "fetch" na tela, e fechar relê a lista de
    produtos e o cardápio do delivery; na recusa de acesso, a frase de acesso, sem o texto do banco. (Reescrito no
    ajuste 2 da integração; a frase de antes mandava fechar a janela e conferir a lista.)
    **Prova:** `ModalProduto.test.jsx`, "ModalProduto do Delivery, produto novo sem resposta do banco" (3).
27. Com o produto novo cadastrado e a foto ou a camada do delivery falhando, a frase diz o que ficou gravado e o
    que tocar, sem o texto do banco, e o Salvar seguinte não chama o cadastro outra vez (grava a foto e a camada
    no mesmo produto, e o nome novo, se mudou, no mesmo produto). Desde o ajuste 2 da integração, a foto que falha
    não segura a camada: o produto entra no cardápio do delivery sem foto (a foto de antes, na edição), e a frase
    é "O produto entrou no cardápio do delivery, mas a foto não foi enviada. Confira a internet e toque em Salvar
    de novo."; a camada que falha diz "O produto foi cadastrado, mas ainda não entrou no cardápio do delivery.
    Toque em Salvar de novo." **Prova:** o mesmo arquivo, "ModalProduto do Delivery, produto cadastrado e a etapa
    seguinte que falha" (3, o da foto reescrito no ajuste 2 da integração), e `fraseDoProdutoDoDelivery.test.js`.
28. Nenhuma frase do Salvar do produto leva o texto do banco ou do navegador, em nenhuma etapa. **Prova:**
    `fraseDoProdutoDoDelivery.test.js` (13 neste ajuste, 17 desde o ajuste 2 da integração, com a etapa
    "conferir", o modo e a foto já enviada).

### Por que a tela continua intuitiva
- Botão que não faz nada agora aparece desligado e diz por quê, ao lado dele, no mesmo padrão da aba
  Cancelamentos; quando os números chegam, a barra fica como sempre foi.
- O período que só tem o pedido desfeito no caixa mostra zero com a explicação embaixo, em vez de dizer que não
  houve movimento enquanto o Delivery mostra um pedido entregue.
- A janela do produto diz o que aconteceu em palavras do dia a dia: o que ficou gravado, o que faltou e o que
  tocar. Sem resposta do banco, não convida a cadastrar de novo, e a lista se relê sozinha ao fechar. (Desde o
  ajuste 2 da integração, manda deixar a janela aberta e tocar em Salvar, que confere na lista relida.)
- Tocar em Salvar de novo depois de uma falha na foto ou na camada do delivery termina o mesmo produto, sem criar
  um repetido. Depois de um cadastro sem resposta, isso não valia neste ajuste: o segundo Salvar chamava o
  cadastro de novo. Passou a valer no ajuste 2 da integração.
- No manual do Pagamento, "retirada" é só o pedido que o cliente busca; o dinheiro que sai do caixa tem o nome
  que o caixa mostra.

### Resíduos do ajuste
- **A janela do combo do Delivery** (`ModalComboDelivery.jsx`) ainda mostra o texto cru da falha da foto. Não
  repete combo (o combo nasce no Cadastro de Produtos), e fica fora do ponto pedido.
- **No modo só delivery, o produto gravado sem a camada do delivery** (a resposta perdida no cadastro, com a
  janela fechada antes de salvar de novo) fica em `products` sem aparecer na aba Cardápio; no integrado ele
  aparece em "Escolher e importar". "Tocar em Salvar de novo antes de fechar resolve nos dois" não era verdade
  neste ajuste (o segundo Salvar cadastrava de novo); passou a ser no ajuste 2 da integração, abaixo, e o que
  sobra está nos resíduos dele.
- **O arquivo exportado do Delivery** ainda não leva a linha "Fora destas contas" (resíduo de antes, sem
  mudança).
- **O realtime do Delivery** (`usePedidosDelivery`) relê os pedidos quando nasce uma linha em `pending` com o
  carimbo `delivery`; a comanda do salão aberta pelo login `delivery` provoca uma releitura a mais, sem mudar
  nada na tela. Some quando o dono reservar o login (pendência registrada no spec da rodada 299).
- **Para o integrador, a nota de atualização** pode ganhar: "No Relatório, o PDF e o Excel da aba Delivery
  ficam desligados, com o motivo ao lado, até os números chegarem. A janela do produto do Delivery diz em
  palavras simples o que não foi salvo e não repete o produto ao salvar de novo. As comandas do salão de quem
  entra com o login delivery voltam a aparecer."

### Resultado do ajuste da integração
- **Testes novos: 38**, nos cinco pontos (o ponto 4 entra na conta; o registro dele está no spec da rodada
  299). Rodados com os arquivos de produção da base (651a256c) no lugar dos deste ajuste, 35 falharam pelo
  motivo certo: a linha "Fora destas contas" não aparecia com o pedido de fora sozinho (1); os botões da aba
  Delivery não ficavam desligados nem mostravam a dica (4); a comanda do salão do login `delivery` sumia (11);
  a janela do produto mostrava "TypeError: Failed to fetch" e o texto do banco, não relia a lista ao fechar e
  chamava o cadastro de novo no segundo Salvar (6); e o módulo das frases não existia (13). Os outros 3 prendem
  o que não pode mudar e passam antes e depois: o espelho e a retirada continuam espelho, sem marca nenhuma
  não é espelho, e o período do alto vale para a exportação do delivery. Três testes que já existiam em
  `DeliveryReport.test.jsx` passaram a conferir o `{ falhou }` e falham com a base pelo mesmo motivo.
- **Lint e build** limpos.
- **Suíte completa:** 753 arquivos e 12280 testes passando, nenhum estourou o tempo.
- **Cenários de banco:** sem banco (nenhuma migration nem cenário mudou; a 20270414 continua igual).
- **Conferência no navegador:** não feita neste ajuste; a barra desligada usa o mesmo `ExportBar` da aba
  Cancelamentos, com o mesmo estilo de dica.
- **Fora do território:** nada. `src/features/cardapio/**` só foi importado; o código de `usePdv`,
  `useSidebar`, `useMobilePage`, `MobilePage` e `SaldoModal` não mudou, só os testes ligados à regra do
  espelho; `PDV.md` não foi tocado.

## Ajuste 2 da integração
Ajuste da revisão do a30f38c5, feito no ajuste 3 da integração (`integracao-qa-2412`, base 889b4f54, com as rodadas
298, 299 e 300 e os ajustes juntos). Os pontos 6 a 9 ficam aqui; os pontos 1 a 5 (da revisão do b3908aa3 e do
integrador) estão no "Ajuste 3 da integração" de `specs/acesso-mudado-com-frase-clara.md`. Os quatro foram conferidos
no código antes de mexer e se confirmaram; nenhum discordado. Sem migration e sem cenário de banco; nada foi lido nem
testado em produção, e a 20270414 não foi tocada.

6. **(podia repetir produto) O Salvar seguinte a um cadastro sem resposta confere na lista relida antes de
   cadastrar.** Conferido no código: no a30f38c5, o produto novo só virava edição quando o `addProduct` respondia com
   o id; sem resposta, o `produtoCriado` ficava vazio, e o segundo Salvar chamava o `addProduct` de novo, repetindo o
   produto que tinha sido gravado. Agora vale o mesmo princípio do produto novo do grupo de escolha (ponto 1 do ajuste
   3 da integração), pela mesma regra pura (`conferirCadastrosSemResposta`, de
   `src/features/cardapio/regras/cadastroSemResposta.js`) e pelo mesmo gancho de releitura (`useRelerProdutos`): antes
   do `addProduct`, a janela guarda os ids da lista; na falha de rede (sem ser recusa de acesso nem da mensalidade),
   guarda o nome e a categoria tentados. O Salvar seguinte relê a lista: com um produto que não estava nela, com o
   mesmo nome e a mesma categoria, segue como edição dele (sem `addProduct`; o nome, o preço e a categoria só são
   regravados se a pessoa os mudou), e grava a foto e a camada do delivery nele. Sem produto novo na lista relida,
   cadastra. Com a releitura falhando, não cadastra nada e repete a frase (no segundo ajuste da revisão, a frase da
   releitura recusada é a da recusa). Um produto de mesmo nome que já existia antes não conta (no segundo ajuste da
   revisão: "antes" é a lista deste aparelho, e o preço tentado também é conferido). A frase diz a verdade sobre onde o produto aparece, conferido no código: no modo só delivery, o
   produto gravado sem a camada do delivery não aparece no Cardápio do delivery, a não ser com "Publicar produto novo
   automaticamente" ligado (o gatilho `publicar_produto_novo_no_delivery`, da 20261215, olha só
   `config_delivery.sincronizar_automatico`, e não o módulo); no integrado, aparece na conta de "Escolher e importar
   (N)" (`produtosParaImportar`), ou já no cardápio com a mesma chave ligada. Frase do produto novo sem resposta:
   "Sem internet, não deu para saber se o cadastro foi gravado. Deixe a janela aberta e toque em Salvar quando a
   internet voltar: se ele já foi gravado, o Salvar termina o mesmo produto." e, no integrado, "Se fechar, procure o
   nome no cardápio e em “Escolher e importar” antes de cadastrar de novo."; no só delivery, "Fechada a janela, ele
   pode ficar gravado sem aparecer no cardápio do delivery." As frases falsas deste spec foram corrigidas: "Tocar em
   Salvar de novo depois de uma falha termina o mesmo produto, sem criar um repetido." e "Tocar em Salvar de novo
   antes de fechar resolve nos dois." (que não valiam para o cadastro sem resposta), a introdução do item 5 do ajuste
   da integração, a frase citada nele e o critério 26.
7. **(texto e o que fica gravado) A foto ou a galeria que falham não seguram a camada do delivery, e a foto já enviada
   não vira "Nada foi gravado".** Conferido no código: no a30f38c5, a falha da foto saía antes da camada do delivery,
   então o produto novo ficava fora do cardápio do delivery e a frase só falava da foto; e na edição do integrado, com
   a foto nova já enviada (o arquivo do produto trocado no mesmo lugar, com upsert) e a camada falhando, a frase era a
   da edição: "Não deu para salvar. Nada foi gravado, tente de novo.". Das duas saídas pedidas, (a) gravar a camada do
   delivery com a foto anterior e avisar só da foto, ou (b) completar as frases, a escolhida foi a (a): o produto entra
   no cardápio do delivery na hora, com a descrição, a disponibilidade e os extras gravados, e só a foto fica para o
   Salvar seguinte, que é o que a frase diz; com a (b), o produto continuaria fora do cardápio por causa de uma foto, e
   a frase teria de explicar duas faltas. Agora a camada é gravada com a foto que já estava (nenhuma, no produto novo;
   a foto da galeria é de outro produto e nunca é usada sem a cópia), os extras também, e no fim a frase fala só da
   foto: "O produto entrou no cardápio do delivery, mas a foto não foi enviada. Confira a internet e toque em Salvar de
   novo." (na edição, "O resto foi salvo, mas ..."; na galeria, "a foto da galeria não foi usada"). A janela fica com a
   foto escolhida. A camada que falha leva em conta a foto: com a foto já enviada, no integrado, "A foto nova foi
   enviada, mas a descrição não foi salva. Toque em Salvar de novo."; no só delivery, "O nome e o preço foram salvos e
   a foto nova foi enviada, mas a descrição não."; no produto novo com a foto também falhando, "O produto foi
   cadastrado, mas a foto não foi enviada e ele ainda não entrou no cardápio do delivery."; sem internet, nenhuma
   delas afirma que não entrou ("sem internet não deu para saber se ..."). O critério 27 foi atualizado.
8. **(texto) A nota do pagamento do entregador fala em sangria, e não em retirada.** Conferido no código: a nota da
   aba Entregadores (`FechamentoEntregadores.jsx`) dizia "o valor sai do caixa como uma retirada (sangria)", e
   "retirada" no Delivery é o pedido que o cliente busca. Agora: "Ao confirmar o pagamento, o valor sai do caixa como
   uma sangria e as corridas ficam marcadas como pagas.", igual ao manual. Procurado o mesmo duplo sentido nos outros
   textos do Delivery (as telas, os manuais e o `DELIVERY.md`): só esta nota.
9. **(teste instável) O "Salvo" das telas da impressão limpa o temporizador.** Conferido no código: `useSalvarSecao.js`
   (rodada 254, usado por `SecaoQuandoImprimir`, `PerfilImpressora`, `SecaoRoteamento`, `SecaoPontos` e
   `LayoutComanda`) chamava `setTimeout` de 2,5 s a cada Salvar, sem guardar nem limpar. Com a máquina carregada, o
   temporizador disparava depois do fim do ambiente de teste, e o Vitest saía com erro com os testes passando; na
   tela, o "Salvo" de um segundo Salvar sumia pelo tempo do primeiro. Agora o temporizador é guardado, limpo quando um
   Salvar novo começa e quando a tela sai. Procurado o mesmo padrão nos 51 arquivos de código tocados pelas rodadas
   298, 299 e 300 (de 753833a3 a 889b4f54): `AvisoAcessoMudado.jsx` cancela o quadro no fim, `useMobilePage.js` e as
   linhas 234 e 745 de `SessaoProvider.jsx` limpam os seus; sobra a linha 393 de `SessaoProvider.jsx` (resíduo,
   abaixo). Nenhum teste mostrou falha por ela, e o arquivo é de `src/context`, fora do território deste ajuste.

### Arquivos do ajuste 2 da integração
- `src/features/delivery/desktop/ModalProduto.jsx` e `.test.jsx`; `src/features/delivery/regras/fraseDoProdutoDoDelivery.js`
  e `.test.js` (pontos 6 e 7). A regra e o gancho vêm de `src/features/cardapio/` (ajuste 3 da integração, no spec da
  rodada 300).
- `src/features/delivery/desktop/FechamentoEntregadores.jsx` e `FechamentoEntregadores.test.jsx` (novo; ponto 8).
- `src/features/impressao/hooks/useSalvarSecao.js` e `useSalvarSecao.test.jsx` (novo; ponto 9).
- `docs/03_REGRAS_DE_NEGOCIO/DELIVERY.md` e este spec. Os manuais não mudaram: o do Delivery já dizia "O valor sai do
  caixa como uma sangria." e não cita as frases da janela do produto.

### Critérios novos
29. **O Salvar seguinte a um cadastro sem resposta não cadastra de novo o produto que foi gravado.** Com o produto na
    lista relida, segue como edição dele: o cadastro é chamado uma vez só, a camada do delivery vai para o id achado, e
    o preço mudado depois da falha é regravado no mesmo produto; com a releitura ainda falhando, o cadastro não é
    chamado e a frase fica; um produto de mesmo nome que já existia antes não conta, e o Salvar cadastra. **Prova:**
    `ModalProduto.test.jsx`, "ModalProduto do Delivery, o Salvar seguinte a um cadastro sem resposta (ajuste 3 da
    integração)" (5 testes, com a lista de produtos num estado que a releitura muda).
30. **A frase do produto novo sem resposta manda deixar a janela aberta e diz onde o produto aparece em cada modo.**
    **Prova:** `fraseDoProdutoDoDelivery.test.js`, os 3 primeiros testes de "a etapa do cadastro" (o só delivery, o
    integrado e a releitura que falha), e `ModalProduto.test.jsx`, "no integrado, a frase diz onde procurar se a janela
    for fechada" e o bloco "produto novo sem resposta do banco".
31. **A foto ou a galeria que falham não seguram a camada do delivery, e a frase fala só da foto.** No produto novo, a
    camada é gravada sem foto e o Salvar seguinte grava a foto no mesmo produto; na edição, a camada vai com a foto de
    antes e a descrição nova. **Prova:** `ModalProduto.test.jsx`, "a foto que falha não segura a camada do delivery: o
    produto entra sem foto, a frase fala só da foto, e o Salvar de novo não cria outro" e "a foto que falha não segura
    a descrição: a camada é gravada com a foto de antes, e a frase fala só da foto"; `fraseDoProdutoDoDelivery.test.js`,
    "a foto e a galeria (a camada do delivery já foi gravada)" (3).
32. **A foto nova já enviada com a camada do delivery falhando não diz "Nada foi gravado".** **Prova:**
    `ModalProduto.test.jsx`, "no integrado, a foto já enviada com a camada que falha não diz que nada foi gravado";
    `fraseDoProdutoDoDelivery.test.js`, os testes da foto já enviada no só delivery e no integrado, o da foto e da
    camada falhando juntas, e "nenhuma frase leva o texto do banco ou do navegador" (todas as etapas, modos e casos).
33. **A nota do pagamento do entregador diz "sangria", sem "retirada".** **Prova:** `FechamentoEntregadores.test.jsx`.
34. **O temporizador do "Salvo" não fica para depois do desmonte, e um Salvar novo recomeça a contagem.** **Prova:**
    `useSalvarSecao.test.jsx` (4 testes, com temporizadores falsos: o "Salvo" some em 2,5 s, o aviso de que não entrou
    fica, nenhum temporizador depois do desmonte, e um temporizador só depois de dois Salvar), e as 23 telas e
    ganchos de `src/features/impressao/` passando. Valia só para o desmonte depois do gravar; o desmonte durante o
    gravar entrou no segundo ajuste da revisão (critério 37).
35. **Sem travessão e sem emoji no texto novo.** **Prova:** `travessaoGuard.test.js` e `emojiGuard.test.js` na suíte.

### Os testes vistos falhando antes
Para cada um, a minha versão foi guardada fora do repositório, a da base foi posta com `git show 889b4f54:<arquivo>`,
o teste rodou e a minha versão voltou; nenhum `git stash`. Os testes foram escritos antes do código. Saídas em
`/tmp/claude-0/s/870365890291/scratchpad/aj3/`.
- Pontos 6 e 7 (`vermelho-pontos-6-7.txt`, `ModalProduto.jsx` e `fraseDoProdutoDoDelivery.js` da base): 18 falhas
  em 30. Em `fraseDoProdutoDoDelivery.test.js`, 10 (as frases novas, a etapa "conferir", a foto já enviada e a
  conferência de todas as etapas, que na base dava "undefined" na etapa "conferir", que ela não conhecia). Em `ModalProduto.test.jsx`, 8; na
  primeira volta, dois testes de comportamento paravam antes, na frase nova. Com a espera neutra ("Sem internet, não
  deu para saber", que a base já tinha) e as conferências do que foi gravado antes da frase, a segunda volta
  (`vermelho-pontos-6-7-comportamento.txt`, só o `ModalProduto.test.jsx`) falhou pelo motivo certo: o cadastro chamado
  2 vezes, e não 1, no Salvar seguinte com o produto na lista relida e com o preço mudado; a releitura chamada 0
  vezes com ela falhando; a camada do delivery chamada 0 vezes com a foto do produto novo falhando, e não chamada com
  a foto de antes e a descrição nova na edição; "A foto nova foi enviada ..." ausente com a camada falhando; e as
  frases novas do produto sem resposta (só delivery e integrado). Passa na base o do produto de mesmo nome que já
  existia, que é guarda.
- Ponto 8 (`vermelho-ponto8.txt`): a nota dizia "como uma retirada (sangria)".
- Ponto 9 (`vermelho-ponto9.txt`, o gancho da base): 2 de 4 falham, "expected 1 to be +0" (o temporizador vivo depois
  do desmonte) e "expected 2 to be 1" (dois temporizadores depois de dois Salvar). Os 2 que passam prendem o que não
  pode mudar (o "Salvo" some em 2,5 s; o aviso de que não entrou fica).

### Decisões do ajuste 2 da integração
- **A camada do delivery antes da foto (opção a).** O produto aparece no cardápio do delivery na hora, e a falha fica
  do tamanho do que faltou: a foto. A frase fica curta e verdadeira, e o Salvar seguinte só tenta a foto de novo
  (a camada é um upsert por produto, que repetir não duplica).
- **Sem a lista relida, o Salvar não cadastra.** O mesmo do grupo de escolha: cadastrar às cegas é o que repetia o
  produto. A janela fica aberta, com a frase, até a internet voltar.
- **O produto achado entra como está gravado.** O nome, o preço e a categoria que o banco tem são a base; o Salvar só
  regrava o que a pessoa mudou depois da falha, como já fazia com o produto cadastrado que vira edição.
- **A frase diz onde o produto aparece em cada modo**, em vez de mandar conferir uma lista que, no só delivery, não o
  mostra. A janela passa `integrado` (o `ehAddon`) para `fraseDoSalvarDoProduto`.

### Por que a tela continua intuitiva
- Sem resposta do banco, a janela diz o que fazer (deixar aberta e tocar em Salvar) e o Salvar faz a conferência
  sozinho: a pessoa não precisa procurar o produto nem saber se ele foi gravado.
- A foto que não foi não esconde o produto do cardápio do delivery, e a frase fala só dela.
- A nota do pagamento usa a palavra que o caixa mostra, sangria; "retirada" fica só para o pedido que o cliente busca.

### Resíduos do ajuste 2 da integração
- **O produto gravado sem resposta com a janela fechada**, no modo só delivery e com "Publicar produto novo
  automaticamente" desligado, fica em `products` sem aparecer no Delivery, e um "Novo produto" com o mesmo nome cria
  outro (a conferência é da janela aberta). A frase avisa antes de fechar. Resolver pede guardar a tentativa fora da
  janela ou mostrar no Delivery os produtos sem a camada, e fica para uma rodada própria.
- **A janela do combo do Delivery** (`ModalComboDelivery.jsx`) continua mostrando o texto cru da falha da foto e do
  salvar (`error.message`), como no resíduo do ajuste da integração.
- **O temporizador da linha 393 de `src/context/SessaoProvider.jsx`** (`conferirMeuCadastro`, rodada 297, mexido na
  300): um `setTimeout` sem guardar o id, que tira a releitura do cadastro de dentro do aviso do supabase-js. É de 0
  ms e tem as guardas da sessão e do token, mas não é cancelado quando o provedor sai. Nenhum teste mostrou falha por
  ele; o arquivo é de `src/context`, fora do território deste ajuste.

### Resultado do ajuste 2 da integração
Um commit só com o ajuste 3 da integração (pontos 1 a 9; os pontos 1 a 5 estão no spec da rodada 300).
- **Testes novos: 16** nos pontos 6 a 9 (4 a mais em `fraseDoProdutoDoDelivery.test.js`, reescrito para as frases
  novas, com 9 testes novos no lugar de 5 antigos; 7 em `ModalProduto.test.jsx`, com 2 reescritos; 1 em `FechamentoEntregadores.test.jsx`; 4 em
  `useSalvarSecao.test.jsx`). Com os 19 dos pontos 1 a 5, 35 no ajuste.
- `npm run lint`: limpo.
- `npm test`: 758 arquivos e 12345 testes, todos passando, nenhum estourou o tempo. Durante a suíte, os arquivos da
  base de `ModalProduto.jsx` e `fraseDoProdutoDoDelivery.js` ficaram no lugar por alguns segundos, para a segunda
  volta dos testes vistos falhando; depois de restaurados, `src/features/delivery/` rodou de novo sozinho (60
  arquivos e 1017 testes, todos passando), com a versão final dos testes.
- `npm run build`: limpo (só o aviso de sempre do `%VITE_ROOT_DOMAIN%` sem valor na máquina).
- Sem banco: nenhuma migration nem cenário mudou; nada foi lido nem testado em produção.
- Nenhum servidor Vite nem de teste ficou aberto (nenhum foi aberto neste ajuste).

## Segundo ajuste da revisão
Ajuste da revisão independente do 3f8281cc (o ajuste 3 da integração das rodadas 298, 299 e 300), na branch
`integ-final-ajuste-b`. A revisão pediu um ponto obrigatório e seis menores. Aqui ficam o obrigatório, os menores 2 e
4 e a parte do Delivery dos menores 1 e 6; os menores 3 e 5, e a parte do grupo de escolha dos menores 1 e 6, estão no
"Segundo ajuste da revisão" de `specs/acesso-mudado-com-frase-clara.md`. Todos foram conferidos no código antes de
mexer e se confirmaram; nenhum discordado. Sem migration e sem cenário de banco; nada foi lido nem testado em
produção, e as migrations 20270412, 20270413 e 20270414 não foram tocadas.

- **Obrigatório, ponto 7 (a): os extras gravados com a foto que falhou passam a ser a base do Salvar seguinte.**
  Conferido no código: desde o 3f8281cc, com a foto falhando, o Salvar grava a camada do delivery e os extras e termina
  com erro, com a janela aberta; mas `extrasOriginais` só era preenchido na leitura inicial da biblioteca. O Salvar
  seguinte calculava o que ligar e desligar contra os extras de quando a janela abriu, e a mudança feita entre as duas
  tentativas se perdia, com a tela dizendo que deu certo. Antes do 3f8281cc a falha da foto saía antes dos extras, e
  o caso não existia. Exemplo da revisão, refeito no teste: extras {Molhos}; a pessoa troca por {Bebidas}, escolhe uma
  foto e ela falha (liga Bebidas, desliga Molhos, "O resto foi salvo, mas a foto não foi enviada."); a pessoa volta a
  marcar Molhos, desmarca Bebidas e salva: nenhuma chamada de ligar nem de desligar, "Alterações salvas.", e no banco
  ficava {Bebidas} com {Molhos} na tela. Agora cada ligar ou desligar que deu certo atualiza a base (põe ou tira o
  grupo); o que falhou continua na diferença e é tentado de novo no Salvar seguinte. Vale também para o Salvar que
  termina com "não deu para ajustar os extras", e para o produto novo (o extra desmarcado depois da foto que falhou é
  desligado).
- **Menor 1, no Delivery: o preço tentado também é conferido na lista relida.** Conferido no código: a lista de antes
  é a da memória do aparelho, e um produto de mesmo nome e categoria cadastrado por outro aparelho depois da carga era
  adotado; o Salvar seguinte regravava nele o preço (`updateProduct(50, { price: 32 })` na prova da revisão) e a
  camada do delivery (foto vazia, disponível, ordem 0). Agora a janela guarda o preço tentado com o nome e a
  categoria, e a regra (`conferirCadastrosSemResposta`) só aceita um produto com o mesmo preço (no "Ajuste 3 da
  integração", abaixo: o preço tentado vai com duas casas, como o banco grava, e os centavos são contados pelo texto
  decimal; antes, o preço de três casas não batia e o produto era cadastrado de novo); o produto de outro
  preço não é tomado, e o Salvar cadastra o produto desta pessoa. Sobra o produto do outro aparelho com o mesmo nome,
  a mesma categoria e o mesmo preço, cadastrado enquanto este estava sem resposta (resíduo, abaixo). A regra e a
  decisão (preço, e não reler antes) estão no spec da rodada 300.
- **Menor 2, o "Salvo" das telas da impressão e a tela que sai durante o gravar.** Conferido no código: o
  temporizador era criado depois do `await gravar(...)`, sem conferir se a tela ainda estava montada; com a tela
  fechada durante o gravar, ele nascia depois do desmonte e ninguém o limpava (na prova, `vi.getTimerCount()` 1 em vez
  de 0). Agora `useSalvarSecao` guarda se a tela está montada (posto em falso no desmonte, junto com a limpeza do
  temporizador) e, depois do gravar, não muda o aviso, não muda o "salvando" nem cria o temporizador se a tela já saiu.
  Procurado o mesmo padrão (um `setTimeout` depois de um `await`, sem conferir o desmonte) nos ganchos de
  `src/features/impressao/hooks/`: só este.
- **Menor 4, o produto achado na lista relida fica no registro de ações.** Conferido no código: o `logAction`
  "delivery:produto:criar" só rodava quando o cadastro respondia com o id; na adoção, o produto que esta pessoa
  cadastrou na tentativa sem resposta seguia como edição e não deixava rastro de quem o cadastrou. Agora a adoção
  registra "delivery:produto:criar" com "Produto de delivery criado: X-BACON (achado na lista relida, depois de um
  cadastro sem resposta)", com o nome e o cargo de quem salvou, uma vez só (o Salvar seguinte já é edição). O registro
  continua sem esperar resposta, como os outros.
- **Menor 6, no Delivery: a releitura que falha antes do Salvar seguinte só fala de internet quando é falta de
  internet.** Conferido no código: a etapa "conferir" de `fraseDoSalvarDoProduto` devolvia sempre a frase de sem
  internet, sem olhar o erro; com o acesso recusado, a pessoa ficava presa, esperando uma internet que já tinha
  voltado. Agora, sem internet, a frase de sempre; na recusa de acesso ou da mensalidade, "Não deu para conferir se o
  cadastro foi gravado." e a frase curta da recusa ("Seu acesso pode ter mudado: saia do sistema e entre de novo." ou
  a da mensalidade); no resto, "Não deu para conferir se o cadastro foi gravado. Toque em Salvar de novo: se ele já
  foi gravado, o Salvar termina o mesmo produto."; nos dois, seguida de onde ele aparece se a janela for fechada (no
  integrado, "Se fechar, procure o nome no cardápio e em “Escolher e importar” antes de cadastrar de novo."; no só
  delivery, "Fechada a janela, ele pode ficar gravado sem aparecer no cardápio do delivery."). "Nada foi gravado" não
  aparece: o cadastro sem resposta pode ter sido gravado. O teste antigo que pedia a frase de sem internet para um
  erro do banco na releitura foi reescrito (ele prendia o defeito).

### Arquivos do segundo ajuste da revisão (lado do Delivery)
- `src/features/delivery/desktop/ModalProduto.jsx` e `.test.jsx` (obrigatório e menores 1, 4 e 6).
- `src/features/delivery/regras/fraseDoProdutoDoDelivery.js` e `.test.js` (menor 6).
- `src/features/impressao/hooks/useSalvarSecao.js` e `useSalvarSecao.test.jsx` (menor 2).
- `docs/03_REGRAS_DE_NEGOCIO/DELIVERY.md` e este spec. Os manuais não mudaram: não citam as frases da janela do
  produto.

### Critérios novos
36. **Os extras gravados por um Salvar que terminou com erro são a base do seguinte.** Com a foto falhando, a mudança
    feita nos extras antes de salvar de novo é ligada e desligada; o extra que falhou é tentado de novo, e o que deu
    certo não; no produto novo, o extra desmarcado depois da foto que falhou é desligado. **Prova:**
    `ModalProduto.test.jsx`, o bloco "os extras depois de um Salvar que terminou com erro" (3 testes).
37. **A tela da impressão que sai durante o gravar não deixa temporizador.** **Prova:** `useSalvarSecao.test.jsx`, "a
    tela que sai durante o gravar não deixa temporizador nem muda o aviso depois" (com temporizadores falsos), e as 23
    telas e ganchos de `src/features/impressao/` passando.
38. **O produto de mesmo nome e categoria e outro preço não é tomado pelo cadastro sem resposta, nem regravado; o
    preço bate em centavos como o banco arredonda o numeric(12,2), também o de três casas.** **Prova:**
    `ModalProduto.test.jsx`, "o produto de mesmo nome e outro preço, cadastrado por outro aparelho depois da carga, não
    é tomado pelo cadastro sem resposta" (o cadastro chamado 2 vezes, nenhum `updateProduct`, a camada só no produto
    novo), e o critério 42, abaixo. (Corrigido no ajuste 3 da integração: com o preço de três casas, o mesmo produto
    não batia, e era cadastrado outro. Este é, neste spec, o critério do preço que no spec da rodada 300 é o 43; não
    há critério 43 aqui antes do ajuste 3.)
39. **O produto achado na lista relida fica no registro de ações como criado por quem salvou.** **Prova:**
    `ModalProduto.test.jsx`, "o produto achado na lista relida fica no registro de auditoria como criado por quem
    salvou".
40. **A releitura que falha antes do Salvar seguinte só fala de internet sem internet.** **Prova:**
    `fraseDoProdutoDoDelivery.test.js`, "a releitura recusada pelo acesso ou pela mensalidade diz a frase da recusa, e
    não manda esperar a internet" e "a releitura que falha por outro motivo manda tocar em Salvar de novo, sem falar de
    internet" (com o de sem internet reescrito); `ModalProduto.test.jsx`, "a releitura recusada pelo acesso diz a frase
    de acesso, sem mandar esperar a internet, e não cadastra".
41. **Sem travessão e sem emoji no texto novo.** **Prova:** `travessaoGuard.test.js` e `emojiGuard.test.js` na suíte.

### Os testes vistos falhando antes
Os testes foram escritos antes do código; "antes" é o 3f8281cc (o commit revisado, base deste ajuste). Para o teste
que precisou de um arquivo de antes com o resto já corrigido, a minha versão foi guardada fora do repositório, a do
3f8281cc foi posta com `git show 3f8281cc:<arquivo>`, o teste rodou e a minha versão voltou; nenhum `git stash`.
Saídas em `/tmp/claude-0/s/870365890291/scratchpad/ajb2/`.
- Obrigatório e menores 1 e 4 (`vermelho-modal.txt`, o `ModalProduto.jsx` do 3f8281cc): 5 falhas, pelo motivo certo:
  com a foto falhando e os extras mudados de novo, ligar chamado 0 vezes, e não 1; com o extra que falhou, desligar
  chamado de novo (o que já tinha dado certo); no produto novo, desligar não chamado para o extra desmarcado; com o
  produto de outro preço, o cadastro chamado 1 vez, e não 2 (o produto do outro adotado); e o registro de ações
  chamado 0 vezes na adoção.
- Menor 6 (`vermelho-frase-conferir.txt`, o `fraseDoProdutoDoDelivery.js` do 3f8281cc): os 2 novos falham (a frase de
  sem internet para a recusa e para o erro do banco). `vermelho-modal-conferir.txt`: o teste da janela, com o
  `fraseDoProdutoDoDelivery.js` do 3f8281cc posto no lugar e restaurado, falha sem a frase da recusa.
- Menor 2 (`vermelho-salvar-secao.txt`, o gancho do 3f8281cc): "expected 1 to be +0" (o temporizador nascido depois
  do desmonte).

### Decisões do segundo ajuste da revisão
- **A base dos extras avança por vínculo gravado, e não pelo conjunto da tela.** Pôr a base igual ao que está
  marcado só quando nada falhou deixaria o extra que deu certo ser regravado no Salvar seguinte; avançar um a um deixa
  na diferença exatamente o que falhou.
- **A tela que saiu não recebe mais nada do gravar.** O aviso e o temporizador só têm sentido com a tela à vista;
  guardar se ela está montada é o padrão que o `NovosProdutosInline` já usa.
- **A adoção é a criação.** Para quem lê o registro, o produto foi criado por quem salvou; a nota diz como se soube.

### Por que a tela continua intuitiva
- O que a pessoa marca nos extras é o que fica gravado, também depois de uma foto que não foi.
- Com o acesso recusado, a frase diz o que resolve (sair e entrar de novo), em vez de mandar esperar a internet.

### Resíduos do segundo ajuste da revisão
- **O produto de mesmo nome, categoria e preço cadastrado por outro aparelho** enquanto este está sem resposta do
  banco seria tomado pelo da tentativa, e o Salvar regravaria nele a camada do delivery (a foto vazia, disponível,
  ordem 0). Não regravar a camada de um produto achado que já tem camada com conteúdo pediria mais uma leitura no
  caminho da conferência (a camada do produto achado), que pode falhar sozinha, para um caso que agora pede o mesmo
  nome, a mesma categoria e o mesmo preço no mesmo intervalo; fica para a rodada que resolver o "quem cadastrou" no
  banco (resíduo no spec da rodada 300).
- **O extra que falhou sem resposta e depois foi desmarcado**: a falha deixa o extra fora da base, e desmarcá-lo antes
  do Salvar seguinte não chama o desligar; se o ligar sem resposta tinha sido gravado, o extra fica ligado. A frase da
  falha manda conferir pela aba Complementos.

### Resultado do segundo ajuste da revisão
Um commit só com o lado do Cadastro de Produtos (no spec da rodada 300).
- **Testes novos: 25**, 9 deste lado (6 em `ModalProduto.test.jsx`, 2 em `fraseDoProdutoDoDelivery.test.js`, fora 1
  reescrito, e 1 em `useSalvarSecao.test.jsx`) e 16 do lado do Cadastro de Produtos (no spec da rodada 300).
- `npm run lint`: limpo.
- `npm test`: 758 arquivos e 12370 testes, todos passando, nenhum estourou o tempo e nenhum erro solto.
- `npm run build`: limpo (só o aviso de sempre do `%VITE_ROOT_DOMAIN%` sem valor na máquina).
- Sem banco: nenhuma migration nem cenário mudou; nada foi lido nem testado em produção.
- Nenhum servidor Vite nem de teste foi aberto neste ajuste.

## Ajuste 3 da integração
Último ajuste da integração das rodadas 298, 299 e 300 (branch `integracao-qa-2412`, base c75a893d). A revisão
independente do c75a893d aprovou o commit e apontou dois pontos menores, os dois capazes de duplicar produto e os dois
regressão do próprio c75a893d. O ponto 2 (o preço de três casas) fica aqui; o ponto 1 (o produto gravado sem resposta
que o grupo de escolha esquecia) e a parte do ponto 2 no grupo de escolha estão no "Ajuste 4 da integração" de
`specs/acesso-mudado-com-frase-clara.md`. Conferido no código antes de mexer, e se confirmou. Sem migration e sem
cenário de banco; nada foi lido nem testado em produção, e as migrations 20270412, 20270413 e 20270414 não foram
tocadas.

- **Ponto 2, o preço de três casas.** Conferido no código do c75a893d: a conferência do cadastro sem resposta
  (`cadastroSemResposta.js`) comparava o preço com `Math.round(Number(v) * 100)`, mas `products.price` é
  numeric(12,2), e o banco arredonda o preço tentado meio para longe do zero, sobre o texto decimal. Nenhuma das duas
  telas impede a terceira casa (o campo de número com `step="0.01"` não valida sem formulário; a janela do produto só
  exige o preço maior que zero). Num Postgres 16 descartável (porta 55507, desligado e apagado no fim), 1.005 virou
  1.01, 32.995 virou 33.00 e 2.135 virou 2.14, e a conta em ponto flutuante dá 100, 3299 e 213. Efeito, refeito nos
  testes: na janela do produto do Delivery, com "32.995" sem resposta e a lista relida com 33, o Salvar seguinte
  chamava o cadastro de novo e a camada do delivery ia para o produto novo (o mesmo com 1.005 e 2.135); no grupo de
  escolha, com "1.005" sem resposta e a lista relida com 1.01, 2 cadastros. **A correção**, como pedido: uma função
  pura nova, `arredondarPreco` e `centavosDoPreco` (`src/features/cardapio/regras/arredondarPreco.js`, com teste), que
  arredonda nos dígitos do texto decimal, meio para longe do zero, sem passar por binário (o número vira o texto com
  que vai para o banco, `String(n)`, o mesmo do JSON). As duas telas mandam o preço já com duas casas, e é esse o
  preço tentado; a regra conta os centavos do preço tentado e do relido pelo texto decimal. Na janela do produto, a
  conferência "Preço deve ser maior que zero." passou a olhar o preço com duas casas: "0.004" seria gravado zerado.
  Procurado no projeto uma função de dinheiro que já fizesse isso (`src/lib` e `src/features/*/regras`): o `round2` do
  caixa (`src/features/caixa/regras/vendas.js`) soma `Number.EPSILON` e faz a conta em binário, e dá 32.99 para 32.995;
  o `formatarReais` (`src/lib/dinheiro.js`) é só para mostrar; os outros `centavos` locais (combos, taxas, painel)
  usam `Math.round`. Nenhum serve, e nenhum foi mexido (são de outros territórios). Conferência com o banco, além dos
  três da revisão: 3013 preços de 3 a 5 casas (aleatórios, um quarto deles com o meio exato, e um décimo negativos) e
  os casos de borda, gravados num numeric(12,2) do Postgres 16 pelo texto e pelo JSON (`json_populate_record`, como o
  PostgREST grava): `centavosDoPreco` bateu em todos; o `Math.round(v * 100)` de antes errou 188 deles.

### Arquivos do ajuste 3 da integração (lado do Delivery)
- `src/features/delivery/desktop/ModalProduto.jsx` e `.test.jsx`.
- `src/features/cardapio/regras/arredondarPreco.js` e `.test.js` (novos) e `cadastroSemResposta.js` e `.test.js`
  (registrados no spec da rodada 300).
- `docs/03_REGRAS_DE_NEGOCIO/DELIVERY.md` e este spec. `fraseDoProdutoDoDelivery.js` não mudou: nenhuma frase fala do
  preço.

### Critérios novos
42. **Na janela do produto do Delivery, o preço de três casas vai com duas casas, como o banco grava, e o Salvar
    seguinte a um cadastro sem resposta acha o produto gravado, sem cadastrar de novo, e a camada vai para ele.**
    **Prova:** `ModalProduto.test.jsx`, "o preço de três casas (%s) vai arredondado como o banco grava, ..." (3 testes,
    com 1.005, 32.995 e 2.135: o cadastro chamado 1 vez, com o preço de duas casas, a camada no produto 88 e nenhum
    `updateProduct`).
43. **O preço que arredonda para zero não é aceito na janela do produto.** **Prova:** `ModalProduto.test.jsx`, "o
    preço que arredonda para zero não é aceito".
44. **A regra arredonda como o banco.** **Prova:** `arredondarPreco.test.js` (18 testes: os três preços da revisão
    como texto e como número, o meio, o negativo, as duas casas, a vírgula e o expoente, o que não é número e o grande
    demais, e o texto que vai no JSON) e `cadastroSemResposta.test.js`, "o preço tentado de três casas (%s) bate com o
    que o banco gravou (%s)" (3 testes); a conferência com o banco descartável, acima.
45. **Sem travessão e sem emoji no texto novo.** **Prova:** `travessaoGuard.test.js` e `emojiGuard.test.js` na suíte.

### Os testes vistos falhando antes
Os testes foram escritos antes do código, com o código do c75a893d no lugar; para a prova final, a minha versão foi
guardada fora do repositório, a do c75a893d foi posta com `git show c75a893d:<arquivo>` (e `arredondarPreco.js`
saiu), os testes rodaram e a minha versão voltou, conferida com `cmp`; nenhum `git stash`. Saída em
`/tmp/claude-0/s/870365890291/scratchpad/aj4/vermelho-final.txt`.
- `ModalProduto.test.jsx`: os 3 do preço de três casas falham pelo motivo certo ("expected "vi.fn()" to be called 1
  times, but got 2 times", o cadastro chamado de novo); o do zero falha sem a frase "Preço deve ser maior que zero."
  (o cadastro foi chamado com "0.004").
- `cadastroSemResposta.test.js`: os 3 de três casas falham ("expected [] to deeply equal [ 8 ]", o produto gravado não
  achado).
- `arredondarPreco.test.js` é de módulo novo e falha na importação sem ele.

### Decisões do ajuste 3 da integração
- **Arredondar na tela, e não só comparar diferente.** Com o preço já de duas casas, o banco grava exatamente o preço
  tentado, e a conferência compara o mesmo valor; a contagem dos centavos pelo texto decimal cobre também o preço que
  chegar de outro jeito.
- **Uma função nova em `src/features/cardapio/regras/`.** A que existia (`round2`) faz a conta em binário e erra o
  32.995, e mora no caixa; mudá-la mexeria no total das vendas, fora deste ajuste.

### Por que a tela continua intuitiva
- A pessoa que digita uma casa a mais vê o produto gravado com o preço que o banco guarda, e salvar de novo depois de
  uma falha de internet não repete o produto.

### Resultado do ajuste 3 da integração
Um commit só com o ajuste 4 da integração do spec da rodada 300.
- **Testes novos: 38**, 4 deste lado (3 do preço de três casas e 1 do zero, em `ModalProduto.test.jsx`) e 34 do lado do
  Cadastro de Produtos e da regra (no spec da rodada 300, com os 18 de `arredondarPreco.test.js` e os 3 de três casas
  de `cadastroSemResposta.test.js`).
- `npm run lint`: limpo.
- `npm test`: 759 arquivos e 12408 testes; 12407 passaram, e 1 estourou o tempo de 5 s com a máquina carregada
  (`manuaisRotulosGuard.test.js`, 5588 ms), que rodado de novo sozinho passou (detalhe no spec da rodada 300).
- `npm run build`: limpo (só o aviso de sempre do `%VITE_ROOT_DOMAIN%` sem valor na máquina).
- Sem banco de cenários; o Postgres descartável da conferência do preço (porta 55507) foi desligado e apagado. Nada foi
  lido nem testado em produção.
- Nenhum servidor Vite nem de teste foi aberto neste ajuste.

## Ajuste 4 da integração (ajuste da revisão do e52815b9)
Último ajuste da integração das rodadas 298, 299 e 300 (branch `integracao-qa-2412`, base 323ca85b, que já tem a
`main` de 25/12 junta e o e52815b9). A revisão independente do e52815b9 aprovou o commit com quatro pontos menores. O
ponto 4 (o preço grande demais) fica aqui, na parte da janela do produto do Delivery; a parte dele no grupo de escolha
e os pontos 1 a 3 (o produto gravado sem resposta no grupo de escolha) estão no "Ajuste 5 da integração" de
`specs/acesso-mudado-com-frase-clara.md`. Conferido no código antes de mexer, e se confirmou. Sem migration e sem
cenário de banco; nada foi lido nem testado em produção, e as migrations 20270412, 20270413 e 20270430 desta branch e
20270420, 20270421 e 20270428 da `main` não foram tocadas.

- **Ponto 4, o preço grande demais** (já existia). Conferido no código do 323ca85b: para a entrada grande demais
  ("99999999999999999", "1e300"), `centavosDoPreco` dá infinito de propósito, e `arredondarPreco` também; o Salvar da
  janela só conferia `precoGravado > 0`, e infinito passa. O cadastro ia com `price: Infinity`, que vira `null` no
  JSON, e o banco recusava pelo NOT NULL; o preço finito que passa de numeric(12,2) ("10000000000", ou
  "9999999999.995", que o banco arredonda para 10000000000.00) era recusado com 22003. Nos dois casos a frase era a
  genérica do cadastro, que manda tentar de novo e não resolve. Refeito no teste: o `addProduct` chamado com
  `price: Infinity` e com `price: 10000000000`. **A correção**, como pedido: o Salvar exige
  `Number.isFinite(precoGravado)` junto com o maior que zero, e o preço que não cabe no banco (`precoGrandeDemais`,
  função pura nova em `src/features/cardapio/regras/arredondarPreco.js`, a mesma do grupo de escolha) é recusado na
  janela, antes de gravar qualquer coisa, com "O preço é grande demais: o maior que o sistema guarda é
  R$ 9.999.999.999,99. Confira o preço digitado." (`fraseDoPrecoGrandeDemais`; a mesma ideia da frase do 22003 da
  rodada 300, "um número é grande demais", dizendo o maior que cabe). Vale no produto novo e na edição do modo só
  delivery, os dois que gravam o preço. O preço negativo continua com "Preço deve ser maior que zero.". "1e400" não
  chega à janela: o próprio campo de número esvazia o valor que não é finito (visto no jsdom, que segue a regra de
  saneamento do campo de número), e a janela diz "Preço deve ser maior que zero.".

### Arquivos do ajuste 4 da integração (lado do Delivery)
- `src/features/delivery/desktop/ModalProduto.jsx` e `.test.jsx`.
- `src/features/cardapio/regras/arredondarPreco.js` e `.test.js` (registrados no spec da rodada 300).
- `docs/03_REGRAS_DE_NEGOCIO/DELIVERY.md` e este spec. `fraseDoProdutoDoDelivery.js` não mudou: a frase do preço é
  dita antes de gravar, e não depois de uma falha.

### Critérios novos
46. **Na janela do produto do Delivery, o preço que não cabe no banco não é salvo, e a janela diz o maior preço e o
    que fazer; o maior preço que cabe passa.** **Prova:** `ModalProduto.test.jsx`, o bloco "o preço grande demais" (4
    testes do produto novo com "99999999999999999", "1e300", "10000000000" e "9999999999.995": nem o cadastro nem a
    camada do delivery chamados, e a frase na janela; 1 da edição do modo só delivery, sem `updateProduct`; e 1 do
    maior preço, R$ 9.999.999.999,99, que vai para o cadastro).
47. **A regra diz o que cabe no numeric(12,2), depois de arredondado como o banco arredonda.** **Prova:**
    `arredondarPreco.test.js`, o bloco "precoGrandeDemais e a frase dele" (16 testes).
48. **Sem travessão e sem emoji no texto novo.** **Prova:** `travessaoGuard.test.js` e `emojiGuard.test.js` na suíte.

### Os testes vistos falhando antes
Os testes foram escritos antes do código e rodados com o código do 323ca85b; para a prova final, a minha versão foi
guardada fora do repositório, a do 323ca85b foi posta com `git show 323ca85b:<arquivo>`, os testes rodaram e a minha
versão voltou, conferida com `cmp`; nenhum `git stash`. Saída em
`/tmp/claude-0/s/870365890291/scratchpad/aj5/vermelho-final.txt`.
- `ModalProduto.test.jsx`: os 4 do produto novo falham pelo motivo certo ("expected "vi.fn()" to not be called at
  all, but actually been called 1 times", o cadastro chamado com `price: Infinity` ou `price: 10000000000`); o da
  edição, sem a frase. O do maior preço que cabe passa antes e prende o que não pode mudar.
- `arredondarPreco.test.js`: os 16 novos falham na importação ("precoGrandeDemais is not a function").

### Decisões do ajuste 4 da integração
- **Recusar na janela, e não só trocar a frase da falha.** O banco recusaria de qualquer jeito; a janela já sabe o
  limite e diz o que fazer antes de gravar, sem uma ida ao banco que não pode dar certo.
- **A regra junto do arredondamento.** O limite é do mesmo numeric(12,2) que `arredondarPreco` imita, e o
  "9999999999.995" só passa do limite depois de arredondado.

### Por que a tela continua intuitiva
- Quem digita um preço com dígitos a mais lê, no Salvar, o maior preço possível e o que fazer, em vez de uma falha que
  manda tentar de novo.

### Resultado do ajuste 4 da integração
Um commit só com o ajuste 5 da integração do spec da rodada 300.
- **Testes novos: 32**, 6 deste lado (os 4 do produto novo, o da edição e o do maior preço que cabe, em
  `ModalProduto.test.jsx`) e 26 do lado do grupo de escolha e da regra (no spec da rodada 300, com os 16 de
  `arredondarPreco.test.js`).
- `npm run lint`: limpo.
- `npm test`: 791 arquivos e 12937 testes, todos passando.
- `npm run build`: limpo (só o aviso de sempre do `%VITE_ROOT_DOMAIN%` sem valor na máquina).
- Sem banco; nada foi lido nem testado em produção.
- Nenhum servidor Vite nem de teste foi aberto neste ajuste.

## Reteste 3 pela tela
Dois achados menores do reteste pela tela no espelho local (o commit 323ca85b da `integracao-qa-2412`, que já tem a
main de 25/12 junta, com o pedido agendado da rodada 300 da main). Ajuste na branch `integ-reteste3-ajuste-a`, por
cima do 654e3f01. Evidências do reteste em `/tmp/claude-0/s/870365890291/scratchpad/qa/delivery-reteste3/shots`
(`110_admin_historico_delivery_comecar_agendado.png`, `76_caixa_entrega_taxas.png`,
`76b_caixa_entrega_taxas_baixo.png`, `97_caixa_entrega_agendar_ligado.png` e `74_caixa_complementos.png`). Os dois
foram conferidos no código antes de mexer e se confirmaram; nenhum discordado. Sem migration e sem cenário de banco;
nada foi lido nem testado em produção, e as migrations 20270412, 20270413 e 20270430 desta branch e 20270420, 20270421
e 20270428 da main não foram tocadas.

### Ajuste da revisão
1. **(menor, convivência com a main) O Começar o preparo do agendado fica no Histórico de ações como a troca de
   etapa de sempre.** Conferido no código: `comecarPedidoAgendado` (`deliveryPedidos.js`) gravava
   `logAction(operador, "delivery:status", { pedido_id, numero, para: "em_preparo" })`, sem `msg`, `name`, `role` e
   `de`, e os três chamadores passavam só o login (`currentUser?.username` no quadro do computador, no celular e no
   provedor que monta o aviso dos agendados). No Relatório, Histórico de ações, a linha saía "Delivery,
   caixa-delivery, cargo vazio, delivery:status" (shot 110). Agora o registro tem a forma de
   `atualizarStatusPedido`: `quemOpera(operador)` para o login, o nome e o cargo, e `msg` de
   `fraseDaTrocaDeEtapa({ numero, de: "agendado", para: "em_preparo", tipoEntrega })`, que dá "Pedido 261225-005:
   Agendado para Em preparo" (na retirada também: `statusLabel` só troca os nomes de `saiu_entrega` e `entregue`, e
   "Agendado" e "Em preparo" são os mesmos), mais `pedido_id`, `numero`, `de` e `para`. O `de` é sempre "agendado":
   `comecar_pedido_agendado` (20270420) só começa o pedido nesse status e responde `ja_comecou` para qualquer outro,
   e aí não há registro, como antes. `fraseDaTrocaDeEtapa` e `statusLabel` não precisaram mudar. Os chamadores
   passam a pessoa inteira, como o `cancelarPedido` já fazia: `AbaPedidos` (computador, para o `CardPedido`),
   `DeliveryModulo` (celular) e `ProvedorPedidosDelivery` (o aviso dos agendados); `ComecarPreparo` e
   `AvisoDeAgendados` só repassam, e o comentário deles diz agora que é a pessoa inteira. `quemOpera` continua
   aceitando o login em texto.
2. **(menor, resíduo da rodada 298 que a main piorou) Entrega e taxas e Complementos dizem para quem não é da
   gerência que só a gerência muda.** Conferido no código: as duas abas recebem `isAdmin` (`ehGerencia`, a mesma regra
   da aba Cardápio) e travavam as chaves e os campos sem dizer por quê; os textos que mandam agir apareciam para
   todos (shots 74, 76, 76b e 97). Agora, para quem não é da gerência, seguindo o padrão da aba Cardápio:
   - **no alto**, com o cadeado e `role="note"`: "Só a gerência muda a entrega e as taxas. Aqui você confere a entrega
     e as taxas do delivery." e "Só a gerência muda os complementos. Aqui você confere os complementos do delivery.",
     este também com um grupo aberto;
   - **ao passar o mouse**: cada chave travada diz "Só a gerência muda esta chave." (Retirada no local, Aceitar
     pedidos automaticamente, Agendar com a loja fechada e Confirmar no WhatsApp), cada campo "Só a gerência muda este
     campo." (Pedido mínimo, Tempo de preparo, WhatsApp da loja, o endereço do estabelecimento e, no grupo aberto, o
     nome e o máximo, que para a gerência segue "0 = sem limite") e os botões de escolha "Só a gerência muda esta
     escolha." (o prazo do agendamento, Opcional e Obrigatório);
   - **o que manda agir some ou diz quem faz**: "Vai fechar em um feriado? Desligue esta chave antes..." não
     aparece; com o horário vazio, no lugar de "Antes, preencha..." e de "Peça ao administrador para preencher o
     horário em Configurações, Delivery." (como se o horário fosse o único impedimento), a aba diz "A chave só liga com
     o horário de funcionamento preenchido e a abertura automática ligada. É de lá que saem os horários que o cliente
     pode escolher." e "A gerência precisa preencher o horário em Configurações, Delivery.", sem o atalho "Preencher o
     horário" nem para o caixa a quem deram as Configurações (a tela delas grava `config_delivery`, que o banco só
     aceita da gestão); "Deixe vazio para esconder o botão." vira "Sem número, o botão não aparece."; a retirada sem
     endereço, o preparo que não cabe no horário e o ponto de partida que falta terminam em "A gerência precisa
     ..."; a explicação da taxa descreve como ela é cobrada em vez de mandar marcar no mapa e criar anéis; o aceite
     automático diz "A gerência continua podendo cancelar um pedido." (cancelar é da gerência pela regra única); a
     confirmação no WhatsApp não sugere deixar a chave desligada; em Complementos, a explicação é "Cada grupo (ex.:
     “Adicionais”, “Molhos”) aparece nos produtos marcados nele. Toque num card para ver o grupo." (o card continua
     abrindo o grupo para conferir) e, sem grupo nenhum, "A gerência ainda não criou grupos de complementos.", no
     lugar de "Crie o primeiro grupo"; e "Toque num card para editar" não aparece.
   - O que o caixa pode fazer continua: "Deixe o sistema aberto em pelo menos um aparelho, com o login do caixa ou da
     gerência." no agendamento.
   A gerência continua vendo tudo como hoje: sem o aviso, sem os title novos, com os mesmos textos e o atalho do
   horário (ou "Peça ao administrador...", para o gerente sem as Configurações). O celular não tem essas duas abas.

### Arquivos do reteste 3
- `src/features/delivery/dados/deliveryPedidos.js` (`comecarPedidoAgendado`) e `pedidosAgendados.test.js`.
- `src/features/delivery/desktop/AbaPedidos.jsx`, `src/pages/mobile/modulos/delivery/DeliveryModulo.jsx` e
  `src/app/ProvedorPedidosDelivery.jsx` (a pessoa inteira), `src/app/AvisoDeAgendados.jsx` e
  `src/features/delivery/componentes/ComecarPreparo.jsx` (só o comentário), com os testes
  `AbaPedidos.agendados.test.jsx`, `DeliveryModulo.agendados.test.jsx`, `AvisoDeAgendados.test.jsx` e
  `ComecarPreparo.test.jsx`.
- `src/features/delivery/desktop/AbaEntrega.jsx`, `AgendamentoDaLoja.jsx`, `AbaComplementos.jsx` e `GrupoEditor.jsx`;
  teste novo `DeliveryView.abasSoLeitura.test.jsx`. Nenhum `.css` mudou: o aviso usa as classes do da aba Cardápio
  (na Entrega e taxas, sem a margem de baixo, porque a coluna já tem o espaço entre os blocos).
- `docs/03_REGRAS_DE_NEGOCIO/DELIVERY.md` (tabela de Permissões, o registro da troca de etapa e a seção "Sem sobra do
  reteste"), `src/features/manuais/conteudo/delivery.js` (as dicas de Complementos, Entrega e taxas e do agendar) e
  este spec (o "Fora de escopo" e o resíduo das duas abas, agora resolvido).

### Critérios novos
49. **O Começar o preparo registra como a troca de etapa de sempre.** Com a pessoa inteira, `operator_logs` recebe
    `delivery:status` com o login, `msg` "Pedido 270421-001: Agendado para Em preparo", o nome, o cargo,
    `pedido_id`, `numero`, `de` "agendado" e `para` "em_preparo"; na retirada, as mesmas chaves e a mesma pessoa da
    troca de sempre; sem número, "Pedido: Agendado para Em preparo". **Prova:** `pedidosAgendados.test.js`, "pede ao
    banco, sem mexer no status por fora, e registra quem começou com a frase, o nome e o cargo" (reescrito), "o
    registro tem a mesma forma da troca de etapa de sempre, também na retirada" e "o pedido sem número também
    registra, como na troca de sempre".
50. **O computador, o celular e o aviso passam a pessoa inteira.** Tocar em Começar o preparo grava no Histórico o
    nome e o cargo de quem tocou, e não o login no lugar do nome com o cargo vazio. **Prova:**
    `AbaPedidos.agendados.test.jsx` (o caixa, num pedido de retirada), `DeliveryModulo.agendados.test.jsx` e
    `AvisoDeAgendados.test.jsx`, cada um com "começar ... fica no Histórico de ações ...", conferindo a linha inteira
    gravada em `operator_logs`; `ComecarPreparo.test.jsx` repassa a pessoa inteira. O `AvisoDeAgendados.test.jsx`
    monta o aviso por uma cópia do provedor; o provedor de verdade é provado por
    `ProvedorPedidosDelivery.avisoReserva.test.jsx` ("entrega ao aviso a pessoa inteira..."), que força o caminho de
    reserva (TD094) e falha com o provedor do 654e3f01 ("expected 'caixa-delivery' to match object").
51. **Sem registro quando não começou aqui.** Com algo em falta, ou com outro aparelho tendo começado antes, nada é
    registrado. **Prova:** `pedidosAgendados.test.js`, "com algo em falta, devolve os nomes e não registra nada" e
    "outro aparelho começou antes: não é erro, e quem começou já ficou registrado" (sem mudar).
52. **Entrega e taxas diz no alto que é da gerência, para quem não é.** **Prova:**
    `DeliveryView.abasSoLeitura.test.jsx`, "diz no alto que é da gerência" (Entrega e taxas).
53. **Cada chave, campo e escolha travados da Entrega e taxas dizem que só a gerência muda.** **Prova:** o mesmo
    arquivo, "cada chave e cada campo travados dizem que só a gerência muda" (as 4 chaves, os 4 campos e os 3
    prazos).
54. **Nenhum texto da Entrega e taxas manda quem não é da gerência fazer o que ele não pode, e o horário vazio diz a
    verdade.** Com tudo ligado (retirada sem endereço, aceite automático, WhatsApp, agendar com o preparo que não
    cabe, taxa por distância sem o ponto de partida), nenhum texto, title ou aria-label da aba manda desligar,
    deixar vazio, preencher, diminuir, marcar, criar, ligar, tocar ou clicar, nem pedir ao administrador; o que falta
    diz "A gerência precisa ..."; sem horário (desligada ou ligada e parada), a aba diz que quem preenche é a
    gerência, sem o atalho, também para o caixa com as Configurações. **Prova:** o mesmo arquivo, "nenhum texto manda
    o caixa fazer o que ele não pode, e o que falta diz que é a gerência" e os 2 casos de "o horário vazio diz a
    verdade: quem preenche é a gerência".
55. **Complementos diz no alto que é da gerência, também com o grupo aberto, sem mandar criar nem editar, e os
    campos travados do grupo dizem que só a gerência muda.** **Prova:** o mesmo arquivo, "diz no alto que é da
    gerência, e explica o card sem mandar editar", "sem grupo nenhum, diz que a gerência ainda não criou, em vez de
    mandar criar" e "o grupo aberto continua dizendo que é da gerência, e cada campo travado diz o mesmo".
56. **A gerência vê as duas abas como antes.** Sem o aviso, sem title de "Só a gerência", com as chaves soltas e os
    textos que mandam agir (o feriado, deixar vazio, preencher o endereço, diminuir o preparo, marcar o ponto, criar
    anéis, cancelar, deixar desligado, criar o grupo, tocar para editar). **Prova:** o mesmo arquivo, os 4 casos "a
    gerência ..." (2 de cada aba), e `AbaEntrega.agendamento.test.jsx` inteiro, sem mudar (o atalho do horário para o
    administrador e "Peça ao administrador ..." para o gerente).
57. **Sem travessão e sem emoji no texto novo, e os manuais só citam o que existe na tela.** **Prova:**
    `travessaoGuard.test.js`, `emojiGuard.test.js` e `manuaisRotulosGuard.test.js` na suíte.

### Os testes vistos falhando antes
Os testes foram escritos antes do código. Para a prova final, a minha versão dos 10 arquivos de produção foi guardada
fora do repositório, a do 654e3f01 foi posta no lugar com `git show 654e3f01:<arquivo>`, os 6 arquivos de teste
rodaram e a minha versão voltou, conferida com `cmp`; nenhum `git stash`. Saídas em
`/tmp/claude-0/s/870365890291/scratchpad/aj-reteste3/`.
- `vermelho-final.txt`: 14 falhas, todas pelo motivo certo. Em `pedidosAgendados.test.js`, os 3 do registro (o
  `logAction` sem `msg`, `name`, `role` e `de`); em `AbaPedidos.agendados.test.jsx`, `DeliveryModulo.agendados.test.jsx`
  e `AvisoDeAgendados.test.jsx`, a linha gravada em `operator_logs` sem a frase, o nome e o cargo; e os 8 do caixa em
  `DeliveryView.abasSoLeitura.test.jsx` (sem o aviso no alto, a chave sem title, "Desligue" no texto da aba, "Antes,
  preencha ..." no lugar da frase do horário, sem "A gerência precisa preencher o horário ...", sem "A gerência ainda
  não criou grupos de complementos."). Os 4 da gerência passam antes e depois: prendem o que não pode mudar.
- `vermelho-chamadores.txt`: com o `deliveryPedidos.js` novo e os chamadores do 654e3f01, os testes do computador e
  do celular falham porque o chamador passava só o login: `name` "dono" e "caio" (o login) no lugar de "Dona Lia" e
  "Caio Caixa", e `role` nulo no lugar de "caixa".
- `vermelho-abas-rascunho.txt`: o teste das abas contra o código de antes do ajuste, já com o teste na forma final
  dos dados (8 falhas do caixa, 4 da gerência passando).

### Decisões do reteste 3
- **O `de` do registro é "agendado" fixo, e não o status que a tela viu.** A função do banco só começa o pedido
  agendado; o que estava noutro status volta `ja_comecou` e não é registrado. Ler da tela poderia gravar um status
  velho.
- **A mesma regra de quem pode mudar da aba Cardápio** (`isAdmin`, que é `ehGerencia`), e não a regra única do
  delivery: as duas abas já recebiam essa conta, e é ela que bate com o que o banco aceita gravar.
- **Sem o atalho "Preencher o horário" para quem não é da gerência**, mesmo com a permissão de Configurações: a aba
  Delivery das Configurações só aparece para a gerência (`gerenteOnly`), e as Configurações abrem na aba Geral para
  quem não a vê, então o atalho levava o caixa à aba Geral, sem o horário. O banco também recusa a gravação de
  `config_delivery` fora da gestão (20260807).
- **O texto que manda agir vira quem faz, quando há algo faltando**, e some quando é só uma sugestão (o feriado, o
  "talvez prefira deixar desligado"). Assim o caixa sabe a quem pedir sem ler uma ordem que não pode cumprir.
- **O card de Complementos continua abrindo o grupo para quem só confere**, como antes: é o único jeito de ver os itens
  e o máximo. A explicação diz "para ver o grupo", e não "para editar".
- **O aviso é escrito em cada aba**, como na aba Cardápio, e não num componente comum: o da aba Cardápio é de outro
  território neste ajuste.

### Por que a tela continua intuitiva
- O caixa que abre Entrega e taxas ou Complementos lê na primeira linha que ali ele confere, e que mudar é da
  gerência; a chave travada responde o mesmo a quem tenta, em vez de não responder.
- Nenhum texto manda fazer o que a tela não deixa: quando algo falta, a frase diz que é a gerência quem precisa
  fazer, e o caixa sabe a quem pedir.
- No Histórico de ações, o Começar o preparo aparece como as outras trocas de etapa, com a frase, o nome e o cargo de
  quem tocou, e não com um código.

### Resíduos do reteste 3
- **O ponto de partida nulo vira 0, 0 na aba Entrega e taxas.** `origem` (`AbaEntrega.jsx`) usa
  `Number.isFinite(Number(config.origem_lat))`, e `Number(null)` é 0: com as colunas nulas no banco, a aba acha que o
  ponto existe, e o aviso "Marque o ponto de partida no mapa ..." (e o "A gerência precisa marcar" novo) só aparece
  quando a linha vem sem as colunas. Visto ao escrever o teste; não é achado do reteste e vale para a gerência
  também, então fica para uma rodada própria (o teste deste ajuste monta a linha sem as colunas da origem).
- **A aba Entregadores** não foi achado deste reteste e não foi conferida aqui para quem não é da gerência.
- **O spec da rodada 300 da main** (`specs/agendar-pedido-com-a-loja-fechada.md`) não descreve o registro do Começar o
  preparo e não foi mexido (fora do território).

### Resultado do reteste 3
Um commit só, por cima do 654e3f01.
- **Testes novos: 17**, mais 1 reescrito: 2 novos e 1 reescrito em `pedidosAgendados.test.js`, 1 em cada um de
  `AbaPedidos.agendados.test.jsx`, `DeliveryModulo.agendados.test.jsx` e `AvisoDeAgendados.test.jsx`, e 12 em
  `DeliveryView.abasSoLeitura.test.jsx` (novo). `ComecarPreparo.test.jsx` só passou a montar com a pessoa inteira.
  14 vistos falhando antes, pelo motivo certo (os 13 novos que não são da gerência e o reescrito); os 4 da gerência
  passam antes e depois.
- `npm run lint`: limpo.
- `npm test`: 792 arquivos e 12922 testes. Na primeira rodada, com a máquina carregada, 1 falhou
  (`PDVView.mesasChamando.test.jsx`, "a mesa que insiste ...", que conta minutos pelo relógio de verdade e não é
  deste ajuste); rodado sozinho, passou, e a suíte completa rodada de novo passou inteira, sem falha e sem estourar
  o tempo.
- `npm run build`: limpo (só o aviso de sempre do `%VITE_ROOT_DOMAIN%` sem valor na máquina).
- Sem banco: nenhuma migration nem cenário mudou; nada foi lido nem testado em produção.
- Nenhum servidor Vite nem de teste foi aberto. A conferência foi pelos testes de tela (jsdom); o único elemento novo
  na tela é o aviso, com as mesmas classes do da aba Cardápio.

### Ajuste do integrador sobre o reteste 3 (revisão do 9c29fd84)
A revisão independente do 9c29fd84 aprovou com dois pontos menores, os dois corrigidos aqui, sem mudar o que a tela
faz:
- **O provedor de verdade sem teste.** O `AvisoDeAgendados.test.jsx` monta o aviso por uma cópia do provedor, e a
  sonda da revisão mostrou que voltar o `src/app/ProvedorPedidosDelivery.jsx` para o login não derrubava nenhum
  teste. Novo `src/app/ProvedorPedidosDelivery.avisoReserva.test.jsx`, com o provedor de verdade e o caminho de
  reserva forçado (nenhum cargo chega a esse aviso hoje, TD094): visto falhando com o provedor do 654e3f01 e
  passando com o de agora. O critério 50 cita esse teste.
- **O motivo de tirar o atalho do horário estava errado** no spec (Decisões do reteste 3), no `DELIVERY.md`, no
  comentário do `AgendamentoDaLoja.jsx` e no do teste (`CAIXA_COM_CONFIGURACOES`): dizia que o atalho levaria a uma
  gravação recusada pelo banco, mas a aba Delivery das Configurações só aparece para a gerência
  (`src/features/configuracoes/desktop/apoio.jsx`, `gerenteOnly`), e o caixa com as Configurações caía na aba Geral,
  sem o horário. Os quatro textos dizem isso agora; o banco também recusa, e isso ficou como segundo motivo.

## Reteste 3, o aviso do agendado
Achado novo do reteste 3 pela tela no espelho local (o commit 323ca85b da `integracao-qa-2412`), confirmado por um
verificador independente com o agendado 261225-004, da convivência da regra única do delivery desta branch (rodada 291
do QA: caixa, gerente e administrador leem os pedidos do Delivery, no computador e no celular) com o pedido agendado da
rodada 300 da main (`specs/agendar-pedido-com-a-loja-fechada.md`). Ajuste na branch `integ-r3-agendado-ajuste-a`, por
cima do 2ffeb411 (rodada 298). Evidências em `/tmp/claude-0/s/870365890291/scratchpad/qa/caixa-reteste3-verificacao/shots`
(`v_n2_01_antes_do_x.png` a `v_n2_05_reload_volta.png`). Os dois pontos foram conferidos no código antes de mexer e se
confirmaram; nenhum discordado. Sem migration e sem cenário de banco; nada foi lido nem testado em produção, e as
migrations 20270412, 20270413 e 20270430 desta branch e 20270420, 20270421 e 20270428 da main não foram tocadas.

### Ajuste da revisão
1. **(menor, convivência com a main) O X do aviso do agendado encolhe para a faixa, também para quem o recebe pela
   central.** Conferido no código: com a regra única, o caixa, o gerente e o administrador recebem a hora de começar
   pela central (`useMontarCentralPedidosDelivery`), no aviso de pedido novo (`AvisoPedidosDelivery`). O X dele chama
   `dispensarAviso`, que chama o `dispensar` de `useHoraDosAgendados` e marca os agendados da tela até recarregar, e a
   central não tinha faixa: a faixa só existia no `AvisoDeAgendados`, que o provedor não monta para cargo nenhum
   (`soOsAgendados = temDelivery && !ativo && podeComecarAgendado`, e quem começa é exatamente quem lê, TD094). Nos
   shots, depois do X não sobra nada na Frente de Caixa, nem depois de navegar, e o pedido só volta ao recarregar. A
   regra da main (DELIVERY.md e o item 19 do spec da rodada 300) diz que o X encolhe para uma faixa no alto que empurra
   a tela, não cobre botão nenhum, reabre com um toque e fica até o pedido começar ou ser cancelado.
   - A faixa saiu do `AvisoDeAgendados` para um componente próprio, `src/app/FaixaDosAgendados.jsx`, com o mesmo
     desenho, o mesmo texto ("1 pedido agendado para começar", "2 pedidos agendados para começar") e as mesmas classes
     (`aviso-agendados__faixa`); o CSS continua em `src/app/AvisoDeAgendados.css`, com a variável `--faixa-agendados` e
     o desconto de cada tela (a `.desktop-layout`, o menu, a `.conferindo-acesso`, a `.mobile-page`, a `.guarda`, a
     pílula de sem internet e o `.aviso-delivery`), que agora valem para as duas montagens.
   - `useHoraDosAgendados` devolve também `naFaixa`, quantos pedidos a faixa conta (0 sem faixa): aparece quando algum
     que espera foi tirado da frente, e conta todos os que esperam. A conta era do `AvisoDeAgendados` (`encolhido`);
     morar no gancho faz as duas montagens não divergirem.
   - A central expõe `agendadosNaFaixa` (o `naFaixa`, ou 0 com a tela do Delivery na frente: a rota inteira no
     computador, em qualquer aba, e o módulo Delivery no celular; até o ajuste da revisão do aviso do agendado, no fim
     deste arquivo, era 0 só com um quadro de pedidos na tela) e `reabrirAgendados` (o
     `reabrir` do gancho). O provedor monta `<FaixaDosAgendados>` antes da tela quando a central está ligada (`ativo`),
     no mesmo lugar em que o `AvisoDeAgendados` monta a dele; a regra de quem monta o `AvisoDeAgendados` não mudou.
   - O que fica igual: o som toca uma vez por pedido, o toque na faixa não toca de novo, o pedido novo que não é
     agendado continua só saindo da frente no X, e o "Ver pedido" e o toque na notificação continuam levando ao quadro.
2. **(texto, da mesma convivência) O DELIVERY.md e o manual diziam que o Caixa não abre o Delivery e que o aviso dele
   traz o Começar o preparo ali mesmo.** Conferido: com a regra única o caixa abre o Delivery, e o aviso que ele recebe
   é o da central, com o "Ver pedido". Reescritos, dizendo o que a tela faz agora:
   - `docs/03_REGRAS_DE_NEGOCIO/DELIVERY.md`, seção do agendado, "Na loja": quem é avisado (os três cargos, no
     computador e no celular, pelo aviso do pedido novo com o "Ver pedido", que leva ao grupo Agendados com o Começar o
     preparo; o aviso com a lista ficou sem cargo, TD094); o X que encolhe para a faixa (o texto dela, até quando fica,
     o agendado seguinte que abre o aviso abaixo dela, o quadro de pedidos em que ela sai, o pedido de sempre que não
     vira faixa); a frase "o pedido só sai do aviso com prova", que era do `AvisoDeAgendados` e não vale para a lista da
     central (resíduo abaixo); e a confirmação ao cliente, que abre sozinha no quadro do computador para quem começar,
     o caixa também, e não abre no celular (o recado diz que foi para a cozinha), no lugar do botão "Avisar o cliente no
     WhatsApp" do aviso que nenhum cargo recebe.
   - `src/features/manuais/conteudo/delivery.js`, "Na hora de preparar": o aviso leva ao pedido pelo “Ver pedido”, na
     coluna “Agendados”, onde está o “Começar o preparo”; um passo novo ensina o X que vira a faixa “1 pedido agendado
     para começar” e o toque que traz o aviso de volta; a dica tira "Quem está no caixa e não abre o Delivery também
     recebe o aviso, com o botão ali mesmo" e diz que o Caixa, o Gerente e o Administrador recebem o aviso e começam,
     no computador e no celular.

### Arquivos do reteste 3, o aviso do agendado
- `src/app/FaixaDosAgendados.jsx` (novo; o CSS é o de `AvisoDeAgendados.css`).
- `src/features/delivery/hooks/useHoraDosAgendados.js` (`naFaixa`) e `useMontarCentralPedidosDelivery.js`
  (`agendadosNaFaixa` e `reabrirAgendados`).
- `src/app/ProvedorPedidosDelivery.jsx` (a faixa antes da tela), `src/app/AvisoDeAgendados.jsx` (usa a faixa nova, sem
  mudar o que faz), e só o comentário em `src/app/AvisoDeAgendados.css` e `src/app/AvisoPedidosDelivery.jsx`.
- Teste novo `src/app/ProvedorPedidosDelivery.faixaDosAgendados.test.jsx`, com o provedor de verdade e as permissões
  padrão de cada cargo.
- `docs/03_REGRAS_DE_NEGOCIO/DELIVERY.md` (só os trechos do aviso do agendado), `src/features/manuais/conteudo/delivery.js`
  (só o aviso do agendado) e esta seção. O resto deste spec continua verdadeiro: o que ele diz do aviso só dos
  agendados (sem cargo hoje, TD094, e o teste do caminho de reserva) não mudou.

### Critérios novos
Os critérios 58 a 64 valem para o caixa e para o gerente, no computador (`/app`) e no celular (`/palm`), com as
permissões padrão do cargo; cada um tem 4 casos em `ProvedorPedidosDelivery.faixaDosAgendados.test.jsx`. O celular
recebe esse aviso: o provedor monta em volta do `/palm` também.
58. **O X do aviso do agendado encolhe para a faixa no alto, e um toque nela traz o aviso de volta.** A faixa vem antes
    da tela, como irmã da casca (`.aviso-agendados__faixa ~ .desktop-layout` e `~ .mobile-page`, o seletor do desconto
    da altura), fora da caixa dos avisos, e trazer o aviso de volta não toca de novo. **Prova:** "o X encolhe o aviso
    para a faixa no alto, antes da tela, e um toque nela traz o aviso de volta".
59. **A faixa fica com o tempo e ao trocar de tela, e some quando o pedido começa em outro aparelho.** **Prova:** "a
    faixa fica com o tempo e ao trocar de tela, e some quando o pedido começa em outro aparelho" (dez minutos, duas
    trocas de tela, e o tempo real com o pedido em preparo).
60. **A faixa some quando o pedido é cancelado.** **Prova:** "a faixa some quando o pedido é cancelado".
61. **Começar o pedido aqui, pelo quadro, tira a faixa de vez.** **Prova:** "começar pelo quadro daqui tira a faixa de
    vez" (o quadro relê a lista depois de começar, como a aba Pedidos e o módulo do celular fazem).
62. **O próximo agendado que chega à hora abre o aviso de novo, abaixo da faixa, que fica e conta os dois.** O aviso é
    irmão depois da faixa (`.aviso-agendados__faixa ~ .aviso-delivery`, o seletor que o põe abaixo dela), o toque na
    faixa traz o aviso dos dois e o X os encolhe de novo. **Prova:** "o próximo agendado que chega na hora abre o aviso
    de novo, abaixo da faixa, que fica".
63. **No quadro de pedidos a faixa sai, como o aviso, e volta ao sair dele sem começar.** **Prova:** "no quadro de
    pedidos a faixa sai, porque o pedido está ali, e volta ao sair dele sem começar". O ajuste da revisão do aviso do
    agendado alargou a regra: no computador ela sai com a tela do Delivery inteira, em qualquer aba, e não só com o
    quadro (critérios 69 e 70); este critério continua valendo e passando.
64. **Quem sai leva a faixa junto, e quem entra depois recebe o aviso aberto.** **Prova:** "quem sai leva a faixa junto,
    e quem entra depois recebe o aviso aberto".
65. **O X do pedido novo que não é agendado continua só tirando da frente.** **Prova:** "o pedido novo que não é agendado
    não vira faixa", no mesmo arquivo; passa antes e depois, e prende o que não pode mudar.
66. **O aviso só dos agendados continua com a mesma faixa e o mesmo comportamento.** **Prova:** `AvisoDeAgendados.test.jsx`
    inteiro, sem mudar ("deixar para depois encolhe o aviso, sem perder o caminho, e o próximo abre de novo", "é uma
    faixa antes da tela, e nenhuma caixa fica por cima dela" e "o próximo pedido abre o aviso e a faixa fica: a tela
    não anda debaixo do dedo"), e `ProvedorPedidosDelivery.agendado.test.jsx` e `ProvedorPedidosDelivery.avisoReserva.test.jsx`,
    sem mudar.
67. **A faixa não cobre nada.** Ela fica no fluxo da página, sem posição, camada nem margem, e toda tela da loja desconta
    a altura dela; a Frente de Caixa acompanha a casca. **Prova:** `avisoPorCimaDaTelaGuard.test.js`, sem mudar (a
    mesma classe e o mesmo CSS), mais os seletores conferidos nos critérios 58 e 62.
68. **O DELIVERY.md e o manual dizem o que a tela faz, sem travessão e sem emoji, e o manual só cita o que existe na
    tela** (“Ver pedido”, “Agendados”, “Começar o preparo” e “1 pedido agendado para começar”). **Prova:**
    `travessaoGuard.test.js`, `emojiGuard.test.js` e `manuaisRotulosGuard.test.js` na suíte.

### Os testes vistos falhando antes
Os testes foram escritos antes do código. Para a prova final, a minha versão dos 6 arquivos de produção que mudaram foi
guardada fora do repositório, a do 2ffeb411 foi posta no lugar com `git show 2ffeb411:<arquivo>`, a
`FaixaDosAgendados.jsx` saiu da pasta, os testes rodaram, e a minha versão voltou, conferida com `cmp`; nenhum
`git stash`. Saídas em `/tmp/claude-0/s/870365890291/scratchpad/aj-r298-faixa/`.
- `vermelho-final.txt`: 28 falhas, todas pelo motivo certo, os 7 testes de cada um dos 4 casos (caixa e gerente,
  computador e celular), cada um parando em `expect(faixa()).toBeInTheDocument()` com `null`: depois do X não há faixa.
  O "pedido novo que não é agendado não vira faixa" passa antes e depois, e `AvisoDeAgendados.test.jsx` e
  `ProvedorPedidosDelivery.agendado.test.jsx` passam com a base e com o ajuste.
- `vermelho-rascunho.txt`: o primeiro rascunho do teste contra a base, 24 falhas pelo mesmo motivo; o "começar pelo
  quadro daqui" passava antes porque nunca havia faixa, e ganhou a conferência de que a faixa estava na tela antes de
  começar.

### Decisões do reteste 3, o aviso do agendado
- **A mesma faixa, em componente próprio, e o CSS onde estava.** A guarda (`src/lib/avisoPorCimaDaTelaGuard.test.js`,
  fora do território) lê a faixa e os descontos de `AvisoDeAgendados.css`, e trata qualquer outro `.css` com a altura
  da janela como tela que não desconta. A `FaixaDosAgendados.jsx` importa esse CSS e diz por quê.
- **Na tela do Delivery a faixa sai, a tela inteira e não por aba** (frase corrigida no ajuste da revisão do aviso do
  agendado). O aviso já não aparece com o quadro na tela, porque o pedido está ali, no grupo Agendados; com a faixa na
  tela, um toque nela não teria aviso para trazer. A primeira versão tirava a faixa só com o quadro e dizia "é uma troca
  de tela, então a casca subir ou descer ali não acontece debaixo do dedo". Isso valia para o celular, em que o quadro é
  o módulo Delivery inteiro, mas não para o computador: lá o quadro é a aba Pedidos, montada só com ela escolhida, e a
  faixa entrava no Cardápio e saía em Pedidos, com a casca inteira descendo e subindo 44px debaixo do mouse a cada
  troca de aba na mesma tela. Agora ela sai com a rota do Delivery inteira no computador, em qualquer aba, e com o
  módulo Delivery no celular, e volta ao sair da tela sem começar: a casca só muda de lugar quando a tela toda troca.
- **O X continua "Fechar aviso".** O cartão pode ter também pedido novo de sempre, que o X fecha de verdade; para o
  agendado, a faixa aparece na hora e mostra o que aconteceu. *Revisto no ajuste da revisão do aviso do agendado:* com
  só agendados no cartão o X agora diz "Deixar para depois", como o do aviso só dos agendados, e "Fechar aviso" fica
  para o cartão com pedido de sempre (critério 71).
- **Sem número no Delivery do menu.** O menu nunca teve contador do Delivery (`useSidebar.js` só conta as comandas da
  Frente de Caixa), e o pedido agendado não conta em pedido em andamento. A regra da main pede a faixa, e ela é o
  caminho de volta ao aviso.

### Por que a tela continua intuitiva
- Quem está cobrando toca no X e continua a venda: o aviso vira uma faixa que diz quantos pedidos esperam, não cobre
  nenhum botão e não deixa o pedido sumir. Um toque na faixa traz o aviso com o "Ver pedido".
- É o mesmo desenho que a regra da main já ensinava, agora para todo mundo que recebe o agendado.
- A faixa some sozinha quando o pedido começa ou é cancelado, aqui ou em outro aparelho, e não insiste na tela do
  Delivery, onde o pedido já está à vista (a tela inteira, desde o ajuste da revisão do aviso do agendado).

### O que sobra da TD094
Depois do ajuste, o `AvisoDeAgendados` continua sem montar para cargo nenhum: `soOsAgendados` não mudou, e os cargos
que começam o agendado (`CARGOS_QUE_COMECAM`) são os mesmos que leem os pedidos. O que a TD094 decide continua aberto
(tirar o aviso com a lista, os recados e o WhatsApp, ou guardá-lo para um cargo que comece sem ler). Muda uma coisa
para quem decidir: a faixa e o CSS dela agora servem à central. Tirar o `AvisoDeAgendados` exige manter a
`FaixaDosAgendados.jsx` e a parte da faixa do `AvisoDeAgendados.css` (ou levá-la para um `FaixaDosAgendados.css`
mudando junto o caminho na guarda), e trocar na guarda a conferência "vem antes da tela", que procura
`<AvisoDeAgendados` no fonte do provedor, por `<FaixaDosAgendados` (a ordem da faixa da central já é conferida no DOM
pelo teste novo).

### Resíduos do reteste 3, o aviso do agendado
- **A lista da central não confere a sessão antes de aceitar a resposta vazia.** `listarPedidosDelivery` não usa
  `lerComSessaoConferida`, como `listarPedidosAgendados` (a do `AvisoDeAgendados`) usa desde a rodada 300 (a lição da
  rodada 236). Com a sessão caída, o agendado sai do aviso e da faixa, junto com o resto do quadro, até a próxima
  leitura boa; o "tirado da frente" fica guardado e a faixa volta com ele. Vale para todo o quadro de pedidos desde
  antes desta branch; a camada de dados é de outro território. O DELIVERY.md diz isso agora.
- **No celular, começar o agendado não oferece a confirmação ao cliente no WhatsApp.** O quadro do computador abre a
  mensagem sozinho para quem começar; o `DeliveryModulo` do celular só diz que o pedido foi para a cozinha. O aviso só
  dos agendados oferecia o botão também no celular, e com a regra única o caixa no celular ficou sem ele, como o
  gerente já estava. Fora do território (o módulo do celular só entraria se ele recebesse o aviso, e quem o recebe é o
  provedor); fica para o integrador decidir.
- **O spec da rodada 300 da main** (`specs/agendar-pedido-com-a-loja-fechada.md`) continua dizendo que o Caixa padrão
  ouve e começa pelo aviso com a lista (critério 18) e prova o critério 19 só no `AvisoDeAgendados.test.jsx`. Com a
  regra única, o 19 vale pela central e é provado pelos critérios 58 a 64 desta seção. Não mexido (fora do
  território).
- **Conferência no navegador.** Não foi aberto servidor nem tocado o espelho local; a prova é dos testes de tela
  (jsdom), que conferem a faixa antes da casca e do aviso pelo seletor do desconto, e da guarda do CSS, que é o mesmo
  que o roteiro no navegador da rodada 300 mediu (o Finalizar comanda inteiro e no mesmo lugar com a faixa).

### Resultado do reteste 3, o aviso do agendado
Um commit só, por cima do 2ffeb411.
- **Testes novos: 29**, todos em `src/app/ProvedorPedidosDelivery.faixaDosAgendados.test.jsx`: 7 para cada um dos 4
  casos (caixa e gerente, computador e celular) e 1 do pedido de sempre. 28 vistos falhando antes, pelo motivo certo;
  o do pedido de sempre passa antes e depois. Nenhum teste existente mudou.
- `npm run lint`: limpo.
- `npm test`: 794 arquivos e 12989 testes. Com a máquina carregada (três ajustes em paralelo), 2 estouraram o tempo de
  5 segundos, nenhum deste ajuste: `manuaisRotulosGuard.test.js` ("todo rótulo entre aspas curvas ...", 7,5 s) e
  `ProdutoModal.test.jsx` ("no grupo sem máximo, a opção para em 500 porções ...", 5,7 s). Rodados sozinhos, os dois
  arquivos passaram inteiros (9 e 47 testes).
- `npm run build`: limpo (só o aviso de sempre do `%VITE_ROOT_DOMAIN%` sem valor na máquina).
- Sem banco: nenhuma migration nem cenário mudou; nada foi lido nem testado em produção.
- Nenhum servidor Vite nem de teste foi aberto, e o espelho local não foi tocado.

## Ajuste da revisão do aviso do agendado
A revisão independente do 524d759a (a faixa dos agendados para quem recebe o agendado pela central:
`src/app/FaixaDosAgendados.jsx`, `useHoraDosAgendados.js`, `useMontarCentralPedidosDelivery.js` e
`src/app/ProvedorPedidosDelivery.jsx`, já mesclado na `integracao-qa-2412` no 83602a04) aprovou com três pontos menores.
Ajuste na branch `integ-r3-agendado2-ajuste-a`, por cima do 83602a04 (rodada 298). Os três foram conferidos no código
antes de mexer e se confirmaram; nenhum discordado. Sem migration e sem cenário de banco; nada foi lido nem testado em
produção, e as migrations 20270412, 20270413 e 20270430 desta branch não foram tocadas.

### Os pontos
1. **(menor, a tela pula) No computador, a faixa entrava e saía a cada troca de aba dentro da tela do Delivery.**
   Conferido no código: a central fazia `agendadosNaFaixa = paineisAbertos > 0 ? 0 : naFaixa`, e quem registra o
   quadro (`usePainelDePedidosAberto`) é a `AbaPedidos` no computador e o `DeliveryModulo` no celular; o `DeliveryView`
   monta a `AbaPedidos` só com `aba === "pedidos"`. Como a faixa vem antes da casca e a casca desconta a altura dela
   (`.aviso-agendados__faixa ~ .desktop-layout`, em `AvisoDeAgendados.css`), a `.desktop-layout` inteira descia e subia
   44px debaixo do mouse a cada troca entre Cardápio e Pedidos, na mesma rota `/app/delivery`. O teste novo, com o
   provedor e o `DeliveryView` de verdade, reproduz a sonda da revisão na base: a casca fica "44px abaixo" no Cardápio,
   "no alto" em Pedidos e "44px abaixo" de novo no Cardápio, para o gerente, o administrador e o caixa com a permissão de
   produtos (os que veem as duas abas). A frase da decisão ("É uma troca de tela, então a casca subir ou descer ali não
   acontece debaixo do dedo") não valia para as abas do computador; foi corrigida acima, nas decisões do reteste 3, o
   aviso do agendado.
   - **A escolha foi a (b): a faixa sai com a tela do Delivery inteira, e não por aba.** O critério é que a casca não
     pode pular dentro da mesma tela. Com a (a), a faixa ficaria também com o quadro na tela, e o critério cairia por
     outro lado: começar o pedido pelo próprio quadro tira a faixa, e a casca subiria 44px debaixo do dedo que acabou
     de tocar em "Começar o preparo". Além disso, o toque nela no quadro pediria comportamento novo (reabrir um aviso
     que o quadro esconde, ou levar ao grupo Agendados, que já está à vista logo abaixo). Com a (b), dentro da tela do
     Delivery a faixa não existe, então nada ali a faz entrar ou sair; ela só muda quando a tela toda troca, que é o
     que a regra da main aceita. E é a menor: uma condição a mais na central.
   - **Como.** O provedor diz à central se o computador está na rota do Delivery (`ehDaTelaDoDelivery`: `/app/delivery`
     e o que vier abaixo dela), pelo `location` que ele já lê para o "Ver pedido", e a central passa a fazer
     `agendadosNaFaixa = naTelaDoDelivery || paineisAbertos > 0 ? 0 : naFaixa` (o parâmetro novo `naTelaDoDelivery`
     de `useMontarCentralPedidosDelivery`, falso por padrão).
   - **O celular não mudou, porque já era por tela.** O `DeliveryModulo` chama `usePainelDePedidosAberto()` no topo do
     módulo (`src/pages/mobile/modulos/delivery/DeliveryModulo.jsx`, junto dos outros ganchos), então o registro dura
     o módulo inteiro, qualquer que seja a etapa escolhida nos chips. O território citava
     `src/features/mobile/**/delivery/**`, que não existe; o módulo mora em `src/pages/mobile/modulos/delivery/` e não
     foi preciso mexer nele.
   - **O aviso continua como estava.** Ele flutua por cima da tela (`position: fixed` em `AvisoPedidosDelivery.css`) e
     não move a casca; aparece nas abas de configuração porque ali o quadro não está à vista, e o "Ver pedido" leva à
     aba Pedidos.
   - **Consequência, registrada:** o X dado numa aba de configuração da tela do Delivery (o aviso aparece ali) não põe a
     faixa na tela. O pedido está a um toque, na aba Pedidos, no grupo Agendados, e a faixa aparece ao sair da tela
     sem começar. O DELIVERY.md diz isso.
2. **(menor, acessibilidade) O X do aviso da central dizia "Fechar aviso" também quando só encolhia o aviso para a
   faixa.** Conferido: `src/app/AvisoPedidosDelivery.jsx` tinha `aria-label` e `title` fixos em "Fechar aviso". Os itens
   do cartão são os pedidos novos (`avisados`, só `recebido` ou `em_preparo`, pelo `STATUS_DE_CHEGADA` de
   `deliveryAlertas.js`) e os agendados cuja hora chegou (`agendado`), e o X fecha os primeiros e encolhe os segundos.
   O X equivalente da main (`AvisoDeAgendados.jsx`) diz "Deixar para depois". Agora o nome e a dica do X são "Deixar
   para depois" quando todos os itens do cartão são agendados, e "Fechar aviso" quando há pedido de sempre. A conta é
   a do `ehAgendado` de `deliveryAlertas.js`, que é privado e mora fora do território: o aviso compara o status com o
   `STATUS_AGENDADO` de `regras/agendamento.js`. O que o X faz não mudou.
3. **(menor, texto, resíduo da frente do caixa) A janela de importar dizia "0 de 1 marcados".** Conferido:
   `src/features/delivery/desktop/ModalImportar.jsx` tinha `{marcados.size} de {candidatos.length} marcados`, com o
   "marcados" fixo no plural. Agora usa a `plural` de `src/features/jarvas/regras/plural.js`, como o `CartPanel.jsx` e o
   `NotaAssistenteXml.jsx` da frente do caixa: `{marcados.size} de {plural(candidatos.length, "marcado", "marcados")}`.
   A palavra concorda com o total, como em "1 de 3 itens vinculados": "0 de 1 marcado", "1 de 1 marcado", "2 de 3
   marcados". O resíduo saiu da seção "Reteste 3 pela tela" de `specs/comandas-e-avisos-que-batem.md`, que diz agora
   que foi resolvido aqui.

### Arquivos do ajuste da revisão do aviso do agendado
- `src/features/delivery/hooks/useMontarCentralPedidosDelivery.js` (o parâmetro `naTelaDoDelivery`) e
  `src/app/ProvedorPedidosDelivery.jsx` (`ehDaTelaDoDelivery`, passado à central); só o comentário em
  `src/app/FaixaDosAgendados.jsx`.
- `src/app/AvisoPedidosDelivery.jsx` (o nome e a dica do X).
- `src/features/delivery/desktop/ModalImportar.jsx` (a contagem com `plural`).
- Testes novos: `src/app/ProvedorPedidosDelivery.faixaNaTelaDoDelivery.test.jsx` (o provedor e o `DeliveryView` de
  verdade), o bloco "o X do aviso diz o que faz" em `src/app/ProvedorPedidosDelivery.faixaDosAgendados.test.jsx` e
  `src/features/delivery/desktop/ModalImportar.test.jsx`.
- Testes existentes que mudaram, só no nome do botão com que acham o X do cartão só de agendados ("Fechar aviso" virou
  "Deixar para depois"): os 28 do `ProvedorPedidosDelivery.faixaDosAgendados.test.jsx` que dão o X num agendado e o
  "dispensar tira o aviso da frente, e o próximo agendado avisa de novo" do `ProvedorPedidosDelivery.agendado.test.jsx`.
  O "o pedido novo que não é agendado não vira faixa" continua achando "Fechar aviso", sem mudar.
- `docs/03_REGRAS_DE_NEGOCIO/DELIVERY.md` (só o trecho do X e da faixa), `src/features/manuais/conteudo/delivery.js` (só o
  passo da faixa), `specs/comandas-e-avisos-que-batem.md` (só o resíduo da janela de importar) e este spec (esta seção e
  o que ela tornou falso na seção do reteste 3, o aviso do agendado: a frase da decisão da faixa no quadro, a decisão
  do "Fechar aviso", o que a central expõe, o critério 63 e um item do "por que a tela continua intuitiva").

### Critérios novos
69. **Na tela do Delivery do computador, a faixa sai com a tela inteira, em qualquer aba, e a casca não desce nem sobe
    ao trocar de aba.** Para o gerente, o administrador e o caixa com a permissão de produtos: o X na Frente de Caixa
    vira a faixa (casca "44px abaixo"); ao abrir o Delivery, a faixa sai (é a tela toda que troca); ida e volta entre
    Cardápio e Pedidos, a casca fica "no alto" em todas; ao sair para a Frente de Caixa sem começar, a faixa volta, e um
    toque nela traz o aviso sem tocar de novo. **Prova:** "a faixa sai com a tela inteira, em qualquer aba, e a casca
    não pula ao trocar de aba", 3 casos em `ProvedorPedidosDelivery.faixaNaTelaDoDelivery.test.jsx`.
70. **O X dado numa aba de configuração da tela do Delivery não põe a faixa ali; ela aparece ao sair da tela.** Na aba
    Pedidos o aviso não repete o que o quadro mostra; no Cardápio ele aparece, o "Deixar para depois" o tira, e nem a
    faixa nem a casca mudam nas trocas de aba seguintes; na Frente de Caixa a faixa aparece e o toque traz o aviso.
    **Prova:** "o X dado numa aba da tela do Delivery não põe a faixa ali; ela aparece ao sair, e um toque traz o
    aviso", 3 casos no mesmo arquivo.
71. **O X do aviso da central diz o que faz.** Com só agendados no cartão (um ou dois), o nome e a dica do mouse são
    "Deixar para depois", e não há "Fechar aviso", para o caixa, o gerente e o administrador; com um pedido de sempre
    junto, são "Fechar aviso", o toque fecha o pedido de sempre e encolhe o agendado para a faixa, e o aviso que a faixa
    traz de volta, só com o agendado, diz "Deixar para depois"; só com pedido de sempre, continua "Fechar aviso".
    **Prova:** o bloco "o X do aviso diz o que faz" em `ProvedorPedidosDelivery.faixaDosAgendados.test.jsx` (5 testes).
72. **A janela de importar concorda com o total.** Com um produto só: "1 de 1 marcado" e, desmarcado, "0 de 1 marcado",
    com o "Importar 0" travado; com três: "3 de 3 marcados", "2 de 3 marcados" e "1 de 3 marcados". **Prova:**
    `src/features/delivery/desktop/ModalImportar.test.jsx` (2 testes).
73. **O que não podia mudar continua.** Os critérios 58 a 65 continuam passando, no computador e no celular, com o nome
    novo do X; no celular a faixa continua saindo com o módulo Delivery e voltando ao sair dele (critério 63, casos do
    celular); o aviso só dos agendados não mudou. **Prova:** `ProvedorPedidosDelivery.faixaDosAgendados.test.jsx`
    inteiro, `ProvedorPedidosDelivery.agendado.test.jsx`, `ProvedorPedidosDelivery.test.jsx`,
    `ProvedorPedidosDelivery.avisoReserva.test.jsx`, `AvisoDeAgendados.test.jsx` (sem mudar) e
    `avisoPorCimaDaTelaGuard.test.js` (sem mudar), na suíte.
74. **O DELIVERY.md e o manual dizem a regra de agora, sem travessão e sem emoji, e o manual só cita o que existe na
    tela** (“1 pedido agendado para começar” e “Agendados”). **Prova:** `travessaoGuard.test.js`, `emojiGuard.test.js`
    e `manuaisRotulosGuard.test.js` na suíte.

### Os testes vistos falhando antes
Os testes foram escritos antes do código, e cada ponto foi provado sozinho: a minha versão dos arquivos de produção foi
guardada fora do repositório, a do 83602a04 foi posta no lugar com `git show 83602a04:<arquivo>` só nos arquivos daquele
ponto, os 7 arquivos de teste do aviso e da janela rodaram, e a minha versão voltou, conferida com `cmp`; nenhum `git
stash`. Saídas em `/tmp/claude-0/s/870365890291/scratchpad/aj-r298-faixa2/`.
- `vermelho-ponto1.txt` (o gancho e o provedor da base): 6 falhas, as 6 do critério 69 e 70, pelo motivo certo. As 3 do
  69 param em `expected [ [ 'Cardápio', '44px abaixo' ], …(3) ] to deeply equal [ [ 'Cardápio', 'no alto' ], …(3) ]`,
  com Cardápio "44px abaixo", Pedidos "no alto", Cardápio "44px abaixo" e Pedidos "no alto": a sonda da revisão. As 3 do
  70 param em `expect(faixa()).toBeNull()` logo depois do X no Cardápio. Os outros 102 testes passam.
- `vermelho-ponto2.txt` (o aviso da base): os 3 "com só agendados no cartão" param em "Unable to find an accessible
  element with the role "button" and name "Deixar para depois""; o "com um pedido de sempre no cartão" passa pelo
  "Fechar aviso" do cartão misturado e para no fim, no aviso que a faixa traz de volta só com o agendado, que na base
  ainda diz "Fechar aviso". O "só com pedido de sempre" é o controle e passa antes e depois. As outras 35 falhas desse
  arquivo de saída são os testes que acham o X pelo nome novo (os 28 e o 1 que mudaram, e os 6 do ponto 1), todas pelo
  mesmo "Unable to find ... Deixar para depois".
- `vermelho-ponto3.txt` (a janela da base): o "com um produto só" para em `Expected /^1 de 1 marcado$/, Received "1 de 1
  marcados"`. O "com mais de um" é o controle e passa antes e depois, porque o plural já estava certo.
- `vermelho-ponto1-rascunho.txt` e `rascunho-base.txt`: o primeiro rascunho contra a base, com os mesmos motivos.

### Decisões do ajuste da revisão do aviso do agendado
- **Pela rota, e não por um registro da tela do Delivery.** Fazer o `DeliveryView` registrar-se na central também
  serviria, mas pediria um segundo contador e só tiraria a faixa no efeito, depois do primeiro desenho da tela nova. O
  provedor já lê a rota para o "Ver pedido", e pela rota a faixa sai no mesmo desenho em que a tela troca. O quadro
  registrado continua valendo, e é o que cobre o celular.
- **O aviso continua por aba.** Ele flutua e não move nada, e na aba de configuração ele é o único jeito de saber do
  agendado; tirá-lo da tela do Delivery inteira mudaria o que a revisão não pediu.
- **O nome do X segue o conteúdo do cartão, e não o tipo do aviso.** Com o pedido de sempre junto, o X fecha de verdade
  esse pedido, e "Deixar para depois" prometeria que ele volta, o que não acontece.

### Por que a tela continua intuitiva
- Trocar de aba no Delivery não mexe na tela: os botões e as abas ficam no mesmo lugar debaixo do mouse. A faixa só
  aparece ou some quando a tela inteira troca, e aí a pessoa já está olhando outra coisa.
- Na tela do Delivery, o pedido agendado está à vista na aba Pedidos, e o "Ver pedido" do aviso leva até ele; fora
  dela, a faixa diz quantos esperam e traz o aviso de volta.
- O X diz o que vai acontecer: "Deixar para depois" para o agendado, que volta pela faixa, e "Fechar aviso" quando
  fecha o pedido de sempre. Quem usa leitor de tela ouve o mesmo que quem passa o mouse.
- "0 de 1 marcado" e "2 de 3 marcados" leem como português do dia a dia.

### Resíduos do ajuste da revisão do aviso do agendado
- **O `ehAgendado` de `deliveryAlertas.js` é privado** e o arquivo é de outro território; o aviso compara o status com
  `STATUS_AGENDADO`. Se as regras passarem a exportá-lo, o aviso pode usá-lo.
- **O aviso só dos agendados (`AvisoDeAgendados`, sem cargo hoje, TD094) não tira a faixa na tela do Delivery**, como
  nunca tirou; ele também não a tira por aba, então a casca não pula com ele. Quem decidir a TD094 decide isso junto.
- **Conferência no navegador.** Não foi aberto servidor nem tocado o espelho local; a prova é dos testes de tela (jsdom)
  com o provedor e o `DeliveryView` de verdade, que conferem a casca pelo seletor do desconto da altura.

### Resultado do ajuste da revisão do aviso do agendado
Um commit só, por cima do 83602a04.
- **Testes novos: 13**: 6 em `ProvedorPedidosDelivery.faixaNaTelaDoDelivery.test.jsx` (2 para cada um dos 3 cargos), 5
  no bloco "o X do aviso diz o que faz" de `ProvedorPedidosDelivery.faixaDosAgendados.test.jsx` e 2 em
  `ModalImportar.test.jsx`. 11 vistos falhando antes, pelo motivo certo; os 2 controles (o "só com pedido de sempre" e
  o "com mais de um" da janela) passam antes e depois. 29 testes existentes mudaram só o nome com que acham o X do
  cartão só de agendados.
- `npm run lint`: limpo.
- `npm test`: 799 arquivos e 13037 testes passando, nenhum falhando e nenhum estouro de tempo. Os guardas de texto
  (travessão, emoji e rótulos dos manuais) rodaram de novo depois da última mudança nos textos e passaram.
- `npm run build`: limpo (só o aviso de sempre do `%VITE_ROOT_DOMAIN%` sem valor na máquina).
- Sem banco: nenhuma migration nem cenário mudou; nada foi lido nem testado em produção.
- Nenhum servidor Vite nem de teste foi aberto, e o espelho local não foi tocado.

### Ajuste do integrador sobre o ajuste do aviso do agendado (revisão do fd55fe87)
A revisão independente do fd55fe87 aprovou com dois pontos menores, os dois conferidos no código e corrigidos pelo
integrador na própria branch de integração.

1. **A janela de importar misturava dois formatos de número.** A função `plural` formata o total com o milhar de
   pt-BR, e o número de marcados e o botão saíam crus: com 1.200 produtos, "1200 de 1.200 marcados" e "Importar
   1200". Agora os dois números e o botão usam `formatarQuantidade`, da mesma `plural.js`.
2. **A tela do Delivery diferenciava maiúsculas e o roteador não.** O React Router casa as rotas sem diferenciar
   maiúsculas (o `caseSensitive` vem desligado), então `/app/Delivery` digitado na barra abre a tela do Delivery, mas
   o `ehDaTelaDoDelivery` comparava o texto e dava falso, e a faixa voltava a entrar e sair a cada troca de aba. Agora
   ele usa `matchPath` com a rota do Delivery, a mesma regra do roteador. O `aoAbrirPedido` continua comparando o
   texto: em `/app/Delivery` ele leva para `/app/delivery`, que é a mesma tela, então não há o que corrigir ali.

Critérios:

75. Na janela de importar, com mil produtos ou mais, os dois números e o botão saem no mesmo formato: "1.200 de 1.200
    marcados", "Importar 1.200", e, desmarcado um, "1.199 de 1.200 marcados" e "Importar 1.199". Prova:
    `ModalImportar.test.jsx`, "com mil ou mais, os dois números e o botão usam o mesmo formato de milhar". Visto
    falhando antes com "1200 de 1.200 marcados". O padrão de busca do teste passou a aceitar o ponto do milhar.
76. Com o endereço `/app/Delivery`, a faixa segue a regra da tela do Delivery: o X numa aba não a põe ali, e a casca
    fica no alto na ida e volta entre Pedidos e Cardápio, para o gerente, o administrador e o caixa com a permissão de
    produtos. Prova: `ProvedorPedidosDelivery.faixaNaTelaDoDelivery.test.jsx`, "com o endereço digitado com
    maiúscula, a tela do Delivery é a mesma, e a casca não pula". Visto falhando antes nos 3 cargos, com a faixa na
    tela depois do X.

Resíduo: o `NotaAssistenteXml.jsx`, que serviu de modelo, tem o mesmo número cru antes do total formatado ("1200 de
1.200 itens vinculados"). Isso já existia antes e é de outro território; fica anotado aqui.
