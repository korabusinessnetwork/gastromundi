# C6, a triagem dos relatos só muda pelo Console e pelo servidor

## 1. Escopo
A situação da correção de um relato (triagem), o plano e a decisão do dono deixam de poder ser escritos
por quem usa o sistema. O relato que um funcionário insere nasce sem triagem, mesmo que a chamada mande
`aprovado` e um plano. A alteração feita por funcionário, gerente ou admin que mude qualquer campo de
triagem é recusada; marcar resolvido continua livre para a gerência. As RPCs do Console
(`decidir_plano_relato`, `pedir_ajuste_plano_relato`), o service role e a sessão noturna continuam
mudando a triagem. O roteiro noturno passa a corrigir só o plano cuja assinatura (`decidido_por`) é de
um super-admin de verdade, e o roteiro ganha a conferência das assinaturas para o dono.

## 2. Fora de escopo
- Tabela separada só do servidor para a aprovação (a varredura sugeria como exemplo). Com o gatilho, a
  assinatura `decidido_por` só é escrita pela RPC do Console e pelo servidor. Nas linhas gravadas antes
  dele, a prova é a assinatura ser de um super-admin de verdade, e a conferência do dono cobre o resto.
- Gerente e admin continuam podendo alterar o texto, a tela e o autor do relato e apagá-lo (regras de
  20270109). Não abre caminho para a sessão noturna, que só age sobre triagem aprovada e assinada.
- Limpar linhas suspeitas que já existam em produção. Fica com o dono, pela conferência só de leitura
  em `docs/05_FLUXOS/CORRECAO_DE_BUGS.md` ("Conferir as assinaturas").
- A sessão noturna segue escrevendo pela Management API, que não é usuário comum: nada muda para ela.

## 3. Origem e decisões que este item honra
- Rodada 188. Achado C6 da varredura de 2026-12-17 (`docs/09_BACKLOG/varredura_2026-12-17.md`),
  gravidade alta, frente Segurança e isolamento. Confirmado no código antes da correção: a regra
  `feedbacks_enviar` (20270109) aceita INSERT com qualquer coluna, `feedbacks_resolver_gerencia` deixa
  gerente e admin mudar todas, e nenhum gatilho protegia `feedbacks`. O cenário de banco reproduziu os
  dois lados no banco antigo (o garçom inseriu `aprovado` e o gerente aprovou o plano).
- Decisão 041 (`memory/decisions.md`) e `docs/05_FLUXOS/CORRECAO_DE_BUGS.md`: nada é corrigido sem a
  aprovação do dono no Console.
- CLAUDE.md, Segurança: vazamento de dado e ação em nome de outro estabelecimento são inaceitáveis; a
  função do gatilho nasce com `SET search_path = public` e sem execução para visitante e usuário.
- Decisão tomada aqui: a trava decide por `current_user` e não pelo token. Dentro das RPCs do Console
  (SECURITY DEFINER) o token continua `authenticated`, mas `current_user` é o dono da função. O gatilho
  análogo de `users.auth_id` (20270118, X-10) decide por `auth.role()`; copiar esse molde aqui barraria
  a aprovação do dono. Pelo mesmo motivo a função do gatilho é SECURITY INVOKER: como dono, a trava
  nunca agiria.
- Decisão tomada aqui: o INSERT zera os campos em vez de recusar, para o botão "Reportar algo" nunca
  falhar por causa da trava; o UPDATE recusa (42501) porque o app só manda `resolvido`, e mudança de
  triagem por usuário comum é sempre chamada direta à API.
- `scripts/cenarios-banco/rodar.sh` procurava só cenários `10-` a `90-`; o laço passa a aceitar dois
  dígitos (`[1-9][0-9]-`) para o cenário novo `91-` rodar.
