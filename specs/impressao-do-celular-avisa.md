# Pedido lançado pelo celular avisa no caixa quando não sai na produção

## 1. Escopo
Quando o computador do caixa imprime a via de produção de um lançamento feito pelo garçom no celular
e a impressão falha (impressora sem papel, desligada, Kora Printer fora), a tela do caixa mostra um
aviso com a comanda, no mesmo toast de erro que o PDV usa no lançamento feito nele.

## 2. Fora de escopo
- Botão de reimprimir no aviso: o aviso do PDV não oferece, e o toast hoje não aceita ação. Quem
  precisar reimprime pela Cozinha, como já faz.
- Tempo do toast (2,5 s, o mesmo do PDV para todo aviso).
- Tentar imprimir de novo sozinho.

## 3. Origem e decisões que este item honra
- Achado numa varredura (2026-12-16): em `useImpressaoLancamentos` a falha só ia para o console, e
  o pedido do celular podia nunca chegar na cozinha sem ninguém saber.
- Mesmo padrão do PDV (`usePdv`, "Pedido lançado, mas não saiu na produção"), com a comanda no texto
  porque quem está no caixa não lançou o pedido e não sabe de qual mesa ele é.
- O vigia (`ImpressaoLancamentosBridge`) mora acima das rotas e não alcança o `notify` do layout do
  computador. Em vez de mudar o vigia de lugar, o que poderia parar a impressão nas telas fora do
  layout, ele usa o mesmo `useNotification` e o mesmo componente `Notification`.
- Entrevista pulada: o comportamento certo é o que o PDV já tem.

## 4. Arquivos afetados
- `src/hooks/useImpressaoLancamentos.js`
- `src/hooks/useImpressaoLancamentos.test.js` (novo)
- `src/components/shared/ImpressaoLancamentosBridge.jsx`
- `src/components/shared/ImpressaoLancamentosBridge.test.jsx` (novo)

## 5. Critérios de aceite
1. Falha devolvida pela impressão avisa com a comanda, como erro. Prova: teste "impressora devolve
   erro".
2. Exceção na impressão avisa ("Confira a impressora.") e não quebra a fila. Prova: teste "impressão
   lança exceção".
3. Impressão que sai não avisa. Prova: teste "impressão que sai não avisa".
4. O mesmo lançamento visto de novo pelo realtime não imprime nem avisa outra vez. Prova: teste "a
   mesma falha não avisa duas vezes".
5. O aviso chega à tela do caixa. Prova: teste do bridge.

## 6. Edge cases
- Comanda com nome livre ("Mesa VIP") aparece como está, pela mesma regra `fmtComanda` de toda tela.
- Vários lançamentos falhando juntos: cada um avisa uma vez, o último aviso fica na tela.
- Aviso que der erro ao mostrar não derruba a fila de impressão.

## 7. Aprovado sem ressalvas
Os 5 critérios em sim, lint sem erro, suíte verde.

## Resultado da review (2026-12-17)
5 de 5 critérios em sim. Os testes de aviso do hook foram vistos falhando antes (o aviso nunca era
chamado) e o do bridge também (não recebia canal de aviso); todos passam depois. `npm run lint` sem
erro; `npm test` 435 arquivos e 6104 testes, verde.
