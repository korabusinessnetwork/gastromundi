# Rodada 292: Pedir de novo com o preço de hoje, e textos que dizem a verdade

## 1. Escopo
Três defeitos confirmados pelo QA de 24/12/2026 (espelho local de produção, main 27e7b794), na vitrine
(cardápio online) e na configuração do delivery. O que muda:

- **g8, Pedir de novo lê o cardápio antes de montar a sacola.** Em Meus pedidos, cada toque que monta a
  sacola (o botão **Pedir de novo** com a sacola vazia, o mesmo botão com a sacola cheia, que abre a pergunta,
  e as respostas **Juntar com a sacola** e **Trocar por este pedido**) lê o cardápio no banco
  (`carregarCardapio`, a mesma RPC `cardapio_publico`) e só então refaz o pedido. Enquanto lê, o botão tocado
  diz "Conferindo os preços de hoje…", fica desligado e marcado como ocupado (`aria-busy`); na pergunta, os
  outros dois botões e o Voltar esperam também. A leitura entra na página (`setCardapio`), porque é o cardápio
  da página que dá o preço da sacola (`revisarSacola`): assim o aviso "Pedido refeito com os preços de hoje"
  aparece ao lado do preço de agora, e não do de até 2 minutos atrás.
- **Sem a leitura, a sacola não muda.** Sem internet (o aparelho diz que está desconectado), a frase é "Você
  está sem internet, e a sacola não mudou. Quando a conexão voltar, toque de novo."; com outro erro (servidor,
  rede que o aparelho não percebeu, resposta vazia, exceção), "Não conseguimos conferir os preços de hoje, e a
  sacola não mudou. Tente de novo em instantes.". A frase aparece embaixo do botão (ou dentro da pergunta),
  como alerta, e o próximo toque tenta de novo.
- **A loja fechou desde que a página abriu.** Se a leitura diz que a loja está fechada ou sem receber pedidos
  online, nada entra na sacola e o botão trava com o motivo de sempre (o da rodada 232).
- **Fechar Meus pedidos no meio da leitura desiste do toque:** a resposta que chega depois não abre a sacola.
- **g10, o texto da opção de desabilitar diz o que acontece.** Em Configurações, Delivery, a opção
  "Desabilitar no cadastro tira do cardápio online" tinha, desligada, o texto "as duas listas são
  independentes. Tirar do delivery não tira do balcão, e tirar do balcão não tira do delivery.". Não é verdade:
  o cardápio online só mostra produto à venda no PDV. Os dois textos (ligado e desligado) e os dois recados de
  depois do toque passam a dizer o que acontece. O comportamento não muda.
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
  desligada ele ainda sugere que desabilitar não tira do site; o texto embaixo agora corrige isso. Renomear a
  opção, ou rever se ela ainda faz sentido, é decisão de produto do dono (seção de resíduos).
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
      Delivery; reabilitar liga a chave de novo e o produto volta ao cardápio online;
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
  2. **A leitura entra na página** e usa o mesmo número de leitura das releituras de segundo plano: a releitura
     que começou antes e chega depois não passa por cima. A do toque sempre grava o que leu, para a sacola e a
     página contarem o mesmo preço.
  3. **Duas frases para a falha.** `navigator.onLine === false` só é dito quando o aparelho sabe que está sem
     rede; o resto é "Não conseguimos conferir os preços de hoje", porque com rede a culpa é nossa. As duas
     dizem que a sacola não mudou, porque quem tem itens na sacola precisa saber que nada foi apagado.
  4. **g10 muda só os textos**, como pedido: os dois estados e os dois recados de depois do toque (o recado
     "As duas listas voltaram a ser independentes" repetia o mesmo erro). Título e `aria-label` ficam, porque o
     QA e o painel acham a opção por eles e renomear é decisão de produto.
  5. A falha não aparece por cima do motivo da loja fechada: com o botão travado, só o motivo.

## 4. Arquivos afetados
- `src/pages/delivery/PedirDeNovo.jsx` (a prop `cardapio` deu lugar a `lerCardapio`; o estado `lendo` com o
  toque que espera; a frase da falha; a guarda de montado; o rótulo "Conferindo os preços de hoje…")
- `src/pages/delivery/PedirDeNovo.css` (`.pedir-de-novo__falha`)
- `src/pages/delivery/CardapioPage.jsx` (`motivoParaNaoPedir`, que antes era conta solta no corpo, e
  `lerCardapioParaPedirDeNovo`, passada a Meus pedidos)
- `src/pages/delivery/MeusPedidos.jsx` (só o comentário do formato de `pedirDeNovo`)
- `src/pages/delivery/CheckoutEntrega.jsx` (a vírgula)
- `src/features/configuracoes/desktop/DeliveryTab.jsx` (os dois textos, os dois recados e o comentário)
- `docs/03_REGRAS_DE_NEGOCIO/DELIVERY.md` (no Pedir de novo, o item dos preços de hoje; e a seção nova
  "Desabilitar no cadastro e o cardápio online", logo depois, que não existia)
