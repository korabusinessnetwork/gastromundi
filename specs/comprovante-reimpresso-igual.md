# Rodada 345, o comprovante reimpresso em Relatórios sai igual ao da hora

## O pedido
Decisão do dono de 2026-12-30, em resposta a "O comprovante reimpresso em Relatórios não soma os itens iguais: três Cocas lançadas em três vezes saem em três linhas, e o da hora mostra uma linha com 3. O total é o mesmo. O reimpresso deve sair igual
ao da hora?": sim, igual ao da hora. Fecha o resíduo da seção 8 de `specs/conta-impressa-por-sabor.md`. Os pontos:

1. O reimpresso junta os itens com a mesma `itensDoPapel`, sem cópia da regra. Os dois botões (Resumido e Detalhado) usam o mesmo componente.
2. Um teste leva a mesma comanda pelos dois caminhos e compara o documento inteiro: itens, taxa, desconto e acréscimo, total, formas de pagamento, troco, cliente, data, comanda, sabores, combo com escolhas, observação, item cancelado. Outra
   diferença que aparecer é corrigida se for pequena e do território, ou vira resíduo com recomendação. O que deve ser diferente de propósito fica provado também.
3. O total nunca muda. Preço diferente continua em linha separada. Venda antiga ou incompleta (sem quantidade, sem observação, observação em texto, itens nulos ou vazios, sem nome, sem preço, escolha sem nome) não quebra nem deixa de imprimir.
4. A venda do delivery usa o mesmo botão: provar que o papel dela não perde nem junta errado nada. Se juntar puder esconder algo, a junção fica fora dela, e o spec diz por quê.
5. A tela de Relatórios, o relatório, a nota e o estoque não mudam. Só o papel.
6. Conferir a venda do PDV rápido do celular, sem mexer no celular.
7. O manual muda só se uma frase ficar errada, ou se couber dizer em poucas palavras que sai igual ao da hora.
8. Este spec, com o texto para o integrador, e a nota no spec da rodada 344.

Segurança: nada de banco, nada novo da venda no papel (dado de cliente, CPF, custo), nada em console nem em mensagem de erro.

## 1. Escopo
O botão "Reimprimir comprovante" (`BotaoReimprimirComprovante.jsx`) mandava a venda como o banco a devolve. A comparação do documento inteiro achou três diferenças que dava para corrigir ali, e as três foram corrigidas:

| O papel reimpresso | Antes | Agora |
|---|---|---|
| Três Cocas lançadas em três vezes | três linhas de 1 | uma linha de 3, como na hora |
| Venda com R$ 5,00 de desconto | "Acréscimo -R$ 5,00" | "Desconto -R$ 5,00", como na hora |
| Data no alto do papel | a de quando foi reimpresso | a da venda (pelo Kora Printer, ver a seção 8) |

**O que não muda:** o total, o subtotal, a taxa, as formas de pagamento, a tela de Relatórios, a planilha e o PDF, a nota fiscal, o estoque, os itens do papel da venda do delivery e o comprovante da hora.

## 2. Fora de escopo
- Guardar no banco o que ele não guarda: a observação do item, o dinheiro recebido e a ordem das linhas (seção 8). Precisa de migration, e esta rodada não tem.
- O módulo do delivery, o celular, o Kora Printer, a Ponte, a nota fiscal e o Jarvas.
- Notas de atualização, `docs/` e registros do loop, que são da integração.

## 3. Decisões
- **1. A mesma regra, chamada do botão.** `itensDoPapel` é a do checkout. O botão entrega à mesma `montarComprovantePagamento` a venda como o checkout a entrega. Nada em `src/features/impressao/` mudou.
- **2. A venda do delivery fica linha por linha.** A venda gravada dela não traz o complemento sem produto ligado (a borda que é só um nome) nem a observação do pedido: `registrar_venda_delivery` (20270306) grava só o que mexe no estoque. Dois
  X-Burguer de R$ 30,00, um com borda e outro sem, chegam iguais ao Relatório, e o papel não tem como dizer qual é qual. Juntos, virariam "2 X-Burguer", e quem confere com o pedido, que tem duas linhas, leria outra coisa. O delivery também não tem
  comprovante de pagamento da hora para igualar: o papel dele é a via do pedido, linha por linha. A data e o nome do desconto valem para todas as origens.
