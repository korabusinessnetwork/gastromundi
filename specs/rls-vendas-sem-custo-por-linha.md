# As regras de acesso das vendas deixam de custar uma chamada de função por linha (TD059)

## 1. Escopo
As regras de acesso (policies de RLS) de `vendas`, `venda_itens` e `venda_pagamentos` chamavam as funções que leem o
login, `tenant_atual_id()`, `assinatura_atual_ativa()` e `auth.jwt()`, uma vez para cada linha lida. Nenhuma delas
depende da linha, mas o Postgres não sabe disso e refaz a chamada em todas. A `assinatura_atual_ativa()` ainda lê a
tabela de assinaturas a cada chamada. Com um ano de vendas, o Relatório de um ano levava cerca de 30 s, acima do limite
de 15 s de quem está logado, e daria erro na tela; o retrato do Jarvas levava cerca de 5 s.

Com a migration `20270405_vendas_rls_sem_custo_por_linha.sql`, cada chamada vai para dentro de um subselect, por
exemplo `tenant_id = (SELECT public.tenant_atual_id())`. O planejador avalia o subselect uma vez por consulta (InitPlan)
e usa o resultado em todas as linhas. Medido com o mesmo ano de vendas: o Relatório de um ano caiu de 29,9 s para 0,9 s
e o retrato do Jarvas de 5,3 s para 0,3 s (seção 5).

Quem vê, quem grava e quem é recusado não muda, token a token. Nenhuma tela muda. Por que continua intuitivo: quem usa
não vê diferença nenhuma, a não ser que o Relatório de um período longo abre em vez de dar erro quando o volume crescer.

## 2. Fora de escopo
- As outras tabelas com o mesmo padrão (seção 10): levantadas e medidas onde deu, para a próxima rodada.
- O app. A leitura do Relatório de um ano fica em 0,9 s, longe do limite de 15 s, e por isso não há mudança no app.
- O desempate dos produtos mais vendidos no Relatório (seção 11).
- Produção: nada foi aplicado nem lido lá. A conferência só lendo está na seção 9, para o dono.

## 3. Origem e decisões
- Pedido do dono ("Sim" a começar a TD059). Débito TD059 em `docs/09_BACKLOG/tech-debt.md`, medido na rodada 222
  (`specs/jarvas-portas-do-plano.md`, seções 7 e 12).
- **ALTER POLICY, e não DROP e CREATE.** O ALTER muda só o USING e o WITH CHECK. O comando, os papéis e o tipo
  (PERMISSIVE ou RESTRICTIVE) ficam como estavam por construção, e a regra nunca deixa de existir no meio do caminho.
- **A migration confere antes e depois, e recusa o que não conhece.** Antes de trocar, ela lê as 23 regras das três
  tabelas no catálogo e exige, de cada uma, o comando, o tipo e os papéis de sempre e o texto antigo ou o novo. Regra a
  mais, regra a menos, papel trocado ou texto diferente: recusa dizendo qual, e nada muda (é um bloco só). Depois de
  trocar, confere de novo e só aceita o texto novo. Assim ela nunca reescreve uma regra que não é a esperada e nunca
  deixa uma mais aberta. A conferência fixa o `search_path` em `public` enquanto lê o texto, porque o texto que o
  catálogo devolve depende dele.
- **Pede as três tabelas de uma vez e espera no máximo 2 s por cada uma** (integração, menor da revisão). ALTER POLICY
  pede a tabela só para si. A migration pede as três no começo (`LOCK TABLE`), na ordem em que a venda grava (vendas,
  itens, pagamentos), com `lock_timeout` de 2 s. Enquanto ela espera, quem estiver vendendo também espera, até cerca de
  2 s por tabela; se uma consulta longa estiver segurando alguma delas, a migration desiste sem mudar nada e pode ser
  repetida. Antes eram 5 s por tabela, pedidas uma a uma no meio das trocas, e o pior caso chegava perto dos 15 s.
