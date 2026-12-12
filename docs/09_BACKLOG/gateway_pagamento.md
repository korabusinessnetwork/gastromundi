# Gateway de pagamento para o cadastro sozinho (comparativo, 2026-11-30)

> **Situação em 2026-12-12 (revisão de 2026-12, item M-11).** O dono escolheu o
> **Asaas** (decisão 040), e o provedor dele já está escrito em
> `supabase/functions/_shared/pagamento.ts`, usado pelas funções
> `cadastro-self-service` e `assinatura-recarga`. Ele só cobra de verdade quando
> os segredos são publicados (`PAGAMENTO_PROVEDOR=asaas`, `ASAAS_API_KEY`,
> `ASAAS_WEBHOOK_TOKEN`); o passo a passo está em
> [`docs/05_FLUXOS/ativar-asaas.md`](../05_FLUXOS/ativar-asaas.md). O preço
> deixou de ser R$ 299: hoje é R$ 89,90 por mês, com períodos de 3, 6 e 12
> meses com desconto (`supabase/functions/_shared/pacoteKora.js`; regra em
> [`docs/03_REGRAS_DE_NEGOCIO/ASSINATURA.md`](../03_REGRAS_DE_NEGOCIO/ASSINATURA.md)).
> O comparativo abaixo fica como registro da escolha, com os números de 30/11, e
> os custos por mensalidade foram calculados sobre os R$ 299 da época.

Texto original do comparativo: para o dono decidir. Na época nenhum gateway
tinha sido contratado nem chamado: o cadastro do kora.codes (`/comecar`) rodava
só com o provedor de teste, e em produção a etapa de pagamento dizia que a venda
online ainda não abriu (CLAUDE.md, Restrições de Custo). Ligar um gateway de
verdade era escrever um provedor novo em
`supabase/functions/_shared/pagamento.ts` (criar cobrança, consultar situação,
ler o aviso) e um `case` em `escolherProvedor`, o que foi feito para o Asaas.

## O que estamos comprando

Uma assinatura mensal de valor fixo (na época R$ 299, provisório; hoje R$ 89,90,
em `supabase/functions/_shared/pacoteKora.js`), paga por cartão de crédito ou
Pix, com aviso automático (webhook) quando o pagamento entra.

## Como ler a tabela

- Números conferidos nas páginas oficiais em 2026-11-30, salvo quando marcado.
- **[não confirmado]**: a página oficial não mostrou o número (página truncada,
  bloqueada ou "sob consulta") e o valor veio de fonte de terceiros, ou não foi
  achado.
- Webhook: todos os cinco têm webhook documentado publicamente para pagamento e
  assinatura; isso vem de conhecimento anterior e **não foi reconferido** nesta
  pesquisa. Vale confirmar na documentação antes de assinar contrato.
- Custo por mensalidade de R$ 299 calculado com a taxa à vista, sem antecipação.

| Gateway | Cartão (à vista) | Pix | Mensalidade | Assinatura pronta | Prazo do cartão | Custo por R$ 299 no cartão | Custo por R$ 299 no Pix |
|---|---|---|---|---|---|---|---|
| Asaas | 2,99% + R$ 0,49 [não confirmado, fontes divergem] | R$ 0,79 a R$ 1,99 fixo por Pix [valor vigente não confirmado] | Zero | Sim (cartão, Pix, boleto) | 32 dias corridos por parcela | cerca de R$ 9,43 | R$ 0,79 a R$ 1,99 |
| Mercado Pago | 3,99% (30 dias), 4,48% (14 dias), 4,98% (na hora) | 0,99%, na hora | Zero [não confirmado] | Sim | 30 dias na taxa menor | cerca de R$ 11,93 | cerca de R$ 2,96 |
| Stripe | 3,99% + R$ 0,39, mais 0,7% do Stripe Billing | 1,19% | Zero | Sim (Stripe Billing) | Não informado na página [não confirmado] | cerca de R$ 14,41 | cerca de R$ 3,56 (mais 0,7% se for pelo Billing) |
| Pagar.me (Stone) | 4,19% (campanha, pode ser promocional) [não confirmado] | 0,99% [não confirmado] | Sob consulta [não confirmado] | Sim, recorrência no produto [não confirmado] | 2 dias (com asterisco sem explicação) | cerca de R$ 12,53 | cerca de R$ 2,96 |
| Iugu | 3,34% + R$ 0,40 de processamento [não confirmado, fonte de terceiros] | 0,99% [não confirmado] | Sob consulta, pode ter taxa de configuração [não confirmado] | Sim, com pró-rata | Não achado [não confirmado] | cerca de R$ 10,39 mais a mensalidade | cerca de R$ 2,96 |

## Detalhes e fontes

