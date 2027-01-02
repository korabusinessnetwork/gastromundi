# Rodada 297: usuários e sessão, o administrador não se tranca, o login com ponto ou hífen se edita e a permissão não some no F5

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
- Rodada 297. Defeitos g1, g15, g16, g17, g21, g22 (parte do login), g27 e g28 do QA de 24/12/2026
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
  continua com ele. Desde o ajuste da revisão, quem manda `username` ao `updateUser` recebe a frase do
  login fixo como erro, e nada vai ao banco; a edição sem nada para gravar também volta com erro.
- **g17, o desenho escolhido (registrado aqui, como pedido): as duas metades juntas.**
  1. **A sessão é aberta com a matriz.** `buscarDadosUsuario` (login, F5, aba nova e a releitura do g21)
     lê a matriz do estabelecimento em paralelo com o cadastro e monta as permissões com
     `montarMapaCargos` (que saiu de `CoordenacaoDaCarga` para `roles.js`). As permissões da sessão nunca
     mais são as do padrão do cargo por cima da matriz: nem perdem o que a matriz dá (o defeito), nem
     ganham o que ela tira (o caixa via, por um instante, a tela que a matriz tinha tirado, até a carga
     chegar). Erro ao ler a matriz cai no padrão do cargo no login e no F5, só para as permissões de quem
     entra; na releitura do g21, não (ajuste 1 da revisão, abaixo). Desde o ajuste da revisão, a matriz
     lida no login e no F5 passa a ser também a matriz do app (`rolePermissions`), e a que falha (na
     sessão ou na carga) nunca vira o padrão de fábrica: a matriz do app fica vazia, que quer dizer "não
     lida".
  2. **A rota espera a carga antes de redirecionar por falta de permissão.** Com `loading` (a carga do
     estabelecimento) em andamento e a permissão faltando, `PrivateRoute` mostra "Conferindo o seu
     acesso…" (`role="status"`), sem desenhar a tela e sem mandar para outra. Quando a carga termina, a
     decisão de sempre: a tela, ou a primeira tela que a pessoa abre. Cobre a permissão que FALTA nas
     guardadas na aba de antes de o administrador mudar a matriz (a sessão é relida na abertura). A que
     SOBRA não é coberta: no F5 com a sessão guardada na aba, a tela que a matriz tirou aparece até a
     leitura do cadastro voltar; sem internet, até a primeira releitura com rede (ajuste 1 da revisão e
     ajuste da revisão, registrado em "Resíduos").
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
    Desde o ajuste da revisão, também quando o aparelho volta a ter internet (evento `online`) numa sessão
    que abriu sem conseguir ler o cadastro.
  - **Só com o token desta conta** (ajuste da revisão). O token é um só para todas as abas; com o de outra
    conta guardado, a releitura não acontece, e a que já estava a caminho é descartada se o token mudar no
    meio. Sem isso, a leitura com o token da outra conta voltava sem linha (a RLS de `users` mostra a quem
    não é administrador só a própria linha) e a saída derrubava a outra conta em todos os aparelhos.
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
  estabelecimento, o cargo nas mesclas e `conferirMeuCadastro` no valor da sessão; na segunda volta do
  ajuste da revisão, a saída esquece a matriz na hora (`esquecerMatriz`). Teste novo:
  `src/context/AppContext.usuariosESessao.test.jsx`.
- `src/app/CoordenacaoDaCarga.jsx`: só a carga da matriz (usa `montarMapaCargos` de `roles.js` e passa o
  cargo na mescla dos usuários; desde o ajuste da revisão, a matriz que não pôde ser lida não vira o
  padrão de fábrica, e a lista de usuários é montada com a matriz que o app já tem).
- `src/routes/PrivateRoute.jsx` e `src/features/sessao/componentes/ConferindoAcesso.jsx` (e `.css`): a
  espera da rota. Teste: `PrivateRoute.test.jsx`.
- `src/features/configuracoes/desktop/UsuariosTab.jsx` e `.css`: o acesso fixo do administrador, o
  formato do login só no cadastro novo, o login só de leitura na edição, sem `username` no PATCH, a
  releitura na recusa da `manage-user` e, desde o ajuste da revisão, a matriz por cargo travada enquanto
  não foi lida (na segunda volta, também o quadro "Acesso deste funcionário"). Teste: `UsuariosTab.test.jsx`.
- `src/features/sessao/regras/loginDoFuncionario.js` e `recusaDePermissao.js` (novos, com teste), e
  `meuCadastroRelido.js` (novo no ajuste 1 da revisão, com teste).
- `docs/03_REGRAS_DE_NEGOCIO/PDV.md` (o trecho do administrador) e `PONTE.md` (a linha dos registros de
  operador), no ajuste 1 da revisão; `PDV.md` ganhou mais duas regras no ajuste da revisão.
- `src/features/sessao/dados/adminAuth.js`: o `status` junto do erro da `manage-user`. Teste:
  `adminAuth.test.js`.
