// Quando a conta impressa leva o QR Code do Pix, e o que dizer quando não leva
// (rodada 323). Regras puras; quem lê a chave é usePixNaConta.js.

import { montarCodigoPix } from "@/features/caixa/regras/codigoPix";

/**
 * Por que esta conta sai sem o QR Code, ou null quando pode levar.
 *
 * @param {{ venda: object, naMaquininha: boolean, aceitaPix: boolean, podeLer: boolean }} p
 *   `aceitaPix`: o Pix está entre as formas de pagamento da casa; `podeLer`: o
 *   cargo lê a chave Pix no banco
 * @returns {"maquininha"|"nao_aceita_pix"|"zerada"|"dividida"|"outra_forma"|"cargo"|null}
 */
export function motivoSemQrCode({ venda, naMaquininha, aceitaPix, podeLer }) {
  if (naMaquininha) return "maquininha";
  if (!aceitaPix) return "nao_aceita_pix";
  if (!(venda?.total > 0)) return "zerada";
  const pagamentos = venda.pagamentos ?? [];
  if (pagamentos.length > 1) return "dividida";
  if (pagamentos[0]?.metodo && pagamentos[0].metodo !== "pix") return "outra_forma";
  return podeLer ? null : "cargo";
}

const SEM = "A conta foi sem o QR Code do Pix";
// Uma linha cada, no cabeçalho do fechamento: em tela baixa, a segunda linha
// tomaria o lugar das formas de pagamento.
const AVISOS = {
  dividida: `${SEM}, porque está dividida. O de cada parte aparece aqui na tela.`,
  outra_forma: `${SEM}, porque a forma de pagamento escolhida é outra.`,
  cargo: `${SEM}, que só sai para caixa, gerente ou administrador.`,
  sem_certeza: `${SEM}, não deu para confirmar a chave. Confira a internet e tente de novo.`,
  programa_antigo: `${SEM}. Atualize o Kora Printer: veja como em Configurações, Impressão.`,
  nao_sai: `${SEM}, não deu para fazer o desenho. Mostre o da tela.`,
};

/**
 * O que a pessoa que imprimiu precisa saber. Só o que muda o que ela faz agora:
 * o que é escolha do dono (maquininha, Pix desligado, chave removida) seria um
 * recado repetido em toda conta.
 *
 * @param {string|null|undefined} motivo o de motivoSemQrCode, de confirmarChavePix ou de imprimirDocumento
 * @returns {string|null}
 */
export const avisoDaContaSemQrCode = (motivo) => AVISOS[motivo] ?? null;

/**
 * O QR Code desta conta, para montarCupomPreNota: o código é o mesmo da tela
 * (montarCodigoPix), com o total que vai escrito no papel.
 *
 * @param {{ venda: object, chave: import("@/features/caixa/dados/chavePix").ChavePix }} p
 * @returns {{ codigo: string, valor: number, nome: string }|null}
 */
export function qrCodeDaConta({ venda, chave }) {
  const codigo = montarCodigoPix({ ...chave, valor: venda.total });
  return codigo ? { codigo, valor: venda.total, nome: chave.nome } : null;
}
