FRENTE 7, infra, operação e custo (commit d3b56db6). Tudo foi feito só com leitura. As consultas ao banco, à Vercel, ao Supabase e ao GitHub foram só GET ou read_only.

Resumo: o pior risco hoje é perder dados sem volta. A API de backups do projeto devolve lista vazia e a recuperação por ponto no tempo está desligada. Depois vêm três problemas de deploy. Funções de borda em produção estão com código mais velho que o do repositório, sem nada que perceba. Não há registro de quais migrations foram aplicadas no banco. E a main não exige CI verde antes de a Vercel subir produção.

- id: I-01
  camada: infra
  gravidade: crítico
  titulo: Banco de produção sem backup listável e sem recuperação por ponto no tempo
  prova: GET /v1/projects/jgdvylwiuqgjtavffguc/database/backups devolveu {"pitr_enabled":false,"walg_enabled":true,"backups":[]}. GET /billing/addons devolveu "selected_addons":[]. O plano da organização veio null pela API. A lista vazia é o padrão do plano grátis, que não tem backup diário. docs/01_ARQUITETURA/infra.md:36 ainda diz "Definir estratégia de backup do banco de dados". Não há roteiro de restauração em docs/ nem em supabase/ops/.
  impacto: se uma migration errada, um DELETE sem filtro ou um problema no Supabase apagar dados, vendas, notas fiscais e cadastros dos 2 estabelecimentos não têm de onde voltar. Ninguém nunca testou restaurar.
  correcao: até assinar o Pro, fazer um pg_dump diário automático (por exemplo um workflow agendado no GitHub que guarde o arquivo criptografado fora do repositório público) e testar uma restauração num projeto vazio. Depois, assinar o Supabase Pro antes do primeiro cliente pagante, como capacidade-e-custos.md já prevê.
  esforco: médio
  depende_de: I-12

- id: I-02
  camada: infra
  gravidade: crítico
  titulo: Funções de borda em produção estão com código mais velho que o do repositório, sem detecção
  prova: GET /functions mostra manage-user, provisionar-estabelecimento, importar-dados e ler-cardapio-ia publicadas pela última vez em 2026-07-30 (updated_at 1785422164 a 1785422182). Depois disso, o repositório mudou essas pastas nos commits c5c941cb (2026-09-14, correções de segurança, CORS por origem), aa655c3c (2026-11-26) e 8ba3792e (2026-11-28), e o _shared mudou até 2026-12-07. O código baixado de produção (GET /functions/manage-user/body e /ler-cardapio-ia/body) não contém "ORIGENS_PERMITIDAS" nem "_shared/cors" (0 ocorrências). O emitir-nfce, publicado depois, contém (3 e 4 ocorrências). Nenhum workflow em .github/workflows publica funções: a publicação é manual.
  impacto: correção de segurança dada como feita no repositório não está valendo em produção nessas quatro funções. Não há como saber qual versão está no ar sem baixar e comparar.
  correcao: publicar as 12 funções a partir da main e criar uma conferência, por workflow ou por script, que compare a data do último commit de cada pasta (mais o _shared) com o updated_at da função e avise quando houver diferença.
  esforco: pequeno
  depende_de: (nenhum)

- id: I-03
  camada: infra
  gravidade: importante
  titulo: Não há registro de quais migrations foram aplicadas, então migration esquecida ou fora de ordem passa sem aviso
  prova: a consulta a supabase_migrations.schema_migrations dá "relation does not exist". Só existem auth.schema_migrations, storage.migrations e realtime.schema_migrations. As 164 migrations são aplicadas à mão no SQL Editor. supabase/ops/DIAGNOSTICO_MIGRATIONS.sql é uma lista fixa de objetos, de julho, rodada à mão. O guarda src/lib/migrationsNomeGuard.test.js só confere o nome do arquivo. Hoje as 5 últimas migrations conferidas estão aplicadas (as funções estornar_credito_assinatura, gm_transmitir_mudanca e jarvas_consumir_pergunta existem, e o gatilho gm_transmitir está em 6 tabelas), mas isso só se sabe olhando um objeto por vez.
  impacto: o CLAUDE.md já avisa que a Vercel sobe front novo contra banco velho se uma migration ficar para trás. Hoje nada detecta isso antes do cliente ver o erro.
  correcao: criar uma tabela de controle (ou adotar supabase db push com a tabela da CLI) onde cada migration registra a própria versão, e um teste ou workflow que compare a lista do repositório com a do banco.
  esforco: médio
  depende_de: (nenhum)

