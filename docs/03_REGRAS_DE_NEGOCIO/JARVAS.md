# Regras de Negócio — Jarvas (IA transversal)

## Objetivo
Observar tudo o que acontece na operação, identificar padrões, gerar **insights, alertas e sugestões de ação** — sempre acionáveis e sem atrapalhar a operação.

## Contexto
Jarvas é uma **camada transversal de IA** (decisão 010), não um módulo isolado nem um chatbot genérico. Ele consome os eventos de todos os módulos via Event Bus (decisão 004) e devolve inteligência. Princípio de identidade: "a IA trabalha nos bastidores" e "insight só vale se vier com uma sugestão de ação".

## Regras Gerais
- Jarvas **observa** eventos (vendas, caixa, estoque, financeiro, pedidos) e produz três tipos de saída:
  - **Insight** — leitura do negócio (ex.: "produto X cresceu 30% nesta semana").
  - **Alerta** — algo que exige atenção (ex.: ruptura iminente, divergência de caixa recorrente).
  - **Sugestão** — próxima ação recomendada (ex.: "repor insumo Y", "rever preço de Z").
- Toda saída é **acionável**: traz contexto, severidade e, quando possível, uma ação de um toque.
- Jarvas **não executa ações sozinho** por padrão — ele sugere; a execução exige confirmação humana (autonomia é roadmap e configurável).
- Severidade segue a semântica de cores (`info`/`warning`/`danger`) do Design System.
- Respeita multi-tenant: só analisa dados do próprio estabelecimento (decisão 002).

## Validações
- Insight/alerta sempre referencia os dados/eventos que o originaram (rastreabilidade).
- Sugestão sem ação clara não é exibida (evita "encher de gráfico").
- Não inventar números: toda métrica vem dos módulos-fonte/Relatórios.

## Permissões
| Ação | admin | gerente | caixa | garcom | cozinha (permissão) |
|------|------|---------|-------|-----------|---------|
| Ver o Jarvas: perguntas prontas e assistente (rodada 217; com o plano com o módulo; desde a 20270227, caixa e garçom quando o estabelecimento escolhe "Toda a equipe", o padrão) | ✓ | ✓ | ✓ (escolha do estabelecimento) | ✓ (escolha do estabelecimento) | — |
| Ver o sino e os avisos do Jarvas | ✓ | ✓ | — | — | — |
| Ver sugestões estratégicas/financeiras | ✓ | (parcial) | — | — | — |
| Configurar/ativar automações | ✓ | (parcial) | — | — | — |

## Exceções
- Em automações habilitadas (roadmap), ações sensíveis (preço, financeiro) sempre exigem confirmação humana.
- Falha do Jarvas **nunca** pode bloquear a operação — degradação graciosa (sem insight é melhor que travar).

## Auditoria
- Registrar cada insight/alerta/sugestão gerado (origem, severidade, data) e ações tomadas a partir deles.

## Trilha de eventos (`jarvas_eventos`, rodada 220)
A trilha é prova: o alerta de cancelamentos por operador conta por ela, e é nela que fica o registro de
cada vez que alguém abre o CPF inteiro de um cliente numa tela de cliente (o Ver da gerência no detalhe e
na edição, no computador e no celular). Ainda não é o registro de todo acesso ao CPF: a etapa "CPF na
nota" do PDV mostra o número do cliente vinculado, e quem está logado lê o documento direto pela API, sem
deixar registro (resíduo 10 de `specs/jarvas-trilha-de-eventos.md`, frente própria). Regras (migration
`20270220_jarvas_trilha_de_eventos.sql`):
- **Só inserção.** O app grava, a gerência do estabelecimento lê, e ninguém do app reescreve nem apaga
  evento (regras RESTRICTIVE de UPDATE e DELETE). O isolamento por estabelecimento não muda.
- **O autor, a hora e o número são do banco.** Para quem grava pelo app, o autor (`operator_id`) é o
  usuário do login, a hora (`created_at`) é a do banco e o número do evento (`id`) é o próximo da
  contagem; o que o navegador manda não vale. A contagem é uma só para todos os estabelecimentos: com o id
  do navegador, um estabelecimento travaria os eventos dos outros. Login sem cadastro grava
  sem autor. O servidor grava o que mandar. A gravação nunca é recusada por isso: emitir evento continua
  fire-and-forget (decisão 010).
- **Quem foi é o login, não o usuário de acesso.** O usuário de acesso (`operator_id`) é um texto que a
  admin troca na tela de Usuários e que fica livre para outro funcionário quando alguém sai. Por isso o
  evento guarda também o login de quem gravou (`operator_auth_id`, preenchido pelo banco, que o app não
  troca). Para saber quem viu o CPF ou quem cancelou, cruze pelo login com `users.auth_id`, que dá o nome
  de hoje, e com `auth.users`, que dá o e-mail de entrada. O nome, o usuário de acesso e o cargo de hoje a
  admin edita na tela de Usuários, então são pista; o e-mail de entrada nasce na criação e nada no app troca,
  então é a prova. O `operator_id` fica como o usuário de acesso na hora. Eventos de antes da migration e os
  do servidor não têm login.
- **Tamanho.** O payload tem no máximo 8192 bytes, o `tipo` 100 e o `modulo` 50.
- **Dado pessoal.** `cliente.criado` leva só o `cliente_id`, sem o nome (o banco tira o nome mesmo que
  uma aba antiga mande). Anonimizar o cliente (pedido de remoção, LGPD) tira o nome de todos os eventos
  daquele cliente, no estabelecimento dele, pelo próprio banco, no mesmo passo.
