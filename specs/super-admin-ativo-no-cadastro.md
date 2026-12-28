# O super-admin desligado perde na hora o acesso ao Console da Kora (TD071)

## 1. Escopo
Quem era da equipe da Kora e foi desligado, ou rebaixado, continuava com o acesso ao Console valendo por até uma hora.
Nesse tempo exportava todos os dados de um restaurante, apagava estabelecimento, mudava plano, mensalidade e isenção, e
lia a lista inteira, porque a guarda de tudo isso, `is_super_admin()`, olhava só o cargo que está no token.

Com a migration `20270314_super_admin_ativo_no_cadastro.sql`, a guarda confere também o cadastro, na hora de cada
chamada:

- **Super-admin ativo:** nada muda.
- **Desligado, rebaixado, login sem cadastro ou cadastro sem conta:** todas as funções do Console recusam, e a leitura
  volta vazia, já na chamada seguinte.
- **Restaurantes, visitante do cardápio e quem compra a assinatura pelo site:** nada muda.

E o Console passa a dizer a verdade a quem perdeu o acesso com a tela aberta: **"Seu acesso ao Console foi desligado.
Fale com quem administra a Kora."**, com o botão Sair. Antes ele mostrava "Nenhum estabelecimento ainda. Crie o primeiro
para começar a vender o sistema.", porque o banco esconde as linhas sem dar erro. Por que é intuitiva: uma frase diz o
que aconteceu, a outra com quem falar, e só existe um botão.

## 2. Fora de escopo
- As outras tabelas que aceitam o cargo do token antigo (TD072, seção 11 de `specs/so-gestao-ativa-muda-a-config.md`).
- Encurtar a validade do token ou derrubar a sessão de quem foi desligado.
- Mudar as funções do Console uma a uma, ou as regras das tabelas: nenhuma mudou uma linha.
- A abertura do app, a sessão e o login.

## 3. Decisões
- **Pedido do dono de 2026-12-23** ("Sim" para "Posso começar a construir a trava do Console da Kora?"): construir e
  testar, sem publicar. A análise de partida está na seção 10 de `specs/so-gestao-ativa-muda-a-config.md`.
- **Reproduzido antes de consertar.** Com a guarda antiga, o desligado, o rebaixado, o login sem cadastro e o cadastro
  sem conta passaram nas 24 funções que têm a guarda (cenário 144, bloco 1). A análise falava em 21: hoje são 24, porque
  entraram as três do emissor de notas.
- **Duas funções, e não uma.** A versão experimentada na seção 10 era uma função só, com SECURITY DEFINER. Ela funciona,
  mas pesa para todo mundo (seção 4). A escolhida mantém `is_super_admin()` como uma expressão simples, que o banco copia
  para dentro da consulta, e só quem tem o cargo no token chega à `super_admin_ativo_no_cadastro()`, que lê o cadastro.
- **STABLE nas duas**, ao contrário das irmãs da `20270304` e da `20270313`, que são VOLATILE de propósito. Aqui VOLATILE
  faria o banco deixar de copiar o texto. O motivo delas (duas pessoas gravando a mesma linha ao mesmo tempo) não existe
  aqui: nenhuma regra deixa o super-admin gravar direto em tabela.
- **A conferência fica aberta para o visitante (`anon`).** As regras são avaliadas em nome de quem consulta, e o banco
  confere a permissão antes de fazer a conta. Fechada, a leitura do visitante daria erro em vez de voltar vazia (cenário
  144, bloco 7, prova os dois lados). Ela não recebe nada e só responde sobre quem pergunta: para quem não é da Kora, a
  resposta é sempre "não". Não existe no projeto cenário nem guarda com a lista completa do que o visitante alcança; o
  guarda `superAdminGuard.test.js` passou a cobrar as permissões desta.
