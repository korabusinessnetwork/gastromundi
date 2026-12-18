# TD036, primeira parte: cancelar comanda e cancelar item com a senha do gerente conferida no banco

## 1. Escopo
Cancelar a comanda inteira (janela "Cancelar comanda?" da Frente de Caixa) e cancelar item já lançado
(carrinho da comanda no PDV, tela de finalizar no PDV e celular do garçom) continuam pedindo motivo e a
senha de gerente ou admin, nas mesmas janelas e com os mesmos campos. Gerente e admin logados continuam
digitando a senha. O que muda:

- A senha é conferida no banco, no mesmo passo da ação, por duas funções novas:
  `cancelar_comanda(comanda, motivo, senha)` e `cancelar_itens_comanda(comanda, itens, motivo, senha)`.
- O banco descobre de qual gerente ou admin ativo do estabelecimento é a senha
  (`autorizador_pela_senha`) e grava o nome dele como quem autorizou: cada item cancelado guarda
  `canceladoPor` (quem estava logado) e `autorizadoPor` (o dono da senha); a comanda cancelada guarda os
  dois no arquivo (`comandas_arquivadas.cancelada_por` e `autorizada_por`).
- Só essas funções marcam item como cancelado ou a comanda como 'cancelada', e ninguém do app reescreve um
  cancelamento já feito: um gatilho em `pending` recusa o caminho direto ao usuário comum.
- Cancelar nunca vai para a fila sem internet: a janela diz que cancelar precisa de conexão.
- Quem autorizou aparece onde o motivo já aparecia: no item cancelado do carrinho do PDV, na folha da
  comanda do celular, no relatório de cancelamentos e no Saldo do dia; e no aviso de sucesso do
  cancelamento da comanda e da exclusão pelo celular.
- O Saldo do dia (fora do TD036, a senha ali é só de tela) passa a ler as comandas inteiras canceladas do
  arquivo das comandas, que o caixa lê; antes vinham do registro de atividades, que o caixa não lê, e a
  lista voltava vazia.

## 2. Fora de escopo
- Desconto e acréscimo no pagamento, entrada e ajuste de estoque e a senha do Saldo do dia: as outras
  partes do TD036, em rodadas próprias.
- A trava completa da comanda (resíduos, abaixo): apagar a linha de item ativo, baixar a quantidade ou o
  preço de item ativo direto pela API, e apagar comanda com item ativo direto. Dependem de a
  transferência de itens e o fechamento de conta virarem funções do banco.
- Qualquer mudança no delivery (`src/features/delivery`, `src/pages/delivery`, o módulo de delivery do
  celular, funções e migrations do delivery). O cenário 100 só confere que ele continua funcionando.
- Aplicar a migration no Supabase, atualizar backlog, notas de atualização e histórico do loop: ficam com o
  dono e com a integração da rodada.

## 3. Origem e decisões que este item honra
- Rodada 207. Item TD036 de `docs/09_BACKLOG/tech-debt.md`, primeira parte (cancelar comanda e cancelar
  item). Modelo: o TD035 (`20270203_cancelar_venda_com_autorizacao.sql`,
  `specs/cancelar-venda-com-autorizacao-no-servidor.md`).
