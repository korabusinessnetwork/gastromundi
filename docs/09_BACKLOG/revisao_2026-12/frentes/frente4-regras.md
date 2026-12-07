FRENTE 4, REGRAS DE NEGÓCIO (commit d3b56db6, só leitura). Os scripts de prova estão em (rascunho da sessão) frente4: nfce.test.js, venda.test.js e fuso.utc.js, com as configurações vitest.config.mjs e vitest.utc.mjs. Também rodei as suítes de caixa, pdv/regras, estoque/regras, delivery/regras, assinatura, fiscal/regras, utils e dinheiro: 50 arquivos e 800 testes, todos verdes.

- id: R-01
  camada: regras
  gravidade: crítico
  titulo: A NFC-e ignora desconto, acréscimo e taxa de serviço, e a nota sai com valor diferente do que foi pago
  prova: src/features/fiscal/regras/nfceVenda.js:61-97 só leva itens (qCom×vUnCom) e pagamentos, sem vDesc nem vOutro. src/features/fiscal/regras/nfceXml.js:267 calcula vNF = Σ vProd menos Σ vDesc, e a linha 286 grava vOutro sempre 0. A função emitir-nfce (supabase/functions/emitir-nfce/index.ts:800-802) repassa os itens e os pagamentos do jeito que chegam. Script nfce.test.js: uma venda de R$ 100 com taxa de R$ 10 e desconto de R$ 20, total R$ 90 pago em Pix, gera itens somando 100 e pagamentos somando 90 (o teste falha com "expected 100 to be 90").
  impacto: Toda venda com desconto ou taxa de serviço vira nota de valor errado. A SEFAZ recusa quando a soma dos pagamentos não bate com o total, e quando aceita, o cliente recebe uma nota de R$ 100 por uma conta de R$ 90 e o imposto é calculado sobre o valor errado. Hoje a nota rejeitada vai para a fila e fica tentando de novo para sempre.
  correcao: Ratear o desconto em vDesc por item, e o acréscimo e a taxa em vOutro, fechando o resto de centavo no último item. Depois, testar que vNF é igual à soma dos vPag menos o vTroco.
  esforco: médio
  depende_de: nenhum

- id: R-02
  camada: regras
  gravidade: crítico
  titulo: Vendas feitas em outro aparelho não entram no fechamento de caixa, porque o tempo real escuta uma tabela que não recebe mais escrita
  prova: src/features/caixa/dados/vendas.js:47-48 assina a tabela `sales`, mas o comentário da linha 24 do mesmo arquivo e o TD009 (docs/09_BACKLOG/tech-debt.md:78) dizem que nenhum caminho do app grava em `sales`. A migration 20261231_tempo_real_broadcast.sql:79-80 também pendura o gatilho em `sales` e não em `vendas`. O fechamento soma só o `sales` da memória do aparelho (FechamentoModal.jsx:42-66), que é carregado uma vez, na abertura (CoordenacaoDaCarga.jsx:122-170). Todo o estabelecimento tem um caixa aberto só (config `caixa_aberto`). memory/bugs.md:31 dá esse problema como resolvido na Leva 15.4.
  impacto: Quando a venda de balcão é feita no celular (PDV rápido) ou num segundo computador, e o caixa é fechado em outro aparelho, o esperado sai sem essas vendas. O sistema grava falsa sobra ou falsa falta e o Jarvas dispara alerta de divergência. O mesmo vale para o cancelamento feito em outro aparelho e para a venda de delivery registrada pelo servidor.
  correcao: Assinar `vendas` (com o gatilho de broadcast em `vendas` e `venda_pagamentos`), ou reler as vendas da sessão no banco ao abrir o fechamento.
  esforco: médio
  depende_de: nenhum (toca a frente 3)

- id: R-03
  camada: regras
  gravidade: importante
  titulo: A gravação da venda não é atômica. Se a internet cai depois do cabeçalho, a venda fica sem itens e sem pagamento, e não entra na fila
  prova: src/features/caixa/regras/vendas.js:275-296 faz três inserts separados. Com falha de rede nos dois últimos, o retorno vem `cabecalhoGravado: true`, e o CaixaProvider.jsx:61 ignora erro de rede no onFalha, enquanto a linha 79 só põe na fila quando o cabeçalho falhou. Script venda.test.js: o resultado é {"ok":false,"cabecalhoGravado":true,"etapas":["venda_itens","venda_pagamentos"]}, e a venda relida dá totalPorMetodo = {}.
  impacto: É uma venda que existe com total mas sem forma de pagamento. Depois de recarregar a tela, o dinheiro dela some do esperado no fechamento (aparece como sobra) e os itens somem do relatório, sem nenhum aviso.
  correcao: Gravar venda, itens e pagamentos numa RPC só, em uma transação, ou pôr na fila as filhas que falharam por rede.
  esforco: médio
  depende_de: nenhum

