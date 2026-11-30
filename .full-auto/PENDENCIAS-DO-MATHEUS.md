# Pendências do Matheus

(Preenchido ao longo da execução, em ordem de prioridade.)

## Site novo do kora.codes (venda direta), está pronto na branch, fora da main
1. **Gateway de pagamento (custo).** Comparativo em `docs/09_BACKLOG/gateway_pagamento.md`. Recomendação: Asaas, sem mensalidade; o cartão sai por cerca de R$ 9,43 numa mensalidade de R$ 299, o Pix por taxa fixa de R$ 0,79 a R$ 1,99, e o dinheiro do cartão cai em 32 dias. Até decidir, a página mostra que a venda online ainda não abriu e oferece Falar com a Kora.
2. **Preço e plano do pacote.** Ficou provisório: R$ 299 por mês, plano avançado, que inclui o Jarvas e gera custo de IA por cliente. Troca num lugar só: `supabase/functions/_shared/pacoteKora.js`.
3. **Migration `20261224_cadastro_self_service.sql`** e publicação da função `cadastro-self-service`. Só com a sua autorização.
4. **Supabase Auth:** o cadastro público (signup) precisa estar ligado.
5. **`/criar-conta`** ainda mostra os planos antigos. Decidir se vira pacote único.
