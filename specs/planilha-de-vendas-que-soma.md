# Relatórios: a planilha de vendas soma igual à tela, e o Painel aponta para onde a venda cancelada aparece

## 1. Escopo
Rodada 294. Quatro defeitos confirmados pelo QA de 24/12/2026 no espelho local de produção (main
27e7b794), em Relatórios e no Painel. Cada causa foi conferida no código antes de mudar.

- **g12 (média), o Detalhado sem a taxa e sem o total da venda.** A planilha Detalhada de vendas trazia só
  os produtos de cada venda (`useRelatorios.js:291-303`). A taxa (de entrega no delivery, de serviço no
  salão) e o desconto ou acréscimo ficam fora de `v.items`, e no QA a soma deu R$ 134 contra R$ 144 de
  Total Arrecadado (as duas taxas de entrega de R$ 5). Agora cada venda traz, depois dos produtos, a linha
  "Taxa de entrega" ou "Taxa de serviço" e a linha "Desconto" ou "Acréscimo" quando houver, e a coluna
  "Total da venda (R$)"; a planilha termina com o mesmo rodapé de total do Resumido. O PDF Detalhado
  acompanha: as mesmas linhas, a mesma coluna e o rodapé.
- **g13 (média), valor em R$ como texto.** `Number(...).toFixed(2)` devolve texto ("27.00"), e
  `aoa_to_sheet` gravava a célula como texto: a SOMA da coluna dava zero no Excel, e o ponto decimal nem
  convertia no Excel em português (`useRelatorios.js:266-271, :285, :297-298, :365-366` e
  `exportReport.js:91-92`). Agora o valor em R$ vai como número, arredondado em centavos, com formato de
  moeda (`"R$" #,##0.00`), em toda planilha que passa pelo mesmo caminho: Resumido, Detalhado, Por dia,
  Cancelamentos, Fechamentos, Delivery e Gestão. A porcentagem vai como número com uma casa. O PDF
  continua com o texto de duas casas.
- **g20 (baixa), o Resumido sem a linha de total.** O rodapé "Total: R$ 144,00 · 5 venda(s)" ia só para o
  PDF (`useRelatorios.js:287-289`). Agora a planilha Resumida termina com a linha de total, com o total
  como número; o Detalhado e o Por dia também.
- **g14 (média), o Painel mandava ver a venda cancelada numa aba que não a mostra.** O aviso juntava item
  cancelado e venda cancelada no mesmo título e, sem quem cancelou item, caía em "Veja os detalhes em
  Relatório, Cancelamentos." (`PrecisaAtencao.jsx:22-27`, `painel.js:198-208`), aba que por regra não lista
  a venda cancelada inteira (`RELATORIOS.md:58`). Agora são dois avisos: o do item continua apontando para
  Cancelamentos; o da venda cancelada diz quem cancelou (o nome que a venda guarda) e aponta para
  "Relatório, Histórico de ações", onde o cancelamento aparece com quem autorizou. A regra da aba
  Cancelamentos não muda.

## 2. Fora de escopo
- A tela Detalhada do Relatório: continua mostrando só os produtos de cada venda e o total no cartão (ver
  resíduos). Só a planilha e o PDF mudam.
- A regra de a venda cancelada inteira ficar fora de todos os relatórios (TD035): continua.
- Ler `vendas.cancelamento_autorizado_por` no app: a carga (`src/app/CoordenacaoDaCarga.jsx`) e as colunas
  de `src/features/caixa/dados/vendas.js` são de outras rodadas em paralelo. Por isso o Painel aponta para
  o Histórico de ações em vez de mostrar quem autorizou ali mesmo.
- Linha de total nas planilhas de Cancelamentos, Fechamentos, Delivery e Gestão (ver resíduos).
- Banco: esta rodada não tem migration nem cenário de banco.
- Backlog, notas de atualização e histórico do loop: ficam com a integração.

## 3. Origem e decisões que este item honra
- QA de 24/12/2026, frente relatórios (`/tmp/claude-0/s/870365890291/scratchpad/qa/frentes/relatorios.md`),
  com as planilhas baixadas e a soma recalculada no LibreOffice pelo verificador.
- Regra de `RELATORIOS.md`: os totais de relatório reconciliam com a fonte.
- CLAUDE.md: intuitividade (o aviso leva aonde a coisa está), sem travessão nem emoji no texto de tela e da
  planilha, TDD com o teste visto falhando pelo motivo certo, regra pura com teste em `regras/`,
  organização por domínio, multi-estabelecimento (nada de marca no arquivo; o cabeçalho segue o tenant).
