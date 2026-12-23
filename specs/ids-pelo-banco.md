# TD054: um estabelecimento não planta mais números (id) à frente da contagem para fazer as gravações de outro falharem

## 1. Escopo
O registro de atividades (`operator_logs`), os produtos (`products`) e os funcionários (`users`) têm a chave
numérica tirada de uma sequência que todos os estabelecimentos dividem, e o banco aceitava o número que o
navegador manda. Um login de um estabelecimento gravava linhas com números logo à frente da contagem, ou trocava
por UPDATE o número de um produto ou funcionário dele para lá, e a gravação seguinte de todos os outros
estabelecimentos falhava com chave repetida (23505). O que muda:

- **O número de cada gravação do app vem do banco.** Um gatilho `id_pelo_banco` (BEFORE INSERT OR UPDATE OF id)
  nas três tabelas: para quem grava pelo app, o número da linha nova é sempre o próximo da sequência da coluna, e o
  UPDATE nunca troca o número de uma linha. O id que o navegador manda não vale, nos dois casos.
- **O gatilho nunca recusa.** Quem manda um número grava do mesmo jeito, com o número da contagem; a chave
  repetida deixa de existir e, com ela, a recusa que contava a qualquer login em que ponto estava a contagem.
- **O servidor grava como antes.** As funções de borda (service role), o pg_cron e o SQL Editor gravam o número
  que mandarem, para importação ou cópia entre ambientes. Hoje nenhum caminho do servidor manda número.
- **A função do banco que o app chama também recebe o número da contagem** (`jarvas_importar_cardapio` e
  qualquer outra SECURITY DEFINER que grave nas três tabelas): ela roda como dono, mas com o token do app.
- **A migration confere as sequências antes de criar os gatilhos** e para alto se a sequência não pertence à
  coluna ou se o app não pode usá-la, como a 20270220.
- **O app não muda.** Todas as gravações do app nas três tabelas já deixam o número com o banco (seção 3.4).
  Nada muda na tela, na fila sem internet ou na aba aberta antes do deploy.

## 2. Fora de escopo
- O delivery. Nenhuma tabela do delivery está exposta: `delivery_origens` tem número de sequência, mas o app não
  grava nela (nem INSERT nem UPDATE na coluna); as outras tabelas do delivery têm chave `uuid` ou não têm
  sequência. O gatilho `products_publica_no_delivery` (AFTER INSERT, do delivery) não foi tocado e lê o número
  final da linha, o que o banco escolheu.
- `jarvas_eventos`: já fechada pela 20270220 (o gatilho do autor tira o número da sequência e as regras
  RESTRICTIVE fecham o UPDATE). Não entra no gatilho novo, para a contagem não pular de três em três.
- `fechamentos` e `grupos_categoria`: conferidas e não expostas (seção 3.2). Não ganham gatilho.
- Ids que já possam ter sido plantados antes da migration: a correção é escrita em produção e fica com o dono
  (seção 9), com a conferência só de leitura na seção 7.
- O número que a tela mostra continuar dizendo, pela diferença entre dois cadastros, quanto o sistema inteiro
  gravou no meio (resíduo 2): decisão de plataforma (ids sem ordem), não desta rodada.
- A divergência do `schema.sql` (identity no arquivo, `bigserial` em produção) em `operator_logs`, `products`,
  `users` e `fechamentos`: registrada pela rodada 220 para o integrador; o gatilho funciona com as duas formas.

## 3. Origem e decisões que este item honra

### 3.1 Origem
TD054 do backlog (prioridade alta) e resíduo 9 de `specs/jarvas-trilha-de-eventos.md`: a rodada 220 fechou o
mesmo defeito em `jarvas_eventos` e provou, no banco dos cenários, que um login da loja B grava ids logo à frente
da contagem nas três tabelas e que a gravação seguinte da loja A falha com 23505. O pedido do dono foi "Sim" a
começar pelo TD054. O cenário 150 refaz a prova nas três tabelas e acrescenta o caminho por UPDATE, que esta
rodada achou (seção 3.3).

