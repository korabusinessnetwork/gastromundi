# C11, cada tela do delivery grava só o que mudou

## 1. Escopo
A configuração do delivery (`config_delivery`, uma linha por estabelecimento) deixa de ser gravada
inteira a partir da cópia que cada tela leu. Cada caminho passa a mandar ao banco só o campo que mudou:

- o botão Abrir/Fechar delivery no topo do Delivery do computador grava só `aberto`;
- o horário automático (a reconciliação a cada 30 segundos no Delivery do computador) grava só `aberto`, e
  na virada relê a linha do banco antes de gravar: decide pelo horário e pelo `aberto` que o banco tem
  agora, e não pelos da cópia lida na montagem (revisão da Rodada 197);
- a aba Entrega e taxas grava só o que foi editado (pedido mínimo, tempo de preparo, retirada, aceite
  automático, WhatsApp, faixas de taxa, endereço e ponto de origem, cadeado do endereço). O pedido mínimo
  e o tempo de preparo gravam ao sair do campo e só se o valor mudou;
- Configurações › Delivery no computador grava só a chave tocada (publicar produto novo, desabilitar no
  cadastro) e, ao salvar o horário, só o horário e, quando o agendamento governa, o `aberto` que ele pede;
- Configurações › Delivery no celular grava o horário do mesmo jeito.

A camada de dados ganha `atualizarConfigDelivery(tenantId, campos)` e a regra pura
`sanitizarCamposConfig(campos)`. A gravação da linha inteira (`salvarConfigDelivery`) sai, para nenhuma
tela voltar a usá-la.

## 2. Fora de escopo
- Migration. A tabela já é uma linha por estabelecimento (`tenant_id` é a chave primária, 20260804) e a
  RLS (RESTRICTIVE `tenant_id = tenant_atual_id()` mais escrita para gerente e admin em `FOR ALL`,
  20260807) vale igual para a gravação parcial. Sem regra de acesso nova, não há cenário de banco.
- As faixas de taxa continuam sendo uma lista numa coluna só (`faixas_taxa`). Adicionar ou remover uma
  faixa manda a lista inteira da cópia da aba Entrega; se outro aparelho mexeu nas faixas depois que a
  aba abriu, a lista dele se perde. Resolver pede ler antes de gravar ou uma função no banco que acrescente
  e tire uma faixa; não é este achado, que trata de um campo desfazendo outro.
- O indicador Aberto ou Fechado do topo não acompanha o que outro aparelho grava a cada instante; atualiza
  na próxima virada do horário automático, na próxima gravação desta tela ou ao reabrir o Delivery. Ler a
  linha a cada 30 segundos para isso seria uma leitura por computador aberto sem nada a gravar.
- O botão Abrir/Fechar do topo não relê a linha antes de gravar. Ele só aparece quando a cópia diz que o
  automático está desligado e grava o `aberto` que o próprio botão anuncia. Se outro aparelho tiver ligado
  o automático nesse meio tempo, o servidor (`delivery_aberto_agora`) ignora o `aberto` enquanto o
  automático governa, a vitrine não muda, e a linha devolvida traz o automático ligado: o topo passa à
  etiqueta do automático e a reconciliação acerta o `aberto` pelo horário. Nenhum caso deixa a loja aberta
  sem prazo, ao contrário da virada do horário automático, que foi corrigida.

## 3. Origem e decisões que este item honra
- Rodada 197. Achado C11 da varredura de 2026-12-17 (`docs/09_BACKLOG/varredura_2026-12-17.md`), frente
  Vitrine, delivery e Console. Confirmado no código antes da correção: `alternarAberto`
  (`DeliveryView.jsx:186`) gravava `{ ...configDelivery, aberto }`, `reconciliarAuto` (`:217`) gravava
  `{ ...cfg, aberto }`, a aba Entrega gravava `{ ...config, ...extra }` (inclusive `aberto`), e
  Configurações no computador (`DeliveryTab.jsx:83` e `:111`) e no celular (`SecaoDelivery.jsx:126`)
  gravavam `{ ...config, ... }`. Todos passavam por `salvarConfigDelivery`, que fazia upsert de todos os
  campos de `sanitizarConfig`.
- CLAUDE.md, padrões: tela não fala com o Supabase direto (a gravação nova mora em
  `features/delivery/dados/admin.js`), regra pura nasce com teste (`sanitizarCamposConfig`), e nada de
  `select *` (a gravação devolve a linha com as colunas nomeadas, as mesmas da leitura).
- Decisão tomada aqui: upsert com só os campos, e não `update`. Com um objeto só, o `postgrest-js` manda
  as chaves do objeto e nada mais (conferido no código instalado, 2.119.2: o parâmetro `columns` só
  existe para lista), e o PostgREST faz `INSERT ... ON CONFLICT (tenant_id) DO UPDATE SET` apenas nessas
  colunas. Um `update` puro não gravaria nada, sem avisar, para o estabelecimento que nunca salvou o
  delivery e ainda não tem a linha (o Console só cria a linha quando o cadastro já traz endereço).
