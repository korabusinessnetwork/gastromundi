# TD092 e TD094: a comanda do delivery só pelo servidor, o login delivery reservado, e o aviso só dos agendados que não monta mais sai

## 1. Escopo
Rodada 335. Duas frentes do delivery, independentes entre si.

**TD092, a comanda do delivery só pelo servidor e o login delivery reservado** (decisão do dono em 26/12/2026:
travar no banco e reservar o login).
- O app reconhece o espelho de um pedido do cardápio online pelas três marcas juntas (`ehComandaDeDelivery`):
  `created_by = 'delivery'`, nenhum garçom e o id começando por `dlv_`. O espelho não aparece no salão nem no
  Fechar Caixa, porque é cobrado pelo pedido do delivery. Só as funções do servidor gravam assim, mas o banco
  não conferia nenhuma das três.
- Um gatilho novo em `pending` (`pending_delivery_so_pelo_servidor`, função
  `comanda_do_delivery_so_pelo_servidor`) recusa, para quem grava pelo app (`current_user` authenticated ou
  anon):
  - no INSERT, o id que começa por `dlv_`;
  - no UPDATE de uma comanda `dlv_`, trocar o id, o garçom ou o autor;
  - no UPDATE de uma comanda `dlv_`, qualquer mudança na lista de itens, também pela `gravar_itens_comanda`
    (ajuste da revisão, B-1; desde o terceiro ajuste, a lista inteira, seção "Terceiro ajuste da revisão"): a lista
    nova diferente da que estava, comparada em jsonb, que compara número pelo valor;
  - no UPDATE de uma comanda do salão, dar a ela o id `dlv_`.
- Um gatilho novo em `users` (`users_login_delivery_reservado`, função `login_delivery_reservado`) recusa, para
  quem grava pelo app, criar o cadastro com o login delivery ou trocar o login de alguém para ele, sem diferença
  de maiúscula e sem contar espaço nenhum.
- A função `manage-user` recusa criar a conta de acesso com o login delivery, pela regra de
  `supabase/functions/_shared/loginReservado.ts`. No ajuste da revisão, a mesma regra chegou ao primeiro
  administrador: o Console (tela e `provisionar-estabelecimento`) recusa com a mesma frase, e o cadastro pelo site dá
  `admin` no lugar.
- A tela de usuários recusa o login delivery no cadastro novo antes de gravar, com a mesma frase do banco e da
  função: "O usuário delivery é reservado para os pedidos do delivery. Escolha outro nome de usuário."

**TD094, o aviso só dos agendados sai.** `src/app/AvisoDeAgendados.jsx` era para quem começa o pedido agendado
e não lê os pedidos do Delivery. Com a regra única do delivery (rodada 291) esse cargo não existe: quem começa
(`CARGOS_QUE_COMECAM`) é quem lê (`CARGOS_DOS_PEDIDOS`), e ouve a hora de começar pela central. Saem o
componente, o ramo `soOsAgendados` do provedor e os testes que montavam o aviso direto. Ficam a faixa
(`FaixaDosAgendados.jsx`) e o CSS dela, que passa a se chamar `FaixaDosAgendados.css`, só com a faixa e o
desconto de cada tela.

## 2. Fora de escopo
- As regras do QR Code na mesa e do pedir a conta (`comandas_da_mesa`, `comandasParaOPedido` no app e
  `registrar_pedido_de_conta`), que reconhecem o delivery só pelo autor: são de outras rodadas (resíduo 5).
- A sugestão de comandas do Palm e a busca da comanda pelo número no PDV e no celular, que ainda acham um espelho pelo
  nome (resíduo 6): são da ponte, do PDV e do celular, fora deste território. Resolvido na integração de 27/12 (seção
  "Ajuste da revisão da integração").
- Aplicar a migration no Supabase, publicar as funções `manage-user`, `provisionar-estabelecimento` e
  `cadastro-self-service`, notas de atualização, backlog e histórico do loop: ficam com o dono e com a integração.
- `src/types/database.ts`: a integração regenera.

