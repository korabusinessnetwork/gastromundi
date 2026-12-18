# TD035, cancelar venda com a senha do gerente conferida no servidor

## 1. Escopo
Cancelar uma venda fechada continua pedindo motivo e a senha de gerente ou admin na mesma janela, com os
mesmos textos. O que muda é onde a senha é conferida: no banco, na mesma função que cancela a venda e os
lançamentos dela no Financeiro, num passo só, `cancelar_venda_fechada(venda, motivo, senha)`. A função
confere cargo, estabelecimento, mensalidade, motivo, a venda e a senha (com o mesmo limite de tentativas
de antes) e só então cancela. O gatilho `venda_so_cancelamento` passa a recusar que usuário comum mexa direto
na tabela em qualquer campo de cancelamento (cancelar, ou reescrever a trilha), e um gatilho novo no INSERT
recusa a venda que já nasce cancelada. Senha incorreta e "muitas tentativas" continuam aparecendo no campo
da senha. No cancelamento que passa, a devolução de estoque e a consulta da nota fiscal continuam como
antes (só o produto com quantidade zero deixa de ser devolvido), a contagem de lançamentos cancelados
pela função alimenta o aviso do Financeiro, e os avisos do estoque da janela "Venda cancelada" passam a
dar quantidade e unidade e a mudar com quem está na janela (quem não abre o Estoque leva a lista ao
gerente; sem o Estoque no plano, não aparecem). A venda que já estava cancelada (GMC01 do banco, ou já marcada pelo tempo real na
tela) ganha resposta própria, a mesma pelos dois caminhos: a janela diz que ela já foi cancelada, a nota
fiscal é consultada, o estoque não é devolvido de novo e vira a lista dos produtos da venda, com a
quantidade e a unidade do estoque, para conferir a contagem no Estoque.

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
    continuam corrigindo direto; a passagem deles exige o token de fora do app e também `current_user` de
    fora do app (segundo ajuste da revisão).
  - **Banco sem a 20270203**: a chamada volta com PGRST202 ou 42883, e o app faz o caminho de antes
    (`verificarSenhaAdmin`, UPDATE em `vendas` e `cancelarLancamentosDaVenda`). O merge não depende da
    ordem de aplicação.
  - **No app, a recusa da senha volta com `code`** `senha_incorreta` ou `senha_nao_verificada`, e a
    janela mostra no campo da senha; a venda já cancelada (GMC01) vira a janela "Venda cancelada" e o
    bloqueio da mensalidade tem frase própria (ajustes da revisão, abaixo); qualquer outra recusa continua no
    aviso geral e é reportada (`reportarFalha`), menos falha de rede. A frase da senha recusada é uma constante só
    (`SENHA_RECUSADA_NO_CANCELAMENTO`), e o guard confere que o banco devolve a mesma.

## 4. Arquivos afetados
- `supabase/migrations/20270203_cancelar_venda_com_autorizacao.sql` (nova)
- `src/features/caixa/dados/vendas.js` (`cancelarVendaNoBanco`, a chamada da função)
- `src/features/caixa/dados/caixa.js` (`funcaoAindaNaoExiste` passa a ser exportada)
- `src/features/caixa/regras/avisosDoCancelamento.js` (a frase da senha recusada e os códigos de recusa
  da senha; no segundo ajuste, a lista de produtos a conferir e a frase do bloqueio da mensalidade; no
  terceiro, a quantidade e a unidade de cada produto e o singular e o plural das duas frases do estoque;
  na quarta volta e na revisão final, `podeAbrirEstoque` e `estoqueNoPlano`, a unidade e a comparação
  com tolerância na frase, e `listaDoEstoque` para a atividade)
- `src/context/CaixaProvider.jsx` (`cancelarVendaFechada` recebe a senha e cancela pela função, com o
  caminho de antes quando ela não existe; no segundo ajuste, `respostaDaVendaJaCancelada` e
  `estoqueDaVendaComNomes`; no terceiro, a unidade do estoque em cada produto e o texto neutro da
  atividade da venda já cancelada; na quarta volta e na revisão final, a lista dos produtos na frase das
  duas atividades do estoque e o produto com quantidade zero fora da lista e da devolução)
