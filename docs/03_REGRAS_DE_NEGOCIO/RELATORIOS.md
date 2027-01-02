# Regras de Negócio — Relatórios

## Objetivo
Transformar os eventos da operação em visão de negócio: vendas, produtos, margem, caixa e desempenho — para que o dono decida com dado confiável e na hora certa.

## Contexto
Relatórios consolidam os eventos de todos os módulos (decisão 009): vendas, pagamentos, estoque e financeiro. É a camada de leitura/análise — não altera dados, apenas agrega. Alimenta também o Jarvas com séries históricas.

## Regras Gerais
- Relatórios são **somente leitura**; refletem os dados-fonte (não recalculam regra de negócio à parte).
- Conjuntos principais: **Vendas** (por período, forma de pagamento, canal), **Produtos** (mais/menos vendidos, curva ABC), **Margem** (receita − custo), **Caixa** (aberturas/divergências), **Financeiro** (fluxo, contas).
- Toda métrica respeita o **período** selecionado e o **fuso** do estabelecimento.
- Indicadores monetários usam algarismos tabulares (ver `02_DESIGN_SYSTEM/TIPOGRAFIA.md`).
- Multi-tenant: cada estabelecimento vê apenas seus próprios dados (decisão 002).
- O aviso do Painel sobre os produtos com custo acima do limite é só da gerência, como o custo dos pratos, também no banco
  (rodada 346, `specs/ficha-tecnica-na-cozinha.md`).
- **O comprovante reimpresso na aba Vendas é o da hora** (decisão 072, rodada 345, `specs/comprovante-reimpresso-igual.md`):
  os itens de mesmo nome, preço e escolha saem numa linha só, com a soma, pela mesma regra do caixa; o desconto sai com o nome
  dele; e a data é a da venda. A tela continua mostrando cada lançamento. A venda do delivery sai linha por linha, porque ela não
  guarda o complemento sem produto ligado nem a observação, e duas linhas que parecem iguais podem não ser. Ainda faltam no
  reimpresso a observação do item e o troco, que a venda gravada não guarda (TD119), e, pelo Kora Printer, a data da venda (TD120).
- A forma de pagamento é o texto que está na venda, e o banco aceita qualquer um. Cada texto diferente é uma linha
  separada, mesmo parecido com outro, e todo pagamento que diz a forma aparece em alguma linha: sem nome legível vira
  "Forma sem nome", e o que se lê como uma forma que existe sem ser ela ganha "(forma não cadastrada)". Em Vendas por
  dia, o que não é Dinheiro, Crédito, Débito nem Pix soma na coluna "Outras formas", que só aparece quando há valor
  (rodada 291, TD073, `specs/forma-de-pagamento-estranha.md`).
  - **Exceção:** o texto com a cara de uma forma criada pelo estabelecimento, como `custom_dinheiro_1`, sem cadastro,
    aparece só como "Dinheiro", porque é assim que toda forma apagada ganha nome. Continua em linha separada da
    verdadeira nas telas. A resposta pronta do Jarvas junta as duas, porque soma pelo nome.
- As linhas por forma somam os **pagamentos**, e não o total das vendas. A venda cujos pagamentos somam menos que o
  total dela (sem pagamento, sem a forma, com valor zero ou de um centavo) entra inteira no Total de Vendas, e a
  diferença não aparece em nenhuma linha. O app não grava venda assim; pela API ela entra (TD052).
- Valor de pagamento, preço e quantidade de item são sempre números: o banco recusa NaN, e a quantidade também
  infinita ou acima do que um número do app alcança (migration 20270411). Numa linha gravada antes da migration, o
  **valor de pagamento** inválido conta zero nas somas por forma feitas no app, mas estraga as que o banco faz (Painel e
  Desempenho) até a venda ser cancelada. O **preço ou a quantidade** inválidos estragam também as somas por item do app:
  um item cancelado assim zera o valor cancelado inteiro, e não só o dele, no Saldo do dia até a
  venda ser cancelada, e em Cancelamentos (do período) até a linha ser corrigida no banco. O item cancelado de uma comanda aberta, que aceita qualquer texto pela API, faz o mesmo.
