# Débito Técnico — Backlog — GastroMundi

## Objetivo
Registrar e priorizar o débito técnico identificado no GastroMundi: código que funciona mas precisa ser melhorado, arquiteturas temporárias, testes ausentes e outras decisões de curto prazo que precisam ser revisadas.

## Contexto
Débito técnico é inevitável em produtos que evoluem rápido. O risco está em ignorá-lo indefinidamente. Este arquivo torna o débito visível e permite planejá-lo junto com as features — não como um projeto separado que nunca acontece.

## Regras Gerais
- Todo débito técnico identificado deve ser registrado aqui (não apenas "na cabeça")
- Débito técnico crítico (que afeta segurança ou estabilidade) tem prioridade automática alta
- Débito técnico deve ser planejado junto com features — reservar capacidade no sprint
- "Faremos depois" só é válido se tiver data ou milestone definida

## Validações
- Itens de débito sem contexto suficiente são marcados como "Necessita Investigação"
- Débito técnico com impacto em segurança deve ser resolvido antes de novas features da área afetada

## Permissões
- Qualquer dev pode registrar débito técnico
- Priorização é responsabilidade do tech lead em alinhamento com o product owner

## Exceções
- Débito técnico em código de prova de conceito marcado `[POC]` é esperado e não precisa ser registrado até a decisão de manter o código

## Auditoria
- Revisão do débito técnico: mensalmente ou a cada fim de ciclo
- Débito técnico resolvido deve ter data e PR/commit de referência

## Eventos
- `tech-debt.identified` — novo débito técnico registrado
- `tech-debt.resolved` — débito técnico resolvido

## Configurações Futuras
- Integrar análise estática de código (SonarQube, CodeClimate) para identificar débito automaticamente
- Criar métrica de "índice de saúde técnica" do projeto

## Casos de Uso
- Planejamento de sprint (reservar % de capacidade para débito)
- Decisões de refatoração
- Revisão de arquitetura
- Onboarding técnico (entender o estado atual do código)

## Critérios de Aceite
- [ ] Todo item tem impacto, esforço e prioridade estimados
- [ ] Items críticos têm assignee e data-alvo
- [ ] Itens resolvidos estão marcados com data e referência

---

## Categorias de Débito Técnico

| Categoria | Descrição |
|-----------|-----------|
| 🏗️ Arquitetura | Estruturas que precisam ser redesenhadas |
| 🧪 Testes | Cobertura de testes ausente ou insuficiente |
| 🔒 Segurança | Vulnerabilidades ou práticas de segurança inadequadas |
| ⚡ Performance | Gargalos de performance identificados |
| 📦 Dependências | Bibliotecas desatualizadas ou com vulnerabilidades |
| 🧹 Code Quality | Código duplicado, complexo ou mal documentado |

---

## Débito Técnico Ativo

> Auditoria de 2026-07-04 (análise completa do código em produção).

