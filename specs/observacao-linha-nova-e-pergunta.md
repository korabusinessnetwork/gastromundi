# Rodada 349, o toque no cardápio cria linha sem observação, e tirar a observação do cliente pergunta antes

## 1. Escopo
Decisões do dono de 2026-12-30 (decisão 073, que o integrador registra), em resposta às perguntas que a rodada 343 deixou: "Sim para as três, pode fazer".

- "Dois do mesmo produto: tocar de novo num Chope que já está sem gelo faz dois sem gelo. Quer que o toque no cardápio crie uma linha nova, sem observação?"
- "Observação do cliente: no pedido da mesa, ela sai com um toque, sem pergunta. Quer que o sistema pergunte antes de tirar?"

A terceira (o item montado de novo leva a observação junto) é a rodada 350.

Os sete pontos do pedido, que o revisor confere. Valem nas duas telas, a Frente de Caixa e o celular do garçom:

1. **O toque no cardápio cria linha sem observação.** Havendo linha da pessoa sem observação, soma nela; não havendo, cria uma, mesmo que exista outra com. A observação ainda no campo, sem confirmar, conta. A linha nova entra logo abaixo da do mesmo
   item, e a lista não anda embaixo do dedo nem do campo aberto. O produto com sabor e o combo seguem a mesma regra.
2. **O mais da linha continua somando nela**, com a observação dela. Na linha do pedido da mesa, o que passa do que o cliente pediu vai para a linha da pessoa, pela regra nova.
3. **O que depende disso continua certo**: o número em cima do produto, a frase do pedido da mesa sobre o que a pessoa pôs a mais, a espera, a volta do carrinho guardado, a transferência, a conta, o comprovante, a tela de finalizar, e a trava do
   toque duplo da rodada 340. O PDV rápido do celular não muda.
4. **Perguntar antes de tirar a observação do cliente**, só na linha do pedido da mesa, na própria etiqueta, sem janela por cima, com dois botões de 44 px e a observação à vista. A saída segura é a mais visível. Tocar em outro lugar, fechar o carrinho,
   trocar de aba ou o caixa fechar vale como "Deixar". Na linha da pessoa continua saindo com um toque. Decidir o que fazer com a observação que a pessoa escreveu na linha do cliente. Durante o "Salvando..." nada muda.
5. **Menos e lixeira** na linha do cliente não mudam.
6. **Manuais**: os textos vão neste spec, para o integrador.
7. **Este spec**, com as medidas no Chrome, por que é intuitivo, os resíduos e o texto para o integrador; e a nota em `specs/observacao-no-celular.md`.

Segurança: atenção à observação que troca de linha, à pergunta que tira a etiqueta errada quando a lista muda, e ao texto do cliente.

## 2. Fora de escopo
- Levar a observação para o item montado de novo (rodada 350).
- `usePdv.js`, `useMobilePage.js`, os manuais, `docs/`, as notas de atualização e os registros do loop: não editados. O que cabe a eles está na seção 10.
- O PDV rápido do celular (`usePdvCelular`): conferido, não usa esta regra nem este carrinho.
- Sem migration, sem banco, sem função de borda, sem cenário de banco, sem custo.

## 3. Decisões
- **A regra mudou num lugar só**, `acrescentar` (`linhaDoCarrinho.js`), que as duas telas já usavam: a linha com observação deixou de receber. `mudarQuantidade` não mudou, porque o mais da linha da pessoa nunca passou por ela.
- **A linha nova entra abaixo da última do mesmo item**, seja ela da pessoa, do cliente ou a que não pode mais ir. Antes isso só valia para a do pedido da mesa, e as outras iam para o fim. Como entra sempre depois da linha tocada, nada que está
  embaixo do dedo muda de lugar.
- **Na Frente de Caixa, o campo aberto e vazio não sai do lugar.** O campo com texto o próprio toque confirma, e ele vira etiqueta da mesma altura. O vazio continua aberto (rodada 343), e a linha que entra acima o empurrava 107 px, em tela de 657 px de
  altura para fora da lista. A lista agora desce o mesmo tanto. Só quando o toque foi fora dela: no mais da linha do cliente, com um campo aberto adiante, quem fica parado é o botão.
  - No celular não há esse caso: o carrinho aberto cobre o cardápio.
- **A frase da marca diz quantas foram sem a observação.** A pessoa pode ter agora duas linhas do mesmo item, e "em outra linha, sem esta observação" deixaria de ser verdade. Passa a dizer "Você pôs mais 3 em outras linhas, 1 sem esta observação.". Com
  uma linha só, a frase é a de antes.
- **O aviso de que a observação do cliente ficou para trás olha a quantidade.** Ele aparece quando o item do cliente sai e o da pessoa fica sem a alergia. A conta antiga exigia que toda linha da pessoa tivesse a observação, e com a regra nova ele voltaria a
  cada Chope a mais. Agora ele vale enquanto as unidades com a observação são menos do que o cliente pediu, e há da pessoa sem ela. Quem refaz pelo cardápio os dois que o cliente pediu é avisado do segundo, que antes ganhava a observação sozinho e
  agora entra sem. A unidade que a pessoa já tinha com a mesma observação antes de o do cliente sair não conta (integração, seção 14).
- **A pergunta é a própria etiqueta**: "Tirar “sem gelo” do pedido do cliente?", com "Tirar" e "Deixar". O texto sugerido era "O cliente pediu sem gelo. Tirar?". Ficou o outro porque a pergunta aparece também na observação que a pessoa escreveu naquela
  linha, e ali "o cliente pediu" seria falso.
- **Pergunta em toda etiqueta da linha do cliente.** O item guarda as observações numa lista, sem dizer de quem é cada uma. Marcar o dono mudaria o que vai para a comanda, para evitar um toque num caso raro.
- **"Deixar" fica no canto do xis, cheio, na cor de ação, e com o foco.** O segundo toque sem querer no mesmo lugar, e a tecla Enter, deixam. "Tirar" é o discreto, à esquerda. É a ordem contrária à das janelas, e é de propósito: ali a janela abre longe do dedo.
- **Tocar em outro lugar fecha a pergunta no fim do toque, e não no começo.** A etiqueta que pergunta pode ser mais alta. Fechada no começo do toque, a lista andaria com o dedo na tela, e o toque cairia ao lado. No fim, o botão tocado já foi escolhido, e o toque
  dele conta.
- **A pergunta guarda a observação e o lugar dela**, e na hora de tirar procura a observação no item de agora. Se ela mudou de lugar, a pergunta vai com ela; se saiu, a pergunta some e não volta sozinha.

