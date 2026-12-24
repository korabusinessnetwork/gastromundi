# Rodada 292: Pedir de novo com o preço de hoje, e textos que dizem a verdade

## 1. Escopo
Três defeitos confirmados pelo QA de 24/12/2026 (espelho local de produção, main 27e7b794), na vitrine
(cardápio online) e na configuração do delivery. O que muda:

- **g8, Pedir de novo lê o cardápio antes de montar a sacola.** Em Meus pedidos, cada toque que monta a
  sacola (o botão **Pedir de novo** com a sacola vazia, o mesmo botão com a sacola cheia, que abre a pergunta,
  e as respostas **Juntar com a sacola** e **Trocar por este pedido**) lê o cardápio no banco
  (`carregarCardapio`, a mesma RPC `cardapio_publico`) e só então refaz o pedido. Enquanto lê, o botão tocado
  diz "Conferindo os preços de hoje…" e fica marcado como indisponível (`aria-disabled`) e ocupado
  (`aria-busy`), sem ser desligado, para não perder o foco (ajuste da revisão); na pergunta, os outros dois
  botões e o Voltar esperam também, com cara de quem espera. Enquanto um pedido lê, o Pedir de novo dos
  outros pedidos da lista espera (ajuste da revisão). A leitura entra na página (`setCardapio`), porque é o
  cardápio da página que dá o preço da sacola (`revisarSacola`): assim o aviso "Pedido refeito com os preços
  de hoje" aparece ao lado do preço de agora, e não do de até 2 minutos atrás.
- **Sem a leitura, a sacola não muda.** Sem internet (o aparelho diz que está desconectado), a frase é "Você
  está sem internet, e a sacola não mudou. Quando a conexão voltar, toque de novo."; com outro erro (servidor,
  rede que o aparelho não percebeu, resposta vazia, exceção), "Não conseguimos conferir os preços de hoje, e a
  sacola não mudou. Tente de novo em instantes.". A frase aparece embaixo do botão (ou dentro da pergunta),
  como alerta, e o próximo toque tenta de novo.
- **A loja fechou desde que a página abriu.** Se a leitura diz que a loja está fechada ou sem receber pedidos
  online, nada entra na sacola e o botão trava com o motivo de sempre (o da rodada 232). O motivo é
  anunciado como alerta e recebe o foco, que o botão travado não pode guardar (ajuste da revisão, A-1).
- **Fechar Meus pedidos no meio da leitura desiste do toque:** a resposta que chega depois não abre a sacola.
- **g10, o texto da opção de desabilitar diz o que acontece.** Em Configurações, Delivery, a opção
  "Desabilitar no cadastro tira do cardápio online" tinha, desligada, o texto "as duas listas são
  independentes. Tirar do delivery não tira do balcão, e tirar do balcão não tira do delivery.". Não é verdade:
  o cardápio online só mostra produto à venda no PDV. Os dois textos (ligado e desligado) e os dois recados de
  depois do toque passam a dizer o que acontece, e o texto de cada estado passa a descrever a chave para o
  leitor de tela (ajuste da revisão). O comportamento não muda.
- **g26, a vírgula.** A frase de loja sem área de entrega cadastrada, com retirada, saía "...as áreas de
  entrega , por enquanto dá para retirar no local.". Sai sem o espaço.

## 2. Fora de escopo
- **O painel do Delivery** (contador "itens no cardápio online" que conta produto desabilitado no PDV e
  produto que acabou, e a chave do card sem aviso de que o produto está fora do site). Também é do g10 no QA,
  mas mora em `src/features/delivery/desktop/` (DeliveryView.jsx e CardProduto.jsx), território de outra
  rodada em paralelo. Fica como pendência.
- **O texto do manual** (`src/features/manuais/conteudo/delivery.js`, linha 79), que repete a premissa antiga
  ("para o produto desabilitado no cadastro sair também do delivery"). Fora do território desta rodada.
- **O nome da opção** ("Desabilitar no cadastro tira do cardápio online", título e `aria-label`). Com a opção
  desligada ele ainda sugere que desabilitar não tira do site; o texto embaixo agora corrige isso, e desde o
  ajuste da revisão é também a descrição da chave (`aria-describedby`), então quem usa leitor de tela ouve os
  dois. Renomear a opção, ou rever se ela ainda faz sentido, é decisão de produto do dono (seção de resíduos);
  o ajuste manteve o título por decisão do dono.
