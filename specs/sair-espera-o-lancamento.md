# Rodada 334: o Sair e o menu do computador esperam o lançamento que está correndo, fora da Frente de Caixa também (TD086)

## 1. Escopo
Resíduo da rodada 293 (`specs/caixa-sem-aviso-falso.md`, seção Resíduos, o Sair fora da tela de vender e o Sair
por outro item do menu). Só a tela de vender sabia que um lançamento estava correndo. Com o caixa fechado ou a
tela conectando ao caixa no meio dele, ou a pessoa em outra tela, o Sair saía na hora e o lançamento gravava
depois; sem internet, o pedido ficava na fila do computador até alguém entrar nele, o único caminho em que o
computador não seguia a regra da rodada 281. O que muda, só no computador:

- **A guarda de envio no layout.** O layout do computador (`DesktopLayout.jsx`) fica de pé quando a tela de
  vender sai, e agora sabe dos lançamentos em curso: a Frente de Caixa avisa ao começar e ao terminar cada um
  (o "Lançar pedido", o "Lançar e sair" e a gravação do "Finalizar comanda"), também quando ela própria já
  não está desenhada.
- **Enquanto um lançamento corre, o Sair espera, em qualquer tela**, com a frase e o jeito do Voltar da rodada
  293 (critério 35 do spec dela): não sai nem pergunta, e o aviso diz "O pedido está sendo lançado. Espere
  terminar para sair.". A saída recusada não fica guardada. Sem internet, o fim do lançamento cujo Sair foi
  recusado mostra o aviso fixo do pedido guardado, também fora da tela de vender.
- **A troca de tela pelo menu também espera**, com "O pedido está sendo lançado. Espere terminar para trocar
  de tela.". Vale para todo item do menu, inclusive "Frente de Caixa" tocada de novo e o "Relatório" com
  cadeado (a janela da senha não abre).
