# Revisão do sistema por camadas, dezembro de 2026

Feita em 2026-12-07 sobre o commit `d3b56db6`, seguindo `docs/09_BACKLOG/plano_revisao_por_camadas.md`.
Nove frentes rodaram em paralelo, só com leitura. No banco de produção, todas as consultas foram
`read_only`. Os relatórios completos de cada frente estão em `frentes/`.

## Resumo para o dono

As frentes levantaram 170 achados: 20 críticos, 80 importantes e 70 menores. Juntando os repetidos
(o mesmo problema achado por duas ou três frentes), sobram 16 problemas críticos. Conferi de novo
cada um deles, no banco e no código. Todos se confirmaram, e dois foram reclassificados (ver
"Descartado ou reclassificado").

**O que mais preocupa, em português simples:**

1. **Três portas abertas no banco, todas de correção pequena.** As comandas arquivadas podem ser
   lidas por funcionário de outro estabelecimento. Existe em produção uma função, sem login, que
   responde se a senha de qualquer conta está certa, inclusive a da plataforma. E a senha de gerente
   pode ser adivinhada por um garçom sem limite de tentativas. As três nasceram de código que foi
   para produção sem passar pelo repositório.
2. **Quatro funções do servidor estão com o código de julho.** As correções de segurança de
   setembro (CORS por origem, mensagens de erro) nunca foram publicadas nelas, e a variável
   `ORIGENS_PERMITIDAS` não existe em produção.
3. **Venda pode ficar pela metade.** A venda é gravada em três passos soltos. Se a internet cai no
   meio, sobra venda sem itens ou sem pagamento, sem aviso. E o tempo real escuta uma tabela que
   não recebe mais venda: o fechamento feito em outro aparelho não enxerga essas vendas.
4. **A fila sem internet pode estragar dado.** O reenvio de comanda grava a lista inteira de itens
   por cima do que outro aparelho lançou, e duas abas abertas sobrescrevem a fila uma da outra.
5. **Não há backup do banco.** O projeto está no plano grátis do Supabase, que não tem backup diário
   nem recuperação por ponto no tempo. Isso é decisão de custo, sua.
6. **O Kora Printer confia em qualquer aparelho da rede.** Um celular ou computador no Wi-Fi do
   salão (que muitas vezes é o Wi-Fi dos clientes) pode se passar pelo Kora Printer e receber o
   token da casa, que é um só e não pode ser trocado.
7. **Antes de ligar a NFC-e:** a nota ignora desconto e taxa de serviço (sai com valor diferente do
   pago), a mesma venda pode ganhar duas notas, e uma nota que não sai trava a fila sem internet.
   Hoje a NFC-e está desligada (falta IE e CSC), então isso bloqueia o dia de ligar, não a operação
   de agora.

**O que está bom** (lista completa no fim): todas as 72 tabelas têm RLS; o isolamento entre
estabelecimentos nas tabelas de operação está certo; as 75 funções `SECURITY DEFINER` têm
`search_path` fixo e guarda `IS NOT TRUE`; certificado, senha e CSC estão no Vault; o pedido de
delivery é recalculado no servidor; o Kora Printer está bem fechado por dentro.

**Decisões que só você pode tomar** (detalhes na Onda 0):

- autorizar a migration de segurança e a publicação das funções;
- backup e plano pago do Supabase (cerca de US$ 25 por mês), ou o backup gratuito por GitHub Actions;
- plano da Vercel (o Hobby proíbe uso comercial);
- servidor de e-mail próprio para a confirmação de cadastro (o de teste manda 2 e-mails por hora).

## Como ler a nota

Nota = gravidade (crítico 9, importante 3, menor 1) vezes alcance (todos os estabelecimentos 3,
alguns 2, caso raro 1), dividido pelo esforço (pequeno 1, médio 2, grande 4). Ids entre parênteses
são os das frentes: B banco, S servidor, D dados e estado, R regras, T telas, P programas locais,
I infra, X segurança, M documentação.

## Críticos confirmados

Conferidos por mim, com a prova na mão, em 2026-12-07.

