# Só quem tem a permissão Relatórios libera o Relatório para o Caixa (rodada 312)

## 1. Escopo
Decisão do dono (2026-12-26). Pergunta: "Quem libera precisa ter a permissão Relatórios?" Resposta: "Sim, só com
Relatórios". Quem digita a senha no cadeado do Relatório tem de ter a permissão Relatórios; ser gerente ou
administrador ativo da loja não basta mais. Cancelamento, sangria, desconto e estoque continuam como estão.

Antes: o cadeado (rodada 280, `specs/tela-e-servidor-concordam.md`) conferia o usuário e a senha pela
`verificar_senha_admin`, que só pergunta se o usuário digitado é gerente ou administrador ativo da loja do login. O
gerente com Relatórios desligado pelo administrador (no cargo, em "Permissões por cargo", ou só no cadastro dele, em
"Acesso deste funcionário") continuava liberando o Relatório para o Caixa.

O que muda:

1. **Banco.** Uma função própria do cadeado, `verificar_senha_relatorio(p_usuario, p_senha)`, na migration
   `20270425_relatorio_so_quem_tem_a_permissao.sql`. Ela faz o que a `verificar_senha_admin` faz com o usuário (mesma
   loja do login, cadastro ativo, cargo gerente ou admin, a mesma tabela de tentativas, o mesmo limite, o mesmo
   bloqueio e a mesma recusa para a senha errada) e ainda lê a permissão Relatórios do cadastro, na hora, como o app
   calcula. Responde `liberado`, `sem_permissao` (a senha confere, a permissão não) ou `senha_incorreta` (todo o
   resto). A `verificar_senha_admin` não muda.
2. **App.** O cadeado (`useSidebar.js`) chama a função nova por `verificarSenhaDoRelatorio`
   (`src/features/sessao/dados/adminAuth.js`). Com a senha certa de quem não tem a permissão, a janela diz **"Esta
   pessoa não tem a permissão Relatórios. Peça a quem tem, ou ao administrador."**; a senha errada continua com
   "Usuário, senha ou permissão incorretos.". O subtítulo da janela passou a dizer quem digita: **"Um gerente ou
   administrador com a permissão Relatórios digita o usuário e a senha dele. O Relatório fica liberado até você sair
   dele."**, e para a gerência **"Outro gerente ou o administrador, com a permissão Relatórios, digita o usuário e a
   senha dele. ..."**.
3. **Manuais e guia do Jarvas.** O artigo "Abrir o Relatório" (`relatorios.js`), o cargo Caixa e a lista "Quando o
   sistema pede" (`equipe.js`) e o item "relatorios" do guia das telas (`guiaDoSistema.js`) dizem que a senha é de
   quem tem a permissão Relatórios.

Tudo o que a rodada 280 fez continua: não liberar para si mesmo, campos com o autocomplete da autorização de gerente,
o plano antes do cadeado, a senha apagada da tela depois da conferência, a liberação só naquela visita e o Histórico
de ações anotando quem liberou.

Por que é intuitivo: a janela diz, antes de alguém digitar, de quem é a senha que abre o Relatório. Se a pessoa
certa de cargo, mas sem a permissão, digita a própria senha certa, a janela não responde "senha incorreta", que a
faria tentar de novo a mesma senha: diz o que falta e a quem pedir.

## 2. Fora de escopo
- A `verificar_senha_admin` e quem a usa no cancelamento, na sangria, no desconto e no estoque (a
  `autorizador_pela_senha` e a `estoque_autorizador_pela_senha` também não mudam).
- Regras de acesso (policies) de tabelas: outra sessão está na TD072. O Relatório continua lendo com o token de quem
  está logado.
- Clientes e vendas (rodada 313), `src/pages/mobile` e `src/features/comandas` (rodada 314), e o delivery.
- Publicar a função de borda do Jarvas e rodar a avaliação dele (`scripts/jarvas-avaliacao.mjs`): o guia das telas vai
  para a IA, e isso fica com quem integra, com a autorização do dono.
- Aplicar a migration em produção.
- As notas de atualização, o backlog, `docs/`, `memory/`, `.full-auto/` e `specs/_loop.md` (do integrador).

