# Rodada 350, no celular, o item montado de novo leva a observação junto

## 1. Escopo
Decisão do dono de 2026-12-30 (decisão 073, item 3), em resposta a "o item que precisa ser montado de novo, porque a escolha acabou, perde a observação e a pessoa escreve outra vez. Recomendo levar a observação junto.": "Sim para as três, pode fazer".

Até aqui, com o Refri (Coca) "sem gelo" no carrinho do celular e a Coca acabando, a linha travava com "Coca acabou. Monte de novo com outra escolha.", e o único botão era "Tirar do pedido". O garçom tirava, achava o Refri no cardápio, escolhia a Fanta, acertava a quantidade e escrevia "sem gelo" outra vez. Se esquecesse, a cozinha
não ficava sabendo, e podia ser alergia.

Os oito pontos do pedido, que o revisor confere:

1. **Montar de novo, na própria linha.** No item travado por escolha (`remontar`), o botão "Montar de novo" ao lado de "Tirar do pedido", que continua. Abre a folha de escolhas daquele produto, a mesma da grade, com as opções de agora. O item novo toma o lugar do antigo: a mesma posição, a mesma quantidade, as mesmas observações, também
   a que ainda está no campo. O preço é o de agora, pela conta da grade. Fechar a folha sem confirmar não muda nada.
2. **Nunca perde nem troca a observação**: o item é achado pela chave na hora de confirmar. Se ele saiu do carrinho com a folha aberta, a confirmação não o traz de volta nem põe a observação em outro, e a tela diz. Havendo outra linha igual, decidir se junta; nunca juntar com observação diferente.
3. **Produto que não dá mais para montar**: fora da venda, sem opção à venda numa escolha obrigatória, ou com as escolhas por carregar ou sem internet sem cópia, o botão não aparece, ou aparece parado dizendo por quê. O combo entra na mesma regra, se a grade do celular o monta.
4. **Pedido da mesa não muda**: o item travado dele continua mandando refazer por Ver pedido. O que a pessoa pôs a mais segue a regra das linhas dela.
5. **A espera travada**: o mesmo caminho, item a item, com a observação e a quantidade. A espera guardada fica com a hora nova. Durante o envio nada muda.
6. **A frase e o resumo** acompanham, com as duas saídas. Alvos de 44 px, com o Lançar pedido à vista em 360x640. O segundo toque em "Montar de novo" ou no confirmar não cai em "Tirar do pedido", numa opção, nem num item do cardápio.
7. **Manual** do celular, com o teste.
8. **Este spec**, com as medidas no Chrome, por que é intuitivo, resíduos e o texto para o integrador; e a nota em `specs/observacao-no-celular.md`.

Segurança: observação que troca de item ou some, item que volta depois de lançado, preço, marca do pedido da mesa, texto do cliente.

## 2. Fora de escopo
- A Frente de Caixa: ela não confere o carrinho com o cardápio, e nada trava lá (rodada 316). O que achei está no resíduo 2, sem mexer.
- O PDV rápido do celular (aba Mais): o carrinho dele é outro, não é conferido e não tem observação.
- Marcar sozinho as escolhas que continuam valendo (resíduo 1).
- O pedido da mesa, o delivery, o banco, o fiscal, o Jarvas e a Ponte: só lidos.
- Sem migration, sem banco, sem função de borda, sem cenário de banco, sem custo. Notas de atualização, `docs/` e registros do loop são do integrador (textos na seção 10).

## 3. Decisões
- **Uma folha só.** É a `EscolhasSheet` da grade, com três coisas a mais quando ela troca um item: em cima das opções, o que vai acontecer ("Entra no lugar de 2× Refri (Coca). A observação “sem gelo” vai junto."); no total, a conta das duas unidades ("Total de 2"); e no botão, "Trocar no pedido" em vez de "Adicionar ao pedido".
- **O item novo é a mesma linha.** Fica com a chave da antiga. Por isso não há como a observação ir para outra: a troca procura a chave no carrinho de agora, e sem ela devolve a mesma lista.
- **Não junta com outra linha igual**, nem quando a observação também é igual. O pedido dizia para decidir. Juntar faria a linha que a pessoa acabou de tocar sumir de onde estava, e a quantidade mudar em outra. Duas linhas iguais já existem hoje (a pessoa tira a observação de uma, rodada 349): vão as duas para a cozinha, e na
  tela de finalizar são uma. Na lista de esperas o texto já as mostra juntas.
