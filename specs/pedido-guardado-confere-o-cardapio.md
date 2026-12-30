# Rodada 315, o pedido que volta guardado no celular é conferido com o cardápio de agora

## 1. Escopo
Desde as rodadas 281 (`specs/espera-guardada-no-aparelho.md`) e 314 (`specs/carrinho-guardado-no-aparelho.md`), o
pedido em espera e o carrinho do celular do garçom ficam guardados no aparelho por até 2 horas e voltam ao
recarregar. Eles voltavam como estavam: o produto pausado, excluído ou que a cozinha avisou que acabou nesse meio
tempo ia para a cozinha, e o preço velho entrava na comanda (TD102). O que muda:

- **Cada item que volta é conferido com o cardápio de agora**, no carrinho e em cada pedido em espera. Uma função
  pura (`conferirItem`) diz, item a item: continua igual, mudou de preço (de quanto para quanto), não está mais à
  venda (e por quê, com quem avisou quando a cozinha avisou), ou precisa ser montado de novo. Vale para produto
  simples, produto com escolhas e combo. O preço sai da mesma conta de quando o item é montado, e a escolha que
  acabou, foi desligada, saiu do cadastro ou mudou de preço também conta.
- **Preço mudado passa a valer o de agora**, na tela, no total e na comanda. A linha do item no carrinho diz "Mudou de
  preço, era R$ 10,00."; o lançamento e a lista de esperas dizem "Suco mudou de preço: era R$ 10,00, agora é
  R$ 12,00.".
- **O que saiu da venda fica no pedido, marcado, e trava o envio até a pessoa tirar.** No lugar da quantidade vem o
  botão "Tirar do pedido", com o motivo ("Pizza grande acabou. Bea avisou às 19:40.", "Pão não está mais à venda.").
  O "Lançar pedido", o "Criar e Lançar" e o "Deixar em espera" esperam. A espera com algo assim não vai no "Enviar
  todos": fica na lista com o aviso, e as outras vão.
- **O item que precisa ser montado de novo** (uma escolha saiu da venda, ou as escolhas do produto mudaram no
  cadastro) também trava, e a tela diz qual escolha e pede para montar de novo.
