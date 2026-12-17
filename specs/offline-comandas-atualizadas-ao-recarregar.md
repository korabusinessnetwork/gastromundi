# C10, recarregar sem internet traz as comandas e o caixa como o aparelho os deixou

## 1. Escopo
Quando a internet cai e alguém recarrega a tela (F5), o PDV volta com as comandas e o caixa como
estavam na última vez que este aparelho os viu, e não como estavam quando o sistema foi aberto. A
comanda aberta depois da carga aparece, a comanda cobrada não volta aberta, o item lançado sem
internet continua na conta, o caixa aberto depois da carga continua aberto (sem a trava "Caixa
fechado" na frente das comandas) e o caixa fechado depois da carga não volta aberto com a sessão
antiga. São duas mudanças juntas:

- A cópia offline acompanha a tela: cada mudança nas comandas, ou no caixa aberto, fundo e início da
  sessão, regrava só a sua parte da cópia, depois de uma espera curta (800 ms) para não gravar a cada
  toque, e na hora se a página for recarregada (`pagehide`). O caixa troca só os três campos dele
  dentro de `config`; meios de pagamento, taxa e Ponte ficam como estão na cópia.
- Ao abrir sem internet, as operações de comanda que ainda estão na fila (abrir, lançar item, mudar,
  cobrar) são aplicadas por cima da cópia, na ordem em que aconteceram, só as do estabelecimento da
  sessão.

## 2. Fora de escopo
- O resto da cópia (cardápio, estoque, meios de pagamento, taxa) continua sendo o da última carga com
  internet. Mudar esses é tarefa de gerência, feita com internet, e a próxima carga os traz.
- Abrir ou fechar o caixa sem internet continua pedindo internet: a gravação vai ao banco e, recusada,
  desfaz a tela. Esta rodada só garante que o estado que o banco aceitou sobrevive ao F5.
- Carga com internet em que a leitura da configuração falha por motivo que não é rede: o caixa não passa
  a acompanhar a tela nessa sessão (a carga não o definiu), e a cópia fica com o que a carga gravou.
  Mesmo caso raro das comandas, abaixo.
- O reenvio da fila (`src/app/useDrenoFilaOffline.js`) não muda.
- Conflito entre dois aparelhos na mesma comanda sem internet (ADR-013, pendência 2): a tela mostra o que
  este aparelho fez; quem resolve a junção continua sendo o banco no reenvio.
- Comportamento anterior que fica como está: carga com internet em que a leitura das comandas falha por
  motivo que não é rede grava a cópia com a lista de comandas vazia (`pending: pendingData ?? []`).
  É raro (recusa do banco na leitura) e não é o defeito desta rodada.
- Primeira abertura do aparelho já sem internet, sem cópia nenhuma: sem cópia não há cardápio, e a fila
  não é aplicada sobre o nada. Fica como antes.

## 3. Origem e decisões que este item honra
- Rodada 196. Achado C10 da varredura de 2026-12-17 (`docs/09_BACKLOG/varredura_2026-12-17.md`),
  frente Offline e dois aparelhos.
- Rodada 196, ajuste depois da revisão independente, dois pontos, os dois conferidos no código e
  procedentes:
  1. A primeira versão tratou só as comandas e tirou o caixa do escopo por conta própria, sem registro
     no backlog. A evidência e o verificador do C10 citam caixa aberto, fundo e início da sessão no
     mesmo trecho, com a mesma causa: `CaixaProvider.setCaixaAberto` grava só no banco, e o ramo sem
     internet da carga (`CoordenacaoDaCarga.jsx`) põe na tela o caixa da cópia da manhã. No cenário
     principal do C10 o PDV ficava travado em "Caixa fechado" (`features/pdv/desktop/index.jsx`) na
     frente das comandas que a primeira versão recuperava. Corrigido com o mesmo mecanismo das
     comandas, generalizado em `useCopiaOffline`.
  2. A espera pelo IndexedDB antes de ler a fila não tinha teste: com o `await` removido, `src/context/`
     inteiro continuava verde, porque no teste de ponta a ponta a fila é a mesma instância em memória
     antes e depois do "recarregar" e no jsdom não há IndexedDB. Conferido aqui do mesmo jeito (165
     testes de `src/context/` verdes sem o `await`). Acrescentados dois testes com a fila dublada, no
     padrão de `AppContext.filaHidratacao.test.jsx`. Confirmado no código antes da correção: a cópia de comandas só era
  gravada no fim da carga com internet (`CoordenacaoDaCarga.jsx`, `salvarSnapshot` da carga), e a carga
  sem internet punha `snapshot.pending` direto nas comandas, sem olhar a fila. Os quatro cenários de
  ponta a ponta do teste novo reproduziram o defeito no código antigo (comanda cobrada voltou, comanda
  nova sumiu, item lançado sem internet sumiu).
- ADR-013, seções 3 e 4: a cópia é cache carimbado com o estabelecimento, descartada quando o carimbo não
  bate; operação da fila de outro estabelecimento, ou sem carimbo, não é usada na sessão atual.
- CLAUDE.md, Segurança: nada de um estabelecimento entra na tela ou na cópia de outro.
- Decisão tomada aqui: a cópia só passa a acompanhar a tela depois que a carga do estabelecimento definiu
  as comandas, e cada carga nova a suspende até terminar. Sem isso, a lista vazia com que o app nasce
  apagaria a cópia enquanto a carga sem internet ainda espera o prazo da leitura (link do provedor
  caído), justamente quando ela vai ser lida.
- Decisão tomada aqui: a gravação confere o estabelecimento duas vezes, ao agendar e ao gravar, e só
  regrava a cópia que já existe e é do estabelecimento logado (`atualizarSnapshot`, fail-closed). Troca
  de login dentro da espera não grava as comandas de um na cópia do outro.
- Decisão tomada aqui: no `insert` da fila, se a cópia já tem a comanda, vale a cópia. Ela foi gravada
  depois de a comanda nascer, então é mais nova que o insert guardado, e o insert apagaria item lançado
  depois. As outras operações repetem o que a tela fez quando a operação foi para a fila (o mesmo
  `aplicarLocal` do `ComandasProvider`), aplicadas em ordem.
- Decisão tomada aqui: antes de ler a fila, a abertura espera o IndexedDB responder (`prontoOffline`), com
  prazo de 2 segundos. Sem esperar, a fila lida no F5 estaria vazia; sem prazo, um navegador em que o
  IndexedDB não responde prenderia o PDV em "Conectando ao caixa".
- Decisão do ajuste: um gancho genérico (`useCopiaOffline`) com as travas, e dois finos por cima, um para
  as comandas e um para o caixa, em vez de duplicar as travas. O das comandas mantém o nome e a forma de
  antes.
- Decisão do ajuste: a parte do caixa é calculada a partir da cópia lida na hora de gravar
  (`atualizarSnapshot` aceita uma função da cópia atual). Calcular ao agendar desfaria a chave da Ponte
  que o `ConfigProvider` grava em `config` no meio da espera.
- Decisão do ajuste: o caixa passa a acompanhar a tela só depois que a carga o definiu (da configuração
  com internet, ou da cópia sem internet). O `CaixaProvider` nasce com o caixa aberto, e gravar isso
  antes da carga trocaria o "fechado" da cópia por "aberto".
- A regra pura mora em `src/features/comandas/regras/` (ADR-015); a gravação parcial da cópia é utilidade
  técnica do armazenamento e fica em `src/lib/offline/snapshot.js`.

## 4. Arquivos afetados
- `src/features/comandas/regras/comandasDaFila.js` (novo, `aplicarFilaNasComandas`)
- `src/features/comandas/regras/comandasDaFila.test.js` (novo)
- `src/lib/offline/snapshot.js` (`atualizarSnapshot`)
- `src/lib/offline/snapshot.test.js`
- `src/app/useCopiaOffline.js` (novo no ajuste, as travas da cópia que acompanha a tela)
- `src/app/useCopiaOfflineDasComandas.js` (novo; no ajuste, fino sobre `useCopiaOffline`)
- `src/app/useCopiaOfflineDasComandas.test.jsx` (novo)
- `src/app/useCopiaOfflineDoCaixa.js` (novo no ajuste)
- `src/app/useCopiaOfflineDoCaixa.test.jsx` (novo no ajuste)
- `src/app/CoordenacaoDaCarga.jsx` (liga as cópias das comandas e do caixa, suspende no começo da carga,
  aplica a fila na abertura sem internet)
- `src/context/AppContext.copiaOfflineComandas.test.jsx` (novo, ponta a ponta com o contexto de verdade;
  no ajuste, mais os dois cenários do caixa)
- `src/context/AppContext.esperaDaFilaNaAbertura.test.jsx` (novo no ajuste, a espera pela fila com a
  fila dublada)
- `docs/08_DECISOES/adr-013.md` (seção 4, a cópia das comandas e do caixa acompanha a tela)

## 5. Critérios de aceite
1. Comanda aberta depois da carga aparece depois de recarregar sem internet. Prova: "comanda aberta
   depois da carga aparece depois de recarregar sem internet" (ponta a ponta, só pela espera, sem aviso
   de saída da página), visto falhando antes.