| # | Título | Categoria | Impacto | Esforço | Prioridade | Status |
|---|--------|-----------|---------|---------|-----------|--------|
| TD001 | Senhas legíveis em `config.credentials` acessíveis a qualquer usuário logado | 🔒 Segurança | Alto | Médio | 🔴 Critical | Resolvido (2026-07-04) |
| TD002 | Logs de diagnóstico com dados de sessão/token no console (`TODO: remove diag`) | 🔒 Segurança | Médio | Baixo | 🟠 High | Resolvido (2026-07-04) |
| TD003 | Bootstrap carrega TODAS as vendas sem limite (`sales` sem filtro de data) | ⚡ Performance | Alto (cresce com o tempo) | Baixo | 🟠 High | Resolvido (2026-07-04) |
| TD004 | Estoque como JSONB único em `config` (race conditions, sem histórico, limite global 10 hardcoded) | 🏗️ Arquitetura | Médio | Alto | 🟡 Medium | Resolvido (2026-07-04) |
| TD005 | Zero testes automatizados; sem script `test`/`lint` no package.json | 🧪 Testes | Alto | Alto | 🟠 High | Resolvido (2026-07-04) |
| TD006 | `supabase/schema.sql` defasado vs migrações (policies `acesso_total` já substituídas) | 🧹 Code Quality | Médio (onboarding perigoso) | Baixo | 🟡 Medium | Resolvido (2026-07-04) |
| TD007 | `dist/` commitado no repositório | 🧹 Code Quality | Baixo | Baixo | 🟢 Low | Resolvido (2026-07-04) |
| TD008 | Rate limiting de login só no cliente (contornável) | 🔒 Segurança | Baixo (Supabase Auth tem proteção própria) | Baixo | 🟢 Low | Resolvido (2026-09-10) — o contador saiu do `localStorage` e virou a tabela `public.login_tentativas` (migration `20260927_login_tentativas_servidor.sql`), com RLS ligada, sem policy nenhuma e três funções `SECURITY DEFINER`: consultar o estado e somar falha são alcançáveis pelo `anon` (login é pré-sessão), e a que ZERA o contador **não recebe chave por parâmetro** e só é concedida a `authenticated`, senão bastaria chamá-la entre as tentativas para desfazer o próprio bloqueio. `login` (`src/context/AppContext.jsx`) consulta o servidor antes do `signInWithPassword` e registra o desfecho depois; o contador local ficou como eco, para os pips da tela. Falha ABERTA de propósito quando a RPC não responde: um problema no banco não pode impedir o caixa de abrir, e o rate limit do próprio Supabase Auth segue no caminho. Limite conhecido e declarado: quem souber um nome de usuário consegue bloquear aquela conta por dois minutos |
| TD009 | `sales`/`fechamentos` como blobs JSONB — relatórios/consultas SQL limitados | 🏗️ Arquitetura | Médio | Alto | 🟡 Medium | Resolvido (2026-09-10) — etapa 3 encerrou a escrita dupla: nenhum caminho do app grava em `sales`, as tabelas relacionais viraram fonte de verdade da escrita e o cancelamento de venda fechada virou coluna em `vendas` (migration `20260920_vendas_cancelamento.sql`) em vez de apagar as linhas filhas |
| TD010 | Realtime só em `pending` — estoque/config/insights não sincronizam entre dispositivos | 🏗️ Arquitetura | Médio | Médio | 🟡 Medium | Resolvido (2026-07-04) |
| TD011 | Fluxos críticos do PDV sem testes de componente (só funções puras são testadas) | 🧪 Testes | Alto | Médio | 🟠 High | Resolvido (2026-07-05) |
| TD012 | `estoque.js` engole exceção da baixa e mostra estimativa local como se fosse sucesso — mascarou o bug de RLS (`baixar_estoque`) por semanas. Falha de baixa precisa ser visível (alerta/log), não silenciosa | 🔒 Confiabilidade | Alto (quando estoque for real) | Baixo | 🟠 High | Resolvido (2026-08-01; agregação em 2026-08-15) — `gerarAlertaBaixaFalhou` leva a falha ao painel do Jarvas (o único destes destinos que o gestor abre); `processarBaixaEstoque` devolve o saldo anterior em vez do estimado e embrulha a RPC em `try/catch`; offline não alerta; **falha sistêmica (3+ baixas recusadas na mesma operação) vira um alerta único de chave fixa em vez de um cartão por produto** |
| TD014 | Guard `deliveryHorarioSqlGuard.test.js` proibia o token `lpad(` e **exigia** `'FM000'` — obrigava a reintroduzir o bug D14 (número do pedido) para a suíte passar; a âncora ainda casava o comentário da migration, não o código | 🧪 Testes | Alto (travava o commit do conserto já aplicado em produção) | Baixo | 🟠 High | Resolvido (2026-08-01) — proíbe a forma (`lpad(x, 3, '0')` / `FM000`), regex provada nos dois lados, `blocosDaFuncao` sem comentários |
| TD015 | `key={i}` (índice) em listas React — **40 ocorrências** (recontagem de 2026-08-02; eram ~25 em 2026-07-17); item existia desde 2026-07-17 com o número TD012, duplicando o ID do item de estoque e sem linha nesta tabela | 🧹 Code Quality | Baixo | Médio | 🟢 Low | Resolvido (2026-09-10, rodada 66) — 10 trocadas por chave de domínio, 11 por `uid` de `src/lib/uidLista.js`, 19 mantidas com justificativa escrita no código |
| TD016 | `supabase/schema.sql` e o `docs/09_BACKLOG/` afirmando o que o código desmente — 28 tabelas e a camada multi-tenant inteira fora do schema, 13 itens de backlog com status errado | 🧹 Code Quality | Alto (manda refazer o que existe) | Médio | 🟠 High | Resolvido (2026-08-02) — schema em 54 tabelas com `tenant_id`, backlog conferido item a item, e `src/lib/schemaSqlGuard.test.js` quebrando a suíte na próxima divergência |
| TD017 | Âmbar de status em `#f59e0b` literal — **8 ocorrências** no Console (`PlanosDashboard.css`, `AnalyticsDashboard.css`, `AssinaturaBanner`), com comentário afirmando que "não tem token --gm-*"; o token existe desde sempre em `src/styles/tema.css:50` (`--gm-warn`) | 🧹 Code Quality | Médio (cor que o tenant white-label não consegue trocar, decisão 017) | Baixo | 🟡 Medium | Resolvido no Console (2026-08-03, rodada 56 / CONSOLE-UX 30) — as 35 cores cruas dos nove CSS do Console viraram `color-mix` sobre `--gm-*`, e os dois comentários que negavam o token foram corrigidos; o `AssinaturaBanner` e o resto do aplicativo seguem no TD018 |
| TD018 | Âmbar de status em `#f59e0b` literal **fora** do Console — mais de 30 ocorrências em `PDVView`, `CozinhaView`, `EstoqueView`, `NotasFiscaisTab`, `ImpostosAdmin`, `ImportarExportarTab`, `ConfiguracoesView`, `JarvasPanel`, `FechamentoModal`, `AssinaturaBanner`, `roles.js` e `crypto.js`, boa parte delas em `style=` inline no JSX | 🧹 Code Quality | Médio (cor que o tenant white-label não consegue trocar, decisão 017) | Médio (mexe em JSX, não só em CSS) | 🟡 Medium | Resolvido (2026-08-15) — varredura final app-wide: `PDVView/ComandaGrid` e `MesaMapView`, `CozinhaView`, `EstoqueView`, `AdminView`, `ConfiguracoesView`, `JarvasPanel`, `FechamentoModal`, `AssinaturaBanner`, `roles.js`, `ImportarExportarTab.css`, `DemoClientes.css` e `comprovante.css` passaram a usar `--gm-warn`; o comentário de `colorAlfa.js` foi corrigido. Resíduos declarados e justificados na seção abaixo |
| TD019 | `npm test` em clone novo: 9 arquivos morrendo na importação por falta de `VITE_SUPABASE_*` (106 testes que nunca rodavam) e 4 asserções dependentes do fuso da máquina (passavam em UTC-3, quebravam em UTC) | 🧪 Testes | Alto (suíte não protegia o que dizia proteger) | Baixo | 🟠 High | Resolvido (2026-08-15) — `test.env` em `vitest.config.js` fixa `TZ` e injeta credenciais falsas; nenhuma linha de produção alterada; 207 arquivos / 3612 testes verdes |
| TD020 | Venda no caixa não descontava estoque de produto sem linha em `estoque` — e `addProduct` nunca criava essa linha, então valia para **todo** produto cadastrado pelo app. A tela de Estoque mostrava saldo "0" indistinguível de produto que acabou | 🔒 Confiabilidade | Alto (inventário simplesmente não existia para o catálogo criado no app) | Baixo | 🔴 Critical | Resolvido (2026-08-15) — migration `20260919` faz a RPC criar a linha antes de descontar (+ backfill), `addProduct` cria a linha junto com o produto, o PDV parou de vetar pelo mapa local e "RPC sem linha de volta" virou falha (`estoque_sem_linha`) em produto e subproduto |
| TD021 | As funções de alerta de estoque (`gerarAlertaOversell`, `gerarAlertaEstoque`, `registrarAlertaBaixaFalhou`, `gerarAlertaBaixaSistemica` em `src/features/estoque/regras/estoque.js`) recebem `usuario` e não gravam. O alerta não diz quem estava operando quando o estoque estourou ou a baixa falhou. Achado pelo lint da fase 0.2 do plano de refatoração; o parâmetro ficou com `eslint-disable` apontando para cá, sem mudar comportamento | 🧹 Code Quality | Baixo | Baixo | 🟢 Low | Resolvido (2026-12-16, rodada 173): operador em `origem.dados.operador` e no texto dos quatro alertas |
| TD022 | Excluir uma unidade de medida procura os produtos pela **abreviação**, sem olhar o tipo. Se "un" existir como unidade de estoque e como unidade de compra, excluir a de compra também limpa a unidade de estoque dos produtos. Comportamento herdado das telas e mantido de propósito na RPC `excluir_unidade_medida` (tarefa 1.3), porque mudar é decisão de produto | 🏗️ Arquitetura | Médio | Baixo | 🟡 Medium | Resolvido no código (2026-12-16, rodada 175): migration 20270129, cada tipo limpa só o próprio campo; aplicada em produção em 2026-12-18 |
| TD023 | Os botões de editar e remover do cartão de mesa (`src/features/mesas/desktop/CardMesaAdmin.jsx`) só aparecem com o mouse em cima. Em tela de toque o primeiro toque costuma simular a passagem do mouse, mas não é garantido, e a ação fica escondida para quem não sabe que ela existe. Achado na refatoração 3, ao escrever o teste da tela | 🎨 UX | Médio | Baixo | 🟡 Medium | Resolvido (2026-12-16, rodada 170): editar e remover sempre à vista |
| TD024 | Na Cozinha do computador (`src/features/cozinha/desktop/CozinhaView.jsx`), quando "Iniciar preparo" ou "Marcar pronto" falha, o erro só vai para o console: o cozinheiro não vê nada e acha que o toque não pegou. O módulo do celular mostra a mensagem e pede para tocar de novo. Achado na refatoração 4.8 | 🎨 UX | Médio | Baixo | 🟡 Medium | Resolvido (2026-12-16, rodada 169): aviso na tela com a comanda, como no celular |
| TD025 | Duas regras de recorte de período que se dizem espelhadas e não são: `filtrarPorPeriodo` (lista de vendas dos Relatórios, `features/relatorios/regras/relatorio.js`) não limita o fim do período a "agora", e `intervaloPeriodo` (agregações, `utils/datas.js`) limita. Uma venda com horário no futuro (relógio errado) entra numa conta e fica fora da outra. Juntar muda resultado de relatório, então é decisão própria. Achado na refatoração 4.10 | 🏗️ Arquitetura | Baixo | Baixo | 🟢 Low | Resolvido (2026-12-16, rodada 174): uma regra só, até o fim do período, decisão do dono |
| TD026 | As janelas do pagamento abertas por portal (desconto e acréscimo, e a de remover item, que usa as mesmas classes `checkout-view__modal-*`) aparecem com fonte serifada: o portal põe a janela direto no `body`, fora do contêiner que define a fonte do app, e o overlay `.checkout-view__overlay` não declara `font-family` (as outras janelas declaram). O título "Desconto / Acréscimo" também é `#fff` cravado, que some num tema claro. Visto nas fotos da refatoração 5.8, que manteve a tela idêntica de propósito. A refatoração 5.20 achou o mesmo nas janelas de detalhe e de edição do cliente (`.clientes-view__overlay`), e a 5.24 na tela cheia de mensalidade atrasada (`.assinatura-bloqueada`). A 5.25 viu o mesmo na janela de excluir unidade de medida (`.unidades-medida-tab__delete-overlay`), com o título apagado | 🎨 Visual | Baixo | Baixo | 🟢 Low | Resolvido (2026-12-16, rodada 171): a fonte já vinha do `body` (revisão, T-03); o título do desconto passou a usar a cor do tema |
| TD027 | A janela fiscal de Impostos (`src/features/fiscal/desktop/impostos/ModalFiscal.jsx`) monta o formulário direto do que o banco devolve, e `observacao_fiscal` vem `null` quando não há observação: o `textarea` recebe `value={null}` e o React avisa no console. Não quebra a tela, mas é o sinal de campo controlado sem valor padrão. Visto nas fotos da refatoração 5.22 | 🧹 Code Quality | Baixo | Baixo | 🟢 Low | Resolvido (2026-12-16, rodada 172): o formulário troca nulo pelo vazio padrão; a causa também quebrava o salvar de produto já configurado |
| TD028 | A biblioteca de planilha (`xlsx`, SheetJS) vem do CDN da SheetJS e não do npm, no app (`package.json`) e no importador (`bot/importador-cardapio/package.json`), hoje na 0.20.3. Fora do npm, nenhum alerta avisa de versão nova ou de falha corrigida. Conferir a cada três meses em cdn.sheetjs.com e trocar a versão nos dois arquivos juntos (ADR-012). Próxima conferência: março de 2027. Revisão de 2026-12, I-19 | 🔒 Segurança | Baixo | Baixo | 🟢 Low | Aberto (2026-12-13) |
| TD029 | Venda cancelada com o login do caixa não cancela o lançamento dela no Financeiro: o caixa só tem permissão de inserir lançamento de venda, sem ler nem alterar (`lancamentos_insert_venda_caixa`). Desde a rodada 189 a janela "Venda cancelada" avisa, e o gerente acerta em Financeiro. A correção completa é migration: uma RPC SECURITY DEFINER que cancela os lançamentos da venda conferindo cargo e estabelecimento, ou uma regra de UPDATE do caixa só para virar cancelado em lançamento de origem venda; passa por revisão de segurança. Também fica de fora: lançamento ainda na fila offline quando a venda é cancelada sobe depois como ativo. Varredura de 2026-12-17, revisão do C1 | 🏗️ Arquitetura | Médio | Médio | 🟡 Medium | Resolvido no código (2026-12-17, rodada 201): função cancelar_lancamentos_da_venda, migration 20270202 aplicada em produção em 2026-12-18 |
| TD030 | Depois que o dono aprova o plano de um relato no Console, gerente e admin do estabelecimento ainda podem mudar `texto`, `tela` e `autor` (regra `feedbacks_resolver_gerencia`), e a sessão noturna lê o texto junto com o plano. A trava da 20270130 protege só os campos da triagem. Correção pequena: na mesma função do gatilho, recusar mudança nesses campos para usuário comum quando a triagem já existe, ou fazer a sessão noturna usar só o plano e a observação do dono. Risco residual da revisão de segurança de 2026-12-17 (confiança 5 de 10, anterior à branch) | 🔒 Segurança | Médio | Baixo | 🟡 Medium | Resolvido no código (2026-12-17, rodada 194): migration 20270131, relato travado depois da triagem; aplicada em produção em 2026-12-18 |
| TD031 | O mesmo defeito do C8 em mais dois caminhos: o PDV rápido do hub Mais no celular (`src/features/pdv/hooks/usePdvCelular.js`, função adicionar) e a página de lançar pelo Wi-Fi do caixa (`ponte/palm.html`) põem o produto com escolha no carrinho sem perguntar e pelo preço base. A rodada 195 corrigiu só a aba Pedido do garçom. Achado na revisão da rodada 195 | 🐛 Bug | Médio | Médio | 🟡 Medium | Resolvido no código (2026-12-17, rodadas 199 e 200); a página do Wi-Fi do caixa só muda com o Kora Printer 1.8.0 publicado |
| TD032 | As faixas de taxa de entrega são uma lista numa coluna só de `config_delivery`: adicionar ou remover uma faixa na aba Entrega ainda manda a lista inteira da cópia dessa aba, e a mudança feita em outro aparelho depois que a aba abriu se perde. A rodada 197 resolveu os outros campos gravando só o que mudou. Achado na revisão da rodada 197 | 🏗️ Arquitetura | Baixo | Médio | 🟢 Low | Resolvido (2026-12-17, rodada 202): relê a linha antes de gravar a faixa; resta a janela de uma ida e volta ao banco |
| TD033 | O que conta como vendável não é igual em todas as telas de venda. A aba Pedido do garçom usa `produtoVendavel` (ligado e de categoria de cardápio, sem insumo nem item de produção, rodada 192); o PDV do computador (`ProductGrid.jsx`) e o PDV rápido do celular (`usePdvCelular.js`) cortam só o produto desligado e ainda oferecem insumo e item de produção; a página do Wi-Fi do caixa (`ponte/palm.html`) mostra até o produto pausado, e a Ponte só recusa na hora de enviar. Decidir qual regra vale para todas e aplicar | 🐛 Bug | Médio | Baixo | 🟡 Medium | Resolvido (2026-12-17, rodadas 203 e 204): produtoVendavel no computador, no PDV rápido e na página do Wi-Fi do caixa (esta com o Kora Printer 1.8.0) |
| TD034 | Dois pontos da Ponte vistos na revisão da rodada 200. (1) Com a regra de preço média, a Ponte arredonda o preço de cada item e o computador só o total: três pizzas de três sabores (40, 60, 55) dão R$ 155,01 pela Ponte e R$ 155,00 no caixa (mesma raiz do C44 da varredura, fração de centavo no preço). (2) Os grupos de escolha vão no mesmo envio do catálogo, com todos os campos, contra o teto de 1 MB do corpo na Ponte: num cardápio muito grande a Ponte recusa o envio e a lista de comandas do Wi-Fi para de atualizar, sem aviso. Enviar só os campos que a página e a Ponte usam resolve o segundo | 🧹 Code Quality | Baixo | Baixo | 🟢 Low | Resolvido no código (2026-12-17, rodada 204): centavos exatos no item e catálogo leve; vale na Ponte com o Kora Printer 1.8.0 |
| TD035 | Cancelar uma venda fechada exige a senha de gerente ou admin só na tela (verificarSenhaAdmin no navegador): pelo servidor, o caixa consegue marcar a venda como cancelada direto (regra vendas_all_caixa_up com o gatilho venda_so_cancelamento), e desde a rodada 201 isso também cancela o lançamento dela no Financeiro. Conferir a autorização do gerente no servidor, numa função que cancele a venda inteira (venda, lançamentos e estoque) recebendo a autorização. Risco residual da revisão de segurança de 2026-12-17 (confiança 3 de 10, anterior ao lote) | 🔒 Segurança | Médio | Médio | 🟡 Medium | Resolvido no código (2026-12-18, rodada 205): função cancelar_venda_fechada confere a senha no banco, marca a venda e cancela os lançamentos num passo só; o gatilho recusa ao usuário comum mexer nos campos do cancelamento e criar venda já cancelada. Migration 20270203 aplicada em produção em 2026-12-18, depois do deploy do app |
| TD036 | As outras ações que pedem a senha de gerente ou admin ainda conferem a senha só na tela: cancelar comanda (`ModalCancelarComanda.jsx`), remover item e dar desconto ou acréscimo no pagamento (`useCheckout.js`, `CartPanel.jsx`), remover item pelo celular (`DetalheComandaSheet.jsx`), tirar dinheiro do caixa acima do limite (`MovimentoCaixaModal.jsx`) e mexer no estoque (`useEstoque.js`). A senha é conferida no banco (`verificar_senha_admin`, com limite de tentativas), mas a ação vem depois, numa chamada separada que o banco aceita sem a senha. Mesmo desenho do TD035: uma função por ação que receba a senha e faça a ação. A senha do Saldo do dia só libera ver o saldo e fica como trava de tela (decisão do dono, 2026-12-18). Achado ao fechar o TD035 | 🔒 Segurança | Médio | Alto | 🟡 Medium | Resolvido (2026-12-19), em quatro partes (decisão do dono, 2026-12-18). Parte 1 resolvida no código na rodada 207: cancelar comanda e cancelar item (computador, fechamento de conta e celular) pelas funções `cancelar_comanda` e `cancelar_itens_comanda`, com a senha conferida no banco e o gerente dono da senha registrado; o Saldo do dia passou a listar as comandas canceladas também para o caixa; e o cancelamento de venda fechada do TD035 passou a registrar quem autorizou. Migration 20270209, aplicada em produção em 2026-12-18. Parte 2 resolvida no código na rodada 208: sangria e suprimento pela função `registrar_movimento_caixa`, com a senha conferida no banco acima do limite (a janela pede só a senha, para todos os cargos) e o gerente dono da senha registrado; o banco recusa com o caixa fechado e grava autor e quem autorizou pelo login e pela senha (migration 20270210, aplicada em produção em 2026-12-18). Parte 3 resolvida no código na rodada 209: dar entrada e ajustar o saldo do estoque, no computador e na contagem pelo celular, só com a liberação pela senha de um gerente ou admin com a permissão Estoque, conferida no banco, por 15 minutos renovados a cada gravação, com a trilha de quem ajustou e quem liberou; o banco recusa a gravação direta do saldo (migration 20270211, aplicada em produção em 2026-12-18). Parte 4 resolvida no código na rodada 210: o desconto no pagamento registra no banco a autorização ligada ao id da venda, com quem pediu e o gerente ou admin dono da senha, e o banco recusa a venda com desconto sem essa autorização e a venda cujo total não fecha com o subtotal, a taxa e o ajuste (1 centavo de folga); o acréscimo segue livre; a venda da fila recusada fica guardada no aparelho, com aviso, até um gerente autorizar (migration 20270213, aplicada em produção em 2026-12-19). Com ela, as quatro partes estão feitas. Resíduos nos TD049 e TD050 |
| TD037 | Ao cancelar uma venda fechada, a devolução dos produtos ao estoque continua no app, depois da função do banco e fora dela: se a conexão cair no meio, a venda fica cancelada e parte do estoque não volta (a janela avisa quais produtos conferir). Levar para dentro da função exige trazer para o banco as regras de combo e de conversão de unidade, que hoje moram no app. Resíduo da rodada 205. Desde a rodada 209 é também o que falta para fechar o estoque: pela API, o caixa ainda soma no saldo pela `entrada_estoque` e baixa pela `baixar_estoque`, sem senha e sem trilha, porque são as funções da devolução do cancelamento e da venda (decisão do dono). Desde a rodada 214, as duas baixas recusam a quantidade vazia, NaN, infinita e negativa e a loja bloqueada pela mensalidade; continua aberto o zerar: pela API, a caixa sem a permissão Estoque ainda zera ou reduz qualquer saldo, de produto ou de subproduto, com uma baixa positiva de qualquer tamanho, sem trilha (o saldo para em zero). Fechar pede tirar a baixa do alcance do app (a venda gravando a baixa no banco) ou um teto pela venda | 🏗️ Arquitetura | Médio | Alto | 🟢 Low | Aberto (2026-12-18) |
| TD038 | Cancelar uma venda com combo ou com escolha devolve ao estoque só o produto principal, sem avisar. A venda gravada some da memória do caixa segundos depois: o tempo real avisa também o aparelho que gravou, e o tratador (`assinarVendas` em `CaixaProvider.jsx`) troca a cópia local, que tem a composição do combo e as escolhas, pela relida do banco, que não tem (`venda_itens` guarda só o produto de cada linha). A devolução e a lista de produtos a conferir saem só com o principal. Reduzir sem migration: no tratador do tempo real, manter os itens da cópia local quando a venda já existe com o mesmo id. Fechar de vez: guardar a composição baixada em cada item da venda (migration), ou levar a devolução para o banco (TD037). Anterior ao TD035, achado na revisão da rodada 205 | 🐛 Bug | Médio | Médio | 🟡 Medium | Resolvido no código (2026-12-18, rodada 206): cada item da venda guarda a composição do combo e das escolhas (coluna venda_itens.composicao, migration 20270206, aplicada em produção em 2026-12-18), e a venda relida volta com ela; vale para as vendas gravadas depois da migration, as antigas continuam devolvendo só o principal |
| TD039 | Cancelar uma venda do delivery pela janela de cancelar venda devolve o estoque errado, de dois jeitos. (1) Venda do delivery entregue antes da migration 20270205 (revisão do delivery) não baixou estoque, e o cancelamento devolve o produto de cada linha, que nunca saiu: o estoque sobe sem ter descido. (2) Desde a 20270205 a venda do delivery baixa o principal, os produtos do combo e as escolhas, mas `registrar_venda_delivery` não grava `venda_itens.composicao` (20270206), e o cancelamento devolve só o principal. Correção do (2): a função do delivery gravar a composição a partir da mesma lista do estoque que ela já monta. Do (1): decidir se o cancelamento de venda do delivery antiga deixa de devolver estoque. Achado na rodada 206 | 🐛 Bug | Médio | Baixo | 🟡 Medium | Resolvido no código (2026-12-19, migration 20270212, aplicada em produção em 2026-12-19): (2) a registrar_venda_delivery grava a composição de cada item a partir da mesma lista do estoque (migration 20270212), e o cancelamento devolve o que a entrega baixou; (1) sem caso, porque produção não tem nenhuma venda do delivery e desde a 20270205 toda venda do delivery baixa o estoque |
| TD040 | A trava da rodada 207 (TD036, parte 1) recusa ao usuário comum marcar item ou comanda como cancelados e reescrever um cancelamento, mas não o resto: pela API, sem senha, caixa e garçom ainda apagam a linha de um item ativo ou baixam a quantidade e o preço dele (direto em `pending` ou pela `gravar_itens_comanda`), e apagam uma comanda com item ativo (o DELETE segue aberto). O item some da conta sem aparecer como cancelado. Fechar exige que a transferência de itens e o fechamento de conta, que hoje gravam a comanda pelo app, virem funções do banco, e só então a trava recusa o resto. Resíduo da rodada 207 | 🔒 Segurança | Médio | Alto | 🟡 Medium | Aberto (2026-12-18) |
| TD041 | O item cancelado de uma comanda leva para a venda fechada o motivo e quem cancelou, mas não quem autorizou: `venda_itens` não tem a coluna, e o nome do gerente fica só no arquivo da comanda (`comandas_arquivadas`). Corrigir: coluna em `venda_itens` e a `registrar_venda_completa` gravando o `autorizadoPor` de cada item. Resíduo da rodada 207 | 🏗️ Arquitetura | Baixo | Baixo | 🟢 Low | Resolvido (2026-12-19), rodada 215: a venda fechada guarda quem autorizou cada item cancelado (venda_itens.cancelamento_autorizado_por, gravada pela registrar_venda_completa só no item cancelado), e o relatório mostra o nome. Migration 20270217, aplicada em produção em 2026-12-19. Resíduo no TD052 |
| TD042 | A janela de cancelar comanda diz que os itens vão para o relatório de cancelamentos, mas a aba Cancelamentos do Relatório lê só as vendas fechadas e as comandas abertas: a comanda inteira cancelada não aparece lá (aparece no Saldo do dia, que lê o arquivo de comandas). Corrigir a aba para ler também as comandas canceladas do arquivo, ou a frase da janela. Achado na rodada 207 | 🐛 Bug | Baixo | Baixo | 🟢 Low | Resolvido no código (2026-12-19), rodada 215: a aba Cancelamentos lê também as comandas canceladas inteiras do arquivo, com motivo, quem cancelou e quem autorizou, sem contar duas vezes (vale o arquivo, que só a cancelar_comanda grava com a senha); enquanto lê ou se falhar, os números avisam e a exportação espera |
| TD043 | O limite de tentativas da senha de gerente (5 erradas por minuto por login, `verificar_senha_admin` e `autorizador_pela_senha`) zera quando a senha certa é digitada. Quem já sabe uma senha de gerente ou admin do estabelecimento (o próprio gerente, ou um caixa que a conheça) intercala quatro chutes e um acerto e nunca chega ao bloqueio, e assim pode descobrir a senha de login de outro gerente ou do admin. Não vaza entre estabelecimentos: só valem senhas de gerência ativa do próprio estabelecimento. Corrigir nas duas funções: o acerto não apaga as falhas da janela, que só recomeça quando o minuto vence. Muda a conferência de senha de todas as telas, por isso a decisão é do dono. Anterior à rodada 207, achado na revisão de segurança dela | 🔒 Segurança | Baixo | Baixo | 🟢 Low | Resolvido no código (2026-12-18, rodada 208): o acerto não apaga mais as falhas, e a linha de tentativas é criada antes da conferência, o que fecha também a corrida da primeira rajada (chamadas ao mesmo tempo passavam do limite, desde a 20260802). Migration 20270210, aplicada em produção em 2026-12-18 |
| TD044 | O banco não confere o dinheiro na gaveta: pela API, o caixa registra uma retirada maior que o fundo mais as vendas em dinheiro e os movimentos da sessão (só a janela recusa). Fechar exige o banco somar a gaveta com a mesma conta do fechamento. Decisão do dono na rodada 208 (fica para depois) | 🔒 Segurança | Baixo | Médio | 🟢 Low | Resolvido no código (2026-12-19), rodada 213: a registrar_movimento_caixa recusa a retirada maior que o dinheiro na gaveta da sessão (GMC06), pela mesma conta da janela, contando só venda com hora até agora mais 10 minutos e no máximo o total de cada venda. Migration 20270215, aplicada em produção em 2026-12-19. A gaveta da tela do delivery e a do Painel ficam no TD053 |
| TD045 | Na rodada 208, a senha da gerência na sangria acima do limite é cobrada só na janela de Movimento de caixa: no banco, gerente e admin passam sem senha, com o próprio nome em "autorizado por", porque o pagamento de entregador (tela do delivery, outra sessão) registra a sangria pela gerência sem senha. O dono decidiu que a gerência também digita a senha. Fechar: uma função própria para o pagamento de entregador, e então a `registrar_movimento_caixa` exige a senha de todos os cargos | 🔒 Segurança | Baixo | Baixo | 🟢 Low | Aberto (2026-12-18) |
| TD046 | Abrir e fechar o caixa continuam gravando chaves de `config` direto (`caixa_aberto`, `sessao_aberta_em`, `fundo_atual`, regra `config_write_caixa_sessao`): pela API, o caixa reabre o caixa e então registra movimento, e nada trava fechamento e retirada no mesmo instante. A recusa do caixa fechado da rodada 208 protege a conferência contra a aba velha, não contra a API. Desde a rodada 211 (TD047), gravar uma data de abertura nova pela API também zera a soma das retiradas sem senha (gravar "now", data sem fuso ou apagar a chave não zera mais: cai nas últimas 24 horas). Fechar: abrir e fechar o caixa por função do banco, e a data de abertura sair da regra de escrita do caixa | 🏗️ Arquitetura | Baixo | Médio | 🟢 Low | Resolvido no código (2026-12-19), rodada 213: abrir e fechar o caixa pelas funções abrir_caixa e fechar_caixa (hora do servidor, uma transação, a mesma trava por estabelecimento da retirada), o fechamento só nasce pela função e a caixa não grava mais caixa_aberto, sessao_aberta_em e fundo_atual direto. Migration 20270215, aplicada em produção em 2026-12-19. A gerência ainda grava essas chaves pela regra dela (resíduo) |
| TD047 | O limite da sangria vale por retirada, não pela soma da sessão: o caixa faz quantas retiradas de até o limite quiser, sem senha, pela janela ou pela API. É a regra do `CAIXA.md` ("sangria acima do limite", por operação), e o rastro fica (autor pelo login, motivo obrigatório). Fechar, se o dono quiser: somar no banco as retiradas sem autorização desde o início da sessão e pedir a senha quando a soma passar do limite. Achado na revisão de segurança da rodada 208 | 🔒 Segurança | Baixo | Baixo | 🟢 Low | Resolvido (2026-12-19), rodada 211, decisão do dono: o limite vale pela soma das retiradas sem senha desde a abertura do caixa, conferida no banco pela `registrar_movimento_caixa` (uma retirada por vez no estabelecimento); a retirada autorizada pela senha e a da gerência sem senha (pagamento de entregador, gravada sempre com o próprio nome) não gastam o limite; a janela mostra quanto já saiu sem senha. Migration 20270214, aplicada em produção em 2026-12-19. Reabrir pela API e zerar a soma fica no TD046 |
| TD048 | Caminhos do estoque que a rodada 209 deixou abertos ou sem tela. (1) O saldo de subproduto (`estoque_subprodutos`) ainda é gravado direto pelo caixa, sem senha, pelas regras de 20260748; fechar com o mesmo desenho do saldo de produto. (2) A Edge Function `importar-dados` (importação pela plataforma) grava o saldo sem trilha. (3) A trilha `estoque_ajustes` fica no banco, legível pela gerência, mas o app não a mostra; candidato: o histórico de ajustes na tela de Estoque. (4) Teto e casas decimais só na `ajustar_estoque`: `entrada_estoque`, `importar_estoque` e o mínimo direto não têm teto, e o app lê o saldo sem conferir se é finito ao recarregar. (5) Gerente e admin ainda apagam a linha de estoque zerada sem trilha (não muda saldo). A soma e a baixa pela `entrada_estoque` e pela `baixar_estoque` ficam no TD037. Resíduos da rodada 209 | 🔒 Segurança | Baixo | Médio | 🟢 Low | Item 1 resolvido no código (2026-12-19, rodada 214): o saldo de subproduto só muda pela ajustar_estoque_subproduto, com a mesma liberação por senha da tela de Estoque e a trilha em estoque_ajustes (coluna subproduto_id); um gatilho recusa a gravação direta. Migration 20270216, aplicada em produção em 2026-12-19. Itens 2 a 5 abertos; no item 4, as duas baixas também não limitam as casas decimais |
| TD049 | O preço de cada item e o subtotal da venda continuam vindo do aparelho. Pela API, quem baixa o preço de um item, ou declara um subtotal menor, dá desconto sem a senha do gerente: a trava da rodada 210 confere que o total fecha com o subtotal declarado, não com o cardápio. Fechar exige o preço calculado no servidor, com combos, escolhas com regra de média e conversões de unidade, e depende também do TD040 (a comanda aberta continua editável por qualquer logado). Junto com ele, limitar o desconto em percentual à conta que o gerente viu ao digitar a senha (a coluna `base` de `autorizacoes_desconto`, gravada e ainda não conferida): pela API, a autorização que ficou sem venda (checkout abandonado, desconto removido) pode ser usada numa outra venda com aquele id e conta maior. Hoje o efeito não passa do subtotal informado pelo aparelho, que dá o mesmo prejuízo sem senha. Resíduos da rodada 210 | 🔒 Segurança | Médio | Alto | 🟡 Medium | Aberto (2026-12-19) |
| TD050 | A venda fechada sem internet é descartada da fila, com o dinheiro já recebido, quando o reenvio é recusado por motivo que não é o desconto nem a conta: com o estabelecimento bloqueado pela mensalidade, ou com um garçom logado no aparelho na hora do reenvio (o banco recusa as duas por permissão). Só fica o registro da falha. Fechar: guardar com aviso também essas recusas, como a rodada 210 faz com o desconto, ou não reenviar a fila com um login que não grava venda. Achado na revisão da rodada 210 (já existia antes dela) | 🐛 Bug | Médio | Médio | 🟡 Medium | Resolvido no código (2026-12-19), rodada 212, decisão do dono, sem migration: com a mensalidade bloqueada, a fila para e guarda tudo e sobe sozinha quando a mensalidade é paga (o reenvio pergunta ao banco antes); com um cargo que não grava venda logado, a venda e o que depende dela esperam um caixa, gerente ou admin entrar, e as comandas sobem; qualquer outra recusa da venda paga a guarda no aviso das vendas guardadas, com "Tentar de novo" e o suporte avisado uma vez por motivo; sair no meio da passada para sem descartar; op corrompida não trava a fila; a fila só sai com o login do estabelecimento da sessão. Resíduo no TD051 |
| TD051 | O banco não confere o estabelecimento das gravações que o app manda: `vendas`, `venda_itens`, `venda_pagamentos` e `lancamentos` nascem com `tenant_id` de `tenant_atual_id()`, do login, e a `registrar_venda_completa` e o lançamento não recebem o estabelecimento da operação. O login fica guardado um só para todas as abas da mesma origem; se outra aba entra com outro estabelecimento, o que esta aba grava vai para o outro. A fila da rodada 212 confere o login antes de cada operação, mas sobra a janela entre a conferência e a leitura do token pelo supabase-js. Fechar: o app mandar o estabelecimento da operação (o `__tenant` da fila, o da sessão nas gravações ao vivo) e o banco recusar quando ele difere de `tenant_atual_id()`; levantar também as gravações ao vivo fora da fila. Achado na revisão da rodada 212 | 🔒 Segurança | Médio | Médio | 🟡 Medium | Aberto (2026-12-19) |
| TD052 | A `registrar_venda_completa` confia no que o aparelho manda além do que precisa: a data da venda (`at`), pagamentos que somam mais que o total e, desde a rodada 215, o nome de quem autorizou cada item cancelado. Pela API, a caixa grava uma venda com data no futuro e dinheiro acima do total (a rodada 213 passou a ignorar isso na conta da gaveta), ou um item cancelado com um nome de gerente inventado. Fechar: o fechamento de conta pelo banco, recebendo o id da comanda e copiando os cancelamentos já autorizados do `pending` na mesma transação, com a data do servidor e a soma dos pagamentos conferida contra o total. Achado nas revisões das rodadas 213 e 215 | 🔒 Segurança | Médio | Alto | 🟡 Medium | Aberto (2026-12-19) |
| TD053 | A gaveta mostrada na tela do delivery (`DeliveryView.jsx`, no pagamento de entregador) e no Painel (`useDashboard.js`) ainda soma as vendas em dinheiro sem os dois limites da rodada 213 (venda com hora no futuro e dinheiro acima do total da venda). Com uma venda maliciosa gravada pela API, essas telas mostram mais dinheiro do que o banco aceita, e o banco recusa o pagamento com a frase e o valor dele. Fechar: as duas telas usarem a `dinheiroDasVendasDaSessao` do caixa. Fica para a sessão do delivery (decisão do dono de não mexer no delivery nesta sessão). Resíduo da rodada 213 | 🎨 UX | Baixo | Baixo | 🟢 Low | Aberto (2026-12-19) |
| TD054 | **Um estabelecimento faz as gravações de outro falharem, plantando números (id) à frente da sequência.** `operator_logs`, `products` e `users` têm chave numérica de uma sequência que todos os estabelecimentos dividem (`bigserial` em produção), e o banco aceita o `id` que o navegador manda (`authenticated` tem INSERT na coluna `id`). Provado no banco dos cenários na rodada 220: um login da loja B grava ids logo à frente da contagem, sem recusa, e a gravação seguinte da loja A falha com 23505, nas três tabelas. A rodada 220 fechou o mesmo defeito em `jarvas_eventos`; a revisão de segurança da 218 tinha visto o caso de produtos e não confirmado. Fechar: tirar do `authenticated` a escolha do id (GRANT INSERT só com as colunas sem id, ou o id preenchido pelo banco num gatilho, no molde da 20270220), com cenário provando nas três; também conferir `fechamentos`. Resíduo 9 de specs/jarvas-trilha-de-eventos.md | 🔒 Segurança | Alto | Médio | 🔴 High | Aberto (2026-12-21), prioridade alta |
| TD055 | Resíduos da importação de cardápio pelo Jarvas (rodada 218), registrados na spec specs/jarvas-cadastra-cardapio.md: (1) a recusa de vez depois de uma leitura paga recomeça do zero e pode custar mais uma pergunta do Jarvas; fechar com "Comparar de novo com o que já li"; (2) o produto que um Desfazer desligou, religado e desligado de novo pela tela de Produtos, ainda volta calado numa importação; (3) a opção de tamanho que aponta para um produto apagado no meio da conversa recebe a frase do grupo de tamanhos; (4) a mensalidade bloqueada no meio da conversa vira recusa de vez | 🐛 Bug | Baixo | Baixo | 🟢 Low | Aberto (2026-12-20) |
| TD056 | O CPF inteiro do cliente ainda chega sem deixar o registro de quem viu: na etapa "CPF na nota" do PDV (`ModalCpfNota.jsx`, mostra o CPF do cliente vinculado) e pela API (`listarClientes` traz o documento a quem passa em `pode_ver_clientes`, porque a lista e o CPF na nota dependem dele). Fechar com uma coluna mascarada no banco ou uma função que devolve o documento só para a gerência e registra a leitura. Resíduo 10 de specs/jarvas-trilha-de-eventos.md | 🔒 Segurança | Médio | Médio | 🟡 Medium | Aberto (2026-12-21) |
| TD057 | O usuário de acesso continua trocável e reaproveitável pela tela de Usuários: a trilha guarda o login de verdade desde a rodada 220, mas o alerta "N cancelamentos em 7 dias por X" do motor (rodada 219) agrupa por `operator_id`, então a admin que assume o usuário do gerente põe os cancelamentos dela na conta dele. Fechar: o motor agrupar por `operator_auth_id` quando houver e mostrar o nome de hoje; travar a troca do usuário de acesso ou registrar quem trocou. Resíduo 11 de specs/jarvas-trilha-de-eventos.md | 🔒 Segurança | Baixo | Baixo | 🟢 Low | Aberto (2026-12-21) |
| TD058 | Resíduos dos avisos do Jarvas (rodada 219), registrados em specs/jarvas-avisos-que-valem.md: lista de produtos parcial (o teto do PostgREST) não é percebida pelo motor; vendas e fechamentos que falham na carga chegam vazios e fecham previsão e recorrência de diferença de caixa (pede CoordenacaoDaCarga dizer ao motor o que falhou); produto apagado com trilha continua "controlado"; a venda sem estoque e o mínimo não têm limite por hora; índice estoque_ajustes (tenant_id, produto_id) para a pergunta "controla estoque"; o garçom na baixa recusada (decisão do dono, seção X das pendências) | 🐛 Bug | Baixo | Médio | 🟢 Low | Aberto (2026-12-21) |
| TD059 | A RLS de vendas, venda_itens e venda_pagamentos chama as funções de acesso uma vez por linha lida. Medido num banco local com um ano de vendas sintéticas (300 por dia, rodada 222, `scripts/medir-tempo-do-retrato.sh`): retrato do Jarvas 4,9 s, relatório do mês 2,0 s, de 90 dias 7,4 s e de um ano 33 s, acima do tempo máximo do banco para quem está logado (15 s), então o Relatório de um ano daria erro na tela. Com as funções dentro de um subselect (testado numa transação desfeita), o mês cai para 66 ms, o ano para 1,1 s e o retrato para 372 ms. Hoje a produção tem poucas vendas e nada disso aparece. Mexe em RLS, então pede rodada própria com revisão de segurança (specs/jarvas-portas-do-plano.md, seções 7 e 12) | ⚡ Performance | Alto | Médio | 🟡 Medium | Aberto (2026-12-22) |
| TD060 | **O administrador rebaixado ou desligado ainda muda ajustes da `config` por até uma hora**, enquanto o login antigo vale: a regra `config_write_gerente_admin` olha só o cargo do token. O caso que importa é `limite_sangria`, que decide quem retira dinheiro sem a senha do gerente, e o valor fica gravado. A 20270304 (rodada 230) fechou `users` e `role_permissions`; a mesma trava não serve aqui, porque o gerente também grava. Corrigir: função que confirma gerente ou administrador ativo no cadastro, numa regra RESTRICTIVE em `config`, com cenário de banco. Conferir junto `tenants`, `tenant_addons` e `assinaturas`, que pelas funções do Console olham só o cargo `plataforma` do token. Detalhe em specs/pix-no-valor-certo.md, seção 12 | 🔒 Security | Médio | Baixo | 🟠 High | Aberto (2026-12-22) |
| TD061 | **Outras listas inteiras da `config` têm o defeito que a rodada 236 fechou nas fichas técnicas**: leitura vazia sem erro (login vencido) aceita como verdade, e salvar grava por cima. A mais grave é `config_impressao` (estações, destino de cada produto e layout da comanda); as outras são `categorias_extra`, `metodos_custom`, `meios_pagamento` e `metodos_tef`. Corrigir pelo caminho de `mudarCadastro` e `leituraConferida.js` (`src/features/admin/dados`), de preferência junto com uma função no banco que grave um item por vez, que também fecha a janela curta entre dois aparelhos. Levantamento em specs/leitura-vazia-nao-apaga-cadastros.md, seção 8 | 🐛 Bug | Alto | Médio | 🟠 High | Aberto (2026-12-22) |
| TD062 | `salvarGrupos` (`src/features/cardapio/dados/gruposEscolha.js`) apaga e cria de novo os grupos e as opções a cada salvar do produto, trocando os ids. O Pedir de novo passou a achar pelo nome (rodada 232), mas a sacola aberta do cliente mostra a escolha como fora do cardápio até a pessoa tirar e pôr de novo. Corrigir: atualizar no lugar, preservando os ids | 🐛 Bug | Médio | Médio | 🟡 Medium | Aberto (2026-12-22) |
| TD063 | Duas funções de apagar estabelecimento falharam no banco de teste montado das migrations: `apagar_dados_estabelecimento` (`column "email" does not exist`, em `login_tentativas`, que hoje usa `chave`) e `remover_tenant_provisionado` logo depois de provisionar (chave estrangeira de `grupos_categoria`). Visto na revisão de segurança da rodada 230, não conferido em produção. O PR 316 redefine a primeira: conferir lá antes de mexer | 🐛 Bug | Médio | Baixo | 🟡 Medium | Aberto (2026-12-22) |
| TD064 | Resíduos pequenos das rodadas 230 a 236, cada um na seção Resíduos do spec dela: adicional do delivery não acompanha o Acabou e o item da comanda do delivery não guarda as escolhas (specs/acabou-na-cozinha.md); preparo da casa sem cascata, frete e impostos fora do custo e fator errado que só se corrige na próxima nota (specs/preco-do-ingrediente-em-dia.md); guia dos Primeiros passos fora do Palm (specs/primeiros-passos.md); corrida de dois administradores que se rebaixam (specs/pix-no-valor-certo.md); cartão Impostos sempre com 0 registros (specs/leitura-vazia-nao-apaga-cadastros.md) | 🐛 Bug | Baixo | Médio | 🟢 Low | Aberto (2026-12-22) |
| TD065 | O que sobra da troca de login (rodada 235), listado com a correção na seção 9 de specs/troca-de-login-sem-dado-do-anterior.md. Todos pedem a mesma coincidência, sair enquanto o banco ainda responde e outra pessoa entrar no mesmo aparelho: o papel da cozinha do pedido do computador pode não sair, sem aviso; evento e atividade de algumas telas ainda vão com o login de quem entrou (valor, número da comanda e nome de quem lançou, no registro do outro); as opções do produto e a devolução ao estoque podem parar pela metade | 🐛 Bug | Médio | Médio | 🟡 Medium | Aberto (2026-12-22) |

