/**
 * NFC-e: consulta da situação de uma chave na Sefaz (NFeConsultaProtocolo4).
 * Rodada 233, achado C-2, só as peças: montar o pedido e ler a resposta.
 *
 * Nenhum fluxo usa isto ainda. A frente 7 liga depois do estouro de tempo na
 * emissão (antes de refazer a nota em contingência) e a frente 8 no reenvio e
 * no cancelamento (duplicidade, evento duplicado, nota já cancelada). O envio
 * fica na Edge (consultarProtocoloSefazRS, em _shared/nfceTransmissao.ts).
 *
 * Os códigos abaixo seguem o MOC 4.00 e ficam a conferir na homologação.
 */
import { NFE_NS, envelopeSoap12, tagTexto, tagBloco } from "./nfceSoap.js";

export const WSDL_CONSULTA_PROTOCOLO_NS = "http://www.portalfiscal.inf.br/nfe/wsdl/NFeConsultaProtocolo4";

const CSTAT_AUTORIZADA = new Set(["100", "150"]);
const CSTAT_CANCELADA = new Set(["101", "151", "155"]);
const CSTAT_DENEGADA = new Set(["110", "301", "302", "303"]);
const CSTAT_NAO_ENCONTRADA = new Set(["217"]);
const TP_EVENTO_CANCELAMENTO = "110111";
const CSTAT_EVENTO_REGISTRADO = new Set(["135", "155"]);

/**
 * @param {{ chave:string, tpAmb:1|2, versao?:string }} p
 * @returns {string} envelope SOAP do NFeConsultaProtocolo4
 */
export function montarEnvelopeConsultaProtocolo({ chave, tpAmb, versao = "4.00" }) {
  const ch = String(chave ?? "").replace(/\D/g, "");
  if (ch.length !== 44) throw new Error("Consulta de protocolo: a chave de acesso tem 44 dígitos.");
  const amb = Number(tpAmb);
  if (amb !== 1 && amb !== 2) throw new Error("Consulta de protocolo: ambiente inválido (1 produção, 2 homologação).");
  const consSitNFe =
    `<consSitNFe versao="${versao}" xmlns="${NFE_NS}">` +
    `<tpAmb>${amb}</tpAmb><xServ>CONSULTAR</xServ><chNFe>${ch}</chNFe>` +
    `</consSitNFe>`;
  return envelopeSoap12(WSDL_CONSULTA_PROTOCOLO_NS, consSitNFe);
}

/** Todos os blocos de um elemento (procEventoNFe pode vir mais de uma vez). */
function todosOsBlocos(xml, nome) {
  const re = new RegExp(`<(?:\\w+:)?${nome}\\b[^>]*>[\\s\\S]*?</(?:\\w+:)?${nome}>`, "g");
  return String(xml ?? "").match(re) ?? [];
}

/** O evento de cancelamento registrado que veio junto, ou null. */
function eventoDeCancelamento(xml) {
  for (const proc of todosOsBlocos(xml, "procEventoNFe")) {
    const ret = tagBloco(proc, "retEvento");
    if (!ret) continue;
    if (tagTexto(ret, "tpEvento") !== TP_EVENTO_CANCELAMENTO) continue;
    if (!CSTAT_EVENTO_REGISTRADO.has(tagTexto(ret, "cStat") ?? "")) continue;
    return { protocolo: tagTexto(ret, "nProt"), dhRegEvento: tagTexto(ret, "dhRegEvento"), procEventoNFe: proc };
  }
  return null;
}

/**
 * Lê o retConsSitNFe.
 *
 * `situacao`: "autorizada" | "cancelada" | "denegada" | "nao_encontrada" |
 * "outra" (outro código, em geral rejeição do pedido) | "desconhecida"
 * (sem cStat; quem transmite já trata isso como erro de transmissão).
 *
 * Com o XML assinado da nota e situação autorizada, monta o nfeProc, o mesmo
 * documento final que a emissão guarda.
 *
 * @param {string} xmlResposta
 * @param {{ xmlAssinado?:string, versao?:string }} [opts]
 */
export function interpretarRetornoConsultaProtocolo(xmlResposta, { xmlAssinado, versao = "4.00" } = {}) {
  const cStat = tagTexto(xmlResposta, "cStat");
  const protNFe = tagBloco(xmlResposta, "protNFe");
  const cancelamento = eventoDeCancelamento(xmlResposta);

  let situacao = "outra";
  if (cStat == null) situacao = "desconhecida";
  else if (CSTAT_CANCELADA.has(cStat) || (CSTAT_AUTORIZADA.has(cStat) && cancelamento)) situacao = "cancelada";
  else if (CSTAT_AUTORIZADA.has(cStat)) situacao = "autorizada";
  else if (CSTAT_DENEGADA.has(cStat)) situacao = "denegada";
  else if (CSTAT_NAO_ENCONTRADA.has(cStat)) situacao = "nao_encontrada";

  let nfeProc = null;
  if (situacao === "autorizada" && protNFe && xmlAssinado) {
    nfeProc =
      `<?xml version="1.0" encoding="UTF-8"?>` +
      `<nfeProc versao="${versao}" xmlns="${NFE_NS}">` +
      String(xmlAssinado).trim() +
      protNFe +
      `</nfeProc>`;
  }

  return {
    situacao,
    cStat,
    xMotivo: tagTexto(xmlResposta, "xMotivo"),
    chNFe: (protNFe ? tagTexto(protNFe, "chNFe") : null) ?? tagTexto(xmlResposta, "chNFe"),
    protocolo: protNFe ? tagTexto(protNFe, "nProt") : null,
    dhRecbto: protNFe ? tagTexto(protNFe, "dhRecbto") : null,
    protNFe,
    nfeProc,
    cancelamento,
  };
}
