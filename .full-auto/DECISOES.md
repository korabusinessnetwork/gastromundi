# Decisões

- T02: o roteiro inteiro de telas leva mais de uma hora; a comparação React 18 contra 19 foi feita nas 72 telas fotografadas nas duas versões (site, PDV, pagamento, relatórios, Console, login, Palm, pautas, cardápio), todas idênticas. Suficiente para o critério "telas principais sem erro".
- Lockfile: o npm desta máquina reescreve campos libc e dev; o lock commitado leva só as entradas que mudaram de versão.
- T07: versões novas conferidas por git ls-remote: checkout v7, download-artifact v8, setup-node v7, upload-artifact v7, codeql-action v4, setup-java v6, gradle/actions v6. Entram todas na mesma rodada.
- T05: jsdom 31 já testado numa cópia separada, suíte 5531 verde. Exige Node 22.22.2 ou mais novo; o CI usa Node 22 atual.
- T03: Electron 45.6.1 (a mais nova da linha 45). O Kora Printer sobe para 1.1.0 junto, para a publicação automática entregar o Electron novo e a ordem dos blocos do T01, que ainda não estava no instalador 1.0.0. O versao.json do site aponta para o 1.1.0; entre o deploy do site e o fim do workflow do Windows (uns 10 minutos), o link do aviso pode dar 404.
- T04: o Sentry 11 coleta por padrão usuário, cookies, cabeçalhos, corpos e parâmetros de URL (opção nova dataCollection). Tudo desligado de forma explícita, com teste, pela regra de vazamento zero. O @sentry/vite-plugin subiu junto para 11.23.0 (mesmo monorepo), senão ficavam cinco cópias do @sentry/core no pacote.
- Interrupção do dono: Console quebrando no celular e aba Dashboard nova. Vira rodada própria logo depois do T04, antes do T05.
- Console (pedido do dono): Dashboard entrou como segunda aba, não como a que abre. Tornar a primeira muda o endereço padrão do Console e 28 testes de URL; o pedido foi "uma aba dashboard também". Trocar depois é uma linha em ABAS_CONSOLE.
- Console no celular: o banco foi conferido com o token real da plataforma (hook de token) e entrega tudo; o "faltando coisa" era a fila de abas rolando para o lado e as tabelas com as colunas escondidas.
- T08: chokidar 6 exige Node 22.22; o alvo do .exe do bot passou de node18 para node22 e o README diz a versão nova. O bot não tem lockfile, como antes.