- **A comparação do cargo fica fora do subselect.** `(SELECT auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN
  ('caixa', 'gerente', 'admin')`: só o valor que vem do login entra no subselect, e a comparação fica igual à de antes.
- **Nenhuma chamada recebe coluna da linha** nas três tabelas: as 18 chamadas são sem argumento, todas foram para
  subselect, e nenhuma ficou como estava. As cinco regras sempre falsas (`<tabela>_sem_delete`,
  `venda_itens_sem_update`, `venda_pagamentos_sem_update`) não chamam função e não foram tocadas.
- **O resultado é o mesmo por construção.** As três funções são STABLE: dentro de uma consulta devolvem sempre o mesmo
  valor, porque leem o login da requisição e o retrato do banco do começo da consulta. Avaliar uma vez ou em cada
  linha dá o mesmo. O cenário 170 prova isso na prática, prova a prova (critério 5).
- **Os gatilhos ficam desligados durante a matriz do cenário** (dentro da transação, que é desfeita no fim). Com eles
  ligados, quase toda gravação direta é recusada pelo gatilho antes de chegar à regra, e a comparação não diria nada
  sobre a RLS, que é o que muda. Os gatilhos não mudam nesta rodada.

## 4. As regras, antes e depois
Nas três tabelas (`<t>` é `vendas`, `venda_itens` ou `venda_pagamentos`):

| Regra | Comando e tipo | Antes | Depois |
|---|---|---|---|
| `<t>_tenant_isolation` | ALL, RESTRICTIVE | `tenant_id = tenant_atual_id()` | `tenant_id = (SELECT public.tenant_atual_id())` |
| `<t>_all_caixa_up` | ALL, PERMISSIVE | `(auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin')` | `(SELECT auth.jwt() -> 'app_metadata' ->> 'gastro_role') IN ('caixa', 'gerente', 'admin')` |
| `<t>_assinatura_select`, `_insert`, `_update`, `_delete` | o comando de cada uma, RESTRICTIVE | `assinatura_atual_ativa()` | `(SELECT public.assinatura_atual_ativa())` |
| `<t>_sem_delete`, e `_sem_update` nas filhas | DELETE e UPDATE, RESTRICTIVE | `false` | não muda |

Todas para o papel `public`, como antes. O plano de uma leitura de `vendas` como gerente, depois:

```
Index Scan using vendas_tenant_at_idx on vendas
  Index Cond: (tenant_id = $1)
  Filter: ($0 AND ($2 = ANY ('{caixa,gerente,admin}'::text[])))
  InitPlan 1 (returns $0)
  InitPlan 2 (returns $1)
  InitPlan 3 (returns $2)
```

Antes, o filtro chamava `assinatura_atual_ativa()` e lia o login em cada linha.

## 5. Medição
`scripts/medir-tempo-do-retrato.sh` (rodada 222, sem mudança): banco local descartável com todas as migrations, duas
lojas com 300 vendas por dia durante um ano (219.000 vendas, 657.000 itens e 240.900 pagamentos), a leitura como o
gerente logado, com a RLS valendo. Mediana de 3 execuções, em milissegundos. "Antes" é a `main` desta rodada, sem a
20270405; "depois" é com ela.

| Leitura | Rodada 222 | Antes | Depois | Quantas vezes mais rápido |
|---|---|---|---|---|
| Retrato do Jarvas (hoje, ontem, semana, mês e 30 dias) | 4.900 | 5.251 | 315 | 17 |
| Relatório do mês | 2.000 | 1.849 | 53 | 35 |
| Relatório de 90 dias | 7.400 | 7.262 | 213 | 34 |
| Relatório de um ano | 33.000 | 29.859 (maior 31.199) | 925 (maior 944) | 32 |

O Relatório de hoje deu 1 ms nas duas medidas porque a medida rodou antes das 10h de Brasília, e a carga sintética só
tem vendas a partir das 10h. O de um ano fica em menos de 1 s, longe dos 15 s: o app não precisa mudar.