- **3. A data é a da venda.** O comprovante da hora leva o relógio do momento em que é impresso, que é o da venda; reimpresso dias depois, dizia uma data em que a venda não aconteceu. `resolverBlocosComanda` já aceitava a data de fora (`agora`), e o
  botão passou a mandá-la. Venda sem data que se leia continua com a de agora. O banco não grava venda sem data. A hora é a do fechamento da venda, e pode diferir em segundos ou
  minutos da que saiu no papel da hora, que é a de quem tocou em imprimir.
- **4. O desconto é reconhecido pelo sinal.** O banco guarda o valor do ajuste, e não o tipo. Negativo é desconto, sempre: é assim que o checkout grava, e o banco exige a autorização pelo mesmo sinal (20270213).
- **5. `itensDoPapel` passou a contar a quantidade como o papel a escreve.** É a única mudança fora do botão. O banco aceitava a quantidade "NaN" até a 20270411, e essa venda volta com o texto "NaN". Somado a outra linha, ele virava "NaN2", e o papel
  escrevia 1 no lugar de 3. Agora vale um, como `quantidadeGravada` já faz na venda; a quantidade zero, que nenhuma tela grava, não soma nada. Com quantidade de verdade, que é a única que as telas gravam, nada muda na conta nem no comprovante da hora. `itensDoResumo` e `mesmoNoResumo` não mudaram.
- **6. O manual não mudou.** "O comprovante de pagamento sai de novo na impressora." continua certo. Dizer "igual ao da hora" prometeria a observação e o troco, que ainda não voltam ao papel (seção 8), e a soma dos itens, que não vale no delivery.

## 4. Arquivos
- `src/features/relatorios/desktop/BotaoReimprimirComprovante.jsx`.
- `src/features/relatorios/desktop/BotaoReimprimirComprovante.igualAoDaHora.test.jsx` (novo) e `BotaoReimprimirComprovante.test.jsx`.
- `src/features/comandas/regras/itensDaConta.js` (decisão 5) e `itensDaConta.test.js`.
- `specs/comprovante-reimpresso-igual.md` (novo) e nota em `specs/conta-impressa-por-sabor.md`.

### Teste de antes que mudou
- "reimprime com a mesma montadora do fechamento e mostra sucesso" conferia que a montadora recebia a própria venda da linha (`toBe(VENDA)`), que é o que esta decisão muda. Agora confere a venda inteira que ela recebe, campo a campo.

## 5. Critérios de aceite
"Igual" é `BotaoReimprimirComprovante.igualAoDaHora.test.jsx`; "conta", `itensDaConta.test.js`. Em "igual", a comanda é fechada pelo código do caixa (`useCheckout` e `useFinalizarPagamento`), gravada e relida pelas funções do sistema
(`mapearVendaParaLinhas` e `montarVendaLegada`) e reimpressa pelo botão três dias depois, no relógio do teste.

1. A venda relida do banco dá o mesmo papel da hora, inteiro, em 58 mm, em 80 mm e pela janela do navegador, e o mesmo documento. A comanda tem Cocas em três lançamentos, outro sabor, o mesmo produto por outro preço, item do pedido da mesa, item sem
   quantidade, combo com escolhas em outra ordem e item cancelado. Prova: "a venda relida do banco dá o mesmo papel, inteiro" (igual), em três vendas: taxa com desconto e pagamento dividido, acréscimo em dinheiro, e só os itens. O papel da hora é
   conferido linha a linha antes, para a igualdade não ser de dois papéis errados.
