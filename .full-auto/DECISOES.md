# Decisões, Onda 4

- **D-17:** só as tabelas sensíveis (clientes, lançamentos) ganharam colunas por extenso. Produtos e combos ficam com `select("*")`: não estão na lista do CLAUDE.md e trocar arriscaria sumir um campo de alguma tela.
- **D-19:** a cópia offline sai no logout só com a fila vazia. O teste antigo dizia que ela servia para reabrir sem internet, mas depois do sair os dois caminhos offline exigem a sessão local, que o logout apaga.
- **D-20:** 400 fechamentos na carga (mais de um ano, um por dia).
- **D-12:** o caixa continua nascendo "aberto" na tela até a carga; a conferência no banco antes de cada venda é o que protege. Começar como "desconhecido" faria a tela piscar "caixa fechado" na abertura.
