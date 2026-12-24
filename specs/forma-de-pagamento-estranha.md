# Rodada 291: uma forma de pagamento estranha no banco não derruba os Relatórios nem some do fechamento de caixa

## 1. Escopo
O banco aceita qualquer texto como forma de pagamento da venda. Um login de caixa, pela API, gravava uma venda com
a forma `constructor` ou `__proto__` e três coisas aconteciam, porque o app procurava a forma num objeto comum do
JavaScript, que já tem esses nomes:

- a aba Vendas dos Relatórios quebrava (o ícone da forma vinha como uma função do JavaScript, e o React recusa);
- o valor virava texto na soma, ou sumia calado, no Saldo do dia e nos indicadores;
- no Fechar Caixa, o valor sumia sem aviso nenhum: nem na coluna Sistema, nem em "métodos não configurados".

O que muda:

- **A soma por forma de pagamento aguenta qualquer texto**, numa função só (`totalPorMetodo`) e numa irmã dela para
  várias vendas (`somarPorMetodo`), usadas por todas as telas que somam. Cada texto soma numa linha só dele, e todo
  pagamento que diz a forma aparece em alguma linha. As linhas somam os pagamentos, e não o total da venda: quando a
  venda foi gravada com pagamentos que somam menos que o total, ver o resíduo 9.
- **A forma estranha aparece com um nome que dá para ler** (`rotuloMetodo`): numa linha só, sem caractere invisível,
  cortado em 40 letras. Sem nada para ler, "Forma sem nome". Quando se lê como uma forma que existe ("Dinheiro" com
  maiúscula, "dinheiro " com espaço, "dinheiro" com um caractere invisível), vira "dinheiro (forma não cadastrada)".
- **Vendas por dia ganha a coluna "Outras formas"**, na tela, no PDF e na planilha, só quando algum dia tem valor
  fora de Dinheiro, Crédito, Débito e Pix. Antes, esse valor entrava no total do dia e em coluna nenhuma.
- **A forma continua livre no banco.** O motivo está na seção 4. O TD073 se fecha no app.
- **O ajuste da revisão (seção 12)** fechou outros jeitos de uma venda falsa atrapalhar o restaurante inteiro: a venda
  de id `constructor`, que deixava todos sem Fechar Caixa, e o valor "NaN", que o banco passa a recusar (migration
  20270411).

Por que é intuitivo: nada novo para aprender. A linha estranha aparece onde as outras aparecem, com nome e valor, e
no Fechar Caixa entra no aviso que já existia ("R$ 20,00 em métodos não configurados"). Quem só usa as quatro formas
de fábrica vê exatamente as mesmas telas de antes.

## 2. Fora de escopo
- Recusar no banco a venda com forma fora do cadastro (seção 4).
- O fiado e o voucher, que têm conferência própria.
- `src/features/jarvas`, `supabase/functions`, `src/features/fiscal`, `src/features/delivery` e a abertura do app (fora
  os dois objetos que juntam itens e pagamentos por venda, seção 12): o que foi achado lá está nos resíduos (seção 9),
  com o arquivo e a linha.
- Notas de atualização, backlog, manuais e o histórico do loop: ficam com a integração.

## 3. Origem e decisões que este item honra
- Pedido do dono de 2026-12-24, débito TD073 em `docs/09_BACKLOG/tech-debt.md`. O Financeiro e o `rotuloMetodo` já
  tinham sido protegidos na rodada 250.
