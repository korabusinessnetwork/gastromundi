# Rodada 219: avisos do Jarvas que valem a pena (um aviso por situação, sem o cardápio inteiro zerado, e o alerta de acabou agora chegando quando o caixa vende)

## 1. Escopo
O sino do Jarvas virou ruído. Em produção, "Ruptura de estoque: 273 produto(s) zerado(s)" foi gravado 13 vezes, com
86 avisos abertos e nenhum lido. Esta rodada fecha a frente 1 do raio-x do Jarvas de 2026-12-20 (achados M-1, M-2,
S-4, M-9, E-2, M-3, M-6, M-5 e S-2 na parte do motor, M-7, M-8 e E-4, M-10, M-11, M-12, E-6, M-13 e S-9 na parte do
motor), com as decisões do dono do mesmo dia:

- **Estoque não controlado, automático (M-1).** Controla estoque o produto que já teve entrada de nota, contagem,
  ajuste ou importação (`estoque_entradas` e `estoque_ajustes`) e o subproduto marcado "controla estoque". O resto
  sai de sem estoque, estoque baixo, previsão de ruptura e venda sem estoque. Sem nenhum produto controlado, o
  Jarvas mostra um convite para começar a acompanhar o estoque (informativo, único, que se atualiza).
- **Um aviso por situação (M-2, S-4, M-9, E-2).** Chave estável por situação, sem o dia; o aviso aberto é
  atualizado em vez de duplicado; executado ou descartado seguram por um prazo; a situação que some fecha o aviso
  aberto sozinha; e um índice único parcial no banco garante um aberto por chave (a corrida entre dois aparelhos).
  A migration fecha as cópias abertas repetidas de hoje.
- **Os avisos que ficam (decisão 2).** Sem estoque, estoque baixo, previsão de ruptura, diferença de caixa (por
  fechamento, mais a recorrência por operador), contas vencidas e cancelamentos por operador. Produto em alta,
  produto em queda e previsão de faturamento viram um resumo da semana, no máximo um por semana.
- **Alertas imediatos de qualquer cargo (M-3).** Venda sem estoque, estoque no mínimo e baixa recusada vão pela
  função `jarvas_registrar_alerta_estoque`, que aceita qualquer cargo do estabelecimento, só com os tipos
  conhecidos e o texto montado no banco. O INSERT livre continua só da gerência.
- **Cancelamentos pela fonte de verdade (M-8, E-4 caminho a).** A conta sai de `vendas` (cancelada, quem cancelou,
  quem autorizou) e do arquivo da comanda cancelada com a senha (`comandas_arquivadas`), e passa a contar a venda
  já paga cancelada. Deixa de ler o evento `pedido.cancelado`, que o navegador gravava.
- **Contas vencidas pela data (M-10)**, **venda cancelada fora de tudo no motor (M-5, S-2)**, **previsão de
  faturamento com a semana zerada (M-7)**, **a regra única do estoque no motor (M-11)**, **todos os fechamentos e a
  recorrência (M-12)**, **a repetição sem baixar o JSON de todos os avisos (M-6)**, **a recusa do evento relatada
  (E-6)** e **os comentários corrigidos (M-13)**.

## 2. Fora de escopo
- O painel do sino (`src/components/shared/JarvasPanel.jsx`): é da rodada 217 (permissão Jarvas e menu de
  perguntas). Ele continua listando "novo" e "lido" e não precisou mudar; os resíduos para ele estão no fim.
- As Edge Functions (`jarvas-assistente`, rodada 216) e a `jarvas_resumo_vendas` (a parte de servidor do S-2:
  `NOT cancelada` e o fuso do estabelecimento ficam para outra rodada).
- O schema de `products`, `estoque` e `jarvas_eventos` (rodada 220). O E-8 (o que acontece sem internet não vira
  evento) deixa de importar para o motor, que não lê mais evento nenhum.
- `src/app/CoordenacaoDaCarga.jsx` (quem chama o motor): sem mudança. O motor continua rodando quando a carga
  termina, no máximo a cada 6 horas por aparelho; não virou periódico nem foi para o servidor (pg_cron), que era a
  primeira sugestão do M-3. Os alertas imediatos cobrem o intervalo, agora para qualquer cargo.
- O cancelamento de item, isolado, na conta dos cancelamentos por operador (só comanda inteira e venda paga).
- Delivery, notas de atualização, backlog, `scripts/cenarios-banco/rodar.sh` e `supabase/schema.sql` (integração).
- Aplicar a migration no Supabase: com o dono.

## 3. Origem e decisões que este item honra
- Raio-x do Jarvas de 2026-12-20, frente 1, com os achados confirmados por verificador adversarial.
- Decisões do dono de 2026-12-20: (1) estoque não controlado automático, com o convite; (2) a lista dos avisos que
  ficam e o resumo da semana; (3) a gravação dos alertas imediatos para qualquer cargo, sem abrir o INSERT livre.
- CLAUDE.md: intuitividade (o aviso diz o que aconteceu, quanto e qual a ação), sem travessão nem emoji no texto de
  tela (também no texto montado no banco), TDD, segurança multi-estabelecimento (RLS, `tenant_atual_id`,
  `search_path` fixo, `IS NOT TRUE`), organização por domínio, `vigia_aceitar` no fim da migration.
- Decisões tomadas aqui:
  - **O que é "controlado", literalmente como o dono decidiu**: trilha em `estoque_entradas` ou `estoque_ajustes`.
    Saldo maior que zero não conta: a devolução da venda cancelada põe saldo em produto que nunca foi controlado
    (`entrada_estoque`), e contar isso traria o ruído de volta. Consequência medida em produção: a 70a98f27 tem 11
    produtos com saldo lançado antes da trilha existir (antes da 20270211) e nenhuma contagem; eles saem dos avisos
    até uma contagem. O convite conta esses produtos e diz que contar basta (resíduo 1).
  - **O convite**: tipo sugestão, severidade info, visibilidade estratégica (é decisão de gerência), título
    "Comece a acompanhar o estoque", ação "Abrir o estoque". Único: aceito ou descartado, não volta.
  - **Os prazos de espera**: situação que dura (estoque, previsão, contas vencidas, recorrência no caixa), 7 dias,
    porque a compra de um restaurante é semanal: quem descartou "sem estoque: Coca e Suco" não quer a mesma frase
    amanhã, e se ninguém repôs em uma semana o lembrete volta uma vez. Produto novo na situação fura o prazo na
    hora. Fato (a diferença de um fechamento, os cancelamentos de uma semana): para sempre enquanto nada mudar, e o
    cancelamento novo na mesma semana fura a espera (ajuste 1). Convite: para sempre. Alertas
    imediatos por produto (no banco): 24 horas, porque são de evento, e uma venda nova sem estoque no dia seguinte
    é notícia; o aviso de situação do motor cobre o resto. Na baixa recusada, que o banco não confere, e na venda
    sem estoque, de que ele confere só o saldo zerado, as 24 horas seguram só quem a relatou (ajuste da revisão de
    segurança, B-1, e segundo ajuste da revisão); no aviso agrupado da loja, só quem passou do próprio limite
    (terceiro ajuste da revisão).
  - **Dois status do próprio Jarvas** na CHECK: `resolvido` (a situação sumiu e o motor fechou) e `substituido`
    (cópia repetida fechada em favor da mais recente). Não são de gente e não seguram a próxima vez. `status_por`
    fica "Jarvas".
  - **O aviso atualizado mantém o `created_at`**: o painel mostra há quanto tempo a situação existe ("Sem estoque"
    há 10 dias é informação); volta a "novo" quando a situação ganha item novo.
  - **A chave dos cancelamentos é a semana do cancelamento mais recente** (sugestão do E-2): a conta é dos últimos 7
    dias, e sem cancelamento novo nem o dia seguinte nem a virada da semana geram outro aviso. Com cancelamento novo
    na semana seguinte, o aviso novo (que conta os mesmos cancelamentos da janela) substitui o aberto da semana
    anterior do mesmo operador.
  - **O resumo da semana** junta faturamento previsto, produto em alta e em queda num aviso só, com a chave da
    semana ISO no fuso do estabelecimento, e não é atualizado depois de gravado ("no máximo uma vez por semana").
    Fica um aberto por vez: o da semana nova substitui o da anterior (ajuste 1).
  - **A previsão de faturamento (M-7)** divide pelas 4 semanas fechadas, com a semana zerada contando, e diz quantas
    tiveram venda. O estabelecimento que começou a vender há menos de 4 semanas divide pelas semanas desde a
    primeira venda, para a casa nova não ler um previsto pela metade. Pede pelo menos 2 semanas.
  - **A diferença de caixa (M-12)**: cada fechamento da última semana com a sua chave; recorrência com 3
    fechamentos do mesmo operador em 30 dias, somando falta e sobra. Texto em português de caixa: "Falta de R$ 10,00
    no fechamento do caixa", quem fechou, quando, esperado e contado.
  - **Contas vencidas (M-10)**: a marcada `vencido` ou a `previsto` com vencimento antes de hoje (a conta de
    `marcarVencidos`), separando a pagar e a receber no texto.
  - **A função dos alertas imediatos** aceita admin, gerente, caixa e garçom com cadastro ativo no estabelecimento
    e a mensalidade em dia; lê o nome do produto e do operador no banco; confere o saldo (a venda sem estoque só
    com o saldo zerado, o mínimo só com o saldo no mínimo); ignora o item não controlado (menos a falha sistêmica,
    que é do sistema); guarda o erro técnico só no diagnóstico, até 200 letras; e grava com `ON CONFLICT DO
    NOTHING` no índice. Na baixa recusada, que ela não tem como conferir, e na venda sem estoque, de que ela
    confere só o saldo zerado, a repetição é por pessoa; na baixa recusada de um item, o caixa e o garçom têm
    limite por hora, e o que passa dele entra no aviso agrupado da loja, com o item, a quantidade e o nome de cada
    relato, em vez de sumir; no agrupado, os itens de cada pessoa contam no limite dela pela hora em que cada um
    entrou, e um relato por vez no estabelecimento passa pela conta do limite (ajuste da revisão de segurança e
    segundo, terceiro e quarto ajustes da revisão).
  - **A leitura do que é controlado** é outra função, `SECURITY INVOKER`: não abre nada que a pessoa já não lesse
    (o caixa recebe a lista vazia de produtos, e o motor nem roda para ele). Com o banco antes da migration, o motor
    lê a trilha direto (até 1000 linhas de cada, a mais recente primeiro), sem os subprodutos.
  - **Cancelamentos lidos direto das tabelas**, sem função nova: a gerência já lê `vendas` e `comandas_arquivadas`
    (regras de produção conferidas por leitura), e o relatório de cancelamentos já usa o mesmo filtro
    (`dados->>status = 'cancelada'`). Funciona com o banco antes e depois da migration.
  - **A repetição lê três listas simples em paralelo** (os abertos, os resolvidos desde o prazo e o convite), só com
    a chave, a lista de ids e o texto, e não um `or` com caminho de JSON que nenhum código do projeto exercita.
  - **As cópias do formato antigo.** A migration mantém aberta, de cada situação, a cópia que já tem a chave
    estável (é a do motor novo, porque o app é publicado antes), e só sem ela renomeia a mais recente; assim
    reaplicar com o índice criado também não tropeça nele. Depois da migration, uma aba que ainda não atualizou
    (o app avisa a versão nova e espera o toque) pode gravar a situação com o dia na chave, que o índice aceita: o
    motor novo fecha essas cópias como `substituido` na análise seguinte.
  - **O detalhe com teto (M-6)**: o aviso guarda até 200 ids (para saber se há item novo), até 50 itens com nome e o
    total; a ação não carrega mais a lista de ids (nenhuma tela de destino a lia). `buscarInsights` (o painel)
    deixa de trazer `origem`.
  - **E-6**: `emitirEvento` olha o `{ error }`; a recusa que não é de rede vai para o relato de falhas uma vez por
    sessão para cada tipo de evento e código, só com o código e a mensagem, sem o payload nem o `details`.
  - **Onde discordei da correção sugerida**: o M-3 sugeria levar as regras para o servidor com pg_cron; ficou para
    depois (é mudança de arquitetura que mexe em quem chama o motor, fora do território), e a função de gravação
    por qualquer cargo resolve o efeito mais grave apontado (o "Estoque não descontado" perdido quando o caixa
    vende). O M-1 sugeria um sinal explícito em `products`; o dono decidiu o automático, e `products` é da rodada
    220. O S-2 pedia o fuso fixo de São Paulo no resumo do servidor; o verificador já apontou que deve ser o do
    estabelecimento, e no motor tudo usa o fuso do estabelecimento (`hojeLocalISO`, `diaLocalISO`).

