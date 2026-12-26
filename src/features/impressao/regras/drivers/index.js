import * as browserRaster from "./browserRaster";
import * as escposPonte from "./escposPonte";
import { koraPrinterPronto, enviarDocumentoPonte } from "@/features/ponte/dados/ponte";
import { resultadoDoQrCode } from "../pixNaConta";

/**
 * F020 — registro de drivers de impressão (decisão 025). Cada driver
 * implementa a MESMA interface — `{ imprimir(documento, perfil) =>
 * Promise<{error}> }` — então templates (src/features/impressao/dados/impressao.js,
 * renderizar.js) e UI (PerfilImpressora.jsx) nunca falam com um driver
 * específico, só com essa interface. Um driver novo (WebUSB/
 * WebSerial, outro agente local, etc.) só precisa:
 *   1. implementar `imprimir(documento, perfil)`;
 *   2. entrar no mapa `DRIVERS` abaixo com uma chave nova;
 * nada mais muda — nem os templates, nem a tela de perfil.
 */
export const DRIVER_PADRAO = "browser-raster";

const DRIVERS = {
  "browser-raster": browserRaster,
  "escpos-ponte": escposPonte,
};

// Rótulos são lidos pelo dono do restaurante na tela de Configurações —
// nada de nome técnico de protocolo. `ajuda` responde a única pergunta
// que ele tem ali: "qual dos dois é o meu caso?".
export const OPCOES_DRIVER = [
  {
    id: "browser-raster",
    label: "Janela de impressão do navegador",
    ajuda: "Funciona em qualquer impressora já instalada no computador. Abre a janela de impressão para você confirmar.",
  },
  {
    id: "escpos-ponte",
    label: "Impressora térmica (Ponte KORA)",
    ajuda: "Imprime direto na térmica, sem janela e sem confirmar. Precisa da Ponte KORA aberta neste computador.",
  },
];

/**
 * Resolve qual driver usar a partir do perfil — pura (só um lookup em
 * mapa, sem I/O). Cai no default (browser-raster) se o perfil não
 * tiver driver configurado, ou apontar pra um nome desconhecido.
 *
 * @param {{driver?: string}} [perfil]
 * @returns {{imprimir: (documento: object, perfil: object) => Promise<{error: object|null}>}}
 */
export function selecionarDriver(perfil) {
  return DRIVERS[perfil?.driver] ?? DRIVERS[DRIVER_PADRAO];
}

/**
 * O papel sai pelo programa da impressora, ou pela janela do navegador? É a
 * escolha de `imprimirDocumento`, para a tela que fala da versão do programa: o
 * Kora Printer aberto mas sem impressora não imprime a conta, quem imprime é o
 * navegador.
 *
 * @param {boolean} koraPronto - a resposta de `koraPrinterPronto`
 * @param {{driver?: string}} [perfil]
 */
export const passaPeloPrograma = (koraPronto, perfil) => Boolean(koraPronto) || selecionarDriver(perfil) === escposPonte;

/**
 * @param {object} documento - retorno de montarComprovantePagamento/montarCupomPreNota/montarViaProducao
 * @param {object} [perfil] - perfilImpressora (ver src/features/impressao/dados/impressao.js)
 * @param {{koraPronto?: boolean}} [quem] - `koraPronto`: a resposta de `koraPrinterPronto` que quem
 *   chamou já tem. Ela é guardada por 10 segundos, e perguntar de novo pode custar mais 3.
 * @returns {Promise<{error: object|null, qrCode?: "vai_sair"|"nao_sai"|"programa_antigo"}>} `qrCode` só
 *   existe quando o documento levava o QR Code do Pix (rodada 323)
 */
export async function imprimirDocumento(documento, perfil, { koraPronto } = {}) {
  // Com o Kora Printer aberto e configurado neste computador, todo papel sai
  // por ele, na área padrão (ou na área pedida): é lá que a impressora é
  // escolhida desde 2026-11-30, não mais no navegador.
  // Ele monta o papel com o layout dele, por isso vai o documento, não as linhas.
  if (koraPronto ?? await koraPrinterPronto()) {
    const r = await enviarDocumentoPonte({ tipo: "papel", documento, area: perfil?.areaKora ?? "padrao", id: perfil?.idImpressao });
    return r.error ? { error: { message: r.error.message } } : { error: null, qrCode: resultadoDoQrCode(documento, r.data) };
  }
  const driver = selecionarDriver(perfil);
  return driver.imprimir(documento, perfil);
}
