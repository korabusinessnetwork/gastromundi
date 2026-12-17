# TD032, a faixa de taxa de outro aparelho não se perde

## 1. Escopo
Adicionar ou remover uma faixa de taxa de entrega na aba Entrega e taxas (Delivery do computador) deixa
de gravar a lista da cópia lida quando a aba abriu. A camada de dados relê a linha de `config_delivery`
na hora, aplica a mudança (adicionar ou remover uma faixa) sobre a lista lida e grava só a coluna
`faixas_taxa`. A tela passa a mostrar o que ficou gravado, com as faixas que outro aparelho salvou
nesse meio tempo.

- Leitura que falha não grava: a tela avisa "Não foi possível salvar.", a lista fica como estava e os
  campos da faixa nova continuam preenchidos, para o dono tentar de novo sem redigitar.
- Remover a faixa que outro aparelho já tirou não grava nada: a tela mostra a lista do banco e avisa
  "Essa faixa já tinha sido removida. A lista agora mostra o que está salvo."
- O botão de excluir faixa fica desligado enquanto uma gravação está em curso, como o Adicionar já
  ficava.

A regra pura `aplicarMudancaDeFaixa(faixas, mudanca)` e a função de dados
`mudarFaixaDeTaxa(tenantId, mudanca)` são novas, reexportadas por `deliveryAdmin.js`.

## 2. Fora de escopo
- Migration. A correção relê antes de gravar, sem função nova no banco. Sobra a janela entre a leitura
  e a gravação, o tempo de uma ida e volta ao banco, em vez de todo o tempo em que a aba ficou aberta.
  Fechá-la de vez pede uma função no banco que acrescente e tire a faixa na mesma instrução; fica
  registrado no comentário de `mudarFaixaDeTaxa`.
- Editar uma faixa já salva. A aba Entrega só adiciona e remove; uma ação "editar" seria código sem
  tela nenhuma que a use.
- Configurações › Delivery no computador (`DeliveryTab.jsx`) e no celular (`SecaoDelivery.jsx`). As
  "faixas" dessas telas são as janelas do horário de abertura, não as faixas de taxa: elas nunca
  gravam `faixas_taxa` (desde a Rodada 197 gravam só o horário e, quando ele governa, o `aberto`). O
  horário é um formulário que o dono vê inteiro e grava com o botão Salvar; juntar janelas de dois
  aparelhos produziria um horário que nenhum dos dois escreveu.
- Faixas repetidas. Adicionar uma faixa igual a uma que já existe continua permitido, como antes.
- A lista de faixas da aba não acompanha em tempo real o que outro aparelho grava; atualiza na próxima
  mudança de faixa ou de outro campo nesta aba, ou ao reabrir a aba.

## 3. Origem e decisões que este item honra
- Rodada 202. Item TD032 de `docs/09_BACKLOG/tech-debt.md`, achado na revisão da Rodada 197
  (`specs/delivery-grava-so-o-que-mudou.md`, que deixou as faixas fora de escopo pelo mesmo motivo).
- Confirmado no código antes da correção: `addFaixa` (`AbaEntrega.jsx`) montava
  `[...(config.faixas_taxa || []), nova]` e `removerFaixa` filtrava `config.faixas_taxa`, a cópia lida
  no `useEffect` de montagem, e as duas gravavam `{ faixas_taxa }` inteira por `atualizarConfigDelivery`.
  Nenhuma outra tela grava `faixas_taxa` (`DeliveryView.jsx` grava só `aberto`; `DeliveryTab.jsx` e
  `SecaoDelivery.jsx` gravam o horário e chaves).
- CLAUDE.md: tela não fala com o Supabase direto (a releitura mora em `features/delivery/dados/admin.js`,
  usando `carregarConfigDelivery`, com as colunas nomeadas), regra pura nasce com teste, sem travessão
  nem emoji no texto de tela.
- Decisões tomadas aqui:
  - A faixa é identificada pelo conteúdo normalizado (tipo, bairro ou CEPs ou km, e taxa), pela mesma
    `normalizarFaixaTaxa` da gravação. A faixa não tem id no banco, e o `uid` da tela (TD015) nasce a
    cada leitura e não é gravado, então não serve entre aparelhos. Dar um id gravado a cada faixa
    mudaria o formato da coluna que o servidor lê (`calcular_taxa_entrega`) e ainda precisaria do
    conteúdo para as faixas antigas, sem id.
  - Remover tira só a primeira faixa de mesmo conteúdo. Com duas faixas iguais, tirar uma deixa a outra,
    como na tela.
  - A mesma faixa com outra taxa é outra faixa: se outro aparelho trocou a taxa do Centro, remover o
    Centro antigo aqui não apaga o Centro novo.
  - Quando não há o que gravar (a faixa a remover já saiu), a camada devolve a linha lida com
    `mudou: false` e não grava. Gravar a mesma lista só mudaria `updated_at`.
  - Os campos da faixa nova só esvaziam depois de gravar. Com a releitura, a gravação pode falhar antes
    de chegar ao banco, e esvaziar antes obrigava o dono a redigitar.
  - O botão de excluir faixa fica desligado durante a gravação. Duas exclusões seguidas, cada uma
    relendo a lista antes de a outra gravar, fariam uma desfazer a outra no mesmo aparelho.
  - A linha devolvida pela gravação (ou lida, quando nada mudou) substitui a cópia da tela inteira, como
    `salvar` já fazia. O trecho comum foi para `mostrarSalvo`.

