# Rodada 343, o garçom escreve a observação do item no carrinho do celular

> **Nota da rodada 349 (2026-12-30, `specs/observacao-linha-nova-e-pergunta.md`)**: os resíduos 1 e 3 daqui estão fechados. O toque no cardápio cria uma linha sem observação quando a que existe tem, e o mais da linha continua somando nela: a parte do
> critério 12 sobre tocar no produto de novo e o primeiro caso da seção 6 deixaram de valer. Tirar a observação do cliente, na linha do pedido da mesa, pergunta antes.
>
> **Nota da rodada 350 (2026-12-31, `specs/montar-de-novo-com-observacao.md`)**: o resíduo 2 daqui está fechado. O item que trava porque a escolha acabou é montado de novo no mesmo lugar, com a quantidade e a observação. No critério 17, no item travado não se escreve outra observação, mas o xis continua tirando a que existe; a que fica vai com o item novo.

## 1. Escopo
Decisão do dono de 2026-12-30, em resposta a "O celular do garçom não tem onde escrever observação. Quer que eu coloque um campo igual ao Obs. do computador?": sim.

Até aqui, na Frente de Caixa cada linha do carrinho tinha o botão "Obs.", e no celular o garçom só via a observação que veio do pedido da mesa. Quem ouvia "sem gelo" não tinha onde escrever.

Os nove pontos do pedido, que o revisor confere:

1. **O botão "Obs." em cada linha do carrinho do celular**, com as palavras e o ícone do computador: abre um campo na própria linha, "Observação do item...", confirma com o botão e com a tecla do teclado, e vira
   etiqueta que se tira com um toque. Mais de uma por linha. Alvos de 44 px, 360 px de largura, letra de 16 px no campo, e o teclado não tapa o campo nem o botão de confirmar.
2. **Nada se perde em silêncio**: o texto escrito e não confirmado no Lançar pedido, ao fechar o carrinho, na espera e na troca de aba. Pode ser alergia. Conferir se a Frente de Caixa perde, e corrigir se for pequeno.
3. **Observação diferente é outra linha onde duas listas se juntam sozinhas**: a espera da mesma comanda, a volta do carrinho guardado, a gravação na comanda e a transferência. No carrinho, tocar no produto de novo ou no
   mais fica como no computador; se o jeito dele faz a observação valer para o que a pessoa não quis, é resíduo com recomendação.
4. **O pedido da mesa**: a frase passa a mandar escrever em Obs., com e sem internet, e sai sozinha quando a observação é escrita. Decidir o que a pessoa pode fazer na linha do cliente, igual ao computador. As frases da rodada
   316 (trocar a escolha que acabou) não mudam.
5. **A observação segue até o fim**: carrinho guardado, espera guardada, conferência do cardápio, lançamento com e sem internet, comanda nova e aberta, papel, painel da cozinha, folha da comanda e Frente de Caixa.
6. **Limite de tamanho**, igual nas duas telas, e texto sem código de impressora.
7. **O PDV rápido do celular** (aba Mais) não muda, se o carrinho dele for outro componente.
8. **Manuais** do celular e o teste deles.
9. **Este spec**, com as medidas no Chrome em 360x640, 390x844 e 412x915.

Depois do pedido, a rodada 342 entrou na `main`: a regra de juntar linhas na transferência já olha a observação (`podeJuntarNaTransferencia`), e esta rodada a reusa em vez de criar outra.

## 2. Fora de escopo
- Escrever ou mudar a observação de um pedido que já está em espera, ou de um item já lançado.
- Mudar o que o toque no produto e o mais fazem numa linha com observação, nas duas telas (resíduo 1).
- O PDV rápido do celular (`PdvModulo.jsx`): conferido, o carrinho dele é outro componente e outro gancho (`usePdvCelular`), e não usa o `CarrinhoSheet`. Continua sem observação.
- A página do Wi-Fi do caixa, o delivery, a impressão, a cozinha, a transferência e o banco: só lidos.
- Sem migration, sem banco, sem função de borda, sem cenário de banco, sem custo. Notas de atualização, `docs/` e registros do loop são do integrador (textos na seção 10).

## 3. Decisões
- **O que está escrito vale, e entra na linha sozinho.** Ninguém pergunta, ninguém avisa: fechado o carrinho, por quem for (o Lançar pedido, o X, o fundo, a folha puxada para baixo, ou a própria tela para mostrar um aviso), o texto vira
  etiqueta. Perguntar "quer guardar?" seria um toque a mais no caminho comum, e jogar fora calado era o problema. Quem não quer tira a etiqueta com um toque.
