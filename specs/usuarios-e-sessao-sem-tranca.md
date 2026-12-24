# Rodada 290: usuários e sessão, o administrador não se tranca, o login com ponto ou hífen se edita e a permissão não some no F5

## 1. Escopo
Oito defeitos confirmados pelo QA de 24/12/2026 (espelho local de produção, main 27e7b794), na frente
de usuários, sessão e login. Nenhum muda o banco: esta rodada não tem migration nem mexe em função de
servidor.

- **g1 (alta), o administrador nunca perde Configurações.** O único administrador desmarcava
  "Configurações" no quadro "Acesso deste funcionário" do próprio cadastro, salvava sem aviso e perdia a
  tela de Usuários; só uma correção no banco devolvia. Agora a permissão `configuracoes` é fixa no cargo
  administrador: `mesclarPermissoes` ignora o ajuste que a desliga quando o cargo é admin (a mesma regra
  da coluna travada da matriz por cargo), e no quadro "Acesso deste funcionário" o botão Configurações
  fica ligado e travado para quem tem cargo admin, com a frase "O administrador sempre acessa
  Configurações, porque é por lá que ele cuida da equipe." Quem já tem `{"configuracoes": false}` gravado
  com cargo admin volta a entrar em Configurações sem mexer no banco, e ao salvar o cadastro o ajuste
  volta a seguir o cargo.
- **g15 (média), o login com ponto ou hífen se edita.** O formato do login (`[a-z0-9_]`) era cobrado
  também na edição, e o primeiro administrador nasce pelo Console ou pelo site com `[a-z0-9._-]`: o
  cadastro dele não salvava nome, cargo, senha nem acessos. Agora o formato é conferido só no cadastro
  novo, e aceita `[a-z0-9._-]`, o mesmo do Console, do cadastro pelo site e da função `manage-user`.
- **g16 (média), o login não muda depois de criado (decisão desta sessão).** Trocar o login na edição
  mudava só `users.username`; o e-mail do Auth seguia o antigo, e o login novo, mostrado na lista, não
  entrava. Na edição o campo "Usuário (login)" fica só de leitura, com a frase "O login não muda depois de
  criado. Para outro login, crie outro usuário.", e `username` sai do PATCH da edição.
- **g17 (média), recarregar não apaga a permissão dada pela matriz.** No F5 a sessão era montada com as
  permissões do padrão do cargo (roles.js) e a matriz "Permissões por cargo" só chegava com a carga; a
  rota redirecionava nesse intervalo (o caixa com Cadastro de produtos voltava de `/app/delivery` para
  `/app/pdv`). Agora a sessão lê a matriz junto com o cadastro, e a rota protegida espera a carga antes
  de redirecionar por falta de permissão (seção 3, decisão g17).
- **g21 (baixa), quem perde o cargo de administrador deixa de ver as telas de administrador sem
  recarregar.** Na renovação do token, e quando uma gravação volta recusada por permissão (no banco ou na
  função `manage-user`), a sessão relê o próprio cadastro (cargo, permissões com a matriz, ativo) e
  recalcula quem está logado.
- **g22, só a parte do login (baixa).** O botão "Mostrar senha" passa a ter área de toque de 44 x 44 px
  (docs/02_DESIGN_SYSTEM/ESPACAMENTOS.md).
- **g27 (baixa).** Os rótulos Usuário e Senha da tela de login ficam ligados aos campos (`htmlFor` e
  `id`), para o leitor de tela e para `getByLabel`.
- **g28 (baixa).** O login e a saída da conta da plataforma, que não tem estabelecimento, deixam de
  mandar linha para o histórico de operadores (`operator_logs`), que o banco recusava com 403.

## 2. Fora de escopo
- As chaves 123/ABC da mesa no celular (a outra metade do g22): rodada 293.
- Mudar o login de verdade (o e-mail do Auth). Pede uma ação nova na função `manage-user` e publicar
  função de servidor; a decisão desta sessão foi travar o campo.
- Fechar também a leitura da lista de usuários pelo token antigo (a regra `users_select_admin` confere só
  o cargo do token). É migration, e o QA classificou como baixa: a leitura traz só o que a pessoa já via
  como administradora e dura até o token vencer. Fica como resíduo.
- Uma trilha de auditoria da plataforma (ADR-008:224). Se a entrada e a saída da plataforma devem ficar
  registradas, é uma trilha própria, gravada pelo servidor. Fica como resíduo.
- A Gestão (`src/features/admin/desktop/apoio.jsx`) e o menu: leem `currentUser.permissions`, que agora
  vem certo; nenhum arquivo deles mudou.
