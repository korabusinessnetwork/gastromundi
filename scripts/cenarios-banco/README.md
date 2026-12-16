# Cenários de banco (fase 1 do plano de refatoração)

Prova, num Postgres local e descartável, que as quatro funções atômicas do banco fazem o que as
specs da fase 1 dizem: `salvar_combo`, `importar_nota_fiscal`, `excluir_unidade_medida` e
`salvar_subproduto`. Nunca toca o banco de produção.

```
sh scripts/cenarios-banco/rodar.sh      # ou: npm run cenarios-banco
```

Precisa do Postgres 16 instalado (`/usr/lib/postgresql/16/bin`) e de rodar como root, porque o
banco sobe com o usuário `postgres` numa pasta dele (`/var/lib/postgresql/gm-cenarios`, mude com
`CENARIOS_PG_DIR`; a porta é `55432`, mude com `CENARIOS_PG_PORTA`).

## Como funciona

1. `supabase-minimo.sql`: o mínimo do Supabase que o schema espera. São os papéis (`anon`,
   `authenticated`...), o `auth.uid()`, `auth.jwt()` e `auth.role()` lidos de
   `request.jwt.claims`, como o PostgREST faz, e um esqueleto do Storage.
2. `nucleo-anterior.sql`: as tabelas que já existiam no banco antes da primeira migration (gerado
   do `supabase/schema.sql`, sem `tenant_id`).
3. `montar.sh`: aplica os dois e **todas** as migrations em ordem.
4. `00-base.sql`: as ajudas `teste.como(papel, estabelecimento)` e `teste.conferir(...)`, e dois
   estabelecimentos, A e B.
5. `10-` a `40-`: os cenários de cada função. Cada um troca para o papel `authenticated` com o JWT
   de quem age, então a RLS vale como em produção. Os números seguem a tabela de critérios da spec
   da rodada (1.1, 1.2, 1.3 e 1.6).
   `50-tempo-real-isolado.sql` lê as seis tabelas ao vivo como o tempo real faria, com
   visitantes de fora (sem login, Console da plataforma, token com lixo): a regra pode negar,
   nunca dar erro, porque um erro derruba a entrega para todos os estabelecimentos.
   `60-vigia-do-banco.sql` muda o banco por fora de migration (função nova, texto trocado,
   permissão dada a visitante, regra apagada, RLS desligada) e confere que o vigia anota cada
   mudança, que o aceite de uma migration resolve, e que só a plataforma lê o resultado.
6. No fim, as migrations das funções, a do tempo real e a do vigia são aplicadas de novo, para provar que aplicam duas vezes.

## Montagem igual à produção

Desde a Onda 6 (2026-12-16) o banco montado aqui tem o mesmo catálogo que a produção: as mesmas
funções, tabelas, regras de acesso, gatilhos e visões, conferido com a foto de
`supabase/ops/CATALOGO_PARA_COMPARAR.sql` dos dois lados e `comparar-catalogo.mjs`. Para isso:

- o esqueleto do Supabase (`supabase-minimo.sql`) imita também o Vault, que as funções fiscais usam;
- o núcleo anterior (`nucleo-anterior.sql`) tem a `itens_fiscal`;
- a montagem tenta de novo, depois de cada migration seguinte, a que falhou por depender de uma
  posterior. A `20260725_fix_search_path_secdef.sql` ajusta uma função que só a
  `20260748_estoque_subprodutos.sql` cria; em produção elas foram aplicadas fora da ordem dos nomes,
  e a montagem avisa "aplicada depois de 20260748".

Diferença que continua: aqui é Postgres 16, a produção é 17. O 17 não vem pelo apt do Ubuntu desta
máquina. O acesso de visitante às tabelas também difere (o Supabase dá por padrão e confia no RLS),
e o comparador não conta isso.
