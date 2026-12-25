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
   - **o banco recusa** (migration `20270414_retirada_sem_entregador.sql`): o corpo de
     `delivery_pedido_so_operacao` ganha uma segunda conferência, que recusa o login do app pondo ou trocando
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
- As abas Complementos e Entrega e taxas, que também ficam travadas para quem não é da gerência sem dizer
  por quê (não foram achados do reteste; ficam nos resíduos).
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
  carimbo `entregador_pago_em` no pedido e a retirada do caixa feita naquele pagamento ("Pagamento entregador
  X, 4 entregas") ficam como foram gravados. Num período com esse caso, o pago da tela fica menor que o
  dinheiro que saiu do caixa (texto corrigido no ajuste 1; a outra saída está nos resíduos).
- **App antigo depois da migration** (ordem errada): o seletor ainda aparece na retirada e, ao escolher, o
  caixa lê "Não foi possível atribuir o entregador. Tente novamente.", sem gravar nada.
- **Pedido sem `tipo_entrega`** (anterior à coluna): é entrega, como sempre foi (a coluna nasceu com
  DEFAULT 'entrega').
- **Fonte maior escolhida pelo estabelecimento:** os botões da confirmação podem quebrar o texto em duas
  linhas, mas continuam dentro do cartão (conferido com uma fonte mais larga, a 17 px, nas quatro larguras).
- **Leitura que falha e volta:** "Tentar de novo" relê os pedidos e as vendas canceladas; enquanto lê, a aba
  mostra "Carregando o movimento do delivery...", e o botão não fica disponível para dois toques seguidos.

## 7. Ordem segura de publicação
1. Publicar o app desta rodada (merge e deploy). Ele já esconde o seletor na retirada e já ignora a retirada
   no Pagamento; funciona com o banco de antes.
2. Depois, aplicar `supabase/migrations/20270414_retirada_sem_entregador.sql` no SQL Editor (o dono). Ela não
   pede a tabela, então pode ir no horário de operação.
3. Conferir só lendo: `SELECT pg_get_functiondef('public.delivery_pedido_so_operacao()'::regprocedure)` mostra
   a frase "Pedido de retirada não tem entregador"; a consulta de leitura do cabeçalho da migration conta as
   retiradas antigas com entregador.
4. Para voltar atrás: reaplicar o CREATE OR REPLACE FUNCTION da 20270207.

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
- **Complementos e Entrega e taxas** também ficam travadas para quem não é da gerência sem dizer por quê.
- **A exportação da aba Delivery com a leitura falhando** já não sai com zeros (ajuste 1: a aba entrega
  `null` à exportação enquanto lê e enquanto a leitura falha, e o `exportDelivery` não monta arquivo). Fica
  de resíduo: os botões "PDF" e "Excel" continuam com cara de disponíveis e, tocados nesse momento, não fazem
  nada nem dizem por quê. O `ExportBar` já aceita `desabilitado` e `dica`; falta `RelatorioView.jsx` passar
  isso na aba Delivery, com um estado (hoje o dado fica num `useRef` de `useRelatorios.js`, que não redesenha
  a tela). Os dois arquivos estão fora do território desta rodada.
- **O PDF e a planilha da aba Delivery não dizem quantos pedidos ficaram fora** por venda cancelada: o
  arquivo mostra menos pedidos que o Delivery sem a linha "Fora destas contas". A montagem está em
  `exportDelivery` (`useRelatorios.js`), fora do território; os números já existem em `operacaoDoDelivery`
  (`vendasCanceladas.length` e `valorVendasCanceladas`), e basta a aba passá-los junto quando a montagem os
  usar.
- **Retirada antiga já paga e o valor pago da tela.** Com a retirada fora de `calcularFechamento`, a corrida
  antiga que já foi paga sai do valor pago e do Total, e a retirada do caixa daquele pagamento continua lá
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
- **A migration 20270414** fica para o dono aplicar, depois do deploy.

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
   contas" no arquivo ficam nos resíduos (`RelatorioView.jsx` e `useRelatorios.js`, fora do território).
3. **(menor) O spec e o `DELIVERY.md` dizem o que o código faz.**
   (a) O caso de borda da retirada antiga já paga dizia que "o histórico de pagamento já feito não muda".
   Não é o que a tela mostra: `calcularFechamento` pula a retirada antes de somar, então a corrida antiga
   já paga sai também do valor pago e do Total, enquanto a retirada do caixa "Pagamento entregador X, 4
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
    recebe `null`, e nenhum aviso com o resumo zerado sai; com o "Tentar de novo" dando certo, ela recebe os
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