- **Tudo isso é linha fixa, e não aviso que some**: na tela principal ("O cardápio mudou: confira o carrinho antes de
  lançar, e a Comanda 7 antes de enviar."), na linha de cada item do carrinho, embaixo da lista, no lançamento e em
  cada pedido em espera. As linhas convivem com as que já existiam (o pedido que pode já estar na comanda, o levado ao
  caixa) e somem quando o motivo acaba.
- **Sem catálogo confiável não se confere nada**, e o pedido não muda nem trava. A conferência roda quando o cardápio
  chegar. Enquanto as escolhas ainda estão a caminho, o botão de lançar diz "Conferindo o cardápio…" e espera. Se só as
  escolhas não vierem, é conferido o que depende só do produto (ajuste da revisão, seção 11).
- **A espera levada à página do Wi-Fi do caixa ganha a mesma marca do carrinho** (rodada 314): volta com "1 pedido em
  espera voltou. Ele foi levado para a página do Wi-Fi do caixa e pode já ter sido lançado por lá. Confira a comanda
  antes de enviar: se ele já estiver nela, tire da lista.", e a lista mostra a linha fixa em cada uma.
- **Manual do celular** (`src/features/manuais/conteudo/celular.js`): a seção "Se o cardápio mudar enquanto o pedido
  estava guardado", o passo do "Enviar todos" e o artigo de sem internet.

## 2. Fora de escopo
- **O item que a pessoa põe agora no carrinho.** Se ele acaba, é pausado ou muda de preço com o carrinho aberto, segue a
  decisão da rodada 231 (`specs/acabou-na-cozinha.md`, Edge cases): continua no carrinho e pode ser lançado, e a cozinha
  fala com o salão. O mesmo para a espera feita e enviada sem recarregar. Só o que VOLTOU do aparelho é conferido.
  Estender é decisão pendente do dono (seção 8).
- **Entrar de novo antes de um lançamento antigo terminar** (a outra parte da TD102, junto da TD110): só registrado, na
  seção 8.
- **O PDV rápido do celular, o PDV do computador, o cardápio online, o delivery e a página do Wi-Fi do caixa** não mudam.
- **O estoque** não entra: o celular nunca travou venda por saldo.
- Sem migration, sem banco, sem função de borda, sem cenário de banco, sem custo.
- Notas de atualização, backlog (TD102) e registros do loop ficam com a integração.

## 3. Origem e decisões
- TD102 (`docs/09_BACKLOG/tech-debt.md`), resíduo da rodada 314. O dono mandou seguir em 2026-12-28 ("Continue").
- **Reproduzido antes de corrigir**, com esqueletos vazios das peças novas: o Suco a R$ 10,00 entrava na comanda com o
  cardápio a R$ 12,00, e o Pão pausado, excluído ou com o aviso da cozinha chegava ao banco num lançamento comum.
- **Decisão: o item fora da venda fica marcado e trava, em vez de ser tirado com aviso.** O que o sistema já faz com o
  item que acaba no carrinho aberto é deixá-lo no carrinho (rodada 231); tirar sozinho seria a primeira vez que a tela
  mexe no pedido da mesa sem a pessoa tocar, e o garçom que não leu o aviso entregaria um pedido incompleto. A diferença
  para o carrinho aberto é a trava, e ela existe porque a situação é outra: ali a pessoa acabou de escolher, com a grade
  na frente; aqui o pedido ficou até 2 horas fora da tela, e ninguém viu o prato sair. Tirar é um toque, no próprio item.
- **Decisão: a conferência não reescreve o pedido guardado.** O carrinho e as esperas continuam como foram montados
  (`itensMontados`, `esperasMontadas`), e a conta é refeita sobre eles a cada mudança do catálogo (`cartItems`,
  `esperas`). Disso saem quatro coisas sem código próprio:
  - trocar o preço não é uma mudança do carrinho, então as marcas de lançamento interrompido e de levado ao caixa, a
    versão e a validade de 2 horas ficam como estavam;
  - o preço de antes continua guardado, e o aviso volta igual num segundo recarregar, antes de alguém ler;
  - o aviso da cozinha que chega depois (ele é lido à parte do catálogo) trava na hora, e o "Voltou" destrava;
  - o carrinho posto em espera vai como foi montado, e continua conferido lá.
- **Decisão: as marcas ficam enquanto houver no carrinho algum item que voltou do aparelho** (mudada no ajuste da
  revisão, seção 11). Tirar o que saiu da venda, montar de novo, pôr outro item ou mudar a quantidade não as apaga: o resto
  do pedido é o mesmo que pode já estar na comanda. Limpar o carrinho, lançar, ou tirar o último item que voltou, sim. É a
  mesma regra que a espera já seguia, e muda a da rodada 314, em que a marca saía a qualquer mudança.
- **Decisão: os grupos regravados pelo cadastro.** Salvar o produto (ou o combo) no cadastro apaga e cria os grupos de
  escolha de novo, com outro id, mesmo quando só o preço mudou (`salvarGrupos`, `salvar_combo`). Casar só pelo id faria
  toda mudança de preço de uma pizza pedir para montar de novo. Quando o id não existe mais, serve o grupo livre que tem
  todas aquelas opções e em que a quantidade escolhida cabe; havendo mais de um jeito de encaixar as escolhas nos grupos,
  só se todos cobram o mesmo, porque aí a conta não depende de qual é, e fica o jeito que não deixa vazio um grupo
  obrigatório (ajuste da revisão, seção 11). Fora disso, "As escolhas de Pizza grande mudaram no cardápio. Monte de novo.".
- **Decisão: as regras de venda são as que já existem.** `produtoVendavel`, `produtoAcabadoNoCombo`, `resolverOpcoes` e as
  contas de `combos.js`: o que a grade e a janela de escolhas venderiam agora, a conferência aceita. Por isso a opção de um
  grupo de lista cujo produto o dono pausou continua valendo (a janela ainda a oferece, resíduo da rodada 231).
- **Decisão: o que é catálogo confiável** (`useCatalogoDeAgora`): a carga do app terminou, os produtos vieram (lista vazia
  é carga que falhou ou login vencido), e vieram do banco, e não da cópia offline. As escolhas e os combos são outra
  leitura: sem eles, a conferência fica no que depende só do produto (ajuste da revisão, seção 11).
- **Decisão: sem internet, a cópia offline não serve para conferir.** Ela é da última carga com internet e pode ser mais
  velha que o próprio pedido: conferir com ela trocaria o preço certo por um antigo, ou travaria um prato que voltou. O
  pedido segue como foi montado, como a grade, que sem internet vende pela mesma cópia. `abriuSemInternet` não basta para
  reconhecê-la, porque se apaga quando a rede volta e o cardápio da tela continua o da cópia; quem diz é o
  `CatalogoProvider`, em `produtosDaCopia`, verdadeiro quando a carga põe os produtos da cópia e falso em qualquer releitura
  boa do banco (ajuste da revisão, seção 11; antes o gancho adivinhava pela tela, e errava quando ela era remontada). Essa
  releitura já existe: recarregar a página (o aviso "A internet voltou. Recarregue..." oferece isso, quando aparece),
  voltar para o app depois de um minuto fora, ou o tempo real voltar depois de cair. Esta rodada não força outra: a única
  porta que a tela tem (`recarregarProdutos`) deixaria a grade vazia se o login tivesse vencido no meio da queda. Nada
  novo é dito na tela nesse caso: o indicador de rede já diz que está sem internet.
- **Decisão: enquanto as escolhas carregam, lançar o que voltou espera.** É uma leitura, com limite de tempo, e a grade já
  fica travada nela (rodada 195). Sem isso, quem lança rápido passaria na frente da conferência. Acaba sempre: em carga
  boa (confere tudo) ou em falha (confere só o que depende do produto).
- **Decisão: o montado agora não se soma ao travado.** Quem monta a pizza de novo com o item travado ainda no carrinho (ou
  na espera da mesma comanda) ganha outra linha; somado, tirar o travado levaria o novo junto.
- **Decisão: a marca da espera levada ao caixa fica até ela ser enviada ou tirada da lista**, também quando o toque vem no
  meio de um "Enviar todos" (ajuste da revisão, seção 11) e quando a pessoa junta itens (os antigos continuam podendo já ter
  sido lançados), e o carrinho levado que vira espera leva a marca com ele.
- **Decisão: no lançamento, o que trava vem antes do teclado.** Achado na conferência por imagem a 360px: embaixo, o motivo
  do botão travado ficava fora da tela. Pela mesma conferência, a tela principal tem uma linha só (carrinho e esperas na
  mesma frase) e o carrinho, um resumo só.
- CLAUDE.md, ADR-015: regra pura em `regras/`, com teste; o gancho em `src/pages/mobile/hooks/`; um componente por arquivo,
  com o seu `.css` só com os tokens do tema.

## 4. Arquivos afetados
- `src/features/cardapio/regras/conferirItem.js` e o teste (novos): o item guardado com o catálogo de agora
- `src/features/comandas/regras/pedidoConferido.js` e o teste (novos): o pedido inteiro, a marca do que voltou, as frases
- `src/features/comandas/regras/rotuloComanda.js` e o teste (`rotuloNaFrase`, que estava dentro de `carrinhoGuardado.js`)
- `src/features/comandas/regras/carrinhoGuardado.js` e o teste (usa `rotuloNaFrase`, sem mudar frase nenhuma; no ajuste,
  `marcasQueFicam` e as marcas em `juntarCarrinhos`)
- `src/context/CatalogoProvider.jsx` (só `produtosDaCopia`) e `CatalogoProvider.copiaOffline.test.jsx` (novo), no ajuste
- `src/features/comandas/regras/esperasGuardadas.js` e o teste (a marca `levadaAoCaixa`, o aviso da volta, a linha fixa)
- `src/features/comandas/regras/pedidosEmEspera.js` e o teste (`podeSomarEm`, a marca ao juntar)
- `src/features/comandas/dados/esperasGuardadas.js` e o teste (`marcarEsperasLevadasAoCaixa`)
- `src/pages/mobile/hooks/useCatalogoDeAgora.js` (novo)
- `src/pages/mobile/hooks/useMobilePage.js`, `useCarrinhoGuardado.js`, `useEsperasGuardadas.js`, `useOpcoesDoCelular.js`
- `src/pages/mobile/hooks/useMobilePage.cardapioDeAgora.test.jsx` (novo)
- `src/pages/mobile/chrome/AvisoFixo.jsx` e `.css` (novos), `chrome/index.js`
- `src/pages/mobile/sheets/lancamento/AvisoDoCardapio.jsx` e `.css` (novos), `CarrinhoSheet.jsx`, `LancarSheet.jsx`,
  `lancamento.css`
- `src/pages/mobile/sheets/comanda/EsperasSheet.jsx` e `.css`
- `src/pages/mobile/tabs/pedido/PedidoTab.jsx`, `src/pages/mobile/tabs/comandas/ComandasTab.jsx`
- `src/pages/MobilePage.jsx` e `src/pages/MobilePage.cardapioDeAgora.test.jsx` (novo)
- `src/features/manuais/conteudo/celular.js` e `celular.esperas.test.js`
- este spec, e uma nota em `specs/carrinho-guardado-no-aparelho.md`

Nenhum teste das rodadas 281 e 320 mudou. Da 314, mudaram no ajuste os que cobravam a marca sair ao pôr outro item (lista na
seção 11).

## 5. Critérios de aceite
"Regra" é `conferirItem.test.js`; "pedido", `pedidoConferido.test.js`; "gancho", `useMobilePage.cardapioDeAgora.test.jsx`;
"tela", `MobilePage.cardapioDeAgora.test.jsx`.

1. O produto simples: igual, preço mudado para cima e para baixo, fora da venda com o motivo. Prova: "mudou de preço: diz de
   quanto para quanto...", "acabou: diz por quê, com quem avisou", "pausado, excluído ou virado insumo...", "diz o nome que
   está no pedido..." (regra). Guardas: "continua igual...", "o ruído do ponto flutuante...", "não mexe no item nem no
   catálogo...".
2. O produto com escolhas: o preço pela conta de quando é montado (casca, regra do grupo, acréscimo), a escolha fora da
   venda pelo nome, e o item igual ao de quem monta de novo. Prova: "o preço sai da mesma conta...", "o item volta com as
   escolhas de agora...", "a escolha que acabou, que foi desligada ou que saiu da venda...", "a quantidade da escolha
   conta..." (regra); "a escolha que mudou de preço também conta, e a comanda guarda o preço novo dela" (gancho).
3. Os grupos regravados pelo cadastro continuam dando a conta. Prova: "os grupos regravados pelo cadastro, com id novo..." e
   "dois grupos com as mesmas opções e a mesma conta..." (regra).
4. Sem certeza, não inventa: pede para montar de novo. Prova: "sem certeza de qual é o grupo...", "a escolha tirada do grupo,
   o grupo apagado e a regra de quantas mudada...", "passou a pedir escolha obrigatória..." (regra).
5. O combo: preço, fora da lista de venda, o que já vem nele acabou, a escolha acabou, o que vem nele mudou. Prova: os 4
   casos de "conferirItem, o combo" (regra).
6. O preço de agora vale na tela, no total e na comanda, com o de antes escrito, e o que chega ao banco não leva marca da
   tela. Prova: "passa a valer o preço de agora, no total e na comanda..." (gancho); "o preço de agora vale, e a linha do
   item diz quanto era..." (tela).
7. O produto pausado, excluído ou que acabou fica no carrinho, marcado, e não vai para a cozinha até a pessoa tirar; também
   não vai para a espera. Prova: "o produto pausado / excluído / que a cozinha avisou que acabou fica no carrinho..." e
   "também não vai para a espera..." (gancho); "o que saiu da venda fica marcado..." e "pelo Lançar e sair..." (tela).
8. Tirar funciona item a item no carrinho e de uma vez no lançamento; sem sobra, o lançamento fecha e a tela não abre comanda
   vazia. Prova: "a escolha que saiu da venda pede para montar de novo; com a chave da linha, tira só ela" e "quando só
   havia o que saiu da venda..." (gancho).
9. O montado agora não se junta ao travado, no carrinho e na espera. Prova: "montar de novo o mesmo item com o travado..." e
   "o item montado agora não se junta ao travado da mesma comanda..." (gancho); "não soma no item que não pode ir..."
   (`pedidosEmEspera.test.js`).
10. As esperas: cada uma diz o que mudou nela e de qual comanda é; a travada fica com o aviso enquanto as outras vão, e não
    deixa o celular sair pelo "Revisar e enviar"; a que ficou sem nada sai da lista. Prova: "cada espera diz o que mudou
    nela...", "vindo da pergunta de sair...", "a espera em que nada sobrou..." e "o carrinho que voltou e foi para a
    espera..." (gancho); "a tela principal diz de qual comanda é, nas abas Pedido e Comandas..." (tela).
11. Sem catálogo confiável nada muda, nada trava, e o pedido pode ser lançado como estava: lista de produtos vazia, cópia
    offline, rede que volta com o cardápio ainda da cópia. A conferência roda quando ele chega. As escolhas que falharam
    passaram para o critério 24. Prova: "a lista de produtos veio vazia...", "aberto sem internet...", "a rede que volta no
    meio da abertura..." e "o pedido espera o cardápio chegar..." (gancho); "sem catálogo confiável não confere nada..."
    (pedido).
12. Enquanto o cardápio carrega, lançar e enviar o que voltou esperam, com a tela dizendo. Prova: "o pedido espera o cardápio
    chegar..." e "enquanto o cardápio carrega, o envio das esperas..." (gancho); "enquanto o cardápio carrega, o lançamento
    diz que está conferindo..." (tela).
13. As marcas de lançamento interrompido e de levado ao caixa continuam depois da troca de preço, na tela e no aparelho, com a
    mesma versão, e depois de tirar o que saiu da venda. Prova: "trocar o preço não é a pessoa mexer no carrinho..." (dois
    casos) e "tirar o que saiu da venda não apaga a marca..." (gancho). Até quando elas ficam: critério 22.
14. Os avisos convivem: o aviso da volta, a linha de conferir a comanda e a do cardápio aparecem juntos, e o do cardápio passa
    por outro recarregar. Prova: "a linha de que o pedido pode já estar na comanda e a do cardápio aparecem juntas..." (tela);
    "o aviso continua depois de outro recarregar..." (gancho).
15. O aviso da cozinha que chega depois trava, e o "Voltou" destrava; o item posto agora segue a rodada 231. Prova: "a cozinha
    avisou que voltou...", "o carrinho que voltou e foi para a espera..." e "o item posto agora no carrinho segue como
    sempre..." (gancho).
16. A espera levada à página do Wi-Fi do caixa é marcada no toque, pela camada de dados, e volta pedindo para conferir a
    comanda, com a linha fixa. Prova: "fica marcada no toque..." e "juntar mais itens não tira a marca..." (gancho; o toque
    no meio de um envio é o critério 21); "a espera levada à página do Wi-Fi do caixa mostra a linha fixa..." (tela); os 3 casos de regra e os 2
    de dados de "a espera levada" e "marcar as esperas levadas".
17. O manual diz o mesmo que a tela. Prova: os 3 casos novos de `celular.esperas.test.js`; `manuaisRotulosGuard` verde.
18. Texto de tela sem travessão e sem emoji, cor só do tema. Prova: `travessaoGuard`, `emojiGuard` e `inlineStyleGuard` verdes.
19. O que as rodadas 281, 314 e 320 entregaram não mudou, fora até quando as marcas do carrinho ficam (critério 22). Prova: os
    testes delas, verdes; os da 314 que mudaram estão na seção 11.

Os critérios 20 a 27, do ajuste da revisão, estão na seção 11.

## 6. Edge cases
- **O preço baixou**: mesmo aviso, com o valor menor.
- **A escolha mudou de preço e o total não** (a regra "cobrar a mais cara" com outra opção mais cara): nada é dito, e a comanda
  guarda o preço novo da escolha.
- **O produto passou a ter escolha opcional**: continua valendo sem escolha. Obrigatória: montar de novo.
- **O produto foi renomeado ou mudou de categoria**: o pedido continua com o nome e a categoria de quando foi montado, e as
  frases usam esse nome, que é o que a pessoa vê na linha.
- **Mais de uma coisa no mesmo item** (o preço mudou e ele acabou): vale o que trava.
- **O aviso "Acabou" ainda não foi lido** quando o cardápio chega (ele é uma leitura à parte, que tenta de novo a cada 30
  segundos): o item é conferido sem ele e trava assim que ele chega. Lançar nesse intervalo é o que acontece hoje com
  qualquer item da grade.
- **O aviso "Acabou" chega com o envio no caminho**: a espera (ou o carrinho) que ainda não gravou os itens fica, com o motivo.
  Se o aviso chega enquanto o celular ainda procura a comanda, nenhuma é aberta (integração, seção 13).
  Se a comanda era nova e já tinha sido aberta, ela fica aberta e vazia, e o pedido vai para ela depois de tirar o item
  (ajuste da revisão, seção 11).
- **O cardápio muda depois de a tela abrir**: chega ao celular quando ele relê (ao voltar para o app, ou recarregando), e a
  conferência acompanha o que a grade mostra.
- **Sem internet com o app já aberto**: vale o cardápio que veio do banco nesta sessão.
- **O item travado e o carrinho aberto pela aba Comandas** (tocar num número vazio com itens no carrinho): o lançamento abre com
  o motivo no alto.
- **Aparelho sem espaço para a marca da espera levada**: a espera fica como estava, como o carrinho na rodada 314.
- **Voltar da página do caixa pela memória do navegador**, sem recarregar: a linha fixa da espera já está lá.
- **Combo**: a regra o confere, mas hoje nenhum combo volta do aparelho no celular (ele só entra pelo pedido da mesa, que não
  fica guardado).

## 7. Ordem segura de publicação
Sem migration e sem mudança no banco: é só a tela, e pode ir para a `main` quando a rodada fechar. Não há dado a migrar: o
pedido guardado pela versão de antes é lido como sempre e passa a ser conferido, e a única novidade no aparelho é a marca
`levadaAoCaixa` da espera, que a versão anterior ignora. Voltar para a versão anterior não quebra nada. Depois de publicar,
pedir para tocar em Atualizar nos celulares do salão.

## 8. Resíduos
- **Entrar de novo antes de um lançamento antigo terminar** (a parte da TD102 que continua aberta; ver também a TD110): a tela
  sai no meio do lançamento sem que ele morra (o "Abrir caixa" do aviso de caixa fechado, um módulo que abre no computador), e
  uma tela nova abre antes de ele terminar. Ela mostra o pedido como "voltou", e lançar de novo manda em dobro. A marca
  `lancandoNa` já avisa em qual comanda conferir. Fechar pede a tela nova esperar o fim do lançamento antigo antes de ler o
  aparelho.
- **Decisão pendente do dono, o item da tela sem recarregar**: conferir também, ao lançar, o carrinho aberto e a espera feita
  nesta mesma sessão. Hoje eles seguem a decisão da rodada 231 (o item que acaba com o carrinho aberto continua nele e pode ser
  lançado). A mesma função serve: é só marcar o item como o que voltou do aparelho.
- ~~**O cardápio da cópia, quando esta tela abre depois de a internet voltar**~~: fechado no ajuste da revisão (seção 11): quem
  diz de onde veio o cardápio é o `CatalogoProvider`. Reler sozinho quando a rede volta continua fora: o cardápio da cópia fica
  na tela até a próxima releitura, e até lá o pedido segue como foi montado.
- **A opção de lista cujo produto o dono pausou** continua oferecida pela janela de escolhas e, por isso, aceita aqui (resíduo
  da rodada 231).
- **O carrinho com a marca de lançamento interrompido, posto em espera**, não leva essa marca (como antes): a linha fixa está logo
  acima do botão "Deixar em espera". A de levado ao caixa vai junto.
- **O combo sem produto principal** guardado no aparelho não volta (a leitura exige o código do item, desde a rodada 281). Só
  importa quando o celular lançar combo.
- **O carrinho levado à página do Wi-Fi do caixa no meio do próprio lançamento** volta dizendo que foi levado ao caixa e para
  conferir a comanda, mas sem o número dela: a gravação da marca pela tela passa por cima de `lancandoNa` no aparelho (já era
  assim na rodada 314).
- **Para a integração**: notas de atualização e a TD102 no backlog (fica aberta só a parte do primeiro item).

## 9. Por que a tela é intuitiva
- **Nada some e nada muda calado.** O que saiu da venda continua no pedido, em destaque, com o motivo escrito embaixo do nome e
  quem avisou. O preço novo já está na linha e no total, com o de antes ao lado: o garçom sabe na hora o que dizer à mesa.
- **O problema traz a saída junto.** "Tirar do pedido" está no próprio item, no lugar da quantidade, e com o mesmo nome no
  lançamento e na lista de esperas. O botão de lançar trava antes do erro, e a linha acima dele diz o que falta fazer.
- **A tela principal aponta onde olhar**, pelo lugar e pela comanda, e a frase fica até ser resolvida: quem não leu o aviso
  passageiro não perde nada.
- **O caminho feliz não ganhou passo.** Sem mudança no cardápio, não aparece linha nenhuma, e recarregar, lançar e enviar são os
  mesmos toques de antes. A espera travada não segura as outras mesas.
- **Mesmo desenho das folhas do celular**: cores de atenção e de erro do tema do estabelecimento, ícones de `react-icons/lu`,
  botões com a altura mínima de toque.

## 10. Resultado da verificação da construção (2026-12-29)
19 de 19 critérios em sim. O do ajuste da revisão está na seção 12.

- **84 testes novos**: 23 da regra, 12 do pedido, 30 do gancho, 8 da tela, 1 do rótulo, 3 da regra das esperas, 2 de juntar
  esperas, 2 dos dados e 3 do manual.
- **Vistos falhando antes**, com esqueletos vazios das peças novas (a falha é de comportamento, e não de import): 73. O preço velho
  no total e na comanda, o Pão fora da venda chegando ao banco, nada dito na tela, a espera sem marca, o manual sem a seção. Alguns
  dos que descrevem o que não podia mudar (catálogo que falhou, item posto agora) falharam nessa hora só porque as saídas novas do
  gancho não existiam; o que prova que eles servem é a mutação, abaixo.
- **Passavam antes e ficam como guarda** (7): igual, ruído de ponto flutuante, não mexer nas entradas, igual com escolhas, sem
  catálogo na regra do pedido, sem espaço para a marca e "sem nada mudado, nenhuma linha nova aparece".
- **Escritos junto do código ou depois** (4): `rotuloNaFrase` (a função só mudou de arquivo), a opção de lista com o produto pausado
  (guarda da regra que já existia) e os 2 do gancho citados abaixo.
- **Vistos falhando por mutação**, uma de cada vez, com o código restaurado: aceitar a cópia offline, a rede que volta no meio da
  abertura, aceitar a lista vazia, aceitar a carga que falhou, lançar e enviar sem esperar a conferência, somar no travado (carrinho
  e espera), tirar apagando as marcas, deixar a marca da tela ir para a comanda, conferir também o item posto agora, guardar o preço
  de agora na espera, marcar a espera levada só na tela ou só no aparelho, marcar a tela no meio do envio, mandar a espera travada, e
  tirar da espera sem mudar a versão. Os 2 casos do gancho escritos depois da construção ("no meio de um envio..." e "o item montado
  agora não se junta ao travado da mesma comanda...") nasceram de mutações que passavam.
- **Conferido por imagem** no Chrome sem janela, com os componentes e o CSS reais numa moldura de 360px: carrinho, lançamento, lista de
  esperas, aba Pedido e aba Comandas. Foi daí que saíram o motivo no alto do lançamento, a linha única da tela principal e o resumo
  único do carrinho.
- `npm run lint` sem erro e sem aviso; `npm test` com 871 arquivos e 14563 testes, verde; `npm run build` limpo. Sem migration, sem
  função de borda e sem regra de acesso no banco, então sem cenário de banco.

## 11. Ajuste da revisão (2026-12-29)
Sete pontos da revisão e da revisão de segurança sobre o commit f5156562. Todos foram conferidos no código e confirmados; a
`origin/main` não andou desde a construção.

### O que mudou
- **A espera destravada não pede mais para tirar o que já pode ir (segurança A-1).** Quem tentou enviar a espera travada via
  "Tire do pedido o que não pode ir e envie de novo.", e a frase ficava depois de a cozinha tocar em Voltou, já sem o motivo e
  sem o botão "Tirar do pedido": o único toque que sobrava na linha era a lixeira, que apaga o pedido inteiro. A frase agora só
  aparece enquanto algo trava. O mesmo para a frase do lançamento do carrinho.
- **A espera levada ao caixa no meio do "Enviar todos" continua marcada (segurança B-1, risco de pedido em dobro).** A marca ia só
  para o aparelho, e o fim do envio regravava a lista da tela sem ela. Agora vai para os dois, e o envio reconhece a espera pela
  comanda e pela hora da última mudança (`mesmaEspera`, a regra que o aparelho já usava), e não pelo objeto.
- **Montar de novo, como a tela manda, não apaga a marca que evita o dobro.** Com [Suco, Pizza] e a linha "pode já estar na
  Comanda 12", tirar a pizza e montar outra apagava a linha, com o Suco ainda no carrinho. A regra passou a ser a da seção 3
  (`marcasQueFicam`), na tela, no aparelho e na junção do que a tela montou antes de saber de quem era (`juntarCarrinhos`). No
  carrinho levado ao caixa sem a página recarregar (o navegador volta pela memória), nenhum item "voltou do aparelho": quem
  segura a marca são os itens que estavam nele no toque, com uma marca só da tela, que não vai para o aparelho nem para a
  comanda. O aviso do pedido da mesa (`pedidoDaMesa`) segue a regra da 314: sai quando o carrinho muda.
- **O aviso da cozinha que chega no meio do envio vale (segurança B-3).** O laço do "Enviar todos" usava a foto do toque. Agora cada
  espera é conferida com o cardápio daquele instante antes de começar a dela, e de novo logo antes de gravar os itens, depois de
  procurar e de abrir a comanda. A que travou fica na lista com o motivo, e as outras vão, com o preço do instante. O lançamento do
  carrinho tem a mesma espera (procurar e abrir a comanda) e passa pela mesma conferência: nenhum item vai, e o carrinho fica. O
  "Revisar e lançar todos" não grava nada antes de mostrar a lista, então quem confere é o "Enviar todos". Se o cardápio deixa de
  ser confiável no meio, vale o do toque, que é o preço que a pessoa viu.
- **Quem carrega o cardápio diz de onde ele veio (segurança B-2 e dois menores).** A origem era adivinhada na tela do celular, pelos
  objetos e por `abriuSemInternet`, e errava nos dois sentidos quando ela era remontada: produtos já relidos do banco passavam por
  cópia, e nada era conferido; a cópia velha passava por banco, e trocava o preço certo pelo antigo. Agora o `CatalogoProvider`
  guarda a origem (`produtosDaCopia`). Quem hidrata da cópia mora em `src/app/CoordenacaoDaCarga.jsx`, fora do território deste
  ajuste, e não precisou mudar: ele já marca `abriuSemInternet` na mesma hora em que põe os produtos da cópia, e a desmarca antes
  de pedir os do banco. O provider lê a marca no desenho que recebe os produtos, uma vez, e a guarda; a partir daí ela não conta. O
  teste passa pela carga de verdade, para avisar se essa ordem mudar.
- **Só as escolhas falharam: confere o que depende só do produto.** Com os produtos vindos do banco e a carga das escolhas em falha,
  com o tempo estourado ou valendo a cópia delas, são conferidos o produto fora da venda (pausado, excluído, acabou) e o preço do
  item sem escolhas. As escolhas, o preço do item que tem escolhas e o combo ficam como estão. O item com escolhas cujo próprio
  produto saiu da venda trava: isso não depende das escolhas.
- **Tirar o último item solta a comanda digitada (segurança A-2).** "Tirar do pedido" que esvazia o carrinho fechava o lançamento e
  deixava a comanda escrita, que fica presa por este celular: o caixa lia "Comanda 12 está em uso por Ana". Agora comanda, mesa e
  nome saem junto, como no "Limpar carrinho".
- **Dois grupos iguais nas opções e no preço, com limites diferentes (segurança A-3).** Só salvar o produto no cadastro travava o
  pedido com "As escolhas mudaram". Filtrar os grupos em que a quantidade cabe não bastava nas duas ordens: a borda (uma) cabe
  também no grupo dos extras (até três), e o primeiro que serve deixava os extras sem lugar, ou o grupo obrigatório vazio. A regra
  agora olha todos os jeitos de encaixar (`casamentos`), com os grupos iguais em tudo contados uma vez só, para não pesar no
  celular.

### Critérios novos
Todos vistos falhando antes, menos onde diz guarda. "Catálogo" é `CatalogoProvider.copiaOffline.test.jsx`; "carrinho", o gancho em
`useMobilePage.carrinhoGuardado.test.jsx`.

20. A frase de tirar o que não pode ir some quando nada mais trava, e a espera vai. Prova: "a cozinha avisou que voltou depois da
    tentativa..." (gancho), "depois que o que travava volta à venda..." (tela) e o fim de "no lançamento do carrinho, o que
    acaba com a gravação no caminho..." (gancho).
21. O toque no botão do Wi-Fi do caixa no meio do "Enviar todos" marca o aparelho e a tela; a enviada sai dos dois, e a que sobra
    fica marcada e volta dizendo. Prova: "no meio de um envio, o toque marca o aparelho e a tela..." (gancho). Guarda: "no meio de
    um envio em que todas vão..." (gancho).
22. As marcas ficam com outro item posto, montado de novo ou com a quantidade mudada, na tela e no aparelho, e saem ao limpar, ao
    lançar ou com o último item que voltou (ou que foi levado). Prova: "montar de novo a pizza, como a tela pede...", "quando só
    sobra o que foi montado agora..." e "tirar o que saiu da venda não apaga a marca..." (gancho); "tocar no botão de novo conta
    também o item posto depois..." e os 4 da 314 abaixo (carrinho); os 2 de "marcasQueFicam" e "as marcas de que ele pode já ter
    ido..." (`carrinhoGuardado.test.js`); "as marcas da tela não vão para a comanda" (pedido).
23. O que saiu da venda com o envio no caminho não vai para a cozinha, e o resto vai com o preço do instante. Prova: "no Enviar
    todos, a espera que travou no meio...", "o que acaba enquanto a própria comanda é aberta..." e "no lançamento do carrinho, o
    que acaba com a gravação no caminho..." (gancho). Guarda: "se o cardápio deixa de ser confiável no meio..." (gancho).
24. Sem as escolhas, é conferido o que depende só do produto. Prova: "a carga das escolhas falhou..." (dois casos, gancho) e os 3 de
    "conferirItem, sem as escolhas e os combos (null)" (regra).
25. A origem do cardápio vem de quem o carrega, e a tela remontada não erra em nenhum dos dois sentidos. Prova: "a tela aberta com a
    internet já de volta, e o cardápio ainda da cópia..." e "a tela aberta com os produtos já relidos do banco..." (gancho); os 4
    casos do catálogo (banco, cópia até o banco responder, releitura com a marca ainda ligada, carga de novo).
26. "Tirar do pedido" que esvazia o carrinho solta a comanda. Prova: "quando só havia o que saiu da venda..." (gancho).
27. Os grupos com limites diferentes, regravados, continuam dando a conta nas duas ordens; sem certeza, montar de novo. Prova: os 7
    casos de "dois grupos com as mesmas opções e o mesmo preço, com limites diferentes..." (regra; "a escolha única...", com o menor
    primeiro, e os 2 de "a quantidade que não cabe..." são guardas). Guarda: "muitos grupos iguais em tudo..." (regra).

### Testes da rodada 314 que mudaram
A regra mudou por pedido desta revisão, e os testes que a cobravam passaram a cobrar a nova: "o aviso continua no próximo
recarregar...", "a linha fixa diz que ele pode já estar na comanda...", "a marca continua no próximo recarregar..." e "a tela que
volta da memória do navegador..." (carrinho). No manual, "até você mexer no carrinho" virou "até você lançar, limpar o carrinho ou
tirar os itens que voltaram", e o teste dele junto. Nenhum foi apagado nem afrouxado: cada um confere que a marca fica ao pôr outro
item e que sai quando deve.

## 12. Resultado da verificação do ajuste (2026-12-29)
27 de 27 critérios em sim (os 19 da construção continuam verdes, com o 11, o 13, o 16 e o 19 na forma da seção 5).

- **32 testes novos**: 11 da regra do item, 3 da regra do carrinho, 4 do catálogo, 12 do gancho da conferência, 1 do gancho do
  carrinho e 1 da tela (um deles entrou no lugar do caso antigo das escolhas que falharam). Outros 9 mudaram: os 4 da 314, o do
  manual, o das marcas da tela na regra do pedido, e 3 do gancho da conferência (o toque no meio do envio, estendido até a volta;
  a marca depois de tirar; o carrinho que fica vazio).
- **Vistos falhando antes, pelo motivo certo** (com um esqueleto vazio de `marcasQueFicam`): 25 dos 32 novos e os 9 que mudaram. O
  pão que acabou chegava ao banco no meio do envio, o suco voltava a R$ 10,00 com a cópia, a linha da Comanda 12 sumia ao montar a
  pizza de novo, a espera que sobrava perdia a marca, a comanda 12 continuava em edição, e os dois grupos pediam para montar de novo.
- **Passavam antes** (7): "a escolha única..." com o menor primeiro e os 2 de "a quantidade que não cabe..." ficam como guarda;
  "no meio de um envio em que todas vão...", "se o cardápio deixa de ser confiável no meio...", "muitos grupos iguais em tudo..." e o
  da tela (escrito depois do código) foram vistos falhando por mutação.
- **26 mutações**, uma de cada vez, com o código restaurado, todas pegas: entre elas o envio com o cardápio do toque, sem conferir
  antes dos itens, tirar da lista pelo objeto, a tela sem a marca durante o envio, a marca que sai ou que fica sempre, ignorar a
  origem do cardápio, cada releitura do provider sem dizer que é do banco, usar a cópia das escolhas, encaixar o primeiro grupo que
  serve, não comparar a conta e não descartar os grupos iguais (nove metades iguais levavam 2 segundos a cada desenho).
- Os casos da cópia offline no gancho passaram a dizer `produtosDaCopia` no lugar de deixar o gancho adivinhar por
  `abriuSemInternet`; o que eles conferem é o mesmo.
- `npm run lint` sem erro e sem aviso; `npm test` com 872 arquivos e 14594 testes, verde; `npm run build` limpo. Sem migration, sem
  função de borda e sem regra de acesso no banco, então sem cenário de banco. Nenhuma tela mudou de desenho, então não houve nova
  conferência por imagem.

## 13. Integração (2026-12-29)
- **Menor da revisão do ajuste, a comanda vazia:** com o aviso de acabou chegando enquanto o celular procurava a comanda,
  o app já sabia que o pedido não ia e abria a comanda nova assim mesmo. Agora `gravarLancamento` confere também entre a
  busca e a abertura; a conferência de logo antes dos itens continua. Vale para o Enviar todos e para o lançamento do
  carrinho. Dois testes de gancho vistos falhando antes.
- **Menor da revisão do ajuste, a lixeira durante o envio** (anterior à rodada): o envio percorre a lista do toque, e a
  espera apagada no meio sumia da tela e ia para a cozinha. A lixeira fica desligada enquanto a tela diz "Enviando…",
  como o "Tirar do pedido". Teste de tela visto falhando antes.
- A `main` não andou desde a construção (51cee1e8): sem junção a fazer.

## 14. Nota da rodada 316 (2026-12-29)
O dono respondeu à decisão pendente da seção 8 ("o item da tela sem recarregar"): "Travar no celular". Desde
`specs/acabou-trava-o-pedido-aberto-no-celular.md`, o carrinho aberto, a espera feita na mesma sessão e o item do pedido da mesa são
conferidos também. Onde este spec diz que só o que VOLTOU do aparelho é conferido (seção 2, critério 15), hoje é todo item do celular que
ainda não foi lançado. A marca `doAparelho` ficou só para o aviso de que o pedido pode já estar numa comanda. E onde diz que sem as escolhas
a conferência fica no próprio produto (seção 11, critério 24), a escolha que a cozinha avisou que acabou também trava.