## 4. Arquivos afetados
- `supabase/migrations/20270219_jarvas_avisos_que_valem.sql` (nova)
- `scripts/cenarios-banco/110-jarvas-avisos-que-valem.sql` (novo)
- `src/features/jarvas/regras/avisosJarvas.js` e `avisosJarvas.test.js` (novos: a repetição, regra pura)
- `src/features/jarvas/dados/jarvasEngine.js` (o motor) e `jarvasEngine.test.js` (reescrito para o comportamento
  novo), `jarvasThrottle.test.js` (a leitura nova e os cargos que não são gerência)
- `src/features/jarvas/dados/jarvas.js` e `jarvas.test.js` (leituras e gravações da repetição, a função dos alertas,
  `buscarInsights` sem `origem`, `emitirEvento` com o erro)
- `src/features/estoque/regras/estoque.js` (os três alertas imediatos e o comentário do topo) e `estoque.test.js`
- `src/lib/jarvasAvisosQueValemSqlGuard.test.js` (novo: a guarda da migration)
- `src/context/AppContext.estoqueIdempotencia.test.jsx` (só a simulação do módulo do Jarvas ganha as duas funções
  novas, no estado "banco antes da 20270219")
- `docs/03_REGRAS_DE_NEGOCIO/JARVAS.md` (seção nova "Avisos que valem a pena")

## 5. Critérios de aceite
1. Produto que nunca teve entrada, contagem nem importação, com a linha de saldo zero que a venda cria, não vira
   sem estoque, estoque baixo, previsão nem venda sem estoque. Prova: `jarvasEngine.test.js` "o defeito: produto que
   ninguém nunca contou..." e "M-1: produto que não controla estoque não entra na previsão" (os dois vistos falhando
   no motor de antes, pela sonda descrita em "Resultado do build"); cenário 110, bloco 2 ("o prato que nunca teve
   entrada nem contagem não vira venda sem estoque", "nem estoque no mínimo").
2. Sem nenhum produto controlado, o Jarvas convida a começar (sugestão, info, nunca o alerta vermelho), conta os
   produtos com saldo sem contagem e encerra a ruptura e o estoque baixo abertos. Prova: `jarvasEngine.test.js`
   "sem nenhum produto controlado, o Jarvas convida..." e "o convite conta os produtos...".
3. Produto controlado zerado (ou negativo) vira UM aviso de sem estoque com a chave `estoque:ruptura`, sem o dia;
   subproduto marcado entra na conta. Prova: `jarvasEngine.test.js` "produto controlado zerado...", "M-11: saldo
   negativo é ruptura..." (visto falhando antes), "M-11: subproduto que controla estoque entra na conta".
4. Com o aviso de ontem aberto, a análise de hoje não cria outro; com aviso executado há uma hora, o mesmo aviso
   não volta. Prova: `jarvasEngine.test.js` "o defeito S-4: no dia seguinte..." e "o defeito M-2: executado há uma
   hora..."; `avisosJarvas.test.js` (decidirGravacao, 15 casos: atualiza em vez de duplicar, igual fica quieto,
   executado segura no mesmo dia, descartado segura 7 dias, item novo fura o prazo, passado o prazo volta uma vez,
   o encerrado pelo Jarvas não segura, fato não volta, resumo uma vez por semana, convite não volta).
5. A situação que sumiu encerra o aviso aberto como `resolvido`, e só as situações que duram (nunca o fato nem o
   resumo). Prova: `avisosJarvas.test.js` (decidirEncerramento e abertosQueSumiram); `jarvasEngine.test.js`
   "acima do mínimo... os avisos abertos de estoque se encerram", "a situação que sumiu encerra o aviso aberto
   dela"; cenário 110, bloco 9.
6. O banco guarda um aviso aberto por chave em cada estabelecimento: o segundo aparelho é recusado (23505), outra
   loja com a mesma chave passa, o descartado não impede um aberto novo, aviso sem chave fica fora; o app trata o
   23505 como certo. Prova: cenário 110, bloco 6; `jarvasEngine.test.js` "a corrida entre dois aparelhos...".
