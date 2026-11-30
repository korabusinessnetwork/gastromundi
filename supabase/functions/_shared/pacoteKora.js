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
 * VALOR PROVISÓRIO: R$ 299 foi escolhido pela frente do site (2026-11-30) só
 * para a vitrine ter um número. O preço do pacote é decisão do dono; a tabela
 * antiga, por plano, está na decisão 029 de `memory/decisions.md`.
 *
 * `planoCodigo` é o plano do catálogo `public.planos` com que o
 * estabelecimento nasce. O pacote é "o sistema todo", então é o plano que
 * libera todos os módulos.
 */
export const PACOTE_KORA = Object.freeze({
  codigo: "kora-completo",
  nome: "KORA completo",
  precoMensal: 299,
  planoCodigo: "avancado",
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
