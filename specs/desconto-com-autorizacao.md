# TD036, quarta parte: desconto no fechamento da comanda com a autorização registrada no banco

## 1. Escopo
O checkout do computador continua com o mesmo botão Desconto / Acréscimo, a mesma janela e o mesmo campo
da senha no desconto. O que muda:

- **A senha do desconto vai para o banco**, pela função `autorizar_desconto(venda, modo, valor, base,
  senha)`. Ela confere cargo, cadastro, mensalidade e os parâmetros como a janela, e a senha por último
  (`autorizador_pela_senha`, com o limite de tentativas). A certa grava a autorização em
  `autorizacoes_desconto`, ligada ao id da venda, com quem pediu e quem autorizou (o gerente ou admin dono
  da senha). O resumo do pedido mostra "Autorizado por Gil Gerente" embaixo da linha do desconto.
- **O id da venda nasce no checkout**, uma vez por fechamento, e vai junto na venda. A autorização e a venda
  usam o mesmo id; repetir o Receber depois de uma falha manda o mesmo id (o banco devolve `ja_existia` em
  vez de gravar duas vezes).
- **O banco recusa a venda com desconto sem autorização** (decisão 1 do dono): o gatilho
  `venda_desconto_com_autorizacao` (BEFORE INSERT em `vendas`) recusa ao usuário comum o `valor_ajuste`
  negativo sem uma autorização desta venda, deste estabelecimento, que cubra o valor (código GMD01).
- **O banco confere a conta** (decisão 4 do dono): o mesmo gatilho recusa o total diferente de
  `greatest(0, round(subtotal + valor_taxa + valor_ajuste, 2))`, com 1 centavo de folga (código GMD02).
  Sem isto, a trava se contornava mandando `valor_ajuste` 0 e um total menor.
- **Gerente e admin logados continuam digitando a senha** (decisão 2 do dono). A janela pede só a senha; o
  banco registra o dono dela.
- **A venda com desconto que chega pela fila sem autorização fica guardada** no aparelho (decisão 3 do
  dono). O reenvio não a descarta nem a reenvia a cada passada; um aviso fixo no canto da tela mostra a
  comanda, o total e o desconto e pede a senha de um gerente ou admin. A senha certa grava a autorização do
  desconto exato da venda guardada e a venda sobe na hora. A venda guardada não entra no faturamento até
  isso.
- O acréscimo continua sem senha e sem trava; desligar a taxa de serviço continua livre; todo desconto
  continua pedindo senha, de qualquer valor (decisões do integrador).

## 2. Fora de escopo
- Qualquer mudança no delivery (`src/features/delivery`, `src/pages/delivery`, o módulo de delivery do
  celular, funções e migrations do delivery). A venda do delivery (`registrar_venda_delivery`, que roda como
  dono) passa pelo gatilho sem conferência nenhuma (cenário 103, bloco 9), e nada do delivery foi editado.
- O preço de cada item e o subtotal continuam vindo do aparelho (resíduo, seção Resíduos).
- A soma dos pagamentos não é conferida (troco, decisão do integrador).
- Aplicar a migration no Supabase e atualizar backlog, notas de atualização e histórico do loop: ficam com o
  dono e com a integração da rodada.

## 3. Origem e decisões que este item honra
- Rodada 210. Item TD036 de `docs/09_BACKLOG/tech-debt.md`, quarta e última parte (desconto e acréscimo no
  pagamento). Modelo: o TD035 e as rodadas 207 a 209 (`20270203`, `20270209`, `20270210`, `20270211` e os
  specs `cancelar-venda-com-autorizacao-no-servidor.md`, `cancelar-comanda-e-item-com-autorizacao.md`,
  `sangria-com-autorizacao.md`, `estoque-com-autorizacao.md`). Levantamento da ação "Dar desconto (com
  senha de gerente ou admin) ou acréscimo (sem senha)", conferido no código antes de mexer.