- **O menu com itens não lançados pergunta como o Voltar** ("Lançar e sair", "Sair sem lançar", "Continuar no
  pedido"). A mesma guarda do Sair resolveu com pouco: a guarda da Frente de Caixa passou a receber o que fazer
  depois (sair do sistema ou abrir a tela tocada), e só a saída do sistema segue a regra da fila.
- **Sem internet, o Sair com pedido guardado neste computador pergunta antes**: "Sair com pedidos guardados?",
  diz que os pedidos ainda não foram lançados e oferece o caminho da regra da rodada 281 ("Continuar no
  sistema", a ação mais visível) e "Sair mesmo assim".

## 2. Fora de escopo
- **O celular** (`src/pages/mobile`, de outra rodada). Ele já tem as guardas dele (`SairComEsperas`,
  `SairComCarrinho`, o aviso de esperar no meio de um envio); esta rodada só conferiu que a regra do computador
  fica igual (seção 3). O Sair comum do celular com pedido na fila fica nos resíduos.
- **O Sair no meio do pagamento** (o "Confirmar" da conta, `handleConfirmPayment`): é a venda, outra gravação,
  fora do TD086, e `useFinalizarPagamento` é da rodada 331.
- **A navegação que não passa pelo menu** (a ação de um aviso do Jarvas, o Voltar do navegador, o "Abrir
  pedido" do aviso de pedido novo do delivery): não é segurada; o Sair espera mesmo assim, porque a guarda é do
  layout. Ver resíduos.
- **A saída sozinha por inatividade ou fim de sessão**, que não passa pelo Sair.
- **O manual de vendas** (`src/features/manuais/conteudo/vendas.js`), fora do território: o texto sugerido está
  nos resíduos.
- Sem migration, sem banco, sem cenário, sem função de borda, sem custo. Backlog, notas de atualização e
  histórico do loop ficam com a integração. `CartPanel.jsx`, `useFinalizarPagamento.js`, `CaixaProvider.jsx` e o
  celular não foram tocados.

## 3. Origem e decisões
- Item TD086 do backlog (`docs/09_BACKLOG/tech-debt.md`), resíduo da rodada 293. Modelos de spec:
  `specs/caixa-sem-aviso-falso.md` e `specs/espera-guardada-no-aparelho.md` (rodada 281).
- **Onde mora o estado do lançamento em curso: no layout.** A Frente de Caixa já tinha o dela
  (`lancamentoEmAndamento`, um ref no `usePdv`), mas ele morre com a tela. O layout ganhou o gancho
  `useGuardaDeEnvio` (`src/features/sessao/hooks/`), com `comecarEnvio()`, que devolve `{ terminar }`, e
  `envioEmCurso()`, lido na hora por ref, porque o Sair e o menu decidem no próprio toque. O `usePdv` recebe
  `comecarEnvio` pelo contexto do `Outlet` (o mesmo canal da guarda do Sair da rodada 293) e chama `terminar` no
  `finally` do `lancar` e do `handleFinalizar`, com ou sem a tela desenhada. Sem o layout (os testes da tela
  sozinha), nada muda.
- **Uma regra num lugar só.** A guarda do Sair da Frente de Caixa recusava o Sair no meio de um lançamento, só
  na tela de vender. Agora o layout recusa antes de chamá-la, em qualquer tela, e o ramo saiu da guarda da
  Frente de Caixa. O "Sair recusado no meio" (que faz o fim do lançamento dizer que o pedido ficou guardado, e
  não "Pedido lançado!", rodada 293) passou a ser marcado pelo layout no lançamento em curso
  (`marcarQuemQuisSair`), e o `terminar` devolve a marca para o `usePdv`: no `lancar`, ela se junta ao
  `sairRecusadoNoLancamento` de sempre; no `handleFinalizar`, ela mostra o aviso fixo do pedido guardado quando
  a gravação foi para a fila (ajuste da revisão, A-1).
- **A frase do menu.** A do Voltar é "Espere terminar para voltar", a do Sair "para sair"; a do menu termina no
  que a pessoa pediu: "Espere terminar para trocar de tela.". As duas do layout estão em
  `src/features/sessao/regras/guardaDeEnvio.js`.
- **A saída recusada não fica guardada**, como no celular (rodada 281) e no "Lançar pedido" da rodada 293:
  terminado o lançamento, a pessoa toca de novo. Uma saída guardada tiraria do sistema, na volta lenta, quem
  entrou depois neste computador (segundo ajuste da revisão da rodada 293).
- **O menu com itens não lançados, pela mesma guarda.** A guarda da Frente de Caixa recebia só a função de sair
  do sistema; agora recebe `(ir, { trocaDeTela })`, e a saída pedida guardada virou `{ ir, doSistema }`. As
  respostas da pergunta são as do Sair: "Lançar e sair" grava e chama `ir`; "Sair sem lançar" descarta e chama
  `ir`; "Continuar no pedido" fica. A diferença está no fim do lançamento sem internet (`depoisDeLancar`): a
  troca de tela acontece mesmo com o pedido na fila, porque a pessoa continua no sistema e a fila sobe; só a
  saída do sistema não acontece e mostra o aviso fixo. Por isso coube nesta rodada: é a mesma guarda, a mesma
  pergunta e o mesmo fim, com um campo a mais. O menu (`Sidebar.jsx`) ganhou a propriedade opcional
  `antesDeTrocarDeTela(ir)`; sem ela, troca na hora, como antes.
- **O Relatório com cadeado** passa pela guarda antes de abrir a janela da senha, e não depois dela: depois, a
  liberação e o registro "Relatório aberto com a senha de..." no Histórico de ações já teriam sido feitos para
  uma abertura que talvez não acontecesse ("Continuar no pedido"). "Lançar e sair" e "Sair sem lançar" abrem a
  janela da senha.
- **"Frente de Caixa" tocada de novo** também passa pela guarda: ela reinicia a tela (o efeito do
  `location.key` no `usePdv`) e apagava o carrinho calada.
- **A gaveta do menu na tela estreita** fecha antes da pergunta ou do aviso (o aviso passageiro fica na camada
  da gaveta, 300, e ficaria em parte por baixo dela). No "Relatório" com cadeado a gaveta fica aberta por baixo
  da pergunta dos itens (9000), porque a janela da senha mora no menu da gaveta.
- **Sem internet com a fila cheia, uma pergunta, e não uma trava.** "avisa que o pedido ainda não foi lançado e
  oferece o caminho da regra da rodada 281": a ação mais visível é "Continuar no sistema", e "Sair mesmo assim"
  continua a um toque, como na pergunta de sair com esperas do celular. Travar o Sair deixaria a pessoa presa
  no fim do turno sem internet. A frase não tem número: a conta da fila é de operações, não do que a pessoa fez
  (rodada 293, g19). Ela termina na instrução do aviso fixo do pedido guardado, "Continue no sistema até lá.".
- **O que conta como pedido guardado.** A fila deste computador, contada na hora do toque, como o
  `telaPorSubir` da `CoordenacaoDaCarga`: as operações do estabelecimento da sessão que não estão guardadas
  (`pendenciasDaSessao`, a conta do indicador de internet), sem a nota fiscal (`emitir_nfce`) e sem o que espera
  outra coisa (a mensalidade, alguém deste estabelecimento entrar de novo, ou alguém do caixa entrar, a regra de
  `resumoDaEspera`), que continuar no sistema não faria subir. A nota fiscal não é pedido, e a que insiste na
  fila (o certificado faltando) fica nela com internet; até o ajuste da revisão ela contava (B-3 e A-2). Regras
  puras em `pedidosPorEnviar` e `filaSeguraASaida`, com teste. O estabelecimento é o do carimbo da fila
  (`estabelecimentoDaqui`): a operação de outro estabelecimento, ou sem carimbo, não conta.
- **O que conta como sem internet.** O navegador sem rede (`redeOnline === false`), o computador que abriu sem
  alcançar o banco (`abriuSemInternet`), ou um lançamento daqui que foi para a fila (`offline` na resposta do
  `updatePending` ou do `addPending`): é o caso do link do provedor caído com o navegador dizendo que há
  internet. Essa última marca cai quando não há mais pedido guardado por enviar (sem a nota fiscal), ou quando
  um lançamento seguinte deste computador é gravado sem ir para a fila: a internet voltou (ajuste da revisão,
  B-3 e A-2). O lançamento que falha não diz nada da internet e não mexe na marca. Com internet, a fila já está
  sendo enviada, e o Sair sai como antes.
- **A pergunta da fila vale no fim de toda saída do sistema**, também depois do "Sair sem lançar" e do "Lançar e
  sair" da pergunta dos itens, como a pergunta da espera no celular vem depois do "Sair sem lançar" dele
  (rodada 293). O layout passa à Frente de Caixa a função que confere a fila e só então sai (`sairDoSistema`),
  lida na hora por ref.
- **"Sair mesmo assim" com um lançamento no ar** também pede para esperar: o lançamento só começa por trás da
  pergunta (o teclado chega na tela de vender por baixo dela), mas a regra é a mesma: nada tira do sistema com
  um lançamento correndo.
- **"Sair mesmo assim" com item no carrinho** faz a pergunta dos itens (ajuste da revisão, B-2): o teclado
  chega na tela de vender por trás da pergunta da fila (F2 e Enter na busca, o leitor de código de barras), e o
  item posto ali sumia calado. A guarda da Frente de Caixa é consultada com a saída direta, e a pergunta da fila
  não se repete.
- **Conferência com o celular**, que não foi tocado:

  | Situação | Celular (`useMobilePage`) | Computador, depois desta rodada |
  | --- | --- | --- |
  | Sair no meio de um envio | "Espere terminar para sair", em qualquer aba e no aviso de caixa fechado | "Espere terminar para sair", em qualquer tela e com o caixa fechado ou conectando |
  | Sair com carrinho | pergunta com as três escolhas | pergunta com as três escolhas (rodada 293) |
  | "Lançar e sair" sem internet | não sai, aviso do pedido guardado | não sai, aviso fixo do pedido guardado |
  | "Sair sem lançar" com outra coisa a conferir | pergunta da espera | pergunta da fila, sem internet |
  | A saída recusada no meio | não fica guardada | não fica guardada |
  | Sair comum, sem carrinho nem espera, com pedido na fila | sai | pergunta, sem internet (resíduo do celular) |

  O celular não tem menu de telas que tire do pedido (o carrinho fica na página inteira), então a troca de tela
  não tem par lá.
- **Organização por domínio** (ADR-015): o Sair é da sessão. A regra pura em
  `src/features/sessao/regras/guardaDeEnvio.js`, o gancho em `src/features/sessao/hooks/useGuardaDeEnvio.js`, a
  pergunta em `src/features/sessao/desktop/SairComPedidosNaFila.jsx`, com o `.css` dela só com os tokens do
  tema (o branco do texto sobre a cor da marca é literal, como nos botões do PDV, por falta de token).

## 4. Arquivos afetados
- `src/pages/desktop/DesktopLayout.jsx` (a guarda de envio: `esperarOEnvio`, `sair`, `sairDoSistema`,
  `sairMesmoAssim`, `antesDeTrocarDeTela`, `comecarEnvio` no contexto do `Outlet`, a pergunta da fila)
- `src/components/desktop/Sidebar.jsx` (a propriedade `antesDeTrocarDeTela` nos itens do menu e no Relatório com
  cadeado)
- `src/features/pdv/hooks/usePdv.js`. Mudou além de avisar o layout dos lançamentos (`comecarEnvio` no `lancar`
  e no `handleFinalizar`), e cada mudança tem o seu porquê:
  - **A assinatura da guarda do Sair**, de `(sair)` para `(ir, { trocaDeTela })`: o menu com itens não lançados
    faz a mesma pergunta do Sair, e a guarda precisa saber o que fazer depois (sair do sistema ou abrir a tela
    tocada) e se é troca de tela, porque só a saída do sistema segue a regra da fila sem internet.
  - **`saidaPedida` no lugar de `saidaDoSistema`**: a saída guardada enquanto a pergunta está aberta deixou de
    ser só a função de sair do sistema e virou `{ ir, doSistema }`, pelo mesmo motivo.
  - **`depoisDeLancar`**: com o pedido na fila, a troca de tela acontece (a pessoa continua no sistema e a fila
    sobe), e a saída do sistema não acontece e mostra o aviso fixo. Antes ele só conhecia a saída do sistema.
  - **`handleFinalizar`**: grava a comanda nova com `gravarComandaVirtual` (no lugar de `persistirVirtual`) e lê o
    `offline` do `updatePending`, para saber se a gravação foi para a fila e contar isso ao layout no `terminar`;
    desde o ajuste da revisão (A-1), usa o que o `terminar` devolve para mostrar o aviso fixo do pedido guardado.
  - **O `terminar` recebe `gravou`** no `lancar` e no `handleFinalizar` (ajuste da revisão, B-3 e A-2): a
    gravação que volta sem a fila derruba a marca de "sem internet" do layout.
  - Saiu o ramo do lançamento em curso da guarda e o aviso `ESPERE_O_LANCAMENTO`, que foram para o layout, porque
    a guarda da Frente de Caixa só existe com a tela de vender desenhada.
- `src/features/pdv/desktop/index.jsx` (uma linha: passa `comecarEnvio` do layout ao `usePdv`)
- Novos: `src/features/sessao/regras/guardaDeEnvio.js` e `.test.js`, `src/features/sessao/hooks/useGuardaDeEnvio.js`
  e `.test.js` (este do ajuste da revisão), `src/features/sessao/desktop/SairComPedidosNaFila.jsx` e `.css`
- Testes: `src/pages/desktop/DesktopLayout.sairEsperaOLancamento.test.jsx` (novo) e
  `src/pages/desktop/DesktopLayout.sairComCarrinho.test.jsx` (dois testes reescritos, que cobravam o defeito)
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md` (seção "O Sair e o menu esperam o lançamento (rodada 334)", e o item da
  rodada 293 que dizia que fora da tela de vender o Sair não espera)

## 5. Critérios de aceite
Os testes citados sem arquivo são de `DesktopLayout.sairEsperaOLancamento.test.jsx`.

1. No meio do "Lançar pedido", com o caixa fechado ou a tela conectando ao caixa, o Sair não sai nem pergunta,
   o aviso diz "O pedido está sendo lançado. Espere terminar para sair.", ninguém sai quando o lançamento volta,
   e o toque seguinte sai uma vez. Prova: os dois casos de "no meio do Lançar pedido, ...: o Sair não sai, pede
   para esperar, e o toque seguinte sai depois que o lançamento volta".
2. O mesmo no meio da gravação do "Finalizar comanda" com o caixa fechado. Prova: "no meio do Finalizar
   comanda, o caixa fecha: ...".
3. Em outra tela, aberta por fora do menu com o lançamento correndo, o Sair espera. Prova: "em outra tela,
   aberta por fora do menu com o lançamento correndo: o Sair espera".
4. Sem internet, o lançamento que vai para a fila com o Sair recusado fora da tela de vender (outra tela, ou o
   caixa fechado) termina com o aviso fixo do pedido guardado, sem "Pedido lançado!", e ninguém sai. Prova: "em
   outra tela, sem internet: ..." e "o caixa fecha no meio, sem internet: ...".
5. No meio do lançamento, o menu não troca de tela e diz "O pedido está sendo lançado. Espere terminar para
   trocar de tela."; terminado, troca na hora. Vale com o caixa fechado e no Relatório com cadeado, que não abre
   a senha. Prova: "no meio do lançamento, o menu não troca de tela ...", "o caixa fecha no meio do lançamento:
   o menu também espera" e "o Relatório com cadeado no meio do lançamento não abre a senha: ...".
6. Na tela estreita, o menu da gaveta fecha a gaveta antes do aviso ou da pergunta. Prova: "a tela estreita: o
   menu da gaveta fecha a gaveta e pede para esperar" e "a tela estreita: o menu da gaveta fecha a gaveta,
   pergunta, e Sair sem lançar abre a outra tela".
7. O menu com item no carrinho pergunta como o Voltar, com as três escolhas, e "Continuar no pedido" fica com o
   item. Prova: "pergunta antes, com as três escolhas, e Continuar no pedido fica com o item".
8. "Sair sem lançar" troca de tela sem gravar; "Lançar e sair" grava e depois troca; nenhum dos dois tira do
   sistema; o lançamento que falha não troca e diz que nada foi salvo. Prova: "Sair sem lançar troca de tela
   ...", "Lançar e sair grava e depois troca de tela ..." e "o lançamento que falha não troca de tela ...".
9. Sem internet, "Lançar e sair" pelo menu grava na fila e troca de tela, com a pessoa no sistema. Prova: "sem
   internet, Lançar e sair pelo menu troca de tela: ...".
10. "Frente de Caixa" tocada de novo com item no carrinho pergunta, em vez de apagar o carrinho calada. Prova:
    "Frente de Caixa tocada de novo com item no carrinho também pergunta, ...".
11. O Relatório com cadeado e item no carrinho pergunta antes; "Lançar e sair" grava e abre a janela da senha.
    Prova: "o Relatório com cadeado e item no carrinho pergunta antes; ...".
12. Com o caixa fechado, a pergunta do menu sai e não troca de tela sozinha quando ele reabre. Prova: "o caixa
    fecha com a pergunta do menu aberta: ...".
13. Sem internet, com pedido guardado neste computador, o Sair pergunta "Sair com pedidos guardados?", diz que
    os pedidos ainda não foram lançados e termina em "Continue no sistema até lá."; "Continuar no sistema" fica,
    "Sair mesmo assim" sai uma vez. Prova: "avisa que os pedidos ainda não foram lançados ..." e "Sair mesmo
    assim sai, uma vez"; as frases em `guardaDeEnvio.test.js`.
14. A pergunta da fila vale em outra tela, no computador que abriu sem internet e depois de um lançamento que
    foi para a fila com o navegador dizendo que há internet. Prova: "vale em outra tela também", "o computador
    que abriu sem internet, ...", "o lançamento foi para a fila com o navegador dizendo que há internet ...".
15. Depois do "Lançar e sair" sem internet (o aviso fixo), o Sair seguinte pergunta pela fila; o "Sair sem
    lançar" da pergunta dos itens também. Prova: "Lançar e sair sem internet: o aviso fixo, e o Sair seguinte
    pergunta pela fila" e "Sair sem lançar da pergunta do carrinho ainda faz a pergunta da fila, ...".
16. O que espera outra coisa não segura o Sair; com internet, a fila sendo enviada também não; a fila vazia
    derruba a marca do lançamento que foi para ela. Prova: "o que espera outra coisa ...", "com internet, a fila
    sendo enviada não segura o Sair, como antes" e "a fila esvaziou: ..."; a conta em `guardaDeEnvio.test.js`.
17. "Sair mesmo assim" com um lançamento no ar pede para esperar. Prova: "Sair mesmo assim com um lançamento
    começado por trás da pergunta também espera".
18. O caminho feliz, sem lançamento e sem fila: o Sair sai na hora, na Frente de Caixa e em outra tela, e o menu
    troca na hora, também depois de lançar. Prova: os três testes de "o caminho feliz, ...".
19. Os casos da rodada 293 continuam: o Sair no meio do "Lançar pedido" e do "Lançar e sair" na tela de vender
    espera, o "Lançar e sair" sai uma vez, sem internet não sai. Com a guarda no layout, "Lançar e sair, depois
    o menu e o Sair" espera e sai uma vez quando o lançamento volta, e "Lançar e sair, depois a tela conectando
    ao caixa e o Sair" espera, a saída pedida desiste e o toque seguinte sai uma vez. Prova:
    `DesktopLayout.sairComCarrinho.test.jsx`, os 33 testes (2 reescritos).

### Vistos falhando antes da correção, pelo motivo certo
- `DesktopLayout.sairEsperaOLancamento.test.jsx`, com o código de antes: 25 dos 31 testes da primeira versão
  falharam. Os do Sair com "expected vi.fn() to not be called at all, but actually been called 1 times" (o
  logout na hora); os do menu com "expected <p></p> to be null" (a tela de clientes aberta no meio do
  lançamento) e "expected <div …(1)></div> to be null" (a janela da senha aberta); os da pergunta do menu com
  "Unable to find ... role "alertdialog"" ou o botão "Lançar e sair"; os da fila com o logout e "Unable to find
  ... "Sair com pedidos guardados?"". Os 6 que passaram são controles: o caminho feliz (3), o que espera outra
  coisa, a fila com internet e a fila que esvaziou.
- O teste da gaveta falhou primeiro pela montagem (o item não entrava na tela estreita); reescrito para estreitar
  a janela no meio do lançamento, falhou pelo motivo certo ("expected <p></p> to be null").
- Os dois testes acrescentados depois falharam também sem a correção: "a tela estreita: ... Sair sem lançar
  abre a outra tela" (a pergunta não aparecia: o menu trocava de tela) e "Sair mesmo assim com um lançamento
  começado por trás da pergunta também espera" (com a recusa tirada do `sairMesmoAssim`, "expected vi.fn() to
  not be called at all, but actually been called 1 times").
- `guardaDeEnvio.test.js`: 4 dos 5 contra um esqueleto vazio (para a falha ser de comportamento, e não de
  import); o que passou é o de "não segura", que o esqueleto devolvia por acaso.
- `DesktopLayout.sairComCarrinho.test.jsx`: os 2 reescritos falharam com o código de antes ("expected <p></p>
  to be null" e o logout na hora); os outros 31 passaram antes e depois.

## 6. Edge cases
- **O lançamento termina com a pessoa em outra tela**: a Frente de Caixa já não está desenhada, mas o
  `finally` do lançamento chama o `terminar` do layout do mesmo jeito; o "Pedido lançado!" some com a tela, e o
  aviso fixo do pedido guardado, que é do layout, aparece.
- **O caixa fecha no meio do "Lançar e sair"**: a saída pedida desiste, como na rodada 293, e o Sair tocado ali
  espera; terminado, o toque seguinte sai (critério 19).
- **O Sair tocado várias vezes no meio**: cada toque mostra o aviso; nenhum fica guardado.
- **Dois lançamentos ao mesmo tempo** não acontecem (o `lancar` recusa com um no ar, e o Finalizar e o Lançar se
  travam desde a integração da rodada 293), mas a guarda conta cada um à parte (um conjunto, e não um sim ou não),
  e o primeiro a voltar não solta a do outro.
- **A pergunta dos itens aberta pelo menu e o Sair**: a pergunta fica por cima do menu (9000), e o Sair não é
  alcançado; "Continuar no pedido" a fecha.
- **A fila esvazia com a pergunta da fila aberta**: ela fica até a pessoa responder; "Sair mesmo assim" sai sem
  nada a perder.
- **Pedido guardado de outro estabelecimento, ou sem carimbo**: não conta (`pendenciasDaSessao` já é só o da
  sessão), como no indicador.
- **A nota fiscal que insiste na fila** (o certificado faltando) não conta como pedido guardado (ajuste da
  revisão, B-3 e A-2): ela fica na fila com internet, e contá-la mantinha a pergunta "Sem internet" com a internet
  de volta. Sem internet, só com a nota na fila, o indicador diz que há pedidos guardados e o Sair sai sem
  perguntar: a conta do indicador continua a do provedor (fora do território), e a do Sair é a do `telaPorSubir`.
- **O Relatório com cadeado na gaveta, com item no carrinho**: a gaveta fica aberta por baixo da pergunta, e
  "Lançar e sair" abre a janela da senha dentro dela.
- **A saída do sistema depois da pergunta dos itens** é a do layout, lida na hora: se a fila encheu enquanto o
  lançamento corria, ainda pergunta pela fila.

## 7. Ordem segura de publicação
Sem migration: é só o deploy do app. Nada no banco muda, e a fila do computador continua a mesma (o que estava
nela antes do deploy sobe como antes). Não há ordem a seguir.

## Resultado do build (2026-12-26)
19 de 19 critérios em sim. Vistos falhando antes da correção, pelo motivo certo (seção 5). Testes novos: 38 (33
no layout e 5 na regra); reescritos: 2 em `DesktopLayout.sairComCarrinho.test.jsx`, que descreviam o defeito.
`npm run lint` sem erro; `npm test` com 833 arquivos e 13852 testes passando; `npm run build` limpo. Sem
migration, sem banco, sem cenário.

## Ajuste da revisão (2026-12-26)
Três achados da revisão de segurança da rodada 334, cada um reproduzido por um verificador adversarial
(gravidade baixa), e dois menores da revisão. Conferidos no código antes da correção; nenhum discordado.

- **A-1. O "Finalizar comanda" sem internet terminava calado.** O `finally` do `handleFinalizar` chamava
  `envio?.terminar({ naFila })` e jogava fora o que ele devolvia (se alguém tentou sair no meio); o `lancar`
  usava. Com o Sair recusado no meio da gravação e o pedido na fila, não aparecia o aviso fixo do pedido
  guardado que este spec e o PDV.md prometem. Agora o `handleFinalizar` usa o retorno: gravado na fila e com
  alguém querendo sair, mostra `textoDeGuardadosSemInternet(1)` fixo pelo `notify` do layout, que aparece também
  com a tela de vender já fora (o caixa fechou no meio).
- **B-3 e A-2 (o mesmo defeito). "Sem internet" com internet.** A marca do lançamento que foi para a fila só caía
  com a conta da fila em zero, e a conta contava a nota fiscal (`emitir_nfce`), que insiste na fila com internet
  quando falta o certificado. A marca nunca caía, e o Sair perguntava "Sem internet, há pedidos guardados..." com
  a internet de volta. Agora:
  - a conta deixa a nota de fora, como o `telaPorSubir` da `CoordenacaoDaCarga`. Ela é feita na fila deste
    computador, na hora do toque (`pedidosPorEnviar(filaOffline.listar(), ...)`), com o `pendenciasDaSessao` de
    `esperaDaFila.js` sobre as operações que não são nota e não esperam outra coisa. O provedor do estado offline
    (`OfflineProvider`, fora do território) não expõe a fila, só os números, e o número dele conta a nota: por
    isso o layout lê a fila, como a `CoordenacaoDaCarga`;
  - a marca cai também quando um lançamento seguinte deste computador volta gravado e sem ir para a fila
    (`terminar({ naFila, gravou })`): a internet voltou, mesmo que o reenvio ainda não tenha passado. O que
    falha não mexe nela;
  - a marca virou um ref lido na hora do toque (`foiParaAFila()`), e não um estado: a saída que a Frente de
    Caixa guarda é chamada logo depois do lançamento, antes de o layout redesenhar, e leria a marca de antes. A
    queda pela conta em zero é conferida a cada desenho, e não só quando o número muda.
- **B-2. "Sair mesmo assim" saía sem olhar o carrinho.** O teclado chega na tela de vender por trás da pergunta
  da fila (o F2 põe o foco na busca e o F9 toca no "Lançar pedido" pelo `useAtalhosDeTecla`, que escuta a janela
  inteira; o Enter na busca e o leitor de código de barras põem o item), e o item sumia calado. **Escolha: a
  guarda da Frente de Caixa.** Depois de conferir o lançamento em curso, o `sairMesmoAssim` faz
  `if (guardaDeSaida.current?.(logout)) return; logout();`: com item no carrinho, a pergunta dos itens, com a
  saída direta, sem repetir a pergunta da fila (a pessoa já respondeu a ela). A outra saída sugerida, os atalhos
  F2 e F9 ignorarem a tecla com janela aberta, fecharia só esses dois caminhos: o leitor e o Enter na busca, com
  o foco já nela, continuariam pondo item por trás da pergunta. Mexeria também no comportamento das outras
  janelas da Frente de Caixa. A guarda fecha todos: o que chegar ao carrinho por trás da pergunta é perguntado.
- **Menor: o resíduo do delivery.** O "Abrir pedido" do aviso de pedido novo do delivery também tira a pessoa da
  Frente de Caixa sem passar pela guarda. Registrado em Resíduos com o caminho de correção, sem tocar no
  `ProvedorPedidosDelivery.jsx` (rodada 335).
- **Menor: a seção de arquivos** diz agora o que mudou no `usePdv.js` além de avisar o layout, e por quê (seção 4).
- **Segurança multi-estabelecimento.** A conta lê a fila deste computador, que pode guardar operações de outro
  estabelecimento (origem compartilhada): só contam as do carimbo da sessão (`estabelecimentoDaqui`, o mesmo com
  que a fila carimba e o reenvio filtra), e as sem carimbo não contam. Nada da fila aparece na tela: ela só decide
  se a pergunta aparece.

### Critérios do ajuste
Os testes citados sem arquivo são de `DesktopLayout.sairEsperaOLancamento.test.jsx`.

20. No meio da gravação do "Finalizar comanda", sem internet, o Sair recusado termina com o aviso fixo do pedido
    guardado, e ninguém sai, na tela de vender e com o caixa fechado no meio; sem ninguém querer sair, nenhum
    aviso fixo. Prova: os dois casos de "no meio do Finalizar comanda, sem internet, ...: o Sair recusado termina
    com o aviso fixo do pedido guardado" e "no meio do Finalizar comanda, sem internet e sem ninguém querer sair:
    nenhum aviso fixo, a conta abre".
21. A nota fiscal que insiste na fila não segura o Sair com a internet de volta (com a conta do provedor, o
    `pendenciasDaSessao` de verdade, ainda em 1 por causa dela), e sozinha na fila, sem internet, também não.
    Prova: "a nota fiscal que insiste na fila não segura o Sair com a internet de volta: o pedido do lançamento
    subiu" e "só a nota fiscal na fila, sem internet: ..."; a conta em `guardaDeEnvio.test.js`, "os pedidos por
    enviar são os da fila da sessão (a conta de pendenciasDaSessao), sem a nota fiscal".
22. A marca do lançamento que foi para a fila cai quando um lançamento seguinte é gravado sem ir para a fila,
    antes de o reenvio passar; o lançamento que falha não a derruba. Prova: "uma gravação seguinte do computador
    volta sem a fila: ..." e "a gravação seguinte que falha não derruba a marca: o Sair ainda pergunta";
    `src/features/sessao/hooks/useGuardaDeEnvio.test.js`, os 4 testes.
23. O que espera outra coisa continua fora da conta, contado na fila de verdade: a mensalidade e alguém do caixa
    entrar. Prova: os dois casos de "o que espera outra coisa (%s) não segura o Sair ..."; "o que espera outra
    coisa não conta: a mensalidade, o login de outro estabelecimento, ou quem grava" em `guardaDeEnvio.test.js`.
24. "Sair mesmo assim" com item posto por trás da pergunta da fila faz a pergunta dos itens; "Sair sem lançar"
    sai uma vez, sem repetir a pergunta da fila; "Lançar e sair" sem internet guarda o pedido, não sai e mostra o
    aviso fixo; "Continuar no pedido" fica com o item. Prova: os três testes de "Sair mesmo assim com um item
    posto por trás da pergunta ...".
25. Os testes da pergunta da fila contam a fila de verdade deste computador (as operações guardadas com o
    carimbo do estabelecimento), e o contexto leva a conta do provedor feita pelo `pendenciasDaSessao` de
    `esperaDaFila.js`, e não um número posto à mão. Prova: os auxiliares `guardarNaFila` e `contaDaFila` do
    arquivo de teste; os testes da pergunta da fila de antes, reescritos assim, passam antes e depois.
26. O spec registra o resíduo do "Abrir pedido" do delivery com o caminho de correção, e a seção de arquivos diz o
    que mudou no `usePdv.js` e por quê. Prova: Resíduos e seção 4.

### Vistos falhando antes da correção, pelo motivo certo
- `DesktopLayout.sairEsperaOLancamento.test.jsx`: 10 testes novos e um caso a mais no "o que espera outra coisa".
  Com o código de antes, 8 falharam: os dois do "Finalizar comanda" com "Unable to find an accessible element
  with the role "alert"" (o aviso fixo não aparecia); os três do "Sair mesmo assim" com o logout na hora
  ("expected vi.fn() to not be called at all, but actually been called 1 times") ou sem a pergunta dos itens
  ("Unable to find ... "Lançar e sair"" e "... "Continuar no pedido""); os dois da nota fiscal e o da gravação
  seguinte com "expected <div class="sair-com-fila" …> to be null" (a pergunta "Sem internet" com internet).
  Passaram os controles: o "Finalizar comanda" sem ninguém querer sair, a gravação que falha e os dois casos do
  "o que espera outra coisa". O da gravação que falha foi reescrito uma vez: a primeira versão falhava porque o
  item da gravação que falhou fica no carrinho e a pergunta dele vem antes da da fila, e não pelo defeito.
- `useGuardaDeEnvio.test.js` (novo): 3 dos 4 falharam com "result.current.foiParaAFila is not a function". A
  marca virou leitura na hora do toque, e os testes a cobram por ela; a falha é da forma nova, e a prova do
  comportamento é a do layout (critério 22). O quarto (o `terminar` devolve quem quis sair) passa antes e depois.
- `guardaDeEnvio.test.js`: 3 dos 6 falharam com o código de antes ("expected +0 to be 2" e "expected false to be
  true"), pela assinatura nova (a conta recebe a fila; a pergunta, o número já contado). A prova do
  comportamento também é a do layout (critério 21).

### Resultado do ajuste
7 de 7 critérios do ajuste (20 a 26) em sim, e os 19 de antes continuam (os testes deles passam, os da fila
reescritos para contar a fila de verdade). Testes novos: 16 (11 no layout, 4 no gancho, 1 na regra); reescritos:
os da pergunta da fila no layout e 3 na regra. `npm run lint` sem erro; `npm test` com 834 arquivos e 13868
testes, 13867 passando e 1 que estourou o tempo (`manuaisRotulosGuard.test.js`, 5282 ms contra 5000 ms, com a
máquina carregada por outras sessões; passa sozinho, junto dos guardas de travessão e de emoji, e não lê nada do
que este ajuste mudou); `npm run build` limpo. Sem migration, sem banco, sem cenário.

## Resíduos
- **O Sair comum do celular com pedido na fila** (sem carrinho e sem espera, sem internet) ainda sai sem
  perguntar (`useMobilePage.pedirSair`). O computador agora pergunta. Igualar pede uma rodada do celular, que
  não é deste território; a regra pronta para reusar é `filaSeguraASaida`.
- **A navegação que não passa pelo menu** (a ação de um aviso do Jarvas, `JarvasPanel.jsx`, o Voltar do
  navegador, e o "Abrir pedido" do aviso de pedido novo do delivery) não espera o lançamento nem pergunta pelos
  itens não lançados. O do delivery é `ProvedorPedidosDelivery.aoAbrirPedido`, que faz
  `navigate(ROTA_DELIVERY)` por fora do layout: com item no carrinho da Frente de Caixa, o carrinho some sem
  pergunta (achado da revisão). O arquivo é da rodada 335, em paralelo, e não foi tocado aqui. Caminho de
  correção para a integração: o aviso chamar a guarda do layout pelo mesmo `antesDeTrocarDeTela(ir)` do menu,
  com `ir` sendo o `navigate(ROTA_DELIVERY)`. Como o provedor fica por fora do `DesktopLayout` (na rota `/app`
  ele o envolve), o layout registra a guarda na central do delivery (um `registrarAntesDeTrocarDeTela`, como o
  `registrarGuardaDeSaida` do `Outlet`), e o `aoAbrirPedido` a consulta antes de navegar; sem guarda registrada
  (o Palm), navega como hoje. O Sair continua esperando, porque a
  guarda é do layout. Segurar esses caminhos pediria o `useBlocker` do roteador, que só funciona com o roteador
  de dados (os três arquivos de teste do layout montam com o `MemoryRouter`) e seguraria toda troca de rota,
  inclusive as que o próprio sistema faz; fica para uma rodada própria, se o dono quiser.
- **O Sair no meio do pagamento** (a venda gravando no "Confirmar" da conta) não espera: é outra gravação, fora
  do TD086, e `useFinalizarPagamento` é da rodada 331.
- **O manual de vendas** (`src/features/manuais/conteudo/vendas.js`, linha 40) fala do Voltar e do Sair. Texto
  sugerido para a integração, conferindo com o guarda dos manuais: "O item só vai para a cozinha depois de
  “Lançar pedido”. Se tocar em “Voltar”, em “Sair” ou em outro item do menu, com itens ainda não lançados, o
  sistema pergunta antes de apagar: “Lançar e sair”, “Sair sem lançar” ou “Continuar no pedido”. Enquanto o
  pedido está sendo lançado, o Sair e o menu pedem para esperar. Sem internet, o pedido fica guardado para
  enviar e só vai para a cozinha quando a internet voltar, com alguém no sistema: o Sair pergunta antes, com
  “Continuar no sistema” ou “Sair mesmo assim”."
- **`persistirVirtual`** continua no retorno do `usePdv` sem uso fora dele (o `handleFinalizar` passou a usar
  `gravarComandaVirtual`, para saber se a comanda foi para a fila). Tirar é faxina, fora do pedido.
- **O backlog** (TD086) é da integração: marcar como resolvido, com a ressalva dos resíduos acima.