- Confirmado antes da correção, no banco montado pelos cenários, com a migration fora: com o login do
  caixa, sem senha nenhuma, `UPDATE public.pending SET items = ...` marcou a Batata como cancelada (a
  primeira conferência do cenário 100 caiu com "FALHOU: 1. o caixa, direto na tabela, não marca item
  cancelado (o defeito)"). A regra `pending_all_auth` (20240108) deixa qualquer login do estabelecimento,
  garçom incluído, gravar a comanda inteira.
- Decisões do dono que esta rodada segue: gerente e admin logados continuam digitando a senha; a janela
  pede só a senha e o banco descobre o dono dela; cada item e a comanda guardam quem autorizou; a trava
  desta rodada é a do cancelamento, e o resto fica para o backlog; o Saldo do dia sai do TD036, mas o
  defeito da lista vazia com o caixa logado é corrigido.
- CLAUDE.md: tela não fala com o Supabase direto (chamadas em `src/features/comandas/dados/comandas.js`),
  regras puras com teste (`src/features/comandas/regras/cancelamentoNaComanda.js`), segurança
  multi-estabelecimento (tudo recortado por `tenant_atual_id()`), `SECURITY DEFINER` só onde precisa e com
  `search_path` fixo, `REVOKE` de `PUBLIC` e `anon`, migration idempotente que termina avisando o vigia,
  sem travessão nem emoji no texto de tela.
- Decisões tomadas aqui:
  - **`autorizador_pela_senha(senha) RETURNS text`** (o nome, ou NULL). Copia o limite da
    `verificar_senha_admin` vigente (20270105): a mesma tabela `senha_admin_tentativas`, a mesma janela de
    1 minuto, as mesmas 5 falhas por login e a mesma frase de "Muitas tentativas". As tentativas por aqui e
    pela `verificar_senha_admin` somam no mesmo minuto. Ela não é exposta ao app: `REVOKE ALL` de
    `PUBLIC`, `anon`, `authenticated` e `service_role`, sem `GRANT`; só as duas funções de cancelar, que
    rodam como dono, a chamam. Assim ninguém a usa para descobrir de quem é uma senha.
    `verificar_senha_admin` continua como está para as outras telas.
  - **Senha repetida entre duas contas de gerência**: vale a cadastrada primeiro (menor `users.id`).
    Regra fixa, testada no cenário 100 (Gil e Guto com a mesma senha, quem autorizou é o Gil).
  - **A senha errada devolve a recusa, não levanta erro**, como no TD035, para a falha contada não ser
    desfeita. A comanda devolve `{"cancelada": false, "recusa": "senha_incorreta", "mensagem": "Senha
    incorreta. Só administrador ou gerente pode cancelar."}` (a frase que a janela já usava); o item,
    `{"cancelado": false, ..., "mensagem": "Senha incorreta. Apenas admin ou gerente pode cancelar itens."}`
    (a frase do PDV; o celular dizia "excluir itens" e passa a usar a mesma). O guard confere que as frases
    do banco e do app são as mesmas.
  - **Ordem das conferências**: cargo, mensalidade, motivo, lista de itens, comanda (do estabelecimento,
    com `FOR UPDATE`), item (ativo e com a quantidade) e, por último, a senha. As recusas antes da senha
    não gastam tentativa.
  - **Cargos**: cancelar comanda só caixa, gerente e admin (como a tela); cancelar item também o garçom
    (como hoje pelo celular). 42501 com "Seu usuário não pode cancelar comandas." ou "... itens.".
  - **Tetos do motivo**: 120 letras na comanda (a caixa de texto da janela) e 200 no item (carrinho e tela
    de finalizar; o celular aceita 80, que cabe). 22023. O guard lê o `maxLength` de cada janela.
  - **Códigos**: P0002 "Esta comanda não está mais aberta." para a de outro estabelecimento, a que não
    existe e a que outro aparelho já fechou ou cancelou (o cancelamento apaga a comanda, então a já
    cancelada cai aqui); GMC03 "Este item já foi cancelado ou mudou em outro aparelho." para item já
    cancelado, que sumiu ou com quantidade menor (GMC01 é da venda; GMC02 aparece só como mutante num guard
    do TD035, e ficou livre para não confundir).
  - **Cancelamento parcial**: a linha ativa fica com o resto e o pedaço cancelado vem logo depois, com
    `uid` novo (`gen_random_uuid()`) e `canceladoDe` (o uid da linha de onde saiu). A linha antiga sem uid
    é aceita por `{indice, name, price, qty}`, conferindo nome e preço na posição, e ganha uid. O total é
    recalculado com a conta da `gravar_itens_comanda` e do app (`totalItensAtivos`).
  - **Cada item cancelado guarda** `cancelado`, `motivoCancelamento`, `canceladoPor` (o cadastro do login),
    `autorizadoPor` (o dono da senha) e `canceladoEm` (hora do banco).
  - **A comanda cancelada**: os itens ativos ganham a marca, a comanda vira 'cancelada' com a nota
    "Cancelada: motivo", sai de `pending` (o gatilho de arquivo copia a versão marcada) e o arquivo recebe
    `motivo_cancelamento`, `cancelada_por`, `autorizada_por` e `cancelada_em` (colunas novas em
    `comandas_arquivadas`, que só as funções gravam).
  - **O gatilho `pending_cancelamento_so_pela_funcao`** (BEFORE INSERT OR UPDATE, função sem
    `SECURITY DEFINER`, `search_path` fixo) decide o usuário comum por `current_user` em
    `('authenticated', 'anon')`, como no TD035. Compara o conjunto das linhas canceladas antes e depois
    (cada uma sem o `uid`, em ordem fixa): qualquer diferença é recusada, o que cobre cancelar, reescrever
    o que um item cancelado guarda, desfazer e tirar da lista. Recusa também comanda que nasce cancelada ou
    com item cancelado, a comanda que muda de ou para 'cancelada' e, desde o ajuste 1 da revisão, a troca
    do id da comanda.
  - **"Cancelado" no banco é o que o app trata como cancelado** (`!item.cancelado`): qualquer valor
    verdadeiro em `cancelado` (`item_da_comanda_cancelado`). Sem isso, um `"cancelado": "sim"` saía da
    conta na tela e passava por ativo na trava.
  - **`gravar_itens_comanda` ajustada** para a lista velha (fila sem internet, outro aparelho, Ponte) não
    desfazer o cancelamento nem ser recusada por ele: a linha cancelada no banco vence a versão que chega
    com o mesmo uid; a linha ativa de onde saiu um cancelamento parcial que o chamador não viu fica como
    está no banco; e a linha cancelada que não veio na lista volta para ela. O total é refeito quando a
    lista gravada não é a que o chamador mandou. Desde o ajuste 1, cada linha que chega é comparada com a
    do banco de mesmo uid e mesma vez entre as de mesmo uid, e a linha cancelada que chega nunca é trocada
    pela linha ativa do banco.
  - **`arquivar_comanda` ajustada**: outra comanda que saia com o mesmo id não reescreve o arquivo de uma
    comanda cancelada (o truque de inserir e apagar de novo apagava o rastro), nem o arquivo de outro
    estabelecimento (decisão tomada aqui, porque é a mesma cláusula: o `ON CONFLICT` reescrevia por id
    sem olhar o estabelecimento). Desde o ajuste 1, a comanda que sai com um desses ids ganha cópia
    própria, com o id seguido de `:` e um uuid, e a `cancelar_comanda` grava o motivo na cópia da
    comanda que acabou de sair.
  - **Saldo do dia**: escolhida a leitura de `comandas_arquivadas` com `dados->>status = 'cancelada'` desde
    o começo do dia no fuso do estabelecimento, só com `id, comanda, arquivada_em` e os itens. A tabela já
    é legível por todo login do estabelecimento, só do próprio (regra de leitura mais o isolamento
    RESTRICTIVE), e os itens já guardam motivo, quem cancelou e quem autorizou. Não precisou de função nova.
    Pega também as comandas canceladas pelo caminho de antes (o app velho marcava o status antes de
    apagar). Falha na leitura aparece na janela, em vez de mostrar zero calado.
  - **App**: as chamadas novas em `src/features/comandas/dados/comandas.js`; as ações
    `cancelarComandaComSenha` e `cancelarItensComSenha` no `ComandasProvider`, que aplicam o retorno na
    lista de comandas na hora (sem esperar o tempo real) e traduzem as recusas
    (`recusaDoCancelamento`): senha no campo da senha, `comanda_fechada` e `item_mudou` com frase própria e
    a tela atualizada (a comanda some, ou é relida do banco), `sem_conexao` com a frase de sem internet.
    Com PGRST202 ou 42883 (banco sem a migration), o caminho de antes: `verificarSenhaAdmin` à parte e a
    gravação na comanda, agora sem a fila (`semFila` em `updatePending` e `removePending`). As três
    variantes de montar a lista do cancelamento viraram uma função pura só (`cancelarItensNaLista`), e a
    `cancelarItemComanda` do celular saiu.

## 4. Arquivos afetados
- `supabase/migrations/20270209_cancelar_comanda_e_item_com_autorizacao.sql` (nova)
- `supabase/schema.sql` (colunas novas de `comandas_arquivadas` e nota das funções)
- `scripts/cenarios-banco/100-cancelar-comanda-e-item-com-autorizacao.sql` (novo) e
  `scripts/cenarios-banco/rodar.sh` (reaplica a migration nova)
- `src/features/comandas/dados/comandas.js` (`cancelarComandaNoBanco`, `cancelarItensNoBanco`,
  `listarComandasCanceladasDesde`)
- `src/features/comandas/regras/cancelamentoNaComanda.js` (novo: frases, códigos, `recusaDoCancelamento`,
  `pedidoDoItem`, `pedidosDoGrupo`, `cancelarItensNaLista`, `cancelarTodosOsItens`)
- `src/features/comandas/regras/comandaItens.js` (sai `cancelarItemComanda`, substituída)
- `src/context/ComandasProvider.jsx` (as duas ações novas, o caminho de antes sem fila, `semFila`, e a
  restauração da comanda no `removePending` lida dentro do updater)
- `src/features/pdv/hooks/useCancelarComanda.js`, `useEstadoCancelamentoComanda.js`, `usePdv.js`,
  `useCheckout.js`
- `src/features/pdv/desktop/pdv/ModalCancelarComanda.jsx`, `CabecalhoPdv.jsx`, `AreaPedido.jsx`,
  `SaldoModal.jsx`; `src/features/pdv/desktop/CartPanel.jsx` e `CartPanel.css`
- `src/pages/MobilePage.jsx`, `src/pages/mobile/hooks/useMobilePage.js`,
  `src/pages/mobile/sheets/comanda/DetalheComandaSheet.jsx`
- `src/features/relatorios/hooks/useRelatorios.js`, `src/features/relatorios/desktop/AbaCancelamentos.jsx`
- `src/features/auditoria/dados/logsOperador.js` (sai a leitura que o Saldo do dia usava)
- `src/features/pdv/acoesTransferencia.js` (ajuste 2: a linha transferida ganha uid próprio no destino)
- `src/test/mockApp.jsx` (as duas ações no contexto falso)
- Testes novos: `src/lib/cancelarComandaEItemComAutorizacaoSqlGuard.test.js`,
  `src/features/comandas/regras/cancelamentoNaComanda.test.js`,
  `src/context/AppContext.cancelarComandaEItem.test.jsx`,
  `src/features/pdv/desktop/CartPanel.cancelarItem.test.jsx`,
  `src/features/pdv/desktop/pdv/SaldoModal.test.jsx`,
  `src/features/relatorios/desktop/AbaCancelamentos.test.jsx`. Reescritos para o caminho novo:
  `useCancelarComanda.test.jsx`, `PDVView.janelas.test.jsx`, `PDVView.totais.test.jsx`,
  `PDVView.checkout.test.jsx`, `AreaPedido.test.jsx`, `MobilePage.excluirItem.test.jsx`,
  `comandaItens.test.js`. No ajuste 2, `PDVView.transferir.test.jsx` (dois testes novos e um atualizado)
  e `PDVView.totais.test.jsx` (as duas transferências conferem o uid novo).

## 5. Critérios de aceite
1. Caixa e garçom, sem a senha, não marcam item como cancelado nem a comanda como 'cancelada': nem por
   UPDATE, nem por upsert (pelos dois lados), nem por INSERT, nem pela `gravar_itens_comanda`, nem com um
   valor que o app também lê como cancelado. Prova: bloco 1 do cenário 100 ("1. o caixa, direto na tabela,
   não marca item cancelado (o defeito)" e as seguintes).
2. Usuário comum não reescreve um cancelamento já feito (motivo, quem autorizou, desfazer, tirar da lista),
   nem o arquivo da comanda cancelada; pela `gravar_itens_comanda` a versão do banco vence. Prova: bloco 2
   e "4. o caixa não reescreve o arquivo da comanda cancelada" no cenário 100.
3. Com a senha certa, o item é cancelado (inteiro e parcial, pelo uid e pela posição da linha antiga), com
   motivo, quem cancelou, quem autorizou (o dono da senha: gerente ou admin) e a hora; o pedaço cancelado
   tem uid próprio e `canceladoDe`; o total é o dos ativos; a resposta traz lista, total e quem autorizou.
   O garçom cancela item com a senha do gerente. Prova: bloco 3 do cenário 100.
4. Com a senha certa, a comanda é cancelada, sai das abertas e o arquivo guarda a comanda marcada, o
   motivo, quem cancelou e quem autorizou; o garçom não cancela comanda; o caixa lê o arquivo do dia e o de
   outro estabelecimento não. Prova: bloco 4 do cenário 100.
5. Senha errada (a do próprio caixa, a do gerente de outra loja, a de gerente desligado) devolve a recusa
   com a frase da janela, não muda nada e fica contada. Prova: bloco 5 do cenário 100.
6. O limite de tentativas é o da `verificar_senha_admin` e soma com ela: na sexta tentativa no mesmo
   minuto, nem a senha certa passa, nas duas funções. Prova: bloco 6 do cenário 100.
7. Outro estabelecimento é recusado como "não está mais aberta", sem revelar a comanda; comanda que não
   existe, login sem estabelecimento, motivo vazio ou longo, item já cancelado, quantidade maior, item que
   sumiu, lista inválida, loja bloqueada e visitante são recusados, sem gastar tentativa. Prova: bloco 7 do
   cenário 100.
8. Duas contas de gerência com a mesma senha: quem autorizou é a cadastrada primeiro; o app não chama o
   autorizador direto; a `verificar_senha_admin` continua respondendo. Prova: bloco 8 do cenário 100.
9. Lançar continua funcionando como usuário comum, e a lista velha não desfaz o cancelamento (nem o
   parcial) nem é recusada; mesa, apelido, trava de edição e comanda nova com item continuam livres.
   Prova: bloco 9 do cenário 100.
10. Transferir itens, fechar conta (a venda e o DELETE depois) e o arquivamento continuam como usuário
    comum. Prova: bloco 10 do cenário 100.
11. O delivery continua: a vitrine cria o pedido com o espelho em `pending`, o painel avança e cancela
    pedido (o espelho sai) e fecha pedido como venda. Prova: bloco 11 do cenário 100.
12. O servidor de verdade e o dono do banco continuam corrigindo direto; token de servidor com o usuário do
    app não passa. Prova: bloco 12 do cenário 100.
13. A migration aplica duas vezes sem erro. Prova: "a migration
    20270209_cancelar_comanda_e_item_com_autorizacao aplica de novo sem erro".
14. O SQL tem cada recorte na ordem certa, a senha por último e sem erro na senha errada, o autorizador
    com o limite da `verificar_senha_admin`, regra fixa e fora do app, o gatilho por `current_user` sem
    `SECURITY DEFINER`, a gravação que preserva o cancelamento, o arquivo protegido, as frases e os códigos
    iguais aos do app, os tetos iguais aos das telas, nenhuma regra nem permissão de tabela nova, `REVOKE`
    e `GRANT` no padrão e o aviso ao vigia. Prova: `cancelarComandaEItemComAutorizacaoSqlGuard.test.js`,
    com as provas da regex.
15. O app cancela pela função, sem conferir a senha à parte e sem gravar a comanda: a comanda sai da tela
    e o item cancelado aparece com a lista e o total que o banco devolveu, sem esperar o tempo real.
    Prova: "chama a função com o motivo e a senha, tira a comanda da tela e diz quem autorizou" e "manda
    o item e a quantidade e aplica na tela a lista e o total que o banco devolveu" no contexto; nas telas,
    os testes de cancelar do PDV, do carrinho, da tela de finalizar e do celular.
16. Senha errada e muitas tentativas aparecem no campo da senha, com a janela aberta, nas quatro telas.
    Prova: "senha recusada pelo banco fica no campo da senha..." em `PDVView.janelas`, `PDVView.checkout`,
    `CartPanel.cancelarItem` e `MobilePage.excluirItem`; "muitas tentativas vai para o campo da senha" no
    contexto.
17. Sem internet, a janela diz que cancelar precisa de conexão, continua aberta e nada vai para a fila,
    também no caminho de antes. Prova: "sem internet diz que precisa de conexão e não guarda nada na fila"
    (comanda e item), "banco sem a função e a rede cai no meio: não vai para a fila" (comanda e item) no
    contexto; "sem internet ..." nas quatro telas.
18. Comanda que mudou ou já saiu em outro aparelho tem frase própria e a tela atualizada: o item que mudou
    fecha a janela, relê a comanda e avisa; a comanda que já saiu some da tela e a janela volta para a
    lista. Prova: "item que mudou em outro aparelho..." no contexto, `PDVView.checkout`, `CartPanel`,
    `AreaPedido` e `MobilePage`; "comanda que outro aparelho já fechou ou cancelou..." no contexto e em
    `PDVView.janelas`.
19. Banco sem a função: o caminho de antes, com a senha conferida antes de gravar e nada gravado com a
    senha errada. Prova: "banco sem a função: ..." (comanda e item) no contexto.
20. Quem autorizou aparece no aviso de sucesso, no item cancelado do carrinho, no relatório de
    cancelamentos e no Saldo do dia. Prova: "motivo e senha na mesma tela, um toque cancela, a comanda sai
    e o aviso diz quem autorizou", "o item cancelado mostra o motivo e quem autorizou", "mostra quem
    autorizou junto de quem cancelou", "mostra os itens da comanda cancelada com o motivo, quem cancelou e
    quem autorizou", "manda o item inteiro e a senha para o banco, e avisa quem autorizou".
21. Saldo do dia com o caixa logado: as comandas canceladas vêm do arquivo das comandas (só as canceladas,
    desde o começo do dia) e não do registro de atividades; falha na leitura avisa na janela. Prova: os três
    testes de `SaldoModal.test.jsx` e "4. o caixa lê a comanda cancelada no arquivo (o Saldo do dia)" no
    cenário 100.

Critérios do ajuste 1 da revisão (seção própria, abaixo):

22. Usuário comum não troca o id de uma comanda, nem para o id de uma cancelada nem para um id livre, e a
    comanda fica como estava. Prova: "13. o caixa não renomeia a p-a1 com o id da comanda cancelada (o
    caminho da revisão)", "13. nem com um id livre" e "13. a p-a1 continua aberta, como estava" no
    cenário 100; "deixa usuário comum trocar o id da comanda" na guarda, com a prova da regex.
23. Nenhuma comanda sai de `pending` sem cópia: a que sai com o id de uma comanda cancelada, ou com o id
    do arquivo de outro estabelecimento, ganha cópia própria (id com sufixo, a comanda inteira, no
    estabelecimento dela); o arquivo que já existia não muda; cada estabelecimento lê só as suas cópias.
    Prova: do "13. o caixa insere e apaga uma comanda com o id da cancelada" ao "13. e a comanda da loja B
    ganha cópia própria" no cenário 100; "a conferência pega a comanda que sai sem cópia (prova da regex)"
    na guarda.
24. A comanda cancelada pela função guarda o motivo, quem cancelou e quem autorizou na cópia dela, também
    quando o id já está no arquivo de outra comanda cancelada (pela função ou pelo app de antes), e o
    arquivo dessa outra não muda. Prova: "13. a cópia da comanda nova guarda o motivo, quem cancelou e
    quem autorizou", "13. o arquivo de antes continua sem quem autorizou" e "13. e o cancelamento novo
    fica na cópia da comanda nova" no cenário 100; "o motivo pode ir para o arquivo de outra comanda com o
    mesmo id" na guarda, com a prova da regex.
25. Comanda aberta antes da publicação com o cancelamento parcial do app de antes (o pedaço cancelado com
    o mesmo uid da linha ativa): depois de um cancelamento pela função nessa linha, parcial ou da linha
    inteira, o lançamento com a lista velha passa, mantém os dois cancelamentos e refaz o total. Prova:
    bloco 14 do cenário 100; "a conferência pega a gravação que compara com a primeira linha do uid ou
    troca a cancelada pela ativa (prova da regex)" na guarda.
26. A resposta da função sem a confirmação aparece como "O sistema não confirmou o cancelamento. Confira
    a comanda e tente de novo.", sem a palavra "banco", nas janelas de cancelar comanda e cancelar item.
    Prova: os dois testes "resposta sem a confirmação: ..." em `AppContext.cancelarComandaEItem.test.jsx`.

Critérios do ajuste 2 da revisão (seção própria, abaixo):

27. Comanda com a linha cancelada e, depois dela, a ativa de mesmo uid (o que a transferência do app de
    antes criava): a função cancela a ativa, em parte e a linha inteira, e o lançamento com a lista velha
    passa sem desfazer nenhum cancelamento. Prova: bloco 15 do cenário 100 ("15. a função cancela uma das
    duas cervejas ativas, na linha depois da cancelada (o caso da revisão)" e as seguintes); "a conferência
    pega a busca pelo uid que acha a linha já cancelada (prova da regex)" na guarda.
28. No banco sem a função, o app faz a mesma busca: cancela a linha ativa de mesmo uid, não a cancelada que
    vem antes. Prova: "pelo uid repetido da transferência de antes, cancela a linha ativa e não a já
    cancelada que vem antes" nas regras; "banco sem a função: com a cerveja cancelada e a ativa de mesmo uid
    (a transferência de antes), cancela a ativa" no contexto.
29. A linha transferida entra no destino com uid próprio, na comanda que já existe e na comanda nova, e uid
    repetido deixa de nascer dentro de uma comanda. Prova: "a linha que entra no destino ganha uid próprio:
    a cerveja já cancelada lá com o mesmo uid não fica repetida" e "para comanda nova, a linha também ganha
    uid próprio" em `PDVView.transferir.test.jsx`.
30. Outra comanda com o mesmo id, inserida e apagada por qualquer login, não reescreve o arquivo que tem item
    cancelado (quem autorizou continua lá) e ganha cópia própria; a comanda sem item cancelado continua com
    o último estado, como na 20261217. Prova: bloco 16 do cenário 100; "a conferência pega o arquivo com item
    cancelado reescrito por outra comanda (prova da regex)" na guarda.
31. A caixa da loja B lê só a cópia dela, conferido sem filtro de número (antes o filtro `comanda = '31'`
    deixaria passar se ela lesse as cópias da loja A). Prova: "13. e lê a cópia dela, só ela" no cenário 100.

## 6. Edge cases
- Dois aparelhos cancelando o mesmo item ao mesmo tempo: a função trava a comanda; o segundo recebe GMC03,
  a janela fecha, a comanda é relida e o aviso diz que o item já foi cancelado ou mudou.
- O Palm lança um item enquanto a janela de cancelar comanda está aberta: a função marca o que está no
  banco, inclusive o item novo; a contagem da janela ("N itens serão cancelados") pode ficar menor que a
  da resposta.
- Cancelar comanda que outro aparelho fechou no meio tempo: P0002, a janela fecha e volta para a lista com
  o aviso; nada é cancelado de novo.
- Comanda deixada com status 'cancelada' pelo caminho de antes (o app velho marcou e não conseguiu apagar):
  a função cancela de novo, guarda o motivo novo e quem autorizou, e apaga; os itens já cancelados ficam
  como estavam.
- Resposta da função perdida depois de gravar: na comanda, a nova tentativa recebe P0002 e a comanda some
  da tela (ela já saiu); no item, GMC03 e a comanda relida mostra o item cancelado.
- Lançamento sem internet guardado na fila com a lista de antes de um cancelamento: no reenvio a
  `gravar_itens_comanda` mantém o cancelamento do banco e grava o resto.
- Fila do app velho com um cancelamento de item guardado (a rede caiu entre a senha e a gravação): no
  reenvio, o gatilho recusa a linha cancelada nova e a operação sai da fila; o item continua ativo, porque
  não houve senha conferida no banco.
- Gerente sem nome no cadastro: quem autorizou fica com o usuário dele.
- Comanda travada por outro aparelho (trava de edição): as telas escondem a lixeira; a função não confere
  a trava, e o `FOR UPDATE` mais a conferência do item seguram o cancelamento em dobro.
- Lista velha na transferência, no mesmo instante de um cancelamento do mesmo item em outro aparelho: o
  cancelamento do banco vence a versão da origem, e o destino pode ficar com o item (a trava de edição
  existe para evitar esse conflito).
- Transferir para a comanda que já tem o mesmo produto cancelado: a linha entra com uid próprio, ao lado
  da cancelada (ajuste 2). Aba aberta antes do deploy ainda transfere com o uid da origem até recarregar; a
  comanda que fica assim, e a que já está gravada assim, cancela normalmente, porque a busca pelo uid olha
  só as linhas ativas.
- Comanda nova com o id de uma comanda já arquivada como cancelada, ou de um arquivo de outro
  estabelecimento (o app usa uuid, então só pela API ou por um id repetido da Ponte): ao sair, ganha cópia
  própria com o id seguido de `:` e um uuid; o Saldo do dia mostra as duas quando as duas são
  canceladas do dia, cada uma com o seu número.

## 7. Ordem segura de publicação
1. Deploy do app primeiro. O app novo funciona com e sem a migration: sem as funções no banco, cai no
   caminho de antes (senha conferida à parte, gravação na comanda), agora sem a fila.
2. Depois, a migration `20270209_cancelar_comanda_e_item_com_autorizacao.sql` no SQL Editor.
3. Avisar para recarregar as abas abertas antes do deploy, no caixa e nos celulares dos garçons. Depois da
   migration, a aba velha deixa de cancelar item (o gatilho recusa a gravação e a tela avisa que não foi
   possível cancelar) até recarregar; no cancelamento da comanda, a aba velha não consegue marcar
   a comanda como cancelada (o app velho só registra no console) e o DELETE seguinte passa, então a
   comanda sai sem a marca no arquivo, com o registro de atividade dizendo que foi cancelada.

## Resultado do build (2026-12-18)
21 de 21 critérios em sim. Vistos falhando antes da correção, pelo motivo certo: a guarda do SQL e as
regras puras não carregavam (o módulo e a migration não existiam); no contexto, os 14 testes falhavam
pela mesma importação; nas telas, 29 testes (as telas ainda conferiam a senha à parte e gravavam a
comanda); no cenário 100, com a migration fora, a primeira conferência caiu mostrando o defeito no banco (o
caixa marcou a Batata como cancelada direto na tabela). Testes novos: 63 em arquivos novos (22 na guarda,
16 nas regras, 14 no contexto, 6 no carrinho, 3 no Saldo do dia, 2 no relatório) e 20 reescritos nos
arquivos de tela; 96 conferências no cenário 100. `npm run lint` sem erro; `npm test` 503 arquivos e 6933
testes, verde; `npm run build` limpo; `npm run cenarios-banco` 461 conferências, 0 falhas, com a migration
nova aplicando duas vezes. Migration nova: `20270209_cancelar_comanda_e_item_com_autorizacao.sql`, ainda
não aplicada no Supabase.

## Resíduos (registrados, fora deste item)
- **Apagar ou diminuir item ativo pela API**: usuário comum ainda tira a linha de um item ativo da lista,
  ou baixa quantidade ou preço, direto em `pending` ou pela `gravar_itens_comanda`, sem marcar cancelado.
  O item some sem trilha e a conta baixa. Fechar isso exige levar a transferência de itens para uma
  função do banco (origem e destino numa transação) e fechar a gravação da comanda a lançamentos.
- **Apagar comanda com item ativo pela API**: o DELETE de `pending` continua aberto ao usuário comum
  (fechar conta e transferir dependem dele). A comanda sai sempre com cópia no arquivo, como 'open',
  separada do cancelamento autorizado (só a função grava 'cancelada'); a que sai com um id já arquivado
  como cancelada, ou do arquivo de outro estabelecimento, ganha cópia própria com o id seguido de um
  sufixo (ajuste 1). Mas a venda não guarda o id da comanda, e o arquivo não separa "saiu porque fechou a
  conta" de "sumiu sem venda". Exige `registrar_venda_completa` receber a comanda e apagá-la na mesma
  transação.
- **Arquivo de comanda aberta sem item cancelado, do mesmo estabelecimento, ainda é reescrito**: uma
  comanda nova com o id de outra que já saiu como 'open' (fechada ou transferida) do mesmo
  estabelecimento, sem item cancelado, ao sair troca aquele arquivo pelo dela. É a regra da 20261217
  ("vale o último estado conhecido", para a reabertura e a compensação de erro) e vem de antes desta
  rodada; o app usa uuid e nunca repete id, mas pela API o usuário comum pode. O arquivo com item
  cancelado deixou de ser reescrito no ajuste 2, então o nome de quem autorizou não se perde por aqui.
  Fechar o resto exige decidir se a reabertura passa a deixar duas cópias, o que muda a 20261217 e fica
  com o dono.
- **O sufixo da cópia própria conta que um id existe no arquivo de outro estabelecimento** (limite
  conhecido, apontado no ajuste 2): a loja que insere e apaga uma comanda com um id do arquivo de outra
  loja vê, no próprio arquivo, o id com sufixo; com um id livre, vê o id sem sufixo. É um bit, sem
  conteúdo nenhum, da mesma classe da chave primária de `pending` (que já devolve 23505 para um id aberto
  em outra loja), e os ids do app são uuid. Não abre dado de outro estabelecimento. Fechar de vez pede
  chavear o arquivo por estabelecimento e id, mudança de esquema que fica com o dono.
- **Comanda já gravada com uid repetido e uma lista velha que só conhece a primeira linha**: na mescla da
  `gravar_itens_comanda` (por uid, desde a 20261202), a segunda linha ativa de mesmo uid sai da lista
  quando chega a lista de um aparelho que viu a comanda antes da segunda transferência. Conferido no banco
  dos cenários: [cerveja cancelada u, cerveja ativa u] mais a lista velha [cerveja u, café] grava
  [cerveja cancelada, café]. O efeito na conta: a cerveja ativa sai da lista e o total cai o preço dela
  (no cenário, R$ 5,00 em vez de R$ 21,10), sem ninguém ver. Antes da rodada a mesma lista gravava
  [cerveja ativa, café]: o cancelamento sumia, mas a cerveja continuava cobrada. Com o uid novo na transferência (ajuste 2), uid repetido deixa de nascer; sobra a
  comanda já gravada assim, com a aba velha e um aparelho atrasado ao mesmo tempo. Mudar quem volta para
  a lista na mescla arrisca duplicar o cancelamento na origem de uma transferência, e fica junto do
  resíduo de levar a transferência para uma função do banco.
- **A frase da venda (TD035)**: `CaixaProvider` ainda diz "O banco não confirmou o cancelamento." no
  cancelamento de venda. A revisão apontou a troca como opcional, a critério do dono; esta rodada mudou
  só as duas frases da comanda.
- **A venda não guarda quem autorizou**: `venda_itens` não tem a coluna, então o item cancelado que vai na
  venda fechada perde o `autorizadoPor` na venda; ele fica no arquivo da comanda, que desde o ajuste 2
  outra comanda com o mesmo id não reescreve.
- **Texto da janela de cancelar comanda**: diz que os itens "vão para o relatório de cancelamentos", mas a
  aba Cancelamentos lê só vendas e comandas abertas; a comanda inteira cancelada aparece no Saldo do dia.
- **Desconto, acréscimo, estoque e a senha do Saldo do dia**: as outras partes do TD036.

## Ajuste 1 da revisão (2026-12-18)
A revisão independente pediu um ajuste obrigatório e dois menores. Os três foram confirmados no banco dos
cenários e no código antes da correção, e corrigidos.

**Obrigatório: comanda saindo de `pending` sem cópia nenhuma.** O `WHERE` novo do `ON CONFLICT` da
`arquivar_comanda` trocou "reescrever o arquivo" por "não arquivar, calado". Confirmado com o login da
caixa: depois de a função cancelar a p-a3, `UPDATE public.pending SET id = 'p-a3' WHERE id = 'p-a1'`
passava, e o DELETE seguinte apagava a p-a1 sem cópia; o mesmo com uma comanda nova inserida com o id da
cancelada, e com a de outro estabelecimento. A correção:
- `arquivar_comanda`: quando o `ON CONFLICT` não grava (`IF NOT FOUND`), a comanda ganha cópia própria,
  com o id `OLD.id || ':' || gen_random_uuid()`, a linha inteira e o estabelecimento dela. Escolhida a
  cópia com id derivado, e não recusar o DELETE, porque recusar travaria o fechamento de uma comanda
  legítima cujo id coincida com um arquivo (a Ponte grava o id que o Palm manda) e daria a um
  estabelecimento um jeito de travar comanda de outro.
- Gatilho `pending_cancelamento_so_pela_funcao`: recusa ao usuário comum trocar o id da comanda
  (`NEW.id IS DISTINCT FROM OLD.id`, 42501 "A comanda não troca de identificação."). Nenhuma tela troca
  o id, a fila sem internet só regrava as colunas da lista permitida (sem `id`), e as funções do delivery
  rodam como dono, fora da trava.
- Achado junto, consequência da cópia com id derivado: a `cancelar_comanda` gravava o motivo, quem
  cancelou e quem autorizou pelo id da comanda, e, com um id já arquivado como cancelada pelo app de
  antes (sem quem autorizou), escrevia o cancelamento novo no arquivo da outra comanda. Confirmado no
  cenário antes da correção ("13. o arquivo de antes continua sem quem autorizou" caía). Agora o DELETE
  devolve a linha que saiu (`RETURNING to_jsonb(p) INTO v_saiu`) e o UPDATE do arquivo pega só a cópia
  gravada agora com essa linha (`c.arquivada_em = now() AND c.dados = v_saiu`, mais o estabelecimento e
  `cancelada_em IS NULL`).

**Menor: lista velha recusada numa comanda com o cancelamento parcial do app de antes.** Confirmado: o
lançamento de um café com a lista velha voltava "42501 O cancelamento de item só é feito na janela...".
A correção sugerida (aplicar o ramo do EXISTS só à linha ativa que chega, ou preferir a linha do banco no
mesmo estado) cobria o cancelamento parcial, mas não o da linha inteira: com as duas linhas canceladas no
banco, toda linha que chega com aquele uid ainda era trocada pela primeira, e o pedaço antigo sumia (o
cenário provou a recusa também nesse caso). Feito: cada linha que chega é comparada com a do banco de
mesmo uid e mesma vez entre as de mesmo uid (`row_number() OVER (PARTITION BY uid ...)`), e o ramo do
EXISTS vale só para a linha ativa que chega (`NOT public.item_da_comanda_cancelado(t.e)`), como a revisão
pediu.

**Menor: "banco" na tela.** As duas frases de `resposta_inesperada` do `ComandasProvider` viraram "O
sistema não confirmou o cancelamento. Confira a comanda e tente de novo." (constante
`CANCELAMENTO_SEM_CONFIRMACAO` em `cancelamentoNaComanda.js`). Nenhum teste conferia a frase; ganharam
dois no contexto. A frase da venda no `CaixaProvider` ficou como está (resíduo, a critério do dono).

**Frase dos resíduos corrigida**: "A comanda sai arquivada como 'open'" voltou a ser verdade, agora com a
cópia própria para o id já arquivado; e entrou como resíduo o arquivo de comanda aberta do mesmo
estabelecimento, que ainda é reescrito pela regra da 20261217.

**Vistos falhando antes da correção, pelo motivo certo**: no cenário 100, com a migration da rodada, a
troca de id passava (caíam "13. o caixa não renomeia a p-a1..." e "13. nem com um id livre"); rodando as
outras conferências novas sem a troca de id, para uma não arrastar as seguintes, caíam mais 13: as 6 das
cópias próprias (a comanda saía sem cópia), as 3 do cancelamento na cópia certa (o motivo ia para o
arquivo de antes) e as 4 do bloco 14 (os dois lançamentos com a lista velha voltavam 42501). As que
passavam eram as de preparo e as que conferem que o arquivo que já existia não muda, que a correção tem
de manter. Na guarda, 11 testes (as formas novas do SQL ainda não existiam); no contexto, os 2 testes
novos mostravam "O banco não confirmou...".

**Resultado**: 5 testes novos no app (3 na guarda, com as provas da regex, e 2 no contexto) e 28
conferências novas no cenário 100 (blocos 13 e 14), que passou a 124. `npm run lint` sem erro; `npm test`
503 arquivos e 6938 testes, verde; `npm run build` limpo; `npm run cenarios-banco` 489 conferências, 0
falhas, com a migration aplicando duas vezes. A migration continua uma só
(`20270209_cancelar_comanda_e_item_com_autorizacao.sql`), ainda não aplicada no Supabase, e a ordem segura
de publicação não muda.

## Ajuste 2 da revisão (2026-12-18)
A revisão independente pediu um ajuste obrigatório e três menores. O obrigatório e os dois primeiros
menores foram confirmados no banco dos cenários e no código, e corrigidos; o terceiro foi registrado como
limite conhecido, como a revisão propôs.

**Obrigatório: cerveja ativa que não cancela mais depois de duas transferências.** A transferência para
comanda que já existe gravava a linha com o uid da origem (`novosDestino.push({ ...it, qty })`).
Confirmado no banco dos cenários, com a ponta 7296a6d5 e o login da caixa: uma cerveja transferida para a
comanda Y, cancelada lá pela função, e outra transferida depois (a Y não tem linha ativa igual, então a
linha vai inteira, com o mesmo uid) deixavam a Y com a cerveja cancelada e, depois dela, a ativa de mesmo
uid. A segunda transferência passava (a comparação "mesma vez entre as de mesmo uid" do ajuste 1), e o
cancelamento da ativa voltava "GMC03 Este item já foi cancelado ou mudou em outro aparelho.": a busca pelo
uid (`ORDER BY t.ord LIMIT 1`) achava a cancelada. O app relia a comanda e a nova tentativa caía no mesmo
erro, sem fim. No banco sem a função, `posicaoDoPedido` (o `findIndex` pelo uid) fazia o mesmo. A
correção, nas duas pontas:
- `cancelar_itens_comanda`: o uid é procurado só entre as linhas ativas
  (`AND NOT public.item_da_comanda_cancelado(t.e)`), e as comandas já gravadas assim voltam a cancelar.
- `posicaoDoPedido` (`cancelamentoNaComanda.js`): a mesma busca, `linha?.uid === pedido.uid &&
  !linha.cancelado`.
- Na causa, a transferência dá uid novo à linha que entra no destino (`uid: crypto.randomUUID()`), na
  comanda que já existe e na comanda nova (`itensNova`). Conferido antes que nada lê o uid entre comandas: a
  impressão automática separa o lançamento por comanda e `launched_at`, a cozinha e as telas usam o uid só
  como chave de lista, e a mescla da `gravar_itens_comanda` trata o uid novo como linha enviada (no destino)
  e, na compensação do destino, como linha conhecida que saiu.

**Menor: a conferência do bloco 13 não provava "só ela".** A consulta filtrava `comanda = '31'` e passaria
mesmo se a loja B lesse as cópias da loja A. Trocada por `count(*) = 1` com `dados ->> 'id' = 'p-a3'`, sem
o filtro de número, como a caixa da loja B. Passa, como a revisão conferiu no banco: o comportamento já
estava certo, faltava o teste provar.

**Menor: os dois resíduos juntos apagavam quem autorizou.** Confirmado com o login do garçom: a Batata
cancelada com a senha do Gil, a comanda apagada, uma comanda com o mesmo id inserida e apagada, e o
arquivo passava de [Batata cancelada, autorizadoPor Gil Gerente] para []. Corrigido de forma estreita,
como a revisão sugeriu: o `WHERE` do `ON CONFLICT` da `arquivar_comanda` também não reescreve arquivo que
tem item cancelado (`AND cardinality(public.itens_cancelados_da_comanda(comandas_arquivadas.dados ->
'items')) = 0`), e a comanda que sai com esse id ganha a cópia própria do ajuste 1. A regra "vale o último
estado" da 20261217 continua para a comanda sem item cancelado (o bloco 16 confere), e a reabertura de
comanda com item cancelado o usuário comum já não faz (o gatilho recusa inserir comanda com item
cancelado). O delivery não é tocado: o espelho dele nasce com id novo (`dlv_` mais um uuid) e sem item
cancelado.

**Menor: o sufixo conta que o id existe no arquivo de outro estabelecimento.** Sem mudança, como a revisão
propôs: um bit, sem conteúdo, da mesma classe da chave primária de `pending`. Registrado nos resíduos;
fechar de vez é chavear o arquivo por estabelecimento e id, decisão do dono.

**Achado junto, registrado como resíduo**: numa comanda já gravada com uid repetido, a lista velha que só
conhece a primeira linha tira a segunda da lista na mescla (traço da mescla por uid da 20261202, que antes
da rodada também perdia essa linha). Com o uid novo na transferência, deixa de nascer. Detalhe nos
resíduos.

**Vistos falhando antes da correção, pelo motivo certo**: no cenário 100, com a migration de 7296a6d5, caiu
"15. a função cancela uma das duas cervejas ativas, na linha depois da cancelada (o caso da revisão)" (a
função devolvia GMC03) e, rodado sem parar no primeiro erro, "16. o arquivo da comanda continua com a
Batata cancelada e quem autorizou" (o arquivo tinha virado o da comanda vazia); com a primeira conferência
desligada, caía também "15. e o garçom cancela pela função a cerveja que restou, a linha inteira". As
conferências de preparo do bloco 15 passavam, e as do bloco 16 que conferem a regra da 20261217 para a
comanda sem item cancelado são as que a correção tem de manter. Nos testes do app, 12 caíam: na guarda, as
duas conferências novas e as provas da regex que dependem da forma nova do SQL; nas regras, a linha ativa
não era achada (`null`); no contexto, `item_mudou` em vez do cancelamento; na transferência, o uid da origem
repetido no destino, nos três testes que conferem o uid novo.

**Resultado**: 6 testes novos no app (2 na guarda, com as provas da regex, 1 nas regras, 1 no contexto e 2
na transferência) e 3 atualizados para o uid novo (1 em `PDVView.transferir`, 2 em `PDVView.totais`); 13
conferências novas no cenário 100 (blocos 15 e 16), que passou a 137, e a conferência do bloco 13 reescrita.
`npm run lint` sem erro; `npm test` 503 arquivos e 6944 testes, verde; `npm run build` limpo; `npm run
cenarios-banco` 502 conferências, 0 falhas, com a migration aplicando duas vezes. A migration continua uma
só (`20270209_cancelar_comanda_e_item_com_autorizacao.sql`), ainda não aplicada no Supabase, e a ordem
segura de publicação não muda.

## Integração da rodada (2026-12-18)

**Renumeração.** Enquanto a rodada era construída, a sessão do delivery publicou e aplicou em produção as
migrations 20270207 e 20270208 e ocupou os cenários 98 e 99. A desta rodada passou a ser
`20270209_cancelar_comanda_e_item_com_autorizacao.sql`, e o cenário a
`scripts/cenarios-banco/100-cancelar-comanda-e-item-com-autorizacao.sql`. O `rodar.sh` passou a ler também
os cenários de três dígitos, depois dos de dois. Nas seções acima, "20270207" e "cenário 98" foram
trocados pelos números novos; o conteúdo é o mesmo.

**Venda cancelada guarda quem autorizou (TD035 completo, pedido do dono de 2026-12-18).** A seção 6 da
migration faz o cancelamento de venda fechada (`cancelar_venda_fechada`, 20270203) conferir a senha pela
`autorizador_pela_senha` e gravar o dono dela na coluna nova `vendas.cancelamento_autorizado_por`. O resto da
função é o da 20270203, linha a linha. As duas travas da venda (`venda_so_cancelamento` no UPDATE e
`venda_nasce_sem_cancelamento` no INSERT) passam a proteger a coluna nova junto com as quatro do
cancelamento. No app, o retorno traz `autorizadoPor` e o registro de atividade do cancelamento diz
"autorizado por" com o nome. Nenhuma tela lista venda cancelada hoje, então o nome não aparece em tela: fica
na venda, no banco, e na Auditoria.

Critérios e provas:

32. Com a senha de um gerente ou admin ativo do estabelecimento, a venda é cancelada e guarda quem cancelou
    (o login) e quem autorizou (o dono da senha); com Gil e Guto de mesma senha, vale o Gil. Prova: bloco 17
    do cenário 100 ("17. a caixa cancela a venda com a senha do Gil..." e "17. a venda guarda quem cancelou
    ... e quem autorizou ...") e o gerente logado cancelando com a senha da admin ("17. o Gil logado cancela
    com a senha da Ana...").
33. O usuário comum não escreve a coluna nova direto: nem trocando quem autorizou numa venda cancelada, nem
    numa venda que vale, nem gravando venda nova com ela. Prova: as três recusas do bloco 17.
34. A senha errada continua devolvida, contada, e soma no mesmo limite das janelas da comanda e do item: na
    sexta tentativa nem a senha certa cancela a venda. Prova: "17. a senha recusada ficou contada" e "17. na
    sexta, nem a senha certa cancela a venda..." no cenário 100.
35. A função é a da 20270203 com só as quatro mudanças (declaração, conferência da senha, a coluna no UPDATE
    e o nome no retorno), e as travas separam os cinco campos. Prova: "cancelar venda fechada confere a senha
    pelo autorizador..." e "a conferência pega cada desvio do cancelamento da venda (prova da regex)" na guarda,
    com oito mutantes.
36. O app devolve quem autorizou e o põe no registro de atividade; a resposta sem confirmação diz "O sistema
    não confirmou o cancelamento." (antes, "O banco"). Prova: os dois testes novos em
    `src/context/AppContext.vendaCancelamento.test.jsx`.

**Vistos falhando antes, pelo motivo certo**: com a seção 6 tirada da migration, o `npm run cenarios-banco`
deu "626 conferências passaram, 2 falharam": "1. com a senha do gerente, a função cancela a venda e devolve
quantos lançamentos cancelou" (cenário 94, cuja resposta esperada passou a trazer quem autorizou) e "17. a
caixa cancela a venda com a senha do Gil, e a função devolve quem autorizou". Com o provedor de antes, os
três testes do app caíram (retorno sem `autorizadoPor`, registro sem o nome, frase com "banco").

**Verificação**: `npm run lint` sem erro nem aviso; `npm test` 506 arquivos e 7043 testes; `npm run build`
limpo; `npm run cenarios-banco` 685 conferências, 0 falhas, com a 20270209 aplicando duas vezes. Também
foram acertados os dois pontos menores da revisão final: o resíduo do uid repetido agora diz o efeito na
conta, e os dois testes de transferência de `PDVView.totais.test.jsx` conferem que o uid da linha mudou.

**Ordem segura de publicação**: a mesma da seção 7. O app novo funciona com e sem a 20270209; o app velho
continua cancelando venda depois dela (só não lê o nome de quem autorizou).

## Revisão de segurança da rodada (2026-12-18)

Três revisores independentes, cada um com um verificador que tentou derrubar os achados no Postgres
descartável: as skills `security-review` e `security-audit` (modo guia), a tentativa de burlar as travas com
o login de garçom e de caixa, e o app. Nenhum achado crítico, alto ou médio. A tentativa de burla não achou
nada: valores estranhos em `cancelado`, upsert, troca de id e de estabelecimento, apagar e reinserir, corrida
entre três sessões e a coluna nova da venda foram todos recusados ou ficaram no que o spec já registra.

Dois achados baixos, os dois confirmados:

- **Recuo do app apagando a comanda sem a marca** (corrigido). Logo depois da migration, o app pode ainda não
  enxergar a função com o gatilho já valendo; o caminho de antes marcava a comanda, a marca era recusada, e
  a comanda saía assim mesmo, sem a marca de cancelada no arquivo, com a janela dizendo que cancelou. Agora a
  recusa da marca não apaga e a janela pede para tentar de novo (a próxima tentativa já acha a função); só a
  falha de rede segue para a saída. Prova: "banco sem a função e a marca recusada..." em
  `src/context/AppContext.cancelarComandaEItem.test.jsx`, visto falhando antes da correção.
- **A senha certa zera o contador de tentativas** (registrado como TD043, decisão do dono). Herdado da
  `verificar_senha_admin`: quem já sabe uma senha de gerência intercala acertos e chutes sem chegar ao
  bloqueio. A rodada não piora o quadro (o caminho mais barato continua sendo a `verificar_senha_admin`), e o
  cabeçalho da migration passou a dizer isso em vez de prometer que não há caminho para testar senhas.