- **O comportamento do espelho** (o gatilho `products_espelha_delivery`), `cardapio_publico` e
  `criar_pedido_delivery`: nada muda no banco. Sem migration.
- **A releitura de 2 minutos da vitrine** e a de quando a aba volta a aparecer continuam como estão; esta
  rodada só acrescenta a leitura no toque do Pedir de novo.
- **As regras puras do Pedir de novo** (`src/features/delivery/regras/pedirDeNovo.js`) não mudam: o que muda
  é qual cardápio elas recebem.
- Notas de atualização, backlog e histórico do loop ficam com a integração.

## 3. Origem e decisões que este item honra
- Rodada 292. Itens g8, g10 e g26 do QA de 24/12/2026
  (`/tmp/claude-0/s/870365890291/scratchpad/qa/frentes/vitrine.md`), cada um reproduzido por um verificador
  independente. Causas conferidas no código antes de mudar:
  - **g8:** `PedirDeNovo.jsx:47` chamava `refazerPedido(pedido, cardapio)` com o cardápio em memória da página
    (`CardapioPage.jsx:115`), relido só a cada 2 minutos ou quando a aba volta a aparecer
    (`useRepetirEnquantoVisivel`). Abrir Meus pedidos ou tocar em Pedir de novo não relia. E não bastava reler
    só no PedirDeNovo: a sacola mostra o preço pelo cardápio da página (`revisarSacola`, `carrinho.js:654`),
    então montar com o cardápio novo e deixar a página com o velho daria o selo "Preço atualizado pelo
    estabelecimento" com o preço velho. Por isso a leitura entra na página.
  - **g10:** conferido em `supabase/migrations/20270307_combo_no_delivery.sql` (a versão de
    `cardapio_publico` em vigor exige `p.active` além de `pd.disponivel`), em
    `20270302_produto_acabou.sql` (`criar_pedido_delivery` recusa `NOT v_prod.active`) e em
    `20261213_desabilitar_produto_espelho.sql` (o gatilho só existe para virar `produto_delivery.disponivel`
    quando `products.active` vira, e só com `espelhar_desabilitado` ligado; reabilitar liga a chave mesmo que
    ela estivesse desligada antes; só mexe em produto que já está no Delivery). O que acontece de fato:
    - opção **ligada**: desabilitar no cadastro tira do cardápio online e desliga a chave do produto no
      Delivery; reabilitar liga a chave, mesmo que ela estivesse desligada antes de desabilitar, e o produto
      volta ao cardápio online;
    - opção **desligada**: desabilitar no cadastro tira do cardápio online do mesmo jeito; a chave do Delivery
      fica como estava; ao reabilitar, o produto volta ao cardápio online se a chave estiver ligada;
    - nos dois casos, tirar do delivery nunca tira do balcão (o espelho só anda do PDV para o delivery).
  - **g26:** `CheckoutEntrega.jsx:592-595`: o texto fixo termina na quebra de linha (o JSX corta o espaço) e a
    expressão começava com `" , por enquanto..."`.
- Regras do projeto: Princípio nº 1 (estado de carregando, erro e sucesso sempre visível e humano), sem
  travessão e sem emoji na tela, TDD com o teste falhando antes pelo motivo certo, multi-estabelecimento (a
  leitura é a mesma RPC pública por slug, nada novo sai do banco), organização por domínio (a tela continua sem
  falar com o Supabase: a leitura passa por `carregarCardapio`, de `src/features/delivery`).
