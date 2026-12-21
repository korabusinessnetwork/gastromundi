# TD041 e TD042: a venda guarda quem autorizou cada item cancelado, e o relatório mostra as comandas canceladas inteiras

## 1. Escopo
Dois resíduos da rodada 207 (`specs/cancelar-comanda-e-item-com-autorizacao.md`), na mesma rodada porque
os dois são o relatório de cancelamentos dizendo a verdade.

- **TD041, quem autorizou na venda.** O item de comanda cancelado com a senha do gerente guarda, desde a
  20270209, o motivo, quem cancelou e quem autorizou (o dono da senha). Quando a conta fecha, a venda
  levava o motivo e quem cancelou, mas não quem autorizou: `venda_itens` não tinha a coluna, e o nome
  ficava só no arquivo da comanda. Agora:
  - coluna nova `venda_itens.cancelamento_autorizado_por` (text, nula por padrão);
  - a `registrar_venda_completa` grava nela o nome que o app manda, só no item cancelado;
  - o app manda o `autorizadoPor` de cada item cancelado (`mapearVendaParaLinhas`) e lê de volta
    (`listarItensDasVendas`, `buscarVendaCompleta`, `montarVendaLegada`);
  - a aba Cancelamentos do Relatório e o Saldo do dia, que já mostravam quem autorizou no item da comanda
    aberta, passam a mostrar também no item da venda fechada (o Saldo do dia sem mudança de código: ele já
    lia `autorizadoPor` do item, que agora vem da venda).
- **TD042, a comanda cancelada inteira no relatório.** A janela de cancelar comanda diz que os itens vão
  para o relatório de cancelamentos, mas a aba lia só as vendas fechadas e as comandas abertas, e a
  comanda inteira cancelada (que sai das abertas e fica no arquivo, `comandas_arquivadas`) não aparecia.
  Agora a aba lê também as comandas canceladas do arquivo, no período escolhido, com o motivo, quem
  cancelou, quem autorizou e todos os itens, com selo próprio ("Comanda cancelada"), sem contar duas vezes.
  A exportação ganha a coluna "Autorizado por". A frase da janela não muda: passou a ser verdade.

## 2. Fora de escopo
- O delivery (`registrar_venda_delivery` e o resto): não muda. O pedido do delivery não tem cancelamento
  de item com senha, e a coluna nova fica nula nas vendas dele.
- A gravação da venda para a fila sem internet (rodada 212, em paralelo): a assinatura e o retorno de
  `gravarVendaNormalizada` e `persistirVendaNormalizada` não mudam; só o item cancelado ganha um campo.
- A venda cancelada inteira (TD035): continua fora de todos os relatórios, e o app continua sem ler
  `vendas.cancelamento_autorizado_por` (resíduos).
- O Painel (`cancelamentosDoDia`), o `CaixaProvider`, a carga inicial (`src/app/CoordenacaoDaCarga.jsx`) e
  as telas do PDV: nenhum precisou mudar para o campo chegar.
- Aplicar a migration no Supabase, backlog, notas de atualização e histórico do loop: ficam com o dono e
  com a integração da rodada.

## 3. Origem e decisões que este item honra
- Rodada 215, itens TD041 e TD042 de `docs/09_BACKLOG/tech-debt.md`, achados na rodada 207.
- Confirmado antes da correção, no banco dos cenários com a migration fora: o caixa cancelou a Batata com a
  senha do Gil, fechou a conta pela `registrar_venda_completa` com os itens como o app manda, e a quarta
  conferência do cenário 108 caiu com "FALHOU: 1. o item cancelado da venda fechada guarda quem autorizou
  (o defeito)". No app, os cinco testes novos da tela de relatório caíram (o arquivo nunca era lido, e o
  item da venda fechada não tinha quem autorizou).
- Decisões do dono que a rodada segue: cada item e a comanda guardam quem autorizou (rodada 207); o
  sistema inteiro está em teste e os clientes são fictícios; não mexer no delivery; a rodada 212 roda em
  paralelo e não pode ter a gravação da venda mudada além do campo novo por item.
- CLAUDE.md: tela não fala com o Supabase (a leitura nova mora em `src/features/relatorios/dados/`),
  regra pura com teste (`src/features/relatorios/regras/cancelamentos.js`), segurança multi-estabelecimento,
  migration idempotente que avisa o vigia, sem travessão nem emoji no texto de tela.
