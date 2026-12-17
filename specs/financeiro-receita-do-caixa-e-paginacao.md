# Financeiro: receita da venda cobrada pelo caixa e leitura dos lançamentos em páginas

## 1. Escopo
Dois defeitos do mesmo arquivo, `src/features/financeiro/dados/financeiro.js`:

- **C1.** A receita automática da venda (`criarLancamento` com `origem: "venda"`) grava sem pedir a
  linha de volta ao banco. O cargo caixa só tem permissão de inserir lançamento de venda, sem ler, e um
  insert com retorno da linha passa pela regra de leitura: o banco recusava a gravação inteira, e a
  venda cobrada pelo caixa não virava receita no Financeiro, sem aviso.
- **C5.** `listarLancamentos` lê em páginas até acabar, com a mesma ordem e os mesmos filtros. Numa
  leitura só, a API corta em mil linhas sem avisar, e os lançamentos mais antigos sumiam das entradas,
  saídas, saldo e contas vencidas.

## 2. Fora de escopo
- Filtrar por período no banco em vez de trazer a tabela inteira (a outra metade da correção sugerida
  no C5). A tela do Financeiro chama `listarLancamentos({})` e calcula vencidos e lucro sobre a lista
  inteira; mudar isso é mudar a tela, e a tarefa pediu a paginação mantendo os filtros.
- Dar ao caixa permissão de leitura em `lancamentos` (seria migration e abriria o Financeiro ao caixa).
- O aviso de falha da receita de dinheiro, Pix e cartão em `useFinalizarPagamento` (hoje só o fiado
  avisa). Com a gravação passando, a causa do silêncio some; o aviso é outro item.
- `baixarConta` e `processarVencidos`, que são do gerente e do admin e não mudam.

## 3. Origem e decisões que este item honra
- Rodada 189. Achados C1 e C5 da varredura de 2026-12-17 (`docs/09_BACKLOG/varredura_2026-12-17.md`).
- Defeito confirmado no código antes de mexer. C1: `financeiro.js:80` gravava com
  `insert(payload).select(COLUNAS_LANCAMENTO).single()`, e as regras em vigor
  (`20260722_fix_jwt_role_claim_v2.sql:78-87`) dão ao caixa só `lancamentos_insert_venda_caixa`, sem
  leitura. C5: `listarLancamentos` fazia um select ordenado sem `range` nem `lerEmPaginas`.
- **Critério para não pedir a linha de volta: `origem === "venda"`.** É exatamente a condição da regra
  que deixa o caixa inserir, e os dois únicos chamadores com essa origem (a cobrança em
  `useFinalizarPagamento` e o reenvio da fila em `useDrenoFilaOffline`) só olham o `error`. O
  lançamento manual (`NovoLancamentoModal`, usado por gerente e admin) usa a linha devolvida em
  `onCreated(data)` e continua recebendo-a.
- Na venda, o `data` devolvido é `{ id }` com o id gerado no app (D-06), o mesmo formato que a
  idempotência por 23505 já devolvia. O evento do Jarvas leva esse id em `lancamento_id`, igual a
  antes, porque o banco gravava com o id enviado. Para gerente e admin o resultado da cobrança é o
  mesmo: a receita grava e o evento sai com o mesmo id.
- O supabase-js manda `Prefer: return=minimal` quando o insert não encadeia `.select`
  (`@supabase/postgrest-js` 2.119.2), então o banco não aplica a regra de leitura.
- **Desempate por `id` na paginação.** Muitos lançamentos têm a mesma competência (todas as vendas do
  dia), e sem uma ordem única o banco pode repetir ou pular linha entre páginas. A competência
  continua mandando; o `id` só desempata, como em `caixa/dados/vendas.js`.
- Reuso de `lerEmPaginas` (`src/lib/dados/paginacao.js`, D-10): página de mil, para na primeira
  página incompleta, e erro em qualquer página devolve `{ data: null, error }`, nunca a lista pela
  metade.
- O mock comum do Supabase (`src/test/mockSupabase.js`) ganhou `range` na lista de métodos
  encadeáveis. Sem isso, toda tela testada com ele que lê lançamentos quebraria no `.range`.