- **A marca de que o pedido pode já estar numa comanda continua no item montado de novo.** O pedido que voltou do aparelho, ou foi levado à página do Wi-Fi do caixa, mostra "Confira antes de lançar" enquanto tiver um item desses. Pelo caminho de antes, tirar e pôr de novo, a linha saía com o último deles. Montado no lugar, é o mesmo pedido com
  outra escolha: se a Coca já tinha ido, a Fanta seria o segundo refri da mesa.
- **O botão aparece sempre que o item precisa ser montado de novo, e fica parado quando não dá.** Escondido, ele surgiria no meio da lista quando as opções carregassem, e a linha andaria embaixo do dedo. Parado, a frase do item troca o "Monte de novo" pelo motivo, para a tela não mandar fazer o que não funciona:

  | Quando | A frase termina com |
  |---|---|
  | Nenhuma opção à venda numa escolha obrigatória | Nenhuma opção de “Qual refri?” está à venda agora. |
  | As opções ainda a caminho | As opções dos produtos ainda estão carregando. |
  | A carga falhou e não há cópia no aparelho | As opções dos produtos não carregaram: toque em “Tentar de novo”, na aba Pedido. |
  | O celular ainda não conhece as escolhas do item | Este celular ainda não tem as opções deste item: recarregue a página com internet. |

  - Com a cópia das opções guardada no aparelho, monta com ela, como a grade.
  - O último caso é do item com alguma escolha que não é opção de nenhum grupo que a tela conhece, todas ou só uma delas, como o tamanho (na integração; antes valia só quando a tela não conhecia grupo nenhum). A linha da pessoa nasce das escolhas lidas quando o pedido da mesa entrou, e a tela pode ter aberto antes de elas existirem; a cópia do aparelho também pode ser velha. A folha abriria sem a pergunta que falta, e o refri iria para a cozinha sem o sabor, ou sem o tamanho e mais barato. A comparação é pela opção, e não pelo id do grupo, que muda quando o cadastro é salvo. Recarregada a página com internet, o botão anda.
  - Com a carga boa e o produto sem escolha nenhuma no cadastro, a folha abre, diz "Este item não tem mais escolhas. É só confirmar.", e o item vira o produto simples.
- **O produto inteiro fora da venda** (`fora`) continua só com "Tirar do pedido".
- **O combo fica só com "Tirar do pedido".** Conferido: a grade do celular não monta combo (os cartões são só de produtos, e o comentário de `useMobilePage` diz o mesmo). Um combo só chega à linha da pessoa pelo mais da linha do pedido da mesa. A frase dizia "Monte de novo com outra escolha.", que ali não dá para fazer. Agora diz "Combo só se monta
  no caixa: tire do pedido e peça por lá.".
- **O impedimento é dito na própria folha, e ao vivo.** Se o item sai do pedido, o produto acaba ou um envio começa com ela aberta, a frase aparece junto do botão, que para. Um aviso verde ficaria atrás do carrinho. A folha não fecha sozinha, e volta a deixar trocar se o motivo passar, com o que já estava marcado.
- **O caixa que fecha vale como desistir** (rodada 349): na volta, o carrinho está lá com o item travado, sem a folha aberta por cima.
- **Na espera, um botão por item**, embaixo da frase dele, e o "Tirar do pedido" continua um só para o que não pode ir. A lista comporta com clareza: a frase já existia por item. Ela passou a dizer a observação, porque dois Refri (Coca) só se distinguem por ela. O item é achado pela versão da espera (a comanda e a hora da última mudança) e
  pelo lugar: se a espera mudou, naquele lugar pode estar outro, e nada é trocado. A hora nova é a mesma conta do "Tirar do pedido" da espera: nunca menor que a de antes, mesmo com o relógio do aparelho atrasado.