- **O cadastro pago pelo site passa pelo papel do servidor.** `criar_estabelecimento_do_cadastro` roda com a chave do
  servidor (`service_role`) e põe o cargo `plataforma` no token só enquanto chama a `provisionar_tenant`. Não tem pessoa
  nem cadastro. Três saídas comparadas:

  | Saída | Por que sim ou não |
  |---|---|
  | **O servidor com o cargo passa pela guarda (escolhida)** | uma linha. Não dá poder novo: quem tem a chave do servidor já ignora todas as regras. E o servidor sem o cargo continua recusado, como hoje |
  | Separar a `provisionar_tenant` em uma com guarda e outra sem | nenhum ramo na guarda, mas recria duas funções grandes. Já aconteceu de uma recriação perder os cadastros iniciais da loja em silêncio (20260908, consertada na 20260917) |
  | O cadastro pelo site agir em nome de um super-admin de verdade | a venda pararia se não houvesse super-admin ativo, e a trilha diria que uma pessoa fez o que ela não fez |

- **Ninguém alcança esse caminho com token de pessoa.** O papel (`role`) e o `app_metadata` vêm assinados pelo Supabase, e
  a pessoa só consegue escrever no `user_metadata`. O cenário 144 (bloco 5) tenta com o papel escrito no `user_metadata`
  e no `app_metadata`, e como visitante com o cargo: recusados. **Outra função que sirva de porta: nenhuma.** Pelo catálogo
  do banco, a única função que troca o token é a `criar_estabelecimento_do_cadastro`, que só a chave do servidor executa.
  As que montam SQL na hora e alguém logado alcança são a de exportar e a de apagar estabelecimento, e as duas têm a
  guarda.
- **A migration se recusa a trancar a Kora para fora.** Se existe super-admin (no cadastro ou só na conta de acesso) e
  nenhum continuaria valendo, ela para com erro antes de mudar qualquer coisa. Num banco novo, sem super-admin, passa.
- **No Console, a lista vazia só vale com prova.** Quando ela volta vazia e sem erro, a tela pergunta ao banco se a pessoa
  ainda é super-admin, com o token da sessão preso no pedido. "Não": a frase do desligamento. "Sim": base vazia de
  verdade, como hoje. Sem resposta (internet, sessão que não vale): "Não foi possível carregar os estabelecimentos", com
  "Tentar de novo". Ninguém é acusado sem certeza.

## 4. O custo, medido
Postgres 16 descartável, com 2 mil estabelecimentos, 20 mil usuários e 100 mil linhas em cada uma de `nfce_emitidas`,
`ia_uso` e `assinaturas_pagamentos`. Mediana de sete rodadas, em milissegundos, com `EXPLAIN ANALYZE` e sem paralelismo.

| Consulta | Guarda antiga | Uma função só (seção 10) | Entregue |
|---|---|---|---|
| Restaurante: contar as próprias notas (20 mil) | 203 | 188 | 175 |
| Restaurante: as últimas 50 notas | 245 | 194 | 225 |
| Restaurante: uso do Jarvas | 0,8 | 0,9 | 0,7 |
| Restaurante: usuários da loja (varre 20 mil) | 249 | **422** | 229 |
| Restaurante: o próprio estabelecimento (varre 2 mil) | 20 | **35** | 26 |
| Restaurante: os próprios pagamentos (varre 100 mil) | 877 | **1532** | 889 |
| Super-admin: lista de estabelecimentos (2 mil) | 11 | 34 | 28 |
| Super-admin: assinaturas (2 mil) | 10 | 31 | 28 |
| Super-admin: pagamentos (100 mil) | 721 | 3208 | 2634 |

Os números variam uns 15% de uma rodada para outra (a linha dos pagamentos é a de 36 repetições seguidas, porque a
primeira medida saiu ruidosa).

- **Uma função só** custa por volta de 70% a mais para o restaurante onde o banco percorre linhas de outras lojas, porque
  chama a função uma vez por linha.
- **A entregue** fica igual à antiga para o restaurante. O plano mostra o cargo comparado dentro da própria linha, e o
  contador do banco mostra zero chamadas à conferência do cadastro (cenário 144, bloco 7).
- **O super-admin** paga de um a dois centésimos de milissegundo por linha lida. Com 2 mil estabelecimentos são 17 ms a
  mais na lista.

Por isso as regras das tabelas não foram reescritas.