## 4. Arquivos
- Regra: `src/features/comandas/regras/linhaDoCarrinho.js` (`acrescentar`, `acrescentadoPelaPessoa`) e `observacaoDoItem.js` (`lugarDaObservacao`, nova), com os testes.
- Etiqueta: `src/features/comandas/componentes/ObservacoesDoItem.jsx` e `.css`, com o teste. É a mesma nas duas telas, então `CarrinhoSheet.jsx` e `BotaoDeObservacao.jsx` não mudaram.
- Frente de Caixa: `src/features/pdv/desktop/CartPanel.jsx` (o campo aberto que fica no lugar).
- Pedido da mesa: `src/features/qrNaMesa/componentes/MarcaDoPedidoDaMesa.jsx`, com o teste.
- Testes das telas: `PDVView.observacao.test.jsx`, `PDVView.pedidoDaMesa.test.jsx`, `PDVView.duasLinhas.test.jsx`, `MobilePage.observacao.test.jsx`, `MobilePage.pedidoDaMesa.test.jsx`.
- Este spec, e a nota em `specs/observacao-no-celular.md`.

### Testes de antes que mudaram
Cinco, todos porque cobravam o que o dono mudou:
- "com a observação da própria pessoa soma na linha dela..." (`linhaDoCarrinho.test.js`) deu lugar ao grupo "nunca leva a observação que já está escrita". O que ele cobrava da linha sem observação continua cobrado lá.
- "tocar de novo no produto, e o mais, somam na linha com a observação, como no computador" (`MobilePage.observacao.test.jsx`) virou dois: o toque cria outra, e o mais soma nela.
- "a gravação que falha devolve o carrinho como estava..." (`PDVView.observacao.test.jsx`) toca no Chope depois da falha, e espera agora um com e um sem, em vez de dois sem gelo.
- "a observação escrita na linha do cliente fica nela... e a tirada sai" (`MobilePage.pedidoDaMesa.test.jsx`) ganhou o toque em "Tirar".
- "conta o que ela pôs a mais do mesmo item..." (`linhaDoCarrinho.test.js`) cobra as mesmas contas pelo número de unidades sem a observação, e a parte do aviso virou um teste próprio.

## 5. Critérios de aceite
"Regra" é `linhaDoCarrinho.test.js`; "etiqueta", `ObservacoesDoItem.test.jsx`; "caixa", `PDVView.observacao.test.jsx`; "caixa e mesa", `PDVView.pedidoDaMesa.test.jsx`; "celular", `MobilePage.observacao.test.jsx`; "celular e mesa", `MobilePage.pedidoDaMesa.test.jsx`;
"conta", `PDVView.duasLinhas.test.jsx`; "marca", `MarcaDoPedidoDaMesa.test.jsx`; "Chrome", a seção 7.

1. Com um Chope sem gelo no carrinho, o toque no cardápio cria outra linha, sem observação, logo abaixo, e a de antes fica como estava; os toques seguintes somam na nova. Prova: "só com a linha que tem observação..." (regra); "dois Chopes, um sem gelo..."
   (caixa); "tocar de novo no produto..." (celular).
2. Havendo as duas linhas, soma na sem observação, em qualquer ordem. Prova: "havendo as duas..." (regra).
3. Com o texto ainda no campo, o segundo Chope não ganha a observação. Prova: "a que está sendo escrita..." (regra); "com o texto ainda no campo..." (caixa e celular).
4. O produto com sabor e o combo seguem a regra, e cada sabor continua na sua linha. Prova: "com o sabor e com o combo é igual..." (regra); "o produto com sabor segue a mesma regra..." (celular).
5. A linha nova entra abaixo da última do mesmo item, também da que não pode mais ir. Prova: "a linha nova entra logo abaixo..." (regra).
6. A lista não anda embaixo do dedo, e o campo aberto e vazio fica no lugar. Prova: "a linha que o cardápio põe acima do campo aberto..." (caixa); "com um campo aberto mais abaixo..." (caixa e mesa); Chrome.
7. O mais da linha soma nela, com a observação, também depois de haver a outra. Prova: "o mais da linha com observação..." (regra); "dois sem gelo..." (caixa e celular).
8. O mais da linha do cliente vai para a da pessoa sem observação, ou para uma nova, e nunca para a que tem. Prova: "o mais da linha do cliente não soma..." (regra); "com a observação escrita na linha dela..." (caixa e mesa).
9. O número em cima do produto soma as linhas, e o total também. Prova: "dois Chopes, um sem gelo..." (caixa); "tocar de novo no produto..." (celular).
10. A frase da marca conta todas as linhas da pessoa e diz quantas foram sem a observação. Prova: "com mais de uma linha da pessoa..." (marca); "com a observação escrita na linha dela..." (caixa e mesa, e celular e mesa).
11. O aviso da observação que ficou para trás não volta com o Chope a mais, e volta enquanto falta a um dos que o cliente pediu. Prova: "a observação do cliente ficou para trás..." (regra); "escrita a observação no que ela pôs..." e "refeitos pelo cardápio..." (caixa e mesa).
12. As duas linhas chegam separadas à comanda, à espera e ao carrinho que volta quando a página recarrega, cada observação na sua. Prova: "as duas linhas vão separadas para a espera..." (celular), e os testes da rodada 343, verdes.
13. Na tela de finalizar são duas linhas, e as iguais em tudo se juntam; a conta impressa e o comprovante dizem três Chopes, com o total certo, e a venda gravada tem as linhas da comanda. Prova: "na tela de finalizar..." (caixa); "com e sem a observação da equipe..." (conta).
    A transferência junta pela mesma regra de antes, que já olha a observação (`juntarNaTransferencia.test.js`, verde).
14. A trava do toque duplo da rodada 340 continua. Prova: "o carrinho que a tela fechou segura o toque..." (celular e mesa) e `lancamento.toque.test.js`, verdes.
15. Na linha do pedido da mesa, o xis não tira: a etiqueta vira a pergunta, com a observação à vista, sem janela por cima, nas duas telas. Só o "Tirar" tira. Prova: "o xis não tira..." e "Tirar tira aquela observação..." (etiqueta); "o xis pergunta..." (caixa e mesa, e celular e mesa).
16. Os dois botões têm 44 px, e o "Deixar" fica no canto do xis, com o foco: o segundo toque no mesmo lugar e a tecla Enter deixam. Prova: "os alvos do Obs. têm 44 px" (etiqueta); "o xis não tira..." e "o segundo toque no lugar do xis..." (etiqueta); Chrome.
17. Valem como "Deixar": a tecla Esc, o toque em outro lugar (o cardápio, o mais, o Obs., o Lançar pedido, que leva a observação junto), fechar o carrinho do celular no X, no fundo ou puxando, e o caixa que fecha. Prova: os 4 de "deixa a observação como estava" (etiqueta); "sem
    resposta, ..." e "o caixa fecha..." (caixa e mesa, e celular e mesa); "fechado o carrinho ..." (celular e mesa). Trocar de aba no tablet tira o carrinho da tela, como o caixa que fecha; no celular as abas estão atrás do carrinho.
