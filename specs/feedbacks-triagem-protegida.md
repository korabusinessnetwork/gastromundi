# C6, a triagem dos relatos só muda pelo Console e pelo servidor

## 1. Escopo
A situação da correção de um relato (triagem), o plano e a decisão do dono deixam de poder ser escritos
por quem usa o sistema. O relato que um funcionário insere nasce sem triagem, mesmo que a chamada mande
`aprovado` e um plano. A alteração feita por funcionário, gerente ou admin que mude qualquer campo de
triagem é recusada; marcar resolvido continua livre para a gerência. As RPCs do Console
(`decidir_plano_relato`, `pedir_ajuste_plano_relato`), o service role e a sessão noturna continuam
mudando a triagem. O roteiro noturno passa a corrigir só o plano cuja decisão tem `decidido_por`
preenchido.

## 2. Fora de escopo
- Tabela separada só do servidor para a aprovação (a varredura sugeria como exemplo). Com o gatilho, a
  assinatura `decidido_por` só é escrita pela RPC do Console e pelo servidor, e basta como prova da
  aprovação.
- Gerente e admin continuam podendo alterar o texto, a tela e o autor do relato e apagá-lo (regras de
  20270109). Não abre caminho para a sessão noturna, que só age sobre triagem aprovada e assinada.
- Limpar linhas suspeitas que já existam em produção. Fica com o dono, pela conferência só de leitura
  abaixo.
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

## 4. Arquivos afetados
- `supabase/migrations/20270130_feedbacks_triagem_protegida.sql` (novo)
- `src/lib/feedbacksTriagemProtegidaSqlGuard.test.js` (novo)
- `scripts/cenarios-banco/91-feedbacks-triagem.sql` (novo)
- `scripts/cenarios-banco/rodar.sh` (laço de cenários de dois dígitos, reaplica a migration nova)
- `docs/05_FLUXOS/CORRECAO_DE_BUGS.md` (triagem protegida, consulta exige `decidido_por`)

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
7. O roteiro noturno só corrige plano com `decidido_por` preenchido. Prova: guarda "a sessão noturna só
   corrige o plano que tem a decisão registrada pelo Console", que lê a consulta do roteiro.

## 6. Edge cases
- Avaliação do cliente da vitrine: entra pela RPC `registrar_feedback_cliente` (SECURITY DEFINER), sem
  triagem; o gatilho deixa passar.
- Visitante sem login: não tem regra de INSERT em `feedbacks`; mesmo assim a trava cobre `anon`.
- Atualização que repete os valores de triagem já gravados (cliente que manda a linha inteira): passa,
  porque a comparação é `IS DISTINCT FROM` (cenário 3).
- Relato `aprovado` ou `corrigindo` sem `decidido_por` (linha antiga suspeita): o roteiro não corrige e
  manda marcar `precisa_dono`.
- Super-admin com UPDATE direto pela API: barrado pela regra de gerência antes da trava; o caminho dele
  é a RPC.

## 7. Aprovado sem ressalvas
Os 7 critérios em sim, lint sem erro, suíte verde e cenários de banco verdes.

## Conferência em produção (só leitura, para o dono)
```sql
select f.id, t.nome as estabelecimento, f.triagem, f.created_at, f.triagem_em,
       f.decidido_em, f.autor, left(f.plano, 200) as plano
  from public.feedbacks f join public.tenants t on t.id = f.tenant_id
 where f.triagem in ('aprovado', 'corrigindo')
   and f.decidido_por is null
 order by f.created_at;
```
Nenhuma linha é o esperado. Linha que aparecer não foi aprovada pelo Console.

## Resultado da review (2026-12-17)
7 de 7 critérios em sim. O cenário de banco foi visto falhando no banco antigo nos blocos 1 e 2 antes da
migration; a guarda da SQL falhou antes por não achar a migration nova. Cenários de banco: 156
conferências, 0 falhas (Postgres 16 local). `npm run lint` sem erro; `npm test` 443 arquivos e 6175
testes, verde.
