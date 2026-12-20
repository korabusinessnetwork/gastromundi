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
    é notícia; o aviso de situação do motor cobre o resto.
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
  - **A função dos alertas imediatos** aceita admin, gerente, caixa e garçom com cadastro ativo no estabelecimento;
    lê o nome do produto e do operador no banco; confere o saldo (a venda sem estoque só com o saldo zerado, o
    mínimo só com o saldo no mínimo); ignora o item não controlado (menos a falha sistêmica, que é do sistema);
    guarda o erro técnico só no diagnóstico, até 200 letras; e grava com `ON CONFLICT DO NOTHING` no índice.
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
    novo. Prova: cenário 110, bloco 3.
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
    DEFINER, grava os alertas imediatos de estoque para qualquer cargo do estabelecimento; o INSERT livre continua
    só da gerência" e "jarvas_estoque_controlado(), SECURITY INVOKER, o que controla estoque para o motor".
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
   Enquanto a situação dura, o imediato de mínimo e o aviso agregado do motor continuam convivendo (resíduo 8).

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
   aberto por chave. O mesmo item repetido na lista conta mais de uma vez (resíduo 10).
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
    guarda SQL "ajuste 1: o motor encerra os imediatos por produto pelas mesmas chaves do banco".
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
8. **O imediato de mínimo e o aviso agregado convivem enquanto a situação dura** (ajuste 1, importante 3): para o
   mesmo produto, "Estoque baixo: Água 110 (3 de 5)", da venda, e "Estoque baixo: Água 110", do motor. O imediato é
   o evento (o número da hora e quem vendeu) e o agregado, a lista; os dois fecham juntos quando a situação some.
   Juntar enquanto dura (fechar o imediato como `substituido` quando o agregado do motor está aberto e o contém) é o
   próximo passo; ficou fora porque a correção pedida foi o encerramento. A venda sem estoque não pode ser juntada
   assim: ela dispara a cada venda com saldo zero, e fechada renasceria na venda seguinte.
9. **Índice para a pergunta "controla estoque"** (ajuste 1, menor 8), para o dono e o integrador, numa migration do
   estoque (não desta, que é só de `jarvas_insights`):
   `CREATE INDEX IF NOT EXISTS estoque_ajustes_tenant_produto_idx ON public.estoque_ajustes (tenant_id, produto_id);`
   Sem ele, cada item vendido de produto que não controla estoque percorre a trilha de ajustes do estabelecimento
   para responder `nao_controlado`. Outra saída, no app: pular a chamada da venda sem estoque quando o produto não
   tem trilha conhecida no aparelho (pede a lista do que é controlado também para o caixa).
10. **O mesmo item repetido no alerta sistêmico conta mais de uma vez** (ajuste 1, menor 7): uma venda pode ter o
    mesmo produto em duas linhas, cada uma com a sua baixa recusada, então contar distinto esconderia falha real.
    Quem forjar a lista com um item real repetido continua conseguindo "N itens", com o nome dele no texto.
