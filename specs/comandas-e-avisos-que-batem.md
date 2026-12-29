# Rodada 299: comandas e avisos que batem

## 1. Escopo
Três achados do reteste do QA de 24/12/2026, feito no espelho local com a versão integrada (branch
`integracao-qa-2412`, commit 753833a3), todos confirmados por um segundo agente. O que muda:

- **Celular, o número da aba Comandas sem o delivery (frente delivery, novo-2, importante).** No `/palm`, como
  caixa-delivery, com dois pedidos do delivery em "Novo pedido" (os dois têm espelho em `pending`), a aba
  Comandas da barra de baixo mostrava o número 2, enquanto a própria tela Comandas dizia "0 em uso" e listava
  todas vazias. A busca "261224" na grade trazia os dois espelhos como comanda "Em andamento" de R$ 37,00, e o
  Radar do Painel sugeria oferecer bebida ao pedido do delivery. A causa era `useMobilePage.js`, que montava a
  lista de comandas abertas com `pending.filter(status !== "closed")`, sem a regra `comandasDoSalao` que o
  computador usa desde a rodada 293 (g5). Agora o celular usa a mesma regra, e o espelho não conta no número da
  aba, na busca da grade nem no Painel do garçom (DELIVERY.md, "Onde a venda do delivery é registrada").
- **Comandas fechadas, o item cancelado não é consumo (frente relatórios, novo-2, importante).** No menu
  lateral do computador, a venda com um item cancelado antes de fechar a conta (Batata Frita R$ 15 e Suco de
  Laranja R$ 9 cancelado, total R$ 15) aparecia como "2 itens" e, no detalhe, em "Itens consumidos", com o Suco
  por R$ 9,00. Os itens somavam R$ 24 contra o total de R$ 15, e nada dizia que o Suco foi cancelado. Agora a
  lista conta como o Relatório (`quantidadeVendida`) e diz quantos foram cancelados ("1 item, 1 cancelado");
  no detalhe, "Itens consumidos" traz só o que foi cobrado, e o cancelado aparece à parte, em "Itens
  cancelados", com "Não cobrado", o motivo e quem autorizou.
- **O indicador de rede não cobre o aviso do pedido guardado (frente caixa, novo-1, menor).** No computador sem
  internet (1440x900), o indicador "Sem internet, há pedidos guardados para enviar" (fixo embaixo, no centro, a
  12 px do fundo, z-index 9500) ficava por cima da última linha do aviso fixo do pedido guardado (a 24 px do
  fundo, z-index 300), e "Continue no sistema até lá." saía cortado: aviso de 560x92 em (440,785), indicador de
  377x37 em (532,851), 25 px sobrepostos. Agora o indicador publica quanto do fundo da tela ele ocupa, e os
  avisos fixos sobem para cima dele.

## 2. Fora de escopo
- O espelho em si: ele continua sendo criado e apagado pelo delivery (`src/features/delivery/**`, fora do
  território), como antes. Esta rodada só muda o que o celular conta e mostra como comanda.
- O Relatório (coluna Itens do Resumido, planilha e PDF, frente relatórios, novo-1): é da rodada 298, em
  `src/features/relatorios/**`. Esta rodada só importa `quantidadeVendida`, sem editar.
- O manual do celular (`src/features/manuais/conteudo/celular.js`) não estava no território: a linha sobre o
  número da aba entrou no manual do caixa, no "Antes de fechar". A frase do "Ver as comandas" entrou no ajuste
  (seção "Ajuste da revisão").
- O indicador estreito no celular (quebra em três linhas numa tela de 390 px, porque `left: 50%` limita a
  largura dele a meia tela) e o indicador por cima da barra de baixo do `/palm`: são de antes, não escondem
  texto do aviso, e ficam como resíduo.
- Sem migration e sem cenário de banco: nada muda no banco.
- Backlog, notas de atualização e histórico do loop ficam com a integração.

## 3. Origem e decisões
- Rodada 299. Evidências em `reteste2.json` (frentes "delivery" novo-2, "relatorios" novo-2 e "caixa" novo-1,
  `resultado.novos_achados` e `confirmacao.itens`) e os prints das pastas `qa/*-reteste2/` do QA. Modelos de
  spec: `specs/caixa-sem-aviso-falso.md` (rodada 293) e os das rodadas 207 a 212.
- **Item 1, a regra é a do computador.** `abertas = comandasDoSalao(pending).filter(status !== "closed")` no
  `useMobilePage`, igual ao `usePdv` e ao `useSidebar`. Como a mesma lista monta o `mapa` (número da comanda
  para a comanda), a busca da grade, a grade, o Painel do garçom, as contas pedidas e a folha da comanda, uma
  linha só tira o espelho de tudo. Conferido que nada que o garçom ou o caixa precisa ver some: o garçom não lê
  o pedido do delivery (DELIVERY.md, permissões); o caixa acompanha os pedidos no "Mais", "Delivery", que lê
  `delivery_pedidos` e não `pending`; a cozinha do celular tem a própria leitura (`modulos/cozinha`, pela
  camada `features/cozinha/dados`) e continua vendo o pedido do delivery; o PDV rápido do celular
  (`usePdvCelular`) vende no balcão, sem comanda, e não usa essa lista; o total do garçom no Painel nunca contou o
  espelho (ele casa por `garcom` ou `created_by`, e o espelho tem `created_by = "delivery"` e nenhum garçom). O
  que sai da tela é o que não devia estar lá: o número falso na aba, o espelho na busca como comanda "Em
  andamento" que o caixa podia abrir e acrescentar itens, e o card do Radar sugerindo bebida ao pedido de
  entrega. A checagem `!ehComandaDeDelivery` que a folha já fazia antes de oferecer "Pedir a conta" fica como
  está: agora não chega a ser usada, mas não custa nada e protege quem montar a folha por outro caminho.
- **Item 2, à parte e depois do Total.** O QA deixou duas saídas: o cancelado marcado na lista de consumidos,
  sem valor, ou fora dela. Decidido por uma terceira, que junta o melhor das duas: "Itens consumidos" fica só
  com o que foi cobrado, e o cancelado aparece numa parte própria, "Itens cancelados", logo depois do Total, com
  "Não cobrado" no lugar do valor, o motivo e quem autorizou. Por quê, pensando em quem confere uma reclamação
  de cliente ("cancelei o suco e cobraram"):
  - o título "Itens consumidos" continua dizendo a verdade, e a soma do que está nele bate com o Total, que
    fica logo abaixo (era a conta que não fechava, R$ 24 contra R$ 15);
  - o cancelado não some: quem confere vê que o Suco foi pedido, que foi cancelado antes de fechar, por quê e
    quem autorizou, que é a resposta da reclamação. Tirar o item da janela esconderia justamente isso;
  - "Não cobrado" no lugar do preço diz o que importa sem fazer conta. O preço riscado ainda leria como valor
    para quem olha de passagem;
  - o motivo e o "Autorizado por" usam as mesmas palavras do carrinho da Frente de Caixa, onde a pessoa viu o
    item ser cancelado ("Motivo: ..." e "Autorizado por ..."), na letra menor da observação do item
    (`sidebar__item-obs`), para o nome do item continuar sendo o que se lê primeiro;
  - na lista, "1 item, 1 cancelado" ajuda a achar a venda da reclamação sem abrir uma por uma, e o "1 item"
    bate com a coluna Itens do Relatório (a mesma `quantidadeVendida`).
  A venda sem item cancelado fica como era, sem a parte dos cancelados. As regras novas são
  `itensCancelados` e `quantidadeCancelada`, em `src/features/comandas/regras/comandaItens.js` (só
  acrescentadas, ninguém que já usava o arquivo muda).
