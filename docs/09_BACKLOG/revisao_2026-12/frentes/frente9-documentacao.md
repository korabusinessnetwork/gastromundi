FRENTE 9, documentação e memória (commit d3b56db6, só leitura). Encontrei 22 achados. Os mais graves: a regra da assinatura vendida hoje (R$ 89,90, Asaas, períodos com desconto, devolução, estorno) não aparece em nenhum documento de regra de negócio nem em memory/decisions.md; o runbook de ativação manda criar o usuário com um papel que o banco não reconhece; e o checklist de NFC-e manda agendar um reenvio que a função recusa.

- id: M-01
  camada: documentacao
  gravidade: crítico
  titulo: Runbook de ativação manda criar o dono com papel "dono", que não existe no banco
  prova: docs/05_FLUXOS/ativar-novo-estabelecimento.md:20-21 ("gastro_role (`dono` ou `gerente`)") e docs/05_FLUXOS/golive-casacoffee.md:42 ("gastro_role: 'dono'"), contra as policies, que só aceitam 'admin', 'gerente', 'caixa' e 'garcom' (supabase/migrations, padrão `role') IN ('gerente', 'admin')` em 71 ocorrências) e contra supabase/functions/_shared/guardaEntrada.ts:31-44 (PAPEIS_ADMIN = ["admin"]). Busquei 'dono' em src, migrations e funções e não há nenhuma ocorrência como papel.
  impacto: quem seguir o runbook cria um responsável que entra e não vê nem grava nada. O estabelecimento novo fica parado.
  correcao: corrigir os dois docs para `admin`. Indicar o Console (provisionar-estabelecimento) como caminho, e não o painel de auth.
  esforco: pequeno
  depende_de: M-08

- id: M-02
  camada: documentacao
  gravidade: crítico
  titulo: Checklist de NFC-e manda ligar o pg_cron no reenviar-nfce, mas a função recusa chamada sem JWT de usuário e só vê um estabelecimento
  prova: docs/NFCE_CHECKLIST_GO_LIVE.md:103 ("pg_cron apontando pro reenviar-nfce, configurar/confirmar") e o exemplo de cron em supabase/functions/reenviar-nfce/index.ts:11-19, contra o próprio arquivo nas linhas 4-6 ("notas pendentes do tenant do chamador") e 92-94 ("chamada com anon key ... volta 403"). Não há `cron.schedule` do reenvio em supabase/migrations.
  impacto: nota emitida em contingência pode ficar pendente além do prazo legal de transmissão, com risco fiscal para o estabelecimento. O checklist dá a impressão de que basta um cron.
  correcao: no doc, dizer que o reenvio automático para vários estabelecimentos ainda não existe e como reenviar hoje (nova venda autorizada ou chamada manual). No código, criar um caminho de servidor que percorra os estabelecimentos.
  esforco: médio
  depende_de:

- id: M-03
  camada: documentacao
  gravidade: importante
  titulo: A regra da assinatura vendida não tem documento de regra de negócio
  prova: não existe ASSINATURA.md em docs/03_REGRAS_DE_NEGOCIO (lista em docs/03_REGRAS_DE_NEGOCIO/README.md:9-21), e nada em docs/ ou memory/ cita `comecar`, `cadastro-self-service` ou `assinatura-recarga`. A regra existe só no código:
    - supabase/functions/_shared/pacoteKora.js:33-44: 1, 3, 6 e 12 meses com 0, 10, 20 e 40% de desconto.
    - supabase/functions/_shared/assinaturaRecarga.ts:100-105: devolução até 7 dias úteis, com feriado contando como dia útil.
    - supabase/functions/assinatura-recarga/index.ts:17-19 e 147: estorno tira os dias, e só o admin cancela.
  impacto: ninguém sabe pelo documento o que foi prometido ao cliente sobre cobrança e devolução. Não há como conferir se o código segue a regra.
  correcao: criar docs/03_REGRAS_DE_NEGOCIO/ASSINATURA.md com preço, períodos, formas, recorrência, devolução, estorno, papéis e o aviso do gateway, e listá-lo no README da pasta.
  esforco: médio
  depende_de: M-04, M-06