- Ajuste depois da revisão (rodada 188). A revisão independente apontou que `decidido_por is not null`
  não prova aprovação: antes da 20270130, em toda linha que já existe e na janela entre o merge e a
  aplicação à mão, qualquer funcionário escrevia `decidido_por` (o próprio cenário 1 manda
  `'dono@plataforma'`). E a conferência do spec procurava só `decidido_por is null` em `aprovado` e
  `corrigindo`, deixando de fora a linha forjada com assinatura e o `corrigido`, que é o plano forjado já
  publicado. Procede. Decisões:
  - A assinatura é comparada com a mesma expressão que as RPCs do Console gravam
    (`COALESCE(auth.jwt() ->> 'email', auth.uid()::text)`), do lado do banco:
    `coalesce(au.email, au.id::text)` dos cadastros com papel `plataforma`, que é de onde o gancho do
    token tira o `gastro_role` que o `is_super_admin()` lê. A mesma subconsulta vale no roteiro e na
    conferência.
  - A conferência saiu do spec e foi para o roteiro (`docs/05_FLUXOS/CORRECAO_DE_BUGS.md`, "Conferir as
    assinaturas"), onde a guarda e o cenário de banco a leem. Ela lista as cinco situações decididas
    (`aprovado`, `recusado`, `ajustar`, `corrigindo`, `corrigido`) com assinatura ausente ou que não é de
    super-admin.
  - O cenário de banco roda as duas consultas tiradas do próprio documento
    (`scripts/cenarios-banco/consulta-do-doc.sh`), e não uma cópia que pode divergir dele. Para isso o
    `rodar.sh` passa a raiz do repositório aos cenários (`-v raiz`).
  - Limite que fica, dito no roteiro: assinatura forjada com o e-mail exato de um super-admin não se
    separa da verdadeira nas linhas anteriores ao gatilho. Nenhuma coluna da linha prova a origem; só o
    dono, ao ler as decisões com o e-mail dele, reconhece o que não aprovou. A migration não muda.

## 4. Arquivos afetados
- `supabase/migrations/20270130_feedbacks_triagem_protegida.sql` (novo)
- `src/lib/feedbacksTriagemProtegidaSqlGuard.test.js` (novo)
- `scripts/cenarios-banco/91-feedbacks-triagem.sql` (novo)
- `scripts/cenarios-banco/rodar.sh` (laço de cenários de dois dígitos, reaplica a migration nova, passa a
  raiz do repositório aos cenários)
- `scripts/cenarios-banco/consulta-do-doc.sh` (novo, no ajuste: tira do Markdown o bloco SQL abaixo de um
  título)
- `docs/05_FLUXOS/CORRECAO_DE_BUGS.md` (triagem protegida; a consulta do roteiro exige assinatura de
  super-admin; seção "Conferir as assinaturas")

## 5. Critérios de aceite
1. Funcionário logado insere relato com `triagem = 'aprovado'`, plano e decisão: a linha nasce com os
   sete campos de triagem vazios e o resto do relato grava como antes. Prova: cenário de banco 1, visto
   falhando no banco antigo.
2. Gerente que tenta aprovar, reescrever o plano ou assinar a decisão é recusado pela trava (e não por
   outra regra). Prova: cenário de banco 2, visto falhando no banco antigo.
3. Gerente marca resolvido e passa; reenviar a triagem que já estava não conta como mudança. Prova:
   cenário de banco 3.
4. As RPCs do Console aprovam e pedem ajuste, com a decisão assinada; a sessão noturna e o service role
   levam o relato até `corrigido`. Prova: cenário de banco 4.
5. A trava cobre os sete campos que a migration da triagem criou, decide por `current_user`, roda como
   quem chama e tem `search_path` fixo. Prova: guarda "o gatilho zera a triagem do relato novo e recusa
   mudança nela", com a regex provada nos dois lados (pega o campo esquecido, a trava pelo token, a
   função como dono e a versão sem gatilho).
6. A migration aplica duas vezes sem erro, a função não é chamável de fora e o vigia do banco é avisado.
   Prova: reaplicação no fim de `rodar.sh` e as guardas "ninguém de fora chama" e "avisa o vigia".