- Decisões tomadas aqui:
  - **O valor tipado vai na linha, e cada arquivo o escreve do seu jeito.** `emReais(valor)` e
    `emPercentual(valor)` (`regras/celulasExportadas.js`) marcam a célula; `exportToXLSX` a grava como
    número com formato (`celulaDaPlanilha`), e `exportToPDF` como o texto de sempre (`textoDaCelula`,
    "27.00", "45.5"). Escolhido em vez de deduzir pelo cabeçalho "(R$)" porque a diferença de caixa
    precisa do "+" na sobra, e a marca diz isso explicitamente (`emReais(dif, { comSinal: true })`, com o
    formato `+"R$" #,##0.00;-"R$" #,##0.00;"R$" 0.00` na planilha).
  - **Formato de moeda `"R$" #,##0.00`.** O Excel escreve o separador do idioma de quem abre ("R$ 1.234,56"
    no Excel em português). O valor é arredondado em centavos antes, sem o "-0".
  - **Largura das colunas.** O número com formato não transborda para a célula do lado como o texto, e o
    Excel mostraria "####" na coluna estreita. A planilha sai com a largura de cada coluna pelo texto mais
    longo dela (entre 8 e 50 caracteres), sem contar a linha da empresa e do período.
  - **A célula deixada em branco fica vazia de verdade** (antes ia como texto vazio), para a coluna do total
    da venda ter valor só onde tem.
  - **Linha de total como número, não como o texto do PDF.** `exportToXLSX` aceita `opts.linhaDeTotal`, a
    última linha da planilha: "Total de N venda(s)" na primeira coluna e o total na coluna do valor. No
    Detalhado, o total vai nas duas colunas que somam (Subtotal e Total da venda). No Por dia, os totais de
    cada forma de pagamento, o total e o ticket médio geral.
  - **Linhas do Detalhado** (`regras/vendasDetalhadas.js`, `linhasDoDetalhado`): os produtos; a taxa, com o
    nome pela origem da venda, como o comprovante já faz (a venda do delivery guarda a taxa de entrega no
    mesmo campo da taxa de serviço); o ajuste, "Desconto" negativo ou "Acréscimo"; o total da venda só na
    primeira linha de cada venda, para a coluna somar cada venda uma vez.
  - **Item cancelado antes de fechar a conta** continua na venda (`venda_itens.cancelado`) e não foi
    cobrado: aparece como "Nome (cancelado)", com a quantidade e o preço, e subtotal zero.
  - **Diferença que sobrar** entre as linhas e o total da venda (quantidade fracionada que arredonda
    diferente por linha, o centavo de folga que o banco aceita desde a 20270213, venda antiga) aparece numa
    linha "Diferença para o total da venda". Assim a coluna Subtotal soma sempre o total, e nada fica
    escondido.
  - **Venda sem itens guardados** (venda antiga): "Sem itens registrados", como a tela diz, e a diferença
    leva o total.
  - **Painel, dois avisos.** Item cancelado e venda cancelada inteira aparecem em lugares diferentes do
    Relatório, então cada um tem o seu aviso, com o seu caminho. O da venda: "2 por Gil Gerente. Veja quem
    autorizou em Relatório, Histórico de ações." ou, sem o nome, "Veja quem cancelou e quem autorizou em
    Relatório, Histórico de ações." O Histórico de ações mostra a ação "Venda" com quem cancelou na coluna
    Operador e "autorizado por" na descrição (`CaixaProvider`, ação `venda:cancelar`).
  - **Painel, o dia do cancelamento.** `cancelamentosDoDia` lia `v.cancelada_em`, chave que a venda do app
    não tem (ela traz `canceladaEm`, de `montarVendaLegada`), e caía no dia da venda. Corrigido no mesmo
    trecho, para o aviso contar o que o Histórico de ações mostra no dia: a venda de ontem cancelada hoje
    entra. A venda sem a hora gravada continua pelo dia da venda.
  - **Manual** (`src/features/manuais/conteudo/relatorios.js`): o quadro "Precisa da sua atenção" separa
    item e venda cancelada com o caminho de cada um; a seção Exportar diz que o valor sai como número, que a
    planilha de vendas termina com o total e o que o Detalhado traz.

## 4. Arquivos afetados
- `src/features/relatorios/regras/celulasExportadas.js` (novo): `centavos`, `emReais`, `emPercentual`,
  `textoDaCelula`, `celulaDaPlanilha` e os formatos.
- `src/features/relatorios/regras/vendasDetalhadas.js` (novo): `COLUNAS_DO_DETALHADO` e
  `linhasDoDetalhado`.
