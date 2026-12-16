# TD021, alertas de estoque dizem quem estava operando

## 1. Escopo
Os quatro alertas de estoque (venda sem estoque, estoque baixo, baixa recusada e falha sistêmica de
baixa) gravam quem estava operando e citam essa pessoa no texto que o gestor lê.

## 2. Fora de escopo
- Coluna nova em `jarvas_insights`: o operador vai em `origem` (jsonb), sem migration.
- Mostrar o nome de exibição em vez do usuário: os alertas do Jarvas já citam o usuário.

## 3. Origem e decisões que este item honra
- Pedido do dono (2026-12-16): "corrige o TD021 do estoque". Item em `docs/09_BACKLOG/tech-debt.md`.
- Padrão já existente no alerta de cancelamentos recorrentes do Jarvas (`jarvasEngine.js`):
  `origem.dados.operador` e o operador citado no texto. Entrevista pulada: o padrão define o formato.
- Alerta continua fire-and-forget e nunca bloqueia a venda (CLAUDE.md, padrões de código).
- Sem operador conhecido, grava nulo e não inventa nome.

## 4. Arquivos afetados
- `src/features/estoque/regras/estoque.js` (os quatro `eslint-disable` do TD021 saem)
- `src/features/estoque/regras/estoque.test.js`

## 5. Critérios de aceite
1. Cada um dos quatro alertas grava `origem.dados.operador` e termina com "Venda registrada por
   <usuário>.". Prova: teste "%s grava o operador e cita no texto".
2. Sem operador, `operador` é nulo e o texto não cita ninguém. Prova: teste "sem operador conhecido".
3. No lote de baixas, cada baixa recusada leva o operador dela. Prova: teste "no lote, cada baixa".
4. Nenhum `eslint-disable` do TD021 sobra. Prova: `grep "eslint-disable.*TD021" src/features/estoque/regras/estoque.js` vazio.

## 6. Edge cases
- O dedupe mantém um alerta aberto por produto: o operador registrado é o da primeira ocorrência.
- Usuário só com espaços conta como desconhecido.

## 7. Aprovado sem ressalvas
Os 4 critérios em sim, lint sem erro, suíte e build verdes.

## Resultado da review (2026-12-16)
4 de 4 critérios em sim. Os 6 testes novos foram vistos falhando antes e passando depois. `npm run lint` sem erro; `npm test` 433 arquivos e 6083 testes, verde; build limpo.