| Nota | Problema | Ids | Prova conferida | Esforço |
|---|---|---|---|---|
| 27 | Comandas arquivadas legíveis por qualquer usuário logado, de qualquer estabelecimento | B-01, X-01 | `pg_policies`: só `comandas_arquivadas_leitura` (PERMISSIVE, `auth.role() = 'authenticated'`) e a de DELETE; nenhuma RESTRICTIVE por tenant | pequeno |
| 27 | Função pública responde, sem login, se a senha de qualquer e-mail está certa | B-02, X-03 | `registrar_tentativa_login` existe, é executável por `anon`, compara `crypt()` em `auth.users` antes do bloqueio; não está em nenhuma migration da main | pequeno |
| 27 | Senha de gerente sem limite de tentativas, adivinhável por garçom | B-03, X-02 | `verificar_senha_admin` em produção é STABLE e não usa `senha_admin_tentativas`; a 20260802 tinha o contador | pequeno |
| 27 | Quatro funções de borda com código de julho, e CORS liberado para qualquer site | I-02, S-02, I-08 | API de gestão: manage-user, provisionar-estabelecimento, importar-dados e ler-cardapio-ia publicadas em 2026-07-30; `ORIGENS_PERMITIDAS` fora da lista de segredos | pequeno |
| 18 | Conta sem estabelecimento (cadastro público) avança a numeração de NFC-e de outro | S-01, B-07 | `proximo_numero_nfce` usa `IF NOT (... OR ...)`, que vira NULL e não dispara; executável por `authenticated` | pequeno |
| 18 | Nota fiscal que não sai trava a fila sem internet inteira (vale quando a NFC-e for ligada) | D-03 | `useDrenoFilaOffline.js:63-75` devolve "fetch failed" de propósito, e `fila.js:77` para no primeiro erro de rede | pequeno |
| 13,5 | Desativar funcionário não corta o acesso ao banco | X-04 | `custom_access_token_hook` não lê `active`; nenhuma policy confere | médio |
| 13,5 | Tempo real das vendas escuta `sales`, que não recebe venda; fechamento em outro aparelho sai errado | D-02, R-02, B-10 | `gm_transmitir` está em `sales` e não em `vendas`; `caixa/dados/vendas.js:47-48` assina `sales` | médio |
| 13,5 | Venda gravada em três passos soltos; queda de rede deixa venda sem itens ou pagamento, em silêncio | D-01, R-03, B-11 | `caixa/regras/vendas.js:275-296`; no reenvio, `jaExistia` não regrava as filhas | médio |
| 13,5 | Reenvio offline de comanda grava a lista inteira de itens por cima do que outro aparelho lançou | D-05 | `useDrenoFilaOffline.js:32-35` faz update comum com `changes.items` inteiro | médio |
| 13,5 | Banco sem backup e sem recuperação por ponto no tempo | I-01 | `GET /database/backups`: `pitr_enabled:false`, `backups:[]` | médio, decisão de custo |
| 9 | Duas abas no mesmo computador sobrescrevem a fila offline e drenam a mesma operação duas vezes | D-04 | `storageIdb.js:286-290` grava o espelho inteiro da aba; trava só por aba | médio |
| 9 | Kora Garçom aceita qualquer anúncio da rede com o id certo e entrega o token a quem anunciou; token único, em texto aberto, sem troca | P-01, P-02 | `Descoberta.java:101-111` aceita o pacote sem conferir origem; `ponte/servidor.js:148` e `:578` | médio |
| 9 | NFC-e ignora desconto, acréscimo e taxa de serviço; nota sai com valor diferente do pago | R-01 | `nfceVenda.js` não monta `vDesc`; `nfceXml.js` grava `vOutro` sempre 0 | médio |

## Importantes, da maior nota para a menor

Conferi por amostra 13 dos 80 importantes (B-05, B-06, B-08, B-09, B-13, R-10, X-05, I-04, I-09,
I-10, M-01, M-02, S-04), e todos se confirmaram. Os outros entram com a prova da frente e são
conferidos de novo no começo da rodada que os corrigir.