- **O texto do campo mora no próprio item do carrinho** (`escrevendo`), e não num rascunho ao lado da lista. Daí vem quase tudo de graça: ele vai com o item para a comanda, a espera e o aparelho; some com ele se a pessoa o tira; nunca passa para
  outra linha quando a lista muda; e é da mesma pessoa e do mesmo estabelecimento que o carrinho. A marca é só da tela: quem leva o item embora a transforma em observação.
  - **A troca de aba**: o carrinho aberto cobre a tela inteira, abas incluídas, então não há como trocar sem fechá-lo antes. O toque num pedido do delivery troca a aba por trás, e o carrinho e o campo continuam abertos por cima.
  - **O que ninguém pediu e entrou junto**: a página que recarrega, a bateria que acaba e o caixa que fecha no meio da escrita. O texto é guardado no aparelho a cada letra, como o resto do carrinho, e volta como etiqueta.
- **A Frente de Caixa perdia o texto em seis saídas.** Quatro pelo toque ou pela tecla: Lançar pedido, Finalizar comanda pelo toque e pela F9, e o Lançar e sair da pergunta do Voltar. Duas sem ninguém tocar em nada (ajuste 1): o caixa que fecha em outro
  aparelho, e o tablet que vira para em pé e troca o carrinho pelos produtos. Os testes novos falham nas seis contra o código antigo, e o Chrome confirmou quatro. A correção é pequena e só no `CartPanel`: o campo que perde o foco guarda o que está escrito, antes
  de o toque chegar ao botão, qualquer que seja ele, e o carrinho que sai da tela com o campo aberto também guarda. Três cuidados:
  - o campo vazio não fecha sozinho, para a lista não andar embaixo do dedo; e a etiqueta tem a altura do campo, pelo mesmo motivo (medido: 0 px);
  - ir a outra janela do computador também tira o foco, e não confirma metade da frase;
  - no celular não é assim: lá o texto já está no item, e fechar o campo a cada toque só faria a lista andar.
- **O campo é um só para as duas telas** (`src/features/comandas/componentes/`), com as palavras, o ícone, o tamanho e as teclas num lugar. No computador mudou pouco: um campo aberto de cada vez, a etiqueta 10 px mais baixa e com o texto na cor do
  texto (era a de destaque, difícil de ler no escuro), o "Obs." aceso quando há observação (a regra existia e outra, mais abaixo no arquivo, a apagava) e, na linha do pedido da mesa, o campo antes da marca, e não depois.
- **No celular a observação deixou de vir entre aspas** no carrinho: é a etiqueta do computador. Na folha da comanda e na lista de espera, onde não se tira nada, continua entre aspas.
- **Onde duas listas se juntam sozinhas vale a regra da transferência inteira**, com o preço também: em espera, dois Chopes de preços diferentes viravam uma linha com o preço do primeiro, e sem o cardápio para conferir a conta mudava. A gravação na
  comanda não junta nada, e isso já estava provado.
  - A lista "Pedidos em espera" passou a dizer a observação de cada item, inteira, em quantas linhas precisar. Sem ela, "1× Chope, 1× Chope" pareceria repetido, como já era com o sabor (rodada 195).
- **Havendo no carrinho a linha com observação e a sem, o toque no produto soma na sem.** Só acontece no celular, quando o carrinho que volta do aparelho se junta ao da tela. Com uma linha só, continua como no computador.
- **Na linha do pedido da mesa a pessoa escreve e tira observação, como na Frente de Caixa hoje**, sem regra nova. O que ela escreve na linha do cliente fica nela: o mais, que põe outro na linha da pessoa, não o leva, nem escrito pela metade.
- **A frase do pedido da mesa vem também dentro do carrinho.** Ela diz "escreva “sem amendoim, alergia” em Obs. de Chope", e o carrinho cobre o alto da página, onde ela mora: a pessoa teria de decorar uma alergia. Enquanto vale, ela aparece no começo
  da lista, e as duas saem juntas. Vale para toda frase que espera o Entendi.
  - A conta do aviso só olha a observação confirmada. Letra a letra, "sem gelo" seguido de "e limão" faria a frase sair e voltar, e ao voltar ela fecha o carrinho no meio da escrita.
  - A frase passou a levar o texto do cliente, de até 120 letras, e em 360x640 empurrava a barra do carrinho para fora da tela. Agora ela tem altura máxima e rola.
- **120 letras, nas duas telas.** O banco não limita (a comanda é um jsonb), o papel quebra em linhas e a cozinha também. É o que o computador já tinha e o que o cliente tem no pedido da mesa, e assim a observação dele cabe no campo.
- **O texto é limpo ao entrar**: sai o código de controle e o que não se vê (o que vira a ordem das letras). Ver a seção 8.
- **Com o teclado aberto, o rodapé do carrinho encolhe.** No Android a janela encolhe com o teclado (`interactive-widget=resizes-content`, no `index.html`; o iPhone é o resíduo 7), e em 360x640 sobravam 61 px de lista. Enquanto a observação é escrita numa tela de até 600 px de altura, do rodapé fica só o Lançar pedido: 153 px, o item
  e o campo juntos.