Reproduzir: `MEDIDA_PG_DIR=/var/lib/postgresql/gm-r290-medida MEDIDA_PG_PORTA=55991 MEDIDA_VEZES=3 sh
scripts/medir-tempo-do-retrato.sh`, uma vez na `main` e outra nesta branch.

## 6. Arquivos afetados
- `supabase/migrations/20270405_vendas_rls_sem_custo_por_linha.sql` (nova)
- `supabase/schema.sql` (o trecho das regras das três tabelas)
- `scripts/cenarios-banco/170-vendas-rls-sem-custo-por-linha.sql` (novo) e `scripts/cenarios-banco/rodar.sh` (a
  20270405 na lista de reaplicação)
- `src/lib/vendasRlsSemCustoPorLinhaSqlGuard.test.js` (novo)
- `specs/rls-vendas-sem-custo-por-linha.md` (este)

## 7. Critérios de aceite
1. Nenhuma regra das três tabelas chama função de acesso fora de subselect. Prova: cenário 170, bloco 1, lendo o
   catálogo do banco montado com todas as migrations. Sem a migration, o cenário para nessa conferência e lista as 18
   regras.
2. As 23 regras continuam lá, cada uma com o mesmo comando, o mesmo tipo e os mesmos papéis; as 18 que leem o login
   leem num subselect e as 5 sempre falsas ficam como estavam. Prova: bloco 1.
3. O plano avalia as funções uma vez (InitPlan) nas três tabelas, e com as regras antigas o filtro chama as funções em
   cada linha. Prova: blocos 2 e 3, por EXPLAIN.
4. A 20270405 aplicada por cima das regras antigas, como vai ser em produção, deixa o catálogo igual ao do banco
   montado. Prova: bloco 4.
5. A mesma matriz dá o mesmo resultado com as regras antigas e com as novas, na mesma execução: 13 logins (admin,
   gerente, caixa, garçom com e sem a permissão Relatório e o gerente desligado da loja A; o admin da loja B; o gerente
   da loja C com a mensalidade vencida; o super-admin; o login sem loja, com loja inválida e sem nada; o visitante),
   nas três tabelas, sete provas cada (ler tudo, ler as do cenário, gravar na própria loja, gravar na outra, alterar,
   levar para outra loja e apagar), mais o Relatório de um ano e o retrato do Jarvas: 299 provas, iguais uma a uma,
   inclusive a frase de cada recusa (que diz qual regra recusou). Prova: bloco 5. Prova de que a comparação enxerga
   diferença: com a regra de cargo de `venda_itens` aceitando o garçom e a de isolamento de `vendas` aceitando o
   admin de qualquer loja, o bloco 5 reprova e lista as provas que mudaram.
6. A matriz diz o que se espera, para a igualdade não ser vazia: admin, gerente, caixa e o gerente desligado da loja A
   leem e gravam só a loja A, alteram só as vendas dela e não levam venda para outra loja; o admin da loja B, só a B;
   garçom com e sem Relatório, a loja vencida, o super-admin, os logins sem loja, com loja inválida ou sem nada e o
   visitante não leem nem gravam nada; ninguém apaga; e, nas duas fases, nenhum login alcança venda, item ou
   pagamento de outra loja. Prova: bloco 6.
7. A migration recusa, diz qual regra e não muda nada quando o banco não está nem no estado antigo nem no novo: regra
   mais aberta, regra a menos, regra a mais e papel trocado. No estado antigo de verdade aplica, e aplica de novo por
   cima dela mesma. Prova: bloco 7.
8. A regressão não volta escondida numa migration futura: o guarda olha a 20270405 e toda migration depois dela, nas
   regras literais (`ON public.vendas`) e nas de laço (`ON public.%I` num arquivo que cita uma das três tabelas), e
   prova que a própria conferência acha as regras antigas das migrations 20260720, 20260722 e 20260724. Prova:
   `src/lib/vendasRlsSemCustoPorLinhaSqlGuard.test.js`, 9 testes, 7 deles falhando antes da migration existir.
