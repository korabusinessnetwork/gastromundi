# O Relatório desempata os produtos mais vendidos que têm a mesma receita (TD078, rodada 310)

## 1. Escopo
A função do banco `relatorio_vendas`, que alimenta o Painel, o Desempenho do Relatório e o Relatório do celular,
ordenava os produtos mais vendidos só pela receita. Quando dois produtos tinham a mesma receita, a ordem entre eles
seguia o plano da consulta, e o plano muda com o volume de vendas, com os índices e com a ordem em que as linhas estão
gravadas. Na tela, o ranking pulava sem motivo com os mesmos números, e a lista cortada (os 5 do Painel, os 10 do
celular) podia mostrar um produto numa leitura e outro na seguinte. Isso apareceu na rodada 290
(`specs/rls-vendas-sem-custo-por-linha.md`, resíduos), quando o plano mudou e a ordem de dois empatados mudou junto.

Com a migration `20270428_relatorio_vendas_desempate.sql`, toda lista que a função devolve passa a ter ordem fixa:

- **mais vendidos:** a receita, depois a quantidade (a maior primeiro), depois o nome do produto e, no fim, o código
  do produto (o item sem produto vai por último). A mesma regra no corte (o que entra nos N primeiros) e na lista;
- **formas de pagamento:** o total e, com o mesmo total, o código da forma;
- **salão e delivery:** o total e, com o mesmo total, o nome da origem (a lista não tinha ordem nenhuma).

O retrato do negócio do Jarvas (`jarvas_retrato_do_negocio`), que responde "o que mais vendeu" no assistente e nas
perguntas prontas, já desempatava pelo nome, mas não pela quantidade nem pelo código: dois produtos de mesmo nome e
mesma receita trocavam de lugar, e com a mesma receita o Jarvas e o Painel podiam dizer ordens diferentes. Ele ganha o
mesmo desempate do Painel.

Nada mais muda: os números, quem pode chamar cada função, o que cada um vê, as recusas. O app não muda; ganhou testes
que travam que ele mostra a lista na ordem do banco.

Por que continua intuitivo: não há tela nova. O que muda é que a mesma consulta dá sempre a mesma lista, e entre
produtos de mesma receita aparece primeiro o que vendeu mais unidades, que é o que "mais vendido" quer dizer para quem
lê.

## 2. Fora de escopo
- As regras de acesso (policies) de qualquer tabela, que outra sessão está mexendo (TD072).
- As funções de venda que gravam, o delivery e as funções de borda.
- O app: ele já mostra a lista na ordem do banco (critério 13), e por isso não muda.
- A `jarvas_resumo_vendas` (20260709), que também ordena só pela receita: ninguém mais a chama desde a rodada 221, e
  ela sai numa migration futura (resíduo 1).
- A lista de contas do retrato do Jarvas, que também pode empatar (resíduo 3): é do Financeiro, não do Relatório.
- Produção: nada foi aplicado nem lido lá. As consultas só de leitura estão na seção 9, para o dono.

## 3. Origem e decisões
- Pedido do dono ("Sim" a rodar a TD078). Débito TD078 em `docs/09_BACKLOG/tech-debt.md`.
- **A definição que valia era a da 20261223**, e não a da 20270411 que o pedido sugeria: a 20270411 só cita a
  `relatorio_vendas` num comentário. A última que redefine a função é a
  `20261223_relatorio_vendas_sem_canceladas_e_por_hora.sql`, e a do retrato é a `20270221_jarvas_retrato_do_negocio.sql`.
- **A quantidade desempata antes do nome**, como o pedido diz: com a mesma receita, o produto que vendeu mais unidades
  é o "mais vendido". A maior primeiro.
- **O código do produto fecha o desempate.** Os grupos da lista são por código e nome, então nome e código juntos
  nunca empatam. No retrato o nome vai cortado em 60 letras: duas linhas com o mesmo código e os mesmos 60 primeiros
  caracteres saem idênticas, e a ordem entre elas não se vê. E o retrato desempata pelo nome cortado, enquanto o
  Relatório usa o nome inteiro: dois produtos de códigos diferentes, com as mesmas 60 primeiras letras e a mesma receita
  e quantidade, podem sair em ordem diferente no Painel e no Jarvas. Na tela não se vê diferença, porque o Jarvas mostra
  o nome cortado e os mesmos números (integração, menor da revisão).
