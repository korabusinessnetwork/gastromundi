# Desempenho e painel inicial avisam quando o custo dos produtos não carrega

## 1. Escopo
Quando as fichas técnicas não carregam:
- no relatório de Desempenho, um aviso acima da tabela de produtos explica que a margem não aparece
  agora, com "Tentar de novo", e as linhas dizem "custo não carregou" em vez de "sem custo cadastrado";
- no painel inicial, "Precisa da sua atenção" ganha "Não deu para conferir o custo dos produtos", que
  tenta de novo ao tocar.

## 2. Fora de escopo
- Mudar a regra de margem ou de custo acima do esperado.

## 3. Origem e decisões que este item honra
- Achados registrados na rodada 185 (Financeiro); pedido do dono em 2026-12-17: "Faça o próximo".
- "Ainda não sei" nunca é dito como "não existe" (`memory/patterns.md`): "sem custo cadastrado" mandava
  o dono cadastrar um custo que já existe, e "Nada pedindo atenção" era falso sem as fichas. Entrevista
  pulada: o comportamento é o mesmo da rodada 185.

## 4. Arquivos afetados
- `src/features/relatorios/desktop/DesempenhoReport.jsx` e `.css`
- `src/features/dashboard/hooks/useDashboard.js`, `src/features/dashboard/desktop/PrecisaAtencao.jsx`,
  `DashboardView.jsx`
- Testes: `DesempenhoReport.test.jsx`, `DashboardView.test.jsx`

## 5. Critérios de aceite
1. Desempenho com fichas falhando: aviso, "custo não carregou" nas linhas, sem "sem custo cadastrado"; e
   "Tentar de novo" traz a margem. Prova: teste "avisa, não diz que falta cadastrar".
2. Painel com o custo não conferido: o item aparece em "Precisa da sua atenção" e tocar chama a nova
   carga. Prova: teste "aparece em Precisa da sua atenção".
3. Com o custo conferido, nada muda. Prova: teste "com o custo conferido" e os testes existentes.

## 6. Edge cases
- Desempenho sem produtos vendidos: o aviso não aparece (não há margem a mostrar).

## 7. Aprovado sem ressalvas
Os 3 critérios em sim, lint sem erro, suíte e build verdes.

## Resultado da review (2026-12-17)
3 de 3 critérios em sim. Os 2 testes de comportamento novo foram vistos falhando antes e passando depois.
A carga em `useDashboard` não tem teste de gancho (o teste da tela substitui o gancho inteiro).
