# TD035, cancelar venda com a senha do gerente conferida no servidor

## 1. Escopo
Cancelar uma venda fechada continua pedindo motivo e a senha de gerente ou admin na mesma janela, com os
mesmos textos. O que muda é onde a senha é conferida: no banco, na mesma função que cancela a venda e os
lançamentos dela no Financeiro, num passo só, `cancelar_venda_fechada(venda, motivo, senha)`. A função
confere cargo, estabelecimento, mensalidade, motivo, a venda e a senha (com o mesmo limite de tentativas
de antes) e só então cancela. O gatilho `venda_so_cancelamento` passa a recusar que usuário comum mexa direto
na tabela em qualquer campo de cancelamento (cancelar, ou reescrever a trilha), e um gatilho novo no INSERT
recusa a venda que já nasce cancelada. Senha incorreta e "muitas tentativas" continuam aparecendo no campo
da senha. A devolução de estoque, a consulta da nota fiscal e os avisos da janela "Venda cancelada"
continuam iguais; a contagem de lançamentos cancelados pela função alimenta o aviso do Financeiro.

## 2. Fora de escopo
- Devolver o estoque dentro da função, que o TD035 cita ("cancele a venda inteira, venda, lançamentos e
  estoque"): o estoque continua sendo devolvido pelo app depois do cancelamento, como na rodada 180. Levar a devolução para dentro da função mexe nas regras de
  composição de combo e de conversão de unidade, que hoje moram no app.
- Mensagem própria para "sem internet" no cancelamento: sem rede a janela mostra o aviso geral ("Não foi
  possível cancelar a venda. Tente novamente."), e não mais o "Sem internet" no campo da senha.
- Aplicar a migration no Supabase e atualizar backlog, notas de atualização e histórico do loop: ficam com
  o dono e com a integração da rodada.

## 3. Origem e decisões que este item honra
- Rodada 205. Item TD035 de `docs/09_BACKLOG/tech-debt.md` (risco residual da revisão de segurança de
  2026-12-17). Pedido do dono no loop: "Continue".
- Confirmado antes da correção, no banco montado pelos cenários: com o login do caixa, sem senha nenhuma,
  `UPDATE public.vendas SET cancelada = true ...` cancelou a venda (primeira conferência do cenário 94
  caiu com "FALHOU: 1. o caixa, direto na tabela, não cancela a venda sem a senha do gerente"). A regra
  `vendas_all_caixa_up` (20260722) deixa o caixa alterar a venda, e o gatilho `venda_so_cancelamento`
  (20270109) deixa os quatro campos de cancelamento mudarem.
- Conferido que nenhum outro caminho do app grava `vendas.cancelada`: só `marcarVendaCancelada`
  (`src/features/caixa/dados/vendas.js`), chamado só por `cancelarVendaFechada`. A fila offline não tem
  operação de cancelamento, o celular não cancela venda fechada, e `registrar_venda_completa` não grava a
  coluna.
- CLAUDE.md: tela não fala com o Supabase direto (a chamada nova fica em `dados/`), segurança
  multi-tenant (tudo recortado por `tenant_atual_id()`), `SECURITY DEFINER` só onde precisa e com
  `search_path` fixo, `REVOKE` de `PUBLIC` e `anon`, migration idempotente que termina avisando o vigia.
- Decisões tomadas aqui:
  - **A senha errada devolve a recusa, não levanta erro.** O pedido falava em recusar com código próprio.
    Mas `verificar_senha_admin` conta a falha numa tabela, e um erro desfaz a chamada inteira no PostgREST,
    a contagem junto: o limite de 5 tentativas por minuto deixaria de valer para quem chama por aqui, e a
    função viraria um jeito de testar senhas sem limite. Visto no banco dos cenários: com a variante que
    levanta erro, cinco senhas erradas seguidas e a sexta, certa, cancelaram a venda; com a função
    entregue, a sexta recebe "Muitas tentativas". Por isso a senha errada devolve
    `{"cancelada": false, "recusa": "senha_incorreta", "mensagem": "Senha incorreta. Apenas admin ou
    gerente pode cancelar vendas."}`; o código próprio é o campo `recusa`.
  - **A senha é a última conferência.** Cargo, mensalidade, motivo e venda vêm antes, e a recusa deles
    não gasta tentativa.
  - **Recusas com código**: 42501 para cargo sem permissão e estabelecimento bloqueado; 22023 para motivo
    vazio ou com mais de 200 letras (o teto da caixa de texto da janela, e o guard confere que os dois são
    iguais); P0002 para venda que não existe neste estabelecimento (a de outro cai aqui, sem dizer que
    existe); GMC01 para venda já cancelada; o aviso de muitas tentativas sobe como `verificar_senha_admin`
    levanta.
  - **A função chama `cancelar_lancamentos_da_venda`** depois de marcar a venda, na mesma transação, em
    vez de repetir o UPDATE dos lançamentos. As regras ficam num lugar só.
  - **Quem cancelou vem do login** (o nome do cadastro, ou o usuário quando o nome está vazio), e a hora é
    a do banco, como na 20270202.
  - **O gatilho decide por `current_user`, não por `auth.role()`.** Dentro da função, que roda como dono,
    o token continua dizendo `authenticated`, mas `current_user` é o dono, e é assim que ela passa. A
    função do gatilho continua sem `SECURITY DEFINER` (molde da 20270130). Servidor e dono do banco
    continuam corrigindo direto.
  - **Banco sem a 20270203**: a chamada volta com PGRST202 ou 42883, e o app faz o caminho de antes
    (`verificarSenhaAdmin`, UPDATE em `vendas` e `cancelarLancamentosDaVenda`). O merge não depende da
    ordem de aplicação.
  - **No app, a recusa da senha volta com `code`** `senha_incorreta` ou `senha_nao_verificada`, e a
    janela mostra no campo da senha; a venda já cancelada (GMC01) vira a janela "Venda cancelada" e a
    mensalidade atrasada tem frase própria (ajuste da revisão, abaixo); qualquer outra recusa continua no
    aviso geral e é reportada (`reportarFalha`), menos falha de rede. A frase da senha recusada é uma constante só
    (`SENHA_RECUSADA_NO_CANCELAMENTO`), e o guard confere que o banco devolve a mesma.

## 4. Arquivos afetados
- `supabase/migrations/20270203_cancelar_venda_com_autorizacao.sql` (nova)
- `src/features/caixa/dados/vendas.js` (`cancelarVendaNoBanco`, a chamada da função)
- `src/features/caixa/dados/caixa.js` (`funcaoAindaNaoExiste` passa a ser exportada)
- `src/features/caixa/regras/avisosDoCancelamento.js` (a frase da senha recusada e os códigos de recusa
  da senha)
- `src/context/CaixaProvider.jsx` (`cancelarVendaFechada` recebe a senha e cancela pela função, com o
  caminho de antes quando ela não existe)
- `src/app/hooks/useSidebar.js` (deixa de conferir a senha antes e mostra a recusa no campo da senha)
- `scripts/cenarios-banco/94-cancelar-venda-com-autorizacao.sql` (novo) e `scripts/cenarios-banco/rodar.sh`
  (reaplica a migration nova)
- Testes: `src/lib/cancelarVendaComAutorizacaoSqlGuard.test.js` (novo),
  `src/context/AppContext.vendaCancelamento.test.jsx`, `src/components/desktop/Sidebar.test.jsx`,
  `src/features/caixa/regras/avisosDoCancelamento.test.js` (ajuste da revisão)

## 5. Critérios de aceite
1. Pelo servidor, o caixa não cancela mais a venda direto na tabela, e o servidor e o dono do banco
   continuam corrigindo. Prova: "1. o caixa, direto na tabela, não cancela a venda sem a senha do gerente
   (o defeito)", "3. o caixa continua sem cancelar direto na tabela" e "5. o dono do banco continua
   corrigindo direto na tabela", no cenário 94.
2. Com a senha de gerente, a função cancela a venda (motivo sem espaços nas pontas, nome de quem está
   logado, hora do banco) e os lançamentos de venda dela, num passo só, e devolve quantos lançamentos
   cancelou; o manual e os de outra loja não mudam. Prova: bloco 1 e bloco 5 do cenário 94.
3. Senha errada (inclusive a do próprio caixa e a de gerente de outra loja) devolve a recusa com a frase da
   janela, não muda nada e fica contada; na sexta tentativa no mesmo minuto nem a senha certa passa. Prova:
   blocos 2 e 4 do cenário 94.
4. A função recusa o garçom, a venda de outra loja, a venda que não existe, a já cancelada, o motivo vazio
   ou longo demais, o login sem estabelecimento, a loja bloqueada e o visitante, sem mudar nada e sem gastar
   tentativa. Prova: bloco 3 do cenário 94.
5. O app cancela pela função com motivo e senha, num passo só, sem conferir a senha à parte e sem UPDATE
   direto em `vendas` ou `lancamentos`; a contagem da função alimenta o aviso do Financeiro. Prova: "cancela
   a venda pela função do banco, com o motivo e a senha, num passo só", "o caixa cancela a venda cobrada e o
   lançamento dela, e não sobra pendência", "venda cobrada sem nenhum lançamento cancelado pela função vira
   pendência e a janela avisa" e "venda que não cobrou nada não tem lançamento, e zero linhas não é
   pendência".
6. Senha incorreta e muitas tentativas aparecem no campo da senha, a janela continua aberta e nada é
   cancelado; outra recusa do banco vai para o aviso geral e é reportada. Prova: "senha errada não cancela
   nada e volta como erro da senha, com a frase da janela", "muitas tentativas volta como erro da senha, com
   o aviso do banco", "recusa do banco (cargo, outro estabelecimento) não marca a venda e é reportada", e na
   janela "senha incorreta: o aviso aparece no campo da senha e a janela continua aberta", "muitas
   tentativas: ..." e "outra recusa do banco aparece no aviso geral, não no campo da senha".
7. Sem a função no banco, o app faz o caminho de antes, com a senha conferida antes de mexer na venda.
   Prova: o bloco "cancelarVendaFechada sem a função nova no banco (caminho de antes da 20270203)" e "sem as
   duas funções no banco ainda, volta ao cancelamento direto na tabela".
8. A migration roda como dono só na função nova, com `search_path` fixo, confere tudo antes de alterar, não
   levanta erro na senha errada, mantém as travas do gatilho e decide o usuário comum por `current_user`,
   não cria regra nem permissão de tabela, fecha a função para `PUBLIC` e `anon`, aplica duas vezes sem erro
   e avisa o vigia. Prova: `cancelarVendaComAutorizacaoSqlGuard.test.js` (com as provas da regex dos dois
   lados) e "a migration 20270203_cancelar_venda_com_autorizacao aplica de novo sem erro".

Critérios do ajuste da revisão independente:

9. Venda que o banco já tinha cancelado (GMC01, resposta perdida ou outro aparelho): o app marca a venda
   como cancelada no estado local, devolve `ja_cancelada`, não reporta como falha, não devolve o estoque
   sozinho e devolve a pendência `estoqueAConferir`; a janela "Venda cancelada" mostra "Esta venda já foi
   cancelada." e "Confira o estoque dos produtos desta venda: o sistema não sabe se ele já voltou. Se não
   voltou, dê entrada deles em Estoque.". Prova: o bloco "cancelarVendaFechada, venda que o banco já tinha
   cancelado (GMC01)" no contexto, "venda que já estava cancelada: ..." na janela e em
   `avisosDoCancelamento.test.js`.
10. A recusa da mensalidade tem frase própria, sem termo técnico, no aviso geral da janela, e não é
    reportada como falha. Prova: "estabelecimento bloqueado pela mensalidade: ..." no contexto e na janela,
    e o guard confere que o texto que o banco levanta é o que o app reconhece.
11. Usuário comum não mexe na trilha do cancelamento por nenhum caminho direto: o gatilho do UPDATE recusa
    qualquer diferença nos quatro campos de cancelamento, e o gatilho novo do INSERT recusa a venda que já
    nasce cancelada ou com a trilha preenchida, inclusive pelos dois lados do upsert; a venda nova continua
    entrando pela gravação do app, e o dono do banco continua corrigindo. Prova: bloco 6 do cenário 94 e o
    guard (com as provas da regex).
12. A admin cancela pela função com a senha do gerente e fica como quem cancelou. Prova: bloco 7 do
    cenário 94.

## 6. Edge cases
- Dois aparelhos cancelando a mesma venda ao mesmo tempo: a função trava a linha da venda; o segundo
  recebe GMC01 e a janela "Venda cancelada" diz "Esta venda já foi cancelada." e pede para conferir o
  estoque (ajuste da revisão, abaixo).
- Resposta da função perdida depois de gravar (Wi-Fi instável): a nova tentativa recebe GMC01 e cai no
  mesmo caminho do segundo aparelho, sem virar falha reportada e sem "Tente novamente" para sempre.
- Venda cobrada cujo lançamento ainda está na fila sem internet: a função devolve zero lançamentos e a
  janela avisa que o Financeiro não registrou (como na rodada 201).
- Motivo com espaços nas pontas: a função grava sem eles; a janela já mandava sem.
- Funcionário sem nome no cadastro: `cancelada_por` fica com o usuário dele.
- App aberto antes do deploy, com a migration já aplicada: o caminho velho faz o UPDATE direto, o gatilho
  recusa e a janela mostra "Não foi possível cancelar a venda. Tente novamente." até recarregar a página.
  Por isso a ordem segura é o deploy do app primeiro e a migration depois; o app novo funciona com e sem
  ela.

## 7. Aprovado sem ressalvas
Os 12 critérios em sim, lint sem erro, suíte verde e os cenários de banco sem falha.

## Resultado do build (2026-12-18)
8 de 8 critérios em sim. Vistos falhando antes da correção, pelo motivo certo: na guarda do SQL, 11 testes
(a migration não existia); no contexto, 9 testes (o app não chamava a função nova e a senha não chegava ao
cancelamento); na janela, 7 testes (a tela conferia a senha sozinha antes, e o cancelamento nem era
chamado); no cenário 94, a primeira conferência caiu mostrando o defeito no banco (o caixa cancelou a venda
direto, sem senha). Testes novos: 13 na guarda, 5 no contexto e 2 na janela, com outros reescritos para o
caminho novo ou movidos para o caminho de antes; 29 conferências novas no cenário 94. `npm run lint` sem
erro; `npm test` 473 arquivos e 6531 testes, verde; `npm run cenarios-banco` 238 conferências, 0 falhas,
com a migration nova aplicando duas vezes. Migration nova: `20270203_cancelar_venda_com_autorizacao.sql`,
ainda não aplicada no Supabase.

## Ajuste da revisão independente (2026-12-18)
A revisão da rodada 205 pediu quatro ajustes, todos confirmados no código antes de mexer.

1. **Venda já cancelada (GMC01).** Quando a resposta da função se perdia depois de gravar, ou outro aparelho
   cancelava antes, toda nova tentativa recebia GMC01: a janela dizia "Não foi possível cancelar a venda.
   Tente novamente." para sempre, o app reportava como falha e o estoque nunca voltava. Agora
   `cancelarPelaFuncaoDoBanco` trata o GMC01 à parte: a venda passa a constar como cancelada no estado
   local, o retorno traz o código `ja_cancelada` e a pendência `estoqueAConferir`, e a janela "Venda
   cancelada" diz que a venda já foi cancelada e pede para conferir o estoque. O estoque não volta sozinho,
   para não entrar duas vezes na corrida entre aparelhos. Decisão tomada aqui: a nota fiscal também é
   consultada nesse caminho, porque a resposta perdida deixa sem o aviso dela do mesmo jeito que deixa sem
   o do estoque, e o prazo da SEFAZ é curto; a frase da nota é a de sempre.
2. **Mensalidade.** A recusa da mensalidade (42501 com o texto do banco) vira a frase "A mensalidade do
   sistema está atrasada, e a venda só pode ser cancelada depois do pagamento. Peça ao dono ou ao gerente
   para pagar.", no aviso geral. Decisão tomada aqui: ela não é reportada como falha, porque é o bloqueio
   funcionando. O app reconhece a recusa pelo texto (o 42501 é também o do cargo sem permissão), e o guard
   confere que o texto do banco e o do app são o mesmo.
3. **Trilha do cancelamento.** Na 20270203 (ainda não aplicada), o gatilho `venda_so_cancelamento` passa a
   recusar, para usuário comum, qualquer diferença nos quatro campos de cancelamento, e não só a passagem de
   `cancelada`; e o gatilho novo `venda_nasce_sem_cancelamento` (BEFORE INSERT, também por `current_user`,
   sem `SECURITY DEFINER`) recusa a venda que já nasce cancelada ou com a trilha preenchida. Conferido
   antes: `registrar_venda_completa` (20270110) grava só id, comanda, mesa, valores, caixa, cliente e hora;
   a venda do delivery e as migrations de carga rodam como dono; o app não insere em `vendas` por outro
   caminho. Nada que grava venda hoje passa a ser recusado (o cenário 94 confere a gravação do app).
4. **Cenário 94.** Blocos 6 e 7: o upsert do caixa pelos dois lados, o INSERT de venda já cancelada (e com
   a trilha preenchida), a reescrita do motivo, de quem cancelou e da hora de venda já cancelada, a venda
   nova pela gravação do app, o dono do banco corrigindo a trilha, e a admin cancelando com a senha do
   gerente.

Vistos falhando antes do ajuste, pelo motivo certo: 6 testes no guard, 2 na regra dos avisos, 5 no
contexto e 2 na janela; no cenário 94, "6. o caixa não insere uma venda já cancelada" caiu, e com a
migration de antes a reescrita do motivo de venda já cancelada também passava (conferido à parte no mesmo
banco).

## Resíduos (registrados, fora deste item)
- **A devolução do estoque continua no app, sem atomicidade.** A função cancela venda e lançamentos num passo
  só, mas o estoque volta depois, pelo app, produto a produto. Se a conexão cai no meio, a venda fica
  cancelada e parte do estoque não volta; a janela avisa o que não voltou, e no caso da venda já cancelada
  pede para conferir. Levar a devolução para dentro da função mexe nas regras de combo e de conversão de
  unidade, que hoje moram no app.
- **GraphQL e o limite de tentativas.** O limite de 5 senhas por minuto depende de a falha contada não ser
  desfeita. Num pedido só pelo GraphQL do Supabase (`pg_graphql`), várias chamadas rodam na mesma
  transação, e um erro em qualquer uma desfaz todas, a contagem junto; assim dá para testar senhas além do
  limite. O mesmo vale para `verificar_senha_admin`, que já existia. Fechar isso não é na função: é
  desligar o GraphQL ou tirar dele o acesso de `anon` e `authenticated`, o que muda o que a API expõe.
  Decisão do dono.
