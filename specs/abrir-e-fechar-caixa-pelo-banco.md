# TD046 e TD044: abrir e fechar o caixa pelo banco, e a gaveta conferida no banco na retirada

## 1. Escopo
As janelas Abrir Caixa, Fechar Caixa e Movimentar dinheiro (barra lateral do computador) continuam as
mesmas, com os mesmos campos e botões. O que muda é quem grava e o que o banco confere:

- **Abrir o caixa pelo banco (TD046).** O botão Abrir Caixa chama a função `abrir_caixa(p_fundo)`, que
  grava o fundo, a hora de abertura e o caixa aberto numa transação só. A hora é a do servidor, e não a
  do aparelho, no formato que a 20270214 aceita como sessão ("2026-12-19T12:34:56.789Z"). Abrir o caixa
  já aberto é recusado: "O caixa já está aberto.".
- **Fechar o caixa pelo banco (TD046).** O Confirmar Fechamento chama `fechar_caixa(p_fechamento)`, que
  grava o fechamento (a mesma tabela e os mesmos campos de antes) e fecha o caixa numa transação só,
  com quem fechou pelo login e a hora do servidor. Fechar o caixa já fechado é recusado: "O caixa já
  está fechado, este fechamento não foi registrado.".
- **A caixa não grava mais o caixa direto.** A regra `config_write_caixa_sessao` fica só com
  `ponte_endereco`: pela API, a caixa não grava mais uma data de abertura nova (que zerava a soma das
  retiradas sem senha do TD047), não muda o fundo (que a gaveta soma) nem marca o caixa aberto ou
  fechado. E o fechamento só nasce pela função (gatilho `fechamento_so_pela_funcao`).
- **Uma coisa por vez.** Abrir, fechar, retirar e reforçar o troco passam um de cada vez no
  estabelecimento (a trava da 20270214, agora antes de ler o caixa aberto): a retirada que chega no
  instante do fechamento espera e é recusada com o caixa fechado, em vez de gravar no caixa já fechado.
- **A gaveta conferida no banco (TD044).** A `registrar_movimento_caixa` recusa a retirada maior que o
  dinheiro na gaveta da sessão, com a mesma conta da janela, e com a frase da janela e o valor que o
  banco contou ("A gaveta tem R$ 80,00, não dá para retirar mais que isso."). Antes só a janela
  recusava. Das vendas, a gaveta conta só as com a hora até agora mais 10 minutos e, de cada venda, no
  máximo o total dela (ajuste da revisão, seção "Ajuste da revisão").

Por que a tela continua intuitiva: nada novo para ler ou clicar. As recusas aparecem no aviso de
sempre, em português do balcão. Quando outro aparelho já abriu ou já fechou o caixa, a janela sai e a
tela passa a mostrar o caixa como ele está, com o aviso dizendo o que aconteceu ("este fechamento não
foi registrado", ou, se a tentativa anterior deste aparelho ficou sem resposta, "a tentativa anterior
pode ter sido registrada" e onde conferir), em vez de deixar a pessoa numa janela que não serve mais.
Abrir Caixa e Fechar Caixa só aparecem para quem o banco deixa abrir e fechar. Nas outras recusas (sem
internet, mensalidade) a janela fica aberta, com o fundo digitado ou a contagem feita, para tentar de
novo sem refazer nada. Na retirada, a recusa do banco aparece no mesmo aviso em vermelho da janela, com
quanto o sistema contou na gaveta.

## 2. Fora de escopo
- **A gerência gravando a config direto.** Gerente e admin continuam com a regra
  `config_write_gerente_admin`, que grava qualquer chave da config, inclusive as do caixa e o
  `limite_sangria`. O pedido desta rodada é tirar a escrita da caixa; fechar para a gerência mexe numa
  regra de todas as chaves de gestão e fica registrado como resíduo.
- **A conferência do fechamento no banco.** Os números do fechamento (vendas, esperado, contado) vêm da
  janela, como antes; o banco grava, troca quem fechou e a hora, e não recalcula a contagem.
- **Comandas abertas no fechamento.** A janela não deixa fechar com comanda aberta; o banco não confere
  isso (resíduo).
- **TD045**: a gerência sem senha na retirada (o pagamento de entregador) continua passando sem senha,
  com o próprio nome. Agora ela também não passa da gaveta.
- Qualquer mudança no delivery (`src/features/delivery`, `src/pages/delivery`, o módulo de delivery do
  celular, funções e migrations do delivery). A conta da gaveta do delivery (`DeliveryView.jsx`) não foi
  editada e é a mesma da janela; a função `fuso_valido` (migration do delivery) é só chamada.
- A fila sem internet (rodada 212), o estoque (rodada 214), os relatórios e a `registrar_venda_completa`
  (rodada 215).
- Aplicar a migration no Supabase, backlog, notas de atualização e histórico do loop: ficam com o dono e
  com a integração da rodada.

## 3. Origem e decisões que este item honra
- Rodada 213. Itens TD046 e TD044 de `docs/09_BACKLOG/tech-debt.md`. O TD046 veio da decisão do dono na
  rodada 211 ("reabrir pela API e zerar a soma fica para o TD046"); o TD044, da rodada 208 (fica para
  depois).
- Confirmado antes da correção, no banco montado pelos cenários sem a migration (cenário 106 rodado com
  as conferências avisando em vez de parar): "FALHOU: 3. a caixa não grava mais uma data de abertura
  nova (o defeito: gravava, e zerava a soma)" e "FALHOU: 3. a soma não zerou: a de 60 pede a senha",
  com a caixa gravando a sessão pela API e tirando 150 e depois 60 sem senha com o limite em 200;
  "FALHOU: 5. só com o fundo, a gaveta tem o fundo (o defeito: a retirada maior que a gaveta
  passava)"; e, no bloco 6 do cenário completo, com a retirada da 20270214, "ok: 6. com a retirada de
  antes, ela grava no caixa já fechado (o defeito: lia o caixa aberto antes da trava)".