- Decisões tomadas aqui:
  - **A função é a da 20270206 com três mudanças e nada mais**: a coluna na lista do INSERT, o valor
    `CASE WHEN x.cancelado IS TRUE THEN x.cancelamento_autorizado_por END` e a chave no
    `jsonb_to_recordset`. Mesma assinatura, mesmo retorno, `SECURITY INVOKER`, `search_path`, a marca da
    venda em gravação e as permissões. O guarda confere a igualdade texto a texto, com mutantes.
  - **Quem autorizou só no item cancelado, nos dois lados.** O app só põe a chave no item cancelado, e o
    banco grava nulo no item ativo mesmo que o pedido traga um nome. Escolhido o `CASE` na função, e não
    um `CHECK` na tabela, porque o `CHECK` recusaria a venda inteira (paga) por causa de um nome num item
    ativo; aqui o nome sobra e a venda entra.
  - **As travas.** As que listam colunas do cancelamento são as de `vendas` (20270209), e já têm
    `vendas.cancelamento_autorizado_por`. As de `venda_itens` valem para a linha inteira, sem lista de
    colunas: a RESTRICTIVE `venda_itens_sem_update` (20270109) recusa todo UPDATE do usuário comum, o
    gatilho `filha_so_na_gravacao` (20270110) recusa item novo e o upsert fora da gravação da venda, e a
    RESTRICTIVE `venda_itens_sem_delete` (20261217) recusa todo DELETE do usuário comum. A permissiva
    `venda_itens_all_caixa_up` (20260722) é FOR ALL e, sozinha, deixaria o caixa, o gerente e a admin
    apagarem o item; é a RESTRICTIVE, somada a ela, que recusa (ajuste da revisão: o cabeçalho da
    migration dizia que o DELETE não tinha regra). Não houve lista onde incluir a coluna; o guarda confere
    que as três continuam de pé e o cenário prova que valem para a coluna nova.
  - **O app manda a chave só no item cancelado** (`...(item.cancelado ? { cancelamento_autorizado_por } :
    {})`), para o pedido dos itens ativos continuar idêntico ao de antes e não mexer no que a rodada 212
    confere na fila.
  - **A leitura cai em degraus**: com as duas colunas novas; sem a 20270217, com a composição; sem a
    20270206 também, com as colunas de antes. O degrau vem do código 42703 ou PGRST204, como na 206.
  - **A volta (`montarVendaLegada`) só põe `autorizadoPor` no item cancelado que tem o nome**, como o item
    da comanda: venda antiga e item ativo ficam sem a chave, e nenhum teste de igualdade do formato
    legado muda.
  - **Comandas canceladas do relatório**: lidas por `listarComandasCanceladasNoPeriodo` em
    `src/features/relatorios/dados/relatorios.js`, só `id, comanda, garcom, arquivada_em, cancelada_em,
    motivo_cancelamento, cancelada_por, autorizada_por` e os itens (`dados->items`), filtradas por
    `dados->>status = 'cancelada'` e pelo período em `arquivada_em` (que tem índice), em páginas. Não
    precisou de função nova: a tabela já é legível por todo login do estabelecimento, só do próprio. Não
    reaproveitada a `listarComandasCanceladasDesde` do Saldo do dia porque ela só tem começo e mora em
    `comandas/`.
  - **Janela da leitura**: o recorte das vendas (`intervaloPeriodo`, no fuso do estabelecimento), começando
    no máximo nos últimos 90 dias (`DIAS_HISTORICO_LOCAL`), que é o que o aparelho guarda de vendas: em
    "Tudo" e no período escolhido à mão, as três origens mostram a mesma janela, e a tela já avisa "Mostra
    as vendas dos últimos 90 dias.".
  - **Quando lê**: ao abrir a aba Cancelamentos (nunca nas outras abas) e ao trocar o período, do zero
    (o que foi lido antes é esquecido, e a aba diz que está carregando); e quando alguma comanda sai das
    abertas (fechada ou cancelada, talvez em outro aparelho), por trás, com a lista da tela mantida até a
    resposta. Abrir comanda nova e lançar item não releem (ajuste da revisão: antes relia até 90 dias a
    cada comanda aberta no salão). Só a leitura mais recente vale.
  - **Linha da comanda cancelada**: todos os itens dela, porque a comanda inteira se perdeu. O item que já
    tinha sido cancelado sozinho mantém o motivo, quem cancelou e quem autorizou dele; o resto usa os da
    comanda. A hora é `cancelada_em`, ou `arquivada_em` na cancelada pelo caminho de antes. A coluna
    "Finalizado por" mostra o garçom, como na comanda aberta.
  - **Sem contar duas vezes**: a comanda fechada como venda está no arquivo como aberta, não entra na
    leitura (os itens cancelados dela vêm pela venda); quando o id de uma comanda cancelada do arquivo
    também está entre as abertas, vale o arquivo, e as linhas daquela comanda nas abertas ficam de fora
    (ajuste da revisão, B-01: só a `cancelar_comanda`, com a senha conferida no banco, grava o arquivo como
    cancelada, e as abertas qualquer login escreve; com a regra ao contrário, o garçom escondia a
    cancelada para sempre). Cada linha tem chave própria (origem, comanda e item), também com o mesmo item
    em duas cópias do arquivo.
  - **Falha e espera visíveis**: a leitura que falha mostra "Não deu para carregar as comandas
    canceladas." com "A lista mostra só os itens cancelados das vendas e das comandas abertas." e o botão
    "Tentar de novo", que enquanto relê fica desligado e diz "Tentando de novo…"; com a lista vazia, nunca
    diz "Nenhum cancelamento no período selecionado" enquanto lê ("Carregando os cancelamentos…") ou depois
    de falhar, e com outros cancelamentos na lista diz "Carregando as comandas canceladas…". Enquanto lê ou
    depois de falhar, os números do topo mostram "Carregando…" ou o número com "sem as comandas
    canceladas", e o PDF e a planilha ficam desligados com a dica à vista (ver "Ajuste da revisão").
  - **Exportação**: coluna "Autorizado por" logo depois de "Cancelado por", no PDF e na planilha.
  - **O guarda da rodada 206** (`composicaoDoItemDaVendaSqlGuard`) dizia que a 20270206 era a última a
    redefinir a gravação. Passou a aceitar a 20270217 como redefinição posterior, e confere que, tiradas as
    três mudanças dela, sobra a função da 20270206 linha a linha.

