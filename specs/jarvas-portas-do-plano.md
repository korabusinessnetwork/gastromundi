# Rodada 222: as portas do Jarvas pelo plano, com o módulo, a permissão Jarvas e o limite do plano conferidos no banco e na função de borda

## 1. Escopo
Frente das portas do Jarvas econômico (decisão 053 de `memory/decisions.md`; achado S-1 do
`docs/09_BACKLOG/raio-x-jarvas-2026-12-20.md`: o módulo jarvas do plano não era conferido em lugar nenhum).
Roda em paralelo com a rodada 217, que faz o painel com as perguntas prontas e lê as duas funções novas
desta rodada pelo contrato da seção 5.

Para quem usa:

- **Só quem tem o Jarvas no plano pergunta.** O Avançado e o Completo passam a ter o plano forte de IA, com
  50 perguntas livres por dia; o Básico, o Simples, o Médio e o Alto ficam sem o Jarvas (0 perguntas e sem o
  módulo). Quem está num plano sem o Jarvas lê "O plano do estabelecimento não inclui o Jarvas." e a
  pergunta do dia não é gasta.
- **Só quem tem a permissão Jarvas pergunta.** O gerente com a permissão Jarvas desligada em
  Configurações, Usuários, lê "Seu usuário não tem a permissão Jarvas. O administrador libera em
  Configurações, Usuários." em vez de receber a resposta da IA. A permissão é a mesma que o app mostra: a
  da pessoa, senão a do cargo no estabelecimento, senão o padrão do cargo.
- **Recusa nunca gasta pergunta.** Plano sem o Jarvas, mensalidade bloqueada, cargo fora da gerência e
  pessoa sem a permissão são recusados antes de contar. Com a mensalidade bloqueada, a frase diz onde
  regularizar, como no resto do app (seção 16).
- **A tela de Usuários diz o que a permissão Jarvas libera**: conversar com o Jarvas e cadastrar o cardápio
  pelo PDF, para gerente e administrador (seção 16). Antes dizia só o cardápio, e quem desligava a chave para
  impedir a importação tirava a conversa sem saber.
- **O painel sabe quantas restam sem gastar nenhuma** (`jarvas_perguntas_restantes`) e conta o que resolveu
  sem a IA (`jarvas_contar_uso_do_painel`): o menu, a sugestão e a recusa, só com o código da pergunta
  pronta, nunca o texto.
- **Para quem pode, nada muda**: o mesmo caminho, a mesma resposta, e o pedido à IA continua byte a byte
  igual (a medida do pedido pelo roteiro de avaliação sai idêntica à da `main`, seção 8, critério 13).

Por dentro:

- Um CHECK de 0 a 200 perguntas por dia em `planos.jarvas_perguntas_dia`, contra erro de digitação num
  plano.
- Uma conferência única das portas no banco, `jarvas_portas_do_login()`, usada pelo consumo, pelas
  perguntas que restam e pela contagem do painel.
- A função de borda `jarvas-assistente` confere, além do cargo, o módulo jarvas do plano e a permissão
  Jarvas efetiva antes de gastar a pergunta e de chamar a IA, com a frase de cada recusa.
- A medição de tempo do retrato do negócio e do relatório de vendas com um ano de volume sintético, num
  banco local (seção 7), com o limite de período recomendado para o menu da 217.

## 2. Fora de escopo
- **A tela.** O painel, o sino, "Restam N perguntas livres hoje", o menu e a gravação da contagem pelo
  aparelho são da rodada 217, que trata as duas funções novas como ausentes até esta rodada entrar.
- **O retrato do negócio e a `jarvas_contar_uso`** (rodada 221): não mudaram. A contagem do painel chama a
  `jarvas_contar_uso` por dentro.
- **A regra de RLS das vendas** (seção 7): a medição achou a causa da lentidão e a correção possível, mas
  mudar RLS é outra rodada, com revisão de segurança e decisão do dono.
- **O plano simples de IA, de 10 perguntas**: fica pronto para um plano ou adicional futuro (o CHECK aceita
  10), sem plano nenhum com 10 agora. O plano de assinatura chamado Simples (`codigo simples`) não tem nada a
  ver com ele e fica sem o Jarvas.
- **Limite por pessoa e por minuto**: continuam para depois (desenho do Jarvas econômico).
- **Publicar a função e aplicar a migration**: passos do dono depois da integração (seção 10).
- Delivery, notas de atualização, backlog, `docs/03_REGRAS_DE_NEGOCIO/JARVAS.md` e o resto de `memory/`.

## 3. Origem e decisões que este item honra
- **Decisão do dono de 2026-12-20 (decisão 053):** plano forte de IA com 50 perguntas livres por dia no
  Avançado e no Completo; os outros planos sem o Jarvas (0 perguntas, sem o módulo); o limite vem de
  `planos.jarvas_perguntas_dia`, nunca fixo no código; só quem tem a permissão Jarvas pergunta; contagem por
  estabelecimento e por dia, sem o texto da pergunta.
- **Estado de produção lido em 2026-12-21, só leitura:** os 6 planos (`basico`, `simples`, `medio`, `alto`,
  `avancado`, `completo`) com 30; `planos_modulos` com o módulo jarvas só no `avancado`.
