# Central do delivery: o caixa confirma a entrega, a retirada é retirada, o fechamento tira a venda cancelada e o painel diz o que está no site

## 1. Escopo
Rodada 291. Cinco defeitos do QA de 24/12/2026 na frente do delivery (g3, g4, g7, g9 e g24), cada um com a
causa conferida no código antes da correção.

- **g4, uma regra só para quem vê e quem mexe no pedido.** Nova função pura
  `src/features/delivery/regras/acessoAoDelivery.js`, que segue o banco: ler o pedido
  (`delivery_pedidos_select_caixa_up`), mudar a etapa (`delivery_pedidos_update_caixa_up`) e registrar a venda
  da entrega (`registrar_venda_delivery`) aceitam caixa, gerente e admin. Com o módulo Delivery no plano:
  - caixa, gerente e admin veem a aba Pedidos e o aviso de pedido novo, aceitam, escolhem o entregador (desde o
    ajuste), mandam sair e confirmam a entrega;
  - cancelar fica com gerente e admin, na tela (o banco aceita o caixa pela API: pendência do dono, no Ajuste
    da revisão);
  - Cardápio, Complementos, Entregadores e Entrega e taxas seguem com a permissão de produtos; o Fechamento pede
    a permissão de produtos e um dos três cargos; abrir e fechar a loja pelo topo pede a gerência e a permissão
    de produtos (desde o ajuste);
  - o garçom não lê pedido do delivery, então não vê a lista nem botão que o banco recusa.
  Usam a regra: a rota `/app/delivery` (novo `RotaDoDelivery`, ligado em `src/app/rotas/estabelecimento.jsx`), a
  central do app (`ProvedorPedidosDelivery`), as abas e o botão do topo da `DeliveryView`, a `AbaPedidos` e o
  `CardPedido` e o `DeliveryModulo` do celular. O cartão Delivery do Mais (`apoio.jsx`) passou a `perm: "pdv"`,
  e o filtro de hoje (`MobilePage.jsx`) lê essa permissão, não a regra: `podeVerNoMais` é a regra inteira,
  pronta para o filtro usar na integração (rodada 293). Manuais do caixa e do delivery e `DELIVERY.md`
  atualizados.