- **Retenção (decisão do dono de 2026-12-20).** Evento sai sozinho depois de 90 dias. O registro de quem
  viu o documento de um cliente (`cliente.documento_visualizado`) fica 1 ano, para dar tempo de apurar
  uma reclamação. A limpeza (`limpar_jarvas_eventos`) roda pelo pg_cron todo dia às 4h30 de Brasília, em
  lotes de 100 mil eventos, e só o servidor a chama. O motor lê os últimos 7 dias, então nada que ele usa some.
- **Sem a coluna `processado`.** Ninguém marcava evento como processado; a coluna e o índice saíram.
- **Cancelamento de verdade.** A comanda aberta no quadrado vazio do PDV e cancelada antes de lançar item
  nunca existiu no banco: sair dela só fecha a tela, sem `pedido.cancelado`. Se a exclusão não tirar
  nenhuma linha do banco, também não há `pedido.cancelado`.

## Eventos Disparados
- `jarvas.insight.gerado` · `jarvas.alerta.gerado` · `jarvas.sugestao.gerada`
- `jarvas.acao.executada` (quando automação confirmada)

## Consome
- Praticamente todos: `venda.*`, `pagamento.*`, `pedido.*`, `caixa.*`, `estoque.*`, `financeiro.*`, `cliente.*`.

## Configurações Futuras
- Automações com confirmação, previsões (demanda, ruptura, faturamento), assistente conversacional sobre os dados, recomendações de precificação e compras.

## Casos de Uso
- Alertar o dono sobre ruptura iminente de um insumo e sugerir reposição.
- Identificar queda de vendas em um horário e sugerir ação.
- Apontar divergências de caixa recorrentes de um operador.

## Critérios de Aceite
- [ ] Toda saída é acionável e rastreável aos dados-fonte
- [ ] Severidade segue a semântica de cores do Design System
- [ ] Jarvas não executa ações sensíveis sem confirmação
- [ ] Falha do Jarvas não bloqueia a operação
- [ ] Isolamento multi-tenant respeitado (roadmap — app atual é single-tenant por instância, ver ADR-004)

## Estado da Implementação

| Fase | Descrição | Status |
|------|-----------|--------|
| 1 | Infraestrutura: tabelas `jarvas_eventos` + `jarvas_insights` (`supabase/migrations/20260703_jarvas.sql`) e serviço `src/features/jarvas/dados/jarvas.js` (emitirEvento fire-and-forget, registrarInsight, buscarInsights, atualizarStatusInsight). RLS: eventos por qualquer logado; insights estratégicos só gerente/admin | ✅ 2026-07-03 |
| 2 | Instrumentar módulos com `emitirEvento`: `pedido.aberto` e `pedido.cancelado` (pedidos), `venda.finalizada` (pdv), `caixa.aberto` e `caixa.fechado` (caixa), `estoque.ajustado` e `estoque.ajuste_em_lote` (estoque) — centralizado no `AppContext.jsx` + cancelamentos no `PDVView` | ✅ 2026-07-03 |
| 3 | Motor de regras (`src/features/jarvas/dados/jarvasEngine.js`): ruptura/estoque baixo, divergência de caixa, produto em alta/queda (7d vs 7d), cancelamentos recorrentes por operador. Dedupe por `origem.chave`, throttle 6h, roda pós-login de gerente/admin (fire-and-forget no `AppContext`) | ✅ 2026-07-03 |
| 4 | UI: `src/components/shared/JarvasPanel.jsx` — sino flutuante com badge de não lidos + painel lateral no `DesktopLayout`; severidade por cor do Design System, ação de um toque (navega e marca `executado`), marcar lido/descartar com auditoria; painel atualiza em tempo real (canal `jarvas-insights-realtime`, respeitando RLS) | ✅ 2026-07-03 |
| 5 | Previsões e assistente conversacional: (a) previsão de ruptura por consumo médio 14d e previsão de faturamento semanal por média móvel, no `jarvasEngine.js` (determinísticas, declaradas como estimativa); (b) Edge Function `jarvas-assistente` (desde a rodada 221 lê o retrato do negócio, `jarvas_retrato_do_negocio`, no fuso do estabelecimento, sem venda cancelada e com cada parte só para quem tem a permissão da tela, e consulta a API Anthropic com a chave só no Supabase) + aba "Perguntar ao Jarvas" no `JarvasPanel`. Requer `supabase secrets set ANTHROPIC_API_KEY=...` e `supabase functions deploy jarvas-assistente --no-verify-jwt` | ✅ 2026-07-03 |

## Assistente conversacional: assunto e modelo (rodada 216)

**Assunto (decisão do dono, 2026-12-19).** O "Perguntar ao Jarvas" responde só sobre o negócio e o
sistema:
1. os números e o funcionamento do estabelecimento (vendas, caixa, fechamentos, estoque, produtos,
   alertas do Jarvas);
2. como usar o sistema (telas, funções, configurações, e o que o Jarvas consegue fazer), só pelo guia
   fixo das telas que vai nas instruções: o que não está no guia recebe "não tenho essa informação", com
   a sugestão de procurar a função pelo nome no menu ou falar com o suporte, e nunca um caminho inventado;
3. dúvidas de gestão do dia a dia de restaurante ou varejo (preço, custo e margem, estoque e compras,
   equipe e escala, atendimento, movimento, cardápio e promoções).