## 4. Arquivos
- Do ajuste 1: `EsperasSheet.css` e `EsperasSheet.test.js` (novo), `pedidosEmEspera.js` (`itensParaMostrar`), `MobilePage.jsx` e `CartPanel.jsx`, com os testes.
- Novos: `src/features/comandas/regras/observacaoDoItem.js`; `src/features/comandas/componentes/BotaoDeObservacao.jsx`, `ObservacoesDoItem.jsx` e `ObservacoesDoItem.css`; os testes deles, `observacaoNaFila.test.jsx`, `MobilePage.observacao.test.jsx`,
  `PDVView.observacao.test.jsx` e `observacao.test.js` dos manuais.
- Regras: `linhaDoCarrinho.js`, `pedidosEmEspera.js`, `carrinhoGuardado.js`, `esperasGuardadas.js`, `pedidoConferido.js`, com os testes.
- Celular: `CarrinhoSheet.jsx`, `lancamento.css`, `useMobilePage.js`, `useCarrinhoGuardado.js` (a chave da linha que volta virou um uuid: sorteada com a hora, duas podiam sair iguais, e a observação é escrita pela chave), `MobilePage.jsx`.
- Pedido da mesa: `useCelularComPedidoDaMesa.js` (`escreveObs`) e `AvisoPorLer.css`.
- Frente de Caixa: `CartPanel.jsx` e `CartPanel.css`.
- Manuais: `celular.js` e `pedidoDaMesa.test.js`. Este spec, e a nota em `specs/pedido-da-mesa-linha-separada.md`.

### Testes de antes que mudaram
Todos cobravam o que a decisão do dono mudou:
- a observação no carrinho do celular perdeu as aspas: seis linhas de `MobilePage.pedidoDaMesa.test.jsx`;
- a frase "limpe o carrinho, toque em Ver pedido..." virou "escreva “...” em Obs. de ...", na constante que cinco testes de lá usam. "Sem internet, a saída manda esperar..." virou "sem internet a saída é a mesma...", com as mesmas cobranças e mais uma. Refazer pelo
  pedido continua coberto em "na ordem inversa também...";
- "cada um diz como levar a observação..." (`pedidoDaMesa.test.js` dos manuais) cobra que o celular mande escrever, e que não mande mais pedir ao cliente nem ao caixa.

## 5. Critérios de aceite
"Regra" é `observacaoDoItem.test.js`; "celular", `MobilePage.observacao.test.jsx`; "mesa", `MobilePage.pedidoDaMesa.test.jsx`; "caixa", `PDVView.observacao.test.jsx`; "campo", `ObservacoesDoItem.test.jsx`; "Chrome", a seção 7.

1. Cada linha do carrinho do celular tem "Obs.", que abre o campo nela, já com o foco; o botão confirma, vira etiqueta e vai para a comanda. Prova: "abre o campo na própria linha..." (celular).
2. A tecla do teclado confirma, cabe mais de uma, e o xis tira só aquela. Prova: "a tecla do teclado também confirma..." (celular).
3. Alvos de 44 px, letra de 16 px, sem um alvo por cima de outro. Prova: "os alvos do Obs. têm 44 px..." e "no celular a letra do campo..." (campo); Chrome.
4. No Android, com o teclado aberto, o campo e o botão de confirmar ficam à vista, com o carrinho cheio e o item no fim da lista, e o Lançar pedido também. Prova: "a tela encolhe quando ele abre..." (campo); Chrome. O iPhone não foi conferido (resíduo 7).
5. O texto não confirmado vale no Lançar pedido, no X, no fundo, na folha puxada, na espera, no caixa que fecha e abre, e na página que recarrega. Prova: os 7 de "o que está escrito e ninguém confirmou..." (celular); Chrome.
6. Também quando quem fecha o carrinho é a tela. Prova: "outro aparelho lança enquanto o garçom escreve..." (mesa).
7. Aberto em outra linha, o texto fica na primeira; a tecla Esc desiste; vazio não vira observação. Prova: "aberto em outra linha..." e "sem nada escrito..." (celular).
8. Na Frente de Caixa o texto não confirmado vale nas quatro saídas pelo toque ou pela tecla (as outras duas, no critério 25), só no item dele, e confirmar pelo botão ou pela tecla não o põe duas vezes. Prova: os 4 casos de "vale e vai para a comanda..." e "o botão de confirmar..." (caixa); Chrome.
9. Ali, ir a outra janela não confirma pela metade, e o campo vazio não some do lugar. Prova: "ir a outra janela..." e "a tecla Esc desiste..." (caixa).
10. Em espera na mesma comanda, a observação ou o preço diferente é outra linha, a mesma soma, e a lista diz qual é qual. Prova: "pôr em espera na mesma comanda, com observação" (`pedidosEmEspera.test.js`); "duas esperas da mesma comanda..." (celular).
11. Na volta do carrinho guardado também, contando a que está sendo escrita. Prova: "a observação diferente é outra linha..." (`carrinhoGuardado.test.js`).
12. Tocar no produto de novo e o mais somam na linha com a observação, como no computador; havendo a linha sem, somam nela. Prova: "tocar de novo no produto..." (celular); "com a observação da própria pessoa..." (`linhaDoCarrinho.test.js`).
13. A observação nunca passa de uma linha para outra: a chave de cada linha que volta é única, e o que se escreve na do cliente não vai com o mais. Prova: "cada item que volta tem a sua chave..." (`useMobilePage.carrinhoGuardado.test.jsx`); "o que está sendo escrito na
    linha do pedido..." (`linhaDoCarrinho.test.js`); "a observação escrita na linha do cliente..." (mesa).
