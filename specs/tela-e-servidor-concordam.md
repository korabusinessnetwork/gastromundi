# TD068: a tela e o servidor passam a concordar sobre quem pode (rodada 280)

## 1. Escopo
Os escritores dos manuais (rodada 228, `specs/manuais-gestao-equipe.md`, Resíduos) acharam cinco lugares em que a
tela e o servidor discordam sobre quem pode fazer o quê, e descreveram a tela porque a correção era decisão do dono.
O dono disse "Sim" a rodar a TD068. O princípio desta rodada: o servidor é a fonte da verdade da segurança, e a tela
mostra só o que funciona, dizendo em português do dia a dia quando algo não é para aquele cargo.

1. **Usuários.** O Gerente com a permissão Configurações via "+ Novo Usuário", "Editar" e "Excluir", que a função
   `manage-user` recusa (só aceita administrador, `PAPEIS_ADMIN`) e que a RLS de `users` recusa (20270304). Agora,
   para quem não é administrador, os três botões não aparecem, e no lugar do "+ Novo Usuário" a aba diz
   **"Só o administrador cria, edita e exclui usuários."** O guia de cargos da mesma aba dizia que o Gerente
   "Gerencia usuários"; passou a dizer "Cuida dos produtos, do estoque e do financeiro, vê os relatórios e opera o
   caixa." A regra do servidor não mudou.
2. **Cadeado do Relatório.** Para o Caixa, a janela "Acesso Restrito" conferia a senha de um gerente e só navegava;
   o `PrivateRoute` devolvia o Caixa para a Frente de Caixa, sem explicação. Agora, com a senha conferida pelo banco
   (`verificar_senha_admin`, a que já existe), o Relatório abre para aquela pessoa **só naquela visita**: a liberação
   fica na memória da aba, é gasta ao entrar e acaba ao sair; recarregar, trocar de login ou voltar depois pede a
   senha de novo. O Histórico de ações anota quem liberou (`relatorio:liberado`, que aparece como "Relatório" na coluna
   Ação). A janela passou a dizer "Um gerente ou administrador digita o usuário e a senha dele. O Relatório fica
   liberado até você sair dele.", e para a gerência "Outro gerente ou o administrador digita..." (ajuste 2). Sem
   Relatórios no plano, o item mostra o convite do plano, e não o cadeado (ajuste 2).
3. **Aba Acessos.** A aba abria para o Gerente, e a lista vinha de `users`, que o banco só entrega inteira ao
   administrador: o Gerente via uma equipe de uma pessoa só, ele mesmo. A aba passou a ser do administrador, como o
   banco, e para os outros continua dizendo "Acesso restrito a administradores", que passou a ser verdade.
4. **O caminho do Gerente.** O Financeiro e as Notas Emitidas moram na Gestão, que pedia Configurações, que o Gerente
   não tem de fábrica; as rotas abriam para ele, mas o menu não tinha caminho. Agora a Gestão aparece (no menu e na
   rota `/app/admin`) para quem tem Configurações, Financeiro ou Relatórios, e as seções sem permissão própria passam a
   pedir Configurações. O Gerente de fábrica vê nela só **Financeiro, Notas Emitidas e Manuais**.
5. **Exclusão de cliente.** Era um UPDATE direto em `clientes`, que a RLS aceitava do Caixa e do Garçom com Clientes;
   só a tela escondia o botão, a trava do fiado morava só na tela e começava desligada enquanto o histórico carregava
   ou quando ele falhava. Agora a exclusão é a função do banco `excluir_cliente(uuid)` (SECURITY DEFINER, search_path
   fixo, estabelecimento pelo login), que só a gerência ativa no cadastro chama, que confere o fiado no banco e recusa
   com frase de tela. Um gatilho barra o UPDATE direto de quem não é gerência e confere o fiado também no da gerência;
   a linha do cliente não é mais apagada por ninguém. Na ficha, o "Excluir" fica travado enquanto o fiado é conferido,
   e com a leitura falhando a ficha diz que não deu para conferir e não deixa excluir.
6. **Manuais.** Os artigos que descreviam a tela antiga passaram a descrever a nova.

Por que é intuitivo: cada tela mostra só o botão que funciona para quem está logado, e onde falta um, uma frase curta
diz de quem é ("Só o administrador cria, edita e exclui usuários."). O cadeado do Relatório faz o que promete e diz,
antes da senha, quanto tempo vale. O Gerente acha o Financeiro onde o manual manda procurar, no menu Gestão, sem ver
seções que não são dele. Na ficha do cliente, excluir só aparece quando a resposta é certa: enquanto confere, o botão
espera; com fiado ou sem conferência, a ficha explica e oferece "Entendi".

## 2. Fora de escopo
- A regra da função `manage-user` e a RLS de `users` (só ler).
- Publicar a função de borda do Jarvas e rodar a avaliação dele (`scripts/jarvas-avaliacao.mjs`): o ajuste 2 mudou o
  guia das telas (`supabase/functions/_shared/guiaDoSistema.js`), que vai para a IA, e a publicação fica com quem
  integra, com a autorização do dono.
- O celular (`src/pages/mobile/`, rodada 281 em paralelo) e o manual do celular (`celular.js`).
- O delivery.
- Separar a permissão Relatórios do Painel e das Notas Emitidas (decisão de produto, resíduo da rodada 228).
- Recusar no banco a venda fiado para um cliente já excluído (Resíduos).
- As notas de atualização, o backlog, `docs/`, `memory/` e `specs/_loop.md` (do integrador).