7. O roteiro noturno só corrige plano assinado por um super-admin de verdade; o plano forjado com
   assinatura antes da trava fica de fora. Prova: cenário de banco 5, que roda a consulta tirada do
   roteiro (visto falhando com a consulta `decidido_por is not null`), e as guardas "a sessão noturna só
   corrige o plano assinado por um super-admin" e "as RPCs do Console gravam a assinatura que as
   consultas comparam", com a regex provada nos dois lados.
8. A conferência do dono acusa assinatura ausente ou que não é de super-admin em toda situação decidida,
   inclusive o plano forjado já `corrigido`, e não acusa o que o dono decidiu no Console. Prova: cenário de
   banco 5, que roda a consulta tirada do roteiro (visto falhando com a conferência antiga do spec), e a
   guarda "a conferência do dono acusa assinatura falsa ou ausente em toda situação decidida".

## 6. Edge cases
- Avaliação do cliente da vitrine: entra pela RPC `registrar_feedback_cliente` (SECURITY DEFINER), sem
  triagem; o gatilho deixa passar.
- Visitante sem login: não tem regra de INSERT em `feedbacks`; mesmo assim a trava cobre `anon`.
- Atualização que repete os valores de triagem já gravados (cliente que manda a linha inteira): passa,
  porque a comparação é `IS DISTINCT FROM` (cenário 3).
- Relato `aprovado` ou `corrigindo` com assinatura vazia ou que não é de super-admin (linha antiga
  suspeita, ou gravada entre o merge e a aplicação da migration): o roteiro não corrige e manda marcar
  `precisa_dono`; a conferência do dono lista.
- Super-admin que trocou de e-mail ou saiu da plataforma: as decisões antigas dele aparecem na
  conferência e, se ainda pendentes, não são corrigidas até o dono decidir de novo. Erra para o lado
  seguro.
- Assinatura forjada com o e-mail exato de um super-admin, antes do gatilho: passa pela comparação. O
  roteiro avisa o dono para desconfiar de decisão com o e-mail dele que não lembra de ter tomado.
- Super-admin com UPDATE direto pela API: barrado pela regra de gerência antes da trava; o caminho dele
  é a RPC.

## 7. Aprovado sem ressalvas
Os 8 critérios em sim, lint sem erro, suíte verde e cenários de banco verdes.

## Conferência em produção (só leitura, para o dono)
A consulta mora no roteiro, `docs/05_FLUXOS/CORRECAO_DE_BUGS.md`, seção "Conferir as assinaturas", onde a
guarda e o cenário de banco a conferem. Rode depois de aplicar a 20270130. Ela lista todo relato decidido
(aprovado, recusado, ajuste pedido, em correção, corrigido) cuja assinatura falta ou não é de um
super-admin; linha em `corrigido` é plano não aprovado que já foi para a main.

## Resultado da review (2026-12-17)
7 de 7 critérios em sim. O cenário de banco foi visto falhando no banco antigo nos blocos 1 e 2 antes da
migration; a guarda da SQL falhou antes por não achar a migration nova. Cenários de banco: 156
conferências, 0 falhas (Postgres 16 local). `npm run lint` sem erro; `npm test` 443 arquivos e 6175
testes, verde.

### Ajuste depois da revisão (2026-12-17)
O ponto da revisão independente procede e foi corrigido (seção 3, "Ajuste depois da revisão"). 8 de 8
critérios em sim. Vistos falhando antes da correção: a guarda nova acusou "aceita assinatura que não é de
super-admin" na consulta do roteiro e a falta da conferência; o cenário de banco 5 falhou em "a sessão
noturna só corrige o plano que o super-admin aprovou, e não o forjado com assinatura" com a consulta
antiga do roteiro, e em "a conferência do dono acha o plano forjado que já foi corrigido e publicado" com
a conferência antiga do spec. Depois: cenários de banco 160 conferências, 0 falhas (Postgres 16 local);
`npm run lint` sem erro; `npm test` 443 arquivos e 6178 testes, verde. A migration 20270130 não mudou.