14. A frase do pedido da mesa manda escrever em Obs., com e sem internet, aparece também no carrinho, e sai quando a observação é escrita. Prova: "com internet, escrita a observação..." e "sem internet, escrita..." (mesa).
15. Enquanto a pessoa escreve o carrinho não fecha; fechado sem confirmar, a observação vale e a frase sai. Prova: "enquanto a pessoa escreve..." (mesa).
16. Com a observação do cliente de 120 letras, a barra do carrinho continua na tela. Prova: "a frase comprida rola..." (`MobilePage.avisosDoAlto.test.js`); Chrome.
17. O item que muda de preço ou acaba não perde a observação, e o que acabou a mostra sem oferecer escrever outra. Prova: "a observação escrita pela pessoa continua no item..." (`pedidoConferido.test.js`); "o item que acabou..." (celular).
18. Ela chega ao papel de 58 mm, às duas telas da cozinha, à folha da comanda e à Frente de Caixa, só na linha dela. Prova: "no papel de 58 mm..." (celular), que segue o mesmo item por todas.
19. Sem internet, espera na fila e sobe com o item, na comanda que já existia e na que nasceu sem ela. Prova: `observacaoNaFila.test.jsx`, no provedor e na fila de verdade; "sem internet, a comanda nova..." (celular).
20. 120 letras nas duas telas; a maior sai inteira no papel, de 58 e de 80 mm. Prova: "o campo aceita até 120..." (celular); "o tamanho" (regra).
21. O texto vai sem código de impressora, e na tela é sempre texto. Prova: "vai sem código..." (regra); "o texto escrito é sempre texto..." (celular); "o texto colado..." (caixa).
22. Outra pessoa no mesmo aparelho não vê o que estava sendo escrito. Prova: "a página recarrega..." (celular).
23. Os manuais dizem o passo, a espera e a saída do pedido da mesa. Prova: `observacao.test.js` e `pedidoDaMesa.test.js` dos manuais; `manuaisRotulosGuard` verde.
24. Texto de tela sem travessão e sem emoji. Prova: `travessaoGuard` e `emojiGuard` verdes.

Do ajuste 1 da revisão ("espera" é `pedidosEmEspera.test.js`; "lista", `EsperasSheet.test.js`):

25. Na Frente de Caixa, o carrinho que sai da tela com o campo aberto guarda o texto como etiqueta, no item dele, e ele vai para a comanda: o caixa que fecha em outro aparelho e abre de novo, e a largura que passa de 1180 para 744. Prova: "o caixa fecha em outro
    aparelho..." e "o tablet vira para em pé..." (caixa); Chrome.
26. Ali, ela se junta à que já estava confirmada, a que a pessoa desistiu de escrever não volta, e a da comanda encerrada em outro aparelho não aparece na próxima. Prova: "junta com a que já estava confirmada..." e "a comanda encerrada em outro aparelho..." (caixa).
27. Na lista "Pedidos em espera", os itens e a observação aparecem inteiros em 360x640, 390x844 e 412x915, também com 120 letras. Prova: "mostra os itens inteiros..." (lista); Chrome.
28. Com três pedidos altos, quem rola é a lista, e o Enviar todos continua à vista. Prova: "com os pedidos mais altos..." (lista); Chrome.
29. O preço que muda entre duas esperas da mesma comanda não deixa duas linhas iguais na lista: aparece "2× Chope", com a linha do preço que mudou embaixo, e a conta é a de agora. A observação, o preço de agora ou o pedido da mesa diferente continua separado. Prova: "os
    itens da espera, como a lista os mostra" (espera); "o preço muda entre duas esperas..." (celular).