- CLAUDE.md: tela não fala com o Supabase (a chamada fica em `features/caixa/dados`), regras puras com
  teste (`features/caixa/regras`), segurança multi-estabelecimento (tudo recortado por
  `tenant_atual_id()`, trava por estabelecimento, mensalidade com `IS NOT TRUE`), migration idempotente
  que termina avisando o vigia, sem travessão nem emoji no texto de tela.
- **Decisões tomadas aqui:**
  - **A trava é a mesma da 20270214** (`pg_advisory_xact_lock(hashtextextended('caixa_retirada:' ||
    v_tenant::text, 0))`) nas três funções, e na `registrar_movimento_caixa` ela **sobe** para antes de
    ler o caixa aberto, para a retirada e o reforço. Na 20270214 a trava ficava só na retirada, depois de
    ler o caixa aberto: a retirada que esperava um fechamento gravava no caixa já fechado (o bloco 6 do
    cenário mostra). O reforço passa a esperar também, porque o reforço que entra no instante do
    fechamento ficaria fora das duas conferências. As recusas de antes (cargo, cadastro, mensalidade,
    tipo, valor, motivo) continuam sem segurar a trava. O nome da chave ficou `caixa_retirada`, o mesmo,
    para a aba e a função da 20270214 (o cenário 105 reaplica a 20270214) esperarem a mesma trava.
  - **Códigos próprios**: `GMC05` para o caixa já aberto (novo) e `GMC06` para a gaveta (novo);
    `GMC04`, o caixa fechado da retirada, também para o caixa já fechado no fechamento (é o mesmo
    estado). Os códigos em uso eram `GMC01`, `GMC03` e `GMC04` (`GMC02` e `GMC09` só aparecem como
    mutantes nas guardas). A integração confere que as rodadas paralelas não usaram os mesmos.
  - **A conta da gaveta no banco é a da janela** (`dinheiroNaGaveta` no `DesktopLayout.jsx`):
    `round(fundo, 2)` + das vendas do estabelecimento com `cancelada IS NOT TRUE`, `at >= início` e
    `at <= now() + 10 minutos`, por venda, o menor entre a soma do `valor` dos pagamentos
    `metodo = 'dinheiro'` e o total da venda + reforços − retiradas com `created_at >= início`. Os dois
    limites das vendas vieram do ajuste da revisão de segurança (B-01); na janela, a parcela das vendas é
    a `dinheiroDasVendasDaSessao` (`caixa/regras/sessao.js`), com a mesma folga. A conta do
    `DeliveryView.jsx` (fora do território) e a do Painel continuam a de antes, sem os dois limites
    (resíduo). O início é a sessão da config (a data com fuso que a 20270214 aceita); sem
    ela, a meia-noite no fuso do estabelecimento (`config_delivery.fuso` pela `fuso_valido`, padrão
    America/Sao_Paulo), como o `inicioSessao` da janela. O fundo é lido como o `Number()` do app:
    número, ou texto de número (com espaços em volta); o resto vale zero.
  - **O troco certo**: o `valor` de cada pagamento é o que ficou na venda (o checkout grava o valor da
    venda; recebido e troco ficam só na tela). A venda de 30 paga com 50 põe 30 na gaveta, no app e no
    banco.
  - **As vendas do delivery contam** na gaveta, porque a janela conta (vendasDaSessao não separa a
    origem). O pagamento de entregador (gerência sem senha) desconta como qualquer retirada, e o
    pagamento maior que a gaveta é recusado, como a tela do delivery já recusava.
  - **Os movimentos pela hora em que entraram** (`created_at`), como a janela, e não pela coluna
    `sessao_aberta_em` (que a soma do TD047 usa). As duas coincidem nos movimentos gravados pela função.
  - **A gaveta vem antes da senha**: a senha do gerente não cria dinheiro, e a recusa não gasta
    tentativa. Vem depois da soma do TD047, dentro do mesmo bloco da retirada, e depois da trava.
  - **A frase da gaveta é a da janela** (`validarMovimento`), com o valor do banco formatado em reais no
    próprio banco (`to_char` e a troca de ponto por vírgula); com a gaveta zerada ou negativa, "Não há
    dinheiro na gaveta para retirar.".
  - **A sessão da abertura é a hora do servidor em milissegundos** (`date_trunc('milliseconds', now())`),
    no formato do `toISOString`, para valer como sessão na 20270214 e no `inicioSessao` da janela sem
    nenhuma mudança neles.
  - **O fechamento guarda a contagem da janela como veio**, e o banco troca só quem fechou (`user` e
    `role`, do cadastro do login, como o autor da retirada) e a hora (`at`, do servidor). O fundo do
    fechamento continua o da janela, para bater com o esperado que ela calculou com ele. O teto de 16 KB
    cabe com folga a contagem de muitos meios e a justificativa de 400 letras.
  - **O fechamento só nasce pela função** (gatilho `fechamento_so_pela_funcao`, no molde do
    `caixa_movimento_so_pela_funcao` da 20270210). Sem ele, a caixa ainda gravaria um fechamento sem
    fechar o caixa pela API, e a aba velha da caixa gravaria fechamentos repetidos (o fechamento entrava
    e o caixa fechado era recusado, a tela dizia "tente fechar de novo"). Com ele, a aba velha para no
    primeiro passo, sem gravar nada.
  - **A regra da caixa mantém o nome** `config_write_caixa_sessao`, só com `ponte_endereco`, para quem
    procura a regra pelo nome a achar; o comentário da migration e o `schema.sql` dizem o que sobrou.
  - **Recusas na tela**: o aviso de sempre (o `notify` do layout, que já era onde a falha de abrir e de
    fechar aparecia). Caixa já aberto ou já fechado em outro aparelho: a janela sai, e a tela já mostra o
    caixa como o banco tem (a abertura relê o caixa do banco; o fechamento marca o caixa fechado e relê
    a lista de fechamentos). As outras recusas mantêm a janela aberta com o que foi digitado. Depois de
    uma tentativa de fechar sem resposta, o caixa já fechado tem a frase que não nega o registro
    (ajuste da revisão, A-01).
  - **Recuo**: com o banco ainda sem as funções (`PGRST202`/`42883`), o app grava como antes (as três
    chaves com a hora do aparelho; o fechamento e depois o caixa fechado). O `setFundoAtual`,
    `setCaixaAberto`, `setSessaoAbertaEm` e `addFechamento` ficam no contexto só para esse recuo e para
    os testes da cópia offline; nenhuma tela os chama (a guarda confere no layout).
  - **Cenários 101 e 105 ajustados** sem mudar o que provam: o ajudante do caixa grava também um fundo
    de R$ 100.000,00, para as retiradas deles não dependerem da gaveta; no bloco 6 do 105, a chave da
    sessão é apagada pelo dono do banco (a caixa não apaga mais, e o 106 prova isso), e a limpeza do fim
    apaga também o fundo.

