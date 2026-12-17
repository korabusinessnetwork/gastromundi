# C10, recarregar sem internet traz as comandas como o aparelho as deixou

## 1. Escopo
Quando a internet cai e alguém recarrega a tela (F5), o PDV volta com as comandas como estavam na
última vez que este aparelho as viu, e não como estavam quando o sistema foi aberto. A comanda aberta
depois da carga aparece, a comanda cobrada não volta aberta e o item lançado sem internet continua na
conta. São duas mudanças juntas:

- A cópia offline das comandas acompanha a tela: cada mudança na lista de comandas regrava só a parte
  das comandas da cópia, depois de uma espera curta (800 ms) para não gravar a cada toque, e na hora se
  a página for recarregada (`pagehide`).
- Ao abrir sem internet, as operações de comanda que ainda estão na fila (abrir, lançar item, mudar,
  cobrar) são aplicadas por cima da cópia, na ordem em que aconteceram, só as do estabelecimento da
  sessão.

## 2. Fora de escopo
- O resto da cópia (cardápio, estoque, caixa aberto, fundo e início da sessão de caixa) continua sendo o
  da última carga com internet. A varredura cita o caixa no mesmo trecho, mas a tarefa desta rodada é a
  das comandas; o caixa fica para item próprio se o dono quiser.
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
  frente Offline e dois aparelhos. Confirmado no código antes da correção: a cópia de comandas só era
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
- A regra pura mora em `src/features/comandas/regras/` (ADR-015); a gravação parcial da cópia é utilidade
  técnica do armazenamento e fica em `src/lib/offline/snapshot.js`.

## 4. Arquivos afetados
- `src/features/comandas/regras/comandasDaFila.js` (novo, `aplicarFilaNasComandas`)
- `src/features/comandas/regras/comandasDaFila.test.js` (novo)
- `src/lib/offline/snapshot.js` (`atualizarSnapshot`)
- `src/lib/offline/snapshot.test.js`
- `src/app/useCopiaOfflineDasComandas.js` (novo)
- `src/app/useCopiaOfflineDasComandas.test.jsx` (novo)
- `src/app/CoordenacaoDaCarga.jsx` (liga a cópia, suspende no começo da carga, aplica a fila na abertura
  sem internet)
- `src/context/AppContext.copiaOfflineComandas.test.jsx` (novo, ponta a ponta com o contexto de verdade)
- `docs/08_DECISOES/adr-013.md` (seção 4, a cópia das comandas acompanha a tela)

## 5. Critérios de aceite
1. Comanda aberta depois da carga aparece depois de recarregar sem internet. Prova: "comanda aberta
   depois da carga aparece depois de recarregar sem internet" (ponta a ponta, só pela espera, sem aviso
   de saída da página), visto falhando antes.
2. Comanda cobrada não volta aberta depois de recarregar sem internet. Prova: "comanda cobrada não volta
   aberta depois de recarregar sem internet" (ponta a ponta), visto falhando antes.
3. Item lançado sem internet aparece depois de recarregar, mesmo que a cópia não tenha sido regravada
   (aba fechada de supetão), e a fila segue esperando a internet. Prova: "item lançado sem internet
   aparece depois de recarregar, mesmo sem a cópia ter sido gravada" e "comanda aberta e cobrada sem
   internet: a aberta aparece e a cobrada some" (ponta a ponta), vistos falhando antes.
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

## 6. Edge cases
- Comanda aberta, com item lançado e cobrada sem internet antes do F5: as três operações aplicadas em
  ordem deixam a comanda fora da lista.
- Mudança na fila para comanda que já não está na cópia (cobrada por outro aparelho): não cria a comanda
  de volta.
- `update_itens` sem total guardado: mantém o total que a comanda tinha, como a tela fez.
- Cópia já regravada com o que a fila contém: aplicar de novo dá o mesmo resultado (insert de comanda
  que já existe é ignorado, as outras operações são de valor, não de soma).
- Logout com fila vazia apaga a cópia (D-19); a gravação que estava esperando não a recria, porque o
  estabelecimento foi zerado e `atualizarSnapshot` não cria cópia nova.
- Storage cheio ou bloqueado: a gravação devolve falso e não derruba nada; a cópia é conforto.
- IndexedDB que não responde: depois de 2 segundos a abertura segue só com a cópia.
- Entrada estranha (lista nula, operação nula ou sem id): a abertura não cai.

## 7. Aprovado sem ressalvas
Os 7 critérios em sim, lint sem erro e suíte verde. Sem migration e sem função de borda; não há regra de
acesso no banco, então não há cenário de banco.

## Resultado da review (2026-12-17)
7 de 7 critérios em sim. Vistos falhando antes da correção, com esqueletos vazios das peças novas para a
falha ser de comportamento e não de import: os quatro cenários de ponta a ponta do defeito (a comanda
cobrada voltou aberta, a comanda nova sumiu, o item lançado sem internet sumiu, e a comanda aberta e
cobrada sem internet deu lugar à da abertura), os quatro do gancho que dependem de gravar, o de
`atualizarSnapshot` que grava e seis da regra pura; ao todo 15 de 41. Os que
proíbem gravar e o de outro estabelecimento já passavam, e ficam como guarda contra a correção abrir
vazamento. Depois: os 41 verdes; `npm run lint` sem erro; `npm test` 452 arquivos e 6268 testes, verde.