- id: M-04
  camada: documentacao
  gravidade: importante
  titulo: Decisões de 05 e 06/12 não foram registradas em memory/decisions.md
  prova: a última entrada é a 041, de 2026-11-30 (memory/decisions.md:101). O código cita pedidos do dono que não têm registro:
    - períodos e descontos: pacoteKora.js:33, "decisão do dono, 2026-12-05";
    - cancelamento em 7 dias úteis e estorno: assinaturaRecarga.ts:101, "2026-12-06";
    - quadro "Falta configurar": src/features/configuracoes/regras/pendencias.js:1, "2026-12-05";
    - preenchimento fiscal automático: src/features/fiscal/regras/preenchimentoFiscal.js:2, "2026-12-03";
    - Dashboard no Console: src/features/console/desktop/DashboardConsole.jsx;
    - atualização do Kora Printer com conferência da digital: printer/main.js:285-315.
  impacto: o histórico de "por que fizemos assim" perde as regras de cobrança e devolução, que têm efeito legal e financeiro.
  correcao: registrar decisões 042 em diante (períodos e descontos, devolução e estorno, Falta configurar, preenchimento fiscal automático, Dashboard do Console, atualização do Printer).
  esforco: pequeno
  depende_de:

- id: M-05
  camada: documentacao
  gravidade: importante
  titulo: Decisões superadas continuam marcadas como "Ativa"
  prova:
    - memory/decisions.md:91, decisão 031 ("Adiar ... Asaas", Ativa), contra a linha 100, decisão 040 ("gateway Asaas", Aceita).
    - linha 88, decisão 029 (preços de R$ 149 a R$ 1.397, Ativa), contra a 040 (pacote único de R$ 89,90).
    - linha 78, decisão 019 (nota fiscal como add-on pago, Ativa), contra supabase/functions/_shared/pacoteKora.js:28 ("Nota fiscal (NFC-e)" dentro do pacote).
  impacto: quem consulta a memória encontra três regras de preço e de gateway valendo ao mesmo tempo e pode cobrar ou vender errado.
  correcao: marcar 019, 029 e 031 como "Revisada (ver 040)" e dizer na 040 que a NFC-e entra no pacote.
  esforco: pequeno
  depende_de:

- id: M-06
  camada: documentacao
  gravidade: importante
  titulo: billing-flow.md descreve a fase manual e diz que nada está implementado
  prova: docs/05_FLUXOS/billing-flow.md:11 ("gateway ... não existem hoje ... Nada neste arquivo está implementado ainda"), :27 (renovação manual) e :48 (plano anual como item futuro), contra supabase/functions/assinatura-recarga/index.ts:1-19 (recarga com Asaas e períodos com desconto já em produção).
  impacto: o documento principal de faturamento engana quem for mexer na cobrança.
  correcao: reescrever billing-flow.md com o fluxo real (cadastro em /comecar, recarga, aviso do Asaas, devolução e estorno). Deixar a renovação manual como caminho do Console.
  esforco: médio
  depende_de: M-03

- id: M-07
  camada: documentacao
  gravidade: importante
  titulo: billing-flow.md diz carência de 5 dias e que o gerente não altera; o código usa 3 dias e o gerente paga
  prova: docs/05_FLUXOS/billing-flow.md:25-26 ("Apenas o dono pode alterar plano; gerente ... não alterar") e :30 ("5 dias"), contra supabase/schema.sql:133 (carencia_dias DEFAULT 3, que também é a decisão 024) e supabase/functions/assinatura-recarga/index.ts:75 (admin e gerente podem pagar).
  impacto: suporte e dono respondem errado sobre prazo de bloqueio e sobre quem pode pagar.
  correcao: corrigir o doc para 3 dias e para "admin e gerente pagam, só o admin cancela".
  esforco: pequeno
  depende_de: M-06

- id: M-08
  camada: documentacao
  gravidade: importante
  titulo: Os papéis dos documentos não são os do código
  prova: as tabelas de permissão usam dono, gerente, caixa, atendente e cozinha (docs/03_REGRAS_DE_NEGOCIO/CAIXA.md:23, PDV.md:60, e a decisão 008 em memory/decisions.md:65). O código usa admin, gerente, caixa, garcom e plataforma (supabase/functions/_shared/guardaEntrada.ts:31-44 e as policies das migrations). Nenhum documento faz a ponte entre os nomes.
  impacto: permissões são revisadas e configuradas pelo nome errado. M-01 é consequência direta disso.
  correcao: registrar a tabela de equivalência (dono = admin, atendente = garcom) na decisão 008 e no README de 03_REGRAS_DE_NEGOCIO, e usar os nomes do código nas tabelas.
  esforco: pequeno
  depende_de:

- id: M-09
  camada: documentacao
  gravidade: importante
  titulo: Bloqueio total (decisão 024) impede o cliente de pagar sozinho
  prova: memory/decisions.md:84 (bloqueio "total ... sem exceção") e src/components/desktop/AssinaturaBloqueada.jsx:1-4 e 30-33 (troca qualquer rota pelo aviso "Regularize o pagamento com o suporte"), contra a recarga, que só existe em src/features/configuracoes/desktop/MinhaAssinaturaTab.jsx:12 e fica inacessível com o sistema bloqueado.
  impacto: com a venda por Asaas, o cliente bloqueado não consegue pagar pelo sistema e depende do suporte. A Kora perde ou atrasa renovações.
  correcao: decisão do dono. Ou registrar que o bloqueio deixa aberta a tela de pagamento (e mudar AssinaturaBloqueada), ou documentar que a renovação de bloqueado passa pelo suporte.
  esforco: médio
  depende_de: M-03

- id: M-10
  camada: documentacao
  gravidade: importante
  titulo: As formas de pagamento divergem entre cadastro e recarga, sem documento
  prova: src/pages/apex/comecar/EtapaPagamento.jsx:9-14 (Pix, cartão e boleto; "Débito não entra"), contra supabase/functions/assinatura-recarga/index.ts:6-7 (Pix, crédito e débito) e src/features/assinatura/regras/recarga.test.js:24-29 (recarga recusa boleto).
  impacto: o cliente paga de um jeito na entrada e não encontra a mesma forma na renovação, sem explicação.
  correcao: definir e registrar a regra no ASSINATURA.md (M-03). Se for intencional, explicar na tela.
  esforco: pequeno
  depende_de: M-03

- id: M-11
  camada: documentacao
  gravidade: importante
  titulo: Não há instrução de operação para ligar o Asaas, e o .env.example diz que nenhum gateway está ligado
  prova: .env.example:41-42 ("Nenhum gateway real está ligado") e docs/09_BACKLOG/gateway_pagamento.md:3-5 e 12 ("Nenhum gateway foi contratado", "R$ 299, provisório"), contra supabase/functions/_shared/pagamento.ts:10-15 (Asaas escolhido, com PAGAMENTO_PROVEDOR, ASAAS_API_KEY e ASAAS_WEBHOOK_TOKEN) e supabase/functions/cadastro-self-service/index.ts:15 e 109 (aviso em `/aviso`). Nenhum documento diz qual URL de aviso cadastrar no painel do Asaas nem quais segredos publicar.
  impacto: se o aviso não for cadastrado ou ficar errado, pagamento confirmado não dá os dias e estorno não tira os dias. É dinheiro sem acesso, ou acesso sem dinheiro.
  correcao: escrever um runbook de ativação do Asaas (segredos, URL do aviso, deploy das duas funções, teste no sandbox) e corrigir o .env.example e o gateway_pagamento.md.
  esforco: pequeno
  depende_de:

- id: M-12
  camada: documentacao
  gravidade: importante
  titulo: cadastro-de-conta.md diz que criar estabelecimento é só pedido, mas /comecar cria sozinho
  prova: docs/05_FLUXOS/cadastro-de-conta.md:35-43 ("Por que é PEDIDO, e não criação na hora ... quem cria continua sendo o Console"), contra src/app/rotas/apex.jsx:29 e 41 (`/comecar` é o cadastro sozinho) e supabase/functions/cadastro-self-service/index.ts. A tabela de arquivos aponta para caminhos que não existem mais: src/lib/solicitacoes.js, src/lib/console.js e src/components/console/SolicitacoesFila.jsx (linhas 105 e 107).
  impacto: a porta principal de venda está sem documento, e o documento existente afirma o contrário.
  correcao: atualizar o doc com as duas portas (/criar-conta, que é pedido, e /comecar, que paga e cria) e os caminhos atuais.
  esforco: pequeno
  depende_de: M-03

- id: M-13
  camada: documentacao
  gravidade: importante
  titulo: Delivery aparece como "não implementado" no cabeçalho e no índice
  prova: docs/03_REGRAS_DE_NEGOCIO/DELIVERY.md:3-5 ("ainda não implementado ... Nenhum código foi escrito") e docs/03_REGRAS_DE_NEGOCIO/README.md:21, contra o próprio DELIVERY.md:149-270 (aceite automático, WhatsApp, CEP opcional) e as migrations 20261206 a 20261220. A linha 10 ainda diz que a taxa sai "pelo CEP", contra a linha 219 ("CEP não é obrigatório").
  impacto: quem lê acha que o delivery não existe ou que exige CEP.
  correcao: trocar o status para implementado e ajustar o Objetivo.
  esforco: pequeno
  depende_de:

- id: M-14
  camada: documentacao
  gravidade: importante
  titulo: auth-flow.md diz que o login é próprio contra a tabela usuarios
  prova: docs/05_FLUXOS/auth-flow.md:119-123 ("O fluxo acima com Supabase Auth é o modelo-alvo ... Hoje o login é próprio, contra a tabela `usuarios`"), contra src/features/sessao/dados/auth.js:12 (`supabase.auth.signInWithPassword`). Nenhum `from("usuarios")` existe em src.
  impacto: qualquer análise de segurança ou de sessão parte de um modelo errado.
  correcao: reescrever a seção "estado atual": Supabase Auth, usuario@slug.local, tenant no app_metadata, e os tempos de src/utils/session.js.
  esforco: pequeno
  depende_de:

- id: M-15
  camada: documentacao
  gravidade: importante
  titulo: O checklist de NFC-e se contradiz na ordem e está desatualizado em segredos e preenchimento
  prova:
    - docs/NFCE_CHECKLIST_GO_LIVE.md:6 pede seguir "na ordem, cada bloco depende do anterior", e a linha 59 manda fazer o passo 3 antes do 2.
    - as linhas 9-10 e 135 ainda falam em "secrets/Deno.env", mas a linha 51 diz que não há certificado global.
    - as linhas 73-89 pedem preencher tudo à mão ("Não hardcodar" URLs), contra src/features/fiscal/regras/enderecosSefaz.js:1-30 e preenchimentoFiscal.js:1-13, em que o servidor preenche CNPJ, endereço e URLs da Sefaz-RS a partir do certificado.
    - o deploy (linhas 95-102) omite `certificado-fiscal`.
    - há um único CSC por estabelecimento (supabase/functions/certificado-fiscal/index.ts:183-188), mas as linhas 24 e 135 tratam CSC de homologação e de produção como segredos trocáveis.
  impacto: o dia do go-live fiscal segue um roteiro confuso. Pode faltar a função do certificado no ar, e o CSC de produção pode não ser trocado na tela.
  correcao: reescrever as seções 2 a 4 e 6 com o fluxo real (enviar o certificado, conferir o preenchido, informar IE e CSC, e trocar o CSC na tela ao ir para produção) e incluir certificado-fiscal no deploy.
  esforco: pequeno
  depende_de: M-02

- id: M-16
  camada: documentacao
  gravidade: menor
  titulo: Os cabeçalhos das funções fiscais dizem que o certificado vem de Deno.env
  prova: supabase/functions/emitir-nfce/index.ts:20-21, cancelar-nfce/index.ts:17, inutilizar-nfce/index.ts:19 e reenviar-nfce/index.ts:23, contra o import de `carregarCredenciaisDoEmitente` (cofre por estabelecimento, _shared/credenciaisFiscais.ts:2 e 53; reenviar-nfce/index.ts:32).
  impacto: leva a procurar ou criar segredo global que não deve existir.
  correcao: corrigir os comentários para "cofre do estabelecimento (credenciaisFiscais.ts)".
  esforco: pequeno
  depende_de:

- id: M-17
  camada: documentacao
  gravidade: importante
  titulo: O README da raiz descreve um app que não existe mais
  prova: README.md:5-65 (estrutura com src/constants, src/context/AppContext.jsx e src/routes como fonte de rotas), :67-77 (sete rotas) e :91-112 ("Migração para Supabase" com `useLS` e `select("*")`), contra src/features/*, src/app/rotas/ (ADR-015) e CLAUDE.md, que proíbe select *. A linha 83 manda `npm run setup:git -- bonato` e cita scripts/devs.json, que não existe. scripts/setup-git.mjs:22-23 espera nome e e-mail. A linha 113 tem lixo de codificação.
  impacto: quem chega ao projeto aprende a estrutura errada e copia um exemplo inseguro.
  correcao: reescrever o README (stack real, pastas por domínio, npm install, setup:git com nome e e-mail, npm test, npm run lint) e apontar para docs/.
  esforco: pequeno
  depende_de:

- id: M-18
  camada: documentacao
  gravidade: menor
  titulo: apex-institucional.md cita ApexPlanos e os preços da decisão 029, e catalogoDoSite.js ficou sem uso
  prova: docs/05_FLUXOS/apex-institucional.md:51 e 64 ("Preços exibidos são os da decisão 029"), contra src/pages/apex/ (não há ApexPlanos; há ApexPacote.jsx) e src/pages/apex/ApexCriarContaPage.jsx:91 e 255 (usa PACOTE_KORA). src/pages/apex/catalogoDoSite.js:20 (Essencial R$ 149) não é importado por nenhum arquivo.
  impacto: há risco de alguém reajustar o preço no arquivo morto.
  correcao: atualizar o doc para ApexPacote e pacoteKora.js e apagar catalogoDoSite.js em rodada própria.
  esforco: pequeno
  depende_de: M-05

- id: M-19
  camada: documentacao
  gravidade: menor
  titulo: O runbook de ativação manda cadastrar emoji e criar usuário pelo painel de auth
  prova: docs/05_FLUXOS/ativar-novo-estabelecimento.md:45 ("emoji e unidade") e :14 e 20 (SQL e painel de auth), contra o CLAUDE.md (o sistema não tem emoji; decisões 037 e 5.33), o Console com provisionar-estabelecimento e o quadro Falta configurar (src/features/configuracoes/desktop/FaltaConfigurar.jsx), que não aparece no doc.
  impacto: o passo a passo de ativação não bate com as telas.
  correcao: refazer o runbook com Console e /comecar, sem emoji, e citar o quadro Falta configurar.
  esforco: pequeno
  depende_de: M-01

- id: M-20
  camada: documentacao
  gravidade: menor
  titulo: A decisão 037 diz "linha de base só encolhe", mas a regra hoje é zero
  prova: memory/decisions.md:97 ("O guard ... trava o número (118 em 58 arquivos) e a linha de base só encolhe"), contra o CLAUDE.md, seção de emoji ("exige zero ... desde então não há linha de base").
  impacto: nenhum no uso, só leitura enganosa.
  correcao: acrescentar à 037 que a contagem chegou a zero na rodada 5.33.
  esforco: pequeno
  depende_de:

- id: M-21
  camada: documentacao
  gravidade: menor
  titulo: Números duplicados e decisão 018 desatualizada em memory/decisions.md
  prova: memory/decisions.md:75-76 e 85-86 (026 e 027 aparecem duas vezes) e :79 (a 018 ainda fala em "compatibilidade com o Tailwind", que o CLAUDE.md diz que o projeto não usa).
  impacto: referências cruzadas como "ver 026" ficam ambíguas.
  correcao: juntar as duplicatas e anotar na 018 que ela foi realizada pela 023, sem Tailwind.
  esforco: pequeno
  depende_de:

- id: M-22
  camada: documentacao
  gravidade: menor
  titulo: A regra de assinatura mora em supabase/functions/_shared, e features/assinatura/regras só tem testes
  prova: src/features/assinatura/regras/ tem só cancelamento.test.js, creditoRecarga.test.js e recarga.test.js, que importam de supabase/functions/_shared/ (cancelamento.test.js:2). O CLAUDE.md, em Organização por domínio, diz que `regras/` tem as funções puras.
  impacto: quem procura a regra no lugar documentado não a encontra.
  correcao: documentar a exceção no ADR-015 (regra compartilhada com a função de borda fica em _shared) ou mover a regra para um .js puro em regras/, como já é feito com pacoteKora.js.
  esforco: pequeno
  depende_de:

O que está bom e não precisa mexer:
- Os cabeçalhos de 01_ARQUITETURA/overview.md, tech-stack.md e onboarding-flow.md avisam com clareza o que é modelo-alvo (ADR-004).
- DELIVERY.md, abaixo do cabeçalho, está detalhado e bate com as migrations de dezembro (CEP opcional, aceite automático, WhatsApp por link).
- PDV.md, na parte de grupos de escolha (soma, maior, média), está atual e preciso.
- Os cabeçalhos de assinatura-recarga e cadastro-self-service descrevem com fidelidade ações, segurança e deploy.
- O README do Kora Printer e o da Ponte têm instruções de build e publicação que batem com package.json, versao.json e main.js.
- Os READMEs do bot e do android-garcom são coerentes com o que existe na pasta.
- scripts/setup-git.mjs liga .githooks (pre-push das notas), como o CLAUDE.md exige.
- As decisões 040 e 041 estão registradas, e as notas de atualização vão até 2026-12-07.