- **Decisões tomadas nesta rodada:**
  1. **Lê em todo toque que monta a sacola, inclusive no primeiro toque com a sacola cheia** (que só abre a
     pergunta). Com a sacola cheia são duas leituras: a primeira decide entre perguntar e "Nada deste pedido
     está disponível hoje" com o cardápio de agora, e a segunda monta com o preço do instante da resposta (a
     pergunta pode ficar aberta por minutos). Uma ida a mais ao banco por um toque raro custa menos que um
     "Nada disponível" falso ou um preço de minutos atrás.
  2. **A leitura entra na página** e usa a mesma numeração das releituras de segundo plano: cada leitura ganha
     um número na saída, e o cardápio que chega só entra se nenhuma leitura que saiu depois já entrou. Falha
     não anula as outras leituras no ar. Se uma releitura que saiu depois do toque já entrou, o toque monta com
     ela, para a sacola e a página contarem o mesmo preço. (Até o ajuste da revisão, a leitura do toque gravava
     sempre o que leu e invalidava as outras mesmo quando falhava.)
  3. **Duas frases para a falha.** `navigator.onLine === false` só é dito quando o aparelho sabe que está sem
     rede; o resto é "Não conseguimos conferir os preços de hoje", porque com rede a culpa é nossa. As duas
     dizem que a sacola não mudou, porque quem tem itens na sacola precisa saber que nada foi apagado.
  4. **g10 muda só os textos**, como pedido: os dois estados e os dois recados de depois do toque (o recado
     "As duas listas voltaram a ser independentes" repetia o mesmo erro). Título e `aria-label` ficam, porque o
     QA e o painel acham a opção por eles e renomear é decisão de produto.
  5. A falha não aparece por cima do motivo da loja fechada: com o botão travado, só o motivo.

## 4. Arquivos afetados
- `src/pages/delivery/PedirDeNovo.jsx` (a prop `cardapio` deu lugar a `lerCardapio`; o estado `lendo` com o
  toque que espera; a frase da falha; a guarda de montado; o rótulo "Conferindo os preços de hoje…"; no
  ajuste, `aria-disabled` no lugar de `disabled` durante a leitura, a prop `outroLendo` e o motivo anunciado
  com o foco depois do toque)
- `src/pages/delivery/PedirDeNovo.css` (`.pedir-de-novo__falha`; no ajuste, a cara de quem espera para
  `aria-disabled` e para o Voltar, e o hover que não acende o que espera)
- `src/pages/delivery/CardapioPage.jsx` (`motivoParaNaoPedir`, que antes era conta solta no corpo, e
  `lerCardapioParaPedirDeNovo`, passada a Meus pedidos; no ajuste, a numeração das leituras em
  `atualizarCardapio`, que a do toque passa a usar)
- `src/pages/delivery/MeusPedidos.jsx` (o comentário do formato de `pedirDeNovo`; no ajuste, um pedido de cada
  vez: quem está lendo e o `outroLendo` de cada botão)
- `src/pages/delivery/CheckoutEntrega.jsx` (a vírgula)
- `src/features/configuracoes/desktop/DeliveryTab.jsx` (os dois textos, os dois recados e o comentário; no
  ajuste, o texto ligado e o `aria-describedby` da chave)
- `docs/03_REGRAS_DE_NEGOCIO/DELIVERY.md` (no Pedir de novo, o item dos preços de hoje; e a seção nova
  "Desabilitar no cadastro e o cardápio online", logo depois, que não existia)
- Testes: `src/pages/delivery/CardapioPage.pedirDeNovo.test.jsx` (7 novos e o clique que lê dentro do `act`;
  3 novos no ajuste e 2 reforçados), `src/pages/delivery/PedirDeNovo.test.jsx` (8 novos, e os antigos passando
  o cardápio pela leitura; no ajuste, 1 trocado, 9 novos e 1 reforçado),
  `src/features/configuracoes/desktop/DeliveryTab.test.jsx` (3 novos; no ajuste, 1 novo e 1 reforçado),
  `src/pages/delivery/CheckoutEntrega.test.jsx` (a frase inteira conferida nos dois testes de "sem área"),
  `src/pages/delivery/MeusPedidos.test.jsx` (a prop nova no dublê)

## 5. Critérios de aceite
1. Com o preço mudado no banco depois que a página abriu, tocar em Pedir de novo lê o cardápio uma vez e a
   sacola sai com o preço de agora, com o aviso "Pedido refeito com os preços de hoje" e sem o selo "Preço
   atualizado pelo estabelecimento". Prova: `CardapioPage.pedirDeNovo.test.jsx`, "o preço mudou depois que a
   página abriu: a sacola sai com o preço de agora, sem esperar a releitura" (R$ 86,00 e não R$ 80,00; uma
   leitura a mais que a da abertura).
2. Enquanto lê, o botão diz "Conferindo os preços de hoje…", fica marcado como indisponível sem ser desligado
   (critério 16), o nome acessível diz de qual pedido, e a sacola só abre com a resposta. Prova: "enquanto lê,
   o botão diz que está conferindo, não aceita outro toque e a sacola espera"; `PedirDeNovo.test.jsx`,
   "enquanto lê, o toque tocado diz que está conferindo e os outros esperam" (com `aria-busy`, e o Juntar e o
   Voltar esperando sem responder ao toque).