- **O corte e a lista usam a mesma regra.** A ordem antes do LIMIT decide quem entra nos N primeiros; a ordem dentro do
  `jsonb_agg` decide a ordem da lista que volta. Antes, o `jsonb_agg` do Relatório não dizia ordem nenhuma e confiava
  na ordem da subconsulta, o que o Postgres não garante.
- **Formas de pagamento e origem entraram junto** (o pedido mandava olhar as ordens irmãs): o mesmo defeito, na mesma
  função. Formas de pagamento desempatam pelo código da forma, que é fixo; o nome que aparece na tela é configuração
  do estabelecimento e não está na função (seção 7). A origem segue a ordem que o retrato já usava.
- **O retrato entrou junto** para o Jarvas e o Painel dizerem a mesma ordem. A cópia do corpo dele é letra por letra
  a da 20270221, com só as duas linhas de ordem trocadas; o guarda prova isso (critério 11).
- **O nome segue a ordem do banco** (a collation padrão). Só decide entre produtos de mesma receita e mesma quantidade;
  uma ordem própria (com `COLLATE`) mudaria a regra de um banco para outro sem ganho.
- **A migration repete o REVOKE de PUBLIC e anon e o GRANT a authenticated** que já valem (o `CREATE OR REPLACE`
  mantém a permissão que a função tem). Onde a permissão já é essa (o banco montado e, desde a 20260802, a produção),
  nada muda; o cenário prova que ela fica idêntica (critério 9), e a consulta da seção 9 confere na produção.
- **O app não muda.** Ele ordena de novo em dois lugares (as formas de pagamento do Painel e as respostas prontas do
  Jarvas), sempre com a ordenação estável do JavaScript, que mantém a ordem do banco entre os empatados; e corta a lista
  no Painel, no celular e no Jarvas pegando o começo dela. Os testes novos travam isso.

## 4. As ordens, antes e depois

| Lista | Antes | Depois |
|---|---|---|
| `relatorio_vendas.top_produtos` (corte) | receita | receita, quantidade, nome, código |
| `relatorio_vendas.top_produtos` (lista) | nenhuma (a da subconsulta) | receita, quantidade, nome, código |
| `relatorio_vendas.por_metodo` | total (subconsulta), nenhuma na lista | total e código da forma, nas duas |
| `relatorio_vendas.por_origem` | nenhuma | total e nome da origem |
| `relatorio_vendas.por_dia` e `por_hora` | dia e hora | sem mudança (já não empatam) |
| `jarvas_retrato_do_negocio`, mais vendidos | receita e nome | receita, quantidade, nome, código |

Receita e quantidade da maior para a menor; nome e código em ordem crescente, com o item sem produto por último.

## 5. Arquivos afetados
- `supabase/migrations/20270428_relatorio_vendas_desempate.sql` (nova)
- `supabase/schema.sql` (só as linhas de `relatorio_vendas` e de `jarvas_retrato_do_negocio`)
- `scripts/cenarios-banco/195-relatorio-vendas-desempate.sql` (novo) e `scripts/cenarios-banco/rodar.sh` (a 20270428
  na lista de reaplicação)
- `src/lib/relatorioVendasDesempateSqlGuard.test.js` (novo)
- `src/features/dashboard/desktop/MaisVendidos.test.jsx` e `FormasPagamento.test.jsx` (novos)
- `src/features/jarvas/regras/respostasProntas.test.js`, `src/features/relatorios/desktop/DesempenhoReport.test.jsx` e
  `src/pages/mobile/modulos/relatorios/RelatoriosModulo.test.jsx` (testes acrescentados)
- `specs/relatorio-vendas-desempate.md` (este)

## 6. Critérios de aceite
1. Com produtos empatados na receita, e quatro deles também na quantidade, a função nova dá sempre a mesma resposta,
   letra por letra, em seis leituras com planos diferentes, para cada token e cada corte. Prova: cenário 195, 195.0 e
   195.2.
