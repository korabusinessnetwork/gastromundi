# NFC-e com troco fecha a conta da SEFAZ, e a cortesia não gasta número de nota

## 1. Escopo
- **C3.** Na nota de uma venda em dinheiro com troco, cada pagamento sai com vPag = o que o cliente
  entregou (valor mais troco) e vTroco = o troco, de modo que soma de vPag menos vTroco seja igual ao
  valor da nota, como a SEFAZ exige (rejeição 869). O cupom na tela passa a mostrar "Dinheiro R$ 50,00,
  troco R$ 2,10" numa conta de R$ 47,90, e não mais "R$ 47,90, troco R$ 2,10".
- **C4.** Venda sem valor a pagar (cortesia, desconto de 100%) não pede a nota: o caixa não chama a
  função de emissão, nenhum número de nota é reservado, nada entra na fila de reenvio, e quem está no
  caixa vê o motivo ("Venda sem valor a pagar não gera nota fiscal."). A função `emitir-nfce` também
  recusa esse pedido antes de ler a venda, de pegar a trava e de reservar número, para proteger do caixa
  que ainda não foi atualizado.
- **C4, fila de reenvio (ajuste depois da revisão).** O dreno da fila trata `sem_valor` como desfecho
  conclusivo: a nota de cortesia que já está na fila sai na primeira passada, sem chamar a função de
  emissão. Vale para a cortesia enfileirada antes desta correção e para a que um caixa com a página
  antiga enfileira depois de receber o 422 da função nova.

## 2. Fora de escopo
- O resto do dreno da fila (`src/app/useDrenoFilaOffline.js`), que é da frente C9. Aqui muda só o
  trecho de `reemitirNfceOffline`, ver item 3.
- Emitir algum documento fiscal para a cortesia (tPag 90, CFOP de bonificação, NF-e modelo 55). Fica
  como decisão do dono com o contador, ver item 3.
- Conferir na função de borda que soma de vPag menos vTroco bate com o vNF. A correção do C3 é na
  montagem, que é a única origem dos pagamentos.
- Inutilizar os números já gastos por cortesias antes da correção.

## 3. Origem e decisões que este item honra
- Rodada 191. Achados C3 e C4 da varredura de 2026-12-17 (`docs/09_BACKLOG/varredura_2026-12-17.md`),
  lote de gravidade alta sem decisão nem migration; pedido do dono em 2026-12-17: "Comece pela
  recomendação de ordem, e rode em paralelo".
- C3 já tinha sido pedido na revisão de 2026-12 (R-01, frente 4): o teste do cupom
  (`nfceDanfe.test.js`) usava o formato certo, mas `nfceVenda.test.js` fixava o errado. O teste antigo
  foi ajustado e explica no próprio corpo por que mudou.
- C4, decisão tomada aqui: **não pedir a nota quando não há valor a pagar**, em vez de mandar um detPag
  com tPag 90 e vPag 0 como a varredura sugeriu. Pelo que se sabe das notas técnicas, o tPag 90 (sem
  pagamento) é previsto para nota de ajuste ou devolução, e a cortesia como bonificação usaria um CFOP
  (5.910) que a NFC-e não aceita. Sem certeza de que a SEFAZ autoriza NFC-e de valor zero, mandar a nota
  arriscaria uma rejeição por venda, e cada rejeição também consome número. Não pedir é o caminho que
  nunca gasta número. **Decisão do dono:** se a cortesia precisa de algum documento fiscal, e qual.
- A regra mora em `nfceConferencia.js`, que não tem import e por isso é carregada também pela função de
  borda (Deno): o caixa e o servidor usam a mesma regra e a mesma frase.
- `sem_valor` não gera evento no Jarvas: nenhuma nota foi pedida, e a cortesia antiga que ainda está na
  fila passaria pelo `emitirDocumentoFiscal` a cada minuto, criando um evento por minuto.
- A recusa da função de borda devolve 422 com `motivo: "sem_valor_a_pagar"`. Um caixa desatualizado lê
  isso como erro e segue reenviando, mas sem gastar número. 412 não serve: o caixa entenderia que o
  estabelecimento não emite e venderia sem nota por um minuto.
- Ajuste da revisão independente: a primeira versão deixava o dreno para "quem integra", porque o arquivo
  é da frente C9. O revisor mostrou que isso deixava a cortesia na fila para sempre (o indicador de
  pendências nunca zera, a releitura das comandas ao voltar para o app para de rodar e a emissão é
  chamada a cada minuto), e que a C9 (commit 4df7d44) não toca nas linhas de `reemitirNfceOffline`.
  Conferido: o diff da C9 aplica por cima desta mudança sem conflito. O teste novo guarda ele mesmo o
  token da sessão no navegador, que a C9 passa a exigir para drenar, e passa com e sem a C9 aplicada.

