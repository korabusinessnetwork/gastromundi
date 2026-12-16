# Conferência dos dados das migrations manuais (Onda 6, tarefa 6.4)

Origem: item 3.3 de `docs/09_BACKLOG/revisao_2026-12/PLANO_DO_QUE_FALTOU.md`. Modo Full Automático.

## Árvore resolvida

- **O que conferir:** as tabelas que as migrations preenchem (o banco montado só das migrations diz
  quais) e as migrations manuais que alteram dado existente.
- **Como, sem expor dado pessoal:** contagens, somas e colunas de cadastro, nunca nome de cliente.
- **O que fazer com o que faltar:** migration de correção, testada no banco descartável e ensaiada em
  produção só em leitura; aplicar depende do dono.

## Critérios de aceite

1. Cada tabela preenchida por migration e cada migration manual que altera dado têm uma linha no
   relatório, classificada (`CONFERENCIA_DOS_DADOS_MANUAIS.md`).
2. O que faltou tem correção em migration, com cenário no banco descartável (`70-vendas-antigas.sql`)
   e guarda (`vendasAntigasSqlGuard.test.js`).
3. A correção foi ensaiada em produção só em leitura, sem valor que não converta.

## Resultado da review (rodada 165)

Aprovado. 1: 12 linhas no relatório, uma falta real (16 vendas antigas, R$ 1.272,70). 2: 20270125,
10 conferências no cenário (103 no total), guarda verde. 3: ensaio com 16 vendas, 26 itens, 16
pagamentos, totais batendo. A migration não foi aplicada: grava em dado real.