- **Decisões tomadas aqui:**
  - **Objeto sem protótipo, e não `Map`.** Quem usa a soma lê `.dinheiro`, `Object.entries`, `Object.keys` e
    espalha com `{ ...soma }`. Tudo isso continua igual num objeto sem protótipo; com `Map`, todos teriam de mudar.
    Todos os usos foram conferidos (seção 5).
  - **`daForma(mapa, forma)` para procurar** ícone, nome e valor contado num mapa por forma: devolve só o que é da
    forma, nunca o que todo objeto do JavaScript já tem.
  - **A soma separa pelo texto exato.** "Dinheiro", "dinheiro " e "dinheiro" são três linhas, e o esperado na gaveta
    conta só "dinheiro", como o banco faz (`registrar_movimento_caixa`). Juntar as parecidas esconderia dinheiro.
  - **A parecida diz que não é a verdadeira.** Sem a frase, a tela teria duas linhas "Dinheiro" e ninguém saberia
    qual é a da gaveta. A comparação ignora maiúscula e acento, com as formas de fábrica e com os nomes que o
    estabelecimento deu.
  - **O corte é em 40 letras** porque é o tamanho que as duas telas de Meios de Pagamento aceitam: nome de verdade
    nunca é cortado.
  - **O emoji que veio como forma aparece como veio.** É dado gravado, não texto que o código escreve.
  - **Venda antiga sem a forma** (nula) continua com o marcador "—" e fora da soma por forma, como antes. Só o texto
    vazio mudou, de "—" para "Forma sem nome", porque ele tem uma linha com valor ao lado.
  - **Valor em texto soma como número**, e o que não é número conta zero **nas somas feitas no app** (aba Vendas, Saldo
    do dia, Fechar Caixa). As que o banco faz (Painel, Desempenho e o retrato do Jarvas) viravam NaN com uma venda só.
    Desde a 20270411 o banco recusa esse valor; a proteção do app fica para a linha gravada antes dela.
  - **O indicador Método Mais Usado usa o nome que o estabelecimento deu à forma.** Mostrava o nome tirado do código
    interno, diferente da lista logo abaixo.

## 4. A forma continua livre no banco, e por quê
O débito sugeria recusar no banco a forma fora do cadastro. **Isso prenderia venda já paga**: a venda fechada sem
internet sobe horas depois, com o dinheiro na gaveta, e nesse meio tempo o dono pode ter apagado ou desligado a
forma dela. A recusa cairia na fila das vendas guardadas (TD050, rodada 212), sem ninguém para resolver.

Sobrou estrago que peça uma trava menor, de tamanho ou formato? Medido, não:

| Medo | O que foi medido | Resultado |
|---|---|---|
| Texto de megabytes deixa o Relatório lento | Postgres 16 local, com a mesma tabela e o mesmo índice `venda_pagamentos_metodo_idx` | O índice já recusa: 1 milhão de letras não entra (erro 54000), texto variado para perto de 2.700 bytes, e o mais comprido que passa é uma letra só repetida, entre 230 e 260 mil |
| O texto mais comprido que passa trava a tela | Mil vendas, cada uma com uma forma de 230 mil letras | Somar leva 33 ms, e dar nome às mil, 14 ms. A tela mostra 40 letras |
| Caractere invisível imita uma forma verdadeira | Testes desta rodada | Soma à parte e aparece com "(forma não cadastrada)" |
| A planilha não exporta (o Excel para em 32.767 letras por célula) | Leitura do código | O nome vai cortado em 40 |

Uma trava de tamanho só em `venda_pagamentos` também não fecharia porta nenhuma: o mesmo login grava texto sem limite
no nome do item, na comanda e na mesa da mesma venda, que nem índice têm. É outro assunto, e está nos resíduos.

Como nada muda no banco para a forma, tudo o que o app gera continua passando: as formas de fábrica, `cartao` do delivery antigo
e as `custom_<nome>_<numero>` com acento, espaço, símbolo ou nome comprido.

**Consulta opcional para o dono, só de leitura**, para saber se alguém já gravou uma forma assim. Não é condição para
publicar:

```sql
SELECT t.nome AS estabelecimento, left(p.metodo, 80) AS forma, length(p.metodo) AS letras,
       count(*) AS pagamentos, sum(p.valor) AS total, min(v.at) AS primeira, max(v.at) AS ultima
  FROM public.venda_pagamentos p
  JOIN public.vendas v  ON v.id = p.venda_id
  JOIN public.tenants t ON t.id = p.tenant_id
 WHERE p.metodo NOT IN ('dinheiro', 'credito', 'debito', 'pix', 'cartao', 'fiado', 'voucher', 'vale')
   AND p.metodo !~ '^custom_.+_[0-9]+$'
 GROUP BY t.nome, p.metodo
 ORDER BY ultima DESC;
```

## 5. Todos os lugares que indexam por forma de pagamento vinda do banco

