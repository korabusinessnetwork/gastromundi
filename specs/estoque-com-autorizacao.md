# TD036, terceira parte: entrada e ajuste do saldo do estoque com a senha do gerente conferida no banco

## 1. Escopo
A tela Estoque do computador e a contagem do Palm continuam do mesmo jeito para quem usa, com o mesmo
cadeado, a mesma janela de senha e os mesmos campos. O que muda:

- A senha de um gerente ou admin passa a ser conferida **no banco**, pela função
  `liberar_estoque(senha)`, que guarda em `estoque_liberacoes` quem liberou (o gerente ou admin dono da
  senha, com a permissão Estoque, pela `estoque_autorizador_pela_senha`; integração da rodada) e até
  quando. A janela pede só a senha; o banco descobre o dono.
- Dar entrada de mercadoria e ajustar o saldo (o campo, os botões + e −, e a contagem do celular) passam
  pela função `ajustar_estoque(produto, modo, quantidade, chave)`, que só grava com a liberação do login
  no prazo e deixa a trilha em `estoque_ajustes`: o produto, o quanto, o saldo antes e depois, quem ajustou
  (o login) e quem liberou (o dono da senha).
- A liberação vale até clicar em **Bloquear**, **sair da tela**, ou ficar **15 minutos sem gravar**; cada
  gravação renova o prazo (`bloquear_estoque()` apaga a liberação do próprio login). Vencida no banco, a
  tela volta para bloqueada com aviso.
- **Gerente e admin logados continuam digitando a senha**; o **caixa com a permissão Estoque** continua
  dando entrada e ajustando o saldo com a senha do gerente, como hoje.
- A **contagem pelo celular passa a pedir a senha** antes de contar (a mesma liberação).
- Um gatilho em `public.estoque` recusa ao usuário comum mudar o saldo pelo caminho direto (o upsert que a
  tela usava, trocar o produto da linha, e qualquer chamada pela API). O **mínimo continua sem senha** e a linha do produto novo
  continua nascendo com zero.
- A **planilha de estoque** (Configurações, Importar, só a admin) passa por uma função própria,
  `importar_estoque(itens)`, com a trilha.
- Sem internet, entrada e ajuste continuam indisponíveis, agora com frase própria, sem fila.

## 2. Fora de escopo
- A `entrada_estoque` continua aberta ao caixa, porque a devolução do cancelamento de venda a usa (decisão 6
  do dono; fecha no TD037). A `baixar_estoque` (venda, fila sem internet e delivery) também.
- Qualquer mudança no delivery (`src/features/delivery`, `src/pages/delivery`, o módulo de delivery do
  celular, funções e migrations do delivery). Nada do delivery foi editado nem precisou: ele baixa o estoque
  pela `baixar_estoque`, que roda como dono e passa pelo gatilho.
- O saldo de subproduto (`estoque_subprodutos`), que tem as mesmas regras abertas (resíduo, seção final).
- Uma tela para ler a trilha de ajustes: a trilha fica gravada e legível pela gerência no banco.
- A parte 4 do TD036 (desconto e acréscimo).
- Aplicar a migration no Supabase e atualizar backlog, notas de atualização e histórico do loop: ficam com o
  dono e com a integração da rodada.

## 3. Origem e decisões que este item honra
- Rodada 209. Item TD036 de `docs/09_BACKLOG/tech-debt.md`, terceira parte ("mexer no estoque",
  `useEstoque.js`). Modelo: TD035 e rodadas 207 e 208 (`20270203_cancelar_venda_com_autorizacao.sql`,
  `20270209_cancelar_comanda_e_item_com_autorizacao.sql`, `20270210_sangria_com_autorizacao.sql`, e os
  specs delas).
- Confirmado antes da correção, no banco montado pelos cenários, com a migration fora: com o login da caixa,
  sem senha nenhuma, `INSERT INTO public.estoque (produto_id, quantidade, updated_at) VALUES (101, 500, now())
  ON CONFLICT (produto_id) DO UPDATE SET quantidade = EXCLUDED.quantidade` (o upsert da tela) passou; o
  cenário 102 caiu com "FALHOU: 1. a caixa, direto na tabela, não grava o saldo sem senha (o defeito)".
- Decisões do dono que esta rodada segue: (1) gerente e admin logados digitam a senha; (2) a janela pede só a
  senha e o banco registra o dono; (3) o caixa com a permissão Estoque continua ajustando com a senha do
  gerente; (4) a contagem do celular pede a senha; (5) a liberação vale até Bloquear, sair da tela ou 15
  minutos sem gravar, e cada gravação renova; (6) a `entrada_estoque` da devolução continua aberta ao caixa.
- Decisões do integrador que esta rodada segue: o mínimo continua sem senha (não muda o saldo); sem
  internet, entrada e ajuste continuam indisponíveis, com mensagem clara.
- CLAUDE.md: tela não fala com o Supabase (chamadas em `src/features/estoque/dados/saldos.js` e
  `src/features/importacao/dados/estoque.js`), regras puras com teste
  (`src/features/estoque/regras/liberacaoEstoque.js`), estado compartilhado pelo computador e pelo celular em
  `src/features/estoque/hooks/useLiberacaoEstoque.js`, segurança multi-estabelecimento (tudo recortado por
  `tenant_atual_id()`, tabelas novas com RLS e a RESTRICTIVE de isolamento), `SECURITY DEFINER` só onde
  precisa e com `search_path` fixo, `REVOKE` de `PUBLIC` e `anon`, migration idempotente que termina
  avisando o vigia, CSS separado do JSX, sem travessão nem emoji no texto de tela.
