# Scripts operacionais

SQL que alguém roda **à mão** no SQL Editor do Supabase, uma vez ou em momento
escolhido. Nada aqui é migration: a CLI não aplica estes arquivos, e o schema
de produção continua sendo `supabase/schema.sql` mais `supabase/migrations/`.

| Arquivo | Para que serve | Quando rodar |
|---|---|---|
| `DIAGNOSTICO_MIGRATIONS.sql` | Só leitura. Confere no catálogo do Postgres se cada objeto que as migrations criam existe de fato, marcando o que falta | Quando houver suspeita de migration que não chegou ao banco |
| `APLICAR_FALTANTES.sql` | Reaplica as duas migrations que o diagnóstico de julho de 2026 achou faltando (`20260714` e `20260721`). Idempotente | Histórico; só rodar de novo se o diagnóstico voltar a apontar essas duas |
| `AUDITORIA_RLS_TENANT.sql` | Só leitura. Acha policy ampla em tabela que tem `tenant_id` sem filtrar por estabelecimento | Depois de criar tabela ou policy, e em auditoria |
| `CATALOGO_PARA_COMPARAR.sql` | Só leitura. Foto do catálogo (funções, tabelas, regras de acesso, gatilhos, visões) para comparar a produção com o banco montado do repositório, com `scripts/cenarios-banco/comparar-catalogo.mjs` | Antes de ligar algo que dependa de produção e repositório iguais, e em auditoria |
| `CUTOVER_SUBDOMINIO_renomear_auth.sql` | Move o e-mail de Auth de cada usuário para o namespace do próprio estabelecimento | **Ainda não rodado.** Só na virada do login por subdomínio (ADR-009) |

## Vigia do banco (X-16, migration `20270121_vigia_do_banco.sql`)

Todo dia às 6h17 de Brasília o `pg_cron` roda `vigia_conferir()`, que compara funções,
tabelas, regras de acesso, gatilhos, buckets e agendamentos com a referência gravada pela
última migration. O que mudou por fora aparece no Dashboard do Console, bloco Vigia do banco.

- **Toda migration termina com** `SELECT public.vigia_aceitar('<nome do arquivo sem .sql>');`.
  O guarda `src/lib/vigiaDoBancoSqlGuard.test.js` reprova a suíte se faltar.
- **Apareceu uma divergência:** se a mudança foi de propósito, escreva a migration que a registra
  (ela aceita a referência ao terminar). Se não foi, desfaça no banco; o aviso some na próxima
  conferência. Para conferir na hora, no SQL Editor: `SELECT public.vigia_conferir();`.
- **O que cada migration mudou:** `SELECT migration, aceito_em, mudancas FROM public.vigia_aceites ORDER BY id DESC;`.
- **Sem pg_cron** a migration aplica e avisa; ligue em Database, Extensions, pg_cron e reaplique.
- **Aviso por e-mail (20270126):** divergência nova manda um evento ao Sentry pelo `pg_net`, com só os nomes dos objetos. Precisa do DSN do Sentry no Vault: `SELECT vault.create_secret('<DSN do Sentry>', 'vigia_sentry_dsn');`, e do alerta de "novo problema" ligado no Sentry. Sem o DSN, não avisa e a conferência segue.

## Scripts de um estabelecimento

Ficam numa subpasta com o nome dele, para nada específico de um cliente ficar
misturado com o que vale para todos (decisão 017, white-label).

- `casacoffee/`: go-live, tema e layout da Casa Coffee. Roteiro em
  `docs/05_FLUXOS/golive-casacoffee.md`.