- Decisão tomada aqui: `tenant_id` vem sempre do argumento e é posto depois dos campos, e a regra pura
  descarta `tenant_id`, `updated_at` e qualquer chave que a tabela não conhece.
- Decisão tomada aqui: o pedido mínimo e o tempo de preparo só gravam ao sair do campo se o valor mudou
  em relação à última versão que o banco confirmou. A varredura apontou que o campo gravava mesmo sem
  mudança; com isso, passar pelo campo não regrava um valor que outro aparelho mudou.
- Revisão da Rodada 197 (revisor independente, ponto 1, importante): a virada do horário automático
  decidia pelo `horario` e pelo `aberto` da cópia da montagem. O servidor ignora o `aberto` enquanto
  `horario.auto` é verdadeiro, então a gravação dessa virada só mudava a vitrine quando o banco já estava
  com o automático desligado e a cópia ainda achava que estava ligado. Exemplo: o computador fica a noite
  na tela do Delivery com a cópia em automático e fechada; no feriado o dono desliga o automático no
  celular; às 18:00 o computador grava `aberto` verdadeiro, que com o automático desligado passa a valer,
  e a linha devolvida (automático desligado) faz a reconciliação parar: a loja fica aberta sem prazo.
  Antes do C11 o mesmo caso abria a loja, mas devolvia o automático ligado e fechava às 23:00. Decisão:
  quando a cópia pede mudança, a reconciliação relê a linha com `carregarConfigDelivery`, põe a linha lida
  na tela e decide de novo por ela; só grava `aberto` se a linha lida ainda tiver o automático ligado e o
  horário dela ainda pedir a mudança. Custa uma leitura só na virada, e nenhuma nos 30 segundos sem
  mudança. Se a leitura falhar ou não trouxer linha, não grava e tenta no próximo tick, como já fazia com
  a falha da gravação.
- Decisão tomada aqui: `salvarConfigDelivery` foi removida em vez de mantida ao lado da nova. Era a
  causa do defeito e ficou sem ninguém chamando; um teste prende que ela não volta a ser exportada.

## 4. Arquivos afetados
- `src/features/delivery/regras/admin.js` (`sanitizarCamposConfig`, nova)
- `src/features/delivery/dados/admin.js` (`atualizarConfigDelivery` no lugar de `salvarConfigDelivery`;
  lista de colunas da leitura reaproveitada na devolução da gravação)
- `src/features/delivery/deliveryAdmin.js` (reexporta as duas funções novas)
- `src/features/delivery/desktop/DeliveryView.jsx` (topo e horário automático gravam só `aberto`; a virada
  do horário automático relê a linha antes de decidir e gravar)
- `src/features/delivery/desktop/AbaEntrega.jsx` (grava só o que foi editado; número só se mudou)
- `src/features/configuracoes/desktop/DeliveryTab.jsx` (chave e horário)
- `src/pages/mobile/modulos/configuracoes/SecaoDelivery.jsx` (horário)
- `src/test/configDeliveryFalsa.js` (novo: banco de mentira de `config_delivery` com o upsert do
  PostgREST, só as colunas enviadas mudam)
- `src/features/delivery/deliveryAdmin.test.js` (regra pura e camada de dados)
- `src/features/delivery/desktop/DeliveryView.gravacaoParcial.test.jsx` (novo; na revisão, mais um bloco
  com o relógio falso para a virada das 18:00)
- `src/features/configuracoes/desktop/DeliveryTab.test.jsx` (novo)
- `src/pages/mobile/modulos/configuracoes/SecaoDelivery.test.jsx` (novo)

## 5. Critérios de aceite
1. Fechar a loja no topo não mexe na taxa salva na aba Entrega na mesma visita. Prova: "fechar a loja no
   topo não desfaz a taxa salva na aba Entrega" (adiciona o bairro Jardim pela aba, fecha no topo, o banco
   continua com Centro e Jardim), visto falhando antes com a lista voltando a só Centro.
2. Salvar o pedido mínimo não reabre a loja fechada no topo depois que a aba Entrega abriu. Prova: "salvar
   o pedido mínimo não reabre a loja fechada no topo", visto falhando antes com `aberto` de volta a
   verdadeiro.
3. O horário automático grava só `aberto` e não desfaz o que outro aparelho salvou entre a leitura e a
   virada. Prova: "o horário automático grava só o aberto, sem desfazer o que outro aparelho salvou",
   visto falhando antes com a taxa voltando de 12 para 5.
