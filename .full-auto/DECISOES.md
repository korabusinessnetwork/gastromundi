# Decisões

- T02: o roteiro inteiro de telas leva mais de uma hora; a comparação React 18 contra 19 foi feita nas 72 telas fotografadas nas duas versões (site, PDV, pagamento, relatórios, Console, login, Palm, pautas, cardápio), todas idênticas. Suficiente para o critério "telas principais sem erro".
- Lockfile: o npm desta máquina reescreve campos libc e dev; o lock commitado leva só as entradas que mudaram de versão.
- T07: versões novas conferidas por git ls-remote: checkout v7, download-artifact v8, setup-node v7, upload-artifact v7, codeql-action v4, setup-java v6, gradle/actions v6. Entram todas na mesma rodada.
- T05: jsdom 31 já testado numa cópia separada, suíte 5531 verde. Exige Node 22.22.2 ou mais novo; o CI usa Node 22 atual.
- T03: Electron 45.6.1 (a mais nova da linha 45). O Kora Printer sobe para 1.1.0 junto, para a publicação automática entregar o Electron novo e a ordem dos blocos do T01, que ainda não estava no instalador 1.0.0. O versao.json do site aponta para o 1.1.0; entre o deploy do site e o fim do workflow do Windows (uns 10 minutos), o link do aviso pode dar 404.
