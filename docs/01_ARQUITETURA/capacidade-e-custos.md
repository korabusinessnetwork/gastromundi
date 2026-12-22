# Capacidade e custos de infraestrutura por número de clientes

Planejamento feito em 2026-12-05, a pedido do dono: o que assinar, e em que ordem, para o
sistema aguentar 200 e 500 estabelecimentos usando em ritmo de pico (almoço e jantar ao mesmo
tempo em todos).

Preços em dólar, conferidos nas páginas oficiais na data acima (Supabase e Vercel). Para real,
use o câmbio do dia mais o IOF de compra internacional no cartão. Como referência rápida,
US$ 1 ≈ R$ 5,80 já com IOF. Revise os preços antes de assinar: eles mudam.

## Resumo para decidir

| Fase | Clientes | O que assinar | Custo mensal aproximado |
|------|----------|---------------|-------------------------|
| 0, hoje | piloto, sem cobrança | nada além do que já existe | US$ 0 |
| 1, primeiro cliente pagante | 1 a 50 | Vercel Pro, Supabase Pro, e-mail próprio grátis | US$ 45 a 50 (≈ R$ 270) |
| 2, crescimento | 50 a 200 | servidor do banco maior, recuperação por ponto no tempo, monitor de erros pago | US$ 300 a 450 (≈ R$ 1.750 a 2.600) |
| 3, escala | 200 a 500 | servidor grande, ambiente de teste separado, segunda vaga na Vercel | US$ 550 a 750 (≈ R$ 3.200 a 4.350) |

Por cliente, o custo cai com a escala: perto de R$ 10 por mês com 200 clientes e perto de
R$ 7 com 500. A infraestrutura não é o gargalo do negócio; o risco real está no ponto técnico
da seção "O que precisa mudar no código antes dos 200".

## De onde vêm os números (premissas de alto fluxo)

O que o sistema usa hoje, medido no código:

- **Banco, login, arquivos, tempo real e funções no servidor:** um projeto Supabase só, com
  todos os estabelecimentos separados por RLS.
- **Telas:** site estático na Vercel, com domínio `kora.codes` e um subdomínio por cliente.
- **Funções no servidor:** emissão, cancelamento e reenvio de NFC-e direto na Sefaz (sem
  provedor fiscal pago), certificado, cadastro, provisionamento, importação, Jarvas e leitura de
  cardápio por foto.
- **Tempo real:** mesas, cozinha, delivery, comandas pendentes, vendas, estoque e alertas do
  Jarvas atualizam sozinhos em todos os aparelhos.
- **Consultas periódicas:** trava da comanda a cada 30 segundos e Dashboard a cada minuto.
- **IA:** Jarvas usa a API da Anthropic (paga por uso); leitura de cardápio usa o Gemini (camada
  grátis).
- **Kora Printer, ponte local e app do garçom** rodam no aparelho do cliente, sem custo nosso.

Premissas por estabelecimento em pico:

- 5 aparelhos ligados ao mesmo tempo (caixa, cozinha, dois garçons, gerente).
- 300 pedidos por dia num restaurante movimentado, cada pedido mexendo em cerca de 8 linhas
  das tabelas que atualizam ao vivo, entregue a 3 aparelhos em média.
- 10 a 30 MB de dados novos por mês (pedidos, itens, pagamentos, notas, registro de atividade).
- 10 pessoas da equipe com login.

| Recurso | 200 clientes | 500 clientes | Incluso no Supabase Pro |
|---------|-------------|--------------|-------------------------|
| Conexões ao vivo simultâneas | ≈ 1.000 | ≈ 2.500 | 500 |
| Mensagens ao vivo por mês | ≈ 45 milhões | ≈ 110 milhões | 5 milhões |
| Pessoas com login (MAU) | ≈ 2.000 | ≈ 5.000 | 100.000 |
| Tamanho do banco depois de 1 ano | ≈ 35 GB | ≈ 90 GB | 8 GB |
| Notas fiscais (chamadas de função) por mês | ≈ 1,8 milhão | ≈ 4,5 milhões | 2 milhões |
| Tráfego de saída do banco por mês | ≈ 300 GB | ≈ 750 GB | 250 GB |
| Arquivos (logos, fotos de cardápio) | ≈ 10 GB | ≈ 25 GB | 100 GB |