## 3. Decisões
- **Uma função própria, e não um parâmetro novo na `verificar_senha_admin`.** Ela é chamada pelo app em outras
  janelas e é a referência das conferências do cancelamento e da sangria; um parâmetro a mais mudaria a assinatura e
  exigiria `DROP FUNCTION` dela. A função nova não encosta nela.
- **Linha a linha da `verificar_senha_admin` vigente (20270210), ramo do usuário.** O mesmo `SECURITY DEFINER`, o
  mesmo `search_path = public, auth, extensions`, a mesma linha de tentativas criada antes da conferência e travada
  (`FOR UPDATE`), o mesmo limite de 5 falhas por minuto por login, a mesma frase de muitas tentativas (o único
  `RAISE`), o mesmo acerto que não apaga as falhas (TD043) e os mesmos candidatos (`username = lower(trim(...))`,
  `active`, `role IN ('admin', 'gerente')`, `tenant_id = tenant_atual_id()`). A guarda confere os trechos contra a
  vigente.
- **A permissão Relatórios é a efetiva, como o app calcula** (`mesclarPermissoes`, `src/constants/roles.js`): a do
  funcionário (`users.permissions`) quando a chave existe, senão a do cargo nesta loja (`role_permissions`), senão o
  padrão do cargo (gerente e admin com Relatórios; a guarda confere contra o `roles.js`). Só `true` vale sim. É a
  mesma leitura da `estoque_autorizador_pela_senha` (20270211) para a permissão Estoque. Lida do cadastro, na hora;
  nada vem do token.
- **O administrador conta como tendo, salvo a exceção no cadastro dele.** No app, só Configurações é fixa do cargo
  administrador; o "Acesso deste funcionário" pode desligar Relatórios de um administrador, e aí ele não vê o
  Relatório. O banco segue o app: o administrador com Relatórios desligado no cadastro não libera (bloco 5).
- **Três respostas em texto, e a recusa volta como resposta, não como erro.** Um `RAISE` desfaria a falha contada e o
  limite deixaria de valer por aqui (a mesma regra da rodada 207 em diante).
- **`sem_permissao` só com a senha certa.** Para a senha errada, o usuário que não existe, o cadastro inativo, o
  caixa, o garçom e outra loja, a resposta é uma só, `senha_incorreta`. Dizer `sem_permissao` não revela mais do que
  hoje: a `verificar_senha_admin(senha, usuario)` já é chamável por qualquer login da loja e já confirma, a quem sabe
  a senha, que ela é de um gerente ativo. E sem essa resposta a tela diria "senha incorreta" a quem digitou a senha
  certa.
- **Toda resposta que não libera conta como falha, a `sem_permissao` também** (o molde do estoque, cenário 102,
  bloco 15). Intercalar senhas certas sem a permissão não escapa do limite.
- **O tempo da resposta não diz quem existe.** Antes, o usuário que não é candidato voltava sem conferir senha nenhuma
  (mais depressa que o que existe, que passa pelo bcrypt). A função nova gasta, nesse caso, uma conferência à toa com
  o custo do Supabase Auth (`crypt(p_senha, gen_salt('bf', 10))`). A `verificar_senha_admin` segue com a diferença
  (Resíduos).
- **Senha vazia, usuário vazio e sem login**: recusa sem conferir nem contar, como a senha vazia na
  `verificar_senha_admin`.
- **Quem chama**: só `authenticated` (`REVOKE` de `PUBLIC` e `anon`; o padrão do Supabase daria `EXECUTE` ao `anon`).
- **App, sem recuo para a função antiga.** Sem a função no banco (o app publicado antes da migration), a chamada volta
  com erro, e a janela diz "Não foi possível validar a senha agora. Tente de novo em instantes." sem liberar nada
  (falha fechada). Voltar para a `verificar_senha_admin` nesse caso reabriria o caminho que esta rodada fecha.
- **A recusa do banco vem antes da frase da permissão**: muitas tentativas e sem internet aparecem como antes, porque
  dizem o que fazer.
- **A `verificarSenhaUsuario` ficou** em `adminAuth.js`, sem uso: o território desta rodada pedia só a chamada nova
  (Resíduos).
- **Guia do Jarvas**: o teto do guia é de 3200 caracteres e ele estava com 3194. O item "relatorios" trocou "a senha
  de outra pessoa, gerente ou admin," por "a senha de um gerente ou admin que a tem" (quem não tem a permissão nunca é
  a mesma pessoa que a tem, então "outra pessoa" segue dito). O guia ficou com 3192; os dois hashes do
  `guiaDoSistema.test.js` passaram a ser os do texto novo.
