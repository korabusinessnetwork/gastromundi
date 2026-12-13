# Decisões, Onda 4

- **D-17:** só as tabelas sensíveis (clientes, lançamentos) ganharam colunas por extenso. Produtos e combos ficam com `select("*")`: não estão na lista do CLAUDE.md e trocar arriscaria sumir um campo de alguma tela.
- **D-19:** a cópia offline sai no logout só com a fila vazia. O teste antigo dizia que ela servia para reabrir sem internet, mas depois do sair os dois caminhos offline exigem a sessão local, que o logout apaga.
- **D-20:** 400 fechamentos na carga (mais de um ano, um por dia).
- **D-12:** o caixa continua nascendo "aberto" na tela até a carga; a conferência no banco antes de cada venda é o que protege. Começar como "desconhecido" faria a tela piscar "caixa fechado" na abertura.
- **4.2, devolver a pergunta do Jarvas quando a IA falha:** não feito. Conferir a chave antes de gastar cobre o caso comum; devolver a cota depois da chamada pediria uma função nova no banco.
- **4.2, guarda de travessão nas funções:** passa para a 4.5, junto com ponte e printer. Nas funções o guarda pegaria também as mensagens de log, então precisa separar o que é tela do que é log.
- **Funções publicadas na 4.9:** manage-user, jarvas-assistente, ler-cardapio-ia, assinatura-recarga, emitir-nfce, reenviar-nfce, cancelar-nfce, importar-dados (e cadastro-self-service, que usa o guardaEntrada).
- **4.3, B-15/X-13:** em vez de conferir quem chama dentro das duas funções (o que quebraria a vitrine, que consulta a assinatura de outro estabelecimento pelo delivery_tenant_por_slug), o acesso direto foi tirado. Quem usa são funções do dono, que continuam podendo.
- **4.3, D-09 (índice único de comanda aberta):** não feito. A comanda nova que sobe da fila sem internet bateria no índice e a fila descartaria os itens. Continua valendo a conferência no computador e no celular antes de criar.
- **4.3, X-14 (nascimento pela vitrine):** mantido. Preencher a data de nascimento vazia pelo pedido é o "pergunta uma vez" da tela, uma escolha de produto; o teto geral de pedidos entrou.
- **4.3, X-17 no hook:** "sem papel" vai como JSON null; `jsonb_set` com valor nulo apagaria o token inteiro.
- **4.4, S-03:** em vez de remontar a nota no servidor (as regras do navegador importam por "@/" e o Deno não resolve), a função confere os itens com a venda gravada e recusa o que não bate, com folga de um centavo por item (arredondamento de item a peso).
- **4.4, S-04:** trava numa tabela própria (20270119), tomada antes de numerar e solta no finally; sem a tabela a função segue como antes, para não quebrar se for publicada antes da migration.
- **4.4, S-08:** a fila só pega nota com XML assinado; um status próprio para reserva sem XML pediria mudar o CHECK de status e fica para quando a NFC-e for ligada.
- **4.4, R-01:** com regime normal, a base do ICMS continua no vProd; desconto rateado ainda não abate a base. Os estabelecimentos de hoje são Simples (sem base). Revisar junto com a homologação do primeiro cliente de regime normal.