2. Comanda cobrada não volta aberta depois de recarregar sem internet. Prova: "comanda cobrada não volta
   aberta depois de recarregar sem internet" (ponta a ponta), visto falhando antes.
3. Item lançado sem internet aparece depois de recarregar, mesmo que a cópia não tenha sido regravada
   (aba fechada de supetão), e a fila segue esperando a internet. Prova: "item lançado sem internet
   aparece depois de recarregar, mesmo sem a cópia ter sido gravada" e "comanda aberta e cobrada sem
   internet: a aberta aparece e a cobrada some" (ponta a ponta), vistos falhando antes; e, para o F5 de
   verdade em que a fila só responde depois da subida da página, "item lançado sem internet aparece
   mesmo quando a fila só responde depois da subida da página" (fila dublada), visto falhando com a
   espera removida.
4. Nada de outro estabelecimento entra na tela nem na cópia, e o trabalho dele fica na fila. Prova:
   "nada de outro estabelecimento entra na tela nem na cópia" (ponta a ponta), "operação de outro
   estabelecimento não entra na lista", "operação sem carimbo de estabelecimento não entra na lista",
   "sem estabelecimento conhecido, nada da fila entra" (regra pura), "troca de estabelecimento dentro da
   espera não grava as comandas de um na cópia do outro", "não grava as comandas na cópia de outro
   estabelecimento que esteja no navegador" (gancho) e "não grava na cópia de outro estabelecimento"
   (`atualizarSnapshot`).