Leitura da tabela: login e arquivos sobram por muito tempo. O que estoura primeiro é o tempo
real (conexões e mensagens), depois o processamento do banco.

## Fase 1, primeiro cliente pagante (1 a 50 clientes)

Assinar **antes da primeira cobrança**, não por volume, mas por contrato e por segurança.

| Item | Por quê | Custo |
|------|---------|-------|
| **Vercel Pro** (1 vaga) | O plano grátis da Vercel é proibido para uso comercial. Vender o sistema hospedado nele quebra os termos e a conta pode ser suspensa. | US$ 20 |
| **Supabase Pro** | O plano grátis pausa o projeto parado, não tem backup diário e tem limites baixos. Já vem com o servidor Micro (1 GB) pago pelo crédito incluso. | US$ 25 |
| **E-mail próprio para o login** (SMTP) | O envio de e-mail embutido do Supabase é para teste, com limite muito baixo por hora. Com vários cadastros no mesmo dia, a confirmação de conta e o "esqueci a senha" deixam de chegar. Resend ou Brevo na camada grátis atendem esta fase. Conferir se o SMTP próprio já está ligado no painel do Supabase. | grátis |
| **Monitor de queda** (UptimeRobot ou Better Stack) | Avisa no celular se o site ou o banco cair, antes do cliente ligar. | grátis |
| Monitor de erros (Sentry) | Já está no código; a camada grátis aguenta esta fase. | grátis |

**Configuração obrigatória junto:** no Supabase Pro, o teto de gastos vem ligado e, com ele
ligado, o tempo real **para de aceitar conexões acima de 500**. Com 5 aparelhos por cliente,
isso acontece perto dos 100 clientes. Desligar o teto quando passar de 70 clientes e ligar um
alerta de gasto no lugar.

Total: cerca de US$ 45 a 50 por mês.

## Fase 2, até 200 clientes

Assinar em etapas, conforme os gatilhos da última seção, não tudo de uma vez.

| Item | Quando | Custo mensal |
|------|--------|--------------|
| Supabase Pro | já assinado | US$ 25 |
| **Servidor do banco Medium** (4 GB) no lugar do Micro | a partir de 50 a 80 clientes, ou antes se o uso de processador passar de 70% no pico | US$ 60, menos US$ 10 de crédito |
| **Recuperação por ponto no tempo (PITR), 7 dias** | a partir de 50 clientes. O backup diário perde até 24 horas de vendas e notas fiscais de todos os clientes. Com PITR dá para voltar ao minuto antes do problema. Exige servidor Small ou maior. | US$ 100 |
| Conexões ao vivo além de 500 | automático com o teto de gastos desligado | ≈ US$ 10 |
| Mensagens ao vivo além de 5 milhões | automático | US$ 50 a 100 (cai bastante com a correção de código abaixo) |
| Tráfego, disco e funções além do incluso | automático | US$ 10 a 20 |
| **E-mail Resend Pro** (50 mil e-mails) | quando passar de 100 e-mails por dia | US$ 20 |
| **Sentry Team** | quando a camada grátis de erros acabar antes do fim do mês | US$ 26 |
| Vercel Pro | já assinado | US$ 20 |

Total: cerca de US$ 300 a 450 por mês.

## Fase 3, até 500 clientes

| Item | Quando | Custo mensal |
|------|--------|--------------|
| **Servidor do banco Large** (2 processadores dedicados, 8 GB) | a partir de 200 a 250 clientes. Se o processador seguir acima de 70% no pico, subir para XL (US$ 210). | US$ 110, menos US$ 10 de crédito |
| PITR 7 dias (avaliar 14 dias por US$ 200) | já assinado | US$ 100 |
| Conexões ao vivo (≈ 2.500) | automático | ≈ US$ 20 |
| Mensagens ao vivo | automático | US$ 100 a 250 |
| Tráfego, disco e funções além do incluso | automático | US$ 40 a 60 |
| **Projeto Supabase de teste separado** (Micro) | a partir de 200 clientes. Hoje não há ambiente de teste: toda mudança de banco cai direto na produção de todos. | US$ 10 |
| Vercel Pro, segunda vaga | quando entrar a segunda pessoa no desenvolvimento | US$ 20 |
| Resend Pro e Sentry Team | já assinados | US$ 46 |

Total: cerca de US$ 550 a 750 por mês.

