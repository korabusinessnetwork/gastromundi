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
  revisão, seção 12); o valor mandado pelo navegador é ignorado. Antes de criar o gatilho, a migration
  confere que a sequência do número pertence à coluna e que o app pode usá-la, e para alto se não (ajuste 2
  da revisão, seção 13). A regra de UPDATE da gerência sai, e duas regras RESTRICTIVE fecham UPDATE e DELETE. O payload ganha limite de 8192 bytes.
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
  - **A migration confere a sequência antes do gatilho, e para alto** (ajuste 2 da revisão). O gatilho tira
    o número do evento da sequência da coluna; se ela não pertencer à coluna, ou se o app não puder usá-la,
    toda gravação do app falharia calada. Falhar ao aplicar, com a frase do que conferir, é melhor do que um
    gatilho que derruba cada gravação sem ninguém ver.
  - **Ids plantados antes da migration ficam com uma conferência só de leitura e uma correção do dono, não
    com a migration** (ajuste 2 da revisão). A migration não leva a contagem até o maior id sozinha: um id
    plantado perto do fim do `bigint` faria a contagem acabar, e aí toda gravação de todos os
    estabelecimentos falharia. A conferência mostra o número ao dono antes de qualquer escrita (seção 7 e
    pendência 4).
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
- `scripts/cenarios-banco/111-jarvas-trilha-de-eventos.sql` (novo, 65 conferências: 49 na construção, 7 no ajuste 1 e 9 no ajuste 2)
- `src/lib/jarvasTrilhaDeEventosSqlGuard.test.js` (novo, 22 testes: 19 na construção, 1 no ajuste 1 e 2 no ajuste 2)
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
   documento só depois de 1 ano. Prova: bloco 5, "5. a limpeza roda como o agendamento chama (o defeito:
   não havia limpeza)" (visto falhando: a função não existia), "5. o evento com mais de 90 dias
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
23. **(Ajuste 2.)** A migration para, alto, antes de criar o gatilho, quando a sequência da coluna `id` não
    pertence à coluna ou quando quem grava pelo app não pode usá-la; com as duas certas, ela aplica. Prova:
    cenário 111, bloco 10, "10. a migration para, alto, quando a sequência não pertence à coluna (o defeito)"
    e "10. e também quando o app não pode usar a sequência" (as duas vistas falhando sem a correção), "10. com
    a sequência da coluna e o app podendo usá-la, a migration aplica" e, o porquê, "10. sem a sequência da
    coluna, o gatilho derrubaria toda gravação do app, até o registro de quem viu o CPF"; no guarda, "a
    migration para alto, antes de criar o gatilho, se a sequência do número do evento não pertence à coluna
    ou o app não pode usá-la" (visto falhando com "sem a conferência da sequência") e a prova da regex "a
    conferência pega a migration sem a conferência da sequência, que só avisa, ou que confere depois do
    gatilho".
24. **(Ajuste 2.)** Ids plantados antes da migration são achados pela conferência só de leitura da seção 7, e
    a correção da pendência 4 devolve a gravação sem puxar a contagem para trás. Prova: cenário 111, bloco
    11, "11. antes da migration, a loja B planta ids à frente da contagem", "11. a conferência da seção 7
    acha os ids plantados (o maior id passa da contagem)", "11. depois da correção, a conferência fica
    limpa", "11. e a loja A grava de novo, sem chave repetida, inclusive quem viu o CPF" (vista falhando numa
    cópia sem a correção) e "11. e a correção não mexe na contagem quando ela já está à frente".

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
- **Primeira limpeza na produção:** 246 dos 254 eventos de hoje saem na primeira limpeza, na madrugada
  seguinte à migration (7h30 UTC, 4h30 de Brasília), todos de julho a setembro. O motor lê 7 dias; nenhuma tela muda.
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
- **(Ajuste 2.) Ids plantados entre hoje e a migration:** até a migration, o banco aceita o id do navegador.
  Ids plantados à frente da contagem nesse meio tempo continuam derrubando gravações depois dela (metade
  delas, porque a contagem anda de dois em dois). A conferência da seção 7 acha; a correção é a pendência 4.
  Lido na produção em 2026-12-20: o maior id é 254 e a contagem está em 254, nada plantado.