### Consertados
| Lugar | O defeito | O que foi feito |
|---|---|---|
| `src/utils/pagamentos.js`, `totalPorMetodo` | "constructor" virava texto, "__proto__" sumia, valor em texto emendava | Objeto sem protótipo e valor sempre número |
| `src/utils/pagamentos.js`, `rotuloMetodo` | Vazio, espaços, invisível e texto enorme saíam crus; a parecida saía igual à verdadeira | Nome legível (seção 1) |
| `src/utils/pagamentos.js`, `totalTroco` | Troco em texto emendava | Sempre número |
| `src/utils/datas.js`, `agruparVendasPorDia` | Somava num objeto comum | Objeto sem protótipo |
| `src/features/relatorios/hooks/useRelatorios.js`, indicador e consolidado da Gestão | Duas somas copiadas, em objeto comum | `somarPorMetodo` |
| `src/features/relatorios/hooks/useRelatorios.js`, exportação por dia | Valor fora das quatro formas sem coluna | Coluna "Outras formas (R$)" |
| `src/features/relatorios/desktop/apoio.jsx` e `AbaVendas.jsx` | O ícone de "constructor" era uma função que o React recusa: a tela caía | `iconeDoMetodo`, com `daForma` |
| `src/features/relatorios/desktop/AbaVendas.jsx`, por dia | Valor fora das quatro formas sem coluna | Coluna "Outras formas" |
| `src/features/pdv/desktop/pdv/SaldoModal.jsx` | Soma copiada, em objeto comum | `somarPorMetodo` |
| `src/features/caixa/desktop/FechamentoModal.jsx`, `buildSistema` | `m["constructor"]` "existia" e o valor sumia do fechamento | Objetos sem protótipo |
| `FechamentoModal.jsx`, nome, ícone, valor contado e o que é gravado | `METODOS_POR_ID["constructor"]` devolvia uma função; `__proto__` se perdia ao gravar | `daForma` e `Object.fromEntries` |
| `src/features/caixa/regras/conferenciaFechamento.js` | "constructor" sem valor digitado contava como contada | `daForma` |
| `src/features/pdv/hooks/usePdvCelular.js` (balcão do celular) | Um meio ativo chamado "constructor" derrubava a escolha da forma | `daForma` e `Object.fromEntries` |

Nos três últimos a forma vem dos meios ativos da configuração, que só a gestão grava, e não da venda.

### Conferidos, sem mudança
| Lugar | Por que está certo |
|---|---|
| `src/features/caixa/regras/sessao.js`, `src/features/dashboard/hooks/useDashboard.js`, `src/features/delivery/desktop/DeliveryView.jsx` | Leem só `totalPorMetodo(v).dinheiro` |
| `src/features/relatorios/desktop/FechamentoDetalheModal.jsx` | Percorre as chaves do próprio registro e procura a forma de fábrica numa lista |
| `src/features/relatorios/desktop/DesempenhoReport.jsx`, `src/features/dashboard/desktop/FormasPagamento.jsx` | Desenham uma lista que o banco já somou; o nome vem de `rotuloMetodo` |
| `src/features/financeiro/regras/taxas.js` e as telas de `financeiro/taxas` | Protegidos na rodada 250 (sem protótipo e `Map`) |
| `src/features/relatorios/regras/relatorioDelivery.js`, `src/features/delivery/regras/fechamentoDelivery.js` | `Map` e comparação direta |
| `src/features/pdv/hooks/useCheckout.js`, `PainelPagamento.jsx`, Meios de Pagamento do computador e do celular | Listas procuradas por igualdade |
| `src/features/pdv/regras/tef.js` | `Set` e listas |
| `src/features/jarvas/regras/respostasProntas.js`, linhas 133 a 151 | `Map`, então nenhum texto quebra nem some calado. Mas junta pelo nome, e não pelo texto: ver os resíduos 6 e 7 |
| `supabase/functions/_shared/limiteJarvas.ts` | `Object.hasOwn`, e a soma num `Map` (ver o resíduo 3) |
| `src/app/hooks/useSidebar.js`, `useRelatorios`, `useDashboard`, mapas de nome | `Object.fromEntries`, lidos por `rotuloMetodo` |
| Celular: Relatórios e Financeiro | Não somam nem listam por forma fora do que está acima |

## 6. Arquivos afetados
- Código: os da primeira tabela da seção 5 e `src/features/relatorios/regras/relatorio.js` (`totalOutrasFormas`).
- Testes novos: `src/features/relatorios/desktop/RelatorioView.formaDePagamento.test.jsx` e a lista única de formas
  estranhas, `src/test/formasEstranhas.js`. Acrescentados: `pagamentos.test.js`, `datas.test.js`,
  `conferenciaFechamento.test.js`, `sessao.test.js`, `FechamentoModal.test.jsx`, `SaldoModal.test.jsx`,
  `DesempenhoReport.test.jsx`, `DashboardView.test.jsx` e `PdvModulo.test.jsx`. Mudado: em `pagamentos.test.js`, o
  texto vazio saiu do teste do marcador "—" (seção 3).