2. O botão do Resumido e o do Detalhado dão o mesmo papel. Prova: o mesmo teste, nos dois formatos do botão, e "a tela de Relatórios continua..." (igual), nos dois lugares da tela.
3. O papel leva a data da venda, e nunca a da reimpressão; sem data que se leia, a de agora. Prova: "leva a data da venda..." e "venda com a data %s imprime..." (igual).
4. O desconto sai como desconto e o acréscimo como acréscimo. Prova: critério 1, nos dois casos.
5. Pelo Kora Printer, que recebe o documento pela rede e monta o papel do lado dele, sai o mesmo papel, menos a data. Prova: "pelo Kora Printer sai o mesmo papel..." (igual).
6. O papel junto soma o mesmo que a venda gravada, com centavos, e o preço diferente fica em outra linha. Venda antiga ou incompleta imprime. Prova: "o total da venda antiga ou incompleta é o gravado", em sete formatos, "venda com items %s
   imprime..." (igual) e "a quantidade %s soma o que o papel escreveria linha por linha" (conta).
7. A venda do delivery sai linha por linha, como foi gravada, com as opções, a taxa de entrega com esse nome e o total. Prova: "a do delivery sai linha por linha..." (igual).
8. A tela continua mostrando cada lançamento, com a observação, e a venda em memória, de onde saem o relatório, a nota e a devolução do estoque, não é tocada. Prova: "a tela de Relatórios continua..." (igual) e os testes da aba, sem alteração.
9. A venda do PDV rápido do celular sai igual à da hora. Prova: "a venda do PDV rápido do celular..." (igual), com o próprio `usePdvCelular`. A exceção está na seção 6.
10. Nada da venda que o papel não mostra vai com ele: cliente, CPF, telefone, quem cobrou, quem cancelou e o item cancelado. O documento ganhou só a data. Nada vai para o console. Prova: "nada da venda que o papel não mostra..." (igual).

## 6. Edge cases
- **PDV rápido do celular, dois produtos cadastrados com o mesmo nome e o mesmo preço:** na hora saem em duas linhas, porque o celular imprime o carrinho dele, que separa pelo cadastro; reimpresso, saem numa só, com a soma. O total é o mesmo. Conferido,
  sem mexer no celular.
- **Escolha com o nome vazio ou que não é texto, combo nulo, escolhas que não são lista:** imprime. `escolhasDoItem` já descarta a escolha sem nome e transforma o nome em texto antes de `itensDoPapel` usá-lo.
- **Venda do salão de antes da 20270206**, que não guardava as escolhas: dois sabores aparecem como "2 Refri", sem sabor. Antes eram duas linhas "1 Refri" idênticas, também sem sabor. O papel da hora já somava.
- **Escolha sem produto ligado ou composição acima do teto do banco:** a venda gravada não a traz, como antes. O cadastro das opções exige o produto, então não acontece pela tela.
- **Venda que ainda não foi relida**, segundos depois de fechada: traz a observação e o troco, e o papel sai igual ao da hora também neles.
- **Marca, endereço, mensagem final e layout** são os de hoje, e não os do dia da venda. O sistema não guarda os antigos.
- **Quantidade quebrada:** nenhuma tela a cria, os botões somam de um em um.

## 7. Ordem segura de publicação
Só o site: sem migration e sem versão nova do Kora Printer. Pode ir para a `main` quando a rodada fechar. Nada é gravado diferente, então voltar para a versão anterior não quebra nada. O aparelho que não tocou em Atualizar continua reimprimindo como
antes, com o total certo.

## 8. Resíduos
Os três primeiros são a diferença que sobra para o papel da hora, além dos segundos da decisão 3.

- **A observação do item e o troco não voltam ao papel.** O comprovante da hora escreve "Obs.: sem gelo" e "Troco R$ 26,00". O banco não guarda nenhum dos dois: `venda_itens` não tem a observação, e `venda_pagamentos` só tem a forma e o valor. É
  anterior à rodada. Recomendação: uma rodada com migration que guarde a observação do item, o recebido de cada pagamento e a posição da linha (próximo resíduo), na mesma gravação. Vale só para venda nova; a antiga não tem de onde tirar. É decisão do dono.