2. Os planos são diferentes de verdade: agregação por hash; por ordenação, sem índice; e pelo índice, sem leitura
   sequencial e com um índice a mais criado só no cenário; e as duas primeiras de novo com as linhas regravadas em
   outra ordem. Prova: 195.1, pelo EXPLAIN da mesma consulta, com o token do gerente.
3. A ordem é a do desempate: Suco (R$ 100,00), Batata (R$ 60,00 em 6 unidades), Coxinha código 19502, Coxinha código
   19503, Coxinha sem produto (as três também em 6), Abacaxi (R$ 60,00 em 3) e Pastel (R$ 40,00). Os códigos foram
   escolhidos na ordem contrária à do desempate, para a ordem por código não passar por acaso. Formas de pagamento
   empatadas em R$ 100,00 saem crédito, débito e Pix; salão e delivery empatados, delivery e salão. Prova: 195.2.
4. A lista cortada em três é o começo da lista inteira, no Relatório e no retrato, em todas as leituras. Prova: 195.3.
5. A função antiga, nas mesmas leituras e na mesma execução, não dá a ordem do desempate (nas leituras medidas, pôs
   as Coxinhas, e em algumas também o Abacaxi, antes da Batata), muda de resposta de uma leitura para outra ou corta
   uma lista que não é o começo da inteira, e a origem muda de ordem com o plano. Prova: 195.4. E o cenário inteiro,
   rodado antes da migration existir, parou no 195.2.
6. O resto é igual ao da antiga, token a token e plano a plano: com a lista inteira, o mesmo conteúdo; com a lista
   cortada, só muda qual dos empatados entra no corte, e as receitas da lista e o resto da resposta são os mesmos;
   R$ 440,00 em 4 vendas, sem a venda cancelada nem o item cancelado. Prova: 195.5.
7. Quem vê e quem é recusado não muda: o caixa da loja lê o mesmo Relatório do gerente; o admin de outra loja lê só a
   dele; o garçom, a loja com a mensalidade vencida e o token sem loja não leem nenhuma venda; o visitante não chama
   nenhuma das duas funções; o retrato recusa a mensalidade vencida e o token sem loja, e marca as vendas "sem
   permissão" para o caixa e o garçom. Prova: 195.6, e 195.5 para "igual à antiga".
8. O retrato do Jarvas lista os mais vendidos de hoje, da semana, do mês e dos 30 dias na mesma ordem do Relatório; o
   antigo punha Abacaxi antes de Batata (e, nas leituras medidas, trocava as duas Coxinhas de lugar conforme o plano).
   Prova: 195.7.
9. A 20270428 por cima das funções antigas, como vai ser em produção, muda só o corpo: a assinatura, o retorno,
   SECURITY INVOKER, a volatilidade, o `search_path`, o dono e a permissão ficam iguais, não aparece outra versão das
   funções ao lado, o vigia do banco aceita sem divergência, e a resposta é a mesma do banco montado. Prova: 195.8.
10. A migration aplica duas vezes. Prova: o fim do `rodar.sh`.
11. A migration muda só a ordem: a definição anterior de cada função, com as trocas de ordem listadas no guarda e mais
    nada, é igual à nova letra por letra; a migration só cria as duas funções, com a permissão de antes, e termina
    avisando o vigia. Prova: `src/lib/relatorioVendasDesempateSqlGuard.test.js`.
12. O desempate não sai escondido numa migration futura: o guarda olha a definição que vale de cada função (a última
    migration que a cria) e exige o desempate inteiro no corte e na lista dos mais vendidos, ordem em toda lista
    devolvida, e o código da forma e o nome da origem depois do total. Prova: o mesmo guarda, 9 testes, 8 deles
    falhando antes da migration existir (o que passava é o "toda lista tem ordem" do retrato, que já era verdade).