- Decisões tomadas aqui:
  - **Assinaturas**: `liberar_estoque(p_senha text) RETURNS json`, `bloquear_estoque() RETURNS void`,
    `ajustar_estoque(p_produto_id bigint, p_modo text, p_quantidade numeric, p_op_id uuid DEFAULT NULL)
    RETURNS json` e `importar_estoque(p_itens jsonb) RETURNS json`, as quatro só para `authenticated`.
  - **Quem mexe no estoque** é uma conferência só, `estoque_quem_ajusta()` (fora da API, chamada pelas
    funções como dono), nesta ordem: cargo do token (admin, gerente ou caixa; 42501 "Seu usuário não pode
    mexer no estoque."); cadastro do login neste estabelecimento, ativo e com um desses cargos (o desligado e
    o rebaixado com o token ainda valendo recebem a mesma recusa, como na `registrar_movimento_caixa`); a
    **permissão Estoque lida como o app lê** (`mesclarPermissoes`): a do funcionário em `users.permissions`
    quando a chave existe, senão a do cargo em `role_permissions` deste estabelecimento, senão o padrão do
    `roles.js` (gerente e admin sim, caixa não; a guarda confere contra o `roles.js`), com o molde da
    `pode_ver_clientes` (20270117): só `true` vale sim (42501 "Seu usuário não tem a permissão Estoque. O
    dono pode liberar em Configurações, Usuários."); e a mensalidade (42501, a frase das outras funções).
    Devolve o usuário de login, gravado na trilha como quem ajustou.
  - **Liberar**: as conferências acima, a senha em branco devolve `senha_necessaria` sem gastar tentativa,
    e a senha por último. **A errada devolve a recusa, não levanta erro** (`{"liberado": false, "recusa":
    "senha_incorreta", "mensagem": "Senha incorreta. Apenas administrador ou gerente pode liberar."}`, a
    frase que a tela já mostrava): um RAISE desfaria a falha contada. A certa grava (ou troca) a liberação do
    login neste estabelecimento por 15 minutos, com o nome e o login de quem deu a senha, e devolve
    `{"liberado": true, "autorizado_por", "ate"}`. Muitas tentativas sobem como erro, com a frase da
    `autorizador_pela_senha`. A senha é conferida pela `estoque_autorizador_pela_senha`, que só aceita
    gerente ou admin com a permissão Estoque (integração da rodada, abaixo).
  - **Ajustar**: as conferências de quem; modo `entrada` (soma no saldo do banco) ou `saldo` (grava o
    absoluto); quantidade sem vazio, NaN nem infinito (o numeric aceita os três, e NaN passaria por um "> 0"
    sozinho), até 1 bilhão (ajuste 1 da revisão), entrada maior que zero e saldo não negativo (22023, com
    frases); produto deste estabelecimento
    (22023 "Este produto não foi encontrado no estabelecimento. Atualize a tela e tente de novo."); a
    **mesma chave já gravada** devolve o saldo de agora com `repetido: true`, sem gravar de novo, mesmo que
    a liberação já tenha vencido (ela valia quando gravou); e **por último a liberação** deste login neste
    estabelecimento ainda no prazo, travada (`FOR UPDATE`), senão o código próprio **GME01** com "A
    liberação do estoque venceu. Digite a senha de um gerente ou admin de novo.", e quem liberou ainda
    ativo, gerente ou admin, neste estabelecimento e com a permissão Estoque, senão o mesmo GME01
    (integração da rodada). Cria a linha do saldo com
    zero quando o produto não controlava, trava a linha, grava, deixa a trilha, renova o prazo e devolve
    `{ajustado, quantidade, minimo, saldo_antes, autorizado_por, ate}`.
  - **A trilha** é uma tabela própria (`estoque_ajustes`), e não o registro de atividades: lê-se sozinha,
    tem o saldo antes e depois e a chave de cada gravação, e é escrita só pelas funções (o
    `operator_logs` aceita escrita de qualquer login). Lê quem já lê o histórico do estoque (gerente e
    admin, como `estoque_entradas`), no próprio estabelecimento. `produto_id` sem chave estrangeira, com o
    nome do produto: a trilha fica quando o produto sai (e assim a tabela não aponta para produto sem a
    trava de estabelecimento da 20270208).
  - **A chave** (`op_id`) é única por estabelecimento (`UNIQUE (tenant_id, op_id)`); o app gera uma por
    gravação, como a `entrada_estoque`.
  - **O gatilho** `estoque_saldo_so_pela_funcao` (BEFORE INSERT, UPDATE e DELETE, função sem `SECURITY
    DEFINER`, molde da 20270203) recusa por `current_user` em `('authenticated', 'anon')`: INSERT com saldo
    diferente de zero, UPDATE que muda o saldo ou troca o produto da linha (ajuste 1 da revisão: a troca leva
    o saldo de um produto para outro sem tocar na coluna) e DELETE de linha com saldo (apagar a linha seria
    zerar sem trilha), com 42501 "Este aparelho está com uma versão antiga do sistema. Recarregue a página e tente de
    novo." (é a aba antiga que recebe). Passam: as funções do banco (rodam como dono), o servidor, o dono do
    banco e a cascata da exclusão de produto (roda como dono da tabela). Nenhuma regra nova em
    `public.estoque`.
  - **A planilha de estoque** (decidido aqui, pedido aberto no item): função própria, e não a liberação.
    `importar_estoque` aceita só a admin (token e cadastro ativo), com a mensalidade em dia, sem senha: a
    aba já é só da admin, a admin é quem cadastra as senhas da gerência, e a trilha registra a admin como
    quem importou e quem autorizou. Lotes de 1 a 500 linhas (o app manda 200); uma linha com número que não
    dá para gravar, ou com produto de outro estabelecimento, derruba o lote, como o app já tratava ("Para no
    primeiro erro").
  - **App**: `liberarEstoqueNoBanco`, `bloquearEstoqueNoBanco` e `ajustarEstoqueNoBanco` em
    `src/features/estoque/dados/saldos.js`. O `CatalogoProvider` grava o saldo (`updateEstoque`, usado pelo
    computador e pelo celular) e a entrada da tela (`registrarEntradaNoEstoque`, nova) pela
    `ajustar_estoque`, com o mesmo otimismo e desfazer de hoje; a `entradaEstoque` continua pela
    `entrada_estoque` para a devolução do cancelamento. As recusas viram `{ code, message }` por
    `recusaDoEstoque`: `liberacao_vencida` (a tela volta para bloqueada com aviso), `sem_conexao`,
    `mensalidade_atrasada`, `senha_nao_verificada` e `recusado` com frase; o resto é falha do sistema,
    registrada, com o recado genérico. Nada vai para a fila sem internet. A liberação mora em
    `useLiberacaoEstoque`, usado pelas duas telas: a senha fica no gancho e é apagada ao liberar; o prazo de
    15 minutos corre na tela a partir de cada liberação e de cada gravação; Bloquear e sair da tela chamam
    `bloquear_estoque`.
  - **Celular**: Iniciar contagem abre o passo da senha (`LiberacaoDaContagem.jsx`, com os botões Cancelar e
    Liberar no rodapé de sempre). A liberação dura a contagem: acaba ao gravar, ao cancelar, ao sair da tela
    ou em 15 minutos sem gravar. Vencida no meio, Confirmar e gravar pede a senha de novo, com o aviso, e
    volta para a revisão só com o que faltou gravar.
  - **Quem dá a senha precisa ter a permissão Estoque** (decisão do dono na integração da rodada; no
    ajuste 1 da revisão ficava como resíduo). A senha é conferida pela `estoque_autorizador_pela_senha`,
    em que só contam os gerentes e admins com a permissão Estoque, lida como a `estoque_quem_ajusta` lê.
    A senha certa de quem não tem a permissão recebe a mesma resposta da errada e conta como falha, para
    a janela do estoque não dizer quais senhas são de gerência. As janelas de cancelamento e de sangria
    continuam pela `autorizador_pela_senha`, que não olha permissão. Detalhes na seção "Integração da
    rodada".
  - **Recuo (banco sem a 20270211, PGRST202 ou 42883)**: a senha é conferida à parte pela
    `verificar_senha_admin`, só na tela, como antes; o saldo vai pelo upsert de antes, a entrada pela
    `entrada_estoque` e a planilha pelo upsert de antes. Sem fila.

## 4. Arquivos afetados
- `supabase/migrations/20270211_estoque_com_autorizacao.sql` (nova)
- `supabase/schema.sql` (as duas tabelas novas, as funções e a nota do gatilho)
- `scripts/cenarios-banco/102-estoque-com-autorizacao.sql` (novo) e `scripts/cenarios-banco/rodar.sh`
  (reaplica a migration nova)
- `scripts/cenarios-banco/99-seguranca-referencias-e-login.sql`: duas conferências da rodada 207 gravavam o
  saldo direto como o próprio estabelecimento para provar que a trava de estabelecimento não barra a
  escrita legítima; o saldo direto deixou de ser legítimo, e elas passaram a provar o mesmo com o mínimo.
- `src/features/estoque/dados/saldos.js` (as três chamadas novas)
- `src/features/estoque/regras/liberacaoEstoque.js` (novo: frases, prazo, códigos, `recusaDoEstoque`,
  `recusaDaLiberacao`)
- `src/features/estoque/hooks/useLiberacaoEstoque.js` (novo) e `src/features/estoque/hooks/useEstoque.js`;
  `useEstadoAutorizacaoEstoque.js` saiu (o estado da senha foi para o gancho novo)
- `src/features/estoque/desktop/EstoqueView.jsx` (quem liberou no botão) e
  `PopupAutorizacaoEstoque.jsx` (até quando vale; o olho da senha com nome)
- `src/context/CatalogoProvider.jsx` (`updateEstoque` e `registrarEntradaNoEstoque` pela função, o recuo)
- `src/pages/mobile/modulos/estoque/EstoqueModulo.jsx` e `.css`, `LiberacaoDaContagem.jsx` e `.css` (novos)
- `src/features/importacao/dados/estoque.js` (a planilha pela `importar_estoque`, o recuo)
- `src/test/mockApp.jsx` (a ação nova)
- Integração da rodada: a migration, o cenário 102, a guarda e o `schema.sql` acima;
  `src/features/estoque/regras/liberacaoEstoque.js` (a frase do teto) e
  `src/features/estoque/hooks/useLiberacaoEstoque.js` (o GME01 apaga a liberação no banco), com os testes
  deles; e `src/lib/sangriaComAutorizacaoSqlGuard.test.js`, cuja lista das funções que usam a tabela de
  tentativas ganhou a `estoque_autorizador_pela_senha`.
- Testes novos: `src/lib/estoqueComAutorizacaoSqlGuard.test.js`,
  `src/features/estoque/regras/liberacaoEstoque.test.js`,
  `src/features/estoque/hooks/useLiberacaoEstoque.test.jsx`,
  `src/context/AppContext.estoqueComAutorizacao.test.jsx`. Ampliados: `EstoqueView.test.jsx`,
  `EstoqueModulo.test.jsx` e `src/features/importacao/dados/estoque.test.js`. Ajustados para o caminho novo,
  em `AppContext.estoqueIdempotencia.test.jsx`: quatro testes que provavam pelo upsert do saldo e a
  preparação dos cinco testes de tempo real, que punha o saldo por ele.

## 5. Critérios de aceite
1. Caixa, gerente e admin não gravam o saldo direto em `public.estoque`: nem pelo upsert da tela, nem pelo
   UPDATE da coluna, nem criando a linha com saldo, nem zerando pelo upsert, nem apagando a linha com saldo,
   nem trocando o produto da linha (ajuste 1 da revisão). Prova: bloco 1 do cenário 102 ("1. a caixa,
   direto na tabela, não grava o saldo sem senha (o defeito)", visto falhando antes, e as seguintes).
2. O mínimo continua livre (upsert da tela e UPDATE), a linha do produto novo nasce com zero e a linha
   zerada pode ser apagada. Prova: bloco 2 do cenário 102; "o mínimo continua gravando direto, sem senha" no
   contexto; "o mínimo continua gravando sem a senha" na tela.
3. Liberar com a senha certa registra o dono da senha, por 15 minutos, no estabelecimento do login; liberar
   de novo troca o dono; uma liberação por login; o gerente logado digita a própria senha e fica como dono; a
   senha de um gerente de outra loja não libera. Prova: bloco 3 do cenário 102.
4. A senha errada devolve a recusa com a frase da janela, é contada, a do gerente desligado não libera, e na
   sexta tentativa nem a certa libera; a senha em branco pede a senha sem gastar tentativa. Prova: bloco 4.
5. Sem liberação, com a liberação de outro login (o gerente) ou vencida, entrada e ajuste são recusados com
   GME01, e nada muda. Prova: bloco 5.
6. Liberada, a entrada soma no saldo do banco e o ajuste grava o absoluto (zerar inclusive); a mesma chave
   reenviada não grava de novo; o produto sem linha passa a controlar; cada gravação deixa a trilha com o
   modo, o quanto, o saldo antes e depois, o nome do produto, quem ajustou e quem liberou. Prova: bloco 6.
7. Cada gravação renova o prazo para 15 minutos; bloquear apaga só a liberação do próprio login e o ajuste
   seguinte é recusado. Prova: bloco 7.
8. Modo que a tela não tem, quantidade vazia, NaN ou infinita, quantidade acima de 1 bilhão, entrada zero
   ou negativa, saldo negativo e produto de outra loja ou inexistente são recusados com frase, antes da
   liberação. Prova: bloco 8.
9. Só quem tem a permissão Estoque, lida como o app lê, mexe no estoque: o caixa sem a permissão é recusado
   e passa quando o cargo caixa a recebe no estabelecimento; a do funcionário vale por cima do cargo, mesmo
   com a liberação já dada; o gerente com ela tirada e o cargo admin sem ela são recusados; garçom,
   funcionário rebaixado com o token velho, desligado, sem cadastro no estabelecimento e visitante também;
   as recusas antes da senha não gastam tentativa. Prova: bloco 9; "quem mexe no estoque: ..." na guarda.
10. Loja bloqueada pela mensalidade não libera nem ajusta, mesmo com a liberação de antes. Prova: bloco 10.
11. Outro estabelecimento não interfere: a liberação de uma loja não vale na outra, a caixa de uma loja não
    mexe no produto da outra, cada gerente lê só a trilha da própria loja, a caixa não lê a trilha, ninguém
    do app escreve, reescreve ou apaga a trilha, e as liberações não são lidas nem escritas pelo app.
    Prova: bloco 11.
12. Venda e fila sem internet (`baixar_estoque`, inclusive pelo caixa sem a permissão Estoque e sem
    descontar duas vezes), devolução do cancelamento (`entrada_estoque`, sem liberação), o pedido do
    delivery que vira venda (a mesma `baixar_estoque`), nota fiscal (`importar_nota_fiscal`), criação de
    produto (linha com zero) e exclusão de produto com saldo (a cascata) continuam funcionando. Prova: bloco
    12 do cenário 102; os cenários 20 (nota fiscal) e 99 seguem verdes.
13. A planilha de estoque da admin grava saldo e mínimo pela `importar_estoque`, com a trilha (a admin como
    autora e como quem autorizou); produto de outra loja, número que não dá para gravar e lote vazio, que
    não é lista ou maior que 500 derrubam o lote; gerente, caixa, garçom com token de admin e loja bloqueada
    são recusados. Prova: bloco 13 do cenário 102; os três testes de `aplicarImportacaoEstoque`.
14. O servidor e o dono do banco continuam gravando o saldo direto; o token de servidor com o usuário do app
    não passa. Prova: bloco 14.
15. A migration aplica duas vezes sem erro. Prova: "a migration 20270211_estoque_com_autorizacao aplica de
    novo sem erro".
16. O SQL tem as tabelas fechadas e isoladas, a conferência de quem mexe na ordem certa e com o padrão do
    `roles.js`, a senha por último e sem erro na errada, o prazo do app, a liberação por login e
    estabelecimento, os parâmetros antes da liberação, a chave antes da liberação, o saldo travado, a trilha
    com quem ajustou e quem liberou, a renovação, o bloqueio do próprio login, a planilha só da admin, o
    gatilho por `current_user` sem `SECURITY DEFINER` nas três operações, as frases iguais às do app, as
    permissões de função no padrão e o aviso ao vigia. Prova: `estoqueComAutorizacaoSqlGuard.test.js`, com
    47 mutantes e duas provas de ordem, cada um pego (mais 28 mutantes e duas provas na integração da
    rodada, critérios 25 a 29).
17. O app ajusta o saldo e dá entrada pela função, com o modo, a quantidade e uma chave por gravação, sem
    upsert do saldo; mostra o número na hora e desfaz na recusa; vale o saldo devolvido pelo banco; traduz a
    liberação vencida, sem internet (sem fila), mensalidade e permissão; registra só a falha desconhecida;
    a resposta sem confirmação desfaz e avisa; a devolução continua pela `entrada_estoque`. Prova: os 20
    testes de `AppContext.estoqueComAutorizacao.test.jsx`.
18. A liberação mora num gancho só: a senha vai ao banco e não fica guardada; senha errada, muitas
    tentativas, sem internet e falha desconhecida aparecem no campo da senha; Bloquear e sair da tela apagam
    a liberação no banco (e não chamam o banco quando não houve liberação lá); 15 minutos sem gravar voltam
    para bloqueada com aviso; cada gravação renova; a vencida no banco volta para bloqueada e, desde a
    integração da rodada, apaga a liberação lá (critério 28). Prova: os 15 testes de
    `useLiberacaoEstoque.test.jsx`.
19. A tela do computador manda a senha ao banco, diz quem liberou no botão de bloquear, explica até quando
    vale, apaga a liberação ao bloquear e ao sair, volta para bloqueada com aviso quando a liberação venceu
    (no ajuste e na entrada), dá a frase de sem internet mantendo o número digitado, e grava o mínimo sem
    senha. Prova: "EstoqueView, portão de senha da liberação" e "EstoqueView, a liberação no banco" em
    `EstoqueView.test.jsx`.
20. O celular pede a senha antes de contar, mostra a senha errada e a falta de internet no passo da senha,
    volta para a lista ao cancelar, acaba com a liberação ao gravar, ao cancelar e ao sair, e, vencida na
    gravação, pede a senha de novo e grava só o que faltou; sem internet na gravação, a frase própria e os
    itens ficam para tentar de novo. Prova: "EstoqueModulo, a contagem pede a senha antes de contar" em
    `EstoqueModulo.test.jsx`.
21. As frases de tela não têm travessão nem emoji, e as recusas desconhecidas não mostram texto técnico.
    Prova: `liberacaoEstoque.test.js`; "os recados do banco não têm travessão nem emoji" na guarda;
    `travessaoGuard.test.js` e `emojiGuard.test.js` na suíte.
22. (Ajuste 1 da revisão) O usuário comum não troca o produto de uma linha de `public.estoque`: o caixa sem
    a permissão Estoque e sem liberação nenhuma que manda `UPDATE public.estoque SET produto_id = 102 WHERE
    produto_id = 101` recebe a recusa do gatilho, o saldo dos dois produtos fica como estava e a trilha não
    ganha linha. O upsert do mínimo, que manda o mesmo produto, continua passando. Prova: "1. nem trocando o
    produto da linha (o saldo do Hambúrguer iria para o Refrigerante)" e "1. e nenhuma deixou trilha, porque
    nenhuma gravou" no cenário 102, vistas falhando antes; "2. a caixa grava o mínimo pelo upsert da tela,
    sem senha"; e os dois mutantes do gatilho na guarda (sem a troca de produto, e trocando por
    `tenant_id`).
23. (Ajuste 1 da revisão) A `ajustar_estoque` recusa quantidade acima de 1 bilhão com 22023 e a frase
    "A quantidade passa de 1 bilhão, confira o número digitado." (trocada na integração da rodada, critério
    29), antes da liberação, e o próprio 1 bilhão ainda grava. A tela mostra a frase (recusa `recusado`). Prova: "8.
    quantidade acima de 1 bilhão é recusada", vista falhando antes, e "8. o próprio teto de 1 bilhão ainda
    grava" no cenário 102; a conferência do teto na guarda, com o mutante e a prova de ordem.
24. (Ajuste 1 da revisão) O app não põe na tela saldo ou mínimo devolvido pela função que não é número
    finito: fica o número digitado (ajuste), a soma (entrada) e o mínimo de antes. Prova: "saldo ou mínimo
    do banco que não é número finito não entra na tela (ajuste 1 da revisão)" e "saldo do banco que não é
    número finito não entra na tela: fica a soma (ajuste 1 da revisão)" em
    `AppContext.estoqueComAutorizacao.test.jsx`, vistos falhando antes.
25. (Integração da rodada, decisão do dono) A permissão Estoque vale também para quem dá a senha. A senha
    certa de gerente ou admin sem a permissão (tirada do funcionário, ou do cargo no estabelecimento, a
    admin inclusive) volta igual à senha errada (`senha_incorreta`, a mesma frase), conta como falha e não
    libera; cinco delas esgotam o limite, e na sexta nem a senha de quem tem a permissão libera. Com a
    permissão (a do funcionário por cima do cargo, ou o padrão do cargo) a senha libera, e o cargo sem o
    Estoque em outro estabelecimento não pesa; com a mesma senha em duas contas, vale a primeira que tem a
    permissão; liberar não apaga as falhas. Prova: bloco 15 do cenário 102, visto falhando antes ("FALHOU:
    15. a senha certa do Gil, com o Estoque tirado dele, volta igual à senha errada", "FALHOU: 15. com a
    senha do Gil igual à da Ana, vale a Ana..." e "FALHOU: 15. cinco vezes a senha certa do Gil sem a
    permissão...").
26. (Integração da rodada) A `estoque_autorizador_pela_senha` é a `autorizador_pela_senha` vigente,
    lida das migrations, linha a linha, com só o nome, o `users.id` devolvido e o filtro da permissão
    Estoque nos candidatos; não é chamável por login nenhum; a `liberar_estoque` confere a senha por ela, e
    não pela geral, e guarda o nome e o login do dono da senha. Prova: "o autorizador do estoque é a
    autorizador_pela_senha vigente mais o filtro da permissão Estoque (decisão do dono)", os mutantes do
    autorizador e da liberação e "a conferência do autorizador acusa quando a autorizador_pela_senha
    vigente muda" na guarda, vistos falhando antes; "TD043: nenhuma função vigente apaga as falhas de quem
    acertou a senha" na guarda da sangria.
27. (Integração da rodada, achado da revisão) Com quem liberou desligado, sem a permissão Estoque (a do
    funcionário ou a do cargo), rebaixado a caixa ou com o cadastro em outro estabelecimento depois de
    liberar, o ajuste seguinte cai em GME01, não grava, não deixa trilha nem renova o prazo; com a senha de
    outro gerente ou admin, a caixa volta a gravar, com ele na trilha e na liberação. Prova: a continuação
    do bloco 7 do cenário 102, vista falhando antes ("FALHOU: 7. com o Gil desligado depois de liberar, o
    ajuste seguinte cai em GME01"); a conferência de quem liberou na guarda, com os mutantes e a prova de
    ordem ("confere quem liberou depois de gravar ou de renovar o prazo").
28. (Integração da rodada) A tela que recebe o GME01 apaga a liberação no banco (`bloquear_estoque`), e
    não chama o banco quando a liberação era só da tela. Prova: "a liberação vencida no banco volta a tela
    para bloqueada, com o aviso do banco", vista falhando antes, e "a liberação vencida só na tela (banco
    ainda sem a função) não chama o banco" em `useLiberacaoEstoque.test.jsx`.
29. (Integração da rodada) A frase do teto é "A quantidade passa de 1 bilhão, confira o número
    digitado.", igual no banco e no app (`QUANTIDADE_ACIMA_DO_TETO`), e não promete um limite do estoque.
    Prova: "8. quantidade acima de 1 bilhão é recusada" no cenário 102, vista falhando antes; "a frase do
    teto não é a do app" na guarda, com o mutante; os dois testes da frase em `liberacaoEstoque.test.js`.
30. (Revisão de segurança, B-01) Saldo e mínimo não guardam NaN nem infinito, em `public.estoque` e em
    `public.estoque_subprodutos`: a baixa da venda e a do subproduto com NaN ou menos infinito, a entrada da
    devolução com infinito e o mínimo NaN ou infinito gravado direto são recusados com 23514 pela CHECK da
    coluna, sem mudar o saldo nem o mínimo e sem marcar a chave da baixa como aplicada; a venda normal, a
    baixa do subproduto, o mínimo de número e a entrada da `ajustar_estoque` continuam. As quatro CHECKs
    existem validadas e a migration aplica duas vezes. Prova: bloco 16 do cenário 102, visto falhando antes
    ("FALHOU: 16. a baixa com NaN é recusada"); "saldo e mínimo só aceitam número de verdade" na guarda,
    com o `schema.sql` e os 6 mutantes.
31. (Revisão de segurança, A-1) Quem desiste da senha com a conferência a caminho não fica com a tela
    liberada: no computador, Cancelar e o clique fora ficam parados enquanto aparece "Verificando...", como
    no celular, e voltam depois da resposta; o Cancelar (e o do celular) marca a desistência no gancho, e a
    resposta que chega depois com `liberado` não libera a tela e apaga a liberação no banco
    (`bloquear_estoque`); sair da tela com a conferência a caminho faz o mesmo. A desistência vale só para
    aquela conferência. Prova: em `useLiberacaoEstoque.test.jsx`, "Cancelar durante a conferência..." e
    "sair da tela durante a conferência...", vistos falhando antes; em `EstoqueView.test.jsx`, "enquanto
    confere, Cancelar e o clique fora não fecham a janela..." e "sair da tela com a senha em conferência...",
    vistos falhando antes.
32. (Revisão de segurança, A-2) No celular, a seta do cabeçalho fica parada durante "Gravando…", como o
    Voltar do rodapé; e sair da tela por qualquer caminho com a contagem gravando não apaga a liberação no
    meio do laço: o gancho conta as gravações a caminho (`enquantoGrava`), o resto da contagem grava e a
    liberação sai do banco quando a última termina, uma vez só. Prova: em `EstoqueModulo.test.jsx`,
    "enquanto grava, a seta do cabeçalho fica desabilitada..." e "saiu da tela com a gravação a caminho...",
    vistos falhando antes; em `useLiberacaoEstoque.test.jsx`, "a liberação só sai do banco quando a gravação
    termina, e não antes", visto falhando antes.

## 6. Edge cases
- **Contagem longa no celular**: a contagem física pode passar de 15 minutos sem gravar nada. A liberação
  vence; Confirmar e gravar pede a senha de novo, com "A liberação do estoque venceu depois de 15 minutos
  sem gravar...", e o que foi contado fica.
- **Fechar a aba ou o navegador sem sair da tela**: não há como avisar o banco; a liberação fica até
  vencer, em no máximo 15 minutos, e só vale para o mesmo login.
- **Duas abas do mesmo login**: a liberação é do login, não da aba. Liberar numa aba deixa o banco aceitar
  a outra, mas a outra tela só destrava quando alguém digita a senha nela. Bloquear numa aba apaga a
  liberação do login: a outra aba recebe GME01 na próxima gravação e volta para bloqueada com aviso.
- **Relógio**: o prazo da tela começa quando a resposta chega, um pouco depois do prazo do banco. Uma
  gravação nesse intervalo recebe GME01 e a tela volta para bloqueada com aviso; nada é gravado.
- **Resposta perdida depois de gravar** (Wi-Fi instável): a tela trata como falha e desfaz o número; o
  tempo real traz o saldo gravado. Gravar de novo manda outra chave: no ajuste do saldo dá o mesmo número;
  na entrada, soma de novo, como antes desta rodada.
- **O funcionário desligado, rebaixado ou sem a permissão Estoque depois de liberar**: a próxima gravação
  é recusada, porque a conferência de quem roda em cada gravação.
- **Quem deu a senha desligado, rebaixado, sem a permissão Estoque ou com o cadastro em outro
  estabelecimento depois de liberar** (integração da rodada): a próxima gravação cai em GME01, sem gravar
  nem renovar, e a tela pede a senha de novo e apaga a liberação. Se ele voltar a poder liberar antes de
  a liberação vencer e ela não tiver sido apagada (só pela API, sem a tela), ela volta a valer até vencer.
- **Gerente sem a permissão Estoque que tenta liberar com a própria senha para a caixa**: "Senha
  incorreta", igual à senha errada, e a tentativa conta. A tela não diz que a senha estava certa.
- **A senha do gerente trocada depois de liberar**: a liberação continua até vencer, com o nome de quem
  liberou naquela hora.
- **Permissão Estoque gravada pela API com um valor que não é verdadeiro ou falso** (texto, número): o
  banco lê como "não", e o app pode abrir a tela; a tela de Usuários grava só verdadeiro ou falso, que os
  dois leem igual.
- **Produto excluído em outro aparelho**: "Este produto não foi encontrado no estabelecimento. Atualize a
  tela e tente de novo.", e o número volta.
- **Os botões + e −**: cada toque é uma gravação, com trilha, e renova o prazo.
- **Trocar o produto de uma linha zerada**: também é recusado. Não mudaria saldo nenhum, mas nenhum caminho
  do app troca o produto de uma linha, e recusar toda troca é mais simples de conferir do que separar a
  zerada (ajuste 1 da revisão).
- **Fechar a janela da senha com a resposta a caminho** (revisão de segurança): no computador e no
  celular, Cancelar fica parado enquanto a senha é conferida. Saindo da tela nesse meio, a resposta que
  chegar não libera nada e a liberação que o banco gravou é apagada; se a internet cair antes de apagar, ela
  vence em no máximo 15 minutos, como ao fechar a aba.
- **Sair da contagem do celular no meio da gravação** (revisão de segurança): a seta do cabeçalho fica
  parada enquanto grava; se a tela sair por outro caminho (o menu do Palm, outro módulo), o resto da contagem
  grava e a liberação só é apagada no fim. O resultado não aparece, porque a tela já saiu: abrir o Estoque de
  novo mostra o saldo gravado.
- **Aba aberta antes do deploy e banco já com a migration**: a tela velha ainda confere a senha só nela e
  grava o saldo direto, e o gatilho recusa; a entrada da tela velha passa pela `entrada_estoque`, sem
  trilha (resíduo do TD037).

## 7. Ordem segura de publicação
1. Deploy do app primeiro. O app novo funciona com e sem a migration: sem as funções no banco, confere a
   senha à parte e grava pelo caminho de antes, por pouco tempo.
2. Depois, a migration `20270211_estoque_com_autorizacao.sql` no SQL Editor.
3. Avisar para recarregar as abas e o Palm abertos antes do deploy. Depois da migration, a aba velha deixa de
   ajustar o saldo (o campo e os botões + e −), de gravar a contagem do celular e de importar a planilha de
   estoque, até recarregar: o gatilho recusa o upsert e a tela velha mostra "Não foi possível salvar".
   A entrada de mercadoria da tela velha continua, pela `entrada_estoque`, sem trilha. Nada é gravado
   errado nesse intervalo.

## Resultado do build (2026-12-18)
21 de 21 critérios em sim. Vistos falhando antes da correção, pelo motivo certo: no cenário 102, com a
migration fora, a primeira conferência caiu mostrando o defeito no banco ("FALHOU: 1. a caixa, direto na
tabela, não grava o saldo sem senha (o defeito)"); as regras puras e o gancho não carregavam (os módulos não
existiam); a guarda, com a migration escrita, ainda reprovava o app (as chamadas novas não existiam); no
contexto, 14 de 18 testes (o ajuste ia por upsert e a entrada liberada não existia; os 4 que passavam
descrevem o que continua: a recusa antes do banco, o recuo do saldo, a devolução e o mínimo); na tela do
computador, 16 testes (a senha ia pela `verificar_senha_admin` e a entrada pela `entradaEstoque`); no
celular, 17 testes (não havia passo de senha); na planilha, 3 testes (o upsert direto). Ao ligar a migration
no banco dos cenários, o cenário 99 parou na conferência da rodada 207 que gravava o saldo direto como o
próprio estabelecimento; ela passou a provar o mesmo com o mínimo (seção 4). Testes novos: 85 (17 na guarda,
15 nas regras, 14 no gancho, 18 no contexto, 9 na tela do computador, 9 no celular e 3 na planilha); na
tela do computador, os 4 do portão de senha e os 5 da entrada foram reescritos para o caminho novo, e no
contexto antigo, 4 testes e a preparação de outros 5; 106 conferências no cenário 102.
`npm run lint` sem erro; `npm test` 513 arquivos e 7180 testes, verde; `npm run build` limpo;
`npm run cenarios-banco` 892 conferências, 0 falhas, com a migration nova aplicando duas vezes. Migration
nova: `20270211_estoque_com_autorizacao.sql`, ainda não aplicada no Supabase.

## Ajuste 1 da revisão (2026-12-18)
O revisor independente pediu uma correção obrigatória e apontou dois pontos menores. Os três foram
conferidos no código antes de mexer.

- **Obrigatório, a troca de produto passava pelo gatilho (corrigido).** A função do gatilho só comparava
  `NEW.quantidade` com `OLD.quantidade` no UPDATE, a regra `estoque_update_caixa_gerencia` libera a coluna
  `produto_id` para caixa, gerente e admin, e a trava da 20270208 (`estoque_mesmo_estabelecimento`) só barra
  produto de outra loja. Com isso, o caixa sem a permissão Estoque e sem liberação mandava
  `UPDATE public.estoque SET produto_id = 102 WHERE produto_id = 101` (pela API, um PATCH em
  `/estoque?produto_id=eq.101` com `{"produto_id": 102}`) e levava o saldo de um produto para outro, sem
  senha e sem trilha. Visto falhando no banco dos cenários, com a migration de antes: "FALHOU: 1. nem
  trocando o produto da linha (o saldo do Hambúrguer iria para o Refrigerante)". A função do gatilho
  passou a recusar também `NEW.produto_id IS DISTINCT FROM OLD.produto_id` no UPDATE. O upsert do mínimo
  manda `produto_id = EXCLUDED.produto_id`, o mesmo valor, e continua passando. A trava da 20270208 roda
  antes (os gatilhos BEFORE rodam em ordem de nome), então a troca para produto de outra loja continua
  recusada com a frase dela, e o cenário 99 segue verde. Nenhum caminho do app, do delivery, da venda ou
  das funções do banco troca o produto de uma linha de estoque (conferido por busca no código e nas
  migrations). A migration 20270211 ainda não foi aplicada no Supabase, por isso foi corrigida no lugar.
- **Menor, quem dá a senha não precisa ter a permissão Estoque (registrado, decisão do dono).** Confirmado:
  a `autorizador_pela_senha` olha só cargo, cadastro ativo e estabelecimento. Não foi mudado, pelos motivos
  da seção 3 ("Quem dá a senha não precisa ter a permissão Estoque"), e ficou nos resíduos.
- **Menor, sem teto de quantidade (corrigido em parte).** Confirmado: `public.estoque.quantidade` é
  numeric sem precisão, e a `ajustar_estoque` aceitava 1e400, que o app lia como infinito. Agora a
  `ajustar_estoque` recusa quantidade acima de 1 bilhão (22023, com frase), antes da liberação: um bilhão
  fica muito acima de qualquer estoque de restaurante ou varejo e muito abaixo de onde o número do
  JavaScript vira infinito. Não é regra de negócio; a planilha continua com o teto de 1 milhão que o app já
  aplicava (`LIMITE_VALOR_NUMERICO`). No app, `aplicarLinhaDoBanco` passou a ignorar valor que não é número
  finito pela `aplicarNumeroRemoto`, a mesma leitura do tempo real. Não foi feito o arredondamento das
  casas decimais: a tela aceita qualquer casa (`step="any"`), então não há um número de casas a respeitar, e
  o número longo é lido normalmente pelo JavaScript. Ficou nos resíduos, com o teto que falta na
  `entrada_estoque`, na `importar_estoque` e no mínimo direto.

Vistos falhando antes da correção, pelo motivo certo: no cenário 102, "1. nem trocando o produto da linha"
(a troca passou) e, numa cópia do cenário sem essa conferência, "8. quantidade acima de 1 bilhão é
recusada" (1e400 gravou); na guarda, "não recusa ao usuário comum mudar o saldo (..., trocar o produto da
linha, ...)" e "aceita quantidade sem teto, que o app lê como infinita"; no contexto, os dois testes novos
("expected Infinity to be 25" e "expected Infinity to be 45"). Testes novos: 2 no contexto (que passa a ter
20) e 3 mutantes na guarda (47); 4 conferências novas no cenário 102 (110). `npm run lint` sem erro;
`npm test` 513 arquivos e 7182 testes, verde; `npm run build` limpo; `npm run cenarios-banco` 896
conferências, 0 falhas, com a migration aplicando duas vezes. Nada do delivery foi editado.

## Integração da rodada (2026-12-18)
Três mudanças: a primeira por decisão do dono, as outras duas por achados da revisão. A migration 20270211
ainda não foi aplicada no Supabase, por isso foi corrigida no lugar.

- **A permissão Estoque vale também para quem dá a senha (decisão do dono).** A senha de um gerente ou
  admin sem a permissão Estoque, lida como a `estoque_quem_ajusta` lê (a do funcionário, senão a do cargo
  no estabelecimento, senão o padrão), não libera o estoque para ninguém. A `liberar_estoque` passou a
  conferir a senha pela `estoque_autorizador_pela_senha`, função interna do estoque que é a
  `autorizador_pela_senha` vigente (20270210) linha a linha: a mesma tabela `senha_admin_tentativas`, a
  linha criada antes da conferência, o acerto que não apaga as falhas, a mesma recusa de muitas tentativas e
  a regra fixa pelo menor `users.id`. A diferença é um filtro: só contam como candidatos os gerentes e
  admins ativos do estabelecimento com a permissão Estoque. Ela devolve o `users.id` do dono da senha, e a
  `liberar_estoque` lê dele o nome e o login. Fechada para todos os logins (`REVOKE` de `PUBLIC`, `anon`,
  `authenticated` e `service_role`), como a `autorizador_pela_senha`, porque diria de quem é uma senha.
  **Sem oráculo**: a senha certa de quem não tem a permissão cai no ramo da falha, com a mesma resposta da
  errada (`senha_incorreta`, a mesma frase) e contando no mesmo limite de tentativas. Se a resposta fosse
  outra, ou não contasse, a janela do estoque viraria um jeito de descobrir senhas válidas de gerência, que
  servem no cancelamento e na sangria. O trabalho da conferência também não muda: a senha é comparada com as
  mesmas contas, seja qual for a senha digitada. Com a mesma senha em duas contas, vale a primeira que tem a
  permissão. A guarda lê a `autorizador_pela_senha` vigente das migrations, aplica só as trocas listadas (o
  nome, devolver o id, o filtro) e compara com a função nova; se a vigente mudar, a guarda acusa, para a do
  estoque não ficar para trás. As janelas de cancelamento e de sangria continuam pela
  `autorizador_pela_senha`, que não olha permissão.
- **A renovação confere de novo quem liberou (achado da revisão).** A Carla liberava com a senha do Gil, o
  Gil era desligado, e cada ajuste seguinte renovava por mais 15 minutos e gravava "liberado por Gil" sem
  fim. A `estoque_liberacoes` passou a guardar também o login de quem deu a senha
  (`autorizador_auth_id`), e a `ajustar_estoque`, depois de ler a liberação e antes de gravar e de renovar,
  confere que esse login segue ativo, gerente ou admin, no mesmo estabelecimento e com a permissão Estoque
  (a mesma leitura do filtro acima); se não, GME01, e a tela pede a senha de novo. **A liberação não é
  apagada dentro da função, e isso é um limite do Postgres, não uma escolha**: o GME01 é um `RAISE`, que
  desfaz a chamada inteira, e um `DELETE` antes dele seria desfeito junto. A liberação para de valer na hora
  (cada ajuste confere de novo), não renova mais e vence sozinha em no máximo 15 minutos. Para apagá-la, a
  tela que recebe o GME01 passou a chamar o `bloquear_estoque` (o `venceu` do `useLiberacaoEstoque`, como o
  Bloquear), o que antes não fazia porque "já venceu lá". Resíduo: pela API, sem a tela, a linha fica até
  vencer; se quem liberou voltar a poder liberar dentro desse prazo, ela volta a valer até vencer.
- **A frase do teto.** "Quantidade grande demais. O estoque aceita até 1 bilhão, confira o número
  digitado." prometia um limite do estoque que a função não garante: a entrada soma o saldo além de 1
  bilhão. Trocada por "A quantidade passa de 1 bilhão, confira o número digitado.", igual no banco e no app
  (`QUANTIDADE_ACIMA_DO_TETO` em `liberacaoEstoque.js`, conferida pela guarda; a tela mostra a do banco pela
  recusa `recusado`). Nenhum teste do app tinha a frase antiga.

Vistos falhando antes da correção, pelo motivo certo, com a migration de antes no banco dos cenários: "FALHOU:
8. quantidade acima de 1 bilhão é recusada" (a frase antiga); "FALHOU: 7. com o Gil desligado depois de
liberar, o ajuste seguinte cai em GME01" (o ajuste renovou e gravou); "FALHOU: 15. a senha certa do Gil, com o
Estoque tirado dele, volta igual à senha errada" (liberou); "FALHOU: 15. com a senha do Gil igual à da Ana,
vale a Ana: o Gil, sem a permissão, não conta, mesmo cadastrado antes" (valeu o Gil); "FALHOU: 15. cinco vezes
a senha certa do Gil sem a permissão, cinco recusas iguais à da senha errada" (liberou). Na guarda: "a
liberação não guarda o login de quem deu a senha", "sem o autorizador próprio do estoque", "liberar aceita a
senha de gerente ou admin sem a permissão Estoque" e a frase do teto ausente no app. Nas regras, os dois testes
da frase (a constante não existia); no gancho, "a liberação vencida no banco volta a tela para bloqueada, com
o aviso do banco" (o banco não era chamado). Testes novos: 7 (4 na guarda, 2 nas regras, 1 no gancho; um teste
do gancho e um da guarda da sangria ajustados); 28 mutantes novos na guarda (75 ao todo) e uma prova de ordem
nova; 24 conferências novas no cenário 102 (134). `npm run lint` sem erro; `npm test` 513 arquivos e 7189
testes, verde; `npm run build` limpo; `npm run cenarios-banco` 920 conferências, 0 falhas, com a migration
aplicando duas vezes. Nada do delivery foi editado.

## Revisão de segurança da rodada (2026-12-18)
A revisão de segurança confirmou três achados de gravidade baixa. Os três foram corrigidos, com teste visto
falhando antes, pelo motivo certo. A migration 20270211 ainda não foi aplicada no Supabase, por isso foi
corrigida no lugar.

- **B-01, NaN e infinito no saldo.** O numeric do Postgres aceita NaN e infinito, e em numeric o NaN é maior
  que qualquer número, então a CHECK `quantidade >= 0` deixava os dois passarem. A `baixar_estoque`, aberta
  ao caixa até o TD037, não confere a quantidade: `GREATEST(0, quantidade - 'NaN')` gravava NaN e
  `GREATEST(0, quantidade - '-Infinity')` gravava infinito. O mínimo gravado direto aceitava NaN, e a entrada
  da `ajustar_estoque` somava sobre o saldo NaN e devolvia `ajustado: true`, com NaN na trilha. Visto no
  banco dos cenários, com a migration de antes: a baixa com NaN devolveu NaN, a do subproduto com menos
  infinito devolveu infinito, o mínimo NaN gravou, e o ajuste seguinte respondeu `"quantidade": "NaN",
  "ajustado": true`. **O que mudou**: a seção 9 da migration cria quatro CHECKs, `estoque_quantidade_finita`,
  `estoque_minimo_finito`, `estoque_subprodutos_quantidade_finita` e `estoque_subprodutos_minimo_finito`,
  cada uma `CHECK (coluna NOT IN ('NaN', 'Infinity', '-Infinity'))`. As duas colunas são `NOT NULL` nas duas
  tabelas (conferido no `schema.sql` e nas migrations 20260705 e 20260748); a CHECK deixaria o nulo passar de
  qualquer forma, como manda a regra do SQL. Cada uma sai (`DROP CONSTRAINT IF EXISTS`) e entra de novo, para
  a migration aplicar duas vezes, e entra validada, sem `NOT VALID`: o integrador conferiu em produção, só
  lendo, 291 linhas de estoque sem NaN nem infinito e nenhuma de subproduto. A correção fica na tabela, e não
  nas funções, porque fecha de uma vez todos os caminhos: a baixa da venda e a do subproduto, a entrada da
  devolução e da nota fiscal com infinito (a `entrada_estoque` recusa NaN, não infinito), o mínimo direto e a
  planilha. A recusa desfaz a chamada inteira, até a chave da baixa. **A prova**: o bloco 16 do cenário 102
  (15 conferências) e a conferência das CHECKs na guarda, que exige o `DROP` antes do `ADD`, os três valores,
  a coluna certa em cada tabela e a CHECK validada, e confere as quatro no `schema.sql`; 6 mutantes novos.
- **A-1, a resposta da senha depois de desistir.** No computador, o Cancelar da janela e o clique fora
  continuavam valendo durante "Verificando...", e a resposta que chegava depois destravava a tela que a pessoa
  tinha fechado. E sair da tela com a conferência a caminho deixava a liberação no banco por até 15 minutos
  sem tela, porque a limpeza só chamava o `bloquear_estoque` com a liberação já marcada. **O que mudou**: o
  `useLiberacaoEstoque` guarda num ref que a conferência está a caminho e noutro que a pessoa desistiu dela;
  o `desistir` (chamado pelo Cancelar do computador e do celular) e a saída da tela marcam a desistência só
  com a conferência a caminho. Quando a resposta chega com `liberado` e a desistência marcada, a tela não é
  liberada e o gancho chama o `bloquear_estoque`; a senha errada não tem o que apagar. No caminho de antes
  (banco sem a função), a liberação só da tela também não acontece. A janela do computador parou o Cancelar e
  o clique fora enquanto verifica, como o celular já fazia. **A prova**: 4 testes novos no gancho (2 vistos
  falhando antes) e 3 na tela do computador (2 vistos falhando antes).
- **A-2, sair da contagem no meio da gravação.** No celular, durante "Gravando…" só o Voltar do rodapé ficava
  parado; a seta do cabeçalho saía da tela, a saída chamava o `bloquear_estoque`, e os ajustes seguintes do
  laço da `confirmarGravacao` caíam em GME01: a contagem ficava gravada pela metade, sem aviso. **O que
  mudou**: a seta do cabeçalho (o botão `mod-header__voltar` do próprio módulo do Estoque, que chama o
  `onVoltar`; nada do cabeçalho compartilhado nem do delivery foi tocado) fica parada enquanto grava, com o
  estilo de parado só no CSS do Estoque. E o gancho ganhou o `enquantoGrava`: conta num ref as gravações a
  caminho, e a saída da tela com alguma a caminho só marca que saiu; quando a última termina (com sucesso ou
  falha), aí sim a liberação sai do banco, uma vez só. O laço da contagem roda dentro dele, então qualquer
  saída (a seta, o menu do Palm) espera a contagem terminar. **A prova**: 2 testes novos no celular e 3 no
  gancho (3 vistos falhando antes).

Vistos falhando antes da correção, pelo motivo certo: no cenário 102, com a migration de antes, "FALHOU: 16. a
baixa com NaN é recusada (o defeito: o saldo virava NaN)"; na guarda, "saldo e mínimo só aceitam número de
verdade" (as quatro CHECKs ausentes) e "o mutante não achou" (a migration ainda não tinha o texto); no gancho,
"Cancelar durante a conferência..." e "sair da tela durante a conferência..." (`expected true to be false`, a
tela liberou) e "a liberação só sai do banco quando a gravação termina, e não antes" (o bloquear foi chamado
na saída), com o `desistir` e o `enquantoGrava` ainda vazios, para a falha ser da asserção e não de função
inexistente; na tela do computador, o Cancelar não estava parado e o bloquear não foi chamado depois de sair;
no celular, a seta não estava parada e o bloquear foi chamado na saída, no meio do laço. Testes novos: 13 (1 na
guarda, 7 no gancho, 3 na tela do computador e 2 no celular); 6 mutantes novos na guarda (81 ao todo); 15
conferências novas no cenário 102 (149).

Ficou de fora, de propósito: a tela do computador grava um ajuste por vez e não usa o `enquantoGrava`. Sair
dela com uma gravação a caminho ainda pode fazer o `bloquear_estoque` chegar ao banco antes do ajuste, que
então cai em GME01 com a tela já fechada; não grava nada pela metade, porque é um ajuste só.

## Resíduos (registrados, fora deste item)
- **`entrada_estoque` e `baixar_estoque` abertas ao caixa até o TD037** (decisão 6 do dono): pela API, o
  caixa ainda soma no saldo pela `entrada_estoque` (a função da devolução do cancelamento e da nota fiscal)
  e baixa pela `baixar_estoque`, sem senha e sem trilha. A soma sem trilha inclui a entrada da aba velha.
- **O saldo de subproduto** (`estoque_subprodutos`) tem as mesmas regras de 20260748 (escrita de caixa,
  gerente e admin): pela API, o caixa grava o saldo de um subproduto sem senha. Fechar com o mesmo desenho
  (gatilho e função), junto do cadastro de subproduto.
- **A Edge Function `importar-dados`** (a importação pela plataforma, com o token de servidor) continua
  gravando o saldo direto, sem trilha.
- **A trilha sem tela**: `estoque_ajustes` fica gravada e legível pela gerência no banco, mas o app ainda não
  a mostra. Candidato ao backlog: o histórico de ajustes na tela de Estoque.
- **A planilha da admin sem senha** (decisão do integrador, seção 3), registrada para o dono confirmar.
- **Apagar a linha zerada**: gerente e admin ainda apagam pela API a linha de estoque com saldo zero (o
  produto passa a "não controla"), sem trilha. Não muda saldo nenhum.
- **Desconto e acréscimo**: a parte 4 do TD036.
- **A liberação de quem perdeu o direito de liberar fica na tabela até vencer, quando a recusa vem pela
  API** (integração da rodada): o GME01 desfaz a chamada, então a função não consegue apagá-la; a tela
  apaga. Sem uso enquanto quem liberou não puder liberar, e vence em no máximo 15 minutos.
- **Teto e casas decimais fora da `ajustar_estoque`** (ajuste 1 da revisão): a `entrada_estoque`
  (20260901, aberta ao caixa até o TD037), a `importar_estoque` (só a admin; o app já barra acima de 1
  milhão antes de mandar) e o mínimo gravado direto não têm teto no banco, e nenhum caminho limita as casas
  decimais. O app ainda lê o saldo com `Number()` sem conferir se é finito ao recarregar
  (`recarregarEstoque`) e na entrada pela `entrada_estoque`. Fechar junto da `entrada_estoque` no TD037.
  NaN e infinito já não entram em nenhum caminho (revisão de segurança, B-01): o que falta é o teto.

## Integração depois da revisão de segurança (2026-12-18)

O verificador independente aprovou a correção dos três achados e deixou cinco pontos menores. Na
integração:

- **A tela que saiu não apaga a liberação nova** (corrigido). A pessoa saía da contagem com uma gravação a
  caminho, voltava ao Estoque e liberava de novo; quando a gravação antiga terminava, a tela velha apagava a
  liberação nova (o banco guarda uma por login). O gancho conta as liberações da aba e a tela que saiu só
  apaga se a dela ainda for a mais nova. Prova: "a gravação da tela que saiu não apaga a liberação que outra
  tela fez depois" em `useLiberacaoEstoque.test.jsx`, visto falhando antes.
- **O caminho antigo da desistência ganhou teste** ("banco ainda sem a função: desistir com a conferência a
  caminho não libera a tela"); tirar a linha da desistência desse caminho faz o teste cair. A fiação do
  Cancelar fica como segundo cinto: os dois Cancelar ficam desabilitados durante a conferência.
- **A resposta perdida na rede** (corrigido). Quando a liberar_estoque grava e a resposta se perde (queda,
  tempo esgotado), a tela mostra que não deu para conferir e agora apaga no banco a liberação que pode ter
  ficado. A recusa reconhecida (senha, cargo, mensalidade, muitas tentativas) não tem o que apagar. Prova: os
  dois testes novos do gancho, o da rede visto falhando antes.
- **Salvar e sair no computador** (corrigido). A gravação da tela de Estoque com a liberação passa pelo mesmo
  `enquantoGrava` da contagem do celular: sair logo depois de salvar só apaga a liberação quando o ajuste
  grava. Prova: "salvar e sair logo em seguida..." em `EstoqueView.test.jsx`, visto falhando sem a mudança.
- **A baixa com quantidade vazia ou negativa** (registrado no TD037): a `baixar_estoque` e a
  `baixar_estoque_subproduto`, abertas ao caixa, zeram o saldo com quantidade nula e somam com quantidade
  negativa, sem senha e sem trilha. As CHECKs novas não pegam, porque o resultado é número. Anterior à
  rodada; fecha junto da baixa no TD037.