- `supabase/**`, `src/types/database.ts` e os arquivos das rodadas 291 a 296 em paralelo.

## 3. Origem e decisões que este item honra
- Rodada 290. Defeitos g1, g15, g16, g17, g21, g22 (parte do login), g27 e g28 do QA de 24/12/2026
  (`/tmp/claude-0/s/870365890291/scratchpad/qa/frentes/usuarios.md`). Cada causa foi conferida no código
  antes da mudança: `UsuariosTab.jsx:72` (o formato na edição), `:109` (username no PATCH), `:206-210` e
  `:480` (o ajuste de Configurações aberto para o administrador), `SessaoProvider.jsx:501` (a sessão com o
  padrão do cargo), `:431-455` (a renovação que só conferia o estabelecimento), `:689` e `:707` (o
  histórico da plataforma), `PrivateRoute.jsx:54-64` (o redirecionamento sem esperar a carga),
  `LoginPage.jsx:236` e `:245` (os rótulos soltos) e `LoginPage.css:129-143` (o olho de 26 px).
- O formato do login: `normalizarUsername` do Console (`src/features/console/regras/cadastro.js:17-24`)
  e do servidor (`supabase/functions/_shared/validacaoProvisionamento.ts:64-70`), e o `create` da
  `manage-user` (`supabase/functions/manage-user/index.ts:107-112`), que aceita o login quando
  `normalizarUsername(login) === login.trim().toLowerCase()`. Nenhuma função de servidor mudou.
- ADR-009: o e-mail do Auth é `${username}@${slug}.local`, e o login é o username. Por isso o login não
  muda sem mudar o Auth (g16).
- ADR-008:43 e :149: a plataforma tem `tenant_id` nulo, e `operator_logs` é telemetria por
  estabelecimento. A recusa do banco é a prevista; quem estava errado era o app, que mandava a linha (g28).
- CLAUDE.md: intuitividade (o campo que não muda diz por quê, a espera diz o que está acontecendo),
  prevenção de erro (o administrador não consegue se trancar), sem travessão nem emoji em texto de tela,
  regras puras com teste, a tela não fala com o Supabase, organização por domínio.

### Decisões tomadas aqui
- **g1, a regra mora em `roles.js`.** `PERMISSOES_FIXAS_DO_CARGO = { admin: ["configuracoes"] }`,
  `permissaoFixaDoCargo(role, key)` e `ajusteSemPermissaoFixa(role, override)`. `mesclarPermissoes`
  ganhou o terceiro parâmetro, o cargo; todos os chamadores passam o cargo (sessão, carga, tela de
  Usuários e `montarMapaCargos`). A permissão fixa vale até contra uma linha do administrador na matriz
  do estabelecimento, que a tela nunca grava mas o banco aceitaria.
- **g1, a tela grava o ajuste sem a chave fixa.** O quadro "Acesso deste funcionário" mostra e grava
  `ajusteSemPermissaoFixa(cargo, ajuste)`: o administrador com `{configuracoes: false}` aparece "Segue o
  cargo Administrador" e, ao salvar, grava `permissions: null`. Trocar o cargo no formulário não apaga o
  ajuste guardado no formulário: voltar para Gerente antes de salvar devolve a exceção do gerente.
- **g1, travar em vez de confirmar.** A sugestão do QA admitia pedir confirmação quando há outro
  administrador. Como a regra agora vale para qualquer administrador (e não só para o próprio cadastro),
  o botão fica travado sempre: desligar Configurações de um administrador não teria efeito nenhum.
- **g15, o formato em `src/features/sessao/regras/loginDoFuncionario.js`.** `loginNoFormato` com
  `/^[a-z0-9._-]+$/`, a frase de erro e a ajuda do campo. O teste compara com `normalizarUsername` do
  Console, entrada por entrada. Login repetido continua recusado no cadastro novo.
- **g16, campo só de leitura.** Na edição o login é um `<input readOnly>` com `aria-describedby` na
  frase, e o rótulo perde o asterisco de obrigatório ("Usuário (login)"). O PATCH da edição leva só
  `name`, `role` e `permissions`. Desde o ajuste 1 da revisão, o `updateUser` da sessão também não aceita
  `username` (`COLUNAS_EDICAO_USERS`), para nenhuma tela futura voltar a mandar o campo; o `addUser`
  continua com ele.
