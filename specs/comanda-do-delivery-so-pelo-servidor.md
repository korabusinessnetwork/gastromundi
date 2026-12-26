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
  - no UPDATE de uma comanda do salão, dar a ela o id `dlv_`.
- Um gatilho novo em `users` (`users_login_delivery_reservado`, função `login_delivery_reservado`) recusa, para
  quem grava pelo app, criar o cadastro com o login delivery ou trocar o login de alguém para ele, sem diferença
  de maiúscula e sem contar espaço nenhum.
- A função `manage-user` recusa criar a conta de acesso com o login delivery, pela regra de
  `supabase/functions/_shared/loginReservado.ts`.
- A tela de usuários recusa o login delivery no cadastro novo antes de gravar, com a mesma frase do banco e da
  função: "O usuário delivery é reservado para os pedidos do delivery. Escolha outro nome de usuário."

**TD094, o aviso só dos agendados sai.** `src/app/AvisoDeAgendados.jsx` era para quem começa o pedido agendado
e não lê os pedidos do Delivery. Com a regra única do delivery (rodada 291) esse cargo não existe: quem começa
(`CARGOS_QUE_COMECAM`) é quem lê (`CARGOS_DOS_PEDIDOS`), e ouve a hora de começar pela central. Saem o
componente, o ramo `soOsAgendados` do provedor e os testes que montavam o aviso direto. Ficam a faixa
(`FaixaDosAgendados.jsx`) e o CSS dela, que passa a se chamar `FaixaDosAgendados.css`, só com a faixa e o
desconto de cada tela.

## 2. Fora de escopo
- O primeiro administrador de um estabelecimento novo, criado pelo Console e pelo cadastro pelo site
  (`provisionar-estabelecimento`, `cadastro-self-service`, `_shared/validacaoProvisionamento.ts`), com
  service_role: o gatilho de `users` não vale para o servidor, e essas funções não são deste território
  (resíduo 1).
- O modo `soAgendados` de `useListaPedidosDelivery`, `linkDaConfirmacaoDoAgendado` e os comentários que citam o
  aviso em `src/features/delivery/` (resíduo 3).
- Aplicar a migration no Supabase, publicar a função `manage-user`, notas de atualização, backlog e histórico do
  loop: ficam com o dono e com a integração.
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
  - **O autor `delivery` sozinho não é recusado.** Quem já tem esse login abre comanda do salão, com e sem
    garçom, e ela grava `created_by = 'delivery'`. O que faz o espelho é o id `dlv_`, que o app nunca gera.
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
    três: a função de borda não pode importar do `src`, e o `src` não importa da função.
  - **O CSS mudou de nome** (`git mv`) porque ninguém mais o importava além da faixa; as regras do cartão e dos
    recados, só do aviso que saiu, saíram junto.

## 4. Arquivos afetados
- `supabase/migrations/20270513_comanda_do_delivery_so_pelo_servidor.sql` (nova): as duas funções de gatilho,
  os dois gatilhos e a contagem, só de aviso, do que já está gravado.
- `scripts/cenarios-banco/203-comanda-do-delivery-so-pelo-servidor.sql` (novo) e
  `scripts/cenarios-banco/rodar.sh` (a migration na lista de reaplicação, no trecho desta rodada).
- `scripts/cenarios-banco/180-agendar-pedido-do-delivery.sql`: duas conferências que plantavam uma comanda
  `dlv_` com o login do caixa e da loja B passam a esperar a recusa, e a comanda plantada vai pelo dono do
  banco, para o resto do bloco continuar provando que o id é sorteado na hora de começar.
- `supabase/functions/_shared/loginReservado.ts` (novo, só da `manage-user`) e
  `supabase/functions/manage-user/index.ts`.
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
11. A comanda do salão continua: com garçom, sem garçom, com o autor delivery de quem já tem esse login, trocando o
    garçom e o autor, pelo reenvio da fila sem internet (sem duplicar), e com id que só lembra o do delivery
    (`DLV_...`, `mesa_dlv_...`). Prova: cenário 203, bloco 4.