9. O Relatório de um ano fica abaixo do limite de 15 s com um ano de vendas. Prova: seção 5, 925 ms.
10. A migration aplica duas vezes. Prova: o fim do `rodar.sh`.

## 8. Casos-limite
- **Login trocado no meio de uma consulta.** Com a chamada por linha, quem trocasse o login da requisição no meio de
  uma consulta veria o valor novo nas linhas seguintes; com o subselect, vale o primeiro. Só alcança isso quem já roda
  SQL direto no banco (o app e a API não deixam trocar o login no meio da consulta), e esse já escolhe o login antes.
- **Mensalidade que vence no meio de uma consulta.** A função já lia a assinatura como estava no começo da consulta,
  antes e depois. A próxima consulta enxerga a mudança, como antes.
- **A ordem dos produtos empatados no Relatório pode mudar.** Quando dois produtos têm a mesma receita, o Relatório
  não tem critério de desempate, e a ordem entre os dois segue o plano da consulta, que a 20270405 muda. Os números são
  os mesmos. O cenário compara o Relatório e o retrato sem a ordem das listas por isso (seção 11).
- **Garçom com a permissão Relatório.** A regra de cargo não deixa o garçom ler vendas, antes e depois. Se uma tela der
  o Relatório ao garçom, ele vê tudo zerado. Já era assim.
- **Gerente desligado com o login ainda valendo.** Continua lendo as vendas até o login vencer, antes e depois: as
  regras das vendas olham o login, não o cadastro. Não muda nesta rodada.
- **Uma consulta longa segurando a tabela na hora de aplicar.** A migration desiste em 5 s e nada muda; aplicar de
  novo.

## 9. Ordem segura de publicação
A migration não depende do app, e o app não depende dela.

1. Mesclar. O app não muda.
2. **Antes de aplicar, só leitura.** A consulta abaixo roda no SQL Editor, lê só o catálogo e não muda nada. Ela devolve
   as regras que não estão como a migration espera; **zero linhas quer dizer pronto para aplicar**. Se vier alguma
   linha, a migration recusaria do mesmo jeito; parar e olhar a regra.

   ```sql
   WITH esperadas AS (
     SELECT t AS tabela, t || r.sufixo AS politica, r.comando, r.tipo, r.usando, r.conferindo
       FROM unnest(ARRAY['vendas', 'venda_itens', 'venda_pagamentos']) AS t
      CROSS JOIN (VALUES
        ('_tenant_isolation',  'ALL',    'RESTRICTIVE', '(tenant_id = tenant_atual_id())', '(tenant_id = tenant_atual_id())'),
        ('_all_caixa_up',      'ALL',    'PERMISSIVE',
           $c$(((auth.jwt() -> 'app_metadata'::text) ->> 'gastro_role'::text) = ANY (ARRAY['caixa'::text, 'gerente'::text, 'admin'::text]))$c$,
           $c$(((auth.jwt() -> 'app_metadata'::text) ->> 'gastro_role'::text) = ANY (ARRAY['caixa'::text, 'gerente'::text, 'admin'::text]))$c$),
        ('_assinatura_select', 'SELECT', 'RESTRICTIVE', 'assinatura_atual_ativa()', NULL),
        ('_assinatura_insert', 'INSERT', 'RESTRICTIVE', NULL, 'assinatura_atual_ativa()'),
        ('_assinatura_update', 'UPDATE', 'RESTRICTIVE', 'assinatura_atual_ativa()', 'assinatura_atual_ativa()'),
        ('_assinatura_delete', 'DELETE', 'RESTRICTIVE', 'assinatura_atual_ativa()', NULL),
        ('_sem_delete',        'DELETE', 'RESTRICTIVE', 'false', NULL),
        ('_sem_update',        'UPDATE', 'RESTRICTIVE', 'false', NULL)
      ) AS r(sufixo, comando, tipo, usando, conferindo)
      WHERE NOT (t = 'vendas' AND r.sufixo = '_sem_update')
   ),
   atuais AS (
     SELECT * FROM pg_policies
      WHERE schemaname = 'public' AND tablename IN ('vendas', 'venda_itens', 'venda_pagamentos')
   )
   SELECT coalesce(a.policyname, e.politica) AS regra,
          CASE WHEN e.politica IS NULL THEN 'regra a mais'
               WHEN a.policyname IS NULL THEN 'regra a menos'
               WHEN a.cmd <> e.comando OR a.permissive <> e.tipo OR a.roles <> '{public}'::name[]
                 THEN 'comando, tipo ou papéis diferentes'
               ELSE 'texto diferente' END AS o_que_difere
     FROM esperadas e
     FULL JOIN atuais a ON a.tablename = e.tabela AND a.policyname = e.politica
    WHERE e.politica IS NULL OR a.policyname IS NULL
       OR a.cmd <> e.comando OR a.permissive <> e.tipo OR a.roles <> '{public}'::name[]
       OR a.qual IS DISTINCT FROM e.usando OR a.with_check IS DISTINCT FROM e.conferindo;
   ```

   Conferida no banco local: zero linhas com as regras antigas; com as novas, as 18 trocadas aparecem como "texto
   diferente".