- `src/features/auditoria/regras/historicoDoOperador.js` (novo, com teste).
- `src/pages/LoginPage.jsx` e `LoginPage.css`: rótulos ligados e olho de 44 px. Teste: `LoginPage.test.jsx`.
- `src/features/manuais/conteudo/equipe.js`: o formato do login, o login que não muda e o acesso fixo do
  administrador; a matriz travada (ajuste da revisão) e o quadro da exceção travado (segunda volta). `configuracoes.js` já dizia o certo (a tela de Feedbacks abre com Configurações).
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
    `['Cozinha', 'Cozinha', 'Palm']`). No F5 com a sessão guardada na aba ela aparece: com internet, por
    uma ida ao banco; sem internet, enquanto a internet não volta e até a próxima releitura do cadastro
    (o aparelho que reconecta, a renovação do token, uma gravação recusada ou outro F5). Ajuste 1 da
    revisão e ajuste da revisão, em "Resíduos".
11. **Com a carga em andamento, a rota espera em vez de redirecionar; com a permissão em mãos, abre.**
    Prova: `PrivateRoute.test.jsx`, os quatro casos da rodada 297, e o caso "enquanto a carga não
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
- **A matriz não pôde ser lida, mas o cadastro sim, no login ou no F5.** As permissões de quem entra saem
  do padrão do cargo, e a carga, que lê a matriz de novo, refaz a lista. Antes da rodada o login e o F5
  eram sempre assim; não piora nada. A matriz do app fica vazia (não lida) até alguma leitura dar certo
  (ajuste da revisão).
- **A carga não consegue ler a matriz** (ajuste da revisão). A matriz do app não é trocada pelo padrão de
  fábrica: fica a lida com o cadastro de quem entrou ou a da carga anterior do mesmo estabelecimento (a
  saída a esquece na hora, segunda volta do ajuste da revisão), e a lista de usuários é montada com ela.
  Sem nenhuma lida, cada usuário fica com o padrão do cargo, como a sessão de quem entrou, que também não
  a leu, e Usuários trava a matriz com a frase "Não conseguimos ler as permissões dos cargos deste
  estabelecimento. Para não apagar o que já está salvo, elas ficam travadas até a leitura dar certo.
  Recarregue a página para tentar de novo." Desde a segunda volta, o quadro "Acesso deste funcionário"
  também trava (os acessos e o "Seguir o cargo"), com a frase "Não conseguimos ler as permissões dos
  cargos deste estabelecimento. Para não apagar o que já está salvo, o acesso deste funcionário fica
  travado até a leitura dar certo. O resto do cadastro pode ser salvo normalmente. Recarregue a página
  para tentar de novo."; salvar o nome, o cargo ou a senha grava a exceção da pessoa como estava. Enquanto
  a carga não termina, a frase dos dois é "Lendo as permissões dos cargos deste estabelecimento…".
- **Entrar com outra conta, de outro estabelecimento, sem sair antes** (segunda volta do ajuste da
  revisão). O login passa pela saída da sessão em uso, que esquece a matriz do estabelecimento anterior na
  hora, e não só na pintura seguinte. Se a carga do novo não lê a matriz, a lista de usuários sai com o
  padrão do cargo, nunca com a matriz do anterior.
- **A matriz não pôde ser lida, mas o cadastro sim, na releitura** (renovação do token ou gravação
  recusada). O padrão do cargo não vale aqui (ajuste 1 da revisão): a base é a matriz já carregada pelo
  app (só a lida de verdade, desde o ajuste da revisão), com o ajuste por pessoa relido por cima; sem matriz carregada e com o mesmo cargo, as permissões da
  tela ficam como estão; sem matriz carregada e com o cargo mudado, vale o padrão do cargo novo.
- **A carga refeita sem recarregar a página** (o "Buscar de novo" da ponte local): a tela que a pessoa
  pode abrir não é desmontada; a espera só vale para a falta de permissão.
- **Releitura no meio de uma edição em Usuários.** O cargo novo chega à sessão, a tela deixa de ser de
  administrador e, sem a permissão Configurações, a rota manda para a primeira tela que a pessoa abre.
- **A releitura acha o cadastro desligado.** A sessão sai, como a releitura antiga fazia com o token sem
  estabelecimento. Só com o token desta conta: com o de outra conta guardado no navegador, a releitura não
  acontece e nada é concluído (ajuste da revisão).
- **Outra aba entrou com outra conta do mesmo estabelecimento, e esta grava** (ajuste da revisão). A
  gravação vai com o token da outra conta e volta recusada; a tela mostra o erro, como antes da rodada, e
  ninguém sai: nem esta aba, nem a outra conta, em aparelho nenhum.