4. O botão do topo grava só `aberto`; a aba Entrega grava só o campo tocado (retirada não leva `aberto`
   nem as faixas); passar pelo pedido mínimo sem mudar nada não grava. Prova: os outros três testes do
   mesmo arquivo, vistos falhando antes.
5. Configurações › Delivery no computador grava só a chave tocada e, ao salvar o horário, só o horário e
   o `aberto` que ele pede; desligado o agendamento, o `aberto` nem vai. O mesmo no celular. Prova:
   `DeliveryTab.test.jsx` (3) e `SecaoDelivery.test.jsx` (2), vistos falhando antes com a taxa e o
   `aberto` da cópia velha voltando ao banco.
6. A camada de dados manda ao banco só o estabelecimento, os campos sanitizados e a hora; não aceita
   trocar o estabelecimento pelos campos; não grava nada sem estabelecimento ou sem campo conhecido;
   devolve a linha com colunas nomeadas; e a gravação da linha inteira não é mais exportada. Prova:
   `deliveryAdmin.test.js`, blocos "sanitizarCamposConfig" (5) e "atualizarConfigDelivery" (7), vistos
   falhando antes por as funções não existirem e a antiga ainda existir.
7. Na virada do horário automático, o computador decide pelo que o banco tem agora, e não pela cópia da
   montagem. Prova: bloco "o horário automático confere o banco antes de gravar (C11, revisão)", com o
   relógio falso às 17:59:50 de São Paulo e o automático das 18:00 às 23:00. "não abre a loja quando o
   automático foi desligado em outro aparelho" (o celular desliga o automático, passa das 18:00: nenhuma
   escrita, `aberto` continua falso e o topo mostra o botão Abrir delivery) e "segue a faixa nova quando o
   horário foi mudado em outro aparelho" (o celular passa a abertura para as 19:00: nenhuma escrita, a
   etiqueta mostra 19:00 às 23:00), os dois vistos falhando antes com uma escrita de `aberto` verdadeiro.
   "com o automático ainda ligado no banco, abre na virada e grava só o aberto" é o controle: prova que o
   intervalo roda no teste e que a releitura não impede a abertura devida.

## 6. Edge cases
- Estabelecimento sem a linha de configuração: o primeiro toque em Abrir delivery cria a linha só com
  `aberto`; o resto nasce com os padrões do banco (pedido mínimo 0, preparo 30, sem faixas), os mesmos
  que as telas já mostravam.
- Campo enviado vazio (pedido mínimo apagado, endereço só com espaços): vai com o valor seguro dele (0,
  `null`), como antes, e não some da gravação.
- Faixa com `uid` (chave de tela do TD015): `sanitizarCamposConfig` reconstrói cada faixa pela mesma regra
  de antes, e o `uid` morre na fronteira.
- Falha ao gravar: o topo volta ao estado anterior e avisa, a aba Entrega avisa, Configurações volta a
  chave e diz que nada mudou, como antes.
- Usuário sem gerência: os campos e botões continuam desabilitados, e a RLS continua barrando a escrita.
- Virada com a releitura falhando (sem rede, sessão caída) ou sem linha: não grava nada e tenta de novo no
  próximo tick. Não gravar é o lado seguro, porque o servidor segue o horário enquanto o automático
  governa.
- Virada em que a linha lida tem o automático desligado: a tela passa ao modo manual (botão Abrir/Fechar)
  com o `aberto` do banco, e a reconciliação para até alguém religar o automático.

## 7. Aprovado sem ressalvas
Os 7 critérios em sim, lint sem erro e suíte verde. Sem migration e sem cenário de banco.

## Resultado da review (2026-12-17)
6 de 6 critérios em sim. Vistos falhando antes da correção, pelo motivo certo: os 6 testes da tela do
Delivery (taxa voltando a só Centro, loja reaberta, corpo com as 16 colunas, gravação ao passar pelo campo,
retirada levando o `aberto` velho, taxa voltando de 12 para 5), os 5 das Configurações no computador e no
celular, e os 12 da regra e da camada de dados. Depois: `npm run lint` sem nenhum problema; `npm test` 452
arquivos e 6258 testes, verde.

## Resultado da review do ajuste (2026-12-17, revisão da Rodada 197)
7 de 7 critérios em sim. O ponto 1 do revisor procedia: conferido no código, `reconciliarAuto` decidia
por `ajusteAutomaticoAbertura(configRef.current, ...)`, a cópia da montagem, e gravava `aberto` sem olhar
o banco. Vistos falhando antes da correção, pelo motivo certo, os 2 testes novos de horário mudado em
outro aparelho (os dois com uma escrita de `aberto` verdadeiro onde não devia haver nenhuma); o teste de
controle passava antes e continua passando. Depois: `npm run lint` sem nenhum problema; `npm test` 452
arquivos e 6261 testes, verde. Sem migration e sem cenário de banco.