3. Sem internet, a tela diz isso, a sacola não muda, e o próximo toque com a conexão de volta monta com o preço
   de agora. Prova: "sem internet: diz isso, não monta a sacola com o preço velho, e tocar de novo com a
   conexão de volta monta"; `PedirDeNovo.test.jsx`, "sem internet, a frase diz isso".
4. Com erro na leitura (com internet), a tela diz que não conseguiu conferir os preços, a sacola não muda e o
   botão continua tocável; uma exceção na leitura dá a mesma frase e não deixa o botão preso. Prova: "erro na
   leitura com internet: diz isso e a sacola continua como estava"; `PedirDeNovo.test.jsx`, "leitura que
   falha: a frase aparece, nada vai para a sacola, e o próximo toque tenta de novo" e "leitura que estoura
   (exceção) também vira a frase, e o botão não fica preso conferindo".
5. Se a leitura diz que a loja fechou, nada entra na sacola e o botão trava com o motivo. Prova: "a loja fechou
   depois que a página abriu: o botão trava com o motivo e nada entra na sacola"; `PedirDeNovo.test.jsx`, "a
   leitura diz que a loja fechou: o motivo é anunciado, recebe o foco, e nada vai para a sacola" (no lugar do
   teste que passava no código antigo; ver o ajuste).
6. Com a sacola cheia, a resposta (Juntar ou Trocar) lê de novo e monta com o preço do instante da resposta.
   Prova: "sacola com itens: a resposta também lê, e juntar usa o preço de agora" (R$ 94,00);
   `PedirDeNovo.test.jsx`, "com a pergunta aberta, a resposta lê de novo".
7. Fechar Meus pedidos durante a leitura não abre a sacola depois. Prova: "fechar Meus pedidos durante a
   leitura não abre a sacola depois"; `PedirDeNovo.test.jsx`, "a lista fechou durante a leitura: a resposta
   que chega depois não mexe na sacola".
8. Cada toque refaz sobre o que a leitura trouxe. Prova: `PedirDeNovo.test.jsx`, "cada toque lê o cardápio, e
   a sacola sai com o que a leitura trouxe".
9. O que o Pedir de novo já fazia continua: juntar e trocar, o que espera conferência, "Nada deste pedido está
   disponível hoje", loja fechada e sem pedidos online, combo, servidor antigo, o envio. Prova: os 20 testes
   que já existiam em `CardapioPage.pedirDeNovo.test.jsx` e os 9 de `PedirDeNovo.test.jsx`, verdes.
10. Configurações, Delivery, com a opção desligada: o texto diz que desabilitar no cadastro tira do cardápio
    online do mesmo jeito, por quê, que só a chave do Delivery fica como estava, e que tirar do delivery nunca
    tira do balcão; não fala mais em listas independentes. Prova: `DeliveryTab.test.jsx`, "desligada: diz que
    desabilitar no cadastro tira do cardápio online do mesmo jeito, e que só a chave do Delivery fica".
11. Com a opção ligada: o texto diz que a chave do Delivery desliga junto e liga ao reabilitar, mesmo que
    estivesse desligada antes. Prova: "ligada: diz que a chave do Delivery desliga junto e liga ao reabilitar,
    mesmo que estivesse desligada antes".
12. O recado de depois do toque diz o que muda, nos dois sentidos, sem "independentes", e a opção continua
    gravando só a própria chave. Prova: "o recado de depois do toque também diz o que muda, nos dois sentidos";
    os testes de C11 do mesmo arquivo, verdes.
13. A frase de loja sem área de entrega sai sem espaço antes da vírgula, e a da loja sem retirada continua
    certa. Prova: `CheckoutEntrega.test.jsx`, "loja sem área de entrega cadastrada: diz isso, e oferece a
    retirada" e "sem retirada disponível, 'sem área' explica e manda falar com a loja" (a frase inteira).
14. Sem travessão e sem emoji nos textos novos. Prova: `travessaoGuard.test.js` e `emojiGuard.test.js` na
    suíte.

Critérios 15 a 22: na seção "Ajuste da revisão".

## 6. Edge cases
- **Toque duplo:** o botão fica marcado como indisponível depois do primeiro toque, até a leitura voltar, e o
  segundo toque para no começo (`if (lendo) return`), sem outra leitura.