## 4. Arquivos afetados
- `supabase/migrations/20270217_venda_itens_cancelamento_autorizado_por.sql` (nova; no ajuste, só o
  comentário da trava de DELETE)
- `supabase/schema.sql` (a coluna em `venda_itens`)
- `scripts/cenarios-banco/108-venda-itens-cancelamento-autorizado-por.sql` (novo) e
  `scripts/cenarios-banco/rodar.sh` (reaplica a migration nova)
- `src/features/caixa/regras/vendas.js` (`mapearVendaParaLinhas` e `montarVendaLegada`)
- `src/features/caixa/dados/vendas.js` (colunas e degraus da leitura dos itens)
- `src/features/relatorios/regras/cancelamentos.js` (novo: `ORIGEM_CANCELAMENTO`, `linhasDeCancelamento`,
  `janelaDasComandasCanceladas`)
- `src/features/relatorios/dados/relatorios.js` (`listarComandasCanceladasNoPeriodo`)
- `src/features/relatorios/hooks/useRelatorios.js` (leitura do arquivo, estado de espera e de falha,
  linhas pela regra nova, coluna na exportação)
- `src/features/relatorios/desktop/AbaCancelamentos.jsx` e `RelatorioView.css` (selo da comanda
  cancelada, aviso de falha, espera); no ajuste, `ExportBar.jsx` (botões desligados com dica) e
  `KpiCard.jsx` (número esperando e nota do que faltou)
- `docs/03_REGRAS_DE_NEGOCIO/RELATORIOS.md` (seção Cancelamentos)
- Testes novos: `src/lib/vendaItensCancelamentoAutorizadoPorSqlGuard.test.js`,
  `src/features/relatorios/regras/cancelamentos.test.js`; casos novos em
  `src/features/caixa/regras/vendas.test.js`, `src/features/caixa/dados/vendas.test.js`,
  `src/features/relatorios/dados/relatorios.test.js`, `src/features/relatorios/desktop/RelatorioView.test.jsx`
  e `AbaCancelamentos.test.jsx`. Ajustados: `src/lib/composicaoDoItemDaVendaSqlGuard.test.js` (a versão
  vigente), o item cancelado de `vendas.test.js` (a chave nova), os dois degraus da 20270206 em
  `src/features/caixa/dados/vendas.test.js` (três leituras em vez de duas) e a aba que abre vazia em
  `RelatorioView.test.jsx` (passa por "Carregando").

