# Central do delivery: o caixa confirma a entrega, a retirada é retirada, o fechamento tira a venda cancelada e o painel diz o que está no site

## 1. Escopo
Rodada 291. Cinco defeitos do QA de 24/12/2026 na frente do delivery (g3, g4, g7, g9 e g24), cada um com a
causa conferida no código antes da correção.

- **g4, uma regra só para quem vê e quem mexe no pedido.** Nova função pura
  `src/features/delivery/regras/acessoAoDelivery.js`, que segue o banco: ler o pedido
  (`delivery_pedidos_select_caixa_up`), mudar a etapa (`delivery_pedidos_update_caixa_up`) e registrar a venda
  da entrega (`registrar_venda_delivery`) aceitam caixa, gerente e admin. Com o módulo Delivery no plano:
  - caixa, gerente e admin veem a aba Pedidos e o aviso de pedido novo, aceitam, mandam sair e confirmam a
    entrega;
  - cancelar e escolher o entregador ficam com gerente e admin;
  - Cardápio, Complementos, Entregadores e Entrega e taxas seguem com a permissão de produtos; o Fechamento pede
    a permissão de produtos e um dos três cargos;
  - o garçom não lê pedido do delivery, então não vê a lista nem botão que o banco recusa.
  Usam a regra: a rota `/app/delivery` (novo `RotaDoDelivery`, ligado em `src/app/rotas/estabelecimento.jsx`), a
  central do app (`ProvedorPedidosDelivery`), as abas da `DeliveryView`, a `AbaPedidos` e o `CardPedido`, o
  cartão Delivery do Mais (`apoio.jsx`, com `podeVerNoMais`) e o `DeliveryModulo` do celular. Manuais do caixa
  e do delivery e `DELIVERY.md` atualizados.