### 3.2 O levantamento
Toda tabela de `public` com coluna de número preenchida por sequência (DEFAULT nextval ou identity). Lido no
banco dos cenários e na produção em 2026-12-23, só com SELECT em catálogo (`pg_class`, `pg_attribute`,
`pg_attrdef`, `pg_sequences`, `pg_policies`, `pg_trigger`, `pg_proc`, `has_column_privilege`,
`has_sequence_privilege`), sem ler dado de cliente. As duas bases deram as mesmas 14 tabelas. Todas as
sequências são uma só por tabela, para todos os estabelecimentos (não há sequência por estabelecimento); as três
do vigia não têm estabelecimento.

| Tabela | O que guarda | Número (produção) | O app escolhe o número? | Decisão |
|---|---|---|---|---|
| `operator_logs` | registro de atividades (quem cancelou, sangria, desconto) | `bigserial`, dividida | sim, INSERT na coluna e regra `oplogs_insert_auth` para qualquer login; UPDATE não (sem regra permissiva) | gatilho novo |
| `products` | produtos do cardápio | `bigserial`, dividida | sim, INSERT e UPDATE na coluna e regra `products_write_gerente_admin` (gerente e admin) | gatilho novo |
| `users` | funcionários | `bigserial`, dividida | sim, INSERT e UPDATE na coluna e regras `users_insert_admin` e `users_update_admin` (admin ativo) | gatilho novo |
| `jarvas_eventos` | trilha do Jarvas, registro de quem viu o CPF | `bigserial`, dividida | não: o gatilho `jarvas_eventos_autor_do_login` tira o número da sequência; UPDATE fechado por RESTRICTIVE | já fechada (20270220) |
| `fechamentos` | fechamentos de caixa | `bigserial`, dividida | não: o gatilho `fechamento_so_pela_funcao` recusa toda gravação direta do app, `fechar_caixa` não recebe número, e `fechamentos_sem_update` (RESTRICTIVE) fecha o UPDATE | sem mudança |
| `grupos_categoria` | grupos de categoria (comida, bebida, café) | identity ALWAYS, dividida | não: o banco recusa número escolhido (428C9), na gravação e no UPDATE; a API não manda OVERRIDING SYSTEM VALUE | sem mudança |
| `autorizacoes_desconto` | autorizações de desconto | `bigserial`, dividida | não (sem INSERT nem UPDATE na coluna; só a função `autorizar_desconto`) | sem mudança |
| `chave_pix_trocas` | histórico de trocas da chave Pix | identity ALWAYS, dividida | não (sem INSERT nem UPDATE) | sem mudança |
| `delivery_origens` | limite por origem do delivery | `bigserial`, dividida | não (sem INSERT nem UPDATE; só o servidor) | sem mudança (delivery) |
| `estoque_ajustes` | trilha de ajustes de estoque | `bigserial`, dividida | não (sem INSERT nem UPDATE; só as funções) | sem mudança |
| `taxas_pagamento` | taxas dos meios de pagamento | identity ALWAYS, dividida | não (sem INSERT nem UPDATE) | sem mudança |
| `vigia_aceites`, `vigia_conferencias`, `vigia_divergencias` | vigia do banco (plataforma) | `bigserial`, sem estabelecimento | não (só o servidor, RLS sem regra) | sem mudança |

Também conferido, só lendo: não há visão em `public` (nenhum caminho por visão gravável); nenhuma função do
banco usa `setval` nem `OVERRIDING SYSTEM VALUE`; as funções que gravam nessas tabelas são `fechar_caixa`
(`fechamentos`, sem número), `jarvas_importar_cardapio` (`products`, sem número, `RETURNING id`) e
`provisionar_tenant` (`grupos_categoria`, sem número). Na produção, `anon` também tem INSERT e UPDATE na coluna
`id` das três tabelas, mas nenhuma regra deixa o visitante gravar (o isolamento por estabelecimento exige
`tenant_atual_id()`); o gatilho cobre `anon` do mesmo jeito.

Contagem em produção (`pg_sequences.last_value`, 2026-12-23): `operator_logs` 912, `products` 331, `users` 22,
`fechamentos` 8, `grupos_categoria` 19, `jarvas_eventos` 254. O maior id de cada tabela não foi lido (não é
catálogo): está na conferência da seção 7, para antes e depois de aplicar.