- **g17, o desenho escolhido (registrado aqui, como pedido): as duas metades juntas.**
  1. **A sessão é aberta com a matriz.** `buscarDadosUsuario` (login, F5, aba nova e a releitura do g21)
     lê a matriz do estabelecimento em paralelo com o cadastro e monta as permissões com
     `montarMapaCargos` (que saiu de `CoordenacaoDaCarga` para `roles.js`). As permissões da sessão nunca
     mais são as do padrão do cargo por cima da matriz: nem perdem o que a matriz dá (o defeito), nem
     ganham o que ela tira (o caixa via, por um instante, a tela que a matriz tinha tirado, até a carga
     chegar). Erro ao ler a matriz cai no padrão do cargo no login e no F5, a mesma escolha da carga; na
     releitura do g21, não (ajuste 1 da revisão, abaixo).
  2. **A rota espera a carga antes de redirecionar por falta de permissão.** Com `loading` (a carga do
     estabelecimento) em andamento e a permissão faltando, `PrivateRoute` mostra "Conferindo o seu
     acesso…" (`role="status"`), sem desenhar a tela e sem mandar para outra. Quando a carga termina, a
     decisão de sempre: a tela, ou a primeira tela que a pessoa abre. Cobre a permissão que FALTA nas
     guardadas na aba de antes de o administrador mudar a matriz (a sessão é relida na abertura). A que
     SOBRA não é coberta: no F5 com a sessão guardada na aba, a tela que a matriz tirou aparece até a
     leitura do cadastro voltar (ajuste 1 da revisão, registrado em "Resíduos").
  - **Por que não só uma.** Medido no teste de integração (`AppContext.usuariosESessao.test.jsx`):
    sem a espera da rota, 2 dos 5 casos do g17 caem (a permissão dada depois do login some no F5); sem a
    matriz na sessão, os 5 caem, porque a carga desliga o `loading` na mesma pintura em que entrega a
    lista de usuários, e a sessão só era refinada pela lista num efeito seguinte: a rota redirecionava
    nesse meio. A outra opção sugerida, manter as permissões guardadas na aba até a matriz chegar, foi
    descartada: a aba nova não tem permissão guardada, e a guardada pode ser de antes de a matriz mudar,
    o que mostraria a tela que o banco recusaria.
  - **Por que a espera só vale para a falta.** Com a permissão em mãos, a tela abre mesmo com a carga em
    andamento, como antes. Esperar sempre desmontaria a tela no meio do uso quando a carga é refeita sem
    recarregar a página (o "Buscar de novo" da ponte local, em Configurações).
- **g21, a releitura.** `conferirMeuCadastro` (no lugar de `conferirCadastroDesativado`) relê o cadastro
  com a matriz, fora do aviso do supabase-js (`setTimeout 0`), e: com o cadastro igual ao da tela (o
  normal a cada renovação), não troca nada; com o cadastro mudado, atualiza quem está logado, a linha dele na lista de usuários (senão o efeito `[users]` traria o cargo antigo de volta na
  próxima mudança da lista) e a sessão guardada da aba; com o cadastro confirmado inativo, leva ao login,
  como já era; com a leitura falhando, não muda nada. A resposta de quem já saiu é descartada.
  - **Quando relê.** Em todo `TOKEN_REFRESHED` da mesma conta (antes, só quando o token voltava sem
    estabelecimento, o que continua), e quando uma gravação volta recusada por permissão:
    `recusadaPorPermissao` (`src/features/sessao/regras/recusaDePermissao.js`) reconhece o 42501 e as
    mensagens "permission denied" e "policy" do banco, as gravações sem linha (`no_rows_updated` e
    `no_rows_deleted`) e o 401/403 da `manage-user`. No banco: `addUser`, `updateUser`, `removeUser` e
    `salvarPermissoesCargo`. Na `manage-user`: `adminAuth` passa a devolver o `status` junto do erro, e a
    tela de Usuários pede `conferirMeuCadastro()` à sessão (criar a conta, trocar a senha e excluir).
- **g28.** `vaiParaOHistorico({ role, estabelecimento })` (`src/features/auditoria/regras/`): só quem não
  é da plataforma e tem estabelecimento na sessão vai para o histórico. O login e a saída usam a regra; as
  outras 44 chamadas de `logAction` são de telas de estabelecimento, onde a plataforma não entra.
- **g22.** `.login-page__olho` com `min-width` e `min-height` de 44px, `right: 4px` e o ícone no centro; o
  campo de senha reserva 52px à direita (44 do botão e 4 de folga de cada lado). O ícone continua com 18px.

## 4. Arquivos afetados
- `src/constants/roles.js`: `permissaoFixaDoCargo`, `ajusteSemPermissaoFixa`, o cargo em
  `mesclarPermissoes` e `montarMapaCargos` (vindo da carga). Teste: `roles.test.js`.