- Documento: `docs/03_REGRAS_DE_NEGOCIO/RELATORIOS.md`.
- Do ajuste: seção 12.

## 7. Critérios de aceite
As formas estranhas são `constructor`, `__proto__`, `toString`, `hasOwnProperty`, texto vazio, só espaços, só
caractere invisível, 200 mil letras, número, emoji, "Dinheiro", "dinheiro " e "dinheiro" com caractere invisível.

1. Cada uma soma numa linha só dela, e a soma das linhas é a soma dos pagamentos da venda. Prova: `pagamentos.test.js`, "a parte
   dela fica numa linha própria" e "repetida na venda soma com ela mesma".
2. O mesmo em várias vendas e por dia. Prova: `pagamentos.test.js`, "somarPorMetodo"; `datas.test.js`, "soma à parte,
   e o dia continua batendo com as vendas".
3. Cada uma tem um nome legível, sem quebra de linha, sem invisível, com até 40 letras. Prova: `pagamentos.test.js`,
   "tem um nome que dá para ler", "quebra de linha, controle e texto que inverte a escrita não chegam na tela" e
   "nome comprido é cortado em 40 letras, sem partir uma letra ao meio".
4. O nome mais comprido que o cadastro aceita aparece inteiro. Prova: `pagamentos.test.js`.
5. A que se parece com uma forma do estabelecimento diz que não é ela. Prova: `pagamentos.test.js`.
6. A aba Vendas abre com cada uma, em Resumido, Detalhado e Por dia, com o nome e os totais certos, inclusive quando
   ela é a mais usada. Prova: `RelatorioView.formaDePagamento.test.jsx`.
7. O PDF e a planilha saem com o nome dela, e os de Vendas por dia com a coluna Outras formas. Prova: o mesmo arquivo.
8. O detalhe de um fechamento gravado com ela mostra nome e valor. Prova: o mesmo arquivo.
9. No Fechar Caixa, o valor aparece no aviso dos métodos não configurados, com o nome, e o esperado em caixa conta só
   o fundo e a forma "dinheiro". Prova: `FechamentoModal.test.jsx`, "o valor aparece no aviso, pelo nome, e o esperado
   conta só o dinheiro" e "todas juntas".
10. Um meio ativo chamado `constructor`, `__proto__` ou `toString` abre vazio, pede a contagem e grava o que foi
    contado. Prova: `FechamentoModal.test.jsx` e `conferenciaFechamento.test.js`.
11. O dinheiro disponível para retirada conta só a forma "dinheiro". Prova: `sessao.test.js`.
12. O Saldo do dia, o Desempenho e o Dashboard mostram cada uma numa linha, com nome e valor. Prova:
    `SaldoModal.test.jsx`, `DesempenhoReport.test.jsx` e `DashboardView.test.jsx`.
13. O balcão do celular abre a escolha da forma com um meio ativo chamado `constructor`. Prova: `PdvModulo.test.jsx`.
14. Valor em texto soma como número. Prova: `pagamentos.test.js`, `FechamentoModal.test.jsx` e
    `RelatorioView.formaDePagamento.test.jsx`.
15. Nenhum total muda para venda normal. Prova: a conta de antes, copiada no teste, contra a de agora: 5 mil vendas
    sorteadas em `pagamentos.test.js` (igualdade exata, sem arredondar) e 30 sessões de caixa em
    `FechamentoModal.test.jsx`.
16. Quem só usa as quatro formas de fábrica vê a tabela por dia e a planilha como sempre foram. Prova:
    `RelatorioView.formaDePagamento.test.jsx`.
17. Venda antiga sem a forma continua com "—" e fora da soma. Prova: `pagamentos.test.js` e
    `RelatorioView.formaDePagamento.test.jsx`.

**Vistos falhando antes da correção, pelo motivo certo: 130 testes.** Entre eles, "Element type is invalid" e "Objects
are not valid as a React child" na aba Vendas, `'010.502'` e `'5NaN00'` na soma de valor em texto, a lista vazia para
`__proto__`, e o aviso inexistente no Fechar Caixa. A lista dos lugares protegidos veio desses testes e da busca no
código, não só do que o pedido já apontava.

