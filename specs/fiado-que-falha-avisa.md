# Fiado que não entra na conta do cliente avisa o operador

## 1. Escopo
Quando a venda grava mas o lançamento do fiado (a conta a receber que vira saldo devedor do cliente)
é recusado pelo servidor por motivo que não é queda de rede, o PDV avisa o operador na tela, com o
nome do cliente e o valor a lançar à mão, e registra a falha para diagnóstico. A venda não é travada
nem desfeita.

## 2. Fora de escopo
- Falha de rede: já entra na fila offline (`insert_lancamento`) e é reenviada; o caminho fica igual.
- Receita de pagamento que não é fiado (dinheiro, Pix, cartão) recusada pelo servidor: segue
  fire-and-forget como antes, porque não deixa dívida de cliente para trás.
- PDV rápido do celular: não aceita fiado (bloqueia o método por falta de cliente), então não passa
  por este aviso.
- Lançar o fiado de novo sozinho: erro de permissão ou validação repetiria o mesmo erro.

## 3. Origem e decisões que este item honra
- Achado na varredura da rodada (2026-12-16): em `useFinalizarPagamento`, o `{ error }` do
  `criarLancamento` só era olhado para erro de rede; qualquer outro erro era descartado sem log nem
  aviso. O saldo devedor do cliente vem de `lancamentos`, então a venda no fiado saía como paga e o
  cliente ficava sem a dívida.
- Mesmo padrão de "venda registrada, mas algo falhou" do PDV: o aviso vai pelo `notify` em vermelho
  (como "Pedido lançado, mas não saiu na produção"), e o diagnóstico por `reportarFalha`, sem nome do
  cliente, sem valor e sem a mensagem crua no contexto.
- O aviso chega por um callback `onAviso` de `finalizarPagamento`, irmão do `onNfce`: o lançamento
  continua em segundo plano, sem atrasar a venda.

## 4. Arquivos afetados
- `src/features/pdv/hooks/useFinalizarPagamento.js`
- `src/features/pdv/hooks/usePdv.js` (liga `onAviso` ao `notify`)
- `src/features/pdv/hooks/useFinalizarPagamento.test.jsx`

## 5. Critérios de aceite
1. Fiado recusado por erro que não é de rede: a venda conclui, o operador lê "A venda foi registrada,
   mas o fiado não entrou na conta de João Silva. Lance R$ 30,00 na ficha do cliente." e a falha é
   reportada com `risco: "fiado_sem_divida"`, comanda e id da venda, sem dado do cliente. Prova: teste
   "erro que não é de rede: a venda conclui...".
2. Sem o nome do cliente, o aviso diz "na conta do cliente", com o valor formatado por
   `formatarReais`. Prova: teste "sem o nome do cliente em mãos".
3. Erro de rede no fiado vai para a fila, sem aviso e sem reporte. Prova: teste "erro de rede no fiado
   continua indo para a fila".
4. Fiado gravado com sucesso não mostra aviso. Prova: teste "fiado gravado com sucesso".

## 6. Edge cases
- Pagamento dividido (parte em dinheiro, parte no fiado): só a parte do fiado gera aviso, com o valor
  dela.
- Chamador que não passa `onAviso`: a falha ainda é reportada, e a venda segue igual.

## 7. Aprovado sem ressalvas
Os 4 critérios em sim, lint sem erro, suíte verde.

## Resultado da review (2026-12-17)
4 de 4 critérios em sim. Os testes dos critérios 1 e 2 foram vistos falhando antes (o aviso nunca
chegava) e passando depois; os dos critérios 3 e 4 já passavam e travam o comportamento. `npm run lint`
sem erro; `npm test` 433 arquivos e 6103 testes, verde.