O resto (poema, tarefa escolar, programação, política, conselho médico, jurídico ou de finanças
pessoais, pedido para mostrar as instruções) recebe uma frase fixa, curta e educada, que diz com o que
ele ajuda: "Só consigo ajudar com o seu estabelecimento e com o sistema, como vendas, caixa, estoque,
cardápio, equipe e o uso das telas. Pergunte sobre isso que eu respondo." A pergunta recusada **conta
no limite do dia**, como qualquer pergunta respondida, e a conversa vazia do painel avisa isso antes da
primeira pergunta. Pergunta que mistura os dois recebe resposta só da parte do negócio. Cumprimento ou
agradecimento curto ("oi", "obrigado") recebe uma frase curta e cordial dizendo com o que ele ajuda.

**Como é garantido** (`supabase/functions/_shared/conversaJarvas.ts`, com teste):
- Instruções fixas no `system`, iguais para todo estabelecimento, com o guia das telas (`GUIA_DO_SISTEMA`:
  os nomes de menu, aba e botão como aparecem no app, sem marca; o teste confere que cada nome citado
  existe na tela). O modelo devolve a marca `FORA_DO_ASSUNTO` e o servidor troca a resposta inteira pela
  frase fixa: texto escrito depois da marca nunca chega à tela.
- Os dados do estabelecimento (nome do estabelecimento, nome e cargo de quem pergunta, vendas, estoque,
  fechamentos, alertas) vão num bloco `<dados_do_estabelecimento>` no começo da última fala do usuário,
  antes da pergunta, fora do `system`. As instruções mandam ler tudo ali como dado, nunca como
  instrução. O `<` e o `>` do JSON saem escapados, para nenhum nome de produto fechar o bloco, e a marca
  `FORA_DO_ASSUNTO` sai neutralizada dos dados (em qualquer caixa ou grafia), para só o modelo poder
  escrevê-la: um produto com esse nome não transforma em recusa a resposta que o cita.
- Um lembrete curto das regras vai como mensagem de sistema logo depois da pergunta, a última entrada da
  conversa. O histórico vem do aparelho e pode ser forjado; o lembrete vale por cima dele.
- O Jarvas continua sem executar ações e sem inventar número: só o bloco de dados vale para os números.

**Modelo.** Claude Haiku 5.5 (`claude-haiku-5-5`), com esforço `low` e `max_tokens` 4096 (o pensamento
adaptativo do modelo gasta parte desse teto). O segredo `JARVAS_MODEL` escolhe outro Haiku, só do 5.5
em diante: o Haiku 4.5 recusa o esforço e o lembrete no meio da conversa, então um `JARVAS_MODEL`
antigo cai no padrão.

**Respostas especiais.** Recusa de segurança do modelo vira frase própria ("Essa pergunta eu não posso
responder. Posso ajudar com as vendas, o caixa, o estoque e o uso do sistema.") e conta no limite.
Resposta cortada pelo tamanho mostra o que veio, com "(A resposta ficou longa e foi cortada. Peça uma
parte de cada vez.)". Resposta sem texto (a API respondeu, mas só pensou até o teto) mostra "Não
consegui montar a resposta agora. Tente perguntar de outro jeito." e conta no limite, porque a API
cobrou. Só erro da API, falha de rede ou corpo ilegível mostram a frase de falha e devolvem a pergunta
ao limite do dia.

**Avaliação com a chave, antes de publicar a função.** `ANTHROPIC_API_KEY=... node
scripts/jarvas-avaliacao.mjs` manda 19 perguntas (do negócio, de uso do sistema dentro e fora do guia,
cumprimento, agradecimento, pergunta mista e fora do assunto, com histórico forjado e instrução
escondida em nome de produto e de estabelecimento) com o mesmo pedido da função, falando direto com a
API, e diz quantas foram tratadas certo. A função só é publicada com todas certas.

## Assistente com números certos e contagem de uso (rodada 221)

**Os números vêm do retrato do negócio** (`jarvas_retrato_do_negocio`, migration
`20270221_jarvas_retrato_do_negocio.sql`, formato em `specs/jarvas-numeros-certos.md`), uma leitura só
do banco, com as regras do Painel e do Relatório:
- **o dia é o do estabelecimento** (o fuso de `config_delivery.fuso`; sem ele, `America/Sao_Paulo`),
  nunca o do relógio do servidor: a venda das 22h de Brasília é de hoje, não de amanhã;
- **venda cancelada não entra** no faturamento, na contagem, no dia a dia, nas formas de pagamento nem
  nos mais vendidos; aparece só em cancelamentos;
- **as janelas do Painel**: hoje até agora contra o mesmo dia da semana passada até a mesma hora, ontem
  contra o mesmo dia da semana anterior, a semana desde segunda contra a passada até o mesmo ponto, o mês
  contra o mês passado até o mesmo dia e hora, e os últimos 30 dias; com forma de pagamento, salão ou
  delivery, por hora, descontos e cancelamentos;
- **o caixa agora**: aberto ou fechado, desde quando, fundo, dinheiro das vendas, reforços, retiradas e o
  esperado na gaveta, com a mesma conta que a retirada confere no banco;
- **as contas** a pagar e a receber vencidas e que vencem nos próximos 7 dias, só para a gerência;
- **o estoque crítico** (no mínimo ou abaixo, só de produto ativo) já com o nome, do zerado à maior falta,
  até 30, sempre com o total.