## 8. Edge cases
- **Várias formas ilegíveis juntas** (vazio, espaços, invisível): uma linha para cada, todas "Forma sem nome". Os
  valores não se juntam.
- **Filtro "Dinheiro" dos Relatórios**: não traz a venda paga só com "dinheiro ".
- **Venda dividida em que uma parte é estranha**: a parte em dinheiro conta na gaveta, a outra vai para o aviso.
- **Estabelecimento com forma própria, fiado ou voucher**: passa a ver a coluna "Outras formas" em Vendas por dia. O
  total do dia é o mesmo; nas vendas que o app grava, agora as colunas somam até ele (exceção no resíduo 9).
- **Forma apagada do cadastro** (`custom_...`): continua com o nome tirado do código dela, como antes.

## 9. Resíduos
Achados na busca e não mexidos, por estarem fora do território ou serem defeito antigo vizinho:

1. *(Fechado no ajuste, seção 12: a venda com o id `constructor` que impedia a leitura de todas as vendas.)*
2. **NFC-e com a forma `constructor` sai sem o tipo do pagamento.** `src/features/fiscal/regras/nfceVenda.js`, linha
   48, `TPAG_POR_METODO[chave] ?? "99"`. Só acontece se a forma estiver entre os meios ativos.
3. **Na resposta livre do Jarvas, "Dinheiro" soma com "dinheiro".** `supabase/functions/_shared/limiteJarvas.ts`,
   linhas 188 e 215: junta pelo nome, e o nome lá não diz "(forma não cadastrada)". Também corta em 60 letras, e a
   tela em 40.
4. **Queda de vendas do Jarvas por nome de produto.** `src/features/jarvas/dados/jarvasEngine.js`, linhas 642 a 651:
   um item chamado `__proto__` grava `rec` e `ant` no protótipo de todos os objetos do app aberto. É o "índice por nome
   de item" que o pedido do ajuste citava: no Desempenho a margem é um `Map` pelo número do produto, sem o defeito.
5. **O mesmo padrão com outros textos, sem quebrar a tela:** o motivo mais comum em Relatórios, Cancelamentos
   (`useRelatorios.js`, `motivos`), e o tipo da ação no histórico (`apoio.jsx`, `tipoLog`).
6. **Forma com texto vazio não aparece** no detalhe de Comandas Fechadas (`ModalComandasFechadas.jsx`, linha 61), no
   comprovante impresso (`layoutComanda.js`, linha 612) nem na resposta pronta do Jarvas, que a descarta
   (`respostasProntas.js`, linha 141). O total dos dois primeiros está certo; na resposta, o valor some calado.
7. **Imitação que ainda passa pelo nome:** `custom_dinheiro_1`, sem cadastro, aparece como "Dinheiro", porque é assim
   que toda forma apagada ganha nome, e um teste do Jarvas exige o mesmo nome dos dois lados. Letra de outro alfabeto
   igual à nossa também. Nas telas, o valor fica em linha separada e fora do dinheiro da gaveta. **Na resposta pronta do
   Jarvas, não:** ela junta pelo nome, e o `custom_dinheiro_1` soma com o Dinheiro verdadeiro (`respostasProntas.js`,
   linhas 138 a 144). O documento de Relatórios diz a exceção.
8. **Os textos da venda não têm limite de tamanho no banco** (nome do item, comanda, mesa), nem o número de pagamentos
   por venda. É a trava que valeria a pena estudar, para a venda inteira, com a mesma cautela da seção 4.
9. **Pagamento que soma menos que o total da venda** (forma nula, que a função do banco descarta, lista vazia, valor 0 ou
   0,01): a venda entra inteira no Total de Vendas e a diferença não aparece em linha nenhuma, em tela nenhuma. É antigo e
   é do valor, não da forma. O app nunca grava assim; pela API entra. Fecha com a conta dos pagamentos contra o total no
   banco, que é parte do TD052.
10. **Venda com data no futuro** (o banco aceita 2099): conta no Fechar Caixa e no Saldo do dia de toda sessão, porque
    `vendasDaSessao` (`src/features/caixa/regras/sessao.js`, linha 36) só olha o começo. A conta da gaveta já ignora
    (`dinheiroDasVendasDaSessao`). Cancelar a venda resolve. A data do servidor também é parte do TD052.