- **Decisões tomadas nesta rodada:**
  1. **O cargo de gerência entra nas portas do banco.** A tarefa listou o módulo, a mensalidade e a
     permissão; a função de borda continua exigindo administrador ou gerente (`PAPEIS_GERENCIA`), e o
     caixa pode receber a permissão Jarvas em Configurações, Usuários. Sem o cargo no banco, as perguntas
     que restam diriam "liberado" para um caixa que a função de borda recusa, e o caixa continuaria
     podendo gastar a pergunta do dia chamando o consumo direto. Motivo `cargo`, frase "Só o administrador
     ou o gerente conversam com o Jarvas.", no padrão da 218 ("Só o administrador ou o gerente cadastram o
     cardápio pelo Jarvas.").
  2. **A mensalidade também no consumo**, não só nas perguntas que restam: o retrato já recusava com a
     mensalidade bloqueada, depois de a pergunta ter sido contada e devolvida. Agora não chega a contar, e
     o "liberado" das perguntas que restam diz sempre se a pergunta passa.
  3. **Na recusa das portas o consumo devolve `limite: 0`.** A função de borda publicada hoje só lê
     `sem_estabelecimento` e o limite; com 0 ela diz "O plano do estabelecimento não inclui perguntas ao
     Jarvas.", e nunca "já fez as 50 perguntas de hoje", na janela entre a migration e a função nova.
  4. **A função de borda confere as portas por conta própria**, com o que já existe em produção
     (`tenant_atual_tem_modulo('jarvas')`, `role_permissions` e `users.permissions`), e não pelo consumo do
     banco. Assim a porta fecha mesmo com o banco sem a 20270222, e o consumo confere de novo ao contar.
     Leitura que falha não libera (503, sem gastar a pergunta, e a equipe é avisada pelo intervalo das
     leituras). As frases são as mesmas nos dois lados, e o guard da migration cobra isso.
  5. **Recusa das portas responde 403**, não 429: é falta de acesso, não limite.
  6. **Teto da contagem do painel: 5000 por estabelecimento, por dia, em cada contador** (menu, sugestão e
     recusa). O uso pesado do desenho é de 100 perguntas por dia; 5000 é 50 vezes isso. No teto a contagem
     para em silêncio (o painel nunca recebe erro por causa de uma métrica), com a linha do dia travada
     (`FOR UPDATE`) para duas contagens ao mesmo tempo não passarem as duas. O código de cada pergunta pronta
     fica limitado junto, porque só sobe com o menu e a sugestão (e a 221 já segura 200 códigos por dia).
  7. **Menu sem código passa**, como na 221; a recusa nunca leva código; código só no formato do catálogo
     (`^[a-z][a-z0-9_]{0,59}$`).
  8. **Os planos mudam pelo código**, sem apagar o módulo jarvas de outro plano (nenhum tem em produção).
     O `DEFAULT 30` da coluna ficou (seção 12).
  9. **A medição é um script à parte** (`scripts/medir-tempo-do-retrato.sh`), fora do `rodar.sh`: montar
     um ano de vendas e medir leva uns 4 minutos e deixaria a suíte de cenários lenta.

## 4. Arquivos afetados
- `supabase/migrations/20270222_jarvas_portas_do_plano.sql` (novo): planos, CHECK, as portas, o consumo, as
  perguntas que restam e a contagem do painel; termina com `vigia_aceitar('20270222_jarvas_portas_do_plano')`.
- `scripts/cenarios-banco/113-jarvas-portas-do-plano.sql` (novo): 73 conferências (65 da construção, 1 do
  ajuste 1 e 7 do ajuste da revisão, o bloco 7 do voltar atrás).
- `scripts/cenarios-banco/rodar.sh`: só a 20270222 na lista de reaplicação.
- `supabase/schema.sql`: o CHECK nomeado em `planos` e as quatro funções no índice de funções.
- `supabase/functions/_shared/guardaEntrada.ts`: as frases das portas, `permissaoJarvasEfetiva`,
  `decidirPortasDoJarvas` e `CARGOS_COM_JARVAS_POR_PADRAO`.
- `supabase/functions/_shared/limiteJarvas.ts`: só `decidirCotaJarvas`, com a frase de cada motivo das
  portas.
- `supabase/functions/jarvas-assistente/index.ts`: `permissions` no select do cadastro e as portas depois
  do cargo. Esta rodada não publica a função.
- `src/features/jarvas/regras/portasDoJarvas.test.js` (novo): as regras e a fiação da função de borda.
- `src/lib/jarvasPortasDoPlanoSqlGuard.test.js` (novo): o guard da migration.
- `scripts/medir-tempo-do-retrato.sh` (novo): a medição de tempo.
- `src/constants/roles.js` e `src/constants/roles.test.js`: só a descrição da permissão Jarvas na tela de
  Usuários (ajuste da revisão, seção 16).
- `supabase/functions/_shared/pacoteKora.js`: só o comentário sobre o Completo (ajuste da revisão).
- `specs/jarvas-portas-do-plano.md`: este arquivo.

## 5. Contrato com a rodada 217
As duas funções existem só depois desta migration; até lá a 217 as trata como ausentes (`PGRST202` ou
`42883`). Ambas tiram o estabelecimento do login (`tenant_atual_id()`) e o dia de Brasília
(`(now() AT TIME ZONE 'America/Sao_Paulo')::date`, o mesmo do consumo), nunca de parâmetro.

**`public.jarvas_perguntas_restantes() RETURNS jsonb`**, só para `authenticated` (nem `anon` nem
`service_role`, ajuste 1), só lê:

```json
{ "liberado": true, "limite": 50, "usadas": 2, "restantes": 48, "motivo": null }
```

- `liberado` é `false` quando o plano não tem o módulo, a mensalidade bloqueia, a pessoa não tem cadastro
  ativo no estabelecimento, não é administrador ou gerente, ou não tem a permissão Jarvas. Aí `limite`,
  `usadas` e `restantes` vêm 0 e `motivo` traz a frase de tela:
  - sem estabelecimento: "O assistente só responde dentro de um estabelecimento."
  - plano sem o Jarvas: "O plano do estabelecimento não inclui o Jarvas."
  - mensalidade: "O estabelecimento está bloqueado pela mensalidade. O dono ou o gerente pode regularizar em
    Configurações, Minha assinatura." (ajuste da revisão; antes, só a primeira frase)
  - cargo: "Só o administrador ou o gerente conversam com o Jarvas."
  - sem cadastro ativo ou sem a permissão: "Seu usuário não tem a permissão Jarvas. O administrador libera
    em Configurações, Usuários."
- Com `liberado` `true`, `motivo` é `null`, `limite` é o do plano, `usadas` é a contagem do dia do
  estabelecimento e `restantes` é `limite - usadas`, nunca negativo (o limite baixado no meio do dia abaixo
  do usado dá 0). Restantes 0 com `liberado` `true` quer dizer que as perguntas livres do dia acabaram; o
  menu continua.