### 3.3 Achado da rodada: o mesmo ataque por UPDATE
O TD054 descrevia só a gravação. Em `products` e `users` o app também tem UPDATE na coluna `id` e uma regra que
deixa gerente e admin (produtos) e o admin ativo (funcionários) editarem as linhas do próprio estabelecimento.
Prova no cenário 150, bloco 4, antes da migration: o gerente da loja B cadastra um produto, troca o número dele
para logo à frente da contagem, e o cadastro seguinte da loja A falha com 23505; o mesmo com um funcionário.
O produto recém-cadastrado não tem nada apontando para ele (a linha de estoque é o app que cria), então a chave
estrangeira não segura. Por isso o gatilho é `BEFORE INSERT OR UPDATE OF id`. Em `operator_logs` não há regra
de UPDATE para o app, e o gatilho cobre o UPDATE do mesmo jeito, sem custo, para a regra ser uma só.

### 3.4 O app não muda (todos os pontos de gravação lidos)
- `logAction` (`src/features/auditoria/dados/logger.js`): grava `operator_id`, `action_type` e `payload`, sem
  número, fire-and-forget.
- `criarProduto` (`src/features/cardapio/dados/produtos.js`), chamado só por `addProduct`
  (`src/context/CatalogoProvider.jsx`), que tira o `id` gerado na tela antes de gravar e usa o `id` que o banco
  devolve (`insert().select().single()`) para a linha de estoque e para a tela.
- A importação por planilha (`src/features/importacao/dados/produtos.js`) e o bot
  (`bot/importador-cardapio/src/core.js`) gravam `paraPayloadProduto`, sem número; atualizam pelo `id` lido do
  banco.
- A importação de cardápio pelo Jarvas grava pela função `jarvas_importar_cardapio` (`RETURNING id`).
- `criarUsuario` (`src/features/sessao/dados/usuarios.js`), chamado por `addUser` (`SessaoProvider.jsx`), grava só
  as colunas de `COLUNAS_ESCRITA_USERS` (sem `id`) e usa a linha devolvida.
- Funções de borda: `importar-dados` (produtos), `provisionar-estabelecimento` e `cadastro-self-service`
  (primeiro usuário) gravam sem número, com service role. `manage-user` só lê e atualiza.
- A fila sem internet não grava em nenhuma das três tabelas (as operações dela são comanda, venda, baixa de
  estoque, lançamento e nota).
- Nenhum upsert nas três tabelas. As edições (`atualizarProduto`, `atualizarUsuario`) filtram pelo `id` e não o
  trocam.
O guarda cobra essa premissa (quatro testes no fim de `idsPeloBancoSqlGuard.test.js`). Como nenhum ponto do app
manda número e depois usa esse número, não houve teste de app a escrever falhando antes.

### 3.5 Decisões
- **Gatilho, e não tirar do `authenticated` o INSERT e o UPDATE da coluna `id`, nas três tabelas.** As duas
  fecham o defeito. A permissão por coluna exigiria tirar o INSERT e o UPDATE da tabela inteira e devolver coluna
  por coluna (o `REVOKE INSERT (id)` sozinho não basta, conferido pela rodada 220): cada coluna nova de `products`
  ou `users`, que ganham coluna com frequência, precisaria do próprio GRANT, senão o cadastro do app falharia
  (42501) no dia em que a coluna nova fosse usada; um `GRANT ALL` na tabela, comum em migration e no painel,
  reabriria o buraco calado; a recusa voltaria a contar em que ponto está a contagem; e a função SECURITY
  DEFINER chamada pelo app passaria por cima da permissão. O gatilho vale para colunas novas, para as funções
  do banco e para o UPDATE, e mantém a regra da 20270220 de nunca recusar.
- **Uma função para as três tabelas.** `id_pelo_banco()` acha a sequência pelo nome da tabela do gatilho
  (`pg_get_serial_sequence(format('%I.%I', TG_TABLE_SCHEMA, TG_TABLE_NAME), 'id')`), que funciona com `bigserial`
  (produção) e com identity (banco dos cenários), e sobrevive a renomear a sequência. Não mexe no
  `operator_logs_autor_do_login` (20270113): reaplicar aquela migration não desfaz esta.
- **Quem é o app.** `current_user` em `authenticated` ou `anon` (quem grava direto pela API), ou `auth.role()` em
  `authenticated` ou `anon` (a função do banco que o app chama, que roda como dono com o token do app). Só passa
  direto quem não é nenhum dos dois: o servidor. Os dois precisam dizer "servidor" para o número escolhido valer.
