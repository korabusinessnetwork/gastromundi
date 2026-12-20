# Rodada 220: a trilha de eventos do Jarvas honesta, com autor de verdade, sem o nome do cliente removido, e limpeza em 90 dias

## 1. Escopo
Frente 4 do raio-x do Jarvas de 2026-12-20, achados E-1, E-5, E-7, E-3 e E-10. Uma migration
(`supabase/migrations/20270220_jarvas_trilha_de_eventos.sql`) e quatro ajustes no app.

A trilha de eventos do Jarvas (`jarvas_eventos`) é prova em dois lugares: o alerta "N cancelamentos em 7
dias por X" conta por ela, e é nela que fica o registro de quem viu o CPF ou documento de um cliente
(`cliente.documento_visualizado`, a proteção LGPD de `docs/03_REGRAS_DE_NEGOCIO/CLIENTES.md`). O que muda:

- **E-1, autor de verdade e trilha só de inserção.** Um gatilho no banco (`jarvas_eventos_autor_do_login`,
  BEFORE INSERT, no molde do `operator_logs_autor_do_login` da 20270113) preenche o autor pelo login de quem
  grava pelo app, a hora pela do banco e o número do evento (`id`) pelo próximo da sequência (ajuste 1 da
  revisão, seção 12); o valor mandado pelo navegador é ignorado. A regra de UPDATE da
  gerência sai, e duas regras RESTRICTIVE fecham UPDATE e DELETE. O payload ganha limite de 8192 bytes.
- **E-5, o nome do cliente sai.** `cliente.criado` deixa de levar o nome (o `cliente_id` basta), no app e no
  banco. Anonimizar o cliente tira o nome de todos os eventos dele por uma função do banco
  (`jarvas_eventos_sem_nome_do_cliente`, chamada pelo gatilho `clientes_anonimizado_limpa_eventos`).
- **E-7, a tabela para de crescer para sempre.** `limpar_jarvas_eventos` apaga o que passou de 90 dias, menos
  o registro de quem viu o documento, que fica 1 ano; o pg_cron roda todo dia (ajuste 1 da revisão). A coluna `processado` e o
  índice dela saem, e `src/types/database.ts` acompanha.
- **E-3, cancelamento de verdade.** A comanda aberta no quadrado vazio do PDV (a "virtual", que só existe na
  tela até alguém lançar item) só fecha a tela ao ser cancelada, sem apagar nada, sem registro de atividade e
  sem evento. `excluirComanda` passa a conferir se alguma linha saiu do banco, e a janela de cancelar não
  registra cancelamento quando nenhuma saiu.
- **E-10, a atividade do celular com o autor certo.** `useMobilePage.js` chamava `logAction` sem o usuário
  na frente; agora vai como no computador: quem fez, a ação e a frase que a tela de registros mostra.

## 2. Fora de escopo
- **E-8 (o que acontece sem internet não vira evento):** dispensado pelo dono; deixa de importar quando a
  rodada 219 ler os cancelamentos da fonte de verdade.
- **O motor e a camada de dados do Jarvas** (`src/features/jarvas/dados/jarvas.js` e `jarvasEngine.js`),
  `jarvas_insights`, o `JarvasPanel` e as Edge Functions: são das rodadas 216 e 219. `emitirEvento` continua
  mandando `operator_id`; o banco passa a ignorá-lo, e a mudança no JS fica para quem é dono do arquivo.
- **Lista de tipos aceitos** e limite de tamanho de `tipo` e `modulo`: o raio-x sugeriu, o pedido desta
  rodada não pediu (resíduo).
- **Tabela própria para a trilha de quem viu o CPF:** o raio-x sugeriu; a decisão do dono foi manter o evento
  com retenção de 1 ano e a trilha só de inserção.
- **Limpar as linhas antigas da produção** (os 3 eventos com nome, as 49 atividades trocadas): escrita em
  produção, fica com o dono (seção 9).
- **`scripts/cenarios-banco/rodar.sh`, `supabase/schema.sql`, notas de atualização e backlog:** são do
  integrador (seção 10).
- O delivery: nada muda.

## 3. Origem e decisões que este item honra
- Achados confirmados por verificador adversarial no raio-x de 2026-12-20 (frente 4): E-1 (médio), E-5
  (médio), E-7, E-3 e E-10 (baixos).
- **Decisão do dono (2026-12-20):** os eventos do Jarvas são apagados sozinhos depois de 90 dias, menos o
  registro de quem viu o CPF ou documento de um cliente, que fica 1 ano para dar tempo de apurar uma
  reclamação. O nome do cliente sai dos eventos quando ele pede para ser removido.
- CLAUDE.md: RLS com a RESTRICTIVE de isolamento, `search_path` fixo, nada abre para o visitante, migration
  idempotente que termina com `vigia_aceitar`; vazamento de dado é inaceitável; prevenção de erro e estados
  visíveis na tela; sem travessão nem emoji no texto de tela.
