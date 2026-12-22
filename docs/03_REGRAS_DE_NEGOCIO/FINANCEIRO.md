# Regras de Negócio — Financeiro

## Objetivo
Registrar e organizar o dinheiro do negócio: receitas (vendas), despesas, contas a pagar e a receber e fluxo de caixa — dando ao dono a visão real de margem e saúde financeira.

## Contexto
O Financeiro é alimentado automaticamente pela venda (decisão 009): cada pagamento aprovado vira lançamento de receita. Diferente do **Caixa** (numerário físico do turno), o Financeiro é a **visão contábil/gerencial** do negócio ao longo do tempo.

## Regras Gerais
- **Lançamentos** têm tipo (receita/despesa), categoria, valor, data de competência, data de vencimento e status (`previsto`, `pago`/`recebido`, `vencido`).
- Receitas de venda são geradas a partir de `pagamento.aprovado`; vendas **fiado** criam **conta a receber**.
- Despesas e contas a pagar são lançadas manualmente (e, futuramente, a partir de compras de estoque).
- **Fluxo de caixa** = entradas − saídas por período (previsto vs. realizado).
- Margem aproximada usa o custo do estoque (quando disponível) — ver `ESTOQUE.md`.

## Taxas das maquininhas (rodada 250)
- Em Configurações, Meios de Pagamento, o gerente ou o administrador informa, para cada forma de pagamento ativa, a **taxa** (0 a 100%, duas casas) e em **quantos dias corridos** o dinheiro cai (0 a 60; 0 é na hora). Dinheiro e fiado não têm taxa. Os prazos sugeridos (crédito 30, débito 1, Pix 0) só valem depois de salvos.
- **A taxa tem dia para começar.** Mudar vale de hoje em diante, ou do dia escolhido, e não reescreve o lucro dos meses passados. A primeira taxa de cada forma pergunta se vale também para as vendas anteriores. Escolher um dia que já passou muda o lucro de lá até hoje, e a tela diz isso antes de salvar. Vale sempre a última que foi salva, do dia dela em diante, no fuso do estabelecimento.
- **Mudança marcada para depois.** Salvar a mesma taxa e o mesmo prazo com um dia mais para a frente **adia** a mudança: até a véspera continua valendo a taxa de antes. Outra taxa num dia depois da marcada não a cancela, e a tela diz de que dia a que dia cada uma vale. Para cancelar o que está marcado, salva-se a taxa de agora a partir de hoje.
- **Salvar o que já vale não muda nada**: o botão fica desligado e a tela diz desde quando a taxa vale. Se mesmo assim o banco responder que nada mudou (outra pessoa salvou antes), a tela diz isso, sem afirmar que salvou.
- **Lucro** = vendas − custo das fichas técnicas − taxas das maquininhas − saídas pagas. A taxa é sempre dita como **estimativa**, aparece como parcela à parte, com o detalhe por forma de pagamento, e não vira lançamento. Cada pagamento da venda usa a taxa da forma dele, arredondada no centavo (a conta dividida em três créditos são três cobranças); a venda cancelada fica fora; a taxa de serviço entra, porque a maquininha cobra sobre o total pago.
- **Forma sem taxa** cadastrada conta sem desconto, e a tela diz quais são. A forma que saiu do cadastro continua com a taxa que tinha nas vendas antigas. Sem nenhuma taxa cadastrada, o lucro é o de antes.
- **Quanto ainda vai cair** é só leitura: o que já foi vendido e, pelo prazo do dia da venda, ainda não caiu, já sem a taxa, em hoje, amanhã, próximos 7 dias e depois. Não cria conta a receber nem entra no fluxo de caixa, para o dinheiro não contar duas vezes. Fim de semana, feriado e antecipação podem mudar o dia.
- **O lucro não aparece** enquanto as vendas ou as taxas não carregaram. As vendas da tela são as dos últimos 90 dias: num período que começa antes, a tela avisa que o lucro e as taxas estão incompletos.
- Quem já lança a taxa da maquininha como despesa deve escolher um jeito só, senão ela sai do lucro duas vezes. A tela avisa.
- **Próximos passos, fora desta rodada:** taxa por número de parcelas (o caixa não guarda em quantas vezes o cliente pagou), bandeira do cartão, antecipação e conciliação com a adquirente.