- O id da venda nova tem de 1 a 64 letras, algarismos, hífen ou sublinhado, que é o que o app e o delivery geram
  (migration 20270411). Ele vai no endereço da leitura das vendas, e fora disso atrapalhava o caixa de todos.

## Validações
- Totais de relatório reconciliam com os módulos-fonte (ex.: total de vendas = soma das `venda.finalizada` do período).
- Períodos sem dados retornam estado vazio explícito, não zero ambíguo.

## Permissões
| Ação | admin | gerente | caixa | garcom | cozinha (permissão) |
|------|------|---------|-------|-----------|---------|
| Relatórios operacionais (vendas/produtos) | ✓ | ✓ | (parcial) | — | — |
| Relatórios financeiros/margem | ✓ | (parcial) | — | — | — |
| Exportar relatórios | ✓ | ✓ | — | — | — |

## Cancelamentos (aba do Relatório)
Mostra cada item cancelado no período, uma vez só, com o motivo, quem cancelou e quem autorizou (o
gerente ou admin dono da senha). Três origens, desde a rodada 215 (TD041 e TD042):
- **Finalizada**: o item cancelado da comanda antes de fechar a conta, lido da venda. A venda guarda
  quem autorizou em `venda_itens.cancelamento_autorizado_por` (migration 20270217), gravado pela
  `registrar_venda_completa` só no item cancelado. Venda anterior à migration fica sem o nome.
- **Em aberto**: o item cancelado de comanda ainda aberta.
- **Comanda cancelada**: a comanda cancelada inteira, que sai das abertas e fica no arquivo das
  comandas (`comandas_arquivadas`, só as de `status` cancelada). Entram todos os itens dela; o item
  que já tinha sido cancelado sozinho mantém o motivo e quem autorizou dele, os outros usam os da
  comanda. O arquivo é lido do zero ao abrir a aba e ao trocar o período (a aba diz que está
  carregando), e relido por trás quando uma comanda sai das abertas (fechada ou cancelada, talvez em
  outro aparelho), sem a lista piscar. Abrir comanda nova e lançar item não releem.

Regras:
- Sem contar duas vezes: a comanda fechada como venda não está no arquivo como cancelada (os itens
  cancelados dela aparecem pela venda). Quando uma comanda cancelada do arquivo ainda aparece entre as
  abertas (o tempo real de outro aparelho ainda não a tirou, ou uma linha posta pela API com o mesmo
  id), vale o arquivo e ela conta só como "Comanda cancelada": só a `cancelar_comanda`, com a senha
  conferida no banco, grava o arquivo como cancelada, e as abertas qualquer login escreve.
- O período é o mesmo das vendas, no fuso do estabelecimento; "Tudo" e o período escolhido à mão
  leem o arquivo dos últimos 90 dias, como as vendas guardadas no aparelho.
- A leitura do arquivo que falha mostra o aviso "Não deu para carregar as comandas canceladas." com
  o botão "Tentar de novo" (que, enquanto relê, fica desligado e diz "Tentando de novo…"), e a lista
  fica com as outras duas origens; nunca vira "nenhum cancelamento". Com outros cancelamentos na
  lista, a espera aparece como "Carregando as comandas canceladas…".
