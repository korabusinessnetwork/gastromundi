# Rodada 295: cancelar a venda devolve ao estoque só o que de fato saiu, sem unidade fantasma

## 1. Escopo
Defeito g2 do QA de 24/12/2026 (frente Estoque). A baixa da venda trava o saldo em zero
(`GREATEST(0, ...)` na `baixar_estoque`, `20270216`), mas `estoque_baixas_aplicadas` guardava só a
quantidade pedida. No cancelamento, o `CaixaProvider` devolvia a quantidade vendida pela `entradaEstoque`.
Com o saldo zero, a venda não tirava nada e o cancelamento punha 1: estoque sem origem, contra a regra de
`ESTOQUE.md` ("toda saída/entrada referencia origem"). O QA reproduziu do zero: Pastel cadastrado com 0,
vendido, cancelado com a senha do gerente, e o saldo foi de 0 para 1 sem nenhuma entrada, ajuste ou nota.

O que muda:

- **A baixa registra o que de fato saiu.** `estoque_baixas_aplicadas` ganha `saiu` (o que a baixa tirou do
  saldo) e `venda_id`. A `baixar_estoque` e a `baixar_estoque_subproduto` leem o saldo de antes com a linha
  travada e gravam `saiu` na linha da chave. A ordem das recusas, a chave antes do desconto, a baixa zero e
  a resposta são as mesmas. Desde o ajuste 2 da revisão, a chave que já é de outro estabelecimento é recusada
  (`23505`), em vez de passar como baixa já aplicada sem descontar nada e sem aviso.
- **A baixa da venda do balcão e do celular fica ligada à venda.** O app monta a chave fixa: o md5 de
  `venda:<id da venda>:produto:<id do produto>` no formato de uuid (`src/features/estoque/regras/chaveDaBaixa.js`),
  a mesma família da chave do delivery (`delivery:<venda>:produto:<id>`, desde a `20270306`).
  `CatalogoProvider.baixarEstoque(produto, qtd, { vendaId })` usa essa chave quando recebe a venda, e o PDV
  (`useFinalizarPagamento.js`) passa a venda em toda baixa (linha aplicada na integração; a guarda
  `baixaDaVendaNoPdvGuard.test.js` cobra). A fila sem internet guarda a chave junto e reenvia a mesma (o dreno
  não muda). O cancelamento devolve o que a venda do balcão, do celular e do delivery tirou do saldo.
- **A devolução é do banco, numa função que lê as baixas da própria venda.** `estoque_devolver_da_venda`
  (fechada ao app) acha as baixas da venda pelas chaves fixas e devolve, de cada uma, só o que saiu. A
  venda do delivery (baixa dentro da `registrar_venda_delivery`) volta pelo mesmo caminho.
- **Uma vez só.** O caminho novo da tela é `cancelar_venda_devolvendo_estoque(venda, motivo, senha)`: chama
  a `cancelar_venda_fechada` sem mudar nada nela e, se a venda foi cancelada, devolve o estoque na mesma
  transação. Cancelar de novo, a fila e a segunda aba recebem o GMC01 da própria `cancelar_venda_fechada`, e
  nada volta duas vezes. Cada baixa tem ainda no máximo uma devolução em cada estabelecimento (o índice
  único `(tenant_id, baixa_op_id)` das devoluções, ajuste 2 da revisão): a linha da devolução tem chave
  sorteada, e nenhuma linha gravada antes, por outra loja ou pela caixa com qualquer chave, impede a
  devolução ou a faz passar por já feita. A marca `baixa_cancelada` fica com a chave da baixa da venda: a
  baixa que chega depois do cancelamento com essa chave (a fila sem internet de outro aparelho) não
  desconta. Vale para toda baixa que leva a chave da venda, a do balcão e do celular incluída desde a
  linha do PDV; a do delivery nunca chega depois, porque é da mesma transação da venda.
- **A tela usa o caminho do banco, e nunca dá entrada sozinha.** O `CaixaProvider` chama a função nova; sem
  ela (PGRST202 ou 42883), a `cancelar_venda_fechada`; sem as duas, o caminho de antes da `20270203`. Em
  nenhum caminho o app chama a `entradaEstoque` no cancelamento. Quando o banco não disse quanto saiu, os
  produtos da venda vão para `pendencias.estoqueAConferir`, que a janela "Venda cancelada" já mostra
  ("pode não ter voltado ao estoque... conte e compare"). O saldo que o banco confirmou aparece na hora
  (`aplicarSaldosDoBanco`), e o histórico (aba Logs) ganha a atividade `venda:cancelar:estoque` com o que
  voltou, o que não tinha saído, o que já tinha voltado e o que conferir.

## 2. Fora de escopo
- Corrigir os cancelamentos feitos antes desta rodada. Ficam como resíduo, com a consulta que os acha
  (seção "Resíduos").
- O aviso "produto sem estoque" para quem não controla estoque (TD020, resíduo de decisão de produto).
- O formato do que `cancelarVendaFechada` devolve: continua `{ error, notaAutorizada, autorizadoPor,
  pendencias: { financeiroNaoCancelado, estoqueNaoDevolvido } }`, e `estoqueAConferir` só entra quando há o
  que conferir (a rodada 293 lê esse retorno para mostrar "Venda cancelada").
- A `cancelar_venda_fechada`, a `entrada_estoque` e as outras entradas (nota, ajuste com senha, planilha).
- A devolução do subproduto do combo: continua sem voltar (a regra; não há entrada de subproduto).
- A chamada da baixa no PDV (`src/features/pdv/hooks/useFinalizarPagamento.js`), que é de outra frente: a
  linha que passa a venda para a baixa está descrita em "Fora do território" e é do integrador.
- O caminho do delivery feito pelo app (`useAvancarPedidoDelivery`, banco antes da `20270306`): esta
  migration exige a `20270306`, e com ela a baixa do delivery é do banco.
- `src/types/database.ts` (do integrador): ganha as colunas `saiu`, `venda_id` e `baixa_op_id` (esta desde o
  ajuste 2) e as duas funções novas.
- Aplicar a migration no Supabase, notas de atualização, backlog e histórico do loop.

## 3. Origem e decisões
- Rodada 295. Defeito g2 do QA de 24/12/2026 (`qa/frentes/estoque.md`). Relacionado: TD037 (a devolução
  morava no app, fora da função do banco) e TD039 item 1 ("o estoque sobe sem ter descido").
- Visto falhando antes da correção, pelo motivo certo: no banco dos cenários, sem a migration, o cenário 174
  caiu em "FALHOU: 1. a baixa com saldo zero registra que nada saiu do saldo (o defeito: guardava só a
  quantidade pedida)". No vitest, os 13 testes novos e reescritos do cancelamento falharam (o app chamava a
  `entrada_estoque` e não conhecia a função nova), os 3 da baixa ligada à venda falharam (a chave era
  aleatória), e as regras puras não carregavam (os módulos não existiam).
- **Quem escreve e quem lê `estoque_baixas_aplicadas`** (conferido antes de mudar o que ela guarda):
  escrevem a `baixar_estoque`, a `baixar_estoque_subproduto` e a `entrada_estoque` (esta também pela
  `importar_nota_fiscal` e pela `registrar_venda_delivery`, que chama as duas baixas). Leem só os cenários
  de banco 96 (contagem das chaves do delivery), 102 e 107 (a chave recusada não fica marcada), os tipos do
  app e o comentário da guarda de índices. Nenhum relatório, Jarvas ou tela soma a tabela. As colunas novas
  são nulas por padrão e a ordem das gravações não mudou: os três cenários seguem verdes.