**`public.jarvas_contar_uso_do_painel(p_canal text, p_pergunta text DEFAULT NULL) RETURNS void`**, só para
`authenticated` (nem `anon` nem `service_role`, ajuste 1):

- `p_canal`: `menu`, `sugestao` ou `recusa`. `ia` e os tokens são só do servidor. Outro canal: erro
  `22023`.
- `p_pergunta`: o id do catálogo (`^[a-z][a-z0-9_]{0,59}$`, espaços das pontas tirados), só com `menu` e
  `sugestao`; vazio vale como sem id. Fora disso: erro `22023` "A contagem guarda só o código da pergunta
  pronta, nunca o texto da pergunta."
- Porta fechada: erro `42501` com a mesma frase do `motivo` acima.
- No teto de 5000 do contador no dia, não conta e não dá erro.
- Grava pela `jarvas_contar_uso` (20270221), na `jarvas_contagem_de_uso`. Chamada que não precisa segurar
  a tela: o painel pode disparar e seguir (fire-and-forget), como o registro de atividades.

**`jarvas_consumir_pergunta()`** mantém o formato da 20270120 (`permitido`, `usadas`, `limite`, `tenant_id`,
`dia`; recusa `limite` com o limite do plano; `sem_estabelecimento`). Novidade: a recusa das portas,
`{"permitido": false, "motivo": "sem_modulo" | "mensalidade" | "cargo" | "sem_permissao", "mensagem":
"<frase>", "limite": 0}`, sem contar; `sem_estabelecimento` ganha `mensagem`.

## 6. Critérios de aceite
G é `src/lib/jarvasPortasDoPlanoSqlGuard.test.js`, P é `src/features/jarvas/regras/portasDoJarvas.test.js`
e Cen1 a Cen7 são os blocos do cenário 113. Nenhum teste chama a API nem o Sentry.

1. Avançado e Completo com 50 perguntas por dia e o módulo jarvas; Básico, Simples, Médio e Alto com 0 e sem
   o módulo; o módulo não duplica. Prova: Cen1 (3 conferências); G "Avançado e Completo com 50", "o módulo
   jarvas no Avançado e no Completo, sem duplicar"; a migration aplica duas vezes (`rodar.sh`).
2. O CHECK de 0 a 200 recusa 201, 5000 e -1 e aceita 0, 10 e 200. Prova: Cen2; G "um CHECK de 0 a 200".
3. Nenhuma função tem o número de perguntas escrito no código. Prova: G "nenhuma função tem o limite escrito
   no código"; Cen3c (com o plano em 2, a terceira é recusada).
