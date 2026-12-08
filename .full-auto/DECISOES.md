# Decisões, Onda 1

- **1.1, reserva da cobrança do cadastro:** o cobranca_id recebe "criando:<hora>" antes de chamar o gateway, e só reserva quem ainda vê o campo exatamente como leu. Reserva com mais de 2 minutos é de um pedido que caiu no meio e pode ser retomada. Não precisa de migration.
- **1.1, R-10:** pagamento sem valor informado pelo gateway também não credita, porque não dá para conferir.
- **1.3, cupom impresso:** também passou para vírgula (R$ 6,00). Era o mesmo formatador antigo e o cupom é lido pelo cliente.
- **1.3, R-05:** seguiu o CAIXA.md (contagem informada e justificativa acima do limite), que prevalece sobre o comportamento antigo de vir preenchido. Limite padrão de R$ 1,00; deixar configurável por estabelecimento fica anotado.