- **g7, a retirada fala de retirada.** `statusLabel` e `rotuloAcao` recebem o tipo do pedido: na retirada, o
  botão do preparo é "Pronto para retirar", a coluna do computador e o chip do celular são "Pronto para
  retirar", o último passo é "Confirmar retirada" e o fim é "Retirado". `agruparPorStatus` abre a coluna
  "Pronto para retirar" logo depois de "Saiu para entrega", com chave própria. O WhatsApp dessa etapa é a nova
  `mensagemPedidoProntoParaRetirar` (pronto para retirar, "Retire em" com o endereço da loja, "Pagamento na
  retirada", "Separamos troco para"). Os avisos de sucesso das duas telas usam os mesmos nomes.
- **g3, o Fechamento tira a venda cancelada no caixa.** Nova `listarVendasCanceladasDoDelivery` (só
  `vendas` canceladas dos pedidos entregues que o Fechamento leu, pelos ids, em lotes de até 100 e em ordem,
  desde o ajuste; campos explícitos). `fecharDelivery(pedidos, vendasCanceladas)`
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
  - Cancelar continua com a gerência, como o computador já fazia; o banco aceita o caixa, e restringir na tela
    não mostra botão que o banco recusa (se a regra deve valer pela API, é decisão do dono). Escolher o
    entregador passou, no ajuste, a ser de quem manda sair (caixa, gerente e admin), porque o banco aceita e
    sem isso a corrida ficava sem entregador.
  - O Fechamento pede a configuração (permissão de produtos) e um cargo que o banco deixa ler pedidos e vendas,
    para não mostrar tudo zerado a quem não lê.
  - No Mais do celular, o cartão Delivery passou a `perm: "pdv"`, que o filtro de hoje entende e que bate com a
    regra nos cargos de fábrica; `podeVerNoMais` é a regra inteira, pronta para o filtro usar. Até a
    integração, o garçom com a permissão de caixa ligada vê o cartão (que abre só o aviso de quem cuida) e o
    gerente ou administrador com a permissão de caixa desligada não vê.
  - A vitrine lida do banco manda sobre o motivo calculado no app: na vitrine é no ar, fora dela é fora.

## 4. Arquivos afetados
- Regras puras: `src/features/delivery/regras/acessoAoDelivery.js` (novo), `regras/noSiteDoDelivery.js` (novo),
  `regras/fechamentoDelivery.js`.
- Dados: `src/features/delivery/dados/deliveryPedidos.js` (rótulos da retirada, coluna própria, mensagem da
  retirada, registro legível e troca condicional, `listarVendasCanceladasDoDelivery`, `quemOpera`,
  `fraseDaTrocaDeEtapa`, `mensagemFalhaNaTroca`; `comandasDoSalao` intacta), `dados/vitrineDoDelivery.js`
  (novo), `dados/combosDelivery.js` (composição no select).
- Hooks: `src/features/delivery/hooks/useVitrineDoDelivery.js` (novo; no ajuste, diz quando está relendo),
  `hooks/useAvancarPedidoDelivery.js`.
- Telas do computador: `src/features/delivery/desktop/RotaDoDelivery.jsx` (novo), `DeliveryView.jsx`,
  `DeliveryView.css`, `AbaPedidos.jsx`, `CardPedido.jsx`, `AbaFechamento.jsx`, `AbaCardapio.jsx`,
  `CardProduto.jsx`, `SecaoCombosDelivery.jsx`, `CardComboDelivery.jsx`; no ajuste, `AbaEntrega.jsx` (avisa
  quando gravou, para o painel reler a vitrine).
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
1. A regra única dá ao caixa a aba Pedidos, avançar, escolher o entregador e o aviso, e não dá cancelar, a
   configuração, abrir e fechar a loja nem cadastrar entregador; gerente e admin fazem tudo; o garçom não vê
   pedido, nem com a permissão de produtos; sem o módulo ninguém abre. Prova: `acessoAoDelivery.test.js`.
2. Os cargos da regra são os das migrations que o banco aplica (leitura, escrita e venda). Prova: "os cargos
   são os do banco" em `acessoAoDelivery.test.js`, que lê as três migrations.
3. A rota `/app/delivery` deixa o caixa entrar sem a permissão de produtos, manda o garçom sem ela para a tela
   dele e mostra o convite do plano sem o módulo; a rota do estabelecimento usa `RotaDoDelivery`. Prova:
   `RotaDoDelivery.test.jsx`.
4. A central do app liga para o caixa (ouve o pedido novo na Frente de Caixa) e não liga para o garçom com
   produtos. Prova: os dois casos novos em `ProvedorPedidosDelivery.test.jsx`.
5. No computador, o caixa vê só a aba Pedidos, aceita o pedido novo, escolhe o entregador e confirma a entrega,
   e não vê cancelar; o gerente vê as seis abas e cancela; o garçom com produtos abre só a configuração.
   Prova: `DeliveryView.acesso.test.jsx`.
6. No celular, o caixa confirma a entrega e não vê Cancelar; o gerente vê os dois; o garçom não vê botão
   nenhum e é avisado de quem cuida; o cartão Delivery do Mais aparece para caixa, gerente e admin de fábrica
   e não para o garçom de fábrica. Prova: `DeliveryModulo.acesso.test.jsx` e `apoio.delivery.test.js` (que
   prova com uma cópia do filtro de `MobilePage.jsx`, `permissions[m.perm]`; o filtro de verdade ainda não chama
   `podeVerNoMais`, ver Resíduos).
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
13. A leitura das vendas canceladas pede só as canceladas dos pedidos entregues lidos (critério 20), com campos
    explícitos, e a falha não vira "nada cancelado"; na tela, a seção "Venda cancelada no caixa" aparece só
    quando há, e a falha mostra o erro com Tentar de novo. Prova: `vendasCanceladasDoDelivery.test.js` e
    `AbaFechamento.vendaCancelada.test.jsx`.
14. O painel lê a vitrine pela `cardapio_publico` com o slug da loja, e a loja sem configuração é vitrine
    vazia, marcada como loja sem configuração (critério 23). Prova: `vitrineDoDelivery.test.js`.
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
  cancelar, sem abrir e fechar a loja e sem cadastrar entregador (o banco só aceita a gerência nas duas
  gravações).
- Gerente ou administrador com a permissão de produtos desligada na matriz: vê e toca os pedidos, sem as abas
  de configuração e sem o botão Abrir/Fechar delivery nem o selo do automático (segurança S-1).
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
- Loja que nunca salvou o delivery: a vitrine vem NULL e o painel diz o que põe o cardápio no ar (critério 23).
- Leitura da vitrine em voo (na abertura e depois de cada mudança): o cabeçalho diz "Conferindo o cardápio
  online…" e o item fora da vitrine anterior sem motivo pelo cadastro fica sem o aviso geral (critério 22).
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
   regra (`acessoAoDelivery(...).abrirTela` em `useSidebar.js`), para o caixa achar a tela pelo menu. Os dois
   arquivos são da rodada 293. Até lá, o g4 não fecha no computador pelo menu: o caixa chega à tela pelo aviso
   de pedido novo ou pelo endereço, e o passo "Abrir a tela" do manual do delivery (menu lateral) só vale para
   ele depois da troca.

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
- **Cancelar pelo caixa (pendência do dono)**: ver o ponto 3 do Ajuste da revisão.
- **O Fechamento lê todos os pedidos do delivery** (`listarPedidosDelivery` sem recorte, de antes desta
  rodada), e o teto de linhas do PostgREST também vale para essa leitura: numa loja com mais de 1000 pedidos,
  o Fechamento de um período antigo não tem os pedidos mais velhos. As vendas canceladas seguem os pedidos
  lidos, então não somam errado o que foi lido.
- **O desfecho "mudou em outro aparelho" no cancelamento por cima de um pedido entregue** continua barrado pelo
  gatilho do banco; a tela mostra a frase quando o pedido já não está na etapa que ela viu.

## Ajuste da revisão (rodada 291)
Dez pontos: oito menores da revisão adversarial e dois baixos confirmados pela segurança (S-1 e A-1). Cada um
foi conferido no código antes de mexer. Pela orientação do integrador, os pontos 1 e 2 ficam para a
integração e o ponto 3 é pendência do dono; os outros sete foram corrigidos, cada um com teste visto falhando
antes pelo motivo certo.

### O que foi feito, ponto a ponto
1. **Menu lateral sem Delivery para o caixa** (`src/app/hooks/useSidebar.js:179`, `perm: "produtos"`):
   confirmado, e fora deste ajuste. O arquivo é da rodada 293; o integrador liga o item à regra
   (`acessoAoDelivery(...).abrirTela`) depois. Até lá o g4 não fecha no computador pelo menu, e o passo "Abrir
   a tela" do manual do delivery só vale para o caixa depois da troca (Ordem de publicação, item 3).
2. **Cartão Delivery do Mais fora da regra** (`src/pages/MobilePage.jsx:227` lê `permissions[m.perm]`;
   `podeVerNoMais` só é chamada no teste): confirmado, e fora deste ajuste (rodada 293). As frases da seção 1,
   da seção 3 e do critério 6 deste spec foram corrigidas para dizer que hoje o cartão segue `perm: "pdv"`.
3. **Cancelar fica com a gerência só na tela**: confirmado no código (a policy
   `delivery_pedidos_update_caixa_up` aceita o caixa, e o gatilho `delivery_status_transicao_check` só barra
   cancelar pedido com venda valendo); a revisão provou no Postgres local, com o JWT de caixa, `UPDATE 1` em
   `status = 'cancelado'` de um pedido `recebido`. **Pendência do dono**, sem mudar o banco: ou fica como está
   (a tela não mostra o X ao caixa, e o prejuízo é baixo porque o pedido com venda não se cancela), ou entra
   uma recusa ao caixa no `cancelado` dentro de `delivery_status_transicao_check` (migration reservada, com
   cenário de banco). O `DELIVERY.md` agora diz que a restrição é de tela e que o banco aceita o caixa.
4. **Vendas canceladas sem recorte**: confirmado (`listarVendasCanceladasDoDelivery` lia toda venda cancelada
   do delivery desde sempre, sem ordem, e o teto de 1000 linhas do PostgREST cortaria a lista em ordem
   qualquer). Agora recebe os ids dos pedidos entregues que o Fechamento leu e pergunta só por eles
   (`.in("delivery_pedido_id", ids)`), em lotes de até 100 e com `.order("delivery_pedido_id")`; a venda do
   pedido é única (UNIQUE em `vendas.delivery_pedido_id`, 20261210), então cada lote devolve no máximo 100
   linhas. Sem pedido entregue, não pergunta. A `AbaFechamento` lê os pedidos e depois as vendas desses
   pedidos. Escolha: os ids de todos os entregues lidos, e não só os do período, porque o período muda na
   tela sem nova leitura (as datas refiltram o que já foi lido) e com os ids do período a troca de data
   voltaria a somar a venda cancelada até tocar em Atualizar.
5. **Aviso falso enquanto a vitrine é relida**: confirmado (ligar a chave recarrega as linhas, o cartão era
   desenhado com a vitrine de antes da gravação e caía no aviso geral). `useVitrineDoDelivery` agora diz quando
   há leitura em voo (`lendo`, e a vitrine leva `relendo`), marcando na hora da chamada; `situacaoNoSite`, com
   a vitrine relendo, não dá o aviso geral ao item fora dela sem motivo pelo cadastro (o motivo pelo cadastro
   de agora continua aparecendo, e o que estava na vitrine continua no ar até a resposta); o cabeçalho diz
   "Conferindo o cardápio online…" enquanto relê. A releitura disparada pela mudança de linhas ou do catálogo
   roda em `useLayoutEffect`, para o quadro com a chave nova e a vitrine velha não ser pintado. No combo, a
   chave aplica e pede a releitura no mesmo instante, e as duas mudanças saem juntas.
6. **Escolher o entregador**: confirmado que o banco aceita o caixa (`delivery_pedido_so_operacao`, 20270207,
   deixa mudar `entregador_id` e `valor_entregador`; `delivery_entregadores` é legível por qualquer
   autenticado do estabelecimento). Pela orientação do integrador, `atribuirEntregador` passou a valer para
   caixa, gerente e admin: o caixa que manda sair escolhe quem leva e ajusta o valor da corrida. Sem
   entregador cadastrado, o caixa lê "Nenhum entregador cadastrado. Peça a um gerente para cadastrar.", em vez
   de ser mandado à aba Entregadores, que ele não tem (a regra ganhou `cadastrarEntregadores`, gerência com a
   permissão de produtos, que é quem o banco e a aba deixam cadastrar). Regra, testes, manuais do caixa e do
   delivery e `DELIVERY.md` atualizados.
7. **Coluna "cozinha (permissão)" com ✓ em ver pedidos**: confirmado (o garçom tem a permissão de cozinha de
   fábrica, e o banco só deixa caixa, gerente e admin lerem `delivery_pedidos`). A célula agora diz que a
   cozinha não lê o pedido do delivery e vê só o espelho dele na produção.
8. **Plural sem concordância**: confirmado. No plural, "Estes pedidos foram entregues, mas as vendas foram
   canceladas no caixa."; no singular, como era.
9. **S-1, gerência sem a permissão de produtos abria e fechava a loja**: confirmado (o botão do topo, a guarda
   de `alternarAberto` e o selo do automático olhavam só `ehGerencia`). A regra ganhou `abrirFecharLoja`
   (`configurar && gerência`), e a `DeliveryView` usa ela no bloco do cabeçalho e na guarda de
   `alternarAberto`. A reconciliação do horário automático segue com a gerência, como a segurança sugeriu: só
   cumpre o horário que o dono já configurou.
10. **A-1, loja que nunca salvou o delivery com o motivo errado**: confirmado (a `cardapio_publico` devolve
    NULL sem linha em `config_delivery`, 20270307:142, e `idsDaVitrine(null)` virava vitrine vazia, que caía no
    aviso de cadastro e cozinha). `idsDaVitrine(null)` agora marca `semConfig`; com ela, o cartão ligado diz
    "Fora do site: o cardápio online ainda não está no ar. Toque em Abrir delivery ou preencha a aba Entrega e
    taxas.", e o cabeçalho, no lugar de "0 itens no cardápio online", diz "O cardápio online ainda não está no
    ar: toque em Abrir delivery ou preencha a aba Entrega e taxas." para quem abre a loja, e "...: peça a um
    gerente para abrir o delivery." para os demais (o banco só aceita a gerência gravando a configuração).
    Tocar em Abrir delivery ou gravar qualquer campo da aba Entrega e taxas (que ganhou o aviso `onSalvou`)
    relê a vitrine, e o aviso sai. O manual do delivery ganhou o passo.

### Critérios de aceite do ajuste
18. O caixa escolhe o entregador e o valor da corrida; sem entregador cadastrado, não é mandado a uma aba que
    não tem; a gerência continua mandada à aba Entregadores; o banco aceita o caixa no entregador e só a
    gerência no cadastro. Prova: `acessoAoDelivery.test.js` ("o caixa vê a aba Pedidos...", "o banco deixa o
    caixa escolher o entregador...") e `DeliveryView.acesso.test.jsx` ("o caixa escolhe o entregador...", "sem
    entregador cadastrado, o caixa...", "a gerência sem entregador cadastrado...").
19. Gerente ou administrador sem a permissão de produtos vê e toca os pedidos, sem o botão Abrir/Fechar
    delivery e sem o selo do automático; a gerência com a permissão segue com o botão; caixa e garçom com a
    permissão de produtos não abrem nem fecham a loja. Prova: `acessoAoDelivery.test.js` ("gerente ou
    administrador sem a permissão de produtos...") e `DeliveryView.acesso.test.jsx` (os três casos de S-1).
20. As vendas canceladas são lidas pelos ids dos pedidos entregues lidos, em lotes de até 100 e em ordem; sem
    pedido entregue não há leitura; a falha de um lote é erro. Prova: `vendasCanceladasDoDelivery.test.js` e
    o caso "pede as vendas canceladas só dos pedidos entregues lidos" de `AbaFechamento.vendaCancelada.test.jsx`.
21. A frase de "Venda cancelada no caixa" concorda no singular e no plural. Prova: os dois casos de frase em
    `AbaFechamento.vendaCancelada.test.jsx`.
22. Ao ligar um produto ou um combo, enquanto a vitrine é relida, o cartão não mostra o aviso geral e o
    cabeçalho diz "Conferindo o cardápio online…"; o motivo pelo cadastro continua valendo; se a releitura
    confirma que o item ficou fora, aí o aviso aparece. Prova: "relendo depois de uma mudança..." em
    `noSiteDoDelivery.test.js` e os três casos de releitura em `DeliveryView.noSite.test.jsx`.
23. A loja que nunca salvou o delivery tem a vitrine marcada como sem configuração; o cabeçalho e os cartões
    dizem o que põe o cardápio no ar, sem mandar conferir o cadastro e a cozinha; quem não abre a loja é
    mandado à gerência; Abrir delivery e gravar a aba Entrega e taxas releem a vitrine. Prova:
    `vitrineDoDelivery.test.js`, os casos de loja sem configuração em `noSiteDoDelivery.test.js` e os quatro
    casos de loja sem configuração em `DeliveryView.noSite.test.jsx`.
24. O `DELIVERY.md` diz que a cozinha não lê o pedido do delivery, que escolher o entregador é do caixa, da
    gerência e do admin, que cancelar com a gerência é regra da tela (o banco aceita o caixa, pendência do
    dono) e que abrir e fechar a loja pede a gerência e a permissão de produtos. Prova: tabela de Permissões e
    seção da rodada 291 do `DELIVERY.md` (documento, conferido na leitura).
25. Os manuais citam só nomes que existem nas telas, sem travessão nem emoji, e a suíte inteira, o lint e o
    build passam. Prova: `manuaisRotulosGuard.test.js`, `travessaoGuard.test.js`, `emojiGuard.test.js`,
    `npm test`, `npm run lint` e `npm run build`.

### Por que a tela continua intuitiva
O caixa que manda o pedido sair escolhe o entregador no mesmo cartão, sem chamar ninguém. A loja que ainda não
está no ar diz, no alto da tela e em cada cartão, o próximo passo (e a quem pedir, para quem não pode dar), em
vez de mandar conferir o que está certo. Enquanto o sistema confere o site depois de uma mudança, o alto da
tela diz isso, e nenhum cartão afirma por alguns instantes que o item recém ligado ficou fora.

### Resultado do ajuste (2026-12-24)
Critérios 18 a 25 em sim; os critérios 1, 5, 6, 13 e 14 foram reescritos para o que o ajuste mudou e seguem em
sim. Testes novos: 24 (18 vistos falhando antes da correção pelo motivo certo e 6 que guardam o que já
estava certo: o banco aceitar o caixa no entregador, a gerência mandada à aba Entregadores e com o botão do
topo, a conta zero da loja sem configuração, o aviso quando a releitura confirma que o item ficou fora e a
frase no singular), e 9 casos existentes ajustados ao comportamento novo (o caixa e a gerência na regra, o
caixa que não cancela, a vitrine NULL e a leitura das vendas canceladas). Os que falharam antes: a regra sem
`abrirFecharLoja` e `cadastrarEntregadores` e com o caixa sem entregador; o caixa sem o seletor de
entregador e mandado à aba Entregadores; a gerência sem a permissão de produtos com o botão Fechar delivery e
o selo do automático; a vitrine NULL sem `semConfig` e o cartão com o aviso de cadastro e cozinha; o cartão
recém ligado com "Fora do site agora" durante a releitura; a vitrine que não era relida depois de Abrir
delivery nem de gravar a aba Entrega e taxas; a leitura das vendas canceladas sem `.in` nem `.order`; e a
frase do plural. `npm run lint` sem erro; `npm run build` limpo; `npm test` 710 arquivos e 11428 testes,
verde. Sem migration e sem cenário de banco.

## Ajuste da integração (2026-12-24)
Três pontos menores da revisão do ajuste, corrigidos na branch de integração, cada um com o teste visto
falhando antes:
- **O caixa trocava o entregador e o valor da corrida também no pedido entregue e na corrida já paga**, o
  que mexe no pagamento do entregador. A regra ganhou `ajustarCorridaEncerrada` (gerência) e
  `mudarEntregadorDoPedido(acesso, pedido)`: o caixa troca enquanto o pedido anda; no entregue, ou com
  `entregador_pago_em` preenchido, só a gerência; no cancelado, ninguém. O cartão usa a regra e mostra ao
  caixa quem levou e quanto. Testes: `acessoAoDelivery.test.js` ("mudarEntregadorDoPedido...") e
  `CardPedido.entregador.test.jsx`. O banco continua aceitando o caixa mudando a corrida pela API, como
  antes desta rodada (pendência do dono, junto com o cancelamento).
- **Os cartões mandavam tocar em Abrir delivery** quem não tem o botão. O aviso do cartão diz só o que
  acontece ("Fora do site: o cardápio online ainda não está no ar."); o que fazer fica no cabeçalho, que já
  separa quem abre a loja de quem pede ao gerente (`DeliveryView.noSite.test.jsx`).
- **O manual mandava escolher o entregador no celular**, que não tem o seletor. O manual do caixa e o do
  delivery dizem que a escolha é no computador e que, depois de entregue ou paga, a corrida é da gerência.