- **Item 3, o indicador diz quanto ocupa, e o aviso sobe.** Os dois continuam embaixo, no centro (o lugar de
  cada um não muda para quem já conhece), e o aviso fica logo acima do indicador, como o aviso da impressora
  (`AvisoImpressaoPonte.css`, `bottom: 64px`, "acima do indicador de rede, sem cobri-lo"). Um número fixo como
  o dele não serve aqui: o indicador quebra em mais linhas numa tela estreita (71 px de altura em 390x844, 88 px
  em 360x640) e o aviso ficaria coberto de novo. Por isso o `IndicadorRede`, enquanto está na tela, mede a
  própria altura mais a distância do fundo (lida do CSS, `bottom: 12px`) e publica o resultado na variável
  `--indicador-rede-ocupa` da página (o `style` do `<html>`), com um `ResizeObserver` para quando a frase quebra
  ou a fonte chega. O `.notification-fixos` usa `bottom: max(24px, calc(var(--indicador-rede-ocupa, 0px) +
  8px))`: sem o indicador, a variável não existe e o aviso fica nos 24 px de sempre. Quando o indicador some (a
  internet voltou e a fila esvaziou, ou ninguém no sistema), a variável sai. Não mexe em z-index: o aviso
  continua atrás das janelas (9000) e o indicador por cima delas, como antes, e nenhum dos dois precisa mais
  ficar por cima do outro. Não mexe no `DesktopLayout` nem no `CoordenacaoDaCarga` (fora do território).
