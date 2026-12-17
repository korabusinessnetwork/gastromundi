# TD030, o relato fica travado depois da triagem

## 1. Escopo
Depois que um relato da equipe recebe qualquer situação de triagem (o plano da sessão noturna, a
aprovação do dono, a correção), funcionário, gerente e admin do estabelecimento não mudam mais o texto,
a tela, o autor, a origem, o estabelecimento nem coluna nenhuma dele. Marcar resolvido continua livre.
Antes da triagem nada muda: a gerência segue corrigindo o relato. As RPCs do Console, o service role e
a sessão noturna continuam escrevendo no relato como antes. O roteiro da sessão noturna passa a dizer que
o texto lido junto com o plano é o mesmo que o dono leu ao aprovar.

## 2. Fora de escopo
- A regra `feedbacks_resolver_gerencia` (20270109) não muda. A trava fica no gatilho, como a da triagem,
  porque a regra de acesso não compara o antes e o depois da linha.
- A outra saída que o TD030 cita, a sessão noturna usar só o plano e a observação do dono: não foi a
  escolhida. Quem corrige precisa do relato original para entender o defeito, e com a trava o texto é o
  que o dono leu.
- Apagar o relato analisado (`feedbacks_apagar_gerencia`) continua permitido à gerência. Apagar tira o
  plano da fila da sessão noturna; não faz ela agir sobre um texto que o dono não leu.
- A janela de segundos entre a sessão noturna ler o relato novo e gravar o plano: se o gerente trocar o
  texto nesse meio, o dono vê no Console o texto atual ao lado do plano, e daí em diante ele trava.
- Relato que já teve o texto trocado depois da aprovação em produção: a tabela não guarda histórico, não
  há como achar. A partir da migration, não acontece mais.

## 3. Origem e decisões que este item honra
- Rodada 194. TD030 em `docs/09_BACKLOG/tech-debt.md`, risco residual da revisão de segurança de
  2026-12-17 sobre a rodada 188 (C6, `specs/feedbacks-triagem-protegida.md`). Confirmado no código antes
  da correção: a regra `feedbacks_resolver_gerencia` libera UPDATE de qualquer coluna para gerente e
  admin; o gatilho da 20270130 compara só os sete campos da triagem; a consulta "1. Corrigir o que foi
  aprovado" do roteiro (`docs/05_FLUXOS/CORRECAO_DE_BUGS.md`) lê `texto` e `tela` junto com o plano. O
  cenário de banco reproduziu: no banco sem a 20270131, o gerente trocou o texto do relato aprovado.
- Decisão 041 (`memory/decisions.md`) e o roteiro: nada é corrigido sem a aprovação do dono, e o que o
  dono aprova é o plano lido junto com o relato.
- CLAUDE.md, Segurança: a função do gatilho continua SECURITY INVOKER, com `SET search_path = public`, e
  sem execução para visitante e usuário.
- Decisão tomada aqui: a trava compara a linha inteira menos `resolvido`
  (`to_jsonb(NEW) - 'resolvido'`), no mesmo molde da venda fechada da 20270109, e não uma lista de
  colunas. Coluna que entrar na tabela depois já nasce travada, em vez de nascer editável sem ninguém
  notar. A guarda aceita as duas formas e cobra, nas duas, toda coluna do relato que as migrations criam.
- Decisão tomada aqui: a trava vale para qualquer situação de triagem (`OLD.triagem IS NOT NULL`), como o
  pedido do TD030, e não só para `aprovado`. O dono lê o plano junto com o texto já em
  `aguardando_aprovacao`.
- Decisão tomada aqui: mensagem própria para a recusa nova, separada da recusa da triagem, e com a mesma
  classe de erro (42501). O app só grava `resolvido` (`src/features/feedback/dados/feedback.js`), então
  a mensagem só aparece para quem chama a API direto.
- Decisão tomada aqui: a 20270131 refaz também o gatilho e o REVOKE, para funcionar sozinha mesmo se a
  20270130 (aplicada à mão) ainda não estiver em produção.
- Decisão tomada aqui: a guarda da 20270130 foi estendida, e não duplicada, porque a nova precisa da
  mesma conferência da triagem. Ela confere a definição vigente da função (a da última migration que a
  recria), no molde de `trancarBancoSqlGuard.test.js`: uma migration futura que volte atrás reprova.
- `scripts/cenarios-banco/rodar.sh` passa a reaplicar a 20270131 no fim.