- **SECURITY INVOKER, com `search_path` fixo.** O `nextval` roda com o login de quem grava, e o app já usa as três
  sequências no padrão da coluna (na produção, `authenticated` tem USAGE e UPDATE nelas). Por isso a conferência
  antes dos gatilhos. A função fica sem EXECUTE para `PUBLIC`, `anon` e `authenticated` (gatilho não precisa).
- **UPDATE devolve o número antigo, calado.** Recusar só serviria a quem ataca e quebraria um app que mandasse o
  objeto inteiro com o mesmo id; a edição de sempre continua (cenário 150, bloco 4).
- **A contagem pula de dois em dois para o app.** O padrão da coluna tira um número antes do gatilho e o gatilho
  tira outro (não dá para saber, num gatilho BEFORE, se o número veio do padrão ou do navegador). `bigint`, sem
  efeito nenhum; a contagem já tinha buracos, porque é dividida entre todos.
- **A migration não leva a contagem sozinha até o maior id** (o mesmo motivo da 20270220): um id plantado perto do
  fim do `bigint` acabaria com a sequência de todos. A conferência mostra o número ao dono antes de qualquer
  escrita.

## 4. Arquivos afetados
- `supabase/migrations/20270320_ids_pelo_banco.sql` (nova)
- `scripts/cenarios-banco/150-ids-pelo-banco.sql` (novo) e `scripts/cenarios-banco/rodar.sh` (a 20270320 na
  reaplicação)
- `supabase/schema.sql` (a nota do gatilho nas três tabelas e a função na lista de FUNÇÕES)
- `src/lib/idsPeloBancoSqlGuard.test.js` (novo)
- `specs/ids-pelo-banco.md` (este)
- Nenhum arquivo do app (seção 3.4).
- Fora do território, para o integrador (seção 10): as fixtures dos cenários 99 e 102, que gravavam produto
  como o app com número escolhido.