**O que não precisa assinar mesmo com 500 clientes:** Supabase Team (US$ 599 por mês). Ele
traz certificações (SOC 2, ISO 27001), login único no painel e suporte com prazo garantido, não
mais capacidade. Só vale quando um cliente grande, como uma rede, exigir isso em contrato.

## Custos que crescem com o uso, fora da infraestrutura

- **Jarvas (IA da Anthropic):** cobra só a pergunta livre que a pessoa manda à IA. As perguntas
  prontas do menu, a busca, a recusa feita no aparelho e os avisos do motor não chamam a IA (rodada
  217, decisão 053). O limite diário vem do plano (`planos.jarvas_perguntas_dia`, migration
  `20261230_jarvas_limite_diario.sql`): o Completo, plano do pacote do kora.codes, com o Jarvas
  simples, 10 perguntas livres por dia (decisão 055, de 2026-12-22); o Avançado com o forte, 50;
  os outros planos sem o Jarvas. A conferência do plano e da permissão Jarvas no banco e na
  função de borda entrou na rodada 222 (migration `20270222_jarvas_portas_do_plano.sql`).
  Modelo Claude Haiku 5.5, a US$ 0,10 por milhão de tokens de entrada e US$ 0,50 de saída (preço
  conferido em 2026-11-03; leitura do cache a 0,1 vez e gravação a 1,25 vez da entrada). Medido
  com `montarPedidoJarvas` depois da rodada 221, a 2,5 caracteres por token (estimativa; a
  contagem real sai da avaliação com a chave, `specs/jarvas-numeros-certos.md`):
  - pergunta típica: cerca de 4.400 tokens de entrada (11 mil caracteres), dos quais cerca de
    2.600 são as instruções, iguais para todos e guardadas no cache de 5 minutos; com uns 700 de
    saída, perto de US$ 0,0008 por pergunta sem cache e US$ 0,0006 com;
  - pior caso: o bloco de dados tem teto de 8 mil caracteres, que vale para qualquer dado (o último
    passo deixa só os totais; com todo texto no máximo e cheio de aspas, emoji ou caractere de
    controle, o bloco fica em cerca de 4.800, medido no teste), então a entrada fica em no máximo
    cerca de 6.500 tokens sem histórico e 11.300 com o histórico cheio; com a saída no teto (4.096
    tokens), cerca de US$ 0,0032 por pergunta.
  Por cliente e por mês (31 dias): 10 perguntas livres por dia custam perto de US$ 0,25; o pior
  caso garantido do plano forte (50 por dia, todas no teto prudente de US$ 0,004) é US$ 6,20, e
  o do simples (10 por dia) é US$ 1,24. Com 200 clientes fazendo 10 perguntas livres por dia, são
  cerca de US$ 50 por mês; com 500, cerca de US$ 125. A contagem de uso por estabelecimento e por
  dia (`jarvas_contagem_de_uso`, rodada 221) guarda os tokens de verdade, sem o texto da pergunta,
  por 90 dias. Proteção na conta da Anthropic (ação do dono): chave só do Jarvas, teto mensal de
  US$ 50 e alertas por e-mail em US$ 10 e US$ 25, subindo o teto conforme entram clientes com o
  Jarvas: cada cliente do pacote (Completo, simples) custa até US$ 1,24 por mês no pior caso, e
  cada um do Avançado (forte) até US$ 6,20. Uns 40 clientes do pacote no pior caso já enchem o
  teto de US$ 50. Conferir o preço vigente do modelo antes de fechar o preço dos planos.
- **Leitura de cardápio por foto (Gemini):** a camada grátis tem limite por minuto e por dia e
  pode travar num dia de muitos cadastros. A camada paga custa centavos por cardápio. Passar
  para a paga quando os cadastros começarem a falhar por limite.
- **Asaas (cobrança da mensalidade):** sem assinatura fixa, cobra uma taxa por boleto, Pix ou
  cartão recebido. Entra no custo de venda, não de infraestrutura.
- **App do garçom na Play Store:** conta de desenvolvedor do Google, US$ 25 uma vez só, se for
  publicar na loja em vez de instalar pelo arquivo.

## O que precisa mudar no código antes dos 200

Isso não é assinatura, mas define se as assinaturas acima bastam.