- `src/features/relatorios/regras/relatorio.js` e `src/features/relatorios/desktop/apoio.jsx` (segundo
  ajuste: as ações de venda com o rótulo "Venda" e no filtro Vendas do histórico de ações)
- `src/app/hooks/useSidebar.js` (deixa de conferir a senha antes e mostra a recusa no campo da senha; na
  quarta volta e na revisão final, passa aos avisos se quem está na janela abre o Estoque e se o Estoque
  está no plano)
- `scripts/cenarios-banco/94-cancelar-venda-com-autorizacao.sql` (novo) e `scripts/cenarios-banco/rodar.sh`
  (reaplica a migration nova)
- Testes: `src/lib/cancelarVendaComAutorizacaoSqlGuard.test.js` (novo),
  `src/context/AppContext.vendaCancelamento.test.jsx`, `src/components/desktop/Sidebar.test.jsx`,
  `src/features/caixa/regras/avisosDoCancelamento.test.js` (ajuste da revisão),
  `src/features/relatorios/desktop/RelatorioView.test.jsx` (segundo ajuste; no terceiro, só o texto da
  atividade no exemplo)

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
   sozinho, consulta a nota e devolve em `estoqueAConferir` os produtos da venda com o nome; a janela
   "Venda cancelada" mostra "Esta venda já foi cancelada." e o aviso do estoque a conferir (a frase é a do
   critério 16, desde o terceiro ajuste). Prova: o bloco
   "cancelarVendaFechada, venda que o banco já tinha cancelado (GMC01)" no contexto, "venda que já estava
   cancelada: ..." na janela e em `avisosDoCancelamento.test.js`.
10. A recusa da mensalidade tem frase própria, sem termo técnico, que vale para todo bloqueio (atraso ou
    assinatura cancelada) e para quem estiver na janela, inclusive o gerente, e diz onde resolver: "O
    sistema está bloqueado pela mensalidade, e a venda só pode ser cancelada depois do pagamento. O dono
    ou o gerente pode regularizar em Configurações, Minha assinatura.". Fica no aviso geral da janela e
    não é reportada como falha. Prova: "estabelecimento bloqueado pela mensalidade: ..." no contexto e na
    janela, e o guard confere que o texto que o banco levanta é o que o app reconhece.
11. Usuário comum não mexe na trilha do cancelamento por nenhum caminho direto: o gatilho do UPDATE recusa
    qualquer diferença nos quatro campos de cancelamento, e o gatilho novo do INSERT recusa a venda que já
    nasce cancelada ou com a trilha preenchida, inclusive pelos dois lados do upsert; a venda nova continua
    entrando pela gravação do app, e o dono do banco continua corrigindo. Prova: bloco 6 do cenário 94 e o
    guard (com as provas da regex).
12. A admin cancela pela função com a senha do gerente e fica como quem cancelou. Prova: bloco 7 do
    cenário 94.

Critérios do segundo ajuste da revisão:

13. A venda que o tempo real já marcou como cancelada na tela tem a mesma resposta do GMC01, pela mesma
    função, sem chamar o banco de novo: nota consultada e estoque a conferir com os nomes. Prova: "tentar de
    novo não chama o banco outra vez e dá a mesma resposta: ..." e "a nova tentativa mostra "Esta venda já
    foi cancelada." com o aviso do estoque, sem chamar o banco de novo" (primeira tentativa com erro de
    rede, o tempo real marca a venda, a nova tentativa), no contexto.
14. A tentativa de cancelar a venda já cancelada fica na atividade com a ação própria
    `venda:cancelar:ja_cancelada` (com `venda_id`), sem emitir de novo `venda.cancelada` para o Jarvas; no
    histórico de ações ela aparece como "Venda", sem o nome técnico, e entra no filtro Vendas. Prova:
    "registra a tentativa na atividade com uma ação própria, ..." no contexto e "a ação de venda aparece
    como Venda, ..." em `RelatorioView.test.jsx`.
