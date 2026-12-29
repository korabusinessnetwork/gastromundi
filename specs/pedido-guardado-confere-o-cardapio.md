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
  chegar. Enquanto as escolhas ainda estão a caminho, o botão de lançar diz "Conferindo o cardápio…" e espera.
- **A espera levada à página do Wi-Fi do caixa ganha a mesma marca do carrinho** (rodada 314): volta com "1 pedido em
  espera voltou. Ele foi levado para a página do Wi-Fi do caixa e pode já ter sido lançado por lá. Confira a comanda
  antes de enviar: se ele já estiver nela, tire da lista.", e a lista mostra a linha fixa em cada uma.
- **Manual do celular** (`src/features/manuais/conteudo/celular.js`): a seção "Se o cardápio mudar enquanto o pedido
  estava guardado", o passo do "Enviar todos" e o artigo de sem internet.

## 2. Fora de escopo
- **O item que a pessoa põe agora no carrinho.** Se ele acaba, é pausado ou muda de preço com o carrinho aberto, segue a
  decisão da rodada 231 (`specs/acabou-na-cozinha.md`, Edge cases): continua no carrinho e pode ser lançado, e a cozinha
  fala com o salão. O mesmo para a espera feita e enviada sem recarregar. Só o que VOLTOU do aparelho é conferido.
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
- **Decisão: tirar o que saiu da venda não apaga as marcas.** Quem pediu a retirada foi a tela, e o resto do pedido é o
  mesmo que pode já estar na comanda. Mexer na quantidade ou pôr outro item continua apagando, como na rodada 314.
- **Decisão: os grupos regravados pelo cadastro.** Salvar o produto (ou o combo) no cadastro apaga e cria os grupos de
  escolha de novo, com outro id, mesmo quando só o preço mudou (`salvarGrupos`, `salvar_combo`). Casar só pelo id faria
  toda mudança de preço de uma pizza pedir para montar de novo. Quando o id não existe mais, vale o único grupo livre que
  tem todas aquelas opções; havendo mais de um, só se todos cobram o mesmo por elas, porque aí a conta não depende de
  qual é. Fora disso, "As escolhas de Pizza grande mudaram no cardápio. Monte de novo.".
- **Decisão: as regras de venda são as que já existem.** `produtoVendavel`, `produtoAcabadoNoCombo`, `resolverOpcoes` e as
  contas de `combos.js`: o que a grade e a janela de escolhas venderiam agora, a conferência aceita. Por isso a opção de um
  grupo de lista cujo produto o dono pausou continua valendo (a janela ainda a oferece, resíduo da rodada 231).
- **Decisão: o que é catálogo confiável** (`useCatalogoDeAgora`): a carga do app terminou, os produtos vieram (lista vazia
  é carga que falhou ou login vencido), as escolhas e os combos vieram do banco, e os produtos não são os da cópia
  offline.
- **Decisão: sem internet, a cópia offline não serve para conferir.** Ela é da última carga com internet e pode ser mais
  velha que o próprio pedido: conferir com ela trocaria o preço certo por um antigo, ou travaria um prato que voltou. O
  pedido segue como foi montado, como a grade, que sem internet vende pela mesma cópia. `abriuSemInternet` não basta para
  reconhecê-la, porque se apaga quando a rede volta e o cardápio da tela continua o da cópia; o gancho guarda os produtos
  que estavam na tela no fim da abertura sem internet, e só confia quando a releitura do banco troca todos. Essa
  releitura já existe: recarregar a página (o aviso "A internet voltou. Recarregue..." oferece isso, quando aparece),
  voltar para o app depois de um minuto fora, ou o tempo real voltar depois de cair. Esta rodada não força outra: a única
  porta que a tela tem (`recarregarProdutos`) deixaria a grade vazia se o login tivesse vencido no meio da queda. Nada
  novo é dito na tela nesse caso: o indicador de rede já diz que está sem internet.
- **Decisão: enquanto as escolhas carregam, lançar o que voltou espera.** É uma leitura, com limite de tempo, e a grade já
  fica travada nela (rodada 195). Sem isso, quem lança rápido passaria na frente da conferência. Acaba sempre: em carga
  boa (confere) ou em falha (segue como estava).
- **Decisão: o montado agora não se soma ao travado.** Quem monta a pizza de novo com o item travado ainda no carrinho (ou
  na espera da mesma comanda) ganha outra linha; somado, tirar o travado levaria o novo junto.
- **Decisão: a marca da espera levada ao caixa fica até ela ser enviada ou tirada da lista**, também quando a pessoa junta
  itens (os antigos continuam podendo já ter sido lançados), e o carrinho levado que vira espera leva a marca com ele.
- **Decisão: no lançamento, o que trava vem antes do teclado.** Achado na conferência por imagem a 360px: embaixo, o motivo
  do botão travado ficava fora da tela. Pela mesma conferência, a tela principal tem uma linha só (carrinho e esperas na
  mesma frase) e o carrinho, um resumo só.