### [TD018] Âmbar `#f59e0b` literal fora do Console

**Categoria:** Code Quality · **Impacto:** Médio · **Esforço:** Médio · **Prioridade:** 🟡 Medium · **Status:** Resolvido (2026-08-15)

**Descrição:** o token `--gm-warn` existe em `src/styles/tema.css:50` e está na lista de tokens que o tenant pode sobrescrever (`src/lib/tema.js:66`), mas mais de 30 lugares do aplicativo cravavam o hex `#f59e0b` (ou `rgba(245, 158, 11, …)`) direto no JSX e no CSS. Efeito prático: o estabelecimento white-label trocava a paleta inteira e a cor de atenção continuava a mesma (decisão 017). Dois comentários no código ainda afirmavam que a cor era "semântica fixa, não de marca", contradizendo o `DeliveryView.jsx`, que dizia o contrário.

**Regra adotada (para as próximas telas):** `#f59e0b` vira `--gm-warn` quando (a) significa **atenção/alerta** — banner de atraso, estoque baixo, comanda esquecida, status pendente —, ou (b) era o **único hex cru numa paleta que já estava tokenizada**. Paletas categóricas inteiramente literais ficam como estão: tokenizar 1 de 5 amostras quebra a coerência do conjunto, e mapear "gerente" ou "COFINS" num token de *aviso* é errado semanticamente.

