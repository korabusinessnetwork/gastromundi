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
  várias vendas (`somarPorMetodo`), usadas por todas as telas que somam. Cada texto soma numa linha só dele. Nenhum
  valor some e o total bate com a venda.
- **A forma estranha aparece com um nome que dá para ler** (`rotuloMetodo`): numa linha só, sem caractere invisível,
  cortado em 40 letras. Sem nada para ler, "Forma sem nome". Quando se lê como uma forma que existe ("Dinheiro" com
  maiúscula, "dinheiro " com espaço, "dinheiro" com um caractere invisível), vira "dinheiro (forma não cadastrada)".
- **Vendas por dia ganha a coluna "Outras formas"**, na tela, no PDF e na planilha, só quando algum dia tem valor
  fora de Dinheiro, Crédito, Débito e Pix. Antes, esse valor entrava no total do dia e em coluna nenhuma.
- **Sem migration.** O motivo está na seção 4. O TD073 se fecha só no app.

Por que é intuitivo: nada novo para aprender. A linha estranha aparece onde as outras aparecem, com nome e valor, e
no Fechar Caixa entra no aviso que já existia ("R$ 20,00 em métodos não configurados"). Quem só usa as quatro formas
de fábrica vê exatamente as mesmas telas de antes.

## 2. Fora de escopo
- Recusar no banco a venda com forma fora do cadastro (seção 4).
- O fiado e o voucher, que têm conferência própria.
- `src/features/jarvas`, `supabase/functions`, `src/features/fiscal`, `src/features/delivery` e a abertura do app:
  o que foi achado lá está nos resíduos (seção 9), com o arquivo e a linha.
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
  - **Valor em texto soma como número**, e o que não é número conta zero. O banco aceita `NaN` no valor do pagamento
    (medido), e ele chega ao app como o texto "NaN".
  - **O indicador Método Mais Usado usa o nome que o estabelecimento deu à forma.** Mostrava o nome tirado do código
    interno, diferente da lista logo abaixo.

## 4. O banco não muda, e por quê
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

Como nada muda no banco, tudo o que o app gera continua passando: as formas de fábrica, `cartao` do delivery antigo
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
| `src/features/jarvas/regras/respostasProntas.js` | `Map`, com o nome de `rotuloMetodo` |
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

## 7. Critérios de aceite
As formas estranhas são `constructor`, `__proto__`, `toString`, `hasOwnProperty`, texto vazio, só espaços, só
caractere invisível, 200 mil letras, número, emoji, "Dinheiro", "dinheiro " e "dinheiro" com caractere invisível.

1. Cada uma soma numa linha só dela, e a soma das linhas é o total da venda. Prova: `pagamentos.test.js`, "a parte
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
  total do dia é o mesmo; agora as colunas somam até ele.
- **Forma apagada do cadastro** (`custom_...`): continua com o nome tirado do código dela, como antes.

## 9. Resíduos
Achados na busca e não mexidos, por estarem fora do território ou serem defeito antigo vizinho:

1. **Mais grave que o TD073: uma venda com o *id* `constructor` impede a leitura de todas as vendas.**
   `src/app/CoordenacaoDaCarga.jsx`, linhas 188 a 202, agrupa itens e pagamentos por `venda_id` num objeto comum.
   `registrar_venda_completa` aceita qualquer id, então o mesmo login de caixa consegue. A leitura inteira falha, e o
   app abre com o aviso de que as vendas não carregaram, para todos do estabelecimento, enquanto a venda estiver nos
   90 dias. Reproduzido com as mesmas linhas no Node ("push is not a function"). Não foi mexido porque é a abertura
   do app (lição da rodada 235). O conserto é o mesmo daqui: dois objetos sem protótipo.
2. **NFC-e com a forma `constructor` sai sem o tipo do pagamento.** `src/features/fiscal/regras/nfceVenda.js`, linha
   48, `TPAG_POR_METODO[chave] ?? "99"`. Só acontece se a forma estiver entre os meios ativos.
3. **Na resposta livre do Jarvas, "Dinheiro" soma com "dinheiro".** `supabase/functions/_shared/limiteJarvas.ts`,
   linhas 188 e 215: junta pelo nome, e o nome lá não diz "(forma não cadastrada)". Também corta em 60 letras, e a
   tela em 40.
4. **Queda de vendas do Jarvas por nome de produto.** `src/features/jarvas/dados/jarvasEngine.js`, linhas 642 a 651:
   um item chamado `__proto__` grava `rec` e `ant` no protótipo de todos os objetos.
5. **O mesmo padrão com outros textos, sem quebrar a tela:** o motivo mais comum em Relatórios, Cancelamentos
   (`useRelatorios.js`, `motivos`), e o tipo da ação no histórico (`apoio.jsx`, `tipoLog`).
6. **Forma com texto vazio não aparece** no detalhe de Comandas Fechadas (`ModalComandasFechadas.jsx`, linha 61) nem no
   comprovante impresso (`layoutComanda.js`, linha 612). O total dos dois está certo.
7. **Imitação que ainda passa pelo nome:** `custom_dinheiro_1`, sem cadastro, aparece como "Dinheiro", porque é assim
   que toda forma apagada ganha nome, e um teste do Jarvas exige o mesmo nome dos dois lados. Letra de outro alfabeto
   igual à nossa também. Nos dois casos o valor fica em linha separada e fora do dinheiro da gaveta.
8. **Os textos da venda não têm limite de tamanho no banco** (nome do item, comanda, mesa), nem o número de pagamentos
   por venda. É a trava que valeria a pena estudar, para a venda inteira, com a mesma cautela da seção 4.

## 10. Ordem segura de publicação
Só o app. Não há migration, nada a rodar antes nem depois, e a versão antiga convive com a nova. Voltar atrás é
voltar o commit.

## 11. Resultado
17 de 17 critérios em sim. 201 testes novos (a maior parte é a mesma prova repetida para cada uma das 13 formas).
`npm run lint` sem erro, `npm test` com 696 arquivos e 11505 testes, verde, `npm run build` limpo. Sem migration, então
os cenários de banco não rodaram. A soma de 15 mil vendas normais leva de 6 a 13 ms, contra 3 a 11 ms antes, com
resultado idêntico.
