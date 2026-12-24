# Rodada 295: cancelar a venda devolve ao estoque só o que de fato saiu, sem unidade fantasma

## 1. Escopo
Defeito g2 do QA de 24/12/2026 (frente Estoque). A baixa da venda trava o saldo em zero
(`GREATEST(0, ...)` na `baixar_estoque`, `20270216`), mas `estoque_baixas_aplicadas` guardava só a
quantidade pedida. No cancelamento, o `CaixaProvider` devolvia a quantidade vendida pela `entradaEstoque`.
Com o saldo zero, a venda não tirava nada e o cancelamento punha 1: estoque sem origem, contra a regra de
`ESTOQUE.md` ("toda saída/entrada referencia origem"). O QA reproduziu do zero: Pastel cadastrado com 0,
vendido, cancelado com a senha do gerente, e o saldo foi de 0 para 1 sem nenhuma entrada, ajuste ou nota.

O que muda:

- **A baixa registra o que de fato saiu.** `estoque_baixas_aplicadas` ganha `saiu` (o que a baixa tirou do
  saldo) e `venda_id`. A `baixar_estoque` e a `baixar_estoque_subproduto` leem o saldo de antes com a linha
  travada e gravam `saiu` na linha da chave. Nada mais muda nelas: a ordem das recusas, a chave antes do
  desconto, a baixa zero e a resposta são as mesmas.
- **A baixa da venda do balcão e do celular fica ligada à venda.** A chave da baixa deixa de ser aleatória:
  é o md5 de `venda:<id da venda>:produto:<id do produto>` no formato de uuid
  (`src/features/estoque/regras/chaveDaBaixa.js`), a mesma família da chave do delivery
  (`delivery:<venda>:produto:<id>`, desde a `20270306`). `CatalogoProvider.baixarEstoque(produto, qtd,
  { vendaId })` usa essa chave quando recebe a venda; sem ela, uma chave nova, como antes. A fila sem
  internet guarda a chave junto e reenvia a mesma (o dreno não muda).
- **A devolução é do banco, numa função que lê as baixas da própria venda.** `estoque_devolver_da_venda`
  (fechada ao app) acha as baixas da venda pelas chaves fixas e devolve, de cada uma, só o que saiu. A
  venda do delivery (baixa dentro da `registrar_venda_delivery`) volta pelo mesmo caminho.
- **Uma vez só.** O caminho novo da tela é `cancelar_venda_devolvendo_estoque(venda, motivo, senha)`: chama
  a `cancelar_venda_fechada` sem mudar nada nela e, se a venda foi cancelada, devolve o estoque na mesma
  transação. Cancelar de novo, a fila e a segunda aba recebem o GMC01 da própria `cancelar_venda_fechada`, e
  nada volta duas vezes. Cada devolução grava ainda a própria chave (md5 de `devolucao:<chave da baixa>`).
  A baixa que chega depois do cancelamento (a fila sem internet de outro aparelho) encontra a marca
  `baixa_cancelada` com a chave dela e não desconta.
- **A tela usa o caminho do banco, e nunca dá entrada sozinha.** O `CaixaProvider` chama a função nova; sem
  ela (PGRST202 ou 42883), a `cancelar_venda_fechada`; sem as duas, o caminho de antes da `20270203`. Em
  nenhum caminho o app chama a `entradaEstoque` no cancelamento. Quando o banco não disse quanto saiu, os
  produtos da venda vão para `pendencias.estoqueAConferir`, que a janela "Venda cancelada" já mostra
  ("pode não ter voltado ao estoque... conte e compare"). O saldo que o banco confirmou aparece na hora
  (`aplicarSaldosDoBanco`), e o histórico (aba Logs) ganha a atividade `venda:cancelar:estoque` com o que
  voltou, o que não tinha saído, o que já tinha voltado e o que conferir.

## 2. Fora de escopo
- Corrigir os cancelamentos feitos antes desta rodada. Ficam como resíduo, com a consulta que os acha
  (seção "Resíduos").
- O aviso "produto sem estoque" para quem não controla estoque (TD020, resíduo de decisão de produto).
- O formato do que `cancelarVendaFechada` devolve: continua `{ error, notaAutorizada, autorizadoPor,
  pendencias: { financeiroNaoCancelado, estoqueNaoDevolvido } }`, e `estoqueAConferir` só entra quando há o
  que conferir (a rodada 293 lê esse retorno para mostrar "Venda cancelada").