## 5. Arquivos
- `supabase/migrations/20270314_super_admin_ativo_no_cadastro.sql` (nova)
- `supabase/schema.sql` (as linhas que descrevem a guarda)
- `scripts/cenarios-banco/144-super-admin-ativo.sql` (novo) e a linha dele em `scripts/cenarios-banco/rodar.sh`
- `scripts/cenarios-banco/60-vigia-do-banco.sql`, `91-feedbacks-triagem.sql`, `134-so-admin-ativo-mexe-em-usuarios.sql` e
  `135-provedor-fiscal.sql`: o super-admin deles ganhou cadastro ativo e conta. Nenhuma conferência mudou, e os quatro
  também passam com a guarda antiga
- `src/lib/superAdminGuard.test.js` (cinco testes a mais; os quatro de antes estão iguais)
- `src/lib/usuariosSoAdminAtivoSqlGuard.test.js` (rodada 230): uma linha. Ele procura `admin_ativo_no_cadastro` nas
  migrations seguintes e achava esse texto dentro do nome desta. Agora procura a palavra inteira, e continua reprovando
  quem recria a função de lá (conferido com uma migration de mentira)
- `src/features/console/dados/leitura.js` e `console.js` (`conferirAcessoAoConsole`), `src/features/console/hooks/useConsole.js`,
  `src/features/console/desktop/AcessoDesligado.jsx` e `.css` (novos), `src/pages/console/ConsolePage.jsx`
- `src/pages/console/ConsolePage.acessoDesligado.test.jsx` (novo), `src/pages/console/ConsolePage.test.jsx` (quem abre
  aqueles testes tem o acesso valendo) e um comentário em `src/pages/console/ConsoleLoginPage.jsx`
- `docs/08_DECISOES/adr-008.md` (como a guarda está hoje) e a seção 10 de `specs/so-gestao-ativa-muda-a-config.md`

## 6. Critérios de aceite
1. Com a guarda antiga, quem perdeu o acesso usa as 24 funções e lê as tabelas da plataforma. Prova: cenário 144, bloco 1.
   Sem a migration, o cenário para na primeira conferência do bloco 2.
2. Com a de hoje, cada uma das 24 recusa o desligado, o rebaixado, o login sem cadastro e o cadastro sem conta, com a
   frase dela. A lista vem do catálogo do banco: função nova com a guarda e sem prova reprova o cenário. Prova: bloco 2.
3. O super-admin ativo usa as 24, e ele, a administradora, o garçom e o visitante têm o mesmo resultado de antes em todas
   as funções e leituras, comparados um a um. Prova: bloco 2.
4. Em toda tabela com regra que chama a guarda (15, também pelo catálogo), quem perdeu o acesso não lê linha nenhuma.
   A própria linha em `users` continua legível, que é por onde o app e as funções de borda sabem do desligamento.
   Prova: bloco 3.
5. As regras de `users` e `tenants` não entram em círculo. Prova: bloco 3, lendo como super-admin e como administradora.
6. O desligamento vale na chamada seguinte, com o mesmo token, e religar também. O token seguinte do desligado vem sem
   cargo. Prova: bloco 4.
7. A pessoa desligada não se religa: não grava em `users` nem em `auth.users`, e toda função que grava nelas e alguém
   logado alcança tem a guarda. Prova: bloco 4.
8. O cadastro pago pelo site cria a loja com mensalidade, grupos e unidades, conclui uma vez só e a dona entra, sem
   nenhum super-admin ativo no banco. Prova: bloco 5.
9. O caminho do servidor não se alcança com token de pessoa. Prova: bloco 5 e o guarda de texto.
10. A migration se recusa a aplicar com o único super-admin desligado, sem conta ou sem cadastro, e passa num banco novo.
    A consulta da seção 8 diz a mesma coisa em cada caso. Prova: bloco 6, rodando os dois arquivos de verdade.
11. A guarda nunca devolve vazio, continua embutida nas consultas e não lê o cadastro de quem é de restaurante. Prova:
    blocos 4 e 7.
12. A migration aplica duas vezes. Prova: o fim do `rodar.sh`.
13. A suíte reprova quem tirar qualquer parte da guarda. Prova: `superAdminGuard.test.js`, com 12 mutações. E o cenário 144
    reprovou as 19 versões estragadas da migration que foram testadas.