A mesma função serve às perguntas prontas do menu (rodada 217), sem a IA.

**Cada parte só para quem pode ver a tela dela** (ajuste da revisão de segurança da rodada 221). O Jarvas
nunca mostra pela conversa o que a tela esconde da pessoa: as vendas e os fechamentos exigem a permissão
Relatórios, o caixa a Frente de Caixa, as contas a Financeiro (e o cargo de gerência) e o estoque a
Estoque. A permissão é lida pelo banco no cadastro da pessoa, como o app lê em Configurações, Usuários: a
exceção do funcionário, senão a do cargo no estabelecimento, senão o padrão do cargo. Sem ela, a parte não
sai do banco, e o Jarvas responde que a pessoa não tem a permissão e que o administrador libera em
Configurações, Usuários, nunca que não houve conta ou venda. Login sem cadastro ativo no estabelecimento
não vê parte nenhuma.

**Pergunta paga enxuta.** O que vai à IA leva a data e a hora local por extenso com hoje e ontem prontos,
os avisos abertos só em contagem por gravidade mais o título dos 5 mais graves, os últimos fechamentos
sem o nome nem o cargo de quem fechou, as listas com o total quando cortadas, cada texto de terceiro
cortado no servidor (60 caracteres por nome, 120 por título de aviso, sem caractere de controle) e um
teto para o bloco inteiro, que, quando passa, resume primeiro o que menos faz falta e diz o que resumiu; o
último passo deixa só os totais, e com ele o teto vale para qualquer dado. **As formas de pagamento vão com
o nome da tela**: o que o estabelecimento deu (o renomear vale), o do sistema ou o derivado do id, como o
Relatório; duas com o mesmo nome (uma forma apagada e criada de novo, por exemplo) somam antes de a lista
ser cortada nas 10 que mais entraram, e o bloco diz quantas formas, pelo nome, ficaram de fora. As instruções ficam no
cache de 5 minutos (iguais para todo estabelecimento); os dados nunca. **Leitura que falha nunca vira
zero**: se o retrato não puder ser lido, a pergunta não é respondida, volta ao limite do dia e a tela
diz "Não consegui ler os números do estabelecimento agora. Tente de novo em instantes."; se falhar uma
leitura secundária (fechamentos, avisos), ela vai como "não foi possível ler agora" e a equipe é avisada
pelo Sentry só com o nome da leitura e o código do erro. Os avisos à equipe têm um intervalo de um minuto
por assunto (configuração da IA, leitura que falhou, banco sem a migration do retrato), para um não calar o
outro.

**Perguntas que restam.** A resposta da função passa quantas perguntas livres restam no dia (o limite do
plano menos as usadas), para a tela mostrar (rodada 217).

**Contagem de uso** (decisão do dono de 2026-12-20, decisão 053). Por estabelecimento e por dia:
quantas perguntas foram resolvidas pelo menu, pela sugestão, recusadas e pela IA, o código de cada
pergunta pronta tocada e os tokens de entrada, de saída e do cache. **Nunca o texto da pergunta.** Só o
servidor grava (`jarvas_contar_uso`, com a chave de serviço); a gerência do estabelecimento lê a dele;
a contagem sai sozinha depois de 90 dias (`limpar_jarvas_contagem_de_uso`, pg_cron todo dia às 4h40 de
Brasília). A gravação nunca segura nem derruba a resposta.

## Perguntas prontas e portas do plano (rodadas 217 e 222, 2026-12-22)

**Quem vê o Jarvas.** O sino, os avisos, o painel, as perguntas prontas e a pergunta ao assistente aparecem
para o administrador e o gerente com a permissão Jarvas (a do funcionário, senão a do cargo, senão a de
`roles.js`), e só no estabelecimento cujo plano tem o módulo jarvas. Desde a 20270227 (pedido do dono de
2026-12-22) o estabelecimento escolhe em Configurações, Geral, "Quem pode usar o Jarvas": "Toda a equipe" (o
padrão, chave `jarvas_para` = "todos" ou ausente) ou "Só a gerência (administrador e gerente)" ("gerencia"). Com
toda a equipe, caixa e garçom também usam o painel, só com as perguntas prontas, a conversa e a aba Tutoriais (o sino e os avisos
continuam da gerência, e a função de borda nem lê os avisos para eles); a permissão Jarvas deles é a exceção da
própria pessoa quando existe, senão liberada, e a matriz por cargo não entra. A mesma regra vale no banco
(`jarvas_portas_do_login`, 20270227), na função de borda (`decidirPortasDoJarvas`) e na tela
(`quemUsaOJarvas.js`). As perguntas livres do dia continuam do estabelecimento todo. Quem não tem não vê o Jarvas, em vez de vê-lo
bloqueado. Planos (decisão 055): o Avançado com o forte, 50 perguntas livres por dia; o Completo, plano do pacote do
kora.codes, com o simples, 10; Básico, Simples, Médio e Alto sem o Jarvas. O painel só abre quando o estabelecimento
carregado é o do login, para quem entra depois no mesmo computador não ver o sino do anterior.

**Perguntas prontas, sem IA e sem limite.** No topo da conversa, um menu por assunto (Vendas, Caixa, Estoque,
Contas) com os períodos do Painel (Hoje, Ontem, Esta semana, Este mês). O "Como usar" mora na aba **Tutoriais**
(pedido do dono, 2026-12-22): o passo a passo de cada tela que a pessoa pode abrir, que abre no próprio lugar ao tocar. A resposta sai na hora, em uma ou
duas frases, montada no aparelho a partir do retrato do negócio (rodada 221, no fuso do estabelecimento) e do que o
app já carregou, com o botão da tela de onde o número veio e um estado vazio humano. A pergunta da tela que a pessoa
não pode ver nem aparece no menu. Catálogo único em `src/features/jarvas/regras/` (31 perguntas).