## 5. Critérios de aceite
1. O item cancelado com a senha do gerente leva quem autorizou para a venda fechada, junto do motivo e de
   quem cancelou; o item ativo fica sem nome; o caixa lê de volta pela coluna que o app pede. Prova: bloco 1
   do cenário 108, de "1. o item cancelado da venda fechada guarda quem autorizou (o defeito)" (visto
   falhando com a migration fora) a "1. e o arquivo da comanda continua com o mesmo nome".
2. Só o item cancelado guarda quem autorizou: o item ativo fica nulo mesmo que o pedido traga o nome, o
   item cancelado sem a chave (app de antes) fica nulo, e a venda reenviada com outro nome volta
   'ja_existia' sem trocar nada. Prova: bloco 2 do cenário 108.
3. Fora da gravação da venda, ninguém do app escreve, troca nem apaga quem autorizou: UPDATE do caixa, do
   gerente e da admin, item cancelado novo, upsert e DELETE do caixa, do gerente e da admin. Prova: bloco 3
   do cenário 108, com "3. a trava do DELETE é a regra RESTRICTIVE venda_itens_sem_delete, somada à
   permissiva FOR ALL" e "3. sem a RESTRICTIVE, o caixa apagaria o item cancelado (prova de que é ela quem
   recusa)"; "fora da gravação, ninguém do app troca quem autorizou...", "nem apaga o item cancelado: a
   trava de DELETE de venda_itens continua de pé" e "nem põe item cancelado novo na venda fechada..." no
   guarda, com "a conferência pega a trava de UPDATE, de DELETE ou de item novo tirada (prova da regex)".
4. No banco sem a 20270217, a venda com a chave a mais grava como sempre. Prova: bloco 4 do cenário 108.
5. Outro estabelecimento e o visitante não leem quem autorizou. Prova: bloco 5 do cenário 108.
6. A migration aplica duas vezes sem erro. Prova: "a migration
   20270217_venda_itens_cancelamento_autorizado_por aplica de novo sem erro" no `rodar.sh`.
7. O SQL é a 20270206 com só as três mudanças, `SECURITY INVOKER`, `search_path`, a marca da venda em
   gravação, as mesmas permissões, a versão vigente, sem regra nem permissão nova, e avisa o vigia. Prova:
   `vendaItensCancelamentoAutorizadoPorSqlGuard.test.js` (16 testes depois do ajuste), com "a conferência
   pega a função que grava quem autorizou no item ativo, roda como dono ou perde a coluna (prova da
   regex)".
8. O app manda quem autorizou só no item cancelado e lê de volta só no item cancelado com nome; venda
   antiga volta sem inventar ninguém. Prova: os cinco testes de "quem autorizou o item cancelado, na ida e
   na volta (TD041)" em `src/features/caixa/regras/vendas.test.js`.
9. A leitura pede a coluna nova junto da composição e, no banco sem a 20270217, relê sem ela mantendo a
   composição; sem a 20270206 também, relê com as colunas de antes. Prova: "quem autorizou o item cancelado,
   na leitura (TD041)" (quatro testes) e os dois "banco sem a 20270206" em
   `src/features/caixa/dados/vendas.test.js`.
10. O item cancelado da venda fechada mostra quem autorizou no relatório. Prova: "o item cancelado da venda
    fechada mostra quem autorizou (TD041)" em `RelatorioView.test.jsx` e em `cancelamentos.test.js`.
11. A aba Cancelamentos mostra a comanda cancelada inteira, com todos os itens, o motivo, quem cancelou,
    quem autorizou e o selo "Comanda cancelada"; lê o arquivo só ao abrir a aba e só as canceladas. Prova:
    "lê o arquivo só ao abrir a aba, e mostra a comanda cancelada inteira..." em `RelatorioView.test.jsx`;
    "a comanda cancelada inteira entra com todos os itens..." e "o item cancelado antes, sozinho, mantém..."
    em `cancelamentos.test.js`; "a linha da comanda cancelada inteira tem o selo próprio" em
    `AbaCancelamentos.test.jsx`; "pede só as canceladas do período..." em `relatorios.test.js`; "6. a
    gerência lê no arquivo a comanda cancelada inteira do período" e as duas seguintes no cenário 108.
