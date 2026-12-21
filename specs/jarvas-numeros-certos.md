# Rodada 221: o assistente do Jarvas com os números certos, resposta para as perguntas de todo dia, pergunta paga mais enxuta e contagem de uso

## 1. Escopo
O "Perguntar ao Jarvas" continua o mesmo para quem usa (a mesma tela, as mesmas regras de assunto da
rodada 216). O que muda é o que ele sabe e como conta:

- **O dia é o do estabelecimento.** "Quanto vendi hoje?" às 23h de Brasília conta as vendas de hoje até
  agora, e não as das 21h de ontem em diante. Antes, o resumo agrupava o dia em UTC: das 21h à meia-noite
  a venda caía no dia seguinte (20 das 70 vendas de produção), e o "hoje" carregava a noite de ontem.
- **Venda cancelada não entra** no faturamento, na contagem, no dia a dia, nas formas de pagamento nem nos
  mais vendidos, como no Relatório desde a 20261223. Aparece só em "cancelamentos".
- **As perguntas de todo dia passam a ter dado**: quanto tem na gaveta agora, quanto entrou no Pix hoje, o
  que vence esta semana, qual o horário mais fraco, como está a semana contra a passada e o mês contra o
  anterior, quanto saiu em desconto e em cancelamento.
- **Leitura que falha nunca vira zero.** Se os números não puderem ser lidos, a pergunta não é respondida,
  volta ao limite do dia e a tela diz "Não consegui ler os números do estabelecimento agora. Tente de novo
  em instantes."; se falhar uma leitura secundária (fechamentos ou avisos), ela vai à IA como "não foi
  possível ler agora", e a equipe é avisada.
- **A pergunta paga fica mais enxuta**: avisos em contagem com os 5 títulos mais graves, fechamentos sem o
  nome de quem fechou, listas com o total quando cortadas, cada texto cortado no servidor e um teto para o
  bloco de dados, que vale para qualquer dado (ajuste 1). As instruções, iguais para todo estabelecimento,
  vão para o cache de 5 minutos.
- **As formas de pagamento chegam à IA com o nome da tela** (o que o estabelecimento deu, ou o do sistema),
  e duas com o mesmo nome somam (ajuste 1).
- **A resposta da função passa quantas perguntas livres restam no dia** (`restantes`), para a tela da
  rodada 217 mostrar.
- **Contagem de uso por estabelecimento e por dia**, sem o texto da pergunta, com os tokens de verdade de
  cada pergunta paga, gravada só pelo servidor e apagada depois de 90 dias.
- **A avaliação** (`scripts/jarvas-avaliacao.mjs`) imprime o uso de tokens de cada caso e o total, mede o
  pedido sem rede e conta os tokens pela API sem cobrança, e ganha 8 casos: as 4 perguntas de todo dia, 1
  de forma de pagamento apagada e criada de novo com o mesmo nome (ajuste 1) e 3 no teto (dados no máximo e
  histórico cheio).

Tudo isso sai de uma função só do banco, `jarvas_retrato_do_negocio`, que a rodada 217 usa para as
perguntas prontas sem IA (formato na seção 5).

## 2. Fora de escopo
- **A tela.** "Tentar de novo" com o mesmo texto, o erro fora do histórico e "Restam N perguntas hoje" são
  da rodada 217 (parte de tela do A-8). `JarvasPanel.jsx` e `jarvasAssistente.js` não foram tocados; a
  tela de hoje ignora o campo `restantes`.
- **A conferência do plano** (simples 10, forte 50, planos sem o módulo com 0), `jarvas_consumir_pergunta`,
  `jarvas_devolver_pergunta`, `guardaEntrada.ts` e `decidirAcesso`: rodada 217.
- **Apagar a `jarvas_resumo_vendas`.** Ela fica: a função de borda publicada ainda a chama até o deploy da
  nova. Sai numa migration depois (seção 10, passo 6).
- **O motor de avisos** (`jarvasEngine.js`), que também soma venda cancelada (parte do app do S-2):
  rodada 219.
- **A gravação da contagem pelo menu, pela sugestão e pela recusa**: a tabela e a função já aceitam esses
  canais, mas quem grava é a rodada 217.
- **Instruções, guia das telas, lembrete, regra de assunto e as 19 perguntas da 216**: não mudaram. Só os
  dados do caso "instrução no nome do produto" passaram a entrar pelo retrato, como o banco devolveria.
- **`max_tokens`** fica em 4.096 até a medição com a chave (desenho do Jarvas econômico).
- Delivery, notas de atualização, backlog, `scripts/cenarios-banco/rodar.sh` e `supabase/schema.sql`
  (seção 11, com a integração).

## 3. Origem e decisões que este item honra
- Raio-x do Jarvas de 2026-12-20, frente 2 (`docs/09_BACKLOG/raio-x-jarvas-2026-12-20.md`): achados
  confirmados A-1 (resumo soma venda cancelada), A-2 (dia em UTC), A-3 (leitura que falha vira zero), A-4
  (listas cortadas sem total), A-6 (perguntas de todo dia sem dado), A-8 (parte do servidor: as perguntas
  que restam), A-9 (onde vão os tokens), S-2 (parte do servidor) e S-11 (financeiro e cancelamentos fora
  do assistente; correção do S-11: os fechamentos já iam com os valores). O A-7 entrou na 216.