## 6. Edge cases
- **Um só dos Chopes é sem gelo, no mesmo pedido**: não dá para ter as duas linhas, porque o segundo toque soma na primeira. É como no computador (resíduo 1), e o manual do celular diz o jeito: lançar esse primeiro, e os outros depois.
- **Metade da frase escrita quando a página recarrega**: volta "sem ge" como etiqueta. A pessoa vê, tira e escreve de novo. É melhor do que não voltar nada. Na Frente de Caixa é igual quando o caixa fecha ou o tablet vira no meio da escrita.
- **O preço muda entre duas esperas da mesma comanda**: a lista mostra "2× Chope", e a comanda e a cozinha recebem duas linhas de um Chope, com o mesmo preço, porque foram dois pedidos. Tirar o que não pode ir continua sendo por linha.
- **O item acaba enquanto a pessoa escreve nele**: o campo continua aberto, e o texto fica com o item até ela tocar em Tirar do pedido.
- **O pedido da mesa sai do carrinho com algo que a pessoa escreveu na linha dele**: sai junto, como na Frente de Caixa desde a rodada 340.
- **A pessoa tira a observação do cliente na linha dele**: o item continua indo, com a marca, e a tela não avisa. É como no computador (resíduo 3).
- **Escrita com outra letra** ("Sem amendoim"): a frase sai, como na Frente de Caixa.
- **Duas vezes no "Obs."**: o campo abre no primeiro toque e continua aberto, com o foco.

## 7. Medidas no Chrome
Com a `MobilePage`, a Frente de Caixa, a cozinha e o CSS reais, toque e mouse de verdade. O teclado foi simulado encolhendo a janela, que é o que ele faz no Android com o `interactive-widget=resizes-content` do `index.html`. **As medidas com o teclado aberto valem para o
Android**: no iPhone ele sobe por cima da página, e isso não foi medido (resíduo 7). Nada foi medido num aparelho.

**O campo aberto no último de seis itens, com o Lançar pedido à vista:**

| Tela | Teclado | Lista | Campo e botão de confirmar | Lançar pedido |
|---|---|---|---|---|
| 360x640 | fechado | 154 a 461 | 407 a 453, inteiros | 568 a 620 |
| 360x640 | aberto (sobram 360) | 120 a 273 | 219 a 265, inteiros | 288 a 340 |
| 390x844 | fechado | 178 a 665 | 611 a 657, inteiros | 772 a 824 |
| 390x844 | aberto (sobram 508) | 138 a 421 | 367 a 413, inteiros | 436 a 488 |
| 412x915 | fechado | 187 a 736 | 682 a 728, inteiros | 843 a 895 |
| 412x915 | aberto (sobram 585) | 147 a 498 | 444 a 490, inteiros | 513 a 565 |

- **Alvos**, iguais nas três: "Obs." 66x44, xis 44x44, confirmar 44x44, campo de 238 a 290 por 44, letra de 16 px. Nenhum alvo da linha por cima de outro. Em 360x640 continuam aparecendo três itens inteiros.
- **Sem confirmar**: escrito "alergia a gergelim" e tocado direto em Lançar pedido, chegou à comanda, nas três. Recarregada a página com "sem glúten" no campo, voltou como etiqueta.
- **A frase do pedido da mesa**: em 360x640 a barra do carrinho fica de 540 a 584 com qualquer observação. Sem o limite de altura, com 120 letras descia para 575 a 619, embaixo das abas, e com duas de 120 saía da tela (680). A frase continua ao escrever e sai ao confirmar com a tecla.
- **Frente de Caixa**, em 1366x657 e 960x657, antes e agora: escrito "alergia a limão" e tocado em Lançar pedido, antes ia só o "sem gelo" que já estava confirmado, e agora vão os dois. Escrito "sem gelo" e finalizado pela F9, antes ia sem nada. Com o campo aberto num item, o mais
  do item de baixo continua contando, com a lista parada (0 px).
- Conferido por imagem nos temas escuro e claro, com duas etiquetas de 120 letras, uma delas sem espaço nenhum.

**A lista "Pedidos em espera" (ajuste 1)**, com três comandas: na 7, "1× Chope artesanal da casa “sem gelo”, 2× Chope artesanal da casa"; na 8, três itens, com "alergia a limão" no terceiro; na 9, um hambúrguer com uma observação de 120 letras e uma Coca.

| Tela | Largura do texto | Linhas de texto, antes | Linhas de texto, agora | Lista | Enviar todos |
|---|---|---|---|---|---|
| 360x640 | 152 px | 1, 1 e 1, cortadas | 4, 4 e 8, inteiras | 230 a 569, rola 158 px | 582 a 626, à vista |
| 390x844 | 182 px | 1, 1 e 1, cortadas | 3, 3 e 6, inteiras | 354 a 773, sem rolar | 786 a 830, à vista |
| 412x915 | 204 px | 1, 1 e 1, cortadas | 3, 3 e 6, inteiras | 425 a 844, sem rolar | 857 a 901, à vista |