- **Decisões tomadas aqui:**
  - **`saiu` é o saldo de antes menos o de depois**, lido com a linha travada (`SELECT ... FOR UPDATE`):
    igual à quantidade pedida quando havia saldo, menor quando o saldo travou em zero, zero quando a linha
    do produto não é deste estabelecimento. Nulo nas baixas de antes da migration.
  - **A chave fixa vem do app**, porque a baixa do balcão roda depois de a venda ser gravada, com a fila sem
    internet no meio; nada no banco liga a baixa à venda de outro jeito sem adivinhar por horário. O app e o
    banco fazem a mesma conta (md5 em UTF-8, formato de uuid); a guarda é o teste de `chaveDaBaixa` contra o
    md5 do Node e o valor que o Postgres dá (o mesmo no cenário 174, bloco 11).
  - **A devolução acha as baixas pelos produtos da venda e por todos os produtos do estabelecimento**: os da
    venda vêm do item, da composição do combo e das escolhas (`venda_itens.composicao`, número ou texto); os
    do estabelecimento cobrem a venda cuja composição não foi gravada (acima do teto, ou quantidade estranha)
    e o complemento ligado a produto no delivery. Só conta a baixa deste estabelecimento, do mesmo produto
    da chave e com `tipo = 'baixa'`.
  - **A marca da baixa que ainda não chegou** (`tipo = 'baixa_cancelada'`, quantidade 0, `saiu` 0, com a
    venda) é gravada com a chave do balcão de cada produto da venda, com `ON CONFLICT DO NOTHING`: onde a
    baixa já existe, ela fica como está; a baixa que está sendo gravada ao mesmo tempo é esperada e entra na
    leitura. A baixa do delivery nunca chega depois, porque é da mesma transação da venda. A marca só pega
    a baixa que leva a chave da venda: a do balcão e do celular só leva depois da linha do PDV.
  - **A devolução que falhar não desfaz o cancelamento**: a venda fica cancelada, a resposta traz
    `estoque: { falhou: true, codigo: <SQLSTATE> }` (sem a mensagem do erro), e a tela manda conferir todos
    os produtos da venda. Desfazer o cancelamento deixaria a venda impossível de cancelar enquanto o defeito
    durasse. Desde o ajuste 1, a falha não fica escondida: o app manda para o registro de erros
    (`reportarInconsistencia`, com o código), e o banco grava a mensagem só no log dele (`RAISE LOG`).
  - **O produto que perdeu a linha de estoque depois da venda** não recebe devolução (não há onde pôr), a
    chave da devolução não fica gravada, e ele vai para conferir.
  - **`cancelar_venda_fechada` fica como está**: a aba aberta antes do deploy continua cancelando por ela.
  - **Sem a resposta do banco sobre o estoque, nada volta sozinho.** O caminho seguro não cria unidade: o
    pior caso é pedir para conferir o que de fato voltou.
  - **O produto da venda que o banco não achou** (a venda de antes desta versão, ou a baixa que ainda está
    na fila de outro aparelho) vai para conferir com a quantidade da conta do app (`estoqueDaVenda` e a
    conversão do cadastro); o que o banco não sabe quanto saiu vai com a quantidade pedida na baixa.
- CLAUDE.md: tela não fala com o Supabase (`src/features/caixa/dados/vendas.js`), regras puras com teste
  (`src/features/estoque/regras/chaveDaBaixa.js` e `devolucaoDaVenda.js`), segurança multi-estabelecimento
  (tudo recortado por `tenant_atual_id()`; a função da devolução fechada ao app; a função nova só para
  `authenticated`, com `search_path` fixo), migration idempotente que termina avisando o vigia, sem
  travessão nem emoji no texto de tela.

## 4. Arquivos afetados
- `supabase/migrations/20270412_estoque_devolve_o_que_saiu.sql` (nova; era a `20270344` até o ajuste 2):
  colunas `saiu`, `venda_id` e `baixa_op_id` com a verificação de `saiu`; o índice único
  `estoque_baixas_aplicadas_uma_devolucao_por_baixa`; `baixar_estoque` e `baixar_estoque_subproduto`
  registrando o que saiu e recusando a chave de outro estabelecimento;
  `estoque_devolver_da_venda(text)` (fechada ao app); `cancelar_venda_devolvendo_estoque(text, text, text)`
  (só `authenticated`); conferência das permissões; `vigia_aceitar`.
- `scripts/cenarios-banco/174-estoque-devolve-o-que-saiu.sql` (novo; era o 170 até o ajuste 2 e o 173 até a integração) e
  `scripts/cenarios-banco/rodar.sh` (a migration na lista do "aplica duas vezes").
- `src/features/estoque/regras/chaveDaBaixa.js` e teste (novos): md5 e a chave da baixa da venda.
- `src/features/estoque/regras/devolucaoDaVenda.js` e teste (novos): leitura da resposta do banco e frase
  do histórico.
- `src/context/CatalogoProvider.jsx`: `baixarEstoque(produto, qtd, { vendaId })` com a chave da venda.
- `src/features/caixa/dados/vendas.js`: `cancelarVendaDevolvendoEstoqueNoBanco`.
- `src/context/CaixaProvider.jsx`: o cancelamento pela função nova, com os recuos; sem `entradaEstoque`; o
  saldo confirmado na tela; a atividade `venda:cancelar:estoque`.
- `src/context/AppContext.vendaCancelamento.test.jsx` e `src/context/AppContext.estoqueIdempotencia.test.jsx`.
- `docs/03_REGRAS_DE_NEGOCIO/ESTOQUE.md` (Exceções, o trecho desta rodada).

## 5. Critérios de aceite
1. A baixa com saldo zero registra que nada saiu, e cancelar a venda não põe unidade nenhuma no estoque; a
   resposta diz que o produto não voltou porque não tinha saído. Prova: cenário 174, bloco 1 (a segunda
   conferência é a que falhou antes da migration); vitest "a venda feita com o saldo zero não põe unidade
   nenhuma no estoque, e a janela fecha sem pendência" e `devolucaoDaVenda` "o defeito do QA".
2. Com saldo, a baixa registra o que saiu e o cancelamento devolve isso, com o saldo e o mínimo de agora e
   a devolução gravada com a venda. Prova: cenário 174, bloco 2; vitest "o estoque volta pelo banco, na mesma
   chamada que cancela, e o saldo confirmado aparece na hora".
3. A baixa que tirou só parte devolve só essa parte, mesmo com entrada de mercadoria depois. Prova: cenário
   173, bloco 3.
4. Combo e escolhas da venda do balcão: cada produto volta pelo que a baixa dele tirou; o que não saiu não
   volta; o subproduto do combo não volta. Prova: cenário 174, bloco 4; vitest "o banco devolve o principal,
   o outro produto do combo e as escolhas, e nada fica para conferir".
5. Uma vez só: cancelar de novo é recusado com GMC01 e não devolve; a devolução repetida por dentro não soma;
   a baixa da fila que chega depois do cancelamento com a chave da venda não desconta. Prova: cenário 174,
   bloco 5; vitest
   "cancelar de novo (GMC01 da função nova) não devolve nada e pede para conferir, como antes".
6. A venda do delivery volta pelo mesmo caminho, com combo, e o subproduto não volta. Prova: cenário 174,
   bloco 6.
7. A venda sem baixa ligada e a baixa de antes da migration não devolvem nada sozinhas e vão para conferir.
   Prova: cenário 174, bloco 7; vitest "venda antiga, gravada sem a composição e sem baixa ligada" e
   "produto que o banco não sabe quanto saiu vira pendência a conferir, com o nome".
8. Outro estabelecimento não cancela nem recebe nada; a baixa forjada em outra loja com a chave da venda não
   volta. Prova: cenário 174, bloco 8.
9. Senha errada, garçom e mensalidade bloqueada não cancelam nem devolvem; a função da devolução fica fechada
   ao app; o visitante não chama o cancelamento. Prova: cenário 174, bloco 9; a conferência no fim da
   migration.