4. O consumo passa com o módulo, a mensalidade em dia, o cargo de gerência e a permissão Jarvas efetiva, no
   estabelecimento do login e no dia de Brasília. Prova: Cen3 ("o gerente com o módulo e a permissão padrão
   pergunta", "o administrador pergunta"); G "continua SECURITY DEFINER".
5. O consumo recusa sem gastar, com o motivo e a frase de tela: plano sem o módulo (mesmo com perguntas no
   plano), mensalidade, caixa (com e sem a permissão ligada), gerente com a permissão desligada só para
   ele, cargo gerente com a permissão desligada no estabelecimento, gerente desligado e login sem cadastro.
   Prova: Cen3 e Cen3b (19 conferências, com a contagem do dia conferida depois de cada grupo); G "as portas
   vêm antes de contar".
6. A permissão segue o app: a da pessoa vale primeiro (a Lia pergunta com o cargo desligado), a do cargo de
   um estabelecimento não vale no outro, e o padrão é o de `roles.js`. Prova: Cen3; G "o padrão do cargo é o
   do app"; P "a permissão Jarvas efetiva" (6 casos, comparando com `ROLES`).
7. O formato e a devolução da 20270120 seguem: recusa por limite igual a antes, `sem_estabelecimento` com
   `limite` 0, a devolução só pelo servidor. Prova: Cen3c; G "mantém o formato".
8. As perguntas que restam só leem, no formato combinado, de cada estabelecimento, nunca negativas, e
   fechadas com a frase de cada porta. Prova: Cen4 (11 conferências); G "só lê", "devolve exatamente
   liberado, limite, usadas, restantes e motivo".
9. A contagem do painel conta cada canal com o código da pergunta pronta, recusa a IA, os tokens, canal
   desconhecido e texto no lugar do código, aceita o código de 60 letras e recusa o de 61, e nunca guarda
   texto. Prova: Cen5; G "canal só menu, sugestão ou recusa", "o código da pergunta só no formato do
   catálogo".
10. O teto de 5000 por dia em cada contador para a contagem em silêncio, e os outros contadores seguem.
    Prova: Cen5 ("o menu parou em 5000, a recusa subiu até 5000 e parou"); G "um teto alto".
11. Um estabelecimento nunca conta nem lê no outro: consumo, perguntas que restam e contagem do painel ficam
    no estabelecimento do login, e a gerência da loja B lê só a contagem da loja B. Prova: Cen3, Cen4 e Cen5.
12. Quem chama: as portas fechadas a todos; as perguntas que restam, a contagem do painel e o consumo só para
    quem está logado; as perguntas que restam e a contagem do painel também fechadas ao `service_role`
    (ajuste 1, seção 15); a contagem com estabelecimento por parâmetro só do servidor; as quatro SECURITY
    DEFINER com `search_path` fixo. Prova: Cen6; G "é fechada a todos", "só para quem está logado, nem o
    servidor chama (ajuste 1)", "existe, RETURNS void, SECURITY DEFINER, search_path fixo, só para quem está
    logado".
13. A função de borda confere, além do cargo, o módulo do plano e a permissão Jarvas efetiva antes de gastar
    a pergunta, de ler o retrato e de chamar a IA, com a frase de cada recusa; a leitura que falha não
    libera. O pedido à IA não muda: `JARVAS_SO_MEDIR=1 node scripts/jarvas-avaliacao.mjs` sai idêntico ao da
    `main` (28 pedidos, maior em 10.581 tokens estimados), e `conversaJarvas.test.js` e `limiteJarvas.test.js`
    passam sem mudar o esperado. Prova: P "as portas da função de borda" (7 casos), "a jarvas-assistente
    confere as portas antes de gastar" (4 casos).
14. O consumo recusado pelo banco mostra a frase da função de borda para cada motivo, nunca o texto cru do
    banco; motivo desconhecido cai na regra de antes. Prova: P "o consumo recusado pelas portas do banco"
    (5 casos).
15. As frases das portas são iguais no banco e na função de borda, sem travessão e sem emoji. Prova: G
    "frases" (3 casos, um do ajuste da revisão); P "as frases das portas sem travessão e sem emoji"; `travessaoGuard` e `emojiGuard`
    na suíte.

**Vistos falhando antes:** G e P com 49 de 54 casos reprovando antes da migration e do código (a migration
não existia e `permissaoJarvasEfetiva`, `decidirPortasDoJarvas` e as frases não existiam em
`guardaEntrada.ts`); o cenário 113 reprovou na primeira conferência ("1. Avançado e Completo com 50") com o
banco da `main`. Mutações no banco, cada uma pega pelo cenário: a permissão sempre ligada reprovou em "3. a
gerente com a permissão Jarvas desligada só para ela"; sem a conferência do módulo, em "3b. no plano sem o
Jarvas"; sem o teto, em "5. o menu parou em 5000".

## 7. Medição de tempo (critério do desenho do Jarvas econômico)
Banco local descartável, nunca produção: todas as migrations, dois estabelecimentos com 300 vendas por dia
durante 1 ano (219.180 vendas, 657.540 itens e 241.098 pagamentos), 2% canceladas, uma a cada 5 pelo
delivery, uma a cada 20 com desconto, um item cancelado a cada 25 vendas, o estoque com produtos abaixo do
mínimo, o caixa aberto desde o começo do dia e contas a pagar e a receber. A medida roda como o gerente
logado, com a RLS valendo, como no app; EXPLAIN ANALYZE 5 vezes cada. Reproduzir:
`sh scripts/medir-tempo-do-retrato.sh`.

| Leitura | Primeira | Mediana | Maior |
| --- | --- | --- | --- |
| `jarvas_retrato_do_negocio` (hoje, ontem, semana, mês e 30 dias, numa leitura) | 4.817 ms | 4.948 ms | 5.143 ms |
| `relatorio_vendas` de hoje | 35 ms | 31 ms | 35 ms |
| `relatorio_vendas` do mês (21 dias) | 1.865 ms | 2.035 ms | 2.220 ms |
| `relatorio_vendas` de 90 dias | 7.740 ms | 7.378 ms | 7.740 ms |
| `relatorio_vendas` de um ano | 29.852 ms | 33.097 ms | 36.862 ms |

Uma primeira rodada da mesma medida deu números do mesmo tamanho (retrato 4.465 ms, mês 1.564 ms, ano
29.486 ms de mediana). O revisor rodou o script de novo e achou o mesmo tamanho: retrato 4,5 s, mês 1,5 s,
90 dias 6,9 s e um ano 27 s.

**Acima de 15 segundos a leitura não fica lenta, ela falha** (ajuste 1). Em produção o papel `authenticated`
tem `statement_timeout` de 15 s (20270118, `ALTER ROLE authenticated SET statement_timeout = '15s'`), e o
Postgres corta a consulta que passa disso. A medição roda com `SET LOCAL ROLE`, que não aplica a
configuração do papel, por isso os 27 a 37 s apareceram em vez do corte. Nesse volume (300 vendas por dia),
o Relatório com o período de um ano dá erro na tela; o de 90 dias (uns 7 s) e o retrato (uns 5 s) passam,
lentos. O defeito já existia e é da RLS das vendas (abaixo), fora do escopo desta rodada.

**A causa é a RLS, não as funções.** As regras de leitura de `vendas`, `venda_itens` e `venda_pagamentos`
chamam `assinatura_atual_ativa()`, `tenant_atual_id()` e `auth.jwt()` direto na condição, e o Postgres as
chama uma vez por linha lida (a primeira é SECURITY DEFINER e lê `assinaturas` a cada chamada). Diagnóstico
no mesmo banco:
- sem RLS (o dono do banco, lendo os dois estabelecimentos): o mês em 105 ms e o ano em 1.835 ms;
- com as mesmas regras escritas com cada função dentro de um subselect, `(SELECT public.assinatura_atual_ativa())`,
  que o Postgres calcula uma vez por consulta (só dentro de uma transação desfeita, nada gravado): o mês em
  66 ms, o ano em 1.090 ms e o retrato em 372 ms.

**Limite recomendado para o menu da rodada 217:**
- o menu aceita só os períodos do Painel, Hoje, Ontem, Esta semana e Este mês, que o retrato já traz; nada
  de "este ano" nem de período livre. Um ano passa de 1 segundo mesmo com a RLS corrigida;
- com a RLS de hoje, o retrato leva uns 5 segundos nesse volume: o painel lê o retrato uma vez ao abrir (ou
  na primeira pergunta) e responde as perguntas prontas com ele por alguns minutos, nunca uma leitura por
  toque. A `relatorio_vendas` só para hoje e ontem (até 35 ms);
- hoje a produção tem 70 vendas e tudo responde rápido; a lentidão aparece com o volume de um restaurante
  movimentado, e vale também para a tela de Relatório com período longo, que com um ano passa dos 15 s do
  tempo máximo do banco e dá erro (ver acima). Nenhuma leitura do menu pode passar de 15 s.

## 8. Edge cases
- **Plano com o módulo e 0 perguntas** (configuração errada): a porta abre (`liberado` `true`) e o consumo
  recusa por limite com `limite` 0; as perguntas prontas continuam.
- **Plano sem o módulo e com perguntas** (o defeito de antes): fechado pelo módulo (Cen3b).
- **Limite baixado no meio do dia** abaixo do já usado: restam 0, nunca negativo; o consumo recusa por
  limite.
- **A pessoa com a permissão Jarvas ligada e cargo de caixa**: fechado pelo cargo, no banco e na função de
  borda (que recusa antes, pelo `decidirAcesso`).
- **Cadastro desativado ou login sem cadastro no estabelecimento**: sem permissão no banco; na função de
  borda, o desativado já recebe a frase da conta desativada.
- **Permissão fora do formato** (`"sim"`, `1`, `null`, lista): só `true` (ou o texto `"true"`, como o banco
  lê com `->>`) libera; lista ou texto no lugar do objeto contam como ausentes, e vale a do cargo ou o
  padrão.
- **Leitura do plano ou da permissão do cargo que falha na função de borda**: 503 "Não deu para conferir o
  acesso ao Jarvas agora. Tente de novo em instantes.", sem código nem nome de tabela, sem gastar.
- **Banco sem a 20270222 e função nova publicada**: a função de borda fecha as portas sozinha; o consumo
  antigo conta como antes.
- **Banco com a 20270222 e função antiga publicada**: as portas fecham no consumo; a frase da recusa sai
  genérica ("O plano do estabelecimento não inclui perguntas ao Jarvas.") até a função nova.
- **Duas contagens do painel ao mesmo tempo perto do teto**: a linha do dia fica travada; a primeira do dia
  (linha ainda inexistente) não trava, e as duas somam pelo `ON CONFLICT` da 221, longe do teto.
- **Código da pergunta com espaço nas pontas**: os espaços são tirados; no meio, recusa.
- **Meia-noite de Brasília**: o consumo, as perguntas que restam e a contagem do painel usam o mesmo dia.

## 9. Segurança
- As quatro funções são SECURITY DEFINER com `search_path` fixo e tiram o estabelecimento de
  `tenant_atual_id()`; nenhuma recebe estabelecimento nem dia do navegador.
- `jarvas_portas_do_login` é fechada a todos (`anon`, `authenticated` e `service_role`); só as funções do
  Jarvas desta migration a chamam, rodando como dono.
- As perguntas que restam e a contagem do painel só para `authenticated`; o visitante sem login é recusado
  (Cen4 e Cen5). O `service_role` também fica de fora (ajuste 1): ele não tem estabelecimento, as portas
  recusariam, e o privilégio padrão do Supabase daria a execução a ele sem precisar (Cen6).
- Nenhuma mensagem leva dado de outro estabelecimento: as frases são fixas.
- A contagem do painel não aceita a IA nem tokens, e guarda só o código do catálogo; a gravação com
  estabelecimento por parâmetro (`jarvas_contar_uso`) continua só do servidor.
- Sem guarda de super-admin nesta rodada. Sem `select *`: a função de borda lê `role, name, permissions,
  active` do próprio cadastro e `permissions` do cargo no estabelecimento, com a RLS de quem chama; as
  permissões nunca vão para a IA (P "o pedido à IA continua o mesmo").

## 10. Ordem segura de publicação
1. **Integrar** (integrador): a mudança de uma linha no cenário 109 (seção 13) entra junto, senão a suíte
   de cenários reprova no bloco 6 da 109. Esta rodada não muda o app, então o deploy da Vercel é seguro antes
   da migration.
2. **Aplicar a migration `20270222_jarvas_portas_do_plano.sql` em produção**, com o autorizo do dono. A
   função de borda publicada continua funcionando: quem pode pergunta como antes; quem não pode é recusado
   no consumo, com a frase genérica do plano até o passo 4.
3. **Conferir só lendo:** `SELECT codigo, jarvas_perguntas_dia FROM planos ORDER BY ordem` (0, 0, 0, 0, 50,
   50); `SELECT plano_codigo FROM planos_modulos WHERE modulo_codigo = 'jarvas'` (avancado e completo); a
   restrição `planos_jarvas_perguntas_dia_faixa` em `pg_constraint`; `has_function_privilege` falso para
   `jarvas_portas_do_login()` em `anon`, `authenticated` e `service_role`; em
   `jarvas_perguntas_restantes()` e `jarvas_contar_uso_do_painel(text, text)`, verdadeiro para
   `authenticated` e falso para `anon` e para `service_role` (o `service_role` saiu no ajuste 1; sem ele, a
   conferência daria verdadeiro também para o `service_role`); `prosecdef` verdadeiro e `search_path=public`
   nas quatro.
4. **Publicar a função** `supabase functions deploy jarvas-assistente --no-verify-jwt`, com o autorizo do
   dono. A ordem inversa também é segura (a função nova fecha as portas sozinha com o banco de antes), mas
   tiraria o Jarvas do Completo até a migration, porque hoje o Completo não tem o módulo.
5. Com um estabelecimento de teste no Avançado: um gerente pergunta e recebe a resposta; com a permissão
   Jarvas desligada para ele em Configurações, Usuários, recebe a frase da permissão e a contagem do dia não
   sobe; num estabelecimento de teste no Alto, a frase do plano.

**Voltar atrás** (corrigido no ajuste da revisão, seção 16). As portas conferem o módulo jarvas antes do
limite, então devolver só as 30 perguntas (`UPDATE public.planos SET jarvas_perguntas_dia = 30`) não devolve o
Jarvas a ninguém, e republicar a função de borda anterior também não, porque a porta fecha no banco. Para
devolver o Jarvas ao Básico, ao Simples, ao Médio e ao Alto, com as 30 perguntas por dia de antes, com o
autorizo do dono:

```sql
BEGIN;
UPDATE public.planos SET jarvas_perguntas_dia = 30 WHERE codigo IN ('basico', 'simples', 'medio', 'alto');
INSERT INTO public.planos_modulos (plano_codigo, modulo_codigo)
SELECT p.codigo, 'jarvas' FROM public.planos p WHERE p.codigo IN ('basico', 'simples', 'medio', 'alto')
ON CONFLICT (plano_codigo, modulo_codigo) DO NOTHING;
COMMIT;
```

- Vale com a função de borda nova ou com a anterior: a nova passa a achar o módulo
  (`tenant_atual_tem_modulo('jarvas')`) e a anterior não o confere. Não precisa republicar nada.
- O Avançado e o Completo seguem com 50, e a permissão Jarvas e o cargo continuam valendo: o S-1 não reabre.
- O módulo jarvas também libera nesses quatro planos o cadastro do cardápio pelo PDF (218), que eles não tinham
  antes desta rodada, e o painel da 217 quando ela entrar. A tela lê os módulos do plano ao entrar no sistema:
  quem já estava dentro vê a mudança depois de recarregar a página.
- Não reaplicar a 20270222 depois disso: ela volta os quatro planos a 0 perguntas, e com o módulo e 0 a pessoa
  lê "O plano do estabelecimento não inclui perguntas ao Jarvas." (seção 8).
- Prova: cenário 113, bloco 7, numa transação desfeita. O bloco antigo deixava o gerente do Alto recusado pelo
  módulo; com este, ele pergunta (1 de 30), as perguntas que restam dizem 29 de 30, a leitura do módulo da
  função de borda abre, a gerente sem a permissão continua recusada sem gastar, o gerente do Básico pergunta,
  e o Avançado e o Completo seguem com 50. O guard da migration confere que o cenário roda este bloco, letra
  por letra.

## 11. O que o integrador acrescenta
- A linha da 20270222 em `rodar.sh` e o trecho de `schema.sql` já estão na branch; a junção com a 217 e as
  outras rodadas é do integrador.
- As notas de atualização: para quem usa, "O Jarvas agora vem nos planos Avançado e Completo, com 50
  perguntas livres por dia, e só para quem tem a permissão Jarvas. Pergunta recusada não gasta a pergunta
  do dia."
- `docs/03_REGRAS_DE_NEGOCIO/JARVAS.md`: os planos com o Jarvas e as portas.
- **A linha 272 do cenário 109** (seção 13): trocar `'completo'` por `'alto'`. Sem ela, a suíte de cenários
  reprova na branch.
- **Na junção com a 217**, conferir na versão final dela que o painel só aparece para administrador ou
  gerente e que a frase do `motivo` chega à tela como vem (seção 15, ponto 4).
- **O texto do pacote** (seção 16, ponto 4): nenhum texto de tela nem do cadastro diz que o Completo vem sem o
  Jarvas. Os itens do pacote, que a página de venda e o cadastro mostram, não citam o Jarvas, nem para incluir
  nem para tirar; só o comentário de código de `pacoteKora.js` dizia, e foi corrigido no ajuste da revisão.
  Anunciar o Jarvas no pacote é um item novo em `PACOTE_KORA.itens`, decisão do dono, não pendência.
- **Backlog**: o erro do Relatório com período de um ano em volume alto (seção 7), junto com a correção da
  RLS das vendas.

## 12. Resíduos
- **A lentidão da RLS das vendas** (seção 7) é a maior: o retrato leva uns 5 segundos com 300 vendas por
  dia, e o Relatório com período longo também sofre; com um ano, passa dos 15 s do tempo máximo do banco
  para quem está logado e dá erro na tela. A correção (cada função da regra dentro de um subselect, nas
  regras de `vendas`, `venda_itens` e `venda_pagamentos`) mexe em RLS: rodada própria, com revisão de
  segurança, cenário de isolamento e a medição de novo.
- **Códigos inventados na contagem do painel** (ajuste 1): a `jarvas_contar_uso_do_painel` confere só o
  formato do código, e a `jarvas_contar_uso` da 221 guarda no máximo 200 códigos por dia. Um gerente que
  chame a função direto com 200 códigos inventados ocupa as 200 vagas do dia, e os códigos verdadeiros do
  catálogo deixam de ser contados por pergunta (o total do menu continua subindo). Fica só no próprio
  estabelecimento, abaixo do limite de 16 KB da linha, sem vazamento nem travamento. A correção é conferir o
  código contra o catálogo no banco, quando a 217 fixar o catálogo; hoje o catálogo mora no app da 217.
- **O Completo agora tem o Jarvas**, pela decisão do dono, e todo estabelecimento novo do cadastro sozinho
  nasce no Completo: cada um pode custar até R$ 37,20 por mês de IA no pior caso (50 perguntas, 31 dias,
  US$ 0,004, R$ 6). A página de venda e o cadastro não citam o Jarvas nos itens do pacote (seção 11); o
  comentário de `pacoteKora.js` já diz que o Completo vem com ele.
- **A linha da permissão Jarvas aparece em Configurações, Usuários, também no plano sem o Jarvas.** A descrição
  diz o que a permissão libera (seção 16), mas não que ela depende do plano. Esconder a linha ou avisar do plano
  é da tela de Usuários, fora do território desta rodada.
- **O `DEFAULT 30` da coluna `jarvas_perguntas_dia`** ficou: um plano novo nasce com 30, mas sem o módulo
  não pergunta. Trocar para 0 é uma linha numa próxima migration, se o dono quiser.
- **A leitura do cardápio pelo Jarvas (218)** gasta a pergunta do mesmo limite do dia; as portas do consumo
  são as mesmas que ela já confere, então nada muda para ela.
- **A função de borda faz duas leituras a mais por pergunta paga** (o módulo e a permissão do cargo), juntas
  e antes do consumo. Não muda o custo da IA.
- **A medição de tempo é sintética**: 300 vendas por dia, todas das 10h à meia-noite, 3 itens cada. Volume
  e forma reais mudam os números; a ordem de grandeza e a causa não.

## 13. Fora do território
`scripts/cenarios-banco/109-jarvas-importacao-de-cardapio.sql`, linha 272, usa o Completo como "plano sem o
Jarvas" (`UPDATE public.tenants SET plano_codigo = 'completo' WHERE id = :A;`). Com a decisão do dono, o
Completo passa a ter o Jarvas, e o bloco 6 da 109 reprova ("6. no plano sem o Jarvas, ninguém importa").
A correção é trocar `'completo'` por `'alto'` nessa linha. Não foi feita aqui (arquivo de outra rodada);
foi conferida numa cópia local: com ela, a suíte inteira passa, 1876 de 1876 na construção, 1877 de 1877
depois do ajuste 1 (seção 15) e 1884 de 1884 depois do ajuste da revisão (seção 16).

## 14. Resultado da construção (2026-12-21)
- `npm run lint`: limpo.
- `npm test`: 553 arquivos, 8401 testes, todos passando.
- `npm run build`: limpo.
- `npm run cenarios-banco` (Postgres local): 1792 passaram e 1 reprovou, o bloco 6 da 109 (seção 13); com a
  linha da 109 trocada numa cópia local, 1876 de 1876. O cenário 113 tem 65 conferências, e a 20270222
  aplica duas vezes sem erro.

## 15. Ajuste 1 da revisão (2026-12-21)
A revisão independente pediu um ponto obrigatório e cinco menores. Cada um foi conferido no código.

1. **Obrigatório: a suíte de cenários reprova na branch, no bloco 6 da 109.** Confirmado: na branch, 1792
   conferências passavam e 1 reprovava ("6. no plano sem o Jarvas, ninguém importa"), e depois do ajuste são
   1793 e a mesma 1; o resto da 109 deixa de rodar. A causa é a decisão do dono (o Completo ganha o Jarvas), não defeito desta rodada. A
   correção é uma linha na 109, `UPDATE public.tenants SET plano_codigo = 'alto' WHERE id = :A;` no lugar de
   `'completo'`, e a 109 é da rodada 218, fora do território desta frente; o próprio revisor deu a
   integração como caminho. **Não foi feita aqui**: fica com o integrador (seções 11 e 13). Conferido numa
   cópia de trabalho, sem commit e desfeito em seguida: com a troca, 1877 de 1877.
2. **Menor: códigos inventados ocupam as 200 vagas de código do dia.** Confirmado pela leitura da
   `jarvas_contar_uso` (20270221, o teto de 200 chaves em `perguntas_prontas`). Não há correção barata sem
   o catálogo no banco, e o catálogo é da 217. **Registrado como resíduo** (seção 12). O que a tarefa pediu,
   só o formato do código, está cumprido.
3. **Menor: a conferência de produção dizia "verdadeiro só para authenticated", e o `service_role` também
   executava.** Confirmado no banco local antes do ajuste. **Corrigido no banco**, não só no texto: a
   migration tira a execução do `service_role` nas duas funções do painel (`REVOKE ALL ... FROM PUBLIC,
   anon, service_role`). O servidor não tem estabelecimento, as portas recusariam, e a 217 chama as duas
   pelo navegador, como `authenticated` (`painelDoJarvas.js`, lido na branch dela). A seção 10, passo 3,
   agora diz o que a conferência vai achar.
4. **Menor: a porta do cargo é a quarta, além das três do contrato.** A decisão está na seção 3.1 e bate com
   a função de borda. Conferido só lendo na branch `rodada-217` (commit `ba20fdd2`): o painel aparece só com
   `podeVerOJarvas`, que exige administrador ou gerente (`ehGerencia`), a permissão Jarvas e o módulo, então
   o caixa com a permissão ligada nunca vê o painel nem dispara a contagem; e o `motivo` vai para a tela
   como chega (`fraseDaTrava = cota.motivo`), o que cobre a frase do cargo. **Fica para a junção**
   reconferir na versão final da 217 (seção 11).
5. **Menor: acima de 15 s a leitura falha, não fica lenta.** Confirmado: `ALTER ROLE authenticated SET
   statement_timeout = '15s'` na 20270118, e a medição usa `SET LOCAL ROLE`, que não aplica esse tempo.
   **Corrigido no texto** das seções 7, 11 e 12: com 300 vendas por dia, o Relatório de um ano dá erro na
   tela; levar ao backlog junto com a correção da RLS das vendas.
6. **Menor: o texto do pacote diz que o Completo vem sem o Jarvas.** O ajuste 1 deu isso como texto de tela
   e da página de venda; **não era**: só o comentário de código de `supabase/functions/_shared/pacoteKora.js`
   dizia, e foi corrigido no ajuste da revisão (seção 16, ponto 4).

### Critérios novos
16. As perguntas que restam e a contagem do painel não executam para o `service_role`, e continuam
    executando para `authenticated` e não para `anon`. Prova: Cen6 "6. as perguntas que restam e a contagem
    do painel não abrem para o servidor, que não tem estabelecimento"; G "só para quem está logado, nem o
    servidor chama (ajuste 1)" e "existe, RETURNS void, SECURITY DEFINER, search_path fixo, só para quem
    está logado".
17. A medição registra o tempo máximo do banco: nenhuma leitura do menu da 217 pode passar de 15 s, e o
    Relatório de um ano, que passa desse tempo nesse volume, está no resíduo. Prova: seções 7 e 12.
18. Com a linha 272 da 109 trocada pelo integrador, a suíte de cenários passa inteira. Prova: 1877 de 1877
    numa cópia de trabalho (item 1).

**Vistos falhando antes:** G reprovou nos 2 casos de privilégio (faltava o `service_role` no REVOKE); o
cenário 113 reprovou em "6. as perguntas que restam e a contagem do painel não abrem para o servidor, que
não tem estabelecimento" com a migration da construção. Os dois passaram depois do REVOKE.

### Resultado do ajuste 1
- `npm run lint`: limpo.
- `npm test`: 553 arquivos, 8401 testes, todos passando.
- `npm run build`: limpo.
- `npm run cenarios-banco` (Postgres local): 1793 passaram e 1 reprovou, o bloco 6 da 109 (item 1); com a
  linha da 109 trocada numa cópia de trabalho, 1877 de 1877. O cenário 113 tem 66 conferências, e a
  20270222 aplica duas vezes sem erro.

## 16. Ajuste da revisão (2026-12-21)
Pontos confirmados pelos verificadores da revisão de segurança (foco app) e pela última revisão da rodada.
Cada um foi conferido no código antes de mexer. A 20270222 ainda não foi aplicada em produção e foi editada no
lugar.

1. **A-1 (baixa): a tela de Usuários dizia que a permissão Jarvas servia só para o cardápio pelo PDF.**
   Confirmado: `PERMISSION_DESCRICOES.jarvas` era "Cadastrar o cardápio pelo PDF com o Jarvas. Vale para
   gerente e administrador que também tenham Cadastro de produtos.", mostrada na matriz de cargos e no `title`
   das permissões da pessoa (`UsuariosTab.jsx`), e desde esta rodada a mesma chave corta a conversa
   (`decidirPortasDoJarvas` e `jarvas_portas_do_login`). **Corrigido**: "Conversar com o Jarvas e cadastrar o
   cardápio pelo PDF. Vale para gerente e administrador, e o cardápio pede também Cadastro de produtos." A
   rodada 217 não mexe nessa descrição (conferido só lendo na branch `rodada-217-ajuste1`).
2. **A-2 (baixa): o voltar atrás da seção 10 não voltava.** Confirmado num banco local: depois do bloco antigo
   (`UPDATE public.planos SET jarvas_perguntas_dia = 30`), o gerente do Alto continuava recusado pelo módulo.
   **Corrigido no spec** (seção 10) com o bloco que devolve o módulo jarvas e as 30 perguntas aos quatro planos
   que perderam, **provado no cenário 113, bloco 7**, numa transação desfeita, e amarrado ao spec pelo guard
   da migration (o cenário roda o bloco do spec letra por letra). O voltar atrás não precisa republicar a
   função de borda e não reabre o S-1: a permissão Jarvas e o cargo continuam valendo.
3. **A-4 (baixa): a recusa pela mensalidade não dizia onde resolver.** Confirmado: a frase era "O
   estabelecimento está bloqueado pela mensalidade.", na função de borda (`ERRO_MENSALIDADE_JARVAS`, que a
   recusa do consumo mostra) e no `motivo` das portas, que as perguntas que restam devolvem e a contagem do
   painel levanta. **Corrigido nos dois lados**: "O estabelecimento está bloqueado pela mensalidade. O dono ou o
   gerente pode regularizar em Configurações, Minha assinatura.", o mesmo fim de frase do caixa, do estoque e
   dos cancelamentos. Conferido por busca, na branch e na `rodada-217-ajuste1`: nada reconhece a recusa do
   Jarvas pela frase antiga. A função de borda decide pelo `motivo` `mensalidade`, nunca pela frase, e a 217
   mostra o `motivo` como vem; os outros lugares que comparam "O estabelecimento está bloqueado pela
   mensalidade." leem as funções do caixa, do estoque, dos cancelamentos, do delivery e da importação do
   cardápio, que não mudaram. A frase do retrato da 221 ("O estabelecimento está bloqueado pela mensalidade, os
   números não podem ser lidos agora.") não mudou.
4. **Menor: o spec dizia que `pacoteKora.js` e a página de venda dizem que o Completo vem sem o Jarvas.**
   Conferido: nenhum texto de tela nem do cadastro diz isso. Os itens do pacote, que a página de venda
   (`ApexPacote.jsx`) e o cadastro (`EtapaPacote.jsx` e `ApexCriarContaPage.jsx`) mostram, não citam o Jarvas,
   nem para incluir nem para tirar; só o comentário de código de `supabase/functions/_shared/pacoteKora.js`
   (linhas 11 e 15) dizia "sem o Jarvas". **Corrigido**: o comentário diz que o Completo vem com o Jarvas, com
   50 perguntas livres por dia, e o custo do pior caso; as seções 11, 12 e 15 dizem o que é de verdade.

Fica com o integrador, como antes: a troca de `'completo'` por `'alto'` na linha 272 do cenário 109 (seção 13)
e a junção com a `main` (o commit `25ff8ad6`, em `limiteJarvas.ts` e nas notas de atualização).

### Critérios novos
19. A descrição da permissão Jarvas na tela de Usuários diz que ela libera conversar com o Jarvas e cadastrar o
    cardápio pelo PDF, que vale para gerente e administrador e que o cardápio pede também Cadastro de produtos,
    sem travessão e sem emoji. Prova: `src/constants/roles.test.js` "a descrição diz o que a permissão libera e
    para quem vale (rodada 222)"; `travessaoGuard` e `emojiGuard` na suíte.
20. O voltar atrás da seção 10 devolve o Jarvas: depois do bloco, o gerente do Alto pergunta com 30 por dia, as
    perguntas que restam dizem 29 de 30, a leitura do módulo que a função de borda faz abre, a gerente sem a
    permissão continua recusada sem gastar, o gerente do Básico pergunta, e o Avançado e o Completo seguem com
    50, com o módulo uma vez em cada plano. Prova: Cen7 (7 conferências, a primeira mostrando que o bloco antigo
    deixava o Alto recusado pelo módulo); G "o voltar atrás do spec é o que o cenário prova" (2 casos).
21. A recusa pela mensalidade diz onde regularizar, igual no banco e na função de borda, e a frase curta de antes
    não sobra na migration. Prova: P "a recusa pela mensalidade diz onde resolver, como no resto do app"; G "a
    recusa pela mensalidade diz onde resolver, e a frase curta de antes não sobra" e "as recusas das portas são
    as mesmas frases que a função de borda mostra"; Cen3b "com a mensalidade bloqueada, recusa antes de contar"
    e Cen4 "com a mensalidade bloqueada: fechado", com a frase nova.
22. O comentário do pacote e o spec dizem o que é de verdade sobre o Completo, sem mudar texto de tela. Prova:
    leitura de `pacoteKora.js` e das seções 11, 12 e 15; nenhum arquivo de tela no diff.

**Vistos falhando antes:** os 5 testes novos ou mudados reprovaram antes da correção, cada um pelo motivo certo:
a descrição antiga em `roles.test.js`; a frase curta em P e em G; o spec sem o bloco do voltar atrás nos 2 casos
de G. No banco, com a migration antes do ajuste e a frase nova no cenário, o 113 reprovou em "3b. com a
mensalidade bloqueada, recusa antes de contar"; e o bloco antigo do voltar atrás, rodado sozinho no mesmo banco,
reprovou em "7. depois do voltar atrás, o gerente do plano Alto pergunta de novo, com 30 por dia". Todos
passaram depois da correção.

### Resultado do ajuste da revisão
- `npm run lint`: limpo.
- `npm test`: 553 arquivos, 8405 testes, todos passando.
- `npm run build`: limpo.
- `npm run cenarios-banco` (Postgres local): 1800 passaram e 1 reprovou, o bloco 6 da 109 (seção 13); com a
  linha da 109 trocada numa cópia de trabalho, sem commit e desfeita em seguida, 1884 de 1884. O cenário 113
  tem 73 conferências, e a 20270222 aplica duas vezes sem erro.
