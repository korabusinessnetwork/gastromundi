// O QR Code do Pix na conta que vai para a mesa (rodada 323). Regras puras,
// usadas pelo papel do navegador, pela térmica e pelo motor do Kora Printer.
//
// O código chega pronto no documento (`documento.pix`), montado por
// src/features/caixa/regras/codigoPix.js, o mesmo da tela do caixa: aqui não há
// segunda conta. E a chave nunca sai escrita, porque pode ser o CPF do dono.

import { formatarReais } from "@/lib/dinheiro";

const centavos = (valor) => Math.round(Number(valor) * 100);
const doisDigitos = (n) => String(n).padStart(2, "0");

/**
 * O bloco do Pix desta conta, ou null quando ela sai sem ele. Só a conta de
 * antes de pagar (a pré-nota) tem QR Code, e só com o valor que está escrito no
 * TOTAL do papel.
 *
 * @param {object} documento retorno de montarCupomPreNota
 * @param {Date} agora a hora impressa no papel
 */
export function blocoDoPix({ tipo, total, pix } = {}, agora) {
  if (tipo !== "cupom_pre_nota" || !pix?.codigo) return null;
  if (!(centavos(pix.valor) > 0) || centavos(pix.valor) !== centavos(total)) return null;
  const dia = `${doisDigitos(agora.getDate())}/${doisDigitos(agora.getMonth() + 1)}`;
  const hora = `${doisDigitos(agora.getHours())}:${doisDigitos(agora.getMinutes())}`;
  return {
    tipo: "pix",
    codigo: pix.codigo,
    svg: pix.svg ?? null,
    textos: {
      titulo: "Pague com Pix",
      valor: formatarReais(pix.valor),
      recebe: `Recebe: ${pix.nome}`,
      como: "Leia o QR Code no aplicativo do seu banco e avise quem atende você.",
      // O QR Code do Pix estático não vence nem sabe se já foi pago: é o texto
      // que diz de qual conta ele é e que pagar de novo é pagar duas vezes.
      validade: `Vale só para esta conta, impressa em ${dia} às ${hora}. Já pagou? Não pague de novo.`,
    },
  };
}

/**
 * O lado de cada quadrinho na térmica, em pontos da cabeça (0,125 mm). Com o
 * maior código que o Pix permite, o desenho e a margem clara ainda cabem na
 * largura do papel (o teste confere).
 *
 * @param {number} colunas 32 no papel de 58 mm, 48 no de 80
 */
export const moduloDoQrCode = (colunas) => (colunas >= 48 ? 6 : 5);

/**
 * O QR Code vai sair? Quem responde é o programa da impressora: a versão que não
 * o conhece não fala dele na resposta.
 *
 * @param {object} documento o que foi mandado
 * @param {{qrCode?: boolean}|null} resposta a do programa
 * @returns {"vai_sair"|"nao_sai"|"programa_antigo"|undefined} undefined quando não havia QR Code a imprimir
 */
export function resultadoDoQrCode(documento, resposta) {
  if (!documento?.pix) return undefined;
  if (typeof resposta?.qrCode !== "boolean") return "programa_antigo";
  return resposta.qrCode ? "vai_sair" : "nao_sai";
}