12. Nenhum item conta duas vezes: a comanda fechada como venda não vem na leitura do arquivo, e a comanda
    cancelada que ainda está entre as abertas conta só como cancelada, pelo arquivo. Prova: "6. a comanda
    fechada como venda não vem junto..." no cenário 108; "a cópia velha em pending, com um item cancelado,
    aparece uma vez só, como 'Comanda cancelada'" em `cancelamentos.test.js`; "a comanda que ainda aparece
    entre as abertas não conta duas vezes, e vale o arquivo" em `RelatorioView.test.jsx`.
13. O período é o recorte das vendas, a partir de no máximo 90 dias, e a cancelada fora dele não vem.
    Prova: os quatro testes de `janelaDasComandasCanceladas` em `cancelamentos.test.js`; "6. a cancelada
    fora do período não vem..." no cenário 108.
14. A leitura que falha avisa, não diz que não houve cancelamento e tenta de novo; enquanto lê, a aba diz
    que está carregando. Prova: "a leitura do arquivo que falha avisa..." em `RelatorioView.test.jsx`; "com
    a leitura falha e outros cancelamentos..." e "enquanto lê, diz que está carregando..." em
    `AbaCancelamentos.test.jsx`; "Cancelamentos, Logs, Credenciais e Admin abrem..." em
    `RelatorioView.test.jsx`. Os critérios 17 a 20 completam este depois do ajuste.
15. A planilha e o PDF levam "Autorizado por" e a origem de cada linha. Prova: "a planilha leva quem
    autorizou e a origem de cada linha" em `RelatorioView.test.jsx`.
16. A gerência de outro estabelecimento não lê as comandas canceladas. Prova: "6. o gerente da loja B não lê
    as comandas canceladas da loja A" no cenário 108.

## 6. Edge cases
- **Comanda cancelada em outro aparelho com a aba aberta**: o tempo real tira a comanda das abertas, um id
  sai do conjunto e a aba relê o arquivo por trás, sem voltar a dizer carregando; a comanda passa de "Em
  aberto" para "Comanda cancelada". Durante a releitura, os botões de exportar ficam desligados com a dica
  "Espere carregar as comandas canceladas".
- **Leitura do arquivo que chega antes do tempo real**: a comanda está no arquivo e ainda entre as abertas;
  conta já como cancelada, pelo arquivo, e a cópia velha das abertas fica de fora (ajuste da revisão).
- **Linha posta pela API nas abertas com o id de uma comanda cancelada** (vazia, 'closed', com a hora do
  cancelamento): fica de fora, e a comanda cancelada aparece inteira (ajuste da revisão, B-01).
- **Abrir uma comanda nova no salão com a aba aberta**: nenhum id sai das abertas, e a aba não relê.
- **Comanda aberta ontem e cancelada hoje, em "Hoje"**: a aberta é filtrada pela abertura e não entra; a
  cancelada entra pelo dia do cancelamento, uma vez.
- **Item cancelado sozinho e depois a comanda inteira**: o item mantém o motivo e quem autorizou dele
  (por exemplo, a Ana às 10h) e os outros levam os da comanda (o Gil às 11h).
- **Comanda cancelada pelo caminho de antes da rodada 207**: sem motivo nem quem autorizou no arquivo, a
  linha mostra o marcador de célula vazia e nenhum nome.
- **Duas cópias no arquivo com o mesmo item** (id repetido, cópia com sufixo da rodada 207): cada cópia é
  uma comanda, com linha e chave próprias.
- **Venda fechada antes da 20270217**: sem quem autorizou na venda; o nome continua no arquivo da comanda.
- **Venda guardada na fila sem internet** (rodada 212): o item cancelado já vai com a chave na fila e sobe
  pela mesma gravação; se subir antes da migration, a chave é ignorada e o item fica sem o nome.
- **Aba aberta antes do deploy**: não manda a chave; as vendas fechadas nela ficam sem quem autorizou até
  recarregar.
- **Período escolhido à mão todo anterior aos 90 dias**: o arquivo não é lido antes dos 90 dias, como as
  vendas; a lista fica vazia, e a tela já avisa a janela de 90 dias.
- **Caixa com a permissão de relatório liberada**: lê o arquivo do próprio estabelecimento, como no Saldo do
  dia.