## Validações
- Valor do lançamento > 0; data de competência obrigatória.
- Conta a receber/pagar exige vencimento; baixa exige data de pagamento/recebimento.
- Estorno de venda gera lançamento de reversão correspondente.

## Permissões
| Ação | admin | gerente | caixa | garcom | cozinha (permissão) |
|------|------|---------|-------|-----------|---------|
| Ver financeiro | ✓ | ✓ | — | — | — |
| Lançar despesa/conta | ✓ | ✓ | — | — | — |
| Baixar conta (pagar/receber) | ✓ | ✓ | — | — | — |
| Ver margem/relatórios financeiros | ✓ | (parcial) | — | — | — |
| Ver e mudar as taxas das maquininhas | ✓ | ✓ | — | — | — |

## Exceções
- Vendas fiado pendentes aparecem como contas a receber até a quitação.
- Lançamentos retroativos exigem papel gerente e ficam marcados.

## Auditoria
- Registrar autor, data, categoria e origem (venda, manual, estoque) de cada lançamento; trilha de baixas e estornos.
- A mudança de taxa guarda quem mudou e a hora do servidor, e nenhuma linha é reescrita nem apagada (`taxas_pagamento`, 20270310). O registro de atividade diz também desde quando a taxa vale e se ela mudou o lucro de dias que já passaram.

## Eventos Disparados
- `financeiro.lancamento.criado` · `financeiro.conta.baixada`
- `financeiro.conta.vencida`

## Consome
- `pagamento.aprovado` → receita realizada.
- `venda.finalizada` com forma **fiado** → cria **conta a receber** (não há `pagamento.aprovado` no fiado).
- `venda.estornada` → lançamento de reversão.

## Configurações Futuras
- Conciliação bancária, DRE gerencial, centros de custo, integração com adquirentes/bancos, regime de competência x caixa.

## Casos de Uso
- Acompanhar receitas do dia geradas pelas vendas.
- Lançar uma despesa fixa (aluguel) e marcar como paga.
- Controlar uma venda fiado até o cliente quitar.

## Critérios de Aceite
- [x] `pagamento.aprovado` gera lançamento de receita
- [x] Venda fiado cria conta a receber
- [ ] Estorno gera reversão (fase futura)
- [x] Fluxo de caixa (previsto vs. realizado) calculado por período

## Estado da Implementação

| Fase | Descrição | Status |
|------|-----------|--------|
| 1 | Infraestrutura: tabela `lancamentos` (`supabase/migrations/20260710_financeiro.sql`) e serviço `src/features/financeiro/dados/financeiro.js` (`criarLancamento`, `baixarConta`, `listarLancamentos`, `calcularFluxoCaixa`, `marcarVencidos`, `processarVencidos`). RLS: gerente/admin têm acesso total; caixa só insere receita automática (`origem='venda'`). Receita automática por pagamento em `useFinalizarPagamento` — pagamento normal vira receita `recebido`; pagamento `fiado` vira conta a receber `previsto` (30 dias). Tela `/app/financeiro` (gerente/admin): cards de fluxo de caixa do período, lista com filtros (tipo/status/período), baixa de conta, modal de novo lançamento (despesa/conta manual). Contas vencidas são recalculadas ao carregar a tela (`processarVencidos`) e viram alerta agregado no Jarvas (`regraContasVencidas` → ação "Ver financeiro"). | ✅ 2026-07-05 |
| 2 | Estorno/reversão de venda (`venda.estornada` → lançamento de reversão) | Pendente |
| 3 | Margem por custo de estoque (integração com `ESTOQUE.md`) | Pendente |
| 3.1 | Taxas das maquininhas e quanto ainda vai cair: tabela `taxas_pagamento` e função `salvar_taxa_pagamento` (`supabase/migrations/20270310_taxas_dos_meios_de_pagamento.sql`, rodar depois do deploy), contas em `src/features/financeiro/regras/taxas.js`, cadastro em Configurações e resultado no Financeiro, no computador e no celular. Spec em `specs/taxa-da-maquininha.md`. | ✅ 2026-12-22 (rodada 250) |
| 4 | Conciliação bancária, DRE gerencial, centros de custo, despesa automática por compra de estoque | Roadmap |
