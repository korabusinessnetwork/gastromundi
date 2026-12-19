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
  isso, e a receita do Financeiro (ou a conta a receber, no fiado) e a nota fiscal dela esperam com ela e
  sobem logo atrás (ajuste 1). O aviso recolhe num selo com o número de vendas guardadas.
- **A venda que já está no banco e volta pela fila** (resposta perdida na queda de rede) cai no `ja_existia`
  e sai da fila, com ou sem desconto (ajuste 1). Se ela volta com o estabelecimento bloqueado pela
  mensalidade, fica guardada até a regularização, e o aviso a libera em vez de mostrar a recusa (ajuste 2).
- **A taxa de serviço negativa é recusada** (GMD02, ajuste 1): ela fechava a conta e dava desconto sem senha.
- O acréscimo continua sem senha e sem trava; desligar a taxa de serviço continua livre; todo desconto
  continua pedindo senha, de qualquer valor (decisões do integrador).

## 2. Fora de escopo
- Qualquer mudança no delivery (`src/features/delivery`, `src/pages/delivery`, o módulo de delivery do
  celular, funções e migrations do delivery). A venda do delivery (`registrar_venda_delivery`, que roda como
  dono) passa pelo gatilho sem conferência nenhuma (cenário 104, bloco 9), e nada do delivery foi editado.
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
  `registrar_venda_completa('{"id": "v104-1", "subtotal": 100, "valor_ajuste": -100, "total": 0}')` gravou a
  venda de graça, sem senha nenhuma (o cenário 104 caiu com "FALHOU: 1. a caixa não grava pela gravação do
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
    `authenticated` e `anon`), depois a venda que já existe (ajuste 1), depois a taxa negativa (GMD02, ajuste
    1), depois a conta (GMD02), depois o desconto (GMD01). A conta vem antes do desconto porque pega também o
    NaN, que o `numeric(12,2)` aceita e que nenhuma comparação de desconto pegaria.
  - **A venda que já existe passa direto para a chave única** (ajuste 1, corrige a decisão anterior, que dizia
    o contrário e estava errada). O gatilho roda antes da chave única; sem o atalho, a venda com desconto gravada
    sem autorização (antes da migration, ou pelo recuo) e reenviada pela fila recebia GMD01 para sempre, e a
    `autorizar_desconto` recusava autorizá-la ("Esta venda já foi registrada"), então ela ficava presa no aviso.
    O atalho é seguro: o INSERT cai na chave única e não grava nada (`ja_existia`); o upsert que tentasse trocar
    o desconto é recusado pela `venda_so_cancelamento` (a venda fechada não muda); o DELETE de `vendas` é
    proibido ao app, então a linha não some no meio; a consulta roda com o login de quem grava e é recortada
    pelo estabelecimento da venda, então o id de uma venda de outra loja não abre o atalho. Duas gravações
    simultâneas do mesmo id: a que ainda não foi confirmada não é vista e a outra é conferida normalmente.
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
  - **A venda já gravada não recebe autorização** (22023): a autorização só vale na gravação. Com o atalho do
    gatilho, a venda já gravada só fica guardada num caso: o reenvio dela chega com o estabelecimento bloqueado
    pela mensalidade, e a regra `vendas_assinatura_select` esconde a venda da consulta do gatilho, que roda com
    o login de quem grava. Regularizada a mensalidade, o aviso recebe essa recusa ("Esta venda já foi
    registrada") e libera a venda, sem gravar autorização; o reenvio seguinte cai no `ja_existia` e a tira da
    fila e do aviso (ajuste 2, corrige a frase anterior, que dizia que a venda já gravada nunca ficava guardada).
  - **Recuo** quando a função ainda não existe (PGRST202 ou 42883): a senha é conferida à parte pela
    `verificar_senha_admin`, como antes, sem dono da senha na tela.
  - **A recusa do banco no Receber** (GMD01 ou GMD02) tem frase própria no checkout. Para isso o
    `handleConfirmPayment` passou a devolver a recusa do banco com o código (antes trocava todo objeto que não
    fosse `Error` pelo recado genérico); as outras recusas seguem pelo `mensagemDeFalha`, como antes.
  - **A fila** ganhou um destino novo: a recusa marcada `guardarNaFila` (GMD01 e GMD02, para venda) deixa a
    op na fila com o carimbo `retida` e as passadas seguintes a pulam. `atualizarPorUid` libera. A venda
    guardada não conta no indicador "Enviando pedidos guardados" e não impede reler as comandas ao voltar para
    o app. Ajuste 1: a recusa pode dizer de qual venda a op depende (`vendaId`, gravado no carimbo).
  - **A receita e a nota da venda guardada esperam com ela** (ajuste 1). Antes de subir uma `insert_lancamento`
    (pelo `dados.venda_id`) ou uma `emitir_nfce` (pelo `vendaId`), o reenvio olha se a venda dela está guardada
    na fila; se está, a op fica guardada também, com o motivo `venda_guardada` e o id da venda, sem ir ao banco.
    Quando o gerente autoriza, a venda e o que esperava por ela saem da guarda juntos (`uidsParaLiberar`), e na
    passada seguinte a venda sobe primeiro, porque a fila não muda de ordem. O indicador de envio desconta tudo
    o que está guardado (`contarOpsGuardadas`), não só as vendas. A nota foi incluída junto com a receita: ela
    também depende da venda, e a função de borda a recusava a cada minuto ("a venda ainda não foi gravada").
  - **A autorização da venda guardada** é do desconto exato que ela leva, em reais (`fixo`), sobre a conta
    dela; a conta mandada nunca fica abaixo do desconto (a diferença de 1 centavo do subtotal não trava).
  - **O aviso** fica fixo no canto de cima, por cima das telas, para quem estiver logado, enquanto houver venda
    guardada deste estabelecimento: é dinheiro recebido fora do caixa. Ajuste 1: o botão Recolher o reduz a um
    selo no mesmo canto ("1 venda guardada"), que abre o aviso de novo; uma venda nova guardada abre o aviso
    sozinha. Ele fica abaixo do aviso de falha na carga, para o botão Recarregar nunca ficar coberto. O campo da
    senha aparece só com caixa, gerente ou admin logado (os cargos que a `autorizar_desconto` aceita); com outro
    cargo, o aviso diz "Para autorizar, entre neste aparelho com o usuário do caixa, do gerente ou do admin.".

**Por que é intuitivo.** O checkout não mudou de forma: o caixa vê o mesmo campo da senha, e o que muda é
ganhar a linha "Autorizado por" na conta. Quando o banco recusa no Receber, a frase diz onde tocar, com o
rótulo que o botão tem naquela hora ("Toque em Desconto e aplique o desconto de novo"). O aviso da venda guardada diz, em português do
balcão, o que aconteceu ("o dinheiro já foi recebido, mas a venda ainda não entrou no caixa"), o que é a
venda (comanda, total, desconto) e o que fazer (chamar um gerente), com o campo da senha e um botão só,
que fica parado até a senha ser digitada. Quem não pode digitar a senha lê quem precisa entrar, em vez de
receber uma recusa do banco. O aviso sai da frente num toque (Recolher) sem esconder que há venda guardada.
A venda que já tinha entrado no caixa sai do aviso do mesmo jeito que a autorizada, em vez de mostrar uma
recusa ("Esta venda já foi registrada") que contradiz o próprio aviso (ajuste 2).

## 4. Arquivos afetados
- `supabase/migrations/20270213_desconto_com_autorizacao.sql` (nova)
- `supabase/schema.sql` (a tabela `autorizacoes_desconto` e a nota do gatilho em `vendas`)
- `scripts/cenarios-banco/104-desconto-com-autorizacao.sql` (novo) e `scripts/cenarios-banco/rodar.sh`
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
  `VendaGuardada.jsx` e `AvisoVendasGuardadas.css` (novos); ajuste 2: `useVendaGuardada` libera a venda que o
  banco diz já registrada, e `descontoNoBanco.js` ganhou `vendaJaRegistradaNoBanco` e a frase do banco
- `src/test/mockApp.jsx` (padrões novos do contexto)
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md` (a regra do desconto, agora conferida no banco)
- Testes novos: `src/lib/descontoComAutorizacaoSqlGuard.test.js`,
  `src/features/caixa/regras/descontoNoBanco.test.js`, `src/features/caixa/desktop/AvisoVendasGuardadas.test.jsx`,
  `src/context/AppContext.vendaGuardadaNaFila.test.jsx`. Acrescentados: `PDVView.checkout.test.jsx` (o bloco do
  desconto reescrito), `useFinalizarPagamento.test.jsx`, `src/lib/offline/fila.test.js`,
  `AppContext.addSale.test.jsx`.

## 5. Critérios de aceite
1. O caixa e o gerente não gravam venda com desconto sem autorização, nem pela gravação do app, nem direto na
   tabela, nem com upsert. Prova: cenário 104, bloco 1 ("1. a caixa não grava pela gravação do app a venda com
   desconto sem autorização (o defeito)" e as seguintes).
2. A venda cujo total não fecha com subtotal, taxa e ajuste é recusada (GMD02) nos dois sentidos, sem
   subtotal a conta é zero, NaN não passa, e 1 centavo de diferença passa. Prova: cenário 104, bloco 2; guarda,
   "o gatilho recusa ao usuário comum a venda com desconto sem autorização e a conta que não fecha".
3. Com a autorização registrada, a venda com desconto passa, pela gravação do app e direto; a venda
   autorizada reenviada cai no `ja_existia`; a trilha guarda venda, modo, valor, conta, quem pediu (o login) e
   quem autorizou (o dono da senha). Prova: cenário 104, bloco 3.
4. Gerente logado sem senha recebe o pedido da senha, sem gastar tentativa; com a própria senha, autoriza.
   Prova: cenário 104, bloco 3 ("3. o gerente logado sem senha (ou em branco) recebe o pedido da senha").
5. A senha errada (e a do gerente desligado, de outro estabelecimento ou de quem não é gerência) devolve a
   recusa com a frase da janela, conta no limite e não grava; na sexta tentativa do minuto nem a certa passa;
   passado o minuto, a certa autoriza. Prova: cenário 104, bloco 4; guarda, "autorizar_desconto confere ...
   e a senha por último".
6. A autorização de outro estabelecimento ou de outra venda não serve, e a loja A não vê a da loja B. Prova:
   cenário 104, bloco 5.
7. Fixo e percentual com 1 centavo de folga; o percentual vale sobre a conta da própria venda; o percentual
   quebrado (33,333%) não perde centavo; a última autorização da venda vale; 100% zera a conta. Prova: cenário
   103, bloco 6.
8. O acréscimo passa sem autorização e com a conta conferida. Prova: cenário 104, bloco 7; teste "o acréscimo
   não pede senha nem vai ao banco".
9. A venda sem ajuste continua: com e sem taxa, zerada, só com o id, a do PDV rápido do celular com itens e
   pagamento, e direto na tabela. Prova: cenário 104, bloco 8.
10. A venda do delivery continua nascendo pela função do painel, com o total do pedido, mesmo diferente do
    subtotal mais a entrega. Prova: cenário 104, bloco 9; guarda, "não mexe na gravação da venda nem no
    delivery".
11. O servidor e o dono do banco continuam livres; com token de servidor e o usuário do app, não passa. Prova:
    cenário 104, bloco 10.
12. Só caixa, gerente e admin ativos no cadastro deste estabelecimento pedem desconto; os parâmetros são os da
    janela (venda, modo, valor, até 100 no percentual, até a conta no fixo); a mensalidade bloqueada recusa;
    nenhuma dessas recusas gasta tentativa; visitante não chama a função. Prova: cenário 104, bloco 11.
13. O caixa não lê a trilha nem escreve, muda ou apaga autorização; o gerente lê só a do estabelecimento dele;
    a pergunta do gatilho não responde fora dele. Prova: cenário 104, bloco 12; guarda, "a tabela de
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
    "ok: a migration 20270213_desconto_com_autorizacao aplica de novo sem erro"; guarda, "avisa o vigia do
    banco" e "os cenários reaplicam a migration depois da 20270211".
22. A guarda pega cada desvio da tabela, da função, da pergunta e do gatilho. Prova: os dois testes de
    mutantes da guarda (41 mutantes e a mensalidade depois da senha).

## 6. Edge cases
- **Desconto aplicado e depois removido** (Remover, na janela ou no resumo), ou checkout abandonado: a venda
  sai sem desconto, ou não sai; a autorização fica na trilha sem uso, ligada a um id que pode nunca virar
  venda. Ela não fica presa à conta que o gerente viu: o id é escolhido pelo aparelho, e pela API a
  autorização que ficou sem venda pode ser usada numa outra venda gravada com aquele id, com o percentual
  valendo sobre a conta dessa venda, que pode ser maior que a conta que o gerente viu. A coluna `base` é
  gravada e não é conferida. O efeito não passa do que o resíduo do subtotal vindo do aparelho já permite, e
  esse dá o mesmo prejuízo sem senha nenhuma (seção Resíduos); limitar o percentual à conta autorizada só
  passa a valer quando o preço for calculado no servidor (TD049). B-1 da revisão de segurança.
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
- **Venda com desconto gravada antes da migration (ou pelo recuo), com a resposta perdida, reenviada depois**:
  cai no `ja_existia` e sai da fila, sem aviso (ajuste 1; antes ficava presa no aviso para sempre).
- **A mesma venda reenviada com o estabelecimento bloqueado pela mensalidade**: o gatilho não a enxerga, ela
  recebe GMD01 e fica guardada com o aviso. Enquanto a mensalidade está bloqueada, a senha no aviso volta a
  frase da mensalidade. Regularizada, a senha no aviso libera a venda (o banco diz que ela já foi registrada),
  e o reenvio a tira da fila e do aviso, sem gravar nada (ajuste 2; antes ficava no aviso para sempre, dizendo
  que não tinha entrado no caixa).
- **Venda guardada com a receita e a nota atrás dela**: as duas ficam guardadas com a venda e sobem logo depois
  dela, quando o gerente autoriza. No fiado, a conta a receber é a mesma operação e também espera.
- **Garçom ou outro cargo logado no aparelho com venda guardada**: o aviso mostra a venda e pede para entrar
  com o usuário do caixa, do gerente ou do admin, sem o campo da senha.
- **Venda guardada e a internet caída na hora de autorizar**: o aviso diz que a senha só é conferida online;
  a venda continua guardada.
- **Duas vendas guardadas**: o aviso lista as duas, cada uma com o próprio campo da senha.
- **Venda guardada de outro estabelecimento no mesmo navegador**: não aparece no aviso desta sessão (fica
  para o dono, como toda op de outro estabelecimento), nem logo depois de trocar de login na mesma aba,
  durante a carga do estabelecimento novo; e a sessão nova não a tira da guarda (A-01 da revisão de
  segurança).
- **Muitas tentativas no aviso**: a frase do banco no aviso; a venda continua guardada.
- **Percentual com mais de quatro casas**: guardado com quatro; a diferença no desconto fica abaixo de 1
  centavo até contas de dezenas de milhares de reais.

## 7. Ordem segura de publicação
1. Deploy do app primeiro. O app novo funciona com e sem a migration: sem a `autorizar_desconto`, confere a
   senha à parte e aplica o desconto como antes, e a venda passa porque não há gatilho.
2. **Antes de aplicar a migration, cada caixa precisa estar na versão nova** (ajuste 2, corrige o ajuste 1).
   Duas coisas do app decidem o passo. Primeiro, o aparelho só procura versão nova quando a página carrega, ou
   quando a aba volta a ficar visível depois de pelo menos 5 minutos escondida (`src/main.jsx` e
   `src/lib/checagemDeVersao.js`); não há procura periódica. A aba do PDV que fica na frente o turno inteiro,
   aberta antes do deploy, nunca procura a versão nova, e o aviso "Versão nova do sistema pronta" nunca aparece
   nela. Segundo, achar a versão nova não basta: o app é instalado com atualização por aviso (`registerType:
   "prompt"`), e a versão nova fica esperando o toque em **Atualizar**. Recarregar só faz procurar; fechar as
   abas e abrir de novo também não basta sozinho, porque o app abre com a versão velha guardada no aparelho,
   baixa a nova por trás e mostra o aviso de novo. Então, depois do deploy, em cada computador e celular de
   caixa, e em cada aba do sistema aberta nele (o mais simples é deixar uma aba só por aparelho):
   1. recarregue a página (é o que faz o aparelho procurar a versão nova; recarregar sozinho não troca a
      versão);
   2. espere o aviso "Versão nova do sistema pronta" (leva alguns segundos, o tempo de baixar a versão nova) e
      toque em **Atualizar**;
   3. depois recarregue mais uma vez, com internet, e confira que o aviso não volta.

   Se, com internet, o aviso não aparecer em meio minuto depois de recarregar, a aba já está na versão nova:
   siga para a próxima. As outras abas abertas no aparelho em geral recarregam sozinhas quando uma toca em
   Atualizar; confira cada uma pelo mesmo passo. Só então aplique a migration.
3. Aplicar a migration `20270213_desconto_com_autorizacao.sql` no SQL Editor, **com a internet do salão
   estável**, de preferência fora do movimento.
4. O que acontece com quem ficou na versão velha. A aba velha deixa de gravar venda com desconto: ela confere
   a senha só na tela, o banco recusa a venda no Receber com GMD01, e a tela velha mostra "Não foi possível
   registrar o pagamento" (nada é gravado errado). A venda com desconto que a aba velha deixou na fila sem
   internet: se quem a reenvia é o app novo, ela fica guardada com o aviso no caixa até um gerente autorizar;
   **se quem a reenvia é a própria aba velha, ela é descartada**, porque a aba velha não tem o destino
   "guardar" e descarta toda recusa, como antes. E a aba velha descarta também a venda que a aba nova do mesmo
   aparelho já tinha guardado (ajuste 2): a fila é uma só para todas as abas do aparelho (IndexedDB,
   sincronizado entre as abas), o código velho não conhece o carimbo `retida`, e, quando a aba velha pega a vez
   de enviar a fila, reenvia a venda guardada, recebe GMD01 e a descarta. Uma venda que já estava no aviso ("O
   dinheiro já foi recebido...") some sem rastro. Esse é o caso exato que o dono decidiu (desconto lançado sem
   internet numa aba antiga, e a internet volta): a aba antiga reenvia assim que a rede volta, recebe GMD01 e
   descarta a venda, com o dinheiro na gaveta e a comanda já apagada pela mesma fila. **Por isso o passo 2 não
   é opcional.**

## Resultado do build (2026-12-19)
22 de 22 critérios em sim. Vistos falhando antes da correção, pelo motivo certo: no cenário 104, com a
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
no cenário 104. `npm run lint` sem erro; `npm test` 517 arquivos e 7262 testes, verde; `npm run build`
limpo; `npm run cenarios-banco` 1023 conferências, 0 falhas, com a migration nova aplicando duas vezes.
Migration nova: `20270213_desconto_com_autorizacao.sql`, ainda não aplicada no Supabase. Nada do delivery foi
editado.

## Resíduos e pendências (registrados, fora deste item)
- **Preço calculado no servidor.** O subtotal e o preço de cada item continuam vindo do aparelho: quem baixa
  o preço do item, ou mente no subtotal, dá desconto sem declarar, e a conferência da conta não pega (ela
  confere que o total fecha com o subtotal declarado). Só o preço calculado no servidor fecha isso, com
  combos, escolhas com regra de média e conversões; e a comanda em `pending` continua editável por qualquer
  logado (TD040). Vai para o backlog como item próprio.
- **Taxa de serviço desligada** continua livre (decisão do integrador): o `valor_taxa` vem do aparelho. A
  negativa é recusada desde o ajuste 1.
- **Soma dos pagamentos** não é conferida (troco).
- **Venda guardada por conta que não fecha (GMD02)** não tem ação no aviso: nenhum produtor do app gera essa
  venda (o app calcula o total pela mesma conta, e nenhum manda taxa negativa), então o caso é teórico. O aviso
  diz para anotar a comanda e o total e falar com o suporte; a venda fica guardada no aparelho, e o aviso pode
  ser recolhido no selo (ajuste 1). Uma ação de conferência pela gerência (refazer a conta e autorizar a
  diferença) fica como pendência, se o caso aparecer.
- **Venda guardada depois de ter entrado na tela do mesmo aparelho**: a venda que o próprio app novo
  enfileirou e o banco depois guardou (só no recuo, com a migration aplicada entre aplicar e Receber, sem
  internet) continua na lista de vendas da tela até recarregar. A da aba velha, que é o caso esperado, não
  aparece na tela do app novo.
- **A aba velha que drena a fila do aparelho** descarta a venda recusada (ela não tem o código novo). Como a
  fila é uma só para todas as abas do aparelho e o código velho não conhece o carimbo `retida`, ela também
  reenvia a venda que a aba nova já tinha guardado, recebe GMD01 e a descarta, e sobe a receita dessa venda,
  que bate na chave estrangeira e é descartada (ajuste 2): uma venda que já estava no aviso some sem rastro
  quando uma aba velha do mesmo aparelho pega a vez de enviar a fila. Recarregar sozinho NÃO resolve (seção 7).
  Mitigado pela ordem segura: todas as abas de todo caixa na versão nova antes da migration, pelo passo 2 da
  seção 7. **O caso que o dono decidiu (guardar a venda com
  aviso, sem sumir) ainda perde a venda quando quem reenvia é a aba antiga.** Fechar isso no banco pede uma
  janela de transição, decisão do dono: por um prazo curto depois da migration, a venda com desconto sem
  autorização seria aceita com uma marca para a gerência conferir (ou iria para uma quarentena no banco, fora
  do faturamento), em vez de recusada; passado o prazo, a recusa volta. Não foi feito nesta rodada.
- **O aviso de falha na carga e o das vendas guardadas no celular**: os dois ficam no topo; o de falha fica por
  cima (o botão Recarregar não pode ficar coberto) e tampa o começo do aviso da venda até recarregar.
- **Desconto autorizado e removido** deixa a autorização na trilha sem venda; um relatório de descontos
  autorizados precisa cruzar com `vendas.valor_ajuste`.
- **Autorização sem venda vale para outra venda com o mesmo id** (B-1 da revisão de segurança): o id é
  escolhido pelo aparelho, e pela API a autorização que ficou sem venda (checkout abandonado, desconto
  removido) pode ser usada numa outra venda com aquele id, com o percentual sobre a conta dessa venda, que pode
  ser maior que a conta que o gerente viu; a coluna `base` é gravada e não é conferida. O efeito não passa do
  resíduo do subtotal vindo do aparelho, que dá o mesmo prejuízo sem senha nenhuma; limitar o percentual à
  conta autorizada só passa a valer quando o preço for calculado no servidor (TD049).

## Ajuste 1 da revisão (2026-12-19)
O revisor independente apontou três pontos obrigatórios e três menores. Cada um foi conferido no código antes
de mexer; todos se confirmaram.

**Obrigatórios**
1. **A venda já gravada voltava pela fila e ficava presa.** Confirmado: o gatilho roda antes da chave única,
   então o reenvio da venda com desconto gravada sem autorização (antes da migration, ou pelo recuo) recebia
   GMD01, ficava guardada, e a senha certa no aviso voltava "22023 Esta venda já foi registrada". A decisão
   antiga da seção 3 dizia o contrário e estava errada. Correção: o gatilho deixa a venda já gravada seguir
   para a chave única (seção 3, "A venda que já existe passa direto para a chave única"), e ela sai da fila no
   `ja_existia`. Visto falhando antes: "FALHOU: 13. o reenvio da venda com desconto já gravada sem autorização
   cai no ja_existia, sem recusa" e, na guarda, "o reenvio da venda já gravada recebe a recusa em vez de cair
   no ja_existia".
2. **A receita da venda guardada se perdia na mesma passada.** Confirmado: a `insert_lancamento` com o
   `venda_id` da venda guardada batia na chave estrangeira (23503), que não é erro de rede, e saía da fila de
   vez. Correção: a receita e a nota esperam com a venda e saem da guarda junto (seção 3, "A receita e a nota
   da venda guardada esperam com ela"). Visto falhando antes: o teste da fila com venda, receita e nota caiu
   com "expected 1 to be 3" (a receita tinha saído da fila).
3. **A ordem segura dependia de recarregar, e recarregar não troca a versão.** Confirmado em
   `vite.config.js` (`registerType: "prompt"`) e `src/lib/atualizacaoDoApp.js`: com a aba na frente, a versão
   nova espera o toque em Atualizar. Correção: a seção 7 foi reescrita (Atualizar ou fechar todas as abas
   antes da migration, internet estável) e o resíduo diz, em uma frase, que o caso que o dono decidiu ainda
   perde a venda na aba antiga, com a proposta da janela de transição para ele decidir.

**Menores**
4. **Taxa de serviço negativa** (corrigido): o gatilho recusa `valor_taxa < 0` ao usuário comum, com GMD02 e a
   frase "A taxa de serviço da venda não pode ser negativa.". Visto falhando antes, no banco dos cenários: com
   o login da caixa, `subtotal` 100, `valor_taxa` -50 e `total` 50 voltaram `gravada`, e o INSERT direto com
   `subtotal` 200, `valor_taxa` -150 e `total` 50 gravou sem recusa; na guarda, "a taxa de serviço negativa
   passa, e é desconto sem senha". Optei pelo gatilho e não por um CHECK: o CHECK pegaria também o servidor, o
   dono do banco e a venda do delivery (que não pode ser recusada pela trava nova), e exigiria conferir as
   vendas já gravadas em produção, que é leitura que não faço daqui.
5. **O aviso não saía da frente e pedia senha a quem não pode autorizar** (corrigido): botão Recolher, selo com
   o número de vendas, reabertura sozinha com venda nova, campo da senha só com caixa, gerente ou admin logado.
   A sobreposição com o aviso de falha na carga ficou resolvida pela ordem (o de falha por cima) e registrada
   nos resíduos.
6. **A frase do Receber citava um rótulo que não está na tela** (corrigido): "Toque em Desconto e aplique o
   desconto de novo, com a senha de um gerente ou admin.".

**Critérios novos**
23. A venda com desconto já gravada sem autorização e reenviada cai no `ja_existia`; o upsert que não faz nada
    passa sem gravar; o upsert que tenta trocar o desconto é recusado pela trava da venda fechada; a venda sem
    desconto reenviada com desconto não ganha o desconto; o id de uma venda de outra loja não abre o atalho.
    Prova: cenário 104, bloco 13; guarda, "o gatilho recusa ... e deixa a venda já gravada cair no ja_existia"
    e os mutantes do atalho.
24. A taxa de serviço negativa é recusada com GMD02, pela gravação do app e direto, até de 1 centavo. Prova:
    cenário 104, bloco 13 ("13. a caixa não grava pela gravação do app uma taxa de serviço negativa" e as
    seguintes); guarda, mutantes da taxa.
25. A receita e a nota fiscal da venda guardada ficam guardadas com ela, sem ir ao banco nem sair da fila, não
    contam como "enviando", e sobem logo depois dela quando o gerente autoriza; a receita de venda não guardada
    segue normal. Prova: `AppContext.vendaGuardadaNaFila.test.jsx`, "a receita e a nota da venda guardada
    esperam com ela..." e "a receita de uma venda que não está guardada segue normal";
    `descontoNoBanco.test.js`, "vendaGuardadaDaOp", "uidsParaLiberar" e "contarOpsGuardadas".
26. A venda com desconto que já estava no banco sai da fila no reenvio, sem ficar guardada nem mostrar aviso.
    Prova: `AppContext.vendaGuardadaNaFila.test.jsx`, "a venda com desconto que já estava no banco sai da fila
    no reenvio, sem ficar guardada".
27. O aviso recolhe num selo com o número de vendas, o selo o abre de novo, e uma venda nova guardada o abre
    sozinha. Prova: `AvisoVendasGuardadas.test.jsx`, os dois testes de recolher.
28. Com um cargo que não autoriza desconto logado, o aviso pede para entrar com o usuário do caixa, do gerente
    ou do admin, sem o campo da senha; com o caixa, o campo aparece. Prova: `AvisoVendasGuardadas.test.jsx`, os
    dois testes de cargo; `descontoNoBanco.test.js`, "cargoAutorizaNoAparelho".
29. A recusa do Receber cita o rótulo que o botão tem com o desconto aplicado. Prova: o teste do checkout "o
    banco recusa a venda sem a autorização..." e `descontoNoBanco.test.js`, "falhaAoConfirmarVenda".
30. A ordem segura da seção 7 pede a versão nova pelo botão Atualizar antes da migration. Prova: seção 7 deste
    spec (documento, sem teste).

**Resultado do ajuste.** 30 de 30 critérios em sim. Testes novos: 18 (11 nas regras, 4 no aviso, 3 na fila);
10 conferências novas no cenário 104 (97 ao todo). Vistos falhando antes, pelo motivo certo: o cenário 104 no
bloco 13 e, rodada à parte, a taxa negativa gravando; a guarda com os dois problemas novos e o mutante que não
achava o segundo GMD02; nas regras, as funções novas não existiam e a frase citava "Desconto / Acréscimo"; o
teste da fila com a receita ("expected 1 to be 3"); no aviso, os testes de recolher e de cargo; no checkout, a
frase nova não aparecia. O teste "a venda com desconto que já estava no banco sai da fila..." passou já antes,
porque o banco falso do teste já devolvia `ja_existia` antes de conferir o desconto (ele documenta o contrato
que o banco passou a cumprir; a prova do defeito é o cenário 104); "o caixa logado vê o campo da senha",
"a receita de uma venda que não está guardada segue normal" e "contarOpsGuardadas" também passariam antes ou
nasceram depois da função, e descrevem o que continua. `npm run lint` sem erro; `npm test` 517 arquivos e 7280
testes, verde; `npm run build` limpo; `npm run cenarios-banco` 1033 conferências, 0 falhas, com a migration
aplicando duas vezes. A migration continua não aplicada no Supabase, e foi editada no lugar (não há outra a
aplicar). Nada do delivery foi editado; a venda do delivery continua passando pelo gatilho sem conferência
(cenário 104, bloco 9).

## Ajuste 2 da revisão (2026-12-19)
O revisor independente apontou um ponto obrigatório e dois menores. Cada um foi conferido no código antes de
mexer; todos se confirmaram.

**Obrigatório**
1. **A ordem segura do ajuste 1 ainda não garantia a versão nova em cada caixa.** Confirmado: `src/main.jsx`
   registra o service worker com `registerType: "prompt"` e liga só a `instalarChecagemDeVersao`, que procura
   versão nova quando a aba volta a ficar visível depois de pelo menos 5 minutos; fora isso, o navegador só
   procura quando a página carrega. Não há procura periódica. A aba do PDV que fica na frente o turno inteiro,
   aberta antes do deploy, nunca procura, então o aviso "Versão nova do sistema pronta" nunca aparece nela: a
   frase "Com a aba na frente, como fica a do PDV no turno, o aviso aparece e espera o toque" era falsa para
   essa aba, e o passo "conferir que o aviso de versão nova sumiu" passava justamente nela. Fechar as abas e
   abrir de novo também não bastava sozinho: o app abre com a versão velha guardada no aparelho e só depois
   baixa a nova, de novo com o aviso. Correção: o passo 2 da seção 7 foi reescrito como o revisor propôs
   (recarregar para procurar, esperar o aviso, tocar em Atualizar, recarregar de novo com internet e conferir
   que o aviso não volta), sem a frase falsa, e a linha igual do cabeçalho da migration também. Acrescentei,
   conferido no mesmo código, que o passo vale para cada aba aberta no aparelho: o toque em Atualizar numa aba
   troca a versão guardada, mas a outra aba já aberta continua rodando o código velho até recarregar. A
   migration mudou só no comentário e continua não aplicada.

**Menores**
2. **O resíduo da aba velha dizia menos do que acontece** (corrigido no texto). Confirmado em
   `src/lib/offline/storageIdb.js` (a fila mora num IndexedDB espelhado entre as abas por um
   `BroadcastChannel`) e em `src/app/useDrenoFilaOffline.js` (uma aba por vez envia a fila, pela trava entre
   abas). O código velho não conhece o carimbo `retida`, então a aba velha reenvia também a venda que a aba nova
   guardou, recebe GMD01 e a descarta. O passo 4 da seção 7 e o resíduo dizem isso agora; a mitigação continua
   a mesma, com o passo 2 corrigido.
3. **A venda já gravada ficava no aviso para sempre quando o reenvio chegava com a mensalidade bloqueada**
   (corrigido). Confirmado: a regra `vendas_assinatura_select` (20260720) esconde as vendas da consulta do
   atalho do gatilho, que roda com o login de quem grava; o reenvio recebe GMD01 e fica guardado; regularizada a
   mensalidade, as passadas pulam a venda guardada, e a senha certa no aviso voltava "22023 Esta venda já foi
   registrada, e o desconto dela não muda mais.". Correção, a que o revisor propôs: quando a
   `autorizar_desconto` recusa com essa frase (`vendaJaRegistradaNoBanco`, com o código 22023 e a frase que a
   guarda confere com a migration), o `useVendaGuardada` libera a venda (`liberarVendaGuardada` e
   `aoLiberar`), sem mostrar a recusa; a passada seguinte cai no `ja_existia` e a tira da fila e do aviso. Não
   pede a senha certa (a função recusa a venda já gravada antes de conferir a senha), e não precisa: nada é
   autorizado nem gravado, e a venda só sai da fila se o banco a tiver (se não tivesse, voltaria GMD01 e ficaria
   guardada de novo). Optei por não mexer no atalho do gatilho, que continua recortado pelo login de quem grava
   (o id de outra loja não o abre). A frase da seção 3 foi ajustada.

**Critérios novos**
31. A ordem segura da seção 7 pede, em cada aba de cada aparelho de caixa, recarregar para procurar a versão
    nova, esperar o aviso, tocar em Atualizar e recarregar de novo com internet conferindo que o aviso não
    volta; não diz mais que o aviso aparece sozinho na aba que fica na frente; o cabeçalho da migration diz o
    mesmo. Prova: seção 7 e cabeçalho de `20270213_desconto_com_autorizacao.sql` (documento, sem teste).
32. O passo 4 da seção 7 e o resíduo da aba velha dizem que ela descarta também a venda que a aba nova do mesmo
    aparelho já tinha guardado. Prova: seção 7 e Resíduos (documento, sem teste).
33. A venda guardada que o banco diz já registrada sai da guarda sem gravar autorização, o reenvio cai no
    `ja_existia` e ela sai da fila e do aviso; outra recusa de parâmetro continua no aviso, com a venda guardada.
    No banco: com a mensalidade bloqueada, o reenvio da venda já gravada recebe GMD01; regularizada, a
    autorização dela é recusada com a frase que o app usa, com qualquer senha e sem gastar tentativa, e o
    reenvio cai no `ja_existia`. Prova: `AppContext.vendaGuardadaNaFila.test.jsx`, "a venda guardada que o
    banco diz já registrada sai da guarda e da fila, sem gravar nada"; `AvisoVendasGuardadas.test.jsx`, "a venda
    que o banco diz já registrada sai da guarda..." e "outra recusa de parâmetro fica no aviso...";
    `descontoNoBanco.test.js`, "vendaJaRegistradaNoBanco"; guarda, "as frases da janela são as que o banco
    devolve"; cenário 104, bloco 14.

**Resultado do ajuste.** 33 de 33 critérios em sim. Testes novos: 5 (2 nas regras, 2 no aviso, 1 no contexto
da fila), mais a conferência da frase na guarda e 6 conferências novas no cenário 104 (103 ao todo). Vistos
falhando antes, pelo motivo certo: no aviso, a senha certa com a resposta "Esta venda já foi registrada" não
liberava a venda ("expected vi.fn() to be called with arguments: [ 'u-1' ]"); no contexto da fila, a venda
continuava guardada e o reenvio não acontecia ("expected [ ... ] to have a length of 2 but got 1"); nas regras,
a função e a frase não existiam; na guarda, a frase não existia no módulo de regras. "outra recusa de parâmetro
fica no aviso" passou já antes e descreve o que continua. O bloco 14 do cenário 104 passou já antes, porque o
banco não mudou: a primeira conferência reproduz a prova do revisor (GMD01 com a mensalidade bloqueada), e as
outras provam o contrato em que a correção do app se apoia (a recusa com a frase, sem gastar tentativa, e o
`ja_existia` depois). Os pontos 1 e 2 são de documento, sem teste. `npm run lint` sem erro; `npm test` 517
arquivos e 7285 testes, verde; `npm run build` limpo; `npm run cenarios-banco` 1039 conferências, 0 falhas,
com a migration aplicando duas vezes. A migration mudou só no comentário do cabeçalho e continua não aplicada
no Supabase. Nada do delivery foi editado.

## Integração da rodada (revisão de segurança, 2026-12-19)
A revisão de segurança da rodada apontou um achado de gravidade média (A-01), confirmado pela verificação
adversarial, e um ponto de documento (B-1). Os dois foram conferidos no código antes de mexer.

**A-01, a venda guardada de outro estabelecimento aparecia no aviso depois de trocar de login na mesma aba**
(corrigido). O caixa de A sai e alguém de B entra na mesma aba. A lista das vendas guardadas era calculada com
o estabelecimento da sessão só quando a fila era relida (na hidratação, no fim de cada passada do reenvio,
quando a fila mudava em outra aba e ao liberar); o logout e o login não reliam, e o reenvio só roda depois da
carga. Enquanto a carga de B rodava, o aviso mostrava a venda guardada de A (comanda, total e desconto) e
deixava digitar a senha: a autorização ia ao banco com o login de B e o id da venda de A (gravava uma
autorização avulsa em B e gastava tentativa de senha de B), e o liberar tirava a venda de A da guarda, porque
não conferia o estabelecimento. O banco não misturava nada e a venda não se perdia (quando A voltava, ela
recebia GMD01 e ficava guardada de novo), mas o edge case da seção 6 e a regra de que um estabelecimento nunca
vê nada de outro eram quebrados. A correção é em camadas, sem depender do momento da releitura:
- cada item da lista guarda o estabelecimento da op (`vendasGuardadasDaFila`);
- a lista que o `OfflineProvider` expõe mostra só as do estabelecimento da sessão, conferido a cada desenho.
  O estabelecimento é o do token (`tenantIdRef`, o mesmo com que a fila carimba cada op e o reenvio filtra),
  e é a troca de quem está logado (`currentUser`, de `useSessao`) que redesenha o provedor e o lê de novo. O
  `tenant` da sessão não serve aqui: ele vem da carga e continua o do estabelecimento anterior até a carga do
  novo terminar;
- a lista é relida quando muda quem está logado ou o estabelecimento da sessão, inclusive no logout e ao
  recarregar a página com a sessão restaurada. A comparação é feita a cada desenho confirmado, com a última
  chave (login e estabelecimento) guardada num ref, e não por lista de dependências do efeito: ao restaurar a
  sessão, o ref do estabelecimento muda num desenho que o React pode descartar, guardando as dependências
  novas sem rodar o efeito (achado menor da revisão da correção; já acontecia antes dela);
- o liberar recusa a venda de outro estabelecimento e não leva junto nada de outro estabelecimento
  (`uidsParaLiberar` recebe o estabelecimento da sessão).

Para o estabelecimento certo nada muda: a venda guardada continua no aviso, não sobe sozinha e sobe com a
senha do gerente. Nada mudou no banco nem na migration.

**B-1, a autorização sem venda** (documento). A seção 6 dizia que a autorização que ficou sem venda "só vale
para a venda daquele id", o que promete mais do que entrega. A frase foi reescrita com o que acontece, e a
mesma linha foi para os Resíduos. Nada mudou no banco nem no app.

**Critério novo**
34. Depois de sair e entrar com outro estabelecimento na mesma aba, o aviso não mostra a venda guardada do
    anterior, nem durante a carga do novo nem depois, e nenhum desenho sem login ou com o login novo expõe
    essa venda; o liberar pela sessão nova não tira a venda do anterior da guarda, nada vai ao banco para
    autorizá-la e ela não é reenviada; quando o estabelecimento anterior volta a entrar, a venda dele está no
    aviso já durante a carga, não sobe sozinha e sobe com a senha do gerente. Prova:
    `AppContext.vendaGuardadaNaFila.test.jsx`, os três testes de "troca de estabelecimento na mesma aba";
    `descontoNoBanco.test.js`, "a venda guardada de outro estabelecimento não sai da guarda por esta sessão" e
    "o que espera por uma venda com o mesmo id, mas de outro estabelecimento, fica".

**Vistos falhando antes, pelo motivo certo.** No contexto, com o provedor de antes: durante a carga de B, a
lista trazia a venda de A ("expected [ { … } ] to deeply equal []"); o liberar pela sessão de B tirou o
carimbo da venda de A ("expected null to match object { motivo, codigo }"); e, com A de volta, a venda dele só
reaparecia depois do reenvio ("expected [] to deeply equal [ ObjectContaining … ]"). Nas regras, com a função
de antes, os dois testes novos e o item com o estabelecimento falharam. Conferido também por mutação, uma
camada de cada vez: sem a conferência a cada desenho cai o primeiro teste do contexto, sem a releitura na
troca de login cai o terceiro, e com o liberar sem o estabelecimento da sessão cai o segundo. Os testes de
`uidsParaLiberar` que já existiam passaram a mandar o estabelecimento (a assinatura mudou) e, com a função de
antes, continuam passando: para o estabelecimento certo, o comportamento é o mesmo. O item esperado de
`vendasGuardadasDaFila` ganhou o campo `tenant`.

**Recarregar sem internet** (achado menor da revisão da correção, corrigido na integração). Com a sessão
restaurada sem internet, o reenvio não roda e a releitura na troca de login é o único caminho para a venda
guardada do próprio estabelecimento chegar ao aviso; com a lista de dependências ela não disparava, e a venda
ficava fora do aviso até a rede voltar (sem se perder). Teste novo no contexto da fila, visto falhando antes
("expected [] to deeply equal [ ObjectContaining … ]"); as oito sondas do revisor passam.

**Verificação.** Testes novos: 6 (4 no contexto da fila, 2 nas regras). `npm run lint` sem erro; `npm test`
517 arquivos e 7290 testes, verde; `npm run build` limpo. A migration não foi editada e continua não aplicada
no Supabase. Nada do delivery foi editado.