11. **Comanda estragada pela API**, por quem grava comanda (o garçom também): com a quantidade "NaN" num item, a conta
    inteira do computador vira R$ 0,00 (`src/features/pdv/hooks/useCheckout.js`, linha 114: a soma dá NaN, e `round2`
    troca por zero). Com o id do item em texto, o banco recusa a venda (22P02, `product_id` é número) e a comanda não
    fecha enquanto o item estiver nela. O arquivo é de outra sessão.
12. **`products.price` aceita NaN da gestão, pela API**, e dele sai um pedido do delivery com total NaN. Depois da
    20270411, a venda desse pedido é recusada em vez de estragar a soma. O app não grava preço assim (o JSON troca NaN por
    nulo, e a coluna não aceita nulo). As regras de `products` são da rodada 290.
13. **`lancamentos.valor` e `pending.total` aceitam NaN do caixa, pela API.** Não estragam soma: o Financeiro conta zero
    para o que não é número, e a comanda soma pelos itens.

## 10. Ordem segura de publicação
1. **A consulta abaixo**, no SQL Editor. Só lê.
2. **O app** (o deploy da `main`). Não depende da migration.
3. **A migration** `20270411_venda_sem_valor_invalido.sql`, no SQL Editor. Idempotente. Pede um bloqueio curto em
   `venda_itens` e `venda_pagamentos`, e desiste em 5 segundos se houver consulta longa aberta: é só rodar de novo.

Entre o 2 e o 3 nada muda para ninguém. Na ordem inversa, o único caso recusado seria receber, no app antigo, uma
comanda que alguém estragou pela API com quantidade "NaN". Voltar atrás é voltar o commit e tirar as três travas
(`ALTER TABLE ... DROP CONSTRAINT`).

### A consulta de antes da 20270411

```sql
SELECT 'venda_itens.preco' AS coluna, count(*) AS linhas, string_agg(DISTINCT left(venda_id, 40), ', ') AS vendas
  FROM public.venda_itens WHERE preco = 'NaN'
UNION ALL
SELECT 'venda_itens.qtd', count(*), string_agg(DISTINCT left(venda_id, 40), ', ')
  FROM public.venda_itens WHERE NOT (qtd < 1e309)
UNION ALL
SELECT 'venda_pagamentos.valor', count(*), string_agg(DISTINCT left(venda_id, 40), ', ')
  FROM public.venda_pagamentos WHERE valor = 'NaN'
UNION ALL
SELECT 'vendas', count(*), string_agg(left(id, 40), ', ')
  FROM public.vendas WHERE 'NaN'::numeric IN (subtotal, valor_taxa, valor_ajuste, total)
 ORDER BY coluna
```

Como ler:
- **As quatro linhas com 0:** é o esperado. Aplicar a migration e pronto.
- **Alguma com mais de 0:** a migration aplica do mesmo jeito, e a coluna `vendas` diz quais são. Cancelar essas vendas no
  sistema tira a sujeira dos relatórios (provado no cenário 173). Enquanto a linha existir, apagar do cadastro o produto
  de um item assim é recusado pelo banco, porque ele reescreve a linha: aí é preciso corrigir o valor dela.

## 11. Resultado
Da primeira entrega: 17 de 17 critérios em sim, 201 testes novos (a maior parte é a mesma prova repetida para cada uma
das 13 formas), 11505 testes na suíte. A soma de 15 mil vendas normais leva de 6 a 13 ms, contra 3 a 11 ms antes, com
resultado idêntico. Do ajuste: seção 12.

## 12. Ajuste da revisão
A revisão de segurança mostrou que sobraram outros jeitos de uma venda falsa, gravada pela API por quem tem login de
caixa, atrapalhar o restaurante inteiro. O dono pediu para impedir.

### O que mudou
1. **A venda que impedia fechar o caixa.** `src/app/CoordenacaoDaCarga.jsx` juntava itens e pagamentos por venda em dois
   objetos comuns. Com uma venda de id `constructor`, `__proto__` ou `toString`, a leitura das vendas falhava em toda
   abertura, para todos, sem Fechar Caixa, Retirar / Colocar Dinheiro, Saldo do dia nem as taxas. Cancelar a venda não
   resolvia, e com data em 2099 não vencia nunca. São agora dois objetos sem protótipo, e só isso mudou no arquivo.
2. **A comanda que derrubava o celular do garçom**, achada na busca que o item 1 pediu. O id da comanda também é texto
   livre, e o garçom grava comanda. `contasDasComandas` (`src/features/contaPedida/regras/contaPedida.js`) procurava o
   pedido de conta num objeto comum: a comanda de id `constructor` aparecia como "Pediu a conta" no caixa, e abrir a folha
   dela no celular derrubava a tela inteira (`RangeError: Invalid time value`). Corrigido ali e em `useContasPedidas.js`.