15. O gatilho `venda_so_cancelamento` só deixa passar antes das travas quem tem token de fora do app e
    `current_user` de fora do app: com claims de `service_role` e `current_user = authenticated`, o
    cancelamento direto e a reescrita da trilha são recusados; o servidor de verdade continua corrigindo.
    Prova: bloco 8 do cenário 94 e o guard (com a prova da regex do retorno decidido só pelo token).

Critérios do terceiro ajuste da revisão:

16. Os dois avisos do estoque (o que não voltou e o que pode não ter voltado) dão, em cada produto, a
    quantidade e a unidade do estoque na frente do nome, com a fração por vírgula, e a instrução do que
    fazer na tela de Estoque. Exemplo: "Estes produtos podem não ter voltado ao estoque: 2 un de Coxinha,
    1 un de Refrigerante. Conte o que tem na prateleira e compare com o saldo no Estoque: se o saldo
    estiver menor que a contagem, dê entrada deles nessas quantidades e nas mesmas unidades."; e "Estes
    produtos não voltaram ao estoque: 2 un de Coxinha, 0,5 kg de produto 9. Dê entrada deles no Estoque,
    nessas quantidades e nas mesmas unidades." (frases da quarta volta, critério 20). A quantidade e a unidade vêm do cadastro (a mesma
    conta da devolução); produto que saiu do cadastro conta em unidades vendidas. Prova: em
    `avisosDoCancelamento.test.js`, "venda que já estava cancelada: diz isso primeiro e pede para conferir
    o estoque, com a quantidade de cada produto" e "nota autorizada, ..."; no contexto, "a quantidade a
    conferir vem na unidade do estoque, com a fração por vírgula" (0,45 kg de Queijo pela unidade e pelo
    fator do cadastro) e "produto que não volta ao estoque vira pendência com o nome"; na janela, "venda
    que já estava cancelada: ..." e "estoque não voltou: ...".
17. As duas frases concordam com o tamanho da lista: "Este produto pode não ter voltado" e "dê entrada
    dele nessa quantidade" com um produto, "Estes produtos podem não ter voltado" e "dê entrada deles
    nessas quantidades" com mais de um; "Este produto não voltou" e "Dê entrada dele" com um, "Estes
    produtos não voltaram" e "Dê entrada deles" com mais de um. Prova: em `avisosDoCancelamento.test.js`,
    "um produto só na conferência do estoque fica no singular, ...", "estoque que não voltou: um produto
    só fica no singular, ..." e os dois de mais de um produto citados no critério 16.
18. O registro da atividade da venda já cancelada é neutro: "A venda 5 já constava como cancelada quando
    Ana tentou cancelar", sem afirmar que outra pessoa cancelou. Prova: "a atividade diz que a venda já
    constava como cancelada quando a pessoa tentou, ..." no contexto.
19. No cenário 94, as tentativas de cancelar direto, de reescrever a trilha e de inserir venda cancelada
    conferem o código e o começo da mensagem do gatilho (do UPDATE ou do INSERT), e não só o 42501, que é
    também o da RLS. Prova: os auxiliares `teste.recusa_do_gatilho_do_update` e
    `teste.recusa_do_gatilho_do_insert` nos blocos 1, 3, 6 e 8 do cenário 94.

Critérios da quarta volta (feita na integração):