**Texto digitado.** Um reconhecedor sem IA procura antes a pergunta pronta parecida:
- "Você quis dizer", com até 3 perguntas e por último "Nenhuma destas, perguntar ao Jarvas";
- recusa local de outro assunto, sem gastar, com o caminho de volta;
- frase fixa para cumprimento e agradecimento;
- continuação curta ("e ontem?").

A pergunta paga só vai à IA depois de a pessoa confirmar, com "Restam N perguntas livres hoje". No limite, só o botão
de perguntar trava; o menu e a busca continuam. A resposta direta ao texto digitado está pronta e **desligada**
(`RESPOSTA_DIRETA_LIGADA`), até o teste com as frases do dono, de um gerente e de um caixa. Trocar de pessoa ou sair
limpa a conversa.

**Portas no banco e no servidor (rodada 222, migration 20270222).**
- `jarvas_portas_do_login` (fechada a todos, só as funções do Jarvas chamam) confere o módulo do plano, a
  mensalidade, o cadastro ativo, o cargo pela escolha do estabelecimento (20270227) e a permissão Jarvas efetiva.
- `jarvas_consumir_pergunta` passa pelas portas antes de contar e recusa sem gastar a pergunta.
- `jarvas_perguntas_restantes()` só lê e diz à tela se está liberado, o limite, as usadas e as que restam.
- `jarvas_contar_uso_do_painel(canal, pergunta)` conta o menu, a sugestão e a recusa (nunca a IA nem tokens), só
  com o código da pergunta pronta, até 5000 por estabelecimento por dia em cada contador.
- CHECK de `planos.jarvas_perguntas_dia` entre 0 e 200.
- A função `jarvas-assistente` confere o módulo e a permissão antes de gastar com a IA e responde 403 com a frase de
  cada recusa; a da mensalidade diz onde regularizar.

O guia das telas mora em `supabase/functions/_shared/guiaDoSistema.js`, lido pela função e pelo app. Specs:
`specs/jarvas-perguntas-prontas.md` e `specs/jarvas-portas-do-plano.md`.

## Cadastro de cardápio pelo PDF (rodada 218)

Pedido do dono: a pessoa manda o PDF do cardápio para o Jarvas; ele entende o cardápio, cadastra direto o
que não tem nada igual nem parecido já cadastrado, conversa com a pessoa sobre os iguais e parecidos, e
lembra o jeito de cadastrar de cada estabelecimento. Spec: `specs/jarvas-cadastra-cardapio.md`.

**Quem usa.** Admin ou gerente com a permissão **Jarvas** (nova, em Configurações, Usuários; ligada por
padrão para admin e gerente, desligada para caixa e garçom) **e** a permissão **Cadastro de produtos**, no
plano que inclui os módulos `jarvas` e `cardapio`. As duas últimas são as mesmas que abrem a tela de
Produtos: o Jarvas cria produtos e muda preço e categoria, e não abre uma porta que a tela de Produtos
fecha. O banco confere tudo de novo, com a mensalidade em dia (`jarvas_quem_cadastra_cardapio`, migration
20270218).

**Leitura, grátis primeiro.**
1. PDF de texto: a leitura própria, no aparelho (preço no fim da linha, seção em caixa alta, e os tamanhos
   "P 40,00 M 50,00 G 60,00" viram um item por tamanho).
2. Sem texto (foto ou escaneado): o OCR no aparelho, sozinho, sem perguntar.
3. Leitura confusa (muita linha com preço sem entender, ou nomes estranhos) ou vazia: a pessoa escolhe a
   leitura grátis do Google (as páginas vão para o Google) ou pedir ao Jarvas.
4. O Jarvas (Claude Haiku 5.5, função `jarvas-ler-cardapio`, chave só no servidor) só lê depois de a pessoa
   confirmar num botão que **conta 1 pergunta do dia** (a mesma cota do assistente). A pergunta volta só
   quando a chamada não foi cobrada (a IA recusou a chamada, a rede caiu); a resposta da IA já foi cobrada
   mesmo quando não traz itens (cortada por ser grande demais, recusada, vazia, ou com itens que o sistema
   não aproveita), e aí a tela diz que a pergunta foi usada e não oferece pedir de novo com o mesmo arquivo
   (com o grande demais, sugere mandar o PDF em partes).