3. **O valor "NaN"** (migration 20270411). Em numeric, o Postgres trata NaN como maior que qualquer número, e ele passava
   pelas travas `>= 0` e `> 0`. Três travas novas, em `venda_pagamentos.valor`, `venda_itens.preco` e `venda_itens.qtd`.
   Medido, coluna por coluna, com o login de caixa:

   | Coluna | NaN | Infinito | Número enorme | Trava nova |
   |---|---|---|---|---|
   | `venda_pagamentos.valor`, `venda_itens.preco` | **entrava** | não cabe (22003) | não cabe | recusa NaN |
   | `venda_itens.qtd` (sem tamanho na coluna) | **entrava** | **entrava** | **entrava**, até 131 mil algarismos | menor que 1e309, que recusa os três |
   | `vendas.subtotal`, `valor_taxa`, `valor_ajuste`, `total` | já recusado (GMD02) | não cabe | não cabe | nenhuma |

   - **O número enorme entrou na trava da quantidade** porque é pior que o NaN: 9e131071 vezes o preço passa do limite do
     Postgres, e o `relatorio_vendas` inteiro falha. Painel e Desempenho não abriam em nenhum período com a venda. O teto
     fica logo acima do maior número que o JavaScript escreve (1,8e308): nada que o app mande chega nele.
   - **`vendas` fica sem trava** porque a conta do total já recusa o caixa, e porque uma trava ali é conferida em todo
     UPDATE: impediria cancelar a venda antiga com valor inválido, que é o jeito de tirá-la dos relatórios.
   - **Venda paga nunca é recusada por isto.** Balcão, celular e fila sem internet gravam por um caminho só
     (`mapearVendaParaLinhas`), que passa todo valor por `round2`. A quantidade não passava: uma comanda com a quantidade
     "NaN", gravada pela API, chegava crua ao banco. Agora vale 1, como a quantidade ausente. O delivery grava pelo banco,
     com quantidade inteira e o preço do cardápio, e o caixa não muda o valor do pedido (exceção no resíduo 12).
4. **O aviso do Fechar Caixa** mandava ativar em Configurações também a forma que não existe lá. A frase de ativar fica
   só para a forma de fábrica ou criada pelo estabelecimento. Para as outras: "Fica fora da conferência do caixa. Essa
   forma não existe no cadastro: confira a venda em Relatórios, Vendas." Com as duas juntas, a frase diz qual é qual.
   É mais intuitivo porque manda a pessoa para onde existe algo a fazer.
5. **O rodapé de Vendas por dia** ganhou o teste que faltava. A tela não mudou.
6. **Os textos que prometiam demais**, aqui e em `docs/03_REGRAS_DE_NEGOCIO/RELATORIOS.md`.

### Os outros agrupamentos por texto do banco
Procurados todos os lugares que escrevem num objeto com chave vinda do banco. Depois, numa varredura de teste que não fica
no repositório, abertas as 14 telas do computador e a do celular com venda, item, comanda, pessoa, motivo, categoria e
registro chamados `constructor`, `__proto__` e `toString`, tocando nos botões e nos que apareciam em seguida: nenhuma tela
quebra. Os que ficam como estão, porque não quebram:

| Lugar | O que acontece |
|---|---|
| `src/features/relatorios/hooks/useRelatorios.js`, linha 242, e `desktop/apoio.jsx`, linha 36 | O motivo mais comum e o tipo da ação saem errados (resíduo 5) |
| `src/pages/mobile/hooks/useMobilePage.js`, linha 173, e `src/features/pdv/desktop/ComandaGrid.jsx`, linha 55 | Guardam por número da comanda e são lidos por número, ou pelo nome que a própria pessoa digita |
| `src/features/pdv/regras/estoqueDaVenda.js`, linhas 16 a 25 | A quantidade viraria texto, mas o banco recusa antes a venda com id de item em texto (resíduo 11) |
| `src/features/contaPedida/regras/contaPedida.js`, linha 165 | O item de identificação `constructor` não entra no "+1 item depois do pedido" |
| `src/features/comandas/regras/painelGarcom.js`, linhas 115 e 176, e `src/features/cozinha/regras/rodadas.js`, linhas 78 e 80 | O item não casa com nada, e aparece como item sem categoria ou como rodada nova |
| `src/features/pdv/hooks/useCheckout.js`, linha 95; carrinhos do computador e do celular; saldos, mínimos e escolhas | A chave tem sempre "||" no meio, ou é número, ou nasce neste aparelho |
| `src/features/jarvas/dados/jarvasEngine.js`, linhas 650 e 651, `src/features/fiscal/regras/nfceVenda.js`, linha 48 | Fora do território (resíduos 2 e 4). Em `supabase/functions`, nenhum quebra |