- id: I-04
  camada: infra
  gravidade: importante
  titulo: A main não exige CI verde, e a Vercel sobe produção em paralelo com o CI
  prova: gh api repos/korabusinessnetwork/gastromundi/branches/main devolveu "required_status_checks":{"checks":[],"contexts":[],"enforcement_level":"off"}. GET /rulesets devolveu []. O projeto da Vercel tem productionBranch "main" e productionDeploymentsFastLane true. O deploy de produção de 2026-12-07T12:37:54Z saiu do push, sem esperar checagem.
  impacto: um push na main com teste ou lint vermelho vai para produção de todos os estabelecimentos. O CI só avisa depois que o deploy já subiu.
  correcao: marcar "Lint, testes e build" como checagem obrigatória da main no GitHub. Na Vercel, ligar a espera pelas checagens antes de promover produção, ou usar um Ignored Build Step que confira o status do commit.
  esforco: pequeno
  depende_de: (nenhum)

- id: I-05
  camada: infra
  gravidade: importante
  titulo: As prévias da Vercel usam o banco de produção, e não existe ambiente de teste
  prova: GET /v9/projects/.../env mostra VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY com target ["production","preview"], ou seja, a mesma variável vale para os dois. A conta Supabase tem um projeto só (jgdvylwiuqgjtavffguc). capacidade-e-custos.md, fase 3, confirma: "Hoje não há ambiente de teste".
  impacto: testar uma branch na prévia grava vendas, pedidos e cadastros de verdade no banco dos clientes. Também não há onde ensaiar migration nem restauração antes de rodar em produção.
  correcao: criar um segundo projeto Supabase grátis só para prévia e teste e apontar as variáveis de preview para ele. Antecipar o item "projeto de teste" do plano de custos, que é grátis enquanto ficar no plano free.
  esforco: médio
  depende_de: I-03

- id: I-06
  camada: infra
  gravidade: importante
  titulo: Falha em função de borda não chega a ninguém
  prova: grep -rli sentry supabase/functions não acha nada. Os erros vão só para console.error, por exemplo jarvas-assistente/index.ts:172 e o fluxo de _shared/guardaEntrada.ts, e ficam no log do Supabase, que ninguém olha. O aviso do Asaas (pagamento confirmado) chega pela função cadastro-self-service/index.ts:111. O Asaas pausa a fila de avisos depois de falhas seguidas.
  impacto: NFC-e que não emite, pagamento confirmado que não credita a assinatura ou cadastro que falha só são notados quando o cliente reclama.
  correcao: reportar o catch final das funções ao Sentry (há SDK para Deno, na camada grátis) com o mesmo scrub de dados pessoais. Ligar o aviso de falha do webhook no painel do Asaas.
  esforco: médio
  depende_de: I-07

- id: I-07
  camada: infra
  gravidade: importante
  titulo: Não dá para comprovar alerta do Sentry nem monitor de queda
  prova: VITE_SENTRY_DSN, SENTRY_AUTH_TOKEN, SENTRY_ORG e SENTRY_PROJECT existem na Vercel, e src/lib/observabilidade.js inicializa o Sentry só em produção. A configuração de alerta do Sentry não está no repositório e não pôde ser lida, por falta de acesso à API do Sentry. capacidade-e-custos.md lista o "Monitor de queda (UptimeRobot)" como item da fase 1, e infra.md:38 ainda o traz como "Planejar monitoramento e alertas". Não há nenhuma referência a monitor no código.
  impacto: se o site ou o banco caírem de madrugada, ou se aparecer um erro em massa, o dono sabe pelo cliente.
  correcao: conferir no painel do Sentry se há regra de alerta por e-mail ou celular para erro novo e para pico. Criar um monitor grátis (UptimeRobot) para kora.codes e para o /rest/v1 do Supabase.
  esforco: pequeno
  depende_de: (nenhum)