18. O toque em outro lugar conta, e a pergunta só fecha no fim dele. Prova: "o dedo que encosta em outro lugar..." (etiqueta); "sem resposta, com o mais da mesma linha..." (caixa e mesa); Chrome.
19. A pergunta segue a observação, e não o lugar: a lista que muda não faz o "Tirar" levar a vizinha, e na tela que se redesenha sozinha ela continua no item dela. Prova: "é achada por ela mesma..." (`observacaoDoItem.test.js`); "a lista de observações muda..." e "com duas iguais..."
    (etiqueta); "a pergunta continua na linha dela..." (caixa e mesa).
20. Na linha do cliente a observação que a pessoa escreveu também pergunta; na linha da pessoa, sai com um toque. Prova: "a observação que o garçom escreveu na linha do cliente..." (celular e mesa); "na linha do que a pessoa pôs..." (caixa e mesa).
21. Durante o "Salvando..." a pergunta fecha e o xis espera. Prova: "o pedido começou a ser gravado..." (etiqueta).
22. Menos e lixeira continuam como eram. Prova: "o menos da linha do cliente..." (celular e mesa), e os testes da rodada 340, verdes.
23. Com a pergunta aberta e o carrinho cheio, ela aparece inteira e o Lançar pedido fica à vista, em 360x640, 390x844, 412x915 e na Frente de Caixa. Prova: "cortada pelo fim da lista..." (etiqueta); Chrome.
24. O texto do cliente é sempre texto, e a pergunta não o põe em rótulo que o relatório de erros guarda. Prova: "o texto do cliente é sempre texto..." (etiqueta).
25. Texto de tela sem travessão e sem emoji. Prova: `travessaoGuard` e `emojiGuard` verdes.

Do ajuste 1 da revisão (seção 12):

26. O segundo toque no lugar do "Tirar" não tira nem muda mais nada, de 60 a 600 ms depois, com 1, 2 e 3 itens no carrinho e quantidade 1 e 2, em 360, 375, 390, 412 e 430 px. O lugar da observação tirada fica, da altura que tinha e sem botão. Quando ele fecha está no 30.
    Prova: "na linha do cliente, pelo Tirar..." (etiqueta); "tirada, o lugar dela fica, sem nada que se toque..." (celular e mesa); Chrome.
27. O mesmo no xis da linha da pessoa, nas duas telas: o segundo toque não põe mais um nem tira a observação de baixo. Prova: "na linha da pessoa, pelo xis..." e os dois de "tiradas em seguida..." (etiqueta); Chrome.
28. A observação sai do item no primeiro toque: quem lança com o lugar ainda aberto lança sem ela. Prova: "tirada, o lugar dela fica, sem nada que se toque..." (celular e mesa).
29. Pelo "Deixar" e pela tecla Esc o foco volta ao xis daquela etiqueta, sem rolar a lista. No toque em outro lugar, fica onde a pessoa tocou. Prova: os 2 de "devolve o foco..." e "o toque em outro lugar deixa o foco..." (etiqueta); Chrome.

Do ajuste 2 da revisão (seção 13):

30. A lista não anda sozinha. O lugar da observação tirada não fecha por tempo, nem com o mouse que anda, nem com o toque na própria lista: só no toque, ou no clique, fora dela, e no fim dele. Os lugares de vários itens fecham juntos, e o toque que os fecha conta.
    Prova: "a lista não anda sozinha..." e "fecha no fim do toque fora da lista..." (etiqueta); "os lugares ficam até o clique fora dela..." (caixa); "o lugar dela fica enquanto a pessoa mexe na lista..." (celular e mesa).
31. Tiradas duas observações em seguida, em itens vizinhos, com um terceiro item de 1 unidade embaixo, saem as duas e nenhum item se perde. Com o mouse, com o mouse parado no xis e com o dedo, de 500 ms a 8 s entre um toque e o outro, na Frente de Caixa e no celular. Prova: Chrome.

## 6. Edge cases
- **O campo aberto e ainda vazio no próprio Chope, e o toque no Chope do cardápio** (só na Frente de Caixa): soma naquela linha, porque não há nada escrito. O que for escrito depois vale para os dois, e o 2 está ao lado do campo.
- **A pessoa tira a observação da linha dela, e ficam duas linhas iguais**: as duas vão para a comanda, uma embaixo da outra, e na tela de finalizar são uma. O toque seguinte soma na primeira.
- **Escrita a mesma observação nas duas linhas**: são duas linhas "sem gelo" na cozinha, e uma na tela de finalizar.
- **O papel da conta** junta os Chopes numa linha, com a observação embaixo, como já fazia com os lançados em duas vezes: ali ninguém escolhe nada (rodada 344).
- **O que anda quando a pergunta abre e fecha.** Depende de o carrinho estar cheio. A pergunta tem a mais que a etiqueta: nada com "sem gelo", 15 px com "sem amendoim, alergia" em 360 e 390, e com 120 letras 69 px em 360 e 32 px em 390 e 412.
  - **Carrinho cheio** (a lista rola), e sempre na Frente de Caixa: anda o que está embaixo da etiqueta. Desce ao perguntar e sobe ao fechar.
  - **Carrinho do celular que não está cheio** (o comum, com 1 a 3 itens): a folha é presa embaixo, e anda o que está em cima, com os botões do próprio item. Sobe ao perguntar e desce ao fechar.
- **Dois toques rápidos no mais ou no menos com a pergunta aberta**: o primeiro conta e fecha a pergunta, e a lista anda o que está acima. O segundo conta no mesmo botão, não conta, ou cai no xis de um item do cliente, que só pergunta. Medido em 360x640, 360x800 e 390x844, na própria linha e na
  de cima: nenhum outro item mudou. Cair no xis de uma linha da pessoa, e tirar a observação dela, precisa de uma observação longa, da linha vizinha com observação e dos dois toques juntos.