- Testes: `src/pages/delivery/CardapioPage.pedirDeNovo.test.jsx` (7 novos e o clique que lê dentro do `act`),
  `src/pages/delivery/PedirDeNovo.test.jsx` (8 novos, e os antigos passando o cardápio pela leitura),
  `src/features/configuracoes/desktop/DeliveryTab.test.jsx` (3 novos),
  `src/pages/delivery/CheckoutEntrega.test.jsx` (a frase inteira conferida nos dois testes de "sem área"),
  `src/pages/delivery/MeusPedidos.test.jsx` (a prop nova no dublê)

## 5. Critérios de aceite
1. Com o preço mudado no banco depois que a página abriu, tocar em Pedir de novo lê o cardápio uma vez e a
   sacola sai com o preço de agora, com o aviso "Pedido refeito com os preços de hoje" e sem o selo "Preço
   atualizado pelo estabelecimento". Prova: `CardapioPage.pedirDeNovo.test.jsx`, "o preço mudou depois que a
   página abriu: a sacola sai com o preço de agora, sem esperar a releitura" (R$ 86,00 e não R$ 80,00; uma
   leitura a mais que a da abertura).
2. Enquanto lê, o botão diz "Conferindo os preços de hoje…", fica desligado, o nome acessível diz de qual
   pedido, e a sacola só abre com a resposta. Prova: "enquanto lê, o botão diz que está conferindo, não aceita
   outro toque e a sacola espera"; `PedirDeNovo.test.jsx`, "enquanto lê, o toque tocado diz que está
   conferindo e os outros esperam" (com `aria-busy` e o Voltar desligado).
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
   leitura diz que a loja não aceita pedido agora: nada vai para a sacola".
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
11. Com a opção ligada: o texto diz que a chave do Delivery desliga junto e liga de novo ao reabilitar. Prova:
    "ligada: diz que a chave do Delivery desliga junto e liga de novo ao reabilitar".
12. O recado de depois do toque diz o que muda, nos dois sentidos, sem "independentes", e a opção continua
    gravando só a própria chave. Prova: "o recado de depois do toque também diz o que muda, nos dois sentidos";
    os testes de C11 do mesmo arquivo, verdes.
13. A frase de loja sem área de entrega sai sem espaço antes da vírgula, e a da loja sem retirada continua
    certa. Prova: `CheckoutEntrega.test.jsx`, "loja sem área de entrega cadastrada: diz isso, e oferece a
    retirada" e "sem retirada disponível, 'sem área' explica e manda falar com a loja" (a frase inteira).
14. Sem travessão e sem emoji nos textos novos. Prova: `travessaoGuard.test.js` e `emojiGuard.test.js` na
    suíte.

## 6. Edge cases
- **Toque duplo:** o botão fica desligado depois do primeiro toque, até a leitura voltar.
- **Dois pedidos tocados quase juntos** (o de cima e o de baixo, antes de a primeira leitura voltar): a
  primeira resposta abre a sacola e fecha Meus pedidos, e a segunda é descartada pela guarda de montado. Só se
  as duas respostas chegarem no mesmo instante, antes de a tela trocar, as duas entram juntas (resíduo, muito
  improvável: são duas respostas de rede separadas).
- **Leitura de segundo plano em andamento no toque:** a do toque ganha número novo; a anterior, se chegar
  depois, não passa por cima. Uma releitura que comece depois do toque e chegue depois grava o que leu, que é
  ainda mais novo.
- **A leitura do toque falha e havia uma releitura de segundo plano em andamento:** a de segundo plano é
  descartada; a página segue com o cardápio que tinha até a próxima releitura (2 minutos, ou a aba voltar).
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
mesmo com Meus pedidos fechado), os 8 novos de `PedirDeNovo.test.jsx` (o componente não lia), os 3 de
`DeliveryTab.test.jsx` (recebido o texto "as duas listas são independentes") e a frase de "sem área"
(recebido "de entrega , por enquanto"). No meio do build, os testes antigos do Pedir de novo passaram a falhar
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

## Resíduos e pendências (registrados, fora deste item)
- **Painel do Delivery** (resto do g10): marcar o card do produto desabilitado no PDV (e do que acabou) como
  fora do cardápio online e tirá-los do contador "itens no cardápio online"
  (`src/features/delivery/desktop/DeliveryView.jsx:156-162` e `:268`, `CardProduto.jsx:33-38`). Território de
  outra rodada.
- **Manual do delivery** (`src/features/manuais/conteudo/delivery.js:79`): repete a premissa antiga da opção.
  Sugestão: "Com a opção ligada, desabilitar no cadastro desliga também a chave do produto no Delivery, e
  reabilitar liga de novo. Desabilitar no cadastro sempre tira do cardápio online."
- **Nome da opção** (decisão do dono): o título "Desabilitar no cadastro tira do cardápio online" é verdade nos
  dois estados, então não diz o que a chave muda. Sugestão: "Desabilitar no cadastro desliga também a chave do
  Delivery", ou rever se a opção ainda faz sentido, já que para o cliente o efeito é o mesmo nos dois estados
  (só muda a volta do produto que estava com a chave desligada antes de ser desabilitado).
- A releitura no toque é uma ida a mais ao banco por toque. Se um dia o volume pesar, dá para reaproveitar a
  leitura do primeiro toque na resposta quando ela vier em poucos segundos.