## 5. Critérios de aceite
1. No registro de atividades, o caixa da loja B manda ids à frente da contagem e grava, com o número da contagem,
   e a gravação seguinte da loja A, do jeito do `logAction`, não falha. Prova: cenário 150, bloco 1 ("1. a
   gravação seguinte da loja A no registro de atividades, do jeito do app, não falha (o defeito)" e as seguintes).
2. Em produtos, o gerente da loja B manda ids à frente da contagem e o id de um produto da loja A; grava com o
   número da contagem, sem chave repetida, e o produto da loja A não muda; o cadastro seguinte da loja A, do
   jeito do `criarProduto`, não falha. Prova: cenário 150, bloco 2.
3. Em funcionários, o mesmo com a admin, e o cadastro da loja A do jeito do `criarUsuario`. Prova: cenário 150,
   bloco 3.
4. Trocar o número de um produto ou funcionário próprio por UPDATE não muda o número, sem recusa, e o cadastro
   seguinte da loja A não falha; a edição de sempre continua, mesmo levando o próprio id. Prova: cenário 150,
   bloco 4.
5. O servidor (service role) grava o número que mandar e grava sem número (produto, primeiro usuário e
   registro); o dono do banco também; a função do banco chamada pelo app recebe o número da contagem. Prova:
   cenário 150, bloco 5.
6. As tabelas que não estavam expostas continuam fechadas: `fechamentos` (gravação direta recusada, UPDATE do
   número sem linha), `grupos_categoria` (428C9 na gravação e no UPDATE), e o UPDATE do número em
   `operator_logs` e `jarvas_eventos` não pega linha. Prova: cenário 150, bloco 6.
7. No catálogo, nenhuma tabela de `public` com número de sequência (DEFAULT nextval ou identity BY DEFAULT) em
   que o app pode gravar ou trocar o número fica sem o gatilho, fora de `fechamentos` e `jarvas_eventos`, cujas
   travas continuam no lugar; os três gatilhos estão ligados, antes de cada gravação e de cada troca do número,
   linha a linha. Uma tabela nova com o mesmo buraco faz o cenário falhar. Prova: cenário 150, bloco 7.
8. A função roda com o login de quem grava, com `search_path` fixo, sem EXECUTE para `anon` e `authenticated`.
   Prova: cenário 150, bloco 8; guarda, "a função fica fora do alcance de quem não precisa, e a migration não
   abre nada".
9. A migration aplica duas vezes sem erro e para alto, antes da função e dos gatilhos, quando a sequência de uma
   das três tabelas não pertence à coluna ou o app não pode usá-la, dizendo qual tabela. Prova: cenário 150,
   bloco 9; reaplicação no fim do `rodar.sh`; guarda, "a migration para alto...".
10. Ids plantados antes da migration: a conferência da seção 7 acha, sem a correção o cadastro da loja A bate
    num deles, e a correção da pendência 1 devolve a gravação sem puxar a contagem para trás. Prova: cenário
    150, bloco 10.
11. Nenhuma gravação do app nas três tabelas manda número. Prova: guarda, "O app nunca manda o número nas três
    tabelas" (quatro testes), e a leitura da seção 3.4.
12. O gatilho nunca recusa e o número que o navegador manda nunca vale (nem só quando ele não manda); nenhuma
    migration depois desta tira os gatilhos. Prova: guarda, com os mutantes da prova da regex.
13. As frases de recusa da migration não têm travessão nem emoji; a migration avisa o vigia e entra na
    reaplicação dos cenários. Prova: guarda.

## 6. Edge cases
- **A aba aberta antes do deploy.** Não manda número em lugar nenhum; continua gravando igual, antes e depois da
  migration.
- **O navegador manda o número de uma linha que existe, de outro estabelecimento.** Grava com o número da
  contagem; não há chave repetida, e a recusa não conta que aquele número existe.
- **Upsert pela API com número** (`Prefer: resolution=merge-duplicates`). O gatilho troca o número antes da
  conferência de conflito: vira uma linha nova do próprio estabelecimento, nunca a atualização de outra.
- **UPDATE que leva o mesmo id** (objeto inteiro da tela). Passa, e grava o resto.
- **Gravação em lote** (importação por planilha, 50 por vez). Cada linha tira o seu número; nada muda.
- **A função do banco que grava com número escolhido**, chamada pelo app. O número é trocado pela contagem; hoje
  nenhuma faz isso, e as que gravam usam `RETURNING id`.
- **O servidor manda número à frente da contagem.** Vale, como antes: é o servidor. Hoje nenhum caminho do
  servidor manda; uma cópia entre ambientes que mande precisa levar a contagem junto (`setval`) no fim.
- **O visitante (anon).** Nenhuma regra deixa gravar; se uma regra nova deixar, o gatilho já tira o número da
  contagem para ele.
- **A sequência deixa de pertencer à coluna, ou o app perde o uso dela, depois da migration.** A gravação do app
  na tabela falha (23502 ou 42501) até corrigir; o `logAction` falharia calado. A conferência da seção 7 mostra;
  a migration não aplica nesse estado.
- **Ids plantados antes da migration.** Continuam travando a contagem quando ela chegar neles: seção 7 e
  pendência 1.
- **O cenário que grava produto como o app com número escolhido** (fixtures de outras rodadas). Passa a receber
  o número da contagem; a fixture deve gravar como o dono do banco (seção 10).

## 7. Ordem segura de publicação
1. **Deploy do app.** Esta rodada não muda o app: mesclar na `main` publica o mesmo app. Não há ordem a
   respeitar; a migration pode ir antes ou depois do deploy, e nenhuma tela aberta quebra em nenhuma das duas
   ordens (nenhuma tela manda número, e todas leem o número que o banco devolve).
2. **Antes de aplicar, conferir só lendo** (SQL Editor):
   ```sql
   SELECT t AS tabela,
          pg_get_serial_sequence('public.' || t, 'id') AS sequencia,
          has_sequence_privilege('authenticated', pg_get_serial_sequence('public.' || t, 'id'), 'USAGE, UPDATE') AS app_usa
     FROM unnest(ARRAY['operator_logs', 'products', 'users']) t;
   SELECT 'operator_logs' AS tabela, (SELECT max(id) FROM public.operator_logs) AS maior_id, (SELECT last_value FROM public.operator_logs_id_seq) AS contagem
   UNION ALL SELECT 'products', (SELECT max(id) FROM public.products), (SELECT last_value FROM public.products_id_seq)
   UNION ALL SELECT 'users', (SELECT max(id) FROM public.users), (SELECT last_value FROM public.users_id_seq);
   ```
   Esperado: as três sequências (`public.operator_logs_id_seq`, `public.products_id_seq`, `public.users_id_seq`)
   com `app_usa` verdadeiro; em cada tabela, `maior_id` menor ou igual à `contagem`. Se `maior_id` passar da
   `contagem`, há ids plantados: pendência 1 antes de seguir.
3. **Migration** `20270320_ids_pelo_banco.sql` no SQL Editor. Idempotente. Os gatilhos pegam um bloqueio curto
   nas três tabelas (milissegundos); fora do horário de pico é o mais calmo, mas não é obrigatório.
4. **Conferir, só lendo:**
   ```sql
   SELECT c.relname AS tabela, t.tgname, t.tgenabled, pg_get_triggerdef(t.oid) AS definicao
     FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_proc p ON p.oid = t.tgfoid
    WHERE p.proname = 'id_pelo_banco' ORDER BY 1;
   SELECT prosecdef, proconfig,
          has_function_privilege('authenticated', 'public.id_pelo_banco()', 'EXECUTE') AS app_executa
     FROM pg_proc WHERE oid = 'public.id_pelo_banco()'::regprocedure;
   -- O levantamento: tabelas com número de sequência que o app grava ou troca e que ficaram sem o gatilho.
   SELECT DISTINCT c.relname
     FROM pg_class c
     JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
     JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
     LEFT JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
    WHERE c.relkind IN ('r', 'p')
      AND (a.attidentity = 'd' OR pg_get_expr(d.adbin, d.adrelid) ILIKE '%nextval%')
      AND (has_column_privilege('authenticated', c.oid, a.attname, 'INSERT')
           OR has_column_privilege('authenticated', c.oid, a.attname, 'UPDATE')
           OR has_column_privilege('anon', c.oid, a.attname, 'INSERT')
           OR has_column_privilege('anon', c.oid, a.attname, 'UPDATE'))
      AND NOT EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
                       WHERE t.tgrelid = c.oid AND p.proname = 'id_pelo_banco' AND t.tgenabled <> 'D')
    ORDER BY 1;
   SELECT migration, aceito_em FROM public.vigia_aceites ORDER BY id DESC LIMIT 1;
   ```
   Esperado: três gatilhos (`operator_logs_id_pelo_banco`, `products_id_pelo_banco`, `users_id_pelo_banco`),
   `tgenabled` `O`, cada um `BEFORE INSERT OR UPDATE OF id ... FOR EACH ROW EXECUTE FUNCTION
   public.id_pelo_banco()`; `prosecdef` falso, `proconfig` `{search_path=public}`, `app_executa` falso; o
   levantamento com só `fechamentos` e `jarvas_eventos`; e a conferência do passo 2 de novo, com `maior_id`
   menor ou igual à `contagem` nas três (os cadastros seguintes já saem pela contagem); e `20270320_ids_pelo_banco`
   como o último aceite do vigia.
5. **Nada a recarregar.** Nenhuma tela muda.

## 8. Resultado do build (2026-12-23)
Vistos falhando antes da correção, pelo motivo certo, com o cenário 150 rodado sem parar no primeiro erro e sem a
migration: "FALHOU: 1. a gravação seguinte da loja A no registro de atividades, do jeito do app, não falha (o
defeito)", "FALHOU: 2. o cadastro seguinte de produto na loja A, do jeito do app, não falha (o defeito)",
"FALHOU: 3. o cadastro seguinte de funcionário na loja A, do jeito do app, não falha (o defeito)", as duas do
UPDATE ("4. o cadastro seguinte de produto na loja A não falha (o defeito, por UPDATE)" e a de funcionário),
"5. dentro de uma função do banco chamada pelo app, o número vem da contagem", "7. nenhuma tabela com número de
sequência fica com o número na mão do app..." (sobravam `operator_logs`, `products` e `users`), e os blocos 8 a
10 sem a função, o arquivo e o gatilho. No guarda, 11 de 16 falhando (a migration não existia); os 4 da
premissa do app e o de nenhuma migration depois desta já passavam, porque o app nunca mandou número.
Com a correção: guarda 16 de 16; cenário 150 com 50 conferências, todas passando; a migration aplicada duas vezes
à mão sem erro. `npm run lint` sem erro; `npm test` 676 arquivos e 10990 testes, verde (uma primeira rodada, ao
mesmo tempo que os cenários de banco, teve 1 teste lento falhando por tempo; a segunda, sozinha, foi verde);
`npm run build` limpo. `npm run cenarios-banco` na worktree: 2561 conferências, 2 falhas, ambas nas fixtures dos
cenários 99 e 102, que gravam produto como o app com número escolhido (seção 10); com as duas fixtures ajustadas
como na seção 10, rodado numa cópia fora da worktree: 2642 conferências, 0 falhas (2591 antes da rodada, mais as
50 do cenário 150 e a reaplicação da 20270320). Migration não aplicada no Supabase.