| Nota | Problema | Ids | Esforço |
|---|---|---|---|
| 9 | Trava de tentativas de login no servidor quebrada: a tabela tem `email` e as funções procuram `chave` | B-05, X-07 | pequeno |
| 9 | Avaliação pública de cliente sem nenhum limite: um robô derruba a nota de qualquer estabelecimento | B-12 | pequeno |
| 9 | Excluir funcionário deixa a conta de acesso viva e mostra erro (5 contas órfãs em produção) | X-05 | pequeno |
| 9 | Aviso do Asaas responde "ok" mesmo quando o crédito dos dias falha, e a mensalidade recorrente não tem outro caminho | S-06 | pequeno |
| 9 | Crédito da assinatura não confere se o valor pago bate com a cobrança | R-10 | pequeno |
| 9 | Teto diário da IA de cardápio libera sem limite em qualquer erro de contagem; Jarvas sem teto global | S-10, I-11 | pequeno |
| 9 | Lançamento financeiro da venda (inclusive fiado) duplica no reenvio | D-06 | pequeno |
| 9 | Fila não sobe quando a internet do provedor volta sem o computador ter caído | D-07 | pequeno |
| 9 | Abrir sem internet com o token vencido desliga o modo offline | D-08 | pequeno |
| 9 | Comandas e cozinha não releem depois de uma queda do tempo real | D-11 | pequeno |
| 9 | Caixa aberto e fundo de troco não sincronizam entre aparelhos e começam como "aberto" | D-12 | pequeno |
| 9 | Erro na carga inicial vai só para o console, sem aviso na tela | D-13 | pequeno |
| 9 | Fechamento aceita confirmar sem contar e sem justificar a diferença (o CAIXA.md exige) | R-05 | pequeno |
| 9 | Desconto em reais aplicado e depois item removido pode zerar a conta | R-06 | pequeno |
| 9 | Taxa de serviço fixa em 10% no código | R-09 | pequeno |
| 9 | No Palm, o número da comanda some atrás de reticências | T-02 | pequeno |
| 9 | Janelas abertas por portal aparecem em fonte Times | T-03 | pequeno |
| 9 | Área Admin deixa salvar depois de falhar a leitura e pode apagar fornecedores e fichas | T-04 | pequeno |
| 9 | Comanda livre quase ilegível (contraste 2,44:1) e "clique para abrir" só com mouse | T-06 | pequeno |
| 9 | Main não exige CI verde, e a Vercel sobe produção em paralelo com o CI | I-04 | pequeno |
| 9 | E-mail de confirmação pelo servidor de teste do Supabase, 2 por hora | I-09 | pequeno, decisão |
| 9 | Cadastro público sem captcha | I-10 | pequeno |
| 9 | Projeto no plano grátis do Supabase e da Vercel com cobrança ligada | I-12 | pequeno, decisão |
| 9 | Sem roteiro para voltar uma versão ruim | I-13 | pequeno |
| 9 | Alerta do Sentry e monitor de queda não comprovados | I-07 | pequeno, conferência do dono |
| 9 | Tempo real no modo mais caro (etapa 2 do Broadcast) | I-14 | pequeno, já com o dono |
| 6 | Mesma venda pode ganhar duas NFC-e (sem índice único) | B-09, S-04 | pequeno |
| 6 | Qualquer papel, inclusive garçom, grava e altera registro de NFC-e | B-13, X-11 | pequeno |
| 6 | Fila de reenvio de NFC-e trava atrás de notas sem XML | S-08 | pequeno |
| 6 | Inutilizar aceita faixa sem teto e números ainda não usados | S-09 | pequeno |
| 6 | Preço do item do pedido pelo celular vem do celular e o caixa grava como veio | P-03 | pequeno |
| 6 | Fila de impressão desiste depois de 2 minutos e meio e não imprime quando a impressora volta | P-06 | pequeno |
| 6 | Kora Printer não libera o firewall para o celular do garçom | P-08 | pequeno |
| 6 | Ponte travada não é religada, e a tela promete que é | P-09 | pequeno |
| 4,5 | Caixa altera valor de venda, pagamento e fechamento já gravados, sem rastro | B-08, X-08 | médio |
| 4,5 | Produção tem objetos de um ramo não mesclado; o repositório não reproduz o banco; não há registro de migrations aplicadas | B-04, X-16, I-03, B-20 | médio |
| 4,5 | Garçom lê o cadastro completo de clientes (CPF, telefone, endereço) | X-09 | médio |
| 4,5 | Clicar "pagar" duas vezes cria duas cobranças no Asaas | S-05 | médio |
| 4,5 | Dois aparelhos podem abrir a mesma comanda | D-09 | médio |
| 4,5 | Carga de 90 dias de vendas sem paginação, cai na tabela antiga em erro | D-10, R-04 | médio |
| 4,5 | Cancelar venda fechada não devolve estoque nem cancela a NFC-e | R-07 | médio |
| 4,5 | Dinheiro com ponto ("R$ 6.00") no Palm e em 21 telas, inclusive no fechamento | T-01, R-13 | médio |
| 4,5 | 83 botões só de ícone sem nome para leitor de tela | T-05 | médio |
| 4,5 | Prévias da Vercel usam o banco de produção | I-05 | médio |
| 4,5 | Falha em função de borda não chega a ninguém | I-06 | médio |
| 3 | Endereço "pautas" no cadastro dá acesso às pautas internas da Kora | B-06, X-06 | pequeno |
| 3 | Conta de funcionário existente paga cadastro novo e o estabelecimento nasce sem administrador | S-07 | pequeno |
| 3 | Runbook manda criar o dono com papel "dono", que não existe | M-01 | pequeno |
| 3 | Checklist manda agendar o reenviar-nfce, que recusa chamada sem usuário | M-02 | médio |
| 3 | NFC-e montada com itens e CPF do corpo, sem conferir com a venda gravada | S-03 | médio |
| 3 | Fuso do estabelecimento vem de três fontes diferentes | R-08 | médio |
| 3 | Kora Printer falso pode mandar o app abrir qualquer site | P-04 | médio |
| 3 | Pedido do celular sem internet só imprime com a aba do sistema aberta, mas o Palm diz que já vai sair | P-05 | médio |
| 3 | Impressora do Windows desligada aparece como "impresso" | P-07 | médio |
| 1,5 a 3 | Documentação desatualizada: assinatura sem regra escrita, decisões de 05 e 06/12 sem registro, decisões superadas como "Ativa", billing-flow, papéis, bloqueio total contra recarga, formas de pagamento, Asaas, cadastro, delivery, auth-flow, checklist NFC-e, README | M-03 a M-17 | pequeno a médio |