- **Lido na produção em 2026-12-20, só SELECT agregado pela API de gerenciamento:**
  - `pg_extension`: pg_cron 1.6.4 ligado (e pg_net 0.20.4). `cron.job`: `arquivar-operator-logs` (`0 7 * * 0`)
    e `vigia-do-banco` (`17 9 * * *`), nada para `jarvas_eventos`.
  - `jarvas_eventos`: 254 linhas, a mais antiga de 2026-07-05; `processado` verdadeiro em 0; o maior payload
    tem 145 bytes; `pg_stat_user_indexes` dá 0 leituras para `jarvas_eventos_processado_idx`; nenhuma
    função de `public` cita `processado`, nenhuma visão depende da tabela; nenhum gatilho; regras:
    `insert_auth`, `select_gerencia`, `update_gerencia` e a RESTRICTIVE `tenant_isolation`; dono `postgres`,
    sem FORCE RLS.
  - Autores: desde 2026-07-08 todo `operator_id` é um `users.username` (23 linhas de 2026-07-07 não batem
    com ninguém de hoje). O gatilho grava o mesmo formato que o app já mandava.
  - `users_select_self` deixa cada login ler a própria linha em `users`: o gatilho do autor roda com o login
    de quem grava, como o de `operator_logs`.
  - 3 eventos `cliente.criado` com a chave `nome` (de 2026-07-24 a 2026-08-10); 49 atividades com `action_type` `[object Object]` (22 de
    `comanda:abrir`, 27 de `itens:lancar`, de 2026-07-26 a 2026-12-05), nenhuma no arquivo; 246 dos 254
    eventos passaram de 90 dias.
- **Decisões tomadas aqui:**
  - **Gatilho, não função de gravação.** Um gatilho BEFORE INSERT vale para a aba aberta antes do deploy sem
    mudar `emitirEvento` (que é da rodada 219) e não pode ser contornado por quem grava direto na tabela.
  - **Sem cadastro, autor vazio.** O modelo da 20270113 mantém o valor do aparelho quando o login não tem
    usuário; aqui não, porque o pedido é "o valor do navegador é ignorado". Fica `NULL`, e a gravação entra.
  - **A hora também é do banco.** Sem isso, um `created_at` no futuro deixava o evento fora da limpeza para
    sempre e dentro da janela de 7 dias do motor para sempre. O app nunca mandou `created_at`.
  - **O gatilho nunca recusa.** Sem `RAISE`; a remoção do nome só acontece com payload objeto. Quem recusa é
    o CHECK de tamanho, que nenhum evento de verdade alcança.
  - **RESTRICTIVE para UPDATE e DELETE**, além de tirar a regra da gerência: tirar a regra já fechava o
    UPDATE, mas uma regra permissiva nova (por exemplo, FOR ALL) reabriria em silêncio. É o mesmo padrão das
    tabelas de histórico (20261217). O dono do banco e o service role continuam passando, e são eles que
    limpam.
  - **Limite de 8192 bytes, validado nas linhas que já existem.** 56 vezes o maior payload de hoje; um erro
    longo do banco cabe com folga. `octet_length(payload::text)` é o mesmo número que a tela de logs veria.
  - **Anonimização por gatilho em `clientes`.** `AFTER UPDATE OF anonimizado ... WHEN (NEW.anonimizado IS
    TRUE)`: roda no mesmo passo do `UPDATE` que `anonimizarCliente` já faz, vale para a aba velha, e não
    precisa de chamada nova no app. A função roda como dono porque ninguém mais tem UPDATE na trilha; ela só
    tira a chave `nome`, só dos eventos com aquele `cliente_id` e só no estabelecimento do cliente
    (`e.tenant_id = NEW.tenant_id`). Reanonimizar limpa de novo (idempotente).
  - **Limpeza que apaga, no molde do arquivamento.** Mesmo formato de `arquivar_operator_logs`
    (`p_dias`, mínimo de 30, lote, só o servidor), com `p_dias_documento` (mínimo de 365) para a trilha do
    CPF. Todo dia às 7h30 UTC (4h30 de Brasília; aos domingos, meia hora depois do arquivamento). Lote de
    100 mil por dia, do mais antigo para o mais novo. Na construção era semanal; o ajuste 1 da revisão
    passou para diário (seção 12).
  - **Sem o pg_cron a migration não falha.** Só avisa como ligar (Database, Extensions, pg_cron, grátis) e
    reaplicar, como a do vigia.
  - **`excluirComanda` devolve erro próprio quando nenhuma linha sai** (`code: "comanda_nao_apagada"`,
    exportado como `COMANDA_NAO_APAGADA`). É a única forma de o resultado chegar à janela sem mudar o
    `ComandasProvider` (fora do território): `removePending` já devolve o `{ error }` de quem não é falha de
    rede. Quem mais usa a exclusão foi conferido: depois da venda, a remoção que não tira linha agora avisa
    "não saiu da tela" em vez de passar calada (a comanda voltaria; é o aviso certo); na fila sem internet, a
    exclusão sem linha sai da fila com registro de falha em vez de calada (resíduo 2); na transferência de
    itens (`src/features/pdv/acoesTransferencia.js`), duas mensagens que antes não apareciam passam a
    aparecer, e as duas dizem a verdade: a compensação da comanda nova que ainda está na fila sem internet
    (a gravação da origem falhou e o desfazer não acha a comanda nova no banco) agora avisa "os itens podem
    ter ficado duplicados. Confira as duas comandas." em vez de "Nada foi alterado", e é o caso, porque a
    comanda nova entra quando a fila sobe; e a comanda de origem que ficou vazia, quando outro aparelho já
    a tirou, agora avisa "a comanda de origem vazia não pôde ser removida" em vez de passar calada. Em
    todos esses caminhos, `removePending` (no `ComandasProvider`, fora do território) trata o
    `COMANDA_NAO_APAGADA` como falha comum: escreve no console, manda ao Sentry e devolve a comanda à lista
    local até o tempo real chegar (resíduo 7).
  - **Comanda virtual sem motivo.** O motivo de um cancelamento que não fica registrado em lugar nenhum seria
    pergunta inútil; a janela diz o que acontece e o botão já vem ligado.
  - **A frase do celular igual à do computador** (`Comanda aberta: 12`, `Itens lançados na Comanda 12 · 1
    tipo(s) · R$ 60,00`), com `name` e `role`: a tela de registros mostra `payload.msg`, e sem ela mostraria
    o código da ação.