- A `cancelar_venda_fechada`, a `entrada_estoque` e as outras entradas (nota, ajuste com senha, planilha).
- A devolução do subproduto do combo: continua sem voltar (a regra; não há entrada de subproduto).
- A chamada da baixa no PDV (`src/features/pdv/hooks/useFinalizarPagamento.js`), que é de outra frente: a
  linha que passa a venda para a baixa está descrita em "Fora do território" e é do integrador.
- O caminho do delivery feito pelo app (`useAvancarPedidoDelivery`, banco antes da `20270306`): esta
  migration exige a `20270306`, e com ela a baixa do delivery é do banco.
- `src/types/database.ts` (do integrador): ganha as colunas `saiu` e `venda_id` e as duas funções novas.
- Aplicar a migration no Supabase, notas de atualização, backlog e histórico do loop.

## 3. Origem e decisões
- Rodada 295. Defeito g2 do QA de 24/12/2026 (`qa/frentes/estoque.md`). Relacionado: TD037 (a devolução
  morava no app, fora da função do banco) e TD039 item 1 ("o estoque sobe sem ter descido").
- Visto falhando antes da correção, pelo motivo certo: no banco dos cenários, sem a migration, o cenário 170
  caiu em "FALHOU: 1. a baixa com saldo zero registra que nada saiu do saldo (o defeito: guardava só a
  quantidade pedida)". No vitest, os 13 testes novos e reescritos do cancelamento falharam (o app chamava a
  `entrada_estoque` e não conhecia a função nova), os 3 da baixa ligada à venda falharam (a chave era
  aleatória), e as regras puras não carregavam (os módulos não existiam).
- **Quem escreve e quem lê `estoque_baixas_aplicadas`** (conferido antes de mudar o que ela guarda):
  escrevem a `baixar_estoque`, a `baixar_estoque_subproduto` e a `entrada_estoque` (esta também pela
  `importar_nota_fiscal` e pela `registrar_venda_delivery`, que chama as duas baixas). Leem só os cenários
  de banco 96 (contagem das chaves do delivery), 102 e 107 (a chave recusada não fica marcada), os tipos do
  app e o comentário da guarda de índices. Nenhum relatório, Jarvas ou tela soma a tabela. As colunas novas
  são nulas por padrão e a ordem das gravações não mudou: os três cenários seguem verdes.
- **Decisões tomadas aqui:**
  - **`saiu` é o saldo de antes menos o de depois**, lido com a linha travada (`SELECT ... FOR UPDATE`):
    igual à quantidade pedida quando havia saldo, menor quando o saldo travou em zero, zero quando a linha
    do produto não é deste estabelecimento. Nulo nas baixas de antes da migration.
  - **A chave fixa vem do app**, porque a baixa do balcão roda depois de a venda ser gravada, com a fila sem
    internet no meio; nada no banco liga a baixa à venda de outro jeito sem adivinhar por horário. O app e o
    banco fazem a mesma conta (md5 em UTF-8, formato de uuid); a guarda é o teste de `chaveDaBaixa` contra o
    md5 do Node e o valor que o Postgres dá (o mesmo no cenário 170, bloco 11).
  - **A devolução acha as baixas pelos produtos da venda e por todos os produtos do estabelecimento**: os da
    venda vêm do item, da composição do combo e das escolhas (`venda_itens.composicao`, número ou texto); os
    do estabelecimento cobrem a venda cuja composição não foi gravada (acima do teto, ou quantidade estranha)
    e o complemento ligado a produto no delivery. Só conta a baixa deste estabelecimento, do mesmo produto
    da chave e com `tipo = 'baixa'`.
  - **A marca da baixa que ainda não chegou** (`tipo = 'baixa_cancelada'`, quantidade 0, `saiu` 0, com a
    venda) é gravada com a chave do balcão de cada produto da venda, com `ON CONFLICT DO NOTHING`: onde a
    baixa já existe, ela fica como está; a baixa que está sendo gravada ao mesmo tempo é esperada e entra na
    leitura. A baixa do delivery nunca chega depois, porque é da mesma transação da venda.
  - **A devolução que falhar não desfaz o cancelamento**: a venda fica cancelada, a resposta traz
    `estoque: { falhou: true }` (sem a mensagem do erro), e a tela manda conferir todos os produtos da venda.
    Desfazer o cancelamento deixaria a venda impossível de cancelar enquanto o defeito durasse.
  - **O produto que perdeu a linha de estoque depois da venda** não recebe devolução (não há onde pôr), a
    chave da devolução não fica gravada, e ele vai para conferir.
  - **`cancelar_venda_fechada` fica como está**: a aba aberta antes do deploy continua cancelando por ela.
  - **Sem a resposta do banco sobre o estoque, nada volta sozinho.** O caminho seguro não cria unidade: o
    pior caso é pedir para conferir o que de fato voltou.
  - **O produto da venda que o banco não achou** (a venda de antes desta versão, ou a baixa que ainda está
    na fila de outro aparelho) vai para conferir com a quantidade da conta do app (`estoqueDaVenda` e a
    conversão do cadastro); o que o banco não sabe quanto saiu vai com a quantidade pedida na baixa.