- **Dois toques rápidos no "Deixar"**: o segundo cai no xis, que está no mesmo canto, e a pergunta abre de novo. Nada sai.
- **Leitor de código de barras com o foco no xis** (Frente de Caixa, depois do "Deixar"): ele termina com Enter, que abre a pergunta, como em qualquer botão que ficou com o foco. O produto lido entra, e nada sai.
- **O que anda quando o lugar da observação tirada fecha** (reescrito no ajuste 2). Ele só fecha no toque fora da lista: num produto, no Lançar pedido, no alto da comanda, no X. É a etiqueta e o espaço dela: com "sem gelo", 56 px na Frente de Caixa e 58 no celular; com 120 letras, até 164 px em 360.
  - **Frente de Caixa, e celular com o carrinho cheio**: sobe o que está embaixo dela na lista.
  - **Celular com o carrinho que não está cheio**: a folha é presa embaixo, e desce o que está em cima dela, com os botões do próprio item e o alto da folha.
  - **Carrinho do celular que deixa de estar cheio nessa hora**: um pouco de cada. Em 360x640 com dois itens, o de cima desce 38 px e o de baixo sobe 19.
  - Os botões fora da lista, o Lançar pedido entre eles, não andam em nenhum caso. O X do carrinho desce com o alto da folha, mas o toque nele já contou, e o carrinho está fechando.
  - **O toque duplo no alto da folha do celular**, no título ou no puxador, com o carrinho que não está cheio: o primeiro fecha o lugar, a folha desce uns 58 px, e o segundo cai no fundo e fecha o carrinho. Nenhum item nem observação muda (medido pela revisão em 390x844 e 412x915).
- **Quem tira e continua mexendo na lista** vê "Observação tirada" até tocar fora dela. O texto continua verdadeiro, e o item já está sem ela. Nada para fechar nem para confirmar.
- **O campo aberto e vazio num item de baixo, com um lugar guardado em cima** (Frente de Caixa): o toque no cardápio fecha o lugar e põe o produto, e o campo fica onde estava, como no critério 6. Se a lista já estava no começo e o toque só soma, ela não tem o que descer, e o campo sobe junto, com a mão longe dele.
- **A observação do cliente de 120 letras**: a pergunta tem 152 px de altura em 360x640, inteira, com os dois botões no meio dela.
- **Outro aparelho lança o pedido com a pergunta aberta**: a linha do cliente sai do carrinho, e a pergunta com ela.
- **No iPhone, o toque numa parte da tela que não é botão** pode não fechar a pergunta, porque o Safari não avisa a página desse toque. Ela continua ali, e nada sai sem o "Tirar". O lugar da observação tirada, do mesmo jeito, só fecha no toque num botão. Não foi medido num aparelho.

## 7. Medidas no Chrome
Com a `MobilePage`, a Frente de Caixa e o CSS reais, toque e mouse de verdade, um pedido da mesa de três itens e mais quatro produtos no carrinho. É o carrinho cheio, em que a folha do celular não muda de altura. O carrinho de 1 a 3 itens está na seção 12.

**A pergunta aberta, com o carrinho cheio.** "Andou" é o quanto a linha de baixo desceu.

| Tela | Observação | Lista | Etiqueta | Pergunta | Andou | Lançar pedido |
|---|---|---|---|---|---|---|
| 360x640 | sem gelo | 154 a 461 | 249 a 295 | 249 a 295 | 0 px | 568 a 620 |
| 360x640 | sem amendoim, alergia | 154 a 461 | 249 a 295 | 249 a 309 | 15 px | 568 a 620 |
| 360x640 | 120 letras | 154 a 461 | 249 a 332 | 249 a 400 | 69 px | 568 a 620 |
| 390x844 | sem gelo | 178 a 665 | 273 a 319 | 273 a 319 | 0 px | 772 a 824 |
| 390x844 | sem amendoim, alergia | 178 a 665 | 273 a 319 | 273 a 334 | 14 px | 772 a 824 |
| 390x844 | 120 letras | 178 a 665 | 273 a 356 | 273 a 388 | 32 px | 772 a 824 |
| 412x915 | sem gelo | 187 a 736 | 282 a 328 | 282 a 328 | 0 px | 843 a 895 |
| 412x915 | sem amendoim, alergia | 187 a 736 | 282 a 328 | 282 a 328 | 0 px | 843 a 895 |
| 412x915 | 120 letras | 187 a 736 | 282 a 365 | 282 a 397 | 32 px | 843 a 895 |
| Caixa 1366x657 | sem gelo | 212 a 451 | 357 a 403 | 357 a 403 | 0 px | 534 a 583 |
| Caixa 1366x657 | sem amendoim, alergia | 212 a 451 | 357 a 403 | 357 a 418 | 14 px | 534 a 583 |
| Caixa 1366x657 | 120 letras | 212 a 451 | 357 a 440 | 310 a 443 | a lista subiu 47 px para mostrá-la inteira | 534 a 583 |
| Caixa 1024x657 | sem gelo | 200 a 457 | 345 a 391 | 345 a 391 | 0 px | 536 a 585 |
| Caixa 1024x657 | sem amendoim, alergia | 200 a 457 | 345 a 391 | 345 a 406 | 14 px | 536 a 585 |

- **Tablet** em 960x657 e 744x1133: 0 px com as três observações.
- **Alvos**, iguais em todas: "Tirar" 58x44, "Deixar" 69x44, letra de 13 px como a da etiqueta. No ponto exato do xis está o "Deixar", ou, na de 120 letras em 360 e em 1024, uma parte da pergunta sem botão. Nunca o "Tirar".
- **Dois toques seguidos no xis**, em 360, 390, 412 e 1366: a observação continua. O toque duplo no "Tirar" está na seção 12.
- **Com a pergunta aberta, o toque no mais da Coca**, a linha de baixo: conta, e a pergunta fecha. "Tirar" tira a do Chope. Fechado e aberto o carrinho do celular, volta a etiqueta.
- **O campo aberto e vazio na Frente de Caixa**, com seis itens e o toque no Chope do cardápio, em 1366x657, 1024x657, 1366x900 e 1920x1080, com o campo no segundo, no terceiro e no último item: andou de 0 a 1 px nos doze casos. Sem a correção, em 1366x657 ia de 390 para 497, com a lista terminando em 451.
- **O mais da linha do cliente com um campo aberto mais abaixo**, em 1366x657 e 1366x900: o botão andou 0 px, e o campo desceu os 127 px da linha nova e da frase, como na rodada 340.
- Conferido por imagem nos temas escuro e claro.

