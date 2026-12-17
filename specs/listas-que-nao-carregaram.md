# Histórico de ações e itens da nota avisam quando a leitura falha

## 1. Escopo
Nos Relatórios, a aba "Histórico de ações" diz "Não deu para carregar o histórico de ações." com "Tentar
de novo" quando a leitura dos logs falha, em vez de "Nenhum evento no período selecionado". No detalhe de
uma nota de entrada, os itens que não carregam viram um aviso com "Tentar de novo", em vez de uma nota
sem itens.

## 2. Fora de escopo
- Outras listas que já tratam a falha (lista de notas, lançamentos do Financeiro).

## 3. Origem e decisões que este item honra
- Item 10 da varredura de 2026-12-16, o último dela; pedido do dono em 2026-12-17: "Faça o próximo".
- "Ainda não sei" nunca é dito como "não existe" (`memory/patterns.md`). O aviso do detalhe da nota
  segue o da lista de notas (`NotaLista.jsx`). A aba de logs deixa de chamar a camada de dados direto:
  recarrega pelo gancho. Entrevista pulada: a varredura define o comportamento.

## 4. Arquivos afetados
- `src/features/relatorios/hooks/useRelatorios.js`, `src/features/relatorios/desktop/AbaLogs.jsx`
- `src/features/estoque/hooks/useNotasFiscais.js`, `src/features/estoque/desktop/notasFiscais/NotaDetalhe.jsx`
- Testes: `RelatorioView.test.jsx`, `useNotasFiscais.fornecedor.test.jsx`

## 5. Critérios de aceite
1. Logs que falham: aviso, sem "Nenhum evento", e "Tentar de novo" recarrega. Prova: teste "avisa, não
   diz que não há evento".
2. Itens da nota que falham (erro ou exceção) marcam `erroItens`, e `recarregarItens` tira o erro.
   Prova: testes "erro marca erroItens" e "exceção também marca erroItens".
3. O detalhe da nota mostra o aviso no lugar da tabela quando `erroItens`. Prova: revisão de
   `NotaDetalhe.jsx` (mesmo bloco de `NotaLista.jsx`, já testado lá).

## 6. Edge cases
- Recarga de logs que falha mantém os logs que já estavam (não zera).

## 7. Aprovado sem ressalvas
Os 3 critérios em sim, lint sem erro, suíte e build verdes.

## Resultado da review (2026-12-17)
3 de 3 critérios em sim. Os 3 testes novos foram vistos falhando antes e passando depois.