## 7. Ordem segura de publicação
Os dois caminhos funcionam; a ordem recomendada:
1. **Deploy do app.** O app novo funciona com o banco sem a 20270217: a função da 20270206 ignora a chave
   a mais (provado no bloco 4 do cenário 108), e a leitura relê sem a coluna. A aba Cancelamentos já lê as
   comandas canceladas (só depende da 20270209, aplicada em produção em 2026-12-18). Mesclar na `main` antes
   de aplicar a migration é seguro: a Vercel sobe o app, e ele roda contra o banco de agora.
2. **Depois, a migration** `20270217_venda_itens_cancelamento_autorizado_por.sql` no SQL Editor. Ela é
   idempotente e não muda nada para o app de antes (que não manda a chave nem lê a coluna).
3. **Recarregar as abas abertas** antes do deploy, no caixa: até recarregar, a aba velha fecha a conta sem
   mandar quem autorizou.
4. **Para a integração com as rodadas em paralelo**: a 20270217 precisa ficar como a última redefinição da
   `registrar_venda_completa`. Se outra rodada redefinir a função, ela parte do corpo da 20270217, e os dois
   guardas (`composicaoDoItemDaVendaSqlGuard` e `vendaItensCancelamentoAutorizadoPorSqlGuard`) dizem se a
   cópia perdeu alguma coisa. Na lista do `rodar.sh`, a 20270217 fica depois da 20270206 (reaplicar a 0206
   por último devolveria a função sem a coluna nos cenários seguintes).

## Resultado do build (2026-12-19)
16 de 16 critérios em sim. Vistos falhando antes da correção, pelo motivo certo: no cenário 108, com a
migration fora, "FALHOU: 1. o item cancelado da venda fechada guarda quem autorizou (o defeito)"; o guarda
novo, 9 de 14 (a migration não existia); nas regras da venda, 4 testes (a chave e a volta não existiam); na
leitura, 6 testes (a coluna não era pedida, e os degraus eram dois); nas regras do relatório, o módulo não
existia; na tela, os 5 testes novos (o arquivo nunca era lido, e o item da venda fechada não tinha quem
autorizou). Com a migration, o guarda da rodada 206 caiu em "é a versão vigente", ajustado como na seção 3.
Testes novos: 49 (14 no guarda, 5 nas regras da venda, 4 na leitura, 15 nas regras do relatório, 3 na
leitura do arquivo, 5 na tela e 3 na aba); 36 conferências no cenário 108. `npm run lint` sem erro;
`npm test` 522 arquivos e 7393 testes, verde; `npm run build` limpo; `npm run cenarios-banco` 1164
conferências, 0 falhas, com a migration nova aplicando duas vezes. Migration nova:
`20270217_venda_itens_cancelamento_autorizado_por.sql`, ainda não aplicada no Supabase.

## Ajuste da revisão (2026-12-19)
Pontos da revisão de segurança (confirmados por verificador adversarial, com sonda) e da revisão
independente, cada um conferido no código antes de mexer. Nenhum ficou em discordância.

1. **B-01 (média), qualquer login escondia para sempre uma comanda cancelada.** Confirmado:
   `linhasDeCancelamento` pulava a comanda do arquivo quando o id dela estava entre as abertas, e o gancho
   montava as abertas sem olhar o status. O gatilho `pending_cancelamento_so_pela_funcao` barra item
   cancelado e o status 'cancelada', mas deixa passar uma linha 'closed', vazia, com o id da cancelada, e a
   regra `pending_all_auth` aceita de qualquer login. Corrigido invertendo a regra: quando o id de uma
   comanda cancelada do arquivo também está nas abertas, vale o arquivo (só a `cancelar_comanda`, com a
   senha conferida no banco, grava o arquivo como cancelada) e as linhas daquela comanda nas abertas ficam
   de fora. Resíduo e critério 12 atualizados.