- CLAUDE.md: tela não fala com o Supabase (`src/features/caixa/dados/vendas.js`), regras puras com teste
  (`src/features/estoque/regras/chaveDaBaixa.js` e `devolucaoDaVenda.js`), segurança multi-estabelecimento
  (tudo recortado por `tenant_atual_id()`; a função da devolução fechada ao app; a função nova só para
  `authenticated`, com `search_path` fixo), migration idempotente que termina avisando o vigia, sem
  travessão nem emoji no texto de tela.

## 4. Arquivos afetados
- `supabase/migrations/20270344_estoque_devolve_o_que_saiu.sql` (nova): colunas `saiu` e `venda_id` com a
  verificação de `saiu`; `baixar_estoque` e `baixar_estoque_subproduto` registrando o que saiu;
  `estoque_devolver_da_venda(text)` (fechada ao app); `cancelar_venda_devolvendo_estoque(text, text, text)`
  (só `authenticated`); conferência das permissões; `vigia_aceitar`.
- `scripts/cenarios-banco/170-estoque-devolve-o-que-saiu.sql` (novo) e `scripts/cenarios-banco/rodar.sh`
  (a migration na lista do "aplica duas vezes").
- `src/features/estoque/regras/chaveDaBaixa.js` e teste (novos): md5 e a chave da baixa da venda.
- `src/features/estoque/regras/devolucaoDaVenda.js` e teste (novos): leitura da resposta do banco e frase
  do histórico.
- `src/context/CatalogoProvider.jsx`: `baixarEstoque(produto, qtd, { vendaId })` com a chave da venda.
- `src/features/caixa/dados/vendas.js`: `cancelarVendaDevolvendoEstoqueNoBanco`.
- `src/context/CaixaProvider.jsx`: o cancelamento pela função nova, com os recuos; sem `entradaEstoque`; o
  saldo confirmado na tela; a atividade `venda:cancelar:estoque`.
- `src/context/AppContext.vendaCancelamento.test.jsx` e `src/context/AppContext.estoqueIdempotencia.test.jsx`.
- `docs/03_REGRAS_DE_NEGOCIO/ESTOQUE.md` (Exceções, o trecho desta rodada).

## 5. Critérios de aceite
1. A baixa com saldo zero registra que nada saiu, e cancelar a venda não põe unidade nenhuma no estoque; a
   resposta diz que o produto não voltou porque não tinha saído. Prova: cenário 170, bloco 1 (a segunda
   conferência é a que falhou antes da migration); vitest "a venda feita com o saldo zero não põe unidade
   nenhuma no estoque, e a janela fecha sem pendência" e `devolucaoDaVenda` "o defeito do QA".
2. Com saldo, a baixa registra o que saiu e o cancelamento devolve isso, com o saldo e o mínimo de agora e
   a devolução gravada com a venda. Prova: cenário 170, bloco 2; vitest "o estoque volta pelo banco, na mesma
   chamada que cancela, e o saldo confirmado aparece na hora".
3. A baixa que tirou só parte devolve só essa parte, mesmo com entrada de mercadoria depois. Prova: cenário
   170, bloco 3.
4. Combo e escolhas da venda do balcão: cada produto volta pelo que a baixa dele tirou; o que não saiu não
   volta; o subproduto do combo não volta. Prova: cenário 170, bloco 4; vitest "o banco devolve o principal,
   o outro produto do combo e as escolhas, e nada fica para conferir".
5. Uma vez só: cancelar de novo é recusado com GMC01 e não devolve; a devolução repetida por dentro não soma;
   a baixa da fila que chega depois do cancelamento não desconta. Prova: cenário 170, bloco 5; vitest
   "cancelar de novo (GMC01 da função nova) não devolve nada e pede para conferir, como antes".
6. A venda do delivery volta pelo mesmo caminho, com combo, e o subproduto não volta. Prova: cenário 170,
   bloco 6.
