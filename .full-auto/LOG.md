# Log, Onda 5

- 5.1 reenvio de NFC-e: botão Reenviar agora em Notas emitidas e reenvio automático a cada 10 minutos; vitest fiscal+app 389/389, src/lib 1150/1150, eslint limpo.
- 5.2 Jarvas devolve a pergunta quando a IA falha: migration 20270120 (devolução só service_role), função de borda com finally; vitest src/lib+jarvas 1227/1227, deno check sem erro novo.
- 5.3 base do ICMS no regime normal abate o desconto; vitest fiscal 376/376, deno check do emitir-nfce com os mesmos 54 erros de antes.
- 5.4 Kora Printer volta para a versão anterior se a nova não abrir; vitest printer/lib 40/40, eslint limpo, aberto no xvfb com foto e marca limpa ao abrir.
- 5.5 token por celular, desligar celular, confirmação do primeiro vínculo e correção do primeiro vínculo no caixa; vitest ponte+printer+hooks 534/534, ponta a ponta com curl (12 passos), foto da janela no xvfb, javac sem erro de sintaxe novo.
- 5.6 importador empacotado: build:bundle com esbuild, exe gerado (60 MB), executável Linux rodado fora do repositório, node --test 4/4, passo novo no CI.
- 5.7 produção: 20270120 aplicada (authenticated e anon sem acesso à devolução, service_role com acesso, consumo devolve estabelecimento e dia, simulação com rollback); 3 funções publicadas; CodeQL corrigido (recusas em Map, versão validada); CI verde no fdb04739.
- 5.8 Origin null recusado em todas as rotas da Ponte; vitest ponte+hooks 497/497, ponta a ponta com curl (15 casos).
- 5.9 Sentry nas funções: _shared/sentry.ts com 5 testes, src/lib 1232/1232, deno check sem erro novo nas 12 funções, segredo SENTRY_DSN gravado (201), 12 funções publicadas.
