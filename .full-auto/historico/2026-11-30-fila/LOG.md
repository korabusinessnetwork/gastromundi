# Log

- 2026-11-30 T00 Dashboard no ar (PR #141), conferido no site.
- 2026-11-30 T07 T08 anúncio UDP e pareamento: 9 testes; Ponte real testada (anúncio recebido na 8125, código certo 200, errado 401, 5 erros 429).
- 2026-11-30 T02 motor: teste de equivalência (mesmas linhas, impressora e id que o despacho do sistema), 325 testes de impressão verdes; bundle de 17 KB roda no Node puro.
- 2026-11-30 T03 T04 config local e /documento: 4 testes de validação; Ponte real com 2 impressoras de rede falsas: comanda dividida em COZINHA e BAR, repetição ignorada, área padrão no /imprimir, importação só uma vez.
- 2026-11-30 T09 T10 app Android e workflow integrados (commit da frente APK); compilação real pendente no Actions.
- 2026-11-30 T05 sistema → Kora Printer: comanda por /documento, papéis por tipo papel com layout do Kora Printer (testado ao vivo), importação automática; tela de Impressão nova com 4 testes; suíte 5408 verde.
- 2026-11-30 T06 feita: tela Impressoras e áreas na janela do Kora Printer. Prova: Playwright dirigiu a janela no xvfb, salvou, e impressao-config.json trouxe Sobremesas e Coca-Cola no Bar e papel 58 mm; suíte 5424 verde, build e lint ok.