- **No lançamento também.** O "Lançar e sair" e o aviso da cozinha que chega com a comanda já digitada caem na folha de lançar, com o mesmo aviso. Sem o botão ali, o caminho seria o "Tirar do pedido", com a mesma perda. A comanda digitada continua.
- **Uma camada invisível segura o segundo toque por 700 ms**, quando a folha abre e quando ela sai. É o tempo do carrinho que fecha sozinho (rodada 340). Sem ela, medido, o segundo toque fechava a folha ou marcava uma opção ao abrir, e ao confirmar tocava em "Lançar pedido", em "Deixar em espera" ou em "Enviar todos", que ficam no mesmo canto: na espera, os pedidos iam para a cozinha. Vale um relógio e não o CSS, porque o
  sistema que pede menos movimento desliga a animação.
- **O carrinho já abre no item que precisa de decisão.** Com os dois botões na largura toda, em 360x640 eles ficavam abaixo da dobra quando o item não era o primeiro. A lista rola só ao abrir, e só o que falta: com o carrinho aberto nada anda sozinho. Com a frase do pedido da mesa no começo da lista, não rola, para não a esconder.

### Achado junto, no mesmo lugar
**O toque duplo no "Tirar do pedido" tirava dois itens.** Com dois travados, o de baixo sobe para o lugar do que saiu, e o segundo toque o levava, com a observação dele. Já era assim antes: 40 de 64 medidas na base. A mesma camada resolve, em uma linha no carrinho, no lançamento e na espera.

## 4. Arquivos
- Regra nova: `src/features/comandas/regras/montarDeNovo.js`, com o teste. Fica num arquivo próprio porque usa a conferência, a observação e a espera, e nenhuma delas precisa saber dela.
- `src/features/comandas/regras/pedidoConferido.js`: a frase com o motivo e com a observação, o resumo com as duas saídas (`daParaMontar`, nova), e `nomeDoItem` e `comQuantidade`, que passaram a ser exportadas.
- Gancho novo: `src/pages/mobile/hooks/useMontarDeNovo.js`. Em `useMobilePage.js`, a ligação dele, as mudanças com o que dá para montar e as duas frases de erro. `enviarEstas` e `gravarLancamento` não mudaram.
- Folhas: `EscolhasSheet.jsx` e `.css`, `SeguraOToque.jsx` (novo), `CarrinhoSheet.jsx`, `LancarSheet.jsx`, `AvisoDoCardapio.jsx` e `.css`, `lancamento.css`, `EsperasSheet.jsx`.
- `src/pages/MobilePage.jsx`: só as propriedades do carrinho, do lançamento, da espera e da folha de escolhas.
- Testes: `montarDeNovo.test.js`, `MobilePage.montarDeNovo.test.jsx` e `SeguraOToque.test.jsx` (novos); `EscolhasSheet.test.jsx`, `lancamento.toque.test.js`, `MobilePage.pedidoDaMesa.test.jsx` e `celular.esperas.test.js` (casos novos).
- Manual: `src/features/manuais/conteudo/celular.js`. Este spec, e a nota em `specs/observacao-no-celular.md`.

### Testes de antes que mudaram
Um: "diz que vale o preço de agora, com quanto era..." (`celular.esperas.test.js`) cobrava que o manual mandasse "monte de novo" pelo cardápio. Essa linha saiu dele e deu lugar a um teste próprio, que cobra o caminho novo e que o antigo não está em lugar nenhum. O resto do teste é o mesmo. O das esperas, no mesmo arquivo, só ganhou duas cobranças. Nenhum outro teste de antes precisou mudar.

## 5. Critérios de aceite
"Regra" é `montarDeNovo.test.js`; "tela", `MobilePage.montarDeNovo.test.jsx`; "mesa", o bloco "o Montar de novo é só do que a pessoa pôs" de `MobilePage.pedidoDaMesa.test.jsx`; "folha", `EscolhasSheet.test.jsx`; "Chrome", a seção 7.