Antes, a observação da 8 e a da 9 não apareciam em nenhuma das três larguras, e a da 7 só em 412, como "se". Em 360 o terceiro cartão aparece pela metade, o que mostra que há mais para baixo. Tocado o Enviar todos, as três comandas receberam cada item com a observação dele.

**O carrinho da Frente de Caixa que sai da tela (ajuste 1)**, com "alergia a limão" escrito no Chope e sem confirmar: o caixa fecha e abre em 1180x820, e a janela passa de 1180x820 para 744x1133. Antes, nas duas, a etiqueta não existia e o Lançar pedido gravava o Chope
sem nada. Agora ela está no item, na volta do caixa e na aba Carrinho, e vai para a comanda.

## 8. Segurança
Lido o diff com as skills `security-review` e `security-audit` (modo guia, só do que mudou), sem nada a corrigir. O que foi olhado com mais atenção:
- **Observação trocada de item ou de comanda**: o texto mora no item e é mudado pela chave dele, agora única também no carrinho que volta. O mais da linha do cliente não o leva. Onde duas listas se juntam, a observação diferente separa.
- **Texto de uma pessoa aparecendo para outra no mesmo aparelho**: nenhum lugar novo guarda nada. Ele vai na chave do carrinho, por estabelecimento e por pessoa, por até 2 horas, e o campo não deixa o navegador sugerir o que outro escreveu (`autocomplete` desligado).
- **Texto malicioso na cozinha**: as telas o escrevem como texto (React), e o papel do navegador passa por `esc`. O que vira a ordem das letras sai ao entrar.
- **Código de impressora**: o formatador (`escposFormatador.js`) tira só os espaços e as quebras de linha. Quem corta o resto é a Ponte, duas vezes: ao receber (`filaImpressao.js`) e ao montar os bytes (`escpos.js`), e o Kora Printer usa a mesma. Nenhum caminho chega à impressora
  sem passar por ela, então não há pendência. A limpeza na entrada é uma camada a mais, nas duas telas.
- **O texto guardado quando o carrinho sai da tela (ajuste 1)**: fica só na memória da Frente de Caixa, no item dele, como o que é confirmado. Não vai para o aparelho nem para o banco antes do lançamento, e some com o carrinho na troca de comanda, na comanda encerrada em outro
  aparelho e na saída da pessoa.
- Nenhuma chamada de rede, tabela, função do banco ou permissão mudou. Pela API, quem é da equipe já podia gravar qualquer texto na comanda. O registro de atividades não leva a observação.

## 9. Ordem de publicação, por que é intuitivo e resíduos

### Ordem segura
Só tela: sem migration e sem mudança no banco. Pode ir para a `main` quando a rodada fechar. O que o aparelho guarda tem o mesmo formato, então voltar para a versão anterior não quebra nada, e o carrinho com observação escrita já era lido por ela.

### Por que é intuitivo
- **É o que o computador já faz**, com a mesma palavra, o mesmo ícone e as mesmas teclas. Quem usa os dois não aprende nada.
- **O campo abre onde o dedo está**, na linha do item, com o teclado já aberto. O botão verde ao lado é o próximo passo, e a tecla do teclado faz o mesmo.
- **Não há como errar por esquecer de confirmar.**
- **A etiqueta mostra, embaixo do item, o que a cozinha vai ler**, e o xis tira.
- **A frase do pedido da mesa diz o que escrever onde se escreve**, em vez de mandar limpar o carrinho e refazer.

### Resíduos
1. **(Fechado pela rodada 349)** **O segundo toque no mesmo produto leva a observação do primeiro, nas duas telas.** Escrito "sem gelo" num Chope, tocar em Chope de novo faz dois "sem gelo", e não há como pôr um com e um sem no mesmo pedido. É como o computador sempre foi, e o pedido foi não mudar as duas telas
   por conta própria. **Recomendação**: o toque no cardápio cria uma linha sem observação quando a que existe tem, e o mais da linha continua somando nela, como já é na do pedido da mesa. A regra é uma só (`acrescentar`), e a decisão é do dono.
