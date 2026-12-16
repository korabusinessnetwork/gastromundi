# Decisões, Onda 6

- **Execução em sequência, sem frentes paralelas:** as tarefas são pequenas e quase todas mexem em migrations, que só o maestro pode alterar (paralelismo.md). Paralelizar custaria mais do que economiza.
- **Branch:** a da sessão (`claude/inspiring-rubin-lep162`), por regra do ambiente, em vez de `full-auto/<slug>`.
- **Produção:** nenhuma mudança em produção sem autorização do dono (pedido do dono ao abrir a onda). Tudo o que precisa de produção vai numa mensagem só, no fim.
- **6.1, mínimo de 8 e só o tamanho:** 8 é o que o cadastro pelo site já pedia. Mistura de letras e números continua só no cadastro pelo site; no PDV ela dificultaria a digitação do garçom. Senhas antigas de 6 continuam valendo (o mínimo vale ao criar ou trocar).
- **6.3, Postgres 16 no banco local:** o 17 da produção não está no apt desta máquina e o repositório do PostgreSQL está fora da rede. Registrado no README dos cenários.
- **6.2, regras de plano fora do repositório (20270124):** pela decisão 050, para o banco montado das migrations sair igual à produção. Reaplicar a Camada 2 da 20260717 quando houver mais de um plano.
- **6.5, aviso pelo Sentry via pg_net:** em vez de função de borda agendada, que pediria guardar no banco uma chave para chamá-la. Só divergência nova avisa; cada conjunto de objetos é um problema novo no Sentry.
- **6.6, números folgados (5 por aparelho, 10 por origem, em 10 minutos):** barrar cliente de verdade custa venda; quem forja cabeçalho só volta ao que era antes.
- **6.8, sem merge na main:** há migrations ainda não aplicadas em produção; pelo CLAUDE.md o merge espera o dono.
