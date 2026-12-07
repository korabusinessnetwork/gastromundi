# Decisões, Onda 0

- **0.1, escrita em nfce_emitidas:** as funções de nota gravam com o login de quem chama (chave anon com o token do usuário), então tirar a escrita do usuário quebraria a emissão. A policy passou a exigir caixa, gerente ou admin, que é o mesmo papel que as funções já exigem.
- **0.1, funcionário desativado:** o hook deixa de entregar papel e estabelecimento a quem está inativo. O token que já está na mão vale até a próxima renovação (até 1 hora). Bloquear a conta no Auth na hora (ban) fica para a rodada de segurança fina da Onda 1, junto com o X-05.
- **0.1, pautas:** além de reservar o endereço, eh_socio_pautas passou a exigir conta sem estabelecimento, que é como os sócios entram.
- **0.1, senha de gerente:** voltou a versão da 20260802, com 5 falhas por minuto. A forma sem usuário (compara com todos os gerentes) continua, porque a tela usa.
- **0.1, índice de nota por venda:** restrito às notas autorizadas (20270106), porque a emitir-nfce grava uma linha pendente de reserva com falha e a tentativa seguinte da mesma venda precisa gravar a sua. O que importa é nunca haver duas notas válidas.
- **0.2, prévias da Vercel:** ficam fora de ORIGENS_PERMITIDAS. Liberar *.vercel.app abriria para qualquer site hospedado na Vercel, o que anula a proteção. Quem testa prévia usa o sistema publicado ou o localhost.
- **0.3, fechamento relendo do banco:** com o tempo real na tabela certa e a carga paginada, o fechamento já vê as vendas dos outros aparelhos. Reler a sessão do banco ao abrir o fechamento ficou para a rodada de caixa da Onda 1 (junto com R-05 e R-14), para não mexer no fechamento duas vezes.
- **0.3, vendas antigas incompletas:** as 9 vendas de 2026-06-26 sem itens e com total 0 continuam como estão; a função nova impede que surjam outras.
- **0.4, duas abas:** em vez de mudar a fila para um registro por operação no IndexedDB (troca grande no formato guardado), as abas passam a avisar umas às outras a cada gravação, e só uma drena por vez. Resolve o caso real (venda de uma aba sumir pela gravação da outra) sem migrar a fila de quem já usa.
- **0.4, D-03 (nota fiscal travando a fila):** fica na rodada de "antes de ligar a NFC-e", junto com o resto do fiscal; hoje a emissão está desligada e a nota não entra na fila.