**Solução aplicada:** `varColor(C.warn)` para cor sólida e `alfa(C.warn, "NN")` para blend (`alfa` monta o `color-mix` por cima do `var()`, então o blend segue o tema do tenant do mesmo jeito) em `PDVView/ComandaGrid.jsx`, `PDVView/MesaMapView.jsx`, `CozinhaView.jsx`, `EstoqueView.jsx`, `AdminView.jsx`, `ConfiguracoesView.jsx`, `JarvasPanel.jsx`, `FechamentoModal.jsx`, `AssinaturaBanner.jsx` e `constants/roles.js`; `var(--gm-warn)` / `color-mix` nos CSS `ImportarExportarTab.css`, `DemoClientes.css` e `comprovante.css` (este com fallback `var(--gm-warn, #f59e0b)`, no mesmo formato que o arquivo já usava para `--gm-accent`, porque a folha vai para a janela de impressão). Os comentários de `ConfiguracoesView.css` e `ComandaGrid.jsx` que negavam o token foram reescritos, e o de `colorAlfa.js` passou a descrever os dois casos de fallback reais.

**Resíduos declarados (não são esquecimento):**

- `AdminView.jsx` `COR_TIPO` (tipos de imposto) e `PDVView/index.jsx` `METODOS_COLOR` (métodos de pagamento): paletas categóricas 100% literais — regra (b) não se aplica.
- `src/utils/crypto.js` rampa de força de senha: escala contínua fraco→forte, não um estado de aviso.