1. A linha travada pela escolha tem "Montar de novo" ao lado de "Tirar do pedido", e ele abre as escolhas do produto com as opções de agora. Prova: "o item novo fica no lugar do antigo..." (tela).
2. O item novo fica na mesma posição, com a mesma quantidade e as mesmas observações, e vai assim para a comanda, com o total certo. Prova: a mesma, e "fica no mesmo lugar..." (regra).
3. A observação que ainda está no campo vai junto, e continua se a página recarregar. Prova: "a observação que ainda estava no campo..." (tela).
4. Fechar a folha sem confirmar, no X e no fundo, não muda nada, nem o texto no campo. Prova: os 2 de "fechada a folha..." (tela).
5. O preço é o de agora, também quando muda com a folha aberta. Prova: "o preço muda com a folha aberta..." (tela).
6. Com dois itens iguais travados, cada observação fica no seu. Prova: "dois Refri travados..." (tela).
7. O item novo não se junta a outra linha igual. Prova: a mesma, e "não junta com outra linha igual..." (regra).
8. O item que saiu do carrinho com a folha aberta não volta: ela diz o que houve e não deixa trocar. Prova: "o item saiu do carrinho..." (tela); "se ele saiu do carrinho, nada volta..." (regra).
9. Se outro aparelho lança o pedido da mesa com a folha aberta, e as linhas mudam de lugar, a troca é na linha certa. Prova: "outro aparelho lança o pedido..." (mesa).
10. O produto que acaba com a folha aberta para o botão, com quem avisou, e volta a deixar quando volta. Prova: "o produto acaba com a folha aberta..." (tela).
11. O produto fora da venda só tem "Tirar do pedido". Prova: "o produto inteiro saiu da venda..." (tela e regra).
12. Sem opção à venda, com as opções a caminho, sem elas e sem cópia, ou com escolhas que o celular não conhece, o botão fica parado e a frase diz por quê; ele anda quando o motivo passa. Prova: "nenhuma opção à venda...", "as opções não carregaram...", "sem internet, com a carga ainda a caminho..." e, na espera, "sem opção nenhuma à venda..." (tela); os 3 de "não dá agora..." e os 4 de "não monta sem perguntar" (regra), com "conhecendo os dois, monta..." do outro lado.
13. Com a cópia do aparelho, monta com ela. Prova: "sem internet, com a cópia..." (tela).
14. O produto que não pede mais escolha é trocado com um confirmar. Prova: "o produto que não pede mais escolha..." (tela).
15. O combo não ganha botão, e a frase diz onde ele se monta. Prova: "o combo, que a grade do celular não monta..." (regra).
16. A linha do pedido da mesa não ganha o botão nem muda de frase; a da pessoa ganha, e o item novo não leva a marca nem a observação do cliente. Prova: "na linha do cliente continua o Ver pedido..." (mesa); "o do pedido da mesa nunca..." e "nunca põe a marca..." (regra); os da rodada 316, verdes.
17. O item que pode já estar numa comanda continua com a linha que pede para conferir. Prova: "o que voltou do aparelho..." (tela).
18. Na espera, cada item travado tem o seu botão, com a observação na frase, e o novo leva a quantidade e a observação, na tela, no aparelho e na comanda. Prova: "cada item tem o seu botão..." (tela).
19. A espera trocada fica com a hora nova, também com o relógio atrasado. Prova: a mesma, e "troca só aquele item..." (regra).
20. Durante o envio os botões param, na espera, no lançamento e no carrinho, onde o rodapé diz que é para esperar, e a folha que já estava aberta também. Prova: "durante o envio nada muda..." e "com as esperas sendo enviadas, os dois botões do carrinho param..." (tela).
21. A espera que saiu da lista não volta. Prova: "ela saiu da lista com a folha aberta..." (tela); os 3 de "nada muda, e nada volta" (regra).
22. No lançamento já aberto há o mesmo botão, e a comanda digitada continua. Prova: "no lançamento já aberto..." e "nada vai, e a frase diz as duas saídas..." (tela).
23. O rodapé, o erro do lançamento e o da espera dizem as duas saídas quando há o que montar, e só a de tirar quando não há. Prova: os 2 de "o rodapé do carrinho" (regra); "enviada sem resolver..." e "nada vai..." (tela).
24. A folha diz o que sai e a observação que vai junto, e o total é o da quantidade. Prova: "diz o que sai..." (folha); "o que sai, com as escolhas de antes..." (regra).
25. O segundo toque, de 60 a 600 ms depois, em "Montar de novo", em "Trocar no pedido" e no X da folha, não muda nada, no carrinho, no lançamento e na espera, em 360x640, 360x800, 390x844 e 412x915. Prova: Chrome; "a camada fica por cima de tudo..." (tela); `SeguraOToque.test.jsx`.
26. O segundo toque no "Tirar do pedido" não tira outro item. Prova: Chrome; os 3 de "ela segura também o toque do Tirar do pedido..." (tela).
27. Alvos de 44 px, os dois botões lado a lado em 360, e o Lançar pedido à vista nas três telas, com 1 item e com o carrinho cheio. Prova: "têm 44 px de toque..." (`lancamento.toque.test.js`); Chrome.
28. O carrinho abre com o item travado à vista, e não anda depois. Prova: os 5 de "o carrinho já abre no item..." (tela); Chrome.
29. O manual diz o caminho novo, no carrinho e na espera, e o antigo não está em lugar nenhum. Prova: "a escolha que acabou é trocada no próprio item..." e "nas esperas..." (`celular.esperas.test.js`); `manuaisRotulosGuard` verde.
30. Texto de tela sem travessão e sem emoji. Prova: `travessaoGuard` e `emojiGuard` verdes.