7. A venda sem baixa ligada e a baixa de antes da migration não devolvem nada sozinhas e vão para conferir.
   Prova: cenário 170, bloco 7; vitest "venda antiga, gravada sem a composição e sem baixa ligada" e
   "produto que o banco não sabe quanto saiu vira pendência a conferir, com o nome".
8. Outro estabelecimento não cancela nem recebe nada; a baixa forjada em outra loja com a chave da venda não
   volta. Prova: cenário 170, bloco 8.
9. Senha errada, garçom e mensalidade bloqueada não cancelam nem devolvem; a função da devolução fica fechada
   ao app; o visitante não chama o cancelamento. Prova: cenário 170, bloco 9; a conferência no fim da
   migration.
10. A baixa do subproduto também registra o que saiu. Prova: cenário 170, bloco 10.
11. A chave que o app calcula é a que o banco refaz. Prova: `chaveDaBaixa.test.js` (md5 do Node e o valor
    do Postgres) e cenário 170, bloco 11.
12. A venda que não foi cancelada não devolve; o produto sem a linha de estoque vai para conferir, sem
    devolução gravada. Prova: cenário 170, bloco 12.
13. A baixa da venda leva a chave da venda e do produto, a mesma no reenvio da fila e no Receber repetido;
    sem a venda, uma chave nova. Prova: vitest "AppContext, a baixa da venda ligada à venda (rodada 295)".
14. Em nenhum caminho o app dá entrada no cancelamento: sem a função nova, sem as duas funções e com a
    devolução que falhou, os produtos vão para conferir. Prova: vitest "banco sem a 20270344...", "banco
    antes da 20270203..." e "a devolução que falhou no banco...".
15. O retorno mantém o formato que a janela lê. Prova: vitest "sem nota autorizada, o retorno diz que não há
    nota para cancelar" (igualdade exata, inalterado) e os novos com `toEqual`.
16. O histórico diz o que voltou, o que não tinha saído e o que conferir. Prova: vitest "o que voltou fica no
    histórico, com a quantidade" e o do critério 1; `fraseDaDevolucao`.
17. A migration aplica duas vezes sem erro. Prova: `rodar.sh`, lista do fim.

## 6. Edge cases
- Venda com o mesmo produto em dois itens: uma baixa só, somada (`estoqueDaVenda`), e uma devolução só.
- Combo flexível sem item principal (`product_id` nulo): os produtos vêm das escolhas da composição.
- Composição acima do teto ou com quantidade estranha (gravada nula): a devolução ainda acha as baixas pelas
  chaves de todos os produtos do estabelecimento; a marca da baixa atrasada só cobre os produtos que a venda
  registra.
- Produto excluído depois da venda: sem linha de estoque, vai para conferir.
- Fração (kg, litro): `saiu` guarda a fração exata; a tela mostra com vírgula (`fmtQtd`).
- Duas abas cancelando ao mesmo tempo: a trava da venda na `cancelar_venda_fechada` serializa; a segunda
  recebe GMC01 e a janela pede para conferir, sem devolver.
- Cancelamento enquanto a baixa da mesma venda está sendo gravada: a marca espera a baixa terminar
  (conflito na mesma chave), e a leitura que vem depois já a vê.
- Troca de estabelecimento na aba durante a resposta: o saldo confirmado não é aplicado na tela do outro.
- Baixa de produto de outra loja pela venda: a trava da `20270208` recusa, nada é registrado.

## 7. Ordem segura de publicação
1. **O app desta rodada primeiro, junto com a linha do PDV** descrita em "Fora do território" (sem ela, a
   venda do balcão e do celular continua com a chave aleatória, e o cancelamento dela manda conferir em vez
   de devolver; nunca cria unidade). Entre o deploy e a migration, o app novo recebe PGRST202 da função
   nova, cancela pela `cancelar_venda_fechada` e manda conferir os produtos da venda, sem dar entrada.
2. **Logo depois, a migration** `20270344_estoque_devolve_o_que_saiu.sql`. As baixas feitas antes dela ficam
   com `saiu` nulo: o cancelamento delas manda conferir.
3. Pedir para recarregar as abas abertas antes do deploy: a aba velha continua cancelando pela
   `cancelar_venda_fechada` e dando entrada da quantidade vendida, com o defeito, até recarregar.
4. Na ordem inversa (migration antes do app), o app velho segue como hoje (com o defeito), e as baixas dele
   já registram o que saiu; nada quebra.
5. Conferência em produção, só lendo: `saiu` aparecendo nas baixas novas e a consulta dos resíduos.

