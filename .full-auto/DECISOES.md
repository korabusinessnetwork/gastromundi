# Decisões, Onda 1

- **1.1, reserva da cobrança do cadastro:** o cobranca_id recebe "criando:<hora>" antes de chamar o gateway, e só reserva quem ainda vê o campo exatamente como leu. Reserva com mais de 2 minutos é de um pedido que caiu no meio e pode ser retomada. Não precisa de migration.
- **1.1, R-10:** pagamento sem valor informado pelo gateway também não credita, porque não dá para conferir.
- **1.3, cupom impresso:** também passou para vírgula (R$ 6,00). Era o mesmo formatador antigo e o cupom é lido pelo cliente.
- **1.3, R-05:** seguiu o CAIXA.md (contagem informada e justificativa acima do limite), que prevalece sobre o comportamento antigo de vir preenchido. Limite padrão de R$ 1,00; deixar configurável por estabelecimento fica anotado.
- **1.2, X-09 (garçom lê CPF dos clientes):** não mexi. O garçom tem a permissão "Clientes" por padrão (constants/roles.js), então fechar a leitura quebraria uma função do produto. Fica para o dono decidir.
- **1.2, bloqueio na desativação:** a tela não tem desativar funcionário, só excluir, e excluir agora apaga o acesso. Não há o que bloquear.
- **1.2, X-12 (autor falso no registro de atividade):** ficou anotado. Conferir o operador no banco pede mapear todos os pontos que gravam o registro; é menor.