## 4. Arquivos afetados
- `supabase/migrations/20270131_feedbacks_texto_travado.sql` (novo)
- `src/lib/feedbacksTriagemProtegidaSqlGuard.test.js` (bloco novo da 20270131)
- `scripts/cenarios-banco/91-feedbacks-triagem.sql` (bloco 6 e a ajuda `teste.relato_travado`)
- `scripts/cenarios-banco/rodar.sh` (reaplica a 20270131)
- `docs/05_FLUXOS/CORRECAO_DE_BUGS.md` (o relato fica travado depois da triagem)

## 5. Critérios de aceite
1. Gerente muda texto, tela e autor de relato sem triagem e passa. Prova: cenário de banco 6, "gerente
   corrige o texto, a tela e o autor do relato que ainda não foi analisado".
2. Gerente muda texto, tela, autor, origem, estabelecimento ou outra coluna de relato com triagem
   (aprovado pelo Console) e é recusado pela trava nova, e não por outra regra. Prova: cenário de banco
   6, seis conferências com `teste.relato_travado`, visto falhando no banco sem a 20270131 ("gerente não
   troca o texto do relato depois que o dono aprovou o plano").
3. Gerente marca resolvido o relato com triagem e passa, e o resto do relato continua o que o dono leu.
   Prova: cenário de banco 6; o bloco 3 (reenviar a linha com os mesmos valores passa) segue verde.
4. A RPC do Console continua mudando a triagem e o servidor continua levando o relato adiante. Prova:
   cenário de banco 6 ("a RPC do Console aprova o plano do relato com a trava nova", "o servidor continua
   levando o relato analisado adiante") e os blocos 2, 4 e 5, verdes com a função nova.
5. A definição vigente da função mantém tudo o que a 20270130 fazia (triagem zerada no INSERT, recusa da
   triagem no UPDATE, decisão por `current_user`, SECURITY INVOKER, `search_path` fixo) e trava toda
   coluna do relato fora `resolvido`, só para usuário comum. Prova: guarda "a definição vigente da função
   mantém a trava da triagem e trava o relato analisado", vista falhando antes da migration ("o relato
   analisado continua editável"), com a regex provada nos dois lados (pega a 20270130, a coluna que sai
   da comparação, a coluna esquecida na forma coluna a coluna, a trava que prende o resolvido, a trava que
   não recusa e a trava posta antes da passagem do Console e do servidor).
6. A migration aplica duas vezes sem erro, recria o gatilho, fecha a função para quem é de fora e avisa o
   vigia do banco. Prova: reaplicação no fim de `rodar.sh` e a guarda "a migration recria o gatilho,
   fecha a função para quem é de fora e avisa o vigia".
7. O roteiro da sessão noturna diz que o relato fica travado depois da triagem. Prova:
   `docs/05_FLUXOS/CORRECAO_DE_BUGS.md`, parágrafo depois da trava da triagem; as consultas que o cenário
   5 tira do documento não mudaram e seguem verdes.

## 6. Edge cases
- Avaliação do cliente da vitrine: nunca tem triagem (o CHECK `feedbacks_triagem_valida` exige origem
  `equipe`), então continua como antes.
- Atualização que manda a linha inteira com os mesmos valores e muda só `resolvido`: passa, porque a
  comparação é `IS DISTINCT FROM` da linha menos `resolvido`.
- Triagem `nao_e_bug` ou `precisa_dono`: também trava. A sessão noturna e o Console continuam podendo
  escrever, e o dono decide o que fazer.
- Troca de origem para `cliente` ou de estabelecimento: a trava age antes do CHECK e da regra de
  isolamento, e o cenário confere que a recusa é a dela (mensagem exata).
- Coluna nova na tabela: nasce travada depois da triagem; a guarda lista as colunas das migrations e
  reprova a forma coluna a coluna que deixar uma de fora.
- Super-admin com UPDATE direto pela API: barrado pela regra de gerência antes da trava, como antes; o
  caminho dele é a RPC.

## 7. Aprovado sem ressalvas
Os 7 critérios em sim, lint sem erro, suíte verde e cenários de banco verdes.

## Resultado da review (2026-12-17)
7 de 7 critérios em sim. Vistos falhando antes da correção: o cenário de banco parou em "FALHOU: 6.
gerente não troca o texto do relato depois que o dono aprovou o plano" no banco sem a 20270131 (162
conferências passaram, 1 falhou); a guarda acusou "o relato analisado continua editável" na definição
vigente (a 20270130) e "sem a função do gatilho" nas provas que leem a migration nova. Depois: cenários de
banco 171 conferências, 0 falhas (Postgres 16 local, pasta e porta próprias); `npm run lint` sem erro nem
aviso; `npm test` 449 arquivos e 6244 testes, verde. A migration 20270130 não mudou.