- **A ordem das linhas pode mudar.** A carga do sistema lê os itens e os pagamentos pelo id, que é sorteado, e não pela ordem do lançamento. As linhas são as mesmas e somam o mesmo ("com as linhas devolvidas em outra ordem...", igual). Mesma rodada do
  anterior.
- **Pelo Kora Printer, a data continua sendo a da reimpressão.** Ele recebe a data da venda, que chega como texto, e `resolverBlocosComanda` só aceita `Date`. É uma linha em `layoutComanda.js`, que esta rodada só podia ler, e só vale com uma versão nova
  do programa. O site já manda a data. Recomendação: entrar na próxima versão do Kora Printer.
- **[fechado na integração, 2026-12-30]** A venda com 100% de desconto saía com o TOTAL errado nos dois papéis: uma conta de R$ 13,00 com R$ 13,00 de desconto imprimia "TOTAL R$ 13,00", porque `montarComprovantePagamento` usava o subtotal quando o
  total era zero. Zero passou a ser um total de verdade, e a soma dos itens só vale quando não há total. Prova: "a venda com 100% de desconto tem o total zero..." (`impressao.test.js`) e o caso "100% de desconto" (igual), vistos falhando antes.

## 9. Por que é intuitivo
Quem reimprime entrega ao cliente um papel que bate com o que ele já tem: os mesmos itens somados, o desconto pelo nome e o dia em que comprou. O botão, o lugar e o toque são os de antes, então não há nada a aprender.

## 10. Para o integrador
Em `docs/03_REGRAS_DE_NEGOCIO/RELATORIOS.md`, em "Regras Gerais", um item novo:

> - **O comprovante reimpresso na aba Vendas é o da hora** (decisão do dono de 2026-12-30, rodada 345, `specs/comprovante-reimpresso-igual.md`): os itens de mesmo nome, preço e escolha saem numa linha só, com a soma, pela mesma regra do caixa; o
>   desconto sai com o nome dele; e a data é a da venda. A tela continua mostrando cada lançamento. A venda do delivery sai linha por linha, porque ela não guarda o complemento sem produto ligado nem a observação, e duas linhas que parecem iguais podem
>   não ser. Ainda faltam no reimpresso a observação do item e o troco, que a venda gravada não guarda, e, pelo Kora Printer, a data da venda.

Em `docs/03_REGRAS_DE_NEGOCIO/PDV.md`, no item "Na tela de finalizar, só são uma linha os itens iguais em tudo", acrescentar no fim: "O comprovante reimpresso em Relatórios usa a mesma regra (rodada 345)."

Também: as notas de atualização, e no backlog os resíduos da seção 8 (TD119 e TD120).

## 11. Resultado da verificação (2026-12-30)
10 de 10 critérios em sim, com os resíduos da seção 8 escritos.

- **27 testes novos** (24 em "igual", 3 em "conta"). Rodados contra o código de antes, 20 falham, pelos defeitos: os itens separados, a data da reimpressão, "Acréscimo -R$ 5,00" no desconto e a quantidade emendada como texto. Os outros 7 já passavam e
  ficam como guarda do que não podia mudar: a venda do delivery, os itens nulos, ausentes ou vazios, e a data que não se lê.
- **10 mutações** do botão, uma por vez: sem juntar, juntando o delivery, com a regra da tela de finalizar, sem o nome do desconto, todo ajuste como desconto, sem a data, a data sem conferir, a data em texto, a venda inteira indo para a impressora e a
  venda da tela mudada no lugar. As 10 foram pegas.
- **Segurança**, conferida no código: nenhuma leitura, gravação ou chamada de rede nova, então não há como entrar no papel algo de outro estabelecimento. O documento ganhou só a data da venda e o tipo do desconto. Nenhum `console` e nenhuma mensagem nova.
- `npm run lint` sem erro e sem aviso; `npm test` com 896 arquivos e 15257 testes, verde; `npm run build` limpo. Sem migration, sem banco e sem cenário.
- **Na integração:** os dois menores da revisão (a quantidade zero e a hora do papel) e o total da venda com 100% de desconto.