## 4. Arquivos afetados
- `supabase/migrations/20270215_abrir_fechar_caixa_e_gaveta_no_banco.sql` (nova)
- `supabase/schema.sql` (notas em `caixa_movimentos`, `fechamentos` e `config`)
- `scripts/cenarios-banco/106-abrir-fechar-caixa-e-gaveta-no-banco.sql` (novo),
  `scripts/cenarios-banco/rodar.sh` (reaplica a migration nova),
  `scripts/cenarios-banco/101-sangria-com-autorizacao.sql` e
  `scripts/cenarios-banco/105-limite-de-retirada-por-caixa-aberto.sql` (o fundo no ajudante; o bloco 6
  e a limpeza do 105)
- `src/features/caixa/dados/caixa.js` (`abrirCaixaNoBanco`, `fecharCaixaNoBanco`)
- `src/features/caixa/regras/caixaNoBanco.js` (novo: frases, códigos e `recusaDoCaixa`)
- `src/features/caixa/regras/movimentoNoBanco.js` (`CODIGO_GAVETA_NO_BANCO`, `GAVETA_SEM_DINHEIRO` e a
  recusa da gaveta em `recusaDoMovimento`)
- `src/features/caixa/regras/sessao.js` (`TOLERANCIA_RELOGIO_MS` e `dinheiroDasVendasDaSessao`, ajuste
  da revisão)
- `src/components/desktop/Sidebar.jsx` e `src/components/desktop/sidebar/apoio.js` (Abrir e Fechar Caixa
  só para os cargos do banco, ajuste da revisão)
- `src/context/CaixaProvider.jsx` (`abrirCaixa` e `fecharCaixa`, com o recuo)
- `src/pages/desktop/DesktopLayout.jsx` (as janelas chamam `abrirCaixa` e `fecharCaixa`; a gaveta usa
  `dinheiroDasVendasDaSessao`)
- `docs/03_REGRAS_DE_NEGOCIO/CAIXA.md` (abertura, sangria até a gaveta e fechamento no banco)
- `src/lib/limiteDeRetiradaPorCaixaAbertoSqlGuard.test.js` (aceita a 20270215 como a definição vigente
  da função) e `src/context/AppContext.redesenho.test.jsx` (as duas ações novas na lista das estáveis)
- Testes novos: `src/lib/abrirFecharCaixaEGavetaNoBancoSqlGuard.test.js`,
  `src/features/caixa/regras/caixaNoBanco.test.js`, `src/context/AppContext.abrirFecharCaixa.test.jsx`,
  e novos casos em `movimentoNoBanco.test.js` e `DesktopLayout.test.jsx`; no ajuste, novos casos em
  `sessao.test.js`, `caixaNoBanco.test.js`, `AppContext.abrirFecharCaixa.test.jsx`,
  `DesktopLayout.test.jsx`, `Sidebar.test.jsx` e na guarda.