## 4. Arquivos afetados
- `src/features/financeiro/dados/financeiro.js` (`criarLancamento`, `listarLancamentos`)
- `src/features/financeiro/dados/financeiro.test.js` (dez testes novos; o dublê do teste de reenvio
  sem duplicar passou a responder também ao insert lido direto)
- `src/test/mockSupabase.js` (`range` encadeável)

## 5. Critérios de aceite
1. A receita da venda grava sem encadear `select` no insert, num banco que recusa o insert com
   retorno. Prova: teste "a receita da venda grava sem encadear select no insert".
2. O fiado lançado pelo caixa também grava. Prova: teste "o fiado do caixa também grava".
3. A venda devolve o id gerado no app e o evento do Jarvas leva esse id. Prova: teste "devolve o id
   gerado no app e o evento do Jarvas leva esse id".
4. Recusa de verdade do banco continua chegando a quem chamou, sem evento. Prova: teste "recusa de
   verdade do banco continua chegando a quem chamou, sem evento".
5. O lançamento manual continua pedindo a linha de volta e devolvendo-a. Prova: teste "lançamento
   manual (gerente e admin) continua pedindo a linha de volta e devolvendo-a", e o teste de
   `FinanceiroView` que cria uma despesa pelo modal.
6. Idempotência do reenvio mantida: o mesmo id já gravado (23505) conta como sucesso. Prova: os três
   testes de "criarLancamento, reenvio sem duplicar", agora pelo caminho sem retorno.
7. Mais de mil lançamentos chegam inteiros e na ordem do banco. Prova: teste "lê mais de uma página e
   devolve tudo, na ordem do banco" (1003 linhas, páginas 0 a 999 e 1000 a 1999).
8. Erro numa página do meio devolve o erro, sem lista pela metade. Prova: teste "erro numa página do
   meio devolve o erro, nunca a lista pela metade".
9. Cada página leva a mesma ordem (competência decrescente, id crescente) e os mesmos filtros. Prova:
   testes "cada página leva a mesma ordem e os mesmos filtros" e "um status só continua sendo filtro
   de igualdade".

## 6. Edge cases
- Operação antiga da fila offline, guardada antes do D-06, sem id: grava do mesmo jeito; `data` volta
  `null` e o evento sai com `lancamento_id` nulo, que ninguém lê para decidir nada.
- Venda com 23505 sem id não é tratada como duplicada (comportamento anterior mantido).
- Página exatamente cheia no fim da tabela: `lerEmPaginas` pede mais uma página, que vem vazia, e
  para. Uma leitura a mais, sem efeito no resultado.
- Lista vazia: uma página, `{ data: [], error: null }`, a tela continua dizendo que o período está
  vazio.

## 7. Aprovado sem ressalvas
Os 9 critérios em sim, lint sem erro, suíte e build verdes.

## Resultado da review (2026-12-17)
9 de 9 critérios em sim. Os oito testes novos que cobrem o defeito foram vistos falhando antes da
correção pelo motivo certo (o `select` era chamado no insert da venda; a leitura não pedia `range` e
fazia uma chamada só) e passando depois; os dois de contrapeso (lançamento manual e status único)
passam nos dois lados. `npm run lint` sem erro; `npm test` 442 arquivos e 6175 testes, verde;
`npm run build` limpo.

## Ajuste depois da revisão independente (Rodada 189)

### O que o revisor apontou
**[importante] A correção do C1 abriu um buraco no cancelamento de venda.** Procede, conferido no
código e nas regras do banco. Com a receita do caixa gravando, toda venda cobrada pelo caixa passou a
ter lançamento. Quem cancela a venda é a própria sessão do caixa: `useSidebar.confirmarCancelamento`
confere a senha do gerente pela RPC `verificar_senha_admin` e segue com o login do caixa. Nessa
sessão, `cancelarLancamentosDaVenda` (`src/features/caixa/dados/caixa.js`) faz um UPDATE em
`lancamentos`, e o caixa só tem `lancamentos_insert_venda_caixa`
(`20260722_fix_jwt_role_claim_v2.sql:84-87`), sem regra de UPDATE nem de SELECT; nenhuma migration
posterior dá outra. O banco responde sem erro e sem linha nenhuma, `financeiroNaoCancelado` ficava
`false` e o aviso que já existe ("o Financeiro não registrou o cancelamento") não aparecia: a venda
cancelada seguia somando como receita e, no fiado, a dívida continuava na conta do cliente. Antes do
C1 isso não acontecia com venda do caixa porque ela nunca chegava a gerar lançamento.