## 8. Segurança
Lido o diff com as skills `security-review` e `security-audit` (modo guia, só do que mudou), sem nada a corrigir. O que foi olhado com mais atenção:
- **Observação que troca de linha**: a linha com observação não recebe nem cede nada ao toque no cardápio. A nova nasce do produto, ou da linha do cliente sem a marca nem a observação (`comoDaPessoa`, que não mudou). O texto do campo continua no item dele.
- **Observação que some**: a do cliente só sai pelo "Tirar", com a pergunta à vista. Todo outro caminho deixa. Quando a linha dele sai e fica a da pessoa, o aviso continua, e a conta nova cobre o segundo Chope que agora entra sem a alergia, também quando já havia outro Chope com ela
  no carrinho (seção 14).
- **A pergunta que tira a etiqueta errada**: ela mora no componente da linha, que é achado pela chave do item, e procura a observação no item de agora. Na Frente de Caixa a gravação continuava pela posição da linha (`handleChangeObs`), como no resíduo 8 da rodada 343, com a mesma janela de milésimos (fechado na rodada 348, resíduo 2). A
  pergunta aberta não a aumenta, porque a posição é a do desenho em que o "Tirar" foi tocado. O resíduo 2 tem o trecho.
- **O texto do cliente**: vai para a tela como texto (React), também na pergunta. O nome dela é dado por referência (`aria-labelledby`), e não por um rótulo com o texto, porque o relatório de erros copia os rótulos do botão tocado e de quem está em volta. O xis continua com o rótulo de antes, que a rodada 343 tira do
  relatório.
- Nenhuma chamada de rede, tabela, função do banco, permissão ou dado guardado no aparelho mudou.

## 9. Ordem de publicação, por que é intuitivo e resíduos

### Ordem segura
Só tela: sem migration e sem mudança no banco. Pode ir para a `main` quando a rodada fechar. O que o aparelho guarda tem o mesmo formato, e voltar para a versão anterior não quebra nada. Os manuais (seção 10) devem ir no mesmo push: o do celular ainda manda lançar em duas vezes.

### Por que é intuitivo
- **Tocar no cardápio é pedir o produto como ele é.** Quem quer mais um igual ao que montou toca no mais ao lado dele, que é onde a observação está à vista.
- **A linha nova aparece ao lado da outra**, e o número em cima do produto confirma que o toque contou.
- **A pergunta aparece onde o dedo tocou**, diz a observação inteira e de quem é o pedido, e responde com os dois verbos da própria frase. Não há janela para fechar.
- **Errar não custa nada**: o segundo toque, no xis e no "Tirar", o toque em outro lugar e a pressa de lançar mantêm o que o cliente pediu.
- **Quem tira vê que saiu**: "Observação tirada" aparece no lugar dela.
- **A lista não anda embaixo da mão**: o botão que a pessoa vai tocar em seguida está onde ela o viu, com pressa ou sem. O espaço some quando ela vai fazer outra coisa.

### Resíduos
1. **[fechado na integração]** A frase do aviso não dizia quando só uma parte do que a pessoa pôs está sem a observação. Agora diz "Parte do que você pôs a mais entrou sem a observação do cliente.".
2. **[fechado na rodada 348, terceiro ajuste]** A Frente de Caixa gravava a observação pela posição da linha (resíduo 8 da rodada 343). Agora é pela chave do item, como no celular, com o trecho da seção 10. O teste foi visto falhando antes: a "alergia a glúten" do Pão ia
   para a Batata (`PDVView.observacao.test.jsx`, "a lista muda entre o desenho e a gravação...").
3. **O teclado e o toque do iPhone não foram conferidos** (resíduo 7 da rodada 343, e o último caso da seção 6).
4. **Depois do "Tirar" pelo teclado, o foco vai para o corpo da página**, porque a etiqueta saiu. O lugar natural seria o Obs. do mesmo item, que é outro componente. O toque e o mouse não sentem.

## 10. Para o integrador

### `docs/03_REGRAS_DE_NEGOCIO/PDV.md`
No item "Onde duas listas se juntam sozinhas...", a última frase, "No carrinho, tocar no produto de novo soma na linha da pessoa, com a observação dela.", sai. Entram dois itens novos, depois dele:

> - **O toque no cardápio nunca leva a observação que já está escrita** (decisão do dono de 2026-12-30, rodada 349): soma na linha da pessoa sem observação, ou cria uma, logo abaixo da última do mesmo item, também com o texto ainda no campo. Para mais um igual,
>   com a observação, é o mais da linha. Vale no celular do garçom e na Frente de Caixa, com o sabor e com o combo.
> - **Na linha do pedido da mesa, tirar uma observação pergunta antes**, na própria etiqueta, nas duas telas (decisão do dono de 2026-12-30, rodada 349): só o "Tirar" tira. O "Deixar", o toque em outro lugar, fechar o carrinho e o caixa que fecha mantêm. Na linha da pessoa a observação sai
>   com um toque. O menos e a lixeira continuam tirando o item inteiro, com o aviso deles.

No item "No pedido da mesa, quando o item do cliente sai...", no fim: "O aviso vale enquanto as unidades com a observação são menos do que o cliente pediu."

### Manuais
Não editados: os arquivos são das rodadas 347 e 348 enquanto elas correm.

1. `src/features/manuais/conteudo/celular.js`, artigo `celular-lancar-um-pedido`, seção "Conferir e lançar", o passo do "Obs.":
   - hoje: "O que você escreveu vale mesmo sem confirmar, e vale para todas as unidades da linha: se só uma delas leva a observação, lance essa primeiro e as outras depois."
   - novo: "O que você escreveu vale mesmo sem confirmar, e vale para todas as unidades da linha. Para mais um igual, com a observação, toque no mais da linha. Para mais um sem ela, toque de novo no produto, no cardápio: ele entra em outra linha."
2. `src/features/manuais/conteudo/vendas.js`, seção "Lançar o pedido", o segundo passo:
   - hoje: "Use os botões de mais e de menos para mudar a quantidade, e “Obs.” para escrever uma observação no item, como sem cebola."
   - novo: "Use os botões de mais e de menos para mudar a quantidade, e “Obs.” para escrever uma observação no item, como sem cebola. Ela vale para todas as unidades da linha. Para mais um igual, com a observação, toque no mais da linha. Para mais um sem ela, toque de novo no produto: ele entra em outra linha."
