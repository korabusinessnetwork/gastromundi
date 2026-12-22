# Leitura vazia não apaga as estações de impressão nem as categorias

## 1. Escopo
A configuração de impressão (`config_impressao`) é um objeto só numa linha de `config`: as estações, o destino de cada categoria e
produto, o papel da comanda, a impressora e as chaves de quando imprimir. As categorias criadas pelo estabelecimento
(`categorias_extra`) são uma lista inteira em outra linha. Nos dois casos a tela gravava a cópia dela por cima do que estava no banco.
Uma leitura que voltasse vazia sem dar erro, ou outro aparelho com a mesma tela aberta, apagava o que já existia.

- **Vazio só vale com prova.** Sem certeza de que a leitura foi feita com o login deste estabelecimento, é falha: a tela de falha que já
  existia, com Tentar de novo e nada para salvar. A cópia que o aparelho guarda para imprimir sem internet fica como estava.
- **Salvar relê antes e troca só a parte mudada**, com o mesmo login da releitura. O que outro aparelho mudou nesse meio fica, e a parte
  salva aparece na tela como ficou no banco.
- **A mesma parte mudada em dois aparelhos não é sobrescrita.** Nada é gravado, e a tela diz o que mudou lá.
- **As categorias pelo mesmo caminho**: criar, renomear e excluir valem sobre a lista que está no banco agora.
- **O caminho da rodada 236 virou comum** (`src/lib/dados`). A Área Admin passou a usá-lo sem mudar de comportamento: nenhum teste dela
  foi tocado.

## 2. Fora de escopo
- `metodos_custom`, `meios_pagamento` e `metodos_tef`: seção 8.
- A janela curta entre reler e gravar, entre dois aparelhos: pede função no banco (resíduo 1).
- O que o Kora Printer guarda no computador do caixa (`ponte/`, `printer/`): não foi tocado.
- O formato gravado: nenhum campo novo, nenhum a menos.

## 3. Origem e o que foi conferido antes
Rodada 254, pedido do dono de 2026-12-22: "Sim, pode começar esses dois consertos também". É a parte mais grave do TD061. Sem
migration, custo zero.

### Três achados que mudam o tamanho do problema
1. **As telas que salvam a configuração de impressão estão fora do sistema desde 2026-11-30.** `PontosImpressao`, `LayoutComanda` e
   `PerfilImpressora` não são abertas por nenhuma tela: Configurações, Impressão, mostra só a situação do Kora Printer e os Pedidos sem
   Internet. Hoje ninguém consegue salvar a configuração por elas, então as estações do banco não estão em risco por este caminho. A
   correção foi feita como pedida, e elas voltam seguras se forem religadas. O que estava no ar, e foi corrigido, é a cópia do aparelho
   apagada pelo vazio, o botão Levar a configuração para o Kora Printer e as categorias.
2. **O login vencido com a renovação fora do ar já não volta vazio com alguém usando o sistema.** A rodada 235 fez o pedido falhar em
   vez de sair como visitante (`naoPedirComoVisitante`, em `src/features/sessao/dados/auth.js`). Conferido no navegador: no código de
   antes desta rodada, a cópia do aparelho sobrevive ao login vencido. O vazio sem erro ainda acontece com a **mensalidade bloqueada** e
   com a **sessão de outro estabelecimento**. A prova aqui cobre os três, sem depender da outra proteção.
3. **A tela de configuração abria com a cópia do aparelho quando a leitura dava erro.** `buscarConfigImpressao` devolvia a cópia sem
   avisar que era cópia, então a trava por erro só valia em aparelho sem cópia, e salvar gravaria o objeto antigo por cima do atual. As
   telas de mudança agora leem por outra função, que não aceita a cópia.

### Medido no navegador
Em 1366 de largura, com o supabase-js de verdade e o Supabase falso do projeto, no código de antes e no novo:

| Situação | Antes | Agora |
|---|---|---|
| Mensalidade bloqueada, e o aparelho vai imprimir | papel no padrão de fábrica, "ao lançar" ligada sozinha, e a cópia do aparelho apagada | papel pela cópia, chave como o dono deixou, e a cópia intacta |
| Outro aparelho cria uma categoria, e aqui se cria outra | a do outro aparelho some | ficam as duas |
| A mesma categoria renomeada nos dois | o nome dado lá some calado | nada muda, e a janela diz o que houve |
| Login vencido ao abrir as Categorias | aviso mandando recarregar a página | aviso com Tentar de novo, que resolve sem recarregar |

### Decisões tomadas aqui
- **Imprimir não pede a prova.** Sem cópia no aparelho, o papel sai no padrão com ou sem ela, e quem nunca configurou nada (a maioria
  dos novos, que usam o Kora Printer) faria uma ida a mais ao servidor a cada papel. A prova só é pedida quando há uma cópia que o vazio
  apagaria, ou por quem vai dizer na tela que não há configuração (`comProva`).
- **Cópia vazia não é cópia.** A versão antiga pode ter deixado uma vazia no aparelho. Ela não conta como configuração.
- **Parte** é: uma estação (nome e impressora), qual é a padrão, o destino de uma categoria, o de um produto, um bloco do papel, a ordem
  dos blocos, cada campo da impressora e cada chave. Cada seção da tela manda só as dela.
- **Grava por cima do que está no banco, e não da versão arrumada pela leitura.** Antes, mudar uma chave gravava também o ponto padrão
  que a leitura inventa para quem nunca criou nenhum, e a impressora dele deixava de acompanhar a do caixa.
- **Estação e texto novos nascem com um id que nenhum outro aparelho usaria.** Com o próximo da lista ("p3"), a estação criada aqui e a
  criada lá pareciam a mesma. O bloco de texto ganha o id definitivo ao salvar, como sempre.
- **Mandar um item para a estação que outro aparelho removeu é conflito.** Gravado, o item sairia no ponto padrão sem ninguém saber.
- **No conflito, a tela não troca nada sozinha.** O que foi editado continua até a pessoa tocar em Carregar de novo, e salvar outra vez
  continua recusando, como na rodada 236.
- **Gravação que chegou com a resposta perdida não é "outro aparelho".** A tela lembra o que mandou e o banco não confirmou.
- **Seção salva não mexe na outra.** O que ainda não foi salvo na outra seção continua lá e é comparado com o que a tela carregou.
- **Categoria que saiu da lista em outro aparelho.** Renomear ou excluir aqui é recusado, e os produtos são relidos: mexer neles com o
  cardápio atrasado desfaria o que foi feito lá. Se a releitura falha, a recusa continua. O mesmo nome novo nos dois não é conflito.
- **A mensagem não fala em outro aparelho nas categorias**, e sim que ela "mudou de nome ou foi excluída enquanto esta tela estava
  aberta": pode ter sido a própria pessoa, numa resposta que se perdeu.
- **Onde mora o comum.** `src/lib/dados/leituraConferida.js` e `src/lib/dados/mudarConfig.js`: é acesso ao banco sem regra de domínio
  (ADR-015), e nenhuma área importa a camada de dados da outra. O caminho antigo da Área Admin reexporta, porque a tela de Impostos
  importa dele e está em outra rodada.

### Por que é intuitivo
A falha aparece no lugar de sempre, com o botão que resolve, sem recarregar a página nem perder o que foi digitado. Toda mensagem começa
pelo que importa, "Nada foi salvo" ou "Nada foi alterado", conta o motivo e diz o próximo passo com o nome do botão que está na tela. No
conflito, ela dá o nome da estação, da categoria ou do bloco. Enquanto salva, os campos esperam, e nada do que se digita some.

## 4. Arquivos afetados
- `src/lib/dados/leituraConferida.js` (veio de `src/features/admin/dados`): ganhou `vazioSemProva`, para quem só vai imprimir.
- `src/lib/dados/mudarConfig.js` (novo): `lerConfig` e `mudarConfig`, a fila, o prazo, a releitura e a gravação que eram do
  `administrativo.js`.