## 6. Edge cases
- **A escolha volta com a folha aberta**: a Coca reaparece entre as opções, e a pessoa escolhe a que quiser. Fechando a folha, o item já pode ir como estava.
- **Produto com várias escolhas** (sabor, borda, adicionais): a folha abre sem nada marcado, como na grade. As de antes estão escritas em cima ("Entra no lugar de Pizza (Calabresa, Borda Catupiry)."), para refazer sem lembrar de cabeça (resíduo 1).
- **Várias unidades na linha**: todas são trocadas pela mesma escolha. Quem quer uma de cada monta de novo, usa o menos e põe a outra pelo cardápio.
- **Observação comprida**: a frase do que vai junto rola com as opções. Com 118 letras, em 360x640, a folha ainda mostra três opções e o botão.
- **Item mais alto que a lista** (observação comprida, em 360x640): o carrinho abre no começo dele, onde estão o motivo e os botões.
- **Quem toca muito rápido**: nos 700 ms depois de a folha abrir ou sair, ou do "Tirar do pedido", um toque de propósito também não conta. É preciso tocar de novo.
- **A linha trava com o dedo a caminho do mais**: no lugar dele fica o valor, e não mais o "Tirar do pedido", que agora está mais abaixo.
- **Letra do aparelho aumentada**: os dois botões vão um para baixo do outro.
- **Espera de comanda que fechou em outro aparelho** (quando a rodada 348 entrar; testado na junção das duas): também monta de novo. Ela continua parada, com a frase e os dois caminhos dela, e enquanto o banco responde de quem é a comanda o botão espera.
- **O toque no Chope do cardápio depois da troca**: segue a regra da rodada 349, soma na linha sem observação.

## 7. Medidas no Chrome
Com a `MobilePage` e o CSS reais, o pedido voltando do aparelho, e toque de verdade (`Input.dispatchTouchEvent`), não clique por programa. Nada foi medido num aparelho.

**O carrinho aberto e a folha de escolhas.** Os números são de cima a baixo, em px. "Alvos": largura por altura.

| Tela | Carrinho | Lista | Item travado | Montar de novo e Tirar do pedido | Alvos | Lançar pedido | Folha | Trocar no pedido |
|---|---|---|---|---|---|---|---|---|
| 360x640 | 1 item | 154 a 390 | 154 a 397 | 282 a 326, os dois | 142x44 e 139x44 | 568 a 620 | 128 a 640 | 564 a 620 |
| 360x640 | 6, travado no 4º | 154 a 390 | 154 a 397 | 282 a 326 | 142x44 e 139x44 | 568 a 620 | 128 a 640 | 564 a 620 |
| 360x640 | 6, no 6º, com 118 letras | 154 a 390 | 154 a 434 | 282 a 326 | 142x44 e 139x44 | 568 a 620 | 70 a 640 | 564 a 620 |
| 390x844 | 1 item | 347 a 594 | 347 a 590 | 475 a 519 | 157x44 e 154x44 | 772 a 824 | 332 a 844 | 768 a 824 |
| 390x844 | 6, travado no 4º | 178 a 594 | 351 a 594 | 479 a 523 | 157x44 e 154x44 | 772 a 824 | 332 a 844 | 768 a 824 |
| 390x844 | 6, no 6º, com 118 letras | 178 a 594 | 314 a 594 | 442 a 486 | 157x44 e 154x44 | 772 a 824 | 293 a 844 | 768 a 824 |
| 412x915 | 1 item | 418 a 665 | 418 a 661 | 546 a 590 | 168x44 e 165x44 | 843 a 895 | 403 a 915 | 839 a 895 |
| 412x915 | 6, travado no 4º | 187 a 665 | 422 a 665 | 550 a 594 | 168x44 e 165x44 | 843 a 895 | 403 a 915 | 839 a 895 |
| 412x915 | 6, no 6º, com 118 letras | 187 a 665 | 404 a 665 | 532 a 576 | 168x44 e 165x44 | 843 a 895 | 364 a 915 | 839 a 895 |