10. A baixa do subproduto também registra o que saiu. Prova: cenário 174, bloco 10.
11. A chave que o app calcula é a que o banco refaz. Prova: `chaveDaBaixa.test.js` (md5 do Node e o valor
    do Postgres) e cenário 174, bloco 11.
12. A venda que não foi cancelada não devolve; o produto sem a linha de estoque vai para conferir, sem
    devolução gravada. Prova: cenário 174, bloco 12.
13. A baixa da venda leva a chave da venda e do produto, a mesma no reenvio da fila e no Receber repetido;
    sem a venda, uma chave nova. Prova: vitest "AppContext, a baixa da venda ligada à venda (rodada 295)".
14. Em nenhum caminho o app dá entrada no cancelamento: sem a função nova, sem as duas funções e com a
    devolução que falhou, os produtos vão para conferir. Prova: vitest "banco sem a 20270412...", "banco
    antes da 20270203..." e "a devolução que falhou no banco...".
15. O retorno mantém o formato que a janela lê. Prova: vitest "sem nota autorizada, o retorno diz que não há
    nota para cancelar" (igualdade exata, inalterado) e os novos com `toEqual`.
16. O histórico diz o que voltou, o que não tinha saído e o que conferir. Prova: vitest "o que voltou fica no
    histórico, com a quantidade" e o do critério 1; `fraseDaDevolucao`.
17. A migration aplica duas vezes sem erro. Prova: `rodar.sh`, lista do fim.

## 6. Edge cases
- Venda com o mesmo produto em dois itens: uma baixa só, somada (`estoqueDaVenda`), e uma devolução só.
- Combo flexível sem item principal (`product_id` nulo): os produtos vêm das escolhas da composição.
- Composição acima do teto ou com quantidade estranha (gravada nula): a devolução ainda acha as baixas pelas
  chaves de todos os produtos do estabelecimento; a marca da baixa atrasada só cobre os produtos que a venda
  registra.
- Produto excluído depois da venda: sem linha de estoque, vai para conferir.
- Fração (kg, litro): `saiu` guarda a fração exata; a tela mostra com vírgula (`fmtQtd`).
- Duas abas cancelando ao mesmo tempo: a trava da venda na `cancelar_venda_fechada` serializa; a segunda
  recebe GMC01 e a janela pede para conferir, sem devolver.
- Cancelamento enquanto a baixa da mesma venda está sendo gravada: a marca espera a baixa terminar
  (conflito na mesma chave), e a leitura que vem depois já a vê.
- Troca de estabelecimento na aba durante a resposta: o saldo confirmado não é aplicado na tela do outro.
- Baixa de produto de outra loja pela venda: a trava da `20270208` recusa, nada é registrado.
- Chave de baixa que já é de outro estabelecimento (só quem souber o id de uma venda de outra loja a
  ocupa antes): a baixa é recusada com `23505` e o alerta "baixa recusada", e o cancelamento manda conferir
  (ajuste 2).
- Linha plantada com a chave de antes da devolução, por outra loja ou pela caixa: não alcança a devolução,
  que tem chave sorteada e é única por estabelecimento e baixa (ajuste 2).

## 7. Ordem segura de publicação
1. **O app desta rodada primeiro, junto com a linha do PDV** descrita em "Fora do território" (sem ela, a
   venda do balcão e do celular continua com a chave aleatória, e o cancelamento dela manda conferir em vez
   de devolver; nunca cria unidade). Entre o deploy e a migration, o app novo recebe PGRST202 da função
   nova, cancela pela `cancelar_venda_fechada` e manda conferir os produtos da venda, sem dar entrada.
2. **Logo depois, a migration** `20270412_estoque_devolve_o_que_saiu.sql`. As baixas feitas antes dela ficam
   com `saiu` nulo: o cancelamento delas manda conferir.
3. Pedir para **tocar em "Atualizar" no aviso de versão nova** em todo aparelho que estava aberto antes do
   deploy (ou fechar todas as janelas do app e abrir de novo). **Só recarregar não troca a versão**: o app é
   PWA com atualização por aviso (`registerType: 'prompt'`), e na recarga o service worker antigo continua
   servindo o código velho (ajuste 2, achado A-2). Até a atualização ser aplicada, a aba velha continua
   cancelando pela `cancelar_venda_fechada` e dando entrada da quantidade vendida, com o defeito. O PDV aberto
   o turno inteiro e o celular instalado são os que mais demoram.
4. Na ordem inversa (migration antes do app), o app velho segue como hoje (com o defeito), e as baixas dele
   já registram o que saiu; nada quebra.
5. Conferência em produção, só lendo: `saiu` aparecendo nas baixas novas e a consulta dos resíduos.

## Resultado do build (2026-12-24)
17 de 17 critérios em sim, com a ressalva do PDV (seção "Fora do território"): sem a linha de lá, os
critérios 2 a 5 valem para a venda do delivery e, na venda do balcão e do celular, o cancelamento manda
conferir em vez de devolver. Vistos falhando antes da correção, pelo motivo certo: o cenário 174, sem a
migration, parou em "FALHOU: 1. a baixa com saldo zero registra que nada saiu do saldo (o defeito: guardava
só a quantidade pedida)"; no vitest, 13 testes do cancelamento (a entrada pelo app, a função nova
inexistente) e 3 da baixa ligada à venda (chave aleatória); as regras novas não carregavam. No cenário 8,
a baixa de produto de outra loja é recusada pela trava da `20270208`, e a conferência foi escrita assim.
Testes novos: 34 no vitest (8 em `chaveDaBaixa`, 15 em `devolucaoDaVenda`, 5 da baixa ligada à venda e 6
do cancelamento), mais 5 do cancelamento reescritos para o caminho novo e 2 com a chamada conferida pelo nome
novo; e 49 conferências no cenário 174.
`npm run lint` sem erro; `npm run build` limpo; `npm run cenarios-banco` 2844 conferências, 0 falhas, com a
migration nova aplicando duas vezes. `npm test`: 11333 de 11338 verdes; das 5 falhas, 4 são tempo esgotado
de 5 segundos com a máquina carregada (carga 34), que passam com mais tempo e não tocam no que esta rodada
mudou, e 1 é a guarda do nome das migrations: o número reservado `20270344` não é data de calendário
(março tem 31 dias), e a guarda `migrationsNomeGuard` exige data real. O número foi mantido porque é o
reservado; renumerar ficou com o integrador, e foi feito no ajuste 2 (`20270406`).

## Resíduos
- **Cancelamentos de antes não foram corrigidos.** O caminho de antes deu entrada (`entrada_estoque`, tipo
  `entrada`) de cada produto da venda logo depois de cancelar. A consulta em "A consulta dos cancelamentos de
  antes", no fim desta seção, só de leitura, lista cada produto que recebeu entrada logo depois do
  cancelamento. **Todo produto da lista precisa ser contado**: a consulta não sabe qual era o saldo na hora
  da venda, e nenhuma coluna dela diz que a devolução estava certa. Corrigir é decisão do dono, produto a
  produto, pelo ajuste de saldo com senha (que deixa a trilha).
- **Vendas feitas antes do deploy e canceladas depois**: a baixa delas tem chave aleatória; nada volta
  sozinho e a janela manda conferir.
- **Abas abertas antes do deploy**: cancelam pelo caminho de antes, com o defeito, até a versão nova ser
  aplicada: alguém tocar em "Atualizar" no aviso de versão nova, ou todas as janelas do app serem fechadas.
  Recarregar não basta (o service worker antigo serve o código velho na recarga; ajuste 2, achado A-2).
- **A baixa feita antes da migration** (com o app novo ou o velho) não tem `saiu`: o cancelamento dela manda
  conferir com a quantidade pedida.