- id: R-04
  camada: regras
  gravidade: importante
  titulo: A carga de vendas não tem paginação e depende do limite de 1000 linhas do banco
  prova: CoordenacaoDaCarga.jsx:123-152 lê 90 dias de `vendas` e depois `.in("venda_id", ids)` em venda_itens e venda_pagamentos (dados/vendas.js:9-22), sem range, ordem nem lotes. O teto de linhas do PostgREST no projeto real não foi conferido no banco: precisa de consulta da frente 1 ou da frente 7.
  impacto: Com mais de cerca de 11 vendas por dia, ou com mais itens que o teto, as linhas cortadas saem em ordem qualquer. Vendas de hoje podem ficar sem pagamento no fechamento e sem itens no relatório. Com muitos ids, a URL do `.in()` passa de dezenas de KB e pode falhar. Nesse caso o código cai na tabela antiga `sales`, onde as vendas novas não existem.
  correcao: Paginar a leitura ou trocar por uma RPC que devolva a venda já montada. O fechamento deve ler só a sessão atual direto do banco.
  esforco: médio
  depende_de: R-02

- id: R-05
  camada: regras
  gravidade: importante
  titulo: O fechamento não exige contagem nem justificativa, ao contrário do CAIXA.md
  prova: FechamentoModal.jsx:99 preenche o "conferido" com o valor do sistema (`confDe`), e a linha 331 marca a observação como "(opcional)", sem trava no botão (linha 356). O docs/03_REGRAS_DE_NEGOCIO/CAIXA.md diz: "Fechamento exige contagem informada; divergência acima do limite tolerado exige justificativa".
  impacto: Quem confirma sem contar fecha sempre como "Caixa Conferido". A falta de dinheiro nunca aparece, e a divergência que aparece fica sem explicação.
  correcao: Deixar o campo vazio até o operador digitar, e exigir a observação quando a diferença passar de um limite configurável por estabelecimento.
  esforco: pequeno
  depende_de: nenhum

- id: R-06
  camada: regras
  gravidade: importante
  titulo: O desconto em reais só é validado na hora de aplicar. Remover item depois pode zerar a conta sem aviso
  prova: src/features/pdv/hooks/useCheckout.js:112-113 recalcula `total = max(0, base + ajuste)` a cada mudança. validarAjuste (linha 119) só governa o botão Aplicar (podeAplicarAjuste). podeConfirmar (linhas 179-181) não reavalia o ajuste já aplicado. Exemplo: desconto fixo de R$ 50 numa conta de R$ 60; depois de remover um item de R$ 30, o total vira R$ 0 e a venda pode ser confirmada.
  impacto: É exatamente o "desconto maior que a conta", que a regra quis impedir, voltando pela porta de trás. A venda sai de graça e o registro fica com subtotal 30 e desconto 50.
  correcao: Reavaliar validarAjuste(ajusteAplicado, baseComTaxa) em podeConfirmar e mostrar o motivo, ou limpar o desconto fixo quando a conta muda.
  esforco: pequeno
  depende_de: nenhum

- id: R-07
  camada: regras
  gravidade: importante
  titulo: Cancelar uma venda fechada não devolve o estoque nem cancela a NFC-e
  prova: src/context/CaixaProvider.jsx:134-190 marca a venda e os lançamentos, e nada mais. Não há chamada a estoque nem a cancelar-nfce. O fluxo está em src/app/hooks/useSidebar.js:51-61. O ESTOQUE.md, em Exceções, diz que o "Estorno de venda devolve os itens ao estoque", e o PDV.md, em Exceções, diz que o estorno gera reversão.
  impacto: O saldo de estoque fica menor do que o real a cada cancelamento. A nota autorizada continua valendo na SEFAZ por uma venda que não existe mais, e o estabelecimento paga imposto sobre ela.
  correcao: No cancelamento, devolver o estoque com a mesma conta da baixa (combos, escolhas e subprodutos) e, havendo nota autorizada, levar o operador ao cancelamento fiscal (prazo de 30 minutos).
  esforco: médio
  depende_de: R-01