- **Nenhum alvo do item por cima de outro**, nas nove. Cada opção da folha tem 61 px de altura ou 56, e o rodapé dela não anda.
- **Sem o carrinho abrir no item**, em 360x640 os botões ficavam de 388 a 432 com o item em segundo de três, e de 494 a 538 em terceiro, com a lista terminando em 390. Antes desta rodada o "Tirar do pedido" também sumia no terceiro (412 a 456).
- **Na espera**, em 360x640, com dois refris travados na mesma comanda, o "Montar de novo" do primeiro fica de 474 a 518, com a lista de 230 a 569 e o Enviar todos de 582 a 626, à vista. O do segundo aparece rolando. Em 390x844 e 412x915 os dois aparecem.
- **Com a letra aumentada**, os dois botões ficam um embaixo do outro, com 44 px cada.
- Conferido por imagem nos temas escuro e claro: o carrinho, o lançamento, a espera, a folha, o botão parado e a linha depois da troca.

**O toque duplo**, com 60, 150, 300 e 600 ms entre os toques, no mesmo ponto. No carrinho: 1 item, 2 travados, 3 com o travado no meio, e 6. Em 360x640, 360x800, 390x844 e 412x915. "Errado" é a folha que não ficou aberta ou já veio com uma opção marcada, e qualquer mudança no pedido, na tela aberta ou no que foi gravado além da
troca pedida. A coluna "sem a camada" é a mesma tela com ela desligada, só em 360x640 e 390x844, com 60, 150 e 600 ms.

| Onde o segundo toque cai | Agora | Sem a camada | O que ele fazia sem ela |
|---|---|---|---|
| Montar de novo, no carrinho | 0 de 64 | 5 de 24 | Fechava a folha que acabou de abrir |
| Trocar no pedido, no carrinho | 0 de 64 | 12 de 24 | Tocava em Lançar pedido: o carrinho fechava e o lançamento abria |
| X da folha, no carrinho | 0 de 64 | 3 de 24 | Tirava a observação do item, pelo xis dela |
| Montar de novo, na espera | 0 de 16 | 4 de 6 | Marcava uma opção |
| Trocar no pedido, na espera | 0 de 16 | 6 de 6 | Tocava em Enviar todos, e os pedidos iam para a cozinha |
| Montar de novo, no lançamento | 0 de 16 | 4 de 6 | Fechava a folha que acabou de abrir |
| Trocar no pedido, no lançamento | 0 de 16 | 3 de 6 | Tocava em Deixar em espera |
| Tirar do pedido, no carrinho | 0 de 64 | 9 de 24 (40 de 64 antes desta rodada) | Tirava o item travado de baixo também |

## 8. Segurança
Na construção, o diff foi lido com os critérios da `security-audit` em modo guia. Depois, a revisão de segurança da rodada rodou as skills `security-review` e `security-audit` e mais dois focos, cada um com verificador: nenhum achado alto nem médio, e dois baixos, corrigidos na integração (seção 12). O que foi olhado com mais atenção:
- **Observação que troca de item ou some.** A troca é na linha achada pela chave, na lista de agora, e só ela muda: as outras são os mesmos objetos. Na espera, a versão e o lugar dizem qual é. O que está no campo é confirmado na mesma conta que monta o item novo. Não há caminho em que a observação saia do antigo sem entrar no novo.
- **Item que volta depois de lançado.** Sem a chave no carrinho, ou com a espera em outra versão, a função devolve a mesma lista: não há como acrescentar. Durante um envio os botões param e a folha aberta não troca, então o que está a caminho do banco é o que a tela mostrava. O envio não mudou.
- **A linha que pede para conferir** a comanda não cai com a troca (critério 17): cairia pelo caminho antigo, e o pedido poderia ir duas vezes.
- **Preço.** O item novo sai do produto do catálogo de agora e das escolhas da folha, e do antigo só vêm a quantidade, as observações, a chave e as marcas da tela. Depois ele ainda passa pela conferência de todo item, a cada mudança do cardápio e antes de gravar.
- **Marca do pedido da mesa.** A linha com a marca não ganha o botão, e a função recusa trocá-la mesmo se for chamada. O item novo nunca a recebe: ela não está entre o que vem do antigo, e o antigo, sendo da pessoa, não a tem.
- **Texto do cliente e da pessoa.** Vai para a tela como texto (React), na frase da lista e na da folha. Nenhum rótulo de botão o leva: o "Montar de novo" diz só o nome do item e a comanda, porque o relatório de erros copia o rótulo do que foi tocado. Nada novo vai para o console.
- **Outra pessoa no mesmo aparelho**: nada novo é guardado. Se o dono muda com a folha aberta, o item não está no carrinho dele, a folha diz que saiu do pedido, e a observação não aparece.
- Nenhuma chamada de rede, tabela, função do banco ou permissão mudou.