- `src/features/relatorios/regras/exportReport.js`: o PDF escreve pelo `textoDaCelula`; a planilha grava
  pelo `celulaDaPlanilha`, aceita `opts.linhaDeTotal` e sai com a largura das colunas.
- `src/features/relatorios/hooks/useRelatorios.js`: todos os valores em R$ e em % pelos marcadores; a linha
  de total do Resumido, do Detalhado e do Por dia; o Detalhado pela regra nova e com o rodapé no PDF.
- `src/features/dashboard/regras/painel.js`: `pessoasVendas` e o dia do cancelamento em
  `cancelamentosDoDia`.
- `src/features/dashboard/desktop/PrecisaAtencao.jsx`: o aviso da venda cancelada separado do aviso do
  item, apontando para o Histórico de ações.
- `src/features/manuais/conteudo/relatorios.js` e `docs/03_REGRAS_DE_NEGOCIO/RELATORIOS.md` (nova seção
  "Exportação das vendas" e a linha do Painel na seção Cancelamentos).
- Testes novos: `src/features/relatorios/desktop/PlanilhaDeVendas.test.jsx` (13),
  `src/features/relatorios/regras/exportReport.planilha.test.js` (4),
  `src/features/relatorios/regras/celulasExportadas.test.js` (8),
  `src/features/relatorios/regras/vendasDetalhadas.test.js` (7),
  `src/features/dashboard/desktop/PrecisaAtencao.test.jsx` (5) e 2 casos em
  `src/features/dashboard/regras/painel.test.js`. Ajustados: o caso de `cancelamentosDoDia` em
  `painel.test.js` (a chave nova) e os dois da planilha e do PDF de Fechamentos em `RelatorioView.test.jsx`
  (o valor agora é `emReais`, e o PDF continua "50.00").

## 5. Critérios de aceite
As planilhas dos testes de `PlanilhaDeVendas.test.jsx` e `exportReport.planilha.test.js` são geradas pela
biblioteca xlsx do projeto e abertas de novo pelos bytes do arquivo; só a gravação em disco é dublê. A
massa reproduz o QA (as duas vendas do delivery com R$ 5 de taxa) e soma três vendas do salão: uma simples,
uma com taxa de serviço e desconto, uma com acréscimo e um item cancelado. Total Arrecadado: R$ 144,70.

1. No Resumido, o total de cada venda é número com formato de moeda, e a soma da coluna é o Total
   Arrecadado lido da tela. Prova: "o total de cada venda vai como número com formato de moeda, e a SOMA
   da coluna é o Total Arrecadado da tela" (visto falhando: célula 's', texto).
2. O Resumido termina com a linha de total, com o total como número; o PDF continua com o rodapé "Total:
   R$ 144,70 · 5 venda(s)" e o valor em texto ("35.70"). Prova: "termina com a linha de total, como o
   PDF, e o total é número" (visto falhando: a última linha era uma venda).
3. No Detalhado, a soma da coluna Subtotal e a da coluna Total da venda são o Total Arrecadado da tela.
   Prova: "a soma da planilha bate com o Total Arrecadado da tela, com as taxas e os ajustes de cada
   venda" (visto falhando: sem a coluna do total da venda).
4. O Detalhado traz a taxa de entrega das vendas do delivery, a taxa de serviço, o desconto negativo, o
   acréscimo e o item cancelado com subtotal zero. Prova: "traz a linha da taxa de entrega, da taxa de
   serviço, do desconto e do acréscimo de cada venda" (visto falhando: sem as linhas) e os testes de
   `vendasDetalhadas.test.js`.
5. O total da venda aparece uma vez por venda, na primeira linha dela, como número. Prova: "o total da
   venda aparece uma vez por venda, na primeira linha dela, como número" e "a venda do delivery traz a
   linha da taxa de entrega, e o total da venda só na primeira linha".
6. Preço, subtotal e total do Detalhado são números com formato de moeda, e a quantidade é número. Prova:
   "preço, subtotal e total são números com formato de moeda, e a quantidade é número" (visto falhando:
   's').
7. O Detalhado termina com o mesmo rodapé de total do Resumido. Prova: "termina com o mesmo rodapé de total
   do Resumido" (visto falhando).
8. O PDF Detalhado acompanha: a coluna "Total da venda (R$)", as linhas da taxa ("5.00") e do desconto
   ("-5.00") e o rodapé. Prova: "o PDF Detalhado acompanha: as mesmas linhas, a coluna do total da venda e
   o rodapé" (visto falhando).