- **(Ajuste 2.) Sequência que não pertence à coluna, ou que o app não pode usar:** a migration para ao
  aplicar, com a frase do que conferir, e nada é aplicado. Na produção, lido em 2026-12-20, as duas estão
  certas.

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
   SELECT pg_get_serial_sequence('public.jarvas_eventos', 'id') AS sequencia,
          has_sequence_privilege('authenticated', pg_get_serial_sequence('public.jarvas_eventos', 'id'), 'USAGE, UPDATE') AS app_usa,
          (SELECT max(id) FROM public.jarvas_eventos) AS maior_id,
          (SELECT last_value FROM public.jarvas_eventos_id_seq) AS contagem;
   ```
   Esperado: o agendamento `30 7 * * *` ativo; regras `insert_auth`, `select_gerencia`, `sem_delete`,
   `sem_update` e `tenant_isolation` (as três últimas RESTRICTIVE), sem `update_gerencia`; 0; os dois gatilhos;
   `public.jarvas_eventos_id_seq`, verdadeiro, e `maior_id` menor ou igual a `contagem` (ajuste 2 da
   revisão). Se `maior_id` passar da `contagem`, há ids plantados antes da migration: pendência 4.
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
   Os 3 são de 2026-07-24 a 2026-08-10 e sairiam de qualquer jeito na primeira limpeza diária; a consulta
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
4. **(Ajuste 2.) Só se a conferência da seção 7 mostrar `maior_id` acima da `contagem`:** levar a contagem até
   o maior id, só para a frente (não faz nada quando a contagem já está à frente):
   ```sql
   SELECT setval(pg_get_serial_sequence('public.jarvas_eventos', 'id'), max(id))
     FROM public.jarvas_eventos
   HAVING max(id) > (SELECT last_value FROM public.jarvas_eventos_id_seq);
   ```
   Antes, olhar o número: se o maior id for absurdo (perto de 9,2 quintilhões, o fim do `bigint`), não rodar
   o `setval`, porque a contagem acabaria e toda gravação falharia; apagar as linhas plantadas, que são
   forjadas. É o mesmo caminho conferido no bloco 11 do cenário 111. Em 2026-12-20 não havia nada plantado.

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
- **(Ajuste 2.) Backlog:** abrir a frente do resíduo 9 (o mesmo travamento entre estabelecimentos em
  `operator_logs`, `products` e `users`), com prioridade alta.
- **(Ajuste 2.) `supabase/schema.sql`, a mesma divergência em mais quatro tabelas, para conferir:** na produção
  (lido em 2026-12-20, `attidentity` vazio), `operator_logs`, `products`, `users` e `fechamentos` têm
  `bigserial`, e o `schema.sql` declara `GENERATED BY DEFAULT AS IDENTITY` nas quatro. Só `grupos_categoria`
  é identity na produção (`ALWAYS`).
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
   em dois). É o mesmo das outras tabelas com chave numérica de uma sequência que todos os estabelecimentos
   dividem: `operator_logs`, `products`, `users` e `fechamentos`. Venda, pedido e comanda
   não entram: `sales`, `vendas` e `pending` têm chave `text`, e `delivery_pedidos` e `venda_itens`, `uuid`
   (até o ajuste 2 este resíduo citava "vendas, pedidos, comandas", o que estava errado). Resolver é decisão
   de plataforma (ids sem ordem, como `uuid`), não desta trilha.
9. **(Ajuste 2, prioridade alta, vira frente própria.) O travamento entre estabelecimentos que o ajuste 1
   fechou aqui continua aberto em `operator_logs`, `products` e `users`.** As três têm chave numérica de uma
   sequência que todos os estabelecimentos dividem, e o banco aceita o `id` que o navegador manda. Na
   produção, lido em 2026-12-20 só com SELECT de catálogo: as três são `bigserial`, `authenticated` tem
   INSERT na coluna `id`, e cada uma tem uma regra de INSERT que deixa o app gravar. Prova no banco dos
   cenários, com a 20270220 aplicada: um login da loja B grava ids logo à frente da contagem, sem recusa, e a
   gravação seguinte da loja A falha com `23505 duplicate key value violates unique constraint`, nas três:
   - `operator_logs` (o registro de atividades): qualquer login grava (regra `oplogs_insert_auth`), até o
     caixa. Cada id plantado derruba uma gravação de outro estabelecimento, calada, porque `logAction` é
     fire-and-forget: some do registro quem cancelou, quem fez sangria, quem deu desconto.
   - `products`: gerente e admin gravam. Cada id plantado derruba o cadastro de um produto em outro
     estabelecimento e um lote inteiro da importação de cardápio (`importar-dados`, que grava pelo servidor,
     mas tira o número da mesma sequência).
   - `users`: a admin grava. Cada id plantado derruba o cadastro de um funcionário em outro estabelecimento
     e, pelo servidor, a criação do primeiro usuário de um estabelecimento novo (`provisionar-estabelecimento`
     e `cadastro-self-service`): a entrada de clientes novos da plataforma.

   Hoje nada está plantado (maior id e contagem: `operator_logs` 906 e 906, `users` 22 e 22, `products` 303
   e 331). Fora do caso: `fechamentos` também aceita o id na permissão, mas o gatilho
   `fechamento_so_pela_funcao` recusa toda gravação direta do app (conferido na produção) e só `fechar_caixa`
   grava, sem mandar id; `grupos_categoria` é `GENERATED ALWAYS`, e a API não manda `OVERRIDING SYSTEM
   VALUE`. A correção é a do ajuste 1: em `operator_logs`, uma linha no ramo `authenticated` do gatilho
   `operator_logs_autor_do_login` (`NEW.id := nextval(pg_get_serial_sequence('public.operator_logs',
   'id'));`), com a mesma conferência da sequência antes; em `products` e `users`, que não têm gatilho
   BEFORE INSERT, um gatilho igual ou tirar do `authenticated` o INSERT da coluna `id`. Atenção: `REVOKE
   INSERT (id)` sozinho não basta (conferido no banco dos cenários: a permissão de INSERT na tabela inteira
   cobre a coluna); é preciso tirar o INSERT da tabela e devolver coluna por coluna, menos `id`, e conferir
   antes se o app manda `id` em algum lugar. Ids plantados antes da correção pedem a mesma conferência e o
   mesmo `setval` da pendência 4. Fora do território desta rodada (tabelas e gatilhos de outras frentes).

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

## 13. Ajuste 2 da revisão (2026-12-20)
O revisor independente pediu um ponto obrigatório e três menores. Os quatro foram confirmados no código, no
banco dos cenários e, só lendo, na produção. O menor 2 e o menor 3 foram corrigidos; o menor 1 ficou com uma
conferência só de leitura e uma correção do dono, a primeira das duas saídas que o revisor deu (o porquê
está abaixo); o obrigatório ficou registrado, porque consertar é fora do território. Não houve discordância.

### Ponto obrigatório: o mesmo travamento em outras tabelas, e os exemplos errados do resíduo 8
- **Confirmado, e maior do que o pedido.** No banco dos cenários, com a 20270220 aplicada, a sonda do
  revisor se repete nas três tabelas, não só em `operator_logs`: um login da loja B (caixa em
  `operator_logs`, gerente em `products`, admin em `users`) grava ids logo à frente da contagem, sem recusa,
  e a gravação seguinte da loja A, do jeito do app (sem id), falha com `23505 duplicate key value violates
  unique constraint "operator_logs_pkey"` (e `"products_pkey"`, `"users_pkey"`). Na produção, só lendo o
  catálogo: as três são `bigserial`, `authenticated` tem INSERT na coluna `id`, e cada uma tem uma regra
  permissiva de INSERT. Em `users`, o id plantado também derruba a criação do primeiro usuário de um
  estabelecimento novo (`provisionar-estabelecimento` e `cadastro-self-service` gravam pelo servidor, sem
  mandar id, e tiram o número da mesma sequência).
- **`fechamentos` foi conferida e fica fora:** o gatilho `fechamento_so_pela_funcao` está ligado na produção
  e recusa toda gravação direta do app, e `fechar_caixa` não manda id. `grupos_categoria` também fica fora
  (`GENERATED ALWAYS`).
- **Os exemplos do resíduo 8 estavam errados**, como o revisor disse: `sales`, `vendas` e `pending` têm chave
  `text`, `delivery_pedidos` e `venda_itens` têm `uuid`, e não existe tabela `comandas` nem `pedidos`.
- **Registrado:** o resíduo 8 com as tabelas certas; o resíduo 9, novo, com prioridade alta, a prova, o
  alcance, o que fica fora e a correção sugerida (inclusive que `REVOKE INSERT (id)` sozinho não basta,
  conferido no banco dos cenários); na seção 10, a frente no backlog para o integrador e a mesma divergência
  do `schema.sql` (identity no arquivo, `bigserial` na produção) em mais quatro tabelas.

### Menor 1: ids plantados antes da migration
- **Confirmado.** No banco dos cenários, com o gatilho desligado (como antes da migration), a loja B planta 20
  ids à frente da contagem; com o gatilho ligado, 10 de 20 gravações da loja A
  (`cliente.documento_visualizado`) falham com chave repetida.
- **Feito:** a conferência só de leitura entrou na seção 7, item 3, junto com a do menor 2, e a correção
  ficou como pendência 4 do dono, só para a frente (`HAVING max(id) > last_value`). O bloco 11 do cenário 111
  roda exatamente esses comandos: a conferência acha os ids plantados, a correção deixa a conferência
  limpa, a loja A grava de novo, e rodar a correção com a contagem à frente não a puxa para trás. Sem a
  correção, "11. e a loja A grava de novo..." falha.
- **Por que não dentro da migration** (a outra saída que o revisor deu). O `setval` com
  `GREATEST(last_value, max(id))` é idempotente, mas confia no maior id: um id plantado perto do fim do
  `bigint` (9.223.372.036.854.775.807) levaria a contagem até lá, a gravação seguinte falharia com o fim da
  sequência, e a trilha de todos os estabelecimentos pararia de vez. Sem o `setval`, um id desses só fica
  parado na tabela. A conferência mostra o número ao dono antes de qualquer escrita. Lido na produção em
  2026-12-20: maior id 254, contagem 254, nada plantado.

### Menor 2: o gatilho derrubaria toda gravação se a sequência não fosse da coluna
- **Confirmado.** Com `ALTER SEQUENCE public.jarvas_eventos_id_seq OWNED BY NONE`, toda gravação do app falha
  com `23502 null value in column "id"`, inclusive a de quem viu o CPF (está no cenário: "10. sem a
  sequência da coluna, o gatilho derrubaria toda gravação do app, até o registro de quem viu o CPF").
- **Corrigido:** antes do gatilho, um bloco `DO` confere `pg_get_serial_sequence('public.jarvas_eventos',
  'id')` e `has_sequence_privilege('authenticated', ..., 'USAGE, UPDATE')` (o `nextval` pede uma das duas) e
  para a migration com a frase do que conferir. Aplicada à mão com a sequência solta, a migration para com
  "A coluna id de jarvas_eventos não tem sequência própria, e o gatilho do autor não teria de onde tirar o
  número do evento: toda gravação do app falharia. Confira a coluna id antes de aplicar esta migration.", e
  nada é aplicado. O bloco 10 do cenário 111 aplica a migration lida do arquivo nos três casos (certa,
  sequência solta, sem permissão do app); o guarda cobra o bloco antes do gatilho, com mutantes; a mesma
  leitura está na conferência da seção 7. Na produção, lido em 2026-12-20: a sequência pertence à coluna
  (`pg_depend` com `deptype` `a`) e `authenticated` tem USAGE nela.
- O gatilho continua sem recusar nada: quem recusa é a migration, na hora de aplicar.

### Menor 3: texto de quando a limpeza era semanal
- **Confirmado e corrigido:** na seção 6, "no primeiro domingo depois da migration" virou "na primeira
  limpeza, na madrugada seguinte à migration (7h30 UTC, 4h30 de Brasília)"; na pendência 1, "primeira
  limpeza semanal" virou "primeira limpeza diária"; no cenário 111, o rótulo virou "5. a limpeza roda como o
  agendamento chama (o defeito: não havia limpeza)", e o critério 9 cita o rótulo novo. As outras menções a
  "semanal" no spec contam como era antes do ajuste 1 e ficam.

### Critérios novos
23 e 24 (seção 5). O critério 9 trocou o nome da conferência que o prova; os casos de borda ganharam os ids
plantados antes da migration e a sequência que não pertence à coluna; a seção 7 ganhou a conferência da
sequência e dos ids; as pendências ganharam a 4; os resíduos ganharam o 9, e o 8 foi corrigido.

### Resultado (2026-12-20)
Vistos falhando antes da correção, pelo motivo certo: no guarda, 2 de 22 ("sem a conferência da sequência",
e a prova da regex sem o bloco para conferir); no cenário 111, "FALHOU: 10. a migration para, alto, quando a
sequência não pertence à coluna (o defeito)" e, numa cópia sem parar no primeiro erro, "FALHOU: 10. e também
quando o app não pode usar a sequência"; numa cópia sem a correção da pendência 4, "FALHOU: 11. e a loja A
grava de novo, sem chave repetida, inclusive quem viu o CPF". Com a correção: guarda 22 de 22; cenário 111 com
65 conferências (eram 56); `npm run cenarios-banco` 1460 conferências, 0 falhas (1451 antes do ajuste); a
migration reaplicada duas vezes à mão sem erro e, com a sequência solta, parando com a frase certa. Testes
novos: 2 no guarda; 9 conferências no cenário 111. `npm run lint` sem erro; `npm test` 534 arquivos e 7678
testes, verde; `npm run build` limpo. Migration ainda não aplicada no Supabase.
