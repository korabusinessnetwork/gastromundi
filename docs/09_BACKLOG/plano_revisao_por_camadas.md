# Plano de revisão do sistema, camada por camada

Pedido do dono (2026-12-07): revisar o sistema inteiro, camada por camada, com as
frentes rodando em paralelo, juntar o que cada uma achar e, a partir disso, montar o
plano de execução.

Este documento diz **como** a revisão roda. O resultado dela vai para
`docs/09_BACKLOG/revisao_2026-12/` e vira o plano de execução.

## Regras da revisão

1. **Só leitura.** Nenhuma frente altera código, banco, Vercel, Asaas ou GitHub. No
   banco de produção, só consultas com `read_only`. Quem precisar provar algo
   escrevendo usa uma transação desfeita no fim, e só o maestro roda isso.
2. **Achado com prova.** Todo achado traz arquivo e linha, ou a consulta que mostrou o
   problema. "Parece" e "provavelmente" não entram.
3. **Uma frente por camada**, cada uma com escopo fechado, para não haver duas olhando a
   mesma coisa sem saber.
4. **O maestro não confia no relatório da frente.** Antes de entrar no plano, todo
   achado crítico ou importante é conferido de novo pelo maestro.
5. **Escrita do dono vale aqui também:** sem travessão e sem emoji nos relatórios.

## As frentes

| # | Frente | O que cobre | Perguntas principais |
|---|---|---|---|
| 1 | Banco de dados | `supabase/schema.sql`, as 164 migrations, as 72 tabelas, funções, gatilhos, índices | Toda tabela com `tenant_id` tem RLS e a policy RESTRICTIVE? Toda função `SECURITY DEFINER` tem `search_path` fixo e permissão certa? O banco de produção bate com o repositório (migration esquecida, objeto sobrando)? Faltam índices nas leituras da tela? |
| 2 | Servidor (funções de borda) | As 12 funções em `supabase/functions` e o `_shared` | Toda chamada confere quem é e de qual estabelecimento, no servidor? Entrada validada? Segredo fora do código e do log? Repetir a chamada não duplica nada (nota, cobrança, estabelecimento)? Erro vira frase clara? |
| 3 | Dados e estado do front | `src/features/*/dados`, os 21 providers de `src/context`, offline e tempo real | A tela só fala com o banco pela camada `dados`? O que acontece sem internet, com internet voltando, com duas abas abertas, com dois aparelhos? Cache de um estabelecimento pode aparecer em outro? |
| 4 | Regras de negócio | `src/features/*/regras` e o que elas decidem: dinheiro, caixa, estoque, fiscal, assinatura, delivery, comandas | Dinheiro sempre em centavos inteiros? Cada regra tem teste? Há regra repetida em dois lugares com resultados diferentes? O que a regra faz com dado vazio, negativo ou estranho? |
| 5 | Telas e uso (Princípio nº 1) | As 94 páginas, as telas de computador e de celular, o Palm, o Console, o site kora.codes | Cada tela é óbvia sem treinamento? Estados de carregando, erro, vazio e sucesso aparecem? Ação destrutiva pede confirmação? Alvo de toque com 44px? Funciona no celular (roteiro de fotos e auditoria de layout em 360, 390 e 412px)? Segue o design system? |
| 6 | Programas fora do navegador | Kora Printer, Ponte, Kora Garçom (Android), bot de cardápio | Instala, abre, atualiza e se recupera sozinho? Funciona sem internet como prometido? Expõe porta ou dado para a rede local sem precisar? |
| 7 | Infra, operação e custo | Workflows do GitHub, Vercel, variáveis de ambiente, Sentry, pg_cron, dependências, backups, custos | O que acontece se um deploy quebrar (como voltar)? Há backup e alguém já testou restaurar? Alertas chegam a alguém? Algo pago crescendo sem teto (IA, banco, Realtime)? |
| 8 | Segurança e dados pessoais (transversal) | Tudo, olhando de fora: login, papéis, multi-estabelecimento, superfícies públicas (cardápio público, kora.codes, Console), LGPD | Um estabelecimento consegue ver ou mudar algo de outro por algum caminho? Um papel faz o que não devia (garçom, caixa, gerente)? Dado pessoal (CPF, telefone, endereço) aparece onde não precisa? Credencial fora do cofre? |
| 9 | Documentação e memória | `docs/` e `memory/` contra o código | O que está escrito ainda é verdade? Decisão tomada que não foi registrada? Regra de negócio documentada que o código não segue (a doc prevalece e precisa ser corrigida ou o código consertado)? |