9. O Por dia grava cada forma de pagamento, o total e o ticket como número com formato de moeda, a
   quantidade de comandas como número, e termina com a linha de total. Prova: "os valores do dia são números
   com formato de moeda, e a planilha termina com o total" (visto falhando).
10. A planilha de Cancelamentos grava preço e valor como número com formato de moeda. Prova: "Cancelamentos:
    preço e valor do item cancelado são números com formato de moeda" (visto falhando).
11. A planilha de Fechamentos grava os valores como número, e a diferença guarda o "+" da sobra no formato;
    o PDF continua com "50.00". Prova: "Fechamentos: os valores são números, e a diferença guarda o sinal no
    formato" (visto falhando) e os dois casos de Fechamentos em `RelatorioView.test.jsx`.
12. As planilhas do Delivery e da Gestão gravam os valores em R$ e a participação como número, e a soma da
    Gestão é o faturamento. Prova: "Delivery: faturamento e ticket em R$ e a participação são números" e
    "Gestão: total e ticket de cada operador em R$ são números, e a soma é o faturamento" (os dois vistos
    falhando com o gancho de antes).
13. O valor em reais é arredondado em centavos, sem "-0"; o PDF escreve o texto de antes ("27.00",
    "+20.00", "45.5"); a planilha recebe número com formato, e a célula em branco fica vazia. Prova:
    `celulasExportadas.test.js` (8 testes).
14. A planilha gerada tem o número com formato, termina com a linha de total quando pedida (e só então), e
    sai com a largura das colunas para o valor formatado. Prova: `exportReport.planilha.test.js` (4 testes;
    3 vistos falhando com o `exportReport.js` de antes, o de sem linha de total já passava e fica de guarda).
15. A quantidade fracionada que arredonda diferente e a venda sem itens não quebram a soma: a diferença
    aparece numa linha à vista. Prova: "a quantidade fracionada que arredonda diferente fica numa linha à
    vista..." e "a venda sem itens guardados diz isso, como a tela, e não perde o total".
16. Com venda cancelada no dia, o aviso do Painel aponta para "Relatório, Histórico de ações" e não para
    Cancelamentos, e diz quem cancelou quando a venda guarda o nome; o item cancelado tem aviso próprio que
    continua apontando para Cancelamentos. Prova: `PrecisaAtencao.test.jsx` (5 testes; 4 vistos falhando, o
    de só item cancelado já passava e fica de guarda).
17. O Painel junta quem cancelou cada venda à parte de quem cancelou item, e conta a venda pelo dia do
    cancelamento. Prova: "junta quem cancelou cada venda inteira, à parte de quem cancelou item" e "conta a
    venda pelo dia do cancelamento..." em `painel.test.js` (vistos falhando: sem `pessoasVendas`; a venda
    de ontem cancelada hoje ficava de fora e a de hoje cancelada amanhã entrava).
18. O manual cita só nomes que existem na tela. Prova: `conteudoParte2.test.js`, verde.
19. `npm run lint` sem erro; `npm test` verde; `npm run build` limpo. Sem migration.

## 6. Edge cases
- **Filtro de origem, de forma de pagamento ou busca por comanda**: as planilhas usam as mesmas vendas
  filtradas da tela, e o total é o Total Arrecadado com os mesmos filtros.
- **Desconto maior que a conta** (total zerado pelo `greatest(0, ...)` do banco): a linha da diferença
  leva o que falta para o total zero.
- **Taxa de serviço e desconto na mesma venda**: duas linhas, nessa ordem, como no comprovante.
- **Venda do delivery com taxa zero**: sem linha de taxa.
- **Período vazio**: a planilha sai com o cabeçalho e a linha "Total de 0 venda(s)" com R$ 0,00.
- **Excel em inglês**: o mesmo formato mostra "R$ 1,234.56"; o valor é o mesmo número.
- **Diferença de caixa zero**: o formato mostra "R$ 0,00", sem sinal; o PDF, "0.00".
- **Venda cancelada inteira sem o nome de quem cancelou** (cancelada por outro caminho, ou antes do campo):
  o aviso diz "Veja quem cancelou e quem autorizou em Relatório, Histórico de ações.".
- **Venda cancelada por duas pessoas diferentes no dia**: "1 por Ana, 1 por Gil", até três nomes, como o
  aviso do item.
- **Venda vendida ontem e cancelada hoje**: entra no aviso de hoje, como no Histórico de ações de hoje.
- **Venda cancelada sem a hora do cancelamento** (antiga): conta pelo dia da venda, como antes.
- **Caixa com a permissão de Relatórios** que vê o Painel: o aviso não aponta para o Histórico de ações,
  que é só da gerência; diz quem cancelou e "Para saber quem autorizou, fale com o gerente." (ajuste da
  integração).
