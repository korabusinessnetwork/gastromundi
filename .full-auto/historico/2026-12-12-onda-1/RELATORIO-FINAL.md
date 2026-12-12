# Relatório final, Onda 1 da revisão (2026-12-08 a 12)

**Resultado:** as seis rodadas da Onda 1 estão na main, cada uma com PR, CI verde e, onde mexe em segurança ou pagamento, revisão de segurança antes do merge.

| Rodada | O que muda | PR |
|---|---|---|
| 1.1 Cobrança | clique duplo não gera duas cobranças, aviso do Asaas reenviado quando o crédito falha, conta de funcionário não paga cadastro novo, crédito confere o valor pago | #226 |
| 1.2 Segurança fina | venda fechada só cancela (sem alterar nem ganhar pagamento novo), fechamento não se apaga, avaliação resolvida só pela gerência e com limite público, excluir funcionário apaga o acesso, IA não passa do teto | #227 |
| 1.3 Caixa e PDV | dinheiro com vírgula em tudo, desconto revalidado, divisão em centavos, fechamento com contagem e justificativa, comandas e cozinha relidas ao voltar, caixa entre aparelhos, troco igual nos dois aparelhos, aviso de falha na carga, comanda repetida em dois aparelhos | #226, #228, #229, este |
| 1.4 Telas | comanda inteira no Palm, fonte nas janelas, Gestão sem salvar por cima, 76 botões com nome, comanda livre legível | #230 |
| 1.5 Kora Printer 1.4.0 | fila insiste 30 minutos, Ponte travada religada, liberar firewall pela janela | #231 |
| 1.6 Infra | roteiro para voltar uma versão ruim | este |

## Em produção
- Migrations 20270108, 20270109 e 20270110 aplicadas e testadas no banco real em transação desfeita.
- Funções publicadas: cadastro-self-service, assinatura-recarga, ler-cardapio-ia.
- Kora Printer 1.4.0 publicado pelo workflow e entregue pela atualização automática.

## Ficou com o dono
- X-09: o garçom vê o cadastro completo de clientes (decisão de produto e LGPD).
- I-04 exigir CI verde na main (sem permissão nesta sessão), I-06/I-07 alertas, I-09 e-mail próprio, I-10 captcha. Passo a passo em PENDENCIAS-DO-MATHEUS.md.

## Ficou para a Onda 2
- D-08 abrir sem internet com o login vencido; fechamento relendo a sessão do banco; D-09 no Palm; X-12 autor do registro de atividade; limite de justificativa configurável por estabelecimento.

## Não testado aqui
- Kora Printer 1.4.0 num Windows com impressora real (botão do firewall e vigia).
- Pagamento real no Asaas com os ajustes da 1.1.