## 9. Pendências do dono (escrita em produção)
1. **Só se a conferência da seção 7 mostrar `maior_id` acima da `contagem` em alguma tabela:** há ids plantados
   antes da migration, e a contagem vai bater neles. Antes de escrever, olhar as linhas acima da contagem (só
   leitura; trocar a tabela e a sequência):
   ```sql
   SELECT id, tenant_id FROM public.products
    WHERE id > (SELECT last_value FROM public.products_id_seq) ORDER BY id;
   ```
   - **Caso comum (números perto da contagem):** levar a contagem até o maior id, só para a frente (não faz nada
     quando a contagem já está à frente):
     ```sql
     SELECT setval(pg_get_serial_sequence('public.products', 'id'), max(id))
       FROM public.products
     HAVING max(id) > (SELECT last_value FROM public.products_id_seq);
     ```
     O mesmo com `operator_logs` e `users`. Conferido no bloco 10 do cenário 150, como está aqui.
   - **Caso perigoso (um número perto de 9,2 quintilhões, o fim do `bigint`):** não rodar o `setval`, que
     acabaria com a contagem de todos. Em `operator_logs`, as linhas plantadas são forjadas e podem ser apagadas
     como dono do banco, como na pendência 4 de `specs/jarvas-trilha-de-eventos.md`. Em `products` e `users`,
     elas são produtos e funcionários de um estabelecimento, que podem ter venda, estoque ou login apontando
     para elas: não apagar no escuro; me chame para decidir caso a caso.
   Em 2026-12-23 o maior id não foi lido (a sessão só leu catálogo); a rodada 220 leu em 2026-12-20 e não havia
   nada plantado.