- **A baixa que ainda está na fila quando a venda é cancelada em outro aparelho**: com a chave da venda, a
  marca impede que ela desconte, e a janela manda conferir o produto (o app não sabe que a baixa não chegou).
  Sem a linha do PDV, a do balcão e do celular tem chave aleatória e ainda desconta ao chegar, e como o
  cancelamento dela não devolve nada, o saldo fica abaixo do real pela quantidade dessa baixa (na `main`, a
  entrada do cancelamento compensava). A janela manda conferir o produto, mas a contagem feita antes de a
  baixa chegar não pega a diferença. A janela entre a venda subir e a baixa subir é curta, e a guarda do PDV
  impede ir para produção sem a linha.
- **Subproduto do combo não volta** no cancelamento (regra mantida).
- **A venda que já estava cancelada** (GMC01 ou o tempo real) continua pedindo para conferir todos os
  produtos dela, como antes: o app não sabe se quem cancelou devolveu.
- **A marca da baixa atrasada só cobre os produtos que a venda registra**: com a composição do combo
  gravada nula (acima do teto), a baixa atrasada de um produto do combo ainda desconta depois do
  cancelamento.
- **Sem a linha do PDV** (fora do território), a venda do balcão e do celular não fica ligada à baixa, e o
  cancelamento dela manda conferir em vez de devolver. A guarda `baixaDaVendaNoPdvGuard.test.js` reprova a
  suíte até a linha entrar, para o app desta rodada não ir para produção sem ela.
- **A chave de `estoque_baixas_aplicadas` continua uma só para todos os estabelecimentos** (`op_id`, chave
  primária desde a `20260830`), e a caixa grava a chave que quiser pela `baixar_estoque` e pela
  `entrada_estoque`. Desde o ajuste 2, isso não alcança a devolução (chave sorteada, unicidade por
  estabelecimento), e a baixa que chega com uma chave de outro estabelecimento é recusada com aviso. Sobra:
  quem souber o id de uma venda de outra loja (uuid aleatório, que não aparece fora da loja) pode ocupar
  antes a chave da baixa dela; a baixa daquela loja é recusada e avisa (o alerta "baixa recusada" do
  Jarvas), e o cancelamento manda conferir. A solução de raiz é a chave única passar a ser
  `(tenant_id, op_id)`: mexe na chave primária de uma tabela de produção (a coluna `tenant_id` aceita nulo
  desde a `20260830`, e daqui não dá para conferir se há linhas assim) e na `entrada_estoque`, de outra
  rodada; fica para decisão do dono (registrar no backlog na integração).

### A consulta dos cancelamentos de antes
Só de leitura. Uma linha por produto de venda cancelada que recebeu entrada com chave (`tipo = 'entrada'`)
entre 1 minuto antes e 10 minutos depois do cancelamento: é o rastro do caminho de antes, que dava entrada
da quantidade vendida logo depois de cancelar. A devolução do caminho novo é `tipo = 'devolucao'` e não
entra. Como ler as colunas:

- `entrou_perto_do_cancelamento` e `entrou_em`: a entrada achada na janela. Qualquer entrada com chave do
  produto nesses minutos cai aqui, e não só a do cancelamento: a entrada dada à mão pela `entrada_estoque`
  (a tela de Estoque antes da `20270211`, o recuo dela no banco sem a `ajustar_estoque`, ou a própria API)
  também aparece. Por isso a contagem confirma cada linha.
- `nada_entrou_antes_da_venda`: verdadeiro quando nenhuma entrada com chave, ajuste com senha, planilha ou
  nota pôs saldo no produto antes da venda. Aí o saldo estava em zero, a venda não tirou nada, e o que
  voltou é quase certamente uma unidade sem origem; essas linhas vêm primeiro. **Falso não quer dizer que
  a devolução estava certa**: o caso mais comum numa loja em uso, o produto que já teve entrada e estava
  esgotado quando foi vendido, fica falso. O saldo gravado direto na tabela antes da `20270211` também não
  deixa trilha.
- `nota_no_mesmo_minuto`: verdadeiro quando há nota (`estoque_entradas`) do mesmo produto no mesmo minuto da
  entrada achada; essa entrada pode ser a da nota, e não a do cancelamento. A `importar_nota_fiscal` de hoje
  (`20261124`) chama a `entrada_estoque` sem chave, e entrada sem chave não grava linha em
  `estoque_baixas_aplicadas` (`20270216`, `IF p_op_id IS NOT NULL`): a nota importada por ela não cai na
  janela. A coluna cobre a nota que tenha dado entrada com chave por outro caminho; essas linhas vêm por
  último.

Conferida no cenário de banco 174, bloco 14, que roda esta consulta exatamente como está aqui
(`consulta-do-doc.sh`). A limpeza periódica de `estoque_baixas_aplicadas` (90 dias, comentário da
`20260830`) apaga a trilha das devoluções mais velhas, se estiver ligada.

```sql
WITH canceladas AS (
  SELECT v.tenant_id, v.id AS venda_id, v.comanda, v.at AS vendida_em, v.cancelada_em
    FROM public.vendas v
   WHERE v.cancelada IS TRUE
     AND v.cancelada_em IS NOT NULL
), produtos_da_venda AS (
  SELECT DISTINCT c.*, x.produto_id
    FROM canceladas c
    JOIN public.venda_itens i ON i.venda_id = c.venda_id AND i.tenant_id = c.tenant_id
    CROSS JOIN LATERAL (
      SELECT i.product_id AS produto_id
      UNION ALL
      SELECT CASE WHEN (p ->> 'id') ~ '^[0-9]{1,18}$' THEN (p ->> 'id')::bigint END
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(i.composicao -> 'produtos') = 'array' THEN i.composicao -> 'produtos' ELSE '[]'::jsonb END) p
      UNION ALL
      SELECT CASE WHEN (e ->> 'produtoId') ~ '^[0-9]{1,18}$' THEN (e ->> 'produtoId')::bigint END
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(i.composicao -> 'escolhas') = 'array' THEN i.composicao -> 'escolhas' ELSE '[]'::jsonb END) e
    ) x
   WHERE x.produto_id IS NOT NULL
)
SELECT t.nome AS estabelecimento,
       d.venda_id, d.comanda, d.vendida_em, d.cancelada_em,
       d.produto_id, p.name AS produto,
       b.qtd AS entrou_perto_do_cancelamento, b.aplicada_em AS entrou_em,
       e.quantidade AS saldo_hoje,
       NOT EXISTS (SELECT 1 FROM public.estoque_baixas_aplicadas be
                    WHERE be.tenant_id = d.tenant_id AND be.produto_id = d.produto_id
                      AND be.tipo = 'entrada' AND be.aplicada_em < d.vendida_em)
       AND NOT EXISTS (SELECT 1 FROM public.estoque_ajustes a
                        WHERE a.tenant_id = d.tenant_id AND a.produto_id = d.produto_id AND a.created_at < d.vendida_em)
       AND NOT EXISTS (SELECT 1 FROM public.estoque_entradas n
                        WHERE n.tenant_id = d.tenant_id AND n.product_id = d.produto_id AND n.created_at < d.vendida_em)
         AS nada_entrou_antes_da_venda,
       EXISTS (SELECT 1 FROM public.estoque_entradas n
                WHERE n.tenant_id = b.tenant_id AND n.product_id = b.produto_id
                  AND n.created_at BETWEEN b.aplicada_em - interval '1 minute' AND b.aplicada_em + interval '1 minute')
         AS nota_no_mesmo_minuto
  FROM produtos_da_venda d
  JOIN public.estoque_baixas_aplicadas b
    ON b.tenant_id = d.tenant_id
   AND b.produto_id = d.produto_id
   AND b.tipo = 'entrada'
   AND b.aplicada_em BETWEEN d.cancelada_em - interval '1 minute' AND d.cancelada_em + interval '10 minutes'
  LEFT JOIN public.products p ON p.id = d.produto_id AND p.tenant_id = d.tenant_id
  LEFT JOIN public.estoque e ON e.produto_id = d.produto_id AND e.tenant_id = d.tenant_id
  LEFT JOIN public.tenants t ON t.id = d.tenant_id
 ORDER BY nada_entrou_antes_da_venda DESC, nota_no_mesmo_minuto, d.cancelada_em DESC;
```