## 5. Critérios de aceite
1. Abrir o caixa grava o fundo (em centavos), a hora de abertura do servidor e o caixa aberto juntos, e
   a resposta traz o que gravou. Prova: bloco 1 do cenário 106 ("1. a caixa abre o caixa com o fundo, em
   centavos", "1. o caixa aberto e o fundo ficam gravados na config", "1. a sessão é a hora do servidor
   (a desta transação), e não a do aparelho"); na guarda, "abrir_caixa grava fundo, sessão do servidor e
   caixa aberto juntos".
2. A sessão aberta pela função é a data com fuso que a 20270214 aceita, e a retirada seguinte grava essa
   sessão. Prova: "1. a sessão é a data com fuso que a 20270214 aceita" e "1. a retirada grava a sessão
   que a função abriu".
3. Abrir o caixa já aberto (true ou "true") é recusado com GMC05, sem mudar o fundo nem a sessão. Prova:
   "1. abrir o caixa já aberto é recusado com o código próprio", "1. a recusa não muda o fundo nem a
   sessão" e "1. "true" em texto também é caixa aberto"; bloco 6, duas aberturas ao mesmo tempo.
4. Fechar o caixa grava o fechamento e o caixa fechado juntos; quem fechou vem do login e a hora do
   servidor; a contagem fica como veio e as colunas do relatório saem dela. Prova: bloco 4 do 106 (seis
   conferências) e a guarda ("fechar_caixa grava o fechamento e fecha o caixa juntos").
5. Fechar o caixa já fechado (ou sem a chave) é recusado com GMC04, sem gravar outro fechamento, e a
   retirada depois do fechamento é recusada. Prova: "4. fechar o caixa já fechado é recusado", "4. com o
   caixa fechado pela função, a retirada é recusada", "4. a recusa não grava outro fechamento" e "4. sem
   a chave do caixa aberto, o caixa está fechado".
6. Cargo, visitante, cadastro desligado, cadastro de outra loja, mensalidade, fundo fora do lugar e
   fechamento fora do lugar são recusados antes de gravar. Prova: bloco 2 do 106 (doze conferências) e
   na guarda os testes da abertura e do fechamento com os mutantes de mensalidade, cargo, cadastro e
   trava.
7. A caixa não grava mais a data de abertura, o caixa aberto nem o fundo direto (nem pelo upsert do
   app), e a soma das retiradas sem senha não zera sem fechar o caixa; ela continua gravando o endereço
   da Ponte e lendo o caixa. Prova: bloco 3 do 106, visto falhando sem a migration ("FALHOU: 3. a caixa
   não grava mais uma data de abertura nova (o defeito: gravava, e zerava a soma)"); na guarda, "a caixa
   grava na config só o endereço da Ponte".
8. O fechamento só nasce pela função: a caixa e a gerência não gravam fechamento direto; o servidor e o
   dono do banco gravam. Prova: "3. a caixa não grava um fechamento sem fechar o caixa", "3. nem a
   gerência grava fechamento direto", "3. o servidor e o dono do banco seguem gravando fechamento"; na
   guarda, "o fechamento só nasce pela função".
9. Abrir, fechar e retirar passam um de cada vez no estabelecimento: a retirada que espera um fechamento
   é recusada com o caixa fechado (com a retirada da 20270214, ela gravava no caixa já fechado), o
   fechamento espera a retirada que começou antes, a segunda abertura espera e é recusada, e a loja B
   não espera a loja A. Prova: bloco 6 do 106, em conexões separadas (dblink), com a 20270214 e com a
   20270215; na guarda, "retirar, reforçar, abrir e fechar passam uma de cada vez".
10. TD044: a retirada maior que o dinheiro na gaveta da sessão é recusada com GMC06 e a frase da janela
    com o valor que o banco contou; a gaveta vazia tem a frase da gaveta vazia. Prova: bloco 5 do 106,
    visto falhando sem a migration ("FALHOU: 5. só com o fundo, a gaveta tem o fundo (o defeito: a
    retirada maior que a gaveta passava)"); "5. com a gaveta vazia, a frase da janela para a gaveta
    vazia".
11. A conta do banco é a da janela, parte por parte: o troco não fica na gaveta, a venda cancelada, o
    Pix, a parte em cartão, a venda de antes da abertura e a da outra loja não contam; a venda do delivery
    em dinheiro e o reforço contam; o pagamento de entregador desconta; a retirada de antes da abertura e
    a da outra loja não. Prova: os passos do bloco 5 do 106, cada um com o valor da gaveta (50, 80, 80,
    105, 115, 115, 130, 118).
12. O banco não recusa a retirada que a janela aceita: com os mesmos dados, a janela mostra R$ 118,00,
    deixa retirar 118,00 e não deixa 118,01; o banco aceita 118,00 e recusa 118,01. Prova: "a gaveta da
    janela é a conta do banco" no `DesktopLayout.test.jsx` e "5. com os dados do teste da janela, o banco
    aceita os R$ 118,00 que a janela aceita e recusa o centavo a mais" no 106.
13. Sem sessão válida, a gaveta conta desde o começo do dia no fuso do estabelecimento; a sessão
    ilegível é o mesmo; o fundo em texto vale como número. Prova: os dois últimos blocos 5 do 106.
14. A senha não libera retirada maior que a gaveta, e a recusa da gaveta não grava nem gasta tentativa;
    o pagamento de entregador maior que a gaveta é recusado e o que cabe passa com o nome da gerência; o
    reforço não confere a gaveta. Prova: bloco 5 do 106 ("5. a senha não cria dinheiro", "5. a recusa da
    gaveta vem antes da senha", "5. o pagamento de entregador maior que a gaveta é recusado", "5. o
    pagamento de entregador que cabe na gaveta passa", "5. o reforço de troco não confere a gaveta").
15. A `registrar_movimento_caixa` é a da 20270214 linha a linha, com só a trava antes do caixa aberto e
    a gaveta; mesma assinatura e mesmas permissões; só as quatro funções, a regra e o gatilho da lista,
    sem tabela, coluna, índice ou permissão de tabela nova; aviso ao vigia. Prova:
    `abrirFecharCaixaEGavetaNoBancoSqlGuard.test.js` (20 testes, com 20 mutantes da gaveta, 2 de ordem,
    14 da abertura, do fechamento, da regra e do gatilho, 8 de mensalidade, cargo, cadastro e trava nas
    duas funções, e 4 fora da lista, cada um pego).
16. A migration aplica duas vezes sem erro. Prova: "ok: a migration
    20270215_abrir_fechar_caixa_e_gaveta_no_banco aplica de novo sem erro" no `rodar.sh`.
17. O app abre e fecha pelas funções, com os nomes de parâmetro do banco, e a tela fica com o que o banco
    gravou (o fundo, a sessão do servidor, o fechamento com quem fechou); nenhuma escrita direta na
    config nem em fechamentos. Prova: `AppContext.abrirFecharCaixa.test.jsx` ("chama abrir_caixa só com
    o fundo..." e "chama fechar_caixa com a contagem..."); na guarda, "o app abre e fecha pelas funções".
18. As recusas viram a frase certa no lugar certo: caixa já aberto relê o caixa do banco e a janela sai;
    caixa já fechado marca o caixa fechado, relê a lista de fechamentos e a janela sai dizendo que o
    fechamento não foi registrado (ou, depois de uma tentativa sem resposta, que a anterior pode ter
    sido registrada, critério 29);
    mensalidade, cargo e sem internet mantêm a janela aberta com o que foi digitado; recusa desconhecida
    vira o recado de sempre e fica registrada como falha; resposta sem confirmação pede para conferir.
    Prova: os testes de recusa do `AppContext.abrirFecharCaixa.test.jsx` e os seis de recusa do
    `DesktopLayout.test.jsx`; `caixaNoBanco.test.js`.
19. A recusa da gaveta na retirada aparece com a frase do banco, não é da senha e não é falha do sistema.
    Prova: os três testes TD044 do `movimentoNoBanco.test.js` e "a recusa da gaveta volta com a frase do
    banco" no contexto.
20. Com o banco ainda sem as funções, o app grava como antes, e as falhas do caminho de antes têm o
    recado de sempre (o fechamento gravado com o caixa aberto avisa que o status não mudou). Prova: os
    cinco testes "banco ainda sem a função" do contexto e o do layout.
21. O pagamento de entregador continua funcionando sem editar o delivery. Prova: bloco 5 do 106 (passa
    dentro da gaveta, com o nome da gerência); os blocos do 101 e do 105 contra a função nova; o teste
    "o pagamento de entregador, chamado como o delivery chama" do `AppContext.movimentoCaixa.test.jsx`,
    sem mudança.
22. As frases novas não têm travessão nem emoji. Prova: "nenhuma frase de tela tem travessão nem emoji"
    no `caixaNoBanco.test.js`, "os recados do banco não têm travessão nem emoji" na guarda;
    `travessaoGuard.test.js` e `emojiGuard.test.js` na suíte.
23. As regras das rodadas 208 e 211 continuam valendo contra a função nova. Prova: os cenários 101 e 105
    inteiros, com o ajuste da seção 3; `sangriaComAutorizacaoSqlGuard.test.js` sem mudança e
    `limiteDeRetiradaPorCaixaAbertoSqlGuard.test.js` com a vigente aceita na 20270215.

## 6. Edge cases
- **Relógio do aparelho atrasado.** A abertura agora tem a hora do servidor, e a venda continua com a
  hora do aparelho (`vendas.at`). A venda feita logo depois da abertura num aparelho com o relógio
  atrasado fica antes da abertura: fora da gaveta e do fechamento, na janela e no banco igual (a conta é
  a mesma). Os movimentos usam a hora do servidor e não têm esse problema.
- **Venda guardada sem internet que ainda não subiu.** A janela conta a venda que está na fila (ela está
  na lista do app); o banco ainda não. Se a retirada depender dela, o banco recusa com o valor que tem
  ("A gaveta tem R$ ..."), até a fila subir. É mais estrito, e a frase diz o número.
- **Outro aparelho retirou ou cancelou uma venda** depois que a janela abriu: a gaveta do banco é menor
  que a da janela, e o banco recusa com o valor dele. Vale o banco.
- **Mais de 200 movimentos na sessão** (a lista do app tem os 200 mais recentes): a janela pode mostrar
  mais do que tem; vale o banco.
- **Sessão gravada pela gerência num formato que o JavaScript lê mas não é a data com fuso** (por
  exemplo "2026-12-19 08:00:00"): a janela conta desde essa hora e o banco desde a meia-noite. Só a
  gerência grava a sessão direto agora.
- **Fundo que o `Number()` lê e o banco não** (hexadecimal, "Infinity", verdadeiro): o banco conta zero.
  Só a gerência grava o fundo direto agora; a abertura grava sempre número.
- **Abrir em dois aparelhos ao mesmo tempo**: o segundo espera o primeiro e recebe "O caixa já está
  aberto."; a janela dele sai e a tela mostra o caixa com o fundo do primeiro.
- **Fechar em dois aparelhos**: o segundo recebe "O caixa já está fechado, este fechamento não foi
  registrado."; só um fechamento fica gravado, e a lista de fechamentos do segundo é relida do banco.
- **Fechar e retirar no mesmo instante**: quem chega depois espera; a retirada depois do fechamento é
  recusada com o caixa fechado, e o fechamento depois da retirada já a conta.
- **Resposta perdida na abertura** (Wi-Fi instável): tentar de novo recebe "O caixa já está aberto." e a
  tela relê o caixa. **No fechamento**: a primeira tentativa diz "Sem internet" (o prazo de 20 s) e a
  janela fica; tentar de novo recebe "O caixa já está fechado. A tentativa anterior pode ter sido
  registrada, confira em Relatório, na aba Fechamentos.", a janela sai e a lista de fechamentos (a aba
  Fechamentos) é relida do banco, já com o fechamento gravado. Nenhum dos dois grava em dobro.
- **Relógio do aparelho adiantado**: a venda de um aparelho até 10 minutos à frente do servidor conta
  na gaveta na hora; mais que isso, só quando o relógio do servidor chegar a 10 minutos dela. Na
  janela, a folga é contada pelo relógio do aparelho que mostra a janela, e a conta da gaveta só é
  refeita quando muda uma venda, o fundo, a sessão ou um movimento: os dois podem divergir até a próxima
  venda ou movimento, o que num período calmo passa de alguns minutos. Nesse tempo a janela mostra menos
  que o banco; vale o banco (integração da rodada).
- **Fechar e abrir pela API**: a caixa ainda pode fechar o caixa com uma contagem qualquer e abrir de
  novo, e a soma das retiradas sem senha recomeça; mas fica um fechamento gravado com o nome dela e a
  hora do servidor.
- **A trava espera a senha**: a retirada com senha confere a senha (bcrypt) com a trava presa; abrir,
  fechar e o reforço do mesmo estabelecimento esperam essa fração de segundo.

## 7. Ordem segura de publicação
1. **Deploy do app primeiro.** O app novo funciona com o banco sem a 20270215: abrir e fechar caem no
   caminho de antes (a função não existe), e a retirada continua na função da 20270214 (a gaveta só na
   janela, como antes).
2. **Cada caixa na versão nova**, em cada aba aberta: recarregar a página, esperar o aviso "Versão nova
   do sistema pronta" e tocar em Atualizar; recarregar mais uma vez, com internet, e conferir que o aviso
   não volta (o mesmo passo das rodadas 210 e 211).
3. **Depois, a migration** `20270215_abrir_fechar_caixa_e_gaveta_no_banco.sql` no SQL Editor, de
   preferência com o caixa fechado (a próxima abertura já sai com a hora do servidor). Com o caixa
   aberto também funciona: a sessão gravada pelo app novo já é a data com fuso.
4. **O que a aba velha (aberta antes do deploy) faz com o banco novo**, conferido lendo o código da
   `main`:
   - **Caixa, Abrir Caixa**: as três gravações direto na config são recusadas pela regra nova; a aba
     desfaz e avisa "Não foi possível abrir o caixa, verifique sua permissão e tente novamente.". Nada
     fica gravado. Recarregar resolve.
   - **Caixa e gerência, Confirmar Fechamento**: o INSERT direto em fechamentos é recusado pelo gatilho;
     a aba avisa "Não foi possível registrar o fechamento, verifique sua permissão e tente novamente.".
     Nada fica gravado (sem o gatilho, a aba velha da caixa gravaria fechamentos repetidos com o caixa
     aberto). Recarregar resolve.
   - **Gerência, Abrir Caixa**: continua abrindo pelo caminho de antes (a regra da gerência), com a hora
     do aparelho e sem a recusa do caixa já aberto. A janela só oferece abrir com o caixa fechado.
   - **Retirada maior que a gaveta do banco** (outro aparelho retirou): a aba velha não conhece o GMC06 e
     mostra "Não foi possível registrar agora. Tente novamente.", e a falha fica registrada. Só acontece
     quando a gaveta da janela é maior que a do banco. Recarregar resolve.

## Resultado do build (2026-12-19)
23 de 23 critérios em sim. Vistos falhando antes da correção, pelo motivo certo: no cenário 106, com a
migration fora, 71 das 84 conferências (o TD046 em "FALHOU: 3. a caixa não grava mais uma data de
abertura nova (o defeito: gravava, e zerava a soma)" e "FALHOU: 3. a soma não zerou"; o TD044 em
"FALHOU: 5. só com o fundo, a gaveta tem o fundo (o defeito: a retirada maior que a gaveta passava)"; e
as funções novas inexistentes); no cenário completo, com a retirada da 20270214, "ok: 6. com a retirada
de antes, ela grava no caixa já fechado" (o defeito existe); a guarda nova, 19 de 19 (a migration e as
regras não existiam); nas regras, `caixaNoBanco.js` não existia e `recusaDoMovimento` não conhecia o
GMC06 (2 de 3 dos testes novos dela; o terceiro confere que a recusa da gaveta não vai para o campo da
senha, e já era verdade); no contexto, `abrirCaixa` e `fecharCaixa` não existiam (14 de 15; o da recusa
da gaveta passou a valer junto com a tradução do GMC06 nas regras); no layout, as janelas gravavam as
chaves direto (7 de 7 dos testes de abrir e fechar). O teste da gaveta de R$ 118,00 da janela passava
antes, de propósito: ele prende o lado do app da conta que o banco agora repete. Testes novos: 54 (19 na
guarda, 9 nas regras do caixa, 3 nas regras da retirada, 15 no contexto e 8 no layout, que trocaram os 2
de antes de abrir e fechar); 84 conferências no cenário 106. `npm run lint` sem erro; `npm test` 523
arquivos e 7396 testes, verde; `npm run build` limpo; `npm run cenarios-banco` 1212 conferências, 0
falhas, com a migration aplicando duas vezes. Migration nova: `20270215_abrir_fechar_caixa_e_gaveta_no_banco.sql`,
ainda não aplicada no Supabase.

## Resíduos (registrados, fora deste item)
- **A raiz do B-01, para o backlog**: a `registrar_venda_completa` (SECURITY INVOKER, chamada pela
  caixa) aceita o `at` que o aparelho manda, sem limite, e pagamentos que não batem com o total da
  venda. O ajuste desta rodada só tira esse efeito da gaveta; a venda datada em 2099 continua gravada,
  aparece nos relatórios e entra no esperado do fechamento (a `vendasDaSessao` do fechamento não tem
  limite superior), e uma venda de total cheio na sessão (visível como venda) continua pondo dinheiro
  na gaveta. Fechar: a hora da venda pelo servidor, ou recusada fora de uma folga, e os pagamentos
  conferidos contra o total, na `registrar_venda_completa` (outra rodada).
- **A gaveta do Delivery e a do Painel** (`DeliveryView.jsx` e `useDashboard.js`, fora do território)
  continuam com a conta sem os dois limites do ajuste. Com uma venda como a da revisão, as duas
  mostram mais do que o banco aceita; no pagamento de entregador, o banco recusa com a frase e o valor
  dele. Fechar: as duas passarem a usar `dinheiroDasVendasDaSessao`.
- **A nota do `supabase/schema.sql`** sobre a gaveta (em `caixa_movimentos`) não cita os dois limites
  do ajuste; o arquivo é da integração.
- **A gerência grava a config do caixa direto** (regra `config_write_gerente_admin`): gerente e admin,
  pela API, ainda mudam o fundo, a sessão e o caixa aberto sem as funções, e assim zeram a soma das
  retiradas sem senha e mudam a gaveta. É a mesma gerência que muda o `limite_sangria`. Fechar: tirar as
  três chaves da regra da gerência (ou um gatilho que recuse o usuário comum nelas), com cuidado com as
  telas de gestão que gravam a config.
- **Fechar e abrir pela API** continua zerando a soma das retiradas sem senha, agora com um fechamento
  gravado no nome de quem fez.
- **O banco não confere comanda aberta no fechamento** nem recalcula a contagem; os números do
  fechamento são os da janela.
- **Relógio do aparelho atrasado**: a abertura tem a hora do servidor e a venda a do aparelho (seção 6).
  Fechar: a hora da venda pelo servidor (fora desta rodada: `registrar_venda_completa`, rodada 215).
- **A venda guardada sem internet** conta na janela e não no banco até subir (seção 6).
- **A aba velha** mostra o recado genérico na recusa da gaveta (seção 7).
- **O roteiro de fluxos críticos** (`scripts/fluxos-criticos.mjs`, fora da suíte) espera, no fluxo
  "caixa-fechar", a gravação direta em fechamentos e na config; o Supabase falso dele responde vazio a
  função nova. Atualizar o roteiro para `rpc/fechar_caixa` quando ele for rodado de novo.

## Ajuste da revisão (2026-12-19)
Três pontos, conferidos no código antes da correção, todos confirmados.

**B-01 (revisão de segurança, média): a gaveta contava venda datada no futuro e dinheiro acima do
total.** A conta da gaveta somava `sum(p.valor)` dos pagamentos em dinheiro das vendas com
`v.at >= início`, sem limite superior e sem relação com o total. Como a `registrar_venda_completa`
aceita o `at` do aparelho e pagamentos maiores que o total, a caixa gravava uma venda de total 0 em
2099 com R$ 1.000.000,00 em dinheiro, e o banco passava a contar esse milhão na gaveta de toda sessão
futura (a retirada, a senha e o pagamento de entregador deixavam de ter teto). Correção, no banco e na
janela, com a mesma conta:
- Só a venda com `v.at <= now() + interval '10 minutes'`. **Por que 10 minutos**: a hora da venda é a
  do aparelho, e o relógio dele pode estar alguns minutos à frente do servidor (aparelho sem
  sincronização automática, ou acertado à mão). Sem folga, a venda que acabou de entrar ficaria fora da
  gaveta e a retirada logo depois seria recusada. Dez minutos cobrem o desvio comum e deixam a janela de
  abuso curta: a venda datada até 10 minutos à frente é, para a gaveta, a mesma que uma venda de agora,
  e continua limitada pelo total dela; a de 2099 nunca conta.
- De cada venda, no máximo o total: `least(sum(p.valor), v.total)` por venda (`GROUP BY v.id, v.total`),
  então dois pagamentos em dinheiro de 20 numa venda de 30 põem 30. Nas vendas de verdade nada muda: o
  checkout grava os pagamentos somando o total, e a venda do delivery grava o pagamento igual ao total.
- Na janela: `dinheiroDasVendasDaSessao` (`caixa/regras/sessao.js`), usada pelo `dinheiroNaGaveta` do
  `DesktopLayout.jsx`, aplica os dois limites sobre a `vendasDaSessao`, com `TOLERANCIA_RELOGIO_MS`
  (10 minutos), a mesma folga que a guarda monta no texto do SQL. A `vendasDaSessao` ficou como era: ela
  serve também o fechamento, o Painel e o Delivery, e o pedido era a conta da gaveta (mudar o
  fechamento mexeria na venda de um aparelho adiantado e na tela do delivery, fora do território).
- A raiz (a `registrar_venda_completa` aceitar qualquer `at` e pagamentos maiores que o total) fica para
  o backlog (Resíduos).

**A-01 (baixa, e o mesmo ponto da revisão da construção): o fechamento sem resposta e a frase falsa na
nova tentativa.** Quando a `fechar_caixa` gravava e a resposta não chegava (o prazo de 20 s), a tela
dizia "Sem internet" e mantinha a janela; na nova tentativa o banco recusava com GMC04 e a tela dizia
"este fechamento não foi registrado", falso para quem tentou, e a lista de fechamentos do contexto (a
aba Fechamentos do Relatório) não trazia o fechamento gravado. Correção no `fecharCaixa` do
`CaixaProvider.jsx`: no caixa já fechado, a lista é relida do banco (`listarFechamentos`) e trocada (se
a releitura falhar, fica a lista de antes); e, quando a tentativa anterior deste aparelho ficou sem
resposta (sem internet, o que inclui o prazo de 20 s, ou a função respondeu sem confirmar), a frase é
"O caixa já está fechado. A tentativa anterior pode ter sido registrada, confira em Relatório, na aba
Fechamentos.". A lembrança é do aparelho, e não só da janela: quem fechou a janela depois do "Sem
internet" e abriu outra recebe a mesma frase, que continua verdadeira. Ela vale até um fechamento
confirmado ou a próxima abertura deste aparelho. "Relatório" e "Fechamentos" são os nomes da barra
lateral e da aba.

**A-02 (baixa): Abrir e Fechar Caixa para qualquer cargo.** A barra lateral mostrava os dois botões a
qualquer cargo que chega ao /app (o garçom chega pela permissão da cozinha), e o garçom contava a gaveta
inteira para só no fim ler "Seu usuário não pode abrir nem fechar o caixa.". Agora o bloco do caixa da
barra lateral (Abrir Caixa, Fechar Caixa e Retirar / Colocar Dinheiro) aparece só quando
`podeMovimentarCaixa` (`CARGOS_MOVIMENTO_CAIXA`: admin, gerente e caixa, a lista das três funções do
banco); os outros cargos veem só o selo Aberto ou Fechado, ao lado do nome. Prevenção de erro antes de
mensagem de erro (princípio nº 1).

Por que a tela continua intuitiva: nada novo para aprender. Quem não pode abrir nem fechar não vê o
botão; quem tentou fechar sem resposta lê o que pode ter acontecido e onde conferir, com os nomes que
estão na tela; e a gaveta da janela continua igual à do banco.

### Critérios novos
24. B-01: a venda de total 0 datada em 2099 com R$ 1.000.000,00 em dinheiro não abre espaço na gaveta,
    no banco e na janela. Prova: "5. a venda de total 0 datada em 2099 com R$ 1.000.000,00 em dinheiro
    não abre espaço na gaveta (o defeito: contava em toda sessão dali em diante)" no 106, vista falhando
    antes; "a venda de total 0 datada em 2099 ..." no `sessao.test.js`; e "a venda de total 0 datada em
    2099 com R$ 1.000.000,00 em dinheiro e o pagamento maior que o total não abrem espaço na gaveta:
    continua R$ 118,00, como no banco" no `DesktopLayout.test.jsx`, visto falhando antes com
    "R$ 1.000.618,00".
25. A venda datada no futuro não conta nem com o total cheio; a de um aparelho até 10 minutos adiantado
    conta, a de mais de 10 não. Prova: "5. a venda datada no futuro não conta, nem com o total cheio",
    "5. a venda do aparelho com o relógio até 10 minutos adiantado conta" e "5. a venda mais de 10
    minutos à frente do servidor não conta" no 106; os testes da folga no `sessao.test.js`; na guarda,
    os mutantes sem o limite e com "10 years".
26. De cada venda, no máximo o total, somando os pagamentos em dinheiro da venda. Prova: "5. da venda,
    conta no máximo o total ..." e "5. dois pagamentos em dinheiro de 20 numa venda de 30 põem 30 ..." no
    106; "de cada venda, conta no máximo o total dela ..." no `sessao.test.js`; na guarda, os mutantes
    sem o `least` e com o agrupamento por pagamento.
27. A venda normal em dinheiro, o troco, o pagamento dividido, a venda cancelada e a venda do delivery
    contam como antes, e o pagamento de entregador segue. Prova: o primeiro bloco 5 do 106 sem mudança
    (50, 80, 80, 105, 115, 115, 130, 118); no bloco novo, "5. a venda normal em dinheiro (o troco já
    descontado), a do delivery e a parte em dinheiro da dividida continuam contando, e a cancelada não",
    "5. o pagamento de entregador continua sem passar da gaveta ..." e "5. o pagamento de entregador que
    cabe na gaveta segue passando, com o nome da gerência"; os cenários 101 e 105 inteiros.
28. A janela aplica a mesma regra do banco. Prova: "5. com os dados do teste da janela, o banco aceita os
    R$ 118,00 ..." no 106, agora com as duas vendas da revisão, e o teste da janela com os mesmos dados;
    a guarda monta a folga do SQL a partir de `TOLERANCIA_RELOGIO_MS`.
29. A-01: no caixa já fechado, a lista de fechamentos é relida do banco; depois de uma tentativa sem
    resposta (sem internet ou sem confirmação), a frase não nega o registro e diz onde conferir; depois
    de um fechamento confirmado, volta a frase de sempre; se a releitura falhar, a lista fica. Prova: no
    `AppContext.abrirFecharCaixa.test.jsx`, "caixa fechado em outro aparelho: ...", os dois "... e, na
    nova tentativa, o caixa já fechado: a frase não nega o registro e a lista traz o fechamento
    gravado" (vistos falhando antes, com a frase "este fechamento não foi registrado" e sem a
    releitura), "depois de um fechamento confirmado ..." e "a releitura dos fechamentos falhou ..."; no
    `caixaNoBanco.test.js`, "depois de uma tentativa sem resposta, o caixa já fechado não nega o
    registro e diz onde conferir".