5. A cópia não grava a cada toque e não apaga a si mesma antes da carga. Prova: "mudanças seguidas gravam
   uma vez só, com a última", "antes de a carga terminar, a lista vazia do começo não apaga a cópia",
   "uma carga nova em andamento suspende a cópia até terminar" e "depois de sair (estabelecimento
   zerado), nada é gravado" (gancho).
6. Recarregar dentro da espera grava na hora. Prova: "recarregar a página dentro da espera grava na hora
   o que estava esperando" (gancho) e o critério 2, que recarrega com o aviso de saída.
7. Só a parte das comandas da cópia muda; cardápio, estoque e caixa ficam. Prova: "troca só a parte
   pedida e mantém o resto e o carimbo" (`atualizarSnapshot`) e "depois da carga, comanda nova entra na
   cópia passado um instante, e o resto da cópia fica" (gancho).
8. Caixa aberto depois da carga continua aberto depois de recarregar sem internet, com o fundo e o início
   da sessão de quando foi aberto, e o PDV não mostra a trava "Caixa fechado". Prova: "caixa aberto
   depois da carga continua aberto depois de recarregar sem internet" (ponta a ponta; confere o
   `caixaAberto` que a trava do PDV lê) e "depois da carga, abrir o caixa entra na cópia passado um
   instante, e o resto da cópia fica" (gancho), vistos falhando antes.
9. Caixa fechado depois da carga não volta aberto com a sessão antiga. Prova: "caixa fechado depois da
   carga não volta aberto com a sessão antiga" (ponta a ponta) e "fechar o caixa depois da carga entra na
   cópia" (gancho), vistos falhando antes.
10. A cópia do caixa tem as mesmas travas da das comandas, e não desfaz o resto de `config`. Prova: "antes
    de a carga terminar, o caixa aberto com que o app nasce não vai para a cópia", "uma carga nova em
    andamento suspende a cópia até terminar", "não grava o caixa de um estabelecimento na cópia de
    outro", "recarregar a página dentro da espera grava na hora" e "a chave da Ponte ligada durante a
    espera continua ligada depois da gravação do caixa" (gancho); "a parte pode vir da cópia atual, para
    trocar um pedaço de dentro sem apagar o resto" e "parte calculada que falha não grava nem lança"
    (`atualizarSnapshot`).
