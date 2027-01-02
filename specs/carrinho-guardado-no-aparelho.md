# Rodada 314, o pedido que o garçom está montando no celular não some ao recarregar a página

## 1. Escopo
No celular (o app do garçom em `/palm`), o pedido que o garçom está montando antes de escolher a comanda (o
carrinho) vivia só na memória da tela (`useMobilePage`, `useState`). Ele sumia ao recarregar a página, fechar o
navegador, a bateria acabar, tocar em "Verificar de novo" no aviso de caixa fechado ou no botão "Sem internet,
lançar pelo Wi-Fi do caixa". Desde a rodada 281 o pedido em espera não some mais; o carrinho ficou de fora (achado
C27 da varredura de 2026-12-17, resíduo da rodada 281). Decisão do dono em 2026-12-26 ("Guardar o carrinho
também?", resposta "Guardar, numa rodada"), com a mesma validade de 2 horas. O que muda:

- **O carrinho é guardado no aparelho a cada mudança** (pôr item, mudar a quantidade, tirar item, limpar), na
  hora, sem esperar a página fechar. A chave é por estabelecimento e por pessoa, o mesmo dono das esperas: o
  estabelecimento do token da sessão e a conta do token, que tem de ser a de quem está na tela. O conteúdo é
  carimbado com os dois.
- **Ele volta quando a mesma pessoa abre o celular de novo no mesmo estabelecimento**, e a tela diz "O pedido que
  você estava montando voltou. Confira e lance, ou limpe o carrinho." (o convite de limpar é do ajuste da revisão,
  seção 13). Com espera que também voltou, as duas coisas saem num aviso só ("1 pedido em espera voltou. Revise e
  envie. O pedido que você estava montando voltou. Confira e lance, ou limpe o carrinho."). Outra pessoa, ou outro
  estabelecimento, no mesmo aparelho, nunca vê o carrinho de quem saiu.
- **Validade de 2 horas da última mudança**, a mesma da espera. O carrinho mais velho que isso não volta, sai do
  aparelho, e a tela diz "O pedido que você estava montando tinha mais de 2 horas e foi descartado." A cada
  leitura, os carrinhos vencidos de qualquer pessoa saem do aparelho.
- **Quando o carrinho vira lançamento, ele sai do aparelho na hora, pela camada de dados.** Lançado na comanda
  (chegou ao banco, ou à fila do aparelho sem internet), ele sai na chave do dono pego no começo do lançamento,
  mesmo que a tela saia no meio. Posto em espera (ou juntado às esperas pelo "Revisar e lançar todos"), ele sai do
  aparelho antes de a espera ser gravada. Nada vai duas vezes para a cozinha por causa dele.
- **Sair com o carrinho montado:** a pergunta do carrinho da rodada 293 continua sendo a primeira na tela
  principal ("1 item ainda não foi lançado", com "Lançar e sair", "Sair sem lançar" e "Continuar no pedido"), mas
  agora diz a verdade: "Se você sair sem lançar, ele fica guardado neste celular só para você e volta quando você
  entrar de novo, por até 2 horas." "Sair sem lançar" não apaga mais o carrinho. A pergunta de sair que conta as
  esperas também conta o carrinho: "Sair com 1 pedido em espera e um sendo montado?", e a explicação conta os dois
  ("Eles ainda não foram para a cozinha. Ficam guardados..."). No aviso de caixa fechado, onde a pergunta do
  carrinho não vem, sair com o carrinho montado abre a pergunta de sair ("Sair com um pedido sendo montado?"),
  sem "Revisar e enviar".
- **Só o necessário vai para o aparelho**: a hora da última mudança e, de cada item, os mesmos campos que a espera
  guarda (código do produto, nome, preço, quantidade, categoria, se vai para a produção, as escolhas e a
  observação). Nada do resto do produto, nada de senha, token ou documento de cliente.
- **Dado estragado não derruba a tela**: o item que não dá para usar fica de fora, o carrinho sem item bom não
  volta, e o que não é carrinho volta como nada.
- **Sem conseguir guardar** (aparelho sem espaço, armazenamento bloqueado, ou o login do navegador de outra conta
  com o carrinho mudando), a tela avisa uma vez ("Não deu para guardar neste celular o pedido que você está
  montando. Lance antes de sair ou recarregar."), e as perguntas de sair dizem que ele pode se perder, em
  vermelho, em vez de prometer que fica. A espera já guardada nunca é tirada do lugar pelo carrinho.
- **Manual do celular** (`src/features/manuais/conteudo/celular.js`): o passo de sair não diz mais que "Sair sem
  lançar" apaga o carrinho, e o artigo de lançar ganhou a seção "Se a página recarregar no meio do pedido".

## 2. Fora de escopo
- **O carrinho do PDV rápido** (o módulo "Frente de Caixa" dentro da aba Mais, `usePdvCelular`): é a venda do
  balcão, outro carrinho, com outro fluxo. O pedido desta rodada é o do garçom.
- **A comanda escolhida em "Adicionar itens"** (achado C28): o número não é guardado, como já não era lembrado na
  tela (`abrirModalLancar` zera comanda, mesa e nome).
- **Conferir o carrinho que volta contra o cardápio de agora** (produto pausado, que acabou, ou preço mudado
  depois de ir para o carrinho): ver os resíduos.
- **O delivery, o computador, a sessão e a cópia offline** não mudam. A Frente de Caixa do computador continua com
  o carrinho só na tela.
- Sem migration, sem banco, sem função de borda, sem cenário de banco, sem custo.
- Notas de atualização, backlog e registros do loop ficam com a integração.

## 3. Origem e decisões
- Decisão do dono em 2026-12-26: guardar o carrinho, numa rodada, com o desenho e a validade de 2 horas da espera.
  Resíduo "O carrinho montado continua só na tela" da rodada 281 (`specs/espera-guardada-no-aparelho.md`, seção 8)
  e achado C27 da varredura de 2026-12-17.
- **Reproduzido antes de corrigir**: com esqueletos vazios das peças novas (para a falha ser de comportamento, e
  não de import), 59 dos 66 testes novos da construção falharam pelo motivo certo: nada era gravado no aparelho,
  nada voltava ao remontar a tela, "Sair sem lançar" apagava o carrinho, as perguntas diziam "eles somem do
  pedido" e não contavam o pedido sendo montado, e o manual ainda dizia que o carrinho é apagado.
- **Decisão: reaproveitar, e não copiar, as peças das esperas.** A rodada 281 tinha a chave, o dono, o carimbo, a
  validade, a limpeza das vencidas e a regravação quando a cota estoura, tudo escrito para a lista de esperas.
  Elas saíram genéricas, sem mudar o que as esperas fazem:
  - regra (`regras/esperasGuardadas.js`): `itensParaGuardar`, `itensDoGuardado` e `foraDaValidade`, usados pelas
    esperas e pelo carrinho;
  - dados (`dados/esperasGuardadas.js`): `lerDoDono` (o carimbo), `gravarDoDono`, `regravarSo` (a regravação só
    do que continua valendo, agora para qualquer chave) e `limparSemNadaValido` (a limpeza das vencidas por
    prefixo); o dono é o mesmo `donoDasEsperas`;
  - gancho: o caminho do `useEsperasGuardadas` (ler quando o dono aparece, juntar o que a tela fez antes, gravar a
    cada mudança conferindo o dono, regravar quando ele volta, deixar só o que continua igual com o login de outra
    conta) virou `useGuardadoNoAparelho`, e `useEsperasGuardadas` e `useCarrinhoGuardado` são as duas pontas dele.
  Os 86 testes das esperas da rodada 281 (regra, dados, gancho e tela) continuaram verdes, sem mudar uma linha
  deles.
- **Decisão: uma chave própria para o carrinho** (`kora.carrinho.v1:<estabelecimento>:<conta>`), e não um campo
  dentro da chave das esperas. Com uma chave só, toda retirada de espera (a enviada, a última que leva a chave
  junto, a regravação filtrada na cota) teria de cuidar de não levar o carrinho, e a leitura das vencidas apagaria
  a chave com carrinho válido e sem espera. Separadas, uma não mexe na outra, e as provas das esperas continuam as
  mesmas.
- **Decisão de prioridade na cota: a espera vem antes do carrinho.** A espera é um pedido pronto, com comanda,
  muitas vezes mais de um, que o garçom prometeu mandar; o carrinho é um pedido só, que está na frente dele na
  tela. Na prática:
  - a gravação do carrinho que falha só mexe na chave dele, nunca na das esperas, e o carrinho velho sai do
    aparelho (a versão velha traria de volta só parte do pedido, a mesma regra da espera que mudou na rodada 281;
    fica só se for a mesma versão, como quando o dono volta e a tela grava de novo);
  - o carrinho sai do aparelho antes de virar espera (`tirarCarrinhoDoAparelho` em `porEmEspera` e no "Revisar e
    lançar todos"), para a espera nova ocupar o lugar dele. Toda espera que cresce vem do carrinho, então a espera
    nova cabe onde o carrinho cabia. A chamada explícita é a garantia, e não a ordem dos ganchos. No ajuste 1 da
    revisão o gancho do carrinho passou a ser declarado depois do das esperas (a gravação dele roda depois), e
    os dois testes de gancho no limite do aparelho falham sem a chamada explícita (seção 11).
- **Decisão: a versão do carrinho é a hora da última mudança, sempre crescente.** O lançamento tira do aparelho só
  a mesma versão que levou, e a falha de gravação (ou o login de outra conta) só deixa no aparelho a mesma versão
  da tela. Dois toques no mesmo milissegundo davam a mesma hora (achado na suíte inteira): a versão agora é a hora
  de agora ou a anterior mais um, o que for maior.
- **Decisão: a validade conta da última mudança, e só voltar não renova.** Ao abrir, a tela regrava o carrinho que
  voltou com a hora que ele tinha; cada toque depois disso renova.
- **Decisão: as perguntas de sair (a mudança de desenho que o pedido não previa).** O pedido desta rodada dizia
  que o carrinho "entra na mesma pergunta de sair (que já conta as esperas)". A rodada 293 já tinha criado a
  pergunta do carrinho, com "Lançar e sair", que é a ação que resolve o carrinho e espelha o Voltar do computador.
  Juntar as duas numa pergunta só pediria dois botões principais ("Lançar e sair" e "Revisar e enviar") lado a
  lado. Ficou assim:
  - na tela principal, a pergunta do carrinho continua a primeira, agora dizendo que ele fica guardado; com espera,
    "Sair sem lançar" leva à pergunta das esperas, que diz que há um pedido sendo montado e conta ele junto;
  - no aviso de caixa fechado (onde não dá para lançar e a pergunta do carrinho não vem), a pergunta de sair que
    conta as esperas aparece também só com o carrinho ("Sair com um pedido sendo montado?"), porque ele ainda não
    foi para a cozinha, como a espera. Isto muda a borda da rodada 293 em que o Sair do caixa fechado não
    perguntava pelo carrinho: antes o carrinho se perdia ali de qualquer jeito; agora ele fica, e a pessoa é
    avisada.
- **Decisão: "Sair sem lançar" fica com o nome e deixa de ser vermelho quando o carrinho está guardado.** O nome
  continua certo (sai sem lançar). O vermelho era de "perde o pedido"; ele só volta quando o celular não conseguiu
  guardar, como o "Sair mesmo assim" da pergunta das esperas.
- **Decisão: o item que volta ganha uma chave de lista nova** (`_key`), como o que entra pelo toque. A chave de
  lista não vai para o aparelho.
- **Decisão: organização por domínio** (ADR-015). Regra pura em `src/features/comandas/regras/carrinhoGuardado.js`
  e dados em `src/features/comandas/dados/carrinhoGuardado.js`, ao lado das esperas; o gancho em
  `src/pages/mobile/hooks/`.
- CLAUDE.md, Segurança: um estabelecimento nunca vê nada de outro, e nada sensível sai sem precisar. ADR-013 e
  `src/lib/offline/snapshot.js`: o cache do aparelho é carimbado com o estabelecimento.

## 4. Arquivos afetados
- `src/features/comandas/regras/carrinhoGuardado.js` (novo: o que vai, o que volta, juntar, os textos) e o teste
- `src/features/comandas/regras/esperasGuardadas.js` (as peças genéricas da regra; a pergunta de sair conta o
  carrinho)
- `src/features/comandas/dados/carrinhoGuardado.js` (novo: chave, ler, guardar, deixar se igual, tirar) e o teste
- `src/features/comandas/dados/esperasGuardadas.js` (as peças genéricas dos dados, sem mudar o que as esperas
  fazem)
- `src/pages/mobile/hooks/useGuardadoNoAparelho.js` (novo: o caminho comum, que nasceu nas esperas)
- `src/pages/mobile/hooks/useEsperasGuardadas.js` (passa a usar o caminho comum)
- `src/pages/mobile/hooks/useCarrinhoGuardado.js` (novo)
- `src/pages/mobile/hooks/useMobilePage.js` (o carrinho pelo gancho, o aviso da volta, o aviso de que não
  guardou, a retirada pela camada de dados ao lançar e ao pôr em espera, o Sair no caixa fechado, o "Sair sem
  lançar" que não apaga)
- `src/pages/mobile/hooks/useMobilePage.carrinhoGuardado.test.jsx` (novo)
- `src/pages/mobile/sheets/lancamento/SairComCarrinho.jsx` e `.css` (o texto que não promete o que não fez)
- `src/pages/mobile/sheets/comanda/SairComEsperas.jsx` (o pedido sendo montado na pergunta)
- `src/pages/MobilePage.jsx` (três propriedades: o carrinho e o "guardado" para as duas perguntas)
- `src/pages/MobilePage.carrinhoGuardado.test.jsx` (novo)
- `src/pages/MobilePage.sairComCarrinho.test.jsx` (dois casos da rodada 293 que cobravam o comportamento antigo)
- `src/features/manuais/conteudo/celular.js` e `celular.esperas.test.js`
- este spec
- No ajuste 1 da revisão (seção 11): `regras/esperasGuardadas.js` (o item do pedido da mesa não vai para o
  aparelho), `regras/carrinhoGuardado.js` (o aviso do pedido da mesa e a comanda do lançamento),
  `dados/carrinhoGuardado.js` (marcar e desmarcar o lançamento), `useCarrinhoGuardado.js`, `useMobilePage.js`
  (marca antes de gravar, desmarca no erro, aviso mais longo, ordem dos ganchos), os testes deles e o manual.
- No ajuste da revisão (seção 13): `regras/carrinhoGuardado.js` (as marcas no carrinho, os avisos da volta, a
  linha fixa, a pergunta de sair com o pedido da mesa, "na comanda Balcão"), `regras/esperasGuardadas.js` (a
  explicação de sair com o pedido da mesa), `dados/carrinhoGuardado.js` (`marcarCarrinhoLevadoAoCaixa`),
  `useCarrinhoGuardado.js` (marcas e `avisoDaVoltaMostrado`), `useMobilePage.js`, `MobilePage.jsx` (o botão do Wi-Fi
  marca, as perguntas de sair e a linha fixa), `CarrinhoSheet.jsx`, `LancarSheet.jsx` e `lancamento.css` (a linha
  fixa), `SairComCarrinho.jsx` e `SairComEsperas.jsx`, o manual, os testes deles e a sonda da junção
  (`src/pages/MobilePage.pedidoDaMesaRecarregar.test.jsx`, que agora está na branch).

## 5. Critérios de aceite
1. O carrinho é guardado no aparelho a cada mudança, sem esperar a página fechar, e limpar o carrinho limpa o
   aparelho. Prova: "é guardado no aparelho a cada mudança, sem esperar a página fechar" (gancho); "o que é
   guardado volta para o mesmo dono" e "carrinho vazio apaga a chave, em vez de deixar sobra no aparelho"
   (dados). Vistos falhando antes.
2. Recarregar, fechar e abrir o navegador, o "Verificar de novo": o carrinho volta, e a tela diz. O item que volta
   continua sendo o mesmo item (o próximo toque soma). Com espera, um aviso só. Prova: "recarregar a página (ou
   fechar e abrir) traz o carrinho de volta, e a tela diz" e "volta junto com as esperas, num aviso só" (gancho);
   "o pedido continua no carrinho depois de recarregar a página, com o aviso" (tela); "quando ele volta, ou quando
   foi descartado por ter passado de duas horas" (regra). Vistos falhando antes.
3. Outra pessoa no mesmo aparelho não vê o carrinho de quem saiu, e ele volta para quem o montou. Prova: "outra
   pessoa no mesmo aparelho não vê o carrinho de quem saiu, e ele volta para quem o montou" (gancho); "outra
   pessoa, ou outro estabelecimento, não lê o carrinho de quem guardou", "cada pessoa tem a sua chave: guardar o
   de uma não apaga o da outra" e "o carimbo de dentro também é conferido" (dados). Vistos falhando antes.
4. Outro estabelecimento no mesmo aparelho não vê o carrinho. Prova: "outro estabelecimento no mesmo aparelho não
   vê o carrinho" (gancho, que confere antes que o carrinho estava guardado na outra loja) e o par de dados do
   critério 3. Vistos falhando antes.
5. Com o login do navegador de outra conta, ou sem estabelecimento, nada é lido nem gravado, e a tela não promete
   guardar. Prova: "com o token de outra conta no navegador (outra aba entrou), não lê nem grava o carrinho de
   ninguém" (gancho), visto falhando antes; "sem dono, nem guarda nem lê" e "a chave do carrinho no aparelho"
   (dados), guardas. O dono é o mesmo das esperas, coberto pelos testes de `donoDasEsperas` da rodada 281.
6. O carrinho vence 2 horas depois da última mudança: não volta, sai do aparelho, e a tela diz; o relógio mexido
   para a frente também não volta; cada mudança renova a hora, e só voltar não renova; os vencidos de outras
   pessoas saem a cada leitura. Prova: "o carrinho de mais de duas horas não volta e diz que venceu, também com o
   relógio do aparelho mexido" (regra); "o carrinho vencido não volta, diz que venceu, e a chave sai do aparelho"
   e "ler apaga do aparelho os carrinhos vencidos de outras pessoas, e deixa os válidos" (dados); "o carrinho
   guardado há mais de duas horas não volta, e a tela diz que foi descartado" e "cada mudança renova a hora"
   (gancho). Vistos falhando antes.
7. Lançado na comanda, o carrinho sai do aparelho, também sem internet (foi para a fila do aparelho); o lançamento
   que falha deixa o carrinho guardado. Prova: "lançado na comanda, ele sai do aparelho, e recarregar não traz de
   novo", "sem internet, o lançamento que vai para a fila do aparelho também tira o carrinho" e "o lançamento que
   falha deixa o carrinho guardado" (gancho); "lançar o pedido tira o carrinho do aparelho: recarregar não traz de
   novo" (tela). Vistos falhando antes (cada um confere antes que o carrinho estava no aparelho).
8. A tela que sai no meio do lançamento não deixa no aparelho o carrinho que o lançamento mandou: a tela nova
   abre sem ele, sem aviso, e a cozinha recebe uma vez. Prova: "a tela que sai no meio do lançamento não deixa no
   aparelho o carrinho que o lançamento mandou" (gancho: Suco no carrinho, lançamento na comanda 12 segurado, a
   tela sai, o carrinho ainda está no aparelho, o lançamento termina, o aparelho fica vazio, a tela nova volta
   sem nada e a comanda foi aberta uma vez). Visto falhando antes, e de novo com a linha da retirada pela camada
   de dados tirada do `handleLancar` (o carrinho ficava no aparelho); código restaurado. "tira só a mesma versão"
   e "não lança, sem dono não mexe em nada, não mexe em outra pessoa nem nas esperas" (dados).
9. Posto em espera, ou juntado às esperas pelo "Revisar e lançar todos", o carrinho sai do aparelho na hora e a
   espera fica no lugar dele. Prova: "posto em espera, ele sai do aparelho na hora e a espera fica no lugar dele"
   e "juntado às esperas pelo lançamento (Revisar e lançar todos), ele também sai do aparelho" (gancho). Vistos
   falhando antes.
10. A espera vem antes do carrinho na cota: a gravação do carrinho que falha não mexe nas esperas e tira o
    carrinho velho; com o aparelho no limite, a espera nova cabe no lugar do carrinho. Prova: "cota cheia: a
    gravação do carrinho que falha não mexe nas esperas guardadas, e tira do aparelho o carrinho velho", "com o
    aparelho no limite, o pedido posto em espera cabe no lugar do carrinho que sai antes" e "cota cheia com o
    mesmo carrinho (o dono que volta): o que já está no aparelho fica" (dados); "aparelho sem espaço: a espera já
    guardada não se perde, o carrinho que não cabe sai do aparelho, e a tela avisa" e "com o aparelho no limite, o
    pedido posto em espera ocupa o lugar do carrinho" (gancho). Vistos falhando antes. "armazenamento bloqueado:
    guardar diz que não guardou e não lança" (dados), guarda.
11. Sem conseguir guardar, a tela avisa uma vez e a pergunta de sair com itens no carrinho diz que ele pode se
    perder, sem prometer. Prova: "sem conseguir guardar o carrinho, a tela avisa e a pergunta de sair não promete
    que ele fica" (tela); "quando não deu para guardar" e "na pergunta de sair com itens no carrinho, só promete
    guardar quando o celular guardou" (regra). Vistos falhando antes.
12. Com o login do navegador de outra conta, o carrinho que muda sai do aparelho; quando o login volta a ser da
    pessoa, o carrinho da tela é gravado de novo. Dois toques no mesmo milissegundo são duas versões. Prova:
    "quando o login do navegador volta a ser da pessoa, o carrinho da tela é gravado de novo" (gancho) e "deixar o
    carrinho só se for o da tela" (dados, quatro casos), vistos falhando antes; "dois toques no mesmo milissegundo
    ainda são duas versões" (gancho), visto falhando com a versão antiga (`Date.now()` só) e passando com a nova.
13. Sair com o carrinho na tela principal pergunta antes; a pergunta diz que ele fica guardado; "Sair sem lançar"
    sai e o carrinho volta para a mesma pessoa. Prova: "Sair com o carrinho: a pergunta diz que ele fica guardado,
    e Sair sem lançar sai e ele volta para a mesma pessoa" (tela) e "pergunta antes; Sair sem lançar sai e deixa o
    carrinho guardado para a mesma pessoa" (gancho), vistos falhando antes; "pergunta antes, com as três escolhas
    do Voltar, e não sai" (`MobilePage.sairComCarrinho.test.jsx`, rodada 293, com o texto novo).
14. "Sair sem lançar" com espera leva à pergunta de sair que conta as esperas e diz que há um pedido sendo
    montado, contando ele junto. Prova: "Sair sem lançar com pedido em espera: a pergunta de sair conta as esperas
    e diz que há um pedido sendo montado" (tela) e "o título diz que há um pedido sendo montado, com ou sem
    espera" e "a explicação conta o pedido sendo montado junto, e só promete guardar quando o celular guardou"
    (regra), vistos falhando antes; "Sair sem lançar, com pedido em espera, ainda pergunta pela espera antes de
    sair" (rodada 293, com o título novo).
15. No aviso de caixa fechado, sair com o carrinho montado pergunta, sem oferecer revisar, e "Sair mesmo assim"
    sai com o carrinho guardado; o aviso da volta espera o caixa abrir. Prova: "no aviso de caixa fechado, Sair
    com o pedido sendo montado pergunta, sem oferecer revisar" (tela), "no aviso de caixa fechado, Sair com o
    pedido sendo montado também pergunta" e "com o caixa fechado ao abrir, o aviso do carrinho que voltou espera o
    caixa abrir" (gancho). Vistos falhando antes.
16. Só o necessário vai para o aparelho. Prova: "guarda só a hora e, de cada item, o que a comanda usa, como a
    espera", "o carrinho sem hora recebe a de agora" (regra) e "guarda só o necessário: nada do produto que a
    comanda não usa, nada de senha, token ou documento" (dados, confere o texto gravado inteiro). Vistos falhando
    antes. "carrinho vazio, ou o que não é carrinho, não vai para o aparelho" (regra), guarda.
17. Dado estragado não derruba a tela. Prova: "dado estragado não lança: o item ruim sai, e o carrinho sem item
    bom não volta" (regra), "dado corrompido no aparelho não derruba a tela" e "o item estragado no aparelho fica
    de fora, e o resto volta" (gancho), vistos falhando antes; "dado corrompido no aparelho não lança e volta
    vazio" (dados), guarda.
18. O carrinho que a tela montou antes de saber de quem era se junta ao que voltou, sem linha repetida. Prova:
    "sem nada na tela, vale o que voltou; sem nada guardado, vale a tela" e "o mesmo item soma a quantidade, a
    escolha diferente vira outra linha, e a hora é a da tela" (regra). Vistos falhando antes.
19. As esperas da rodada 281 continuam iguais com as peças genéricas. Prova: os testes das esperas (regra, dados,
    gancho e tela) e o "ler o carrinho não mexe nas esperas guardadas" (dados), verdes.
20. O manual diz que o carrinho fica guardado, por quanto tempo, para quem, que volta com aviso, e que "Sair sem
    lançar" não apaga mais. Prova: os dois casos novos de `celular.esperas.test.js`, vistos falhando antes; as
    conferências dos rótulos entre aspas dos manuais (`conteudoParte2.test.js`, `manuaisRotulosGuard.test.js`),
    verdes.
21. Texto de tela sem travessão e sem emoji, cor só do tema. Prova: `travessaoGuard.test.js`,
    `emojiGuard.test.js` e `inlineStyleGuard.test.js` verdes.

## 6. Edge cases
- **O dono só aparece depois do primeiro desenho** (token lido depois): o que a tela montou até ali se junta ao
  que voltou (`juntarCarrinhos`), e nada é gravado antes da leitura.
- **O dono muda sem a tela remontar** (não acontece hoje: toda saída remonta a tela): o carrinho do anterior não
  passa para o novo; vale o guardado do novo.
- **Token ilegível por um instante, ou de outra conta**: o carrinho da tela fica e a gravação para. Sem mudança, o
  aparelho continua certo. Se ele muda nesse meio tempo, o velho sai do aparelho e a tela avisa que não guardou.
  Quando o dono volta, o carrinho é gravado de novo, mesmo sem mudança.
- **Item com preço em texto, quantidade zero, sem código ou sem nome**: fica de fora; o carrinho sem item bom não
  volta.
- **Relógio do aparelho mexido**: hora no futuro além da validade não volta.
- **Dois toques no mesmo milissegundo**: duas versões (a hora de agora ou a anterior mais um).
- **Recarregar no meio do lançamento**: o lançamento morre com a página. Se a resposta não voltou, o carrinho
  volta, e pode ter chegado ao banco. Desde o ajuste 1 da revisão a tela diz isso: o carrinho guardado leva a
  comanda para onde estava indo, e volta com "O pedido que você estava montando voltou. Ele estava sendo lançado
  na Comanda 12 quando a página recarregou. Confira se ele já está na comanda: se não estiver, lance; se estiver,
  limpe o carrinho." (frase do ajuste da revisão, seção 13). O carrinho e o lançamento mostram, até o carrinho
  mudar, a linha fixa "Este pedido pode já estar na Comanda 12. Confira antes de lançar." O lançamento que falha
  tira a marca.
- **O pedido da mesa no carrinho** (rodada 320, já na `main`): os itens dele não vão para o aparelho, porque a
  marca deles é o que tira o pedido da lista. Recarregar traz só o que a pessoa pôs, com o aviso de onde o
  pedido está e o passo completo (seção 11 e seção 13). O aviso é uma marca do carrinho: passa por um segundo
  recarregar (o "Verificar de novo" com o caixa fechado) e, só com ele, fica no aparelho até a tela principal
  mostrar.
- **A tela sai no meio do lançamento e o lançamento continua** (o "Abrir caixa" do aviso de caixa fechado, um
  módulo que abre no computador): o carrinho sai do aparelho quando o lançamento chega, sem depender da tela. Se
  uma tela nova abrir antes disso, ver os resíduos.
- **Sair durante o lançamento**: vale a regra de antes, a tela pede para esperar e não sai.
- **"Lançar e sair" com o carrinho que voltou**: igual ao de sempre; o carrinho sai do aparelho quando o
  lançamento chega, e o celular sai.
- **Caixa fechado com o carrinho guardado**: "Verificar de novo" recarrega, o carrinho continua guardado e aparece
  quando o caixa abrir, com o aviso; "Sair" pergunta sem oferecer revisar.
- **Saída automática por inatividade ou pelo teto de 8 horas**: sem pergunta, o carrinho fica guardado.
- **Aparelho sem espaço depois de ter guardado**: o aviso aparece uma vez, o carrinho velho sai do aparelho, e a
  espera guardada fica. Quando volta a guardar, o próximo problema avisa de novo.
- **O botão de sem internet**: sai da página com o carrinho já guardado (ele é gravado a cada toque). Desde o
  ajuste da revisão, o toque marca o carrinho guardado como levado à página do Wi-Fi do caixa, e a volta diz que
  ele pode já ter sido lançado lá (seção 13).

## 7. Ordem segura de publicação
Sem migration e sem mudança no banco: é só a tela. A publicação é a de sempre, e pode ir para a `main` quando a
rodada fechar. Não há dado antigo a migrar (a chave `kora.carrinho.v1:` nasce nesta versão, e a das esperas não
mudou de formato). Voltar para a versão anterior não quebra nada: ela não lê a chave do carrinho, que fica no
aparelho sem uso até a próxima versão com esta rodada ler e limpar os vencidos.

## 8. Resíduos
- **O carrinho que volta não é conferido contra o cardápio de agora.** Produto pausado, que a cozinha avisou que
  acabou, ou com o preço mudado depois de ir para o carrinho, vai para a comanda como estava. É o mesmo de antes
  com o carrinho na tela e da espera guardada (rodada 281); guardar aumenta a janela de minutos para até 2 horas.
  Conferir na volta pede o catálogo carregado, que chega depois da leitura; candidato a rodada própria, junto da
  espera.
- **Entrar de novo antes de o lançamento antigo terminar** (a família do resíduo da seção 12 da rodada 281): a tela
  sai no meio do lançamento sem que ele morra, e uma tela nova abre antes de ele terminar. A tela nova mostra o
  carrinho com "voltou"; o lançamento antigo termina e tira o carrinho do aparelho, mas a tela nova continua com
  ele, e lançar de novo manda em dobro. Se o garçom mexer no carrinho na tela nova antes de o lançamento antigo
  terminar, a versão muda e o aparelho fica com ela. O caminho é estreito: o lançamento dura segundos, e abrir o
  caixa ou um módulo no computador e voltar leva mais que isso.
- **Duas abas da mesma pessoa no mesmo aparelho**: a última gravação vence no aparelho, como nas esperas.
- **Volta para a versão anterior**: a chave do carrinho fica no aparelho até alguém abrir uma versão com esta
  rodada.
- **Quem tem o celular desbloqueado e abre as ferramentas do navegador lê o carrinho guardado** (itens e
  escolhas, por até 2 horas), como já lê a espera e a cópia offline. Nada de senha, token ou documento vai para
  lá.
- **A comanda escolhida em "Adicionar itens" não é guardada** (C28): ao recarregar, o carrinho volta e o número
  tem de ser digitado de novo, como já era ao abrir o lançamento.
- **Para a integração**: as notas de atualização e o C27 no backlog. A rodada mexe, fora do território literal,
  em `src/pages/MobilePage.jsx` (três propriedades para as perguntas de sair) e reescreve dois casos de
  `src/pages/MobilePage.sairComCarrinho.test.jsx` (rodada 293); a `main` também mexeu no `MobilePage.jsx` na
  rodada 320. Ver a seção 11 para o que foi conferido na junção.
- Resíduos do ajuste 1 da revisão: ver a seção 11.

## 9. Por que a tela é intuitiva
- **O caminho feliz não ganhou passo nenhum.** Pôr item, lançar e deixar em espera são os mesmos toques de antes;
  guardar acontece sozinho, sem botão de salvar.
- **O que antes sumia calado agora volta com aviso**: "O pedido que você estava montando voltou. Confira e lance,
  ou limpe o carrinho." O garçom entende na hora que nada se perdeu e que o próximo passo é dele, lançar ou
  desistir, e o carrinho já está no lugar de sempre, embaixo da tela, com os itens. O descarte também é dito,
  para ninguém procurar o pedido.
- **As perguntas de sair dizem a verdade e deixam a ação segura como a mais visível.** A do carrinho continua com
  "Lançar e sair" grande e na cor da marca, e diz que, saindo sem lançar, o pedido fica guardado só para quem
  saiu. A das esperas diz quantos pedidos não foram para a cozinha, contando o que está sendo montado. O vermelho
  só aparece quando há o que perder (o celular não conseguiu guardar).
- **Nada aparece duas vezes**: o carrinho lançado ou posto em espera sai do celular na hora, e não volta pedindo
  para ser mandado de novo.
- **Um aviso por vez**: o carrinho e as esperas que voltaram juntos saem numa frase só, em vez de um aviso apagar
  o outro.
- **Mesmo desenho das outras folhas do `/palm`**: folha inferior, botões com a altura mínima de toque, cores do
  tema do estabelecimento, ícones de `react-icons/lu`.

## 10. Resultado da verificação (2026-12-26)
21 de 21 critérios em sim.

- **Vistos falhando antes**, com esqueletos vazios de `carrinhoGuardado` (regra e dados) e com o
  `useMobilePage` ainda com o carrinho num `useState`: 59 dos 66 testes novos da construção, sendo 12 da regra,
  17 dos dados, 22 do gancho, 6 da tela e os 2 do manual. Os 7 que passavam antes ficam como guarda: a chave, sem
  dono, dado corrompido e armazenamento bloqueado nos dados, ler o carrinho sem mexer nas esperas, carrinho vazio
  na regra, e sair durante o lançamento (regra da rodada 293). Os testes de retirada do aparelho passavam de
  primeira, porque nada era guardado; ganharam a conferência de que o carrinho estava no aparelho antes, e então
  falharam pelo motivo certo.
- **Prova extra**: com a retirada pela camada de dados tirada do `handleLancar`, "a tela que sai no meio do
  lançamento" falhou (o carrinho ficava no aparelho); código restaurado.
- **Achado na suíte inteira**: dois toques no mesmo milissegundo tinham a mesma versão, e dois testes do gancho
  falhavam de vez em quando. A versão passou a sempre crescer, e o teste novo "dois toques no mesmo milissegundo
  ainda são duas versões" (com o relógio parado) foi visto falhando com a versão antiga.
- Depois: 67 testes novos (13 da regra, 22 dos dados, 24 do gancho, 6 da tela e 2 do manual) e 2 da rodada 293
  reescritos, verdes. `npm run lint` sem erro e sem aviso; `npm test` com 804 arquivos e 13160 testes, verde;
  `npm run build` limpo. Sem migration, sem função de borda e sem regra de acesso no banco, então sem
  cenário de banco.

## 11. Ajuste 1 da revisão (2026-12-26)
A revisão independente pediu dois pontos obrigatórios e três menores. Todos foram confirmados no código.

### O que mudou
- **O pedido da mesa não vai duas vezes para a cozinha depois de recarregar (crítico, junção com a rodada 320).**
  O item que veio da mesa leva a marca `pedidoDaMesa`, e é ela, gravada na comanda, que tira o pedido da lista.
  O aparelho guardava o item sem a marca (`CAMPOS_DO_ITEM`). Na junção, com uma sonda (Ver pedido da Mesa 5, Pôr
  na comanda, recarregar, lançar o que voltou e pegar o pedido de novo da lista), a comanda 7 recebia 4 Chope em
  vez de 2. Seguido o caminho mais simples que a revisão indicou: o item com a marca não vai para o aparelho
  (`itensParaGuardar`, que vale para o carrinho e para a espera), porque o pedido continua na lista do banco, que
  é a fonte. No lugar dele vai só o aviso `pedidoDaMesa: true`, também quando o carrinho só tinha o pedido da
  mesa. Na volta, a tela diz: "Os itens do pedido da mesa não ficam guardados no celular: se ele ainda não foi
  lançado, toque em Ver pedido na aba Comandas." Com outros itens, a frase mudou no ajuste da revisão (seção 13):
  o "Ver pedido" é barrado enquanto há pedido no carrinho, então ela diz o passo completo. O outro caminho (guardar a marca e refazer a conferência da vez) ficou de
  fora: depende do `naMao` da rodada 320, que por desenho não se guarda em outro lugar.
- **Recarregar no meio do lançamento avisa em qual comanda ele estava indo (importante).** Antes de
  `gravarLancamento`, a camada de dados marca no carrinho guardado (mesma chave, mesma versão) a comanda para
  onde ele vai (`marcarCarrinhoLancando`); o lançamento que falha tira a marca (`desmarcarCarrinhoLancando`); o
  que dá certo tira o carrinho inteiro, como antes. O carrinho que volta marcado diz em qual comanda ele estava
  sendo lançado (a frase de hoje está na seção 6, do ajuste da revisão). A marca volta com o carrinho e é gravada de novo até ele mudar, para um segundo recarregar
  (o "Verificar de novo" com o caixa fechado, por exemplo) não a perder antes de alguém ler. Sem espaço para a
  marca, o carrinho fica como estava, em vez de sair do aparelho.
- **O aviso da volta com instrução fica 10 segundos**, e não 5, quando traz a comanda do lançamento ou o pedido
  da mesa: são duas ou três frases.
- **A retirada explícita do carrinho antes de virar espera ganhou teste (menor).** O gancho do carrinho passou a
  ser declarado depois do das esperas, e o "Revisar e lançar todos" ganhou o teste no limite do aparelho, como o
  "Deixar em espera" já tinha. Sem a linha da retirada, cada um dos dois falha; com a ordem antiga dos ganchos e
  as linhas no lugar, tudo continua verde.
- **Manual do celular**: o artigo de lançar diz o que fazer quando a página recarrega no meio do lançamento e que
  os itens do pedido da mesa não ficam guardados.

### Critérios novos
22. O item do pedido da mesa não vai para o aparelho, nem no carrinho nem na espera, e o guardado diz que ele
    estava no carrinho; na volta, a tela diz onde o pedido está. Prova: "o item do pedido da mesa não vai para o
    aparelho, e o guardado diz que ele estava no carrinho", "na volta, a marca do pedido da mesa vem no
    carrinho, com ou sem o resto" e "só com o pedido da mesa, a tela diz que os itens não ficam guardados, e
    onde o pedido está" (regra do carrinho; nomes e forma de hoje, depois do ajuste da revisão); "o item do pedido da mesa não vai para o aparelho" (regra das esperas); os
    dois casos de "o pedido da mesa no carrinho" (dados); "recarregar traz só o que a pessoa pôs, e lançar o que
    voltou não manda o pedido da mesa de novo" e "com só o pedido da mesa no carrinho, recarregar volta vazio,
    diz onde o pedido está e limpa o aparelho" (gancho). Vistos falhando antes. Na junção, a sonda da seção
    seguinte. "a leitura de outra pessoa não apaga o aviso" (dados), visto falhando antes.
23. O carrinho que estava sendo lançado quando a página recarregou volta dizendo em qual comanda, até mudar; o
    lançamento que falha tira a marca; sem espaço, o carrinho não sai do aparelho por causa da marca. Prova: "o
    carrinho volta dizendo em qual comanda ele estava sendo lançado" e "o aviso continua no próximo recarregar,
    até o carrinho mudar" (gancho), "marcar diz para qual comanda o carrinho foi, só na mesma versão, e ler
    devolve" e "desmarcar (o lançamento falhou) tira só a marca da mesma versão, e o carrinho fica" (dados), "a
    comanda do lançamento vai e volta com o carrinho" e "a tela diz em qual comanda ele estava sendo lançado, e
    convida a conferir e lançar, ou limpar" (regra, nome de hoje), vistos falhando antes. "o lançamento que falha tira a marca: recarregar diz só que voltou"
    (gancho), visto falhando com a linha do `desmarcarCarrinhoLancando` tirada. Guardas: "a comanda estragada
    não vai nem volta", "sem espaço para a marca, o carrinho fica como estava" e "não lança, sem dono não mexe
    em nada, não mexe em outra pessoa nem nas esperas".
24. A espera vem antes na cota pela retirada explícita do carrinho, e não pela ordem dos ganchos. Prova: "com o
    aparelho no limite, o pedido posto em espera ocupa o lugar do carrinho" e "com o aparelho no limite, o pedido
    juntado às esperas pelo Revisar e lançar todos ocupa o lugar do carrinho" (gancho), cada um visto falhando
    com a sua linha de `tirarCarrinhoDoAparelho` tirada.
25. O manual diz o que fazer quando a página recarrega no meio do lançamento e que o pedido da mesa não fica
    guardado. Prova: o caso novo de `celular.esperas.test.js`, visto falhando antes; `manuaisRotulosGuard`
    verde.

### Conferido na junção com a `main`
Numa worktree temporária com a `origin/main` (24796f95) juntada por merge sobre esta rodada, sem commit:
- a sonda `MobilePage.pedidoDaMesaRecarregar.test.jsx` (Ver pedido da Mesa 5, Pôr na comanda, recarregar, lançar
  o que voltou, se voltou algo, e pegar o pedido de novo, se ele está na lista) falhou sem este ajuste (4 Chope
  na comanda 7) e passou com ele (2 Chope, `anotar_pedido_da_mesa` uma vez, e a tela diz onde o pedido está).
  Desde o ajuste da revisão (seção 13) a `main` está juntada na branch e a sonda mora nela;
- a suíte inteira da junção, com este ajuste, inclusive as perguntas de sair (`MobilePage.sairComCarrinho`) e o
  pedido da mesa no celular (`MobilePage.pedidoDaMesa`): ver a seção 12.

### Resíduos do ajuste
- **"Sair sem lançar" não é mais o jeito de desistir do pedido ao sair** (menor da revisão). Resolvido pelo dono
  em 2026-12-26 ("Como o garçom desiste do pedido?", resposta "Aviso da volta oferece limpar"): o aviso da volta
  diz "Confira e lance, ou limpe o carrinho.", e a pergunta de sair fica como está, com "Lançar e sair" como a
  ação principal (seção 13).
- **A unidade que a pessoa somou na linha que veio da mesa não volta.** Tocar na grade no mesmo produto soma na
  linha do pedido da mesa (rodada 320), e a linha inteira fica fora do aparelho. Separar o que é da pessoa pede
  o `veio` do `naMao`, que não se guarda. O aviso diz que os itens do pedido da mesa não voltam.
- **A espera com item do pedido da mesa** (que por desenho não existe: a rodada 320 não deixa o pedido da mesa
  ir para a espera) voltaria sem esse item, sem aviso. O pedido continua na lista.
- **Sem espaço para a marca do lançamento**, o recarregar no meio do lançamento volta só com "voltou", como
  antes do ajuste.
- **Dois aparelhos**: a marca é deste aparelho; o lançamento em outro celular não aparece aqui (fora de escopo,
  como antes).

### Sonda da junção
O texto da sonda ficava aqui para o integrador. Desde o ajuste da revisão (seção 13) a `main` foi juntada na
branch por merge, e a sonda está em `src/pages/MobilePage.pedidoDaMesaRecarregar.test.jsx`, rodando com a suíte.

## 12. Resultado da verificação do ajuste 1 (2026-12-26)
25 de 25 critérios em sim (os 21 da construção continuam verdes).

- **20 testes novos**: 6 da regra do carrinho, 1 da regra das esperas, 6 dos dados, 6 do gancho e 1 do manual.
  - **Vistos falhando antes, pelo motivo certo** (com esqueletos vazios de `marcarCarrinhoLancando` e
    `desmarcarCarrinhoLancando`, para a falha ser de comportamento e não de import): 15. O item da mesa voltava
    sem a marca ("2x Chope" no carrinho que voltou), o aviso não dizia a comanda do lançamento, nada era marcado
    no aparelho, e o manual não falava do recarregar no meio do lançamento.
  - **Vistos falhando por mutação**: "o lançamento que falha tira a marca" (sem o `desmarcarCarrinhoLancando`
    no erro); "o pedido juntado às esperas pelo Revisar e lançar todos ocupa o lugar do carrinho" (sem o
    `tirarCarrinhoDoAparelho` do `handleLancar`); e, de novo, "o pedido posto em espera ocupa o lugar do
    carrinho" (sem o do `porEmEspera`), que antes do ajuste passava sem a linha. A limpeza das vencidas que
    poupa o aviso do pedido da mesa também foi vista falhando com o critério antigo. Com a ordem antiga dos
    ganchos e as linhas no lugar, os 30 testes do gancho continuam verdes.
  - **Guardas**: a comanda estragada não vai nem volta, sem espaço para a marca o carrinho fica, e marcar sem
    dono não mexe em nada.
- **Na junção com a `main`** (24796f95, merge sem commit numa worktree temporária): a sonda do pedido da mesa
  falhou sem o ajuste (4 Chope na comanda 7) e passou com ele; a suíte inteira, com o ajuste e a sonda, passou
  com 835 arquivos e 13878 testes, inclusive `MobilePage.sairComCarrinho` e `MobilePage.pedidoDaMesa`; o manual
  do ajuste aplicado sobre o manual da `main` passou nos testes dos manuais e nas guardas de rótulo, travessão e
  emoji.
- **Na branch**: `npm run lint` sem erro e sem aviso; `npm test` com 804 arquivos e 13180 testes, verde;
  `npm run build` limpo. Sem migration, sem função de borda e sem regra de acesso no banco, então sem cenário de
  banco.
- A guarda dos rótulos dos manuais (`manuaisRotulosGuard`) passou de 5 segundos e falhou por tempo uma vez,
  rodando junto com a suíte da junção na mesma máquina; sozinha e nas duas suítes inteiras, verde.

## 13. Ajuste da revisão (2026-12-26)
Pontos sobre o commit 5b2c67fb (ajuste 1), da revisão e da revisão de segurança, com uma decisão do dono. Antes
de mexer, a `origin/main` (4e6873f8) foi juntada na branch por merge, sem reescrever histórico, para testar junto
com o pedido da mesa da rodada 320; a sonda da seção 11 passou na junção antes de qualquer mudança. Todos os pontos
foram conferidos no código e confirmados.

### O que mudou
- **O aviso da volta oferece limpar (decisão do dono, 2026-12-26, "Como o garçom desiste do pedido?", resposta
  "Aviso da volta oferece limpar").** A volta diz "O pedido que você estava montando voltou. Confira e lance, ou
  limpe o carrinho.", como o "Revise e envie." das esperas. As variantes terminam com o mesmo convite, na forma
  que a situação pede: o carrinho que pode já estar numa comanda termina com "Confira se ele já está na comanda:
  se não estiver, lance; se estiver, limpe o carrinho."; o que voltou sem os itens do pedido da mesa termina com
  "Confira e lance, ou limpe o carrinho." e o passo seguinte do pedido da mesa. A pergunta de sair ficou como
  está, com "Lançar e sair" como ação principal. Manual atualizado.
- **O carrinho levado para a página do Wi-Fi do caixa volta dizendo isso (segurança A-1, média).** O botão "Sem
  internet, lançar pelo Wi-Fi do caixa" sai para outra origem, onde o garçom monta e lança de novo; o carrinho
  voltava só com "voltou", e o manual mandava lançar. Agora, no toque, a camada de dados marca o carrinho guardado
  (mesma chave, mesma versão) como levado ao caixa (`marcarCarrinhoLevadoAoCaixa`, antes de `window.location`,
  porque a página sai antes de a tela gravar). Na volta: "O pedido que você estava montando voltou. Ele foi levado
  para a página do Wi-Fi do caixa e pode já ter sido lançado por lá. Confira se ele já está na comanda: se não
  estiver, lance; se estiver, limpe o carrinho." A marca fica até o carrinho mudar, como a do lançamento. O manual
  de sem internet diz o mesmo e não manda mais lançar o que voltou.
- **O aviso do pedido da mesa não se perde num segundo recarregar (segurança A-2 e menor da revisão, baixa).** O
  aviso virou uma marca do carrinho, como `lancandoNa`: `carrinhoDoGuardado` devolve `pedidoDaMesa: true` dentro
  do carrinho (também sem item), `carrinhoParaGuardar` a mantém até o carrinho mudar, e o carrinho só com o aviso
  fica no aparelho até a tela principal mostrar o aviso; mostrado, ele sai (`avisoDaVoltaMostrado`). Assim o
  "Verificar de novo" com o caixa fechado não o perde.
- **As perguntas de sair não prometem que os itens do pedido da mesa voltam (menor).** Com item do pedido da mesa
  no carrinho, a pergunta do carrinho fala só dos outros ("o outro item fica guardado...") e acrescenta "Os itens
  do pedido da mesa não ficam guardados no celular e continuam na aba Comandas."; só com eles, diz só isso. A
  pergunta das esperas faz o mesmo (`explicacaoDeSair` com `pedidoDaMesa`), e conta como "guardado" só o carrinho
  com outros itens.
- **O aviso do pedido da mesa com outros itens diz o passo completo (menor).** O "Ver pedido" é barrado pela rodada
  320 enquanto há pedido no carrinho. A frase passou a ser "O pedido que você estava montando voltou, sem os itens
  do pedido da mesa, que não ficam guardados no celular. Confira e lance, ou limpe o carrinho. Depois, se o pedido
  da mesa ainda não foi lançado, toque em Ver pedido na aba Comandas." Só com o pedido da mesa, a frase de antes.
- **A proteção contra o dobro não depende só do aviso passageiro (menor).** O carrinho com a marca do lançamento
  ou do levado ao caixa mostra uma linha fixa no carrinho (em cima de "Limpar carrinho") e no lançamento (acima do
  botão de lançar), até o carrinho mudar: "Este pedido pode já estar na Comanda 12. Confira antes de lançar.", "Este
  pedido pode já ter sido lançado pela página do Wi-Fi do caixa. Confira na comanda antes de lançar.", ou as duas
  juntas. Escolhida a linha fixa, e não o `porLer` da rodada 320, porque ela some sozinha quando o carrinho muda e
  fica onde a decisão de lançar acontece, sem pedir toque em "Entendi".
- **"na comanda Balcão" (menor).** `fmtComanda` devolve o nome livre sem mudança, e a frase saía "lançado na
  Balcão". O número continua "na Comanda 12"; o nome livre vira "na comanda Balcão", no aviso e na linha fixa.
- **A sonda da junção** está em `src/pages/MobilePage.pedidoDaMesaRecarregar.test.jsx`, com um caso novo: a pergunta
  de sair com o pedido da mesa no carrinho.

### Critérios novos
26. O aviso da volta convida a conferir e lançar, ou limpar, e as variantes terminam com o convite de limpar; o
    manual diz como desistir. Prova: "quando ele volta, ou quando foi descartado..." (regra), "recarregar a página
    (ou fechar e abrir) traz o carrinho de volta, e a tela diz" e "volta junto com as esperas, num aviso só"
    (gancho), "o pedido continua no carrinho depois de recarregar a página, com o aviso" (tela), "diz que o
    carrinho fica guardado..." e "diz como desistir do pedido que voltou..." (manual). Vistos falhando antes.
27. O carrinho levado para a página do Wi-Fi do caixa fica marcado no toque e volta dizendo isso, com a linha fixa,
    até mudar; o manual diz o mesmo. Prova: a sonda do verificador "o carrinho levado para a página do Wi-Fi do
    caixa volta dizendo isso, e o lançamento mostra a linha fixa" (tela: dois toques em Cerveja, sem internet com
    a ponte, o botão, voltar), vista falhando antes com "voltou" só, e de novo com a linha `marcarLevadoAoCaixa()`
    tirada do `MobilePage.jsx`; "ao tocar no botão, o carrinho guardado fica marcado..." e "a marca continua no
    próximo recarregar, e sai quando o carrinho muda" (gancho); "marcar diz que ele foi levado ao caixa, só na
    mesma versão, e ler devolve" e "junto da marca do lançamento, as duas ficam" (dados); "a marca de levado ao
    caixa vai e volta com o carrinho..." e "na volta, a tela diz que ele foi levado..." (regra); "o artigo de sem
    internet diz..." (manual). Vistos falhando antes. Guardas: "com o carrinho vazio, tocar no botão não grava
    nada" (gancho) e "não lança, sem espaço deixa como estava, sem dono não mexe em nada..." (dados).
28. O aviso do pedido da mesa passa por um segundo recarregar: com o caixa fechado, remontar e abrir o caixa, o
    aviso aparece, e então sai do aparelho; com outros itens, fica até o carrinho mudar. Prova: "só com o pedido da
    mesa e o caixa fechado, o aviso passa pelo Verificar de novo e aparece quando o caixa abre" e "com outros itens,
    o aviso do pedido da mesa continua no próximo recarregar, até o carrinho mudar" (gancho); "na volta, a marca do
    pedido da mesa vem no carrinho..." e "a marca do pedido da mesa fica no que vai para o aparelho até o carrinho
    mudar" (regra); "o carrinho que voltou com a marca do pedido da mesa é guardado de novo com ela" (dados).
    Vistos falhando antes. Com a linha `avisoDaVoltaMostrado()` tirada do `useMobilePage`, o caso do caixa fechado
    e "com só o pedido da mesa no carrinho, recarregar volta vazio, diz onde o pedido está e limpa o aparelho"
    falham (o aviso ficaria no aparelho por 2 horas).
29. As perguntas de sair com itens do pedido da mesa não prometem que eles voltam. Prova: "a pergunta de sair com o
    pedido da mesa no carrinho não promete guardar, e diz que ele continua na aba Comandas" (tela, na sonda da
    junção), as três da regra ("a pergunta do carrinho diz que os outros itens ficam guardados...", "só com o pedido
    da mesa, a pergunta do carrinho não promete guardar nada", "a pergunta das esperas acrescenta..."), "o gancho
    diz quantas unidades do carrinho são do pedido da mesa..." (gancho) e "o passo de sair diz que os itens do
    pedido da mesa..." (manual). Vistos falhando antes (a tela prometia "eles ficam guardados neste celular").
30. Com outros itens além do pedido da mesa, o aviso diz o passo completo. Prova: "com outros itens, a tela diz o
    passo completo..." (regra) e "recarregar traz só o que a pessoa pôs..." (gancho), vistos falhando antes; "só com
    o pedido da mesa, a tela diz..." (regra), que passava antes e continua (a frase não mudou).
31. A linha fixa do carrinho marcado aparece no carrinho e no lançamento, depois que o aviso passageiro some, e sai
    quando o carrinho muda. Prova: "a linha fixa diz que ele pode já estar na comanda, depois que o aviso
    passageiro some, até o carrinho mudar" (gancho), "diz onde ele pode já estar, e para conferir antes de lançar"
    (regra) e a sonda do critério 27, que procura a linha nas duas folhas. Vistos falhando antes. Guarda: "sem
    marca, não há linha".
32. Nome livre sai "na comanda Balcão". Prova: "com nome livre, a frase diz na comanda Balcão" (regra), vista
    falhando antes.
33. A junção com a `main` (rodada 320) continua sem dobro. Prova: "pedido da mesa no carrinho, recarregar, lançar:
    nada vai duas vezes para a cozinha" (sonda da seção 11), verde na junção antes e depois do ajuste.

### Resíduos do ajuste
- **A espera levada à página do Wi-Fi do caixa** continua como antes: o manual já mandava tirar da espera o que foi
  lançado lá; ela não ganhou marca (o pedido desta rodada é o carrinho).
- ~~**A marca de levado ao caixa no aparelho, e não na tela**~~: fechado na integração (seção 15).
- **A pergunta das esperas com espera e carrinho só do pedido da mesa** (que por desenho não existe: a rodada 320
  não deixa pegar o pedido com espera no celular) diria "Fica guardado" falando da espera, junto da frase da mesa.
- **O aviso do pedido da mesa com outros itens sai quando o carrinho muda**, como as outras marcas: quem mexe no
  carrinho e recarrega de novo não ouve mais do pedido da mesa, que continua na lista.

## 14. Resultado da verificação do ajuste da revisão (2026-12-26)
33 de 33 critérios em sim (os 25 anteriores continuam verdes).

- **Testes**: 27 a mais na contagem (10 da regra, 4 dos dados, 7 do gancho, 1 da tela, 3 do manual e os 2 da sonda
  da junção, que entrou na branch). Por nome, 30 casos novos ou renomeados.
  - **Vistos falhando antes, pelo motivo certo** (com esqueletos vazios de `avisoDoCarrinhoMarcado`,
    `marcarCarrinhoLevadoAoCaixa` e das três saídas novas do gancho, para a falha ser de comportamento e não de
    import): 25 dos 30 novos e 12 existentes cuja frase ou forma mudou, 37 no total. A sonda do verificador voltou
    só com "voltou"; a pergunta de sair dizia "eles ficam guardados neste celular" com o pedido da mesa; o aviso da
    mesa saía do aparelho no primeiro remontar com o caixa fechado; a frase dizia "lançado na Balcão".
  - **Passavam antes e ficam como guarda**: "sem marca, não há linha", os dois "não mexe" do botão do Wi-Fi (dados e
    gancho), "só com o pedido da mesa, a tela diz..." (a frase de antes, mantida) e a sonda da junção.
  - **Vistos falhando por mutação**: sem `marcarLevadoAoCaixa()` no botão, a sonda do verificador; sem
    `avisoDaVoltaMostrado()`, os dois casos do aviso só do pedido da mesa. Código restaurado.
- A guarda dos rótulos dos manuais pegou a frase da volta citada entre aspas enquanto ela era montada em pedaços; a
  frase inteira passou a ser uma constante, e o manual descreve a linha fixa (que leva a comanda) sem aspas.
- **Na branch, com a `main` juntada**: `npm run lint` sem erro e sem aviso; `npm test` com 836 arquivos e 13928
  testes, verde (inclui a sonda da junção, `MobilePage.pedidoDaMesa` e `MobilePage.sairComCarrinho`); `npm run
  build` limpo. Sem migration, sem função de borda e sem regra de acesso no banco, então sem cenário de banco. O
  jsdom escreve "Not implemented: navigation to another Document" na sonda do botão do Wi-Fi, que troca
  `window.location`; não é falha.

## 15. Integração (2026-12-26)
- **Menor da revisão do ajuste, a nova tentativa que falha:** depois de o carrinho voltar marcado com a Comanda 12,
  uma nova tentativa que falhava apagava a marca do aparelho (a tela ainda mostrava a linha, mas o próximo recarregar
  não lembrava de conferir a comanda). Agora `desmarcarCarrinhoLancando` recebe `voltarPara` e devolve ao aparelho a
  marca de antes; sem marca de antes, tira como antes. Teste de gancho visto falhando antes.
- **Menor da revisão do ajuste, a volta pela memória do navegador:** a marca de levado ao caixa ia só para o aparelho.
  Agora vai também para o carrinho da tela, com a mesma versão (`marcarLevadoAoCaixaNaTela`), e a linha fixa aparece
  no carrinho e no lançamento mesmo quando o navegador volta da página do caixa sem recarregar. Teste de gancho visto
  falhando antes.
- Junção com a `main` (4e6873f8) sem conflito.

## 16. Nota da rodada 315 (2026-12-29)
A regra de até quando ficam as marcas do carrinho (`lancandoNa` e `levadoAoCaixa`, e a linha fixa delas) mudou em
`specs/pedido-guardado-confere-o-cardapio.md`, seção 11. Onde este spec diz que elas ficam "até o carrinho mudar" (seções
6, 11 e 13, critérios 23, 27 e 31), hoje elas ficam enquanto houver no carrinho algum item que voltou do aparelho, ou que
estava nele quando foi levado ao caixa: pôr outro item, ou mudar a quantidade, não as tira mais. Limpar o carrinho, lançar, ou
tirar o último desses itens continua tirando. O motivo é o pedido em dobro: o resto do pedido, que pode já estar na comanda,
continuava no carrinho sem o aviso. O aviso do pedido da mesa (`pedidoDaMesa`) não mudou: sai quando o carrinho muda. O
primeiro resíduo da seção 8 (o carrinho que volta não é conferido com o cardápio) foi fechado pela mesma rodada.