3. Nos dois, seção "Quando a mesa manda um pedido pelo celular" (`celular-comandas` e `vendas-receber`), no fim do passo "Quer somar mais algum?...", que hoje termina em "a tela avisa e diz o que fazer.":
   - acrescentar: "O xis na observação do cliente pergunta antes, porque pode ser alergia: “Deixar” mantém e “Tirar” tira."

Os testes que os cobrariam, em `observacao.test.js` e `pedidoDaMesa.test.js` dos manuais:

```js
// observacao.test.js, no primeiro teste
expect(passos[doObs]).toContain("Para mais um sem ela, toque de novo no produto, no cardápio: ele entra em outra linha.");
expect(JSON.stringify(CELULAR)).not.toContain("lance essa primeiro e as outras depois");

// pedidoDaMesa.test.js, para os dois manuais
expect(manual()).toContain("O xis na observação do cliente pergunta antes, porque pode ser alergia: “Deixar” mantém e “Tirar” tira.");
```

### Opcional, com a rodada 348 na `main`: feito na própria rodada 348 (terceiro ajuste)
A observação gravada pela chave do item, como no celular. Em `usePdv.js`:

```js
const handleChangeObs = (chave, obs) => {
  setCartItems(prev => prev.map((it, i) => (it._key ?? i) === chave ? { ...it, obs } : it));
};
```

Em `CartPanel.jsx`, `onChangeObs(i, comEla.obs)` vira `onChangeObs(chaveDo(i), comEla.obs)`, e `onChangeObs(i, semObservacao(item, n).obs)` vira `onChangeObs(chaveDo(i), semObservacao(item, n).obs)`.

### Notas de atualização
Dois itens: tocar de novo no produto põe um sem a observação do outro, em linha separada; e tirar a observação do cliente, no pedido da mesa, pergunta antes.

## 11. Resultado da verificação (2026-12-30)
Do que foi entregue antes do ajuste 1, que tem o resultado dele na seção 12. 25 de 25 critérios em sim, o 17 no iPhone sem medida (último caso da seção 6).

- **58 testes novos**, em 9 arquivos, e três dos de antes deram lugar a alguns deles. Os que mudaram estão na seção 4.
- **Vistos falhando antes**, contra o código da `main`: 51 dos 58, e os 2 de antes que mudaram. Falham pelo defeito: dois sem gelo numa linha só, a observação do cliente que sai no primeiro toque, a frase que diz "em outra linha" de duas. O do campo que fica no lugar foi visto falhando também com a regra nova já no
  código (a lista não descia). Os 7 que já passavam ficam como guarda do que não podia mudar: o mais que soma na linha, a da pessoa que sai com um toque, a conta.
- **29 mutações** do código novo, uma por vez, com o código restaurado e conferido: todas pegas. Na primeira passada quatro escaparam. Duas ganharam a cobrança que faltava no teste, uma mostrou que o botão do xis virava o "Tirar" para o leitor de tela sem ninguém cobrar, e a última, que uma propriedade nova do
  `CarrinhoSheet` era desnecessária: ela saiu.
- `npm run lint` sem erro e sem aviso; `npm test` com 920 arquivos e 15895 testes, verde; `npm run build` limpo. Sem migration, sem banco e sem cenário.

## 12. Ajuste 1 da revisão (2026-12-30)
O tempo de 700 ms desta seção saiu no ajuste 2 (seção 13): o lugar não fecha mais sozinho. As medidas do toque duplo foram refeitas lá, com o mesmo resultado.

### O que a revisão achou, conferido no código e no Chrome
1. **Importante, confirmado.** No celular, o toque duplo no "Tirar" tirava também o item do cliente, ou uma unidade dele, sem aviso. O primeiro toque tirava a observação, a etiqueta sumia, e a folha, que é presa embaixo, encolhia. A lixeira ou o menos do mesmo item, que ficam na coluna do "Tirar", desciam para
   baixo do dedo. Medido aqui, com 150 ms entre os toques: 30 de 36 casos (a revisão contou 28, com um pouco mais de tempo). A seção 7 só tinha o carrinho cheio, em que a folha não encolhe.
2. **Menor, confirmado.** O CSS e as seções 6 e 9 descreviam só o carrinho cheio.
3. **Menor, confirmado.** Fechada a pergunta pelo "Deixar" ou pela tecla Esc, o foco ia para o corpo da página.

### Achado junto, no mesmo lugar
O toque duplo no **xis da linha da pessoa**, que já era assim na `main`, tinha a mesma causa:
- No celular o segundo toque punha mais um do mesmo item, ou do item de baixo: 10 de 18 casos.
- Com duas observações na linha, tirava também a de baixo, que subia para o lugar da primeira, ou punha mais um: 16 de 18 no celular e 8 de 12 na Frente de Caixa.

A correção é a mesma linha de código, e entrou para as duas. Continua saindo com um toque, como o dono decidiu.

### Decisões
- **A observação tirada segura o lugar dela por 700 ms**, da altura exata que tinha, sem nada que se toque, com "Observação tirada" escrito. É a primeira saída que a revisão sugeriu, com o tempo do carrinho que fecha sozinho (rodada 340).
- **Cada toque recomeça a conta**, em qualquer lugar da tela. Sem isso a lista andaria no meio do gesto seguinte, como dois toques rápidos no mais logo depois do "Tirar".
- **A observação sai do item na hora**: só o desenho espera. O Lançar pedido, a espera e o número da marca já contam sem ela.
- **Tiradas em seguida, cada uma segura o seu lugar**, e fecham juntas. A que fica não sobe para baixo do dedo.
- **O "Tirar" não mudou de lugar.** Levado para o começo da etiqueta, o segundo toque cairia no Obs. ou no nome, conforme a altura, e o "Deixar" perderia o par.
- **O foco volta sem rolar a lista** (`preventScroll`), porque ela acabou de receber o toque.

### Arquivos
`ObservacoesDoItem.jsx` e `.css`, com `ObservacoesDoItem.test.jsx`, e um teste em `MobilePage.pedidoDaMesa.test.jsx`. Nenhum teste de antes mudou. `lancamento.css`, da rodada 347, não foi tocado: o lugar que fica usa a classe da etiqueta, que já ocupa a largura toda lá.

### Medidas no Chrome, com toque de verdade
No celular, pedido da mesa de 1, 2 e 3 itens, quantidade 1 e 2; na Frente de Caixa, de 1 e 3 itens. "Mudou" é qualquer coisa além da observação tocada.