3. Aplicar a `20270405_vendas_rls_sem_custo_por_linha.sql` no SQL Editor, de preferência fora do horário de movimento.
   Leva milissegundos; se uma consulta longa estiver usando alguma das três tabelas, ela desiste em 2 s sem mudar nada,
   e é só aplicar de novo. O texto de chegada que a migration confere foi conferido só no Postgres 16 local, e a
   produção roda o 17: se ela recusar com "não ficaram como esperado", nada mudou (tudo está num bloco só); comparar o
   texto que `pg_policies` mostra com o que a migration espera antes de tentar de novo.
4. **Depois, só leitura:** `SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('vendas',
   'venda_itens', 'venda_pagamentos') AND (qual LIKE '%SELECT%' OR with_check LIKE '%SELECT%');` tem de dar 18.
5. **Voltar atrás**, se precisar: ALTER POLICY em cada uma das 18 regras com o texto antigo, que está pronto em
   `teste.regras_antigas170` no cenário 170.

## 10. As outras tabelas com o mesmo padrão (resíduo para a próxima rodada)
Levantado só lendo o catálogo do banco local montado com todas as migrations: praticamente toda tabela com regra de
acesso chama `tenant_atual_id()`, `auth.jwt()`, `auth.role()`, `assinatura_atual_ativa()`, `pode_ver_clientes()` ou
as funções de cadastro fora de subselect. As que têm volume e são lidas pelo Relatório, pelo Financeiro ou pelo Jarvas:

| Tabela | Quem lê | Regras com chamada por linha | Volume esperado |
|---|---|---|---|
| `lancamentos` | Financeiro, retrato do Jarvas | 7 de 8 (cargo, isolamento, mensalidade em 4 comandos, e a do caixa que grava a venda) | dezenas por dia |
| `comandas_arquivadas` | Relatório (comandas canceladas), Jarvas | 2 de 3 (`auth.role()` e isolamento) | uma por comanda, centenas por dia |
| `fechamentos` | Caixa, histórico de fechamentos | 6 de 8 (cargo, isolamento, mensalidade) | um ou dois por dia |
| `caixa_movimentos` | Caixa, retrato do Jarvas | 3 de 3 | algumas por dia |
| `operator_logs` | Auditoria | 3 de 3 | cada ação registrada |
| `jarvas_eventos` e `jarvas_insights` | Jarvas | 3 de 5 e 5 de 5 | dezenas por dia |
| `delivery_pedidos` e `delivery_pedido_itens` | Delivery | 3 de 4 e 2 de 3 | um por pedido |
| `nfce_emitidas` | Fiscal | 4 de 4 (uma com `OR is_super_admin()`) | uma por nota |
| `clientes` | Clientes, Relatório | 8 de 9 (inclui `pode_ver_clientes()`) | cadastro |
| `sales` | ninguém (a tabela antiga das vendas) | 6 de 8 | o histórico de antes da TD009 |