2. **A-1 (média), exportação e números do topo sem as comandas canceladas, sem aviso.** Confirmado:
   `exportCancelamentos` e `kpisCancelamentos` usavam a lista sem o arquivo enquanto ele carregava ou
   depois de falhar. Corrigido:
   - os botões PDF e Excel ficam desligados enquanto o arquivo carrega ou depois de falhar, com a dica à
     vista ao lado ("Espere carregar as comandas canceladas" ou "Tente carregar de novo antes de
     exportar"); a função de exportar também recusa nesse estado;
   - os números do topo mostram "Carregando…" na primeira leitura do período e na nova tentativa, e depois
     de falhar mostram o número com a nota "sem as comandas canceladas".
   Decisão: a releitura por trás (uma comanda saiu das abertas) também desliga os botões, porque nesse
   intervalo a comanda que acabou de sair pode já não estar nas abertas e ainda não estar no arquivo; os
   números do topo, nesse caso, ficam como estavam, para não piscar a cada comanda fechada no salão.
3. **A-2 (baixa) e menor da revisão, "Tentar de novo" sem retorno.** Confirmado. Durante a nova tentativa,
   o botão fica desligado e diz "Tentando de novo…" (cliques a mais não disparam outra leitura), e com
   outros cancelamentos na lista aparece "Carregando as comandas canceladas…" enquanto a primeira leitura
   não chega.
4. **Releitura a cada comanda aberta.** Confirmado: o efeito dependia da lista de ids das abertas, que muda
   também quando uma comanda abre. Agora relê só quando algum id sai do conjunto. Abrir a aba e trocar o
   período leem do zero (o lido antes é esquecido e a aba diz "Carregando os cancelamentos…"); a releitura
   de quando uma comanda sai é por trás e mantém a lista da tela até a resposta.
5. **O motivo errado da trava de DELETE.** Confirmado: a permissiva `venda_itens_all_caixa_up` é FOR ALL, e
   quem recusa é a RESTRICTIVE `venda_itens_sem_delete` (20261217). Corrigidos o cabeçalho da 20270217 (só
   comentário, a migration não foi aplicada) e a seção 3 deste spec. O guarda confere que a 20261217 cria
   a RESTRICTIVE de DELETE para `venda_itens` e que nenhuma migration a tira (pelo nome ou pelo laço com o
   sufixo), com mutantes; o bloco 3 do cenário 108, que já testava o DELETE do caixa, passa a testar o do
   gerente e o da admin e prova que, sem a RESTRICTIVE, a permissiva deixaria o caixa apagar o item.

Fora deste ajuste, por decisão de quem integra: pela API, o nome de quem autorizou na venda continua sendo
o que o app manda na `registrar_venda_completa` (primeiro resíduo abaixo; vai para o backlog na integração).

### Critérios do ajuste
17. A comanda cancelada do arquivo vale sobre as abertas: a linha 'closed' vazia com o id dela, posta pela
    API, não a esconde, e a cópia velha nas abertas, com um item cancelado, aparece uma vez só, como
    "Comanda cancelada". Prova: "a linha 'closed' vazia com o id da cancelada, posta pela API nas abertas,
    não a esconde (B-01)" e "a cópia velha em pending, com um item cancelado, aparece uma vez só, como
    'Comanda cancelada'" em `cancelamentos.test.js` (os dois vistos falhando antes); "a linha vazia com o
    id da cancelada, posta nas abertas pela API, não esconde a comanda cancelada (B-01)" e "a comanda que
    ainda aparece entre as abertas não conta duas vezes, e vale o arquivo" em `RelatorioView.test.jsx`.
18. Com a leitura das comandas canceladas pendente ou falha, o PDF e a planilha não saem (botões desligados
    com a dica, e a função recusa), e os números do topo dizem que estão carregando ou que faltaram as
    comandas canceladas; depois de carregar, exporta com elas. Prova: "com a leitura pendente, não exporta e
    os números do topo dizem que estão carregando", "com a leitura falha, não exporta e os números do topo
    dizem que faltaram as comandas canceladas" (os dois vistos falhando antes) e "depois de carregar,
    exporta com as comandas canceladas e os números completos" em `RelatorioView.test.jsx`.
19. "Tentar de novo" mostra que está tentando, fica desligado e não dispara outra leitura a cada clique; com
    a lista cheia, a aba diz que ainda carrega as comandas canceladas. Prova: "tentar de novo mostra que está
    tentando, não dispara outra leitura a cada clique, e volta com a lista" (visto falhando antes) e o
    "Carregando as comandas canceladas…" de "com a leitura pendente..." em `RelatorioView.test.jsx`.
20. Abrir comanda no salão não relê o arquivo; a comanda que sai das abertas relê por trás, sem voltar a
    dizer carregando; trocar o período lê do zero. Prova: "comanda que abre no salão não relê o arquivo; a
    que sai relê por trás, sem voltar a dizer carregando" (visto falhando antes: duas leituras em vez de
    uma) e "trocar o período lê do zero e diz que está carregando" em `RelatorioView.test.jsx`.