- **Dois pedidos tocados quase juntos** (o de cima e o de baixo, antes de a primeira leitura voltar): desde o
  ajuste, o Pedir de novo dos outros pedidos fica desligado enquanto um lê, então o segundo toque não acontece.
  (Antes, o segundo era descartado calado, e as duas respostas chegando juntas punham os dois na sacola.)
- **Leitura de segundo plano em andamento no toque:** a do toque ganha número novo; a anterior, se chegar
  depois, não passa por cima. Uma releitura que comece depois do toque e chegue depois grava o que leu, que é
  ainda mais novo; se ela chegar antes, a do toque não passa por cima dela, e o toque monta com ela.
- **A leitura do toque falha e havia uma releitura de segundo plano em andamento:** desde o ajuste, a de
  segundo plano continua valendo quando chega (antes era descartada, e a loja que fechou ficava com o botão
  tocável por até mais 2 minutos).
- **Itens que já estavam na sacola, ao juntar:** a página passa a ter o cardápio de agora, então o item antigo
  cujo preço mudou ganha o selo "Preço atualizado pelo estabelecimento", com o preço novo. É a verdade.
- **O pedido inteiro saiu do cardápio entre a pergunta e a resposta:** a resposta lê, vê que nada sobrou, diz
  "Nada deste pedido está disponível hoje" e não esvazia a sacola (como na rodada 232).
- **O servidor responde vazio** (slug sem delivery configurado): conta como falha da leitura; a sacola não muda.
- **`navigator.onLine` diz que há rede, mas não há** (wi-fi sem saída): a frase é a do erro ("Não conseguimos
  conferir os preços de hoje..."), que continua verdadeira.
- **Opção ligada e produto que nunca esteve no Delivery:** reabilitar no cadastro não o publica (o gatilho só
  mexe em linha que existe). O texto fala da "chave dele no Delivery", que esse produto não tem.

## 7. Ordem segura de publicação
Sem migration: é só o deploy do app. A leitura usa a RPC `cardapio_publico` que já está no ar, com o mesmo
slug e a mesma permissão de anônimo, e cada toque em Pedir de novo é uma leitura a mais (duas com a sacola
cheia). Página aberta na versão velha continua com o comportamento velho até recarregar; o servidor sempre
cobrou o preço do banco, então nada é cobrado errado em nenhuma das duas.

## Resultado do build (2026-12-24)
14 de 14 critérios em sim. Vistos falhando antes da correção, pelo motivo certo: os 7 novos de
`CardapioPage.pedirDeNovo.test.jsx` (a sacola abria na hora com R$ 80,00, sem ler, mesmo com a loja fechada e
mesmo com Meus pedidos fechado), 7 dos 8 novos de `PedirDeNovo.test.jsx` (o componente não lia), os 3 de
`DeliveryTab.test.jsx` (recebido o texto "as duas listas são independentes") e a frase de "sem área"
(recebido "de entrega , por enquanto"). O oitavo de `PedirDeNovo.test.jsx`, "a leitura diz que a loja não
aceita pedido agora: nada vai para a sacola", passava no código antigo (lá o componente recebia `cardapio`
indefinido, caía em "Nada deste pedido" e não chamava `onRefazer`); este registro dizia 8 de 8 e foi
corrigido na revisão, e o teste foi trocado no ajuste (ver abaixo). No meio do build, os testes antigos do Pedir de novo passaram a falhar
às vezes com a suíte inteira rodando: a sacola agora chega depois de uma leitura, fora do `act` do clique, e
sob carga o teste olhava antes de a tela assentar. O clique que lê passou a rodar dentro de um `act` (o helper
`tocar`), e seis cópias rodando ao mesmo tempo passaram.

Testes novos: 18 (7 na vitrine inteira, 8 no botão, 3 na configuração); a frase de "sem área" conferida
inteira em 2 testes que já existiam. `npm run lint` sem erro; `npm run build` limpo; sem migration, sem
cenário de banco. `npm test`: a máquina estava com carga perto de 35 (outras rodadas rodando ao mesmo tempo),
e as passadas da suíte inteira depois do ajuste do `act` tiveram falhas só por tempo, em arquivos que esta
rodada não toca e diferentes a cada passada (5 estouros de 5 segundos numa; com `--testTimeout=60000`, 11321
de 11322, e o que caiu foi `PDVView.contaPedida.test.jsx`, que passa 3 de 3 sozinho). Cada um desses passa
sozinho. Os 35 arquivos de `src/pages/delivery` e `src/features/configuracoes/desktop`, mais os guardas de
travessão, de emoji e dos rótulos dos manuais, passaram juntos (522 testes) e em todas as passadas.