As frentes 1, 2 e 8 se tocam no isolamento entre estabelecimentos. Para não
duplicar: a 1 olha a regra no banco, a 2 olha se a função a respeita, e a 8 tenta
furar as duas de fora para dentro.

## Como cada frente entrega

Cada frente devolve uma lista de achados neste formato, e nada além:

```
- id: B-07                       (letra da frente e número)
  camada: banco
  gravidade: crítico | importante | menor
  titulo: frase curta do problema
  prova: arquivo:linha, ou a consulta e o que ela devolveu
  impacto: o que acontece com o estabelecimento ou com a Kora, em português simples
  correcao: o que mudar, em uma ou duas frases
  esforco: pequeno (até 1h) | médio (meio dia) | grande (mais de um dia)
  depende_de: ids de outros achados, se houver
```

Gravidade:
- **crítico:** vaza dado entre estabelecimentos, perde dinheiro ou venda, para o caixa, ou
  deixa alguém fazer o que não pode.
- **importante:** erro que o usuário encontra no uso normal, ou risco real que ainda
  precisa de uma condição para acontecer.
- **menor:** acabamento, clareza, dívida técnica sem efeito no uso.

Cada frente também entrega uma linha de **"o que está bom e não precisa mexer"**,
para o plano de execução não gastar tempo reabrindo o que já funciona.

## Como roda em paralelo

1. **Preparação (maestro, 15 min):** congela a versão revisada (o commit da main), lê
   `memory/` e o `CLAUDE.md`, e passa a cada frente o escopo, as perguntas e o formato
   acima.
2. **Rodada paralela (as 9 frentes ao mesmo tempo):** cada frente é um agente separado,
   só de leitura, com a mesma versão do código. Consultas ao banco de produção só em
   modo leitura.
3. **Junção (maestro):**
   - junta as listas e remove os repetidos (o mesmo problema achado por duas frentes vira
     um achado, com as duas provas);
   - liga os achados que formam uma cadeia (por exemplo, uma policy frouxa no banco mais
     uma função que não confere o papel);
   - **confere de novo** cada achado crítico e importante, com a prova na mão; o que não
     se confirma sai da lista, com o motivo;
   - dá a cada achado uma **nota de prioridade**: gravidade (crítico 9, importante 3, menor
     1) vezes alcance (todos os estabelecimentos 3, alguns 2, um caso raro 1), dividido pelo
     esforço (pequeno 1, médio 2, grande 4).
4. **Relatório da revisão:** `docs/09_BACKLOG/revisao_2026-12/RELATORIO.md`, com:
   - o resumo para o dono, em uma página;
   - a tabela de achados confirmados, da maior nota para a menor;
   - o que foi descartado e por quê;
   - o que está bom e não precisa mexer.

## Do relatório ao plano de execução

O plano de execução sai do relatório, em ondas, e **o dono aprova antes de começar**:

- **Onda 0, agora:** todo achado crítico. Cada um vira uma rodada própria (PR, CI verde,
  merge), na ordem da nota.
- **Onda 1, esta semana:** importantes de nota alta, agrupados por camada para não abrir
  o mesmo arquivo três vezes.
- **Onda 2, próximas semanas:** o resto dos importantes e os menores que custam pouco.
- **Fica anotado:** menores de esforço grande, para quando houver motivo.

Cada item do plano de execução diz: o que muda para quem usa, o critério de pronto (o
teste ou a conferência que prova), o esforço e se precisa de migration, de publicação de
função ou de alguma decisão do dono (custo, regra de negócio).

## Custo e tempo

- Nove agentes em paralelo custam mais tokens que uma revisão em série, mas terminam em
  uma rodada em vez de nove. Estimativa: de 1h a 2h de relógio, mais a junção.
- Nada pago fora da assinatura do Claude: as consultas ao banco são de leitura, e as
  fotos de tela rodam aqui mesmo.

## Fora desta revisão

- Teste de carga (já existe `scripts/teste-de-carga`, roda à parte).
- Teste com usuário real no salão: a revisão aponta o que testar, mas não substitui.
- Mudar qualquer coisa: a revisão só levanta e prova; quem muda é o plano de execução.
