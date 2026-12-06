# Tempo real por estabelecimento e sinais de infraestrutura no Console

Pedido do dono em 2026-12-05, rodado no modo Full Automático, em seguida ao plano
`docs/01_ARQUITETURA/capacidade-e-custos.md`.

## Origem

O plano de capacidade apontou que as assinaturas de mudanças ao vivo (Supabase Realtime,
`postgres_changes`) assinam a tabela inteira e deixam só a RLS separar os estabelecimentos. No
Supabase, cada mudança é então conferida contra todos os aparelhos conectados de todos os
clientes. É o primeiro ponto a travar com volume.

## Tarefa 1, filtro do tempo real por estabelecimento

### Escopo

- `src/lib/dados/tempoReal.js` passa a ser o único ponto que monta assinatura, e acrescenta
  sozinho `tenant_id=eq.<id>` em INSERT e UPDATE.
- O id vem do token de acesso da sessão (`app_metadata.tenant_id` do JWT), o mesmo valor que
  `public.tenant_atual_id()` usa na RLS. O `session.user` não serve: o `tenant_id` é injetado pelo
  `custom_access_token_hook` só no token.
- DELETE não aceita filtro no Supabase: continua sem filtro, e o evento que chegar com
  `tenant_id` de outro estabelecimento no registro antigo é descartado antes de chegar à tela.
- Sem estabelecimento no token (super-admin da plataforma, ou sessão ainda sem token): assina
  como antes, sem filtro.
- Troca de login sem recarregar a página: a assinatura escuta a autenticação e refaz o canal
  quando o estabelecimento do token muda. Assim nenhum provider precisa mudar.
- As quatro assinaturas próprias (`assinarVendas`, `assinarComandas`, `assinarSaldos`,
  `assinarInsightsJarvas`) passam a usar o mesmo ponto.
- Delivery: o Realtime aceita um filtro só por assinatura. O espelho de `pending` passa a filtrar
  por estabelecimento e confere `created_by === "delivery"` no próprio retorno.

### Fora de escopo

- Trocar `postgres_changes` por Broadcast do banco (correção de longo prazo do plano).
- Qualquer migration ou mudança de RLS. O filtro é economia de trabalho do banco; quem garante o
  isolamento continua sendo a RLS.

### Critério de pronto

1. Toda assinatura do estabelecimento sai com `tenant_id=eq.<id>` em INSERT e UPDATE (teste).
2. DELETE sem filtro e DELETE de outro estabelecimento descartado (teste).
3. Super-admin sem filtro (teste).
4. Mudança de estabelecimento no token refaz o canal; cancelar antes do token chegar não deixa
   canal aberto (teste).
5. Suíte, lint e build verdes.

## Tarefa 2, sinais de infraestrutura no Dashboard do Console

### Escopo

- Bloco novo no fim da aba Dashboard do Console: "Infraestrutura", com a fase atual pelo número
  de clientes pagantes (em dia mais em atraso), o que assinar nessa fase, a próxima mudança de
  fase, e a tabela de sinais do plano.
- Sinais que o Console calcula sozinho (primeiro cliente pagante, mais de 50, 200 clientes)
  aparecem como "Agora" ou "Ao chegar em N clientes".
- Sinais que o navegador não mede (processador, memória, conexões ao vivo, disco, e-mails, erros)
  dizem "Conferir no painel" e levam ao relatório do projeto no Supabase, montado a partir de
  `VITE_SUPABASE_URL`, ou ao painel do serviço correspondente.
- Regras puras com teste em `src/features/console/regras/infraestrutura.js`; componente
  `InfraestruturaConsole.jsx` com `.css` próprio.

### Critério de pronto

1. Fase certa para 0, 1, 50, 51, 200 e 201 clientes pagantes (teste).
2. O bloco aparece no Dashboard com a fase, o que assinar e a tabela (teste de componente).
3. Sem travessão e sem emoji no texto de tela (guardas da suíte).
4. Suíte, lint e build verdes.

## Decisões tomadas no lugar do dono

- Cliente que conta para a fase é quem paga: em dia mais em atraso, sem bloqueados nem teste.
- O link do Supabase vai para a página de relatórios do projeto, que abre no projeto certo sem
  depender de caminho interno de cada gráfico.
- O estado do Full Automático desta execução ficou só local, porque outra sessão usa o mesmo
  repositório e a pasta `.full-auto/` é versionada.
