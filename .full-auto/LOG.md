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
- 1.3 (parte 5): D-12, estado do caixa relido do banco ao voltar para o app e antes de sangria ou suprimento (regra estadoDoCaixaDaConfig com teste; teste de provider que falha sem a correção e passa com ela). Suíte 386 arquivos, 5793 testes, lint limpo.
- 1.3 (parte 6): R-12, recebido e troco pela mesma regra nos dois aparelhos (linhaDePagamento e faltaEmDinheiro em pdv/regras/pagamento.js, com testes); no celular, recebido em branco vale o valor exato e a dica do campo diz isso.
- 1.3 (partes 5 e 6): PR #229 mesclado.
- 1.4 (parte 1): T-02 número da comanda inteiro no Palm (foto conferida), T-03 fonte do estabelecimento no body (guarda), T-04 Admin não salva depois de falhar a leitura e oferece Recarregar (teste), T-06 comanda livre legível e com dica sem mouse (teste).
- 1.4 (parte 2): T-05, 76 botões só de ícone ganharam aria-label (24 copiando o title, 52 pelo ícone e pela ação, revisados à mão: Fechar, Remover, Limpar busca, Cancelar edição...); guarda botaoSoIconeGuard na suíte. Suíte 388 arquivos, 5801 testes, lint limpo.
- 1.4: PR #230 mesclado.
- 1.5: P-06 fila insiste por 30 minutos (testes), P-09 vigia religa a Ponte muda por 30 segundos (regra com teste, ligada no main.js) e o texto da tela aponta para Sair do Kora Printer, P-08 botão Liberar o celular no Wi-Fi na janela. Kora Printer 1.4.0. Suíte 388 arquivos, 5804 testes, lint limpo.
- 1.5: PR #231 mesclado, instalador 1.4.0 verde no Windows.
- 1.6: roteiro docs/05_FLUXOS/voltar-uma-versao.md (I-13). Proteção da branch sem permissão nesta sessão (403); I-04, I-06, I-07, I-09 e I-10 viraram pendências do dono com passo a passo.