7. A migration fecha as cópias abertas repetidas de hoje: das situações que ficam, a cópia com a chave estável (do
   motor novo) continua aberta mesmo sendo mais antiga, e sem ela a mais recente de cada estabelecimento continua
   aberta, renomeada para a chave estável; os avisos diários que viraram resumo e os cancelamentos pelo evento se
   fecham todos; outra chave repetida fica com a mais recente; o resolvido por alguém fica como estava; aplicar de
   novo não muda nada, e reaplicar depois de uma aba velha gravar a situação com o dia fecha a cópia sem tropeçar
   no índice. Em produção, contado só por leitura em 2026-12-20: 79 linhas fechadas e 4 renomeadas. Prova: cenário
   110, bloco 7 ("a cópia com a chave estável, do motor novo, fica aberta..." e "reaplicar com a ruptura do dia
   gravada pela aba velha...", as duas vistas falhando com a regra de antes); guarda SQL ("das situações que ficam,
   continua aberta a cópia com a chave estável...", vista falhando).
8. O caixa e o garçom gravam o alerta imediato pela função do banco, com o texto montado lá e o nome de quem vendeu
   tirado do login; o INSERT livre continua recusado para eles. Prova: cenário 110, bloco 1, de "1. o caixa grava o
   alerta de venda sem estoque (o defeito: antes o banco recusava)" (visto falhando com a migration fora) a "1. o
   erro técnico fica só no diagnóstico"; `estoque.test.js` "alertas imediatos pela função do banco".
9. A função confere no banco o que dá para conferir (saldo zerado, saldo no mínimo), recusa tipo desconhecido, id e
   quantidade estranhos, cadastro inativo, login sem cadastro, token com o estabelecimento de outro, cargo
   desconhecido e visitante, ignora texto mandado pelo aparelho, e trata produto de outra loja como inexistente.
   Prova: cenário 110, blocos 2 e 4; guarda SQL ("cada leitura de tabela é filtrada pelo estabelecimento do
   login", "aceita qualquer cargo... com o teste que falha fechado").
10. O alerta imediato aberto não duplica, o executado segura 24 horas e depois disso a venda nova é avisada de
    novo. Prova: cenário 110, bloco 3 (venda sem estoque). Na baixa recusada, a espera e o aviso aberto valem por
    pessoa (critérios 33 e 34).
11. O alerta de falha sistêmica nomeia só os itens do próprio estabelecimento. Prova: cenário 110, bloco 5.
12. Com o banco antes da 20270219, o app cai no caminho de antes (o INSERT da gerência, a repetição pela chave lendo
    só o id) e o motor lê a trilha de estoque direto. Prova: `estoque.test.js` (todos os casos de antes rodam no
    banco sem a função), "banco antes da 20270219: cai no caminho de antes..."; `jarvasEngine.test.js` "banco antes
    da 20270219: lê a trilha de estoque direto".
13. Venda cancelada não entra na tendência, na previsão de ruptura nem na previsão de faturamento. Prova:
    `jarvasEngine.test.js` "M-5: venda cancelada não faz produto aparecer em alta", "M-5: venda cancelada não conta
    no ritmo de consumo", "M-5: venda cancelada não entra na previsão de faturamento" (vistos falhando antes).
14. Alta, queda e previsão de faturamento viram um resumo da semana, com a chave da semana; a média é das 4
    semanas, com a semana zerada contando, e a casa nova divide pelas semanas desde a primeira venda. Prova:
    `jarvasEngine.test.js` "alta, queda e previsão viram UM resumo...", "M-7: a semana sem venda entra na média..."
    (visto falhando antes), "M-7: estabelecimento com venda de antes das 4 semanas divide pelas 4..." (visto
    falhando antes) e "M-7: estabelecimento novo divide pelas semanas desde a primeira venda".
15. A previsão de ruptura converte o consumo para a unidade do estoque. Prova: `jarvasEngine.test.js` "M-11: o
    consumo é convertido..." (visto falhando antes).
16. Cada fechamento da última semana é avaliado com a sua chave, e o operador com 3 fechamentos com diferença em 30
    dias ganha o aviso de recorrência. Prova: `jarvasEngine.test.js` "M-12: todos os fechamentos..." (visto
    falhando antes) e "M-12: três fechamentos...".
17. Cancelamentos por operador saem da venda e da comanda canceladas no banco, contam a venda paga, dizem o nome de
    quem cancelou e de quem autorizou, nunca leem `jarvas_eventos`, a chave não muda sem cancelamento novo, e na
    virada da semana o aviso novo substitui o aberto da semana anterior do mesmo operador. Prova:
    `jarvasEngine.test.js` "regraCancelamentos: pela fonte de verdade" (7 casos; "E-2: na virada da semana..."
    visto falhando antes) e "a família que trocou de chave fecha a cópia anterior com o status pedido". Ajuste 1: o
    aviso resolvido volta com a conta atual quando chega cancelamento novo na mesma semana (critério 25).
18. Conta vencida pela data, sem depender de alguém ter aberto o Financeiro. Prova: `jarvasEngine.test.js`
    "regraContasVencidas: pela data (M-10)" (4 casos).
19. A repetição não baixa o JSON dos avisos, e o painel não recebe mais a `origem`. Prova: `jarvas.test.js`
    "buscarAvisosParaRepeticao" e "não traz a origem...".
20. A recusa do evento vai para o relato de falhas uma vez por sessão, sem o payload. Prova: `jarvas.test.js` os
    quatro casos novos de `emitirEvento`.
21. Cargo que não é gerência não analisa. Prova: `jarvasThrottle.test.js` "cargo que não é gerência não analisa" e
    `jarvasEngine.test.js` "caixa não analisa" e "garçom também não".
22. A leitura do que é controlado devolve, por estabelecimento, os produtos com trilha e os subprodutos marcados com
    saldo e mínimo; o caixa não lê a trilha; o visitante não executa. Prova: cenário 110, bloco 8.
23. Texto que vai para a tela sem travessão e sem emoji, inclusive o montado no banco. Prova: guarda SQL ("o texto
    que vai para a tela"), `travessaoGuard` e `emojiGuard` na suíte.
24. A cópia aberta com o dia na chave, gravada depois da migration por uma aba que ainda roda o motor de antes, se
    fecha como `substituido` na análise seguinte do motor novo; o formato novo, o alerta imediato e o que alguém
    resolveu não são tocados. Prova: `avisosJarvas.test.js` "abertosDoFormatoAntigo" (2 casos) e
    `jarvasEngine.test.js` "as cópias abertas com o dia na chave, gravadas por uma aba que ainda não atualizou..."
    e "sem cópia do formato antigo, não chama o banco para fechar" (vistos falhando antes).

## 6. Edge cases
- **Saldo lançado antes da trilha (antes da 20270211)**: o produto não é controlado até uma contagem. Na 70a98f27
  são 11 produtos. Se nada mais for controlado no estabelecimento, o convite diz quantos têm saldo sem contagem; se
  outro produto já for controlado, eles somem calados dos avisos (resíduo 1).
- **A devolução da venda cancelada** põe saldo em produto não controlado; ele continua não controlado.
- **O prato importado pela rodada 218** nasce sem linha de estoque e, na primeira venda, ganha a linha zerada: não
  é controlado e não entra na ruptura.
- **Saldos não carregados** (a carga do estoque falhou): o motor não inventa ruptura nem encerra a aberta.
- **Lista de produtos não carregada** (uma falha que não é de rede deixa a lista vazia, e o motor roda do mesmo
  jeito), com o banco dizendo que há produto controlado: o motor não avalia estoque nem previsão nessa análise,
  não convida e não encerra nada (ajuste da revisão de segurança, A-1).
- **Produto controlado fora da lista carregada** (apagado, com a trilha ainda no banco, ou a lista que não veio
  inteira): os alertas da venda dele não são encerrados pelo motor (resíduo 13).
- **A leitura do que é controlado falhou**: o motor não avisa nada de estoque nessa análise e não encerra nada.
- **A leitura da repetição falhou**: o motor não analisa e não grava a pausa de 6 horas (como antes).
- **Dois gerentes analisando ao mesmo tempo**: o índice recusa a segunda cópia; a atualização do aberto é
  "o último grava", com o mesmo conteúdo.
- **Alguém resolve o aviso entre a leitura e a atualização**: a atualização só pega aviso ainda aberto, e o
  resolvido continua resolvido.
- **O aviso aberto do formato de antes**, renomeado pela migration, não tem a lista de ids: a primeira análise o
  trata como novidade, atualiza o texto e põe em "novo".
- **Venda sem estoque de produto não controlado a cada item vendido**: uma chamada leve à função por item, que
  responde `nao_controlado` sem gravar (antes eram 200 avisos com JSON lidos por item).
- **Operador sem nome no cancelamento** (comanda cancelada pelo caminho de antes da 20270209): fica fora da conta
  por operador.
- **Fechamento sem hora** no registro: usa o id (o instante em que fechou); sem nenhum dos dois, fica de fora.
- **A falha sistêmica com mais de 200 itens**: o aparelho manda os 200 primeiros, e o título conta esses.
- **A previsão com uma semana só de histórico**: não sai (pede 2); o resumo sai com a tendência, se houver.
- **Aba que ainda não atualizou, depois da migration**: o motor de antes grava a situação com o dia na chave (o
  índice aceita); o motor novo fecha essa cópia como substituída na análise seguinte, e reaplicar a migration
  também a fecha, mantendo a estável.
- **Cancelamentos na virada da semana**: o aviso da semana nova conta os cancelamentos da janela de 7 dias, inclusive
  os da semana anterior, e substitui o aberto da semana anterior do mesmo operador. Se a semana nova já foi
  resolvida por alguém, o aviso dela não volta, e o da semana anterior se fecha do mesmo jeito.
- **Um aviso aberto repetido gravado no meio da migration** (o motor de antes, numa aba velha, entre o passo de
  fechar as cópias e o índice): o índice não nasce e o SQL Editor desfaz a migration inteira; rodar de novo fecha a
  cópia nova e cria o índice.

- **Mensalidade vencida** (ajuste 1): as regras do banco escondem produtos, saldos, vendas e lançamentos sem erro.
  O motor pergunta `assinatura_atual_ativa` antes de ler qualquer coisa e, com o "não" do banco, não analisa e não
  grava a pausa (a primeira carga depois da renovação analisa). Se a pergunta falhar, o motor segue como antes:
  cada leitura trata o próprio erro.
- **Alerta imediato de produto que deixou de estar à venda** (inativo): o de mínimo se encerra (o produto não está
  em sem estoque nem em estoque baixo); a venda sem estoque e a baixa recusada, se ele controla estoque, ficam até
  alguém agir.
- **Mensalidade bloqueada na função dos alertas imediatos** (ajuste da revisão de segurança, S-1): a função
  recusa com a frase e o código da `baixar_estoque` (42501), antes de ler produto, saldo ou aviso. O app nem chega
  lá (a venda e a baixa são recusadas antes); se chegar, `alertarPeloBanco` trata a recusa como recusa de verdade,
  registra no console e não cai no INSERT direto.
- **A mesma baixa recusada (ou venda sem estoque) relatada por duas pessoas**: aberto por uma, a outra entra no
  aviso ("Também relatado por Carla do Caixa.") e ele volta a "novo"; descartado, segura as duas; quem teve o aviso
  descartado não entra no aviso aberto de outra pessoa.
- **A baixa recusada que passa do limite da hora** (5 por pessoa, contando os avisos de item já descartados e os
  itens dela que entraram nos agrupados na última hora, ou 10 avisos de item abertos no estabelecimento): entra no
  aviso agrupado da loja, "Estoque não descontado em mais itens", com o item, a quantidade e o nome de quem
  relatou; cada relato seguinte entra nele com o item e a quantidade ("Também relatado por Carla do Caixa 110: 2 de
  Item 12 110."; a mesma pessoa com mais um item, "Mais uma venda de Carla do Caixa 110: 1 de Chopp 110."), até 50
  itens, e o mesmo item da mesma pessoa entra uma vez. Quem passou do próprio limite entra com um item; quem chegou
  ali porque o limite da loja estava cheio entra com até 5 itens por hora, contados pela hora em que cada item dele
  entrou no agrupado (e não pela hora em que o agrupado nasceu), e o descarte do agrupado não o segura. Abaixo do
  teto de 50, o aviso inventado não esconde o item de outra pessoa. O teto pode encher: a 5 itens por pessoa por
  hora, pede 10 logins relatando na mesma hora, ou menos logins ao longo de várias horas com o agrupado aberto sem
  ninguém olhar; o relato que chega depois dele responde `ja_aberto` e não entra em aviso nenhum (resíduo 17).
  Segundo, terceiro e quarto ajustes da revisão: esta frase dizia "ninguém fica sem aviso" desde o segundo, e no
  terceiro passou a dizer "entra com cada item até completar o próprio limite" e "o aviso inventado não esconde o
  item de outra pessoa" sem ressalva, o que era falso com o agrupado aberto há mais de uma hora (a revisão viu 49
  itens da mesma pessoa e a falha de verdade seguinte fora de qualquer aviso).
- **Dois relatos de baixa recusada do caixa e do garçom ao mesmo tempo**, sem aviso aberto do item: passam um por
  vez pela conta do limite e pela gravação (trava por estabelecimento, quarto ajuste da revisão). A mesma pessoa
  não passa do limite com chamadas simultâneas, e o relato que chega no instante em que o agrupado nasce entra nele
  com o item. Dois relatos do mesmo item por pessoas diferentes ainda perdem o nome do segundo (resíduo 16).

## 7. Ordem segura de publicação
1. **Deploy do app primeiro.** Com o banco de antes: as duas funções não existem (PGRST202) e o app cai no caminho
   de antes (o alerta imediato pelo INSERT da gerência, com a repetição lendo só o id; a trilha de estoque lida
   direto, sem os subprodutos). Encerrar como `resolvido` é recusado pela CHECK de antes e o aviso fica aberto até
   a migration. O motor novo já grava as chaves estáveis ao lado das antigas com o dia; a migration junta.
2. **Aplicar a 20270219** no SQL Editor. É escrita em produção: fecha 79 avisos abertos repetidos e renomeia 4
   (contado em 2026-12-20 só por leitura, com 87 abertos e 83 com o dia na chave; o número cresce cerca de um por
   dia de uso até a aplicação, porque o motor de antes continua gravando). Se o app novo já tiver gravado a chave
   estável de uma situação, é essa cópia que fica aberta. Nada é apagado.
3. **Conferência em produção só lendo**: a CHECK com os seis status, o índice `jarvas_insights_aberto_por_chave`,
   as duas funções com `prosecdef` e `proconfig` certos, as permissões (anon sem EXECUTE), e
   `select origem->>'chave', count(*) from jarvas_insights where status in ('novo','lido') group by 1` com um por
   chave em cada estabelecimento.
4. **Cada aparelho na versão nova**: a aba de antes continua funcionando com o banco novo (o motor de antes grava a
   chave com o dia, que o índice aceita, e o motor novo fecha essa cópia na análise seguinte; o painel de antes
   lista só "novo" e "lido").

## Resultado do build (2026-12-20)
- Testes vistos falhando antes, pelo motivo certo:
  - `avisosJarvas.test.js`: o módulo não existia.
  - `jarvas.test.js`: 13 casos novos (as funções não existiam, `buscarInsights` trazia a `origem`, a recusa do
    evento não era relatada). Um 14º, "junta as três leituras sem repetir o mesmo aviso", nasceu depois, quando a
    leitura da repetição trocou o `or` com caminho de JSON por três leituras simples.
  - `jarvasEngine.test.js`: os 43 casos da assinatura nova falharam; e, para os defeitos não ficarem escondidos
    atrás da troca de assinatura, uma sonda descartável chamou o motor de antes com a assinatura de antes e os 8
    defeitos falharam, cada um pelo comportamento: M-1 (produto nunca contado virou ruptura), M-2 (a chave levava o
    dia), M-11 (saldo negativo não virou ruptura; consumo sem conversão), M-5 (venda cancelada fez produto em alta e
    entrou na previsão), M-7 (a semana zerada ficou fora da média), M-12 (o segundo fechamento não foi avaliado).
  - `estoque.test.js`: os 9 casos novos da função do banco e os de antes (a leitura antiga não existia mais).
  - Guarda SQL: 21 conferências falharam sem a migration.
  - Cenário 110 com a migration fora: "FALHOU: 1. o caixa grava o alerta de venda sem estoque (o defeito: antes o
    banco recusava)".
- Continuação depois do limite de uso (mesmo dia), cada ajuste com o teste visto falhando antes:
  - Cenário 110, bloco 7: "a cópia com a chave estável, do motor novo, fica aberta mesmo sendo mais antiga que a
    da aba velha" e "reaplicar com a ruptura do dia gravada pela aba velha..." falharam com a regra de antes (a
    migration mantinha a cópia mais recente, que era a da aba velha); a guarda SQL da ordem também.
  - `avisosJarvas.test.js` "abertosDoFormatoAntigo" (2 casos) e `jarvasEngine.test.js` "as cópias abertas com o
    dia na chave..." falharam (a função não existia e o motor não fechava as cópias).
  - `jarvasEngine.test.js` "M-7: estabelecimento com venda de antes das 4 semanas divide pelas 4..." falhou (a
    média dividia por 2).
  - `jarvasEngine.test.js` "E-2: na virada da semana..." e "a família que trocou de chave fecha a cópia anterior
    com o status pedido" falharam (o aviso da semana anterior ficava aberto ao lado do novo).
  - Produção recontada só por leitura (API de gerenciamento, `read_only`): 87 abertos, 83 com o dia na chave,
    nenhum com a chave estável; a migration fecharia 79 e renomearia 4.
- `npm run lint` limpo; `npm test`: 533 arquivos, 7757 testes; `npm run build` limpo.
- `npm run cenarios-banco` (Postgres próprio da rodada, porta 55194): 1468 conferências, 0 falhas, com as 73 do
  cenário 110 (a 20270219 aplicada três vezes dentro do bloco 7).

## O que o integrador acrescenta
- `scripts/cenarios-banco/rodar.sh`: `20270219_jarvas_avisos_que_valem` na lista de reaplicação, depois da
  `20270218` e antes da `20270220`.
- `supabase/schema.sql`, em `jarvas_insights`:
  - a CHECK de status com os seis valores:
    `CHECK (status IN ('novo', 'lido', 'descartado', 'executado', 'resolvido', 'substituido'))`, com o comentário
    "20270219: resolvido e substituido são o próprio Jarvas fechando";
  - depois dos índices da tabela:
    `CREATE UNIQUE INDEX jarvas_insights_aberto_por_chave ON public.jarvas_insights (tenant_id, (origem ->> 'chave')) WHERE status IN ('novo', 'lido') AND (origem ->> 'chave') IS NOT NULL; -- 20270219`;
  - na lista de regras, na linha de `jarvas_insights`: "20270219: jarvas_registrar_alerta_estoque(text, jsonb), SECURITY
    DEFINER, grava os alertas imediatos de estoque para qualquer cargo do estabelecimento com a mensalidade em dia;
    o INSERT livre continua só da gerência" e "jarvas_estoque_controlado(), SECURITY INVOKER, o que controla estoque
    para o motor".
- `src/types/database.ts` (rodada 220): regenerar com as duas funções, se o integrador regenerar os tipos.

## Ajuste 1 da revisão (2026-12-20)

A revisão independente da construção achou três pontos importantes e cinco menores. Os oito conferem no código;
todos foram corrigidos, menos o índice do quinto menor, que é de outra tabela e fica com o dono.

**Importantes**
1. **Cancelamentos: descartar uma vez calava a semana.** A chave `pedidos:cancelamentos:<operador>:<semana>` é de
   fato, e `decidirGravacao` segurava o fato resolvido sem olhar item novo. Sonda da revisão: descartado com 5,
   mais 10 vendas pagas canceladas na mesma semana, e a decisão era `segurado`. O gerente que autorizava os
   cancelamentos com a senha dele podia descartar o aviso e silenciar o resto da semana para a admin. Agora o fato
   resolvido continua segurado para sempre quando nada mudou, e o item novo fura: o aviso volta com a conta atual.
   A diferença de um fechamento não tem itens e não muda.
2. **O resumo da semana se acumulava no sino.** Cada semana entrava um resumo com chave nova e o da anterior nunca
   fechava, dizendo "Faturamento previsto para esta semana" sobre uma semana que acabou. Agora, depois de gravar (ou
   de achar já dado) o resumo da semana, o motor fecha como `substituido` os resumos abertos das outras semanas. Sem
   resumo na semana (sem histórico nem tendência), o da anterior se encerra como `resolvido`, pelo mesmo motivo do
   texto velho; isso vai um passo além da correção pedida, que só falava do caso com resumo novo.
3. **Os alertas imediatos por produto não fechavam.** `estoque:minimo:produto:<id>` e `estoque:oversell:produto:<id>`
   ficavam abertos até alguém agir; depois da reposição, o aviso do motor virava `resolvido` e o imediato ficava com
   o número velho. E nada fechava os imediatos de produto que agora conta como não controlado (as vendas sem estoque
   de julho em produção). Agora, em `regraEstoque`, só com o que controla estoque conhecido e a avaliação completa
   (`avaliouTudo`, ou nenhum produto controlado):
   - o de mínimo se encerra como `resolvido` quando o produto não está mais em sem estoque nem em estoque baixo;
   - os três (mínimo, venda sem estoque e baixa recusada) se encerram como `resolvido` quando o produto não
     controla estoque, inclusive os gravados antes desta rodada;
   - a venda sem estoque e a baixa recusada de produto controlado ficam até alguém agir: falam de uma diferença na
     contagem, que repor não resolve; o alerta sistêmico e o de subproduto também ficam.
   Enquanto a situação dura, o imediato de mínimo e o aviso agregado do motor conviviam (resíduo 8); o ajuste da
   revisão de segurança (A-2) os juntou: com o aviso do motor aberto, o de mínimo se fecha como `substituido`.

**Menores**
4. **"Ver cancelamentos" abria o Relatório na aba padrão.** Nenhuma tela lê `location.state.jarvas`. O texto passa a
   dizer o caminho real: "Confira os motivos no Relatório, aba Cancelamentos." Abrir a aba pelo parâmetro fica para
   a rodada 217 (resíduo 7), porque o painel e o relatório estão fora do território.
5. **"Marcar como lido" reabria o aviso que o Jarvas fechou.** `atualizarStatusInsight` atualizava pelo id sem
   olhar o status: no aviso `resolvido` ou `substituido` que o painel ainda mostra, "lido" o reabria (ou batia no
   índice com 23505, sem erro na tela), e "descartar" punha a espera de 7 dias num aviso já encerrado. Agora filtra
   `status in ('novo', 'lido')`, como `atualizarAviso`, com `maybeSingle()` (0 linhas devolve nulo, sem erro).
6. **Contas vencidas se encerravam com a mensalidade vencida.** `lancamentos` tem a regra RESTRICTIVE de
   mensalidade, e a leitura voltava vazia sem erro. Corrigido no começo do motor, e não só nas contas vencidas: com
   o "não" de `assinatura_atual_ativa` o motor não analisa, porque produtos, saldos e vendas também somem (e o
   encerramento dos imediatos do ponto 3 leria tudo como "não controlado").
7. **O alerta sistêmico contava item inventado.** Qualquer cargo podia mandar até 200 itens que não existem, e o
   título dizia "Estoque não está sendo descontado (200 itens)", com "Chame o suporte". Agora só o item deste
   estabelecimento entra na conta, no nome e no detalhe, e sem pelo menos 3 deles a função devolve
   `item_desconhecido` sem gravar. Risco aceito, registrado também no cabeçalho da função: a baixa recusada (de um
   item ou sistêmica) não tem como ser conferida no banco, porque a recusa aconteceu no aparelho; qualquer cargo
   pode gravá-la para um item real do estabelecimento, com o nome de quem gravou (tirado do login) no texto e um
   aberto por chave. O mesmo item repetido na lista conta mais de uma vez (resíduo 10). A revisão de segurança
   (B-1) achou dois efeitos piores desse risco, o soterramento do sino e o silêncio de 24 horas sobre a falha de
   verdade depois do descarte do aviso inventado; os dois foram corrigidos no ajuste da revisão de segurança.
8. **A consulta de "controla estoque" percorre a trilha inteira.** O `EXISTS` em `estoque_ajustes` por
   `(tenant_id, produto_id)` não tem índice, e a venda de produto que não controla estoque chama a função a cada
   item vendido. `estoque_entradas` já tem índice em `product_id`. O índice que falta é de outra tabela, fora desta
   migration (só de `jarvas_insights`): fica listado para o dono e o integrador (resíduo 9).

### Critérios de aceite do ajuste 1
25. O aviso de cancelamentos resolvido (executado ou descartado) volta com a conta atual quando chega cancelamento
    novo na mesma semana, e continua segurado sem cancelamento novo, mesmo com a conta menor. Prova:
    `avisosJarvas.test.js` "ajuste 1: fato descartado com 5 cancelamentos, e chegam mais 10..." (visto falhando:
    `segurado`) e "fato resolvido sem cancelamento novo continua segurado..."; `jarvasEngine.test.js` "o defeito:
    descartado com 5, mais 10 vendas pagas canceladas na mesma semana, o aviso volta com 15" (visto falhando) e "sem
    cancelamento novo, o descartado continua segurado".
26. Fica um resumo da semana aberto por vez: o da semana nova substitui o da anterior, o da anterior aberto ao lado
    do desta semana já dado também se fecha, e sem resumo na semana o da anterior se encerra. Prova:
    `jarvasEngine.test.js` "o defeito: com o resumo de W50 aberto, a análise de W52 grava o novo e fecha o de W50
    como substituído", "com o resumo desta semana já dado..." e "sem resumo nesta semana..." (os três vistos
    falhando).