- **Aba aberta antes do deploy**: continua exportando do jeito antigo até recarregar.

## 7. Ordem segura de publicação
Sem migration e sem mudança no banco: é só o deploy do app. Nada depende da ordem com as outras rodadas.
Na integração, os arquivos desta rodada não se cruzam com os territórios das rodadas 290, 291, 292, 293,
295 e 296; `docs/03_REGRAS_DE_NEGOCIO/RELATORIOS.md` muda só no trecho desta rodada (a linha do Painel em
Cancelamentos e a seção nova "Exportação das vendas").

## Resultado do build (2026-12-24)
19 de 19 critérios em sim. Vistos falhando antes da correção, pelo motivo certo: os 13 testes de
`PlanilhaDeVendas.test.jsx` (célula de texto 's' em vez de número, coluna "Total da venda (R$)"
inexistente, soma sem as taxas, última linha sem o total; os dois do Delivery e da Gestão conferidos com o
gancho de antes); 3 dos 4 de `exportReport.planilha.test.js` com o `exportReport.js` de antes; 4 dos 5 de
`PrecisaAtencao.test.jsx` (o aviso juntava item e venda e apontava para Cancelamentos); os 3 de
`cancelamentosDoDia` (sem `pessoasVendas`; a venda contada pelo dia da venda). Os módulos novos
(`celulasExportadas` e `vendasDetalhadas`) nasceram com os testes antes. Testes novos: 39. `npm run lint`
sem erro; `npm test` 700 arquivos e 11343 testes, verde; `npm run build` limpo. Sem migration.
Com a máquina carregada pelas rodadas em paralelo (carga perto de 30), três guardas que leem todos os
arquivos de `src/` (`manuaisRotulosGuard`, `conteudoParte1` e `telasSemUseApp`) passaram dos 5 segundos
padrão numa das rodadas da suíte; sozinhos passam, e a suíte inteira com `--testTimeout=60000` fechou
verde. Nenhum teste falhou por conteúdo.

## Ajuste da integração (2026-12-24)
Dois pontos menores da revisão, corrigidos na branch de integração, cada um com o teste visto falhando antes:
- **O caixa com a permissão de Relatórios** era mandado ao Histórico de ações, que para ele mostra "Acesso
  restrito a administradores e gerentes". Agora o Painel recebe `veHistorico` (gerência, como a própria aba
  decide) e, sem ele, o aviso diz quem cancelou e "Para saber quem autorizou, fale com o gerente."
  (`PrecisaAtencao.test.jsx`, "quem não abre o Histórico de ações...").
- **A quantidade do item cancelado** ia para a coluna Qtd do Detalhado, e quem somava a coluna contava o
  item como vendido. Agora a célula fica em branco; o nome continua com "(cancelado)" e o preço unitário
  fica (`vendasDetalhadas.test.js`, "o acréscimo entra positivo...").

## Resíduos (registrados, fora deste item)
- **A tela Detalhada não mostra a taxa nem o ajuste**: o cartão de cada venda mostra o total e só os
  produtos, e quem confere de cabeça vê os produtos somando menos que o total. Também mostra o item
  cancelado antes de fechar a conta como item comum, com subtotal, e o "Itens" do Resumido e do cartão conta
  esse item. A planilha e o PDF já trazem tudo certo; a tela fica para uma rodada própria.
- **Quem autorizou a venda cancelada não aparece no Painel**: o banco guarda em
  `vendas.cancelamento_autorizado_por` desde a 20270209, mas a carga do app (`src/app/CoordenacaoDaCarga.jsx`)
  e `COLUNAS_VENDA` (`src/features/caixa/dados/vendas.js`) não leem a coluna; os dois são de outras rodadas.
  Lida a coluna, o aviso pode dizer o nome ali mesmo, como já diz quem cancelou.
- **Linha de total nas outras planilhas**: Cancelamentos, Delivery e Gestão têm rodapé de total no PDF e
  ainda terminam sem a linha na planilha (os valores já são números, e a SOMA funciona). Fechamentos não tem
  rodapé nem no PDF.
- ~~**O Por dia tem colunas só para dinheiro, crédito, débito e Pix**~~: resolvido pela main antes da
  integração de 24/12/2026. A planilha Por dia ganhou a coluna "Outras formas (R$)" quando há fiado ou
  método do estabelecimento no período, e a linha de total soma essa coluna também (integração das rodadas
  291 a 297, `RelatorioView.formaDePagamento.test.jsx`).
- **O Painel não conta a comanda cancelada inteira** (registrado na rodada 215).