| Toque duplo | Onde | Antes | Depois |
|---|---|---|---|
| "Tirar", linha do cliente | celular, 360x640, 360x800, 375x812, 390x844, 412x915 e 430x932 | mudou em 30 de 36 (150 ms) | 0 de 144 (60, 150, 300 e 600 ms) |
| Xis, linha da pessoa | os mesmos (antes, só 360x640, 390x844 e 430x932) | 10 de 18 (150 ms) | 0 de 144 (os mesmos quatro tempos) |
| Xis, linha da pessoa com duas observações | os mesmos (antes, só 360x640, 390x844 e 430x932) | 16 de 18 (150 ms) | 0 de 144 (os mesmos quatro tempos) |
| "Tirar", linha do cliente | Frente de Caixa, 1366x657, 1366x900, 1920x1080, 1180x820, 1024x657 e 960x657 | 0 de 12 | 0 de 12 |
| Xis, linha da pessoa com duas observações | Frente de Caixa, os mesmos | 8 de 12 | 0 de 12 |

- **Na borda de cima, no meio e na borda de baixo do "Tirar"**, com linhas da pessoa no carrinho, em 360x640, 360x800, 390x844 e 430x932: 0 de 48. Em 430 a frase da marca encolhe uma linha no mesmo toque (deixa de dizer "sem esta observação"), e o segundo continua caindo no lugar vazio.
- **O foco**: na Frente de Caixa, depois do Esc e do "Deixar", ia para o corpo da página e agora volta ao xis. No celular, depois do "Deixar", também está no xis.

O quanto andam os botões do próprio item, no celular. Positivo é para baixo. Os números são do carrinho que não está cheio; a última coluna diz com quantos itens ele enche.

| Tela e observação | Ao perguntar | No "Deixar" | Depois do "Tirar" | Quando o lugar fecha | Carrinho cheio com |
|---|---|---|---|---|---|
| 360x640, sem gelo | 0 | 0 | 0 | 58 | 2 itens |
| 360x640, sem amendoim, alergia | -15 | 15 | 0 | 73 | 2 itens |
| 360x640, 120 letras | -69 | 69 | 0 | 164 | 2 itens |
| 390x844, sem gelo | 0 | 0 | 0 | 58 | não com 3 |
| 390x844, sem amendoim, alergia | -15 | 15 | 0 | 73 | não com 3 |
| 390x844, 120 letras | -33 | 33 | 1 | 127 | 3 itens |
| 412x915, sem gelo e sem amendoim, alergia | 0 | 0 | 0 | 58 | não com 3 |
| 412x915, 120 letras | -33 | 33 | 1 | 127 | não com 3 |

Com o carrinho cheio os botões do próprio item não andam ao perguntar nem ao responder, e o item de baixo é que anda. O Lançar pedido não andou em nenhum caso.

### Segurança
Nenhuma chamada de rede, tabela, permissão ou dado guardado mudou. O lugar que fica não repete o texto do cliente: só diz "Observação tirada". O número que vai para o CSS é a altura medida, e não texto.

### Resultado
29 de 29 critérios em sim, com a mesma ressalva do 17.
- **9 testes novos**. Vistos falhando antes 8: a etiqueta que sumia sem deixar lugar, e o foco no corpo da página. O do toque em outro lugar já passava, e fica para o foco não ser puxado de volta.
- **18 mutações** do código novo, uma por vez: 17 pegas na primeira passada. A que escapou, a ordem de duas observações tiradas de cima para baixo, ganhou o teste que faltava, e foi pega.
- `npm run lint` sem erro e sem aviso; `npm test` com 920 arquivos e 15904 testes, verde; `npm run build` limpo. Na primeira passada da suíte, com a máquina cheia, `manuaisRotulosGuard.test.js` passou dos 5 segundos; sozinho passou em 3, e a suíte inteira foi rodada de novo. Sem migration, sem banco e sem cenário.

## 13. Ajuste 2 da revisão (2026-12-31)

### O que a revisão achou, conferido no código e no Chrome
1. **Importante, confirmado.** O lugar da observação tirada fechava sozinho 700 ms depois do último toque, que é o ritmo de quem faz dois cliques seguidos de propósito. Na Frente de Caixa, com Pão [sem sal], Coca [bem gelada] e Batata, quem tirava a do Pão e ia ao xis da Coca clicava na lixeira da Batata, que subiu
   56 px. Com 1 unidade ela saía sem aviso, e a observação da Coca ficava. Repetido aqui com a tela real, mirando 200 ms antes do clique: 12 de 24, todos com 720, 780, 840 e 900 ms.
2. **Menor, confirmado.** A seção 6 descrevia o risco só no celular e por baixo, e a comparação com a linha que sai do carrinho não valia: aquela move a lista no próprio toque, e esta se movia sozinha.

### Onde a correção é outra, e a prova
A revisão sugeriu esperar de 2 a 3 segundos e recomeçar a conta com o mouse que anda. Foi construído assim primeiro, com 3 segundos, e medido:
- Com o mouse funcionou, inclusive parado no xis, com uma regra a mais para ele: 0 de 24, e 0 de 12 parado por até 8 segundos.
- **Com o dedo, só mudou a hora do defeito.** O dedo não avisa que está mirando. A 3050, 3100 e 3150 ms entre os toques, no tablet de 1180x820, a Batata saiu do pedido do mesmo jeito, 3 de 3. No celular de 360x640, com o carrinho cheio, o toque caiu ao lado e a observação da Coca ficou, também 3 de 3.

A causa não era o tempo ser curto, e sim a lista andar sem ninguém pedir. Por isso o relógio saiu inteiro.

### Decisões
- **O lugar só fecha no toque fora da lista**, com a mão longe dela. Não há mais tempo nenhum, nem regra só para o mouse, e a mesma linha cobre o mouse, o dedo e quem para no meio para atender o cliente. É o que a pergunta já fazia com o toque em outro lugar.
- **No fim do toque, e não no começo**, pelo mesmo motivo da pergunta: no celular, com o carrinho que não está cheio, o alto da folha desceria com o dedo no X.
- **O texto "Observação tirada" não mudou**, nem a altura, nem a falta de botão.
- **O que o critério da revisão pedia continua cobrado**: o lugar fica de 700 a 1000 ms depois do toque, e o mouse que anda não o fecha. "Recomeçar a espera" deixou de existir porque não há espera.

### Arquivos
`ObservacoesDoItem.jsx` e `.css`, com `ObservacoesDoItem.test.jsx`, `PDVView.observacao.test.jsx` e `MobilePage.pedidoDaMesa.test.jsx`.