27. O alerta imediato de mínimo se encerra quando o produto sai de sem estoque e de estoque baixo; os imediatos de
    produto que não controla estoque se encerram; a venda sem estoque e a baixa recusada de produto controlado, o
    sistêmico e o de subproduto ficam; sem saber o que é controlado, ou sem os saldos, nada é tocado. Prova:
    `jarvasEngine.test.js` "o defeito: o mínimo da Água reposta e os imediatos do produto que não controla
    estoque..." e "sem nenhum produto controlado, os imediatos de produto se encerram..." (vistos falhando), "sem
    saber o que é controlado, nenhum imediato é tocado" e "sem os saldos carregados, nenhum imediato é tocado";
    guarda SQL "ajuste 1: o motor encerra os imediatos por produto pelas mesmas chaves do banco". O ajuste da
    revisão de segurança acrescenta: sem a lista de produtos nada é tocado, e só o produto que está na lista
    carregada tem o alerta encerrado (critérios 36 e 37).
28. O aviso de cancelamentos diz o caminho que existe: "Confira os motivos no Relatório, aba Cancelamentos." Prova:
    `jarvasEngine.test.js` "o texto leva ao caminho que existe..." (visto falhando).
29. Marcar como lido, executar ou descartar só mexe em aviso aberto; o encerrado pelo Jarvas não reabre e não vira
    erro. Prova: `jarvas.test.js` "ajuste 1 da rodada 219: só mexe em aviso aberto..." (visto falhando).
30. Com a mensalidade vencida o motor não analisa, não encerra nada e não grava a pausa; com ela em dia, a conta
    paga encerra o aviso. Prova: `jarvasEngine.test.js` "o defeito: com a mensalidade vencida, o motor não
    analisa..." (visto falhando: encerrava o aviso de contas vencidas) e "com a mensalidade em dia...".
31. O alerta sistêmico conta e nomeia só os itens do estabelecimento e pede três deles: com um item de outra loja
    sobram dois e nada nasce; 198 itens inventados e dois de verdade não viram "200 itens"; com três desta loja e um
    de outra, o título diz 3 itens, o texto nomeia os três e o total do diagnóstico é 3. Prova: cenário 110, bloco 5
    (visto falhando com a função da construção: gravava com dois itens desta loja); guarda SQL "ajuste 1: o alerta
    sistêmico conta só os itens deste estabelecimento, e pede três deles" (vista falhando).

### Resultado do ajuste 1
- Testes vistos falhando antes, pelo motivo certo: `avisosJarvas.test.js` 1 caso (`segurado` em vez de `inserir`);
  `jarvasEngine.test.js` 8 casos (cancelamento novo não voltava, texto antigo, resumos não fechavam nos três casos,
  imediatos não fechavam nos dois casos, a análise com a mensalidade vencida encerrava o aviso); `jarvas.test.js` 1
  caso (o filtro de status não existia); guarda SQL 1 caso (`v_total := jsonb_array_length(v_itens)`); cenário 110,
  bloco 5 ("FALHOU: 5. ajuste 1: com o item da loja B, sobram dois desta loja..."). A guarda das chaves do motor
  nasceu junto com a mudança no motor; o motor da construção não tinha os três prefixos, então ela falharia ali.
  Os casos de controle (sem cancelamento novo, sem saber o que é controlado, sem saldos, mensalidade em dia)
  passavam antes e continuam passando.
- `npm run lint` limpo; `npm test`: 533 arquivos, 7774 testes (17 novos); `npm run build` limpo.
- `npm run cenarios-banco` (Postgres próprio do ajuste, porta 55195): 1471 conferências, 0 falhas, com as 76 do
  cenário 110 (o bloco 5 passou de 4 para 7 conferências).
- Nada muda para o integrador além do que já estava listado: a função mudou dentro da mesma migration, e a
  `20270219` continua entrando na lista de reaplicação do `rodar.sh`. O índice do resíduo 9 é pendência do dono.

## Ajuste da revisão de segurança (2026-12-21)

A revisão de segurança da rodada (commit `daf88e2c`) confirmou, com verificador adversarial, um ponto médio e três
baixos; a revisão final achou um menor que é o mesmo caso do A-1 por outro caminho. Os cinco conferem no código e
foram vistos falhando antes da correção.

