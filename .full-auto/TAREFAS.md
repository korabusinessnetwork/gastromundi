# Tarefas, alertas do Dependabot (2026-12-07)

Critério comum: `npm audit` sem alerta na pasta, e a verificação da pasta verde.

- [x] T1 tools/ciclo-lab/seed: vitest, @vitest/ui, vite e react-router-dom sem alerta; molde com build e testes verdes numa cópia de rascunho. trilha: seed
- [x] T2 raiz: cadeia vite-plugin-pwa, workbox-build, glob e minimatch sem alerta; suíte, lint e build verdes, sw.js gerado. trilha: raiz
- [x] T3 ponte: tar corrigido; testes da ponte verdes. trilha: ponte
- [~] T4 (falta o CI do Windows) printer: tar, rimraf, temp, electron-winstaller e cadeia do electron-builder sem alerta; testes do printer verdes; instalador compilado no CI. trilha: printer
- [x] T5 bot/importador-cardapio: tar corrigido, xlsx sem alerta, lockfile versionado, testes do bot verdes. trilha: bot
- [~] T6 nota de atualização, PR, CI verde e merge na main. depende: T1..T5