## 3. Decisões
- **Pedido do dono**: "Sim" a rodar a TD068 e a TD069 juntas (a TD069 é a rodada 281).
- **Item 2: o cadeado funciona, com prova.** Antes de decidir, conferi se as leituras do Relatório passam pela RLS com
  o token do próprio Caixa. Passam: `vendas`, `venda_itens` e `venda_pagamentos` (`*_all_caixa_up`: caixa, gerente,
  admin), `fechamentos` (`fechamentos_all_caixa_up`) e `comandas_arquivadas` (`comandas_arquivadas_leitura`: todo
  logado da loja) entregam ao Caixa o que as abas que ele vê mostram (Vendas, Delivery, Cancelamentos, Fechamentos).
  As abas que ele não lê pelo banco (`operator_logs`, só gerente e admin) já ficavam fechadas dentro do Relatório para
  quem não é gerência. O Caixa já tinha esses números no aparelho: a Frente de Caixa carrega 90 dias de vendas para
  as comandas fechadas. Abrir a tela não abre dado novo no servidor. Prova: cenário 160, bloco 10.
- **A liberação só na memória da aba.** Um módulo com uma variável (`src/routes/liberacaoDoRelatorio.js`), nunca o
  `localStorage` nem o estado da navegação (que o navegador guarda e devolve ao recarregar). Ela é anotada para o id
  de quem está logado, só depois de `verificar_senha_admin` responder que confere, vale 60 segundos para a rota abrir,
  e a rota a gasta ao entrar.
- **Uma rota própria para o Relatório** (`RotaDoRelatorio`), e não uma opção a mais no `PrivateRoute`: o React
  reaproveita o componente do mesmo tipo entre rotas vizinhas, e a liberação de uma visita iria junto para a tela
  seguinte. A rota guarda, na entrada, para quem a visita foi liberada; o modo estrito do React (monta, desmonta e
  monta de novo) não derruba a visita, e trocar de login com a tela aberta fecha o Relatório para quem entrou.
- **Quem autoriza é gerente ou administrador ativo**, porque é o que `verificar_senha_admin` confere. O guia do Jarvas
  dizia "de quem tem" a permissão; desde o ajuste 2 diz "a senha de outra pessoa, gerente ou admin, abre só aquela
  visita".
- **Item 3: a aba Acessos é do administrador.** O pedido era corrigir o texto para dizer que o gerente vê. Conferi no
  banco: o gerente lê só a própria linha de `users` (`users_select_self`), e o administrador lê a equipe
  (`users_select_admin`). Com o texto trocado, a aba diria ao gerente que mostra a equipe e mostraria só ele. Segui o
  servidor: a aba abre para o administrador, e o texto "Acesso restrito a administradores" passou a ser verdade.
  Prova: cenário 160, bloco 10, e o teste da RelatorioView.
- **Item 4: a Gestão abre pelas permissões das seções.** `PERMISSOES_DA_GESTAO` sai das próprias seções
  (`features/admin/desktop/apoio.jsx`), e o menu lateral e a rota `/app/admin` leem daí, para os dois nunca
  divergirem. O `PrivateRoute` aceita uma lista em que basta uma permissão. Ficha Técnica, Fornecedores, Compras,
  Impostos e Notas de Entrada, que gravam nos cadastros, passaram a pedir Configurações; Configuração Fiscal e
  Feedbacks já pediam. Manuais segue sem permissão própria: quem abre a Gestão lê os manuais.
- **O espelho das rotas nos manuais acompanha.** `TELAS` (`features/manuais/regras/telas.js`) diz que a Gestão abre
  por qualquer uma das três, e o guarda `manuaisRotulosGuard` passou a ler a constante na rota. O artigo de uma seção
  da Gestão que a pessoa não vê (a Ficha Técnica, para o Gerente) mostra "Você ainda não tem acesso à tela...", em vez
  de um "Ir para" que voltaria à grade sem a seção.
- **Item 5: função, gatilho e o fim do DELETE.**
  - `excluir_cliente(uuid)`: gerência ativa no cadastro (`gestao_ativa_no_cadastro() IS NOT TRUE` recusa), mensalidade
    em dia, o cliente do estabelecimento do login, trava a linha (FOR UPDATE) antes de conferir o fiado, apaga os dados
    pessoais e mantém a linha. O já excluído responde `ja_excluido`, sem erro, para a resposta perdida não travar a
    tela. O id de outra loja e o que não existe têm a mesma resposta.
  - `cliente_tem_fiado_em_aberto(uuid)`: a pergunta da tela (receita prevista ou vencida), SECURITY DEFINER, que só
    responde à gerência ativa (NULL para os outros). Definer porque a caixa promovida a gerente, ainda com o token de
    caixa, não enxergaria o fiado pela RLS de `lancamentos`; restrita porque o caixa não lê o fiado, e a pergunta não
    pode ser um atalho.
  - O gatilho `clientes_exclusao_protegida` (BEFORE UPDATE), para usuário comum: mudar `anonimizado` só pela gerência
    ativa, com o fiado conferido; o excluído não muda mais. Por qualquer caminho, marcar como excluído apaga os dados
    pessoais. Decide por `current_user`, como a 20270130 (dentro da função SECURITY DEFINER, `current_user` é o dono),
    e por isso o gatilho não é SECURITY DEFINER.
  - **Por que a gerência continua podendo pelo UPDATE direto**: o pedido diz que a anonimização direta deixa de ser
    possível "para quem não é gerência", e o cenário da rodada 220 (111, bloco 4) prova a limpeza dos eventos do
    Jarvas com o UPDATE da gerência. Com o gatilho, esse caminho passa pela mesma conferência do fiado, então o banco
    garante a regra pelos dois caminhos.
  - **O fim do DELETE**: `clientes_delete_gerencia` deixava a gerência apagar a linha, o que solta o fiado do cliente
    (`ON DELETE SET NULL`). O app nunca apagou cliente. Saiu, e entrou a RESTRICTIVE `clientes_sem_delete`. O
    apagamento de um estabelecimento pelo Console roda como dono e não é afetado.
  - **A data de nascimento** agora sai junto: a tela não a apagava (ela entrou no cadastro na 20261214, depois da
    exclusão).
  - Recusas com código: 42501 (quem não é gerência, mensalidade, excluído), GMK01 (fiado em aberto, código novo da
    família GM), P0002 (cliente de fora). A tela mostra a frase do banco para esses três e a frase geral para o resto.