20. Quem não tem a permissão do Estoque (o cargo Caixa) recebe nos dois avisos do estoque o pedido de
    levar a lista ao gerente, com a regra de conferir junto: "Anote e peça ao gerente para dar entrada
    dele no Estoque, ..." e "Anote e mostre ao gerente: ele conta o que tem na prateleira e, se a
    contagem passar do saldo no Estoque em cerca dessa quantidade, dá entrada dela, na mesma unidade.".
    Quem abre recebe a comparação dita com todas as letras, com tolerância para produto a peso ou em
    dose, e a unidade junto: "Conte o que tem na prateleira e compare com o saldo no Estoque: se a
    contagem passar do saldo em cerca dessa quantidade, dê entrada dela, na mesma unidade.". Sem o
    Estoque no plano, os avisos do estoque não aparecem para ninguém. Prova: em
    `avisosDoCancelamento.test.js`, "sem acesso ao Estoque, ..." (os dois), "venda já cancelada com
    produto sem quantidade: dá entrada da diferença" e "sem o Estoque no plano, nenhum aviso do estoque";
    na janela, "quem não abre o Estoque recebe o pedido de anotar e avisar o gerente" e "sem o Estoque
    no plano, a janela não manda ninguém ao Estoque".
21. "Nessa quantidade" só aparece quando todos os produtos da lista têm quantidade; produto com
    quantidade zero (fator de conversão tão pequeno que arredonda para zero) fica fora da lista e da
    devolução. Prova: "produto sem unidade conta em unidades, e sem quantidade aparece só pelo nome" e
    "produto com quantidade zero não entra na frase do estoque" na regra; "produto cuja quantidade no
    estoque arredonda para zero fica fora da lista" e "no cancelamento normal, o produto com quantidade
    zero não chama a entrada nem vira pendência" no contexto.
22. As duas atividades do estoque (venda já cancelada e produto que não voltou) levam a lista dos
    produtos, com quantidade e unidade, na própria frase, que é o que a aba Logs mostra, para a lista
    sobreviver ao "Entendi": "A venda 5 já constava como cancelada quando Ana tentou cancelar. Conferir
    no estoque: 1 un de X" e "Venda 5 cancelada, mas 1 produto(s) não voltaram ao estoque: 1 un de X".
    Prova: "registra a tentativa na atividade com uma ação própria, ...", "a atividade diz que a venda
    já constava como cancelada quando a pessoa tentou, ..." e "produto que não volta ao estoque vira
    pendência com o nome" no contexto; "a lista do estoque para a atividade é a mesma do aviso, ..." na
    regra.

## 6. Edge cases
- Dois aparelhos cancelando a mesma venda ao mesmo tempo: a função trava a linha da venda; o segundo
  recebe GMC01 e a janela "Venda cancelada" diz "Esta venda já foi cancelada." e pede para conferir o
  estoque (ajuste da revisão, abaixo).
- Resposta da função perdida depois de gravar (Wi-Fi instável): a janela continua aberta e mostra o aviso
  geral. Se o tempo real ainda não trouxe a venda cancelada, a nova tentativa chama o banco, recebe GMC01 e
  cai no caminho do segundo aparelho; se já trouxe, a nova tentativa não chama o banco e dá a mesma
  resposta, pela mesma função: "Esta venda já foi cancelada.", a nota consultada e os produtos a conferir
  no Estoque, com a quantidade e a unidade. Nos dois casos, sem virar falha reportada e sem "Tente
  novamente" para sempre.
- Venda com combo relida do banco (a carga ou o tempo real) e cancelada, ou já cancelada: `venda_itens`
  não guarda a composição do combo nem as escolhas, então a devolução e a lista a conferir pegam só o
  produto principal do combo (e nada do combo flexível, que não tem principal). Os produtos extras do
  combo e os das escolhas não voltam sozinhos nem aparecem no aviso (resíduo abaixo). Isso pega
  praticamente toda venda com combo ou escolha, e não só depois de recarregar a página: o tempo real
  avisa também o aparelho que gravou a venda, e o tratador troca a cópia local (a do carrinho, com a
  composição) pela relida do banco segundos depois de gravar (quarta volta, abaixo; TD038 no backlog).
- Venda cobrada cujo lançamento ainda está na fila sem internet: a função devolve zero lançamentos e a
  janela avisa que o Financeiro não registrou (como na rodada 201).