## Resultado do build (2026-12-24)
17 de 17 critérios em sim, com a ressalva do PDV (seção "Fora do território"): sem a linha de lá, os
critérios 2 a 5 valem para a venda do delivery e, na venda do balcão e do celular, o cancelamento manda
conferir em vez de devolver. Vistos falhando antes da correção, pelo motivo certo: o cenário 170, sem a
migration, parou em "FALHOU: 1. a baixa com saldo zero registra que nada saiu do saldo (o defeito: guardava
só a quantidade pedida)"; no vitest, 13 testes do cancelamento (a entrada pelo app, a função nova
inexistente) e 3 da baixa ligada à venda (chave aleatória); as regras novas não carregavam. No cenário 8,
a baixa de produto de outra loja é recusada pela trava da `20270208`, e a conferência foi escrita assim.
Testes novos: 34 no vitest (8 em `chaveDaBaixa`, 15 em `devolucaoDaVenda`, 5 da baixa ligada à venda e 6
do cancelamento), mais 5 do cancelamento reescritos para o caminho novo e 2 com a chamada conferida pelo nome
novo; e 49 conferências no cenário 170.
`npm run lint` sem erro; `npm run build` limpo; `npm run cenarios-banco` 2844 conferências, 0 falhas, com a
migration nova aplicando duas vezes. `npm test`: 11333 de 11338 verdes; das 5 falhas, 4 são tempo esgotado
de 5 segundos com a máquina carregada (carga 34), que passam com mais tempo e não tocam no que esta rodada
mudou, e 1 é a guarda do nome das migrations: o número reservado `20270344` não é data de calendário
(março tem 31 dias), e a guarda `migrationsNomeGuard` exige data real. O número foi mantido porque é o
reservado; renumerar fica com o integrador (seção "Fora do território").

## Resíduos
- **Cancelamentos de antes não foram corrigidos.** O caminho de antes deu entrada (`entrada_estoque`, tipo
  `entrada`) de cada produto da venda logo depois de cancelar. A consulta abaixo, só de leitura, lista cada
  produto devolvido assim; `provavel_unidade_sem_origem` marca o produto em que nada pôs saldo antes da
  venda (nem entrada, nem ajuste com senha, nem planilha, nem nota): o saldo estava em zero, a venda não
  tirou nada, e o que voltou é provavelmente sem origem. O saldo gravado direto na tabela antes da
  `20270211` não deixa trilha, então a marca pede a contagem para confirmar. Corrigir é decisão do dono,
  produto a produto, pelo ajuste de saldo com senha (que deixa a trilha).

  ```sql
  WITH canceladas AS (
    SELECT v.tenant_id, v.id AS venda_id, v.comanda, v.at AS vendida_em, v.cancelada_em
      FROM public.vendas v
     WHERE v.cancelada IS TRUE
       AND v.cancelada_em IS NOT NULL
  ), produtos_da_venda AS (
    SELECT DISTINCT c.*, x.produto_id
      FROM canceladas c
      JOIN public.venda_itens i ON i.venda_id = c.venda_id AND i.tenant_id = c.tenant_id
      CROSS JOIN LATERAL (
        SELECT i.product_id AS produto_id
        UNION ALL
        SELECT CASE WHEN (p ->> 'id') ~ '^[0-9]{1,18}$' THEN (p ->> 'id')::bigint END
          FROM jsonb_array_elements(CASE WHEN jsonb_typeof(i.composicao -> 'produtos') = 'array' THEN i.composicao -> 'produtos' ELSE '[]'::jsonb END) p
        UNION ALL
        SELECT CASE WHEN (e ->> 'produtoId') ~ '^[0-9]{1,18}$' THEN (e ->> 'produtoId')::bigint END
          FROM jsonb_array_elements(CASE WHEN jsonb_typeof(i.composicao -> 'escolhas') = 'array' THEN i.composicao -> 'escolhas' ELSE '[]'::jsonb END) e
      ) x
     WHERE x.produto_id IS NOT NULL
  )
  SELECT t.nome AS estabelecimento,
         d.venda_id, d.comanda, d.vendida_em, d.cancelada_em,
         d.produto_id, p.name AS produto,
         b.qtd AS devolvido_pelo_cancelamento, b.aplicada_em AS devolvido_em,
         e.quantidade AS saldo_hoje,
         NOT EXISTS (SELECT 1 FROM public.estoque_baixas_aplicadas be
                      WHERE be.tenant_id = d.tenant_id AND be.produto_id = d.produto_id
                        AND be.tipo = 'entrada' AND be.aplicada_em < d.vendida_em)
         AND NOT EXISTS (SELECT 1 FROM public.estoque_ajustes a
                          WHERE a.tenant_id = d.tenant_id AND a.produto_id = d.produto_id AND a.created_at < d.vendida_em)
         AND NOT EXISTS (SELECT 1 FROM public.estoque_entradas n
                          WHERE n.tenant_id = d.tenant_id AND n.product_id = d.produto_id AND n.created_at < d.vendida_em)
           AS provavel_unidade_sem_origem
    FROM produtos_da_venda d
    JOIN public.estoque_baixas_aplicadas b
      ON b.tenant_id = d.tenant_id
     AND b.produto_id = d.produto_id
     AND b.tipo = 'entrada'
     AND b.aplicada_em BETWEEN d.cancelada_em - interval '1 minute' AND d.cancelada_em + interval '10 minutes'
    LEFT JOIN public.products p ON p.id = d.produto_id AND p.tenant_id = d.tenant_id
    LEFT JOIN public.estoque e ON e.produto_id = d.produto_id AND e.tenant_id = d.tenant_id
    LEFT JOIN public.tenants t ON t.id = d.tenant_id
   ORDER BY provavel_unidade_sem_origem DESC, d.cancelada_em DESC;
  ```

  Conferida no banco dos cenários com o caminho de antes reproduzido (venda com saldo zero, baixa com
  chave aleatória, `cancelar_venda_fechada` e `entrada_estoque`): a linha do produto aparece marcada. A
  limpeza periódica de `estoque_baixas_aplicadas` (90 dias, comentário da `20260830`) apaga a trilha das
  devoluções mais velhas, se estiver ligada.