- `src/features/admin/dados/administrativo.js` e `leituraConferida.js`: usam os de cima.
- `src/features/impressao/dados/impressao.js`: `buscarConfigImpressao` (imprimir), `lerConfigImpressaoGravada` (abrir para mudar) e
  `mudarConfigImpressao` (gravar). `salvarConfigImpressao`, que gravava o objeto pronto, saiu.
- `src/features/impressao/regras/mudancaNaConfig.js` (novo): `mudarPartes`, a regra pura da mescla.
- `src/features/impressao/hooks/useConfigImpressaoGravada.js` e `useSalvarSecao.js` (novos): a carga, a falha, a gravação e as mensagens.
- `src/features/impressao/desktop/`: `PontosImpressao`, `SecaoQuandoImprimir`, `SecaoPontos`, `SecaoRoteamento`, `LayoutComanda`,
  `PerfilImpressora`, `ImpressaoNoKoraPrinter` e `NaoSalvou` (novo, o aviso com o botão).
- `src/features/cardapio/dados/categorias.js`, `regras/mudancaNasCategorias.js` (novo), `hooks/useProdutos.js`,
  `desktop/produtos/ModalCategorias.jsx` e `ProdutosView.css`.
- `docs/03_REGRAS_DE_NEGOCIO/PONTE.md`: a regra.
- `src/test/bancoDaConfig.js` (novo): a tabela `config` falsa dos testes, que esconde a linha sem erro como a de verdade. Não vai para o
  app.

## 5. Critérios de aceite
As provas estão em `ConfigImpressaoLeituraVazia.test.jsx` (telas), `cacheConfigImpressao.test.js` (cópia e impressão),
`mudancaNaConfig.test.js` (regra), `CategoriasLeituraVazia.test.jsx` e `mudancaNasCategorias.test.js`.

1. Leitura vazia sem login válido, o login volta, mudar uma chave: as estações, os destinos e o papel ficam. Prova: "mudar uma chave depois
   que o login volta não apaga as estações, os destinos nem o papel". No código de antes sobrava só "Cozinha".
2. Login vencido, sessão de outro estabelecimento, mensalidade bloqueada e erro do banco são falha nas três telas: nada para salvar, a
   cópia do aparelho intacta e não usada, nenhum texto técnico, e Tentar de novo resolve. Prova: "... é falha: nada para salvar, a cópia
   do aparelho fica como estava, e Tentar de novo resolve", para cada tela.
3. O vazio não apaga a cópia, e o papel sai por ela. Prova: o grupo "leitura vazia sem erro não apaga a cópia, e o papel continua saindo
   por ela".
4. Vazio de verdade limpa a cópia. Prova: "vazio de verdade limpa a cópia ...".
5. Imprimir sem nada configurado continua com uma ida só ao servidor. Prova: "quem nunca configurou nada imprime no padrão com uma ida só ao
   servidor".
6. Estabelecimento novo configura estações, destinos, impressora e papel, sem aviso. Prova: "abre sem aviso e configura as estações, os
   destinos, a impressora e o papel" e "recarregar a página espera o estabelecimento chegar, sem aviso de falha que não houve".
7. Salvar mexe só na parte mudada, e o que outro aparelho mudou fica e aparece. Prova: "salvar as estações aqui não desfaz o que o outro
   aparelho mudou no resto", "salvar o destino, a impressora, a largura e o papel aqui também mexe só nisso" e `mudancaNaConfig.test.js`.
8. A mesma parte mudada nos dois não é sobrescrita, a tela diz qual foi e guarda o que foi digitado. Prova: "a mesma estação mudada nos dois:
   não passa por cima, diz o que houve e guarda o que foi digitado" e os casos de conflito de `mudancaNaConfig.test.js` (estação, padrão,
   categoria, produto, bloco, ordem e impressora).
9. Nunca sobra lista sem estação nem duas padrão. Prova: o grupo "ponto padrão".
10. Uma estação, ou um texto, criado em cada aparelho são dois. Prova: "um ponto criado em cada aparelho são dois pontos, e não um" e "textos
    criados em cada aparelho ficam todos, e salvar de novo não repete nenhum".