1. **B-1 (média): qualquer garçom ou caixa enchia o sino com baixas recusadas inventadas e, depois do descarte,
   calava a falha de verdade.** A baixa recusada não tem como ser conferida no banco (a recusa acontece no
   aparelho). Sonda do verificador: o garçom gravou 60 de 60 "Estoque não descontado" sem venda nenhuma, o aviso de
   cancelamentos saiu da lista de 50 do painel, e depois do descarte a falha sistêmica de verdade da caixa e a
   baixa recusada de verdade de um item responderam `segurado`. Corrigido na função, só para os dois tipos que o
   banco não confere (`baixa_falhou` e `baixa_sistemica`):
   - **o inventado não ocupa a chave do verdadeiro.** Quem relatou cada aviso fica em `origem.dados.relatado_por`
     (ids de `users`). Descartado ou executado, o aviso segura 24 horas só quem o relatou: o descarte do aviso do
     garçom não segura a caixa. Aberto por uma pessoa, a baixa recusada de outra entra no mesmo aviso ("Também
     relatado por Carla do Caixa 110."), que volta a "novo"; antes ela sumia dentro dele (`ja_aberto`). Quem teve o
     aviso descartado não entra no aviso aberto de outra pessoa. O mínimo, que o banco confere inteiro, continua
     segurando a chave inteira. A venda sem estoque também continuava, com a justificativa de que o saldo a
     conferia; estava errado, o banco confere só o saldo zerado, não a venda nem os números, e ela passou a valer
     por pessoa no segundo ajuste da revisão;
   - **limite por hora para o que vem do caixa e do garçom**: a baixa recusada de um item grava no máximo 5 avisos
     novos por pessoa e 10 por estabelecimento na última hora; passou disso, a função devolvia `limite` sem gravar
     (trocado no segundo ajuste da revisão pelo aviso agrupado da loja, porque o `limite` calava a falha de verdade).
     A falha sistêmica é uma chave só e não entra. A gerência não tem limite aqui (já grava direto na tabela).
     Numa queda real que falha um ou dois itens por venda, os itens além do limite voltam na primeira venda com
     falha da hora seguinte, e com dez avisos abertos o gerente já sabe que é o sistema.
   O que o arquivo sugeria e não fiz, com a prova:
   - **prender a baixa recusada a uma venda real dos últimos 30 minutos, feita por quem chama**: recusaria falha
     verdadeira. A fila sem internet reaplica a baixa no reenvio, que pode vir horas ou dias depois e com o login de
     quem estiver no aparelho na hora (`src/app/useDrenoFilaOffline.js`, linhas 318 a 344, usa o `currentUser` do
     reenvio); a baixa do subproduto não tem linha própria em `venda_itens`; e `vendas.cashier` é texto. O próprio
     verificador já tinha apontado o risco;
   - **tirar o garçom dos dois tipos de baixa recusada**: o banco tem como conferir que o garçom nunca baixa
     estoque (a `baixar_estoque` o recusa, 20270216 linha 453; o garçom não tem PDV, `pdv: false` em
     `src/constants/roles.js`; a fila segura a baixa até a frente de caixa, `QUEM_GRAVA` em
     `src/features/caixa/regras/esperaDaFila.js`; e a `registrar_venda_delivery` recusa o garçom antes da lista do
     estoque, 20270205 linha 129). Nenhum fluxo do app grava baixa recusada pelo garçom. Mas isso estreita a decisão
     do dono de 2026-12-20 ("qualquer cargo"), e `roles.js` está fora do território: fica com o dono (resíduo 14).
     Com o limite e a espera por pessoa, o garçom continua podendo gravar e não soterra o sino. Esta frase dizia
     também que ele não calava ninguém, e estava errada: o limite da loja, esgotado por avisos inventados (e pelos
     já descartados), respondia `limite` à falha de verdade da caixa, e o app não registrava nada. Corrigido no
     segundo ajuste da revisão, e de novo no terceiro, porque o aviso agrupado do segundo ainda engolia o item.
2. **S-1 (baixa): a função não conferia a mensalidade.** Ela roda como dono e lê `products`, `estoque`, a trilha e
   `subprodutos`, que têm a regra RESTRICTIVE da mensalidade. Com a loja bloqueada, a caixa lia pelo aviso o nome, o
   saldo e o mínimo, e as respostas `item_desconhecido` e `nao_controlado` diziam se o produto existe e se controla
   estoque. Agora a função confere `assinatura_ativa(v_tenant) IS NOT TRUE` logo depois do cadastro, antes de ler
   qualquer outra tabela, com a frase e o código da `baixar_estoque` (42501). O app não muda: `alertarPeloBanco`
   trata a recusa como recusa de verdade e não cai no INSERT direto.
3. **A-1 (baixa) e o menor da revisão final: falha de leitura virava resolvido.** Com a lista de produtos vazia por
   uma falha que não é de rede, o motor entrava em "nada controlado" e fechava como resolvidos o sem estoque, o
   estoque baixo, a previsão e o alerta de mínimo de um produto que continuava controlado e zerado; e um produto
   controlado fora da lista carregada tinha o alerta de mínimo (e, se não estava em `controle`, os três alertas da
   venda) fechado do mesmo jeito. Agora:
   - lista de produtos vazia com produto controlado conhecido: `regraEstoque` e `regraPrevisaoRuptura` não avaliam
     nada nessa análise (nem convite, nem encerramento);
   - o alerta da venda só se encerra para o produto que está na lista carregada (`encerrarImediatosSemSituacao`
     avalia produto por produto, pelo gravador novo `semSituacaoNas`, numa chamada só ao banco).
   A outra metade do A-1 (vendas e fechamentos que falham na carga chegam vazios e fecham a previsão e a
   recorrência de diferença de caixa) precisa que a carga diga ao motor o que falhou, em `CoordenacaoDaCarga.jsx`,
   fora do território: resíduo 12.
4. **A-2 (baixa): o sino mostrava "Ruptura de estoque" e "Sem estoque" juntos para o mesmo produto.** Dois nomes
   para a mesma coisa, e "ruptura" é jargão. Agora o mínimo zerado se chama "Sem estoque: X" na função do banco e no
   caminho de antes do app (`estoque.js`), o nome do motor e da tela de Estoque. E um aviso só por produto e
   situação: com o aviso do motor de sem estoque ou de estoque baixo aberto e nomeando o produto no texto (os 10
   primeiros, no segundo ajuste da revisão), o alerta de mínimo da venda do mesmo produto se fecha como `substituido` (o resíduo 8 do ajuste 1, que era o próximo passo). Com o
   aviso do motor segurado (alguém descartou), o alerta da venda fica, porque é o único aviso do produto; e se a
   gravação do aviso do motor falhar, o da venda também fica (o gravador passou a dizer `falhou`). A venda sem
   estoque não é juntada: é outra situação, a diferença na contagem.

### Critérios de aceite do ajuste da revisão de segurança
32. Com a mensalidade bloqueada, a função recusa os quatro tipos com 42501 e a frase da `baixar_estoque`, antes de
    ler produto, saldo ou aviso, sem dizer se o produto existe nem se controla estoque, e não grava nada; com a
    mensalidade em dia, grava. Prova: cenário 110, bloco 10a (visto falhando: "10a. S-1: com a mensalidade
    bloqueada, o estoque no mínimo é recusado", a função gravava); guarda SQL "S-1: confere a mensalidade com IS
    NOT TRUE logo depois do cadastro..." (vista falhando).
33. Na baixa recusada, o descarte segura 24 horas só quem a relatou: depois de o gerente descartar os avisos do
    garçom, a baixa recusada de verdade da caixa e a falha sistêmica de verdade chegam, e o garçom continua
    segurado. Prova: cenário 110, bloco 10b ("a baixa recusada de verdade da caixa chega", visto falhando:
    `segurado`); guarda SQL "B-1: a espera de 24 horas da baixa recusada segura só quem já relatou..." (vista
    falhando). O mínimo segura a chave inteira (bloco 10e); a venda sem estoque, que segurava, vale por pessoa
    desde o segundo ajuste da revisão (critério 40).
34. Aberto por uma pessoa, a baixa recusada de outra entra no mesmo aviso (`somado`), com "Também relatado por" e o
    id em `relatado_por`, e ele volta a "novo"; a mesma pessoa de novo não repete o nome; quem teve o aviso
    descartado não entra no aberto de outra pessoa; descartado com as duas, segura as duas. Prova: cenário 110,
    bloco 10b (antes da correção, a sonda descartável respondeu `ja_aberto` e o texto só nomeava o garçom); guarda
    SQL "B-1: outra pessoa relatando a mesma baixa recusada entra no aviso aberto..." (vista falhando).
35. A baixa recusada de um item vinda do caixa e do garçom grava no máximo 5 por pessoa e 10 por estabelecimento
    na última hora (passou disso, `limite`, sem gravar; trocado no segundo ajuste da revisão pelo aviso agrupado,
    critério 39); a gerência não tem limite; a venda sem estoque e a falha sistêmica não
    entram no limite; passada a hora, volta a gravar. Prova: cenário 110, bloco 10c ("o garçom grava cinco baixas
    recusadas na hora", visto falhando: gravava as seis); guarda SQL "B-1: a baixa recusada de um item... tem
    limite..." (vista falhando).
36. Sem a lista de produtos (vazia, com produto controlado conhecido), o motor não avalia estoque nem previsão:
    não encerra sem estoque, estoque baixo, previsão nem alerta da venda, e não convida. Prova:
    `jarvasEngine.test.js` "o defeito: sem a lista de produtos e com o que é controlado conhecido...", "o defeito:
    a previsão de ruptura também não se encerra..." e "o defeito, pela análise inteira: o Suco continua
    controlado e zerado..." (os três vistos falhando: fechavam `r1`, `b1`, `pr1` e `m1`).
37. O alerta da venda só se encerra para o produto que está na lista carregada: o controlado fora da lista fica com
    o de mínimo, e o produto fora da lista fica com a venda sem estoque; com a lista carregada, o produto que não
    controla estoque continua tendo os três encerrados. Prova: `jarvasEngine.test.js` "o menor da revisão final:
    produto controlado fora da lista carregada..." (visto falhando: fechava `m1`, `m2` e `o9`) e "com a lista
    carregada, o produto que não controla estoque..." (controle).
38. O mínimo zerado se chama "Sem estoque" no banco e no caminho de antes, e com o aviso do motor aberto o alerta
    de mínimo da venda do mesmo produto se fecha como `substituido`; com o aviso do motor segurado ele fica; a
    venda sem estoque fica. Prova: cenário 110, bloco 2 ("o chopp contado e zerado vira sem estoque...", visto
    falhando com "Ruptura de estoque"); `estoque.test.js` "A-2 da revisão de segurança: zerado, o título é Sem
    estoque..." (visto falhando); guarda SQL "A-2: o mínimo zerado se chama Sem estoque..." (vista falhando);
    `jarvasEngine.test.js` "o defeito: com o aviso do motor aberto, o alerta da venda do mesmo produto se fecha como
    substituído" (visto falhando), "com o aviso do motor segurado..." e "a venda sem estoque do mesmo produto
    continua..." (controles).

### Resultado do ajuste da revisão de segurança
- Vistos falhando antes, pelo motivo certo: `jarvasEngine.test.js` 5 casos (os quatro de A-1 e o menor fechavam
  avisos que continuavam valendo; o de A-2 não fechava o imediato coberto); `estoque.test.js` 1 caso ("Ruptura de
  estoque: Água"); guarda SQL 5 casos (nenhum dos trechos existia); cenário 110, com a função da construção: o bloco
  2 parou em "FALHOU: 2. o chopp contado e zerado vira sem estoque...", e uma cópia descartável do cenário que não
  para no erro mostrou o bloco 10 falhando nos três pontos do defeito (10a gravava com a loja bloqueada, 10b
  `segurado`, 10c seis de seis). O `somado` foi visto por sonda descartável (`ja_aberto`, texto só com o garçom).
  Os controles (aviso do motor segurado, venda sem estoque, lista carregada) passavam antes e continuam passando.
- `npm run lint` limpo; `npm test`: 533 arquivos, 7788 testes (14 novos: 8 no motor, 1 em `estoque.test.js`, 5 na
  guarda SQL); `npm run build` limpo.
- `npm run cenarios-banco` (Postgres próprio do ajuste, porta 55693, desligado e apagado no fim): 1494
  conferências, 0 falhas; o cenário 110 tem 99, contra 76 antes (bloco 10 com 23).
- Para o integrador nada muda além do que já estava listado: a função mudou dentro da mesma migration (ainda não
  aplicada), e a frase da linha do `schema.sql` ganhou "com a mensalidade em dia".

## Segundo ajuste da revisão (2026-12-21)

A revisão independente do ajuste da revisão de segurança (commit `043adece`) achou um ponto importante e dois
menores. Os três conferem no código e foram vistos falhando antes da correção; não discordei de nenhum.

1. **Importante: o limite da loja deixava o aviso inventado calar a falha de verdade.** A contagem do limite por
   estabelecimento (10 baixas recusadas de um item por hora, somando o caixa e o garçom) olhava só o `created_at`:
   entravam os avisos inventados e também os que o gerente já tinha descartado. Dois garçons gravando 5 cada, sem
   venda nenhuma, esgotavam a loja, e a caixa, sem aviso nenhum dela, recebia `limite` para a falha de verdade;
   depois de o gerente descartar os 10, continuava recebendo `limite` até a hora passar. O app trata qualquer
   resposta sem erro como feita (`alertarPeloBanco` devolve `true`), então a perda era silenciosa. Sonda no
   Postgres descartável do ajuste, com a função anterior: "caixa, item 11111: limite" e "caixa, chopp: limite";
   com a nova: `agrupado` e `ja_aberto` (o chopp entrou no mesmo aviso agrupado dela). Corrigido na função:
   - **o relato que passa do limite não some**: entra no aviso agrupado da loja, chave
     `estoque:baixa-falhou:varias`, "Estoque não descontado em mais itens", um aberto só, com o primeiro item, o
     nome de quem relatou e o "Ver estoque" do item. Quem passa do limite depois entra nele com o nome ("Também
     relatado por"), pela mesma conferência por pessoa dos outros (numa segunda volta do mesmo `LOOP`): o descarte
     segura 24 horas só quem estava no aviso, e quem teve o agrupado descartado não entra no de outra pessoa. A
     função devolve `agrupado` quando abre esse aviso e nunca mais `limite`. Este desenho ainda deixava o aviso
     inventado calar a falha de verdade: quem entrava depois entrava só com o nome, sem o item, e o descarte segurava
     também quem só tinha chegado ali pelo limite da loja. O terceiro ajuste da revisão pôs o item e a quantidade de
     cada relato e trocou a espera;
   - **o limite da loja conta só os avisos abertos**: o que o gerente já descartou não ocupa vaga. O da pessoa
     continua contando os descartados, para o descarte não devolver os cinco da hora a quem inventou.
   Das três saídas que a revisão deu, fiquei com a primeira. Tirar o teto da loja deixaria 5 por hora por login no
   sino (dez garçons enchem a lista de 50 do painel), e não contar o garçom no teto estreita "qualquer cargo", que é
   decisão do dono (resíduo 14), sem resolver o caixa que inventa. Com o agrupado, o sino continua com no máximo 10
   avisos de item por hora mais um agrupado. Esta frase dizia também que ninguém ficava calado pelo aviso de outra
   pessoa, e estava errada: o agrupado inventado engolia o item de quem relatava depois, e o descarte dele segurava
   quem só tinha chegado ali pelo limite da loja (terceiro ajuste da revisão). O app não muda: `agrupado` é uma
   resposta sem erro, como `gravado`.
2. **Menor: a venda sem estoque inventada, descartada, calava a verdadeira por 24 horas.** O ajuste anterior deixou
   a venda sem estoque segurando a chave inteira dizendo que o saldo a conferia, mas o banco confere só que o saldo
   está zerado, não que houve a venda nem o vendido e o disponível. Sonda da revisão: o garçom, que nunca vende,
   gravou "Venda sem estoque: Chopp 110" sem venda nenhuma; o gerente descartou; a de verdade da caixa respondeu
   `segurado`. Agora a venda sem estoque vale por pessoa, como a baixa recusada: guarda `relatado_por`, o descarte
   segura só quem a relatou e, aberta por uma pessoa, a de outra entra no mesmo aviso com o nome. Só o mínimo, que o
   banco confere inteiro (o saldo e o mínimo são lidos lá), segura a chave inteira. A venda sem estoque não ganhou
   limite por hora: o banco continua pedindo o saldo zerado, então um login grava no máximo um aviso por produto
   controlado zerado, o mesmo teto do mínimo (resíduo 15).
3. **Menor: o A-2 juntava produto que o texto do motor não nomeia.** O texto do aviso do motor diz os 10 primeiros
   produtos e "e mais K" (`juntarNomes`), mas o alerta da venda se fechava como `substituido` para todo produto do
   aviso; do 11º em diante, "Sem estoque: Suco", que diz o nome, sumia do sino, e o aviso que sobrava não dizia o
   nome do produto. Agora só o produto que o texto nomeia tem o alerta da venda juntado; o número vem de
   `NOMES_NO_TEXTO`, o mesmo que `juntarNomes` usa, em `avisosJarvas.js`. Os outros ficam com o alerta da venda.

### Critérios de aceite do segundo ajuste da revisão
39. Dois garçons gravam 5 baixas recusadas cada, sem venda: a falha de verdade da caixa chega no aviso agrupado da
    loja, com o item, a quantidade, o nome dela e o "Ver estoque"; a seguinte dela na mesma hora entra no mesmo aviso
    (com o item desde o terceiro ajuste, critério 42); o garçom que teve o agrupado descartado não entra no da caixa;
    o outro garçom entra com o nome e o item; descartados os 10 inventados, a falha seguinte da caixa volta a ter o
    aviso do item. Com um garçom e a caixa no limite, a sexta do
    garçom e a outra caixa entram no agrupado com o nome, o descarte dos avisos do garçom abre o limite da loja e não
    devolve o dele; a gerência continua sem limite, e passada a hora volta a gravar. Prova: cenário 110, blocos 10d
    (visto falhando com a função anterior: "FALHOU: 10d. a sexta da Gabi abre o aviso agrupado da loja"; a sonda
    respondeu `limite` às duas falhas da caixa) e 10c (visto falhando: "FALHOU: 10c. a sexta não abre aviso próprio:
    entra no aviso agrupado da loja..."); guarda SQL "segundo ajuste: o relato que passa do limite não vira
    silêncio..." e "segundo ajuste: o limite da loja conta só os avisos abertos..." (vistas falhando).
40. A venda sem estoque vale por pessoa: descartada a do garçom, ele fica segurado e a de verdade da caixa chega com
    o nome dela; aberta pela caixa, a do gerente entra no mesmo aviso com o nome; o mínimo continua segurando a chave
    inteira. Prova: cenário 110, bloco 10e (visto falhando: "FALHOU: 10e. a venda sem estoque de verdade da caixa
    chega...", respondia `segurado`); guarda SQL "B-1 e segundo ajuste: a espera de 24 horas da baixa recusada e da
    venda sem estoque..." (vista falhando); o bloco 3 (a mesma pessoa continua `ja_aberto` e `segurado`) é o
    controle.
41. Com 12 produtos sem estoque, só os 10 que o texto do aviso do motor nomeia têm o alerta da venda fechado como
    `substituido`; o 11º e o 12º ficam. Prova: `jarvasEngine.test.js` "o defeito: com doze produtos sem estoque, só
    os dez que o texto do motor nomeia têm o alerta da venda substituído" (visto falhando: fechava também `m11` e
    `m12`).

### Resultado do segundo ajuste da revisão
- Vistos falhando antes, pelo motivo certo: cenário 110 com a função do ajuste anterior, no Postgres descartável do
  ajuste: o bloco 10c parou em "FALHOU: 10c. a sexta não abre aviso próprio...", e os blocos 10d e 10e rodados à
  parte pararam em "FALHOU: 10d. a sexta da Gabi abre o aviso agrupado da loja" e "FALHOU: 10e. a venda sem estoque
  de verdade da caixa chega..."; a sonda do caso da revisão (dois garçons e a caixa) respondeu `limite` às duas
  falhas da caixa. Guarda SQL: 4 casos falhando contra a migration anterior. `jarvasEngine.test.js`: 1 caso
  (fechava também `m11` e `m12`). Os controles (bloco 3, o mínimo no 10e, a gerência sem limite) passavam antes e
  continuam passando.
- `npm run lint` limpo; `npm test`: 533 arquivos, 7791 testes (3 novos: 1 no motor e 2 na guarda SQL, mais 2
  casos da guarda reescritos); `npm run build` limpo.
- `npm run cenarios-banco` (Postgres próprio do ajuste, porta 55693, desligado e apagado no fim): 1512
  conferências, 0 falhas; o cenário 110 tem 117, contra 99 antes (10c reescrito, 10d com 9 e 10e com 6).
- Para o integrador nada muda além do que já estava listado: a função mudou dentro da mesma migration (ainda não
  aplicada), com uma chave nova só do banco (`estoque:baixa-falhou:varias`) e a resposta `agrupado` no lugar de
  `limite`; a frase da linha do `schema.sql` continua valendo.

## Terceiro ajuste da revisão (2026-12-21)

A revisão independente do segundo ajuste (commit `6bd3b0a8`) achou um ponto importante e um menor. Os dois conferem
no código e foram vistos falhando antes da correção; não discordei de nenhum.

1. **Importante: o aviso agrupado devolvia, por outro caminho, o silêncio que o B-1 queria fechar.** Duas causas:
   - **quem entrava depois entrava só com o nome.** No agrupado aberto por outra pessoa, o relato seguinte
     acrescentava " Também relatado por Carla do Caixa 110." e o id em `relatado_por`; o item e a quantidade não
     ficavam no texto, na origem nem no "Ver estoque". Sonda 1 da revisão: dois garçons gravam 5 baixas recusadas
     inventadas cada um, a sexta da Gabi abre o agrupado com o Item 11, e a falha de verdade da caixa, 2 de Item 12,
     responde `somado` sem o Item 12 em aviso nenhum. Sonda 2: um garçom só basta, a sexta falha da caixa entra no
     agrupado inventado e o item some;
   - **o descarte segurava quem só tinha chegado ali pelo limite da loja.** O gerente confere o Item 11, que está
     certo, descarta o agrupado, e as falhas de verdade seguintes da caixa (itens 13 e 14), que nunca passou do
     limite dela, respondem `segurado`.
   Corrigido na função:
   - **cada relato entra no agrupado com o item e a quantidade**: no texto (" Também relatado por Carla do Caixa
     110: 2 de Item 12 110."), na lista `origem.dados.itens` (o id do produto ou do subproduto, o nome, a quantidade
     e quem relatou) e no "Ver estoque" (`acao.params.produto_ids` e `subproduto_ids`, tirados da lista). O
     agrupado já nasce com o item de quem o abriu na lista. O mesmo item da mesma pessoa entra uma vez, e a lista e
     o texto param em 50 itens;
   - **no agrupado, o descarte segura só quem passou do próprio limite** (`v_da_pessoa >= 5`). Quem chegou ali
     porque o limite da loja estava cheio com os avisos dos outros tem a falha seguinte num agrupado novo, com o
     item. Quem inventou e passou do próprio limite continua segurado;
   - **os itens de cada pessoa nos agrupados da última hora contam no limite de 5 dela**, como os avisos de item
     (abertos ou já descartados). Abaixo do limite, cada item novo dela entra no agrupado; quem já passou entra com
     um. Sem essa conta, não segurar pelo descarte viraria um caminho sem limite para quem inventa.
   Fui além da correção sugerida em dois pontos, cada um visto falhando antes:
   - **a falha seguinte da mesma pessoa, abaixo do próprio limite, também entra com o item.** A sugestão falava de
     quem relata depois; mas, com o agrupado inventado aberto e a caixa já nele, a segunda falha de verdade dela
     respondia `ja_aberto` e o item sumia, o mesmo efeito por outro caminho (bloco 10f, "a seguinte da caixa, abaixo
     do limite dela, também entra com o item"). Sem os garçons, cada uma teria o próprio aviso de item;
   - **a leitura do aviso aberto trava a linha (`FOR UPDATE`).** Com a lista na origem, dois relatos ao mesmo
     tempo gravavam cada um a lista que leram, e o item do primeiro sumia da lista e de `relatado_por` (o texto
     guardava os dois, porque soma ao valor da linha). Sonda com duas sessões, sem a trava: 2 itens e sem a caixa em
     `relatado_por`; com a trava, 3 itens e as 3 pessoas. A trava vale também para o "Também relatado por" do aviso
     de item, que tinha a mesma corrida no `relatado_por` desde o ajuste da revisão de segurança.
   Das duas saídas que a revisão deu para a espera, fiquei com a primeira (não segurar quem está abaixo do próprio
   limite). A segunda, segurar só o mesmo par de pessoa e item, deixava quem inventou e passou do limite reabrir o
   agrupado com um item novo logo depois de cada descarte.
2. **Menor: a lista "Executado ou descartado seguram" do JARVAS.md** dizia, nos alertas imediatos por produto, "na
   baixa recusada, só para quem a relatou". Passou a dizer "na baixa recusada e na venda sem estoque, só para quem a
   relatou", como o resto do documento, este spec e a função. O parágrafo do agrupado no JARVAS.md também foi
   corrigido ("com o primeiro item e o nome de cada pessoa" virou o item, a quantidade e o nome de cada relato).

Frases deste spec que o ajuste tornou falsas e foram corrigidas: a do caso de borda da baixa recusada que passa do
limite ("ninguém fica sem aviso por causa do aviso de outra pessoa"), a do segundo ajuste ("ninguém fica calado pelo
aviso de outra pessoa"), a descrição do agrupado do segundo ajuste, o critério 39 ("fica no mesmo aviso"), os
resíduos 14, 17 e 18, e as decisões da espera e da função. O resíduo 20 é novo.

### Critérios de aceite do terceiro ajuste da revisão
42. No aviso agrupado, cada relato entra com o item e a quantidade: no texto ("Também relatado por Carla do Caixa
    110: 2 de Item 12 110."), na lista `origem.dados.itens` e no "Ver estoque", para produto e subproduto; o agrupado
    nasce com o item de quem o abriu na lista; o mesmo item da mesma pessoa entra uma vez; com 50 itens, quem relata
    depois não aumenta o texto nem a lista. Prova: cenário 110, bloco 10f ("a falha de verdade da caixa entra no
    agrupado inventado com o item e a quantidade dela...", visto falhando: o texto só com o nome e o Item 12 em
    nenhum aviso; "o subproduto também entra com o item..."; "o mesmo item da mesma pessoa não se repete no texto";
    "com 50 itens no agrupado...", visto falhando), bloco 10c ("a sexta da caixa entra no aviso agrupado do garçom
    com o item e a quantidade dela", o caso da sonda 2, visto falhando) e bloco 10d (a lista nasce com o item e o
    Gui entra com o item, vistos falhando); guarda SQL "terceiro ajuste: no aviso agrupado, cada relato entra com o
    item e a quantidade..." (vista falhando).
43. No agrupado, o descarte segura só quem passou do próprio limite, e os itens de cada pessoa nos agrupados da hora
    contam no limite de 5 dela: descartado o agrupado inventado, a falha seguinte da caixa chega num agrupado novo,
    com o item; a garçom que inventou continua segurada; o outro garçom, que não estava no descartado, entra uma vez,
    com o nome e o item; abaixo do limite, cada item novo da caixa entra, e no limite, não; quem passou do limite
    entra com um item só. Prova: cenário 110, bloco 10f ("descartado o agrupado inventado, a falha seguinte da caixa
    chega num agrupado novo...", visto falhando: `segurado`; "a seguinte da caixa, abaixo do limite dela, também
    entra com o item", visto falhando: `ja_aberto`; "a quinta falha da caixa na hora..." e "a sexta não: os itens
    dela no agrupado contam no limite de 5 por hora...", as duas vistas falhando; "o Gui, que não estava no agrupado
    descartado, entra no da caixa uma vez...", visto falhando; "a Gabi, que passou do limite dela, entra no agrupado
    uma vez só" e "a Gabi, no limite dela e com o agrupado descartado, continua segurada", controles) e
    bloco 10d ("a falha seguinte da caixa na mesma hora entra no mesmo aviso agrupado com o item...", visto falhando:
    `ja_aberto`); guarda SQL "terceiro ajuste: o descarte do agrupado segura só quem passou do próprio limite..."
    (vista falhando).
44. Dois relatos ao mesmo tempo no mesmo aviso aberto ficam os dois na lista e em `relatado_por`: a leitura do
    aviso aberto trava a linha. Prova: sonda descartável com duas sessões no Postgres do ajuste (sem a trava, 2 itens
    e a caixa fora de `relatado_por`; com ela, 3 itens e as 3 pessoas); guarda SQL, o trecho `LIMIT 1 FOR UPDATE`
    (vista falhando contra a função sem a trava).

### Resultado do terceiro ajuste da revisão
- Vistos falhando antes, pelo motivo certo: o cenário 110 com a função do segundo ajuste parou em "FALHOU: 10c. a
  sexta da caixa entra no aviso agrupado do garçom com o item e a quantidade dela..."; numa cópia descartável que não
  para no erro, falharam as 13 conferências novas ou reescritas (2 no 10c, 3 no 10d e 8 no 10f), cada uma pelo motivo
  descrito no critério. Guarda SQL: os 2 casos novos falhando contra a migration do segundo ajuste, e o trecho da
  trava falhando contra a função sem ela.
- As sondas da revisão com a função nova: na sonda 1, a caixa responde `somado`, o agrupado diz "Também relatado
  por Carla do Caixa 110: 2 de Item 12 110." e tem os itens 11 e 12 na lista e no "Ver estoque"; depois do descarte,
  o Item 13 da caixa abre um agrupado novo (`agrupado`) e o 14 entra nele (`somado`). Na sonda 2, o Item 12 da
  sexta falha da caixa aparece no agrupado do garçom, como no controle sem o garçom.
- `npm run lint` limpo; `npm test`: 533 arquivos, 7793 testes (2 novos na guarda SQL, 1 caso dela reescrito);
  `npm run build` limpo.
- `npm run cenarios-banco` (Postgres próprio do ajuste, porta 55694, desligado e apagado no fim): 1527
  conferências, 0 falhas; o cenário 110 tem 132, contra 117 antes (10c com 1 a mais e 10f com 14).
- Para o integrador nada muda além do que já estava listado: a função mudou dentro da mesma migration (ainda não
  aplicada), o app não muda (as respostas são as mesmas) e a frase da linha do `schema.sql` continua valendo.

## Quarto ajuste da revisão (2026-12-21)

A revisão independente do terceiro ajuste (commit `5db76f1c`) achou um ponto importante e dois menores. O fluxo de
ajuste chama esta volta de "segundo ajuste da revisão"; aqui ela é a quarta, porque este spec já tem uma seção com
aquele nome. Os três conferem no código e foram vistos falhando antes da correção; não discordei de nenhum. A branch
é `rodada-219-ajuste3b`, porque `rodada-219-ajuste-b` e `rodada-219-ajuste3` já estavam presas a outras worktrees.

1. **Importante: com o agrupado aberto há mais de uma hora, o limite de 5 itens por pessoa não valia.** A conta que
   soma ao limite da pessoa os itens dela nos agrupados filtrava o agrupado pela hora em que ele nasceu
   (`i.created_at > now() - interval '1 hour'`). Aberto há mais de uma hora e com o limite da loja cheio, ele
   deixava de contar. No bloco 10g, com a função do terceiro ajuste, a Duda, caixa sem nenhum aviso dela, relatou 55
   itens inventados: 49 responderam `somado` e a lista chegou a 50. A falha de verdade seguinte, da Carla, 2 de
   Item 12, respondeu `ja_aberto`, e nenhum aviso tinha o Item 12 (os números da sonda da revisão). Corrigido na
   função:
   - **cada item do agrupado guarda quando entrou** (`em`, em segundos desde 1970, no item com que o agrupado nasce e
     em cada relato seguinte), e a conta do limite olha esse horário, em agrupado aberto ou já descartado, sem
     filtrar o agrupado pela hora em que nasceu. Guardei em segundos, e não como data, porque a conta converte o
     valor: com o `CASE` antes do cast, o que não for número fica de fora em vez de virar erro. A gerência grava
     direto na tabela, e um texto que não fosse data derrubaria a função para o estabelecimento inteiro;
   - **um relato por vez no estabelecimento passa pela conta do limite** (`pg_advisory_xact_lock` por
     estabelecimento, o mesmo padrão da 20270207 e da 20270214), na baixa recusada do caixa e do garçom sem aviso
     aberto do item. Fui além da correção sugerida aqui, visto falhando antes: numa sonda com duas sessões, a Duda
     com 4 itens no agrupado manda duas falhas ao mesmo tempo e, com a função do terceiro ajuste, as duas respondem
     `somado` e ela fica com 6; cada chamada simultânea a mais passava mais uma. Com a trava, a segunda responde
     `ja_aberto` e ela fica com 5. A mesma trava resolve o menor 2.
2. **Menor: o relato que chegava no instante em que o agrupado nascia perdia o item.** As duas leituras não achavam
   agrupado aberto, as duas chegavam ao INSERT, e o `ON CONFLICT DO NOTHING` da segunda não gravava nada: ela
   respondia `ja_aberto` e o item sumia (no aviso de item perde-se só o nome, resíduo 16; no agrupado, o item
   inteiro). Sonda com duas sessões e a função do terceiro ajuste, com o limite da loja cheio, a sexta da Gabi
   (Item 11) segurando a transação 3 segundos e a Carla (Item 12) chamando no meio: Gabi `agrupado`, Carla
   `ja_aberto`, o agrupado com 1 item e `relatado_por` [11003], e o Item 12 em nenhum aviso. Com a trava: Carla
   `somado`, 2 itens, `relatado_por` [11003, 11001] e o Item 12 no agrupado. Não fiquei com nenhuma das duas saídas
   que a revisão deu: voltar ao LOOP uma vez depois do INSERT pedia um segundo laço em volta do primeiro (ou repetir
   o INSERT), e estender o resíduo 16 deixava o item sumir. A trava fecha o caso com uma linha, no padrão do
   projeto, e fecha também a rajada do ponto 1.
3. **Menor: "Também relatado por" a própria pessoa.** No agrupado, a mesma pessoa com mais um item gerava "Venda
   registrada por Carla do Caixa 110. Também relatado por Carla do Caixa 110: 1 de Chopp 110.", que parece repetição
   ou erro. Agora quem já está no agrupado entra com "Mais uma venda de Carla do Caixa 110: 1 de Chopp 110.", que
   diz o que aconteceu: mais uma venda dela saiu sem descontar. Escolhi "Mais uma venda de", e não o "Mais uma de"
   sugerido, porque o aviso fala de vendas ("Mais vendas desta última hora", "Venda registrada por") e "mais uma de
   Carla" sozinho não diz do quê. Os blocos 10d e 10f conferem o texto novo.

Frases corrigidas: o resíduo 17 ("aberto há mais de uma hora, ele aceita de novo até 5 de cada pessoa"; aceitava 49
da mesma pessoa), a frase do caso de borda ("entra com cada item até completar o próprio limite" e "o aviso inventado
não esconde o item de outra pessoa", sem a ressalva do teto), o parágrafo do agrupado no JARVAS.md ("cada pessoa
entra com até 5 itens por hora" e "assim o aviso inventado não esconde o item de outra pessoa", também sem a
ressalva), o resíduo 16 (o agrupado não perde mais o item) e a decisão da função. Sobre o teto, a revisão pediu
dizer que ele "só enche com vários logins ao longo de horas"; a conta exata é um pouco diferente, e foi o que
escrevi: a 5 itens por pessoa por hora, 10 logins enchem na mesma hora, e um login sozinho leva pelo menos 10 horas.
Um caso de borda novo descreve os relatos simultâneos.

### Critérios de aceite do quarto ajuste da revisão
45. No agrupado, os itens de cada pessoa contam no limite de 5 dela pela hora em que cada um entrou, e não pela hora
    em que o agrupado nasceu: com o agrupado aberto há duas horas e o limite da loja cheio, uma caixa sem aviso dela
    entra com 5 itens inventados e não mais; a falha de verdade seguinte de outra pessoa aparece no agrupado com o
    item e no "Ver estoque"; passada uma hora da entrada dos itens dela, ela volta a ter 5, e não mais. Prova:
    cenário 110, bloco 10g (as três conferências vistas falhando: 49 itens da Duda e a lista com 50, a Carla
    `ja_aberto` sem o Item 12 em aviso nenhum, e a hora seguinte) e bloco 10d (o item com que o agrupado nasce
    guarda quando entrou, visto falhando); guarda SQL "quarto ajuste: os itens da pessoa no agrupado contam pela
    hora em que cada um entrou..." e o caso reescrito "terceiro ajuste: o descarte do agrupado segura só quem passou
    do próprio limite..." (vistos falhando).
46. Um relato de baixa recusada do caixa e do garçom por vez no estabelecimento passa pela conta do limite: a mesma
    pessoa não passa do limite com chamadas simultâneas, e o relato que chega no instante em que o agrupado nasce
    entra nele com o item. Prova: duas sondas descartáveis com duas sessões no Postgres do ajuste (nascimento: Carla
    `ja_aberto` e 1 item antes, `somado` e 2 itens depois; rajada: a Duda com 6 itens antes, 5 depois); guarda SQL
    "quarto ajuste: um relato por vez no estabelecimento..." (vista falhando).
47. No agrupado, a mesma pessoa com mais um item entra com "Mais uma venda de Carla do Caixa 110: 1 de Chopp 110.",
    e não com "Também relatado por" o próprio nome. Prova: cenário 110, blocos 10d ("a falha seguinte da caixa na
    mesma hora...", visto falhando) e 10f ("a seguinte da caixa, abaixo do limite dela..." e "o subproduto também
    entra com o item...", vistos falhando); guarda SQL "quarto ajuste: quem já está no agrupado entra com..." (vista
    falhando).

### Resultado do quarto ajuste da revisão
- Vistos falhando antes, pelo motivo certo: o cenário 110 com a função do terceiro ajuste parou em "FALHOU: 10d. o
  aviso agrupado diz o item..." (o item sem `em`); numa cópia descartável que não para no erro, falharam as 7
  conferências novas ou reescritas (2 no 10d, 2 no 10f e 3 no 10g), e o 10g repetiu os números da sonda da revisão
  (Duda com 49 `somado`, a lista com 50, Carla `ja_aberto`, o Item 12 em 0 avisos). Guarda SQL: 4 casos falhando
  contra a migration do terceiro ajuste (os 3 novos e 1 reescrito). As duas sondas de duas sessões, antes e
  depois, como no critério 46.
- `npm run lint` limpo; `npm test`: 533 arquivos, 7796 testes (3 novos na guarda SQL, 2 casos dela reescritos);
  `npm run build` limpo.
- `npm run cenarios-banco` (Postgres próprio do ajuste, porta 55693, desligado e apagado no fim): 1533
  conferências, 0 falhas; o cenário 110 tem 138, contra 132 antes (o bloco 10g, novo, com 6).
- Para o integrador nada muda além do que já estava listado: a função mudou dentro da mesma migration (ainda não
  aplicada), o app não muda (as respostas são as mesmas, `somado`, `agrupado` e `ja_aberto`), e a frase da linha do
  `schema.sql` continua valendo.

## Resíduos (registrados, fora deste item)
1. **Saldo lançado antes da trilha** não conta como controlado. Na 70a98f27 são 11 produtos com saldo e sem
   contagem; somem dos avisos de estoque até uma contagem. Decidir se uma contagem guiada pelo convite basta ou se
   vale um sinal explícito em `products` (rodada 220).
2. **O painel do sino (rodada 217)**: no tempo real, o aviso que vira `resolvido` ou `substituido` continua na lista
   aberta até o painel recarregar (ele só tira da lista "descartado" e "executado"); mostrar "atualizado agora" no
   aviso que voltou a "novo"; ler o detalhe (`origem`) só ao abrir um aviso.
3. **O motor não é periódico** nem roda no servidor: a ruptura da tarde, num turno sem gerente, só chega pelos
   alertas imediatos. Levar as regras para uma função do banco com pg_cron (gratuito) é a correção completa do M-3.
4. **`jarvas_resumo_vendas`** (servidor, assistente) ainda soma venda cancelada e agrupa o dia em UTC (S-2, parte do
   servidor).
5. **Cancelamento de item** com a senha não entra na conta por operador (só comanda inteira e venda paga).
6. **As 21 mensagens de `RAISE EXCEPTION` com travessão** de migrations antigas seguem como estão (decisão do dono).
7. **Abrir a aba Cancelamentos pelo aviso** (ajuste 1, menor 4): o aviso manda `params: {aba: "cancelamentos"}`, mas
   nenhuma tela lê `location.state.jarvas`. Para a rodada 217: o painel passar o parâmetro e o Relatório abrir a aba
   (`ABAS_BASE` tem "Cancelamentos"). Até lá o texto diz o caminho.
8. **O imediato de mínimo e o aviso agregado conviviam enquanto a situação dura** (ajuste 1, importante 3).
   Resolvido no ajuste da revisão de segurança (A-2): com o aviso do motor aberto e nomeando o produto no texto, o
   imediato de mínimo se fecha como `substituido`, e o zerado passou a se chamar "Sem estoque", como o do motor. Entre duas
   análises do motor (até 6 horas), o imediato aparece sozinho, que é o papel dele. Continua de fora a venda sem
   estoque: ela dispara a cada venda com saldo zero, fechada renasceria na venda seguinte, e fala de outra
   situação (a diferença na contagem).
9. **Índice para a pergunta "controla estoque"** (ajuste 1, menor 8), para o dono e o integrador, numa migration do
   estoque (não desta, que é só de `jarvas_insights`):
   `CREATE INDEX IF NOT EXISTS estoque_ajustes_tenant_produto_idx ON public.estoque_ajustes (tenant_id, produto_id);`
   Sem ele, cada item vendido de produto que não controla estoque percorre a trilha de ajustes do estabelecimento
   para responder `nao_controlado`. Outra saída, no app: pular a chamada da venda sem estoque quando o produto não
   tem trilha conhecida no aparelho (pede a lista do que é controlado também para o caixa).
10. **O mesmo item repetido no alerta sistêmico conta mais de uma vez** (ajuste 1, menor 7): uma venda pode ter o
    mesmo produto em duas linhas, cada uma com a sua baixa recusada, então contar distinto esconderia falha real.
    Quem forjar a lista com um item real repetido continua conseguindo "N itens", com o nome dele no texto.
11. **Lista de produtos parcial** (ajuste da revisão de segurança, menor da revisão final): `listarProdutos` não
    pagina, e acima do teto do PostgREST a lista vem cortada. Os alertas da venda dos produtos fora da lista ficam
    (critério 37), mas os avisos agregados (sem estoque, estoque baixo, previsão) avaliam só o que veio, e se
    nenhum controlado vier na lista o motor convida e fecha os agregados. Correção: a carga paginar, ou dizer ao
    motor que a lista veio parcial (`CoordenacaoDaCarga.jsx`, fora do território).
12. **Vendas e fechamentos que falham na carga chegam vazios** (A-1, segunda parte): com uma falha que não é de
    rede, a previsão de ruptura e a recorrência de diferença de caixa se encerram como resolvidas e voltam na
    análise seguinte depois da carga boa. A carga precisa dizer ao motor quais partes falharam (`partesComFalha` já
    existe em `CoordenacaoDaCarga.jsx`); para quem integra ou para a rodada 217.
13. **Produto apagado com trilha continua "controlado"**: `estoque_ajustes.produto_id` não tem chave estrangeira,
    então o id do produto apagado continua em `jarvas_estoque_controlado`. Fora da lista carregada, os alertas da
    venda dele não se encerram pelo motor (ficam até alguém agir), e um estabelecimento sem nenhum produto na lista
    e com trilha antiga não tem os avisos de estoque encerrados pelo motor.
14. **O garçom e a baixa recusada**, para o dono: o garçom nunca baixa estoque no app (sem PDV, a fila segura a
    baixa até a frente de caixa, o delivery o recusa antes da lista do estoque, e a `baixar_estoque` o recusa).
    Tirá-lo dos tipos `baixa_falhou` e `baixa_sistemica` fecha essa superfície inteira sem perder alerta legítimo,
    mas estreita a decisão de 2026-12-20 ("qualquer cargo"). Com o limite e a espera por pessoa, o risco que sobra
    é o garçom gravar até 5 avisos falsos por hora e entrar uma vez no aviso agrupado da loja, sempre com o nome
    dele e o item no texto. O segundo ajuste dizia que isso não calava a falha de verdade de ninguém, e estava
    errado: o agrupado inventado engolia o item de quem relatava depois. Desde o terceiro ajuste, cada relato entra
    no agrupado com o item e a quantidade, e o descarte dele não segura quem só chegou ali pelo limite da loja.
15. **A venda sem estoque e o mínimo, que pedem o saldo zerado ou no mínimo, não têm limite por hora**: um login
    pode gravar um aviso por produto controlado zerado (ou no mínimo), um aberto por chave, com o nome de quem
    gravou. Na venda sem estoque, o "vendido" e o "disponível" do texto vêm do aparelho (o banco confere só que o
    saldo está zerado), e nada prova que houve a venda. Até o segundo ajuste da revisão, descartar a venda sem
    estoque inventada calava a verdadeira daquele produto por 24 horas; agora o descarte segura só quem a gravou.
16. **Duas pessoas relatando a mesma baixa recusada no mesmo instante**, sem aviso aberto: as duas passam pela
    leitura, o índice recusa a segunda cópia e ela responde `ja_aberto` sem entrar no aviso. A próxima falha dela
    entra (`somado`). No aviso de item perde-se só o nome, porque o item é o mesmo. No aviso agrupado, em que cada
    relato é de um item diferente, perdia-se o item inteiro; desde o quarto ajuste da revisão isso não acontece: a
    trava por estabelecimento põe um relato por vez na conta do limite, e a leitura do agrupado que vem depois já vê
    o que nasceu. Para o dono: tomar a mesma trava antes da leitura do aviso do item fecharia também este caso, ao
    custo de pôr em fila todo relato de baixa recusada do estabelecimento; ficou de fora por ser um resíduo aceito
    e de efeito pequeno.
17. **O aviso agrupado tem teto, e o teto pode encher** (terceiro ajuste da revisão; antes dizia só o primeiro item
    de cada pessoa): cada pessoa entra com até 5 itens por hora, contando os avisos de item dela e os itens dela que
    entraram no agrupado na última hora, e quem já passou disso entra com um; o texto e a lista param em 50 itens, e
    quem relata depois responde `ja_aberto`, sem o item em aviso nenhum. Até o quarto ajuste da revisão, a conta
    olhava a hora em que o agrupado nasceu, e este resíduo dizia que, aberto há mais de uma hora, ele aceitava de
    novo até 5 de cada pessoa: era falso, aceitava 49 da mesma pessoa (sonda da revisão e bloco 10g). Agora cada
    item guarda quando entrou, e a conta olha isso. Dito com todas as letras: a 5 itens por pessoa por hora, encher
    os 50 pede 10 logins relatando na mesma hora, ou menos logins ao longo de várias horas com o agrupado aberto sem
    ninguém olhar (um login sozinho leva pelo menos 10 horas, e só enquanto o limite da loja estiver cheio). Cada um
    com o nome no texto, e o aviso com 50 itens já diz que é o sistema. Cheio o teto, a falha de verdade de quem
    relata depois não aparece em aviso nenhum até alguém agir no agrupado.
18. **Quem passou do próprio limite e teve o aviso agrupado descartado** responde `segurado` no resto da hora: a
    espera de 24 horas do agrupado vale só enquanto a pessoa está no limite dela, e na hora seguinte os 5 avisos por
    item voltam. Quem chegou ao agrupado só porque o limite da loja estava cheio não é segurado pelo descarte
    (terceiro ajuste da revisão; antes era, e a falha de verdade da caixa respondia `segurado`).
19. **O texto do agrupado fala "desta última hora"** e fica aberto até alguém agir: aberto por mais de uma hora, a
    frase envelhece (o painel mostra quando ele nasceu).
20. **O agrupado pode voltar depois do descarte** (terceiro ajuste da revisão): com o limite da loja cheio pelos
    avisos de outros, um login abaixo do próprio limite não é segurado pelo descarte e reabre o agrupado, com até 5
    itens dele por hora, um aberto por vez e sempre com o nome no texto. É o preço de não calar quem só chegou ao
    agrupado pelo limite da loja; quem passou do próprio limite continua segurado.

## Integração da rodada (2026-12-21)
A revisão do quarto ajuste aprovou com um ponto menor, fechado na integração: a trava por estabelecimento
(`pg_advisory_xact_lock`) entrava depois da leitura do aviso aberto do item, e o resíduo 16 tinha ficado mais
largo (dois relatos da mesma baixa recusada com meio segundo de diferença liam "sem aviso aberto" antes da
trava, e o segundo caía no `ON CONFLICT DO NOTHING` e respondia `ja_aberto`, sem o nome e sem a quantidade). Agora a
trava é tomada uma vez só, antes do `LOOP`, quando `p_tipo = 'baixa_falhou'` e o cargo é caixa ou garçom; quem
chega depois já lê o aviso que o outro gravou e entra nele com "Também relatado por". Com isso, o resíduo 16 se
fecha para a baixa recusada do caixa e do garçom; continua só para a gerência, que não passa pela trava e grava
direto. Prova: a guarda SQL "quarto ajuste e integração: um relato por vez no estabelecimento, da leitura do aviso
aberto até gravar" confere uma trava só, dentro da condição, antes do `LOOP`, da leitura `FOR UPDATE` e da conta
do limite (vista falhando antes).