Testes do ajuste 1 que mudaram, todos porque cobravam os 700 ms:
- "na linha do cliente, pelo Tirar..." e "na linha da pessoa, pelo xis...": o lugar fecha no toque fora da lista, em vez de 750 ms depois.
- "cada toque, em qualquer lugar, recomeça a espera..." deu lugar a "a lista não anda sozinha, nem com o que a pessoa faz nela...", que cobra mais: nenhum tempo a fecha.
- Os dois de "tiradas em seguida...": o fim é o toque fora da lista.
- "tirada, o lugar dela fica por um instante..." (celular e mesa) perdeu o "por um instante" no nome. O que ele cobra é igual.

### Medidas no Chrome
Duas observações tiradas em seguida, em itens vizinhos, com um terceiro item embaixo. "Errado" é qualquer coisa além das duas que saem, ou, na linha do cliente, da primeira que sai e da segunda que pergunta. No fim, um toque no alto da comanda ou do carrinho fecha os lugares, e nada mais muda.

| Como | Telas | Entre os toques | Com 700 ms | Com 3 s | Agora |
|---|---|---|---|---|---|
| Mouse, linha da pessoa | Frente de Caixa, 1366x900, 1920x1080 e 1180x820 | 500, 650, 720, 780, 840, 900, 1000 e 1200 ms | 12 de 24 | 0 de 24 | 0 de 24 |
| Mouse parado no segundo xis | as mesmas | 3100 e 8000 ms | não medido | 0 de 6 | 0 de 6 |
| Mouse, linha do cliente | as mesmas | 720, 900 e 3100 ms | não medido | sem erro, sem medir 3100 | 0 de 9 |
| Dedo, linha da pessoa | Frente de Caixa, 1180x820 e 1024x768; celular, 360x640, 360x800 e 390x844 | 500, 720, 900, 1200, 3050, 3100 e 3150 ms | não medido | errado em 6 de 9 de 3050 a 3150 ms (1180x820, 360x640 e 390x844) | 0 de 35 |
| Dedo, linha do cliente | 1180x820, 360x800 e 390x844 | 720, 900 e 3100 ms | não medido | sem erro, sem medir 3100 | 0 de 9 |

O toque duplo do ajuste 1, repetido com esta versão:

| Toque duplo | Onde | Agora |
|---|---|---|
| "Tirar", linha do cliente | celular, as seis telas da seção 12, com 60, 150 e 600 ms | 0 de 108 |
| Xis, linha da pessoa | 360x640, 390x844 e 430x932, com 60, 150 e 600 ms | 0 de 54 |
| Xis, linha da pessoa com duas observações | os mesmos | 0 de 54 |
| "Tirar" nas bordas e no meio, com a frase da marca mudando de altura | 360x640, 360x800, 390x844 e 430x932 | 0 de 48 |
| "Tirar" e xis, na Frente de Caixa | as seis telas da seção 12 | 0 de 24 |

- **O quanto anda quando o lugar fecha** é o mesmo da tabela da seção 12, agora no toque fora da lista. O Lançar pedido andou 0 px nos 27 casos.
- **O campo aberto e vazio com um lugar guardado em cima**, na Frente de Caixa, em 1366x657, 1366x900 e 1024x657, com 3 e 6 itens: andou de 0 a 1 px em 11 de 12. No outro, 1366x900 com 3 itens, a lista estava no começo e o campo subiu 55 px.
- Conferido por imagem nas duas telas, com dois lugares guardados.

### Segurança
Nenhuma chamada de rede, tabela, permissão ou dado guardado mudou. O que o toque fora da lista faz é só tirar da tela o espaço vazio: ele não muda o item.

### Resultado
31 de 31 critérios em sim, com a mesma ressalva do 17.
- **4 testes novos**, um deles no lugar de um do ajuste 1. Vistos falhando antes, contra o código do ajuste 1: os 4, e mais 4 dos que mudaram, pelo defeito (o lugar já fechado aos 700 ms, ou que não fecha no toque fora da lista).
- **8 mutações** do código novo, uma por vez, todas pegas. Entre elas, devolver um relógio de 3 segundos, fechar com o mouse que anda e fechar no começo do toque.
- `npm run lint` sem erro e sem aviso; `npm test` com 920 arquivos e 15907 testes, verde; `npm run build` limpo. Na primeira passada da suíte, com a máquina cheia, `manuaisRotulosGuard.test.js` passou dos 5 segundos, como no ajuste 1; sozinho passou em 3, e a suíte inteira foi rodada de novo. Sem migration, sem banco e sem cenário.

## 14. Integração (2026-12-31)
Sobre a `main` com a rodada 347, sem conflito.

1. **O aviso da alergia calava com outra unidade igual no carrinho** (revisão de segurança, baixa, confirmada pelo verificador nas telas reais). A pessoa já tinha um Chope "sem amendoim, alergia" para alguém da mesa, tirava o do cliente e o refazia pelo cardápio: o novo entrava sem a alergia, e a conta
   dava por atendido o cliente com o Chope do outro. Valia também com outro sabor. O pedido agora guarda quantas unidades com a observação a pessoa já tinha enquanto o item do cliente estava no carrinho, e elas não fazem as vezes da dele (`quantosJaLevavam`, em `pedidoDaMesa.js`).
   - **Na dúvida, avisa.** Quem monta o substituto com a alergia antes de tirar o do cliente, e depois põe mais um sem ela, lê o aviso uma vez, à toa. O carrinho desse caso é igual ao do defeito, e um aviso a mais custa menos que uma alergia calada.
2. **A frase diz "Parte do que você pôs a mais"** quando só uma parte foi sem a observação (resíduo 1).
3. **O teste da tela de finalizar falhava sozinho** em 13 de 28 passadas com a máquina cheia, porque a gravação de mentira não mudava a lista de comandas. Agora muda, como no app. Não era defeito da tela.
4. Os dois menores da última revisão: o comentário do teste que ficou em cima do bloco errado, e o toque duplo no alto da folha, que entrou na seção 6.
5. Os textos da seção 10 (manuais, `PDV.md`, notas) aplicados.

Critério 32: com outra unidade igual já no carrinho, com a mesma observação, o do cliente refeito sem ela também é avisado, e o aviso sai quando ela é escrita. Prova: "a unidade que a pessoa já tinha..." (regra); "a pessoa já tinha outra unidade..." (`pedidoDaMesa.test.js`); "com outro igual já no carrinho..."
(caixa e mesa, e celular e mesa). Os quatro foram vistos falhando antes.

A gravação da observação pela chave do item (resíduo 2) ficou de fora daqui, e entrou no terceiro ajuste da rodada 348.
