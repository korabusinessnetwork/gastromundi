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