**Resíduos resolvidos na refatoração (ADR-015):** as duas paletas eram JSX, e a rodada 5.31 (`3a1726ec`) zerou a cor hexadecimal no JSX, com um teste que segura a meta e os tokens novos `--gm-orange` e `--gm-violet`; a rampa de força da senha passou aos tokens do tema na 5.34 (`476274b7`).
- `MesaMapView.jsx` status `aberta` (`#eab308`): precisa ser distinguível de `reservada` (`--gm-warn`) lado a lado no mapa, e o design system ainda não tem um segundo tom de atenção. Fechar isso é decisão de design system, não de varredura.

### [TD020] Baixa no caixa que não virava baixa no estoque

**Categoria:** Confiabilidade · **Impacto:** Alto · **Esforço:** Baixo · **Prioridade:** 🔴 Critical · **Status:** Resolvido (2026-08-15)

**Descrição:** não existe coluna `controla_estoque` em `products` — o que define se um produto é controlado é a **existência da linha dele em `estoque`**. E `addProduct` nunca criou essa linha. Somado a isso, o PDV tinha `if (!(prodId in estoque)) continue;` ("produto sem entrada no mapa = sem controle de estoque") e a RPC `baixar_estoque` é um `UPDATE ... WHERE produto_id = ...` que, sem linha, afeta zero linhas **sem erro nenhum**. Resultado: todo produto cadastrado pelo app era vendido sem descontar nada, para sempre — enquanto a `EstoqueView` o listava com saldo "0", igual a um produto controlado que acabou. Não havia como distinguir na tela o que acabou do que nunca foi contado.

Dois agravantes independentes: a guarda dava ao **mapa em memória do aparelho** poder de veto sobre a baixa (carga de estoque que falha no bootstrap = venda inteira sem desconto, em silêncio), e `processarBaixaEstoque` tratava "RPC OK, zero linhas" como sucesso, devolvendo `anterior - qty` — o mesmo saldo inventado que originou o TD012, um andar abaixo de onde ele foi corrigido.

**Solução aplicada:** quatro mudanças que só funcionam juntas — migration `20260919_baixa_estoque_cria_linha.sql` (a RPC cria a linha com `tenant_atual_id()` antes de descontar, INSERT deliberadamente **antes** da checagem de idempotência para que o reenvio da fila offline também receba a linha de volta, mais backfill dos produtos existentes); `addProduct` criando a linha junto com o produto (a tela fica honesta antes da primeira venda, não a partir dela); remoção do veto do cliente no `useFinalizarPagamento`; e `estoque_sem_linha` como erro explícito em `processarBaixaEstoque` e em `baixarEstoqueSubproduto` (que ignorava o `data` da RPC por completo), caindo no alerta do Jarvas que o TD012 já criou. Tirar o veto sem essa última trocaria um pulo silencioso por uma mentira silenciosa. Spec em `specs/baixa-no-caixa-sempre-vira-baixa-no-estoque.md`.

**`estoque_subprodutos` fica de fora de propósito:** lá a linha nasce com o cadastro do subproduto, que tem `controla_estoque` de verdade. Linha faltando ali é inconsistência de dados — o app passa a acusar, não a criar por conta própria.

**Resíduo declarado (decisão de produto, não de código):** produto que ninguém quer controlar (couvert, taxa de serviço) passa a ter linha e a gerar alerta de venda sem estoque a cada venda, e hoje não há como desligar o controle por produto — a saída é dar entrada do saldo. Um `controla_estoque` em `products` (com a baixa pulando quem estiver desmarcado) resolve, e é o próximo passo natural se o barulho incomodar. Continua pendente, do TD012, avisar o **operador** na tela do PDV quando a baixa não é aplicada.

### [TD019] Suíte de testes refém do relógio e do `.env.local` da máquina

**Categoria:** Testes · **Impacto:** Alto · **Esforço:** Baixo · **Prioridade:** 🟠 High · **Status:** Resolvido (2026-08-15)

**Descrição:** em clone novo, `npm test` dava `13 arquivos falhando | 4 testes falhando`, e nenhuma das falhas era bug de produção:

1. **9 arquivos morriam na importação** com `VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY ausentes` (`src/lib/supabase.js:13`). Qualquer teste que alcançasse `utils/hooks.js` puxava o client real e explodia antes do primeiro `it()` — mesmo com o Supabase dublado no teste. Sem `.env.local` (que não é versionado), essas 9 suítes simplesmente não rodavam: 106 testes invisíveis.
2. **4 asserções dependiam do fuso da máquina** (`assinatura.test.js:276` e `:324`, `console.test.js:970`, `AnalyticsDashboard.test.jsx:201`). O código de produção está certo: vencimento de assinatura, "Hoje"/"Ontem" e "dias sem vender" leem o **calendário local de quem opera** — é isso que o restaurante espera. Mas os testes foram escritos com datas fixas assumindo UTC-3, então passavam no notebook e quebravam na CI em UTC.

**Solução aplicada:** bloco `test.env` em `vitest.config.js` — `TZ: "America/Sao_Paulo"` fixa o fuso da suíte (determinística em qualquer máquina, sem tocar na lógica de produção) e credenciais falsas de Supabase (`http://supabase.teste.invalid`) satisfazem a checagem de importação. Nenhuma requisição real sai daí: o client nunca chega a ser usado, sempre é dublado. Resultado: **207 arquivos, 3612 testes, todos verdes**.

**Limite declarado:** o fuso fixo esconde bugs reais de fuso. Se um dia o produto atender tenant fora de `America/Sao_Paulo`, o certo é o teste construir as datas a partir do fuso do tenant em vez de o config fixar um.

### [TD016] Veracidade do `schema.sql` e do backlog

