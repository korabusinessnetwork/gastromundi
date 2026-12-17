# Financeiro não mostra lucro inventado quando as fichas técnicas não carregam

## 1. Escopo
No Financeiro, quando as fichas técnicas não carregam, o cartão de lucro fica sem valor ("—") com o
rótulo "Lucro (o custo dos produtos não carregou)", e um aviso acima dos cartões explica, com "Tentar de
novo", que refaz a carga das fichas.

## 2. Fora de escopo
- O relatório de Desempenho (`DesempenhoReport.jsx`) e o painel inicial (`useDashboard.js`), que também
  ignoram a falha das fichas: registrados no histórico do loop para uma próxima rodada.

## 3. Origem e decisões que este item honra
- Item 9 da varredura de 2026-12-16; pedido do dono em 2026-12-17: "Faça o próximo".
- A varredura sugeria usar o `setAviso` que a tela já tem, mas `carregar()` limpa esse aviso a cada
  leitura dos lançamentos: o estado da carga das fichas ficou próprio. O cartão sem número segue a regra
  "ainda não sei nunca é dito como não existe" (`memory/patterns.md`), e "—" é o marcador de valor
  ausente permitido pela regra do travessão. Entrevista pulada: a varredura define o comportamento.

## 4. Arquivos afetados
- `src/features/financeiro/desktop/FinanceiroView.jsx`, `ResumoCards.jsx`
- `src/features/financeiro/desktop/FinanceiroView.test.jsx`

## 5. Critérios de aceite
1. Fichas que falham: o cartão mostra "—" com o rótulo novo, sem "sem ficha técnica". Prova: teste "não
   mostra lucro inventado".
2. O aviso aparece acima dos cartões, e "Tentar de novo" recarrega as fichas e volta o lucro calculado.
   Prova: o mesmo teste.
3. Fichas que carregam continuam como antes. Prova: testes de lucro existentes.

## 6. Edge cases
- Lançamentos e fichas falhando juntos: vale o aviso de lançamentos, que já tira os cartões da tela.

## 7. Aprovado sem ressalvas
Os 3 critérios em sim, lint sem erro, suíte e build verdes.

## Resultado da review (2026-12-17)
3 de 3 critérios em sim. O teste novo foi visto falhando antes e passando depois.