13. O app mostra a lista na ordem do banco: o Painel mostra os cinco primeiros e o celular os dez primeiros, na ordem
    da lista; o Painel e as respostas prontas do Jarvas, que ordenam de novo pelo valor, mantêm a ordem do banco entre
    os empatados; o Desempenho e o celular, ao trocar de período, mostram a lista nova inteira, mesmo com o mesmo
    produto em duas linhas (produto renomeado) e um item sem produto. Prova: `MaisVendidos.test.jsx`,
    `FormasPagamento.test.jsx`, `respostasProntas.test.js`, `DesempenhoReport.test.jsx` e
    `RelatoriosModulo.test.jsx`, 10 testes. Prova de que eles enxergam diferença: com o app reordenando a lista por
    conta própria (pelo nome) em cada um desses lugares, 8 dos 10 reprovam; os 2 que passam usam listas em que a
    ordem pelo nome coincide com a do banco, e o teste vizinho do mesmo arquivo pega.

## 7. Casos-limite
- **Mesmo nome, códigos diferentes** (produto apagado e criado de novo, ou dois produtos com o mesmo nome): ordem pelo
  código. O item cuja venda ficou sem produto vai por último.
- **Produto renomeado:** as vendas antigas guardam o nome antigo, e o mesmo código aparece em duas linhas, uma por
  nome. As duas são linhas diferentes da lista e seguem a regra como quaisquer outras.
- **Empate no limite do corte:** com cinco produtos empatados disputando a quinta posição do Painel, entra sempre o
  mesmo, o primeiro pela quantidade, pelo nome e pelo código.
- **Receita inválida gravada antes da 20270411** ("NaN"): o Postgres trata NaN como maior que qualquer número, e ela
  vai para o topo, como antes. A ordem fica fixa do mesmo jeito.
- **Nomes com acento ou com letra minúscula:** a ordem é a do banco. Só pesa entre produtos de mesma receita e mesma
  quantidade.
- **Formas de pagamento de mesmo total:** a ordem é a do código da forma (por exemplo, `credito`, `debito`, `pix`),
  fixa, mas não necessariamente a ordem alfabética do nome que o estabelecimento deu à forma personalizada.
- **App antigo guardado no celular:** a ordem vem do banco, então quem ainda está numa versão antiga do app também vê o
  ranking parado depois da migration.
- **Desempenho:** a ordem nova custa uma ordenação a mais do tamanho do corte pedido (5 no Painel, 20 no Desempenho,
  10 no celular, até 50 no retrato). Os grupos já eram ordenados antes; agora com mais colunas. Sem diferença medível.

## 8. O que o dono vê de diferente na tela
- **Painel, "Mais vendidos":** o ranking para de pular. Atualizar o Painel ou voltar a ele mostra sempre os mesmos
  cinco, na mesma ordem. Entre dois produtos com o mesmo faturamento, vem primeiro o que vendeu mais unidades; se
  empatarem também nisso, a ordem alfabética.
- **Relatório, aba Desempenho, e Relatório no celular:** a mesma coisa na tabela de mais vendidos e na lista dos dez
  do celular.
- **Formas de pagamento** (Painel e Desempenho): duas formas com o mesmo total não trocam mais de lugar.
- **Jarvas:** "o que mais vendeu" responde na mesma ordem do Painel.
- Nenhum número muda.

## 9. Ordem segura de publicação
A migration não depende do app, e o app não depende dela (o app desta rodada só ganhou testes).

1. Mesclar. O deploy da Vercel não muda nada na tela.
2. **Antes de aplicar, só leitura.** A consulta abaixo roda no SQL Editor e lê só o catálogo:

   ```sql
   SELECT p.proname, md5(p.prosrc) AS corpo, p.prosecdef, p.provolatile, p.proconfig, p.proacl
     FROM pg_proc p
     JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('relatorio_vendas', 'jarvas_retrato_do_negocio')
    ORDER BY p.proname;
   ```

   Esperado antes: duas linhas, uma de cada; `jarvas_retrato_do_negocio` com o corpo `fcd94d7b835dc7c088f92165f8626ce5`
   e `relatorio_vendas` com `40b849f5a1140e2c5c7a4fee6ef5732f` (os corpos da 20270221 e da 20261223, medidos no banco
   local); `prosecdef` falso nas duas; `proconfig` `{search_path=public}` no retrato e vazio no Relatório. Se um corpo
   vier diferente, alguém mudou a função fora das migrations, ou ela foi aplicada de outro texto: **parar** e comparar
   antes de aplicar, porque a migration apagaria essa diferença.