- **Na ficha**: o fiado só conta como conferido com o histórico carregado e lido sem erro. O "Excluir" fica travado
  enquanto carrega ("Conferindo o fiado do cliente", no title); com a leitura falhando, a janela diz "Não deu para
  conferir se este cliente tem fiado em aberto, então ele não pode ser excluído agora. Feche a ficha e abra de novo
  para tentar." e só oferece "Entendi".
- **Testes dos AdminView**: o dublê de sessão (`setAppMock`) vem com `permissions: {}`. Com as seções pedindo
  Configurações, os três arquivos de teste da Gestão passaram a usar um administrador com Configurações.

## 4. Arquivos
Novos:
- `supabase/migrations/20270330_cliente_so_gerencia_exclui.sql`
- `scripts/cenarios-banco/160-cliente-so-gerencia-exclui.sql`
- `src/lib/clienteSoGerenciaExcluiSqlGuard.test.js`
- `src/routes/RotaDoRelatorio.jsx`, `src/routes/RotaDoRelatorio.test.jsx`, `src/routes/liberacaoDoRelatorio.js`
- `src/features/admin/desktop/AdminViewGestaoDoGerente.test.jsx`
- `specs/tela-e-servidor-concordam.md`

Alterados:
- Usuários: `src/features/configuracoes/desktop/UsuariosTab.jsx`, `UsuariosTab.css`, `UsuariosTab.test.jsx`
- Cadeado e Gestão: `src/app/hooks/useSidebar.js`, `src/components/desktop/sidebar/ModalSenhaRelatorio.jsx`,
  `src/components/desktop/Sidebar.test.jsx`, `src/routes/PrivateRoute.jsx`, `src/routes/PrivateRoute.test.jsx`,
  `src/app/rotas/estabelecimento.jsx` (a rota do Relatório e a da Gestão)
- Acessos: `src/features/relatorios/desktop/RelatorioView.jsx`, `RelatorioView.test.jsx`
- Seções da Gestão: `src/features/admin/desktop/apoio.jsx` (permissões e `PERMISSOES_DA_GESTAO`); os testes
  `AdminView.test.jsx`, `AdminViewLeituraVazia.test.jsx`, `AdminViewPrecosDaNota.test.jsx` (só o usuário do dublê)
- Clientes: `src/features/clientes/dados/clientes.js`, `clientes.test.js`, `desktop/ClienteDetalhe.jsx`,
  `desktop/ClientesView.css`, `desktop/ClientesView.test.jsx`
- Manuais: `src/features/manuais/conteudo/equipe.js`, `relatorios.js`, `financeiro.js`, `fiscal.js`, `estoque.js`,
  `conteudoParte2.test.js`; `src/features/manuais/regras/telas.js`, `telas.test.js`;
  `src/features/manuais/desktop/ArtigoDoManual.jsx`, `Manuais.test.jsx`; `src/lib/manuaisRotulosGuard.test.js`
- Compartilhados, só o trecho desta rodada: `scripts/cenarios-banco/rodar.sh` (a 20270330 na reaplicação) e
  `supabase/schema.sql` (gatilho, funções e a regra de DELETE de clientes)

## 5. Critérios de aceite
1. Quem não é administrador não vê "+ Novo Usuário", "Editar" nem "Excluir", e vê "Só o administrador cria, edita e
   exclui usuários."; o administrador continua com os três; o guia não diz que o Gerente gerencia usuários. Prova:
   `UsuariosTab.test.jsx`, "só o administrador cria, edita e exclui usuários (rodada 280)". **Visto falhando antes**:
   o gerente via o "+ Novo Usuário" e o guia dizia "Gerencia usuários e produtos".
2. Com a liberação dada a ele, o Caixa entra no Relatório; sem ela, volta à Frente de Caixa; sair e voltar pede a
   senha de novo; a liberação é da pessoa; trocar de login fecha; liberação sem uso perde a validade; o modo estrito
   não derruba a visita. Prova: `RotaDoRelatorio.test.jsx` (9 testes). **Visto falhando antes**: com a rota antiga,
   quatro caíram (o Caixa voltava à Frente de Caixa). Mutações conferidas: sem a conferência do id, cai o da troca de
   login; sem gastar a liberação na entrada, cai o de sair e voltar.
3. Com a senha certa, a janela libera, anota no Histórico de ações quem liberou e o Caixa vê o Relatório; com a senha
   errada, nada é liberado e a janela diz por quê; já dentro do Relatório, a senha de novo não deixa liberação sobrando;
   a janela diz quem digita a senha e quanto vale. Prova: `Sidebar.test.jsx`, "relatório pede senha para quem não tem a
   permissão". **Visto falhando antes**: "o Caixa entra no Relatório (o defeito)" caiu sem achar a tela; "sem liberação
   sobrando" caiu com a liberação de pé.
4. O banco entrega ao Caixa, com o token dele, as vendas com itens e pagamentos, os fechamentos e as comandas
   canceladas da loja dele, e não o histórico de ações. Prova: cenário 160, bloco 10.
5. A aba Acessos é do administrador: o gerente e o caixa leem "Acesso restrito a administradores", o administrador vê
   a lista; o banco entrega ao gerente só a linha dele. Prova: `RelatorioView.test.jsx`, "a aba Acessos é do
   administrador", e cenário 160, bloco 10. **Visto falhando antes**: o gerente via a lista.
6. O Gerente de fábrica vê a Gestão no menu (e não as Configurações), e nela só Financeiro, Notas Emitidas e Manuais;
   só Financeiro ou só Relatórios bastam; o Caixa de fábrica não vê a Gestão; o administrador vê todas as seções;
   nenhuma seção que grava nos cadastros aparece sem Configurações. Prova: `Sidebar.test.jsx`, "a Gestão aparece para
   quem tem uma seção dela", e `AdminViewGestaoDoGerente.test.jsx`. **Visto falhando antes**: a Gestão não aparecia ao
   Gerente, e dentro dela ele via também as cinco seções que gravam nos cadastros.
7. A rota abre por uma permissão entre várias. Prova: `PrivateRoute.test.jsx`, "rota que abre por uma permissão entre
   várias". **Visto falhando antes**: com a lista, o conteúdo não abria.