- id: R-08
  camada: regras
  gravidade: importante
  titulo: O fuso do estabelecimento vem de três fontes diferentes
  prova: utils/datas.js:9 fixa America/Sao_Paulo para agrupar por dia e para a data do Financeiro. utils/datas.js:130, relatorios/regras/relatorio.js:18, lib/periodos.js, inicioSessao (FechamentoModal.jsx:37) e deliveryHorario.js:166-168 usam o relógio do aparelho. relatorios/dados/relatorios.js:220-223 manda o fuso do aparelho para a RPC. O banco já tem `config_delivery.fuso` por estabelecimento (migration 20260903, linha 94), que o front nunca lê. Script fuso.utc.js, com o aparelho em UTC às 23h45 de Brasília: o "hoje" começa em 2026-12-08T00:00Z e conta 1 venda das 2, enquanto o agrupamento por dia põe as 2 em 07/12.
  impacto: Com um aparelho em fuso diferente, ou um estabelecimento em Manaus ou no Acre, o filtro "Hoje", o gráfico por dia e a abertura automática do delivery discordam entre si. Vendas da noite mudam de dia.
  correcao: Ler um fuso único do estabelecimento (a coluna que já existe) e passá-lo a todas essas funções, sem usar o relógio do aparelho.
  esforco: médio
  depende_de: nenhum

- id: R-09
  camada: regras
  gravidade: importante
  titulo: A taxa de serviço está fixa em 10% no código
  prova: src/features/pdv/hooks/useCheckout.js:103 calcula `round2(subtotal * 0.10)`. A configuração (ConfigProvider.jsx:31, GeralTab.jsx:19) só liga e desliga.
  impacto: O estabelecimento que cobra 8%, 12% ou 13% não consegue usar o sistema certo. Fere a decisão 017 (nada de regra de cliente cravada no código).
  correcao: Guardar o percentual por estabelecimento, com 10% como padrão, e usá-lo no checkout, no comprovante e na nota.
  esforco: pequeno
  depende_de: R-01

- id: R-10
  camada: regras
  gravidade: importante
  titulo: O crédito da assinatura não confere se o valor pago bate com a cobrança
  prova: supabase/functions/_shared/assinaturaRecarga.ts:85-88 credita `cobranca.meses` com qualquer valorPago maior que 0, e as linhas 91-95 fazem o mesmo para o cadastro. Não há comparação com cobranca.valor nem com precoDoPeriodoCentavos.
  impacto: Se o gateway aceitar valor diferente (cobrança editada no painel, pagamento parcial, desconto aplicado lá), um pagamento menor libera o período inteiro, por exemplo 12 meses.
  correcao: Exigir valorPago em centavos maior ou igual ao valor gravado da cobrança e, se for menor, registrar para conferência em vez de creditar.
  esforco: pequeno
  depende_de: nenhum

- id: R-11
  camada: regras
  gravidade: menor
  titulo: O valor de cada parte do pagamento dividido não é arredondado e pode gravar um centavo a menos
  prova: PainelPagamento.jsx:112 grava `parseFloat(e.target.value)` sem round2. useCheckout.js:180 aceita a soma com tolerância de meio centavo. As colunas são numeric(12,2) (migration 20261203). Com 33,333 + 33,333 + 33,334, a soma é 100 na tela, mas vira 33,33 × 3 = 99,99 no banco contra total 100. O dividirPagamento (linhas 197-203) faz certo, em centavos.
  impacto: Falta de um centavo no fechamento e diferença entre a venda e os pagamentos.
  correcao: Aplicar round2 no valor digitado em cada parte.
  esforco: pequeno
  depende_de: nenhum

- id: R-12
  camada: regras
  gravidade: menor
  titulo: A regra de troco diverge entre o computador e o celular
  prova: useCheckout.js:162-166 aceita "Recebido" vazio como valor exato e grava recebido 0 no cartão. usePdvCelular.js:156 exige o valor digitado maior ou igual ao total, e a linha 163 grava recebido = total no cartão. O cabeçalho do usePdvCelular diz "NÃO existe regra de venda própria aqui".
  impacto: O operador aprende um jeito num aparelho e tropeça no outro. O comprovante e o registro de "recebido" ficam diferentes para a mesma venda.
  correcao: Levar a decisão de troco e de recebido para uma função em pdv/regras/pagamento.js usada pelos dois aparelhos.
  esforco: pequeno
  depende_de: nenhum

- id: R-13
  camada: regras
  gravidade: menor
  titulo: Mensagens de erro de dinheiro mostram o valor com ponto ("R$ 30.50")
  prova: caixa/regras/vendas.js:76 usa `conta.toFixed(2)`. O script venda.test.js imprimiu "O desconto não pode ser maior que a conta (R$ 30.50)." Há o mesmo padrão em caixaMovimentos.js:221 (sem milhar), FechamentoModal.jsx:15 (fmtR) e SaldoModal.jsx:154.
  impacto: Valor com ponto e sem separador de milhar na tela do caixa, contrariando src/lib/dinheiro.js.
  correcao: Usar formatarReais nessas mensagens.
  esforco: pequeno
  depende_de: nenhum