- **O aparelho volta a ter internet depois de abrir sem ela** (ajuste da revisão). O navegador avisa, e a
  sessão relê o cadastro, se não o leu na abertura. O link do provedor que volta sem o aparelho ter caído
  não avisa nada: vale a próxima releitura.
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
  padrão do cargo novo quando ele muda) ou usar a matriz já carregada. A matriz carregada, quando foi lida
  de verdade, é o melhor que o app sabe do estabelecimento, e cobre o cargo que mudou com a linha certa (o
  gerente passado a garçom no A ganha os Relatórios que a matriz dá ao garçom, e não o padrão de fábrica).
  Corrigido no ajuste da revisão: até ali a carga que não lia a matriz punha o padrão de fábrica no lugar
  dela, e o caso 1 o tomava pela matriz. Agora a matriz do app é só a lida de verdade (com o cadastro, no
  login e no F5, ou pela carga), e fica vazia quando nenhuma leitura deu certo e quando o app abre pela
  cópia sem internet; aí valem os casos 2 e 3.
- **A matriz carregada por referência.** A escuta da autenticação é montada uma vez e leria a matriz da
  primeira pintura; `matrizCarregadaRef` acompanha `rolePermissions` num efeito de layout, como o
  `naTelaRef` acompanha quem está na tela. Desde o ajuste da revisão, `guardarMatriz` acerta a referência
  na hora; desde a segunda volta, a saída também (`esquecerMatriz`).

### Menor: no F5 com a sessão guardada na aba, a tela que a matriz tirou aparece até o cadastro ser relido
- **Confirmado**, e já era assim antes da rodada. A frase da decisão g17 dizia que a espera da rota
  cobria as permissões guardadas na aba; ela cobre só a que falta. A frase foi corrigida.
- **Não corrigido no código; registrado em "Resíduos"**, com a janela e o motivo (a janela sem internet foi
  corrigida no texto e encurtada no código no ajuste da revisão): a espera com a
  permissão em mãos poria "Conferindo o seu acesso…" em toda tela a cada F5 e, sem internet com o
  roteador de pé, seguraria a Cozinha e as outras telas até o prazo de rede do app (20 s). A troca não é
  barata nem segura para quem opera.