## 3. Origem e decisões
- TD092 e TD094 de `docs/09_BACKLOG/tech-debt.md`. TD092 nasceu da segurança S-1 da rodada 299 (o login
  delivery tomava as comandas do funcionário por espelho) e ficou como pendência do dono em `DELIVERY.md`. TD094
  nasceu do reteste 3 da rodada 298 (`specs/delivery-sem-sobra-do-reteste.md`, "Reteste 3, o aviso do
  agendado"), que viu o provedor não montar o aviso para cargo nenhum.
- Confirmado antes da correção, no banco dos cenários, com os gatilhos fora (bloco 1 do cenário 203): o caixa
  gravou uma comanda nova com as três marcas, o garçom pôs o nome dele num espelho, e o administrador criou um
  funcionário com o login delivery e trocou o de outro para Delivery. Com a migration fora, a primeira
  conferência do bloco 2 caiu: "FALHOU: 203.2 o garçom não grava comanda nova com as três marcas do delivery".
- Decisões tomadas aqui:
  - **O gatilho decide por `current_user`, e não pelo token.** Dentro da `delivery_lancar_comanda` (SECURITY
    DEFINER, chamada pela `criar_pedido_delivery` e pela `comecar_pedido_agendado`), `current_user` é o dono, e
    o token continua dizendo authenticated: o caixa começa o agendado com o login dele e a comanda nasce lá
    dentro. É o recorte da `comanda_cancelamento_so_pela_funcao` (20270209). O servidor (service_role) e o dono
    do banco gravam direto.
  - **O autor `delivery` sozinho não é recusado pelo banco.** A comanda do salão de quem já tem esse login, com e
    sem garçom, é gravada com `created_by = 'delivery'` e aparece no salão e no Fechar Caixa. O que faz o espelho no
    app é o id `dlv_`, que o app nunca gera. As regras do QR Code na mesa e do pedir a conta, de outras rodadas,
    reconhecem o delivery só pelo autor: essa comanda não aparece ao cliente no QR Code, não recebe o pedido feito
    pelo QR Code e não aceita o pedido da conta (resíduo 5). Em produção, em 26/12/2026, nenhum usuário tinha esse login (conferido só lendo, pela
    revisão), e ele passa a ser reservado.
  - **A troca de id é recusada nos dois sentidos**: a comanda do salão não vira `dlv_` (sumiria do salão) e o
    espelho não deixa de ser `dlv_` (apareceria no salão para cobrar de novo). O gatilho do cancelamento
    (20270209) já recusa toda troca de id antes deste, na ordem dos nomes; este recusa sozinho também, e o
    cenário prova os dois.
  - **Mudar o garçom ou o autor do espelho** é recusado em qualquer sentido (pôr, tirar, trocar, texto vazio);
    regravar o mesmo valor passa, para quem manda a linha inteira.
  - **A recusa do login usa check_violation (23514)**, e não 42501: na tela, 42501 é lido como "perdeu a
    permissão" (`recusaDePermissao.js`) e faz a sessão reler o cadastro.
  - **O login é comparado em minúsculas e sem espaço nenhum** (`de livery`, ` Delivery `, com tabulação), no
    banco com `[[:space:]]` e no app e na função com `\s`. Login parecido (`deliveryman`, `delivery2`,
    `entregas`) continua livre.
  - **A `manage-user` não ganhou ação de renomear**: o login não muda depois de criado (rodada 297), e a única
    troca possível é o UPDATE direto pela API, que o gatilho de `users` recusa.
  - **A regra do login mora em três lugares com a mesma frase** (tela, função e banco), e os testes comparam as
    três: a função de borda não pode importar do `src`, e o `src` não importa da função. No ajuste da revisão, o
    Console (tela e borda) e o cadastro pelo site passaram a usar as mesmas duas cópias (a do `src` e a de
    `_shared/loginReservado.ts`).
  - **O CSS mudou de nome** (`git mv`) porque ninguém mais o importava além da faixa; as regras do cartão e dos
    recados, só do aviso que saiu, saíram junto.
  - **A lista de itens do espelho não muda pelo app** (terceiro ajuste da revisão). Nenhum caminho do app muda essa
    lista, e as duas voltas que conferiam linha a linha o que era acrescentado deixaram, cada uma, um jeito de a
    cozinha ler item novo sem nada acrescentado. A regra da lista inteira fecha a família de uma vez; as funções do
    servidor, que rodam como dono, continuam mudando a lista.

## 4. Arquivos afetados
- `supabase/migrations/20270513_comanda_do_delivery_so_pelo_servidor.sql` (nova): as duas funções de gatilho,
  os dois gatilhos e a contagem, só de aviso, do que já está gravado.
- `scripts/cenarios-banco/203-comanda-do-delivery-so-pelo-servidor.sql` (novo) e
  `scripts/cenarios-banco/rodar.sh` (a migration na lista de reaplicação, no trecho desta rodada).
- `scripts/cenarios-banco/180-agendar-pedido-do-delivery.sql`: duas conferências que plantavam uma comanda
  `dlv_` com o login do caixa e da loja B passam a esperar a recusa, e a comanda plantada vai pelo dono do
  banco, para o resto do bloco continuar provando que o id é sorteado na hora de começar.
- `supabase/functions/_shared/loginReservado.ts` (novo; na rodada, só da `manage-user`, e no ajuste da revisão,
  também do provisionamento do Console e do cadastro pelo site) e `supabase/functions/manage-user/index.ts`.
- `src/features/sessao/regras/loginDoFuncionario.js` e o teste; `src/features/configuracoes/desktop/UsuariosTab.jsx`
  e o teste.
- `src/lib/comandaDoDeliverySoPeloServidorSqlGuard.test.js` e `src/lib/manageUserLoginReservado.test.js` (novos).
- `src/app/ProvedorPedidosDelivery.jsx`, `src/app/FaixaDosAgendados.jsx`, `src/app/FaixaDosAgendados.css`
  (era `AvisoDeAgendados.css`), `src/lib/avisoPorCimaDaTelaGuard.test.js` e
  `src/app/ProvedorPedidosDelivery.agendadoPorCargo.test.jsx` (novo).
- Saem: `src/app/AvisoDeAgendados.jsx`, `src/app/AvisoDeAgendados.test.jsx` e
  `src/app/ProvedorPedidosDelivery.avisoReserva.test.jsx`.
- Só comentário com o caminho do CSS: `src/app/ProvedorPedidosDelivery.faixaNaTelaDoDelivery.test.jsx`,
  `src/app/ProvedorPedidosDelivery.faixaDosAgendados.test.jsx` e `src/app/AvisoPedidosDelivery.jsx`.
- `docs/03_REGRAS_DE_NEGOCIO/DELIVERY.md` e `docs/03_REGRAS_DE_NEGOCIO/PDV.md`, no trecho desta rodada.
- No ajuste da revisão: `supabase/functions/_shared/validacaoProvisionamento.ts`,
  `supabase/functions/_shared/cadastroSelfService.ts` (o módulo da `cadastro-self-service`),
  `src/features/console/regras/cadastro.js` (só a validação do login) e os testes
  `src/lib/provisionamentoValidacao.test.js`, `src/features/cadastro/regras/cadastroServidor.test.js` e
  `src/lib/manageUserLoginReservado.test.js`; os comentários e o código morto em `src/app/AvisoPedidosDelivery.jsx`,
  `src/features/delivery/hooks/useHoraDosAgendados.js`, `src/features/delivery/hooks/usePedidosDelivery.js`,
  `src/features/delivery/dados/confirmacaoNoWhatsapp.js`, `src/features/delivery/dados/deliveryPedidos.js` e
  `src/features/delivery/dados/colunasNovasAusentes.test.js` (só o nome do teste e o comentário).
- No segundo ajuste da revisão: a migration (a conferência como a cozinha lê e a comparação em jsonb), o cenário 203
  (bloco 8), `src/lib/comandaDoDeliverySoPeloServidorSqlGuard.test.js`, o cabeçalho de
  `supabase/functions/_shared/loginReservado.ts`, o trecho desta rodada em `DELIVERY.md` e `PDV.md`, e este spec.
- No terceiro ajuste da revisão: a migration (a regra da lista inteira no lugar das duas conferências), o cenário 203
  (bloco 8), `src/lib/comandaDoDeliverySoPeloServidorSqlGuard.test.js`, o comentário de
  `src/features/delivery/hooks/useComecoSemResposta.js`, o trecho desta rodada em `DELIVERY.md` e `PDV.md`, e este
  spec.

## 5. Critérios de aceite
1. Nenhum login do estabelecimento (garçom, caixa, gerente, administrador) nem o administrador da loja B grava
   comanda nova com id `dlv_`, com as três marcas, com garçom, com outro autor ou sem autor. Prova: cenário 203,
   bloco 2 (frase "A comanda do delivery só nasce do pedido feito no cardápio online.", 42501).
2. Nem pelo "gravar ou ignorar" da fila sem internet (com o id de um espelho que existe e de um que não existe),
   nem pelo "gravar ou trocar" da API para pôr garçom num espelho. Prova: cenário 203, bloco 2.
3. Ninguém do app põe garçom num espelho (nome ou texto vazio), troca ou apaga o autor dele, nem junto de outra
   gravação. Prova: cenário 203, bloco 2 (frase "A comanda do delivery não ganha garçom nem troca de autor: ela é
   do pedido feito no cardápio online.").
4. Ninguém do app dá o id `dlv_` a uma comanda do salão nem tira o `dlv_` de um espelho, também sem o gatilho do
   cancelamento. Prova: cenário 203, bloco 2 (as duas frases, com o gatilho do cancelamento derrubado dentro da
   transação).
5. O visitante sem login é recusado do mesmo jeito, com as permissões de tabela que o Supabase dá por padrão.
   Prova: cenário 203, blocos 2 e 5.
6. Nenhuma recusa deixa rastro: o espelho continua sem garçom e com o autor delivery, e a comanda do salão como
   estava. Prova: cenário 203, blocos 2 e 5.
7. O pedido do cardápio, feito pelo visitante e por quem está logado, vira a comanda espelho com as três marcas,
   na loja dele. Prova: cenário 203, bloco 3.
8. O caixa começa o agendado com um toque, pelo token dele, e a comanda nasce com as três marcas. Prova: cenário
   203, bloco 3, e o cenário 180 inteiro, que continua verde.
9. A cozinha avança o espelho, o caixa grava o espelho pelas colunas do app, regravar o garçom e o autor como já
   estão passa, e cancelar o pedido tira o espelho. Prova: cenário 203, bloco 3.
10. O servidor (service_role) e o dono do banco gravam e corrigem a comanda do delivery direto. Prova: cenário
    203, bloco 3.
11. A comanda do salão continua: com garçom, sem garçom, com o autor delivery de quem já tem esse login (o banco
    grava; o QR Code e o pedir a conta são o resíduo 5), trocando o garçom e o autor, pelo reenvio da fila sem
    internet (sem duplicar), e com id que só lembra o do delivery (`DLV_...`, `mesa_dlv_...`). Prova: cenário 203,
    bloco 4.
12. O administrador não cria funcionário com o login delivery nem troca o login de alguém para ele, sem diferença
    de maiúscula e de espaço (`Delivery`, ` delivery`, `delivery `, `DELIVERY`, `de livery`, com tabulação),
    também com o login exato livre na chave única. Prova: cenário 203, bloco 5 (23514, "O usuário delivery é
    reservado para os pedidos do delivery. Escolha outro nome de usuário.").
13. O usuário normal é criado e renomeado; só o login delivery é recusado. Prova: cenário 203, bloco 5.
14. Quem já tem o login delivery continua entrando (o token sai com o cargo e a loja), é editado (nome, cargo,
    ativo, regravar o mesmo login) e, pelo banco (a API, o servidor), troca para outro login, mas não volta; pelo
    app o login não muda depois de criado (rodada 297), e o `DELIVERY.md` diz isso desde o ajuste da revisão da
    integração (critério 45). Prova: cenário 203, bloco 5, e
    `UsuariosTab.test.jsx` ("quem já tem o login delivery continua sendo editado").
15. As duas funções rodam com o login de quem grava, com search_path fixo, sem EXECUTE para anon e
    authenticated, e os dois gatilhos estão ligados. Prova: cenário 203, bloco 6, e
    `comandaDoDeliverySoPeloServidorSqlGuard.test.js`.
16. A migration aplica com um login delivery e um espelho com garçom já gravados, sem mexer em nenhum dos dois, e
    aplica duas vezes sem erro. Prova: cenário 203, bloco 7, e a reaplicação do `rodar.sh`.
17. A tela de usuários recusa o login delivery (`delivery`, `Delivery`, `DELIVERY`, ` delivery `) no cadastro
    novo antes de gravar, sem chamar a gravação do cadastro nem a função, e cria `deliveryman`. Prova:
    `UsuariosTab.test.jsx`, "o login delivery é reservado (rodada 335)".
18. A função `manage-user` recusa criar a conta com o login delivery, com 400 e a frase, antes de criar a conta no
    Auth e de vincular o cadastro; a regra é a mesma da tela, caso a caso, e a frase é a mesma nos três lugares.
    Prova: `manageUserLoginReservado.test.js` e `loginDoFuncionario.test.js`.
19. O aviso só dos agendados saiu: o arquivo não existe e o provedor não o monta. Prova:
    `ProvedorPedidosDelivery.agendadoPorCargo.test.jsx`.
20. Nenhum cargo perde o aviso do agendado: todo cargo que começa lê os pedidos; o caixa (com e sem a
    configuração do Delivery), o gerente (com e sem) e o administrador ouvem o agendado pela central, uma vez
    só, com o Ver pedido; o garçom, o plano sem o Delivery e ninguém logado não leem nem são avisados. Prova:
    `ProvedorPedidosDelivery.agendadoPorCargo.test.jsx`.
21. A faixa continua vindo antes da tela no provedor, e todo desconto de altura continua valendo, agora em
    `FaixaDosAgendados.css`. Prova: `avisoPorCimaDaTelaGuard.test.js` e os testes da faixa
    (`ProvedorPedidosDelivery.faixaDosAgendados.test.jsx`, `ProvedorPedidosDelivery.faixaNaTelaDoDelivery.test.jsx`).

## 6. Edge cases
- **Espelho que já tem garçom ou outro autor** (gravado pela API antes desta migration): fica como está. Ninguém
  do app tira o garçom dele (a recusa vale em qualquer sentido); ele segue o caminho dele na cozinha e sai ao
  vender ou cancelar o pedido. Só o servidor o corrige. A migration avisa quantos há, e a consulta do item 7
  mostra onde.
- **Funcionário que já tem o login delivery**: continua entrando (o gancho do token lê o cadastro pelo login do
  Supabase Auth, não pelo nome de usuário) e é editado. A comanda do salão que ele abre é gravada e aparece no salão
  e no Fechar Caixa, mas não aparece ao cliente no QR Code da mesa, não recebe o pedido feito pelo QR Code e não
  aceita o pedido da conta (resíduo 5). A
  migration não falha por ele e avisa quantos há, sem nome nem loja. Em produção, em 26/12/2026, não havia nenhum.
- **App aberto de antes desta rodada**: nunca grava comanda com id `dlv_`, nunca manda garçom, autor ou id ao
  atualizar uma comanda (`COLUNAS_ESCRITA_PENDING`), nunca muda a lista de um espelho de propósito (as telas só
  listam as comandas do salão desde a rodada 299), e o login não muda depois de criado. Ao cadastrar alguém com o login delivery, a tela antiga recebe a recusa do banco como
  "Erro ao salvar: O usuário delivery é reservado...", e nada é gravado (com a migration publicada antes da
  `manage-user`, seção 7).
- **Pedido do Palm com id `dlv_`**: o pedido do Palm usa o id que o aparelho manda; com `dlv_` ele é recusado e a
  ponte segura o pedido. O app Android nunca gera esse prefixo.
- **Transferir itens de um espelho para uma comanda nova**: nenhuma tela faz isso, porque a transferência só lista as
  comandas do salão. Pela API, desde o terceiro ajuste, a origem com menos é recusada (com o uid que o app dá às
  linhas e o preço como ele devolve; cenário 203, bloco 8); a transferência do app grava o destino primeiro e o desfaz
  quando a origem falha (`acoesTransferencia.js`). Até o segundo ajuste, a origem com menos passava. Transferir para
  um espelho é acrescentar item, e é recusado.
- **Tirar quantidade ou linha do espelho pela API** (a linha de cima, a de baixo, a quantidade, o item inteiro):
  recusado desde o terceiro ajuste, com a mesma frase ("não ganha item", que só aparece por engano ou pela API, porque
  nenhuma tela tira linha de um espelho). Até o segundo ajuste, tirar a linha de baixo ou quantidade passava, e só a
  linha sem uid acima de outra igual com mais quantidade era recusada. Cancelar item continua, com a senha da gerência,
  pela `cancelar_itens_comanda`, que roda como dono (cenário 203, bloco 8).
- **Regravar a lista igual**: passa. A comparação é a do jsonb: a ordem das chaves não conta e o número vale pelo
  valor, então o preço 25.90 que o servidor grava, devolvido 25.9 pelo app, é a mesma lista. Trocar a ordem das
  linhas é mudar a lista, e é recusado.
- **Espelho que já tem uid nas linhas** (ganho por uma gravação do app antes desta migration, como a transferência de
  antes): fica como está, e a lista dele também não muda pelo app. Trocar, tirar ou repetir o uid é recusado (cenário
  203, bloco 8, com o uid dado pelo dono).
- **Pedido do Palm ou lançamento com o nome exato de um espelho** ("Delivery 261226-003"): até a integração de 27/12,
  a sugestão de comandas do Palm listava também os espelhos, e o encaixe do pedido do Palm e a busca pelo número no
  PDV e no celular achavam a comanda pelo nome, sem separar o espelho. Antes do ajuste, os itens iam para o espelho, a
  cozinha preparava e ninguém cobrava; depois do ajuste, o banco recusava: o PDV e o celular mostravam o erro, e a
  ponte segurava o pedido do Palm e tentava de novo a cada volta (resíduo 6). Desde a integração de 27/12, as três
  buscas pulam o espelho (`ehComandaDeDelivery`): a sugestão não o mostra, e o pedido do Palm, o PDV e o celular com
  esse nome abrem (ou acham) a comanda do salão, como com qualquer nome novo. O banco continua recusando, para quem
  grava pela API.
- **Unicode**: um login com espaço que não é ASCII é comparado sem ele no app e na função (`\s`); no banco,
  `[[:space:]]` depende da localidade. O formato do login da tela e da função já recusa qualquer espaço.

## 7. Ordem segura de publicação
1. **A migration antes da função `manage-user`.** A tela de usuários de antes grava o cadastro em `users` e só
   depois chama a função. Com a `manage-user` nova publicada antes da migration, o administrador com uma aba aberta
   de antes da rodada que digita delivery grava o cadastro com esse login (o gatilho de `users` ainda não existe), e
   a função recusa a conta de acesso só depois: sobra um cadastro com o login reservado, sem conta para entrar. Com
   a migration antes, o banco recusa o cadastro e nada é gravado. O app, em qualquer ordem com as duas: o app de
   antes nunca grava o que o gatilho de `pending` recusa, e o app novo funciona com e sem a migration (a recusa do
   login está na tela). A `provisionar-estabelecimento` e a `cadastro-self-service` gravam com service_role, fora
   dos gatilhos, e podem ir em qualquer ordem com o resto.
2. Antes da migration, o integrador confere em produção, **só lendo**, se há login delivery e espelho com garçom
   ou outro autor. A migration não falha por eles e só avisa a contagem, mas o dono decide o que fazer:

   ```sql
   SELECT tenant_id, count(*) FROM public.users
    WHERE lower(regexp_replace(username, '[[:space:]]', '', 'g')) = 'delivery' GROUP BY tenant_id;
   SELECT tenant_id, count(*) FROM public.pending
    WHERE left(id, 4) = 'dlv_' AND (garcom IS NOT NULL OR created_by IS DISTINCT FROM 'delivery') GROUP BY tenant_id;
   ```
3. A migration `20270513_comanda_do_delivery_so_pelo_servidor.sql` no SQL Editor, com o ok do dono. Ela pede um
   bloqueio curto em `pending` e `users` e desiste em 5 segundos se houver consulta longa aberta; basta repetir.
4. Depois da migration, a função `manage-user`, só com o ok do dono (`supabase functions deploy manage-user
   --no-verify-jwt`), e, também só com o ok do dono, a `provisionar-estabelecimento` e a `cadastro-self-service`, que
   levam a regra do login no `_shared` (`supabase functions deploy provisionar-estabelecimento --no-verify-jwt` e
   `supabase functions deploy cadastro-self-service --no-verify-jwt`, como diz o cabeçalho de cada uma).
5. Para voltar atrás, no SQL Editor, com o ok do dono:

   ```sql
   DROP TRIGGER pending_delivery_so_pelo_servidor ON public.pending;
   DROP TRIGGER users_login_delivery_reservado ON public.users;
   DROP FUNCTION public.comanda_do_delivery_so_pelo_servidor();
   DROP FUNCTION public.login_delivery_reservado();
   SELECT public.vigia_aceitar('volta_20270513');  -- senão o vigia avisa como mudança feita por fora
   ```

## Resultado do build (2026-12-26)
21 de 21 critérios em sim. Vistos falhando antes da correção, pelo motivo certo: no cenário 203, com a migration
fora, o bloco 1 mostrou o defeito e a primeira conferência do bloco 2 caiu ("FALHOU: 203.2 o garçom não grava
comanda nova com as três marcas do delivery"); a guarda do SQL caiu na reaplicação do `rodar.sh`; os testes da
regra do login e da `manage-user` não carregavam (o módulo `_shared/loginReservado.ts` não existia); a tela de
usuários aceitava `delivery`, `Delivery`, `DELIVERY` e ` delivery ` (4 testes); o teste por cargo caiu porque o
aviso só dos agendados ainda existia, e a guarda do aviso por cima da tela, porque `FaixaDosAgendados.css` não
existia. Testes novos: 44 (15 na guarda do SQL, 8 na `manage-user`, 4 na regra do login, 6 na tela de usuários e
11 no teste por cargo); saíram os testes que montavam o aviso direto (`AvisoDeAgendados.test.jsx` e
`ProvedorPedidosDelivery.avisoReserva.test.jsx`) e o do recado do aviso na guarda. 62 conferências no cenário
203. `npm run lint` sem erro. `npm test`: 832 arquivos e 13814 testes, verde com `--testTimeout=30000`; na
primeira volta com o tempo padrão, 18 testes de 8 arquivos estouraram os 5 segundos com a máquina carregada pelas
outras rodadas (carga perto de 30), e os 8 arquivos passaram sozinhos (188 testes). `npm run build` limpo.
`npm run cenarios-banco`: 3873 conferências passaram e 1 falhou, a do bloco 16 do cenário 174 (o impasse entre o
cancelamento e a nota fiscal, que depende do tempo entre conexões); ela já falhava antes desta migration, na
primeira volta, e cai em conferências diferentes a cada volta. A 20270513 aplica duas vezes sem erro. Migration
ainda não aplicada no Supabase e função `manage-user` ainda não publicada.

## Ajuste da revisão (2026-12-26)
A revisão de segurança da rodada achou o B-1 (reproduzido por verificador) e a revisão da rodada, cinco pontos
menores. Todos conferidos no código antes de mexer.

**B-1, o espelho ganhava item.** Qualquer login do estabelecimento acrescentava item a um espelho que já existe
(UPDATE de `pending.items` numa linha `dlv_`, pela gravação direta ou pela `gravar_itens_comanda`, que é SECURITY
INVOKER e grava como quem chama): a cozinha preparava, e ninguém cobrava, porque o espelho não aparece no salão nem
no Fechar Caixa e o pedido do delivery é cobrado pelo valor dele. Visto antes, no banco dos cenários com a migration
da rodada: o caixa pela gravação direta e o garçom pela `gravar_itens_comanda` acrescentaram uma linha cada (as duas
gravações devolveram 1, e o espelho terminou com 3 linhas).

Antes de travar, conferido se algum caminho legítimo acrescenta item a um espelho `dlv_`:
- o caixa, o gerente e o garçom: o PDV, o celular, a barra lateral e o Saldo só listam `comandasDoSalao`, e a
  transferência escolhe origem e destino nessa lista (`acoesTransferencia.js`);
- o painel do delivery não grava em `pending` (`src/features/delivery` só lê e assina o tempo real);
- a cozinha só avança a situação (`cozinha_mover_rodada`, SECURITY DEFINER, grava `cozinha_rodadas`; o caminho
  antigo grava `status_cozinha`), e os gatilhos dela não mudam `items`;
- a fila sem internet só reenvia o que o app gravou (o reenvio de comanda nova já era recusado com o id `dlv_`);
- cancelar item e comanda é das funções do banco (SECURITY DEFINER, rodam como dono); o pedido do QR na mesa também.
Nenhum acrescenta. Dois enganos acham o espelho pelo nome e acrescentavam itens a ele: a sugestão de comandas e o
encaixe do pedido do Palm (`ponteComandas.js`, sobre todas as comandas, espelhos inclusive) e a busca da comanda pelo
número no PDV e no celular (`buscarComandaAbertaPorNumero`), quando alguém digita o nome exato de um espelho. Agora o
banco recusa os dois (edge case e resíduo 6), e desde a integração de 27/12 as buscas pulam o espelho antes.

A correção, no gatilho de `pending`, para `current_user` authenticated e anon, numa linha com `left(OLD.id, 4) =
'dlv_'`, quando `items` muda: cada linha da lista nova tem de estar na que estava, com a mesma quantidade ou menos.
(Substituída no terceiro ajuste pela regra da lista inteira; o texto desta seção é o desta volta.)
- A linha é comparada sem o `uid`. O espelho nasce sem uid, e o app dá uid à linha que não tem ao regravar a lista
  (`garantirUidItens`, em todo `updatePending`): comparar pelo uid recusaria a transferência que hoje passa, e
  deixaria passar a linha que mantém o uid e troca o prato ou a quantidade.
- Quando a quantidade é um número (o mesmo formato que a cozinha lê), a linha é comparada sem ela e as quantidades
  da mesma linha são somadas: a cópia de uma linha, com ou sem uid, e a quantidade a mais são recusadas, e tirar
  quantidade passa. A quantidade que não é número (texto, negativa) entra na comparação e a linha conta uma vez:
  só passa se já estava igual.
- A linha mudada em qualquer outro campo (prato, preço, observação) conta como linha nova. Nenhuma tela muda a linha
  de um espelho.
- Recusa com 42501 e a frase "A comanda do delivery não ganha item: ela leva só o que o cliente pediu no cardápio
  online.", como as outras recusas de `pending`. A 42501 em `pending` não faz a sessão reler o cadastro
  (`recusaDePermissao.js` é usada pela sessão, só nas gravações de usuários e de permissões, pela tela de usuários e
  pelas frases de acesso do cardápio, `src/features/cardapio/regras/recusaDeAcesso.js`, e nenhuma lê a gravação de
  `pending`; a lista foi corrigida no segundo ajuste).
- Sem função auxiliar: a função do gatilho roda com o login de quem grava, e uma função auxiliar precisaria de
  EXECUTE para authenticated e anon. A conta fica dentro do gatilho, e a migration continua sem GRANT.
- Tirar item, transferir, regravar a lista como está e mudar `status_cozinha` continuam passando; o servidor e o
  dono do banco continuam acrescentando.

**O título do `DELIVERY.md`** dizia "Só o servidor grava o espelho", o que não é o que o banco garante: o app ainda
grava o espelho (situação, preparo, observação, tirar item). Passou a "Só o servidor cria o espelho, e o app não
troca o garçom, o autor nem o id dele, nem lhe acrescenta item". A referência em `PDV.md` acompanhou.

**Ordem de publicação (seção 7).** Era "em qualquer ordem", o que está errado: com a `manage-user` nova antes da
migration e uma aba aberta de antes da rodada, a tela antiga grava o cadastro em `users` antes de chamar a função
(`UsuariosTab.jsx`, `addUser` antes de `criarAuthUsuario`), o gatilho de `users` ainda não existe, e o cadastro com
o login delivery fica gravado, sem conta de acesso. Agora: a migration primeiro, depois a `manage-user`.

**O primeiro administrador (resíduo 1 da rodada).** A mesma regra e a mesma frase em
`_shared/validacaoProvisionamento.ts` (a borda do Console), conferida depois de normalizar o login, porque é o
normalizado que vai para o banco ("Délivery" e "deli<very" viram "delivery"), e na validação do Console
(`validarNovoEstabelecimento`), embaixo do campo, antes de mandar. **No cadastro pelo site, a mesma regra e não a
mesma frase:** ninguém digita o login ali; ele sai do primeiro nome do dono (`usuarioDoResponsavel`), depois do
pagamento, e a tela do cadastro não valida login nenhum. Recusar deixaria sem acesso quem já pagou; o nome que daria
o login delivery vira `admin`, como o nome curto demais. A tela mostra o login no fim do cadastro.

**O autor delivery.** O spec, a migration e o `DELIVERY.md` diziam que quem já tem o login delivery abre comanda do
salão normalmente. O banco grava essa comanda e o app a mostra no salão e no Fechar Caixa, mas o QR Code da mesa não
a mostra ao cliente (`comandas_da_mesa` filtra `created_by IS DISTINCT FROM 'delivery'`) e pedir a conta por ela é
recusado (`registrar_pedido_de_conta`). O texto agora diz isso, e ficou como resíduo 5, sem mexer nessas funções, que
são de outras rodadas. Em produção, em 26/12/2026, nenhum usuário tinha esse login (conferido só lendo, pela
revisão), e ele passa a ser reservado.

**O cenário 203 sozinho.** Ele fazia o servidor (service_role) chamar as ajudas do esquema `teste` sem o
`GRANT USAGE ON SCHEMA teste TO service_role` próprio, e só passava depois de outros cenários que o dão. Rodado
sozinho sobre o `montar.sh` e o `00-base.sql`, parava em "ERROR: permission denied for schema teste" (28
conferências e o erro, no bloco 3). Agora faz o próprio GRANT, como o 112 e o 113.

**Comentários velhos e código morto (resíduo 3 da rodada).** Corrigidos os comentários que citavam o aviso só dos
agendados em `AvisoPedidosDelivery.jsx`, `useHoraDosAgendados.js`, `confirmacaoNoWhatsapp.js`, `deliveryPedidos.js`
(e o de `ehComandaDeDelivery`, que dizia que o banco não confere as três marcas) e `usePedidosDelivery.js`, e o nome
de um teste em `colunasNovasAusentes.test.js`. Saíram, sem ninguém que os chamasse (`git grep`): o modo
`soAgendados` de `useListaPedidosDelivery` (com o `tenantId`, que só ele usava), a opção `vazioSemProva` de
`listarPedidosAgendados` (só esse modo a passava; `useDiasFechados` continua lendo com prova) e
`linkDaConfirmacaoDoAgendado`. Nenhum teste cobria só esses; não houve teste a tirar.

### Critérios do ajuste
22. Nenhum login do estabelecimento (caixa, garçom, gerente, administrador) nem o visitante acrescenta item a um
    espelho que já existe: linha nova, cópia de uma linha (com uid novo ou sem), mais quantidade (número ou texto),
    a linha trocada por outra (prato ou preço), linha com quantidade que não é número, negativa ou zero, e o que não
    é item; pela gravação direta e pela `gravar_itens_comanda`; nenhuma recusa deixa rastro. Prova: cenário 203,
    bloco 8 (42501, "A comanda do delivery não ganha item: ela leva só o que o cliente pediu no cardápio online.").
    Corrigido no segundo ajuste: até ali, o que a cozinha lê como item novo sem nada acrescentado à lista (trocar ou
    tirar o uid de uma linha, dividir a linha, trocar a quantidade entre duas linhas iguais) passava; agora é o
    critério 34.
23. Continuam: a cozinha avança o espelho, regravar a lista como está, a transferência de uma marmita para uma
    comanda nova do salão como o app faria (com o uid que ele dá às linhas e, desde o segundo ajuste, o preço como ele
    devolve), tirar quantidade e tirar o item, pela gravação direta e pela `gravar_itens_comanda`; o servidor e o
    dono acrescentam. Prova: cenário 203, bloco 8. Corrigido no segundo ajuste: até ali, a lista com o preço como o
    app devolve (25 para 25.00) era recusada, e o cenário montava a lista em SQL, com o 25.00. Corrigido no terceiro
    ajuste: a origem da transferência, tirar quantidade e tirar o item passam a ser recusados (critério 38); o que
    continua é o critério 39.
24. A guarda do SQL cobra a conferência dos itens no ramo do espelho, a comparação sem o uid, a soma da quantidade
    e a leitura da quantidade, e pega sete mutantes. Prova: `comandaDoDeliverySoPeloServidorSqlGuard.test.js`.
    Corrigido no terceiro ajuste: a conferência saiu, e a guarda cobra a regra da lista inteira (critério 41).
25. O título do `DELIVERY.md` diz o que o banco garante. Prova: `DELIVERY.md`, "Só o servidor cria o espelho...".
26. A seção 7 põe a migration antes da `manage-user`, com o motivo. Prova: seção 7 e o cabeçalho da migration
    (ORDEM).
27. A borda do Console recusa o login delivery do primeiro administrador (`delivery`, `Delivery`, ` DELIVERY `,
    `de livery`, com tabulação, `Délivery`, `deli<very`, `deli"very`) com a frase, e deixa `deliveryman`,
    `delivery2`, `delivery.loja` e `entregas`. Prova: `provisionamentoValidacao.test.js`.
28. A tela do Console recusa as mesmas formas embaixo do campo, com a mesma frase, antes de mandar, e a frase é a
    da tela de usuários. Prova: `provisionamentoValidacao.test.js`.
29. O cadastro pelo site nunca dá o login delivery: o primeiro nome que o daria vira `admin`, e o fluxo completo
    cria a conta `admin@<endereço>.local`, o cadastro e a conclusão com `admin`; o nome que só lembra continua
    sendo o login. Prova: `cadastroServidor.test.js`.
30. As duas funções do primeiro administrador usam a regra pelo módulo delas, depois de normalizar, e a
    `manage-user` continua sendo a única que a importa direto. Prova: `manageUserLoginReservado.test.js`.
31. O texto do autor delivery diz exatamente o que vale, e o resíduo 5 está registrado. Prova: seções 3 e 6,
    a migration, `DELIVERY.md` e `PDV.md`.
32. O cenário 203 roda sozinho sobre o `montar.sh` e o `00-base.sql`. Prova: a volta sozinho (abaixo).
33. Os comentários velhos estão corrigidos e o código morto saiu. Prova: `git grep` sem `soAgendados`,
    `linkDaConfirmacaoDoAgendado` e `vazioSemProva` em `src/features/delivery`; lint e suíte verdes.

### Resultado do ajuste
33 de 33 critérios em sim (os 21 da rodada continuam, e os 12 do ajuste). Vistos falhando antes da correção, pelo
motivo certo: o cenário 203 com a migration da rodada parou em "FALHOU: 203.8 o caixa não acrescenta um prato ao
espelho pela gravação direta (o achado B-1)"; a guarda do SQL caiu em 3 testes com a migration da rodada (a
conferência dos itens não existia, a contagem das frases e os mutantes); a borda e a tela do Console aceitavam as 8
formas do login delivery (16 testes); o cadastro pelo site dava `delivery` ao dono chamado Delivery (2 testes); a
fiação das duas funções do primeiro administrador não existia (2 testes); o cenário 203 sozinho, sobre o
`montar.sh` e o `00-base.sql`, parava em "ERROR: permission denied for schema teste" depois de 28 conferências.
A remoção do código morto não tem teste próprio: nenhum cobria só ele, e o lint e a suíte provam que ninguém o
chamava. Testes novos: 32 (2 na guarda do SQL, 25 na borda e na tela do Console, 3 no cadastro pelo site e 2 na
fiação), e um teste renomeado na fiação da `manage-user`. O cenário 203 foi de 62 para 81 conferências, e passa
sozinho (81 e nenhuma falha). `npm run lint` sem erro. `npm test`: 832 arquivos e 13846 testes; 4 testes de 4
arquivos que esta rodada não tocou (`ProdutoModal.test.jsx`, `conteudoParte1.test.js`,
`manuaisRotulosGuard.test.js`, `telasSemUseApp.test.js`) estouraram os 5 segundos com a máquina carregada (carga
perto de 30) e passaram sozinhos (71 testes). `npm run build` limpo. `npm run cenarios-banco`: na primeira volta,
3892 passaram e 1 falhou, a do bloco 16 do cenário 174 (o impasse entre o cancelamento e a nota fiscal, que depende
do tempo entre conexões, a mesma do resultado do build); na segunda volta, 3896 passaram e nenhuma falhou. A 20270513
aplica duas vezes sem erro. Migration ainda não aplicada no Supabase, e as funções `manage-user`,
`provisionar-estabelecimento` e `cadastro-self-service` ainda não publicadas.

## Segundo ajuste da revisão (2026-12-26)
A revisão independente do ajuste pediu um ponto obrigatório e três menores. Todos conferidos no código e no banco dos
cenários antes de mexer.

**B-1 continuava aberto pelo uid (obrigatório).** A conferência do ajuste comparava a linha sem o uid, mas a cozinha
reconhece o item pelo uid: `cozinha_itens_da_comanda` usa o uid como chave, e a linha sem uid entra pela posição, `#n`,
que `cozinha_conferir_rodadas` passa para a linha nova do mesmo conteúdo (sem uid, quantidade e `produzivel`) quando o
app dá uid a ela. Uma gravação que não acrescenta nada ao conteúdo da lista, mas muda o que a cozinha lê, passava, e a
cozinha recebia uma rodada nova em Aguardando com os mesmos pratos, também com o espelho pronto: preparava de novo, e
ninguém cobrava. Reproduzido no banco dos cenários com a migration do ajuste: espelho com 3 marmitas, a cozinha leva a
rodada 1 até pronto, o caixa dá uid à linha e depois troca o uid (`'{0,uid}'` = `trocado`); a segunda gravação devolveu
1, o `status_cozinha` voltou para `aguardando` e apareceu a rodada `{n: 2, itens: {trocado: 3}, situacao:
aguardando}`. Achado a mais, nesta conferência: **a regra sugerida pela revisão, se somar a quantidade das linhas sem uid
de mesmo conteúdo, também deixava passar** a troca de quantidade entre duas linhas iguais sem uid (o cliente que pôs a
mesma marmita duas vezes no carrinho: `[1, 2]` gravado como `[2, 1]` deu a rodada `{#0: 1}` em Aguardando) e a linha sem
uid dividida em duas sem uid, porque a cozinha casa a posição linha a linha, pela ordem, e não pela soma.

A correção segue a outra saída que a revisão deu: **recusar quando, na leitura da cozinha, algum item ganha
quantidade.** (Substituída no terceiro ajuste pela regra da lista inteira, que também tirou esta conferência e a do
conteúdo; o texto desta seção é o desta volta.) Depois da conferência pelo conteúdo, o gatilho lê a lista que estava e a nova como a cozinha lê (o uid, ou
`#` e a posição na lista inteira; a quantidade com o mesmo formato e as mesmas três casas; sem o item cancelado, o que
não é item e a quantidade zero), passa a posição da linha sem uid para a linha nova do mesmo conteúdo, na mesma ordem
(`row_number` pelo conteúdo, como a troca da cozinha), e recusa com a mesma frase ("A comanda do delivery não ganha
item: ela leva só o que o cliente pediu no cardápio online.", 42501) quando algum item fica com mais do que tinha.
- A conta fica dentro do gatilho, linha a linha a mesma das funções da cozinha: `cozinha_itens_da_comanda` e
  `cozinha_conferir_rodadas` são fechadas para authenticated e anon, e `item_da_comanda_cancelado` para anon, e a função
  do gatilho roda com o login de quem grava. A guarda do SQL compara as expressões do gatilho com a última migration que
  define cada uma das três, para as duas leituras não se separarem.
- A conferência pelo conteúdo continua: a leitura da cozinha não vê a linha que mantém o uid e troca o prato.
- O que a cozinha lê como item novo é recusado mesmo quando não é de má-fé, porque a cozinha prepararia de novo do mesmo
  jeito. O único caso assim que não é manipulação de uid é tirar uma linha sem uid que está acima de outra igual com mais
  quantidade (edge case da seção 6, visto com o gatilho desligado: a cozinha fez a rodada nova). Nenhuma tela mexe nos
  itens de um espelho.

**A linha comparada pelo texto (menor 1).** A conferência pelo conteúdo agrupava por `(t.e - 'uid' - 'qty')::text`, e o
texto guarda a escala do número: o servidor grava `price` com duas casas (25.00, 25.90), e o app recebe e devolve 25 e
25.9 depois do `JSON.parse` e do `JSON.stringify`. Regravar a lista como o app faz era recusado com "não ganha item",
sem item nenhum a mais (reproduzido: o cenário com o preço como o app devolve caiu na transferência do bloco 8). Agora o
agrupamento é por jsonb, cuja igualdade compara número pelo valor (conferido no banco: `'{"p":25.90}'::jsonb =
'{"p":25.9}'::jsonb`, e o `GROUP BY` junta os dois, por hash e por ordenação). O cenário 203 grava a lista com o preço
como o app devolve, na transferência e no bloco novo, e com o preço escrito como o servidor escreve. O critério 23 e o
edge case da transferência foram corrigidos, e a contradição do `DELIVERY.md` saiu: a transferência só lista as comandas
do salão, então nenhuma tela transfere de um espelho, e o texto diz que tirar item vale pela API.

**O pedido feito pelo QR Code na mesa (menor 2).** Conferido: `comandasParaOPedido`
(`src/features/qrNaMesa/regras/pedidoDaMesa.js`, linha 142) filtra `c.created_by !== "delivery"`, então a comanda do
salão de quem já tinha o login delivery não é oferecida como a comanda da mesa para o pedido feito pelo QR Code. Entrou
no resíduo 5, nas seções 2, 3 e 6, no `DELIVERY.md`, no `PDV.md` e no cabeçalho da migration, sem mexer no código, que é
de outra rodada.

**Textos (menor 3).**
- O cabeçalho de `supabase/functions/_shared/loginReservado.ts` cita agora a `provisionar-estabelecimento` (por
  `_shared/validacaoProvisionamento.ts`), a `cadastro-self-service` (por `_shared/cadastroSelfService.ts`) e a tela do
  Console.
- A lista de quem usa `recusaDePermissao.js` foi corrigida no texto do ajuste: a sessão (só nas gravações de usuários e
  de permissões), a tela de usuários e as frases de acesso do cardápio (`recusaDeAcesso.js`). A conclusão continua: a
  42501 em `pending` não faz a sessão reler o cadastro.
- **Não corrigido aqui:** o comentário de `src/features/delivery/hooks/useComecoSemResposta.js` (linha 22, "Usado pelo
  aviso do Caixa, pelo quadro do computador e pelo celular") ficou como resíduo 7, com o motivo de que a rodada 336
  mexia nesse arquivo em paralelo. O motivo era falso (nenhuma rodada mexe nele desde `4e6873f8`), e o comentário foi
  corrigido no terceiro ajuste.

### Critérios do segundo ajuste
34. Nenhum login do app troca o uid de uma linha do espelho, tira o uid dela, divide a linha (com uid novo, sem uid, ou
    dando uid novo a uma parte de uma linha sem uid) nem troca a quantidade entre duas linhas iguais (com e sem uid),
    pela gravação direta (caixa) e pela `gravar_itens_comanda` (garçom), com o espelho pronto; a cozinha não ganha
    rodada nova e o espelho continua pronto, numa rodada só. Prova: cenário 203, bloco 8 (o uid). Continua no
    terceiro ajuste, com o uid dado pelo dono (o app não dá mais uid às linhas de um espelho).
35. Regravar a lista como o app grava (uid em cada linha, o preço 25.00 como 25 e o 25.90 como 25.9) passa, e a rodada
    pronta passa para os uids; tirar quantidade passa com o preço escrito como o servidor escreve; a transferência do
    bloco 8 passa com o preço como o app devolve. Prova: cenário 203, bloco 8. Corrigido no terceiro ajuste: regravar
    com uid, tirar quantidade e a origem da transferência são recusados (critério 38); regravar a lista igual, também
    com o preço como o app devolve, continua (critério 39).
36. A guarda do SQL cobra a conferência como a cozinha lê (a chave, a quantidade, o conteúdo, o cancelado, a troca da
    posição e a soma) e a comparação em jsonb, pega 11 mutantes novos (10 da leitura da cozinha e 1 da comparação pelo
    texto), e confere que a leitura do gatilho é a da última migration que define `cozinha_itens_da_comanda`,
    `cozinha_conferir_rodadas` e `item_da_comanda_cancelado`. Prova: `comandaDoDeliverySoPeloServidorSqlGuard.test.js`.
    Corrigido no terceiro ajuste: a leitura da cozinha saiu do gatilho, e com ela a conferência da guarda (critério 41).
37. Os textos dizem o que vale: o título e o parágrafo do `DELIVERY.md` (com a leitura da cozinha e sem a contradição
    da transferência), o `PDV.md`, o cabeçalho da migration, os critérios 22 e 23, o edge case da transferência, o
    resíduo 5 com o pedido feito pelo QR Code, o cabeçalho de `loginReservado.ts` e a lista de quem usa
    `recusaDePermissao.js`. Prova: este spec e os arquivos citados.

### Resultado do segundo ajuste
37 de 37 critérios em sim (os 33 de antes e os 4 deste ajuste). Vistos falhando antes da correção, pelo motivo certo,
com a migration do ajuste: no cenário 203, a transferência com o preço como o app devolve caiu ("FALHOU: 203.8 a
transferência de uma marmita do espelho para uma comanda nova passa, com o uid que o app dá às linhas e o preço como o
app devolve", recusada com "não ganha item"); o bloco do uid, rodado à parte com a regravação no formato do servidor,
mostrou passando a troca do uid, a retirada do uid, a divisão da linha e as três pelo garçom, e a comanda pronta voltou a
Aguardando; e, com o estado do começo do bloco, a troca de quantidade entre as duas linhas iguais sem uid e a divisão da
linha sem uid passaram. A guarda do SQL caiu em 5 testes com a migration do ajuste (a comparação pelo texto, a
conferência da cozinha que não existia, a contagem das frases e as duas provas de mutantes). Testes novos: 3 na guarda do
SQL (a conferência da cozinha, a leitura igual à das funções da cozinha e os mutantes dela; o mutante do texto entrou na
prova que já existia). O cenário 203 foi de 81 para 93 conferências e passa sozinho (93 e nenhuma falha). `npm run lint`
sem erro. `npm test`: 832 arquivos e 13849 testes, todos verdes na primeira volta. `npm run build` limpo. `npm run
cenarios-banco`: 3908 passaram e nenhuma falhou, a 20270513 aplica duas vezes sem erro, e o cenário 180 continua verde.
Migration ainda não aplicada no Supabase, e as funções `manage-user`, `provisionar-estabelecimento` e
`cadastro-self-service` ainda não publicadas.

## Terceiro ajuste da revisão (2026-12-27)
A revisão independente do segundo ajuste (`e1398f86`) achou um ponto importante e dois menores. Todos conferidos no
código e no banco dos cenários antes de mexer.

**B-1 continuava aberto pela chave repetida (importante).** A conferência como a cozinha lê casava cada item pela
chave da cozinha (o uid, ou `#` e a posição da linha sem uid) e não recusava a mesma chave em duas linhas: um uid
repetido, ou um uid com cara de posição (`#1`) que colide com a posição de uma linha sem uid. Reproduzido no banco dos
cenários com a migration do segundo ajuste, por uma sonda: espelho com 3 linhas sem uid levado até pronto (rodada
`1 pronto #0=1 #1=2 #2=2`); o caixa grava pelo PATCH as mesmas linhas, todas com o uid `dup`: a gravação devolveu 1 e a
cozinha ficou com `aguardando: 1 pronto dup=2 | 2 aguardando dup=3`; com o uid `#1` só na primeira linha, devolveu 1 e
ficou com `aguardando: 1 pronto #1=2 #2=2 | 2 aguardando #1=1`. A cozinha prepararia de novo, e ninguém cobraria.

**A regra escolhida: a saída (a), a lista do espelho não muda pelo app.** Antes de remendar mais um caso, conferido de
novo, com `git grep` e lendo cada caminho, se algum caminho legítimo do app muda os itens de um espelho `dlv_`:
- **Gravação direta** (`from("pending")` com update, upsert ou insert): só `src/features/comandas/dados/comandas.js`
  (`inserirComanda`, `regravarComanda`, `atualizarComanda`, a trava de edição, que grava só `editando_*`) e
  `src/features/cozinha/dados/cozinha.js` (`iniciarPreparo` e `marcarPronto`, que gravam só `status_cozinha` e a hora).
  `status_cozinha` é coluna de `pending` (20260711), não fica dentro de `items`.
- **Quem chama `atualizarComanda` com itens** é o `updatePending` do `ComandasProvider`, e quem chama o
  `updatePending` com itens é: o PDV (`usePdv.js`, lançar e acumular, sobre `comandasDoSalao`), a transferência
  (`acoesTransferencia.js`, origem e destino escolhidos nas comandas do salão), o celular (`useMobilePage.js`, `mapa`
  sobre `comandasDoSalao`), o Palm pela ponte (`usePonteLocal.js` com `encaixarPedidoDoPalm`, de `ponteComandas.js`) e
  os dois caminhos de cancelar sem a função do banco (`ComandasProvider.jsx`, que só valem sem a 20270209, cujo
  gatilho já recusa). O Palm e a busca pelo número no PDV e no celular (`buscarComandaAbertaPorNumero`) achavam o
  espelho pelo nome só por engano, e o que faziam era acrescentar item: é o resíduo 6, exatamente o que a regra
  recusa. Desde a integração de 27/12, eles pulam o espelho.
- **`gravar_itens_comanda`** (SECURITY INVOKER, a única função que grava `pending.items` como quem chama): chamada só
  pelo caminho atômico do `updatePending` e pelo reenvio da fila sem internet.
- **A fila sem internet** (`useDrenoFilaOffline.js`) só reenvia o que o `updatePending` e o `addPending` guardaram: o
  insert pelo "gravar ou ignorar", o update pelas colunas de `COLUNAS_REPLAY_PENDING` e os itens pela
  `gravar_itens_comanda`.
- **No banco**, `UPDATE public.pending` com `items` só existe na `gravar_itens_comanda` e na `cancelar_comanda` e na
  `cancelar_itens_comanda` (SECURITY DEFINER, rodam como dono); a `cozinha_mover_rodada` (SECURITY DEFINER) grava só
  `cozinha_rodadas`. Nenhum gatilho de `pending` muda `items` (o do cancelamento e os dois da cozinha só leem os itens;
  o arquivo roda no DELETE e o tempo real depois de gravar). A criação do espelho é da `delivery_lancar_comanda`
  (SECURITY DEFINER), e cancelar o pedido apaga o espelho pelo servidor.
- No app, `dlv_` fora de teste só aparece em `src/features/delivery/regras/espelhoDoDelivery.js`
  (`ehComandaDeDelivery` e o comentário dela; até a integração de 27/12 ela morava em `deliveryPedidos.js`, que hoje
  só a reexporta), que só reconhece o espelho, e, desde a integração de 27/12, no comentário de `ponteComandas.js` que
  explica por que a ponte pula o espelho.

Nenhum caminho legítimo muda a lista de um espelho. A correção troca a conferência do ramo `dlv_` inteira pela regra
simples: para `current_user` authenticated e anon, numa linha com `left(OLD.id, 4) = 'dlv_'`,
`NEW.items IS DISTINCT FROM OLD.items` é recusado com a mesma frase e o 42501 ("A comanda do delivery não ganha item:
ela leva só o que o cliente pediu no cardápio online."). Fecha a família inteira: o uid trocado, tirado ou repetido, o
`#n` colidindo, a linha dividida, a troca de quantidade entre linhas iguais, e o que vier depois.
- A comparação é a do jsonb: a ordem das chaves não conta e o número vale pelo valor, então regravar a lista igual
  passa, também com o 25.90 que o servidor grava escrito 25.9, como o app devolve (o ponto do segundo ajuste continua).
- Saiu toda a lógica de comparação (a conferência pelo conteúdo e a leitura da cozinha), e com ela a dependência da
  forma de `cozinha_itens_da_comanda` e `cozinha_conferir_rodadas`: uma mudança futura nessas funções não reabre o B-1.
- O ramo do espelho só olha o id, o garçom, o autor e os itens: a cozinha (`status_cozinha` e as rodadas), o caixa
  (situação, observação, total) e a trava de edição continuam gravando. A guarda do SQL cobra isso.
- A frase continua "não ganha item" também para tirar item: tirar só acontece pela API, porque nenhuma tela tira linha
  de um espelho, e a frase que a tela mostra por engano (o Palm e o lançamento pelo nome) é a de acrescentar.

**O que deixa de valer** (seção 6 corrigida): tirar a linha de baixo ou quantidade do espelho pela API, a origem da
transferência pela API e regravar a lista com o uid que o app dá às linhas passavam, e agora são recusados. Nenhuma
tela faz nenhum dos três. O critério 35 e o 23 foram corrigidos.

**Menor 1, o comentário de `useComecoSemResposta.js`.** A linha 22 dizia "Usado pelo aviso do Caixa, pelo quadro do
computador e pelo celular", e o aviso do Caixa (`AvisoDeAgendados`) saiu nesta rodada. Nenhuma outra rodada mexe nesse
arquivo (`git log` desde `4e6873f8`): o motivo do resíduo 7 era falso. Agora diz "Usado pelo quadro do computador
(AbaPedidos) e pelo celular (DeliveryModulo).", e o resíduo 7 está fechado.

**Menor 2, a sonda das variações das revisões anteriores**, com a migration nova, no banco dos cenários, cada uma pelo
caixa, pela gravação direta, sobre o espelho de 3 linhas levado até pronto (as com uid, depois de o dono dar uid a
cada linha):

| Variação | Antes (segundo ajuste) | Agora | A cozinha depois |
|---|---|---|---|
| uid trocado | recusada | recusada | sem rodada nova |
| uid tirado | recusada | recusada | sem rodada nova |
| linha dividida, sem uid e com uid novo numa parte | recusada | recusada | sem rodada nova |
| quantidade trocada, [1, 2] para [2, 1], sem e com uid | recusada | recusada | sem rodada nova |
| uid repetido em todas as linhas, sem uid antes | **passava**, rodada 2 em Aguardando | recusada | sem rodada nova |
| uid repetido, com uid antes | recusada | recusada | sem rodada nova |
| uid `#1` na primeira linha, colidindo com a posição | **passava**, rodada 2 em Aguardando | recusada | sem rodada nova |
| tirar a linha de cima | recusada | recusada | sem rodada nova |
| tirar a linha de baixo | passava | recusada | sem rodada nova |
| regravar com uid em cada linha | passava | recusada | sem rodada nova |
| regravar como está | passa | passa | sem rodada nova |
| regravar com o preço como o app devolve | passa | passa | sem rodada nova |

### Critérios do terceiro ajuste
38. Nenhum login do app muda a lista de um espelho: o uid repetido (em todas as linhas sem uid, em todas com uid, e
    numa linha com o uid de outra), o uid `#1` que colide com a posição de uma linha sem uid, regravar com uid em cada
    linha, tirar a linha de cima e a de baixo, tirar quantidade e o item, e a origem da transferência; pela gravação
    direta (caixa) e pela `gravar_itens_comanda` (garçom), com 42501 e a frase; nenhuma gravação dá rodada nova à
    cozinha, e nenhuma recusa deixa rastro. Continuam recusados os casos dos critérios 22 e 34. Prova: cenário 203,
    bloco 8.
39. Continuam: a criação do espelho pelo pedido do cardápio e pelo agendado começado pelo caixa (bloco 3 e o cenário
    180), a cozinha pela coluna `status_cozinha` (blocos 3, 7 e 8) e pela função dela, voltando e avançando a rodada
    (bloco 8), regravar a lista como está, também com o preço como o app devolve (blocos 3 e 8), cancelar uma marmita
    do espelho com a senha do gerente pela `cancelar_itens_comanda` (bloco 8), cancelar o pedido tirando o espelho
    (bloco 3), e o servidor e o dono acrescentando (bloco 8). Prova: cenário 203 e cenário 180.
40. A sonda das variações das revisões anteriores: todas as mudanças recusadas, a cozinha sem rodada nova, e só
    regravar a lista igual passa. Prova: a tabela acima.
41. A guarda do SQL cobra a regra da lista inteira no ramo do espelho, entre o garçom e o ramo da comanda do salão, sem
    conferência linha a linha nem comparação pelo texto, uma recusa só, e o ramo olhando só o id, o garçom, o autor e
    os itens; pega 7 mutantes (sem a regra, só a lista que cresce, a comparação pelo texto, a conferência linha a
    linha de volta, a recusa fora do ramo do espelho, o código de recusa trocado e o gatilho que olha
    `status_cozinha`). Prova: `comandaDoDeliverySoPeloServidorSqlGuard.test.js`.
42. O comentário de `useComecoSemResposta.js` diz quem usa o hook, e o resíduo 7 está fechado. Prova: o arquivo e a
    seção Resíduos.
43. Os textos dizem o que o banco garante: o cabeçalho da migration, a seção 1, a decisão da seção 3, a seção 6 (o
    que deixa de valer e os casos novos), os critérios 23, 24, 34, 35 e 36, o título e o parágrafo do `DELIVERY.md`
    e o `PDV.md`. Prova: este spec e os arquivos citados.

### Resultado do terceiro ajuste
43 de 43 critérios em sim (os 37 de antes, com os critérios 23, 24, 34, 35 e 36 corrigidos onde o ajuste os tornou
falsos, e os 6 deste ajuste). Vistos falhando antes da correção, pelo motivo certo, com a migration do segundo ajuste: a
sonda mostrou o uid repetido e o uid `#1` passando, com a rodada 2 em Aguardando (tabela acima); o cenário 203 novo
parou em "FALHOU: 203.8 a origem da transferência de uma marmita do espelho é recusada, com o uid que o app dá às
linhas e o preço como ele devolve (terceiro ajuste)" (a origem com menos passava), e o trecho do uid, rodado à parte,
parou em "FALHOU: 203.8 nem dá o mesmo uid a todas as linhas (a cozinha somava as três num item só e fazia a rodada 2;
terceiro ajuste)"; a guarda do SQL caiu em 3 testes (a regra da lista inteira, a contagem das frases, de 7 para 6, e
a prova dos mutantes dela). Testes novos: 2 na guarda do SQL (a regra da lista inteira e a prova dos mutantes dela);
saíram 5, que cobravam a conferência que saiu (a conferência pelo conteúdo, a da cozinha, a leitura igual à das funções
da cozinha e as duas provas de mutantes delas), e a guarda foi de 20 para 17 testes. O comentário de
`useComecoSemResposta.js` não tem teste (é comentário). O cenário 203 foi de 93 para 103 conferências e passa sozinho
sobre o `montar.sh` e o `00-base.sql` (103 e nenhuma falha). `npm run lint` sem erro. `npm test`: 832 arquivos e 13846
testes, todos verdes na primeira volta. `npm run build` limpo. `npm run cenarios-banco`: 3918 passaram e nenhuma
falhou, a 20270513 aplica duas vezes sem erro, e o cenário 180 continua verde. Migration ainda não aplicada no
Supabase, e as funções `manage-user`, `provisionar-estabelecimento` e `cadastro-self-service` ainda não publicadas.

## Ajuste da revisão da integração (27/12/2026)
A revisão da integração das rodadas 330 a 336 mandou fechar o resíduo 6 e corrigir o comentário de
`ehComandaDeDelivery`. Conferido no código antes de mexer: `acharComandaAberta` e `resumirComandasAbertas`
(`ponteComandas.js`) percorriam todas as comandas abertas, e `buscarComandaAbertaPorNumero` pedia uma só
(`limit(1).maybeSingle()`) pelo nome, sem olhar as marcas. Nenhum discordado.

- **A ponte do Palm.** `acharComandaAberta` (o encaixe) pula o espelho e acha a comanda do salão com o mesmo nome; sem
  ela, o pedido abre comanda nova do salão, como com qualquer nome novo. `resumirComandasAbertas` (a sugestão e a
  assinatura dela) não lista o espelho, e o espelho que nasce ou some não muda a assinatura.
- **A busca pelo número no PDV e no celular** (`buscarComandaAbertaPorNumero`, chamada por `usePdv.js` e por
  `useMobilePage.js`, sem mudança nelas) lê as abertas com o número, sem o `limit(1)`, e devolve a primeira que não é
  espelho. Pedir uma só não servia: o espelho podia ser a única linha devolvida e esconder a comanda do salão de mesmo
  nome. A forma do retorno (`{ data, error }`) é a mesma, e o erro passa como veio. A comanda do salão aberta pelo
  login delivery, com id comum, continua sendo achada: só as três marcas juntas fazem o espelho.
- **O comentário de `ehComandaDeDelivery`** dizia que o banco recusa "o item acrescentado a uma comanda `dlv_`", que é
  a regra do primeiro ajuste. Desde o terceiro, a recusa é de qualquer mudança na lista de itens (regravar a lista
  igual passa); o comentário diz isso agora.

### Critérios do ajuste da integração
44. A sugestão de comandas e o encaixe do pedido do Palm pulam o espelho: o pedido com o nome do espelho vai para a
    comanda do salão de mesmo nome, ou abre uma nova, sem tocar no espelho; a sugestão e a assinatura não o contam; a
    comanda do salão aberta pelo login delivery continua achada. Prova: `ponteComandas.test.js`, o bloco "o espelho
    do delivery fica fora das buscas do Palm" (4 testes; os 3 do espelho vistos falhando antes: o encaixe devolvia o
    espelho, e a sugestão o listava; o do login delivery passa antes e depois).
45. A busca pelo número no PDV e no celular devolve a comanda do salão quando o espelho tem o mesmo nome, e nada quando
    só o espelho tem; o erro de leitura volta como veio. Prova: `comandas.test.js`, "buscarComandaAbertaPorNumero pula o
    espelho do delivery" (3 testes, vistos falhando antes: a leitura com `limit(1)` e `maybeSingle()` devolvia a
    resposta do banco como veio, com o espelho; o mock de teste não reduz a lista no `maybeSingle`, então a falha
    vista é a lista inteira, e no banco seria o espelho, se viesse primeiro).
46. O comentário de `ehComandaDeDelivery` diz a regra do banco de agora. Prova: leitura de
    `src/features/delivery/regras/espelhoDoDelivery.js`, para onde a função mudou na integração de 27/12 (comentário,
    sem teste).

## Resíduos
1. ~~O primeiro administrador ainda pode nascer com o login delivery~~: fechado no ajuste da revisão (critérios 27 a
   30).
2. **Espelho com garçom gravado antes da migration** só sai pelo servidor (edge case acima). Se a consulta do item
   2 da seção 7 achar algum, o dono decide se o integrador tira o garçom pelo SQL Editor.
3. ~~Sobras do aviso que saiu~~: fechado no ajuste da revisão (critério 33). `listarPedidosAgendados` continua em uso
   por `useDiasFechados`.
4. **A frase da recusa do login na tela antiga** sai com o prefixo "Erro ao salvar:" (`traduzirErro`), até
   recarregar. A tela nova recusa antes de gravar.
5. **O QR Code da mesa e o pedir a conta reconhecem o delivery só pelo autor.** `comandas_da_mesa` filtra
   `created_by IS DISTINCT FROM 'delivery'`, o app, ao lançar o pedido feito pelo QR Code, também
   (`comandasParaOPedido`, em `src/features/qrNaMesa/regras/pedidoDaMesa.js`), e `registrar_pedido_de_conta` recusa
   a comanda com esse autor; a comanda do salão de quem já tinha o login delivery não aparece ao cliente no QR Code,
   não é oferecida como a comanda da mesa para o pedido feito pelo QR Code e não aceita o pedido da conta. Em
   produção, em 26/12/2026, nenhum usuário tinha esse login, e ele passa a ser reservado, então o caso só nasce de um
   login criado antes da migration. Fechar é olhar o id `dlv_` nessas três regras, que são de outras rodadas.
6. **O Palm e a busca pelo número ainda acham o espelho pelo nome.** A sugestão de comandas e o encaixe do pedido do
   Palm (`src/features/ponte/regras/ponteComandas.js`, sobre todas as comandas) e a busca da comanda pelo número no
   PDV e no celular (`buscarComandaAbertaPorNumero`) não separam o espelho. Desde o ajuste, o banco recusa o item a
   mais: o PDV e o celular mostram o erro, e a ponte segura o pedido do Palm e tenta de novo a cada volta, sem
   perder o pedido, até alguém resolver. Fechar é separar o espelho nessas buscas (`ehComandaDeDelivery`), na ponte,
   no PDV e no celular, que não são deste território. **Resolvido na integração de 27/12** (seção "Ajuste da revisão
   da integração", critérios 44 e 45).
7. ~~Um comentário velho do aviso que saiu~~: fechado no terceiro ajuste (critério 42). O motivo de deixar para a
   integração era falso: nenhuma outra rodada mexe em `src/features/delivery/hooks/useComecoSemResposta.js` (`git log`
   desde `4e6873f8`), e o comentário agora diz "Usado pelo quadro do computador (AbaPedidos) e pelo celular
   (DeliveryModulo).".

## Ajuste da revisão da integração, documentos (27/12/2026)
Pontos da revisão final da integração das rodadas 330 a 336 que tocam esta rodada, conferidos no código antes de mexer.
Só documentos e comentários: nenhuma linha de SQL executável da `20270513` mudou (`git diff` só com linhas de comentário
no cabeçalho). Os trechos das frases do combo e os resíduos 4, 6 e 7 são do ajuste do código, em paralelo, e não foram
tocados.

- **A volta termina com o aceite do vigia** (ponto 3). A seção 7, item 5, e o cabeçalho da migration (PARA VOLTAR
  ATRÁS) terminam com `SELECT public.vigia_aceitar('volta_20270513');`, senão o vigia avisa a volta como mudança feita
  por fora. A regra vale para toda volta feita à mão e está no `supabase/ops/README.md`, na seção do vigia.
- **O `schema.sql`** (ponto 1) ganhou as notas dos dois gatilhos: `pending_delivery_so_pelo_servidor` (`BEFORE INSERT
  OR UPDATE`, `comanda_do_delivery_so_pelo_servidor()`, decide pelo `current_user`), ao lado das notas da tabela
  `pending` e da cozinha, e `users_login_delivery_reservado` (`BEFORE INSERT OR UPDATE OF username`,
  `login_delivery_reservado()`), ao lado da tabela `users`, mais a linha do índice de funções.
- **O texto do login `delivery` de antes** (ponto 7). O `DELIVERY.md` dizia que quem já tinha o login "pode trocar
  para outro login, mas não volta para ele". Pelo app isso não acontece: a tela de usuários não manda o login na
  edição (`UsuariosTab.jsx`, "O login não muda depois de criado. Para outro login, crie outro usuário.", rodada 297).
  Agora diz: continua entrando e é editado normalmente; pelo app o login não muda; o banco recusa qualquer troca de
  login para `delivery`; para outro login, cria-se outro usuário. O critério 14 fala do banco pela API e continua
  verdadeiro, com a ressalva do app.
- **O título no `PDV.md`** (ponto 7) dizia que "a comanda do pedido do cardápio online só muda pelo servidor". O
  gatilho não segura tudo: a situação, a observação, o preparo e a trava de edição continuam mudando pelo app (a
  cozinha avança o espelho). Agora: "Só o servidor cria o espelho do pedido do cardápio online e muda a lista de itens
  dele", com essa ressalva entre parênteses, como o título do `DELIVERY.md`.

### Critérios do ajuste da revisão da integração
44. **A volta da 20270513 termina com o aceite do vigia, no spec e no cabeçalho.** Prova: seção 7, item 5, e o
    cabeçalho da migration; `comandaDoDeliverySoPeloServidorSqlGuard.test.js` e `vigiaDoBancoSqlGuard.test.js`
    continuam verdes (o aceite da própria migration continua no fim do SQL). Visto antes: `volta_20270513` não existia
    (conferências em "NAO").
45. **Os textos do login `delivery` e do título do espelho dizem o que vale.** Prova: `DELIVERY.md` (o parágrafo do
    login reservado, sem "pode trocar para outro login") e `PDV.md` (o título novo, com a ressalva); `UsuariosTab.jsx`
    (o login fixo na edição) e o gatilho da 20270513 (as colunas que ele compara). Visto antes: as duas conferências de
    texto em "NAO".
46. **O `schema.sql` cita os dois gatilhos da 20270513.** Prova: as notas de `pending_delivery_so_pelo_servidor` e de
    `users_login_delivery_reservado`, e a linha do índice de funções. Visto antes: as duas conferências em "NAO".