30. A-02: Abrir Caixa, Fechar Caixa e Retirar / Colocar Dinheiro só para admin, gerente e caixa; o
    garçom vê só o selo. Prova: os três testes "Sidebar, Abrir e Fechar Caixa só para quem opera o
    caixa" no `Sidebar.test.jsx` (os dois do garçom vistos falhando antes) e, na guarda, "a barra
    lateral oferece Abrir e Fechar Caixa aos mesmos cargos que as duas funções aceitam".
31. A frase nova não tem travessão nem emoji. Prova: "nenhuma frase de tela tem travessão nem emoji" no
    `caixaNoBanco.test.js`, com a frase nova na lista; `travessaoGuard.test.js` e `emojiGuard.test.js`.

**Resultado do ajuste.** 31 de 31 critérios em sim; 94 conferências no cenário 106 e 1222 nos cenários,
0 falhas, com a 20270215 aplicando duas vezes; `npm test` 523 arquivos e 7412 testes; lint sem erro e
build limpo. A migration continua não aplicada.

## Integração da rodada (2026-12-19)
A revisão do ajuste aprovou com cinco pontos menores, tratados assim:
- A divergência entre a janela e o banco no relógio adiantado dura até a próxima venda ou movimento, e
  não "alguns minutos": frase corrigida nos casos-limite.
- O resultado do ajuste entrou acima.
- O comentário do fechamento no `DesktopLayout` cita as duas frases do caixa já fechado.
- **Resíduo:** o fechamento que este aparelho gravou numa tentativa sem resposta, confirmado só pela
  releitura, não gera o evento `caixa.fechado` nem o registro de atividade `caixa:fechar`. O banco guarda
  o fechamento com quem fechou e a hora; o registro de atividade e o Jarvas ficam sem ele.
- **Resíduo para o backlog:** a gaveta da tela do delivery (`DeliveryView.jsx`) e a do Painel
  (`useDashboard.js`) ainda não usam os dois limites novos; com uma venda maliciosa, a janela de pagamento
  de entregador mostra mais do que o banco aceita, e o banco recusa com a frase e o valor dele. A nota da
  gaveta em `supabase/schema.sql` é atualizada na integração.