Os 70 menores estão nos relatórios das frentes. Os que entram no plano estão na Onda 2.

## Descartado ou reclassificado

- **`set_contingencia_fiscal` executável por `anon`** (visto na conferência): descartado como risco.
  Sem login, `tenant_atual_id()` é nulo e o UPDATE não acha linha. Continua valendo o X-11 (qualquer
  papel logado liga a contingência), que é menor.
- **M-01 e M-02, de crítico para importante.** São documentos errados. O M-01 não afeta o cadastro
  pelo site, que cria o administrador certo; só quem seguir o roteiro manual. O M-02 descreve um
  agendamento que ainda não existe.
- **D-03 e R-01 ficam críticos, mas sem efeito hoje.** A NFC-e está desligada em todos os
  estabelecimentos. Eles viram condição para ligar a nota fiscal.
- **B-14 e X-15** (tabelas sem a RESTRICTIVE do padrão): hoje nenhum vazamento, porque cada policy
  permissiva filtra o estabelecimento. Ficam como menor, na Onda 2, com guarda na suíte.
- **B-17** (filhas sem FK composta): zero linhas divergentes em produção. Fica anotado.

## Contexto informado pelo dono depois da revisão

Em 2026-12-07 o dono informou que os estabelecimentos de hoje são fictícios: o sistema está em
teste, sem cliente real. Isso muda a urgência, não a lista:

- Nenhum dado real vazou nem pode vazar agora. Os achados de isolamento e de senha continuam
  críticos, porque o primeiro cliente real chega com eles abertos se não forem corrigidos antes.
- Backup, plano pago do Supabase, plano da Vercel e e-mail próprio saem da Onda 0 e viram
  condição para o primeiro cliente real (ver "Antes do primeiro cliente real"). Pela regra de custo,
  nada pago antes disso.
- Migration e publicação em produção têm risco menor enquanto os dados são de teste, então a Onda 0
  pode andar mais rápido, ainda com a autorização do dono a cada passo.

## Plano de execução proposto

Cada rodada é um PR com CI verde e merge, na ordem. Onde há migration ou publicação de função,
paro e peço sua autorização antes de mexer em produção.

### Onda 0, agora

| Rodada | O que muda para quem usa | Achados | Pronto quando | Precisa de |
|---|---|---|---|---|
| 0.1 Trancar o banco | Nenhum estabelecimento vê nada do outro; senha de gerente e de login com limite de verdade; funcionário desativado perde o acesso na hora | B-01, B-02, B-03, B-05, B-06, B-07, X-04, B-13, B-09 | guarda de SQL novo na suíte para cada um; consulta em produção mostrando a policy, a função apagada, o contador e o índice | migration em produção (sua autorização) |
| 0.2 Funções de servidor em dia | Nada visível; o servidor só aceita chamada do próprio sistema | I-02, S-02, I-08 | data de publicação de hoje nas quatro; `ORIGENS_PERMITIDAS` criada; teste de CORS com origem de fora recusada | publicação de função e segredo novo (sua autorização) |
| 0.3 Venda inteira ou nada | Venda nunca fica pela metade; fechamento vê as vendas de todos os aparelhos | D-01, D-02, R-02, B-10, D-10, R-04 | RPC única com teste de queda no meio; fechamento relê a sessão do banco; tempo real em `vendas` | migration em produção |
| 0.4 Fila sem internet segura | Comanda lançada em dois aparelhos não perde item; duas abas não duplicam | D-05, D-04, D-06, D-07 | testes de componente para cada caso, inclusive duas abas | nada além do merge |
| 0.5 Kora Printer e Garçom na rede | Só o Kora Printer pareado de verdade fala com o celular; token trocável | P-01, P-02, P-04, P-03 | teste de anúncio falso recusado; Kora Printer e APK novos compilados no CI | publicar versão nova do Printer e do APK |