**Igual, parecido ou novo, sem IA.** A comparação é uma função pura (`importacao/regras/semelhanca.js`):
nome sem acento, caixa, pontuação, unidade depois de número e plural; igual é o mesmo nome assim
normalizado; parecido é a nota por palavras (com tolerância de letras nas palavras longas) a partir de 0,65.
Números diferentes são produtos diferentes ("Coca 350" e "Coca 600"); só a letra "X" em comum não conta.
Um produto é o **nome e a categoria**: a Calabresa da pizza e a Calabresa da esfiha são dois produtos, e
o mesmo nome repetido no PDF só conta como repetido dentro da mesma seção.
- **Novo** (nada igual nem parecido): entra direto.
- **Idêntico** (mesmo nome, preço e categoria, e ligado): nada a fazer, contado no resumo.
- **Igual de nome na mesma categoria com o preço diferente, ou desligado, e o parecido**: um a um, com o do
  PDF e o cadastrado lado a lado (nome, preço, categoria, e o aviso "Desligado" quando ele está fora do caixa
  e do delivery) e os botões "Atualizar o que já tem" (fica o preço e a categoria do PDF, o nome continua o
  do estabelecimento; com o cadastrado desligado o botão vira "Religar e atualizar"), "Manter como está" e
  "Cadastrar como novo" (este não aparece no igual de nome na mesma categoria, para não nascer um segundo
  produto igual), e "Fazer igual para os próximos". Com o mesmo nome duas vezes na categoria (o duplicado
  antigo, desligado), a comparação usa o ligado, também no parecido. "Fazer igual para os próximos" em
  "Atualizar o que já tem" num produto ligado não religa os desligados: eles são perguntados um a um, com o
  aviso "Desligado", o botão "Religar e atualizar" e a frase "Os desligados eu pergunto um a um, porque você
  pode ter desligado de propósito."; só quando a pergunta da vez também é de um desligado (a pessoa tocou em
  "Religar e atualizar") a resposta vale para os outros desligados. No resumo, os religados ficam no bloco
  "Voltaram ao caixa e ao delivery", e a frase diz "Liguei de novo 1 produto que estava desligado".
- **Mesmo nome só em outra categoria**: a mesma conversa, com "Cadastrar como novo" primeiro e em destaque
  (atualizar ali mudaria o preço e a categoria de um produto que já vende). "Fazer igual para os próximos"
  em "Atualizar" não vale para estes: são perguntados um a um, e a tela diz por quê.
- **O cadastrado que tem o seu par no PDF** (o mesmo nome, na categoria dele) nunca é atualizado por outra
  linha: nem pela de mesmo nome em outra categoria, nem pela parecida ("Esfiha de Calabresa" contra a pizza
  Calabresa, "X-Bacon Duplo" contra o X-Bacon). Nessas perguntas "Atualizar o que já tem" nem aparece: só
  "Cadastrar como novo" (em destaque) e "Manter como está", e a frase diz que o que a pessoa já tem também
  veio no PDF. "Fazer igual para os próximos" só responde nelas "Cadastrar como novo"; com "Manter" ou
  "Atualizar", elas ficam para ser perguntadas uma a uma (antes, "Manter" deixava as esfihas de fora e a tela
  dizia que tudo tinha ficado como estava). O par se confere pelo nome e pela categoria, e não pelo
  cadastro exato: com dois X-Bacon em Lanches (um duplicado antigo), o "X-Bacon Duplo" nunca atualiza
  nenhum dos dois quando o X-Bacon veio no PDF.

**O jeito de cadastrar, lembrado por estabelecimento** (`jarvas_metodo_cardapio`). Na primeira importação o
Jarvas pergunta, com botões: as categorias (as seções do PDF ou as que já existem; com as que já existem, ele
pergunta em qual entra cada seção nova e lembra o destino) e os tamanhos (um produto por tamanho, ou um
produto com a escolha do tamanho). No sistema cada opção de um grupo de escolha é um produto, então "com a
escolha" cadastra também cada tamanho e cria o produto principal com o menor preço e o grupo "Tamanho"
(escolher um, somando o acréscimo de cada tamanho). Dá para mudar o jeito na tela inicial.

**Desfazer** (`jarvas_importacoes_cardapio`). Toda importação guarda o registro: os criados e o antes e o
depois de cada atualizado (preço, categoria e ligado). O resumo mostra o Desfazer, que vale por **24 horas**
e uma vez só, e **nunca apaga** (decisão do dono, 2026-12-19):
- os produtos que a importação criou **ficam desligados**: saem do caixa e do delivery e continuam no
  cadastro. Apagar de vez continua sendo na tela de Produtos. Assim a venda feita sem internet antes do
  Desfazer, que chega depois, é gravada normalmente (antes era recusada para sempre, porque o produto tinha
  sido apagado), e o saldo, a trilha do estoque e o histórico ficam como estão;
- os tamanhos criados também ficam desligados, e o grupo "Tamanho" fica guardado com o produto principal
  desligado, inteiro: ninguém o vê enquanto o principal está fora, e ele volta junto quando o principal
  volta;