- id: I-08
  camada: infra
  gravidade: importante
  titulo: CORS das funções segue liberado para qualquer site, porque a variável ORIGENS_PERMITIDAS não existe em produção
  prova: GET /v1/projects/.../secrets (só nomes) traz SUPABASE_*, ANTHROPIC_API_KEY, TENANT_ROOT_DOMAIN, GEMINI_API_KEY, PAGAMENTO_PROVEDOR, ASAAS_API_KEY e ASAAS_WEBHOOK_TOKEN. ORIGENS_PERMITIDAS não está na lista. A mensagem do commit c5c941cb diz que, sem a variável, o comportamento segue "*". .env.example:96-104 documenta a variável.
  impacto: a defesa contra outro site chamar as funções com o login do usuário, dada como entregue, não está ligada em nenhuma função.
  correcao: definir ORIGENS_PERMITIDAS=https://*.kora.codes nos segredos das funções, depois de republicar as funções (I-02).
  esforco: pequeno
  depende_de: I-02

- id: I-09
  camada: infra
  gravidade: importante
  titulo: E-mail de login sai pelo servidor de teste do Supabase, limitado a 2 por hora
  prova: GET /config/auth: SMTP próprio não configurado (smtp_host vazio), rate_limit_email_sent 2, mailer_autoconfirm false, disable_signup false. capacidade-e-custos.md manda "conferir se o SMTP próprio já está ligado".
  impacto: no terceiro cadastro ou "esqueci a senha" da mesma hora, o e-mail não chega. O cliente novo fica sem conseguir entrar.
  correcao: ligar o SMTP grátis (Resend ou Brevo) no painel de Auth e subir o limite por hora.
  esforco: pequeno
  depende_de: (nenhum)

- id: I-10
  camada: infra
  gravidade: importante
  titulo: Cadastro público sem captcha
  prova: GET /config/auth: security_captcha_enabled false e disable_signup false. Existe a função cadastro-self-service, aberta (verify_jwt false em todas as 12 funções, com a conferência feita dentro do código).
  impacto: um robô consegue criar contas e cadastros em série. Isso gasta o limite de e-mail (I-09), enche o banco e, se o cadastro abrir cobrança, gera chamadas ao Asaas.
  correcao: ligar o captcha grátis do Supabase (hCaptcha ou Turnstile) no cadastro, ou pôr um limite por IP na função.
  esforco: pequeno
  depende_de: (nenhum)

- id: I-11
  camada: infra
  gravidade: importante
  titulo: Custo da IA do Jarvas sem teto global e com contexto que cresce com o cardápio
  prova: o limite é por estabelecimento: planos.jarvas_perguntas_dia = 30 em todos os 6 planos (consulta em public.planos). Não há teto somado de todos os estabelecimentos no código. O contexto enviado inclui o estoque inteiro e os produtos ativos sem limite (jarvas-assistente/index.ts:94-97 e 113-131) dentro do system prompt de cada pergunta, mais o histórico (_shared/guardaEntrada.ts:122). O modelo pode ser trocado pela variável JARVAS_MODEL (linha 164).
  impacto: com 200 estabelecimentos no máximo do plano, são 6.000 perguntas por dia. O custo por pergunta sobe com o tamanho do cardápio, e alguém trocar o modelo para um mais caro multiplica a conta sem aviso.
  correcao: definir um limite mensal de gasto e um alerta no console da Anthropic. Mandar ao modelo só os itens de estoque abaixo do mínimo e os mais vendidos, em vez da lista inteira. Diferenciar o limite por plano.
  esforco: pequeno
  depende_de: (nenhum)

- id: I-12
  camada: infra
  gravidade: importante
  titulo: O projeto parece estar no plano grátis do Supabase e da Vercel, com cliente sendo cobrado
  prova: Supabase: addons vazios, backups vazios e plano da organização null pela API. Vercel: o time devolveu billing.plan null. Há ASAAS_API_KEY e PAGAMENTO_PROVEDOR configurados e a função assinatura-recarga ativa, ou seja, a cobrança está ligada. capacidade-e-custos.md diz que o plano Hobby da Vercel proíbe uso comercial e que o Supabase grátis pausa e não faz backup.
  impacto: cobrar cliente rodando em plano grátis quebra os termos da Vercel, com risco de suspensão do site, e deixa o banco sem backup (I-01).
  correcao: o dono confirma no painel os planos atuais. Se forem grátis, assinar Vercel Pro e Supabase Pro (cerca de US$ 45 por mês) antes da primeira cobrança real, decisão que é dele.
  esforco: pequeno
  depende_de: (nenhum)