2. **(Fechado pela rodada 350, `specs/montar-de-novo-com-observacao.md`)** **O item que precisa ser montado de novo perde a observação** (a escolha acabou): ela sai com ele, à vista, e a pessoa escreve outra vez. O manual diz. Levar a observação para o item novo, ou dizê-la no aviso, vale uma rodada curta.
3. **(Fechado pela rodada 349)** **Tirar a observação do cliente na linha dele não avisa**, no celular e na Frente de Caixa. É um toque, ao lado do texto. Vale perguntar antes, ou avisar depois, nas duas telas.
4. **O ramo da frase sem campo de observação ficou sem uso** em `avisoDoQueFicou`: as duas telas passam `escreveObs`. Dá para tirar o parâmetro.
5. **Uma palavra comprida demais para a largura do cartão, sem espaço, sai dele na cozinha do computador** quando o item não abre o Acabou. Já era assim pela Frente de Caixa, e a tela da cozinha é só leitura nesta rodada.
6. **Com a faixa dos pedidos agendados no alto (44 px) e a frase do pedido da mesa na tela, em 360x640 a barra do carrinho deve descer para baixo das abas.** É conta, não foi medido. Vem da rodada 340, sai com o Entendi, e só vale para quem
   recebe os pedidos do delivery no celular.
7. **O teclado do iPhone não foi conferido.** O Safari não segue o `interactive-widget`: ali o teclado sobe por cima da página, a janela não muda de tamanho, e nem o rodapé que encolhe nem a lista que desce de novo entram em ação. O Safari sobe sozinho até o campo que
   ganhou o foco, então o campo e o botão de confirmar devem ficar à vista, mas o Lançar pedido deve ficar atrás do teclado até ele fechar. O texto não se perde em nenhum dos casos. Isto é o que se sabe do Safari, e não uma medida: vale abrir o carrinho num iPhone com seis
   itens e escrever no último. Se for preciso cobrir, o caminho é ouvir também o `resize` do `window.visualViewport`.
8. **A Frente de Caixa grava a observação pela posição da linha** (`handleChangeObs`, em `usePdv.js`), como sempre fez. No toque isso não erra, porque a tela e o carrinho são o mesmo desenho. Na saída do carrinho da tela, erraria se a lista perdesse uma linha no mesmo desenho em
   que ele sai: o pedido da mesa lançado por outro aparelho e o caixa fechado por um terceiro com milésimos de diferença, e o campo aberto num item de baixo. Não consegui provocar pela tela, e a comanda que é encerrada junto está coberta pelo critério 26. **Recomendação**:
   gravar pela chave do item (`_key`), como o celular. O arquivo é da rodada 348 enquanto ela corre.

## 10. Para o integrador
Em `docs/03_REGRAS_DE_NEGOCIO/PDV.md`:

> - **A observação do item é escrita do mesmo jeito nas duas telas** (decisão do dono de 2026-12-30, rodada 343): "Obs." na linha do carrinho, na Frente de Caixa e no celular do garçom, com até 120 letras, mais de uma por item. O que está escrito vale mesmo
>   sem confirmar enquanto o pedido existir: no Lançar pedido, no Finalizar comanda, no Lançar e sair, na espera, ao fechar o carrinho do celular, no caixa que fecha e abre em outro aparelho, no tablet que vira e, só no celular, na página que recarrega. Na Frente de
>   Caixa o carrinho não fica guardado: recarregada a página, o pedido por lançar some inteiro, com a observação.
> - **Onde duas listas se juntam sozinhas, a observação ou o preço diferente é outra linha**: a transferência entre comandas, a espera da mesma comanda e o carrinho que volta do aparelho. A lista "Pedidos em espera" diz a observação inteira ao lado de cada item. No carrinho, tocar no produto de novo soma na linha da pessoa, com a observação dela.
> - **No pedido da mesa**, quando o item do cliente sai e fica um parecido da pessoa sem a observação dele, a frase diz o que escrever em Obs., no celular e na Frente de Caixa, e sai quando a observação é escrita.

O segundo item completa "O que a pessoa soma vai em outra linha". Também: as notas de atualização, com o garçom que escreve a observação no celular e a Frente de Caixa que não perde mais o texto não confirmado.

## 11. Resultado da verificação (2026-12-30)
24 de 24 critérios em sim.

- **66 testes novos**, em 14 arquivos, e um dos de antes deu lugar a um deles. Os que mudaram estão na seção 4.
- **Vistos falhando antes**, contra o código da `main`: 62 dos novos e 9 dos de antes que mudaram. Dos 62, 19 porque o arquivo da regra ou do componente não existia; os 2 da fila passariam sem isso, e ficam como guarda do caminho. Os outros falham pelo defeito: não há botão "Obs.", o texto some nas quatro saídas da
  Frente de Caixa, duas esperas viram uma linha, duas linhas voltam com a mesma chave. Os 4 que já passavam ficam como guarda.
- **27 mutações** do código novo, uma por vez, com o código restaurado e conferido: todas pegas.
- `npm run lint` sem erro e sem aviso; `npm test` com 919 arquivos e 15825 testes, verde; `npm run build` limpo. Sem migration, sem banco e sem cenário.