**Categoria:** Code Quality · **Impacto:** Alto · **Esforço:** Médio · **Prioridade:** 🟠 High · **Status:** Resolvido (2026-08-02)

**Descrição:** o `CLAUDE.md` declara `supabase/schema.sql` + `supabase/migrations/` como "schema do banco em produção", mas o `schema.sql` parou em 2026-07-04: descrevia 26 tabelas quando as migrations já criavam 54, e não tinha **uma ocorrência** de `tenant_id`, `tenants` ou `tenant_atual_id()` — a camada que a decisão 002 e o S1-1 tornaram o centro do produto. No mesmo movimento, o backlog acumulou 13 status errados (F007–F013 e F016 marcados como não iniciados, todos em produção).

**Solução aplicada:** `schema.sql` reconstruído a partir das migrations (54 blocos `CREATE TABLE`, mapa de RLS por papel e por tenant, e a lista das migrations descritas que ainda não rodaram no banco); backlog conferido item a item contra o código, cada correção citando arquivo ou migration; e `src/lib/schemaSqlGuard.test.js` como vigia — falha quando uma tabela nova, um `tenant_id` novo ou um `DROP TABLE` não chega ao schema.

**Limite declarado:** o guard compara **texto** de migration com **texto** de schema. Não existe Postgres no CI, então ele não sabe o que o banco tem de fato — migration não aplicada em produção deixa os dois arquivos concordando e o teste verde. Regenerar de verdade exige `supabase db dump` (Docker + senha do banco), que é ação do dono.

**Pendência que ele expôs (não é dívida de código):** F021 (PDV offline-first) exigia ADR antes de codar e foi implementado sem — a fila offline, o replay da cascata e o PWA já rodam. Falta a decisão registrada, não o código.

### [TD001] Senhas legíveis em `config.credentials`

**Categoria:** Segurança · **Impacto:** Alto · **Esforço:** Médio · **Prioridade:** 🔴 Critical · **Status:** Resolvido (2026-07-04)

**Descrição:** `AppContext.saveCredential` grava senhas em texto puro na key `credentials` da tabela `config` ("para recuperação administrativa"). A policy `config_select_auth` (migração 20240107) permite que **qualquer usuário autenticado** (inclusive garçom) leia a tabela `config` inteira via REST — incluindo todas as senhas. O bootstrap ainda baixa `credentials` para todos os clientes.

**Solução proposta:** eliminar o armazenamento de senha legível (usar reset de senha via Edge Function `manage-user`, que já existe). Se a recuperação administrativa for indispensável, mover para tabela própria com RLS `admin`-only — nunca na `config` de leitura geral. Remover `credentials` do bootstrap.

**Resolução:** removidos `credentials`/`saveCredential` de `AppContext.jsx` (state, bootstrap, action e context value), das duas chamadas em `ConfiguracoesView.jsx` (criação e edição de usuário — o reset de senha já é coberto por `criarAuthUsuario`/`atualizarSenhaAuth`) e da coluna "Senha" em `RelatorioView.jsx` (thead, células, state `senhasVisiveis` e export em PDF). Migração `supabase/migrations/20260704_remove_credentials.sql` apaga as senhas já gravadas em produção (`DELETE FROM config WHERE key = 'credentials'`).

### [TD002] Logs de diagnóstico sensíveis

**Status:** Resolvido (2026-07-04)

**Descrição:** `src/lib/supabase.js`, `AppContext.addSale` e `PDVView.handleConfirmPayment` logam presença/expiração de token e metadados de sessão no console (marcados `TODO: remove diag`). Viola a regra do CLAUDE.md.

**Solução proposta:** remover os blocos de diag (ou condicionar a `import.meta.env.DEV`).

**Resolução:** removidos os blocos `[supabase:init]`, `[addSale:pre-request]`, `[addSale:error-detail]`, `[handleConfirmPayment:pre-request]` e `[handleConfirmPayment:error-detail]` (e os `getSession` usados só para diagnóstico). Os `console.error` de erro simples que já existiam foram mantidos.

### [TD003] Bootstrap sem limite em `sales`

**Status:** Resolvido (2026-07-04)

**Descrição:** `supabase.from("sales").select("id,data,at")` sem filtro — baixa o histórico completo a cada login. Com meses de operação, o boot fica lento e caro.

**Solução proposta:** filtrar por janela (ex.: 90 dias) no bootstrap; relatórios de período maior consultam sob demanda.

**Resolução:** query de bootstrap agora filtra `.gte("at", <90 dias atrás>)`, com comentário explicando que relatórios de período maior devem consultar sob demanda.

### [TD004] Estoque como JSONB único em `config`

**Categoria:** Arquitetura · **Impacto:** Médio · **Esforço:** Alto · **Prioridade:** 🟡 Medium · **Status:** Resolvido (2026-07-04)

**Descrição:** o saldo de estoque vivia inteiro em `config.key='estoque'` como um objeto `{ [produtoId]: quantidade }`, atualizado via read-modify-write do objeto completo — sujeito a race condition entre dispositivos. Não havia mínimo por produto: UI e Jarvas usavam um limite "baixo" global hardcoded (10 unidades).

**Solução proposta:** tabela própria `estoque` (uma linha por produto, com mínimo próprio) e decremento atômico via RPC para a baixa por venda.

**Resolução:** criada `supabase/migrations/20260705_estoque_tabela.sql` — tabela `public.estoque` (`produto_id`, `quantidade`, `minimo`, `updated_at`) com RLS (leitura para authenticated; insert/update para caixa/gerente/admin; delete para gerente/admin) e RPC `baixar_estoque` (decremento atômico, `SECURITY DEFINER`, mesmo padrão de `limpar_reserva_mesa`). Backfill migra os dados do JSONB antigo e remove a key `estoque` de `config`. `AppContext.jsx` passou a ler/escrever na nova tabela (bootstrap, `updateEstoque`, `bulkSetEstoque`, novo `estoqueMinimos` e `setMinimoEstoque`, novo canal Realtime), mantendo o mesmo shape `{ [produtoId]: quantidade }` no state `estoque` para não quebrar os consumidores existentes. `PDVView` passou a descontar estoque na baixa de venda via nova função `baixarEstoque` (RPC atômica) em vez do loop `updateEstoque(prodId, atual - qty)`. `EstoqueView.jsx` e `jarvasEngine.js` trocaram o limite global de 10 pelo mínimo por produto (`estoqueMinimos`, fallback 10 quando não cadastrado), com edição do mínimo inline na tabela de estoque.

**Nota:** `supabase/schema.sql` declara `products.id` como `uuid`, mas a produção real usa `bigint` (já registrado em TD006) — a nova tabela `estoque.produto_id` usa `bigint` para bater com o banco real.

### [TD005] Zero testes automatizados

**Categoria:** Testes · **Impacto:** Alto · **Esforço:** Alto · **Prioridade:** 🟠 High · **Status:** Resolvido (2026-07-04)

**Descrição:** o projeto não tinha nenhum teste automatizado nem script `test`/`lint` no `package.json` — toda regressão em lógica pura (cálculo de pagamento, conversão de unidades, força de senha, regras do Jarvas) só era pega manualmente.

**Solução proposta:** criar a base de testes com Vitest, cobrindo primeiro as funções puras que carregam dinheiro e regra de negócio.

**Resolução:** instalado `vitest` (dev dependency) com `vitest.config.js` na raiz (`environment: "node"`, alias `@` igual ao do `vite.config.js`, `include: ["src/**/*.test.js"]`). Scripts `npm test` (`vitest run`) e `npm run test:watch` (`vitest`) adicionados ao `package.json`. Suítes criadas ao lado de cada arquivo testado:
- `src/utils/pagamentos.test.js` — `normalizarPagamentos`, `totalPorMetodo`, `totalTroco` (split de pagamento, precisão de centavos, método desconhecido, venda sem pagamentos).
- `src/utils/conversaoUnidades.test.js` — conversões de compra/consumo/estoque ida e volta, fator 1 e fracionário, unidade desconhecida, `fmtQtd`.
- `src/utils/crypto.test.js` — `passwordStrength` (todos os níveis) e `sanitizeInput` (remoção de caracteres perigosos, trim, limite de tamanho padrão e customizado).
- `src/lib/jarvasEngine.test.js` — motor de regras do Jarvas, com `@/lib/jarvas` e `@/lib/supabase` mockados via `vi.mock`. As funções de regra (`regraEstoque`, `regraDivergenciaCaixa`, `regraTendenciaVendas`, `regraPrevisaoRuptura`, `regraPrevisaoFaturamento`) foram exportadas de `jarvasEngine.js` (sem alterar lógica) para serem testáveis isoladamente. Cobre: alerta de ruptura vs sugestão de estoque baixo (mínimo por produto) vs nenhum insight; dedupe via `jaExiste`; divergência de caixa nas três faixas de severidade; tendência de vendas (alta/queda/volume insuficiente/itens cancelados ignorados); previsão de ruptura (risco/estoque folgado/sem vendas); previsão de faturamento (média correta ignorando a semana corrente parcial, histórico insuficiente).

**Resultado:** `npm test` — 55 testes, 4 arquivos, todos verdes (~3s). `npm run build` sem erros.

### [TD006] `supabase/schema.sql` defasado vs migrações

**Categoria:** Code Quality · **Impacto:** Médio (onboarding perigoso) · **Esforço:** Baixo · **Prioridade:** 🟡 Medium · **Status:** Resolvido (2026-07-04)

**Descrição:** `schema.sql` era escrito/editado à mão e ficou defasado: declarava `products.id` como `uuid` quando a produção usa `bigint` (quase causou um bug na migração do estoque, TD004), mantinha as policies antigas `"acesso_total"` (substituídas por policies por role na migração 20240107) e não continha tabelas criadas depois (`mesas`, `jarvas_eventos`, `jarvas_insights`, `estoque`, `operator_logs`, notas fiscais etc.).

**Solução proposta:** parar de editar `schema.sql` à mão; gerar/regenerar via `supabase db dump --schema public`, que reflete o banco real.

**Resolução (2026-07-04):** como o `supabase db dump` está bloqueado por falta de Docker, o schema foi extraído do banco de produção via SQL Editor (`information_schema.columns`, `pg_constraint`, `pg_policies`, `pg_proc`) e o `schema.sql` foi reconstruído fielmente a partir desse estado real: 22 tabelas com tipos/defaults corretos (`products.id` = **bigint**), constraints (PK/FK/UNIQUE/CHECK), índices, funções (referenciando as migrações com as definições) e o mapa completo de policies por role. Descobertas registradas no arquivo: `products` não tem mais as colunas legadas de compra; a tabela `logs` está **sem policies** (RLS nega tudo — legada, candidata a remoção); Realtime habilitado em `pending` e `estoque`.

**Regra daqui em diante:** `schema.sql` não é editado à mão — toda mudança nasce em `supabase/migrations/` e o arquivo é atualizado junto (ou regenerado via `supabase db dump -f supabase/schema.sql --schema public` quando houver Docker).

### [TD007] `dist/` commitado no repositório

**Categoria:** Code Quality · **Impacto:** Baixo · **Esforço:** Baixo · **Prioridade:** 🟢 Low · **Status:** Resolvido (2026-07-04)

**Descrição:** a pasta `dist/` (build gerado pelo Vite) estava commitada no repositório, apesar de já constar em `.gitignore` — arquivos gerados versionados junto com o código-fonte.

**Solução proposta:** remover `dist/` do índice do git, mantendo-o no disco e ignorado.

**Resolução:** `git rm -r --cached dist` — `dist/` segue no `.gitignore` (já estava lá) e agora aparece como untracked/ignorado após `npm run build`.

### [TD009] `sales`/`fechamentos` como blobs JSONB

**Categoria:** Arquitetura · **Impacto:** Médio · **Esforço:** Alto · **Prioridade:** 🟡 Medium · **Status:** Resolvido (2026-09-10)