- id: I-13
  camada: infra
  gravidade: importante
  titulo: Não há caminho documentado para voltar uma versão ruim
  prova: front: a Vercel guarda os deploys anteriores (a lista mostra deploys READY), mas não há roteiro de rollback em docs/. Funções: a publicação é manual e sem tag (I-02), então voltar uma função exige achar o commit certo e republicar à mão. Banco: as migrations não têm script de volta e não há backup (I-01). infra.md lista "Recuperação de incidente" só como caso de uso.
  impacto: num deploy ruim na hora do almoço, quem estiver de plantão improvisa enquanto o caixa de todos está parado.
  correcao: escrever um roteiro curto de rollback: Instant Rollback da Vercel, republicar a função de um commit anterior e corrigir migration com outra migration para frente. Registrar o commit de cada publicação de função.
  esforco: pequeno
  depende_de: I-02, I-01

- id: I-14
  camada: infra
  gravidade: importante
  titulo: Tempo real ainda pelo modo que mais custa, porque a chave do Broadcast não está ligada
  prova: src/lib/dados/tempoReal.js:141 só usa Broadcast com VITE_TEMPO_REAL_BROADCAST === "1", e essa variável não existe na Vercel (lista de env). As publicações: supabase_realtime com 6 tabelas. O gatilho gm_transmitir já existe nas 6 tabelas, então o banco já transmite e o front não usa.
  impacto: o gatilho trabalha à toa a cada mudança, e o tempo real continua no modo que capacidade-e-custos.md aponta como o primeiro a estourar com volume.
  correcao: ligar a chave numa prévia, validar e depois em produção. Se não for ligar logo, registrar que o gatilho roda sem uso.
  esforco: pequeno
  depende_de: I-05

- id: I-15
  camada: infra
  gravidade: menor
  titulo: A rotina de arquivar o registro de atividade nunca rodou
  prova: cron.job tem 1 job (arquivar-operator-logs, "0 7 * * 0", active true), e cron.job_run_details devolveu n=0. Nada confere se a rotina falhou.
  impacto: ainda não foi possível confirmar que a rotina funciona. Se ela falhar, a tabela que mais cresce cresce sem ninguém saber.
  correcao: depois do domingo, conferir job_run_details e incluir a última execução no bloco Infraestrutura do Console.
  esforco: pequeno
  depende_de: (nenhum)

- id: I-16
  camada: infra
  gravidade: menor
  titulo: O CI audita só o pacote principal, e o comentário dele está desatualizado
  prova: ci.yml roda `npm audit --audit-level=critical` só na raiz. kora-printer.yml usa `npm ci --no-audit`. O comentário diz "As 5 vulnerabilidades conhecidas hoje", mas o npm audit atual da raiz dá 4 moderadas (glob, minimatch, workbox-build, vite-plugin-pwa) e nenhuma alta.
  impacto: vulnerabilidade crítica nova no Printer, na Ponte ou no bot não para nada.
  correcao: auditar printer/ e ponte/ no CI no nível crítico e atualizar o comentário.
  esforco: pequeno
  depende_de: (nenhum)

- id: I-17
  camada: infra
  gravidade: menor
  titulo: Vulnerabilidade alta em tar no Printer e na Ponte, só corrigida em versão grande
  prova: o npm audit em printer/ dá 1 alta e 11 moderadas. Em ponte/ dá 1 alta: tar@7.5.22 via @yao-pkg/pkg@6.26.1, com cerca de 20 avisos (fuga de link simbólico, falta de memória), todos corrigidos só em tar 8. O dependabot.yml ignora versões grandes.
  impacto: baixo. O tar só roda na máquina que monta o instalador, não no aparelho do cliente. Mesmo assim, o aviso fica aberto para sempre se ninguém agir.
  correcao: forçar tar 8 por "overrides" no package.json do Printer e da Ponte e montar o instalador para testar.
  esforco: pequeno
  depende_de: (nenhum)

