# Decisões, Onda 0

- **0.1, escrita em nfce_emitidas:** as funções de nota gravam com o login de quem chama (chave anon com o token do usuário), então tirar a escrita do usuário quebraria a emissão. A policy passou a exigir caixa, gerente ou admin, que é o mesmo papel que as funções já exigem.
- **0.1, funcionário desativado:** o hook deixa de entregar papel e estabelecimento a quem está inativo. O token que já está na mão vale até a próxima renovação (até 1 hora). Bloquear a conta no Auth na hora (ban) fica para a rodada de segurança fina da Onda 1, junto com o X-05.
- **0.1, pautas:** além de reservar o endereço, eh_socio_pautas passou a exigir conta sem estabelecimento, que é como os sócios entram.
- **0.1, senha de gerente:** voltou a versão da 20260802, com 5 falhas por minuto. A forma sem usuário (compara com todos os gerentes) continua, porque a tela usa.