## 9. Ordem de publicação, por que é intuitivo e resíduos

### Ordem segura
Só tela: sem migration e sem mudança no banco. Esta rodada nasceu da junção das rodadas 347, 348 e 349, e foi para a `main` antes da 348 (seção 12). O que o aparelho guarda tem o mesmo formato, e voltar para a versão anterior não quebra nada. O manual vai no mesmo push.

### Por que é intuitivo
- **O conserto está onde o problema apareceu**, na linha do item, com o verbo que a frase usa: "Monte de novo com outra escolha." e, embaixo, "Montar de novo".
- **O próximo passo é o mais visível**: o botão cheio, na cor de ação. "Tirar do pedido" continua ao lado, discreto, para quem desistiu.
- **A folha é a que a pessoa já conhece**, e diz antes o que vai acontecer com o item e com a observação. Ninguém precisa lembrar de escrever outra vez.
- **O item não sai do lugar.** A linha vermelha vira a linha normal, com o sabor novo e a etiqueta de antes.
- **Quando não dá, a tela diz por quê** no mesmo lugar, em vez de deixar tocar e errar.
- **A pressa não estraga nada**: o toque repetido não acerta outra coisa.

### Resíduos
1. **A folha abre sem nada marcado.** No produto com várias escolhas, a pessoa refaz também as que continuam valendo. Marcá-las sozinha pouparia toques. Recomendação: fazer, numa rodada curta, com `useSelecaoDeEscolhas` aceitando uma seleção inicial. O arquivo é de `src/features/pdv/`, fora do território desta rodada.
2. **Na Frente de Caixa, trocar o sabor de um item também perde a observação.** Ali nada trava, porque o carrinho não é conferido com o cardápio (rodada 316): quem quer outro sabor tira o item e põe de novo, e escreve a observação outra vez. O mesmo "Montar de novo" serviria, sem a trava. Não mexi: a tela é da rodada 348, e a decisão do dono falou do celular.
3. **O toque duplo num produto da grade que pede escolha** abre a folha e a fecha, ou marca uma opção. Já era assim, e a camada desta rodada serviria. Não entrou porque muda o caminho mais usado da tela, e ninguém pediu.
4. **O foco do teclado não volta à linha depois da troca**, como em toda folha do celular. O toque não sente.
5. **O iPhone não foi medido**, como nas rodadas 343 e 349.

## 10. Para o integrador

### `docs/03_REGRAS_DE_NEGOCIO/PDV.md`
Depois do item "O toque no cardápio nunca leva a observação que já está escrita...":

> - **No celular, o item que trava porque a escolha acabou é montado de novo no mesmo lugar** (decisão do dono de 2026-12-30, rodada 350): "Montar de novo", na linha do carrinho, no lançamento e em cada item do pedido em espera, abre as escolhas daquele produto, e o novo fica com a quantidade e as observações do antigo, também a que
>   ainda estava no campo, pelo preço de agora. Não se junta a outra linha igual, e o item que pode já estar numa comanda continua com o aviso. Quando não dá (nenhuma opção à venda, opções por carregar), o botão fica parado e a linha diz por quê. O item do pedido da mesa continua sendo refeito só por Ver pedido, e o combo, que o celular não monta, só sai.