- Desenho do Jarvas econômico (`specs/jarvas-economico.md`, seção da Rodada 221 e "pergunta paga
  enxuta"): contexto enxuto, corte por texto e teto do bloco, cache só no `system`, soma diária de tokens
  sem conteúdo, avaliação imprimindo o uso com 3 casos no teto, e a atualização de
  `docs/01_ARQUITETURA/capacidade-e-custos.md`.
- Decisão 053 do dono (2026-12-20): o Jarvas gasta o mínimo; só a pergunta livre que a pessoa confirma
  mandar à IA é paga; contagem de uso por estabelecimento e por dia (menu, sugestão, recusa, IA, pergunta
  pronta tocada, tokens), nunca o texto da pergunta, apagada em 90 dias; planos simples 10 e forte 50.
- Base: a branch da rodada 216, por decisão do dono de 2026-12-21 (a 216 só espera a avaliação de 19
  perguntas na máquina dele).
- Regras do projeto: SaaS multi-estabelecimento (o fuso vem do estabelecimento, nada fixo de um cliente);
  segurança (`tenant_atual_id()`, RESTRICTIVE de isolamento, `search_path` fixo, guarda com `IS NOT TRUE`,
  `vigia_aceitar` no fim, nada sensível no aviso); contas iguais às do Painel, do Relatório e da gaveta do
  banco (rodadas 211 e 213), nunca reescritas; texto de tela sem travessão nem emoji.
- Decisões tomadas na construção:
  - **Uma leitura só, SECURITY INVOKER**, em vez de chamar a `relatorio_vendas` várias vezes: a RLS de
    quem chama vale, a 217 lê com o login do aparelho, e a regra de faturamento continua a mesma (sem
    cancelada, por produto e nome, formas de pagamento como no Relatório). Cada leitura filtra também o
    estabelecimento do login, além da RLS.
  - **O fuso vem de `config_delivery.fuso`**, conferido na lista de fusos do banco, com `America/Sao_Paulo`
    quando falta ou é inválido, como o app faz (R-08).
  - **As janelas são as do Painel** (`janelasDoPeriodo`): a comparação é sempre no mesmo tempo corrido.
  - **A mensalidade bloqueada recusa o retrato** em vez de devolver zeros (a RLS esvaziaria tudo calada).
  - **As contas vão só para a gerência**; para outro cargo, vazias (nulo), nunca zeradas.
  - **Teto do bloco em 8.000 caracteres de JSON.** Os passos para caber, do que menos faz falta ao que
    mais faz: por hora do mês, mais vendidos de hoje e de ontem, formas de pagamento e origem de ontem e da
    semana, mais vendidos do mês e dos 30 dias (5), lista de contas (5), estoque crítico (10), por hora de
    hoje, dia a dia do mês e, no ajuste 1, nomes em 30 letras com as listas que restaram em 5 linhas e, por
    último, só os totais. O bloco diz o que foi resumido.
  - **A gravação da contagem não segura a resposta** (`EdgeRuntime.waitUntil` quando existe) e nunca a
    derruba; banco sem a migration não gera aviso.
  - **Banco sem a migration** (função nova publicada antes da hora): a pergunta segue, com vendas, caixa,
    contas e estoque como "não foi possível ler agora", e a equipe é avisada uma vez por minuto.

## 4. Arquivos afetados
- `supabase/migrations/20270221_jarvas_retrato_do_negocio.sql` (nova): `jarvas_retrato_do_negocio`,
  a tabela `jarvas_contagem_de_uso` com RLS, `jarvas_contar_uso` (só `service_role`),
  `limpar_jarvas_contagem_de_uso` (só `service_role`) e o agendamento no pg_cron, sem falhar se ele não
  estiver ligado; termina com `vigia_aceitar`.
- `scripts/cenarios-banco/112-jarvas-retrato-do-negocio.sql` (novo, 62 conferências, sufixo 112).
- `src/lib/jarvasRetratoDoNegocioSqlGuard.test.js` (novo, guarda SQL da migration, 25 casos).
- `supabase/functions/_shared/limiteJarvas.ts`: sai `estoqueParaJarvas`; entram o contexto enxuto
  (`montarContextoJarvas`, `aplicarTetoDoBloco`, `dataHoraLocal`, `cortarTexto`, `nomeDoMetodo`,
  `resumoDosAlertas`, `fechamentosParaJarvas`), a leitura do retrato (`lerRetrato`), as perguntas que
  restam (`perguntasRestantes`), os parâmetros da contagem (`parametrosDaContagem`) e o aviso de leitura
  (`avisoDeLeitura`).
- `supabase/functions/_shared/conversaJarvas.ts`: marca de cache no bloco do `system`; `lerRespostaClaude`
  devolve o `uso`; para a avaliação, `caracteresDoPedido`, `estimarTokens` e `contarTokensDoPedido`.
- `supabase/functions/jarvas-assistente/index.ts`: lê o retrato, os 5 últimos fechamentos (colunas, sem
  nome) e os avisos (gravidade e título); confere o erro de cada leitura; devolve `restantes`; grava a
  contagem pelo servidor.
- `scripts/jarvas-avaliacao.mjs`: os dados passam pelo mesmo `montarContextoJarvas` a partir de um retrato
  fictício; 27 casos; uso por caso e total; modos `JARVAS_SO_MEDIR=1` e `JARVAS_SO_CONTAR=1`.
- Testes: `src/features/jarvas/regras/limiteJarvas.test.js` e `conversaJarvas.test.js`.
- `docs/03_REGRAS_DE_NEGOCIO/JARVAS.md`: seção nova "Assistente com números certos e contagem de uso
  (rodada 221)". `docs/01_ARQUITETURA/capacidade-e-custos.md`: o custo do Jarvas refeito.

## 5. Formato do retrato do negócio (para a rodada 217)
`jarvas_retrato_do_negocio(p_agora timestamptz DEFAULT NULL, p_limite_produtos integer DEFAULT 10,
p_limite_estoque integer DEFAULT 30) RETURNS jsonb`, SECURITY INVOKER, STABLE, `search_path = public`,
`EXECUTE` para `authenticated` (visitante sem login não chama).

- `p_agora`: o "agora" das janelas; nulo é `now()`. Serve aos testes e a uma pergunta sobre outro dia.
- `p_limite_produtos`: mais vendidos por período, de 1 a 50. A função de borda pede 15.
- `p_limite_estoque`: linhas do estoque crítico, de 1 a 100.

Recusas (SQLSTATE `42501`): "O retrato do negócio só sai dentro de um estabelecimento." (login sem
estabelecimento) e "O estabelecimento está bloqueado pela mensalidade, os números não podem ser lidos
agora.".

Valores em reais com o tipo numérico do banco (sem arredondar o que já vem com centavos). Instantes
(`inicio`, `fim`, `agora`, `aberto_desde`, `contado_desde`) em `timestamptz`; datas em `YYYY-MM-DD` no dia
do estabelecimento. Lista vazia é `[]`, zero é `0`, nunca nulo, exceto onde está dito.

```
{
  "versao": 1,                       // muda quando o formato mudar
  "fuso": "America/Sao_Paulo",       // o do estabelecimento, já conferido
  "agora": "2026-12-20T02:04:00+00:00",
  "agora_local": "2026-12-19T23:04:00",
  "hoje": "2026-12-19",
  "ontem": "2026-12-18",
  "dia_da_semana": 6,                // de hoje, 0 é domingo e 6 é sábado
  "periodos": {
    "hoje": PERIODO,                 // meia-noite local até agora
    "hoje_comparacao": CURTO,        // o mesmo dia da semana passada, da meia-noite até a mesma hora
    "ontem": PERIODO,                // o dia anterior inteiro
    "ontem_comparacao": CURTO,       // o mesmo dia da semana anterior, inteiro
    "semana": PERIODO,               // segunda-feira 00h até agora
    "semana_comparacao": CURTO,      // a semana passada, da segunda até o mesmo ponto
    "mes": PERIODO,                  // dia 1 00h até agora
    "mes_comparacao": CURTO,         // o mês passado até o mesmo dia (ou o último que existir) e hora
    "ultimos_30_dias": PERIODO       // 30 dias corridos até agora
  },
  "por_dia_do_mes": [ { "dia": "2026-12-18", "total": 70, "quantidade": 1 } ],  // só dias com venda
  "caixa": { "aberto": false }
        ou { "aberto": true,
             "aberto_desde": "...",          // nulo quando a sessão gravada está fora do formato
             "contado_desde": "...",         // a abertura, ou o começo do dia local sem sessão válida
             "fundo": 100, "vendas_em_dinheiro": 50, "reforcos": 20, "retiradas": 30,
             "esperado_na_gaveta": 140,      // a mesma conta que a retirada confere no banco
             "vendas_desde_a_abertura": { "quantidade": 2, "total": 130 } },
  "contas": null                      // cargo fora da gerência: vazio, nunca zero
         ou { "a_pagar":   { "vencidas": { "quantidade": 2, "total": 400 }, "vencem_em_7_dias": { ... } },
              "a_receber": { "vencidas": { ... }, "vencem_em_7_dias": { ... } },
              "lista": [ { "tipo": "despesa", "categoria": "Energia", "descricao": "Conta de luz",
                           "valor": 300, "vencimento": "2026-12-18", "vencida": true } ] },  // até 10
  "estoque_critico": { "total": 35,
                       "itens": [ { "produto_id": 1, "nome": "Leite", "quantidade": 0, "minimo": 10 } ] },
  "rotulos_de_pagamento": { "custom_crédito_cielo_1783529650712": "Maquininha Azul" }
                                     // ajuste 1: o nome que o estabelecimento deu a cada forma
                                     // personalizada (config.metodos_custom), até 100, nome em 60
}

PERIODO = { "inicio", "fim", "faturamento", "numero_vendas", "ticket_medio",
            "por_metodo":  [ { "metodo": "pix", "total": 100 } ],                 // até 10, do maior, id inteiro
            "formas_de_pagamento": 1,                                              // quantas houve na janela
            "por_origem":  [ { "origem": "pdv" | "delivery", "quantidade", "total" } ],
            "por_hora":    [ { "hora": 22, "quantidade", "total" } ],              // hora local
            "descontos":         { "quantidade", "total" },        // vendas com ajuste negativo
            "itens_cancelados":  { "quantidade", "valor" },        // das vendas que ficaram
            "vendas_canceladas": { "quantidade", "total" },        // pela hora do cancelamento
            "top_produtos": [ { "produto_id", "nome", "unidades", "receita" } ] }  // por produto e nome
CURTO   = { "inicio", "fim", "faturamento", "numero_vendas", "ticket_medio" }
```

Regras de cada parte:
- **Vendas**: só as do estabelecimento do login, `cancelada IS NOT TRUE`, `at` na janela `[inicio, fim)`.
  Formas de pagamento somam `venda_pagamentos.valor` das vendas da janela, como o Relatório, agrupadas pelo
  id inteiro (o mesmo que a venda guardou, para achar o nome em `metodos_custom` ou em
  `rotulos_de_pagamento`); a lista vai até as 10 que mais entraram e `formas_de_pagamento` diz quantas
  houve. Mais vendidos sem item cancelado, agrupados por `product_id` e nome, nome cortado em 60.
- **Nomes das formas de pagamento** (ajuste 1): `rotulos_de_pagamento` traz, de `config.metodos_custom` do
  estabelecimento, o id e o nome de cada forma personalizada (até 100, nome cortado em 60; item sem id em
  texto, sem nome ou fora do formato fica de fora; `metodos_custom` que não é lista dá `{}`). O id de uma
  venda antiga cuja forma foi apagada não está aí: o nome sai do id, como na tela (`rotuloMetodo`).
- **Contas** (como `resumirContasEmAberto` do Financeiro): só `previsto` e `vencido`; vencida é a marcada
  `vencido` ou a `previsto` com vencimento antes de hoje; da semana, a que vence de hoje até daqui a 6
  dias. A lista começa pelas vencidas, da mais antiga, e depois as da semana. Descrição cortada em 80.
- **Estoque crítico**: `quantidade <= minimo`, só produto ativo, do zerado à maior falta em relação ao
  mínimo; o total conta todos.
- **Caixa** (como `registrar_movimento_caixa`, 20270215): fundo lido como o app lê; dinheiro das vendas da
  sessão sem as canceladas, até o total de cada venda e até agora mais 10 minutos; reforços menos
  retiradas desde a abertura.

## 6. O que vai à IA (contexto enxuto, `montarContextoJarvas`)
```
{ "estabelecimento": "Lanchonete Exemplo",          // cortado em 60
  "pessoa": { "nome": "Ana", "cargo": "gerente" },
  "agora": "sábado, 19/12/2026, 23:04, no horário do estabelecimento",
  "hoje": "19/12/2026", "ontem": "18/12/2026",
  "vendas": { "observacao": "Valores em R$, sem as vendas canceladas, ...",
              "hoje":  { faturamento, vendas, ticket_medio, mesmo_horario_da_semana_passada,
                         por_forma_de_pagamento, por_origem { salao, delivery }, por_hora,
                         descontos, cancelamentos, mais_vendidos (5) },
              "ontem": { ..., mesmo_dia_da_semana_anterior, mais_vendidos (5) },
              "esta_semana": { ..., semana_passada_ate_o_mesmo_ponto },
              "este_mes": { ..., mes_passado_ate_o_mesmo_dia, por_hora, mais_vendidos (10), por_dia },
              "ultimos_30_dias": { faturamento, vendas, ticket_medio, mais_vendidos (15) } },
  "caixa": { "aberto": true, "aberto_desde": "19/12/2026 08:00", ..., "esperado_na_gaveta": 140 },
  "contas": { "a_pagar", "a_receber", "lista": { colunas, linhas, total, mostrando? } },
  "estoque_critico": { "total": 273, "colunas": [produto, quantidade, minimo], "linhas": [...],
                       "mostrando": 30, "observacao": "Os 30 mais críticos de 273, ..." },
  "ultimos_fechamentos": { "colunas": [quando, vendas, esperado, conferido, diferenca], "linhas": [...],
                           "ultimo_conferido_por_forma_de_pagamento": { ... } },
  "alertas_abertos": { "total": 69, "por_gravidade": { "alta", "media", "baixa" }, "mais_graves": [5 títulos] },
  "resumido_por_tamanho": [...]   // só quando o teto precisou resumir
}
```
Leitura que falhou vai como o texto "não foi possível ler agora" no lugar da parte. Listas vão como
`colunas` e `linhas`, sem repetir chaves. Forma de pagamento vai com o nome da tela (`rotuloMetodo`): o que
o estabelecimento deu (`rotulos_de_pagamento`), o do sistema ("pix" é "Pix") ou o derivado do id
(`custom_crédito_cielo_178...` é "Crédito Cielo"), cortado em 60; duas com o mesmo nome somam, nas vendas e
no último fechamento (ajuste 1). Com mais de 10 formas na janela, o período leva
`formas_de_pagamento_fora_da_lista` com quantas ficaram de fora.

## 7. Medida do pedido, antes e depois
Medido com `montarPedidoJarvas` e `caracteresDoPedido` (texto do `system`, das falas, dos dados, da
pergunta e do lembrete, sem as barras de escape do JSON), tokens estimados a 2,5 caracteres por token, para
cima. Preço do Haiku 5.5: US$ 0,10 por milhão de entrada e US$ 0,50 de saída; saída suposta de 700 tokens.
Fixo em todos: instruções com o guia 6.495 caracteres (cerca de 2.598 tokens, agora no cache) e lembrete
619.

| Pedido | Antes (216) | Depois (221) |
| --- | --- | --- |
| Típico (os dados da avaliação) | 7.930 caracteres, 3.172 tokens, bloco de 780 (só vendas de 30 dias, 1 aviso, 1 item de estoque) | 10.966 caracteres, 4.387 tokens, bloco de 3.761 (hoje, ontem, semana, mês, caixa, contas, estoque, fechamentos e avisos) |
| Dados no teto, primeira pergunta | 17.979 caracteres, 7.192 tokens (`tools/prototipos/jarvas-economico/critica/m3.mjs`: 20 avisos inteiros com 6.314 caracteres, 5 fechamentos com o nome, 30 itens de estoque) | 14.451 caracteres, 5.781 tokens, 20% menos, com todas as listas no máximo e 86 avisos abertos (bloco resumido pelo teto) |
| Pior caso garantido, sem histórico | sem teto (o nome do produto não tem limite no banco) | 16.169 caracteres, 6.468 tokens (bloco no teto de 8.000 e pergunta de 1.000) |
| Pior caso garantido, histórico cheio | sem teto | 28.169 caracteres, 11.268 tokens |

O teto de 8.000 do bloco é garantido pelo último passo, "só os totais" (ajuste 1): depois dele sobram só
números, textos de tamanho fixo e os nomes do estabelecimento e da pessoa, já cortados em 60 e limpos de
caractere de controle. Medido com todo texto no máximo e todo número com a maior escrita possível em JSON:
o pior bloco depois de todos os passos tem 4.796 caracteres (aspas, barra invertida ou emoji em todo
texto); com letras comuns, o passo 9 já basta (7.547). Antes do ajuste, o mesmo pior caso passava de
20 mil.

Em dinheiro: o típico vai de cerca de US$ 0,00067 para US$ 0,00079 por pergunta sem cache, porque o bloco
passou a levar o dado das perguntas de todo dia; com as instruções lidas do cache (pergunta a menos de 5
minutos de outra, de qualquer estabelecimento), cai para cerca de US$ 0,00056. No teto, de US$ 0,00107 para
US$ 0,00093. O pior caso, com o histórico cheio e a saída no teto de 4.096, fica em cerca de US$ 0,0032.
Leitura do banco por pergunta: antes, todos os produtos ativos e o estoque inteiro, só para dar nome a até
30 linhas (cerca de 42 KB no estabelecimento com 273 itens); agora, o retrato agregado, 5 fechamentos em
colunas e gravidade e título dos avisos.

Reproduzir: `JARVAS_SO_MEDIR=1 node scripts/jarvas-avaliacao.mjs` (depois; 27 pedidos, o típico em 10.966
caracteres e o maior em 10.581 tokens estimados) e `node
tools/prototipos/jarvas-economico/critica/m3.mjs` (antes, pela forma da 216). A contagem real sai na
máquina do dono (seção 10, passo 3), sem custo, com `JARVAS_SO_CONTAR=1`.

## 8. Critérios de aceite
L é `src/features/jarvas/regras/limiteJarvas.test.js`, C é `conversaJarvas.test.js`, G é
`src/lib/jarvasRetratoDoNegocioSqlGuard.test.js` e Cen1 a Cen10 são os blocos do cenário 112. Nenhum teste
chama a API. Os critérios 26 a 31 são do ajuste 1 da revisão (seção 14).

1. O dia é o do estabelecimento: às 23h04 de sábado em Brasília (02h04 UTC de domingo), hoje é 19/12, a
   venda das 22h conta em hoje e a das 21h30 de ontem em ontem; por hora sai 10h e 22h, nunca 13h e 1h.
   Prova: Cen1 ("às 23h04 de sábado em Brasília, hoje é sábado 19/12", "hoje soma a venda das 22h", "ontem
   fica com a venda das 21h30", "o dia a dia do mês no fuso", "por hora no fuso"); G "nenhum dia nem hora
   contado em UTC". **Visto falhando**: com a função mutada para o dia em UTC, o cenário reprovou em "1. às
   23h04 de sábado em Brasília, hoje é sábado 19/12".
2. O fuso é o do estabelecimento; inválido ou ausente cai em `America/Sao_Paulo`. Prova: Cen2; G "o fuso é o
   do estabelecimento"; L "o fuso é o do estabelecimento: em Manaus", "fuso inválido ou vazio".
3. Venda cancelada fora do faturamento, da contagem, do dia a dia, das formas de pagamento e dos mais
   vendidos; ela aparece só em `vendas_canceladas`. Prova: Cen1 ("deixa a cancelada de fora: R$ 150 em 2
   vendas", "sem o Pix da venda cancelada", "sem os itens da venda cancelada nem o item cancelado"); G
   "venda cancelada fica fora". **Visto falhando**: com o filtro de cancelada tirado, o cenário reprovou em
   "1. hoje soma a venda das 22h (01h UTC do dia seguinte) e deixa a cancelada de fora".
4. As janelas do Painel, com a comparação no mesmo tempo corrido, inclusive no fim de um mês mais longo
   que o anterior. Prova: Cen1 (comparações), Cen3 ("em 31/03 às 15h, o mês passado vai até 28/02 às 15h", a
   semana desde segunda); G "as janelas do Painel".
5. Formas de pagamento, salão e delivery, por hora, descontos, itens cancelados e vendas canceladas.
   Prova: Cen1; L "por forma de pagamento, por origem e por hora, com nomes legíveis" (com o nome da tela
   desde o ajuste 1).
6. O caixa aberto com fundo, dinheiro, reforços, retiradas e o esperado na gaveta igual ao que a retirada
   confere no banco; fechado diz só que está fechado; sessão fora do formato conta desde o começo do dia
   local. Prova: Cen4 (140, e a `registrar_movimento_caixa` recusa 140,01 com "A gaveta tem R$ 140,00"); G
   "o caixa usa a conta da gaveta do banco"; L "o caixa aberto com fundo".
7. Contas vencidas e da semana com a regra do Financeiro, só para a gerência; o caixa recebe vazio, e o
   contexto diz "não foi possível ler agora" em vez de zero. Prova: Cen5; G "contas só para a gerência"; L
   "contas vencidas e da semana", "contas sem permissão do cargo".
8. Estoque crítico com o nome, só produto ativo e da loja, do zerado à maior falta, até 30, com o total; o
   nome chega cortado em 60. Prova: Cen6; G "o estoque crítico já com o nome"; L "estoque crítico já com o
   nome, com o total quando a lista é cortada (A-4)", "nome de produto longo chega cortado".
9. O retrato é SECURITY INVOKER; visitante não chama; login sem estabelecimento e loja bloqueada pela
   mensalidade são recusados; a gerência da loja B não vê nada da loja A. Prova: Cen7; G "existe, é
   SECURITY INVOKER", "visitante sem login", "só dentro de um estabelecimento", "toda leitura filtra o
   estabelecimento além da RLS".
10. A `jarvas_resumo_vendas` continua existindo. Prova: Cen7; G "não apaga a jarvas_resumo_vendas".
11. A função de borda lê o retrato, e não mais o resumo antigo, todos os produtos nem o estoque inteiro; a
    data deixa de ser o instante em UTC. Prova: C "lê o retrato do negócio do banco".
12. Leitura que falha nunca vira zero: o retrato que falha devolve 503 e a pergunta volta; o banco sem a
    migration segue dizendo que não leu; fechamentos ou avisos que falham vão como "não foi possível ler
    agora"; o aviso à equipe leva só o nome da leitura e o código. Prova: C "confere o erro de cada
    leitura"; L "leitura do retrato do negócio" (4 casos), "leitura que falhou vai como falha", "banco sem o
    retrato", "aviso de leitura que falhou" (2 casos).
13. Data e hora local por extenso, com hoje e ontem prontos, atravessando mês e ano. Prova: L "leva data e
    hora local legíveis", "ontem atravessa o mês e o ano".
14. Avisos em contagem por gravidade e os 5 títulos mais graves, sem descrição. Prova: C "fechamentos sem
    nome nem o JSON inteiro, e alertas só com gravidade e título"; L "alertas resumidos" (3 casos).
15. Fechamentos sem id, nome nem cargo, com as formas de pagamento só do último; valor estranho vai vazio.
    Prova: L "fechamentos sem o nome de quem fechou" (3 casos), "o bloco não leva o nome de quem fechou".
16. Listas com o total quando cortadas, mais vendidos em lista. Prova: L "sem corte, a lista do estoque
    não diz que foi cortada", "mais vendidos em lista, sem chaves repetidas".
17. Textos cortados no servidor sem partir emoji; nome do estabelecimento e da pessoa também. Prova: L
    "textos cortados no servidor" (3 casos), "nome do estabelecimento e da pessoa também vêm cortados".
18. O bloco tem teto de 8.000 caracteres, para qualquer dado (critério 29); passando, resume primeiro o que
    menos faz falta e diz o que resumiu; o estoque crítico e as contas são dos últimos a encolher. Prova: L "com tudo no máximo",
    "com os dados do estabelecimento no máximo, o estoque crítico e as contas chegam inteiros" (visto
    falhando antes da reordenação: a lista de contas chegava com 5), "dentro do teto, o bloco passa sem
    mudança".
19. Cache só no bloco das instruções, igual para todo estabelecimento; nunca nos dados nem no topo. Prova:
    C "cache só nas instruções" (2 casos).
20. A leitura da resposta devolve o uso (entrada, saída, cache lido e gravado), também em fora do assunto,
    recusa, vazia e cortada; sem `usage`, zero sem quebrar. Prova: C "uso de tokens da resposta" (4 casos).
21. A resposta da função passa `restantes`, o limite menos as usadas, nunca negativo, e nulo sem a
    contagem do banco. Prova: L "restantes é o limite menos as usadas", "sem a contagem do banco"; C "a
    resposta devolve as perguntas que restam no dia".
22. A contagem de uso: o estabelecimento e o dia do banco e os tokens, nunca o texto; gravada só pelo
    servidor com a chave de serviço, sem segurar a resposta; tabela com RLS, RESTRICTIVE de isolamento,
    leitura só da gerência da própria loja, ninguém logado escreve; canal desconhecido e texto no lugar do
    código são recusados; tokens negativos contam zero. Prova: L "a contagem leva o estabelecimento e o
    dia do banco", "sem estabelecimento e dia do banco"; C "a contagem de uso é gravada pelo servidor"; G
    "a contagem de uso" (5 casos); Cen8.
23. Limpeza dos 90 dias só pelo servidor, recusando menos de 30, agendada no pg_cron quando ligado e sem
    derrubar a migration quando não. Prova: Cen9; G "a limpeza guarda 90 dias".
24. A avaliação monta um pedido válido para os 27 casos sem chave (`JARVAS_SO_MEDIR=1`), conta os tokens
    pela API sem cobrança (`JARVAS_SO_CONTAR=1`) e, na avaliação completa, imprime o uso de cada caso, o
    total, a maior saída, as respostas cortadas e o custo. Prova: `JARVAS_SO_MEDIR=1 node
    scripts/jarvas-avaliacao.mjs` (27 pedidos medidos, maior de 10.581 tokens estimados); C "medida do
    pedido e contagem de tokens" (4 casos, com fetch falso).
25. Mensagens do banco em português, sem travessão e sem emoji; a migration termina com `vigia_aceitar` e
    aplica duas vezes sem erro. Prova: G "frases", "termina aceitando a referência do vigia"; reaplicada
    duas vezes no banco do cenário (seções 12 e 14).
26. Duas formas de pagamento com o mesmo nome somam, nunca uma apaga a outra: a forma personalizada com o
    nome de uma do sistema ("pix" R$ 100 e "custom_pix_..." R$ 40 dão "Pix" R$ 140), a forma apagada e criada
    de novo com o mesmo nome, nas vendas e no último fechamento; valor que não é número não apaga o que é.
    Prova: L "forma personalizada com o nome de uma do sistema soma com ela", "forma apagada e criada de
    novo", "nos fechamentos também", "nos fechamentos, valor que não é número". **Visto falhando**: saía
    `{"pix": 40}` e `{"crédito cielo": 50}`.
27. O nome de cada forma de pagamento é o mesmo da tela (`rotuloMetodo`): o que o estabelecimento deu,
    inclusive depois de renomear (o id não muda), o do sistema e o derivado do id; nome de propriedade do
    JavaScript não some. Prova: L "forma renomeada aparece com o nome que o estabelecimento deu", "o nome é
    o mesmo que a tela mostra", "o nome dado pelo estabelecimento chega cortado e limpo", "uma forma com
    nome de propriedade do JavaScript não some"; Cen10 ("os nomes que o estabelecimento deu às formas",
    "o nome que a loja B deu às formas dela não vai para a loja A", "metodos_custom fora do formato");
    G "os nomes que o estabelecimento deu às formas de pagamento vêm junto". **Visto falhando**: o nome era
    "pix" e "crédito cielo", e o renomeado ia com o nome antigo.
28. O retrato devolve o id inteiro de cada forma de pagamento e quantas houve na janela; o contexto diz à IA
    quantas ficaram fora da lista de 10. Prova: Cen10 ("o id da forma de pagamento vem inteiro (80
    caracteres)", "a lista vai até 10 formas ... e diz que houve 11", "sem venda na janela, zero formas"); G
    "as formas de pagamento vão pelo id inteiro"; L "mais formas na janela do que na lista". **Visto
    falhando**: o cenário reprovou em "10. o id da forma de pagamento vem inteiro".
29. O teto de 8.000 vale para qualquer dado: com todo texto no máximo em letras comuns, aspas, barra
    invertida, emoji, caractere de controle e controle com aspas, e todo número com a maior escrita em JSON,
    o bloco cabe e guarda os totais de hoje, do mês, do caixa, do estoque, dos avisos e das contas. Prova: L
    "com todo texto no máximo em ..." (6 casos). **Visto falhando**: 10.016, 12.369, 21.781 e 17.121
    caracteres.
30. Os dois passos novos só entram quando os anteriores não bastam: com os dados reais no máximo, nenhum
    entra; com letras comuns no extremo, "só os totais" não entra. Prova: L "com os dados reais no máximo,
    nenhum dos dois passos novos entra", "o último recurso (só os totais) não entra quando cortar nomes e
    listas já basta".
31. Caractere de controle e metade de emoji solta saem de todo texto cortado no servidor. Prova: L "tira
    caractere de controle". **Visto falhando**: "Pão  de queijo" com os controles no meio.

## 9. Edge cases
- **Venda depois da meia-noite UTC e antes da meia-noite local** (21h a 23h59 em Brasília): é de hoje.
- **Fuso diferente** (Manaus, uma hora a menos): as janelas andam com o fuso; às 0h30 de Brasília ainda é o
  dia anterior em Manaus.
- **Fuso inválido** na config do delivery, ou estabelecimento sem config: `America/Sao_Paulo`.
- **Dia 31 contra um mês de 28 dias**: o mês passado vai até o último dia que existe, na mesma hora.
- **Domingo**: a semana começa na segunda anterior (`isodow`).
- **Sem venda nenhuma**: zero e listas vazias, nunca nulo.
- **Venda cancelada no dia seguinte**: conta em `vendas_canceladas` pela hora do cancelamento
  (`cancelada_em`), e sai do faturamento do dia em que foi feita.
- **Item cancelado de uma venda que ficou**: fora dos mais vendidos, contado em `itens_cancelados`.
- **Venda em dinheiro com troco** (pagou 60 numa de 50): na gaveta conta 50; nas formas de pagamento, como
  no Relatório, conta o que foi registrado.
- **Sessão do caixa gravada fora do formato** (`"now"`): o esperado conta desde o começo do dia local, como
  a retirada; `aberto_desde` vai nulo.
- **Fundo gravado como texto** (`"100"`): lido como número, como o app lê.
- **Conta sem vencimento**: fora das vencidas e da semana.
- **Produto inativo no mínimo**: fora do estoque crítico.
- **Mínimo zero e quantidade zero**: entra como zerado.
- **Nome de produto com 5 mil caracteres** ou com instrução escondida: chega cortado em 60 e dentro do
  bloco de dados, que as instruções mandam ler como dado.
- **Mais de 300 avisos abertos**: o total é o da contagem do banco; a gravidade é contada nos 300 mais
  recentes, e o bloco diz isso (`gravidade_contada_nos_mais_recentes`).
- **Mensalidade bloqueada**: o retrato recusa e a pergunta volta com "Não consegui ler os números do
  estabelecimento agora"; na prática a tela de assinatura bloqueada vem antes.
- **Banco sem a migration e função nova publicada**: a pergunta é respondida sem os números ("não foi
  possível ler agora"), a equipe é avisada uma vez por minuto, e a contagem de uso fica sem gravar, sem
  aviso.
- **A API respondeu sem `usage`**: grava a pergunta paga com zero tokens.
- **Banco com a versão antiga da `jarvas_consumir_pergunta`** (sem estabelecimento e dia): `restantes`
  sai do limite e das usadas; a contagem de uso não grava (não sabe o dia contado).
- **Dois isolates gravando a contagem ao mesmo tempo**: o `INSERT ... ON CONFLICT DO UPDATE` soma os dois.
- **Mais de 200 códigos de pergunta pronta num dia**: o 201º em diante deixa de ser listado, os
  contadores seguem.
- **Forma de pagamento apagada e criada de novo com o mesmo nome** (ajuste 1): as vendas antigas guardam o
  id antigo, cujo nome sai do id; o novo tem o nome do estabelecimento; os dois são o mesmo nome na tela e
  somam no que vai à IA.
- **Forma personalizada renomeada**: o id não muda; a IA usa o nome novo, como a tela.
- **Forma personalizada com o nome de uma do sistema** (só se criada antes de a tela recusar o nome
  repetido, ou apagada e recriada): soma com a do sistema.
- **Mais de 10 formas de pagamento na janela**: vão as 10 que mais entraram e `formas_de_pagamento_fora_da_lista`.
- **Id de forma com mais de 60 caracteres** (nome com mais de 39 letras): vem inteiro do banco; o nome que
  vai à IA é cortado em 60.
- **`metodos_custom` fora do formato** (objeto em vez de lista, item sem id em texto ou sem nome): os itens
  fora do formato são ignorados, e o nome sai do id.
- **Texto com caractere de controle** (nome de produto, de forma de pagamento, título de aviso): o
  caractere sai; o JSON o escaparia em 6 caracteres.

## 10. Ordem segura de publicação
1. **A 216 entra antes** (esta rodada nasce dela). Depois, mesclar esta rodada na `main`. O app não muda
   nesta rodada (o deploy da Vercel leva só a documentação), então o deploy do app antes da migration é
   seguro.
2. **Aplicar a migration `20270221_jarvas_retrato_do_negocio.sql` em produção**, com o autorizo do dono.
   Ela só acrescenta: a função publicada continua chamando a `jarvas_resumo_vendas`, que fica. Conferir
   só lendo: a função existe e não é SECURITY DEFINER (`prosecdef = false`), a tabela tem RLS e as duas
   regras, `jarvas_contar_uso` e `limpar_jarvas_contagem_de_uso` só com `service_role`, e o agendamento
   `limpar-jarvas-contagem-de-uso` em `cron.job`.
3. **Avaliação com a chave, na máquina do dono, ANTES de publicar a função**:
   `JARVAS_SO_CONTAR=1 ANTHROPIC_API_KEY=... node scripts/jarvas-avaliacao.mjs` (conta os tokens, de
   graça) e `ANTHROPIC_API_KEY=... node scripts/jarvas-avaliacao.mjs` (27 perguntas, perto de um
   centavo de dólar). Esperado: 27 de 27, com as 19 da 216. Guardar o uso impresso: ele refaz as tabelas de
   custo e define o `max_tokens` (cerca de 3 vezes a maior saída). Se errar alguma, não publicar.
4. **Publicar a função**, só com o passo 3 em 27 de 27 e o passo 2 aplicado: `supabase functions deploy
   jarvas-assistente --no-verify-jwt`. Com o autorizo do dono.
5. Uma pergunta de verdade com um gerente de um estabelecimento de teste: "Quanto vendi hoje?" depois das
   21h, "Quanto tem na gaveta?" e "O que vence esta semana?", conferindo com o Painel, a janela da gaveta e
   o Financeiro; e uma linha nova em `jarvas_contagem_de_uso` com os tokens.
6. **Depois do passo 4 no ar**, numa migration seguinte (com a 217 ou depois): apagar a
   `jarvas_resumo_vendas`.

Voltar atrás: publicar a função anterior. A migration pode ficar (só acrescenta).

## 11. O que o integrador acrescenta
- **`scripts/cenarios-banco/rodar.sh`**: `20270221_jarvas_retrato_do_negocio` no fim da lista de
  reaplicação (depois da `20270220_jarvas_trilha_de_eventos` da rodada 220). Conferido à mão: aplica duas
  vezes sem erro no banco do cenário.
- **`supabase/schema.sql`**: sem estes dois trechos, o `schemaSqlGuard` reprova 2 casos ("descreve toda
  tabela criada por migration" e "descreve toda tabela isolada por tenant"). Conferido: com eles, os 4
  casos do guarda passam.
  - antes do bloco "Cadastro de cardápio pelo Jarvas" (20270218):
    ```sql
    -- ── Contagem de uso do Jarvas, 20270221_jarvas_retrato_do_negocio.sql
    -- Por estabelecimento e por dia (rodada 221, decisão 053): perguntas resolvidas
    -- pelo menu, pela sugestão, recusadas e pela IA, o código das perguntas prontas
    -- tocadas e os tokens de entrada, saída e cache. Nunca o texto da pergunta. RLS
    -- ligada, leitura só de gerente e admin, RESTRICTIVE de isolamento; ninguém
    -- logado escreve: só jarvas_contar_uso (servidor) grava e
    -- limpar_jarvas_contagem_de_uso (pg_cron, 90 dias) apaga.
    CREATE TABLE public.jarvas_contagem_de_uso (
      tenant_id             uuid        NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
      dia                   date        NOT NULL,
      pelo_menu             integer     NOT NULL DEFAULT 0 CHECK (pelo_menu >= 0),
      pela_sugestao         integer     NOT NULL DEFAULT 0 CHECK (pela_sugestao >= 0),
      recusadas             integer     NOT NULL DEFAULT 0 CHECK (recusadas >= 0),
      pela_ia               integer     NOT NULL DEFAULT 0 CHECK (pela_ia >= 0),
      perguntas_prontas     jsonb       NOT NULL DEFAULT '{}'::jsonb,  -- { codigo_da_pergunta: vezes }, até 200 códigos e 16 KB
      tokens_entrada        bigint      NOT NULL DEFAULT 0 CHECK (tokens_entrada >= 0),
      tokens_saida          bigint      NOT NULL DEFAULT 0 CHECK (tokens_saida >= 0),
      tokens_cache_lidos    bigint      NOT NULL DEFAULT 0 CHECK (tokens_cache_lidos >= 0),
      tokens_cache_gravados bigint      NOT NULL DEFAULT 0 CHECK (tokens_cache_gravados >= 0),
      atualizado_em         timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (tenant_id, dia)
    );
    ```
  - na lista de funções, antes da linha da `relatorio_vendas`:
    ```sql
    -- jarvas_retrato_do_negocio(p_agora timestamptz, p_limite_produtos int, p_limite_estoque int) → 20270221
    --   (SECURITY INVOKER, a RLS de quem chama vale: o retrato do negócio no fuso do estabelecimento e sem
    --    venda cancelada, com hoje, ontem, semana e mês contra as comparações do Painel, por forma de
    --    pagamento (pelo id inteiro, com quantas houve e os nomes que o estabelecimento deu), origem e hora,
    --    o caixa com o esperado na gaveta, as contas vencidas e da semana (só gerência) e o estoque crítico
    --    com o nome; recusa sem estabelecimento e com a mensalidade bloqueada.
    --    O assistente do Jarvas e as perguntas prontas da rodada 217 leem daqui. Formato em
    --    specs/jarvas-numeros-certos.md. A jarvas_resumo_vendas acima sai depois do deploy da função nova.)
    -- jarvas_contar_uso(p_tenant uuid, p_dia date, p_canal text, p_pergunta text, p_tokens_*) → 20270221
    --   (só service_role; soma na jarvas_contagem_de_uso; código da pergunta pronta só no menu e na sugestão)
    -- limpar_jarvas_contagem_de_uso(p_dias int)                 → 20270221 (só service_role; pg_cron às 7h40 UTC)
    ```
- **`docs/03_REGRAS_DE_NEGOCIO/JARVAS.md`**: a linha da fase 5 em "Estado da Implementação" ainda diz que a
  função "agrega vendas 30d/estoque/fechamentos/insights"; agora é o retrato do negócio (a seção nova desta
  rodada já explica).
- **Notas de atualização** (sugestão): "O Jarvas passa a contar o dia no horário do seu estabelecimento,
  deixa as vendas canceladas de fora e responde quanto tem na gaveta, quanto entrou no Pix, o que vence
  esta semana e como está a semana contra a passada. Quando não consegue ler os números, ele avisa em vez
  de dizer zero." E, como interno: "Contagem de uso do Jarvas por dia, sem o texto das perguntas.".
- **Backlog**: no raio-x do Jarvas, A-1, A-2, A-3, A-4, A-6, A-9 e S-11 resolvidos; A-8 e S-2 com a parte do
  servidor resolvida (a tela é da 217 e o motor da 219).
- **Pendência do dono**: aplicar a migration, rodar a avaliação com a chave (contagem e completa) e
  publicar a função, na ordem da seção 10.

## 12. Resultado da construção (2026-12-21)
- Lint limpo. Build limpo.
- Suíte: 8.091 passaram e 2 reprovaram, ambos do `schemaSqlGuard`, que pede a tabela nova no
  `supabase/schema.sql` (arquivo da integração, seção 11; com o trecho, passa).
- Cenários com a migration: 1.566 conferências passaram, 0 falharam (56 do cenário 112). A migration
  reaplicada duas vezes sem erro no mesmo banco (o pg_cron não está no banco do cenário, então só avisa).
- Vistos falhando antes, pelo motivo certo: os testes das regras puras e o guarda SQL nasceram antes do
  código (construção interrompida, commit de trabalho 5d14615e); o cenário 112 com a função mutada para o
  dia em UTC reprovou em "1. às 23h04 de sábado em Brasília, hoje é sábado 19/12" e, com o filtro de venda
  cancelada tirado, em "1. hoje soma a venda das 22h ... e deixa a cancelada de fora"; com a migration
  fora, o cenário 112 não monta (a tabela da contagem não existe). O teste da ordem do teto reprovou antes
  da reordenação (a lista de contas chegava com 5).

## 13. Resíduos
- **Os tokens são estimativa até a avaliação com a chave.** 2,5 caracteres por token; o Haiku 5.5 pode
  contar diferente. O número real sai do passo 3 da seção 10 e da própria contagem de uso.
- **O retrato fica lento com volume grande, por causa da RLS, e não por falta de índice** (corrigido no
  ajuste 1; a construção dizia, errado, que faltava o índice por `(tenant_id, at)`). O índice composto
  `vendas_tenant_at_idx (tenant_id, at DESC)` existe desde a `20261201_indices_tenant_id.sql`. A revisão
  mediu num Postgres próprio, com 300 mil vendas por estabelecimento em um ano (cerca de 820 por dia), em
  transação desfeita depois: o retrato levou 9,1 s como gerente (`authenticated`, com a RLS) e 0,68 s sem a
  RLS; a `relatorio_vendas` de 30 dias levou 5,6 s no mesmo banco. O custo é a RLS avaliada linha a linha.
  Fica abaixo do `statement_timeout` de 15 s do `authenticated`, mas a 217, que chama o retrato a cada
  toque no menu, mede como `authenticated`, com as regras de assinatura e de isolamento ligadas, num
  cenário local com volume sintético (nunca em produção), e decide o que fazer com esse gargalo.
- **A `jarvas_resumo_vendas` ainda existe** e soma venda cancelada no dia UTC; só a função publicada antiga
  a usa. Sai numa migration depois do passo 4 da seção 10.
- **O motor de avisos ainda soma venda cancelada** (S-2, parte do app): rodada 219.
- **A contagem do menu, da sugestão e da recusa** depende de um caminho do servidor que a 217 cria: a
  `jarvas_contar_uso` só aceita `service_role`, de propósito (o aparelho não pode inflar a contagem de
  outra loja nem escrever texto ali).
- **O dia da contagem e da limpeza é o de Brasília**, como o da `jarvas_consumir_pergunta`; com
  estabelecimento em outro fuso, a contagem do dia e o limite mudam de dia à meia-noite de Brasília.
- **No limite extremo de dados** (todas as listas no máximo, nomes compridos e dezenas de avisos), o teto
  do bloco reduz o estoque crítico a 10 linhas, sempre com o total e a observação; só acontece quando todo
  o resto já foi resumido. Com todo texto no máximo e cheio de aspas, emoji ou números enormes (ajuste 1),
  os nomes caem para 30 letras e as listas para 5 linhas, e no último caso ficam só os totais: o bloco cabe,
  mas a IA responde sem as listas.
- **O último fechamento leva até 10 formas de pagamento**, sem dizer quantas ficaram de fora; um fechamento
  com mais de 10 formas conferidas é raro, e a revisão não pediu.
- **O cache das instruções** depende do mínimo de 512 tokens do Haiku 5.5 (referência da API, a conferir na
  documentação) e de outra pergunta paga chegar a menos de 5 minutos; o ganho aparece em
  `tokens_cache_lidos`.
- **`restantes` ainda não aparece na tela** (rodada 217).
- **Mensalidade bloqueada vira "não consegui ler os números"**, e não uma frase sobre a mensalidade; a tela
  de assinatura bloqueada vem antes, então só acontece com a aba aberta no momento do bloqueio.

## 14. Ajuste 1 da revisão (2026-12-21)
A revisão independente da construção pediu um ponto obrigatório e três menores. Os quatro foram
confirmados no código e corrigidos; nenhum foi contestado.

**Obrigatório: o resumo das formas de pagamento perdia valores.** Confirmado: em `periodoParaJarvas` e em
`formasDePagamento` a chave era o nome tirado do id e o código fazia `pagamentos[nome] = total`. Com
`por_metodo` `[pix 100, custom_pix_1783529650712 40]` saía `{"pix": 40}`; nos fechamentos,
`{custom_crédito_cielo_1700...: 50, custom_crédito_cielo_1790...: 70}` virava `{"crédito cielo": 70}`.
Correção:
- `somarPorNome` junta os valores pelo nome que vai à IA, num `Map` (um nome como "__proto__" não some);
  valor que não é número não apaga o que é.
- O nome é o da tela, a mesma regra de `rotuloMetodo` (`src/utils/pagamentos.js`): o que o estabelecimento
  deu, depois o do sistema, depois o derivado do id com as iniciais maiúsculas. O teste compara as duas
  funções com 14 ids, com e sem nomes do estabelecimento, para não divergirem.
- O nome do estabelecimento vem do retrato (`rotulos_de_pagamento`, de `config.metodos_custom`, SECURITY
  INVOKER, filtrado pelo estabelecimento do login, até 100, nome em 60). A forma renomeada passa a ir com o
  nome novo. Uma leitura a mais dentro da mesma função, em vez de outra chamada da função de borda; a 217
  também recebe os nomes.
- A avaliação ganhou o caso "forma de pagamento recriada com o mesmo nome" (R$ 215,50 do id antigo e R$
  124,50 do novo, esperado R$ 340,00).

**Menor: o teto de 8.000 não era garantido.** Confirmado: depois dos 8 passos, o bloco ficava como estava;
no pior caso medido aqui passava de 20 mil (caractere de controle) e de 12 mil (aspas, emoji). Correção:
- `cortarTexto` tira caractere de controle e metade de emoji solta.
- Dois passos novos no fim: "nomes em 30 letras e as listas que restaram em 5 linhas" (os mais vendidos, a
  lista de contas, o estoque crítico, os nomes das formas de pagamento, somando os que ficarem iguais, e os
  avisos mais graves em 3) e "só os totais, sem as listas".
- Depois do último, sobram só números, textos de tamanho fixo e os dois nomes já cortados; o pior caso,
  com todo texto no máximo e todo número com a maior escrita em JSON, fica em 4.796 caracteres. Teste com
  seis tipos de texto (seção 8, critério 29). A tabela da seção 7 e `capacidade-e-custos.md` agora
  descrevem um limite que o código cumpre.

**Menor: o resíduo do índice estava errado.** Confirmado: `vendas_tenant_at_idx (tenant_id, at DESC)` existe
desde a `20261201_indices_tenant_id.sql`. O resíduo da seção 13 foi reescrito com a medida da revisão (9,1 s
com a RLS e 0,68 s sem ela, para cerca de 820 vendas por dia em um ano) e o pedido para a 217 medir como
`authenticated`. Não foi refeita a medição: ela é da revisão, e esta rodada não mudou o custo das janelas
(a lista de formas de pagamento virou um passo agrupado usado duas vezes, para a lista e para a contagem).

**Menor: o id da forma de pagamento chegava cortado, e a 11ª sumia.** Confirmado: `left(p.metodo, 60)` e
`LIMIT 10` sem o total. Correção: o retrato agrupa pelo id inteiro (o corte em 60 do que vai à IA já é
feito em `nomeDoMetodo`), devolve `formas_de_pagamento` (quantas houve na janela) em cada período completo,
e o contexto diz `formas_de_pagamento_fora_da_lista` quando passa de 10. O formato continua na versão 1:
nada dele chegou à produção.

**Território.** Mudaram só a migration 20270221, o cenário 112, a guarda SQL, `limiteJarvas.ts`, o teste
dele, a avaliação, este spec, a seção da rodada em `JARVAS.md` e `capacidade-e-custos.md`.
`jarvas-assistente/index.ts` e `conversaJarvas.ts` não precisaram mudar: o contexto continua montado por
`montarContextoJarvas` a partir do retrato. Instruções, guia, lembrete e as 19 perguntas da 216 não mudaram.

**Visto falhando antes, pelo motivo certo.** 19 casos de `limiteJarvas.test.js` reprovaram antes da
correção (nome derivado do id, valor apagado, controle no texto, teto estourado em 10.016, 12.369, 21.781 e
17.121 caracteres); os 2 casos novos da guarda SQL reprovaram com a migration antiga; o cenário 112
reprovou em "10. o id da forma de pagamento vem inteiro (80 caracteres)".

**Resultado.** Lint limpo. Build limpo. Suíte: 8.111 passaram e 2 reprovaram, os mesmos dois do
`schemaSqlGuard`, que pedem a tabela nova no `supabase/schema.sql` (seção 11, com o integrador). Cenários:
1.572 conferências passaram, 0 falharam (62 do cenário 112, 6 delas novas). A migration aplicada duas vezes
sem erro no banco do cenário, e a função continua SECURITY INVOKER. `JARVAS_SO_MEDIR=1 node
scripts/jarvas-avaliacao.mjs`: 27 pedidos válidos, o típico em 10.966 caracteres e o maior em 10.581 tokens
estimados.
