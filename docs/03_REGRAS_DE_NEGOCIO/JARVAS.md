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
| Ver insights/alertas | ✓ | ✓ | (operacionais) | (operacionais) | (operacionais) |
| Ver sugestões estratégicas/financeiras | ✓ | (parcial) | — | — | — |
| Configurar/ativar automações | ✓ | (parcial) | — | — | — |

## Exceções
- Em automações habilitadas (roadmap), ações sensíveis (preço, financeiro) sempre exigem confirmação humana.
- Falha do Jarvas **nunca** pode bloquear a operação — degradação graciosa (sem insight é melhor que travar).

## Auditoria
- Registrar cada insight/alerta/sugestão gerado (origem, severidade, data) e ações tomadas a partir deles.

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
| 5 | Previsões e assistente conversacional: (a) previsão de ruptura por consumo médio 14d e previsão de faturamento semanal por média móvel, no `jarvasEngine.js` (determinísticas, declaradas como estimativa); (b) Edge Function `jarvas-assistente` (agrega vendas 30d/estoque/fechamentos/insights no servidor e consulta a API Anthropic — chave só no Supabase, acesso só admin/gerente) + aba "Perguntar ao Jarvas" no `JarvasPanel`. Requer `supabase secrets set ANTHROPIC_API_KEY=...` e `supabase functions deploy jarvas-assistente --no-verify-jwt` | ✅ 2026-07-03 |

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