- Motivo com espaços nas pontas: a função grava sem eles; a janela já mandava sem.
- Funcionário sem nome no cadastro: `cancelada_por` fica com o usuário dele.
- App aberto antes do deploy, com a migration já aplicada: o caminho velho faz o UPDATE direto, o gatilho
  recusa e a janela mostra "Não foi possível cancelar a venda. Tente novamente." até recarregar a página.
  Por isso a ordem segura é o deploy do app primeiro e a migration depois; o app novo funciona com e sem
  ela.

## 7. Aprovado sem ressalvas
Os 22 critérios em sim, lint sem erro, suíte verde e os cenários de banco sem falha.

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
2. **Mensalidade.** A recusa da mensalidade (42501 com o texto do banco) vira uma frase própria no aviso
   geral (a deste ajuste dizia "está atrasada"; o segundo ajuste trocou por uma que vale para todo
   bloqueio). Decisão tomada aqui: ela não é reportada como falha, porque é o bloqueio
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

## Segundo ajuste da revisão independente (2026-12-18)
A segunda revisão da rodada 205 pediu cinco ajustes, todos confirmados no código antes de mexer.

1. **Venda já cancelada pelo tempo real.** O ramo local de `cancelarVendaFechada` (a venda que o tempo real
   já marcou como cancelada, com a janela aberta depois de uma resposta perdida) devolvia só
   `ja_cancelada`, sem a nota e sem o estoque. Agora ele e o GMC01 do banco passam por
   `respostaDaVendaJaCancelada`, com a mesma resposta.
2. **Quais produtos conferir.** `estoqueAConferir` deixou de ser verdadeiro ou falso e virou a lista dos
   produtos da venda (`estoqueDaVendaComNomes`, a mesma conta de `estoqueDaVenda` que a devolução usa,
   com o nome e a quantidade na unidade do estoque). A frase diz os nomes: "Confira no Estoque se estes
   produtos já voltaram: Coxinha, Refrigerante. Se não voltaram, dê entrada deles.". Decisão tomada aqui:
   o nome vem do cadastro e, quando o produto saiu do cadastro, do próprio item da venda; vale também
   para a lista do estoque que não voltou, que antes mostrava "produto 9". A frase mostra só os nomes,
   como a do estoque que não voltou.
3. **Atividade.** A tentativa vira `venda:cancelar:ja_cancelada` no registro de ações (fire-and-forget,
   com `venda_id` e o motivo digitado), e o evento `venda.cancelada` do Jarvas não sai de novo. Conferido:
   o histórico de ações rotula pelo começo da ação, e "venda" não tinha rótulo nem estava no filtro
   Vendas, então `venda:cancelar` já aparecia com o nome técnico. Decisão tomada aqui: "venda" ganhou o
   rótulo "Venda" e entrou no filtro Vendas, o que vale também para `venda:cancelar` e
   `venda:cancelar:estoque_nao_devolvido`.
4. **Frase do bloqueio.** `assinatura_ativa` recusa também a assinatura cancelada, e o gerente pode ser
   quem está na janela. Conferido: no bloqueio confirmado o sistema mostra a tela cheia "Sua mensalidade
   está atrasada" com a compra de dias para dono e gerente, e a mesma compra fica em Configurações, Minha
   assinatura (aba de dono e gerente). A frase nova cita esse caminho.
5. **Retorno antecipado do gatilho.** Na 20270203 (ainda não aplicada), o retorno do servidor em
   `venda_so_cancelamento` passou a exigir `current_user NOT IN ('authenticated', 'anon')` além do token.
   A função `cancelar_venda_fechada` não muda de comportamento (blocos 1, 5 e 7) e o servidor de verdade
   continua corrigindo (bloco 8).