### Critérios do ajuste
18. Com uma venda de id `constructor`, `__proto__` ou `toString` ao lado de uma normal, as duas carregam com itens e
    pagamentos, e o Fechar Caixa abre com o total das duas. Prova: `src/app/CoordenacaoDaCarga.vendaComIdEstranho.test.jsx`,
    com o app inteiro e só o Supabase de mentira.
19. O mesmo com a venda cancelada, com data em 2099 e sem item nem pagamento. Prova: o mesmo arquivo.
20. A comanda com esses ids só aparece como conta pedida quando há pedido dela, a folha do celular abre e dá para pedir a
    conta. Prova: `contaPedida.test.js`, `MobilePage.contaPedida.test.jsx` e `PDVView.contaPedida.test.jsx`.
21. O caixa não grava NaN em nenhuma coluna de dinheiro ou quantidade da venda, nem quantidade infinita ou enorme, e nada
    da venda recusada fica no banco. Prova: cenário 173, itens 2 e 3; `vendaSemValorInvalidoSqlGuard.test.js`.
22. Sem a trava, a soma vira NaN e a quantidade enorme derruba o relatório (o defeito). Prova: cenário 173, item 1.
23. Venda paga nunca é recusada por isto: todo campo sai do app como número, e os extremos do que ele manda entram, assim
    como a venda do delivery e o reenvio da fila. Prova: `vendas.test.js`, "nenhum valor nem quantidade sai do app sem ser
    número"; cenário 173, itens 4 e 6.
24. Venda antiga com valor inválido não impede a migration, pode ser cancelada, e cancelada o relatório volta a somar
    certo. A consulta do dono conta as linhas inválidas, e só elas. Prova: cenário 173, itens 5 e 7 (a consulta é lida
    deste documento).
25. A migration aplica duas vezes, avisa o vigia, espera no máximo 5 segundos e só cria as três travas. Prova: fim do
    `rodar.sh` e o guarda.
26. O aviso do Fechar Caixa manda ativar só o que está no cadastro. Prova: `FechamentoModal.test.jsx`, "o que fazer com a
    forma que ficou fora da conferência".
27. O rodapé de Vendas por dia tem a largura do cabeçalho, com o total embaixo de Total, com e sem Outras formas. Prova:
    `RelatorioView.formaDePagamento.test.jsx` (trocar o 5 por 4, ou o 4 por 5, reprova).

### Arquivos do ajuste
`src/app/CoordenacaoDaCarga.jsx`, `src/features/contaPedida/{regras/contaPedida,hooks/useContasPedidas}.js`,
`src/features/caixa/regras/{vendas,conferenciaFechamento}.js`, `src/features/caixa/desktop/FechamentoModal.jsx`, o
comentário de `src/utils/pagamentos.js`, a migration `20270411_venda_sem_valor_invalido.sql`, `supabase/schema.sql`, o
cenário `173-venda-sem-valor-invalido.sql` com a linha dele no `rodar.sh`, os testes citados acima e o documento de
Relatórios.

### Resultado do ajuste
27 de 27 critérios em sim. 41 testes novos, 36 deles vistos falhando antes pelo motivo certo: `faltamVendas` preso em
verdadeiro com os três ids, "Invalid time value" na folha do celular, a comanda "constructor" na lista de quem pediu a
conta, a quantidade `'NaN'` e `null` saindo do app, a frase de ativar para a forma que não existe e a migration ausente.
Os outros cinco guardam o que já estava certo: os dois do rodapé foram provados trocando o número, dois conferem que a
frase de ativar continua para a forma do cadastro, e um vigia as próximas migrations.

`npm run lint` sem erro, `npm test` com 698 arquivos e 11546 testes, verde, `npm run build` limpo. Cenários de banco: 2844
conferências, 0 falhas, 49 delas do cenário 173, que sem a migration falha.
