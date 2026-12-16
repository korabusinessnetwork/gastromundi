# Tarefas, Onda 6 (plano do que faltou, seção 3 em código; seções 1, 2 e 4 viram pendências)

- [x] 6.1 Senha mínima igual em todo lugar (3.2): 8 caracteres no cadastro de funcionário, no cadastro pelo Console e nas funções do servidor. Pronto: testes das regras e das telas, deno check sem erro novo. Publicar as funções e mudar o mínimo do login do Supabase vão para a autorização. depende: nada. trilha: senha
- [x] 6.2 Repositório igual à produção em products.fator_consumo_estoque (3.5): migration sem efeito em produção, schema.sql. Pronto: guarda, banco local aplica duas vezes. depende: nada. trilha: banco
- [x] 6.3 Banco local de testes mais fiel (3.4): itens_fiscal no núcleo e os erros de montagem corrigidos. Pronto: montagem sem erro, cenários verdes. depende: nada. trilha: banco
- [x] 6.4 Conferir os dados das migrations "rodar manualmente" (3.3): comparar em leitura as tabelas de cadastro inicial entre repositório e produção, relatório em docs/09_BACKLOG, correção em migration se faltar algo. Pronto: relatório com cada diferença classificada. depende: 6.3. trilha: banco
- [x] 6.5 Aviso do vigia pelo Sentry (3.1): divergência nova manda evento ao Sentry pelo pg_net, sem dado de cliente; sem pg_net ou sem DSN, não faz nada. Pronto: cenário no banco local da montagem do evento, guarda. depende: 6.3. trilha: banco
- [x] 6.6 Limite de pedidos por rede na vitrine do delivery (3.6, X-14): teto por endereço de rede e estabelecimento, folgado para não barrar cliente de verdade. Pronto: cenário no banco local, guarda, mensagem clara na tela. depende: 6.3. trilha: banco
- [x] 6.7 Pendências do dono: seções 1, 2 e 4 do plano com passo a passo em PENDENCIAS-DO-MATHEUS.md, e a lista do que precisa de autorização para produção. depende: 6.1 a 6.6. trilha: docs
- [x] 6.8 Encerramento: suíte, lint, build, cenários de banco, nota de atualização, relatório final e PR. O merge espera o dono, porque há migration ainda não aplicada (regra do CLAUDE.md). depende: tudo.