- CLAUDE.md, ADR-015: regra pura em `regras/`, com teste; o gancho em `src/pages/mobile/hooks/`; um componente por arquivo,
  com o seu `.css` só com os tokens do tema.

## 4. Arquivos afetados
- `src/features/cardapio/regras/conferirItem.js` e o teste (novos): o item guardado com o catálogo de agora
- `src/features/comandas/regras/pedidoConferido.js` e o teste (novos): o pedido inteiro, a marca do que voltou, as frases
- `src/features/comandas/regras/rotuloComanda.js` e o teste (`rotuloNaFrase`, que estava dentro de `carrinhoGuardado.js`)
- `src/features/comandas/regras/carrinhoGuardado.js` (usa `rotuloNaFrase`, sem mudar frase nenhuma)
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
- este spec

Nenhum teste das rodadas 281, 314 e 320 mudou.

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
11. Sem catálogo confiável nada muda, nada trava, e o pedido pode ser lançado como estava: escolhas que falharam, lista de
    produtos vazia, cópia offline, rede que volta com o cardápio ainda da cópia. A conferência roda quando ele chega. Prova:
    "a carga das escolhas falhou...", "a lista de produtos veio vazia...", "aberto sem internet...", "a rede que volta no
    meio da abertura..." e "o pedido espera o cardápio chegar..." (gancho); "sem catálogo confiável não confere nada..."
    (pedido).
12. Enquanto o cardápio carrega, lançar e enviar o que voltou esperam, com a tela dizendo. Prova: "o pedido espera o cardápio
    chegar..." e "enquanto o cardápio carrega, o envio das esperas..." (gancho); "enquanto o cardápio carrega, o lançamento
    diz que está conferindo..." (tela).
13. As marcas de lançamento interrompido e de levado ao caixa continuam depois da troca de preço, na tela e no aparelho, com a
    mesma versão, e depois de tirar o que saiu da venda. Prova: "trocar o preço não é a pessoa mexer no carrinho..." (dois
    casos) e "tirar o que saiu da venda não apaga a marca..." (gancho).
14. Os avisos convivem: o aviso da volta, a linha de conferir a comanda e a do cardápio aparecem juntos, e o do cardápio passa
    por outro recarregar. Prova: "a linha de que o pedido pode já estar na comanda e a do cardápio aparecem juntas..." (tela);
    "o aviso continua depois de outro recarregar..." (gancho).
15. O aviso da cozinha que chega depois trava, e o "Voltou" destrava; o item posto agora segue a rodada 231. Prova: "a cozinha
    avisou que voltou...", "o carrinho que voltou e foi para a espera..." e "o item posto agora no carrinho segue como
    sempre..." (gancho).
16. A espera levada à página do Wi-Fi do caixa é marcada no toque, pela camada de dados, e volta pedindo para conferir a
    comanda, com a linha fixa. Prova: "fica marcada no toque...", "no meio de um envio..." e "juntar mais itens não tira a
    marca..." (gancho); "a espera levada à página do Wi-Fi do caixa mostra a linha fixa..." (tela); os 3 casos de regra e os 2
    de dados de "a espera levada" e "marcar as esperas levadas".
17. O manual diz o mesmo que a tela. Prova: os 3 casos novos de `celular.esperas.test.js`; `manuaisRotulosGuard` verde.
18. Texto de tela sem travessão e sem emoji, cor só do tema. Prova: `travessaoGuard`, `emojiGuard` e `inlineStyleGuard` verdes.
19. O que as rodadas 281, 314 e 320 entregaram não mudou. Prova: os testes delas, verdes sem mudar uma linha.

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
- **O item da tela, sem recarregar**: o carrinho aberto e a espera feita nesta sessão não são conferidos ao lançar (decisão da
  rodada 231). A mesma função serve, se o dono quiser estender.
- **O cardápio da cópia, quando esta tela abre depois de a internet voltar**: quem abre o sistema sem internet em outra tela e só
  depois vai para o celular do garçom, com a internet já de volta e sem recarregar, tem na tela o cardápio da cópia sem que o gancho
  saiba, e a conferência usa ele, como a grade. Fechar pede o `CatalogoProvider` (só leitura nesta rodada) dizer de onde veio o
  catálogo, e com isso daria para reler sozinho quando a rede volta.
- **A opção de lista cujo produto o dono pausou** continua oferecida pela janela de escolhas e, por isso, aceita aqui (resíduo
  da rodada 231).
- **O carrinho com a marca de lançamento interrompido, posto em espera**, não leva essa marca (como antes): a linha fixa está logo
  acima do botão "Deixar em espera". A de levado ao caixa vai junto.
- **O combo sem produto principal** guardado no aparelho não volta (a leitura exige o código do item, desde a rodada 281). Só
  importa quando o celular lançar combo.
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

## 10. Resultado da verificação (2026-12-29)
19 de 19 critérios em sim.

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