21. A trava de DELETE é explicada pela regra certa e continua de pé, e nem caixa, nem gerente, nem admin
    apagam o item da venda. Prova: "o cabeçalho da migration explica a trava de DELETE pela regra que recusa
    de verdade" (visto falhando antes) e "nem apaga o item cancelado: a trava de DELETE de venda_itens
    continua de pé" no guarda, com os mutantes de "a conferência pega a trava de UPDATE, de DELETE ou de
    item novo tirada (prova da regex)"; no cenário 108, "3. nem apaga o item cancelado", "3. nem o gerente
    apaga o item da venda", "3. nem a admin apaga o item da venda", "3. a trava do DELETE é a regra
    RESTRICTIVE venda_itens_sem_delete, somada à permissiva FOR ALL", "3. sem a RESTRICTIVE, o caixa
    apagaria o item cancelado (prova de que é ela quem recusa)" e "3. depois do bloco, a trava de DELETE
    continua no banco".

### Resultado do ajuste
21 critérios em sim (os 16 da construção, com o 3, o 7, o 12 e o 14 atualizados, e os 5 do ajuste). Vistos
falhando antes da correção, pelo motivo certo: nas regras do relatório, os dois testes do B-01 (a isca
escondia a comanda cancelada; a cópia velha aparecia como "Em aberto"), e os dois de tela do B-01, com a
regra antiga posta de volta só para conferir; na tela, quatro dos seis testes do bloco do ajuste (sem
"Carregando as comandas canceladas…", números do topo sem ressalva, sem "Tentando de novo…", duas leituras
ao abrir uma comanda em vez de uma; o de exportar depois de carregar e o de trocar o período já passavam e
ficam como guarda do arranjo novo); no guarda, "o cabeçalho da migration explica a
trava de DELETE pela regra que recusa de verdade". A trava de DELETE já estava de pé: o teste dela passa
desde o início, e os mutantes provam que a conferência pegaria a trava tirada. Testes novos: 11 (2 nas
regras do relatório, no lugar de 1 que fixava a regra antiga; 7 na tela; 2 no guarda); 5 conferências
novas no cenário 108. `npm run lint` sem erro nem aviso; `npm test` 522 arquivos e 7403 testes, verde;
`npm run build` limpo; `npm run cenarios-banco` 1169 conferências, 0 falhas, com a 20270217 aplicando
duas vezes. A migration continua não aplicada no Supabase; no ajuste ela mudou só no comentário.

## Resíduos (registrados, fora deste item)
- **Quem autorizou na venda é o que o app manda** (a revisão de segurança confirmou; vai para o backlog na
  integração, não é corrigido neste ajuste). Dentro da gravação, o nome vem do app, como o motivo e
  quem cancelou sempre vieram: pela API, o caixa grava uma venda nova com um item cancelado e um nome
  qualquer. O registro conferido pelo banco é o do arquivo da comanda. Fechar exige que a
  `registrar_venda_completa` receba o id da comanda e copie os cancelamentos dela na mesma transação, o
  mesmo resíduo da rodada 207 de levar o fechamento de conta para uma função do banco.
- **A venda cancelada inteira (TD035) não mostra quem autorizou**: o banco guarda em
  `vendas.cancelamento_autorizado_por` desde a 20270209, mas a carga do app
  (`src/app/CoordenacaoDaCarga.jsx`) e `COLUNAS_VENDA` não leem a coluna, e os relatórios deixam a venda
  cancelada de fora. Fora do território desta rodada.
- **O Painel não conta a comanda cancelada inteira**: `cancelamentosDoDia`
  (`src/features/dashboard/regras/painel.js`) soma só vendas e comandas abertas. Fora do território.
- **Venda fechada antes da 20270217** fica sem quem autorizou: sem o id da comanda na venda, não há como
  ligar com segurança o item da venda ao do arquivo.
- **Comanda nova com o id de uma cancelada, aberta pela API**: depois do ajuste (B-01), vale o arquivo, e a
  cancelada aparece. O que fica é o inverso, bem mais estreito: se essa comanda nova, enquanto aberta,
  tiver um item cancelado com a senha do gerente, o item não aparece como "Em aberto" (as linhas dela ficam
  de fora pelo id); aparece quando ela fecha, pela venda, ou quando é cancelada, pela cópia com sufixo do
  arquivo. Precisa de uma comanda aberta pela API com o id de outra e da senha de um gerente. O app usa
  uuid e nunca repete id.
- **A comanda aberta entra no período pela hora de abertura** (`created_at`), como antes desta rodada.