### Por que a janela de cancelar é intuitiva
- A comanda que nunca foi salva diz isso em uma frase ("Esta comanda ainda não foi salva e nada foi lançado
  nela. Ela só sai da tela.") e não pede motivo: a pessoa entende que não perde nada e sai em um toque.
- A comanda salva continua como antes: motivo obrigatório, botão desligado até preencher.
- Quando a comanda já não estava aberta (fechada ou cancelada em outro aparelho), a tela não finge sucesso:
  diz "Nada foi cancelado, esta comanda já não está aberta. Ela pode ter sido fechada ou cancelada em outro
  aparelho." e volta para a lista, como a janela com senha já faz no mesmo caso.

## 4. Arquivos afetados
- `supabase/migrations/20270220_jarvas_trilha_de_eventos.sql` (nova)
- `scripts/cenarios-banco/111-jarvas-trilha-de-eventos.sql` (novo, 56 conferências: 49 na construção e 7 no ajuste 1)
- `src/lib/jarvasTrilhaDeEventosSqlGuard.test.js` (novo, 20 testes: 19 na construção e 1 no ajuste 1)
- `src/types/database.ts` (só `jarvas_eventos`: sem `processado`)
- `src/features/clientes/dados/clientes.js` e `clientes.test.js` (`cliente.criado` sem o nome)
- `src/features/comandas/dados/comandas.js` e `comandas.test.js` (novo) (`excluirComanda` e
  `COMANDA_NAO_APAGADA`)
- `src/features/pdv/desktop/pdv/ConfirmarCancelarPedido.jsx` e `ConfirmarCancelarPedido.test.jsx` (novo)
- `src/pages/mobile/hooks/useMobilePage.js` e `useMobilePage.test.jsx`
- `docs/03_REGRAS_DE_NEGOCIO/JARVAS.md` (seção nova "Trilha de eventos")
- Fora do território listado, só teste: os bancos falsos de `src/context/AppContext.cancelarComandaEItem.test.jsx`,
  `AppContext.offlinePontaAPonta.test.jsx` e `AppContext.vendaDaFilaNuncaSome.test.jsx` passaram a devolver
  a linha apagada no DELETE da comanda, como o banco faz com `select("id")` (e zero linhas quando a regra da
  mensalidade esconde a linha). Nenhuma asserção mudou.

## 5. Critérios de aceite
1. Para quem grava pelo app, o autor do evento é o usuário do login; o que o navegador manda não vale.
   Prova: cenário 111, "1. o autor gravado é o do login, não o que o navegador mandou (o defeito)" (visto
   falhando com a migration fora) e "1. sem autor mandado, o banco preenche pelo login"; no guarda, "o autor
   e a hora vêm do login de quem grava pelo app; o que o navegador manda não vale".
2. A hora do evento é a do banco para quem grava pelo app. Prova: "1. a hora é a do banco: a data mandada
   pelo navegador não vale, e a limpeza não é driblada".
3. O gatilho nunca recusa a gravação: a aba velha (mesmas colunas de hoje) grava, o login sem cadastro grava
   sem autor, e o servidor grava o autor e a hora que mandar. Prova: as gravações do bloco 1, "1. quem não
   tem cadastro grava, o gatilho nunca recusa", "1. e o autor fica vazio, não o que o navegador mandou", "1. o
   servidor grava o autor e a hora que mandar, como antes"; no guarda, "o gatilho roda antes de cada
   gravação..." e o mutante "o gatilho pode recusar a gravação".
4. Ninguém do app reescreve nem apaga evento, inclusive o registro de quem viu o CPF; são as RESTRICTIVE que
   recusam. Prova: bloco 2, "2. o gerente não troca quem viu o CPF de um cliente (o defeito)" (visto
   falhando), "2. nem o tipo nem o payload de evento nenhum", "2. nem apaga evento", "2. a admin também não
   reescreve nem apaga", "2. a regra de UPDATE da gerência saiu", "2. as travas de UPDATE e DELETE são
   RESTRICTIVE", "2. mesmo com uma regra permissiva nova para tudo, as RESTRICTIVE recusam UPDATE e DELETE" e
   "2. e os eventos continuam como foram gravados"; no guarda, "a gerência não reescreve evento...", "nenhuma
   migration depois desta devolve à gerência o UPDATE..." e a prova da regex da regra permissiva.
5. A leitura e o isolamento não mudam. Prova: "2. o gerente lê os eventos do estabelecimento, como antes", "2.
   o gerente da loja B não lê os eventos da loja A", "2. nem grava evento na loja A", "2. o caixa continua sem
   ler a trilha"; no guarda, "não abre nada...".
6. O payload tem no máximo 8192 bytes, e o maior evento de verdade cabe. Prova: bloco 3, "3. o payload com
   8193 bytes é recusado (o defeito)" (visto falhando), "3. o de 8192 bytes entra", "3. o maior evento de
   verdade (um erro longo do banco) entra com folga"; no guarda, "o payload tem limite de tamanho...".
7. `cliente.criado` leva só o `cliente_id`, no app e no banco (também vindo da aba velha). Prova:
   `clientes.test.js`, "o evento cliente.criado leva só o cliente_id, sem o nome" (visto falhando); cenário,
   "4. cliente.criado entra sem o nome, mesmo vindo da aba velha, e com o cliente_id (o defeito)" (visto
   falhando); no guarda, "cliente.criado entra sem o nome...".
8. Anonimizar o cliente tira o nome dos eventos dele, só no estabelecimento dele, sem apagar evento, sem
   mexer em outro cliente e sem trocar o autor. Prova: bloco 4, "4. o nome do cliente anonimizado sai dos
   eventos dele (o defeito)" (visto falhando em rodada separada do bloco), "4. os eventos continuam, com o
   cliente_id, só sem o nome", "4. o nome de outro cliente, editado sem anonimizar, fica", "4. o evento de
   outro estabelecimento não é tocado, nem com o mesmo cliente_id", "4. tirar o nome não troca o autor do
   evento"; no guarda, "anonimizar o cliente tira o nome dele dos eventos..." e a prova da regex (sem o
   filtro do estabelecimento, rodando como quem chama).