**Descrição:** `sales` grava a venda inteira como um blob `data jsonb` — relatórios (top produtos, faturamento por método de pagamento) e o Jarvas processam tudo no cliente, sem poder usar SQL/índices. Alinhado ao modelo-alvo (`docs/04_MODELAGEM`).

**Solução proposta:** normalizar em tabelas relacionais, migrando em etapas para não arriscar a operação: (1) criar as tabelas e gravar nos dois formatos; (2) fazer backfill do histórico e migrar as leituras; (3) aposentar o blob.

**Etapa 1 (concluída):** migração `supabase/migrations/20260707_vendas_normalizadas.sql` cria `vendas` (cabeçalho da venda), `venda_itens` (um item por linha, com snapshot do nome e motivo/responsável do cancelamento) e `venda_pagamentos` (um pagamento por linha, suporta split) — RLS idêntica à de `sales` (`*_all_caixa_up`, caixa/gerente/admin). `src/lib/vendas.js` exporta o mapper puro `mapearVendaParaLinhas(sale)` — não ignora nenhum item, cancelados também viram linha (`cancelado=true`). `AppContext.addSale` grava nas tabelas novas logo após o insert em `sales`, num bloco fire-and-forget (mesmo padrão do `emitirEvento`): qualquer erro na gravação nova só loga e nunca propaga.

**Etapa 2 (concluída):** migração `supabase/migrations/20260708_backfill_vendas.sql` faz o backfill do histórico (idempotente — `ON CONFLICT DO NOTHING` no cabeçalho, `NOT EXISTS` por linha filha para itens/pagamentos; inclui query de conferência comentada, contagem/soma por mês entre `sales` e `vendas`). `src/lib/vendas.js` ganhou a inversa `montarVendaLegada({ venda, itens, pagamentos })`, remontando o shape legado (camelCase) a partir das tabelas novas — testada com ida-e-volta (`mapearVendaParaLinhas` → `montarVendaLegada`) para venda completa, sem pagamentos e item cancelado (`vendas.test.js`). **As leituras inverteram:** o bootstrap do `AppContext` agora busca em `vendas`/`venda_itens`/`venda_pagamentos` (90 dias, em lote via `.in()`) e remonta o state `sales` no mesmo shape de sempre — nenhum consumidor (`RelatorioView`, `jarvasEngine`, etc.) precisou mudar. Se a leitura nova falhar por qualquer motivo, cai automaticamente para a query antiga em `sales` (`console.error` + fallback). O assistente do Jarvas (`supabase/functions/jarvas-assistente`) trocou a agregação de vendas 30d/top produtos de JS (baixava `sales` inteira) para uma única RPC SQL (`jarvas_resumo_vendas`, migração `20260709_jarvas_resumo_vendas.sql`) que agrega direto em `vendas`/`venda_itens` — formato do contexto enviado ao modelo inalterado. `sales` continua recebendo a gravação dupla como backup.

**~~Observação (fora do escopo desta etapa)~~ — resolvida:** esta nota dizia que `jarvas-assistente` ainda lia estoque via `config.key='estoque'` (removida no TD004), deixando `estoque_atual` sempre vazio. **Não é mais verdade** (conferido em 2026-08-02): `supabase/functions/jarvas-assistente/index.ts:89` lê `from("estoque").select("produto_id, quantidade, minimo")`, com o comentário citando a migração `20260705`. A nota ficou desatualizada por semanas — é a origem do TD016.

**Etapa 3 (concluída em 2026-09-10):** o app parou de gravar em `sales`. Os três caminhos de escrita passaram a gravar só nas tabelas relacionais: `addSale`, `reenviarVendaOffline` e `cancelarVendaFechada`. `sales` continua no banco como arquivo histórico e é lida em um único lugar, o fallback de resiliência do bootstrap (`AppContext.jsx`), quando a leitura relacional falha.

O que a etapa exigiu, além de apagar o insert:

- **`persistirVendaNormalizada` deixou de ser fire-and-forget.** Antes qualquer erro só logava, porque `sales` era a gravação que valia. Sem `sales`, um erro engolido é uma venda que não existe. A função passou a devolver `{ ok, jaExistia, cabecalhoGravado, falhas }` e continua sem lançar; quem decide é o chamador.
- **Assimetria deliberada entre cabeçalho e filhas.** Sem transação única (a alternativa 2 do ADR-013 segue não escolhida), o cabeçalho pode gravar e a filha falhar. Cabeçalho que falha significa venda inexistente: desfaz o otimista do estado local e propaga o erro (ou enfileira, se for queda de rede). Filha que falha depois do cabeçalho significa venda existente e incompleta: **não** desfaz, porque mandar o operador refazer duplicaria a receita; vira `reportarFalha` e o evento `venda.gravacao.incompleta`.
- **Cancelar virou marcar, não apagar.** `cancelarVendaFechada` apagava as linhas de `vendas`, `venda_itens` e `venda_pagamentos` e guardava a trilha no blob. Sem o blob, apagar apagaria a auditoria junto. A migration `20260920_vendas_cancelamento.sql` adiciona `cancelada`, `motivo_cancelamento`, `cancelada_por` e `cancelada_em` em `vendas` (nenhuma política de RLS nova: `vendas_all_caixa_up` da `20260707` já cobre o UPDATE e o isolamento por `tenant_id` veio na `20260724`). As telas já filtravam `cancelada` no cliente, então a venda marcada continua fora dos relatórios, agora com os itens preservados.
- **Falha explícita se a migration não estiver aplicada.** Com a coluna faltando (`42703`), o cancelamento devolve `migration_pendente` com mensagem em português nomeando o arquivo, em vez de fingir sucesso. Marcar `sales.data.cancelada` como fallback seria inútil justamente para as vendas novas, que não têm linha em `sales`.
- **Evento idempotente.** `jaExistia` fecha a pendência 6 do ADR-013: `venda.finalizada` só sai quando a linha nasceu naquela gravação, o que cobre tanto o clique duplo no caixa quanto cada passada do dreno offline.

Spec em `specs/td009-etapa3-fim-da-escrita-dupla-de-venda.md`. Cobertura em `AppContext.addSale.test.jsx` (9 testes), `AppContext.vendaCancelamento.test.jsx` (9 testes) e `vendas.test.js`.

**Pendente (ação manual) — ordem de deploy:**
1. Rodar `20260708_backfill_vendas.sql` no SQL Editor do Supabase (a migração `20260707` já deveria estar aplicada da etapa 1; `20260709_jarvas_resumo_vendas.sql` também precisa rodar).
2. Validar com a query de conferência (comentada no final de `20260708_backfill_vendas.sql`) — contagem e soma de totais por mês, `sales` vs `vendas`.
3. **Rodar `20260920_vendas_cancelamento.sql` ANTES de deployar o frontend.** O app novo cancela marcando as colunas; sem elas o cancelamento falha com mensagem explícita. O app antigo continua funcionando com as colunas presentes, então a ordem é segura nos dois sentidos.
4. Deployar o frontend.
5. Redeployar a edge function: `supabase functions deploy jarvas-assistente --no-verify-jwt`.

**Resíduo declarado:** `fechamentos` continua sendo blob JSONB. A etapa 3 tratou de `sales`, que é a tabela que o TD009 dizia estar em escrita dupla; normalizar o fechamento de caixa é trabalho próprio, sem escrita dupla envolvida, e ainda não tem item de backlog.

### [TD010] Realtime só em `pending`

**Categoria:** Arquitetura · **Impacto:** Médio · **Esforço:** Médio · **Prioridade:** 🟡 Medium · **Status:** Resolvido (2026-07-04)

**Descrição:** só a tabela `pending` tinha Realtime — mudanças em `estoque`, `jarvas_insights` e `mesas` só apareciam em outros dispositivos após reload. `estoque` já havia sido resolvido no TD004; faltavam `jarvas_insights` (sino do Jarvas) e `mesas` (mapa de mesas).

**Solução proposta:** adicionar canais `postgres_changes` nas tabelas restantes, no mesmo padrão dos canais existentes (`pending-realtime`, `estoque-realtime`).

**Resolução:** `src/components/shared/JarvasPanel.jsx` ganhou um canal `jarvas-insights-realtime` — `INSERT` adiciona o insight ao início da lista (com dedupe por `id`); `UPDATE` remove da lista se o status virou `descartado`/`executado`, senão atualiza o item. O `postgres_changes` respeita RLS, então cada operador só recebe os insights que já poderia ver (ex.: estratégico só chega para gerente/admin). `useMesas` (`src/utils/hooks.js`) ganhou um canal `mesas-realtime` cobrindo `INSERT`/`UPDATE`/`DELETE` por `numero` (chave primária da tabela). Ambos com cleanup via `supabase.removeChannel` no unmount.

**Efeito colateral (fora do escopo original, mas relacionado):** durante esta task, a tabela legada `public.logs` foi removida — estava sem nenhuma policy em produção (RLS negava tudo, inacessível via API) e já substituída por `operator_logs`. Confirmado via grep que nada em `src/` referenciava `from("logs")` antes do drop. Migração `supabase/migrations/20260706_drop_logs.sql` (`DROP TABLE IF EXISTS public.logs`); `supabase/schema.sql` atualizado (bloco da tabela, linha no mapa de RLS, e nota de Realtime agora lista `pending, estoque, jarvas_insights, mesas`).

**Pendente (ação manual):** rodar `20260706_drop_logs.sql` no SQL Editor do Supabase e habilitar Realtime nas tabelas `jarvas_insights` e `mesas` (Database → Replication).

### [TD011] Fluxos críticos do PDV sem testes de componente

**Categoria:** Testes · **Impacto:** Alto · **Esforço:** Médio · **Prioridade:** 🟠 High · **Status:** Resolvido (2026-07-05)

**Descrição:** o TD005 cobriu as funções puras (dinheiro, conversões, motor do Jarvas), mas os componentes React ficaram sem teste. Um incidente em produção provou o risco: um `ReferenceError` (variável `metodo` órfã de refactor) no `handleConfirmPayment` do `PDVView` quebrava a finalização de pagamento **depois** de gravar a venda — a tela travava, o caixa não voltava para as mesas e retentativas podiam duplicar vendas. Nenhum teste existente exercitava esse caminho.

**Impacto atual:** regressões em fluxos que movimentam dinheiro (finalizar, cancelar, transferir comanda, abrir/fechar caixa) só são descobertas em produção, no horário de operação.

**Solução proposta:** testes de componente com Vitest + @testing-library/react (ambiente jsdom) mockando o supabase client, priorizando nesta ordem: (1) finalizar pagamento — grava venda, remove pending, baixa estoque, volta para a grade; (2) cancelar comanda com motivo; (3) transferir itens entre comandas; (4) abrir/fechar caixa. Critério mínimo: o fluxo feliz de cada um renderiza, executa e chega ao estado final esperado sem exceção.

**Referências:** incidente de 2026-07-04 (fix em `PDVView/index.jsx`: `metodoResumo` + log de erro sem `JSON.stringify`); `docs/03_REGRAS_DE_NEGOCIO/PDV.md`.

**Resolução:** ambiente de teste de componente configurado (`@testing-library/react` + `@testing-library/user-event` + `@testing-library/jest-dom` + `jsdom`). `vitest.config.js` roda `*.test.js` em `node` (funções puras) e `*.test.jsx` em `jsdom` via comentário mágico `// @vitest-environment jsdom` por arquivo — o Vitest 4 removeu `environmentMatchGlobs`, que não existe mais na versão instalada. Helpers reutilizáveis em `src/test/`: `mockSupabase.js` (fábrica de client Supabase encadeável/thenable, com `setTableResult`/`setTableError`/`setRpcResult`/`setRpcError`) e `mockApp.jsx` (contexto **fake** de `useApp()` em vez do `AppProvider` real — decisão documentada no próprio arquivo: o provider real dispara sessão do Supabase Auth, 3 canais Realtime e o bootstrap completo no mount, o que tornaria a suíte lenta e instável para testes que só precisam do *shape* de `useApp()`).