- **Vendas feitas antes do deploy e canceladas depois**: a baixa delas tem chave aleatória; nada volta
  sozinho e a janela manda conferir.
- **Abas abertas antes do deploy**: cancelam pelo caminho de antes, com o defeito, até recarregar.
- **A baixa feita antes da migration** (com o app novo ou o velho) não tem `saiu`: o cancelamento dela manda
  conferir com a quantidade pedida.
- **A baixa que ainda está na fila quando a venda é cancelada em outro aparelho**: a marca impede que ela
  desconte, e a janela manda conferir o produto (o app não sabe que a baixa não chegou).
- **Subproduto do combo não volta** no cancelamento (regra mantida).
- **A venda que já estava cancelada** (GMC01 ou o tempo real) continua pedindo para conferir todos os
  produtos dela, como antes: o app não sabe se quem cancelou devolveu.
- **A marca da baixa atrasada só cobre os produtos que a venda registra**: com a composição do combo
  gravada nula (acima do teto), a baixa atrasada de um produto do combo ainda desconta depois do
  cancelamento.
- **Sem a linha do PDV** (fora do território), a venda do balcão e do celular não fica ligada à baixa, e o
  cancelamento dela manda conferir em vez de devolver.

## Fora do território
- `src/features/pdv/hooks/useFinalizarPagamento.js` (outra frente), no laço das baixas:
  `const { error } = (await baixarEstoque(prodId, qtdEstoque)) ?? {};` passa a ser
  `const { error } = (await baixarEstoque(prodId, qtdEstoque, { vendaId: sale.id })) ?? {};`. Sem isso, a
  chave continua aleatória e nada liga a baixa à venda. No teste
  `src/features/pdv/hooks/useFinalizarPagamento.test.jsx`, as asserções `toHaveBeenCalledWith("1", 1)` (e
  as parecidas) ganham o terceiro argumento `{ vendaId: <id da venda> }`. O dreno da fila
  (`src/app/useDrenoFilaOffline.js`) não muda: ele já reenvia o `opId` guardado.
- **O número da migration.** `20270344` não é data de calendário, e `src/lib/migrationsNomeGuard.test.js`
  reprova. Ao renumerar para uma data real livre, trocar o nome do arquivo, o `vigia_aceitar` do fim dele, a
  lista do fim de `scripts/cenarios-banco/rodar.sh`, e as citações em `specs/cancelar-venda-devolve-o-que-saiu.md`,
  `docs/03_REGRAS_DE_NEGOCIO/ESTOQUE.md`, no cabeçalho do cenário 170 e nos comentários de
  `CaixaProvider.jsx`, `CatalogoProvider.jsx`, `vendas.js`, `chaveDaBaixa.js` e `devolucaoDaVenda.js`.
