# Relatório final, alertas do Dependabot (2026-12-07)

**Resultado:** `npm audit` dá 0 alertas nas cinco pastas com dependências (sistema, Ponte, Kora Printer, bot de cardápio e molde do laboratório). PR #219, mesclado na main com o CI verde, inclusive o instalador do Kora Printer montado no Windows.

## O que mudou
- Sistema: glob 14 dentro do workbox-build; o sw.js sai com as mesmas 65 entradas.
- Ponte: tar 8; executável gerado pelo pkg.
- Kora Printer: @electron/asar 4, tar 8, glob 14 e minimatch 11 por overrides.
- Bot de cardápio: SheetJS 0.20.3 (a mesma do sistema), tar 8, lockfile novo; planilha .xlsx lida de ponta a ponta.
- Molde do laboratório: vite 8, vitest 4, react-router 7, lockfile novo.

## Verificação
Suíte com 366 arquivos e 5668 testes verdes, lint limpo, build ok, testes da Ponte (437), do Kora Printer (32) e do bot (2) verdes.

## Não coberto
- O projeto Android (Kora Garçom) não pôde ser auditado aqui; o Dependabot do GitHub continua olhando ele.
- A lista do GitHub não pôde ser lida por esta sessão (403). Os 51 alertas do aviso foram reproduzidos pelo `npm audit`; o número no GitHub cai quando ele reprocessar a main.
- O molde do laboratório já tinha testes vermelhos antes, anotado em PENDENCIAS-DO-MATHEUS.md.