### `docs/03_REGRAS_DE_NEGOCIO/COZINHA.md`
Na seção do Acabou, em "No celular do garçom, o item que acaba com o pedido aberto trava o lançamento até a pessoa tocar em Tirar do pedido", trocar por: "até a pessoa tocar em Tirar do pedido ou, se o que acabou foi uma escolha, em Montar de novo (rodada 350)".

### Notas de atualização
- `melhoria`: "No celular do garçom, quando o sabor de um item acaba com o pedido aberto, o botão Montar de novo troca só a escolha: a quantidade e a observação que você escreveu continuam. Vale também nos pedidos em espera."
- `correcao`: "No celular do garçom, tocar duas vezes seguidas em Tirar do pedido não tira mais o item de baixo junto."

### Junção
Em `useMobilePage.js`, a linha `const [salvando, setSalvando]` e a `telaPrincipal` subiram para antes das esperas, porque o gancho novo as usa. Se outra rodada mexeu nelas, é só manter as duas acima de `useMontarDeNovo`.

## 11. Resultado da verificação
2026-12-31. 30 de 30 critérios em sim, o 25 e o 26 só no Chrome, sem aparelho e sem iPhone (resíduo 5).

- **69 testes novos**, em 7 arquivos: 32 da tela, 29 da regra, 2 do pedido da mesa, 2 da folha, 2 da camada, 1 do CSS e 1 do manual. Dois de antes mudaram no manual: o da seção 4, e o das esperas, que ganhou as cobranças do botão novo.
- **Vistos falhando antes**, contra o código da base: 67 dos 69. Em 31 o arquivo da regra ou da camada não existia. Os outros 36 falham pelo defeito: não há botão "Montar de novo", o rodapé só manda tirar, a lista não diz a observação, o manual manda escrever outra vez. Os 2 que já passavam ficam como guarda: o produto inteiro fora da venda só sai, e o carrinho
  sem nada travado não rola.
- **41 mutações** do código novo, uma por vez, com o código restaurado e conferido: todas pegas. Na primeira passada duas escaparam, a lista que rola com o carrinho aberto e o botão que não para na lista de espera, e cada uma ganhou a cobrança que faltava.
- **Toque duplo no Chrome**: 0 errado em 320, contra 46 em 120 com a camada desligada.
- `npm run lint` sem erro e sem aviso; `npm test` com 950 arquivos e 16455 testes, verde; `npm run build` limpo. Sem migration, sem banco e sem cenário.

## 12. Integração
2026-12-31. A revisão aprovou a rodada com quatro pontos menores, e a revisão de segurança achou dois baixos, que são dois dos quatro. Os quatro foram corrigidos:

1. **O carrinho durante o envio das esperas.** A lista de esperas fecha com o envio andando, e no carrinho "Montar de novo" e "Tirar do pedido" ficavam acesos e não faziam nada. Agora os dois param, e o rodapé diz: "Enviando os pedidos em espera. Espere terminar para resolver o que não pode ir.". Terminado o envio, voltam sozinhos. A frase tem o tamanho da outra, para a folha não andar embaixo do dedo nessa hora: medido no Chrome em 360x640, 360x800, 390x844 e 412x915, com 1, 2 e 4 itens, com e sem o Montar de novo, nada andou em 23 de 24 casos. No outro, em 412x915 com um item só, a folha desce 19 px, e não há outro botão ligado perto. O silêncio do "Tirar do pedido" era anterior.
2. **O celular que conhece só parte das escolhas do item** montava sem perguntar o que faltava, e o item ia para a cozinha sem o tamanho e mais barato. O botão agora para também nesse caso (seção 3).
3. **As duas frases que diziam "só para ler"**, no comentário do carrinho e na nota de `specs/observacao-no-celular.md`: o xis da observação continua valendo no item travado.
4. **O registro da revisão de segurança** na seção 8, que citava uma skill antes de ela ter rodado.

**A 350 foi para a `main` antes da 348**, que ainda estava em ajuste. A mudança foi aplicada sobre a `main` com quatro conflitos, todos por linhas que a 348 acrescentou ao lado (a frase do manual e as propriedades da espera parada), que ficam com ela. O resto do código é igual, linha por linha, ao que a revisão aprovou.

6 testes novos (5 da regra e 1 da tela); os 3 que cobram os defeitos foram vistos falhando antes, e os outros 3 guardam o que não podia mudar.
