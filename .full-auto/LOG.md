# Log

- 0.1: migration 20270105 aplicada; catálogo conferido; admin de outro estabelecimento via 21 comandas arquivadas e agora vê 0; trava de login conta (restantes 4 depois de uma falha).
- 0.1: revisão de segurança sem achado. Ela apontou que o índice de uma nota por venda brigava com a reserva com falha da emitir-nfce; migration 20270106 restringe a 'autorizada', aplicada e conferida.
- 0.1 (prova refeita): a primeira simulação buscava o id do estabelecimento já no papel de usuário, e a RLS escondia a tabela, então o token saía sem estabelecimento. Refeita com o id fixo: caixa da Casa Coffee com o estabelecimento no token vê 0 das 21 comandas arquivadas do GastroMundi.
- 0.1: PR #221 mesclado.
- 0.2: ORIGENS_PERMITIDAS criada (https://*.kora.codes,http://localhost:5173); manage-user, provisionar-estabelecimento, importar-dados e ler-cardapio-ia publicadas em 2026-12-07 23:32; origem de fora sem Allow-Origin e origem do sistema aceita nas quatro e na emitir-nfce.
- 0.3: migration 20270107 aplicada; como caixa da Casa Coffee (transação desfeita): primeira gravada, repetida ja_existia, 1 item e 1 pagamento, estabelecimento do token, item inválido desfaz a venda inteira, garçom recusado; vendas na publicação do Realtime e com o gatilho de transmissão. Suíte 369 arquivos, 5688 testes, lint limpo.
- 0.3: revisão de segurança sem achado; PR #222 mesclado.
- 0.4: abas sincronizadas pelo BroadcastChannel (teste com duas abas), trava entre abas no reenvio (Web Locks), reenvio a cada minuto com pendência, id do lançamento gerado no app e duplicado conta como sucesso, itens de comanda reenviados pela gravar_itens_comanda com a base, comanda nova reenviada sem regravar por cima. Suíte 371 arquivos, 5702 testes; lint e build limpos.
- 0.4: PR #223 mesclado.
- 0.5: Ponte numa cópia de rascunho: prova do desafio confere com a chave; pedido com preço 0 gravado a 89,90 pelo cardápio (total 179,80); item fora do cardápio recusado (422); chave trocada no disco e a antiga recusada (401). Testes da Ponte e do Kora Printer: 27 arquivos, 479 testes. App Android: só compila no CI.
- 0.5: a revisão de segurança achou dois furos e os dois foram corrigidos: a prova agora inclui o ip:porta que respondeu (desafio repassado não engana), conferido numa Ponte rodando; a origem é lida pelo Uri do Android e recusa usuário, caminho, parâmetro, fragmento e barra invertida.
- 0.5: CI verde (lint, testes, build, CodeQL Java, APK e instalador 1.3.0 no Windows).