### Menor: o login travado só na tela
- **Confirmado.** `username` estava em `COLUNAS_ESCRITA_USERS`, e o `updateUser` da sessão o aceitava.
- **Correção.** O `updateUser` filtra pela lista `COLUNAS_EDICAO_USERS` (a de escrita menos `username`); o
  `addUser` continua com a lista inteira. A lista compartilhada (`src/lib/camposPermitidos.js`) não mudou.
  O campo que chega à edição saía do pedido e era avisado como coluna fora da lista
  (`reportarInconsistencia`); desde o ajuste da revisão, a edição com `username` volta com erro e nada vai
  ao banco.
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
    gravando.** Prova: `AppContext.usuariosESessao.test.jsx`. No ajuste 1, "a edição do usuário não grava o
    login, nem quando alguém o manda" (antes: `expected { name: 'Admin do B', …(1) } to deeply equal
    { name: 'Admin do B' }`); no ajuste da revisão esse teste virou "a edição que tenta mudar o login é
    recusada com a frase, sem ir ao banco" (critério 30). Controle: "o cadastro novo continua gravando o
    login".
25. **As regras desta rodada estão em `PDV.md` e `PONTE.md`, e os resíduos dizem o que ficou.** Prova:
    leitura dos dois trechos e da seção "Resíduos".
26. **Lint, suíte inteira e build passam.** Prova: a seção "Resultado do build".

## Ajuste da revisão
A frente nasceu como rodada 290. A `main` ganhou, de outra sessão, uma rodada também numerada 290 (as
regras de acesso das vendas, TD059, migration 20270405, cenário 170). A `main` foi juntada por merge, e
esta frente passou a ser a rodada 297: as citações dela (este spec, comentários, nomes de teste e os dois
documentos de regras) foram renumeradas, e as da rodada 290 da `main` ficaram como estão.

A revisão do ajuste 1 trouxe cinco pontos menores, e a revisão de segurança confirmou três (B-1 e A-1, de
gravidade média, que são o mesmo defeito visto por dois verificadores, e A-2, baixa). Cada um foi conferido
no código antes da mudança.

### Obrigatório (segurança B-1 e A-1): a gravação recusada numa aba derrubava outra conta em todos os aparelhos
- **Confirmado, e é regressão da rodada.** O token é um só para todas as abas. Com outra aba do mesmo
  navegador entrando com outra conta do mesmo estabelecimento, esta aba continua com quem estava nela (rodada
  235), e a gravação daqui vai com o token da outra conta e volta recusada. A releitura nova
  (`conferirMeuCadastro`, chamada por `reconferirSeRecusada` em `addUser`, `updateUser`, `removeUser` e
  `salvarPermissoesCargo`, e pela tela de Usuários no 401/403 da `manage-user`) buscava a linha de quem está
  nesta aba com esse token. A RLS de `users` só mostra a quem não é administrador a própria linha
  (`users_select_self`; `users_select_admin` exige o cargo administrador no token), o `.single()` voltava
  PGRST116, `perfilInativoConfirmado` dizia "cadastro desligado", e vinham `encerrarSessao()` e
  `sairNoServidor(estabelecimento)` sem `soEsteNavegador`: `signOut()` com escopo global sobre a conta da
  outra aba. Só o ramo da renovação tinha a guarda (`session.user.id === emUso.auth_id`).
- **Reproduzido** pela sonda do verificador (`sondaVerifB1.test.jsx`, o banco falso da rodada 235 com a RLS
  de `users` como no banco), nos cinco caminhos, antes da correção: `{"pedidosDeSaida":1,"escopo":"global",
  "tokenQueSobrou":null,"nestaAba":null}`; e pelos testes novos do critério 27, que falhavam com
  `expected 1 to be +0` (um pedido de saída).
- **Correção.** `conferirMeuCadastro` só relê com o token desta conta (`lerContaDoTokenLocal() === conta`):
  confere antes de pedir e de novo quando a resposta chega, e descarta a resposta se o token mudou no meio.
  Com o token de outra conta não há o que concluir, e a gravação recusada só mostra o erro, como antes da
  rodada. Das duas saídas que a orientação deu (a saída local ou conferir antes que o token é da própria
  sessão), ficou a conferência: com o token desta conta, o cadastro desligado é mesmo o desta aba, e a saída
  continua a de sempre (o `sair` faz a mesma, global, quando o token é da própria conta); com o de outra
  conta, nenhuma saída acontece, nem local.
- **Prova.** A mesma sonda, depois da correção, nos cinco caminhos: `{"pedidosDeSaida":0,"escopo":null,
  "tokenQueSobrou":"auth-garcom-a","nestaAba":"Gerente do A"}`, o mesmo resultado da base 27e7b794. E os
  testes do critério 27.

### Menor 1: a matriz que a carga não conseguia ler virava o padrão de fábrica
- **Confirmado**, antigo e da mesma família do obrigatório do ajuste 1. `buscarRolePermissions` devolvia
  `[]` no erro, e `montarMapaCargos([])` gravava em `rolePermissions` o padrão de fábrica de todos os cargos,
  como se fosse a matriz. Os três efeitos: no F5, a carga refazia a lista de usuários pelo padrão, e o
  efeito `[users]` tirava de quem está logado a permissão que a matriz dava (o garçom em `/app/relatorio`
  ia para `/palm`); o caso 1 de `cadastroRelidoSemMatriz` tomava esse padrão pela matriz carregada; e
  marcar uma célula da matriz em Usuários gravava o cargo inteiro a partir do padrão, apagando o que o
  estabelecimento tinha nas outras células daquele cargo, sem aviso.
- **Correção.**
  1. `buscarRolePermissions` devolve `data: null` no erro (a matriz não lida).
  2. `buscarDadosUsuario` devolve também `matriz`, o mapa lido; no login e no F5, a matriz lida com o
     cadastro passa a ser a do app (`guardarMatriz`, que acerta `rolePermissions` e a referência na hora).
  3. Na carga, com a matriz não lida, `rolePermissions` não é trocado, e a lista de usuários é montada com
     a matriz que o app já tem (`matrizConhecida()`, no canal da carga). Sem nenhuma, cada usuário fica com
     o padrão do cargo, como a sessão de quem entrou, que também não leu a matriz. A referência que
     `matrizConhecida()` lê só voltava a vazio depois da pintura; desde a segunda volta, a saída a zera na
     hora, e a matriz de um estabelecimento não monta a lista de outro.
  4. Com isso, `rolePermissions` vazio quer dizer "matriz não lida", e `cadastroRelidoSemMatriz` só vê matriz
     lida de verdade.
  5. Em Usuários, com a matriz não lida, as células ficam travadas e a tela diz por quê (frase na seção 6);
     enquanto a carga não termina, a frase diz que está lendo. O quadro "Acesso deste funcionário", da
     mesma família, ficou de fora aqui e foi travado na segunda volta.

### Menor 2: o resíduo e o critério 10 diziam "por uma ida ao banco" também sem internet
- **Confirmado** (é o mesmo achado da segurança A-2, abaixo). O texto foi corrigido no critério 10, na
  decisão g17 e no resíduo: com internet, a janela é de uma ida ao banco; sem internet, a tela fica enquanto
  a internet não volta e até a próxima releitura do cadastro.

### Menor 3: a decisão do g17 não cumpre à letra "o desenho que nunca mostra tela que o banco recusaria"
- **Confirmado**, e já era assim antes da rodada. Conferido nas migrations: `pode_ver_clientes()`
  (20270117), as funções do estoque (20270211), o retrato do Jarvas (20270221) e o pedir a conta (20270312)
  leem `role_permissions`. Nessas telas, na janela do F5 com a sessão guardada, a tela aparece e o banco
  recusa o que ela pede.
- **Mantido como resíduo**, com o texto dizendo isso, e **levado ao dono**: manter, ou a saída intermediária
  que a revisão sugeriu (esperar só a releitura da restauração, e não a carga inteira, só com a rede
  respondendo e com um prazo curto antes de abrir a tela). O motivo de não fazer aqui continua o do ajuste
  1: a espera em toda tela a cada F5, e sem internet com o roteador de pé até o prazo de rede do app (20 s),
  inclusive na Cozinha.

### Menor 4: o `updateUser` podia devolver sucesso sem gravar nada
- **Confirmado.** `COLUNAS_EDICAO_USERS` tirava o `username` sem avisar; com só o login, o PATCH ia vazio e
  voltava `{ error: null }`.
- **Correção.** O `updateUser` com `username` volta com o erro "O login não muda depois de criado. Para outro
  login, crie outro usuário." (a mesma frase da tela), e nada vai ao banco. A edição que fica sem nada para
  gravar (só colunas fora da lista) volta com "Nada para gravar nesta edição.", também sem ir ao banco. A
  tela de Usuários nunca manda `username` na edição, e não muda.

### Menor 5: `PONTE.md` fora do território
- **Mantido, como a revisão e o integrador aceitaram.** A linha mudada fica na seção de Auditoria da ponte
  local (`PONTE.md:79`): diz que a conta da plataforma não grava entrada nem saída em `operator_logs`, o que
  é verdade (`vaiParaOHistorico`), e trocou o travessão que já existia na linha por vírgula. Nenhuma das
  rodadas paralelas mexe em `PONTE.md`. Registrado aqui.

### Segurança A-2 (baixa): sem internet, a tela tirada pela matriz ficava aberta mais tempo do que o resíduo dizia
- **Confirmado.** A carga pela cópia não mexe em usuários nem na matriz (a cópia não os guarda, e o ramo sem
  internet de `CoordenacaoDaCarga` termina antes deles), e nada relia o cadastro quando a rede voltava: a
  tela ficava até a renovação do token (até cerca de 1 hora, com o token ainda válido) ou um F5 com rede.
- **Corrigido em parte, sem esperar em tela nenhuma.** A abertura que não conseguiu ler o cadastro por falta
  de internet marca `cadastroNaoLidoRef`, e o `SessaoProvider` escuta o evento `online` do navegador: quando
  este aparelho reconecta, o cadastro é relido na hora (`conferirMeuCadastro`, com a guarda do token). O link
  do provedor que volta sem o aparelho ter caído não emite evento; aí a tela fica até a próxima releitura, e
  o resíduo diz isso. A marca sai na primeira releitura que dá certo e em toda saída.

### Critérios de aceite do ajuste da revisão
27. **A gravação recusada numa aba com o token de outra conta não derruba ninguém.** Prova:
    `AppContext.usuariosESessao.test.jsx`, os cinco casos "o garçom da outra aba continua com o login, em
    todos os aparelhos, e esta aba fica" (salvar a matriz, editar, excluir e criar usuário, e a função do
    servidor) e "com o caixa trabalhando na outra aba, a recusa não o tira do caixa": nenhum pedido de
    saída, o token da outra conta guardado e esta aba com quem estava nela (antes: `expected 1 to be +0`).
28. **Com o próprio token, o cadastro desligado de verdade continua levando ao login.** Prova: o mesmo
    arquivo, "com o próprio token, o cadastro desligado de verdade continua levando ao login" (controle) e
    "na renovação, o cadastro desligado em outro aparelho leva ao login" (critério 14).
29. **A matriz que a carga não leu não vira o padrão de fábrica.** Prova: o mesmo arquivo, "no F5, a matriz
    que a carga não leu não tira a permissão que a sessão leu" (antes: `expected false to be true`, e a
    rota ia para `/palm`), "a releitura com a matriz fora do ar usa a matriz lida no login, e não o padrão de
    fábrica da carga que falhou" (antes: `expected false to be true`) e "sem matriz lida nenhuma, a carga
    não põe o padrão de fábrica no lugar dela" (antes: `expected { garcom: { pdv: false, …(10) }, …(3) } to
    deeply equal {}`).
30. **Em Usuários, a matriz não lida fica travada e a tela diz por quê.** Prova: `UsuariosTab.test.jsx`, "sem
    a matriz lida, as células ficam travadas e a tela diz por quê" e "enquanto a carga não termina, a tela
    diz que está lendo, e não que falhou" (antes: nenhum `role="status"` na tela), e "com a matriz lida, a
    célula grava o cargo a partir dela, sem aviso nenhum" (controle).
31. **O `updateUser` não devolve sucesso sem gravar.** Prova: `AppContext.usuariosESessao.test.jsx`, "a
    edição que tenta mudar o login é recusada com a frase, sem ir ao banco" (antes: `expected undefined to
    be 'O login não muda depois de criado. Pa…'`), "a edição sem nada para gravar devolve erro, sem ir ao
    banco" (antes: `expected undefined to be 'Nada para gravar nesta edição.'`) e "a edição do nome, do cargo
    e dos acessos continua gravando" (controle).
32. **A sessão que abriu sem internet relê o cadastro quando o aparelho reconecta.** Prova: o mesmo arquivo,
    "a tela que a matriz tirou sai quando a internet volta, sem esperar a renovação do token" (antes:
    `expected true to be false`; sem internet a tela fica, como o resíduo diz) e "a volta da internet na
    sessão que leu o cadastro não relê nada" (controle).
33. **O spec, o `PDV.md` e os resíduos dizem o que o código faz.** Prova: leitura do critério 10, da decisão
    g17, da seção 6, dos resíduos e das duas regras novas do `PDV.md` ("A matriz Permissões por cargo só se
    edita depois de lida" e "Uma gravação recusada não tira ninguém do sistema por engano").
34. **Lint, suíte inteira e build passam.** Prova: a seção "Resultado do build".

## Ajuste da revisão, segunda volta
A revisão do ajuste da revisão trouxe dois pontos menores, e o integrador mandou corrigir os dois, com o
segundo obrigatório: a matriz de um estabelecimento nunca pode montar a tela de outro, nem por um
instante. Cada um foi conferido no código antes da mudança.

### Menor 1: o quadro "Acesso deste funcionário" com a matriz não lida descartava a exceção da pessoa
- **Confirmado**, e já era assim antes da rodada (a base era o mesmo padrão de fábrica). Com a matriz não
  lida (`rolePermissions` vazio), `baseCargoForm = mapaDoCargo(role)` cai no padrão de fábrica, e o
  `toggleOverridePerm` (`UsuariosTab.jsx`, então linhas 240 a 243) gravava `calcularOverride(desejado,
  baseCargoForm)`: toda exceção da pessoa que coincide com o padrão de fábrica sumia. Os botões ficavam
  habilitados, com a frase da matriz travada na mesma tela. Reproduzido pela sonda do revisor
  (`zzSondaOverride.test.jsx`): o garçom João com `{relatorio: false}`, num estabelecimento que dá
  Relatórios ao garçom, ao marcar Financeiro e salvar gravava `{relatorio: false, financeiro: true}` com a
  matriz lida e `{financeiro: true}` com ela não lida. As funções do banco que leem `users.permissions`
  primeiro (por exemplo `pode_ver_clientes`, 20270117) devolviam o acesso também no banco.
- **Correção: travar o quadro**, a primeira das duas saídas sugeridas. Com a matriz não lida, os acessos e
  o "Seguir o cargo" ficam desabilitados, o `toggleOverridePerm` não faz nada, e o quadro mostra a frase
  própria dele (seção 6), ligada aos botões por `aria-describedby`; enquanto a carga não termina, a frase
  é a mesma da matriz, "Lendo as permissões dos cargos deste estabelecimento…". O resto do cadastro salva
  normalmente, e a exceção vai ao banco como estava (`ajusteSemPermissaoFixa` só tira a chave fixa do
  administrador, como antes).
- **Por que travar, e não mexer só na chave tocada.** A segunda saída (gravar `{...ajuste, [chave]:
  valor}` sem recalcular a diferença) guardaria a exceção, mas o quadro continuaria mostrando cada acesso
  pelo padrão de fábrica: quem quisesse tirar um acesso que a matriz dá e o padrão não dá veria o acesso
  já desligado e não tocaria nele. Travar é a mesma regra da matriz, na mesma tela, e previne o erro em vez
  de gravar a partir do que não se sabe.
- **A frase não é a da matriz ao pé da letra.** A sugestão era a mesma frase; "elas ficam travadas" não
  diria o que trava no quadro, e quem edita precisa saber que o resto do cadastro continua salvando. O
  começo e o fim são os mesmos, para as duas se lerem como o mesmo aviso.
- **O "Seguir o cargo" também trava.** Ele não depende da base para gravar (grava `null`), mas com a
  matriz não lida a pessoa não vê o que o cargo dá; e o quadro inteiro travado é a regra mais simples de
  entender.

### Menor 2 (obrigatório): a saída não zerava na hora a referência da matriz
- **Confirmado.** `matrizConhecida()` lê `matrizCarregadaRef`. O `encerrarSessao` zerava só o estado
  (`setRolePermissionsLocal(semChaves)`), e a referência só voltava a vazio no `useLayoutEffect`, depois da
  pintura; o `guardarMatriz`, ao contrário, já acertava a referência na hora. Reproduzido pela sonda do
  revisor (`zzSondaRev297.test.jsx`, P7b): o gerente do A entra (matriz do A lida) e, no mesmo ato, o
  administrador do B entra pelo login, que chama `encerrarSessao` porque há sessão em uso, com
  `role_permissions` fora do ar. Resultado: `rolePermissions` vazio, mas o garçom do B com Relatórios e
  Financeiro, vindos da matriz do A (o padrão de fábrica dá os dois desligados). Com uma pintura no meio
  (P7c) e pelo Sair seguido do login (P7), o resultado já saía certo. Antes do ajuste da revisão não
  existia, porque a falha virava o padrão de fábrica.
- **Correção.** `esquecerMatriz()`, ao lado do `guardarMatriz`: zera a referência e o estado juntos, e o
  `encerrarSessao` passa a usá-la. Toda saída passa pelo `encerrarSessao` (o login com sessão em uso, o
  Sair, a inatividade, o teto de 8 horas, o `SIGNED_OUT`, a troca de estabelecimento no token), então
  nenhuma deixa a matriz do anterior para a carga seguinte. A função só usa a referência e a troca de
  estado, como o resto do `encerrarSessao`, e vale também chamada pela escuta da autenticação, que é
  montada uma vez.
- **Prova.** O teste de integração da troca de estabelecimento pelo login no mesmo ato (o caso P7b) e o
  controle pelo Sair seguido do login (o caso P7), no critério 36.

### Critérios de aceite da segunda volta
35. **Com a matriz não lida, o quadro "Acesso deste funcionário" fica travado, diz por quê, e salvar o
    resto do cadastro guarda a exceção da pessoa.** Prova: `UsuariosTab.test.jsx`, "sem a matriz lida, os
    acessos e o Seguir o cargo ficam travados, a tela diz por quê, e salvar o resto guarda a exceção" (os
    botões desabilitados, a frase como descrição acessível, os cliques sem efeito, e o João grava
    `{relatorio: false}` com o nome novo; antes: a frase não existia, e sem as conferências da frase e dos
    botões o salvar gravava `permissions: null`, a exceção perdida) e "enquanto a carga não termina, o
    quadro diz que está lendo, e os acessos esperam" (antes: a frase não existia). Controle: "com a matriz
    lida, marcar um acesso guarda a exceção que a pessoa já tinha" (`{relatorio: false, financeiro: true}`,
    passa antes e depois).
36. **A matriz de um estabelecimento não monta a lista de usuários de outro, nem sem pintura entre a saída
    e a carga.** Prova: `AppContext.usuariosESessao.test.jsx`, "a troca de estabelecimento pelo login, sem
    pintura entre a saída e a carga, não usa a matriz do anterior" (`rolePermissions` vazio e o garçom do B
    com Relatórios e Financeiro desligados; antes: `expected true to be false`). Controle: "a troca de
    estabelecimento pelo Sair e depois o login também não usa a matriz do anterior" (passa antes e depois).
37. **Os testes que mexem no quadro com a matriz lida dizem isso.** Os quatro casos de "o administrador não
    tira de si as Configurações" passam a montar a tela com a matriz lida (`montarMapaCargos([])`, o padrão
    de fábrica de todos os cargos), que é a premissa deles; sem ela, o quadro agora trava. Prova: os quatro
    passam, com as mesmas conferências.
38. **O spec, o `PDV.md` e o manual dizem o que o código faz.** Prova: leitura da seção 6 (as duas frases
    e a troca de estabelecimento), da regra "A matriz Permissões por cargo só se edita depois de lida" do
    `PDV.md` (o quadro travado e a matriz que não passa de um estabelecimento para outro), da dica de "Dar
    ou tirar um acesso de um funcionário só" no manual de equipe e do resíduo novo (o padrão de fábrica
    mostrado, travado).
39. **Lint, suíte inteira e build passam.** Prova: a seção "Resultado do build".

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

### Ajuste da revisão (2026-12-24, já com a `main` juntada)
- `npm run lint`: limpo.
- `npm test`: 701 arquivos e 11399 testes, 11398 passando na suíte inteira. O que falhou foi
  `PDVView.contaPedida.test.jsx` ("Conta entregue tira o destaque e confirma, sem fechar a comanda", o texto
  que não apareceu a tempo), da Frente de Caixa, que este ajuste não toca, com a máquina em carga perto de 12
  em 4 núcleos; sozinho, o arquivo passa inteiro (21 de 21). Os guardas de travessão, de emoji e dos manuais
  passam.
- `npm run build`: limpo.
- Cenários de banco: sem migration, não se aplica.
- Testes novos vistos falhando antes da correção, pelo motivo certo, com a mensagem anotada em cada
  critério (27, 29, 30, 31 e 32). Os de controle (critério 28, o da matriz lida em Usuários, o da edição que
  grava e o da volta da internet sem releitura) passam antes e depois. A sonda do verificador da segurança
  B-1 foi rodada de novo depois da correção (seção "Ajuste da revisão").

### Ajuste da revisão, segunda volta (2026-12-24)
- `npm run lint`: limpo.
- `npm test`: 701 arquivos e 11404 testes, 11403 passando na suíte inteira. O que falhou foi de novo
  `PDVView.contaPedida.test.jsx` ("Conta entregue tira o destaque e confirma, sem fechar a comanda"), da
  Frente de Caixa, que troca a sessão inteira por um falso (`vi.mock("@/context/AppContext")`) e não passa
  por nada deste ajuste; sozinho, o arquivo passa inteiro (21 de 21). Os guardas de travessão, de emoji e
  dos manuais passam.
- `npm run build`: limpo.
- Cenários de banco: sem migration, não se aplica.
- Testes novos vistos falhando antes da correção, pelo motivo certo: os dois do quadro travado (critério
  35, a frase que não existia, e numa cópia sem as conferências da frase e dos botões, o salvar gravando
  `permissions: null`) e o da troca de estabelecimento no mesmo ato (critério 36, `expected true to be
  false`, a matriz do A no garçom do B). Os de controle (a matriz lida no quadro e a troca pelo Sair)
  passam antes e depois.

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
  muda depois de criado), e o ajuste da revisão mais duas (a matriz por cargo só se edita depois de lida, e a
  gravação recusada que não tira ninguém do sistema por engano); `PONTE.md` diz que a conta da plataforma não grava entrada nem saída em
  `operator_logs`. Separar um documento do módulo fica para quando o dono quiser.
- **No F5 com a sessão guardada na aba, a tela que a matriz tirou aparece até o cadastro ser relido**
  (ajuste 1 da revisão e ajuste da revisão; já era assim antes da rodada). A sessão da aba é de antes de o
  administrador mudar a matriz; a rota tem a permissão em mãos e desenha a tela. Quando a leitura do
  cadastro (com a matriz) volta, a rota manda para a primeira tela que a pessoa abre. Com internet, a janela
  é de uma ida ao banco. Sem internet, a tela fica enquanto a internet não volta: a carga pela cópia não mexe
  em usuários nem na matriz. Quando este aparelho reconecta, o navegador avisa e a sessão relê o cadastro na
  hora (ajuste da revisão). Com o roteador de pé e o link do provedor caído, o aviso não vem, e a tela fica
  até a próxima releitura: a renovação do token (até cerca de 1 hora depois de a internet voltar, se o token
  ainda valia), uma gravação recusada, a carga pedida de novo pela tela ou outro F5. Os dados daquela tela
  continuam com o banco, que decide pelo token: nas telas que o banco também confere pela matriz, em funções
  do banco (Clientes, migration 20270117; Estoque, 20270211; Jarvas, 20270221; pedir a conta, 20270312), a
  tela fica exposta nessa janela e o banco recusa o que ela pede; nas outras, o banco entrega o que o cargo
  do token pode ler, como antes da rodada. Fechar a janela pede que a rota espere também com a permissão em
  mãos até a sessão desta abertura ser relida, e isso foi descartado aqui: toda tela passaria a mostrar
  "Conferindo o seu acesso…" a cada F5, e sem internet, com o roteador de pé e o link do provedor caído (o
  caso mais comum do restaurante), a espera iria até o prazo de rede do app (20 s), inclusive na Cozinha. A
  aba nova não tem o problema: não há sessão guardada, e a sessão nasce com a matriz (critério 10).
  **Decisão do dono:** manter assim, ou a saída intermediária sugerida pela revisão, esperar só a releitura
  da restauração (e não a carga inteira), só com a rede respondendo e com um prazo curto antes de abrir a tela.
- **A carga com rede logo depois de uma abertura sem internet** (ajuste da revisão). Se a abertura não leu o
  cadastro (a sessão seguiu com as permissões guardadas na aba), a rede volta antes de a carga ler, e a carga
  lê a lista de usuários mas não a matriz, não há matriz conhecida: a lista sai com o padrão do cargo, e quem
  está logado fica com ele até a próxima releitura. Pede três falhas seguidas no mesmo instante; fica anotado.
- **Com a matriz não lida, a tela mostra o padrão de fábrica, travado** (ajuste da revisão e segunda
  volta). A matriz por cargo e o quadro "Acesso deste funcionário" desenham cada acesso pelo padrão de
  fábrica (com a exceção da pessoa por cima, no quadro), porque é o que o app tem; nada se edita, e a frase
  diz que as permissões dos cargos não foram lidas. Mostrar os acessos como "não sabido" pede outro desenho
  das duas telas; fica anotado.
- **O login travado também no banco** (g16): `users.username` ainda aceita PATCH do administrador pela API,
  porque a RLS de `users` deixa o administrador ativo editar a linha. O app não manda mais o campo (nem a
  tela nem o `updateUser` da sessão), mas quem chamar a API direto consegue deixar o login diferente do
  e-mail do Auth. A trava no banco é um gatilho que recusa a troca de `username` depois que `auth_id`
  existe; pede migration.

## Ajuste da integração (2026-12-24)
A revisão da segunda volta achou mais um caminho, da mesma família do ponto 2: o login só passava pela saída
quando já havia sessão marcada em uso, e a marca só nasce depois da pintura. Dois logins seguidos no mesmo
ato (o do A e o do B, com a matriz do B fora do ar) deixavam a matriz do A valendo no B, com as células da
matriz editáveis com os valores do A. No navegador real a pintura acontece antes do segundo login, mas a
regra é que a matriz de um estabelecimento nunca monte a tela de outro. Agora o login sem sessão em uso
chama `esquecerMatriz()`; no caminho normal é nada, porque a matriz já está vazia. Teste:
`AppContext.usuariosESessao.test.jsx`, "dois logins seguidos sem pintura no meio...", visto falhando antes
(`expected { garcom: ... } to deeply equal {}`).