## 12. Ajuste 1 da revisão (2026-12-30)
O revisor independente pediu quatro pontos. Os quatro foram confirmados no código e no Chrome antes de mexer, e nenhum foi recusado. O do iPhone foi registrado, e não corrigido.

1. **O texto ainda se perdia na Frente de Caixa em dois caminhos (importante).** Confirmado: o caixa que fecha em outro aparelho e o tablet que vira para em pé tiram o carrinho da tela com o foco no campo, e o rascunho morava só nele. Agora o `CartPanel` guarda o que está
   escrito ao sair da tela, no item dele, pela mesma função do campo que perde o foco. Critérios 25 e 26.
   - A outra saída era o texto morar no item, como no celular. Pediria mexer em `usePdv.js`, que a rodada 348 está mudando, e o efeito é o mesmo para quem usa. O que ela resolveria a mais está no resíduo 8.
   - O texto volta como etiqueta, e não no campo aberto, como no celular quando a página recarrega: quem vira o tablet cai na aba Produtos, e um campo aberto numa aba que não se vê seria outra coisa a descobrir.
   - A frase das quatro saídas da seção 3 e o "em qualquer saída" da seção 10 foram corrigidos.
2. **A lista "Pedidos em espera" cortava a observação (importante).** Confirmado: em 360x640 a de um "sem gelo" já não aparecia. O texto agora quebra em linhas. O manual já dizia que ela fica ao lado do nome, e passou a ser verdade. Critérios 27 e 28.
   - Um item por linha, com a observação embaixo, foi considerado: o pedido comum, de três itens simples, ficaria com três linhas em vez de duas, e a lista de várias comandas rolaria à toa.
   - Vale para o sabor também: "Refrigerante (Coca)" era cortado do mesmo jeito desde a rodada 195.
3. **Duas linhas iguais quando o preço muda entre duas esperas (menor).** Corrigido só no texto da lista, como sugerido. O que vai para a comanda não muda. Critério 29.
4. **O teclado do iPhone (menor).** O critério 4, a seção 3 e a seção 7 dizem agora que a medida vale para o Android, e o iPhone é o resíduo 7. Não foi posto o `visualViewport` porque não há como conferir aqui se ele ajuda.

### Resultado da verificação
29 de 29 critérios em sim, o 4 só para o Android.

- **10 testes novos**: 4 da Frente de Caixa, 3 da regra das esperas, 1 do celular e 2 do CSS da lista.
- **Vistos falhando antes**: 8 dos 10, contra o código do commit anterior. Os da Frente de Caixa porque a etiqueta não existia ou a gravação ia sem a observação; o do celular porque a lista dizia "1× Chope, 1× Chope"; o do CSS porque o texto tinha o corte; os 3 da regra porque a função não
  existia. Os 2 que já passavam ficam como guarda: a comanda encerrada em outro aparelho, e a lista que rola com o Enviar todos à vista.
- **10 mutações** do código novo, uma por vez, com o código restaurado e conferido: todas pegas, uma delas por laço sem fim (guardar a cada desenho, e não na saída).
- `npm run lint` sem erro e sem aviso; `npm test` com 920 arquivos e 15835 testes, verde; `npm run build` limpo. Sem migration, sem banco e sem cenário.

## 13. Integração (2026-12-30)
A revisão do ajuste 1 aprovou com um menor, e a revisão de segurança achou dois pontos. Os dois foram corrigidos aqui, com teste visto falhando antes.

1. **A observação escrita durante o "Salvando..." sumia calada na Frente de Caixa** (média, três revisores, o mesmo ponto). Era antigo, e mais largo que a observação: um produto tocado nesse meio tempo, e a quantidade mudada, também sumiam. O que ia para a comanda já estava
   montado no toque, e o carrinho é esvaziado quando a gravação volta. Agora, enquanto grava, o "Obs.", o campo, o xis, o mais, o menos e a lixeira da linha nova esperam (`travado` nos dois componentes, `salvando` no `CartPanel`), e o produto tocado avisa "O pedido está sendo
   lançado. Espere terminar para pôr mais itens." (`handleAddProduct`, em `usePdv.js`). Se a gravação falha, o carrinho volta como estava. O celular já não tinha o problema. Prova: "enquanto o pedido é gravado, o carrinho não aceita mudança" (caixa).
2. **O texto da observação podia ir para o relatório de erros** (baixa, dois revisores). O Sentry guarda o rótulo do botão tocado, e o do xis é "Tirar observação" com o texto. O `scrubLGPD` agora tira o rótulo, o nome, o título e o texto alternativo de toda migalha de toque e de
   tecla, em qualquer tela; ficam a marca, a classe e o tipo. Prova: "tira do toque e da tecla o rótulo do botão..." e "a migalha de verdade..." (`observabilidade.test.js`).