- Enquanto o arquivo carrega ou depois de falhar, a aba não exporta: o PDF e a planilha ficam
  desligados com a dica à vista ("Espere carregar as comandas canceladas" ou "Tente carregar de novo
  antes de exportar"), e os números do topo mostram "Carregando…" ou o número com "sem as comandas
  canceladas", sem afirmar um total que não inclui o que faltou.
- A planilha e o PDF exportados levam a coluna "Autorizado por".
- A venda cancelada inteira (TD035) fica fora desta aba, como de todos os relatórios.
- O aviso do Painel ("Precisa da sua atenção") separa as duas coisas (rodada 294): o item cancelado
  aponta para esta aba; a venda cancelada inteira tem aviso próprio, que diz quem cancelou (o nome que a
  venda guarda) e aponta para "Relatório, Histórico de ações", onde o cancelamento aparece com quem
  autorizou. A venda conta no dia do cancelamento, como o Histórico de ações mostra.

## Aba Delivery e Histórico de ações (rodada 298, reteste do QA de 24/12/2026)
- **A venda cancelada no caixa fica fora da aba Delivery.** O pedido entregue cuja venda
  foi cancelada no caixa continua entregue no Delivery, mas sai de todos os blocos da aba:
  Operação do delivery (Pedidos, Entregues, Em andamento, Faturamento, Taxas de entrega,
  Ticket médio e Tempo até entregar), Bairros que mais pedem e Como o delivery paga, e da
  planilha e do PDF exportados. O pedido sai também da contagem de Pedidos, para Pedidos
  continuar sendo Entregues mais Em andamento mais Cancelados.
  A separação é a mesma do Fechamento do Delivery (`separarVendaCancelada`, em
  `fechamentoDelivery.js`); a aba não tem regra própria. Embaixo da Operação, uma linha diz o
  que ficou de fora: "Fora destas contas: 1 pedido entregue com a venda cancelada no caixa
  (R$ 37,00)". As vendas canceladas são lidas só para os pedidos entregues que a aba leu,
  pelos ids (`listarVendasCanceladasDoDelivery`), e trocar o período não relê.
- **Leitura que falha não vira zero.** Sem conseguir ler as vendas canceladas, a aba mostra
  "Não foi possível conferir as vendas canceladas no caixa agora. Os números do delivery ficam
  de fora até carregar." em vez de somar o que foi desfeito; sem conseguir ler os pedidos, "Não
  foi possível carregar os pedidos de delivery agora.". Nos dois casos, a Operação do delivery,
  os Bairros e Como o delivery paga ficam escondidos (nem zerados), o quadro "Delivery x Frente
  de caixa" continua, porque vem das vendas, e o botão "Tentar de novo" relê tudo. Com a
  leitura falhando, e enquanto a aba lê, a exportação também não sai com zeros: a aba não
  entrega números a ela, e o PDF e o Excel não geram arquivo até a leitura dar certo (ajuste 1
  da revisão da rodada 298). Nesse tempo os dois botões ficam **desligados, com a dica à
  vista** ao lado deles, como na aba Cancelamentos: "Os números do delivery ainda não
  chegaram." enquanto a aba lê, e "Os números do delivery não carregaram. Use o Tentar de
  novo antes de exportar." com a leitura falhando; dando certo o "Tentar de novo", os botões
  voltam (ajuste da integração da rodada 298). O dado que a aba entrega à exportação é estado
  do gancho `useRelatorios` (antes um `useRef`, que não redesenhava a barra); só a aba
  Delivery o escreve, e a barra das outras abas não o lê. O arquivo exportado ainda não leva
  a linha "Fora destas contas" (resíduo: a montagem é do `exportDelivery`).
- **O período cujo único movimento é o pedido da venda cancelada** mostra a Operação zerada,
  com a linha "Fora destas contas" embaixo, e não "Nenhum movimento no período selecionado"
  (ajuste da integração da rodada 298, segurança A-1): o pedido que ficou de fora também conta
  para decidir se houve movimento, porque o Delivery o mostra como entregue e o Fechamento o
  mostra à parte.
- **O Histórico de ações mostra o delivery pelo nome.** A troca de etapa do pedido
  (`delivery:status`) e as outras ações que começam com `delivery:` aparecem como
  "Delivery" na coluna do tipo, e o filtro ganhou o chip "Delivery", que mostra só elas. A
  frase da linha continua a do registro ("Pedido 261224-011: Saiu para entrega para
  Entregue"). A planilha exportada do Histórico ainda leva o código da ação (resíduo da
  rodada 298).

## Histórico de ações: quem fez vem do cadastro (rodada 332, TD095)
`specs/grupos-e-historico-com-o-cadastro.md`, migration 20270511.
- **O banco escreve o nome e o cargo.** Desde a 20270113 o autor (`operator_id`) é trocado
  pelo login de quem grava. Desde a 20270511 o mesmo gatilho escreve também `payload.name` e
  `payload.role` a partir do cadastro (`users`) do login no estabelecimento da linha, ignorando
  o que o aparelho mandou nesses dois campos, e marca a linha com `payload.autor_conferido`:
  `true` quando achou o cadastro (o desligado também: quem fez foi ele, com o cargo de agora),
  `false` quando não achou (aí o nome e o cargo que vieram saem, e o autor fica o que veio). O
  registro nunca é recusado por isso. O servidor (`service_role`) grava como antes, sem marca.
- **A aba mostra, em cada caso** (`regras/autorDoRegistro.js`):
  1. Linha marcada `true`: o nome e o cargo que o banco escreveu na hora da ação, como
     confirmados, mesmo que a pessoa tenha saído da equipe ou que o login seja de outra pessoa
     hoje.
  2. Linha marcada `false`: o login que veio, apagado, com a marca "não confirmado" e sem
     cargo. A aba não procura o cadastro por esse login.
  3. Linha sem marca (de antes da 20270511, ou do servidor): nunca confirmada, porque a linha
     sem marca não tem a prova de quem fez a ação. Antes da 20270113 o login vinha do aparelho;
     depois dela o gatilho troca o login pelo de quem grava, quando a pessoa tem linha em
     `users`, e deixa o que veio para quem não tem; e o nome e o cargo vinham do aparelho até a
     20270511. Pela linha não dá para saber qual foi o caso. Mostra o nome e o cargo do cadastro pelo login,
     quando a tela tem esse cadastro (a lista da equipe ativa; o gerente só lê a própria linha
     de `users`), e sem ele o nome e o cargo que o aparelho mandou; os dois apagados e com "não
     confirmado" (ajuste da revisão da rodada 332).
  Só a marca `true` gravada pelo gatilho confirma. O cargo aparece pelo nome ("Administrador",
  "Garçom"). Havendo linha não confirmada na lista, uma frase acima da tabela explica: "Onde
  está “não confirmado”, o sistema não conferiu na hora quem fez a ação: é um registro antigo,
  ou de alguém fora do cadastro da equipe. O nome e o cargo podem não ser de quem fez." A
  planilha e o PDF levam o mesmo autor da tela, com "(não confirmado)" depois do nome e do
  cargo.
- **Linha antiga não é reescrita.** A migration não muda autor, nome nem cargo de nenhuma
  linha; só tira a marca `autor_conferido` de linha que já a tivesse antes dela (nenhuma
  gravação legítima a mandava), só no payload que é objeto, e só na primeira aplicação.
- **A Descrição ainda vem do aparelho.** `payload.msg` e os campos ao lado (`autorizadoPor`,
  `motivo`) são o que o app mandou: a frase "cancelada por X, autorizado por Y" pode ser
  forjada pela API, mesmo com o Operador confirmado. Resíduo 6 do spec, com o caminho de
  correção (mostrar quem cancelou e quem autorizou pelos campos que o banco grava na 20270209).

## Exportação das vendas (planilha e PDF)
Rodada 294, a partir do QA de 24/12/2026 (`specs/planilha-de-vendas-que-soma.md`):
- **A planilha soma igual à tela.** No Resumido e no Detalhado, a soma da coluna de valores é o "Total
  Arrecadado" da tela, no mesmo período e com os mesmos filtros.
- **Valor em R$ é número.** Em toda planilha exportada pelo Relatório (vendas, por dia, cancelamentos,
  fechamentos, delivery e gestão), o valor em R$ vai como número com formato de moeda (`"R$" #,##0.00`),
  arredondado em centavos, e a porcentagem como número com uma casa; nunca como texto. A diferença de
  caixa guarda o "+" da sobra no formato da célula. O PDF continua com o texto de duas casas ("27.00").
- **Linha de total.** As planilhas de vendas (Resumido, Detalhado e Por dia) terminam com a linha de
  total, o mesmo rodapé que o PDF escreve, com o total como número.
- **Detalhado.** Cada venda traz os produtos e, em linha própria, a taxa ("Taxa de entrega" no delivery,
  "Taxa de serviço" no salão) e o ajuste ("Desconto", negativo, ou "Acréscimo"), e a coluna "Total da
  venda (R$)", preenchida só na primeira linha de cada venda. O item cancelado antes de fechar a conta
  aparece como "(cancelado)", com subtotal zero (o detalhe dele está em Cancelamentos). Se ainda sobrar
  diferença entre as linhas e o total da venda (quantidade fracionada, o centavo de folga que o banco
  aceita, venda antiga), ela aparece numa linha "Diferença para o total da venda". O PDF Detalhado tem as
  mesmas linhas, a mesma coluna e o rodapé de total.

## Exceções
- Dados em processamento podem exibir aviso de "parcial/atualizando" em vez de número incompleto.

## Auditoria
- Registrar exportações (quem, quando, qual relatório/período).

## Eventos Disparados
- `relatorio.exportado`

## Consome
- `venda.finalizada`, `pagamento.aprovado`, `pedido.*`, `estoque.*`, `financeiro.*`, `caixa.*` → agregações.

## Configurações Futuras
- Dashboards personalizáveis, comparativos entre períodos/lojas, metas e acompanhamento, agendamento de envio por e-mail.

## Casos de Uso
- Ver o faturamento e os produtos mais vendidos da semana.
- Conferir a margem por categoria.
- Exportar o relatório de vendas do mês.

## Critérios de Aceite
- [x] Métricas reconciliam com os módulos-fonte (agregação via RPC direto em `vendas`/`venda_itens`/`venda_pagamentos`, sem recálculo em separado)
- [x] Filtros de período aplicados corretamente (dia/7 dias/30 dias/intervalo customizado) — fuso não tratado nesta fase (single-tenant, fuso único do estabelecimento)
- [x] Estados vazios tratados explicitamente (vazio, carregando e erro diferenciados na tela)
- [x] Acesso a relatórios financeiros/margem restrito por papel (aba "Desempenho" só para gerente/admin, mesmo padrão de Logs/Credenciais)

## Estado da Implementação (F011, 2026-07-06)

Implementado:
- RPC `public.relatorio_vendas(p_inicio, p_fim, p_limite_produtos)` (`supabase/migrations/20260714_relatorio_vendas.sql`): agrega faturamento, número de vendas, série diária, total por método de pagamento e top produtos por receita — tudo no Postgres, direto nas tabelas normalizadas (TD009), sem baixar o blob `sales`.
- `src/features/relatorios/dados/relatorios.js` (+testes): `calcularPeriodo`/`calcularPeriodoAnterior` (dia/semana/mês + comparação com o período anterior), `calcularVariacaoPercentual`, `calcularMargemProdutos` (cruza o top de produtos com a ficha técnica cadastrada em `public.config`/`fichas_tecnicas`; sem ficha, sinaliza `semCusto: true` em vez de inventar número), `buscarRelatorioVendas`/`buscarFichasTecnicas`.
- Nova aba "Desempenho" em `RelatorioView.jsx` (`src/features/relatorios/desktop/DesempenhoReport.jsx` + `.css` co-localizado, decisão 018): KPIs (faturamento, vendas, ticket médio) com variação % vs. período anterior opcional, gráfico de vendas por dia, faturamento por forma de pagamento e tabela de produtos mais vendidos com margem (ou aviso "sem custo cadastrado").
- Gráficos implementados em CSS/SVG simples (barras), sem nova dependência — não havia biblioteca de gráficos no projeto e o bundle já é grande (~1.7 MB); as visualizações pedidas (barras por dia, por método, por produto) não justificam o custo de uma lib nova (regra de Custo do CLAUDE.md).
- Restrição de acesso: aba "Desempenho" (que inclui margem) restrita a gerente/admin, mesmo padrão já usado nas abas Logs/Credenciais.

Não implementado nesta fase:
- Margem por categoria agregada (curva ABC completa); hoje é por produto individual.
- Relatório de Caixa (aberturas/divergências) dedicado — já existe parcialmente na aba "Fechamentos" existente, não recriado aqui.
- Exportação (PDF/Excel) do novo relatório de Desempenho — as abas antigas (Vendas/Cancelamentos/Fechamentos/Logs) já exportam; a nova aba ainda não tem os botões de exportar.
- Evento `relatorio.exportado` e fuso horário configurável por estabelecimento (não existe conceito de fuso configurável no app real hoje).