**Asaas.** A página oficial de preços mostrou só o Pix e o boleto, com dois
valores lado a lado (R$ 1,59 e R$ 0,79 por transação) sem dizer qual é o
promocional. A busca trouxe, das páginas do próprio Asaas, cartão à vista de
R$ 0,49 + 2,99% (e 3,49% de 7 a 12 parcelas), outra página com 2,89% + R$ 0,29
e outra com 1,99% + R$ 0,49 nos três primeiros meses; e o blog fala em 100 Pix
grátis por mês. Pix cai na hora; cartão em 32 dias corridos após a confirmação
de cada parcela, com antecipação a 1,25% ao mês. A taxa só é cobrada quando o
cliente paga. A decisão 031 (julho de 2026) já registrava Pix R$ 1,99 e cartão
1,99% + R$ 0,49, então os números mudaram desde lá. Tem split nativo, que é o
caminho de monetização do white-label já apontado na decisão 031.
- https://www.asaas.com/precos-e-taxas
- https://www.asaas.com/cobranca-cartao
- https://www.asaas.com/parceiros/state
- https://blog.asaas.com/taxas-asaas/
- https://quasa.io/pt/media/asaas-ou-iugu-tarifa-publicada-vence-ate-o-volume-pedir-proposta (comparativo de terceiros, outubro de 2026)

**Mercado Pago.** A página oficial de custos recusou o acesso automático (403).
Os números de cartão e Pix são da página oficial de link de pagamento: cartão
4,98% na hora, 4,48% em 14 dias, 3,99% em 30 dias; Pix 0,99% na hora. A página
de assinaturas existe e cobra automático, mas não mostrou taxa própria, então
presume-se a mesma do cartão e do Pix [não confirmado]. Vendedor novo pode só
ter recebimento em 7 dias no começo.
- https://www.mercadopago.com.br/ferramentas-para-vender/link-de-pagamento
- https://www.mercadopago.com.br/ferramentas-para-vender/assinaturas
- https://www.calculadoradetaxas.com.br/mercado-pago (terceiros, setembro de 2026)

**Stripe.** Página oficial do Brasil: cartão nacional 3,99% + R$ 0,39 (mais 2%
para cartão internacional), Pix 1,19%, boleto R$ 3,45, Stripe Billing 0,7% do
volume de assinaturas, sem mensalidade nem taxa de adesão. O prazo de repasse
não aparece na página.
- https://stripe.com/br/pricing

**Pagar.me.** O endereço de preços abre hoje uma página de campanha da Stone com
Pix 0,99%, crédito à vista 4,19% e recebimento em 2 dias, sem dizer se é
promocional. Fontes de terceiros dizem que as taxas são sob consulta, conforme o
perfil do negócio, e uma lista antiga cita cartão de 2,39% a 3,99% + R$ 0,40.
Pix de recorrência e taxa de assinatura não foram achados.
- https://pagar.me/precos/
- https://nfe.io/blog/pagamentos/pagar-me-taxas
- https://www.shopify.com/br/blog/servicos-de-pagamento-para-empresas (sem data)

**Iugu.** A página oficial de preços não abriu (404). Os números vêm de um
comparativo de terceiros que consultou a página comercial em 16/10/2026: plano
Essencial com Pix 0,99%, boleto R$ 2,19, cartão 3,34%, mais R$ 0,40 de
processamento por boleto ou cartão, e mensalidade "consulte". A página para SaaS
confirma assinatura com Pix, cartão, boleto e cobrança pró-rata.
- https://quasa.io/pt/media/asaas-ou-iugu-tarifa-publicada-vence-ate-o-volume-pedir-proposta
- https://www.iugu.com/iugu-saas

## Recomendação

**Asaas, mais pra frente, quando a venda online for aberta.** Motivos:

1. **O mais barato no nosso caso.** Mensalidade de R$ 299 é valor fixo e médio:
   taxa fixa no Pix (R$ 0,79 a R$ 1,99) sai mais barata que os 0,99% a 1,19% dos
   outros (R$ 2,96 a R$ 3,56), e o cartão à vista fica na faixa de R$ 9,43 contra
   R$ 10,39 a R$ 14,41.
2. **Zero de custo parado.** Sem mensalidade e a taxa só incide quando o cliente
   paga, o que respeita a regra de custo na fase de bootstrap: sem venda, sem
   gasto.
3. **Assinatura recorrente pronta** com cartão, Pix e boleto, e webhook; encaixa
   direto no adaptador (`criarCobranca`, `consultarSituacao`, `lerAviso`).
4. **Split nativo**, que é o caminho já apontado na decisão 031 para cobrar dos
   estabelecimentos pelo white-label.

Ponto contra: o cartão cai só em 32 dias (antecipar custa 1,25% ao mês). Se o
fluxo de caixa da Kora precisar do dinheiro do cartão na hora, o Mercado Pago
(4,98% na hora, Pix 0,99% na hora) é a segunda opção. A Stripe é a mais cara
para este caso e só compensa se um dia houver cliente fora do Brasil.

**Quando investir:** não há custo fixo para contratar o Asaas, então o custo
real só começa com a primeira venda. Mas abrir a venda online também liga o
cadastro sozinho em produção (Edge Function publicada, migration 20261224
aplicada, `TENANT_ROOT_DOMAIN` ligado), e essa decisão é do dono. Antes de
assinar, confirmar na conta: a taxa vigente do Pix, a do cartão em assinatura e
o formato do webhook.