14. No Console, quem perdeu o acesso lê a frase certa e sai pelo botão. Base vazia de verdade continua com o convite para
    criar o primeiro. Falha de internet ou sessão que não vale não acusa ninguém. Prova:
    `ConsolePage.acessoDesligado.test.jsx`, 16 testes: 7 dos 10 da construção e 4 dos 6 da integração vistos falhando antes.

## 7. Casos-limite
- **Desligado com uma chamada em andamento:** a guarda é a primeira conferência de cada função. Uma exportação que já
  tinha começado termina, a seguinte é recusada.
- **Desligado com um formulário aberto:** a ação é recusada com a frase da função ("Apenas a plataforma pode alterar o
  plano de um estabelecimento."), e a tela do desligamento aparece na próxima carga da lista.
- **Internet cai e volta com a pessoa desligada no meio tempo:** a lista velha sai e entra a frase. Se não der para
  confirmar, a lista que já estava fica, com "Não foi possível atualizar os dados.".
- **Desligado com o Console aberto, e trocando de aba ou abrindo os pagamentos de uma loja:** o banco esconde os pagamentos
  sem dar erro, e o recebido do mês viraria R$ 0,00. Nesses dois momentos a tela pergunta se o acesso vale, e a frase entra
  no lugar dos números (ajuste da integração, achado da revisão de segurança).
- **Rebaixado para funcionário de um restaurante:** o token novo traz a loja dele, e ela passaria por base inteira. A lista
  com uma loja só também é conferida (ajuste da integração, achado do revisor). Sem resposta, a lista aparece.
- **Desligado e religado depois de o token renovar:** o token veio sem cargo, e a frase aparece até a pessoa sair e entrar.
- **Promovido a super-admin agora:** só vale quando o token renova ou ao entrar de novo. Já era assim.
- **Desligar entre criar a loja e o primeiro administrador dela** (função de borda `provisionar-estabelecimento`): se a
  criação da conta falhar nesse instante, a loja criada não é desfeita sozinha, e a função avisa que precisa ser
  removida à mão, como já avisa em qualquer falha dessas.

## 8. Ordem segura de publicação
O app novo funciona igual antes e depois da migration: sem ela, `is_super_admin()` já existe e responde "sim" para o
super-admin. A migration não depende da `20270313` nem de outra em aberto.

1. Mesclar e esperar o app subir.
2. **Antes da migration, só leitura.** Rodar a consulta abaixo no SQL Editor. Ela não muda nada.

### A consulta de antes

```sql
SELECT CASE
         WHEN u.role = 'plataforma' AND u.active IS TRUE AND a.id IS NOT NULL THEN '1. continua entrando no Console'
         WHEN u.role = 'plataforma' AND a.id IS NULL THEN '2. fica de fora: cadastro sem conta de acesso'
         WHEN u.role = 'plataforma' THEN '3. fica de fora: desligado'
         WHEN u.id IS NOT NULL THEN '4. fica de fora: a conta diz plataforma e o cadastro diz outro cargo'
         ELSE '5. fica de fora: a conta diz plataforma e não existe cadastro'
       END AS situacao,
       u.name AS pessoa, u.username AS usuario, u.role AS cargo_no_cadastro, u.active AS ativo,
       a.raw_app_meta_data ->> 'gastro_role' AS cargo_na_conta, a.last_sign_in_at AS ultima_entrada
  FROM public.users u
  FULL JOIN auth.users a ON a.id = u.auth_id
 WHERE u.role = 'plataforma'
    OR a.raw_app_meta_data ->> 'gastro_role' = 'plataforma'
 ORDER BY situacao, usuario;
```

Como ler:
- **Tem de vir pelo menos uma linha "1. continua entrando no Console", e ela tem de ser a sua**, com a última entrada
  recente. Sem nenhuma, não aplicar: a migration também se recusaria.
- **2 a 5:** quem deixa de alcançar o Console na hora. Se alguém daqui ainda trabalha na Kora, acertar o cadastro antes
  (cargo `plataforma`, ativo, e `auth_id` igual ao id da conta em Authentication, Users).

### A migration e a conferência de depois

3. Rodar a `20270314_super_admin_ativo_no_cadastro.sql` inteira, de uma vez, no SQL Editor. Se aparecer "Nada foi mudado:
   existe super-admin, mas nenhum com o cadastro ativo...", voltar ao passo 2.
4. **Depois, só leitura.** Tem de vir `is_super_admin` com `prosecdef` falso e `super_admin_ativo_no_cadastro` com
   `prosecdef` verdadeiro, as duas com `provolatile` igual a `s`, `visitante_executa` verdadeiro e o mesmo dono da tabela
   `users`:

   ```sql
   SELECT p.proname, p.prosecdef, p.provolatile, has_function_privilege('anon', p.oid, 'EXECUTE') AS visitante_executa,
          p.proowner::regrole AS dono, c.relowner::regrole AS dono_de_users
     FROM pg_proc p, pg_class c
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('is_super_admin', 'super_admin_ativo_no_cadastro')
      AND c.oid = 'public.users'::regclass
    ORDER BY 1;
   ```
5. Abrir o Console com o seu login: a lista de estabelecimentos aparece. Abrir um cardápio público e entrar num
   restaurante de teste: tudo como antes.

**Para voltar atrás**, na hora e sem perder dado:

```sql
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT COALESCE((auth.jwt() -> 'app_metadata' ->> 'gastro_role') = 'plataforma', false);
$$;
SELECT public.vigia_aceitar('volta_20270314');  -- senão o vigia avisa como mudança feita por fora
```

As consultas e a volta rodaram no Postgres descartável.

## 9. O que mais foi conferido
- **O gancho do token** (`custom_access_token_hook`, 20270118) copia o cargo só do cadastro com `active = true` e o mesmo
  `auth_id`. Então quem tem um token em dia de super-admin é exatamente quem a guarda deixa passar.
- **Funções de borda:** as que atendem a plataforma são `provisionar-estabelecimento` e `importar-dados`, e as duas
  conferem o cadastro ativo (`decidirAcesso`). Nenhuma das outras aceita a plataforma, e nenhuma lê o cargo do token.
- **Arquivos (`storage.objects`):** nenhuma regra chama a guarda. As fotos do delivery usam o cargo de gerente ou
  administrador da loja.
- **Vigia do banco e tarefas agendadas:** as tarefas agendadas pelas migrations (`vigia-do-banco`, `limpar-jarvas-eventos` e
  `limpar-jarvas-contagem-de-uso`) e a de arquivar o registro de atividades (`supabase/ops`) não chamam a guarda. Só a leitura do vigia pelo Console chama, e está entre as 24.
- **Os outros cenários que citam a plataforma** (50, 111, 131, 142 e 143) passam sem mudança: ou não dependem da guarda, ou
  já nasceram com cadastro de super-admin.

## 10. Resíduos
- **TD072 continua aberto:** quem foi desligado de um restaurante ainda grava em várias tabelas até o token vencer.
- **O desligado que fica parado na mesma tela** continua vendo os números que já estavam nela, até trocar de aba, abrir os
  pagamentos de uma loja ou recarregar.
- **`src/types/database.ts`** não ganhou a função nova: o arquivo é gerado lendo a produção. O app não a chama. Regerar
  junto com a próxima rodada que mexer nos tipos.
- **Conta bloqueada só em Authentication** (sem desligar o cadastro) não é vista pela guarda: o token que sobrou vale até
  vencer. O jeito certo de tirar alguém da Kora é desligar o cadastro.

**Resultado:** 14 de 14 critérios em sim. 15 testes novos (5 no guarda e 10 no Console) e 45 conferências no cenário
144. `npm test` 681 arquivos e 11051 testes, lint sem erro, build limpo, e `npm run cenarios-banco` com 2682 conferências
e 0 falhas, a `20270314` aplicando duas vezes. Nada foi aplicado nem lido em produção.

**Na integração** (os dois achados de tela, com a `main` junta): 6 testes a mais no Console. `npm test` 681 arquivos e 11057
testes, lint sem erro, build limpo e `npm run cenarios-banco` com 2682 conferências e 0 falhas.