## Ajuste da revisão (2026-12-24)
Oito pontos: seis menores da revisão adversarial e dois baixos confirmados pela revisão de segurança (A-1 e
A-2). Cada um foi conferido no código de b94e4800 antes de mexer, e todos procedem; o título da opção do
espelho ficou como está, por decisão do dono.

1. **Texto do estado ligado do espelho** (`DeliveryTab.jsx`). Confirmado na 20261213: o gatilho grava
   `disponivel = NEW.active WHERE disponivel IS DISTINCT FROM NEW.active`, então reabilitar liga a chave
   mesmo que o dono a tivesse desligado antes de desabilitar. "A chave liga de novo" dava a entender que ela
   só volta ao que era. Texto novo: "Ao reabilitar, a chave do Delivery liga, mesmo que estivesse desligada
   antes, e o produto volta ao cardápio online." (critério 11, reescrito).
2. **Ajuda ligada à chave** (`DeliveryTab.jsx`). Com a chave desligada, título e estado juntos ainda dizem que
   desabilitar não tira do site, e quem usa leitor de tela ouvia só isso. O texto de ajuda de cada estado
   passa a ser a descrição da chave (`aria-describedby`); título e `aria-label` não mudam (critério 15).
3. **Teste que não nasceu falhando** (`PedirDeNovo.test.jsx`). Confirmado: "a leitura diz que a loja não
   aceita pedido agora" passava no código antigo. O registro do build foi corrigido (7 dos 8), e o teste deu
   lugar a "a leitura diz que a loja fechou: o motivo é anunciado, recebe o foco, e nada vai para a sacola",
   que confere o que o código antigo não fazia: uma leitura só, o motivo como alerta e com o foco, o botão
   travado com o motivo como descrição e nada de "Nada deste pedido" (critério 5, prova trocada, e 20).
4. **Outros Pedir de novo tocáveis durante a leitura** (`MeusPedidos.jsx`, `PedirDeNovo.jsx`). Meus pedidos
   guarda qual pedido está lendo e passa a cada botão `outroLendo`; com ele, o Pedir de novo, o Juntar e o
   Trocar dos outros pedidos ficam desligados e o toque não lê. O estado mora em Meus pedidos, e não na
   página: fechar a lista no meio da leitura já desiste do toque, e reabrir começa sem nada esperando
   (critério 17).
5. **Número da leitura** (`CardapioPage.jsx`). As leituras do cardápio (a de segundo plano, a de depois de uma
   recusa e a do toque) passam pela mesma função, `atualizarCardapio`: cada uma ganha um número na saída, e o
   cardápio que chega só entra se nenhuma que saiu depois já entrou. Falha não mexe em nada, então não anula
   a releitura que ainda está no ar. A função devolve o cardápio mais novo que entrou, e o toque monta com
   ele: se uma releitura que saiu depois do toque chegou antes, a sacola e a página contam o preço dela
   (critérios 18 e 19).
6. **Foco perdido com `disabled`** (`PedirDeNovo.jsx`). Durante a própria leitura, o botão tocado (Pedir de
   novo, Juntar ou Trocar), o outro da pergunta e o Voltar ficam com `aria-disabled="true"`, e não
   `disabled`: o foco fica no botão tocado, e o toque repetido para em `if (lendo) return` (no Voltar, o
   clique confere `lendo`). Na falha, o foco continua no botão e o alerta é lido. `disabled` ficou para o que
   não tem foco em jogo: a loja fechada (que trava antes do toque) e o outro pedido lendo (critério 16).
7. **A-1, loja fechada descoberta no toque** (`PedirDeNovo.jsx`). Quando a leitura do toque diz que a loja não
   aceita pedido, o motivo que a página passa a mostrar nasce de novo como `role="alert"` (a `key` troca o
   elemento, para o leitor de tela o dizer) e recebe o foco (`tabIndex=-1`), no botão e na pergunta. O
   anúncio é só do toque: quando a loja reabre, o estado volta, e um fechamento seguinte sem toque aparece
   calado e não puxa o foco (critérios 20 e 21).
