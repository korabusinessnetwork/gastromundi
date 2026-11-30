/**
 * O PACOTE ÚNICO que o kora.codes vende, e o ÚNICO lugar onde mora o preço.
 *
 * Para trocar o preço, mude `precoMensal` aqui e nada mais: a página de venda,
 * o cadastro (`/comecar`) e a Edge Function `cadastro-self-service` (que é
 * quem cobra e grava a mensalidade na assinatura) leem esta mesma constante.
 * Por isso o arquivo é JavaScript puro, sem nada de Deno nem de navegador: a
 * função de borda importa daqui (`../_shared/pacoteKora.js`) e o front importa
 * por `src/features/cadastro/regras/pacote.js`.
 *
 * Preço decidido pelo dono em 2026-11-30: R$ 89,90 por mês, sem o Jarvas.
 *
 * `planoCodigo` é o plano do catálogo `public.planos` com que o
 * estabelecimento nasce: `completo` (migration 20261226) libera todos os
 * módulos menos o Jarvas, que gera custo de IA por cliente e fica à parte.
 */
export const PACOTE_KORA = Object.freeze({
  codigo: "kora-completo",
  nome: "KORA completo",
  precoMensal: 89.9,
  planoCodigo: "completo",
  itens: Object.freeze([
    "PDV de balcão e caixa",
    "Mesas e comandas",
    "Cadastro de produtos e cardápio",
    "Estoque com ficha técnica",
    "Delivery com cardápio online",
    "Nota fiscal (NFC-e)",
    "Relatórios e painel do dono",
  ]),
});