Vistos falhando antes do ajuste, pelo motivo certo: 4 testes na regra dos avisos, 5 no contexto (entre
eles o da primeira tentativa com erro de rede seguida do tempo real, que caiu porque a nota não era
consultada), 1 na janela, 1 no histórico de ações (a coluna mostrava "venda:cancelar:ja_cancelada"; o
filtro Vendas, visto à parte, não mostrava a linha), 4 no guard; no cenário 94, "8. com token de servidor
e o usuário do app, o caixa não reescreve a trilha de venda já cancelada" caiu com a migration de antes.
Testes novos: 2 na regra, 2 no contexto, 1 no guard e 1 no histórico de ações, com outros reescritos;
5 conferências novas no cenário 94. `npm run lint` sem erro; `npm test` 473 arquivos e 6551 testes,
verde; `npm run cenarios-banco` 257 conferências, 0 falhas, com a 20270203 aplicando duas vezes.

## Terceiro ajuste da revisão independente (2026-12-18)
A terceira revisão da rodada 205 pediu cinco ajustes, todos confirmados no código antes de mexer.

1. **Quanto dar de entrada.** Os avisos do estoque davam só os nomes, e depois do "Entendi" a venda
   cancelada some de todas as telas: quem lia não tinha onde achar a quantidade. Agora cada produto vem
   com a quantidade e a unidade do estoque ("2 un de Coxinha", "0,45 kg de Queijo"), e a instrução diz o
   que fazer na tela: "Confira a contagem no Estoque e, se faltar, dê entrada deles nessas quantidades.".
   `estoqueDaVendaComNomes` passou a devolver também a unidade (`labelEstoque` do cadastro, o mesmo
   rótulo da tela de Estoque); a quantidade já vinha na unidade do estoque. Decisões tomadas aqui: a
   fração usa o `fmtQtd` da tela de Estoque (três casas, sem zeros à direita) com vírgula no lugar do
   ponto; o produto que saiu do cadastro conta em unidades ("un"), porque a quantidade dele é a vendida;
   pendência sem quantidade mostra só o nome. A frase do estoque que não voltou ganhou a mesma forma: "Dê
   entrada deles no Estoque, nessas quantidades.".
