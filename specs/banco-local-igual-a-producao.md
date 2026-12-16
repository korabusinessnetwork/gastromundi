# Banco local igual à produção (Onda 6, tarefas 6.2 e 6.3)

Origem: itens 3.4 e 3.5 de `docs/09_BACKLOG/revisao_2026-12/PLANO_DO_QUE_FALTOU.md`. Modo Full
Automático, entrevista respondida pelo maestro (`.full-auto/DECISOES.md`).

## Problema

O banco montado das migrations (`scripts/cenarios-banco`) dava 6 erros de montagem e saía diferente
da produção: faltavam a `itens_fiscal` e as funções fiscais do cofre, a coluna
`fator_consumo_estoque` e as alíquotas tinham precisão livre, e nove regras de plano existiam só no
repositório.

## Árvore resolvida

- **Postgres 17?** Não dá nesta máquina (só o 16 no apt do Ubuntu; o repositório do PostgreSQL está
  fora da rede permitida). Fica registrado no README.
- **Vault:** imitação mínima no esqueleto do Supabase, com o segredo em texto puro, porque o banco é
  descartável e nunca recebe segredo de verdade.
- **Migration fora de ordem (20260725):** tentar de novo depois de cada migration seguinte, como foi
  em produção, e avisar; erro de verdade continua aparecendo.
- **Tipos de coluna:** migration que escreve o tipo final e só mexe na coluna diferente (sem efeito
  em produção).
- **Regras de plano:** decisão 050 (um plano só); migration que as tira, sem efeito em produção.

## Critérios de aceite

1. A montagem não tem nenhum erro; só o aviso da 20260725 (`npm run cenarios-banco`).
2. Cenários verdes, com as migrations novas aplicando duas vezes (`npm run cenarios-banco`).
3. A foto do catálogo da produção e a do banco montado batem: zero só na produção, zero só no
   repositório, zero diferentes (`comparar-catalogo.mjs`, produção lida só em leitura).
4. Guardas das migrations 20270123 e 20270124 na suíte, e toda migration nova termina com o aceite
   do vigia (guarda existente).

## Resultado da review (rodada 164)

Aprovado. 1: zero erro, um aviso. 2: 92 conferências, 0 falhas. 3: 448 objetos de cada lado, 0, 0
e 0. 4: guardas verdes, `src/lib` com 104 arquivos e 1172 testes. As migrations 20270123 e 20270124
ainda não estão em produção (não mudam nada lá, mas o aceite do vigia precisa delas aplicadas para
o repositório e a referência seguirem juntos): vão para a autorização do dono.
