/**
 * NFC-e: consulta de status do serviço da Sefaz (NFeStatusServico4) e o
 * resultado do botão "Testar conexão com a Sefaz" (rodada 233, F-12 e E-9).
 *
 * Parte pura: monta a mensagem, lê a resposta e traduz o desfecho para a tela
 * do dono. O envio (TLS mútuo com o certificado do cofre) fica na Edge, em
 * _shared/nfceTransmissao.ts. A consulta de status não emite nota, não gasta
 * número e não tem efeito fiscal.
 */
import { NFE_NS, envelopeSoap12, tagTexto } from "./nfceSoap.js";
import { codigoUf } from "./nfce.js";

export const WSDL_STATUS_NS = "http://www.portalfiscal.inf.br/nfe/wsdl/NFeStatusServico4";

// 107: serviço em operação. 108: paralisado momentaneamente. 109: paralisado
// sem previsão. (MOC 4.00; conferir na homologação.)
const CSTAT_EM_OPERACAO = "107";
const CSTAT_PARALISADO = new Set(["108", "109"]);

function ambienteValido(tpAmb) {
  const amb = Number(tpAmb);
  if (amb !== 1 && amb !== 2) throw new Error("Consulta de status: ambiente inválido (1 produção, 2 homologação).");
  return amb;
}

/**
 * @param {{ tpAmb:1|2, uf:string, versao?:string }} p
 * @returns {string} envelope SOAP do NFeStatusServico4
 */
export function montarEnvelopeStatusServico({ tpAmb, uf, versao = "4.00" }) {
  const amb = ambienteValido(tpAmb);
  const cUF = codigoUf(uf);
  const consStatServ =
    `<consStatServ versao="${versao}" xmlns="${NFE_NS}">` +
    `<tpAmb>${amb}</tpAmb><cUF>${cUF}</cUF><xServ>STATUS</xServ>` +
    `</consStatServ>`;
  return envelopeSoap12(WSDL_STATUS_NS, consStatServ);
}

/**
 * @param {string} xmlResposta corpo da resposta (retConsStatServ)
 * @returns {{ emOperacao:boolean, cStat:string|null, xMotivo:string|null, tpAmb:string|null,
 *   tMed:string|null, dhRecbto:string|null, dhRetorno:string|null, xObs:string|null }}
 */
export function interpretarRetornoStatusServico(xmlResposta) {
  const cStat = tagTexto(xmlResposta, "cStat");
  return {
    emOperacao: cStat === CSTAT_EM_OPERACAO,
    cStat,
    xMotivo: tagTexto(xmlResposta, "xMotivo"),
    tpAmb: tagTexto(xmlResposta, "tpAmb"),
    tMed: tagTexto(xmlResposta, "tMed"),
    dhRecbto: tagTexto(xmlResposta, "dhRecbto"),
    dhRetorno: tagTexto(xmlResposta, "dhRetorno"),
    xObs: tagTexto(xmlResposta, "xObs"),
  };
}

const nomeDoAmbiente = (ambiente) => (Number(ambiente) === 1 ? "produção" : "homologação (teste)");

/**
 * Traduz o desfecho do teste de conexão para a tela do dono.
 *
 * `conectou` diz se o servidor conseguiu falar com a Sefaz usando o
 * certificado (o que a homologação precisa provar antes da primeira venda).
 * `tom` escolhe a cor: sucesso, aviso ou erro. A mensagem nunca leva o texto
 * cru de um erro interno.
 *
 * @param {{ retorno?:{cStat?:string|null, xMotivo?:string|null}|null, erro?:any, ambiente:number|string }} p
 * @returns {{ conectou:boolean, tom:"sucesso"|"aviso"|"erro", situacao:string, mensagem:string }}
 */
export function resultadoDoTesteDeConexao({ retorno = null, erro = null, ambiente }) {
  const amb = nomeDoAmbiente(ambiente);
  if (erro || !retorno) {
    const tipo = erro?.tipo ?? null;
    if (tipo === "tls_indisponivel") {
      return {
        conectou: false, tom: "erro", situacao: "servidor_sem_suporte",
        mensagem: "O servidor da Kora não conseguiu usar o certificado para abrir a conexão com a Sefaz. Não venda com nota ainda e fale com o suporte da Kora.",
      };
    }
    if (tipo === "tls_servidor") {
      return {
        conectou: false, tom: "erro", situacao: "sefaz_nao_reconhecida",
        mensagem: "O servidor da Kora não reconheceu o certificado de segurança da Sefaz. Não venda com nota ainda e fale com o suporte da Kora.",
      };
    }
    if (tipo === "tls" || (tipo === "http" && (erro?.status === 403 || erro?.status === 401))) {
      return {
        conectou: false, tom: "erro", situacao: "certificado_recusado",
        mensagem: "A Sefaz recusou a conexão com este certificado. Confira se é o certificado A1 da empresa, dentro da validade, e envie de novo se precisar.",
      };
    }
    if (tipo === "timeout") {
      return {
        conectou: false, tom: "erro", situacao: "demorou",
        mensagem: "A Sefaz demorou demais para responder. Pode ser instabilidade dela. Tente de novo em alguns minutos.",
      };
    }
    if (tipo === "http" || tipo === "sem_cstat") {
      return {
        conectou: false, tom: "erro", situacao: "resposta_invalida",
        mensagem: "A Sefaz respondeu com uma página de erro em vez da resposta do serviço. Tente de novo em alguns minutos.",
      };
    }
    return {
      conectou: false, tom: "erro", situacao: "sem_conexao",
      mensagem: "O servidor não conseguiu chegar até a Sefaz. Tente de novo em alguns minutos e, se continuar, fale com o suporte da Kora.",
    };
  }

  const cStat = retorno.cStat != null ? String(retorno.cStat) : null;
  if (cStat === CSTAT_EM_OPERACAO) {
    return {
      conectou: true, tom: "sucesso", situacao: "ok",
      mensagem: `Conexão com a Sefaz funcionando. O servidor falou com a Sefaz usando o seu certificado, no ambiente de ${amb}.`,
    };
  }
  if (cStat && CSTAT_PARALISADO.has(cStat)) {
    return {
      conectou: true, tom: "aviso", situacao: "sefaz_parada",
      mensagem: `O servidor falou com a Sefaz usando o seu certificado, no ambiente de ${amb}, mas a Sefaz avisou que o serviço está parado agora. Tente de novo mais tarde.`,
    };
  }
  const motivo = retorno.xMotivo ? `${retorno.xMotivo}` : "sem motivo informado";
  return {
    conectou: true, tom: "aviso", situacao: "resposta_inesperada",
    mensagem: `O servidor falou com a Sefaz, no ambiente de ${amb}, mas ela respondeu com um aviso diferente do esperado: ${motivo} (código ${cStat ?? "sem código"}). Mostre esta mensagem ao suporte da Kora.`,
  };
}