- `src/context/SessaoProvider.jsx`: a matriz em `buscarDadosUsuario`, `conferirMeuCadastro` e
  `aplicarMeuCadastro`, a releitura na renovação e na gravação recusada, o histórico só com
  estabelecimento, o cargo nas mesclas e `conferirMeuCadastro` no valor da sessão. Teste novo:
  `src/context/AppContext.usuariosESessao.test.jsx`.
- `src/app/CoordenacaoDaCarga.jsx`: só a carga da matriz (usa `montarMapaCargos` de `roles.js` e passa o
  cargo na mescla dos usuários).
- `src/routes/PrivateRoute.jsx` e `src/features/sessao/componentes/ConferindoAcesso.jsx` (e `.css`): a
  espera da rota. Teste: `PrivateRoute.test.jsx`.
- `src/features/configuracoes/desktop/UsuariosTab.jsx` e `.css`: o acesso fixo do administrador, o
  formato do login só no cadastro novo, o login só de leitura na edição, sem `username` no PATCH, e a
  releitura na recusa da `manage-user`. Teste: `UsuariosTab.test.jsx`.
- `src/features/sessao/regras/loginDoFuncionario.js` e `recusaDePermissao.js` (novos, com teste), e
  `meuCadastroRelido.js` (novo no ajuste 1 da revisão, com teste).
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md` (o trecho do administrador) e `PONTE.md` (a linha dos registros de
  operador), no ajuste 1 da revisão.
- `src/features/sessao/dados/adminAuth.js`: o `status` junto do erro da `manage-user`. Teste:
  `adminAuth.test.js`.
- `src/features/auditoria/regras/historicoDoOperador.js` (novo, com teste).
- `src/pages/LoginPage.jsx` e `LoginPage.css`: rótulos ligados e olho de 44 px. Teste: `LoginPage.test.jsx`.
- `src/features/manuais/conteudo/equipe.js`: o formato do login, o login que não muda e o acesso fixo do
  administrador. `configuracoes.js` já dizia o certo (a tela de Feedbacks abre com Configurações).
- `src/context/AppContext.trocaDeLogin.test.jsx` (teste existente da rodada 235, só o auxiliar
  `sairComACargaACaminho`): o login agora lê a matriz, então a leitura de `role_permissions` do próprio
  login passa e só a da carga fica presa, como o teste sempre quis. O teste continua conferindo que todas
  as leituras da carga estão presas antes da saída.

## 5. Critérios de aceite
1. **O ajuste por pessoa não tira Configurações do administrador.** Prova: `roles.test.js`, "o ajuste por
   pessoa que tira Configurações do administrador não vale" (antes: `expected false to be true`), e "nem a
   linha do administrador na matriz do estabelecimento tira Configurações".
2. **Para os outros cargos, o ajuste continua valendo.** Prova: `roles.test.js`, "para os outros cargos, o
   ajuste por pessoa continua tirando Configurações", e `UsuariosTab.test.jsx`, "para os outros cargos,
   Configurações continua sendo uma exceção possível" (grava `{configuracoes: true}`).
3. **No cadastro de um administrador, o botão Configurações fica ligado, travado e explicado.** Prova:
   `UsuariosTab.test.jsx`, "no próprio cadastro, Configurações fica ligada e travada, com o motivo" (o
   botão desabilitado, `aria-pressed="true"`, descrição acessível com a frase; o clique não muda nada e o
   salvar grava `permissions: null`) e "promover alguém a administrador trava Configurações também no
   cadastro dele".
4. **Quem tem `configuracoes:false` gravado com cargo admin volta a entrar sem mexer no banco, e o
   cadastro volta a seguir o cargo ao salvar.** Prova: `roles.test.js` (a mescla) e `UsuariosTab.test.jsx`,
   "quem tem Configurações desligada gravada com cargo de administrador volta a seguir o cargo ao salvar".
5. **O cadastro com hífen ou ponto no login salva nome, cargo e senha.** Prova: `UsuariosTab.test.jsx`,
   "editar o nome e o cargo de quem tem hífen no login grava, sem mexer no login" e "o administrador com
   ponto no login troca a própria senha e os acessos" (antes: nenhuma gravação, a tela recusava).
6. **O cadastro novo aceita o formato do Console e recusa o que o servidor recusaria.** Prova:
   `loginDoFuncionario.test.js` (inclusive "aceita exatamente o que o Console deixa como está ao
   normalizar") e `UsuariosTab.test.jsx`, "o cadastro novo aceita ponto e hífen, como o Console e o
   cadastro pelo site", "o cadastro novo continua recusando espaço" e "acento, que o servidor
   recusaria", e "o cadastro novo continua recusando o login que já existe".
7. **Na edição o login é só de leitura, com a frase, e não vai no PATCH.** Prova: `UsuariosTab.test.jsx`,
   "na edição, o login fica só de leitura e a tela diz por quê" (o campo `readonly`, a descrição
   acessível, digitar não muda o valor, o PATCH sem `username`).
8. **O F5 na tela liberada pela matriz continua nela.** Prova: `AppContext.usuariosESessao.test.jsx`, "o
   F5 na tela liberada pela matriz continua nela" e "digitar o endereço numa aba nova, sem a sessão
   guardada na aba, também abre" (antes: `expected '/palm' to be '/app/relatorio'`).
9. **A permissão dada pela matriz depois do login aparece no F5 sem passar por outra tela.** Prova: o
   mesmo arquivo, "a permissão que a matriz deu depois do login aparece no F5, sem mandar para outra tela
   antes".
10. **A tela que a matriz tirou não aparece nem por um instante ao abrir numa aba nova.** Prova: o mesmo
    arquivo, "a tela que a matriz tirou não aparece nem por um instante ao abrir" (antes:
    `['Cozinha', 'Cozinha', 'Palm']`). No F5 com a sessão guardada na aba ela aparece por uma ida ao
    banco (ajuste 1 da revisão, em "Resíduos").
11. **Com a carga em andamento, a rota espera em vez de redirecionar; com a permissão em mãos, abre.**
    Prova: `PrivateRoute.test.jsx`, os quatro casos da rodada 290, e o caso "enquanto a carga não
    termina, a rota espera em vez de mandar para outra tela" do teste de integração.
12. **Na renovação do token, o administrador rebaixado deixa de ver Configurações sem recarregar.** Prova:
    `AppContext.usuariosESessao.test.jsx`, "na renovação do token, a sessão relê o cadastro e tira as
    telas de administrador" (o cargo, a permissão, a linha da lista e a rota).
13. **A gravação recusada por permissão relê o cadastro na hora.** Prova: o mesmo arquivo, "a gravação
    recusada por permissão relê o cadastro na hora, sem esperar a renovação" (a matriz, 42501) e "a
    edição de usuário que volta sem linha nenhuma também relê o cadastro"; `UsuariosTab.test.jsx`, "a
    exclusão recusada com 403 pede a releitura", "a troca de senha recusada com 403 pede a releitura" e
    "a falha que não é de permissão (servidor fora) não pede releitura"; `recusaDePermissao.test.js`; e
    `adminAuth.test.js`, "a recusa do servidor leva o status junto do motivo, nas três ações".
14. **A renovação continua sem derrubar ninguém, e o cadastro desligado continua levando ao login.**
    Prova: o mesmo arquivo, "a renovação sem mudança nenhuma não mexe em quem está logado nem na tela",
    "a renovação sem mudança não troca quem está logado nem a lista, e nada redesenha à toa", "na
    renovação, o cadastro desligado em outro aparelho leva ao login" e "a releitura que chega depois de a
    pessoa sair não religa a sessão"; e os testes da rodada 235 que já cobriam a renovação e a troca de
    login (`AppContext.trocaDeLogin.test.jsx`, os 59 passando).
15. **A conta da plataforma não manda linha para o histórico; os outros cargos continuam mandando.** Prova:
    o mesmo arquivo, "entrar e sair com a conta da plataforma não manda nada para o histórico" (antes: duas
    linhas de `operator_logs` da plataforma) e "quem trabalha no estabelecimento continua indo para o
    histórico ao entrar e sair"; e `historicoDoOperador.test.js`.
16. **Os rótulos Usuário e Senha nomeiam os campos.** Prova: `LoginPage.test.jsx`, "os rótulos Usuário e
    Senha dão nome aos campos" e "o botão Mostrar senha continua fora do rótulo, com nome próprio".
17. **O olho tem pelo menos 44 x 44 px, e o campo reserva o espaço dele.** Prova: `LoginPage.test.jsx`, "o
    botão do olho tem pelo menos 44 x 44 px" (lê a regra do CSS).
18. **Lint, suíte inteira e build passam; os guardas de travessão, emoji e dos manuais passam.** Prova: a
    seção "Resultado do build".

## 6. Edge cases
- **Sem internet no F5.** A leitura do cadastro falha, a sessão fica com as permissões guardadas na aba e
  a carga abre pela cópia do aparelho. A rota que a pessoa não tem pela permissão guardada mostra
  "Conferindo o seu acesso…" só até a carga ver a rede caída (ela termina ali, pela cópia) e então
  redireciona, como antes. A Frente de Caixa e o Palm já esperavam a carga com a tela de "Conectando".
- **A matriz não pôde ser lida, mas o cadastro sim, no login ou no F5.** As permissões saem do padrão do
  cargo, a mesma escolha da carga do estabelecimento desde a 20260828, e a carga, que lê a matriz de novo,
  refaz a lista. Antes da rodada o login e o F5 eram sempre assim; não piora nada.
- **A matriz não pôde ser lida, mas o cadastro sim, na releitura** (renovação do token ou gravação
  recusada). O padrão do cargo não vale aqui (ajuste 1 da revisão): a base é a matriz já carregada pelo
  app, com o ajuste por pessoa relido por cima; sem matriz carregada e com o mesmo cargo, as permissões da
  tela ficam como estão; sem matriz carregada e com o cargo mudado, vale o padrão do cargo novo.
- **A carga refeita sem recarregar a página** (o "Buscar de novo" da ponte local): a tela que a pessoa
  pode abrir não é desmontada; a espera só vale para a falta de permissão.
- **Releitura no meio de uma edição em Usuários.** O cargo novo chega à sessão, a tela deixa de ser de
  administrador e, sem a permissão Configurações, a rota manda para a primeira tela que a pessoa abre.
- **A releitura acha o cadastro desligado.** A sessão sai, como a releitura antiga fazia com o token sem
  estabelecimento.
- **A releitura falha (rede).** Nada muda; a próxima renovação ou recusa tenta de novo.
- **Duas releituras ao mesmo tempo** (renovação e recusa juntas). Cada uma aplica o cadastro que leu; as
  duas leem a mesma linha.
- **Releitura de quem já saiu.** Descartada pelo número da sessão (`acompanharSessao`).
- **Promover alguém a administrador com uma exceção de Configurações gravada.** A chave sai ao salvar; os
  outros ajustes ficam.
- **Trocar o cargo no formulário e voltar.** O ajuste guardado no formulário não se perde enquanto não se
  toca num acesso com o cargo de administrador escolhido.
- **Login repetido no cadastro novo.** Recusado na tela, como antes.
- **Plataforma sem Console próprio** (`consoleAtivo` desligado). Entra e sai do Console sem histórico; a
  conta do estabelecimento com token sem estabelecimento também não manda linha, porque o banco a recusaria.

## 7. Ordem segura de publicação
Só app, sem migration e sem função de servidor: publicar o app. A `manage-user` já devolvia 401/403 e
aceitava `[a-z0-9._-]` no `create`; o app novo funciona com o servidor de hoje e o banco de hoje.

## Ajuste 1 da revisão
A revisão independente pediu um ponto obrigatório e três menores. Cada um foi conferido no código antes da
mudança.

### Obrigatório: a releitura com a matriz fora do ar trocava as permissões pelo padrão do cargo
- **Confirmado.** `lerMatrizDosCargos` devolvia `[]` no erro, `buscarDadosUsuario` montava as permissões
  pelo padrão do `roles.js` e `aplicarMeuCadastro` via diferença: trocava quem está logado, a linha da
  lista e a sessão guardada da aba. Reproduzido no teste: o garçom em `/app/relatorio` (liberado pela
  matriz), a leitura de `role_permissions` com tempo esgotado e a renovação do token: `relatorio` virou
  `false`. Antes da rodada, a renovação nunca mexia nas permissões.
- **Correção.** `lerMatrizDosCargos` devolve `null` no erro, e `buscarDadosUsuario` diz se a matriz foi
  lida (`matrizLida`). No login e no F5 nada muda (o padrão do cargo, a mesma escolha da carga). Na
  releitura (`conferirMeuCadastro`), com a matriz não lida, o cadastro passa por
  `cadastroRelidoSemMatriz` (`src/features/sessao/regras/meuCadastroRelido.js`):
  1. com a matriz já carregada pelo app, a base é a linha do cargo nela, e o ajuste por pessoa relido vai
     por cima (vale para o mesmo cargo e para o cargo que mudou);
  2. sem matriz carregada e com o mesmo cargo, as permissões da tela ficam como estão, com o ajuste por
     pessoa delas; nome e cargo são aplicados, e o cadastro desligado continua levando ao login;
  3. sem matriz carregada e com o cargo mudado, vale o padrão do cargo novo, o lado conservador.
- **Por que as duas saídas juntas.** A revisão sugeriu manter as permissões da tela com o mesmo cargo (e o
  padrão do cargo novo quando ele muda) ou usar a matriz já carregada. A matriz carregada é o melhor que o
  app sabe do estabelecimento, e cobre o cargo que mudou com a linha certa (o gerente passado a garçom no
  A ganha os Relatórios que a matriz dá ao garçom, e não o padrão de fábrica). Ela fica vazia entre o login
  e o fim da carga e quando o app abre pela cópia sem internet; aí valem os casos 2 e 3.
- **A matriz carregada por referência.** A escuta da autenticação é montada uma vez e leria a matriz da
  primeira pintura; `matrizCarregadaRef` acompanha `rolePermissions` num efeito de layout, como o
  `naTelaRef` acompanha quem está na tela.

### Menor: no F5 com a sessão guardada na aba, a tela que a matriz tirou aparece por uma ida ao banco
- **Confirmado**, e já era assim antes da rodada. A frase da decisão g17 dizia que a espera da rota
  cobria as permissões guardadas na aba; ela cobre só a que falta. A frase foi corrigida.
- **Não corrigido no código; registrado em "Resíduos"**, com a janela e o motivo: a espera com a
  permissão em mãos poria "Conferindo o seu acesso…" em toda tela a cada F5 e, sem internet com o
  roteador de pé, seguraria a Cozinha e as outras telas até o prazo de rede do app (20 s). A troca não é
  barata nem segura para quem opera.

### Menor: o login travado só na tela
- **Confirmado.** `username` estava em `COLUNAS_ESCRITA_USERS`, e o `updateUser` da sessão o aceitava.
- **Correção.** O `updateUser` filtra pela lista `COLUNAS_EDICAO_USERS` (a de escrita menos `username`); o
  `addUser` continua com a lista inteira. A lista compartilhada (`src/lib/camposPermitidos.js`) não mudou.
  O campo que chega à edição sai do pedido e é avisado como coluna fora da lista
  (`reportarInconsistencia`), como qualquer outra.
- **A trava no banco** (gatilho que recusa a troca de `username` depois que `auth_id` existe) pede
  migration e ficou em "Resíduos".

### Menor: as regras desta rodada nos documentos de regras de negócio
- **Confirmado.** `PDV.md` tem o trecho "O estabelecimento não fica sem administrador por engano", e
  `PONTE.md` lista `auth:login` e `auth:logout` sem dizer que a conta da plataforma não grava mais.
- **Correção.** `PDV.md` ganhou, junto do trecho do administrador, "O administrador nunca perde
  Configurações" e "O login não muda depois de criado"; `PONTE.md` diz que a conta da plataforma, sem
  estabelecimento, não manda entrada nem saída para `operator_logs`. A frase do resíduo foi corrigida.

### Critérios de aceite do ajuste 1
19. **A renovação com a matriz fora do ar mantém a tela que a matriz liberou.** Prova:
    `AppContext.usuariosESessao.test.jsx`, "a renovação com a matriz fora do ar mantém a tela que a matriz
    liberou" (a permissão, o mesmo objeto de quem está logado, a rota e nenhuma passagem pelo Palm; antes:
    `expected false to be true`).
20. **Nem devolve o acesso que a matriz tirou.** Prova: o mesmo arquivo, "a renovação com a matriz fora do
    ar não devolve o acesso que a matriz tirou" (quem está logado e a linha da lista; antes:
    `expected true to be false`).
21. **O cargo que mudou com a matriz fora do ar usa a matriz já carregada.** Prova: o mesmo arquivo, "o
    cargo que mudou com a matriz fora do ar usa a matriz já carregada do estabelecimento" (antes:
    `expected false to be true`).
22. **Com a matriz de volta, a releitura seguinte aplica o que mudou nela.** Prova: o mesmo arquivo, "com
    a matriz de volta, a renovação seguinte aplica o que mudou nela" (controle, passa antes e depois).
23. **A regra da releitura sem matriz tem os três casos e a permissão fixa do administrador.** Prova:
    `meuCadastroRelido.test.js`, os seis casos.
24. **A edição do usuário não grava o login, nem quando alguém o manda; o cadastro novo continua
    gravando.** Prova: `AppContext.usuariosESessao.test.jsx`, "a edição do usuário não grava o login, nem
    quando alguém o manda" (o pedido ao banco só com `name`, a lista e quem está logado com o login de
    antes; antes: `expected { name: 'Admin do B', …(1) } to deeply equal { name: 'Admin do B' }`) e "o
    cadastro novo continua gravando o login" (controle).
25. **As regras desta rodada estão em `PDV.md` e `PONTE.md`, e os resíduos dizem o que ficou.** Prova:
    leitura dos dois trechos e da seção "Resíduos".
26. **Lint, suíte inteira e build passam.** Prova: a seção "Resultado do build".

## Resultado do build (2026-12-24)
- `npm run lint`: limpo.
- `npm test`: 699 arquivos e 11360 testes passando, com prazo de 30 s por teste
  (`npx vitest run --testTimeout=30000`). Com o prazo padrão de 5 s, a máquina estava com carga entre 26 e
  32 em 4 núcleos (as rodadas 291 a 296 rodando as suítes delas ao mesmo tempo), e só estouraram por
  tempo testes que varrem arquivos (`manuaisRotulosGuard`, `conteudoParte1`, `telasSemUseApp`) e dois de
  tela de outras rodadas (`ProdutoModal`, `CategoriasLeituraVazia`); todos passam sozinhos com o prazo
  padrão.
- `npm run build`: limpo.
- Cenários de banco: sem migration, não se aplica.
- Teste novo visto falhando antes da correção, pelo motivo certo: todos, menos os de controle (o que já
  funcionava e tem de continuar funcionando), que passam antes e depois. Cada metade do desenho do g17
  foi retirada uma de cada vez para medir (seção 3).

### Ajuste 1 da revisão (2026-12-24)
- `npm run lint`: limpo.
- `npm test`: 700 arquivos e 11372 testes passando, com o prazo padrão de 5 s por teste.
- `npm run build`: limpo.
- Cenários de banco: sem migration, não se aplica.
- Testes novos vistos falhando antes da correção, pelo motivo certo: os quatro do ajuste no teste de
  integração (critérios 19, 20, 21 e 24, com as mensagens anotadas em cada um) e a regra pura
  (`meuCadastroRelido.test.js`, que não existia). Os dois de controle (critérios 22 e 24, o cadastro
  novo) passam antes e depois.

## Resíduos (registrados, fora deste item)
- **A leitura da lista de usuários pelo token antigo** (g21, parte do banco): `users_select_admin` confere
  só o cargo do token; juntar `admin_ativo_no_cadastro()` numa regra RESTRICTIVE de SELECT que mantenha a
  leitura da própria linha fecha a leitura também. Pede migration.
- **Trocar o login de verdade**: uma ação `update_email` na `manage-user`, que troque o e-mail do Auth e o
  `users.username` juntos e desfaça se uma das duas falhar. Até lá, o login não muda (g16).
- **Trilha de auditoria da plataforma** (ADR-008:224): o Console não tem histórico próprio de entrada e
  saída. Se for preciso, gravada pelo servidor, em lugar próprio.
- **Outras gravações recusadas por permissão** fora da sessão (configuração, caixa, catálogo) não pedem a
  releitura: são de outras rodadas e de outros provedores. A renovação do token cobre todas, no máximo uma
  hora depois.
- **docs/03_REGRAS_DE_NEGOCIO não tem um documento próprio de usuários e permissões.** O trecho que existe
  mora em `PDV.md` ("O estabelecimento não fica sem administrador por engano"), e foi lá que o ajuste 1 da
  revisão acrescentou as duas regras desta rodada (o administrador sempre tem Configurações e o login não
  muda depois de criado); `PONTE.md` diz que a conta da plataforma não grava entrada nem saída em
  `operator_logs`. Separar um documento do módulo fica para quando o dono quiser.
- **No F5 com a sessão guardada na aba, a tela que a matriz tirou aparece até a leitura do cadastro
  voltar** (ajuste 1 da revisão; já era assim antes da rodada). A sessão da aba é de antes de o
  administrador mudar a matriz; a rota tem a permissão em mãos e desenha a tela. Quando a leitura do
  cadastro (com a matriz) volta, a rota manda para a primeira tela que a pessoa abre. A janela é de uma ida
  ao banco; sem internet, dura até a carga pela cópia terminar, porque a releitura não acontece. Os dados
  daquela tela continuam com o banco, que decide pelo token. Fechar a janela pede que a rota espere também
  com a permissão em mãos até a sessão desta abertura ser relida, e isso foi descartado aqui: toda tela
  passaria a mostrar "Conferindo o seu acesso…" a cada F5, e sem internet, com o roteador de pé e o link
  do provedor caído (o caso mais comum do restaurante), a espera iria até o prazo de rede do app (20 s),
  inclusive na Cozinha. A aba nova não tem o problema: não há sessão guardada, e a sessão nasce com a
  matriz (critério 10).
- **O login travado também no banco** (g16): `users.username` ainda aceita PATCH do administrador pela API,
  porque a RLS de `users` deixa o administrador ativo editar a linha. O app não manda mais o campo (nem a
  tela nem o `updateUser` da sessão), mas quem chamar a API direto consegue deixar o login diferente do
  e-mail do Auth. A trava no banco é um gatilho que recusa a troca de `username` depois que `auth_id`
  existe; pede migration.