- **Vistos falhando antes da correção, pelo motivo certo.** Para cada item, a versão desta rodada do arquivo de
  produção foi copiada para fora do repositório, a da base 753833a3 foi posta no lugar com `git show`, os
  testes rodaram e a cópia voltou (sem `git stash`).
  - Item 1, com o `useMobilePage.js` da base: 4 dos 6 testes de `MobilePage.espelhoDelivery.test.jsx` falham,
    com "expected '2' to be null" (o número da aba só com os espelhos, o 2 do QA), "expected '3' to be '1'" (um
    do salão e dois espelhos), o espelho achado pela busca "261224" ("expected <span> to be null") e, no
    Radar, "expected [ <span>, <span> ] to have a length of +0 but got 2". O teste novo de
    `MobilePage.contaPedida.test.jsx` falha com "expected document not to contain element, found <button>"
    (o espelho de número 7 aparecia na busca e abria folha). A busca da comanda do salão e o total do garçom
    são os controles e passam antes e depois.
  - Item 2, com o `ModalComandasFechadas.jsx` e o `comandaItens.js` da base: 6 dos 7 testes da janela falham.
    A lista do QA recebe "Comanda 12Caio Caixa · 2 itens · 24/12, 16:06R$ 15,00" no lugar de "1 item, 1
    cancelado"; a de quantidade, "5 itens"; a toda cancelada, "1 item"; o detalhe acha "R$ 9,00" na janela
    (o Suco em Itens consumidos) e não acha "Itens cancelados". O da venda sem cancelado falha só por não
    achar a parte "Itens consumidos" com nome (antes ela não era uma região). O de "Nenhum item registrado." é
    o controle. Os 4 testes das regras novas falham com "itensCancelados is not a function" e
    "quantidadeCancelada is not a function".
  - Item 3, com o `IndicadorRede.jsx` e o `Notification.css` da base: 6 dos 8 testes de
    `IndicadorRede.lugar.test.jsx` falham, com "expected '' to be '49px'" e "expected '' to be '70px'" (a
    variável não existia), "expected '24px' to contain 'var(--indicador-rede-ocupa'" e "expected '24px' to
    match /^max\(24px,/". O "online e sem nada a enviar, não publica nada" e o do indicador preso embaixo são
    os controles. No navegador, a mesma troca dá 18 das 27 medidas com sobreposição (seção "Como o item 3 foi
    conferido no navegador").

## 4. Arquivos afetados
- `src/pages/mobile/hooks/useMobilePage.js` (item 1: `comandasDoSalao` na lista de abertas)
- `src/components/desktop/sidebar/ModalComandasFechadas.jsx` e `.css` (item 2: a contagem, "Itens consumidos"
  só com o cobrado e a parte "Itens cancelados")
- `src/features/comandas/regras/comandaItens.js` (item 2: `itensCancelados` e `quantidadeCancelada`, novas)
- `src/components/shared/IndicadorRede.jsx` (item 3: publica `--indicador-rede-ocupa`)
- `src/components/shared/Notification.css` (item 3: o fundo dos avisos fixos)
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md` (seção "Comandas e avisos que batem (rodada 299)")
- `src/features/manuais/conteudo/caixa.js` ("Antes de fechar" e "O caixa sem internet") e `vendas.js`
  ("Cancelar uma venda já paga")
- Testes novos: `src/pages/MobilePage.espelhoDelivery.test.jsx`,
  `src/components/desktop/sidebar/ModalComandasFechadas.test.jsx`,
  `src/components/shared/IndicadorRede.lugar.test.jsx`, e dois blocos novos em
  `src/features/comandas/regras/comandaItens.test.js`.
- Teste mudado: `src/pages/MobilePage.contaPedida.test.jsx`. O caso "comanda do delivery" saiu do
  `it.each` de "não tem conta para pedir", que abria a folha do espelho, e virou um teste próprio: o espelho
  nem aparece na busca, não abre folha e não tem conta para pedir.
- Lido, sem editar: `src/features/relatorios/regras/relatorio.js` (`quantidadeVendida`) e
  `src/features/delivery/dados/deliveryPedidos.js` (`comandasDoSalao`).

## 5. Critérios de aceite
1. No celular, só com dois espelhos do delivery em `pending`, a aba Comandas fica sem número e a tela diz "0 em
   uso". Prova: `MobilePage.espelhoDelivery.test.jsx`, "só com os dois espelhos, a aba Comandas fica sem
   número".
2. Com uma comanda do salão e os dois espelhos, a aba mostra 1 e a tela diz "1 em uso". Prova: o mesmo arquivo,
   "com uma comanda do salão e os dois espelhos, a aba mostra 1".
3. A busca da grade não traz o espelho ("261224"), e a tela continua em "0 em uso". Prova: o mesmo arquivo, "a
   busca da grade não traz o espelho como comanda em andamento".
4. A busca continua achando a comanda do salão pelo número. Prova: o mesmo arquivo, "a busca continua achando a
   comanda do salão pelo número".
5. O Radar do Painel não sugere nada ao pedido do delivery e continua sugerindo à comanda do salão com o mesmo
   item. Prova: o mesmo arquivo, "o Radar do Painel não sugere oferecer bebida ao pedido do delivery".
6. O total do garçom no Painel continua com a comanda dele (R$ 15,00, 1 comanda). Prova: o mesmo arquivo, "o
   garçom continua vendo o total do que ele lançou no salão".
7. Em Comandas fechadas, a venda do QA (Batata R$ 15, Suco R$ 9 cancelado, total R$ 15) diz "1 item, 1
   cancelado", e não "2 itens". Prova: `ModalComandasFechadas.test.jsx`, "na lista, a venda com o Suco cancelado
   diz 1 item e que 1 foi cancelado".
8. No detalhe, "Itens consumidos" traz só a Batata, R$ 15,00, sem o Suco. Prova: o mesmo arquivo, "no detalhe,
   Itens consumidos traz só a Batata".
9. O Suco aparece em "Itens cancelados", com "Não cobrado", "Motivo: cliente desistiu" e "Autorizado por Ana
   Admin", e nenhum "R$ 9,00" na janela. Prova: o mesmo arquivo, "o Suco aparece em Itens cancelados".
10. A venda sem item cancelado fica como era: "2 itens", sem a parte dos cancelados, com o Suco consumido por R$
    9,00. Prova: o mesmo arquivo, "venda sem cancelado".
11. A quantidade conta dos dois lados ("2 itens, 3 cancelados", e "× 3" no cancelado). Prova: o mesmo arquivo,
    "a quantidade do item conta na lista".
12. Com tudo cancelado, "Itens consumidos" diz "Nenhum item cobrado nesta venda." e a lista diz "0 itens, 1
    cancelado"; sem item nenhum, continua "Nenhum item registrado.". Prova: o mesmo arquivo, os dois últimos
    testes.
13. `itensCancelados` fica só com os cancelados, na ordem, e aguenta lista ausente ou com buraco;
    `quantidadeCancelada` soma a quantidade deles. Prova: `comandaItens.test.js`, os blocos "itensCancelados" e
    "quantidadeCancelada".
14. Com o indicador na tela, ele publica `--indicador-rede-ocupa` com a distância do fundo mais a altura (49 px
    em uma linha, 70 px em duas, na medida falsa), e tira a variável quando some ou sai da tela. Prova:
    `IndicadorRede.lugar.test.jsx`, os cinco testes do primeiro bloco.
15. O fundo dos avisos fixos é `max(24px, calc(var(--indicador-rede-ocupa, 0px) + 8px))`, e o indicador continua
    preso a 12 px do fundo, sem receber toque. Prova: o mesmo arquivo, o segundo bloco.
16. No navegador, com os componentes e o CSS de verdade, o aviso do pedido guardado e o indicador não se cobrem
    em nenhuma das 9 telas (6 de computador, de 800x600 a 1920x1080, e 3 de celular), com um ou dois avisos, e
    o "Entendi" recebe o toque e dispensa o aviso; sem o indicador, o aviso fica a 24 px do fundo. Prova: a
    conferência com Playwright da seção "Como o item 3 foi conferido no navegador" (27 de 27 depois, 9 de 27
    antes).

## 6. Edge cases
- **Item 1, o espelho fechado:** já não contava (`status !== "closed"`) e continua não contando.
- **Item 1, o nome do espelho digitado à mão no Lançar pedido** (por exemplo "Delivery 261224-026", pelo teclado
  ABC): o `mapa` não tem mais o espelho, e o lançamento segue o caminho da comanda que o celular ainda não viu
  (`buscarComandaAbertaPorNumero`), como antes da rodada para toda comanda de outro aparelho. Ninguém chega a
  esse nome pela grade ou pela busca; fica como resíduo.
- **Item 1, a folha aberta quando a lista muda:** o espelho não abre mais folha no celular. A regra de fechar a
  folha da comanda que saiu da lista conta só as do salão, e uma comanda do salão que fecha com espelhos na
  lista fecha a folha com o aviso, como antes. A guarda da rodada 236 (a releitura que volta vazia, com o
  login vencido, não fecha a folha quando havia mais de uma comanda) também passa a contar só as do salão:
  com uma comanda do salão e dois espelhos, ela se comporta como com uma comanda do salão sozinha, que é o caso
  que a rodada 236 já decidiu.
- **Item 2, venda antiga sem `cancelado` nos itens:** nenhum item é cancelado, e a janela fica como era.
- **Item 2, cancelado sem motivo ou sem quem autorizou** (venda antiga): a linha mostra só o nome e "Não
  cobrado".
- **Item 2, a venda do delivery:** usa a mesma janela e a mesma regra; o pedido do delivery não tem item
  cancelado antes de fechar hoje, mas, se tiver, aparece igual.
- **Item 2, a soma de "Itens consumidos" e o Total:** batem quando a venda não tem desconto, taxa de serviço nem
  taxa de entrega. Com eles, o Total é o que foi cobrado, como sempre; a janela não mostra esses ajustes (era
  assim antes, resíduo).
- **Item 3, a internet cai com o aviso já na tela:** o indicador aparece, publica a variável, e o aviso sobe na
  hora. A internet volta: o indicador some, a variável sai e o aviso volta aos 24 px. Conferido no navegador
  (seção abaixo).
- **Item 3, a tela muda de largura com os dois na tela:** o `ResizeObserver` republica quando o indicador
  quebra de linha (49 px em 1440x900, 83 px em 390x844, 49 px de novo em 1280x720).
- **Item 3, navegador sem `ResizeObserver`:** publica uma vez, ao aparecer; a frase que quebra depois disso
  pode voltar a encostar. Os navegadores do caixa têm o observador.
- **Item 3, dois avisos fixos:** os dois sobem juntos (a pilha é uma só), e nenhum encosta no indicador.
- **Item 3, o aviso do celular:** o `/palm` usa o aviso próprio (`Toast`, em cima) e não tem aviso fixo
  embaixo; a variável não muda nada lá. Na conferência, o aviso fixo também foi posto num celular de 390, 360 e
  320 px de largura, e não encosta no indicador.

## 7. Ordem segura de publicação
Só front, sem migration: sobe com o deploy, em qualquer ordem em relação às migrations 20270412 e 20270413 da
integração (que esta rodada não toca). Nada depende do banco novo.

## Como o item 3 foi conferido no navegador
Uma página de teste fora do projeto (na pasta da sessão, servida pelo Vite com o alias `@` apontando para o
`src/` desta rodada) desenha o `Notification` e o `IndicadorRede` de verdade, com `src/styles/tema.css`, em
`StrictMode`. O aviso é o do pedido guardado, "Sem internet, 1 pedido ficou guardado para enviar e vai para a
cozinha quando ela voltar. Continue no sistema até lá." (`textoDeGuardadosSemInternet(1)`, o mesmo do
`usePdv`), e o indicador está sem internet e com pedido guardado. O Chromium do Playwright mediu 9 telas
(1440x900, 1920x1080, 1366x768, 1280x720, 1024x768 e 800x600, de computador; 390x844, 360x640 e 320x568, de
celular, com toque), cada uma com um aviso, com dois avisos e sem o indicador, 27 medidas. Em cada uma: a
caixa do aviso contra a do indicador, cada linha de texto do aviso contra o indicador, cinco pontos de cada
linha com `elementFromPoint` (com o indicador recebendo toque só durante a medida, para saber quem é pintado
por cima), o centro do "Entendi", o aviso inteiro dentro da tela e um clique (ou toque) de verdade no
"Entendi", que tem de dispensar o aviso.

- **Antes (o `IndicadorRede.jsx` e o `Notification.css` da base):** 18 das 27 falham, todas as que têm o
  indicador. Em 1440x900, aviso de 560x92 em (440,785) e indicador de 377x37 em (532,851), 25 px sobrepostos
  e uma linha coberta, exatamente os números do QA; no print, "sistema até lá." sai cortado, como no do QA.
  Igual em todas as larguras de computador. No celular, 59 px sobrepostos em 390x844 (duas linhas cobertas) e
  76 px em 360x640 e 320x568 (três linhas). O "Entendi" recebe o toque em todas, como o QA viu.
- **Depois:** as 27 passam. Em 1440x900, o aviso fica em (440,752), a 57 px do fundo, com a variável em 49 px
  e 0 px sobrepostos; em 390x844, a 91 px do fundo (variável 83 px, o indicador quebra em três linhas); em
  360x640 e 320x568, a 108 px (100 px). Com dois avisos, os dois sobem juntos. Sem o indicador, o aviso fica a
  24 px do fundo, como antes. O "Entendi" recebe o toque e dispensa o aviso em todas.
- **Com a tela mudando:** a internet cai com o aviso na tela (o aviso sobe de 24 para 57 px do fundo), a tela
  estreita para 390x844 (sobe para 91 px), volta a 1280x720 (57 px) e a internet volta (24 px, a variável
  some), sempre com 0 px sobrepostos.

## Resultado do build (2026-12-24)
- `npm run lint`: limpo.
- `npm test`: 741 arquivos e 12112 testes passando, nenhum falhando (os guardas de travessão, de emoji e dos
  rótulos dos manuais incluídos).
- `npm run build`: limpo.
- Cenários de banco: sem migration, não rodados (nada muda no banco).

## Resíduos
- **O nome do espelho digitado à mão** no Lançar pedido (seção 6) não é recusado, no celular nem no computador.
  Recusar nome de comanda que começa por "Delivery " ou "Retirada " pede uma regra na abertura de comanda, que
  não é desta rodada.
- **O indicador de internet no celular** fica com meia tela de largura (o `left: 50%` com `translateX(-50%)`
  limita a caixa a 50% da largura) e quebra em três linhas em 390 px; e fica por cima da barra de baixo do
  `/palm`, sem receber o toque. São de antes e não escondem texto do aviso.
- **Dois `Notification` com avisos fixos ao mesmo tempo** (o do layout e o da impressão de lançamentos,
  `ImpressaoLancamentosBridge`) continuam na mesma posição e podem se cobrir entre si. Os dois sobem juntos
  acima do indicador; a sobreposição entre eles é de antes e não foi medida pelo QA.
- **O aviso da impressora fora do ar** (`AvisoImpressaoPonte.css`, a 64 px do fundo, z-index 9550) e os avisos
  fixos disputam a mesma faixa, antes e depois desta rodada (antes, o aviso fixo ia de 24 a 116 px do fundo;
  agora, sem internet, de 57 a 149 px). Os dois juntos pedem impressora fora do ar e aviso fixo ao mesmo
  tempo; não foi medido pelo QA e fica para quando o aviso da impressora entrar na mesma pilha.
- **A janela Comandas fechadas não mostra desconto, taxa de serviço nem taxa de entrega**, então a soma de
  "Itens consumidos" só bate com o Total quando a venda não tem ajuste (seção 6).

## Ajuste da revisão (feito no ajuste da revisão da rodada 300, depois da integração das rodadas 299 e 300)
- **O manual do celular diz onde fica o pedido do delivery.** No "Ver as comandas" de
  `src/features/manuais/conteudo/celular.js` entrou a frase que estava como sugestão nos resíduos: "O pedido do
  delivery não aparece aqui nem conta no número da aba: ele fica no “Mais”, em “Delivery”, para quem pode ver os
  pedidos." Saiu da lista de resíduos. Prova: `conteudoParte1.test.js`, `conteudoParte2.test.js` e
  `manuaisRotulosGuard.test.js` na suíte (os nomes entre aspas curvas existem no código), e os guardas de travessão e
  de emoji.
- **A colisão de `ehComandaDeDelivery` foi corrigida no ajuste da integração da rodada 298 (segurança S-1).** A
  regra que separa o espelho do delivery das comandas do salão (`src/features/delivery/dados/deliveryPedidos.js`)
  olhava só `created_by === "delivery"`. Um funcionário cujo login fosse `delivery` gravava as comandas dele com o
  mesmo `created_by`, e as comandas do salão dele sumiam da grade, do número da aba, da busca e do Painel do
  celular, do aviso e do selo do menu, do Fechar Caixa e do Saldo do dia, como se fossem espelhos (`usePdv`,
  `useSidebar` e `useMobilePage` usam a mesma regra). Agora o espelho é a linha com as três marcas que, no app, só a
  RPC `criar_pedido_delivery` grava, juntas: `created_by = "delivery"`, nenhum garçom e o id `dlv_` seguido do uuid
  (todas as versões da RPC, desde a 20260804). Pela API, qualquer login do estabelecimento ainda grava em `pending`
  uma linha com as três marcas, ou põe garçom num espelho: o banco não confere id, garçom nem `created_by` (revisão
  de segurança da integração, 25/12; o efeito é o mesmo do TD040, e a trava no banco fica no TD092).
  - Conferido no código antes: (a) nada grava garçom num espelho. As gravações do app em `pending` passam por
    `COLUNAS_ESCRITA_PENDING` (`src/lib/camposPermitidos.js`), que não tem `garcom` nem `created_by`; a
    transferência e a ponte local só inserem comanda nova, com o garçom de quem lança (a ponte grava
    `created_by` igual ao garçom do Palm, ou `palm-local`); nenhuma função do banco muda `pending.garcom`. (b) A
    comanda do salão sempre grava o nome de quem abriu em `garcom` (`usePdv`, `useMobilePage`), mas o banco aceita
    nome vazio no cadastro (`users.name` é `NOT NULL` sem conferência de vazio; a tela recusa, a API não), por
    isso a regra pede também o id: o app abre a comanda do salão com `crypto.randomUUID`, que nunca começa por
    `dlv_`, e ninguém digita o id. O nome da comanda ("Delivery n") não entra porque é digitado à mão no salão
    (resíduo acima). A regra continua pura, sem leitura a mais.
  - Testes, vistos falhando antes da correção pelo motivo certo (a comanda do login `delivery` sumia):
    `deliveryPedidos.test.js`, "ehComandaDeDelivery, o espelho e o funcionário com o login delivery" (4 dos 6
    falhavam); `MobilePage.espelhoDelivery.test.jsx`, "a comanda do salão de quem entra com o login delivery" (4,
    a aba, a busca, o nome vazio e o Radar); `MobilePage.contaPedida.test.jsx`, "a comanda do salão aberta pelo
    login delivery tem conta para pedir"; `Sidebar.comandasDoSalao.test.jsx`, "a comanda do salão de quem entra
    com o login delivery" (2, o aviso, o selo e o Fechar Caixa travado, com e sem nome). Os espelhos dos testes
    passaram a ter o id e o garçom que a RPC grava. O código de `usePdv`, `useSidebar`, `useMobilePage`,
    `MobilePage` e `SaldoModal` não mudou: todos chamam a mesma regra.
  - **Pendência do dono:** reservar o login `delivery` no cadastro de funcionários (a tela e a função
    `manage-user`), para o carimbo deixar de coincidir com um login. Não muda o banco nem a função de borda
    nesta correção, e não é preciso para o app separar certo.

## Reteste 3 pela tela (ajuste da revisão da rodada 299, depois do reteste 3 no espelho local)
Achado novo do reteste 3 pela tela no espelho local (commit 323ca85b), confirmado por um verificador
independente nas comandas 45 e 46: na Frente de Caixa do computador, o Finalizar comanda perguntava
"Finalizar comanda? | Comanda 12 | 1 item consumidos | Vai para a tela de pagamento | TOTAL R$ 15,00". O
"consumidos" era fixo no plural (`src/features/pdv/desktop/CartPanel.jsx`, `{qtdGeral} {qtdGeral === 1 ?
"item" : "itens"} consumidos`). Conferido no código antes de mexer: o achado procede.

- **A pergunta concorda com o número.** Agora diz "1 item consumido" e "N itens consumidos". A conta usa
  `plural` de `src/features/jarvas/regras/plural.js` (rodada 217), a função de plural que já existia em
  `src/features/*/regras` (em `src/lib` não há nenhuma). As duas cópias locais (`plural` de `avisosJarvas.js`
  e de `conversaDoCardapio.js`) fazem a mesma conta sem formatar o número; a da rodada 217 formata em pt-BR,
  e para contagem inteira abaixo de mil o texto sai igual ao de antes.
- **A procura no repositório inteiro.** Foram lidos todos os textos que montam "item"/"itens" com um
  número (o ternário `=== 1 ? "item" : "itens"`, o "itens" fixo depois de um número, o "item(ns)" e o
  `ite${...}`), e as palavras "consumidos", "cancelados", "lançados", "pendentes", "vinculados",
  "ignorados" e afins depois de uma contagem, em `src`, `ponte`, `bot`, `printer`, `executavel` e
  `android-garcom`. Dois outros textos de tela erravam a concordância com 1 e foram corrigidos (só a linha
  do texto, com a mesma `plural`):
  - **Nota pelo XML, passo Vínculos** (Estoque, Notas fiscais,
    `src/features/estoque/desktop/notasFiscais/NotaAssistenteXml.jsx`): a nota de um item só dizia "0 de 1
    itens vinculados" e "1 sem vínculo serão ignorados". Agora: "0 de 1 item vinculado", "1 de 1 item
    vinculado", "2 de 3 itens vinculados", "1 sem vínculo será ignorado" e "2 sem vínculo serão ignorados".
    A palavra concorda com o total da nota, como em "1 de 3 itens vinculados".
  - **Avisos da importação do cardápio** (Configurações, Importar e exportar, pelo PDF em texto e pela
    leitura por IA, `src/features/importacao/regras/pdfCardapio.js`): "1 item(ns) sem seção no PDF entraram
    em ..." e "1 item(ns) vieram sem nome ou preço válido e foram ignorados". Agora: "1 item sem seção no PDF
    entrou em ...", "2 itens sem seção no PDF entraram em ...", "1 item sem seção entrou em ...", "1 item
    veio sem nome ou preço válido e foi ignorado" e "4 itens vieram sem nome ou preço válido e foram
    ignorados". O arquivo é de regras, mas o texto é o que a tela mostra na lista de avisos da importação.
- **O que já concordava e ficou como estava.** Computador: o cabeçalho do pedido ("1 item a lançar"), o
  Voltar com itens não lançados ("1 item ainda não foi lançado"), o Cancelar comanda ("1 item será
  cancelado"), o Cancelar pedido não salvo, o Saldo do dia ("1 item cancelado"), a grade de comandas, o
  Finalizar da tela de pagamento ("Comanda 12 · 1 item"), o Precisa de atenção do Painel ("1 item
  cancelado"), o Resumo do financeiro ("1 item vendido sem ficha técnica"), as Compras, os Impostos e o
  Relatório de vendas. Comandas fechadas: "1 item, 1 cancelado" (rodada 299). Celular (`/palm`): o
  carrinho do Lançar pedido, a barra do pedido, o PDV rápido, o Sair com o carrinho cheio ("1 item ainda
  não foi lançado") e o Estoque ("1 item ajustado"). Cupom (`escposFormatador.js`, `renderizar.js`): não
  monta contagem de itens, só "Nx" por linha e "Nenhum item produzível nesta comanda.". Manual
  (`src/features/manuais/conteudo`): texto fixo, sem contagem montada. Planilha e PDF dos relatórios: só o
  "item(ns) cancelado(s)" abaixo, que não erra a concordância.

### Critérios de aceite do reteste 3
R3-1. No Finalizar comanda, a comanda com 1 item diz "1 item consumido", sem "consumidos" na pergunta, com
o Total de R$ 15,00 (o caso do reteste). Prova: `src/features/pdv/desktop/CartPanel.finalizar.test.jsx`,
"com 1 item diz 1 item consumido, no singular (o caso do reteste)".

R3-2. O item cancelado não entra na contagem: a Batata e o Suco cancelado dão "1 item consumido". Prova: o
mesmo arquivo, "o item cancelado não conta".

R3-3. Com mais de um, continua "N itens consumidos", somando a quantidade das linhas e o que ainda não foi
lançado ("3 itens consumidos" com 2 Batatas lançadas e 1 Refrigerante novo; "2 itens consumidos" com duas
linhas de 1). Prova: o mesmo arquivo, "com mais de um, diz itens consumidos" e "uma linha com quantidade 1 e
outra com 1".

R3-4. No passo Vínculos da nota pelo XML, a nota de um item diz "0 de 1 item vinculado" e "· 1 sem vínculo
será ignorado", ou "1 de 1 item vinculado" sem a parte dos ignorados; a de três diz "2 de 3 itens
vinculados" com "· 1 sem vínculo será ignorado", e "1 de 3 itens vinculados" com "· 2 sem vínculo serão
ignorados". Prova: `src/features/estoque/desktop/notasFiscais/NotaAssistenteXml.vinculos.test.jsx`, os
quatro testes.

R3-5. Os avisos da importação do cardápio concordam com 1 e com mais de um, no PDF em texto ("1 item sem
seção no PDF entrou", "2 itens sem seção no PDF entraram") e na leitura por IA ("1 item sem seção entrou",
"3 itens sem seção entraram", "1 item veio sem nome ou preço válido e foi ignorado", "4 itens vieram sem
nome ou preço válido e foram ignorados"), e nenhum diz "item(ns)". Prova:
`src/features/importacao/regras/pdfCardapio.test.js`, o bloco "os avisos da importação concordam com a
contagem" (seis testes). Os testes de antes do arquivo continuam passando.

R3-6. Nenhum texto novo tem travessão nem emoji. Prova: `src/lib/travessaoGuard.test.js` e
`src/lib/emojiGuard.test.js` na suíte.

### Vistos falhando antes da correção, pelo motivo certo
A versão deste ajuste dos três arquivos de produção foi copiada para fora do repositório, a da base 2ffeb411
foi posta no lugar com `git show`, os três arquivos de teste rodaram e a cópia voltou (sem `git stash`): 11
dos 14 testes novos falham.
- `CartPanel.finalizar.test.jsx`: 2 de 4, os dois com "expected '1 item consumidos' to be '1 item
  consumido'". Os dois do plural ("3 itens consumidos" e "2 itens consumidos") são os controles e passam
  antes e depois, porque o plural já estava certo.
- `NotaAssistenteXml.vinculos.test.jsx`: 3 de 4, com "expected '0 de 1 itens vinculados· 1 sem víncul…' to
  match /^0 de 1 item vinculado·/", "expected '1 de 1 itens vinculados' to be '1 de 1 item vinculado'" e
  "expected '· 1 sem vínculo serão ignorados' to be '· 1 sem vínculo será ignorado'". O de "2 sem vínculo
  serão ignorados" é o controle.
- `pdfCardapio.test.js`: 6 de 6 do bloco novo. Com 1, a base dava "1 item(ns) sem seção no PDF entraram",
  "1 item(ns) sem seção entraram" e "1 item(ns) vieram sem nome ou preço válido e foram ignorados"; com mais
  de um, "2 item(ns) ... entraram", "3 item(ns) ... entraram" e "4 item(ns) vieram ...".

### Resultado do build do reteste 3 (2026-12-25)
- `npm run lint`: limpo.
- `npm test`: 795 arquivos e 12974 testes passando, nenhum falhando (os guardas de travessão, de emoji e dos
  rótulos dos manuais incluídos).
- `npm run build`: limpo (só o aviso de sempre do `%VITE_ROOT_DOMAIN%`, que vem do ambiente).
- Sem banco: sem migration e sem cenário, nada muda no banco.

### Resíduos do reteste 3
- **Resolvido no ajuste da revisão do aviso do agendado** (rodada 298, seção "Ajuste da revisão do aviso do
  agendado" de `specs/delivery-sem-sobra-do-reteste.md`, critério 72): a janela de importar produtos do
  Delivery (`src/features/delivery/desktop/ModalImportar.jsx`), que dizia "0 de 1 marcados" e "1 de 1
  marcados", usa agora a mesma `plural` e diz "0 de 1 marcado", "1 de 1 marcado" e "2 de 3 marcados", com a
  palavra concordando com o total, como em "1 de 3 itens vinculados". Em `src/context/**`, `src/app/**` e
  `src/features/usuarios/**` nada errado foi achado.
- **O "item(ns)" que sobrou** não erra a concordância (cobre os dois números), por isso não mudou: o Saldo do
  dia ("N item(ns)" em cada comanda, `SaldoModal.jsx`), o rodapé do Relatório de cancelamentos e o total da
  planilha e do PDF dele ("N item(ns) cancelado(s)", `AbaCancelamentos.jsx` e `useRelatorios.js`), o resumo
  das esperas do celular ("N pedido(s) · N item(ns)", `MobilePage.jsx`) e a linha da transferência no
  Histórico de ações ("Transferência: N item(ns) de ...", `acoesTransferencia.js`). Trocar pela mesma `plural`
  é uma linha em cada, se o dono quiser o texto sem parênteses.

## Reteste 4 pela tela, o botão Finalizar comanda
Achado A1 do reteste 4 pela tela, confirmado por um verificador adversarial (menor; existe igual na `main` e não
veio desta rodada). No computador de 1400x900, com o login `caixa-caixa` (sem o sino do Jarvas, então o botão
tem a largura toda, 309 px), na Frente de Caixa, a comanda de R$ 15,00 (Batata Frita) deixava o botão verde do
rodapé com 73,6 px e "Finalizar" e "comanda" em duas linhas, com "· R$ 15,00" separado à direita; igual com
R$ 24,00, R$ 32,00 e R$ 37,00. Com R$ 7,00 ficava numa linha, mas sem o espaço antes do ponto: "Finalizar
comanda· R$ 7,00".

Conferido no código antes de mexer: o achado procede, pela causa que o reteste apontou. O botão
(`.cart-panel__btn-finalizar`, em `src/features/pdv/desktop/CartPanel.jsx`) é `display: flex`, e o texto solto
"Finalizar comanda" e o `<span>` do valor viravam itens do flex. O texto encolhia e quebrava, porque o valor
(`white-space: nowrap`) e o F9 não encolhem; e o espaço do começo do `<span>` (`` ` · ${valor}` ``) sumia,
porque espaço no começo de um item de flex é descartado. O estabelecimento do caixa no espelho (`qacaixa`)
atende no balcão, por isso o botão do reteste era o verde cheio, com a fonte maior (`--fs-lg`, 17 px) e 56 px.

Reproduzido no espelho local antes de mexer, com o build da base 7c502b1b: em 1400x900, 73,6 px e o texto do
rótulo em duas linhas com R$ 15,00, R$ 24,00, R$ 37,00, R$ 1.234,56 e R$ 12.345,67, e 0 px entre o fim de
"comanda" e o ponto com R$ 7,00 (com 4,7 px entre o ponto e o "R$"). Partia também em 1024x768 com qualquer
total, até R$ 7,00, no balcão sem o sino e com ele (gerente, botão de 223 px); e no salão (`qacombos`, fonte
de 15 px) com R$ 1.234,56 e R$ 12.345,67 em 1024x768 e com R$ 12.345,67 em 1400x900 (71 px). Sempre que o valor
cabia numa linha, o ponto colava no rótulo, no balcão e no salão, até em 1920x1080.

### Ajuste da revisão
- **A marcação.** O rótulo e o valor moram agora numa linha comum, `.cart-panel__finalizar-linha`, que é um
  item do flex do botão; o F9 fica ao lado, fora dela, como antes. Dentro da linha, o rótulo é um elemento
  próprio, `.cart-panel__finalizar-rotulo` (a carteira e "Finalizar comanda", com `white-space: nowrap`);
  quando há valor, vêm um espaço de texto e o valor, "· R$ 15,00", que começa pelo ponto. Numa linha comum o
  espaço entre os dois é texto de verdade: aparece dos dois lados do ponto com qualquer total (4,7 px no balcão
  e 4,2 px no salão, medidos dos dois lados), e é também o único lugar onde a linha pode quebrar.
- **A decisão: quando o rótulo, o valor e o F9 não cabem numa linha, o valor sai do botão, inteiro.** Ele não
  vai para uma segunda linha. Os motivos, pensando em quem cobra no ritmo do caixa: o botão fica com a mesma
  altura com qualquer total (56 px no balcão e 48,5 px no salão, medidos), e o rodapé não pula enquanto o
  caixa lança itens e o total cresce; é a lógica que o CSS já tinha para o sino ("o valor já está no Total da
  comanda, logo acima"); o valor continua no "Total da comanda", grande e verde, logo acima do botão; e uma
  segunda linha começaria por um ponto solto ("· R$ 15,00"). Como: a linha tem a altura de uma linha
  (`height: 1lh`) e esconde o que passa dela (`overflow: hidden`); o valor, que não quebra, desce inteiro para a
  segunda linha quando não cabe, e ela fica escondida; a largura mínima da linha é a do rótulo
  (`min-width: min-content`), então o rótulo nunca é cortado. Nada é medido em px no código: a regra vale para
  qualquer fonte e para o F9 que some no toque.
- **O rótulo e o F9 nunca partem nem são cortados.** O rótulo não quebra e a linha não fica mais estreita que
  ele; o F9 fica do tamanho do "F9" e fora da linha que esconde o valor.
- **Com o sino** (gerente e admin, com o Jarvas do plano), a regra de antes continua: o botão abre 64 px para o
  sino e o valor sai do botão. De 1024 a 1279 px o botão fica com 223 px (uns 197 px por dentro), e a carteira,
  o rótulo do balcão e o F9 pedem uns 205 px: o rótulo partia (73,6 px, medido antes). Ali a carteira sai do
  botão (`@media (min-width: 1024px) and (max-width: 1279px)`, a faixa `sm` de `getSizes`, em cuja divisa de
  cima o carrinho passa de 320 para 350 px), e "Finalizar comanda F9" cabe inteiro, no balcão e no salão. Fora
  dessa faixa a carteira fica: de 1280 px para cima e no tablet, abaixo de 1024 px, onde o carrinho tem a
  largura toda (o limite de baixo veio da revisão, seção do integrador no fim).
- **No toque** o F9 some (a regra da `.gm-atalho`, em `PDVView.css`, que não mudou) e sobra lugar: no balcão em
  1400x900, com toque, o R$ 15,00 volta a caber na linha.
- **A carteira.** Na linha comum ela se apoiava na base do texto e subia uns 2 px; desceu `0.15em`, para o meio
  do rótulo, onde o flex a deixava (0,5 px do meio do texto, contra 0,4 px antes).
- **O nome do botão** continua começando por "Finalizar comanda" (os testes usam `/^Finalizar comanda/`) e
  agora tem o espaço antes do ponto: "Finalizar comanda · R$ 15,00" (antes, no cálculo do Testing Library,
  "Finalizar comanda· R$ 15,00"). Quando o valor está fora da linha, ele continua no nome e no `innerText` do
  botão: o leitor de tela lê o que o botão cobra, e quem olha vê "Finalizar comanda F9". Por isso a conferência
  pela tela mediu o que aparece pelo retângulo do valor contra a linha visível, e não só pelo `innerText`.
- Só `CartPanel.jsx` e `CartPanel.css` mudaram. O Lançar pedido e o Confirmar da tela de pagamento ficaram como
  estavam. O resto deste spec continua valendo como está: nenhuma seção anterior fala do desenho deste botão.

### Critérios de aceite do reteste 4
17. O botão Finalizar comanda tem o rótulo num elemento próprio, "Finalizar comanda", dentro da linha do
    rótulo e do valor, e o F9 fora dessa linha, com R$ 7,00, R$ 15,00, R$ 24,00, R$ 32,00, R$ 37,00,
    R$ 1.234,56 e R$ 12.345,67. Prova: `src/features/pdv/desktop/CartPanel.botaoFinalizar.test.jsx`, "o rótulo
    fica inteiro num elemento só" (7 casos).
18. O espaço antes do ponto é um texto " " entre o rótulo e o valor, e o valor começa pelo ponto ("· R$
    15,00"), nos mesmos totais. Prova: o mesmo arquivo, "o espaço antes do ponto é texto entre o rótulo e o
    valor" (7 casos).
19. O nome acessível é "Finalizar comanda · R$ (total)", com o espaço dos dois lados do ponto e sem o F9; no
    modo balcão, o mesmo; sem valor a cobrar, só "Finalizar comanda", sem ponto solto. Prova: o mesmo arquivo,
    "o nome do botão continua Finalizar comanda" (7 casos), "no modo balcão a marcação é a mesma" e "sem valor a
    cobrar".
20. O CSS segura o desenho: o rótulo com `white-space: nowrap`; a linha com `height: 1lh`, `overflow: hidden` e
    `min-width: min-content`; o valor com `nowrap` e, com o sino, `display: none`; e, com o sino de 1024 a 1279
    px, a carteira com `display: none`, só nessa faixa. Prova: o mesmo arquivo, o bloco "CartPanel.css, o que segura o botão
    Finalizar comanda numa linha" (4 testes).
21. Pela tela, caixa em 1400x900 (balcão, sem o sino, botão de 309 px): com R$ 7,00 o botão mostra "Finalizar
    comanda · R$ 7,00 F9" numa linha, com 4,7 px dos dois lados do ponto; com R$ 15,00, R$ 24,00, R$ 37,00,
    R$ 1.234,56 e R$ 12.345,67 mostra "Finalizar comanda F9". Em todos, 56 px de altura, o texto do rótulo em
    uma linha (os `getClientRects` do texto com um topo só), e o rótulo e o F9 inteiros dentro do botão. Prova:
    a conferência pela tela, abaixo.
22. Pela tela, caixa em 1024x768 (balcão, 287 px): "Finalizar comanda F9" de R$ 7,00 a R$ 12.345,67, 56 px, o
    rótulo em uma linha. Prova: a mesma conferência.
23. Pela tela, gerente e admin com o sino (o plano `avancado` do espelho tem o Jarvas): de 1024 a 1920 px,
    "Finalizar comanda F9" em uma linha, sem o valor, com a mesma altura do botão sem o sino; em 1024x768, sem
    a carteira. Prova: a mesma conferência.
24. Pela tela, no salão (`qacombos`, 15 px, 48,5 px): o rótulo em uma linha em toda largura e todo total; o
    valor aparece com os dois espaços quando cabe e sai inteiro quando não cabe (a tabela abaixo). Prova: a
    mesma conferência.
25. A altura do botão não muda com o total em nenhuma combinação medida: 56 px no balcão e 48,5 px no salão, com
    e sem o sino, de 1024 a 1920 px, com mouse e com toque. Prova: a mesma conferência.
26. No toque o F9 some e o rótulo continua inteiro; o valor volta quando cabe sem o F9 (R$ 15,00 no balcão em
    1400x900). Prova: a mesma conferência.
27. Nenhum texto novo de tela tem travessão nem emoji. Prova: `src/lib/travessaoGuard.test.js` e
    `src/lib/emojiGuard.test.js` na suíte.

### Edge cases do reteste 4
- **Numa mesma tela, o valor pode aparecer com um total e sair com outro** (no balcão em 1280x800, aparece com
  R$ 7,00 e sai com R$ 15,00). O botão não muda de altura nem de rótulo; só o "· R$ ..." entra ou sai, inteiro.
  O total está sempre no "Total da comanda", logo acima.
- **Total zero** (só itens de preço zero): o botão diz "Finalizar comanda", sem ponto, como antes.
- **Botão desligado** (comanda sem item, ou salvando): a mesma marcação, com a borda de 1 px; o desenho não
  muda.
- **Fonte mais larga que a do espelho.** A regra do valor e a do rótulo não dependem da fonte. A da carteira
  com o sino foi medida com Arial, a fonte do botão no Chromium do espelho (a carteira, o rótulo do balcão e o
  F9 pedem 205 px, e uns 209 px em Inter, contra 197 px). Com uma fonte bem mais larga, como a DejaVu Sans
  (175 px só o rótulo do balcão, contra 148 px em Arial), o rótulo e o F9 não cabem no espaço de dentro do botão
  em 1024 px com o sino: o rótulo continua inteiro, porque a linha não fica mais estreita que ele, e o conjunto
  centralizado entra no padding dos dois lados por igual (medido pela revisão em 1024x768: 5,2 px de cada borda).
  Nada passa da borda; só passaria com uma fonte ainda mais larga.
- **Fonte do navegador em "Grande"** (o `html` com 20 px): em 1024 e 1280 px com o sino, no balcão, o conteúdo
  encosta nas duas bordas (-0,5 px e 0 px, medido pela revisão), com o "F" de "Finalizar" colado na borda
  esquerda; o rótulo continua inteiro e numa linha. Não é regressão: na base esse caso partia o rótulo em duas
  linhas, com o botão de 85,5 px.
- **Navegador sem `1lh`** (Chrome anterior ao 109): a altura da linha é ignorada, e o valor que não cabe desce
  para uma segunda linha, visível e inteiro; nada é cortado.
- **Garçom:** no espelho, o login do garçom entra no `/palm` também no computador, e o `/palm` não usa este
  botão (conferido: `garcom-caixa` e `garcom-combos` não chegam à Frente de Caixa). O botão do caixa sem o sino
  vale para qualquer cargo sem o sino.
- **Abaixo de 1024 px** (tablet, o carrinho com a largura toda): o botão fica com 304 a 415 px, e com o sino a
  carteira continua nele, como na base. A primeira versão deste ajuste tirava a carteira ali também (a regra não
  tinha limite de baixo); a revisão mediu 800x600, 1000x700 e 1023x700 com o sino, com a carteira fora na branch
  e dentro na base, e o rótulo numa linha nas duas. Corrigido pelo integrador (seção no fim).

### Como foi conferido pela tela
O build desta branch e o da base 7c502b1b, cada um com o Supabase local, servidos na porta 4175 (a 4173 não foi
tocada), no Chromium do Playwright com `deviceScaleFactor` 1. Comandas de teste 91 a 96 foram inseridas no
espelho nos estabelecimentos `qacaixa` (balcão) e `qacombos` (salão), com R$ 7,00, R$ 15,00, R$ 1.234,56,
R$ 12.345,67, R$ 24,00 e R$ 37,00 (os produtos do espelho têm preço inteiro, e os centavos não sairiam deles),
marcadas por `created_by` (`teste-botao-r4`) e tiradas de `pending` no fim; nenhuma virou venda. A saída de
`pending` deixou 12 cópias em `comandas_arquivadas` (o gatilho de arquivo copia a comanda que sai), com a mesma
marca; não apareciam em nenhuma tela, e o integrador as apagou do espelho pela marca depois da revisão. Em cada caso, com a comanda aberta na Frente
de Caixa, foram medidos: a altura e a largura do botão; o número de linhas do texto do rótulo (os topos
diferentes dos `getClientRects` só do texto "Finalizar comanda"); se o rótulo e o F9 ficam inteiros dentro do
botão; se o valor fica dentro da linha visível; a distância do fim de "comanda" ao ponto e do ponto ao "R$"; o
`innerText`; se a carteira aparece; e um print do rodapé.

- **Depois: 146 de 146 casos passam.** Balcão e salão; caixa (sem o sino) em 1024x768, 1280x800, 1366x768,
  1400x900, 1440x900, 1600x900 e 1920x1080, com os quatro totais (e R$ 24,00 e R$ 37,00 em 1400x900); gerente
  (com o sino) nas mesmas sete larguras; admin (com o sino) em 1024x768, 1440x900 e 1920x1080; com toque, caixa
  em 1400x900 e gerente em 1024x768. O texto do rótulo em uma linha e inteiro em todos; 56 px em todo o balcão
  e 48,5 px em todo o salão. O que o botão mostra, sem o sino (com o sino, sempre "Finalizar comanda F9"):

  | Tela | Balcão, R$ 7,00 | Balcão, R$ 15,00 | Balcão, R$ 1.234,56 e R$ 12.345,67 | Salão, R$ 7,00 e R$ 15,00 | Salão, R$ 1.234,56 | Salão, R$ 12.345,67 |
  |---|---|---|---|---|---|---|
  | 1024x768 | sem o valor | sem o valor | sem o valor | só o R$ 7,00 | sem o valor | sem o valor |
  | 1280x800, 1366x768, 1400x900 | com o valor | sem o valor | sem o valor | com o valor | com o valor | sem o valor |
  | 1440x900, 1600x900 | com o valor | com o valor | sem o valor | com o valor | com o valor | com o valor |
  | 1920x1080 | com o valor | com o valor | com o valor | com o valor | com o valor | com o valor |

  "Com o valor" é "Finalizar comanda · R$ (total) F9" numa linha, com 4,7 px (balcão) ou 4,2 px (salão) dos dois
  lados do ponto; "sem o valor" é "Finalizar comanda F9". Em 1400x900 no balcão, R$ 24,00 e R$ 37,00 ficam sem o
  valor, como o R$ 15,00; no salão, com o valor.
- **Antes (a base): 19 de 21 casos falham.** Balcão em 1400x900: R$ 7,00 numa linha com 0 px entre "comanda" e o
  ponto; R$ 15,00, R$ 24,00, R$ 37,00, R$ 1.234,56 e R$ 12.345,67 com 73,6 px e o rótulo em duas linhas. Balcão
  em 1024x768: 73,6 px e duas linhas com os quatro totais. Balcão em 1920x1080: numa linha, mas com 0 px antes do
  ponto (R$ 7,00 e R$ 12.345,67). Gerente com o sino em 1024x768, no balcão: 73,6 px e duas linhas. Salão em
  1024x768: 0 px antes do ponto com R$ 7,00 e R$ 15,00, e 71 px com duas linhas com R$ 1.234,56 e R$ 12.345,67;
  salão em 1400x900: 0 px com R$ 1.234,56, e 71 px com duas linhas com R$ 12.345,67. Os dois que passavam são o
  gerente em 1920x1080 (balcão) e em 1024x768 (salão), em que o valor já saía pelo sino e o rótulo cabia.
- **Os prints e as medidas** ficaram na pasta da sessão, `qa/botao-r4/shots/` e `qa/botao-r4/medidas-*.json`
  (apagáveis): o caso do reteste antes e depois (`antes2_qacaixa_caixa-caixa_1400x900_c92.png` e
  `depois-shots_qacaixa_caixa-caixa_1400x900_c92.png`), o R$ 7,00 com os dois espaços
  (`depois-balcao_qacaixa_caixa-caixa_1400x900_c91.png`), o balcão em 1024x768
  (`depois-balcao_qacaixa_caixa-caixa_1024x768_c94.png`), o gerente com o sino em 1024x768 sem a carteira
  (`depois-shots_qacaixa_gerente-caixa_1024x768_c92.png`), o salão em 1920x1080 com R$ 12.345,67
  (`depois-salao_qacombos_caixa-combos_1920x1080_c94.png`) e o toque
  (`depois-shots_qacaixa_caixa-caixa_1400x900-toque_c92.png`).

### Vistos falhando antes da correção, pelo motivo certo
A versão deste ajuste de `CartPanel.jsx` e `CartPanel.css` foi copiada para fora do repositório, a da base
7c502b1b foi posta no lugar com `git show`, o arquivo de teste novo rodou e a cópia voltou (sem `git stash`): 25
dos 27 testes falham.
- "o rótulo fica inteiro num elemento só", 7 de 7: "o rótulo não tem elemento próprio: expected null not to be
  null".
- "o espaço antes do ponto é texto entre o rótulo e o valor", 7 de 7: "expected ' · R$ 15,00' to be '· R$
  15,00'", e o mesmo com os outros totais.
- "o nome do botão continua Finalizar comanda", 7 de 7: o nome era "Finalizar comanda· R$ 15,00", sem o espaço
  antes do ponto, e o mesmo com os outros totais.
- "no modo balcão a marcação é a mesma": sem o elemento do rótulo.
- No bloco do CSS, 3 de 4: o rótulo sem `nowrap`, a linha sem `1lh`, `overflow` e `min-width`, e a carteira com
  o sino (as regras não existiam).
- Os 2 que passam antes e depois são os controles: "sem valor a cobrar" (o botão já não punha ponto sem valor)
  e "o valor continua inteiro, e com o sino continua fora do botão" (as duas regras já existiam).

### Resultado do build do reteste 4 (2026-12-25)
- `npm run lint`: limpo.
- `npm test`: 800 arquivos e 13092 testes passando, nenhum falhando (os guardas de travessão, de emoji e dos
  rótulos dos manuais incluídos; o arquivo novo tem 27).
- `npm run build`: limpo (só o aviso de sempre do `%VITE_ROOT_DOMAIN%`, que vem do ambiente).
- Sem banco: sem migration e sem cenário, nada muda no banco.

### Resíduos do reteste 4
- **O valor escondido continua no `innerText` e no nome do botão.** É de propósito (o leitor de tela ouve o que
  o botão cobra), mas quem conferir o botão pelo `innerText` vai ler o valor mesmo quando ele não aparece; o que
  aparece se confere pelo retângulo do valor, como acima.
- **No balcão, o valor quase só aparece em tela larga** (R$ 7,00 a partir de 1280 px, dois dígitos a partir de
  1440 px, quatro ou mais só em 1920 px). Se o dono quiser o valor sempre dentro do botão no balcão, o caminho é
  a segunda linha, que aqui ficou de fora para o botão não mudar de altura enquanto o caixa lança itens.
  **Resolvido na rodada 330** (decisão do dono de 26/12): no balcão o botão nunca mostra o total, em tela
  nenhuma; ver o resíduo seguinte.
- **Fonte do navegador em "Grande" com o sino** (edge cases acima): em 1024 e 1280 px, no balcão, o conteúdo
  encosta nas bordas do botão; o rótulo fica inteiro e numa linha.
- **O rótulo muda de lugar quando o valor entra ou sai** (revisão do ajuste). Nas larguras mais comuns do balcão
  (1280, 1366 e 1400 px) o valor aparece só com total abaixo de R$ 10: quando o caixa lança mais um item e o total
  passa de R$ 9,xx para R$ 10 ou mais, o "· R$ ..." sai e o rótulo anda uns 37 px na horizontal (começa em x=106
  com R$ 7,00 e em x=143 com R$ 15,00, no recorte medido). Sem o sino, com o valor fora, o F9 fica na ponta
  direita, longe do rótulo; com o sino, junto dele. A altura não muda e não há risco de cobrar errado (o Total da
  comanda, logo acima, e a pergunta do Finalizar mostram o total). Decisão do dono, entre três: deixar como está;
  nunca mostrar o valor no botão do balcão, como já acontece com o sino (o botão fica igual com qualquer total);
  ou o valor numa segunda linha visível, com o botão mais alto enquanto há item.
  **Resolvido na rodada 330.** O dono escolheu a segunda (26/12): no balcão o botão diz só "Finalizar comanda",
  com a carteira e o F9, com qualquer total e em qualquer largura, e o total fica no "Total da comanda", logo
  acima. O `CartPanel.jsx` nem põe o valor no botão do balcão (o nome do botão para o leitor de tela também
  fica "Finalizar comanda"), então o rótulo não anda mais. No salão nada mudou: o valor continua como descrito
  acima. Prova: `src/features/pdv/desktop/CartPanel.botaoFinalizar.test.jsx`, "no modo balcão, com %s, o botão
  diz só Finalizar comanda, com o ícone e o F9, sem o total" (os sete totais do reteste), que substituiu "no
  modo balcão a marcação é a mesma" e foi visto falhando antes (o valor estava no botão). Spec da rodada:
  `specs/campo-de-dinheiro-com-virgula.md`.

## Ajuste do integrador sobre o ajuste do botão (revisão do 58004d36)
A revisão independente aprovou o 58004d36 com quatro pontos menores. Três foram resolvidos aqui; o quarto é
decisão do dono e está nos resíduos do reteste 4 ("O rótulo muda de lugar quando o valor entra ou sai").
- **A carteira no tablet.** A regra que tira a carteira com o sino era `@media (max-width: 1279px)`, sem limite de
  baixo, e valia também de 768 a 1023 px, onde o carrinho tem a largura toda e o botão sobra. Agora é
  `@media (min-width: 1024px) and (max-width: 1279px)`, a faixa `sm` de `getSizes`.
- **As cópias das comandas de teste.** As 12 linhas de `comandas_arquivadas` marcadas com `teste-botao-r4` foram
  apagadas do espelho local pela marca; nada disso existe fora do espelho.
- **Os dois casos de fonte** foram reescritos com as medidas da revisão (a DejaVu Sans entra no padding por
  igual e não passa da borda; a fonte do navegador em "Grande" encosta nas bordas sem partir o rótulo).

### Critérios de aceite do ajuste do integrador
28. Com o sino, a carteira sai do botão só de 1024 a 1279 px: a regra é
    `@media (min-width: 1024px) and (max-width: 1279px)`. Prova:
    `src/features/pdv/desktop/CartPanel.botaoFinalizar.test.jsx`, "com o sino, no computador de 1024 a 1279 px,
    o ícone sai para o rótulo e o F9 caberem".
29. Abaixo de 1024 px (tablet) a carteira continua no botão com o sino: nenhuma regra só com
    `max-width: 1279px` tira a carteira. Prova: o mesmo arquivo, "abaixo de 1024 px (tablet) a carteira continua
    no botão com o sino".

### Vistos falhando antes do ajuste do integrador
Com o teste de guarda apertado e o CSS do 58004d36, os dois falham pelo motivo certo: "expected ... to match
/@media \(min-width: 1024px\) and \(ma.../" e "expected ... not to match /@media \(max-width: 1279px\).../". Com
o limite de baixo no CSS, os 28 testes do arquivo e os 344 de `src/features/pdv/desktop/` passam.

### Conferido pela tela pelo integrador (f980f096)
No espelho local, com o build do f980f096 na porta 4173 e duas comandas de teste em `qacaixa` (balcão), marcadas
por `created_by` e apagadas no fim junto com as cópias de `comandas_arquivadas`:
- Caixa, 1400x900, R$ 7,00: "Finalizar comanda · R$ 7,00 F9" numa linha, 4,7 px dos dois lados do ponto, 56 px.
- Caixa, 1400x900, R$ 15,00: "Finalizar comanda F9", 56 px, o rótulo numa linha.
- Gerente com o sino, 1280x800: com a carteira, "Finalizar comanda F9", 56 px.
- Gerente com o sino, 1024x768: sem a carteira, "Finalizar comanda F9", 56 px.
- Gerente com o sino, tablet 1000x700 e 800x600 (o carrinho na aba Carrinho, botão de 724 e 524 px): com a
  carteira, "Finalizar comanda F9", 56 px, o rótulo numa linha.