11. IndexedDB que não responde não prende a abertura: passados 2 segundos ela segue com a cópia. Prova:
    "fila que nunca responde: passados 2 segundos a abertura segue com a cópia" (fila dublada, relógio
    falso), visto falhando com o prazo removido.

## 6. Edge cases
- Comanda aberta, com item lançado e cobrada sem internet antes do F5: as três operações aplicadas em
  ordem deixam a comanda fora da lista.
- Mudança na fila para comanda que já não está na cópia (cobrada por outro aparelho): não cria a comanda
  de volta.
- `update_itens` sem total guardado: mantém o total que a comanda tinha, como a tela fez.
- Cópia já regravada com o que a fila contém: aplicar de novo dá o mesmo resultado (insert de comanda
  que já existe é ignorado, as outras operações são de valor, não de soma).
- Logout com fila vazia apaga a cópia (D-19); a gravação que estava esperando não a recria, porque o
  estabelecimento foi zerado e `atualizarSnapshot` não cria cópia nova. Vale para as comandas e o caixa.
- Abrir o caixa: fundo, início da sessão e caixa aberto mudam juntos e a espera grava uma vez só, com os
  três. Abrir o caixa sem internet muda a tela e o banco recusa, que desfaz; a gravação agendada sai com
  o valor final, o desfeito.
- Cópia antiga sem os campos do caixa: a abertura sem internet põe o que houver, e a partir daí a cópia
  passa a acompanhar a tela.
- Storage cheio ou bloqueado: a gravação devolve falso e não derruba nada; a cópia é conforto.
- IndexedDB que não responde: depois de 2 segundos a abertura segue só com a cópia (critério 11).
- Entrada estranha (lista nula, operação nula ou sem id): a abertura não cai.

## 7. Aprovado sem ressalvas
Os 11 critérios em sim, lint sem erro e suíte verde. Sem migration e sem função de borda; não há regra de
acesso no banco, então não há cenário de banco.

## Resultado da review (2026-12-17)
7 de 7 critérios em sim. Vistos falhando antes da correção, com esqueletos vazios das peças novas para a
falha ser de comportamento e não de import: os quatro cenários de ponta a ponta do defeito (a comanda
cobrada voltou aberta, a comanda nova sumiu, o item lançado sem internet sumiu, e a comanda aberta e
cobrada sem internet deu lugar à da abertura), os quatro do gancho que dependem de gravar, o de
`atualizarSnapshot` que grava e seis da regra pura; ao todo 15 de 41. Os que
proíbem gravar e o de outro estabelecimento já passavam, e ficam como guarda contra a correção abrir
vazamento. Depois: os 41 verdes; `npm run lint` sem erro; `npm test` 452 arquivos e 6268 testes, verde.

## Resultado da review do ajuste (2026-12-17, rodada 196, depois da revisão independente)
11 de 11 critérios em sim. Os dois pontos da revisão procedem e foram corrigidos.

- Ponto 1 (caixa): vistos falhando antes, com um esqueleto vazio de `useCopiaOfflineDoCaixa` para a falha
  ser de comportamento: os dois cenários de ponta a ponta (o caixa aberto depois da carga voltou fechado;
  o caixa fechado depois da carga voltou aberto), os quatro do gancho que dependem de gravar e os dois
  novos de `atualizarSnapshot`; ao todo 8. Os três do gancho que proíbem gravar já passavam e ficam como
  guarda.
- Ponto 2 (espera pela fila): com o `await esperarFilaHidratada()` removido, o teste "item lançado sem
  internet aparece mesmo quando a fila só responde depois da subida da página" falhou pelo item que
  faltava, e o resto de `src/context/` seguiu verde, confirmando o que o revisor mediu. Com o prazo
  removido (esperando só o IndexedDB), "fila que nunca responde: passados 2 segundos a abertura segue
  com a cópia" falhou com a abertura presa carregando. Código restaurado depois de cada prova.

Depois: `npm run lint` sem erro e sem aviso; `npm test` 454 arquivos e 6281 testes, verde (eram 452 e
6268; os 2 arquivos e 13 testes a mais são os deste ajuste). Sem migration, sem função de borda e sem
regra de acesso no banco, então sem cenário de banco.
