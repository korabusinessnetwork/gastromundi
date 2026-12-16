# Log, Onda 6
- 6.1 senha mínima 8 em todo lugar: regra única sessao/regras/senha.js, guarda contra o servidor; vitest 44 arquivos/858 testes nas áreas, lint limpo, deno check do _shared (funções inteiras sem esm.sh na rede).
- 6.2 e 6.3 banco local igual à produção: montagem sem erro, 20270123 (tipos) e 20270124 (regras de plano fora), catálogo 448 x 448 sem diferença; cenários 92/92, src/lib 104 arquivos/1172 testes.
- 6.4 dados das migrations manuais: 12 itens conferidos em produção (leitura), falta real de 16 vendas antigas (R$ 1.272,70); 20270125 com cenário (103/103) e ensaio em leitura batendo.
- 6.5 vigia avisa pelo Sentry: 20270126 com pg_net e DSN do Vault, aviso só de divergência nova; cenário 80 (122/122), guarda verde.
- 6.6 X-14 limite por aparelho (5) e por origem (10) em 10 minutos: 20270127, só impressão da origem por 1h; cenário 90 (135/135), src/lib 107/1185.
- 6.7 pendências do dono reescritas por prioridade, com a lista A do que precisa de autorização em produção.
- 6.8 encerramento: vitest 430 arquivos/6063 testes, lint e build limpos, cenários 135/135; fluxos no navegador 5/13, as mesmas 8 falhas na main de antes (roteiro com Supabase falso de novembro).
- produção (2026-12-16): 20270123 a 20270127 aplicadas, manage-user v18 e provisionar-estabelecimento v15 publicadas, senha mínima do login 8, conexão direta fechada; saúde do Supabase toda verde depois.