9. A limpeza apaga o que passou de 90 dias, em todos os estabelecimentos, e o registro de quem viu o
   documento só depois de 1 ano. Prova: bloco 5, "5. a limpeza semanal roda como o agendamento chama (o
   defeito: não havia limpeza)" (visto falhando: a função não existia), "5. o evento com mais de 90 dias
   sai", "5. o de 89 dias fica", "5. quem viu o documento de um cliente há 200 dias continua registrado", "5.
   e o registro sai depois de 1 ano", "5. a limpeza vale para todos os estabelecimentos"; no guarda, "a
   limpeza apaga o que passou de 90 dias..." e a prova da regex.
10. A limpeza recusa prazo curto e só o servidor chama. Prova: "5. menos de 30 dias é recusado", "5. menos de
    1 ano para o registro do documento é recusado", "5. o servidor limpa", "5. quem está logado no app não
    limpa, nem a gerência", "5. nem o visitante"; no guarda, "só o servidor limpa".
11. A limpeza anda em lotes, do mais antigo para o mais novo. Prova: bloco 6, "6. com lote de 1, apaga um
    evento só" e "6. o mais antigo primeiro; o resto fica para o dia seguinte" (era "para a próxima semana"
    até o ajuste 1).
12. O pg_cron agenda a limpeza (todo dia desde o ajuste 1, critério 22); sem ele, a migration aplica e só
    avisa. Prova: no guarda, "o pg_cron agenda a limpeza todo dia e, sem ele, a migration só avisa" e o
    mutante que troca o aviso por erro; o banco dos cenários não tem pg_cron, a montagem aplica a migration e o aviso "pg_cron não está
    ligado: a limpeza dos eventos do Jarvas não vai rodar sozinha..." aparece. Na produção o pg_cron está
    ligado (lido em `pg_extension`), e o mesmo formato de agendamento já roda o vigia.
13. A coluna `processado` e o índice dela saíram, os índices do motor ficam, e os tipos do app acompanham.
    Prova: bloco 7, "7. a coluna processado saiu" (visto falhando), "7. e o índice dela também", "7. os
    índices que o motor usa continuam"; no guarda, "a coluna processado e o índice dela saem do banco, e o app
    não fala mais neles".
14. O gatilho do autor roda com o login de quem grava; tirar o nome e limpar rodam como dono; todas com
    `search_path` fixo e fora do alcance de quem não precisa. Prova: bloco 8 (quatro conferências).
15. A migration aplica duas vezes e avisa o vigia. Prova: reaplicada à mão sobre o banco dos cenários, sem
    erro e com 0 mudanças no vigia; no guarda, "avisa o vigia do banco". A conferência fixa no fim do
    `rodar.sh` entra com o integrador (seção 10).
16. Cancelar a comanda que só existe na tela só fecha a tela: não pede motivo, não apaga nada no banco, não
    registra atividade nem cancelamento. Prova: `ConfirmarCancelarPedido.test.jsx`, "diz que nada foi salvo e
    não pede motivo" e "só fecha a tela: não apaga nada no banco, não registra atividade nem cancelamento"
    (vistos falhando).
