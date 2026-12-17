# Fila offline não é enviada com ninguém logado

## 1. Escopo
Sair do sistema sem internet (pelo botão Sair, pela inatividade de 30 minutos ou pelo teto de 8 horas)
não faz mais a fila de vendas e comandas guardadas sumir quando a internet volta. A fila só é enviada
com alguém logado, com o estabelecimento da sessão conhecido e com o token do Supabase guardado no
navegador. Na tela de login ela fica guardada, e sobe quando alguém do mesmo estabelecimento entra de novo.

Duas pontas:
- O dreno da fila (`useDrenoFilaOffline`) confere a sessão antes de enviar, e o reenvio de cada minuto
  é desarmado no logout e rearmado no login.
- O logout zera o estabelecimento da sessão (`tenantIdRef`) mesmo quando o `signOut` falha.

## 2. Fora de escopo
- Mostrar na tela as operações recusadas no reenvio (C13 da mesma varredura).
- Token vencido no reenvio com alguém logado (pendência 3 do ADR-013).
- Conferir a sessão a cada operação durante um envio que já começou (ver edge cases).
- A outra aba que continua parecendo logada depois que uma aba sai sem internet: a tela dela não muda;
  só a fila deixa de ser enviada por ela.

## 3. Origem e decisões que este item honra
- Rodada 193, achado C9 da varredura de 2026-12-17 (`docs/09_BACKLOG/varredura_2026-12-17.md`), com a
  cadeia conferida no código: o logout não zerava `tenantIdRef`; sem rede o `signOut` devolve erro antes
  de apagar a sessão, então o SIGNED_OUT (único lugar que zerava o estabelecimento) não acontecia; o
  logout apagava o token na mão; e o dreno, que roda também na tela de login, só olhava rede e carga.
  As operações saíam com a chave anônima, o banco recusava, e a recusa, que não é erro de rede, tirava a
  venda da fila de vez.
- Achado na conferência, além da varredura: o reenvio de cada minuto guarda a função da renderização em
  que foi armado. Conferir o usuário dentro dela não bastava, porque ela continuaria vendo quem saiu. Por
  isso `logado` entra nas dependências dos dois efeitos do dreno.
- D-19 (`snapshot.js`): a cópia offline fica quando há fila, porque a fila espera o próximo login. Esta
  rodada é o que faz o código cumprir essa suposição.
- D-08 e o isolamento por estabelecimento (`fila.js`): operação de outro estabelecimento continua pulada
  e guardada; nada mudou ali.
- Decisão: "sessão válida" aqui é o estabelecimento da sessão no ref e o token do Supabase guardado neste
  navegador (`lerTokenAuthLocal`). É o token que autoriza as gravações, e conferir a presença dele cobre
  também a outra aba que ficou aberta quando esta saiu sem internet.
- Entrevista pulada: a varredura e a tarefa definem o comportamento.

## 4. Arquivos afetados
- `src/app/useDrenoFilaOffline.js` (trava de sessão e `logado` nas dependências)
- `src/context/SessaoProvider.jsx` (`logout` zera `tenantIdRef`)
- `src/test/sessaoDeTeste.js` (novo: abre o app logado nos testes do contexto)
- `src/app/useDrenoFilaOffline.sessao.test.jsx` (novo)
- `src/context/AppContext.filaAoSair.test.jsx` (novo)
- Testes que abriam o app sem sessão e dependiam do dreno rodar assim, agora abrem logados:
  `useDrenoFilaOffline.periodico.test.jsx`, `AppContext.offlinePontaAPonta.test.jsx`,
  `AppContext.estoqueIdempotencia.test.jsx`, `AppContext.vendaCancelamento.test.jsx`

## 5. Critérios de aceite
1. Deslogado, a volta da rede não envia a fila. Prova: teste "deslogado, a volta da rede não manda a fila".
2. Sem o estabelecimento da sessão ou sem o token no navegador, a fila não é enviada. Prova: testes "sem o
   estabelecimento da sessão" e "sem o token do Supabase neste navegador".
3. Sair com o reenvio de cada minuto armado faz ele parar de tentar, mesmo com o estabelecimento ainda no
   ref. Prova: teste "sair com o reenvio de cada minuto armado faz ele parar de tentar".
4. Logout com o `signOut` falhando zera o estabelecimento da sessão. Prova: teste "sair com o signOut
   falhando zera o estabelecimento da sessão" (o carimbo da fila depois de sair é nulo).
5. Ponta a ponta: sem internet, a operação vai para a fila; sai-se ainda sem internet; a rede volta com a
   tela de login aberta e nada é enviado como visitante, a fila continua com a operação; alguém do mesmo
   estabelecimento entra e a operação sobe. Prova: teste "a rede volta na tela de login e a fila fica
   guardada; quem entra de novo do mesmo estabelecimento a envia".
6. Quem entra de novo, com a rede de pé, envia a fila sem esperar a rede ou a carga mudarem. Prova: teste
   "quem entra de novo, com a rede de pé, manda a fila guardada".
7. Os fluxos de reenvio que já existiam continuam iguais com alguém logado (idempotência da venda e da
   baixa, alerta de baixa recusada, reenvio de cada minuto, D-08). Prova: os testes desses arquivos,
   agora abrindo com sessão, todos verdes.

## 6. Edge cases
- Inatividade de 30 minutos e teto de 8 horas usam o mesmo `logout`: cobertos pela mesma correção.
- Outro estabelecimento entra no mesmo navegador: as operações do primeiro continuam puladas e guardadas
  (isolamento de `fila.js`), e sobem quando alguém do primeiro entrar.
- Duas abas, uma sai sem internet: o token some do navegador, e a outra aba deixa de enviar a fila porque
  a trava confere o token na hora de enviar.
- Reabrir sem internet com o login vencido (D-08): usuário da sessão local, estabelecimento do token
  guardado e token presente; a fila sobe quando a rede volta, como antes.
- Sair no meio de um envio que já começou, com a rede de pé: as operações daquele envio seguem; a trava
  vale para o próximo. Fora do escopo desta rodada.

## 7. Aprovado sem ressalvas
Os 7 critérios em sim, lint sem erro, suíte e build verdes.

## Resultado da review (2026-12-17)
7 de 7 critérios em sim. Os 7 testes novos foram vistos falhando antes da correção pelo motivo certo (o
de ponta a ponta registrou a operação enviada como visitante e recusada) e passando depois. 14 testes
antigos, em 4 arquivos, dependiam do dreno rodar sem ninguém logado; passaram a abrir com sessão pelo
ajudante `src/test/sessaoDeTeste.js`, sem mudar o que medem. `npm run lint` sem erro; `npm test` 444
arquivos e 6172 testes, verde; build limpo.