2. **Singular e plural.** As duas frases concordam com o tamanho da lista ("Este produto pode não ter
   voltado" e "dê entrada dele nessa quantidade"; "Estes produtos podem não ter voltado" e "dê entrada
   deles nessas quantidades"; "Este produto não voltou" e "Dê entrada dele"; "Estes produtos não
   voltaram" e "Dê entrada deles"), com teste de um e de mais de um produto nas duas.
3. **Texto da atividade.** "Tentativa de cancelar a venda 5, que já estava cancelada" dava a entender que
   outra pessoa tinha cancelado, o que é falso no caso mais comum (a resposta se perdeu e foi a mesma
   pessoa). Agora: "A venda 5 já constava como cancelada quando Ana tentou cancelar". Sem nome nem usuário
   no login, fica "quando alguém tentou cancelar". A ação continua `venda:cancelar:ja_cancelada`.
4. **Combo da venda relida.** Conferido: o item relido do banco (`buscarVendaCompleta`, pela
   `montarVendaLegada`) só traz `product_id`, nome, preço e quantidade; `venda_itens` não guarda o combo
   de origem nem as escolhas, e o cadastro em memória do `CaixaProvider` (`products` do catálogo) não tem
   combos, que o PDV carrega à parte (`useOpcoesDeVenda`). Completar pelo cadastro não é barato nem
   seguro: a linha não diz de qual combo veio (só o produto principal e o nome do combo, que pode ter
   mudado), a composição pode ter mudado desde a venda, e as escolhas não ficam em lugar nenhum. Feito:
   a limitação ficou registrada aqui (resíduos e caso de borda) e no comentário de
   `estoqueDaVendaComNomes`; o código não mudou.
5. **Cenário 94.** As recusas eram conferidas só por `LIKE '42501 %'`, que também casa com a recusa da
   RLS. Os auxiliares novos `teste.recusa_do_gatilho_do_update` e `teste.recusa_do_gatilho_do_insert`
   conferem o código e o começo da mensagem de cada gatilho ("O cancelamento da venda só é feito na janela
   de cancelar venda, com a senha de gerente ou admin." e "Venda nova não entra cancelada."), nas
   tentativas de cancelar direto (blocos 1, 3 e 8), de reescrever a trilha (blocos 6 e 8), de inserir
   venda cancelada e do upsert (bloco 6). O lado do UPDATE do upsert cai no gatilho do UPDATE; o lado do
   INSERT, no do INSERT. Provado à parte no mesmo banco: o caixa da loja A inserindo venda na loja B
   recebe "42501 new row violates row-level security policy ..."; a conferência antiga aceitava essa
   recusa como se fosse do gatilho, os auxiliares novos não aceitam.

Vistos falhando antes do ajuste, pelo motivo certo: 6 testes na regra dos avisos (a frase sem quantidade
e sem singular), 6 no contexto (a lista sem a unidade, a frase antiga e o texto "Tentativa de cancelar
..."), 2 na janela. Testes novos: 3 na regra e 2 no contexto, com outros reescritos. `npm run lint` sem
erro; `npm test` 473 arquivos e 6556 testes, verde; `npm run cenarios-banco` 257 conferências, 0 falhas,
com a 20270203 aplicando duas vezes.

## Quarta volta, na integração (2026-12-18)
A terceira revisão independente achou dois pontos importantes e três menores; corrigidos na integração.
1. **O caixa não abre o Estoque.** `avisosDoCancelamento` recebe `podeAbrirEstoque` (da permissão
   `estoque` de quem está logado e do módulo no plano, em `useSidebar`). Sem acesso, a frase pede para
   anotar e avisar o gerente. A atividade `venda:cancelar:ja_cancelada` passou a levar os itens.
2. **O alcance do combo estava errado no spec.** O caso de borda dizia que a venda feita na mesma tela tem
   a composição inteira; o tempo real troca a cópia local pela relida segundos depois de gravar, então o
   defeito pega quase toda venda com combo. Caso de borda, resíduo e comentário de
   `estoqueDaVendaComNomes` corrigidos; o defeito, anterior a este item, entrou no backlog como TD038.
3. **Unidade na instrução.** A entrada do Estoque abre na unidade de compra quando o produto tem uma; a
   frase diz "na mesma unidade".
4. **A comparação dita com todas as letras.** "Conte o que tem na prateleira e compare com o saldo no
   Estoque: se o saldo estiver menor que a contagem, ..." no lugar de "se faltar".
5. **Quantidade zero e quantidade ausente.** Produto com quantidade zero fica fora (da lista e da
   devolução, que antes chamava a entrada com zero e contava a recusa como produto que não voltou);
   "nessa quantidade" só quando todos têm quantidade.

Vistos falhando antes, pelo motivo certo: 9 na regra dos avisos, 2 no contexto (os itens na atividade e
o produto com quantidade zero) e 1 na janela.

## Revisão final, na integração (2026-12-18)
A revisão independente da quarta volta achou um ponto importante e cinco menores; corrigidos.
1. **A lista da atividade não aparecia.** A aba Logs mostra só a frase da atividade; os itens gravados à
   parte não chegavam a ninguém. A lista vai agora na frase das duas atividades do estoque
   (`listaDoEstoque`, a mesma do aviso).
2. **Estoque fora do plano.** Sem o módulo ninguém abre a tela, nem o gerente: os avisos do estoque não
   aparecem. A permissão e o plano passaram a ser dois dados separados.
3. **A regra de conferir na frase do caixa.** "Anote e mostre ao gerente: ele conta ... e, se a contagem
   passar do saldo no Estoque em cerca dessa quantidade, dá entrada dela, na mesma unidade."
4. **Tolerância para produto a peso ou em dose.** "Se a contagem passar do saldo em cerca dessa
   quantidade", em vez de qualquer diferença, para não dobrar a entrada quando o estoque já voltou; sem
   quantidade, "dê entrada da diferença".
5. **Teste do caminho normal com quantidade zero** e **spec atualizado** (escopo, arquivos afetados,
   critérios 20 a 22).

Vistos falhando antes, pelo motivo certo: 7 na regra dos avisos, 2 no contexto (as duas frases da
atividade) e 1 na janela (o Estoque fora do plano); o teste do caminho normal com quantidade zero já
passava com a quarta volta e fica como cobertura. Resultado da quarta volta com a revisão final: lint sem
erro, `npm test` 473 arquivos e 6566 testes, verde; build limpo; `npm run cenarios-banco` 257
conferências e 0 falhas (a migration não mudou nesta volta).

## Resíduos (registrados, fora deste item)
- **Resposta perdida: a venda fica sem o registro de quem cancelou na atividade.** Quando a resposta da
  função se perde depois de gravar, o app não fica sabendo que cancelou: a venda não ganha
  `venda:cancelar` na atividade nem o evento `venda.cancelada` do Jarvas, e a nova tentativa registra só
  `venda:cancelar:ja_cancelada`. Quem cancelou de fato, com o motivo e a hora, fica só em
  `vendas.cancelada_por`, `motivo_cancelamento` e `cancelada_em`, gravados pela função no banco. Fechar
  isso pede o registro e o evento saírem do banco, na mesma transação do cancelamento.
- **Venda relida do banco não traz combo nem escolhas (TD038).** `venda_itens` guarda só o produto de
  cada linha, e o cadastro do `CaixaProvider` não tem combos. Na venda relida, a devolução do estoque e a
  lista a conferir pegam só o produto principal do combo; os produtos extras do combo e os das escolhas
  não voltam sozinhos nem aparecem no aviso. A venda relida é quase sempre a que está na tela: o tempo
  real avisa também o aparelho que gravou, e o tratador (`assinarVendas` no `CaixaProvider`) troca a
  cópia local pela relida segundos depois de gravar. Na prática, todo cancelamento de venda com combo ou
  escolha devolve só o produto principal, sem aviso. O defeito é anterior a este item (vem da devolução
  da R-07). Reduzir sem migration: no tratador do tempo real, manter os itens da cópia local quando a
  venda já existe com o mesmo id. Fechar de vez: guardar a composição baixada em cada item da venda
  (migration), ou levar a devolução para o banco junto com a baixa. Decisão de escopo do dono.
  Resolvido na rodada 206 a partir da 20270206: cada item guarda a composição em `venda_itens.composicao`
  e a venda relida volta com ela; a venda gravada antes da migration continua devolvendo só o principal
  (`specs/composicao-do-item-da-venda.md`).
- **A devolução do estoque continua no app, sem atomicidade.** A função cancela venda e lançamentos num passo
  só, mas o estoque volta depois, pelo app, produto a produto. Se a conexão cai no meio, a venda fica
  cancelada e parte do estoque não volta; a janela avisa o que não voltou, e no caso da venda já cancelada
  pede para conferir. Levar a devolução para dentro da função mexe nas regras de combo e de conversão de
  unidade, que hoje moram no app.
- **GraphQL e o limite de tentativas.** Conferido em produção em 2026-12-18, só lendo: a extensão
  `pg_graphql` está desligada, e `graphql_public.graphql` é só o substituto que devolve erro. O risco abaixo
  não existe hoje e vale como cuidado para o dia em que a extensão for ligada.
  O limite de 5 senhas por minuto depende de a falha contada não ser
  desfeita. Num pedido só pelo GraphQL do Supabase (`pg_graphql`), várias chamadas rodam na mesma
  transação, e um erro em qualquer uma desfaz todas, a contagem junto; assim dá para testar senhas além do
  limite. O mesmo vale para `verificar_senha_admin`, que já existia. Fechar isso não é na função: é
  desligar o GraphQL ou tirar dele o acesso de `anon` e `authenticated`, o que muda o que a API expõe.
  Decisão do dono.