### Escopo do ajuste
- `cancelarLancamentosDaVenda` pede a contagem das linhas pegas (`update(..., { count: "exact" })`).
- `cancelarVendaFechada` (`src/context/CaixaProvider.jsx`) trata zero linhas sem erro como
  `financeiroNaoCancelado` quando a venda cobrou algo, e reporta a inconsistência
  (`reportarInconsistencia("write afetou 0 linhas", ...)`, o mesmo padrão do update em `vendas`). A
  janela "Venda cancelada" mostra o aviso que já existia, sem texto novo.

### Fora de escopo do ajuste
- **A correção completa, que é migration e decisão do dono:** uma RPC `SECURITY DEFINER` que cancela
  os lançamentos da venda (conferindo cargo e tenant), ou uma regra de UPDATE para o caixa só em
  lançamento de origem venda e só para virar cancelado. Até lá, cancelamento feito na sessão do caixa
  avisa em vez de cancelar o lançamento, e o gerente acerta em Financeiro. Fica como pendência do dono
  para o backlog (este ajuste não edita `docs/09_BACKLOG/`).
- Lançamento ainda na fila offline quando a venda é cancelada: o reenvio grava depois como ativo. O
  ajuste só faz o aviso aparecer nesse caso (zero linhas no cancelamento); impedir o reenvio é outro
  item.

### Decisões do ajuste
- **Só conta zero linhas como pendência quando a venda cobrou algo**, com a mesma regra que gera o
  lançamento em `useFinalizarPagamento`: algum pagamento com método e valor maior que zero
  (`normalizarPagamentos`, que também cobre a venda antiga com o método no topo). Venda que não cobrou
  nada nunca teve lançamento, e o aviso ali seria alarme falso para o gerente.
- **Só `count === 0` conta.** Contagem ausente (banco que não devolveu o cabeçalho) não vira
  pendência: sem número não dá para afirmar que nada foi cancelado.
- O supabase-js lê a contagem do cabeçalho `Content-Range` quando o pedido leva `count=exact`, também
  no UPDATE sem `select` (`@supabase/postgrest-js`, `update(values, { count })`).

### Critérios de aceite do ajuste
10. O cancelamento do lançamento pede a contagem ao banco. Prova: teste "pede ao banco a contagem das
    linhas que o cancelamento pegou".
11. No banco do caixa (sem erro, contagem zero) a venda cancelada devolve `financeiroNaoCancelado`,
    reporta a inconsistência e `avisosDoCancelamento` traz o aviso do Financeiro. Prova: teste "banco
    do caixa (sem erro e nenhuma linha) vira pendência e a janela avisa"; o teste de `Sidebar` "Financeiro
    não registrou" prova que essa pendência aparece na janela.
12. Lançamento cancelado de fato (contagem 1) não vira pendência nem é reportado. Prova: teste
    "lançamento cancelado de fato não vira pendência".
13. Venda que não cobrou nada, com contagem zero, não avisa. Prova: teste "venda que não cobrou nada
    não tem lançamento, e zero linhas não é pendência".

### Edge cases do ajuste
- Venda do caixa feita antes do C1 (sem lançamento) e cancelada pelo gerente: contagem zero com
  pagamento, então avisa. O aviso pede para conferir o Financeiro, onde de fato essa receita não
  existe; só alcança vendas da sessão de caixa aberta na hora da publicação, porque a lista de
  canceláveis é a da sessão aberta.
- Gerente ou admin logados: a regra deles pega as linhas, a contagem vem maior que zero e nada muda.

## Resultado da review do ajuste (2026-12-17)
13 de 13 critérios em sim. Os testes dos critérios 10 e 11 foram vistos falhando antes da correção
pelo motivo certo (o update não levava `{ count: "exact" }`; zero linhas devolvia
`financeiroNaoCancelado: false`) e passando depois; os dos critérios 12 e 13 são contrapeso e passam
nos dois lados. `npm run lint` sem erro; `npm test` 442 arquivos e 6179 testes, verde (4 testes novos); `npm run build` limpo.