- **g7, a retirada fala de retirada.** `statusLabel` e `rotuloAcao` recebem o tipo do pedido: na retirada, o
  botão do preparo é "Pronto para retirar", a coluna do computador e o chip do celular são "Pronto para
  retirar", o último passo é "Confirmar retirada" e o fim é "Retirado". `agruparPorStatus` abre a coluna
  "Pronto para retirar" logo depois de "Saiu para entrega", com chave própria. O WhatsApp dessa etapa é a nova
  `mensagemPedidoProntoParaRetirar` (pronto para retirar, "Retire em" com o endereço da loja, "Pagamento na
  retirada", "Separamos troco para"). Os avisos de sucesso das duas telas usam os mesmos nomes.
- **g3, o Fechamento tira a venda cancelada no caixa.** Nova `listarVendasCanceladasDoDelivery` (só
  `vendas` canceladas com `delivery_pedido_id`, campos explícitos). `fecharDelivery(pedidos, vendasCanceladas)`
  tira a venda cancelada do Vendido, dos Entregues, do Ticket médio, das Taxas de entrega, das formas de
  pagamento e do dinheiro em mãos, e devolve a lista à parte. A `AbaFechamento` mostra a seção "Venda
  cancelada no caixa" com o número do pedido, o motivo e o valor. O pedido continua entregue.
- **g9, o painel diz o que está no site.** Nova `lerVitrineDoDelivery(slug)` lê os ids que a vitrine mostra
  pela própria `cardapio_publico` (pública, já liberada para o app). O cabeçalho conta o que a vitrine mostra
  (produtos e combos). Com a chave ligada e o item fora da vitrine, o cartão do produto e o do combo dizem por
  quê, pelas condições do banco (`regras/noSiteDoDelivery.js`), e o `title` da chave deixa de dizer "Está no
  cardápio online". A vitrine é relida quando o cardápio do delivery ou o catálogo mudam e quando um combo é
  ligado ou desligado. Sem migration.
- **g24, o registro da troca de etapa se lê e não duplica.** `atualizarStatusPedido` grava em `operator_logs`
  a frase ("Pedido 261224-011: Saiu para entrega para Entregue", com os nomes da retirada na retirada), o
  nome e o cargo de quem mudou, `de` e `para`. Com a etapa que a tela viu, a troca é condicional
  (`.eq("status", de)`): a segunda aba não regrava; se o pedido já está na etapa pedida é sucesso sem
  registro (`jaEstava`), e se está noutra as duas telas dizem "Este pedido mudou em outro aparelho". Mesma
  etapa de antes e de agora não vira registro. Avançar e cancelar passam o usuário da sessão inteiro
  (`quemOpera` aceita também o login em texto, como antes). `comandasDoSalao` não foi tocada.

## 2. Fora de escopo
- O menu da lateral do computador (`src/app/hooks/useSidebar.js:179`, `perm: "produtos"`) e o filtro do Mais
  do celular (`src/pages/MobilePage.jsx:227-229`) são de outras rodadas. O caixa chega à tela pelo aviso de
  pedido novo, pelo endereço e pelo Mais do celular; o item do menu fica para quem integra (Resíduos).
- O texto da chave "Desabilitar no cadastro do PDV tira o produto do cardápio online" em Configurações
  (`DeliveryTab.jsx`, rodada 292), que o QA viu dizer o contrário do que a vitrine faz.
- O contador de espelhos do menu (`useSidebar.js:33` e `:173`) e a confirmação do cancelamento de venda no
  menu (rodadas 293 e 295).
- Migration e cenário de banco: não foram precisos (as funções e as policies que a regra segue já existem, e a
  `cardapio_publico` já é liberada para o app). Backlog, notas de atualização e histórico do loop ficam com a
  integração.

## 3. Origem e decisões que este item honra
- QA de 24/12/2026, frente delivery, itens g3, g4, g7, g9 e g24 (relatório da rodada). Causas confirmadas no
  código antes de mexer:
  - g4: `src/app/rotas/estabelecimento.jsx:80` e `ProvedorPedidosDelivery.jsx` pediam a permissão de produtos;
    `CardPedido.jsx:273` mostrava os botões só com `isAdmin` (gerência); `DeliveryModulo.jsx` mostrava avançar
    e cancelar sem olhar o cargo. O banco deixa o caixa ler, mudar a etapa e registrar a venda, e recusa o
    garçom nos três.
  - g7: `ACOES` e `ROTULOS` de `deliveryPedidos.js` não olhavam `tipo_entrega`; `mensagemDoStatus` mandava
    `mensagemPedidoEmRota` ("saiu para entrega", "Pagamento na entrega", "Levamos troco") também na retirada.
  - g3: `fecharDelivery` somava todo pedido `entregue`, sem cruzar com `vendas.cancelada`.
  - g9: `CardComboDelivery.jsx` usava só `disponivel_delivery`; `combosDelivery.js` não lia a composição;
    `DeliveryView.jsx` contava todas as linhas de `produto_delivery`; `CardProduto.jsx` usava só `disponivel`.
  - g24: o `logAction` de `atualizarStatusPedido` não levava `msg`, `name` nem `role`, e era gravado mesmo
    quando o status já era o novo (o gatilho aceita mesmo para mesmo).
- `DELIVERY.md`: a venda cancelada no caixa não tira o pedido de entregue; subproduto desativado tira o combo do
  ar; a chave do combo é só do site; uma linha de auditoria por transição.
- CLAUDE.md: `dados/` é a única camada que fala com o Supabase (as três leituras novas estão lá); regra pura
  nasce com teste; nunca `select *`; log fire-and-forget; sem travessão nem emoji na tela; CSS separado.
- Decisões tomadas aqui:
  - A regra é por cargo, como o banco, e não pela matriz de permissões: a matriz não muda o que o banco
    aceita, e mostrar botão que o banco recusa é o defeito.
  - Cancelar e escolher o entregador continuam com a gerência, como o computador já fazia; o banco aceitaria o
    caixa, e restringir na tela não mostra botão que o banco recusa.
  - O Fechamento pede a configuração (permissão de produtos) e um cargo que o banco deixa ler pedidos e vendas,
    para não mostrar tudo zerado a quem não lê.
  - No Mais do celular, o cartão Delivery passou a `perm: "pdv"`, que o filtro de hoje entende e que bate com a
    regra nos cargos de fábrica; `podeVerNoMais` é a regra inteira, pronta para o filtro usar.
  - A vitrine lida do banco manda sobre o motivo calculado no app: na vitrine é no ar, fora dela é fora.

## 4. Arquivos afetados
- Regras puras: `src/features/delivery/regras/acessoAoDelivery.js` (novo), `regras/noSiteDoDelivery.js` (novo),
  `regras/fechamentoDelivery.js`.
- Dados: `src/features/delivery/dados/deliveryPedidos.js` (rótulos da retirada, coluna própria, mensagem da
  retirada, registro legível e troca condicional, `listarVendasCanceladasDoDelivery`, `quemOpera`,
  `fraseDaTrocaDeEtapa`, `mensagemFalhaNaTroca`; `comandasDoSalao` intacta), `dados/vitrineDoDelivery.js`
  (novo), `dados/combosDelivery.js` (composição no select).
- Hooks: `src/features/delivery/hooks/useVitrineDoDelivery.js` (novo), `hooks/useAvancarPedidoDelivery.js`.
- Telas do computador: `src/features/delivery/desktop/RotaDoDelivery.jsx` (novo), `DeliveryView.jsx`,
  `DeliveryView.css`, `AbaPedidos.jsx`, `CardPedido.jsx`, `AbaFechamento.jsx`, `AbaCardapio.jsx`,
  `CardProduto.jsx`, `SecaoCombosDelivery.jsx`, `CardComboDelivery.jsx`.
- App: `src/app/ProvedorPedidosDelivery.jsx`, `src/app/rotas/estabelecimento.jsx` (só a rota do delivery).
- Celular: `src/pages/mobile/modulos/delivery/DeliveryModulo.jsx`, `src/pages/mobile/pagina/apoio.jsx`.
- Manuais: `src/features/manuais/conteudo/caixa.js`, `src/features/manuais/conteudo/delivery.js`.
- Docs: `docs/03_REGRAS_DE_NEGOCIO/DELIVERY.md` (tabela de permissões, seção da rodada 291 e Auditoria).
- Testes novos: `regras/acessoAoDelivery.test.js`, `regras/noSiteDoDelivery.test.js`,
  `regras/fechamentoVendaCancelada.test.js`, `dados/retiradaNoPainel.test.js`, `dados/registroDoStatus.test.js`,
  `dados/vendasCanceladasDoDelivery.test.js`, `dados/vitrineDoDelivery.test.js`,
  `desktop/RotaDoDelivery.test.jsx`, `desktop/DeliveryView.acesso.test.jsx`, `desktop/DeliveryView.noSite.test.jsx`,
  `desktop/AbaPedidos.retirada.test.jsx`, `desktop/AbaFechamento.vendaCancelada.test.jsx`,
  `pages/mobile/modulos/delivery/DeliveryModulo.acesso.test.jsx`, `DeliveryModulo.retirada.test.jsx`,
  `pages/mobile/pagina/apoio.delivery.test.js`, e dois casos novos em `src/app/ProvedorPedidosDelivery.test.jsx`.
- Testes ajustados ao caminho novo: `combosDelivery.test.js` (select com a composição),
  `AbaFechamento.test.jsx` (mock das vendas canceladas), `DeliveryView.gravacaoParcial.test.jsx` (o admin do
  teste com a permissão de produtos, como no app), `DeliveryView.test.jsx`, `useAvancarPedidoDelivery.test.jsx`
  e `DeliveryModulo.test.jsx` (o operador passa a ser o usuário inteiro).

## 5. Critérios de aceite
1. A regra única dá ao caixa a aba Pedidos, avançar e o aviso, e não dá cancelar, escolher entregador nem a
   configuração; gerente e admin fazem tudo; o garçom não vê pedido, nem com a permissão de produtos; sem o
   módulo ninguém abre. Prova: `acessoAoDelivery.test.js`.
2. Os cargos da regra são os das migrations que o banco aplica (leitura, escrita e venda). Prova: "os cargos
   são os do banco" em `acessoAoDelivery.test.js`, que lê as três migrations.
3. A rota `/app/delivery` deixa o caixa entrar sem a permissão de produtos, manda o garçom sem ela para a tela
   dele e mostra o convite do plano sem o módulo; a rota do estabelecimento usa `RotaDoDelivery`. Prova:
   `RotaDoDelivery.test.jsx`.
4. A central do app liga para o caixa (ouve o pedido novo na Frente de Caixa) e não liga para o garçom com
   produtos. Prova: os dois casos novos em `ProvedorPedidosDelivery.test.jsx`.
5. No computador, o caixa vê só a aba Pedidos, aceita o pedido novo e confirma a entrega, e não vê cancelar nem
   escolher entregador; o gerente vê as seis abas e cancela; o garçom com produtos abre só a configuração.
   Prova: `DeliveryView.acesso.test.jsx`.
6. No celular, o caixa confirma a entrega e não vê Cancelar; o gerente vê os dois; o garçom não vê botão
   nenhum e é avisado de quem cuida; o cartão Delivery do Mais aparece para caixa, gerente e admin e não para o
   garçom. Prova: `DeliveryModulo.acesso.test.jsx` e `apoio.delivery.test.js`.
7. Na retirada, os botões são "Pronto para retirar" e "Confirmar retirada", a etapa é "Pronto para retirar" e o
   fim "Retirado"; a retirada pronta tem coluna própria depois de "Saiu para entrega"; a entrega segue como
   era. Prova: `retiradaNoPainel.test.js`.
8. O WhatsApp da retirada pronta diz que está pronto para retirar, onde retirar, "Pagamento na retirada" e
   "Separamos troco para", sem "saiu para entrega"; sem endereço da loja, a linha não vai; o botão escolhe essa
   mensagem. Prova: `retiradaNoPainel.test.js`.
9. No computador e no celular a retirada mostra a coluna, o chip, o badge, os botões e o aviso de sucesso da
   retirada, e o toque no aviso de uma retirada pronta abre no chip dela. Prova: `AbaPedidos.retirada.test.jsx`
   e `DeliveryModulo.retirada.test.jsx`.
10. O registro da troca de etapa traz a frase legível, o nome e o cargo de quem mudou, `de` e `para`, com os
    nomes da retirada na retirada, e aceita o login em texto. Prova: `registroDoStatus.test.js`.
11. A troca só vale na etapa que a tela viu; a segunda aba recebe sucesso sem registrar de novo; o pedido que
    andou para outra etapa volta com "Este pedido mudou em outro aparelho", e a tela mostra essa frase; mesma
    etapa não vira registro. Prova: `registroDoStatus.test.js` e o caso "pedido que mudou em outro aparelho" de
    `AbaPedidos.retirada.test.jsx`.
12. O Fechamento tira a venda cancelada no caixa do Vendido, dos Entregues, do Ticket médio, das Taxas, das
    formas e do dinheiro em mãos, e a lista à parte com número, valor e motivo; o pedido continua entregue.
    Prova: `fechamentoVendaCancelada.test.js`.
13. A leitura das vendas canceladas pede só as canceladas do delivery, com campos explícitos, e a falha não vira
    "nada cancelado"; na tela, a seção "Venda cancelada no caixa" aparece só quando há, e a falha mostra o erro
    com Tentar de novo. Prova: `vendasCanceladasDoDelivery.test.js` e `AbaFechamento.vendaCancelada.test.jsx`.
14. O painel lê a vitrine pela `cardapio_publico` com o slug da loja, e a loja sem configuração é vitrine
    vazia. Prova: `vitrineDoDelivery.test.js`.
15. O motivo de estar fora do site segue as condições do banco, para produto e para combo (subproduto
    desativado ou excluído, produto desabilitado, fora do delivery ou que acabou, sem preço), e a vitrine manda
    sobre o motivo. Prova: `noSiteDoDelivery.test.js`.
16. O cabeçalho conta o que a vitrine mostra; o combo com subproduto desativado e o produto desabilitado no PDV
    dizem por que estão fora e não dizem "Está no cardápio online"; desligar um produto relê a vitrine e o
    cabeçalho acompanha; sem a vitrine, a conta é pelo cadastro. Prova: `DeliveryView.noSite.test.jsx`.
17. Os manuais citam só nomes que existem nas telas, e a suíte inteira, o lint e o build passam. Prova:
    `conteudoParte1.test.js`, `conteudoParte2.test.js`, `npm test`, `npm run lint` e `npm run build`.

## 6. Edge cases
- Caixa com a permissão de produtos ligada no cargo: ganha a configuração e o Fechamento, e continua sem
  cancelar.
- Garçom com a permissão de produtos: entra na tela pela configuração, sem a aba Pedidos (o banco não deixa ele
  ler); no celular, o cartão Delivery não aparece, e quem abrir o módulo por outro caminho vê o aviso de quem
  cuida dos pedidos.
- Garçom com a permissão de caixa ligada: o filtro de hoje do Mais mostraria o cartão (`perm: "pdv"`), e o
  módulo mostra o aviso de quem cuida, sem botão; `podeVerNoMais` já esconde.
- Duas abas tocando juntas: no Postgres, o segundo UPDATE condicional reavalia o filtro e não acha a linha; a
  releitura diz que já está na etapa nova, e não há segundo registro. Na entrega, a venda é idempotente
  (`ja_existia`).
- Cancelar um pedido já cancelado (de igual a para): o banco aceita, e não há registro.
- Retirada sem endereço da loja no cadastro: o pedido nasce com "Retirada no local", e a mensagem não repete isso
  como endereço.
- Loja que não aceita retirada: o chip "Pronto p/ retirar" do celular só aparece quando há pedido nele ou ele
  está selecionado.
- Venda cancelada de pedido fora do período: não mexe na conta. Sem o total da venda, vale o do pedido.
- Vitrine fora do ar ou slug ausente: o painel decide pelo cadastro; o cabeçalho conta os produtos com a chave
  ligada e nada que os tire do site (sem os combos).
- Leitura antiga da vitrine que chega depois da nova: descartada.
- Subproduto que a RLS esconderia aparecendo como "excluído": a vitrine manda, então o combo que está na vitrine
  não ganha aviso.

## 7. Ordem segura de publicação
1. Sem migration: o deploy do app basta. As leituras novas usam o que já está no banco (`vendas.cancelada` e
   `vendas.delivery_pedido_id` desde 20261210 e 20261217, a composição de `combos` e a `cardapio_publico` da
   20270307).
2. Abas abertas antes do deploy continuam com a regra antiga até recarregar; nada é gravado errado nesse
   intervalo (o banco segue recusando o que recusava).
3. Na integração: ligar `podeVerNoMais` no filtro do Mais (`MobilePage.jsx`) e o item Delivery do menu lateral à
   regra (`acessoAoDelivery(...).abrirTela` em `useSidebar.js`), para o caixa achar a tela pelo menu.

## Resultado do build (2026-12-24)
17 de 17 critérios em sim. Cada correção nasceu de um teste visto falhando antes pelo motivo certo: a regra
de acesso e o módulo da vitrine não existiam; a central e a rota não ligavam para o caixa e ligavam para o
garçom com produtos; o computador mostrava as seis abas ao caixa e escondia dele os botões; o celular mostrava
Cancelar ao caixa e botões ao garçom; a retirada recebia "Saiu para entrega" e "Confirmar entrega" e o
WhatsApp de rota; o registro saía sem frase, nome e cargo e a troca não era condicional; o Fechamento somava a
venda cancelada (R$ 101,00 em vez de R$ 40,00); o cabeçalho contava 3 linhas quando a vitrine mostrava 2, e os
cartões não diziam por que o item estava fora. Testes novos: 100 (98 em 15 arquivos novos e 2 em
`ProvedorPedidosDelivery.test.jsx`), com 6 testes existentes e o preparo de 2 arquivos de teste ajustados ao caminho novo (seção 4). O guarda
`deliverySegurancaPedidoSqlGuard` reprovou um JSDoc com `delivery_pedido_id:` na primeira volta da suíte (o
guarda procura quem grava a coluna); o comentário foi reescrito, sem mudar código. `npm run lint` sem erro;
`npm run build` limpo; `npm test` 710 arquivos e 11404 testes, verde (com `--testTimeout=60000`: na primeira
volta, com a máquina em carga 27 a 30 pelas outras rodadas em paralelo, `manuaisRotulosGuard`,
`telasSemUseApp` e um caso de `ProdutoModal` passaram do tempo de 5 s, e passam sozinhos com mais tempo).
Sem migration e sem cenário de banco.

## Resíduos
- **Menu lateral do computador**: `src/app/hooks/useSidebar.js:179` ainda mostra Delivery só com a permissão de
  produtos. O caixa entra pelo aviso "Novo pedido de delivery", pelo endereço e pelo celular, mas não pelo menu.
  Trocar por `acessoAoDelivery(currentUser, moduloHabilitado).abrirTela` (rodadas 293 e 295).
- **Filtro do Mais do celular**: `src/pages/MobilePage.jsx:227-229` lê `permissions[m.perm]`. Com
  `perm: "pdv"` bate com a regra nos cargos de fábrica; para valer a regra inteira (garçom com caixa ligado,
  gerente com caixa desligado), usar `podeVerNoMais(m, currentUser, moduloHabilitado)`.
- **Texto da chave de espelho em Configurações** (`DeliveryTab.jsx`, rodada 292): diz que, desligada, tirar do
  balcão não tira do delivery, e a vitrine tira o produto desabilitado no PDV. O painel do delivery agora diz
  isso no cartão.
- **Cancelar pelo caixa**: o banco aceita o caixa cancelando o pedido; a tela deixa com a gerência. Se o dono
  quiser que o caixa cancele, é uma linha na regra.
- **O desfecho "mudou em outro aparelho" no cancelamento por cima de um pedido entregue** continua barrado pelo
  gatilho do banco; a tela mostra a frase quando o pedido já não está na etapa que ela viu.