11. O login que vence com a tela aberta não grava nada e guarda o que foi mudado. Prova: "o login que vence com a tela aberta não grava nada,
    diz o que fazer e guarda o que foi mudado".
12. Resposta perdida não repete bloco nem culpa outro aparelho. Prova: "tentar de novo, corrigindo, não culpa outro aparelho" e "tentar de
    novo depois de a resposta se perder não repete o bloco novo nem culpa outro aparelho".
13. A gravação e a cópia vão para o estabelecimento de quem salvou, mesmo com outra aba entrando em outro no meio. Prova: "salvar que termina
    depois da troca de login guarda com o carimbo de quem salvou, e no banco de quem salvou" e "vale o da sessão com que a tela carregou: o
    que se muda aqui não vai para o de outra aba".
14. Levar a configuração para o Kora Printer não diz que ela não existe quando não deu para ler. Prova: "sem conseguir ler a configuração, não
    diz que ela não existe: diz o que fazer" (`ImpressaoNoKoraPrinter.test.jsx`).
15. A impressão do dia a dia não muda: vias por estação, ids que evitam papel repetido, Kora Printer e a chave de imprimir ao lançar. Prova:
    `despacho.test.js`, `motorDocumento.test.js` e `useImpressaoLancamentos`, verdes, sem expectativa alterada. `despacho.test.js` ganhou só
    o login na preparação.
16. Criar categoria depois de uma leitura vazia sem prova não apaga as outras. Prova: "criar uma categoria depois que o login volta não apaga
    as que já existiam". No código de antes sobrava só a nova.
17. Sem ler as categorias, criar, renomear e excluir ficam travados, com Tentar de novo na janela. Prova: "... é falha: a edição trava, o aviso
    diz o que fazer, e Tentar de novo resolve sem recarregar a página".
18. Criar, renomear e excluir mexem só na categoria tocada. Prova: "criar uma categoria não apaga a que outro aparelho criou nesse meio" e
    "renomear e excluir mexem só na tocada".
19. Categoria que mudou de nome lá não é desfeita aqui, e os produtos não são tocados. Prova: o grupo "a que mudou de nome lá".
20. Quem ainda não criou categoria cria a primeira. Prova: o grupo "estabelecimento que ainda não criou categoria".
21. Quem saiu do sistema enquanto a lista era gravada não mexe nos produtos com o login do próximo. Prova: "quem saiu do sistema enquanto a
    lista era gravada não mexe nos produtos nem no tipo com o login do próximo".
22. A Área Admin não mudou. Prova: os testes de `src/features/admin`, `src/features/estoque` e `src/features/fiscal` passam sem nenhuma linha
    alterada.
23. Nenhum texto novo tem travessão nem emoji. Prova: `travessaoGuard.test.js` e `emojiGuard.test.js`.

## 6. Edge cases
- **Kora Printer sem configuração na primeira impressão**, com a leitura vazia sem prova: recebe a da cópia do aparelho, como já era com a
  leitura que dá erro.
- **Valor em outro formato no banco** (texto no lugar do objeto ou da lista): é falha, e não é sobrescrito.
- **Categoria que só existe nos produtos**: não está na lista gravada. Renomear e excluir mexem só nos produtos, como antes.
- **Bloco repetível (texto, linha, espaço) quando outro aparelho criou ou tirou um antes dele**: o id muda de posição, e a comparação pode ver
  conflito onde não há. Ela recusa e pede para carregar de novo, e nunca grava errado.
- **Salvar sem ter mudado nada**: não grava, e a seção mostra o que está no banco.
- **O estabelecimento não carregou na abertura do sistema**: com alguma configuração gravada, tudo funciona no estabelecimento do login com que
  a tela carregou. Sem nenhuma, não há como provar o vazio, e o aviso manda sair e entrar de novo. É o mesmo da rodada 236.

## 7. Ordem segura de publicação
Só o deploy do app. Não há migration, e o formato gravado é o mesmo: voltar atrás é voltar o deploy. O Kora Printer instalado não precisa ser
atualizado. A proteção entre dois aparelhos vale quando os dois estão na versão nova.