1. **Filtrar o tempo real por estabelecimento.** Feito em 2026-12-06
   (`src/lib/dados/tempoReal.js`, spec `specs/tempo-real-e-sinais-de-infraestrutura.md`); o
   texto abaixo fica como registro do motivo. Hoje as telas de mesas, cozinha e delivery
   assinam a tabela inteira e deixam a RLS separar o que cada um vê. No Supabase, isso faz cada
   pedido de qualquer cliente ser conferido contra todos os aparelhos conectados de todos os
   clientes: com 2.500 aparelhos, um pedido vira 2.500 checagens no banco. É o primeiro ponto a
   travar o sistema com volume, e nenhum servidor maior resolve de forma barata. Correção curta:
   acrescentar o filtro do estabelecimento em cada assinatura (`tenant_id=eq.<id>`). Correção de
   longo prazo: trocar para o modo de transmissão do banco (Broadcast), que o Supabase recomenda
   para escala. **Broadcast pronto em código em 2026-12-06**, atrás da chave
   `VITE_TEMPO_REAL_BROADCAST`: migration `20261231_tempo_real_broadcast.sql` e a etapa 2 em
   `supabase/ops/TEMPO_REAL_BROADCAST_ETAPA2.sql`. Só vale depois de aplicar os dois e ligar a chave.
2. **Teste de carga** simulando 200 estabelecimentos em pico antes de chegar lá, para confirmar
   o tamanho do servidor com número medido e não estimado. **Roteiro pronto** em
   `scripts/teste-de-carga/` (2026-12-06); ainda não rodado, porque exige um projeto Supabase de
   teste com estabelecimentos de teste.
3. **Índice por estabelecimento** conferido nas tabelas grandes (pedidos, itens, vendas,
   registro de atividade), e uma rotina para arquivar o registro de atividade antigo, que é a
   tabela que mais cresce. **Índices:** já cobertos pelo `src/lib/indicesTenantSqlGuard.test.js`,
   que reprova a suíte se uma tabela consultada pelo app não tiver índice começando por
   `tenant_id`. **Arquivamento:** migration `20270101_operator_logs_arquivo.sql` (move para
   `operator_logs_arquivo` o que tem mais de 180 dias, sem apagar) e o agendamento semanal em
   `supabase/ops/OPERATOR_LOGS_AGENDAR_ARQUIVO.sql`.

## Gatilhos, o que observar no painel para saber a hora de assinar

Esta tabela também aparece no Dashboard do Console, no bloco Infraestrutura, com a fase
calculada pelos clientes pagantes (`src/features/console/regras/infraestrutura.js`). Mudou o
plano, mude os dois juntos.

| Sinal no painel do Supabase ou da Vercel | Ação |
|------------------------------------------|------|
| Vai cobrar o primeiro cliente | Vercel Pro, Supabase Pro, SMTP próprio, monitor de queda |
| Mais de 50 clientes ativos | PITR 7 dias e servidor Small ou Medium |
| Pico de conexões ao vivo acima de 350 | desligar o teto de gastos e criar alerta de gasto |
| Processador do banco acima de 70% no horário de almoço ou jantar por uma semana | subir um tamanho de servidor (a troca leva poucos minutos e se faz no painel, fora do horário de pico) |
| Memória do banco acima de 80% ou consultas lentas aparecendo | subir um tamanho de servidor |
| Disco acima de 80% | nada a assinar, o disco cresce sozinho e cobra por GB; conferir a rotina de arquivamento |
| Mais de 100 e-mails por dia | Resend Pro |
| Monitor de erros esgotando antes do fim do mês | Sentry Team |
| 200 clientes | projeto de teste separado e teste de carga |
| Cliente exigindo certificação ou suporte com prazo em contrato | avaliar Supabase Team |

A troca de servidor do Supabase é cobrada por hora, então subir de tamanho num mês ruim e
descer depois não desperdiça dinheiro.

## Fontes

- [Supabase, preços](https://supabase.com/pricing)
- [Supabase, tamanhos de servidor e disco](https://supabase.com/docs/guides/platform/compute-and-disk)
- [Supabase, limites do tempo real](https://supabase.com/docs/guides/realtime/limits)
- [Vercel, plano Hobby (uso não comercial)](https://vercel.com/docs/plans/hobby)
- [Vercel, plano Pro](https://vercel.com/docs/plans/pro-plan)
