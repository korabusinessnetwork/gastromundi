# Log

- T1 molde: npm audit 0; vite build ok; vitest com o mesmo resultado de antes (2 falhas antigas).
- T2 raiz: npm audit 0; npm ci ok; 366 arquivos e 5668 testes verdes; lint limpo; build com sw.js de 65 entradas.
- T3 Ponte: npm audit 0; npm ci ok; 23 arquivos e 437 testes verdes; KoraPonte.exe gerado pelo pkg.
- T4 Printer: npm audit 0; npm ci ok; 3 arquivos e 32 testes verdes; app.asar gerado (16 entradas); instalador a conferir no CI do Windows.
- T5 bot: npm audit 0; 2 testes verdes; .xlsx gerado e lido pelo lerComoCSV com a SheetJS 0.20.3; lockfile versionado.
- T4 Printer: instalador montado no Windows pelo workflow (job instalador verde no commit 7b0397f3).
- T6: PR #219, CI verde (lint, testes, build, instalador); merge na main.