Medido com um ano sintético nas duas lojas (gerente logado, numa transação desfeita, com as regras de hoje e com o
subselect nas regras de leitura):

| Leitura | Hoje | Com subselect |
|---|---|---|
| Comandas canceladas de um ano, como o Relatório lê (109.500 comandas por loja) | 147 ms | 39 ms |
| Comandas canceladas de 30 dias, como o Jarvas lê | 172 ms | 3 ms |
| Lançamentos de um ano somados por tipo, Financeiro (14.600 por loja, 40 por dia) | 652 ms | 8 ms |
| Lançamentos do mês, Financeiro | 646 ms | 5 ms |

As quatro medidas foram feitas à mão, num banco local com um ano sintético, rodando a leitura como o app faz (o mesmo
`SELECT` com o filtro de data) primeiro com as regras de hoje e depois, na mesma transação desfeita, com as regras de
leitura trocadas pelo subselect; mediana de três execuções. Não há script pronto para elas: a próxima rodada mede
de novo com o desenho dela.

`estoque_movimentos`, citada no pedido, não existe. As tabelas de estoque são `estoque`, `estoque_ajustes`,
`estoque_entradas`, `estoque_liberacoes` e `estoque_subprodutos`: pequenas (uma linha por produto ou por nota) e não
lidas com volume pelo Relatório, pelo Financeiro nem pelo Jarvas, por isso ficaram fora da tabela.

Nenhuma passa do limite hoje, mas `lancamentos` já custa mais de meio segundo com 40 lançamentos por dia, e cresce com
o tempo do estabelecimento. Recomendação: uma rodada para `lancamentos`, `comandas_arquivadas`, `fechamentos` e
`caixa_movimentos` (o que o Financeiro, o Caixa e o Relatório leem), com o mesmo desenho desta (ALTER POLICY,
conferência do estado de partida, matriz antes e depois), e o guarda desta rodada estendido a elas. Em nenhuma dessas
regras a função recebe coluna da linha; nas que misturam coluna e login (`lancamentos_insert_venda_caixa`,
`jarvas_insights_select_*`), só a parte do login vai para o subselect.

## 11. Resíduos
- **As outras tabelas** (seção 10).
- **O Relatório não desempata os produtos mais vendidos.** Com receitas iguais, a ordem entre dois produtos segue o
  plano da consulta e pode mudar de uma abertura para outra. Correção pequena, na `relatorio_vendas`: desempatar pelo
  nome. É função de outro dono e não muda com esta rodada.
- **A conferência em produção** (seção 9, passo 2) fica para o dono: esta sessão não tem acesso ao banco real e as
  restrições da rodada não deixam aplicar nada.

**Resultado:** 10 de 10 critérios em sim. 9 testes novos no guarda e 27 conferências no cenário 170. Lint sem erro,
`npm test` com 696 arquivos e 11.313 testes, build limpo, e `npm run cenarios-banco` com 2.822 conferências e 0
falhas, a `20270405` aplicando duas vezes. Nada foi aplicado nem lido em produção.

## 12. Integração (2026-12-24)
- Menores da revisão resolvidos: a migration pede as três tabelas de uma vez, na ordem em que a venda grava, com 2 s
  de espera (seção 3), e o cabeçalho e o passo 3 da seção 9 dizem o que acontece de verdade com quem está vendendo; o
  aviso do Postgres 17 na seção 9; o guarda reconhece também a regra entre aspas (`ON "public"."vendas"`) e o laço com
  o esquema em `%I`, com o teste visto falhando antes; e a seção 10 diz como as medidas foram feitas e que
  `estoque_movimentos` não existe.
- A conferência só de leitura da seção 9, passo 2, rodada na produção pelo integrador: ver o registro da integração.