8. **A-2, Voltar desligado com cara de ligado** (`PedirDeNovo.css`). O Voltar e os botões, desligados ou com
   `aria-disabled="true"`, ficam com opacidade 0,55 e cursor `not-allowed`, e o hover não acende quem espera.
   A troca de `disabled` por `aria-disabled` precisava da mesma regra, senão o botão que confere ficaria com
   cara de ligado (critério 22). O Voltar continua esperando, e não desistindo da leitura: desistir pediria
   cancelar a resposta que já está no ar, e a espera costuma durar menos de um segundo (no máximo os 20 s do
   `redeTimeout`), agora com cara de espera.

### Critérios novos
15. O texto de ajuda da opção do espelho descreve a chave para o leitor de tela, nos dois estados, sem mudar
    título nem `aria-label`. Prova: `DeliveryTab.test.jsx`, "o texto de ajuda descreve a chave para o leitor
    de tela, nos dois estados" (antes: descrição vazia).
16. Enquanto lê, o botão tocado não é desligado: fica com o foco, marcado com `aria-disabled` e `aria-busy`;
    o toque repetido não lê de novo; na falha, o foco continua nele. Na pergunta, o outro botão e o Voltar
    esperam sem responder ao toque. Prova: `PedirDeNovo.test.jsx`, "enquanto lê, o botão fica com o foco e o
    toque repetido não lê de novo; na falha, o foco continua nele" e "enquanto lê, o toque tocado diz que
    está conferindo e os outros esperam"; `CardapioPage.pedirDeNovo.test.jsx`, "enquanto lê, o botão diz que
    está conferindo, não aceita outro toque e a sacola espera" (antes: o botão estava `disabled`).
17. Um pedido de cada vez: enquanto um lê, o Pedir de novo dos outros fica desligado e não lê, e a sacola
    recebe só o pedido tocado; com a pergunta de outro pedido aberta, Juntar e Trocar esperam e voltam quando
    a leitura termina. Prova: `CardapioPage.pedirDeNovo.test.jsx`, "um pedido de cada vez: enquanto um
    confere os preços, o Pedir de novo dos outros espera" (antes: o P-2 estava ligado);
    `PedirDeNovo.test.jsx`, "outro pedido da lista está conferindo os preços: este botão espera e não lê" e
    "com a pergunta aberta, Juntar e Trocar esperam também, e voltam quando a outra leitura termina".
18. A leitura do toque que falha não anula a releitura que está no ar: quando ela chega dizendo que a loja
    fechou, o botão trava com o motivo e o cabeçalho diz "Fechado no momento". Prova:
    `CardapioPage.pedirDeNovo.test.jsx`, "a leitura do toque falha com uma releitura no ar: a releitura ainda
    vale, e a loja que fechou trava o botão" (antes: o botão continuava ligado).
19. A leitura do toque que chega depois de uma releitura mais nova não passa por cima dela, e o toque monta
    com a mais nova: a sacola sai com R$ 92,00, sem o selo "Preço atualizado pelo estabelecimento". Prova:
    `CardapioPage.pedirDeNovo.test.jsx`, "uma releitura que começou depois do toque e chegou antes vale: a
    sacola e a página ficam com o preço dela" (antes: R$ 86,00, o preço da leitura mais velha).
20. A loja fechada descoberta pelo toque é anunciada (`role="alert"`) e o motivo recebe o foco, no botão e na
    pergunta; nada entra na sacola. Prova: `PedirDeNovo.test.jsx`, "a leitura diz que a loja fechou: o motivo
    é anunciado, recebe o foco, e nada vai para a sacola" e "com a pergunta aberta, Juntar descobre que a
    loja fechou: o foco vai para o motivo, e não para o body"; `CardapioPage.pedirDeNovo.test.jsx`, "a loja
    fechou depois que a página abriu: o botão trava com o motivo e nada entra na sacola" (antes: nenhum
    alerta).
21. Depois que a loja reabre, um fechamento sem toque mostra o motivo calado, sem puxar o foco. Prova:
    `PedirDeNovo.test.jsx`, "a loja reabre e depois fecha sem toque: o motivo volta calado e não puxa o foco".
