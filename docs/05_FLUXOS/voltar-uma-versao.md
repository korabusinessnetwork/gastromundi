# Voltar uma versão ruim

Roteiro da rodada 1.6 da revisão de 2026-12 (achado I-13). Cada peça do sistema volta de um
jeito diferente. Antes de qualquer passo, anote o que quebrou e desde quando: é o que
decide até onde voltar.

## 1. O site e o sistema no navegador (Vercel)

A Vercel guarda todas as publicações anteriores. Voltar não precisa de código.

1. Entre no projeto na Vercel e abra **Deployments**.
2. Ache a última publicação de **Production** que funcionava (a data e o commit aparecem na
   linha).
3. Nos três pontinhos dela, escolha **Promote to Production** (ou **Instant Rollback**).
4. Em um ou dois minutos, o kora.codes e os endereços dos estabelecimentos voltam a servir
   essa versão.

Depois, corrija o problema num PR normal. O próximo push na `main` publica de novo por cima do
rollback.

Cuidado: se a versão ruim veio junto com uma migration, voltar só o site deixa o site antigo
contra o banco novo. Veja a seção 3 antes.

## 2. As funções do servidor (Supabase Edge Functions)

A publicação é manual e sempre sai do código que está na pasta. Para voltar uma função:

1. Ache o último commit em que a função funcionava (`git log -- supabase/functions/<nome>`).
2. Numa cópia limpa do repositório, faça `git checkout <commit> -- supabase/functions/<nome> supabase/functions/_shared`.
3. Publique só essa função:
   `npx -y supabase@2.20.12 functions deploy <nome> --project-ref jgdvylwiuqgjtavffguc --no-verify-jwt --use-api`
4. Confira na lista de funções do painel do Supabase que a data de publicação é a de agora.
5. Volte a pasta ao estado da `main` (`git checkout main -- supabase/functions`) para não
   commitar a versão antiga por engano.

## 3. O banco (migrations)

Migration não tem volta automática. O caminho é sempre uma migration nova que desfaz o que
a anterior fez:

1. Leia a migration que causou o problema e escreva a inversa num arquivo novo
   (`supabase/migrations/AAAAMMDD_desfaz_<nome>.sql`): `DROP` do que ela criou e `CREATE OR
   REPLACE` da definição anterior de cada função que ela trocou (a anterior está na migration
   mais nova antes dela que recria a mesma função).
2. Teste a inversa numa transação desfeita (`begin; ...; rollback;`) antes de aplicar.
3. Aplique e confira no catálogo (`pg_policies`, `pg_get_functiondef`, `pg_indexes`).

Hoje não há backup do banco (ver o relatório da revisão, achado I-01). Dado apagado ou
alterado por engano não volta. Por isso, migration que apaga ou reescreve dado só roda depois
de uma cópia (`select ... into` numa tabela de reserva) ou depois de o backup existir.

## 4. Kora Printer

O Kora Printer se atualiza sozinho para a versão mais nova publicada no GitHub, e o
atualizador recusa versão menor que a instalada. Para voltar:

1. Corrija o problema e publique uma versão **maior** (por exemplo 1.4.1) com o conteúdo da
   versão boa. É o único jeito de chegar a quem já atualizou.
2. Se for urgente, apague a release ruim no GitHub (**Releases**, a versão, **Delete**). Quem
   ainda não atualizou não pega mais a versão ruim.

## 5. App do garçom (Android)

O APK sai do CI a cada mudança em `android-garcom/`. Para voltar, instale no celular o APK do
último run verde que funcionava (aba **Actions**, o run, artefato `kora-garcom-apk`).