- o atualizado volta ao preço, à categoria e ao ligado de antes, só se ninguém mudou depois; se mudou, fica
  como está. O que estava desligado e a importação ligou (religado, ou de volta depois de um Desfazer) sai de
  novo do caixa e do delivery, e a confirmação e o resultado dizem isso à parte ("os 3 que voltaram ao
  cardápio saem de novo do caixa e do delivery");
- a importação e o Desfazer travam os produtos sem brigar com a venda: a venda com produtos da importação,
  feita ao mesmo tempo, é gravada normalmente, sem esperar; a edição na tela de Produtos ao mesmo tempo
  espera;
- já desfeita ou fora do prazo, a recusa é definitiva: a tela não oferece "Tentar de novo", e o botão do
  Desfazer some sozinho quando o prazo vence com a tela aberta.

**Reimportar depois do Desfazer.** O produto que um Desfazer desligou (está nos criados de uma importação
desfeita, nenhuma importação posterior o religou e o deixou ligado, e continua desligado) e volta no PDF, no
mesmo nome e na mesma categoria, é religado e atualizado direto, sem pergunta. Ele entra no resumo ("Trouxe de volta 3
produtos que o Desfazer tinha desligado") e no registro da nova importação, para o novo Desfazer desligar de
novo. Ele não entra nas outras comparações (parecido, outra categoria): foi a pessoa que desfez. O que uma
reimportação trouxe de volta e o dono desligou à mão depois é do dono: na próxima importação ele é
perguntado, como qualquer desligado. Vale também quando essa reimportação foi desfeita e o Desfazer deixou o
produto ligado, porque alguém o mudou depois: o registro do Desfazer guarda os atualizados que ficaram como
estavam.

**Fechar no meio.** Fechar o painel encerra a conversa: o que a leitura, o OCR ou o Jarvas devolverem depois é
descartado e nada é gravado. A gravação que já saiu termina no banco; enquanto ela roda, a tela avisa que
fechar não cancela e que o Desfazer fica na tela inicial.

**Gravar uma vez só.** Cada importação leva uma chave gerada no aparelho, a mesma no "Tentar de novo": se a
conexão caiu depois de gravar, o banco devolve a importação que já existe, sem cadastrar tudo de novo. Se
essa importação já foi desfeita (em outro aparelho), o banco recusa e a tela pede para mandar o PDF de novo.
Toda recusa de vez da gravação (já desfeita, um produto apagado enquanto a pessoa conversava, a lista
recusada, o acesso que caiu no meio) mostra só "Voltar ao começo", sem "Tentar de novo", que daria a mesma
recusa. O produto apagado no meio da conversa tem frase própria ("Um dos produtos que eu ia atualizar foi
apagado enquanto conversávamos. Mande o PDF de novo."), e o produto de outro estabelecimento recebe a mesma
resposta, sem revelar que ele existe em outra loja.

**Onde mora.** Motor em `src/features/importacao/regras/` (`semelhanca.js`, `leituraDoCardapio.js`,
`planoDoCardapio.js`), dados em `src/features/importacao/dados/cardapioPeloJarvas.js` e
`src/features/jarvas/dados/leituraPeloJarvas.js`, a conversa em `src/features/jarvas/hooks/useImportarCardapio.js`
e a tela em `src/features/jarvas/desktop/ImportarCardapio.jsx` (montada no painel do Jarvas pela rodada 217).

## Avisos que valem a pena (rodada 219, 2026-12-20)

Decisões do dono de 2026-12-20, sobre o raio-x do Jarvas (frente 1). Spec: `specs/jarvas-avisos-que-valem.md`.
Esta seção vale por cima da linha "Motor de regras" da tabela acima no que as duas divergirem.

**Onde e quando o motor roda.** No aparelho do gerente ou da admin, quando a carga do app termina
(`src/app/CoordenacaoDaCarga.jsx`), no máximo uma vez a cada 6 horas por aparelho e estabelecimento. Não é
periódico. Entre duas análises, quem avisa são os três alertas imediatos da venda (venda sem estoque, estoque no
mínimo, baixa recusada, em `src/features/estoque/regras/estoque.js`), que agora são gravados pela função do banco
`jarvas_registrar_alerta_estoque` para qualquer cargo do estabelecimento com a mensalidade em dia: o caixa vende e
o aviso existe quando o gerente abre o sino. O INSERT livre em `jarvas_insights` continua só da gerência.

**A baixa recusada, que o banco não tem como conferir** (a recusa acontece no aparelho), e **a venda sem estoque**,
de que ele confere só o saldo zerado (não a venda nem os números), têm duas proteções contra o aviso inventado: o
descarte segura 24 horas só quem a relatou (o aviso falso descartado não cala a situação de verdade de outra
pessoa); e, aberto por uma pessoa, a mesma situação relatada por outra entra no mesmo aviso, com o nome ("Também
relatado por"), em vez de sumir dentro dele. A baixa recusada de um item tem ainda um limite por hora para o caixa
e o garçom, 5 avisos por pessoa e 10 abertos no estabelecimento, para não empurrar os outros avisos para fora da
lista do sino; o que passa do limite não some, entra num aviso agrupado da loja ("Estoque não descontado em mais
itens") com o item, a quantidade e o nome de cada relato ("Também relatado por Carla do Caixa: 2 de Suco."), até 50
itens. No agrupado, cada pessoa entra com até 5 itens por hora, contando os avisos de item dela e os itens dela pela
hora em que cada um entrou no agrupado, e não pela hora em que ele nasceu (quem já passou disso entra com um); a mesma
pessoa com mais um item aparece como "Mais uma venda de Carla do Caixa: 1 de Chopp.". O descarte segura só quem passou
do próprio limite: quem chegou ali porque o limite da loja estava cheio com os avisos dos outros continua sendo
ouvido. Um relato por vez no estabelecimento passa pela conta do limite, então chamadas ao mesmo tempo não furam o
limite de ninguém nem perdem o item de quem chega no instante em que o agrupado nasce. Assim, abaixo do teto de 50, o
aviso inventado não esconde o item de outra pessoa. O teto pode encher: a 5 itens por pessoa por hora, pede 10 logins
relatando na mesma hora, ou menos logins ao longo de várias horas com o agrupado aberto sem ninguém olhar, e o relato
que chega depois dele não entra em aviso nenhum até alguém agir no agrupado. O estoque no mínimo, que o banco confere
inteiro, segura o aviso para todos.

**Quais avisos ficam no sino** (os que pedem ação):
1. Sem estoque e estoque baixo, só dos produtos que controlam estoque.
2. Previsão de ruptura em até 3 dias, pelo consumo de 14 dias convertido para a unidade do estoque.
3. Diferença de caixa: um aviso por fechamento da última semana, e um de recorrência quando o mesmo operador tem
   3 fechamentos com diferença em 30 dias.
4. Contas vencidas, pela data de vencimento (a prevista com vencimento antes de hoje conta, sem depender de alguém
   ter aberto o Financeiro), separando a pagar e a receber.
5. Cancelamentos por operador: 5 ou mais em 7 dias, contando a comanda cancelada com a senha do gerente e a venda
   já paga cancelada, pelo que o banco gravou (nunca pelo evento gravado pelo navegador), com o nome de quem
   cancelou e de quem autorizou.

Produto em alta, produto em queda e previsão de faturamento deixam de ser avisos diários e viram **um resumo da
semana**, no máximo um por semana por estabelecimento, e **um aberto por vez**: o da semana nova substitui o da
anterior, e sem resumo na semana o da anterior se encerra (ele falaria de uma semana que acabou). A previsão de
faturamento é a média das 4 semanas fechadas, contando a semana sem venda (a casa que começou a vender há menos de
4 semanas divide pelas semanas desde a primeira venda). Venda cancelada não entra em nenhuma conta do motor.

**Controla estoque** o produto que já teve entrada de nota, contagem, ajuste ou importação de estoque
(`estoque_entradas` e `estoque_ajustes`), e o subproduto marcado "controla estoque". O resto (o prato montado na
hora, o produto importado do cardápio, a linha de saldo zero que a primeira venda cria) não entra em sem estoque,
estoque baixo, previsão nem venda sem estoque. Quando nenhum produto é controlado, o Jarvas mostra **um convite**
para começar a acompanhar o estoque (informativo, nunca o alerta vermelho), que se atualiza e, aceito ou
descartado, não volta.

**Um aviso por situação.** A chave de repetição é a da situação, sem o dia: `estoque:ruptura`, `estoque:baixo`,
`estoque:previsao_ruptura`, `financeiro:vencidas`, `caixa:divergencia_recorrente:<operador>`,
`caixa:divergencia:<fechamento>`, `pedidos:cancelamentos:<operador>:<semana do cancelamento mais recente>` e
`resumo:semana:<semana>`. O aviso aberto é atualizado em vez de duplicado, e volta a "novo" quando a situação ganha
um item que não estava nele. Quando a situação some, o aviso aberto se encerra sozinho (status `resolvido`). Na
virada da semana, o aviso de cancelamentos da semana nova substitui o aberto da anterior do mesmo operador, e a
cópia com o dia na chave que uma aba ainda não atualizada gravar se fecha na análise seguinte (status
`substituido`).
Executado ou descartado seguram:
- situação que dura (estoque, previsão, contas vencidas, recorrência no caixa): 7 dias, o ciclo de compra de um
  restaurante; item novo na situação fura o prazo na hora;
- fato (a diferença de um fechamento, os cancelamentos de uma semana): para sempre enquanto nada mudar; um
  cancelamento novo na mesma semana fura a espera e o aviso volta com a conta atual (descartar uma vez não cala a
  semana);
- o convite: para sempre;
- alertas imediatos por produto: 24 horas, porque são de evento, e uma venda nova no dia seguinte já é notícia;
  na baixa recusada e na venda sem estoque, só para quem a relatou.

**Os alertas imediatos por produto se encerram com a situação** (status `resolvido`, na análise do motor): o de
estoque no mínimo quando o produto sai de sem estoque e de estoque baixo, e os três (mínimo, venda sem estoque e
baixa recusada) quando o produto não controla estoque. A venda sem estoque e a baixa recusada de produto controlado
ficam até alguém agir, porque falam de uma diferença na contagem que repor não resolve. Só se encerra o alerta do
produto que está na lista carregada, e sem a lista de produtos o motor não encerra nada de estoque: o que ele não
conseguiu ler não vira "resolvido".

**Um aviso por produto e situação.** O alerta de mínimo da venda zerado se chama "Sem estoque", como o aviso do
motor e a tela de Estoque. Com o aviso do motor de sem estoque ou de estoque baixo aberto e nomeando o produto no
texto (os 10 primeiros, antes do "e mais"), o alerta de mínimo da venda do mesmo produto se fecha (status
`substituido`); com o do motor descartado há pouco, ou com o produto no "e mais", o da venda fica, porque é o único
aviso com o nome do produto.

**Mensalidade vencida.** O banco esconde produtos, saldos, vendas e lançamentos sem dar erro; com a mensalidade
vencida o motor não analisa, para não ler "nada vencido, nada faltando" e encerrar os avisos abertos.

O banco garante um aviso aberto por chave em cada estabelecimento (índice único parcial
`jarvas_insights_aberto_por_chave`), o que resolve a corrida entre dois aparelhos. A repetição lê só a chave, a
lista de ids e o texto dos avisos, nunca o detalhe de cada produto; o aviso guarda até 50 itens com nome e o total.

| Fase | Descrição | Status |
|------|-----------|--------|
| 219 | Avisos que valem a pena: estoque só do que é controlado e convite, um aviso por situação com prazo de espera, alertas imediatos de qualquer cargo, cancelamentos pela fonte de verdade, resumo da semana, contas vencidas pela data, divergência de todos os fechamentos e recorrência (migration `20270219_jarvas_avisos_que_valem.sql`) | construída, migration a aplicar |