17. `excluirComanda` pede de volta o id apagado; zero linhas volta com `COMANDA_NAO_APAGADA`; a recusa do
    banco e a falha de rede passam como vieram. Prova: `comandas.test.js` (5 testes; "pede de volta o id da
    linha apagada" e "quando nenhuma linha saiu..." vistos falhando).
18. A comanda que não saiu do banco não vira cancelamento: avisa e volta para a lista; outra falha não
    registra nada e deixa tentar de novo; a comanda salva sem item continua com motivo obrigatório e registra
    quando o banco confirma. Prova: os outros quatro testes de `ConfirmarCancelarPedido.test.jsx` ("quando a
    comanda não saiu do banco..." visto falhando).
19. O celular registra abrir comanda e lançar itens com o usuário na frente e a frase da tela de registros.
    Prova: `useMobilePage.test.jsx`, os três de "registro de atividade do garçom no celular" (vistos falhando).
20. O resto do PDV, do celular e da fila não muda. Prova: `npx vitest run src/features/pdv src/pages/mobile
    src/context` com 749 aprovados antes da correção (só os 6 novos falhando) e 755 depois.
21. **(Ajuste 1.)** Para quem grava pelo app, o número do evento (`id`) é o próximo da sequência; o id que o
    navegador manda não vale. Um estabelecimento não trava a trilha dos outros mandando ids à frente da
    contagem, e a recusa de chave repetida não conta a ninguém em que ponto está a contagem. Prova: cenário
    111, bloco 9, "9. o gerente da loja B grava com id explícito e o evento da loja A entra (o defeito)" e
    "9. o caixa manda o id de um evento que já existe e grava: a chave repetida não conta nada a quem não lê a
    trilha" (as duas vistas falhando sem a correção), "9. o gerente da loja B manda ids logo à frente da
    contagem e grava (o gatilho nunca recusa)", "9. e o registro de quem viu o CPF fica na loja A, com o autor
    do login", "9. com um id inventado também grava", "9. o id que o navegador manda não vale: o evento entra
    com o número da contagem" e "9. e os eventos da loja B também entraram, cada um com um número só dele";
    no guarda, "o autor, a hora e o número do evento vêm do banco para quem grava pelo app; o que o navegador
    manda não vale" (visto falhando com "o id do navegador ainda vale") e a prova da regex "a conferência pega
    o id do navegador de volta, mesmo só quando ele não manda id".
22. **(Ajuste 1.)** A limpeza roda todo dia, não toda semana. Prova: no guarda, "o pg_cron agenda a limpeza
    todo dia e, sem ele, a migration só avisa" (visto falhando com o agendamento `30 7 * * 0`) e o mutante
    que volta ao semanal; no cenário, "6. o mais antigo primeiro; o resto fica para o dia seguinte".

## 6. Edge cases
- **Aba aberta antes do deploy, depois da migration:** grava eventos com as mesmas colunas de sempre; o banco
  troca o autor e a hora e tira o nome de `cliente.criado`, e nunca recusa. Anonimiza pelo mesmo UPDATE, e o
  gatilho de `clientes` tira o nome. Ainda cancela a comanda virtual como antes (registro e
  `pedido.cancelado`) e o celular velho ainda grava a atividade trocada, até recarregar.
- **App novo, banco sem a migration:** nada depende dela. O `select("id")` depois do DELETE funciona em
  qualquer banco; `cliente.criado` sem o nome é só um payload menor.
- **Login sem cadastro em `users`** (conta da plataforma num estabelecimento, por exemplo): grava sem autor.
- **Comanda virtual com mesa ou cliente escolhidos:** nada disso foi para o banco; sair só fecha a tela.
- **Comanda virtual com itens no carrinho ainda não lançados:** o cabeçalho mostra "Cancelar comanda" porque
  nada foi lançado; a janela é a confirmação, e sair descarta o carrinho, como antes.
- **Comanda salva sem item, cancelada sem internet:** como antes, a exclusão vai para a fila, e a tela
  registra (o evento falha calado sem rede; E-8 dispensado).
- **Comanda fechada ou cancelada em outro aparelho antes do toque:** zero linhas, nada é registrado, a tela
  avisa e volta para a lista. Se o tempo real ainda não tinha tirado a comanda da lista, ela volta à lista até
  o aviso de exclusão chegar.
- **Comanda criada sem internet cuja gravação ainda está na fila, cancelada já com internet:** zero linhas,
  nada é registrado, a tela diz que ela já não está aberta; quando a fila sobe, a comanda aparece de novo na
  lista. Antes, a tela registrava um cancelamento e a comanda aparecia de novo do mesmo jeito.
- **Depois da venda, a remoção da comanda que não tira linha** (regra da mensalidade, ou a comanda criada sem
  internet ainda na fila): antes passava calada e a comanda voltava; agora o fim da venda avisa "não saiu da
  tela, NÃO cobre de novo", que é o caso.
- **Cliente reanonimizado, ou outro UPDATE com `anonimizado = true`:** a limpeza do nome roda de novo e não
  acha nada; idempotente.
- **Cliente apagado de vez (DELETE em `clientes`):** o app não apaga cliente (anonimiza); o gatilho é só de
  UPDATE (resíduo 4).
- **Evento com `cliente_id` de outro estabelecimento forjado no payload:** a limpeza do nome filtra pelo
  estabelecimento do cliente e não toca nele.
- **Primeira limpeza na produção:** 246 dos 254 eventos de hoje saem no primeiro domingo depois da migration
  (todos de julho a setembro). O motor lê 7 dias; nenhuma tela muda.
- **Volume grande:** 100 mil por dia somando todos os estabelecimentos (era por semana até o ajuste 1). Com
  1.200 eventos por dia por estabelecimento (200 vendas por dia, a conta do raio-x), dá para uns 80
  estabelecimentos; se a entrada passar disso, a limpeza fica para trás aos poucos (resíduo 3).
- **(Ajuste 1.) Login que manda `id` na gravação** (pela API, à mão; o app nunca manda): grava, com o número
  da contagem no lugar do que mandou. Ids logo à frente da contagem não travam os próximos eventos de
  ninguém, e o id de um evento que já existe não dá recusa de chave repetida.
- **(Ajuste 1.) A contagem pula de dois em dois para quem grava pelo app:** quando o app não manda `id`, o
  padrão da coluna já tirou um número e o gatilho tira outro. Nada lê o `id` como contagem; `bigint` não
  acaba.
- **(Ajuste 1.) O servidor que manda `id`** (service role, SQL Editor): grava o que mandar, como antes; só o
  ramo de quem grava pelo app troca o número.
- **(Ajuste 1.) Banco com a versão semanal do agendamento:** reaplicar a migration troca para o diário, pelo
  mesmo nome do agendamento.

## 7. Ordem segura de publicação
1. **Deploy do app.** O app novo funciona com o banco de hoje (seção 6). Mesclar na `main` antes da migration
   é seguro.
2. **Migration** `20270220_jarvas_trilha_de_eventos.sql` no SQL Editor. Idempotente; o banco novo aceita a aba
   velha (o gatilho não recusa nada que ela manda).
3. **Conferir, só lendo:**
   ```sql
   SELECT jobname, schedule, command, active FROM cron.job WHERE jobname = 'limpar-jarvas-eventos';
   SELECT policyname, permissive, cmd FROM pg_policies WHERE tablename = 'jarvas_eventos' ORDER BY policyname;
   SELECT count(*) AS coluna_processado FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'jarvas_eventos' AND column_name = 'processado';
   SELECT tgname FROM pg_trigger WHERE tgname IN ('jarvas_eventos_autor_do_login', 'clientes_anonimizado_limpa_eventos');
   ```
   Esperado: o agendamento `30 7 * * *` ativo; regras `insert_auth`, `select_gerencia`, `sem_delete`,
   `sem_update` e `tenant_isolation` (as três últimas RESTRICTIVE), sem `update_gerencia`; 0; os dois gatilhos.
4. **Recarregar as abas abertas** antes do deploy (caixa e celular), para a comanda virtual e a atividade do
   celular saírem do jeito novo.
5. **Pendências do dono** (seção 9), se quiser limpar o passado.

## 8. Resultado do build (2026-12-20)
20 de 20 critérios em sim. Vistos falhando antes da correção, pelo motivo certo: no cenário 111 com a
migration fora, "FALHOU: 1. o autor gravado é o do login, não o que o navegador mandou (o defeito)"; numa
cópia sem parar no primeiro erro, também "2. o gerente não troca quem viu o CPF de um cliente (o defeito)",
"3. o payload com 8193 bytes é recusado (o defeito)", "4. cliente.criado entra sem o nome... (o defeito)", a
função de limpeza inexistente nos blocos 5 e 6, "7. a coluna processado saiu" e o gatilho inexistente no bloco
8; e, com a primeira conferência do bloco 4 tirada, "4. o nome do cliente anonimizado sai dos eventos dele (o
defeito)". No app: o guarda, 16 de 19 (a migration não existia); `clientes.test.js`, o evento com o nome;
`comandas.test.js`, 2 (sem `select("id")` e sem erro para zero linhas); `ConfirmarCancelarPedido.test.jsx`, 3
(a comanda virtual ia ao banco, registrava e pedia motivo; zero linhas virava cancelamento);
`useMobilePage.test.jsx`, 3 (os argumentos trocados). Com a correção, 5 testes de contexto caíram porque os
bancos falsos não devolviam a linha apagada; ajustados como na seção 4.
Testes novos: 34 (19 no guarda, 1 em clientes, 5 em comandas, 6 na janela, 3 no celular); 49 conferências no
cenário 111. `npm run lint` sem erro; `npm test` 534 arquivos e 7675 testes, verde; `npm run build` limpo;
`npm run cenarios-banco` 1444 conferências, 0 falhas (1395 antes, com a migration fora, e 1 falha), e a
migration reaplicada à mão sem erro. Migration ainda não aplicada no Supabase.

## 9. Pendências do dono (escrita em produção)
1. **Tirar o nome dos 3 eventos `cliente.criado` antigos** (o gatilho só cuida do que entra depois e do
   cliente que for anonimizado). Rodar no SQL Editor, depois da migration:
   ```sql
   -- Conferir antes (só leitura): esperado 3.
   SELECT count(*) FROM public.jarvas_eventos WHERE tipo = 'cliente.criado' AND payload ? 'nome';
   -- Corrigir.
   UPDATE public.jarvas_eventos
      SET payload = payload - 'nome'
    WHERE tipo = 'cliente.criado' AND jsonb_typeof(payload) = 'object' AND payload ? 'nome';
   -- Conferir depois: esperado 0.
   SELECT count(*) FROM public.jarvas_eventos WHERE tipo = 'cliente.criado' AND payload ? 'nome';
   ```
   Os 3 são de 2026-07-24 a 2026-08-10 e sairiam de qualquer jeito na primeira limpeza semanal; a consulta
   só adianta.
2. **As 49 atividades do celular gravadas com os argumentos trocados** (o autor ficou com o nome da ação, a
   ação com `[object Object]`, e os dados se perderam). O autor de verdade não dá para recuperar. A correção
   recomendada põe a ação no lugar e uma frase legível na tela de registros:
   ```sql
   -- Conferir antes (só leitura): esperado comanda:abrir 22 e itens:lancar 27.
   SELECT operator_id AS acao, count(*) FROM public.operator_logs
    WHERE action_type = '[object Object]' AND payload IS NULL GROUP BY operator_id;
   -- Corrigir.
   UPDATE public.operator_logs
      SET action_type = operator_id,
          operator_id = 'desconhecido',
          payload = jsonb_build_object('msg', CASE operator_id
                      WHEN 'comanda:abrir' THEN 'Comanda aberta pelo celular (registro antigo, sem o autor)'
                      ELSE 'Itens lançados pelo celular (registro antigo, sem o autor)' END)
    WHERE action_type = '[object Object]' AND payload IS NULL
      AND operator_id IN ('comanda:abrir', 'itens:lancar');
   ```
   Se alguma já tiver ido para `operator_logs_arquivo` (depois de 180 dias, a partir de 2027-01-22), repetir
   o UPDATE lá. A outra saída é apagar as 49 linhas.
3. **Ligar o pg_cron** só se um dia aparecer desligado (hoje está ligado): Database, Extensions, pg_cron, e
   reaplicar a migration. É grátis.

## 10. O que o integrador precisa acrescentar
- **`scripts/cenarios-banco/rodar.sh`:** `20270220_jarvas_trilha_de_eventos` no fim da lista do `for m in`
  da reaplicação. A ordem entre ela e as 20270218 e 20270219 não importa (nenhuma das duas mexe em
  `jarvas_eventos`, nos gatilhos nem nas funções daqui). Se quiser o mesmo cerco das rodadas anteriores,
  acrescentar ao guarda `jarvasTrilhaDeEventosSqlGuard.test.js` a conferência "entra na reaplicação dos
  cenários de banco" no molde do `vendaItensCancelamentoAutorizadoPorSqlGuard.test.js`.
- **`supabase/schema.sql`:**
  - no `CREATE TABLE public.jarvas_eventos`: tirar `processado boolean NOT NULL DEFAULT false,` e acrescentar
    `CONSTRAINT jarvas_eventos_payload_tamanho CHECK (octet_length(payload::text) <= 8192) -- 20270220`;
  - tirar `CREATE INDEX jarvas_eventos_processado_idx ...`;
  - no resumo de RLS: `jarvas_eventos → jarvas_eventos_insert_auth ; jarvas_eventos_select_gerencia ;
    RESTRICTIVE jarvas_eventos_sem_update e jarvas_eventos_sem_delete (20270220; a update_gerencia saiu)`;
  - na lista de FUNÇÕES: `jarvas_eventos_autor_do_login()` (gatilho BEFORE INSERT: autor e hora do login),
    `jarvas_eventos_sem_nome_do_cliente()` (gatilho `clientes_anonimizado_limpa_eventos`) e
    `limpar_jarvas_eventos(p_dias, p_dias_documento, p_lote)` (só service role; pg_cron
    `limpar-jarvas-eventos` todo dia às 7h30 UTC), todas da 20270220; na descrição do gatilho do autor,
    "autor, hora e id do login" (o id vem da sequência, ajuste 1);
  - divergência achada no ajuste 1, para conferir: o `schema.sql` declara `id bigint PRIMARY KEY GENERATED
    BY DEFAULT AS IDENTITY`, mas a produção tem `bigserial` (lido em 2026-12-20: `attidentity` vazio,
    sequência `public.jarvas_eventos_id_seq`), como a 20260703 criou. O gatilho funciona nos dois casos
    (`pg_get_serial_sequence` acha a sequência dos dois), mas o `schema.sql` deveria dizer `bigserial`.
- **Notas de atualização:** para quem usa, "o registro do Jarvas passa a mostrar quem fez de verdade e não pode
  ser reescrito; o nome do cliente removido sai do registro; o registro guarda 90 dias (1 ano para quem viu o
  CPF); cancelar uma comanda que ainda não foi salva só fecha a tela; o celular volta a mostrar quem abriu a
  comanda".

## 11. Resíduos (registrados, fora deste item)
1. **`emitirEvento` ainda manda `operator_id`** (`src/features/jarvas/dados/jarvas.js`, da rodada 219). O
   banco ignora para quem grava pelo app; tirar do JS é limpeza para o dono do arquivo.
2. **A fila sem internet e a exclusão sem linha.** O reenvio da exclusão que já tinha chegado ao banco (a
   resposta se perdeu) volta com zero linhas e sai da fila com registro de falha, em vez de calado. O
   resultado é o mesmo (a op sai da fila); é só barulho no Sentry. Tratar `COMANDA_NAO_APAGADA` como já feito
   no reenvio de `delete` é uma linha em `src/app/useDrenoFilaOffline.js`, fora do território.
3. **Lote de 100 mil por dia** para todos os estabelecimentos juntos (era por semana até o ajuste 1). Com o
   volume de hoje sobra muito; se a entrada passar de 100 mil eventos por dia (uns 80 estabelecimentos com
   200 vendas por dia), subir o lote ou fazer a função repetir lotes com um teto de voltas.
4. **Cliente apagado de vez** (DELETE em `clientes`, permitido à gerência pela regra antiga) não limpa o nome
   dos eventos; o app só anonimiza. Se um dia houver exclusão física, estender o gatilho.
5. **Sem lista de tipos aceitos** nem limite para `tipo` e `modulo`; a limpeza de 90 dias e o limite do
   payload contêm o estrago.
6. **Comanda salva sem item que é cancelada** continua emitindo `pedido.cancelado` com `itens: 0`; o raio-x
   sugeriu `pedido.descartado`. Fica com a rodada 219, que passa a ler os cancelamentos da fonte de verdade.
7. **(Ajuste 1.) `removePending` trata o `COMANDA_NAO_APAGADA` como falha comum.** Cada vez que o toque em
   cancelar vem depois de outro aparelho fechar a comanda (o caminho comum, não só a fila sem internet do
   resíduo 2), o `ComandasProvider` escreve `removePending error` no console, manda ao Sentry com
   `reportarFalha` e devolve a comanda à lista local até o aviso de exclusão do tempo real chegar. A tela
   diz a coisa certa ("Nada foi cancelado, esta comanda já não está aberta..."); o que sobra é barulho no
   Sentry e a comanda que volta à lista por um instante. A correção, para quem é dono do arquivo
   (`src/context/ComandasProvider.jsx`, fora do território), é uma condição a mais no `console.error` e no
   `reportarFalha`: com `error.code === COMANDA_NAO_APAGADA`, não escrever no console nem mandar ao Sentry,
   e continuar restaurando a comanda e devolvendo `{ error }`. A restauração fica porque é certa quando a
   comanda ainda está na fila sem internet (ela entra quando a fila subir) e some sozinha, com o tempo
   real, quando outro aparelho já a tirou.
8. **(Ajuste 1.) Quem lê a trilha ainda vê em que ponto está a contagem de todos.** O gerente lê os `id` dos
   eventos do próprio estabelecimento, e o número vem da sequência que todos os estabelecimentos dividem;
   pela diferença entre dois eventos, ele estima quantos eventos o sistema inteiro gravou no meio. Não há
   mais recusa que conte isso a quem não lê (o caixa), e a estimativa é grosseira (a contagem pula de dois
   em dois). É o mesmo de toda tabela com `bigserial` no banco (vendas, pedidos, comandas); resolver é
   decisão de plataforma (ids sem ordem, como `uuid`), não desta trilha.

## 12. Ajuste 1 da revisão (2026-12-20)
O revisor independente pediu um ponto obrigatório e dois menores. Os três foram confirmados no código e
corrigidos ou registrados; não houve discordância.

### Ponto obrigatório: a trilha podia ser travada por outro estabelecimento
- **O defeito.** O gatilho cuidava do autor, da hora e do nome, mas aceitava o `id` que o navegador manda. A
  chave vem de uma sequência que todos os estabelecimentos dividem. Um login de um estabelecimento gravava,
  pela API, eventos com ids logo à frente da sequência, e os próximos eventos de todos os outros
  estabelecimentos falhavam com `23505` (chave repetida). Como `emitirEvento` é fire-and-forget, a falha
  não aparecia em lugar nenhum, e valia também para `cliente.documento_visualizado`, o registro LGPD que
  esta rodada quer honesto. A mesma recusa servia de oráculo: até o caixa, que não lê a trilha, descobria
  em que ponto estava a contagem global. Já existia antes da rodada (a regra de INSERT não mudou), mas toca
  o objeto da rodada e passa de um estabelecimento para outro.
- **A correção.** No ramo de quem grava pelo app (`authenticated`), o gatilho troca o número:
  `NEW.id := nextval(pg_get_serial_sequence('public.jarvas_eventos', 'id'));`. A aba velha nunca manda id e
  continua gravando; o gatilho continua sem recusar nada. O servidor grava o id que mandar.
- **Por que no gatilho, e não tirando a permissão de INSERT na coluna `id`.** As duas fecham o defeito. O
  gatilho mantém a regra da rodada de que a gravação do app nunca é recusada (quem manda id grava, com o
  número da contagem), cabe no objeto que a rodada já cria, e não depende de nenhuma migration futura não
  devolver a permissão da tabela inteira (um `GRANT ALL ... TO authenticated` reabriria a coluna calado). O
  preço é a contagem pular de dois em dois para quem grava pelo app (o padrão da coluna tira um número antes
  do gatilho), sem efeito nenhum.
- **A permissão que o gatilho usa já existia.** O gatilho roda como quem grava, e `nextval` pede uso da
  sequência. Na produção, lido em 2026-12-20 só com SELECT de catálogo: `authenticated` tem USAGE e UPDATE
  em `public.jarvas_eventos_id_seq`, a mesma permissão que o padrão da coluna (`bigserial`) já usa a cada
  gravação do app. No banco dos cenários, o mesmo (`supabase-minimo.sql` dá tudo nas sequências a
  `authenticated`, como o Supabase).

### Menor 1: a limpeza ficava para trás com uns 12 estabelecimentos
- Confirmado: 100 mil por semana somando todos os estabelecimentos, contra uns 1.200 eventos por dia por
  estabelecimento com 200 vendas por dia, fica para trás a partir de uns 12 estabelecimentos, e a tabela
  volta a crescer sem aviso, contra o alvo de vender em escala (decisão 017).
- **Corrigido:** o agendamento passou a ser diário (`30 7 * * *`), com o mesmo lote; dá para uns 80
  estabelecimentos nesse volume. Reaplicar troca o agendamento semanal pelo diário, pelo mesmo nome. A
  outra saída (a função repetir lotes até apagar menos que o lote) fica no resíduo 3 para quando a conta
  passar disso.

### Menor 2: o que a exclusão sem linha muda fora da janela de cancelar
- Confirmado: `removePending` trata o `COMANDA_NAO_APAGADA` como falha comum (console, Sentry e a comanda de
  volta à lista local), no caminho comum de cancelar depois de outro aparelho fechar a comanda; e a
  transferência de itens (`acoesTransferencia.js`) não estava na lista de quem usa a exclusão.
- **Registrado** na seção 3 (a transferência, com as duas mensagens novas, que dizem a verdade) e no
  resíduo 7 (o barulho no Sentry e a correção de uma linha no `ComandasProvider`, fora do território).

### Critérios novos
21 e 22 (seção 5). Os critérios 11 e 12 trocaram o nome da conferência e do teste que os prova; os casos de
borda ganharam o id mandado pelo login, a contagem que pula de dois em dois, o servidor que manda id e o
banco com o agendamento semanal; os resíduos ganharam o 7 e o 8.

### Resultado (2026-12-20)
Vistos falhando antes da correção, pelo motivo certo: no cenário 111, "FALHOU: 9. o gerente da loja B grava
com id explícito e o evento da loja A entra (o defeito)" (1445 conferências e 1 falha na suíte inteira) e,
numa cópia do bloco 9 sem essa conferência, "FALHOU: 9. o caixa manda o id de um evento que já existe e
grava..."; no guarda, 4 de 20, com "o id do navegador ainda vale" e o agendamento `30 7 * * 0`. Com a
correção: guarda 20 de 20; cenário 111 com 56 conferências (eram 49); `npm run cenarios-banco` 1451
conferências, 0 falhas; a migration reaplicada duas vezes à mão sem erro, e o gatilho do banco com a linha
do id. Testes novos: 1 no guarda (a prova da regex do id), mais a conferência do id no teste do autor e o
mutante do agendamento semanal no teste da regex do agendamento; 7 conferências no cenário 111. `npm run
lint` sem erro; `npm test` 534 arquivos e 7676 testes, verde; `npm run build` limpo. Migration ainda não
aplicada no Supabase.