## 4. Arquivos afetados
- `src/features/delivery/regras/admin.js` (`aplicarMudancaDeFaixa`, nova)
- `src/features/delivery/dados/admin.js` (`mudarFaixaDeTaxa`, nova)
- `src/features/delivery/deliveryAdmin.js` (reexporta as duas)
- `src/features/delivery/desktop/AbaEntrega.jsx` (adicionar e remover faixa passam por
  `mudarFaixaDeTaxa`; campos esvaziam só depois de gravar; excluir desligado durante a gravação)
- `src/test/configDeliveryFalsa.js` (`banco.erroDeLeitura`, para a leitura que falha)
- Testes: `src/features/delivery/deliveryAdmin.test.js` (blocos "aplicarMudancaDeFaixa" e
  "mudarFaixaDeTaxa") e `src/features/delivery/desktop/AbaEntrega.faixasEntreAparelhos.test.jsx` (novo)

## 5. Critérios de aceite
1. Adicionar uma faixa na aba não apaga a faixa que outro aparelho pôs depois que a aba abriu, grava só
   a coluna das faixas e a tela mostra a lista gravada. Prova: "adicionar uma faixa aqui não apaga a que
   outro aparelho pôs depois que a aba abriu" (o banco fica com Centro, Vila e Jardim).
2. Remover uma faixa na aba não apaga a faixa que outro aparelho pôs depois que a aba abriu. Prova:
   "remover uma faixa aqui não apaga a que outro aparelho pôs depois que a aba abriu" (fica Jardim e
   Vila).
3. Remover a faixa que outro aparelho já tirou não grava e a tela passa à lista do banco, com o aviso.
   Prova: "remover a faixa que outro aparelho já tirou não grava e mostra a lista do banco".
4. Leitura que falha não grava, ao adicionar e ao remover; a tela avisa, a lista fica como estava e os
   campos digitados ficam. Prova: "leitura que falha não grava, avisa e guarda o que foi digitado" e
   "remover com a leitura falhando não grava nem tira a faixa da tela".
5. A regra pura adiciona no fim, remove a primeira de mesmo conteúdo (sem olhar o `uid`, com CEP
   formatado ou não, uma só entre duas iguais, outra taxa é outra faixa), devolve null quando não há o
   que gravar e não mexe na lista recebida. Prova: bloco "aplicarMudancaDeFaixa" (10 testes).
6. A camada de dados relê antes de gravar, grava só `faixas_taxa`, cria a linha do estabelecimento que
   ainda não tem, não grava com a leitura falhando nem quando a faixa a remover já saiu, e sem
   estabelecimento não lê nem grava. Prova: bloco "mudarFaixaDeTaxa" (6 testes).
7. O que já valia na Rodada 197 continua: cada caminho grava só o que mudou. Prova:
   `DeliveryView.gravacaoParcial.test.jsx` (9 testes) passa sem mudança.

## 6. Edge cases
- Estabelecimento sem a linha de configuração: a leitura não traz linha, a lista lida é vazia e a
  primeira faixa cria a linha só com `faixas_taxa`, o resto nasce com os padrões do banco.
- Outro aparelho grava no exato intervalo entre a leitura e a gravação daqui: a mudança dele se perde,
  como antes, mas a janela é de uma ida e volta ao banco e não de todo o tempo com a aba aberta.
- Faixa salva no banco com CEP sem traço e a mesma faixa na tela: a comparação normaliza as duas, e o
  Excluir acha a faixa certa.
- Faixa inválida que sobrou no banco (bairro vazio, por exemplo): continua sendo descartada na gravação
  por `sanitizarCamposConfig`, como antes.
- Modo da taxa (bairro ou CEP, ou distância): a lista lida traz faixas dos dois modos; a aba continua
  mostrando só as do modo escolhido e a gravação leva as duas, como antes.
- Usuário sem gerência: os botões de faixa não aparecem e a RLS continua barrando a escrita.

## 7. Aprovado sem ressalvas
Os 7 critérios em sim, lint sem erro e suíte verde. Sem migration e sem cenário de banco.

## Resultado da review (2026-12-17)
7 de 7 critérios em sim. Vistos falhando antes da correção, pelo motivo certo: os 5 testes da tela (a
Vila do outro aparelho sumia do banco ao adicionar e ao remover; a lista da tela ficava sem a Vila; com
a leitura falhando, a aba gravava mesmo assim e dizia "Configurações salvas.") e os 16 da regra e da
camada de dados (as funções não existiam). Depois: `npm run lint` sem nenhum problema; `npm test` 468
arquivos e 6451 testes, verde. Sem migration e sem cenário de banco.