## 10. O que o integrador precisa acrescentar
- **Fixtures dos cenários 99 e 102 (fora do território desta rodada).** As duas gravam produto como o app
  (`SET LOCAL ROLE authenticated`) com número escolhido e depois apontam para esse número; com a 20270320, o
  número vem da contagem e as linhas que apontam para ele falham (chave estrangeira ou chave repetida). O ajuste
  é gravar o produto como o dono do banco, antes de trocar de papel. Conferido numa cópia: com os dois ajustes, a
  suíte inteira dá 2642 conferências e 0 falhas.
  ```diff
  --- a/scripts/cenarios-banco/99-seguranca-referencias-e-login.sql
  +++ b/scripts/cenarios-banco/99-seguranca-referencias-e-login.sql
  @@ -429,6 +429,10 @@
   BEGIN;
   SELECT teste.lojas_98();
  +-- Os produtos entram pelo dono do banco, com o número escolhido: pelo app, o
  +-- número vem da contagem (20270320).
  +INSERT INTO public.products (id, name, price, category, tenant_id)
  +  SELECT 980000 + k, 'Lanche ' || k, 10, 'Lanches', 'aaaaaaaa-0000-0000-0000-000000000001' FROM generate_series(1, 150) k;
   SELECT teste.como('gerente', 'aaaaaaaa-0000-0000-0000-000000000001');
   SET LOCAL ROLE authenticated;
   INSERT INTO public.grupos_complemento (id, tenant_id, nome, min_escolhas, max_escolhas)
  @@ -442,8 +446,6 @@
            ('c9b00000-0000-0000-0000-0000000000' || lpad(a::text, 2, '0'))::uuid,
            ('c9b00000-0000-0000-0000-0000000000' || lpad(b::text, 2, '0'))::uuid, b
       FROM generate_series(1, 12) a, generate_series(1, 12) b WHERE a < b;
  -INSERT INTO public.products (id, name, price, category, tenant_id)
  -  SELECT 980000 + k, 'Lanche ' || k, 10, 'Lanches', 'aaaaaaaa-0000-0000-0000-000000000001' FROM generate_series(1, 150) k;
   INSERT INTO public.produto_delivery (tenant_id, produto_id, disponivel)
     SELECT 'aaaaaaaa-0000-0000-0000-000000000001', 980000 + k, true FROM generate_series(1, 150) k;
  --- a/scripts/cenarios-banco/102-estoque-com-autorizacao.sql
  +++ b/scripts/cenarios-banco/102-estoque-com-autorizacao.sql
  @@ -581,6 +581,9 @@
   BEGIN;
   SELECT teste.funcionarios102();
   SELECT teste.saldos102();
  +-- O produto novo entra pelo dono do banco, com o número escolhido: pelo app,
  +-- o número vem da contagem (20270320).
  +INSERT INTO public.products (id, name, price, category, tenant_id) VALUES (10299, 'Suco novo', 9, 'Bebidas', :A);
   SELECT teste.como_funcionario102('caixa', :A, 'c1020000-0000-0000-0000-000000000011'); SET LOCAL ROLE authenticated;
  @@ -597,8 +600,7 @@
  -SELECT teste.conferir(teste.linhas102($$INSERT INTO public.products (id, name, price, category, tenant_id) VALUES (10299, 'Suco novo', 9, 'Bebidas', 'aaaaaaaa-0000-0000-0000-000000000001')$$) = 1
  -                  AND teste.linhas102($$INSERT INTO public.estoque (produto_id) VALUES (10299) ON CONFLICT (produto_id) DO NOTHING$$) = 1,
  +SELECT teste.conferir(teste.linhas102($$INSERT INTO public.estoque (produto_id) VALUES (10299) ON CONFLICT (produto_id) DO NOTHING$$) = 1,
     '12. criar produto cria a linha de estoque com saldo zero');
  ```
  Os outros cenários com fixture de produto, funcionário ou registro gravam como o dono do banco e não mudam.
  Cenário novo de outra rodada que grave nas três tabelas como o app, com número escolhido, cai no mesmo caso.
