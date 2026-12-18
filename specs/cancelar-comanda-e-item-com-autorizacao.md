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
  celular, funções e migrations do delivery). O cenário 98 só confere que ele continua funcionando.
- Aplicar a migration no Supabase, atualizar backlog, notas de atualização e histórico do loop: ficam com o
  dono e com a integração da rodada.

## 3. Origem e decisões que este item honra
- Rodada 207. Item TD036 de `docs/09_BACKLOG/tech-debt.md`, primeira parte (cancelar comanda e cancelar
  item). Modelo: o TD035 (`20270203_cancelar_venda_com_autorizacao.sql`,
  `specs/cancelar-venda-com-autorizacao-no-servidor.md`).
- Confirmado antes da correção, no banco montado pelos cenários, com a migration fora: com o login do
  caixa, sem senha nenhuma, `UPDATE public.pending SET items = ...` marcou a Batata como cancelada (a
  primeira conferência do cenário 98 caiu com "FALHOU: 1. o caixa, direto na tabela, não marca item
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
    Regra fixa, testada no cenário 98 (Gil e Guto com a mesma senha, quem autorizou é o Gil).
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
- `supabase/migrations/20270207_cancelar_comanda_e_item_com_autorizacao.sql` (nova)
- `supabase/schema.sql` (colunas novas de `comandas_arquivadas` e nota das funções)
- `scripts/cenarios-banco/98-cancelar-comanda-e-item-com-autorizacao.sql` (novo) e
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
- `src/test/mockApp.jsx` (as duas ações no contexto falso)
- Testes novos: `src/lib/cancelarComandaEItemComAutorizacaoSqlGuard.test.js`,
  `src/features/comandas/regras/cancelamentoNaComanda.test.js`,
  `src/context/AppContext.cancelarComandaEItem.test.jsx`,
  `src/features/pdv/desktop/CartPanel.cancelarItem.test.jsx`,
  `src/features/pdv/desktop/pdv/SaldoModal.test.jsx`,
  `src/features/relatorios/desktop/AbaCancelamentos.test.jsx`. Reescritos para o caminho novo:
  `useCancelarComanda.test.jsx`, `PDVView.janelas.test.jsx`, `PDVView.totais.test.jsx`,
  `PDVView.checkout.test.jsx`, `AreaPedido.test.jsx`, `MobilePage.excluirItem.test.jsx`,
  `comandaItens.test.js`.

## 5. Critérios de aceite
1. Caixa e garçom, sem a senha, não marcam item como cancelado nem a comanda como 'cancelada': nem por
   UPDATE, nem por upsert (pelos dois lados), nem por INSERT, nem pela `gravar_itens_comanda`, nem com um
   valor que o app também lê como cancelado. Prova: bloco 1 do cenário 98 ("1. o caixa, direto na tabela,
   não marca item cancelado (o defeito)" e as seguintes).
2. Usuário comum não reescreve um cancelamento já feito (motivo, quem autorizou, desfazer, tirar da lista),
   nem o arquivo da comanda cancelada; pela `gravar_itens_comanda` a versão do banco vence. Prova: bloco 2
   e "4. o caixa não reescreve o arquivo da comanda cancelada" no cenário 98.
3. Com a senha certa, o item é cancelado (inteiro e parcial, pelo uid e pela posição da linha antiga), com
   motivo, quem cancelou, quem autorizou (o dono da senha: gerente ou admin) e a hora; o pedaço cancelado
   tem uid próprio e `canceladoDe`; o total é o dos ativos; a resposta traz lista, total e quem autorizou.
   O garçom cancela item com a senha do gerente. Prova: bloco 3 do cenário 98.
4. Com a senha certa, a comanda é cancelada, sai das abertas e o arquivo guarda a comanda marcada, o
   motivo, quem cancelou e quem autorizou; o garçom não cancela comanda; o caixa lê o arquivo do dia e o de
   outro estabelecimento não. Prova: bloco 4 do cenário 98.
5. Senha errada (a do próprio caixa, a do gerente de outra loja, a de gerente desligado) devolve a recusa
   com a frase da janela, não muda nada e fica contada. Prova: bloco 5 do cenário 98.
6. O limite de tentativas é o da `verificar_senha_admin` e soma com ela: na sexta tentativa no mesmo
   minuto, nem a senha certa passa, nas duas funções. Prova: bloco 6 do cenário 98.
7. Outro estabelecimento é recusado como "não está mais aberta", sem revelar a comanda; comanda que não
   existe, login sem estabelecimento, motivo vazio ou longo, item já cancelado, quantidade maior, item que
   sumiu, lista inválida, loja bloqueada e visitante são recusados, sem gastar tentativa. Prova: bloco 7 do
   cenário 98.
8. Duas contas de gerência com a mesma senha: quem autorizou é a cadastrada primeiro; o app não chama o
   autorizador direto; a `verificar_senha_admin` continua respondendo. Prova: bloco 8 do cenário 98.
9. Lançar continua funcionando como usuário comum, e a lista velha não desfaz o cancelamento (nem o
   parcial) nem é recusada; mesa, apelido, trava de edição e comanda nova com item continuam livres.
   Prova: bloco 9 do cenário 98.
10. Transferir itens, fechar conta (a venda e o DELETE depois) e o arquivamento continuam como usuário
    comum. Prova: bloco 10 do cenário 98.
11. O delivery continua: a vitrine cria o pedido com o espelho em `pending`, o painel avança e cancela
    pedido (o espelho sai) e fecha pedido como venda. Prova: bloco 11 do cenário 98.
12. O servidor de verdade e o dono do banco continuam corrigindo direto; token de servidor com o usuário do
    app não passa. Prova: bloco 12 do cenário 98.
13. A migration aplica duas vezes sem erro. Prova: "a migration
    20270207_cancelar_comanda_e_item_com_autorizacao aplica de novo sem erro".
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
    cenário 98.

Critérios do ajuste 1 da revisão (seção própria, abaixo):

22. Usuário comum não troca o id de uma comanda, nem para o id de uma cancelada nem para um id livre, e a
    comanda fica como estava. Prova: "13. o caixa não renomeia a p-a1 com o id da comanda cancelada (o
    caminho da revisão)", "13. nem com um id livre" e "13. a p-a1 continua aberta, como estava" no
    cenário 98; "deixa usuário comum trocar o id da comanda" na guarda, com a prova da regex.
23. Nenhuma comanda sai de `pending` sem cópia: a que sai com o id de uma comanda cancelada, ou com o id
    do arquivo de outro estabelecimento, ganha cópia própria (id com sufixo, a comanda inteira, no
    estabelecimento dela); o arquivo que já existia não muda; cada estabelecimento lê só as suas cópias.
    Prova: do "13. o caixa insere e apaga uma comanda com o id da cancelada" ao "13. e a comanda da loja B
    ganha cópia própria" no cenário 98; "a conferência pega a comanda que sai sem cópia (prova da regex)"
    na guarda.
24. A comanda cancelada pela função guarda o motivo, quem cancelou e quem autorizou na cópia dela, também
    quando o id já está no arquivo de outra comanda cancelada (pela função ou pelo app de antes), e o
    arquivo dessa outra não muda. Prova: "13. a cópia da comanda nova guarda o motivo, quem cancelou e
    quem autorizou", "13. o arquivo de antes continua sem quem autorizou" e "13. e o cancelamento novo
    fica na cópia da comanda nova" no cenário 98; "o motivo pode ir para o arquivo de outra comanda com o
    mesmo id" na guarda, com a prova da regex.
25. Comanda aberta antes da publicação com o cancelamento parcial do app de antes (o pedaço cancelado com
    o mesmo uid da linha ativa): depois de um cancelamento pela função nessa linha, parcial ou da linha
    inteira, o lançamento com a lista velha passa, mantém os dois cancelamentos e refaz o total. Prova:
    bloco 14 do cenário 98; "a conferência pega a gravação que compara com a primeira linha do uid ou
    troca a cancelada pela ativa (prova da regex)" na guarda.
26. A resposta da função sem a confirmação aparece como "O sistema não confirmou o cancelamento. Confira
    a comanda e tente de novo.", sem a palavra "banco", nas janelas de cancelar comanda e cancelar item.
    Prova: os dois testes "resposta sem a confirmação: ..." em `AppContext.cancelarComandaEItem.test.jsx`.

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
- Comanda nova com o id de uma comanda já arquivada como cancelada, ou de um arquivo de outro
  estabelecimento (o app usa uuid, então só pela API ou por um id repetido da Ponte): ao sair, ganha cópia
  própria com o id seguido de `:` e um uuid; o Saldo do dia mostra as duas quando as duas são
  canceladas do dia, cada uma com o seu número.

## 7. Ordem segura de publicação
1. Deploy do app primeiro. O app novo funciona com e sem a migration: sem as funções no banco, cai no
   caminho de antes (senha conferida à parte, gravação na comanda), agora sem a fila.
2. Depois, a migration `20270207_cancelar_comanda_e_item_com_autorizacao.sql` no SQL Editor.
3. Avisar para recarregar as abas abertas antes do deploy, no caixa e nos celulares dos garçons. Depois da
   migration, a aba velha deixa de cancelar item (o gatilho recusa a gravação e a tela avisa que não foi
   possível cancelar) até recarregar; no cancelamento da comanda, a aba velha não consegue marcar
   a comanda como cancelada (o app velho só registra no console) e o DELETE seguinte passa, então a
   comanda sai sem a marca no arquivo, com o registro de atividade dizendo que foi cancelada.

## Resultado do build (2026-12-18)
21 de 21 critérios em sim. Vistos falhando antes da correção, pelo motivo certo: a guarda do SQL e as
regras puras não carregavam (o módulo e a migration não existiam); no contexto, os 14 testes falhavam
pela mesma importação; nas telas, 29 testes (as telas ainda conferiam a senha à parte e gravavam a
comanda); no cenário 98, com a migration fora, a primeira conferência caiu mostrando o defeito no banco (o
caixa marcou a Batata como cancelada direto na tabela). Testes novos: 63 em arquivos novos (22 na guarda,
16 nas regras, 14 no contexto, 6 no carrinho, 3 no Saldo do dia, 2 no relatório) e 20 reescritos nos
arquivos de tela; 96 conferências no cenário 98. `npm run lint` sem erro; `npm test` 503 arquivos e 6933
testes, verde; `npm run build` limpo; `npm run cenarios-banco` 461 conferências, 0 falhas, com a migration
nova aplicando duas vezes. Migration nova: `20270207_cancelar_comanda_e_item_com_autorizacao.sql`, ainda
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
- **Arquivo de comanda aberta do mesmo estabelecimento ainda é reescrito**: uma comanda nova com o id de
  outra que já saiu como 'open' (fechada ou transferida) do mesmo estabelecimento, ao sair, troca aquele
  arquivo pelo dela. É a regra da 20261217 ("vale o último estado conhecido", para a reabertura e a
  compensação de erro) e vem de antes desta rodada; o app usa uuid e nunca repete id, mas pela API o
  usuário comum pode. Fechar exige decidir se a reabertura passa a deixar duas cópias, o que muda a
  20261217 e fica com o dono.
- **A frase da venda (TD035)**: `CaixaProvider` ainda diz "O banco não confirmou o cancelamento." no
  cancelamento de venda. A revisão apontou a troca como opcional, a critério do dono; esta rodada mudou
  só as duas frases da comanda.
- **A venda não guarda quem autorizou**: `venda_itens` não tem a coluna, então o item cancelado que vai na
  venda fechada perde o `autorizadoPor` na venda; ele fica no arquivo da comanda.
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

**Vistos falhando antes da correção, pelo motivo certo**: no cenário 98, com a migration da rodada, a
troca de id passava (caíam "13. o caixa não renomeia a p-a1..." e "13. nem com um id livre"); rodando as
outras conferências novas sem a troca de id, para uma não arrastar as seguintes, caíam mais 13: as 6 das
cópias próprias (a comanda saía sem cópia), as 3 do cancelamento na cópia certa (o motivo ia para o
arquivo de antes) e as 4 do bloco 14 (os dois lançamentos com a lista velha voltavam 42501). As que
passavam eram as de preparo e as que conferem que o arquivo que já existia não muda, que a correção tem
de manter. Na guarda, 11 testes (as formas novas do SQL ainda não existiam); no contexto, os 2 testes
novos mostravam "O banco não confirmou...".

**Resultado**: 5 testes novos no app (3 na guarda, com as provas da regex, e 2 no contexto) e 28
conferências novas no cenário 98 (blocos 13 e 14), que passou a 124. `npm run lint` sem erro; `npm test`
503 arquivos e 6938 testes, verde; `npm run build` limpo; `npm run cenarios-banco` 489 conferências, 0
falhas, com a migration aplicando duas vezes. A migration continua uma só
(`20270207_cancelar_comanda_e_item_com_autorizacao.sql`), ainda não aplicada no Supabase, e a ordem segura
de publicação não muda.
