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
 * Preço decidido pelo dono em 2026-11-30: R$ 89,90 por mês.
 *
 * `planoCodigo` é o plano do catálogo `public.planos` com que o
 * estabelecimento nasce: `completo` (migration 20261226) libera todos os
 * módulos e, desde a 20270222 (rodada 222, decisão do dono de 2026-12-22),
 * também o Jarvas simples: 10 perguntas livres por dia à IA, com o menu de
 * perguntas prontas, os avisos e a busca ilimitados e de graça. A IA gera
 * custo por cliente: no pior caso, 10 perguntas em 31 dias custam uns
 * R$ 7,44 por mês (specs/jarvas-portas-do-plano.md). O Jarvas forte, com 50
 * perguntas por dia, é do plano Avançado.
 * Os itens abaixo, que a página de venda e o cadastro mostram, não citam o Jarvas.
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

/**
 * Períodos de assinatura e o desconto de cada um (decisão do dono,
 * 2026-12-05): 3 meses com 10%, 6 meses com 20%, 1 ano com 40%. O desconto
 * vale no Pix e no cartão, pago à vista. Um mês no cartão é a assinatura
 * recorrente, cobrada todo mês até a pessoa cancelar.
 */
export const PERIODOS_ASSINATURA = Object.freeze([
  Object.freeze({ meses: 1, desconto: 0, rotulo: "1 mês" }),
  Object.freeze({ meses: 3, desconto: 0.1, rotulo: "3 meses" }),
  Object.freeze({ meses: 6, desconto: 0.2, rotulo: "6 meses" }),
  Object.freeze({ meses: 12, desconto: 0.4, rotulo: "1 ano" }),
]);

/** O período válido com esses meses, ou null. */
export function periodoDaAssinatura(meses) {
  return PERIODOS_ASSINATURA.find((p) => p.meses === Number(meses)) ?? null;
}

/**
 * Preço do período em CENTAVOS inteiros: mensalidade vezes meses, menos o
 * desconto, arredondado ao centavo. Período inválido devolve null.
 *
 * @param {number|string} meses
 * @param {number} [precoMensal]
 * @returns {number|null}
 */
export function precoDoPeriodoCentavos(meses, precoMensal = PACOTE_KORA.precoMensal) {
  const periodo = periodoDaAssinatura(meses);
  if (!periodo) return null;
  const mensalCentavos = Math.round(Number(precoMensal) * 100);
  return Math.round(mensalCentavos * periodo.meses * (1 - periodo.desconto));
}