### Antes do primeiro cliente real (condição, não data)

Movido da Onda 0 porque hoje os dados são de teste.

- **Backup** (I-01): plano Pro do Supabase (cerca de US$ 25 por mês, backup diário de 7 dias) ou
  cópia diária gratuita por GitHub Actions, com uma restauração testada.
- **Planos** (I-12): Vercel Pro, porque o Hobby proíbe uso comercial, e o plano do Supabase.
- **E-mail próprio** (I-09): o servidor de teste manda 2 e-mails por hora; há opção gratuita com
  limite maior.
- **Captcha no cadastro** (I-10), alerta do Sentry e monitor de queda conferidos (I-07).

### Onda 1, esta semana

Agrupada por camada, para não abrir o mesmo arquivo três vezes.

- **Cobrança:** S-06, R-10, S-05, S-07.
- **Caixa e PDV:** R-05, R-06, R-09, R-11, R-12, T-01 com R-13, D-11, D-12, D-13, D-08, D-09.
- **Telas:** T-02, T-03, T-04, T-06, T-05.
- **Segurança fina:** X-05, B-08 com X-08, X-09, B-12, S-10 com I-11, X-12 com B-21.
- **Infra:** I-04 (exigir CI verde na main), I-13 (roteiro de volta), I-06, I-10 (captcha Turnstile,
  gratuito), I-09 e I-07 (conferência e decisão suas).
- **Kora Printer:** P-06, P-08, P-09.

### Antes de ligar a NFC-e (condição, não data)

R-01, D-03, S-03, S-04 com B-09, S-08, S-09, R-07, M-02, M-15. Nenhuma nota fiscal deve ser ligada
em estabelecimento algum antes desta rodada.

### Onda 2, próximas semanas

- Guarda de divergência entre produção e repositório (B-04, X-16, I-03, B-20) e decisão sobre o ramo
  `claude/reorganizar-estrutura-pastas-y6itr8`, que é de onde vieram as funções só de produção.
- RESTRICTIVE em todas as tabelas com `tenant_id` e guarda na suíte (B-14, X-15).
- Fuso único do estabelecimento (R-08), P-05, P-07, prévias com banco próprio (I-05, depende de custo).
- Documentação (M-03 a M-17) numa rodada só.
- Menores de esforço pequeno das frentes.

### Fica anotado

B-17, B-19, R-14, R-16 e os menores de esforço grande, para quando houver motivo.

## O que está bom e não precisa mexer

- **Banco:** as 72 tabelas com RLS; nenhuma policy com `USING true`; tabelas de operação com
  RESTRICTIVE por tenant e trava de assinatura; DELETE recusado em vendas e lançamentos;
  `tenant_atual_id()` valida o formato e devolve nulo; 75 funções `SECURITY DEFINER` com
  `search_path` fixo e guarda `IS NOT TRUE`; dinheiro em `numeric` com escala.
- **Credenciais:** certificado, senha e CSC no Vault; o front só expõe URL, chave anon, DSN do
  Sentry e chaves de recurso; Sentry com coleta desligada e PII mascarada.
- **Servidor:** as 12 funções conferem o usuário, o papel e o `active` no servidor e nunca tiram o
  estabelecimento do corpo; manage-user confere o estabelecimento do alvo.
- **Front:** a fronteira da camada `dados/` vale de verdade; baixa de estoque e emissão no reenvio
  são idempotentes.
- **Regras:** `round2` único, troco e divisão em centavos; pedido de delivery recalculado inteiro no
  servidor; preço da assinatura num lugar só, crédito idempotente.
- **Telas:** a auditoria em 360, 390 e 412px mediu 99 telas sem estouro nem alvo pequeno; toda
  exclusão pede confirmação.
- **Programas locais:** Electron fechado (contextIsolation, sandbox, CSP); rotas de gestão da Ponte
  com filtro de IP, Host e Origin; atualizador com SHA-256 conferido.
- **Infra:** CI com lint, testes e build; CodeQL; Dependabot; cabeçalhos de segurança completos no
  `vercel.json`.
- **Público:** cardápio, pedidos e feedback expõem o mínimo; cadastro exige confirmação de e-mail;
  formulários de lead com limite.