3. Aplicar a `20270428_relatorio_vendas_desempate.sql` no SQL Editor. São só duas trocas de função, em milissegundos;
   não trava venda.
4. **Depois, só leitura:** a mesma consulta. Esperado: `jarvas_retrato_do_negocio` com
   `fff3b09b7004b410a674882c6c8c31f1` e `relatorio_vendas` com `c144edad0760deec4965f0b34be67a5d`; as outras colunas
   iguais às de antes, inclusive `proacl`.
5. **Voltar atrás**, se precisar: reaplicar só o `CREATE OR REPLACE FUNCTION` de cada função, como está na 20261223 e
   na 20270221. Nada mais na 20270428 precisa ser desfeito.

## 10. Segurança
A mudança redefine duas funções de leitura de dado financeiro. O que se conferiu para ela não mudar quem chama nem o
que cada um vê:
- as duas continuam SECURITY INVOKER: valem as regras de acesso de quem chama, e a do retrato continua com o
  `search_path` fixo;
- o corpo novo é o antigo com só as linhas de ordem trocadas (guarda, letra por letra): as recusas do retrato (sem
  estabelecimento, mensalidade bloqueada), as permissões por tela, o filtro de estabelecimento em toda leitura e os
  filtros de venda cancelada ficaram;
- a ordem só usa colunas que a própria linha já devolve (receita, quantidade, nome, código), de vendas que quem chama
  já lê: não há leitura nova nem dado novo na resposta;
- a permissão de chamar fica a mesma, letra por letra (cenário 195.8), e o visitante continua recusado;
- a outra loja, o cargo sem permissão e a mensalidade vencida continuam sem ver nada (cenário 195.6), igual à função
  antiga na mesma execução (195.5).

## 11. Resíduos
1. **A `jarvas_resumo_vendas`** (20260709) ainda ordena só pela receita. Ninguém a chama desde a rodada 221 (a função
   de borda lê o retrato), e ela já está marcada para sair numa migration futura.
2. **Chave repetida nas tabelas de mais vendidos.** O Desempenho e o Relatório do celular usam o código do produto
   como chave da linha (`key={p.produto_id ?? i}`). Com o mesmo produto em duas linhas (produto renomeado), a chave se
   repete e o React avisa no console. Hoje não aparece nada de errado na tela, porque a lista some enquanto carrega e
   volta inteira (critério 13 trava isso); se um dia a lista passar a se atualizar no lugar, as linhas podem sair
   repetidas ou fora de ordem. A troca é de uma linha em cada tela, pela chave do Painel
   (`${p.produto_id}-${p.nome}`). Não feita: o app não precisava mudar para esta rodada.
3. **A lista de contas do retrato do Jarvas** ordena por vencida, vencimento, tipo e valor, sem desempate no fim: duas
   contas com o mesmo vencimento, tipo e valor podem trocar de lugar, e o corte em 10 pode mostrar uma ou outra. É do
   Financeiro; candidata a débito novo.
4. **A ordem dos nomes depende da collation do banco de produção**, que não foi lida (o banco local é C.UTF-8). Para o
   dono saber, só leitura: `SELECT datcollate FROM pg_database WHERE datname = current_database();`.
5. **Medido só no Postgres 16 local.** A produção roda o 17; a ordem com desempate é a mesma em qualquer versão, e o
   cenário não depende da versão para isso, mas as provas do defeito antigo (195.4) usam os planos do 16.

## 12. Integração (2026-12-25)
- Menores da revisão, só texto: o tamanho dos cortes na seção 7 (o celular pede 10), o nome cortado do retrato na
  seção 3, e os comentários dos testes do app dizendo que as listas falsas fogem de propósito da ordem do banco, para
  provar que a tela não reordena.