- **Backlog:** TD054 fechado nesta rodada (as três tabelas, mais o caminho por UPDATE; `fechamentos` conferida e
  fora), com a pendência 1 se a conferência mostrar ids plantados.
- **Notas de atualização (interno, uma linha):** "Reforço de segurança: um estabelecimento não consegue mais
  atrapalhar os cadastros e o registro de atividades de outro."
- **`docs/03_REGRAS_DE_NEGOCIO/`** não muda (nenhuma regra de negócio nova; a regra de plataforma está aqui e na
  migration).

## 11. Resíduos (registrados, fora deste item)
1. **A contagem pula de dois em dois** para o que o app grava nas três tabelas (seção 3.5). Sem efeito.
2. **Quem lê o número ainda estima quanto o sistema inteiro gravou** (resíduo 8 de
   `specs/jarvas-trilha-de-eventos.md`): a gerência vê os números dos próprios produtos e funcionários, e a
   diferença entre dois cadastros diz quantos os outros estabelecimentos fizeram no meio (agora dividido por
   dois). Não há mais recusa que conte isso a quem não lê. Resolver é ids sem ordem (`uuid`), decisão de
   plataforma.
3. **`fechamentos` depende de duas travas de outra rodada** (`fechamento_so_pela_funcao` e
   `fechamentos_sem_update`). Se uma sair, o número fica na mão do app; o bloco 7 do cenário 150 falha nesse dia
   (ele confere que as duas continuam no lugar).
4. **O servidor ainda pode plantar números** (por definição: grava o que mandar). Nenhum caminho do servidor
   manda hoje; uma importação ou cópia futura que mande deve levar a contagem junto.
5. **`anon` tem INSERT e UPDATE na coluna `id` das três tabelas na produção** (padrão do Supabase). Nenhuma regra
   deixa o visitante gravar, e o gatilho o cobre; tirar a permissão é limpeza de plataforma.