8. O espelho das rotas dos manuais pede o mesmo que as rotas, e o artigo de uma seção da Gestão que a pessoa não vê não
   oferece o botão. Prova: `telas.test.js`, `manuaisRotulosGuard.test.js` ("o mapa das telas dos manuais pede o mesmo
   que as rotas") e `Manuais.test.jsx` ("o artigo de uma seção da Gestão que a pessoa não vê"). **Visto falhando
   antes**: o `TELAS` antigo e o botão "Ir para Ficha Técnica" para o Gerente.
9. A gerente e a administradora ativas excluem o cliente sem fiado, e os dados pessoais saem, a data de nascimento
   junto. Prova: cenário 160, bloco 1. **Visto falhando antes**: sem a migration, o cenário parou em "1. o gerente
   ativo exclui o cliente sem fiado"; e o UPDATE antigo deixava a data de nascimento.
10. O cliente com fiado em aberto (previsto ou vencido) é recusado com a frase da tela; recebido o fiado, sai. Prova:
    cenário 160, bloco 2.
11. O Caixa e o Garçom com Clientes são recusados pela função e pelo UPDATE direto, e as edições comuns do cadastro
    continuam. Prova: cenário 160, bloco 3. **Visto falhando antes**: no banco sem a migration, o UPDATE da caixa
    excluiu um cliente com fiado (1 linha).
12. O rebaixado e o desligado, com o token antigo, não excluem; a caixa promovida, com o token de caixa, enxerga o
    fiado. Prova: cenário 160, bloco 4.
13. A outra loja nunca alcança o cliente, pela função ou pelo UPDATE, e a resposta não revela se ele deve. Prova:
    cenário 160, bloco 5.
14. A gerência pelo UPDATE direto passa pela conferência do fiado; marcar só o `anonimizado` apaga os dados; o excluído
    não volta nem é editado; excluir de novo não é erro; ninguém apaga a linha. Prova: cenário 160, bloco 6. **Visto
    falhando antes**: no banco sem a migration, o DELETE do gerente apagou a linha (1 linha).
15. O visitante não chama nada; a mensalidade bloqueada barra; a pergunta do fiado só responde à gerência. Prova:
    cenário 160, blocos 7 e 8.
16. A exclusão pedida enquanto uma venda fiado do mesmo cliente é gravada espera a venda e recusa. Prova: cenário 160,
    bloco 9.
17. A migration tem a função definer com search_path fixo e guarda IS NOT TRUE, o gatilho sem definer e com
    `current_user`, a pergunta restrita, a RESTRICTIVE de DELETE, os REVOKE, frases sem travessão e o aceite do vigia;
    o guarda pega cada trava tirada. Prova: `clienteSoGerenciaExcluiSqlGuard.test.js`. **Visto falhando antes**: os
    seis testes caíram sem a migration.
18. A ficha trava o "Excluir" enquanto o fiado carrega; com a leitura falhando, diz que não deu para conferir e só
    oferece "Entendi"; o "Sim, excluir" chama `excluir_cliente` e não grava na tabela; a recusa do banco aparece com a
    frase dele. Prova: `ClientesView.test.jsx`, "excluir cliente só com o fiado conferido", e `clientes.test.js`.
    **Visto falhando antes**: os quatro da ficha e três dos dados.
19. Os manuais descrevem o novo: o cadeado vale só na visita, o aviso do menu Gestão, a exclusão só da gerência com o
    fiado conferido, a aba Acessos do administrador e o aviso da aba Usuários. Prova: `conteudoParte2.test.js` (três
    testes reescritos) e `manuaisRotulosGuard.test.js`. **Visto falhando antes**: com os artigos da main, os três
    caíram.
20. Lint, suíte completa, build e cenários de banco limpos. Prova: seção Resultado.

## 6. Edge cases
- **Recarregar o Relatório aberto pelo cadeado**: a memória da aba some, e o Caixa volta à Frente de Caixa.
- **A senha de novo com o Relatório já aberto**: não anota liberação nova (ela abriria a próxima visita sem senha).
- **Liberação anotada e navegação que não aconteceu**: perde a validade em 60 segundos.
- **Trocar de login com o Relatório aberto**: a visita era de outra pessoa; o Relatório fecha.
- **O Caixa liberado no Relatório**: vê Vendas, Delivery, Cancelamentos e Fechamentos; Desempenho, Histórico de ações
  e Acessos continuam com o aviso de acesso restrito.
- **Quem forja a liberação pelo console do navegador**: vê a tela do Relatório com o que o banco já entrega a ele.
  Nenhum dado novo sai do servidor.
- **Gerente com Configurações liberada**: vê todas as seções da Gestão, e na aba Usuários continua sem os botões.
- **Caixa com Relatórios liberado pelo administrador**: vê a Gestão, com Notas Emitidas e Manuais.
- **A Gestão carrega os cadastros para quem não vê as seções deles**: a leitura de `config` é aberta a todo logado da
  loja, como antes; se ela falhar, o aviso da carga aparece também para o Gerente (Resíduos).
- **Cliente já excluído**: excluir de novo responde que está excluído, e a ficha trata como sucesso.
- **Plano sem Relatórios** (ajuste 2): o item mostra o convite do plano no lugar do cadeado; se o plano muda com a
  janela da senha aberta, tocar em "Acessar Relatório" fecha a janela e mostra o convite, sem conferir a senha.
- **A venda fiado gravada depois da exclusão**, com o cliente escolhido antes, entra presa ao cliente excluído
  (Resíduos). A que começou antes é esperada e faz a exclusão recusar (bloco 9).
- **A gerência pelo UPDATE direto e uma venda fiado ao mesmo tempo**: o UPDATE não trava como a função (Resíduos).
- **Mensalidade bloqueada**: a função recusa; o UPDATE direto já era barrado pela RLS.

## 7. Ordem segura de publicação
1. **O app primeiro**, a migration logo depois. Entre os dois, o "Sim, excluir" chama `excluir_cliente`, que ainda
   não existe, e a ficha diz "Não foi possível excluir o cliente agora. Tente de novo." sem apagar nada. Excluir
   cliente é raro, e a janela é curta.
2. A migration `20270330_cliente_so_gerencia_exclui.sql` no SQL Editor (idempotente, termina no aceite do vigia).
   Antes, só lendo e sem dado de cliente: conferir no catálogo que a política `clientes_delete_gerencia` e a função
   `gestao_ativa_no_cadastro()` existem (a 20270313 já aplicada).
3. Na ordem inversa não quebra nada perigoso: o app antigo (o UPDATE direto) passa a ser recusado para quem não é
   gerência, que é o que se quer, e segue funcionando para a gerência, com o fiado conferido.
4. Itens 1 a 4 e 6 são só tela: sobem com o app, sem depender da migration.
5. As notas de atualização ficam com o integrador.

## Resultado (2026-12-23)
- `npm run lint`: limpo.
- `npm test`: 689 arquivos, 11188 testes, todos passando. Numa rodada anterior, com 70 testes da Gestão caindo por
  espera de 1 segundo cada, o `manuaisRotulosGuard` passou dos 5 segundos uma vez; sozinho ele leva 2,7 segundos, e na
  suíte verde passou.
- `npm run build`: limpo.
- `npm run cenarios-banco` (Postgres 16 local, pasta própria da rodada): 2794 conferências passaram, 0 falharam; o
  cenário 160 tem 60, e a 20270330 aplica duas vezes. O cenário 111 (rodada 220), que exclui pelo UPDATE da gerência,
  continua passando.

## Ajuste 1 da revisão (2026-12-24)
O revisor independente pediu dois pontos obrigatórios e quatro menores. Conferi cada um no código.

### Obrigatórios
1. **O Gerente com Relatórios desligado se liberava sozinho.** Confirmado: ele tem a Frente de Caixa, então vê o item
   com cadeado; `verificar_senha_admin` só confere se o usuário digitado é gerente ou administrador ativo da loja, e
   `handleAuthRelatorio` não comparava o usuário digitado com quem está logado. Agora, quando o usuário digitado
   (sem espaços, em minúsculas) é o de quem está logado, a janela recusa (a frase mudou no ajuste 2: "Este é o seu
   usuário. Um gerente ou o administrador digita o usuário e a senha dele.") e nada acontece: a senha nem vai ao banco
   (não gasta tentativa), nenhuma liberação é anotada e o Histórico de ações não registra nada. Escolhi a comparação, e
   não esconder o cadeado da gerência, porque o cadeado continua útil ao Gerente com Relatórios desligado quando outro
   gerente ou o administrador está ao lado. O artigo "Abrir o Relatório" ganhou o passo "A senha é sempre de outra
   pessoa...". O caso que sobra está em Resíduos.
2. **O artigo dos impostos levava o Gerente à Gestão sem Impostos.** Confirmado: a tela do artigo
   `fiscal-impostos-dos-produtos` era `{ rotulo: "Gestão", rota: "/app/admin" }`, sem `secao`, e a trava do
   `ArtigoDoManual` só confere a permissão da seção quando o artigo diz qual é. Agora a tela é
   `{ rotulo: "Impostos", rota: "/app/admin", secao: "impostos" }`: o Gerente lê "Você ainda não tem acesso à tela
   Impostos...", e quem tem Configurações toca em "Ir para Impostos" e cai na seção. A primeira seção do artigo ganhou a
   dica de que Impostos aparece na Gestão para quem tem a permissão Configurações, de fábrica só o Administrador, e o
   que o Gerente faz. A frase do artigo `fiscal-o-que-fica-com-o-contador` (Impostos no menu Gestão) passou a dizer o
   mesmo. Dois testes novos no `conteudoParte2.test.js` pegam o próximo artigo que repetir o erro: todo artigo que leva
   à Gestão e cita uma seção de dentro dela com permissão própria aponta a `secao` (com o rótulo igual ao da seção), e
   todo artigo que cita uma dessas seções diz a permissão que ela pede.

### Menores
3. **O 42501 do próprio Postgres aparecia em inglês na ficha.** Confirmado: a chamada sem sessão recebe "permission
   denied for function excluir_cliente", com o mesmo código das recusas da função. Corrigido do jeito que o resto do app
   já faz (`caixaNoBanco.js`, `movimentoNoBanco.js`): a frase do banco só vai para a tela quando não é texto técnico do
   Postgres (`permission denied`, `violates`, `policy`...); o resto vira "Não foi possível excluir o cliente agora.
   Tente de novo.". Não troquei o código da recusa por um GM novo: mudaria a migration, o cenário 160 e o guarda SQL por
   um caso que o filtro já resolve.
4. **O Caixa esvazia pelo UPDATE comum o cadastro de quem deve.** Não conferi de novo no banco; o revisor provou. Fica
   em Resíduos, como pedido: o pedido manda manter as edições do Caixa.
5. **Mudanças fora do território ao pé da letra** (para o integrador): a rodada mexeu também na rota da Gestão
   (`PERMISSOES_DA_GESTAO` em `src/app/rotas/estabelecimento.jsx`), na lista de permissões do `PrivateRoute`, em
   `src/features/manuais/desktop/ArtigoDoManual.jsx`, em `src/features/manuais/regras/telas.js` e no guarda
   `src/lib/manuaisRotulosGuard.test.js`. Todas são do item 4 e estão na seção Arquivos. Este ajuste mexe ainda em
   `fiscal.js` (artigo que cita estes pontos, dentro do território) e em `src/features/manuais/desktop/Manuais.test.jsx`.
   Na junção, conferir esses arquivos com o que entrou na `main`.
6. **`relatorio:liberado` cru no Histórico de ações.** Confirmado. O arquivo (`src/features/relatorios/desktop/apoio.jsx`)
   estava fora do território; entrou no do ajuste 2, que o corrigiu (critério 31).

### Critérios de aceite do ajuste
21. O Gerente com Relatórios desligado que digita o próprio usuário (com outra caixa de letra) e a senha continua na
    Frente de Caixa, lê a recusa da senha própria (desde o ajuste 2, "Este é o seu usuário. Um gerente ou o
    administrador digita o usuário e a senha dele."), e nada é liberado nem anotado. Prova: `Sidebar.test.jsx`, "o gerente com Relatórios
    desligado não libera o Relatório para si mesmo". **Visto falhando antes**: a mensagem não aparecia (o Relatório
    abria).
22. O artigo dos impostos não oferece ao Gerente o botão, e diz "Você ainda não tem acesso à tela Impostos..."; com
    Configurações, "Ir para Impostos" abre a seção `impostos`. Prova: `Manuais.test.jsx`, "o artigo dos impostos não
    oferece ao Gerente a Gestão sem Impostos" e "com Configurações, o artigo dos impostos abre a seção Impostos".
    **Visto falhando antes**: os dois caíram (o Gerente via "Ir para Gestão"; não havia "Ir para Impostos").
23. Todo artigo da parte 2 que leva à Gestão e cita uma seção de dentro dela com permissão própria aponta a `secao`, e
    todo artigo que cita uma dessas seções diz a permissão que ela pede. Prova: `conteudoParte2.test.js`, "o artigo que
    leva à Gestão para uma seção com permissão própria aponta a seção" e "o artigo que manda a uma dessas seções diz a
    permissão que ela pede". **Visto falhando antes**: o primeiro com `fiscal-impostos-dos-produtos`, o segundo com ele
    e com `fiscal-o-que-fica-com-o-contador`.
24. O manual diz que a senha do cadeado é de outra pessoa. Prova: `conteudoParte2.test.js`, "a senha do cadeado é de
    outra pessoa". **Visto falhando antes**: o artigo não dizia.
25. O 42501 do próprio Postgres, em inglês, vira a frase geral na ficha. Prova: `clientes.test.js`, "o 42501 do próprio
    Postgres, em inglês, vira a frase geral". **Visto falhando antes**: a ficha mostrava "permission denied for function
    excluir_cliente".
26. Lint, suíte completa e build limpos. Prova: Resultado do ajuste 1.

### Resultado do ajuste 1 (2026-12-24)
- `npm run lint`: limpo.
- `npm test`: 689 arquivos, 11195 testes, todos passando (7 novos).
- `npm run build`: limpo.
- `npm run cenarios-banco` (Postgres 16 local, pasta própria do ajuste, apagada no fim): 2794 conferências passaram,
  0 falharam; a 20270330 aplica duas vezes. O ajuste não mexe em SQL; rodei para conferir que nada mudou.
- A `main` continua em `025df102`: a migration 20270330 e o cenário 160 seguem livres.

## Ajuste da revisão (ajuste 2, 2026-12-24)
A revisão de segurança achou três pontos (confirmados com sonda e rebaixados para baixa pelos verificadores), a última
revisão aprovou com dois menores, e o guia do Jarvas ficou pendente. Conferi cada um no código antes de mexer.

### Os pontos
1. **A janela do cadeado tinha o par usuário e senha da tela de entrada** (segurança B-1 e A-01). Confirmado: a senha
   com `autoComplete="current-password"` e sem `name`, o usuário sem `name`. No terminal compartilhado, o navegador
   preenche e oferece salvar a senha do gerente, e com o cadeado liberando de verdade o Caixa abriria o Relatório
   sozinho. Agora o padrão das outras cinco janelas de senha de gerente: a senha com `name="autorizacao-gerente"`,
   `autoComplete="new-password"`, `data-1p-ignore` e `data-lpignore="true"`; o usuário com
   `name="autorizacao-gerente-usuario"`, `autoComplete="off"`, `data-1p-ignore` e `data-lpignore="true"`. O usuário e a
   senha saem do estado da tela logo que a conferência começa, com ou sem acerto, e também na recusa da senha própria
   (a senha digitada ali era a da própria pessoa).
2. **Sem Relatórios no plano, o cadeado gastava a senha e anotava uma abertura falsa** (segurança A-02). Confirmado: o
   `Sidebar.jsx` conferia `guardado` antes de `bloqueadoPorPlano`. Agora o plano vem antes: sem o módulo, o item mostra
   o convite do plano ("Relatório não está no seu plano"), como os outros módulos. E `handleAuthRelatorio`, com o módulo
   desligado, não confere a senha, não anota a liberação, não grava no Histórico de ações, fecha a janela e mostra o
   mesmo convite (cobre a janela que ficou aberta quando o plano mudou).
3. **A recusa da senha própria falava só com o Gerente** (segurança A-03 e menor da revisão). Confirmado: "Peça a outro
   gerente" para o Caixa, que é quem mais usa o cadeado. A frase passou a ser "Este é o seu usuário. Um gerente ou o
   administrador digita o usuário e a senha dele.", e a janela previne o erro: para quem é da gerência
   (`ehGerencia`), o subtítulo diz "Outro gerente ou o administrador digita o usuário e a senha dele. O Relatório fica
   liberado até você sair dele.". Na prática é o Gerente com Relatórios desligado: de fábrica, o administrador tem
   Relatórios e não vê o cadeado. O artigo "Abrir o Relatório" diz que a janela avisa a gerência e que quem digita o
   próprio usuário lê “Este é o seu usuário”. Não pus no artigo o convite do plano: o artigo some da lista sem
   Relatórios no plano (`visiveisNoPlano`), e ninguém leria.
4. **`relatorio:liberado` cru no Histórico de ações** (menor da revisão). `relatorio: { label: "Relatório", color:
   varColor(C.blue) }` em `ACTION_TYPE_META`, o azul das entradas de acesso (`auth`, `config`). Os prefixos `delivery` e
   `cozinha` continuam crus, como antes da rodada; não são desta rodada.
5. **Ficha Técnica e Fornecedores sem a permissão** (menor da revisão). Confirmado: `estoque-ficha-tecnica` e
   `estoque-fornecedores` mandam tocar na seção sem dizer que ela pede Configurações. Os dois ganharam a dica no mesmo
   jeito do artigo de Compras ("aparece na “Gestão” para quem tem a permissão Configurações, por padrão só o
   administrador; se você é gerente e não vê..., peça ao administrador"). A conferência "o artigo que manda a uma
   dessas seções diz a permissão que ela pede" passou a rodar também na parte 1 (`conteudoParte1.test.js`), e caiu
   antes com exatamente esses dois artigos.
6. **O guia das telas do Jarvas e a pergunta pronta da Gestão.** Conferi os guardas: o `guiaDoSistema.test.js` prende o
   hash do guia e das instruções à IA; o `conversaJarvas.test.js` limita o guia a 3.200 caracteres (estava em 3.132) e
   confere que cada nome entre aspas existe no código das telas; o `catalogoPerguntas.test.js` confere que cada
   pergunta de Como usar aponta para um item do guia; o `respostasProntas.js` responde as perguntas prontas com o
   mesmo texto. Os três itens novos:
   - "relatorios": "Sem a permissão, a senha de outra pessoa, gerente ou admin, abre só aquela visita.";
   - "usuarios": começa com "Usuários e permissões, só do administrador:" (a frase "Só o administrador muda
     permissões." do fim saiu, porque o começo já diz);
   - "gestao": "Menu "Gestão": o Gerente vê "Financeiro", "Notas Emitidas" e "Manuais"; "Ficha Técnica",
     "Fornecedores", "Compras", "Impostos", "Notas de Entrada" e "Configuração Fiscal" pedem a permissão
     Configurações.".
   O guia ficou com 3.194 caracteres, dentro do teto, e os hashes do teste passaram a ser os do texto novo, com o
   motivo no comentário. A pergunta `como_gestao` passou de Configurações para Financeiro (o catálogo aceita uma
   permissão só; a escolha e o que ela deixa de fora estão em Resíduos). **Publicar a função de borda não é deste
   ajuste**: fica com quem integra, com a autorização do dono, depois da avaliação do Jarvas.

### Decisões do ajuste 2
- **Limpar os campos também na recusa da senha própria**, e não só depois da conferência no banco: a senha digitada
  ali era a da própria pessoa, e a próxima tentativa é de outra pessoa, que digita os dois campos.
- **Com o plano sem Relatórios, a janela mostra o convite**, em vez de uma frase de erro: é o mesmo convite que o menu
  mostra, e a pessoa entende por que o Relatório não abre.
- **O guia cabe no teto, sem subir o teto**: o teto existe porque o guia vai em toda pergunta paga. Encurtei o item de
  usuários (o "só do administrador" no começo substitui a frase do fim) e escrevi o da Gestão a partir do menu.
- **Financeiro para `como_gestao`**: entre as três permissões que abrem a Gestão, qualquer uma é segura (nenhuma mostra
  a pergunta a quem não abre a Gestão). O painel do Jarvas é só da gerência; de fábrica, o administrador tem as três, e o
  Gerente tem Financeiro e Relatórios. Relatórios é a que o administrador mais desliga (é o caso do cadeado), então
  Financeiro alcança mais gerentes.

### Arquivos do ajuste 2
`src/components/desktop/sidebar/ModalSenhaRelatorio.jsx`, `src/app/hooks/useSidebar.js`,
`src/components/desktop/Sidebar.jsx`, `src/components/desktop/Sidebar.test.jsx`,
`src/features/relatorios/desktop/apoio.jsx` e `apoio.test.jsx` (só a entrada `relatorio`),
`src/features/manuais/conteudo/estoque.js`, `relatorios.js`, `conteudoParte1.test.js`, `conteudoParte2.test.js`,
`supabase/functions/_shared/guiaDoSistema.js` (os três itens e o comentário do hash),
`src/features/jarvas/regras/guiaDoSistema.test.js`, `src/features/jarvas/regras/catalogoPerguntas.js` (só
`como_gestao`) e `catalogoPerguntas.test.js`, e este spec. Sem migration e sem cenário de banco.

### Critérios de aceite do ajuste 2
27. A janela do cadeado não usa o par da tela de entrada: a senha com `name="autorizacao-gerente"`,
    `autocomplete="new-password"`, `data-1p-ignore` e `data-lpignore`; o usuário com `name` próprio,
    `autocomplete="off"`, `data-1p-ignore` e `data-lpignore`. Prova: `Sidebar.test.jsx`, "os campos não são os da tela
    de entrada". **Visto falhando antes**: o campo da senha não tinha `name`.
28. O usuário e a senha saem dos campos e do estado depois da conferência: com a senha errada, com a senha certa e na
    recusa da senha própria. Prova: `Sidebar.test.jsx`, "com a senha errada, o usuário e a senha somem dos campos",
    "com a senha certa, o usuário e a senha também saem do estado da tela" e "o Caixa que digita o próprio usuário".
    **Visto falhando antes**: os campos continuavam preenchidos, e o estado guardava "gil".
29. Sem Relatórios no plano, o Caixa vê o convite do plano e não a janela da senha; com o plano mudando com a janela
    aberta, a senha não é conferida, nada é liberado nem anotado, e o convite aparece. Prova: `Sidebar.test.jsx`, "sem
    Relatórios no plano, o Caixa vê o convite do plano" e "se o plano perde Relatórios com a janela aberta". **Visto
    falhando antes**: a janela da senha abria, e a senha era conferida.
30. A recusa da senha própria serve ao Caixa e ao Gerente ("Este é o seu usuário. Um gerente ou o administrador digita
    o usuário e a senha dele.", sem "outro gerente"), e para a gerência a janela diz "Outro gerente ou o administrador
    digita o usuário e a senha dele."; o manual cita “Este é o seu usuário”. Prova: `Sidebar.test.jsx`, "o Caixa que
    digita o próprio usuário", "para quem é da gerência, a janela diz que a senha é de outro gerente" e "o gerente com
    Relatórios desligado não libera o Relatório para si mesmo"; `conteudoParte2.test.js`, "a senha do cadeado é de
    outra pessoa". **Visto falhando antes**: os quatro.
31. `relatorio:liberado` aparece como "Relatório" no Histórico de ações. Prova: `apoio.test.jsx`, "o Relatório aberto
    pelo cadeado aparece como Relatório". **Visto falhando antes**: o rótulo era "relatorio:liberado".
32. Todo artigo da parte 1 que cita uma seção da Gestão com permissão própria diz a permissão que ela pede. Prova:
    `conteudoParte1.test.js`, "o artigo que manda a uma dessas seções diz a permissão que ela pede". **Visto falhando
    antes**: com `estoque-ficha-tecnica` e `estoque-fornecedores`.
33. O guia do Jarvas diz que a senha do cadeado é de outra pessoa, gerente ou admin, e vale só aquela visita; que
    usuários e permissões são só do administrador; e o que o Gerente vê na Gestão, com o resto pedindo a permissão
    Configurações; e continua dentro do teto, com os nomes citados existindo nas telas. Prova: `guiaDoSistema.test.js`,
    "guia das telas, o que a rodada 280 mudou" (três testes) e os hashes novos; `conversaJarvas.test.js`, "é curto" e
    "cada nome de menu, aba ou botão citado entre aspas existe". **Visto falhando antes**: os três testes novos.
34. A pergunta pronta da Gestão aparece para o Gerente de fábrica e não para o Caixa de fábrica, por uma permissão que
    abre a Gestão. Prova: `catalogoPerguntas.test.js`, "a pergunta da Gestão aparece para o Gerente de fábrica". **Visto
    falhando antes**: o Gerente recebia "permissao".
35. Lint, suíte completa e build limpos. Prova: Resultado do ajuste 2.

### Resultado do ajuste 2 (2026-12-24)
- `npm run lint`: limpo.
- `npm test`: 689 arquivos, 11208 testes, todos passando (13 novos).
- `npm run build`: limpo.
- Cenários de banco: sem banco. O ajuste não mexe em SQL, migration nem cenário.
- `JARVAS_SO_MEDIR=1 node scripts/jarvas-avaliacao.mjs` (sem rede e sem chave): o guia passou de 3.132 para 3.194
  caracteres, 62 a mais em cada pedido à IA, perto de 25 tokens. A avaliação paga não rodou: fica com quem publica a
  função de borda.

## Resíduos (registrados, fora desta rodada)
- **O guia novo do Jarvas ainda não está publicado** (ajuste 2): a função de borda `jarvas-assistente` lê o guia na
  publicação. Até quem integra publicá-la, com a autorização do dono e depois da avaliação
  (`scripts/jarvas-avaliacao.mjs`, perto de um centavo de dólar, ou `JARVAS_SO_CONTAR=1`, de graça), a IA responde com
  o guia antigo; as perguntas prontas do painel já usam o novo, porque o app importa o mesmo arquivo.
- **O guia não cita os Feedbacks da Gestão** (ajuste 2): o guia inteiro tem de caber em 3.200 caracteres
  (`conversaJarvas.test.js`), e com os três itens novos ficou em 3.194. Citar os Feedbacks pede encurtar outro item ou
  subir o teto, que pesa em toda pergunta paga.
- **A pergunta pronta da Gestão abre por uma permissão só** (ajuste 2): o catálogo tem uma permissão por pergunta
  (`motivoDaPerguntaFechada`, em `acessoAoJarvas.js`, lê uma chave). `como_gestao` passou a pedir Financeiro, que o
  Gerente e o administrador têm de fábrica; quem abre a Gestão só por Configurações ou só por Relatórios não a recebe
  (nunca o contrário: Financeiro sempre abre a Gestão). Aceitar uma lista é mexer em `acessoAoJarvas.js` e em
  `respostasProntas.js`, fora do território deste ajuste.
- **`docs/03_REGRAS_DE_NEGOCIO/CLIENTES.md`** (do integrador): registrar que a exclusão é `excluir_cliente`, que o
  banco confere o fiado e que a linha não é mais apagada.
- **A venda fiado para um cliente já excluído**: o caixa com a ficha velha aberta grava o fiado preso a um cliente sem
  nome. Recusar no banco é mexer nas funções de venda.
- **O UPDATE direto da gerência não trava a linha como a função**: uma venda fiado ao mesmo tempo pode passar. O app
  usa a função; o caminho direto existe só pela API.
- **O aviso da carga da Gestão** aparece para o Gerente quando a leitura dos cadastros falha, mesmo sem ele ver as
  seções desses cadastros (`AdminView.jsx`, fora do território).
- **Quem libera o Relatório não precisa ter a permissão Relatórios**: basta ser gerente ou administrador ativo, e não
  ser quem está logado (ajuste 1). Um Gerente com Relatórios desligado no cargo ainda libera para o Caixa o que ele
  mesmo não abre, e outro gerente libera para ele, que então vê também as abas da gerência (Desempenho e Histórico de
  ações), porque o Relatório decide essas abas pelo cargo. Fechar isso é fazer `verificar_senha_admin` conferir a
  permissão Relatórios de quem autoriza (mexe numa função usada pelo cancelamento, pela sangria e pelo estoque), ou
  esconder o cadeado de quem é da gerência; decisão do dono.
- **As edições comuns deixam o Caixa esvaziar o cadastro de quem deve** (ajuste 1, revisão): o Caixa, e o Garçom com
  Clientes, podem apagar pelo UPDATE comum o nome (trocando por outro), o telefone, o documento, o endereço e o
  nascimento de um cliente com fiado em aberto, sem marcar `anonimizado`. O revisor provou num Postgres local com o
  token da caixa (nome "x" e o resto vazio, com o fiado de R$ 30 preso ao cadastro). É o efeito do defeito 2 da
  migration por outro caminho. O pedido mandou manter as edições do Caixa; fechar isso (por exemplo, recusar apagar
  nome e telefone de cliente com fiado em aberto para quem não é gerência) é decisão do dono.
- **A coluna `anonimizado` na INSERT**: quem cadastra pode criar um cliente já marcado como excluído. Não exclui
  ninguém, e ficou como estava.