- **A guarda da sangria** (`src/lib/sangriaComAutorizacaoSqlGuard.test.js`, rodada 208) lista de propósito as funções
  que usam a tabela de tentativas e confere que nenhuma apaga as falhas no acerto. A função nova entrou na lista, como
  a do estoque entrou na rodada 209. É o único arquivo fora do território (ver o resumo da rodada).

## 4. Arquivos
- `supabase/migrations/20270425_relatorio_so_quem_tem_a_permissao.sql` (nova)
- `supabase/schema.sql` (só o trecho da função nova, na lista de funções)
- `scripts/cenarios-banco/196-relatorio-so-quem-tem-a-permissao.sql` (novo) e `scripts/cenarios-banco/rodar.sh` (só a
  linha da reaplicação da 20270425)
- `src/features/sessao/dados/adminAuth.js` (`verificarSenhaDoRelatorio`) e `adminAuth.test.js`
- `src/app/hooks/useSidebar.js` (só o cadeado)
- `src/components/desktop/sidebar/ModalSenhaRelatorio.jsx` (o subtítulo)
- `src/components/desktop/Sidebar.test.jsx`
- `src/lib/relatorioSoQuemTemAPermissaoSqlGuard.test.js` (novo)
- `src/lib/sangriaComAutorizacaoSqlGuard.test.js` (a lista das funções que usam a tabela de tentativas)
- `src/features/manuais/conteudo/relatorios.js`, `src/features/manuais/conteudo/equipe.js` e
  `src/features/manuais/conteudo/conteudoParte2.test.js`
- `supabase/functions/_shared/guiaDoSistema.js` (só o item "relatorios" e o comentário do topo) e
  `src/features/jarvas/regras/guiaDoSistema.test.js`
- `specs/relatorio-so-quem-tem-a-permissao.md` (este)