- id: R-14
  camada: regras
  gravidade: menor
  titulo: O "Saldo do Dia" e o fechamento usam janelas diferentes, e a conta da gaveta está copiada em 4 lugares
  prova: SaldoModal.jsx:30 filtra pelo dia do calendário do aparelho, enquanto o fechamento filtra pela sessão (inicioSessao). A conta "fundo + vendas em dinheiro + suprimentos − sangrias" está repetida em DesktopLayout.jsx:45-55, useDashboard.js:111-124, DeliveryView.jsx:169-178 e FechamentoModal.jsx:42-66.
  impacto: Com o caixa aberto desde ontem ou passando da meia-noite, os dois números discordam. Uma correção futura feita em uma cópia não chega às outras.
  correcao: Criar uma função `dinheiroNaGavetaDaSessao(sales, fundo, sessao, movimentos)` em caixa/regras, com teste, e usar a mesma janela no Saldo do Dia.
  esforco: pequeno
  depende_de: R-02

- id: R-15
  camada: regras
  gravidade: menor
  titulo: Os documentos de regra divergem do código em três pontos
  prova: (1) PDV.md, em Permissões, diz que caixa e atendente dão desconto "até o limite padrão" sem autorização, mas vendas.js:102-104 exige senha de gerente para qualquer desconto. (2) ESTOQUE.md, em Estado da Implementação, marca a fase 3 (ficha técnica e combos com baixa composta) como "Pendente", mas useFinalizarPagamento.js:217-260 já baixa combos, escolhas e subprodutos. (3) PDV.md, em Validações, diz "Caixa aberto para pagamentos em dinheiro", mas o computador bloqueia o PDV inteiro (pdv/desktop/index.jsx:39).
  impacto: Quem lê a documentação para decidir regra ou dar suporte recebe informação errada.
  correcao: Corrigir os documentos para o comportamento atual, ou o código, se o dono quiser o limite por papel.
  esforco: pequeno
  depende_de: nenhum

- id: R-16
  camada: regras
  gravidade: menor
  titulo: O filtro de período dos Relatórios está duplicado e sem teste, e perde o último segundo do dia
  prova: relatorios/regras/relatorio.js:7-25 (filtrarPorPeriodo) repete utils/datas.js:122-135 (intervaloPeriodo). Nenhum teste importa filtrarPorPeriodo (grep: 0 arquivos). O fim usa "T23:59:59", sem os milissegundos. O período "Tudo" só enxerga 90 dias (CoordenacaoDaCarga.jsx:123), sem aviso na tela.
  impacto: Uma venda às 23:59:59,5 sai do relatório do dia, e o "Tudo" mostra menos do que promete.
  correcao: Usar uma função só, com o fim exclusivo no início do dia seguinte e com teste, e dizer na tela que o histórico local cobre 90 dias, ou buscar no servidor.
  esforco: pequeno
  depende_de: R-08

Regras de dinheiro, caixa e estoque sem teste próprio (pergunta 2): filtrarPorPeriodo (R-16); o cálculo de total, taxa e ajuste dentro do useCheckout, que só tem teste de componente (PDVView.totais.test.jsx) e nenhum caso de ajuste depois de remover item (R-06); montarVendaFiscal, cujo teste não cobre desconto nem taxa (R-01); decidirCredito sem caso de valor pago menor (R-10). O resto que olhei tem teste: caixa.js, caixaMovimentos, pagamento, tef, comandaItens, estoque, conversaoUnidades, combos, carrinho do delivery, faixa de taxa, horário, pacoteKora e recarga.

O que está bom e não precisa mexer:
- round2 único, troco em centavos (trocoEmDinheiro) e divisão da conta em centavos com o resto distribuído (useCheckout.js:197-203).
- Sangria e suprimento: validação antes do banco, limite por estabelecimento e o esperado do fechamento seguindo a fórmula do CAIXA.md; esperado só com métodos que têm linha de conferência.
- Pedido de delivery recalculado inteiro no servidor (preço, complementos, regras soma, maior e média, pedido mínimo, taxa por km igual nos dois lados).
- Preço da assinatura em centavos inteiros num lugar só (pacoteKora.js), com crédito idempotente pela RPC e estorno tratado.
- Venda cancelada vira marca, não some; o lançamento vira cancelado; os relatórios e o fechamento filtram `cancelada`.
- Montagem do total da NFC-e (nfceXml montarTotal) arredondando por item antes de somar; o defeito é só a entrada (R-01).
- Baixa de estoque com conversão de unidade, arredondamento a 3 casas e alerta em lote quando a baixa falha.
- Colunas de dinheiro em numeric(12,2), com guarda na suíte.