## Ajuste 1 da revisão (2026-12-24)
A revisão independente pediu um ponto obrigatório e quatro menores. Cada um foi conferido no código.

### O que foi pedido e o que foi feito
1. **Obrigatório: sozinha, esta entrega piora a venda do balcão e do celular.** Confirmado:
   `useFinalizarPagamento.js:274` chama `baixarEstoque(prodId, qtdEstoque)` sem a venda, a chave da baixa
   fica aleatória, a `estoque_devolver_da_venda` responde `sem_baixa`, e todo cancelamento do balcão e do
   celular manda conferir. Na `main`, o cancelamento dessas vendas com saldo maior que zero devolvia sozinho;
   com esta rodada sem a linha do PDV, não devolve nada, e o saldo fica baixo a cada cancelamento. O arquivo é
   de outra frente (`src/features/pdv/**`, fora do território), então a linha continua com quem integra, no
   mesmo merge e no mesmo deploy. O que mudou aqui:
   - **Guarda que reprova a suíte enquanto o PDV não passar a venda**:
     `src/features/estoque/regras/baixaDaVendaNoPdvGuard.test.js` lê o `useFinalizarPagamento.js` e exige que
     toda chamada `baixarEstoque(...)` leve `{ vendaId: sale.id }`. É `sale.id`, e não o `vendaId` que o
     checkout manda: o PDV rápido do celular não manda nenhum, e a venda dele ganha o id dentro do hook.
     Vista falhando agora, pelo motivo certo (`useFinalizarPagamento.js:274`), e vista passando com a linha
     aplicada de teste e desfeita em seguida; com a linha, 7 testes de `useFinalizarPagamento.test.jsx` caem
     nas asserções `toHaveBeenCalledWith("1", 1)` e parecidas, que quem integra ajusta (seção "Fora do
     território").
   - **ESTOQUE.md e a seção 1 deste spec deixaram de dar o balcão e o celular como ligados à venda**: hoje a
     devolução automática vale para o delivery, e o balcão e o celular mandam conferir até a linha entrar. O
     cabeçalho da migration foi corrigido no mesmo sentido.
2. **Menor: o nome da migration reprova a `migrationsNomeGuard`.** Confirmado (1 falha). O número
   `20270344` era o reservado para esta rodada, e a tarefa proibia usar outro: ficou com quem integra renomear
   para uma data real livre depois da `20270330` e da `20270306` (feito no ajuste 2: `20270406`).
3. **Menor: a falha da devolução ficava escondida.** Confirmado. Agora:
   - a `cancelar_venda_devolvendo_estoque` responde `estoque: { falhou: true, codigo: <SQLSTATE> }`, sem a
     mensagem, e grava a mensagem só no log do banco (`RAISE LOG`, que não é enviado a quem chamou);
   - o `CaixaProvider`, quando `estoqueDoBanco.falhou`, chama `reportarInconsistencia("devolução do estoque
     falhou no banco", { acao: "cancelarVendaFechada", tabela: "estoque", venda_id, codigo })`. O código
     vem cortado em 5 caracteres, nulo quando não é texto (o banco desta rodada antes do ajuste não manda).
4. **Menor: o comentário da `entradaEstoque` em `CatalogoProvider.jsx` ficou errado.** Confirmado e
   corrigido: o cancelamento não usa mais a `entradaEstoque`, que sobra só como recuo da entrada com senha no
   banco sem a `ajustar_estoque`. O motivo que o TD037 dava para o caixa ter a `entrada_estoque` sem senha
   acabou; fechar a função para gerente e admin é decisão do dono, e registrar isso no TD037 fica com quem
   integra (o backlog é da integração). Fechá-la também faria a aba aberta antes do deploy cair no aviso "não
   voltou, dê entrada" em vez de criar unidade.
5. **Menor: a consulta dos resíduos.** Os dois desvios foram tratados em "A consulta dos cancelamentos de
   antes": (1) a marca virou `nada_entrou_antes_da_venda`, o nome do que ela mede, e o texto diz que falso
   não quer dizer certo e que todo produto da lista precisa ser contado; (2) a nota no mesmo minuto ganhou a
   coluna `nota_no_mesmo_minuto`, em vez de sair da junção (a coincidência de minuto não prova que a linha
   era da nota, e esconder uma devolução de verdade seria pior). **Discordância parcial, com prova**: a
   `importar_nota_fiscal` de hoje não cai na janela, porque chama a `entrada_estoque` com a chave nula
   (`20261124`, linha 132), e a `entrada_estoque` só grava linha em `estoque_baixas_aplicadas` quando
   recebe chave (`20270216`, `IF p_op_id IS NOT NULL`). O que cai de verdade na janela sem ser devolução é a
   entrada dada à mão com chave (a tela de Estoque antes da `20270211`, o recuo dela, a própria API); o texto
   da consulta diz isso. A consulta agora roda no cenário 174, bloco 14, exatamente como está no spec.

### Critérios de aceite novos
18. Enquanto o PDV não passar `{ vendaId: sale.id }` na baixa, a suíte reprova, apontando a linha; com a
    linha, a guarda passa. Prova: `baixaDaVendaNoPdvGuard.test.js` (vista falhando agora em
    `useFinalizarPagamento.js:274` e passando com a linha aplicada de teste).
19. ESTOQUE.md, a seção 1 deste spec e o cabeçalho da migration não dão a venda do balcão e do celular como
    ligada à baixa enquanto a linha do PDV não entrar. Prova: leitura dos três trechos.
20. A devolução que falha deixa a venda cancelada, não devolve nada e responde o código do erro, sem a
    mensagem; a mensagem fica só no log do banco. Prova: cenário 174, bloco 13 (visto falhando antes da
    mudança na migration: "FALHOU: 13. a devolução que falhou deixa a venda cancelada e responde o código do
    erro"); a linha `LOG:` conferida no log do Postgres dos cenários.
21. A devolução que falhou vai para o registro de erros da equipe, com o código, e a que deu certo, ou o
    banco sem a função nova, não reportam nada. Prova: vitest "a devolução que falhou no banco é reportada à
    equipe...", "...num banco que ainda não manda o código..." e "a devolução que deu certo, e o banco sem a
    função nova, não reportam nada" (os dois primeiros vistos falhando antes: `reportarInconsistencia` não
    era chamada).
22. A consulta dos cancelamentos de antes acha o caso do defeito no topo, lista também o produto que já tinha
    tido entrada (com a marca falsa), marca a entrada com nota no mesmo minuto e deixa de fora a devolução do
    caminho novo e a venda não cancelada. Prova: cenário 174, bloco 14 (antes do ajuste, a consulta não
    estava no formato que o bloco lê, e o bloco parou em erro).
23. O comentário da `entradaEstoque` diz o que ela faz hoje. Prova: `CatalogoProvider.jsx`, acima da
    `registrarEntradaNoEstoque`.

### Resultado do ajuste
Critérios 18 a 23 em sim. O critério 18 é, de propósito, uma falha da suíte até a linha do PDV entrar.
Vistos falhando antes, pelo motivo certo: a guarda do PDV em `useFinalizarPagamento.js:274`; os dois testes
do reporte (`reportarInconsistencia` não era chamada); o cenário 174 parou em "FALHOU: 13. a devolução que
falhou deixa a venda cancelada e responde o código do erro" antes da mudança na migration, e o bloco 14 parou
em erro antes de a consulta estar no formato novo.
Testes novos: 5 no vitest (2 da guarda e 3 do reporte) e 7 conferências no cenário 174 (3 no bloco 13 e 4
no bloco 14), que passa a ter 56.
`npm run lint` sem erro; `npm run build` limpo; `npm run cenarios-banco` 2851 conferências, 0 falhas, com a
20270344 aplicando duas vezes; a linha `LOG:` da devolução que falhou conferida no log do Postgres dos
cenários, sem a mensagem na resposta. `npm test`: 11341 de 11343 verdes, 698 arquivos; as 2 falhas são as
duas que ficam com quem integra: a guarda do nome da migration (`20270344` não é data de calendário) e a
guarda nova do PDV (a linha `{ vendaId: sale.id }`).

## Ajuste da revisão (ajuste 2, 2026-12-24)
Vieram dois pontos menores da revisão do ajuste 1, quatro achados confirmados pela revisão de segurança (S-1 e
B-01 obrigatórios, A-1 e A-2) e a orientação do integrador. Cada ponto foi conferido no código antes de mexer.

### Primeiro: a `main` e os números novos
- **Merge da `origin/main`** (a rodada 290, regras de acesso das vendas, com a migration `20270405` e o
  cenário `170-vendas-rls-sem-custo-por-linha.sql`). O único conflito foi a lista do "aplica duas vezes" em
  `scripts/cenarios-banco/rodar.sh`; ficaram os dois trechos.
- **Migration renumerada**: `20270344_estoque_devolve_o_que_saiu.sql` virou
  `20270406_estoque_devolve_o_que_saiu.sql` (`git mv`), com o `vigia_aceitar`, a lista do `rodar.sh` (depois
  da `20270405`), os comentários do app e dos testes, este spec e o `ESTOQUE.md` (`grep -rl 20270344` não acha
  mais nada fora das seções de resultado antigas deste spec, que contam o que foi rodado naquele dia). A
  migration não foi aplicada em lugar nenhum, então foi editada no lugar. A `migrationsNomeGuard` passa.
- **Cenário renumerado**: `170-estoque-devolve-o-que-saiu.sql` virou `173-estoque-devolve-o-que-saiu.sql`, com
  o sufixo 173 em tudo que o cenário cria (produtos e funcionários 17301 a 17305 e 17391; uuids `c1730000-...`,
  `d1730000-...`, `b1730000-...`, `e1730000-...` e `5a173000-...`; logins `*173@loja.test`; senhas, nomes e
  comandas; funções `teste.*173` e tabelas `r173_*`). A chave do bloco 11 mudou junto com a venda e o produto
  (`9973633d-99a1-8fd1-716c-4df8796b6ee8`), e o `chaveDaBaixa.test.js` confere a mesma. O 170 da `main` e o
  173 rodam no mesmo banco sem tropeçar.

### O que foi pedido e o que foi feito
1. **Menor: o `ESTOQUE.md` e a seção 1 contavam como de hoje uma coisa que hoje não acontece.** Confirmado: a
   marca `baixa_cancelada` é gravada só com a chave `md5('venda:<venda>:produto:<id>')` (`20270412`, linha
   421), e a baixa do balcão e do celular, sem a linha do PDV, tem chave aleatória
   (`useFinalizarPagamento.js:274` chama `baixarEstoque(prodId, qtdEstoque)`, e o `CatalogoProvider` usa
   `crypto.randomUUID()` sem a venda). A baixa atrasada dela não encontra a marca e desconta. O delivery nunca
   tem baixa atrasada. Corrigido no `ESTOQUE.md`, na seção 1 (o item do balcão e o "Uma vez só"), na decisão da
   marca (seção 3), no cabeçalho da migration (item 3) e no resíduo da baixa na fila, que agora diz também que
   o saldo fica abaixo do real nesse caso. A frase entrou na lista de "Fora do território" do que quem integra
   atualiza junto com a linha do PDV.
2. **Menor: instrução de integração dentro do `ESTOQUE.md`, e a guarda pedindo menos que o spec.** Confirmado.
   O `ESTOQUE.md` ficou só com a regra (o balcão e o celular mandam conferir até a baixa levar a venda), sem
   caminho de teste nem "quem aplicar a linha atualiza". O passo a passo de quem integra mora só em "Fora do
   território", com as frases exatas dos três lugares. A mensagem de `baixaDaVendaNoPdvGuard.test.js` passou a
   pedir os mesmos três lugares: o parágrafo do `ESTOQUE.md`, a seção 1 deste spec e o cabeçalho da `20270412`.
3. **S-1 (segurança, obrigatório): a chave da devolução valia para todos os estabelecimentos.** Confirmado e
   reproduzido no cenário 174, bloco 15, antes de mexer na migration: a caixa da loja B planta, pela
   `baixar_estoque` e com o Pastel dela, a chave `md5('devolucao:<chave da baixa de A>')`; o cancelamento na
   loja A respondia `ja_devolvido`, não devolvia nada e não pedia conferência.
4. **B-01 (segurança, obrigatório): a marca "já devolvido" aceitava qualquer linha com a chave.** Confirmado no
   mesmo bloco: a caixa da própria loja A, sem senha, planta a chave da devolução pela `baixar_estoque` (com
   outro produto) e pela `entrada_estoque`, e o cancelamento com a senha do gerente respondia `ja_devolvido`.

   **O conserto dos dois (na `20270412`):**
   - A devolução não usa mais chave previsível. A linha dela tem `op_id` sorteado (`gen_random_uuid()`) e
     grava a chave da baixa que devolveu na coluna nova `baixa_op_id`. "Uma vez só" passou a ser o índice
     único `estoque_baixas_aplicadas_uma_devolucao_por_baixa`, em `(tenant_id, baixa_op_id)` só das linhas
     `tipo = 'devolucao'` (linha 118). Nenhuma loja grava `tenant_id` de outra, e só a
     `estoque_devolver_da_venda`, fechada ao app, grava `tipo = 'devolucao'`: nada que outra loja ou a caixa
     grave alcança a devolução.
   - Só conta como já devolvida a linha deste estabelecimento, de tipo devolução, desta baixa, desta venda e
     deste produto. Qualquer outra linha da mesma baixa (o que nenhuma função grava) não devolve nada, vai
     para conferir e deixa uma linha `LOG` no banco, sem a mensagem na resposta.
   - A `baixar_estoque` e a `baixar_estoque_subproduto` recusam (`23505`, "A baixa do estoque foi recusada
     porque a identificação dela já é usada por outro estabelecimento.") a chave que já é de outro
     estabelecimento, em vez de responder como baixa já aplicada (linhas 197 e 300). Isso fecha o outro lado
     do S-1: a loja B, ocupando antes a chave da baixa da venda de A, fazia a baixa de A passar calada, sem
     descontar. Agora o app de A recebe o erro, desfaz o desconto otimista e gera o alerta "baixa recusada"
     do Jarvas, como em qualquer baixa recusada (o dreno da fila faz o mesmo). Chave igual em duas lojas não
     acontece de outro jeito: a chave da venda leva o id do produto, que é único no banco inteiro, e as
     outras são sorteadas.

   **Por que não só pôr o estabelecimento no md5**, como a orientação sugeria como exemplo: o id do
   estabelecimento não é segredo (a caixa da própria loja o tem), e uma chave que se calcula pode ser
   ocupada antes por quem a calcula. Com a conferência da linha, o melhor que daria era trocar o falso "já
   voltou" por "conferir", e ainda assim uma loja faria o cancelamento da outra não devolver. Com o índice
   por estabelecimento, nem isso. **Por que não a solução de raiz** (a chave única passar a ser
   `(tenant_id, op_id)`): está em "Resíduos".
5. **A-1: a janela de confirmar e o manual prometem que "os produtos voltam ao estoque".** Confirmado
   (`ConfirmarCancelamentoVenda.jsx:50` e `manuais/conteudo/vendas.js:372`). Os dois arquivos são da rodada
   293 e ficam com o integrador: as frases exatas estão em "Fora do território". Das três partes que a
   verificação da segurança não sustentou, nada muda aqui.
6. **A-2: recarregar não tira a aba velha do caminho com defeito.** Confirmado no código: `vite.config.js`
   tem `registerType: "prompt"`, e `versaoNovaPronta` (`src/lib/atualizacaoDoApp.js`) só aplica sozinha com a
   aba escondida. Corrigido na seção 7 (passo 3), no resíduo "Abas abertas antes do deploy" e na nota do TD037
   em "Fora do território"; a nota de atualização ficou na lista do integrador. O PWA não foi mexido.

### Critérios de aceite novos
24. A chave da devolução é de cada estabelecimento: a linha plantada antes com a chave de antes
    (`md5('devolucao:<chave da baixa>')`), pela loja B ou pela caixa da loja A (pela baixa ou pela entrada),
    não faz o cancelamento responder `ja_devolvido` nem pedir conferência; as três vendas devolvem o que
    saiu, e cada devolução fica gravada uma vez, na loja A. Prova: cenário 174, bloco 15 (visto falhando antes
    da mudança na migration, pelo motivo certo: "FALHOU: 15. a chave plantada antes, pela loja B ou pela caixa
    de A, não faz o cancelamento dizer que já tinha voltado", e as duas conferências seguintes).
25. O que cada caixa plantou mexe só na própria loja: o Pastel da loja B perde só o que a loja B baixou, e o
    Molho de A vai e volta pela baixa e pela entrada da própria caixa. Prova: cenário 174, bloco 15.
26. Só conta como já devolvida a devolução deste estabelecimento, desta venda e deste produto: a linha de
    devolução da mesma baixa com outro produto não vale, nada volta, o produto vai para conferir e o banco
    grava a linha `LOG`. Prova: cenário 174, bloco 15 (continuação); a linha `LOG:` conferida no log do
    Postgres dos cenários.
27. A baixa que chega com uma chave que já é de outro estabelecimento é recusada (`23505`), na baixa do
    produto e na do subproduto, e nos dois sentidos (A com a chave que B ocupou, B com a chave de uma baixa de
    A), sem mudar saldo nenhum; o cancelamento da venda de A não conta a linha de B como baixa de A e manda
    conferir. Prova: cenário 174, bloco 15 (antes, a baixa de A respondia como já aplicada: "FALHOU: 15. a
    baixa de A com a chave que a loja B ocupou é recusada, e não passa como já aplicada").
28. A devolução repetida por dentro continua sem somar, agora pelo índice único por estabelecimento, e a
    devolução fica gravada com a baixa que devolveu. Prova: cenário 174, blocos 5 e 2 (o 2 visto falhando antes
    da coluna nova).
29. O `ESTOQUE.md` diz a regra de hoje (a baixa atrasada só não desconta com a chave da venda; o balcão e o
    celular mandam conferir até a baixa levar a venda) e não tem instrução de integração; a mensagem da guarda
    do PDV e "Fora do território" pedem os mesmos três lugares. Prova: leitura do parágrafo, da mensagem de
    `baixaDaVendaNoPdvGuard.test.js` e de "Fora do território".
30. A migration e o cenário desta rodada não colidem com a rodada 290: a `migrationsNomeGuard` passa, e
    `npm run cenarios-banco` passa com o 170 da `main` e o 173 desta rodada no mesmo banco, com a `20270405` e
    a `20270406` aplicando duas vezes. Prova: suíte e cenários (seção "Resultado do ajuste 2").
31. A janela de confirmar e o manual têm a frase exata a usar, com o integrador. Prova: "Fora do território".
32. A ordem de publicação, os resíduos e a nota do TD037 dizem que a aba velha só sai do caminho com defeito
    quando a versão nova é aplicada (tocar em "Atualizar" no aviso, ou fechar todas as janelas do app), e não
    na recarga. Prova: seção 7, passo 3; resíduo "Abas abertas antes do deploy"; "Fora do território".

### Resultado do ajuste 2
Critérios 24 a 32 em sim. Vistos falhando antes, pelo motivo certo: com o bloco 15 e a conferência nova do
bloco 2 escritos e a migration ainda como no ajuste 1, `npm run cenarios-banco` parou em "FALHOU: 2. a
devolução fica gravada, com a quantidade, o produto, a venda e a baixa que ela devolveu" (a coluna
`baixa_op_id` não existia). O mesmo cenário, rodado sem parar no primeiro erro num banco com as funções do
ajuste 1, falhou nas 9 conferências novas ou mudadas: a do bloco 2 e 8 do bloco 15 ("a chave plantada antes,
pela loja B ou pela caixa de A, não faz o cancelamento dizer que já tinha voltado", "as três vendas devolvem o
que saiu", "cada devolução fica gravada uma vez, na loja A", as três recusas da chave de outro
estabelecimento, "nada mudou na Coca nem no Guardanapo de A" e "a devolução de outro produto com a mesma baixa
não vale como já devolvida"). Com a migration nova, todas passam.
Testes novos: 11 conferências no cenário 174 (bloco 15), que passa a ter 67; a do bloco 2 foi reescrita para a
coluna nova. No vitest, nenhum teste novo: a constante da chave em `chaveDaBaixa.test.js` acompanhou a
renumeração, e a mensagem da guarda do PDV mudou.
`npm run lint` sem erro; `npm run build` limpo; `npm run cenarios-banco` 2890 conferências, 0 falhas, com o
170 da `main` e o 173 desta rodada no mesmo banco e a `20270405` e a `20270406` aplicando duas vezes; a linha
`LOG:` da devolução de outro produto conferida no log do Postgres dos cenários. `npm test`: 11352 de 11353
verdes, 699 arquivos; a falha é a guarda do PDV (`useFinalizarPagamento.js:274`), que fica com quem integra.
A guarda do nome da migration passou a passar.

## Fora do território
- `src/features/pdv/hooks/useFinalizarPagamento.js` (outra frente), no laço das baixas:
  `const { error } = (await baixarEstoque(prodId, qtdEstoque)) ?? {};` passa a ser
  `const { error } = (await baixarEstoque(prodId, qtdEstoque, { vendaId: sale.id })) ?? {};`. Sem isso, a
  chave continua aleatória e nada liga a baixa à venda. No teste
  `src/features/pdv/hooks/useFinalizarPagamento.test.jsx`, as asserções `toHaveBeenCalledWith("1", 1)` (e
  as parecidas) ganham o terceiro argumento `{ vendaId: <id da venda> }`: com a linha aplicada, caem 7
  testes, nas asserções das linhas 106, 132, 133, 150, 158, 170, 179 e 190. O dreno da fila
  (`src/app/useDrenoFilaOffline.js`) não muda: ele já reenvia o `opId` guardado. **O app desta rodada não vai
  para produção sem essa linha**: a guarda `src/features/estoque/regras/baixaDaVendaNoPdvGuard.test.js`
  reprova a suíte até ela entrar. Junto com a linha, quem integra passa a dar a venda do balcão e do celular
  como ligada à baixa nos três lugares que hoje dizem o contrário, os mesmos que a mensagem da guarda pede:
  1. `docs/03_REGRAS_DE_NEGOCIO/ESTOQUE.md`, o parágrafo da rodada 295: a frase "A do balcão e do celular só
     leva a chave da venda (...) quando o PDV passa a venda para a baixa; até lá, o cancelamento dessas
     vendas manda conferir" vira "A do balcão e do celular também leva (`venda:<venda>:produto:<id>`)", e a
     frase "a do balcão e do celular sem essa chave ainda desconta" sai (a baixa atrasada deles passa a
     encontrar a marca).
  2. A seção 1 deste spec: o item "A baixa da venda do balcão e do celular pode ficar ligada à venda, mas
     ainda não fica" e, no item "Uma vez só", a frase "hoje, sem a linha do PDV, a baixa atrasada do balcão
     e do celular tem chave aleatória, não encontra a marca e ainda desconta".
  3. O cabeçalho da `20270412`, item 3: "que só vale quando o PDV passar a venda para a baixa" e "até lá a
     baixa atrasada deles, com chave aleatória, ainda desconta".
  O resíduo "Sem a linha do PDV" e o critério 18 deixam de valer no mesmo merge.
- **A linha do PDV: aplicada na integração (2026-12-24).** `useFinalizarPagamento.js` passa
  `{ vendaId: sale.id }` em toda baixa, as 7 asserções do teste dele conferem o terceiro argumento (a primeira
  confere o id da venda gravada), e o ESTOQUE.md, a seção 1 deste spec e o cabeçalho da `20270412` passaram a
  dar a venda do balcão e do celular como ligada à baixa. O resíduo "Sem a linha do PDV" e o critério 18
  deixaram de valer.
- **Ordem de publicação, aplicar fora do horário de movimento** (revisão do ajuste 2): a `20270412` confere a
  coluna `saiu` (CHECK) e monta o índice único das devoluções sem `CONCURRENTLY`; enquanto isso, nenhuma baixa
  nem entrada grava. Deve levar segundos, mas aplicar com a loja parada.
- **TD037** (`docs/09_BACKLOG/tech-debt.md`, da integração): registrar que o motivo de o caixa ter a
  `entrada_estoque` sem senha (a devolução do cancelamento) acabou nesta rodada, para o dono decidir se a
  função fica só para gerente e admin (ajuste 1, item 4). Hoje o caixa ainda pode, pela API, chamar a
  `cancelar_venda_fechada` e depois a `entrada_estoque`, e recriar a unidade sem origem; a aba aberta antes
  do deploy faz isso até a versão nova ser aplicada (tocar em "Atualizar" no aviso, ou fechar todas as
  janelas do app; recarregar não basta, ajuste 2, achado A-2).
- **A janela de confirmar o cancelamento e o manual** (rodada 293, do integrador; ajuste 2, achado A-1) ainda
  prometem que "os produtos voltam ao estoque", e a regra agora é devolver só o que a venda tirou. As frases
  exatas:
  - `src/components/desktop/sidebar/ConfirmarCancelamentoVenda.jsx`, linha 50, o aviso da janela "Cancelar
    venda": "A venda sai do saldo do dia, dos relatórios e do financeiro, e o que ela tirou do estoque volta
    para ele. Essa ação não pode ser desfeita."
  - `src/features/manuais/conteudo/vendas.js`, linha 372, o primeiro passo de "O que acontece depois": "A
    venda sai do saldo do dia, dos relatórios e do financeiro, e o que ela tirou do estoque volta para ele.
    O produto vendido com o estoque zerado não volta, porque a venda não tirou nada dele. Não dá para
    desfazer."
  - O passo seguinte do mesmo manual: "Se ficou algo para resolver, como uma nota fiscal a cancelar ou um
    produto para conferir no estoque, a janela “Venda cancelada” diz o que fazer. Toque em “Entendi” depois
    de ler."
  Nenhum teste confere essas frases hoje (`grep -rn "voltam ao estoque" src` só acha os dois arquivos).
- **A nota de atualização desta rodada** (do integrador): dizer que, para a correção valer num aparelho que
  estava aberto, é preciso tocar em "Atualizar" no aviso de versão nova; só recarregar não troca a versão
  (achado A-2).
- **O número da migration e do cenário: resolvido no ajuste 2.** A migration virou
  `20270406_estoque_devolve_o_que_saiu.sql` e o cenário virou `173-estoque-devolve-o-que-saiu.sql` (seção
  "Ajuste da revisão (ajuste 2)"); a `migrationsNomeGuard` passa.

## Renumeração na integração com a main de 24/12/2026

Enquanto as rodadas rodavam, a `main` ganhou a `20270331`, a `20270411` (já aplicadas em produção) e o
cenário `173-venda-sem-valor-invalido.sql`. A migration desta rodada virou
`20270412_estoque_devolve_o_que_saiu.sql` (`git mv`, com o nome novo no `vigia_aceitar`, no `rodar.sh`, na
mensagem da guarda do PDV e nos comentários) e o cenário virou `174-estoque-devolve-o-que-saiu.sql`, com o
sufixo 174 nas funções auxiliares, nos ids e nos logins. Fica um 173 de propósito, na entrada do bloco 11
(`c1730000-0000-4000-8000-000000000001` e o produto 17301), porque é a mesma entrada que o teste do app
confere e as duas precisam dar a mesma chave.

## Revisão da integração (2026-12-24)

A revisão do que entrou só na integração das rodadas 291 a 297 confirmou dois pontos desta rodada.

- **O texto da janela e do manual prometia demais.** "O que ela tirou do estoque volta para ele" incluía o
  subproduto do combo, que a `estoque_devolver_da_venda` não devolve (a regra desta rodada) e que a janela
  "Venda cancelada" não lista para conferir. As frases agora:
  - Janela "Cancelar venda" (`ConfirmarCancelamentoVenda.jsx`): "A venda sai do saldo do dia, dos relatórios e
    do financeiro, e os produtos que ela tirou do estoque voltam para ele; o subproduto do combo não volta
    sozinho. Essa ação não pode ser desfeita."
  - Manual de vendas, "O que acontece depois": acrescenta "O subproduto do combo não volta sozinho: se ele
    controla estoque, acerte a quantidade em “Cadastro Produtos”, aba “Subprodutos”."
  - Prova: `Sidebar.test.jsx`, "a janela de confirmar diz que voltam ao estoque os produtos que a venda tirou
    dele, e que o subproduto do combo não volta", visto falhando com o texto antigo.
- **Impasse com a nota fiscal.** A devolução trava as linhas do estoque na ordem do produto; a
  `importar_nota_fiscal` e a `importar_estoque` travam na ordem dos itens. Com as duas ao mesmo tempo, o banco
  derruba uma. Quando a vítima era o cancelamento, a venda ficava cancelada sem devolver nada (`estoque.falhou`,
  40P01) e as marcas `baixa_cancelada` se perdiam junto, então a baixa atrasada da fila sem internet descontava
  de uma venda cancelada. Agora:
  - as marcas são gravadas fora do trecho que pode falhar, e ficam com qualquer falha da devolução;
  - a devolução que cai por impasse desfaz só o que ela gravou, deixa a outra gravação seguir e tenta de novo,
    até três vezes; outra falha, ou o terceiro impasse, responde só o código do erro, como antes.
  - Prova: cenário 174, bloco 16 (o caso da revisão, com a nota [Molho, Pastel, Coca], a Coca travada pelo
    cancelamento e o Pastel por outra sessão: visto falhando com `{"falhou": true, "codigo": "40P01"}` e nada
    devolvido; com a correção, a Coca e o Molho voltam, a nota entra inteira e a baixa atrasada da Batata não
    desconta; três rodadas seguidas) e bloco 13, continuação (um gatilho que estoura no meio da devolução:
    visto falhando com a migration anterior, a baixa atrasada do Molho descontava; agora não desconta). O
    bloco 16 grava os dados de verdade, porque as outras conexões precisam vê-los, e confere no fim que a
    contagem de todas as tabelas de `public` e `auth` voltou à de antes.
  - A nota fiscal que cai no impasse é desfeita inteira e o gerente lança de novo, com o erro na tela. A raiz
    (as importações percorrerem os itens em ordem de produto) redefine funções de produção e ficou no backlog
    como TD087.