## 5. Critérios de aceite
1. O defeito: a `verificar_senha_admin` aceita a senha da gerente sem Relatórios, e a função nova recusa com
   `sem_permissao`. Prova: bloco 1 do cenário 196; **visto falhando antes**, com a migration fora ("FALHOU: 196.1 a
   verificar_senha_relatorio recusa a gerente sem Relatórios", e "ok: 196.1 a verificar_senha_admin aceita a gerente
   sem Relatórios (o defeito do cadeado)").
2. Liberam: o gerente com Relatórios pelo padrão do cargo, o gerente com Relatórios ligado na exceção dele, o
   administrador, e o usuário digitado com espaços e letras maiúsculas; liberar não conta falha. Prova: bloco 2.
3. A gerente com Relatórios desligado na exceção dela é recusada com `sem_permissao`, que conta falha; a senha errada
   dela é só `senha_incorreta`. Prova: bloco 3.
4. O cargo Gerente sem Relatórios na loja recusa o gerente que segue o cargo; a exceção que liga vence o cargo; o
   administrador não muda; o cargo de outra loja não vale aqui; só `true` na matriz vale como a permissão. Prova:
   bloco 4.
5. O administrador com Relatórios desligado no cadastro é recusado com `sem_permissao`, como o app calcula. Prova:
   bloco 5.
6. A mesma resposta, `senha_incorreta`, contando falha, para: senha errada, usuário que não existe, gerente inativo,
   caixa e garçom (mesmo com Relatórios na exceção), gerente de outra loja com a senha certa, a própria caixa; e a
   caixa da outra loja não libera com a senha do gerente desta (e libera com a do gerente dela). Prova: bloco 6.
7. Senha vazia ou nula, usuário vazio ou nulo, e sem login: recusa sem contar falha; o visitante (`anon`) não chama.
   Prova: bloco 7.
8. O limite: cinco falhas pela função nova bloqueiam a sexta, mesmo com a senha certa; o bloqueio vale também na
   `verificar_senha_admin`, e as falhas dela bloqueiam a nova; o acerto não apaga as falhas; a `sem_permissao` é uma
   falha; vencida a janela de um minuto, a senha certa volta a liberar. Prova: bloco 8.
9. O catálogo: `SECURITY DEFINER`, `VOLATILE`, devolve texto, `search_path` fixo, uma assinatura só, só
   `authenticated` executa. Prova: bloco 9.
10. A `verificar_senha_admin` e as conferências do cancelamento, da sangria e do estoque continuam iguais: o corpo da
    `verificar_senha_admin` é o da 20270210; 19 respostas (com as falhas contadas) das três funções, para gerentes com
    e sem Relatórios, administradores, caixa, inativo, outra loja e senha errada, são as mesmas antes e depois de a
    20270425 ser aplicada; a gerente sem Relatórios continua autorizando os três; e a 20270425 só acrescenta a função
    nova ao catálogo de funções e regras de acesso. Prova: bloco 10.
11. A migration aplica duas vezes sem erro. Prova: "a migration 20270425_relatorio_so_quem_tem_a_permissao aplica de
    novo sem erro".
12. O SQL só cria a função (nada mais é criado, trocado ou apagado), tem o cabeçalho e as permissões do padrão, o
    limite e a falha copiados da `verificar_senha_admin` vigente, os mesmos candidatos, a leitura da permissão igual à
    do app (com o padrão do `roles.js`), as três respostas com a falha contada em toda recusa, a conferência à toa
    para o usuário que não é candidato, a frase sem travessão nem emoji, e a `verificar_senha_admin` vigente
    continua a da 20270210. Prova: `relatorioSoQuemTemAPermissaoSqlGuard.test.js` (13 testes, **vistos falhando
    antes**, sem a migration; mutações conferidas: um GRANT a mais, a leitura da permissão do funcionário apagada e a
    falha contada só na senha errada, cada uma pega).
13. O app chama a função nova com o usuário e a senha, libera só com `liberado`, marca a falta de permissão só com
    `sem_permissao`, recusa qualquer outra resposta, e mostra o aviso de muitas tentativas, a falta de internet e a
    falha sem texto técnico (inclusive a função que ainda não existe). Prova: os seis testes de
    `verificarSenhaDoRelatorio` em `adminAuth.test.js` (escritos depois da chamada; a mutação `ok: !!data` derruba
    dois deles).
14. A janela: com a senha certa de quem não tem Relatórios, diz "Esta pessoa não tem a permissão Relatórios. Peça a
    quem tem, ou ao administrador.", não libera, não anota no Histórico, esvazia os campos e põe o foco no Usuário; o
    aviso de muitas tentativas tem precedência; o cadeado não chama mais a conferência antiga; o subtítulo diz que
    quem digita tem a permissão Relatórios (para o Caixa e para a gerência). Os testes da rodada 280 seguem passando
    com a chamada nova. Prova: `Sidebar.test.jsx`, "Sidebar, relatório pede senha para quem não tem a permissão";
    **vistos falhando antes** (8 testes caíram com o hook ainda na `verificarSenhaUsuario`).
15. Os manuais e o guia do Jarvas dizem que a senha do cadeado é de quem tem a permissão Relatórios, e o artigo cita a
    frase da recusa. Prova: "o cadeado só abre com a senha de quem tem a permissão Relatórios, e o manual diz" em
    `conteudoParte2.test.js` e "relatórios: a senha é de um gerente ou admin que tem a permissão" em
    `guiaDoSistema.test.js`, **vistos falhando antes**; o teto de 3200 caracteres do guia em `conversaJarvas.test.js`.
16. Lint, suíte completa, build e cenários de banco limpos. Prova: seção Resultado.

## 6. Edge cases
- **Gerente com Relatórios que digita a própria senha logado como ele mesmo**: ele já vê o Relatório sem cadeado; se
  o cadeado aparecer (Relatórios desligado), a janela recusa antes de ir ao banco ("Este é o seu usuário"), como na
  rodada 280.
- **A permissão mudou depois de o Caixa abrir a janela**: o banco lê o cadastro na hora da conferência; vale o que
  está gravado naquele momento.
- **Administrador com Relatórios desligado no cadastro**: não libera, e a janela diz que falta a permissão.
- **Cargo de outra loja sem Relatórios**: não muda nada nesta loja.
- **Matriz ou exceção com um valor que não é `true`** (gravado fora do app, por exemplo `"sim"` ou `1`): o banco conta
  como sem a permissão (só `true` vale), enquanto o app, que lê com `!!`, contaria como tendo. O app só grava `true` e
  `false`; a diferença só aparece com dado gravado à mão, e cai do lado mais fechado.
- **Muitas tentativas**: o bloqueio é por login de quem pede (o Caixa), somado com as outras janelas de senha de
  gerência. Cinco senhas certas sem a permissão no mesmo minuto também bloqueiam o Caixa por um minuto, inclusive no
  cancelamento e na sangria.
- **Quem forja a liberação pelo console do navegador**: como na rodada 280, vê a tela do Relatório com o que o banco
  já entrega ao token dele. Nenhum dado novo sai do servidor; esta rodada muda quem autoriza, não o que o Caixa lê.
- **App publicado antes da migration**: a janela diz que não foi possível validar a senha e não libera.

## 7. Ordem segura de publicação
1. **A migration primeiro.** `20270425_relatorio_so_quem_tem_a_permissao.sql` no SQL Editor (idempotente, termina no
   aceite do vigia). Ela só cria uma função, que o app de hoje não chama: nada muda para ninguém até o deploy. Antes,
   só lendo: conferir no catálogo que a `verificar_senha_admin` em produção é a da 20270210 e que `role_permissions`
   e `users.permissions` existem.
2. **O app depois.** Na ordem inversa, o cadeado diz "Não foi possível validar a senha agora" e não libera, até a
   migration ser aplicada (falha fechada; o resto do sistema não é afetado).
3. A função de borda do Jarvas (o guia das telas mudou): avaliação e publicação com quem integra, com a autorização do
   dono. Sem publicar, o Jarvas segue dizendo, por um tempo, que a senha é de "outra pessoa, gerente ou admin".
4. As notas de atualização ficam com o integrador.

## Resultado (2026-12-26)
- `npm run lint`: limpo.
- `npm test`: suíte completa passando (números no resumo da rodada).
- `npm run build`: limpo.
- `npm run cenarios-banco` (Postgres local da rodada): todas as conferências passando, com as 52 do cenário 196 e a
  20270425 aplicando de novo sem erro.

## Resíduos (registrados, fora desta rodada)
- A `verificar_senha_admin` responde mais depressa para o usuário que não é gerente ou admin ativo da loja do que
  para o que é (não passa pelo bcrypt). O limite de 5 por minuto deixa isso lento, mas o tempo ainda diz quem existe.
  Corrigir é mexer nela, o que esta rodada não podia.
- A `verificarSenhaUsuario` em `adminAuth.js` ficou sem uso, e o comentário de `src/routes/liberacaoDoRelatorio.js`
  ainda cita a `verificar_senha_admin` como a conferência do cadeado. Os dois estavam fora do território.
- A liberação continua só na memória da aba (rodada 280): a permissão de quem libera é conferida no banco, mas a
  abertura da tela é do app, e o que o Caixa lê é o que a RLS já entrega a ele.

## Integração (2026-12-26)
- **Segurança A-01 (baixa):** a recusa de quem digita o próprio usuário passou a dizer, como o subtítulo, que quem
  digita tem a permissão Relatórios: "Este é o seu usuário. Um gerente ou o administrador com a permissão Relatórios
  digita o usuário e a senha dele." Testes da tela e do manual vistos falhando antes.
- **Tempo de resposta (menor da revisão):** a conferência à toa para quem não existe usa custo 10 no bcrypt, o do
  Supabase Auth. A igualdade de tempo só vale quando o hash guardado também tem custo 10; conta criada por SQL com
  outro custo responde em tempo diferente. Nenhuma prova automática cobre isso (o cenário cria os usuários com custo 6
  e não mede tempo).
- **Abas abertas (menor da revisão):** a aba aberta antes do deploy continua com o código antigo, que chama a
  `verificar_senha_admin`, até recarregar. Nessa janela, o gerente sem Relatórios ainda libera naquela aba. A regra
  vale na loja inteira depois que as abas recarregarem.
- **Ordem (menor da revisão):** a migration entra antes do merge na `main`, porque o merge publica o app na hora.
  Conferido só lendo antes: a `verificar_senha_admin` da produção é a da 20270210 (corpo `44dc2e10`), as tabelas
  `role_permissions` e `senha_admin_tentativas` e a coluna `users.permissions` existem, e a `verificar_senha_relatorio`
  ainda não existe.
- A linha da 20270425 em `rodar.sh` foi para o fim da lista, que agora segue a ordem de entrada na `main`.