12. O administrador não cria funcionário com o login delivery nem troca o login de alguém para ele, sem diferença
    de maiúscula e de espaço (`Delivery`, ` delivery`, `delivery `, `DELIVERY`, `de livery`, com tabulação),
    também com o login exato livre na chave única. Prova: cenário 203, bloco 5 (23514, "O usuário delivery é
    reservado para os pedidos do delivery. Escolha outro nome de usuário.").
13. O usuário normal é criado e renomeado; só o login delivery é recusado. Prova: cenário 203, bloco 5.
14. Quem já tem o login delivery continua entrando (o token sai com o cargo e a loja), é editado (nome, cargo,
    ativo, regravar o mesmo login) e troca para outro login, mas não volta. Prova: cenário 203, bloco 5, e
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
  Supabase Auth, não pelo nome de usuário), abre comanda do salão normalmente e é editado. A migration não falha
  por ele e avisa quantos há, sem nome nem loja.
- **App aberto de antes desta rodada**: nunca grava comanda com id `dlv_`, nunca manda garçom, autor ou id ao
  atualizar uma comanda (`COLUNAS_ESCRITA_PENDING`), e o login não muda depois de criado. Ao cadastrar alguém
  com o login delivery, a tela antiga recebe a recusa do banco como "Erro ao salvar: O usuário delivery é
  reservado...", e nada é gravado.
- **Pedido do Palm com id `dlv_`**: o pedido do Palm usa o id que o aparelho manda; com `dlv_` ele é recusado e a
  ponte segura o pedido. O app Android nunca gera esse prefixo.
- **Transferir itens de um espelho para uma comanda nova**: a comanda nova nasce com `crypto.randomUUID` e o
  garçom de quem transferiu, e passa.
- **Unicode**: um login com espaço que não é ASCII é comparado sem ele no app e na função (`\s`); no banco,
  `[[:space:]]` depende da localidade. O formato do login da tela e da função já recusa qualquer espaço.

## 7. Ordem segura de publicação
1. Em qualquer ordem entre o app, a migration e a função: o app de antes nunca grava o que o gatilho recusa, e o
   app novo funciona com e sem a migration (a recusa do login está na tela).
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
4. A função `manage-user` só com o ok do dono (`supabase functions deploy manage-user --no-verify-jwt`).
5. Para voltar atrás: `DROP TRIGGER pending_delivery_so_pelo_servidor ON public.pending;`,
   `DROP TRIGGER users_login_delivery_reservado ON public.users;` e o `DROP FUNCTION` das duas funções.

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

## Resíduos
1. **O primeiro administrador ainda pode nascer com o login delivery**, pelo Console e pelo cadastro pelo site
   (service_role, fora do gatilho). Fechar é pôr a regra de `_shared/loginReservado.ts` em
   `validacaoProvisionamento.ts` e na `cadastro-self-service`, que não são deste território.
2. **Espelho com garçom gravado antes da migration** só sai pelo servidor (edge case acima). Se a consulta do item
   7 achar algum, o dono decide se o integrador tira o garçom pelo SQL Editor.
3. **Sobras do aviso que saiu, fora do território desta rodada:** o modo `soAgendados` de
   `useListaPedidosDelivery` e `listarPedidosAgendados` para esse modo, `linkDaConfirmacaoDoAgendado`, e os
   comentários que citam o aviso só dos agendados em `useHoraDosAgendados.js`, `confirmacaoNoWhatsapp.js`,
   `deliveryPedidos.js` e `usePedidosDelivery.js`. `listarPedidosAgendados` continua em uso por `useDiasFechados`.
   O comentário de `ehComandaDeDelivery` (`deliveryPedidos.js`) ainda diz que o banco não confere as três marcas.
4. **A frase da recusa do login na tela antiga** sai com o prefixo "Erro ao salvar:" (`traduzirErro`), até
   recarregar. A tela nova recusa antes de gravar.