## 4. Arquivos afetados
- `src/features/fiscal/regras/nfceVenda.js` (`montarVendaFiscal`, vPag com o troco)
- `src/features/fiscal/regras/nfceConferencia.js` (`notaSemValorAPagar`, `MENSAGEM_SEM_VALOR_A_PAGAR`)
- `src/features/fiscal/dados/fiscal.js` (`emitirDocumentoFiscal` devolve `sem_valor` sem chamar a função)
- `src/features/fiscal/regras/nfceMensagem.js` (mensagem do desfecho `sem_valor` na janela do cupom)
- `supabase/functions/emitir-nfce/index.ts` (recusa antes de ler a venda, da trava e de numerar)
- `src/app/useDrenoFilaOffline.js` (`reemitirNfceOffline` tira `sem_valor` da fila)
- Testes: `nfceVenda.test.js`, `nfceConferencia.test.js`, `fiscal.test.js`, `nfceMensagem.test.js`,
  `useFinalizarPagamento.test.jsx`, `useDrenoFilaOffline.nfce.test.jsx`

## 5. Critérios de aceite
1. Com troco, vPag é o valor entregue e soma de vPag menos vTroco é igual ao valor da nota, também em
   pagamento dividido e com taxa de serviço e desconto. Prova: testes "conta de R$ 47,90 paga com
   R$ 50,00", "pagamento dividido entre dinheiro com troco e Pix também fecha" e "com taxa de serviço e
   desconto, a conta continua fechando".
2. A soma de valor e troco não tem ruído de ponto flutuante, e sem troco nada muda. Prova: testes "soma
   valor e troco em centavos" e "sem troco, vPag segue igual ao valor do pagamento".
3. O teste que fixava o formato errado passa a exigir o certo e explica por quê. Prova: "mapeia
   método→tPag e anexa troco só quando > 0" (vPag 50, vTroco 10).
4. Cortesia não chama a função de emissão e devolve `sem_valor` com o motivo, inclusive com taxa de
   serviço, com dinheiro digitado numa conta zerada e com a sessão vencida (que antes virava erro e ia
   para a fila). Prova: os 5 testes de "emitirDocumentoFiscal, venda sem valor a pagar".
5. O desfecho `sem_valor` não entra na fila e chega à tela com a mensagem. Prova: teste "venda sem valor
   a pagar não entra na fila e o motivo chega à tela" e "sem_valor explica que a venda sem valor a pagar
   não gera nota".
6. A função `emitir-nfce` recusa a nota sem valor a pagar com 422 antes da trava e antes de reservar
   número, com a regra importada de `nfceConferencia.js`. Prova: testes de "a função emitir-nfce recusa
   antes de reservar número".
7. A nota de cortesia que está na fila sai na primeira passada do dreno, sem chamar a função de emissão,
   e o indicador de pendências zera; a nota de venda paga que não saiu continua na fila. Prova: os 2
   testes de `useDrenoFilaOffline.nfce.test.jsx`, com a fila, o dreno e o `emitirDocumentoFiscal` de
   verdade.

## 6. Edge cases
- Pagamento com menos de um centavo (0,004) conta como sem valor a pagar.
- Cortesia com taxa de serviço: antes a conferência da função respondia "não confere com a venda" e a
  nota ia para a fila; agora o caixa nem pede, e a função recusa antes da conferência.
- Dinheiro digitado numa conta zerada gera troco no pagamento, mas o pagamento tem valor zero e é
  descartado: continua sem valor a pagar.
- Pagamento dividido com troco em mais de um pagamento em dinheiro: cada um leva o seu vPag, e o vTroco
  da nota é a soma dos trocos (já era assim no `montarXmlNfce`).
- Desconto parcial não muda nada: há valor a pagar e a nota segue o caminho de sempre.
- Caixa com a página antiga depois da publicação da função: recebe 422, trata como erro e enfileira a
  cortesia; ao atualizar a página, o dreno a tira da fila.

## 7. Aprovado sem ressalvas
Os 7 critérios em sim, lint sem erro, suíte e build verdes.

## Resultado da review (2026-12-17)
6 de 6 critérios em sim. 17 testes novos e 1 ajustado. Antes da correção, 16 falharam pelo motivo certo
(15 novos e o ajustado); os 2 que passavam antes são guardas de comportamento que já existia (sem troco
nada muda; o gancho só põe na fila o desfecho "erro"). `npm run lint` sem erro; `npm test` 442 arquivos
e 6182 testes, verde; build limpo.

### Ajuste depois da revisão independente (2026-12-17)
O revisor apontou um ponto, importante: o dreno da fila não tratava `sem_valor`, e a cortesia enfileirada
não saía nunca. Procede e foi corrigido em `reemitirNfceOffline` (critério 7). 2 testes novos; antes da
correção, o da cortesia falhou pelo motivo certo (a fila ficou com 1 operação em vez de 0) e o da venda
paga, que é guarda de comportamento já existente, passou. 7 de 7 critérios em sim. `npm run lint` sem
erro; `npm test` 443 arquivos e 6184 testes, verde; build limpo.

Pendências do dono:
- Publicar a função `emitir-nfce` (`supabase functions deploy emitir-nfce --no-verify-jwt`). Sem a
  publicação, o caixa novo já não pede a nota da cortesia, mas um caixa desatualizado ainda gastaria
  número.
- Decidir com o contador se a cortesia precisa de documento fiscal.
- Se algum estabelecimento já emitia nota e fez cortesia antes desta correção, há números gastos sem
  registro em Notas emitidas: conferir a sequência e inutilizar os buracos.
