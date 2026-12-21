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
  de hoje; o `operator_id` fica como o usuário de acesso na hora. Eventos de antes da migration e os do
  servidor não têm login.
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
| 5 | Previsões e assistente conversacional: (a) previsão de ruptura por consumo médio 14d e previsão de faturamento semanal por média móvel, no `jarvasEngine.js` (determinísticas, declaradas como estimativa); (b) Edge Function `jarvas-assistente` (agrega vendas 30d/estoque/fechamentos/insights no servidor e consulta a API Anthropic — chave só no Supabase, acesso só admin/gerente) + aba "Perguntar ao Jarvas" no `JarvasPanel`. Requer `supabase secrets set ANTHROPIC_API_KEY=...` e `supabase functions deploy jarvas-assistente --no-verify-jwt` | ✅ 2026-07-03 |