## 8. O que falta para `metodos_custom`, `meios_pagamento` e `metodos_tef`
Moram em `src/context/ConfigProvider.jsx` (PR 324) e na tela de Meios de Pagamento (rodada 250). O caminho já serve sem mudança:
1. **Na abertura**, a carga lê todas as chaves de `config` numa vez só. Resposta com alguma linha já é prova. Resposta sem linha nenhuma tem de
   passar por `lerComSessaoConferida` e, sem certeza, deixar os meios de pagamento como "não carregados", sem cair no padrão nem ir para a
   cópia do aparelho.
2. **Na gravação**, trocar `gravarConfig("metodos_custom", lista)` por `mudarConfig("metodos_custom", { tenantId, daCarga, tinhaAlgo, valido:
   Array.isArray, mudar })`. Quem chama passa a mandar a mudança (incluir, editar ou tirar uma forma, achada pelo `id`), e não a lista.
3. **`meios_pagamento` e `metodos_tef`** são listas de códigos: ligar inclui, desligar tira. Só com o vazio provado a lista parte do padrão de
   fábrica.
4. **A volta ao valor anterior** quando o banco recusa continua, e a tela passa a mostrar a lista que o banco devolveu.
5. **Conflito**: a mesma forma editada nos dois aparelhos recusa. Ligar e desligar não têm conflito.

## Resultado do build (2026-12-22)
- **Vistos falhando antes, pelo motivo certo.** A reprodução, no código de antes: esperava "Cozinha, Bar" no banco e achou só "Cozinha";
  esperava "Bebidas, Massas, Sobremesas" e achou só "Sobremesas"; e a cópia do aparelho voltou ao padrão de fábrica. Dos 43 testes de tela
  novos, 40 falham no código de antes. Parte deles falha lá porque o botão ou a mensagem não existiam, e não por perda de dado. Os 3 que
  passam guardam o que não podia mudar: o estabelecimento que ainda não criou categoria e o mesmo nome novo nos dois aparelhos.
- **40 defeitos plantados de propósito**: 39 acusados de primeira. O último, o id do texto novo, ganhou um teste mais forte e passou a ser
  acusado.
- **Conferido no navegador**: a tabela da seção 3.
- 84 testes a mais. Suíte inteira verde (634 arquivos, 10025 testes), lint limpo e build limpo. Sem migration, nada em produção.

## Resíduos (registrados, fora deste item)
1. **Janela curta entre reler e gravar, entre dois aparelhos ou abas.** É a da rodada 236: quem salva no mesmo instante ainda pode perder uma
   das mudanças. **Recomendação:** uma função no banco que receba a chave, o valor lido e o novo, trave a linha (`FOR UPDATE`) e recuse se ela
   mudou, para `mudarConfig` reler e tentar de novo. Uma só serve para a Área Admin, a impressão, as categorias e os meios de pagamento, e o
   app já está pronto, porque todos gravam por `mudarConfig`.
2. **Não há tela para as chaves de quando imprimir.** Com as telas antigas fora do sistema desde 2026-11-30, ninguém liga nem desliga
   "Imprimir sozinho ao lançar o pedido", "Imprimir a conta do cliente ao fechar a comanda" e "Este computador imprime os pedidos do Palm". A
   última vale por computador: num salão com dois caixas abertos, não há como deixar ligada em um só pela tela. As chaves continuam valendo.
   **Recomendação:** religar `SecaoQuandoImprimir` em Configurações, Impressão. Ela já salva pelo caminho novo.
3. **As três telas antigas podem ser apagadas** se o dono não quiser religá-las. Seria uma limpeza, e a leitura da configuração antiga fica.
4. **Categoria renomeada com o cardápio de outro aparelho ainda aberto.** Os produtos são gravados um a um. Uma categoria que só existe nos
   produtos, renomeada nos dois ao mesmo tempo, fica com o nome de quem terminou por último.
5. **`docs/09_BACKLOG/tech-debt.md`**: o TD061 fica só com as três chaves da seção 8 e a função no banco. É da integração.