22. Botão desligado ou esperando (`disabled` ou `aria-disabled="true"`), inclusive o Voltar, fica apagado e
    sem a mãozinha, e o hover não o acende. Prova: `PedirDeNovo.test.jsx`, "o que espera tem cara de quem
    espera" (3 testes que leem `PedirDeNovo.css`, porque o jsdom não aplica CSS; antes: sem regra para o
    Voltar nem para `aria-disabled`).

### Resultado do ajuste
22 de 22 critérios em sim (os 14 do build, com o 5 e o 11 revistos, e os 8 novos). Testes novos: 13 (9 no
botão, 3 na vitrine inteira, 1 na configuração), um deles no lugar do que não nascia falhando; reforçados: 4
(os dois "enquanto lê", "a loja fechou depois que a página abriu" e o texto ligado). Rodados contra o código
de b94e4800 com os arquivos de teste finais, os 17 falham pelo motivo certo: botão `disabled` em vez de
`aria-disabled`, nenhum alerta com o motivo, P-2 ligado, botão ligado com a loja fechada, R$ 86,00 em vez de
R$ 92,00, regra de CSS ausente, descrição vazia e "a chave liga de novo". O de reabrir foi escrito depois do
alerta e antes da volta do estado, e falhou ali com o motivo anunciado de novo ("expected <p> to be null").
`npm run lint` sem erro; `npm run build` limpo; sem migration, sem cenário de banco. `npm test`: 11333 de
11334 numa passada com a máquina carregada (carga perto de 17, outras rodadas em paralelo); o que caiu foi
`manuaisRotulosGuard.test.js` por tempo (estouro de 5 segundos, sem falha de conteúdo), e ele passa 3 de 3
sozinho, junto com os guardas de travessão e de emoji. Os 35 arquivos de `src/pages/delivery` e
`src/features/configuracoes/desktop`, mais esses três guardas, passaram juntos (534 testes).

## Resíduos e pendências (registrados, fora deste item)
- **Painel do Delivery** (resto do g10): marcar o card do produto desabilitado no PDV (e do que acabou) como
  fora do cardápio online e tirá-los do contador "itens no cardápio online"
  (`src/features/delivery/desktop/DeliveryView.jsx:156-162` e `:268`, `CardProduto.jsx:33-38`). Território de
  outra rodada.
- **Manual do delivery** (`src/features/manuais/conteudo/delivery.js:79`): repete a premissa antiga da opção.
  Sugestão: "Com a opção ligada, desabilitar no cadastro desliga também a chave do produto no Delivery, e
  reabilitar liga a chave, mesmo que ela estivesse desligada antes. Desabilitar no cadastro sempre tira do
  cardápio online."
- **Nome da opção** (decisão do dono): o título "Desabilitar no cadastro tira do cardápio online" é verdade nos
  dois estados, então não diz o que a chave muda. Sugestão: "Desabilitar no cadastro desliga também a chave do
  Delivery", ou rever se a opção ainda faz sentido, já que para o cliente o efeito é o mesmo nos dois estados
  (só muda a volta do produto que estava com a chave desligada antes de ser desabilitado).
- A releitura no toque é uma ida a mais ao banco por toque. Se um dia o volume pesar, dá para reaproveitar a
  leitura do primeiro toque na resposta quando ela vier em poucos segundos.
- **Do ajuste da revisão, fora dos pontos pedidos:**
  - A loja que fecha por uma releitura de segundo plano, sem toque, com a pergunta Juntar ou Trocar aberta:
    a pergunta some e o foco que estava nela vai para o body (comportamento da rodada 232; o ajuste cuidou só
    do fechamento descoberto pelo toque, que é o caminho que esta rodada criou).
  - O fechamento da loja também não é anunciado pela página: o selo "Fechado no momento" e o aviso da vitrine
    não são região viva, e o painel de Meus pedidos não tem `role="dialog"` (achado de contexto da revisão
    de segurança).
  - A frase da falha da leitura fica guardada até o próximo toque: depois de uma falha, se a loja fecha e
    reabre sem toque, ela volta a aparecer embaixo do botão. Continua verdadeira (a sacola não mudou), só
    velha.
  - As outras duas chaves de Configurações, Delivery ("Abrir e fechar automaticamente" e "Publicar produto
    novo automaticamente") continuam sem `aria-describedby` no texto de ajuda. O título delas não contradiz o
    texto, então ficaram como estavam; ligar as três seria só consistência.