- id: I-18
  camada: infra
  gravidade: menor
  titulo: O bot de cardápio não tem package-lock, então o audit e o Dependabot não funcionam ali
  prova: ls bot/importador-cardapio mostra package.json e node_modules, sem package-lock.json. O npm audit falha. O dependabot.yml aponta para essa pasta.
  impacto: o bot instala versões diferentes a cada máquina e ninguém vê as vulnerabilidades dele.
  correcao: gerar e versionar o package-lock.json do bot.
  esforco: pequeno
  depende_de: (nenhum)

- id: I-19
  camada: infra
  gravidade: menor
  titulo: A biblioteca de planilha vem de um endereço fora do npm e o Dependabot não a enxerga
  prova: package.json:32, "xlsx": "https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz".
  impacto: correção de segurança nova da xlsx não gera aviso nem PR.
  correcao: anotar a versão num lembrete trimestral, ou conferir à mão a página de versões da SheetJS a cada rodada de dependências.
  esforco: pequeno
  depende_de: (nenhum)

- id: I-20
  camada: infra
  gravidade: menor
  titulo: O banco aceita conexão direta de qualquer endereço da internet
  prova: GET /network-restrictions devolveu dbAllowedCidrs ["0.0.0.0/0"] e dbAllowedCidrsV6 ["::/0"].
  impacto: a senha do banco é a única barreira para conexão direta ao Postgres. O app não precisa dessa porta, porque usa a API.
  correcao: restringir aos IPs de quem administra, ou aceitar o risco de forma registrada.
  esforco: pequeno
  depende_de: (nenhum)

- id: I-21
  camada: infra
  gravidade: menor
  titulo: A leitura de cardápio segue sem teto se a contagem de uso falhar
  prova: ler-cardapio-ia/index.ts:178-186 diz no comentário "Fail-open: se a RPC ainda não existir ou falhar, seguimos sem o teto". Limite padrão de 50 por dia (linha 48). A função registrar_uso_ia existe em produção.
  impacto: hoje a camada do Gemini é grátis, então não há custo. Ao passar para a camada paga, uma falha no banco libera leitura sem limite.
  correcao: antes de ligar a camada paga, trocar para fail-closed.
  esforco: pequeno
  depende_de: (nenhum)

- id: I-22
  camada: infra
  gravidade: menor
  titulo: Nenhuma consulta do banco tem tempo máximo
  prova: GET /config/database/postgres devolveu statement_timeout null. É um servidor pequeno: 18 conexões abertas de 120 no máximo.
  impacto: uma consulta pesada de um estabelecimento (relatório, importação) pode prender o banco de todos.
  correcao: definir um statement_timeout por papel (authenticated e anon, por exemplo 15s) e deixar as rotinas internas com valor maior.
  esforco: pequeno
  depende_de: I-05

O que está bom e não precisa mexer:
- O CI roda lint, testes, build e npm ci a partir do lock, em máquina limpa, a cada push. O CodeQL roda no front, nas funções, no Kotlin e nos workflows, e o último commit está verde.
- O Dependabot está configurado para os 6 ecossistemas, com grupos e limite de PRs abertos.
- O vercel.json tem cabeçalhos de segurança completos (CSP, HSTS, frame DENY) e cache certo para assets, index.html e sw.js.
- O Sentry do front só liga em produção, raspa dados pessoais, descarta erro de rede, não usa tracing nem replay (cota grátis) e sobe o source map sem publicá-lo.
- Os segredos das funções estão nos segredos do Supabase. Na Vercel só existem variáveis VITE_* públicas por natureza e as credenciais do Sentry marcadas como sensíveis.
- Os limites diários da IA (Jarvas 30, cardápio 50) estão aplicados no servidor. O roteiro de teste de carga e o plano de capacidade e custos estão escritos e são coerentes.
- O banco está pequeno (21 MB, 2 estabelecimentos), todos os serviços do Supabase aparecem saudáveis, e as migrations recentes conferidas estão aplicadas.
- O hook pre-push das notas de atualização e o guarda de nome de migration funcionam.

Limites desta revisão: não consegui ler a proteção completa da branch, os alertas do Dependabot e do CodeQL, os segredos do Actions (o proxy e a integração devolveram 403), a configuração de alertas do Sentry nem o plano de cobrança exato da Vercel e do Supabase (a API devolveu null). Os achados I-07 e I-12 pedem conferência no painel pelo dono.