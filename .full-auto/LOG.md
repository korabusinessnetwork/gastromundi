# Log

- 1.1: código pronto e testado (S-05 cadastro com reserva marcada com a hora, S-05 recarga com índice único, S-06, S-07, R-10). Suíte 373 arquivos, 5720 testes, lint limpo, deno check das duas funções. Falta aplicar a 20270108 e publicar as duas funções: recusado pelo classificador, aguardando o dono.
- 1.3 (parte 1): R-06 (desconto revalidado na confirmação, com motivo no botão), R-11 (parte do pagamento dividido arredondada), T-01 e R-13 (formatarReais em 28 arquivos, guarda dinheiroComVirgulaGuard), zero negativo corrigido no formatarReais. Suíte 374 arquivos, 5723 testes, lint limpo.
- 1.3 (parte 2): R-05, fechamento com contagem obrigatória por forma e justificativa acima de R$ 1,00 (regra pura conferenciaFechamento com teste; modal e testes atualizados).
- 1.1: autorizado pelo dono; 20270108 aplicada e conferida; cadastro-self-service v10 e assinatura-recarga v5 publicadas em 2026-12-08 16:45.
- 1.2: migration 20270109 aplicada; no banco real (transação desfeita): mudar total de venda recusado, cancelar passa, descancelar recusado, alterar pagamento não mexe em linha, garçom não resolve avaliação e gerente resolve. Exclusão de funcionário apaga o acesso primeiro (X-05). ler-cardapio-ia recusa sem contagem (S-10), publicada. Suíte 381 arquivos, 5777 testes, lint limpo.
- 1.2 (ajuste): a revisão de segurança mostrou que o caixa ainda podia inserir pagamento a mais numa venda fechada; 20270110 aplicada (item e pagamento só na gravação da venda; fechamentos sem exclusão). No banco real: venda grava 1/1, pagamento extra recusado. A parte do achado sobre DELETE não procedia: vendas, itens e pagamentos já recusavam exclusão.
- 1.2: PR #227 mesclado (CI verde).
- 1.3 (parte 3): R-09 já estava resolvido no computador pela outra sessão; o texto do celular passou a mostrar o percentual (teste novo). D-11: comandas relidas ao voltar para o app (gancho useReleituraAoVoltar, 4 testes) e cozinha relida ao voltar. Suíte 383 arquivos, 5783 testes, lint limpo.
- 1.3 (parte 4): D-13, aviso na tela quando parte da carga falha por motivo que não é internet (regra falhaNaCarga e AvisoFalhaNaCarga com testes). Suíte 385 arquivos, 5789 testes, lint limpo.