- Confirmado antes da correção, no banco montado pelos cenários, com a migration fora: com o login do caixa,
  `registrar_venda_completa('{"id": "v103-1", "subtotal": 100, "valor_ajuste": -100, "total": 0}')` gravou a
  venda de graça, sem senha nenhuma (o cenário 103 caiu com "FALHOU: 1. a caixa não grava pela gravação do
  app a venda com desconto sem autorização (o defeito)"); e, rodando só o bloco 2 no mesmo banco, a venda com
  `subtotal` 100, `valor_ajuste` 0 e `total` 10 também gravou ("FALHOU: 2. a caixa não grava pela gravação
  do app um total menor que o subtotal sem desconto").
- Decisões do dono que esta rodada segue: (1) o banco recusa a venda com desconto sem autorização
  registrada; (2) gerente e admin logados digitam a senha, a janela pede só a senha e o banco registra o dono
  dela; (3) a venda com desconto que chega pela fila sem autorização fica guardada com aviso, não some e não
  entra no faturamento até alguém resolver; (4) o banco confere que o total bate com subtotal, taxa e ajuste,
  com 1 centavo de folga.
- Decisões do integrador: desligar a taxa de serviço continua livre; todo desconto continua pedindo senha;
  o acréscimo continua sem senha e sem trava.
- CLAUDE.md: tela não fala com o Supabase (chamada em `src/features/caixa/dados/vendas.js`), regras puras
  com teste (`src/features/caixa/regras/descontoNoBanco.js`), segurança multi-estabelecimento (tudo recortado
  por `tenant_atual_id()`, tabela nova com RLS e a RESTRICTIVE de isolamento), `SECURITY DEFINER` só onde
  precisa e com `search_path` fixo, `REVOKE` de `PUBLIC` e `anon`, migration idempotente que termina avisando
  o vigia, sem travessão nem emoji no texto de tela.
- **Decisões tomadas aqui:**
  - **A conta que o banco confere é a do checkout.** `useCheckout`: `baseComTaxa = round2(subtotal +
    valorTaxa)`, `total = round2(Math.max(0, baseComTaxa + valorAjuste))`, e o percentual vale sobre
    `baseComTaxa`; `mapearVendaParaLinhas` grava `valor_taxa`, `valor_ajuste` e `total` em centavos. O banco
    calcula `greatest(0, round(coalesce(subtotal, 0) + valor_taxa + valor_ajuste, 2))`. A folga de 1 centavo
    cobre a única diferença possível: o checkout soma os itens agrupados por nome e preço, e a venda guarda o
    subtotal somado item a item (`useFinalizarPagamento`), o que só diverge com preço de fração de centavo.
  - **Sem subtotal, a conta é zero.** Nenhum produtor do app manda venda sem subtotal (o checkout e o PDV
    rápido do celular passam pelo `finalizarPagamento`, que sempre calcula; a fila guarda a mesma venda; o
    delivery roda como dono). Aceitar subtotal nulo deixaria a conta sem conferência para quem o omitisse. Três
    fixtures de cenários antigos gravavam venda como caixa com total e sem subtotal (94, 97 e 100); passaram a
    levar o subtotal igual ao total, como o app grava, sem mudar o que cada uma prova.
  - **A ordem do gatilho**: primeiro deixa passar quem não é usuário do app (`current_user` fora de
    `authenticated` e `anon`), depois a conta (GMD02), depois o desconto (GMD01). A conta vem antes porque pega
    também o NaN, que o `numeric(12,2)` aceita e que nenhuma comparação de desconto pegaria.
  - **Não há atalho para a venda que já existe.** O gatilho roda antes da chave única. A venda autorizada
    reenviada pela fila passa (a autorização não é apagada) e cai no `ja_existia`. A venda com desconto gravada
    antes da migration e reenviada depois (resposta perdida) recebe GMD01 e fica guardada; autorizada no aviso,
    cai no `ja_existia` e sai da fila. Um atalho "venda já existe, deixa passar" abriria uma janela de corrida
    para nada.
  - **A pergunta do gatilho** `desconto_autorizado_da_venda(venda, desconto, base)` roda como dono (o caixa
    não lê a tabela) e só devolve sim ou não. Como o gatilho roda com o login de quem grava, a execução fica
    com `authenticated`; para não virar um jeito de o caixa consultar autorizações pela API, ela só responde
    dentro de um gatilho (`pg_trigger_depth() < 1` devolve falso).
  - **Valor em `numeric(14,4)` e conta em `numeric(12,2)`.** O valor é percentual ou reais; quatro casas
    guardam o percentual quebrado que a janela aceita (33,333%) sem perder centavo, e o teto é o das colunas
    de dinheiro da venda. A conta acima do teto de `numeric(12,2)` é tratada como não informada.
  - **A senha em branco** devolve `senha_necessaria` sem gastar tentativa; a errada devolve `senha_incorreta`
    (resposta, não erro, para a falha contada não ser desfeita); muitas tentativas sobem como erro, com a
    frase do banco, e a tela mostra no campo da senha.
  - **A venda já gravada não recebe autorização** (22023): a autorização só vale na gravação.
  - **Recuo** quando a função ainda não existe (PGRST202 ou 42883): a senha é conferida à parte pela
    `verificar_senha_admin`, como antes, sem dono da senha na tela.
  - **A recusa do banco no Receber** (GMD01 ou GMD02) tem frase própria no checkout. Para isso o
    `handleConfirmPayment` passou a devolver a recusa do banco com o código (antes trocava todo objeto que não
    fosse `Error` pelo recado genérico); as outras recusas seguem pelo `mensagemDeFalha`, como antes.
  - **A fila** ganhou um destino novo: a recusa marcada `guardarNaFila` (GMD01 e GMD02, para venda) deixa a
    op na fila com o carimbo `retida` e as passadas seguintes a pulam. `atualizarPorUid` libera. A venda
    guardada não conta no indicador "Enviando pedidos guardados" e não impede reler as comandas ao voltar para
    o app.
  - **A autorização da venda guardada** é do desconto exato que ela leva, em reais (`fixo`), sobre a conta
    dela; a conta mandada nunca fica abaixo do desconto (a diferença de 1 centavo do subtotal não trava).
  - **O aviso** fica fixo no canto de cima, por cima de qualquer tela, para quem estiver logado, enquanto
    houver venda guardada deste estabelecimento: é dinheiro recebido fora do caixa.

**Por que é intuitivo.** O checkout não mudou de forma: o caixa vê o mesmo campo da senha, e o que muda é
ganhar a linha "Autorizado por" na conta. Quando o banco recusa no Receber, a frase diz onde clicar
("Abra Desconto / Acréscimo e aplique o desconto de novo"). O aviso da venda guardada diz, em português do
balcão, o que aconteceu ("o dinheiro já foi recebido, mas a venda ainda não entrou no caixa"), o que é a
venda (comanda, total, desconto) e o que fazer (chamar um gerente), com o campo da senha e um botão só,
que fica parado até a senha ser digitada.

## 4. Arquivos afetados
- `supabase/migrations/20270212_desconto_com_autorizacao.sql` (nova)
- `supabase/schema.sql` (a tabela `autorizacoes_desconto` e a nota do gatilho em `vendas`)
- `scripts/cenarios-banco/103-desconto-com-autorizacao.sql` (novo) e `scripts/cenarios-banco/rodar.sh`
  (reaplica a migration nova); fixtures de `94-`, `97-` e `100-` com o subtotal
- `src/features/caixa/dados/vendas.js` (`autorizarDescontoNoBanco`)
- `src/features/caixa/regras/descontoNoBanco.js` (novo: códigos, frases, `recusaDoDesconto`,
  `falhaAoConfirmarVenda`, `motivoParaGuardar`, `vendasGuardadasDaFila`, `autorizacaoDaVendaGuardada`)
- `src/features/pdv/hooks/useCheckout.js` (id da venda, aplicar pelo banco com recuo, frase da recusa)
- `src/features/pdv/hooks/useFinalizarPagamento.js` (usa o id do checkout)
- `src/features/pdv/hooks/usePdv.js` (a recusa do banco segue com o código)
- `src/features/pdv/desktop/checkout/ResumoPedido.jsx` e `CheckoutView.css` ("Autorizado por")
- `src/context/CaixaProvider.jsx` (`addSale` não duplica na tela a venda com o mesmo id)
- `src/lib/offline/fila.js` (`atualizarPorUid` e o destino "guardar")
- `src/app/useDrenoFilaOffline.js` (guarda GMD01 e GMD02, relê as guardadas, `drenarAgora`)
- `src/context/OfflineProvider.jsx` (`vendasGuardadas` e `liberarVendaGuardada`)
- `src/app/CoordenacaoDaCarga.jsx` (o aviso, o indicador sem as guardadas, a releitura das comandas)
- `src/features/caixa/hooks/useVendaGuardada.js`, `src/features/caixa/desktop/AvisoVendasGuardadas.jsx`,
  `VendaGuardada.jsx` e `AvisoVendasGuardadas.css` (novos)
- `src/test/mockApp.jsx` (padrões novos do contexto)
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md` (a regra do desconto, agora conferida no banco)
- Testes novos: `src/lib/descontoComAutorizacaoSqlGuard.test.js`,
  `src/features/caixa/regras/descontoNoBanco.test.js`, `src/features/caixa/desktop/AvisoVendasGuardadas.test.jsx`,
  `src/context/AppContext.vendaGuardadaNaFila.test.jsx`. Acrescentados: `PDVView.checkout.test.jsx` (o bloco do
  desconto reescrito), `useFinalizarPagamento.test.jsx`, `src/lib/offline/fila.test.js`,
  `AppContext.addSale.test.jsx`.

## 5. Critérios de aceite
1. O caixa e o gerente não gravam venda com desconto sem autorização, nem pela gravação do app, nem direto na
   tabela, nem com upsert. Prova: cenário 103, bloco 1 ("1. a caixa não grava pela gravação do app a venda com
   desconto sem autorização (o defeito)" e as seguintes).
2. A venda cujo total não fecha com subtotal, taxa e ajuste é recusada (GMD02) nos dois sentidos, sem
   subtotal a conta é zero, NaN não passa, e 1 centavo de diferença passa. Prova: cenário 103, bloco 2; guarda,
   "o gatilho recusa ao usuário comum a venda com desconto sem autorização e a conta que não fecha".
3. Com a autorização registrada, a venda com desconto passa, pela gravação do app e direto; a venda
   autorizada reenviada cai no `ja_existia`; a trilha guarda venda, modo, valor, conta, quem pediu (o login) e
   quem autorizou (o dono da senha). Prova: cenário 103, bloco 3.
4. Gerente logado sem senha recebe o pedido da senha, sem gastar tentativa; com a própria senha, autoriza.
   Prova: cenário 103, bloco 3 ("3. o gerente logado sem senha (ou em branco) recebe o pedido da senha").
5. A senha errada (e a do gerente desligado, de outro estabelecimento ou de quem não é gerência) devolve a
   recusa com a frase da janela, conta no limite e não grava; na sexta tentativa do minuto nem a certa passa;
   passado o minuto, a certa autoriza. Prova: cenário 103, bloco 4; guarda, "autorizar_desconto confere ...
   e a senha por último".
6. A autorização de outro estabelecimento ou de outra venda não serve, e a loja A não vê a da loja B. Prova:
   cenário 103, bloco 5.
7. Fixo e percentual com 1 centavo de folga; o percentual vale sobre a conta da própria venda; o percentual
   quebrado (33,333%) não perde centavo; a última autorização da venda vale; 100% zera a conta. Prova: cenário
   103, bloco 6.
8. O acréscimo passa sem autorização e com a conta conferida. Prova: cenário 103, bloco 7; teste "o acréscimo
   não pede senha nem vai ao banco".
9. A venda sem ajuste continua: com e sem taxa, zerada, só com o id, a do PDV rápido do celular com itens e
   pagamento, e direto na tabela. Prova: cenário 103, bloco 8.
10. A venda do delivery continua nascendo pela função do painel, com o total do pedido, mesmo diferente do
    subtotal mais a entrega. Prova: cenário 103, bloco 9; guarda, "não mexe na gravação da venda nem no
    delivery".
11. O servidor e o dono do banco continuam livres; com token de servidor e o usuário do app, não passa. Prova:
    cenário 103, bloco 10.
12. Só caixa, gerente e admin ativos no cadastro deste estabelecimento pedem desconto; os parâmetros são os da
    janela (venda, modo, valor, até 100 no percentual, até a conta no fixo); a mensalidade bloqueada recusa;
    nenhuma dessas recusas gasta tentativa; visitante não chama a função. Prova: cenário 103, bloco 11.
13. O caixa não lê a trilha nem escreve, muda ou apaga autorização; o gerente lê só a do estabelecimento dele;
    a pergunta do gatilho não responde fora dele. Prova: cenário 103, bloco 12; guarda, "a tabela de
    autorizações ..." e "a pergunta do gatilho ...".
14. No checkout, a senha do desconto vai para o banco com o id da venda, o modo, o valor e a conta, e a conta
    mostra quem autorizou. Prova: `PDVView.checkout.test.jsx`, "10% de desconto: a senha vai para o banco com
    o id da venda, e a conta mostra quem autorizou".
15. A venda gravada leva o mesmo id que foi autorizado, com o desconto e o total da tela; o PDV rápido ganha
    um id novo a cada venda. Prova: "a venda gravada leva o mesmo id que foi autorizado..." e os dois testes
    de `useFinalizarPagamento.test.jsx`, "o id da venda (TD036, quarta parte)".
16. Senha errada e muitas tentativas ficam no campo da senha, e o desconto não é aplicado. Prova: os dois
    testes do checkout com esses nomes; `descontoNoBanco.test.js`, "recusaDoDesconto".
17. Banco sem a função: a senha é conferida à parte, como antes. Prova: os dois testes "banco ainda sem a
    função" do checkout.
18. Recusa do banco no Receber (desconto sem autorização): o checkout manda aplicar o desconto de novo, e o
    novo Receber usa o mesmo id, sem duplicar a venda na tela. Prova: o teste do checkout com esse nome;
    `AppContext.addSale.test.jsx`, "o Receber repetido com o mesmo id (rodada 210) não duplica a venda na tela".
19. A venda com desconto sem autorização que chega pela fila fica guardada (não é descartada), não é
    reenviada a cada passada, aparece no aviso com comanda, total e desconto; a senha errada fica no aviso; a
    certa grava a autorização do desconto exato da venda e a venda sobe na hora; outra recusa continua tirando
    a venda da fila. Prova: `AppContext.vendaGuardadaNaFila.test.jsx`; `fila.test.js`, "drenarFila, op
    guardada"; `AvisoVendasGuardadas.test.jsx`.
20. A venda guardada por conta que não fecha aparece no aviso sem o campo da senha, com o que fazer. Prova:
    `AvisoVendasGuardadas.test.jsx`, "a venda cuja conta não fecha fica guardada sem o campo da senha".
21. A migration aplica duas vezes e avisa o vigia; os cenários a reaplicam depois da 20270211. Prova:
    "ok: a migration 20270212_desconto_com_autorizacao aplica de novo sem erro"; guarda, "avisa o vigia do
    banco" e "os cenários reaplicam a migration depois da 20270211".
22. A guarda pega cada desvio da tabela, da função, da pergunta e do gatilho. Prova: os dois testes de
    mutantes da guarda (41 mutantes e a mensalidade depois da senha).

## 6. Edge cases
- **Desconto aplicado e depois removido** (Remover, na janela ou no resumo): a venda sai sem desconto; a
  autorização fica na trilha sem uso, ligada a um id que pode nunca virar venda. Não abre nada: ela só vale
  para a venda daquele id.
- **Desconto trocado** (aplicar outro valor ou modo): a nova autorização substitui a anterior da venda.
- **Conta que muda depois de autorizar** (item removido, taxa ligada ou desligada): o percentual vale sobre a
  conta da venda gravada, como a tela calcula; o fixo maior que a conta nova é barrado pela tela
  (`ajusteAplicadoErro`), e no banco daria total zero, que fecha.
- **Voltar para a comanda e abrir o fechamento de novo**: id novo, autorização antiga sem uso; o desconto
  precisa ser aplicado de novo (a janela também começa sem desconto, como antes).
- **Internet caindo entre aplicar e Receber**: a autorização já está no banco; a venda vai para a fila e,
  quando sobe, passa.
- **Sem internet na hora de aplicar**: a janela diz "Sem internet: a senha do desconto só pode ser conferida
  online", como antes (o desconto já exigia internet).
- **Banco recebe a migration entre aplicar (pelo recuo) e Receber**: o Receber é recusado com GMD01 e a frase
  manda aplicar o desconto de novo; aplicado, a autorização é gravada com o mesmo id e o Receber passa.
- **Receber repetido depois de uma falha**: o mesmo id; se a venda já tinha entrado, `ja_existia`, sem venda
  dupla no banco nem na tela.
- **Venda com desconto gravada antes da migration, com a resposta perdida, reenviada depois**: GMD01, fica
  guardada; autorizada no aviso, cai no `ja_existia` e sai da fila.
- **Venda guardada e a internet caída na hora de autorizar**: o aviso diz que a senha só é conferida online;
  a venda continua guardada.
- **Duas vendas guardadas**: o aviso lista as duas, cada uma com o próprio campo da senha.
- **Venda guardada de outro estabelecimento no mesmo navegador**: não aparece no aviso desta sessão (fica
  para o dono, como toda op de outro estabelecimento).
- **Muitas tentativas no aviso**: a frase do banco no aviso; a venda continua guardada.
- **Percentual com mais de quatro casas**: guardado com quatro; a diferença no desconto fica abaixo de 1
  centavo até contas de dezenas de milhares de reais.

## 7. Ordem segura de publicação
1. Deploy do app primeiro. O app novo funciona com e sem a migration: sem a `autorizar_desconto`, confere a
   senha à parte e aplica o desconto como antes, e a venda passa porque não há gatilho.
2. Depois, a migration `20270212_desconto_com_autorizacao.sql` no SQL Editor.
3. Avisar para recarregar as abas abertas antes do deploy. Depois da migration, a aba velha deixa de gravar
   venda com desconto até recarregar: ela confere a senha só na tela, o banco recusa a venda no Receber com
   GMD01, e a tela velha mostra "Não foi possível registrar o pagamento" (o banco recusa, então nada é gravado
   errado). A venda com desconto que a aba velha deixou na fila sem internet, quando o app novo a
   reenvia, fica guardada com o aviso no caixa até um gerente autorizar. A aba velha que reenviar a própria
   fila descarta a venda recusada, como fazia antes com qualquer recusa: por isso recarregar logo depois da
   migration importa.

## Resultado do build (2026-12-19)
22 de 22 critérios em sim. Vistos falhando antes da correção, pelo motivo certo: no cenário 103, com a
migration fora, a primeira conferência caiu mostrando o defeito no banco ("FALHOU: 1. a caixa não grava pela
gravação do app a venda com desconto sem autorização (o defeito)") e o bloco 2, rodado à parte no mesmo
banco, caiu com "FALHOU: 2. a caixa não grava pela gravação do app um total menor que o subtotal sem
desconto"; a guarda não carregava (o módulo de regras não existia) e, com ele, reprovava a chamada do app
(`autorizar_desconto` não era chamada); as regras puras não carregavam; no checkout, 5 dos 8 testes do
desconto (a senha ia pela `verificar_senha_admin`, sem id e sem dono da senha; os 3 que passavam descrevem o
que continua: o recuo e o acréscimo); em `useFinalizarPagamento`, o id do checkout era ignorado; na fila, os
4 testes da op guardada (não havia `atualizarPorUid` nem o destino guardar); no contexto, com o reenvio de
antes, a venda com desconto saía da fila ("expected +0 to be 1"); em `addSale`, a venda com o mesmo id
aparecia duas vezes. Ao ligar a migration no banco dos cenários, os cenários 94, 97 e 100 caíram em três
fixtures que gravavam venda como caixa com total e sem subtotal; passaram a levar o subtotal (seção 3). Na
suíte, a guarda de precisão de dinheiro reprovou a coluna `valor` em `numeric` puro; virou `numeric(14,4)`, e
a conta, `numeric(12,2)`.

Testes novos: 57 (15 na guarda, 18 nas regras, 8 no checkout, que substituem 2, 2 em
`useFinalizarPagamento`, 4 na fila, 7 no aviso, 2 no contexto da fila e 1 no `addSale`); 87 conferências
no cenário 103. `npm run lint` sem erro; `npm test` 517 arquivos e 7262 testes, verde; `npm run build`
limpo; `npm run cenarios-banco` 1023 conferências, 0 falhas, com a migration nova aplicando duas vezes.
Migration nova: `20270212_desconto_com_autorizacao.sql`, ainda não aplicada no Supabase. Nada do delivery foi
editado.

## Resíduos e pendências (registrados, fora deste item)
- **Preço calculado no servidor.** O subtotal e o preço de cada item continuam vindo do aparelho: quem baixa
  o preço do item, ou mente no subtotal, dá desconto sem declarar, e a conferência da conta não pega (ela
  confere que o total fecha com o subtotal declarado). Só o preço calculado no servidor fecha isso, com
  combos, escolhas com regra de média e conversões; e a comanda em `pending` continua editável por qualquer
  logado (TD040). Vai para o backlog como item próprio.
- **Taxa de serviço desligada** continua livre (decisão do integrador): o `valor_taxa` vem do aparelho.
- **Soma dos pagamentos** não é conferida (troco).
- **Venda guardada por conta que não fecha (GMD02)** não tem ação no aviso: nenhum produtor do app gera essa
  venda (o app calcula o total pela mesma conta), então o caso é teórico. O aviso diz para anotar a comanda e
  o total e falar com o suporte; a venda fica guardada no aparelho. Uma ação de conferência pela gerência
  (refazer a conta e autorizar a diferença) fica como pendência, se o caso aparecer.
- **Venda guardada depois de ter entrado na tela do mesmo aparelho**: a venda que o próprio app novo
  enfileirou e o banco depois guardou (só no recuo, com a migration aplicada entre aplicar e Receber, sem
  internet) continua na lista de vendas da tela até recarregar. A da aba velha, que é o caso esperado, não
  aparece na tela do app novo.
- **A aba velha que drena a própria fila** descarta a venda recusada (ela não tem o código novo). Mitigado
  pelo aviso de recarregar logo depois da migration.
- **Desconto autorizado e removido** deixa a autorização na trilha sem venda; um relatório de descontos
  autorizados precisa cruzar com `vendas.valor_ajuste`.