Fluxos cobertos:
1. **Finalizar pagamento** — `handleConfirmPayment` foi extraído para `PDVView/useFinalizarPagamento.js` (mesma lógica, sem mudança de comportamento) e testado em `useFinalizarPagamento.test.jsx`: grava a venda, remove a pending, libera a reserva da mesa, desconta estoque (ignorando cancelados e itens sem produto, e produtos já zerados) e registra o log — sem lançar exceção (a regressão do incidente original). Também cobre itens do carrinho local ainda não lançados.
2. **Cancelar comanda com motivo** — extraído para `PDVView/useCancelarComanda.js`, testado em `useCancelarComanda.test.jsx`: remove a pending, registra `logAction("comanda:cancelar")`, emite `pedido.cancelado` com o motivo, e marca os itens ativos como cancelados preservando os que já estavam.
3. **Smoke test do PDVView** (`PDVView.smoke.test.jsx`) — a árvore inteira monta sem exceção com caixa aberto (tela de mapa) e com caixa fechado.
4. **Abrir/fechar caixa** (`DesktopLayout.test.jsx`) — dirigido pela UI real (`Sidebar` → `AberturaCaixaModal`/`FechamentoModal`, sem mock desses componentes): abrir define fundo, sessão e `caixa_aberto=true`; fechar grava o fechamento com `totalVendas`/`totalConferido` calculados a partir das vendas do dia e define `caixa_aberto=false`.

**Não coberto (fica pendente):** transferir itens entre comandas (`handleTransferir`) — a lógica está entrelaçada com ~10 states locais do `PDVView` (modo lista/número/nova comanda, quantidades por item); extrair sem risco de regressão exigiria um esforço à parte, maior que o orçado nesta rodada. Registrado aqui para uma iteração futura.

**Resultado:** `npm test` — 9 arquivos, 74 testes, todos verdes. `npm run build` sem erros.

### [TD012] Baixa de estoque que falha em silêncio

**Categoria:** Confiabilidade · **Impacto:** Alto · **Esforço:** Baixo · **Prioridade:** 🟠 High · **Status:** Resolvido (2026-08-01)

**Descrição:** a baixa que o servidor recusava era desfeita na tela e reportada ao Sentry, à tabela `jarvas_eventos` e ao `activity_log` — **três destinos que só o desenvolvedor abre**. A superfície do gestor é o painel do Jarvas (`jarvas_insights`), e ali não chegava nada: a venda saía, o estoque não descia, e o furo de inventário só aparecia na contagem física. Foi assim que o bug de RLS na `baixar_estoque` passou semanas escondido.

Um andar abaixo, `processarBaixaEstoque` ainda devolvia `quantidadeAnterior - qty` **junto com o erro** — um saldo que nunca existiu no banco, com um teste que chegava a afirmá-lo (`// fallback calculado localmente`) — e chamava a RPC sem `try/catch`, diferente de `entradaEstoque` e `baixarEstoqueSubproduto`: uma RPC que *lançasse* subia a exceção até o `useFinalizarPagamento`, depois da venda já gravada.

**Resolução:** `gerarAlertaBaixaFalhou` (`src/features/estoque/regras/estoque.js`) registra um insight `danger`/`operacional` no módulo de estoque, com o dedupe por `origem.chave` dos irmãos (`estoque:baixa-falhou:<produto|subproduto>:<id>`) e ação que leva ao estoque. O texto que o gestor lê é português de operação; a frase do Postgres fica em `origem.dados.erro`, para diagnóstico. `AppContext.baixarEstoque` e `baixarEstoqueSubproduto` disparam o alerta **depois** do desvio de `isErroDeRede` — sem internet a baixa vai para a fila e é reaplicada com o mesmo `opId`, e alertar ali ensinaria o gestor a ignorar o alerta. `processarBaixaEstoque` passou a devolver o saldo anterior no erro e a embrulhar a `chamarRpc`.

**Fechamento da parte que ficou pendente (2026-08-15):** a multiplicação entre itens na falha sistêmica foi resolvida. `decidirAlertaDeLote(itens, limiar = 3)` (pura, exportada) classifica as baixas recusadas da **mesma operação** em `nenhum` / `individual` / `sistemica`; `iniciarLoteDeBaixas()` + `fecharLoteDeBaixas()` acumulam as falhas em vez de alertá-las uma a uma. De 3 falhas para cima sai um único insight com a chave **fixa** `estoque:baixa-falhou:sistemica`, o que faz o dedupe já existente colapsar uma queda de RLS inteira num alerta aberto só. O texto diz o que de fato está acontecendo — não é problema de um produto, é o sistema que não está descontando — em vez de mandar "confira a contagem deste item", conselho errado nesse caso. Aplicado nos dois lugares onde as baixas acontecem em série: `useFinalizarPagamento` (a venda) e `drenarPendenciasOffline` (o reenvio da fila), sempre em `try/finally`.

**Não coberto (segue pendente):** avisar o operador na própria tela do PDV — interromper a fila do caixa com erro de estoque é decisão de produto, ainda não escrita. `entradaEstoque` **não** é pendência: ao contrário do que esta linha dizia, ela emite evento, desfaz o otimista e devolve `{ error }`, que a `EstoqueView` mostra na tela.

**Referências:** `specs/td012-baixa-de-estoque-que-falha-em-silencio.md`, `specs/td012-alerta-agregado-falha-sistemica-de-baixa.md`; S2-1 em `sprint_pre_venda.md`.

### [TD013] `updatePending` sem merge atômico no banco (RPC de append JSONB)

**Categoria:** Arquitetura · **Impacto:** Médio · **Esforço:** Médio · **Prioridade:** 🟡 Medium · **Status:** Identificado (2026-07-16, Leva 2)

**Descrição:** a Leva 2 resolveu a perda de itens entre dispositivos no lado do cliente (merge por `uid` + resync do `selected` via Realtime), mas o update em `pending.items` continua sendo read-modify-write do array inteiro no cliente. Dois lançamentos simultâneos na mesma comanda em janelas muito curtas ainda podem se sobrescrever antes de o Realtime sincronizar.

**Solução proposta:** RPC `SECURITY DEFINER` de append atômico no JSONB (`items = items || novos_itens` com lock de linha), no mesmo padrão de `baixar_estoque`/`limpar_reserva_mesa`, e o cliente passar a enviar só os itens novos.

### [TD015] `key={i}` (índice) em listas React

**Categoria:** Code Quality · **Impacto:** Baixo · **Esforço:** Médio · **Prioridade:** 🟢 Low · **Status:** Resolvido (2026-09-10, rodada 66)

**Descrição:** 40 ocorrências de `key={i}`/`key={idx}` em `.map()` na recontagem de 2026-08-02 (eram ~25 na varredura de 2026-07-17, quando o item ainda se chamava TD012 e duplicava o ID do débito de estoque). `key={i}` diz ao React "a terceira linha é a terceira linha", não "a terceira linha é o item tal". Enquanto todos os inputs da linha são controlados isso passa despercebido, porque o valor vem do state; no dia em que a linha ganha estado próprio (dropdown aberto, foco, seleção de texto), o estado gruda na posição e reaparece na linha errada depois de remover uma linha do meio.

**Regra adotada, vale para toda lista nova:** a chave é a identidade do item, nunca a posição. Três casos, nesta ordem:

1. **Existe chave de domínio** (`id` do banco, `produtoId`, um `metodo` que não repete na lista): use ela.
2. **Não existe, e a lista é editável** (o usuário adiciona, remove do meio, reordena, ou cada linha carrega estado próprio de tela): carimbe um `uid` no objeto com `novoUid()` de `src/lib/uidLista.js`. É chave de renderização, não dado do estabelecimento: quem grava monta o payload campo a campo, ou tira a chave com `semUid`/`listaSemUid` quando o destino é um jsonb livre, que aceitaria o campo caladamente e o devolveria como se fosse dado do cliente.
3. **A posição É a identidade** (cabeçalho literal escrito na própria linha, pip de tentativa de login, aba selecionada por índice, render de impressão imutável): `key={i}` fica, com um comentário `// TD015:` logo acima dizendo por quê.

**Solução aplicada:** as 40 ocorrências foram separadas em três baldes.

| Balde | Quantas | O que foi feito |
|---|---|---|
| A, chave de domínio disponível | 10 | trocada pela chave que o item já carregava, o `id` do banco ou o `uid` que `garantirUidItens` põe no item de comanda, com o índice preservado como fallback para linha antiga |
| B, lista editável sem chave de domínio | 11 | `uid` de `src/lib/uidLista.js`, com 16 testes em `src/lib/uidLista.test.js` |
| C, o índice É a identidade | 19 | mantido, com a justificativa escrita no código |

`comUid` é idempotente e devolve a MESMA referência do array quando não há nada a carimbar: estas listas moram em `useState` e são atribuídas dentro de efeitos de carga, e um array novo a cada passada reagendaria o efeito para sempre. `novoUid` não depende de `crypto.randomUUID`, que lança fora de contexto seguro, porque um PDV aberto por IP na rede local do restaurante é exatamente esse caso.

**Verificação:** nenhuma ocorrência de `key={i}`, `key={idx}` ou `key={index}` sobrou em `src/` sem um comentário `// TD015:` acima. Suíte de 232 arquivos / 4102 testes para 233 arquivos / 4118 testes, toda verde, e `npm run build` limpo na entrega. Spec completo, com a lista arquivo a arquivo e as decisões de reclassificação, em `specs/td015-chaves-estaveis-em-listas.md`.


---

## Refatoração por domínio (ADR-015), encerrada em 2026-11-26

A refatoração resolveu o débito estrutural que ela mesma mediu no levantamento de 2026-11-23 e que
não tinha número próprio aqui; a medida final está na seção 4 do `plano_refatoracao.md`:

| Débito | Antes | Depois | Referência |
|---|---|---|---|
| `AppContext.jsx` fazendo tudo | 2.194 linhas | 66 linhas, seis provedores | fase 2 |
| Arquivos acima de 600 linhas | 22 | 0 | fase 3 |
| Chamadas ao Supabase fora de `dados/` | 226 | 0, cobrado por lint em todo `src/` | fases 1 e F (`6c919cad`) |
| Gravações em várias etapas pelo navegador | 3 | 0, uma função atômica cada | fase 1 |
| Estilo inline | 1.526 | 0, cobrado por guarda | fase 5 (5.28) |
| Cor hexadecimal no JSX | 23 | 0, cobrado por guarda | 5.31 (`3a1726ec`) |
| Emoji no código | 118 | 0, cobrado por guarda | 5.33 (`33381edd`) |
| Celular importando da árvore do computador | 1 | 0, cobrado por lint | fase 4 |
| `components/desktop/views/` e regra de domínio em `src/lib/` | as telas do computador e as regras dos domínios | nenhum, 25 domínios em `src/features/` | fase 6 (`d989d969`) |

Os itens TD021 a TD027, achados durante a refatoração, continuam abertos (todos resolvidos nas rodadas 169 a 175; os itens de TD029 em diante têm status na própria tabela): ela manteve o
comportamento de propósito, e cada um pede decisão própria.

## Template de Item de Débito Técnico

```markdown
### [TDXXX] Título do Débito

**Categoria:** Arquitetura / Testes / Segurança / Performance / Dependências / Code Quality  
**Impacto:** Alto / Médio / Baixo  
**Esforço estimado:** Alto / Médio / Baixo  
**Prioridade:** 🔴 Critical / 🟠 High / 🟡 Medium / 🟢 Low  
**Status:** Identificado | Em andamento | Resolvido  

**Descrição:**
[O que é o problema e onde está no código]

**Impacto atual:**
[Como isso afeta o produto, a equipe ou os usuários]

**Solução proposta:**
[Como poderia ser resolvido]

**Referências:**
[Arquivos, commits ou PRs relacionados]
```
